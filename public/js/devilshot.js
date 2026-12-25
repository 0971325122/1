/*
 * PIXEL ARENA - 角色「魔彈射手」的畫面（V0.16）：瞄準的鏡頭、法陣、魔彈、契約的標記和火焰、三個技能、倒下
 *
 * 伺服器的事件、快照格式寫在 server/marksman.js 開頭；這裡只管畫面、聲音和「自己的視角飛到哪裡」，判定都在伺服器。
 * 角色圖是 public/js/marksman.js（PA.Marksman），法陣、火焰、彈道的像素影格是 public/js/hexart.js（PA.HexArt）算的。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.DevilShot：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawPlayer() 畫人之前 under()、之後 over()（任何角色身上的藍黑色火焰也在這裡）；
 *               draw() 的地面層 drawGround()、最上層 drawTop()、全部畫完之後 drawScreen()（愛人的畫面邊緣、瞄準時的方向提示）；屍體 → corpse()；血條旁邊 → mark()（愛人的標記）
 *   game.js     cs 事件 → onSkill()；hxa / hxn / hxf / hxr / hxe / hx7 / pct 事件 → onEvent()；onHit() → onHit()；frameBody() 每一幀 aim()（送出輸入之前）和 update()；
 *               updateCamera() → camera()；updateVis() → ambient()；resetWorld → reset()
 *
 * 動畫：法陣轉動、展開，火焰，光束，爆開，全部是一格一格算出來的像素影格（hexart.js），不是轉、縮放、淡入淡出同一張圖。
 * 畫法（V0.9.6 的規矩：大的、留在場上的東西不要每一幀一格一格重畫）：每一格第一次用到才算、算好貼到自己的小畫布上存起來（img()），之後一個東西一幀只貼一次圖；
 *   彈道是一段一段接起來的，只接畫面裡看得到的那幾段；存太多時把很久沒用到的丟掉。
 * 每個進入點都包了 guard()：出錯只記一次、不往外丟，畫布的狀態還回去——特效壞了也不會讓畫面停住。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, H = PA.HexArt, MM = PA.Marksman, LB = C.lure, View = PA.View || { w: CFG.VIEW_W, h: CFG.VIEW_H };
  function FX() { return PA.FX; }
  var RS = PA.Residue;                                  // 停留與殘留（V0.31）：材質 'hex' 藍黑火焰
  function Audio() { return PA.Audio; }
  var TAU = Math.PI * 2, FIRE = H.FIRE, RED = H.RED, GOLD = H.TONES.main;
  var KINDS = { seeker: 1, downpour: 1, seventh: 1 }, KIND_COL = { seeker: '#94b8ff', downpour: '#e9c25c', seventh: '#cfdcff' };
  var ST = { NONE: 0, CURSED: 1, FREE: 2, EXEMPT: 3 };      // 契約的狀態（快照 me.pt 的第一個數字）

  var errSeen = {}, calls = {};
  var fires = [], bursts = [], sparks = [], bolts = [], rays = [], pours = [], beams = [], links = [], seek = {}, marks = [];
  var eye = { on: false, x: 0, y: 0, hold: 0, set: false, act: 0, dir: 0, px: 0, py: 0, lx: 0, ly: 0, park: null, halt: false }, loc = null, relArm = false, wasLeft = false, wasRight = false;
  var way = null, turnT = -9, cut = false;                 // 滾輪（V0.27.1）：轉到哪個方向（null = 沒滾過，照「本體 → 法陣」）、上一格是什麼時候、這一次按住已經用右鍵取消掉了
  var edgeLv = -1, edgeT = 0, avoid = [], avoidT = -9, loverTold = 0, aimTold = 0;

  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y) { var f = FX(); return f && f.seen ? f.seen(x, y) : true; }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isShooter(cdef) { return !!cdef && !!cdef.look && cdef.look.head === 'marksman' && !!cdef.look.tall; }
  function entIn(ents, id) { if (ents) for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }
  function Net() { return PA.Net; }

  // ---------------------------------------------------------------- 影格的庫存：第一次用到才算，貼到一張小畫布上
  var store = {}, storePx = 0, stamp = 0, PX_MAX = 3.2e6, stat = { made: 0, dropped: 0, late: 0 };
  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  // slot：同一個東西的名字——這一幀已經花了 SPEND 毫秒在算新的影格時，先沿用它上一次畫的那一格，下一幀再算（慢的手機上法陣少轉幾格，但不會頓一下）
  var SPEND = 4, spent = 0, lastOf = {};
  function clock() { return window.performance && performance.now ? performance.now() : 0; }
  function img(key, make, slot, may) {                     // may：還沒有上一格可用的話，這一幀先不畫也沒關係（回傳 null）
    var s = store[key], P, g, im, t0;
    if (!s) {
      if (slot && spent > SPEND && lastOf[slot]) { stat.late++; lastOf[slot].u = stamp; return lastOf[slot]; }
      if (may && spent > SPEND) { stat.late++; return null; }
      t0 = clock(); P = make(); s = store[key] = { c: mk(P.w, P.h), ox: P.ox, oy: P.oy, w: P.w, h: P.h, dx: P.dx || 0, dy: P.dy || 0, len: P.len || 0, u: stamp };
      g = s.c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0);
      storePx += P.w * P.h; stat.made++; spent += clock() - t0;
      if (storePx > PX_MAX) sweep();
    }
    s.u = stamp; if (slot) lastOf[slot] = s;
    return s;
  }
  function sweep() {                                       // 太多了：把最久沒用到的丟到剩七成
    var list = [], k, i;
    for (k in store) if (store[k].u < stamp - 2) list.push(k);
    list.sort(function (a, b) { return store[a].u - store[b].u; });
    for (i = 0; i < list.length && storePx > PX_MAX * 0.7; i++) { storePx -= store[list[i]].w * store[list[i]].h; delete store[list[i]]; stat.dropped++; }
  }
  function blit(g, I, x, y) { g.drawImage(I.c, Math.round(x) - I.ox, Math.round(y) - I.oy); }
  function fireImg(kind, f) {                              // 火焰：八格循環
    f = (f | 0) & 7;
    return img('f' + kind + ':' + f, function () { return H.fire({ kind: kind, f: f })[0]; }, 'f' + kind);
  }
  // 法陣：半徑 r、壓扁 k、長軸朝 phi、第 f 格、展開幾成 p
  function circ(g, x, y, r, k, phi, f, p, tone) {
    var q = k < 0.95 ? ((Math.round(phi / (Math.PI / 24)) % 24) + 24) % 24 : 0, pq = p >= 1 ? 6 : Math.floor(Math.max(0, p) * 6);
    if (pq <= 0) return;
    f = pq < 6 ? 0 : ((f % 12) + 12) % 12;
    var I = img('c' + r + ',' + k + ',' + q + ',' + f + ',' + pq + (tone || ''), function () { return H.circle({ r: r, k: k, phi: q * Math.PI / 24, f: f, n: 12, p: pq / 6, tone: tone }); }, 'c' + r + ',' + k + ',' + q + (tone || ''), true);
    if (I) blit(g, I, x, y);
  }
  function shade(g, x, y, r, k, lv) { var I = img('sh' + r + ',' + k + ',' + lv, function () { return H.shadow({ r: r, k: k, lv: lv }); }, 'sh' + r + ',' + k, true); if (I) blit(g, I, x, y); }
  /*
   * 沿著直線接一段一段的帶子：從 (x0, y0) 朝 ang 走 len，只畫畫面裡看得到的。
   * frame(這一段離起點多遠) → 第幾格（< 0 = 不畫）；from：從多遠開始畫
   */
  function along(g, cam, kind, x0, y0, ang, len, frame, from) {
    var S = H.STRIP[kind], L = S.L, ca = Math.cos(ang), sa = Math.sin(ang), q = ((Math.round(ang * 180 / Math.PI) % 360) + 360) % 360, m = S.half + 4;
    var a0 = from || 0, a1 = len, i, s, f, I, x, y, rem, kw, r = [x0, ca, cam.x - m, cam.x + View.w + m, y0, sa, cam.y - m, cam.y + View.h + m], j, t0, t1, tt;
    for (j = 0; j < 8; j += 4) {                           // 夾在畫面裡
      if (Math.abs(r[j + 1]) < 1e-6) { if (r[j] < r[j + 2] || r[j] > r[j + 3]) return 0; continue; }
      t0 = (r[j + 2] - r[j]) / r[j + 1]; t1 = (r[j + 3] - r[j]) / r[j + 1]; if (t0 > t1) { tt = t0; t0 = t1; t1 = tt; }
      a0 = Math.max(a0, t0); a1 = Math.min(a1, t1);
    }
    if (a1 <= a0) return 0;
    var n = 0;
    for (i = Math.floor(a0 / L); i * L < a1; i++) {
      s = i * L; f = frame(s + L / 2); if (f < 0) continue;
      I = img('s' + kind + q + ':' + f, stripMaker(kind, q, f));
      x = Math.round(x0 + ca * s) - I.ox; y = Math.round(y0 + sa * s) - I.oy; rem = len - s; n++;
      if (rem >= L) { g.drawImage(I.c, x, y); continue; }
      if (Math.abs(ca) >= Math.abs(sa)) {                  // 最後一段：只畫到終點
        kw = Math.max(1, Math.min(I.w, Math.round(ca > 0 ? I.ox + rem * ca : I.w - I.ox - rem * ca)));
        if (ca > 0) g.drawImage(I.c, 0, 0, kw, I.h, x, y, kw, I.h); else g.drawImage(I.c, I.w - kw, 0, kw, I.h, x + I.w - kw, y, kw, I.h);
      } else {
        kw = Math.max(1, Math.min(I.h, Math.round(sa > 0 ? I.oy + rem * sa : I.h - I.oy - rem * sa)));
        if (sa > 0) g.drawImage(I.c, 0, 0, I.w, kw, x, y, I.w, kw); else g.drawImage(I.c, 0, I.h - kw, I.w, kw, x, y + I.h - kw, I.w, kw);
      }
    }
    return n;
  }
  function stripMaker(kind, q, f) { return function () { return H.strip({ kind: kind, ang: q * Math.PI / 180, f: f }); }; }
  function boltImg(ang, f, red) {
    var q = ((Math.round(ang / (TAU / 48)) % 48) + 48) % 48;
    return img('b' + q + ':' + f + (red ? 'r' : ''), function () { return H.bolt({ ang: q * TAU / 48, f: f, tone: red ? 'red' : '' }); });
  }

  // ---------------------------------------------------------------- 一次性的東西
  function addFire(x, y, dur, t, kind) { if (seen(x, y)) { if (fires.length > 130) fires.shift(); fires.push({ x: x, y: y, t: t, dur: dur, s: (Math.random() * 8) | 0, kind: kind || 'ground' }); } }
  function addBurst(x, y, r, dur, t, red) { if (seen(x, y)) { if (bursts.length > 36) bursts.shift(); bursts.push({ x: x, y: y, r: r, t: t, dur: dur, s: (Math.random() * 3) | 0, red: !!red }); } }
  function spark(x, y, vx, vy, dur, col, t, g) { if (sparks.length < 170 && seen(x, y)) sparks.push({ x: x, y: y, vx: vx, vy: vy, t: t, dur: dur, c: col, g: g || 0 }); }
  function sprayAt(x, y, n, speed, t, pal, dir, spread) {
    for (var i = 0; i < n; i++) { var a = dir === undefined ? Math.random() * TAU : dir + rnd(-spread, spread), s = speed * rnd(0.35, 1); spark(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.22, 0.5), pal[2 + ((Math.random() * 4) | 0)], t); }
  }
  function drawFlame(g, F, now) {                          // 留在地上的火：竄起來 → 正旺 → 快熄了（三套不同大小的影格）
    var a = now - F.t, k = F.kind === 'red' ? 'red' : (a < 0.1 ? 'ground0' : (a > F.dur - 0.22 ? 'ground2' : 'ground'));
    blit(g, fireImg(k, now * 13 + F.s), F.x, F.y + 3);
  }

  // ---------------------------------------------------------------- 瞄準：自己的準心、還沒收到伺服器回應之前先畫出來的法陣、飛出去的鏡頭
  function myHc() { var N = Net(), l = N.hc, i; if (l) for (i = 0; i < l.length; i++) if (l[i].o === N.myId && l[i].k < 4) return l[i]; return null; }
  /*
   * 每一幀、送出輸入之前叫一次。me = 上一幀的自己、pt = 準心在世界的哪裡、left / right = 左右鍵按著沒有、on = 可以操作
   * 規則和伺服器的 hexInput 一樣：進入瞄準的那一下要先放開；按下 = 法陣的位置，拖過 drag 像素 = 方向，放開 = 射出，右鍵 = 取消
   * 滾輪和拖曳（V0.27.1）最後動的那個算數：loc.wheel = 現在是滾輪決定的；滾過之後滑鼠要再移動 drag 像素，拖曳才會接手。
   *   這一次畫法陣只要滾過（loc.sync），畫面上的角度就一直送到放開為止，伺服器射出去的和看到的才會一樣
   *   滾輪決定的方向留到下一發；最後是用拖曳決定的、或離開瞄準，就回到「本體 → 法陣」
   */
  function aim(t, me, pt, left, right, on) {
    var N = Net(), act = me && me.alive ? me.act : 0, was = eye.on, w = me ? W[me.rw === undefined ? me.w : me.rw] : null, cc = w && w.circle, hr = N.me ? N.me.hr || 0 : 0, h, dx, dy;
    eye.on = !!(on && me && me.alive && cc && (act === ACT.HEXAIM || act === ACT.HEXCAST || (act === ACT.HEXSKILL && was)));
    eye.act = act;
    if (!eye.on) { loc = null; way = null; eye.park = null; cut = eye.set = false; relArm = false; wasLeft = left; wasRight = right; return; }
    eye.px = pt.x; eye.py = pt.y; eye.dir = Math.atan2(pt.y - me.y, pt.x - me.x);
    h = myHc();
    if (!was) relArm = false;
    if (!left) { relArm = true; cut = false; }
    if (loc && !loc.sent) {
      if (right && !wasRight) { way = loc.wheel ? loc.ang : null; loc = null; cut = true; }
      else {
        dx = pt.x - loc.px; dy = pt.y - loc.py;
        if (dx * dx + dy * dy >= cc.drag * cc.drag && (!loc.wheel || (pt.x - loc.wx) * (pt.x - loc.wx) + (pt.y - loc.wy) * (pt.y - loc.wy) >= cc.drag * cc.drag)) { loc.ang = Math.atan2(dy, dx); loc.drag = true; loc.wheel = false; }
        if (!left) { loc.sent = t; way = loc.wheel ? loc.ang : null; }
      }
    } else if (!loc && left && !wasLeft && relArm && hr <= 0.02 && !h && act === ACT.HEXAIM) {
      loc = newLoc(pt.x, pt.y, way === null ? eye.dir : way, t);
      if (Audio()) Audio().play('hexdraw', undefined, undefined, undefined, 0.6);
    } else if (!loc && left && way !== null && !cut && h && h.k === 2) loc = newLoc(h.x, h.y, way, h.born);      // 按著等下一發：法陣是伺服器先開始畫的，滾過才需要接手（不然之後的拖曳蓋不過滾輪）
    if (loc && h) { loc.x = h.x; loc.y = h.y; }           // 畫在牆裡面的法陣，伺服器會挪到旁邊的空地
    if (loc && loc.sent && ((h && h.k === 3) || t - loc.sent > 0.6)) loc = null;
    if (loc || h) eye.hold = t + 0.4;                      // 畫法陣、前搖、剛射出去：鏡頭不動
    wasLeft = left; wasRight = right;
  }
  function newLoc(x, y, ang, t) { var w = way !== null; return { px: eye.px, py: eye.py, x: x, y: y, ang: ang, t: t, sent: 0, drag: false, wheel: w, sync: w, wx: eye.px, wy: eye.py }; }
  // 現在的法陣方向是滾輪轉出來的就回傳角度（跟著每一筆操作送出去），不是就回傳 undefined
  function facing() { return !eye.on ? undefined : (loc ? (loc.sync ? loc.ang : undefined) : (way === null ? undefined : way)); }
  /*
   * 滾輪滾了 n 格（往下 = 正 = 順時針，可以是小數）。回傳 true = 正在瞄準，這一下不要拿去換武器
   * 法陣的位置不變、鏡頭停住（滑鼠再移動才繼續飛）；放開之後（前搖）方向已經定了，滾了沒有作用。觸控沒有滾輪，不處理
   */
  function turn(n, t) {
    if (!eye.on) return false;
    var h = myHc(), cc = W[Net().weapon] && W[Net().weapon].circle, a, fast;
    if (!n || !cc || (PA.Touch && PA.Touch.active) || eye.act === ACT.HEXCAST || (loc && loc.sent) || (h && h.k === 3)) return true;
    fast = Math.abs(n) >= 1.5 || (Math.abs(n) >= 0.5 && t - turnT < cc.turnGap); turnT = t;
    a = (loc ? loc.ang : (way !== null ? way : (h ? h.ang : eye.dir))) + n * (fast ? cc.turnFast : cc.turn) * Math.PI / 180;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    if (loc) { loc.ang = a; loc.wheel = loc.sync = true; loc.wx = eye.px; loc.wy = eye.py; } else way = a;
    eye.park = { x: eye.lx, y: eye.ly }; eye.halt = true;
    return true;
  }
  /*
   * 瞄準中鏡頭看哪裡（沒在瞄準 = null，照平常的跟著自己）。lx、ly：準心離畫面中心多遠；hw、hh：畫面的一半；cx、cy：鏡頭現在的位置
   * 準心離中心越遠飛得越快；中間一塊不會動，好讓人停下來畫法陣。WASD 也可以推（本體反正不能走）
   */
  function camera(dt, t, lx, ly, hw, hh, cx, cy, bits) {
    if (!eye.on) return null;
    if (!eye.set) { eye.set = true; eye.x = cx; eye.y = cy; }
    var M = PA.MAP, IN = CFG.IN, nx = lx / hw, ny = ly / hh, d = Math.sqrt(nx * nx + ny * ny), k, kx, ky;
    if (eye.park && (lx - eye.park.x) * (lx - eye.park.x) + (ly - eye.park.y) * (ly - eye.park.y) > 64) eye.park = null;      // 滾過滾輪之後鏡頭停在原地，滑鼠再移動 8 px 才繼續飛（WASD 照推）
    if (eye.halt) { eye.halt = false; if (!(bits & (IN.RIGHT | IN.LEFT | IN.DOWN | IN.UP))) { eye.x = cx; eye.y = cy; } }      // 畫面平常是慢半拍追著視角的：停在畫面現在的位置，不再往前滑
    eye.lx = lx; eye.ly = ly;
    if (t >= eye.hold) {
      if (d > 0.3 && !eye.park) { k = Math.min(1, (d - 0.3) / 0.62); k = k * k * 720 * dt / d; eye.x += nx * k; eye.y += ny * k; }
      kx = (bits & IN.RIGHT ? 1 : 0) - (bits & IN.LEFT ? 1 : 0); ky = (bits & IN.DOWN ? 1 : 0) - (bits & IN.UP ? 1 : 0);
      if (kx || ky) { k = (kx && ky ? 0.71 : 1) * 460 * dt; eye.x += kx * k; eye.y += ky * k; }
      if (PA.Touch && PA.Touch.active) { k = PA.Touch.stick; eye.x += k.x * 620 * dt; eye.y += k.y * 620 * dt; }      // 觸控：左邊的搖桿推視角
    }
    eye.x = Math.max(Math.min(View.w / 2, M.PW / 2), Math.min(Math.max(M.PW - View.w / 2, M.PW / 2), eye.x));
    eye.y = Math.max(Math.min(View.h / 2, M.PH / 2), Math.min(Math.max(M.PH - View.h / 2, M.PH / 2), eye.y));
    return eye;
  }

  // ---------------------------------------------------------------- 姿勢
  function pose(e, v, now, fl, cdef, ch) {
    if (!ch || !ch.marksman || !MM) return -1;
    var A = e.act, act = A === ACT.HEXAIM ? 'aim' : (A === ACT.HEXCAST ? 'cast' : (A === ACT.HEXSKILL ? 'skill' : (A === ACT.HEXDOOM ? 'doom' : null))), k = 0, h, i, l = Net().hc;
    if (act === 'aim' && l) for (i = 0; i < l.length; i++) if (l[i].o === e.id && l[i].k === 2) act = 'draw';
    if (act === 'aim' && e.me && loc) act = loc.sent ? 'cast' : 'draw';
    if (act === 'cast') for (i = 0; l && i < l.length; i++) if (l[i].o === e.id && l[i].k === 3) { h = l[i]; k = 1 - clamp01((h.until - now) / h.dur); }
    var ft = v.hxFire > 0 ? now - v.hxFire : 9;
    return MM.pick({ t: now + (v.idle || 0), moving: !!v.moving, phase: (v.walk || 0) * 0.8, act: act, k: k, fire: ft >= 0 && ft < 0.3 ? ft : null });
  }
  function lift() { return MM ? MM.LIFT : 9; }

  // ---------------------------------------------------------------- 身上的東西
  function under(g, e, v, now, x, y, ch, p, dir, gx, gy, cdef) {
    var A = e.act, mine = isShooter(cdef), f, k, r;
    if (mine && !(e.fl & CFG.FL.DOWN)) {
      if (A === ACT.HEXAIM || A === ACT.HEXCAST || A === ACT.HEXDOOM) {      // 瞄準：腳下一個平放的法陣慢慢轉（身體站定不動）
        if (!v.hxOn) v.hxOn = now;
        k = clamp01((now - v.hxOn) / 0.35); r = A === ACT.HEXDOOM ? 19 : 17;
        circ(g, gx, gy + 3, r, 1, 0, Math.floor(now * (A === ACT.HEXCAST ? 16 : (A === ACT.HEXDOOM ? 20 : 8))), k, A === ACT.HEXDOOM ? 'red' : '');
      } else v.hxOn = 0;
    }
    if ((e.lx || 0) & LB.HEXFIRE) {                        // 燒著的人：背後兩叢火
      f = Math.floor(now * 12 + e.id * 3); r = ch && ch.tall ? 6 : 4;
      blit(g, fireImg('body', f), x - r, y + (ch && ch.tall ? 6 : 4)); blit(g, fireImg('body', f + 3), x + r, y + (ch && ch.tall ? 5 : 3));
    }
  }
  function over(g, e, v, now, x, y, ch, p, dir, li, cdef) {
    var inf, b, i, f, A = e.act, ax, ay, hot;
    if (ch && ch.marksman && ch.info && !(e.fl & CFG.FL.DOWN)) {
      inf = ch.info[dir][p]; ax = x - ch.ax; ay = y - ch.ay;
      hot = A === ACT.HEXAIM || A === ACT.HEXCAST || A === ACT.HEXSKILL;
      if (inf && inf.barrel) {                             // 槍身上的藍黑色火焰：平常兩點，瞄準、施法時整支槍管都燒起來
        f = Math.floor(now * 12 + e.id);
        for (i = hot ? 0 : 1; i < inf.barrel.length; i++) { b = inf.barrel[i]; if (b) blit(g, fireImg(A === ACT.HEXDOOM ? 'red' : 'gun', f + i * 2), ax + b[0], ay + b[1] + 1); }
      }
      b = inf && inf.muzzle; i = v.hxFire > 0 ? now - v.hxFire : 9;
      if (b && i >= 0 && i < 0.21) blit(g, img('u9:' + Math.floor(i / 0.03) + ',0', function () { return H.burst({ r: 9, f: Math.floor(i / 0.03), n: 7, seed: 0 }); }), ax + b[0], ay + b[1]);
    }
    if ((e.lx || 0) & LB.HEXFIRE) {                        // 身前一叢小的，不把臉和手上的動作蓋住
      f = Math.floor(now * 12 + e.id * 3 + 5);
      blit(g, fireImg('gun', f), x - 3, y + (ch && ch.tall ? 9 : 6)); blit(g, fireImg('gun', f + 2), x + 4, y + (ch && ch.tall ? 10 : 7));
    }
  }
  // 愛人的標記（只有挑中他的射手看得到）：被魔彈貫穿的心，八格循環
  function mark(g, e, x, y, li, now) {
    var pt = Net().me && Net().me.pt;
    if (!pt || pt[0] !== ST.CURSED || pt[2] !== e.id) return;
    var f = Math.floor(now * 10) % 8;
    blit(g, img('ht' + f, function () { return H.heart(f); }), x, y - 22 - li);
  }
  function ambient(e, v, t, cdef) {
    if (isShooter(cdef) && e.alive && Math.random() < 0.06 && seen(e.x, e.y)) spark(e.x + rnd(-7, 7), e.y + rnd(-6, 6), rnd(-4, 4), rnd(-20, -10), rnd(0.4, 0.8), FIRE[2 + ((Math.random() * 3) | 0)], t);
    if (((e.lx || 0) & LB.HEXFIRE) && Math.random() < 0.12) spark(e.x + rnd(-5, 5), e.y + rnd(-4, 4), rnd(-6, 6), rnd(-34, -18), rnd(0.3, 0.6), FIRE[2 + ((Math.random() * 3) | 0)], t);
  }

  // ---------------------------------------------------------------- 立起來的射擊法陣和它的路徑（地面層：畫在所有人的下面，不會蓋住人）
  function drawGate(g, cam, now, x, y, ang, ph, k, age, mine) {
    var ca = Math.cos(ang), sa = Math.sin(ang), M = PA.MAP, reach = 2000, hit = M.raycast ? M.raycast(x, y, x + ca * reach, y + sa * reach) : null, len = hit ? Math.sqrt((hit.x - x) * (hit.x - x) + (hit.y - y) * (hit.y - y)) : reach;
    var f = Math.floor(now * (ph === 3 ? 18 : 8)), pf = Math.floor(now * 12) & 3;
    along(g, cam, 'path', x, y, ang, len, function () { return pf; }, 10);
    if (ph === 3 && k > 0.1) along(g, cam, 'path', x + ca * 24, y + sa * 24, ang, len - 24, function () { return pf; }, 0);      // 前搖：虛線密一倍，快要射出來了
    if (hit && ph === 3) circ(g, hit.x, hit.y, 6, 1, 0, f, 1, '');
    if (ph === 3 && k > 0.62) circ(g, x - ca * 9, y - sa * 9, 24, 0.34, ang + Math.PI / 2, -f, clamp01((k - 0.62) / 0.2), '');      // 前搖：前後各多一圈，排成一條砲管
    circ(g, x, y, 18, 0.34, ang + Math.PI / 2, f, clamp01(age / 0.24), mine === 2 ? 'dim' : '');
    if (ph === 3 && k > 0.12) circ(g, x + ca * 9, y + sa * 9, 12, 0.34, ang + Math.PI / 2, -f, clamp01((k - 0.12) / 0.2), '');
    if (ph === 3 && k > 0.36) circ(g, x + ca * 17, y + sa * 17, 8, 0.34, ang + Math.PI / 2, f, clamp01((k - 0.36) / 0.2), '');
  }
  // 還沒按下去的預覽指向哪裡（V0.27.1）：只有自己看得到。平常是一小段箭頭；用滾輪轉過就畫出整條路徑，好對準
  function drawWay(g, cam, now, x, y, ang, full) {
    var ca = Math.cos(ang), sa = Math.sin(ang), M = PA.MAP, len = 46, hit = full && M.raycast ? M.raycast(x, y, x + ca * 2000, y + sa * 2000) : null, f = Math.floor(now * 6) & 3;
    if (full) len = hit ? Math.sqrt((hit.x - x) * (hit.x - x) + (hit.y - y) * (hit.y - y)) : 2000;
    along(g, cam, 'path', x, y, ang, len, function () { return f; }, 10);
  }
  function drawGround(g, cam, now, ents) {
    stamp++; spent = 0;
    var N = Net(), l = N.joined ? N.hc : null, i, h, k, z, a, me = N.myId, t, p, q, end;
    // 燒焦的彈道（第七發魔彈）和上面的火：火叢固定在彈道上每隔 9 px 一處，各自跳各自的
    for (i = 0; i < rays.length; i++) { drawRayGround(g, cam, rays[i], now); RS.zone('ray' + rays[i].t, rays[i].t + rays[i].dur, now, raySegs(rays[i])); }
    for (i = 0; i < pours.length; i++) {                   // 傾洩魔彈：地上的影子標出範圍，越接近掃射越黑
      z = pours[i]; a = now - z.t; end = z.delay + z.dur; if (z.x + z.r < cam.x || z.y + z.r < cam.y || z.x - z.r > cam.x + View.w || z.y - z.r > cam.y + View.h) continue;
      if (a > z.delay) RS.zone('pour' + z.id, z.t + end, now, [['pool', { x: z.x, y: z.y, r: z.r * 0.9, m: 'hex', dim: 3, al: 0.55, t: 1.2 }], ['burst', { x: z.x, y: z.y, r: z.r * 0.8, n: 19, m: 'hex', dim: 2.2, al: 0.7, t: 1.1 }], ['scorch', { x: z.x, y: z.y, r: z.r * 0.5, m: 'hex', dim: 1, t: 6 }, true]]);      // V0.31
      p = a > end ? 1 - (a - end) / 0.4 : clamp01(a / 0.5); if (p <= 0) continue;
      shade(g, z.x, z.y, z.r, 1, a > end ? 1 : (a > z.delay ? 3 : (a > z.delay * 0.55 ? 2 : 1)));
      circ(g, z.x, z.y, z.r, 1, 0, Math.floor(now * (a > z.delay ? 12 : 5)), p, '');
      for (k = 0; k < SKY.length; k++) { q = SKY[k]; t = a - k * 0.12; if (t > 0.1 && a < end + 0.2) shade(g, z.x + q[0] * z.r / 110, z.y + q[1] * z.r / 110, Math.round(q[3] * 0.8), 0.5, a > z.delay * 0.55 ? 4 : 3); }
    }
    if (l) for (i = 0; i < l.length; i++) {
      h = l[i]; k = h.dur > 0 ? 1 - clamp01((h.until - now) / h.dur) : 0;
      if (h.k < 4) { if (h.o === me && loc) continue; drawGate(g, cam, now, h.x, h.y, h.ang, h.k, k, now - h.born, 0); }
      else {
        circ(g, h.x, h.y + 3, h.k === 4 ? 26 : 20, 1, 0, Math.floor(now * 14), clamp01(k / 0.5), '');
        if (h.k === 4) drawSeventhAim(g, cam, now, h, k);
        else {
          circ(g, h.x + Math.cos(h.ang) * 17, h.y + Math.sin(h.ang) * 17, 12, 0.34, h.ang + Math.PI / 2, Math.floor(now * 16), clamp01((k - 0.2) / 0.4), '');
          t = entIn(ents, h.tid); if (t && t.alive) circ(g, t.x, t.y + 3, 16, 1, 0, -Math.floor(now * 12), clamp01(k / 0.4), '');      // 被鎖定的人腳下
        }
      }
    }
    for (i in seek) { z = seek[i]; if (z.kind === 2 && z.tid) { t = entIn(ents, z.tid); if (t && t.alive) circ(g, t.x, t.y + 3, 14, 1, 0, -Math.floor(now * 16), 1, ''); } }
    if (eye.on) {                                          // 自己瞄準中：畫下去的法陣，或準心上的預覽
      if (loc) drawGate(g, cam, now, loc.x, loc.y, loc.ang, loc.sent ? 3 : 2, 0, now - loc.t, 1);
      else if (!myHc() && aimAt) {
        h = N.me ? N.me.hr || 0 : 0; t = entIn(ents, me);
        a = way === null ? eye.dir : way;
        if (t) { if (way !== null || !(PA.Touch && PA.Touch.active)) drawWay(g, cam, now, aimAt.x, aimAt.y, a, way !== null); circ(g, aimAt.x, aimAt.y, 18, 0.34, a + Math.PI / 2, Math.floor(now * 6), h > 0 ? 0.17 + 0.8 * clamp01(1 - h / 2) : 1, 'dim'); }      // 下一發還沒好：法陣只畫到一部分
      }
    }
    for (i = 0; i < fires.length; i++) if (now - fires[i].t >= 0) drawFlame(g, fires[i], now);
  }
  var aimAt = null;
  // 第七發魔彈的預告：一條穿過自己、從地圖這一端到另一端的線，前後各一座大法陣
  function drawSeventhAim(g, cam, now, h, k) {
    var ca = Math.cos(h.ang), sa = Math.sin(h.ang), f = Math.floor(now * 14) % 6, r = 2200, M = PA.MAP, e = edgeOf(M, h.x, h.y, ca, sa), b = edgeOf(M, h.x, h.y, -ca, -sa), g2 = Math.floor(now * 16);
    along(g, cam, 'line', h.x - ca * b, h.y - sa * b, h.ang, Math.min(r, e + b), function () { return f; }, 0);
    circ(g, h.x - ca * 26, h.y - sa * 26, 26, 0.34, h.ang + Math.PI / 2, -g2, clamp01(k / 0.35), '');
    circ(g, h.x + ca * 26, h.y + sa * 26, 26, 0.34, h.ang + Math.PI / 2, g2, clamp01((k - 0.15) / 0.35), '');
    circ(g, h.x + ca * 42, h.y + sa * 42, 17, 0.34, h.ang + Math.PI / 2, -g2, clamp01((k - 0.4) / 0.3), '');
  }
  function edgeOf(M, x, y, ux, uy) { return Math.max(0, Math.min(ux > 1e-6 ? (M.PW - x) / ux : (ux < -1e-6 ? -x / ux : 1e9), uy > 1e-6 ? (M.PH - y) / uy : (uy < -1e-6 ? -y / uy : 1e9))); }
  // 第七發的彈道燒完的那一刻：一段一段的殘留（只算一次；看不到的段落 residue.js 自己會略過）
  function raySegs(R) {
    if (R.segs) return R.segs; var s, l = R.segs = [];
    for (s = 0; s < R.len; s += 72) l.push(['thrust', { x: R.x + R.ca * s, y: R.y + R.sa * s, r: Math.min(80, R.len - s + 8), a: R.ang, th: 8, m: 'hex', dim: 1.3, al: 0.75, t: 2.2 }]);
    return l;
  }
  function drawRayGround(g, cam, R, now) {
    var a = now - R.t, i, s, x, y, i0, i1, dx, dy, q, k, age;
    if (a < 0.12) return;
    along(g, cam, 'scorch', R.x, R.y, R.ang, R.len, function (s0) { return a > s0 / R.sp + 0.1 ? (a > R.dur + 0.1 && ((s0 * 7) | 0) % 5 < (a - R.dur - 0.1) * 12 ? -1 : Math.floor(now * 8 + s0) % 3) : -1; }, 0);
    // 火叢：只算畫面裡的那一段
    dx = cam.x + View.w / 2 - R.x; dy = cam.y + View.h / 2 - R.y; q = dx * R.ca + dy * R.sa; k = Math.sqrt(View.w * View.w + View.h * View.h) / 2 + 12;
    i0 = Math.max(0, Math.ceil((q - k) / 9)); i1 = Math.min(Math.floor(R.len / 9), Math.floor((q + k) / 9));
    for (i = i0; i <= i1; i++) {
      s = i * 9; age = a - s / R.sp - 0.14 - H.hash(i, 1, 5) * 0.1; if (age < 0 || age > R.dur - H.hash(i, 2, 5) * 0.35) continue;
      q = (H.hash(i, 3, 5) - 0.5) * 7; x = R.x + R.ca * s - R.sa * q; y = R.y + R.sa * s + R.ca * q;
      if (x < cam.x - 8 || y < cam.y - 6 || x > cam.x + View.w + 8 || y > cam.y + View.h + 18) continue;
      blit(g, fireImg(age < 0.1 ? 'ground0' : (age > R.dur - 0.55 ? 'ground2' : (i % 3 ? 'ground' : 'body')), now * 13 + i * 3), x, y + 3);
    }
  }

  // ---------------------------------------------------------------- 最上層：飛行中的魔彈、光束、空中的法陣、爆開
  // 傾洩魔彈在空中的八個法陣：[地上的影子在哪裡 x, y, 離地多高, 半徑, 壓扁, 傾斜, 一秒轉幾格]
  var SKY = [
    [-18, -4, 112, 42, 0.4, 0.06, 4], [-58, -38, 78, 30, 0.42, 2.92, -5], [60, -34, 90, 34, 0.38, 0.2, 5], [2, -66, 104, 22, 0.52, 0.1, -7],
    [46, 22, 70, 26, 0.6, 2.98, 6], [-82, 18, 62, 20, 0.55, 3.04, -7], [-38, 58, 94, 24, 0.46, 0.24, 6], [26, 68, 58, 17, 0.52, 2.86, -8]
  ];
  // 幾乎直的光（往旁邊偏不超過十幾個像素）：一欄一欄畫，一道光只要十幾個矩形
  function ray(g, x0, y0, x1, y1, col, w) {
    var n = Math.abs(x1 - x0), i, a, b, sx = x1 < x0 ? -1 : 1;
    g.fillStyle = col;
    for (i = 0; i <= n; i++) { a = Math.round(y0 + (y1 - y0) * i / (n + 1)); b = Math.round(y0 + (y1 - y0) * (i + 1) / (n + 1)); g.fillRect(x0 + sx * i - (w >> 1), a, w, b - a + 1); }
  }
  function drawTop(g, cam, now, ents) {
    var i, z, b, a, s, k, q, f, x, y, t, end, p;
    for (i = 0; i < bolts.length; i++) {                   // 魔彈：後面拖一道光，越早飛過的地方越細
      b = bolts[i]; a = now - b.t; s = Math.min(b.len, b.sp * a);
      along(g, cam, 'streak', b.x, b.y, b.ang, s, function (d) { var q0 = a - d / b.sp; return q0 < 0.05 ? 0 : (q0 < 0.11 ? 1 : (q0 < 0.18 ? 2 : (q0 < 0.27 ? 3 : -1))); }, Math.max(0, s - b.sp * 0.3));
      if (s < b.len) blit(g, boltImg(b.ang, Math.floor(now * 24) % 3), b.x + b.ca * s, b.y + b.sa * s);
    }
    for (i in seek) { z = seek[i]; blit(g, boltImg(z.ang, Math.floor(now * 18) % 3, z.kind === 3), z.x, z.y); }
    for (i = 0; i < rays.length; i++) drawBeam(g, cam, rays[i], now);
    for (i = 0; i < pours.length; i++) {
      z = pours[i]; a = now - z.t; end = z.delay + z.dur; if (z.x + z.r < cam.x || z.y + z.r < cam.y || z.x - z.r > cam.x + View.w || z.y - z.r - 120 > cam.y + View.h) continue;
      for (k = 0; k < SKY.length; k++) {
        q = SKY[k]; t = a - k * 0.12; p = a > end ? 1 - (a - end) / 0.4 : clamp01(t / 0.5); if (p <= 0) continue;
        x = z.x + q[0] * z.r / 110; y = z.y + q[1] * z.r / 110 - q[2]; f = Math.floor(now * q[6]);
        circ(g, x, y + 5, q[3], q[4], q[5], f, p, 'dark');                       // 底下那一層：暗的，錯開五個像素 = 有厚度
        circ(g, x, y, q[3], q[4], q[5], f, p, '');
        if (q[3] >= 26) circ(g, x, y - 9, Math.round(q[3] * 0.5), q[4], q[5], -f, clamp01(p * 1.3 - 0.3), '');      // 大的再疊一圈小的在上面
      }
    }
    for (i = 0; i < beams.length; i++) {                   // 落下來的光：全亮 → 細的藍光 → 斷成一截一截
      b = beams[i]; f = Math.floor((now - b.t) / 0.04);
      if (f <= 0) { ray(g, b.x0, b.y0, b.x1, b.y1, FIRE[2], 3); ray(g, b.x0, b.y0, b.x1, b.y1, FIRE[5], 1); }
      else if (f === 1) ray(g, b.x0, b.y0, b.x1, b.y1, FIRE[3], 1);
      else { k = b.y1 - b.y0; g.fillStyle = FIRE[2]; for (s = 0; s < 4; s++) g.fillRect(Math.round(b.x0 + (b.x1 - b.x0) * (s + 0.6) / 4), Math.round(b.y0 + k * (s + 0.45) / 4), 1, Math.round(k * 0.09)); }
    }
    for (i = 0; i < marks.length; i++) { b = marks[i]; f = Math.floor((now - b.t) / 0.05); if (f >= 0 && f < 5) blit(g, img('sp' + f + ',' + b.s, splashMaker(f, b.s)), b.x, b.y); }
    for (i = 0; i < bursts.length; i++) {
      b = bursts[i]; f = Math.min(6, Math.floor((now - b.t) / b.dur * 7)); if (f < 0) continue;
      blit(g, img('u' + b.r + ':' + f + ',' + b.s + (b.red ? 'r' : ''), burstMaker(b.r, f, b.s, b.red)), b.x, b.y);
    }
    for (i = 0; i < links.length; i++) { b = links[i]; a = now - b.t; f = Math.floor(a * 14 + b.s) % 6; blit(g, img('ln' + f, linkMaker(f)), b.x, b.y); }
    for (i = 0; i < sparks.length; i++) { b = sparks[i]; g.fillStyle = b.c; g.fillRect(Math.round(b.x), Math.round(b.y), now - b.t < b.dur * 0.5 ? 2 : 1, now - b.t < b.dur * 0.35 ? 2 : 1); }
  }
  function splashMaker(f, s) { return function () { return H.splash(f, s); }; }
  function burstMaker(r, f, s, red) { return function () { return H.burst({ r: r, f: f, n: 7, seed: s, tone: red ? 'red' : '' }); }; }
  function linkMaker(f) { return function () { return H.link(f); }; }
  function drawBeam(g, cam, R, now) {
    var a = now - R.t, head = R.sp * a;
    if (a > R.len / R.sp + 0.36) return;
    along(g, cam, 'beam', R.x, R.y, R.ang, Math.min(R.len, head), function (d) { var q = a - d / R.sp; return q < 0.06 ? 0 : (q < 0.13 ? 1 : (q < 0.2 ? 2 : (q < 0.28 ? 3 : (q < 0.36 ? 4 : -1)))); }, Math.max(0, head - R.sp * 0.36));
    if (head < R.len) { a = Math.floor(a * 40) % 2; blit(g, img('u22:' + (1 + a) + ',1', burstMaker(22, 1 + a, 1, false)), R.x + R.ca * head, R.y + R.sa * head); }      // 最前面的火頭
  }

  // ---------------------------------------------------------------- 蓋在整個畫面上的：愛人畫面邊緣的火、瞄準時的方向提示
  // HUD 上血量、技能欄、武器欄佔的位置（畫面座標）：那幾塊的火壓低到面板的邊緣以下，不會擋到
  function measure(t) {
    if (t - avoidT < 0.5) return;
    avoidT = t; avoid.length = 0;
    var cv = document.getElementById('game'), r0 = cv && cv.getBoundingClientRect ? cv.getBoundingClientRect() : null, ids = ['hud-hp', 'hud-skills', 'hud-weapon'], i, el, r, s;
    if (!r0 || !(r0.width > 0)) return;
    s = View.w / r0.width;
    for (i = 0; i < ids.length; i++) {
      el = document.getElementById(ids[i]); r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (r && r.width > 0) avoid.push([(r.left - r0.left) * s - 2, (r.top - r0.top) * s - 2, (r.right - r0.left) * s + 2, (r.bottom - r0.top) * s + 2]);
    }
  }
  function edgeStrip(side, lv, f) {                        // 四邊的火：同一套影格轉 90° 的倍數（像素對像素）
    return img('e' + side + lv + ':' + f, function () { var P = H.fire({ kind: 'edge', lv: lv, f: f })[0]; return side === 0 ? P : H.turn(P, side); }, 'e' + side, true);
  }
  function drawEdge(g, w, h, now, lv) {
    var f = Math.floor(now * 11) % 8, x, y, I, i, a, c, cut;
    I = edgeStrip(0, lv, f);
    if (I) for (x = 0; x < w; x += 64) {
      cut = 0;
      for (i = 0; i < avoid.length; i++) { a = avoid[i]; if (a[2] > x && a[0] < x + 64 && a[3] > h - I.h) cut = Math.max(cut, 1); }
      if (!cut) g.drawImage(I.c, x, h - I.h);
      else for (c = 0; c < 64; c += 8) {                   // 有面板的那一段：八個像素一欄，只露出面板下緣以下的火
        y = I.h;
        for (i = 0; i < avoid.length; i++) { a = avoid[i]; if (a[2] > x + c && a[0] < x + c + 8 && a[3] > h - I.h) y = Math.min(y, Math.max(0, h - Math.ceil(a[3]))); }
        if (y > 0) g.drawImage(I.c, c, I.h - y, 8, y, x + c, h - y, 8, y);
      }
    }
    I = edgeStrip(2, lv, (f + 3) & 7); if (I) for (x = 0; x < w; x += 64) g.drawImage(I.c, x, 0);
    I = edgeStrip(1, lv, (f + 5) & 7); if (I) for (y = 0; y < h; y += 64) sideCut(g, I, 0, y, h);
    I = edgeStrip(3, lv, (f + 1) & 7); if (I) for (y = 0; y < h; y += 64) sideCut(g, I, w - I.w, y, h);
  }
  function sideCut(g, I, x, y, h) {                        // 左右兩邊：碰到面板的那幾列不畫
    var i, a, y0 = y, y1 = Math.min(h, y + 64);
    for (i = 0; i < avoid.length; i++) { a = avoid[i]; if (a[2] > x && a[0] < x + I.w && a[3] > y0 && a[1] < y1) { if (a[1] > y0) y1 = Math.max(y0, Math.floor(a[1])); else y0 = Math.min(y1, Math.ceil(a[3])); } }
    if (y1 > y0) g.drawImage(I.c, 0, y0 - y, I.w, y1 - y0, x, y0, I.w, y1 - y0);
  }
  function pointer(g, cam, w, h, tx, ty, now, icon, blue) {      // 不在畫面裡的東西：畫面邊緣一個箭頭加小圖示
    var x = tx - cam.x, y = ty - cam.y, cx = w / 2, cy = h / 2, dx, dy, k, a, q, f, m = 26;
    if (x > 8 && y > 8 && x < w - 8 && y < h - 8) return;
    dx = x - cx; dy = y - cy; k = Math.min((cx - m) / Math.max(1e-3, Math.abs(dx)), (cy - m) / Math.max(1e-3, Math.abs(dy)));
    x = cx + dx * k; y = cy + dy * k; a = Math.atan2(dy, dx); q = ((Math.round(a / (TAU / 24)) % 24) + 24) % 24; f = Math.floor(now * 6) % 3;
    blit(g, img('ar' + q + ',' + f + (blue ? 'b' : ''), function () { return H.arrow({ ang: q * TAU / 24, f: f, blue: blue }); }), x + Math.cos(a) * 10, y + Math.sin(a) * 10);
    blit(g, img(icon, function () { return icon === 'hs' ? H.heartSmall() : H.hatSmall(); }), x - Math.cos(a) * 3, y - Math.sin(a) * 3);
  }
  function drawScreen(g, cam, w, h, now, ents) {
    var N = Net(), me = N.joined && N.me ? N.me : null, m, t, pt;
    if (!me) return;
    if (edgeLv >= 0) { measure(now); drawEdge(g, w, h, now, edgeLv); }
    if (eye.on) {
      m = entIn(ents, N.myId); if (m) pointer(g, cam, w, h, m.x, m.y, now, 'hc', true);
      pt = me.pt; t = pt && pt[0] === ST.CURSED ? entIn(ents, pt[2]) : null;
      if (t && t.alive) pointer(g, cam, w, h, t.x, t.y, now, 'hs', false);
    }
  }

  // ---------------------------------------------------------------- 倒下：五格逐格播完，最後一格留在地上；最後被自己的藍火一片一片燒掉（不是淡出）
  function corpse(g, c, now, ch) {
    if (!ch || !ch.marksman) return false;
    g.globalAlpha = 1;                                     // render.js 對 6 秒以上的屍體會整張淡出：這裡改成逐格燒掉，所以不要
    var age = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, p = MM.pick({ fall: age }), k = Math.min(1, age / 0.25), sl = Math.min(6, c.push || 6) * k * (2 - k), x = Math.round(c.x + Math.cos(c.ang) * sl) - ch.ax, y = Math.round(c.y + Math.sin(c.ang) * sl) - ch.ay, f;
    if (age < 6.6) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x, y, n, n); return true; }
    f = Math.floor((age - 6.6) / 0.17); if (f > 7) return true;
    g.drawImage(img('ash' + dir + ',' + f, function () { return ashOf(ch, dir, p, f); }).c, x, y);
    return true;
  }
  function ashOf(ch, dir, p, f) {
    var n = ch.cell, src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n), d = new Uint8ClampedArray(n * n * 4), x, y, i, v, th = (f + 1) / 8, c;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      i = (y * n + x) * 4; if (!src[i + 3]) continue;
      v = H.hash(x >> 1, y >> 1, 9) * 0.45 + H.hash(x >> 3, y >> 3, 11) * 0.35 + H.hash(x, y, 13) * 0.2;
      if (v < th * 0.98 - 0.16) continue;
      c = v < th * 0.98 - 0.06 ? 5 : (v < th * 0.98 + 0.02 ? 3 : (v < th * 0.98 + 0.08 ? 1 : -1));
      if (c < 0) { d[i] = src[i]; d[i + 1] = src[i + 1]; d[i + 2] = src[i + 2]; } else { v = parseInt(FIRE[c].substr(1), 16); d[i] = v >> 16; d[i + 1] = (v >> 8) & 255; d[i + 2] = v & 255; }
      d[i + 3] = 255;
    }
    return { w: n, h: n, ox: 0, oy: 0, d: d };
  }

  // ---------------------------------------------------------------- 每一幀
  function trim(list, dead) { for (var i = list.length - 1; i >= 0; i--) if (dead(list[i])) { list[i] = list[list.length - 1]; list.pop(); } }
  function update(dt, t, ents) {
    var N = Net(), i, b, s, l, z, k, q, me = N.joined ? N.me : null, a, lv, x, y;
    trim(fires, function (f) { return t - f.t > f.dur; }); trim(bursts, function (f) { return t - f.t > f.dur; }); trim(marks, function (f) { return t - f.t > 0.25; });
    trim(beams, function (f) { return t - f.t > 0.12; }); trim(rays, function (r) { return t - r.t > r.dur + r.len / r.sp + 0.4; });
    trim(sparks, function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= 0.96; if (!p.g) p.vy *= 0.97; return t - p.t > p.dur; });
    trim(links, function (p) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 260 * dt; return t - p.t > p.dur; });
    for (i = bolts.length - 1; i >= 0; i--) {              // 魔彈飛過去的地方留下一叢一叢的火
      b = bolts[i]; s = Math.min(b.len, b.sp * (t - b.t));
      while (b.next < s) { addFire(b.x + b.ca * b.next + rnd(-2, 2), b.y + b.sa * b.next + rnd(-2, 2), rnd(0.4, 0.62), t); b.next += 15; }
      if (t - b.t > b.len / b.sp + 0.3) bolts.splice(i, 1);
    }
    // 會轉彎的魔彈（貫穿魔彈、掉頭的第七發）：位置照快照，中間補平
    l = N.joined && N.hb ? N.hb : null;
    for (i in seek) seek[i].live = false;
    if (l) for (i = 0; i < l.length; i++) {
      b = l[i]; z = seek[b.id];
      if (!z) z = seek[b.id] = { x: b.x, y: b.y, ang: b.ang, d: 0, kind: b.k };
      z.live = true; z.tid = b.tid; k = 1 - Math.exp(-(z.kind === 3 ? 26 : 18) * dt); q = b.x + Math.cos(b.ang) * 4; a = b.y + Math.sin(b.ang) * 4;
      x = z.x; y = z.y; if (Math.abs(q - z.x) + Math.abs(a - z.y) > 120) { z.x = q; z.y = a; } else { z.x += (q - z.x) * k; z.y += (a - z.y) * k; }
      z.ang = b.ang; z.d += Math.sqrt((z.x - x) * (z.x - x) + (z.y - y) * (z.y - y));
      if (z.d > 9) { z.d = 0; addFire(z.x - Math.cos(z.ang) * 6 + rnd(-2, 2), z.y - Math.sin(z.ang) * 6 + rnd(-2, 2), rnd(0.35, 0.55), t, z.kind === 3 ? 'red' : 'ground'); if ((z.n = (z.n || 0) + 1) % 3 === 0) RS.add('thrust', { x: z.x - Math.cos(z.ang) * 28, y: z.y - Math.sin(z.ang) * 28, r: 28, a: z.ang, th: 5, m: z.kind === 3 ? '#b02838' : 'hex', at: 0.08, t: z.kind === 3 ? 1.6 : 0.8 }); }
    }
    for (i in seek) if (!seek[i].live) delete seek[i];
    // 傾洩魔彈：快照裡有、還沒看過開場的（剛走進來）也補上；快照裡沒有了（施放的人離開）就收掉
    l = N.joined && N.hp ? N.hp : null;
    if (l) for (i = 0; i < l.length; i++) {
      b = l[i]; z = null; for (k = 0; k < pours.length; k++) if (pours[k].id === b.id) z = pours[k];
      if (!z) { z = { id: b.id, o: b.o, x: b.x, y: b.y, r: b.r, delay: b.delay, dur: b.dur, t: t - b.age, next: 0 }; pours.push(z); }
      z.seen = t;
    }
    for (i = pours.length - 1; i >= 0; i--) {
      z = pours[i]; a = t - z.t;
      if (a > z.delay + z.dur + 0.4) { pours.splice(i, 1); continue; }
      if (z.seen && t - z.seen > 0.35 && a < z.delay + z.dur) { z.t = t - z.delay - z.dur; continue; }
      if (a >= z.delay && a < z.delay + z.dur) {
        if (!z.fired) { z.fired = true; if (Audio()) Audio().play('hexrain', z.x, z.y, 1, 1); if (FX().shake && seen(z.x, z.y)) FX().shake(2.4, z.dur); }
        z.next -= dt;
        while (z.next <= 0) { z.next += 0.06; for (k = 0; k < 8; k++) if (Math.random() < 0.55) shootRay(z, t, k); }      // 八個法陣一起往下掃射
      } else if (a < z.delay && Math.random() < dt * 22 && seen(z.x, z.y - 40)) { q = SKY[(Math.random() * 8) | 0]; spark(z.x + q[0] + rnd(-q[3], q[3]), z.y + q[1] - q[2] + rnd(-6, 6), 0, rnd(20, 60), 0.5, GOLD[(Math.random() * 3) | 0], t); }
    }
    // 愛人的畫面邊緣：射手每射一發就高一級（一級一級換，不是慢慢變大）
    lv = me && me.lf ? Math.min(6, Math.round(me.lf[0] / Math.max(1, me.lf[1]) * 6)) : -1;
    if (t - edgeT > 0.09 && lv !== edgeLv) { edgeT = t; edgeLv += lv > edgeLv ? 1 : -1; }
    if (lv < 0) loverTold = 0;
    else if (!loverTold) { loverTold = 1; if (PA.HUD) PA.HUD.toast('你被魔彈射手選為「愛人」：他每射一發，火焰就更旺', FIRE[4]); if (Audio()) Audio().play('hexlover', undefined, undefined, undefined, 0.7); }
  }
  function shootRay(z, t, k) {
    var q = SKY[k], s = z.r / 110, x0 = z.x + q[0] * s, y0 = z.y + q[1] * s, dx = rnd(-q[3], q[3]) * 0.6, x1, y1, d;
    x0 += rnd(-q[3], q[3]) * 0.55; x1 = x0 + Math.max(-9, Math.min(9, dx * 0.5)); y1 = y0 + rnd(-24, 24);
    d = Math.sqrt((x1 - z.x) * (x1 - z.x) + (y1 - z.y) * (y1 - z.y)); if (d > z.r) { x1 = z.x + (x1 - z.x) * z.r / d; y1 = z.y + (y1 - z.y) * z.r / d; x0 = Math.max(x1 - 10, Math.min(x1 + 10, x0)); }
    if (!seen(x1, y1) && !seen(x0, y0 - q[2])) return;
    beams.push({ x0: Math.round(x0), y0: Math.round(y0 - q[2]), x1: Math.round(x1), y1: Math.round(y1), t: t });
    marks.push({ x: x1, y: y1, t: t + 0.02, s: (Math.random() * 3) | 0 });
    if (Math.random() < 0.12) addFire(x1, y1, rnd(0.35, 0.6), t);
    if (Audio() && Math.random() < 0.15) Audio().play('hexrain', x1, y1, 0, 0.7);
  }

  // ---------------------------------------------------------------- 事件
  function poof(x, y, t) { sprayAt(x, y, 10, 60, t, GOLD.concat(GOLD)); addBurst(x, y, 8, 0.25, t); }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], p = ctx.entOf(id), me = id === ctx.me, A = Audio(), v = ctx.V(id), tg, k = ck.kind;
    if (ph === 6) { if (me) ctx.HUD.toast(ck.name + '：準心附近沒有目標', '#aab4c4'); return true; }
    if (k === 'downpour' && ph === 1) {
      if (!pours.some(function (z) { return z.id === e[11]; })) pours.push({ id: e[11], o: id, x: e[6], y: e[7], r: e[8], delay: e[9], dur: e[10], t: t, next: 0, seen: 0 });
      if (A) A.play('hexcall', e[6], e[7], undefined, 1);
      if (v) v.hxFire = 0;
      return true;
    }
    if (ph === 5) {
      if (A && p) A.play(k === 'seventh' ? 'hexcharge' : 'hexdraw', p.x, p.y, k === 'seventh' ? 1 : 0, 1);
      if (k === 'seeker' && e[6] === ctx.me) ctx.HUD.toast('被 ' + ctx.nameOf(id) + ' 的' + ck.name + '鎖定', FIRE[4]);
      return true;
    }
    if (ph === 1) {
      if (v) v.hxFire = t;
      if (!p || ctx.quiet) return true;
      if (k === 'seeker') { tg = ctx.entOf(e[6]); addBurst(p.x + (tg ? Math.sign(tg.x - p.x) * 8 : 0), p.y, 13, 0.3, t); if (A) A.play('hexseek', p.x, p.y, undefined, 1); }
      return true;
    }
    if (ph === 4) { if (p && !ctx.quiet) poof(p.x, p.y, t); return true; }
    return true;
  }
  function onEvent(e, t, ctx) {
    var id = e[1], me = id === ctx.me, p, v, A = Audio(), i, F = FX(), k, a, d;
    switch (e[0]) {
      case 'hxa':                                          // ['hxa', 玩家, 階段]
        p = ctx.entOf(id);
        if (e[2] === 1) {
          if (p && A) A.play('hexaim', p.x, p.y, undefined, me ? 1 : 0.6);
          if (me && aimTold < 3) { aimTold++; ctx.HUD.toast(PA.Touch && PA.Touch.active ? '搖桿移動視角，按住攻擊鈕畫法陣' : '瞄準：滑鼠推向邊緣移動視角，按住左鍵畫法陣，拖曳或滾輪決定方向，放開射出；右鍵取消', GOLD[0]); }
        } else if (e[2] === 3) { if (A && p && !me) { k = hcOf(id); A.play('hexdraw', k ? k.x : p.x, k ? k.y : p.y, 0, 0.9); } }
        else if (e[2] === 4) { k = hcOf(id) || (me ? loc : null); if (A) A.play('hexcharge', k ? k.x : undefined, k ? k.y : undefined, 0, 1); }
        else if (e[2] === 5) { k = hcOf(id); if (k) poof(k.x, k.y, t); }
        else if (e[2] === 2) { if (me) ctx.HUD.toast('瞄準被打斷', '#ff8a8f'); k = hcOf(id); if (k) poof(k.x, k.y, t); }
        return;
      case 'hxn': if (A) A.play('hexstep', undefined, undefined, undefined, 1); return;      // 有人靠近本體：只有這一聲
      case 'hxf':                                          // ['hxf', 玩家, x, y, 角度, 飛多遠, 編號]
        v = ctx.V(id); if (v) v.hxFire = t;
        i = weaponOf(id);
        bolts.push({ o: id, x: e[2], y: e[3], ang: e[4], ca: Math.cos(e[4]), sa: Math.sin(e[4]), len: e[5], sp: i ? i.bulletSpeed : 1100, t: t, next: 6, id: e[6] });
        if (bolts.length > 24) bolts.shift();
        for (k = 0; k < e[5]; k += 60) RS.add('thrust', { x: e[2] + Math.cos(e[4]) * k, y: e[3] + Math.sin(e[4]) * k, r: Math.min(52, e[5] - k), a: e[4], th: 5, m: 'hex', at: k / (i ? i.bulletSpeed : 1100) + 0.12, t: 0.5 });      // V0.31：彈道一段一段留下來
        RS.add('ring', { x: e[2], y: e[3], r: 16, th: 5, m: 'hex', at: 0.24, t: 0.9 });
        addBurst(e[2], e[3], 16, 0.3, t); sprayAt(e[2], e[3], 12, 150, t, FIRE, e[4], 0.5);
        if (A) A.play('hexshot', e[2], e[3], undefined, me ? 1 : 0.9);
        if (F.shake && seen(e[2], e[3])) F.shake(me ? 2.2 : 1.6, 0.14);
        return;
      case 'hxr':                                          // ['hxr', 玩家, x, y, 角度, 編號]：第七發，掉頭
        v = ctx.V(id); if (v) v.hxFire = t;
        addBurst(e[2], e[3], 20, 0.4, t, true); sprayAt(e[2], e[3], 16, 120, t, RED); RS.add('burst', { x: e[2], y: e[3], r: 26, n: 13, m: '#b02838', at: 0.3, t: 2 });
        if (A) A.play('hexdoom', me ? undefined : e[2], e[3], undefined, 1);
        if (F.shake && (me || seen(e[2], e[3]))) F.shake(3.5, 0.3);
        return;
      case 'hxe':                                          // ['hxe', 編號, x, y, 結果]
        if (e[4] === 0) { RS.mark('scorch', { x: e[2], y: e[3], r: 9, m: 'hex', t: 5 }); RS.add('pool', { x: e[2], y: e[3], r: 13, m: 'hex', at: 0.24, t: 0.5 }); addBurst(e[2], e[3], 13, 0.32, t); sprayAt(e[2], e[3], 10, 90, t, FIRE); addFire(e[2], e[3], 0.8, t); if (A) A.play('hexwall', e[2], e[3], undefined, 0.8); }
        else if (e[4] === 1) { if (seek[e[1]]) poof(e[2], e[3], t); }
        return;
      case 'hx7':                                          // ['hx7', 玩家, x0, y0, x1, y1, 火留幾秒]
        a = Math.atan2(e[5] - e[3], e[4] - e[2]); d = Math.sqrt((e[4] - e[2]) * (e[4] - e[2]) + (e[5] - e[3]) * (e[5] - e[3])); k = C.skillOfKind(ctx.charOfId(id), 'seventh');
        rays.push({ x: e[2], y: e[3], ang: a, ca: Math.cos(a), sa: Math.sin(a), len: d, sp: k ? k.speed : 4200, dur: e[6], t: t }); if (rays.length > 4) rays.shift();
        if (A) A.play('hexboom', undefined, undefined, undefined, 1);      // 全場都聽得到的一聲槍響
        if (F.shake) F.shake(me ? 5 : 3, 0.32);
        p = ctx.entOf(id); if (p) { addBurst(p.x, p.y, 24, 0.4, t); sprayAt(p.x, p.y, 16, 170, t, FIRE, a, 0.6); RS.add('burst', { x: p.x, y: p.y, r: 32, n: 15, m: 'hex', at: 0.35, t: 2.4 }); }
        return;
      case 'pct': onPact(e, t, ctx, A); return;
    }
  }
  function hcOf(id) { var l = Net().hc, i; if (l) for (i = 0; i < l.length; i++) if (l[i].o === id && l[i].k < 4) return l[i]; return null; }
  function weaponOf(id) { var i, r = Net().roster[id], c = r ? C.at(r.ch) : null; for (i = 0; c && i < c.weapons.length; i++) { var w = PA.weaponConfig ? W[PA.weaponConfig.index[c.weapons[i]]] : null; if (w && w.circle) return w; } for (i = 0; i < W.length; i++) if (W[i].circle) return W[i]; return null; }
  function onPact(e, t, ctx, A) {
    var id = e[1], me = id === ctx.me, p = ctx.entOf(id), i, a, K = ctx.charOfId(id).pact || {};
    if (e[2] === 0) { if (me) { ctx.HUD.toast('技能被鎖鏈纏住：先在' + (K.shots || 6) + '發內親手殺死「' + (K.lover || '愛人') + '」', GOLD[0]); if (A) A.play('hexchain', undefined, undefined, 0, 0.8); } return; }
    if (e[2] === 1) { if (me) { ctx.HUD.toast((e[3] === 1 ? '原本的' + K.lover + '離開了——' : '') + '契約的' + (K.lover || '愛人') + '：' + ctx.nameOf(e[4]) + '（' + (K.shots || 6) + ' 發內親手殺死他）', FIRE[4]); if (A) A.play('hexlover', undefined, undefined, undefined, 0.8); } return; }
    if (e[2] === 2) {                                      // 詛咒結束：纏在身上的鎖鏈碎開
      if (me) ctx.HUD.toast('詛咒結束：三個主動技能解鎖', GOLD[4]);
      if (p && !ctx.quiet) {
        for (i = 0; i < 16; i++) { a = i / 16 * TAU + rnd(-0.2, 0.2); if (links.length < 40) links.push({ x: p.x + Math.cos(a) * 7, y: p.y + Math.sin(a) * 7, vx: Math.cos(a) * rnd(50, 120), vy: Math.sin(a) * rnd(40, 90) - 70, t: t, dur: rnd(0.5, 0.85), s: (Math.random() * 6) | 0 }); }
        addBurst(p.x, p.y, 24, 0.45, t); sprayAt(p.x, p.y, 20, 140, t, GOLD.concat(GOLD));
        if (A) A.play('hexchain', p.x, p.y, 1, 1);
        RS.add('burst', { x: p.x, y: p.y, r: 30, n: 13, m: 'gold', at: 0.35, t: 1.2 });
        if (me) FX().hitstop(FX().STOP.heavy);
      }
      return;
    }
    if (e[2] === 4 && me) ctx.HUD.toast('第七發——魔彈掉頭了', '#ff5a5f');
  }
  /*
   * 打中。kind：'bullet' 魔彈、'seeker'、'downpour'、'seventh'、'burn' 身上的火、'recoil' 第七發射死自己
   */
  function onHit(kind, x, y, dir, dmg, mine, t, onMe) {
    var F = FX(), A = Audio();
    if (kind === 'burn') { addBurst(x + rnd(-3, 3), y - 2, 6, 0.2, t); if (A && Math.random() < 0.5) A.play('hexburn', x, y, undefined, onMe ? 0.6 : 0.35); return; }
    if (kind === 'downpour') { if (Math.random() < 0.7) addBurst(x + rnd(-4, 4), y + rnd(-4, 4), 9, 0.22, t); sprayAt(x, y, 3, 80, t, FIRE); F.strike(0, x, y, dir, mine, { onMe: onMe, tick: 1 }); return; }
    if (kind === 'recoil') { addBurst(x, y, 32, 0.5, t, true); addBurst(x, y, 20, 0.35, t); sprayAt(x, y, 26, 190, t, RED); if (A) A.play('hexhit', x, y, 1, 1); if (F.shake && (onMe || seen(x, y))) F.shake(6, 0.35); F.strike(4, x, y, dir, mine, { onMe: onMe, col: '#ff5a5f' }); RS.add('burst', { x: x, y: y, r: 40, n: 15, m: '#b02838', at: 0.4, t: 2.4 }); RS.add('pool', { x: x, y: y, r: 26, m: 'hex', dim: 1, at: 0.45, t: 2.8 }); return; }
    var big = kind === 'seventh';
    addBurst(x, y, big ? 28 : 18, big ? 0.42 : 0.34, t); sprayAt(x, y, big ? 20 : 12, big ? 210 : 150, t, FIRE, dir, 0.55); sprayAt(x, y, 6, 70, t, FIRE);
    addFire(x + Math.cos(dir) * 6, y + Math.sin(dir) * 6 + 3, 0.7, t);
    if (A) A.play('hexhit', x, y, big ? 1 : 0, mine || onMe ? 1 : 0.7);
    F.strike(big ? 4 : 1, x, y, dir, mine, { onMe: onMe, col: '#a9c4ff' });      // V0.31
    RS.add('cone', { x: x, y: y, r: big ? 52 : 34, a: dir, half: 0.5, m: 'hex', at: 0.2, t: big ? 2 : (kind === 'bullet' ? 0.5 : 1) }); RS.add('burst', { x: x, y: y, r: big ? 36 : 20, n: 12, m: 'hex', at: 0.26, t: big ? 2.4 : (kind === 'bullet' ? 0.5 : 1) });
    if (F.shake && (mine || onMe || seen(x, y))) F.shake(big ? 5 : (mine || onMe ? 3 : 1.4), big ? 0.3 : 0.16);
  }

  function reset() {
    fires.length = bursts.length = sparks.length = bolts.length = rays.length = pours.length = beams.length = links.length = marks.length = 0;
    seek = {}; loc = null; way = null; eye.park = null; cut = eye.on = eye.set = false; eye.hold = 0; relArm = wasLeft = wasRight = false; edgeLv = -1; loverTold = 0; aimAt = null;
  }
  // 出錯只記一次、畫布狀態還回去（draws = 這個函式會動到畫布）
  function guard(name, fn, draws, fallback) {
    return function (g) {
      calls[name] = (calls[name] || 0) + 1;
      if (draws && g && g.save) g.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[DevilShot.' + name + ']', err); } return fallback; }
      finally { if (draws && g && g.restore) g.restore(); }
    };
  }

  PA.DevilShot = {
    kinds: KINDS, isMine: isMine, isShooter: isShooter, colorOf: function (k) { return KIND_COL[k] || FIRE[4]; }, FIRE: FIRE, ST: ST,
    get aiming() { return eye.on; }, get way() { return facing(); }, turn: guard('turn', turn, false, true), get drawing() { return !!loc || !!myHc(); },
    get at() { var h = loc ? null : myHc(); return loc && !loc.sent ? { x: loc.px, y: loc.py } : (h && h.k === 2 ? { x: h.x, y: h.y } : null); },      // 正在畫的法陣在哪裡（觸控用）
    burning: function (e) { return !!((e.lx || 0) & LB.HEXFIRE); },
    pose: guard('pose', pose, false, -1), lift: lift,
    aim: guard('aim', function (t, me, pt, left, right, on) { aimAt = pt; aim(t, me, pt, left, right, on); }, false), camera: guard('camera', camera, false, null),
    under: guard('under', under, true), over: guard('over', over, true), mark: guard('mark', mark, true), corpse: guard('corpse', corpse, true, false),
    drawGround: guard('drawGround', drawGround, true), drawTop: guard('drawTop', drawTop, true), drawScreen: guard('drawScreen', drawScreen, true),
    update: guard('update', update, false), ambient: guard('ambient', ambient, false),
    onHit: guard('onHit', onHit, false), onSkill: guard('onSkill', onSkill, false, true), onEvent: guard('onEvent', onEvent, false),
    reset: reset,
    debug: {
      calls: calls, errors: errSeen, stat: stat, eye: eye, get loc() { return loc; }, get px() { return storePx; }, get edge() { return edgeLv; }, get avoid() { return avoid; },
      get counts() { return { fires: fires.length, bursts: bursts.length, sparks: sparks.length, bolts: bolts.length, rays: rays.length, pours: pours.length, beams: beams.length, links: links.length }; }
    }
  };
})();
