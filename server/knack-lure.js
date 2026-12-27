'use strict';
/*
 * PIXEL ARENA - 專屬千術：魅魔（美妙夜晚、魅惑、意外衝動、假醉酒和連招）、魔彈射手（惡魔契約）（V0.57；共同的規則在 server/knack.js）
 *
 * 美妙夜晚：對方要自己答應。畫面只到關門、熄燈為止，這裡沒有、也不會送出裡面發生什麼的任何資料。關掉這個選項的人（kn.shy）收到的是「在酒吧長談」（代號 4、51），效果一樣。
 *   答應的人離桌 60 秒，拿到一點籌碼；魅魔知道他的一件事（learn）：在出千、下一次想押什麼、平常玩什麼，或借到他的鑰匙（門禁 60 秒）。
 * 魅惑：對荷官（-1）= 下一張牌露出來；警衛 = 不看這張桌子；夢魘和真人 = 看不見別人的動作。破綻出現在被魅惑的人身上。
 * 連招：shared/knack.js 的 LINKS。假醉酒 → 魅惑變 15 秒；魅惑 → 美妙夜晚，夢魘一定答應；美妙夜晚 → 意外衝動，對那個人加倍。
 *
 * 惡魔契約：this.pacts = [{ by, to, c 條款, until, left 還要分幾局, now 開始算了沒, win 還欠一次必中, wins, paid 付了多少, blamed }]。條款和印在紙上的字在 shared/knack.js。
 *   對方看到的是整張紙（包括暗藏的條款）；找到之後可以要求刪掉。真人只有自己按「簽名」才算簽，時間到就是不簽。
 *   任何一方離場就結束；分成最少留 60 籌碼給對方。提早撕毀 = 違約：有「抵押」那一條才會少一項技能。福爾圖娜可以剪斷一次，不算違約。
 */
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const K = require('../shared/knack.js');
const { RULES: R } = K, NO = X.LACK, GAMES = Object.keys(G.GAMES), gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const C = require('../shared/casino.js');

