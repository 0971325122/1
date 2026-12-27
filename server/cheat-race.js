'use strict';
/*
 * PIXEL ARENA - 賽馬的四招（V0.57；共同的流程在 server/cheat.js，數字在 shared/cheat.js）
 *
 * 都在賽馬場裡用，關盤前才行。賠率 = 賽馬原本的算法 × 大家以為的強度（lean），真正的強度是另一份（drive），所以騙得到賠率、騙不了結果：
 *   內幕下注  知道一匹馬今天真正的狀態。可以找馬伕買、幫他刷馬，或趁他走開的時候偷看（這一招）。馬伕每隔一陣子會走開一下（groomAway）
 *   假情報    this.word = { by, k 哪一匹, up 0 受傷 1 狀態極好, n 第幾場, next 下一次可能被拆穿的時間 }；被拆穿之後 p.cz.ch.liar = 今晚說的話沒人信
 *   誤導賠率  this.push = { by, k, n }：那匹馬的賠率被壓低，別匹變高；撤注要付一成手續費
 *   假馬主    this.owned = { by, k, full, n, face 在馬伕面前站了幾秒 }：真正的強度變了，賠率不會變
 * 專屬千術的「夢魘馬」也改 drive（knack-dullahan.js）。
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const { RULES: R, LACK } = X;
const GROOM = C.npcs.find((n) => n.name === '馬伕');

exports.install = function (Sleight) {
  const P = Sleight.prototype;
  P.atTrack = function (p) { const A = C.areaAt(p.x, p.y); return !!A && A.id === 'track'; };
  P.betting = function () { const T = this.pit.race; return T.phase === 'open' && this.now < T.startAt - G.RACE.shut; };
  P.raceLack = function (p) { return !this.atTrack(p) ? LACK.seat : this.betting() ? 0 : LACK.shut; };
  const horse = (a) => a === undefined || (Number.isInteger(a) && a >= 0 && a < G.RACE.n);
  // 馬伕：每 away[0] 秒走開 away[1] 秒；這一場收不收錢，開盤的時候就決定了（第一場一定收）
  P.groomAway = function () { const A = R.groom.away; return (this.now % A[0]) > A[0] - A[1]; };
  P.groomShy = function () { const T = this.pit.race; if (!this.shy || this.shy.n !== T.n) this.shy = { n: T.n, no: T.n > 1 && this.rnd() < R.groom.refuse }; return this.shy.no; };
  P.nearStable = function (p) { return p.x < (C.floors[0].at[0] + 17) * C.T && this.atTrack(p); };

  P.can_inside = function (p, t, a) { const no = this.raceLack(p); if (no) return no; if (!horse(a) || !this.nearStable(p)) return LACK.groom; return this.groomAway() ? 0 : LACK.away; };
  P.do_inside = function (p, t, a) { this.casino.tipOn(p, a); this.gc(p, 24, a, this.pit.race.form[a] + 2); return {}; };
  // 找馬伕買消息、幫他刷馬：也算內幕，動作小很多
  P.tipped = function (p) { const c = this.st(p), q = X.byId.inside, w = this.watchers(p).length, x = this.rnd() < X.seen(0, w, this.lv(p, q.id), q.size); c.at = this.now; c.susp += X.gain({ grade: 1, t: 0, watch: w, camera: false, run: 0, again: false, seen: x, mult: this.knack.soft(p) }); this.leave(p, { k: q.i, cat: 'race', grade: 2, tell: q.tell, as: q.as, size: 0, t: this.pit.race, seen: x }); };

  P.can_rumor = function (p, t, a, b) { const no = this.raceLack(p); if (no) return no; const c = this.st(p); if (c.liar) return LACK.liar; if (this.word) return LACK.on; return horse(a) && (b === undefined || b === 0 || b === 1) ? 0 : LACK.foe; };
  P.do_rumor = function (p, t, a, b) { const T = this.pit.race, ok = this.rnd() < R.rumor.trust; if (!ok) { this.gc(p, 25, 2, a); return {}; } this.pit.casino.nook.lie(); this.word = { by: p, k: a, up: b ? 1 : 0, n: T.n, next: this.now + R.rumor.every }; this.requote(); this.gc(p, 25, 0, a); return {}; };
  P.can_oddsplay = function (p, t, a) { const no = this.raceLack(p); if (no) return no; if (this.push) return LACK.on; const T = this.pit.race, b = T.bets.get(p), least = Math.max(T.min, Math.min(p.cz.chips + (b ? b.total : 0), G.cap(p.cz.lv)) * R.odds.least); if (!horse(a)) return LACK.bet; if (a === undefined) return b && [...b.m].some(([i, n]) => i < 6 && n >= least) ? 0 : LACK.bet; return b && (b.m.get(a) || 0) >= least ? 0 : LACK.bet; };
  P.do_oddsplay = function (p, t, a) { const c = this.st(p); c.pushes = (c.pushes || 0) + 1; this.push = { by: p, k: a, n: this.pit.race.n }; this.requote(); return { odd: 1 + (c.pushes - 1) * 0.35, heat: c.pushes > 1 ? 1.8 : 1 }; };
  P.can_owner = function (p, t, a, b) { const no = this.raceLack(p); if (no) return no; if (this.owned) return LACK.on; if (!p.cz.dg) return LACK.dress; if (!this.has(p, 'papers')) return LACK.papers; return horse(a) && (b === undefined || b === 0 || b === 1) ? 0 : LACK.foe; };
  P.do_owner = function (p, t, a, b) { this.wear(p, 'papers'); this.owned = { by: p, k: a, full: b ? 1 : 0, n: this.pit.race.n, face: 0 }; return {}; };
  P.disown = function () { this.owned = null; };

  // 大家以為的強度變了：重算賠率（已經押好的照當時的賠率）
  P.requote = function () { const T = this.pit.race, w = this.word, u = this.push, lean = T.hs.map((_, i) => (T.boost ? T.boost[i] : 1) * (w && w.k === i ? (w.up ? R.rumor.fit : R.rumor.hurt) : 1) * (u && u.k === i ? R.odds.press : 1)); T.odds = G.raceOdds(T.hs, lean); T.ver++; };
  // 真正的強度要乘多少（賽馬抽名次的時候問）
  P.drive = function (k) { const o = this.owned; return (o && o.k === k ? (o.full ? R.owner.full : R.owner.slow) : 1) * this.knack.steed(k); };
  // 撤注：正在壓賠率的人要付手續費。回傳要扣多少
  P.unbet = function (p, n) { const u = this.push; if (!u || u.by !== p) return 0; this.push = null; this.requote(); const fee = Math.ceil(n * R.odds.fee); this.gc(p, 28, fee); return fee; };
  // 新的一場開盤
  P.newRace = function () { this.word = null; this.push = null; this.owned = null; };
  P.race = function (now) {
    const T = this.pit.race, w = this.word, o = this.owned; if (w && w.n !== T.n) this.word = null; if (o && o.n !== T.n) this.owned = null; if (this.push && this.push.n !== T.n) this.push = null;
    if (this.word && T.phase === 'open' && now >= w.next) { w.next = now + R.rumor.every; if (this.rnd() < R.rumor.bust) { this.word = null; this.requote(); this.st(w.by).liar = true; this.gc(w.by, 25, 1, w.k); this.gh(C.TRACK.x, C.TRACK.y + 200, 7, w.k); this.leave(w.by, { k: X.byId.rumor.i, cat: 'race', grade: 1, tell: 19, as: 59, size: 1, t: T, seen: true }); } }
    // 假馬主在馬伕面前站太久
    if (this.owned) { const p = o.by; if (this.pit.gone(p)) { this.owned = null; return; } if (!this.groomAway() && gap(p, GROOM) < 90) o.face += 0.2; if (o.face >= R.groom.stare && !o.known) { o.known = true; this.leave(p, { k: X.byId.owner.i, cat: 'race', grade: 3, tell: 21, as: 59, size: 2, t: T, seen: true, loud: true }); const c = this.st(p); c.susp += 25; } }
  };
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
};
