/*
 * PIXEL ARENA - 角色「禁軍」的畫面（V0.67）：姿勢、龍紋發亮、甲片的火花、被拉過來的子彈、牢不可破、長驅直入、暴怒、倒下
 *
 * 伺服器的事件、快照格式寫在 server/imperial.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/imperial.js（PA.Imperial；沒有那個檔也不會出錯，只是沒有專屬姿勢）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Bulwark（找「V0.67」）：
 *   render.js   tallPose → pose()；liftOf → lift()；drawPlayer → under() / over()；畫屍體 → corpse()；render() → drawTop()
 *   game.js     cs 事件 → onSkill()；I 開頭的事件 → onEvent()；命中 → onHit()；揮擊的弧 → swing()；updateVis() → ambient()；frameBody() → update() / place()；HUD → hudOf()；resetWorld → reset()
 *   effects.js  bendBullet()：子彈沿著弧線飛到盾面
 *
 * 畫法和 moonlit.js 一樣：會動的東西逐格重畫（每一格重新算哪些像素亮），不平移、縮放、淡掉同一張圖。每個進入點都包了 guard()。
 * 龍紋和甲縫的紅光：角色圖的 tag（1 龍紋、2 甲縫）各挑出來另外存一張，疊在人身上（glowSheet）。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Imperial, RS = PA.Residue, FL = PA.CFG.FL;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { bastion: 1, onrush: 1, rage: 1, javelin: 1, lean: 1, dragonroar: 1 }, D2R = Math.PI / 180;
  // 顏色：S 銀（暗 → 亮）、R 暗紅（暗 → 亮）、Y 火花（亮 → 暗）、B 白氣、E 土石
  var S = ['#23262f', '#4a5060', '#7b8496', '#c9d0dc', '#ffffff'], R = ['#3a0e12', '#6e1a1c', '#c9302c', '#ff5a3c', '#ffd0a0'], Y = ['#ffffff', '#ffe0a0', '#ff9a3c', '#a8451e'], B = ['#dfe3ea', '#a9aebb', '#6d7280'], E = ['#8a8d98', '#5f626e', '#3b3d47'];
  var errSeen = {}, calls = {}, sheets = {}, bits = [], shots = [], MAX = 260, canes = {}, rods = {};      // canes：擲出去的鐧（V0.68.1）

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isGuard(c) { return !!c && !!c.look && c.look.head === 'imperial'; }
  function px(g, x, y, s) { g.fillRect(Math.round(x), Math.round(y), s || 1, s || 1); }
  function sk(c, kind) { return c ? C.skillOfKind(c, kind) : null; }

  // 快照的 ig：[禁軍, 牢不可破還剩, 暴怒還剩, 蓄力了幾秒]
  function igOf(id) { var l = Net().ig || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function warding(id) { var r = igOf(id); return !!r && r[1] > 0; }
  function locked(id) { var r = igOf(id); return !!r && (r[4] & 1) !== 0; }      // V0.68.1：熱血沸騰鎖血中
  function scaled(id) { var r = igOf(id); return !!r && (r[4] & 2) !== 0; }      // 逆鱗中
  function bare(e) { return ((e.ps || 0) & 2) !== 0; }                                // 鐧擲出去了，手上沒有
  function raging(id) { var r = igOf(id); return !!r && r[2] > 0; }
  function foe(e) {
    var N = Net(), r = N.roster ? N.roster[e.id] : null, m = N.roster ? N.roster[N.myId] : null;
    if (!r || e.me) return false;
    if (N.mode && N.mode.teams) return !(m && r.team !== undefined && r.team === m.team);
    return !(N.mode && N.mode.coop && !r.npc);
  }

  // ---------------------------------------------------------------- 龍紋、甲縫的光：kind 'red'（暴怒，兩種亮度）、'crest'（龍紋亮一下，兩種亮度）
  function glowSheet(ch, kind, lv) {
    var key = kind + lv, s = sheets[key], c, g, im, d, t, i, v; if (s) return s; t = ch.tag; if (!t) return null;
    c = document.createElement('canvas'); c.width = ch.sheet.width; c.height = ch.sheet.height; g = c.getContext('2d'); im = g.createImageData(c.width, c.height); d = im.data;
    var A = kind === 'red' ? (lv ? [[255, 90, 60], [255, 168, 110]] : [[168, 34, 30], [214, 62, 44]]) : (lv ? [[255, 255, 255], null] : [[206, 222, 246], null]);      // [甲縫, 龍紋]
    if (kind === 'eyes') { var W0 = c.width, ring = function (o, r, gg, b) { var j; for (j = 0; j < t.length; j++) if (t[j] === 8) o.forEach(function (n) { var q = (j + n) * 4; d[q] = r; d[q + 1] = gg; d[q + 2] = b; d[q + 3] = 255; }); }; if (lv) ring([-2, 2, -2 * W0, 2 * W0, -W0 - 1, -W0 + 1, W0 - 1, W0 + 1], 176, 18, 22); ring([-1, 1, -W0, W0], 255, 48, 34); ring([0], 255, 236, 214); g.putImageData(im, 0, 0); return (sheets[key] = c); }      // 逆鱗：盾上的龍眼
    for (i = 0; i < t.length; i++) { v = t[i] === 1 || t[i] === 8 ? (kind === 'red' ? A[1] : A[0]) : t[i] === 2 && kind === 'red' ? A[0] : null; if (!v) continue; d[i * 4] = v[0]; d[i * 4 + 1] = v[1]; d[i * 4 + 2] = v[2]; d[i * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); return (sheets[key] = c);
  }
  function stamp(g, c, ch, dir, p, x, y) { var n = ch.cell; if (c) g.drawImage(c, p * n, dir * n, n, n, Math.round(x) - ch.ax, Math.round(y) - ch.ay, n, n); }

  // ---------------------------------------------------------------- 姿勢
  // 鐧不在手上：換成空手的那一組（V0.68.1）
  function pose(e, v, now, fl) {
    var p = pose0(e, v, now, fl), P = MD && MD.POSE, L = ['IDLE', 4, 'MOVE', 6, 'GUARD', 4, 'BASTION', 4, 'BASH', 3, 'LEAN', 4, 'DRAGON', 4], i;
    if (p >= 0 && bare(e) && P.IDLE0 !== undefined) for (i = 0; i < L.length; i += 2) if (p >= P[L[i]] && p < P[L[i]] + L[i + 1]) return P[L[i] + '0'] + p - P[L[i]];
    return p;
  }
  function pose0(e, v, now, fl) {
    if (!MD) return -1; var P = MD.POSE, a = now - v.swingT, w = WP[v.swingW], t = now + (v.idle || 0), mv, k, r, on = warding(e.id);
    if (v.moving) v.igMv = now; mv = v.igMv !== undefined && now - v.igMv >= 0 && now - v.igMv < 0.09;
    if (e.act === ACT.ONRUSH) {                            // 壓低衝 → 從右後掃到左前 → 高舉
      r = v.igRush; k = r ? clamp01(went(r, now) / r.dur) : 0.5;
      return k < 0.22 ? P.RUSH + Math.min(2, Math.floor(k / 0.08)) : k < 0.9 ? P.SWEEP + Math.min(4, Math.floor((k - 0.22) / 0.136)) : P.SLAM;
    }
    if (e.act === ACT.RSLAM) { a = now - (v.igSlam || 0); return P.SLAM + (a < 0.05 ? 1 : a < 0.36 ? 2 : 3); }
    if (e.act === ACT.RWIND) { k = windOf(e, v, now); return P.WIND + (k < 0.25 ? 0 : 1); }
    if (e.act === ACT.RHOLD) return P.WIND + 2 + (Math.floor(now * 9) & 1);
    if (P.AIM !== undefined) {
      if (e.act === ACT.CAIM) { if (v.igCane === undefined) v.igCane = now; a = now - v.igCane; return P.AIM + (a < 0.35 ? 0 : 1 + (Math.floor(now * 8) & 1)); }
      a = now - (v.igThrow === undefined ? -9 : v.igThrow); if (a >= 0 && a < 0.36) return P.THROW + (a < 0.09 ? 0 : a < 0.22 ? 1 : 2);
      if (e.act === ACT.LEAN) { a = now - (v.igLean || 0); k = now - (v.igLeanHit === undefined ? -9 : v.igLeanHit); return P.LEAN + (v.igLeanHit !== undefined && k >= 0 ? (k < 0.18 ? 2 : 3) : a < 0.07 ? 0 : a < 0.24 ? 1 : 3); }
      if (e.act === ACT.DRAGO) { k = v.igRoared === undefined ? -1 : now - v.igRoared; a = now - (v.igDrg || 0); return P.DRAGON + (k >= 0 ? (k < 0.28 ? 2 : 3) : a < 0.22 ? 0 : 1); }
    }
    a = now - v.swingT;
    if (e.act === ACT.WARD) return P.DASH + (Math.floor(now * 10) & 1);
    if (v.igRoar !== undefined && now - v.igRoar >= 0 && now - v.igRoar < 0.34) return P.ROAR + (now - v.igRoar < 0.12 ? 0 : 1);
    if (w && w.sunder && a >= 0) {
      if (v.swingBash) { if (a < 0.34) return P.BASH + (a < 0.09 ? 0 : a < 0.22 ? 1 : 2); }
      else if (a < 0.68) return P.SWING + (a < 0.12 ? 0 : a < w.windup - 0.02 ? 1 : a < w.windup + 0.05 ? 2 : a < w.windup + 0.16 ? 3 : 4);
    }
    if (fl & FL.BLOCK) return (on ? P.BASTION : P.GUARD) + (mv ? 2 + (Math.floor(t * 4) & 1) : Math.floor(t * 1.6) & 1);
    if (mv) return P.MOVE + Math.floor(t * (raging(e.id) ? 10 : 6.5)) % 6;
    return P.IDLE + Math.floor(t * 2.2) % 4;
  }
  // 衝了幾秒：掃中的停頓把開始的時間往後推，那一小段停在原地
  function went(r, now) { return (r.el = Math.max(r.el || 0, now - r.t)); }
  function lift() { return MD ? MD.LIFT : 9; }
  function marked(e, ch) { return !!(ch && ch.imperial); }
  function infoOf(ch, dir, p) { return ch && ch.info && ch.info[dir] ? ch.info[dir][p] : null; }
  // 蓄力了幾秒（自己用快照的 me.ig，別人用看到他開始的時間）
  function windOf(e, v, now) { var r = igOf(e.id); if (v.igWind === undefined) v.igWind = now - (r ? r[3] : 0); return now - v.igWind; }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: [S[3]], s: 1, g: 0, drag: 2.2, k: 0 }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function sparks(x, y, n, speed, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.5); for (var i = 0; i < n; i++) { var a = dir === undefined ? rnd(0, TAU) : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); bit(x + Math.cos(a) * 2, y + Math.sin(a) * 2, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.6, 1), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 50) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur, a: 0, r: 0, seed: (Math.random() * 999) | 0 }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  // 千斤重的石塊：往外彈起來再掉下去
  function rubble(x, y, n, speed) { sparks(x, y, n, speed, 0.7, { c: E, s: 2, g: 150, drag: 2.6 }); }
  function arcDots(g, x, y, r, a0, a1, col, sz, every, ph) { var n = Math.max(2, Math.round(Math.abs(a1 - a0) * r / 1.6)), i, a; g.fillStyle = col; for (i = 0; i <= n; i++) { if (every && (i + (ph || 0)) % every) continue; a = a0 + (a1 - a0) * i / n; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r, sz); } }

  // ---------------------------------------------------------------- 衝鋒的路徑：看得到他的人都看得到（銀 = 自己和隊友、紅 = 敵人）
  function laneLen(x, y, ux, uy, max) { var M = PA.MAP, d; if (!M || !M.circleBlocked) return max; for (d = 4; d <= max; d += 4) if (M.circleBlocked(x + ux * d, y + uy * d, 5)) return d - 4; return max; }
  function lane(g, e, v, now, full) {
    var c = C.at(e.ch), k = sk(c, 'onrush'); if (!k) return;
    var a = e.aim, ux = Math.cos(a), uy = Math.sin(a), L = laneLen(e.x, e.y, ux, uy, k.range), bad = foe(e), hw = k.reach * 0.72, prog = full ? 1 : clamp01(windOf(e, v, now) / k.charge), col = bad ? R[2] : S[2], hi = bad ? R[3] : S[3], d, s, j, ph = Math.floor(now * (full ? 14 : 7)), n = 0;
    for (d = 10; d <= L; d += 3) {
      n++; var lit = d <= L * prog;
      for (s = -1; s <= 1; s += 2) { if (!lit && n % 3) continue; g.fillStyle = lit ? hi : col; px(g, e.x + ux * d - uy * hw * s, e.y + uy * d + ux * hw * s, lit ? 2 : 1); }      // 兩邊的線：蓄到哪裡亮到哪裡
      if (((n - ph) % 8 + 8) % 8 === 0) for (j = -4; j <= 4; j++) { g.fillStyle = lit ? hi : col; px(g, e.x + ux * (d - Math.abs(j) * 2) - uy * j * 3, e.y + uy * (d - Math.abs(j) * 2) + ux * j * 3, lit ? 2 : 1); }      // 中間往前跑的箭頭
    }
    arcDots(g, e.x + ux * L, e.y + uy * L, k.blastRadius, 0, TAU, full ? hi : col, full && (Math.floor(now * 8) & 1) ? 2 : 1, 2, ph);      // 盡頭砸地的範圍
  }
  // 百步穿楊的瞄準（只有自己看得到）：一條細線到落點、落地的圈；越遠線越亮（傷害越高）
  function caneAim(g, e, now) {
    var c = C.at(e.ch), k = sk(c, 'javelin'), G = PA.Game, ap = G && G.state ? G.state.aimPt : null; if (!k) return;
    var d = G.state && G.state.hurlFar ? k.range : ap ? Math.max(k.minRange, Math.min(k.range, Math.hypot(ap.x - e.x, ap.y - e.y))) : k.range, ux = Math.cos(e.aim), uy = Math.sin(e.aim), M = PA.MAP, w = M ? M.raycast(e.x, e.y, e.x + ux * d, e.y + uy * d) : null, i, n = 0, ph = Math.floor(now * 12), mm = Net().me, full = mm && mm.ig && mm.ig[9] >= mm.ig[10];
    if (w) d = Math.hypot(w.x - e.x, w.y - e.y);
    for (i = 20; i < d; i += 4) { n++; if (full ? ((n - ph) % 4 + 4) % 4 > 2 : n % 3) continue; g.fillStyle = i > k.range * 0.66 ? R[3] : i > k.range * 0.33 ? S[3] : S[2]; px(g, e.x + ux * i, e.y + uy * i, full ? 2 : 1); }
    arcDots(g, e.x + ux * d, e.y + uy * d, k.blastRadius, 0, TAU, full ? S[3] : S[1], 1, 2, ph); g.fillStyle = full ? S[4] : S[2]; px(g, e.x + ux * d - 2, e.y + uy * d, 1); g.fillRect(Math.round(e.x + ux * d) - 3, Math.round(e.y + uy * d), 7, 1); g.fillRect(Math.round(e.x + ux * d), Math.round(e.y + uy * d) - 3, 1, 7);
  }
  // 龍吼的扇形：站定的時候地上就看得到（銀 = 自己人、紅 = 敵人），一圈一圈往外推
  function fan(g, e, v, now) {
    var k = sk(C.at(e.ch), 'dragonroar'); if (!k || v.igRoared !== undefined) return; var bad = foe(e), h = k.arc * D2R / 2, a = clamp01((now - (v.igDrg || now)) / k.windup), d, i, col = bad ? R[2] : S[2], hi = bad ? R[3] : S[3];
    for (i = -1; i <= 1; i += 2) for (d = 12; d < k.range; d += 4) { g.fillStyle = d < k.range * a ? hi : col; px(g, e.x + Math.cos(e.aim + h * i) * d, e.y + Math.sin(e.aim + h * i) * d, d < k.range * a ? 2 : 1); }
    arcDots(g, e.x, e.y, k.range, e.aim - h, e.aim + h, col, 1, 2, Math.floor(now * 8)); for (i = 0; i < 3; i++) arcDots(g, e.x, e.y, k.range * ((a + i / 3) % 1), e.aim - h, e.aim + h, hi, 1, 3, i);
  }
  // 人的底下：衝鋒路徑、舉盾時牽引的範圍、牢不可破的腳下、暴怒的熱氣
  function under(g, e, v, now, x, y) {
    var c = C.at(e.ch), W = c.warplate, i, a, f, r = igOf(e.id);
    if (e.act === ACT.RWIND || e.act === ACT.RHOLD) lane(g, e, v, now, e.act === ACT.RHOLD); else if (v.igWind !== undefined && e.act !== ACT.ONRUSH) v.igWind = undefined;
    if (e.act === ACT.CAIM) { if (e.me) caneAim(g, e, now); } else if (v.igCane !== undefined) v.igCane = undefined;
    if (e.act === ACT.DRAGO) fan(g, e, v, now);
    if (locked(e.id)) { f = Math.floor(now * 10); arcDots(g, x, y + 2, 20 - f % 5, 0, TAU, R[3], 2, 3, f); arcDots(g, x, y + 2, 24, 0, TAU, R[1], 1, 2, f); }      // 鎖血：一圈一圈往身上收的紅光
    if ((e.fl & FL.BLOCK) && W && W.pull > 0) { f = Math.floor(now * 6); g.fillStyle = S[1]; for (i = 0; i < 48; i++) { if ((i + f) % 4 > 1) continue; a = i / 48 * TAU; px(g, x + Math.cos(a) * W.pull, y + Math.sin(a) * W.pull, 1); } for (i = 0; i < 6; i++) { a = i / 6 * TAU + 0.4; var rr = W.pull * (1 - (now * 0.9 + i * 0.37) % 1); g.fillStyle = S[2]; px(g, x + Math.cos(a) * rr, y + Math.sin(a) * rr, 1); } }      // 一圈很淡的點，和幾顆被吸進來的光點
    if (r && r[1] > 0) { f = Math.floor(now * 5); arcDots(g, x, y + 2, 19, 0, TAU, S[2], 1, 3, f); arcDots(g, x, y + 2, 22, 0, TAU, S[1], 1, 4, -f & 3); }
    if (r && r[2] > 0) { f = Math.floor(now * 7); for (i = 0; i < 10; i++) { if (hash(i, f) < 0.4) continue; a = hash(i + 9, f >> 1) * TAU; g.fillStyle = R[i & 1 ? 1 : 0]; px(g, x + Math.cos(a) * rnd(8, 17), y + 2 + Math.sin(a) * rnd(8, 17), 2); } }
  }
  // 蓋在人身上的：暴怒的甲縫和龍紋、龍紋亮一下、盾擋多寬
  function over(g, e, v, now, x, y, ch, p, dir) {
    var on = (e.fl & FL.BLOCK) !== 0, w = WP[e.w], r = igOf(e.id), t = v.igCrest === undefined ? 9 : now - v.igCrest, a, f, ck = sk(C.at(e.ch), 'bastion');
    if (locked(e.id)) stamp(g, glowSheet(ch, 'red', Math.floor(now * 9) & 1), ch, dir, p, x, y);      // 鎖血：甲縫紅得發亮，心跳一樣地閃
    else if (r && r[2] > 0) stamp(g, glowSheet(ch, 'red', (Math.floor(now * 5) % 5 < 2 || t < 0.1) ? 1 : 0), ch, dir, p, x, y);
    else if (r && r[1] > 0 && Math.floor(now * 3) % 3 === 0) stamp(g, glowSheet(ch, 'crest', 0), ch, dir, p, x, y);
    if (t >= 0 && t < 0.28 && (t < 0.08 || t > 0.14)) stamp(g, glowSheet(ch, 'crest', t < 0.2 ? 1 : 0), ch, dir, p, x, y);
    if (scaled(e.id) || e.act === ACT.DRAGO) stamp(g, glowSheet(ch, 'eyes', Math.floor(now * 6) & 1), ch, dir, p, x, y);
    if (e.act === ACT.DRAGO) dragon(g, v, now, x, y - 22);
    if (on && w && w.sunder) { a = (r && r[1] > 0 && ck ? ck.arc : w.braceArc) * D2R / 2; f = Math.floor(now * 7); arcDots(g, x, y, 21, e.aim - a, e.aim + a, S[2], 1, 2, f); arcDots(g, x, y, 22, e.aim - 0.5, e.aim + 0.5, r && r[1] > 0 ? S[4] : S[3], 1, 0); if (r && r[1] > 0) arcDots(g, x, y, 24, e.aim - a, e.aim + a, S[3], 1, 3, -f); }
  }

  // ---------------------------------------------------------------- 化形抬起的龍首（V0.68.1）：正面的龍頭，四格——從盾上升起、張開、吼（嘴裡透光）、散掉。只畫左半邊，右半邊對稱
  var HEAD = ['......a.........', '......ab........', '...a..abb.......', '...ab..abb......', '....abb.abb...aa', '.....abbabbbaabb', '..aa..abbbbbbbbc', '...abbabbbccbbbc', '....abbbbccccbbc', 'a...abbbccddccbc', 'aab.abbccdeedcbc', '.abbabbbcdeedcbb', '..abbbbbbccccbbc', '....abbbbbbbbbcc', '.aa..abbbbbbccbb', '..aabbbbbbbcbbbb', '.....abbbbbbbfbb', '....aabbbwbbbbbb', '..aa..abbwwbwbbw', '.a....abbommmmmm', '......abbommmmmm', '.......abbwbbmmm', '.......abbwwbwbw', '........abbbbbbb', '.........aabbbbb', '........a..aabbb', '.......a.....a.a'], heads = {};
  function headImg(f) {
    if (heads[f]) return heads[f]; var c = document.createElement('canvas'), g, x, y, k, col, P = { a: R[1], b: R[2], c: R[3], d: '#2a0a0c', e: '#ffffff', f: '#2a0a0c', w: '#ffe8d0', o: R[1], m: f === 2 ? '#ffd0a0' : '#3a0e12' }; c.width = 32; c.height = 27; g = c.getContext('2d');
    for (y = 0; y < 27; y++) for (x = 0; x < 32; x++) { k = HEAD[y][x < 16 ? x : 31 - x]; if (k === '.' || k === undefined) continue; if (f === 0 && y < 12 && hash(x, y) < 0.45) continue; if (f === 3 && hash(x + 3, y) < 0.55) continue; col = P[k]; if (k === 'b' && ((x + y * 2) % 5 === 0)) col = R[1]; g.fillStyle = f === 3 ? R[1] : col; g.fillRect(x, y, 1, 1); }
    return (heads[f] = c);
  }
  function dragon(g, v, now, x, y) { var a = now - (v.igDrg || now), k = v.igRoared === undefined ? -1 : now - v.igRoared, f = k >= 0 ? (k < 0.3 ? 2 : 3) : a < 0.16 ? 0 : 1, up = k >= 0 ? 12 : [0, 4, 8, 11, 12][Math.min(4, Math.floor(a / 0.08))], j = f === 2 ? (Math.floor(now * 40) & 1) : 0; if (k > 0.5) return; g.drawImage(headImg(f), Math.round(x) - 16 + j, Math.round(y) - 14 - up); }

  // ---------------------------------------------------------------- 擲出去的鐧（V0.68.1；事件格式照毀滅之戟的 hl）
  function rodImg(a) { var i = ((Math.round(a / (Math.PI / 8)) % 16) + 16) % 16, D, c, im; if (rods[i]) return rods[i]; if (!MD || !MD.rod) return null; D = MD.rod(null, i); c = document.createElement('canvas'); c.width = D.w; c.height = D.h; im = c.getContext('2d').createImageData(D.w, D.h); im.data.set(D.data); c.getContext('2d').putImageData(im, 0, 0); return (rods[i] = { c: c, cx: D.cx, cy: D.cy }); }
  function onCane(e, t, ctx) {
    var id = e[1], ph = e[2], x = e[3], y = e[4], k = sk(ctx.charOfId(id), 'javelin'), me = id === ctx.me, q = ctx.quiet, S0 = Audio(), X = FX(), c = canes[id], p;
    if (!k) return;
    if (ph === 1) { canes[id] = { ph: 1, x0: x, y0: y, x1: e[5], y1: e[6], dur: Math.max(0.03, e[7] || 0.1), t: 0, x: x, y: y, a: Math.atan2(e[6] - y, e[5] - x), d0: c && c.ph === 1 ? c.d0 + Math.hypot(x - c.x0, y - c.y0) : 0, k: k }; if (!q && !e[9]) { X.dust(x, y + 4, 8, 50); if (S0) S0.play('igcane', x, y, undefined, me ? 1 : 0.8, 700); if (me) X.shake(3.5, 0.18); } return; }
    if (ph === 2) {
      canes[id] = { ph: 2, x: x, y: y, a: c ? c.a : 0, t: 0, k: k }; if (q) return;
      shot('slam', x, y, 0.36, { r: e[6] || k.blastRadius, hot: false }); rubble(x, y, 14, 150); sparks(x, y, 9, 150, 0.45, { c: Y, g: 80 }); X.dust(x, y, 10, 70); if (RS) { RS.mark('crack', { x: x, y: y, r: (e[6] || 50) * 0.7, n: 9, th: 2, m: 'stone', t: 7 }); RS.add('burst', { x: x, y: y, r: (e[6] || 50) * 0.8, n: 13, m: 'dust', at: 0.2, t: 1.2 }); }
      if (S0) S0.play('igcaneland', x, y, undefined, me ? 1 : 0.85, 800); if (me) X.shake(5, 0.25); return;
    }
    if (ph === 3) { canes[id] = { ph: 3, x: x, y: y, a: 0, t: 0, id: id, k: k, spin: 0 }; if (!q) { sparks(x, y, 6, 90, 0.35, { c: Y }); if (S0) S0.play('igcaneback', x, y, undefined, me ? 0.9 : 0.6); } return; }
    delete canes[id]; if (ph === 4) { if (!q) { p = ctx.entOf(id); sparks(x, y, 7, 90, 0.3, { c: S.slice().reverse() }); if (S0) S0.play('igblock', x, y, undefined, me ? 0.7 : 0.4); } if (me) ctx.HUD.toast('鐧回到手上', S[3]); } else if (!q) X.dust(x, y, 4, 24);
  }
  function stepCanes(dt, ents) {
    for (var id in canes) {
      var c = canes[id], k, e, dx, dy, d, st; c.t += dt;
      if (c.ph === 1) { k = Math.min(1, c.t / c.dur); c.x = c.x0 + (c.x1 - c.x0) * k; c.y = c.y0 + (c.y1 - c.y0) * k; if (c.t > c.dur + 0.4) delete canes[id]; else if (!low() || Math.random() < 0.5) { d = c.d0 + Math.hypot(c.x - c.x0, c.y - c.y0); bit(c.x - Math.cos(c.a) * 12 + rnd(-2, 2), c.y - Math.sin(c.a) * 12 + rnd(-2, 2), -Math.cos(c.a) * 40, -Math.sin(c.a) * 40, 0.3, { c: d > c.k.range * 0.6 ? [R[4], R[3], R[2]] : [S[4], S[3], S[1]] }); } }
      else if (c.ph === 3) { e = null; for (k = 0; ents && k < ents.length; k++) if (ents[k].id === c.id) e = ents[k]; if (!e || c.t > 5) { if (c.t > 5) delete canes[id]; continue; } dx = e.x - c.x; dy = e.y - c.y; d = Math.hypot(dx, dy) || 1; st = Math.min(d, c.k.returnSpeed * dt); c.x += dx / d * st; c.y += dy / d * st; c.a += dt * 22; }
      else if (c.t > 12) delete canes[id];
    }
  }
  function drawCanes(g) {
    for (var id in canes) {
      var c = canes[id], I = rodImg(c.a), i, d, n, f; if (!seen(c.x, c.y, 40)) continue;
      if (c.ph === 1) { d = c.d0 + Math.hypot(c.x - c.x0, c.y - c.y0); f = d / c.k.range; n = Math.min(Math.hypot(c.x - c.x0, c.y - c.y0), 30 + f * 60); for (i = 12; i < n; i += 2) { if (i > n * 0.5 && i % 4) continue; g.fillStyle = i < n * 0.35 ? S[4] : f > 0.6 ? R[3] : S[3]; px(g, c.x - Math.cos(c.a) * i, c.y - Math.sin(c.a) * i, i < n * 0.35 ? 2 : 1); } }      // 後面拖著的光：飛得越遠越長、越紅
      else if (c.ph === 2) { g.fillStyle = S[0]; g.fillRect(Math.round(c.x) - 5, Math.round(c.y) + 2, 11, 3); if (Math.floor(c.t * 2) & 1) arcDots(g, c.x, c.y, 9, 0, TAU, S[2], 1, 3, 0); }
      else arcDots(g, c.x, c.y, 13, c.a, c.a + 2.2, S[3], 2, 0);
      if (I) g.drawImage(I.c, Math.round(c.x) - I.cx, Math.round(c.y) - I.cy); else { g.fillStyle = S[2]; for (i = -12; i < 13; i++) px(g, c.x + Math.cos(c.a) * i, c.y + Math.sin(c.a) * i, 3); }
    }
  }

  // ---------------------------------------------------------------- 被龍吼掀到半空（任何角色）：畫高幾個像素——很快彈上去、停在半空慢慢晃、最後砸下來。Net.lf = [[誰, 還剩, 一共], …]
  function liftH(e, v, now) { var l = Net().lf || NONE, i, a; for (i = 0; i < l.length; i++) if (l[i][0] === e.id) { if (v && !(now - v.igUp < l[i][2] + 0.3)) v.igUp = now - (l[i][2] - l[i][1]); a = v ? now - v.igUp : l[i][2] - l[i][1]; var T = l[i][2]; return Math.round(a < 0.16 ? 30 * (a / 0.16) * (2 - a / 0.16) : a > T - 0.12 ? 30 * Math.max(0, (T - a) / 0.12) : 30 + Math.sin(now * 5 + e.id) * 2); } return 0; }

  // ---------------------------------------------------------------- 蓋在所有人上面的一次性特效（四格）
  var DRAW = {
    // 盾擋下一個東西：盾前一道往外推的弧，中間一個十字的亮點
    clang: function (g, s, f) { var r = 3 + f * 4; arcDots(g, s.x, s.y, r, s.a - 1.1, s.a + 1.1, [S[4], S[3], S[2], S[1]][f], f === 0 ? 2 : 1, f < 2 ? 0 : 2, s.seed); if (f < 2) { g.fillStyle = S[4]; g.fillRect(s.x - 3 + f, s.y, 7 - f * 2, 1); g.fillRect(s.x, s.y - 3 + f, 1, 7 - f * 2); } },
    // 橫掃的那一大圈：從右後掃到左前（sweep 隨時間往前推，尾巴斷成點）
    sweep: function (g, s, f) { var i, a0 = s.a + 2.3, sp = -4.2, k = clamp01(s.t / s.dur * 1.25), from = Math.max(0, k - 0.45); for (i = 0; i < 4; i++) arcDots(g, s.x, s.y, s.r - i * 3, a0 + sp * (from + (k - from) * i * 0.14), a0 + sp * k, i === 0 ? S[4] : i === 1 ? S[3] : (s.hot ? R[2] : S[2]), i < 2 ? 2 : 1, f === 3 ? 3 : i > 1 ? 2 : 0, s.seed); },
    // 砸地：往外的衝擊圈，一圈比一圈碎
    slam: function (g, s, f) { var r = s.r * [0.35, 0.65, 0.88, 1][f]; arcDots(g, s.x, s.y, r, 0, TAU, [S[4], S[3], S[2], S[1]][f], f === 0 ? 3 : 2, f < 2 ? 0 : 2, s.seed); arcDots(g, s.x, s.y, r * 0.7, 0, TAU, s.hot ? R[3 - Math.min(3, f)] : E[Math.min(2, f)], 2, 3, s.seed + f); for (var i = 0; i < 9; i++) { var a = hash(i, s.seed) * TAU, d; g.fillStyle = f < 2 ? E[0] : E[2]; for (d = r * 0.2; d < r * (0.6 + hash(i + 4, s.seed) * 0.4); d += 2) px(g, s.x + Math.cos(a + Math.sin(d * 0.3 + i) * 0.12) * d, s.y + Math.sin(a + Math.sin(d * 0.3 + i) * 0.12) * d, f < 2 ? 2 : 1); } },
    // 打中：一記沉重的星形衝擊
    crush: function (g, s, f) { for (var i = 0; i < 7; i++) { var a = s.a + (i - 3) * 0.42, d, r0 = 3 + f * 4, r1 = (i & 1 ? 9 : 15) + f * 5; g.fillStyle = [S[4], Y[1], S[2], S[1]][f]; for (d = r0; d < r1; d += f === 3 ? 3 : 1) px(g, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, f === 0 ? 2 : 1); } },
    // 牢不可破發動：八片銀色的甲片從外面合攏過來，扣在身上
    lock: function (g, s, f) { var r = [34, 24, 16, 14][f], i, a, j; for (i = 0; i < 8; i++) { a = i * TAU / 8 + 0.2; g.fillStyle = f < 2 ? S[3] : f === 2 ? S[4] : S[2]; for (j = -3; j <= 3; j++) px(g, s.x + Math.cos(a) * r - Math.sin(a) * j * 1.5, s.y + Math.sin(a) * r + Math.cos(a) * j * 1.5, f === 3 ? 1 : 2); } },
    // 鐵山靠踏地：腳下一圈方正的震波，中間一個腳印一樣的裂口
    stomp: function (g, s, f) { var r = [8, 15, 21, 26][f], i, a; for (i = 0; i < 28; i++) { if (f > 1 && i % 2) continue; a = i / 28 * TAU; g.fillStyle = [S[4], S[3], E[0], E[1]][f]; px(g, s.x + Math.cos(a) * r, s.y + 4 + Math.sin(a) * r * 0.8, f === 0 ? 3 : f < 3 ? 2 : 1); } if (f < 3) { g.fillStyle = E[2]; g.fillRect(s.x - 5, s.y + 4, 11, 2); g.fillRect(s.x - 1, s.y + 1, 2, 8); } },
    // 鐵山靠撞上：垂直於衝撞方向的一面震波，往前炸開
    burst: function (g, s, f) { var c = Math.cos(s.a), n = Math.sin(s.a), i, d = f * 7, h = 12 + f * 7; for (i = -h; i <= h; i += f === 3 ? 3 : 1) { g.fillStyle = Math.abs(i) < h * 0.5 ? [S[4], S[4], S[3], S[1]][f] : [S[4], Y[1], S[2], S[1]][f]; var b = d - Math.abs(i) * Math.abs(i) / (h * 2.2); px(g, s.x + c * b - n * i, s.y + n * b + c * i, f < 2 ? 3 : 2); } for (i = -3; i <= 3; i++) { for (b = 6 + d; b < 16 + d * 1.6 - Math.abs(i) * 2; b += f === 3 ? 3 : 1) { g.fillStyle = f < 2 ? S[4] : S[2]; px(g, s.x + c * b - n * i * 6, s.y + n * b + c * i * 6, 1); } } },
    // 龍吼：三道一前一後往外推的扇形音浪，後面的地往前裂開
    bellow: function (g, s, f) { var k = clamp01(s.t / s.dur), i, r; for (i = 0; i < 4; i++) { r = s.r * Math.min(1, k * 1.5 - i * 0.16); if (r < 8) continue; arcDots(g, s.x, s.y, r, s.a - s.h, s.a + s.h, i === 0 ? '#ffffff' : i === 1 ? R[4] : i === 2 ? R[3] : R[2], i < 2 ? 3 : 2, k > 0.7 ? 2 : i > 1 ? 2 : 0, s.seed + i); } for (i = 0; i < 9; i++) { var a = s.a + (i / 8 - 0.5) * s.h * 1.9, d, m = s.r * Math.min(1, k * 1.4) * (0.7 + hash(i, s.seed) * 0.3); g.fillStyle = k < 0.5 ? E[0] : E[2]; for (d = 14; d < m; d += k > 0.7 ? 4 : 2) { var w = a + Math.sin(d * 0.17 + i * 2) * 0.05; px(g, s.x + Math.cos(w) * d, s.y + Math.sin(w) * d, 2); } } },
    // 逆鱗：盾前一道豎著的紅光，像一隻睜開的眼
    scale: function (g, s, f) { var w = [3, 10, 15, 9][f], i, h; for (i = -w; i <= w; i++) { h = Math.round((1 - Math.abs(i) / (w + 1)) * [1, 5, 6, 2][f]); g.fillStyle = [R[4], R[3], R[3], R[1]][f]; g.fillRect(s.x + i, s.y - h, 1, 1); g.fillRect(s.x + i, s.y + h, 1, 1); } if (f < 3) { g.fillStyle = '#ffffff'; g.fillRect(s.x, s.y - [1, 4, 5][f], 1, [3, 9, 11][f]); } },
    // 暴怒發動：一圈紅光爆開，往外的熱浪
    roar: function (g, s, f) { var r = 10 + f * 11; arcDots(g, s.x, s.y, r, 0, TAU, [R[4], R[3], R[2], R[1]][f], f < 2 ? 3 : 2, f < 2 ? 0 : 2, s.seed); for (var i = 0; i < 12; i++) { var a = i * TAU / 12 + hash(i, s.seed) * 0.3, d; g.fillStyle = f < 2 ? R[3] : R[1]; for (d = r + 2; d < r + 8 + hash(i + 3, s.seed) * 9; d += f === 3 ? 3 : 1) px(g, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, 1); } }
  };
  function drawTop(g, cam, now, ents) {
    var i, s, m; g.globalAlpha = 1; drawCanes(g);
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t < 0 || !DRAW[s.k] || !seen(s.x, s.y, s.k === 'bellow' ? 220 : 70)) continue; if (s.who) for (var j = 0; ents && j < ents.length; j++) if (ents[j].id === s.who) { s.x = Math.round(ents[j].x); s.y = Math.round(ents[j].y); } DRAW[s.k](g, s, Math.min(3, Math.floor(s.t / s.dur * 4))); }
    for (i = 0; i < bits.length; i++) { m = bits[i]; if (m.t < 0) continue; g.fillStyle = m.c[Math.min(m.c.length - 1, Math.floor(m.t / m.dur * m.c.length))]; var z = m.k === 1 ? 1 + Math.floor(m.t / m.dur * 3) : m.s; g.fillRect(Math.round(m.x) - (z >> 1), Math.round(m.y - (m.h || 0)) - (z >> 1), z, z); if (m.k === 1 && z > 1) { g.fillRect(Math.round(m.x) + z - 1, Math.round(m.y) - 1, 1, 1); } }
  }
  function update(dt, t, ents) {
    var i, m; if (dt <= 0) return; stepCanes(dt, ents);
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } if (m.t < 0) continue; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
  }
  // 平常就有的：蓄力時鐧在地上拖出火花、衝鋒的火花和土石、暴怒的白氣和腳下的碎石、沉重的腳步
  function ambient(e, v, t, cdef) {
    if (!isGuard(cdef) || !e.alive) return; var S0 = Audio(), ca = Math.cos(e.aim), sa = Math.sin(e.aim), x, y, hot = raging(e.id), me = !!e.me;
    if (e.act === ACT.RWIND || e.act === ACT.RHOLD) {
      x = e.x - ca * 17 - sa * 10; y = e.y - sa * 17 + ca * 10;
      if (t - (v.igA || 0) > (e.act === ACT.RHOLD ? 0.05 : 0.1)) { v.igA = t; sparks(x, y, 1, 60, 0.35, { c: Y, g: 60 }, e.aim + Math.PI, 1); if (Math.random() < 0.3) bit(x, y, rnd(-8, 8), rnd(-10, 0), 0.5, { c: E, s: 2 }); }
    } else if (e.act === ACT.ONRUSH) {
      if (t - (v.igA || 0) > 0.022) { v.igA = t; x = e.x - ca * 16 - sa * 12; y = e.y - sa * 16 + ca * 12; sparks(x, y, 3, 130, 0.4, { c: Y, g: 90 }, e.aim + Math.PI, 0.6); bit(e.x + rnd(-7, 7), e.y + 4 + rnd(-4, 4), -ca * 40 + rnd(-15, 15), -sa * 40 + rnd(-15, 15), 0.5, { c: E, s: 2, g: 40 }); }
      if (t - (v.igF || 0) > 0.16) { v.igF = t; if (S0) S0.play('igstep', e.x, e.y, undefined, me ? 1 : 0.8); if (me) FX().shake(2.6, 0.12); if (RS) RS.mark('crack', { x: e.x, y: e.y + 4, r: 9, n: 5, th: 2, m: 'stone', t: 5 }); }
    } else if (v.moving) {                                 // 每一步：揚一點塵；暴怒時帶起碎石
      if (t - (v.igF || 0) > (hot ? 0.24 : 0.42)) { v.igF = t; if (hot) { rubble(e.x + rnd(-5, 5), e.y + 5, 3, 55); if (S0) S0.play('igstep', e.x, e.y, undefined, me ? 0.45 : 0.3); } else FX().dust(e.x, e.y + 5, 2, 12); }
    }
    if (hot && t - (v.igB || 0) > 0.75) { v.igB = t; for (var i = 0; i < 4; i++) bit(e.x + ca * 11 + rnd(-1, 1), e.y + sa * 11 + rnd(-1, 1), ca * rnd(14, 34) + rnd(-7, 7), sa * rnd(14, 34) - 6, rnd(0.45, 0.8), { k: 1, c: B, drag: 1.6, wait: i * 0.05 }); }      // 從面甲前面呼出一口白氣
    else if (!hot && !v.moving && t - (v.igB || 0) > 3.4) { v.igB = t; bit(e.x + ca * 10, e.y + sa * 10, ca * 12, sa * 12 - 4, 0.6, { k: 1, c: [B[1], B[2]], drag: 1.6 }); }
    if (locked(e.id) && t - (v.igK || 0) > 0.05) { v.igK = t; var la = rnd(0, TAU); bit(e.x + Math.cos(la) * 26, e.y + Math.sin(la) * 26, -Math.cos(la) * 70, -Math.sin(la) * 70, 0.35, { c: [R[2], R[3], R[4]], drag: 0.2 }); }      // 鎖血：血氣往身上收
    if (e.act === ACT.CAIM && t - (v.igA || 0) > 0.09) { v.igA = t; bit(e.x - ca * 6 - sa * 9 + rnd(-3, 3), e.y - sa * 6 + ca * 9 + rnd(-3, 3), rnd(-6, 6), rnd(-18, -6), 0.4, { c: [S[4], S[3], S[1]] }); }
    if (e.act === ACT.DRAGO && t - (v.igA || 0) > 0.03) { v.igA = t; bit(e.x + rnd(-16, 16), e.y + rnd(0, 10), rnd(-6, 6), rnd(-60, -25), rnd(0.3, 0.6), { c: Math.random() < 0.5 ? E : [R[4], R[3], R[1]], s: 2, drag: 1 }); }
    if (hot && t - (v.igE || 0) > 0.12) { v.igE = t; bit(e.x + rnd(-9, 9), e.y + rnd(-8, 6), rnd(-5, 5), rnd(-26, -12), rnd(0.35, 0.6), { c: [R[4], R[3], R[2], R[1]], drag: 0.8 }); }
  }
  // 自己衝的時候：照起點、方向、時間把位置補成平滑的（伺服器一個 tick 一格）
  function place(ents, t, V) {
    var i, e, r, k, v; for (i = 0; ents && i < ents.length; i++) { e = ents[i]; if (!e.me) continue; v = V(e.id);
      if (e.act === ACT.ONRUSH && v.igRush) { r = v.igRush; k = r.len * Math.pow(clamp01(went(r, t) / r.dur), 1.35); e.x = r.x + Math.cos(r.a) * k; e.y = r.y + Math.sin(r.a) * k; }
      else if (e.act === ACT.WARD && v.igRun) { r = v.igRun; k = clamp01((t - r.t) / r.dur); e.x = r.x0 + (r.x1 - r.x0) * k; e.y = r.y0 + (r.y1 - r.y0) * k; } return; }
  }

  // ---------------------------------------------------------------- 鐧、盾擊、命中
  function swing(e, v, r, follow) {
    var X = FX(), w = WP[v.swingW], hot = raging(e.id), ck, half; follow = follow || function () { return e; };
    if (v.swingBash) { ck = sk(C.at(e.ch), 'bastion'); half = ck.bashArc * D2R / 2; X.arc(follow, e.aim - half, e.aim + half, ck.bashRange * 0.8, 0.18, S[4], 4, { th: 6, t: 0.4 }); X.arc(follow, e.aim - half * 0.8, e.aim + half * 0.8, ck.bashRange * 0.55, 0.14, S[3], 2); sparks(e.x + Math.cos(e.aim) * 16, e.y + Math.sin(e.aim) * 16, 5, 90, 0.3, { c: Y }, e.aim, 1.2); return; }
    half = w.arc * D2R / 2; X.arc(follow, e.aim - half, e.aim + half, r, w.active + 0.16, hot ? R[3] : w.arcColor || S[3], 7, { th: 7, t: 0.6 }); X.arc(follow, e.aim - half * 0.85, e.aim + half * 0.85, r - 5, w.active + 0.1, w.arcColor2 || S[4], 2);
  }
  // kind = 技能（'' = 鐧）
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe, att) {
    var X = FX(), S0 = Audio(), big = mine || onMe;
    X.blood(x, y, dir, Math.min(2.6, dmg / 20), true);
    if (kind === 'bastion') { shot('crush', Math.round(x), Math.round(y), 0.18, { a: dir }); sparks(x, y, 5, 110, 0.3, { c: Y }, dir, 0.8); if (S0) S0.play('igbash', x, y, undefined, big ? 1 : 0.6); X.contact(x, y, dir, 1, S[4]); if (big) { X.hitstop(0.05); X.shake(3, 0.14); } return; }
    if (kind === 'javelin') { X.impact(x, y, dir, dmg > 90 ? 2 : 1); shot('crush', Math.round(x), Math.round(y), 0.22, { a: dir }); sparks(x, y, dmg > 90 ? 12 : 7, 180, 0.4, { c: Y }, dir, 0.6); if (S0) S0.play('igbash', x, y, undefined, big ? 1 : 0.7); X.contact(x, y, dir, dmg > 90 ? 3 : 1, S[4]); if (big) { X.hitstop(dmg > 90 ? 0.1 : 0.05); X.shake(dmg > 90 ? 6 : 3, 0.2); } return; }
    if (kind === 'lean') { X.contact(x, y, dir, 3, S[4]); if (big) X.hitstop(0.12); return; }      // 震波、聲音在 cs 階段 7
    if (kind === 'dragonroar') { X.impact(x, y, dir, 1.4); X.dust(x, y + 3, 9, 50); rubble(x, y, 6, 90); if (S0) S0.play('igstep', x, y, undefined, big ? 1 : 0.7); if (big) X.shake(4, 0.2); return; }
    if (kind === 'onrush') { X.impact(x, y, dir, dmg > 40 ? 2 : 1); if (dmg > 40) { shot('crush', Math.round(x), Math.round(y), 0.3, { a: dir }); sparks(x, y, 12, 190, 0.5, { c: Y, g: 60 }, dir, 0.9); X.contact(x, y, dir, 3, S[4]); if (big) { X.hitstop(0.15); X.shake(9, 0.34); } if (RS) RS.add('cone', { x: x, y: y, r: 36, a: dir, half: 0.6, m: 'iron', at: 0.06, t: 0.8 }); } return; }
    shot('crush', Math.round(x), Math.round(y), 0.24, { a: dir }); sparks(x, y, 8, 140, 0.4, { c: Y, g: 50 }, dir, 0.8); X.impact(x, y, dir, 1.2);
    if (S0) S0.play('melee', x, y, w, big ? 1 : 0.65); X.strike(2, x, y, dir, mine, { onMe: onMe, every: 1, col: S[4] }); if (big) { X.hitstop(0.09); X.shake(5, 0.2); }
    if (RS) RS.add('cone', { x: x, y: y, r: 24, a: dir, half: 0.6, m: 'iron', at: 0.04, t: 0.5 });
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet, X = FX(), x, y, hot = raging(id), i;
    if (ck.kind === 'bastion') {
      if (ph !== 1) return true;
      v.igRun = e[11] > 0 ? { t: t, dur: e[11], x0: e[7], y0: e[8], x1: e[9], y1: e[10] } : null; v.igCrest = t;
      if (me && e[3] > 0) H.toast(ck.name + '：消除了 ' + e[3] + ' 個負面狀態', S[3]); if (e[6] === ctx.me) H.toast(ctx.nameOf(id) + ' 擋在你前面', S[3]);
      if (q || !p) return true; x = e[7]; y = e[8]; shot('lock', Math.round(x), Math.round(y), 0.3, { who: id }); sparks(x, y, 10, 90, 0.4, { c: S.slice().reverse() }); X.dust(x, y + 5, 8, 50); if (RS) RS.add('ring', { x: x, y: y, r: 22, th: 4, m: 'iron', at: 0.12, t: 0.7 });
      if (S0) S0.play(e[11] > 0 ? 'igdash' : 'igbastion', x, y, undefined, me ? 1 : 0.75); if (e[11] > 0 && S0) S0.play('igbastion', e[9], e[10], undefined, me ? 0.7 : 0.5); if (me) X.shake(4, 0.2);
      if (e[11] > 0) for (i = 0; i < 9; i++) { var k = i / 8; bit(x + (e[9] - x) * k + rnd(-4, 4), y + (e[10] - y) * k + 4, rnd(-12, 12), rnd(-12, 2), 0.5, { c: E, s: 2, wait: k * e[11] }); }
      return true;
    }
    if (ck.kind === 'rage') {
      if (ph === 2) { if (me) H.toast('暴怒結束', '#c9c6d2'); return true; }
      if (ph !== 1) return true; v.igRoar = t; if (me && e[3] === 1) H.toast(ck.name + '：熱血沸騰帶來的暴怒', R[3]); if (q || !p) return true;
      shot('roar', Math.round(p.x), Math.round(p.y), 0.42, { who: id }); sparks(p.x, p.y, 20, 130, 0.6, { c: [R[4], R[3], R[2], R[1]], g: -30 }); rubble(p.x, p.y + 4, 10, 90); for (i = 0; i < 8; i++) bit(p.x + Math.cos(p.aim) * 10, p.y + Math.sin(p.aim) * 10, Math.cos(p.aim) * rnd(10, 50) + rnd(-20, 20), Math.sin(p.aim) * rnd(10, 50) + rnd(-20, 20), rnd(0.5, 0.9), { k: 1, c: B });
      if (RS) { RS.add('burst', { x: p.x, y: p.y, r: 34, n: 13, m: 'ember', at: 0.16, t: 1 }); RS.mark('crack', { x: p.x, y: p.y + 3, r: 18, n: 7, th: 2, m: 'stone', t: 6 }); }
      if (S0) S0.play('igrage', p.x, p.y, undefined, me ? 1 : 0.85, 700); if (me) X.shake(6, 0.4); return true;
    }
    if (ck.kind === 'javelin') {
      if (ph === 0) { if (me) H.toast('鐧還沒飛回來', '#c9c6d2'); }
      else if (ph === 3) { v.igCane = t; if (!q && p && S0) S0.play('igcanewind', p.x, p.y, undefined, me ? 0.9 : 0.6); }
      else if (ph === 9) { if (!q && p) { sparks(p.x - Math.sin(p.aim) * 9, p.y + Math.cos(p.aim) * 9, 8, 80, 0.35, { c: S.slice().reverse() }); if (S0) S0.play('igfull', p.x, p.y, undefined, me ? 0.8 : 0.5); } if (me) H.toast(ck.name + '：蓄滿了，放開就擲；飛得越遠越痛', S[3]); }
      else if (ph === 4) { v.igCane = undefined; if (me) H.toast(ck.name + (e[3] ? '：取消' : '：被打斷了') + '（冷卻 ' + ck.cancelCooldown + ' 秒）', '#c9c6d2'); if (!q && p && S0) S0.play('igdrop', p.x, p.y, undefined, me ? 0.7 : 0.5); }
      else if (ph === 1) { v.igThrow = t; v.igCane = undefined; }
      return true;
    }
    if (ck.kind === 'lean') {
      if (ph === 1) { v.igLean = t; v.igLeanHit = undefined; if (q) return true; x = e[6]; y = e[7]; shot('stomp', Math.round(x), Math.round(y), 0.28, {}); rubble(x, y + 4, 12, 120); X.dust(x, y + 4, 10, 70); if (RS) RS.mark('crack', { x: x, y: y + 4, r: 20, n: 8, th: 3, m: 'stone', t: 7 }); if (S0) S0.play('iglean', x, y, undefined, me ? 1 : 0.8); if (me) X.shake(5, 0.16); }
      else if (ph === 7) { v.igLeanHit = t; if (q) return true; i = p ? p.aim : 0; shot('burst', e[6], e[7], 0.26, { a: i }); sparks(e[6], e[7], 14, 210, 0.4, { c: Y }, i, 0.9); rubble(e[6], e[7], 6, 130); if (RS) RS.add('cone', { x: e[6], y: e[7], r: 40, a: i, half: 0.7, m: 'iron', at: 0.05, t: 0.7 }); if (S0) S0.play('igleanhit', e[6], e[7], undefined, me ? 1 : 0.9, 700); if (me) X.shake(9, 0.26); }
      else if (ph === 2 && v.igLeanHit === undefined) v.igLeanHit = t - 0.2;
      return true;
    }
    if (ck.kind === 'dragonroar') {
      if (ph === 5) { v.igDrg = t; v.igRoared = undefined; if (q || !p) return true; X.dust(e[6], e[7] + 5, 10, 50); if (RS) RS.mark('crack', { x: e[6], y: e[7] + 4, r: 22, n: 9, th: 2, m: 'stone', t: 6 }); if (S0) S0.play('igdrgup', e[6], e[7], undefined, me ? 1 : 0.85, 700); if (me) X.shake(3, 0.4); }
      else if (ph === 1) {
        v.igRoared = t; if (q) return true; x = e[6]; y = e[7]; shot('bellow', x, y, 0.5, { a: e[8], r: e[9], h: e[10] * D2R / 2 });
        for (i = 0; i < (low() ? 14 : 30); i++) { var ra = e[8] + rnd(-0.5, 0.5) * e[10] * D2R, rd = rnd(20, e[9]); bit(x + Math.cos(ra) * rd, y + Math.sin(ra) * rd, Math.cos(ra) * 50, Math.sin(ra) * 50 - rnd(30, 90), rnd(0.5, 0.9), { c: E, s: i % 3 ? 2 : 3, g: 190, wait: rd / e[9] * 0.25, drag: 1.2 }); }
        if (RS) { for (i = 1; i <= 4; i++) RS.mark('crack', { x: x + Math.cos(e[8]) * i * 44, y: y + Math.sin(e[8]) * i * 44, r: 20 + i * 3, n: 7, th: 2, m: 'stone', t: 8 }); RS.add('fan', { x: x, y: y, r: e[9] * 0.9, a: e[8], half: e[10] * D2R / 2, m: 'dust', at: 0.3, t: 1 }); }
        if (S0) S0.play('igroar', x, y, undefined, me ? 1 : 0.95, 1000); X.shake(me ? 10 : 5, 0.6); if (me) { X.hitstop(0.08); H.toast(e[3] ? '掀起了 ' + e[3] + ' 個人' : '沒有吼到人', e[3] ? R[3] : '#c9c6d2'); }
      }
      return true;
    }
    // onrush
    if (ph === 0) { if (me) H.toast('鐧還沒飛回來', '#c9c6d2'); }
    else if (ph === 3) { v.igWind = t; v.igRush = null; if (!q && p && S0) S0.play('igwind', p.x, p.y, undefined, me ? 1 : 0.8); }
    else if (ph === 9) { v.igCrest = t; if (!q && p) { sparks(p.x - Math.cos(p.aim) * 14, p.y - Math.sin(p.aim) * 14, 10, 110, 0.4, { c: Y }); if (S0) S0.play('igfull', p.x, p.y, undefined, me ? 1 : 0.8); } if (me) H.toast(ck.name + '：蓄滿了，放開就衝', S[3]); }
    else if (ph === 4) { v.igWind = undefined; if (me) H.toast(e[3] ? ck.name + '：取消（冷卻 ' + ck.cancelCooldown + ' 秒）' : ck.name + '：被打斷了（冷卻 ' + ck.breakCooldown + ' 秒）', '#c9c6d2'); if (!q && p && S0) S0.play('igdrop', p.x, p.y, undefined, me ? 0.7 : 0.5); }
    else if (ph === 1) {
      v.igWind = undefined; v.igRush = { t: t, dur: Math.max(0.05, e[10]), x: e[6], y: e[7], a: e[8], len: e[9] }; if (q) return true;
      X.dust(e[6], e[7] + 4, 12, 70); rubble(e[6], e[7] + 4, 8, 90); if (S0) { S0.play('igrush', e[6], e[7], undefined, me ? 1 : 0.9, 700); } if (me) X.shake(5, 0.3);
      shot('sweep', Math.round(e[6]), Math.round(e[7]), e[10] * 0.72, { a: e[8], r: ck.reach, who: id, hot: hot, t: -e[10] * 0.2 }); if (RS) RS.mark('crack', { x: e[6], y: e[7] + 3, r: 16, n: 7, th: 2, m: 'stone', t: 6 });
    } else if (ph === 7) { if (v.igRush) v.igRush.t += ck.hang; if (!q && S0) S0.play('igsweep', e[6], e[7], e[3], me ? 1 : 0.9, 700); }      // 掃中：他自己也頓一下
    else if (ph === 8) {
      v.igSlam = t; v.igRush = null; if (q) return true; x = e[6]; y = e[7];
      shot('slam', x, y, 0.42, { r: e[8], hot: hot }); rubble(x, y, 18, 170); sparks(x, y, 12, 170, 0.5, { c: Y, g: 80 }); X.dust(x, y, 16, 90);
      if (RS) { RS.mark('crack', { x: x, y: y, r: e[8] * 0.85, n: 11, th: 3, m: 'stone', t: 9 }); RS.add('burst', { x: x, y: y, r: e[8] * 0.9, n: 15, m: 'dust', at: 0.24, t: 1.4 }); }
      if (S0) S0.play('igslam', x, y, undefined, me ? 1 : 0.9, 900); X.shake(me ? 11 : (PA.Game && PA.Game.nearCam && PA.Game.nearCam(x, y, 160) ? 7 : 0) || 0.01, 0.45); if (me) X.hitstop(0.09);
    }
    return true;
  }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, v, p, me, x, y, a;
    switch (e[0]) {
      case 'Ihb':                                          // 熱血沸騰：1 鎖血、2 結束（恢復生命，接著暴怒）
        me = e[1] === ctx.me; p = ctx.charOfId(e[1]).seethe; if (me && p) ctx.HUD.toast(e[2] === 1 ? p.name + '：' + p.lock + ' 秒內不會倒下' : p.name + '：恢復 ' + p.heal + ' 生命', R[3], e[2] === 1 ? 'tier' : undefined); if (q) return; x = e[3]; y = e[4];
        if (e[2] === 1) { shot('roar', x, y, 0.36, { who: e[1] }); sparks(x, y, 16, 120, 0.5, { c: [R[4], R[3], R[2], R[1]] }); if (S0) S0.play('iggrowl', x, y, undefined, me ? 1 : 0.85, 600); if (me) { X.hitstop(0.12); X.shake(7, 0.4); } } else sparks(x, y, 12, 70, 0.7, { c: [R[4], R[3], R[2]], g: -60 });
        return;
      case 'Ins':                                          // 逆鱗：盾上的龍眼亮紅
        me = e[1] === ctx.me; p = ctx.charOfId(e[1]).reversal; if (me && p) ctx.HUD.toast(p.name + '：' + p.time + ' 秒內每次攻擊 +' + p.damageAdd, R[3], 'tier'); if (q) return; p = ctx.entOf(e[1]); x = p ? p.x + Math.cos(p.aim) * 12 : e[2]; y = p ? p.y + Math.sin(p.aim) * 12 : e[3];
        shot('scale', Math.round(x), Math.round(y), 0.5, {}); sparks(x, y, 10, 110, 0.4, { c: [R[4], R[3], R[2]] }); if (S0) S0.play('igscale', x, y, undefined, me ? 1 : 0.8); return;
      case 'Ilf': v = ctx.V(e[1]); v.igUp = t; if (e[1] === ctx.me) ctx.HUD.toast('被龍吼掀到半空', R[3], 'tier'); if (q) return; X.dust(e[4], e[5] + 4, 10, 60); rubble(e[4], e[5], 8, 120); return;
      case 'Idp': v = ctx.V(e[1]); v.igUp = undefined; return;
      case 'Ibd': if (!q && X.bendBullet) X.bendBullet(e[1], e[2], e[5]); return;
      case 'Ibk':                                          // 盾擋下一個東西：龍紋亮一下
        v = ctx.V(e[1]); v.igCrest = t; if (q) return; me = e[1] === ctx.me; x = e[2]; y = e[3]; a = e[4] + Math.PI; p = ctx.entOf(e[1]); if (p) { x = p.x + Math.cos(p.aim) * 13; y = p.y + Math.sin(p.aim) * 13; a = p.aim; }
        shot('clang', Math.round(x), Math.round(y), 0.2, { a: a }); sparks(x, y, 5, 110, 0.3, { c: Y }, a, 1); if (t - (v.igS || 0) > 0.05) { v.igS = t; if (S0) S0.play('igblock', x, y, undefined, me ? 0.9 : 0.6); } if (me) X.shake(1.4, 0.08); return;
      case 'Icp':                                          // 壓到上限：甲片彈火花、悶響
        v = ctx.V(e[1]); if (q) return; me = e[1] === ctx.me; p = ctx.entOf(e[1]); x = p ? p.x - Math.cos(e[4]) * 7 : e[2]; y = p ? p.y - Math.sin(e[4]) * 7 : e[3];
        sparks(x, y, 9, 150, 0.45, { c: Y, g: 110 }, e[4] + Math.PI, 1.1); sparks(x, y, 3, 60, 0.5, { c: [S[3], S[2], S[1]], s: 2, g: 130 }, e[4] + Math.PI, 1.2); if (S0) S0.play('igcap', x, y, undefined, me ? 1 : 0.7); return;
    }
  }

  // ---------------------------------------------------------------- 倒下：四格逐格播完；幾秒後甲片一塊一塊散成鐵屑
  function corpse(g, c, now, ch) {
    if (!MD || !ch || !ch.imperial) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.3), sl = Math.min(4, c.push || 4) * k * (2 - k), p = (c.igBare && MD.POSE.FALL0 !== undefined ? MD.POSE.FALL0 : MD.POSE.FALL) + (a < 0.18 ? 0 : a < 0.38 ? 1 : a < 0.55 ? 2 : 3), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f, X, Yy;
    if (!c.igT && a >= 0.55) { c.igT = 1; rubble(c.x, c.y, 8, 80); FX().dust(c.x, c.y, 10, 50); if (Audio()) Audio().play('igstep', c.x, c.y, undefined, 1); }
    if (a < 5) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 5) / 0.13); if (f > 11) return true; if (c.igF !== f) { c.igF = f; bit(c.x + rnd(-12, 12), c.y + rnd(-10, 10), rnd(-10, 10), rnd(-10, 6), rnd(0.5, 0.9), { c: [S[2], S[1], S[0]], s: 2 }); }
    for (Yy = 0; Yy < n; Yy += 4) for (X = 0; X < n; X += 4) if (hash(X + 5, Yy) > (f + 1) / 12) g.drawImage(ch.sheet, p * n + X, dir * n + Yy, 4, 4, x + X, y + Yy, 4, 4);
    return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西：{ on, ward 牢不可破還剩, wardAll, rage, rageAll, wind 蓄力了幾秒（-1 = 沒有）, charge }
  function hudOf(mm) { var c = Net().char, r = mm && mm.ig; if (!c || !c.warplate) return null; return { on: true, ward: r ? r[0] : 0, wardAll: r ? r[1] : 0, rage: r ? r[2] : 0, rageAll: r ? r[3] : 0, wind: r && r[4] > 0 ? r[4] : -1, charge: r ? r[5] : 0,
    life: r && r[6] !== undefined ? r[6] : 0, scale: r ? r[7] || 0 : 0, scaleCd: r ? r[8] || 0 : 0, cane: r && r[9] > 0 ? r[9] : -1, caneAll: r ? r[10] || 0 : 0, bare: !!(Net().mine && (Net().mine[8] & 2)) }; }
  function reset() { bits.length = 0; shots.length = 0; canes = {}; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[禁軍] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { KINDS: KINDS, isMine: isMine, isGuard: isGuard, lift: lift, warding: warding, raging: raging, counts: function () { return { bits: bits.length, shots: shots.length, errors: Object.keys(errSeen), calls: calls }; } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.place = guard('place', place); api.onHit = guard('onHit', onHit); api.swing = guard('swing', swing); api.onSkill = guard('onSkill', onSkill, true); api.onEvent = guard('onEvent', onEvent);
  api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.reset = reset; api.onSwap = guard('onSwap', function (id, p, two) { var x = p.x, y = p.y - 2; shot(two ? 'scale' : 'crush', Math.round(x), Math.round(y), 0.3, { a: p.aim || 0 }); sparks(x, y, 9, 90, 0.35, { c: two ? [R[4], R[3], R[2]] : [S[4], S[3], S[2]] }); }); api.onCane = guard('onCane', onCane); api.liftH = guard('liftH', liftH, 0); api.locked = locked; api.scaled = scaled;
  PA.Bulwark = api;
})();
