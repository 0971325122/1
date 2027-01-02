'use strict';
/*
 * PIXEL ARENA V0.71 - 夢魘的大腦：傷害控制（方法裝到 Mind.prototype 上，總說明在 server/mind.js；每個角色怎麼打在 server/playbook-minilove.js）
 *
 * 只看角色資料的 doctrine、triage 和技能的 kind，不看角色 id。
 *
 *   自己是傷害控制（使用者指定）
 *     （遠處用匕首、近了換斧頭：武器照距離算哪一把划算，mind-act.js 的 makePlan 本來就會挑）
 *     dcZap      Q：E 也好了才最想放（暈住接處決）；他正在蓄力就拿來打斷；自己血少、E 沒好就不貼上去
 *     dcPurge    E：抓得到就放；快被圍死的時候拿來躲（期間無敵）
 *     dcMedic    V：隊友殘血、在搆得到的地方就先治療；搆不到而且沒有人黏著我就走過去（dcPlan）
 *   對手是傷害控制
 *     控制、爆炸、火丟在她身上沒有用：mind-ruyi.js 的 ruFree 把她算進「不吃控制」；dcBite 再把爆炸和射出去的東西打折
 *     dcSoft     槍對她只剩五成五：武器、勝負都照打折算，所以會改用近戰
 *     dcFoe      她的 Q、E 都好了：拉開到電擊搆不到的地方，等她用掉
 *   隊友裡有傷害控制
 *     dcLean     自己殘血：往她那邊靠
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, adiff } = require('./mind.js');

const IN = CFG.IN, HR = CFG.HIT_R, P = Mind.prototype, about = Book.about;
/*
 * 調出來的數字（用 node tools/bots.js 重量）：heal 隊友剩幾成就治療、walk 剩幾成才特地走過去、lean 自己剩幾成就往她那邊靠、far 走過去最遠多遠；
 * 對手也有處決的時候（V0.71.1）：sure 他的血要在處決傷害的幾成以下才算劈得死、hold 劈不死就少想放多少、duel 要不要先拉開、near 拉開到多遠
 */
const KNOB = { heal: 0.62, walk: 0.5, lean: 0.5, far: 260, sure: 0.9, hold: 0.6, duel: 1, near: 190 };
const medkit = (c) => (c && c.aux && c.aux.kind === 'medkit' ? c.aux : null);

