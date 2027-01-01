'use strict';
/*
 * PIXEL ARENA V0.69 - 夢魘的大腦：奪旗（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 知道的只有每個人的畫面上方和小地圖都看得到的：兩面旗在哪裡、誰扛著、還有幾秒回去（look.flags，就是快照的 flg）；隊友的位置照看得到、他自己說過的。
 *
 *   flagJobs   分工：三個人以上留一個守旗台、六個人以上留兩個（跑得慢、適合守點的優先；真人不派），其他的去搶旗。大家看到的名單一樣，所以分得一樣
 *   flagGoal   現在該去哪（不看眼前有沒有敵人）。先後：我扛著旗 → 我們的旗掉在地上 → 我們的旗被拿走 → 隊友扛著旗 → 守家／去搶
 *   flagErrand 看得到對手的時候：旗比較重要就照走，不然照平常打
 *   flagTalk   四句呼叫；聽到之後在 flagHear（mind-talk.js 的 HEAR 叫它）
 *   扛旗的人血少、前面有敵人：往隊友那邊走，不硬闖
 * mind-mode.js 的 objective／errand／goalBoost／spills／load 在這個模式轉到這裡。
 */
const Roles = require('../shared/roles.js');
const { Mind, hyp, clamp } = require('./mind.js');

const P = Mind.prototype;
const SPILL = { impale: 1, sever: 1, wrath: 1, assault: 1, lash: 1, pikes: 1, blink: 1, flue: 1, opening: 1, escalate: 1, orbit: 1 };      // 會飛起來、瞬移的招：旗子會掉
const POST = { special: 3, chief: 2.5, control: 2, tank: 1.8, carry: 1.4, support: 1, raid: -1, scout: -1.5 };                 // 誰適合守家
// 調出來的數字（改了用 node tools/bots-ctf.js 重量）：grab 離對方的旗多近就先拿再說、cut 離扛旗的人多遠以內一定追、shy 血剩幾成不硬闖、leash 守家的人離旗台多遠就回頭、
// duel 去搶旗的路上遇到多近的人就停下來打、hunt 追旗的路上被人貼多近才還手、
// meet 扛旗的隊友離家多近，守家的人就出去接他
const KNOB = { grab: 170, shy: 0.38, leash: 190, guard: 1, duel: 70, hunt: 62, meet: 520 };

