'use strict';
/*
 * 獵犬（正子腦步兵戰車 A-01）的立體車身（只在製作時用）。造型是自己設計的，照對戰中的樣子重新畫成平視：
 * 深灰色裝甲的履帶式步兵戰車——又低又寬的車體、斜面的車頭、每邊六個路輪和一片側裙、砲塔在車體中後段；砲塔上一門長的 35mm 自動砲，
 * 左邊掛一個四聯裝的飛彈莢艙，前面兩側各三管煙霧彈發射管；車頭兩角是綠色的識別燈（旁邊是白的車頭燈），車身側面漆著白色的狼頭和「A-01」；
 * 車尾是一片往下放的斜坡門，門裡是後艙：兩排面對面的座位，全是空的，天花板一條綠色的燈。
 *
 * 單位公尺。車身自己的座標：原點在車底正中間的地面上，+z 是車頭、+y 往上、+x 是車的左邊。車長 6.65、寬 3.24、砲塔頂 2.4。
 *
 *   P = { pos [x, z] 在哪裡, yaw 車頭朝哪（0 = 正對 +z，負的 = 往畫面左邊轉）, pitch 點頭幾度（正的 = 車頭往下）, roll, lift 整台往上多少,
 *         turret 砲塔相對車身轉幾度, elev 砲管抬幾度, tread 開了多遠（履帶的紋路和路輪跟著轉）, whip 天線往後甩多少,
 *         ramp 斜坡門放下多少 0～1, cabin 要不要畫後艙裡面, lamps 後艙的燈亮不亮,
 *         ids [左, 右] 車頭兩盞識別燈亮不亮, tail 車尾的識別燈亮不亮 }
 *   body(P, mirror)：mirror = 上下顛倒的那一份（地上積水的倒影）
 *   回傳 Scene，多帶 hull（車身的座標）、ids / heads / tails（識別燈、車頭燈、車尾識別燈在哪裡）、steam（引擎蓋上冒熱氣的地方）、muzzle、door（門口正中間）
 *
 * 車頭燈是白的，料子沒辦法自己發白光，所以在代表色那一層留記號（1.0），hound.js 再把那幾點換成白的。
 */
const E = require('./engine.js'), { Scene, T, mix, smooth, clamp, n3, fbm, tex } = E, TAU = Math.PI * 2;

// 一組平面圍起來的多面體（斜面裝甲）：[朝外的方向, 平面上的一點]
function planes(list) { return list.map(([n, p]) => { const l = Math.hypot(n[0], n[1], n[2]), a = [n[0] / l, n[1] / l, n[2] / l]; return [a[0], a[1], a[2], a[0] * p[0] + a[1] * p[1] + a[2] * p[2]]; }); }
const poly = (pl) => (x, y, z) => { let m = -1e9; for (let i = 0; i < pl.length; i++) { const p = pl[i], v = p[0] * x + p[1] * y + p[2] * z - p[3]; if (v > m) m = v; } return m; };
const face = (pl, x, y, z) => { let m = -1e9, k = 0; for (let i = 0; i < pl.length; i++) { const p = pl[i], v = p[0] * x + p[1] * y + p[2] * z - p[3]; if (v > m) { m = v; k = i; } } return k; };
const HULL = planes([
  [[0, 1, 0], [0, 1.74, 0]],                    // 0 車頂
  [[0, -1, 0], [0, 0.72, 0]],                   // 1 車底（側裙的下緣）
  [[1, 0.2, 0], [1.6, 0.72, 0]],               // 2 左側
  [[-1, 0.2, 0], [-1.6, 0.72, 0]],             // 3 右側
  [[0, 1.8, 0.72], [0, 1.74, 1.55]],            // 4 車頭上面的大斜面
  [[0, -0.35, 0.42], [0, 1.02, 3.35]],          // 5 車頭下面往回收的斜面
  [[0, 0.12, -1], [0, 1.0, -3.3]],              // 6 車尾
  [[0.64, 0.25, 0.72], [1.25, 1.2, 2.9]],       // 7、8 車頭兩個削掉的角
  [[-0.64, 0.25, 0.72], [-1.25, 1.2, 2.9]]
]);
const TUR = planes([
  [[0, 1, 0], [0, 0.66, 0]], [[0, -1, 0], [0, -0.03, 0]],
  [[1, 0.32, 0], [1.08, 0, 0]], [[-1, 0.32, 0], [-1.08, 0, 0]],
  [[0, 0.5, 1], [0, 0, 1.25]],                                               // 4 正面
  [[0.8, 0.35, 0.6], [0.8, 0, 0.95]], [[-0.8, 0.35, 0.6], [-0.8, 0, 0.95]],  // 5、6 前面兩頰
  [[0, 0.15, -1], [0, 0, -1.35]],                                            // 7 後面
  [[0.75, 0.3, -0.6], [0.85, 0, -1.1]], [[-0.75, 0.3, -0.6], [-0.85, 0, -1.1]]
]);
// 後艙：車尾挖進去的一個方盒子
const CAB = { x: 0.88, y0: 0.72, y1: 1.62, z0: -3.7, z1: -0.95 };
const cab = (x, y, z) => Math.max(Math.abs(x) - CAB.x, CAB.y0 - y, y - CAB.y1, z - CAB.z1, CAB.z0 - z);
const hullP = poly(HULL), turP = poly(TUR);

