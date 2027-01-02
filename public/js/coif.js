/*
 * PIXEL ARENA - 傷害控制的角色圖（V0.71，角色資料 look.head = 'coif' ＋ look.tall；角色「傷害控制」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   黑色修女袍：寬寬的喇叭袖、很寬的裙擺，摺子一道一道往外散開，走路時跟著腳擺；
 *   白色頭巾：白布帽緊緊包著頭，後面一片白的頭紗披過肩膀垂到背後（從正上方看整個人最亮的就是這一塊），前面一圈白的領巾，中間露出一小片平靜的臉、兩道垂著的眼；
 *   左袖一圈深藍的臂章。右側大腿外面一排飛刀（一小道一小道的鋼光），左側腰間一個方盒子的電擊器，一點藍光。
 *   武器是紅柄的消防斧：鮮紅的長柄、鋼斧頭（刃口一道亮邊）、背面一根尖鎬。拿飛刀的時候斧頭斜背在背上，紅柄看得見。
 * 做法和 public/js/lunar.js、imperial.js 一樣（用 skinwalker.js 的 kit）：立體的零件擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 沒有任何一個方向是左右翻轉來的，所以斧頭、飛刀一定在右手，電擊器一定在左手。每一格都是重新擺、重新畫的，不是把同一張圖平移或縮放。
 * 揮斧的殘影、電弧、飛出去的匕首、丟出去的醫療包都不在圖上（特效模組另外畫，位置看 info）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Coif.build(look) 回傳（格式和 PA.Lunar.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { tip 斧頭的中心（斧頭不在手上就是 null；倒下時是掉在地上的那一把）, hand 右手, off 左手, shock 電擊器（被身體擋住就是 null）, head 頭頂 },
 *     tag：和 data 同樣大小，1 斧刃的亮邊、2 紅色的斧柄、3 電擊器的藍光、4 匕首 }
 * 座標：f 往前、r 往右（她自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：coat 修女袍、lining 摺子的暗處、trim 摺子的亮處、skin 皮膚、hair 白頭巾、vest 領巾、vestTrim 鋼、boots 鞋、pack 紅斧柄、accent 醫療包的紅十字、glow 電擊器的光。
 * 另外 PA.Coif.down(look, dead) 回傳倒地的小圖 { w: 20, h: 14, data }。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Coif = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, sub = K.sub;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   拿斧頭：站著 4（斧頭低低地橫在身前，呼吸）　走路 6　劈砍 5（舉過右肩、揮出、砍中、帶到左邊、慢慢收回）
   *   拿匕首：站著 4（右手一把匕首、左手收在腰前，斧頭背在背上）　走路 6　投擲 3（手往後、出手＝匕首已經離手、餘勢）
   *   電擊 3（Q：左手把電擊器往前頂、貼上去、收回）　處決 8（E：四種砍法各 2 格 = 舉起、砍下——從右、從左、過頭、單手斜劈）
   *   醫療 4（V：從袍子底下拿出來、打開、雙手遞出去、放手＝醫療包已經離手）　被抓住 1　倒下 5（中招、跪下、往前折、側躺、頭紗攤開）
   */
  var POSE = { IDLE: 0, MOVE: 4, SLASH: 10, KIDLE: 15, KMOVE: 19, THROW: 25, SHOCK: 28, EXEC: 31, MEND: 39, HELD: 43, FALL: 44 }, POSES = 49;
  var EDGE = 50, SHAFT = 51, LIGHT = 52, KNIFE = 53, TAG = {};
  TAG[EDGE] = 1; TAG[SHAFT] = 2; TAG[LIGHT] = 3; TAG[KNIFE] = 4;
  var GRIP = 7.4, REACH = 10.6;      // 斧柄：右手到柄尾、右手到斧頭的距離

  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#2b2c38'), lin = hex(look.lining || '#15151d'), trim = hex(look.trim || '#8f97ad'), skin = hex(look.skin || '#ecd0bd'), hair = hex(look.hair || '#f2f1ec'),
      vest = hex(look.vest || '#ffffff'), steel = hex(look.vestTrim || '#b9c2d0'), boot = hex(look.boots || '#17171f'), red = hex(look.pack || '#c8312b'), acc = hex(look.accent || '#c8312b'), glow = hex(look.glow || '#6fd0ff');
    var C = {
      // 袍子：[暗, 中, 亮, 反光]——中間那一階就比地磚亮一點、偏藍灰，才不會糊成一團黑
      cloth: [mix(mul(coat, 0.7), lin, 0.4), mul(coat, 1.12), mix(mul(coat, 1.45), trim, 0.06), mix(mul(coat, 1.6), trim, 0.24)],
      sleeve: [mix(mul(coat, 0.8), lin, 0.3), mul(coat, 1.3), mix(mul(coat, 1.6), trim, 0.12), mix(mul(coat, 1.7), trim, 0.36)],
      // 白布：暗的地方偏藍灰
      white: [mix(mul(hair, 0.6), trim, 0.35), mix(mul(hair, 0.84), trim, 0.16), hair.slice(), W.slice()], bib: [mix(mul(vest, 0.6), trim, 0.4), mix(mul(vest, 0.8), trim, 0.2), mul(vest, 0.94), vest.slice()],
      skin: [mul(skin, 0.66), mul(skin, 0.84), skin.slice(), mix(skin, W, 0.3)], boot: [mul(boot, 0.6), mul(boot, 1.1), mul(boot, 1.9), mix(mul(boot, 2), trim, 0.3)],
      steel: [mul(steel, 0.42), mul(steel, 0.62), mul(steel, 0.86), steel.slice()], dark: [lin.slice(), mul(lin, 1.5), mul(lin, 2.1), mul(lin, 2.8)], box: [mul(steel, 0.24), mul(steel, 0.36), mul(steel, 0.5), mul(steel, 0.68)]
    };
    C.fold = fixed(mix(mul(coat, 1.5), trim, 0.4)); C.foldD = fixed(mix(mul(coat, 0.5), lin, 0.6)); C.hem = fixed(mix(coat, trim, 0.5)); C.cuff = fixed(mix(trim, W, 0.2));
    C.crease = fixed(mix(mul(hair, 0.72), trim, 0.35)); C.creaseL = fixed(W.slice()); C.vhem = fixed(mix(mul(hair, 0.62), trim, 0.5)); C.roll = fixed(mix(hair, W, 0.6));
    C.redD = fixed(mul(red, 0.66)); C.red = fixed(mul(red, 1.06)); C.redL = fixed(mix(mul(red, 1.2), W, 0.22)); C.butt = fixed(mul(lin, 1.1));
    C.edge = fixed(mix(steel, W, 0.75)); C.blade = fixed(mul(steel, 0.74)); C.bladeD = fixed(mul(steel, 0.5)); C.cheek = fixed(mul(steel, 0.9)); C.glint = fixed(mix(steel, W, 0.5));
    C.eye = fixed(mul(mix(skin, lin, 0.72), 0.9)); C.lid = fixed(mul(skin, 0.74)); C.band = fixed(mix(mul(glow, 0.42), coat, 0.2)); C.bandL = fixed(mix(glow, W, 0.5)); C.strap = fixed(mix(lin, [88, 62, 44], 0.45));
    C.light = fixed(glow.slice()); C.lightL = fixed(mix(glow, W, 0.6)); C.med = fixed(mix(vest, [225, 230, 236], 0.4)); C.medD = fixed(mul(vest, 0.7)); C.cross = fixed(acc.slice()); C.gauze = fixed(mix(vest, skin, 0.3));
    C.outline = [8, 8, 13];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  /*
   * 裙子：從腰往下、往外散開的一圈布，摺子一道一道；下襬一圈比較亮的邊。
   * o = { c: [f, r, u] 腰, F／R 下襬往前後、往左右多寬, sf／sr 下襬往哪邊飄, ph 摺子轉到哪裡, bump: [[角度, 多少], …] 腳把布頂出去的地方, u1 下襬多高 }
   */
  function skirt(E, C, o) {
    var n = 150, m = 26, i, j, k;
    for (i = 0; i < n; i++) {
      var an = i / n * TAU, wave = Math.sin(an * 9 + o.ph) * 0.62 + Math.sin(an * 5 - o.ph * 1.3) * 0.38, ca = Math.cos(an), sa = Math.sin(an), ext = 1 + wave * 0.055;
      for (k = 0; k < o.bump.length; k++) { var da = Math.abs(((an - o.bump[k][0] + Math.PI * 5) % TAU) - Math.PI); if (da < 0.62) ext += o.bump[k][1] * Math.pow(Math.cos(da / 0.62 * Math.PI / 2), 1.5); }
      for (j = 0; j <= m; j++) {
        var v = j / m, q = 0.32 + 0.68 * v, P = [o.c[0] + ca * o.F * ext * q + o.sf * v * v, o.c[1] + sa * o.R * ext * q + o.sr * v * v, o.c[2] + (o.u1 - o.c[2]) * v];
        var pal = C.cloth, nr = [ca * 0.62 - sa * wave * 0.5, sa * 0.62 + ca * wave * 0.5, 0.62];
        if (v > 0.93) pal = C.hem; else if (wave > 0.62 && v > 0.3) pal = C.fold; else if (wave < -0.6 && v > 0.25) pal = C.foldD;
        E.put(P, pal, nr, 2, 0);
      }
    }
  }
  function shoe(E, C, a, s) { E.tube([a[0] - 1.6, a[1], a[2] + 1], [a[0] + 2.2, a[1] + s * 0.3, a[2] + 0.9], 1.5, 1.3, C.boot, 1); }
  // 手臂：越往手腕越寬的袖子，袖口翻出一道亮邊，裡面露出一小截白的內袖，然後是手
  function arm(E, C, sh, el, ha, pid, band) {
    var d = norm(sub(ha, el)), g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])), L = Math.sqrt(Math.pow(ha[0] - el[0], 2) + Math.pow(ha[1] - el[1], 2) + Math.pow(ha[2] - el[2], 2)), w = along(ha, d, -Math.min(2.2, L * 0.4)), t;
    E.tube(sh, el, 2.7, 2.5, C.sleeve, pid); E.tube(el, w, 2.5, 2.7, C.sleeve, pid + 1);
    for (t = -2.4; t <= 2.41; t += 0.3) E.dot([w[0] + g[0] * t + d[0] * 0.5, w[1] + g[1] * t + d[1] * 0.5, w[2] + 2.5 - t * t * 0.3], C.cuff, pid + 1, 0.4);
    E.ball(ha, [1.75, 1.75, 1.5], C.skin, pid + 2);
    if (band) { var b = v3(sh, el, 0.62), bd = norm(sub(el, sh)), bg = norm(Math.abs(bd[2]) > 0.95 ? [0, 1, 0] : cross(bd, [0, 0, 1])), s; for (s = -0.8; s <= 0.81; s += 0.35) for (t = -2.5; t <= 2.51; t += 0.3) E.dot([b[0] + bg[0] * t + bd[0] * s, b[1] + bg[1] * t + bd[1] * s, b[2] + 2.9 - t * t * 0.3], C.band, pid, 0.4); E.dot([b[0], b[1], b[2] + 3], C.bandL, pid, 0.8); }
  }
  /*
   * 消防斧。p = 右手握的地方、d = 斧頭往哪裡伸、side：1 = 刃口朝「沿著 d 看的左邊」（從右往左砍），-1 = 右邊。回傳斧頭的中心
   * 斧頭是一片：從斧眼往刃口越來越寬、刃口是弧的（一道亮邊），另一面一根往外尖的鎬
   */
  function axe(E, C, p, d, side, grip) {
    d = norm(d); var GR = grip ? grip[0] : GRIP, RE = grip ? grip[1] : REACH;
    var g = norm(Math.abs(d[2]) > 0.97 ? [0, 1, 0] : cross(d, [0, 0, 1])), B = along(p, d, -GR), H = along(p, d, RE), s, t, q; g = [g[0] * side, g[1] * side, g[2] * side];
    for (s = 0; s <= GR + RE + 1.2; s += 0.3) for (t = -1; t <= 1.01; t += 0.25) { var P = along(along(B, d, s), g, t * 0.95); P[2] += 0.9 - Math.abs(t) * 0.5; E.put(P, s < 1.3 ? C.butt : (t < -0.4 ? C.redL : (t > 0.55 ? C.redD : C.red)), [0, 0, 1], s < 1.3 ? 24 : SHAFT, 0.2); }
    for (q = 0; q <= 5.01; q += 0.25) {
      var k = q / 5, hw = 1.5 + 1.75 * Math.pow(k, 1.6);
      for (t = -hw; t <= hw + 0.01; t += 0.25) { var bow = (1 - Math.pow(t / 3.25, 2)) * 0.9 * k, Q = along(along(H, g, q * 0.86 + 0.4 + bow), d, t); E.put([Q[0], Q[1], Q[2] + 0.9 - k * 0.3], q > 4.1 ? C.edge : (q < 1.4 ? C.bladeD : (t < 0 ? C.cheek : C.blade)), [0, 0, 1], q > 4.1 ? EDGE : 26, 0.6); }
    }
    for (q = 0.6; q <= 4.4; q += 0.25) { var h2 = 1.25 * (1 - (q - 0.6) / 4.2); for (t = -h2; t <= h2 + 0.01; t += 0.25) { var R = along(along(H, g, -q), d, t); E.put([R[0], R[1], R[2] + 0.8], q > 3 ? C.glint : (t < 0 ? C.cheek : C.blade), [0, 0, 1], 26, 0.5); } }
    E.ball([H[0], H[1], H[2] + 0.3], [1.3, 1.3, 1.3], C.steel, 26);
    return H;
  }
  // 匕首：h = 握的地方、d = 刀尖朝哪裡
  function knife(E, C, h, d, L) {
    d = norm(d); var g = norm(Math.abs(d[2]) > 0.97 ? [0, 1, 0] : cross(d, [0, 0, 1])), s, t;
    E.line(along(h, d, -2.2), along(h, d, 1.4), C.strap, 27, 2); E.line(along(along(h, d, 1.7), g, -1.3), along(along(h, d, 1.7), g, 1.3), C.bladeD, 27, 2.1);
    for (s = 2; s <= L; s += 0.25) { var hw = 0.95 * Math.min(1, (L - s) / 3.2 + 0.1); for (t = -hw; t <= hw + 0.01; t += 0.2) E.put([h[0] + d[0] * s + g[0] * t, h[1] + d[1] * s + g[1] * t, h[2] + d[2] * s + 1], t < 0 ? C.edge : C.cheek, [0, 0, 1], KNIFE, 1.2); }
  }
  // 電擊器：方方的小盒子，兩根短短的電極，一點藍光。c 中心、d 電極朝哪裡、on = 正在放電（電極也亮）
  function shocker(E, C, c, d, on, info) {
    d = norm(d); var g = norm(cross(d, [0, 0, 1])), a, b, i;
    for (a = -2; a <= 2.01; a += 0.25) for (b = -1.5; b <= 1.51; b += 0.25) { var e = Math.max(Math.abs(a) / 2, Math.abs(b) / 1.5), P = along(along(c, d, a), g, b); E.put([P[0], P[1], P[2] + 1.2], C.box, [d[0] * a * 0.3 + g[0] * b * 0.3, d[1] * a * 0.3 + g[1] * b * 0.3, e > 0.75 ? 0.3 : 1], 28, 1); }
    for (i = -1; i <= 1; i += 2) E.line(along(along(c, d, 2), g, i), along(along(c, d, 3.8), g, i), on ? C.lightL : C.glint, on ? LIGHT : 28, 2);
    E.line(along(along([c[0], c[1], c[2] + 1.4], d, -0.3), g, -0.4), along(along([c[0], c[1], c[2] + 1.4], d, 0.4), g, 0.4), C.light, LIGHT, 2); E.dot([c[0], c[1], c[2] + 1.6], on ? C.lightL : C.light, LIGHT, 2.1);
    info.shock = [c[0], c[1], c[2] + 3];
  }
  // 醫療包：白色的小方包，蓋子上一個紅十字。open = 打開了（蓋子往前掀、裡面是紗布）
  function medkit(E, C, c, open) {
    var a, b;
    for (a = -2.4; a <= 2.41; a += 0.25) for (b = -3.1; b <= 3.11; b += 0.25) {
      var rim = Math.abs(a) > 1.9 || Math.abs(b) > 2.6, mark = !open && ((Math.abs(a) < 0.62 && Math.abs(b) < 1.7) || (Math.abs(b) < 0.62 && Math.abs(a) < 1.7));
      E.put([c[0] + a, c[1] + b, c[2] + 1.6], mark ? C.cross : (rim ? C.medD : (open ? (b < -0.4 ? C.gauze : (b > 0.9 ? C.cross : C.foldD)) : C.med)), [0, 0, 1], 29, 1);
      if (open) E.put([c[0] + 3.9 + a * 0.62, c[1] + b, c[2] + 2.4], (Math.abs(a) < 0.9 && Math.abs(b) < 1.5) || (Math.abs(b) < 0.62 && Math.abs(a) < 1.9) ? C.cross : C.med, [0, 0, 1], 30, 1);
    }
  }
  /*
   * 頭：白布帽（前緣捲起來的一道亮邊）、前面露出一小片臉（兩道垂著的眼）、後面一片白的頭紗披過肩膀。
   * ve = { len 垂多長, w 下襬多寬, sway 往哪邊飄, ph 摺子, u 下襬比頭低多少 }；flat = 躺著（頭紗攤在地上）
   */
  function head(E, C, H, turn, ve, info, flat) {
    var ct = Math.cos(turn), st = Math.sin(turn), i, j;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    for (i = -40; i <= 40; i++) for (j = 0; j <= 34; j++) {
      var a = i / 40, v = j / 34, hw = 4.1 + (ve.w - 4.1) * Math.pow(v, 0.8), ed = 1 - 0.32 * a * a, wv = Math.sin(a * 7.5 + ve.ph), P = at(0.4 - (ve.len + 0.4) * v * ed + wv * 0.25 * v, a * hw + ve.sway * v * v, 1.2 - ve.u * Math.pow(v, 0.7) - a * a * (flat ? 1 : 2.2)), pal = C.white;
      if (v > 0.93 || Math.abs(a) > 0.95) pal = C.vhem; else if (v > 0.3 && wv < -0.72) pal = C.crease;
      E.put(P, pal, [-0.25 * ct - wv * 0.35 * -st, -0.25 * st - wv * 0.35 * ct, 0.9], 33, 0.3);
    }
    E.ball(at(2.9, 0, -1.3), [3.5, 3.2, 2.8], C.skin, 34);
    for (i = -1; i <= 1; i += 2) { E.line(at(4.9, i * 0.95, 0), at(4.5, i * 2.1, 0), C.eye, 38, 2.4); }      // 垂著的眼
    E.ball(at(-0.9, 0, 0), [3.9, 4.1, 3.3], C.white, 35);
    for (i = -18; i <= 18; i++) { var ph = i / 18 * 1.62; E.dot(at(-0.9 + 3.9 * Math.cos(ph), 4.1 * Math.sin(ph), 1.2), C.roll, 36, 1.8); }      // 帽子的前緣
    info.head = at(-0.4, 0, 3.4);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i) {
    var P = {
      lean: 0, twist: 0, low: 0, br: 0, turn: 0, head: [0.4, 0, 6.6], feet: null,
      L: null, R: null, Le: null, Re: null,                         // 手（沒給就照斧柄算）、手肘（沒給就照手算）
      p: [10.2, 3.4, 11.6], d: [0.1, -0.99, 0.04], side: -1, lh: 7, grip: null,    // 斧頭：右手的位置、斧頭的方向、刃口朝哪邊、左手握在離右手多遠的柄上（null = 沒握）；grip [到柄尾, 到斧頭]：手握得比較靠後或靠前
      arms: 'axe',                                                  // axe 斧頭在手上、back 背在背上、floor 掉在地上（p、d 是地上的位置）
      knife: null, shock: 0, med: null,                             // knife 手上匕首的方向、shock 1 拿在左手 2 放電中、med { c, open }
      skirt: { F: 11.6, R: 11.4, sf: -0.9, sr: 0, ph: 0, bump: [], u1: 1 }, veil: { len: 9.4, w: 6.6, sway: 0, ph: 0, u: 4.2 }
    }, w, a, sn, cs;
    function set(o) { for (var f in o) P[f] = o[f]; }
    function sk(o) { for (var f in o) P.skirt[f] = o[f]; }
    function ve(o) { for (var f in o) P.veil[f] = o[f]; }
    function walk(w) {                                             // 走路：腳把裙子頂出去、裙襬往反方向甩、頭紗跟著晃
      a = (w + 0.25) / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ feet: [[1.6 + sn * 9.8, 2.8, Math.max(0, cs) * 1.4], [1.6 - sn * 9.8, -2.8, Math.max(0, -cs) * 1.4]], lean: 0.9, twist: sn * 0.18, turn: -sn * 0.07, low: Math.abs(sn) * 0.5 });
      sk({ ph: a, sf: -1.2, sr: cs * 2.3, bump: [[sn > 0 ? 0.3 : -0.3, Math.abs(sn) * 0.17], [sn > 0 ? Math.PI + 0.35 : Math.PI - 0.35, Math.abs(sn) * 0.12]] }); ve({ sway: -cs * 2, ph: a, len: 9.8 + Math.abs(cs) * 0.7 });
    }
    if (i < POSE.MOVE) {                                    // 站著：斧頭低低地橫在身前，肩膀一起一伏、裙襬和頭紗微動
      w = i; a = w / 4 * TAU; sn = Math.sin(a); cs = Math.cos(a); set({ br: sn * 0.4, turn: [0, 0.06, 0.02, -0.07][w] });
      P.p = [10.2 + sn * 0.4, 3.4 + cs * 0.3, 11.6 + sn * 0.3]; P.d = [0.1 + sn * 0.05 - (w === 2 ? 0.06 : 0), -0.99, 0.04]; sk({ ph: sn * 0.45 + (w === 2 ? 0.3 : 0), sr: sn * 0.5 }); ve({ ph: a * 0.5, sway: sn * 0.5, len: 9.4 + cs * 0.3 });
    } else if (i < POSE.SLASH) {                            // 走路：雙手橫握斧頭，跟著步子擺
      w = i - POSE.MOVE; walk(w); P.p = [10 - sn * 0.7, 3.5 - cs * 0.5, 12]; P.d = [0.13 + sn * 0.15, -0.98, 0.04 + cs * 0.05];
    } else if (i < POSE.KIDLE) {                            // 劈砍：舉過右肩 → 揮出 → 砍中 → 帶到左邊 → 慢慢收回。左手握在柄尾
      w = i - POSE.SLASH; set({ twist: [0.62, 0.34, -0.12, -0.6, -0.26][w], lean: [-1.2, 0.6, 2.8, 2.4, 1][w], low: [0, 0.4, 1.6, 2, 0.8][w], turn: [-0.3, -0.12, 0, 0.16, 0.08][w], side: w < 4 ? 1 : -1, lh: -4, grip: w ? null : [5, REACH] });
      P.p = [[1.4, 8.2, 20], [5.6, 5.4, 18], [7, 3, 14], [6.8, -2.8, 12.6], [7.2, 2.6, 11.6]][w]; P.d = [[-0.82, 0.42, 0.38], [0.2, 0.95, 0.22], [0.98, -0.1, -0.14], [0.3, -0.95, -0.06], [0.68, -0.72, -0.06]][w];
      P.feet = [[[-2.6, 3, 0], [6.4, -2.8, 0]], [[-1.4, 3, 0.8], [7, -2.8, 0]], [[8.8, 3, 0], [-3.4, -2.8, 0]], [[8.4, 3, 0], [-4, -2.8, 0]], [[5.6, 2.8, 0], [0, -2.8, 0]]][w];
      sk({ ph: w * 0.9, sr: [-1.4, -1, 0.8, 2.6, 1.2][w], sf: [0, -0.8, -1.6, -1, -0.6][w], bump: [[[-0.3, 0.06]], [[-0.3, 0.08]], [[0.28, 0.15]], [[0.28, 0.13]], [[0.3, 0.04]]][w] }); ve({ sway: [-1.8, -1, 1.2, 3.4, 1.8][w], len: [8.6, 9.6, 11, 10.2, 9.6][w], ph: w * 1.2 });
    } else if (i < POSE.KMOVE) {                            // 拿匕首站著：右手垂著一把刀、左手收在腰前；斧頭背在背上
      w = i - POSE.KIDLE; a = w / 4 * TAU; sn = Math.sin(a); cs = Math.cos(a); set({ arms: 'back', br: sn * 0.4, turn: [0, -0.06, -0.02, 0.07][w] });
      P.R = [5.8 + sn * 0.35, 7.6 + sn * 0.4, 10.4 + sn * 0.3]; P.L = [7 + sn * 0.2, -1.6, 10]; P.knife = [0.93, -0.12 + sn * 0.1 - (w === 2 ? 0.16 : 0), -0.05]; sk({ ph: 0.8 + sn * 0.45 + (w === 2 ? 0.3 : 0), sr: -sn * 0.5 }); ve({ ph: 1 + a * 0.5, sway: -sn * 0.5, len: 9.4 + cs * 0.3 });
    } else if (i < POSE.THROW) {                            // 拿匕首走路：兩隻手前後擺
      w = i - POSE.KMOVE; walk(w); P.arms = 'back'; P.R = [4.6 - sn * 3.4, 8.4, 11]; P.L = [4.6 + sn * 3.8, -7 + Math.max(0, sn) * 1.6, 11]; P.knife = [0.95, -0.1 - sn * 0.2, 0];
    } else if (i < POSE.SHOCK) {                            // 投擲：手拉到右後、左手指著前面 → 出手（刀已經離手）→ 手帶到左下
      w = i - POSE.THROW; set({ arms: 'back', twist: [0.7, -0.4, -0.66][w], lean: [-1, 2.6, 1.8][w], turn: [-0.5, 0.2, 0.34][w], low: [0.4, 0.8, 1.4][w] });
      P.R = [[-5.4, 10.4, 20], [14, 3.4, 16], [9.6, -5, 11]][w]; P.L = [[11.4, -5.6, 14], [0.8, -9, 12], [-1.6, -9.4, 11]][w]; P.knife = w ? null : [-0.5, 0.5, 0.62]; P.feet = [[[-4, 3, 0], [6.4, -2.8, 0]], [[-5.4, 3, 0.4], [7.6, -2.8, 0]], [[-2.6, 3, 1], [7, -2.8, 0]]][w];
      sk({ ph: 1 + w, sr: [-1.6, 1.4, 2.4][w], sf: [0.4, -1.8, -1][w], bump: [[-0.3, [0.07, 0.14, 0.11][w]]] }); ve({ sway: [-1.6, 1.4, 2.8][w], len: [8.8, 10.8, 10][w], ph: w * 1.5 });
    } else if (i < POSE.EXEC) {                             // 電擊：左手把電擊器往前頂 → 貼上去（電極亮起來）→ 收回。右手把斧頭拖在右後
      w = i - POSE.SHOCK; set({ shock: w === 1 ? 2 : 1, twist: [0.5, 0.8, 0.2][w], lean: [2.4, 4, 0.6][w], low: [1.4, 1.8, 0.4][w], turn: [-0.3, -0.5, -0.1][w], lh: null, grip: [w === 1 ? 2 : 3, 10.6], side: [1, 1, -1][w] });
      P.L = [[11.6, -5, 13], [13.6, -2.6, 13], [8.4, -6, 11.6]][w]; P.p = [[-2.4, 9.4, 11], [-5, 8.6, 11.6], [1.4, 9.6, 10.4]][w]; P.d = [[-0.86, 0.34, -0.2], [-0.95, 0.02, -0.1], [-0.35, 0.9, -0.1]][w]; P.feet = [[[-4, 3, 0.6], [8, -2.8, 0]], [[-6.4, 3, 0.8], [9.6, -2.8, 0]], [[-1, 3, 0], [5.4, -2.8, 0]]][w];
      sk({ ph: w * 1.1, sr: [-1, -0.6, 0.8][w], sf: [-2.2, -2.8, 0.2][w], bump: [[-0.26, [0.13, 0.17, 0.05][w]]] }); ve({ sway: [-0.8, -1.4, 0.8][w], len: [11.4, 12, 9.2][w], ph: w * 1.7 });
    } else if (i < POSE.MEND) {                             // 處決：四種砍法，每種兩格（舉起、砍下）
      w = i - POSE.EXEC;
      set({
        twist: [0.72, -0.5, -0.66, 0.5, 0.06, -0.04, 0.9, -0.95][w], lean: [-0.8, 3, 0, 3, -2.4, 4.4, -0.6, 3.4][w], low: [0, 1.6, 0.2, 1.6, -0.6, 3.6, 0.6, 3][w], turn: [-0.3, 0.1, 0.3, -0.1, 0, 0, -0.5, 0.3][w],
        side: [1, 1, -1, -1, 1, 1, 1, 1][w], lh: [-4, -4, -4, -4, -3.2, -4, null, null][w],
        p: [[0.4, 7.4, 19.6], [8, -0.4, 13], [0.4, -5.4, 20.4], [6.8, 2.5, 13], [9.4, 1.4, 26], [6.2, 0.6, 11], [-5.4, 9.6, 21], [7, -5, 11]][w],
        d: [[-0.5, 0.8, 0.32], [0.84, -0.54, -0.1], [-0.52, -0.78, 0.34], [0.8, 0.6, -0.1], [-0.98, 0.08, 0.16], [0.99, 0.02, -0.16], [-0.72, -0.62, 0.32], [0.05, -0.99, -0.04]][w],
        feet: [[[-3, 3, 0], [6.4, -2.8, 0]], [[8.6, 3, 0], [-3.6, -2.8, 0]], [[6.4, 3, 0], [-3, -2.8, 0]], [[-3.6, 3, 0], [8.6, -2.8, 0]], [[2.4, 3.6, 0], [4, -3.6, 0]], [[-5, 3.6, 0], [8.8, -3, 0]], [[-5, 3, 0], [7, -2.8, 0]], [[9, 3, 0], [-5.4, -2.8, 0.6]]][w]
      });
      if (!w) P.grip = [5, REACH]; if (w === 2) P.Re = [5.6, 2.2, 17]; if (w === 4) { P.grip = [4.4, 14]; P.Re = [7, 8, 21]; P.Le = [8.4, -7, 21]; } if (w > 5) P.grip = [3, 11.6]; if (w === 6) P.L = [12, -4.6, 15]; if (w === 7) P.L = [-7.4, -8.6, 15];
      sk({ ph: w * 1.3, sr: [-2, 2.4, 2, -2.4, 0, 0.6, -2.4, 3.2][w], sf: [0, -1.6, 0, -1.6, 1.4, -3, -0.4, -1.2][w], bump: [[[-0.3, 0.06]], [[0.28, 0.14]], [[0.3, 0.06]], [[-0.28, 0.14]], [], [[-0.3, 0.13]], [[-0.3, 0.08]], [[0.28, 0.15]]][w] });
      ve({ sway: [-2.4, 2.8, 2.4, -2.8, 0.4, -0.5, -3, 3.8][w], len: [9, 11, 9, 11, 8.2, 12.4, 9.4, 10.6][w], w: [6.6, 7, 6.6, 7, 6.4, 7.6, 6.8, 7][w], ph: w * 2.1 });
    } else if (i < POSE.HELD) {                             // 醫療：從袍子底下拿出白色的醫療包 → 打開 → 雙手遞出去 → 放手（醫療包已經離手）。斧頭背在背上
      w = i - POSE.MEND; set({ arms: 'back', twist: [-0.28, 0.06, 0, 0][w], lean: [0, 0.6, 2, 1.4][w], low: [0.6, 1, 1.2, 0.6][w], turn: [-0.16, 0.05, 0, -0.04][w], head: [[0.8, -0.2, 6.4], [1.2, 0, 6.2], [0.4, 0, 6.6], [0.4, 0, 6.6]][w] });
      P.R = [[6.8, 0.6, 10.4], [9.6, 4.4, 14], [12.6, 4, 13.6], [12.6, 7.4, 13]][w]; P.L = [[4.4, -7.4, 11.4], [9, -3.9, 12], [12.6, -4, 13.6], [12.6, -7.4, 13]][w]; P.med = [{ c: [9, -2.2, 9.6], half: true }, { c: [10.8, 0.1, 12.2], open: true }, { c: [15.4, 0, 13.4] }, null][w];
      P.feet = [[[1, 2.8, 0], [4, -2.8, 0]], [[1, 2.8, 0], [5, -2.8, 0]], [[-2, 2.8, 0], [6.8, -2.8, 0]], [[0, 2.8, 0], [5.6, -2.8, 0]]][w]; sk({ ph: 0.5 + w * 0.8, sr: [0.9, -0.4, 0.3, -0.5][w], sf: [-0.2, -0.6, -1.8, -0.6][w], bump: w === 2 ? [[-0.3, 0.08]] : [] }); ve({ sway: [1, 0.2, -0.4, 0.5][w], len: [9.2, 9, 10.6, 9.8][w], ph: w * 1.4 });
    } else if (i < POSE.FALL) {                             // 被抓住：縮成一團，兩隻手被壓在胸前，頭低著
      set({ arms: 'back', low: 2.6, lean: 1.2, twist: -0.22, turn: 0.42, head: [1.9, 0.6, 5.2], R: [6.4, 1.8, 13], L: [6, -2.6, 12], Re: [4.2, 8, 11], Le: [4, -8, 10.6], feet: [[-1, 2, 0], [2, -2, 0]] }); sk({ F: 10.4, R: 10.4, ph: 2.2, sr: 1.4, sf: -0.4 }); ve({ len: 8.2, w: 6.2, sway: 2, ph: 2, u: 4.6 });
    } else {                                                // 倒下：中招往後仰、斧頭脫手 → 跪下去 → 往前折（後兩格側躺，見 drawLie）
      w = i - POSE.FALL;
      if (w === 0) { set({ twist: 0.36, lean: -2.6, turn: -0.4, lh: null, grip: [3, 11], side: 1, p: [4, 8.4, 15], d: [0.7, 0.66, 0.26], L: [6.4, -9.4, 16], feet: [[6.6, 3, 0], [3, -3, 0.6]] }); sk({ ph: 1.4, sf: 2.2, sr: -0.8, bump: [[0.2, 0.06]] }); ve({ sway: -2.2, len: 7.8, ph: 2, w: 7 }); }
      else if (w === 1) { set({ low: 5.6, lean: 0.8, turn: 0.3, twist: 0.12, head: [1.4, 0.3, 5.8], arms: 'floor', p: [4.2, 14, 0.8], d: [0.9, -0.3, 0], side: 1, R: [6.6, 7.4, 9], L: [6.4, -3, 12] }); sk({ F: 12.2, R: 12.4, ph: 2.4, sf: -1.4 }); ve({ sway: 1, len: 9.6, ph: 3 }); }
      else { set({ low: 7.4, lean: 4.8, turn: 0.62, twist: 0.3, head: [2.6, 1, 3.4], arms: 'floor', p: [3.2, 14.2, 0.8], d: [0.94, -0.24, 0], side: 1, R: [10.4, 5, 8.6], L: [10.6, -5.6, 8.8] }); sk({ F: 12, R: 12.2, ph: 3.3, sf: -3.2, sr: -0.6 }); ve({ sway: -3, len: 10.8, w: 7.6, ph: 4, u: 3.4 }); }
    }
    return P;
  }

  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.6 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, t;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.4, v[1], Math.max(1.6, v[2] - low)]; }
    var S = P.skirt, hip = [P.lean * 0.3 - 0.4, 0, Math.max(5, 9.6 - low * 0.5)], tw = P.twist * 0.5, hc = Math.cos(tw), hs = Math.sin(tw); S.c = hip;
    function side(f, r, u) { return [hip[0] + f * hc - r * hs + S.sf * 0.5, hip[1] + f * hs + r * hc + S.sr * 0.5, hip[2] + u]; }
    if (P.feet) { shoe(E, C, P.feet[0], 1); shoe(E, C, P.feet[1], -1); }
    skirt(E, C, S);
    // 右側大腿外面：一條皮帶、一排飛刀（刀柄朝上，露出來的是一小道一小道的鋼）
    E.line(side(-6.2, 7.6, -1), side(2.4, 9.4, -1), C.strap, 4, 1.4); E.line(side(-6.2, 8.4, -1.2), side(2.4, 10.2, -1.2), C.strap, 4, 1.4);
    for (i = 0; i < 4; i++) { var kf = -5.6 + i * 2.2, kr = 7.5 + i * 0.5; E.line(side(kf, kr + 0.4, -1), side(kf - 0.2, kr + 2.5, -1.8), C.blade, KNIFE, 2.4); E.dot(side(kf - 0.2, kr + 2.5, -1.8), C.glint, KNIFE, 2.7); }
    // 左側腰間：電擊器（拿在手上的時候只剩一個掛勾）
    if (!P.shock) shocker(E, C, P.arms === 'back' ? side(-0.6, -10, 1) : side(-3.2, -9.6, 0.4), [hc, hs, 0], false, info); else E.line(side(-4.4, -9, 0), side(-1.6, -9.6, 0), C.strap, 4, 1.4);
    // 上半身：圓圓的肩、胸前一圈白的領巾
    E.tube(hip, up(0, 0, -1.4), 4.6, 4.4, C.cloth, 6);
    var pw = 4.4 + P.br * 0.4; E.ball(up(-0.5, 0, -0.4), [4.6, 7 + P.br * 0.3, 3], C.cloth, 7); for (i = -1; i <= 1; i += 2) E.ball(up(0, i * (pw + 1.2), -0.6), [3.6, 3.2, 2.8], C.sleeve, 8);
    E.ball(up(2.9, 0, -0.4), [4.9, 4.5, 2.9], C.bib, 9);
    for (i = -14; i <= 14; i++) { t = i / 14 * 1.25; E.dot(up(2.9 + 4.5 * Math.cos(t), 4.1 * Math.sin(t), 0.6), C.vhem, 9, 0.6); }
    // 斧頭與兩隻手
    var rh, lh, H;
    if (P.arms === 'axe') {
      var p = lift(P.p), d = norm(P.d); H = axe(E, C, p, d, P.side, P.grip); info.tip = [H[0], H[1], H[2] + 2]; rh = [p[0], p[1], p[2] - 0.2]; lh = P.lh === null ? lift(P.L) : along(rh, d, P.lh);
      rh = [rh[0], rh[1], rh[2] + 0.9]; if (P.lh !== null) lh = [lh[0], lh[1], lh[2] + 0.9];
    } else {
      rh = lift(P.R); lh = lift(P.L);
      if (P.arms === 'floor') { H = axe(E, C, P.p, P.d, P.side); info.tip = [H[0], H[1], H[2] + 2]; }
    }
    var rs = up(0.4, 5.4, -0.9), ls = up(0.4, -5.4, -0.9);
    function elbow(s, h, sd) { var m = v3(s, h, 0.5); return [m[0] - 0.9, m[1] + sd * 2.2, m[2] - 0.8]; }
    arm(E, C, rs, P.Re ? lift(P.Re) : elbow(rs, rh, 1), rh, 12, false); arm(E, C, ls, P.Le ? lift(P.Le) : elbow(ls, lh, -1), lh, 16, true);
    info.hand = along(rh, [0, 0, 1], 1.6); info.off = along(lh, [0, 0, 1], 1.6);
    if (P.knife) knife(E, C, rh, P.knife, 8.6);
    if (P.shock) shocker(E, C, [lh[0] + 2.4, lh[1] + 0.3, lh[2]], [1, 0.05, 0], P.shock === 2, info);
    if (P.med) medkit(E, C, lift(P.med.c), P.med.open);
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn + P.twist * 0.25, P.veil, info);
    // 背在背上的斧頭：斜斜地壓在頭紗上面，斧頭從左肩後面露出來
    if (P.arms === 'back') axe(E, C, up(-7.6, 3.4, 4.4), sub(up(-4.8, -7, 5), up(-7.6, 3.4, 4.4)), 1);
  }
  // 側躺：朝她自己的右邊倒，裙子往後攤開、頭紗散在背後，斧頭掉在右邊的地上
  function drawLie(E, C, w, info) {
    var B = [1.2, 0][w], i, j, H;
    shoe(E, C, [-16.4 - w * 0.5, 4.4, 0.4], 1); shoe(E, C, [-15.4, 0.4 - w * 0.8, 0.6], -1);
    for (i = -60; i <= 60; i++) for (j = 0; j <= 40; j++) {
      var a = i / 60, v = j / 40, hw = 3.6 + (8.8 + w * 1.2 - 3.6) * Math.pow(v, 0.8), wave = Math.sin(a * 10 + w * 1.1) * 0.7 + Math.sin(a * 4.3 - w) * 0.3, L = 13.6 * (1 - 0.16 * a * a) + wave * 0.5 * v;
      E.put([-1 - L * v, 0.6 + a * hw + v * v * (1.4 - w * 0.6), 5.6 + B - v * 3.6 - a * a * 1.6], v > 0.95 || Math.abs(a) > 0.96 ? C.hem : (wave > 0.6 && v > 0.16 ? C.fold : (wave < -0.62 && v > 0.1 ? C.foldD : C.cloth)), [-0.25, wave * 0.5 + a * 0.3, 0.8], 2, 0);
    }
    for (i = 0; i < 4; i++) E.line([-6.6 + i * 2, 4.6 - i * 0.4, 5 + B], [-7 + i * 2, 6.8 - i * 0.6, 4 + B], i % 2 ? C.glint : C.cheek, KNIFE, 1.6);
    shocker(E, C, [-3.4, -4.6 - w * 0.5, 3.4 + B], [0.9, -0.3, 0], false, info);
    E.ball([2.2, 0, 3.4 + B], [5, 5, 3.4], C.cloth, 7); E.ball([5.2, 1.4, 3.6 + B], [3.6, 3.8, 2.6], C.bib, 9);
    H = axe(E, C, [0.6 - w * 0.6, 14.4, 0.8], [0.97, -0.16 + w * 0.1, 0], 1); info.tip = [H[0], H[1], H[2] + 2];
    var rh = [10.6 + w * 0.6, 8 + w * 0.8, 1.8], lh = [4.4, 9 + w * 0.6, 3]; arm(E, C, [4, 3.4, 3.4 + B], [8, 5.6, 2.6], rh, 12, false); arm(E, C, [3.4, -1.6, 5.4 + B], [3.4, 4.6, 5.4 + B], lh, 16, true); info.hand = along(rh, [0, 0, 1], 1.6); info.off = along(lh, [0, 0, 1], 1.6);
    head(E, C, [9.4 + w * 0.5, 0.2, 5 + B], 0.9 + w * 0.2, { len: 9.6 + w * 1.2, w: 7.2 + w * 1.4, sway: 2 + w * 1.6, ph: 1 + w * 1.5, u: 3.4 }, info, true);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；標記、內框都要認得出是哪一種，所以另外記下原本的編號
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { tip: null, hand: null, off: null, shock: null, head: null }, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      if (pose >= POSE.FALL + 3) drawLie(E, C, pose - POSE.FALL - 3, info); else drawStand(E, C, pose, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N), lit = [0, 0, 0];
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && (F.p[j] === 99 ? F.t[j] : F.p[j]) !== F.p[i]) { var dd = F.d[j] - F.d[i]; if (dd > 2.6) shade[i] = 2; else if (dd > 1.1 && !shade[i]) shade[i] = 1; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4;
          if (F.d[i] > -1e8) {
            var pale = F.p[i] === 34 || F.p[i] === 9, sk = shade[i] === 2 ? (pale ? 0.74 : 0.42) : (shade[i] ? (pale ? 0.9 : 0.7) : 1);      // 被上面那一片壓著的地方暗下去（臉和領巾只暗一點，不然看不出來）
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1;
            var tg = TAG[F.p[i] === 99 ? F.t[i] : F.p[i]] || 0; tag[o1] = tg; if (tg === 3) { lit[0] += x; lit[1] += y; lit[2]++; }
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
          }
        }
        var pt = function (p) { if (!p) return null; var c = F.px(p); return [Math.max(0, Math.min(CELL - 1, c[0])), Math.max(0, Math.min(CELL - 1, c[1]))]; };
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ tip: pt(info.tip), hand: pt(info.hand), off: pt(info.off), shock: lit[2] ? [Math.round(lit[0] / lit[2]), Math.round(lit[1] / lit[2])] : null, head: pt(info.head) });      // shock：看得到藍光才給
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 倒在地上的小圖（20×14，記分板、屍體用）：頭在右邊、臉轉向下面，白頭紗蓋著肩膀，黑袍子往左邊攤開，斧頭掉在下面。dead = 死了（白布和紅柄暗下去）
   */
  function down(look, dead) {
    var C = colorsOf(look || {}), data = new Uint8ClampedArray(20 * 14 * 4), k = dead ? 0.74 : 1,
      P = { o: C.outline, k: C.foldD, c: C.cloth[1], C: C.fold, h: C.hem, w: mul(C.white[2], k), W: mul(C.white[1], k), v: mul(C.vhem, k), s: mul(C.skin[2], dead ? 0.84 : 1), r: mul(C.redL, dead ? 0.8 : 1), R: mul(C.redD, dead ? 0.85 : 1), S: C.cheek, e: C.edge, b: C.boot[2], n: C.glint, B: dead ? C.box[1] : C.light },
      M = ['....ooooooo.........', '..oohCCCcccoooo.....', '.ohccccCCCcovvvoo...', 'obhkkkkcccccvwwWwoo.', 'obhcCCCCkkccvWwwwwwo', 'oohccccccBCcvwwWwwwo', 'obhkkkkkcccCvwWwwwso', 'obhccCCCnncCcvwwwsso', '.ohCCccccnncCvWwsso.', '..oohkkkoooCcccoeo..', '..oooooooooooosoSSo.', '.okrrrrrrrrrrrrrSSeo', '.okRRRRRRRRRRRRRSnoo', '..oooooooooooooooo..'];
    M.forEach(function (row, y) { for (var x = 0; x < 20; x++) { var c = P[row[x]], i = (y * 20 + x) * 4; if (c) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; } } });
    return { w: 20, h: 14, data: data };
  }

  return { build: build, down: down, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
