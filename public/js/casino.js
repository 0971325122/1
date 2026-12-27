/*
 * PIXEL ARENA - 賭場模式（V0.56）的畫面（PA.Casino）：分塊畫地圖、會開關的門、會動的擺設、會員卡與小地圖、大地圖（M）、帶路箭頭
 *
 * 規則和協定在 server/casino.js 開頭；版面在 shared/casino.js；像素圖在 casinoart.js。只有 PA.MAP.casino 有東西的時候有作用。
 *   render.js  地圖底圖 → base()；地圖之後 → ground()；最上層 → over()
 *   game.js    每一幀 → update()；'cg' 事件 → onEvent()；resetWorld → reset()；鍵盤 M、Esc → toggle()、close()
 *   net.js     快照的 cz → sync()（門擋不擋人，移動預測要用）；裝備倍率 → PA.CASINO.gear()
 *   input.js   大地圖開著的時候不攻擊 → mapOpen
 *
 * 分塊：地圖切成 128×128 px 的小塊（casinoart.js 的 chunk），只算畫面上看得到的和外面一圈，用過的留著、太多就丟掉最久沒用的。
 * 去過的區域、標記的目的地只存在這個瀏覽器。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, A = PA.CasinoArt, View = PA.View || { w: PA.CFG.VIEW_W, h: PA.CFG.VIEW_H }, T = 16, CH = A.CH, INK = '#0e0b12', SEEN_KEY = 'pa_casino_seen';
  var pend = null, cost = { n: 0, ms: 0, max: 0 }, early = 0;      // early：先算好了幾塊；pend：正在一點一點先算的那一塊
  var cache = {}, count = 0, frameNo = 0, coldAt = -1e9, spare = [], images = {}, doorK = null, flash = {}, dyn = null;
  var W = PA.CasinoCrowd, Z = PA.CasinoSound, G2 = PA.CasinoLight, LW = PA.CasinoLaw, NK = PA.Nook, NS = PA.NookScene, LU = PA.Lounge, LS = PA.LoungeScene, warmTill = 0;      // 客人和工作人員、聲音（第 4 批）
  var S = { open: {}, load: null, ct: 0, lv: 0, test: false, area: null, link: null, seen: loadSeen(), dest: null, fields: {}, via: null, locked: {}, going: null, floor: 0, view: 0, snap: false, path: null, blocked: null, pathAt: 0, mapAt: 0, sig: '', known: 0 }, el = null, api;

  function N() { return PA.Net; }
  function on() { return !!(PA.MAP && PA.MAP.casino); }
  function playing() { return on() && !!(N() && N().joined && N().mode && N().mode.casino); }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function clock() { return performance.now(); }
  function loadSeen() { var o = {}; try { (JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') || []).forEach(function (id) { if (C.byId[id]) o[id] = 1; }); } catch (e) { /* 壞掉就重來 */ } return o; }
  function saveSeen() { try { localStorage.setItem(SEEN_KEY, JSON.stringify(Object.keys(S.seen))); } catch (e) { /* 無痕模式：不存 */ } }
  function toCanvas(P, c) { var g, im; c = c || document.createElement('canvas'); if (c.width !== P.w || c.height !== P.h) { c.width = P.w; c.height = P.h; } g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); return c; }
  function img(k, f) { return images[k] || (images[k] = toCanvas(f())); }
  function cardImg(lv) { return img('card' + lv, function () { return A.card(lv); }); }
  function colorOf(gate) { return A.CARD[gate] || A.CARD[99]; }
  function rankName(lv) { return lv === C.NO ? '全部門都開' : lv > 0 ? C.RANKS[lv] : '還沒註冊'; }

  // ================================================================== 分塊的底圖
  function keep(J) { var k = J.cy * 1000 + J.cx, e = { k: k, cx: J.cx, cy: J.cy, c: toCanvas(J.Q, spare.pop()), t: frameNo }; cache[k] = e; count++; return e; }
  function make(cx, cy) { var J = pend && pend.cx === cx && pend.cy === cy ? pend : A.job(cx, cy); if (J === pend) pend = null; J.run(); return keep(J); }
  function limit() { return touchy() ? 84 : 150; }
  function sweep() { if (count <= limit()) return; var l = Object.keys(cache).map(function (k) { return cache[k]; }).sort(function (a, b) { return a.t - b.t; }), i; for (i = 0; i < l.length && count > limit() - 12; i++) { if (l[i].t >= frameNo - 2) break; delete cache[l[i].k]; count--; if (spare.length < 16) spare.push(l[i].c); } }
  var lastCam = { x: 0, y: 0 };
  function base(g, cam, vw, vh) {
    var MX = Math.ceil(PA.MAP.PW / CH), MY = Math.ceil(PA.MAP.PH / CH), x0 = Math.max(0, Math.floor(cam.x / CH)), y0 = Math.max(0, Math.floor(cam.y / CH)), x1 = Math.min(MX - 1, Math.floor((cam.x + vw) / CH)), y1 = Math.min(MY - 1, Math.floor((cam.y + vh) / CH)), x, y, e, t0 = clock(), cold = t0 - coldAt > 700, made = 0, i, dx = cam.x - lastCam.x, dy = cam.y - lastCam.y;
    if (W) W.begin(cold || t0 < warmTill); if (cold) warmTill = t0 + 500; frameNo++; coldAt = t0; if (Math.abs(dx) > vw / 2 || Math.abs(dy) > vh / 2) cold = true; lastCam.x = cam.x; lastCam.y = cam.y;
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      e = cache[y * 1000 + x]; if (!e && (cold || !made || clock() - t0 < 7)) { e = make(x, y); made++; }      // 剛進場、瞬間移動：這一幀全部算完；平常每一幀至少補一塊
      if (e) { e.t = frameNo; g.drawImage(e.c, x * CH, y * CH); } else { g.fillStyle = '#14111b'; g.fillRect(x * CH, y * CH, CH, CH); }
    }
    if (!made && pend) { if (cache[pend.cy * 1000 + pend.cx]) pend = null; else if (pend.run(touchy() ? 2.5 : 3)) { keep(pend); pend = null; early++; } }      // 先算好外面一圈：一幀只花兩三毫秒，算不完下一幀接著算
    else if (!made && api.ahead && (S.soon = !S.soon) && (comingUp(), pend)) { /* 下一幀開始算 */ }
    else if (!made && api.ahead) {                         // 挑下一塊：走的方向優先
      var ring = []; for (y = y0 - 2; y <= y1 + 2; y++) for (x = x0 - 2; x <= x1 + 2; x++) { if (x < 0 || y < 0 || x >= MX || y >= MY || cache[y * 1000 + x]) continue; ring.push([x, y, Math.max(x0 - x, x - x1, y0 - y, y - y1) * 3 - ((x + 0.5) * CH - cam.x - vw / 2) * dx * 0.01 - ((y + 0.5) * CH - cam.y - vh / 2) * dy * 0.01]); }
      if (ring.length) { for (i = 1, e = ring[0]; i < ring.length; i++) if (ring[i][2] < e[2]) e = ring[i]; pend = A.job(e[0], e[1]); }
    }
    sweep(); i = clock() - t0; if (!cold) { cost.n++; cost.ms += i; cost.max = Math.max(cost.max, i); }
  }

  // 只畫某一塊範圍（迴廊往下看的大廳）：缺的一幀補一兩塊
  function patch(g, x, y, w, h) {
    var x0 = Math.floor(x / CH), y0 = Math.floor(y / CH), x1 = Math.floor((x + w - 1) / CH), y1 = Math.floor((y + h - 1) / CH), i, j, e, made = 0, t0 = clock();
    for (j = y0; j <= y1; j++) for (i = x0; i <= x1; i++) { e = cache[j * 1000 + i]; if (!e && (!made || clock() - t0 < 6)) { e = make(i, j); made++; } if (e) { e.t = frameNo; g.drawImage(e.c, i * CH, j * CH); } }
  }
  var ghost = [], cam2 = { x: 0, y: 0 };
  // 迴廊的挑空：底下就是大廳，1:1，人也看得到；蓋一層暗的，才有高度
  function below(g, cam, vw, vh, now, ents, drawOne) {
    var H = C.HOLE, x0 = Math.max(H.x + 3, cam.x), y0 = Math.max(H.y + 3, cam.y), x1 = Math.min(H.x + H.w - 3, cam.x + vw), y1 = Math.min(H.y + H.h - 3, cam.y + vh), i, e, m; if (x1 <= x0 || y1 <= y0) return;
    g.save(); g.beginPath(); g.rect(x0, y0, x1 - x0, y1 - y0); g.clip(); g.translate(C.DX, C.DY); cam2.x = x0 - C.DX; cam2.y = y0 - C.DY; patch(g, cam2.x, cam2.y, x1 - x0, y1 - y0); things(g, cam2, x1 - x0, y1 - y0, now); folk(g, cam2, x1 - x0, y1 - y0, null);
    ghost.length = 0; for (i = 0; ents && i < ents.length; i++) { e = ents[i]; if (!e.alive || e.me) continue; m = C.mirror(e.x, e.y); if (m && !m.up) ghost.push(e); } ghost.sort(function (a, b) { return a.y - b.y; }); for (i = 0; i < ghost.length; i++) drawOne(ghost[i]);
    g.globalAlpha = 1; g.fillStyle = 'rgba(8,6,14,0.34)'; g.fillRect(cam2.x, cam2.y, x1 - x0, y1 - y0); lampOver(g, cam2, x1 - x0, y1 - y0, now, null); g.restore();
    g.fillStyle = 'rgba(8,6,14,0.45)'; g.fillRect(H.x + 3, H.y + 3, H.w - 6, 7); g.fillRect(H.x + 3, H.y + 3, 5, H.h - 6);
  }
  // 大廳裡抬頭看得到迴廊上的人：腳下一片影子、頭上一個往上的記號
  function above(g, cam, vw, vh, now, ents, drawOne) {
    var i, e, m, x, y; for (i = 0; ents && i < ents.length; i++) { e = ents[i]; if (!e.alive || e.me) continue; m = C.mirror(e.x, e.y); if (!m || !m.up || m.x < cam.x - 30 || m.y < cam.y - 30 || m.x > cam.x + vw + 30 || m.y > cam.y + vh + 30) continue; x = Math.round(m.x); y = Math.round(m.y);
      g.globalAlpha = 0.4; g.fillStyle = INK; PA.FX.pdisc(g, x + 5, y + 14, 13); g.globalAlpha = 1; g.save(); g.translate(-C.DX, -C.DY); drawOne(e); g.restore(); g.globalAlpha = 1; y -= 27 + (Math.floor(now * 3) & 1); g.fillStyle = INK; g.fillRect(x - 5, y - 1, 11, 8); g.fillStyle = '#ffd34d'; for (var k = 0; k < 4; k++) g.fillRect(x - k, y + k, k * 2 + 1, 1); g.fillRect(x - 1, y + 4, 3, 2); }
  }

  /*
   * V0.59：每一層單獨載入。走進另一層的那一刻：換成那一層的碰撞地圖、把那一層的燈光和擺設排好、丟掉別層的圖塊；S.load = { f 第幾層, ms 花了多久 }
   *   follow(x, y)  伺服器說我在這裡（net.js 每次校正之前叫）：不同層就載入，回傳 true
   *   ready(x, y)   先算好那附近的圖塊（電梯在走、站在樓梯口的時候），一幀算一點點
   */
  function loadFloor(fi) {
    var t0 = clock(), k, F = C.floors[fi], m = PA.MAPS.casinoFloor(fi); PA.MAP = m; C.doors.forEach(function (d) { if (d.f === fi && d.shut) m.setDoor(d.id, !!S.open[d.i]); }); A.need(fi); if (fi === 1) A.need(0); for (k in cache) { var e = cache[k], q = A.floorOf((e.cx * CH + 64) >> 4, (e.cy * CH + 64) >> 4); if (q !== fi && !(fi === 1 && q === 0)) { delete cache[k]; count--; if (spare.length < 16) spare.push(e.c); } }
    if (pend && A.floorOf((pend.cx * CH + 64) >> 4, (pend.cy * CH + 64) >> 4) !== fi) pend = null; doorK = C.doors.map(function (d) { return S.open[d.i] ? 1 : 0; }); if (W && W.floor) W.floor(fi); S.load = { f: fi, name: F.name, ms: Math.round((clock() - t0) * 10) / 10, n: (S.load ? S.load.n : 0) + 1 };
  }
  function follow(x, y) { var F = C.floorAt(x, y); if (!F || PA.MAP.floor === F.i) return false; loadFloor(F.i); return true; }
  function ready(x, y) { var i, j, cx = Math.floor(x / CH), cy = Math.floor(y / CH), b = null, bd = 1e9; if (pend) return; for (j = cy - 1; j <= cy + 1; j++) for (i = cx - 2; i <= cx + 2; i++) { if (i < 0 || j < 0 || cache[j * 1000 + i]) continue; var d = Math.abs(i - cx) + Math.abs(j - cy); if (d < bd) { bd = d; b = [i, j]; } } if (b) pend = A.job(b[0], b[1]); }
  // 等一下要去哪裡：電梯正要去的那一層、腳邊樓梯通到的地方
  function comingUp() {
    var me = S.me, LC = PA.Lounge && PA.Lounge.cab(), l, t, F, i, d, b = null, bd = 90; if (!me) return; if (LC && LC.to >= 0 && S.floor === C.CAB) { l = C.links.filter(function (q) { return q.pub && q.f === LC.to; })[0]; ready(l.box.x - 30, l.box.y + 48); return; }
    for (i = 0; i < C.links.length; i++) { l = C.links[i]; if (l.f !== S.floor || !l.walk || !l.land) continue; d = Math.hypot(l.box.x + l.box.w / 2 - me.x, l.box.y + l.box.h / 2 - me.y); if (d < bd) { bd = d; b = l; } } if (!b) return; t = C.links.filter(function (q) { return q.id === b.id && q !== b && q.walk; })[0]; if (t) { F = C.floors[t.f]; ready((F.at[0] + t.land[0]) * T, (F.at[1] + t.land[1]) * T); }
  }

  // ================================================================== 會動的擺設（一格一格換，不是淡入淡出）
  // 霓虹字：5×7 的點陣
  var FONT = { C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'], A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'], S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'], I: ['###', '.#.', '.#.', '.#.', '.#.', '.#.', '###'], N: ['#...#', '##..#', '#.#.#', '#.#.#', '#..##', '#...#', '#...#'], O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'], B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'], R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'] };
  function neonText(s, k, col, glow) {
    return img('neon' + s + k + col, function () {
      var w = 0, i, x = 0, P, hx = A.hx, q = hx(col), h2 = hx(glow); for (i = 0; i < s.length; i++) w += (FONT[s[i]][0].length + 1) * k; P = { w: w + 6, h: 7 * k + 6, d: new Uint8ClampedArray((w + 6) * (7 * k + 6) * 4) };
      function put(px, py, c, a) { if (px < 0 || py < 0 || px >= P.w || py >= P.h) return; var o = (py * P.w + px) * 4; if (P.d[o + 3] > a) return; P.d[o] = c[0]; P.d[o + 1] = c[1]; P.d[o + 2] = c[2]; P.d[o + 3] = a; }
      for (i = 0; i < s.length; i++) { FONT[s[i]].forEach(function (row, y) { for (var c = 0; c < row.length; c++) if (row[c] === '#') for (var v = -2; v < k + 2; v++) for (var u = -2; u < k + 2; u++) { var inx = u >= 0 && v >= 0 && u < k && v < k; put(3 + x + c * k + u, 3 + y * k + v, inx ? ((u === 1 || v === 1) && k > 2 ? h2 : q) : q, inx ? 255 : (Math.abs(u - k / 2) + Math.abs(v - k / 2) > k ? 40 : 85)); } }); x += (FONT[s[i]][0].length + 1) * k; }
      return P;
    });
  }
  var SIGNS = (function () { var F = C.floors[0], at = function (x, y) { return [(F.at[0] + x) * T, (F.at[1] + y) * T]; }; return [{ s: 'CASINO', k: 4, p: at(30, 90.5), c: '#ffb23e', g: '#fff3c8' }, { s: 'BAR', k: 4, p: at(101, 90.5), c: '#4fd8ff', g: '#e8fbff' }]; })();
  function vis(o, cam, vw, vh, m) { return o.x + o.w / 2 + m > cam.x && o.x - o.w / 2 - m < cam.x + vw && o.y + o.h / 2 + m > cam.y && o.y - o.h / 2 - m < cam.y + vh; }
  function list() { if (!dyn) dyn = A.PROPS.filter(function (o) { return { slots: 1, neon: 1, puddle: 1, fire: 1, fountain: 1, statue: 1, board: 1, chandelier: 1, vendbad: 1, screens: 1, wheel: 1, box: 1, pond: 1, sign: 1, pool: 1, sofa: 0 }[o.t]; }); return dyn; }
  var REEL = ['#ffd34d', '#ff5f6d', '#6ff0ff', '#7dff9a', '#ffffff'];
  function wheelImg(q) {                                  // 命運輪盤轉到第幾格（一圈 48 格，轉盤 12 片）
    return img('wheel' + q, function () { var R = 33, P = { w: R * 2 + 1, h: R * 2 + 1, d: new Uint8ClampedArray((R * 2 + 1) * (R * 2 + 1) * 4) }, cols = ['#ff8fd2', '#fff0fa', '#f4c63a', '#c04a92', '#fff0fa', '#8df1ff'].map(A.hx), x, y, r, a, c, o; for (y = -R; y <= R; y++) for (x = -R; x <= R; x++) { r = Math.sqrt(x * x + y * y); if (r > R) continue; a = ((Math.atan2(y, x) / (Math.PI * 2) * 12 + q / 4) % 12 + 12) % 12; c = r > R - 2 ? A.GOLD[4] : r > R - 4 ? A.GOLD[2] : r < 5 ? A.GOLD[3] : r < 7 ? [14, 11, 18] : (a % 1 < 0.7 / r * 2 ? A.GOLD[4] : cols[Math.floor(a) % 6]); if (r > R * 0.62 && r < R * 0.76 && Math.abs(a % 1 - 0.5) < 0.17) c = [120, 40, 90]; o = ((y + R) * P.w + x + R) * 4; P.d[o] = c[0]; P.d[o + 1] = c[1]; P.d[o + 2] = c[2]; P.d[o + 3] = 255; } return P; });
  }
  function ground(g, cam, vw, vh, now, ents, drawOne) {
    if (S.floor === 1 || !playing()) below(g, cam, vw, vh, now, ents, drawOne);
    things(g, cam, vw, vh, now); if (NS) NS.ground(g, cam, vw, vh, now); if (LS && playing()) LS.ground(g, cam, vw, vh, clock() / 1000, ents); if (PA.Pit && playing()) PA.Pit.ground(g, cam, vw, vh); doors(g, cam, vw, vh, now); lenses(g, cam, vw, vh, now); guide(g, cam, vw, vh, now); folk(g, cam, vw, vh, ents);
  }
  function folk(g, cam, vw, vh, ents) { if (LW) LW.ground(g, cam, vw, vh, S.ct); if (G2) G2.floor(g, cam, vw, vh, S.ct); if (W && playing()) W.draw(g, cam, vw, vh, S.ct, ents); }
  // 監視器的視線（V0.58）：伺服器用同一個時間表判斷有沒有拍到；壞掉的那一支沒有紅燈
  function lenses(g, cam, vw, vh, now) { var l = PA.NOOK.cams(S.ct), q = PA.NOOK.RULES.cam, i, o; for (i = 0; i < l.length; i++) { o = l[i]; if (o.x < cam.x - q.reach || o.y < cam.y - q.reach || o.x > cam.x + vw + q.reach || o.y > cam.y + vh + q.reach || o.dead) continue; g.fillStyle = '#ff5a5a'; g.globalAlpha = 0.09; g.beginPath(); g.moveTo(o.x, o.y); g.arc(o.x, o.y, q.reach, o.a - q.half, o.a + q.half); g.closePath(); g.fill(); g.globalAlpha = 1; if (Math.floor(now * 2) & 1) g.fillRect(Math.round(o.x) + 2, Math.round(o.y), 2, 2); } }
  function overlay(og, k, cam, w, h) { if (!W || !playing()) return; W.overlay(og, k, cam, w, h, S.ct); if (NS) NS.overlay(og, k, cam, w, h, clock() / 1000); if (LS) LS.overlay(og, k, cam, w, h, clock() / 1000); if (LW) LW.overlay(og, k, cam, w); if (PA.Pit) PA.Pit.overlay(og, k, cam, w, h); }
  function things(g, cam, vw, vh, now) {
    var l = list(), i, j, k, o, f = Math.floor(now * 8), n, hz, x, y, a, s;
    for (i = 0; i < l.length; i++) {
      o = l[i]; if (!vis(o, cam, vw, vh, 60)) continue; x = Math.round(o.x - o.w / 2); y = Math.round(o.y - o.h / 2);
      if (o.t === 'slots') {                               // 轉輪和跑馬燈
        hz = o.w > o.h; n = Math.round((hz ? o.w : o.h) / 16);
        for (j = 0; j < n; j++) for (s = 0; s < 2; s++) { var cx = Math.round(hz ? x + (j + 0.5) * o.w / n : (s ? x + o.w - 7 : x + 7)), cy = Math.round(hz ? (s ? y + o.h - 7 : y + 7) : y + (j + 0.5) * o.h / n), spin = A.hash(j * 7 + s + i * 31, Math.floor(now * 0.35 + A.hash(j, i) * 5)) > 0.45; for (k = 0; k < 3; k++) { g.fillStyle = REEL[Math.floor(A.hash(j * 3 + k + s * 17, spin ? f + k * 3 : i) * 5)]; g.fillRect(cx - 4 + k * 3, cy - 2, 2, 4); } }
        for (j = (f >> 1) & 1; j < n * 2; j += 2) { g.fillStyle = '#fff6cf'; if (hz) g.fillRect(x + 4 + j * 8, Math.round(o.y) - 1, 2, 2); else g.fillRect(Math.round(o.x) - 1, y + 4 + j * 8, 2, 2); }
      } else if (o.t === 'neon') {                         // 牆上一整條燈泡，輪流亮
        s = o.x < 700 ? ['#ffb23e', '#7a4a16'] : o.x > 1500 ? ['#4fd8ff', '#17506a'] : ['#ff58b8', '#6a1c4c']; g.fillStyle = s[1]; g.fillRect(x, y + 4, o.w, 2); g.fillStyle = s[0]; for (j = 0; j < o.w; j += 6) if (((j / 6 | 0) + (f >> 1)) % 4 < 2) g.fillRect(x + j, y + 4, 4, 2);
      } else if (o.t === 'puddle') {                       // 水窪裡霓虹的倒影：一條一條會抖（V0.58：下雨的時候大的水窪照得出字，在 nookscene.js）
        if (o.w > 99 && PA.NOOK.rain(S.ct)) continue; s = o.x < 700 ? '#ffb23e' : o.x > 1500 ? '#4fd8ff' : '#ff58b8'; g.fillStyle = s; for (j = 0; j < 5; j++) { a = Math.sin(now * 1.6 + j * 1.9) > 0 ? 1 : 0; g.globalAlpha = 0.34 - j * 0.04; n = Math.round(o.w * (0.42 - j * 0.05)); if (n > 3) g.fillRect(Math.round(o.x - n / 2) + a * 2 - 1, Math.round(o.y - o.h * 0.26 + j * o.h * 0.13), n, 1); } g.globalAlpha = 1;
        a = (now * 0.7 + A.hash(i, 3)) % 1; if (a < 0.6) { g.fillStyle = '#9fb4dc'; g.globalAlpha = 0.55; n = 2 + Math.floor(a * 10); PA.FX.pring(g, Math.round(o.x + (A.hash(i, Math.floor(now * 0.7 + A.hash(i, 3))) - 0.5) * o.w * 0.5), Math.round(o.y), n); g.globalAlpha = 1; }
      } else if (o.t === 'fire') { for (j = 0; j < 9; j++) { n = 3 + Math.floor(A.hash(j, f) * 8); g.fillStyle = j % 3 ? '#ffb648' : '#ff6a1c'; g.fillRect(x + 14 + j * 4, y + 11 - n, 3, n); if (n > 7) { g.fillStyle = '#ffe9a8'; g.fillRect(x + 15 + j * 4, y + 13 - n, 1, 3); } }
      } else if (o.t === 'fountain' || o.t === 'statue') {
        n = o.t === 'statue' ? 9 : 8; for (j = 0; j < n; j++) { a = j / n * Math.PI * 2 + 0.3; k = (now * 1.1 + j * 0.37) % 1; s = o.t === 'statue' ? 30 + Math.floor(k * 4) * 3 : 10 + Math.floor(k * 5) * 5; g.fillStyle = k < 0.55 ? '#ffffff' : '#bfe9f6'; g.fillRect(Math.round(o.x + Math.cos(a) * s), Math.round(o.y + Math.sin(a) * s * (o.h / o.w)), 2, 1); }
      } else if (o.t === 'board') { g.fillStyle = '#0f1a14'; j = 5 + (f >> 2) % 11 * 6; if (j < o.h - 4) { g.fillRect(x, y + j, 11, 2); g.fillStyle = '#fff6cf'; g.fillRect(x, y + j, 11, 1); }
      } else if (o.t === 'vendbad') { if (A.hash(f >> 1, 9) > 0.8) { g.fillStyle = '#2a0b10'; g.globalAlpha = 0.6; g.fillRect(x + 3, y + 4, 17, 14); g.globalAlpha = 1; } }
      else if (o.t === 'screens') {                        // 螢幕牆：十六格各自換畫面
        for (j = 0; j < 16; j++) { var sx = Math.round(x + 2 + (j % 8) * (o.w - 4) / 8), sy = y - 6 + (j >> 3) * 11, sw = Math.round((o.w - 4) / 8 - 2), pg = Math.floor(now * 0.5 + A.hash(j, 2) * 9); g.fillStyle = ['#1d5560', '#28707a', '#1a4a58', '#3a5f3f'][Math.floor(A.hash(j, pg) * 4)]; g.fillRect(sx, sy, sw, 9); g.fillStyle = '#bff6ee'; for (k = 0; k < 3; k++) g.fillRect(sx + 2 + Math.floor(A.hash(j * 3 + k, Math.floor(now * 1.5)) * (sw - 5)), sy + 2 + Math.floor(A.hash(j + k * 5, pg) * 5), 2, 2); g.fillStyle = 'rgba(200,255,250,0.35)'; g.fillRect(sx, sy + (f + j * 3) % 9, sw, 1); if (A.hash(j, pg + 3) > 0.93 && f & 2) { g.fillStyle = '#ff5a5a'; g.fillRect(sx, sy, sw, 1); g.fillRect(sx, sy + 8, sw, 1); } }
      } else if (o.t === 'wheel') { a = wheelImg(Math.floor(now * 3) % 48); g.drawImage(a, Math.round(o.x) - (a.width >> 1), Math.round(o.y) - (a.height >> 1)); g.fillStyle = INK; g.fillRect(Math.round(o.x) - 4, Math.round(o.y) - 40, 9, 8); g.fillStyle = '#ffffff'; for (j = 0; j < 4; j++) g.fillRect(Math.round(o.x) - 3 + j, Math.round(o.y) - 39 + j * 2, 7 - j * 2, 2);
      } else if (o.t === 'box') { a = Math.floor(now * 14) % 4; g.fillStyle = '#7b8592'; for (j = 0; j < 4; j++) { k = (j / 4 + a / 16) * Math.PI * 2; PA.FX.pline(g, o.x, o.y - 2, o.x + Math.cos(k) * 7, o.y - 2 + Math.sin(k) * 7); }
      } else if (o.t === 'pond') { for (j = 0; j < 4; j++) { a = now * (0.22 + j * 0.05) * (j & 1 ? 1 : -1) + j * 1.7; s = 0.34 + j * 0.12; var kx = Math.round(o.x + Math.cos(a) * o.w / 2 * s), ky = Math.round(o.y + Math.sin(a) * o.h / 2 * s), hx = -Math.sin(a) * (j & 1 ? 1 : -1), hy = Math.cos(a) * (j & 1 ? 1 : -1); g.fillStyle = ['#ff8a4a', '#ffffff', '#ffb648', '#f06a4a'][j]; for (k = -3; k < 4; k++) g.fillRect(Math.round(kx + hx * k), Math.round(ky + hy * k * 0.7), k > 1 ? 2 : 3, 2); g.fillStyle = '#fff6e0'; g.fillRect(kx, ky, 1, 1); g.fillStyle = ['#ff8a4a', '#ffffff', '#ffb648', '#f06a4a'][j]; g.fillRect(Math.round(kx - hx * 5 + hy * ((f >> 1) & 1 ? 1 : -1)), Math.round(ky - hy * 4), 2, 1); }
      } else if (o.t === 'sign') { if (A.hash(Math.floor(now * 9), 5) > 0.955) { g.fillStyle = '#3a1026'; g.fillRect(x + 3, y + 6, o.w - 6, 5); }
      } else if (o.t === 'pool' && o.f === 3) {            // 小黑屋：一盞搖晃的燈
        a = Math.round(Math.sin(now * 1.3 + i) * 3); g.fillStyle = '#ffe9b0'; g.globalAlpha = 0.1; PA.FX.pdisc(g, Math.round(o.x) + a * 3, Math.round(o.y), 34); g.globalAlpha = 1; g.fillStyle = INK; PA.FX.pdisc(g, Math.round(o.x) + a, Math.round(o.y) - 22, 4); g.fillStyle = A.hash(f, 3) > 0.94 ? '#8a7446' : '#fff3c0'; PA.FX.pdisc(g, Math.round(o.x) + a, Math.round(o.y) - 22, 2); }
    }
  }

  // ================================================================== 門
  function isOpen(d) { var q = PA.MAP.door(d.id); return !q || q.open; }
  function doorStep(dt) { var i, d, k; if (!doorK) doorK = C.doors.map(function () { return 0; }); for (i = 0; i < C.doors.length; i++) { d = C.doors[i]; if (!d.shut) continue; k = isOpen(d) ? 1 : 0; if (doorK[i] !== k) doorK[i] = k > doorK[i] ? Math.min(1, doorK[i] + dt / 0.2) : Math.max(0, doorK[i] - dt / 0.26); } }
  function doors(g, cam, vw, vh, now) {
    var i, d, b, k, L, len, th, col, hot, staff, s, m, x, y, ok, c;
    for (i = 0; i < C.doors.length; i++) {
      d = C.doors[i]; if (!d.shut || !C.isOpen(d.f)) continue; b = d.leafBox; if (b.x > cam.x + vw + 24 || b.y > cam.y + vh + 24 || b.x + b.w < cam.x - 24 || b.y + b.h < cam.y - 24) continue;
      k = Math.round((doorK ? doorK[i] : 0) * 5) / 5; staff = d.gate === C.NO; col = colorOf(d.gate); hot = flash[i] > now && (Math.floor(now * 12) & 1); L = d.axis === 'y' ? b.w : b.h; len = Math.max(5, Math.round(L / 2 * (1 - k * 0.84))); th = 10; ok = S.lv >= d.gate;
      if (d.kind === 'brick') { if (!d.found) continue; } if (d.rope || d.kind === 'vault') { (d.rope ? ropeDoor : roundDoor)(g, d, b, k, hot, ok, col, now); continue; }
      if (NS && NS.door(g, d, b, k, now)) continue; if (LS && LS.door(g, d, b, k)) continue; if (d.kind === 'secret') { if (k < 0.99) secretDoor(g, d, b, k); continue; }
      for (s = 0; s < 2; s++) {                            // 左右（上下）兩片，往兩邊滑開
        m = s ? L - len : 0; x = d.axis === 'y' ? b.x + m : b.x - 1; y = d.axis === 'y' ? b.y - 1 : b.y + m; var w = d.axis === 'y' ? len : th, h = d.axis === 'y' ? th : len;
        g.fillStyle = 'rgba(8,6,12,0.4)'; g.fillRect(x + 1, y + h, w, 3); g.fillStyle = INK; g.fillRect(x, y, w, h); g.fillStyle = staff ? '#6a727e' : '#6b3f27'; g.fillRect(x + 1, y + 1, w - 2, h - 2); g.fillStyle = staff ? '#98a2ae' : '#9a6238'; if (d.axis === 'y') g.fillRect(x + 1, y + 1, w - 2, 2); else g.fillRect(x + 1, y + 1, 2, h - 2);
        g.fillStyle = hot ? '#ff3b46' : staff ? '#e0b23a' : col[0]; if (d.axis === 'y') { g.fillRect(x + 2, y + 5, w - 4, 2); g.fillStyle = hot ? '#ffd0d4' : col[1]; if (!staff) g.fillRect(x + 2, y + 5, w - 4, 1); } else { g.fillRect(x + 5, y + 2, 2, h - 4); g.fillStyle = hot ? '#ffd0d4' : col[1]; if (!staff) g.fillRect(x + 5, y + 2, 1, h - 4); }
        g.fillStyle = '#f2c94c'; if (len > 9) { if (d.axis === 'y') g.fillRect(s ? x + 2 : x + w - 4, y + 3, 2, 3); else g.fillRect(x + 3, s ? y + 2 : y + h - 4, 3, 2); }
      }
      // 門柱上的燈：進得去是亮的，進不去是暗的
      for (s = 0; s < 2; s++) { x = d.axis === 'y' ? (s ? b.x + b.w - 3 : b.x - 1) : b.x + 2; y = d.axis === 'y' ? b.y + 2 : (s ? b.y + b.h - 3 : b.y - 1); g.fillStyle = INK; g.fillRect(x - 1, y - 1, 6, 6); g.fillStyle = hot ? '#ff3b46' : ok || (Math.floor(now * 2) & 1) ? (staff ? '#e0b23a' : col[0]) : col[2]; g.fillRect(x, y, 4, 4); if (ok || hot) { g.fillStyle = '#ffffff'; g.fillRect(x, y, 2, 1); } }
      // 需要的會員卡（員工門是禁止進入）
      x = Math.round(b.x + b.w / 2); y = Math.round(b.y + b.h / 2) - (d.axis === 'y' ? 17 : 0); if (d.axis === 'x') x += d.side < 0 ? 15 : -15; if (S.locked[i]) { g.fillStyle = INK; g.fillRect(x - 6, y - 5, 13, 12); g.fillStyle = '#d8ad4b'; g.fillRect(x - 5, y, 11, 6); g.fillStyle = '#a5afbb'; g.fillRect(x - 4, y - 4, 2, 4); g.fillRect(x + 3, y - 4, 2, 4); g.fillRect(x - 3, y - 5, 7, 2); g.fillStyle = INK; g.fillRect(x, y + 2, 1, 2); continue; }
      if (k > 0.5) continue;
      if (staff) { g.fillStyle = INK; PA.FX.pdisc(g, x, y, 6); g.fillStyle = '#d64a4e'; PA.FX.pdisc(g, x, y, 5); g.fillStyle = '#fff6ee'; g.fillRect(x - 3, y - 1, 7, 2); }
      else if (d.gate > 0) { c = cardImg(d.gate); g.fillStyle = 'rgba(8,6,12,0.45)'; g.fillRect(x - 6, y + 5, 13, 2); g.drawImage(c, x - 6, y - 4); }
    }
  }

  // 大樓梯前的絨繩：四段，拉開的時候往兩邊收
  function ropeDoor(g, d, b, k, hot, ok, col, now) {
    var n = 6, i, j, x, y = b.y + 4, w = b.w / n, cx = b.x + b.w / 2, half; for (i = 0; i < n; i++) { half = i < n / 2 ? 0 : 1; if (k > 0 && (half ? n - 1 - i : i) >= n / 2 - Math.round(k * n / 2 * 0.99)) continue; for (j = 0; j < w; j++) { var s = Math.round(Math.sin(j / w * Math.PI) * 5); x = Math.round(b.x + i * w + j); g.fillStyle = 'rgba(8,6,12,0.35)'; g.fillRect(x, y + s + 6, 1, 2); g.fillStyle = hot ? '#ff3b46' : '#8f1c2b'; g.fillRect(x, y + s, 1, 4); g.fillStyle = hot ? '#ffd0d4' : '#d64a4e'; g.fillRect(x, y + s, 1, 1); } }
    for (i = 0; i <= n; i++) { half = i < n / 2 ? i : n - i; if (k > 0 && half > n / 2 - Math.round(k * n / 2 * 0.99) && i !== 0 && i !== n) continue; x = Math.round(Math.max(b.x + 4, Math.min(b.x + b.w - 5, b.x + i * w))); g.fillStyle = INK; PA.FX.pdisc(g, x, y + 1, 5); g.fillStyle = '#d8ad4b'; PA.FX.pdisc(g, x, y + 1, 4); g.fillStyle = '#f6d983'; g.fillRect(x - 2, y - 1, 3, 2); }
    if (k < 0.5) { g.fillStyle = 'rgba(8,6,12,0.45)'; g.fillRect(cx - 6, y + 22, 13, 2); g.drawImage(cardImg(d.gate), Math.round(cx) - 6, y + 13); } void ok; void col; void now;
  }
  // 金庫的圓形鐵門：從上面看是一塊厚鋼板，中間一個大轉輪；打開就整塊往左滑
  function roundDoor(g, d, b, k, hot, ok, col, now) {
    var cx = Math.round(b.x + b.w / 2 - k * b.w * 0.9), cy = Math.round(b.y + b.h / 2), i, a, R = 25; g.save(); g.beginPath(); g.rect(b.x - (k > 0 ? 0 : 3), b.y - 34, b.w + 6, 70); g.clip(); i = Math.round(b.x - k * b.w * 0.9); g.fillStyle = INK; g.fillRect(i, cy - 9, b.w, 18); g.fillStyle = '#565e69'; g.fillRect(i, cy - 8, b.w, 16); g.fillStyle = '#7b8592'; g.fillRect(i, cy - 8, b.w, 3); g.fillStyle = '#d8ad4b'; g.fillRect(i, cy + 5, b.w, 1); g.fillStyle = INK; PA.FX.pdisc(g, cx, cy, R + 1); g.fillStyle = '#565e69'; PA.FX.pdisc(g, cx, cy, R); g.fillStyle = '#7b8592'; PA.FX.pdisc(g, cx - 1, cy - 1, R - 3); g.fillStyle = '#a5afbb'; PA.FX.pring(g, cx, cy, R - 4); g.fillStyle = '#3a4049'; PA.FX.pdisc(g, cx, cy, 13);
    for (i = 0; i < 12; i++) { a = i / 12 * Math.PI * 2; g.fillStyle = '#d3dae2'; g.fillRect(Math.round(cx + Math.cos(a) * (R - 7)) - 1, Math.round(cy + Math.sin(a) * (R - 7)) - 1, 2, 2); } g.fillStyle = hot ? '#ff3b46' : '#d8ad4b'; for (i = 0; i < 5; i++) { a = i / 5 * Math.PI * 2 + k * 5; PA.FX.pline(g, cx, cy, cx + Math.cos(a) * 11, cy + Math.sin(a) * 11); } PA.FX.pring(g, cx, cy, 11); g.fillStyle = '#f6d983'; PA.FX.pdisc(g, cx, cy, 3); g.restore(); void ok; void col; void now;
  }
  // 包廂的暗門：和牆同一塊木板，只有一條細縫
  function secretDoor(g, d, b, k) { var v = d.axis === 'x', L = v ? b.h : b.w, n = Math.round(L * (1 - k * 0.9)); g.fillStyle = '#2a1020'; if (v) { g.fillRect(b.x - 4, b.y, 16, n); g.fillStyle = '#421d35'; g.fillRect(b.x - 3, b.y + 1, 14, Math.max(0, n - 2)); g.fillStyle = '#1c0a16'; g.fillRect(b.x + 3, b.y + 1, 1, Math.max(0, n - 2)); } else { g.fillRect(b.x, b.y - 4, n, 16); g.fillStyle = '#421d35'; g.fillRect(b.x + 1, b.y - 3, Math.max(0, n - 2), 14); g.fillStyle = '#1c0a16'; g.fillRect(b.x + 1, b.y + 3, Math.max(0, n - 2), 1); } }

  // ================================================================== 最上層：大吊燈、霓虹字
  function ringOf(g, cx, cy, r, w, cols, n, f) { for (var i = 0; i < n; i++) { var a = i / n * Math.PI * 2; g.fillStyle = cols[(i + f) % cols.length]; g.fillRect(Math.round(cx + Math.cos(a) * r) - (w >> 1), Math.round(cy + Math.sin(a) * r) - (w >> 1), w, w); } }
  function over(g, cam, vw, vh, now, self, ents, drawOne) {
    var i, s, c; if (S.floor === 0 && playing()) above(g, cam, vw, vh, now, ents, drawOne); if (S.floor === 1) glassRoof(g, cam, vw, vh); if (NS) NS.over(g, cam, vw, vh, now, ents, self); if (LS && playing()) LS.over(g, cam, vw, vh, clock() / 1000, ents, drawOne); if (G2) G2.air(g, cam, vw, vh, S.ct); if (LW) LW.over(g, cam, vw, vh, now, ents); if (PA.Pit && playing()) PA.Pit.over(g, cam, vw, vh, now, ents);
    for (i = 0; i < SIGNS.length; i++) { s = SIGNS[i]; c = neonText(s.s, s.k, s.c, s.g); if (s.p[0] + c.width < cam.x || s.p[0] - c.width > cam.x + vw || s.p[1] + 40 < cam.y || s.p[1] - 40 > cam.y + vh) continue; var off = A.hash(Math.floor(now * 9), i) > 0.965; g.globalAlpha = off ? 0.35 : 1; g.drawImage(c, Math.round(s.p[0] - c.width / 2), Math.round(s.p[1] - c.height / 2)); g.globalAlpha = 1; }
    lampOver(g, cam, vw, vh, now, self);
  }
  // 溫室的玻璃屋頂：很淡的鐵架和反光
  function glassRoof(g, cam, vw, vh) { var F = C.floors[1], x0 = (F.at[0] + 41) * T, y0 = (F.at[1] + 1) * T, w = 28 * T, h = 22 * T; if (x0 > cam.x + vw || x0 + w < cam.x || y0 > cam.y + vh || y0 + h < cam.y) return; g.drawImage(img('glass', function () { var P = { w: w, h: h, d: new Uint8ClampedArray(w * h * 4) }, X, Y, o, al; for (Y = 0; Y < h; Y++) for (X = 0; X < w; X++) { al = (X + 1) % 64 < 2 || (Y + 1) % 88 < 2 ? 33 : !(Y & 1) && X >= 20 + (Y >> 2) && (X - 20 - (Y >> 2)) % 64 < 7 ? 13 : 0; if (!al) continue; o = (Y * w + X) * 4; P.d[o] = al > 20 ? 216 : 255; P.d[o + 1] = al > 20 ? 240 : 255; P.d[o + 2] = al > 20 ? 228 : 255; P.d[o + 3] = al; } return P; }), x0, y0); }
  function lampOver(g, cam, vw, vh, now, self) {
    var i, o, f = Math.floor(now * 6), near;
    for (i = 0; i < list().length; i++) if (dyn[i].t === 'chandelier') {      // 吊燈在人的上面；自己走到底下就變透明
      o = dyn[i]; if (!vis(o, cam, vw, vh, 20)) continue; near = self && Math.hypot(self.x - o.x, self.y - o.y) < 130; g.globalAlpha = near ? 0.28 : 0.85;
      [104, 72, 40].forEach(function (r, q) { ringOf(g, o.x, o.y, r, 4, ['#7a5520', '#ac7f31', '#d8ad4b', '#f6d983', '#d8ad4b'], Math.round(r * 1.5), q * 3); }); for (var a = 0; a < 12; a++) { var an = a / 12 * Math.PI * 2, x1 = o.x + Math.cos(an) * 104, y1 = o.y + Math.sin(an) * 104; g.fillStyle = '#ac7f31'; PA.FX.pline(g, o.x + Math.cos(an) * 40, o.y + Math.sin(an) * 40, x1, y1); g.fillStyle = '#fff6da'; g.fillRect(Math.round(x1) - 2, Math.round(y1) - 2, 5, 5); g.fillStyle = (a + f) % 4 < 2 ? '#ffb648' : '#ffe09a'; g.fillRect(Math.round(x1) - 1, Math.round(y1) - 4, 3, 3); }
      ringOf(g, o.x, o.y, 90, 2, ['#e6f7fc', '#7fb4cc', '#b6dcea'], 60, f); ringOf(g, o.x, o.y, 56, 2, ['#e6f7fc', '#b6dcea', '#7fb4cc'], 38, f + 1); g.globalAlpha = 1;
    }
  }

  // ================================================================== 帶路（同一層直接走；別的樓層先走到合適的樓梯或電梯）：從目的地往外算一次距離，箭頭順著距離變小的方向排
  var CELL = 8, nav = {};
  function navOf(fi) {
    if (nav[fi]) return nav[fi]; var F = C.floors[fi], M = PA.MAP.floor === fi || PA.MAP.floor === undefined ? PA.MAP : PA.MAPS.casinoFloor(fi), b = F.box, w = Math.floor(b.w / CELL) + 1, h = Math.floor(b.h / CELL) + 1, walk = new Uint8Array(w * h), leaf = new Int16Array(w * h).fill(-1), i, j, x, y, was = [];
    C.doors.forEach(function (d) { was.push(!!S.open[d.i] || !d.shut); if (d.f === fi) M.setDoor(d.id, true); }); for (j = 0; j < h; j++) for (i = 0; i < w; i++) { x = b.x + i * CELL; y = b.y + j * CELL; if (!M.circleBlocked(x, y, 7)) walk[j * w + i] = 1; } C.doors.forEach(function (d, n) { if (d.f === fi) M.setDoor(d.id, was[n]); });
    C.doors.forEach(function (d) { if (d.f !== fi || !d.shut) return; var q = d.leafBox; for (j = Math.floor((q.y - b.y) / CELL) - 1; j <= Math.ceil((q.y + q.h - b.y) / CELL) + 1; j++) for (i = Math.floor((q.x - b.x) / CELL) - 1; i <= Math.ceil((q.x + q.w - b.x) / CELL) + 1; i++) { x = b.x + i * CELL; y = b.y + j * CELL; if (i >= 0 && j >= 0 && i < w && j < h && x >= q.x - 4 && x <= q.x + q.w + 4 && y >= q.y - 4 && y <= q.y + q.h + 4) leaf[j * w + i] = d.i; } });
    // 走上去就會換樓層的樓梯：除非就是要去搭它，不然路線要繞開（多留 12 px）
    var step = new Uint8Array(w * h); C.links.forEach(function (l) { if (l.f !== fi || !l.walk) return; var q = l.box; for (j = Math.max(0, Math.ceil((q.y - 12 - b.y) / CELL)); j < h && b.y + j * CELL <= q.y + q.h + 12; j++) for (i = Math.max(0, Math.ceil((q.x - 12 - b.x) / CELL)); i < w && b.x + i * CELL <= q.x + q.w + 12; i++) step[j * w + i] = l.i + 1; });
    return (nav[fi] = { w: w, h: h, x: b.x, y: b.y, walk: walk, leaf: leaf, step: step });
  }
  function nodeAt(G, x, y, r) { var ci = Math.round((x - G.x) / CELL), cj = Math.round((y - G.y) / CELL), b = -1, bd = 1e9, i, j, d; r = r || 5; for (j = cj - r; j <= cj + r; j++) for (i = ci - r; i <= ci + r; i++) { if (i < 0 || j < 0 || i >= G.w || j >= G.h || !G.walk[j * G.w + i]) continue; d = (i - ci) * (i - ci) + (j - cj) * (j - cj); if (d < bd) { bd = d; b = j * G.w + i; } } return b; }
  // free = true：不管門禁（算得出「要是有卡就能這樣走」的路）
  function flood(G, start, free) {
    var D = new Int32Array(G.w * G.h).fill(1e9), B = [], left = 0, d, i, k, n, l, ST = [[1, 10], [-1, 10], [G.w, 10], [-G.w, 10], [G.w + 1, 14, 1, G.w], [G.w - 1, 14, -1, G.w], [1 - G.w, 14, 1, -G.w], [-G.w - 1, 14, -1, -G.w]]; for (i = 0; i < 32; i++) B.push([]);
    function push(q, v) { if (v < D[q]) { D[q] = v; B[v & 31].push(q); left++; } }
    // 反過來算：從 k（離目的地近）退到 n（門板）——真正走的時候是 n → k，如果 k 在門裡面就是「進門」，要看等級
    function enter(q, from) { var d0 = C.doors[G.leaf[q]], x = G.x + (from % G.w) * CELL, y = G.y + Math.floor(from / G.w) * CELL, b = d0.leafBox, inside = (d0.axis === 'y' ? y - b.y - b.h / 2 : x - b.x - b.w / 2) * d0.side > 0; return inside ? S.lv >= d0.gate : d0.kind !== 'brick'; }
    push(start, 0); for (d = 0; left > 0; d++) { l = B[d & 31]; for (i = 0; i < l.length; i++) { k = l[i]; left--; if (D[k] !== d) continue; for (var s = 0; s < 8; s++) { n = k + ST[s][0]; if (n < 0 || n >= D.length || !G.walk[n] || Math.abs(n % G.w - k % G.w) > 1 || (s > 3 && (!G.walk[k + ST[s][2]] || !G.walk[k + ST[s][3]]))) continue; if (G.step[k] && G.step[n] !== G.step[k] && G.step[start] !== G.step[k]) continue; if (!free && G.leaf[n] >= 0 && G.leaf[k] !== G.leaf[n] && !enter(n, k)) continue; push(n, d + ST[s][1]); } } l.length = 0; }
    return D;
  }
  // 檢查用：某一區從這一層的樓梯、電梯（地面層是大門前）走不走得到，不看門禁
  function reach(a) {
    var G = navOf(a.f), F = C.floors[a.f], i, x, y, from = a.f === 0 ? [nodeAt(G, C.front[0].x, C.front[0].y)] : C.links.filter(function (l) { return l.f === a.f && (l.lift || l.walk); }).map(landNode);
    return from.some(function (k) { var D = field(a.f, k, true); return boxesOf(a).some(function (r) { for (y = r[1]; y <= r[3]; y++) for (x = r[0]; x <= r[2]; x++) { i = Math.round(((F.at[1] + y + 0.5) * T - G.y) / CELL) * G.w + Math.round(((F.at[0] + x + 0.5) * T - G.x) / CELL); if (D[i] < 1e9 && C.areaAt(G.x + (i % G.w) * CELL, G.y + Math.floor(i / G.w) * CELL) === (a.part ? C.byId[a.part] : a)) return true; } return false; }); });
  }
  function setDest(x, y, name) {
    var F = C.floorAt(x, y), G, k; if (!F || !C.isOpen(F.i)) return false; G = navOf(F.i); k = nodeAt(G, x, y, 7); if (k < 0) return false;
    S.dest = { f: F.i, x: G.x + (k % G.w) * CELL, y: G.y + Math.floor(k / G.w) * CELL, k: k, name: name || '' }; replan(); return true;
  }
  function clearDest() { S.dest = null; S.route = null; S.fields = {}; S.path = null; S.blocked = null; S.via = null; S.sig = ''; }
  function replan() { S.route = null; S.fields = {}; S.path = null; S.pathAt = 0; }
  // 某一層、從某一點往外算的距離（算過就留著，等級或目的地變了才重算）
  function field(fi, k, free) { var id = fi + '.' + k + (free ? 'x' : ''); return S.fields[id] || (S.fields[id] = flood(navOf(fi), k, free)); }
  function linkNode(l) { var b = l.box; return nodeAt(navOf(l.f), b.x + b.w / 2, b.y + b.h / 2, 6); }
  function landNode(l) { var F = C.floors[l.f]; return l.land ? nodeAt(navOf(l.f), (F.at[0] + l.land[0]) * T, (F.at[1] + l.land[1]) * T, 6) : linkNode(l); }
  /*
   * 從 me 現在這一層要走到哪裡：同一層 = 目的地；別層 = 走過去加上下樓之後最短的那一座樓梯或電梯。
   * free = true 不管門禁（算得出「要是有卡就能這樣走」）。回傳 { D 距離, k 終點, link 要搭的那一座, need 搭它要幾級 }
   */
  function choose(me, fi, k0, free) {
    var best = null, bd = 1e9, E = S.dest.f; if (fi === E) { var D0 = field(fi, S.dest.k, free); return D0[k0] < 1e9 ? { D: D0, k: S.dest.k, link: null } : null; }
    C.links.forEach(function (l) { if (l.f !== fi || !(l.walk || l.lift)) return; var t = C.links.filter(function (q) { return q.id === l.id && q.f === E; })[0], n, D, d; if (!t || (l.lift && !free && S.lv < t.need)) return; n = landNode(t); if (n < 0) return; d = field(E, S.dest.k, free)[n]; if (d >= 1e9) return; n = linkNode(l); if (n < 0) return; D = field(fi, n, free); if (D[k0] >= 1e9) return; d += D[k0] + (l.lift ? 260 : 60); if (d < bd) { bd = d; best = { D: D, k: n, link: l, to: t, need: l.lift ? t.need : 0 }; } });
    return best;
  }
  function trace(me) {
    var F = C.floorAt(me.x, me.y), G, D, k, n, s, b, bv, out = [], i, R, end; S.blocked = null; S.via = null; if (!F) return null; G = navOf(F.i); k = nodeAt(G, me.x, me.y); if (k < 0) return null;
    R = choose(me, F.i, k, false); var loose = !R; if (!R) R = choose(me, F.i, k, true); if (!R) return null; D = R.D; end = R.k; S.via = R.link ? R : null;
    for (i = 0; i < 2500 && k !== end; i++) { b = -1; bv = D[k]; for (s = 0; s < 8; s++) { n = k + [1, -1, G.w, -G.w, G.w + 1, G.w - 1, 1 - G.w, -G.w - 1][s]; if (n < 0 || n >= D.length || Math.abs(n % G.w - k % G.w) > 1 || D[n] >= bv || (G.step[n] && G.step[n] !== G.step[k] && G.step[n] !== G.step[end])) continue; b = n; bv = D[n]; } if (b < 0) break; if (loose && !S.blocked && G.leaf[b] >= 0 && C.doors[G.leaf[b]].gate > S.lv) S.blocked = { d: C.doors[G.leaf[b]], i: out.length }; k = b; out.push([G.x + (k % G.w) * CELL, G.y + Math.floor(k / G.w) * CELL]); }
    if (loose && !S.blocked) { n = R.need > S.lv ? R.need : 0; if (!n) C.areas.forEach(function (A0) { if (A0.f === S.dest.f && C.areaAt(S.dest.x, S.dest.y) === A0) n = A0.gate; }); S.blocked = { d: { gate: n || C.NO }, i: out.length }; }
    return out;
  }
  function viaText() { var R = S.via; return R ? (R.link.lift ? '先到「' + R.link.name + '」，搭到' + C.floors[S.dest.f].name + '。' : '先走「' + R.link.name.replace(/[ ↑↓].*$/, '') + '」到' + C.floors[S.dest.f].name + '。') : ''; }
  // 地上的箭頭：八個方向各一張（17×17，實心、尾巴有缺口）；q = 亮度第幾階（0 最亮 ~ 3）、bad = 過不去的路（紅色）
  var SHADE = [['#fff6cf', '#ffd34d', '#d89a2e', '#8a5f1f'], ['#ffd0d4', '#ff6b70', '#c23a42', '#7a2530']];
  function arrow(dir, q, bad) {
    return img('ar' + dir + q + (bad ? 'x' : ''), function () {
      var P = { w: 17, h: 17, d: new Uint8ClampedArray(17 * 17 * 4) }, c = Math.cos(dir * Math.PI / 4), n = Math.sin(dir * Math.PI / 4), i, j, u, v, k, on = {}, col = A.hx(SHADE[bad ? 1 : 0][q]), hi = A.hx(SHADE[bad ? 1 : 0][Math.max(0, q - 1)]);
      for (j = -7; j <= 7; j++) for (i = -7; i <= 7; i++) { u = i * c + j * n; v = -i * n + j * c; if (u <= 4.6 && u >= -3.6 && Math.abs(v) <= (4.9 - u) * 0.72 && !(u < -0.6 && Math.abs(v) < (-0.6 - u) * 1.1)) on[i + ',' + j] = v < 0 ? 2 : 1; }
      function put(x, y, q2, al) { var o = ((y + 8) * 17 + x + 8) * 4; P.d[o] = q2[0]; P.d[o + 1] = q2[1]; P.d[o + 2] = q2[2]; P.d[o + 3] = al; }
      for (k in on) { i = +k.split(',')[0]; j = +k.split(',')[1]; for (u = -1; u <= 1; u++) for (v = -1; v <= 1; v++) if (!on[(i + u) + ',' + (j + v)]) put(i + u, j + v, [14, 11, 18], 235); } for (k in on) put(+k.split(',')[0], +k.split(',')[1], on[k] === 2 ? hi : col, 255); return P;
    });
  }
  function guide(g, cam, vw, vh, now) {
    var p = S.path, i, j, a, s, x, y, f = Math.floor(now * 6), q, bad = S.blocked, m = 0; if (S.dest && S.dest.f === S.floor) { x = Math.round(S.dest.x); y = Math.round(S.dest.y); if (x > cam.x - 20 && y > cam.y - 20 && x < cam.x + vw + 20 && y < cam.y + vh + 20) { s = [7, 9, 11, 9][f & 3]; g.fillStyle = INK; PA.FX.pring(g, x, y, s + 1); g.fillStyle = '#ffd34d'; PA.FX.pring(g, x, y, s); g.fillRect(x - 1, y - 1, 3, 3); } }
    if (!p) return;
    for (i = 3; i < p.length - 1 && m < 14; i += 3, m++) {                 // 箭頭固定在地上，亮的那一個往前跑
      if (bad && i >= bad.i - 1) break; q = p[i]; var nx = p[Math.min(p.length - 1, i + 2)], pv = p[Math.max(0, i - 2)]; a = (Math.round(Math.atan2(nx[1] - pv[1], nx[0] - pv[0]) / (Math.PI / 4)) + 8) % 8; j = ((m - f) % 4 + 4) % 4; g.drawImage(arrow(a, j, !!bad), Math.round(q[0]) - 8, Math.round(q[1]) - 8);
    }
  }

  // ================================================================== 介面：會員卡、小地圖
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function build() {
    if (el) return el; var hud = document.getElementById('hud'), stage = document.getElementById('stage'); if (!hud || !stage) return null; el = {}; el.hud = hud;
    el.box = mk('div', 'panel', hud); el.box.id = 'hud-casino'; el.head = mk('div', 'cz-head', el.box); el.card = mk('canvas', 'cz-card', el.head); el.card.width = 13; el.card.height = 9; el.rank = mk('b', '', el.head); el.mini = mk('canvas', 'cz-mini', el.box); el.mini.width = 150; el.mini.height = 110; el.foot = mk('div', 'cz-foot', el.box); el.area = mk('span', '', el.foot); el.key = mk('i', '', el.foot);
    ['mousedown', 'touchstart'].forEach(function (n) { el.box.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'touchstart') { e.preventDefault(); toggle(); } }); }); el.box.addEventListener('click', function (e) { e.stopPropagation(); toggle(); });
    // 大地圖
    el.map = mk('div', 'hidden', stage); el.map.id = 'casino-map'; var w = mk('div', 'cz-win panel', el.map), h = mk('div', 'cz-top', w); el.title = mk('b', '', h, ''); el.tabs = mk('div', 'cz-tabs', h); el.x = mk('button', 'cz-x', h, '✕'); el.x.type = 'button';
    el.tab = []; C.STACK.forEach(function (i) { var F = C.floors[i], b = mk('button', '', el.tabs, F.name); b.type = 'button'; b.disabled = !C.isOpen(i); b.addEventListener('click', function (e) { e.stopPropagation(); S.view = i; drawBig(clock() / 1000, true); }); el.tab[i] = b; });
    // 電梯：站進去就出現，由上到下排
    el.lift = mk('div', 'panel hidden', hud); el.lift.id = 'casino-lift'; el.liftT = mk('b', '', el.lift, ''); el.liftB = C.STACK.map(function (i, n) { var b = mk('button', '', el.lift); b.type = 'button'; b.key = mk('span', 'key', b, String(n + 1)); mk('em', '', b, C.floors[i].name); var c = mk('canvas', '', b); c.width = 13; c.height = 9; b.need = mk('i', '', b, ''); b.card = c; b.fi = i; ['mousedown', 'touchstart'].forEach(function (k) { b.addEventListener(k, function (e) { e.stopPropagation(); if (k === 'touchstart') { e.preventDefault(); press(i); } }); }); b.addEventListener('click', function (e) { e.stopPropagation(); press(i); }); return b; });
    el.fade = mk('div', '', stage); el.fade.id = 'casino-fade';
    el.wrap = mk('div', 'cz-canvas', w); el.big = mk('canvas', '', el.wrap); el.legend = mk('div', 'cz-legend', w); el.note = mk('div', 'cz-note', w); el.test = mk('div', 'cz-test hidden', w);
    C.RANKS.forEach(function (n, i) { var s = mk('span', '', el.legend), c = mk('canvas', '', s); c.width = 13; c.height = 9; c.getContext('2d').drawImage(cardImg(i), 0, 0); mk('em', '', s, i ? n : '所有人'); }); (function () { var s = mk('span', '', el.legend); mk('i', 'no', s); mk('em', '', s, '員工專用'); })();
    mk('span', 'lbl', el.test, '試走用（正式版不會有）：'); el.lv = C.RANKS.map(function (n, i) { return i; }).concat([C.NO]).map(function (i) { var b = mk('button', '', el.test, i === C.NO ? '全部門都開' : i ? C.RANKS[i] : '沒有卡'); b.type = 'button'; b.addEventListener('click', function (e) { e.stopPropagation(); N().casino(['lv', i]); }); b.lv = i; return b; });
    ['mousedown', 'mouseup', 'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'click'].forEach(function (n) { el.map.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'contextmenu') e.preventDefault(); }, { passive: n !== 'contextmenu' }); });
    el.x.addEventListener('click', close); el.map.addEventListener('mousedown', function (e) { if (e.target === el.map) close(); }); el.big.addEventListener('click', pickOn);
    return el;
  }
  // 電梯的按鈕：選樓層（伺服器再檢查一次等級）
  function press(fi) { var l = S.link; if (l && l.pub) { N().casino(['go', fi]); return; } if (l && l.lift && l.f !== fi && !S.going) N().casino(['go', fi]); }
  function liftKey(i) { if (playing() && LW && LW.key(i)) return true; if (!playing() || !el || !S.link || !S.link.lift) return false; var b = el.liftB.filter(function (q) { return !q.classList.contains('hidden') && q.key.textContent === String(i + 1); })[0]; if (b && !b.disabled) press(b.fi); return i < 4; }      // V0.59：按面板上寫的那個數字
  function liftDraw(t) {
    var l = S.link && S.link.lift && S.me ? S.link : null, sg; if (l && l.pub && PA.Lounge) { PA.Lounge.panel(el, l, t); return; } el.lift.classList.remove('pub'); el.lift.classList.toggle('hidden', !l); if (!l) { el.liftSig = ''; return; } if (S.going && t > S.going.at + 0.6) S.going = null;
    sg = [l.i, S.lv, S.going ? S.going.to : -1, S.dest ? S.dest.f : -1].join(); if (sg === el.liftSig) return; el.liftSig = sg; text(el.liftT, S.going ? '往' + C.floors[S.going.to].name + '，門要關了…' : l.name);
    el.liftB.forEach(function (b) { var q = C.partner(l, b.fi), here = l.f === b.fi, no = !q || (!here && S.lv < q.need); b.disabled = here || no || !!S.going; b.classList.toggle('hidden', !q || (C.floors[b.fi].id === 'L')); if (!q) { text(b.need, ''); return; } b.classList.remove('lit'); b.classList.toggle('here', here); b.classList.toggle('want', !!S.dest && S.dest.f === b.fi && !here); b.classList.toggle('go', !!S.going && S.going.to === b.fi); text(b.key, String(el.liftB.filter(function (x) { return x.fi !== C.CAB && C.partner(l, x.fi); }).indexOf(b) + 1)); text(b.need, here ? '你在這裡' : no ? '要' + C.RANKS[q ? q.need : 0] : ''); if (q && b.cv !== q.need) { b.cv = q.need; var g = b.card.getContext('2d'); g.clearRect(0, 0, 13, 9); if (q.need > 0) g.drawImage(cardImg(q.need), 0, 0); } });
  }
  function boxesOf(A0) { return A0.box ? [A0.box, [68, 47, 81, 54]] : A0.rects; }
  // 樓層圖：去過的區域是亮的，沒去過的是暗的
  function chart(fi, k) {
    var id = 'plan' + fi + '.' + k, src = img(id, function () { return A.plan(fi, k); }), key = id + '.' + Object.keys(S.seen).length, c = images[id + 's'], F = C.floors[fi], g; if (c && c.key === key) return c;
    c = images[id + 's'] = c || document.createElement('canvas'); c.width = src.width; c.height = src.height; c.key = key; g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(14,11,20,0.84)'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'source-over';
    F.areas.forEach(function (Q) { var id2 = Q.part || Q.id; if (!S.seen[id2]) return; boxesOf(Q).forEach(function (r) { var x = (r[0] - 1) * k, y = (r[1] - 1 - F.y0) * k, w = (r[2] - r[0] + 3) * k, h = (r[3] - r[1] + 3) * k; g.clearRect(x, y, w, h); g.drawImage(src, x, y, w, h, x, y, w, h); }); });
    return c;
  }
  function hudDraw(t, me) {
    var F = me ? C.floorAt(me.x, me.y) : null, g, x, y, c; if (F) S.floor = F.i; F = C.floors[S.floor || 0]; if (!C.isOpen(F.i)) return; if (el.mini.width !== F.w || el.mini.height !== F.rows) { el.mini.width = F.w; el.mini.height = F.rows; } g = el.mini.getContext('2d'); g.clearRect(0, 0, F.w, F.rows); g.drawImage(chart(F.i, 1), 0, 0);
    if (S.path && S.path.length && C.floorAt(S.path[0][0], S.path[0][1]) === F) { g.fillStyle = S.blocked ? '#ff6b70' : '#ffd34d'; for (c = 0; c < S.path.length; c += 3) g.fillRect(Math.round((S.path[c][0] - F.box.x) / T), Math.round((S.path[c][1] - F.box.y) / T), 1, 1); } if (S.dest && S.dest.f === F.i) { x = Math.round((S.dest.x - F.box.x) / T); y = Math.round((S.dest.y - F.box.y) / T); g.fillStyle = INK; g.fillRect(x - 2, y - 2, 5, 5); g.fillStyle = '#ffd34d'; g.fillRect(x - 1, y - 1, 3, 3); }
    if (NK) NK.marks(g, F); if (me) { x = Math.round((me.x - F.box.x) / T); y = Math.round((me.y - F.box.y) / T); g.fillStyle = INK; g.fillRect(x - 3, y - 3, 7, 7); g.fillStyle = Math.floor(t * 3) & 1 ? '#ffffff' : '#ff5a8a'; g.fillRect(x - 2, y - 2, 5, 5); }
  }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }
  function hudText() { var lv = S.lv, g = el.card.getContext('2d'); if (el.cardLv !== lv) { el.cardLv = lv; g.clearRect(0, 0, 13, 9); g.drawImage(cardImg(lv), 0, 0); } text(el.rank, lv > 0 && lv < C.NO ? rankName(lv) + '會員' : rankName(lv)); text(el.area, (S.floor && S.floor !== C.CAB ? C.floors[S.floor].name + '・' : '') + (S.area ? S.area.name.replace(/（.*）/, '').replace(/・.*$/, '') : '外場')); text(el.key, touchy() ? '點開大地圖' : 'M 地圖'); }

  // ================================================================== 大地圖
  var NAMES = { museum: [30, -13.4], skypool: [66, 20.6], dock: [44, 49.6], atrium: [70, 41.4], buffet: [30, 23.4], den: [30.6, 43.4], sweets: [57, 60], arcade: [106, 10.6], cueroom: [111, 36], dance: [64.6, 16], cinema: [98, 54], quiet: [22, 30], terrace: [50, 42], hotel: [80, 21], bath: [15, 42.4], library: [29, 18], stackway: [48, 19.4, 1], suite1: [61, 11, 1], suite2: [69, 11, 1], suite3: [77, 11, 1], suite4: [85, 11, 1], suite5: [94, 11, 1], pawn: [14, 84], tailor: [44.4, 83], chapel: [138.4, 79], deep: [87, 1.4], old: [33.4, -13.8], staffT: [29.4, 80], under: [67.6, 23], infirm: [67.6, 11], ring: [93.4, 45], depot: [89.6, 12.6], sewer: [100, 53], yard: [40, 100], alley: [4.6, 70, 1], hall: [75, 60], north: [48, 42], coin: [31.8, 56], staffW: [9.6, 62, 1], track: [37, 11], dining: [75, 28], link: [100, 14, 1], auction: [124, 12], prep: [116, 23.5], lift0: [130.6, 33], jack: [126, 50], bar: [113, 84], kitchen: [101.4, 46, 1], staffE: [107.4, 42, 1],
    gallery: [35, 25.6], landing: [37.8, 12, 1], red: [15.6, 19], green: [55, 6], box1: [9, 26], box2: [9, 35], box3: [9, 44], box4: [61, 47.6], boss: [61.4, 32.6], staff2: [35, 51.4],
    long: [14.6, 14.6], foyer: [34, 9], goddess: [32.6, 30.4], roof: [14, 23.4], hallB: [22, 17.2], guard: [18.4, 12], watch: [33.6, 12], cell1: [7.6, 22.6], cell2: [17.6, 22.6], pipes: [14.4, 30.8], vault: [41.6, 24.2], inner: [41.6, 33.4], liftB: [56.4, 24, 1] };
  var HIDDEN = { sewer: 1, sewer2: 1, crypt: 1, crypt2: 1, dumb: 1, dumb2: 1, gvent: 1, gvent2: 1 }, SECRET = { mirror: 1, boards: 1, grate: 1, cage: 1 };      // V0.58：藏起來的通道、不是用會員卡開的門，地圖上不畫
  function toggle() { if (!playing() || !build() || (PA.Pit && PA.Pit.open)) return false; if (api.mapOpen) { close(); return true; } api.mapOpen = true; S.known = 0; S.view = S.floor || 0; el.map.classList.remove('hidden'); drawBig(clock() / 1000, true); return true; }
  function close() { if (!api.mapOpen) return false; api.mapOpen = false; if (el) el.map.classList.add('hidden'); return true; }
  function fit() { var F = C.floors[S.view || 0], r = el.wrap.getBoundingClientRect(), k = Math.min(r.width / F.w, r.height / F.rows) || 4; return { F: F, k: k, w: Math.floor(F.w * k), h: Math.floor(F.rows * k) }; }
  function drawBig(t, force) {
    var q = fit(), F = q.F, dpr = Math.min(2, window.devicePixelRatio || 1), k = q.k * dpr, g, me = S.me, w = Math.round(q.w * dpr), h = Math.round(q.h * dpr); if (el.big.width !== w || el.big.height !== h) { el.big.width = w; el.big.height = h; el.big.style.width = q.w + 'px'; el.big.style.height = q.h + 'px'; } void force;
    g = el.big.getContext('2d'); g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, h); g.drawImage(chart(F.i, F.i ? 12 : 6), 0, 0, w, h);
    var X = function (x) { return (x - F.box.x) / T * k; }, Y = function (y) { return (y - F.box.y) / T * k; }, fs = Math.max(10 * dpr, Math.min(20 * dpr, k * (F.i ? 1.5 : 2.3))); el.tab.forEach(function (b, i) { b.classList.toggle('on', i === F.i); b.classList.toggle('me', i === S.floor); });
    C.doors.forEach(function (d) { if (d.f !== F.i || !d.shut || SECRET[d.kind]) return; var b = d.leafBox, m = Math.max(2 * dpr, k * 0.34), c = d.gate === C.NO ? '#5a5560' : colorOf(d.gate)[0], x = X(b.x), y = Y(b.y), bw = b.w / T * k, bh = b.h / T * k; g.fillStyle = INK; g.fillRect(x - m, y - m, bw + m * 2, bh + m * 2); g.fillStyle = c; g.fillRect(x, y, bw, bh); });
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    F.areas.forEach(function (Q) { var p = NAMES[Q.id], known = S.seen[Q.id], s, v, i, sz = p && p[2] ? fs * 0.72 : fs; if (!p || Q.part) return; s = known ? Q.name.replace(/（.*）/, '') : '？'; g.font = '700 ' + sz + 'px "Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif'; g.lineWidth = sz * 0.28; g.strokeStyle = INK; g.fillStyle = known ? '#fff8e6' : '#77708a'; v = p[2] ? s.split('') : [s]; for (i = 0; i < v.length; i++) { var y = (p[1] + 0.5 - F.y0) * k + (i - (v.length - 1) / 2) * sz * 1.08; g.strokeText(v[i], (p[0] + 0.5) * k, y); g.fillText(v[i], (p[0] + 0.5) * k, y); } if (!p[2] && Q.gate > 0) { var c = cardImg(Q.gate), z = Math.max(1, Math.round(sz / 13)); g.drawImage(c, (p[0] + 0.5) * k - 6.5 * z, (p[1] + 0.5 - F.y0) * k + sz * 0.72, 13 * z, 9 * z); } });
    // 樓梯、電梯、通風口
    C.links.forEach(function (l) { if (l.f !== F.i || l.id === 'jump' || HIDDEN[l.id] || (l.gate === C.NO && !S.seen[l.area])) return; var x = X(l.box.x), y = Y(l.box.y), bw = l.box.w / T * k, bh = l.box.h / T * k, st = l.gate === C.NO; g.fillStyle = INK; g.fillRect(x - dpr, y - dpr, bw + 2 * dpr, bh + 2 * dpr); g.fillStyle = st ? '#8a6a24' : '#1f7a64'; g.fillRect(x, y, bw, bh); var fz = Math.max(9 * dpr, Math.min(bh * 0.8, bw / 2.3, fs)); g.font = '700 ' + fz + 'px "Microsoft JhengHei","Noto Sans TC","PingFang TC",sans-serif'; g.lineWidth = fz * 0.25; g.strokeStyle = INK; g.fillStyle = st ? '#ffe0a0' : '#b6ffe8'; var tx = l.lift ? '電梯' : l.id === 'vent' ? '通風' : /^well/.test(l.id) ? (C.links.some(function (q) { return q.id === l.id && q.f !== l.f && C.STACK.indexOf(q.f) < C.STACK.indexOf(l.f); }) ? '往上' : '往下') : '樓梯'; g.strokeText(tx, x + bw / 2, y + bh / 2); g.fillText(tx, x + bw / 2, y + bh / 2); });
    if (S.path && F.i === S.floor) { g.fillStyle = S.blocked ? '#ff6b70' : '#ffd34d'; var r = Math.max(1.5 * dpr, k * 0.22), sh = Math.floor(t * 6) % 3; for (var i = sh; i < S.path.length; i += 3) g.fillRect(X(S.path[i][0]) - r, Y(S.path[i][1]) - r, r * 2, r * 2); }
    if (S.dest && S.dest.f === F.i) { var u = Math.max(5 * dpr, k * 0.7), dx = X(S.dest.x), dy = Y(S.dest.y); g.fillStyle = INK; g.fillRect(dx - 1.5 * dpr, dy - u * 2.6, 3 * dpr, u * 2.6); g.beginPath(); g.moveTo(dx, dy - u * 2.8); g.lineTo(dx + u * 2, dy - u * 2); g.lineTo(dx, dy - u * 1.1); g.closePath(); g.lineWidth = 2 * dpr; g.strokeStyle = INK; g.stroke(); g.fillStyle = '#ffd34d'; g.fill(); }
    if (me && F.i === S.floor) { var ms = Math.max(5 * dpr, k * 0.62), mx = X(me.x), my = Y(me.y); g.save(); g.translate(mx, my); g.rotate(me.aim || 0); g.beginPath(); g.moveTo(ms * 1.6, 0); g.lineTo(-ms, -ms); g.lineTo(-ms * 0.4, 0); g.lineTo(-ms, ms); g.closePath(); g.lineWidth = 3 * dpr; g.strokeStyle = INK; g.stroke(); g.fillStyle = Math.floor(t * 3) & 1 ? '#ffffff' : '#ff5a8a'; g.fill(); g.restore(); }
    text(el.title, F.name + (S.area ? '　你在：' + S.area.name : '')); var n = 0, all = 0; F.areas.forEach(function (Q) { if (Q.part) return; all++; if (S.seen[Q.id]) n++; });
    text(el.note, (S.dest ? (S.blocked ? '這條路要「' + need(S.blocked.d) + '」才走得過去。' : S.path ? (viaText() || '地上的箭頭會帶你過去。') : '') + '再點一次旗子取消。' : (touchy() ? '點' : '用滑鼠點') + '地圖上的一個地方，地上就會出現箭頭帶路。') + '　去過 ' + n + '／' + all + ' 區' + (touchy() ? '' : '　M 關閉'));
    el.test.classList.toggle('hidden', !S.test); if (S.test && el.lvOn !== S.lv) { el.lvOn = S.lv; el.lv.forEach(function (b) { b.classList.toggle('on', b.lv === S.lv); }); }
  }
  function need(d) { return d.gate === C.NO ? '員工' : C.RANKS[d.gate] + '會員卡'; }
  function pickOn(e) {
    var r = el.big.getBoundingClientRect(), F = C.floors[S.view || 0], x = F.box.x + (e.clientX - r.left) / r.width * F.box.w, y = F.box.y + (e.clientY - r.top) / r.height * F.box.h; e.stopPropagation();
    if (S.dest && S.dest.f === F.i && Math.hypot(S.dest.x - x, S.dest.y - y) < 40) { clearDest(); return; } if (!setDest(x, y)) { text(el.note, '那裡走不到。'); return; } if (S.me) { S.path = trace(S.me); S.pathAt = clock() / 1000; } drawBig(clock() / 1000, true);
  }

  // ================================================================== 每一幀
  function update(dt, t, me) {
    if (!playing()) { if (Z && Z.on) Z.off(); if (el && !el.off) { el.off = true; el.hud.classList.remove('casino'); el.box.classList.add('hidden'); el.lift.classList.add('hidden'); if (LW) LW.reset(); if (PA.Pit) PA.Pit.reset(); if (NK) NK.reset(); if (LU) LU.reset(); close(); } return; }
    if (!build()) return; if (el.off !== false) { el.off = false; el.hud.classList.add('casino'); el.box.classList.remove('hidden'); }
    if (W) S.ct = W.clock(t); if (Z) Z.update(dt, S.ct, S.area, PA.Audio.ear ? PA.Audio.ear() : { x: me ? me.x : 0, y: me ? me.y : 0 });
    doorStep(dt); S.me = me && me.alive ? me : null; if (S.me) { var fl = C.floorAt(me.x, me.y); if (fl && fl.i !== S.floor) { S.floor = fl.i; if (S.dest) { S.path = null; S.pathAt = 0; } } }
    if (S.me) {
      var Q = C.areaAt(me.x, me.y), L = C.linkAt(me.x, me.y); if (Q && Q !== S.area) { S.area = Q; if (!S.seen[Q.id]) { S.seen[Q.id] = 1; saveSeen(); } if (PA.HUD) PA.HUD.toast(Q.name.replace(/（.*）/, ''), '#ffe9b0'); }
      S.link = L;
      if (S.dest) { if (S.dest.f === S.floor && Math.hypot(me.x - S.dest.x, me.y - S.dest.y) < 18) { clearDest(); if (PA.HUD) PA.HUD.toast('到了', '#ffd34d'); } else if (t > S.pathAt + 0.15 || t < S.pathAt - 1) { S.pathAt = t; S.path = trace(me); } }
    } else { S.link = null; if (S.path) S.path = null; }
    liftDraw(t); if (NK) NK.update(dt, t, S.me, S.ct); if (LU) LU.update(dt, t, S.me, S.ct); if (LW) LW.update(t, el.box); if (PA.Pit) { PA.Pit.update(dt, t, S.me); PA.Pit.hud(el.box); }
    if (t > S.mapAt + 0.1 || t < S.mapAt - 1) { S.mapAt = t; hudText(); hudDraw(t, S.me); if (api.mapOpen) drawBig(t); }
  }
  // 快照的 cz：哪些門開著、自己的等級
  function sync(q) {
    var M = PA.MAP, i, open = {}; if (!M || !M.casino) return; if (LW) LW.sync(q); if (PA.Pit) PA.Pit.sync(q); if (S.lv !== q.l) { S.lv = q.l; if (S.dest) replan(); } S.test = !!q.t; if (!q.d) return; for (i = 0; i < q.d.length; i++) open[q.d[i]] = 1; S.open = open; C.doors.forEach(function (d) { if (d.shut) M.setDoor(d.id, !!open[d.i]); });
    S.locked = {}; (q.k || []).forEach(function (n) { S.locked[n] = 1; }); if (!doorK || S.fresh) { S.fresh = false; doorK = C.doors.map(function (d) { return open[d.i] ? 1 : 0; }); }
  }
  function onEvent(e, t) {
    if (!playing()) return false; if (e[0].charCodeAt(0) === 78) return !!NK && NK.event(e, t); if (e[0].charCodeAt(0) === 76) return !!LU && LU.event(e, clock() / 1000); if (e[0].charCodeAt(0) === 71) return !!PA.Pit && PA.Pit.event(e); if (LW && LW.event(e, t)) return true; var me = e[1] === N().myId;
    if (e[0] === 'cf') {                                   // 到了另一層：鏡頭直接跳過去，畫面黑一下
      if (me) { S.snap = true; S.going = null; coldAt = -1e9; if (el && e[2] !== 8) { el.fade.className = ''; void el.fade.offsetWidth; el.fade.className = 'on'; } if (e[2] === 4) { if (PA.HUD) PA.HUD.toastNext('從迴廊跳下來，受了 ' + e[6] + ' 點傷', '#ff9a9e'); if (PA.FX) PA.FX.shake(4, 0.25); } }
      if (PA.FX && (e[2] === 3 || e[2] === 4)) PA.FX.dust(e[4], e[5] + 4, 14, 60); if (me && NK) NK.close(); if (PA.Audio && e[2] !== 8) PA.Audio.play(e[2] === 2 ? 'door' : e[2] === 4 ? 'step' : 'swap', e[4], e[5]); return true;
    }
    if (e[0] === 'cl') { if (S.link && S.link.i === e[1]) S.going = { to: e[2], at: t + e[3] }; if (PA.Audio) PA.Audio.play('door', C.links[e[1]].box.x, C.links[e[1]].box.y); return true; }
    if (e[0] === 'ck') { if (PA.HUD) PA.HUD.toast(e[3] ? '門鎖上了，外面的人進不來' : '門開鎖了', '#ffe9b0'); if (PA.Audio) PA.Audio.play('swap'); return true; }
    var d = C.doors[e[2]]; if (!d) return true; flash[d.i] = t + 0.7;
    if (PA.HUD) PA.HUD.toast(S.locked[d.i] ? '裡面的人把門鎖上了' : d.gate === C.NO ? '員工專用，會員卡開不了' : '要「' + C.RANKS[d.gate] + '」以上的會員卡才能進' + ((C.byId[d.b] || {}).name ? '「' + C.byId[d.b].name + '」' : '去'), '#ff9a9e'); if (PA.Audio) PA.Audio.play('dry'); return true;
  }
  // 腳邊按 F 能做什麼（game.js 的 findPrompt）
  var pr = { x: 0, y: 0, text: '', color: '#ffe9b0', act: '' };
  function prompt(me, key) {
    if (!playing()) return null; var u = C.useAt(me.x, me.y), gp0 = !u || (u.kind === 'desk' && S.lv > 0) ? (PA.Pit ? PA.Pit.guardPrompt(me, key) : null) : null, own = (NK && u ? NK.useText(u, key) : null) || (LU && u ? LU.useText(u, key) : null); if (NK) NK.scan(me, !!u || !!gp0);      // V0.58：F 有別的用途的時候，小東西改用 H
    if (own) { pr.text = own; pr.x = me.x; pr.y = me.y + 32; pr.act = '使用'; return pr; } if (!u || (u.kind === 'desk' && S.lv > 0)) { var gp = gp0; if (!gp) return !u && NK ? NK.prompt(me, key) : null; pr.text = gp; pr.x = me.x; pr.y = me.y + 32; pr.act = '說話'; return pr; } if (u.kind !== 'vent' && u.kind !== 'jump' && u.kind !== 'lock') { pr.text = LW ? LW.prompt(u, key) : null; if (!pr.text) return null; pr.x = me.x; pr.y = me.y + (u.kind === 'desk' || u.kind === 'coat' || u.kind === 'bar' ? -20 : 32); pr.act = '使用'; return pr; } pr.x = me.x; pr.y = me.y + 32; pr.act = u.kind === 'vent' ? '滑下去' : u.kind === 'jump' ? '跳下去' : S.locked[u.door.i] ? '開鎖' : '上鎖';
    pr.text = key + (u.kind === 'vent' ? (NK && NK.way(u.link.id)) || '從通風口滑到後巷（回不來）' : u.kind === 'jump' ? '翻過欄杆跳下去（受一點傷）' : S.locked[u.door.i] ? '打開門鎖' : '把門鎖上'); return pr;
  }
  function reset() { if (LW) LW.reset(); if (PA.Pit) PA.Pit.reset(); if (NK) NK.reset(); if (LU) LU.reset(); S.area = null; S.link = null; S.going = null; S.locked = {}; S.floor = 0; S.me = null; S.fresh = true; flash = {}; clearDest(); close(); }

  // ahead：要不要先算外面一圈（測試用的假瀏覽器時鐘不會走，一幀會算滿一整塊，所以測試關掉）
  api = PA.Casino = { mapOpen: false, ahead: true, base: base, ground: ground, over: over, update: update, sync: sync, onEvent: onEvent, reset: reset, overlay: overlay, cardImg: cardImg, prompt: prompt, liftKey: liftKey, press: press, trace: trace, nav: reach, toggle: toggle, close: close, setDest: setDest, clearDest: clearDest, follow: follow, loadFloor: loadFloor, neon: neonText, on: on, playing: playing, state: S, debug: function () { return { chunks: count, early: early, frame: frameNo, avg: cost.n ? cost.ms / cost.n : 0, max: cost.max, clear: function () { cost = { n: 0, ms: 0, max: 0 }; } }; } };
})();
