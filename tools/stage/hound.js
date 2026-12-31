'use strict';
/*
 * 選角動畫：獵犬（識別燈的綠）
 *   登場 60 格：下雨的夜晚，空曠的裝甲車庫——一排車位，只有中間這一間的鐵捲門開著，裡面一片黑。黑暗裡先亮起一盞綠燈、再一盞；
 *              接著車頭燈打開，整輛車從黑暗裡正對著鏡頭開出來，開到門外的雨裡，車頭往左一擺、煞住（車頭點一下、天線往前甩），
 *              砲管先繼續指著鏡頭，停穩了才慢慢轉回正前方
 *   停留 32 格（頭尾接得起來）：引擎怠速——每秒一震，整台車跟著輕輕一跳，天線一直在抖，引擎蓋上的雨水蒸成一縷一縷的熱氣；
 *              砲塔往鏡頭這邊掃過去、停一下、掃到另一邊、再回正
 *   出戰 16 格：頭兩格照停留的樣子，第三格鏡頭換到車尾（站在車後面、比車頂高一點往下看）。斜坡門先鬆開一道縫、透出綠光，
 *              整片放下來、碰到地面濺起一點水；後艙的燈亮著，兩排座位全是空的，椅墊上橫著沒扣的安全帶，等人上車；收黑
 * 色階是水泥和濕地面的冷灰，代表色只給識別燈和後艙的燈；車頭燈是白的（色階最亮的那幾階）。車身在 hound-body.js。
 * 雨絲是播放時才點上去的（FX 'rain'，public/js/pickanim.js）；地上的水光、倒影、雨點畫在畫面裡。
 *
 * 做法：車身用 engine.js 算（順便算出地上的影子）；牆、門洞裡面、地面、遠處的天是照鏡頭的每一條線自己算的（鏡頭不動就只算一次）；
 * 地上積水的倒影是把同一台車上下顛倒再算一次。出戰換鏡位的那一格等於整張重存一次（約 7 KB），其他時候鏡頭一秒才推一步。
 */
const E = require('./engine.js'), B = require('./hound-body.js'), { puff, glow, finish, fadeIn, fadeOut } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, project, norm3 } = E;
const RAMP = ['#040506', '#090b0e', '#0f1318', '#171c22', '#20272e', '#2b343c', '#3a444d', '#4d5861', '#65717a', '#848f97', '#aeb7bd', '#e6ebee'], KEY = ['#0d4a22', '#1c8f3e', '#5cff7a', '#b8ffc6', '#f2fff4'];
const SEG = { in: 60, stay: 32, out: 16 }, TAU = Math.PI * 2, RAD = Math.PI / 180;
const lim = (v, a, b) => Math.max(a, Math.min(b, v)), memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }

// ================================================================ 場地（公尺）：車庫的正面在 z = ZD，門洞寬 2 × DW、高 DH；門上面一盞往下照的燈
const ZD = -10.5, DW = 2.95, DH = 4.0, IW = 4.9, IH = 5.3, ZB = -38, LY = 5.45, LZ = ZD + 0.6;
const REST = { x: -0.1, z: -0.4, yaw: -32 }, CX = -0.45;      // 停下來的位置：車頭朝畫面左前方，露出左側的狼頭和編號
const K1 = norm3([0.75, 0.45, 0.48]), MAST = norm3([-0.62, 0.16, 0.74]);      // 場上另外兩盞燈：右前方的探照燈、左前方遠處的燈桿
function camAt(t) { const k = smooth(-8, 48, Math.min(48, Math.floor(t / 8) * 8));      // 一秒推一步（牆和地面每推一步整張都要重存，推太勤檔案會太大）
  return { p: [CX, 1.0, mix(14.8, 12.8, k)], look: [CX, 1.45, 0], fov: 30 }; }      // 鏡頭稍微偏左：車停下來的時候在畫面正中間

