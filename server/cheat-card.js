'use strict';
/*
 * PIXEL ARENA - 牌桌上的十招（V0.57；共同的流程在 server/cheat.js，數字在 shared/cheat.js）
 *
 * 裝到 Sleight.prototype 上：can_招式(p, t, a, b) → 缺什麼（0 = 可以；a 沒給 = 只問「現在有沒有這個可能」）、do_招式(p, t, a, b, 手感) → 效果。
 *
 * 牌的編號：十三張、德州是 0 ～ 51；黑傑克的牌靴有六副，是 0 ～ 311（第幾副 × 52 + 牌），牌面和花色都還是照 % 52 算，送給瀏覽器之前才換掉。
 *   所以摺過的牌（桌子.cx.marks：編號 → 誰摺的）會一直留在同一張牌上，重洗也還在，直到有人驗牌換一副新的、或桌子空下來。
 * 袖子裡的牌（p.cz.ch.sleeve）是多出來的一張，桌上那副牌不會少；換上去之後，換下來的那張還在袖子裡。
 * 發牌的安排（桌子.cx.plan）：抽洗控牌、假洗、發底牌、發第二張、迫派都先記在這裡，下一次發牌的時候用掉。
 *   黑傑克一張一張發：pull(t, 發給誰) 決定這一張是哪一張。德州、十三張開局一次洗好：deck(t) 排好整副牌再發。
 */
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const { RULES: R, LACK } = X;
const rankOf = (c) => c % 13;

