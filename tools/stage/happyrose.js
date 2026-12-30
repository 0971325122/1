'use strict';
/*
 * 選角動畫：快樂玫瑰（紅花、綠藤）
 *   登場 48 格：晴天的溫室，層架上一個花盆。土裡鑽出一顆朝天的花苞，藤一路往上長；花苞低下頭對著你，花瓣一片一片翻開，露出黃色的花心，
 *              兩顆黑眼睛睜開、眨一下。接著它把尾巴從土裡抽出來，浮到半空，尾端捲成鉤子
 *   停留 32 格（頭尾接得起來）：浮在花盆上面輕輕起伏，藤尾左右擺，花瓣微微抖，歪著頭左看右看，眨一次眼
 *   出戰 15 格：尾巴往後捲緊、瞇起眼睛，接著朝鏡頭一甩——花瓣從尾巴尖炸開，越飛越近，蓋滿整個畫面，收黑
 * 色階是溫室裡的綠（最亮兩階是花心的黃和軟刺的白），代表色是花瓣的紅和粉紅。模型在 happyrose-body.js。
 */
const E = require('./engine.js'), B = require('./happyrose-body.js'), { finish, fadeIn, fadeOut, step } = require('./kit.js'), { W, H, N, clamp, mix, smooth, fbm, n3, rng, project } = E;
const RAMP = ['#060d08', '#0c1a10', '#132a19', '#1b3d22', '#28542b', '#3d7a36', '#4d9440', '#5fae4c', '#86c266', '#b6d488', '#f2c440', '#fbf8ea'], KEY = ['#5e0f1c', '#9c1f2a', '#d8303a', '#ff8fb0', '#fff0f4'];
const SEG = { in: 48, stay: 32, out: 15 }, TAU = Math.PI * 2, FLOAT = 1.46, WHIP = 6;      // FLOAT：浮在多高；WHIP：出戰第幾格尾巴甩到底
function camAt(t) { const k = step(t, 40); return { p: [0, 1.22, mix(3.15, 2.72, k)], look: [0, 1.2, 0], fov: 26 }; }
const memo = {}; function once(name, key, make) { key = JSON.stringify(key); if (!memo[name] || memo[name].key !== key) memo[name] = { key, v: make() }; return memo[name].v; }
// 代表色的幾個定點：剛好落在整階上（不會跟旁邊的階混成網點）
const A_DEEP = 0.275, A_MID = 0.4, A_RED = 0.525, A_WARM = 0.65, A_PINK = 0.775;

// ================================================================ 動作
function poseStay(f) { const t = f / SEG.stay, a = t * TAU; let eye = 1; if (f >= 14 && f <= 16) eye = [0.45, 0.05, 0.55][f - 14];
  return { y: FLOAT + 0.014 * Math.sin(a), x: 0.006 * Math.sin(a + 1.2), pitch: 2 * Math.sin(a * 2), yaw: 13 * Math.sin(a), roll: 6 * Math.sin(a + 0.6) - 3.39, grow: 1, flut: a, eye, look: Math.sin(a), tail: { phase: a, amp: 8, curl: 205, lean: 12 + 5 * Math.sin(a - 0.8) + 3.59, fwd: 0.1 } }; }
function poseIn(f) {
  const Q = poseStay(f - SEG.in), k = smooth(37, 47, f), up = smooth(5, 24, f), turn = smooth(21, 32, f);
  const P = { y: mix(mix(0.74, 1.27, up), Q.y, k), x: Q.x * k, pitch: mix(-88, Q.pitch * k, turn), yaw: Q.yaw * k + 10 * Math.sin(f * 0.55) * (1 - turn) * up, roll: Q.roll * k, grow: mix(0.55, 1, smooth(5, 27, f)), flut: Q.flut, look: Q.look * k };
  P.open = (i) => smooth(23 + (i % 8) * 0.55 + (i >= 8 ? 2.5 : 0), 29.5 + (i % 8) * 0.55 + (i >= 8 ? 2.5 : 0), f);
  if (f >= 31) P.eye = [0.08, 0.08, 0.08, 0.3, 0.7, 1, 1, 0.5, 0.06, 0.6][f - 31]; if (P.eye === undefined && f >= 31) P.eye = 1;
  P.tail = { phase: Q.tail.phase, amp: mix(11, Q.tail.amp, k), curl: 205 * k, lean: Q.tail.lean * k, fwd: 0.1 * k }; return P;
}
function poseOut(f) {
  const P = poseStay(f * 0.5), a = smooth(-0.5, 4, f), w = smooth(4.2, WHIP + 0.4, f), ring = f > WHIP ? Math.sin((f - WHIP) * 1.5) * Math.exp(-(f - WHIP) / 2.6) : 0;
  P.y += -0.022 * a + 0.04 * w; P.x += -0.03 * a + 0.045 * w; P.roll += 11 * a - 21 * w + ring * 5; P.yaw += -12 * a + 20 * w; P.pitch = -5 * a + 9 * w;
  P.eye = [1, 0.8, 0.5, 0.36, 0.36, 0.7, 1.15, 1.15, 1.1, 1, 1, 1, 1, 1, 1][f]; P.look = mix(-0.6, 0.9, w); P.flut = f * 0.9;
  P.tail = { phase: f * 0.5, amp: mix(8, 3, a) + 9 * w, curl: 205 + 110 * a - 310 * w + ring * 26, lean: -34 * a + 106 * w + ring * 12, fwd: 0.1 + 0.75 * w }; return P;
}