// ================================================================ 動作
const GO = 23, HALT = 51, VMAX = 7.4, TURN = 41;
const vAt = (t) => VMAX * smooth(GO, GO + 6, t) * (1 - smooth(HALT - 13, HALT, t)), yawAt = (t) => REST.yaw * smooth(TURN, HALT - 0.5, t);
const PATH = (() => { const o = []; let x = 0, z = 0, s = 0; for (let f = 0; f <= SEG.in; f++) { o.push([x, z, s]); for (let i = 0; i < 8; i++) { const t = f + i / 8, v = vAt(t) / 64, a = yawAt(t) * RAD; x += Math.sin(a) * v; z += Math.cos(a) * v; s += v; } } const e = o[SEG.in]; return o.map((q) => [q[0] - e[0] + REST.x, q[1] - e[1] + REST.z, q[2] - e[2]]); })();
// 砲塔掃視：[第幾格, 幾度]（相對車身；正的 = 往鏡頭這邊）
const BEAT = 2;
const SCAN = [[0, 0], [5, 0], [9, 15], [14, 15], [20, -11], [27, -11], [31, 0], [32, 0]];
function scanAt(f) { let i = 0; while (f > SCAN[i + 1][0]) i++; const a = SCAN[i], b = SCAN[i + 1]; return mix(a[1], b[1], smooth(a[0], b[0], f)); }
function poseStay(f) {
  const q = f % 4, beat = f % 8 === BEAT ? 1 : 0;      // 怠速：引擎每秒一震，整台車跟著輕輕一跳；天線一直在抖
  return { pos: [REST.x, REST.z], yaw: REST.yaw, pitch: 0, lift: beat * 0.015, turret: scanAt(f), elev: 3, tread: 0, whip: [0, 0.05, 0, -0.04][q] + beat * 0.08, ids: [1, 1], head: 1, tail: 1 };
}
function poseIn(f) {
  const P = poseStay(0), q = PATH[f], t = f; P.lift = 0; P.pos = [q[0], q[1]]; P.tread = q[2]; P.yaw = yawAt(f); P.ids = [f >= 10 ? 1 : 0, f >= 13 ? 1 : 0]; P.head = f >= 20 ? 1 : f === 19 ? 0.4 : 0;
  // 煞車：車頭往下點、停住的時候往回彈一下；天線往前甩
  const brake = smooth(HALT - 11, HALT - 3, t) * (1 - smooth(HALT - 1, HALT + 2, t)), back = Math.sin(clamp((t - HALT - 1) / 5) * Math.PI);
  P.pitch = 1.9 * brake - 0.7 * back; P.lift = -0.012 * brake + 0.006 * back; if (f === 59) P.lift = 0; P.whip = 0.9 * brake - 0.45 * back + smooth(GO, GO + 3, t) * (1 - smooth(GO + 3, GO + 8, t)) * -0.6;
  // 砲管先繼續指著鏡頭，車停穩了才慢慢轉回正前方
  P.turret = -yawAt(f) * 0.7 * (1 - smooth(HALT - 2, 59, t)); P.elev = 3; return P;
}
const CUT = 2;      // 出戰第幾格換到車尾
function poseOut(f) {
  const P = poseStay(0); if (f < CUT) return P;
  // 斜坡門：先鬆開一道縫，再整片放下去，碰到地面輕輕彈一下
  P.ramp = [0, 0.06, 0.22, 0.42, 0.63, 0.84, 1, 0.985, 1, 1, 1, 1, 1, 1][f - CUT]; P.cabin = 1; P.lamps = 1; P.turret = 0; P.whip = f === CUT + 6 ? 0.05 : 0; return P;
}

// ================================================================ 鏡頭看出去的每一條線
function rays(cam) { return once('rays', cam, () => {
  const f = norm3([cam.look[0] - cam.p[0], cam.look[1] - cam.p[1], cam.look[2] - cam.p[2]]), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360), sc = cam.shift || [0, 0];
  const dx = new Float32Array(N), dy = new Float32Array(N), dz = new Float32Array(N);
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { const a = (x + 0.5 - W / 2 - sc[0]) / foc, b = -(y + 0.5 - H / 2 - sc[1]) / foc, X = f[0] + r[0] * a + u[0] * b, Y = f[1] + r[1] * a + u[1] * b, Z = f[2] + r[2] * a + u[2] * b, l = 1 / Math.sqrt(X * X + Y * Y + Z * Z); dx[p] = X * l; dy[p] = Y * l; dz[p] = Z * l; }
  return { dx, dy, dz }; }); }

