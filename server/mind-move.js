'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：走位（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 十七種走法（站著、八個方向各走路或衝刺）每一種往前想 0.8 秒：我那時候會在哪裡、對手會在哪裡、
 * 他出得了手的時候搆不搆得到我、子彈會不會剛好飛到那裡、我出手的時候打不打得到他。分數最高的就走。
 * 對手瞄的是「照我剛才的方向再走下去」的位置，所以常常變方向的走法分數自然比較高——這就是閃。
 */
const CFG = require('../shared/config.js');
const { Nav, segClear } = require('./bots.js');
const { Mind, hyp, danger, spacious, gapsOf, clearLine, glide, drift, clamp, adiff, S, SH, PX, PY, FD, DX, DY, DB } = require('./mind.js');

const IN = CFG.IN, PR = CFG.PLAYER_R, HR = CFG.HIT_R;
const FOLLOW = 90, LATE = 2;                                  // 近戰的對手在幾 px 以內多半會一直貼上來；他追的是幾步以前的我
const STEADY = 0.2, KEEP = 0.12;                              // 剛換過方向的幾秒內，除非好很多（幾分）不然不再換：手指沒那麼快，一直抖也不像人
const P = Mind.prototype;
Mind.DX = DX; Mind.DY = DY;

// ------------------------------------------------------------------ 要走遠路的時候：尋路（排隊做）
P.goTo = function (x, y, now) {
  const g = this.path;
  if (g && hyp(g.gx - x, g.gy - y) < 36 && now < g.until) { g.gx = x; g.gy = y; return; }
  const m = this.look.me;
  if (this.job) return;
  this.job = () => {
    const map = this.look.map, r = Nav.of(map, m.c && m.c.vehicle ? m.c.stats.body.walk : 0).find(m.x, m.y, x, y, 5000);      // V0.64：車走另一份路線（一格寬的縫過不去）
    this.path = { gx: x, gy: y, pts: r || [x, y], i: 0, until: this.look.now + 1.6 + this.rnd() * 0.6 };
  };
};
// 下一個要走向哪裡（看得到更後面的點就直接抄過去）
P.nextPoint = function () {
  const g = this.path, m = this.look.me; if (!g) return null;
  const p = g.pts, map = this.look.map;
  while (g.i + 2 < p.length && hyp(p[g.i] - m.x, p[g.i + 1] - m.y) < 12) g.i += 2;
  if (g.i + 2 < p.length) {
    const far = Math.min(p.length - 2, g.i + 12);
    if (segClear(map, m.x, m.y, p[far], p[far + 1], PR + 0.5)) g.i = far; else if (segClear(map, m.x, m.y, p[g.i + 2], p[g.i + 3], PR + 0.5)) g.i += 2;
  }
  const last = g.i + 2 >= p.length, j = last ? g.i : g.i + 2;
  return { x: p[g.i], y: p[g.i + 1], nx: p[j], ny: p[j + 1], last };          // nx、ny：再下一個點（走過頭也沒關係，只要是往那邊）
};

