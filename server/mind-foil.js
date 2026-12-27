'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的大腦：識破對方的戰術、照模式該怎麼打、接上真人的動作（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 敵方的夢魘也會用戰術，但是他們說的話我們聽不到，只能看徵兆（foilTick）。看出來就喊，聽到的人一起反制（FOIL_HEAR、foilPick、foilPlan）：
 *   fishy   一個人單獨露面、他的隊友都不見了        可能是釣魚：不追出去
 *   core    正面只看得到坦克，突擊、滲透的人不見了   可能是挖心：後排靠到隊友旁邊
 *   lob     歌利亞抓起了隊友                         後排散開，不要站在一起被砸
 *   strung  我們被融合之線串住了                     全員分散，血最少的人先離開
 * 我們自己的戰術被看穿（第一步沒有騙到人）兩次，這一場就少用（mind-play.js 的 T.seen）。
 *
 * 照模式：
 *   safeLead   團隊擊倒賽領先、剩不到 SAFE 秒：守住地形，不追人；沒有敵人的時候待在補給旁邊
 *   losing     落後：挖心這種單點突破的優先
 * denAt      特種的人佈置好的地方（煙囪、陷阱集中在哪裡）
 * joinMan    真人隊友剛放了某一套戰術的其中一招，剩下的位置我做得到：不用問，直接接下一步
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const { PLAYS } = require('./playbook-plays.js');
const JOIN = PLAYS.filter((D) => D.combo).concat(PLAYS.filter((D) => !D.combo));      // 角色組合先看：巫女的結界，拿大劍的人接「死牢」、其他人接「關門」
const { Mind, hyp } = require('./mind.js');

const FL = CFG.FL, P = Mind.prototype;
const EVERY = 0.25, SAFE = 60;
const SOFT = { support: 1, chief: 1, carry: 1, control: 1 };

P.startFoil = function (T, fresh) { T.foilAt = 0; T.fishFrom = 0; T.coreFrom = 0; T.strung = 0; if (!T.seen || fresh) T.seen = {}; };
P.foiled = function (id) { const F = this.stats.foil || (this.stats.foil = {}); F[id] = (F[id] || 0) + 1; };

// ------------------------------------------------------------------ 看到什麼
P.foilTick = function (now, mates) {
  const T = this.tm, m = this.look.me, f = this.T; if (now < T.foilAt || !this.roleOn() || !T.rk.foil || !T.job || T.crewL.length < 2) return; T.foilAt = now + EVERY;
  if (this.look.mode.coop) return; const seen = this.near.filter((g) => g.seen && !g.t.npc), us = [m].concat(mates.filter((o) => o.seen));
  // 歌利亞抓起了隊友：他要丟過來了
  for (const g of seen) if (g.t.act === ACT.HOIST && g.d < 330) { if (this.callOut('lob', g.id, {}, now, 8, undefined, 1.8)) this.foiled('lob'); this.scatterBack(now, 1.4); break; }
  // 被融合之線串住
  let n = 0; for (const o of us) if (((o === m ? m.fl : o.k ? o.k.fl : 0) & FL.LINK) !== 0) n++; if (n >= 2) { if (this.callOut('strung', 0, { x: m.x, y: m.y }, now, 9, undefined, 3)) this.foiled('strung'); this.untangle(now); }
  // 只有一個人露面，看起來在等我們過去：他的隊友都不見了
  let bait = null; if (f && f.on && f.seen && !f.t.npc && f.d > 135 && f.d < 430 && seen.length === 1 && this.unseen(now) >= 2 && T.job.more < 1 && (f.hp / f.t.max < 0.85 || f.away || f.v < 25) && !this.engaged(now)) bait = f;
  if (!bait) T.fishFrom = 0; else if (!T.fishFrom) T.fishFrom = now; else if (now - T.fishFrom > 0.5 && this.callOut('fishy', bait.id, { sure: 0 }, now, 14, undefined, 4)) this.foiled('fishy');
  // 正面只有坦克：突擊、滲透的人還活著，但是不見了
  let core = null; if (seen.length && seen.every((g) => this.roleOf(g.t) === 'tank') && seen.some((g) => g.d < 200) && T.crewL.some((o) => o.alive && SOFT[o.main]) && this.prowlers(now)) core = seen[0];
  if (!core) T.coreFrom = 0; else if (!T.coreFrom) T.coreFrom = now; else if (now - T.coreFrom > 0.6 && this.callOut('core', core.id, { sure: 0 }, now, 16, undefined, 4)) this.foiled('core');
};
// 他們的突擊、滲透還活著，而且看不到
P.prowlers = function (now) {
  const L = this.look, T = this.tm, t0 = L.me.team, back = L.mode.respawn || CFG.RESPAWN_TIME; if (!(t0 >= 0)) return false;
  for (const id in L.roster) { const r = L.roster[id]; if (!r.c || r.npc || r.owner || !(r.team >= 0) || r.team === t0 || (T.fell[id] !== undefined && now - T.fell[id] < back + 1)) continue; const w = this.formOf(+id, r.c, 0, 0, 0).main; if (w !== 'raid' && w !== 'scout') continue; const g = this.foes.get(+id), q = T.intel[id]; if (!(g && now - g.t.t < 1.2) && !(q && q.sure && now - q.t < 1.5)) return true; }
  return false;
};
P.scatterBack = function (now, sec) { const T = this.tm, m = this.look.me; if (T.crewL[0] && SOFT[T.crewL[0].main]) T.apart = { until: now + sec, x: m.x, y: m.y, wide: true }; };
P.untangle = function (now) { const T = this.tm, m = this.look.me; T.apart = { until: now + 1.6, x: m.x, y: m.y, wide: true }; T.strung = now + 1.2; };

