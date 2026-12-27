'use strict';
/*
 * 賭場設計稿的檢查：node docs/casino/check.js
 * 用遊戲真正的碰撞（shared/map.js）把四層樓放進同一張地圖，逐條檢查；有問題就列出來、結束代碼 1。
 */
const P = require('./plan.js'), CFG = require('../../shared/config.js'), ENG = require('../../shared/map.js');
const T = CFG.TILE, ST = 4, NO = P.NO, bad = [], say = (s) => console.log(s), fail = (s) => { bad.push(s); };
const FL = Object.fromEntries(P.floors.map((F) => [F.id, F]));

// ---------- 放進一張地圖：地磚＋擋人的家具 ----------
const place = (withProps) => ENG.create({
  id: 'plan', name: 'plan', W: P.W, H: P.H, base: 'X',
  build(h) {
    for (const F of P.floors) {
      for (let y = F.y0; y < F.h; y++) for (let x = 0; x < F.w; x++) h.set(F.at[0] + x, F.at[1] + y, F.g[y][x] === '#' ? '#' : (P.LOW.includes(F.g[y][x]) ? '~' : ':'));
      if (withProps) for (const o of F.props) if (!o.soft) {
        let w = o.w, hh = o.h; if (o.rot) { const a = o.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a)); w = o.w * c + o.h * s; hh = o.w * s + o.h * c; }
        h.obj(o.t, F.at[0] + o.x, F.at[1] + o.y, w * T, hh * T);
      }
    }
    h.spawn(75, 110);
  }
});
for (const F of P.floors) { if (F.at[0] + F.w > P.W || F.at[1] + F.h > P.H || F.at[1] + F.y0 < 1) fail(F.name + ' 超出 ' + P.W + '×' + P.H); for (const G of P.floors) if (G !== F && F.at[0] < G.at[0] + G.w && G.at[0] < F.at[0] + F.w && F.at[1] + F.y0 < G.at[1] + G.h && G.at[1] + G.y0 < F.at[1] + F.h) fail(F.name + ' 和 ' + G.name + ' 疊在一起'); }
const full = place(true), bare = place(false), GW = P.W * T / ST, GH = P.H * T / ST, N = GW * GH;
const grid = (map, r) => { const a = new Uint8Array(N); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (!map.circleBlocked(i * ST, j * ST, r)) a[j * GW + i] = 1; return a; };
const walk = grid(full, CFG.PLAYER_R + 0.5), wide2 = grid(full, 15), wide4 = grid(bare, 31);

// ---------- 每一格屬於哪一區、哪一道門 ----------
const areaOf = Array(P.W * P.H).fill(null), doorOf = Array(P.W * P.H).fill(null), all = {}, idx = (F, x, y) => (F.at[1] + y) * P.W + F.at[0] + x;
for (const F of P.floors) {
  for (const A of F.areas) { all[A.id] = A; A.F = F; for (const r of A.rects) for (let y = r[1]; y <= r[3]; y++) for (let x = r[0]; x <= r[2]; x++) if (F.g[y][x] !== '#') areaOf[idx(F, x, y)] = A.part ? all[A.part] : A; }
  if (F.id === 'G') { const A = all.hall; for (let y = 54; y <= 89; y++) for (let x = 53; x <= 96; x++) if (F.g[y][x] === 'h') areaOf[idx(F, x, y)] = A; for (let y = 47; y <= 54; y++) for (let x = 68; x <= 81; x++) areaOf[idx(F, x, y)] = A; for (let y = 91; y <= 93; y++) for (let x = 68; x <= 81; x++) areaOf[idx(F, x, y)] = all.yard; }
  for (const d of F.doors) { d.F = F; for (let y = d.r[1]; y <= d.r[3]; y++) for (let x = d.r[0]; x <= d.r[2]; x++) { doorOf[idx(F, x, y)] = d; areaOf[idx(F, x, y)] = null; } }
}
P.floors.forEach((F) => { for (let y = F.y0; y < F.h; y++) for (let x = 0; x < F.w; x++) if (!('#' + P.LOW).includes(F.g[y][x]) && !areaOf[idx(F, x, y)] && !doorOf[idx(F, x, y)]) fail(F.name + ' (' + x + ',' + y + ') 可以走，但不屬於任何一區'); });
const tileOf = (k) => { const x = (k % GW) * ST, y = ((k / GW) | 0) * ST; return Math.min(P.H - 1, (y / T) | 0) * P.W + Math.min(P.W - 1, (x / T) | 0); };