// ------------------------------------------------------------------ 場上的危險：看得到的火、霧、寒氣、手榴彈、正在飛的東西
const area = (out, x, y, r) => { const z = danger('', x, y, 0, 0, 0); z.r = r; out.push(z); return z; };
P.zonesNow = function (now) {
  const L = this.look, m = L.me, out = this.zones; out.length = 0;
  for (const h of L.haz) {
    if (h.mine || (h.o && this.ally(h.o))) continue;
    if (hyp(h.x - m.x, h.y - m.y) > (h.r || 0) + 130) continue;
    let dps = 0, from = 0;
    switch (h.k) {
      case 'fog': dps = 40; break;
      case 'frost': dps = 5; break;
      case 'mist': dps = 13; break;
      case 'zone': dps = h.kind === 1 ? 14 : h.kind === 2 ? 22 : h.kind === 3 ? 45 : h.kind === 4 ? 6 : h.kind === 6 ? 30 : h.kind === 7 ? 60 : 0; break;
      case 'field': dps = 35; break;
      case 'pit': dps = 26; from = h.from; break;
      case 'pour': dps = 110; from = h.from; break;
      case 'flame': dps = 12; break;
      case 'venom': if (!m.c.dragonkin && !m.c.unshaken) dps = 6; break;      // V0.63：地上的毒液（扇形）——踩到慢兩成
      case 'clot': if (Math.abs(hyp(h.x - m.x, h.y - m.y) - h.r) < 26) dps = 5; break;      // V0.43：凝固的血是一圈線，跨過去才會變慢；已經在圈裡、圈外很遠的時候不用管
      case 'world': dps = now - h.born < 0.9 ? 120 : 20; break;
      case 'stain': { const s = this.shun(h); if (s) { const z = area(out, h.x, h.y, h.r + s[0]); z.dps = s[1]; z.to = h.until - now; } continue; }      // 血跡：血宴君王會走過來收
      case 'ward': if (!h.up) { const z = area(out, h.x, h.y, h.r); z.cage = true; z.burst = 26; z.at = Math.max(0.05, h.until - 4 - now); } continue;      // 快落下來了：先跑出去，不要被關在裡面（立起來之後是 this.rings）
      case 'stack': if (L.night && L.night.o === h.o) { const z = area(out, h.x, h.y, 64); z.dps = 14; z.to = L.night.left; } continue;                       // 驚魂夜的時候他的煙囪會伸出長爪
      default: continue;
    }
    if (h.k === 'zone' && h.kind === 5) { const s = this.shun(h); if (s) { const z = area(out, h.x, h.y, h.r + s[0]); z.dps = s[1]; z.to = h.until - now; } continue; }      // 召喚食腐者的祭壇
    if (dps) { const z = area(out, h.x, h.y, h.r + 4); z.dps = dps; z.from = from - now; z.to = h.until - now; z.arc = h.arc || 0; z.ang = h.ang || 0; }
  }
  // 來路不明的禮物盒：可能是會咬人的陷阱，也可能是壞禮物。自己放的才放心
  if (L.boxes.size) for (const b of L.boxes.values()) {
    const t0 = this.boxAt[b.id] || (this.boxAt[b.id] = now);
    if (!b.own && hyp(b.x - m.x, b.y - m.y) < 190) { const z = area(out, b.x, b.y, 30); z.touch = 75; z.from = t0 + 0.85 - now; }      // 放下去一秒之後才會咬人
  }
  // 魔彈射手的法陣：畫好之後一秒射出去，路徑大家都看得到（ph 2 還在畫、3 前搖、4 第七發魔彈：穿過他自己的一整條線）
  if (L.lamp) this.lampZone(now, (x, y, r, dps, left) => { if (hyp(x - m.x, y - m.y) < r + 130) { const z = area(out, x, y, r); z.dps = dps; z.to = left; } });      // V0.54：水晶燈快掉了，不待在下面
  this.mothGraves(now, (x, y, r, dps, left) => { if (hyp(x - m.x, y - m.y) < r + 130) { const z = area(out, x, y, r); z.dps = dps; z.to = left; } });      // V0.51：對手有女妖，剛死過人的地方不站
  this.roseWary(now, (x, y, r) => area(out, x, y, r));      // V0.62：對手有快樂玫瑰——身上快滿了就離開她搆得到的地方；自己的頭在脹就跑出去
  if (this.look.ring === 2 || this.tm.on) this.mothVerso(now, (x, y, r) => area(out, x, y, r));      // V0.53：聲音不見了；她的迴響沒有前搖
  const bm = this.beams; bm.length = 0;
  for (const h of L.haz) if (h.k === 'hex' && h.ph < 5 && !this.ally(h.o)) {
    const ux = Math.cos(h.ang), uy = Math.sin(h.ang), both = h.ph === 4, w = both ? null : L.map.raycast(h.x, h.y, h.x + ux * 1300, h.y + uy * 1300);
    { const dx = m.x - h.x, dy = m.y - h.y; if (Math.abs(dx * uy - dy * ux) < 60 && (both || dx * ux + dy * uy > -30)) this.aimed[h.o] = now; }      // 他正在打我
    bm.push({ x: h.x, y: h.y, ux, uy, both, r: both ? 16 : 10, v: both ? 4200 : 1100, len: w ? hyp(w.x - h.x, w.y - h.y) : 1300, at: h.ph === 2 ? now + 1.1 : h.at, dmg: both ? 150 : 90 });
  }
  this.impLanes(now, bm);                                   // V0.67：禁軍蓄力、衝鋒——地上看得到的那條路徑
  this.lunarBeams(now, bm);                                 // V0.66：月面騎士舉槍了——他面對的那條線（穿牆）
  // 手榴彈：照現在的位置和速度推它會停在哪裡、什麼時候炸
  if (L.nades.length) {
    const mem = this.nadeMem;
    for (const g of L.nades) {
      let q = mem.get(g[0]); if (!q) { q = { x: g[2], y: g[3], vx: 0, vy: 0, t: now, t0: now }; mem.set(g[0], q); }
      if (now > q.t) { q.vx = (g[2] - q.x) / (now - q.t); q.vy = (g[3] - q.y) / (now - q.t); q.x = g[2]; q.y = g[3]; q.t = now; }
      if (g[1] !== 1) continue;
      const z = area(out, q.x + q.vx * 0.36, q.y + q.vy * 0.36, 66); z.burst = 60; z.at = Math.max(0.05, q.t0 + 1.5 - now);
    }
    if (mem.size > 12) for (const [k, q] of mem) if (now - q.t > 2) mem.delete(k);
  }
  for (const d of this.dangers) if (d.k !== 'line') { const z = danger(d.k, d.x, d.y, d.at - now, 0, d.dmg); z.r = d.r; z.burst = d.dmg; z.half = d.half; z.ang = d.ang; z.len = d.len; z.w = d.w; out.push(z); }
  for (const f of this.near) if (f.wind && f.wind.s.shape === 'self') { const z = area(out, f.x, f.y, f.wind.s.r + 6); z.burst = f.wind.s.dmg + 20; z.at = Math.max(0.05, f.wind.at - now); }
  if (L.pact) this.partZone(out, area);
  return out;
};

const hitCone = (z, x, y) => { const dx = x - z.x, dy = y - z.y, d = hyp(dx, dy); return d < z.r + HR && Math.abs(adiff(Math.atan2(dy, dx), z.ang)) < z.half + 0.1; };
const hitBar = (z, x, y) => { const dx = x - z.x, dy = y - z.y, c = Math.cos(z.ang), s = Math.sin(z.ang), al = dx * c + dy * s, of = Math.abs(dy * c - dx * s); return al > -HR && al < z.len + HR && of < z.w + HR + 2; };

// 推不動的人（溫迪戈的不屈）
const heavy = (f) => !!(f.t.c.resist && f.t.c.resist.knockback === 0);

// ------------------------------------------------------------------ 要往哪裡走
const FX = new Float64Array(S + 1), FY = new Float64Array(S + 1), V1 = new Float64Array(9), T1 = new Float64Array(9), ORD = [0, 1, 2, 3, 4, 5, 6, 7, 8], WHO = [null, null, null];
const at0 = (A, t) => { if (t <= 0) return A[0]; if (t >= S * SH) return A[S]; const q = t / SH, i = q | 0; return A[i] + (A[i + 1] - A[i]) * (q - i); };      // 第 t 秒的數字（兩步之間照比例）
const dirOf = (x, y) => { let i = Math.round(Math.atan2(y, x) / (Math.PI / 4)); if (i < 0) i += 8; return (i % 8) + 1; };

