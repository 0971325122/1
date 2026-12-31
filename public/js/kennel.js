/*
 * PIXEL ARENA - 角色「獵犬」的畫面（V0.64）：車身與砲塔、識別燈、發射管、後門、自動砲的火光和拋殼、飛彈、煙霧彈、鎖定與標定的框、中彈的火花、車毀
 *
 * 伺服器的事件、快照格式寫在 server/hound.js 開頭；這裡只管畫面和聲音，判定都在伺服器。角色圖是 public/js/hound.js（PA.Hound）。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Kennel（找「V0.64」）：
 *   render.js   drawPlayer → hidden()（坐在車裡的人不畫）、body()（車身和砲塔，取代一般的角色圖）、over()（任何角色：被標定、下車的掩護）；
 *               liftOf → lift()；畫屍體 → corpse()；render() → drawGround() / drawTop()
 *   game.js     shot 事件 → muzzle() / onShot()；cs 事件 → onSkill()；A 開頭的事件 → onEvent()；updateVis() → ambient()；frameBody() → update()；
 *               resetWorld → reset()；每一幀給 HUD → hudOf()；鏡頭 → zoom()
 *   net.js      快照的 hdc / hdm / hdt 存在 Net 上，自己那輛車的方向用移動預測的（Net.carPred()）
 *
 * 車身和砲塔各有 48 個角度的像素圖（hound.js 轉好的），第一次用到才做成 canvas、存起來。燈、發射管是一個一個點上去的：
 * 生命低的時候燈一閃一閃，倒下之後一盞一盞滅掉。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, MD = PA.Hound;
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  function Net() { return PA.Net; }
  var TAU = Math.PI * 2, NONE = [], KINDS = { smokeshot: 1, ramp: 1, designate: 1 };
  // 顏色：G 識別燈的綠（暗 → 亮）、S 煙（暗 → 亮）、F 火（暗 → 亮）、M 金屬
  var G = ['#1d5a2c', '#2fae4c', '#5cff7a', '#b8ffc6', '#f0fff2'], S = ['#3a3d46', '#5d6170', '#8a8d98', '#b4b7c0', '#e6e8ee'], F = ['#7a2a12', '#d8581c', '#ffa53a', '#ffe08a', '#fffbe6'], M = ['#1a1b20', '#4b4e57', '#8a8f9c', '#d5d9e2'], RED = ['#7a1420', '#e5484d', '#ff9aa0'];
  var errSeen = {}, store = {}, made = 0, bits = [], shots = [], cans = [], rockets = {}, wrecks = {}, MAX = 480, lockSnd = 0, warnSnd = 0, engineAt = 0;

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function adiff(a, b) { var d = a - b; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return d; }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isHound(c) { return !!c && !!c.vehicle; }
  function it() { return C.get('hound'); }
  function play(n, x, y, arg, vol, range) { var a = Audio(); if (a) a.play(n, x, y, arg, vol, range); }
  function guard(name, fn) { return function () { try { return fn.apply(null, arguments); } catch (e) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console) console.error('[Kennel.' + name + ']', e); } } }; }

  // ---------------------------------------------------------------- 存起來的 canvas
  function canvasOf(key, P, tint) {
    var c = store[key]; if (c) return c;
    c = document.createElement('canvas'); c.width = P.w; c.height = P.h; var g = c.getContext('2d'), im = g.createImageData(P.w, P.h), d = im.data, i;
    for (i = 0; i < P.data.length; i += 4) {
      if (!P.data[i + 3]) continue;
      if (tint === 1) { d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255; }                    // 閃白
      else if (tint === 2) { d[i] = 8; d[i + 1] = 8; d[i + 2] = 16; d[i + 3] = 96; }            // 影子
      else { d[i] = P.data[i]; d[i + 1] = P.data[i + 1]; d[i + 2] = P.data[i + 2]; d[i + 3] = 255; }
    }
    g.putImageData(im, 0, 0); made++; return (store[key] = c);
  }
  function hullCv(look, a, door, tread, wreck, tint) { var k = 'h' + a + ':' + door + ':' + tread + ':' + (wreck ? 1 : 0) + ':' + (tint || 0) + (look.coat || ''); return store[k] || canvasOf(k, MD.hull(look, a, door, tread, wreck), tint); }
  function turretCv(look, a, wreck, tint) { var k = 't' + a + ':' + (wreck ? 1 : 0) + ':' + (tint || 0) + (look.coat || ''); return store[k] || canvasOf(k, MD.turret(look, a, wreck), tint); }
  function img(key, w, h, draw) { var s = store[key], c; if (s) return s; c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); made++; return (store[key] = c); }
  function rows(g, list, pal, ox, oy) { var x, y, c; for (y = 0; y < list.length; y++) for (x = 0; x < list[y].length; x++) { c = list[y][x]; if (c !== '.') { g.fillStyle = pal[c]; g.fillRect((ox || 0) + x, (oy || 0) + y, 1, 1); } } }

  // ---------------------------------------------------------------- 這輛車現在的樣子
  function rowOf(id) { var l = Net().hdc || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  // 車頭方向：自己的用移動預測的，別人的朝伺服器給的方向補過去（一幀轉不超過該轉的量，才不會一格一格跳）
  function headingOf(e, v, now) {
    var N = Net(), r = rowOf(e.id), want = r ? r[1] : (v.knH === undefined ? e.aim : v.knH), p;
    if (e.me && N.carPred && (p = N.carPred())) { v.knH = p.ch; v.knT = now; return p.ch; }
    if (v.knH === undefined || now - (v.knT || 0) > 0.4) v.knH = want;
    else v.knH += adiff(want, v.knH) * Math.min(1, (now - v.knT) * 18);
    v.knT = now; return v.knH;
  }
  function tagOf(id) { var l = Net().hdt || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }
  function hidden(e) { return e.act === ACT.ABOARD; }
  function lift() { return MD ? MD.LIFT : 12; }
  function zoom(c, w) { return c && c.vehicle ? c.vehicle.sight * ((w && w.sight) || 1) : 1; }      // w = 手上的武器：拿著它的砲、飛彈再遠一點（V0.64.2；和 server/sight.js 同一個倍率）
  // 砲口在哪裡（世界座標）
  function muzzleAt(x, y, ch, aim, len) { var pv = MD.at(ch, MD.PIVOT[0], MD.PIVOT[1]); return { x: x + pv[0] + Math.cos(aim) * len, y: y + pv[1] + Math.sin(aim) * len }; }
  function vOf(ctx, id) { return ctx && ctx.V ? ctx.V(id) : null; }
  function chOf(id) { var G0 = PA.Game, v = G0 && G0.vis ? G0.vis(id) : null, r = rowOf(id); return v && v.knH !== undefined ? v.knH : (r ? r[1] : 0); }

  /*
   * 車身和砲塔（取代一般的角色圖）。x, y = 畫面上的位置（受擊的頓挫已經加進去了）；white = 這一幀整輛閃白
   */
  function body(g, e, v, now, x, y, ch, white) {
    if (!MD) return;
    var c = C.at(e.ch), look = c.look, r = rowOf(e.id), H = headingOf(e, v, now), ai = MD.angIndex(H), ti = MD.angIndex(e.aim), spd = r ? r[2] : 0, open = r ? r[3] : 0, smk = r ? r[4] : 6, fl = r ? r[5] : 0, riders = r ? r[6] : 0, i, o, col;
    var door = open <= 0.02 ? 0 : (open < 0.4 ? 1 : (open < 0.85 ? 2 : 3)), hpK = e.hp / Math.max(1, c.stats.hp);
    // 履帶：照走過的距離換格（倒車就往回跑）
    v.knTr = (v.knTr || 0) + spd * Math.min(0.1, now - (v.knTt || now)); v.knTt = now;
    var tread = door ? 0 : ((Math.floor(v.knTr / 2) % 3) + 3) % 3;
    // 引擎的震動：停著的時候車身每隔幾幀抖一個像素
    var jig = !spd && !(fl & 4) && Math.floor(now * 14) % 5 === 0 ? 1 : 0, bx = x, by = y + jig * 0;
    // 影子
    var sh = hullCv(look, ai, door, 0, false, 2); g.drawImage(sh, bx - sh.width / 2 + 2, by - sh.height / 2 + 3);
    var hc = hullCv(look, ai, door, tread, false, white ? 1 : 0); g.drawImage(hc, bx - hc.width / 2, by - hc.height / 2);
    // 發射管：還有彈的是亮的管口，射掉的是黑的洞。左右各三管，各自從前面那一管開始射；先射左邊
    var shotN = 6 - Math.max(0, Math.min(6, smk)), emptyL = Math.ceil(shotN / 2), emptyR = Math.floor(shotN / 2);
    for (i = 0; i < 6; i++) { o = MD.at(H, MD.TUBES[i][0], MD.TUBES[i][1]); g.fillStyle = (i < 3 ? i < emptyL : i - 3 < emptyR) ? M[0] : M[3]; g.fillRect(Math.round(bx + o[0]), Math.round(by + o[1]), 1, 1); }
    // 後艙有人：車尾頂上亮一個、兩個小燈
    for (i = 0; i < riders; i++) { o = MD.at(H, -18, i ? 4 : -4); g.fillStyle = G[4]; g.fillRect(Math.round(bx + o[0]), Math.round(by + o[1]), 2, 2); g.fillStyle = G[2]; g.fillRect(Math.round(bx + o[0]), Math.round(by + o[1]), 1, 1); }
    // 砲塔：開火的後座（往後縮兩格再回來）
    var rc = now - (v.knShot || -9), back = rc >= 0 && rc < 0.09 ? (rc < 0.03 ? 2 : 1) : 0, pv = MD.at(H, MD.PIVOT[0], MD.PIVOT[1]);
    var tx = bx + pv[0] - Math.cos(e.aim) * back, ty = by + pv[1] - Math.sin(e.aim) * back, tc = turretCv(look, ti, false, white ? 1 : 0);
    g.drawImage(tc, Math.round(tx - tc.width / 2), Math.round(ty - tc.height / 2));
    // 過熱：砲管發紅
    if (fl & 2) { for (i = 14; i < MD.MUZZLE; i += 2) { g.fillStyle = (i + Math.floor(now * 20)) % 4 < 2 ? F[1] : F[2]; g.fillRect(Math.round(tx + Math.cos(e.aim) * i), Math.round(ty + Math.sin(e.aim) * i), 1, 1); } }
    else if (fl & 8) { g.fillStyle = F[2]; o = MD.MUZZLE - 2; g.fillRect(Math.round(tx + Math.cos(e.aim) * o), Math.round(ty + Math.sin(e.aim) * o), 1, 1); }
    // 識別燈：全速時偏白；生命低（四成以下）一閃一閃
    if (!white) {
      var blink = hpK <= 0.4 && Math.floor(now * (hpK <= 0.2 ? 9 : 5)) % 2 === 0;
      for (i = 0; i < MD.LIGHTS.length; i++) {
        var L = MD.LIGHTS[i]; o = L.turret ? MD.at(e.aim, L.f, L.r) : MD.at(H, L.f, L.r);
        var lx = Math.round((L.turret ? tx : bx) + o[0]), ly = Math.round((L.turret ? ty : by) + o[1]);
        col = blink ? G[0] : ((fl & 1) ? G[4] : G[2]); g.fillStyle = col; g.fillRect(lx, ly, 1, 1);
        if (!blink && (i + Math.floor(now * 3)) % 7 === 0) { g.fillStyle = G[3]; g.fillRect(lx, ly, 1, 1); }
      }
    }
    // 自動維修：車身上一下一下的綠色十字
    if (fl & 4) { var ft = Math.floor(now * 6); for (i = 0; i < 3; i++) { o = MD.at(H, ((ft * 7 + i * 13) % 36) - 18, ((ft * 5 + i * 11) % 14) - 7); g.fillStyle = G[i % 2 ? 3 : 2]; g.fillRect(Math.round(bx + o[0]) - 1, Math.round(by + o[1]), 3, 1); g.fillRect(Math.round(bx + o[0]), Math.round(by + o[1]) - 1, 1, 3); } }
    v.knX = bx; v.knY = by; v.knOpen = open; v.knFl = fl;
  }

  // 任何角色頭上、腳邊的東西：被標定的框、下車之後的掩護
  function marked(e, ch) { return !!(ch && ch.hound) || !!tagOf(e.id) || !!(e.knEsc); }
  function over(g, e, v, now, x, y, ch, p, dir, liftH) {
    var t = tagOf(e.id), i, r, f;
    if (t) {
      // 被標定：四個角往裡面一收一放的綠框，頭上一個往下指的箭頭
      r = (ch && ch.hound ? 22 : 11) + (Math.floor(now * 6) % 2); f = t[1] < 1.5 && Math.floor(now * 10) % 2;
      if (!f) {
        g.fillStyle = G[2];
        for (i = 0; i < 4; i++) { var sx = i & 1 ? 1 : -1, sy = i & 2 ? 1 : -1, cx = Math.round(x + sx * r), cy = Math.round(y + sy * r); g.fillRect(sx > 0 ? cx - 3 : cx, cy, 4, 1); g.fillRect(cx, sy > 0 ? cy - 3 : cy, 1, 4); }
        g.fillStyle = G[3]; var ay = Math.round(y - (liftH || 8) - 12 - (Math.floor(now * 5) % 2)); g.fillRect(Math.round(x) - 2, ay, 5, 1); g.fillRect(Math.round(x) - 1, ay + 1, 3, 1); g.fillRect(Math.round(x), ay + 2, 1, 1);
      }
    }
    if (v.knEscT !== undefined && now < v.knEscT) {
      // 下車的掩護：身邊一圈轉動的六角點
      for (i = 0; i < 6; i++) { f = now * 3 + i * TAU / 6; g.fillStyle = i % 2 ? G[2] : M[3]; g.fillRect(Math.round(x + Math.cos(f) * 9), Math.round(y - 2 + Math.sin(f) * 6), 1, 1); }
    }
  }

  // ---------------------------------------------------------------- 飄的小東西、一次性的圖
  // o = { c 顏色的清單（照壽命從頭走到尾）, s 多大, g 往下掉, drag, grow 越來越大 }
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, c: S, s: 1, g: 0, drag: 2.5, grow: 0 }, i; for (i in o) b[i] = o[i]; bits.push(b); }
  function puff(x, y, n, sp, dur, o, dir, spread) { if (low()) n = Math.ceil(n * 0.55); for (var i = 0; i < n; i++) { var a = dir === undefined ? rnd(0, TAU) : dir + rnd(-spread, spread), s = sp * rnd(0.3, 1); bit(x + rnd(-1, 1), y + rnd(-1, 1), Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.6, 1.2), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 70) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  var SMOKE = { c: [S[4], S[3], S[2], S[1]], s: 2, drag: 3, grow: 2 }, DARK = { c: ['#4a4a52', '#35353c', '#232328', '#17171b'], s: 2, drag: 1.6, grow: 3, g: -22 }, SPARK = { c: [F[4], F[3], F[2], F[1]], s: 1, drag: 4, g: 60 }, GREEN = { c: [G[4], G[3], G[2], G[1]], s: 1, drag: 3 };

  // 砲口火光：三格（最亮的十字 → 橘色的一團 → 一點煙）
  var FLASH = [['...w...', '..wyw..', '.wyyyw.', 'wyyoyyw', '.wyyyw.', '..wyw..', '...w...'], ['.......', '..o.o..', '.oyyyo.', '..yoy..', '.oyyyo.', '..o.o..', '.......'], ['.......', '.......', '..s.s..', '...s...', '..s.s..', '.......', '.......']];
  function flashImg(f) { return img('fl' + f, 7, 7, function (g) { rows(g, FLASH[f], { w: F[4], y: F[3], o: F[2], s: S[3] }); }); }
  // 爆炸：五格，一格一張（火球越來越大、中間變空、最後只剩煙圈）
  function boomImg(f, big) {
    var R0 = big === 2 ? 11 : (big ? 22 : 14), n = R0 * 2 + 3;      // 2 = 飛彈發射的後噴（V0.64.2）
    return img('bm' + f + (big === 2 ? 's' : (big ? 'b' : '')), n, n, function (g) {
      var c = (n - 1) / 2, x, y, d, a, rr = R0 * [0.35, 0.7, 0.95, 1, 1][f], hole = R0 * [0, 0, 0.35, 0.7, 0.9][f], col;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        a = Math.atan2(y - c, x - c); d = Math.hypot(x - c, y - c) + Math.sin(a * 5 + f * 1.7) * (1 + f * 0.6);
        if (d > rr || d < hole) continue;
        var k = (d - hole) / Math.max(1, rr - hole);
        col = f < 2 ? (k < 0.4 ? F[4] : (k < 0.75 ? F[3] : F[2])) : (f < 4 ? (k < 0.3 ? F[2] : (k < 0.7 ? F[1] : S[1])) : (k < 0.5 ? S[1] : S[0]));
        if (f >= 3 && ((x * 7 + y * 13 + f) % (f === 3 ? 3 : 2)) === 0) continue;                 // 後面兩格散成一點一點
        g.fillStyle = col; g.fillRect(x, y, 1, 1);
      }
    });
  }
  function hash(x, y, s) { var h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return h - Math.floor(h); }
  /*
   * 飛彈的爆炸（V0.64.2 加大）：八格，一格一張，兩種樣子輪流。火球翻滾著往外長（0 ~ 2）→ 中間燒空、外緣變暗（3 ~ 4）→ 剩一圈黑煙、一塊一塊散掉（5 ~ 7）
   */
  var BLAST_N = 8, BLAST_R = 54, SHELL_R = 32, HEAT = [F[4], F[4], F[3], F[2], F[1], F[0], '#35353c', '#232328'];
  // R = 多大：飛彈 BLAST_R、自動砲的砲彈 SHELL_R（V0.64.4）
  function blastImg(f, v, R) {
    var n = R * 2 + 5;
    return img('bl' + f + v + ':' + R, n, n, function (g) {
      var c = (n - 1) / 2, rr = R * [0.34, 0.66, 0.9, 1, 1, 0.98, 0.95, 0.9][f], hole = R * [0, 0, 0, 0.14, 0.38, 0.56, 0.68, 0.76][f], cool = [-0.3, -0.12, 0.02, 0.2, 0.38, 0.58, 0.72, 0.8][f], x, y;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
        var dx = x - c, dy = y - c, d = Math.sqrt(dx * dx + dy * dy), a = Math.atan2(dy, dx), lob = Math.sin(a * 3 + v * 2.1 + f * 0.35) * 0.045 + Math.sin(a * 7 + v * 1.7 - f * 0.4) * 0.05 + Math.sin(a * 13 - v * 1.3 + f * 0.6) * 0.04, R1 = rr * (0.88 + lob), H1 = hole * (1 + lob * 2);
        if (d > R1 || d < H1) continue;
        var h = hash(x >> 1, y >> 1, f + v * 9); if (f >= 5 && h < (f - 4) * 0.24) continue;
        var k = (d - H1) / Math.max(1, R1 - H1), t = k * 0.75 + cool + (h - 0.5) * 0.3;
        g.fillStyle = HEAT[Math.max(0, Math.min(HEAT.length - 1, Math.floor(t * HEAT.length)))]; g.fillRect(x, y, 1, 1);
      }
    });
  }
  // 飛彈（朝右，約 18×9；V0.64.2 加大）：白色的彈體、紅色的彈頭和一圈紅線、四片尾翼，外面一圈黑邊
  function rocketAt(f, r) {
    var a = Math.abs(r);
    if (f > 5 && f <= 9 && a <= (9.6 - f) * 0.55) return r < 0 ? RED[2] : RED[1];
    if (f >= -7 && f <= 5 && a <= 1.7) return f > 2 && f < 3.6 ? RED[1] : (r > 0.6 ? M[2] : M[3]);
    if (f >= -8 && f < -3 && a <= 1.6 + (-3 - f) * 0.62) return r < 0 ? M[2] : M[1];
    return null;
  }
  function rocketImg(a) {
    return img('rk' + a, 25, 25, function (g) {
      var ang = a * TAU / 32, c = Math.cos(ang), s = Math.sin(ang), x, y, at = function (px, py) { var dx = px - 12, dy = py - 12; return rocketAt(dx * c + dy * s, -dx * s + dy * c); };
      for (y = 0; y < 25; y++) for (x = 0; x < 25; x++) { var k = at(x, y) || (at(x - 1, y) || at(x + 1, y) || at(x, y - 1) || at(x, y + 1) ? M[0] : null); if (k) { g.fillStyle = k; g.fillRect(x, y, 1, 1); } }
    });
  }
  // 尾焰：三格長短不一樣，從白到暗紅
  var JET = [9, 13, 11];
  function jet(g, r, now) {
    var f = Math.floor(now * 24) % 3, L = JET[f], i, c = Math.cos(r.a), s = Math.sin(r.a), w;
    for (i = 0; i < L; i += 2) { w = i < 4 ? 4 : (i < L - 3 ? 3 : 2); g.fillStyle = F[Math.max(1, 4 - Math.floor(i / L * 4))]; g.fillRect(Math.round(r.x - c * (9 + i) - w / 2 + ((i + f) % 3 - 1) * s * 0.8), Math.round(r.y - s * (9 + i) - w / 2 + ((i + f) % 3 - 1) * c * 0.8), w, w); }
  }
  // 煙霧彈的罐子：兩格（翻面）
  function canImg(f) { return img('cn' + f, 5, 5, function (g) { rows(g, f ? ['.ooo.', 'oGGgo', 'ogeGo', 'oGggo', '.ooo.'] : ['.ooo.', 'ogGGo', 'oGego', 'oggGo', '.ooo.'], { o: M[0], G: M[3], g: M[2], e: G[2] }); }); }
  // 拋出來的彈殼
  function casing(x, y, ang) { var a = ang + Math.PI / 2 + rnd(-0.4, 0.4), sp = rnd(40, 70); bit(x, y, Math.cos(a) * sp, Math.sin(a) * sp, rnd(0.3, 0.5), { c: ['#ffe08a', '#d8a83a', '#8a6a22'], s: 1, drag: 3, g: 0 }); }

  // ---------------------------------------------------------------- 事件
  // game.js 的 shot：子彈看起來從砲口出去（vb = 那一顆子彈的畫面資料）
  function muzzle(vb, id, x, y, ang) { var m = muzzleAt(x, y, chOf(id), ang, MD.MUZZLE - 2); vb.hx = m.x - x; vb.hy = m.y - y; }
  // 自動砲開火：砲口火光、拋殼、後座，砲聲隨射速變密（越快音調越高一點）
  function onShot(id, wi, x, y, ang, t, ctx) {
    var v = vOf(ctx, id), w = WP[wi], m, gap, r;
    if (!v || !w) return;
    gap = t - (v.knShot || -9); v.knShot = t;
    if (ctx.quiet) return;
    m = muzzleAt(x, y, chOf(id), ang, MD.MUZZLE);
    shot('flash', m.x, m.y, 0.09, { a: ang });
    r = MD.at(ang, 4, 5); casing(x + r[0], y + r[1], ang);
    if (!low()) puff(m.x, m.y, 2, 26, 0.3, SMOKE, ang, 0.5);
    play('acshot', x, y, gap < 0.18 ? 1 : 0, id === ctx.me ? 0.9 : 0.6);
    if (id === ctx.me && FX()) FX().shake(gap < 0.18 ? 0.7 : 1, 0.05);
  }
  // cs 事件：三種技能
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], p = ctx.posOf(id), v = vOf(ctx, id), H, o, i;
    if (ck.kind === 'smokeshot') {
      if (ph !== 1 || ctx.quiet || !p) return true;
      H = chOf(id); i = (6 - e[3] - 1); o = MD.at(H, MD.TUBES[e[9] ? 3 : 0][0], MD.TUBES[e[9] ? 3 : 0][1]);
      cans.push({ x0: p.x + o[0], y0: p.y + o[1], x1: e[6], y1: e[7], t: 0, dur: Math.max(0.1, e[8]) });
      puff(p.x + o[0], p.y + o[1], 5, 34, 0.35, SMOKE, H + (e[9] ? 1 : -1) * 1.2, 0.6);
      play('smklaunch', p.x, p.y, undefined, id === ctx.me ? 0.9 : 0.6);
      if (id === ctx.me && e[10] > 0 && ctx.HUD) ctx.HUD.toast('煙霧彈用完了：' + Math.round(e[10]) + ' 秒後補滿', G[2]);
      return true;
    }
    if (ck.kind === 'designate') {
      if (ctx.quiet) return true;
      if (ph === 0) { if (id === ctx.me && ctx.HUD) ctx.HUD.toast('準心要指著敵人', '#b9c0cc'); return true; }
      var q = ctx.posOf(e[3]);
      if (p && q) shot('beam', p.x, p.y, 0.22, { x1: q.x, y1: q.y });
      if (q) { shot('tagring', q.x, q.y, 0.4, { r: 30 }); play('tagged', q.x, q.y, undefined, id === ctx.me ? 1 : 0.7); }
      return true;
    }
    // ramp
    if (ctx.quiet) return true;
    if (ph === 5) { if (p) play('repair', p.x, p.y, undefined, id === ctx.me ? 0.8 : 0.5); if (id === ctx.me && ctx.HUD) ctx.HUD.toast('自動維修：受到傷害就會中斷', G[2]); }
    else if (ph === 4) { if (id === ctx.me && ctx.HUD) ctx.HUD.toast('維修中斷', '#e5484d'); }
    else if (ph === 2 && e[3] > 0 && ck.repairHeal && Net().me && Net().me.car && Net().me.car[15]) { if (p) puff(p.x, p.y, 8, 30, 0.5, GREEN); }
    else if (ph === 0) { if (id === ctx.me && ctx.HUD) ctx.HUD.toast('沒有損傷，不用維修', '#b9c0cc'); }
    return true;
  }
  function onEvent(e, t, ctx) {
    var id = e[1], p = ctx.posOf ? ctx.posOf(id) : null, v, q, H, o, i, me = ctx.me, quiet = ctx.quiet;
    switch (e[0]) {
      case 'Abo':
        if (quiet || !p) break;
        if (e[2]) { H = chOf(id); o = MD.at(H, -MD.REAR, 0); puff(p.x + o[0], p.y + o[1], 10, 60, 0.5, DARK, H + Math.PI, 0.5); play('carboost', p.x, p.y, undefined, id === me ? 0.9 : 0.6); }
        break;
      case 'Aoh':
        if (quiet || !p) break;
        v = vOf(ctx, id); q = ctx.entOf ? ctx.entOf(id) : null; o = muzzleAt(p.x, p.y, chOf(id), q ? q.aim : 0, MD.MUZZLE);
        puff(o.x, o.y, 12, 30, 0.9, { c: [S[4], S[3], S[2]], s: 2, drag: 2, g: -26, grow: 2 });
        play('acheat', p.x, p.y, undefined, id === me ? 1 : 0.6);
        if (id === me && ctx.HUD) ctx.HUD.toast('自動砲過熱', F[2]);
        break;
      case 'Adr':
        if (quiet || !p) break;
        if (e[2] === 1 || e[2] === 3) play(e[2] === 1 ? 'rampopen' : 'rampclose', p.x, p.y, undefined, id === me ? 0.9 : 0.6);
        else if (e[2] === 2) { H = chOf(id); o = MD.at(H, -MD.REAR - 8, 0); puff(p.x + o[0], p.y + o[1], 4, 18, 0.4, { c: [S[3], S[2], S[1]], s: 1, drag: 3 }); play('rampdown', p.x, p.y, undefined, id === me ? 0.8 : 0.5); }
        break;
      case 'Ain':
        if (quiet) break; q = ctx.posOf(e[2]);
        if (q) { play('board', q.x, q.y, undefined, id === me || e[2] === me ? 0.9 : 0.6); H = chOf(e[2]); o = MD.at(H, -MD.REAR, 0); puff(q.x + o[0], q.y + o[1], 4, 20, 0.35, GREEN); }
        if (id === me && ctx.HUD) ctx.HUD.toast('已上車：門開著時按方向鍵下車，隨時可以按 F', G[2]);
        break;
      case 'Aot':
        v = vOf(ctx, id); if (v && e[6]) v.knEscT = t + it().skills[1].hasteTime;
        if (quiet) break;
        if (e[5] === 2) { puff(e[3], e[4], 8, 60, 0.5, SPARK); play('unboard', e[3], e[4], undefined, 0.8); }
        else { play('unboard', e[3], e[4], undefined, id === me ? 0.9 : 0.6); if (e[6]) puff(e[3], e[4], 8, 34, 0.5, GREEN); }
        if (id === me && ctx.HUD && e[6]) ctx.HUD.toast('下車掩護：護甲 +' + it().skills[1].armor + '、移速 +' + Math.round(it().skills[1].haste * 100) + '%', G[2]);
        break;
      case 'Alk':
        if (quiet) break;
        if (id === me) { if (e[3] === 2) play('msllocked', undefined, undefined, undefined, 0.8); else if (e[3] === 1) play('msllock', undefined, undefined, undefined, 0.6); }
        else if (e[2] === me && e[3] === 2) { play('mslwarn', undefined, undefined, undefined, 0.9); if (ctx.HUD) ctx.HUD.toast('被飛彈鎖定了：躲到牆後面，或離它 80 px 以內', RED[1]); }
        break;
      case 'Aml':
        if (quiet) break;
        H = chOf(id); q = ctx.entOf ? ctx.entOf(id) : null; o = MD.at(e[5], MD.POD[0], MD.POD[1]); i = MD.at(H, MD.PIVOT[0], MD.PIVOT[1]);
        rockets[e[2]] = { x: e[3] + i[0] + o[0], y: e[4] + i[1] + o[1], a: e[5], tx: e[3], ty: e[4], ta: e[5], q: e[6], seen: t, smoke: 0, born: t };
        // 發射的後噴（V0.64.2 加大）：一大團白煙、一把火星往後噴
        puff(e[3] + i[0] + o[0], e[4] + i[1] + o[1], 18, 95, 0.75, { c: [S[4], S[3], S[2], S[1]], s: 3, drag: 3, grow: 4 }, e[5] + Math.PI, 0.7);
        puff(e[3] + i[0] + o[0], e[4] + i[1] + o[1], 12, 150, 0.35, SPARK, e[5] + Math.PI, 0.5); shot('boom', e[3] + i[0] + o[0], e[4] + i[1] + o[1], 0.2, { big: 2 });
        play('mslfire', e[3], e[4], undefined, id === me ? 1 : 0.7);
        if (id === me && FX()) FX().shake(2.6, 0.16);
        if (e[6] === me) play('mslwarn', undefined, undefined, undefined, 1);
        break;
      case 'Amx':
        delete rockets[e[2]];
        if (quiet) break;
        // 爆炸（V0.64.2 加大）：大火球、推到爆炸半徑的衝擊波、四散的火星與碎片、往上冒的黑煙，地上留一塊焦黑
        shot('blast', e[3], e[4], 0.64, { v: e[2] & 1, r: BLAST_R }); shot('wave', e[3], e[4], 0.3, { r: WP[PA.weaponConfig.missileW].missile.blast });
        puff(e[3], e[4], 26, 190, 0.75, { c: [F[4], F[3], F[2], F[1]], s: 2, drag: 3.2, g: 70 }); puff(e[3], e[4], 14, 130, 0.9, { c: [M[2], M[1], M[0]], s: 2, drag: 2.4, g: 90 }); puff(e[3], e[4], 16, 55, 1.6, { c: ['#4a4a52', '#35353c', '#232328', '#17171b'], s: 4, drag: 1.6, grow: 5, g: -26 });
        if (PA.Residue) { PA.Residue.add('pool', { x: e[3], y: e[4] + 2, r: 32, m: 'soot', at: 0.45, t: 2.2 }); PA.Residue.mark('scorch', { x: e[3], y: e[4] + 2, r: 22, m: 'ember', t: 7 }); }
        if (FX()) { var d = Audio() ? Audio().earDist(e[3], e[4]) : 999; if (d < 340) FX().shake(5.5 * (1 - d / 340) + 0.6, 0.32); }
        play('mslboom', e[3], e[4], undefined, 1, 900);
        break;
      case 'Asb':                                          // 自動砲的砲彈炸開（V0.64.2）
        if (quiet) break;
        shot('blast', e[2], e[3], 0.36, { v: (e[2] + e[3]) & 1, r: SHELL_R }); shot('wave', e[2], e[3], 0.2, { r: WP[PA.weaponConfig.index.autocannon].shell.blast }); puff(e[2], e[3], 8, 110, 0.4, SPARK); puff(e[2], e[3], 3, 26, 0.6, DARK);
        play('acboom', e[2], e[3], undefined, id === me ? 0.5 : 0.4);
        break;
      case 'Asm':
        if (quiet) break;
        puff(e[2], e[3], 16, 60, 0.7, { c: [S[4], S[3], S[2]], s: 3, drag: 3, grow: 3 });
        play('smkpop', e[2], e[3], undefined, 0.8);
        break;
      case 'Atg':
        if (!quiet && e[1] === me) { play('mslwarn', undefined, undefined, undefined, 0.6); if (ctx.HUD) ctx.HUD.toast('你被標定了：' + Math.round(e[3]) + ' 秒內躲進煙裡也看得到你', RED[1]); }
        break;
      case 'Aar':
        v = vOf(ctx, id); if (quiet) break;
        // 正面擋下來：一大把火花、厚重的金屬聲；側面和車尾：幾顆火花、比較薄的聲音
        if (e[5]) { puff(e[2], e[3], 9, 110, 0.35, SPARK, e[4] + Math.PI, 0.9); shot('clang', e[2], e[3], 0.12, {}); play('armorfront', e[2], e[3], undefined, id === me ? 1 : 0.8); }
        else { puff(e[2], e[3], 4, 80, 0.3, SPARK, e[4] + Math.PI, 1.2); puff(e[2], e[3], 2, 24, 0.5, DARK); play('armorside', e[2], e[3], undefined, id === me ? 1 : 0.8); }
        break;
      case 'Abp':
        if (quiet) break;
        puff(e[2], e[3], 6, 40, 0.4, { c: [S[3], S[2], S[1]], s: 2, drag: 3 }); play('carbump', e[2], e[3], undefined, Math.min(1, e[4] / 120) * (id === me ? 1 : 0.6));
        if (id === me && FX()) FX().shake(Math.min(3, e[4] / 50), 0.12);
        break;
      case 'Awk':
        q = ctx.entOf ? ctx.entOf(id) : null;
        wrecks[id] = { x: e[2], y: e[3], ch: e[4], aim: q ? q.aim : e[4], t: t };
        if (quiet) break;
        shot('boom', e[2], e[3], 0.5, { big: true });
        puff(e[2], e[3], 18, 120, 0.7, SPARK); puff(e[2], e[3], 14, 40, 1.4, DARK);
        if (FX()) FX().shake(3, 0.25);
        play('carwreck', e[2], e[3], undefined, 1, 900);
        break;
      case 'Asy':
        if (!quiet && ctx.HUD && ctx.HUD.feed) ctx.HUD.feed([(ctx.nameOf ? ctx.nameOf(id) : 'A-01') + '\u3000', '「A-01 停止。請繼續前進。」'], null, [null, G[2]]);      // 倒下的人不能用線路說話：放在訊息欄，同隊和附近的人看得到
        break;
    }
  }

  // ---------------------------------------------------------------- 每一幀
  // 每個看得到的角色跑一次：排氣、履帶揚起的土、生命低時冒的黑煙、全速的火
  function ambient(e, v, t, cdef) {
    if (!isHound(cdef) || !e.alive || hidden(e)) return;
    var r = rowOf(e.id), H = v.knH === undefined ? (r ? r[1] : e.aim) : v.knH, spd = r ? Math.abs(r[2]) : 0, fl = r ? r[5] : 0, hpK = e.hp / Math.max(1, cdef.stats.hp), o;
    if (t - (v.knAmb || 0) < (low() ? 0.14 : 0.07)) return; v.knAmb = t;
    o = MD.at(H, -MD.REAR + 2, 7);
    if (fl & 1) { bit(e.x + o[0], e.y + o[1], -Math.cos(H) * 40, -Math.sin(H) * 40, 0.3, { c: [F[3], F[2], F[1], S[1]], s: 2, drag: 2 }); o = MD.at(H, -MD.REAR + 2, -7); bit(e.x + o[0], e.y + o[1], -Math.cos(H) * 40, -Math.sin(H) * 40, 0.3, { c: [F[3], F[2], F[1], S[1]], s: 2, drag: 2 }); }
    else if (spd > 25 || Math.random() < 0.25) bit(e.x + o[0], e.y + o[1], -Math.cos(H) * 14 + rnd(-6, 6), -Math.sin(H) * 14 + rnd(-6, 6), rnd(0.4, 0.8), { c: [S[2], S[1], S[0]], s: 1, drag: 2, g: -8, grow: 1 });
    if (spd > 70 && !low()) { o = MD.at(H, -MD.REAR, Math.random() < 0.5 ? -11 : 11); bit(e.x + o[0], e.y + o[1], rnd(-10, 10), rnd(-10, 10), 0.4, { c: ['#6a6156', '#4e473f'], s: 1, drag: 3 }); }
    if (hpK <= 0.4) { o = MD.at(H, rnd(-6, 12), rnd(-5, 5)); bit(e.x + o[0], e.y + o[1], rnd(-6, 6), rnd(-6, 2), rnd(0.7, 1.2), DARK); if (hpK <= 0.2 && Math.random() < 0.4) bit(e.x + o[0], e.y + o[1], rnd(-20, 20), rnd(-30, -5), 0.3, SPARK); }
  }
  function update(dt, t, ents) {
    var i, b, k, r, N = Net(), list = N.hdm || NONE, live = {}, m;
    for (i = bits.length - 1; i >= 0; i--) { b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; } k = Math.exp(-b.drag * dt); b.vx *= k; b.vy = b.vy * k + b.g * dt; b.x += b.vx * dt; b.y += b.vy * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    for (i = cans.length - 1; i >= 0; i--) { cans[i].t += dt; if (cans[i].t >= cans[i].dur) cans.splice(i, 1); }
    // 飛彈：照快照的位置補過去，一路拖白煙
    for (i = 0; i < list.length; i++) {
      m = list[i]; live[m[0]] = 1; r = rockets[m[0]] || (rockets[m[0]] = { x: m[1], y: m[2], a: m[3], smoke: 0, born: t });
      r.tx = m[1]; r.ty = m[2]; r.ta = m[3]; r.q = m[4]; r.seen = t;
    }
    for (k in rockets) {
      r = rockets[k]; if (!live[k] && t - r.seen > 0.25) { delete rockets[k]; continue; }
      var f = Math.min(1, dt * 22); r.x += (r.tx - r.x) * f; r.y += (r.ty - r.y) * f; r.a += adiff(r.ta, r.a) * f;
      // 白煙（V0.64.2 加粗）：照走過的距離放（每 4 px 一團），飛得再快也是連著的一條
      var lx = r.lx === undefined ? r.x : r.lx, ly = r.ly === undefined ? r.y : r.ly, gone = Math.hypot(r.x - lx, r.y - ly), stepN = low() ? 8 : 4, j;
      for (j = stepN; j <= gone; j += stepN) { var bx0 = lx + (r.x - lx) * j / gone - Math.cos(r.a) * 14, by0 = ly + (r.y - ly) * j / gone - Math.sin(r.a) * 14; bit(bx0, by0, rnd(-9, 9), rnd(-9, 9), rnd(0.7, 1.2), { c: [S[4], S[4], S[3], S[2], S[1]], s: 3, drag: 2, grow: 4 }); if (!low() && j % 8 === 0) bit(bx0, by0, rnd(-30, 30), rnd(-30, 30), 0.3, SPARK); }
      if (gone >= stepN || r.lx === undefined) { r.lx = r.x; r.ly = r.y; }
    }
    for (k in wrecks) if (t - wrecks[k].t > 12) delete wrecks[k];
    // 鎖定的聲音：正在鎖的時候一聲一聲、越來越密
    var mc = N.me && N.me.car;
    if (mc && mc[10] && mc[11] < 1 && t - lockSnd > 0.16 - mc[11] * 0.08) { lockSnd = t; play('msllock', undefined, undefined, undefined, 0.35); }
    var lk = N.me && N.me.lkd; if (lk && (lk[0] === 2 || lk[1] > 0) && t - warnSnd > (lk[1] > 0 ? 0.22 : 0.5)) { warnSnd = t; play('mslwarn', undefined, undefined, undefined, 0.5); }
    // 自己這輛車的引擎聲：越快越密
    if (mc && N.mine && (N.mine[6] & PA.CFG.FL.ALIVE)) { var sp = Math.hypot(mc[1], mc[2]), gap = 0.42 - Math.min(0.3, sp / 480); if (t - engineAt > gap) { engineAt = t; play('carengine', undefined, undefined, Math.min(1, sp / 140), 0.5); } }
  }
  function drawBits(g) {
    var i, b, k, c, s;
    for (i = 0; i < bits.length; i++) { b = bits[i]; k = b.t / b.dur; c = b.c[Math.min(b.c.length - 1, Math.floor(k * b.c.length))]; s = b.s + Math.floor(k * b.grow); g.fillStyle = c; g.fillRect(Math.round(b.x - s / 2), Math.round(b.y - s / 2), s, s); }
  }
  // 地面：煙霧彈在地上的影子、車尾門口的提示（門開著的時候，隊友看得到要從哪裡走進去）
  function drawGround(g, cam, now, ents) {
    var i, c, e, v, k, x, y, G0 = PA.Game;
    for (i = 0; i < cans.length; i++) { c = cans[i]; k = c.t / c.dur; x = c.x0 + (c.x1 - c.x0) * k; y = c.y0 + (c.y1 - c.y0) * k; g.fillStyle = 'rgba(8,8,16,0.35)'; g.fillRect(Math.round(x) - 2, Math.round(y) + 1, 4, 2); }
    if (!ents) return;
    for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (!e.alive || !isHound(C.at(e.ch))) continue; v = G0 && G0.vis ? G0.vis(e.id) : null; if (!v || !(v.knOpen > 0.9)) continue;
      var H = v.knH || 0, o = MD.at(H, -MD.REAR - 13, 0), f = Math.floor(now * 4) % 3, j;
      for (j = 0; j < 3; j++) { var q = MD.at(H, -MD.REAR - 20 + j * 4 + f, 0), w = MD.at(H, 0, 3 - j); g.fillStyle = j === 2 - f % 3 ? G[3] : G[1]; g.fillRect(Math.round(e.x + q[0] + w[0]), Math.round(e.y + q[1] + w[1]), 1, 1); g.fillRect(Math.round(e.x + q[0] - w[0]), Math.round(e.y + q[1] - w[1]), 1, 1); }
    }
  }
  /*
   * 直射輔助線（V0.64.4；武器的 guide，只有自己看得到）：從砲口沿著砲塔的方向一格一格往前跑的點，到射程盡頭；先碰到牆或敵人就停在那裡，
   * 畫一圈爆炸範圍。平常綠色、指到敵人紅色、過熱打不出去時灰色。砲彈是從車身中心出手的，所以牆和敵人都從中心算
   */
  function drawGuide(g, now, ents) {
    var e = null, i, w, mc = Net().me && Net().me.car; if (!mc || !ents) return;
    for (i = 0; i < ents.length; i++) if (ents[i].me) { e = ents[i]; break; }
    if (!e || !e.alive || hidden(e)) return; w = WP[Net().weapon]; if (!w || !w.guide) return;
    var c = Math.cos(e.aim), s = Math.sin(e.aim), map = PA.MAP, hit = map && map.raycast ? map.raycast(e.x, e.y, e.x + c * w.range, e.y + s * w.range) : null, len = hit ? Math.hypot(hit.x - e.x, hit.y - e.y) : w.range, foe = false, stop = !!hit, k, col;
    for (i = 0; i < ents.length; i++) {
      var q = ents[i], qc; if (q === e || !q.alive || hidden(q) || PA.Touch && PA.Touch.mateOf(q)) continue;
      qc = C.at(q.ch); var r = isHound(qc) ? 14 : ((qc.stats && qc.stats.hitR) || 6), dx = q.x - e.x, dy = q.y - e.y, u = dx * c + dy * s, off = Math.abs(dy * c - dx * s); if (u <= 0 || off > r) continue;
      u -= Math.sqrt(r * r - off * off); if (u < len) { len = Math.max(0, u); foe = stop = true; }
    }
    col = mc[8] > 0 ? S[2] : (foe ? '#ff5a5f' : G[2]); g.fillStyle = col;
    for (k = MD.MUZZLE + 5 + (now * 30) % 10; k < len - 2; k += 10) g.fillRect(Math.round(e.x + c * k) - 1, Math.round(e.y + s * k) - 1, 2, 2);
    var x = e.x + c * len, y = e.y + s * len;
    if (stop && w.shell) for (i = 0; i < 24; i++) g.fillRect(Math.round(x + Math.cos(i / 24 * TAU + now * 0.6) * w.shell.blast), Math.round(y + Math.sin(i / 24 * TAU + now * 0.6) * w.shell.blast), i % 2 ? 1 : 2, i % 2 ? 1 : 2);
    x = Math.round(x); y = Math.round(y); g.fillStyle = mc[8] > 0 ? S[3] : (foe ? RED[2] : G[3]); g.fillRect(x - 3, y, 7, 1); g.fillRect(x, y - 3, 1, 7);
  }
  // 蓋在所有人上面：飛彈、飛行中的煙霧彈、火光、爆炸、飄的東西；自己是獵犬：鎖定的框
  function drawTop(g, cam, now, ents) {
    var i, s, k, c, x, y, f, r, N = Net();
    drawGuide(g, now, ents);
    for (i = 0; i < cans.length; i++) { c = cans[i]; k = c.t / c.dur; x = c.x0 + (c.x1 - c.x0) * k; y = c.y0 + (c.y1 - c.y0) * k - Math.sin(k * Math.PI) * 26; var ci = canImg(Math.floor(now * 14) % 2); g.drawImage(ci, Math.round(x) - 2, Math.round(y) - 2); }
    for (k in rockets) { r = rockets[k]; var ri = rocketImg(((Math.round(r.a / TAU * 32) % 32) + 32) % 32); jet(g, r, now); g.drawImage(ri, Math.round(r.x) - 12, Math.round(r.y) - 12); }
    drawBits(g);
    for (i = 0; i < shots.length; i++) {
      s = shots[i]; f = s.t / s.dur;
      if (s.k === 'flash') { var fi = flashImg(Math.min(2, Math.floor(f * 3))); g.drawImage(fi, Math.round(s.x) - 3, Math.round(s.y) - 3); }
      else if (s.k === 'boom') { var bi = boomImg(Math.min(4, Math.floor(f * 5)), s.big); g.drawImage(bi, Math.round(s.x) - (bi.width >> 1), Math.round(s.y) - (bi.height >> 1)); }
      else if (s.k === 'blast') { var li = blastImg(Math.min(BLAST_N - 1, Math.floor(f * BLAST_N)), s.v, s.r); g.drawImage(li, Math.round(s.x) - (li.width >> 1), Math.round(s.y) - (li.height >> 1)); }
      else if (s.k === 'wave') { var wr = 14 + (s.r - 14) * Math.sqrt(f), wn = Math.ceil(wr * 2.2), wz = f < 0.4 ? 3 : (f < 0.75 ? 2 : 1); g.fillStyle = f < 0.4 ? F[4] : (f < 0.75 ? F[3] : S[3]); for (k = 0; k < wn; k++) if (f < 0.6 || k % 3) g.fillRect(Math.round(s.x + Math.cos(k / wn * TAU) * wr - wz / 2), Math.round(s.y + Math.sin(k / wn * TAU) * wr - wz / 2), wz, wz); }
      else if (s.k === 'clang') { g.fillStyle = F[4]; g.fillRect(Math.round(s.x) - 3, Math.round(s.y), 7, 1); g.fillRect(Math.round(s.x), Math.round(s.y) - 3, 1, 7); }
      else if (s.k === 'beam') { var n = Math.floor(Math.hypot(s.x1 - s.x, s.y1 - s.y) / 5), j; g.fillStyle = f < 0.5 ? G[3] : G[1]; for (j = 2; j < n; j++) if ((j + Math.floor(now * 30)) % 3) g.fillRect(Math.round(s.x + (s.x1 - s.x) * j / n), Math.round(s.y + (s.y1 - s.y) * j / n), 1, 1); }
      else if (s.k === 'tagring') { r = s.r * (1 - f) + 10; g.fillStyle = G[2]; for (k = 0; k < 16; k++) if ((k + Math.floor(now * 12)) % 2) g.fillRect(Math.round(s.x + Math.cos(k / 16 * TAU) * r), Math.round(s.y + Math.sin(k / 16 * TAU) * r), 2, 2); }
    }
    // 鎖定的框（只有開車的人自己看得到）：正在鎖 = 四個角越收越緊；鎖定 = 紅色的菱形
    var mc = N.me && N.me.car;
    if (mc && mc[10] && ents) {
      for (i = 0; i < ents.length; i++) if (ents[i].id === mc[10]) {
        var e = ents[i], p = mc[11], big = isHound(C.at(e.ch)) ? 12 : 0; x = Math.round(e.x); y = Math.round(e.y);
        if (p >= 1) { r = 12 + big + (Math.floor(now * 8) % 2); g.fillStyle = RED[1]; for (k = 0; k <= r; k++) { g.fillRect(x - r + k, y - k, 1, 1); g.fillRect(x + r - k, y - k, 1, 1); g.fillRect(x - r + k, y + k, 1, 1); g.fillRect(x + r - k, y + k, 1, 1); } g.fillStyle = RED[2]; g.fillRect(x - 1, y - 1, 3, 3); }
        else { r = Math.round(24 + big - p * 12); g.fillStyle = G[2]; for (k = 0; k < 4; k++) { var sx = k & 1 ? 1 : -1, sy = k & 2 ? 1 : -1, cx = x + sx * r, cy = y + sy * r; g.fillRect(sx > 0 ? cx - 4 : cx, cy, 5, 1); g.fillRect(cx, sy > 0 ? cy - 4 : cy, 1, 5); } }
        break;
      }
    }
  }
  /*
   * 殘骸（取代一般的屍體圖）：燒黑的車身、歪掉的砲塔、斷掉的砲管。綠燈不是一起熄的——從車頭往車尾一盞一盞滅掉，最後才是砲塔上那一盞。
   * c = game.js 的屍體 { x, y, t, who 誰, ch 角色, ang }
   */
  function corpse(g, c, now) {
    if (!MD) return false;
    var w = wrecks[c.who] || { x: c.x, y: c.y, ch: c.ang || 0, aim: c.ang || 0, t: c.t }, look = C.at(c.ch).look, age = now - c.t, x = Math.round(c.x), y = Math.round(c.y), ai = MD.angIndex(w.ch), i, o;
    var burnt = age > 0.35, hc = hullCv(look, ai, 0, 0, burnt, 0), tc = turretCv(look, MD.angIndex(w.aim + (burnt ? 0.3 : 0)), burnt, 0), pv = MD.at(w.ch, MD.PIVOT[0] - (burnt ? 2 : 0), MD.PIVOT[1] + (burnt ? 2 : 0));
    var sh = hullCv(look, ai, 0, 0, false, 2); g.drawImage(sh, x - sh.width / 2 + 2, y - sh.height / 2 + 3);
    g.drawImage(hc, x - hc.width / 2, y - hc.height / 2); g.drawImage(tc, Math.round(x + pv[0] - tc.width / 2), Math.round(y + pv[1] - tc.height / 2));
    // 一盞一盞滅掉：每 0.22 秒一盞，滅之前閃一下
    for (i = 0; i < MD.LIGHTS.length; i++) {
      var off = 0.5 + i * 0.22; if (age >= off) continue;
      var L = MD.LIGHTS[i]; o = L.turret ? MD.at(w.aim, L.f + MD.PIVOT[0], L.r + MD.PIVOT[1]) : MD.at(w.ch, L.f, L.r);
      g.fillStyle = off - age < 0.1 ? G[4] : (Math.floor(now * 12 + i) % 3 ? G[2] : G[1]); g.fillRect(Math.round(x + o[0]), Math.round(y + o[1]), 1, 1);
    }
    // 還在冒煙
    if (age < 9 && Math.floor(now * 30) % (low() ? 6 : 3) === 0) bit(c.x + rnd(-8, 8), c.y + rnd(-6, 6), rnd(-5, 5), rnd(-4, 2), rnd(0.8, 1.4), DARK);
    return true;
  }

  // ---------------------------------------------------------------- 給 HUD 的資料（game.js 每一幀；mm = Net.me）
  function hudOf(mm) {
    if (!mm) return null;
    var c = mm.car, o = { on: !!c, cab: mm.cab ? mm.cab[0] : 0, cabDoor: mm.cab ? mm.cab[1] : 0, esc: mm.esc ? mm.esc[0] : 0, escLock: mm.esc ? mm.esc[1] : 0, lkd: mm.lkd ? mm.lkd[0] : 0, inc: mm.lkd ? mm.lkd[1] : 0, tg: mm.tg || 0, brn: mm.brn || 0 };
    if (c) { o.boost = c[5]; o.boostCd = c[6]; o.heat = c[7]; o.hot = c[8]; o.smk = c[9]; o.lock = c[10]; o.lockP = c[11]; o.reload = c[12]; o.door = c[13]; o.fix = c[14]; o.solo = !!c[15]; o.riders = c[16] || NONE; o.speed = Math.round(Math.hypot(c[1], c[2])); }
    return o.on || o.cab || o.esc || o.lkd || o.inc || o.tg || o.brn ? o : null;
  }
  function reset() { bits.length = 0; shots.length = 0; cans.length = 0; rockets = {}; wrecks = {}; lockSnd = warnSnd = engineAt = 0; }

  PA.Kennel = {
    isMine: isMine, isHound: isHound, hidden: hidden, lift: lift, zoom: zoom, marked: marked,
    body: guard('body', body), over: guard('over', over), corpse: guard('corpse', corpse),
    muzzle: guard('muzzle', muzzle), onShot: guard('onShot', onShot), onSkill: guard('onSkill', onSkill), onEvent: guard('onEvent', onEvent),
    ambient: guard('ambient', ambient), update: guard('update', update), drawGround: guard('drawGround', drawGround), drawTop: guard('drawTop', drawTop),
    hudOf: guard('hudOf', hudOf), reset: reset, counts: function () { return { bits: bits.length, shots: shots.length, made: made }; }
  };
})();