// ---- 漆在車身側面的白色狼頭（朝車頭）和「A-01」
const WOLF = [
  'X.............X',
  'XX...........XX',
  'XXX.........XXX',
  'XXXX.......XXXX',
  'XXXXX.....XXXXX',
  'XXXXXX...XXXXXX',
  'XXXXXXXXXXXXXXX',
  'XXXXXXXXXXXXXXX',
  '.XXXXXXXXXXXXX.',
  'XXX..XXXXX..XXX',
  'XXXX..XXX..XXXX',
  '.XXXXXXXXXXXXX.',
  '..XXXXXXXXXXX..',
  '...XXXXXXXXX...',
  '....XXXXXXX....',
  '....XXX.XXX....',
  '.....XXXXX.....',
  '......XXX......'
];
const FONT = { A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'], '-': ['.....', '.....', '.....', '.XXX.', '.....', '.....', '.....'], 0: ['.XXX.', 'X...X', 'X..XX', 'X.X.X', 'XX..X', 'X...X', '.XXX.'], 1: ['..X..', '.XX..', '..X..', '..X..', '..X..', '..X..', '.XXX.'] };
const WCZ = 0.046, WCY = 0.031, TC = 0.05, W0 = 1.05, TX0 = 0.2, TY0 = 1.25, WY0 = 1.15;      // 狼頭一格多寬多高、字一格多大、各從哪裡開始
function paint(z, y, side) {      // 狼頭是正面的（兩隻尖耳朵、斜的眼睛）；字從外面看是由左到右（左側從車頭往車尾，右側反過來）
  let a = (W0 - z) / WCZ, b = (WY0 + WOLF.length * WCY - y) / WCY; if (a >= 0 && b >= 0 && a < 15 && b < 18) return WOLF[Math.floor(b)][Math.floor(a)] === 'X' ? 1 : 0;
  a = side > 0 ? (TX0 - z) / TC : (z - (TX0 - 26 * TC)) / TC; b = (TY0 + 7 * TC - y) / TC; if (a < 0 || b < 0 || b >= 7) return 0; const i = Math.floor(a / 7), c = 'A-01'[i]; if (!c || a - i * 7 >= 5) return 0; return FONT[c][Math.floor(b)][Math.floor(a - i * 7)] === 'X' ? 1 : 0;
}

// ---- 履帶繞的路線（側面看：z、y），八段
const LOOP = [[-2.45, 0.045], [2.0, 0.045], [2.884, 0.393], [3.085, 0.627], [2.976, 0.914], [2.727, 0.985], [-2.95, 0.925], [-3.23, 0.69], [-3.11, 0.407]];
function loop2(z, y) { let m = 1e9; for (let i = 0; i < LOOP.length; i++) { const a = LOOP[i], b = LOOP[(i + 1) % LOOP.length], dz = b[0] - a[0], dy = b[1] - a[1], k = clamp(((z - a[0]) * dz + (y - a[1]) * dy) / (dz * dz + dy * dy)), ez = z - a[0] - dz * k, ey = y - a[1] - dy * k, d = ez * ez + ey * ey; if (d < m) m = d; } return Math.sqrt(m); }
const WZ0 = -2.35, WSP = 0.85, WY = 0.39, WR = 0.3;      // 路輪：第一個在哪、間隔、軸多高、半徑
const wheelAt = (z) => WZ0 + Math.max(0, Math.min(5, Math.round((z - WZ0) / WSP))) * WSP;

function body(P, mirror) {
  const S = new Scene(), tread = P.tread || 0;
  // ================================================================ 料子
  const wear = (x, y, z, k) => fbm(x * k + 3, y * k, z * k + 1);
  // 裝甲：雨水打濕的深灰。接縫、鉚釘、引擎蓋的百葉、駕駛艙蓋、側面的狼頭和編號
  const ARMOR = S.mat({ a: 0.35, s: 0.32, p: 16, b: 0.012, snow: 0, tex: (x, y, z) => {
    if (cab(x, y, z) > -0.06 && cab(x, y, z) < 0.03) {      // 後艙裡面：淺色的漆；地板是防滑的條紋，牆上一道腰線
      const fl = y < CAB.y0 + 0.04, rib = fl ? smooth(0.3, 0.5, Math.abs(((z * 9 + Math.abs(x) * 9) % 1 + 1) % 1 - 0.5) * 2) : 0, band = !fl && Math.abs(y - 1.18) < 0.012 ? 1 : 0, g = n3(x * 30, y * 30, z * 30), hatch = 0;
      tex(rib * 0.6 - band - hatch, (fl ? 0.9 + rib * 0.5 : 0.95) * (0.92 + g * 0.16) * (1 - band * 0.45) * (1 - hatch * 0.5)); return;
    }
    const f = face(HULL, x, y, z), g = wear(x, y, z, 3), st = Math.pow(n3(x * 9 + 2, y * 2.2, z * 9), 5); let h = g * 0.5, a = 0.86 + g * 0.3 - st * 0.35;
    if (f === 2 || f === 3) {
      const skirt = y < 1.12, u = (z + 3.3) / 0.955, du = Math.abs(u - Math.round(u)) * 0.955, seam = skirt && du < 0.014 && z > -3.1 && z < 2.9 ? 1 : 0, line = Math.abs(y - 1.12) < 0.012 ? 1 : 0;
      const bolt = skirt && (Math.abs(y - 1.04) < 0.018 || Math.abs(y - 0.79) < 0.018) && Math.abs(du - 0.09) < 0.018 ? 1 : 0;
      h += -(seam + line) * 1.6 + bolt * 1.2; a *= 1 - (seam + line) * 0.5; if (skirt) a *= 0.9 - smooth(0.95, 0.72, y) * 0.22;      // 側裙下緣濺了泥
      if (!skirt) { const p = paint(z, y, f === 2 ? 1 : -1); if (p) { a = 2.9 + g * 0.5 - st; h += 0.2; } }
      if (f === 3 && !skirt && z > 1.3 && z < 2.3 && y > 1.2 && y < 1.6) { const l = Math.abs(((y * 16) % 1) - 0.5) < 0.2 ? 1 : 0; h -= l * 1.4; a *= 1 - l * 0.6; }      // 右邊的排氣百葉
    } else if (f === 4) {
      const zz = z, grille = x < -0.18 && x > -1.18 && zz > 1.85 && zz < 2.75, l = grille && Math.abs(((zz * 11) % 1) - 0.5) < 0.22 ? 1 : 0, edge = grille && (Math.abs(x + 0.18) < 0.014 || Math.abs(x + 1.18) < 0.014) ? 1 : 0;
      const hd = Math.max(Math.abs(x - 0.68) / 0.36, Math.abs(zz - 2.2) / 0.34), hatch = Math.abs(hd - 1) < 0.045 ? 1 : 0, mid = Math.abs(zz - 1.72) < 0.012 ? 1 : 0;
      h += -(l + edge) * 1.6 - hatch * 1.4 - mid; a *= (1 - l * 0.62) * (1 - hatch * 0.5) * (1 - mid * 0.4) * (1 - edge * 0.4);
    } else if (f === 0) {
      const ln = Math.abs(z - 0.9) < 0.012 || Math.abs(z + 1.9) < 0.012 || (z < -1.9 && Math.abs(Math.abs(x) - 0.62) < 0.012) ? 1 : 0; h -= ln * 1.4; a *= 1 - ln * 0.45;
    } else if (f === 6) {
      const fr = Math.abs(Math.max(Math.abs(x) / 0.98, Math.abs(y - 1.17) / 0.52) - 1) < 0.02 ? 1 : 0, box = Math.abs(x) > 1.02 && Math.abs(Math.max((Math.abs(x) - 1.26) / 0.2, Math.abs(y - 1.2) / 0.36) - 1) < 0.06 ? 1 : 0; h -= (fr + box) * 1.5; a *= 1 - (fr + box) * 0.45;
    }
    tex(h, a);
  } });
  const TURM = S.mat({ a: 0.38, s: 0.32, p: 16, b: 0.012, snow: 0, tex: (x, y, z) => {
    const f = face(TUR, x, y, z), g = wear(x, y, z, 3.4), st = Math.pow(n3(x * 9 + 5, y * 2.4, z * 9), 5); let h = g * 0.5, a = 0.86 + g * 0.3 - st * 0.3;
    if (f === 0) { const ln = Math.abs(z + 0.75) < 0.012 || Math.abs(x) < 0.01 && z < -0.75 ? 1 : 0; h -= ln * 1.4; a *= 1 - ln * 0.45; }
    if (f === 2 || f === 3) { const ln = Math.abs(z - 0.25) < 0.012 || Math.abs(y - 0.1) < 0.01 ? 1 : 0; h -= ln * 1.2; a *= 1 - ln * 0.4; }
    tex(h, a);
  } });
  const PLATE = S.mat({ a: 0.3, s: 0.5, p: 16, b: 0.01, snow: 0, tex: (x, y, z) => { const g = wear(x, y, z, 5); tex(g * 0.5, 0.86 + g * 0.3); } }), DARK = S.mat({ a: 0.1, s: 0.2, p: 10, snow: 0 });
  const GUN = S.mat({ a: 0.15, s: 0.9, p: 26, b: 0.006, snow: 0, tex: (x, y, z) => { const r = Math.abs(((y * 7.5) % 1 + 1) % 1 - 0.5) < 0.06 ? 1 : 0; tex(-r, 1 - r * 0.3); } });
  const BRAKE = S.mat({ a: 0.14, s: 0.8, p: 22, b: 0.01, snow: 0, tex: (x, y, z) => { const sl = Math.abs(((y * 14) % 1 + 1) % 1 - 0.5) < 0.2 && Math.abs(Math.atan2(x, z) % 1.57) > 0.4 ? 1 : 0; tex(-sl * 2, 1 - sl * 0.85); } });
  const GLASS = S.mat({ a: 0.03, s: 1.4, p: 46, snow: 0 }), RUBBER = S.mat({ a: 0.07, s: 0.12, p: 8, snow: 0 });
  // 履帶：一節一節的鐵板（跟著開了多遠往後跑）
  const TRACK = S.mat({ a: 0.2, s: 0.5, p: 12, b: 0.018, snow: 0, tex: (x, y, z) => {
    const a = y < 0.12 ? -z : z > 1.9 ? -2.0 - (y - 0.045) * 1.32 : z < -2.4 ? 2.45 + (y - 0.045) * 1.2 : z, u = ((a - (y > 0.8 ? -tread : tread)) / 0.16 % 1 + 1) % 1, bar = smooth(0.1, 0.22, u) * smooth(0.72, 0.6, u), mid = Math.abs(x) < 0.05 ? 0.4 : 1;
    tex(bar * mid * 1.2 + n3(x * 20, y * 20, z * 20) * 0.3, 0.55 + bar * mid * 0.9);
  } });
  // 路輪：橡膠的胎圈、鋼的輪盤、六顆螺絲、輪軸蓋。跟著開了多遠轉
  const WHEEL = S.mat({ a: 0.34, s: 0.4, p: 12, b: 0.014, snow: 0, tex: (x, y, z) => {
    let cz = wheelAt(z), cy = WY, R = WR; if (z > 2.3) { cz = 2.78; cy = 0.68; R = 0.26; } else if (z < -2.62) { cz = -2.95; cy = 0.64; R = 0.24; }
    const dz = z - cz, dy = y - cy, r = Math.hypot(dz, dy) / R, an = Math.atan2(dy, dz) + tread / R * (mirror ? -1 : 1), tire = r > 0.8 ? 1 : 0, hub = r < 0.26 ? 1 : 0, bolt = Math.abs(r - 0.5) < 0.085 && Math.abs(((an / TAU * 6) % 1 + 1) % 1 - 0.5) < 0.16 ? 1 : 0, hole = R < 0.28 && Math.abs(r - 0.6) < 0.12 && Math.abs(((an / TAU * 5) % 1 + 1) % 1 - 0.5) < 0.2 ? 1 : 0;
    tex(tire * -0.4 + hub * 0.8 + bolt * 0.9 - hole * 1.5 + smooth(0.74, 0.8, r) * -0.6, tire ? 0.32 : hole ? 0.25 : 0.9 + hub * 0.25 + bolt * 0.4 - smooth(0.5, 0.8, r) * 0.2);
  } });
  const POD = S.mat({ a: 0.26, s: 0.4, p: 14, b: 0.012, snow: 0, tex: (x, y, z) => {      // 飛彈莢艙：正面四個發射口
    if (z > 0.5) { const hx = Math.abs(x) - 0.095, hy = Math.abs(y) - 0.09, r = Math.hypot(hx, hy), o = r < 0.07 ? 1 : 0, ring = Math.abs(r - 0.078) < 0.012 ? 1 : 0; tex(-o * 2 + ring, o ? 0.12 : 0.95 + ring * 0.5); return; }
    const band = Math.abs(z - 0.25) < 0.02 || Math.abs(z + 0.3) < 0.02 ? 1 : 0, g = wear(x, y, z, 6); tex(g * 0.4 - band, (0.85 + g * 0.3) * (1 - band * 0.4));
  } });
  const SEAT = S.mat({ a: 0.9, s: 0.05, p: 6, b: 0.012, snow: 0, tex: (x, y, z) => { const q = Math.sin(z * 52) * Math.sin(x * 52), g = n3(x * 60, y * 60, z * 60), belt = Math.abs(z - 0.07) < 0.022 ? 1 : 0, bk = Math.abs(x) < 0.04 && Math.abs(z - 0.07) < 0.05 ? 1 : 0; tex(q * 0.5 + g * 0.3 + belt, (0.86 + q * 0.08 + g * 0.14) * (bk ? 1.8 : belt ? 0.4 : 1)); } });      // 椅墊上橫著一條沒扣的安全帶
  // 椅背：兩條垂著的安全帶、一個扣環——沒有人坐
  const BACK = S.mat({ a: 0.95, s: 0.05, p: 6, b: 0.012, snow: 0, tex: (x, y, z) => { const st = Math.abs(Math.abs(z) - 0.1) < 0.028 ? 1 : 0, bk = Math.abs(z) < 0.045 && Math.abs(y + 0.1) < 0.035 ? 1 : 0, g = n3(x * 60, y * 60, z * 60); tex(st * 0.8 + bk, (0.8 + g * 0.14) * (st ? 0.42 : 1) * (bk ? 2.0 : 1)); } });
  const BENCH = S.mat({ a: 0.09, s: 0.2, p: 10, snow: 0 }), TREAD = S.mat({ a: 0.3, s: 0.4, p: 14, b: 0.02, snow: 0, tex: (x, y, z) => {      // 斜坡門：朝裡的那一面是一條一條的防滑紋，朝外的那一面是裝甲、一個小窗
    if (z > 0) { const r = smooth(0.25, 0.45, Math.abs(((y * 10) % 1 + 1) % 1 - 0.5) * 2), ed = Math.abs(x) > 0.86 ? 1 : 0; tex(r * (1 - ed), (0.8 + r * 0.5) * (1 + ed * 0.2)); return; }
    const win = Math.max(Math.abs(x) / 0.13, Math.abs(y - 0.22) / 0.07), w = win < 1 ? 1 : 0, fr = Math.abs(win - 1.25) < 0.2 ? 1 : 0, hd = Math.abs(Math.abs(x) - 0.5) < 0.07 && Math.abs(y + 0.12) < 0.015 ? 1 : 0, g = wear(x, y, z, 4); tex(g * 0.5 + fr + hd - w * 1.5, (0.62 + g * 0.2) * (w ? 0.12 : 1) * (1 + fr * 0.3 + hd * 0.5));
  } });
  const RACK = S.mat({ a: 0.16, s: 0.25, p: 10, b: 0.02, snow: 0, tex: (x, y, z) => { const v = Math.abs(((x * 5) % 1 + 1) % 1 - 0.5) < 0.07 ? 1 : 0, h = Math.abs(Math.abs(y) - 0.1) < 0.02 ? 1 : 0, k = Math.max(v, h); tex(k, 0.75 + k * 0.9); } });      // 砲塔後面的置物架：一格一格的鐵條
  const GREEN = S.mat({ em: 0.74, snow: 0 }), CORE = S.mat({ em: 1, snow: 0 }), LAMP = S.mat({ em: 1, snow: 0 }), OFF = S.mat({ a: 0.05, s: 0.8, p: 30, snow: 0 }), HEAD = S.mat({ em: 1, snow: 0 }), WHIP = S.mat({ a: 0.1, s: 0.3, p: 10, snow: 0 });

  // ================================================================ 座標：整台車、砲塔、砲
  const base = new T(mirror ? [1, 0, 0, 0, -1, 0, 0, 0, 1] : null, [P.pos[0], 0, P.pos[1]]), hull = base.at([0, P.lift || 0, 0], 0, P.yaw || 0, 0).at([0, 0, 0], P.pitch || 0, 0, P.roll || 0);
  // ---- 車體（後艙挖空）、兩條履帶中間的車底
  S.group(0); S.sdf(hull, (x, y, z) => Math.max(hullP(x, y, z), -cab(x, y, z)), 4.2, ARMOR, 0.95);
  S.sdf(hull, (x, y, z) => Math.max(Math.abs(x) - 1.04, 0.32 - y, y - 0.8, Math.abs(z + 0.1) - 3.05, -0.866 * y + 0.5 * z - 0.98), 3.5, DARK, 0.95);
  // ---- 履帶、路輪、前面的驅動輪、後面的惰輪
  for (const s of [1, -1]) {
    const F = hull.at([s * 1.33, 0, 0]);
    S.group(0); S.sdf(F, (x, y, z) => Math.max(loop2(z, y) - 0.045, Math.abs(x) - 0.27), 3.5, TRACK, 0.95);
    S.sdf(hull.at([s * 1.37, 0, 0]), (x, y, z) => { const cz = wheelAt(z), ax = Math.abs(x) - 0.2; return Math.min(Math.max(Math.hypot(z - cz, y - WY) - WR, ax), Math.max(Math.hypot(z - 2.78, y - 0.68) - 0.26, ax), Math.max(Math.hypot(z + 2.95, y - 0.64) - 0.24, ax)); }, 3.4, WHEEL, 0.95);
  }
  // ---- 車頭：車頭燈（白）和識別燈（綠）、拖鉤、駕駛的潛望鏡
  const ids = [], heads = [];
  for (const s of [1, -1]) {
    S.group(0.01); S.box(hull.at([s * 1.05, 1.27, 2.9]), [0.19, 0.11, 0.13], 0.03, PLATE);
    S.group(0); S.ell(hull.at([s * 1.05, 1.27, 3.032]), [0.095, 0.078, 0.022], P.head ? HEAD : OFF); heads.push(hull.p([s * 1.05, 1.27, 3.05]));
    S.group(0.008); S.box(hull.at([s * 1.2, 1.515, 2.27], 22, 0, 0), [0.105, 0.07, 0.09], 0.025, PLATE);
    const on = P.ids && P.ids[s > 0 ? 0 : 1]; S.group(0); S.ell(hull.at([s * 1.2, 1.5, 2.375], 22, 0, 0), [0.075, 0.048, 0.02], on ? GREEN : OFF); if (on) S.ell(hull.at([s * 1.2, 1.5, 2.39], 22, 0, 0), [0.04, 0.024, 0.012], CORE); ids.push(hull.p([s * 1.2, 1.5, 2.4]));
    S.group(0.01); S.cone(hull.p([s * 0.6, 0.8, 3.14]), hull.p([s * 0.6, 0.66, 3.1]), 0.05, 0.04, DARK);
  }
  for (let j = 0; j < 3; j++) { S.group(0.006); const F = hull.at([0.42 + j * 0.26, 1.63, 1.86 - Math.abs(j - 1) * 0.03], 22, (j - 1) * -14, 0); S.box(F, [0.1, 0.05, 0.05], 0.015, PLATE); S.group(0); S.box(F.at([0, 0.005, 0.045]), [0.075, 0.026, 0.012], 0.006, GLASS); }
  // ---- 車尾兩角的識別燈
  const tails = []; for (const s of [1, -1]) { S.group(0); S.box(hull.at([s * 1.27, 1.56, -3.34], 7, 0, 0), [0.1, 0.06, 0.03], 0.02, PLATE); S.ell(hull.at([s * 1.27, 1.56, -3.375], 7, 0, 0), [0.07, 0.04, 0.018], P.tail ? GREEN : OFF); tails.push(hull.p([s * 1.27, 1.56, -3.39])); }

  // ================================================================ 砲塔
  const TT = hull.at([0, 1.74, -0.55], 0, P.turret || 0, 0);
  S.group(0); S.sdf(TT, turP, 1.9, TURM, 0.95); S.ell(hull.at([0, 1.73, -0.55]), [0.98, 0.05, 0.98], DARK);
  // 砲：砲盾、套筒、長砲管、砲口制退器；旁邊一挺同軸機槍
  const G = TT.at([0, 0.33, 0.98], -(P.elev || 0), 0, 0);
  S.group(0.02); S.box(G.at([0, 0, 0.08]), [0.27, 0.2, 0.2], 0.05, PLATE); S.group(0.015); S.cone(G.p([0, 0, 0.2]), G.p([0, 0, 1.05]), 0.105, 0.08, GUN);
  S.group(0); S.cone(G.p([0, 0, 1.0]), G.p([0, 0, 3.08]), 0.052, 0.044, GUN); S.cone(G.p([0, 0, 3.06]), G.p([0, 0, 3.32]), 0.068, 0.068, BRAKE); S.cone(G.p([0, 0, 1.02]), G.p([0, 0, 1.1]), 0.09, 0.07, GUN);
  S.cone(G.p([-0.17, 0.02, 0.2]), G.p([-0.17, 0.02, 0.62]), 0.03, 0.022, GUN);
  // 飛彈莢艙（左邊）和支架
  const PD = TT.at([1.2, 0.4, -0.12], -3, 0, 0); S.group(0); S.box(PD, [0.2, 0.19, 0.55], 0.03, POD); S.box(TT.at([0.96, 0.36, -0.12]), [0.09, 0.1, 0.22], 0.02, PLATE);
  // 煙霧彈發射管：前面兩頰各三管，往外、往上翹
  for (const s of [1, -1]) { const F = TT.at([s * 0.82, 0.36, 0.93], -24, s * 40, 0); S.group(0.012); S.box(F.at([0, -0.02, -0.02]), [0.25, 0.05, 0.07], 0.02, PLATE); for (let j = 0; j < 3; j++) { const x = (j - 1) * 0.15; S.group(0); S.cone(F.p([x, 0.05, -0.03]), F.p([x, 0.05, 0.2]), 0.06, 0.06, PLATE); S.ell(F.at([x, 0.05, 0.255]), [0.045, 0.045, 0.012], DARK); } }
  // 車長的周視鏡（右後）、砲手的瞄準鏡（左前）、兩個艙蓋、後面的置物架
  S.group(0.01); S.cone(TT.p([-0.52, 0.64, -0.55]), TT.p([-0.52, 0.86, -0.55]), 0.13, 0.12, PLATE); S.box(TT.at([-0.52, 0.98, -0.55]), [0.13, 0.11, 0.12], 0.03, PLATE); S.group(0); S.box(TT.at([-0.52, 0.99, -0.435]), [0.09, 0.065, 0.012], 0.008, GLASS);
  S.group(0.01); S.box(TT.at([0.52, 0.74, 0.3]), [0.17, 0.1, 0.22], 0.03, PLATE); S.group(0); S.box(TT.at([0.52, 0.75, 0.515]), [0.12, 0.06, 0.012], 0.008, GLASS);
  S.group(0); S.ell(TT.at([0.38, 0.66, -0.62]), [0.3, 0.045, 0.3], PLATE); S.ell(TT.at([-0.05, 0.66, 0.2]), [0.24, 0.035, 0.24], PLATE);
  S.group(0.01); S.box(TT.at([0, 0.26, -1.5]), [0.78, 0.2, 0.16], 0.03, RACK);
  // 兩支天線：細細的，車一停會往前甩一下
  const wh = P.whip || 0; for (const s of [1, -1]) { const b = TT.p([s * 0.7, 0.72, -1.0]), m = TT.p([s * 0.72, 1.55, -1.06 + wh * 0.1 + s * 0.01]), t = TT.p([s * 0.74, 2.4, -1.18 + wh * 0.42 + s * 0.03]); S.group(0); S.cone(TT.p([s * 0.7, 0.58, -1.0]), b, 0.045, 0.035, PLATE); S.cone(b, m, 0.016, 0.012, WHIP); S.cone(m, t, 0.012, 0.008, WHIP); }

  // ================================================================ 車尾：斜坡門（鉸鏈在下面，整片往後放到地上）、後艙
  const open = (P.ramp || 0) * 125.6, R = hull.at([0, 0.66, -3.335], 6.8 - open, 0, 0);
  S.group(0); S.box(R.at([0, 0.53, -0.045]), [0.93, 0.53, 0.04], 0.012, TREAD); S.cone(R.p([-0.9, 0, -0.04]), R.p([0.9, 0, -0.04]), 0.05, 0.05, DARK);
  if (P.cabin) {
    for (const s of [1, -1]) {
      S.group(0); S.box(hull.at([s * 0.68, 0.86, -2.13]), [0.2, 0.14, 1.12], 0.02, BENCH);
      for (let i = 0; i < 4; i++) { const z = -1.3 - i * 0.55; S.group(0.02); S.box(hull.at([s * 0.64, 1.03, z]), [0.23, 0.055, 0.18], 0.04, SEAT); S.group(0.015); S.box(hull.at([s * 0.8, 1.33, z], 0, 0, s * 5), [0.07, 0.23, 0.17], 0.04, BACK); }
    }
    // 天花板一條燈、最裡面的隔板上一盞
    const L = P.lamps ? LAMP : OFF; S.group(0); S.box(hull.at([0, CAB.y1 - 0.012, -2.1]), [0.05, 0.014, 0.95], 0.01, L); S.box(hull.at([0, 1.27, CAB.z1 - 0.012]), [0.3, 0.035, 0.014], 0.01, L);
  }
  S.hull = hull; S.ids = ids; S.heads = heads; S.tails = tails; S.steam = hull.p([-0.7, 1.6, 2.3]); S.muzzle = G.p([0, 0, 3.34]); S.door = hull.p([0, 1.17, -3.36]); S.rampTip = R.p([0, 1.06, -0.05]); S.T = hull; return S;
}
module.exports = { body, CAB };
