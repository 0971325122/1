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
 *     （V0.68.1，第二套）
 *     impStance  現在想用哪一套：遠的換第二套擲鐧、對手背後有牆換第二套靠上去、被圍換第二套龍吼；鐧飛出去、沒事做的時候看哪一套好了
 *     impCane    Q 百步穿楊：離得遠、看得到就舉起來，蓄滿、對準才放；一直沒有就按右鍵收起來
 *     impLean    E 鐵山靠：撞得到牆的時候最想放
 *     impRoar    C 神龍抬首：扇形裡有兩個人以上；只有一個就等他靠近（自己血少、有隊友跟得上就不挑）
 *     impSelf    鎖血中當成滿血；impPlan 「熱血沸騰」還沒用掉：血少了也不撤退、不拉開，照樣貼上去打
 *   對手是禁軍
 *     impNews    第一次打到致命（鎖血）：一直打到那時候，接著 2 秒內拉開，等 3 秒暴怒結束；有人被掀到半空（im.up）：隊友跟上去打
 *     impRate    他在蓄力、逆鱗沒在冷卻：不用控制技去打斷他
 *     impFan     他站定了：扇形半秒後吼，走出去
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

const now0 = (M) => M.look.now;
P.impStart = function () { this.im = { at: -1e9, quit: -1e9, lane: null, laneAt: 0, upTo: -1e9, cane: -1e9, caneNo: -1e9, up: {}, vow: {}, scale: {} }; };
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
  if (k.kind === 'rage' && e[3] === 1) return true;          // 「熱血沸騰」給的：不佔冷卻
  if (k.kind === 'javelin') {
    if (e[2] === 3) I.cane = now;
    else if (e[2] === 1) { this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.lockTo = Math.max(this.lockTo, now + k.recover); this.stats.casts++; this.stats.igCane = (this.stats.igCane || 0) + 1; I.cane = -1e9; this.link(k, now); }
    else if (e[2] === 4) { this.myCd[k.cdUid] = now + k.cancelCooldown; I.cane = -1e9; I.caneNo = now; }
    return true;
  }
  if (k.kind === 'lean' && e[2] === 7) { this.stats.igLean = (this.stats.igLean || 0) + e[3]; return true; }
  if (k.kind === 'dragonroar') {
    if (e[2] === 5) { this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.lockTo = Math.max(this.lockTo, now + k.windup + k.recover); this.stats.casts++; }
    else if (e[2] === 1) this.stats.igRoar = (this.stats.igRoar || 0) + e[3]; return true;
  }
  if (e[2] === 2) return true;                               // 牢不可破、暴怒結束
  return false;
};
P.impSelf = function () {
  const m = this.look.me, a = m.act, now = this.look.now, arm = this.arm;
  if (a === ACT.RWIND || a === ACT.RHOLD) { const k = CH.skillOfKind(m.c, 'onrush'); this.slowT = 0.8; this.slowK = k ? k.chargeMoveMult : 0.5; this.canRun = false; this.busy = true; }
  else if (a === ACT.CAIM) { const k = CH.skillOfKind(m.c, 'javelin'); this.slowT = 0.8; this.slowK = k ? k.chargeMoveMult : 0.5; this.canRun = false; this.busy = true; }
  else if (a === ACT.WARD || a === ACT.ONRUSH || a === ACT.RSLAM || a === ACT.LEAN || a === ACT.DRAGO) { this.rooted = true; this.busy = true; }
  const V = m.c.seethe; if (V && m.vow > 0) { this.hp = m.hp + 90; this.hpf = 1; }
  const B = CH.skillOfKind(m.c, 'bastion'), R = m.rageTo > now ? CH.skillOfKind(m.c, 'rage') : null;
  if (m.wardTo > now && B) { arm.bash = true; arm.dmg = B.bashDamage; arm.R = B.bashRange + HR; arm.cd = B.bashCooldown; arm.wu = B.bashWindup; arm.arc = B.bashArc; this.canRun = false; this.slowT = 0; this.slowK = 1; }
  if (R) { arm.dmg += R.damageAdd; arm.cd /= R.attackSpeed; }
  if (B && (arm.bash || R)) { arm.dps = arm.dmg / arm.cd; this.atkAt = this.swAt + arm.cd; }
};
// 被混亂、沉默、恐懼：牢不可破放得出來（mind-act.js 的 breakFree 前面問）
// V0.73.1：兩套技能組同一格共用冷卻——a、b 兩種技能（kind）記在同一格冷卻上嗎
P.impSame = function (a, b) { const c = this.look.me.c, x = CH.skillOfKind(c, a), y = CH.skillOfKind(c, b); return !!(x && y && x.cdUid === y.cdUid); };
// 龍吼現在放得出來、而且掃得到兩個人以上：和暴怒同一格的時候，C 留給龍吼
P.impRoarWorth = function () { const c = this.look.me.c, D = CH.skillOfKind(c, 'dragonroar'); if (!D || !this.impSame('rage', 'dragonroar') || this.mineCd('dragonroar') >= 0.1) return false; const r = this.impRoar(D, this.T || {}, now0(this)); return !!(r && r.v >= 0.9); };
P.impFree = function () {
  const m = this.look.me, k = CH.skillOfKind(m.c, 'bastion'); if (!k || this.mineCd('bastion') > 0.05 || (m.fl & (FL.STUN | FL.DOWN))) return false;
  const x = CH.lureOf(m.lx); if (!(m.fl & (FL.MUTE | FL.FEAR)) && !x.flee && !CH.nailedOfBits(m.bits)) return false;
  if (k.set >= 0 && k.set !== this.set) { if (now0(this) > this.setAt + 0.4 && !this.busy && this.press(IN.SWAP)) { this.setAt = now0(this); return true; } return false; }      // V0.68.1：在第二套——先換回來
  if (this.look.hud.cds[k.slot] !== 0) return false;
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
  const m = this.look.me; if (m.rageTo > now || this.hpf < 0.25 || this.impRoarWorth()) return null; let n = 0; for (const g of this.near) if (g.seen && g.d < 190) n++;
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
  if (a === ACT.CAIM || this.impCaneUp(now)) { this.impCane(now, f); return true; }
  if (a === ACT.WARD || a === ACT.ONRUSH || a === ACT.RSLAM || a === ACT.LEAN || a === ACT.DRAGO) { this.intent = null; if (f && f.on) this.look2(f.ang, f.d, 2); return true; }
  if (this.impCaneGo(now, f)) return true;
  const k = CH.skillOfKind(m.c, 'onrush'); if (!k || this.unarmed) return false; const bit = SLOT[k.slot];
  if (a === ACT.RWIND || a === ACT.RHOLD) {
    this.intent = null; if (I.at < 0) I.at = now; const t = now - I.at, s = this.impLane(k, now); if (s) this.look2(s.a, s.d, 9);
    const full = a === ACT.RHOLD, need = t < k.charge + 0.5 ? 0.42 : 0.28;
    if (full && s && s.v >= need && Math.abs(adiff(s.a, this.aim + clamp(adiff(s.a + this.err, this.aim), -0.45, 0.45))) <= s.tol) return true;      // 放開 = 衝
    if (full && (t > k.charge + 2.2 || (!s && t > k.charge + 0.7))) { this.bits |= bit; this.press(IN.ALT); return true; }
    this.bits |= bit; return true;
  }
  if (this.busy || this.muted || m.wardTo > now || this.ready.indexOf(k) < 0 || now < I.quit + 1.2 || now < (this.castNext || 0) || (m.fl & FL.SWING) || (this.prev & bit) || (this.intent && this.intent.sent) || now < I.laneAt || this.plan.id === 'retreat') return false;
  I.laneAt = now + 0.15; const s = this.impLane(k, now); if (!s || s.v < START) return false;
  const c = CH.skillOfKind(m.c, 'rage'); if (c && this.ready.indexOf(c) >= 0 && s.n >= 2 && !this.impRoarWorth() && this.press(SLOT[c.slot])) { I.laneAt = now + 0.35; return true; }      // 掃得到兩個人以上：先暴怒（龍吼值得放、又和暴怒同一格的時候留給龍吼）
  this.intent = null; this.bits |= bit; I.at = now; this.look2(s.a, s.d, 9); this.stats.igWind = (this.stats.igWind || 0) + 1; return true;
};

