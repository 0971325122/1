'use strict';
/*
 * PIXEL ARENA V0.68 - 夢魘的大腦：如意（方法裝到 Mind.prototype 上，總說明在 server/mind.js；每個角色怎麼打在 server/playbook-ruyi.js）
 *
 * 只看角色資料的 strings、serene 和技能的 kind，不看角色 id。畫面上看得到的：身邊繞著的寶珠（幾成）、身上的水紋（高山流水）——
 * senses.js 放在 t.jd、t.srnTo，自己的在 me.jd、me.srnTo；HUD「全隊寶珠」的那一份在 look.jades（編號 → 剩多少）。
 *
 *   自己是如意（使用者指定的三條）
 *     ruPlan    跟在隊友後面：挑一個隊友，站在他背向敵人的那一邊；被追就往最耐打的隊友身邊跑、躲到他另一邊。沒有活著的隊友才照一般的退法
 *     ruPearl   寶珠看準開戰前放：有人看到敵人在附近、或已經打起來，而且全隊缺得夠多；一直沒有遇到人、大家都沒有寶珠就先放（冷卻可以先轉）
 *     ruRend    肝腸寸斷留給：隊友正被控制或大招快到了、全隊正要衝進去、自己反正跑不掉了（對方拿不到分）。剩一個隊友、隊友快死光的時候不用
 *     ruAct     沒有普攻：只放技能、丟投擲物
 *   對手是如意
 *     ruPick    優先殺他；寶珠快碎的先打。身上有高山流水的人先放一邊
 *     ruRate    他、或身上有高山流水的人：純控制的招不放，帶控制的招只算傷害
 *     ruFoe     他們拿到高山流水的那 20 秒：拉開拖時間（打得死、人比較多就照打）
 *   隊友裡有如意
 *     ruBold    自己身上有高山流水：控制都不用怕，壓上去
 *     （保護他：定位資料寫了「保護單位」，照 mind-trait.js 的 traitWard、mind-role.js 的回防）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const Roles = require('../shared/roles.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, SLOT } = require('./mind.js');

const FL = CFG.FL, PR = CFG.PLAYER_R, P = Mind.prototype, about = Book.about;
const HURT = FL.STUN | FL.DOWN | FL.FEAR | FL.MUTE;
/*
 * 調出來的數字（改了用 node tools/bots-clash.js 重量）：need 全隊缺幾成寶珠才放、see 敵人離隊友多近算快開戰、idle 沒遇到人等幾秒就先放、gap 站在隊友背後多遠、
 * rend 肝腸寸斷要值多少才用、wait 對手有高山流水的時候要不要拖
 */
const KNOB = { need: 0.5, see: 300, idle: 5, gap: 58, rend: 0.62, wait: 1 };
if (process.env.RY_KNOB) for (const q of process.env.RY_KNOB.split('/')) { const [k, v] = q.split('='); if (KNOB[k] !== undefined) KNOB[k] = +v; }

P.ruStart = function () { this.ry = { mate: 0, mateAt: -1e9, fullAt: 0, rendAt: -1e9, last: -1e9 }; };
P.ruIs = function (c) { return !!c && !!c.strings; };
// 他（或我）現在不吃任何控制
P.ruFree = function (t) { return !!t.c && (!!t.c.serene || t.srnTo > this.look.now); };