// ================================================================ 溫室：一格一格的玻璃，外面是曬得發亮的霧和樹影
function house(cam) { return once('house', cam, () => {
  const L = new Float32Array(N), c = project(cam, [0, 1.2, -1.7]), s = c[3], top = project(cam, [0, 0.72, 0.2])[1];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = (x + 0.5 - c[0]) / s, Y = 1.2 - (y + 0.5 - c[1]) / s, sun = Math.exp(-X * X / 1.5 - Math.pow(Y - 1.52, 2) / 0.6), haze = fbm(X * 1.3 + 4, Y * 1.1, 2.2);
    let l = 0.22 + 0.38 * sun + (haze - 0.5) * 0.12;
    // 外面的樹影：下面一排矮樹，兩邊垂下來的枝葉
    const bush = 0.86 + (fbm(X * 2.2 + 9, 3, 1) - 0.5) * 0.7 + (fbm(X * 9, 7, 1) - 0.5) * 0.14, hang = 2.0 - smooth(0.5, 1.6, Math.abs(X)) * (0.7 + fbm(X * 4, 1, 6) * 0.9);
    if (Y < bush) l = mix(l, 0.15 + (haze - 0.5) * 0.06, smooth(0, 0.08, bush - Y) * 0.8); if (Y > hang) l = mix(l, 0.13, smooth(0, 0.1, Y - hang) * 0.75);
    // 斜斜的光束
    l += 0.035 * smooth(0.2, 0.9, Math.sin((X + Y * 0.55) * 4.2)) * sun;
    // 窗框：直的每半公尺一根、橫的兩根，受光的那一邊一道亮線
    const u = (X + 0.25) / 0.5, du = Math.abs(u - Math.round(u)) * 0.5, pane = Math.floor(u) * 7 + (Y > 1.72 ? 3 : Y > 0.98 ? 1 : 0); l *= 0.94 + 0.12 * n3(pane * 1.7, 3, 9);
    let bar = du < 0.016 ? 1 : 0; for (const h of [0.98, 1.72]) if (Math.abs(Y - h) < 0.014) bar = 1; if (bar) l = l * 0.3 + 0.03; else if (du < 0.024 && X - Math.round(u) * 0.5 + 0.25 < 0) l += 0.07;
    // 層架底下是暗的
    if (y > top) l = mix(l, 0.05, smooth(0, 26, y - top) * 0.9);
    L[y * W + x] = Math.min(0.66, l);
  } return L; }); }

// 花瓣、花心照記號換成顏色（記號寫在料子裡：花瓣 0.5、花心 1）
function tint(F) {
  for (let p = 0; p < N; p++) { const a = F.A[p]; if (a <= 0) continue; const l = F.L[p];
    if (a >= 0.75) { F.A[p] = 0; F.L[p] = clamp(0.915 + (l - 0.85) * 0.12); continue; }      // 花心：黃
    if (a < 0.25) { F.A[p] = 0; continue; }
    F.A[p] = l < 0.15 ? A_DEEP : l < 0.25 ? A_MID : l < 0.66 ? A_RED : l < 0.8 ? A_WARM : A_PINK; F.L[p] = 0.12; }
}
// 眼睛的反光：左上一點大的、右下一點小的。look −1～1 = 眼神往左往右
function glint(out, cam, eyes, open, look, g) {
  if (open < 0.28) return; for (const e of eyes) { const c = project(cam, e), k = c[3] * 0.027 * g, x = Math.round(c[0] - k * 0.36 + look * k * 0.22), y = Math.round(c[1] - k * 0.42 * Math.min(1, open)), n = k > 5.5 ? 3 : 2;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (n === 3 && i === 2 && j === 2) continue; const p = (y + j) * W + x + i; if (out.Z[p] < c[2] - 0.03) continue; out.L[p] = 1; out.A[p] = 0; }
    if (open > 0.7 && k > 5) { const p = Math.round(c[1] + k * 0.38) * W + Math.round(c[0] + k * 0.34 + look * k * 0.22); if (out.Z[p] >= c[2] - 0.03) { out.L[p] = 0.8; out.A[p] = 0; } } }
}

