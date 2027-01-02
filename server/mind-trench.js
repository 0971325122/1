'use strict';
/*
 * PIXEL ARENA V0.73 - 夢魘的大腦：戰壕的炮擊、重機槍、鐵絲網、彈坑（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 只看地圖資料的 trench 和自己的畫面，不看地圖 id。別的地圖 look.war 是 null，全部跳過。
 *   look.war  { next 還有幾秒下一次炮擊（畫面上方大家都看得到的倒數）, guns: [{ by 最後看到是誰在用, hot 過熱到什麼時候, aim 槍口朝哪, t 什麼時候看到的 }] }（senses.js：槍要在鏡頭裡才看得到）
 *   look.seat 自己在第幾挺機槍上（-1 = 沒有）、look.heat 那一挺的熱度
 *
 *   紅圈      畫面上看得到的每一個都當成「幾秒後砸在那裡的一圈」（this.falls，learn 裡面），走位和位移都會躲
 *   warTick   每次想的時候：喊話、看到的機槍在不在打
 *   warIdle   沒有人可以打：炮擊快來了就待在戰壕裡（在無人區就先回戰壕）；看得到有人在穿越無人區、旁邊有空的機槍就去上槍
 *   warPlan   正在跟人打：同樣兩件事；他在機槍上就不從正面衝，等過熱再衝、或從旁邊繞
 *   warAt     走位的扣分：敵人有人的機槍掃得到的地方、鐵絲網；炮擊快來的時候站在無人區
 *   gunner    在槍上：挑人、算提前量、快過熱就放一下、有人從旁邊摸上來或自己頭上有紅圈就下槍
 */
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');

const P = Mind.prototype, IN = CFG.IN, FL = CFG.FL, T = 16, D2R = Math.PI / 180, SPOT = { x: 0, y: 0 };
// 可以調的數字
const KNOB = {
  soon: 4.5,                             // 炮擊剩幾秒就開始往戰壕躲
  after: 7.5,                            // 第一個紅圈之後幾秒算打完
  seek: 230,                             // 離機槍多遠以內會考慮去用它
  clear: 105,                            // 對手比這個還近就不去上槍
  rest: 0.84, again: 0.4,                // 熱度到多少放開、降到多少再打
  bored: 3.2,                            // 在槍上幾秒沒有人可以打就離開
  flank: 62,                             // 有人摸到這麼近（不在槍口前面）就下槍
  lane: 0.42,                            // 站在敵人機槍掃得到的地方扣幾成
  wire: 0.16,                            // 踩在鐵絲網上扣幾成
  open: 0.2                              // 炮擊快來的時候站在無人區扣幾成
};

P.warOf = function () { return this.look.war ? this.look.map.trench : null; };
const fresh = () => ({ until: -1e9, useAt: 0, bored: 0, rest: false, want: null, stay: -1e9, fired: [-1e9, -1e9], leave: 0, rush: -1e9, pin: null, take: null, hide: null });
P.warState = function () { return this.war || (this.war = fresh()); };
// 炮擊快來了、或正在落
P.stormy = function (now) { const W = this.look.war, S = this.warState(); return !!W && ((W.next >= 0 && W.next < KNOB.soon) || now < S.until); };
P.exposed = function (x, y) { const w = this.look.map.war; return w.nml(x, y) && w.band(x, y) < 0; };