// ---------------------------------------------------------------- 自己：隊友、威脅
// 還活著、知道在哪裡的隊友
P.ruMates = function (now) { return this.tm.on ? this.knownMates(now).filter((o) => o.c && o.hpf > 0) : []; };
// 正在追我、或搆得到我的敵人（最近的）
P.ruHunter = function (now) {
  let b = null, bd = 1e9; for (const g of this.foes.values()) { if (!g.on || !g.seen || g.t.npc && g.d > 120) continue; const R = g.arm.gun ? Math.min(150, g.arm.R) : g.arm.R + 62; if (g.d < R && (g.los || g.d < 70) && (g.chase || g.d < 80 || (g.id === this.hurtBy && now - this.hurtAt < 1.5)) && g.d < bd && !(g.still > 0.8)) { bd = g.d; b = g; } } return b;
};
const main = (c) => Roles.of(c, 0, 0).main;
P.ruPlan = function (f, now) {
  const m = this.look.me, pl = this.plan, R = this.ry, mates = this.ruMates(now); if (!mates.length) return false;
  if (this.heist() && !(f && f.on && f.seen && f.d < 210)) return false;      // 偷禮物：沒有人在附近就照樣去搬禮物
  const foes = []; for (const g of this.foes.values()) if (g.on && now - g.t.t < 2.5 && g.d < 460) foes.push(g);
  const hunt = this.ruHunter(now);
  // 跟誰：近的、血多的；被追的時候找最耐打的。換人要差得夠多才換，免得跑來跑去
  let b = null, bv = -1e9; for (const o of mates) {
    const d = hyp(o.x - m.x, o.y - m.y), w = main(o.c); let v = -d / 190 + o.hpf * 0.5 + (o.seen ? 0.25 : -0.3) + (w === 'scout' || w === 'special' ? -0.5 : 0) + (o.id === R.mate ? 0.28 : 0);
    if (hunt) v += Math.min(0.5, (o.c.stats.hp * o.hpf) / 400) - (hyp(hunt.x - o.x, hunt.y - o.y) < 50 && o.hpf < 0.35 ? 0.4 : 0); else { let n = 0; for (const q of mates) if (q !== o && hyp(q.x - o.x, q.y - o.y) < 170) n++; v += n * 0.18; }      // 平常跟人多的那一邊
    if (v > bv) { bv = v; b = o; } }
  if (b.id !== R.mate) { R.mate = b.id; R.mateAt = now; }
  // 站哪裡：隊友背向敵人的那一邊；沒有敵人就跟在後面
  let ex = 0, ey = 0, w = 0; for (const g of foes) { const k = 1 / (60 + hyp(g.x - b.x, g.y - b.y)) * (g === hunt ? 2.5 : 1); ex += g.x * k; ey += g.y * k; w += k; }
  const map = this.look.map, a0 = w ? Math.atan2(b.y - ey / w, b.x - ex / w) : Math.atan2(m.y - b.y, m.x - b.x), G = w ? KNOB.gap : 46; let sx = b.x, sy = b.y;
  for (const t of [0, 0.5, -0.5, 1, -1]) { const x = b.x + Math.cos(a0 + t) * G, y = b.y + Math.sin(a0 + t) * G; if (!map.circleBlocked(x, y, PR + 2) && map.lineOfSight(b.x, b.y, x, y)) { sx = x; sy = y; break; } }
  const d = hyp(sx - m.x, sy - m.y); pl.id = hunt ? 'relief' : w ? 'behind' : 'escort'; pl.band = null; pl.wB = 0; pl.cover = 0; pl.wG = 0; pl.wR = 1.5; pl.ambush = 0;
  pl.sprint = hunt || d > 110 ? 1 : 0.4; this.stats.ruStay = (this.stats.ruStay || 0) + 1;
  if (d < (w ? 16 : 34)) { pl.free = 0; this.path = null; if (w && f && f.on) { pl.band = [Math.max(60, f.d - 14), f.d + 60]; pl.wB = 0.2; } } else { pl.free = hunt ? 1 : 0.85; this.goTo(clamp(sx, 20, map.PW - 20), clamp(sy, 20, map.PH - 20), now); }
  this.note1(hunt ? 'r_shield' : 'r_tail', pl.id); if (!f || !f.on) this.way(pl.id, 0.7, 0.15, hunt ? 'r_shield' : 'r_tail');
  return true;
};

// ---------------------------------------------------------------- 自己：出手
// 全隊缺幾成（0 = 都滿的、1 = 都沒有）；n = 幾個人
P.ruLack = function (k, now) {
  const L = this.look, m = L.me, more = L.hud.yst && L.hud.yst[4] > 0 ? 25 : 0, full = k.armor + more, back = L.mode.respawn || CFG.RESPAWN_TIME, J = L.jades; let lack = Math.max(0, full - m.jd), n = 1;
  for (const id in L.roster) { const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || !r.c || !(L.mode.coop || (r.team >= 0 && r.team === m.team))) continue; const fell = this.tm.fell ? this.tm.fell[id] : undefined; if (fell !== undefined && now - fell < back) continue; n++; lack += Math.max(0, full - ((J && J[id]) || 0)); }
  return { v: lack / (n * k.armor), n };
};
// 快打起來了：有隊友（或我）附近看得到敵人、或已經打起來了
P.ruSoon = function (now) {
  if (this.engaged(now)) return true; const m = this.look.me, pts = this.ruMates(now); pts.push(m);
  for (const g of this.foes.values()) if (g.on && now - g.t.t < 1.5) for (const o of pts) if (hyp(g.x - o.x, g.y - o.y) < KNOB.see) return true; return false;
};
P.ruPearl = function (k, now) {
  const q = this.ruLack(k, now), R = this.ry; if (this.ruSoon(now)) R.last = now;
  if (q.v < KNOB.need) return false; if (now - R.last < 0.5) return true;
  return q.v > 0.85 && now - Math.max(R.last, R.born || 0) > KNOB.idle;
};
// 肝腸寸斷現在值多少
P.ruRend = function (k, now) {
  const m = this.look.me; if (this.hpf < k.need + 0.01) return 0; const mates = this.ruMates(now).filter((o) => o.seen && !(o.k && this.ruFree(o.k))), ok = mates.filter((o) => o.hpf > 0.35); if (ok.length < 2) return 0;
  let sum = 0; for (const o of ok) sum += o.hpf; if (sum / ok.length < 0.5) return 0;
  const near = []; for (const g of this.foes.values()) if (g.on && g.seen && !g.t.npc) near.push(g); if (!near.length) return 0; let v = 0;
  for (const o of ok) {
    let n = 0; for (const g of near) if (hyp(g.x - o.x, g.y - o.y) < (g.arm.gun ? 190 : 95)) n++;
    if (!n) continue; if (o.k && (o.k.fl & HURT)) v += 0.38 + 0.08 * n;      // 正被控住
    for (const g of near) { const c = g.wind; if (c && c.s.cc >= 0.7 && hyp(g.x - o.x, g.y - o.y) < c.s.max + c.s.r + 20) v += 0.3; }      // 帶控制的大招正在蓄力
    v += 0.1;
  }
  if (this.tm.play && ok.length >= 2) v += 0.28;              // 戰術正要開始：大家準備衝進去
  const hunt = this.ruHunter(now); if (hunt && this.hpf < 0.62 && now - this.hurtAt < 1) v += 0.34;      // 反正快被打倒了：自己走，對方拿不到分
  return v - Math.max(0, 0.6 - sum / ok.length) - (this.look.mode.boss && this.look.boss && this.look.boss[7] <= 1 ? 1 : 0);
};
// 這一刻按什麼（mind-act.js 的 act 交給它；沒有普攻）
P.ruAct = function (now, f) {
  const L = this.look, m = L.me, R = this.ry; this.intent = null; if (!R.born) R.born = now;
  if (this.slip && this.look.hud.gl && this.tossTick(now)) return;
  if (f && f.on && f.seen) this.look2(f.ang, f.d, 1); else this.glance(now);
  if (!this.busy && !this.muted && now >= (this.castNext || 0)) for (const k of this.ready) {
    if (k.kind === 'rend' && this.ruRend(k, now) >= KNOB.rend) { if (this.press(SLOT[k.slot])) { this.castNext = now + 0.3; this.stats.ruRend = (this.stats.ruRend || 0) + 1; } return; }
    if (k.kind === 'pearl' && this.ruPearl(k, now)) { if (this.press(SLOT[k.slot])) { this.castNext = now + 0.2; this.stats.ruPearl = (this.stats.ruPearl || 0) + 1; } return; }
  }
  if (f && f.on) this.toss(now, f);
};

