'use strict';
/*
 * PIXEL ARENA V0.34.1 - 夢魘的大腦：一個人遇到特別強的角色（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 誰算「特別強」、怎麼對付寫在 server/playbook-rivals.js（只有測試用角色）；其他對手、合作模式（Boss、喪屍）完全不會走進來。
 *
 *   rival     排計畫的最後一關（makePlan 叫的）：看分級決定 this.stance ——
 *               'fight' 動手　'poke' 在他搆不到的地方耗　'away' 躲　'last' 逃不掉了，全部交出去
 *   sizeUp    決定是哪一種。除了分級，還有兩種情形一定動手：手上現在有的就打得死他（cinch）、吸血鬼快餓死了（famished）。
 *             backing 是「身邊有幾個自己人一起上」，現在只數看得到的隊友，之後隊友交流做好了由那邊接手
 *   hide      躲到哪裡：在粗的格子圖上算「我走到那裡」和「他走到那裡」各要多遠，挑他最慢到、又看不到的地方
 *   stall     躲的時候怎麼用招：控制、緩速、遮眼、封招一次用一招，不疊在一起；位移留著逃
 *   bolt      騎馬、衝刺、躍起拿來逃。手上只剩一個位移的時候，真的快被打掉一大截才用
 *   dive      坍縮、巨尾的圈已經畫在身上、走不出去：馬上用位移衝出去，挑轉身最少的方向
 *   shy、wary 沒看到他之後不要回頭去找，也不要往他那一邊走
 *   hunted    他幾秒之內就會來到看得到我的地方嗎（魔彈射手不能這時候站著瞄準）
 *   mercy     碰不得的人：打得死他的那一下要離得夠遠才出手，做不到就先不殺
 *   heed      挑目標：他搆得到我的時候一定先顧他，不然就去找別人
 *   shun      場上哪些東西旁邊不要待（祭壇、血跡）
 *
 * 他的冷卻一樣是看過他放招推算的；沒看過就當作好了。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const Rivals = require('./playbook-rivals.js');
const { segClear } = require('./bots.js');
const { Mind, hyp, clamp, adiff, armOf, spacious, gapsOf, SLOT } = require('./mind.js');

const IN = CFG.IN, FL = CFG.FL, PR = CFG.PLAYER_R, HR = CFG.HIT_R;
const about = Book.about, P = Mind.prototype, NO = [0, ''];

// ------------------------------------------------------------------ 粗的格子圖：每 32 px 一個點，算「走過去要多遠」用。只跟地圖有關，用到的邊才去試走得通不通
const GRID = 32, FAR = 1e9, maps = new WeakMap(), DI = [1, 1, 0, -1, -1, -1, 0, 1], DJ = [0, 1, 1, 1, 0, -1, -1, -1];
function lanesOf(map) {
  let o = maps.get(map); if (o) return o;
  const cols = Math.floor(map.PW / GRID), rows = Math.floor(map.PH / GRID), N = cols * rows, G = gapsOf(map);
  const X = new Float32Array(N), Y = new Float32Array(N), ok = new Uint8Array(N), edge = new Uint8Array(N * 4), Q = new Int32Array(N), inq = new Uint8Array(N);
  for (let n = 0; n < N; n++) {                                  // 這一格裡最空的那一點
    const cx = (n % cols + 0.5) * GRID, cy = (Math.floor(n / cols) + 0.5) * GRID; let best = -1;
    for (let j = -8; j <= 8; j += 8) for (let i = -8; i <= 8; i += 8) { const r = G.at(cx + i, cy + j), g = r - (i || j ? 0.5 : 0); if (g > best && (r > PR + 1 || !map.circleBlocked(cx + i, cy + j, PR + 0.5))) { best = g; X[n] = cx + i; Y[n] = cy + j; ok[n] = 1; } }
  }
  const pass = (n, k) => {                                       // 往第 k 邊走不走得通：0 沒試過、1 可以、2 不行（對面那一點記同一條邊）
    const i = n % cols + DI[k], j = Math.floor(n / cols) + DJ[k]; if (i < 0 || j < 0 || i >= cols || j >= rows) return -1;
    const m = j * cols + i; if (!ok[m]) return -1; const e = k < 4 ? n * 4 + k : m * 4 + k - 4;
    if (!edge[e]) { const x = (X[n] + X[m]) / 2, y = (Y[n] + Y[m]) / 2; edge[e] = G.at(x, y) > hyp(X[m] - x, Y[m] - y) + PR || segClear(map, X[n], Y[n], X[m], Y[m], PR - 0.5) ? 1 : 2; } return edge[e] === 1 ? m : -1;      // 中間那一點旁邊都是空的就不用真的去試
  };
  // 從 (x, y) 走到每一點要多遠（超過 max 就不管）；from = 從哪一點走過來的
  const flood = (x, y, max, D, from) => {
    D.fill(FAR); let h = 0, n = 0; const push = (q) => { if (inq[q]) return; inq[q] = 1; Q[(h + n) % N] = q; n++; };
    const ci = Math.floor(x / GRID), cj = Math.floor(y / GRID); let near = -1, nd = FAR;
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) {
      if (i < 0 || j < 0 || i >= cols || j >= rows) continue; const q = j * cols + i; if (!ok[q]) continue; const d = hyp(X[q] - x, Y[q] - y); if (d < nd) { nd = d; near = q; }
      if (d < 50 && segClear(map, x, y, X[q], Y[q], PR - 1)) { D[q] = d; from[q] = -1; push(q); }
    }
    if (!n && near >= 0) { D[near] = nd; from[near] = -1; push(near); }
    while (n) {
      const q = Q[h]; h = (h + 1) % N; n--; inq[q] = 0; const d0 = D[q];
      for (let k = 0; k < 8; k++) { const m = pass(q, k); if (m < 0) continue; const d = d0 + hyp(X[m] - X[q], Y[m] - Y[q]); if (d < D[m] - 0.5 && d <= max) { D[m] = d; from[m] = q; push(m); } }
    }
  };
  // 這一點有幾條路可以離開：身邊 120 ~ 190 px 那一圈的點，不經過這一點旁邊的話分成幾群。只有一群 = 死巷，他從那裡進來我就出不去了
  const ways = new Uint8Array(N), D = new Float32Array(N), fr = new Int32Array(N), mark = new Int32Array(N);
  const exits = (n) => {
    if (ways[n]) return ways[n]; flood(X[n], Y[n], 190, D, fr); mark.fill(0); let g = 0;
    for (let s = 0; s < N; s++) {
      if (mark[s] || D[s] < 120 || D[s] >= FAR) continue; g++; const st = [s]; mark[s] = g;
      while (st.length) { const q = st.pop(); for (let k = 0; k < 8; k++) { const m = pass(q, k); if (m < 0 || mark[m] || D[m] >= FAR || D[m] < 60) continue; mark[m] = g; st.push(m); } }
    }
    ways[n] = Math.max(1, Math.min(9, g)); return ways[n];
  };
  o = { N, X, Y, ok, flood, exits, vis: new Uint8Array(N), A: new Float32Array(N), B: new Float32Array(N), from: new Int32Array(N), back: new Int32Array(N) };
  maps.set(map, o); return o;
}

// ------------------------------------------------------------------ 他現在搆得到多遠
// 手上（和背上）的武器、好了的招裡最遠的那一個。走得開的（隔半秒以上才會到、要先蓄力的）不算
P.reachOf = function (f, now) {
  if (f.reachT === now) return f.reach;
  const t = f.t, c = t.c; let r = f.arm.gun ? f.arm.R : f.arm.R + 14;
  for (const id of c.weapons || []) {
    const w = WEAPONS[weaponConfig.index[id]]; if (!w) continue;
    if (w.tail) r = Math.max(r, w.tail.max + w.tail.radius); else if (w.type === 'gun') r = Math.max(r, w.range); else if (w.slam) r = Math.max(r, w.slam.range * 0.8 + 20);
  }
  for (const k of c.allSkills || []) {
    if (!k || k.evolved || !Mind.usable(c, k, t.bits, t.lx, t.skin)) continue; const s = about(k);
    if (!(s.dmg > 0 || s.cc > 0) || s.shape === 'set' || s.shape === 'buff' || (s.wind && !(f.wind && f.wind.k === k)) || s.delay > 0.6 && !s.wind || this.foeCd(f, k, now) > 0.8) continue;
    r = Math.max(r, s.shape === 'spot' ? s.max + s.r : s.shape === 'self' ? s.r : s.max);
  }
  const F = c.flight; if (F && F.burstRadius && !(t.casts.fly !== undefined && t.casts.fly + F.cooldown - now > 0.5)) r = Math.max(r, F.range + F.burstRadius);
  f.reachT = now; f.reach = r + HR; return f.reach;
};

// ------------------------------------------------------------------ 要打、要耗、還是要躲
P.rivalOf = function (t) { return this.look.mode.coop ? null : Rivals.of(t.c); };
// 身邊有幾個自己人能一起上：看得到、離他夠近的隊友。隊友交流做好之後改成「說好要一起上的人」
P.backing = function (f, now) { let n = 0; for (const o of this.mates(now)) if (hyp(o.x - f.x, o.y - f.y) < (f.mob ? 340 : 260) && o.hpf > 0.25) n++; return n; };
// 關鍵技能都好了：最痛的那一招、和一半以上會痛會控制人的招，現在就放得出來
P.loaded = function () {
  let all = 0, up = 0, top = 0, on = false; for (const k of this.look.me.c.allSkills || []) { if (!k || k.evolved || k.aux || !Mind.usable(this.look.me.c, k, this.look.me.bits, this.look.me.lx, true)) continue; const s = about(k); if (!(s.dmg > 0 || s.cc > 0) || s.shape === 'set') continue; const r = this.cdNow(k) < 0.6; all++; if (r) up++; if (s.dmg > top) { top = s.dmg; on = r; } }
  return on && up >= all * 0.5;
};
// 自己這一招還要多久：現在這一套看畫面上的技能列，另一套憑記得的
P.cdNow = function (k) { const i = CH.skillsFor(this.look.me.c, this.arm.w.id, this.set).indexOf(k), cd = this.look.hud.cds; return i >= 0 && cd && cd[i] !== undefined ? cd[i] : this.mineCd(k.kind); };
P.topKind = function () { let b = null, d = 0; for (const k of this.look.me.c.allSkills || []) { if (!k || k.evolved || k.aux || !Mind.usable(this.look.me.c, k, this.look.me.bits, this.look.me.lx, true)) continue; const s = about(k); if (s.shape !== 'set' && s.dmg > d) { d = s.dmg; b = k; } } return b; };
// 他剛交出大招（還沒過 gap 秒）
P.spent = function (f, R, now) { for (const q of R.big) { const k = CH.skillOfKind(f.t.c, q), at = k && f.t.casts[k.cdUid]; if (at !== undefined && now - at < R.gap) return true; } return false; };
// 手上現在搆得到的（普攻兩下、好了的招）加起來打得死他嗎
P.cinch = function (f) {
  const a = this.arm; let sum = a.gun ? (f.d < a.R * 0.95 ? a.dps * 0.7 : 0) : !this.unarmed && f.d < a.R + 30 ? a.dmg * 1.6 : 0;
  if (!this.muted) for (const k of this.ready) { const s = about(k); if (s.dmg > 0 && f.d < (s.shape === 'self' ? s.r : s.max) + 10) sum += s.dmg * (s.shape === 'lock' ? 0.9 : 0.5); }
  return f.hpe < sum;
};
// 血渴拖到第二階段以上：一直在扣血，造成一點傷害就全部解除
P.famished = function () { const m = this.look.me; return !!(m.c.passive && m.c.passive.kind === 'bloodfeast') && ((m.bits >> 4) & 6) !== 0; };
P.sizeUp = function (f, R, now) {
  if (R.maul && this.mauls(f)) return this.maulMood(f, R, now);                                    // V0.50：揮完要拔劍的巨劍（mind-maul.js）
  const edge = (R.vs[this.look.me.c.id] || NO)[0], v = this.viewOf(f), low = f.hp / f.t.max;
  v.domain = f.t.c.domain ? CH.domainOfBits(f.t.c, f.t.bits) : 0;
  if (R.low && low < R.low.at) { if (!(f.lowAt > 0)) f.lowAt = now; if (now - f.lowAt < R.low.time) return 'away'; } else f.lowAt = 0;
  const den = this.den, stuck = den && now - den.t < 1 && den.late > 0.1 && f.los && f.d < 90;      // 哪裡都是他先到、又貼在身邊
  if (stuck && R.tier !== 'lethal') return 'last';
  if (R.shun && R.shun(v)) return 'away';
  if (this.famished()) return 'fight';                                                              // 吸血鬼：再躲下去就餓死了，至少要打中一下
  if (R.tier !== 'lethal' && f.los && this.cinch(f)) return 'fight';                                // 手上現在有的就打得死他
  f.mob = this.backing(f, now) >= (R.tier === 'strong' || R.tier === 'lethal' ? 2 : 1); if (f.mob) return R.tier === 'lethal' ? 'fight' : 'team';      // 人夠了：照平常的打法一起上
  if (R.tier === 'weak') return edge > 0 || (low < 0.35 && this.hpf > 0.3) ? 'fight' : 'poke';      // 他剩不到三成半：不克制也去收掉
  if (R.tier === 'even' && edge > 0 && this.hpf > 0.35) {
    const go = low < 0.35 || this.spent(f, R, now);
    if (go && (this.loaded() || (this.stance === 'fight' && now - this.stanceAt < 4))) return 'fight';      // 開打之後招用掉了，照樣打完這一輪
  }
  return R.tier === 'strong' ? 'away' : 'poke';
};

P.rival = function (f, pl, now, kill) {
  const R = this.rivalOf(f.t); if (!R) { this.stance = ''; return false; }
  const was = this.stance, S = this.sizeUp(f, R, now); if (S === 'team') { this.stance = ''; return false; }
  const reach = this.reachOf(f, now), low = f.hp / f.t.max; this.stance = S; if (was !== S) this.stanceAt = now;
  if (R.maul && this.mauls(f)) return this.maulPlan(f, R, pl, now, S, was);
  this.itch = 0; pl.cover = 0; pl.ambush = 0; if (R.duck && now - f.pop < R.duck && f.d < reach + 40) this.duck = f.pop + R.duck;
  if (S === 'last') { pl.id = 'last'; pl.wR = 0.3; pl.wG = 1.7; pl.wB = 0.35; pl.sprint = 1; pl.free = 0; pl.band = this.arm.gun ? [20, this.arm.R * 0.7] : [this.arm.R * 0.3, this.arm.R - 4]; return true; }
  if (S === 'fight' && R.whiff && !this.arm.gun && f.still < 0.15 && f.ready < 0.2 && !this.cinch(f)) { pl.id = 'bait'; pl.band = [f.arm.R + 10, f.arm.R + 60]; pl.wB = 0.45; pl.wG = 0.7; return true; }      // 等他揮空才靠近
  if (S === 'fight' && !R.near) {                                         // 直接上：不等、不騙，走過去打（遠程的照打法資料的距離）
    if (AWAIT.has(pl.id)) pl.id = 'press'; if (!this.arm.gun) { pl.band = [this.arm.R * 0.35, this.arm.R - 5]; pl.wB = 0.8; pl.wG = Math.max(pl.wG, 1.1); } pl.sprint = Math.max(pl.sprint, 0.8); this.itch = 0.6; return true;
  }
  if (S === 'fight') { if (pl.id === 'evade' || pl.id === 'retreat') pl.id = 'poke'; if (!this.arm.gun) return this.steer(f, R, pl, now, reach); if (pl.band) pl.band = [Math.max(pl.band[0], R.near + 10), Math.max(pl.band[1], R.near + 60)]; return true; }
  // 他搆不到、我搆得到的地方：站在那一圈打
  const mine = this.arm.gun ? this.arm.R * 0.96 : 0, gap = (R.shy || 0) * (1 - low);
  if (S === 'poke' && mine > reach + gap + 14) { pl.id = 'poke'; pl.band = [reach + gap + 6, mine]; pl.wB = 0.5; pl.wG = 0.8; pl.wR = 1.2; pl.sprint = 1; if (f.d > reach + gap) { pl.free = 0; return true; } }
  return this.steer(f, R, pl, now, reach);
};
const AWAIT = new Set(['evade', 'retreat', 'poke', 'bait', 'feint', 'kite', 'farm', 'lure', 'cut', 'sneak', 'wait']);
// 躲：跑去看不到的地方；躲不掉就照打法資料寫的距離斜著走
P.steer = function (f, R, pl, now, reach) {
  const den = this.den, safe = f.d > reach + 40 && !f.los;
  pl.id = 'evade'; pl.band = null; pl.wB = 0; pl.wG = 0.35; pl.wR = 1.25; pl.free = 0.95; pl.sprint = safe ? 0.1 : 1;
  pl.cover = f.d < reach + 40 ? 1 : 0.4; if (R.haste) { pl.cover *= 0.2; pl.free = R.haste; }      // 牆擋不住的：躲在牆後面沒有用，趕快離開
  if (den && now - den.t < 1 && den.late > 0 && f.los) { const b = R.band || [reach + 10, reach + 90]; pl.band = [Math.max(b[0], R.near || 0) + (R.shy || 0) * (1 - f.hp / f.t.max), b[1] + (R.shy || 0)]; pl.wB = 0.4; pl.free = 0.4; }      // 跑不贏：保持距離、一直換方向
  if (!den || now > den.next || hyp(den.x - this.look.me.x, den.y - this.look.me.y) < 26 || (f.los && !den.seen)) { this.path = this.path && den ? this.path : null; this.job = () => this.hide(f, R, reach); }
  return true;
};

/*
 * 躲到哪裡：我走得到的每一個點，看
 *   他要走多久才到（會繞路的算繞的路；穿牆的、飛的算直線）、離他多遠、看不看得到、旁邊空不空曠、路上會不會先被他攔到。
 * 沒看到他的時候，他可能已經往任何方向走了一段：把那一段也扣掉。牆擋不住的招（坍縮、巨尾）：直線離多遠看得更重，不然會躲在他隔壁
 */
