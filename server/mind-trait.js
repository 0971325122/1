'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的大腦：副詞條（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 哪個角色有哪幾種寫在 shared/roles.js 的 TRAIT。自己有的 → traitSelf；隊友有的 → traitPick、分工的 star／vip；對手有的 → traitFoe。
 *
 *   術士 caster      自己：會影響勝負的招都交出去了就退到搆不到的地方，不靠普攻硬打。隊友：有人貼著他就先幫他打掉。對手：他的大招還在就在外面騙，交了再上
 *   超級戰士 super    自己：強勢的時候往前打，時間一到就退。隊友：打離他最近的人，結束之後先打在追他的人。對手：拉開等時間過去，一結束就反打
 *   調度者 helper     對手：優先打、優先打斷（隊友收到之後怎麼配合，本來就寫在各個角色的線、指引裡）
 *   保護單位 vip      隊友：離他最近的一個人（J.guard）不要走太遠，他被貼近就回防。對手：突擊、滲透的人找機會切入；旁邊沒有人又站在原地不動的，先當作誘餌
 *   狙擊 sniper       自己：開過槍就換地方。對手：不走長直線，找掩體靠近
 *   破陣者 breaker    自己：他們站在一起的時候衝更值得。隊友：他衝完之後打落單的。對手：大家散開站
 *   威懾者 awe        自己：關鍵招捏著，沒有人靠過來、或不需要它就打得贏的時候先不放。對手：不正面硬闖，等他揮完、或被控制住再進去
 *
 * this.tm.peak[編號] = { on 現在正強, end 什麼時候結束的 }（只記 brief 的型態）
 */
const Roles = require('../shared/roles.js');
const Book = require('./playbook.js');
const { Mind, hyp } = require('./mind.js');
const { big } = require('./mind-chain.js');

const P = Mind.prototype, about = Book.about;
const OPEN = new Set(['press', 'poke', 'farm', 'bait', 'hold', 'feint']);      // 還在正面周旋的計畫：趁他弱的時候可以改成壓上去
const EBB = 2;                  // 強勢結束之後幾秒內算「剛結束」
const X = { act: 0, fan: 0 };
const ones = (n) => { let k = 0; while (n) { n &= n - 1; k++; } return k; };

P.startTraits = function (T, fresh) { if (!T.fan || fresh) { T.fan = {}; T.peak = {}; } };
// 他現在是哪一種型態（看得到的樣子）。魅影的九種武器：自己看 HUD，別人看他打中過幾種
P.formOf = function (id, c, bits, lx, act) { X.act = act || 0; X.fan = 0; if (c && c.fickle) { const f = this.foes.get(id), vf = id === this.look.me.id && this.look.hud ? this.look.hud.vf : null; X.fan = ones(vf ? vf[1] : f ? f.nine || 0 : this.tm.fan[id] || 0); } return Roles.of(c, bits, lx, X); };
P.kindOf = function (t) { return this.formOf(t.id, t.c, t.bits, t.lx, t.act); };

// 每次重看分工的時候：誰正強、誰剛結束
P.traitTick = function (now) {
  const T = this.tm, see = (id, r) => { const q = T.peak[id]; if (r.brief) T.peak[id] = { on: true, end: 0 }; else if (q && q.on) { q.on = false; q.end = now; } };
  for (const o of T.crewL) if (o.alive && o.t > now - 1) see(o.id, o); for (const f of this.near) if (f.seen && !f.t.npc) see(f.id, this.kindOf(f.t));
};
P.ebbing = function (id, now) { const q = this.tm.peak[id]; return !!q && !q.on && now - q.end < EBB; };

