'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：模式的目標（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 *   objective  手上沒有對手的時候該去哪裡（回傳 { x, y, id } 或 null）
 *   errand     看得到對手，但模式的事情更重要：直接改計畫，回傳 true
 *   goalBoost  挑目標時多看重誰
 *   spills     這一招放了會把背著的禮物掉在原地
 *
 * 偷禮物（look.map.heist 有東西的時候）：背滿了、或快沒命了就回自己的煙囪；手上空的去撿看得到的，看不到就照身邊的箭頭走；
 * 背著禮物的對手優先打。知道的只有畫面上看得到的禮物、和自己身邊那個「往最近的禮物」的箭頭（look.guide）。
 */
const { Mind, hyp, clamp } = require('./mind.js');

const P = Mind.prototype;
const SPILL = { impale: 1, sever: 1, wrath: 1, assault: 1, lash: 1, pikes: 1, blink: 1, flue: 1, opening: 1 };      // 會飛起來、瞬移的招（規則說明寫在圖鑑裡）

P.heist = function () { const L = this.look; return L.map.heist && L.mode.heist && L.match[0] === 1 ? L.map.heist : null; };
P.load = function () { if (this.look.mode.ctf) { const C = this.ctf(); return C && C.mine ? { n: 3, pts: 5, flag: true } : { n: 0, pts: 0 }; } const q = this.look.hud.hq; let n = 0; if (q) for (const s of q) n += s; return { n: q ? q.length : 0, pts: n }; };
P.spills = function (kind) { if (this.look.mode.ctf) return this.flagSpills(kind); return !!(this.look.hud.hq && this.look.hud.hq.length && SPILL[kind]); };