// ---------------------------------------------------------------- 第二套（V0.68.1）
P.impFans = function (r, half, a) { let n = 0; for (const g of this.near) if (g.seen && g.los && g.d < r && this.hittable(g) && Math.abs(adiff(g.ang, a)) < half) n++; return n; };
P.impBackWall = function (f, a, d) { return !!this.look.map.raycast(f.x, f.y, f.x + Math.cos(a) * d, f.y + Math.sin(a) * d); };
P.impStance = function (f, now) {
  const c = this.look.me.c, up = (kind) => { const k = CH.skillOfKind(c, kind); return k && this.mineCd(kind) < 0.1 ? k : null; }, J = this.unarmed ? null : up('javelin'), N = up('lean'), D = up('dragonroar'); let a = 0, b = 0;
  const crowd = D && this.impFans(D.range - 15, 1.2, f.ang) >= 2, oneC = this.impSame('rage', 'dragonroar');      // V0.73.1：暴怒、龍吼同一格——被圍的時候 C 只算龍吼那一套
  if (!this.unarmed && up('onrush')) a += f.d < 200 ? 0.35 : 0.1; if (up('rage') && f.d < 130 && !(oneC && crowd)) a += 0.35; if (up('bastion')) a += f.d < 90 ? 0.3 : this.tm.on ? 0.2 : 0.05;
  if (J && f.los && f.d > 130) b += f.d > 180 || f.arm.gun ? 0.9 : 0.5; if (N && f.d < 90) b += this.impBackWall(f, f.ang, 62) ? 0.75 : 0.3; if (D && f.d < 170) { const n = this.impFans(D.range - 15, 1.2, f.ang); b += n >= 2 ? 1 : this.hpf < 0.5 ? 0.5 : 0.35; }
  return b > a + 0.15 ? 1 : a > b + 0.15 ? 0 : this.set;
};
P.impCaneUp = function (now) { return this.im.cane > now - 0.2; };      // 剛按下去、動作還沒送到
P.impCaneGo = function (now, f) {
  const m = this.look.me, k = CH.skillOfKind(m.c, 'javelin'), I = this.im; if (!k || this.unarmed || k.set !== this.set || !f || !f.on || !f.seen || !f.los || !this.hittable(f)) return false;
  if (this.busy || this.muted || m.wardTo > now || this.ready.indexOf(k) < 0 || now < I.caneNo + 1 || now < (this.castNext || 0) || (m.fl & FL.SWING) || (this.prev & SLOT[k.slot]) || (this.intent && this.intent.sent)) return false;
  const gap = f.arm.gun ? 90 : f.arm.R + 75, keep = this.impSame('javelin', 'bastion') && this.mineCd('bastion') < 0.1 && !f.arm.gun ? 150 : 0;      // V0.73.1：和牢不可破同一格——對手還近就不擲，Q 留著解控制
  if (f.d < Math.max(gap, keep, f.still > 1 ? 40 : 100) || f.d > k.range - 25) return false;
  for (const g of this.near) if (g !== f && !g.arm.gun && g.d < 80) return false;      // 有人貼著
  this.intent = null; this.bits |= SLOT[k.slot]; I.cane = now; this.look2(f.ang, f.d, 9); this.stats.igAim = (this.stats.igAim || 0) + 1; return true;
};
P.impCane = function (now, f) {
  const m = this.look.me, k = CH.skillOfKind(m.c, 'javelin'), I = this.im; this.intent = null; if (!k) return; const bit = SLOT[k.slot]; if (I.cane < 0) I.cane = now; const t = now - I.cane; let ok = false, best = null, bv = 0;
  for (const g of this.near) { if (!g.on || !g.seen || !g.los || g.d > k.range - 5 || !this.hittable(g)) continue; const v = (g === f ? 0.4 : 0) + g.d / k.range * 0.5 + (g.still > 0.3 ? 0.5 : 0) + clamp(1 - g.hp / 150, 0, 0.6); if (v > bv) { bv = v; best = g; } }
  if (best) { const fly = best.d / k.speed + 0.06, o = this.where(best, best.still > fly ? 0 : fly * 0.8, A), a = Math.atan2(o.y - m.y, o.x - m.x), d = hyp(o.x - m.x, o.y - m.y); this.look2(a, Math.min(k.range, d + 24), 9); ok = Math.abs(adiff(a, this.aim)) < Math.atan2(k.hitRadius + HR * 0.6, d) && (best.still > fly || best.sp < 60 || t > k.charge + 0.4 + (I.caneWait || 0)); }
  if (m.act === ACT.CAIM && t >= k.charge + 0.05 && ok) { I.caneWait = this.rnd() * 0.5; return; }      // 放開 = 擲
  if (t > k.charge + 2.6 || (!best && t > k.charge + 0.8) || (t > 0.3 && this.near.some((g) => !g.arm.gun && g.d < g.arm.R + 12 && t < k.charge - 0.35))) { this.bits |= bit; this.press(IN.ALT); return; }
  this.bits |= bit;
};
P.impLean = function (k, f, now) {
  const m = this.look.me; if (!f.los || !this.hittable(f) || f.d > k.range + k.reach - 8) return null; const o = this.where(f, f.still > 0.25 ? 0 : 0.16, A), a = Math.atan2(o.y - m.y, o.x - m.x), wall = this.impBackWall(f, a, 62) && !f.t.c.dragonkin;
  const dmg = k.damage + (wall ? k.wallDamage : 0), v = 0.1 + Math.min(1, dmg / f.hp) * 0.55 + (dmg >= f.hp ? 0.3 : 0) + (wall ? 0.35 : 0) + (this.walled(f, now) ? 0.15 : 0); return v > 0.3 ? { v: v - 0.12, a, d: f.d, tol: Math.max(0.12, Math.atan2(14, f.d)) } : null;
};
P.impRoar = function (k, f, now) {
  let bx = 0, by = 0; for (const g of this.near) if (g.seen && g.los && g.d < k.range - 12) { bx += Math.cos(g.ang); by += Math.sin(g.ang); } if (!bx && !by) return null;
  const a = Math.atan2(by, bx), n = this.impFans(k.range - 12, k.arc * Math.PI / 360 - 0.15, a), mates = this.tm.on && this.knownMates(now).some((o) => o.seen && hyp(o.x - f.x, o.y - f.y) < 190);
  return n >= 2 ? { v: 0.7 + n * 0.1, a, d: f.d, tol: 0.35 } : n && f.d < (this.hpf < 0.45 || mates ? k.range - 30 : 110) && !(f.still > 0.5) ? { v: this.hpf < 0.45 || mates ? 0.42 : 0.34, a, d: f.d, tol: 0.35 } : null;
};
P.impNews = function (e, t) {
  const I = this.im; if (e[0] === 'Ilf') { I.up[e[1]] = t + e[3]; return; } if (e[0] === 'Ins') { const c = this.foes.get(e[1]); I.scale[e[1]] = t + (c && c.t.c && c.t.c.reversal ? c.t.c.reversal.cooldown : 30); return; }
  I.vow[e[1]] = e[2] === 1 ? t + 2 : t;
};
P.impFan = function (e, f, t) {
  const k = CH.skillByUid(f.t.c, e[5]); if (!k || k.kind !== 'dragonroar' || !this.hostile(f.t)) return;
  this.warn(['tg', e[1], 2, e[6], e[7], e[9], e[10], e[8], e[3]], t); this.stats.igFan = (this.stats.igFan || 0) + 1;
};