P.warTick = function (now, mates) {
  const K = this.warOf(); if (!K) return; const W = this.look.war, S = this.warState(), m = this.look.me, L = this.look;
  for (const f of this.near) if (f.seen && now - f.t.shotT < 0.4) for (let i = 0; i < 2; i++) if (W.guns[i].by === f.id) S.fired[i] = now;
  if (!this.tm.on) return; this.theirs(0);                                 // 出生在哪一邊：還在第三道戰壕的時候記下來
  // 炮擊來了：自己或看得到的隊友還在無人區
  if (W.next >= 0 && W.next < 6 && (this.exposed(m.x, m.y) || mates.some((o) => o.seen && this.exposed(o.x, o.y)))) this.callOut('barrage', 0, { x: m.x, y: m.y }, now, 40, undefined, 4);
  for (let i = 0; i < 2; i++) {
    const g = K.guns[i], q = W.guns[i], foe = q.by && q.by !== L.id && !this.ally(q.by); if (now - q.t > 1) continue;
    if (q.hot > now + 1.5 && (foe || !q.by)) this.callOut('gunhot', 0, { x: g.x, y: g.y }, now, 7, undefined, 3);
    else if (foe && now - S.fired[i] < 1) this.callOut('pingun', q.by, { x: g.x, y: g.y }, now, 14, undefined, 4);
    else if (!q.by && q.hot <= now && hyp(m.x - g.sx, m.y - g.sy) < 260 && this.theirs(i) && L.mode.guns !== false) { if (this.callOut('takegun', 0, { x: g.x, y: g.y }, now, 24, undefined, 4)) S.take = { i, until: now + 6 }; }
  }
};
// 這挺槍在對方那一半：自己這一隊大多從哪一邊出來（分隊的模式才分得出來）
P.theirs = function (i) { const S = this.warState(), map = this.look.map; if (!this.look.mode.teams) return false; if (S.home === undefined) { const m = this.look.me; if (map.war.band(m.x, m.y) === 2) S.home = m.x < map.PW / 2 ? 0 : 1; else return false; } return S.home !== i; };

// ------------------------------------------------------------------ 走位：這一點扣多少（judge 叫的）
P.warAt = function (x, y, now) {
  const K = this.warOf(), w = this.look.map.war, W = this.look.war, S = this.warState(), me = this.look.me; let v = 0; const float = me.c.phase || me.c.vehicle;
  if (!float && w.wired(x, y)) v -= KNOB.wire;
  for (let i = 0; i < 2; i++) { const k = this.laneAt(K, W, S, i, x, y, now); if (k) v -= KNOB.lane * k * (w.pitAt(x, y) >= 0 ? 0.45 : 1); }
  if (this.stormy(now) && this.exposed(x, y)) v -= KNOB.open;
  return v;
};
// 第 i 挺敵人的機槍掃不掃得到 (x, y)：0 = 掃不到、1 = 正在打、沒在打就小一點
P.laneAt = function (K, W, S, i, x, y, now) {
  const q = W.guns[i], g = K.guns[i]; if (!q.by || q.by === this.look.id || this.ally(q.by) || q.hot > now + 0.35 || now - q.t > 6) return 0;
  const dx = x - g.mx, dy = y - g.y, d = hyp(dx, dy); if (d > K.gun.range + 8 || Math.abs(adiff(Math.atan2(dy, dx), g.face)) > K.gun.arc * D2R / 2 + 0.05) return 0;
  return this.look.map.lineOfSight(g.mx, g.y, x, y) ? (now - S.fired[i] < 4 ? 1 : 0.4) : 0;
};
P.inLane = function (x, y, now) { const K = this.warOf(), W = this.look.war, S = this.warState(); return Math.max(this.laneAt(K, W, S, 0, x, y, now), this.laneAt(K, W, S, 1, x, y, now)); };

// ------------------------------------------------------------------ 躲炮擊
// 可以躲的地方：第一、二道戰壕裡每隔幾格一個點，加上坦克殘骸的四邊（擋得住一半的方向，比戰壕差一點）
const covers = new WeakMap();
function coversOf(map) {
  let o = covers.get(map.trench); if (o) return o; o = []; const K = map.trench, w = map.war;
  for (let y = 2; y < map.H - 2; y += 2) for (let x = 14; x < map.W - 14; x++) { const X = x * T + 8, Y = y * T + 8, b = w.band(X, Y); if ((b === 0 || b === 1) && !map.circleBlocked(X, Y, 9)) o.push({ x: X, y: Y, more: b * 30 }); }
  for (const [a, b] of [[-1, 0], [1, 0], [0, 1]]) o.push({ x: K.tank.x + a * (K.tank.w / 2 + 9), y: K.tank.y + b * (K.tank.h / 2 + 9), more: 75 });
  covers.set(map.trench, o); return o;
}
P.shelter = function (now) {
  const S = this.warState(), m = this.look.me; if (S.hide && now < S.hide.until) return S.hide; let b = null, bv = 1e9;
  for (const c of coversOf(this.look.map)) { let v = hyp(c.x - m.x, c.y - m.y) + c.more; for (const f of this.near) if (f.seen) v += Math.max(0, 130 - hyp(c.x - f.x, c.y - f.y)) * 1.2; if (this.inLane((c.x + m.x) / 2, (c.y + m.y) / 2, now)) v += 60; if (v < bv) { bv = v; b = c; } }
  return b ? (S.hide = { x: b.x, y: b.y, until: now + 1.2 }) : null;
};