// ------------------------------------------------------------------ 聽到之後
const known = (M, id, m, now, life) => { M.tm.known[id + ':' + (m.who || 0)] = { t: now, n: 0, seen: 0 }; M.alertOf(id, m.who || 0, now, life); };
const FOIL_HEAR = {
  fishy(M, m, now, at, alive) { known(M, 'fishy', m, now, 4); return alive ? { yes: true, news: false } : null; },
  core(M, m, now, at, alive) { known(M, 'core', m, now, 4); if (alive) M.planAt = 0; return alive ? { yes: true, news: false } : null; },
  lob(M, m, now, at, alive) { known(M, 'lob', m, now, 1.8); if (!alive) return null; M.scatterBack(now, 1.2); return { yes: true, news: true }; },
  strung(M, m, now, at, alive) { known(M, 'strung', m, now, 3); if (!alive) return null; if (M.look.me.fl & FL.LINK) M.untangle(now); return { yes: true, news: true }; }
};

// ------------------------------------------------------------------ 怎麼反制
P.foilPick = function (f, now) { return this.warned('fishy', f.id, now) && f.d > 135 ? -0.3 : 0; };
P.foilPlan = function (f, pl, now) {
  const T = this.tm, J = T.job, m = this.look.me, me = T.crewL[0], c = this.cx; if (!J || !me || this.look.mode.coop || pl.id === 'last' || pl.id === 'cut' || pl.id === 'deny') return false; const R = f.arm.gun ? 90 : f.arm.R, kill = this.ch.kill;
  // 被線串住：我的血最少就先離開，不要讓大家一起痛
  if (now < T.strung && !kill && (m.fl & FL.LINK) && !T.crewL.some((o) => !o.me && o.alive && o.t > now - 1 && o.hpf < this.hpf) && f.d < 170) { pl.id = 'kite'; pl.band = [R + 40, R + 140]; pl.wB = 0.42; pl.wG *= 0.5; pl.sprint = 1; this.note1('r_strung'); return false; }
  if (kill || (c && c.still)) return false; const T1 = this.warned('fishy', f.id, now) && f.d > 110;
  if (T1 && (pl.id === 'press' || pl.id === 'poke' || pl.free)) { pl.id = 'poke'; pl.band = [Math.max(R + 50, 150), 260]; pl.wB = 0.35; pl.wG *= 0.6; pl.free = 0; this.job = null; this.path = null; this.note1('r_fishy'); return false; }
  // 後排靠攏
  if (T.alert.core && SOFT[me.main] && f.d > R + 20) { let on = false; for (const id in T.alert.core) if (now < T.alert.core[id].till) on = true; if (on) { let b = null, bd = 1e9; for (const o of this.knownMates(now)) { const d = hyp(o.x - m.x, o.y - m.y); if (d < bd) { bd = d; b = o; } } if (b && bd > 85 && bd < 320 && !this.badWay(b.x, b.y, f)) { pl.id = 'gather'; pl.band = null; pl.free = 0.7; pl.sprint = 1; this.goTo(b.x, b.y, now); this.note1('r_tight'); return true; } } }
  // 領先、快結束了：不追出去
  if (J.style.safe && pl.id !== 'retreat') { let e = 1e9; for (const o of this.knownMates(now)) e = Math.min(e, hyp(o.x - f.x, o.y - f.y)); if (f.d > 150 && e > 150) { pl.id = 'hold'; pl.band = [150, 300]; pl.wB = 0.3; pl.wG *= 0.5; pl.free = 0; this.job = null; this.path = null; this.note1('r_safe'); return false; } if (pl.id === 'press' && f.away && f.d > this.arm.R + 30) { pl.id = 'poke'; pl.wG *= 0.7; this.note1('r_safe'); } }
  return false;
};