// ================================================================ 車庫的正面：水泥牆、門框的斜紋、捲起來的鐵捲門、門上的燈，兩旁關著的車位
function wash(x, y) { const d = LY - y; if (d < 0) return 0.03; const w = 1.7 + d * 1.1; return 2.2 * Math.exp(-(x / w) * (x / w)) * Math.exp(-d / 4.6) * smooth(0, 0.3, d) + 0.03; }
function wall(x, y) {      // 回傳多亮；−1 = 門洞
  const ax = Math.abs(x);
  if (ax < DW && y < DH) { if (y > DH - 0.4) { const sl = ((y * 8) % 1 + 1) % 1; return (0.2 + (sl < 0.2 ? -0.1 : sl > 0.8 ? 0.08 : 0)) * (0.06 + wash(x, y) * 0.5); } return -1; }
  let a = 0.33 + (fbm(x * 0.7 + 5, y * 0.7, 3) - 0.5) * 0.16 + (n3(x * 9, y * 9, 1) - 0.5) * 0.05;
  const hy = ((y / 1.3) % 1 + 1) % 1 * 1.3, vx = (((x + 20.4) / 3.4) % 1) * 3.4; if (hy < 0.03) a *= 0.7; if (vx < 0.035) a *= 0.7;      // 模板的橫線、伸縮縫
  a *= 1 - 0.34 * smooth(0.52, 0.8, n3(x * 3.1 + 9, y * 0.22, 4));                                                                            // 雨水流過的痕跡
  const fr = Math.max(ax - DW, y - DH);
  if (fr < 0.26) { a = 0.44; if (ax >= DW && y < 1.7) { const s = ((y * 2.4 + (ax - DW) * 2.4) % 1 + 1) % 1; a = s < 0.5 ? 0.62 : 0.17; } if (fr < 0.035 || fr > 0.225) a *= 0.6; }      // 門框；下半截是斜紋
  else if (ax < DW + 0.34 && y > DH + 0.26 && y < DH + 0.82) a = 0.3 + (y > DH + 0.74 ? 0.16 : y < DH + 0.33 ? -0.16 : ((y * 14) % 1 < 0.12 ? -0.06 : 0));      // 捲門的箱子
  const bx = Math.abs(ax - 8.7); if (bx < DW && y < DH) { const sl = ((y * 6) % 1 + 1) % 1; a = 0.36 + (sl < 0.14 ? -0.14 : sl > 0.86 ? 0.1 : 0); } else if (bx < DW + 0.26 && y < DH + 0.26) a = 0.5;      // 隔壁的車位：鐵捲門關著
  a *= 1 - 0.4 * smooth(0.8, 0.05, y);                                                                                                      // 牆腳濕了一截
  if (ax < 0.36 && y > 5.34 && y < 5.66) return 0.035; if (ax < 0.24 && y > 5.25 && y <= 5.34) return 0.93;                                // 燈罩、燈
  return a * (0.5 + wash(x, y));
}
// 車庫裡面（幾乎全黑）：牆上的柱子、天花板的樑、最裡面的牆
function inner(x, y, z) {
  let a = 0.3 + (n3(x * 2 + 3, y * 2, z * 2) - 0.5) * 0.08;
  if (z < ZB + 0.01) { const px = ((x + 20) / 2.45 % 1) * 2.45; a *= px < 0.2 ? 1.3 : 1; if (y > 3.4 && y < 3.5) a *= 1.4; }
  else if (y > IH - 0.01) { const bz = ((-z) / 4 % 1) * 4; a *= bz < 0.4 ? 0.6 : 1; }
  else { const pz = ((-z) / 4 % 1) * 4; a *= pz < 0.45 ? 1.35 : 1; if (Math.abs(y - 1.2) < 0.05) a *= 0.6; }
  return a;
}
// 地面：水泥的髒、伸縮縫、從門裡壓出來的兩道履帶印、門口兩條磨掉大半的引導線
function floor(x, z) {
  let a = 0.3 + (fbm(x * 0.4 + 2, 1, z * 0.4) - 0.5) * 0.18 + (n3(x * 6, 2, z * 6) - 0.5) * 0.06; const jx = (((x + 22) / 4) % 1) * 4, jz = (((z + 60.5) / 4) % 1) * 4; if (jx < 0.05 || jz < 0.05) a *= 0.68;
  const tr = Math.abs(Math.abs(x) - 1.33); if (tr < 0.34 && z < ZD + 9) a *= 1 - 0.3 * smooth(0.34, 0.2, tr) * smooth(ZD + 9, ZD + 4, z) * (0.5 + n3(x * 14, 3, z * 0.7));
  if (Math.abs(Math.abs(x) - DW + 0.25) < 0.07 && z > ZD && z < ZD + 6.5 && n3(x * 3, 5, z * 2.2) > 0.36) a = 0.6;
  if (z < ZD) a *= 0.8; return a;
}
const puddle = (x, z) => (z > ZD + 0.3 ? smooth(0.5, 0.6, fbm(x * 0.55 + 7, 3, z * 0.55 + 1)) : 0);
// 門上那盞燈照在地上的一圈（門裡面只照得進去一點點）
function pool(x, z) { const r2 = x * x + (z - LZ) * (z - LZ), k = LY * LY / (r2 + LY * LY); return 3.8 * Math.pow(k, 1.5) * smooth(ZD - 2.4, ZD - 0.4, z); }

