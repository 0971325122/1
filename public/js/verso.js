/*
 * PIXEL ARENA - 角色「女妖」手稿背面的畫面（V0.53）：異界的迴響、扭曲現實的曲調、沉默的旋律，和它們留在人身上的東西
 *
 * 伺服器的事件、快照格式寫在 server/banshee.js 開頭；這裡只管畫面和聲音。由 public/js/elegy.js 轉過來（onSkill、onEvent、over、drawTop、drawScreen、update、reset），
 * render.js 的 drawOverlay() 另外叫 overlay()（三行歌詞，畫在高解析度的那一層）。
 *
 *   迴響：把畫面上那一塊直接抓下來反轉成冷色，疊三層錯位的殘影，錯開的距離一格一格縮回來；反色的範圍從邊緣一小塊一小塊退掉
 *   曲調：三行歌詞一個字一個字寫出來，兩行被劃掉、字一個一個掉光，剩下的那一行亮起來。「我不在此處」的三秒那一行一直留在頭上
 *   旋律：0.6 秒裡一條一條起伏的聲波被壓平；炸開是一塊一塊的雜訊往外撕，邊緣留下抖動的線，抖得越來越小
 * 聲音：me.bx（自己站在沉默裡、耳鳴還剩幾秒）→ Audio.veil()；蜂鳴和耳鳴走另外一條有上限的路（audio.js 的 harsh()）
 */
