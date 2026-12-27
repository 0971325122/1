'use strict';
/*
 * PIXEL ARENA - 專屬千術：杜拉罕（假頭、夢魘馬）、皮行者（借來的身分）、魅影（歌劇魅影、優雅紳士）（V0.57；共同的規則在 server/knack.js）
 *
 * 假頭：擺一種表情（夢魘看錯他的牌、別人的畫面看到那個表情），或把頭留在座位上（桌子.seats[i].head），身體離開 20 秒；要打的時候照不在的人處理（停牌、過牌）。
 *   20 秒內坐回來就沒事；沒回來、或被人撞到、被打到，頭就掉下來滾到桌子中間。
 * 夢魘馬：this.horse = { by, k 頂替哪一匹, full, n 第幾場, in 帶進去了沒, until }。在馬廄的門邊待滿 15 秒；馬伕在的時候可能撞見。實力變了、賠率不變（steed）。
 *   眼睛裡的藍火（glows）六匹馬本來就有亮有暗，換進去的那一匹比較亮：看得出來，但封包裡沒有寫是誰的馬。
 * 借來的身分：沿用皮行者本來的偽裝（server/skinwalker.js 的 p.wr：別人收到的是化名），再加上會員卡和門禁（p.cz.as）。籌碼、信用、保管箱都還是自己的。
 *   期間做的壞事先算在本人頭上（cover）：抓到的人照樣拿到賭注，警衛去找本人搜身。被揭穿之後才轉回來。
 * 歌劇魅影：sl.dark 之前全場都看不到動作。他自己可以做一招一般千術完全不留痕跡，或換到附近的空位（hop）。
 * 優雅紳士：換走對方一張牌、一顆骰子，或摸走最多 5% 的籌碼；對方 60 秒內對他有好感。對同一個人做第二次，多半會被懷疑。
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const K = require('../shared/knack.js');
const CHARS = require('../shared/characters.js');
const { RULES: R } = K, NO = X.LACK, gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const DOOR = (() => { const d = C.doors.find((q) => q.id === 'stable'), b = d.leafBox; return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; })();

exports.install = function (Knacks) {
  const P = Knacks.prototype;
  // ================================================================== 杜拉罕：假頭
  P.can_mask = function (p, a) { const t = this.sl.tableOf(p); if (!t) return NO.seat; return a === undefined || (a >= 0 && a <= 3) ? 0 : NO.seat; };
  P.do_mask = function (p, a) {
    const t = this.sl.tableOf(p), s = t.seatOf(p); t.ver++; if (a !== 3) return { on: R.mask.last, data: { face: a || 0, t, hp: p.hp } };
    s.head = true; p.cz.seat = null; p.cz.gtOff = true; const q = t.d.seats[s.i]; this.sl.gh(q.x, q.y, 22, p.id, R.mask.body); return { on: R.mask.body, data: { face: 0, t, s, head: true, hp: p.hp } };
  };
  P.end_mask = function (p, o, why) {
    o.t.ver++; if (!o.head) return; const s = o.s, t = o.t; if (!s.head) return; s.head = false; if (p.cz.seat && p.cz.seat.t === t) return;      // 坐回來了
    if (t.live(s)) s.away = true; else if (t.seats[s.i] === s) t.seats[s.i] = null; t.onLeave(s); if (why !== 'gone') this.roll(p, t);
  };
  // 桌上戴著假頭的人擺什麼表情（大家都看得到）
  P.faces = function (t) { let l = null; for (const s of t.sitting()) { const k = s.p.cz && s.p.cz.ch && s.p.cz.ch.kn, o = k && k.on && k.on.mask; if (o && o.t === t && o.face) (l = l || []).push([s.i, o.face]); } return l; };
  P.roll = function (p, t) { const at = t ? t.d : p; this.sl.gh(at.x, at.y, 23, p.id, t ? t.d.i : -1); this.slip(p, 'mask', true, 0.3, true); this.sl.st(p).susp += 20; };
  P.tick_mask = function (p, o) {
    if (o.head) { if (p.cz.seat && p.cz.seat.t === o.t) this.stop(p, 'mask', 'back'); return; } if (p.hp < o.hp - 0.5) { this.stop(p, 'mask', 'hit'); this.roll(p, this.sl.tableOf(p)); return; } o.hp = p.hp;
    for (const q of this.room.players.values()) if (q !== p && q.alive && q.moving && !(q.cz && q.cz.seat) && gap(q, p) < 13) { this.stop(p, 'mask', 'bump'); this.roll(p, this.sl.tableOf(p)); return; }
  };

  // ================================================================== 杜拉罕：夢魘馬
  P.can_steed = function (p, a, b) { const T = this.pit.race; if (this.st(p).horse) return 26; if (gap(p, DOOR) > 90) return 27; if (T.phase !== 'open' || T.startAt - this.now < R.steed.lead + G.RACE.shut) return NO.shut; if (this.horse || (T.jockey && T.jockey.p === p)) return NO.on; return a === undefined || (a >= 0 && a < G.RACE.n && (b === undefined || b === 0 || b === 1)) ? 0 : NO.foe; };
  P.do_steed = function (p, a, b) { const n = this.steeds(p, true); this.horse = { by: p, k: a, full: b === 0 ? 0 : 1, n: this.pit.race.n, again: n, in: false, until: this.now + R.steed.lead, half: this.now + R.steed.lead * 0.5 }; return { later: true, delay: 3, odd: 1 + n * R.steed.again.odd }; };
  // 最近（rest 秒內）換過幾次；記在人身上，重新連線也算
  P.steeds = function (p, add) { const g = this.tag(p), l = (this.stabled.get(g) || []).filter((t) => this.now - t < R.steed.rest), n = l.length; if (add) { l.push(this.now); this.stabled.set(g, l); } return n; };
  P.tickGuise = function (now) {
    const h = this.horse, T = this.pit.race; if (!h) return; const p = h.by; if (this.pit.gone(p) || T.n !== h.n) { this.horse = null; return; } if (h.in) { if (T.phase === 'open' && now >= (h.look || 0)) { h.look = now + 4; T.ver++; } if (T.phase === 'run' && !h.ran) { h.ran = true; this.slip(p, 'steed', this.rnd() < R.steed.eyes + h.again * R.steed.again.eyes, 8); } return; }
    if (gap(p, DOOR) > 150 || !p.alive) { this.horse = null; this.sl.st(p).sent = ''; return; } if (h.half && now >= h.half) { h.half = 0; if (!this.sl.groomAway() && this.rnd() < R.steed.meet + h.again * R.steed.again.meet) { this.horse = null; this.sl.st(p).susp += 30; this.gc(p, 53, 1); this.slip(p, 'steed', true, 0.2, true); return; } } if (now >= h.until) { h.in = true; T.ver++; this.gc(p, 53, 0); this.sl.st(p).sent = ''; }
  };
  // 眼睛裡的火有多亮：1、2 是普通的馬，3 是換進去的
  P.glows = function (T) { return T.hs.map((_, i) => (this.horse && this.horse.in && this.horse.n === T.n && this.horse.k === i ? 3 : 1 + ((T.n * 7 + i * 5) % 3 === 0 ? 1 : 0))); };
  // 每一匹在看哪裡（0 ～ 7）：普通的馬隨便看，換進去的那一匹一直往主人的方向看
  P.gazes = function (T) { const h = this.horse, q = C.TRACK, t = Math.floor(this.now / 4); return T.hs.map((_, i) => (h && h.in && h.n === T.n && h.k === i ? ((Math.round(Math.atan2(h.by.y - q.y - q.h / 2, h.by.x - q.x) / (Math.PI / 4)) % 8) + 8) % 8 : (t * 7 + i * 13 + ((t * i) % 5)) % 8)); };
  P.impound = function (p) { this.horse = null; this.st(p).horse = true; this.pit.race.ver++; if (p.ride) this.room.dismount(p, this.now, 0); this.gc(p, 53, 2); };
  P.grounded = function (p) { const k = p.cz && p.cz.ch && p.cz.ch.kn; return !!k && !!k.horse; };
  P.home = function (p, how) { const k = this.st(p); if (!k.horse || !this.sl.nearStable(p)) return false; if (how === 1) { if (!this.sl.groomAway()) return this.gc(p, 1, 100 + K.byId.steed.i, NO.away); this.casino.law.crime(p, 'trespass'); k.horse = false; this.sl.st(p).sent = ''; this.gc(p, 53, 4); return true; } if (!this.casino.pay(p, R.steed.ransom)) return true; k.horse = false; this.sl.st(p).sent = ''; this.gc(p, 53, 3); return true; };

  // ================================================================== 皮行者：借來的身分
  P.whoIs = function (id) { const q = this.room.byId.get(id); return q && !q.gone ? q : this.sl.by(id); };
  P.can_guise = function (p, a) { if (p.wr) return NO.on; if (a === undefined) return 0; const q = this.whoIs(a); if (!q || q === p || !q.alive || q.wr || gap(q, p) > 280 || C.floorAt(q.x, q.y) !== C.floorAt(p.x, p.y)) return NO.foe; if (q.cg) return q.cg.post >= 0 && C.npcs[q.cg.post].name === '警衛長' ? 28 : 0; return !q.cz || q.cz.lv >= 11 ? 28 : 0; };
  P.do_guise = function (p, a) {
    const q = this.whoIs(a), r = this.room, s = p.cz; p.skin = { id: q.id, name: q.zb ? '' : q.name, ch: q.chr.idx, w: q.w, bits: CHARS.skinBits(q.chr, r.charBits(q)), lx: 0, maxHp: q.maxHp, hitR: r.hitROf(q), body: r.bodyOf(q) || null, mult: 1, foe: q.zb ? 1 : 0, left: R.guise.last, guard: !!q.cg };
    r.wearSkin(p, this.now); s.as = q.cg ? C.NO : q.cz.lv; this.casino.rerank(p); if (q.cg) this.pit.up(p); if (!q.zb) this.gc(q, 46); return { on: R.guise.last, data: { of: q, ask: this.now + R.guise.ask, owe: 0 } };
  };
  P.tick_guise = function (p, o, now) { if (!p.wr) { this.stop(p, 'guise', 'off'); return; } if (now < o.ask) return; o.ask = now + R.guise.ask; const q = o.of; if (this.pit.gone(q) || q.cg || !q.alive || C.areaAt(q.x, q.y) !== C.areaAt(p.x, p.y)) return; if (this.rnd() < 0.4) this.slip(p, 'guise', true, 0.2, true); };
  P.end_guise = function (p) { p.cz.as = null; this.casino.rerank(p); if (p.wr) this.room.skinOff(p, -1); p.skin = null; };
  // 期間做的壞事先算在本人頭上：警衛去找本人。回傳 true = 這樣就處理完了
  P.cover = function (q, rec, by) {
    const o = this.st(q).on.guise; if (!q.wr || !o || rec.cat === 'knack') return false; const v = o.of, bet = this.sl.seize(q, rec.cat); rec.done = true; o.owe++; this.sl.wipe(q, rec.cat); this.pit.up(q); this.gh(q, 2, q.id, by ? by.id : 0, X.CATS.indexOf(rec.cat), rec.grade); if (by) { by.cz.chips += bet; by.cz.ver = 0; this.casino.credit(by, X.RULES.blame.credit); this.gc(by, 9, q.id, bet, X.RULES.blame.credit); } if (v.cz && !v.cg && !this.pit.gone(v) && v.alive) { const c = this.sl.st(v); c.susp = Math.max(c.susp, 1); if (!c.search && !v.gst) this.sl.send(v, c, this.now); } return true;
  };
  // 問他一件只有本人知道的事
  P.quiz = function (p, id) { const q = this.sl.by(id), k = this.st(p); if (!q || q === p || gap(q, p) > 140 || !q.alive) return false; if (this.now < k.quiz) return this.gc(p, 13, Math.ceil(k.quiz - this.now)); k.quiz = this.now + 20; if (!q.gst) this.gc(q, 54, p.id); if (q.wr && this.st(q).on.guise && this.rnd() < 0.5) { const r = this.slip(q, 'guise', false, 1e9); r.tellAt = this.now; this.sl.tells.splice(this.sl.tells.indexOf(r), 1); r.by.add(p.id); this.sl.tell(p, q, 42, 1); this.gc(p, 55, q.id, 1); } else this.gc(p, 55, q.id, 0); return true; };

  // ================================================================== 魅影：歌劇魅影
  P.can_opera = function () { return this.now < this.sl.dark + 1 ? NO.on : 0; };
  P.do_opera = function (p) { const t = this.sl.tableOf(p), at = t ? t.d : p, sec = R.opera.last; this.sl.dark = this.now + sec; this.sl.gh(p.x, p.y, 30, p.id, sec); this.sl.after(sec + 0.3, () => this.sl.gh(at.x, at.y, 31)); for (const g of this.casino.law.guards) if (g.mode === 'calm') { g.eye = 0; g.bow = false; } return { on: sec, delay: sec + 0.5, data: { used: false } }; };
  // 熄燈的時候做的一般千術：第一招完全不留痕跡
  P.free = function (p) { const o = this.st(p).on.opera; if (!o || o.used || this.now >= this.sl.dark) return false; o.used = true; return true; };
  P.seats = function (p) { const l = [], my = this.sl.tableOf(p); for (const t of this.pit.tables) { if (t.g.kind === 'race' || t.d.lv > p.cz.lv || C.floors[t.d.f] !== C.floorAt(p.x, p.y) || t.locked && t !== my || this.sl.barred(p, t.d)) continue; t.d.seats.forEach((q, i) => { if (!t.seats[i] && gap(q, p) < 170) l.push([t.d.i, i, gap(q, p) + (t === my ? 0 : 200)]); }); } return l.sort((x, y) => x[2] - y[2]).slice(0, 12).map((x) => [x[0], x[1]]); };
  P.hop = function (p, n) {
    const o = this.st(p).on.opera, l = this.seats(p), e = l[n]; if (!o || this.now >= this.sl.dark || !e) return false; const t = this.pit.tables[e[0]], q = t.d.seats[e[1]], my = this.sl.tableOf(p); if (my === t) { const s = t.seatOf(p); t.seats[s.i] = null; s.i = e[1]; t.seats[s.i] = s; p.cz.seat.i = s.i; this.pit.place(p, q); t.ver++; return true; }
    if (my) { const s = my.seatOf(p); if (my.live(s)) return false; this.pit.up(p); } if (p.cz.mach) this.pit.up(p); this.pit.place(p, q); return this.pit.sit(p, t.d);
  };

  // ================================================================== 魅影：優雅紳士
  P.can_gent = function (p, a, b) {
    const t = this.sl.tableOf(p); if (a === undefined) return this.sl.crowd(p).some((q) => gap(q, p) < 70) ? 0 : NO.foe; const q = this.mate(p, a) || this.near(p, a, 70); if (!q) return NO.foe; if (b === 0) return t && this.mate(p, a) && this.sl.canSwap(p, t) && this.sl.cardsOf(q, t).length ? 0 : NO.hand; if (b === 1) return t && X.OWN_DICE.indexOf(t.g.id) >= 0 && this.mate(p, a) && !this.sl.st(p).die && t.busy && t.seatOf(p).in ? 0 : NO.hand; return q.cz.chips >= 20 ? 0 : NO.bet;
  };
  P.do_gent = function (p, a, b) {
    const t = this.sl.tableOf(p), q = this.mate(p, a) || this.near(p, a, 70), k = this.st(p), c = this.sl.st(p); k.bows = k.bows || {}; const n = k.bows[q.id] = (k.bows[q.id] || 0) + 1; this.gh(p, 32, p.id, q.id); this.put(q, 'gent', R.gent.last, p);
    if (b === 0) this.trade(p, q, t); else if (b === 1) { c.die = { t }; this.gc(p, 57, 1, 1); } else { const m = Math.max(1, Math.floor(q.cz.chips * R.gent.purse)); q.cz.chips -= m; p.cz.chips += m; q.cz.ver = p.cz.ver = 0; this.gc(p, 57, 2, m); } if (n >= 2 && this.rnd() < R.gent.twice) { const r = this.slip(p, 'gent', false, 1e9); r.tellAt = this.now; this.sl.tells.splice(this.sl.tells.indexOf(r), 1); r.by.add(q.id); if (q.cz.ch.fx) delete q.cz.ch.fx.gent; this.sl.tell(q, p, 44, 2); } return {};
  };
  // 兩個人各換一張：挑對自己最好的
  P.trade = function (p, q, t) {
    const a = t.seatOf(p), b = t.seatOf(q), jack = t.g.kind === 'jack', his = jack ? b.hands[0].c : b.cards, s = this.sl.bestSwap(p, t, his.map((c) => c % 52)); if (!s) { this.gc(p, 57, 0, 0); return; } const j = his.findIndex((c) => c % 52 === s.c), mine = jack ? a.hands[t.hand].c : a.cards, old = mine[s.i]; mine[s.i] = his[j]; his[j] = old; if (t.g.kind === 'thirteen') { a.set = G.arrange(a.cards); if (!b.ok) b.set = G.arrange(b.cards); } if (jack) { if (G.points(b.hands[0].c).n > 21) b.hands[0].end = 1; if (G.points(mine).n >= 21) { a.hands[t.hand].end = 1; t.next(); } } t.ver++; this.gc(p, 57, 0, 1); this.gc(p, 31, old % 52, s.c);
  };
};