// 正面那個鏡位不會變的東西（鏡頭半秒才推一步，所以算一次存起來）
function set1(cam) { return once('set1', cam, () => {
  const R = rays(cam), o = cam.p, kind = new Uint8Array(N), bg = new Float32Array(N), ia = new Float32Array(N), hx = new Float32Array(N), hy = new Float32Array(N), hz = new Float32Array(N), ga = new Float32Array(N), gp = new Float32Array(N), gw = new Float32Array(N), gr = new Float32Array(N), gk = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    const dx = R.dx[p], dy = R.dy[p], dz = R.dz[p], tw = (ZD - o[2]) / dz, wx = o[0] + dx * tw, wy = o[1] + dy * tw, tg = dy < -1e-5 ? -o[1] / dy : 1e9;
    if (tg < tw) {      // 門外的地面
      const x = o[0] + dx * tg, z = o[2] + dz * tg, pm = puddle(x, z), tr = (ZD - z) / dz, rip = (n3(x * 2.2, 1, z * 9) - 0.5) * 0.5, v = wall(x + dx * tr + rip, -dy * tr);
      kind[p] = 2; hx[p] = x; hz[p] = z; ga[p] = floor(x, z) * (1 - pm * 0.45); gp[p] = pool(x, z); gw[p] = pm; gr[p] = v < 0 ? 0.012 : v; gk[p] = clamp((0.15 + 0.5 * pm) * (0.4 + 0.6 * Math.pow(1 - Math.abs(dy), 6))); continue;
    }
    const v = wall(wx, wy); if (v >= 0) { bg[p] = v; continue; }
    // 穿過門洞：裡面的地、牆、天花板、最裡面的牆，看先碰到哪一個
    let t = (ZB - o[2]) / dz; const tx = dx > 1e-6 ? (IW - o[0]) / dx : dx < -1e-6 ? (-IW - o[0]) / dx : 1e9, ty = dy > 1e-6 ? (IH - o[1]) / dy : 1e9; t = Math.min(t, tx, ty);
    if (tg < t) { const x = o[0] + dx * tg, z = o[2] + dz * tg; kind[p] = 3; hx[p] = x; hz[p] = z; ga[p] = floor(x, z); gp[p] = pool(x, z); gr[p] = 0.012; gk[p] = 0.1; continue; }
    kind[p] = 1; hx[p] = o[0] + dx * t; hy[p] = o[1] + dy * t; hz[p] = o[2] + dz * t; ia[p] = inner(hx[p], hy[p], hz[p]); bg[p] = ia[p] * 0.02 * (1 + 3 * Math.exp((hz[p] - ZD) / 3));
  }
  // 燈底下的雨霧：一個往下散開的光錐；燈旁邊一圈光暈
  const lc = project(cam, [0, 5.3, ZD + 0.3]), s = lc[3];
  for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) { const X = (x + 0.5 - lc[0]) / s, d = (y + 0.5 - lc[1]) / s, r2 = X * X + d * d; let add = 0.3 * Math.exp(-r2 / 0.22); if (d > 0) { const w = 0.35 + d * 0.62; add += 0.2 * Math.exp(-(X / w) * (X / w)) * Math.exp(-d / 3.2) * (0.75 + 0.5 * fbm(x / 40, y / 70, 3)); } if (kind[p] < 2) bg[p] += add; }
  return { R, kind, bg, ia, hx, hy, hz, ga, gp, gw, gr, gk }; }); }

// 車頭燈照到的地方：p 那一點有多亮（h = 車頭朝哪、from = 兩盞燈的中間）
function beam(from, h, x, y, z) { const vx = x - from[0], vy = y - from[1], vz = z - from[2], d = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-6, c = (vx * h[0] + vz * h[2]) / d; return c < 0.4 ? 0 : smooth(0.4, 0.97, c) * smooth(0.3, 2.2, d) / (1 + d * d / 60); }
// 留了記號的車頭燈換成白的（記號留在代表色那一層）
function whiten(F, cam, pts, lum) { for (const q of pts) { const c = project(cam, q), r = Math.max(3, 0.17 * c[3] + 1.5); for (let y = Math.max(0, Math.floor(c[1] - r)); y <= Math.min(H - 1, c[1] + r); y++) for (let x = Math.max(0, Math.floor(c[0] - r)); x <= Math.min(W - 1, c[0] + r); x++) { const p = y * W + x; if (F.A[p] > 0) { const k = Math.max(0, 1 - ((x + 0.5 - c[0]) * (x + 0.5 - c[0]) + (y + 0.5 - c[1]) * (y + 0.5 - c[1])) / (r * r)); F.L[p] = mix(F.L[p], lum * (0.7 + 0.3 * k), F.A[p]); F.A[p] = 0; } } } }
// 這一點從鏡頭看得到嗎（沒有被車身自己擋住）
function seen(out, cam, q) { const c = project(cam, q), x = Math.round(c[0]), y = Math.round(c[1]); if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return null; const d = Math.hypot(q[0] - cam.p[0], q[1] - cam.p[1], q[2] - cam.p[2]); let ok = false; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (out.Z[(y + j) * W + x + i] > d - 0.3 && out.Z[(y + j) * W + x + i] < d + 0.3) ok = true; return ok ? c : null; }
// 濕地面上拉長的倒影：從 (x, y) 往下拖一條，一段一段的
function streak(out, kind, x, y, len, w, l, a, seed) {      // 一小段一小段橫的亮紋往下排，越遠越稀、越寬、越淡
  for (let j = 0; j < len; j++) { const Y = Math.round(y + j); if (Y < 0 || Y >= H) continue; const t = j / len; if (n3(seed, Y * 0.83, 3) < 0.38 + t * 0.3) continue; const k = Math.pow(1 - t, 1.3), ww = w * (0.5 + n3(seed + 5, Y * 0.6, 1) * 1.3) * (1 + t);
    for (let X = Math.round(x - ww); X <= Math.round(x + ww); X++) { if (X < 0 || X >= W) continue; const p = Y * W + X; if (kind[p] < 2 || out.M[p] > 0) continue; if (l) out.L[p] = clamp(out.L[p] + l * k); if (a) out.A[p] = Math.max(out.A[p], a * k); } }
}