// ------------------------------------------------------------------ 先打誰（rolePick 叫；回傳的分數還會乘上順不順手）
P.traitPick = function (f, now, me, his) {
  const T = this.tm, J = T.job, m = this.look.me, is = his.is; let s = 0;
  if (is.helper) s += 0.1; if (is.vip && (me.main === 'raid' || me.main === 'scout') && !this.lonely(f, now)) s += 0.12;
  if (J.star) { const o = J.star === m.id ? m : this.whereIs(J.star); if (o && hyp(o.x - f.x, o.y - f.y) < 110) s += 0.2; }                             // 圍著超級戰士打
  for (const o of T.crewL) if (o.alive && o.t > now - 1 && !o.me && hyp(o.x - f.x, o.y - f.y) < 80 && ((o.is.caster && f.chase) || this.ebbing(o.id, now))) { s += 0.2; break; }      // 有人貼著術士、或在追剛結束強勢的人
  if (T.broke && now - T.broke.t < 2.2 && hyp(f.x - T.broke.x, f.y - T.broke.y) < 150) { let n = 0; for (const g of this.near) if (g !== f && g.seen && hyp(g.x - f.x, g.y - f.y) < 90) n++; if (!n) s += 0.15; }      // 破陣者剛衝完：打被衝散的
  return s;
};
// 他一個人站在那裡、旁邊沒有人保護，而他們還有好幾個人沒看到：可能是誘餌
P.lonely = function (f, now) { for (const g of this.foes.values()) if (g !== f && g.on && !g.t.npc && now - g.t.t < 2.5 && hyp(g.x - f.x, g.y - f.y) < 170) return false; return this.unseen(now) >= 2 && f.v < 20; };
// 他們還活著、但是最近沒看到的有幾個
P.unseen = function (now) {
  const L = this.look, T = this.tm, t0 = L.me.team, back = L.mode.respawn || 5; if (!(t0 >= 0) || L.mode.coop) return 0; let n = 0;
  for (const id in L.roster) { const r = L.roster[id]; if (r.npc || r.owner || !(r.team >= 0) || r.team === t0 || (T.fell[id] !== undefined && now - T.fell[id] < back + 1)) continue; const g = this.foes.get(+id), q = T.intel[id]; if (!(g && g.on && now - g.t.t < 2) && !(q && q.sure && now - q.t < 2)) n++; } return n;
};