exports.install = function (Sleight) {
  const P = Sleight.prototype;

  // ------------------------------------------------------------------ 共用
  // 這個人現在手上的牌（編號）；沒有就是空的
  P.cardsOf = function (p, t) { const s = t && t.seatOf(p), k = t && t.g.kind; if (!s) return []; if (k === 'jack') { const l = []; if (t.phase !== 'pay' && t.phase !== 'bet') for (const h of s.hands) for (const c of h.c) l.push(c); return l; } if (!s.in || !t.busy || s.fold || s.out || !s.cards || t.phase === 'cards' || t.phase === 'cmp') return []; return s.cards.slice(); };
  // 有沒有發牌權：自己開桌、德州輪到你當莊、買通荷官
  P.right = function (p, t) { if (!t) return false; if (t.host === p || this.bribed(p, t)) return true; if (t.g.kind !== 'holdem') return false; const s = t.seatOf(p); return !!s && (t.busy ? t.button : this.nextButton(t)) === s.i; };
  P.nextButton = function (t) { const l = []; for (const s of t.sitting()) if (s.want && !t.idle(s) && t.afford(s.p)) l.push(s.i); l.sort((a, b) => a - b); const k = l.find((i) => i > t.button); return k === undefined ? (l.length ? l[0] : -1) : k; };
  // 還沒發牌：對賭的桌子在兩局之間，黑傑克在下注的時候
  P.before = function (t) { return t.g.kind === 'jack' ? t.phase === 'bet' : !t.busy; };
  P.atTable = function (t, id) { const q = this.by(id); return q && t.seatOf(q) && !t.seatOf(q).away ? q : null; };
  P.others = function (p, t) { let n = 0; for (const s of t.sitting()) if (s.p !== p && !s.away) n++; return n; };
  P.planOf = function (p, t) { const x = t.cx; if (!x.plan || x.plan.by !== p) x.plan = { by: p, acts: [] }; return x.plan; };

  // ------------------------------------------------------------------ 不需要發牌的五招
  P.can_gaze = function (p, t, a) { if (!this.others(p, t)) return LACK.foe; return a !== undefined && (a === p.id || !this.atTable(t, a)) ? LACK.foe : 0; };
  P.do_gaze = function (p, t, a) { const q = this.atTable(t, a), c = this.st(p); if (!q || q === p) return false; c.cd.gaze = this.now + R.gaze; c.eye = q.id; c.sent = ''; if (q.gst) this.st(q).sway = this.now + R.fear; else this.gc(q, 17, p.id, 6); this.room.events.push(['GC', p.id, 4, X.byId.gaze.i, 0, 0, 0]); return true; };

  P.can_sign = function (p, t, a, b) { if (!this.others(p, t)) return LACK.mate; return a !== undefined && (a === p.id || !this.atTable(t, a) || !(b >= 0 && b < 4)) ? LACK.mate : 0; };
  // 同一種暗號打太多次會被記住
  P.do_sign = function (p, t, a, b) { const q = this.atTable(t, a), c = this.st(p), n = c.signs[b] = (c.signs[b] || 0) + 1, more = Math.max(0, n - 2); if (!q) return {}; if (q.gst) this.mind.signal(q, p, b); else this.gc(q, 16, p.id, b); return { odd: 1 + more * 0.4, heat: 1 + more * 0.3 }; };

  P.markable = function (p, t) { const x = t.cx, by = {}; for (const c of x.marks.keys()) { const k = Math.floor(c / 52); by[k] = (by[k] || 0) + 1; } const v = t.g.kind === 'jack' ? G.jackOf : rankOf, l = []; for (const c of this.cardsOf(p, t).sort((a, b) => v(b) - v(a))) { const k = Math.floor(c / 52); if (x.marks.has(c) || (by[k] || 0) >= R.marks || l.length >= R.once) continue; by[k] = (by[k] || 0) + 1; l.push(c); } return l; };
  P.can_crimp = function (p, t) { return !this.cardsOf(p, t).length ? LACK.hand : this.markable(p, t).length ? 0 : LACK.marks; };
  P.do_crimp = function (p, t) { const l = this.markable(p, t); for (const c of l) t.cx.marks.set(c, p); t.ver++; this.gc(p, 29, l.length); return {}; };

  P.can_palm = function (p, t) { return this.st(p).sleeve ? LACK.holding : this.cardsOf(p, t).length || t.cx.last.length ? 0 : LACK.hand; };
  P.do_palm = function (p, t) { const v = t.g.kind === 'jack' ? (c) => G.jackOf(c) * 20 + rankOf(c) : rankOf, own = this.cardsOf(p, t), l = own.length ? own : t.cx.last.slice(-8).filter((q) => !q.to || q.to === p).map((q) => q.c); if (!l.length) return {}; const c = l.sort((a, b) => v(b) - v(a))[0] % 52; this.st(p).sleeve = { c, t }; this.gc(p, 30, c); return {}; };

  // 換牌：先用袖子裡的、再用備用牌、都沒有就從桌邊的棄牌裡摸
  P.supply = function (p, t) { const c = this.st(p); if (c.sleeve) return { from: 'sleeve', l: [c.sleeve.c] }; const s = this.has(p, 'spare'); if (s && s.cards.length) return { from: 'spare', l: s.cards.slice() }; const k = t.g.kind; if (k === 'jack' && t.cx.last.length >= 3) return { from: 'pile', l: [0, 1].map(() => t.cx.last[Math.floor(this.rnd() * t.cx.last.length)].c % 52) }; if (k === 'holdem' && t.play.some((s2) => s2.fold)) return { from: 'pile', l: t.play.find((s2) => s2.fold).cards.slice() }; return null; };
  P.canSwap = function (p, t) { const s = t.seatOf(p), k = t.g.kind; if (!this.cardsOf(p, t).length) return false; if (k === 'jack') return t.phase === 'play' && t.turn === s.i && !!s.hands[t.hand] && !s.hands[t.hand].end; if (k === 'holdem') return t.phase === 'turn' || t.phase === 'deal'; return t.phase === 'set' && !s.ok; };
  P.can_swap = function (p, t) { return !this.canSwap(p, t) ? LACK.hand : this.supply(p, t) ? 0 : LACK.card; };
  // 兩張德州底牌有多好（公共牌還沒開）
  const hole = (a, b) => { const x = rankOf(a), y = rankOf(b); return x === y ? 40 + x * 3 : Math.max(x, y) * 1.6 + Math.min(x, y) * 0.6 + (Math.floor(a / 13) === Math.floor(b / 13) ? 3 : 0) + (Math.abs(x - y) === 1 ? 2 : 0); };
  P.bestSwap = function (p, t, l) {
    const s = t.seatOf(p), k = t.g.kind; let best = null; const put = (v, i, c) => { if (!best || v > best.v) best = { v, i, c }; };
    if (k === 'jack') { const h = s.hands[t.hand], val = (cs) => { const n = G.points(cs).n; return n > 21 ? -5 : n === 21 ? (cs.length === 2 && !h.split ? 60 : 50) : n >= 17 ? 20 + n : n === 11 || n === 10 ? 26 : n * 0.8; }, was = val(h.c); for (let i = 0; i < h.c.length; i++) for (const c of l) { const cs = h.c.slice(); cs[i] = c; put(val(cs), i, c); } return best && best.v > was ? best : null; }
    if (k === 'holdem') { const own = s.cards, bo = t.board, val = (cs) => (bo.length >= 3 ? G.best(cs.concat(bo)) : hole(cs[0], cs[1])), was = val(own); for (let i = 0; i < 2; i++) for (const c of l) { if (own.indexOf(c) >= 0 || bo.indexOf(c) >= 0) continue; const cs = own.slice(); cs[i] = c; put(val(cs), i, c); } return best && best.v > was ? best : null; }
    // 十三張：只試最小的幾張落單的牌（每試一次要排一次牌，約 2 毫秒）
    const n = {}, own = s.cards; own.forEach((c) => { n[rankOf(c)] = (n[rankOf(c)] || 0) + 1; }); const c = l.slice().sort((a, b) => (n[rankOf(b)] || 0) - (n[rankOf(a)] || 0) || rankOf(b) - rankOf(a)).find((q) => own.indexOf(q) < 0); if (c === undefined) return null; const sum = (a) => { let v = 0; for (let i = 0; i < 3; i++) v += (i ? G.five(a[i]) : G.three(a[i])) / 9437184; return v; }, was = sum(G.arrange(own));
    own.map((q, i) => [n[rankOf(q)] * 20 + rankOf(q), i]).sort((a, b) => a[0] - b[0]).slice(0, 3).forEach(([, i]) => { const cs = own.slice(); cs[i] = c; put(sum(G.arrange(cs)), i, c); }); return best && best.v > was ? best : null;
  };
  P.do_swap = function (p, t) {
    const c = this.st(p), S = this.supply(p, t), s = t.seatOf(p); if (!S) return {}; const b = this.bestSwap(p, t, S.l); if (!b) { this.gc(p, 31, -1, -1); return {}; } let old;
    if (t.g.kind === 'jack') { const h = s.hands[t.hand]; old = h.c[b.i]; h.c[b.i] = b.c; if (G.points(h.c).n >= 21) { h.end = 1; t.next(); } } else { old = s.cards[b.i]; s.cards[b.i] = b.c; if (t.g.kind === 'thirteen') s.set = G.arrange(s.cards); }
    if (S.from === 'spare') { const q = this.has(p, 'spare'); q.cards.splice(q.cards.indexOf(b.c), 1); this.wear(p, 'spare'); } if (S.from !== 'pile') c.sleeve = { c: old % 52, t }; t.ver++; this.gc(p, 31, old % 52, b.c); return S.from === 'pile' ? { odd: 1.1 } : {};      // 換下來的那張還在袖子裡
  };

  // ------------------------------------------------------------------ 需要發牌權的五招
  const deals = (P2, id, any) => { P2['can_' + id] = function (p, t, a) { if (!this.right(p, t)) return LACK.deal; if (!this.before(t) && !(any && t.g.kind === 'jack' && (t.phase === 'play' || t.phase === 'deal'))) return LACK.before; if (t.cx.plan && t.cx.plan.acts.some((q) => q.id === id)) return LACK.on; if (id === 'block' || id === 'stack') { if (t.cx.last.length < 2) return LACK.last; } if (a !== undefined && X.byId[id].arg === 'who' && !(a === -1 && t.g.kind === 'jack') && !(this.atTable(t, a) && (id === 'under' || a !== p.id))) return LACK.foe; return id === 'force' && t.g.kind !== 'jack' && !this.others(p, t) ? LACK.foe : 0; }; };
  deals(P, 'stack'); deals(P, 'block'); deals(P, 'under', true); deals(P, 'second', true); deals(P, 'force', true);
  P.do_stack = function (p, t) { const v = t.g.kind === 'jack' ? G.jackOf : rankOf, l = t.cx.last.filter((q) => !q.to || q.to === p).map((q) => q.c).sort((a, b) => v(b) - v(a)), low = t.g.kind === 'jack' ? l.slice().sort((a, b) => Math.abs(v(a) - 5) - Math.abs(v(b) - 5)) : l.slice(1), two = [l[0], low.find((c) => c !== l[0])].filter((c) => c !== undefined); this.planOf(p, t).acts.push({ id: 'stack', l: two }); t.ver++; this.gc(p, 32, ...two.map((c) => c % 52)); return {}; };
  P.do_block = function (p, t) { const l = t.cx.last.slice(-R.order); this.planOf(p, t).acts.push({ id: 'block', l }); if (t.g.kind === 'jack') { const own = new Set(l.map((q) => q.c)); t.shoe = t.shoe.filter((c) => !own.has(c)); for (const q of l.slice().reverse()) t.shoe.push(q.c); t.cx.last = t.cx.last.slice(0, -R.order); t.cx.known = { by: p, s: new Set(l.map((q) => q.c)) }; } t.ver++; return {}; };
  P.do_under = function (p, t, a) { this.planOf(p, t).acts.push({ id: 'under', to: a === -1 ? null : this.atTable(t, a) }); t.ver++; return {}; };
  P.do_second = function (p, t) { this.planOf(p, t).acts.push({ id: 'second', to: p }); t.ver++; return {}; };
  // 七成機率對方真的「自己選到」；過一陣子他會覺得不對勁
  P.do_force = function (p, t, a) { const q = a === -1 ? null : this.atTable(t, a), ok = this.rnd() < R.force; if (ok) this.planOf(p, t).acts.push({ id: 'force', to: q }); this.gc(p, 33, ok ? 1 : 0); if (q) this.after(R.regret, () => { if (this.pit.gone(q)) return; if (q.gst) this.mind.doubt(q, p, 'card', 0.12); else this.gc(q, 23); }); t.ver++; return {}; };

  // 黑傑克：下一張給 to（null = 莊家）的是哪一張。沒有安排就照順序
  P.pull = function (t, to) {
    const x = t.cx, sh = t.shoe; if (!x.plan) return sh.pop(); const A = x.plan.acts, use = (q) => { A.splice(A.indexOf(q), 1); }, take = (i) => sh.splice(i, 1)[0];
    for (const q of A.slice()) {
      if (q.id === 'stack') { const c = to === x.plan.by ? q.l[0] : to === null ? q.l[1] : undefined, i = c === undefined ? -1 : sh.indexOf(c); if (c !== undefined) { q.l[to === null ? 1 : 0] = undefined; if (q.l[0] === undefined && q.l[1] === undefined) use(q); x.last = x.last.filter((e) => e.c !== c); return i >= 0 ? take(i) : c; } }
      if (q.id === 'under' && q.to === to) { use(q); return take(0); }
      if (q.id === 'force' && q.to === to) { use(q); const s = to ? t.seatOf(to) : null, h = to ? (s && s.hands.length ? s.hands[t.hand < s.hands.length ? t.hand : 0].c : []) : t.house, n = h && h.length ? G.points(h).n : 0, want = (c) => { const v = G.jackOf(c); return n >= 12 ? (n + v > 21 && v < 11 ? v : 99) : Math.abs(v - 5) + (v === 11 ? 50 : 0); }; let b = sh.length - 1; for (let i = sh.length - 1; i >= Math.max(0, sh.length - 60); i--) if (want(sh[i]) < want(sh[b])) b = i; return take(b); }
      if (q.id === 'second') { if (to === q.to) { use(q); return sh.pop(); } if (sh.length > 1) return take(sh.length - 2); }
    }
    if (!A.length) x.plan = null; return sh.pop();
  };
  // 德州、十三張：整副牌先洗好放著（有發牌權的人看得到最上面和最底下那一張），開局的時候照安排調整
  P.top = function (t) { const x = t.cx; return x.top || (x.top = G.shuffle(G.deck(1), this.rnd)); };
  P.deck = function (t) {
    const x = t.cx; let d = this.top(t); x.top = null; x.known = null; const plan = x.plan; x.plan = null; if (!plan) return d; const A = plan.acts, me = plan.by, n = t.play.length, thirteen = t.g.kind === 'thirteen', at = (p) => t.play.findIndex((s) => s.p === p), top = d[51], bot = d[0], sw = (i, j) => { const c = d[i]; d[i] = d[j]; d[j] = c; };
    const B = A.find((q) => q.id === 'block'); if (B) { const l = B.l.map((q) => q.c), own = new Set(l); d = d.filter((c) => !own.has(c)).concat(l.slice().reverse()); x.known = { by: me, s: new Set(B.l.filter((q) => !q.to || q.to === me).map((q) => q.c)) }; }
    // 每個人拿到的是整副牌的第幾張；river = 最後一張公共牌
    const spots = (p) => { const k = at(p); return k < 0 ? [] : thirteen ? Array.from({ length: 13 }, (_, i) => k * 13 + i) : [51 - 2 * k, 50 - 2 * k]; }, river = 51 - 2 * n - 4, low = (p) => spots(p).sort((i, j) => rankOf(d[i]) - rankOf(d[j]))[0], high = (p) => spots(p).sort((i, j) => rankOf(d[j]) - rankOf(d[i]))[0], give = (c, i) => { if (c !== undefined && i !== undefined && i >= 0) sw(d.indexOf(c), i); };
    if (at(me) < 0) return d; for (const q of A) { if (q.id === 'stack') { give(q.l[0], low(me)); give(q.l[1], thirteen ? spots(me).filter((i) => d[i] !== q.l[0]).sort((i, j) => rankOf(d[i]) - rankOf(d[j]))[0] : river); if (!thirteen) { x.known = x.known || { by: me, s: new Set() }; x.known.s.add(q.l[1]); } } else if (q.id === 'second') give(top, low(me)); else if (q.id === 'under') { const to = q.to || me; if (at(to) >= 0) give(bot, to === me ? low(to) : high(to)); } else if (q.id === 'force' && at(q.to) >= 0) { const mine = new Set(spots(q.to)); let b = -1; for (let i = 0; i < 52; i++) if (!mine.has(i) && (b < 0 || rankOf(d[i]) < rankOf(d[b]))) b = i; sw(b, high(q.to)); } }
    return d;
  };
  // 這一局用過的牌收回來：照收牌的順序記著（誰看過）
  P.collect = function (t) {
    const x = t.cx, k = t.g.kind, l = []; x.known = null; if (k === 'jack') { for (const s of t.sitting()) for (const h of s.hands) for (const c of h.c) l.push({ c, to: null }); for (const c of t.house) l.push({ c, to: null }); x.last = x.last.concat(l).slice(-30); return; }
    if (k !== 'holdem' && k !== 'thirteen') return; const show = k === 'thirteen' || t.res === 1; for (const c of (k === 'holdem' ? t.board : [])) l.push({ c, to: null }); for (const s of t.play) for (const c of s.cards || []) l.push({ c, to: show && !s.fold ? null : s.p }); const seen = new Set(); x.last = l.filter((q) => q.c < 52 && !seen.has(q.c) && seen.add(q.c)).slice(-20); x.top = null;
  };

  // ------------------------------------------------------------------ 桌子的樣子：多出來的只有「看得到的摺痕」（大家都看得到）和本人才知道的事（x）
  P.see = function (t, p, v) {
    const x = t.cx, k = t.g.kind, o = {}; if (!x || !t.seatOf(p)) return v; if (k === 'spots' || k === 'chain' || k === 'last' || k === 'bluff') { this.seeWheel(t, p, v, o); this.seeDice(t, p, v, o); if (Object.keys(o).length) v.x = o; return v; }
    const cr = [], mine = (c) => x.marks.get(c) === p || (x.known && x.known.by === p && x.known.s.has(c)), right = this.right(p, t);
    if (k === 'jack') { const h = t.house[1], open = t.phase === 'house' || t.phase === 'pay', top = t.shoe[t.shoe.length - 1]; if (h !== undefined && !open) { if (x.marks.has(h)) cr.push([-1, 1]); if (mine(h) || (x.saw && x.saw.by === p && x.saw.c === h)) o.hole = h % 52; } if (top !== undefined && (right || mine(top) || this.knack.peek(p))) o.top = top % 52; if (right && t.shoe.length) o.bot = t.shoe[0] % 52; if (x.known && x.known.by === p) { const l = []; for (let i = t.shoe.length - 1; i >= 0 && x.known.s.has(t.shoe[i]); i--) l.push(t.shoe[i] % 52); if (l.length) o.next = l; } }
    else {
      if (t.busy) for (const s of t.play) { if (s.p === p || !s.cards || s.fold) continue; const l = []; s.cards.forEach((c, i) => { if (x.marks.has(c)) cr.push([s.i, i]); if (mine(c)) l.push(k === 'holdem' ? [i, c] : c); }); if (l.length) (o.c = o.c || []).push([s.i, l]); }
      if (k === 'holdem' && t.busy && x.known && x.known.by === p && t.board.length < 5 && t.deckLeft) { const c = t.deckLeft[t.deckLeft.length - 5 + t.board.length]; if (x.known.s.has(c)) o.river = c; } if (!t.busy && (right || this.knack.peek(p))) { const d = this.top(t); o.top = d[51]; if (right) o.bot = d[0]; }
    }
    if (x.plan && x.plan.by === p && x.plan.acts.length) o.plan = x.plan.acts.map((q) => X.byId[q.id].i); if (right) o.deal = 1; if (cr.length) v.cr = cr; if (Object.keys(o).length) v.x = o; return v;
  };
};
