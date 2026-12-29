'use strict';
/*
 * PIXEL ARENA V0.60 - 夢魘的大腦：東京塔的邊緣、末班電車（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 只看地圖資料的 tokyo 和自己的畫面（look.train = 進站倒數，地鐵站和 HUD 上大家都看得到），不看地圖 id。別的地圖全部跳過。
 *   tokyoTick    每次想的時候：換了樓層就重新找路；車快來了還在軌道上就往月台跑；喊話
 *   edgeAt       走位：站在 (x, y) 有多容易被人推下去（judge 叫的）。對手在另一邊、背後就是邊緣最糟；推不動的角色不怕
 *   shoveWorth   這一下（擊退 kb）打中他，他會不會掉下去、會不會掉到軌道上被車撞：值一條命的幾成
 *   towerShy     殘血的人逃到鋼梁上：不追出去，守在裡面
 *   shovePull    會吸人的圈（漩渦、深淵）放在邊緣外面，把人吸出去
 *   tokyoGoal    附近沒有人的時候：缺血、缺護甲就上塔拿那個比較好的補給，偶爾也去地鐵站看看；tokyoExits 逃跑時樓梯也算退路；tokyoTrail 他走樓梯跑了就跟過去
 *   trainRide    自己快不行了、門還開著：最後一秒上車
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');

const about = Book.about, P = Mind.prototype, SLIDE = 1 / CFG.KNOCKBACK_DECAY, IN = CFG.IN;
const NEAR = 46;                         // 離邊緣多近開始小心（px）

P.tokyoOf = function () { return this.look.map.tokyo || null; };
// 從 (x, y) 往 a 的方向幾 px 會到半空（沒有 = 999）
function drop(map, x, y, a, max) { const c = Math.cos(a), s = Math.sin(a); for (let d = 4; d <= max; d += 4) { const X = x + c * d, Y = y + s * d; if (map.gapAt(X, Y)) return d; const t = map.tiles[Math.floor(Y / 16)], q = t && t[Math.floor(X / 16)]; if (q === undefined || q === '#' || q === 'X' || q === '~') return 999; } return 999; }
const heavy = (c) => !!(c && c.resist && c.resist.knockback === 0);

P.tokyoTick = function (now, mates) {
  const K = this.tokyoOf(); if (!K) return; const m = this.look.me, S = this.tky || (this.tky = { f: -1, said: 0 }), f = K.floorAt(m.x, m.y), V = this.look.train;
  if (f !== S.f) { S.f = f; this.path = null; this.planAt = 0; this.stuckAt = now; this.stuckX = m.x; this.stuckY = m.y; if (this.scout) this.scout = null; }
  S.due = V ? V.arrive - now : 99; S.open = !!V && V.ph === 3 ? V.at - now : 0; S.ph = V ? V.ph : 0;
  if (!this.tm.on) return;
  if (f === 1 && S.ph <= 1 && S.due < 6) for (const o of mates) if (o.seen && K.onTrack(o.x, o.y)) { this.callOut('trainin', 0, { x: o.x, y: o.y }, now, 12, undefined, 3); break; }
  if (f === 2) for (const o of mates) if (o.seen && K.floorAt(o.x, o.y) === 2 && !heavy(o.c) && this.near.some((e) => e.seen && hyp(e.x - o.x, e.y - o.y) < 110) && this.rimOf(o.x, o.y) < 18) { this.callOut('offedge', 0, { x: o.x, y: o.y }, now, 10, undefined, 3); break; }
};
// 離半空最近多遠（只看塔上；最遠看 NEAR）
P.rimOf = function (x, y) {
  const map = this.look.map; if (!map.hasGap || map.floorOf(x, y) !== 2) return 99; let b = 99;
  for (let i = 0; i < 8; i++) b = Math.min(b, drop(map, x, y, i * Math.PI / 4, Math.min(NEAR, b)));
  return b;
};
/*
 * 站在這裡多危險（0 ~ 1.2 條命）：看得到的對手把我往他的反方向推，背後多遠就是半空
 */
