'use strict';
/*
 * 月面騎士的立體身體（只在製作時用）：十三區的騎士。選角動畫裡穿的是全套的厚重板甲，閃著光的銀白色（V0.66.1，使用者指定；對戰中的角色圖 public/js/lunar.js 還是深灰的輕甲）：
 * 全罩的鋼盔（頭頂一道盔脊、正中間一點月光、兩道細長的眼縫，看不到臉）、兩層護喉、往前收成一道稜的厚胸甲、三層大肩甲、護臂、護肘、一圈一圈的裙甲和護腿甲、大腿甲、護膝、整圈的脛甲、鐵靴；甲片之間露出深灰的鎖子甲。
 * 胸口一顆乳白色的月長石；左手一面切角的制式盾（八邊形、亮邊），盾面正中間也鑲一顆；右手一把單手劍；背後斜收著一把對折的長槍，槍尖從右肩後面露出來。
 * 月長石的亮度就是光澤：lu / ls = 1 泛藍白光（代表色），越少越混濁（只剩灰白的石頭）。
 * 單位公尺，面向 +z（鏡頭），他的左手（持盾）在 +x（畫面右邊）。腳底 y = 0，頭盔頂約 1.86。
 *
 *   P = { hip 骨盆多高, hipz 骨盆往前多少, turn 整個人轉幾度（負的 = 轉向他的右邊）, lean 往前彎, twist 胸口再轉, sway, breath 0～1,
 *         head { pitch 正的 = 低頭, yaw, roll }, foot [左, 右] 腳踝的位置, toe [左, 右] 腳尖抬幾度（負的 = 腳尖朝下）,
 *         sh { p 盾的中心, ax, ay, az }, R { p 右手, d 手裡握的東西往哪裡指, pole 手肘往哪邊 },
 *         sword 插在地上的劍（false = 不畫）,
 *         spear { back: 1 } 對折掛在背後 ／ { d 槍尾 → 鉸鏈（打直以後就是槍尖）, grip 手握在離槍尾多遠的地方, fold 1 = 對折、0 = 打直, side 前半截往哪邊翻開, glow 槍尖的月光 0～1 } 握在右手 ／ null 已經擲出去,
 *         skirt 衣襬擺動的相位（弧度）, back 後襬往後掀幾度（跪著的時候搭在小腿上）, lu 胸口月長石的光澤 0～1, ls 盾上那一顆 }
 *   回傳 Scene，info = { chest, stoneC, stoneS 兩顆月長石在哪裡, hand 右手, tip 槍尖, knee [左, 右], shoulder [左, 右] }
 */