// ------------------------------------------------------------------ 要不要去上槍
// 第 i 挺現在打得到幾個人（正在穿越無人區的）
P.gunPrey = function (i, now) {
  const K = this.warOf(), g = K.guns[i], map = this.look.map; let v = 0;
  for (const f of this.foes.values()) {
    if (!f.t.alive || now - f.t.t > 1.6 || (f.t.fl & FL.INVULN) || (f.t.c && f.t.c.supple)) continue; const x = f.seen ? f.x : f.t.x, y = f.seen ? f.y : f.t.y, d = hyp(x - g.mx, y - g.y);
    if (!this.exposed(x, y) || d > K.gun.range - 15 || d < 30 || Math.abs(adiff(Math.atan2(y - g.y, x - g.mx), g.face)) > K.gun.arc * D2R / 2 - 0.05 || !map.lineOfSight(g.mx, g.y, x, y)) continue;
    v += map.war.pitAt(x, y) >= 0 ? 0.6 : 1;
  }
  return v;
};
P.gunPick = function (now) {
  const K = this.warOf(), W = this.look.war, S = this.warState(), L = this.look, m = L.me; if (L.mode.guns === false || m.c.vehicle || this.mounted || this.busy || this.hpf < 0.3 || this.load().n || now < S.stay) return -1;
  let b = -1, bv = 0;
  for (let i = 0; i < 2; i++) {
    const g = K.guns[i], q = W.guns[i], d = hyp(g.sx - m.x, g.sy - m.y); if (d > KNOB.seek || (q.by && q.by !== L.id) || q.hot > now + d / 90) continue;
    let near = 1e9; for (const f of this.near) if (f.seen) near = Math.min(near, hyp(f.x - g.sx, f.y - g.sy), f.d); if (near < KNOB.clear) continue;
    const n = this.gunPrey(i, now) + (S.take && S.take.i === i && now < S.take.until ? 0.7 : 0), v = n * 1.2 - d / 190; if (n > 0 && v > bv) { bv = v; b = i; }
  }
  return b;
};
// 走過去、按 F
P.gunGo = function (i, pl, now) {
  const g = this.warOf().guns[i], S = this.warState(), m = this.look.me, d = hyp(g.sx - m.x, g.sy - m.y);
  pl.id = 'mangun'; pl.band = null; pl.free = 1; pl.sprint = 1; pl.cover = 0; pl.wG *= 0.5; this.goTo(g.sx, g.sy, now); this.note1('gunner', 'mangun');
  if (d < 17 && now >= S.useAt) { S.useAt = now + 0.5; S.bored = now; S.rest = false; this.hand.use(); this.stats.guns = (this.stats.guns || 0) + 1; }
  return true;
};