P.edgeAt = function (x, y, now) {
  const K = this.tokyoOf(); if (!K) return 0; const m = this.look.me, map = this.look.map; let v = 0; const f = map.floorOf(x, y);
  if (f === 1) { const S = this.tky; if (S && S.ph <= 1 && S.due < 4.5) { const y0 = K.train.y0 * 16, y1 = (K.train.y1 + 1) * 16, d = Math.max(y0 - y, y - y1); if (K.onTrack(x, y)) v -= S.due < 1.4 ? 2.2 : 0.9; else if (d < 26 && this.near.some((e) => e.seen && e.d < 130)) v -= 0.3 * (1 - d / 26); } return v; }
  if (f !== 2 || heavy(m.c)) return 0;
  let any = false;
  for (const e of this.near) {
    if (!e.seen || e.d > 170) continue; any = true;
    const d = drop(map, x, y, Math.atan2(y - e.y, x - e.x), NEAR + 14); if (d > NEAR + 14) continue;
    v -= clamp(1.25 - d / (NEAR + 14), 0, 1) * (e.d < 90 ? 0.75 : 0.4);
  }
  if (any) { const r = this.rimOf(x, y); if (r < 20) v -= 0.12 * (1 - r / 20); }      // 旁邊沒退路：優先搶內側
  return v;
};
// 自己這一刻有沒有背對邊緣（換到內側去）
P.shoveWorth = function (f, kb, x, y) {
  const K = this.tokyoOf(); if (!K || !f || !(kb > 60) || heavy(f.t.c)) return 0; const map = this.look.map, m = this.look.me, fl = map.floorOf(f.x, f.y), a = Math.atan2(f.y - (y === undefined ? m.y : y), f.x - (x === undefined ? m.x : x));
  const go = kb * ((f.t.c.resist && f.t.c.resist.knockback) || 1) * SLIDE * 0.92;
  if (fl === 2) { const d = drop(map, f.x, f.y, a, 80); return d > 90 ? 0 : clamp((go - d + 6) / 10, 0, 1); }
  if (fl === 1) { const S = this.tky; if (!S || S.ph > 1 || S.due > 2.2 || S.due < 0.1) return 0; const X = f.x + Math.cos(a) * go, Y = f.y + Math.sin(a) * go; return K.onTrack(X, Y) ? clamp(1.3 - S.due / 2, 0.2, 0.9) : 0; }
  return 0;
};
// 走位的加分：站到「他和邊緣連成一線」的內側，下一下就推得下去。push = 手上最大的擊退
P.shoveSpot = function (f, x, y) {
  const kb = this.tkKb || 0, o = this.tkOut; if (kb < 90 || !o || o.id !== f.id) return 0;
  return this.shoveWorth(f, kb, x, y) * 0.45 + 0.2 * Math.cos(adiff(Math.atan2(f.y - y, f.x - x), o.a)) * (1 - o.d / 70);      // 站在他和邊緣連線的內側：把他往外逼
};
// 他往哪個方向最快掉下去：{ id, a 方向, d 幾 px }；離邊緣還遠、推不動的人是 null
P.outOf = function (f) {
  const map = this.look.map; if (heavy(f.t.c) || map.floorOf(f.x, f.y) !== 2) return null; let b = null;
  for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8, d = drop(map, f.x, f.y, a, 62); if (d < 62 && (!b || d < b.d)) b = { id: f.id, a, d }; } return b;
};
// 手上現在最會推人的招（普攻、好了的技能）
P.shoveKit = function (now) {
  const K = this.tokyoOf(); if (!K) return; const a = this.arm, m = this.look.me; let b = a.w && a.w.knockback || 0, s = null;
  for (const k of this.ready || []) { const kb = k.knockback || k.finisherKnockback || 0; if (kb > b * 0.7 && kb >= 90 && (!about(k).rush || k.kind === 'wrath')) { b = kb; s = k; } } this.tkKb = b; this.tkKit = s;
  const f = this.T; this.tkOut = f && f.on ? this.outOf(f) : null; if (!f || !f.on || !f.seen) return;
  if (this.tm.on && this.look.map.floorOf(f.x, f.y) === 2 && this.look.map.floorOf(m.x, m.y) === 2 && !heavy(f.t.c) && this.rimOf(f.x, f.y) < 22) this.callOut('shoveoff', f.id, { x: f.x, y: f.y }, now, 8, undefined, 4);
};
// 有把握把他推下去：現在就放那一招（attack 最前面叫）。回傳 true = 這一刻已經決定好了
P.shoveNow = function (f, now) {
  if (this.shovePull(f, now)) return true;
  const k = this.tkKit; if (!k || !f || !f.on || !f.los || this.busy || this.muted || now < (this.castNext || 0)) return false; const s = about(k), kb = k.knockback || k.finisherKnockback || 0;
  if ((s.shape === 'spot' && k.kind !== 'wrath') || k.ult || k.aux || k.mount || this.shoveWorth(f, kb) < 0.6 || f.d > (s.shape === 'line' ? s.max * 0.8 : Math.max(16, s.r || s.max) - 3)) return false;
  this.look2(Math.atan2(f.y - this.look.me.y, f.x - this.look.me.x), f.d, 6); if (this.off > 0.2) return true;
  if (this.press([IN.SKILL, IN.SKILL2, IN.SKILL3][k.slot])) { this.castNext = now + 0.4; this.stats.shoves = (this.stats.shoves || 0) + 1; } return true;
};
// 會吸人的圈：圓心放在他外側的半空，吸得出去才放
P.shovePull = function (f, now) {
  const o = this.tkOut; if (!o || !f || !f.on || o.id !== f.id || o.d > 34 || this.busy || this.muted || now < (this.castNext || 0)) return false; const m = this.look.me;
  for (const k of this.ready) {
    if (!(k.pull > 0) || k.ult || k.aux) continue; const s = about(k), r = k.radius || s.r, x = f.x + Math.cos(o.a) * (o.d + 12), y = f.y + Math.sin(o.a) * (o.d + 12), d = hyp(x - m.x, y - m.y); if (s.shape !== 'spot' || d > (s.max || k.range) || r < o.d + 16 || k.pull * (k.duration || s.time || 2) < o.d + 6) continue;
    this.look2(Math.atan2(y - m.y, x - m.x), d, 6); if (this.off > 0.12 || Math.abs(this.aimD - d) > 14) return true;
    if (this.press([IN.SKILL, IN.SKILL2, IN.SKILL3][k.slot])) { this.castNext = now + 0.4; this.stats.shoves = (this.stats.shoves || 0) + 1; } return true;
  }
  return false;
};