const TOP = 14;
P.hide = function (f, R, reach) {
  const L = this.look, m = L.me, now = L.now, map = L.map, W = lanesOf(map), open = spacious(map), age = now - f.t.t, X = W.X, Y = W.Y, A = W.A, B = W.B;
  const fx = f.on ? f.x : f.t.x, fy = f.on ? f.y : f.t.y, ghost = f.seen ? 0 : Math.min(260, age * f.sp * 1.1), through = f.t.c.phase || f.t.c.flight;
  W.flood(m.x, m.y, 460, A, W.from); W.flood(fx, fy, 700, B, W.back);
  const mv = this.spd * (this.st > 20 ? 1.35 : 1.05), fv = Math.max(60, f.sp) * 1.3, want = reach + 60, gapW = R.sight ? 1.4 : 4, was = this.den, hurt = (1 - this.hpf) * 1.6 - 0.3, list = []; let worst = -1e9;
  for (let n = 0; n < W.N; n++) {
    if (A[n] >= FAR) continue; const x = X[n], y = Y[n], e = Math.max(0, hyp(x - fx, y - fy) - ghost), g = Math.max(0, (through ? Math.min(B[n], e * 1.15) : Math.min(B[n], 700)) - ghost), late = A[n] / mv + 0.15 - g / fv;
    let v = Math.min(g, 560) / 140 + Math.min(e, want) / want * gapW - A[n] / 250 + open(x, y) * 0.5 - (late > 0 ? 1.4 + late * 1.5 : 0) + (was && was.n === n ? 0.35 : 0);
    if (v <= worst && list.length >= TOP) continue;
    for (const o of this.foes.values()) if (o !== f && o.on && o.d < 420) { const d = hyp(o.x - x, o.y - y), risky = !!this.rivalOf(o.t); if (risky) v -= Math.max(0, 1 - d / 280) * 2; else if (d < 70) v -= 0.5; else if (d < 230 && age < 4) v += 0.45; }      // 引到別的敵人那一邊，讓他們去打
    for (const h of L.haz) if (h.r && !h.mine && hyp(h.x - x, h.y - y) < h.r + 12) v -= 1.2;
    if (hurt > 0) for (const p of L.points) if (p.up && p.kind === 3 && Math.abs(p.x - x) < 22 && Math.abs(p.y - y) < 22) v += hurt;
    if (list.length < TOP) list.push({ n, v, late, seen: false }); else { let k = 0; for (let i = 1; i < TOP; i++) if (list[i].v < list[k].v) k = i; if (v > list[k].v) { list[k].n = n; list[k].v = v; list[k].late = late; } }
    if (list.length >= TOP) { worst = 1e9; for (const q of list) if (q.v < worst) worst = q.v; }
  }
  let b = null; const vis = W.vis; vis.fill(0); const nx = f.seen ? clamp(fx + clamp(f.vx, -160, 160) * 0.35, PR, map.PW - PR) : fx, ny = f.seen ? clamp(fy + clamp(f.vy, -160, 160) * 0.35, PR, map.PH - PR) : fy, ahead = f.seen && !map.circleBlocked(nx, ny, PR - 1);
  const seen = (n) => { if (!vis[n]) vis[n] = map.lineOfSight(fx, fy, X[n], Y[n]) ? 1 : 2; return vis[n] === 1; };
  for (const q of list) {
    const x = X[q.n], y = Y[q.n]; q.seen = seen(q.n); if (!q.seen) q.v += R.sight ? 1.5 : 1.1;
    const out = W.exits(q.n); q.v += out <= 1 ? -0.9 : out > 2 ? 0.2 : 0;
    let bare = 0; for (let n = q.n, i = 0; n >= 0 && i < 24; n = W.from[n], i++) if (seen(n)) { bare = A[n]; break; }      // 走到哪裡之前他都看得到我
    q.v -= bare / mv * (R.sight ? 0.9 : 0.5);
    if (ahead && !q.seen && map.lineOfSight(nx, ny, x, y)) q.v -= 0.6;      // 再走幾步就看得到了
    if (!map.lineOfSight(m.x, m.y, x, y)) q.v += 0.45;                    // 他會走到最後看到我的地方：從那裡也看不到的更好
    for (let n = q.n, i = 0; n >= 0 && i < 24; n = W.from[n], i++) q.late = Math.max(q.late, A[n] / mv + 0.05 - Math.max(0, (through ? Math.min(B[n], hyp(X[n] - fx, Y[n] - fy) * 1.15) : B[n]) - ghost) / fv);      // 路上會先被他攔到
    if (q.late > 0) q.v -= 0.8 + q.late;
    if (!b || q.v > b.v) b = q;
  }
  if (!b) return;
  const pts = []; for (let n = b.n; n >= 0 && pts.length < 60; n = W.from[n]) pts.unshift(X[n], Y[n]);
  this.den = { n: b.n, x: X[b.n], y: Y[b.n], late: b.late, seen: b.seen, t: now, next: now + (b.seen || f.d < reach + 60 ? 0.3 : 0.6), id: f.id };
  this.path = { gx: X[b.n], gy: Y[b.n], pts, i: 0, until: now + 2 };
};

