'use strict';
/*
 * PIXEL ARENA V0.45 - 夢魘的大腦：重武器（歌利亞的大劍）和把隊友擲出去（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 看的都是武器的 heft、技能的 kind，不看角色 id。
 *   自己拿大劍    heftHold 這一刀先不要舉（舉起來要 0.9 秒，會打空的不舉）、heftAim 舉劍中準心指在他揮下來那一刻會在的地方
 *   擲出隊友      tossTick 現在該不該請隊友讓我丟、tossAim 抓著的時候指哪裡、tossReply 有人要丟我：答應嗎
 *   隊友拿大劍    hefts 附近有沒有、pinWorth 控制技能留給他劍下的人、pinTick 控到了就回報「幫你按住了」
 *   對手拿大劍    heftDodge 他舉起來了、我這一下揮得完嗎、wallBehind 舉盾之前先看背後有沒有牆
 * 大劍舉起來之後打不斷（server/goliath.js），所以「他動不了就不會出手」對它不成立：threat 上的 firm。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');
const { PLAYS } = require('./playbook-plays.js');
const { Mind, hyp, clamp, adiff, SLOT, gapsOf, glide } = require('./mind.js');

const P = Mind.prototype, about = Book.about, HR = CFG.HIT_R, PR = CFG.PLAYER_R, CODE = LINES.CODE, D2R = Math.PI / 180;
const FAN = [0, 0.8, -0.8, 1.5, -1.5];              // 他躲開的時候可能往哪幾個方向跑（從我這裡往外）
const SPOT = { x: 0, y: 0 };
const hefty = (c) => { if (!c) return null; if (c._hefty === undefined) { const w = WEAPONS[weaponConfig.index[c.weapons[0]]]; Object.defineProperty(c, '_hefty', { value: w && w.heft ? w : null }); } return c._hefty; };
Mind.hefty = hefty;

// 頭上轉著星星（被打暈、倒地）：不一定知道還有幾秒，先當作夠我揮一刀
const stunned = (f) => (f.t.fl & (CFG.FL.STUN | CFG.FL.DOWN)) !== 0;
// 站在指揮台上（V0.47）：不會走開
const L_pod = (M, f) => M.look.pods.length > 0 && M.podHp(f.id) > 0;
P.heldNow = function (f) { return f.still > 0.35 || stunned(f); };

// ------------------------------------------------------------------ 自己拿大劍
// 下一刀要留幾點體力（V0.49.1；不是大劍、勇士歌利亞作用中 = 0）
P.heftNeed = function (m) { const w = this.arm.w; return w.heft && w.heft.stamina && !CH.lureOf(m.lx).champ ? w.heft.stamina * this.eq.stMax : 0; };
// 我現在舉劍，t 秒後揮下來打得到他的機會：他動不了就一定中；不然看他跑不跑得出去（後面有牆就跑不遠）
P.heftOdds = function (f, now, t) {
  const a = this.arm, R = a.R - 3, m = this.look.me, free = Math.max(0, t - Math.max(f.still, stunned(f) ? 0.45 : 0, this.cantCast(f, now) * 0.6) - 0.22), G = gapsOf(this.look.map);
  if (free <= 0 || L_pod(this, f)) return f.d <= R ? 1 : 0;
  // C：關在結界裡，跑不出那個圈（V0.49）
  const run = Math.max(f.sp, 40) * 1.25 * free, C = f.cage && f.cage.until > now + t ? f.cage : null; let far = 0, near = 1e9;
  for (const s of FAN) { let x = f.x, y = f.y; const n = Math.max(1, Math.ceil(run / 14)), ux = Math.cos(f.ang + s) * run / n, uy = Math.sin(f.ang + s) * run / n; for (let i = 0; i < n; i++) { const q = glide(this.look.map, G, x, y, ux, uy); x = q.x; y = q.y; } if (C) { const e = hyp(x - C.x, y - C.y), r = C.r - 6; if (e > r) { x = C.x + (x - C.x) * r / e; y = C.y + (y - C.y) * r / e; } } const d = hyp(x - m.x, y - m.y); if (d > far) far = d; if (d < near) near = d; }
  if (far <= R) return 0.95;                                              // 逼到牆角了，怎麼跑都在劍下
  const p = clamp((R - f.d) / Math.max(12, far - f.d), 0, 1);
  return clamp(p * 0.55 + (f.chase ? 0.3 : 0) + (f.arm.gun || f.away ? 0 : 0.12) + (f.wind ? 0.2 : 0), 0, 0.9) * (f.d - (f.chase ? f.v * t : 0) <= R ? 1 : 0);
};
// 對手也拿大劍（V0.49.1）：揮完要站一秒，他的劍還好著的話先出手的吃虧——等他先揮。他揮過了、動不了、有人幫忙的時候就不等
P.heftWait = function (f, now) {
  const a = this.arm; if (!a.w.heft || !f.arm.w || !f.arm.w.heft || this.plan.id === 'last' || CH.lureOf(this.look.me.lx).champ || CH.lureOf(f.t.lx).champ || f.still > 0.3) return false;
  return f.ready < 1.2 && f.t.act !== ACT.HEFT && f.t.act !== ACT.CLEAVE && !(this.tm.on && this.knownMates(now).some((o) => hyp(o.x - f.x, o.y - f.y) < 180));
};
// 打法資料的 hold：這一刀值得舉嗎。旁邊有別人也在劍下就一起算；身邊有隊友會幫我控人的時候挑一點
P.heftHold = function (f, now) {
  const a = this.arm; if (!a.w.heft) return false; if (this.heftWait(f, now)) return true; let p = 0; for (const g of this.near) if (g.los && this.hittable(g) && g.d < a.R + 30) p += this.heftOdds(g, now, a.wu + 0.05);
  const mates = this.tm.on && this.knownMates(now).some((o) => hyp(o.x - f.x, o.y - f.y) < 180);
  return p < (this.plan.id === 'last' ? 0.05 : mates ? 0.3 : 0.2);
};
// 舉劍中：揮下去的那一刻才鎖定方向，準心指在他那時候會在的地方；一次砍得到兩個人就指在中間
P.heftAim = function (now) {
  const a = this.arm, m = this.look.me; if (m.act !== ACT.HEFT) return false; const t = Math.max(0, this.swAt + a.wu - now); let b = null, bs = -1e9;
  for (const f of this.near) { if (!f.los && f.d > 40) continue; this.where(f, t, SPOT); const d = hyp(SPOT.x - m.x, SPOT.y - m.y), s = (f === this.T ? 0.4 : 0) + (d <= a.R ? 1 : 0) - d / 200 + (1 - f.hp / f.t.max) * 0.3; if (s > bs) { bs = s; b = f; } }
  if (!b) return true; this.where(b, t, SPOT); let an = Math.atan2(SPOT.y - m.y, SPOT.x - m.x); const d = hyp(SPOT.x - m.x, SPOT.y - m.y), half = a.arc * D2R / 2;
  for (const f of this.near) if (f !== b && f.los) { this.where(f, t, SPOT); if (hyp(SPOT.x - m.x, SPOT.y - m.y) > a.R) continue; const e = adiff(Math.atan2(SPOT.y - m.y, SPOT.x - m.x), an); if (Math.abs(e) > half - 0.15 && Math.abs(e) < half * 1.7) { an += e * 0.42; break; } }
  this.look2(an, Math.max(30, d), 7); return true;
};
// 他被逼到牆角、動不了、正在放招：劍留給這種人
P.trapped = function (f, now) { return this.heldNow(f) || L_pod(this, f) || !!f.wind || this.cantCast(f, now) > 0.35 || (f.d < this.arm.R && this.heftOdds(f, now, this.arm.wu + 0.05) > 0.9); };

// ------------------------------------------------------------------ 出擊：把隊友擲出去
// 從 (x, y) 丟到 (tx, ty) 中間有沒有牆（掩體飛得過）
P.tossClear = function (x, y, tx, ty) {
  const map = this.look.map, hard = map._tossHard || (map._tossHard = map.rects.filter((r) => r.type === 'wall' || r.type === 'door')), n = Math.ceil(hyp(tx - x, ty - y) / 6);
  for (let i = 1; i <= n; i++) { const px = x + (tx - x) * i / n, py = y + (ty - y) * i / n; for (const r of hard) { if (r.off) continue; const dx = px - Math.max(r.x, Math.min(r.x + r.w, px)), dy = py - Math.max(r.y, Math.min(r.y + r.h, py)); if (dx * dx + dy * dy < PR * PR) return false; } }
  return true;
};
// 丟到誰身上最划算：落點 60 px 內有幾個人、會不會丟進人堆
P.tossSpotFor = function (k, now, who, more) {      // who = 只看這個人；more(對手) = 這個人多幾分（V0.49）
  const m = this.look.me; let b = null, bv = 0;
  for (const f of this.foes.values()) {
    if ((who && f.id !== who) || !f.on || now - f.t.t > 0.8 || f.d < 62 || f.d > k.throwRange + 25 || !this.hittable(f)) continue; this.where(f, k.lift + f.d / k.speed + 0.35, SPOT); const x = SPOT.x, y = SPOT.y, d = hyp(x - m.x, y - m.y);
    if (d > k.throwRange + 20 || !this.tossClear(m.x, m.y, x, y)) continue; let n = 0, crowd = 0; for (const g of this.foes.values()) if (g.on && now - g.t.t < 2) { const e = hyp(g.x - x, g.y - y); if (e < k.radius - 8) n++; if (e < 130) crowd++; }
    const v = 0.35 + 0.25 * (n - 1) + (f.arm.gun ? 0.2 : 0) + (f.still > 0.3 || f.wind ? 0.15 : 0) + (f.hpe < 70 ? 0.2 : 0) + (f === this.T ? 0.1 : 0) + (more ? more(f) : 0) - Math.max(0, crowd - 2) * 0.35; if (v > bv) { bv = v; b = { f, x, y, v, d }; }
  }
  return b;
};
// 每次決定動作的時候看一下要不要發請求。先挑突擊和坦克；血少的、正忙著打人的不丟
P.tossTick = function (now) {
  const L = this.look, h = L.hud, m = L.me, k = h.gl && h.gl[3] ? this.has('sortie') : null; if (this.tm.play && this.tm.play.D.toss && !this.tm.play.ok) return false;      // V0.49：照戰術丟（playbook-combo.js）
  if (!k || !this.tm.on || this.busy || this.muted || h.gl[0] || now < (this.tossAt || 0) || m.act === ACT.HEFT) return false; this.tossAt = now + 0.2;
  let q = null, qv = 0; for (const o of this.knownMates(now)) { const d = hyp(o.x - m.x, o.y - m.y); if (!o.seen || !o.c || d > k.range + 2 || o.hpf < 0.5 || (o.k.fl & CFG.FL.DOWN) || (this.look.bags.has(o.id)) || L_pod(this, o)) continue; const r = this.kindOf(o.k).main, v = (r === 'raid' ? 1 : r === 'tank' ? 0.9 : r === 'control' ? 0.35 : 0.15) + o.hpf * 0.3; let close = 1e9; for (const f of this.near) close = Math.min(close, hyp(f.x - o.x, f.y - o.y)); if (close < 55) continue; if (v > qv) { qv = v; q = o; } }
  if (!q) return false; const s = this.tossSpotFor(k, now); if (!s || s.v + qv * 0.3 < 0.62) return false; if (this.playToss(now) || !this.tossSure(q, now)) return false;
  this.look2(Math.atan2(q.y - m.y, q.x - m.x), 40, 8); if (this.off > 0.5) { this.tossAt = now; return true; }
  if (!this.press(SLOT[k.slot])) { this.tossAt = now; return true; } this.tossAt = now + 3.4; this.say('toss', { who: q.id, x: s.x, y: s.y }, now, 3); this.stats.asks = (this.stats.asks || 0) + 1; return true;
};
// 現在按下去，請求會送給這個隊友嗎：送給 40 px 裡最近的人（差不多近的挑準心那一邊的）
P.tossSure = function (q, now) { const m = this.look.me, a = Math.atan2(q.y - m.y, q.x - m.x), d = hyp(q.x - m.x, q.y - m.y); for (const o of this.knownMates(now)) if (o.id !== q.id && !this.look.bags.has(o.id)) { const e = hyp(o.x - m.x, o.y - m.y); if (e < 46 && e + Math.abs(adiff(Math.atan2(o.y - m.y, o.x - m.x), a)) * 8 < d + 2) return false; } return true; };
// 要丟人了：跟大家一起上的話更好（砲彈、快遞），先喊那一套。回傳 true = 喊了
P.playToss = function (now) {
  const T = this.tm, f = this.T; if (!this.roleOn() || !T.job || T.play || !f || !f.on || !f.seen || now < T.hush || this.under(now) === 2 || this.muted || this.load().n) return false; const near = this.partners(this.knownMates(now), f, now); if (!near.length) return false; let b = null, D = null;
  for (const q of PLAYS) { if (!q.toss || !this.playFits(q, T.job) || (T.noPlay && T.noPlay.has(q.id)) || now < (T.skip[q.id] || 0)) continue; const r = q.plan(this, f, near, now); if (!r) continue; r.v -= this.worn(q, now); if (r.v >= 0.4 && (!b || r.v > b.v)) { b = r; D = q; } }
  return !!b && this.playAsk(D, b, f, now);
};
// 抓在手上：指著落點
P.tossAim = function (now) {
  const L = this.look, m = L.me; if (m.act !== ACT.HOIST) return false; const k = CH.skillOfKind(m.c, 'sortie'), p = this.tm.play, D = p && p.D.toss && p.role === 'a' ? p.D : null, s = k && ((D && (D.aim ? D.aim(this, p, k, now) : this.tossSpotFor(k, now, p.who))) || this.tossSpotFor(k, now)); if (s) this.tossTo = { f: s.f, t: now };
  if (s) this.look2(Math.atan2(s.y - m.y, s.x - m.x), Math.max(k.throwMin, Math.min(k.throwRange, s.d)), 9); return true;
};
// 隊友要把我擲出去：殘血、背著禮物、那邊敵人太多就不要；不答應會講原因。想 0.3 秒再決定（看得到他準心指哪裡）
P.tossReply = function (now) {
  const L = this.look, g = L.hud.gq; if (!g || !this.hand.cut) { this.tossBy = 0; return; } if (this.tossBy !== g[0]) { this.tossBy = g[0]; this.tossSee = now + 0.3; this.tossDone = false; } if (this.tossDone || now < this.tossSee) return; this.tossDone = true;
  const t = L.tracks.get(g[0]), re = { from: g[0], k: CODE.toss }, no = (why) => this.reply('no', re, now, { why: LINES.WHY_CODE[why] });
  { const p = this.tm.play; if (p && p.D.toss && p.st === 'go' && p.b === L.id && p.a === g[0] && this.hpf > 0.3) { this.hand.cut(); this.stats.rides = (this.stats.rides || 0) + 1; return; } }      // V0.49：講好的
  if (this.hpf < 0.4) return no('hp'); if (this.isLead()) return no('busy'); if (this.load().n) return no('gift'); if (this.plan.id === 'last' || this.T && this.T.on && this.T.d < 50) return no('busy');
  if (t) {
    let to = null, bs = 0.5; for (const f of this.foes.values()) if (f.on && now - f.t.t < 3) { const d = hyp(f.x - t.x, f.y - t.y), e = Math.abs(adiff(Math.atan2(f.y - t.y, f.x - t.x), t.aim)); if (d < 300 && d > 50 && e < bs) { bs = e; to = f; } }
    if (!to) for (const f of this.foes.values()) if (f.on && now - f.t.t < 3 && hyp(f.x - t.x, f.y - t.y) < 300 && (!to || f.d < to.d)) to = f;
    if (to) { let n = 0; for (const f of this.foes.values()) if (f.on && now - f.t.t < 3 && hyp(f.x - to.x, f.y - to.y) < 140) n++; if (n > 2 || (n > 1 && this.hpf < 0.6)) return no('many'); }
  }
  this.hand.cut(); this.stats.rides = (this.stats.rides || 0) + 1;
};

// ------------------------------------------------------------------ 隊友拿大劍
// 附近拿大劍的隊友裡，這個人在不在他劍下（或一兩步就到）、他的劍好了沒
P.pinner = function (f, now) {
  if (!this.tm.on) return null;
  for (const o of this.knownMates(now)) { const w = hefty(o.c); if (!w || !o.seen || o.id === this.look.me.id) continue; const champ = CH.lureOf(o.k.lx).champ, d = hyp(o.x - f.x, o.y - f.y); if (d > w.range + HR + (champ ? 70 : 28)) continue; const cd = champ ? 1 : w.cooldown; return { o, ready: Math.max(0, o.k.swT + cd - now), in: d < w.range }; }
  return null;
};
// 控制技能留給他劍下的人：接得上就多加一點
P.pinWorth = function (k, f, now) { if (about(k).cc < 0.45) return 0; const g = this.pinner(f, now); return g && g.ready < 0.5 ? (g.in ? 0.4 : 0.25) : 0; };
// 真的控到了：告訴他
P.pinTick = function (now) {
  const c = this.look.me.c; let k = null; for (const q of c.allSkills || []) if (q && about(q).cc >= 0.45 && now - (this.castAt[q.uid] === undefined ? -9 : this.castAt[q.uid]) < 1.6 + (about(q).shape === 'spot' ? 1.6 : 0)) k = q; if (!k) return;
  for (const f of this.near) if (f.seen && this.heldNow(f) && !f.t.npc && this.pinner(f, now)) { this.say('pinned', { who: f.id, x: f.x, y: f.y }, now, 3); return; }
};

// ------------------------------------------------------------------ 對手拿大劍
// 他已經舉起來了：揮下來之前我出不出得去（t = 我還要在這裡待幾秒）。true = 不要再出手，先出去
P.heftDodge = function (f, now, t) {
  const n = f.arm; if (!n.w || !n.w.heft || f.t.act !== ACT.HEFT && now > f.t.swT + n.wu) return false; const left = f.t.swT + n.wu - now; if (left < 0 || f.d > n.R + 6) return false;
  return left < t + (n.R + 4 - f.d) / Math.max(50, this.spd * 1.25) + 0.12;
};
// 舉盾會被他推 140 px：背後有牆就會撞上去，寧可走開
P.wallBehind = function (f) { const m = this.look.me, L = this.look.map, x = m.x - Math.cos(f.ang) * 146, y = m.y - Math.sin(f.ang) * 146; return x < PR || y < PR || x > L.PW - PR || y > L.PH - PR || !!L.raycast(m.x, m.y, x, y); };
