/*
 * PIXEL ARENA - 劇本《神無月》的人物和對手的圖（V0.70，角色資料 look.cast = 這裡的扮相）
 *
 * 和 public/js/garrison.js 同一套畫法（俯視、從正上方看；身體拆成管子和橢圓球，朝 8 個方向各投影一次，照光分四階、最後描外框），所以站在同一張地圖上看起來是同一個世界。
 * 差在衣服：寬袖子、袴、和服、披在背後的長髮；還有四隻腳的、飄著的。每個姿勢都是另外擺的影格，用到哪一格才算哪一格。
 *   has(扮相)、frame(look, 第幾格, 方向) → { data, w }、pick({ pose, moving, walk, now, id })、sheet(look).at(方向, 第幾格, 要不要白的)（和 Garrison 的用法一樣）
 * 座標：f 往前、r 往右、u 往上（單位 = 像素，再乘 K.s）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/story.js'), require('./garrison.js').kit, null);
  else { root.PA = root.PA || {}; root.PA.ShrineFolk = factory(root.PA.STORY, root.PA.Garrison.kit, root); }
})(typeof self !== 'undefined' ? self : this, function (STORY, G, root) {
  'use strict';
  var P = STORY.POSE, TAU = Math.PI * 2, tones = G.tones, hex = G.hex, fixed = G.fixed, mix = G.mix, mul = G.mul, hash = G.hash;
  // ---------------------------------------------------------------- 每個姿勢有哪幾格、一格幾秒
  var ANIM = {}, FRAMES = [], OF = {}, MOVING = {};
  function anim(name, n, sec, order) { ANIM[name] = { at: FRAMES.length, n: n, sec: sec, order: order || null }; for (var i = 0; i < n; i++) FRAMES.push([name, i]); }
  anim('idle', 2, 0.7); anim('walk', 4, 0); anim('sweep', 4, 0.26, [0, 1, 2, 3, 3, 2, 1, 0]); anim('seiza', 2, 1.1); anim('bow', 2, 1.2); anim('clap', 3, 0.16, [0, 1, 2, 2, 1, 0]); anim('sense', 4, 0.3);
  anim('tray', 1, 1); anim('traywalk', 4, 0); anim('mirror', 1, 1); anim('mirrorwalk', 4, 0); anim('dance', 8, 0.17); anim('scan', 4, 0.14); anim('hang', 3, 0.42, [0, 1, 2, 2, 1, 0]); anim('rope', 3, 0.3, [0, 1, 2, 1]); anim('wipe', 4, 0.2);
  anim('weep', 2, 0.24); anim('startle', 2, 0.08); anim('lie', 2, 1.4); anim('cower', 2, 0.16); anim('munch', 2, 0.16); anim('lunge', 2, 0.14); anim('float', 6, 0.14); anim('dead', 1, 1);
  OF[P.SWEEP] = 'sweep'; OF[P.SEIZA] = 'seiza'; OF[P.BOW] = 'bow'; OF[P.CLAP] = 'clap'; OF[P.SENSE] = 'sense'; OF[P.TRAY] = 'tray'; OF[P.MIRROR] = 'mirror'; OF[P.DANCE] = 'dance'; OF[P.SCAN] = 'scan'; OF[P.HANG] = 'hang'; OF[P.ROPE] = 'rope'; OF[P.WIPE] = 'wipe';
  OF[P.WEEP] = 'weep'; OF[P.STARTLE] = 'startle'; OF[P.LIE] = 'lie'; OF[P.COWER] = 'cower'; OF[P.MUNCH] = 'munch'; OF[P.LUNGE] = 'lunge'; MOVING[P.TRAY] = 'traywalk'; MOVING[P.MIRROR] = 'mirrorwalk';
  var COLS = FRAMES.length;
  function pick(o) {
    var n = o.moving ? (MOVING[o.pose] || 'walk') : (OF[o.pose] || 'idle'), a = ANIM[n]; if (o.moving) return a.at + (Math.floor(o.walk || 0) & 3);
    var k = Math.floor((o.now || 0) / a.sec + (n === 'dance' || n === 'sense' ? 0 : ((o.id || 0) * 0.37) % 7)), L = a.order ? a.order.length : a.n; k = ((k % L) + L) % L; return a.at + (a.order ? a.order[k] : k);
  }

  // ---------------------------------------------------------------- 扮相：s 多大、w 多寬、sleeve 袖子多大、hakama 下半身、hair 頭髮、hat
  var CAST = {
    miko: { cell: 58, s: 1.34, w: 0.92, sleeve: 1.5, hakama: '#b3242c', trim: '#c8323a', hair: 'long', ribbon: true },
    elder: { cell: 40, s: 1.12, w: 0.92, sleeve: 0.9, hakama: '#4a463c', trim: '#8c8468', hair: 'bald', stoop: 1, cane: true },
    girl: { cell: 36, s: 0.94, w: 0.86, sleeve: 0.5, hakama: '#48618a', trim: '#f4e4c8', hair: 'twin' },
    woman: { cell: 40, s: 1.12, w: 0.9, sleeve: 0.5, hakama: '#5b4a44', trim: '#f0e8da', hair: 'bun', apron: true },
    man: { cell: 40, s: 1.14, w: 1, sleeve: 0.3, hakama: '#2b3448', trim: '#d9b04c', hair: 'cap', bag: true },
    hunter: { cell: 42, s: 1.18, w: 1.12, sleeve: 0.4, hakama: '#4a3a2a', trim: '#8a7350', hair: 'straw', fur: true },
    deer: { cell: 72, beast: 'deer' }, imp: { cell: 36, beast: 'imp' }, andon: { cell: 36, beast: 'andon' }, brute: { cell: 64, beast: 'brute' }
  };
  function colors(look, K) {
    var coat = hex(look.coat || '#5a6270'), skin = hex(look.skin || '#d8a782'), hair = hex(look.hair || '#2a2026'), low = hex(K.hakama || '#444444'), trim = hex(K.trim || '#888888');
    return { coat: tones(coat, 0.3), coatD: tones(mul(coat, 0.78), 0.14), skin: tones(skin, 0.14), hair: tones(hair, 0.3), low: tones(low, 0.16), lowD: tones(mul(low, 0.66), 0.08), trim: tones(trim, 0.24), white: tones([240, 236, 228], 0.5), paper: tones([246, 242, 232], 0.4), wood: tones([142, 100, 62], 0.2), woodD: tones([92, 62, 40], 0.14), gold: tones([216, 172, 78], 0.5),
      straw: tones([196, 166, 98], 0.3), red: tones([196, 40, 44], 0.24), steel: tones([170, 188, 200], 0.5), dark: fixed([22, 18, 26]), glass: fixed([190, 216, 226]), shine: fixed([248, 253, 255]), leather: tones([116, 78, 50], 0.2), sock: tones([236, 232, 226], 0.2), fur: tones([126, 104, 78], 0.3), blush: fixed([222, 136, 116]), outline: [20, 16, 26] };
  }

  // ---------------------------------------------------------------- 一個人
  function person(F, C, K, name, i) {
    var s = K.s, w = K.w, V = function (f, r, u) { return [f * s, r * s, u * s]; }, B = function (f, r, u, a, b, c, m, id) { F.ball(V(f, r, u), [a * s, b * s, c * s], m, id); }, tube = function (p, q, a, b, m, id) { F.tube(p, q, a * s, b * s, m, id); }, j, k, sd;
    var Z = { lean: K.stoop || 0, low: 0, nod: K.stoop ? 0.8 : 0, turn: 0, tw: 0, sway: 0, flare: 1, L: [2.2, -5.6, 9.5], R: [2.2, 5.6, 9.5], step: null, kneel: 0, hold: '', shut: 0, hairSway: 0 }, walk = function () { Z.step = i; Z.sway = [1, 0.3, -1, -0.3][i]; Z.tw = i === 0 ? 0.14 : (i === 2 ? -0.14 : 0); Z.lean += 0.5; Z.hairSway = [0.8, 0.2, -0.8, -0.2][i]; };
    if (name === 'idle') { Z.sway = i * 0.4; Z.hairSway = i * 0.5; }
    else if (name === 'walk') { walk(); k = [2.4, 0, -2.4, 0][i]; Z.L = [1.6 - k, -5.4, 9.6]; Z.R = [1.6 + k, 5.4, 9.6]; }
    else if (name === 'sweep') { k = [-3.4, -1, 1.6, 4][i]; Z.lean = 1.1; Z.nod = 0.7; Z.tw = k * 0.08; Z.L = [4.6, -1.4 + k * 0.3, 13]; Z.R = [6.6, 1.6 + k * 0.5, 9]; Z.hold = 'broom'; Z.k = k; Z.sway = -k * 0.3; }
    else if (name === 'seiza') { Z.kneel = 1; Z.L = [4.4, -1.7, 7]; Z.R = [4.4, 1.7, 7]; Z.nod = 0.3 + i * 0.1; }
    else if (name === 'bow') { Z.lean = 4.4 + i * 0.3; Z.nod = 2; Z.low = 2; Z.L = [6.2, -2.2, 7]; Z.R = [6.2, 2.2, 7]; }
    else if (name === 'clap') { k = [3.2, 1.6, 0.7][i]; Z.lean = 0.6; Z.nod = 0.5; Z.L = [5.6, -k, 14.5]; Z.R = [5.6, k, 14.5]; if (i === 2) Z.spark = 1; }
    else if (name === 'sense') { Z.L = [5.2, -0.8, 13.6]; Z.R = [5.2, 0.8, 13.6]; Z.shut = 1; Z.hold = 'gohei'; Z.nod = 0.2; Z.hairSway = [0.6, 1.2, 0.4, -0.4][i]; Z.flare = 1.05 + (i & 1) * 0.05; }
    else if (name === 'tray' || name === 'traywalk') { if (name === 'traywalk') walk(); Z.L = [5.4, -2.9, 12.5]; Z.R = [5.4, 2.9, 12.5]; Z.hold = 'tray'; }
    else if (name === 'mirror' || name === 'mirrorwalk') { if (name === 'mirrorwalk') walk(); Z.L = [5.8, -3.2, 13]; Z.R = [5.8, 3.2, 13]; Z.hold = 'mirror'; }
    else if (name === 'dance') {                             // 八格：一手高、一手低，轉身，袖子甩出去
      k = i / 8 * TAU; Z.L = [2.6 + Math.sin(k) * 4.2, -7.4 - Math.cos(k) * 1.6, 13 + Math.cos(k) * 4]; Z.R = [3.4 - Math.sin(k) * 4.2, 7.4 - Math.cos(k) * 1.6, 14 - Math.cos(k) * 4]; Z.lean = 0.5 + Math.sin(k) * 0.5; Z.turn = Math.cos(k) * 0.7; Z.flare = 1.22; Z.sway = Math.sin(k) * 1.6; Z.hold = 'suzu'; Z.hairSway = -Math.sin(k) * 2.6; Z.tw = Math.sin(k) * 0.3;
    } else if (name === 'scan') { Z.L = [-0.6, -6, 11]; Z.R = [7.6, 1.4, 16 + (i & 1) * 0.5]; Z.hold = 'gohei'; Z.glow = 1; Z.hairSway = [1.4, 0.6, -0.4, 0.6][i]; Z.flare = 1.12; }
    else if (name === 'hang') { Z.lean = 0.3; Z.nod = -0.6; Z.L = [[4.4, 5.2, 5.6][i], -3.4, [12, 17, 20][i]]; Z.R = [[4.4, 5.2, 5.6][i], 3.4, [12, 17, 20][i]]; Z.hold = 'cloth'; }
    else if (name === 'rope') { Z.lean = 1; Z.nod = 0.4; Z.L = [6, [-2.6, -1, -3.4][i], [13, 15, 14][i]]; Z.R = [6, [2.6, 3.4, 0.8][i], [15, 13, 15][i]]; Z.hold = 'rope'; }
    else if (name === 'wipe') { k = i / 4 * TAU; Z.lean = 1.8; Z.nod = 0.9; Z.L = [5, -3.4, 9]; Z.R = [6.8 + Math.cos(k) * 1.7, 1.6 + Math.sin(k) * 2.2, 9]; Z.hold = 'rag'; }
    else if (name === 'weep') { Z.kneel = 1; Z.low = 1; Z.lean = 1; Z.nod = 1.3; Z.L = [3.6, -1.6, 13 + i * 0.5]; Z.R = [3.6, 1.6, 13.5 - i * 0.5]; Z.turn = i ? 0.3 : -0.2; }
    else if (name === 'startle') { Z.lean = -1.6; Z.L = [3.4, -6.4, 16 + i]; Z.R = [3.4, 6.4, 17 - i]; Z.sway = i ? 0.5 : -0.5; }
    else if (name === 'cower') { Z.low = 4; Z.lean = 1.2; Z.nod = 1.2; Z.kneel = 0.6; Z.L = [2.8, -2.6, 15]; Z.R = [2.8, 2.6 + i * 0.3, 15]; Z.sway = i * 0.6; Z.turn = i ? 0.3 : -0.2; }
    if (name === 'lie' || name === 'dead') { lying(F, C, K, i, V, B); return; }
    if (K.cane && (name === 'idle' || name === 'walk')) { Z.R = [5.2, 4.6, 10]; Z.hold = 'cane'; }
    var H = 16 - Z.low - (Z.kneel ? 5.5 : 0), T = function (f, r, u) { var c = Math.cos(Z.tw), n = Math.sin(Z.tw); return V(Z.lean + f * c - r * n, f * n + r * c, H + u); };
    // 下半身：袴（一褶一褶）或裙子、褲子；腳尖
    var st = Z.step, pleat = function (n, q) { var a = Math.atan2(q[1], q[0]); return ((Math.floor(a * 3.4 + 40.3 + Z.sway * 0.25) & 1) ? C.lowD : C.low); };
    if (Z.kneel) { B(0.4, 0, 3.4, 5.2, 4.9 * w, 3, pleat, 2); B(-3.4, 0, 2.6, 3, 3.6 * w, 2.2, C.lowD, 3); if (K.ribbon) { B(-5.4, -1.3, 1.8, 1.5, 1, 1, C.sock, 4); B(-5.4, 1.3, 1.8, 1.5, 1, 1, C.sock, 4); } }
    else {
      k = st === null ? 0 : [3.4, 0, -3.4, 0][st]; for (j = 0; j < 2; j++) { sd = j ? 1 : -1; B(1.2 + (j ? -k : k), sd * 1.9, 1.5, 2.1, 1.25, 1.2, K.ribbon || K.hair === 'bald' ? C.sock : C.woodD, 4 + j); }
      F.tube(V(Z.lean * 0.5 + 0.1, 0, H - 6), V(0.2 - Math.abs(k) * 0.06, Z.sway * 0.5, 3.4), 3.5 * s * w, 4.9 * s * w * Z.flare, pleat, 2); B(0.2 + k * 0.18, Z.sway * 0.5, 4, 4.9 * Z.flare, 4.8 * w * Z.flare, 2.2, pleat, 2);
    }
    // 腰帶、上半身
    F.ball(T(0, 0, -5), [3.5 * s, 4.1 * w * s, 2.6 * s], K.ribbon ? C.red : C.trim, 6);
    F.ball(T(0, 0, -2.6), [3.3 * s, 4.7 * w * s, 4.2 * s], function (n, q) { var c = Math.cos(-Z.tw), e = Math.sin(-Z.tw), x = q[0] / s - Z.lean, y = q[1] / s, f = x * c - y * e, r = x * e + y * c; if (K.apron && f > 0.6 && Math.abs(r) < 3.2) return C.white; if (K.fur && f < 1) return C.fur; if (f > 0.9 && Math.abs(Math.abs(r) - (3.4 - f) * 0.6) < 0.5) return K.ribbon ? C.red : C.trim; return C.coat; }, 8);
    for (j = 0; j < 2; j++) { sd = j ? 1 : -1; F.ball(T(0, sd * 4.1 * w, -1.6), [2.3 * s, 2.1 * s, 2.2 * s], K.fur ? C.fur : C.coat, 9 + j); }
    if (K.bag) { F.ball(T(-2.8, 3.4, -5), [2.2 * s, 2.5 * s, 2 * s], C.leather, 11); F.line(T(-1.4, 3, 0.6), T(2.2, -2.8, 0.4), C.leather[1], 12, 1.6); }
    // 袖子：手臂外面垂著一大片布，往身體外側甩
    for (j = 0; j < 2; j++) {
      sd = j ? 1 : -1; var h = j ? Z.R : Z.L, hand = V(h[0] + Z.lean * 0.6, h[1], h[2] - Z.low - (Z.kneel ? 0 : 0)), sh = T(0.2, sd * 4.3 * w, -2), el = [(sh[0] + hand[0]) / 2 - 0.9 * s, (sh[1] + hand[1]) / 2 + sd * 1.5 * s, (sh[2] + hand[2]) / 2 - 0.6 * s], sl = K.sleeve;
      F.tube(sh, el, 1.9 * s, (1.5 + sl * 0.5) * s, C.coat, 13 + j); F.tube(el, G.along(hand, G.norm(G.sub(el, hand)), 1.3 * s), (1.4 + sl * 0.6) * s, (1.2 + sl * 0.95) * s, function (t) { return t > 0.86 && sl > 1 ? C.trim : C.coat; }, 13 + j);
      if (sl > 0.8) { var d = G.norm(G.sub(hand, el)), m0 = G.along(el, d, Math.max(0.1, Math.hypot(hand[0] - el[0], hand[1] - el[1], hand[2] - el[2]) - 1.6 * s)); F.slab([m0[0] - 1.2 * s * sl, m0[1] + sd * 1.1 * s * sl, m0[2] - 1.9 * s], [1.9 * s * sl, 0, 0.4], [0, 1.7 * s * sl, 1.2], function (u, v) { return Math.abs(u) > 0.86 || v * sd > 0.84 ? (sl > 1 ? C.trim : C.coatD) : C.coatD; }, 15 + j); }      // 垂下來的那一片
      F.ball(hand, [1.2 * s, 1.2 * s, 1.1 * s], C.skin, 17 + j); Z[j ? 'hr' : 'hl'] = hand;
    }
    head(F, C, K, Z, T(0.7 + Z.nod, Z.turn, 5), V, s);
    held(F, C, K, Z, s, i, T);
  }
  function head(F, C, K, Z, H, V, s) {
    var R = 2.95 * s, h = K.hair, k, j, sd, Hx = function (f, r, u) { return [H[0] + f * s, H[1] + r * s, H[2] + u * s]; };
    if (h === 'long') {                                      // 長髮：往背後垂到腰，用白紙和紅繩綁起來；兩側的鬢髮
      for (k = 0; k < 5; k++) F.ball(Hx(-2.4 - k * 1.5, Z.hairSway * k * 0.24, -1 - k * 1.5), [2.0 * s, (1.9 - k * 0.12) * s, 1.7 * s], k === 1 ? C.white : C.hair, 19); F.ball(Hx(-10, Z.hairSway * 1.3, -8), [1.7 * s, 1 * s, 1.4 * s], C.hair, 19);
      F.line(Hx(-3.9, -1.9 + Z.hairSway * 0.24, 0), Hx(-3.9, 1.9 + Z.hairSway * 0.24, 0), C.red[2], 20, 2.4); for (sd = -1; sd <= 1; sd += 2) { F.slab(Hx(-4.3, sd * 2.7 + Z.hairSway * 0.3, 0.4), [0.9 * s, 0, 0], [0, 1.2 * s, 0.4], function (u, v) { return Math.abs(u) > 1 - Math.abs(v) * 0.2 ? null : C.white; }, 20); F.tube(Hx(1.4, sd * 2.6, 0), Hx(1.9 - Z.lean * 0.1, sd * 3.1, -4.4), 0.85 * s, 0.55 * s, C.hair, 21); }
    }
    F.ball(H, [R, R * 0.98, R], function (n, q) {
      var f = (q[0] - H[0]) / s, r = (q[1] - H[1]) / s; if (h === 'bald') return f > 0.9 || Math.abs(r) < 1.9 && f > -1.4 ? C.skin : C.hair; if (h === 'cap') return f > 1.9 ? C.skin : C.low; if (h === 'straw') return f > 2.2 ? C.skin : C.straw;
      if (h === 'long') return f > 1.55 && Math.abs(r) < 2.1 ? C.skin : C.hair; return f > 1.3 && Math.abs(r) < 2.2 ? C.skin : C.hair;
    }, 22);
    if (h === 'long') { F.line(Hx(1.7, -1.9, 1.5), Hx(1.7, 1.9, 1.5), C.hair[2], 23, 1.2); if (Z.shut) { F.dot(Hx(2.5, -1.1, 0.7), C.hair[0], 24, 1.6); F.dot(Hx(2.5, 1.1, 0.7), C.hair[0], 24, 1.6); } F.dot(Hx(-0.8, -0.9, 3), C.hair[3], 24, 1); F.dot(Hx(-0.2, -1.4, 2.8), C.hair[3], 24, 1); }
    if (h === 'twin') for (sd = -1; sd <= 1; sd += 2) { F.ball(Hx(-0.9, sd * 3.2, 0), [1.3 * s, 1.5 * s, 1.5 * s], C.hair, 23); F.ball(Hx(-1.6, sd * 4.4, -1.8), [1.2 * s, 1.2 * s, 1.5 * s], C.hair, 23); F.dot(Hx(-0.6, sd * 2.7, 1.6), [226, 70, 70], 24, 1.6); }
    if (h === 'bun') { F.ball(Hx(-2.5, 0, 1.2), [1.7 * s, 1.7 * s, 1.5 * s], C.hair, 23); F.line(Hx(-2.5, -2.3, 2.4), Hx(-2.5, 2.3, 2.6), [214, 170, 90], 24, 1); }
    if (h === 'cap') { F.ball(Hx(0, 0, 1.2), [R * 0.98, R * 0.98, R * 0.6], C.low, 23); F.ball(Hx(2.4, 0, 0.4), [1.7 * s, 2.3 * s, 0.6 * s], C.lowD, 23); F.dot(Hx(2.1, 0, 2), C.gold[2], 24, 2); }
    if (h === 'straw') { F.ball(Hx(-0.2, 0, 0.4), [5.4 * s, 5.3 * s, 1.7 * s], function (n, q) { var a = Math.atan2(q[1] - H[1], q[0] - H[0]), d = Math.hypot(q[0] - H[0], q[1] - H[1]); return (Math.floor(a * 7) + Math.floor(d / 1.6)) & 1 ? C.straw : tonesDark(C.straw); }, 23); F.ball(Hx(-0.2, 0, 1.6), [1.5 * s, 1.5 * s, 1.3 * s], C.straw, 24); }
    if (h === 'bald') { F.ball(Hx(2.2, 0, -2), [1.3 * s, 1.5 * s, 1.5 * s], C.hair, 23); F.dot(Hx(-0.6, -0.8, 2.9), C.skin[3], 24, 1); }
    void j; void V;
  }
  function tonesDark(t) { return t.dk || (t.dk = [mul(t[0], 0.9), mul(t[1], 0.86), mul(t[2], 0.86), mul(t[3], 0.9)]); }
  function held(F, C, K, Z, s, i, T) {
    var h = Z.hold, a = Z.hl, b = Z.hr, q, k, sd; if (!h) return;
    if (h === 'broom') { q = [b[0] + 5.4 * s, b[1] + Z.k * 0.9 * s, 2.2 * s]; F.tube([a[0] - 2.6 * s, a[1] - 0.8 * s, a[2] + 2.4 * s], [q[0] - 1.2 * s, q[1], q[2] + 1.6 * s], 0.55 * s, 0.55 * s, C.wood, 30); for (k = -2; k <= 2; k++) F.tube([q[0] - 1.2 * s, q[1], q[2] + 1.4 * s], [q[0] + 2.8 * s, q[1] + k * 0.95 * s - Z.k * 0.2 * s, 1.2 * s], 0.75 * s, 0.35 * s, C.straw, 31); F.ball([q[0] - 1 * s, q[1], q[2] + 1.6 * s], [0.9 * s, 1.1 * s, 0.9 * s], C.red, 32); }
    else if (h === 'gohei') {                                // 御幣：木棒，兩串折起來的白紙
      var up = Z.glow ? 1 : 0, d = Z.glow ? G.norm([1, 0.1, 0.12]) : G.norm([0.34, 0, 0.94]), tip = G.along(b, d, 6.4 * s); F.tube(G.along(b, d, -2.4 * s), tip, 0.5 * s, 0.5 * s, C.wood, 30);
      for (sd = -1; sd <= 1; sd += 2) for (k = 0; k < 4; k++) F.slab([tip[0] + (up ? 0.4 - k * 0.2 : -0.5 - k * 0.5) * s, tip[1] + sd * (1 + k * 1.25) * s, tip[2] + 0.9 * s - k * 0.4 * s], [1.15 * s, (k & 1 ? 0.5 : -0.5) * s, 0], [0, 0.8 * s, 0], function () { return C.paper; }, 31); F.ball(tip, [0.9 * s, 0.9 * s, 0.9 * s], C.gold, 32);
      if (Z.glow) for (k = 0; k < 5; k++) F.dot([tip[0] + (1.4 + k * 1.1) * s, tip[1] + Math.sin(k * 2 + i * 1.6) * 1.8 * s, tip[2] + 3], k & 1 ? [255, 246, 208] : [255, 196, 106], 33, 3);
    } else if (h === 'tray') { q = [7.4 * s, 0, 13.6 * s - Z.low * s]; F.slab(q, [2.7 * s, 0, 0], [0, 4.3 * s, 0], function (u, v) { return Math.abs(u) > 0.8 || Math.abs(v) > 0.88 ? C.woodD : C.red; }, 30); F.ball([q[0], q[1] - 2 * s, q[2] + 1 * s], [1.2 * s, 1.2 * s, 1.5 * s], C.white, 31); F.ball([q[0] + 0.2 * s, q[1] + 0.6 * s, q[2] + 0.8 * s], [1.3 * s, 1.3 * s, 1 * s], C.white, 31); F.ball([q[0], q[1] + 2.7 * s, q[2] + 0.8 * s], [1 * s, 1 * s, 1 * s], [[150, 66, 20], [206, 96, 30], [240, 136, 48], [255, 186, 110]], 31); }
    else if (h === 'mirror') { q = [7.8 * s, 0, 13.4 * s]; F.slab([q[0] - 0.9 * s, 0, q[2]], [0.9 * s, 0, 3.6 * s], [0, 4.2 * s, 0], function (u, v) { return u * u + v * v > 1 ? null : C.gold; }, 30); F.slab(q, [1.3 * s, 0, 3.1 * s], [0, 3.5 * s, 0], function (u, v) { var e = u * u + v * v; return e > 1 ? null : (Math.abs(u + v * 0.6 + 0.3) < 0.2 ? C.shine : C.glass); }, 31); }
    else if (h === 'suzu') { for (k = 0; k < 7; k++) F.ball([b[0] + (1.2 + (k % 3) * 1.2) * s, b[1] + ((k % 2) * 1.6 - 0.8) * s, b[2] + (1 + (k / 3 | 0) * 1.3) * s], [0.85 * s, 0.85 * s, 0.85 * s], C.gold, 30); for (k = 0; k < 4; k++) F.tube([b[0], b[1], b[2]], [b[0] - (3 + k) * s, b[1] + (2.4 + k * 1.1) * s * (Z.sway > 0 ? 1 : 0.6), 3 * s], 0.5 * s, 0.35 * s, [C.red, C.white, C.gold, [[40, 90, 60], [60, 130, 84], [92, 172, 112], [160, 220, 170]]][k], 29); F.slab([a[0] + 1.6 * s, a[1], a[2] + 0.6 * s], [1.9 * s, 0, 0.6], [0, 2.6 * s, 0], function (u, v) { return u < -0.8 ? null : (Math.abs(v) > 1 - (u + 1) * 0.1 ? null : (Math.floor((v + 1) * 4) & 1 ? C.red : C.gold)); }, 30); }
    else if (h === 'cloth') { F.slab([6.6 * s, 0, (Z.hl[2] + Z.hr[2]) / 2 - 3 * s], [0.8 * s, 0, 3 * s], [0, 4.2 * s, 0], function (u, v) { return Math.abs(v) > 0.9 ? C.coatD : C.white; }, 12); }
    else if (h === 'rope') { F.tube([7.2 * s, -7 * s, 14 * s], [7.4 * s, 7 * s, 14 * s], 1.2 * s, 1.2 * s, function (t) { return Math.floor(t * 12) & 1 ? C.straw : tonesDark(C.straw); }, 30); }
    else if (h === 'rag') F.ball([b[0] + 0.7 * s, b[1], b[2] - 0.5 * s], [1.7 * s, 1.5 * s, 0.9 * s], C.white, 30);
    else if (h === 'cane') F.tube([b[0], b[1], b[2] + 1.4 * s], [b[0] + 1.6 * s, b[1] + 0.3 * s, 0.6], 0.6 * s, 0.5 * s, C.woodD, 30);
    void T;
  }
  function lying(F, C, K, i, V, B) { B(7, 0, 2, 2.2, 4.4, 1.6, C.white, 1); B(-2.6, 0, 2.6, 8.4, 4.8 + i * 0.15, 3.2 + i * 0.25, function (n, q) { return q[0] > 3.4 * K.s ? C.white : ((Math.floor(q[0] / 3.4) + Math.floor(q[1] / 3.4)) & 1 ? [[104, 42, 54], [138, 62, 74], [170, 86, 96], [200, 130, 138]] : [[116, 50, 62], [150, 72, 84], [182, 98, 108], [208, 142, 150]]); }, 8); B(6.4, 0, 4, 2.8, 2.7, 2.8, function (n, q) { var f = q[0] / K.s - 6.4; return f > 0.6 || Math.abs(q[1]) > 2.1 * K.s ? C.hair : C.skin; }, 20); if (K.hair === 'long') { B(8.8, 1.6, 2, 2, 1.8, 1.2, C.hair, 19); B(9.6, 3.6, 1.8, 1.4, 1.7, 1, C.hair, 19); } F.dot(V(5.9, -1, 6.4), mul(C.skin[0], 0.7), 21, 1.5); F.dot(V(5.9, 1, 6.4), mul(C.skin[0], 0.7), 21, 1.5); }

  // ---------------------------------------------------------------- 其他的
  var BEAST = {
    // 四隻腳的
    deer: function (F, C, name, i) {
      var W = tones([238, 235, 226], 0.5), D = tones([206, 200, 188], 0.3), Hn = tones([176, 156, 116], 0.4), hoof = tones([86, 74, 70], 0.2), w = name === 'walk', k, sd, j, bob = name === 'bow' ? 3 : 0, g = w ? i : 0, nod = [0, 0.5, 0, -0.5][g];
      for (j = 0; j < 4; j++) { sd = j & 1 ? 1 : -1; var fr = j < 2, sw = w ? [3.4, 0, -3.4, 0][(g + (j === 0 || j === 3 ? 0 : 2)) & 3] : 0; F.tube([(fr ? 7 : -8), sd * 3.4, 12], [(fr ? 7 : -8.6) + sw, sd * 3.9, 2], 1.9, 1.2, D, 2 + j); F.ball([(fr ? 7.6 : -8) + sw, sd * 3.9, 1.3], [1.6, 1.3, 1.2], hoof, 6 + j); }
      F.ball([-6.6, 0, 15], [7, 5.3, 6], W, 10); F.ball([1, 0, 15.4], [8.4, 5, 5.6], function (n, q) { return hash(Math.round(q[0] * 0.5) + 30, Math.round(q[1] * 0.5) + 30, 7) > 0.86 ? C.white : W; }, 11); F.ball([7, 0, 16], [4.6, 4.5, 5.4], W, 12); F.ball([-14, Math.sin((i || 0) * 2) * 0.6, 16.4], [2.4, 1.5, 1.7], C.white, 13);
      F.tube([8.6, 0, 18], [13 + bob, 0, 24 - bob * 2.4 + nod], 3.4, 2.5, W, 14); var H = [15.4 + bob, 0, 26 - bob * 3 + nod]; F.ball(H, [3.3, 2.5, 2.6], W, 15); F.ball([H[0] + 3.4, 0, H[2] - 0.9], [2.4, 1.5, 1.5], D, 16); F.dot([H[0] + 5.6, 0, H[2] + 0.2], [70, 58, 60], 17, 2); for (sd = -1; sd <= 1; sd += 2) { F.dot([H[0] + 1.3, sd * 1.7, H[2] + 1.9], [150, 30, 40], 17, 2); F.ball([H[0] - 1.8, sd * 3.2, H[2] + 0.6], [1, 1.9, 0.9], D, 18); }
      for (sd = -1; sd <= 1; sd += 2) { var p = [H[0] - 1, sd * 1.3, H[2] + 2], q0 = [H[0] - 4.6, sd * 5.4, H[2] + 6], q1 = [H[0] - 3.4, sd * 10.6, H[2] + 9], q2 = [H[0] + 2.4, sd * 13.4, H[2] + 10]; F.tube(p, q0, 1.1, 1, Hn, 20); F.tube(q0, q1, 1, 0.85, Hn, 20); F.tube(q1, q2, 0.85, 0.4, Hn, 20); F.tube(q0, [q0[0] + 5.4, q0[1] + sd * 0.8, q0[2] + 3], 0.8, 0.35, Hn, 20); F.tube(q1, [q1[0] - 4.6, q1[1] + sd * 2.4, q1[2] + 2], 0.8, 0.35, Hn, 20); F.tube([q1[0] + 2, q1[1] + sd, q1[2]], [q1[0] + 6.4, q1[1] - sd * 1.6, q1[2] + 2], 0.7, 0.35, Hn, 20); F.slab([q1[0] - 1.6, q1[1] + sd * 0.4, q1[2] + 1], [1.6, 0, 0], [0, 0.9, 0], function () { return C.paper; }, 21); F.ball([q2[0] - 1.6, q2[1] - sd * 1.6, q2[2]], [1, 1, 1], C.gold, 21); }
      F.tube([6.4, -4.4, 20], [6.4, 4.4, 20], 1, 1, function (t) { return Math.floor(t * 9) & 1 ? C.red : C.white; }, 19); void k;
    },
    // 小的
    imp: function (F, C, name, i) {
      var S = tones([104, 100, 142], 0.3), D = tones([64, 60, 92], 0.2), w = name === 'walk', k = w ? [3, 0, -3, 0][i] : 0, lg = name === 'lunge', mu = name === 'munch', sd, j, up = lg ? (i ? 2 : 4) : 0;
      for (sd = -1; sd <= 1; sd += 2) { F.tube([-2.4, sd * 1.9, 5], [-2.6 + sd * k * 0.7, sd * 2.9, 1.4], 1.4, 1.1, D, 2); F.ball([-1.6 + sd * k * 0.7, sd * 3, 1.2], [1.6, 1.1, 1], D, 3); }
      F.ball([-1.6, 0, 7], [4.2, 3.9, 4.2], S, 6); for (j = 0; j < 4; j++) F.tube([-3 - j * 0.9, 0, 11 - j * 1.1], [-5.6 - j * 0.8, 0, 12.4 - j * 1.6], 0.9, 0.2, D, 7);
      for (sd = -1; sd <= 1; sd += 2) { var hx = lg ? [7.6 + i * 2.4, sd * (4.4 - i * 1.4), 8 - i * 4] : (mu ? [6.4, sd * 1.5, 7 + i] : [4.6 - sd * k, sd * 5.4, 2]); F.tube([0.4, sd * 3.2, 8.4], [(hx[0] + 0.4) / 2, sd * 6 - (mu ? sd * 1.4 : 0), 7], 1.2, 1, S, 8); F.tube([(hx[0] + 0.4) / 2, sd * 6 - (mu ? sd * 1.4 : 0), 7], hx, 1, 0.9, S, 8); for (j = -1; j <= 1; j++) F.tube(hx, [hx[0] + 2.6, hx[1] + j * 1.2, Math.max(0.6, hx[2] - 1)], 0.55, 0.2, [[150, 140, 120], [190, 180, 156], [222, 214, 190], [244, 238, 220]], 9); }
      var H = [3.6 + up * 0.5, 0, 11 - up * 0.4]; F.ball(H, [3.9, 3.7, 3.6], S, 12); F.ball([H[0] + 1.2, H[1], H[2] + 1.9], [2, 2.1, 1.5], [[170, 160, 120], [214, 206, 160], [244, 238, 200], [255, 252, 232]], 13); F.ball([H[0] + 1.7, H[1], H[2] + 2.9], [0.8, 0.95, 0.8], [[90, 14, 20], [150, 20, 28], [196, 34, 40], [226, 70, 70]], 14); F.dot([H[0] + 1.8, H[1], H[2] + 4], C.dark, 15, 1.6); if (mu || lg) F.line([H[0] + 3.4, -1.6, H[2]], [H[0] + 3.4, 1.6, H[2]], [240, 236, 220], 15, 2);
    },
    // 飄著的
    andon: function (F, C, name, i) {
      var f = i % 6, by = Math.sin(f / 6 * TAU) * 1.2, H = 9 + by, L = [[126, 62, 30], [190, 98, 44], [238, 158, 76], [255, 214, 140]], M = [[104, 44, 24], [160, 74, 36], [212, 124, 58], [246, 180, 104]], k, lg = name === 'lunge';
      F.ball([0, 0, H], [5, 5, 6], function (n, q) { var r = Math.floor(q[2] * 0.8); if (q[0] > 2.6 && q[2] < H + 2.4 && q[2] > H - 1.6 && Math.abs(q[1]) < 3.6) return C.dark; return r & 1 ? L : M; }, 6); F.ball([-0.2, 0, H + 5.6], [2.9, 2.9, 1.1], C.woodD, 8); F.ball([-0.2, 0, H - 5], [2.6, 2.6, 1], C.woodD, 5); F.dot([2, -2, H + 4.6], C.dark, 10, 2); F.dot([2, 2, H + 4.6], C.dark, 10, 2); F.dot([2.4, -2, H + 4.6], [255, 246, 200], 11, 2.4);
      for (k = 0; k < (lg ? 7 : 4); k++) F.ball([4 + k * 1.3, Math.sin(k * 1.1 + f) * (0.4 + k * 0.24), H + 1 - k * 0.2], [1.5, 1.4 - k * 0.1, 1.2], k < 2 ? [[196, 70, 20], [232, 120, 40], [255, 180, 84], [255, 236, 170]] : [[150, 30, 40], [192, 48, 56], [226, 84, 84], [244, 140, 130]], 12); for (k = 0; k < 3; k++) F.ball([-3.2 + k * 0.3, (k - 1) * 2.8 + Math.sin(f + k) * 0.6, H + 5 + ((f + k) % 3)], [0.9, 0.9, 1.3], [[200, 80, 24], [240, 140, 50], [255, 196, 96], [255, 240, 180]], 13);
    },
    // 大的
    brute: function (F, C, name, i) {
      var S = tones([124, 92, 110], 0.28), D = tones([80, 58, 74], 0.18), w = name === 'walk', k = w ? [3.6, 0, -3.6, 0][i] : 0, lg = name === 'lunge', sd, j;
      for (sd = -1; sd <= 1; sd += 2) { F.tube([-4, sd * 4.6, 8], [-4 + sd * k, sd * 5.6, 2], 3.4, 2.8, D, 2); F.ball([-2.4 + sd * k, sd * 5.8, 1.8], [3.6, 2.7, 1.8], D, 3); }
      F.ball([-2, 0, 14], [9, 11, 9], function (n, q) { var v = hash(Math.round(q[0] * 0.42) + 50, Math.round(q[1] * 0.42) + 50, 3); return Math.abs(Math.sin(q[0] * 0.5 + q[1] * 0.34) + Math.sin(q[1] * 0.6)) < 0.13 ? [[120, 24, 30], [176, 40, 40], [226, 84, 60], [255, 160, 110]] : (v > 0.84 ? D : S); }, 6); for (j = 0; j < 7; j++) F.tube([-6 + j * 0.2, (j - 3) * 2.6, 20 - Math.abs(j - 3)], [-10 - (j & 1) * 2, (j - 3) * 3.2, 23 - Math.abs(j - 3) * 1.3], 1.4, 0.3, D, 7);
      for (sd = -1; sd <= 1; sd += 2) { var h = lg ? (i ? [14, sd * 5, 4] : [4, sd * 10, 28]) : [8 - sd * k * 0.8, sd * 14, 3], el = lg ? (i ? [7, sd * 13, 12] : [-1, sd * 16, 20]) : [2, sd * 15.6, 11]; F.ball([0, sd * 9.4, 17], [5, 4.6, 5], S, 8); F.tube([0, sd * 10, 16], el, 3.6, 3.2, S, 9); F.tube(el, h, 3.2, 3.4, S, 9); F.ball(h, [4, 3.8, 3.2], D, 10); for (j = -1; j <= 1; j++) F.tube([h[0] + 2, h[1] + j * 2, h[2]], [h[0] + 5.4, h[1] + j * 2.4, Math.max(0.8, h[2] - 1)], 1, 0.4, [[150, 140, 120], [190, 180, 156], [222, 214, 190], [244, 238, 220]], 11); }
      F.ball([7, 0, 17], [4.4, 4.8, 4], S, 12); F.slab([10.4, 0, 18.4], [1.2, 0, 0.5], [0, 3.4, 0], function (u, v) { return Math.floor((v + 1) * 4.4) & 1 ? C.white : C.dark; }, 13); for (j = -1; j <= 1; j++) F.dot([8.4 - Math.abs(j) * 0.8, j * 2.4, 21], [255, 200, 90], 14, 2.4); F.dot([8.4, 0, 21.4], [255, 246, 200], 15, 2.6);
    }
  };

  // ---------------------------------------------------------------- 算一格
  function frame(look, col, dir) {
    var K = CAST[look.cast] || CAST.man, C = K.C || (K.C = colors(look, K)), f = FRAMES[col] || FRAMES[0], W = K.cell, F = new G.Frame(dir * Math.PI / 4, W), data = new Uint8ClampedArray(W * W * 4), x, y, i, k, j;
    if (K.beast) { var n = f[0]; BEAST[K.beast](F, C, K.beast === 'andon' && n !== 'lunge' ? 'float' : n, f[1]); } else person(F, C, K, f[0], f[1]);
    for (y = 0; y < W; y++) for (x = 0; x < W; x++) {
      i = y * W + x; var o = i * 4, on = F.d[i] > -1e8, nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < W - 1 ? i + W : -1];
      if (on) { var sk = 1; if (F.p[i] < 90) for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i] && F.p[j] < 90 && F.d[j] - F.d[i] > 2.2) sk = 0.62; } data[o] = F.c[i * 3] * sk; data[o + 1] = F.c[i * 3 + 1] * sk; data[o + 2] = F.c[i * 3 + 2] * sk; data[o + 3] = 255; }
      else for (k = 0; k < 4; k++) if (nb[k] >= 0 && F.d[nb[k]] > -1e8) { data[o] = C.outline[0]; data[o + 1] = C.outline[1]; data[o + 2] = C.outline[2]; data[o + 3] = 255; break; }
    }
    return { data: data, w: W };
  }
  var API = { ANIM: ANIM, FRAMES: FRAMES, COLS: COLS, CAST: CAST, has: function (c) { return CAST.hasOwnProperty(c); }, cellOf: function (c) { return (CAST[c] || CAST.man).cell; }, pick: pick, frame: frame, SHADOW: { miko: 9, elder: 7, girl: 6, woman: 7, man: 7, hunter: 8, deer: 15, imp: 6, andon: 4, brute: 14 } };
  if (!root) return API;
  // ================================================================ 以下只在瀏覽器：用到才畫的圖集（和 garrison.js 的 sheet 一樣的用法）
  var sheets = {}, ACROSS = 16;
  API.sheet = function (look) {
    if (sheets[look.cast]) return sheets[look.cast]; var W = API.cellOf(look.cast), sh = { cast: look.cast, cell: W, half: W >> 1, lift: 3, img: null, n: 0 }, cells = {}, g = null, rows = 0;
    function room(r) { if (r <= rows) return; var old = sh.img, c = document.createElement('canvas'); rows = Math.max(r, rows * 2, 2); c.width = ACROSS * W; c.height = rows * W; g = c.getContext('2d'); if (old) g.drawImage(old, 0, 0); sh.img = c; }
    sh.at = function (dir, col, white) { var k = (dir * COLS + col) * 2 + (white ? 1 : 0), o = cells[k], i; if (!o) { var data = frame(look, col, dir).data, n = sh.n++, im; room(Math.floor(n / ACROSS) + 1); if (white) for (i = 0; i < W * W; i++) if (data[i * 4 + 3]) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255; im = g.createImageData(W, W); im.data.set(data); o = cells[k] = { x: (n % ACROSS) * W, y: Math.floor(n / ACROSS) * W }; g.putImageData(im, o.x, o.y); } return o; };
    return (sheets[look.cast] = sh);
  };
  void mix; return API;
});