// ---------------------------------------------------------------- 對手
P.ruPick = function (f, now) {
  const t = f.t; let s = 0; if (this.ruIs(t.c)) s += 0.5 + (t.jd > 0 ? 0 : 0.15); else if (t.srnTo > now) s -= 0.12;
  if (t.jd > 0) s -= Math.min(0.2, t.jd / 250); return s;
};
// 他不吃控制：純控制的招不放；帶控制的招只算傷害的部分。罩得到別人就照放
P.ruRate = function (k, s, f, r) {
  if (!r || s.shape === 'buff' || s.shape === 'heal' || s.shape === 'move' || s.shape === 'util' || s.shape === 'set') return r;
  const c = (s.cc || 0) * 50 + (s.slow || 0) * 25 + (k.stacks ? 12 : 0); let soft = c ? c / (c + Math.max(1, s.dmg || 0)) : (s.dmg || 0) < 1 ? 1 : 0;
  if (soft > 0 && (s.shape === 'self' || s.shape === 'spot')) { let n = 0; for (const g of this.near) if (g !== f && g.seen && !this.ruFree(g.t) && hyp(g.x - f.x, g.y - f.y) < Math.max(40, s.r || 0)) n++; if (n) soft *= 0.4; }
  if (soft >= 0.9) { this.stats.ruNoCc = (this.stats.ruNoCc || 0) + 1; return null; }
  r.v *= 1 - soft * 0.8; return r.v < 0.02 ? null : r;
};
P.ruFoe = function (f, pl, now) {
  if (!KNOB.wait || this.ruIs(f.t.c) || !(f.t.srnTo > now) || pl.id === 'last' || pl.id === 'retreat' || pl.id === 'wait') return; if (f.hpe < 45 || f.hp / f.t.max < 0.35 || f.still > 0.5 || this.ch.rush) return;
  const S = this.ch.s; if (S && S.ours > S.theirs + 0.6) return;      // 他們剛少了一個人（如意自己倒下了）：人多就照打
  const R = f.arm.gun ? 150 : f.arm.R; pl.id = 'kite'; pl.band = [R + 34, R + 150]; pl.wB = 0.34; pl.wG *= this.arm.gun ? 0.9 : 0.55; pl.wR *= 1.15; pl.sprint = 1; this.note1('r_serene', 'kite'); this.stats.ruWait = (this.stats.ruWait || 0) + 1;
};
// 自己身上有高山流水：趁這段時間壓上去
P.ruBold = function (f, pl, now) {
  const m = this.look.me; if (!(m.srnTo > now) || m.c.serene || this.hpf < 0.32 || pl.id === 'last' || pl.id === 'wait' || this.ruFree(f.t)) return; if (pl.id === 'poke' || pl.id === 'kite' || pl.id === 'feint' || pl.id === 'bait') { pl.id = 'press'; pl.band = this.arm.gun ? [Math.max(24, this.arm.R * 0.4), this.arm.R * 0.8] : [this.arm.R * 0.35, this.arm.R - 5]; }
  if (pl.id !== 'press') return; pl.wG *= 1.35; pl.wR *= 0.72; pl.sprint = 1; this.note1('r_calm', 'press'); this.stats.ruBold = (this.stats.ruBold || 0) + 1;
};
module.exports = { KNOB };