// 雨點打在積水上：一個亮點 → 一圈 → 散掉。位置是固定的，每個點隔一秒打一次，錯開
const DROPS1 = [[250, 300], [303, 332], [362, 312], [412, 338], [214, 326], [333, 292], [457, 304], [283, 347]], DROPS2 = [[150, 250], [226, 318], [470, 262], [520, 300], [118, 300], [404, 340], [560, 250], [300, 350]];
function drops(out, kind, f, list) {
  list.forEach((q, i) => { const t = ((f + i * 3) % 8 + 8) % 8, x = q[0], y = q[1], dot = (X, Y, v) => { const p = Y * W + X; if (X >= 0 && X < W && Y >= 0 && Y < H && kind[p] >= 2 && out.M[p] === 0) out.L[p] = clamp(out.L[p] + v); };
    if (t === 0) { dot(x, y, 0.3); dot(x, y - 1, 0.16); dot(x, y - 2, 0.1); } else if (t === 1) { dot(x - 2, y, 0.2); dot(x + 2, y, 0.2); dot(x - 1, y - 1, 0.12); dot(x + 1, y - 1, 0.12); dot(x, y + 1, 0.16); } else if (t === 2) { dot(x - 4, y, 0.1); dot(x + 4, y, 0.1); dot(x - 2, y + 1, 0.08); dot(x + 2, y + 1, 0.08); dot(x - 3, y - 1, 0.05); dot(x + 3, y - 1, 0.05); } });
}