// 最划算的禮物：近的、大的優先；隊友比較近的讓給他
P.bestGift = function () {
  const L = this.look, m = L.me; let b = null, bv = 1e9; if (this.boxShy()) { this.wantGift = 0; return null; }      // 驚魂夜（V0.38）：地上的盒子可能是陷阱
  for (const g of L.gifts.values()) {
    if (g.own || this.duds.has(g.id)) continue;
    const d = hyp(g.x - m.x, g.y - m.y); let s = d - (g.big ? 90 : 0) - (g.id === this.wantGift ? 40 : 0);
    for (const t of L.tracks.values()) if (t.alive && t.seen && !this.hostile(t) && hyp(t.x - g.x, t.y - g.y) < d * 0.8) s += 150;
    s += this.teamGift(g, d);                                                      // V0.35：畫面外的隊友說過自己在那附近
    for (const f of this.foes.values()) if (f.on && hyp(f.x - g.x, f.y - g.y) < 60) s += 60;
    if (s < bv) { bv = s; b = g; }
  }
  // 已經踩在上面了卻撿不起來：不是要運送的禮物，不要一直站在那裡等
  if (b && hyp(b.x - m.x, b.y - m.y) < 9) { if (this.standOn !== b.id) { this.standOn = b.id; this.standAt = L.now; } else if (L.now - this.standAt > 0.8) { this.duds.add(b.id); if (this.duds.size > 40) this.duds.clear(); } } else this.standOn = 0;
  this.wantGift = b ? b.id : 0;
  return b;
};
// 回自己的煙囪旁邊（煙囪本身擋路，站到那一圈裡就好）
P.homeSpot = function (H) {
  const m = this.look.me, C = this.look.mode.heist, h = H.stacks[m.team] || H.stacks[0], d = hyp(h.x - m.x, h.y - m.y), k = Math.min(1, (C.zone - 14) / Math.max(1, d));
  return { x: h.x + (m.x - h.x) * k, y: h.y + (m.y - h.y) * k, d };
};
P.objective = function (now) {
  if (this.look.mode.ctf) return this.flagGoal(now);      // V0.69：奪旗（mind-flag.js）
  const H = this.heist(); if (!H) return null; const L = this.look, m = L.me, C = L.mode.heist, w = this.load(), home = this.homeSpot(H), g = w.n < C.carry ? this.bestGift() : null;
  const T = H.tree, dt = hyp(T.x - m.x, T.y - m.y), left = L.match[1] < 0 ? 999 : L.match[1], late = left < home.d / 62 + 5;
  if (w.n && home.d < C.zone - 4) return { x: m.x, y: m.y, id: 'deliver' };
  if (w.n && (w.n >= C.carry || late || this.hpf < 0.4)) return { x: home.x, y: home.y, id: 'carry' };
  if (g && (!w.n || hyp(g.x - m.x, g.y - m.y) < 90 + (C.carry - w.n) * 70)) return { x: g.x, y: g.y, id: 'gift' };
  // 背著一兩個、附近又沒有看得到的：禮物不夠搶，與其為了一個跑回家，不如順路到樹下等一個（樹下固定會出現）。有人在旁邊、傷得重就先回家
  if (w.n && (w.pts >= 3 || this.near.length || this.hpf < 0.65 || dt > home.d * 0.8)) return { x: home.x, y: home.y, id: 'carry' };
  if (this.hpf < 0.45) { const q = this.loot(260, 15); if (q) return { x: q.x, y: q.y, id: 'loot' }; }
  if (L.guide && this.teamArrow(L.guide.a, dt, T)) { const x = clamp(m.x + Math.cos(L.guide.a) * 170, 20, L.map.PW - 20), y = clamp(m.y + Math.sin(L.guide.a) * 170, 20, L.map.PH - 20); return { x, y, id: 'gift' }; }
  // 樹下：每隔幾秒就會出現一個，待在自己家那一邊的外圍等（每個人的角度不一樣）
  if (dt > T.r + 60 || !this.camp || now > this.camp.until) { const h = H.stacks[m.team] || H.stacks[0], a = Math.atan2(h.y - T.y, h.x - T.x) + ((m.id * 0.37) % 1 - 0.5) * 3.4 + (this.rnd() - 0.5) * 0.5; this.camp = { x: T.x + Math.cos(a) * (T.r + 40), y: T.y + Math.sin(a) * (T.r + 40), until: now + 2.5 }; }
  return { x: this.camp.x, y: this.camp.y, id: 'gift', run: dt > 160 };
};
P.errand = function (f, pl, now) {
  if (this.look.mode.ctf) return this.flagErrand(f, pl, now);
  const H = this.heist(); if (!H) return false; const L = this.look, m = L.me, C = L.mode.heist, w = this.load(), kill = f.hpe < 30 && f.d < 90;
  if (w.n) {
    const home = this.homeSpot(H), inside = home.d < C.zone - 4; if (kill) return false;
    if (inside) { pl.id = 'deliver'; pl.band = null; pl.wR *= 0.9; pl.free = 0.5; this.goTo(home.x, home.y, now); return true; }              // 站在煙囪旁邊送：邊送邊打，不要離開那一圈
    if (w.n >= 2 || w.pts >= 3 || f.d > 70) { pl.id = 'carry'; pl.band = null; pl.free = 1; pl.wR = 1.1; pl.wG *= 0.45; pl.sprint = 1; pl.cover = 0; this.goTo(home.x, home.y, now); return true; }
    return false;
  }
  if (kill || (L.bags.has(f.id) && !this.arm.w.thread)) { pl.wG *= 1.3; pl.sprint = 1; return false; }                                                           // 他背著禮物：打倒了就全掉出來（拿絲線的人打不倒誰，照樣去撿）
  // 手上空著：分數是禮物給的，不是擊殺。沒有人貼著我就去撿，順路打得到的照打
  if (f.d < 52 || (f.chase && f.d < 80 && this.adv > 0.9)) return false;
  const o = this.objective(now); if (!o || (o.run === false && f.d < 170)) return false;
  pl.id = o.id; pl.band = null; pl.free = 1; pl.sprint = 1; pl.wG *= 0.6; pl.cover = 0; this.goTo(o.x, o.y, now); return true;
};
P.goalBoost = function (f) { if (this.look.mode.ctf) return this.flagBoost(f); const b = this.look.bags.get(f.id); return b && this.look.mode.heist ? 0.35 + b.n * 0.2 + (b.big || 0) * 0.25 : 0; };
