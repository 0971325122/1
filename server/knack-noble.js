'use strict';
/*
 * PIXEL ARENA - 專屬千術：吸血鬼（卡奧爾美酒、貴族姿態、血液感知）、溫迪戈（威懾、軍官的巡視）（V0.57；共同的規則在 server/knack.js）
 *
 * 美酒：對方要自己答應才喝。喝了之後 60 秒：他出手比較容易露餡（loose）、指認的時間變短（slow）、自己的畫面會晃（瀏覽器）。
 *   兩邊都在演的時候（請魅魔喝、或自己就是在演的人）沒有效果；皮行者就算變成吸血鬼也不敢喝。
 * 貴族姿態：只影響警衛、客人的態度和「指認要不要證據」；門照真正的等級（s.lv 沒有動）。
 * 血液感知：看對方真正的牌或骰子（truth），再照準確度可能聽錯。巫妖、杜拉罕沒有心跳。
 * 威懾：同桌的人身上多一個 loom；夢魘比較會棄牌、下注減半、不敢指認他。真人只有畫面變化，還是可以照樣做任何事。
 * 巡視：警衛 20 秒內不攔他（s.grace），監視器的疑心減半；要一個人把手攤開。附近有偽裝的皮行者會先查到他。
 */
const K = require('../shared/knack.js');
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const { RULES: R, HEARTLESS, ARMORED, FEARLESS } = K;
const NO = X.LACK, ACTOR = { succubus: 1, vampire: 1 };

exports.install = function (Knacks) {
  const P = Knacks.prototype;
  P.can_wine = function (p, a) { const l = this.mates(p); if (!l.length) return NO.foe; if (a === undefined) return 0; const q = this.mate(p, a); return !q ? NO.foe : this.has(q, 'wine') || this.sl.st(q).ask ? NO.on : 0; };
  P.do_wine = function (p, a) { const q = this.mate(p, a); this.ask(q, 2, p, R.wine.wait); return {}; };
  P.wineBack = function (q, p, yes) { const act = yes && ACTOR[q.chr.id] && !q.wr; this.gh(q, 20, p.id, q.id, !yes ? 0 : act ? 2 : 1); this.gc(p, yes ? 44 : 45, q.id, K.byId.wine.i); if (yes && !act) this.put(q, 'wine', R.wine.last, p); if (yes) this.slip(p, 'wine', this.rnd() < 0.12, 6); };

  P.can_airs = function () { return 0; };
  P.do_airs = function (p) { this.sl.st(p).sent = ''; return { on: R.airs.last }; };
  // 真正的高階會員看得出卡片的顏色不對
  P.tick_airs = function (p, o, now) { if (now < (o.look || 0)) return; o.look = now + 12; if (!this.sl.crowd(p).some((q) => q.cz.lv >= 7) || this.rnd() > 0.35) return; const r = this.slip(p, 'airs', false, 1e9); r.tellAt = now; this.sl.tells.splice(this.sl.tells.indexOf(r), 1); for (const q of this.sl.crowd(p)) if (q.cz.lv >= 7) { r.by.add(q.id); this.sl.tell(q, p, 31, 1); } };

  // 他現在有沒有把握：1 有、0 心虛、null 看不出來（這一局沒他的事）
  P.truth = function (t, q) {
    const s = t.seatOf(q), k = t.g.kind; if (!s) return null; if (k === 'holdem') { if (!s.in || s.fold || !s.cards || !t.busy) return null; const foe = t.play.filter((x) => x !== s && !x.fold).length; return this.pit.patrons.chance(s.cards, t.board, Math.max(1, foe)) > 1.2 / (foe + 1) ? 1 : 0; }
    if (k === 'bluff') { if (!s.in || s.out || !t.busy || !t.bid) return null; const [n, f] = t.bid, own = G.countFace(s.dice, f), rest = t.total() - s.n; return t.by === s ? (own + rest / 3 >= n ? 1 : 0) : own >= 2 ? 1 : 0; } if (k === 'thirteen') { if (!s.in || !s.set || !t.busy) return null; return G.catOf(G.five(s.set[2])) >= 5 && G.catOf(G.five(s.set[1])) >= 2 ? 1 : 0; } return null;
  };
  P.can_pulse = function (p, a) { const t = this.sl.tableOf(p); if (!t || ['holdem', 'bluff', 'thirteen'].indexOf(t.g.kind) < 0) return NO.seat; if (!this.mates(p).length) return NO.foe; if (a === undefined) return t.busy ? 0 : NO.hand; const q = this.mate(p, a); return !q ? NO.foe : this.truth(t, q) === null ? NO.hand : 0; };
  P.do_pulse = function (p, a) { const t = this.sl.tableOf(p), q = this.mate(p, a), v = this.truth(t, q), id = q.chr.id; if (HEARTLESS[id]) { this.gc(p, 40, q.id, 0); return {}; } const ok = this.rnd() < (ARMORED[id] ? R.pulse.armor : R.pulse.right); this.gc(p, 40, q.id, (ok ? v : 1 - v) ? 2 : 1); this.sl.eye(p, q.id); return {}; };

  P.can_loom = function (p) { return !this.sl.tableOf(p) ? NO.seat : this.mates(p).length ? 0 : NO.foe; };
  P.do_loom = function (p) { for (const q of this.mates(p)) { if (FEARLESS[q.chr.id]) continue; this.put(q, 'loom', R.loom.last, p); if (!q.gst) this.gc(q, 59, p.id, R.loom.last); } this.gh(p, 21, p.id); return { on: R.loom.last }; };
  P.end_loom = function (p) { for (const q of this.room.players.values()) { const f = q.cz && q.cz.ch && q.cz.ch.fx; if (f && f.loom && f.loom.by === p) { delete f.loom; q.cz.ch.sent = ''; } } };

  P.can_patrol = function (p, a) { return a !== undefined && a !== 0 && !this.near(p, a, R.patrol.near) && !this.mate(p, a) ? NO.foe : 0; };
  P.do_patrol = function (p, a) {
    const s = p.cz; s.grace = Math.max(s.grace, this.now + R.patrol.last); this.gh(p, 33, p.id); for (const g of this.casino.law.guards) if (g.tgt === p.id && g.mode !== 'down') this.casino.law.stand(g, 1);
    let q = null; for (const z of this.room.players.values()) if (z !== p && z.wr && z.alive && z.cz && this.sl.sees(z, p, 160)) q = z;                  // 先檢查皮行者
    if (q) { this.gc(p, 42, q.id); this.slip(q, 'guise', true, 0.4, true); return { on: R.patrol.last }; }
    q = a ? this.near(p, a, R.patrol.near) || this.mate(p, a) : null; if (q) { const c = this.sl.st(q); this.gc(p, 41, q.id, (c.sleeve ? 1 : 0) + (c.die || c.bag.some((x) => x.k === X.toolAt.dice) ? 2 : 0)); if (!q.gst) this.gc(q, 56, p.id); if (p.gst && (c.sleeve || c.die)) this.sl.mind.clue(p.gst, q, c.sleeve ? 'card' : 'dice', 30, 'palms'); } return { on: R.patrol.last };
  };
  P.tick_patrol = function (p) { p.cz.grace = Math.max(p.cz.grace, this.now + 0.5); };
};
