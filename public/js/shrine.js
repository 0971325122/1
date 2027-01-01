/*
 * PIXEL ARENA - 山上的神社的畫面（V0.70，劇本用的地圖 shared/shrine.js；像素在 public/js/shrineart.js）
 *
 * 和 public/js/frontier.js（北境關隘）同一組名字，public/js/story.js 不用管現在是哪一張地圖：
 *   layer(map)、setLight(光線, 幾秒)、update(dt, now, { eye, self, ents, snap })、ground(…) 人的下面、over(…) 人的上面、covered(x, y)、reset()
 * 這一部才有的：
 *   set(kz)        伺服器送來的那一份（格式寫在 server/story-kannazuki.js 開頭）：黑泥、東西、供品、光、鈴、月光
 *   fx(種類, x, y, 參數)   一次性的影格（shrineart.js 的 FX）
 *   kaze(g, e, v, now)     玩家自己
 *   shot(…) / splat(…)     甩出去的黑泥、火星
 * 繪圖量：大的都畫一次存成離屏圖，每一幀只貼看得到的。
 */
(function () {
  'use strict';
  var PA = window.PA, T = 16, A = PA.ShrineArt, S = PA.Sprites, mk = S.mk, ctxOf = S.ctxOf, MAPD = PA.MAP_SHRINE, NONE = [];
  function canvas(P) { var c = mk(P.w, P.h), g = ctxOf(c), im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); c.ax = P.ax; c.ay = P.ay; return c; }
  var arts = {};
  function art(key, f) { var o = arts[key]; if (o === undefined) { var P = f(); o = arts[key] = P ? canvas(P) : null; } return o; }
  function put(g, c, x, y) { if (c) g.drawImage(c, Math.round(x) - c.ax, Math.round(y) - c.ay); }

  // ================================================================ 光線
  // out 屋外、inn 屋內的底色；lamp 燈多亮；glow 火光疊多少；leaf 落葉多少；mist 霧
  var LIGHTS = {
    morning: { out: [232, 226, 232], inn: [196, 178, 164], lamp: 0.3, glow: 0.2, leaf: 1, mist: 0.5 },
    day: { out: [255, 252, 244], inn: [212, 192, 172], lamp: 0.24, glow: 0.14, leaf: 1, mist: 0 },
    dusk: { out: [240, 168, 132], inn: [168, 126, 112], lamp: 0.72, glow: 0.42, leaf: 1.1, mist: 0.12 },
    night: { out: [64, 72, 118], inn: [112, 102, 128], lamp: 1, glow: 0.8, leaf: 0.7, mist: 0.2 },
    moon: { out: [96, 112, 166], inn: [104, 98, 130], lamp: 1, glow: 0.75, leaf: 0.7, mist: 0.16 },
    predawn: { out: [112, 112, 158], inn: [116, 108, 134], lamp: 0.9, glow: 0.6, leaf: 0.8, mist: 0.6 },
    dawn: { out: [250, 206, 184], inn: [196, 158, 142], lamp: 0.5, glow: 0.3, leaf: 1, mist: 0.55 }
  };
  var TINT = { toro: '#ffca84', candle: '#ffd49a', andon: '#ffc680', hearth: '#ffac66', paper: '#ff9a6a', street: '#e6efff', vend: '#dff0ff' }, HALO = { toro: 15, candle: 11, andon: 15, hearth: 17, paper: 18, street: 16, vend: 12 };
  var light = null, want = LIGHTS.day, lerpT = 0, lid = 'day';
  function setLight(id, sec) { want = LIGHTS[id] || LIGHTS.day; lid = id; lerpT = sec || 0; if (!light || !lerpT) light = { out: want.out.slice(), inn: want.inn.slice(), lamp: want.lamp, glow: want.glow, leaf: want.leaf, mist: want.mist }; }
  function mixLight(k) { for (var key in want) { if (typeof want[key] === 'number') light[key] += (want[key] - light[key]) * k; else for (var i = 0; i < 3; i++) light[key][i] += (want[key][i] - light[key][i]) * k; } }
  var glows = {};
  function glow(r, tint) { r = Math.round(r); var k = r + tint, o = glows[k]; if (o) return o; var c = A.rgb(tint), cv = mk(r * 2, r * 2), g = ctxOf(cv), im = g.createImageData(r * 2, r * 2), d = im.data, x, y; for (y = 0; y < r * 2; y++) for (x = 0; x < r * 2; x++) { var q = 1 - Math.hypot(x + 0.5 - r, y + 0.5 - r) / r, i = (y * r * 2 + x) * 4; if (q <= 0) continue; q = Math.min(1, Math.pow(q, 1.15) * 1.14); q = Math.floor(q * 13 + (((x + y) & 1) ? 0.62 : 0.2)) / 13; if (q <= 0) continue; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = Math.min(255, q * 255); } g.putImageData(im, 0, 0); return (glows[k] = cv); }
  function css(c) { return 'rgb(' + (c[0] | 0) + ',' + (c[1] | 0) + ',' + (c[2] | 0) + ')'; }

  // ================================================================ 每一張地圖準備一次
  var base = null, set = null, out = {}, kz = null, fxs = [], shots = {}, bells = {}, seen = { x: 0, y: 0 };
  function layer(map) { if (!base || base.src !== map) base = { src: map, canvas: canvas(A.paint(map)) }; return base.canvas; }
  function prepare(map) {
    if (set && set.map === map) return set; var i, r = S.rng(77);
    set = { map: map, tops: canvas(A.tops(map)), roofs: [], lamps: [], leaves: [], lm: null, shade: null };
    map.zones.forEach(function (z) { if (!z.roof) return; var P = A.roof(z.id, map), c = canvas(P); set.roofs.push({ z: z, c: c, x: P.x, y: P.y, a: 1 }); });
    for (i = 0; i < map.lamps.length; i++) { var l = map.lamps[i], q = { x: Math.round(l.x), y: Math.round(l.y), r: l.r, kind: l.kind, k: i * 1.7, roof: null }; set.roofs.forEach(function (o) { if (l.x > o.z.x && l.x < o.z.x + o.z.w && l.y > o.z.y && l.y < o.z.y + o.z.h) q.roof = o; }); set.lamps.push(q); }
    for (i = 0; i < 46; i++) set.leaves.push({ x: r() * 640, y: r() * 400, v: 9 + r() * 15, w: r() * 6.28, c: [A.C.maple, A.C.amber, A.C.gold][(r() * 3) | 0][2 + ((r() * 3) | 0)], p: 0.8 + r() * 0.4 });
    return set;
  }
  function inZone(z, x, y) { return x > z.x + 4 && x < z.x + z.w - 4 && y > z.y + 4 && y < z.y + z.h - 2; }
  function near(z, x, y) {                                   // 站在門口也看得到裡面
    if (inZone(z, x, y)) return true; if (z.id === 'hall') return Math.abs(x - 33.5 * T) < 48 && y > 46 * T && y < 48.6 * T || Math.abs(y - 39 * T) < 18 && (Math.abs(x - 24 * T) < 22 || Math.abs(x - 43 * T) < 22); return Math.abs(y - 39 * T) < 18 && Math.abs(x - 22 * T) < 20;
  }
  function dead(i) { return out[i] === 1; }

  function update(dt, now, st) {
    var map = PA.MAP; if (!map || map.theme !== 'shrine') return; var q = prepare(map), i, o;
    if (!light) setLight('day'); if (lerpT > 0) mixLight(Math.min(1, dt / lerpT * 2.2));
    if (st.eye) { seen.x = st.eye.x; seen.y = st.eye.y; }
    for (i = 0; i < q.roofs.length; i++) { o = q.roofs[i]; var to = st.eye && near(o.z, st.eye.x, st.eye.y) || st.self && near(o.z, st.self.x, st.self.y) ? 0 : 1; o.a += Math.max(-dt * 5, Math.min(dt * 4, to - o.a)); if (st.snap) o.a = to; }
    for (i = fxs.length - 1; i >= 0; i--) { o = fxs[i]; o.t += dt; if (o.t > o.n / o.fps) fxs.splice(i, 1); }
    for (i in shots) { o = shots[i]; o.t += dt; if (o.t * o.v > o.len + 14) delete shots[i]; }
    for (i in bells) if (now - bells[i] > 2.2) delete bells[i];
  }
  var FPS = { gust: 18, splash: 16, suck: 15, ring: 12, boom: 17, pop: 15, shard: 14, spark: 14, slam: 15, claw: 16, miracle: 12 }, LEN = { gust: 8, splash: 6, suck: 6, ring: 7, boom: 10, pop: 8, shard: 7, spark: 8, slam: 7, claw: 5, miracle: 16 };
  function fx(kind, x, y, a) { if (A.FX[kind] && fxs.length < 60) fxs.push({ kind: kind, x: x, y: y, a: a, t: 0, fps: FPS[kind], n: LEN[kind] }); }
  function frameOf(o) { var f = Math.min(o.n - 1, Math.floor(o.t * o.fps + 1e-4)), a = o.kind === 'gust' ? ((Math.round(o.a / (Math.PI / 8)) % 16) + 16) % 16 : (o.a || 0); return art('fx:' + o.kind + ':' + f + ':' + a, function () { return A.FX[o.kind](f, o.kind === 'gust' ? a * Math.PI / 8 : a); }); }

  function view(cam, w, h, x, y, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + w + m && y < cam.y + h + m; }
  // ================================================================ 人的下面
  function ground(g, cam, vw, vh, now) {
    var map = PA.MAP; if (!map || map.theme !== 'shrine') return; prepare(map); var i, o, k = kz || {}, f6 = Math.floor(now * 7), l;
    l = k.mu || NONE; for (i = 0; i < l.length; i++) { o = l[i]; if (view(cam, vw, vh, o[0], o[1], 16)) put(g, art('mud' + o[2] + ':' + ((f6 + i * 2) % 6 < 2 ? (f6 + i * 2) % 6 : 2), mudArt(o[2], (f6 + i * 2) % 6)), o[0], o[1]); }
    l = k.ln || NONE; for (i = 0; i < l.length; i++) beam(g, l[i], now);
    if (k.kg) circle(g, k.kg, now);
    l = k.of || NONE; for (i = 0; i < l.length; i++) { o = l[i]; put(g, art('dish' + o[0], dishArt(o[0])), o[1], o[2] + 2); if (o[0] === 'meat' && (f6 + i) % 9 < 4) { g.fillStyle = 'rgba(230,220,220,0.5)'; g.fillRect(o[1] - 1 + (f6 & 1), o[2] - 10 - (f6 % 5), 1, 3); } }
    l = k.ob || NONE; for (i = 0; i < l.length; i++) { o = l[i]; if (!view(cam, vw, vh, o[2], o[3], 24)) continue; var fr = o[1] === 'charm' ? f6 % 24 : (o[1] === 'seal' ? f6 % 4 : 0); g.fillStyle = 'rgba(12,10,20,0.3)'; g.fillRect(o[2] - 7, o[3] + 1, 14, 3); put(g, art('it' + o[1] + o[4] + ':' + (fr > 3 ? 0 : fr), itemArt(o[1], o[4], fr)), o[2], o[3]); }
    doors(g, map, cam, vw, vh, now);
  }
  function mudArt(r, f) { return function () { return A.mud(r, f); }; } function dishArt(k) { return function () { return A.dish(k); }; } function itemArt(k, b, f) { return function () { return A.item(k, b, f); }; }
  // 門口的繩子和符（map.doors 關著的時候）
  function doors(g, map, cam, vw, vh, now) {
    for (var i = 0; i < map.doors.length; i++) { var d = map.doors[i]; if (d.open || !view(cam, vw, vh, d.x + d.w / 2, d.y, 60)) continue; var f = Math.floor(now * 8), x, n; for (x = 0; x < d.w; x++) { n = (x * 3 + f) % 11; g.fillStyle = n < 2 ? '#f6ffff' : (n < 6 ? '#8fe0ec' : '#3f9db4'); g.fillRect(d.x + x, d.y + 3 + Math.round(Math.sin(x * 0.3 + now * 3) * 1.2), 1, 2); } for (x = 8; x < d.w - 4; x += 14) { n = (Math.floor(now * 5) + x) & 3; g.fillStyle = '#17131c'; g.fillRect(d.x + x - 1, d.y + 4, 8, 12 + (n & 1)); g.fillStyle = '#f2ecdc'; g.fillRect(d.x + x, d.y + 5, 6, 10 + (n & 1)); g.fillStyle = '#b3242c'; g.fillRect(d.x + x + 2, d.y + 7, 2, 6); } }
  }
  // 神樂：中央那一圈（站進去會被淨化）
  function circle(g, c, now) { var n = Math.round(c[2] * 6.3), i, f = Math.floor(now * 12); for (i = 0; i < n; i++) { var a = i / n * 6.2832, k = (i + f) % 12; if (k > 8) continue; g.fillStyle = k < 2 ? '#ffffff' : (k < 5 ? '#f6e09a' : 'rgba(216,172,78,0.75)'); g.fillRect(Math.round(c[0] + Math.cos(a) * c[2]), Math.round(c[1] + Math.sin(a) * c[2]), 1, 1); if (k < 5) g.fillRect(Math.round(c[0] + Math.cos(a) * (c[2] - 3)), Math.round(c[1] + Math.sin(a) * (c[2] - 3)), 1, 1); } for (i = 0; i < 10; i++) { a = i * 0.6283 + now * 0.9; var r = c[2] * (0.3 + 0.6 * ((now * 0.5 + i * 0.37) % 1)); g.fillStyle = '#fff6cf'; g.fillRect(Math.round(c[0] + Math.cos(a) * r), Math.round(c[1] + Math.sin(a) * r), 1, 1); } }
  /*
   * 一道光（鏡子反射的、她的視線）：一條一條的射線，碰到牆和柱子就停，網點畫出明暗（不是半透明的漸層）
   * b = [種類, x, y, 角度, 多長, 半個張角, 還在聚]
   */
  function beam(g, b, now) {
    var n = Math.max(12, Math.round(b[4] * b[5] * 2 * 0.5)), i, kind = b[0], f = Math.floor(now * 10), map = PA.MAP, wait = b[6];
    for (i = 0; i <= n; i++) {
      var a = b[3] - b[5] + b[5] * 2 * i / n, c = Math.cos(a), s = Math.sin(a), hit = map.raycast(b[1], b[2], b[1] + c * b[4], b[2] + s * b[4]), L = hit ? Math.hypot(hit.x - b[1], hit.y - b[2]) : b[4], edge = i === 0 || i === n, d;
      for (d = 8 + (i * 5) % 3; d < L; d += edge ? 2 : 3) {
        var k = (i * 7 + Math.floor(d / 3) * 3 + f) % 9; if (!edge && (wait ? k > 1 : k > (d / b[4] > 0.66 ? 3 : 5))) continue;
        g.fillStyle = kind === 1 ? (edge || k < 2 ? 'rgba(255,255,255,0.85)' : 'rgba(190,226,238,0.5)') : (edge || k < 2 ? 'rgba(255,236,190,0.92)' : 'rgba(255,120,70,0.56)'); g.fillRect(Math.round(b[1] + c * d), Math.round(b[2] + s * d), 1, 1);
      }
    }
  }

  // ================================================================ 人的上面
  function over(g, cam, vw, vh, now) {
    var map = PA.MAP; if (!map || map.theme !== 'shrine') return; var q = prepare(map), i, o, k = kz || {}, l;
    for (i in shots) { o = shots[i]; var d = Math.min(o.len, o.t * o.v), x = o.x + o.c * d, y = o.y + o.s * d, n; if (o.fire) { g.fillStyle = '#8a3a12'; g.fillRect(Math.round(x) - 3, Math.round(y) - 3, 6, 6); g.fillStyle = '#f0872e'; g.fillRect(Math.round(x) - 2, Math.round(y) - 3, 4, 5); g.fillStyle = '#fff0b8'; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 2); for (n = 1; n < 5; n++) { g.fillStyle = n < 3 ? '#e0702a' : '#8a3a12'; g.fillRect(Math.round(x - o.c * n * 3 + Math.sin(now * 30 + n) * 1.2), Math.round(y - o.s * n * 3 + Math.cos(now * 27 + n)), 2, 2); } } else { for (n = 4; n >= 0; n--) { g.fillStyle = n ? '#2c2633' : '#17131c'; var z = 5 - n; g.fillRect(Math.round(x - o.c * n * 3.4 - z / 2), Math.round(y - o.s * n * 3.4 - z / 2 - Math.sin(Math.min(1, d / o.len) * 3.1) * 5), z, z); } g.fillStyle = '#8f84a6'; g.fillRect(Math.round(x) - 1, Math.round(y - Math.sin(Math.min(1, d / o.len) * 3.1) * 5) - 2, 1, 1); } }
    for (i = 0; i < fxs.length; i++) if (view(cam, vw, vh, fxs[i].x, fxs[i].y, 110)) put(g, frameOf(fxs[i]), fxs[i].x, fxs[i].y);
    bell(g, MAPD.SPOT.suzu[0] * T, MAPD.SPOT.suzu[1] * T, now, 'suzu', k.rg); l = k.bl || NONE; for (i = 0; i < l.length; i++) bell(g, l[i][0], l[i][1], now, 'b' + i, 0);
    var X = Math.max(0, Math.floor(cam.x)), Y = Math.max(0, Math.floor(cam.y)), W = Math.min(map.PW - X, vw + 1), H = Math.min(map.PH - Y, vh + 1); if (W > 0 && H > 0) g.drawImage(q.tops, X, Y, W, H, X, Y, W, H);
    for (i = 0; i < q.roofs.length; i++) { o = q.roofs[i]; if (o.a <= 0.01 || o.x > cam.x + vw || o.y > cam.y + vh || o.x + o.c.width < cam.x || o.y + o.c.height < cam.y) continue; g.globalAlpha = Math.ceil(o.a * 6) / 6; g.drawImage(o.c, o.x, o.y); } g.globalAlpha = 1;
    lighting(g, cam, vw, vh, now, q); air(g, cam, vw, vh, now, q);
  }
  function bell(g, x, y, now, id, call) { var t = bells[id] === undefined ? 9 : now - bells[id], f = t < 1.9 ? 1 + Math.floor(t * 9) % 6 : 0, small = id !== 'suzu'; if (small && PA.MAP && f === 0 && Math.floor(now * 2 + x) % 17 === 0) f = 1; var r = roofA('hall'); if (!small && r > 0.5) return; put(g, art('bell' + f + small, function () { return A.bell(f, small); }), x, y - 6); if (call && Math.floor(now * 5) & 1) { g.fillStyle = '#fff6cf'; for (var i = 0; i < 8; i++) g.fillRect(Math.round(x + Math.cos(i * 0.785) * 15), Math.round(y + Math.sin(i * 0.785) * 13), 2, 2); } }
  function roofA(id) { for (var i = 0; set && i < set.roofs.length; i++) if (set.roofs[i].z.id === id) return set.roofs[i].a; return 1; }
  function covered(x, y) { for (var i = 0; set && i < set.roofs.length; i++) { var r = set.roofs[i], z = r.z; if (r.a > 0.5 && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return true; } return false; }

  // 照不到光的地方（一格 4 像素，一次算好）暗一階
  function shadeMap(q) {
    if (q.shade) return q.shade; var map = q.map, W = map.PW >> 2, H = map.PH >> 2, c = mk(W, H), g = ctxOf(c), im = g.createImageData(W, H), d = im.data, x, y; for (y = 0; y < H; y++) for (x = 0; x < W; x++) if (MAPD.shaded(map, x * 4 + 2, y * 4 + 2)) { var i = (y * W + x) * 4; d[i] = 46; d[i + 1] = 50; d[i + 2] = 92; d[i + 3] = 168; } g.putImageData(im, 0, 0); return (q.shade = c);
  }
  function lighting(g, cam, vw, vh, now, q) {
    var L = q.lm, i, o, r, z, G; if (!L || L.width !== vw || L.height !== vh) { L = q.lm = mk(vw, vh); q.lg = ctxOf(L); } G = q.lg; G.imageSmoothingEnabled = false; G.globalCompositeOperation = 'source-over'; G.globalAlpha = 1; G.fillStyle = css(light.out); G.fillRect(0, 0, vw, vh);
    if (kz && kz.mo) { G.drawImage(shadeMap(q), 0, 0, q.map.PW >> 2, q.map.PH >> 2, -Math.floor(cam.x), -Math.floor(cam.y), q.map.PW, q.map.PH); }
    function lampAt(o, clip) { var rr = Math.round(o.r), im = glow(rr, TINT[o.kind] || '#ffd19a'), fl = o.kind === 'street' || o.kind === 'vend' ? 1 : 0.9 + 0.06 * Math.sin(now * 8 + o.k * 3) + 0.05 * Math.sin(now * 21 + o.k); G.globalAlpha = Math.max(0, Math.min(1, light.lamp * fl)); if (clip) { G.save(); G.beginPath(); G.rect(clip.z.x - cam.x, clip.z.y - cam.y, clip.z.w, clip.z.h); G.clip(); } G.drawImage(im, Math.round(o.x - rr - cam.x), Math.round(o.y - rr - cam.y)); if (clip) G.restore(); }
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (!o.roof && !dead(i) && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o); }
    for (i = 0; i < q.roofs.length; i++) { r = q.roofs[i]; if (r.a > 0.98) continue; z = r.z; G.globalAlpha = 1 - r.a; G.fillStyle = css(light.inn); G.fillRect(Math.round(z.x - cam.x), Math.round(z.y - cam.y), z.w, z.h); }
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (o.roof && o.roof.a < 0.5 && !dead(i) && view(cam, vw, vh, o.x, o.y, o.r)) lampAt(o, o.roof); }
    var ob = kz && kz.ob || NONE; for (i = 0; i < ob.length; i++) if (ob[i][1] === 'seal' && !ob[i][4]) lampAt({ x: ob[i][2], y: ob[i][3] - 5, r: 46, kind: 'street', k: i });
    for (i in shots) if (shots[i].fire) lampAt({ x: shots[i].x + shots[i].c * shots[i].t * shots[i].v, y: shots[i].y + shots[i].s * shots[i].t * shots[i].v, r: 34, kind: 'hearth', k: 2 });
    G.globalAlpha = 1; g.save(); g.globalCompositeOperation = 'multiply'; g.drawImage(L, cam.x, cam.y); g.globalCompositeOperation = 'lighter';
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (dead(i) || (o.roof && o.roof.a > 0.5) || !view(cam, vw, vh, o.x, o.y, 24)) continue; var h = HALO[o.kind] || 12; g.globalAlpha = light.glow * (0.36 + 0.05 * Math.sin(now * 10 + o.k * 2)); g.drawImage(glow(h, TINT[o.kind] || '#ffd19a'), o.x - h, o.y - h); } g.restore();
    for (i = 0; i < q.lamps.length; i++) { o = q.lamps[i]; if (dead(i) || (o.roof && o.roof.a > 0.5) || o.kind === 'street' || o.kind === 'vend' || !view(cam, vw, vh, o.x, o.y, 12)) continue; var f = Math.floor(now * 9 + o.k) & 3, up = o.kind === 'candle' ? 5 : 1; g.fillStyle = '#f0872e'; g.fillRect(o.x - 1, o.y - up - (f & 1), 3, 4); g.fillStyle = '#fff0b8'; g.fillRect(o.x, o.y - up + 1 - (f === 2 ? 1 : 0), 1, 2); }
  }
  // 落葉、晨霧
  function air(g, cam, vw, vh, now, q) {
    var W = vw + 40, H = vh + 40, i, f, ins = NONE, n = Math.round(q.leaves.length * light.leaf); for (i = 0; i < q.roofs.length; i++) if (q.roofs[i].a < 0.5) ins = ins.concat([q.roofs[i].z]);
    for (i = 0; i < n && i < q.leaves.length; i++) { f = q.leaves[i]; var x = f.x - now * 11 * f.p + Math.sin(now * 1.3 + f.w) * 9 - cam.x * f.p, y = f.y + now * f.v - cam.y * f.p; x = ((x % W) + W) % W - 20 + cam.x; y = ((y % H) + H) % H - 20 + cam.y; if (ins.some(function (z) { return inZone(z, x, y); })) continue; g.fillStyle = f.c; var t = Math.floor(now * 4 + f.w * 3) & 3; if (t === 0) g.fillRect(Math.round(x), Math.round(y), 2, 1); else if (t === 2) g.fillRect(Math.round(x), Math.round(y), 1, 2); else { g.fillRect(Math.round(x), Math.round(y), 1, 1); g.fillRect(Math.round(x) + 1, Math.round(y) + 1, 1, 1); } }
    if (light.mist > 0.04 && !ins.length) { var m = mist(); g.globalAlpha = light.mist * 0.5; for (i = 0; i < 2; i++) { x = -(((now * (i ? 6 : -4) + cam.x * 0.3) % 256) + 256) % 256; for (; x < vw; x += 256) for (y = -60 + i * 70 - (cam.y * 0.2) % 60; y < vh; y += 150) g.drawImage(m, Math.round(x + cam.x), Math.round(y + cam.y)); } g.globalAlpha = 1; }
  }
  var mistC = null;
  function mist() { if (mistC) return mistC; var W = 256, H = 96, c = mistC = mk(W, H), g = ctxOf(c), im = g.createImageData(W, H), d = im.data, x, y; for (y = 0; y < H; y++) for (x = 0; x < W; x++) { var k = x / W, n = (A.vn(x / 34, y / 15) * 0.7 + A.vn(x / 13, y / 7) * 0.3) * (1 - k) + (A.vn((x - W) / 34, y / 15) * 0.7 + A.vn((x - W) / 13, y / 7) * 0.3) * k, v = (n - 0.44) * 2.6 * Math.sin(y / H * Math.PI), i = (y * W + x) * 4; v = Math.floor(v * 5 + (((x + y) & 1) ? 0.6 : 0.2)) / 5; if (v <= 0) continue; d[i] = 226; d[i + 1] = 228; d[i + 2] = 240; d[i + 3] = Math.min(190, v * 210); } g.putImageData(im, 0, 0); return c; }

  // ================================================================ 玩家自己
  function kaze(g, e, v, now) {
    var f = Math.floor(now * 11) % A.KAZE, x = Math.round(e.x), y = Math.round(e.y), k = kz || {}, moonlit = k.mo && !MAPD.shaded(PA.MAP, e.x, e.y), fast = v && v.moving, hurt = v && now - (v.kzHurt || -9) < 0.35;
    if (moonlit) put(g, art('shade' + f, function () { return A.shade(f); }), x, y + 3); else { g.fillStyle = 'rgba(10,8,18,0.28)'; g.fillRect(x - 6, y + 7, 13, 3); }
    var sh = hurt ? Math.round(Math.sin(now * 90) * 2) : 0; put(g, art('kaze' + f + (fast ? 1 : 0), function () { return A.kaze(f, fast, false); }), x + sh, y - 2 - (Math.floor(now * 3) & 1));
    if (hurt && Math.floor(now * 30) & 1) { g.fillStyle = '#fff6cf'; for (var i = 0; i < 6; i++) g.fillRect(x + Math.round(Math.cos(i + now * 20) * 9), y + Math.round(Math.sin(i * 2 + now * 20) * 8), 2, 2); }
  }

  PA.Shrine = {
    LIGHTS: LIGHTS, layer: layer, prepare: prepare, setLight: setLight, light: function () { return light; }, lightId: function () { return lid; }, update: update, ground: ground, over: over, covered: covered, kaze: kaze,
    set: function (o) { kz = o || null; }, fx: fx,
    shot: function (id, x, y, a, len, fire) { shots[id] = { x: x, y: y, c: Math.cos(a), s: Math.sin(a), len: len, v: fire ? 96 : 250, t: 0, fire: !!fire }; }, endShot: function (id) { delete shots[id]; },
    swing: function (id, now) { bells[id] = now; }, swingAt: function (x, y, now) { var l = kz && kz.bl || NONE, i; for (i = 0; i < l.length; i++) if (Math.abs(l[i][0] - x) < 3 && Math.abs(l[i][1] - y) < 3) bells['b' + i] = now; },
    setStage: function () {}, setFaces: function () {}, setFeet: function () {}, setOut: function (l) { out = {}; (l || NONE).forEach(function (i) { out[i] = 1; }); }, isOut: dead, stage: function () { return 1; },
    puff: function (x, y) { fx('shard', x, y); }, flare: function (x, y) { fx('spark', x, y); }, splinter: function (x, y) { fx('shard', x, y); }, trail: function () {}, mark: function () {}, gleam: function () {}, prints: 0,
    reset: function () { kz = null; fxs = []; shots = {}; bells = {}; out = {}; }, debug: function () { var o = {}; if (set) set.roofs.forEach(function (r) { o[r.z.id] = r.a; }); return { roofs: o, fx: fxs.length, light: lid, shots: Object.keys(shots).length }; }
  };
})();
