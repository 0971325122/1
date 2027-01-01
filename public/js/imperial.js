/*
 * PIXEL ARENA - 禁軍的角色圖（V0.67，角色資料 look.head = 'imperial' ＋ look.tall；角色「禁軍」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   近黑的厚重板甲：三層疊起來的方肩甲、一片一片的胸甲和甲裙，甲縫露出暗紅的內襯；
 *   全罩的黑盔，兩支往後外方挑的尖角，前面一道往前突的尖面甲（看不到臉），盔後一束很長的銀白盔纓，披在背後；
 *   黑披風從肩膀後面攤開，裡側翻出一道暗紅，外緣一圈灰白的獸毛（邊緣一撮一撮的）。
 *   左手一面跟人差不多高的巨盾：從正上方看是一片很寬、微弧、上緣有厚度的黑鋼板，盾面往後仰，看得到浮雕的銀色龍紋（一顆正面的龍頭，角和鬚往兩邊張開）。
 *   右手一支鐧：沒有刃的四稜方棍，每隔幾個像素一道凸出來的節，方方的平頭、護手、柄尾。不是劍。
 * 做法和 public/js/lunar.js 一樣（用 skinwalker.js 的 kit）：立體的零件擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 沒有任何一個方向是左右翻轉來的，所以鐧一定在右手、盾一定在左手。每一格都是重新擺、重新畫的，不是把同一張圖平移或縮放。
 * 火花、地裂、震動、暴怒的紅光、白氣都不在圖上（特效模組另外畫，位置看 info、紅光看 tag）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Imperial.build(look) 回傳（格式和 PA.Lunar.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { crest 盾面龍紋的中心, shL／shR 盾的左右兩端（他自己的左右）, tip 鐧頭, hand 右手, off 左手, head 頭頂, mouth 面甲最前端,
 *                          seams 甲縫上的 3 ~ 6 個點（一定落在 tag 2 的像素上）, boots 兩腳 [右, 左]（被身體遮住也給，踩地的特效用） }；其他欄位被擋住就是 null。
 *     tag：和 data 同樣大小，1 龍紋、2 甲縫和內襯、3 鐧、4 盾面其餘、5 甲片亮邊、6 毛邊、7 盔纓、8 盾面龍頭的兩隻眼睛（逆鱗） }
 * 座標：f 往前、r 往右（他自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：coat 板甲、lining 內襯和縫、trim 甲片亮邊、skin 面甲、hair 盔纓、vest 龍紋、vestTrim 鐧的鋼、pack 毛邊、pants 腿甲、boots 鐵靴。
 * 沒有鐧的那幾組（名字結尾是 0）：鐧擲出去還沒飛回來，右手空著握拳，info.tip 是 null。擲出去的那一支：PA.Imperial.rod(look, dir16) 回傳 { w, h, data, cx, cy }。
 * 另外 PA.Imperial.down(look, dead) 回傳倒地的小圖 { w: 20, h: 14, data }。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Imperial = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, sub = K.sub, hash = K.hash;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 9, RING = 17;
  /*
   * 姿勢（圖集的欄）：
   *   站著 4（盾立在左前、鐧垂在右側）　走路 6　舉盾 4（0、1 站著，2、3 走路）　揮鐧 5（收到右後、蓄、揮到正前方、掃到左前、收回）
   *   牢不可破 4（Q：盾兩側的翼板展開、壓低；0、1 站著，2、3 走路）　盾擊 3（縮、往前撞、收）　衝到隊友面前 2
   *   蓄力 4（E：0、1 往後拉，2、3 蓄滿蹲住微顫）　衝刺 3　橫掃 5（右後 → 左前一大圈）　砸地 4（高舉、砸下、到底、起身）　怒吼 2（C）　倒下 4
   * 第二技能組（V0.68.1），接在後面：
   *   擲鐧蓄力 3（0 往後拉，1、2 拉滿微顫）　擲出 3（圖上沒有鐧）　沒有鐧的站著 4、走路 6、舉盾 4、牢不可破 4、盾擊 3
   *   鐵山靠 4（踏地縮緊、側身撞出去、撞到底、收）、沒有鐧的 4　神龍抬首 4（盾頓地、抬起、頂到最高、放下）、沒有鐧的 4　沒有鐧的倒下 4
   */
  var POSE = { IDLE: 0, MOVE: 4, GUARD: 10, SWING: 14, BASTION: 19, BASH: 23, DASH: 26, WIND: 28, RUSH: 32, SWEEP: 35, SLAM: 40, ROAR: 44, FALL: 46,
    AIM: 50, THROW: 53, IDLE0: 56, MOVE0: 60, GUARD0: 66, BASTION0: 70, BASH0: 74, LEAN: 77, LEAN0: 81, DRAGON: 85, DRAGON0: 89, FALL0: 93 }, POSES = 97;
  // 沒有鐧的那幾組，動作照哪一組：[起點, 格數, 原本那一組的起點]
  var BARE = [[POSE.IDLE0, 4, POSE.IDLE], [POSE.MOVE0, 6, POSE.MOVE], [POSE.GUARD0, 4, POSE.GUARD], [POSE.BASTION0, 4, POSE.BASTION], [POSE.BASH0, 3, POSE.BASH], [POSE.LEAN0, 4, POSE.LEAN], [POSE.DRAGON0, 4, POSE.DRAGON], [POSE.FALL0, 4, POSE.FALL]];
  var DRAGON = 50, SEAM = 51, ROD = 52, SHIELD = 53, TRIM = 54, FUR = 55, PLUME = 56, NODE = 57, SRIM = 58, EYE = 8, TAG = {};
  TAG[DRAGON] = 1; TAG[SEAM] = 2; TAG[ROD] = 3; TAG[NODE] = 3; TAG[SHIELD] = 4; TAG[SRIM] = 4; TAG[TRIM] = 5; TAG[FUR] = 6; TAG[PLUME] = 7;
  /*
   * 盾面的龍紋（浮雕）：正面的龍頭，角和鬚往兩邊張開。只畫右半邊，左半邊照著來（第 0 欄 = 正中間）。上面是盾的上緣。
   *   # 亮的銀、+ 暗一階的銀
   */
  var CREST = [
    '....##....',
    '#..##...+.',
    '##.#...##.',
    '####.###..',
    '.#+.......',
    '##..##....',
    '#....+....'
  ];

  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#2b2e38'), lin = hex(look.lining || '#6e1a1c'), trim = hex(look.trim || '#8b93a6'), skin = hex(look.skin || '#3a3e4a'), hair = hex(look.hair || '#dfe3ea'),
      silver = hex(look.vest || '#c9d0dc'), steel = hex(look.vestTrim || '#7b8496'), pants = hex(look.pants || '#23252e'), boot = hex(look.boots || '#1a1b22'), fur = hex(look.pack || '#a7a6a2'), ink = [8, 9, 14];
    // 黑鋼：[暗, 中, 亮, 反光]——暗的比地磚暗、亮的比地磚亮，兩頭都拉開才不會糊在暗色的地上
    function metal(c, k) { return [mul(c, 0.46 * k), mul(c, 0.92 * k), mix(mul(c, 1.42 * k), trim, 0.1), mix(mul(c, 1.5 * k), trim, 0.55)]; }
    var C = {
      plate: metal(coat, 1.16), plate2: metal(coat, 0.8), mail: [ink, mul(coat, 0.42), mul(coat, 0.62), mul(coat, 0.9)],
      helm: [mul(skin, 0.5), mul(skin, 0.8), mul(skin, 1.22), mix(skin, trim, 0.8)], visor: metal(skin, 1.3), pants: metal(pants, 1), boot: metal(boot, 1.2), horn: [mul(steel, 0.42), mul(steel, 0.66), mul(steel, 0.98), mix(steel, W, 0.4)],
      cape: [mul(coat, 0.3), mul(coat, 0.46), mul(coat, 0.64), mul(coat, 0.86)], capeL: [mul(coat, 0.6), mul(coat, 0.95), mul(coat, 1.2), mul(coat, 1.4)],
      fur: [mul(fur, 0.5), mul(fur, 0.74), mul(fur, 0.98), mix(fur, W, 0.3)], furD: [mul(fur, 0.34), mul(fur, 0.5), mul(fur, 0.68), mul(fur, 0.84)],
      plume: [mul(hair, 0.62), mul(hair, 0.82), hair.slice(), W.slice()], plumeD: [mul(hair, 0.42), mul(hair, 0.56), mul(hair, 0.68), mul(hair, 0.84)],
      shield: [mul(coat, 0.5), mul(coat, 0.78), mul(coat, 1.08), mul(coat, 1.4)], back: [ink, mul(coat, 0.4), mul(coat, 0.56), mul(coat, 0.7)]
    };
    C.trim = fixed(mix(trim, coat, 0.22)); C.trimL = fixed(mix(trim, W, 0.22)); C.trimD = fixed(mix(trim, coat, 0.55)); C.seam = fixed(mul(lin, 1.28)); C.gap = fixed(ink);
    C.silver = fixed(mix(silver, W, 0.15)); C.silverD = fixed(mix(mul(silver, 0.62), coat, 0.15)); C.rimT = fixed(mix(trim, coat, 0.35)); C.rimD = fixed(mix(trim, coat, 0.5));
    C.rodL = fixed(mul(steel, 0.76)); C.rodD = fixed(mul(steel, 0.42)); C.node = fixed(mix(steel, W, 0.72)); C.nodeD = fixed(mix(steel, W, 0.16)); C.beakL = fixed(mix(trim, W, 0.24)); C.beakD = fixed(mix(skin, trim, 0.28)); C.cord = fixed(mix([92, 62, 44], lin, 0.25));
    C.outline = [7, 8, 12];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 方方的厚甲片：中間平、四邊斜下去。at(f, r, u)，A、B 半長、半寬，H 厚度。前後緣可以收窄（tp）
  function slab(E, at, A, B, H, mat, pid) {
    var na = Math.ceil(A * 5), nb = Math.ceil(B * 5), i, j, c0 = at(0, 0, 0), fx = sub(at(1, 0, 0), c0), rx = sub(at(0, 1, 0), c0);
    for (i = 0; i <= na; i++) for (j = 0; j <= nb; j++) {
      var x = i / na * 2 - 1, y = j / nb * 2 - 1, cut = Math.abs(x) + Math.abs(y); if (cut > 1.66) continue;      // 切掉四個角
      var m = Math.max(Math.abs(x), Math.abs(y)), bev = m > 0.55 ? (m - 0.55) / 0.45 : 0, nx = Math.abs(x) >= Math.abs(y) ? x * bev : x * 0.16, ny = Math.abs(y) > Math.abs(x) ? y * bev : y * 0.16;
      E.put(at(x * A, y * B, H * (1 - bev * bev * 0.7)), mat, norm([fx[0] * nx + rx[0] * ny, fx[1] * nx + rx[1] * ny, 0.9]), pid, 0);
    }
  }
  // 一條腿：腿甲、方護膝、寬大的鐵靴。q = [腳踝往前多少, 抬多高, 往外多少]，或 { kn, an, toe }
  function leg(E, C, hip, q, s, info) {
    var kn, an, td;
    if (q.kn) { kn = q.kn; an = q.an; td = q.toe; }
    else { kn = [hip[0] + 1.8 + q[0] * 0.5, s * (3.4 + (q[2] || 0) * 0.5), 6.6 + q[1] * 0.4]; an = [q[0], s * (4.0 + (q[2] || 0)), 2 + q[1]]; td = [4.2, s * 0.7, -0.9]; }
    E.tube([hip[0], s * 2.6, hip[2]], kn, 2.9, 2.5, C.pants, 3); E.tube(kn, an, 2.4, 2.2, C.plate2, 3);
    E.ball([kn[0] + 0.5, kn[1], kn[2] + 0.5], [2.4, 2.3, 1.7], C.plate, 5); E.dot([kn[0] + 1.6, kn[1], kn[2] + 1.6], C.trim, TRIM, 0.6);
    var toe = [an[0] + td[0], an[1] + td[1], Math.max(1, an[2] + td[2])]; E.tube([an[0] - td[0] * 0.3, an[1], Math.max(1.2, an[2] - 0.6)], toe, 2.2, 1.7, C.boot, 4);
    var tc = v3(an, toe, 0.62); E.line([tc[0], tc[1] - 1.6, toe[2] + 1.6], [tc[0], tc[1] + 1.6, toe[2] + 1.6], C.trimD, 4, 0.6);
    info.boots[s > 0 ? 0 : 1] = [toe[0], toe[1], 1];
  }
  // 手臂：鎖子甲、上臂甲、尖護肘、厚護臂、鐵手套
  function arm(E, C, sh, el, ha, pid) {
    E.tube(sh, el, 2.4, 2.1, C.mail, pid); E.tube(v3(sh, el, 0.3), v3(sh, el, 0.8), 2.7, 2.5, C.plate2, pid + 1);
    var d = norm(sub(ha, el)), g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])), b = v3(el, ha, 0.72);
    E.tube(v3(el, ha, 0.1), b, 2.4, 2.3, C.plate, pid + 1); E.line(along(b, g, -2), along(b, g, 2), C.trim, TRIM, 1.9);
    E.ball(el, [2.3, 2.3, 2.1], C.plate, pid + 2); E.dot([el[0] - 0.4, el[1], el[2] + 2.1], C.trim, TRIM, 0.4);
    E.ball(ha, [2.2, 2.2, 1.7], C.plate2, pid + 2);
  }
  /*
   * 鐧：四稜的方棍。從上面看得到兩個斜面——迎光的一面亮、背光的一面暗，中間一道稜；每 4 px 一道凸出來的節；頭是平的。
   * ha 握的位置、tip 鐧頭
   */
  function mace(E, C, ha, tip, info) {
    var d = norm(sub(tip, ha)), g = norm(Math.abs(d[2]) > 0.97 ? [0, 1, 0] : cross(d, [0, 0, 1])), L = Math.sqrt(Math.pow(tip[0] - ha[0], 2) + Math.pow(tip[1] - ha[1], 2) + Math.pow(tip[2] - ha[2], 2)), flat = Math.max(0.35, Math.sqrt(d[0] * d[0] + d[1] * d[1])), step = 4 / flat, s, t;
    for (s = 2.4; s <= L; s += 0.3) {
      var k = (L - s) % step, node = k < 1 / flat, half = node ? 1.95 : 1.25, P = along(ha, d, s);
      for (t = -half; t <= half + 0.01; t += 0.24) E.put([P[0] + g[0] * t, P[1] + g[1] * t, P[2] + 1.3 - Math.abs(t) * 0.5], null, [g[0] * t, g[1] * t, 0], node ? NODE : ROD, node ? 0.5 : 0.2, function (sn) { return node ? (sn > 0.3 ? C.node : C.nodeD) : (sn > -0.3 ? C.rodL : C.rodD); });
    }
    E.tube(along(ha, d, -2.6), along(ha, d, 2), 0.8, 0.8, C.mail, 24); E.line(along(ha, d, -2.2), along(ha, d, -0.6), C.cord, 24, 0.9);
    E.ball(along(ha, d, -3.2), [1.2, 1.2, 1.2], C.horn, 25);                                                         // 柄尾
    E.line(along(along(ha, d, 2.1), g, -2.5), along(along(ha, d, 2.1), g, 2.5), C.rimT, NODE, 1.9);                      // 護手
    info.tip = along(tip, [0, 0, 1], 1.2);
  }
  // 空著的右手：握拳，指節一道亮邊
  function fist(E, C, ha) { E.ball([ha[0], ha[1], ha[2] + 0.3], [2.4, 2.4, 1.9], C.plate, 21); E.line([ha[0] + 1, ha[1] - 1.2, ha[2] + 2], [ha[0] + 1, ha[1] + 1.2, ha[2] + 2], C.trim, TRIM, 0.5); }
  /*
   * 巨盾。S = { c: [f, r] 盾面（從上面看到的那一片）的中心, a 朝哪個方向（0 = 正前方，負的 = 往左）, W 半寬, D 從上面看到的盾面多深, top 上緣多高, bot 下緣多高, wing 兩側的翼板展開多少, cv 弧度, zoom 龍紋放大幾倍 }
   * 盾往後仰著拿，所以上緣靠近身體、下緣在外面，從上面看得到盾面和龍紋。over：盾永遠壓在肩甲、手臂的上面（只讓頭和揮過來的鐧蓋住）。
   */
  function shield(E, C, S, info) {
    var D = S.D, W = S.W, cv = S.cv === undefined ? 0.022 : S.cv, ca = Math.cos(S.a), sa = Math.sin(S.a), full = W + (S.wing || 0), a, b, drop = S.top - S.bot, fl = drop < 3, over = fl ? 0 : (S.over || 4.5), nu = fl ? 1 : 0.72, zm = (S.zoom || 1) / (fl ? 1.25 : 1);
    function at(a, b, u) { var f = (b - 0.5) * D - cv * a * a; return [S.c[0] + f * ca - a * sa, S.c[1] + f * sa + a * ca, S.top - drop * b + u]; }
    for (a = -full; a <= full + 0.01; a += 0.32) {
      var aa = Math.abs(a), wing = aa > W, end = full - aa, cutB = wing ? 0.14 : Math.max(0, (aa / W - 0.62) * (fl ? 0.3 : 0.5)), b0 = wing ? 0.16 : (aa > W - 1.2 ? 0.07 : 0), b1 = 1 - cutB;
      for (b = b0; b <= b1 + 0.001; b += 0.34 / D) {
        var px = b * D, nx = norm([ca * 0.55 - sa * a * 0.05, sa * 0.55 + ca * a * 0.05, nu]), pal, pid = SHIELD, lifted = 0;
        if (end < 0.8 || (b1 - b) * D < 0.8) { pal = C.rimD; pid = SRIM; }
        else if ((b - b0) * D < 1.25) { pal = C.rimT; pid = SRIM; lifted = 0.4; }
        else if (aa > W - 0.5 && aa < W + 0.5 && S.wing) pal = C.gap;
        else {
          pal = C.shield;
          var col = Math.floor(aa / zm + 0.5), row = Math.floor((px - 1.25) / (D - 2.05) * CREST.length), ch = !wing && CREST[row] ? CREST[row][col] : '.';
          if (ch === '#' || ch === '+') { pal = ch === '#' ? C.silver : C.silverD; pid = DRAGON; lifted = 0.5; }
        }
        E.put(at(a, b, 0), pal, nx, pid, lifted + over);
      }
      if (!fl) for (b = 0; b < 1.9; b += 0.3) { var q = at(a, b0, 0); E.put([q[0] - ca * b, q[1] - sa * b, q[2] - 0.5], C.back, [-ca, -sa, 0.7], 40, over); }      // 上緣的厚度
    }
    for (a = -1; a <= 1; a += 2) info.eyes.push(at(a * 2.4 * zm, (1.25 + 3.5 / 7 * (D - 2.05)) / D, 0));      // 龍的兩隻眼睛：龍角底下、鼻梁兩邊
    info.over = over; info.shL = at(-full + 0.6, 0.45, 0.4); info.shR = at(full - 0.6, 0.45, 0.4);
  }
  /*
   * 披風：從肩膀後面往後攤開。v：0 = 肩膀、1 = 下襬；a：-1 ~ 1 = 左緣 ~ 右緣。外圍一圈灰白的獸毛，毛的裡側翻出一道暗紅的內襯。
   * o = { len 拖多長, w 下襬多寬, sway 往哪邊飄, ph 第幾格（毛和摺子跟著動）, u0／u1 肩膀、下襬的高度 }
   */
  function cape(E, C, at, o) {
    var i, j, n = 74, m = 42;
    function pos(a, v, out) {
      var hw = 8.2 + (o.w - 8.2) * Math.pow(v, 0.7), edge = 1 - 0.3 * Math.pow(Math.abs(a), 3.2), wav = Math.sin(a * 7 + o.ph) * 0.45 * v;
      return at(-2.6 - o.len * v * edge - out * edge * (v > 0.9 ? 1 : 0.2) + wav, a * (hw + out * (Math.abs(a) > 0.9 ? 1 : 0)) + o.sway * v * v, o.u0 + (o.u1 - o.u0) * v);
    }
    for (i = 0; i <= n; i++) for (j = 0; j <= m; j++) {
      var a = i / n * 2 - 1, v = j / m, rim = Math.min((1 - v) * o.len, (1 - Math.abs(a)) * o.w * 0.9 + (v < 0.25 ? 9 : 0)), P = pos(a, v, 0), fold = Math.sin(a * 11 + o.ph * 0.5);
      if (rim < 2.5) E.put(P, hash(Math.round(a * 13), Math.round(rim), 7) < 0.34 ? C.furD : C.fur, [-0.3, a * 0.5, 0.85], FUR, 0.5);
      else if (rim < 3.5) E.put(P, C.seam, [0, 0, 1], SEAM, 0.2);
      else E.put(P, fold > 0.35 ? C.capeL : C.cape, [0, fold * 0.4, 0.9], 2, 0);
    }
    for (i = 0; i <= 30; i++) {                          // 一撮一撮的毛尖：長短不一，跟著格子輕輕動
      var ta = i / 30 * 2 - 1, tl = 0.5 + hash(i, 3, 11) * 1.5 + Math.sin(o.ph + i * 1.7) * 0.35;
      E.line(pos(ta, 0.98, 0), pos(ta * 1.01, 1, tl), hash(i, 5, 2) < 0.4 ? C.fur[3] : C.fur[2], FUR, 0.6);
    }
    for (i = 0; i <= 9; i++) for (j = -1; j <= 1; j += 2) { var tv = 0.3 + i / 9 * 0.68, t2 = 0.3 + hash(i, j + 3, 5) * 1.1; E.line(pos(j, tv, 0), pos(j, tv, t2), C.fur[2], FUR, 0.6); }
  }
  // 盔纓：一束很長的銀白長毛，從盔後拖到披風上。pts = 中線的幾個點，w 每一點的半寬
  function plume(E, C, pts, w) {
    var i, s, t;
    for (i = 0; i < pts.length - 1; i++) for (s = 0; s < 1; s += 0.08) {
      var P = v3(pts[i], pts[i + 1], s), d = norm(sub(pts[i + 1], pts[i])), g = norm(cross(d, [0, 0, 1])), hw = w[i] + (w[i + 1] - w[i]) * s, along1 = i + s;
      for (t = -hw; t <= hw + 0.01; t += 0.25) { var st = Math.sin(t * 2.3 - along1 * 1.6); E.put([P[0] + g[0] * t, P[1] + g[1] * t, P[2] + 0.8 - Math.abs(t) * 0.25], st < -0.3 ? C.plumeD : C.plume, [g[0] * t * 0.4, g[1] * t * 0.4, 0.9], PLUME, 0.4); }
    }
  }
  // 頭：全罩的黑盔、往前突的尖面甲、兩支往後外方挑的尖角。tilt > 0 = 昂首
  function head(E, C, H, turn, tilt, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i, k = tilt || 0;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    E.ball(at(-0.2, 0, -1.6), [5.7, 5.4, 2.6], C.back, 34);                                                          // 盔底下的一圈黑影：和肩甲分開
    E.ball(at(-0.4, 0, 0), [4.0, 3.8, 3.5], C.helm, 35);
    // 面甲：一道尖的鳥喙，左右兩片斜面一亮一暗；靠近盔的地方兩道黑的眼縫
    var bx = 7.9 - k * 2.4, s, t;
    for (s = 0; s <= 1.001; s += 0.05) for (t = -1; t <= 1.001; t += 0.08) { var hw = 3.6 * (1 - Math.pow(s, 1.5) * 0.95); E.put(at(2.2 + (bx - 2.2) * s, t * hw, 1.9 - s * (2 - k * 3) - Math.abs(t) * 1.1), null, [-t * st, t * ct, 0], 36, 0.9, s < 0.2 && Math.abs(t) > 0.22 ? function () { return C.gap; } : function (sn) { return sn > -0.25 ? C.beakL : C.beakD; }); }
    // 角：從太陽穴長出來，往外、往後、往上挑
    for (i = -1; i <= 1; i += 2) {
var h0 = at(-1.0, i * 3.5, 1.6), h1 = at(-3.4, i * 5.3, 4), h2 = at(-8.2 - k * 1.2, i * 8.4, 7); E.tube(h0, h1, 1.3, 1.0, C.horn, 37); E.tube(h1, h2, 1.0, 0.2, C.horn, 37); E.line(v3(h0, h1, 0.5), h2, C.trimL, TRIM, 1.0);
    }
    E.line(at(2.2, 0, 3.0), at(-3, 0, 3.0), C.trimL, TRIM, 1.0);      // 盔脊
    info.head = at(-0.4, 0, 3.6); info.mouth = at(bx, 0, 0.6 + k * 3);
    return at;
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i, bare) {
    var P = {
      bare: bare, hang: null,      // bare 手上沒有鐧；hang 鐧掛在腰後（雙手要抬盾），握柄的位置
      lean: 0, twist: 0, low: 0, br: 0, feet: [[1.6, 0, 1], [4.8, 0, 0.6]], R: [[-1.4, 12.2, 13], [4, 12.6, 10.4]], tip: [18, 10.4, 4], el: [3, -9.6, 12.6],
      S: { c: [9.6, -9.2], a: -0.62, W: 9.6, D: 9, top: 18, bot: 1.5 }, head: [0.6, 0, 7.2], turn: 0, tilt: 0,
      cape: { len: 11, w: 12.4, sway: 0, ph: 0, u1: 4 }, plume: 0, plumeL: 1
    }, w, a, sn, cs, g;
    function set(o) { for (var f in o) P[f] = o[f]; }
    function sh(o) { for (var f in o) P.S[f] = o[f]; }
    function cp(o) { for (var f in o) P.cape[f] = o[f]; }
    if (i < POSE.MOVE) {                                    // 站著：肩膀一起一伏，毛邊、盔纓微動
      w = i; a = w / 4 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ br: sn * 0.35, turn: [0, 0.05, 0.02, -0.06][w], plume: sn * 1.5 + cs * 0.5 }); cp({ ph: a, sway: sn * 0.6, len: 11 + cs * 0.4 });
      sh({ c: [9.6 + sn * 0.25, -9.2 - sn * 0.35], top: 18 + sn * 0.3 }); P.R = [[-2.4, 12.2 + sn * 0.35, 13], [2.4, 12.8 + sn * 0.5, 10.4]]; P.tip = [18 - (w === 2 ? 0.8 : 0), 10.4 + sn * 0.9, 4];
    } else if (i < POSE.GUARD) {                            // 走路：一步一沉，肩膀左右晃，披風往反方向甩
      w = i - POSE.MOVE; a = (w + 0.25) / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ feet: [[3.4 + sn * 5.4, Math.max(0, cs) * 2.2, 0.8], [3.4 - sn * 5.4, Math.max(0, -cs) * 2.2, 0.8]], lean: 1.2, low: Math.abs(sn) * 0.7, twist: sn * 0.12, turn: -sn * 0.07, plume: -sn * 2.4 });
      cp({ ph: a, sway: -sn * 1.8, len: 11.4 + Math.abs(cs) * 0.9 }); sh({ c: [9.4 + sn * 1.2, -9.4 + cs * 0.3], a: -0.62 + sn * 0.08 });
      P.R = [[-2.6 - sn * 1.4, 12.2, 13], [2 - sn * 2.4, 12.9, 10.4]]; P.tip = [17 - sn * 2.2, 11 - cs * 0.9, 4.2];
    } else if (i < POSE.SWING) {                            // 舉盾：盾橫在正前方，鐧收在右側
      w = i - POSE.GUARD; g = w === 2 ? 1 : (w === 3 ? -1 : 0);
      set({ low: 1, lean: 1.2, twist: g * 0.12, turn: w === 1 ? 0.06 : -g * 0.06, plume: w === 1 ? 1.4 : -g * 2, el: [6, -8.6, 12] }); cp({ ph: w * 1.5, sway: w === 1 ? 0.6 : -g * 1.4 });
      sh({ c: [14.6 + (w === 1 ? 0.4 : 0), -1.8 + g * 0.9], a: g * 0.06, W: 10, D: 9, top: 18.6 + (w === 1 ? 0.3 : 0) });
      P.R = [[-3 - g, 12, 12.6], [0.6 - g * 1.8, 14, 10]]; P.tip = [-13.4 - g * 1.2, 14.4 + (w === 1 ? 0.8 : 0), 5]; P.feet = g ? [[3.6 + g * 4.6, g > 0 ? 1.6 : 0, 1], [3.6 - g * 4.6, g < 0 ? 1.6 : 0, 1]] : [[0.6, 0, 1.4], [6, 0, 1]];
    } else if (i < POSE.BASTION) {                          // 揮鐧：收到右後 → 再往後蓄一點 → 揮到正前方 → 掃到左前 → 收回
      w = i - POSE.SWING; set({ lean: [-0.4, -1.2, 2.4, 2.6, 1][w], twist: [0.34, 0.56, -0.08, -0.5, -0.2][w], low: [0, 0.6, 1, 1.4, 0.4][w], feet: [[0.4, 0, 1.2], [6.8, 0, 0.8]], turn: [-0.1, -0.2, 0, 0.16, 0.06][w], plume: [-1.4, -2.6, 1, 4, 2][w] });
      cp({ ph: w * 1.3, sway: [-0.8, -1.8, 0.4, 2.8, 1.4][w] });
      P.R = [[[-1, 12.4, 15], [-3, 14, 15]], [[-3.4, 12, 17], [-6.4, 10.4, 19]], [[3.6, 10, 15], [8.2, 8.4, 14.4]], [[6, 6.4, 15], [9.6, 1.4, 14.8]], [[3, 10.4, 13.6], [7, 9, 11.6]]][w];
      P.tip = [[-14.4, 15, 20], [-20, -3, 27], [20.6, 4, 12.6], [14, -15.4, 21], [20, 0.4, 7]][w];
      sh([{ c: [8.8, -10.4], a: -0.8 }, { c: [9.6, -9.6], a: -0.66 }, { c: [3, -14.2], a: -1.3 }, { c: [-1.4, -14.6], a: -1.6 }, { c: [6, -12.6], a: -1.04 }][w]);
    } else if (i < POSE.BASH) {                             // 牢不可破：盾更往前、翼板展開，壓低重心
      w = i - POSE.BASTION; g = w === 2 ? 1 : (w === 3 ? -1 : 0);
      set({ low: 3 + (w === 1 ? 0.4 : 0), lean: 0.8, twist: g * 0.1, turn: w === 1 ? -0.05 : -g * 0.05, plume: w === 1 ? -1.6 : -g * 2.2, el: [7, -8.4, 11.6], head: [-0.4, 0, 7.2] }); cp({ ph: w * 1.6 + 1, sway: w === 1 ? -0.7 : -g * 1.3, w: 13 });
      sh({ c: [15.3 + (w === 1 ? 0.4 : 0), g * 0.7], a: g * 0.05, W: 9.6, wing: 4.2, cv: 0.03, D: 9, top: 20 }); P.R = [[-2 - g, 12.4, 12.6], [1.4 - g * 1.6, 14.2, 10]]; P.tip = [-12.6 - g, 15.4 - (w === 1 ? 0.8 : 0), 6];
      P.feet = g ? [[2.6 + g * 4.6, g > 0 ? 1.4 : 0, 2.2], [2.6 - g * 4.6, g < 0 ? 1.4 : 0, 2.2]] : [[-2, 0, 2.6], [6, 0, 2]];
    } else if (i < POSE.DASH) {                             // 盾擊：縮回來 → 整個人連盾往前撞 → 收
      w = i - POSE.BASH; set({ low: [3.2, 1.6, 2.4][w], lean: [-1.4, 4.4, 2.4][w], twist: [-0.14, 0.34, 0.12][w], feet: [[[-1, 0, 2], [3, 0, 1.6]], [[-7, 0, 1.4], [8, 0, 1.4]], [[-3, 0, 2], [6.4, 0, 1.6]]][w], plume: [1, -1.4, 0.4][w], plumeL: [0.9, 1.2, 1][w], el: [[4.4, -9, 12], [9, -7.4, 13], [7, -8.2, 12]][w] });
      cp({ ph: w * 2, sway: [0.8, -1, 0][w], w: 13, len: [10, 13, 11.6][w] }); sh({ c: [[11.6, -0.8], [17, 0], [15, -0.2]][w], a: [-0.1, 0.05, 0][w], W: 9.6, wing: [4.2, 3.4, 4][w], cv: [0.03, 0.036, 0.032][w], D: [9.4, 7.6, 8.8][w], top: [19.4, 21.4, 20][w] });
      P.R = [[[-2.4, 11.8, 13], [-1, 14, 10.4]], [[-3, 11.6, 13.4], [-5, 13.4, 11]], [[-2.4, 12, 13], [-1, 14, 10.4]]][w]; P.tip = [[-14, 13.4, 7], [-18.4, 9, 9], [-15, 13.6, 7]][w];
    } else if (i < POSE.WIND) {                             // 衝到隊友面前：盾舉在前面、壓低身體跑
      w = i - POSE.DASH; g = w ? -1 : 1; set({ low: 3.6, lean: 4.2, twist: g * 0.16, feet: [[2 + g * 8, g < 0 ? 2.6 : 0, 0.8], [2 - g * 8, g > 0 ? 2.6 : 0, 0.8]], plume: g * 2, plumeL: 1.3, el: [8, -8, 12] });
      cp({ ph: w * 3, sway: -g * 1.6, len: 14, w: 11.6, u1: 7 }); sh({ c: [14.6, -1.4 + g * 0.7], a: -0.06 + g * 0.06, W: 10, D: 8.6, top: 19.4 }); P.R = [[-1.4, 12, 12.6], [-4 - g * 1.4, 13, 10]]; P.tip = [-18 - g, 8.8 - g, 6.4];
    } else if (i < POSE.RUSH) {                             // 長驅直入，蓄力：雙腳站開、身體往右後扭、鐧拖在右後的地上；後兩格蹲到底、微微發顫
      w = i - POSE.WIND; var k = [0.35, 0.75, 1, 1][w], tr = w === 3 ? 0.5 : 0;
      set({ low: 1 + k * 3.4 + tr * 0.5, lean: -k * 1.6, twist: 0.3 + k * 0.5, turn: -0.2 - k * 0.5 + tr * 0.08, feet: [[-3 - k * 3, 0, 2.6], [7 + k, 0, 2]], plume: -1 - k * 2 + tr * 2, el: [5, -9.4, 12] }); cp({ ph: w * 1.9, sway: -k * 2 + tr, w: 13 });
      sh({ c: [11 + k * 0.6, -7.8 + k + tr * 0.5], a: -0.5 + k * 0.1, top: 17.4, over: 7 }); P.R = [[-1.4 - k * 1.2, 12.6, 12.6], [-4 - k * 1.8, 13 - k * 0.6, 9 - k * 1.2]]; P.tip = [-16.4 - k * 2.6, 14 - k * 5.6 + tr * 1.2, 1.4];
    } else if (i < POSE.SWEEP) {                            // 衝刺：壓低往前，鐧拖在身後的地上
      w = i - POSE.RUSH; g = [1, 0, -1][w]; set({ low: 4 + (w === 1 ? -0.8 : 0), lean: 4.6, twist: 0.42 + g * 0.1, turn: -0.34, feet: [[1 + g * 8, g < 0 ? 2.6 : 0.4, 1], [1 - g * 8, g > 0 ? 2.6 : 0.4, 1]], plume: g * 2.2 - 0.6, plumeL: 1.3, el: [7, -9, 12] });
      cp({ ph: w * 2.1, sway: g * 1.5, len: 14, w: 11.8, u1: 7 }); sh({ c: [12.6, -6.6 + g * 0.6], a: -0.4 + g * 0.06, top: 18, over: 6.5 }); P.R = [[-1.8, 12.4, 12], [-5 + g * 0.5, 12.8, 7.6]]; P.tip = [-19, 6.6 + g * 1.6, 1.2];
    } else if (i < POSE.SLAM) {                             // 橫掃：鐧從右後一路拖過右邊、前面，掃到左前，盾跟著讓到左後
      w = i - POSE.SWEEP; set({ low: [3.4, 3, 2.6, 2.6, 3][w], lean: [1, 2, 3.4, 3, 2][w], twist: [0.66, 0.4, 0, -0.44, -0.74][w], turn: [-0.4, -0.2, 0, 0.1, 0.24][w], feet: [[-4, 0, 2], [8, 0, 1.6]], plume: [-3, -2, 1, 4, 5][w], plumeL: 1.1 });
      cp({ ph: w * 1.4, sway: [-2.4, -2, 0, 2.6, 3.4][w], len: 12.4, w: 13 });
      P.R = [[[-1, 12, 16], [-3, 12.6, 17]], [[-1.6, 9, 20], [1.4, 8.4, 25]], [[3, 8.4, 18], [5.6, 6.8, 21.6]], [[6.4, 6, 15], [9.6, 2.4, 15]], [[7, 3.4, 15], [9.6, -1.6, 15.6]]][w];
      P.tip = [[-18.6, 9, 14], [-1, 21, 20], [15.4, 14.2, 18], [19.6, -7, 14], [5.4, -20.4, 22]][w];
      sh([{ c: [11, -7.6], a: -0.56 }, { c: [8.4, -11], a: -0.86 }, { c: [3.4, -14], a: -1.3 }, { c: [-2.4, -14.6], a: -1.66 }, { c: [-6.6, -13], a: -2 }][w]);
    } else if (i < POSE.ROAR) {                             // 砸地：高舉過頭 → 砸下 → 砸到底（鐧頭觸地、蹲到最低）→ 起身
      w = i - POSE.SLAM; set({ low: [-1, 2, 6, 2.6][w], lean: [-2.4, 2.4, 4, 2][w], twist: [0.3, -0.05, -0.24, -0.12][w], turn: [-0.1, 0, 0.08, 0.04][w], feet: [[[1, 0, 1.6], [6, 0, 1.2]], [[-1, 0, 1.8], [7, 0, 1.4]], [[-5, 0, 2.6], [7.6, 0, 2.4]], [[-1.4, 0, 1.8], [6.4, 0, 1.4]]][w], plume: [-1, 1.4, 2.8, 0.8][w], plumeL: [0.9, 1.2, 1.1, 1][w], tilt: w ? 0 : 0.5 });
      cp({ ph: w * 1.7, sway: [-0.6, 0.6, 1.4, 0.4][w], len: [10, 13.6, 12.4, 11.4][w], w: [12, 12.4, 13.4, 12.6][w], u1: [4, 9, 4, 4][w] });
      P.R = [[[1.4, 11, 20], [0.4, 9.6, 26]], [[4, 9.6, 19], [7.8, 7.6, 20.4]], [[5, 9.4, 14], [8, 6.6, 9.4]], [[3.4, 10.4, 13.6], [7.2, 9, 11]]][w]; P.tip = [[-15.6, 13.4, 37], [21, 3.6, 20], [20.6, 1.6, 3.4], [19.6, 4.4, 4]][w];
      sh([{ c: [7.4, -11.4], a: -0.94 }, { c: [4.6, -13.6], a: -1.2 }, { c: [1.6, -14.6], a: -1.44 }, { c: [6, -12.4], a: -1 }][w]);
    } else if (i < POSE.FALL) {                             // 熱血沸騰：昂首、張開雙臂
      w = i - POSE.ROAR; set({ low: w ? 0.6 : 0, lean: -1.4 - w * 0.5, tilt: 0.8 + w * 0.2, turn: w ? 0.08 : -0.06, feet: [[1, 0, 2.4], [3.4, 0, 2.2]], plume: w ? 2 : -1.6, br: 0.6 + w * 0.3, el: [-0.4, -10.6, 14] });
      cp({ ph: w * 2.6, sway: w ? 0.8 : -0.8, w: 13.6 + w * 0.6, len: 11 + w * 0.6, u1: 6 }); sh({ c: [1.4 - w, -14.4 - w * 0.4], a: -1.36 - w * 0.1, top: 19 }); P.R = [[-1, 13, 15], [2.4, 15, 15.6]]; P.tip = [[15.6, 12.6, 22], [13.4, 14.6, 24]][w];
    } else if (i < POSE.AIM) {                              // 倒下：跪 → 前傾（後兩格趴在地上，見 drawFall）
      w = i - POSE.FALL;
      if (w === 0) { set({ low: 5, lean: 1, turn: 0.24, twist: -0.1, feet: [[-3, 0, 2], [5.6, 0, 1.6]], plume: 2, el: [5, -9.4, 11] }); cp({ ph: 1, sway: 1, w: 13 }); sh({ c: [10.6, -7.4], a: -0.5, top: 15, over: 7 }); P.R = [[0, 12, 12], [4, 12, 8]]; P.tip = [18.6, 8.4, 2]; }
      else { set({ low: 7, lean: 5.4, turn: 0.4, twist: 0.2, feet: [[-5.6, 0, 2], [-3, 0, 2]], head: [2, 0.4, 4.6], plume: -2.4, el: [6, -10, 9] }); cp({ ph: 2.4, sway: -1, w: 13.4, len: 13.4 }); sh({ c: [9, -11.4], a: -0.84, top: 9, bot: 1, D: 10, over: 10 }); P.R = [[3, 11.4, 11], [6.4, 11.4, 8]]; P.tip = [18.4, 9.8, 7]; }
    } else if (i < POSE.THROW) {                            // 擲鐧蓄力：側身、盾在前，鐧舉過右肩往後引；後兩格拉滿、微微發顫
      w = i - POSE.AIM; a = [0, 1, 1][w]; g = w === 2 ? 1 : 0;
      set({ low: 0.8 + a * 1.6 + g * 0.3, lean: -0.6 - a * 1.4, twist: 0.42 + a * 0.36, turn: -0.2 - a * 0.14 + g * 0.05, feet: [[-3 - a * 3, 0, 1.8], [6.6 + a, 0, 1.4]], plume: -1 - a * 1.4 + g * 1.6, el: [6, -8.8, 13] });
      cp({ ph: w * 2.2, sway: -1 - a * 1.2 + g * 0.6, w: 13 }); sh({ c: [12 + a, -6.6 + a * 0.8 + g * 0.5], a: -0.34 + a * 0.1, top: 18.4, over: 6 });
      P.R = [[[-4.6, 12.6, 18], [-1.6, 12.6, 22]], [[-9, 11.6, 20], [-6.8, 11.6, 27]], [[-9.4, 11.2, 20], [-7.4, 11, 27.4]]][w]; P.tip = [[14.6, 12.2, 22], [11.8, 10.4, 31], [11.2, 11.2, 31]][w];
    } else if (i < POSE.IDLE0) {                            // 擲出：整個人往前甩、手臂伸直 → 餘勢前傾 → 收回。鐧已經不在手上
      w = i - POSE.THROW; set({ bare: true, low: [1.6, 3.4, 1][w], lean: [4, 5.4, 1.6][w], twist: [-0.5, -0.78, -0.2][w], turn: [0.2, 0.34, 0.06][w], feet: [[[-7, 1.4, 1], [7.6, 0, 1.2]], [[-3, 2.4, 1], [8, 0, 1.4]], [[3.4, 0, 1.2], [5, 0, 1]]][w], plume: [1.6, 4, 1.4][w], plumeL: [1.2, 1.3, 1][w], el: [2, -10, 12.6] });
      cp({ ph: w * 1.9, sway: [1.4, 3, 1][w], len: [12.4, 13.4, 11.4][w], u1: [7, 6, 4][w] }); sh([{ c: [0, -14.2], a: -1.5 }, { c: [-3.4, -14], a: -1.76 }, { c: [6.4, -12], a: -1 }][w]);
      P.R = [[[8, 8, 17], [14.6, 5.4, 16.6]], [[9.6, 6.4, 13], [14.6, 1.8, 9.6]], [[3.6, 11, 13], [8.4, 10, 11]]][w];
    } else if (i < POSE.LEAN0) {                            // 鐵山靠：右腳重踏、整個人縮緊 → 側身、左肩和盾撞出去 → 撞到底、身體拉長 → 站穩收回
      w = i - POSE.LEAN; set({ low: [5, 3.4, 2.4, 2][w], lean: [-1, 3.6, 5, 1.8][w], twist: [0.3, 0.78, 1.0, 0.45][w], turn: [-0.3, -0.38, -0.42, -0.22][w], feet: [[[6, 0, 2.4], [-2, 0, 1.6]], [[-7.4, 0, 0.8], [9, 0, 1]], [[-10.4, 0, 0.4], [10.4, 0, 0.6]], [[-3, 0, 1.8], [6.4, 0, 1.4]]][w], plume: [0.6, -2.6, -4, -1.4][w], plumeL: [0.85, 1.2, 1.3, 1][w], head: [[0, 0, 6.6], [0.6, 0, 7.2], [0.2, 0.6, 7.4], [0.6, 0, 7.2]][w], el: [[4, -9, 11.6], [9, -8, 13], [10, -7, 13], [7, -9, 12.6]][w] });
      cp({ ph: w * 1.8, sway: [0.4, -1, -0.6, -1][w], w: [12, 12, 11, 12.8][w], len: [9.6, 12.8, 14, 11.6][w], u1: [4, 7, 8, 4][w] });
      sh([{ c: [10.6, -6.4], a: -0.44, W: 9.4, top: 17, over: 7 }, { c: [14.8, 0.6], a: 0.08, W: 9.6, D: 8.2, top: 20, over: 6 }, { c: [16.4, 1.6], a: 0.18, W: 9.6, D: 7.4, top: 21, over: 7 }, { c: [12.4, -6], a: -0.34, top: 18.4, over: 6 }][w]);
      P.R = [[[-3.4, 11, 13], [-3.4, 11.8, 10]], [[-5.4, 11, 14], [-9, 10.4, 13]], [[-6, 9.6, 15], [-10.4, 7, 16]], [[-4, 12, 13.4], [-4.4, 13.2, 10.4]]][w]; P.tip = [[-16.6, 12.4, 3], [-20, 2.6, 9], [-20.4, -3.4, 20], [-17, 12, 4]][w];
    } else {                                                // 神龍抬首：沉腰把盾底頓在地上 → 雙手把盾往上抬、盾面朝前上方 → 抬到最高往前頂 → 放下。鐧掛在右腰後
      w = i - POSE.DRAGON; set({ low: [4, 1.4, 0.4, 2][w], lean: [1.2, -2.6, -0.4, 0.4][w], twist: [-0.06, 0.05, 0, 0.1][w], turn: [0.04, -0.04, 0, -0.06][w], tilt: [0, 0.5, 0.9, 0.1][w], feet: [[[1.4, 0, 2.8], [5.6, 0, 2.2]], [[0, 0, 2.8], [5, 0, 2.4]], [[-3, 0, 2.6], [7.4, 0, 2.2]], [[-1, 0, 2.2], [6, 0, 1.6]]][w], plume: [1, -1.2, 2, 0.4][w], plumeL: [0.95, 0.95, 1.2, 1][w], el: [[6, -8.4, 11.6], [7, -8.6, 17], [9, -8.4, 20], [7, -8.6, 14]][w] });
      cp({ ph: w * 2.3, sway: [0.6, -0.6, 1, 0][w], w: [12.6, 13, 14, 12.8][w], len: [11, 10.6, 12.2, 11.4][w], u1: [4, 5, 7, 4][w] });
      sh([{ c: [13.2, -0.8], a: -0.02, W: 10, D: 7.4, top: 17, bot: 0 }, { c: [12.8, 0], a: 0, W: 11, D: 12, top: 25, bot: 15, zoom: 1.2, cv: 0.02 }, { c: [14.2, 0], a: 0, W: 11.8, D: 12.4, top: 31, bot: 22, zoom: 1.34, cv: 0.026 }, { c: [13.2, -1], a: -0.06, W: 10.4, D: 9.8, top: 21, bot: 7, zoom: 1.08 }][w]);
      P.R = [[[5, 10, 13], [8.2, 7.6, 11]], [[5, 10.4, 17], [9, 9.4, 17]], [[6.6, 10.6, 20], [10.8, 10.4, 21]], [[4, 11, 14.6], [8, 9.4, 13]]][w]; P.hang = [[-3.4, 12.6, 15.4], [-4.4, 12.4, 14.4], [-3.6, 12.8, 14], [-3.6, 12.8, 14.4]][w]; P.tip = [[-17.4, 11.2, 8], [-17.6, 10.4, 7], [-16.6, 12.6, 6], [-17, 11.8, 7]][w];
    }
    return P;
  }
  // 鐧頭離中心太遠就拉近一點：不管轉到哪個方向都留著一圈空的格子邊
  function fit(p, max) { var r = Math.sqrt(p[0] * p[0] + p[1] * p[1]); return r > max ? [p[0] * max / r, p[1] * max / r, p[2]] : p; }

  function drawStand(E, C, pi, info, bare) {
    var P = poseOf(pi, bare), low = P.low, T = [P.lean, 0, 14.6 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, j, ph;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.4, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.3 - 0.4, 0, 8.6 - low * 0.5];
    leg(E, C, hip, P.feet[0], 1, info); leg(E, C, hip, P.feet[1], -1, info);
    P.cape.u0 = 1.6; P.cape.u1 = P.cape.u1 - 14.6 + low * 0.7; cape(E, C, up, P.cape);
    E.tube(hip, up(0, 0, -1.2), 4, 4.4, C.mail, 8); E.ball(up(-0.4, 0, 0), [4.8, 7.4, 2.6], C.mail, 8);
    for (i = -1; i <= 1; i++) { slab(E, function (f, r, u) { return [hip[0] + 4.4 - Math.abs(i) * 0.8 + f, i * 4.3 + r, hip[2] + u - f * 0.3]; }, 2.9, 2, 2, i ? C.plate2 : C.plate, 6 + (i ? 1 : 0)); E.line([hip[0] + 6.5 - Math.abs(i) * 0.8, i * 4.3 - 1.4, hip[2] + 0.6], [hip[0] + 6.5 - Math.abs(i) * 0.8, i * 4.3 + 1.4, hip[2] + 0.6], C.trim, TRIM, 1); }      // 甲裙：前面三片
    // 胸甲：兩片方甲，中間一道暗紅的縫
    for (i = -1; i <= 1; i += 2) slab(E, function (f, r, u) { return up(2.4 + f, i * 2.9 + r, u); }, 4.3, 2.8, 2.2, C.plate, 11);
    E.line(up(6.4, 0, 1.6), up(2, 0, 2.2), C.seam, SEAM, 0.7); E.line(up(6.6, -4.4, 0.8), up(6.6, 4.4, 0.8), C.trim, TRIM, 0.5);
    for (j = -14; j <= 14; j++) { ph = j / 14 * Math.PI; E.dot(up(0.2 + 4.6 * Math.cos(ph), 4.8 * Math.sin(ph), 2.6), C.trimD, 12, 0.5); }      // 護喉
    // 肩甲：三層方甲片，一層比一層低、往外疊出去；層和層之間露出暗紅的縫，每一層的外緣一道亮邊
    for (i = -1; i <= 1; i += 2) {
      var pw = 7.0 + P.br * 0.6, LAY = [[pw, 1.0, 5.2, 2.7, C.plate], [pw + 3.3, -0.6, 4.8, 2.1, C.plate2], [pw + 5.5, -2.2, 4.1, 1.6, C.plate]];
      for (j = 2; j >= 0; j--) (function (L, j) {
        slab(E, function (f, r, u) { return up(-0.4 + f, i * L[0] + r, L[1] + u); }, L[2], L[3], 1.9, L[4], 9 + j * 20);
        var e = i * (L[0] + L[3] * 0.78), b = L[2] * 0.66; E.line(up(-0.4 - b, e, L[1] + 1.3), up(-0.4 + b, e, L[1] + 1.3), i < 0 ? C.trimL : C.trim, TRIM, 0.5);
        if (j < 2) { var s2 = i * (L[0] + L[3] * 0.78 + 1); E.line(up(-0.4 - b, s2, L[1]), up(-0.4 + b, s2, L[1]), C.seam, SEAM, 1.2); info.seam.push(up(0.6, s2, L[1] + 1.2)); }
      })(LAY[j], j);
    }
    info.seam.push(up(5.4, 0, 2), up(-2.6 - P.cape.len + 3, -5 + P.cape.sway * 0.6, -6), up(-2.6 - P.cape.len + 3, 5 + P.cape.sway * 0.6, -6));
    // 左手的盾
    var S = P.S; S.top -= low * 0.5; var bx = S.c[0] - Math.cos(S.a) * (S.D * 0.5 + 1.8), by = S.c[1] - Math.sin(S.a) * (S.D * 0.5 + 1.8), lh = [bx, by, 11.6 - low * 0.6];
    arm(E, C, up(0.4, -7, -1), lift(P.el), lh, 14); shield(E, C, S, info);
    // 右手的鐧
    var rh = lift(P.R[1]); arm(E, C, up(0.4, 7, -1), lift(P.R[0]), rh, 18); info.hand = along(rh, [0, 0, 1], 1.7); info.off = along(lh, [0, 0, 1], 1.7);
    if (P.bare) fist(E, C, rh); else mace(E, C, P.hang ? lift(P.hang) : rh, fit([P.tip[0], P.tip[1], Math.max(0.6, P.tip[2] - low * 0.5)], 20.8), info);
    var H = up(P.head[0], P.head[1], P.head[2]), hd = head(E, C, H, P.turn + P.twist * 0.4, P.tilt, info), L2 = P.plumeL, bd = P.plume;
    plume(E, C, [hd(-3.4, 0, 3.4), hd(-5.8, 0.5 + bd * 0.16, 3.2), hd(-5.2 - 3.4 * L2, 1.3 + bd * 0.6, 0.4), hd(-5.2 - 7 * L2, -0.2 + bd * 0.8, -3), hd(-5.2 - 10.6 * L2, -2.2 + bd * 0.4, -5.6)], [0.4, 1.9, 2.3, 1.7, 0.2]);
  }
  // 趴倒：臉朝下、披風蓋在背上攤開，盾面朝上壓在左邊，鐧脫手落在右前方
  function drawFall(E, C, w, info, bare) {
    var B = [1.6, 0.4][w], i, j;
    function at(f, r, u) { return [f + 2.4, r, u + 3 + B]; }
    leg(E, C, [-3, 0, 3], { kn: [-7, 3, 2.6], an: [-11.4 - w * 0.6, 4 + w * 0.5, 1.6], toe: [-3, 0.6, -0.4] }, 1, info); leg(E, C, [-3, 0, 3], { kn: [-6.6, -3, 2.8], an: [-10.6 - w * 0.6, -4.4 - w * 0.6, 1.6], toe: [-3.2, -1.2, -0.4] }, -1, info);
    shield(E, C, { c: [0.6 + w * 0.8, -11.8 - w * 0.6], a: -1.5 + w * 0.12, W: 9, D: 11, top: 2, bot: 1.2, cv: 0.004 }, info);
    E.ball([2, 0, 2.6 + B], [6, 6.6, 3], C.mail, 8);
    cape(E, C, at, { len: 12.4 + w * 0.7, w: 10.4 + w * 0.7, sway: 1.2, ph: 2 + w * 1.3, u0: 3.4, u1: 1.6 - B * 0.6 });
    for (i = -1; i <= 1; i += 2) for (j = 1; j >= 0; j--) { slab(E, function (f, r, u) { return at(1.6 + f, i * (5.4 + j * 3.2) + r, u + 2.4 - j * 1.8 - B * 0.3); }, 4.8 - j * 0.6, 2.5, 1.8, j ? C.plate2 : C.plate, 9 + j * 20); E.line(at(-1.4, i * (7.4 + j * 3.2), 3.8 - j * 1.8), at(4.6, i * (7.4 + j * 3.2), 3.8 - j * 1.8), j ? C.trim : C.seam, j ? TRIM : SEAM, 1.1); if (!j) info.seam.push(at(1.6, i * 7.4, 4.6)); }
    info.seam.push(at(-12 - w * 0.8, 0, 0), at(-10.4, 6, 0), at(-10.4, -5, 0));
    var rh = [12.6 + w * 0.5, 8.4 + w * 0.6, 1.8], lh = [9.6, -6.6, 2.6]; arm(E, C, at(2, -5, 0), [8, -8, 3], lh, 14); arm(E, C, at(2, 5, 0), [8.6, 9.2, 2.8], rh, 18); info.hand = along(rh, [0, 0, 1], 1.7); info.off = along(lh, [0, 0, 1], 1.7);
    if (!bare) mace(E, C, [3 + w * 0.5, 15 + w * 0.6, 1], [16.4 + w * 0.3, 10.8 + w * 1.2, 0.8], info);
    var hd = head(E, C, [9 + w * 0.4, 0.4, 5 + B], 0.34 + w * 0.14, 0.2, info); plume(E, C, [hd(-3.4, 0, 3.4), hd(-5.8, 0.8, 3.2), hd(-9, 3.4 + w * 0.8, 3), hd(-12.4, 6.4 + w, 2.6), hd(-16, 7 + w * 2.4, 2)], [0.4, 1.7, 1.9, 1.5, 0.3]);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）。put 多收一個 pick：照這一面迎不迎光（-1 ~ 1）挑顏色（鐧的稜面用）
  function Eight(one) { this.all = []; if (one !== undefined) this.all.push(new Frame(one)); else for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias, pick) {
    for (var i = 0; i < this.all.length; i++) { var F = this.all[i]; if (pick) { var l = Math.sqrt(n[0] * n[0] + n[1] * n[1]) || 1; pal = pick(l < 0.3 ? 0 : -((n[0] * F.cs - n[1] * F.sn) * 0.74 + (n[0] * F.sn + n[1] * F.cs) * 0.67) / l); } F.put(P, pal, n, pid, bias); }
  };
  // kit 的 put 把不打光的顏色記成 99；標記要認得出是哪一種，所以另外記下原本的編號
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { over: 0, eyes: [], shL: null, shR: null, tip: null, hand: null, off: null, head: null, mouth: null, seam: [], boots: [null, null] }, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      var act = pose, bare = false; BARE.forEach(function (r) { if (pose >= r[0] && pose < r[0] + r[1]) { act = r[2] + pose - r[0]; bare = true; } });
      if (act >= POSE.FALL + 2 && act < POSE.AIM) drawFall(E, C, act - POSE.FALL - 2, info, bare); else drawStand(E, C, act, info, bare);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N), sum = [0, 0, 0], red = [];
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i]) { var dd = F.d[j] - F.d[i]; if (dd > 2.6) shade[i] = 2; else if (dd > 1.1 && !shade[i]) shade[i] = 1; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] === 2 ? 0.4 : (shade[i] ? 0.66 : 1);      // 被上面那一片壓著的地方暗下去
            data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1;
            var tg = TAG[F.p[i] === 99 ? F.t[i] : F.p[i]] || 0; tag[o1] = tg;
            if (tg === 1) { sum[0] += x; sum[1] += y; sum[2]++; } else if (tg === 2) red.push([x, y]);
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
          }
        }
        var pt = function (p) { if (!p) return null; var c = F.px(p); return [Math.max(0, Math.min(CELL - 1, c[0])), Math.max(0, Math.min(CELL - 1, c[1]))]; };
        var see = function (p, sl) { var c = pt(p); return c && F.d[c[1] * CELL + c[0]] < p[2] + (sl || 2.4) ? c : null; };      // 上面蓋著別的東西 = 看不到
        // 龍的眼睛：離算好的位置最近的一、兩個龍紋像素改標成 8（顏色不動）
        info.eyes.forEach(function (p) {
          var ex = AX + p[0] * F.cs - p[1] * F.sn - 0.5, ey = AY + p[0] * F.sn + p[1] * F.cs - 0.5, near = [], x1, y1;
          for (y1 = Math.floor(ey) - 1; y1 <= ey + 2; y1++) for (x1 = Math.floor(ex) - 1; x1 <= ex + 2; x1++) { var r1 = Math.sqrt((x1 - ex) * (x1 - ex) + (y1 - ey) * (y1 - ey)), o5 = (dir * CELL + y1) * w + pose * CELL + x1; if (r1 < 1.7 && tag[o5] === 1) near.push([r1, o5]); }
          near.sort(function (m, n) { return m[0] - n[0]; }); near.slice(0, 2).forEach(function (m, n) { if (!n || m[0] < 1.05) tag[m[1]] = EYE; });
        });
        // 甲縫的點：把算好的位置吸到最近的紅色像素上；附近沒有（被擋住）就不給，少於 3 個再從離得最遠的紅色像素補
        var seams = [], dist = function (a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]); }, far = function (p) { return seams.reduce(function (m, s) { return Math.min(m, dist(s, p)); }, 99); };
        info.seam.forEach(function (p) { var c = pt(p), best = null; red.forEach(function (r) { if (!best || dist(r, c) < dist(best, c)) best = r; }); if (best && dist(best, c) <= 4 && far(best) > 2 && seams.length < 6) seams.push(best); });
        while (seams.length < 3 && red.length > seams.length) seams.push(red.reduce(function (m, r) { return far(r) > far(m) ? r : m; }, red[0]));
        headAll[dir].push(pt(info.head));
        infoAll[dir].push({ crest: sum[2] > 5 ? [Math.round(sum[0] / sum[2]), Math.round(sum[1] / sum[2])] : null, shL: see(info.shL, info.over + 2.5), shR: see(info.shR, info.over + 2.5), tip: see(info.tip), hand: see(info.hand, 4.5), off: see(info.off), head: see(info.head), mouth: see(info.mouth, 3.4), seams: seams, boots: [pt(info.boots[0]), pt(info.boots[1])] });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 擲出去的鐧：單獨一支，俯視，和手上那支同一套零件。dir16 = 朝哪個方向（× 22.5°，0 = 鐧頭朝右，順時針），每個方向各自投影、打光，不是同一張圖轉的。
   * 回傳 { w: 32, h: 32, data, cx: 16, cy: 16（整支的正中間是第 16 格像素） }，全長約 26 px
   */
  function rod(look, dir16) {
    var C = colorsOf(look || {}), E = new Eight(((dir16 || 0) & 15) * Math.PI / 8), F = E.all[0], W = 32, m = (F.cs + F.sn) / 2, n = (F.cs - F.sn) / 2, off = AX - W / 2, data = new Uint8ClampedArray(W * W * 4), x, y;
    mace(E, C, [-8.6 + m, n, 4], [13 + m, n, 4], {});      // 中線對準第 16 格像素的正中央，正的四個方向節才凸得出來
    for (y = 0; y < W; y++) for (x = 0; x < W; x++) {
      var i = (y + off) * CELL + x + off, o = (y * W + x) * 4, c = null;
      if (F.d[i] > -1e8) c = [F.c[i * 3], F.c[i * 3 + 1], F.c[i * 3 + 2]]; else if (F.d[i - 1] > -1e8 || F.d[i + 1] > -1e8 || F.d[i - CELL] > -1e8 || F.d[i + CELL] > -1e8) c = C.outline;
      if (c) { data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2]; data[o + 3] = 255; }
    }
    return { w: W, h: W, data: data, cx: W / 2, cy: W / 2 };
  }

  /*
   * 倒在地上的小圖（20×14，記分板、屍體用）：頭在右邊、臉朝下，黑披風蓋在背上，盔纓拖在中間；盾壓在上面、鐧落在下面。dead = 死了（銀色暗下去）
   */
  function down(look, dead) {
    look = look || {};
    var data = new Uint8ClampedArray(20 * 14 * 4), C = colorsOf(look), W = [255, 255, 255], coat = hex(look.coat || '#2b2e38'), trim = hex(look.trim || '#8b93a6'), fur = hex(look.pack || '#a7a6a2'), hair = hex(look.hair || '#dfe3ea'), steel = hex(look.vestTrim || '#7b8496'),
      P = { o: C.outline, k: mul(coat, 0.55), c: mul(coat, 1.15), C: mul(coat, 1.7), t: trim, r: C.seam, f: fur, F: mul(fur, 0.66), w: dead ? mul(hair, 0.72) : hair, W: dead ? mul(hair, 0.55) : mul(hair, 0.8), s: dead ? mul(C.silver, 0.6) : C.silver, h: mul(steel, 0.9), n: mix(steel, W, 0.6), b: hex(look.boots || '#1a1b22') },
      M = ['....ooooooooo.......', '...otttttttttoo.....', '...otsksssskstCo....', '...otkssksskstCCoo..', '.oofFfrkkccCtCcoohho', 'obbFfrkkkkcCtCohhoo.', 'obbfFrkkWWwwwwcCcto.', '.oofFrwwwwWwWwcCctto', 'obbFfrkkWWkccCcCcto.', 'obbfFrkkkkcCtCohhoo.', '.oofffrkkccCtCcoohho', '...oooonoohoocccoo..', '.ohotnhhnhhnhhnhhno.', '..ooooooooooooooooo.'];
    M.forEach(function (row, y) { for (var x = 0; x < 20; x++) { var c = P[row[x]], i = (y * 20 + x) * 4; if (c) { data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255; } } });
    return { w: 20, h: 14, data: data };
  }

  return { build: build, down: down, rod: rod, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