// ================================================================ 正面的鏡位（登場、停留、出戰的頭兩格）
const PLAIN = 0.16, INSIDE = 0.05, HEADL = 1;
function front(cam, P, seg, f, o) {
  const C = set1(cam), out = E.frame(), S = B.body(P), ss = o.ss || 1; out.L.set(C.bg);
  const yawR = P.yaw * RAD, h = [Math.sin(yawR), 0, Math.cos(yawR)], hp = [(S.heads[0][0] + S.heads[1][0]) / 2, 1.2, (S.heads[0][2] + S.heads[1][2]) / 2], HL = (P.head || 0) * 1.7;
  const rim = norm3([0 - P.pos[0], LY - 1.4, LZ - P.pos[1]]);
  const look = { ss, key: { d: K1, i: 1.25, soft: 8 }, fill: { d: MAST, i: 0.85 }, rim: { d: rim, i: 1.25 }, amb: 0.32, ground: () => 0, gmat: 1, gamb: 0.06 / 0.32, gkey: 0.1 / K1[1] / 1.25, far: 80 };
  E.render(S, cam, look, out);
  // 地上積水的倒影：同一台車上下顛倒再畫一次（只畫地平線以下）
  const hz = Math.max(0, Math.floor(project(cam, [0, 0, -400])[1]) - 2), M = E.frame(), S2 = B.body(P, true), fl = (d) => [d[0], -d[1], d[2]];
  E.render(S2, cam, { ss: 1, key: { d: fl(K1), i: 1.25, soft: 8 }, fill: { d: fl(MAST), i: 0.85 }, rim: { d: fl(rim), i: 1.25 }, amb: 0.32, far: 80, only: [0, hz, W, H] }, M);
  whiten(out, cam, S.heads, HEADL * Math.min(1, P.head || 0)); whiten(M, cam, S2.heads, HEADL * Math.min(1, P.head || 0));
  const R = C.R, cp = cam.p, lit = (z) => mix(INSIDE, 1, smooth(ZD - 1, ZD + 3.5, z));
  for (let p = 0; p < N; p++) {
    const k = C.kind[p], m = out.M[p];
    if (m > 0) { const z = cp[2] + R.dz[p] * out.Z[p]; if (z < ZD - 0.15 && k !== 1 && k !== 3) { out.L[p] = C.bg[p]; out.A[p] = 0; out.M[p] = 0; continue; } out.L[p] *= lit(z); continue; }
    if (k === 0) { out.L[p] = C.bg[p]; out.A[p] = 0; continue; }
    if (k === 1) { out.L[p] = C.bg[p] + (HL ? C.ia[p] * HL * 0.8 * beam(hp, h, C.hx[p], C.hy[p], C.hz[p]) : 0); out.A[p] = 0; continue; }
    // 地面：燈照到的＋積水映出來的
    const x = C.hx[p], z = C.hz[p], q = out.Z[p] < 1e8 ? out.L[p] / PLAIN : 1, s = smooth(0.3, 0.95, q), outside = smooth(ZD - 0.5, ZD + 2, z);
    const dif = C.ga[p] * ((0.14 + C.gp[p]) * mix(0.4, 1, s) + 0.5 * s * outside + (HL ? HL * beam(hp, h, x, 0, z) : 0));
    let rf = C.gr[p], ra = 0; const px = p % W, j1 = Math.round((n3(x * 3, 1, z * 12) - 0.5) * 5), pp = p - px + Math.max(0, Math.min(W - 1, px + j1)), p2 = p - px + Math.max(0, Math.min(W - 1, px - j1 + 1)), mm = (M.M[pp] + M.M[p2]) / 510;
    if (mm > 0) { const mz = cp[2] + R.dz[pp] * (M.M[pp] ? M.Z[pp] : M.Z[p2]); rf = mix(rf, (M.L[pp] * M.M[pp] + M.L[p2] * M.M[p2]) / (M.M[pp] + M.M[p2]) * lit(mz), mm); } ra = Math.max(M.A[pp], M.A[p2]) * 0.6;
    const kk = C.gk[p]; out.L[p] = mix(dif, rf, kk) + rf * kk * 0.25; out.A[p] = ra * Math.min(1, kk * 1.6 + 0.25);
  }
  // 識別燈的光暈、車頭燈的光暈，和它們在濕地面上拖長的倒影
  S.ids.forEach((q, i) => { if (!P.ids[i]) return; const c = seen(out, cam, q); if (c) glow(out, c[0], c[1], lim(0.3 * c[3], 5, 13), 0, 0.3); const m = project(cam, [q[0], -q[1], q[2]]); streak(out, C.kind, m[0], m[1] - 2, lim(1.1 * m[3], 14, 60), lim(0.05 * m[3], 0.8, 3), 0, 0.34, i * 7 + 3); });
  if (P.head) S.heads.forEach((q, i) => { const c = seen(out, cam, q), to = norm3([cp[0] - q[0], cp[1] - q[1], cp[2] - q[2]]), g = Math.pow(Math.max(0, to[0] * h[0] + to[2] * h[2]), 3) * Math.min(1, P.head); if (c) { glow(out, c[0], c[1], lim(0.5 * c[3], 6, 24) * (0.6 + 0.4 * g), (0.26 * g + 0.06) * Math.min(1, P.head), 0); glow(out, c[0], c[1], lim(0.2 * c[3], 3, 9), 0.5 * Math.min(1, P.head), 0); } const m = project(cam, [q[0], -q[1], q[2]]); streak(out, C.kind, m[0], m[1] - 2, lim(1.6 * m[3], 16, 90), lim(0.07 * m[3], 1, 3.6), 0.42 * (0.4 + 0.6 * g) * Math.min(1, P.head), 0, i * 11 + 40); });
  // 引擎蓋上的雨水蒸成熱氣：一縷一縷往上飄（一輪兩次，接得起來）
  const lp = seg === 'in' ? f - SEG.in : f, st = project(cam, S.steam), sd = Math.hypot(S.steam[0] - cp[0], S.steam[1] - cp[1], S.steam[2] - cp[2]), run = seg === 'in' ? smooth(HALT - 4, HALT + 4, f) : 1;
  if (run > 0) for (let i = 0; i < 2; i++) { const t = (((lp + i * 16) % 32 + 32) % 32) / 15; if (t < 1) puff(out, st[0] + 5 + t * 9, st[1] - 3 - t * 20, 7 + t * 12, 6 + t * 12, Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.3 * run, 4 + i * 7 + t * 1.3, 0.4, sd - 0.4); }
  drops(out, C.kind, lp, DROPS1);
  return { out, S, C };
}