exports.install = function (Knacks) {
  const P = Knacks.prototype;
  // ================================================================== 魅魔
  P.guest = function (p, a) { return this.mate(p, a) || this.near(p, a, 200); };
  P.can_night = function (p, a) { if (a === undefined) return this.sl.crowd(p).length || this.sl.tableOf(p) ? 0 : NO.foe; if (a === -1) return this.sl.tableOf(p) ? 0 : NO.seat; const q = this.guest(p, a); return !q ? NO.foe : this.has(q, 'night') || this.sl.st(q).ask ? NO.on : 0; };
  P.do_night = function (p, a, b, t, link) { if (a === -1) { const T = this.sl.tableOf(p); T.cx.bribe = { by: p, until: this.now + R.night.last }; T.ver++; this.gc(p, 43, 0, 4, R.night.last); return {}; } const q = this.guest(p, a); this.ask(q, this.st(q).shy ? 4 : 3, p, R.night.wait, { sure: !!link }); return { later: true, src: q }; };
  P.nightBack = function (q, p, yes) {
    this.gc(p, yes ? 44 : 45, q.id, K.byId.night.i); if (!yes) return; this.pit.up(q); this.put(q, 'night', R.night.last, p); q.cz.chips += R.night.gift; q.cz.ver = 0; this.gc(q, this.st(q).shy ? 51 : 52); this.gc(p, this.st(p).shy ? 51 : 52); const k = this.st(p); k.on.night = { until: this.now + R.night.last, who: q }; k.nightWho = q; this.learn(p, q);
    if (q.gst) { const g = q.gst; g.t = g.m = null; g.state = 'roam'; g.goal = this.pit.patrons.somewhere('bar'); g.giveUp = this.now + 40; g.at = this.now + R.night.last; }
  };
  P.learn = function (p, q) {
    const c = this.sl.st(q), dirty = (c.sleeve ? 1 : 0) + (c.die ? 2 : 0) + (c.bag.length ? 4 : 0), l = []; if (dirty) { this.gc(p, 43, q.id, 2, dirty); return; } const g = q.gst, last = q.cz.last || {}, fav = g ? Object.keys(g.S.like).sort((x, y) => g.S.like[y] - g.S.like[x])[0] : Object.keys(last)[0]; if (fav) l.push([0, GAMES.indexOf(fav)]); const id = Object.keys(last).find((k) => Array.isArray(last[k]) && last[k].length); if (id) l.push([1, GAMES.indexOf(id), last[id].slice().sort((x, y) => y[1] - x[1])[0][0]]);
    if (q.cz.lv > p.cz.lv && q.cz.lv < 11) l.push([3, q.cz.lv, 60]); const e = l.length ? l[Math.floor(this.rnd() * l.length)] : [2, 0]; if (e[0] === 3) p.cz.pass = { lv: q.cz.lv, until: this.now + 60 }; this.gc(p, 43, q.id, ...e);
  };
  // 對方回來了：領口歪了、恍神
  P.over_night = function (q, e) { const p = e.by; if (this.pit.gone(p)) return; const r = this.slip(p, 'night', false, 1e9); r.tellAt = this.now; r.src = q; this.sl.tells.splice(this.sl.tells.indexOf(r), 1); for (const v of this.sl.crowd(q)) if (v !== p && this.rnd() < 0.5) { r.by.add(v.id); this.sl.tell(v, q, 37, 1); } };

  P.can_charm = function (p, a) { if (a === undefined) return 0; if (a === -1) return this.sl.tableOf(p) ? 0 : NO.seat; const g = this.guardAt(p, a); if (g) return g.post >= 0 && C.npcs[g.post].name === '警衛長' ? 28 : 0; const q = this.guest(p, a); return !q ? NO.foe : this.has(q, 'dazed') ? NO.on : 0; };
  P.guardAt = function (p, id) { const q = this.room.byId.get(id); return q && q.cg && q.alive && gap(q, p) < 200 ? q.cg : null; };
  P.do_charm = function (p, a, b, t, link) {
    const sec = link ? R.charm.long : R.charm.last, T = this.sl.tableOf(p); if (a === -1) { T.cx.peek = { by: p, until: this.now + sec }; T.ver++; this.sl.after(sec + 0.1, () => { T.ver++; }); return { on: sec }; } const g = this.guardAt(p, a); if (g) { g.dazed = this.now + sec; g.loom = null; g.eye = 0; if (g.mode !== 'down') this.casino.law.stand(g, sec); return { on: sec, src: g.z }; }
    const q = this.guest(p, a); this.put(q, 'dazed', sec, p); if (!q.gst) this.gc(q, 49, p.id, sec); return { on: sec, src: q };
  };
  P.can_rash = function (p) { return !this.sl.tableOf(p) ? NO.seat : this.mates(p).length ? 0 : NO.foe; };
  P.do_rash = function (p, a, b, t, link) { const k = this.st(p), l = this.mates(p); for (const q of l) { this.put(q, 'rash', R.rash.last, p, { more: link && k.nightWho === q ? R.rash.twice : R.rash.more }); if (!q.gst) this.gc(q, 50, R.rash.last); } this.gh(p, 25, p.id); return { on: R.rash.last, src: l[Math.floor(this.rnd() * l.length)] }; };
  P.can_tipsy = function () { return 0; };
  P.do_tipsy = function (p) { this.gh(p, 24, p.id); return { on: R.tipsy.last }; };

  // ================================================================== 魔彈射手：惡魔契約
  P.parse = function (b) { return Array.isArray(b) && b.length >= 3 && b.length <= 3 + R.pact.traps ? K.clean({ good: b[0], sum: b[1], price: b[2], traps: b.slice(3) }) : null; };
  P.pactOf = function (p) { return this.pacts.find((q) => q.by === p || q.to === p) || null; };
  P.can_pact = function (p, a, b) {
    if (this.pactOf(p)) return 29; if (a === undefined) return this.sl.crowd(p).length ? 0 : NO.foe; const q = this.guest(p, a), c = this.parse(b); if (!q) return NO.foe; if (this.pactOf(q) || this.sl.st(q).ask) return 29; if (!c) return 32; if (c.good === 0 && p.cz.chips < c.sum) return 30; return (c.good === 1 && !q.cz.debt) || (c.good === 3 && !q.cz.stars) ? 31 : 0;
  };
  P.do_pact = function (p, a, b) { const q = this.guest(p, a), c = this.parse(b), id = q.chr.id; this.ask(q, 5, p, R.pact.wait, { c, hint: id === 'lich' ? 2 : id === 'fortuna' ? 3 : id === 'miko' ? (c.traps.length ? 1 : 4) : 0 }); return { delay: 0.4 }; };
  // 夢魘擬的契約：八成會藏一兩條
  P.draft = function (z) { const L = R.pact.sum.filter((n) => n <= z.cz.chips * 0.5), good = L.length && this.rnd() < 0.7 ? 0 : 2, price = this.rnd() < 0.75 ? 0 : 1, c = { good, price }, l = [0, 1, 2, 3].filter((i) => K.fits(c, i)).sort(() => this.rnd() - 0.5).slice(0, this.rnd() < 0.2 ? 0 : 1 + Math.floor(this.rnd() * 2)); return [good, good === 0 ? L[Math.floor(this.rnd() * L.length)] : 0, price, ...l]; };
  // 對方的回答：0 撕掉、1 簽名、10 + i 要求刪掉第 i 條
  P.reply = function (q, a, n, late) {
    const c = this.sl.st(q), p = a.from, close = () => { c.ask = null; c.sent = ''; }; if (this.pit.gone(p)) { close(); return true; } if (n >= 10 && !late) { const i = n - 10; if (a.c.traps.indexOf(i) < 0 || this.sl.st(p).ask) return false; a.until = Math.max(a.until, this.now + 20); c.sent = ''; return this.ask(p, 6, q, 15, { i }); }
    close(); if (n !== 1 || late) { this.gc(p, 45, q.id, K.byId.pact.i); return true; } return this.sign(p, q, a.c);
  };
  P.replyCut = function (p, a, n) { const c = this.sl.st(p), q = a.from; c.ask = null; c.sent = ''; const d = !this.pit.gone(q) && this.sl.st(q), e = d && d.ask && d.ask.kind === 5 && d.ask.from === p ? d.ask : null; if (!e) return true; if (n !== 1) { d.ask = null; d.sent = ''; this.gc(q, 48, 10, 0); return true; } e.c = Object.assign({}, e.c, { traps: e.c.traps.filter((i) => i !== a.i) }); d.sent = ''; this.gc(q, 48, 11, a.i); if (q.gst) this.sl.after(1.5, () => { if (d.ask === e) this.weigh(q, e); }); return true; };
  P.sign = function (p, q, c) {
    if (this.pactOf(p) || this.pactOf(q) || (c.good === 0 && p.cz.chips < c.sum)) { this.gc(q, 48, 10, 0); this.gc(p, 48, 10, 0); return true; } const t = { by: p, to: q, c, until: this.now + R.pact.last, left: c.price === 0 ? R.pact.rounds : 0, now: c.traps.indexOf(3) < 0, win: c.good === 2, wins: 0, paid: 0, blamed: false }; this.pacts.push(t);
    if (c.good === 0) { p.cz.chips -= c.sum; q.cz.chips += c.sum; p.cz.ver = q.cz.ver = 0; } if (c.good === 1) { q.cz.debt = 0; q.cz.dirty = true; q.cz.ver = 0; } if (c.good === 3 && q.cz.stars) { q.cz.stars--; q.cz.ver = 0; this.casino.ver++; } if (c.price === 1) this.sl.st(q).owe = p.id; for (const z of [p, q]) { this.gc(z, 48, 0, c.good === 0 ? c.sum : 0); this.sl.st(z).sent = ''; } this.gh(p, 26, p.id, q.id); this.slip(p, 'pact', this.rnd() < 0.3, 1); return true;
  };
  P.pactEnd = function (t, why) { const i = this.pacts.indexOf(t); if (i < 0) return; this.pacts.splice(i, 1); if (t.c.price === 1 && !this.pit.gone(t.to) && this.sl.st(t.to).owe === t.by.id) this.sl.st(t.to).owe = 0; for (const z of [t.by, t.to]) if (!this.pit.gone(z) && z.cz.ch) { this.gc(z, 48, 3, why); z.cz.ch.sent = ''; } };
  P.pactTick = function (now) { for (const t of this.pacts.slice()) if (now >= t.until || this.pit.gone(t.by) || this.pit.gone(t.to) || t.by.cz.out || t.to.cz.out) this.pactEnd(t, now >= t.until ? 0 : 1); };
  P.pactGone = function (p) { const t = this.pactOf(p); if (t) this.pactEnd(t, 1); };
  // 簽約的人打完一局：贏了就分
  P.pactSettled = function (q, paid, net) {
    if (!this.pacts.length || !paid) return; const t = this.pacts.find((x) => x.to === q); if (!t || t.left <= 0 || !t.now) return; t.left--; if (net > 0) { const rate = Math.min(0.8, R.pact.share + (t.c.traps.indexOf(0) >= 0 ? 0.15 * t.wins : 0)), n = Math.max(0, Math.min(Math.floor(net * rate), q.cz.chips - R.pact.keep)); t.wins++; if (n) { q.cz.chips -= n; t.by.cz.chips += n; q.cz.ver = t.by.cz.ver = 0; t.paid += n; this.gc(q, 48, 2, n); this.gc(t.by, 48, 2, n); } } this.sl.st(q).sent = ''; this.sl.st(t.by).sent = '';
  };
  // 必中一次：押莊家的格子，重抽到他押的格子有中為止
  P.blessed = function (tb, out) { for (const t of this.pacts) { if (!t.win || !t.now || !tb.bets) continue; const b = tb.bets.get(t.to); if (!b) continue; t.win = false; this.gc(t.to, 48, 5, 0); this.gc(t.by, 48, 5, 0); const hit = (o) => [...b.m.keys()].some((i) => tb.g.back(i, o) > 1); let o = out; for (let k = 0; k < 3000 && !hit(o); k++) o = tb.g.draw(this.rnd); return o; } return out; };
  // 「下一局」由他決定：按下去，從現在開始算
  P.when = function (p) { const t = this.pacts.find((x) => x.by === p); if (!t || t.now) return false; t.now = true; this.sl.st(p).sent = ''; this.sl.st(t.to).sent = ''; this.gc(p, 48, 12, 0); this.gc(t.to, 48, 12, 1); return true; };
  // 有人指認他：有那一條的話，由簽約的人承擔一次
  P.bearer = function (q) { const t = this.pacts.find((x) => x.by === q && x.c.traps.indexOf(2) >= 0 && !x.blamed); if (!t || this.pit.gone(t.to) || !t.to.alive || t.to.cz.out) return null; t.blamed = true; this.gc(t.to, 48, 9, 0); this.gc(q, 48, 9, 1); return t.to; };
  P.rip = function (p) {
    const t = this.pactOf(p); if (!t) return false; if (t.by === p || (p.chr.id === 'fortuna' && !this.st(p).snip)) { if (t.by !== p) this.st(p).snip = true; this.pactEnd(t, 2); return true; } if (t.c.traps.indexOf(1) >= 0) { const l = this.list(p), q = l[0]; if (q) { for (const x of l) this.locked.set(this.tag(p) + x.id, Math.max(this.locked.get(this.tag(p) + x.id) || 0, t.until)); this.st(t.by).borrow = { i: q.i, until: t.until }; } this.gc(p, 48, 8, 0); this.gc(t.by, 48, 8, 1); } this.pactEnd(t, 3); return true;
  };
  // 他被抓到：契約作廢，把拿走的還給對方
  P.pactCaught = function (p) { const t = this.pacts.find((x) => x.by === p); if (!t) return; if (!this.pit.gone(t.to)) { t.to.cz.chips += t.paid; t.to.cz.ver = 0; this.gc(t.to, 48, 4, t.paid); } this.pactEnd(t, 4); };
  P.pactSnap = function (p, now) { const t = this.pactOf(p); if (!t) return undefined; const me = t.by === p ? 1 : 0, o = t.by === p ? t.to : t.by; return [me, this.sl.as(o), Math.ceil((t.until - now) / 5) * 5, t.c.good, t.c.sum, t.c.price, t.c.traps, t.left, t.now ? 1 : 0, t.win ? 1 : 0, !me && p.chr.id === 'fortuna' && !this.st(p).snip ? 1 : 0]; };
  // 夢魘讀契約：看得出多少陷阱看個性；看到就要求刪掉或拒絕，看不懂就拒絕
  P.weigh = function (q, a) {
    const g = q.gst, c = a.c, eye = { lich: 1, conductor: 0.8, vampire: 0.75, wendigo: 0.2, fortuna: 0.2, goliath: 0.35 }[g.who]; if (g.who === 'miko' && c.traps.length) { this.sl.answer(q, 0); return; } const seen = c.traps.filter(() => this.rnd() < (eye === undefined ? 0.55 : eye)); if (seen.length) { if (this.rnd() < 0.6 && !this.sl.st(a.from).ask) { this.sl.answer(q, 10 + seen[0]); return; } this.sl.answer(q, 0); return; }
    const easy = g.who === 'wendigo' || g.who === 'fortuna', good = c.good === 0 ? c.sum >= q.cz.chips * 0.12 : true; this.sl.answer(q, good && this.rnd() < (easy ? 0.85 : c.traps.length ? 0.4 : 0.6) ? 1 : 0);      // 覺得哪裡怪怪的又說不上來：多半不簽
  };
};