// 兩面旗：own 我們的、foe 他們的。回傳 null = 不是這個模式、或還沒開打
P.ctf = function () {
  const L = this.look, F = L.flags, m = L.me; if (!F || !L.mode.ctf || L.match[0] !== 1 || !(m.team >= 0)) return null;
  const q = (r) => ({ st: r[0], x: r[1], y: r[2], by: r[3], left: r[4], hx: r[5], hy: r[6] }), own = q(F[m.team]), foe = q(F[1 - m.team]);
  return { own, foe, mine: foe.st === 1 && foe.by === m.id, home: { x: own.hx, y: own.hy }, away: { x: foe.hx, y: foe.hy } };
};
P.flagJobs = function (now) {
  const L = this.look, m = L.me, T = this.tm, J = this.fj; if (J && now < J.at) return J; const men = T.on ? this.crewNow(now).men : [], list = []; let n = 0;
  for (const id in L.roster) { const r = L.roster[id]; if (r.npc || r.owner || !r.c || r.team !== m.team) continue; n++; if (r.id !== m.id && men.indexOf(r.id) >= 0) continue; list.push({ id: r.id, v: r.c.strings ? -9 : (POST[Roles.of(r.c, 0, 0).main] || 0) - r.c.stats.speed * 0.8 }); }
  list.sort((a, b) => b.v - a.v || a.id - b.id); const k = KNOB.guard ? (n >= 6 ? 2 : n >= 3 ? 1 : 0) : 0; return (this.fj = { at: now + 1, guard: list.slice(0, k).map((o) => o.id), n });
};
// 我是隊上離那裡第幾近的（0 = 最近）；扛著旗的人不算
P.flagRank = function (x, y, now, skip) { const m = this.look.me, d = hyp(x - m.x, y - m.y); let n = 0; for (const o of this.knownMates(now)) if (o.id !== skip && o.hpf > 0 && (hyp(o.x - x, o.y - y) < d - 4 || (Math.abs(hyp(o.x - x, o.y - y) - d) <= 4 && o.id < m.id))) n++; return n; };
P.flagGoal = function (now) {
  const C = this.ctf(); if (!C) return null; const L = this.look, m = L.me, { own, foe, home, away } = C, D = (q) => hyp(q.x - m.x, q.y - m.y), guard = this.flagJobs(now).guard.indexOf(m.id) >= 0;
  if (C.mine) {
    if (own.st === 2 && D(own) < 230) return { x: own.x, y: own.y, id: 'ftouch' };
    const near = []; for (const f of this.foes.values()) if (f.on && f.seen && !f.t.npc && f.d < 240) near.push(f); const dh = D(home);
    // 血少、前面有敵人：往血多的隊友那邊走
    if (this.hpf < KNOB.shy && near.length && dh > 90 && near.some((f) => hyp(f.x - home.x, f.y - home.y) < dh + 30)) { let b = null, bs = 1e9; for (const o of this.knownMates(now)) { const d = D(o); if (o.hpf < 0.4 || d > 460 || d < 24) continue; let s = d; for (const f of near) if (hyp(f.x - o.x, f.y - o.y) < 70 && o.hpf < 0.7) s += 120; if (s < bs) { bs = s; b = o; } } if (b) return { x: b.x, y: b.y, id: 'fmate' }; }
    if (own.st !== 0 && dh < 70) { const a = Math.atan2(home.y - away.y, home.x - away.x) + ((now * 0.4 + m.id) % 2 < 1 ? 0.7 : -0.7), x = home.x + Math.cos(a) * 34, y = home.y + Math.sin(a) * 34; return Object.assign(L.map.circleBlocked(x, y, 8) ? { x: home.x, y: home.y } : { x, y }, { id: 'fwait' }); }      // 自己的旗還沒回來：在旗台後面等（會回血）
    return { x: home.x, y: home.y, id: 'frun' };
  }
  if (own.st === 2 && this.flagRank(own.x, own.y, now, foe.by) < 2) return { x: own.x, y: own.y, id: 'ftouch' };
  const reach = foe.st !== 1 && D(foe) < KNOB.grab && !(guard && foe.st === 0);
  if (own.st === 1 && !reach && !(foe.st === 1 && this.flagRank(foe.x, foe.y, now, foe.by) === 0 && D(foe) < 200)) {      // 追扛旗的人：往他和他家之間去
    const k = D(away) < hyp(own.x - away.x, own.y - away.y) ? 0.4 : 0.1; return { x: own.x + (away.x - own.x) * k, y: own.y + (away.y - own.y) * k, id: 'fhunt' };
  }
  // 隊友扛著旗回來、家裡附近沒有敵人：守家的人也出去接他（走到半路就好）
  const clear = guard && KNOB.meet && foe.st === 1 && hyp(foe.x - home.x, foe.y - home.y) < KNOB.meet && !this.near.some((f) => hyp(f.x - home.x, f.y - home.y) < 200);
  if (foe.st === 1 && (!guard || clear)) { const a = Math.atan2(home.y - foe.y, home.x - foe.x) + ((m.id & 1) ? 0.8 : -0.8), x = foe.x + Math.cos(a) * 36, y = foe.y + Math.sin(a) * 36; return Object.assign(L.map.circleBlocked(x, y, 7) ? { x: foe.x, y: foe.y } : { x, y }, { id: 'fescort' }); }
  if (guard) { const a = Math.atan2(away.y - home.y, away.x - home.x) + [0, 0.9, -0.9][(Math.floor(now / 3.5) + m.id) % 3], x = home.x + Math.cos(a) * 42, y = home.y + Math.sin(a) * 42; return Object.assign(L.map.circleBlocked(x, y, 7) ? { x: home.x, y: home.y } : { x, y }, { id: 'fguard', run: D(home) > 130 }); }
  if (this.hpf < 0.4 && D(home) < D(foe) * 0.75) return { x: home.x, y: home.y, id: 'fheal', run: D(home) > 60 };
  return { x: foe.x, y: foe.y, id: 'ftake' };
};
P.flagErrand = function (f, pl, now) {
  const C = this.ctf(), g = C && this.flagGoal(now); if (!g || pl.id === 'last') return false; const m = this.look.me, d = hyp(g.x - m.x, g.y - m.y), kill = f.hpe < 25 && f.d < 80;
  const go = (free, wr) => { pl.id = g.id; pl.band = null; pl.free = free; pl.wG *= 0.5; pl.wR *= wr || 1; pl.sprint = 1; pl.cover = 0; this.goTo(g.x, g.y, now); return true; };
  if (C.mine) { if (kill && g.id !== 'fmate') return false; if (g.id === 'fwait') return f.d < 120 ? false : go(0.6); return go(1, 1.15); }
  if (C.own.by === f.id && C.own.st === 1) { pl.wG *= 1.5; pl.wR *= 0.75; pl.sprint = 1; if (pl.id === 'retreat' || pl.id === 'kite' || pl.id === 'poke' || pl.id === 'feint' || pl.id === 'wait') { pl.id = 'press'; pl.band = this.arm.gun ? [Math.max(24, this.arm.R * 0.4), this.arm.R * 0.85] : [this.arm.R * 0.35, this.arm.R - 5]; } return false; }      // 就是他扛著我們的旗
  if (kill) return false;
  if (g.id === 'ftouch') return d < f.d + 150 ? go(1, 0.9) : false;
  if (g.id === 'fhunt') return f.d < KNOB.hunt && f.chase ? false : go(1, 0.9);
  if (g.id === 'ftake') {
    if (d < KNOB.grab && !(this.hpf < 0.4 && f.d < 90)) return go(1, 0.8);
    if (pl.id === 'retreat') { if (hyp(C.home.x - m.x, C.home.y - m.y) < 420 && !this.badWay(C.home.x, C.home.y, f)) { g.x = C.home.x; g.y = C.home.y; g.id = 'fheal'; return go(0.8, 1.1); } return false; }
    return f.d > KNOB.duel || (this.adv < 0.75 && f.d > 75) ? go(0.95) : false;
  }
  if (g.id === 'fescort') return hyp(f.x - C.foe.x, f.y - C.foe.y) < 130 ? false : d > 90 ? go(0.9) : false;
  if (g.id === 'fguard') return hyp(C.home.x - m.x, C.home.y - m.y) > KNOB.leash && hyp(C.home.x - f.x, C.home.y - f.y) > KNOB.leash - 20 ? go(0.9) : false;
  return f.d < 95 ? false : go(0.9);
};
P.flagBoost = function (f) {
  const C = this.ctf(); if (!C) return 0; if (C.own.st === 1 && C.own.by === f.id) return 1.8; if (C.mine) return 0; let s = 0;
  if (C.foe.st === 1 && hyp(f.x - C.foe.x, f.y - C.foe.y) < 120) s += 0.6; if (this.flagJobs(this.look.now).guard.indexOf(this.look.me.id) >= 0 && hyp(f.x - C.home.x, f.y - C.home.y) < 170) s += 0.5; return s;
};
P.flagSpills = function (kind) { const C = this.ctf(); return !!(C && C.mine && SPILL[kind]); };
// 這時候手上的事比「去幫忙」重要
P.flagBusy = function (now) { const C = this.ctf(); return !!C && (C.mine || C.own.st === 1 || (C.own.st === 2 && this.flagRank(C.own.x, C.own.y, now, C.foe.by) < 2)); };

