/*
 * PIXEL ARENA - 角色「杜拉罕」的畫面（V0.11）：姿勢、會動的藍火、刀光、馬蹄、衝撞、頓幀、破防的標記
 *
 * 伺服器的事件格式寫在 server/dullahan.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 其他檔案在固定的幾個地方呼叫 PA.WildHunt：
 *   render.js   tallPose() 開頭 → pose()；drawPlayer() 畫人之前 under()、之後 over()；畫完任何人之後 drawBroken()（被破防的人頭上的標記）、
 *               launchH()（被撞飛的人離地多高）；draw() 的地面層 drawGround()、最上層 drawTop()
 *   game.js     cs 事件 → onSkill()；la / gk 事件 → onLaunch() / onGuardBreak()；onHit() → onHit()；swingFx() → swing()；
 *               updateVis() → ambient()；每一幀 update()；resetWorld → reset()
 *
 * 畫法（V0.9.6 的教訓：不要每一幀一格一格重畫大東西）：
 *   - 粒子是自己的一小池（最多 PMAX 顆），一顆 = 一次 fillRect；
 *   - 刀光用畫布的圓弧（一道 = 一兩次 stroke），不借用 FX.arc；速度線、馬蹄印是幾條短短的 fillRect；
 *   - 荊棘形的斬痕、騎馬時腳下的光暈是第一次要畫的時候畫到離屏畫布，之後只貼圖。
 * 每個進入點都包了 guard()：出錯只記一次、不往外丟，畫布的狀態還回去——特效壞了也不會讓畫面停住。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  var RS = PA.Residue;                                  // 停留與殘留（V0.30）：材質 'blue' 幽藍火星
  function res(shape, x, y, o) { o.x = x; o.y = y; o.m = o.m || 'blue'; if (seen(x, y)) RS.add(shape, o); }
  // 幽藍的火：暗 → 亮 → 芯；荊棘：暗、中、刺
  var B = ['#0b1226', '#1d3a78', '#2f66c8', '#5fb4ff', '#bfe6ff', '#f5fcff'], TH = ['#2a1f2e', '#5d4763', '#a58fb4'];
  var PMAX = 240, parts = [], pN = 0, arcs = [], lines = [], marks = [];
  var glowImg = null, errSeen = {};
  var KINDS = { behead: 1 };                            // 整個交給這個檔案演出的技能種類（mounted 的衝刺、騎乘另外判斷：isMine()）

  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function mkCanvas(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function isMine(ck) { return !!ck && (!!KINDS[ck.kind] || ck.kind === 'mount' || (ck.kind === 'dash' && ck.mounted)); }
  function headless(id, ctx) { var c = ctx.charOfId(id); return c && c.look && c.look.head === 'headless'; }

  // ---------------------------------------------------------------- 粒子（一顆一次 fillRect）
  // kind：0 往上飄的火星（越來越小）、1 火花（直線飛、很快消失）、2 煙（慢慢散）
  function spawn(x, y, vx, vy, life, col, size, kind, drag) {
    var p;
    if (pN >= PMAX) return;
    p = parts[pN] || (parts[pN] = {}); pN++;
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.age = 0; p.life = life; p.c = col; p.s = size || 1; p.k = kind || 0; p.d = drag || 0;
  }
  function burst(x, y, n, speed, life, hot) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, s = speed * (0.35 + Math.random() * 0.65); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s - 8, life * rnd(0.6, 1), B[hot ? 3 + (i % 3) : 2 + (i % 3)], i % 4 === 0 ? 2 : 1, 1, 5); }
  }
  // 一團往上竄的藍火（馬從火裡衝出來、下馬散掉）
  function fireBloom(x, y, n, r) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = Math.random() * 6.2832, d = Math.random() * r; spawn(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, Math.cos(a) * 14, -rnd(18, 52), rnd(0.3, 0.7), B[2 + (i % 4)], i % 3 === 0 ? 2 : 1, 0, 1.5); }
  }
  function sparks(x, y, dir, n, speed, spread) {
    if (!seen(x, y)) return;
    for (var i = 0; i < n; i++) { var a = dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.1, 0.24), i % 3 === 0 ? B[5] : (i % 3 === 1 ? B[4] : B[3]), 1, 1, 6); }
  }

  // ---------------------------------------------------------------- 預先畫好的圖
  // 騎馬時腳下的光暈（一片半透明的藍，中間亮、外面淡）
  function bakeGlow() {
    var n = 46, c = mkCanvas(n, n), g = c.getContext('2d'), x, y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = (x - 22.5) / 22, dy = (y - 22.5) / 15, d = Math.sqrt(dx * dx + dy * dy);
      if (d >= 1) continue;
      if (((x + y) & 1) && d > 0.55) continue;           // 外圈用棋盤格讓它淡出去
      g.fillStyle = d < 0.45 ? 'rgba(95,180,255,0.16)' : 'rgba(47,102,200,0.13)'; g.fillRect(x, y, 1, 1);
    }
    return c;
  }

  // ---------------------------------------------------------------- 姿勢（public/js/rider.js 的 POSE）
  function pose(e, v, now, fl) {
    var RP = PA.Rider.POSE, sw, st, step, bt;
    // 自己的位置每 1/30 秒才前進一次、畫面是 60 幀，v.moving 會一幀有一幀沒有——記住最後一次在動的時間，0.1 秒內都算在走（不然走路和站著的圖會交替閃）
    if (v.moving) v.whMvT = now;
    var mv = v.whMvT !== undefined && now - v.whMvT >= 0 && now - v.whMvT < 0.1;
    if (C.mountedOfBits(e.ps || 0)) {
      if (fl & FL.DASH) return RP.CHARGE + (Math.floor(now * 14) & 1);
      return mv ? RP.RIDE + (Math.floor(v.walk * 0.5) & 3) : RP.RIDE_IDLE + (((now * 1.2 + v.idle) % 2) < 1 ? 0 : 1);
    }
    if (e.act === ACT.BEHEAD || (v.bhT !== undefined && now - v.bhT < (v.bhFin ? 0.26 : 0.1) && now >= v.bhT)) {
      var n = v.bhN || 0, hits = v.bhHits || 5;
      bt = now - (v.bhT === undefined ? -9 : v.bhT);
      if (n > 0 && bt < (v.bhFin ? 0.26 : 0.055)) return v.bhFin ? RP.CHOP : ((n & 1) ? RP.CUT_A : RP.CUT_B);      // 剛砍完的那一下
      if (n + 1 >= hits) return RP.CHOP_WIND;                                                                    // 下一下是重劈：舉劍
      return ((n + 1) & 1) ? RP.CUT_A_WIND : RP.CUT_B_WIND;
    }
    sw = W[v.swingW]; st = now - v.swingT;
    if (sw && sw.type === 'melee' && st >= 0 && st < sw.windup + sw.active + 0.14) {
      step = v.swingStep % 3;
      if (st < sw.windup * 0.85) return step === 2 ? RP.CHOP_WIND : (step ? RP.CUT_B_WIND : RP.CUT_A_WIND);
      return step === 2 ? RP.CHOP : (step ? RP.CUT_B : RP.CUT_A);
    }
    var combat = (st >= 0 && st < 1.2) || (now - v.hurtT >= 0 && now - v.hurtT < 0.8);
    if (mv) return RP.WALK + (Math.floor(v.walk * 0.8) & 3);
    return combat ? RP.READY : (((now * 1.1 + v.idle) % 2) < 1 ? RP.IDLE : RP.IDLE2);
  }

  // ---------------------------------------------------------------- 畫在人身上的
  function infoOf(ch, dir, p) { return ch.info && ch.info[dir] ? ch.info[dir][p] : null; }
  // 一小團會動的火：(x, y) 火的根；h 多高；lx, ly 往哪邊倒（移動的反方向）
  function flame(g, x, y, now, seed, h, lx, ly) {
    var f = Math.floor(now * 14 + seed) % 4, k = (f === 1 || f === 3) ? 1 : 0, t2 = Math.floor(now * 9 + seed * 3) & 1;
    g.fillStyle = B[2]; g.fillRect(x - 1 + Math.round(lx), y - h + Math.round(ly) - k, 2 - t2, h);
    g.fillStyle = B[3]; g.fillRect(x - 1, y - 2, 3, 3); g.fillRect(x - (f === 2 ? 1 : 0) + Math.round(lx * 0.6), y - h + 1 + Math.round(ly * 0.6), 1, h - 1);
    g.fillStyle = B[4]; g.fillRect(x - (t2 ? 1 : 0), y - 1 - k, 2, 2);
    g.fillStyle = B[5]; g.fillRect(x, y - (f === 0 ? 1 : 0), 1, 1);
  }
  function under(g, e, v, now, x, y, ch, p, dir) {
    if (!C.mountedOfBits(e.ps || 0)) return;
    if (!glowImg) glowImg = bakeGlow();
    g.drawImage(glowImg, x - 23, y - 17);                 // 腳下一片幽藍的光
  }
  function over(g, e, v, now, x, y, ch, p, dir) {
    var I = infoOf(ch, dir, p), x0 = x - ch.ax, y0 = y - ch.ay, i, mv = (v.whMvT !== undefined && now - v.whMvT >= 0 && now - v.whMvT < 0.1) || (e.fl & FL.DASH) ? 1 : 0;
    var lx = -Math.cos(e.aim) * mv * 2, ly = -Math.sin(e.aim) * mv * 2, fast = (e.fl & FL.DASH) ? 1 : 0;
    if (!I) return;
    if (I.mane) {                                         // 騎馬：鬃毛、尾巴、眼睛
      for (i = 0; i < I.mane.length; i++) flame(g, x0 + I.mane[i][0], y0 + I.mane[i][1], now, e.id * 3 + i * 5, 3 + fast, lx * 1.2, ly * 1.2 - 1);
      if (I.tail) flame(g, x0 + I.tail[0], y0 + I.tail[1], now, e.id + 9, 4 + fast, lx * 1.6, ly * 1.6);
      if (I.eyes && (Math.floor(now * 3 + e.id) % 7)) { g.fillStyle = B[5]; for (i = 0; i < I.eyes.length; i++) g.fillRect(x0 + I.eyes[i][0], y0 + I.eyes[i][1], 1, 1); }
    }
    if (I.neck) flame(g, x0 + I.neck[0], y0 + I.neck[1], now, e.id * 7, 5 + (e.act === ACT.BEHEAD ? 2 : 0) + fast, lx, ly - 1);      // 頸部斷口的火
    if (e.act === ACT.BEHEAD && I.tip) { g.fillStyle = (Math.floor(now * 30) & 1) ? B[5] : B[4]; g.fillRect(x0 + I.tip[0], y0 + I.tip[1], 1, 1); }      // 連斬中劍尖一閃一閃
  }
  // 被破防的人頭上：一面裂開的小盾，一閃一閃
  function drawBroken(g, e, x, y, now, lift) {
    var yy = y - 20 - (lift || 0) - (Math.floor(now * 6) & 1), on = Math.floor(now * 10) & 1;
    g.fillStyle = '#14121c'; g.fillRect(x - 4, yy - 1, 9, 8); g.fillRect(x - 3, yy + 7, 7, 1); g.fillRect(x - 2, yy + 8, 5, 1);
    g.fillStyle = on ? '#8f98ad' : '#5a6276'; g.fillRect(x - 3, yy, 7, 7); g.fillRect(x - 2, yy + 7, 5, 1);
    g.fillStyle = '#14121c'; g.fillRect(x, yy, 1, 2); g.fillRect(x - 1, yy + 2, 1, 2); g.fillRect(x, yy + 4, 1, 2); g.fillRect(x + 1, yy + 6, 1, 2);      // 裂痕
    g.fillStyle = on ? B[4] : B[3]; g.fillRect(x - 1, yy + 1, 1, 1); g.fillRect(x + 1, yy + 3, 1, 1);
  }
  // 被撞飛的人現在離地多高（render.js 把他往上畫這麼多）
  function launchH(v, now) {
    if (!v || v.launchT === undefined) return 0;
    var k = (now - v.launchT) / (v.launchDur || 0.45);
    return k < 0 || k >= 1 ? 0 : Math.round(Math.sin(k * Math.PI) * 9);
  }

  // ---------------------------------------------------------------- 刀光、速度線、斬痕、馬蹄印
  // 刀光（V0.30）：前緣掃到底就結束，地上換成一道停留、剝落的刀痕（t 留多久；不給 = 不留）
  function addArc(x, y, a0, a1, r, dur, col, th, t) {
    if (arcs.length >= 16 || !seen(x, y)) return;
    arcs.push({ x: x, y: y, a0: a0, a1: a1, r: r, dur: dur * 0.5, age: 0, c: col, th: th });
    if (t) res('arc', x, y, { r: r + 1, a: (a0 + a1) / 2, half: Math.abs(a1 - a0) / 2, th: th + 3, at: dur * 0.5, t: t });
  }
  function addLine(x, y, ang, len, dur, col, w) { if (lines.length < 40 && seen(x, y)) lines.push({ x: x, y: y, ux: Math.cos(ang), uy: Math.sin(ang), len: len, dur: dur, age: 0, c: col, w: w || 1 }); }
  function addScar(x, y, ang, len, t) { if (seen(x, y)) RS.mark('gash', { x: x, y: y, a: ang, r: len, th: 6, thorn: 1, m: 'thorn', al: 1, t: t }); }      // 荊棘形的斬痕（V0.30 起是地面痕跡：先透著藍光、冷卻成暗色，最後 1.5 秒剝掉）
  function addMark(x, y) { if (marks.length >= 48) marks.shift(); marks.push({ x: Math.round(x), y: Math.round(y), age: 0, dur: 5 }); }

  function expire(a, dt) { var w = 0, i, o; for (i = 0; i < a.length; i++) { o = a[i]; o.age += dt; if (o.age < o.dur) a[w++] = o; } a.length = w; }
  function update(dt) {
    if (FX() && FX().stopped) return;                     // 命中停頓：特效跟著定格
    var i, p, w = 0, k;
    for (i = 0; i < pN; i++) {
      p = parts[i]; p.age += dt;
      if (p.age >= p.life) continue;
      if (p.d) { k = Math.exp(-p.d * dt); p.vx *= k; p.vy *= k; }
      if (p.k === 0) p.vy -= 30 * dt;                     // 火星往上竄
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (w !== i) { var q = parts[w]; parts[w] = p; parts[i] = q; }
      w++;
    }
    pN = w;
    expire(arcs, dt); expire(lines, dt); expire(marks, dt);
  }
  function drawGround(g, cam) {
    var i, m, s, k;
    for (i = 0; i < marks.length; i++) {                  // 馬蹄印：一小撮燒著的藍火，一階一階暗下去，留下一個焦黑的蹄印，最後 1.5 秒缺角、消失
      m = marks[i]; k = m.age;
      if (m.x < cam.x - 4 || m.x > cam.x + View.w + 4 || m.y < cam.y - 4 || m.y > cam.y + View.h + 4) continue;
      s = k < 0.25 ? 4 : (k < 0.5 ? 3 : (k < 0.8 ? 2 : (k < 1.2 ? 1 : 0)));
      g.fillStyle = B[s]; g.globalAlpha = s ? 0.9 : 0.6;
      if (k < m.dur - 1.5) g.fillRect(m.x - 1, m.y, 3, 1); else { if (k < m.dur - 0.9) g.fillRect(m.x - 1, m.y, 1, 1); if (k < m.dur - 0.4) g.fillRect(m.x + 1, m.y, 1, 1); }
      if (s > 1) g.fillRect(m.x, m.y - 1 - (s > 3 ? 1 : 0), 1, 2); else if (k < m.dur - 1.2) { g.fillRect(m.x - 1, m.y + 1, 1, 1); g.fillRect(m.x + 1, m.y + 1, 1, 1); }
    }
    g.globalAlpha = 1;
  }
  function drawTop(g, cam) {
    var i, a, l, p, k;
    var held = FX() && FX().stopped;                      // 停頓中：這期間才生出來的火花、光先不畫，停完才噴（V0.30）
    for (i = 0; i < arcs.length; i++) {                   // 刀光：前緣掃過去；掃完的停留和剝落在 residue.js
      a = arcs[i]; k = a.age / a.dur;
      if (held && a.age === 0) continue;
      var sweep = Math.min(1, 0.2 + k), a1 = a.a0 + (a.a1 - a.a0) * sweep, tail = a.a0;
      g.globalAlpha = 1; g.strokeStyle = a.c; g.lineWidth = a.th;
      g.beginPath(); g.arc(a.x, a.y, a.r, Math.min(tail, a1), Math.max(tail, a1), false); g.stroke();
      if (a.th > 2) { g.strokeStyle = B[5]; g.lineWidth = 1; g.beginPath(); g.arc(a.x, a.y, a.r - 1, Math.min(tail, a1), Math.max(tail, a1), false); g.stroke(); }
    }
    for (i = 0; i < lines.length; i++) {                  // 速度線、劈下去的那一道
      l = lines[i]; k = l.age / l.dur; if (held && l.age === 0) continue;
      g.globalAlpha = 1 - k; g.fillStyle = l.c;
      var n = Math.max(1, Math.round(l.len * (1 - k * 0.5) / 3)), j;
      for (j = 0; j < n; j++) g.fillRect(Math.round(l.x + l.ux * j * 3), Math.round(l.y + l.uy * j * 3), l.w + 1, l.w);
    }
    g.globalAlpha = 1;
    for (i = 0; i < pN; i++) {
      p = parts[i]; if (held && p.age === 0) continue;
      if (p.x < cam.x - 2 || p.x > cam.x + View.w + 2 || p.y < cam.y - 2 || p.y > cam.y + View.h + 2) continue;
      k = p.age / p.life;
      if (p.k === 2) g.globalAlpha = 0.5 * (1 - k);
      g.fillStyle = p.c;
      var s = p.k === 0 && k > 0.6 ? 1 : p.s;
      g.fillRect(Math.round(p.x), Math.round(p.y), s, s);
      if (p.k === 2) g.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- 每一幀跟著人的小東西（game.js 的 updateVis：只有畫面裡的杜拉罕會進來）
  function ambient(e, v, t, ch) {
    var A = Audio(), mounted = C.mountedOfBits(e.ps || 0), dash = !!(e.fl & FL.DASH), dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, I, i;
    if (t - (v.whT || 0) > (mounted ? 0.05 : 0.1)) {      // 頸部的火往上飄火星；騎馬時鬃毛和尾巴也飄
      v.whT = t;
      spawn(e.x + rnd(-1, 1), e.y - 3, rnd(-5, 5) - Math.cos(e.aim) * (v.moving ? 16 : 0), -rnd(10, 22) - Math.sin(e.aim) * (v.moving ? 16 : 0), rnd(0.35, 0.6), B[2 + ((Math.random() * 3) | 0)], 1, 0, 1);
      if (mounted) spawn(e.x - Math.cos(e.aim) * rnd(10, 18) + rnd(-2, 2), e.y - Math.sin(e.aim) * rnd(10, 18) + rnd(-2, 2), -Math.cos(e.aim) * 22, -Math.sin(e.aim) * 22 - 8, rnd(0.25, 0.5), B[2 + ((Math.random() * 3) | 0)], 1, 0, 1);
    }
    if (!mounted) { v.hoofD = 0; return; }
    // 馬蹄：照跑過的距離，每隔一小段踏一下——馬蹄印、藍色的火花、馬蹄聲（衝撞時更密、更響）
    var step = dash ? 9 : 13;
    if (v.moving || dash) {
      v.hoofD = (v.hoofD || 0) + Math.hypot(e.x - (v.hoofX === undefined ? e.x : v.hoofX), e.y - (v.hoofY === undefined ? e.y : v.hoofY));
      if (v.hoofD >= step) {
        v.hoofD = 0; v.hoofN = (v.hoofN || 0) + 1;
        var side = (v.hoofN & 1) ? 1 : -1, back = (v.hoofN & 2) ? -11 : 9, px = -Math.sin(e.aim), py = Math.cos(e.aim);
        var hx = e.x + Math.cos(e.aim) * back + px * side * 4, hy = e.y + Math.sin(e.aim) * back + py * side * 4 + 3;
        addMark(hx, hy);
        sparks(hx, hy, e.aim + Math.PI, dash ? 4 : 2, 60, 0.9);
        if (A) A.play('hoof', hx, hy, v.hoofN & 3, e.me ? (dash ? 1 : 0.8) : (dash ? 0.7 : 0.5));
      }
    } else v.hoofD = 0;
    v.hoofX = e.x; v.hoofY = e.y;
    if (dash && t - (v.lineT || 0) > 0.025) {             // 衝撞：兩側的速度線、往後拖的藍火
      v.lineT = t;
      for (i = 0; i < 2; i++) { var off = rnd(6, 16) * (i ? 1 : -1); addLine(e.x - Math.sin(e.aim) * off - Math.cos(e.aim) * rnd(4, 18), e.y + Math.cos(e.aim) * off - Math.sin(e.aim) * rnd(4, 18), e.aim + Math.PI, rnd(10, 22), 0.16, i ? B[4] : B[3], 1); }
      spawn(e.x - Math.cos(e.aim) * 14 + rnd(-4, 4), e.y - Math.sin(e.aim) * 14 + rnd(-4, 4), -Math.cos(e.aim) * 40, -Math.sin(e.aim) * 40, rnd(0.2, 0.4), B[3], 2, 0, 2);
      if (e.me && t - (v.rumbleT || 0) > 0.08) { v.rumbleT = t; FX().shake(1.6, 0.1); }
    }
    I = ch && ch.info && ch.info[dir] ? ch.info[dir][PA.Rider.POSE.RIDE + 2] : null;
    if (I && I.hooves && Math.random() < 0.25 && I.hooves.length) { var hp = I.hooves[(Math.random() * I.hooves.length) | 0]; spawn(Math.round(e.x) - ch.ax + hp[0], Math.round(e.y) - ch.ay + hp[1], rnd(-6, 6), -rnd(8, 18), 0.3, B[3], 1, 0, 1); }
  }

  // ---------------------------------------------------------------- 事件
  // 普攻的刀光（game.js 的 swingFx）：前兩下左右橫斬，第三下由上往下重劈
  function swing(e, v, r) {
    var sw = W[v.swingW], step = v.swingStep % 3, half = (sw.arc + (sw.chain[step] && sw.chain[step].arc || 0)) * Math.PI / 360, a = e.aim, side = step === 1 ? -1 : 1;
    if (step === 2) {
      addLine(e.x + Math.cos(a) * 6, e.y + Math.sin(a) * 6, a, r, 0.2, B[5], 2); addLine(e.x + Math.cos(a) * 8, e.y + Math.sin(a) * 8, a, r - 4, 0.26, B[3], 1);
      addArc(e.x, e.y, a - half, a + half, r + 2, 0.22, B[3], 2, 0.4);
      res('thrust', e.x + Math.cos(a) * 6, e.y + Math.sin(a) * 6, { r: r + 4, a: a, th: 8, at: 0.12, t: 0.5 }); addScar(e.x + Math.cos(a) * 8, e.y + Math.sin(a) * 8, a, r, 5);      // V0.30：重劈在地上劈出一道
      sparks(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, a, 5, 90, 1.1);
    } else {
      addArc(e.x, e.y, a + side * half, a - side * half, r + 1, 0.2, B[3], 3, 0.45);
      addArc(e.x, e.y, a + side * half, a - side * half, r - 3, 0.16, B[2], 1);
    }
  }
  // 命中（game.js 的 onHit）：kind 'blade' 普攻、'behead' 連斬的一下、'trample' 騎馬衝撞、'ram' 騎乘中的撞擊
  function onHit(kind, hx, hy, dir, dmg, fin, mine, near) {
    var F = FX(), A = Audio();
    if (kind === 'blade') { sparks(hx, hy, dir, 4, 80, 0.8); if (fin) F.ring(hx, hy, 2, 14, 0.16, B[4]); return; }      // 停頓、亮光、噴出去的殘留在 game.js 的普攻那一段
    if (kind === 'behead') {
      // 每一刀：一道橫過傷口的刀光、火花、頓幀；最後一刀：更大的十字光、一圈衝擊、頓幀更長、震得更兇
      addLine(hx - Math.cos(dir + 1.2) * 7, hy - Math.sin(dir + 1.2) * 7, dir + 1.2, 14, 0.12, B[5], fin ? 2 : 1);
      sparks(hx, hy, dir, fin ? 12 : 5, fin ? 150 : 100, fin ? 1.3 : 0.9);
      if (fin) {
        addLine(hx - Math.cos(dir) * 10, hy - Math.sin(dir) * 10, dir, 22, 0.2, B[5], 2); addLine(hx - Math.cos(dir - 1.2) * 8, hy - Math.sin(dir - 1.2) * 8, dir - 1.2, 16, 0.16, B[4], 1);
        F.ring(hx, hy, 3, 26, 0.24, B[4]); F.ring(hx, hy, 2, 14, 0.16, '#ffffff'); burst(hx, hy, 10, 90, 0.4, true);
        if (A) { A.play('beheadfin', hx, hy, undefined, mine ? 1 : 0.6); }
        F.contact(hx, hy, dir, 3, B[4]); res('cone', hx, hy, { r: 40, a: dir, half: 0.7, at: 0.1, t: 1.2 }); if (A) { A.play('hitsnap', hx, hy, 1, mine ? 1 : 0.4); A.play('hittail', hx, hy, 3, mine ? 1 : 0.45); }
        if (mine) { F.shake(10, 0.42); F.hitstop(F.STOP.big + 0.02); F.slowmo(0.16); } else if (near) F.shake(4, 0.26);
      } else {
        if (A) A.play('beheadhit', hx, hy, undefined, mine ? 0.9 : 0.5);
        F.contact(hx, hy, dir, 0, B[4]); res('cone', hx, hy, { r: 22, a: dir, half: 0.6, at: 0.06, t: 0.5 }); if (A) A.play('hitsnap', hx, hy, 0, mine ? 1 : 0.4);
        if (mine) { F.shake(3.2, 0.12); F.hitstop(F.STOP.light, 0.24); }
      }
      return;
    }
    if (kind === 'trample') {                             // 被馬撞飛：沉重的撞擊、一大圈藍火
      F.ring(hx, hy, 4, 30, 0.26, B[3]); F.ring(hx, hy, 2, 18, 0.18, '#ffffff'); burst(hx, hy, 14, 120, 0.45, true); sparks(hx, hy, dir, 8, 140, 0.7);
      if (A) A.play('trample', hx, hy, undefined, mine ? 1 : 0.6);
      F.contact(hx, hy, dir, 2, B[4]); res('cone', hx, hy, { r: 38, a: dir, half: 0.7, at: 0.1, t: 1.1 }); res('burst', hx, hy, { r: 24, at: 0.16, t: 0.9 }); if (A) A.play('hittail', hx, hy, 2, mine ? 1 : 0.45);
      if (mine) { F.shake(8, 0.34); F.hitstop(F.STOP.finish); } else if (near) F.shake(3.5, 0.24);
      return;
    }
    if (kind === 'ram') {                                 // 騎乘中撞到人：輕一點
      F.ring(hx, hy, 3, 16, 0.18, B[3]); sparks(hx, hy, dir, 6, 100, 0.9); burst(hx, hy, 5, 60, 0.3, false);
      if (A) A.play('trample', hx, hy, undefined, mine ? 0.6 : 0.35);
      F.contact(hx, hy, dir, 1, B[4]); res('cone', hx, hy, { r: 24, a: dir, half: 0.7, at: 0.08, t: 0.8 }); if (A) A.play('hittail', hx, hy, 1, mine ? 0.8 : 0.4);
      if (mine) { F.shake(3.5, 0.16); F.hitstop(F.STOP.heavy); }
    }
  }
  // ['la', 被撞飛的人, 暈眩幾秒, 方向, 誰撞的]
  function onLaunch(e, t, ctx) {
    var v = ctx.V(e[1]), p = ctx.entOf(e[1]);
    v.launchT = t; v.launchDur = 0.46;
    if (!p || ctx.quiet) return;
    FX().dust(p.x, p.y + 4, 6, 50); res('pool', p.x, p.y + 4, { r: 13, m: 'dust', at: 0.44, t: 0.8 });      // V0.30：落地揚起的塵土
    // V0.12：魅魔的「暴怒的粉碎」也送這個事件（砸地擊飛，不是被馬撞）——看對方是不是會騎乘的角色來決定用哪個字
    var ac = ctx.charOfId ? ctx.charOfId(e[4]) : null, word = !ac || ac.mount ? '撞飛' : '擊飛';
    if (e[1] === ctx.me) ctx.HUD.toast('被 ' + ctx.nameOf(e[4]) + ' ' + word + '！暈眩 ' + e[2] + ' 秒', '#ff6b70');
  }
  // ['gk', 被破防的人, 幾秒, 誰撞的]
  function onGuardBreak(e, t, ctx) {
    var v = ctx.V(e[1]), p = ctx.entOf(e[1]);
    v.brokeT = t; v.brokeDur = e[2] || 1.5;
    if (!p || ctx.quiet) return;
    if (W[p.w] && W[p.w].shield) {                        // 手上有盾的人才演出盾被撞開
      sparks(p.x + Math.cos(p.aim) * 6, p.y + Math.sin(p.aim) * 6, p.aim, 8, 110, 1.4); FX().ring(p.x, p.y, 3, 16, 0.2, '#cfe9ff'); res('burst', p.x + Math.cos(p.aim) * 7, p.y + Math.sin(p.aim) * 7, { r: 18, n: 9, at: 0.14, t: 0.9 });      // V0.30：盾被撞開的碎火
      if (Audio()) Audio().play('shield', p.x, p.y, undefined, e[1] === ctx.me ? 1 : 0.6);
      if (e[1] === ctx.me) ctx.HUD.toast('被破防：' + (e[2] || 1.5) + ' 秒內不能舉盾', '#9fd8ff');
    }
  }
  /*
   * 角色技能的事件（game.js 的 cs；回傳 true = 這裡處理掉了）：騎乘、騎著衝撞、連斬
   */
  function onSkill(e, cph, ck, t, ctx) {
    var id = e[1], v = ctx.V(id), p = ctx.entOf(id), F = FX(), A = Audio(), me = id === ctx.me, q = ctx.quiet;
    if (!isMine(ck)) return false;
    if (ck.kind === 'mount') {
      if (cph === 0) { if (me) { ctx.HUD.toast(ck.name + '現在不能用', '#aab4c4'); if (A) A.play('dry'); } return true; }
      if (cph === 1) {                                    // 騎上去：馬從藍火裡衝出來
        v.rideT = t;
        if (me) ctx.HUD.toast(ck.name + '　' + (e[3] || ck.duration) + ' 秒（不能普攻；再按一次 ' + ck.key + ' 下馬）', ck.color);
        if (!p || q) return true;
        fireBloom(p.x, p.y + 2, 26, 12); F.ring(p.x, p.y + 3, 4, 24, 0.3, B[3]); F.ring(p.x, p.y + 3, 2, 14, 0.2, B[5]); F.dust(p.x, p.y + 5, 6, 50);
        res('pool', p.x, p.y + 3, { r: 22, at: 0.3, t: 1.1 }); RS.mark('scorch', { x: p.x, y: p.y + 4, r: 13, m: 'blue', t: 6 });      // V0.30：馬衝出來的地方燒焦一塊
        if (A) { A.play('neigh', p.x, p.y, undefined, me ? 1 : 0.6); A.play('ghostfire', p.x, p.y, undefined, me ? 0.9 : 0.5); }
        if (me) F.shake(3, 0.2);
        return true;
      }
      if (cph === 2) {                                    // 下馬：馬散成一團藍火
        if (me && e[3] !== 4) ctx.HUD.toast(e[3] === 3 ? '被打下馬了' : (e[3] === 0 ? ck.name + '結束' : '下馬'), '#aab4c4');
        if (!p || q) return true;
        fireBloom(p.x, p.y + 2, 18, 14); F.ring(p.x, p.y + 3, 18, 4, 0.25, B[2]);
        res('burst', p.x, p.y + 3, { r: 26, n: 12, at: 0.2, t: 1 }); res('pool', p.x, p.y + 3, { r: 18, at: 0.22, t: 1.2 });      // V0.30：馬散成一團火星
        if (A) A.play('ghostfire', p.x, p.y, undefined, me ? 0.6 : 0.35);
        return true;
      }
      if (cph === 21) {                                   // 撞上不動的目標：被彈開
        if (!q) { sparks(e[6], e[7], Math.random() * 6.28, 10, 120, 3.2); F.ring(e[6], e[7], 3, 18, 0.2, '#ffffff'); if (A) A.play('trample', e[6], e[7], undefined, me ? 0.8 : 0.5); }
        if (me) { F.shake(5, 0.24); F.hitstop(0.06); ctx.HUD.toast('撞不動！', '#aab4c4'); }
        return true;
      }
      return true;
    }
    if (ck.kind === 'dash') {                             // 狂野狩獵
      if (cph === 0) return false;
      if (cph === 1) {
        v.dashT = t; v.dashCode = 0; v.dashPow = 1; v.ramX = p ? p.x : undefined; v.ramY = p ? p.y : 0;
        if (me) ctx.HUD.toast(ck.name, ck.color);
        if (!p || q) return true;
        if (!C.mountedOfBits(p.ps || 0) || t - (v.rideT || -9) > 0.3) { fireBloom(p.x, p.y + 2, 22, 12); if (A) A.play('neigh', p.x, p.y, undefined, me ? 1 : 0.6); }      // 本來就在馬上的話不用再衝出來一次
        F.ring(p.x, p.y + 3, 4, 26, 0.26, B[3]); F.dust(p.x, p.y + 5, 10, 70);
        sparks(p.x, p.y + 3, p.aim + Math.PI, 10, 130, 0.8);
        if (A) { A.play('dash', p.x, p.y, undefined, me ? 1 : 0.6); A.play('ghostfire', p.x, p.y, undefined, me ? 0.8 : 0.45); }
        if (me) F.shake(4.5, 0.2); else if (ctx.near(p.x, p.y, 220) && A) A.play('warn');
        return true;
      }
      if (cph === 2 || cph === 21) {                      // V0.30：衝過的路上留一條燃燒的藍火，兩側是馬蹄翻起來的焦痕
        var ex = cph === 21 ? e[6] : (p ? p.x : undefined), ey = cph === 21 ? e[7] : (p ? p.y : 0), L = v.ramX === undefined || ex === undefined ? 0 : Math.hypot(ex - v.ramX, ey - v.ramY), ra = L ? Math.atan2(ey - v.ramY, ex - v.ramX) : 0, d;
        if (!q && L > 8 && L < 320) for (d = 0; d < L; d += 28) res('thrust', v.ramX + Math.cos(ra) * d, v.ramY + Math.sin(ra) * d + 3, { r: 36, a: ra, th: 11, at: 0.02 + d / L * 0.1, t: 1.1 });
        v.ramX = undefined;
      }
      if (cph === 2) { if (p && !q) { F.dust(p.x, p.y + 4, 8, 60); if (!C.mountedOfBits(p.ps || 0)) fireBloom(p.x, p.y + 2, 12, 12); } return true; }
      if (cph === 21) {                                   // 被不動的目標擋下
        if (!q) { sparks(e[6], e[7], p ? p.aim + Math.PI : 0, 14, 150, 1.6); F.ring(e[6], e[7], 3, 24, 0.24, '#ffffff'); if (A) A.play('trample', e[6], e[7], undefined, me ? 1 : 0.6); }
        if (me) { F.shake(7, 0.3); ctx.HUD.toast('撞不動！衝撞被擋下', '#aab4c4'); }
        return true;
      }
      return true;
    }
    // 斬首
    if (cph === 0) return false;
    if (cph === 1) {
      v.bhN = 0; v.bhT = t; v.bhFin = false; v.bhHits = ck.hits; v.swingT = -9;
      if (me) ctx.HUD.toast(ck.name, ck.color);
      if (p && !q) { F.ring(p.x, p.y, 12, 4, 0.16, B[4]); if (A) A.play('swing', p.x, p.y, 1, me ? 0.9 : 0.5); }
      return true;
    }
    if (cph === 20) {                                     // 砍一下：['cs', id, 20, 第幾下, 格, uid, 打中幾人, x, y, 方向, 是不是最後一下]
      var n = e[3], last = !!e[10], x = e[7], y = e[8], a = e[9], half = ck.arc * Math.PI / 360, side = (n & 1) ? 1 : -1;
      v.bhN = n; v.bhT = t; v.bhFin = last;
      if (q) return true;
      if (last) {                                         // 重斬：由上往下劈的兩道光、一圈刀光，地上甩出一道荊棘形的斬痕
        addLine(x + Math.cos(a) * 4, y + Math.sin(a) * 4, a, ck.range + 6, 0.24, B[5], 2); addLine(x + Math.cos(a) * 8, y + Math.sin(a) * 8, a, ck.range, 0.3, B[3], 2);
        addArc(x, y, a - half, a + half, ck.range + 3, 0.28, B[4], 3, 1.2); addArc(x, y, a + half, a - half, ck.range - 4, 0.22, B[2], 2);
        addScar(x + Math.cos(a) * 5, y + Math.sin(a) * 5, a, ck.range + 8, 7); res('fan', x, y, { r: ck.range, a: a, half: half * 0.9, dim: 1, al: 0.6, at: 0.16, t: 0.9 });
        sparks(x + Math.cos(a) * ck.range, y + Math.sin(a) * ck.range, a, 10, 130, 1.2); F.dust(x + Math.cos(a) * (ck.range - 6), y + Math.sin(a) * (ck.range - 6) + 3, 8, 60);
        if (A) { A.play('slashbig', x, y, undefined, me ? 1 : 0.6); }
        if (me) F.shake(e[6] ? 4 : 6, 0.26); else if (ctx.near(x, y, 200)) F.shake(2.5, 0.2);
      } else {
        addArc(x, y, a + side * half, a - side * half, ck.range + 1, 0.15, B[4], 3, 0.8);
        addArc(x, y, a + side * half, a - side * half, ck.range - 4, 0.12, B[2], 1);
        sparks(x + Math.cos(a - side * half) * ck.range, y + Math.sin(a - side * half) * ck.range, a - side * 1.6, 3, 90, 0.6);
        if (A) A.play('slash', x, y, n, me ? 0.9 : 0.5);
        if (me && !e[6]) F.shake(1.4, 0.08);
      }
      return true;
    }
    if (cph === 2) { if (me && e[6] === 2) ctx.HUD.toast(ck.name + '被打斷了', '#aab4c4'); else if (me && !e[3]) ctx.HUD.toast('沒砍到人', '#aab4c4'); return true; }
    return true;
  }

  function reset() { pN = 0; arcs.length = lines.length = marks.length = 0; }
  // 出錯只記一次、畫布狀態還回去（draws = 這個函式會動到畫布）
  function guard(name, fn, draws, fallback) {
    return function (g) {
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[WildHunt.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.WildHunt = {
    kinds: KINDS, isMine: isMine, headless: headless, B: B,
    pose: guard('pose', pose, false, 0),
    under: guard('under', under, true), over: guard('over', over, true),
    drawBroken: guard('drawBroken', drawBroken, true), launchH: launchH,
    drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true),
    update: guard('update', update, false), ambient: guard('ambient', ambient, false),
    swing: guard('swing', swing, false), onHit: guard('onHit', onHit, false),
    onSkill: guard('onSkill', onSkill, false, true), onLaunch: guard('onLaunch', onLaunch, false), onGuardBreak: guard('onGuardBreak', onGuardBreak, false),
    reset: reset,
    debug: { get parts() { return pN; }, get arcs() { return arcs.length; }, get marks() { return marks.length; } }
  };
})();