// ------------------------------------------------------------------ 換樓層
// 逃跑的時候可以走的樓梯（血越少越想走）；車快來的時候不往地鐵站的軌道跑，所以只看踏板
P.tokyoExits = function () { const K = this.tokyoOf(), m = this.look.me, f = K.floorAt(m.x, m.y), h = this.hpf < 0.45 ? 0.7 : 0.1; return K.links.filter((l) => l.f === f).map((l) => ({ x: l.cx, y: l.cy, more: h - (l.wait ? 0.35 : 0) })); };
// 他不見的地方就在踏板旁邊：走進去跟著他（自己快死的時候不跟）
P.tokyoTrail = function (f, g, now) { const K = this.tokyoOf(), m = this.look.me; if (this.hpf < 0.35 || K.floorAt(f.t.x, f.t.y) !== K.floorAt(m.x, m.y)) return g; for (const l of K.links) if (hyp(l.cx - f.t.x, l.cy - f.t.y) < 44 && now - f.t.t > 0.4) return { x: l.cx, y: l.cy }; return g; };
P.tokyoGoal = function (now) {
  const K = this.tokyoOf(), S = this.tky, L = this.look, m = L.me; if (!S) return null; const f = K.floorAt(m.x, m.y), i = L.supply.findIndex((s) => K.floorAt(s.x, s.y) === 2), need = m.max - m.hp + Math.max(0, 50 - (L.hud.ar || 0)) * 0.7;
  if (S.trip) { const q = S.trip; if (now > q.until || hyp(q.x - m.x, q.y - m.y) < 26 || (q.id === 'towersup' && !L.supply[i].up && f === 2)) { S.trip = null; S.tripAt = now + 14 + this.rnd() * 16; } else return q; }
  if (S.tripAt === undefined) S.tripAt = now + this.rnd() * 10; if (now < S.tripAt) return null; S.tripAt = now + 8 + this.rnd() * 10;
  if (i >= 0 && L.supply[i].up && need > 25 && this.rnd() < 0.7) S.trip = { id: 'towersup', x: L.supply[i].x - 16, y: L.supply[i].y - 4, until: now + 30 };
  else if (this.rnd() < 0.35) { const c = L.points.filter((q) => K.floorAt(q.x, q.y) === (f === 1 ? 0 : 1)); if (c.length) { const q = c[Math.floor(this.rnd() * c.length)]; S.trip = { id: 'subway', x: q.x, y: q.y, until: now + 24 }; } }
  return S.trip || null;
};

