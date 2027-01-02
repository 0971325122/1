/*
 * PIXEL ARENA - 角色「環繞世界之蛇」的畫面（V0.19）：姿勢、盤蛇影子、踹、撞牆、巨尾、範圍圈、鱗片碎片、倒下
 *
 * 伺服器的事件、快照格式寫在 server/serpent.js 開頭；這裡只管畫面和聲音，判定都在伺服器。
 * 角色圖和盤蛇影子是 public/js/serpent.js（PA.Serpent），巨尾、地裂、水花的影格是 public/js/tailart.js（PA.TailArt）——那兩個檔只算像素。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Leviathan：
 *   render.js   tallPose() → pose()；liftOf() → lift()；draw() 的地面層 drawGround()、最上層 drawTop()；屍體 → corpse()
 *   game.js     wt / wk 事件 → onEvent()；onHit() → onHit()、鱗片被打掉 → scales()；swingFx() → swing()；frameBody() → update()；resetWorld → reset()
 *   hud.js      bar()：鱗片條（護甲）
 *
 * 影格第一次要用才算、貼到自己的小畫布上存起來（最多 KEEP 張，最久沒用的先丟）。巨尾一格大約 3 ~ 6 毫秒，所以：
 *   有 Worker 就在背景執行緒算（影子出現的那 0.5 秒足夠把整條尾巴算完），還沒好就先沿用上一格；
 *   沒有 Worker 就在主執行緒算，一幀最多花 SPEND 毫秒，裝置太慢時自動隔一格算一格。
 * 每個進入點都包了 guard()：出錯只記一次、不往外丟。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, W = PA.WEAPONS, FL = CFG.FL, C = PA.CHARACTERS, SP = PA.Serpent, TA = PA.TailArt, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  function Audio() { return PA.Audio; }
  var TAU = Math.PI * 2, F = TA.F, IX = PA.weaponConfig.index, TAIL = W[IX.worldtail], K = TAIL.tail, LEAD = K.delay + K.rise + K.fall;
  var TEAL = ['#0f4a50', '#187a74', '#2bab98', '#62dcbf', '#b8f8e0'], NAVY = ['#0b1534', '#1b3672', '#2d549c', '#6f9ad8'], DUST = ['#544840', '#776655', '#9c8871', '#c4b092'];
  var DROP = F.HOLD - 1 - F.FALL, HOLD_T = 0.07, SINK_T = 0.07, KEEP = 84, SPEND = 4, BITS = 220;

  var errSeen = {}, calls = {}, tails = [], bits = [], kicks = [], bangs = [], nowT = 0, myShot = -9, spent = 0, stat = { made: 0, late: 0, slow: 0, worker: false };
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'scale' 鱗片與水花
  function isSerpent(cdef) { return !!cdef && !!cdef.look && cdef.look.head === 'serpent' && !!cdef.look.tall; }
  function hash(a, b) { return TA.hash(a, b, 1); }
  /*
   * 站立圖（試做，serpentstand.js：正面、背面、側面 256×256；設定「環繞世界之蛇的角色圖」選俯視就整套不用）：
   *   stand() 現在是不是用站立圖；standOf(角色) 這個角色要不要照站立圖處理；row() 現在該用 8 個方向的哪一個
   */
  var SS = PA.SerpentStand;
  function stand() { return !!SS && !!SP && PA.Settings.data.serpentView !== 'top'; }
  function standOf(cdef) { return stand() && isSerpent(cdef); }
  function row(e, v) { return (v.lvD = SS.turn(e.aim, v.lvD)); }

  // ---------------------------------------------------------------- 影格的庫存
  var store = {}, order = [], asked = {}, avg = 0, worker = null, dead = false;
  function canvasOf(w, h, data) { var c = document.createElement('canvas'), g, im; c.width = w; c.height = h; g = c.getContext('2d'); im = g.createImageData(w, h); im.data.set(data); g.putImageData(im, 0, 0); return c; }
  function keep(key, T) {
    var o = { c: canvasOf(T.w, T.h, T.data), x: T.x, y: T.y, gc: T.ground ? canvasOf(T.gw, T.gh, T.ground) : null, gx: T.gx, gy: T.gy, used: nowT };
    store[key] = o; order.push(key); delete asked[key]; stat.made++;
    if (order.length > KEEP) { var bi = 0; for (var i = 1; i < order.length; i++) if (store[order[i]].used < store[order[bi]].used) bi = i; delete store[order[bi]]; order.splice(bi, 1); }
    return o;
  }
  function help() {
    if (worker || dead || typeof window.Worker !== 'function') return worker;
    try {
      worker = new window.Worker(PA.asset ? PA.asset('/js/tailart.js') : '/js/tailart.js'); stat.worker = true;
      worker.onmessage = function (m) { if (asked[m.data.key]) keep(m.data.key, m.data.T); };
      worker.onerror = function () { dead = true; worker = null; stat.worker = false; asked = {}; };
    } catch (e) { dead = true; worker = null; }
    return worker;
  }
  // 拿一格：有就給；沒有就請背景執行緒算（或趁這一幀還有時間自己算），還沒好回 null
  function frame(fn, args, must) {
    var key = fn + args.join(','), o = store[key], t0, ms;
    if (o) { o.used = nowT; return o; }
    if (help()) { if (!asked[key]) { asked[key] = 1; worker.postMessage({ key: key, fn: fn, args: args }); } if (!must) return null; }
    else if (spent > SPEND && !must) return null;
    t0 = performance.now(); o = keep(key, TA[fn].apply(TA, args)); ms = performance.now() - t0; spent += ms; avg = avg ? avg * 0.8 + ms * 0.2 : ms;
    return o;
  }
  // 背景執行緒叫了一陣子都沒回應（被擋下來之類的）：改在主執行緒算
  function watch(dt) { if (!worker || stat.made > 3) return; for (var k in asked) { stat.wait = (stat.wait || 0) + dt; if (stat.wait > 1.5) { dead = true; worker.terminate(); worker = null; stat.worker = false; asked = {}; } return; } }
  function blit(g, o, x, y) { g.drawImage(o.c, Math.round(x + o.x), Math.round(y + o.y)); }

  // ---------------------------------------------------------------- 角色圖的姿勢
  var PS = { t: 0, moving: false, phase: 0, kick: null, point: null, fall: null }, PSK = { left: false, k: 0 };
  function pose(e, v, now) {
    if (!SP) return -1;
    var sw = W[v.swingW], st = now - v.swingT, tot, pt = v.lvPoint === undefined ? -1 : now - v.lvPoint;
    if (v.moving) v.lvMv = now;
    PS.t = now + (v.idle || 0); PS.moving = v.lvMv !== undefined && now - v.lvMv >= 0 && now - v.lvMv < 0.09; PS.phase = v.walk || 0; PS.kick = null; PS.point = null; PS.fall = null;
    if (sw && sw.wallSlam && st >= 0) { tot = sw.windup + sw.active + 0.16; if (st < tot) { PSK.left = !!(v.swingStep & 1); PSK.k = st / tot; PS.kick = PSK; } }
    if (!PS.kick && pt >= 0 && pt < 0.5) PS.point = pt;
    if (!stand()) return SP.pick(PS);
    var fa = row(e, v) * TAU / 8, dx = v.lvX === undefined ? 0 : e.x - v.lvX, dy = v.lvX === undefined ? 0 : e.y - v.lvY, ht = now - v.hurtT;
    if (v.lvX === undefined || Math.abs(dx) + Math.abs(dy) > 0.3) { if (dx || dy) v.lvBack = dx * Math.cos(fa) + dy * Math.sin(fa) < -0.05; v.lvX = e.x; v.lvY = e.y; }      // 往背後的方向走：腳步倒著播
    if (ht >= 0 && ht < 0.05 && v.hurtPow >= 0.75 && !(now - v.lvH < 0.6)) v.lvH = now;      // 挨打的動作：連續中彈時每 0.6 秒最多做一次，才不會一直僵著
    PS.back = !!v.lvBack; PS.hurt = v.lvH === undefined ? null : now - v.lvH; if (PS.hurt !== null && (PS.hurt < 0 || (PS.moving && PS.hurt > 0.14))) PS.hurt = null;
    return SS.pick(PS);
  }
  // 場上有沒有要用站立圖畫的人（有的話 game.js 會把畫布的解析度提高）
  function wantHi(ents, dead, dn) {
    var i; if (!stand()) return false;
    for (i = 0; i < ents.length; i++) if (isSerpent(C.at(ents[i].ch || 0))) { PA.Sprites.char(0, ents[i].ch); if (ents[i].alive) return true; }      // 還沒重生就先開始準備圖
    for (i = 0; dead && i < dn; i++) if (isSerpent(C.at(dead[i].ch || 0))) return true;
    return false;
  }
  function lift(e) { return stand() ? (e && ((e.fl & FL.DOWN) || (PA.Guise && PA.Guise.toppled(e))) ? 6 : SS.LIFT) : (SP ? SP.LIFT : 7); }
  // 站立圖的腳邊：一片尖尖的鱗片指著真正瞄準的方向（360 度都準；身體只有 8 個方向，靠它看得出準確的角度）
  function aimImg(q, me) {
    var key = 'a' + q + (me ? 'm' : ''); if (small[key]) return small[key];
    return (small[key] = sq(17, function (set) {
      var a = q * TAU / 48, c = Math.cos(a), s = Math.sin(a), x, y;
      for (y = 0; y < 17; y++) for (x = 0; x < 17; x++) { var dx = x - 8, dy = y - 8, u = dx * c + dy * s, w = Math.abs(-dx * s + dy * c), hw = u > 0 ? 3.4 * (1 - u / 6.6) : 3.4 * (1 + u / 3.2); if (u > 6.4 || u < -3 || w > hw + 0.35) continue; set(x, y, w > hw - 0.75 || u > 5 ? NAVY[0] : (w < 0.6 ? (me ? TEAL[4] : TEAL[3]) : (me ? TEAL[3] : TEAL[1]))); }
    }));
  }
  // 被壓制、被撲倒：躺在地上的那一格，微微掙扎
  function downed(g, e, v, now, x, y, ch) {
    if (!ch || !ch.stand) return false;
    var d = row(e, v), f, hx, ht = now - v.hurtT, hit = ht >= 0 && ht < 0.12, p = hit ? SS.POSE.FALL + 3 : SS.POSE.FALL + 4 + (Math.floor(now * 7 + e.id) % 5 === 0 ? 1 : 0), i;
    f = ch.frame(d, p); hx = x - ch.ax + f.head[0]; ch.blit(g, f, x + (hit ? Math.round(Math.cos(v.hurtDir) * 2) : 0), y - 2, ht >= 0 && ht < 0.07 ? ch.white(f) : null);
    g.fillStyle = '#f2c037'; for (i = 0; i < 3; i++) { var an = now * 9 + i * 2.094; g.fillRect(Math.round(hx + Math.cos(an) * 7), Math.round(y - ch.ay + f.head[1] - 12 + Math.sin(an) * 2), 1, 1); }
    return true;
  }

  // 腳下的影子：一條盤起來的巨蛇，12 格，一直慢慢蠕動，走路時快一點；頭朝著她面向的那一邊
  var COILS = {};
  function coilImg(dir, f) {
    var st = stand(), key = dir * 16 + f + (st ? 'b' : ''), c = COILS[key], k, d, i, v;
    if (c) return c;
    k = st ? SP.coil(dir, f, 1, 0.72) : SP.coil(dir, f); d = new Uint8ClampedArray(k.n * k.n * 4);
    for (i = 0; i < k.a.length; i++) { v = k.a[i]; if (!v) continue; d[i * 4] = v === 3 ? 87 : 7; d[i * 4 + 1] = v === 3 ? 216 : 13; d[i * 4 + 2] = v === 3 ? 192 : 34; d[i * 4 + 3] = v === 3 ? 190 : (v === 1 ? 84 : 150); }
    return (COILS[key] = canvasOf(k.n, k.n, d));
  }
  function coilOf(g, e, v, now) {
    if (v.lvC === undefined) { v.lvC = Math.random() * 12; v.lvCT = now; help(); }
    v.lvC = (v.lvC + Math.min(0.1, Math.max(0, now - v.lvCT)) * (v.lvMv !== undefined && now - v.lvMv < 0.12 ? 11 : 5)) % 12; v.lvCT = now;
    var dir = ((Math.round(e.aim / (TAU / 8)) % 8) + 8) % 8, I = coilImg(dir, Math.floor(v.lvC));
    var sd = stand(); g.drawImage(I, Math.round(e.x) - (I.width >> 1), Math.round(e.y) - (I.height >> 1) + (sd ? SS.FOOT - 2 : 5));
    if (sd) mid(g, aimImg(dirQ(e.aim, 48), !!e.me), e.x + Math.cos(e.aim) * 27, e.y + SS.FOOT - 2 + Math.sin(e.aim) * 22);
  }

  // ---------------------------------------------------------------- 踹：一道往前推出去的青綠弧（24 個方向 × 5 格）、撞牆的裂痕（4 格）
  function sq(n, draw) {
    var d = new Uint8ClampedArray(n * n * 4), set = function (x, y, c) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= n || y >= n) return; var i = (y * n + x) * 4, v = parseInt(c.substr(1), 16); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; d[i + 3] = 255; };
    draw(set); return canvasOf(n, n, d);
  }
  var small = {};
  function kickImg(q, f, z) {                            // z = 放大幾倍（站立的角色圖比較大）
    var key = 'k' + q + ',' + f + ',' + z; if (small[key]) return small[key];
    return (small[key] = sq(Math.round(92 * z), function (dot) {
      var o0 = Math.round(92 * z) / 2 - 46, set = z === 1 ? dot : function (x, y, c) { x = 46 + o0 + (x - 46) * z; y = 46 + o0 + (y - 46) * z; dot(x, y, c); dot(x + 1, y, c); dot(x, y + 1, c); };
      var a = q * TAU / 24, k, u, r, w, i;
      for (k = 0; k < 3; k++) {                          // 三層越推越遠的月牙，越後面越碎
        r = [16, 25, 32, 36, 39][f] - k * (3 + f); w = [0.5, 0.75, 0.85, 0.9, 0.95][f] - k * 0.13;
        for (i = -40; i <= 40; i++) {
          u = i / 40; if (f > 2 && hash(i + 50 + k * 90, f) < (f - 2) * 0.33) continue;
          var th = (k === 0 ? 3 : 1.5) * (1 - u * u) * (f < 3 ? 1 : 0.5), t;
          for (t = 0; t <= th; t += 0.7) set(46 + Math.cos(a + u * w) * (r - t - u * u * 5), 46 + Math.sin(a + u * w) * (r - t - u * u * 5), k === 0 ? (t < 1 ? '#f4fff4' : TEAL[4]) : TEAL[4 - k - (f > 2 ? 1 : 0)]);
        }
      }
      for (i = 0; i < 9; i++) { var b = a + (hash(i, 3) - 0.5) * 1.3, r0 = 14 + f * 6 + hash(i, 4) * 6; if (f < 4 || i % 2) for (k = 0; k < 5 - f; k++) set(46 + Math.cos(b) * (r0 + k), 46 + Math.sin(b) * (r0 + k), i % 3 ? TEAL[3] : '#ffffff'); }
    }));
  }
  function bangImg(q, f) {
    var key = 'b' + q + ',' + f; if (small[key]) return small[key];
    return (small[key] = sq(76, function (set) {
      var a = q * TAU / 24, i, j, k, L, x, y, b;
      for (i = 0; i < 13; i++) {                         // 沿著牆面往兩旁裂開的縫
        b = a + Math.PI / 2 * (i % 2 ? 1 : -1) + (hash(i, 6) - 0.5) * 2.5; L = (10 + hash(i, 7) * 21) * [0.45, 0.85, 1, 1][f]; x = 38; y = 38;
        for (j = 0; j < L; j++) { b += (hash(i * 40 + (j >> 2), 8) - 0.5) * 0.5; x += Math.cos(b); y += Math.sin(b); if (f === 3 && (j + i) % 3 === 0) continue; set(x, y, '#0a0c16'); if (j < L * 0.5) set(x + 1, y, '#0a0c16'); if (f < 2 && j % 2) set(x, y - 1, DUST[3]); }
      }
      if (f < 2) for (i = 0; i < 12; i++) { b = i / 12 * TAU; L = (f ? 21 : 13) * (i % 2 ? 0.6 : 1); for (k = f ? 9 : 2; k < L; k++) { set(38 + Math.cos(b) * k, 38 + Math.sin(b) * k, k < L * 0.6 ? '#ffffff' : TEAL[4]); } }
    }));
  }

  // ---------------------------------------------------------------- 粒子：鱗片碎片、水滴、土塊
  // kind 0 = 一點、1 = 鱗片（翻面：每幾格換一個形狀）
  var CHIP = [['.#.', '###', '.#.'], ['##.', '.##', '...'], ['.#.', '.#.', '.#.'], ['.##', '##.', '...']];
  function bit(x, y, vx, vy, vz, dur, col, size, kind) { if (bits.length < BITS && seen(x, y)) bits.push({ x: x, y: y, z: 2, vx: vx, vy: vy, vz: vz, t: 0, dur: dur, c: col, s: size || 1, k: kind || 0, r: (Math.random() * 4) | 0 }); }
  function burst(x, y, n, speed, up, pal, kind, dir, spread) {
    for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.3, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, up * rnd(0.4, 1), rnd(0.35, 0.75), pal[(Math.random() * pal.length) | 0], Math.random() < 0.35 ? 2 : 1, kind); }
  }
  // 鱗片被打掉幾點護甲：掉幾片
  function scales(x, y, dir, n) { burst(x, y, Math.min(9, 2 + Math.round(n / 9)), 95, 70, TEAL.slice(1), 1, dir, 1.1); if (Audio()) Audio().play('scalebreak', x, y, n); }

  // ---------------------------------------------------------------- 巨尾
  // 砸下前後第幾秒該是第幾格；-1 = 還沒出來、99 = 已經沉下去了
  function tailFrame(t) {
    var a = t - LEAD;
    if (t < K.delay) return -1;
    if (a < 0) return t < K.delay + K.rise ? Math.min(F.FALL - 1, Math.floor((t - K.delay) / K.rise * F.FALL)) : F.FALL + Math.min(DROP - 1, Math.floor((t - K.delay - K.rise) / K.fall * DROP));
    if (a < 0.05) return F.HOLD - 1;
    a -= 0.05; if (a < 4 * HOLD_T) return F.HOLD + Math.floor(a / HOLD_T);
    a = Math.floor((a - 4 * HOLD_T) / SINK_T); return a < F.N - F.SINK ? F.SINK + a : 99;
  }
  function stride() { return !worker && avg > 11 ? 2 : 1; }      // 沒有背景執行緒、裝置又慢：隔一格算一格
  function tailImg(o, f) { var s = stride(), I; if (s > 1 && f !== F.HOLD - 1) f -= f % s; I = frame('tail', [o.d, f]); if (I) o.last = I; else if (o.last) stat.late++; return I || o.last || null; }
  // 趁影子出現的那段時間把整條尾巴先算好
  function ahead(o) {
    if (o.next >= F.N) return;
    if (worker) { while (o.next < F.N) frame('tail', [o.d, o.next++]); return; }
    while (o.next < F.N && spent < SPEND) { frame('tail', [o.d, o.next]); o.next += stride(); }
  }
  // 落點的影子第幾格：出現時先張開到一半，之後跟著尾巴落下越來越大越黑
  function shadeOf(t) { var n = TA.OMEN, h = n >> 1, u = K.delay * 0.7, v = K.delay + K.rise * 0.75; return t < u ? Math.floor(t / u * h) : (t < v ? h : Math.min(n - 1, h + Math.floor((t - v) / (LEAD - v) * (n - h)))); }
  function near(x, y) { var v = PA.Game && PA.Game.earAt ? PA.Game.earAt() : null; return v ? Math.hypot(v.x - x, v.y - y) : 999; }
  function quake(x, y, mag, reach, dur) { var d = near(x, y), m = mag * (1 - d / reach); if (m > 0.4) FX().shake(m, dur * (0.6 + 0.4 * m / mag)); return d; }

  function strike(o) {                                   // 砸下的那一刻
    var d = quake(o.x, o.y, 15, 460, 0.6), i, a; if (d < 150) FX().hitstop(FX().STOP.heavy);
    RS.add('ring', { x: o.x, y: o.y, r: K.radius * 0.95, th: 11, m: 'scale', at: 0.55, t: 2.2 }); RS.add('burst', { x: o.x, y: o.y, r: K.radius * 0.85, n: 21, m: 'scale', at: 0.5, t: 2.4 }); RS.add('pool', { x: o.x, y: o.y, r: K.radius * 0.7, m: 'dust', dim: 1, at: 0.6, t: 2.8 });      // V0.31
    if (Audio()) Audio().play('tailslam', o.x, o.y, undefined, 1, 620);
    if (!seen(o.x, o.y)) return;
    for (i = 0; i < 44; i++) { a = i / 44 * TAU + rnd(-0.1, 0.1); bit(o.x + Math.cos(a) * 46, o.y + Math.sin(a) * 44, Math.cos(a) * rnd(60, 210), Math.sin(a) * rnd(60, 200), rnd(60, 190), rnd(0.5, 1), i % 2 ? TEAL[3 + (i % 4 === 1 ? 1 : 0)] : DUST[(Math.random() * 4) | 0], i % 3 ? 2 : 3, 0); }
  }
  function drawGround(g, cam, now, ents, vis) {
    var i, o, f, I, a, e;
    for (i = 0; i < tails.length; i++) {
      o = tails[i]; a = o.t - LEAD;
      if (o.x < cam.x - 330 || o.y < cam.y - 330 || o.x > cam.x + View.w + 330 || o.y > cam.y + View.h + 330) continue;
      f = a < 0 ? Math.min(3, Math.floor(o.t / K.delay * 4)) : (a < K.crack - 0.75 ? 4 : Math.min(9, 5 + Math.floor((a - K.crack + 0.75) / 0.15)));
      I = frame('cracks', [o.d, o.v, f]); if (I) o.lc = I; if (o.lc) blit(g, o.lc, o.x, o.y);
      if (a < 0) { I = frame('omen', [o.d, shadeOf(o.t)]); if (I) o.lo = I; if (o.lo) blit(g, o.lo, o.x, o.y); }
      f = tailFrame(o.t); if (f >= 0 && f < 99) { I = tailImg(o, f); if (I && I.gc) g.drawImage(I.gc, Math.round(o.x + I.gx), Math.round(o.y + I.gy)); }
    }
    for (i = 0; i < bangs.length; i++) { o = bangs[i]; mid(g, bangImg(o.q, o.t < 0.07 ? 0 : (o.t < 0.16 ? 1 : (o.t < 1.4 ? 2 : 3))), o.x, o.y); }
    if (ents) for (i = 0; i < ents.length; i++) { e = ents[i]; if (e.alive && vis && vis[e.id] && isSerpent(C.at(e.ch || 0)) && !(e.fl & FL.DOWN) && e.x > cam.x - 60 && e.y > cam.y - 60 && e.x < cam.x + View.w + 60 && e.y < cam.y + View.h + 60) coilOf(g, e, vis[e.id], now); }
  }
  function mid(g, I, x, y) { g.drawImage(I, Math.round(x) - (I.width >> 1), Math.round(y) - (I.height >> 1)); }
  function drawTop(g, cam, now) {
    var i, o, f, I, a, b, r, j, k;
    for (i = 0; i < kicks.length; i++) { o = kicks[i]; mid(g, kickImg(o.q, Math.min(4, Math.floor(o.t / o.dur * 5)), o.z || 1), o.x, o.y - (o.up || 0)); }
    for (i = 0; i < tails.length; i++) {
      o = tails[i]; f = tailFrame(o.t); a = o.t - LEAD;
      if (o.x < cam.x - 330 || o.y < cam.y - 330 || o.x > cam.x + View.w + 330 || o.y > cam.y + View.h + 460) continue;
      if (f >= 0 && f < 99) { I = tailImg(o, f); if (I) blit(g, I, o.x, o.y); }
      b = o.t - K.delay; if (b >= 0 && b < 0.5) { I = frame('erupt', [Math.floor(b / 0.5 * TA.ERUPT)]); if (I) blit(g, I, o.x + Math.cos(o.d * TAU / TA.DIRS) * TA.HOLE, o.y + Math.sin(o.d * TAU / TA.DIRS) * TA.HOLE); }
      if (a >= 0 && a < 0.66) { I = frame('splash', [o.v % 2, Math.floor(a / 0.66 * TA.SPLASH)]); if (I) blit(g, I, o.x, o.y); }
    }
    for (i = 0; i < bits.length; i++) {
      o = bits[i]; g.fillStyle = o.c; var x = Math.round(o.x), y = Math.round(o.y - o.z);
      if (o.k) { r = CHIP[(o.r + Math.floor(o.t * 16)) & 3]; for (j = 0; j < 3; j++) for (k = 0; k < 3; k++) if (r[j].charAt(k) === '#') g.fillRect(x + k - 1, y + j - 1, 1, 1); }
      else { f = o.t < o.dur * 0.6 ? o.s : 1; g.fillRect(x, y, f, f); }
    }
  }
  // 範圍圈：拿著巨尾時，地上畫出會砸到哪裡（只有自己看得到）
  function spot(e, aimPt, out) {
    var dx = aimPt.x - e.x, dy = aimPt.y - e.y, d = Math.hypot(dx, dy) || 1, r = Math.max(K.min, Math.min(K.max, d)), M = PA.MAP;
    out.x = Math.max(8, Math.min(M.PW - 8, e.x + dx / d * r)); out.y = Math.max(8, Math.min(M.PH - 8, e.y + dy / d * r)); return out;
  }
  var AT = { x: 0, y: 0 };
  function drawAim(g, me, aimPt, now) {
    spot(me, aimPt, AT);
    var cool = now - myShot < TAIL.cooldown, I = frame('ring', [K.radius, K.radius * K.inner, cool ? 1 : 0], true), i, d, n, ux, uy;
    blit(g, I, AT.x, AT.y);
    d = Math.hypot(AT.x - me.x, AT.y - me.y) - K.radius - 6; n = Math.floor((d - 14) / 9); if (n < 1) return;      // 從自己到圈的一串點
    ux = (AT.x - me.x) / (d + K.radius + 6); uy = (AT.y - me.y) / (d + K.radius + 6); g.fillStyle = cool ? '#607a8c' : TEAL[3];
    for (i = 0; i < n; i++) g.fillRect(Math.round(me.x + ux * (16 + i * 9)), Math.round(me.y + uy * (16 + i * 9)), 2, 2);
  }

  function old(list, dt) { for (var i = list.length - 1; i >= 0; i--) { list[i].t += dt; if (list[i].t >= list[i].dur) list.splice(i, 1); } }
  function update(dt, now) {
    var i, b, o; nowT = now; spent = 0; watch(dt);
    for (i = tails.length - 1; i >= 0; i--) {
      o = tails[i]; b = o.t; o.t += dt;
      if (o.t >= LEAD && !o.hit && o.t < LEAD + 0.25) o.t = LEAD - 0.001;      // 等伺服器說砸下了才落地
      if (b < K.delay && o.t >= K.delay) {                // 破土
        var hx = o.x + Math.cos(o.d * TAU / TA.DIRS) * TA.HOLE, hy = o.y + Math.sin(o.d * TAU / TA.DIRS) * TA.HOLE;
        quake(hx, hy, 5, 320, 0.45); if (Audio()) Audio().play('tailrise', hx, hy, undefined, 1, 420); burst(hx, hy, 18, 120, 150, DUST, 0); RS.add('pool', { x: hx, y: hy, r: 26, m: 'dust', dim: 1, at: 0.45, t: 1.2 });
      }
      if (o.hit && !o.boom) { o.boom = true; o.t = LEAD; strike(o); }
      if (o.t < LEAD + 1.2) ahead(o);
      if (o.t > LEAD + K.crack) tails.splice(i, 1);
      else if (!o.hit) { o.stuck = (o.stuck || 0) + dt; if (o.stuck > LEAD + 1) tails.splice(i, 1); }
    }
    for (i = bits.length - 1; i >= 0; i--) {
      b = bits[i]; b.t += dt; if (b.t >= b.dur) { bits.splice(i, 1); continue; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vz -= 420 * dt; if (b.z < 0) { b.z = 0; b.vz *= -0.35; b.vx *= 0.5; b.vy *= 0.5; }
    }
    old(kicks, dt); old(bangs, dt);
  }

  // ---------------------------------------------------------------- 出手、打中、事件
  function dirQ(a, n) { return ((Math.round(a / (TAU / n)) % n) + n) % n; }
  function swing(e) { RS.add('arc', { x: e.x, y: e.y, r: 36, a: e.aim, half: 0.85, th: 7, m: 'scale', at: 0.17, t: 0.45 }); if (kicks.length > 12) kicks.shift(); var sd = stand() && isSerpent(PA.CHARACTERS.at(e.ch || 0)); kicks.push({ x: e.x, y: e.y, q: dirQ(e.aim, 24), t: 0, dur: 0.2, z: 1, up: sd ? Math.round(6 + 10 * Math.abs(Math.cos(e.aim))) : 0 }); if (seen(e.x, e.y)) burst(e.x + Math.cos(e.aim) * 12, e.y + Math.sin(e.aim) * 12, 4, 60, 30, DUST, 0, e.aim, 0.8); }
  // kind：'stomp' 踹到人、'wall' 撞牆、'tail' 被巨尾打中
  function onHit(kind, x, y, dir, dmg, fin, mine, hurt) {
    var A = Audio(), f = FX();
    if (kind === 'stomp') { burst(x, y, 9, 150, 60, [TEAL[3], TEAL[4], '#ffffff'], 0, dir, 0.6); f.ring(x, y, 3, 18, 0.18, TEAL[3]); if (A) A.play('stompkick', x, y, undefined, mine || hurt ? 1 : 0.6); if (mine || hurt) f.shake(6, 0.24); return; }
    if (kind === 'wall') { f.strike(2, x, y, dir, mine, { onMe: hurt, col: TEAL[4] }); return; }
    f.strike(fin ? 4 : 3, x, y, dir, mine, { onMe: hurt, col: TEAL[4] }); RS.add('cone', { x: x, y: y, r: 34, a: dir, half: 0.8, m: 'scale', at: 0.16, t: 1.2 });
    burst(x, y, fin ? 12 : 7, 150, 120, [TEAL[2], TEAL[3], DUST[2]], 0, dir, 1.2);
  }
  // ctx = { me, quiet, V, entOf, HUD }
  function onEvent(e, t, ctx) {
    var i, o, p, v, x, y;
    if (e[0] === 'wk') {
      x = e[2]; y = e[3]; if (ctx.quiet) return;
      if (bangs.length > 8) bangs.shift(); bangs.push({ x: x + Math.cos(e[4]) * 7, y: y + Math.sin(e[4]) * 7, q: dirQ(e[4], 24), t: 0, dur: 1.8 }); RS.mark('crack', { x: x + Math.cos(e[4]) * 5, y: y + Math.sin(e[4]) * 5, r: 16, n: 7, m: 'scale', t: 5 }); RS.add('cone', { x: x, y: y, r: 34, a: e[4] + Math.PI, half: 0.9, m: 'dust', dim: 1, at: 0.2, t: 1.1 });
      burst(x, y, 16, 130, 90, DUST, 0, e[4] + Math.PI, 1.2); if (Audio()) Audio().play('wallslam', x, y);
      if (e[1] === ctx.me) { FX().shake(8, 0.32); ctx.HUD.toast('撞上牆壁', TEAL[3]); } else if (e[5] === ctx.me) FX().shake(5, 0.24); else quake(x, y, 3, 200, 0.2);
      return;
    }
    if (e[2] === 1) {
      v = ctx.V(e[1]); v.lvPoint = t; if (e[1] === ctx.me) myShot = t;
      if (ctx.quiet) return;
      if (tails.length > 9) tails.shift();
      tails.push({ id: e[3], o: e[1], x: e[4], y: e[5], d: dirQ(e[6], TA.DIRS), v: e[3] % 3, t: Math.max(0, LEAD - e[7]), next: 0, hit: false, boom: false, last: null });
      if (Audio()) Audio().play('tailrumble', e[4], e[5], undefined, 1, 420);
      quake(e[4], e[5], 1.8, 260, 0.5); help();
      return;
    }
    for (i = 0; i < tails.length; i++) if (tails[i].id === e[3]) { tails[i].hit = true; return; }
  }

  // ---------------------------------------------------------------- 倒下：六格逐格播完，留在地上，最後一片一片剝落（不是淡出）
  function corpse(g, c, now, ch) {
    if (!ch || !ch.serpent) return false;
    g.globalAlpha = 1;
    var age = now - c.t, dir = c.face === undefined ? dirQ(c.ang + Math.PI, 8) : c.face, n = ch.cell, up = ch.stand ? 2 : 0, k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 7) * k * (2 - k), p, x, y, f;
    PS.t = 0; PS.moving = false; PS.kick = null; PS.point = null; PS.fall = age; p = SP.pick(PS); PS.fall = null;
    x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax; y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay - up;      // up：站立圖的腳底在位置下面，躺著的時候往上挪，才會躺在倒下的地方
    if (ch.stand && age < 6.6) { ch.blit(g, ch.frame(dir, p), x + ch.ax, y + ch.ay); return true; }
    if (age < 6.6) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.6) / 0.17); if (f > 7) return true;
    if (ch.stand) ch.blit(g, ch.frame(dir, p, true), x + ch.ax, y + ch.ay, shedImg(ch, dir, p, f)); else g.drawImage(shedImg(ch, dir, p, f), x, y);
    return true;
  }
  function shedImg(ch, dir, p, f) {
    var key = 'c' + (ch.stand ? 's' : '') + dir + ',' + f, n = ch.cell, I = ch.stand ? ch.frame(dir, p, true).img : null, w = I ? I.width : n, h = I ? I.height : n; if (small[key]) return small[key];
    var src = I ? I.getContext('2d').getImageData(0, 0, w, h).data : ch.sheet.getContext('2d').getImageData(p * n, dir * n, n, n).data, d = new Uint8ClampedArray(w * h * 4), x, y, i, row, u, th = (f + 1) / 8;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {      // 一塊一塊是菱形的鱗片
      i = (y * w + x) * 4; if (!src[i + 3]) continue;
      row = Math.floor((x + y) / (I ? 12 : 4)); u = hash(row, Math.floor((x - y + 200) / (I ? 12 : 4))); if (u < th - 0.06) continue;
      if (u < th + 0.06) { d[i] = 43; d[i + 1] = 171; d[i + 2] = 152; d[i + 3] = 255; } else { d[i] = src[i]; d[i + 1] = src[i + 1]; d[i + 2] = src[i + 2]; d[i + 3] = 255; }
    }
    return (small[key] = canvasOf(w, h, d));
  }

  // ---------------------------------------------------------------- HUD 的鱗片條：一片 = PER 點護甲
  // 每一片有自己的狀態：n 現在幾成（0 沒有、1 剩一點、2 缺了一角、3 完整）；a 正在播的動畫（剝落 6 格、補上 4 格）
  var PER = 10, SW = 15, SH = 14, ROW = [], barSig = '', FALL_T = 0, GROW_T = 0;
  // 一片鱗：盾形、尖端朝下，中間一道稜。part 1 ~ 3 = 剩多少（缺角的邊是裂開的鋸齒）；tilt 0 ~ 5 = 剝落時翻了多少（每一格重畫，不是轉同一張）；grow 0 ~ 3 = 從根部長出來多少
  function scalePix(set, ox, oy, part, tilt, grow, dim) {
    var x, y, w, u, cs = Math.cos(tilt * 0.62), hw, len = grow === undefined ? SH : [4, 7, 11, SH][grow];
    for (y = 0; y < len; y++) {
      u = y / (SH - 1); hw = u < 0.5 ? 6.6 : 6.6 * Math.sqrt(Math.max(0, 1 - (u - 0.5) * (u - 0.5) * 4)); w = Math.max(0.6, hw * Math.abs(cs));
      for (x = -7; x <= 7; x++) {
        if (Math.abs(x) > w) continue;
        if (part === 2 && x + y > 13 + (y & 1)) continue;
        if (part === 1 && y > 6 + ((x + 9) % 3)) continue;
        var e = Math.abs(x) > w - 1 || y === len - 1 || u > 0.97, c = dim ? (e ? '#1b2c3a' : '#101b28') : e ? '#0b3038' : (cs < 0 ? (Math.abs(x) < 1 ? NAVY[2] : NAVY[1]) : (x < -w * 0.35 && u < 0.6 ? TEAL[4] : (Math.abs(x) < 1 ? TEAL[3] : (x > w * 0.35 ? TEAL[1] : TEAL[2]))));
        set(ox + x + Math.round(tilt * 0.8 * (tilt % 2 ? 1 : -1)), oy + y + (tilt > 0 ? tilt * tilt * 0.32 : 0), c);
      }
    }
  }
  function bar(cv, ar, base, dt, alive) {
    var n = Math.min(24, Math.ceil(Math.max(base, ar) / PER)), i, o, want, sig = '', g, W0 = cv.width, H0 = cv.height, pitch, d, im;
    while (ROW.length < n) ROW.push({ n: 0, k: 0, t: 0, p: 3 });
    var goal = function (i) { return ar >= (i + 1) * PER ? 3 : (ar > i * PER ? (ar - i * PER > PER / 2 ? 2 : 1) : 0); }, left = 0;
    for (i = 0; i < ROW.length; i++) { o = ROW[i]; if (o.k) { o.t += dt; if (o.k < 0 ? o.t > 0.36 : o.t > 0.2) o.k = 0; } if (goal(i) < o.n) left++; }
    // 剝落：從最右邊開始，一片接一片（剩很多片要掉時快一點，全部掉完不超過半秒）；補上：從左邊開始，一次長一片
    FALL_T -= dt; GROW_T -= dt;
    for (i = ROW.length - 1; i >= 0 && FALL_T <= 0; i--) { o = ROW[i]; want = goal(i); if (want >= o.n || o.k < 0) continue; if (want === 0) { o.k = -1; o.t = 0; o.p = o.n; FALL_T = Math.min(0.07, 0.5 / left); o.n = 0; break; } o.n = want; }
    for (i = 0; i < ROW.length && GROW_T <= 0; i++) { o = ROW[i]; want = goal(i); if (want <= o.n || o.k < 0) continue; if (o.n === 0) { o.k = 1; o.t = 0; o.n = want; GROW_T = 0.05; if (alive && Audio() && i > 0) Audio().play('scaleup', undefined, undefined, undefined, 0.6); break; } o.n = want; }
    while (ROW.length > n && !ROW[ROW.length - 1].k && !ROW[ROW.length - 1].n) ROW.pop();
    for (i = 0; i < ROW.length; i++) { o = ROW[i]; sig += o.n + (o.k < 0 ? 'f' + Math.min(5, Math.floor(o.t / 0.06)) : (o.k > 0 ? 'g' + Math.min(3, Math.floor(o.t / 0.05)) : '.')); }
    if (sig === barSig) return;
    barSig = sig; g = cv.getContext('2d'); im = g.createImageData(W0, H0); d = im.data; pitch = Math.min(SW - 1, (W0 - SW) / Math.max(1, ROW.length - 1));
    var set = function (x, y, c) { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W0 || y >= H0) return; var q = (y * W0 + x) * 4, v = parseInt(c.substr(1), 16); d[q] = v >> 16; d[q + 1] = (v >> 8) & 255; d[q + 2] = v & 255; d[q + 3] = 255; };
    for (i = ROW.length - 1; i >= 0; i--) if (!ROW[i].n || ROW[i].k) scalePix(set, 7 + i * pitch, 0, 3, 0, undefined, true);      // 掉了的位置留一個暗的底
    for (i = ROW.length - 1; i >= 0; i--) { o = ROW[i]; if (o.n && o.k <= 0) scalePix(set, 7 + i * pitch, 0, o.n, 0); else if (o.k > 0) scalePix(set, 7 + i * pitch, 0, 3, 0, Math.min(3, Math.floor(o.t / 0.05))); }
    for (i = 0; i < ROW.length; i++) { o = ROW[i]; if (o.k < 0) scalePix(set, 7 + i * pitch, 0, o.p || 3, 1 + Math.min(4, Math.floor(o.t / 0.07))); }
    g.putImageData(im, 0, 0);
  }

  function reset() { tails.length = bits.length = kicks.length = bangs.length = 0; myShot = -9; }
  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Leviathan.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }
  PA.Leviathan = {
    isSerpent: isSerpent, stand: stand, standOf: standOf, wantHi: wantHi, row: row, downed: guard('downed', downed, true, false), holds: function (w) { return !!(W[w] && W[w].tail); }, spot: spot, lift: lift,
    pose: guard('pose', pose, false, -1), drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), drawAim: guard('drawAim', drawAim, true),
    update: guard('update', update), swing: guard('swing', swing), onHit: guard('onHit', onHit), scales: guard('scales', scales), onEvent: guard('onEvent', onEvent), corpse: guard('corpse', corpse, false, false), bar: guard('bar', bar), reset: reset,
    debug: { calls: calls, errs: errSeen, stat: stat, row: ROW, lists: { tails: tails, bits: bits, kicks: kicks, bangs: bangs }, frame: tailFrame, LEAD: LEAD, get avg() { return avg; }, noWorker: function () { dead = true; if (worker) worker.terminate(); worker = null; asked = {}; stat.worker = false; } }
  };
})();
