/*
 * PIXEL ARENA - 角色「快樂玫瑰」的畫面（V0.62）：姿勢、頭上的小花瓣（快感）、花尾和三個技能、引爆、狂喜與戒斷、越脹越大的頭、倒下
 *
 * 伺服器的事件、快照格式寫在 server/rose.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/rose.js（PA.Rose）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Bloom（找「V0.62」）：
 *   render.js   bodyOf → pose()；liftOf → lift()；drawPlayer → under() / over()；畫屍體 → corpse()；render() → drawTop() / drawScreen()
 *   game.js     cs 事件 → onSkill()；j 開頭的事件 → onEvent()；onHit() → onHit()；updateVis() → ambient()；frameBody() → update()；resetWorld → reset()；揮擊 → onSwing()
 *
 * 花瓣、越脹越大的頭都是逐格的像素圖（每一格各畫一張，不是把同一張放大），第一次用到才畫、存起來（img()）。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Rose, RS = PA.Residue, FL = PA.CFG.FL;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { thrust: 1, giggle: 1, pop: 1, climax: 1 };
  // 顏色：R 花瓣（暗 → 亮）、G 藤（暗 → 亮）、P 粉紅（快感）、Y 花心
  var R = ['#5a121c', '#9c1f2a', '#d8303a', '#f0626a', '#ffd0d4'], G = ['#24481f', '#3d7a36', '#5fae4c', '#9bd67e', '#f4f7ea'], P = ['#8a2a52', '#d6558a', '#ff8fb0', '#ffc4d6', '#fff0f4'], Y = ['#a9741c', '#f2b632', '#ffe9a8'], GREY = ['#3a3940', '#5d5c66', '#8a8994', '#b9b8c2'];
  var errSeen = {}, calls = {}, store = {}, made = 0, bits = [], shots = [], heads = {}, said = {}, MAX = 220, rapt = 0, raptHalf = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isRose(c) { return !!c && !!c.look && c.look.head === 'rose'; }
  function her() { return C.get('happyrose'); }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function rows(g, list, pal, ox, oy) { var x, y, c; for (y = 0; y < list.length; y++) for (x = 0; x < list[y].length; x++) { c = list[y][x]; if (c !== '.') { g.fillStyle = pal[c]; g.fillRect((ox || 0) + x, (oy || 0) + y, 1, 1); } } }

  // ---------------------------------------------------------------- 小花瓣：四格（翻面的四個樣子）。k：0 紅、1 粉紅、2 褪色的
  var PETAL = [['.oo..', 'oaAo.', 'oaaAo', '.oaao', '..oo.'], ['..o..', '.oAo.', '.oao.', '.oao.', '..o..'], ['..oo.', '.oAao', 'oAaao', 'oaao.', '.oo..'], ['.....', '.ooo.', 'oaAao', '.ooo.', '.....']];
  function petalImg(k, f) {
    f = ((f % 4) + 4) % 4; return img('p' + k + f, 5, 5, function (g) { rows(g, PETAL[f], [{ o: R[0], a: R[2], A: R[3] }, { o: P[0], a: P[2], A: P[4] }, { o: GREY[0], a: GREY[2], A: GREY[3] }][k]); });
  }
  // 頭上的層數：一片一片的小花瓣（3×4）；滿了的那幾片比較亮
  function pipImg(full, f) { return img('pip' + (full ? 1 : 0) + f, 5, 6, function (g) { rows(g, f ? ['.ooo.', 'oaAao', 'oaAao', 'oaaao', '.oao.', '..o..'] : ['.ooo.', 'oAaao', 'oAaao', 'oaaao', '.oao.', '..o..'], full ? { o: P[0], a: P[2], A: P[4] } : { o: R[0], a: R[2], A: R[3] }); }); }
  // 狂喜的小星星（前半）、冷汗（後半）
  function sparkImg(f) { return img('sp' + f, 5, 5, function (g) { rows(g, [['..a..', '..A..', 'aAWAa', '..A..', '..a..'], ['a...a', '.A.A.', '..W..', '.A.A.', 'a...a'], ['.....', '..a..', '.aWa.', '..a..', '.....']][f % 3], { a: P[2], A: Y[1], W: '#ffffff' }); }); }
  function dropImg(f) { return img('dr' + f, 3, 5, function (g) { rows(g, [['.a.', '.a.', 'aAa', 'aAa', '.a.'], ['...', '.a.', '.a.', 'aAa', '.a.']][f % 2], { a: GREY[2], A: GREY[3] }); }); }

  /*
   * 越脹越大的頭：八格，一格一張（半徑、五官、青筋每一格都重新畫）。skin / hair 是那個人自己的顏色。從正上方看：後腦是頭髮，前面是臉。
   * 畫的時候朝右（臉在 +x），再照那個人面對的八個方向各存一張。
   */
  var HEAD_N = 8;
  function headImg(st, dir, skin, hair) {
    return img('h' + st + ',' + dir + skin + hair, 41, 41, function (g) {
      var r = 5.2 + st * 1.55 + (st > 5 ? (st - 5) * 0.9 : 0), a = dir * Math.PI / 4, ca = Math.cos(a), sa = Math.sin(a), x, y, px = {}, k, hot = st / (HEAD_N - 1), skin0 = skin, lit, red;
      skin = blend(skin0, '#e8505c', hot * 0.42); lit = blend(skin, '#ffffff', 0.35); red = blend(skin0, '#d02840', 0.35 + hot * 0.4);      // 越脹越紅
      function put(X, Y, c) { px[X + ',' + Y] = c; }
      for (y = -20; y <= 20; y++) for (x = -20; x <= 20; x++) {
        var d = Math.hypot(x, y); if (d > r + 0.3) continue;
        var f = (x * ca + y * sa) / r, s = (-x * sa + y * ca) / r, c = skin;                       // f：往臉的方向、s：左右
        if (f < -0.28 + 0.1 * Math.cos(s * 3)) c = hair;                                           // 後腦的頭髮
        else if (f > 0.05 && Math.hypot(f - 0.3, Math.abs(s) - 0.62) < 0.17 + hot * 0.06) c = red;                 // 兩頰
        else if (Math.hypot(f - 0.05, s + 0.3) < 0.3) c = lit;                                    // 皮繃緊了的反光
        if (d > r - 1.1) c = c === hair ? shade(hair, 0.6) : shade(skin, 0.72);                    // 邊緣暗一階
        if (c === skin && f > 0.25 && Math.hypot(f - 0.5, Math.abs(s) - 0.42) < 0.2 + hot * 0.09) c = Math.hypot(f - 0.56, Math.abs(s) - 0.42) < 0.1 ? '#16121c' : '#ffffff';      // 兩顆越瞪越大的眼睛
        put(x, y, c);
      }
      // 青筋：越後面的格越多條，從頭頂往外裂
      for (k = 0; k < st - 2; k++) { var va = a + (k * 2.4 + 1.1), vl = r * (0.45 + 0.1 * k), i; for (i = 2; i < vl; i++) { var vx = Math.round(Math.cos(va) * i + Math.sin(i * 1.3 + k) * 0.8), vy = Math.round(Math.sin(va) * i + Math.cos(i * 1.1 + k) * 0.8); if (px[vx + ',' + vy] && px[vx + ',' + vy] !== '#ffffff' && px[vx + ',' + vy] !== '#16121c') put(vx, vy, st > 5 ? '#a01830' : '#c85060'); } }
      g.fillStyle = '#1c0f16'; for (k in px) { x = +k.split(',')[0] + 20; y = +k.split(',')[1] + 20; g.fillRect(x - 1, y, 3, 1); g.fillRect(x, y - 1, 1, 3); }
      for (k in px) { g.fillStyle = px[k]; g.fillRect(+k.split(',')[0] + 20, +k.split(',')[1] + 20, 1, 1); }
    });
  }
  function blend(a, b, t) { var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), o = 0, i, u, v; for (i = 16; i >= 0; i -= 8) { u = (x >> i) & 255; v = (y >> i) & 255; o |= Math.round(u + (v - u) * t) << i; } return '#' + ((1 << 24) | o).toString(16).slice(1); }
  function shade(hex, m) { var n = parseInt(hex.slice(1), 16), r = Math.round(((n >> 16) & 255) * m), g = Math.round(((n >> 8) & 255) * m), b = Math.round((n & 255) * m); return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1); }

  // ---------------------------------------------------------------- 一次性的東西
  // 飄的小東西。o = { k 花瓣的顏色（-1 = 一個點）, c 點的顏色, s 點多大, g 往下掉, spin 翻多快, txt 一個字 }
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, k: 0, c: R[2], s: 1, g: 0, f0: (Math.random() * 4) | 0, spin: rnd(7, 12), drag: 2.2 }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function petals(x, y, n, speed, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.55); for (var i = 0; i < n; i++) { var a = dir === undefined ? i / n * TAU + rnd(-0.3, 0.3) : dir + rnd(-spread, spread), s = speed * rnd(0.4, 1); bit(x + Math.cos(a) * 3, y + Math.sin(a) * 3, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.7, 1.15), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 60) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }

  function blissOn(id) { var l = Net().bl || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function swellOn(id) { var l = Net().sw || NONE, i; for (i = 0; i < l.length; i++) if (l[i][1] === id) return l[i]; return null; }
  function marked(e, ch) { return !!(ch && ch.rose) || !!((Net().bl && Net().bl.length && blissOn(e.id)) || (Net().sw && Net().sw.length && swellOn(e.id))); }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = {};
  function pose(e, v, now, fl, cdef) {
    if (!MD) return -1; var s = PS, w = WP[v.swingW]; if (v.moving) v.rsMv = now;
    s.t = now + (v.idle || 0); s.moving = v.rsMv !== undefined && now - v.rsMv >= 0 && now - v.rsMv < 0.09; s.swell = e.act === ACT.SWELL;
    s.whip = w && w.thrill && now - v.swingT >= 0 ? now - v.swingT : undefined; s.whipLen = w ? w.windup + w.active + 0.2 : 0.5;
    s.thrust = v.rsTh !== undefined ? now - v.rsTh : undefined; s.laugh = v.rsLa !== undefined ? now - v.rsLa : undefined; s.burst = v.rsBu !== undefined ? now - v.rsBu : undefined; s.fall = undefined;
    return MD.pick(s);
  }
  function lift() { return MD ? MD.LIFT : 8; }

  // 人的底下：被定身的人腳下纏著一圈藤；嬉皮笑臉的時候她腳下一圈跳動的音符點
  function under(g, e, v, now, x, y, ch, p, dir) {
    var i, a, r, f;
    if (v.rsRoot && now < v.rsRoot) { f = Math.floor(now * 10) % 2; for (i = 0; i < 14; i++) { a = i / 14 * TAU + f * 0.2; r = 7 + (i & 1); g.fillStyle = i % 3 ? G[2] : G[1]; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + 5 + Math.sin(a) * r * 0.55), 2, 1); if (i % 4 === 0) { g.fillStyle = G[4]; g.fillRect(Math.round(x + Math.cos(a) * (r + 2)), Math.round(y + 5 + Math.sin(a) * (r + 2) * 0.55), 1, 1); } } }
    if (ch && ch.rose && e.act === ACT.SWELL) { f = (now * 2.2) % 1; for (i = 0; i < 20; i++) { a = i / 20 * TAU; r = 22 - f * 12; g.fillStyle = i & 1 ? P[2] : R[2]; g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * 0.8), 1, 1); } }
  }
  /*
   * 蓋在人身上的：頭上的小花瓣（任何角色）、狂喜與戒斷（前半星星繞著頭轉、後半冷汗往下掉）、越脹越大的頭
   */
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var b = blissOn(e.id), sw = swellOn(e.id), i, n, f, need = her().thrill.need, c;
    if (sw && !(e.fl & FL.DOWN)) {
      c = C.at(e.ch); f = clamp01(1 - sw[2] / Math.max(0.1, sw[3]));
      if (!c.headless) { n = Math.min(HEAD_N - 1, Math.floor(f * HEAD_N)); i = n >= 5 ? (Math.floor(now * 30) & 1) : 0; mid(g, headImg(n, ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, c.look.skin || '#e0b090', c.look.hair || '#3a2a2a'), x + i, y - (ch && ch.up ? ch.up : 0) - (ch && ch.tall ? 0 : 3)); }
      else { for (i = 0; i < 6; i++) { g.fillStyle = i & 1 ? P[2] : R[3]; g.fillRect(Math.round(x + Math.cos(now * 9 + i) * (5 + f * 8)), Math.round(y - 4 + Math.sin(now * 9 + i) * (5 + f * 8)), 2, 2); } }      // 沒有頭的人：只有一圈越轉越開的花瓣點
    }
    if (b && !(e.act === ACT.AIR || e.act === ACT.BAT)) {
      n = b[1]; var top = y - (liftH || 8) - (ch && ch.tall ? 13 : 9);
      for (i = 0; i < n; i++) { if (b[2] < 1.5 && Math.floor(now * 9) % 3 === 0) continue; f = n >= need ? Math.floor(now * 8 + i) & 1 : 0; g.drawImage(pipImg(n >= need, f), Math.round(x - n * 3 + i * 6), Math.round(top - (n >= need && ((Math.floor(now * 8) + i) % 4 === 0) ? 1 : 0))); }
      if (b[3] === 1) for (i = 0; i < 3; i++) { f = now * 4.2 + i * TAU / 3; mid(g, sparkImg(Math.floor(now * 10 + i)), x + Math.cos(f) * 11, y - 8 + Math.sin(f) * 5); }
      else if (b[3] === 2) for (i = 0; i < 2; i++) { f = (now * 1.6 + i * 0.5) % 1; mid(g, dropImg(Math.floor(now * 8 + i)), x + (i ? 7 : -8) + (Math.floor(now * 26) & 1), y - 13 + f * 9); }
    }
  }

  // ---------------------------------------------------------------- 蓋在所有人上面的：飄的花瓣、刺出去的藤尾、笑聲的波、引爆的圈
  function vine(g, s) {
    // 尾尖筆直刺出去：一節一節的藤（深淺相間），兩側有軟刺，最前面一個尖。分三格：伸出去、到底、縮回來
    var f = s.t / s.dur, len = s.len * (f < 0.25 ? f / 0.25 : (f < 0.55 ? 1 : 1 - (f - 0.55) / 0.45)), ux = Math.cos(s.a), uy = Math.sin(s.a), i, x, y, wob;
    for (i = 6; i < len; i += 2) {
      wob = Math.sin(i * 0.22 + s.t * 30) * (f < 0.55 ? 1.2 : 2.4); x = Math.round(s.x + ux * i - uy * wob); y = Math.round(s.y + uy * i + ux * wob);
      g.fillStyle = G[0]; g.fillRect(x - 1, y - 1, 4, 4); g.fillStyle = (i >> 2) & 1 ? G[2] : G[1]; g.fillRect(x, y, 2, 2);
      if (i % 8 === 0) { g.fillStyle = G[4]; g.fillRect(Math.round(x - uy * 3), Math.round(y + ux * 3), 1, 1); g.fillRect(Math.round(x + 1 + uy * 3), Math.round(y + 1 - ux * 3), 1, 1); }
    }
    if (len > 8) { x = Math.round(s.x + ux * len); y = Math.round(s.y + uy * len); g.fillStyle = G[0]; g.fillRect(x - 1, y - 1, 3, 3); g.fillStyle = G[4]; g.fillRect(x, y, 1, 1); }
  }
  // 花尾抽出去：角色圖只有 48 px，抽到 64 px 的那一段另外畫（一道跟著揮擊掃過去的藤）
  function lash(g, s) {
    var f = s.t / s.dur, half = s.arc * Math.PI / 360, a = s.a - half + f * 2 * half, i, x, y;
    for (i = 18; i < s.len; i += 2) { var bend = (1 - i / s.len) * (0.5 - f) * 0.5; x = Math.round(s.x + Math.cos(a + bend) * i); y = Math.round(s.y + Math.sin(a + bend) * i); g.fillStyle = G[0]; g.fillRect(x - 1, y - 1, 3, 3); g.fillStyle = (i >> 2) & 1 ? G[2] : G[1]; g.fillRect(x, y, 1 + (i < s.len * 0.6 ? 1 : 0), 1 + (i < s.len * 0.6 ? 1 : 0)); if (i % 10 === 0) { g.fillStyle = G[4]; g.fillRect(x + 2, y - 2, 1, 1); } }
  }
  // 笑聲：一圈一圈鋸齒狀的波，一格一格往外
  function laugh(g, s) {
    var f = s.t / s.dur, j, i, n, a, r;
    for (j = 0; j < 3; j++) { r = s.r * clamp01(f * 1.3 - j * 0.14); if (r < 8 || r >= s.r) continue; n = Math.round(r * 1.2); g.fillStyle = [Y[1], P[2], Y[2]][j]; for (i = 0; i < n; i++) { if (hash(i >> 1, j + Math.floor(s.t * 12)) < 0.12 + f * 0.5) continue; a = i / n * TAU; var rr = r + ((i + Math.floor(s.t * 14)) % 4 < 2 ? 2 : -2); g.fillRect(Math.round(s.x + Math.cos(a) * rr), Math.round(s.y + Math.sin(a) * rr), 2, 2); } }
  }
  function drawTop(g, cam, now, ents) {
    var i, s, m, f; g.globalAlpha = 1;
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t < 0) continue; if (s.k === 'vine') vine(g, s); else if (s.k === 'lash') lash(g, s); else if (s.k === 'laugh' && seen(s.x, s.y, s.r)) laugh(g, s); }
    for (i = 0; i < bits.length; i++) {
      m = bits[i]; if (m.t < 0) continue; f = m.t / m.dur; if (f > 0.8 && Math.floor(m.t * 24) & 1) continue;
      if (m.txt) { g.fillStyle = '#1c0f16'; g.font = '8px monospace'; g.fillText(m.txt, Math.round(m.x) + 1, Math.round(m.y) + 1); g.fillStyle = m.c; g.fillText(m.txt, Math.round(m.x), Math.round(m.y)); }
      else if (m.k < 0) { g.fillStyle = m.c; g.fillRect(Math.round(m.x), Math.round(m.y), m.s, m.s); }
      else mid(g, petalImg(m.k, m.f0 + Math.floor(m.t * m.spin)), m.x + Math.sin(m.t * 6 + m.f0) * 1.6, m.y);
    }
  }
  /*
   * 整個畫面（只有自己中了狂喜與戒斷）：前半——顏色變鮮豔（疊一層飽和的粉紅和黃，一格一格換）、畫面左右搖；後半——褪成灰的、一直發抖。
   */
  function drawScreen(g, cam, W, H, now, ents) {
    var z = Net().me && Net().me.rz, on = z && z[0] > 0 ? 1 : 0, i, x, y, k;
    rapt += (on - rapt) * 0.12; if (rapt < 0.03) { rapt = on ? rapt : 0; return; }
    if (on) raptHalf = z[0] > z[1] / 2 ? 1 : 2;
    g.globalAlpha = 1;
    if (raptHalf === 1) {
      k = Math.floor(now * 6) % 3; g.globalCompositeOperation = 'saturation'; g.fillStyle = 'hsl(330,100%,50%)'; g.globalAlpha = 0.28 * rapt; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.16 * rapt; g.fillStyle = ['#ff5fa8', '#ffd23c', '#7be0ff'][k]; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      for (i = 0; i < (low() ? 14 : 34); i++) { x = ((hash(i, 3) * (W + 40) + now * (30 + hash(i, 1) * 50) * (i & 1 ? 1 : -1)) % (W + 40) + W + 40) % (W + 40) - 20; y = ((hash(i, 4) * (H + 40) + now * (16 + hash(i, 5) * 30)) % (H + 40)) - 20; if (Math.hypot(x - W / 2, (y - H / 2) * 1.2) < 70) continue; mid(g, i % 3 ? petalImg(i & 1, Math.floor(now * 9 + i)) : sparkImg(Math.floor(now * 9 + i)), x, y); }
    } else {
      g.globalCompositeOperation = 'saturation'; g.fillStyle = '#808080'; g.globalAlpha = 0.9 * rapt; g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.18 * rapt; g.fillStyle = '#20222c'; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
      for (i = 0; i < (low() ? 8 : 18); i++) { x = hash(i, 7) * W; y = ((hash(i, 8) * (H + 30) + now * (40 + hash(i, 9) * 40)) % (H + 30)) - 15; if (Math.hypot(x - W / 2, (y - H / 2) * 1.2) < 70) continue; mid(g, petalImg(2, Math.floor(now * 5 + i)), x + (Math.floor(now * 24) & 1), y); }
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- 每一幀
  function update(dt, t, ents) {
    var i, m, z; api.now = t; if (dt <= 0) return;
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } if (m.t < 0) continue; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    // 自己中了狂喜與戒斷：前半畫面慢慢左右搖，後半細細地抖
    z = Net().me && Net().me.rz; if (z && z[0] > 0 && FX() && FX().shake) { if (z[0] > z[1] / 2) { if (t - (said.sway || 0) > 0.22) { said.sway = t; FX().shake(2.2, 0.24); } } else if (t - (said.sway || 0) > 0.07) { said.sway = t; FX().shake(0.9, 0.07); } }
  }
  function ambient(e, v, t, cdef) {
    var sw = Net().sw && Net().sw.length ? swellOn(e.id) : null;
    if (sw && e.alive && t - (v.rsSw || 0) > 0.12) { v.rsSw = t; bit(e.x + rnd(-8, 8), e.y - 10 + rnd(-6, 4), rnd(-14, 14), -22, 0.5, { k: -1, c: Math.random() < 0.5 ? P[2] : '#ffffff', s: 1 }); }
    if (!isRose(cdef) || !e.alive) return;
    if (t - (v.rsA || 0) > (v.moving ? 0.5 : 1.7)) { v.rsA = t; bit(e.x - Math.cos(e.aim) * 6 + rnd(-6, 6), e.y - Math.sin(e.aim) * 6 + rnd(-6, 4), rnd(-6, 6), 7, 1.3, { k: 0, g: 9, drag: 1.2 }); }      // 偶爾掉一片花瓣
    if (e.act === ACT.SWELL && t - (v.rsW || 0) > 0.09) { v.rsW = t; bit(e.x + rnd(-12, 12), e.y + rnd(-12, 8), 0, -26, 0.5, { k: 1 }); }
  }

  // ---------------------------------------------------------------- 打中：w = 武器代號、kind = 技能
  function onHit(kind, w, x, y, dir, dmg, fin, mine, onMe) {
    var X = FX(), S0 = Audio(), burst = w === PA.weaponConfig.blissW;
    if (burst) { petals(x, y, 14, 130, 0.8, { k: 1 }); X.ring(x, y, 4, 26, 0.26, P[2]); X.strike(1, x, y, dir, mine, { onMe: onMe, every: 0.12, col: P[3] }); if (mine) X.shake(2.4, 0.14); return; }
    petals(x, y, kind === 'thrust' ? 7 : 4, 80, 0.6, { k: 0 }, dir, 0.9); X.blood(x, y, dir, Math.min(1.3, dmg / 26), !kind);
    if (S0) S0.play(kind === 'thrust' ? 'rosestab' : 'hit', x, y, dmg, mine ? 0.9 : 0.5); X.strike(dmg >= 28 ? 1 : 0, x, y, dir, mine, { onMe: onMe, every: 0.2, col: kind === 'giggle' ? Y[1] : G[3] }); if (mine) X.shake(0.7 + dmg / 20, 0.1);
    RS.add('cone', { x: x, y: y, r: Math.min(30, 11 + dmg * 0.4), a: dir, half: 0.6, m: 'petal', at: 0.05, t: 0.6 });
  }
  // 花尾揮出去（game.js 的 sw 事件）
  function onSwing(id, p, w, t, ctx) {
    if (ctx.quiet || !p) return; shot('lash', p.x, p.y, w.active + 0.12, { a: p.aim, arc: w.arc + 20, len: w.range, t: -w.windup }); if (Audio()) Audio().play('rosewhip', p.x, p.y, undefined, id === ctx.me ? 0.8 : 0.5);
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, posOf, nameOf, charOfId, HUD }
  var WHY = ['', '被打斷了', '目標不在了', '他身上的快感不夠了', '他跑得太遠了', '被打斷了'];
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, S0 = Audio(), q = ctx.quiet, X = FX(), tg;
    if (ck.kind === 'thrust') {
      if (ph !== 1) return true; v.rsTh = t; if (q || !p) return true;
      shot('vine', p.x, p.y, 0.34, { a: e[6], len: Math.max(14, e[7]) }); if (S0) S0.play('rosewhip', p.x, p.y, undefined, me ? 0.9 : 0.55);
      if (e[3]) { tg = ctx.V(e[3]); tg.rsRoot = t + ck.root; if (e[3] === ctx.me) H.toast('被尾尖刺中：定身 ' + ck.root + ' 秒', G[3]); }
      return true;
    }
    if (ck.kind === 'giggle') {
      if (ph !== 1) return true; v.rsLa = t; if (q) return true;
      shot('laugh', e[6], e[7], 0.6, { r: e[8] }); petals(e[6], e[7], 12, 90, 0.9, { k: 1 }); '哈嘻哈嘻哈'.split('').forEach(function (ch, i) { bit(e[6] + rnd(-16, 16), e[7] - 14 + rnd(-8, 4), rnd(-26, 26), -30, 0.8, { txt: ch, c: i & 1 ? Y[1] : P[3], wait: i * 0.07, drag: 1.4 }); });
      if (S0) S0.play('giggle', e[6], e[7], undefined, me ? 1 : 0.8); RS.add('ring', { x: e[6], y: e[7], r: e[8] * 0.9, th: 6, m: 'petal', at: 0.3, t: 0.8 }); return true;
    }
    if (ck.kind === 'climax') {
      if (ph === 0) { if (me) H.toast('附近沒有快感滿 ' + her().thrill.need + ' 層的人', '#c9c6d2'); return true; }
      if (ph !== 1) return true; v.rsBu = t; if (q) return true;
      petals(e[6], e[7], 26, 170, 0.9, { k: 1 }); X.ring(e[6], e[7], 8, e[8], 0.34, P[2]); X.ring(e[6], e[7], 4, e[8] * 0.6, 0.26, P[4]); if (S0) S0.play('blissburst', e[6], e[7], e[3], me ? 1 : 0.8); if (me) X.shake(3, 0.18);
      RS.add('ring', { x: e[6], y: e[7], r: 30, th: 6, m: 'petal', at: 0.2, t: 0.9 }); return true;
    }
    // pop
    if (ph === 0 && e[3] === 2) { if (me) H.toast('月長石：不能選他當目標', '#cfe3ff'); }      // V0.66：準心指著的人有月長石
    else if (ph === 0) { if (me) H.toast('準心要指著快感滿 ' + her().thrill.need + ' 層的人（' + ck.range + ' px 內）', '#c9c6d2'); }
    else if (ph === 5) {
      heads[e[6]] = t; if (me) H.toast(ck.name + '：蓄力 ' + ck.charge + ' 秒', ck.color); else if (e[6] === ctx.me) H.toast('你的頭越來越脹！跑出 ' + ck.leash + ' px 或打斷她', R[3], 'tier');
      if (!q && p && S0) S0.play('swell', p.x, p.y, ck.charge, me || e[6] === ctx.me ? 1 : 0.8);
    } else if (ph === 4) { if (me) H.toast(ck.name + '：' + (WHY[e[3]] || '中斷了'), '#c9c6d2'); else if (e[6] === ctx.me) H.toast('頭消下去了', G[3]); if (!q && p && S0) S0.play('phmiss', p.x, p.y, undefined, me ? 0.8 : 0.4); }
    return true;
  }
  function onEvent(e, t, ctx) {
    var S0 = Audio(), X = FX(), q = ctx.quiet, id = e[1], me = id === ctx.me, H = ctx.HUD, p, by = e[2] === ctx.me, B = her().thrill, i;
    switch (e[0]) {
      case 'jba':
        if (me && e[3] >= B.need && e[3] - e[4] < B.need) H.toast(B.stackName + '滿 ' + B.need + ' 層了：小心她的 C 和 R', R[3]);
        if (q) return; p = ctx.entOf(id); if (!p) return; petals(p.x, p.y - 10, 2 + e[4], 40, 0.6, { k: 1 }); if (S0 && (me || by)) S0.play('blissadd', p.x, p.y, e[3], 0.7); return;
      case 'jbh': if (q) return; p = ctx.entOf(id); if (p) { for (i = 0; i < 5; i++) bit(p.x + rnd(-8, 8), p.y + rnd(-4, 6), 0, -24, 0.6, { k: -1, c: i & 1 ? '#8fffb0' : P[3], s: 1, wait: i * 0.04 }); } return;
      case 'jbx':
        if (me) H.toast(e[6] > 0 ? B.dazeName + '：混亂 ' + e[6] + ' 秒' : '快感被引爆了', P[2], 'tier');
        if (q) return; petals(e[3], e[4], 16, 150, 0.9, { k: 1 }); X.ring(e[3], e[4], 3, 22, 0.24, P[4]); RS.add('burst', { x: e[3], y: e[4], r: 20, m: 'petal', at: 0.15, t: 1 }); return;
      case 'jrf': if (q || t - (said.rf || 0) < 0.08) return; said.rf = t; X.ring(e[2], e[3], 2, 9, 0.16, G[3]); for (i = 0; i < 3; i++) bit(e[2], e[3], Math.cos(e[4] + Math.PI + rnd(-0.8, 0.8)) * 60, Math.sin(e[4] + Math.PI + rnd(-0.8, 0.8)) * 60, 0.3, { k: -1, c: G[4], s: 1 }); if (S0) S0.play('softbody', e[2], e[3], undefined, me ? 0.6 : 0.35); if (me && t - (said.rfT || -9) > 6) { said.rfT = t; H.toast('柔體：遠程普攻無效', G[3]); } else if (by && t - (said.rfB || -9) > 4) { said.rfB = t; H.toast('遠程普攻對她無效：用技能或近戰', G[3]); } return;
      case 'jpp':
        delete heads[id]; if (me) H.toast(e[5] ? '小腦袋瓜爆炸了' : '撐住了', R[3], 'tier');
        if (q) return; if (e[5] || !e[6]) { petals(e[3], e[4] - 4, low() ? 30 : 64, 260, 1.5, { k: 0, g: 26, drag: 1.5 }); petals(e[3], e[4] - 4, 22, 170, 1.3, { k: 1, g: 20, drag: 1.5 }); X.ring(e[3], e[4], 6, 60, 0.3, R[3]); X.ring(e[3], e[4], 3, 36, 0.24, '#ffffff'); }
        if (S0) S0.play('headpop', e[3], e[4], undefined, 1); X.shake(by || me ? 7 : 3.5, 0.3); RS.add('burst', { x: e[3], y: e[4], r: 44, m: 'petal', at: 0.3, t: 2.2 }); RS.mark('scorch', { x: e[3], y: e[4] + 3, r: 16, m: 'petal', t: 4 }); return;
    }
  }

  // ---------------------------------------------------------------- 倒下：四格逐格播完，花瓣一片一片散掉
  function corpse(g, c, now, ch) {
    if (!ch || !ch.rose) return false; g.globalAlpha = 1;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, k = Math.min(1, a / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p = MD.pick({ fall: a }), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f, X, Y;
    if (a < 5) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((a - 5) / 0.13); if (f > 11) return true; if (c.rsF !== f) { c.rsF = f; bit(c.x + rnd(-12, 12), c.y + rnd(-10, 10), rnd(-16, 16), rnd(-20, -4), rnd(0.9, 1.5), { k: f & 1, g: 10 }); }
    g.drawImage(img('go' + dir + ',' + p + ',' + f, n, n, function (gg) { gg.drawImage(ch.sheet, p * n, dir * n, n, n, 0, 0, n, n); for (Y = 0; Y < n; Y += 2) for (X = 0; X < n; X += 2) { var r = Math.hypot(X - n / 2, Y - n / 2) / 22; if (hash(X, Y) * 0.6 + (1 - r) * 0.5 < (f + 1) / 11) gg.clearRect(X, Y, 2, 2); } }), x, y); return true;
  }

  // ---------------------------------------------------------------- HUD 要的東西
  function hudOf(mm) {
    var b = blissOn(Net().myId), z = mm && mm.rz, isR = isRose(Net().char); if (!b && !z && !isR) return null;
    var l = Net().bl || NONE, i, ready = 0, most = 0, need = her().thrill.need; if (isR) for (i = 0; i < l.length; i++) if (l[i][0] !== Net().myId) { if (l[i][1] >= need) ready++; if (l[i][1] > most) most = l[i][1]; }
    return { on: isR, n: b ? b[1] : 0, left: b ? b[2] : 0, rapt: z ? z[0] : 0, raptAll: z ? z[1] : 0, root: z ? z[2] : 0, glee: z ? z[3] : 0, swell: z ? z[4] : 0, target: z ? z[5] : 0, lock: z ? z[6] : 0, ready: ready, most: most, need: need };
  }
  function reset() { bits.length = 0; shots.length = 0; rapt = 0; raptHalf = 0; heads = {}; said = {}; }

  function guard(name, fn, dflt, draws) { return function (g) { calls[name] = (calls[name] || 0) + 1; if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[快樂玫瑰] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  var api = { KINDS: KINDS, isMine: isMine, isRose: isRose, lift: lift, petalImg: petalImg, headImg: headImg, HEAD_N: HEAD_N, debug: { calls: calls, errors: errSeen, get bits() { return bits.length; }, get shots() { return shots.length; }, get made() { return made; }, get rapt() { return rapt; } } };
  api.pose = guard('pose', pose, -1); api.marked = guard('marked', marked, false); api.under = guard('under', under, undefined, true); api.over = guard('over', over, undefined, true); api.drawTop = guard('drawTop', drawTop, undefined, true); api.drawScreen = guard('drawScreen', drawScreen, undefined, true);
  api.update = guard('update', update); api.ambient = guard('ambient', ambient); api.onHit = guard('onHit', onHit); api.onSwing = guard('onSwing', onSwing); api.onSkill = guard('onSkill', onSkill, true); api.onEvent = guard('onEvent', onEvent); api.corpse = guard('corpse', corpse, false, true); api.hudOf = guard('hudOf', hudOf, null); api.reset = reset; api.now = 0;
  PA.Bloom = api;
})();