// 照這個方向走，接下來每 0.1 秒會在哪裡（from = 從第幾步開始改走這個方向）。回傳走了多遠
P.lay = function (di, run, from) {
  const m = this.look.me, map = this.look.map, sp0 = this.spd * (run ? CFG.SPRINT_MULT : 1);
  if (!from) { PX[0] = m.x; PY[0] = m.y; from = 0; }
  const G = gapsOf(map), W = this.wy.walls; let x = PX[from], y = PY[from], moved = 0;
  for (let s = from + 1; s <= S; s++) {
    if (di) {
      const sp = (s * SH <= this.slowT + 0.05 ? this.spd * this.slowK : sp0) * SH, q = s < 3 ? glide(map, G, x, y, DX[di] * sp, DY[di] * sp) : drift(G, x, y, DX[di] * sp, DY[di] * sp);
      let qx = q.x, qy = q.y;
      if (W) for (let i = 0; i < W.length; i += 3) { const ex = qx - W[i], ey = qy - W[i + 1], r = W[i + 2], d2 = ex * ex + ey * ey; if (d2 < r * r) { const d = Math.sqrt(d2) || 1; qx = W[i] + ex / d * r; qy = W[i + 1] + ey / d * r; } }      // V0.63：敵方林德蠕龍的身體走不過去
      moved += Math.abs(qx - x) + Math.abs(qy - y); x = qx; y = qy;
    }
    PX[s] = x; PY[s] = y;
  }
  return moved;
};

P.walk = function (now) {
  const L = this.look, m = L.me, map = L.map, pl = this.plan;
  if (this.rooted) { this.di = 0; this.run = 0; this.moveBits = 0; return 0; }
  if (this.boardTo && this.boardStep(now)) return this.moveBits;      // V0.64：隊友的車開著後門，走到車尾上車
  const wp = this.waypoint = this.nextPoint();
  { const mv = this.wyrmPass(now, wp); if (mv >= 0) { this.moveBits = mv; return mv; } }      // V0.63：被敵方林德蠕龍的身體擋住——繞過尾巴，或一直擠到翻過去
  // 卡住了：換個方向走開
  if (now - this.stuckAt > 0.5) {
    if (this.di && hyp(m.x - this.stuckX, m.y - this.stuckY) < 5) { this.kick = now + 0.35; this.kickD = 1 + Math.floor(this.rnd() * 8); this.path = null; }
    else if (!this.di && wp && wp.last && this.plan.id === 'loot' && !this.near.length && hyp(m.x - this.stuckX, m.y - this.stuckY) < 5 && hyp(wp.x - m.x, wp.y - m.y) > 3) { this.kick = now + 0.3; this.kickD = dirOf(wp.x - m.x, wp.y - m.y); }      // V0.49：差幾步就到補給了，卻因為旁邊是箱子停下來：直接走過去
    this.stuckX = m.x; this.stuckY = m.y; this.stuckAt = now;
  }
  const a = this.arm, c = this.wk, can = this.canRun && !L.hud.ex && this.st > (this.keep && this.T && this.T.on && this.T.d < 130 && pl.id !== 'retreat' ? this.keep + 4 : 6);      // V0.49.1：快搆得到人就留著下一刀的體力
  // 這一次走位共用的數字
  c.zones = this.zonesNow(now); c.T = this.T && this.T.on ? this.T : null; c.hp = m.hp + Math.min(m.hp, L.hud.ar || 0) * 0.8; c.open = spacious(map); c.G = gapsOf(map); c.wp = wp;
  c.atk = Math.max(0, this.atkAt - now) + a.wu; c.melee = (!a.gun && !this.unarmed && !this.mounted) || a.bash;
  c.shield = a.shield && !(L.hud.gk > 0); c.heavy = !!(m.c.resist && m.c.resist.knockback === 0); c.tm = 9; c.can = can;
  c.sw = c.melee ? this.swAt + a.wu + a.act * 0.5 - now : -1;                 // 揮出去、還沒打到的那一下
  // 腳邊值得順路拿的東西
  c.loot.length = 0;
  for (const q of L.points) if (q.up && Math.abs(q.x - m.x) < 130 && Math.abs(q.y - m.y) < 130) { const g = this.gainOf(q.kind); if (g > 5) c.loot.push(q.x, q.y, Math.min(0.5, g / c.hp)); }
  for (const q of L.items.values()) if (q.kind === 6 && Math.abs(q.x - m.x) < 130 && Math.abs(q.y - m.y) < 130) { const g = this.gainOf(6); if (g > 5) c.loot.push(q.x, q.y, Math.min(0.5, g / c.hp)); }      // V0.54：半邊面具
  this.sparV = c.T && c.melee && pl.wG > 0 && !pl.free && pl.id !== 'retreat' && pl.id !== 'kite' && pl.id !== 'bait' && pl.id !== 'feint' && pl.id !== 'evade' && !m.c.wyrm ? this.spar(now, c.T) : null;      // V0.63：林德蠕龍不進進出出地打（走得慢，退的時候身體還留在原地）
  c.car = m.c.vehicle && L.hud.car ? L.hud.car[0] : null;
  c.cost = pl.sprint >= 1 ? 0.004 : 0.02 + (1 - this.st / 100) * 0.05; c.close = !!(c.melee && c.T && c.T.d < 150 && pl.wG > 0 && !pl.free);
  this.brief(c, now);
  // 先用一種速度把九個方向（含站著）看過一遍，再對最好的幾個細看：換另一種速度、打到之後往後退
  c.best = -1e9; c.bdi = 0; c.brun = 0; const r0 = can && (pl.sprint >= 1 || (this.run && pl.sprint > 0.3) || pl.free) ? 1 : 0;
  for (let di = 0; di < 9; di++) {
    const v = V1[di] = this.tryWay(c, di, di ? r0 : 0, now, false); T1[di] = c.tm;
    let i = di; while (i > 0 && V1[ORD[i - 1]] < v) { ORD[i] = ORD[i - 1]; i--; } ORD[i] = di;                                // 好的排前面
  }
  for (let n = 0; n < 4; n++) {
    const di = ORD[n]; if (V1[di] < -1e8) break;
    if (c.close && T1[di] < 0.55) this.tryWay(c, di, di ? r0 : 0, now, true);
    if (di && can) this.tryWay(c, di, 1 - r0, now, true);
  }
  if (c.bdi !== this.di) this.diAt = now;
  this.di = c.bdi; this.run = c.brun; this.moveV = c.best;
  this.moveBits = DB[c.bdi] | (c.brun ? IN.SPRINT : 0);
  if (c.car !== null) this.carWalk(c, now);               // V0.64：開車的時候，正在打的那幾種計畫改用車的走法
  return this.moveBits;
};
/*
 * V0.64：開車打人的走位。上面那一套是替「兩隻腳」算的——往旁邊閃一步、繞半圈——車做不到，硬照做只會把側面轉給對手。
 * 正在跟看得到的對手打、身邊沒有要躲的東西的時候改成：太遠就往他開，太近就倒車，距離剛好就停下來（手會把車頭轉向準心）。
 * 要撤、要繞路、要躲範圍招的時候照原本的（那些是沿著路線走，車開得了）。
 */