// ================================================================ 車尾的鏡位（出戰）：站在車後面往外看。遠處一支燈桿、幾點營區的燈，地上是雨水
const HV = [Math.sin(REST.yaw * RAD), 0, Math.cos(REST.yaw * RAD)], SV = [HV[2], 0, -HV[0]], RC = [REST.x - HV[0] * 3.35, REST.z - HV[2] * 3.35];      // 車頭朝哪、車的左邊、車尾正中間
const CAM2 = { p: [RC[0] - HV[0] * 4.3 + SV[0] * 0.45, 2.25, RC[1] - HV[2] * 4.3 + SV[2] * 0.45], look: [RC[0] + HV[0] * 1.0, 0.95, RC[1] + HV[2] * 1.0], fov: 48 };
// 天和遠處：az = 往右偏多少（弧度）、el = 仰角
const MAZ = -0.17, MEL = 0.06;
const FAR = [[-0.33, 0.012, 0.5], [-0.19, 0.016, 0.7], [0.02, 0.01, 0.45], [0.31, 0.014, 0.6], [0.44, 0.01, 0.4]];      // 營區遠處的燈：[方向, 仰角, 多亮]
function sky(az, el) {
  let l = 0.06 + 0.2 * Math.exp(-Math.max(0, el) / 0.09) + (fbm(az * 5 + 3, el * 16, 2) - 0.5) * 0.035;
  const roof = 0.02 + 0.012 * Math.floor(n3(Math.floor((az + 2) * 11), 5, 1) * 3); if (el < roof) l = 0.04;      // 遠處一排矮房子
  const da = az - MAZ, de = el - MEL, r2 = da * da + de * de; l += 0.5 * Math.exp(-r2 / 0.0007) + 0.2 * Math.exp(-r2 / 0.006) + 0.07 * Math.exp(-r2 / 0.04);
  if (Math.abs(da) < 0.0022 && el < MEL && el > 0) l *= 0.35; if (Math.abs(da) < 0.009 && Math.abs(de) < 0.0035) l = 0.95;      // 燈桿、桿頂的燈
  for (const q of FAR) { const a = az - q[0], e = el - q[1], d = a * a + e * e; l += q[2] * (0.6 * Math.exp(-d / 0.00003) + 0.1 * Math.exp(-d / 0.0009)); }
  return l;
}
function set2(cam) { return once('set2', cam, () => {
  const R = rays(cam), o = cam.p, kind = new Uint8Array(N), bg = new Float32Array(N), hx = new Float32Array(N), hz = new Float32Array(N), ga = new Float32Array(N), gp = new Float32Array(N), gr = new Float32Array(N), gk = new Float32Array(N);
  for (let p = 0; p < N; p++) {
    const dx = R.dx[p], dy = R.dy[p], dz = R.dz[p], fw = dx * HV[0] + dz * HV[2], rt = dx * -HV[2] + dz * HV[0], az = Math.atan2(rt, fw), el = Math.asin(dy);
    if (dy > -1e-4) { bg[p] = sky(az, el); continue; }
    const tg = -o[1] / dy, x = o[0] + dx * tg, z = o[2] + dz * tg, pm = smooth(0.48, 0.6, fbm(x * 0.55 + 7, 3, z * 0.55 + 1)), n1 = n3(x * 2.4, 1, z * 7), n2 = n3(x * 1.3 + 4, 2, z * 4.5);
    kind[p] = 2; hx[p] = x; hz[p] = z; ga[p] = floor(x, Math.max(z, ZD + 9.5)) * (1 - pm * 0.45); gp[p] = pool(x, z); gr[p] = sky(az + (n1 - 0.5) * 0.02, -el * (0.45 + n2 * 0.9)); gk[p] = clamp((0.22 + 0.6 * pm) * (0.4 + 0.6 * Math.pow(1 - Math.abs(dy), 6)));
  }
  return { R, kind, bg, hx, hz, ga, gp, gr, gk }; }); }