// ---------- 走路的距離：從大門往外算（反方向的 Dijkstra）；allow(門) 決定哪些門走得過 ----------
const center = (F, r) => [(F.at[0] + (r[0] + r[2] + 1) / 2) * T, (F.at[1] + (r[1] + r[3] + 1) / 2) * T];
const nearest = (a, [x, y]) => { let b = -1, bd = 1e9; const ci = Math.round(x / ST), cj = Math.round(y / ST); for (let j = cj - 14; j <= cj + 14; j++) for (let i = ci - 14; i <= ci + 14; i++) { const d = (i - ci) ** 2 + (j - cj) ** 2; if (d < bd && a[j * GW + i]) { bd = d; b = j * GW + i; } } return b; };
const linkAt = (a, f, id) => id === 'hallcenter' ? nearest(a, [(75 + FL.G.at[0]) * T, (66 + FL.G.at[1]) * T]) : nearest(a, center(FL[f], FL[f].links.find((l) => l.id === id).r));
const linkGate = (f, id) => { const l = FL[f].links.find((q) => q.id === id); return l ? l.gate : 0; };
// 每一點先查好屬於哪一道門（-1 = 不是門）；用一圈桶子代替堆積：直走 10、斜走 14（單位 0.4 px），28 萬個點一次約 0.1 秒
const doors = P.floors.flatMap((F) => F.doors), doorIx = new Int16Array(N).fill(-1); for (let k = 0; k < N; k++) { const d = doorOf[tileOf(k)]; if (d) doorIx[k] = doors.indexOf(d); }
const UNIT = ST / 10, STEPS = [[1, 10], [-1, 10], [GW, 10], [-GW, 10], [GW + 1, 14, 1, GW], [GW - 1, 14, -1, GW], [1 - GW, 14, 1, -GW], [-GW - 1, 14, -1, -GW]];
function dist(a, start, allow, linkOk, speed, shortcuts, forward) {      // 回傳每一點到 start 幾秒（speed = 1 的話就是幾 px，電梯和樓梯不算距離）
  const D = new Int32Array(N).fill(1e9), ok = doors.map((d) => allow(d)), B = Array.from({ length: 1024 }, () => []); let left = 0;
  const push = (k, d) => { if (d < D[k]) { D[k] = d; B[d & 1023].push(k); left++; } };
  const jumps = new Map();
  for (const t of P.TRAVEL) {
    if ((t.one && !shortcuts) || !linkOk(t)) continue; const p = linkAt(a, t.a[0], t.a[1]), q = linkAt(a, t.b[0], t.b[1]); if (p < 0 || q < 0) { fail('樓層連接 ' + t.id + ' 走不到'); continue; }
    const c = speed === 1 ? 0 : Math.min(1000, Math.round(t.t * speed / UNIT)), go = (x, y) => { if (!jumps.has(x)) jumps.set(x, []); jumps.get(x).push([y, c]); };
    if (forward) { go(p, q); if (!t.one) go(q, p); } else { go(q, p); if (!t.one) go(p, q); }
  }
  push(start, 0);
  for (let d = 0; left > 0; d++) { const l = B[d & 1023]; for (let i = 0; i < l.length; i++) {      // 0 成本的樓層連接會加進同一桶，所以每次重看長度
    const k = l[i]; left--; if (D[k] !== d) continue; const x = k % GW;
    for (const [m, c, n1, n2] of STEPS) { const n = k + m; if (n < 0 || n >= N || !a[n] || Math.abs((n % GW) - x) > 1 || (n1 && (!a[k + n1] || !a[k + n2])) || (doorIx[n] >= 0 && !ok[doorIx[n]])) continue; push(n, d + c); }
    const j = jumps.get(k); if (j) for (const [n, c] of j) push(n, d + c);
  } l.length = 0; }
  const R = new Float64Array(N); for (let k = 0; k < N; k++) R[k] = D[k] >= 1e9 ? 1e9 : D[k] * UNIT / speed; return R;
}
const front = nearest(walk, center(FL.G, FL.G.doors[0].r)), notBrick = (d) => d.kind !== 'brick';

