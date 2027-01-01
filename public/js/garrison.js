/*
 * PIXEL ARENA - 劇本角色的圖（V0.13，角色資料 look.cast = 扮相的代號）
 *
 * 俯視角（從正上方看，跟其他角色的圖一樣）、32×32 的格子、8 個方向、程式產生、沒有外部圖片。
 * 做法和 public/js/rider.js 一樣：把身體拆成立體的形狀（管子、橢圓球），擺好姿勢，朝 8 個方向各從正上方投影一次，高的蓋住低的，
 * 再照光的方向分成暗、中、亮、反光四階，最後描外框。
 *
 * 和其他角色圖不一樣的地方：
 *   一個人有很多生活裡的姿勢（坐著、喝湯、搬東西、鏟雪、躺在床上…），所以不一次算完，用到哪一格才算哪一格（frame）。
 *   POSE 的代號在 shared/story.js（伺服器只送「這個人在做什麼」）；同一個姿勢動起來是哪幾格、每格多久，看這裡的 ANIM。
 *
 *   手上拿的東西是 ITEM 的代號（也在 shared/story.js）：刀、湯勺、板凳…，每一樣各一份圖集，同樣是用到才算。
 *
 * 這個檔案前半只算像素（不碰 canvas），瀏覽器和 Node 都能載入：
 *   PA.Garrison.frame(look, 第幾格, 方向, 武器拿在手上, 手上的東西) → { data（RGBA，32×32）, info: { head, hand } }
 *   PA.Garrison.pick({ pose, moving, walk, now, id, stiff, act: [哪一種, 做到幾成 0～1] }) → 第幾格；frame、at 最後多一個 yaw = 頭另外轉多少（-2～2，一階 26°）
 * 瀏覽器裡 public/js/story.js 用 sheet(look, 武器, 東西).at(方向, 第幾格, 要不要白的) 拿到「哪一張圖的哪裡」。
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/story.js'), null);
  else { root.PA = root.PA || {}; root.PA.Garrison = factory(root.PA.STORY, root); }
})(typeof self !== 'undefined' ? self : this, function (STORY, root) {
  'use strict';
  var CELL = 32, WIDE = 46;                          // 一格多大；手上拿著長的東西時格子大一點。人的位置在格子正中間
  var ST = 0.42;                                     // 表面取樣的間距（比一個像素小，才不會有洞）
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光從畫面的左上方照下來
  var P = STORY.POSE, I = STORY.ITEM;

  // ---------------------------------------------------------------- 圖集的欄：每個姿勢有哪幾格、一格幾秒
  var ANIM = {}, FRAMES = [];
  function anim(name, n, sec, order) { ANIM[name] = { at: FRAMES.length, n: n, sec: sec, order: order || null }; for (var i = 0; i < n; i++) FRAMES.push([name, i]); }
  anim('idle', 2, 0.62); anim('walk', 4, 0); anim('sit', 2, 0.9); anim('eat', 3, 0.42, [0, 1, 2, 2, 1, 0, 0, 0]);
  anim('carry', 4, 0); anim('hold', 1, 1); anim('shovel', 3, 0.26, [0, 0, 1, 2, 2]); anim('lie', 2, 1.5); anim('kneel', 2, 0.5);
  anim('warm', 2, 0.8); anim('pour', 2, 0.5); anim('stir', 4, 0.24); anim('cup', 2, 0.8); anim('cupwalk', 4, 0);
  anim('hands', 2, 0.34); anim('handswalk', 4, 0); anim('write', 2, 0.32, [0, 1, 0, 1, 1, 0, 0, 0, 0]); anim('hit', 3, 0.2, [0, 0, 0, 1, 2, 2, 2]);
  anim('drink', 2, 0.6, [0, 1, 1, 1]); anim('dead', 1, 1);
  anim('snowed', 1, 1); anim('climb', 4, 0.16); anim('push', 2, 0.5); anim('pushwalk', 4, 0); anim('cower', 2, 0.18); anim('read', 2, 1.1, [0, 0, 0, 1, 0, 0]); anim('strike', 4, 1); anim('ground', 2, 1.3);
  anim('toast', 2, 0.55); anim('cheer', 2, 0.4); anim('gulp', 2, 0.7);
  anim('shove', 5, 1); anim('knock', 4, 1);                 // 撞一下、敲一下：第幾格看做到幾成
  anim('prone', 2, 1.2); anim('listen', 2, 1.6); anim('sew', 4, 0.28); anim('pull', 4, 0.5, [0, 1, 2, 1, 2, 3, 3, 3]); anim('stiffwalk', 4, 0); anim('stiffidle', 1, 1);      // V0.23
  anim('fever', 4, 0.42, [0, 1, 0, 1, 0, 1, 2, 3, 2, 1]); anim('wobble', 2, 0.5); anim('wobblewalk', 4, 0);      // V0.24
  anim('cover', 1, 1);                                      // V0.25
  anim('falter', 8, 1);                                     // V0.28：手抬起來，停一下，又放下
  var COLS = FRAMES.length;
  var OF = {}; OF[P.SIT] = 'sit'; OF[P.EAT] = 'eat'; OF[P.CARRY] = 'hold'; OF[P.SHOVEL] = 'shovel'; OF[P.LIE] = 'lie'; OF[P.KNEEL] = 'kneel'; OF[P.WARM] = 'warm';
  OF[P.POUR] = 'pour'; OF[P.STIR] = 'stir'; OF[P.CUP] = 'cup'; OF[P.HANDS] = 'hands'; OF[P.WRITE] = 'write'; OF[P.HIT] = 'hit'; OF[P.DRINK] = 'drink';
  OF[P.SNOWED] = 'snowed'; OF[P.CLIMB] = 'climb'; OF[P.PUSH] = 'push'; OF[P.COWER] = 'cower'; OF[P.READ] = 'read'; OF[P.GROUND] = 'ground';
  OF[P.TOAST] = 'toast'; OF[P.CHEER] = 'cheer'; OF[P.GULP] = 'gulp';
  OF[P.PRONE] = 'prone'; OF[P.LISTEN] = 'listen'; OF[P.SEW] = 'sew'; OF[P.PULL] = 'pull'; OF[P.FEVER] = 'fever'; OF[P.WOBBLE] = 'wobble'; OF[P.COVER] = 'cover';
  var MOVING = {}; MOVING[P.CARRY] = 'carry'; MOVING[P.CUP] = 'cupwalk'; MOVING[P.HANDS] = 'handswalk'; MOVING[P.POUR] = 'cupwalk'; MOVING[P.PUSH] = 'pushwalk'; MOVING[P.CLIMB] = 'climb'; MOVING[P.WOBBLE] = 'wobblewalk';

  // 這一刻是第幾格。o: { pose 代號, moving, walk 走了多遠（步）, now, id（讓每個人的節奏錯開）, act 做一下就過去的動作 [哪一種（ACT）, 做到幾成] }
  function pick(o) {
    if (o.act && o.act[0] === STORY.ACT.STRIKE) return ANIM.strike.at + (o.act[1] < 0.4 ? 0 : (o.act[1] < 1 ? 1 : (o.act[1] < 1.35 ? 2 : 3)));      // 舉起來 → 停在最高 → 打下去 → 收回來
    if (o.act && o.act[0] === STORY.ACT.SHOVE && o.act[1] >= 0 && o.act[1] < 1) return ANIM.shove.at + Math.floor(o.act[1] * 10 / 2);      // 站穩、往後收、肩膀頂上去、壓著、鬆開
    if (o.act && o.act[0] === STORY.ACT.KNOCK && o.act[1] >= 0 && o.act[1] < 1) return ANIM.knock.at + Math.floor(o.act[1] * 4);
    if (o.act && o.act[0] === STORY.ACT.FALTER && o.act[1] >= 0 && o.act[1] < 1) return ANIM.falter.at + Math.floor(o.act[1] * 8);
    var n = o.moving ? (MOVING[o.pose] || 'walk') : (OF[o.pose] || 'idle'), a; if (o.stiff && (n === 'walk' || n === 'idle')) n = 'stiff' + n; a = ANIM[n];      // stiff：動作很僵的人（V0.23）
    if (o.moving && n !== 'climb') return a.at + (Math.floor(o.walk || 0) & 3);
    var k = Math.floor((o.now || 0) / a.sec + ((o.id || 0) * 0.37) % 7), L = a.order ? a.order.length : a.n;
    k = ((k % L) + L) % L;
    return a.at + (a.order ? a.order[k] : k);
  }

  // ---------------------------------------------------------------- 小工具
  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function mul(a, k) { return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function fixed(c) { c = c.slice(); c.fix = true; return c; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function add(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; }
  function along(a, d, k) { return [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function v3(a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
  function hash(a, b, c) { var h = (a * 374761393 + b * 668265263 + c * 2147483647) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // 一個主色 → [暗, 中, 亮, 反光]：朝上的面是「亮」那一階，所以主色放在第三格
  function tones(c, hi) { return [mul(c, 0.5), mul(c, 0.76), c.slice(), mix(c, [255, 255, 255], hi === undefined ? 0.16 : hi)]; }

  // ---------------------------------------------------------------- 一格的畫布：顏色、高度（高的蓋住低的）、是哪一節（描內框用）
  function Frame(th, size) {
    var n = size * size;
    this.cs = Math.cos(th); this.sn = Math.sin(th); this.w = size; this.o = size >> 1;
    this.d = new Float32Array(n); this.c = new Uint8Array(n * 3); this.p = new Uint8Array(n);
    for (var i = 0; i < n; i++) this.d[i] = -1e9;
  }
  Frame.prototype.px = function (Q) { return [Math.floor(this.o + Q[0] * this.cs - Q[1] * this.sn), Math.floor(this.o + Q[0] * this.sn + Q[1] * this.cs)]; };
  Frame.prototype.put = function (Q, pal, n, pid, bias) {
    var W = this.w, x = Math.floor(this.o + Q[0] * this.cs - Q[1] * this.sn), y = Math.floor(this.o + Q[0] * this.sn + Q[1] * this.cs);
    if (x < 0 || y < 0 || x >= W || y >= W) return;
    var i = y * W + x, d = Q[2] + (bias || 0);
    if (d <= this.d[i]) return;
    var c;
    if (pal.fix) c = pal;
    else {
      var l = (n[0] * this.cs - n[1] * this.sn) * LX + (n[0] * this.sn + n[1] * this.cs) * LY + n[2] * LZ;
      c = pal[l > 0.93 ? 3 : (l > 0.56 ? 2 : (l < 0.12 ? 0 : 1))];
    }
    this.d[i] = d; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pid;
  };
  // 一節管子（兩頭是圓的）：A → B。mat = 調色盤，或 (t 沿著管子 0~1, n 朝外的方向, Q) → 調色盤
  Frame.prototype.tube = function (A, B, ra, rb, mat, pid) {
    var ax = sub(B, A), L = len(ax), isFn = typeof mat === 'function', i, j, k;
    if (L < 1e-5) { this.ball(A, [ra, ra, ra], mat, pid); return; }
    var d = [ax[0] / L, ax[1] / L, ax[2] / L], w = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], e1 = norm(cross(d, w)), e2 = cross(d, e1), nT = Math.max(1, Math.ceil(L / ST));
    for (i = 0; i <= nT; i++) {
      var t = i / nT, C = along(A, d, L * t), rad = ra + (rb - ra) * t, nA = Math.max(6, Math.ceil(6.2832 * rad / ST));
      for (j = 0; j < nA; j++) {
        var an = 6.2832 * j / nA, ca = Math.cos(an), sa = Math.sin(an), n = [e1[0] * ca + e2[0] * sa, e1[1] * ca + e2[1] * sa, e1[2] * ca + e2[2] * sa];
        if (n[2] < -0.05) continue;
        var Q = along(C, n, rad), pal = isFn ? mat(t, n, Q) : mat;
        if (pal) this.put(Q, pal, n, pid);
      }
    }
    for (k = 0; k < 2; k++) this.ball(k ? B : A, [k ? rb : ra, k ? rb : ra, k ? rb : ra], isFn ? function (n2, Q2) { return mat(k, n2, Q2); } : mat, pid);
  };
  // 橢圓球（上半顆）：中心 C、三個方向的半徑 R = [f, r, u]
  Frame.prototype.ball = function (C, R, mat, pid) {
    var isFn = typeof mat === 'function', mx = Math.max(R[0], R[1], R[2]), nL = Math.max(2, Math.ceil(1.5708 * mx / ST)), i, j;
    for (i = 0; i <= nL; i++) {
      var la = 1.5708 * i / nL, cl = Math.cos(la), sl = Math.sin(la), nA = Math.max(1, Math.ceil(6.2832 * mx * cl / ST));
      for (j = 0; j < nA; j++) {
        var lo = 6.2832 * j / nA, q = [cl * Math.cos(lo), cl * Math.sin(lo), sl];
        var Q = [C[0] + R[0] * q[0], C[1] + R[1] * q[1], C[2] + R[2] * q[2]], n = norm([q[0] / R[0], q[1] / R[1], q[2] / R[2]]);
        var pal = isFn ? mat(n, Q) : mat;
        if (pal) this.put(Q, pal, n, pid);
      }
    }
  };
  // 一片平的（盾面、毯子、板子）：中心 C、兩個方向的半寬向量 U、V；shape(u, v) 回傳調色盤或 null（u、v 是 -1～1）
  Frame.prototype.slab = function (C, U, V, shape, pid) {
    var nu = Math.ceil(len(U) * 2 / ST), nv = Math.ceil(len(V) * 2 / ST), n = norm(cross(U, V)), i, j;
    if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
    for (i = 0; i <= nu; i++) for (j = 0; j <= nv; j++) {
      var u = i / nu * 2 - 1, v = j / nv * 2 - 1, pal = shape(u, v);
      if (pal) this.put([C[0] + U[0] * u + V[0] * v, C[1] + U[1] * u + V[1] * v, C[2] + U[2] * u + V[2] * v], pal, n, pid);
    }
  };
  Frame.prototype.dot = function (Q, col, pid, bias) { this.put(Q, col.fix ? col : fixed(col), [0, 0, 1], pid || 99, bias === undefined ? 1.2 : bias); };
  Frame.prototype.line = function (A, B, col, pid, bias) { var n = Math.ceil(len(sub(B, A)) / 0.4) || 1, i; for (i = 0; i <= n; i++) this.dot(v3(A, B, i / n), col, pid, bias); };

  // ---------------------------------------------------------------- 扮相：體格、頭上戴什麼、身上多了什麼
  var CAST = {
    shield: { w: 1.34, d: 1.2, h: 1.08, hat: 'iron', armor: true, mantle: true, back: 'shield', prop: 'logs' },
    recruit: { w: 0.92, hat: 'knit', scarf: true, prop: 'logs' },
    commander: { w: 1, hat: 'part', epaulet: true, cape: true, belt: true },
    veteran: { w: 1.02, hat: 'grey', beard: true, mantle: true },
    cook: { w: 1.16, d: 1.18, hat: 'cook', apron: true, prop: 'pot' },
    medic: { w: 0.94, hat: 'tied', strap: true, band: true },
    guard1: { w: 1, hat: 'kettle', belt: true, cloak: true },
    guard2: { w: 1.04, hat: 'hood', belt: true, tool: 'axe', prop: 'sack' },
    guard3: { w: 0.96, hat: 'fur', belt: true, tool: 'sword' },
    sentry: { w: 0.98, hat: 'fur', belt: true, scarf: true, tool: 'sword' },
    courier: { w: 0.94, hat: 'part', scarf: true, strap: true, cloak: true },
    foe: { w: 1.1, d: 1.1, hat: 'mask', rags: true },
    foe2: { w: 0.98, hat: 'mask', horn: 1, rags: true, belt: true },
    foe3: { w: 1.2, d: 1.16, hat: 'mask', horn: 2, rags: true, mantle: true }
  };
  function colorsOf(look) {
    var coat = hex(look.coat || '#5a6270'), skin = hex(look.skin || '#d8a782'), hair = hex(look.hair || '#4a3626'), boots = hex(look.boots || '#2a262c'), pack = hex(look.pack || '#4a4c55'), acc = hex(look.accent || '#7d6a4c');
    var line = look.lining ? hex(look.lining) : mul(coat, 0.7);
    var C = {
      coat: tones(coat), coatD: tones(mul(coat, 0.72), 0.08), skin: tones(skin, 0.12), hair: tones(hair, 0.18), boots: tones(boots, 0.12), pack: tones(pack, 0.14), acc: tones(acc, 0.22), lining: tones(line, 0.1),
      pants: tones(mix(mul(coat, 0.5), [40, 38, 44], 0.5), 0.06), glove: tones(mix(acc, [70, 58, 46], 0.6), 0.1),
      steel: tones([146, 156, 172], 0.45), steelD: tones([92, 100, 116], 0.25), fur: tones([116, 100, 84], 0.3), furD: tones([84, 72, 62], 0.22),
      cloth: tones([226, 220, 204], 0.4), wood: tones([134, 94, 58], 0.2), woodD: tones([98, 68, 44], 0.16), bark: tones([92, 74, 58], 0.14), clay: tones([176, 150, 118], 0.3), iron: tones([72, 78, 90], 0.3),
      wool: tones([112, 104, 98], 0.12), woolB: tones([92, 100, 112], 0.12), pillow: tones([198, 192, 180], 0.3), gold: tones([214, 172, 84], 0.5),
      rime: [[150, 166, 194], [190, 203, 222], [226, 234, 244], [246, 250, 254]], paper: tones([222, 210, 178], 0.4), leather: tones([112, 72, 48], 0.2), sackB: tones(mix(pack, [122, 104, 78], 0.55), 0.2), jerky: tones([122, 62, 44], 0.2),
      soup: fixed([152, 104, 58]), ale: fixed([214, 152, 66]), dark: fixed([20, 18, 24]), eye: fixed([255, 74, 58]), rust: fixed([122, 82, 58]), white: fixed([236, 240, 246]), ridge: fixed([190, 198, 212]), blood: fixed([110, 14, 24])
    };
    C.outline = [20, 18, 28];
    return C;
  }

  // ---------------------------------------------------------------- 頭：H 中心、fd 臉朝前多少（低頭 = 往前移、臉看不到）
  function head(F, C, K, H, bow, info) {
    var hat = K.hat, R = 2.9, i, a, s, big = K.armor ? 0.35 : 0;
    var face = function (n, Q) { return Q[0] - H[0] > 1.15 + (bow || 0) && Math.abs(Q[1] - H[1]) < 2.35; };
    info.head = H;
    if (hat === 'iron') {                                    // 鐵盔：頭頂一道稜，前面一條橫縫
      F.ball(H, [R + 0.6, R + 0.35, R + 0.6], function (n, Q) {
        var f = Q[0] - H[0], r = Q[1] - H[1];
        if (f > 1.7 && f < 2.8 && Math.abs(r) < 2.0) return C.dark;
        if (Math.abs(r) < 0.5 && f < 1.5) return C.ridge;
        return f > 1.7 ? C.steelD : C.steel;
      }, 20);
      return;
    }
    if (hat === 'kettle') {                                  // 寬邊鐵盔
      F.ball([H[0], H[1], H[2] - 0.6], [4.15, 4.0, 1.5], C.steelD, 20);
      F.ball([H[0], H[1], H[2] + 0.2], [2.7, 2.6, 2.7], function (n, Q) { return Math.abs(Q[1] - H[1]) < 0.45 ? C.steelD : C.steel; }, 21);
      return;
    }
    if (hat === 'mask') {                                    // 敵人：黑兜帽壓著一張沒有表情的面具，兩點紅光
      F.ball([H[0] - 0.4, H[1], H[2]], [3.5, 3.4, 3.4], C.hair, 20);
      F.ball([H[0] + 1.6, H[1], H[2] - 0.2], [1.9, 2.1, 2.2], C.coat, 21);
      F.dot([H[0] + 2.2, H[1] - 1.1, H[2] + 1.6], C.eye, 22, 3); F.dot([H[0] + 2.2, H[1] + 1.1, H[2] + 1.6], C.eye, 22, 3);
      if (K.horn === 1) { F.tube([H[0] + 0.6, H[1], H[2] + 2.4], [H[0] - 3.6, H[1], H[2] + 3.4], 0.9, 0.3, C.bark, 23); return; }      // 頭頂一道往後的木稜
      if (K.horn === 2) for (i = 0; i < 4; i++) { s = i & 1 ? 1 : -1; F.tube([H[0] - 0.6 - (i >> 1) * 1.2, H[1] + s * 2.4, H[2] + 1.2], [H[0] + 0.6 - (i >> 1) * 3.4, H[1] + s * 4.9, H[2] + 2.8], 0.75, 0.2, C.bark, 23); }      // 兩側各兩截
      else F.tube([H[0] - 1.2, H[1] - 2.3, H[2] + 1.2], [H[0] - 2.6, H[1] - 4.4, H[2] + 2.6], 0.8, 0.2, C.bark, 23);      // 兜帽上綁著兩截骨頭一樣的木片
      if (!K.horn) F.tube([H[0] - 1.2, H[1] + 2.3, H[2] + 1.2], [H[0] - 2.6, H[1] + 4.4, H[2] + 2.6], 0.8, 0.2, C.bark, 23);
      return;
    }
    if (hat === 'hood') {
      F.ball([H[0] - 0.3, H[1], H[2]], [3.3, 3.2, 3.2], function (n, Q) { return face(n, Q) && Math.abs(Q[1] - H[1]) < 1.8 ? C.skin : C.coatD; }, 20);
      F.tube([H[0] - 2.2, H[1], H[2] - 0.6], [H[0] - 3.9, H[1], H[2] - 2.4], 1.7, 0.7, C.coatD, 20);
      return;
    }
    F.ball(H, [R, R - 0.1, R], function (n, Q) {
      var f = Q[0] - H[0], r = Q[1] - H[1];
      if (hat === 'knit') return face(n, Q) ? C.skin : (f > 0.5 ? C.pack : (Math.abs(f + 1.0) < 0.5 ? C.acc : C.coatD));      // 毛線帽：反摺的帽緣、一圈花紋
      if (hat === 'fur') return f > 1.35 && Math.abs(r) < 1.9 ? C.skin : (Math.abs(r) > 1.8 || f > 0.4 ? C.fur : C.acc);       // 毛皮帽：兩側垂著護耳
      if (hat === 'cook') return f > 1.5 && Math.abs(r) < 2.1 ? C.skin : C.cloth;
      if (hat === 'part') return f > 1.05 ? C.skin : (Math.abs(r - 0.9) < 0.35 && f < 0.9 && f > -1.4 ? C.skin : C.hair);        // 旁分的短髮
      if (hat === 'grey') return f > 0.75 && Math.abs(r) < 1.9 ? (f > 2.0 ? C.hair : C.skin) : C.hair;
      return f > 1.0 ? C.skin : C.hair;
    }, 20);
    if (hat === 'knit') F.ball([H[0] - 0.4, H[1], H[2] + 2.5], [1.2, 1.2, 1.0], C.acc, 21);                                      // 毛球
    if (hat === 'fur') for (i = 0; i < 2; i++) { s = i ? 1 : -1; F.ball([H[0] + 0.3, H[1] + s * 2.7, H[2] - 1.2], [1.6, 1.0, 1.8], C.fur, 21); }
    if (hat === 'cook') { F.ball([H[0] - 0.6, H[1], H[2] + 1.6], [2.9, 3.0, 1.9], C.cloth, 21); for (a = 0; a < 5; a++) F.dot([H[0] - 0.6 + Math.cos(a * 1.2566) * 1.7, H[1] + Math.sin(a * 1.2566) * 1.7, H[2] + 3.2], [198, 190, 172], 21, 0.6); }
    if (hat === 'tied') { F.ball([H[0] - 2.9, H[1], H[2] - 0.4], [1.5, 1.2, 1.3], C.hair, 21); F.dot([H[0] - 2.2, H[1], H[2] + 1.6], C.acc[2], 21, 1); }      // 腦後紮起來的頭髮
    if (K.beard) F.ball([H[0] + 2.7, H[1], H[2] - 1.6], [1.4, 1.7, 1.6], C.hair, 22);
  }

  // ---------------------------------------------------------------- 身體。Z 是這個姿勢的資料：
  //   legs [左, 右]（{ k 膝蓋, a 腳踝 }）、lean 上半身往前多少、low 往下蹲多少、twist、arm [左, 右]（手的位置 [f, r, u]）、bow 低頭、breath
  function body(F, C, K, Z, info) {
    var w = K.w || 1, dd = K.d || 1, B = Z.breath ? 1.04 : 1, low = Z.low || 0, i, s, T = [Z.lean || 0, 0, 17 - low], ct = Math.cos(Z.twist || 0), st = Math.sin(Z.twist || 0);
    function up(p) { return [T[0] + p[0] * ct - p[1] * st, T[1] + p[0] * st + p[1] * ct, T[2] + p[2]]; }
    // 腿、靴子
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var G = Z.legs[i];
      F.tube([(Z.hip || 0), s * 1.9 * w, 9 - low], G.k, 1.8, 1.5, K.armor ? C.iron : C.pants, 2 + i);
      F.tube(G.k, G.a, 1.5, 1.25, C.boots, 2 + i);
      F.ball([G.a[0] + 1.1, G.a[1], G.a[2]], [2.0, 1.35, 1.2], C.boots, 4 + i);
    }
    F.ball([Z.hip || 0, 0, 10 - low], [2.9 * dd, 3.7 * w, 3], C.coatD, 6);
    // 外套下襬、披風、破布
    if (K.cape || K.cloak) {
      var L = K.cape ? 1.0 : 0.85, col = K.cape ? C.coatD : C.pack, sw = Z.sway || 0;
      F.slab([T[0] - 3.4 * L, sw, T[2] - 3], [3.2 * L, sw * 0.4, 3.2], [0, 4.6 * w, 0], function (u, v) {
        var e = Math.abs(v) * (1.0 + (u + 1) * 0.12), k = u < -0.6 ? 1 - (-0.6 - u) * 0.7 : 1; if (e > k) return null;
        if (K.cape && (u < -0.84 || Math.abs(v) > k - 0.12)) return C.lining;
        return K.cape && (Math.abs(v - 0.34) < 0.09 || Math.abs(v + 0.4) < 0.08) ? C.coat : col; }, 7);
    }
    if (K.rags) for (i = 0; i < 6; i++) { var y = -4.6 + i * 1.84, h = hash(i, 3, 17); F.tube([T[0] - 1.4, y * 0.9, T[2] - 1.5], [T[0] - 4.2 - h * 3.4, y * 1.25 + (Z.sway || 0), 6], 1.6, 0.3, i & 1 ? C.hair : C.coatD, 7); }
    // 軀幹
    F.ball(up([0, 0, -4]), [3.1 * dd, 4.7 * w * B, 4.6], function (n, Q) {
      var f = (Q[0] - T[0]) * ct + (Q[1] - T[1]) * st, r = -(Q[0] - T[0]) * st + (Q[1] - T[1]) * ct;
      if (K.apron && f > 0.4 && Math.abs(r) < 3.4) return C.cloth;
      if (K.strap && Math.abs(r - f * 1.3 + 0.4) < 0.62) return C.pack;                         // 斜背的藥箱帶子
      if (K.belt && Math.abs(r) < 0.45 && f > 0.6) return C.coatD;                              // 衣襟
      return K.armor ? C.iron : C.coat;
    }, 8);
    if (K.strap) F.ball(up([-2.6, 3.2, -6]), [1.9, 2.2, 1.8], C.pack, 9);                        // 藥箱
    // 肩膀
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      if (K.armor) {
        F.ball(up([-0.2, s * 5.5 * w * 0.98, -2.0]), [3.5, 2.7, 2.8], function (n, Q) { var e = Math.abs(n[1]) > 0.62 || Math.abs(n[0]) > 0.7; return hash(Math.round(Q[0] * 0.8) + 20, Math.round(Q[1] * 0.8) + 20, 8 + i) > 0.95 ? C.rust : (e ? C.steelD : C.iron); }, 10 + i);
        F.dot(up([0.4, s * 5.4 * w, 0.9]), C.steel[2], 10 + i, 1);
      } else F.ball(up([0, s * 4.3 * w * B, -2.6]), [2.1, 1.8, 2.2], C.coat, 10 + i);
      if (K.epaulet) { F.ball(up([0.1, s * 4.5 * w, -0.7]), [1.5, 1.4, 0.8], C.gold, 10 + i); }
    }
    if (K.mantle) for (i = 0; i < 11; i++) { var a = i / 11 * 6.2832; F.ball(up([Math.cos(a) * (K.armor ? 3.5 : 2.6) - 0.3, Math.sin(a) * (K.armor ? 4.6 : 3.7 * w), K.armor ? 0.4 : -0.6]), [1.35, 1.5, 1.2], i & 1 ? C.fur : C.furD, 13); }      // 毛領
    if (K.scarf) { F.ball(up([0.6, 0, 0.3]), [3.2, 3.3, 1.4], C.acc, 13); F.tube(up([-1.6, 1.6, 0]), up([-4.6, 2.6 + (Z.sway || 0) * 0.6, -3]), 1.0, 0.8, C.acc, 13); }
    // 手臂、手
    info.hand = [];
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var h0 = Z.arm[i], sh = up([0.2, s * 4.6 * w * B, -3]), el = h0.e || [(sh[0] + h0[0]) / 2 - 0.8, (sh[1] + h0[1]) / 2 + s * 1.3 * w, (sh[2] + h0[2]) / 2 - 0.6];
      if (Z.elbow && Z.elbow[i]) el = Z.elbow[i];
      F.tube(sh, el, 1.55, 1.4, K.armor ? C.iron : C.coat, 14 + i);
      F.tube(el, h0, 1.4, 1.15, function (t) { return t > 0.72 && K.band && i === 0 ? C.acc : (K.armor && t > 0.4 ? C.steelD : C.coat); }, 14 + i);
      F.ball(h0, [1.25, 1.25, 1.1], K.armor ? C.iron : C.glove, 16 + i);
      info.hand.push(h0);
    }
    if (Z.pack) {                                            // 背在背上的包袱：布包起來打個結，兩條帶子繞過肩膀
      F.ball(up([-4.7, 0, -2.6]), [3.0, 4.3, 3.6], function (n, Q) { return Math.abs(Q[1] - T[1]) < 0.5 || Math.abs(Q[0] - T[0] + 4.6) < 0.45 ? C.leather : C.sackB; }, 18);
      F.ball(up([-4.7, 0, 1.2]), [1.1, 1.3, 0.8], C.leather, 19);
      for (i = 0; i < 2; i++) { s = i ? 1 : -1; F.line(up([-3.0, s * 2.6, -0.4]), up([1.6, s * 3.2, -0.6]), C.leather[1], 12, 1.4); }
    }
    if (K.back === 'shield' && !Z.bare) shieldOn(F, C, T, w);
    var Hd = [T[0] + 0.6 + (Z.nod || 0), (Z.turn || 0), T[2] + 5.4], yaw = Z.yaw || 0;
    if (yaw) { var c0 = F.cs, s0 = F.sn, th = Math.atan2(s0, c0) + yaw, cy = Math.cos(yaw), sy = Math.sin(yaw); F.cs = Math.cos(th); F.sn = Math.sin(th); head(F, C, K, [Hd[0] * cy + Hd[1] * sy, Hd[1] * cy - Hd[0] * sy, Hd[2]], Z.bow || 0, info); F.cs = c0; F.sn = s0; info.head = Hd; }      // 頭和身體朝不一樣的方向
    else head(F, C, K, Hd, Z.bow || 0, info);
    if (Z.rime) {                                            // 坐久了：頭上、肩上、腿上積了一層
      F.ball([T[0] + 0.1 + (Z.nod || 0), 0, T[2] + 7.0], [2.5, 2.5, 1.7], C.rime, 40);
      for (i = 0; i < 2; i++) { s = i ? 1 : -1; F.ball(up([-0.3, s * 4.5 * w, -0.9]), [2.3, 1.9, 1.7], C.rime, 41 + i); F.ball([Z.legs[i].k[0] - 0.6, Z.legs[i].k[1], Z.legs[i].k[2] + 1.0], [2.0, 1.1, 0.9], C.rime, 43 + i); }
      F.ball([Z.legs[1].a[0] + 0.8, Z.legs[1].a[1], Z.legs[1].a[2] + 0.8], [1.4, 1.0, 0.8], C.rime, 45);
    }
    return T;
  }
  // 背在背上的大盾：木板包鐵邊，斜斜立著，從上面看是背後一片弧形
  function shieldOn(F, C, T, w) {
    F.slab([T[0] - 4.6, 0, T[2] - 3], [1.7, 0, 5], [0, 6.2, 0], function (u, v) {
      if (Math.abs(v) > 1 - Math.max(0, u) * 0.15) return null;
      var e = Math.max(Math.abs(u), Math.abs(v)); return e > 0.86 ? C.steelD : (Math.abs(v) < 0.1 ? C.steelD : (Math.floor((v + 1) * 4) & 1 ? C.wood : C.woodD));
    }, 19);
    F.ball([T[0] - 5.4, 0, T[2] - 0.4], [1.0, 1.5, 1.0], C.steel, 19);
  }

  // ---------------------------------------------------------------- 手上的東西
  function bundle(F, C, kind, at) {
    var i;
    if (kind === 'roll') {                                   // 一大捲布：兩頭綁著，中間往下沉
      F.tube([at[0] + 0.6, -12, at[2] - 1.6], [at[0] + 0.2, 0, at[2] - 0.4], 2.6, 3.6, C.cloth, 30); F.tube([at[0] + 0.2, 0, at[2] - 0.4], [at[0] + 0.8, 13, at[2] - 1.8], 3.6, 2.2, C.cloth, 30);
      for (i = 0; i < 4; i++) { var y0 = [-9.4, -3.4, 3.6, 9.8][i], w0 = [3.0, 3.5, 3.4, 2.7][i]; F.line([at[0] - w0, y0, at[2] + 1.4], [at[0] + 0.4, y0 + 0.3, at[2] + 3.4], [116, 98, 74], 31, 1.4); F.line([at[0] + 0.4, y0 + 0.3, at[2] + 3.4], [at[0] + w0, y0, at[2] + 1.4], [116, 98, 74], 31, 1.4); } return;
    }
    if (kind === 'basin') { F.ball([at[0] + 0.4, 0, at[2] - 1.2], [3.2, 4.0, 1.8], C.steelD, 30); F.slab([at[0] + 0.4, 0, at[2] + 0.8], [2.8, 0, 0], [0, 3.6, 0], function (u, v) { var d = u * u + v * v; return d > 1 ? null : (d > 0.78 ? C.steel : fixed(u + v < -0.5 ? [206, 226, 236] : [120, 158, 178])); }, 31); return; }
    if (kind === 'snow') { F.ball([at[0] + 0.4, 0, at[2] - 1.2], [3.2, 4.0, 1.8], C.steelD, 30); F.ball([at[0] + 0.4, 0, at[2] + 0.2], [2.7, 3.4, 1.7], C.rime, 31); return; }
    if (kind === 'wrap') { F.ball([at[0] + 0.2, 0, at[2] - 0.6], [2.0, 2.6, 1.6], C.cloth, 30); F.line([at[0] - 1.6, 0, at[2] + 1], [at[0] + 2, 0, at[2] + 1], [138, 120, 92], 31, 1.2); return; }
    if (kind === 'boots') { for (i = -1; i <= 1; i += 2) { F.tube([at[0] - 1.2, i * 1.9, at[2] - 0.6], [at[0] + 2.0, i * 1.9, at[2] + 0.2], 1.5, 1.5, C.leather, 30); F.ball([at[0] - 2.2, i * 2.1, at[2] - 0.2], [1.5, 1.4, 1.5], C.leather, 31); F.dot([at[0] + 2.8, i * 1.9, at[2] + 1.2], C.dark, 32, 1.4); } return; }      // V0.25
    if (kind === 'sack') { F.ball([at[0], at[1], at[2]], [3.1, 4.4, 2.8], C.clay, 30); F.ball([at[0] - 0.4, at[1] + 4.2, at[2] + 0.4], [1.0, 1.1, 1.0], C.clay, 31); F.line([at[0] - 1.1, at[1] + 3.4, at[2] + 2], [at[0] + 0.9, at[1] + 3.4, at[2] + 2], [110, 88, 62], 31, 1); return; }
    if (kind === 'plank') {                                  // 橫抱著兩片長木板
      for (i = 0; i < 2; i++) F.slab([at[0] - 1.0 + i * 2.2, (i - 0.5) * 1.4, at[2] + i * 0.8], [1.25, 0, 0], [0, 9.4, 0], function (u, v) { return Math.abs(v) > 0.93 || Math.abs(u) > 0.8 ? C.woodD : (Math.abs(Math.abs(v) - 0.74) < 0.05 ? C.steelD : C.wood); }, 30 + i);
      return;
    }
    if (kind === 'pot') {                                    // 一鍋湯
      F.ball([at[0], at[1], at[2] - 1], [3.3, 3.5, 2], C.iron, 30);
      F.slab([at[0], at[1], at[2] + 1.2], [2.6, 0, 0], [0, 2.8, 0], function (u, v) { var d = u * u + v * v; return d > 1 ? null : (d > 0.8 ? C.steelD : C.soup); }, 31);
      return;
    }
    for (i = 0; i < 5; i++) {                               // 一捆柴：橫抱在胸前
      var f = at[0] - 1.6 + (i % 3) * 1.7, u = at[2] + (i > 2 ? 1.9 : 0), o = (i * 7 % 3) * 0.7 - 0.7;
      F.tube([f, -5.2 + o, u], [f, 5.0 + o, u], 1.15, 1.1, i & 1 ? C.bark : C.woodD, 30 + (i > 2 ? 1 : 0));
      F.dot([f, 5.6 + o, u + 0.6], [196, 160, 112], 32, 1.4); F.dot([f, -5.8 + o, u + 0.6], [196, 160, 112], 32, 1.4);
    }
    F.line([at[0] - 2, -1.6, at[2] + 3.2], [at[0] + 2.2, -1.6, at[2] + 3.2], [196, 176, 132], 32, 0.6); F.line([at[0] - 2, 2, at[2] + 3.2], [at[0] + 2.2, 2, at[2] + 3.2], [196, 176, 132], 32, 0.6);
  }
  function bowl(F, C, at, full) {
    F.ball([at[0], at[1], at[2] - 0.7], [2.0, 2.0, 1.2], C.clay, 33);
    F.slab([at[0], at[1], at[2] + 0.6], [1.45, 0, 0], [0, 1.45, 0], function (u, v) { return u * u + v * v > 1 ? null : (full ? C.soup : C.dark); }, 34);
  }

  // ---------------------------------------------------------------- 姿勢
  function stand(s, ff) { return { k: [0.8 + (ff || 0) * 0.4, s * 2.1, 5.4], a: [1.1 + (ff || 0), s * 2.3, 1.4] }; }
  function stride(i) {
    var fwd = function (s) { return { k: [2.7, s * 2.1, 5.6], a: [4.8, s * 2.2, 1.6] }; }, back = function (s) { return { k: [-1.2, s * 2.1, 5.2], a: [-4.6, s * 2.2, 2] }; };
    var lift = function (s) { return { k: [1.9, s * 2.1, 6], a: [0.2, s * 2.2, 2.6] }; }, plant = function (s) { return stand(s, -1.0); };
    return i === 0 ? [fwd(-1), back(1)] : (i === 1 ? [plant(-1), lift(1)] : (i === 2 ? [back(-1), fwd(1)] : [lift(-1), plant(1)]));
  }
  var SEAT = [{ k: [5.2, -2.3, 8.2], a: [5.8, -2.4, 2] }, { k: [5.2, 2.3, 8.2], a: [5.8, 2.4, 2] }];
  var FLOOR = [{ k: [4.4, -2.3, 4.6], a: [8.6, -2.9, 1.6] }, { k: [4.4, 2.5, 6.2], a: [7.6, 3.1, 1.6] }];      // 坐在地上：腿往前伸
  var TWO = {}; TWO[I.STOOL] = TWO[I.BAR] = TWO[I.SPEAR] = 1;      // 兩隻手拿的

  function draw(F, C, K, name, i, info, it, yaw) {
    var w = K.w || 1, Z = { legs: [stand(-1), stand(1)], arm: [[1.6, -5.4 * w, 10], [1.6, 5.4 * w, 10]], sway: 0 }, T, k, held = it && it !== I.PACK && it !== I.BOWL && it !== I.CART ? it : 0;
    Z.pack = it === I.PACK; Z.yaw = (yaw || 0) * 0.454;
    var load = it === I.ROLL ? 'roll' : (it === I.BASIN ? 'basin' : (it === I.WRAP ? 'wrap' : (it === I.SNOW ? 'snow' : (it === I.BOOTS ? 'boots' : ''))));      // V0.23：兩隻手抱著的
    if (load) { held = 0; if (/walk$/.test(name)) name = 'carry'; else if (/idle$/.test(name)) name = 'hold'; }
    if (it === I.PLANK && (name === 'idle' || name === 'walk')) name = name === 'idle' ? 'hold' : 'carry';
    if (it === I.BOWL && (name === 'idle' || name === 'walk')) name = name === 'idle' ? 'cup' : 'cupwalk';
    var gait = function () { Z.legs = stride(i); Z.lean = 0.7; Z.twist = i === 0 ? 0.13 : (i === 2 ? -0.13 : 0); Z.sway = [1, 0.3, -1, -0.3][i]; };
    if (name === 'idle') { Z.breath = i; Z.sway = i * 0.4; }
    else if (name === 'stiffidle') { Z.lean = -0.5; Z.arm = [[0.9, -5.7 * w, 9.6], [0.9, 5.7 * w, 9.6]]; }
    else if (name === 'stiffwalk') {                         // 膝蓋不太彎、手不會擺：一腳一腳往前挪
      k = [3.4, 0.6, -3.0, 0.6][i]; Z.legs = [{ k: [k * 0.5, -2.2, 5.4], a: [k, -2.3, i === 3 ? 2.2 : 1.4] }, { k: [-k * 0.5 + 0.4, 2.2, 5.4], a: [0.6 - k, 2.3, i === 1 ? 2.2 : 1.4] }]; Z.lean = -0.4; Z.turn = [0.5, 0, -0.5, 0][i]; Z.arm = [[0.9, -5.7 * w, 9.8], [0.9, 5.7 * w, 9.8]];
    }
    else if (name === 'listen') { Z.lean = 1.6; Z.low = 1; Z.nod = 0.7 + i * 0.2; Z.yaw = 1.05; Z.arm = [[7.6, -3.4, 13], [6.4, 3.6, 11 + i * 0.4]]; Z.breath = i; }      // 耳朵湊過去，一隻手扶著
    else if (name === 'sew') { k = T0(Z); Z.lean = 0.3; Z.nod = 0.4; Z.arm = [[4.2, -2.5, k + 4], [[4.4, 5.8, 7.6, 6.0][i], [2.2, 3.6, 5.6, 3.8][i], k + [4.6, 4.4, 4, 4.2][i]]]; }
    else if (name === 'pull') { k = T0(Z) + 5.4; Z.low = 1; Z.nod = [0.2, 0.9, 0.6, 0][i]; Z.turn = [0, -0.4, 0.4, 0][i]; Z.arm = [[[0.6, 1.8, 2.6, 3.4][i], [-2.4, -3.0, -3.2, -2.6][i], k + [3.4, 1.4, -0.8, -3][i]], [[0.6, 2.2, 1.8, 3.4][i], [2.4, 3.2, 3.0, 2.6][i], k + [3.4, 0.4, 1.0, -3][i]]]; Z.elbow = [[1.6, -6.2, k - 2], [1.6, 6.2, k - 2]]; }
    else if (name === 'wobble') { Z.lean = 1.3; Z.low = 1.4; Z.nod = 1.1; Z.bow = 0.8; Z.turn = [0.8, -0.7][i]; Z.sway = [0.9, -0.9][i]; Z.twist = [0.16, -0.12][i]; Z.legs = [{ k: [1.6, -2.8, 5.2], a: [1.0, -3.3, 1.4] }, { k: [1.2, 2.8, 5.2], a: [0.4, 3.3, 1.4] }]; Z.arm = [[2.6 + i * 0.6, -3.0, 9], [1.2, 5.8, 9.6 - i * 0.6]]; }      // 頭垂著、往兩邊晃
    else if (name === 'wobblewalk') {                        // 腳拖在地上，每一步都歪到另一邊
      k = [2.6, 0.8, -2.2, 0.8][i]; Z.legs = [{ k: [k * 0.6 + 0.6, -2.7, 5.2], a: [k, -3.2, 1.4] }, { k: [-k * 0.6 + 0.8, 2.7, 5.2], a: [0.8 - k, 3.2, 1.4] }]; Z.lean = 1.6; Z.low = 1.4; Z.nod = 1.1; Z.bow = 0.8; Z.turn = [1.1, 0.2, -1.1, -0.2][i]; Z.sway = [1.2, 0.2, -1.2, -0.2][i]; Z.twist = [0.2, 0.04, -0.2, -0.04][i]; Z.arm = [[2.8, -3.0, 9 + (i & 1) * 0.6], [1.4 - k * 0.4, 6.0, 9.4]];
    }
    else if (name === 'walk') { gait(); k = [2.6, 0, -2.6, 0][i]; Z.arm = [[1.2 - k, -5.3 * w, 10.5], [1.2 + k, 5.3 * w, 10.5]]; }
    else if (name === 'sit') { Z.legs = SEAT; Z.lean = -0.4; Z.low = 3; Z.breath = i; Z.arm = [[4.0, -2.6 * w, 10], [4.0, 2.6 * w, 10]]; }
    else if (name === 'eat') {                               // 左手扶著碗、右手拿勺子
      Z.legs = SEAT; Z.lean = 0.5 + (i === 2 ? 0.2 : 0); Z.low = 3; Z.nod = 0.7; Z.bow = 0.4;
      Z.arm = [[6.0, -2.2, 12], [[7.2, 6.0, 4.6][i], [1.2, 1.4, 0.8][i], [13, 15, 18][i]]];
    }
    else if (name === 'drink') { Z.arm = i ? [[3.4, -1.3, 20], [3.4, 1.3, 20]] : [[4.4, -1.5, 14.5], [4.4, 1.5, 14.5]]; Z.lean = i ? -0.4 : 0.2; }
    else if (name === 'carry' || name === 'hold') { if (name === 'carry') gait(); else Z.breath = 0; Z.arm = [[4.4, -3.4, 13], [4.4, 3.4, 13]]; Z.lean = -0.5; }
    else if (name === 'cup' || name === 'cupwalk') { if (name === 'cupwalk') gait(); else Z.breath = i; Z.arm = [[4.5, -1.6, 14], [4.5, 1.6, 14]]; if (K.prop === 'pot') Z.arm = [[4.6, -3.4, 13], [4.6, 3.4, 13]]; }
    else if (name === 'pour') { Z.arm = [[4.2, -3.0, 13], [8.0 + i * 0.6, 1.4, 15 - i]]; Z.lean = 1.2; }
    else if (name === 'shovel') {
      Z.legs = [{ k: [2.4, -2.6, 5.4], a: [3.6, -2.9, 1.4] }, { k: [-1, 2.6, 5.4], a: [-2.8, 2.9, 1.6] }];
      Z.lean = [2.0, 1.2, 0.4][i]; Z.twist = [0, 0.18, 0.5][i]; Z.arm = [[[6.4, 5.4, 4.6][i], [-0.6, 0.6, 3.4][i], [9, 12, 14][i]], [[2.2, 1.6, 0.4][i], [2.6, 3.6, 5.4][i], [11, 12, 13][i]]];
    }
    else if (name === 'kneel') { Z.legs = [{ k: [4.2, -2.6, 3], a: [0.2, -2.8, 1.4] }, { k: [3.4, 2.8, 5.4], a: [4.6, 3.0, 1.4] }]; Z.low = 6; Z.lean = 2.6 + i * 0.5; Z.nod = 1.2; Z.bow = 0.9; Z.arm = [[7.6 + i * 0.5, -2.2, 4], [7.4 - i * 0.5, 2.4, 4]]; }
    else if (name === 'warm') { Z.lean = 0.6; Z.breath = i; Z.arm = [[5.8 + i * 0.4, -2.6, 13], [5.8 + i * 0.4, 2.6, 13]]; }
    else if (name === 'stir') { k = i * 1.5708; Z.lean = 1; Z.nod = 0.4; Z.arm = [[3.4, -4.6 * w, 12], [6.2 + Math.cos(k) * 1.1, 1.2 + Math.sin(k) * 1.4, 14]]; }
    else if (name === 'hands' || name === 'handswalk') {     // 兩隻手舉在前面擋著，身體往後縮
      if (name === 'handswalk') gait(); Z.lean = -1.2; k = i & 1 ? 0.6 : 0; Z.sway = k; Z.arm = [[5.2 + k, -3.2, 19], [5.2 - k, 3.2, 19]];
    }
    else if (name === 'falter') {                            // 一隻手慢慢抬起來，手指張開、發抖，再垂下去
      Z.lean = [0, 0.3, 0.7, 0.9, 0.9, 0.5, 0.1, -0.3][i]; Z.nod = [0, 0, 0, 0, 0.2, 0.6, 1, 1][i]; Z.sway = [0, 0, 0, 0.5, -0.5, 0, 0, 0][i];
      Z.arm = [[2.0, -4.6 * w, 9], [[2.6, 5.2, 7.8, 8.6, 8.4, 6.6, 4.4, 2.4][i], [4.4, 3.8, 3.0, 2.8, 2.4, 3.2, 4.0, 4.6][i] * w, [10, 14, 18.5, 20.5, 20, 16, 12, 9][i]]];
    }
    else if (name === 'write') { Z.legs = SEAT; Z.low = 3; Z.lean = 0.6; Z.nod = 1.0; Z.bow = 0.7; Z.arm = [[5.6, -3.0, 12], [6.4 + i * 0.3, 1.4 + i * 1.3, 12]]; }
    else if (name === 'hit') {                               // 劈柴、練劍：舉過頭、往下、砍到底
      Z.legs = [{ k: [2.2, -2.7, 5.4], a: [3.2, -3.1, 1.4] }, { k: [-1.2, 2.7, 5.4], a: [-3, 3.1, 1.6] }];
      Z.lean = [-0.8, 0.8, 1.8][i]; Z.arm = [[[0.4, 4.6, 6.2][i], [-1.0, -0.8, -0.6][i], [25, 19, 10][i]], [[-0.6, 4.0, 5.4][i], [1.4, 1.0, 0.8][i], [25, 18, 10][i]]];
    }
    else if (name === 'ground') { Z.legs = FLOOR; Z.low = 6; Z.lean = -0.6; Z.nod = 0.3; Z.arm = [[4.0, -2.8 * w, 7], [3.8, 2.6 * w, 7]]; Z.breath = i; }
    else if (name === 'snowed') { Z.legs = FLOOR; Z.low = 6; Z.lean = -0.8; Z.nod = 1.5; Z.bow = 1.6; Z.arm = [[3.4, -1.8, 7.4], [3.6, 1.6, 7]]; Z.rime = true; }
    else if (name === 'climb') {                             // 翻牆：兩隻手輪流往前搆，身體貼著
      Z.legs = [{ k: [i === 0 ? 2.4 : 0.4, -2.5, 5.6], a: [i === 0 ? 0.4 : -3.8, -2.8, 2.6] }, { k: [i === 2 ? 2.4 : 0.4, 2.5, 5.6], a: [i === 2 ? 0.4 : -3.8, 2.8, 2.6] }];
      Z.lean = 1.6; Z.low = 2; Z.nod = 0.5; Z.twist = [0.24, 0, -0.24, 0][i]; Z.arm = [[[9.6, 7.4, 4.4, 6.4][i], -3.2, [17, 16, 13, 15][i]], [[4.4, 6.4, 9.6, 7.4][i], 3.2, [13, 15, 17, 16][i]]];
    }
    else if (name === 'push' || name === 'pushwalk') {       // 兩手抵著、整個人往前傾
      if (name === 'pushwalk') gait(); else Z.legs = [{ k: [2.8, -2.6, 5.4], a: [3.4, -2.9, 1.4] }, { k: [-1.6, 2.6, 5.2], a: [-4.8, 2.9, 1.8] }];
      Z.twist = 0; Z.lean = 2.4 + (name === 'push' ? i * 0.9 : 0); Z.low = 1; Z.nod = 0.6; Z.arm = [[8.6 + (name === 'push' ? i * 0.5 : 0), -3.6, 13], [8.6 + (name === 'push' ? i * 0.5 : 0), 3.6, 13]];
    }
    else if (name === 'shove') {                             // 腿一前一後踩住，收回來再用肩膀頂上去
      Z.legs = [{ k: [[2.6, 1.4, 4.6, 4.4, 3.2][i], -2.6, 5.2], a: [3.4, -2.9, 1.4] }, { k: [-1.6, 2.6, [5.2, 4.4, 5.8, 5.6, 5.2][i]], a: [[-4.8, -4.8, -5.8, -5.8, -5][i], 2.9, 1.8] }];
      Z.lean = [1.6, -1.4, 5.4, 4.6, 2.4][i]; Z.low = [1, 2, 2, 2, 1][i]; Z.nod = [0.5, 0.1, 1.5, 1.3, 0.6][i]; Z.bow = i === 2 || i === 3 ? 0.8 : 0; Z.twist = [0, 0.34, -0.5, -0.4, 0][i];
      Z.arm = [[[8.2, 5.2, 10.6, 10.2, 8.8][i], [-3.6, -4.2, -3.0, -3.0, -3.6][i], 13], [[8.2, 4.4, 9.8, 9.6, 8.6][i], [3.6, 4.6, 2.4, 2.6, 3.6][i], 13]];
    }
    else if (name === 'knock') {                             // 右手舉起來、往前敲、彈回來
      Z.lean = [0.4, 0.1, 1.2, 0.7][i]; Z.sway = [0, 0.3, -0.3, 0][i]; Z.arm = [[1.6, -5.2 * w, 10.5], [[4.6, 3.4, 8.4, 6.2][i], [3.4, 4.2, 2.0, 2.8][i], [15, 18, 16, 16][i]]];
    }
    else if (name === 'cower') {                             // 縮成一團，兩手抱著頭
      Z.legs = [{ k: [4.0, -2.8, 5.6], a: [1.6, -3.0, 1.4] }, { k: [4.0, 2.8, 5.6], a: [1.6, 3.0, 1.4] }]; Z.low = 6; Z.lean = 1.4; Z.nod = 1.3; Z.bow = 1.2; Z.sway = i; Z.turn = i ? 0.35 : -0.2;
      k = T0(Z) + 5.4; Z.arm = [[2.6, -2.5, k + 1.6], [2.6, 2.5 + i * 0.3, k + 1.6]]; Z.elbow = [[3.0, -5.6, k - 3], [3.0, 5.6, k - 3]];
    }
    else if (name === 'toast' || name === 'cheer') {        // 一隻手把杯子舉得高高的（坐著、站著）
      if (name === 'toast') { Z.legs = SEAT; Z.low = 3; }
      Z.lean = 0.2; Z.nod = -0.3; Z.bow = -0.5; Z.sway = i * 0.5; Z.turn = 0.3; k = T0(Z);
      Z.arm = [name === 'toast' ? [4.0, -2.6 * w, 10] : [1.6, -5.4 * w, 10], [6.4 + i * 0.7, 4.4 * w - i * 0.4, k + 5 + i * 1.4]];
    }
    else if (name === 'gulp') {                              // 坐著，兩隻手把碗捧起來，頭往後仰
      Z.legs = SEAT; Z.low = 3; Z.lean = -0.4 - i * 0.4; Z.nod = -0.5 - i * 0.4; Z.bow = -1.2; k = T0(Z);
      Z.arm = [[3.7 - i * 0.4, -2.1, k + 6 + i], [3.7 - i * 0.4, 2.1, k + 6 + i]];
    }
    else if (name === 'read') { Z.lean = 0.3; Z.nod = 0.9; Z.bow = 0.6; Z.arm = [[5.0, -2.9, 13], [5.0, 2.9, 13 + i]]; }
    else if (name === 'strike') {
      Z.legs = i > 1 ? [{ k: [3.2, -2.5, 5.4], a: [4.6, -2.8, 1.4] }, { k: [-1.4, 2.6, 5.2], a: [-3.8, 2.9, 1.8] }] : [{ k: [1.6, -2.5, 5.4], a: [2.2, -2.8, 1.4] }, { k: [-0.6, 2.6, 5.2], a: [-2.2, 2.9, 1.6] }];
      Z.lean = [-0.4, -1.0, 2.0, 1.2][i];
      if (held === I.SPEAR) { Z.arm = [[[3.4, 1.4, 8.4, 6.4][i], -1.4, 12.5], [[-0.6, -2.6, 4.4, 2.4][i], 3.6, 12.5]]; Z.twist = [0.2, 0.34, -0.1, 0][i]; }
      else if (held === I.STOOL) Z.arm = [[[1.4, -0.8, 7.0, 6.0][i], -2.7, [20, 24, 12.5, 12][i]], [[1.4, -0.8, 7.0, 6.0][i], 2.7, [20, 24, 12.5, 12][i]]];
      else if (held === I.BAR) { Z.arm = [[[3.6, 1.6, 6.6, 6.4][i], [0.4, 2.0, -3.4, -4.0][i], 14], [[0.4, -1.6, 7.2, 5.6][i], [6.2, 6.4, 2.6, 0.6][i], 14]]; Z.twist = [0.24, 0.5, -0.4, -0.3][i]; }
      else { Z.arm = [[3.0, -4.8 * w, 11], [[1.4, -1.8, 7.6, 6.2][i], [6.6, 6.2, 0.8, 2.6][i], [17, 21, 12, 11][i]]]; Z.twist = [0.16, 0.42, -0.42, -0.26][i]; }
    }
    if (held === I.JERKY && (name === 'sit' || name === 'eat')) { Z.legs = FLOOR; Z.low = 6; Z.arm = name === 'sit' ? [[4.0, -2.8 * w, 7], [4.6, 2.2, 7.6]] : [[4.0, -2.8 * w, 7], [[5.2, 4.8, 4.0][i], [1.6, 1.4, 0.8][i], [8, 10, 13][i]]]; Z.nod = 0.3; Z.bow = 0; Z.lean = -0.4; }
    if (held && (name === 'idle' || name === 'walk')) {      // 拿在手上站著、走著
      k = name === 'walk' ? [1, 0, -1, 0][i] : 0;
      if (held === I.BAR) Z.arm = [[4.6, -3.6, 12 + k * 0.4], [5.6, 4.0, 13.4 - k * 0.4]]; else if (held === I.SPEAR) Z.arm = [Z.arm[0], [2.6 + k * 0.5, 5.6 * w, 12]]; else if (held === I.STOOL) Z.arm = [[4.6, -2.6, 13], [4.6, 2.6, 13]]; else Z.arm = [Z.arm[0], [3.2 + k * 0.7, 5.2 * w, 11.5]];
    }
    if (name === 'lie') { lying(F, C, K, i, info); return; }
    if (name === 'cover') { shroud(F, C, K, info); return; }
    if (name === 'fever') { lying(F, C, K, [0, 1.6, 0.8, 0.8][i], info, { cloth: it === I.WRAP, turn: [0, 0, 1.0, -1.0][i], gasp: i === 1, grip: i > 1 }); return; }
    if (name === 'dead' || name === 'prone') { fallen(F, C, K, info, it, name === 'prone' && i); return; }
    T = body(F, C, K, Z, info);
    if (it === I.CART) cart(F, C, i);
    // 手上拿的
    if (held && held !== I.PLANK && name !== 'read' && name !== 'climb') wield(F, C, held, Z.arm, name, i);
    if (name === 'sew') F.line(Z.arm[0], Z.arm[1], C.dark, 35, 1.5);
    if (load && (name === 'carry' || name === 'hold')) bundle(F, C, load, [5.0, 0, 13.6]);
    else if (name === 'carry' || name === 'hold') bundle(F, C, it === I.PLANK ? 'plank' : (K.prop === 'sack' ? 'sack' : 'logs'), [5.0, 0, 13.6]);
    else if (name === 'read') book(F, C, [6.7, 0, 14.2], i);
    else if (name === 'eat' && held === I.JERKY) return;
    else if (name === 'eat') { bowl(F, C, [6.6, -0.6, 12.6], true); F.line(Z.arm[1], [Z.arm[1][0] - (i === 2 ? 1 : 0.2), Z.arm[1][1] - 1.4, Z.arm[1][2]], [206, 210, 218], 35, 1.4); }
    else if (name === 'drink') bowl(F, C, [Z.arm[0][0] + 0.8, 0, Z.arm[0][2] + 0.4], true);
    else if (name === 'gulp') { k = [Z.arm[0][0] + 0.7, 0, Z.arm[0][2] + 0.6]; F.ball(k, [2.5, 2.5, 1.9], C.clay, 33); F.ball([k[0] + 0.7, 0, k[2] + 1.3], [1.2, 1.2, 0.9], function (n) { return n[2] < 0.75 ? fixed(C.clay[0]) : C.clay; }, 34); }      // 碗底朝上
    else if (name === 'cup' || name === 'cupwalk') { if (K.prop === 'pot') bundle(F, C, 'pot', [5.8, 0, 13.6]); else bowl(F, C, [5.4, 0, 14.6], true); }
    else if (name === 'pour') { if (K.prop === 'pot') bundle(F, C, 'pot', [4.8, -3.2, 13]); ladle(F, C, Z.arm[1], [Z.arm[1][0] + 3.4, Z.arm[1][1] + 0.4, 12]); }
    else if (name === 'stir') ladle(F, C, Z.arm[1], [Z.arm[1][0] + 3.6, Z.arm[1][1] * 0.6, 9]);
    else if (name === 'write') { F.line(Z.arm[1], [Z.arm[1][0] - 1.2, Z.arm[1][1] + 1.6, 16], [232, 232, 226], 35, 1); }
    else if (name === 'shovel') spade(F, C, Z.arm[1], Z.arm[0], i);
    else if (name === 'hit') tool(F, C, K.tool || 'axe', Z.arm[1], Z.arm[0], i);
  }
  function T0(Z) { return 17 - (Z.low || 0); }
  // 手上拿著的東西。A = [左手, 右手]
  function wield(F, C, kind, A, name, i) {
    var h = A[1], st = name === 'strike', d = st ? norm([[-0.2, -0.9, 0.98, 0.94][i], [0.75, 0.5, -0.2, -0.34][i], [0.5, 0.2, -0.05, 0][i]]) : norm([0.94, 0.26, 0.2]), s = norm([-d[1], d[0], 0]), k, q;
    if (kind === I.SWORD) {
      F.tube(along(h, d, -1.6), along(h, d, 0.8), 0.7, 0.7, C.woodD, 35); F.line(along(along(h, d, 1.2), s, -1.9), along(along(h, d, 1.2), s, 1.9), C.gold[1], 35, 1);
      F.slab(along(h, d, 5.2), [d[0] * 3.9, d[1] * 3.9, d[2] * 3.9], [s[0] * 0.95, s[1] * 0.95, 0], function (u, v) { return Math.abs(v) > 1.05 - Math.max(0, u - 0.6) * 2.4 ? null : (Math.abs(v) < 0.34 ? C.steelD : C.steel); }, 36);
    } else if (kind === I.CLEAVER) {
      F.tube(along(h, d, -1.2), along(h, d, 1.2), 0.75, 0.75, C.wood, 35);
      F.slab(along(along(h, d, 3.7), s, 0.5), [d[0] * 2.4, d[1] * 2.4, 0], [s[0] * 1.8, s[1] * 1.8, 0], function (u, v) { return v > 0.5 ? C.steel : C.steelD; }, 36);
    } else if (kind === I.AXE) {
      F.tube(along(h, d, -2), along(h, d, 5.6), 0.65, 0.6, C.wood, 35); F.slab(along(along(h, d, 5.0), s, 1.0), [d[0] * 1.6, d[1] * 1.6, 0], [s[0] * 1.9, s[1] * 1.9, 0], function (u, v) { return Math.abs(u) > 0.62 + v * 0.4 ? null : (v > 0.4 ? C.steel : C.steelD); }, 36);
    } else if (kind === I.LADLE) {
      F.line(along(h, d, -1.4), along(h, d, 5.4), C.steel[1], 35, 1); F.line(along(along(h, d, -1.4), s, 0.5), along(along(h, d, 5.4), s, 0.5), C.steelD[1], 35, 0.8);
      q = along(h, d, 6.4); F.ball([q[0], q[1], q[2] - 0.6], [2.2, 2.2, 1.4], C.steel, 36); F.slab([q[0], q[1], q[2] + 0.9], [1.4, 0, 0], [0, 1.4, 0], function (u, v) { return u * u + v * v > 1 ? null : C.dark; }, 37);
    } else if (kind === I.SPEAR) {
      var a = st ? A[1] : h, dir = st ? norm(sub(A[0], A[1])) : norm([1, -0.04, 0.02]), tip = along(a, dir, st ? 10.4 : 9.4), sp = norm([-dir[1], dir[0], 0]); if (st && i > 1) tip = along(a, dir, i === 2 ? 9.6 : 9.8);
      F.tube(along(a, dir, -7), tip, 0.62, 0.6, C.wood, 35); F.slab(along(tip, dir, 1.1), [dir[0] * 2.0, dir[1] * 2.0, 0], [sp[0] * 1.35, sp[1] * 1.35, 0], function (u, v) { return Math.abs(v) > (1 - u) * 0.75 ? null : (v > 0 ? C.steel : C.steelD); }, 36);
    } else if (kind === I.STOOL) {                           // 板凳：方的座面，四隻腳
      q = [(A[0][0] + A[1][0]) / 2 + (st && i < 2 ? -1.0 : 2.4), 0, (A[0][2] + A[1][2]) / 2 + 1.4];
      for (k = 0; k < 4; k++) F.tube([q[0] + (k & 1 ? 1.5 : -1.5), (k & 2 ? 3.1 : -3.1), q[2]], [q[0] + (k & 1 ? 2.6 : -2.6), (k & 2 ? 4.0 : -4.0), q[2] - 5], 0.7, 0.6, C.woodD, 35);
      F.slab(q, [2.2, 0, 0], [0, 4.0, 0], function (u, v) { return Math.abs(u) > 0.8 || Math.abs(v) > 0.9 ? C.woodD : (Math.abs(u) < 0.14 ? C.woodD : C.wood); }, 36);
    } else if (kind === I.BAR) {                             // 門閂：一根很長的方木，中間包著鐵
      var dd = norm(sub(A[1], A[0])), m = v3(A[0], A[1], 0.5), B0 = along(m, dd, st ? -6.4 : -9.6), B1 = along(m, dd, st ? 9.8 : 9.6);
      F.tube(B0, B1, 1.25, 1.25, function (t) { return Math.abs(t - 0.5) < 0.07 || t < 0.07 || t > 0.93 ? C.steelD : C.wood; }, 35);
    } else if (kind === I.JERKY) { F.tube(h, [h[0] + 2.6, h[1] - 0.6, h[2] + 0.8], 0.95, 0.7, C.jerky, 35); }
    else if (kind === I.MUG) {                               // 木杯：箍著一圈鐵，上面一層泡沫
      q = [h[0] + 1.3, h[1] - 0.7, h[2] + 0.4]; F.ball([q[0], q[1], q[2] - 1.2], [2.15, 2.15, 1.9], function (n) { return n[2] < 0.5 ? C.steelD : C.wood; }, 35);
      F.slab([q[0], q[1], q[2] + 0.8], [1.6, 0, 0], [0, 1.6, 0], function (u, v) { return u * u + v * v > 1 ? null : (u - v > 0.35 ? C.ale : C.white); }, 36);
    }
    else if (kind === I.SALVE) { F.ball([h[0] + 1.2, h[1] - 0.6, h[2] + 0.2], [1.6, 1.6, 1.5], C.clay, 35); F.ball([h[0] + 1.2, h[1] - 0.6, h[2] + 1.6], [1.0, 1.0, 0.6], C.woodD, 36); }      // 小藥罐
    else if (kind === I.BOOK) { F.slab([h[0] + 1.4, h[1] - 0.4, h[2] + 1.0], [2.2, 0, 0], [0, 1.6, 0], function (u, v) { return v > 0.62 ? C.paper : C.leather; }, 35); }
  }
  // 攤開的冊子
  function book(F, C, at, i) {
    F.slab([at[0], 0, at[2] - 0.4], [2.6, 0, 0], [0, 4.3, 0], function () { return C.leather; }, 35);
    F.slab(at, [2.2, 0, 0], [0, 3.8, 0], function (u, v) { return Math.abs(v) < 0.07 ? C.leather : (Math.abs(v) > 0.2 && Math.abs(v) < 0.84 && Math.abs(u) < 0.72 && Math.floor((u + 1) * 4.4) & 1 ? fixed(mul(C.paper[2], 0.72)) : C.paper); }, 36);
    if (i) F.slab([at[0], 0.8, at[2] + 1.4], [2.1, 0, 0], [0, 0.9, 1.4], function () { return C.paper; }, 37);
  }
  function ladle(F, C, A, B) { F.line(A, B, [120, 126, 138], 35, 1); F.ball(B, [1.4, 1.4, 1], C.steelD, 36); }
  function spade(F, C, A, B, i) {
    var d = norm(sub(B, A)), tip = along(B, d, [2.9, 3.9, 4.3][i]), s = norm([-d[1], d[0], 0]);
    F.tube(along(A, d, -1.6), tip, 0.62, 0.62, C.wood, 35);
    F.slab(along(tip, d, 2.2), [d[0] * 2.3, d[1] * 2.3, 0], [s[0] * 2.5, s[1] * 2.5, 0], function (u, v) { return i > 0 && Math.abs(v) < 0.8 && u > -0.7 ? C.white : (Math.abs(v) > 0.8 || u > 0.8 ? C.steel : C.steelD); }, 36);
  }
  function tool(F, C, kind, A, B, i) {
    var d = i === 0 ? norm([-0.9, 0.12, 0.3]) : norm([1, -0.08, 0]), L = kind === 'axe' ? [5, 4.6, 5][i] : [8.4, 7.4, 6.6][i], tip = along(B, d, L), s = norm([-d[1], d[0], 0]);
    if (kind === 'axe') { F.tube(along(A, d, -1), tip, 0.62, 0.62, C.wood, 35); F.slab(along(tip, s, -1.2), [d[0] * 1.5, d[1] * 1.5, 0.2], [s[0] * 1.9, s[1] * 1.9, 0], function (u, v) { return v < -0.55 ? C.steel : C.steelD; }, 36); return; }
    F.tube(along(A, d, -1.4), along(B, d, 1.2), 0.7, 0.7, C.woodD, 35); F.line(along(along(B, d, 1.4), s, -1.8), along(along(B, d, 1.4), s, 1.8), [150, 112, 70], 35, 1);
    F.tube(along(B, d, 1.6), tip, 0.95, 0.7, C.wood, 36);      // 練習用的木劍
  }
  // 躺在床上：頭朝前（f 正的那一頭），毯子蓋到胸口
  function lying(F, C, K, i, info, hot) {
    var w = K.w || 1, Kk = {}, q, tr = hot ? hot.turn : 0; for (q in K) Kk[q] = K[q];
    F.slab([7.4, 0, 4], [2.6, 0, 0], [0, 5.4, 0], function (u, v) { return u * u * 0.8 + v * v * v * v > 1 ? null : C.pillow; }, 1);
    F.ball([-3.4, 0, 3], [9.0, 4.6 * w + i * 0.15, 3.4 + i * 0.3], function (n, Q) {                       // 毯子
      if (Q[0] > 2.6) return C.pillow;                                                                  // 反摺的那一段
      return Math.abs(Q[0] + 5) < 0.6 || Math.abs(Q[0] + 0.4) < 0.5 ? C.wool : C.woolB;
    }, 8);
    F.tube([3.2, -3.9 * w, 4], [1.0, -2.2, 6.4], 1.4, 1.2, K.armor ? C.iron : C.coat, 14); F.ball([0.6, -1.6, 6.6], [1.2, 1.2, 1], C.skin, 16);      // 一隻手放在毯子上
    if (hot && hot.grip) { F.tube([3.0, 3.9 * w, 4], [1.6, 2.4, 6.6], 1.4, 1.2, C.coat, 15); F.ball([1.4, 2.0, 6.8], [1.2, 1.2, 1], C.skin, 17); }      // 抓著毯子
    if (Kk.hat === 'iron') Kk.hat = 'short'; else if (Kk.hat === 'kettle' || Kk.hat === 'hood' || Kk.hat === 'fur' || Kk.hat === 'knit' || Kk.hat === 'cook') Kk.hat = 'short';      // 睡覺不戴帽子
    Kk.beard = K.beard;
    // 仰躺：臉朝上，整張臉都看得到
    if (hot) {                                               // 發燒：頭往兩邊轉、張著嘴喘，額頭上一塊布
      F.ball([6.6, tr * 0.5, 6], [2.9, 2.8, 2.9], function (n, Q) { var f = Q[0] - 6.6, r = Q[1] - tr * 1.3; return f > 1.0 || Math.abs(r) > 2.2 ? C.hair : C.skin; }, 20);
      F.dot([6.7, tr - 1.0, 8.6], mul(C.skin[0], 0.8), 21, 1); F.dot([6.7, tr + 1.0, 8.6], mul(C.skin[0], 0.8), 21, 1); F.dot([5.9, tr * 1.1 - 1.5, 8.2], [206, 112, 92], 21, 1); F.dot([5.9, tr * 1.1 + 1.5, 8.2], [206, 112, 92], 21, 1);
      if (hot.gasp) F.dot([5.0, tr, 8.2], C.dark, 21, 1.4);
      if (hot.cloth) F.slab([7.75, tr * 0.8, 9.2], [0.55, 0, 0], [0, 2.1, 0], function (u) { return u < -0.2 ? C.rime[1].slice && fixed(C.rime[1]) : fixed(C.rime[2]); }, 23);
      info.head = [6.6, tr * 0.5, 9]; info.hand = [[0.6, -1.6, 6.6], [0, 3, 4]]; return;
    }
    F.ball([6.6, 0, 6], [2.9, 2.8, 2.9], function (n, Q) { var f = Q[0] - 6.6, r = Q[1]; return f > 1.0 || Math.abs(r) > 2.2 ? C.hair : C.skin; }, 20);
    F.dot([6.9, -1.0, 8.6], mul(C.skin[0], 0.8), 21, 1); F.dot([6.9, 1.0, 8.6], mul(C.skin[0], 0.8), 21, 1);      // 閉著的眼睛
    if (K.beard) F.ball([4.3, 0, 6.6], [1.3, 1.7, 1.6], C.hair, 22);
    info.head = [6.6, 0, 9]; info.hand = [[0.6, -1.6, 6.6], [0, 3, 4]];
  }
  // 被子拉到頭上（V0.25）：一整條，看得出頭和腳在哪裡
  function shroud(F, C, K, info) {
    var w = K.w || 1, tuck = function (n, Q) { return Math.abs(Q[1]) > 4.4 * w ? C.pillow : C.woolB; };
    F.slab([7.4, 0, 4], [2.6, 0, 0], [0, 5.4, 0], function (u, v) { return u * u * 0.8 + v * v * v * v > 1 ? null : C.pillow; }, 1);
    F.ball([-2.2, 0, 3], [10.4, 4.7 * w, 3.3], tuck, 8); F.ball([6.4, 0, 4.4], [3.4, 3.5, 3.7], C.woolB, 9); F.ball([-10, 0, 4], [2.0, 3.2, 3.0], C.woolB, 9);
    F.line([4.2, -2.6, 7.4], [3.8, 2.6, 7.4], C.wool[0], 10, 0.9); F.line([-4.6, -2.4, 6.6], [-5.4, 2.8, 6.4], C.wool[0], 10, 0.9);
    info.head = [6.6, 0, 9]; info.hand = [[0.6, -1.6, 6.6], [0, 3, 4]];
  }
  // 推著的車（V0.25）：兩個輪子、一塊板子，上面蓋著布
  function cart(F, C, i) {
    var s, k, a;
    for (s = -1; s <= 1; s += 2) { F.line([9.0, s * 3.8, 12.6], [15.0, s * 4.6, 8.6], C.woodD[1], 40, 1); F.line([9.0, s * 4.3, 12.6], [15.0, s * 5.1, 8.6], C.wood[1], 40, 0.8); F.slab([20.4, s * 7.2, 4.6], [4.4, 0, 0], [0, s * 0.7, 0], function () { return C.dark; }, 38); for (k = 0; k < 3; k++) { a = 16.6 + ((k * 2.9 + i * 1.45) % 7.8); F.dot([a, s * 7.4, 5.2], C.steelD[1], 39, 1); } }
    F.slab([21.2, 0, 7.4], [8.2, 0, 0], [0, 6.0, 0], function (u, v) { return Math.abs(v) > 0.86 || Math.abs(u) > 0.92 ? C.woodD : (Math.abs(v * 3 - Math.round(v * 3)) < 0.1 ? C.woodD : C.wood); }, 41);
    F.ball([20.4, 0, 7.8], [7.0, 4.4, 3.6], function (n, Q) { return Math.abs(Q[0] - 17.6) < 0.45 || Math.abs(Q[0] - 23.4) < 0.45 ? C.wool : C.pillow; }, 42); F.ball([26.0, 0.2, 8], [2.0, 2.4, 3.4], C.pillow, 42);
  }
  // 倒在地上：臉朝下，手腳攤開
  function fallen(F, C, K, info, it, up) {              // up：吸一口氣，背拱起來、手往前抓（V0.23）
    var w = K.w || 1, i, s, cl = C.coat;
    if (it === I.PACK) { F.ball([-2.4, 0.4, 5], [3.1, 3.9, 3], C.sackB, 30); F.ball([-2.4, 0.4, 7.8], [1.1, 1.2, 0.8], C.leather, 31); }
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1;
      F.tube([-3.4, s * 1.8, 2.4], [-7.0, s * (2.6 + i * 1.6), 2], 1.8, 1.5, C.pants, 2 + i); F.tube([-7.0, s * (2.6 + i * 1.6), 2], [-10.6 + i * 1.8, s * (3.0 + i * 1.2), 1.6], 1.5, 1.3, C.boots, 2 + i);
    }
    if (K.rags) for (i = 0; i < 5; i++) F.tube([-1, -3.6 + i * 1.8, 3.4], [-6 - hash(i, 5, 2) * 3, -5 + i * 2.5, 1.2], 1.6, 0.4, i & 1 ? C.hair : C.coatD, 7);
    F.ball([-0.6, 0, up ? 3.6 : 2.6], [up ? 5.2 : 4.8, (up ? 4.7 : 4.2) * w, 2.8], cl, 8);
    if (K.strap) F.ball([-2.4, 4.6, 2], [1.9, 2.2, 1.6], C.pack, 9);
    F.tube([2.6, -3.8 * w, 2.6], [6.4, -6.2, 1.8], 1.5, 1.3, cl, 14); F.tube([6.4, -6.2, 1.8], up ? [8.2, -4.0, 1.4] : [9.4, -5.0, 1.4], 1.3, 1.1, cl, 14); F.ball(up ? [8.8, -3.4, 1.4] : [10.2, -4.8, 1.4], [1.2, 1.2, 1], C.glove, 16);
    F.tube([2.4, 3.8 * w, 2.6], [0.6, 6.8, 1.8], 1.5, 1.3, cl, 15); F.tube([0.6, 6.8, 1.8], [-2.4, 7.6, 1.4], 1.3, 1.1, cl, 15); F.ball([-3.2, 7.6, 1.4], [1.2, 1.2, 1], C.glove, 17);
    if (K.hat === 'mask') { F.ball([5.6, 0.6, 3], [3.3, 3.2, 3], C.hair, 20); F.ball([7.4, 1.4, 2.6], [1.4, 1.7, 1.6], C.coat, 21); }
    else { F.ball([5.6, 0.6, 3], [2.8, 2.8, 2.8], function (n, Q) { return Q[1] - 0.6 > 1.5 && Q[0] > 5 ? C.skin : C.hair; }, 20); if (K.hat === 'tied') F.ball([3.4, 0.4, 4], [1.6, 1.2, 1.2], C.hair, 21); }
    info.head = [5.6, 0.6, 5]; info.hand = [[10.2, -4.8, 1.4], [-3.2, 7.6, 1.4]];
  }

  // ---------------------------------------------------------------- 算一格
  function cellOf(item) { return item === I.CART ? 66 : item && item !== I.BOOTS && item !== I.BASIN && item !== I.SNOW && item !== I.SALVE && item !== I.WRAP && item !== I.PACK && item !== I.JERKY && item !== I.BOWL && item !== I.BOOK && item !== I.MUG ? WIDE : CELL; }
  function frame(look, col, dir, armed, item, yaw) {
    var K0 = CAST[look.cast] || CAST.guard1, K = K0, C = colorsOf(look), f = FRAMES[col] || FRAMES[0], W = cellOf(item), F = new Frame(dir * Math.PI / 4, W), info = { head: null, hand: [] }, data = new Uint8ClampedArray(W * W * 4), x, y, i, k, j;
    if (armed && K0.back) { K = {}; for (k in K0) K[k] = K0[k]; K.back = null; }      // 盾拿在手上：背上就沒有了
    draw(F, C, K, f[0], f[1], info, item || 0, yaw || 0);
    for (y = 0; y < W; y++) for (x = 0; x < W; x++) {
      i = y * W + x; var o = i * 4, on = F.d[i] > -1e8;
      if (on) {
        // 內框：隔壁是別的一節、而且高很多 → 這一點壓暗，手臂、頭和身體才分得開
        var sk = 1, nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < W - 1 ? i + W : -1];
        if (F.p[i] < 90) for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.d[j] - F.d[i] > 2.4) sk = 0.6; }
        data[o] = F.c[i * 3] * sk; data[o + 1] = F.c[i * 3 + 1] * sk; data[o + 2] = F.c[i * 3 + 2] * sk; data[o + 3] = 255;
      } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < W - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - W] > -1e8) || (y < W - 1 && F.d[i + W] > -1e8)) {
        data[o] = C.outline[0]; data[o + 1] = C.outline[1]; data[o + 2] = C.outline[2]; data[o + 3] = 255;
      }
    }
    return { data: data, info: { head: F.px(info.head || [0, 0, 0]), hand: info.hand.map(function (q) { return F.px(q); }) } };
  }

  var API = { kit: { Frame: Frame, tones: tones, hex: hex, mix: mix, mul: mul, fixed: fixed, along: along, norm: norm, sub: sub, hash: hash },      // kit：其他劇本的人物也用同一套畫法（V0.70，public/js/shrinefolk.js）
    CELL: CELL, cellOf: cellOf, LIFT: 3, COLS: COLS, FRAMES: FRAMES, ANIM: ANIM, CAST: CAST, frame: frame, pick: pick };
  if (!root) return API;

  // ================================================================ 以下只在瀏覽器：用到才畫的圖集
  /*
   * 一個扮相、一樣拿在手上的東西，各一張圖集（盾衛拿著武器的時候也另外一張：背上沒有盾）。
   * at(方向, 第幾格, 要不要白的) → { x, y }（那一格在 sh.img 的哪裡；大小 sh.cell）：第一次用到才算、才在圖集裡佔一個位置，圖不夠大了就加長（sh.img 會換一張）。
   */
  var sheets = {}, ACROSS = 16;
  API.sheet = function (look, armed, item) {
    var key = look.cast + (armed ? '+' : '') + (look.coat || '') + ':' + (item || 0);
    if (sheets[key]) return sheets[key];
    var W = cellOf(item), sh = { cast: look.cast, cell: W, half: W >> 1, lift: API.LIFT, img: null, n: 0 }, cells = {}, g = null, rows = 0;
    function room(r) {                                      // 加長：舊的整張搬過去
      if (r <= rows) return;
      var old = sh.img, c = document.createElement('canvas'); rows = Math.max(r, rows * 2, 2); c.width = ACROSS * W; c.height = rows * W;
      g = c.getContext('2d'); if (old) g.drawImage(old, 0, 0); sh.img = c;
    }
    sh.at = function (dir, col, white, yaw) {
      var k = ((dir * COLS + col) * 2 + (white ? 1 : 0)) * 5 + (yaw || 0) + 2, o = cells[k], i;
      if (!o) {
        var data = frame(look, col, dir, armed, item, yaw).data, n = sh.n++, im; room(Math.floor(n / ACROSS) + 1);
        if (white) for (i = 0; i < W * W; i++) if (data[i * 4 + 3]) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255;
        im = g.createImageData(W, W); im.data.set(data);
        o = cells[k] = { x: (n % ACROSS) * W, y: Math.floor(n / ACROSS) * W };
        g.putImageData(im, o.x, o.y);
      }
      return o;
    };
    return (sheets[key] = sh);
  };
  return API;
});
