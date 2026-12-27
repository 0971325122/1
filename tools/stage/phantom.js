'use strict';
/*
 * 選角動畫：魅影（蒼白）
 *   登場 56 格：空蕩的歌劇院，布幕拉開，舞台上只有一支立著的短杖，杖頭上掛著一張面具。一隻戴白手套的手從黑暗裡伸過來，把它拿起來、戴上，聚光燈慢慢張開
 *   停留 32 格（頭尾接得起來）：雙手疊在杖頭上，披風輕輕擺，聚光燈只閃兩下
 *   出戰 15 格：提起短杖往地上一敲，九把武器的影子在他身後像扇子一樣展開，燈滅，最後只剩面具
 * 造型是這個遊戲自己的設計（對戰中的樣子），身體在 phantom-body.js。
 */
const E = require('./engine.js'), body = require('./phantom-body.js'), { finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, project, lerp3, norm3, add3 } = E;
const RAMP = ['#050506', '#0b0b0e', '#131318', '#1d1d23', '#29292f', '#38383f', '#4b4b53', '#626269', '#7d7d84', '#9b9ba1', '#bababf', '#d6d6da'], KEY = ['#73664e', '#ae9f81', '#dccfb1', '#f4ead3', '#fffcf3'];
const SEG = { in: 56, stay: 32, out: 15 }, TAU = Math.PI * 2, BACK = -2.8, { MARK, FLESH, WHITE } = body;
function camAt(t) { const k = step(t, 52); return { p: [0, mix(1.5, 1.47, k), mix(7.4, 3.42, k)], look: [0, mix(1.22, 1.4, k), 0], fov: 26 }; }