// ------------------------------------------------------------------ 照模式
P.lead = function () { const L = this.look, t = L.me.team; return L.mode.teams && L.score && t >= 0 ? L.score[t] - L.score[1 - t] : 0; };
P.safeLead = function () { const L = this.look; return !!L.mode.clash && L.match[0] === 1 && L.match[1] >= 0 && L.match[1] < SAFE && this.lead() > 0; };
P.losing = function () { const L = this.look; return !!L.mode.clash && this.lead() < 0; };

// 特種的人佈置好的地方：煙囪和陷阱，兩樣以上集中在一起才算
P.denAt = function () {
  const L = this.look, m = L.me; let x = 0, y = 0, n = 0; const put = (o) => { if (hyp(o.x - m.x, o.y - m.y) < 420) { x += o.x; y += o.y; n++; } };
  for (const h of L.haz) if (h.k === 'stack' && this.ally(h.o)) put(h); for (const t of L.myTraps) { put(t); put(t); } if (n < 2) return null; x /= n; y /= n;
  let b = null, bd = 150; for (const t of L.myTraps) { const d = hyp(t.x - x, t.y - y); if (d < bd) { bd = d; b = t; } } return b ? { x: b.x, y: b.y } : { x, y };
};

// ------------------------------------------------------------------ 看到的事：破陣者衝出去了、真人放了戰術的第一招（mind-call.js 的 callLearn 叫）
P.foilLearn = function (e, now) {
  const T = this.tm, o = T.job && this.crewOf(e[1]); if (!o || o.me) return; const t = this.look.tracks.get(e[1]), k = CH.skillByUid(o.c, e[5]); if (!t || !k) return;
  if (e[2] === 2 && k.kind === 'furioso') T.fan[o.id] = 0; if (e[2] !== 1) return;
  if (o.is.breaker && (k.kind === 'dash' || k.kind === 'hurl')) T.broke = { t: now, x: t.x, y: t.y }; if (o.man) this.joinMan(o, k, now);
};
P.joinMan = function (o, k, now) {
  const T = this.tm, m = this.look.me; if ((T.play && (T.play.st === 'go' || T.play.st === 'count')) || this.helpless || this.muted || this.hpf < 0.25) return; let f = null, bd = 260; for (const g of this.near) if (g.seen && (!g.t.npc || g.t.c.boss)) { const d = hyp(g.x - o.x, g.y - o.y) - (T.led && T.led.who === g.id ? 60 : 0); if (d < bd) { bd = d; f = g; } } if (!f || f.d > 280) return;
  for (const D of JOIN) {
    if (!D.need || D.id === 'inside' || (D.combo && !D.join) || (T.noPlay && T.noPlay.has(D.id)) || (f.t.c.boss && !D.boss)) continue; let his = ''; for (const s in D.need) if (D.need[s].indexOf(k.kind) >= 0) his = s; if (!his) continue;
    const mine = ['a', 'b'].find((s) => s !== his), need = D.need[mine]; if (need && !need.every((q) => CH.skillOfKind(m.c, q) && Mind.usable(m.c, CH.skillOfKind(m.c, q), m.bits, m.lx, true) && this.upIn(q) < 1)) continue;
    if (!need && T.crewL.some((q) => !q.me && !q.man && q.alive && q.id < m.id && q.t > now - 1 && hyp(q.x - f.x, q.y - f.y) < 220)) continue;      // 不用特定招式的位置：編號小的先接
    if (D.join && !D.join(this, his, f, now)) continue; const p = this.newPlay(D, o.id, { who: f.id, [his]: o.id, [mine]: m.id, x: f.x, y: f.y, v: 0.6 }, now); if (D.can && typeof D.can(this, p, mine, f, now) === 'string') continue; T.play = p; p.man = true; p.sent = now; this.playGo(now, p, f); this.stats.joined = (this.stats.joined || 0) + 1; return;
  }
};

module.exports = { FOIL_HEAR };