(function () {
  'use strict';
  var PA = window.PA, CH = PA.CHARACTERS, TAU = Math.PI * 2;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var COLD = ['#07121c', '#12384a', '#2f7f98', '#7fd4ea', '#e4fbff'], INK = ['#0b0910', '#3a3348', '#8d86a6', '#e6e2f2'];
  var BOON = ['#9fe8ff', '#ffd97a', '#ff9a9e', '#bfd0ff', '#8fffb0', '#ffffff'];                      // 六種正面效果的顏色，順序和 CH.boons 一樣
  var echoes = [], verses = [], stills = [], hymn = {}, gone = {}, masks = [], buf = [], ringT = 0, ringFull = 3, hushed = false;
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // ---------------------------------------------------------------- 異界的迴響
  // 反色的範圍（白 = 留著）：一共 8 格，越後面從邊緣退得越多，最後只剩中間幾塊
  var STEPS = 8;
  function maskOf(i, D) {
    if (masks[i] && masks[i].width === D) return masks[i];
    var c = mk(D, D), g = c.getContext('2d'), im = g.createImageData(D, D), d = im.data, x, y, r, R = D / 2, f = i / STEPS;
    for (y = 0; y < D; y++) for (x = 0; x < D; x++) { r = Math.hypot(x - R, y - R) / R; if (r + (hash(x >> 2, y >> 2) - 0.5) * 0.12 > 1 - f * 0.25 || hash(x >> 2, (y >> 2) + 977) < f * (0.35 + r * 0.95)) continue; d[(y * D + x) * 4 + 3] = 255; }
    g.putImageData(im, 0, 0); return (masks[i] = c);
  }
  function drawEcho(g, cam, s) {
    var D = Math.round(s.r * 2), q = Math.floor(s.t / s.dur * STEPS), f = 1 - q / STEPS, src = g.canvas, res = (PA.View && PA.View.res) || 1, x = Math.round(s.x - s.r - cam.x), y = Math.round(s.y - s.r - cam.y), a, b, ga, gb, i, n;
    if (q >= STEPS || !src) return;
    a = buf[0] && buf[0].width === D ? buf[0] : (buf[0] = mk(D, D)); b = buf[1] && buf[1].width === D ? buf[1] : (buf[1] = mk(D, D)); ga = a.getContext('2d'); gb = b.getContext('2d');
    ga.globalCompositeOperation = 'copy'; ga.imageSmoothingEnabled = false; ga.drawImage(src, x * res, y * res, D * res, D * res, 0, 0, D, D);
    gb.globalCompositeOperation = 'copy'; gb.imageSmoothingEnabled = false; gb.drawImage(a, 0, 0);
    gb.globalCompositeOperation = 'difference'; gb.fillStyle = '#ffffff'; gb.fillRect(0, 0, D, D);                    // 反轉
    gb.globalCompositeOperation = 'multiply'; gb.fillStyle = '#8fd0ea'; gb.fillRect(0, 0, D, D); gb.drawImage(b, 0, 0); gb.fillStyle = '#c4e2f2'; gb.fillRect(0, 0, D, D);      // 只留下冷色，再疊一次自己把明暗拉開
    gb.globalCompositeOperation = 'destination-in'; gb.drawImage(maskOf(q, D), 0, 0); gb.globalCompositeOperation = 'source-over';
    g.imageSmoothingEnabled = false; g.globalAlpha = 0.94; g.drawImage(b, x, y);
    ga.globalCompositeOperation = 'destination-in'; ga.drawImage(maskOf(Math.min(STEPS - 1, q + 1), D), 0, 0); ga.globalCompositeOperation = 'source-over';
    n = low() ? 1 : 3; for (i = 0; i < n; i++) { var o = Math.round((10 + i * 9) * f), an = s.a + i * 2.3; if (!o) continue; g.globalAlpha = [0.5, 0.38, 0.3][i]; g.drawImage(i & 1 ? a : b, x + Math.round(Math.cos(an) * o), y + Math.round(Math.sin(an) * o)); }      // 錯位的殘影
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 沉默的旋律
  function lineOf(g, s, now) {                           // 吟唱：一條一條的聲波被壓平
    var f = Math.min(1, s.t / s.dur), amp = 9 * Math.pow(1 - f, 2), i, k, x, w, y; g.fillStyle = INK[3];
    for (i = -5; i <= 5; i++) { y = i * s.r / 6; w = Math.sqrt(Math.max(0, s.r * s.r - y * y)); for (k = -w; k < w; k += 4) { x = k; g.fillStyle = Math.abs(k) / w > f ? INK[2] : INK[3]; if (hash(i + 9, k | 0) < 0.25) continue; g.fillRect(Math.round(s.x + x), Math.round(s.y + y + Math.sin(x * 0.13 + i * 1.7 + Math.floor(now * 14)) * amp * (0.5 + hash(i, 3))), 3, 1); } }
    var n = 90; g.fillStyle = f > 0.75 ? '#ffffff' : INK[2]; for (i = 0; i < n; i++) if ((i + Math.floor(now * 10)) % 3) g.fillRect(Math.round(s.x + Math.cos(i / n * TAU) * s.r), Math.round(s.y + Math.sin(i / n * TAU) * s.r), 2, 1);
  }
  function tearOf(g, s) {                                // 炸開：雜訊往外撕，邊緣留下抖動的線
    var q = Math.floor(s.t * 20), out = Math.min(1, s.t / 0.16), R = s.r * out, f = s.t / s.dur, n = Math.round((low() ? 120 : 420) * Math.max(0, 1 - s.t / 0.75)), i, a, r, w, C = ['#ffffff', '#0b0910', '#8d86a6', '#7fd4ea', '#d2445c'];
    for (i = 0; i < n; i++) { a = hash(i, q) * TAU; r = R * Math.sqrt(hash(i, q + 71)) ; if (s.t > 0.16 && r < s.r * (s.t - 0.16) * 1.3) continue; w = 2 + (hash(i, q + 5) * 13 | 0); g.fillStyle = C[hash(i, q + 13) < 0.72 ? (i % 3) : 3 + (i & 1)]; g.fillRect(Math.round(s.x + Math.cos(a) * r) - (w >> 1), Math.round(s.y + Math.sin(a) * r), w, hash(i, 2) < 0.25 ? 2 : 1); }
    var amp = 11 * Math.pow(1 - f, 1.6), N = low() ? 110 : 220, px, py, k;
    for (k = 0; k < 2; k++) { g.fillStyle = k ? COLD[3] : '#ffffff'; for (i = 0; i < N; i++) { if (hash(i >> 1, k + 31) < f * 0.9) continue; a = i / N * TAU; r = R + (hash(i, q + k * 7) - 0.5) * 2 * amp + (k ? 3 : 0); px = Math.round(s.x + Math.cos(a) * r); py = Math.round(s.y + Math.sin(a) * r); g.fillRect(px, py, hash(i, q + 3) < 0.3 ? 5 : 2, 1); } }
  }

  // ---------------------------------------------------------------- 人身上
  // 得到正面效果的人：腳邊一圈小點，一種一個顏色；「我不在此處」：身體兩側錯開的橫線
  function over(g, e, v, now, x, y) {
    var h = hymn[e.id], i, j, a, l = []; g.globalAlpha = 1;
    if (h && now < h.to) {
      for (i = 0; i < 6; i++) if (h.m & (1 << i)) l.push(BOON[i]);
      for (i = 0; i < l.length; i++) { a = now * 2.2 + i / l.length * TAU; if (h.to - now < 0.8 && Math.floor(now * 10) & 1) continue; for (j = 0; j < 3; j++) { g.fillStyle = j ? l[i] : '#ffffff'; g.fillRect(Math.round(x + Math.cos(a - j * 0.22) * 13), Math.round(y + 7 + Math.sin(a - j * 0.22) * 6), j === 2 ? 1 : 2, j === 2 ? 1 : 2); } }
    }
    if (now < (gone[e.id] || 0)) for (i = 0; i < 9; i++) { j = Math.floor(now * 12); if (hash(i, j) < 0.35) continue; g.fillStyle = i % 3 ? COLD[3] : '#ffffff'; g.fillRect(Math.round(x + (i & 1 ? 1 : -1) * (9 + hash(i, j + 3) * 9)) - 3, Math.round(y - 20 + i * 4), 3 + (hash(i, j + 9) * 6 | 0), 1); }
  }
  function marked(id) { var t = PA.Elegy.now; return !!(hymn[id] && t < hymn[id].to) || t < (gone[id] || 0); }

  function drawTop(g, cam, now) { var i, s; for (i = 0; i < stills.length; i++) { s = stills[i]; if (!seen(s.x, s.y, s.r + 20)) continue; if (s.k) tearOf(g, s); else lineOf(g, s, now); } }
  // 整個畫面：迴響反色的那一塊；自己耳鳴的時候畫面兩側抖動的線
  function drawScreen(g, cam, W, H, now) {
    var i, q, n, w, f; for (i = 0; i < echoes.length; i++) if (seen(echoes[i].x, echoes[i].y, echoes[i].r)) drawEcho(g, cam, echoes[i]);
    if (ringT <= 0) return; f = Math.min(1, ringT / ringFull); q = Math.floor(now * 15); n = Math.round((low() ? 14 : 34) * f); g.globalAlpha = 1;
    for (i = 0; i < n; i++) { w = 4 + hash(i, q) * 26 * f | 0; g.fillStyle = i % 4 ? 'rgba(230,226,242,0.5)' : 'rgba(127,212,234,0.6)'; g.fillRect(i & 1 ? W - w : 0, Math.floor(hash(i, q + 50) * H), w, 1); }
  }

  // 三行歌詞（畫在高解析度的那一層；所有人都看得到）
  function overlay(og, k, cam, now) {
    var i, j, s, e, px = Math.max(11, Math.round(k * 4.6)), x, y, t, line, n, w, col, wide; if (!verses.length) return;
    og.save(); og.font = '700 ' + px + 'px "Noto Serif TC", "Noto Sans TC", "Microsoft JhengHei", serif'; og.textAlign = 'left'; og.textBaseline = 'middle'; og.lineJoin = 'round';
    for (i = 0; i < verses.length; i++) {
      s = verses[i]; e = s.pos; t = s.t; wide = 0;
      for (j = 0; j < 3; j++) wide = Math.max(wide, og.measureText(CH.truths[j]).width);
      for (j = 0; j < 3; j++) {
        line = CH.truths[j]; var won = j === s.n; if (!won && t > 1.35) continue; if (won && t > s.dur) continue;
        x = (e.x + 20 - cam.x) * k; y = (e.y - 26 + (j - 1) * 6.4 - cam.y) * k; if (won && t > 1.35) y = (e.y - 26 - cam.y) * k;
        n = Math.min(line.length, Math.floor((t - j * 0.06) / 0.035)); if (n <= 0) continue; col = won && t > 0.6 ? (Math.floor(t * 12) % 5 ? '#ffffff' : '#cfe9ff') : t > 0.6 ? '#8d86a6' : '#d9d2ee';
        var str = line.slice(0, n), c; w = og.measureText(str).width;
        og.lineWidth = Math.max(3, px / 4); og.strokeStyle = won && t > 0.6 ? '#12384a' : '#0b0910';
        for (c = 0, n = x; c < str.length; c++) { var cw = og.measureText(str[c]).width; if (!won && t > 0.85 && hash(c, j + s.seed) < (t - 0.85) / 0.5) { n += cw; continue; } og.strokeText(str[c], n, y); og.fillStyle = col; og.fillText(str[c], n, y); n += cw; }      // 沒成真的那兩行：字一個一個掉光
        if (!won && t > 0.32) { og.fillStyle = '#d2445c'; og.fillRect(x - px * 0.15, y - px * 0.05, (w + px * 0.3) * Math.min(1, (t - 0.32) / 0.14) * (t > 0.95 ? Math.max(0, 1 - (t - 0.95) / 0.35) : 1), Math.max(2, px * 0.13)); }
      }
    }
    og.restore();
  }

  // ---------------------------------------------------------------- 事件
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, p = ctx.posOf(id), v = ctx.V(id), H = ctx.HUD, S = Audio(), q = ctx.quiet, X = FX(), own, i;
    if (ck.kind === 'resound') {
      if (ph !== 1) return true; v.bsCa = t; if (q) return true; echoes.push({ x: e[6], y: e[7], r: e[8], t: 0, dur: 1.25, a: Math.random() * TAU }); if (echoes.length > 3) echoes.shift();
      X.ring(e[6], e[7], 10, e[8], 0.22, COLD[3]); X.ring(e[6], e[7], e[8], 20, 0.5, COLD[2]); if (S) S.play('echoback', e[6], e[7], undefined, me ? 1 : 0.8); X.shake(me ? 3 : 2, 0.2);
      if (PA.Residue) PA.Residue.add('ring', { x: e[6], y: e[7], r: e[8] * 0.9, th: 6, m: 'elegy', at: 0.6, t: 0.8 }); return true;
    }
    if (ck.kind === 'rewrite') {
      if (ph !== 1) return true; v.bsCa = t; own = CH.truths[e[3]];
      if (e[3] === 1) gone[id] = t + (e[6] || ck.absent);
      if (me) { i = e[3] === 0 ? Net().skillsNow()[e[6]] : null; H.toast(own + (e[3] === 0 ? '：「' + ((i && i.name) || ck.name) + '」的冷卻歸零' : e[3] === 1 ? '：' + ck.absent + ' 秒內打不到你' : '：' + e[6] + ' 個人得到正面效果'), ck.color); }
      if (q || !p) return true; for (i = verses.length - 1; i >= 0; i--) if (verses[i].id === id) verses.splice(i, 1); verses.push({ id: id, n: e[3], t: 0, dur: e[3] === 1 ? ck.absent : 2.1, seed: Math.random() * 99 | 0, pos: { x: p.x, y: p.y } }); if (S) S.play('truth', p.x, p.y, e[3], me ? 1 : 0.7); return true;
    }
    // 沉默的旋律
    if (ph === 5) { if (q || !p) return true; stills.push({ k: 0, id: id, x: p.x, y: p.y, r: e[6] || ck.radius, t: 0, dur: e[3] || ck.charge }); if (me) H.toast(ck.name + '：吟唱 ' + ck.charge + ' 秒', ck.color); }
    else for (i = stills.length - 1; i >= 0; i--) if (!stills[i].k && stills[i].id === id) stills.splice(i, 1);
    if (ph === 4 && me) H.toast(e[3] ? '停下來了' : ck.name + ' 被打斷了', '#c9c6d2');
    return true;
  }
  function onEvent(e, t, ctx) {
    var id = e[1], me = id === ctx.me, i, l;
    if (e[0] === 'vst') { if (ctx.quiet) return; stills.push({ k: 1, id: id, x: e[2], y: e[3], r: e[4], t: 0, dur: 1.7 }); if (stills.length > 5) stills.shift(); if (Audio() && Audio().harsh) Audio().harsh('burst', e[2], e[3], 1); FX().shake(me || Math.hypot(e[2] - (Net().mine || [0, 0, 0])[1], e[3] - (Net().mine || [0, 0, 0])[2]) < e[4] + 60 ? 6 : 2, 0.35); if (PA.Residue) PA.Residue.add('burst', { x: e[2], y: e[3], r: e[4] * 0.8, m: 'elegy', at: 0.3, t: 1 }); return; }
    hymn[id] = { m: e[3], to: t + e[4] }; if (!me) return; l = []; for (i = 0; i < CH.boons.length; i++) if (e[3] & (1 << i)) l.push(CH.boons[i].name); if (e[2] !== id) ctx.HUD.toast(CH.truths[2] + '：' + l.join('、'), '#e6d9ff');      // 自己放的時候上面那一句已經說了
  }

  // ---------------------------------------------------------------- 每一幀
  function step(l, dt) { for (var i = l.length - 1; i >= 0; i--) { l[i].t += dt; if (l[i].t >= l[i].dur) l.splice(i, 1); } }
  function update(dt, t, ents) {
    var b = Net().me && Net().me.bx, alive = Net().mine && (Net().mine[6] & PA.CFG.FL.ALIVE), i, j, h = !!(b && alive && b[4] > 0), r = b && alive ? b[3] : 0, S = Audio();
    if (dt > 0) { step(echoes, dt); step(verses, dt); step(stills, dt); }
    for (i = 0; i < verses.length; i++) for (j = 0; ents && j < ents.length; j++) if (ents[j].id === verses[i].id) { verses[i].pos.x = ents[j].x; verses[i].pos.y = ents[j].y; if (!ents[j].alive) verses[i].t = verses[i].dur; }
    for (i = 0; i < stills.length; i++) if (!stills[i].k) for (j = 0; ents && j < ents.length; j++) if (ents[j].id === stills[i].id) { stills[i].x = ents[j].x; stills[i].y = ents[j].y; }
    if (r > ringT + 0.5) { ringFull = r; if (S && S.harsh) S.harsh('ring', undefined, undefined, r); } ringT = r;
    if (S && S.veil) S.veil(h ? 2 : r > 0 ? 1 : 0, r > 0 ? Math.min(1, r / ringFull) : 0); hushed = h;
  }
  function reset() { echoes.length = 0; verses.length = 0; stills.length = 0; hymn = {}; gone = {}; ringT = 0; if (Audio() && Audio().veil) Audio().veil(0, 0); }
  function hudOf(mm) { var b = mm && mm.bx; return b ? { boon: b[0], boonT: b[1], absent: b[2], ring: b[3], hush: b[4] } : null; }
  function boonText(m) { var l = []; CH.boons.forEach(function (b, i) { if ((m & (1 << i)) && b.id !== 'clear') l.push(b.name); }); return l.join('・') || '負面狀態已清除'; }      // 數字寫在滑鼠停上去的說明裡

  PA.Verso = { onSkill: onSkill, onEvent: onEvent, over: over, marked: marked, drawTop: drawTop, drawScreen: drawScreen, overlay: overlay, update: update, reset: reset, hudOf: hudOf, boonText: boonText, debug: { get echoes() { return echoes.length; }, get verses() { return verses.length; }, get stills() { return stills.length; }, get ring() { return ringT; }, get hushed() { return hushed; } } };
})();