// ------------------------------------------------------------------ 躲的時候怎麼用招
// 拖時間的招：[效果幾秒, 分數]。遮眼（他看不到遠處）、封招（放不出技能）、關住、嚇跑、魅惑、拖慢
const HOLDS = {
  whisper: [4, 0.75], dread: [3, 0.8], vortex: [3, 0.35], gravearms: [1.5, 0.3], kiss: [1.2, 0.5], abyss: [3, 0.45], envy: [3, 0.6], shed: [1.5, 0.6], yulenight: [8, 0.8], maw: [2, 0.4],
  kekkai: [4, 0.8], sanzen: [6, 0.55], utter: [2, 0.75], covenant: [15, 1], diffuse: [3, 0.35], opening: [1, 0.2]
};
P.stall = function (k, u, f, now) {
  if (this.mauls(f) && this.rivalOf(f.t)) return this.maulCast(k, u, f, now);                      // V0.50
  const s = about(k), h = HOLDS[k.kind], S = this.stance; if (!S || S === 'fight' || S === 'last') return u;
  if (s.rush || k.kind === 'wrath' || k.kind === 'mount') return null;                             // 位移留著逃（bolt）
  const reach = this.reachOf(f, now), R0 = this.rivalOf(f.t);
  if (R0 && R0.tier === 'even' && (R0.vs[this.look.me.c.id] || NO)[0] > 0 && this.hpf > 0.35 && k === this.topKind()) return null;      // 我克制他：最痛的那一招留到動手的時候
  if (!h) return u && s.lock > 0.3 && f.los && f.d < reach + 30 ? null : u;                       // 不要在他搆得到的地方站著放招
  if (f.still > 0.25 || this.held(now) || !f.los || !this.hittable(f) || (k.kind === 'covenant' && (f.ring || this.shunned(f.id)))) return null;                // 一次用一招，不疊在一起
  if (k.kind === 'maw') return f.chase && f.d > 44 && f.d < 150 && this.look.myTraps.length < (k.max || 2) ? { v: h[1], tol: 9 } : null;
  const R = s.shape === 'self' ? s.r - 8 : s.shape === 'spot' ? s.max + s.r * 0.3 : s.max - 8; if (f.d > R || (f.d > reach && !f.chase)) return null;
  if (s.shape === 'self') return { v: h[1], tol: 9 };
  if (s.shape === 'lock') return { v: h[1], a: f.ang, d: f.d, tol: 0.3 };
  if (s.shape === 'spot') { this.leadTo(f, s.delay); const near = k.kind === 'kekkai' && this.ld < s.r + 16; return { v: h[1] * this.pSpot(f, s.r, s.delay), a: this.la, d: near ? Math.min(s.max, s.r + 24) : Math.min(s.max, this.ld), tol: 0.25 }; }
  const p = this.pLine(f, s.speed, s.r, s.delay); if (p < 0.4) return null; this.leadTo(f, s.delay + (s.speed ? f.d / s.speed : 0)); return { v: h[1] * p, a: this.la, d: this.ld, tol: Math.max(0.06, Math.atan2(s.r * 0.6, f.d)) };
};
// 打得死他的那一下要離他夠遠才出手（做不到就先不殺）
P.mercy = function (f) {
  const R = this.rivalOf(f.t); if (!R || !R.finish || f.d >= R.finish) return false; let hit = this.arm.dmg * (this.arm.gun ? 1.6 : 1.2);
  for (const k of this.ready) hit = Math.max(hit, Math.min(60, about(k).dmg)); return f.hpe <= hit + 4;
};
P.held = function (now) { for (const k of this.look.me.c.allSkills || []) { const h = k && HOLDS[k.kind]; if (h && now - (this.castAt[k.uid] || -99) < h[0]) return true; } return false; };