// 1. 沒有封死的角落：所有走得進去的地方都連得到大門（員工門也算，磚牆不算）
{
  const D = dist(walk, front, notBrick, () => true, 124, true, true), seen = new Uint8Array(N); let pk = 0;
  for (let k = 0; k < N; k++) if (walk[k] && D[k] > 1e8 && !seen[k] && !(doorIx[k] >= 0 && doors[doorIx[k]].kind === 'brick')) { const q = [k]; seen[k] = 1; let n = 0; while (q.length) { const c = q.pop(); n++; for (const m of [1, -1, GW, -GW]) if (walk[c + m] && D[c + m] > 1e8 && !seen[c + m]) { seen[c + m] = 1; q.push(c + m); } } if (n > 3) { pk++; const t = tileOf(k), F = P.floors.find((f) => t % P.W >= f.at[0] && t % P.W < f.at[0] + f.w && ((t / P.W) | 0) >= f.at[1] + f.y0 && ((t / P.W) | 0) < f.at[1] + f.h); fail('走不到的角落 ' + F.name + ' (' + (t % P.W - F.at[0]) + ',' + (((t / P.W) | 0) - F.at[1]) + ') 約 ' + n + ' 點'); } }
  say('1. 走不到的角落：' + pk + ' 處');
}
// 2. 出口數
const exits = {}; const ex = (a, w) => (exits[a] || (exits[a] = [])).push(w);
for (const F of P.floors) { for (const d of F.doors) if (d.kind !== 'brick') { ex(d.a, d.id); ex(d.b, d.id); } for (const l of F.links) if (!l.exit) ex(l.area, l.name); } ex('yard', '離場'); ex('alley', '接外場'); ex('yard', '後巷');
Object.values(all).filter((A) => !A.part).forEach((A) => { const n = (exits[A.id] || []).length; if (n < 2 && !A.single) fail(A.name + ' 只有 ' + n + ' 個出口'); });
say('2. 出口：' + Object.values(all).filter((A) => !A.part).map((A) => A.name + ' ' + (exits[A.id] || []).length).join('、'));
// 3. 每個會員等級走得到哪裡
const inside = (D) => { const s = new Set(); for (let k = 0; k < N; k++) if (walk[k] && D[k] < 1e8) { const A = areaOf[tileOf(k)]; if (A) s.add(A.id); } return s; };
say('3. 門禁：');
P.RANKS.forEach((nm, r) => {
  const D = dist(walk, front, (d) => d.gate <= r, (t) => t.one ? linkGate(...t.a) <= r : Math.max(linkGate(...t.a), linkGate(...t.b)) <= r, 124, true, true), got = inside(D);
  const want = Object.values(all).filter((A) => !A.part && A.gate <= r).map((A) => A.id);
  want.filter((i) => !got.has(i)).forEach((i) => fail(nm + ' 應該進得去 ' + all[i].name + '，走不到')); [...got].filter((i) => all[i].gate > r).forEach((i) => fail(nm + ' 不該進得去 ' + all[i].name));
  say('   ' + nm + '：' + got.size + ' 區' + (r ? '（多了 ' + (want.filter((i) => all[i].gate === r).map((i) => all[i].name).join('、') || '沒有') + '）' : '（' + want.map((i) => all[i].name).join('、') + '）'));
});
// 4. 寬度：會員走的門至少 4 格（馬廄後門和女神之間的側門 3 格），員工門 2 格；帶著家具仍然有 2 格寬的路通到每一區
for (const F of P.floors) for (const d of F.doors) { const len = d.r[2] - d.r[0] === d.r[3] - d.r[1] ? d.r[2] - d.r[0] + 1 : 0, across = F.g[d.r[1]][d.r[0] - 1] === '#' && F.g[d.r[1]][d.r[2] + 1] === '#' ? d.r[2] - d.r[0] + 1 : d.r[3] - d.r[1] + 1; d.wide = d.ax ? d.r[2] - d.r[0] + 1 : across || len; if (d.wide < 2) fail('門太窄 ' + d.id + ' ' + d.wide); }
{
  const a2 = dist(wide2, nearest(wide2, center(FL.G, FL.G.doors[0].r)), notBrick, () => true, 124, true, true), got = new Set(); for (let k = 0; k < N; k++) if (wide2[k] && a2[k] < 1e8) { const A = areaOf[tileOf(k)]; if (A) got.add(A.id); }
  Object.values(all).filter((A) => !A.part && !got.has(A.id)).forEach((A) => fail(A.name + ' 進去的路不到 2 格寬'));
  const pub = (d) => d.gate < NO, a4 = dist(wide4, nearest(wide4, center(FL.G, FL.G.doors[0].r)), pub, (t) => t.b[0] !== 'L' && linkGate(...t.a) < NO, 124, false, true), g4 = new Set(); for (let k = 0; k < N; k++) if (wide4[k] && a4[k] < 1e8) { const A = areaOf[tileOf(k)]; if (A) g4.add(A.id); }
  say('4. 寬度：會員區全程 4 格寬走得到的有 ' + [...g4].map((i) => all[i].name).join('、')); Object.values(all).filter((A) => !A.part && A.gate < NO && !g4.has(A.id)).forEach((A) => say('   ！只有窄一點的門：' + A.name));
  say('   門寬：' + P.floors.map((F) => F.doors.map((d) => d.id + ' ' + d.wide).join('、')).join('；'));
}
// 5. 從每一區最遠的地方衝刺到大門
{
  const D = dist(walk, front, (d) => d.gate < NO, (t) => linkGate(...t.a) < NO, 1, false, false), E = dist(walk, front, notBrick, () => true, 1, false, false), far = {};      // 速度 1 px/s = 距離；電梯和樓梯的秒數另外加，差一點點沒關係
  for (let k = 0; k < N; k++) if (walk[k]) { const A = areaOf[tileOf(k)]; if (!A) continue; const v = (A.gate < NO ? D : E)[k]; if (v < 1e8 && v > (far[A.id] || 0)) far[A.id] = v; }
  const sec = (px, sp, up) => px / (sp * CFG.SPRINT_MULT) + up, up = (A) => A.floor === 'G' ? 0 : A.floor === '2' ? 1 : 3;
  say('5. 衝刺到大門（不走跳下去、通風口的捷徑）：一般 80／溫迪戈 72／歌利亞 44 px/s');
  Object.values(all).filter((A) => !A.part).forEach((A) => { const s = [80, 72, 44].map((v) => sec(far[A.id], v, up(A))); if (s[0] > 40) fail(A.name + ' 跑到大門要 ' + s[0].toFixed(1) + ' 秒'); say('   ' + A.name + '　' + s.map((v) => v.toFixed(1)).join('／') + ' 秒（' + (far[A.id] / T).toFixed(0) + ' 格）' + (s[2] > 40 ? '　← 歌利亞超過 40 秒' : '')); });
}
// 6. 人和擋路的家具
for (const F of P.floors) for (const n of F.npcs) { if (full.circleBlocked((F.at[0] + n.x) * T, (F.at[1] + n.y) * T, CFG.PLAYER_R)) fail('NPC 卡住 ' + n.name + ' ' + F.name + ' (' + n.x + ',' + n.y + ')'); }
for (const F of P.floors) for (const o of F.props) if (!o.soft && F.g[Math.floor(o.y)] && F.g[Math.floor(o.y)][Math.floor(o.x)] === '#') fail('家具在牆裡 ' + o.t + ' ' + F.name + ' (' + o.x + ',' + o.y + ')');
for (const F of P.floors) for (const d of F.doors) for (const o of F.props) if (!o.soft && o.x + o.w / 2 > d.r[0] && o.x - o.w / 2 < d.r[2] + 1 && o.y + o.h / 2 > d.r[1] && o.y - o.h / 2 < d.r[3] + 1) fail('家具擋住門 ' + o.t + ' → ' + d.id);
let cells = 0; for (const F of P.floors) { let n = 0; for (let y = F.y0; y < F.h; y++) for (const c of F.g[y]) if (!('#' + P.LOW).includes(c)) n++; cells += n; say('   ' + F.name + ' ' + F.w + '×' + F.rows + '，可走 ' + n + ' 格'); } say('   合計可走 ' + cells + ' 格，碰撞矩形 ' + full.rects.length + ' 個');
say(bad.length ? '\n有 ' + bad.length + ' 個問題：\n - ' + bad.join('\n - ') : '\n全部通過'); process.exit(bad.length ? 1 : 0);