// ================================================================ 動作
const CANE = [0, 0, 0.27], KNOB = [0, 0.96, 0.27], HOLD = { p: [-0.008, 1.05, 0.226], ax: -58, ay: 6, az: 180, curl: 0.54, thumb: 0.6 }, OVER = { p: [0.036, 1.078, 0.234], ax: -60, ay: -14, az: 180, curl: 0.5, thumb: 0.7 };
const HUNG = { p: [0.028, 1.03, 0.235], ax: -14, ay: 16, az: 10 };      // 掛在杖頭上的面具
const mv = (a, b, k) => a.map((v, i) => mix(v, b[i], k)), hand = (a, b, k) => { const four = (c) => (Array.isArray(c) ? c : [c, c, c, c]), o = { p: mv(a.p, b.p, k), pole: b.pole || a.pole, curl: mv(four(a.curl), four(b.curl), k), spread: mix(a.spread || 0.05, b.spread || 0.05, k), sep: mix(a.sep || 1, b.sep || 1, k) }; for (const q of ['ax', 'ay', 'az', 'thumb']) o[q] = mix(a[q], b[q], k); return o; };
const REST = () => ({ root: [0, 0, 0], lean: 1, yaw: 0, twist: 0, breath: 0, w: 0, sway: 1, head: { yaw: 7, pitch: 1, roll: -2 }, mask: { on: 1 }, R: Object.assign({}, HOLD), L: Object.assign({}, OVER), cane: { b: CANE, d: [0, 1, 0] } });
const GRAB = { p: [-0.092, -0.1, 0.13], ax: 14, ay: 18, az: -24, curl: 0.34, thumb: 0.2 };      // 拿面具的手：相對於面具
function poseIn(f) {
  const P = REST(); P.w = (f - SEG.in) / SEG.stay; if (f < 27) return { empty: 1, mask: HUNG, cane: P.cane };
  const walk = smooth(30, 42, f), lift = smooth(33, 40.5, f), put = f >= 40, down = smooth(44, 51.5, f); P.root = [0, 0, mix(-0.62, 0, walk)]; P.lean = mix(9, 1, smooth(34, 46, f)); P.head = { yaw: 7, pitch: mix(16, 1, smooth(36, 48, f)), roll: mix(5, -2, smooth(38, 50, f)) };
  const S = body(Object.assign({}, P, { R: null, L: null, mask: { none: 1 } })), h = S.head.t, yaw = 7 * 0.6, at = put ? { p: h, ax: P.head.pitch, ay: 7, az: P.head.roll } : { p: add3(lerp3(HUNG.p, h, lift), [-0.05 * Math.sin(lift * Math.PI), 0, 0.12 * Math.sin(lift * Math.PI)]), ax: mix(HUNG.ax, P.head.pitch, lift), ay: mix(HUNG.ay, 7, lift), az: mix(HUNG.az, P.head.roll, lift) };
  P.mask = put ? { on: 1 } : at; const g = Object.assign({}, GRAB, { p: add3(at.p, GRAB.p), pole: [-0.8, -0.6, 0.1] }), far = { p: [-0.62, 1.12, -0.35], ax: 30, ay: 30, az: -70, curl: 0.15, thumb: 0 };
  const reach = smooth(26.5, 33, f); P.R = hand(far, g, reach); P.R.curl = hand({ p: [0, 0, 0], curl: 0.1 }, { p: [0, 0, 0], curl: GRAB.curl }, smooth(31, 33.4, f)).curl; if (f > 43) P.R = hand(g, Object.assign({}, HOLD, { az: -180 }), down); P.R.spread = 0.12 * (1 - reach);
  P.L = f < 44 ? null : hand({ p: [0.2, 0.9, 0.0], ax: -120, ay: 0, az: 180, curl: 0.5, thumb: 0.5 }, OVER, smooth(44, 52.5, f)); return P;
}
function poseOut(f) {
  const P = REST(), up = smooth(0, 1.8, f) * (1 - smooth(2.2, 3, f)), off = smooth(0.4, 3.2, f), hit = f >= 3 ? Math.exp(-(f - 3) * 0.8) : 0; P.w = f / 20; const y = up * 0.17; P.cane = { b: [CANE[0] - 0.05 * off, y, CANE[2]], d: norm3([-0.05 * off, 1, 0.02 * off]) };
  P.R.p = [HOLD.p[0] - 0.1 * off, HOLD.p[1] + y, HOLD.p[2] + 0.01 * off]; P.L = hand(OVER, { p: [0.435, 1.16, 0.24], ax: -20, ay: 168, az: 58, curl: [0.04, 0.08, 0.14, 0.22], thumb: 0.02, spread: 0.17, sep: 0.1, pole: [0.5, -0.9, 0] }, off); P.head = { yaw: mix(7, 3, off), pitch: 1 - 3 * up + 7 * smooth(5, 9, f), roll: -2 + 9 * smooth(5, 9.5, f) }; P.lean = 1 - 2 * up; P.sway = 1 + hit * 1.6; P.open = 1 + 0.16 * off; return P;
}

