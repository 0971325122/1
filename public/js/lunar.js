/*
 * PIXEL ARENA - 月面騎士的角色圖（V0.66，角色資料 look.head = 'lunar' ＋ look.tall；角色「月面騎士」）
 *
 * 俯視角（從正上方看）、48×48 的格子、8 個方向、程式產生、沒有外部圖片。造型是自己設計的：
 *   一身厚重的銀白板甲（V0.66.2，使用者指定，和選角動畫一致；V0.66 是深灰的輕甲）：全罩的鋼盔，頭頂一道盔脊、額頭一條亮邊（正中間一點月光），前面是面甲的兩道眼縫，看不到臉；
 *   一圈護喉、兩層疊起來的大肩甲、往前收成一道稜線的厚胸甲、上臂甲、護肘、護臂、鐵手套、大腿甲、護膝、鐵靴。甲片之間露出深灰的鎖子甲。
 *   胸甲最前面鑲一顆乳白色的月長石（外面一圈深色的鑲座，從正上方看在面甲的前面露出來）。
 *   右手一把單手直劍；左手一面切角的制式盾（八邊形、亮邊），盾面正中間也鑲一顆月長石；背後斜收著一把摺成兩段的長槍（槍尖從右肩後面露出來）。
 * 月長石在圖上是中性的乳白色；亮不亮（藍白光、混濁）由特效模組照光澤疊上去，位置看 info 的 gem、shield。
 * 做法和 public/js/phantom.js、maestro.js 一樣（用 skinwalker.js 的 kit）：把身體拆成立體的形狀，擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 沒有任何一個方向是左右翻轉來的，所以劍一定在右手、盾一定在左手。每一格都是重新擺、重新畫的，不是把同一張圖平移或縮放。
 * 劍痕、強光、長槍飛出去之後的光痕都不在圖上（特效模組另外畫）。
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入：PA.Lunar.build(look) 回傳（格式和 PA.Rose.build() 一樣）
 *   { cell: 48, ax, ay, up, lift, ring, poses, dirs: 8, w, h, data（RGBA）, solid, head[方向][姿勢],
 *     info[方向][姿勢] = { gem 胸口的月長石, shield 盾面的月長石（被擋住、看不到就是 null）, tip 劍尖, lance 長槍的槍尖（只有 DRAW／AIM／THROW 有，其他 null；
 *                          擲出去之後的那兩格圖上已經沒有槍，給的是出手的那隻手）, head, hand 右手, off 左手 },
 *     tag：和 data 同樣大小，1 = 胸口的月長石、2 = 盾面的月長石、3 = 劍刃、4 = 長槍、5 = 甲片邊緣的亮線、6 = 盾面（測試用） }
 * 座標：f 往前、r 往右（他自己的右手邊）、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 * 顏色照 look：coat 板甲、lining 鎖子甲和縫隙、trim 甲片邊緣的亮線、skin 面甲、hair 鋼盔、vest 月長石、vestTrim 劍和槍的鋼、accent 月光、boots 鐵靴、pants 腿甲。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Lunar = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var Frame = K.Frame, hex = K.hex, mul = K.mul, mix = K.mix, fixed = K.fixed, along = K.along, norm = K.norm, v3 = K.v3, sub = K.sub;
  var CELL = 48, AX = 24, AY = 24, N = CELL * CELL, TAU = Math.PI * 2;
  var UP = 0, LIFT = 8, RING = 15;
  /*
   * 姿勢（圖集的欄）：
   *   站著 4（盾垂在左側、劍尖朝前下，呼吸）　走路 6　舉盾 4（0、1 站著，2、3 走路）　橫斬 4（收到右後、揮出、掃到左前、收回）
   *   高舉月長石 3（Q：舉起、舉到最高、放下）　躍起 3（E：蹬地、騰空、落地蹲低）
   *   六連擊 12（E：每一下 2 格 = 出手前、打到底——斬、反方向斬、左肘擊、右膝撞、反手一刀、迴旋踢）
   *   抽槍 3（C：右手伸到背後握住、抽出來、甩開成一整支）　瞄準 2（側身、舉槍過肩）　擲出 3（後拉、出手＝圖上沒有槍、收勢）　倒下 4
   */
  var POSE = { IDLE: 0, MOVE: 4, GUARD: 10, SLASH: 14, RAISE: 18, LEAP: 21, COMBO: 24, DRAW: 36, AIM: 39, THROW: 41, FALL: 44 }, POSES = 48;
  var GEM = 50, SGEM = 51, BLADE = 52, LANCE = 53, TRIM = 54, LMOON = 55, SHAFT = 56, SHAFTD = 57, SHIELD = 40, TAG = {};
  TAG[GEM] = 1; TAG[SGEM] = 2; TAG[BLADE] = 3; TAG[LANCE] = 4; TAG[LMOON] = 4; TAG[SHAFT] = 4; TAG[SHAFTD] = 4; TAG[TRIM] = 5; TAG[SHIELD] = 6; TAG[SHIELD + 1] = 6;

  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }

  function colorsOf(look) {
    var W = [255, 255, 255], coat = hex(look.coat || '#b9c1d0'), lin = hex(look.lining || '#3a3f4c'), trim = hex(look.trim || '#f0f4fa'), skin = hex(look.skin || '#c6cddb'), hair = hex(look.hair || '#b2bac9'),
      gem = hex(look.vest || '#dfe6ee'), steel = hex(look.vestTrim || '#8f9bb2'), moon = hex(look.accent || '#bcd8ff'), boot = hex(look.boots || '#98a1b2'), pants = hex(look.pants || '#a6afbf');
    // 打磨過的鋼：[暗, 中, 亮, 反光]——暗的那一階拉得很深、反光是全白，才看得出一片一片的弧面
    function metal(c) { return [mix(mul(c, 0.42), lin, 0.3), mul(c, 0.72), mul(c, 1.04), W.slice()]; }
    var C = {
      coat: [mul(lin, 0.7), mul(lin, 1.0), mul(lin, 1.35), mix(lin, W, 0.3)],                                         // 鎖子甲
      plate: metal(mul(coat, 0.96)), plate2: metal(mul(coat, 0.78)),                                                            // 甲片；疊在下面的那一層暗一點
      under: [mul(lin, 0.7), mul(lin, 1.0), mul(lin, 1.35), mix(lin, W, 0.3)],
      skin: metal(skin), hair: metal(hair), pants: metal(pants), boot: metal(boot), glove: metal(mul(coat, 0.9)),
      steel: [mul(steel, 0.5), mul(steel, 0.76), steel, mix(steel, W, 0.7)], shaft: [mul(lin, 0.6), mul(lin, 0.85), mul(lin, 1.15), mix(lin, W, 0.35)], shaftD: [mul(lin, 0.45), mul(lin, 0.65), mul(lin, 0.9), mix(lin, W, 0.2)],
      shield: [mul(coat, 0.46), mul(coat, 0.64), mul(coat, 0.82), mix(coat, W, 0.35)]
    };
    C.gem = fixed(gem.slice()); C.gemL = fixed(W.slice()); C.gemD = fixed(mix(gem, moon, 0.6)); C.set = fixed(mul(lin, 0.62));
    C.trim = fixed(mix(trim, coat, 0.3)); C.trimL = fixed(trim.slice()); C.trimD = fixed(mix(trim, lin, 0.5)); C.seam = fixed(mul(lin, 0.95)); C.seamL = fixed(mix(lin, coat, 0.45));
    C.moon = fixed(moon.slice()); C.edge = fixed(mix(steel, W, 0.8)); C.steelF = fixed(steel.slice()); C.steelD = fixed(mul(steel, 0.62)); C.eye = fixed([8, 9, 14]); C.brow = C.eye; C.shine = fixed(W.slice()); C.part = C.seam;
    C.outline = [10, 11, 17];
    return C;
  }

  // ---------------------------------------------------------------- 零件
  // 一條腿：大腿甲、護膝、脛甲、鐵靴。q = [腳踝往前多少, 抬多高, 往外多少]，或直接給膝蓋、腳踝的位置 { kn, an, toe 腳尖的方向 }
  function leg(F, C, hip, q, s) {
    var kn, an, td;
    if (q.kn) { kn = q.kn; an = q.an; td = q.toe || [3.6, s * 0.5, -0.9]; }
    else { kn = [hip[0] + 1.6 + q[0] * 0.42, s * (2.2 + (q[2] || 0) * 0.5), 6.6 + q[1] * 0.4]; an = [q[0], s * (2.7 + (q[2] || 0)), 1.9 + q[1]]; td = [3.6, s * 0.5, -0.9]; }
    F.tube([hip[0], s * 1.9, hip[2]], kn, 2.5, 2.0, C.pants, 3); F.tube(kn, an, 2.0, 1.8, C.plate2, 3);                        // 大腿甲、脛甲
    F.ball([kn[0] + (td[0] > 0 ? 0.6 : -0.4), kn[1], kn[2] + 0.6], [2.0, 2.0, 1.5], C.plate, 5); F.dot([kn[0] + (td[0] > 0 ? 1.4 : -1.2), kn[1], kn[2] + 1.5], C.trimL, TRIM, 0.6);      // 護膝
    var toe = [an[0] + td[0] * 1.08, an[1] + td[1], Math.max(0.9, an[2] + td[2])]; F.tube([an[0] - td[0] * 0.3, an[1], Math.max(1, an[2] - 0.7)], toe, 1.8, 1.3, C.boot, 4);
    F.line([v3(an, toe, 0.45)[0], an[1] - 1.5, toe[2] + 1.2], [v3(an, toe, 0.45)[0], an[1] + 1.5, toe[2] + 1.2], C.seam, 4, 0.5);      // 鐵靴一節一節的縫
  }
  // 手臂：鎖子甲的袖子、上臂甲、往外尖的護肘、護臂（靠手腕翻出來一道亮邊）、鐵手套
  function arm(F, C, sh, el, ha, pid) {
    F.tube(sh, el, 1.9, 1.7, C.under, pid); F.tube(el, ha, 1.6, 1.4, C.under, pid); F.tube(v3(sh, el, 0.35), v3(sh, el, 0.8), 2.2, 2.0, C.plate2, pid + 1);
    var a = v3(el, ha, 0.2), b = v3(el, ha, 0.8), d = norm(sub(ha, el)), g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])); F.tube(a, b, 2.05, 1.85, C.plate, pid + 1);
    F.line([b[0] + g[0] * 1.5, b[1] + g[1] * 1.5, b[2] + 1.3], [b[0] - g[0] * 1.5, b[1] - g[1] * 1.5, b[2] + 1.3], C.trimL, TRIM, 0.8);
    F.ball(el, [2.0, 2.0, 1.9], C.plate, pid + 2); F.dot([el[0] - 0.3, el[1], el[2] + 1.9], C.trimL, TRIM, 0.5);
    F.ball(ha, [1.9, 1.9, 1.5], C.glove, pid + 2);
  }
  /*
   * 盾：切角的制式盾（八邊形），中間微微鼓起來，一圈亮邊，正中間鑲一顆月長石。S = 盾心、n = 盾面朝哪裡、hint = 盾的長邊大致朝哪裡。
   * 從正上方看得到盾面，所以盾面一律往上仰一點（n 的 u > 0）。
   */
  function shield(F, C, S, n, hint, info) {
    n = norm(n); var e2 = norm(sub(hint, [n[0] * dot3(hint, n), n[1] * dot3(hint, n), n[2] * dot3(hint, n)])), e1 = cross(n, e2), Wd = 4.7, Hd = 5.5, a, b;
    for (a = -Wd; a <= Wd + 0.01; a += 0.3) for (b = -Hd; b <= Hd + 0.01; b += 0.3) {
      var ua = Math.abs(a) / Wd, ub = Math.abs(b) / Hd, cut = 1.48 - ua - ub; if (cut < 0) continue;
      var dome = 1.0 * (1 - (ua * ua + ub * ub) * 0.5), P = [S[0] + e1[0] * a + e2[0] * b + n[0] * dome, S[1] + e1[1] * a + e2[1] * b + n[1] * dome, S[2] + e1[2] * a + e2[2] * b + n[2] * dome];
      var rim = Wd - Math.abs(a) < 0.95 || Hd - Math.abs(b) < 0.95 || cut < 0.2, rr = Math.sqrt(a * a + b * b);
      if (rim) F.put(P, (a + b < 0) ? C.trimL : C.trim, n, TRIM, 0.05);                                           // 亮邊（迎光的那半圈更亮）
      else if (rr < 1.3) F.put([P[0] + n[0] * 0.5, P[1] + n[1] * 0.5, P[2] + n[2] * 0.5], rr < 0.5 && a + b < 0 ? C.gemL : C.gem, n, SGEM, 0.3);      // 月長石
      else if (rr < 2.1) F.put(P, C.set, n, SHIELD + 1, 0.1);                                                    // 鑲座
      else F.put(P, (Math.abs(a) < 0.3 && rr > 2.6) ? C.seam : C.shield, n2(n, e1, e2, a / Wd, b / Hd), SHIELD, 0);      // 盾面：上下一道直的刻線
    }
    info.shield = [S[0] + n[0] * 1.5, S[1] + n[1] * 1.5, S[2] + n[2] * 1.5];
  }
  function n2(n, e1, e2, a, b) { return norm([n[0] + (e1[0] * a + e2[0] * b) * 0.45, n[1] + (e1[1] * a + e2[1] * b) * 0.45, n[2] + (e1[2] * a + e2[2] * b) * 0.45]); }
  // 單手直劍：握柄、十字護手、劍刃（中間一道亮的刃線），劍首一顆小鋼珠。ha = 握的位置、tip = 劍尖
  function sword(F, C, ha, tip, info) {
    var d = norm(sub(tip, ha)), g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])), gp = along(ha, d, 1.5);
    F.tube(along(ha, d, -1.9), gp, 0.7, 0.7, C.under, 24); F.dot(along(ha, d, -2.2), C.steelF, 25, 0.8);
    F.line(along(gp, g, -1.9), along(gp, g, 1.9), C.trimL, 25, 1.3);
    F.tube(gp, tip, 0.95, 0.3, C.steel, BLADE); F.line(along(gp, d, 0.6), tip, C.edge, BLADE, 1.1);
    info.tip = tip;
  }
  // 展開的長槍：a = 槍尾、b = 槍尖。深色的槍桿、中間的折疊關節、一小段護翼、長長的鋼槍頭（中間一道月光）
  function lance(F, C, a, b, info) {
    var d = norm(sub(b, a)), g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])), hs = along(b, d, -7), mid = v3(a, hs, 0.5);
    F.tube(a, hs, 0.8, 0.8, C.shaft, SHAFT); F.ball(mid, [1.15, 1.15, 1.0], C.plate, SHAFT); F.dot([mid[0], mid[1], mid[2] + 1.1], C.trimL, TRIM, 0.3); F.dot(a, C.trim, TRIM, 1.2);
    F.line(along(hs, g, -1.7), along(hs, g, 1.7), C.trimL, TRIM, 1.3);
    F.tube(hs, b, 1.2, 0.25, C.steel, LANCE); F.line(along(hs, d, 0.8), b, C.moon, LMOON, 1.2);
    info.lance = b;
  }
  // 摺起來的長槍（兩段並排）：h = 關節那一端、d = 往哪裡伸、L 每一段多長。槍頭在遠的那一端、貼著後半段
  function folded(F, C, h, d, L, info) {
    d = norm(d); var g = norm(Math.abs(d[2]) > 0.95 ? [0, 1, 0] : cross(d, [0, 0, 1])), a1 = along(h, g, 0.8), a2 = along(h, g, -0.8), b1 = along(a1, d, L), b2 = along(a2, d, L), tip = along(b1, d, 3.6);
    F.tube(a1, b1, 0.8, 0.8, C.shaft, SHAFT); F.tube(a2, b2, 0.8, 0.8, C.shaftD, SHAFTD); F.line(a1, a2, C.trimL, TRIM, 1.2); F.dot(b2, C.trim, TRIM, 1.2);
    F.tube(v3(a1, b1, 0.62), tip, 1.1, 0.25, C.steel, LANCE); F.line(v3(a1, b1, 0.7), tip, C.moon, LMOON, 1.2);
    info.lance = tip;
  }
  // 頭：全罩的鋼盔。從正上方看是圓圓的盔頂，中間一道從前到後的盔脊、兩邊各一道縫；前面伸出面甲，兩道眼縫（shut 也一樣，看不到眼睛）；額頭一條亮邊，正中間一點月光
  function head(F, C, H, turn, k, shut, info) {
    var ct = Math.cos(turn), st = Math.sin(turn), i;
    function at(f, r, u) { return [H[0] + f * ct - r * st, H[1] + f * st + r * ct, H[2] + u]; }
    F.ball(at(2.3, 0, -1.0), [4.3, 3.4, 2.8], C.skin, 34); F.tube(at(4.8, 0, -0.9), at(6.8, 0, -1.9), 1.2, 0.5, C.skin, 34); F.dot(at(5.4, 0, 0), C.trimL, 34, 2.7);      // 面甲：往前收成一道稜
    for (i = -1; i <= 1; i += 2) { F.line(at(5.0, i * 0.9, 0), at(4.3, i * 2.7, 0.3), C.eye, 38, 2.6); F.line(at(5.5, i * 1.1, 0), at(4.9, i * 2.5, 0.2), C.eye, 38, 2.5); F.line(at(0.8, i * 3.4, -0.4), at(3.4, i * 3.0, -0.2), C.seam, 34, 1.4); }      // 眼縫；面甲和鋼盔接起來的縫
    F.ball(at(-0.9, 0, 0.2), [4.0, 3.75, 3.5], C.hair, 35);
    for (i = -16; i <= 16; i++) { var ph = i / 16 * 1.5, p = at(-0.5 + 3.9 * Math.cos(ph), 3.7 * Math.sin(ph), 1.1 - Math.abs(ph) * 0.3); F.dot(p, i === 0 ? C.moon : C.trimL, 36, 2.0); }      // 額頭的亮邊
    for (i = -1; i <= 1; i += 2) F.line(at(2.2, i * 1.25, 2.6), at(-3.7, i * 1.25, 2.4), C.seamL, 35, 1.1);
    F.line(at(2.7, 0, 3.0), at(-4.6, 0, 2.6), C.trimL, 35, 1.7); F.dot(at(-5.1, 0, 1.4), C.trim, 35, 1.7);      // 盔脊
    info.head = at(0, 0, 3);
  }

  // ---------------------------------------------------------------- 姿勢
  function poseOf(i) {
    var P = {
      lean: 0, twist: 0, low: 0, br: 0, feet: [[4.4, 0, 0.3], [4.6, 0, 0.3]], L: [[-0.8, -6.6, 12.6], null], R: [[1.4, 6.2, 12.8], [5.6, 6.6, 10.6]], tip: [16.5, 8.6, 3],
      S: [1.2, -8.6, 11.6], sn: [0.12, -0.72, 0.68], shh: [1, 0, 0], head: [-0.6, 0, 6.4], turn: 0, k: i % 6, shut: false,
      lance: 0,                  // 長槍：0 收在背上、1 摺著拿在手上、2 展開拿在手上、3 不在身上（擲出去了）
      hip: false, grab: false    // hip：劍掛在左腰（右手要拿槍）；grab：右手伸到背後握住長槍
    }, w, a, sn, cs, h, b;
    function set(o) { for (var f in o) P[f] = o[f]; }
    if (i < POSE.MOVE) {                                    // 站著：盾垂在左側、劍尖朝前下；肩膀一起一伏，第 2 格眨眼、頭微微轉
      w = i; a = w / 4 * TAU; sn = Math.sin(a);
      set({ k: w, br: sn * 0.32, shut: w === 2, turn: [0, 0.05, 0.1, 0.04][w] });
      P.L[0] = [-0.8, -6.6 - sn * 0.3, 12.6]; P.S = [1.2 + (w === 2 ? 0.4 : 0), -8.6 - sn * 0.55, 11.6 + sn * 0.2];
      P.R = [[1.4, 6.2 + sn * 0.3, 12.8 + sn * 0.2], [5.6, 6.6 + sn * 0.35, 10.6 + sn * 0.25]]; P.tip = [16.5 - (w === 2 ? 0.7 : 0), 8.6 + sn * 0.9, 3];
    } else if (i < POSE.GUARD) {                            // 走路：腳一前一後，手跟著擺，劍尖和盾一起晃
      w = i - POSE.MOVE; a = (w + 0.25) / 6 * TAU; sn = Math.sin(a); cs = Math.cos(a);
      set({ k: w, feet: [[4.8 + sn * 4.4, Math.max(0, cs) * 1.8, 0], [4.8 - sn * 4.4, Math.max(0, -cs) * 1.8, 0]], lean: 1, twist: sn * 0.1, turn: -sn * 0.05 });
      P.L[0] = [0.2 + sn * 1.4, -6.6, 12.6]; P.S = [2 + sn * 2.6, -8.7, 11.4 + Math.abs(cs) * 0.3];
      P.R = [[0.6 - sn * 1.4, 6.2, 12.8], [4.8 - sn * 2.4, 6.8, 10.4]]; P.tip = [15.2 - sn * 2.4, 9.2 - cs * 0.6, 3.2];
    } else if (i < POSE.SLASH) {                            // 舉盾：盾舉到正前方、劍收在右側；0、1 站著，2、3 走路
      w = i - POSE.GUARD; var g = w === 2 ? 1 : (w === 3 ? -1 : 0);
      set({ k: w, low: 0.8, lean: 1.2 + Math.abs(g) * 0.5, twist: g * 0.13, sn: [0.74, -0.04 + g * 0.1, 0.67], shh: [0, 0, 1], S: [11 + (w === 1 ? 0.6 : 0), -1.4 + g * 1.1 + (w === 1 ? 0.4 : 0), 11.8 + (w === 1 ? 0.3 : 0)], turn: w === 1 ? 0.05 : -g * 0.06 });
      P.L[0] = [5.4, -6.2, 12.2]; P.R = [[0.2, 6.6, 12.4], [2.6 - g * 1.3, 7.8, 10]]; P.tip = [12.6 - g * 1.3, 9.8 + (w === 1 ? 0.6 : 0), 5];
      if (g) P.feet = [[4.4 + g * 4.6, g > 0 ? 1.4 : 0, 0.5], [4.4 - g * 4.6, g < 0 ? 1.4 : 0, 0.5]]; else P.feet = [[3.4, 0, 0.6], [6.4, 0, 0.5]];
    } else if (i < POSE.RAISE) {                            // 橫斬：收到右後 → 揮出 → 掃到左前 → 收回
      w = i - POSE.SLASH; set({ k: w * 2 + 1, lean: [-0.6, 1.8, 2, 0.8][w], twist: [0.38, 0.04, -0.4, -0.15][w], feet: [[3.2, 0, 0.5], [7.4, 0, 0.5]] });
      P.R = [[[-1, 8, 14.6], [-3.4, 10.6, 14.4]], [[4.8, 7.4, 14], [9.4, 8.6, 13.4]], [[5.6, 1.8, 14], [9.6, -3, 13]], [[4, 4.6, 13.2], [8, 1.6, 11.6]]][w];
      P.tip = [[-13, 15.6, 15], [15.6, 13.4, 12.6], [15.8, -11.4, 11.6], [15.6, -5.4, 7]][w];
      P.L[0] = [[1.6, -6.4, 13], [-1, -6.8, 13], [-1.6, -6.6, 13], [-0.6, -6.6, 12.8]][w]; P.S = [[3.4, -8.4, 12], [-1.2, -9.2, 11.8], [-2.6, -8.8, 11.8], [0.2, -8.8, 11.6]][w];
    } else if (i < POSE.LEAP) {                             // 有害物清除程序：把盾上的月長石高舉過頭、對著前方
      w = i - POSE.RAISE; set({ k: w * 2, feet: [[6.2, 0, 0.6], [2.6, 0, 0.6]], lean: [0.4, -1, 0.6][w], twist: [-0.12, -0.2, -0.06][w], shh: [0, 0, 1], shut: w === 1, head: [[-0.6, 0, 6.4], [-1.3, 0, 6.6], [-0.6, 0, 6.4]][w] });
      P.S = [[8.6, -4, 17], [5.6, -0.6, 26], [9.8, -3.2, 14.4]][w]; P.sn = [[0.6, -0.14, 0.79], [0.4, 0, 0.92], [0.7, -0.1, 0.71]][w]; P.L[0] = [[4.4, -6.6, 15], [2.6, -5.6, 20], [5, -6.4, 13.4]][w];
      P.R = [[[0.4, 6.6, 12.6], [2.6, 7.8, 10.2]], [[-0.6, 6.8, 12.6], [0.6, 8.6, 10.2]], [[0.6, 6.6, 12.6], [3, 7.6, 10.2]]][w]; P.tip = [[11.6, 12.6, 3.4], [-9, 13.4, 3.6], [13.6, 9.4, 3.2]][w];
    } else if (i < POSE.COMBO) {                            // 躍起：蹬地 → 騰空（身體前傾、劍往後拉）→ 落地蹲低
      w = i - POSE.LEAP; set({ k: w * 2 + 1 });
      if (w === 0) { set({ low: 3, lean: 2.4, twist: 0.2, feet: [[1.4, 0, 0.6], [7, 0, 0.6]], S: [3, -8.8, 10.6], head: [0.4, 0, 5.8] }); P.L[0] = [0, -6.8, 12]; P.R = [[-2, 7, 12.4], [-4.6, 8.6, 10.4]]; P.tip = [-14.6, 11.4, 8.4]; }
      else if (w === 1) {
        set({ low: -1.5, lean: 4.6, twist: 0.3, feet: [{ kn: [-1.5, 2.6, 8.5], an: [-8.5, 3, 7], toe: [-3.4, 0.4, -0.6] }, { kn: [3.6, -2.4, 9], an: [-2.4, -3, 6.5], toe: [-3, -0.4, -1.2] }], S: [9, -6.4, 14.5], sn: [0.45, -0.35, 0.82], head: [1.4, 0, 5.8] });
        P.L[0] = [5, -7, 14.6]; P.R = [[-1.8, 7.8, 15], [-5.8, 9.8, 16]]; P.tip = [-15.4, 12.6, 18];
      } else { set({ low: 4.4, lean: 2.2, feet: [[7.6, 0, 1.8], [0.6, 0, 1.6]], S: [5.4, -9, 10], head: [1.6, 0, 5.2], shut: true }); P.L[0] = [1.6, -7.2, 12]; P.R = [[4, 6.8, 12], [8.6, 6.2, 9.6]]; P.tip = [17, 9.4, 2.4]; }
    } else if (i < POSE.DRAW) {                             // 六連擊：每一下兩格（b = 0 出手前、1 打到底）
      w = i - POSE.COMBO; h = w >> 1; b = w & 1; set({ k: w });
      if (h === 0) {                                        // 斬：從右上劈到左前
        if (!b) { set({ twist: 0.42, lean: -0.4, feet: [[2.6, 0, 0.6], [7.6, 0, 0.5]], S: [4.4, -8, 12.4] }); P.L[0] = [1.8, -6.4, 13]; P.R = [[-0.6, 8.4, 15.6], [-1.4, 10.6, 17.4]]; P.tip = [-9.4, 16.6, 20.4]; }
        else { set({ twist: -0.44, lean: 2.6, feet: [[2.6, 0, 0.6], [7.6, 0, 0.5]], S: [-2.8, -8.8, 11.8] }); P.L[0] = [-1.6, -6.6, 13]; P.R = [[6, 1.4, 13.6], [10.4, -2.6, 12]]; P.tip = [16.4, -10.4, 7.6]; }
      } else if (h === 1) {                                 // 斬（反方向）：從左邊掃回右前
        if (!b) { set({ twist: -0.52, lean: 0.6, feet: [[6.8, 0, 0.5], [2.8, 0, 0.6]], S: [-3.4, -8.4, 11.6] }); P.L[0] = [-2, -6.4, 13]; P.R = [[5, 0.4, 14.2], [6.2, -5.4, 13.6]]; P.tip = [0.6, -16.6, 14.4]; }
        else { set({ twist: 0.36, lean: 2.2, feet: [[6.8, 0, 0.5], [2.8, 0, 0.6]], S: [2.6, -9, 12] }); P.L[0] = [0.8, -6.6, 13]; P.R = [[5.4, 7.6, 14], [8.6, 9.6, 13.2]]; P.tip = [12, 16, 12.4]; }
      } else if (h === 2) {                                 // 左肘擊：左肩先往後收，再整個轉過來把手肘（連盾）頂出去
        if (!b) { set({ twist: -0.36, lean: -0.2, feet: [[2.8, 0, 0.6], [7.2, 0, 0.5]], L: [[-3.4, -8.2, 14.2], [2.4, -5.4, 14.4]], S: [-0.6, -7.6, 15.6], sn: [0, -0.45, 0.89], shh: [1, 0.5, 0] }); P.R = [[1.6, 7, 13], [4.6, 8.4, 11.4]]; P.tip = [13.6, 12, 5.4]; }
        else { set({ twist: 0.62, lean: 3.2, feet: [[2, 0, 0.8], [9, 0, 0.4]], L: [[10.6, -2.6, 14.6], [5.2, 1.2, 15]], S: [8.2, -1.4, 16.4], sn: [0.25, -0.2, 0.95], shh: [-1, 0.7, 0], head: [0.2, -0.4, 6.2] }); P.R = [[-1.6, 6.6, 13], [-3.6, 9, 11.6]]; P.tip = [-11.4, 14.4, 7]; }
      } else if (h === 3) {                                 // 右膝撞：右腳先往後踩，再把膝蓋頂上來
        if (!b) { set({ twist: 0.2, lean: 0.8, feet: [[-3.6, 0.8, 0.6], [5.2, 0, 0.3]], S: [6.4, -6.6, 13.4], sn: [0.4, -0.3, 0.87] }); P.L[0] = [3, -6.8, 13.6]; P.R = [[3.6, 6.6, 14], [8, 5.4, 14.4]]; P.tip = [14.6, 11.6, 17]; }
        else { set({ twist: -0.3, lean: -1, feet: [{ kn: [10.4, 2.2, 11.6], an: [5.4, 2.8, 5.6], toe: [1.8, 0.3, -2.4] }, [2.4, 0, 0.4]], S: [1.4, -9.4, 12.4], head: [-1, 0, 6.4] }); P.L[0] = [-0.4, -6.8, 13]; P.R = [[1, 7.4, 13], [2.6, 9.4, 11]]; P.tip = [-6.4, 14.6, 6]; }
      } else if (h === 4) {                                 // 反手一刀：反握（刀刃朝後），從左腰橫拉到右前
        if (!b) { set({ twist: -0.56, lean: 0.4, feet: [[7, 0, 0.5], [2.6, 0, 0.6]], S: [-3.6, -9.4, 11.4] }); P.L[0] = [-2, -6.4, 13]; P.R = [[5.6, 1, 14.4], [6.4, -3.6, 14.6]]; P.tip = [-3.2, -10.8, 15]; }
        else { set({ twist: 0.5, lean: 2.8, feet: [[7, 0, 0.5], [2.6, 0, 0.6]], S: [3, -8.8, 12.2] }); P.L[0] = [1, -6.6, 13]; P.R = [[5.4, 7, 14.2], [8, 9.4, 14]]; P.tip = [-3, 15.6, 13.2]; }
      } else {                                              // 迴旋踢：整個人轉過去（背對前面）→ 右腿掃到前面
        if (!b) {
          set({ twist: 2.4, turn: -2.7, lean: 0.4, low: 0.6, feet: [{ kn: [-4.4, -2.6, 10], an: [-6.6, 1.6, 7.2], toe: [-1.6, 2.6, -1] }, [0.6, 0, 0]], L: [[5.4, 5.6, 13.4], null], S: [7.4, 7.6, 13.6], sn: [0.35, 0.4, 0.85], shh: [1, -1, 0] });
          P.R = [[-6, -5, 13.4], [-5.4, -8.4, 12.6]]; P.tip = [-9.6, -17.6, 12.4];
        } else {
          set({ twist: -1.3, turn: -0.35, lean: -2.6, low: 0.4, feet: [{ kn: [6.6, 2.4, 10.6], an: [14.6, -0.6, 11], toe: [3.4, -1.2, 0.6] }, [-1, 0, 0.4]], L: [[-6.6, -5.4, 13.6], null], S: [-7.4, -9.6, 13.2], sn: [-0.3, -0.4, 0.87], shh: [1, -0.6, 0] });
          P.R = [[3.4, 6.4, 14], [-0.6, 10.8, 14]]; P.tip = [-9, 16.4, 14];
        }
      }
    } else if (i < POSE.AIM) {                              // 貫穿：右手伸到背後握住長槍 → 抽出來（還摺著）→ 甩開成一整支。劍先掛回左腰
      w = i - POSE.DRAW; set({ k: w * 2, hip: true, feet: [[3, 0, 0.6], [6.4, 0, 0.5]] });
      if (w === 0) { set({ twist: 0.26, lean: 0.2, grab: true, S: [4.4, -8.4, 11.8] }); P.L[0] = [1.4, -6.6, 12.8]; P.R = [[-2.4, 8.4, 17.6], [-4.4, 5.6, 17.4]]; }
      else if (w === 1) { set({ twist: 0.1, lean: 0.4, lance: 1, S: [3.4, -8.8, 11.8] }); P.L[0] = [0.8, -6.6, 12.8]; P.R = [[0.8, 8.2, 17], [2.4, 10.4, 19.4]]; }
      else { set({ twist: 0.5, lean: 0.6, lance: 2, S: [6, -7, 12.4], sn: [0.4, -0.4, 0.82], feet: [[-0.6, 0, 0.8], [6.4, 0, 0.2]], la: [-11.4, 14, 15.4], lb: [19, 4.6, 12.6] }); P.L[0] = [2.6, -6.8, 13]; P.R = [[1, 8.2, 14.6], [4, 10, 14]]; }
    } else if (i < POSE.THROW) {                            // 瞄準：側身（左肩和盾朝前）、右手舉槍過肩、槍尖朝前；兩格之間輕微起伏
      w = i - POSE.AIM; set({ k: w * 3, hip: true, twist: 0.72, lean: -0.4, lance: 2, feet: [[-2.6, 0, 1], [6.6, 0, -0.4]], turn: 0.07 * w, S: [8.4, -4.8 - w * 0.5, 13 + w * 0.3], sn: [0.5, -0.3, 0.81], head: [-0.4, -0.3, 6.4] });
      P.L[0] = [4.6, -6.8, 13.4]; P.R = [[-3.6, 7.4 + w * 0.5, 17.6], [-0.8 + w * 0.7, 5.2 + w * 0.8, 20]]; P.la = [-13.6 + w * 0.7, 6.4 + w * 0.9, 19.4]; P.lb = [20.6 - w * 0.6, 4 + w * 0.8, 20.6];
    } else if (i < POSE.FALL) {                             // 擲出：後拉 → 出手（手臂伸到最前、槍已離手）→ 收勢
      w = i - POSE.THROW; set({ k: w * 2 + 1, hip: true });
      if (w === 0) { set({ twist: 0.98, lean: -1.8, lance: 2, feet: [[-3.4, 0, 1], [6.4, 0, -0.4]], S: [9, -4.4, 13.4], sn: [0.5, -0.3, 0.81], head: [-0.2, -0.3, 6.4], la: [-17.4, 7.6, 19], lb: [16.4, 4.6, 21.4] }); P.L[0] = [5, -6.6, 13.6]; P.R = [[-5.4, 8.4, 17.6], [-5.6, 6.6, 20.4]]; }
      else if (w === 1) { set({ twist: -0.52, lean: 3.6, lance: 3, feet: [[8.6, 0, 0.4], [-1.2, 0, 0.2]], S: [-3.6, -9.2, 12], head: [0.8, 0, 6.2] }); P.L[0] = [-2.2, -6.6, 13]; P.R = [[7, 4.4, 16.6], [13, 2.6, 15.6]]; }
      else { set({ twist: -0.7, lean: 2.4, low: 1.2, lance: 3, feet: [[8, 0, 0.6], [-0.6, 0, 0.4]], S: [-2.4, -9.4, 11.8], head: [1.2, 0, 5.8] }); P.L[0] = [-1.6, -6.8, 13]; P.R = [[6, 1.6, 13.4], [8.6, -3, 10.6]]; }
    } else {                                                // 倒下：中了一下往後仰 → 跪下去（後兩格趴在地上，見 drawFall）
      w = i - POSE.FALL; set({ k: w });
      if (w === 0) set({ lean: -2.2, twist: 0.26, turn: -0.3, feet: [[7.4, 0, 0.8], [3.6, 0, 0.8]], L: [[-0.4, -7.4, 15], null], S: [2.6, -11, 15.6], sn: [0.2, -0.5, 0.84], R: [[-0.4, 7.4, 15], [3, 10.4, 16]], tip: [11, 16, 18] });
      else set({ low: 6, lean: 1.8, shut: true, feet: [[6.4, 0, 2], [5.4, 0, 2.4]], head: [2.2, 0.4, 5], turn: 0.22, L: [[3.6, -6.8, 11], null], S: [6, -9.6, 8.4], sn: [0.1, -0.3, 0.95], R: [[4, 6.4, 11], [7.8, 6, 5.6]], tip: [17, 10.4, 1.4] });
    }
    return P;
  }

  // 背上的長槍：摺成兩段、斜斜地收在背後，槍尖從右肩後面露出來。回傳握的地方（抽槍的第一格右手伸到這裡）
  function backLance(F, C, up, on, info) {
    if (!on) { F.dot(up(-3.9, 3.2, 1.2), C.trimD, TRIM, 0.6); F.dot(up(-4.9, -2.6, -0.8), C.trimD, TRIM, 0.6); return null; }      // 槍不在：只剩兩個扣具
    var a1 = up(-4.1, 7.6, 4.0), b1 = up(-6.0, -5.2, -1.4), a2 = up(-5.6, 7.0, 3.6), b2 = up(-7.5, -4.6, -1.8), tip = up(-3.3, 12.0, 3.8);
    F.tube(a1, b1, 0.8, 0.8, C.shaft, SHAFT); F.tube(a2, b2, 0.8, 0.8, C.shaftD, SHAFTD);
    F.line(b1, b2, C.trim, TRIM, 1.2); F.dot(a2, C.trim, TRIM, 1.2);
    F.tube(v3(a1, b1, 0.1), tip, 1.1, 0.25, C.steel, LANCE); F.line(a1, tip, C.moon, LMOON, 1.2);
    return { grip: v3(a1, b1, 0.1), tip: tip };
  }
  function drawStand(E, C, pi, info) {
    var P = poseOf(pi), low = P.low, T = [P.lean, 0, 14.8 - low], ct = Math.cos(P.twist), st = Math.sin(P.twist), i, j;
    function up(f, r, u) { return [T[0] + f * ct - r * st, T[1] + f * st + r * ct, T[2] + u]; }
    function lift(v) { return [v[0] + P.lean * 0.5, v[1], Math.max(2, v[2] - low)]; }
    var hip = [P.lean * 0.3 - 0.2, 0, 8.8 - low * 0.4];
    leg(E, C, hip, P.feet[0], 1); leg(E, C, hip, P.feet[1], -1);
    E.tube(hip, up(0, 0, -1.2), 3.2, 3.5, C.coat, 8); E.ball(up(-0.2, 0, 0), [4.0, 5.2, 2.7], C.coat, 8);
    for (i = -1; i <= 1; i += 2) E.ball([hip[0] + 1.6, i * 2.6, hip[2] + 1.2], [2.9, 2.6, 1.6], C.plate2, 6);      // 裙甲：兩邊各一片
    E.ball(up(-1.7, 0, 0.6), [3.6, 4.8, 2.3], C.plate2, 10); E.line(up(-5.0, 0, 1.6), up(-2.4, 0, 2.9), C.seamL, 10, 0.6);      // 背甲
    // 胸甲：往前收成一道稜線，最前面鑲著月長石（外面一圈深色的鑲座）
    E.ball(up(3.3, 0, -1.2), [5.1, 4.6, 2.9], C.plate, 11); E.line(up(3.4, 0, 1.8), up(5.4, 0, 1.3), C.trimL, 12, 0.5);
    for (i = -1; i <= 1; i += 2) E.line(up(6.2, i * 2.4, 0.4), up(3.2, i * 4.0, 0.6), C.seam, 12, 0.8);
    E.ball(up(7.9, 0, -0.3), [2.05, 2.05, 1.0], C.set, 13); E.ball(up(7.9, 0, 0.1), [1.35, 1.35, 1.0], C.gem, GEM); E.dot(up(7.6, -0.4, 1.0), C.gemL, GEM, 0.4); E.dot(up(8.6, 0.5, 0.7), C.gemD, GEM, 0.3);
    info.gem = up(7.9, 0, 1.1);
    for (j = -20; j <= 20; j++) { var gp = j / 20 * Math.PI; E.dot(up(0.3 + 3.5 * Math.cos(gp), 3.5 * Math.sin(gp), 2.7), j % 10 === 0 ? C.seamL : C.trim, 12, 0.5); E.dot(up(0.3 + 4.3 * Math.cos(gp), 4.3 * Math.sin(gp), 2.0), C.seamL, 12, 0.5); }      // 護喉：一圈
    // 肩甲：兩層大甲片疊起來（外面那一層低一點、暗一點），每一層外緣一圈亮邊，底下壓一道深色的縫
    for (i = -1; i <= 1; i += 2) {
      var pw = 6.1 + P.br * 0.5;
      E.ball(up(-0.1, i * (pw + 2.0), -1.5), [3.9, 2.9, 2.1], C.plate2, 9);
      for (j = -14; j <= 14; j++) { var p2 = j / 14 * 1.25; E.dot(up(-0.1 + 3.8 * Math.sin(p2), i * (pw + 2.0 + 2.8 * Math.cos(p2)), -1.3), i < 0 ? C.trimL : C.trim, TRIM, 0.7); }
      E.ball(up(-0.1, i * pw, 0.3), [4.3, 3.3, 2.7], C.plate, 9);
      for (j = -16; j <= 16; j++) { var ph = j / 16 * 1.35; E.dot(up(-0.1 + 4.5 * Math.sin(ph), i * (pw + 3.5 * Math.cos(ph)), 0.0), C.seam, 13, 0.9); E.dot(up(-0.1 + 3.9 * Math.sin(ph), i * (pw + 2.8 * Math.cos(ph)), 0.5), i < 0 ? C.trimL : C.trim, TRIM, 1.3); }
      info[i > 0 ? 'paulR' : 'paulL'] = up(1.6, i * (pw + 1.2), 3);
    }
    var bl = backLance(E, C, up, P.lance === 0, info);
    // 左手的盾
    var n = norm(P.sn), S = lift([P.S[0], P.S[1] - 2.4 * Math.max(0, Math.min(1, (-P.S[1] - 5) / 3)), P.S[2]]), lh = P.L[1] ? lift(P.L[1]) : [S[0] - n[0] * 1.7, S[1] - n[1] * 1.7, S[2] - n[2] * 1.7];
    arm(E, C, up(0.4, -5.2, -0.6), lift(P.L[0]), lh, 14); shield(E, C, S, n, P.shh, info);
    // 右手：劍，或長槍
    var rh = P.grab && bl ? bl.grip : lift(P.R[1]);
    arm(E, C, up(0.4, 5.2, -0.6), lift(P.R[0]), rh, 18);
    info.hand = rh; info.off = lh;
    if (P.hip) sword(E, C, [hip[0] - 0.4, -5.4, hip[2] + 0.8], [hip[0] - 10.4, -8.6, 4.4], info);
    else { var tp = [P.tip[0] + P.lean * 0.5, P.tip[1], Math.max(0.7, P.tip[2] - low)]; sword(E, C, rh, tp, info); }
    if (pi >= POSE.DRAW && pi < POSE.FALL) {
      if (P.lance === 0) info.lance = bl.tip;
      else if (P.lance === 1) folded(E, C, [rh[0] + 0.6, rh[1] - 0.4, rh[2]], [-0.75, 0.45, 0.48], 11.6, info);
      else if (P.lance === 2) lance(E, C, lift(P.la), lift(P.lb), info);
      else info.lance = rh;
    }
    head(E, C, up(P.head[0], P.head[1], P.head[2]), P.turn, P.k, P.shut, info);
  }
  // 趴倒：臉朝下，背上還斜背著長槍；盾面朝上掉在左邊，劍脫手落在右前方
  function drawFall(E, C, w, info) {
    var B = [1.6, 0.6][w], i;
    leg(E, C, [-3, 0, 3], { kn: [-6.4 - w * 0.4, 2.4, 2.6], an: [-10.6 - w, 3, 1.6 + w * 0.3], toe: [-3, 0.6, -0.4] }, 1); leg(E, C, [-3, 0, 3], { kn: [-5.8 - w * 0.4, -2.4, 2.8], an: [-9.4 - w, -3.6 - w * 0.6, 1.6], toe: [-2.8, -1, -0.4] }, -1);
    E.tube([-2, 0, 2.8 + B], [3.4, 0, 3.2 + B], 3.6, 4.2, C.plate2, 8); E.line([-3.6, 0, 6.3 + B], [4, 0, 7.2 + B], C.seamL, 8, 0.6);
    for (i = -1; i <= 1; i += 2) { E.ball([3.4, i * 6.4, 2.8 + B], [3.3, 2.5, 2.0], C.plate2, 9); E.ball([3.4, i * 5.0, 3.9 + B], [3.7, 2.9, 2.5], C.plate, 9); E.line([1.2, i * 7.4, 4.4 + B], [5.6, i * 7.4, 4.4 + B], i < 0 ? C.trimL : C.trim, TRIM, 0.9); }
    var a1 = [5.4, 5.4, 7.2 + B], b1 = [-4.6, -3.6, 6.9 + B], a2 = [4.4, 6.6, 6.9 + B], b2 = [-5.6, -2.4, 6.6 + B], tp = [8.2, 7.8, 6.6 + B];
    E.tube(a1, b1, 0.8, 0.8, C.shaft, SHAFT); E.tube(a2, b2, 0.8, 0.8, C.shaftD, SHAFTD); E.line(b1, b2, C.trimL, TRIM, 1.2); E.tube(v3(a1, b1, 0.1), tp, 1.1, 0.25, C.steel, LANCE); E.line(a1, tp, C.moon, LMOON, 1.2);
    var lh = [8.8 + w, -7.6 - w * 0.6, 1.8], rh = [11 + w, 5.4 + w * 0.6, 1.8];
    arm(E, C, [3.4, -4, 3.2 + B], [6.2 + w, -7.2, 2.8], lh, 14); arm(E, C, [3.4, 4, 3.2 + B], [7.4 + w, 6.2, 2.8], rh, 18); info.hand = rh; info.off = lh;
    shield(E, C, [1.4 + w * 0.8, -12.4 - w * 0.8, 1.4], [0, 0, 1], [1, 0.25 + w * 0.3, 0], info);
    sword(E, C, [9.4 + w * 0.6, 10 + w * 0.8, 1.2], [18.4, 10.6 + w * 1.6, 1], info);
    info.gem = [5.6, 0, 2];
    head(E, C, [7.4, 0.4, 5.8 + B], 0.3 + w * 0.12, w, true, info);
  }

  // 一個姿勢的八個方向一起畫（見 yulefiend.js）
  function Eight() { this.all = []; for (var i = 0; i < 8; i++) this.all.push(new Frame(i * Math.PI / 4)); }
  ['tube', 'ball', 'dot', 'line'].forEach(function (k) { Eight.prototype[k] = Frame.prototype[k]; });
  Eight.prototype.put = function (P, pal, n, pid, bias) { for (var i = 0; i < 8; i++) this.all[i].put(P, pal, n, pid, bias); };
  // kit 的 put 把不打光的顏色記成 99；這裡要認得出月長石、亮線，所以記下來的還是原本的編號
  var put0 = Frame.prototype.put;
  function putTag(P, pal, n, pid, bias) { put0.call(this, P, pal, n, pid, bias); if (!pal.fix) return; var q = this.px(P), i = q[1] * CELL + q[0]; if (q[0] >= 0 && q[1] >= 0 && q[0] < CELL && q[1] < CELL && this.p[i] === 99 && this.d[i] === Math.fround(P[2] + (bias || 0))) this.t[i] = pid; }

  function build(look) {
    look = look || {};
    var C = colorsOf(look), w = POSES * CELL, h = 8 * CELL, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), tag = new Uint8Array(w * h), headAll = [], infoAll = [];
    for (var d8 = 0; d8 < 8; d8++) { headAll.push([]); infoAll.push([]); }
    for (var pose = 0; pose < POSES; pose++) {
      var E = new Eight(), info = { head: null, hand: null, off: null, gem: null, shield: null, tip: null, lance: null, paulR: null, paulL: null }, q;
      for (q = 0; q < 8; q++) { E.all[q].t = new Uint8Array(N); E.all[q].put = putTag; }
      if (pose >= POSE.FALL + 2) drawFall(E, C, pose - POSE.FALL - 2, info); else drawStand(E, C, pose, info);
      for (var dir = 0; dir < 8; dir++) {
        var F = E.all[dir], x, y, i, j, k, shade = new Uint8Array(N), sum = [0, 0, 0, 0, 0, 0];
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; if (F.d[i] < -1e8 || F.p[i] >= 90) continue;
          var nb = [x > 0 ? i - 1 : -1, x < CELL - 1 ? i + 1 : -1, y > 0 ? i - CELL : -1, y < CELL - 1 ? i + CELL : -1];
          for (k = 0; k < 4; k++) { j = nb[k]; if (j >= 0 && F.d[j] > -1e8 && F.p[j] !== F.p[i]) { var dd = F.d[j] - F.d[i]; if (dd > 2.6) shade[i] = 2; else if (dd > 1.1 && !shade[i]) shade[i] = 1; } }
        }
        for (y = 0; y < CELL; y++) for (x = 0; x < CELL; x++) {
          i = y * CELL + x; var o1 = (dir * CELL + y) * w + pose * CELL + x, o4 = o1 * 4;
          if (F.d[i] > -1e8) {
            var sk = shade[i] === 2 ? 0.34 : (shade[i] ? 0.62 : 1);      // 被上面那一片壓著的地方：一道深色的縫（銀白的甲片全靠它分開）
             data[o4] = F.c[i * 3] * sk; data[o4 + 1] = F.c[i * 3 + 1] * sk; data[o4 + 2] = F.c[i * 3 + 2] * sk; data[o4 + 3] = 255; solid[o1] = 1;
            var tg = TAG[F.p[i] === 99 ? F.t[i] : F.p[i]] || 0; tag[o1] = tg;
            if (tg === 1) { sum[0] += x; sum[1] += y; sum[2]++; } else if (tg === 2) { sum[3] += x; sum[4] += y; sum[5]++; }
          } else if ((x > 0 && F.d[i - 1] > -1e8) || (x < CELL - 1 && F.d[i + 1] > -1e8) || (y > 0 && F.d[i - CELL] > -1e8) || (y < CELL - 1 && F.d[i + CELL] > -1e8)) {
            data[o4] = C.outline[0]; data[o4 + 1] = C.outline[1]; data[o4 + 2] = C.outline[2]; data[o4 + 3] = 255; solid[o1] = 1;
          }
        }
        var pt = function (p) { if (!p) return null; var c = F.px(p); return [Math.max(0, Math.min(CELL - 1, c[0])), Math.max(0, Math.min(CELL - 1, c[1]))]; };
        headAll[dir].push(pt(info.head));
        // 月長石的位置：看得到就用畫出來的那幾個像素的中心（被盾或頭擋住的時候，胸口那一顆給的是算出來的位置，盾面那一顆是 null）
        infoAll[dir].push({
          gem: sum[2] ? [Math.round(sum[0] / sum[2]), Math.round(sum[1] / sum[2])] : pt(info.gem), shield: sum[5] ? [Math.round(sum[3] / sum[5]), Math.round(sum[4] / sum[5])] : null,
          tip: pt(info.tip), lance: pt(info.lance), head: pt(info.head), hand: pt(info.hand), off: pt(info.off), paulR: pt(info.paulR), paulL: pt(info.paulL)      // 兩片肩甲最亮的地方（moonlit.js 在這裡閃星芒）
        });
      }
    }
    return { cell: CELL, ax: AX, ay: AY, up: UP, lift: LIFT, ring: RING, poses: POSES, dirs: 8, w: w, h: h, data: data, solid: solid, tag: tag, head: headAll, info: infoAll, cig: null };
  }

  /*
   * 照狀態挑姿勢（回傳圖集的第幾欄）。t = 時間（秒）。s 的欄位沒給（undefined）就是沒有那個狀態：
   *   fall 倒下之後幾秒　throwT 擲出之後幾秒　aim 開始瞄準之後幾秒（前 0.36 秒是抽槍）　hitI 六連擊的第幾下（0 ~ 5）、hitP 1 = 打到底
   *   leap 騰空的進度（0 ~ 1）　raise 舉起月長石之後幾秒　slash 揮劍之後幾秒（slashLen 整下多長）　guard 舉盾中　moving 在走
   */
  function pick(s, t) {
    s = s || {}; t = t || s.t || 0;
    var has = function (v) { return v !== undefined && v !== null; }, k;
    if (has(s.fall)) return POSE.FALL + (s.fall < 0.12 ? 0 : (s.fall < 0.3 ? 1 : (s.fall < 0.5 ? 2 : 3)));
    if (has(s.throwT) && s.throwT < 0.4) return POSE.THROW + (s.throwT < 0.08 ? 0 : (s.throwT < 0.2 ? 1 : 2));
    if (has(s.aim)) return s.aim < 0.36 ? POSE.DRAW + Math.max(0, Math.min(2, Math.floor(s.aim / 0.12))) : POSE.AIM + Math.floor(t / 0.4) % 2;
    if (has(s.hitI)) return POSE.COMBO + Math.max(0, Math.min(5, s.hitI | 0)) * 2 + (s.hitP ? 1 : 0);
    if (has(s.leap)) return POSE.LEAP + (s.leap < 0.15 ? 0 : (s.leap < 0.85 ? 1 : 2));
    if (has(s.raise) && s.raise < 0.45) return POSE.RAISE + (s.raise < 0.1 ? 0 : (s.raise < 0.3 ? 1 : 2));
    if (has(s.slash)) { k = s.slash / (s.slashLen || 0.4); if (k < 1) return POSE.SLASH + (k < 0.35 ? 0 : (k < 0.55 ? 1 : (k < 0.8 ? 2 : 3))); }
    if (s.guard) return POSE.GUARD + (s.moving ? 2 + Math.floor(t / 0.14) % 2 : Math.floor(t / 0.35) % 2);
    return s.moving ? POSE.MOVE + Math.floor(t / 0.1) % 6 : POSE.IDLE + Math.floor(t / 0.25) % 4;
  }

  return { build: build, pick: pick, CELL: CELL, AX: AX, AY: AY, UP: UP, LIFT: LIFT, RING: RING, POSES: POSES, POSE: POSE };
});