// 沒有人可以打的時候（roam 最前面叫）。回傳 true = 決定好了
P.warIdle = function (now, pl) {
  const K = this.warOf(); if (!K) return false; const m = this.look.me;
  const i = this.stormy(now) && this.exposed(m.x, m.y) ? -1 : this.gunPick(now); if (i >= 0) { this.scout = null; this.way('mangun', 0.8, 0.2, 'gunner'); return this.gunGo(i, pl, now); }
  if (!this.stormy(now) || this.load().n) return false;
  const c = this.exposed(m.x, m.y) ? this.shelter(now) : { x: m.x, y: m.y }; if (!c) return false;      // 已經在戰壕裡：等它打完再出去
  this.scout = null; pl.id = 'shelter'; pl.sprint = this.exposed(m.x, m.y) ? 1 : 0; this.way('shelter', 0.8, 0.1, 'storm'); this.goTo(c.x, c.y, now); this.stats.hides = (this.stats.hides || 0) + 1; return true;
};
// 沒有線索的時候可以去看看的地方：坦克旁邊、中央的補給、兩邊的第一道戰壕（分隊的模式只看對面那一邊）。多放幾份，比較常被挑到
P.warSpots = function () {
  const S = this.warState(), map = this.look.map, K = map.trench; this.theirs(0); const key = S.home === undefined ? 2 : S.home; if (S.spots && S.spotsOf === key) return S.spots; const o = [], r = map.supplies[K.rich.i];
  const add = (x, y) => { if (!map.circleBlocked(x, y, 7)) o.push({ x, y }); };
  add(r.x - 20, r.y - 8); add(r.x + 20, r.y - 8); add(K.tank.x, K.tank.y + 34); for (const y of [130, 300, 436, 606]) for (const s of [0, 1]) if (key === 2 || s !== key) { add(s ? map.PW - 424 : 424, y); add(s ? map.PW - 280 : 280, y); }
  S.spotsOf = key; return (S.spots = o.concat(o, o));
};
// 正在跟人打（makePlan 裡叫）。會改 pl、也可能排一條路。away = 已經決定要去別的地方了（撤退、會合…）：只看炮擊
P.warPlan = function (f, pl, now, away) {
  const K = this.warOf(); if (!K || pl.id === 'last') return; const W = this.look.war, S = this.warState(), m = this.look.me, kill = f.hpe < 25 && f.d < 80;
  const i = f.d > KNOB.clear && !away ? this.gunPick(now) : -1;
  if (i >= 0 && !kill && !(this.stormy(now) && this.exposed(m.x, m.y))) { this.gunGo(i, pl, now); return; }
  if (this.stormy(now) && this.exposed(m.x, m.y) && f.d > 95 && !kill && !this.load().n) { const c = this.shelter(now); if (c) { pl.id = 'shelter'; pl.band = null; pl.free = 1; pl.sprint = 1; pl.cover = 0; pl.wG *= 0.6; this.note1('storm', 'shelter'); this.goTo(c.x, c.y, now); this.stats.hides = (this.stats.hides || 0) + 1; return; } }
  if (away) return;
  // 他在機槍上
  for (let j = 0; j < 2; j++) {
    if (W.guns[j].by !== f.id || now - W.guns[j].t > 3) continue; const g = K.guns[j], hot = W.guns[j].hot - now;
    if (hot > 0.6 || now < S.rush) { pl.id = 'press'; pl.wG *= 1.35; pl.wR *= 0.7; pl.sprint = 1; pl.cover = 0; this.note1('cooling', 'press'); }      // 過熱：現在衝
    else if (this.laneAt(K, W, S, j, m.x, m.y, now)) {                       // 在他的射界裡：不直衝，離開那一片，從兩端的木梯繞進戰壕
      const up = m.y < g.y ? -1 : 1, x = g.x + Math.cos(g.face) * -40, y = clamp(g.y + up * 176, 40, this.look.map.PH - 40); pl.id = 'flank'; pl.band = null; pl.wG *= 0.4; pl.free = 0.9; pl.sprint = 1; this.note1('lane', 'flank'); this.goTo(x, y, now); this.stats.lanes = (this.stats.lanes || 0) + 1;
    }
  }
};
// 挑對手的加分：隊友說壓住機槍，而且我打得到他（不是從正面）
P.warPick = function (f, now) { const S = this.warState(), K = this.warOf(), W = this.look.war, q = S.pin; if (!q || now > q.until || q.who !== f.id) return 0; for (let i = 0; i < 2; i++) if (W.guns[i].by === f.id) { const m = this.look.me, a = Math.abs(adiff(Math.atan2(m.y - f.y, m.x - f.x), W.guns[i].aim)); return a > K.gun.shield * D2R / 2 ? 0.45 : 0.1; } return 0; };