const CAR_FIGHT = new Set(['press', 'poke', 'wait', 'feint', 'bait', 'combo', 'finish', 'farm', 'jump', 'ambush']);
P.carWalk = function (c, now) {
  const pl = this.plan, f = c.T, m = this.look.me;
  if (this.houndHalt(now)) { this.di = 0; this.run = 0; this.moveBits = 0; return; }
  if (!f || !f.los || !f.seen || pl.free > 0 || c.zones.length || !CAR_FIGHT.has(pl.id)) return;      // 不看 kick：車閃不掉子彈，橫著躲只會露出比較長的側面
  const b = pl.band || [170, 330], lo = b[0], hi = Math.max(b[1], lo + 30);
  const di = f.d > hi ? dirOf(f.x - m.x, f.y - m.y) : f.d < lo ? dirOf(m.x - f.x, m.y - f.y) : 0;
  if (di !== this.di) this.diAt = now;
  this.di = di; this.run = 0; this.moveBits = DB[di];
};
// 試一種走法，比目前最好的好就記下來。back = 近戰的時候順便看「打到這一下之後就往後退」（退到他打不到的地方，等下一次好了再進來）
P.tryWay = function (c, di, run, now, back) {
  if (now < this.kick && di !== this.kickD) return -1e9;
  const moved = this.lay(di, run, 0); let base = (this.rnd() - 0.5) * 0.02 - (run ? c.cost : 0);
  if (c.car !== null && di) { const q = Math.abs(adiff((di - 1) * Math.PI / 4, c.car)); base -= Math.min(q, Math.PI - q) * 0.09; }      // V0.64：開車——往前、往後最順，橫著走要先轉車身
  if (di === this.di) base += (run === this.run ? 0.04 : 0.025) + (now - this.diAt < STEADY ? KEEP : 0);
  if (di && moved < this.spd * (run ? CFG.SPRINT_MULT : 1) * S * SH * 0.4) base -= 0.12;                                     // 撞在牆上
  c.di = di; c.run = run; let v = base + this.judge(c, now);
  if (back && c.close && c.tm < 0.55) {
    const f = c.T, from = Math.max(1, Math.round((c.tm + 0.03) / SH)), out = dirOf(PX[from] - f.x || 0.1, PY[from] - f.y);
    if (out !== di) { this.lay(out, c.can ? 1 : 0, from); v = Math.max(v, base + this.judge(c, now) - 0.02); }
  }
  if (v > c.best) { c.best = v; c.bdi = di; c.brun = run; }
  return v;
};
// 每次走位只要算一次的：附近的人每一樣威脅還要幾秒才好；0.8 秒之內怎樣都搆不到我的人不用看
P.brief = function (c, now) {
  const go = this.spd * CFG.SPRINT_MULT * S * SH; let n = 0;
  for (const f of this.near) {
    let far = f.aura ? f.aura.r : 0;
    for (const q of f.near) { q.wait = Math.max(q.k ? this.foeCd(f, q.k, now) : f.ready, f.still); if (q.wait < 0.85) far = Math.max(far, q.R + Math.max(f.v, f.sp) * 1.2); }
    for (const q of f.line) { q.wait = q.at ? Math.max(0, q.at - now) : Math.max(q.k ? this.foeCd(f, q.k, now) : 0, f.still); if (q.use && q.wait <= 0.75) far = Math.max(far, q.max + 8); }
    if (f === c.T || f.d < far + go) { WHO[n++] = f; if (n === 3) break; }
  }
  c.fr = n;
};