P.dcIs = function (c) { return !!c && !!c.doctrine; };
// ---------------------------------------------------------------- V
P.dcHurt = function (now, lim, far) {
  const m = this.look.me; let b = null, bv = 0;
  for (const o of this.tm.on ? this.knownMates(now) : []) {
    if (!o.seen || !o.k || !(o.hpf < lim) || this.dcAided(o.id)) continue; const d = hyp(o.x - m.x, o.y - m.y); if (d > far || !this.look.map.lineOfSight(m.x, m.y, o.x, o.y)) continue;
    const v = 1.2 - o.hpf - d / 900; if (v > bv) { bv = v; b = o; } }
  return b;
};
P.dcAided = function (id) { for (const q of this.look.aid || []) if (q[0] === id && q[1] > 2) return true; return false; };
P.dcMedic = function (now) {
  const m = this.look.me, k = medkit(m.c); if (!k) return false;
  if (m.act === ACT.MEDIC) return true;                      // 正在施放：什麼都不按，讓它放完
  if (this.look.hud.vc !== 0 || this.busy || this.muted || (this.intent && this.intent.sent)) return false;
  const o = this.dcHurt(now, KNOB.heal, k.range - 4); if (!o) return false;
  for (const g of this.near) if (g.seen && !g.arm.gun && g.d < g.arm.R + 4 && g.still < 0.4) { if (o.hpf > 0.3) return false; }      // 有人正貼著打我：施放多半會被打斷，隊友不急就先打
  const a = Math.atan2(o.y - m.y, o.x - m.x); this.look2(a, hyp(o.x - m.x, o.y - m.y), 9); this.intent = null;
  if (Math.abs(adiff(a, this.aim)) < 0.3 && this.press(IN.CSKILL)) this.stats.dcHeal = (this.stats.dcHeal || 0) + 1;
  return true;
};
P.dcPlan = function (f, pl, now) {
  const m = this.look.me; if (pl.id === 'last') return;
  if (!pl.free && this.look.hud.vc !== undefined && this.look.hud.vc < 1 && !(f.d < 60) && !this.ch.kill) {
    const o = this.dcHurt(now, KNOB.walk, KNOB.far); if (o && hyp(o.x - m.x, o.y - m.y) > 60) { pl.free = 0.7; pl.sprint = 1; this.goTo(o.x, o.y, now); this.note1('r_medic', pl.id); this.stats.dcGo = (this.stats.dcGo || 0) + 1; return; } }
  if (pl.id === 'retreat') return;
  if (this.dcDuel(f, pl)) return;
  // 處決好了、他就在旁邊：貼過去抓
  if (this.has('purge') && f.d < 74 && f.los) { pl.band = [8, about(this.has('purge')).max - 6]; pl.wB = 0.45; pl.wG *= 1.25; pl.sprint = 1; }
};
// ---------------------------------------------------------------- Q、E
P.dcZap = function (k, f, s, now) {
  if (!f.los || !this.hittable(f) || f.d > k.range - 4 || f.d < 18 || f.t.car) return null;
  if (this.dcBack(f) && f.hpe > 120 * KNOB.sure) return null;      // 閃到他身邊只會先被他抓
  const e = this.has('purge'), c = f.t.c, hard = this.ruFree(f.t) || (c.pierce && c.pierce.noStun) || (c.resist && (c.resist.noStun || c.resist.stun < 0.4));
  if (hard && !(e && f.d > 40)) return null;
  if (!e && (this.hpf < 0.35 || f.d > 70)) { if (!(f.wind && f.wind.at > now + 0.05)) return null; }      // 接不上處決：只拿來打斷，或已經在旁邊
  const v = (e ? Math.min(0.85, 120 / f.val) * 0.9 : 0.12) + (hard ? 0 : this.stops(f, now) + Math.min(0.3, this.arm.dps * 0.8 / f.val)) - this.price(k);
  return v > 0 ? { v, a: f.ang, d: f.d, tol: 0.3 } : null;
};
P.dcPurge = function (k, f, s, now) {
  if (!f.los || !this.hittable(f) || f.d > k.range + HR - 3) return null; let n = 0; for (const g of this.near) if (g !== f && g.seen && g.d < 170) n++;
  const back = this.dcBack(f) && f.hpe > k.damage * KNOB.sure ? KNOB.hold : 0;      // V0.71.1：劈不死他、他的處決也好了——放開的那一刻換他抓我
  const v = this.worth(f, k.damage, 0.97, 0, 0) - back + this.stops(f, now) + Math.min(0.3, n * 0.1) + (this.hpf < 0.35 ? 0.15 : 0) - this.price(k); return v > 0 ? { v, a: f.ang, d: f.d, tol: 3 } : null;
};
// 他也抓得住我、而且好了
P.dcBack = function (f) { const e = CH.skillOfKind(f.t.c, 'purge'); return !!e && this.foeCd(f, e) < 1.7; };
// 同角色對打：劈得死之前留在匕首的距離，別走進他抓得到的地方
P.dcDuel = function (f, pl) {
  const k = CH.skillOfKind(this.look.me.c, 'purge'); if (!k || !KNOB.duel || !this.dcBack(f) || f.hpe <= k.damage * KNOB.sure || pl.id === 'last' || pl.id === 'retreat') return false;
  pl.band = [KNOB.near, KNOB.near + 90]; pl.wB = 0.4; pl.wG *= 0.7; pl.sprint = 1; this.stats.dcDuel = (this.stats.dcDuel || 0) + 1; return true;
};
// ---------------------------------------------------------------- 對手是她
const BOOM = { smokeshot: 1, maw: 1 };
P.dcSoft = function (c, a) { return c && c.triage && a.gun ? 1 - c.triage.ranged : 1; };
P.dcBite = function (c, kind, s) { if (!this.dcIs(c)) return 1; return BOOM[kind] ? 0.1 : kind === 'vortex' ? 0.15 : s.speed && s.shape === 'line' && !s.rush && c.triage ? 1 - c.triage.ranged : 1; };
P.dcFoe = function (f, pl, now) {
  const c = f.t.c, q = CH.skillOfKind(c, 'rectify'), e = CH.skillOfKind(c, 'purge'); if (!q || !e || pl.id === 'last' || pl.id === 'retreat' || pl.id === 'wait' || this.ch.kill) return;
  if (f.still > 0.4 || f.hpe < 60 || this.ruFree(this.look.me) || this.itch > 0.55) return; if (this.foeCd(f, q) > 0.4 || this.foeCd(f, e) > 0.6) return;
  const gun = this.arm.gun || this.weaponsOf().some((a) => a.gun); if (!gun && this.look.me.hp > 135) return;
  pl.band = [q.range + 14, q.range + 74]; pl.wB = 0.34; pl.wG *= gun ? 0.9 : 0.6; pl.id = pl.id === 'press' ? 'poke' : pl.id; this.note1('r_zap', pl.id); this.stats.dcFar = (this.stats.dcFar || 0) + 1;
};
// ---------------------------------------------------------------- 隊友是她：殘血往她那邊靠
P.dcLean = function (pl, now) {
  const m = this.look.me; if (!this.tm.on || medkit(m.c)) return false;
  let b = null, bd = 420; for (const o of this.knownMates(now)) { if (!medkit(o.c) || !(o.hpf > 0.15)) continue; const d = hyp(o.x - m.x, o.y - m.y); if (d < bd) { bd = d; b = o; } }
  if (b) this.nurse = { x: b.x, y: b.y, t: now }; else if (this.nurse && now - this.nurse.t < 8) { b = this.nurse; bd = hyp(b.x - m.x, b.y - m.y); }      // 走出畫面了：照最後看到她的地方
  if (!b || this.hpf > KNOB.lean || bd < 52 || bd > 420 || pl.id === 'last' || this.ch.kill || this.dcAided(m.id)) return false;
  pl.free = 0.8; pl.sprint = 1; this.goTo(b.x, b.y, now); this.note1('r_care', pl.id); this.stats.dcLean = (this.stats.dcLean || 0) + 1; return true;
};
// 主要的用處是控制（或火）的招：打在她身上只剩這幾成
const MIND = { dread: 0.3, shed: 0.1, kiss: 0.1, haze: 0.4, abyss: 0.6, vortex: 0.25, decon: 0.3, utter: 0.8, lament: 0.5, resound: 0.4, intimidate: 0 };
{ const rate = P.ruRate; P.ruRate = function (k, s, f, r) { const o = rate.call(this, k, s, f, r); if (!o || !this.dcIs(f.t.c) || MIND[k.kind] === undefined) return o; o.v = o.v * MIND[k.kind] - 0.1; return o.v < 0.03 ? null : o; }; }
module.exports = { KNOB };
// 包在禁軍那三個後面：估武器、技能、挑技能的時候一起算
{ const soft = P.impSoft, bite = P.impBite; P.impSoft = function (c, a) { return soft.call(this, c, a) * this.dcSoft(c, a); }; P.impBite = function (c, kind, s) { return bite.call(this, c, kind, s) * this.dcBite(c, kind, s); }; }