const local = (Tm, x, y, z) => { const R = Tm.R, t = Tm.t, a = x - t[0], b = y - t[1], c = z - t[2]; return [R[0] * a + R[3] * b + R[6] * c, R[1] * a + R[4] * b + R[7] * c, R[2] * a + R[5] * b + R[8] * c]; };
function rear(f, o) {
  const cam = CAM2, C = set2(cam), P = poseOut(f), out = E.frame(), S = B.body(P), ss = o.ss || 1, R = C.R, cp = cam.p; out.L.set(C.bg);
  const lamp = norm3([0 - RC[0], LY - 1.2, LZ - RC[1]]), fl = (d) => [d[0], -d[1], d[2]];
  const look = { ss, key: { d: lamp, i: 1.5, soft: 8 }, fill: { d: K1, i: 0.75 }, rim: { d: MAST, i: 1.5 }, amb: 0.26, ground: () => 0, gmat: 1, gamb: 0.06 / 0.26, gkey: 0.1 / lamp[1] / 1.5, far: 90 };
  E.render(S, cam, look, out);
  // 後艙裡面自己的燈：只算門洞那一塊，再疊上去
  const dc = project(cam, S.door), box = [Math.max(0, Math.floor(dc[0] - 1.3 * dc[3])), Math.max(0, Math.floor(dc[1] - 1.0 * dc[3])), Math.min(W, Math.ceil(dc[0] + 1.3 * dc[3])), Math.min(H, Math.ceil(dc[1] + 1.0 * dc[3]))], I = E.frame();
  const down = norm3([-HV[0] * 0.55, 0.8, -HV[2] * 0.55]); E.render(S, cam, { ss, key: { d: lamp, i: 0 }, fill: { d: down, i: 0.7 }, amb: 0.34, far: 90, only: box }, I);
  const hzr = Math.max(0, Math.floor(project(cam, [cp[0] + HV[0] * 400, 0, cp[2] + HV[2] * 400])[1]) - 2), M = E.frame(), S2 = B.body(P, true);
  E.render(S2, cam, { ss: 1, key: { d: fl(lamp), i: 1.5, soft: 8 }, fill: { d: fl(K1), i: 0.75 }, rim: { d: fl(MAST), i: 1.5 }, amb: 0.26, far: 90, only: [0, hzr, W, H] }, M);
  const CB = B.CAB, opn = P.ramp || 0;
  for (let p = 0; p < N; p++) {
    const m = out.M[p];
    if (m > 0) {
      const t = out.Z[p], q = local(S.hull, cp[0] + R.dx[p] * t, cp[1] + R.dy[p] * t, cp[2] + R.dz[p] * t);
      if (Math.abs(q[0]) < CB.x + 0.03 && q[1] > CB.y0 - 0.03 && q[1] < CB.y1 + 0.03 && q[2] < CB.z1 + 0.03 && q[2] > -3.305 + 0.12 * (q[1] - 0.66)) {      // 後艙裡面：自己的燈＋一層綠
        const d = (q[2] + 3.3) / 2.4, lc = clamp(out.L[p] * 0.3 + I.L[p] * (0.8 - 0.15 * d)); out.L[p] = lc * 0.25; out.A[p] = Math.max(I.A[p], 0.05 + 0.37 * lc);
      } else if (q[2] < -3.36 && Math.abs(q[0]) < 1.0 && q[1] < 1.75 && opn > 0.3) { /* 斜坡門：不另外上色 */ }      // 斜坡門上映著艙裡的光
      continue;
    }
    if (C.kind[p] === 0) { out.L[p] = C.bg[p]; out.A[p] = 0; continue; }
    const x = C.hx[p], z = C.hz[p], q = out.Z[p] < 1e8 ? out.L[p] / PLAIN : 1, s = smooth(0.3, 0.95, q);
    const dif = C.ga[p] * ((0.08 + C.gp[p] * s) * mix(0.45, 1, s) + 0.2 * mix(0.5, 1, s));
    let rf = C.gr[p]; const sx = Math.max(0, Math.min(W - 1, (p % W) + Math.round((n3(x * 3, 1, z * 12) - 0.5) * 3.4))), pp = p - (p % W) + sx, mm = M.M[pp] / 255; if (mm > 0) rf = mix(rf, M.L[pp], mm);
    const kk = C.gk[p]; out.L[p] = mix(dif, rf, kk) + rf * kk * 0.25; out.A[p] = 0;
  }
  drops(out, C.kind, f, DROPS2);
  // 車尾兩盞識別燈的光暈
  S.tails.forEach((q, i) => { const c = seen(out, cam, q); if (c) glow(out, c[0], c[1], lim(0.26 * c[3], 5, 13), 0, 0.3); const m = project(cam, [q[0], -q[1], q[2]]); streak(out, C.kind, m[0], m[1] - 2, lim(0.8 * m[3], 14, 60), lim(0.04 * m[3], 0.8, 3), 0, 0.3, i * 7 + 23); });
  // 斜坡門碰到地面：濺起一點水
  const hit = f - (CUT + 6); if (hit >= 0 && hit < 3) { const c = project(cam, [S.rampTip[0], 0.05, S.rampTip[2]]); puff(out, c[0], c[1] - 2 - hit * 2, 0.95 * c[3] + hit * 9, 5 + hit * 4, [0.5, 0.34, 0.16][hit], 20 + hit, 0.42); }
  return out;
}

function draw(seg, f, o) {
  o = o || {};
  if (seg === 'out' && f >= CUT) return finish(rear(f, o), fadeOut(f, SEG.out), 0.72);
  const cam = camAt(seg === 'in' ? f : SEG.in), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), { out } = front(cam, P, seg, f, o);
  finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.72); return out;
}
module.exports = { id: 'hound', RAMP, KEY, SEG, FX: 'rain', draw };