// ---------------------------------------------------------------- 站位
P.impPlan = function (f, pl, now) {
  const m = this.look.me;
  if (m.c.seethe && (m.vow > 0 || (m.vow === 0 && m.hp < m.max * 0.45)) && (pl.id === 'retreat' || pl.id === 'poke' || pl.id === 'kite' || pl.id === 'wait') && !(f.t.rageTo > now) && f.d < 280) { pl.id = 'press'; pl.band = [6, this.arm.R - 3]; pl.sprint = 1; pl.wB = 0.3; pl.wG = Math.max(pl.wG, 1); pl.wR = Math.min(pl.wR, 0.6); pl.cover = 0; this.stats.igDare = (this.stats.igDare || 0) + 1; }      // V0.68.1：倒下之前還有一條命，照打（V0.73.1：撤退時設的往後躲、找掩護的權重也改回來，不然嘴上照打、腳還在退）
  if (pl.id === 'last' || pl.id === 'retreat') return;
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
  const now = this.look.now; if (f.t.c.reversal && (s.cc >= 0.2 || k.kind === 'intimidate' || k.kind === 'decon') && !(this.im.scale[f.id] > now) && (f.t.act === ACT.RWIND || f.t.act === ACT.RHOLD || f.t.act === ACT.CAIM)) { this.stats.igCalm = (this.stats.igCalm || 0) + 1; r.v -= 0.5; if (r.v < 0.05) return null; }      // 他在蓄力：打斷會觸發逆鱗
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
    const t = f.t; if (!f.on || !this.impIs(t.c) || now - t.t > 0.6) continue;
    if (t.act === ACT.CAIM) {                                // 舉著鐧瞄準：那條線放開就飛過來
      const k = CH.skillOfKind(t.c, 'javelin'); if (!k || f.d > k.range + 60 || Math.abs(adiff(t.aim, f.ang + Math.PI)) > 0.7) continue;
      bm.push({ x: t.x, y: t.y, ux: Math.cos(t.aim), uy: Math.sin(t.aim), both: false, r: k.hitRadius + HR + 5, v: k.speed, len: k.range, at: now + Math.max(0.1, k.charge - (now - (t.act0[ACT.CAIM] || now))), dmg: k.damage + k.blastDamage }); this.aimed[t.id] = now; continue;
    }
    const go = t.act === ACT.ONRUSH; if (!go && t.act !== ACT.RWIND && t.act !== ACT.RHOLD) continue;
    const k = CH.skillOfKind(t.c, 'onrush'); if (!k || hyp(t.x - m.x, t.y - m.y) > k.range + 90) continue; const ux = Math.cos(t.aim), uy = Math.sin(t.aim), dx = m.x - t.x, dy = m.y - t.y, al = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux);
    if (al < -20 || off > 110) continue; const since = now - (t.act0[ACT.RWIND] || now), left = go ? 0.05 : t.act === ACT.RHOLD ? 0.15 : Math.max(0.12, k.charge - since);
    bm.push({ x: t.x, y: t.y, ux, uy, both: false, r: k.reach + HR, v: k.range / k.rushTime, len: k.range + 30, at: now + left, dmg: k.damage + k.blastDamage });
    if (off < k.reach + 20) { this.aimed[t.id] = now; this.stats.igDodge = (this.stats.igDodge || 0) + 1; }
  }
};
P.impFoe = function (f, pl, now) {
  const t = f.t, m = this.look.me; if (pl.id === 'last' || pl.id === 'wait') return;
  if (t.rageTo > now || this.im.vow[t.id] > now) {          // V0.68.1：鎖血中也拉開
                                       // 暴怒：拉開等它結束（他一秒 104 px，平常走得比我快一點）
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