// 手上還有幾個位移：飛行、瞬移、煙囪、騎馬、衝刺、躍起
P.moves = function () {
  const c = this.look.me.c; let n = this.slipKey() ? 1 : 0; if (c.aux && c.aux.kind === 'flue' && this.look.hud.vc === 0 && this.look.flues.length) n++;
  for (const k of this.ready) if (about(k).rush || k.kind === 'mount') n++; return n;
};
/*
 * 圈已經畫在身上（坍縮、巨尾），走的來不及出去：馬上用位移。轉身要時間，所以挑「轉得最少、又出得了圈」的方向——
 * 從他旁邊衝過去也比留在原地好。會飛起來的（紅翼蝠王、暴怒的粉碎）、瞬移的，不管往哪裡都躲得掉
 */
P.dive = function (now, zone) {
  let z = zone || null; const m = this.look.me; if (!z) for (const d of this.dangers) if (d.touch && d.dmg >= m.hp * 0.8 && d.at - now > 0.04 && d.at - now < 0.8 && hyp(d.x - m.x, d.y - m.y) < d.r + HR + 2 && (!z || d.at < z.at)) z = d;
  if (!z || this.busy || this.muted || this.mounted || CH.lureOf(m.lx).bound) return false;
  const T = z.at - now, R = z.r + HR + 4; if (R - hyp(z.x - m.x, z.y - m.y) < this.spd * (this.st > 12 ? 1.4 : 1) * (T - 0.05)) return false;      // 走得出去
  if (this.flue(now)) return true; const map = this.look.map, key = this.slipKey(); let b = null, bv = -1e9;
  const tryAt = (a, x, y, bit, d, free) => {
    const out = hyp(x - z.x, y - z.y) - R; if (!free && out < 0) return; let v = Math.min(60, Math.max(0, out)) / 60 - Math.abs(adiff(a, this.aim)) * 0.5;
    for (const g of this.near) v -= Math.max(0, 1 - hyp(g.x - x, g.y - y) / 90) * 0.4; if (v > bv) { bv = v; b = { a, d, bit }; }
  };
  for (let i = 0; i < 16; i++) {
    const a = this.aim + i * Math.PI / 8, late = Math.max(0, Math.abs(adiff(a, this.aim)) - 0.45) / 13.5 + 0.034; if (late > T - 0.05) continue;
    if (key) { const to = this.landAt(a, Math.max(key.min, key.max * 0.9)); if (to.d >= key.max * 0.3) tryAt(a, to.x, to.y, key.bit, Math.max(key.min, key.max * 0.9), key.ghost); }
    for (const k of this.ready) {
      const s = about(k); if (!s.rush || k.slot > 2) continue; if (k.kind === 'wrath') { const to = this.landAt(a, s.max); tryAt(a, to.x, to.y, SLOT[k.slot], Math.max(20, to.d), true); continue; }
      if (!s.speed) continue; let L = Math.min(s.max, s.speed * (T - late)); const hit = map.raycast(m.x, m.y, m.x + Math.cos(a) * (L + PR), m.y + Math.sin(a) * (L + PR)); if (hit) L = Math.max(0, hyp(hit.x - m.x, hit.y - m.y) - PR);
      tryAt(a, m.x + Math.cos(a) * L, m.y + Math.sin(a) * L, SLOT[k.slot], s.max, false);
    }
  }
  if (!b) return false;
  this.look2(b.a, b.d, 12); if (Math.abs(adiff(b.a, this.aim)) < 0.5 && this.press(b.bit)) this.stats.dives = (this.stats.dives || 0) + 1; return true;
};
P.bolt = function (f, now) {
  const S = this.stance; if (!S || S === 'fight' || S === 'last' || this.busy || this.muted || this.mounted) return false;
  const hurt = this.moveV < -0.42, hot = f.los && f.on && f.d < this.reachOf(f, now); if (!hurt && !hot) return false;
  const m = this.look.me, c = m.c, w = this.waypoint; if (!w) return false;
  if (c.mount && this.ready.indexOf(c.mount) >= 0 && !(m.fl & FL.SWING)) { if (this.press(IN.SWAP)) { this.stats.bolts = (this.stats.bolts || 0) + 1; return true; } return false; }
  if (!hurt && this.moves() < 2) return false;                                                    // 最後一個位移留到真的要被打到的時候
  const a = Math.atan2(w.y - m.y, w.x - m.x); if (Math.abs(adiff(a, f.ang)) < 1) return false;
  for (const k of this.ready) {
    const s = about(k); if (!s.rush || k.slot > 2) continue; const map = this.look.map, x = m.x + Math.cos(a) * s.max, y = m.y + Math.sin(a) * s.max, hit = k.kind === 'wrath' ? null : map.raycast(m.x, m.y, x, y);
    if (hit && hyp(hit.x - m.x, hit.y - m.y) < s.max * 0.55) continue; if (k.kind === 'wrath' && this.landAt(a, s.max).d < s.max * 0.5) continue;
    this.look2(a, s.max, 8); if (Math.abs(adiff(a, this.aim)) < 0.5 && this.press(SLOT[k.slot])) { this.stats.bolts = (this.stats.bolts || 0) + 1; } return true;
  }
  return false;
};