// ------------------------------------------------------------------ 排計畫（rolePlan 叫）
// 對手有這種副詞條：改成什麼打法。回傳 true = 往哪裡走決定了
P.traitFoe = function (f, pl, now, c) {
  const T = this.tm, his = c.his, is = his.is, gun = c.gun, R = c.R, duel = pl.id === 'press' || pl.id === 'poke';
  if (his.brief && !c.kill && !c.still) { pl.id = 'kite'; pl.band = [R + 48, R + 150]; pl.wB = 0.42; pl.wG *= 0.55; pl.sprint = 1; this.note1('r_storm'); return false; }
  if (this.ebbing(f.id, now) && OPEN.has(pl.id) && this.hpf > 0.3) { pl.id = 'press'; pl.wG *= 1.35; pl.wR *= 0.88; pl.sprint = 1; if (!gun) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; this.note1('r_ebb'); return false; }
  if (is.caster && duel && !c.kill && !c.still && this.ch.s.near) {
    const k = this.bigOf(f, now); if (k && !c.on && f.d > 70) { const a = about(k), Q = Math.min(170, (a.shape === 'self' ? a.r : a.max * 0.7)); pl.id = 'poke'; if (!gun) pl.band = [Q + 10, Q + 60]; pl.wG *= 0.75; this.note1('r_draw'); }
    else if (!k && pl.id === 'press') { pl.wG *= 1.15; pl.sprint = 1; this.note1('r_dry'); }
  }
  if (is.sniper && !gun && f.d > 120 && f.arm.circle) { pl.cover = Math.max(pl.cover, 0.4); pl.sprint = 1; }
  if (is.breaker && f.d < 230 && !(T.apart && now < T.apart.until) && this.ch.s.near) T.apart = { until: now + 0.5, x: f.x, y: f.y };
  if (is.awe && !his.brief && !gun && duel && !c.kill && !c.still && f.ready < 0.55 && f.d > R - 6 && !c.on) { pl.id = 'poke'; pl.band = [R + 22, R + 74]; pl.wB = 0.32; pl.wG *= 0.7; this.note1('r_awe'); }
  return false;
};
// 自己有這種副詞條
P.traitSelf = function (f, pl, now, c) {
  const T = this.tm, me = c.me, is = me.is;
  if (this.ebbing(me.id, now) && !c.kill && this.ch.s.near && OPEN.has(pl.id)) { pl.id = 'relief'; pl.band = [c.R + 20, c.R + 90]; pl.wB = 0.4; pl.wR *= 1.2; pl.sprint = 1; this.note1('r_spent'); return false; }
  if (is.sniper && c.K.nest && this.sc && now - this.sc.fired < 2.2 && !this.sc.on && f.d > 110) {      // 開過槍就換地方：往旁邊挪，不要靠近他
    if (T.nestAt !== this.sc.fired) { T.nestAt = this.sc.fired; const m = this.look.me, map = this.look.map, a = Math.atan2(m.y - f.y, m.x - f.x); T.nest = null; for (const s of m.id % 2 ? [1.25, -1.25, 0.7, -0.7] : [-1.25, 1.25, -0.7, 0.7]) { const x = m.x + Math.cos(a + s) * 88, y = m.y + Math.sin(a + s) * 88; if (x > 16 && y > 16 && x < map.PW - 16 && y < map.PH - 16 && !map.circleBlocked(x, y, 9)) { T.nest = { x, y }; break; } } }
    if (T.nest && hyp(T.nest.x - this.look.me.x, T.nest.y - this.look.me.y) > 18) { pl.id = 'kite'; pl.band = null; pl.free = 0.8; pl.sprint = 1; this.goTo(T.nest.x, T.nest.y, now); this.note1('r_nest'); return true; }
  }
  return false;
};
// 身邊要有人的（J.vip）：離他最近的那個人不要走太遠；他被貼近了就過去
P.traitWard = function (f, pl, now, c) {
  const T = this.tm, J = T.job, m = this.look.me; if (!J.vip || J.guard !== m.id || c.kill || c.still || this.hpf < 0.3) return false; const o = this.whereIs(J.vip); if (!o) return false;
  const d = hyp(o.x - m.x, o.y - m.y); if (d < 125 || (f.d < this.arm.R + 12 && f.los)) return false; let g = null; for (const q of this.near) if (q.seen && !q.t.npc && hyp(q.x - o.x, q.y - o.y) < 90) g = q;
  if (!g && d < 210) return false; pl.id = 'ward'; pl.band = null; pl.free = 0.8; pl.sprint = 1; pl.cover = 0; this.goTo(o.x, o.y, now); this.note1('r_vip'); return true;
};
// 這一招因為副詞條多值多少（roleWorth 叫）
P.traitWorth = function (k, s, f, me) {
  let v = 0; const is = me.is; if (is.breaker && (s.rush || k.kind === 'hurl')) { let n = 0; for (const g of this.near) if (g !== f && g.seen && !g.t.npc && hyp(g.x - f.x, g.y - f.y) < 75) n++; v += n ? 0.1 * n : -0.04; }
  if (this.kindOf(f.t).is.helper && s.cc >= 0.45) v += 0.06;
  const J = this.tm.job, o = J.star && J.star !== me.id && s.cc >= 0.45 ? this.whereIs(J.star) : null; if (o && hyp(o.x - f.x, o.y - f.y) < 110) v += 0.12;      // 控制優先給正強的隊友身邊的人
  return v;
};
// 威懾者捏著的關鍵招：附近沒有人打得到、或我們人比較多而且只有一個人靠過來，就先不放。真的被圍、血不夠、有人動不了的時候照放
// （第一版是「兩個人以上靠過來才放」：四對四量過會變差，常常捏到倒下都沒有用掉）
P.aweHold = function (k, me) {
  if (!me.is.awe || !big(k) || k.cooldown < 30 || about(k).shape !== 'buff') return false; let n = 0, ripe = this.hpf < 0.5; for (const g of this.near) if (g.seen && !g.t.npc && g.d < 125) { n++; if (g.still > 0.5 || g.hpe < 130) ripe = true; }
  return !n || (!ripe && n === 1 && this.ch.s.ours > this.ch.s.theirs + 0.8);
};

module.exports = { EBB };