// ================================================================ 九把武器的剪影：u 沿著柄往尖端（0～1）、v 往旁邊
const box = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]], ring = (u, v, r, q) => { const o = []; for (let i = 0; i < 14; i++) o.push([u + Math.cos(i / 14 * TAU) * r, v + Math.sin(i / 14 * TAU) * r * (q || 1)]); return o; };
const path = (pts, w0, w1) => { const L = [], R = []; pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, w = mix(w0, w1, i / (pts.length - 1)); L.push([p[0] - (b[1] - a[1]) / l * w, p[1] + (b[0] - a[0]) / l * w]); R.unshift([p[0] + (b[1] - a[1]) / l * w, p[1] - (b[0] - a[0]) / l * w]); }); return L.concat(R); };
const curve = (n, fn) => Array.from({ length: n + 1 }, (_, i) => fn(i / n));
const ARMS = {
  axe: [box(0, -0.022, 0.86, 0.022), [[0.58, 0.015], [0.55, 0.13], [0.46, 0.25], [0.58, 0.295], [0.72, 0.305], [0.86, 0.28], [0.95, 0.22], [0.86, 0.12], [0.82, 0.015]], [[0.62, -0.02], [0.66, -0.09], [0.76, -0.09], [0.8, -0.02]]],
  awl: [ring(0.09, 0, 0.09, 0.62), box(0.14, -0.034, 0.3, 0.034), box(0.28, -0.05, 0.32, 0.05), [[0.32, 0.022], [0.8, 0.003], [0.8, -0.003], [0.32, -0.022]]],
  sword: [ring(0.03, 0, 0.034), box(0.05, -0.018, 0.27, 0.018), box(0.26, -0.15, 0.295, 0.15), [[0.29, 0.034], [0.97, 0.026], [1.06, 0], [0.97, -0.026], [0.29, -0.034]]],
  gun: [[[-0.05, 0.27], [0.03, 0.31], [0.1, 0.27], [0.13, 0.12], [0.22, 0.05], [0.98, 0.03], [0.98, -0.035], [0.22, -0.045], [0.08, -0.02], [0.0, 0.08]], box(0.92, -0.05, 1.0, 0.038), [[0.12, -0.03], [0.05, -0.11], [0.11, -0.13], [0.2, -0.04]], path(curve(8, (t) => [0.16 + 0.17 * t, 0.05 + 0.09 * Math.sin(t * Math.PI)]), 0.011, 0.011)],
  hammer: [box(0, -0.022, 0.9, 0.022), box(0.68, -0.21, 0.92, 0.12), box(0.65, -0.24, 0.95, -0.2), [[0.72, 0.1], [0.8, 0.25], [0.88, 0.1]], box(0.9, -0.03, 0.98, 0.03)],
  great: [ring(0.03, 0, 0.042), box(0.05, -0.022, 0.29, 0.022), [[0.27, -0.21], [0.31, -0.21], [0.335, 0], [0.31, 0.21], [0.27, 0.21], [0.29, 0]], [[0.31, 0.04], [0.4, 0.078], [1.04, 0.066], [1.17, 0], [1.04, -0.066], [0.4, -0.078], [0.31, -0.04]]],
  lance: [box(0, -0.016, 1.12, 0.016), [[1.08, 0.022], [1.14, 0.062], [1.36, 0], [1.14, -0.062], [1.08, -0.022]], [[1.06, 0], [1.1, 0.12], [1.17, 0.13], [1.1, 0.03]], [[1.06, 0], [1.1, -0.12], [1.17, -0.13], [1.1, -0.03]]],
  whip: [box(0, -0.026, 0.24, 0.026), ring(0.0, 0, 0.034), path(curve(46, (t) => { const u = 0.23 + 0.62 * t + 0.1 * Math.sin(t * 9), r = Math.sin(t * 8.4) * (0.05 + 0.15 * t); return [u + (t > 0.8 ? -(t - 0.8) * 0.7 : 0), r]; }), 0.02, 0.005)],
  scythe: [box(0, -0.017, 1.08, 0.017), path([[0.42, 0], [0.44, -0.05], [0.42, -0.1]], 0.012, 0.012), path([[0.0 + 0.7, 0], [0.7, -0.05]], 0.012, 0.012), [[1.0, 0.0], [1.09, 0.02], [1.14, 0.16], [1.12, 0.32], [1.03, 0.46], [0.86, 0.56], [0.97, 0.42], [1.02, 0.28], [1.01, 0.14]]]
};
const FAN = [['axe', -93, 102, -1], ['whip', -69, 108, 1], ['scythe', -46, 108, -1], ['great', -23, 104, 1], ['lance', 0, 82, 1], ['sword', 23, 114, 1], ['hammer', 46, 122, 1], ['gun', 69, 104, 1], ['awl', 93, 128, 1]];      // 哪一種、張開到幾度、多大（像素）、翻面
const pd = (poly, x, y) => { let d = 1e9, s = 1; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j], ex = b[0] - a[0], ey = b[1] - a[1], wx = x - a[0], wy = y - a[1], k = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey || 1e-9)), dx = wx - ex * k, dy = wy - ey * k; d = Math.min(d, dx * dx + dy * dy); const c1 = y >= a[1], c2 = y < b[1], c3 = ex * wy > ey * wx; if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s; } return s * Math.sqrt(d); };
function shadows(dark, cx, cy, open) {      // open 0～1：扇子張開多少。扇子是橫的橢圓，往兩側張得比較開
  FAN.forEach(([k, ang, size, flip]) => { const e = clamp(open * 1.55 - Math.abs(ang) / 93 * 0.35), a = (ang * smooth(0, 1, e)) * Math.PI / 180, grow = smooth(0, 0.35, e); if (grow <= 0) return; const s = size * (0.55 + 0.45 * grow), c = Math.cos(a), n = Math.sin(a), ox = cx + n * 88, oy = cy - c * 48, R = s * 1.45;
    for (let y = Math.max(0, Math.floor(oy - R)); y < Math.min(H, oy + R); y++) for (let x = Math.max(0, Math.floor(ox - R)); x < Math.min(W, ox + R); x++) { const dx = x + 0.5 - ox, dy = y + 0.5 - oy, u = (dx * n - dy * c) / s, v = (dx * c + dy * n) / s * flip; if (u < -0.12 || u > 1.42 || Math.abs(v) > 0.62) continue; let d = 1; for (const p of ARMS[k]) d = Math.min(d, pd(p, u, v)); const q = smooth(1.3, -1.1, d * s) * grow; if (q > 0) { const p = y * W + x; dark[p] = Math.max(dark[p], q); } } });
}