// ------------------------------------------------------------------ 在槍上
P.gunner = function (now) {
  const K = this.warOf(), L = this.look, m = L.me, S = this.warState(), i = L.seat, g = K.guns[i], R = K.gun, half = R.arc * D2R / 2; if (this.plan) this.plan.id = 'gunning'; this.moveBits = 0; this.di = 0;
  let out = false, t = null, bv = -1e9, close = 1e9;
  for (const d of this.dangers) if (d.at > now && d.at - now < 1.3 && hyp(d.x - m.x, d.y - m.y) < (d.r || 0) + 8) out = true;      // 自己頭上有紅圈
  for (const f of this.near) {
    if (!f.seen || !f.t.alive) continue; const x = f.x, y = f.y, d = hyp(x - g.mx, y - g.y), a = adiff(Math.atan2(y - g.y, x - g.mx), g.face), front = Math.abs(a) < half && d > 12 && L.map.lineOfSight(g.mx, g.y, x, y);
    close = Math.min(close, f.d); if (f.d < KNOB.flank && !(front && d > 24)) out = true;
    if (!front || d > R.range - 4 || (f.t.fl & FL.INVULN) || (f.t.c && f.t.c.supple)) continue;
    const v = (this.exposed(x, y) ? 1 : 0.5) - d / 420 + 30 / Math.max(20, f.hpe) * 0.5 - (L.map.war.pitAt(x, y) >= 0 ? 0.35 : 0) - Math.abs(adiff(Math.atan2(y - g.y, x - g.mx), this.aim)) * 0.15; if (v > bv) { bv = v; t = f; }
  }
  const hot = L.war.guns[i].hot - now; if (t) S.bored = now;
  if (now - this.hurtAt < 0.6 && this.hpf < 0.35) out = true; if (hot > 2 && close < 170) out = true; if (now - S.bored > KNOB.bored) out = true;
  if (out && now >= S.useAt) { S.useAt = now + 0.5; S.stay = now + (now - S.bored > KNOB.bored ? 2 : 4); this.planAt = 0; this.hand.use(); return; }
  if (!t) { this.look2(g.face + Math.sin(now * 0.7) * 0.5, 200, 3); return; }
  const o = this.where(t, hyp(t.x - g.mx, t.y - g.y) / R.speed + 0.08, SPOT), a = Math.atan2(o.y - g.y, o.x - g.mx); this.look2(a, hyp(o.x - m.x, o.y - m.y), 9);
  if (L.heat >= KNOB.rest && t.hpe > 14) S.rest = true; else if (L.heat <= KNOB.again) S.rest = false;      // 快過熱就放一下；他只剩一點點就打完
  if (!S.rest && hot <= 0 && Math.abs(adiff(a, this.aim)) < 0.1) this.bits |= IN.FIRE;
};

// 聽到隊友說的
const WAR_HEAR = {
  barrage(M, m, now) { const S = M.warState(); S.until = Math.max(S.until, now + 5); return { yes: true, news: true }; },
  gunhot(M, m, now) { M.warState().rush = now + 2.6; return { yes: true, news: true }; },
  pingun(M, m, now) { M.warState().pin = { who: m.who, until: now + 5 }; return { yes: true, news: true }; },
  takegun(M, m, now) {
    const K = M.warOf(), S = M.warState(), me = M.look.me; if (!K) return null; const i = Math.abs(m.x - K.guns[0].x) < 60 ? 0 : 1, d = hyp(me.x - K.guns[i].sx, me.y - K.guns[i].sy); if (d > KNOB.seek) return { no: 'far', news: false };
    for (const o of M.knownMates(now)) if (hyp(o.x - K.guns[i].sx, o.y - K.guns[i].sy) + 12 < d) return { no: 'taken', news: false }; S.take = { i, until: now + 6 }; return { yes: true, news: true };
  }
};
module.exports = { WAR_HEAR, KNOB, Book };