// PX、PY 這條路值幾分（一條命的幾成）。順便算出我最早什麼時候打得到目標（c.tm）
P.judge = function (c, now) {
  const L = this.look, m = L.me, map = L.map, pl = this.plan, a = this.arm, myHp = c.hp;
  let v = 0; c.tm = 9;
  if (this.near.length || c.zones.length) v += (c.open(PX[S], PY[S]) - 0.5) * 0.12;                   // 不要被逼進死巷
  // ---- 每個在附近的對手 ----
  for (let i = 0; i < c.fr; i++) {
    const f = WHO[i], main = f === c.T; let fx = f.x, fy = f.y; FD[0] = f.d; FX[0] = fx; FY[0] = fy;
    for (let s = 1; s <= S; s++) {
      const t = s * SH;
      if (t > f.still) {
        // 近戰打到一半，他多半會一直貼上來
        if (f.chase || f.wake || (!f.arm.gun && !f.away && f.d < FOLLOW)) {
          const q = Math.max(0, s - LATE), run = Math.max(f.v, f.sp) * SH;
          const dx = PX[q] - fx, dy = PY[q] - fy, d = hyp(dx, dy) || 1, st = Math.min(run, Math.max(0, d - 12)); fx += dx / d * st; fy += dy / d * st;
        }
        else if (t < 0.45) { fx += f.vx * SH; fy += f.vy * SH; }
      }
      FX[s] = fx; FY[s] = fy; FD[s] = hyp(PX[s] - fx, PY[s] - fy);
    }
    // 跟著人走的一圈（香霧、永恆血夜）：待在裡面愈久愈慘。自己開著的時候反過來，要黏住他
    if (f.aura) { let n = 0; for (let s = 1; s <= S; s++) if (FD[s] < f.aura.r) n++; v -= n * SH * f.aura.dps / myHp * 1.5 * pl.wR; }
    if (main && this.auraR) { let n = 0; for (let s = 1; s <= S; s++) if (FD[s] < this.auraR) n++; v += n * SH * this.auraV / f.val * pl.wG; }
    const losE = main ? clearLine(map, c.G, f.x, f.y, PX[5], PY[5]) : f.los;             // 走過去之後還看不看得到（其他人就當作不會變）
    // 我這一下最早什麼時候打得到他（先打到的人把對方推開，對方那一下多半就落空）
    let tm = 9; const facing = main && c.melee && (f.t.fl & CFG.FL.BLOCK) && f.t.brokenTo < now ? Math.abs(adiff(f.t.aim, Math.atan2(PY[4] - f.y, PX[4] - f.x))) < 1.5 : false;
    if (main && c.melee && !facing) for (let s = 1; s <= S; s++) if (s * SH + 0.03 >= c.atk && FD[s] < a.R - 3 && (s < 4 ? f.los : losE)) { tm = Math.max(c.atk, s * SH - 0.05); break; }      // 隔著牆打不到
    if (main) { c.tm = tm; if (c.sw > -0.04 && !facing && pl.wG > 0) { const g = at0(FD, c.sw + 0.02); if (g < a.R - 1) v += Math.min(1, a.dmg / f.val) * pl.wG; } }
    let th = 9;
    // 隔空指定一個位置的（坍縮）：牆擋不住，看不看得到都一樣算。他可能抓我那一刻站的地方，也可能照我走的方向往前抓一點
    for (const l of f.line) {
      const tf = l.wait; if (!l.spot || tf > 0.75) continue; const mx = tf > 0.08 ? at0(PX, tf - 0.08) : m.x - this.ovx * (0.08 - tf), my = tf > 0.08 ? at0(PY, tf - 0.08) : m.y - this.ovy * (0.08 - tf);
      const t1 = tf + l.delay, qx = at0(PX, t1), qy = at0(PY, t1); if (hyp(mx - at0(FX, tf), my - at0(FY, tf)) > l.max + l.r) continue; let p = 0;
      for (let j = 0; j < 2; j++) { const k = j ? 0.35 : 0, ex = mx + (tf > 0.15 ? (PX[S] - PX[S - 1]) / SH : this.ovx) * k, ey = my + (tf > 0.15 ? (PY[S] - PY[S - 1]) / SH : this.ovy) * k; p += clamp((l.r + HR + 5 - hyp(qx - ex, qy - ey)) / 16, 0, 1) * (j ? 0.6 : 0.4); }
      v -= Math.min(1, l.dmg / myHp) * p * l.use * (losE ? 1 : 0.8) * pl.wR;
    }
    if (f.los || losE) {
      // 他貼身打得到我嗎：好了、搆得到就會出手；出了手就要等下一次
      for (const n of f.near) {
        if (main && this.sparV && n.guard) continue;                             // 普攻的來回：推演過了
        let rdy = n.wait, loss = 0, close = 1e9;
        if (n.guard) {
          const te0 = f.t.swT + n.wu + n.act * 0.5 - now;                          // 已經揮出來、還沒打到的那一下
          if (te0 > (n.firm ? -0.16 : -0.06) && (n.firm || f.still < 0.05)) { const g = n.firm ? Math.min(at0(FD, te0 - 0.1), at0(FD, te0 + 0.05), at0(FD, te0 + 0.16)) - n.R - 5 : at0(FD, te0) - n.R; if (g < 1) { if (n.firm) v -= Math.min(1.2, n.dmg / myHp) * (c.shield && !this.wallBehind(f) ? 0.4 : clamp(1.1 - g / 60, 1.1, 2.2)) * Math.max(1, pl.wR) * (n.bury ? this.maulCover(f, at0(PX, Math.max(0, te0)), at0(PY, Math.max(0, te0)), Math.max(0, te0)) : 1); else loss += n.dmg; th = Math.min(th, Math.max(0, te0)); } }      // V0.45：舉著的大劍看得一清二楚，再急也不要站在裡面（提早 0.1 秒、多離 5 px 算，越裡面越要先走；揮完以前也不要急著進來）
        }
        if (n.beats) {                                                         // 已經在連斬了：每一刀什麼時候到、砍哪個方向都看得出來
          for (const b of n.beats) { const te = b[0] - now; if (te < -0.05 || te > S * SH) continue; const x = at0(PX, te) - f.x, y = at0(PY, te) - f.y; if (x * x + y * y < n.R * n.R && Math.abs(adiff(Math.atan2(y, x), n.ang)) < n.cone) loss += b[1]; }
        }
        else for (let s = 0, h = 0; s <= S && h < 2; s++) {
          const t = s * SH; if (t + 0.03 < rdy) continue; const g = FD[s] - n.R; if (g < close) close = g;
          if (g > (n.k ? -4 : 1)) continue;
          // 出手：打到的時候我還在不在範圍裡
          const te = t + n.wu + n.act * 0.5; let hit;
          if (n.firm && n.wu > 0.6 && (n.R - FD[s]) / Math.max(40, this.spd * 1.25) + 0.3 < n.wu) break;      // V0.45：大劍舉起來要很久，看到他舉再走也來得及
          if (n.time) { let k = 0; for (let j = 0; j < 3; j++) if (at0(FD, te + n.time * j * 0.5) < n.R) k++; hit = k / 3; } else hit = at0(FD, te) + (tm < te && !heavy(f) ? a.kb * (1 - Math.exp(-9 * (te - tm))) : 0) < n.R ? 1 : 0;
          if (hit) { loss += n.dmg * hit * (1 - 0.35 * t) * (te > S * SH ? 0.6 : 1); if (n.guard) th = Math.min(th, te); }
          if (n.k) break; rdy = t + n.cd; h++;
        }
        if (loss) { let r = loss / myHp * n.use; if (c.shield && n.guard && !n.k && !(n.firm && this.wallBehind(f))) r *= 0.35; v -= Math.min(1.2, r) * pl.wR; }
        else if (close < 9) v -= n.dmg / myHp * n.use * 0.2 * (1 - Math.max(0, close) / 9) * pl.wR;
      }
      // 他從遠處打得到我嗎：好了（或醒了）就會對著我出手。瞄的可能是我那一刻的位置，也可能照我的速度預判
      for (const l of f.line) {
        const tf = l.wait; if (tf > 0.75 || !l.use || l.spot) continue;
        const ax = at0(FX, tf), ay = at0(FY, tf), mx = tf > 0.08 ? at0(PX, tf - 0.08) : m.x - this.ovx * (0.08 - tf), my = tf > 0.08 ? at0(PY, tf - 0.08) : m.y - this.ovy * (0.08 - tf);
        const fly = l.delay + (l.speed ? hyp(mx - ax, my - ay) / l.speed : 0), at = tf + fly, px = at0(PX, at), py = at0(PY, at), dd = hyp(px - ax, py - ay);
        if (dd > l.max + 8) continue;
        let p = 0, pb = 0;
        for (let j = 0; j < 2; j++) {
          const w = j ? l.lead * (tf > 0.15 ? 0.6 : 1) : 1 - l.lead, k = fly + 0.12; let ex = mx - ax, ey = my - ay;
          if (j) { ex += (tf > 0.15 ? (PX[S] - PX[S - 1]) / SH : this.ovx) * k; ey += (tf > 0.15 ? (PY[S] - PY[S - 1]) / SH : this.ovy) * k; }
          const el = hyp(ex, ey) || 1, off = Math.abs((px - ax) * ey - (py - ay) * ex) / el; p += clamp(1 - (off - (l.r - 3)) / 9, 0, 1) * w;
          if (l.sd) pb += clamp(1.3 - hyp(px - ax - ex, py - ay - ey) / (l.splash + HR), 0, 1) * w;      // 落地的地方還會炸開
        }
        if (at > S * SH) { p *= 0.7; pb *= 0.7; } if (!losE) { p *= 0.35; pb *= 0.35; }
        let r = (l.dmg * p + (l.sd || 0) * pb) / myHp * l.use; if (c.shield && l.gun) r *= 0.5;
        v -= Math.min(1, r) * pl.wR;
      }
    }
    // 我打得到他嗎
    if (main && pl.wG > 0) {
      for (const k of this.mine) {                                          // 冷卻好了的貼身技能
        let t0 = -1; for (let s = 1; s <= S; s++) if (s * SH >= k.rdy && FD[s] < k.R && (s < 4 ? f.los : losE)) { t0 = s * SH; break; }
        if (t0 >= 0) v += Math.min(1, k.dmg / f.val) * (1 - 0.6 * t0) * pl.wG * (f.still > t0 ? 1 : 0.45);
      }
      if (main && this.sparV) v += this.sparAt(f, PX[3], PY[3], this.spd * (c.run ? CFG.SPRINT_MULT : 1), 3 * SH);
      else if (c.melee) {
        if (tm < 9) { let n = 0; for (let s = 1; s <= S; s++) if (s * SH >= tm && FD[s] < a.R - 3) n++; let g = Math.min(1, a.dmg * Math.min(4, 1 + Math.floor(n * SH / a.cd)) / f.val) * (1 - 0.5 * tm); if (th < tm - 0.02 && f.arm.kb > 11 && !c.heavy) g *= 0.5; v += g * pl.wG; }
        else if (facing) v += 0.02;
      } else if (a.gun && losE) v += Math.min(0.5, this.rateAt(a, FD[5], f.turn, 1) * 0.6 / f.val) * pl.wG;
    }
    if (main && pl.band && !pl.free && !this.sparV) {
      const e = (FD[S] + FD[4]) / 2; let lo = pl.band[0], hi = pl.band[1];
      // 近戰對近戰：他這一下好了就待在他剛好搆不到的地方，等他揮空、還沒好的時候再進去打
      if (c.melee && !f.arm.gun && !f.arm.bash && !a.bash && hi < 80 && f.still < 0.1 && f.ready < 0.2 && !f.t.armless) { lo = f.arm.R + 2; hi = f.arm.R + 18; }
      const dev = e < lo ? lo - e : e > hi ? e - hi : 0;
      v -= (dev < 90 ? dev / 60 : Math.min(3.5, 1.5 + (dev - 90) / 120)) * pl.wB;
    }
    if (main && pl.cover) v += (losE ? -1 : 1) * pl.cover * 0.3;
    // 繞背：同樣划算的走法，挑會走到他背後的（他要先轉過來才打得到我）。他本來就沒在看我的話更值得
    if (main && f.d < (f.blind ? 260 : 120)) v += Math.abs(adiff(Math.atan2(PY[4] - f.y, PX[4] - f.x), f.t.aim)) / Math.PI * (f.blind ? 0.12 : 0.06);
    if (main && !losE && pl.cover <= 0 && f.los) v -= 0.05;
  }
  // ---- 碰到就會死的人突然冒出來：先閃再說，不要還在他猜得到的地方（照原來的方向再走 0.4 秒會到的那一點） ----
  if (now < this.duck) v += Math.min(1, hyp(PX[4] - m.x - this.ovx * 0.4, PY[4] - m.y - this.ovy * 0.4) / 60) * 0.7;
  if (this.tm.apart && now < this.tm.apart.until) v += this.apartAt(PX[5], PY[5]); else if (L.night && this.boxShy()) v += this.huddleAt(PX[5], PY[5]);                       // V0.38：散開
  v += this.ruinFlee(now);                                                  // V0.61：黑紅色蓄力——橫著跑開，離開落點
  if (L.war) v += this.warAt(PX[5], PY[5], now) + this.warAt(PX[2], PY[2], now) * 0.4;      // V0.73：敵人的機槍掃得到的地方、鐵絲網、炮擊前的無人區
  if (map.tokyo) { v += this.edgeAt(PX[5], PY[5], now) * (now < (this.tkInner || 0) ? 1.6 : 1) + (c.T ? this.shoveSpot(c.T, PX[4], PY[4]) : 0); }      // V0.60：不背對邊緣、往外逼人、不站在軌道上
  if (this.wy.back) v += this.wyrmBehind(PX[5], PY[5]);                      // V0.63：遠程的人站在隊友林德蠕龍的身體後面
  if (this.tm.post) v += this.postAt(PX[5], PY[5]);                          // V0.49：照定位站（mind-role.js）
  if (this.tm.shy && this.tm.shy.length) v += this.shyAt(PX[5], PY[5]);      // V0.42：隊友說「小心」的地方
  // ---- 敵方的結界：換到另一邊的走法會被彈回來 ----
  for (const r of this.rings) for (let s = 1; s <= S; s++) { const d = hyp(PX[s] - r.x, PY[s] - r.y); if (r.in ? d > r.r - 2 : d < r.r + 2) { v -= (18 / myHp + 0.12) * (1 - 0.05 * s); break; } }
  // ---- 走向目的地 ----
  if (c.wp && pl.free) {
    const wp = c.wp, d0 = hyp(wp.x - m.x, wp.y - m.y), full = this.spd * 0.4; let d1 = hyp(wp.x - PX[4], wp.y - PY[4]), e = 0;
    for (let s = 1; s < 4; s++) d1 = Math.min(d1, hyp(wp.x - PX[s], wp.y - PY[s]));      // 看的是「最近會到多近」：走過頭沒關係，下一刻會再想一次
    if (!wp.last) { let n1 = 1e9; for (let s = 1; s <= 4; s++) n1 = Math.min(n1, hyp(wp.nx - PX[s], wp.ny - PY[s])); e = hyp(wp.nx - m.x, wp.ny - m.y) - n1; }
    v += (clamp((d0 - d1) / full, -1, 1.55) * 0.2 + clamp((wp.last ? d0 - d1 : e) / full, -1, 1.55) * 0.12) * pl.free;
    if (wp.last && d0 < 40) v += clamp((d0 - d1) / 12, 0, 1) * 0.12 * pl.free;                // 最後一小段：差幾 px 也要走到
    if (wp.last && d0 < 3.5 && !c.di) v += 0.2;
  }
  // ---- 順路拿得到的急救包、護甲片 ----
  for (let i = 0; i < c.loot.length; i += 3) {
    const x = c.loot[i], y = c.loot[i + 1], g = c.loot[i + 2]; let s = 1; for (; s <= S; s++) if (hyp(PX[s] - x, PY[s] - y) < CFG.PICKUP_RADIUS - 1) break;
    if (s <= S) v += g * (1 - 0.05 * s); else v += g * 0.35 * clamp((hyp(m.x - x, m.y - y) - hyp(PX[S] - x, PY[S] - y)) / 100, -1, 1);
  }
  // ---- 正在飛過來的子彈、飛戟、血團 ----
  for (const b of this.bullets.values()) {
    const e = now - b.t0, bx = b.x + b.ux * b.v * e, by = b.y + b.uy * b.v * e, al = (m.x - bx) * b.ux + (m.y - by) * b.uy; if (al < -4 || al > b.v * 0.7) continue;
    const at = clamp(al / b.v, 0, 0.79), px = at0(PX, at), py = at0(PY, at), off = Math.abs((px - bx) * b.uy - (py - by) * b.ux); if (off < HR + 6) v -= b.dmg / myHp * (c.shield ? 0.3 : 1) * clamp((HR + 6 - off) / 7, 0, 1);
  }
  for (const b of this.beams) {
    const al0 = (m.x - b.x) * b.ux + (m.y - b.y) * b.uy; if (!b.both && (al0 < -90 || al0 > b.len + 90)) continue;
    const at = b.at - now + Math.abs(al0) / b.v; if (at < -0.05) continue; const q = Math.min(at, S * SH), dx = at0(PX, q) - b.x, dy = at0(PY, q) - b.y, al = dx * b.ux + dy * b.uy; if (!b.both && (al < -HR || al > b.len + HR)) continue;
    v -= Math.min(1.1, b.dmg / m.hp) * clamp((b.r + 9 - Math.abs(dx * b.uy - dy * b.ux)) / 9, 0, 1) * (at > S * SH ? 0.6 : 1);
  }
  if (this.spears.size) for (const sp of this.spears.values()) if (sp.o !== m.id) v -= this.spearRisk(sp, now, myHp);
  for (const d of this.dangers) if (d.k === 'line') {
    // 沿著線過來的東西：每一步看它那時候飛到哪裡，離我多近（splash = 停下來的地方還會炸開）
    const len = hyp(d.x1 - d.x, d.y1 - d.y) || 1, ux = (d.x1 - d.x) / len, uy = (d.y1 - d.y) / len; let hit = 0;
    for (let s = 0; s < S && !hit; s++) {
      const a0 = clamp((now + s * SH - d.t0) * d.v, 0, len), a1 = clamp((now + (s + 1) * SH - d.t0) * d.v, 0, len); if (a1 <= a0) continue;
      for (let j = 0; j < 4; j++) { const q = (j + 0.5) / 4, al = a0 + (a1 - a0) * q, dx = PX[s] + (PX[s + 1] - PX[s]) * q - d.x - ux * al, dy = PY[s] + (PY[s + 1] - PY[s]) * q - d.y - uy * al, of = Math.abs(dx * uy - dy * ux), dd = hyp(dx, dy); if (dd < d.r + 14 + d.v * SH * 0.13) hit = Math.max(hit, clamp((d.r + 13 - of) / 13, 0, 1)); }      // 估得沒那麼準：差一點點閃過的也算危險
    }
    if (hit) v -= Math.min(1.1, d.dmg / myHp) * hit;
    else if (d.splash) { const at = clamp(d.t0 + len / d.v - now, 0, 0.79), dd = hyp(at0(PX, at) - d.x1, at0(PY, at) - d.y1); if (dd < d.splash + 6) v -= d.dmg / myHp * 0.6; }
  }
  // ---- 站著會受傷的地方、快爆炸的地方 ----
  for (const z of c.zones) {
    if (z.touch) { for (let s = 0; s <= S; s++) if (s * SH >= z.from && hyp(PX[s] - z.x, PY[s] - z.y) < z.r) { v -= Math.min(1.1, z.touch / myHp) * (1 - 0.03 * s); break; } }      // 碰到就中
    else if (z.burst) {
      const s0 = Math.min(S, Math.round(clamp(z.at, 0, 0.8) / SH)), late = z.at > 0.8 ? 0.6 : 1, x1 = PX[s0], y1 = PY[s0];
      if (z.k === 'cone' ? hitCone(z, x1, y1) : z.k === 'bar' ? hitBar(z, x1, y1) : hyp(x1 - z.x, y1 - z.y) < z.r + HR) { const d = z.k === 'cone' || z.k === 'bar' ? 0 : hyp(x1 - z.x, y1 - z.y) / z.r; v -= Math.min(1.1, z.burst / myHp) * (1 - d * 0.4) * late; }
    } else {
      let n = 0; for (let s = 1; s <= S; s++) { const t = s * SH; if (t < z.from || t > z.to) continue; const dx = PX[s] - z.x, dy = PY[s] - z.y; if (dx * dx + dy * dy < z.r * z.r && (!z.arc || Math.abs(adiff(Math.atan2(dy, dx), z.ang)) < z.arc * Math.PI / 360)) n++; }
      if (n) {
        v -= n * SH * z.dps / myHp * 1.4;
        const rest = z.r - hyp(PX[S] - z.x, PY[S] - z.y); if (rest > 0 && z.to > 0.8) v -= Math.min(z.to - 0.8, rest / Math.max(30, this.spd)) * z.dps / myHp * 1.4;
      }
    }
  }
  return v;
};