/*
 * 殘血的人逃到鋼梁上：我在裡面，他在外面那一圈。追出去就換我背對邊緣——停在裡面的橋頭等他（有槍的照樣打）
 */
P.towerShy = function (f, pl, now) {
  const K = this.tokyoOf(); if (!K || !f || heavy(this.look.me.c)) return false; const map = this.look.map, m = this.look.me; if (map.floorOf(f.x, f.y) !== 2 || map.floorOf(m.x, m.y) !== 2) return false;
  const T = K.tower, out = (x, y) => { const dx = x / 16 - T[0] - 14, dy = y / 16 - T[1] - 14; return Math.max(Math.abs(dx), Math.abs(dy)) > 11.4; };
  if (!out(f.x, f.y) || out(m.x, m.y) || this.arm.gun || f.hpe > 60 || f.d < 34) return false;
  const a = Math.atan2(f.y - (T[1] + 14) * 16, f.x - (T[0] + 14) * 16), q = Math.round(a / (Math.PI / 2)) * Math.PI / 2, x = (T[0] + 14) * 16 + Math.cos(q) * 104, y = (T[1] + 14) * 16 + Math.sin(q) * 104;
  pl.id = 'towerwait'; pl.band = null; pl.free = 0.9; pl.sprint = 0; pl.wG *= 0.6; this.goTo(x, y, now); this.stats.towerWaits = (this.stats.towerWaits || 0) + 1; return true;
};
// 快不行了、車門還開著、來得及：上車逃走（門快關的時候才衝，追的人就跟不上來）
P.trainRide = function (pl, now) {
  const K = this.tokyoOf(), S = this.tky; if (!K || !S || S.f !== 1 || !(S.open > 0) || this.hpf > 0.4 || !this.near.some((e) => e.on && e.d < 260)) return false;
  const m = this.look.me; if (K.onTrack(m.x, m.y)) { pl.id = 'ride'; pl.free = 0; pl.band = null; this.path = null; return true; }
  let b = null, bd = 1e9; const up = m.y < (K.train.y0 + 2) * 16, dy = up ? K.train.y0 * 16 + 14 : (K.train.y1 + 1) * 16 - 14;
  for (const c of K.train.cars) for (const d of c.door) { const x = (d + 1) * 16, e = hyp(x - m.x, dy - m.y); if (e < bd) { bd = e; b = { x, y: dy }; } }
  const need = bd / (this.spd * CFG.SPRINT_MULT) + 0.25; if (!b || need > S.open) return false;
  pl.id = 'ride'; pl.band = null; pl.free = 1; pl.sprint = 1; pl.wG *= 0.2; pl.wR *= 0.7;
  const at = Math.abs(m.x - b.x) < 12, wait = !at || S.open - need < 0.9; this.path = { gx: b.x, gy: b.y, pts: at && wait ? [b.x, b.y] : [b.x, up ? K.train.y0 * 16 - 16 : (K.train.y1 + 1) * 16 + 16], i: 0, until: now + 0.4 };
  if (now > (S.ridT || 0)) { S.ridT = now + 20; this.stats.rides = (this.stats.rides || 0) + 1; } return true;
};

// 聽到隊友說的
const shun = (M, x, y, r, until) => { const L = M.tm.shy || (M.tm.shy = []); L.push({ x, y, r, until }); if (L.length > 6) L.shift(); };
const TOKYO_HEAR = {
  offedge(M, m, now) { M.tkInner = now + 2.5; return { yes: true, news: false }; },
  shoveoff(M, m, now) { M.tkAim = { who: m.who, until: now + 3 }; return { yes: true, news: false }; },
  trainin(M, m, now) { const K = M.tokyoOf(); if (K && K.onTrack(M.look.me.x, M.look.me.y)) shun(M, M.look.me.x, (K.train.y0 + 2) * 16, 34, now + 3); return { yes: true, news: false }; }
};
module.exports = { TOKYO_HEAR, drop, heavy, adiff, WEAPONS };
