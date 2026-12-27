'use strict';
/*
 * PIXEL ARENA - 賭場的賭桌（V0.56 第 6 批；規則和賠率在 shared/gamble.js，賭桌的位置在 shared/casino.js 的 tables／machines）
 *
 * Pit 管全部的桌子、老虎機、賽馬。對莊家的桌子在這個檔；玩家對賭的（接龍、淘汰、吹牛、十三張、德州）在 server/gambleplay.js；夢魘怎麼賭在 server/patrons.js。
 * 結果全部在這裡用亂數產生（有 crypto 就用 crypto，猜不到下一個），瀏覽器只送「我要押哪裡、押多少、要不要牌」。每一個數字都重新檢查：是不是整數、夠不夠最低、超不超過等級上限、籌碼夠不夠、現在能不能做。
 *
 * 下注的籌碼當場扣掉，放在桌上（bets／paid）；結算才加回來。離開座位：還沒開始的那一局退回，已經開始的留在桌上打完（要做決定的時候照最保守的做）。斷線的人一樣處理，房間把他移除了就算棄掉。
 * 夢魘走一模一樣的路：看 view() 給的東西（只有自己的牌和公開的資訊）、送一模一樣的訊息進 act()。
 *
 * 協定（瀏覽器 → 伺服器，socket 'z'）：['g', 動作, 參數…]
 *   'up' 離開座位   'b' 第幾格 多少 下注（黑傑克：'b' 0 多少）   'x' 收回這一局的押注   'r' 重複上一局   'k' 不用等了
 *   'h' 要牌 's' 停牌 'd' 加倍 'p' 分牌（黑傑克）   'join' 1／0 要不要加入下一局   'stake' 多少（自己開桌）   'ask' 邀請附近的人   'lock' 1／0 只讓邀請的人坐   'who' 第幾位 指定荷官
 *   'roll' 擲   'bid' 幾個 幾點、'open' 不信（吹牛）   'set' [13 張的順序]、'auto'、'ok'（十三張）   'fold'、'call'、'raise' 加到多少、'all'、'tell' 哪一種小動作（德州）
 *   'spin' 多少（老虎機）   'race' 第幾格 多少（賽馬，在投注櫃檯旁邊才行）
 *   出千、抓千是另一種訊息 ['h', …]，寫在 server/cheat.js 開頭（V0.57）
 * 協定（伺服器 → 瀏覽器）：
 *   快照 gt = 自己那一桌的樣子（有變才送；離開送 0），欄位見各個 view()；gm = 自己那一台老虎機；hr = 賽馬（有變才送）
 *   事件 ['GR', 第幾桌, 結果] 荷官報結果（附近的人都聽得到）   ['GW', 玩家, x, y, 淨贏多少, 0 一般／1 大獎／2 頭獎]   ['GX', 玩家, 代號, 數字] 只給本人的一句話（WHY）
 *        ['GI', 給誰, 誰邀的, 第幾桌, 一份多少] 邀請   ['GJ', 玩家, 第幾桌, 第幾個位子] 坐下   ['GZ', 玩家, 編號, 三個符號, 倍數, 有沒有頓一下] 老虎機（附近的人看得到轉輪）
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const { sandPower } = require('../shared/nook.js');
const CFG = require('../shared/config.js');
const { RULES, GAMES } = G;

const CR = typeof globalThis !== 'undefined' && globalThis.crypto && globalThis.crypto.getRandomValues ? globalThis.crypto : null, POOL = new Uint32Array(256); let at = 256;
function random() { if (!CR) return Math.random(); if (at >= 256) { CR.getRandomValues(POOL); at = 0; } return POOL[at++] / 4294967296; }

const WHY = { poor: 1, cap: 2, min: 3, full: 4, rank: 5, late: 6, locked: 7, illegal: 8, guest: 9, busy: 10, left: 11, need: 12, invited: 13, off: 14, tip: 15 };
const int = (v) => Number.isInteger(v) && v >= 0 && v <= 1e12;

// ================================================================== 一張桌子
class Table {
  constructor(pit, d) { this.pit = pit; this.d = d; this.g = GAMES[d.game]; this.seats = Array(d.seats.length).fill(null); this.ver = 1; this.phase = 'idle'; this.until = 0; this.round = 0; this.min = d.min || this.g.min; this.hist = []; this.dealer = 0; }
  get rnd() { return this.pit.rnd; }
  get now() { return this.pit.room.time; }
  // 坐著的人（中途離開但這一局還沒打完的 away 也在座位上）
  *sitting() { for (const s of this.seats) if (s) yield s; }
  seatOf(p) { for (const s of this.seats) if (s && s.p === p) return s; return null; }
  get people() { let n = 0; for (const s of this.seats) if (s && !s.away) n++; return n; }
  get humans() { let n = 0; for (const s of this.seats) if (s && !s.away && !s.p.gst) n++; return n; }
  set(phase, sec) { this.phase = phase; this.until = sec === undefined ? Infinity : this.now + sec; this.ver++; }
  changed() { this.ver++; }
  // 找離 (x, y) 最近的空位
  free(x, y) { let b = -1, bd = 1e9; for (let i = 0; i < this.seats.length; i++) { if (this.seats[i]) continue; const q = this.d.seats[i], d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; b = i; } } return b; }
  sit(p, i) { this.seats[i] = this.fresh(p, i); this.ver++; this.onSit(this.seats[i]); }
  fresh(p, i) { return { p, i, away: false }; }
  onSit() {}
  // 離開：這一局還有東西在桌上就先標記 away，打完才空出來
  leave(p) { const s = this.seatOf(p); if (!s) return; if (this.live(s)) s.away = true; else this.seats[s.i] = null; this.ver++; this.onLeave(s); }
  onLeave() {}
  live() { return false; }
  sweep() { for (let i = 0; i < this.seats.length; i++) if (this.seats[i] && this.seats[i].away && !this.live(this.seats[i])) this.seats[i] = null; }
  // 這個人已經不在房間裡
  gone(p) { return this.pit.room.byId.get(p.id) !== p; }
  // 不會自己操作的人：離開座位、斷線、不在房間了
  idle(s) { return s.away || s.head || s.p.gone || this.gone(s.p); }
  left() { return this.until === Infinity ? 0 : Math.max(0, Math.round((this.until - this.now) * 10) / 10); }
  base(p) { const s = this.seatOf(p); return { i: this.d.i, g: this.g.id, ph: this.phase, u: this.left(), n: this.round, me: s ? s.i : -1, min: this.min, dl: this.dealer || undefined }; }
  view(p) { return this.base(p); }
  act() { return false; }
  tick() {}
  // 還能再押多少：等級上限減掉這一局已經押的，和身上的籌碼取小的
  room4(p, used) { const s = p.cz; return Math.max(0, Math.min(G.cap(s.lv) - used, s.chips)); }
}

// ================================================================== 押格子：下注倒數 → 開獎 → 賠
class SpotTable extends Table {
  constructor(pit, d) { super(pit, d); this.bets = new Map(); this.out = null; }
  onSit() { if (this.phase === 'idle') this.open(); }
  open() { this.bets.clear(); this.out = null; this.round++; for (const s of this.sitting()) { s.ok = false; s.won = 0; } this.set('bet', this.g.bet || RULES.bet); }
  mine(p) { let b = this.bets.get(p); if (!b) this.bets.set(p, b = { m: new Map(), total: 0 }); return b; }
  live(s) { return this.phase === 'spin' && this.bets.has(s.p); }
  onLeave(s) { if (this.phase === 'bet' && !s.p.cz.cut) this.refund(s.p); }      // cut：斷線的人保留原注
  refund(p) { const b = this.bets.get(p); if (!b) return; this.pit.give(p, b.total); this.bets.delete(p); this.ver++; }
  put(p, spot, n) {
    const P = this.pit, b = this.bets.get(p), had = b ? b.total : 0; if (this.phase !== 'bet') return P.tell(p, WHY.late);
    if (!int(spot) || spot >= this.g.spots.length || !int(n) || n < 1) return false; const on = b ? b.m.get(spot) || 0 : 0;
    if (on + n < this.min) return P.tell(p, WHY.min, this.min); if (had + n > G.cap(p.cz.lv)) return P.tell(p, WHY.cap, G.cap(p.cz.lv)); if (n > p.cz.chips) return P.tell(p, WHY.poor, n);
    P.take(p, n); const q = this.mine(p); q.m.set(spot, on + n); q.total += n; this.ver++; return true;
  }
  act(p, d) {
    const s = this.seatOf(p); if (!s) return false;
    if (d[0] === 'b') return this.put(p, d[1], d[2]);
    if (d[0] === 'x') { if (this.phase !== 'bet') return this.pit.tell(p, WHY.late); this.refund(p); s.ok = false; return true; }
    if (d[0] === 'r') { const l = p.cz.last && p.cz.last[this.g.id]; if (!l) return false; if (this.phase !== 'bet') return this.pit.tell(p, WHY.late); const need = l.reduce((a, q) => a + q[1], 0); if (need > this.room4(p, (this.bets.get(p) || { total: 0 }).total)) return this.pit.tell(p, need > p.cz.chips ? WHY.poor : WHY.cap, need > p.cz.chips ? need : G.cap(p.cz.lv)); for (const q of l) if (!this.put(p, q[0], q[1])) return false; return true; }
    if (d[0] === 'k') { if (this.phase === 'bet' && this.bets.has(p)) { s.ok = true; this.ver++; } return true; }
    return false;
  }
  tick(now) {
    if (this.phase === 'idle') return;
    if (this.phase === 'bet') {
      if (!this.people && !this.bets.size) { this.phase = 'idle'; this.ver++; return; }
      if (now < this.until && this.bets.size) { let all = true; for (const s of this.sitting()) if (!this.idle(s) && !s.p.gst && !s.ok) all = false; if (all && this.humans && this.until - now > 1) { this.until = now + 1; this.ver++; } }      // 每個人都說好了：不用等到時間到
      if (now < this.until) return; for (const p of [...this.bets.keys()]) if (this.gone(p)) this.bets.delete(p); if (!this.bets.size) { this.open(); return; }
      this.out = this.pit.fate(this, this.g.draw(this.rnd)); this.set('spin', this.g.spin); if (!this.g.dice) this.pit.call(this, -1); return;      // −1 = 轉盤開始轉
    }
    if (now < this.until) return; if (this.phase === 'spin') { this.pay(); this.set('pay', this.g.id === 'mini' ? 1.8 : 3); return; } this.sweep(); if (this.people) this.open(); else { this.phase = 'idle'; this.bets.clear(); this.ver++; }
  }
  pay() {
    const g = this.g; this.hist.unshift(this.out); if (this.hist.length > 12) this.hist.pop(); this.pit.call(this, this.out);
    for (const [p, b] of this.bets) { let back = 0; for (const [i, n] of b.m) back += Math.floor(n * g.back(i, this.out)); const s = this.seatOf(p); if (s) s.won = back; p.cz.last = p.cz.last || {}; p.cz.last[g.id] = [...b.m]; this.pit.settle(p, b.total, back, G.risk(g, b.m), { game: g.id, bets: b.m }); }
  }
  view(p) {
    const v = this.base(p), b = this.bets.get(p), o = new Map(), s = this.seatOf(p); for (const [q, e] of this.bets) if (q !== p) for (const [i, n] of e.m) o.set(i, (o.get(i) || 0) + n);
    if (b) v.b = [...b.m]; if (o.size) v.o = [...o]; if (this.phase !== 'bet' && this.out !== null) v.r = this.out; if (this.hist.length) v.h = this.hist; if (this.phase === 'pay' && s && this.bets.has(p)) v.w = s.won; if (s && s.ok) v.ok = 1; v.s = [...this.sitting()].map((q) => [q.i, q.p.id, (this.bets.get(q.p) || { total: 0 }).total]); return v;
  }
}

// ================================================================== 黑傑克
class JackTable extends Table {
  constructor(pit, d) { super(pit, d); this.shoe = []; this.house = []; this.turn = -1; this.hand = 0; this.spin = 0; }
  fresh(p, i) { return { p, i, away: false, bet: 0, hands: [], won: 0 }; }
  onSit() { if (this.phase === 'idle') this.open(); }
  open() { this.round++; this.house = []; this.turn = -1; for (const s of this.sitting()) { s.bet = 0; s.hands = []; s.won = 0; s.ok = false; } this.set('bet', RULES.bet); }
  live(s) { return s.hands.length > 0 && this.phase !== 'pay'; }
  onLeave(s) { if (this.phase === 'bet' && s.bet && s.p.cz.cut) s.away = true, this.seats[s.i] = s; else if (this.phase === 'bet' && s.bet) { this.pit.give(s.p, s.bet); s.bet = 0; } }
  // 牌靴裡每一張都有自己的編號（第幾副 × 52 + 牌）：摺過的牌認得出來（V0.57）。to = 發給誰（null = 莊家）
  fill() { this.shoe = G.shuffle(Array.from({ length: 52 * this.g.decks }, (_, i) => i), this.rnd); this.cx.known = null; }
  draw(to) { if (!this.shoe.length) this.fill(); return this.pit.cheat.pull(this, to || null); }
  act(p, d) {
    const s = this.seatOf(p), P = this.pit; if (!s) return false;
    if (d[0] === 'b') { if (this.phase !== 'bet') return P.tell(p, WHY.late); const n = d[2]; if (!int(n) || n < 1) return false; if (s.bet + n < this.min) return P.tell(p, WHY.min, this.min); if (s.bet + n > G.cap(p.cz.lv)) return P.tell(p, WHY.cap, G.cap(p.cz.lv)); if (n > p.cz.chips) return P.tell(p, WHY.poor, n); P.take(p, n); s.bet += n; this.ver++; return true; }
    if (d[0] === 'x') { if (this.phase !== 'bet') return P.tell(p, WHY.late); P.give(p, s.bet); s.bet = 0; s.ok = false; this.ver++; return true; }
    if (d[0] === 'r') { const n = p.cz.last && p.cz.last.jack; return n && !s.bet ? this.act(p, ['b', 0, Math.min(n, this.room4(p, 0))]) : false; }
    if (d[0] === 'k') { if (this.phase === 'bet' && s.bet) { s.ok = true; this.ver++; } return true; }
    if (this.phase !== 'play' || this.turn !== s.i || 'hsdp'.indexOf(d[0]) < 0) return false; return this.move(s, d[0]);
  }
  // 這一手可以做什麼：要牌、停牌永遠可以；加倍和分牌要前兩張、籌碼夠
  can(s) { const h = s.hands[this.hand], n = s.p.cz.chips, two = h && h.c.length === 2; return { d: two && !h.aces && n >= h.bet, p: two && !h.aces && s.hands.length < 4 && G.jackOf(h.c[0]) === G.jackOf(h.c[1]) && n >= h.bet }; }
  move(s, a) {
    const h = s.hands[this.hand], can = this.can(s), P = this.pit; if (!h || h.end) return false;
    if (a === 'h') { h.c.push(this.draw(s.p)); if (G.points(h.c).n >= 21) h.end = 1; } else if (a === 's') h.end = 1;
    else if (a === 'd') { if (!can.d) return false; P.take(s.p, h.bet); h.bet *= 2; h.two = 1; h.c.push(this.draw(s.p)); h.end = 1; }
    else { if (!can.p) return false; P.take(s.p, h.bet); const aces = G.jackOf(h.c[0]) === 11, k = { c: [h.c.pop()], bet: h.bet, split: 1 }; h.split = 1; h.c.push(this.draw(s.p)); k.c.push(this.draw(s.p)); if (aces) { h.aces = k.aces = 1; h.end = k.end = 1; } else { if (G.points(h.c).n === 21) h.end = 1; if (G.points(k.c).n === 21) k.end = 1; } s.hands.splice(this.hand + 1, 0, k); }
    this.ver++; if (h.end) this.next(); else this.until = this.now + RULES.think; return true;
  }
  next() {
    for (let i = this.turn < 0 ? 0 : this.turn; i < this.seats.length; i++) { const s = this.seats[i]; if (!s) continue; for (let k = 0; k < s.hands.length; k++) if (!s.hands[k].end) { this.turn = i; this.hand = k; this.set('play', this.idle(s) ? 0.8 : RULES.think); return; } }
    this.finish();
  }
  deal() {
    if (this.shoe.length < 78) this.fill(); const L = [...this.sitting()].filter((s) => s.bet > 0 && !this.gone(s.p)); if (!L.length) { this.open(); return; }
    for (const s of L) { s.hands = [{ c: [], bet: s.bet }]; s.hands[0].c.push(this.draw(s.p)); s.hands[0].c.push(this.draw(s.p)); s.p.cz.last = s.p.cz.last || {}; s.p.cz.last.jack = s.bet; } this.house = [this.draw(null)]; this.house.push(this.draw(null));
    const up = G.jackOf(this.house[0]), nat = (up >= 10) && G.isJack(this.house); for (const s of L) if (nat || G.isJack(s.hands[0].c)) s.hands[0].end = 1; this.turn = -1; this.set('deal', 0.8 + L.length * 0.35);
  }
  // 莊家補牌：還有人沒爆、也不是全部黑傑克才需要
  finish() { const L = []; for (const s of this.sitting()) for (const h of s.hands) L.push(h); if (L.some((h) => G.points(h.c).n <= 21 && !(G.isJack(h.c) && !h.split))) while (G.dealerHits(this.house)) this.house.push(this.draw(null)); this.turn = -1; this.set('house', 1.2 + (this.house.length - 2) * 0.75); }
  pay() {
    const D = G.points(this.house).n, nat = G.isJack(this.house);
    for (const s of this.sitting()) { if (!s.hands.length) continue; let paid = 0, back = 0; for (const h of s.hands) { const n = G.points(h.c).n, bj = G.isJack(h.c) && !h.split, r = n > 21 ? 0 : bj ? (nat ? 1 : 2.5) : nat ? 0 : D > 21 || n > D ? 2 : n === D ? 1 : 0; h.r = r; paid += h.bet; back += Math.floor(h.bet * r); } s.won = back; this.pit.settle(s.p, paid, back, paid, { game: 'jack' }); }
    this.pit.call(this, [D, nat ? 1 : 0]); this.pit.cheat.collect(this);
  }
  tick(now) {
    if (this.phase === 'idle') return;
    if (this.phase === 'bet') { if (!this.people) { let any = false; for (const s of this.sitting()) if (s.bet) any = true; if (!any) { this.sweep(); this.phase = 'idle'; this.ver++; return; } } if (now < this.until) { let all = true, n = 0; for (const s of this.sitting()) { if (s.bet) n++; if (!this.idle(s) && !s.p.gst && !s.ok) all = false; } if (n && all && this.humans && this.until - now > 1) { this.until = now + 1; this.ver++; } } if (now >= this.until) this.deal(); return; }
    if (now < this.until) { if (this.phase === 'play') { const s = this.seats[this.turn]; if (s && this.idle(s) && this.until - now > 0.9) this.until = now + 0.8; } return; }
    if (this.phase === 'deal') { this.next(); return; } if (this.phase === 'play') { const s = this.seats[this.turn]; if (s && s.hands[this.hand] && !s.hands[this.hand].end) this.move(s, 's'); else this.next(); return; }
    if (this.phase === 'house') { this.pay(); this.set('pay', 3.6); return; } for (const s of this.sitting()) s.hands = s.away ? [] : s.hands; this.sweep(); if (this.people) this.open(); else { this.phase = 'idle'; this.ver++; }
  }
  view(p) {
    const v = this.base(p), s = this.seatOf(p), open = this.phase === 'house' || this.phase === 'pay'; v.d = this.house.map((c, i) => (i === 1 && !open ? -1 : c % 52)); if (this.phase === 'deal') v.new = 1;
    v.s = [...this.sitting()].map((q) => [q.i, q.p.id, q.bet, q.hands.map((h) => [h.c.map((c) => c % 52), h.bet, h.end ? 1 : 0, h.r === undefined ? -1 : h.r, h.split ? 1 : 0])]); if (this.phase === 'play') { v.t = this.turn; v.k = this.hand; if (s && s.i === this.turn) { const c = this.can(s); v.can = (c.d ? 1 : 0) + (c.p ? 2 : 0); } } if (this.phase === 'pay' && s && s.hands.length) v.w = s.won; if (s && s.ok) v.ok = 1; return v;
  }
}

// ================================================================== 賽馬
class RaceTable extends Table {
  constructor(pit, d) { super(pit, d); this.phase = 'open'; this.n = 0; this.startAt = G.RACE.first; this.bets = new Map(); this.R = null; this.last = null; this.boost = null; this.jockey = null; this.make(); }
  make() {
    this.n++; this.hs = G.stable(this.rnd); this.form = this.hs.map(() => G.formOf(this.rnd)); this.jockey = null; this.boost = null; this.odds = G.raceOdds(this.hs); this.R = null; this.bets.clear(); this.phase = 'open';
    // 看得出來的樣子：六成準，其他的時候看起來隨便
    this.look = this.form.map((f) => (this.rnd() < 0.6 ? f : G.formOf(this.rnd))); this.ver++; if (this.pit.cheat) this.pit.cheat.newRace();
  }
  spots() { return G.RACE_SPOTS; }
  // 押一格。同一場可以分好幾次押，全部加起來不超過等級上限
  put(p, spot, n) {
    const P = this.pit, b = this.bets.get(p), had = b ? b.total : 0; if (this.phase !== 'open' || this.now > this.startAt - G.RACE.shut) return P.tell(p, WHY.late); if (this.jockey && this.jockey.p === p) return P.tell(p, WHY.busy);
    if (!int(spot) || spot >= G.RACE_SPOTS || !int(n) || n < 1) return false; const on = b ? b.m.get(spot) || 0 : 0; if (on + n < this.min) return P.tell(p, WHY.min, this.min); if (had + n > G.cap(p.cz.lv)) return P.tell(p, WHY.cap, G.cap(p.cz.lv)); if (n > p.cz.chips) return P.tell(p, WHY.poor, n);
    P.take(p, n); if (!b) this.bets.set(p, { m: new Map(), due: new Map(), total: 0 }); const q = this.bets.get(p); q.m.set(spot, on + n); q.due.set(spot, (q.due.get(spot) || 0) + Math.floor(n * this.odds[spot])); q.total += n; p.cz.raceVer = 0; return true;      // due：照下注那一刻的賠率
  }
  clear(p) { const b = this.bets.get(p); if (!b || this.phase !== 'open' || this.now > this.startAt - G.RACE.shut) return this.pit.tell(p, WHY.late); this.pit.give(p, b.total - this.pit.cheat.unbet(p, b.total)); this.bets.delete(p); p.cz.raceVer = 0; return true; }      // V0.57：正在誤導賠率的人要付手續費
  // 杜拉罕下場騎一匹：那一匹的強度變高（賠率跟著改），這一場他不能下注
  mount(p) {
    if (this.phase !== 'open' || this.jockey || p.chr.id !== 'dullahan' || this.pit.cheat.knack.grounded(p) || this.now > this.startAt - G.RACE.shut || this.now < this.startAt - 60) return false; if (this.bets.has(p)) this.clear(p); let k = 0; for (let i = 1; i < 6; i++) if (G.power(this.hs[i], 0) < G.power(this.hs[k], 0)) k = i;      // 騎最不被看好的那一匹，比較公平
    this.jockey = { p, k, hit: 0, tries: 0 }; this.boost = this.hs.map((_, i) => (i === k ? 1 + (G.RACE.rider - 1) / 2 : 1)); this.pit.cheat.requote(); this.pit.ride(p, k, true); this.ver++; return true;
  }
  // 騎在馬上按 F：在前兩圈每 6 秒一次的節奏點附近按最有用
  spur(p) { const J = this.jockey; if (!J || J.p !== p || this.phase !== 'run') return false; const t = this.now - this.startAt; if (t > G.RACE.turn - 1 || t < 2) return true; const beat = Math.floor((t - 2) / 6), off = Math.abs(((t - 2) % 6) - 3); if (J.beat === beat) return true; J.beat = beat; J.tries++; const good = off < 0.45 ? 1 : off < 1 ? 0.5 : 0; J.hit += good; this.pit.room.events.push(['GX', p.id, WHY.tip, good ? (good === 1 ? 2 : 1) : 0]); return true; }
  tick(now) {
    if (this.phase === 'open') {
      if (now < this.startAt) return; if (this.jockey && (this.gone(this.jockey.p) || !this.jockey.p.alive)) { this.jockey = null; this.boost = null; }
      this.phase = 'run'; this.R = { seed: Math.floor(this.rnd() * 4294967296), hs: this.hs, order: null, seed2: 0 }; this.ver++; this.pit.room.events.push(['GB', this.n]); return;
    }
    const t = now - this.startAt; if (!this.R.order && t >= G.RACE.turn) {                    // 剩最後一圈：抽名次
      const J = this.jockey, w = this.hs.map((h, i) => G.power(h, this.form[i]) * (J && J.k === i ? 1 + (G.RACE.rider - 1) * Math.min(1, J.hit / 3) : 1) * this.pit.cheat.drive(i) * sandPower(h, this.pit.casino.nook.sand));      // V0.58：沙地越亂，耐力好的越佔便宜
      this.R.order = this.pit.fate(this, G.finishOrder(w, this.rnd)); this.R.seed2 = Math.floor(this.rnd() * 4294967296); this.ver++;
    }
    if (this.phase === 'run' && t >= G.RACE.run + 1) {
      const o = this.R.order; this.last = [this.n, o.slice(0, 3), this.hs.map((h) => h[0])]; this.phase = 'done'; this.doneAt = now + 12; this.pit.casino.nook.raced(); this.pit.call(this, o.slice(0, 2)); if (this.jockey) { this.pit.ride(this.jockey.p, -1, false); if (o[0] === this.jockey.k) this.pit.casino.mood(this.jockey.p, 1); }
      for (const [p, b] of this.bets) { if (this.gone(p)) continue; let back = 0; for (const [i, n] of b.due) if (G.raceHit(i, o)) back += n; this.pit.settle(p, b.total, back, G.raceRisk(this.hs, this.odds, b.m, this.boost), { game: 'race' }); p.cz.raceWon = [this.n, b.total, back]; p.cz.raceVer = 0; } this.ver++; return;
    }
    if (this.phase === 'done' && now >= this.doneAt) { this.startAt += G.RACE.every; this.make(); }
  }
  // 大家都看得到的：第幾場、六匹馬、賠率、還有幾秒開跑（負的 = 已經跑了幾秒）、樣子、種子、名次；自己押了什麼
  view(p) {
    const s = p.cz, b = this.bets.get(p), R = this.R, v = { n: this.n, h: this.hs, o: this.odds, u: Math.round((this.startAt - this.now) * 100) / 100, l: this.look }; if (R) { v.r = [R.seed]; if (R.order) v.r.push(R.order, R.seed2); } if (this.last) v.p = this.last; if (this.jockey) v.j = [this.jockey.k, this.jockey.p.id]; if (b) v.b = [...b.m].map((q) => [q[0], q[1], b.due.get(q[0])]); if (s.raceWon && s.raceWon[0] === this.n) v.w = s.raceWon; if (s.tips && s.tips.n === this.n) v.t = [...s.tips.m]; return v;
  }
}

// ================================================================== 整個賭場的賭局
class Pit {
  constructor(casino) {
    this.casino = casino; this.room = casino.room; this.rnd = random; this.level = 1; this.sleight = null;
    const V = require('./gambleplay.js').make(Table, { WHY, int }), KIND = { spots: SpotTable, jack: JackTable, race: RaceTable, chain: V.ChainTable, last: V.LastTable, bluff: V.BluffTable, thirteen: V.ThirteenTable, holdem: V.HoldemTable };
    this.tables = C.tables.map((d) => new KIND[GAMES[d.game].kind](this, d)); this.race = this.tables.find((t) => t.g.kind === 'race'); this.ring = new Map(); this.lastWin = {}; this.gift = []; this.patrons = new (require('./patrons.js').Patrons)(this); this.cheat = new (require('./cheat.js').Sleight)(this);
  }

  // ------------------------------------------------------------------ 籌碼
  take(p, n) { p.cz.chips -= n; p.cz.ver = 0; }
  give(p, n) { if (!n) return; p.cz.chips += n; p.cz.ver = 0; }
  tell(p, code, n) { if (!p.gst) this.room.events.push(['GX', p.id, code, n === undefined || n === Infinity ? 0 : n]); return false; }
  /*
   * 出千的接口：開獎的結果都從這裡經過。this.sleight =（桌子, 結果）→ 結果，由 server/cheat.js 接上（V0.57）；沒有人動手腳的時候原樣送回來。
   */
  fate(t, out) { return this.sleight ? this.sleight(t, out) : out; }
  // 一局結束：把籌碼加回去、記信用、贏了讓籌碼飛過來；o = { game, bets }
  settle(p, paid, back, credit, o) {
    if (this.gone(p)) return; const s = p.cz, net = back - paid; this.give(p, back); this.cheat.settled(p, paid, net); s.turn = (s.turn || 0) + paid; if (credit > 0) this.casino.credit(p, credit);
    s.run = net > 0 ? Math.max(1, (s.run || 0) + 1) : net < 0 ? Math.min(-1, (s.run || 0) - 1) : s.run || 0; s.swing = (s.swing || 0) + net; if (net < 0) this.casino.nook.fell(p, paid); if (p.gst) this.patrons.result(p, net, o);
    if (net > 0) { const top = G.cap(s.lv), big = net >= paid * 100 || (net >= paid * 30 && net >= 500) ? 2 : (net >= paid * 7 && net >= 40) || (top < Infinity && net >= top * 0.9 && net >= 100) ? 1 : 0; this.room.events.push(['GW', p.id, Math.round(p.x), Math.round(p.y), net, big]); this.lastWin[o.game] = { p, bets: o.bets || null, t: this.room.time }; if (big) this.casino.nook.heard(big > 1 ? 'jackpot' : 'big', null); if (big && !p.gst) this.casino.mood(p, 1); }
  }
  gone(p) { return this.room.byId.get(p.id) !== p; }
  // 荷官報結果
  call(t, out) { this.room.events.push(['GR', t.d.i, out]); }

  // ------------------------------------------------------------------ 坐下、離開
  sit(p, d) {
    const s = p.cz, t = this.tables[d.i]; if (s.seat || s.mach) return false; if (s.lv < 1) return this.tell(p, WHY.guest); if (s.lv < d.lv) return this.tell(p, WHY.rank, d.lv);
    if (!this.casino.nook.maySit(p, d)) return false; if (t.locked && !t.asked.has(p.id)) return this.tell(p, WHY.locked); const no = this.cheat.barred(p, d); if (no) { if (!p.gst) this.room.events.push(['GC', p.id, 15, Math.max(0, no)]); return false; } const old = t.seatOf(p); if (old) { old.away = false; old.head = false; s.seat = { t, i: old.i }; this.place(p, d.seats[old.i]); t.ver++; return true; }      // 剛離開、那一局還沒打完：坐回原本的位子
    const i = t.free(p.x, p.y); if (i < 0) { if (!p.gst && this.patrons && this.patrons.yield(t)) return this.sit(p, d); return this.tell(p, WHY.full); }
    s.seat = { t, i }; t.sit(p, i); this.place(p, d.seats[i]); this.room.events.push(['GJ', p.id, d.i, i]); s.seatVer = 0; return true;
  }
  place(p, q) { p.x = q.x; p.y = q.y; p.kvx = p.kvy = 0; p.aim = q.dir * Math.PI / 4; p.hFrom = this.room.tick; }
  up(p, cut) { const s = p.cz; s.cut = !!cut; if (s.seat) { const t = s.seat.t; t.leave(p); s.seat = null; s.gtOff = true; this.cheat.left(p, t); } if (s.mach) this.quit(p); return true; }

  // ------------------------------------------------------------------ 老虎機。每台機器記每個人在上面淨贏多少；坐下時暗中決定一個 480～510 的數字
  machine(p, m) {
    const s = p.cz; if (s.seat || s.mach) return false; if (s.lv < 1) return this.tell(p, WHY.guest); const who = this.ring.get(m.id); if (who && who !== p) { if (who.gst && !p.gst) this.up(who); else return this.tell(p, WHY.full); }
    const R = RULES.rig, q = s.slots.get(m.id) || { net: 0, rig: false }; q.at = R.from + G.pick(this.rnd, R.to - R.from + 1); if (q.net >= q.at) q.rig = true; s.slots.set(m.id, q); this.ring.set(m.id, p); s.mach = { m, q, until: 0, res: null, n: 0 }; this.place(p, m); this.room.events.push(['GJ', p.id, -1, m.id]); s.seatVer = 0; return true;
  }
  quit(p) {
    const s = p.cz, M = s.mach; if (!M) return; if (M.res) this.reel(p, M); this.ring.delete(M.m.id); s.mach = null; s.gtOff = true; const R = RULES.rig;
    // 贏到讓機器不高興、又全身而退：算「贏走一台」。連續三台，接下來 15 分鐘每一台都做局
    if (M.n) { if (M.q.net >= R.from) { s.away3 = (s.away3 || 0) + 1; if (s.away3 >= R.streak) { s.allRig = this.room.time + R.all; s.away3 = 0; } } else s.away3 = 0; }
  }
  rigged(p, q) { return q.rig || this.room.time < (p.cz.allRig || 0); }
  spin(p, n) {
    const s = p.cz, M = s.mach; if (!M || GAMES.slots.stakes.indexOf(n) < 0) return false; if (this.room.time < M.until) return true; if (n > G.cap(s.lv)) return this.tell(p, WHY.cap, G.cap(s.lv)); if (n > s.chips) return this.tell(p, WHY.poor, n);
    const rig = this.rigged(p, M.q), r = this.fate(M, rig ? G.slotRig(this.rnd) : G.slotSpin(this.rnd)), k = G.slotBack(r); this.take(p, n); M.q.net -= n; M.n++; M.res = { r, k, n, rig }; M.until = this.room.time + (rig ? 2.9 : 2.3); s.seatVer = 0;
    if (rig) { s.rigged = (s.rigged || 0) + 1; M.rigN = (M.rigN || 0) + 1; if (M.rigN % RULES.rig.drink === 0) this.gift.push({ p, at: M.until + 0.4 }); if (M.rigN === 2) this.casino.law.loom(p); }
    this.room.events.push(['GZ', p.id, M.m.id, r, k, rig ? 1 : 0]); return true;
  }
  // 轉輪停下來：發錢。淨贏到了那個數字，這一把照常給；下一把才開始做局。輸回到零就恢復正常、重新決定數字
  reel(p, M) {
    const e = M.res, back = e.k * e.n, q = M.q; M.res = null; q.net += back; this.settle(p, e.n, back, e.n, { game: 'slots' }); if (e.k >= 200) this.casino.bell(p);
    if (!q.rig && q.net >= q.at) q.rig = true; else if (q.rig && q.net <= 0) { q.rig = false; q.at = RULES.rig.from + G.pick(this.rnd, RULES.rig.to - RULES.rig.from + 1); } p.cz.seatVer = 0;
  }

  // ------------------------------------------------------------------ 訊息：['g', 動作, 參數…]
  act(p, d) {
    const s = p.cz; if (typeof d[1] !== 'string' || d.length > 4 || s.held || s.jail || s.out || !p.alive) return false; const a = d.slice(1);
    if (a[0] === 'up') return this.up(p);
    if (a[0] === 'spin') return this.spin(p, a[1]);
    if (a[0] === 'race') { if (s.lv < this.race.d.lv) return this.tell(p, WHY.rank, this.race.d.lv); const A = C.areaAt(p.x, p.y); if (!A || A.id !== 'track') return false; return a[1] === -1 ? this.race.clear(p) : this.race.put(p, a[1], a[2]); }
    if (!s.seat) return false; const t = s.seat.t; if (a[0] === 'who') { if (s.lv < RULES.dealer.lv || !int(a[1]) || a[1] > 5) return false; t.dealer = a[1]; t.ver++; return true; }
    return t.act(p, a);
  }

  ride(p, k, on) { this.casino.riding(p, k, on); }

  // 每個 tick
  tick(now) {
    const T = this.race; if (T.jockey && T.R && !this.gone(T.jockey.p) && T.jockey.p.cz.ride) { const q = C.steed(T.jockey.k, G.run(T.R, T.jockey.k, now - T.startAt), G.RACE.laps), p = T.jockey.p; p.x = q.x; p.y = q.y; p.aim = q.a; p.kvx = p.kvy = 0; } else if (T.jockey && T.jockey.p.cz && T.jockey.p.cz.ride) { const q = C.steed(T.jockey.k, 0, 3), p = T.jockey.p; p.x = q.x; p.y = q.y; p.aim = q.a; }
    for (const p of this.room.players.values()) { const s = p.cz; if (!s) continue; if (s.mach && s.mach.res && now >= s.mach.until) this.reel(p, s.mach); if ((s.seat || s.mach) && (!p.alive || s.held || s.jail || s.out || p.gone)) this.up(p); }
    for (const t of this.tables) t.tick(now);
    for (let i = this.gift.length - 1; i >= 0; i--) { const q = this.gift[i]; if (now < q.at) continue; this.gift.splice(i, 1); if (this.gone(q.p) || !q.p.alive) continue; this.room.heal(q.p, 10); this.room.events.push(['GF', q.p.id, Math.round(q.p.x), Math.round(q.p.y)]); }
    if (this.patrons) this.patrons.tick(now); this.cheat.tick(now);
  }
  // 有人離開房間：桌上的留給還在的人
  drop(p) { const s = p.cz; if (s) this.cheat.renew(p); if (s && s.mach) { this.ring.delete(s.mach.m.id); s.mach = null; } for (const t of this.tables) { const q = t.seatOf && t.seatOf(p); if (q) { q.away = true; t.ver++; } if (t.bets && t.phase === 'bet') t.bets.delete(p); } if (s) s.seat = null; }

  snap(p, msg) {
    const s = p.cz, t = s.seat && s.seat.t;
    if (t && s.seatVer !== t.ver) { msg.gt = this.view(t, p); s.seatVer = t.ver; s.gtOff = false; } else if (s.mach && s.seatVer === 0) { const M = s.mach; msg.gm = { i: M.m.id, r: M.res ? M.res.r : undefined, k: M.res ? M.res.k : undefined, u: M.res ? Math.max(0, Math.round((M.until - this.room.time) * 10) / 10) : 0, late: M.res && M.res.rig ? 1 : undefined, hot: this.rigged(p, M.q) ? 1 : undefined }; s.seatVer = 1; s.gtOff = false; } else if (s.gtOff && !t && !s.mach) { s.gtOff = false; msg.gt = 0; }
    if (s.raceVer !== this.race.ver) { s.raceVer = this.race.ver; msg.hr = this.view(this.race, p); }
    this.cheat.snap(p, msg);
  }
  // 桌子的樣子加上出千的那一部分（摺過的牌、只有本人知道的事）
  view(t, p) { const v = this.cheat.see(t, p, t.view(p)); if (t === this.race) { v.g = this.cheat.knack.glows(t); v.ga = this.cheat.knack.gazes(t); } else { const f = this.cheat.knack.faces(t); if (f) v.fc = f; } return v; }
}

module.exports = { Pit, WHY, random, Table, SpotTable, JackTable, RaceTable };
void CFG;