// 飛戟：正在飛（線上的人被貫穿）、快落地（那附近會炸）、插著等一下飛回主人手上（主人和它之間的線）
P.spearRisk = function (sp, now, myHp) {
  if (sp.out && now < sp.t1 + 0.05) {
    const T = Math.max(0.05, sp.t1 - sp.t0); let r = 0;
    for (let s = 0; s <= S; s++) {
      const k = (now + s * SH - sp.t0) / T; if (k < 0 || k > 1) continue;
      const x = sp.x0 + (sp.x1 - sp.x0) * k, y = sp.y0 + (sp.y1 - sp.y0) * k, ux = (sp.x1 - sp.x0) / T * SH, uy = (sp.y1 - sp.y0) / T * SH, L2 = ux * ux + uy * uy || 1, q = clamp(((PX[s] - x) * ux + (PY[s] - y) * uy) / L2, 0, 1);
      if (hyp(PX[s] - x - ux * q, PY[s] - y - uy * q) < 14) { r = 120 / myHp; break; }
    }
    const at = clamp(sp.t1 - now, 0, 0.8), s1 = Math.min(S, Math.round(at / SH)), d = hyp(PX[s1] - sp.x1, PY[s1] - sp.y1);
    if (d < 70) r += 80 / myHp * (d < 62 ? 1 : 0.5) + (62 - Math.min(62, d)) * 0.002;
    return Math.min(1.3, r);
  }
  if (sp.stay) {
    const o = this.foes.get(sp.o), left = sp.back - now; if (!o || !o.on || left > 0.8 || left < -0.8) return 0;
    const dx = o.x - sp.x0, dy = o.y - sp.y0, L2 = dx * dx + dy * dy || 1; let r = 0;
    for (let s = 1; s <= S; s++) { const q = clamp(((PX[s] - sp.x0) * dx + (PY[s] - sp.y0) * dy) / L2, 0, 1); if (s * SH >= left && hyp(PX[s] - sp.x0 - dx * q, PY[s] - sp.y0 - dy * q) < 15) r = 60 / myHp; }
    return r;
  }
  return 0;
};