// ================================================================ 出戰的花瓣：從尾巴尖炸開，一片一片翻著飛過來（每一格重新算位置、角度、翻到哪一面）
const PETALS = (() => { const r = rng(6262), o = []; for (let i = 0; i < 300; i++) o.push({ t0: WHIP - 0.6 + Math.pow(r(), 1.4) * 4.6, an: r() * TAU, sp: 26 + r() * 92, sz: 0.6 + r() * 0.9, rot: r() * TAU, spin: (r() - 0.5) * 1.9, tum: r() * TAU, tv: 0.7 + r() * 1.1, deep: r() < 0.3 }); return o.sort((a, b) => a.sz - b.sz); })();
function storm(out, f, ox, oy) {
  for (const q of PETALS) { const age = f - q.t0; if (age <= 0) continue; const d = q.sp * Math.pow(age, 0.92), cx = ox + Math.cos(q.an) * d * 1.25, cy = oy + Math.sin(q.an) * d * 0.9 + age * age * 1.1, R = (4 + 11.5 * age) * q.sz, flip = Math.cos(q.tum + age * q.tv), wd = R * (0.3 + 0.36 * Math.abs(flip)), rt = q.rot + q.spin * age, c = Math.cos(rt), s = Math.sin(rt);
    if (cx < -R || cy < -R || cx > W + R || cy > H + R) continue;
    for (let y = Math.max(0, Math.floor(cy - R)); y <= Math.min(H - 1, cy + R); y++) for (let x = Math.max(0, Math.floor(cx - R)); x <= Math.min(W - 1, cx + R); x++) {
      const a = x + 0.5 - cx, b = y + 0.5 - cy, u = (a * c + b * s) / R, v = (-a * s + b * c) / wd, lim = Math.pow(Math.max(0, 1 - u * u), 0.62) * (1 - 0.22 * u); if (Math.abs(u) >= 1 || Math.abs(v) > lim) continue;      // 一頭圓、一頭尖
      const p = y * W + x, e = Math.abs(v) / lim; out.A[p] = Math.abs(v) < 0.07 && u < 0.5 ? A_DEEP : e > 0.86 ? (flip > 0 ? A_PINK : A_MID) : (v > 0) === (flip > 0) ? (q.deep ? A_MID : A_RED) : (q.deep ? A_DEEP : A_MID); out.L[p] = 0.1; out.Z[p] = 0.1; } }
}

function draw(seg, f, o) {
  o = o || {}; const cam = camAt(seg === 'in' ? f : SEG.in), P = seg === 'in' ? poseIn(f) : seg === 'stay' ? poseStay(f) : poseOut(f), out = E.frame();
  out.L.set(house(cam)); const S = B.body(P);
  E.render(S, cam, { ss: o.ss || 1, key: { d: [-0.5, 0.75, 0.62], i: 1.0, soft: 7 }, fill: { d: [0.6, 0.1, 0.8], i: 0.2 }, rim: { d: [0.25, 0.5, -0.85], i: 0.75 }, amb: 0.36, far: 14 }, out);
  tint(out); if (P.eye !== undefined) glint(out, cam, S.eyes, P.eye, P.look || 0, P.grow);
  if (seg === 'out') {
    if (f >= WHIP) { const t6 = project(cam, B.body(poseOut(WHIP), false).tip); storm(out, f, t6[0], t6[1]); }
  }
  finish(out, seg === 'in' ? fadeIn(f) : seg === 'out' ? fadeOut(f, SEG.out) : 1, 0.6); return out;
}
module.exports = { id: 'happyrose', RAMP, KEY, SEG, FX: 'dust', draw };
