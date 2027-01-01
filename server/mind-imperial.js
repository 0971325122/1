'use strict';
/*
 * PIXEL ARENA V0.67 - 夢魘的大腦：禁軍（方法裝到 Mind.prototype 上，總說明在 server/mind.js；每個角色怎麼打在 server/playbook-imperial.js 的 BOOK.imperial）
 *
 * 只看角色資料的 warplate 和技能的 kind，不看角色 id。畫面上看得到的：腳下的圈和盾面（牢不可破）、甲縫的紅光（暴怒）、地上的衝鋒路徑——
 * senses.js 放在 t.wardTo、t.rageTo（到什麼時候），自己的在 me.wardTo、me.rageTo；蓄力、衝鋒看動作 ACT.RWIND／RHOLD／ONRUSH。
 *
 *   自己是禁軍（使用者指定的四條）
 *     impGuard   看到遠程開火就舉盾：子彈飛進牽引範圍附近（不管射誰）、近戰快揮到我；自己這一下揮得到人就先揮
 *     impWard    Q 留給被圍攻的隊友（準心指著他衝過去），或拿來解自己身上的控制（impFree）；沒有隊友的時候是被兩個人以上圍住才開
 *     impHold    E 對準背後有牆的人、站成一排的人（impLane 算每一條線掃得到誰、撞不撞得到牆）；蓄滿之後瞄準到值得才放，一直沒有就按右鍵收起來
 *     impRage    人多的時候先開 C 再衝
 *     impPlan    有隊友：站在隊友和敵人中間
 *   對手是禁軍
 *     impSoft    每一下最多 15：一下很痛的攻擊打折，攻速快、持續傷害、真實傷害照算（武器、技能、估勝負都用它）
 *     impHush    他舉著盾：子彈會飛過他身邊的話先不要射
 *     impLanes   他在蓄力、衝鋒：那條路徑當成馬上會掃過來的東西，走位自己會橫著離開
 *     impFoe     暴怒的時候拉開等它結束；他在蓄力、我背後有牆：先離開牆邊
 *   隊友是禁軍
 *     impShelter 他舉著盾：拿槍的人站到他背後打
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT, WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff, SLOT } = require('./mind.js');

const IN = CFG.IN, FL = CFG.FL, HR = CFG.HIT_R, P = Mind.prototype, about = Book.about;
const A = { x: 0, y: 0 };
const START = 0.5;                                           // 一條線至少值多少才開始蓄力（打掉一個人整條命 = 1）
// 分成好幾下打的技能：大概幾下（沒寫 = 一下）。持續傷害另外照時間算
const TIMES = { behead: 5, escalate: 6, lash: 10, pikes: 4, furioso: 9, orbit: 9, assault: 5, gnaw: 3, frenzy: 8, opening: 5, sever: 6, crusade: 5, downpour: 6, gravearms: 5, muga: 12, sanzen: 8, feed: 5, torment: 5 };
const TRUE = { transfix: 1, converge: 1, pop: 1, doom: 1, cocoon: 1, erase: 1 };      // 真實傷害、直接擊殺：不受上限

P.impStart = function () { this.im = { at: -1e9, quit: -1e9, lane: null, laneAt: 0, upTo: -1e9 }; };
P.impIs = function (c) { return !!c && !!c.warplate; };

// ---------------------------------------------------------------- 自己的事件、狀態
P.impCs = function (k, e, now) {
  const I = this.im;
  if (k.kind === 'onrush') {
    if (e[2] === 3) I.at = now;
    else if (e[2] === 1) { this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.lockTo = Math.max(this.lockTo, now + e[10] + k.recover); this.stats.casts++; this.stats.igRush = (this.stats.igRush || 0) + 1; I.at = -1e9; this.link(k, now); }
    else if (e[2] === 4) { this.myCd[k.cdUid] = now + (e[3] ? k.cancelCooldown : k.breakCooldown); I.at = -1e9; I.quit = now; }
    else if (e[2] === 7) this.stats.igHit = (this.stats.igHit || 0) + e[3];
    return true;
  }
  if (e[2] === 2) return true;                               // 牢不可破、暴怒結束
  return false;
};
P.impSelf = function () {
  const m = this.look.me, a = m.act, now = this.look.now, arm = this.arm;
  if (a === ACT.RWIND || a === ACT.RHOLD) { const k = CH.skillOfKind(m.c, 'onrush'); this.slowT = 0.8; this.slowK = k ? k.chargeMoveMult : 0.5; this.canRun = false; this.busy = true; }
  else if (a === ACT.WARD || a === ACT.ONRUSH || a === ACT.RSLAM) { this.rooted = true; this.busy = true; }
  const B = CH.skillOfKind(m.c, 'bastion'), R = m.rageTo > now ? CH.skillOfKind(m.c, 'rage') : null;
  if (m.wardTo > now && B) { arm.bash = true; arm.dmg = B.bashDamage; arm.R = B.bashRange + HR; arm.cd = B.bashCooldown; arm.wu = B.bashWindup; arm.arc = B.bashArc; this.canRun = false; this.slowT = 0; this.slowK = 1; }
  if (R) { arm.dmg += R.damageAdd; arm.cd /= R.attackSpeed; }
  if (B && (arm.bash || R)) { arm.dps = arm.dmg / arm.cd; this.atkAt = this.swAt + arm.cd; }
};
// 被混亂、沉默、恐懼：牢不可破放得出來（mind-act.js 的 breakFree 前面問）
P.impFree = function () {
  const m = this.look.me, k = CH.skillOfKind(m.c, 'bastion'); if (!k || this.look.hud.cds[k.slot] !== 0 || (m.fl & (FL.STUN | FL.DOWN))) return false;
  const x = CH.lureOf(m.lx); if (!(m.fl & (FL.MUTE | FL.FEAR)) && !x.flee && !CH.nailedOfBits(m.bits)) return false;
  if (this.press(SLOT[k.slot])) this.stats.igFree = (this.stats.igFree || 0) + 1; return true;
};

// ---------------------------------------------------------------- 盾
P.impGuard = function (now) {
  const a = this.arm, m = this.look.me, I = this.im; if (!a.shield || a.bash || this.busy || this.look.hud.gk > 0) return;
  const pull = m.c.warplate.pull, T = this.T; let need = 0, ang = 0;
  const reach = T && T.on && T.los && T.d < a.R + 4 && now >= this.atkAt - 0.1;      // 這一下揮得到人：先揮
  for (const b of this.bullets.values()) {                   // 會飛進牽引範圍的子彈：射誰都擋
    const t = now - b.t0, x = b.x + b.ux * b.v * t, y = b.y + b.uy * b.v * t, dx = m.x - x, dy = m.y - y, al = dx * b.ux + dy * b.uy, off = Math.abs(dx * b.uy - dy * b.ux);
    if (b.v * t > b.max || al < -pull || al > b.v * 0.28 + pull || off > pull - 6) continue;
    need = 2; ang = Math.atan2(-b.uy, -b.ux); break;
  }
  if (!need) for (const f of this.near) if (f.arm.gun && f.seen && !f.arm.circle && now - f.t.swT < 0.1 && f.d < 320) { need = 1; ang = f.ang; break; }
  if (!need) for (const f of this.near) for (const n of f.near) if (n.guard && !n.bury && !(n.firm && this.wallBehind(f)) && f.los && f.d < n.R + 10 && now > f.t.swT && now < f.t.swT + n.wu + 0.12) { need = 2; ang = f.ang; }
  if (need === 2) I.upTo = now + 0.45;                       // 舉起來就多舉一下：連射的下一發也擋
  if (!need && now >= I.upTo) { if (!(this.brace > now && T && T.los && T.d > a.R + 6)) return; ang = T.ang; }
  else if (!need) ang = this.aim;
  if (reach || (this.bits & IN.FIRE)) return;
  if (need && Math.abs(adiff(ang, this.aim)) > 1.4) this.look2(ang, 60, 2);
  this.bits |= IN.ALT; this.stats.igBlock = (this.stats.igBlock || 0) + 1;
};

// ---------------------------------------------------------------- Q、C
P.impWard = function (k, f, now) {
  const m = this.look.me; if (m.wardTo > now) return null; let best = null, bv = 0;
  if (this.tm.on) for (const o of this.knownMates(now)) {
    if (!o.seen) continue; const d = hyp(o.x - m.x, o.y - m.y); if (d > k.range - 8 || d < 20) continue;
    let n = 0, bx = 0, by = 0; for (const g of this.foes.values()) if (g.on && g.seen && g.t.alive) { const e = hyp(g.x - o.x, g.y - o.y); if (e < (g.arm.gun ? 150 : 90)) { n++; bx += g.x; by += g.y; } }
    if (!n || (n < 2 && o.hpf > 0.55)) continue;
    if (this.look.map.raycast(m.x, m.y, o.x, o.y)) continue;
    const v = 0.3 + n * 0.16 + (1 - o.hpf) * 0.45, a = Math.atan2(o.y - m.y, o.x - m.x), to = Math.atan2(by / n - o.y, bx / n - o.x);
    if (Math.abs(adiff(a, to)) > 2) continue;                // 敵人在我這一邊：衝過去會背對他們
    if (v > bv) { bv = v; best = { v, a, d, tol: Math.max(0.08, 26 / d) }; }
  }
  if (best) return best;
  let n = 0, hot = 0; for (const g of this.near) if (g.los && g.still < 0.3 && g.d < (g.arm.gun ? 170 : g.arm.R + 26)) { n++; if (g.chase || g.arm.gun) hot++; }
  const saved = this.tm.on && this.knownMates(now).some((o) => o.seen);      // 有隊友在旁邊：留著
  if (n >= 2 || (!saved && f.d < k.bashRange + 14 && f.los && (this.hpf < 0.7 || hot) && !(f.still > 0.5))) return { v: n >= 2 ? 0.34 : 0.22, tol: 9 };
  return null;
};
P.impRage = function (k, f, now) {
  const m = this.look.me; if (m.rageTo > now || this.hpf < 0.25) return null; let n = 0; for (const g of this.near) if (g.seen && g.d < 190) n++;
  if (n >= 2) return { v: 0.75, tol: 9 };                    // 人多：先開再衝
  return f.los && f.d < 110 && f.hpe > 45 && this.plan.id !== 'retreat' ? { v: 0.4, tol: 9 } : null;
};

// ---------------------------------------------------------------- E：每一條線掃得到誰、撞不撞得到牆
P.impLane = function (k, now) {
  const L = this.look, m = L.me, map = L.map, W = k.reach * 0.85, wait = Math.max(0, k.charge - (now - this.im.at)), lead = this.im.at > 0 ? wait + 0.3 : k.charge * 0.5; let best = null;
  for (const f of this.near) {
    if (!f.on || !f.seen || f.d > k.range + 30 || !this.hittable(f)) continue;
    const t = Math.min(0.7, lead) + f.d / k.range * k.rushTime * 0.6, o = this.where(f, f.still > t ? 0 : t * 0.7, A), a = Math.atan2(o.y - m.y, o.x - m.x), ux = Math.cos(a), uy = Math.sin(a), w = map.raycast(m.x, m.y, m.x + ux * k.range, m.y + uy * k.range), len = w ? hyp(w.x - m.x, w.y - m.y) : k.range;
    let v = 0, n = 0;
    for (const g of this.near) {
      if (!g.seen || !this.hittable(g)) continue; const dx = g.x - m.x, dy = g.y - m.y, al = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux); if (al < -4 || al > len + k.reach * 0.7 || off > W) continue;
      const wall = map.raycast(g.x, g.y, g.x + ux * 66, g.y + uy * 66), p = clamp((g.still > t ? 0.95 : 0.72 - g.sp / 260) * (1.15 - off / W * 0.4) * (wait > 0.5 ? 0.85 : 1), 0.15, 0.95), dmg = k.damage + (wall ? k.wallDamage : 0);
      v += p * (Math.min(1, dmg / g.hp) + (dmg >= g.hp ? 0.35 : 0) + 0.18 + (wall ? 0.22 : 0)); n++;
    }
    if (n && (!best || v > best.v)) best = { v, a, n, d: f.d, f, tol: Math.max(0.05, Math.atan2(W * 0.5, Math.max(40, f.d))) };
  }
  return best;
};
// 每一刻最先問（mind-act.js 的 act）：回傳 true = 這一刻要按什麼已經決定了
P.impHold = function (now, f) {
  const L = this.look, m = L.me, I = this.im, a = m.act;
  if (a === ACT.WARD || a === ACT.ONRUSH || a === ACT.RSLAM) { this.intent = null; if (f && f.on) this.look2(f.ang, f.d, 2); return true; }
  const k = CH.skillOfKind(m.c, 'onrush'); if (!k) return false; const bit = SLOT[k.slot];
  if (a === ACT.RWIND || a === ACT.RHOLD) {
    this.intent = null; if (I.at < 0) I.at = now; const t = now - I.at, s = this.impLane(k, now); if (s) this.look2(s.a, s.d, 9);
    const full = a === ACT.RHOLD, need = t < k.charge + 0.5 ? 0.42 : 0.28;
    if (full && s && s.v >= need && Math.abs(adiff(s.a, this.aim + clamp(adiff(s.a + this.err, this.aim), -0.45, 0.45))) <= s.tol) return true;      // 放開 = 衝
    if (full && (t > k.charge + 2.2 || (!s && t > k.charge + 0.7))) { this.bits |= bit; this.press(IN.ALT); return true; }
    this.bits |= bit; return true;
  }
  if (this.busy || this.muted || m.wardTo > now || this.ready.indexOf(k) < 0 || now < I.quit + 1.2 || now < (this.castNext || 0) || (m.fl & FL.SWING) || (this.prev & bit) || (this.intent && this.intent.sent) || now < I.laneAt || this.plan.id === 'retreat') return false;
  I.laneAt = now + 0.15; const s = this.impLane(k, now); if (!s || s.v < START) return false;
  const c = CH.skillOfKind(m.c, 'rage'); if (c && this.ready.indexOf(c) >= 0 && s.n >= 2 && this.press(SLOT[c.slot])) { I.laneAt = now + 0.35; return true; }      // 掃得到兩個人以上：先暴怒
  this.intent = null; this.bits |= bit; I.at = now; this.look2(s.a, s.d, 9); this.stats.igWind = (this.stats.igWind || 0) + 1; return true;
};

// ---------------------------------------------------------------- 站位
P.impPlan = function (f, pl, now) {
  const m = this.look.me; if (pl.id === 'last' || pl.id === 'retreat') return;
  if (f.los && f.arm.gun && f.d > this.arm.R + 6 && f.d < f.arm.R + 20 && !f.arm.circle) this.brace = now + 0.35;      // 走過去的路上把盾舉著
  pl.wR *= 0.8;
  if (!this.tm.on || pl.free || f.d < this.arm.R + 20 || this.ch.kill) return;
  let o = null, bd = 260; for (const q of this.knownMates(now)) { if (!q.seen) continue; const d = hyp(q.x - f.x, q.y - f.y); if (d < bd) { bd = d; o = q; } }
  if (!o || bd < 50 || hyp(m.x - f.x, m.y - f.y) < bd * 0.6) return;      // 已經站在前面了
  pl.free = 0.4; this.goTo(o.x + (f.x - o.x) * 0.4, o.y + (f.y - o.y) * 0.4, now); this.stats.igFront = (this.stats.igFront || 0) + 1;
};

// ---------------------------------------------------------------- 對手是禁軍
// 每一下最多 cap：這把武器對他打幾折
P.impSoft = function (c, a) {
  if (!this.impIs(c) || !(a.dmg > 0)) return 1; const w = a.w, n = (w && w.pellets) || 1; let hits = n;
  if (w && w.bleed) hits += 1; if (w && w.breath) hits += 2; return Math.min(1, c.warplate.cap * hits / a.dmg);
};
P.impBite = function (c, kind, s) { if (!this.impIs(c) || !(s.dmg > 0) || TRUE[kind]) return 1; const n = TIMES[kind] || (s.time && s.dps ? Math.max(2, s.time * 3) : 1) + (s.splash ? 1 : 0); return Math.min(1, c.warplate.cap * n / s.dmg); };
P.impRate = function (k, s, f, r) {
  const b = this.impBite(f.t.c, k.kind, s); if (b >= 1) return r; const keep = clamp((s.cc || 0) * 0.35 + (s.slow || 0) * 0.2, 0, 0.5);
  r.v *= b + (1 - b) * keep; if (r.v < 0.05) { this.stats.igNo = (this.stats.igNo || 0) + 1; return null; } return r;
};
P.impPick = function (f, now) { return (f.t.rageTo > now ? -0.5 : 0) + (this.near.length > 1 ? -0.45 : 0) + (f.still > 0.5 ? 0.15 : 0); };
// 我的子彈會不會飛過他舉著的盾旁邊（會被拉走）：先不要射
P.impHush = function (f, now) {
  const a = this.arm, m = this.look.me; if (!a.gun || a.circle) return false; const ux = Math.cos(this.aim), uy = Math.sin(this.aim);
  for (const g of this.foes.values()) {
    if (!g.on || !this.impIs(g.t.c) || !(g.t.fl & FL.BLOCK) || g.t.brokenTo > now) continue; const dx = g.x - m.x, dy = g.y - m.y, al = dx * ux + dy * uy, pull = g.t.c.warplate.pull;
    if (al < -pull || al > f.d + pull || Math.abs(dx * uy - dy * ux) > pull - 4) continue; this.stats.igHush = (this.stats.igHush || 0) + 1; return true;
  }
  return false;
};
P.impLanes = function (now, bm) {
  const m = this.look.me;
  for (const f of this.foes.values()) {
    const t = f.t; if (!f.on || !this.impIs(t.c) || now - t.t > 0.6) continue; const go = t.act === ACT.ONRUSH; if (!go && t.act !== ACT.RWIND && t.act !== ACT.RHOLD) continue;
    const k = CH.skillOfKind(t.c, 'onrush'); if (!k || hyp(t.x - m.x, t.y - m.y) > k.range + 90) continue; const ux = Math.cos(t.aim), uy = Math.sin(t.aim), dx = m.x - t.x, dy = m.y - t.y, al = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux);
    if (al < -20 || off > 110) continue; const since = now - (t.act0[ACT.RWIND] || now), left = go ? 0.05 : t.act === ACT.RHOLD ? 0.15 : Math.max(0.12, k.charge - since);
    bm.push({ x: t.x, y: t.y, ux, uy, both: false, r: k.reach + HR, v: k.range / k.rushTime, len: k.range + 30, at: now + left, dmg: k.damage + k.blastDamage });
    if (off < k.reach + 20) { this.aimed[t.id] = now; this.stats.igDodge = (this.stats.igDodge || 0) + 1; }
  }
};
P.impFoe = function (f, pl, now) {
  const t = f.t, m = this.look.me; if (pl.id === 'last' || pl.id === 'wait') return;
  if (t.rageTo > now) {                                      // 暴怒：拉開等它結束（他一秒 104 px，平常走得比我快一點）
    const R = (f.arm.gun ? 0 : f.arm.R); if (!(f.still > 0.6)) { pl.id = 'kite'; pl.band = [R + 70, R + 210]; pl.wB = 0.45; pl.wG = this.arm.gun ? 0.6 : 0.3; pl.wR = 1.3; pl.sprint = 1; if (f.d < R + 60) this.flee(f, now, 0.4); this.stats.igWait = (this.stats.igWait || 0) + 1; } return;
  }
  if ((t.act === ACT.RWIND || t.act === ACT.RHOLD) && f.d < 280) { pl.sprint = 1; if (this.wallBehind(f)) { const s = adiff(t.aim, f.ang + Math.PI) > 0 ? -1 : 1, a = t.aim + s * Math.PI / 2; pl.free = 0.4; this.goTo(m.x + Math.cos(a) * 90, m.y + Math.sin(a) * 90, now); } return; }
  if (!this.arm.gun && this.walled(f, now) && f.d > 18 && f.d < 120 && !pl.free && pl.id !== 'retreat' && pl.id !== 'kite') { pl.free = 0.4; pl.sprint = 1; this.goTo(t.x - Math.cos(t.aim) * 24, t.y - Math.sin(t.aim) * 24, now); }      // 近戰繞到盾的背後
};
// ---------------------------------------------------------------- 隊友是禁軍：他舉著盾，拿槍的站到他背後
P.impShelter = function (f, pl, now) {
  if (!this.tm.on || !this.arm.gun || this.arm.circle || pl.free || pl.id === 'retreat' || pl.id === 'last') return; const m = this.look.me;
  for (const o of this.knownMates(now)) {
    if (!o.seen || !o.k || !this.impIs(o.c) || o.k.act === ACT.ONRUSH || hyp(o.x - m.x, o.y - m.y) > 200 || !(o.k.fl & FL.BLOCK || o.k.wardTo > now)) continue;
    const a = Math.atan2(f.y - o.y, f.x - o.x), d = hyp(f.x - o.x, f.y - o.y); if (d > this.arm.R - 20) continue;
    pl.free = 0.35; this.goTo(o.x - Math.cos(a) * 34, o.y - Math.sin(a) * 34, now); this.stats.igHide = (this.stats.igHide || 0) + 1; return;
  }
};
module.exports = { START, TIMES };