// ================================================================ 舞台
function rays(cam) { const f = norm3(add3(cam.look, cam.p, -1)), r = norm3([-f[2], 0, f[0]]), u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], foc = (H / 2) / Math.tan(cam.fov * Math.PI / 360); return (x, y) => { const a = (x + 0.5 - W / 2) / foc, b = -(y + 0.5 - H / 2) / foc; return norm3([f[0] + r[0] * a + u[0] * b, f[1] + r[1] * a + u[1] * b, f[2] + r[2] * a + u[2] * b]); }; }
const LAMP = [0.75, 5.2, 3.7];      // 聚光燈從哪裡照下來
const beamOf = (aim, R) => { const v = add3(aim, LAMP, -1), l = E.len3(v), a = [v[0] / l, v[1] / l, v[2] / l]; return (x, y, z) => { const dx = x - LAMP[0], dy = y - LAMP[1], dz = z - LAMP[2], t = dx * a[0] + dy * a[1] + dz * a[2], ex = dx - a[0] * t, ey = dy - a[1] * t, ez = dz - a[2] * t; return smooth(1.12, 0.86, Math.sqrt(ex * ex + ey * ey + ez * ez) / (R * t / l)); }; };
const flesh = (v) => 0.86 * Math.pow(clamp(v / 1.0), 0.52);      // 皮膚：陰影提亮，臉才乾淨
const white = (v) => Math.min(0.86, 1.12 * Math.pow(clamp(v), 0.55));      // 白手套：淺灰白
const tone = (v) => clamp(0.26 + 0.78 * Math.pow(clamp(v / 1.75), 1.25));      // 面具、手套：打光的結果 → 代表色第幾階
function draw(seg, f, o) {
  o = o || {}; const t = seg === 'in' ? f : SEG.in, cam = camAt(t), out = E.frame(), loop = (((seg === 'in' ? f - SEG.in : f) / SEG.stay) % 1 + 1) % 1, P = seg === 'in' ? poseIn(f) : seg === 'out' ? poseOut(f) : REST();
  if (seg === 'stay') { const b = 0.5 - 0.5 * Math.cos(loop * TAU); P.w = loop; P.breath = b; P.head.pitch += b * 1.2; P.head.yaw += Math.sin(loop * TAU) * 1.2; P.R.p = add3(P.R.p, [0, b * 0.002, 0]); }
  const open = seg === 'in' ? smooth(8, 21, f) : 1, beamR = seg === 'in' ? mix(0.36, 1.02, smooth(39, 50, f)) : 1.02, wide = clamp((beamR - 0.36) / 0.66), rise = seg === 'in' ? smooth(33, 41, f) : 1, inBeam = beamOf(lerp3(lerp3([0, 1.0, 0.27], [0, 1.6, 0.06], rise), [0, 0.95, 0.12], wide), beamR), blink = seg === 'stay' ? ({ 12: 0.84, 13: 0.93, 22: 0.88 }[f] || 1) : 1;
  const fan = seg === 'out' ? smooth(2.4, 8, f) : 0, low = seg === 'out' ? smooth(2.4, 4, f) : 0;      // low：地上的燈亮起來，把影子打在後面
  // ---- 他（還沒出現的時候只有短杖和面具）
  const S = P.empty ? prop(P) : body(P), him = E.frame();
  E.render(S, cam, { ss: o.ss || 1, key: { d: norm3(add3(LAMP, [0, 1.2, 0.1], -1)), i: 1.75, soft: 12 }, fill: { d: [0.45, -0.05, 1], i: 0.42 + low * 0.2 }, rim: { d: [0.55, 0.5, -0.9], i: 1.5 }, amb: 0.26, ground: () => 0, gmat: 0.42, gamb: 0.5, far: 16, only: [130, 0, 510, H] }, him);
  const ray = rays(cam), hz = Math.tan(Math.asin(ray(320, 180)[1])), dark = new Float32Array(N), C0 = project(cam, [0, 1.42, 0]); if (fan > 0) shadows(dark, C0[0], 192, fan);
  const eo = 192 * open - 3, fw = mix(30, 15, open), floorY = project(cam, [0, 0, 1.55])[1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const p = y * W + x, m = him.M[p] / 255, d = ray(x, y); let l, a = 0;
    // 後面的布景：很暗的布，中間被燈的餘光照亮
    const tb = (BACK - cam.p[2]) / d[2], bx = cam.p[0] + d[0] * tb, by = cam.p[1] + d[1] * tb;
    if (by > 0) { const fo = Math.sin(bx * 11 + Math.sin(bx * 3.1) * 1.4) * 0.6 + Math.sin(bx * 23 + 1) * 0.4, g = Math.exp(-Math.pow(bx / mix(0.62, 1.35, wide), 2) - Math.pow((by - 1.35) / mix(0.8, 1.5, wide), 2)), G2 = Math.exp(-Math.pow(bx / 2.1, 2) - Math.pow((by - 1.4) / 1.75, 2)); l = 0.075 + fo * 0.02 + mix(0.1, 0.4, wide) * g * (1 + fo * 0.17) + low * 0.23 * G2 * (1 + fo * 0.1) + (fbm(bx * 3, by * 3, 2) - 0.5) * 0.04; l *= smooth(-0.05, 0.25, by) * 0.4 + 0.6; l = mix(l, 0.055, dark[p] * 0.9); }
    else { const tf = -cam.p[1] / d[1], fx = cam.p[0] + d[0] * tf, fz = cam.p[2] + d[2] * tf, pl = fx / 0.17 + 50, jn = smooth(0.06, 0.02, Math.abs(pl - Math.round(pl))), id = n3(Math.floor(pl + 0.5) * 3.3, 1, 1), sp = inBeam(fx, 0, fz), gr = n3(fx * 60, 1, fz * 5); l = him.L[p] * (0.75 + id * 0.35 + gr * 0.25) * (1 - jn * 0.5) * (0.1 + 0.9 * sp) + 0.02 + low * 0.03; }
    // 光束：燈下來的一道很淡的錐形
    { const u = (x - 320 + (H - y) * 0.055) / (mix(26, 60, wide) + (y + 40) * mix(0.1, 0.34, wide)), v = smooth(1.05, 0.55, Math.abs(u)); l += 0.06 * v * (1 - low * 0.8); }
    if (m > 0) { const X = cam.p[0] + d[0] * him.Z[p], Y = cam.p[1] + d[1] * him.Z[p], Z = cam.p[2] + d[2] * him.Z[p], sp = inBeam(X, Y, Z), show = seg === 'in' && !P.empty ? clamp(Math.max(smooth(40, 48, f), sp * 1.1)) : 1, light = mix(seg === 'in' ? 0.16 : 0.2, 1, sp); let hl = him.L[p] * light; const A = him.A[p]; if (A > 0) { const cov = A / MARK; if (cov > 0.42) a = show > 0.3 ? tone(him.L[p] / Math.min(1, Math.max(0.5, cov))) * mix(0.3, 1, light) : 0; else if (A > FLESH * 0.3) hl = mix(hl, flesh(him.L[p]) * light, clamp(A / FLESH)); else hl = mix(hl, white(him.L[p]) * light, clamp(A / WHITE)); if (a) hl = 0.34 * light; } l = mix(l, hl, m * show); if (show < 0.3) a = 0; }
    l *= blink; a *= mix(1, blink, 0.6);
    // 前面的布幕：往兩邊收，褶子越收越密；腳燈從下面照上來
    const side = x < 320 ? -1 : 1, c = Math.abs(x + 0.5 - 320) - eo - Math.sin(y / 58 + side) * 5 * open - smooth(0.35, 1, y / H) * -9 * open; if (c > 0 && y < floorY + 6) { const q = c / fw + Math.sin(y / 120 + c / 90) * 0.4 + fbm(c / 70, y / 210, side + 2) * 1.3, fo = 0.5 + 0.5 * Math.sin(q * 2.5), foot = Math.exp(-Math.pow((x - 320) / 210, 2)) * smooth(-60, 340, y) * mix(0.62, 0.12, open), edge = Math.exp(-c / 26) * open; l = 0.045 + fo * (0.075 + foot + 0.13 * edge) + (n3(x / 2, y / 6, 4) - 0.5) * 0.02; const hm = floorY - y; if (hm < 13) l = hm < 3 ? 0.03 : l * 0.7 + 0.12 * (0.5 + 0.5 * Math.sin(x * 1.9)) * (0.3 + foot * 3); if (c < 1.6) l += 0.1 * open; a = 0; }
    // 上面的橫幕
    { const sw = 30 - 62 * step(t, 52) + 13 * Math.abs(Math.sin((x - 320) / 640 * Math.PI * 5 + Math.PI / 2)) - Math.pow((x - 320) / 320, 2) * -16; if (y < sw) { const fo = 0.5 + 0.5 * Math.sin(y / 5.5 - Math.abs(Math.sin((x - 320) / 640 * Math.PI * 5 + Math.PI / 2)) * 5); l = 0.03 + 0.07 * fo * (y / sw) + (sw - y < 5 ? 0.08 * (0.5 + 0.5 * Math.sin(x * 1.7)) : 0); a = 0; } }
    out.L[p] = l; out.A[p] = a; out.M[p] = him.M[p];
  }
  const fade = seg === 'in' ? fadeIn(f, 8) : 1; finish(out, fade, 0.66);
  // 燈滅：先整個暗下來，面具最後才不見
  if (seg === 'out' && f >= SEG.out - 3) { const i = f - SEG.out + 3, q = project(cam, S.head.p([-0.035, 0.02, 0.08])); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const p = y * W + x, near = smooth(30, 20, Math.hypot(x - q[0], (y - q[1]) * 0.85)); out.L[p] *= [0.42, 0.07, 0][i]; out.A[p] *= mix([0.4, 0, 0][i], [1, 0.72, 0][i], near); } }
  return out;
}
function prop(P) { const S = body({ root: [0, 0, 0], mask: P.mask, cane: P.cane, R: null, L: null }), keep = new Set(); const cut = S.q.filter((q) => { const m = S.mats[q.m]; return m.prop; }); S.q = cut; return S; }
module.exports = { id: 'phantom', RAMP, KEY, SEG, FX: 'dust', draw };