const E = require('./engine.js'), { Scene, T, add3, lerp3, norm3, knee, n3, fbm, tex, smooth, mix, clamp } = E;
const hy = (a, b) => Math.sqrt(a * a + b * b), hy3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const ortho = (v, y) => { const k = dot(v, y); return norm3([v[0] - y[0] * k, v[1] - y[1] * k, v[2] - y[2] * k]); };
// 一組座標：原點 o、y 軸沿著 d、x 軸盡量靠近 hint（hint 不能跟 d 同一個方向）
function along(o, d, hint) { const y = norm3(d), x = ortho(hint, y), z = cross(x, y); return new T([x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], o); }
const dirOf = (f, v) => sub(f.p(v), f.p([0, 0, 0]));
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }, smax = (a, b, k) => -smin(-a, -b, k);
const ellD = (x, y, z, a, b, c) => { const k0 = hy3(x / a, y / b, z / c), k1 = hy3(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const segD = (x, y, z, A, B, r) => { const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], h = clamp(((x - A[0]) * ux + (y - A[1]) * uy + (z - A[2]) * uz) / (ux * ux + uy * uy + uz * uz)); return hy3(x - A[0] - ux * h, y - A[1] - uy * h, z - A[2] - uz * h) - r; };

// ---- 固定的尺寸
const THIGH = 0.45, SHIN = 0.45, UPPER = 0.29, FORE = 0.27, REACH = UPPER + FORE;
const SWORD = { p: [-0.3, -0.05, 0.22], ax: 3, az: -2, blade: 0.86 };      // 插在他右前方的地上，劍尖埋進去 5 公分
const swordT = () => new T(null, SWORD.p).at([0, 0, 0], SWORD.ax, 0, SWORD.az), swordAt = (on) => swordT().p([0, on, 0]), swordAxis = () => dirOf(swordT(), [0, 1, 0]);
const BACK0 = [0.19, -0.36, -0.175], BACK1 = [-0.235, 0.46, -0.155];      // 掛在背後的長槍（胸口的座標）：鉸鏈在左腰後面；槍尾和折回來的槍尖從右肩後面露出來
const SP = { rear: 0.9, grip: 0.75, shaft: 0.7, blade: 0.3 };      // 後半截多長、握的地方離槍尾多遠、前半截的桿、槍刃
const BACKDIR = norm3(sub(BACK0, BACK1)), BACKON = 0.12, BACKGRIP = add3(BACK1, BACKDIR, BACKON);      // 槍尾 → 鉸鏈的方向（往下）；掛在背後時手握在離槍尾多遠的地方
const SH = [0.2, 0.37], SHC = 0.085, SHB = 0.9, GRIP = [0, 0.25, -0.07];      // 盾：半寬、半高、四個角切掉多少、往後彎多少；握的地方

// 骨盆和胸口的座標
function frames(P) {
  const root = new T(null, [0, 0, 0]).at([0, 0, 0], 0, P.turn || 0, 0), br = P.breath || 0;
  const pelvis = root.at([0, P.hip === undefined ? 0.975 : P.hip, P.hipz || 0], (P.lean || 0) * 0.35, 0, 0), chest = pelvis.at([0, 0.34, 0], (P.lean || 0) * 0.65 - br * 1.8, P.twist || 0, P.sway || 0);
  return { root, pelvis, chest, shoulder: [1, -1].map((s) => chest.p([s * 0.215, 0.15 + br * 0.009, 0])) };
}

function body(P) {
  const S = new Scene(), I = {}, lu = P.lu === undefined ? 1 : P.lu, ls = P.ls === undefined ? 1 : P.ls, br = P.breath || 0;
  // ---- 料子。甲片是打磨過的銀白鋼，反光又亮又集中；甲片之間露出來的鎖子甲和布是深灰，襯得出一片一片
  const brushed = (seed) => (x, y, z) => { const g = n3(x * 9 + seed, y * 70, z * 9), a = fbm(x * 7 + seed, y * 7, z * 7); tex(g * 0.14 + a * 0.2, 0.9 + a * 0.16 + g * 0.05); };
  const PLATE = S.mat({ a: 0.86, s: 0.6, p: 36, b: 0.006, tex: brushed(1) }), PLATE2 = S.mat({ a: 0.72, s: 0.55, p: 32, b: 0.006, tex: brushed(5) }), TRIM = S.mat({ a: 1.15, s: 1, p: 24 });
  const MAIL = S.mat({ a: 0.26, s: 0.5, p: 10, b: 0.012, tex: (x, y, z) => { const g = Math.sin(x * 420 + Math.sin(y * 420)) * Math.sin(y * 420) * Math.cos(z * 420); tex(g * 0.5, 0.8 + g * 0.45); } });
  const weave = (x, y, z) => { const g = n3(x * 90, y * 90, z * 90); tex(g * 0.05, 0.94 + g * 0.1); };
  const COAT = S.mat({ a: 0.24, s: 0.06, p: 6, b: 0.008, tex: weave }), CLOTH = S.mat({ a: 0.16, s: 0.04, p: 6, b: 0.008, tex: weave }), BOOT = S.mat({ a: 0.12, s: 0.3, p: 10 }), LEATHER = S.mat({ a: 0.1, s: 0.22, p: 10 }), GLOVE = S.mat({ a: 0.13, s: 0.2, p: 10 });
  const STEELD = S.mat({ a: 0.7, s: 1.1, p: 20 }), SHAFT = S.mat({ a: 0.15, s: 0.5, p: 14 }), DARK = S.mat({ a: 0.05 });
  // 月長石：沒有光澤的時候是一顆混濁的灰白石頭；有光澤的地方換成代表色，中間偏左上最亮
  const stone = (k) => S.mat({ a: 0.78, s: 0.5, p: 30, b: 0, tex: (x, y, z, q) => { const u = x / q.x, v = y / q.y, r = hy(u, v), hl = smooth(0.85, 0.1, hy(u + 0.28, v - 0.3)), cloud = n3(u * 2.3 + 4, v * 2.3, 7); tex(0, 0.62 + 0.3 * hl + 0.16 * cloud, k > 0.05 ? k * (0.4 + 0.6 * hl) * (1 - 0.4 * smooth(0.55, 1, r)) : 0); } });
  const STONEC = stone(lu), STONES = stone(ls);

  const F = frames(P), root = F.root, pelvis = F.pelvis, chest = F.chest, up = dirOf(chest, [0, 1, 0]), fwd = dirOf(root, [0, 0, 1]);

  // ================================================================ 腿：長褲、護膝、脛甲、靴子
  I.knee = []; const thighs = [];
  for (const s of [1, -1]) {
    const i = s > 0 ? 0 : 1, hip = pelvis.p([s * 0.095, -0.05, 0]), ank = P.foot[i], kn = knee(hip, ank, THIGH, SHIN, dirOf(root, (P.kpole && P.kpole[i]) || [s * 0.12, 0, 1])), toe = (P.toe && P.toe[i]) || 0;
    const td = norm3(sub(kn, hip)), sd = norm3(sub(ank, kn)), out = sub(kn, lerp3(hip, ank, 0.5)), w = hy3(out[0], out[1], out[2]) > 0.01 ? norm3(out) : fwd, ft = ortho(w, td), fs = ortho(w, sd);      // 大腿、小腿的正面朝哪裡
    I.knee[i] = kn; thighs[i] = { hip, td, ft };
    S.group(0.03); S.cone(hip, kn, 0.1, 0.076, MAIL); S.cone(kn, lerp3(kn, ank, 0.3), 0.068, 0.068, BOOT); S.cone(lerp3(kn, ank, 0.3), ank, 0.066, 0.048, BOOT);
    const la = norm3(add3(td, sd)), KF = along(add3(kn, w, 0.036), la, cross(la, w)); S.group(0.012); S.cone(add3(lerp3(hip, kn, 0.3), ft, 0.016), add3(lerp3(hip, kn, 0.84), ft, 0.014), 0.102, 0.083, PLATE);      // 大腿甲
    S.group(0); S.cone(add3(lerp3(hip, kn, 0.81), ft, 0.014), add3(lerp3(hip, kn, 0.85), ft, 0.014), 0.089, 0.087, TRIM);
    S.group(0.014); S.cone(add3(lerp3(kn, ank, 0.14), fs, 0.012), add3(lerp3(kn, ank, 0.48), fs, 0.006), 0.079, 0.083, PLATE); S.cone(add3(lerp3(kn, ank, 0.48), fs, 0.006), add3(lerp3(kn, ank, 0.9), fs, 0.006), 0.083, 0.062, PLATE);      // 脛甲：整圈包住小腿
    S.group(0); S.cone(add3(lerp3(kn, ank, 0.87), fs, 0.006), add3(lerp3(kn, ank, 0.92), fs, 0.006), 0.068, 0.067, TRIM);
    S.group(0.01); S.ell(KF, [0.073, 0.092, 0.05], PLATE); S.group(0); S.ell(KF, [0.077, 0.015, 0.055], TRIM);      // 護膝：中間一道稜
    S.ell(KF.at([s * 0.062, 0, -0.03], 0, s * 62, 0), [0.06, 0.066, 0.017], PLATE2);
    // 靴子：腳踝、腳掌、鞋頭一片鐵
    const FO = new T(null, ank).at([0, 0, 0], 0, (P.turn || 0) * 0.5 + (s > 0 ? 8 : -26), 0).at([0, 0, 0], -toe, 0, 0);
    S.group(0.03); S.ell(new T(null, ank), [0.055, 0.055, 0.058], BOOT); S.ell(FO.at([0, -0.04, 0.07]), [0.056, 0.05, 0.13], BOOT); S.group(0); for (let j = 0; j < 4; j++) S.ell(FO.at([0, -0.034 - j * 0.004, 0.03 + j * 0.037], 14, 0, 0), [0.066 - j * 0.002, 0.056 - j * 0.004, 0.036], j & 1 ? PLATE2 : PLATE); S.ell(FO.at([0, -0.042, 0.17]), [0.055, 0.04, 0.046], PLATE);
  }
  // ================================================================ 骨盆、腰、腰帶、衣襬（前面左右各一片貼著大腿，後面一片）
  S.group(0.04); S.ell(pelvis.at([0, 0, 0]), [0.17, 0.125, 0.125], MAIL); S.ell(pelvis.at([0, 0.17, 0]), [0.15, 0.2, 0.115], MAIL);
  for (let j = 0; j < 3; j++) { const ry = 0.066 - j * 0.046, r0 = 0.127 + j * 0.011; S.group(0); S.sdf(pelvis.at([0, ry, 0.002]), (x, y, z) => Math.max(Math.abs(hy(x / 1.28, z) - r0 + y * 0.34) - 0.008, Math.abs(y) - 0.03), 0.24, j & 1 ? PLATE2 : PLATE, 0.7); S.sdf(pelvis.at([0, ry - 0.027, 0.002]), (x, y, z) => hy(hy(x / 1.28, z) - r0 - 0.012, y) - 0.0062, 0.24, TRIM, 0.7); }
  for (let j = 0; j < 2; j++) { S.group(0); S.sdf(pelvis.at([0, 0.165 + j * 0.05, 0.004]), (x, y, z) => Math.max(Math.abs(hy(x / 1.3, z) - 0.124 - j * 0.006 - y * 0.2) - 0.007, Math.abs(y) - 0.032), 0.22, j & 1 ? PLATE : PLATE2, 0.7); }      // 胸甲下面兩片腹甲
  S.group(0); S.sdf(pelvis.at([0, 0.105, 0]), (x, y, z) => Math.max(hy(x / 1.3, z) - 0.112, Math.abs(y) - 0.024), 0.19, LEATHER, 0.7); S.box(pelvis.at([0, 0.105, 0.112]), [0.026, 0.021, 0.009], 0.005, TRIM);
  const sk = P.skirt || 0, SKIRT = S.mat({ a: 0.3, s: 0.06, p: 6, b: 0.008, tex: (x, y, z, q) => { const g = n3(x * 90, y * 90, z * 90), hem = y < -q.y + 0.012 ? 1 : 0; tex(g * 0.05 + hem * 0.4, (0.94 + g * 0.1) * (hem ? 1.9 : 1)); } });      // 衣襬：下緣一道亮一點的滾邊
  for (const s of [1, -1]) {
    const q = thighs[s > 0 ? 0 : 1], y = [-q.td[0], -q.td[1], -q.td[2]], FR = along(q.hip, y, cross(y, q.ft)), sw = 2.6 + 2.4 * Math.sin(sk + (s > 0 ? 0 : 1.3));
    for (let j = 0; j < 3; j++) { S.group(0); S.box(FR.at([s * 0.02, 0.0 - j * 0.066, 0.128 - j * 0.002], sw * 0.35 - 4, 0, 0).at([0, -0.05, 0]), [0.1 - j * 0.008, 0.045, 0.011], 0.01, j & 1 ? PLATE2 : PLATE, 3.4); S.box(FR.at([s * 0.02, -0.0 - j * 0.066, 0.133 - j * 0.002], sw * 0.35 - 4, 0, 0).at([0, -0.092, 0]), [0.1 - j * 0.008, 0.007, 0.012], 0.006, TRIM, 3.4); }      // 護腿甲：三片疊下來，各有一道亮邊
  }
  { const bk = P.back || 0, sw = 2.2 + 2.2 * Math.sin(sk + 2.4); S.group(0); S.box(pelvis.at([0, 0.0, -0.13], bk + sw, 180, 0).at([0, -0.23, 0]), [0.19, 0.23, 0.011], 0.01, SKIRT, 2.4); }

  // ================================================================ 軀幹：制服外套、素面的胸甲、肩上一道橫的肩片、立領
  const CHESTM = S.mat({ a: 0.95, s: 0.7, p: 30, b: 0.008, tex: (x, y, z) => {
    const g = n3(x * 9 + 1, y * 70, z * 9), a = fbm(x * 7 + 1, y * 7, z * 7), ax = Math.abs(x); let h = g * 0.14 + a * 0.2, al = 0.9 + a * 0.16 + g * 0.05;
    if (z > 0 && Math.abs(y - 0.128 + ax * 0.5) < 0.004 && ax < 0.17) { h -= 1; al *= 0.4; } else if (y < -0.111) { h += 0.6; al *= 1.2; }      // 兩道接縫：石頭下面一道直的、上面一道往兩肩斜下去的
    tex(h, al); } });
  const BP = chest.at([0, 0.03, 0.012], -4, 0, 0), bz = 0.168 + br * 0.008;
  S.group(0.03); S.ell(chest.at([0, 0.0, 0]), [0.18, 0.2, 0.125], MAIL);
  S.group(0); S.sdf(BP, (x, y, z) => { const k = 1 - 0.2 * smooth(0.06, -0.125, y), kz = z > 0 ? 0.024 * Math.max(0, 1 - Math.abs(x) / 0.11) : 0; return Math.max(ellD(x / k, y, z - kz, 0.222 + br * 0.004, 0.19, bz) * k, -0.125 - y); }, 0.28, CHESTM, 0.7);
  S.group(0.02); S.ell(chest.at([0, 0.17, -0.005]), [0.215, 0.075, 0.125], PLATE2);
  S.group(0); S.cone(chest.p([0, 0.2, 0]), chest.p([0, 0.3, 0.005]), 0.05, 0.048, DARK); S.sdf(chest.at([0, 0.245, 0.0], -4, 0, 0), (x, y, z) => Math.max(Math.abs(hy(x, z) - 0.088 + y * 0.28) - 0.011, Math.abs(y + (z < 0 ? 0 : z * 0.12)) - 0.05), 0.16, PLATE, 0.75);
  S.sdf(chest.at([0, 0.292, 0.0], -4, 0, 0), (x, y, z) => hy(hy(x, z) - 0.078, y + (z < 0 ? 0 : z * 0.12)) - 0.0085, 0.12, TRIM, 0.8); S.sdf(chest.at([0, 0.205, 0.004], -6, 0, 0), (x, y, z) => Math.max(Math.abs(hy(x / 1.15, z) - 0.112 + y * 0.9) - 0.01, Math.abs(y) - 0.026), 0.2, PLATE2, 0.6);      // 護喉：兩層
  // 胸口的月長石：一圈素的鐵框，石頭微微鼓出來
  { const sy = 0.035, szz = bz * Math.sqrt(1 - (sy / 0.19) * (sy / 0.19)) + 0.02; S.group(0); S.ell(BP.at([0, sy, szz + 0.01], -8, 0, 0), [0.055, 0.064, 0.014], TRIM); const c = BP.at([0, sy, szz + 0.021], -8, 0, 0); S.ell(c, [0.036, 0.044, 0.015], STONEC); I.stoneC = c.p([0, 0, 0.015]); }

  // ================================================================ 頭：全罩的鋼盔，額頭一條亮的護額（正中間一點月光），臉上一整片閉合的面甲（不露臉）
  const hd = P.head || {}, H = chest.at([0, 0.4, 0.01], hd.pitch || 0, hd.yaw || 0, hd.roll || 0), HS = 1.12, big = (fn) => (x, y, z) => fn(x / HS, y / HS, z / HS) * HS, bigT = (fn) => (x, y, z) => fn(x / HS, y / HS, z / HS);      // 頭比照真人放大一成多，遠遠看才認得出面甲
  // 面甲：一整片鋼，中間一道稜線、兩頰往後收，稜線兩邊各一道往外上揚的眼縫，後面全黑——看不到臉（使用者指定：動畫不露臉）
  const sy = (ax) => 0.0165 + ax * 0.13, slit = (x, y) => { const ax = Math.abs(x); return ax > 0.0075 && ax < 0.066 && Math.abs(y - sy(ax)) < 0.0068 * (1 - 0.35 * smooth(0.04, 0.066, ax)); };
  const MASK = S.mat({ a: 1, s: 0.7, p: 26, b: 0.005, tex: bigT((x, y, z) => {
    const ax = Math.abs(x), g = n3(x * 9 + 2, y * 90, z * 9), cut = z > 0.01 && slit(x, y), seam = z > 0.01 && Math.abs(y + 0.04 - ax * 0.55) < 0.0017 && ax > 0.006, vent = z > 0.03 && ax > 0.02 && ax < 0.045 && y < -0.055 && y > -0.088 && Math.abs(((y + 0.1) / 0.0105) % 1 - 0.5) < 0.17, lip = z > 0.01 && !cut && Math.abs(y - sy(ax)) < 0.0098 && ax < 0.07;
    tex(g * 0.25 - (cut ? 1 : 0) + (lip ? 0.5 : 0), cut ? 0.01 : vent || seam ? 0.25 : 1 + g * 0.1 + (lip ? 0.05 : 0)); }) });
  const HELM = S.mat({ a: 0.95, s: 0.8, p: 30, b: 0.005, tex: bigT((x, y, z) => { const a = fbm(x * 20, y * 20, z * 20), seam = Math.abs(Math.abs(x) - 0.03 - (z + 0.05) * 0.12) < 0.0022 && y > 0.06; tex(a * 0.15 - (seam ? 0.8 : 0), (0.92 + a * 0.12) * (seam ? 0.45 : 1)); }) });
  const BAND = S.mat({ a: 1, s: 1.4, p: 26, b: 0.004, tex: bigT((x, y, z) => { const dot = z > 0 && hy(x, y - 0.052) < 0.0062 ? 1 : 0, ed = Math.abs(y - 0.052) > 0.0095 ? 1 : 0; tex(ed * 0.4 - dot * 0.3, dot ? 1.2 : 0.8 + ed * 0.3, dot && lu > 0.05 ? 0.75 * lu : 0); }) });
  const skull = (x, y, z) => ellD(x, y - 0.046, z + 0.012, 0.076, 0.095, 0.097);
  S.group(0); S.sdf(H, big((x, y, z) => { { const q = hy3(x, y, z) - 0.17; if (q > 0.05) return q; } const ax = Math.abs(x);
    let d = smin(ellD(x, y - 0.03, z + 0.004, 0.08, 0.1, 0.1), ellD(x, y + 0.045, z - 0.018, 0.061, 0.078, 0.073), 0.05);      // 罩住整個頭的前面和兩頰
    d = smax(d, (z + ax * 0.5 - 0.1085 + Math.max(0, -y - 0.03) * 0.2) * 0.89, 0.006);                                         // 正面兩片斜面，中間折出一道稜線
    return smax(d, slit(x, y) && z > 0.02 ? 0.006 - Math.min(0.0068 - Math.abs(y - sy(ax)), 0.006) * 0.4 + d * 0.2 : -1, 0.002); }), 0.24, MASK, 0.7);
  // 鋼盔：整個罩住頭，頭頂一道從前到後的盔脊，後面一路包到後頸，下緣往外翻
  S.sdf(H, big((x, y, z) => { { const q = hy3(x, y - 0.03, z) - 0.19; if (q > 0.05) return q; }
    const r = hy(y - 0.05, z + 0.014), comb = Math.max(Math.abs(x) - 0.0065 + Math.max(0, r - 0.112) * 0.25, r - 0.1245 + Math.max(0, 0.02 - y) * 0.6), d = smin(ellD(x, y - 0.05, z + 0.014, 0.092, 0.108, 0.113), comb, 0.012), flare = ellD(x, y + 0.055, z + 0.034, 0.094, 0.06, 0.1);
    return smax(smin(d, flare, 0.03), (0.055 + (z - 0.045) * 1.5 - y) / 1.8, 0.006); }), 0.26, HELM, 0.7);
  // 護額：貼著額頭繞一圈的一條鋼帶，後半圈壓在頭髮上
  S.sdf(H, big((x, y, z) => { { const q = hy3(x, y, z) - 0.16; if (q > 0.05) return q; } const yy = y - 0.052 + (z < 0 ? z * 0.12 : 0); return Math.max(Math.abs(skull(x, y, z) - 0.0105) - 0.0035, Math.abs(yy) - 0.0135); }), 0.2, BAND, 0.8);

  // ================================================================ 盾：切角的制式盾（八邊形），微微往後彎；一圈亮邊，正中間一顆月長石，外面一圈細的刻線、上下各一道直線
  const shT = new T(null, P.sh.p).at([0, 0, 0], P.sh.ax || 0, P.sh.ay || 0, P.sh.az || 0), grip = shT.p(GRIP);
  const oct = (x, y) => { const ax = Math.abs(x), ay = Math.abs(y); return Math.max(ax - SH[0], ay - SH[1], (ax + ay - (SH[0] + SH[1] - SHC)) * 0.7071); };
  const SHM = S.mat({ a: 0.84, s: 0.5, p: 24, b: 0.01, tex: (x, y, z) => {
    const ed = -oct(x, y), rim = 1 - smooth(0.02, 0.027, ed), g = fbm(x * 6 + 3, y * 6, 2), b = n3(x * 80, y * 7, 3), r = hy(x, y), cut = z > -0.01 && !rim && (Math.abs(r - 0.112) < 0.0045 || (Math.abs(x) < 0.004 && Math.abs(y) > 0.112)) ? 1 : 0;
    tex(rim * 1.2 + g * 0.3 + b * 0.1 - cut, (0.84 + g * 0.2 + rim * 0.36) * (cut ? 0.36 : 1)); } });
  S.group(0); S.sdf(shT, (x, y, z) => Math.max(oct(x, y) * 0.9, Math.abs(z + SHB * x * x) - 0.022) * 0.9, Math.hypot(SH[0], SH[1]) + 0.06, SHM, 0.8);
  S.ell(shT.at([0, 0, 0.024]), [0.084, 0.084, 0.014], TRIM); { const c = shT.at([0, 0, 0.034]); S.ell(c, [0.06, 0.06, 0.02], STONES); I.stoneS = c.p([0, 0, 0.02]); }

  // ================================================================ 手臂：外套的袖子、手肘一片、前臂的護甲、手套；肩甲一片，跟著手臂抬起來
  const SWT = swordT(), Rh = P.R || { p: SWT.p([0, 1.05, 0]), d: swordAxis() }, rd = norm3(Rh.d || swordAxis());
  I.hand = Rh.p; I.shoulder = F.shoulder;
  for (const s of [1, -1]) {
    const a = F.shoulder[s > 0 ? 0 : 1], h = s > 0 ? grip : Rh.p, el = knee(a, h, UPPER, FORE, s > 0 ? dirOf(chest, [0.7, -0.6, -0.5]) : (Rh.pole || dirOf(chest, [-1, -0.4, -0.6]))), ad = norm3(sub(el, a)), fd = norm3(sub(h, el)), wr = add3(h, fd, -0.035);
    S.group(0.025); S.ell(new T(chest.R, a), [0.075, 0.075, 0.08], MAIL); S.cone(a, el, 0.064, 0.055, MAIL); S.group(0.01); S.cone(lerp3(a, el, 0.3), lerp3(a, el, 0.82), 0.074, 0.066, PLATE); S.group(0); S.cone(lerp3(a, el, 0.79), lerp3(a, el, 0.84), 0.071, 0.07, TRIM);
    S.group(0.014); S.cone(lerp3(el, wr, 0.16), lerp3(el, wr, 0.5), 0.063, 0.065, PLATE); S.cone(lerp3(el, wr, 0.5), wr, 0.065, 0.05, PLATE); S.group(0); S.cone(lerp3(el, wr, 0.9), add3(wr, fd, 0.012), 0.058, 0.062, TRIM); S.ell(new T(null, add3(el, ad, 0.008)), [0.064, 0.064, 0.064], PLATE); { const fo = norm3(sub(el, lerp3(a, h, 0.5))); S.ell(along(add3(el, fo, 0.05), fo, cross(ad, fo)), [0.05, 0.028, 0.05], TRIM); }      // 護肘：往外一個尖
    const u = norm3([up[0] - ad[0] * 0.75, up[1] - ad[1] * 0.75, up[2] - ad[2] * 0.75]), PF = along(add3(add3(a, u, 0.018), dirOf(chest, [s, 0, 0]), 0.012), u, dirOf(chest, [1, 0, 0.001]));
    { const rs = 1 - clamp((dot(ad, up) + 1) / 1.5), L3 = PF.at([s * (0.03 + 0.05 * rs), -0.062 - 0.05 * rs, 0], 0, 0, s * (-20 - 34 * rs)), lo = PF.at([s * (0.018 + 0.04 * rs), -0.02 - 0.036 * rs, 0], 0, 0, s * (-10 - 26 * rs)), hi = PF.at([s * 0.002, 0.018, 0], 0, 0, s * -10); S.group(0);      // 肩甲：三層大甲片疊下來，每一層下緣一道亮邊；最上面一道立起來的護頸板
      S.ell(L3, [0.1, 0.064, 0.108], PLATE2, -0.012); S.ell(L3, [0.105, 0.019, 0.113], TRIM, -0.012); S.ell(lo, [0.118, 0.07, 0.124], PLATE, -0.01); S.ell(lo, [0.123, 0.02, 0.129], TRIM, -0.01); S.ell(hi, [0.136, 0.078, 0.138], PLATE, -0.006); S.ell(hi, [0.141, 0.021, 0.143], TRIM, -0.006);
      S.box(hi.at([s * -0.056, 0.07, 0.0], 0, 0, s * 16), [0.009, 0.04, 0.085], 0.008, PLATE, 0); }
    // 手：一個握起來的拳頭，四根手指繞過握著的東西
    if (s > 0) { S.group(0.01); S.ell(new T(null, h), [0.047, 0.047, 0.047], PLATE2); }
    else { const HF = along(h, rd, fd); S.group(0.012); S.box(HF.at([-0.012, 0, -0.004]), [0.038, 0.046, 0.036], 0.016, PLATE2); for (let j = 0; j < 4; j++) S.cone(HF.p([-0.036, -0.03 + j * 0.02, 0.02]), HF.p([0.03, -0.03 + j * 0.02, 0.03]), 0.0145, 0.0125, PLATE); }
  }

  // ================================================================ 單手劍：插在地上。直刃、中間一道血槽、一字護手、圓的劍首
  if (P.sword !== false) {
    const BL = SWORD.blade, STEEL = S.mat({ a: 0.5, s: 1.1, p: 14, b: 0.006, tex: (x, y, z) => { const a = fbm(x * 9, y * 5, z * 9), f = Math.abs(x) < 0.006 && y > 0.2 && y < BL - 0.03 ? 1 : 0, ed = smooth(0.012, 0.022, Math.abs(x)); tex(-f * 1.2 + a * 0.4, 0.74 + a * 0.26 + ed * 0.4 - f * 0.4); } });
    S.group(0); S.sdf(SWT, (x, y, z) => { const w = 0.026 * (y < 0.16 ? Math.pow(Math.max(0.001, y / 0.16), 0.8) : 1) * (0.88 + 0.12 * y / BL), t = 0.0062 * (1 - 0.72 * smooth(w * 0.3, w, Math.abs(x))) + 0.0012; return Math.max((Math.abs(x) - w) * 0.8, Math.abs(z) - t, -y, y - BL); }, BL + 0.05, STEEL, 0.6);
    S.group(0.008); S.cone(SWT.p([-0.085, BL + 0.008, 0]), SWT.p([0.085, BL + 0.008, 0]), 0.0115, 0.0115, STEELD); S.ell(SWT.at([0, BL + 0.008, 0]), [0.024, 0.02, 0.018], STEELD);
    S.group(0); S.cone(SWT.p([0, BL + 0.03, 0]), SWT.p([0, BL + 0.14, 0]), 0.014, 0.0125, LEATHER); S.ell(SWT.at([0, BL + 0.17, 0]), [0.025, 0.025, 0.021], STEELD);
  }

  // ================================================================ 長槍：後半截（握的地方纏皮）、一個鉸鏈、前半截＋槍刃。fold = 1 時前半截折回來貼著後半截
  const sp = P.spear; I.tip = null;
  if (sp) {
    const onBack = !!sp.back, fold = onBack ? 1 : (sp.fold || 0), d = onBack ? norm3(dirOf(chest, BACKDIR)) : norm3(sp.d), g = onBack ? chest.p(BACKGRIP) : Rh.p, u = ortho(onBack ? dirOf(chest, [1, 0.5, 0]) : (sp.side || [-0.5, 1, 0]), d), on = onBack ? BACKON : (sp.grip === undefined ? SP.grip : sp.grip);
    const off = 0.0175 * smooth(0, 0.4, fold), th = fold * Math.PI, d2 = norm3([d[0] * Math.cos(th) + u[0] * Math.sin(th), d[1] * Math.cos(th) + u[1] * Math.sin(th), d[2] * Math.cos(th) + u[2] * Math.sin(th)]);
    const butt = add3(add3(g, d, -on), u, -off), hr = add3(add3(g, d, SP.rear - on), u, -off), hf = add3(hr, u, off * 2), end = add3(hf, d2, SP.shaft), gl = sp.glow || 0;
    const BLADE = S.mat({ a: 0.52, s: 1.1, p: 14, b: 0.004, tex: (x, y, z) => { const r = smooth(0.004, 0.012, Math.abs(x)); tex(-r * 0.3, 0.78 + r * 0.3, gl * (0.45 + 0.4 * r)); } });
    S.group(0); S.cone(butt, hr, 0.0135, 0.0135, SHAFT); S.cone(add3(butt, d, SP.grip - 0.13), add3(butt, d, SP.grip + 0.1), 0.0185, 0.0185, LEATHER); S.ell(new T(null, butt), [0.02, 0.02, 0.02], STEELD);
    S.group(0.006); S.ell(new T(null, lerp3(hr, hf, 0.5)), [0.03, 0.03, 0.03], TRIM); S.cone(add3(hr, d, -0.06), hr, 0.019, 0.021, STEELD); S.cone(hf, add3(hf, d2, 0.06), 0.021, 0.019, STEELD);
    S.group(0); S.cone(hf, end, 0.0135, 0.0125, SHAFT); S.cone(end, add3(end, d2, 0.07), 0.021, 0.012, STEELD);
    S.box(along(add3(end, d2, 0.05 + SP.blade / 2), [-d2[0], -d2[1], -d2[2]], u), [0.027, SP.blade / 2, 0.0065], 0.004, BLADE, 0, 0.93);
    I.tip = add3(end, d2, 0.05 + SP.blade); I.hinge = hr;
    if (onBack) { S.group(0); S.box(chest.at(lerp3(BACK0, BACK1, 0.6)).at([0, 0, 0.022]), [0.04, 0.03, 0.02], 0.008, PLATE2); }      // 背上的扣座
  }
  const gl = (f, p) => f.p(p); I.shine = { brow: gl(H, [-0.02, 0.17, 0.07]), paulR: gl(chest, [-0.34, 0.2, 0.05]), paulL: gl(chest, [0.31, 0.24, 0.05]), chest: gl(chest, [-0.14, 0.07, 0.15]), rim: gl(shT, [0.13, 0.36, 0.03]), low: gl(shT, [0.19, -0.28, 0.03]), kneeR: I.knee[1], kneeL: add3(I.knee[0], [0.07, 0, 0.05]) };      // lunarknight.js 的閃光找這幾個地方附近最亮的一點
  I.chest = chest; I.head = H; I.shield = shT; S.info = I; return S;
}
module.exports = { body, frames, swordAt, swordAxis, BACKDIR, BACKGRIP, GRIP, REACH, SWORD, SP };