// ------------------------------------------------------------------ 說與聽
P.flagTalk = function (now) {
  const C = this.ctf(); if (!C) { this.fsay = null; return; } const m = this.look.me, was = this.fsay, { own, foe } = C; this.fsay = { o: own.st, f: foe.st, mine: C.mine, at: was && was.o === own.st && was.f === foe.st ? was.at : now }; if (!was) return;
  const first = (x, y) => this.flagRank(x, y, now, 0) === 0;
  if (own.st === 1 && was.o !== 1 && first(own.x, own.y)) this.say('flagged', { who: own.by, x: own.x, y: own.y }, now, 4);
  if (C.mine && !was.mine) this.say('gotflag', { who: m.id, x: m.x, y: m.y }, now, 4);
  if ((own.st === 2 && was.o === 1 && first(own.x, own.y)) || (foe.st === 2 && was.f === 1 && first(foe.x, foe.y))) { const q = own.st === 2 && was.o === 1 ? own : foe; this.say('flagdown', { who: 0, x: q.x, y: q.y }, now, 3); }
  if (C.mine && now - this.fsay.at > 1.2 && (this.hpf < 0.7 || this.near.some((f) => f.d < 260))) this.say('shield', { who: m.id, x: m.x, y: m.y }, now, 7);
};
P.flagHear = function (id, m, now, alive) {
  const me = this.look.me; if (id === 'gotflag') return { news: true }; if (id !== 'shield') { this.planAt = 0; return { news: true }; }
  const C = alive && this.ctf(); if (!C) return null; if (C.mine || this.flagJobs(now).guard.indexOf(me.id) >= 0 || C.own.st === 1) return { news: false }; this.planAt = 0;
  if (this.flagRank(m.x, m.y, now, m.from) === 0) { if (this.hpf < 0.3) return { no: 'hp', news: true }; this.reply('ok', m, now, { eta: clamp(hyp(m.x - me.x, m.y - me.y) / 95, 0, 9) }); } return { yes: true, news: true };
};
module.exports = { KNOB };
