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
 * 自己有一小池粒子（金色的火星、往上飄的光點、黑金的碎片、光柱），不佔用 effects.js 的粒子池；圓環、電弧、震動、殘影借用 PA.FX 的。
 * 時間一律用 performance.now() / 1000（和 game.js 的 nowS、render 的 st.now 同一個鐘），所以預警和伺服器的判定對得起來。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, C = PA.CHARACTERS, W = PA.WEAPONS, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  var FX = null;                                     // PA.FX（effects.js 比這個檔案晚載入也沒關係，用的時候才拿）
  function fx() { return FX || (FX = PA.FX); }
  var GOLD = ['#fffbe0', '#ffef9e', '#ffd84a', '#f2c037', '#b8860b', '#6b4a08'], INK = '#0c0a10', INK2 = '#1b1a22';
  var KINDS = { verdict: 1, impale: 1, crusade: 1, sever: 1 };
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
  function ring(x, y, r0, r1, dur, col) { var f = fx(); if (f) f.ring(x, y, r0, r1, dur, col || GOLD[2]); }

  // ---------------------------------------------------------------- 留在場上的東西
  var tgs = [];        // 預警 { shape, x, y, a, b, ang, t0, dur, follow, o }
  var hails = [];      // 釘雨 { x, y, r, t0 第一波落下, n, every, drops: [{ x, y, at, hit }] }
  var fallen = [];     // 插在地上的釘子（落下來的、從地裡伸出來的）{ x, y, t0, dur, h 多高, rise 幾秒伸到頂, big }
  var rifts = [];      // 地裂 { pts: [[x, y]…], t0, run 幾秒跑完, dur 留多久, w 幾條分岔 [[x0, y0, x1, y1, 出現的比例]] }
  var chases = [];     // 釘子追擊 { o, t, n, at: [每一根釘到的時間], from: [每一根出發的位置 dx, dy] }
  var flashes = [];    // 整片的金光（最大那一擊）{ x, y, r, t0, dur }
  function reset() { parts.length = 0; tgs.length = 0; hails.length = 0; fallen.length = 0; rifts.length = 0; chases.length = 0; flashes.length = 0; }

  // 一條裂痕：從 (x, y) 沿著 ang 走 len，一路左右抖；回傳折線的點
  function crackLine(x, y, ang, len, r, jag) {
    var pts = [[x, y]], d = 0, ux = Math.cos(ang), uy = Math.sin(ang);
    while (d < len) { d = Math.min(len, d + 4 + r() * 5); var o = d >= len ? 0 : (r() - 0.5) * 2 * jag; pts.push([x + ux * d - uy * o, y + uy * d + ux * o]); }
    return pts;
  }
  // 地裂：主幹一條、兩邊幾條短的分岔。run = 主幹從頭跑到尾幾秒（0 = 一出現就是整條）
  function addRift(x, y, ang, len, run, dur, seed, wide) {
    var r = rng(seed), main = crackLine(x, y, ang, len, r, wide ? 4 : 2.5), br = [], i;
    for (i = 1; i < main.length - 1; i++) {
      if (r() < (wide ? 0.75 : 0.55)) {
        var side = r() < 0.5 ? 1 : -1, ba = ang + side * (0.5 + r() * 0.7), bl = (wide ? 8 : 5) + r() * (wide ? 12 : 7);
        br.push([main[i][0], main[i][1], main[i][0] + Math.cos(ba) * bl, main[i][1] + Math.sin(ba) * bl, i / (main.length - 1)]);
      }
    }
    if (rifts.length > 40) rifts.shift();
    rifts.push({ pts: main, br: br, t0: performance.now() / 1000, run: run, dur: dur, len: len });
  }
  // 以 (x, y) 為中心往四周裂開的一圈裂痕（n 條、長 r）
  function addBurst(x, y, r, n, dur, seed, run) {
    var rr = rng(seed), i;
    for (i = 0; i < n; i++) addRift(x, y, i * TAU / n + (rr() - 0.5) * 0.5, r * (0.6 + rr() * 0.4), run || 0.12, dur * (0.8 + rr() * 0.4), (seed + i * 131) | 0, r > 50);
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

  // ---------------------------------------------------------------- 預警
  function drawTelegraph(g, T, t, ents) {
    var f = fx(), k = clamp01((t - T.t0) / T.dur), x = T.x, y = T.y, i, a, blink = (Math.floor(t * (k > 0.7 ? 18 : 9)) & 1), late = k > 0.75;
    if (T.follow) { for (i = 0; i < ents.length; i++) if (ents[i].id === T.follow && ents[i].alive) { x = T.x = ents[i].x; y = T.y = ents[i].y; break; } }
    var edge = late && blink ? GOLD[0] : GOLD[2];
    if (T.shape === 1) {                                 // 圓：外圈兩道線、一圈轉動的虛線，裡面一塊越脹越大的金光，時間到剛好填滿
      var r = T.a;
      g.globalAlpha = 0.10 + 0.06 * blink; g.fillStyle = GOLD[3]; f.pdisc(g, x, y, r);
      g.globalAlpha = 0.16 + 0.22 * k; g.fillStyle = GOLD[2]; f.pdisc(g, x, y, Math.max(1, r * k));
      g.globalAlpha = 0.95; g.fillStyle = edge; f.pring(g, x, y, r);
      g.globalAlpha = 0.5; g.fillStyle = GOLD[3]; f.pring(g, x, y, Math.max(1, r - 2));
      g.globalAlpha = 0.8; g.fillStyle = GOLD[1]; dring(g, x, y, r + 3, 3, t * 26);
      if (r >= 30) {                                     // 大圈：十字準線和四個角的刻度
        g.globalAlpha = 0.55; g.fillStyle = GOLD[2];
        for (i = 0; i < 8; i++) { a = i * TAU / 8 + t * 0.6; f.pline(g, x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6), x + Math.cos(a) * (r - 1), y + Math.sin(a) * (r - 1)); }
        g.globalAlpha = 0.35; f.pline(g, x - r * k, y, x + r * k, y); f.pline(g, x, y - r * k, x, y + r * k);
      } else { g.globalAlpha = 0.9; g.fillStyle = GOLD[0]; g.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); g.fillRect(Math.round(x), Math.round(y) - 1, 1, 3); }
    } else if (T.shape === 2) {                          // 扇形：兩條邊、外緣的弧，裡面從頂點往外填
      var half = T.b * Math.PI / 360, R = T.a, a0 = T.ang - half, a1 = T.ang + half;
      g.globalAlpha = 0.10 + 0.05 * blink; g.fillStyle = GOLD[3]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, R, a0, a1); g.closePath(); g.fill();
      g.globalAlpha = 0.14 + 0.2 * k; g.fillStyle = GOLD[2]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, Math.max(1, R * k), a0, a1); g.closePath(); g.fill();
      g.globalAlpha = 0.95; g.fillStyle = edge;
      f.pline(g, x, y, x + Math.cos(a0) * R, y + Math.sin(a0) * R); f.pline(g, x, y, x + Math.cos(a1) * R, y + Math.sin(a1) * R);
      for (a = a0; a <= a1; a += 1 / R) g.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y + Math.sin(a) * R), 1, 1);
      g.globalAlpha = 0.6; g.fillStyle = GOLD[1];
      for (i = 1; i <= 3; i++) { var rr = R * i / 4; for (a = a0; a <= a1; a += 3 / rr) g.fillRect(Math.round(x + Math.cos(a + t * 0.8 * (i & 1 ? 1 : -1) % (3 / rr)) * rr), Math.round(y + Math.sin(a) * rr), 1, 1); }
    } else {                                             // 長條：兩條邊線、前緣一道線，裡面一排往前跑的箭頭，從起點往前填
      var L = T.a, hw = T.b, ux = Math.cos(T.ang), uy = Math.sin(T.ang), nx = -uy, ny = ux, d;
      var quad = function (len) { g.beginPath(); g.moveTo(x + nx * hw, y + ny * hw); g.lineTo(x + ux * len + nx * hw, y + uy * len + ny * hw); g.lineTo(x + ux * len - nx * hw, y + uy * len - ny * hw); g.lineTo(x - nx * hw, y - ny * hw); g.closePath(); g.fill(); };
      g.globalAlpha = 0.09 + 0.05 * blink; g.fillStyle = GOLD[3]; quad(L);
      g.globalAlpha = 0.13 + 0.18 * k; g.fillStyle = GOLD[2]; quad(Math.max(1, L * k));
      g.globalAlpha = 0.95; g.fillStyle = edge;
      f.pline(g, x + nx * hw, y + ny * hw, x + ux * L + nx * hw, y + uy * L + ny * hw); f.pline(g, x - nx * hw, y - ny * hw, x + ux * L - nx * hw, y + uy * L - ny * hw);
      f.pline(g, x + ux * L + nx * hw, y + uy * L + ny * hw, x + ux * L - nx * hw, y + uy * L - ny * hw);
      g.globalAlpha = 0.7; g.fillStyle = GOLD[1];
      for (d = (t * 70) % 22; d < L - 4; d += 22) {       // 箭頭
        f.pline(g, x + ux * d + nx * hw * 0.6, y + uy * d + ny * hw * 0.6, x + ux * (d + 7), y + uy * (d + 7));
        f.pline(g, x + ux * d - nx * hw * 0.6, y + uy * d - ny * hw * 0.6, x + ux * (d + 7), y + uy * (d + 7));
      }
    }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 姿勢（public/js/knight.js 的 POSE）
  function gv(v) { return v.g || (v.g = { landT: -9, strikeT: -9, charge: false, strikeN: 0, arcT: 0, moteT: 0, fireT: -9, ghostT: 0, gainT: -9 }); }
  function pose(e, v, t, fl) {
    var KP = PA.Knight.POSE, s = gv(v), act = e.act, sw = W[v.swingW], st = t - v.swingT;
    if (act === ACT.VAULT) return (v.airK || 0) < 0.5 ? KP.VAULT_UP : KP.VAULT_DOWN;
    if (t - s.landT >= 0 && t - s.landT < 0.42) return KP.LAND;
    if (act === ACT.DECREE) return KP.CAST;
    if (act === ACT.CRUSADE) {
      if (!s.charge) return KP.OVER_UP;                  // 舉錘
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
      var ux = Math.cos(e.aim), uy = Math.sin(e.aim);
      g.globalAlpha = 0.25 + 0.75 * k;
      drawNail(g, nx + ux * 4, ny + uy * 4, ux, uy, 8, true);      // 尖端朝前（面向的方向），隨時可以射出去
    }
    g.globalAlpha = 1;
  }
  function under(g, e, v, t, x, y, ch, p, dir, fx0, fy0) {
    var f = fx(), n = domainOf(e), s = gv(v), i, a, gy = fy0 + 1, R = 11 + 5 * n, pul = 0.5 + 0.5 * Math.sin(t * 3.2);
    // ---- 腳下的神域光圈（畫在腳底的位置，不跟著跳起來）：1 層一圈、2 層兩圈加一片淡淡的光、3 層三圈加一個轉動的法陣
    if (n > 0) {
      g.globalAlpha = 0.04 + 0.02 * n + 0.03 * pul; g.fillStyle = GOLD[2]; f.pdisc(g, fx0, gy, R - 1);
      g.globalAlpha = 0.5 + 0.12 * n; g.fillStyle = GOLD[2]; f.pring(g, fx0, gy, R);
      g.globalAlpha = 0.7; g.fillStyle = GOLD[1]; dring(g, fx0, gy, R + 2, 2, t * 14);
      if (n >= 2) { g.globalAlpha = 0.55; g.fillStyle = GOLD[3]; f.pring(g, fx0, gy, R - 4); g.fillStyle = GOLD[1]; dring(g, fx0, gy, R - 7, 3, -t * 10); }
      if (n >= 3) {
        g.globalAlpha = 0.32 + 0.14 * pul; if (f.sigil) f.sigil(g, fx0, gy, R - 3, t * 0.9, GOLD[2], GOLD[4], 3, true);
        g.globalAlpha = 0.85; g.fillStyle = GOLD[0]; f.pring(g, fx0, gy, R + 5);
        g.globalAlpha = 0.6; g.fillStyle = GOLD[1];
        for (i = 0; i < 12; i++) { a = i * TAU / 12 - t * 0.7; f.pline(g, fx0 + Math.cos(a) * (R + 5), gy + Math.sin(a) * (R + 5), fx0 + Math.cos(a) * (R + 9), gy + Math.sin(a) * (R + 9)); }
      } else for (i = 0; i < 4 * n; i++) { a = i * TAU / (4 * n) + t * 0.5; g.globalAlpha = 0.8; g.fillStyle = GOLD[1]; g.fillRect(Math.round(fx0 + Math.cos(a) * (R - 2)), Math.round(gy + Math.sin(a) * (R - 2)), 1, 1); }
      g.globalAlpha = 1;
    }
    // ---- 輪廓的金光：剪影往外擴的那一圈疊上去（加亮），一脹一縮；層數越高疊越多層、越亮
    if (ch.halo) {
      var cell = ch.cell, sx = p * cell, sy = dir * cell, dx = x - ch.ax, dy = y - ch.ay, gain = t - s.gainT < 0.6 ? 1 - (t - s.gainT) / 0.6 : 0;
      g.globalCompositeOperation = 'lighter';
      g.globalAlpha = Math.min(1, 0.28 + 0.07 * n + 0.1 * pul + 0.5 * gain); g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy, cell, cell);
      if (n >= 2 || gain > 0) { g.globalAlpha = 0.04 + 0.03 * n + 0.3 * gain; g.drawImage(ch.halo, sx, sy, cell, cell, dx - 1, dy, cell, cell); g.drawImage(ch.halo, sx, sy, cell, cell, dx + 1, dy, cell, cell); }
      if (n >= 3 || gain > 0.4) { g.globalAlpha = 0.08 + 0.05 * pul + 0.3 * gain; g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy - 1, cell, cell); g.drawImage(ch.halo, sx, sy, cell, cell, dx, dy + 1, cell, cell); }
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
  }
  function over(g, e, v, t, x, y, ch, p, dir) {
    drawNailsBehind(g, e, v, t, x, y);                                // 背後的釘子懸在身體上方（俯視：蓋在人的上面）
    // 錘頭上一顆閃爍的星芒
    var h = spot(ch, dir, p, x, y, 'hammer'), k = (Math.floor(t * 9 + e.id) % 5);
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
      if (n >= 2 && Math.random() < 0.3) {                // 錘頭也在放電
        ch = PA.Sprites.char((e.id - 1) % 16, e.ch); dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8; p = pose(e, v, t, e.fl); c0 = spot(ch, dir, p, Math.round(e.x), Math.round(e.y) - (v.airH || 0), 'hammer');
        arc(c0[0], c0[1], c0[0] + rnd(-9, 9), c0[1] + rnd(-9, 9), 0.08, 2);
      }
    }
    if (t - s.moteT > 0.11) { s.moteT = t; if (Math.random() < 0.35 + 0.2 * n) motes(e.x - Math.cos(e.aim) * rnd(0, 12), e.y - Math.sin(e.aim) * rnd(0, 12), 1, 8 + 2 * n); if (n >= 3 && Math.random() < 0.3) pillar(e.x + rnd(-14, 14), e.y + rnd(-3, 5), rnd(10, 22), 0.4); }
    if ((e.act === ACT.CRUSADE && s.charge) || e.act === ACT.VAULT) {
      if (t - s.ghostT > 0.035) {
        s.ghostT = t; ch = PA.Sprites.char((e.id - 1) % 16, e.ch); dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8; p = pose(e, v, t, e.fl);
        fx().ghost(ch.halo || ch.white, p * ch.cell, dir * ch.cell, e.x, e.y - (v.airH || 0), ch.cell, ch.ax, ch.ay, 0.26);
        for (i = 0; i < 2; i++) spawn(0, e.x + rnd(-8, 8), e.y + rnd(-8, 8) - (v.airH || 0), -Math.cos(e.aim) * rnd(20, 70), -Math.sin(e.aim) * rnd(20, 70), rnd(0.15, 0.35), GOLD[1 + ((Math.random() * 3) | 0)], 1);
      }
    }
  }
  // 被釘住的人：一根金釘從腳下穿過身體，腳邊一圈裂痕的光；快鬆開的時候一閃一閃
  function drawNailed(g, e, x, y, t, left) {
    var f = fx(), blink = left !== undefined && left < 0.4 && (Math.floor(t * 16) & 1);
    g.globalAlpha = 0.55; g.fillStyle = GOLD[3]; f.pring(g, x, y + 3, 7); g.fillStyle = GOLD[1]; dring(g, x, y + 3, 9, 2, t * 12);
    drawSpike(g, x, y + 5, 20, true, blink ? 0.45 : 0.95);
    g.globalAlpha = 0.8; g.fillStyle = GOLD[0];
    for (var i = 0; i < 3; i++) { var a = t * 5 + i * 2.1; g.fillRect(Math.round(x + Math.cos(a) * 6), Math.round(y - 5 + Math.sin(a) * 3), 1, 1); }
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 一次性的特效
  // 錘頭砸在地上：一圈金色的裂痕、火星、碎片、塵土、震動（power 0 ~ 1.5）
  function smash(x, y, power, seed) {
    var f = fx();
    addBurst(x, y, 9 + 12 * power, 5 + Math.round(3 * power), 1.6, seed || ((Math.random() * 9999) | 0), 0.08);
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
    if (!seen(x, y)) return;
    ring(x, y, 4, radius + 8, 0.36, GOLD[0]); ring(x, y, 3, radius, 0.44, GOLD[2]); ring(x, y, 2, radius * 0.7, 0.32, GOLD[1]); ring(x, y, 6, radius * 1.3, 0.6, GOLD[4]);
    if (big) { ring(x, y, 10, radius * 1.6, 0.8, GOLD[3]); ring(x, y, 2, radius * 0.4, 0.5, '#ffffff'); ring(x, y, 1, radius * 1.1, 0.26, '#ffffff'); }
    sparks(x, y, big ? 90 : 44, big ? 420 : 300, 40); shards(x, y, big ? 34 : 14, big ? 200 : 140);
    f.dust(x, y + 2, big ? 26 : 12, radius * 1.4);
    for (i = 0; i < (big ? 14 : 6); i++) { a = rnd(0, TAU); var d = rnd(radius * 0.3, radius); arc(x, y - 4, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.9, big ? 0.16 : 0.12, 4); pillar(x + Math.cos(a) * d * 0.8, y + Math.sin(a) * d * 0.7, rnd(18, big ? 60 : 34), rnd(0.3, 0.6)); }
    f.shake(big ? 12 : 6.5, big ? 0.55 : 0.3);
    if (hits || big) f.hitstop(big ? 0.12 : 0.07);
    if (big) f.slowmo(0.35);
    if (PA.Audio) { PA.Audio.play('slam', x, y, undefined, big ? 1 : 0.8); if (big) PA.Audio.play('boom', x, y, undefined, 0.9); }
  }
  // 巨錘的揮擊：金色的拖尾（兩段連段：往下砸是一道窄而亮的弧，橫掃是一大片）；錘頭經過的地方甩出火星
  function swing(e, v, range) {
    var f = fx(), sweep = (v.swingStep & 1) === 1, aim = e.aim, n = domainOf(e), r = range, side = sweep ? 1 : -1;
    var follow = function () { return e.alive ? e : null; };
    var half = sweep ? 1.15 : 0.55, a0 = aim - side * half, a1 = aim + side * half;
    f.arc(follow, a0, a1, r + 3, 0.22, GOLD[4], 4); f.arc(follow, a0, a1, r + 1, 0.2, GOLD[2], 3); f.arc(follow, a0, a1, r - 1, 0.17, GOLD[0], 2);
    f.arc(follow, a0, a1, r * 0.62, 0.16, INK, 2); f.arc(follow, a0 + side * 0.15, a1, r * 0.8, 0.18, GOLD[3], 1);
    if (n >= 2) f.arc(follow, a0, a1, r + 6, 0.26, GOLD[3], 1);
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
    smash(x, y, 0.7, (x * 31 + y * 17) | 0);
    if (len > 2) addRift(x, y, ang, len, len / sp, 1.5, (x * 13 + y * 7 + len) | 0, false);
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
    addBurst(x, y + 3, 12, 5, 1.4, (x * 7 + y * 3) | 0, 0.05);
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
        var R = 16 + 6 * e[2];
        ring(p.x, p.y + 2, 4, R + 12, 0.45, GOLD[0]); ring(p.x, p.y + 2, 2, R, 0.55, GOLD[2]); ring(p.x, p.y + 2, R + 20, 6, 0.4, GOLD[3]);
        sparks(p.x, p.y - 4, 26, 220, 60); motes(p.x, p.y, 14, 16);
        for (var i = 0; i < 8; i++) { var a = i * TAU / 8; pillar(p.x + Math.cos(a) * R, p.y + 2 + Math.sin(a) * R * 0.6, rnd(22, 46), rnd(0.35, 0.7)); arc(p.x, p.y - 2, p.x + Math.cos(a) * (R + 6), p.y + Math.sin(a) * (R + 6) * 0.6, 0.14, 4); }
        if (fx().sigilAt) fx().sigilAt(p.x, p.y + 2, R, 0.8, GOLD[2], GOLD[4], 2.4, true);
        fx().number(p.x, p.y - 30, (D ? D.stack : '') + ' ×' + e[2], GOLD[1], 1.2);
        if (PA.Audio) PA.Audio.play('charged', p.x, p.y, undefined, e[1] === ctx.me ? 1 : 0.6);
      }
    }
    if (e[1] === ctx.me && D && up) {
      var ev = null; for (var k = 0; k < 3; k++) if (ch.skills[k] && ch.skills[k].evolve && e[2] >= ch.skills[k].evolveAt && e[3] < ch.skills[k].evolveAt) ev = ch.skills[k];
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
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], v = ctx.V(id), s = gv(v), p = ctx.entOf(id), f = fx(), quiet = ctx.quiet, i, a, mine = id === ctx.me;
    if (ph === 0) return false;
    if (ph === 1) {                                      // 發動：畫面上打出這一招的名字；伸手的那一隻手亮起來
      v.castT = t; v.castKind = ck.kind; s.charge = false; s.strikeN = 0;
      if (ctx.charOfId(id).announce && !quiet && (mine || (p && seen(p.x, p.y)))) ctx.HUD.banner(ck.name, ck.en, ctx.charOfId(id), ck.kind === 'sever', mine);
      if (p && !quiet) {
        ring(p.x, p.y, 22, 5, 0.25, GOLD[2]); motes(p.x, p.y, 8, 12);
        if (PA.Audio) { PA.Audio.play('chargebig', p.x, p.y, undefined, mine ? 0.9 : 0.6); if (!mine && seen(p.x, p.y)) PA.Audio.play('warn'); }
      }
      if (ck.kind === 'verdict') {                       // 後面：圓心 x、y、半徑、預警秒數、幾波、每波隔幾秒
        var hx = e[6], hy = e[7], hr = e[8] || ck.radius, n = e[10] || ck.nails, every = e[11] || ck.interval, t0 = t + (e[9] || ck.warn), r = rng((hx * 31 + hy * 17) | 0), drops = [];
        for (i = 0; i < n; i++) for (a = 0; a < 4; a++) { var da = r() * TAU, dd = Math.sqrt(r()) * (hr - 3); drops.push({ x: hx + Math.cos(da) * dd, y: hy + Math.sin(da) * dd * 0.92, at: t0 + i * every + a * every * 0.22, hit: false }); }
        if (hails.length > 12) hails.shift();
        hails.push({ x: hx, y: hy, r: hr, t0: t0, end: t0 + n * every + 0.3, drops: drops });
        if (p && !quiet) arc(p.x + Math.cos(p.aim) * 10, p.y + Math.sin(p.aim) * 10, hx, hy, 0.18, 6);      // 伸出去的手到落點一道電光
        if (f.sigilAt && !quiet) f.sigilAt(hx, hy, hr, (e[9] || ck.warn) + n * every, GOLD[2], GOLD[4], 1.8, false);
      } else if (ck.kind === 'impale') {                 // 數字 = 目標；後面：目標的 x、y、預警秒數
        s.target = e[3];
        if (p && !quiet) arc(p.x + Math.cos(p.aim) * 10, p.y + Math.sin(p.aim) * 10, e[6], e[7], 0.2, 5);
        if (e[3] === ctx.me) { ctx.HUD.toast('被 ' + ctx.nameOf(id) + ' 指定了：金釘要從腳下刺出來', GOLD[2]); if (PA.Audio) PA.Audio.play('warn'); }
      }
      return true;
    }
    if (ph === 6) { if (mine) { ctx.HUD.toast(ck.name + '：準心附近沒有目標', '#aab4c4'); if (PA.Audio) PA.Audio.play('dry'); } return true; }
    if (ph === 10) {                                     // 釘子刺出來了：數字 = 釘到誰（0 = 落空）；後面 x、y
      addNail(e[6], e[7] + 5, t, e[3] ? 0.5 : 0.8, 30, 0.07, true);
      if (!quiet) { smash(e[6], e[7] + 3, 0.9); for (i = 0; i < 4; i++) pillar(e[6] + rnd(-6, 6), e[7] + rnd(0, 6), rnd(20, 40), rnd(0.25, 0.5)); if (PA.Audio) PA.Audio.play('slam', e[6], e[7], undefined, 0.7); }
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
        if (big && f.sigilAt) f.sigilAt(e[8], e[9], e[11] || ck.slamRadius, e[10] || 0.8, GOLD[1], GOLD[3], 3.2, true);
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
        f.arc(fo, sa - side * hf, sa + side * hf, reach + 2, 0.16, GOLD[2], 3); f.arc(fo, sa - side * hf, sa + side * hf, reach, 0.13, GOLD[0], 2); f.arc(fo, sa - side * hf, sa + side * hf, reach * 0.6, 0.12, INK, 2);
        smash(tipx, tipy, e[3] ? 0.75 : 0.5, (tipx * 31 + tipy * 17) | 0);
        if (PA.Audio) PA.Audio.play(e[3] ? 'slam' : 'swing', tipx, tipy, undefined, e[3] ? 0.6 : 0.5);
        if (e[3] && mine) f.hitstop(0.03);
      }
      return true;
    }
    if (ph === 16) { s.charge = false; s.landT = ck.hasLeap ? -9 : t - 0.12; return true; }      // 衝完：沒有躍起的那一種，錘砸在地上喘一下
    if (ph === 2) { s.charge = false; if (e[3] === 2 && mine) ctx.HUD.toast(ck.name + '被打斷了', '#aab4c4'); return true; }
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
    for (w = 0, i = 0; i < rifts.length; i++) { var r = rifts[i]; if (t - r.t0 < r.run + r.dur) rifts[w++] = r; if (t - r.t0 < r.run && Math.random() < 0.6) { var k = (t - r.t0) / r.run, pi = Math.min(r.pts.length - 1, Math.floor(k * (r.pts.length - 1))); if (seen(r.pts[pi][0], r.pts[pi][1])) { sparks(r.pts[pi][0], r.pts[pi][1], 2, 110, 40); if (Math.random() < 0.25) arc(r.pts[pi][0], r.pts[pi][1], r.pts[pi][0] + rnd(-8, 8), r.pts[pi][1] - rnd(6, 16), 0.08, 2); } } }
    rifts.length = w;
    for (w = 0, i = 0; i < chases.length; i++) if (t < chases[i].at[chases[i].at.length - 1] + 0.2) chases[w++] = chases[i];
    chases.length = w;
    for (w = 0, i = 0; i < flashes.length; i++) if (t - flashes[i].t0 < flashes[i].dur) flashes[w++] = flashes[i];
    flashes.length = w;
  }

  // 地上的那一層：預警、地裂、整片的金光（畫在人的底下）
  function drawGround(g, cam, t, ents) {
    var f = fx(), i, j, r, k, a;
    for (i = 0; i < rifts.length; i++) {
      r = rifts[i];
      var age = t - r.t0, run = r.run > 0 ? clamp01(age / r.run) : 1, fade = age < r.run ? 1 : clamp01(1 - (age - r.run) / r.dur), hot = age < r.run + 0.25, n = r.pts.length - 1, upto = run * n;
      if (r.pts[0][0] < cam.x - 140 || r.pts[0][0] > cam.x + View.w + 140 || r.pts[0][1] < cam.y - 140 || r.pts[0][1] > cam.y + View.h + 140) continue;
      for (j = 0; j < n && j < upto; j++) {
        var p0 = r.pts[j], p1 = r.pts[j + 1], part = Math.min(1, upto - j), x1 = p0[0] + (p1[0] - p0[0]) * part, y1 = p0[1] + (p1[1] - p0[1]) * part;
        g.globalAlpha = 0.5 * fade; g.fillStyle = GOLD[4]; f.pline(g, p0[0], p0[1] + 1, x1, y1 + 1);        // 裂縫兩邊的金光
        g.globalAlpha = Math.min(1, fade * 1.4); g.fillStyle = hot ? GOLD[0] : (fade > 0.5 ? GOLD[2] : GOLD[3]); f.pline(g, p0[0], p0[1], x1, y1);
      }
      for (j = 0; j < r.br.length; j++) { var b = r.br[j]; if (b[4] > run) continue; g.globalAlpha = 0.85 * fade; g.fillStyle = hot ? GOLD[1] : GOLD[3]; f.pline(g, b[0], b[1], b[2], b[3]); }
      if (run < 1 && r.len > 24) { var hp = r.pts[Math.min(n, Math.ceil(upto))]; g.globalAlpha = 1; g.fillStyle = '#ffffff'; f.pdisc(g, hp[0], hp[1], 2); g.fillStyle = GOLD[1]; f.pring(g, hp[0], hp[1], 4); }      // 跑在最前面的那一點
    }
    g.globalAlpha = 1;
    for (i = 0; i < flashes.length; i++) {
      var fl = flashes[i]; k = clamp01((t - fl.t0) / fl.dur);
      g.globalAlpha = 0.42 * (1 - k); g.fillStyle = GOLD[1]; f.pdisc(g, fl.x, fl.y, fl.r * (0.5 + 0.5 * k));
      g.globalAlpha = 0.5 * (1 - k); g.fillStyle = '#ffffff'; f.pdisc(g, fl.x, fl.y, fl.r * 0.35 * (1 - k));
    }
    g.globalAlpha = 1;
    for (i = 0; i < tgs.length; i++) { var T = tgs[i]; if (t - T.t0 <= T.dur) drawTelegraph(g, T, t, ents || []); else { g.globalAlpha = 0.5 * clamp01(1 - (t - T.t0 - T.dur) / 0.12); g.fillStyle = '#ffffff'; if (T.shape === 1) f.pring(g, T.x, T.y, T.a); g.globalAlpha = 1; } }
  }
  // 蓋在人身上的那一層：落下來、插在地上的釘子，飛行中的追擊釘，粒子
  function drawTop(g, cam, t, ents) {
    var f = fx(), i, j, k, n, p;
    for (i = 0; i < fallen.length; i++) {
      n = fallen[i];
      if (n.x < cam.x - 20 || n.x > cam.x + View.w + 20 || n.y < cam.y - 60 || n.y > cam.y + View.h + 80) continue;
      var age = t - n.t0;
      if (n.rise < 0) {                                  // 從天上落下來的
        if (age < n.rise) continue;
        if (age < 0) { k = 1 - age / n.rise; var fy = n.y - (1 - k) * 90; g.globalAlpha = 0.5; g.fillStyle = GOLD[2]; g.fillRect(Math.round(n.x), Math.round(fy - n.h - 16), 1, 14); drawSpike(g, n.x, fy, n.h, n.big, 1); continue; }      // 落下途中拖著一道光
        drawSpike(g, n.x, n.y, n.h * (age < 0.05 ? 0.8 : 0.7), n.big, clamp01((n.dur - age) / 0.2 + 0.0001));
      } else if (age >= 0) drawSpike(g, n.x, n.y, n.h * (n.rise > 0 ? clamp01(age / n.rise) : 1), n.big, clamp01((n.dur - age) / 0.2));      // 從地裡伸出來的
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

  PA.Gilded = {
    GOLD: GOLD, kinds: KINDS, reset: reset, update: update, drawGround: drawGround, drawTop: drawTop,
    pose: pose, under: under, over: over, ambient: ambient, drawNailed: drawNailed, swing: swing, smash: smash, impact: impact,
    onTelegraph: onTelegraph, onRift: onRift, onChase: onChase, onNailed: onNailed, onDomain: onDomain, onOath: onOath, onSkill: onSkill, onHit: onHit,
    counts: function () { return { parts: parts.length, tgs: tgs.length, hails: hails.length, nails: fallen.length, rifts: rifts.length, chases: chases.length }; }
  };
})();