// ------------------------------------------------------------------ 沒看到他之後、挑目標
// 最近看過、惹不起的人現在大概在哪一帶：回傳那個 Foe（沒有就 null）
P.dread = function (now, age) { let b = null; for (const f of this.foes.values()) { if (!f.t.alive || now - f.t.t > age || !this.rivalOf(f.t)) continue; if (!f.arm.w) armOf(f.t.c, f.t.w, f.t.bits, f.t.fl, f.t.lx, f.t.act, f.arm); const s = this.sizeUp(f, this.rivalOf(f.t), now); if (s === 'fight' || s === 'team') continue; if (!b || f.t.t > b.t.t) b = f; } return b; };
// 他（最近看過、惹不起的人）大概幾秒之內就會來到搆得到我的地方
P.hunted = function (now, sec) {
  const f = this.dread(now, 8); if (!f) return false; const m = this.look.me, gap = hyp(f.t.x - m.x, f.t.y - m.y) - Math.min(240, this.reachOf(f, now)), v = Math.max(80, f.sp) * 1.2; return gap < v * (sec + Math.min(3, now - f.t.t) * 0.4);      // 再遠他的畫面上就看不到我了
};
P.shy = function (now, pl) {
  const f = this.dread(now, 9); if (!f) return false; const m = this.look.me, age = now - f.t.t, d = hyp(f.t.x - m.x, f.t.y - m.y);
  if (age > 5 && d > 330) return false; this.look2(Math.atan2(f.t.y - m.y, f.t.x - m.x), 230, 0.8); pl.id = 'evade'; pl.free = 1; pl.sprint = age < 2 && d < 260 ? 1 : 0.1; this.stance = 'away';
  const den = this.den; if (!den || den.id !== f.id || now > den.next + 0.5 || hyp(den.x - m.x, den.y - m.y) < 26 && age > 2) this.job = () => this.hide(f, this.rivalOf(f.t), this.reachOf(f, now));
  return true;
};
P.wary = function (x, y, now) { const f = this.dread(now, 14); return !!f && hyp(f.t.x - x, f.t.y - y) < 270; };
P.heed = function (f, now) {
  const R = this.rivalOf(f.t); if (!R) return 0; const S = this.sizeUp(f, R, now); if (S === 'fight' && this.famished()) return -0.6; if (S === 'fight' || S === 'last' || S === 'team') return 0;
  return f.d < this.reachOf(f, now) + 50 ? 3 : -1.5;
};

// 場上的東西旁邊要不要多離遠一點（召喚食腐者的祭壇、收割得到的血跡）
P.shun = function (h) {
  if (this.look.mode.coop) return null; const key = h.k === 'zone' ? 'zone' + h.kind : h.k, t = this.look.tracks.get(h.o), R = t && Rivals.of(t.c); return (R && R.avoid && R.avoid[key]) || null;
};
