'use strict';
/*
 * PIXEL ARENA - 賭場裡玩家對賭的桌子（V0.56 第 6 批）：接龍、淘汰、吹牛、十三張、德州撲克。總說明在 server/gamble.js，規則的計算在 shared/gamble.js。
 *
 * 共同的流程：wait 等人（按「加入」）→ ready 倒數幾秒 → 打 → show 看結果 → 回到 wait。
 *   人數不夠就請夢魘過來補（server/patrons.js 的 summon），真人想坐而位子滿了，夢魘會讓位。
 *   青金以上可以自己開桌：決定一份多少、邀請附近的人、只讓邀請的人坐。
 *   獎池抽 3%。每個人這一局放進去多少，就算多少信用。
 *   離開或斷線的人不會卡住大家：輪到他就自動擲、自動開、自動棄牌、自動排牌。
 */
const G = require('../shared/gamble.js');
const { RULES } = G;
const FILL = { chain: 4, last: 5, bluff: 3, thirteen: 4, holdem: 5 };      // 只有一位真人的時候，補到幾個人
const nice = (v) => { const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1)); return Math.max(1, Math.floor(v / k) * k); };

exports.make = function (Table, X) {
  const { WHY, int } = X;

  class Versus extends Table {
    constructor(pit, d) { super(pit, d); this.phase = 'wait'; this.stake = this.min; this.pot = 0; this.host = null; this.locked = false; this.asked = new Set(); this.callAt = 0; this.play = []; this.res = null; this.askAt = 0; }
    fresh(p, i) { return { p, i, away: false, want: false, in: false, out: false, paid: 0, won: 0 }; }
    get busy() { return this.phase !== 'wait' && this.phase !== 'ready' && this.phase !== 'show'; }
    live(s) { return s.in && this.busy; }
    worst() { return this.g.worst * this.stake; }      // 一局最多會輸多少
    afford(p) { return p.cz.chips >= this.worst() && G.cap(p.cz.lv) >= this.worst(); }
    onLeave() { if (!this.people) { this.host = null; this.locked = false; this.asked.clear(); if (!this.busy) this.stake = this.min; } else if (this.host && !this.seatOf(this.host)) this.host = null; }
    act(p, d) {
      const s = this.seatOf(p), P = this.pit; if (!s) return false;
      if (d[0] === 'join') { if (!d[1]) { s.want = false; this.ver++; return true; } if (p.cz.chips < this.worst()) return P.tell(p, WHY.need, this.worst()); if (G.cap(p.cz.lv) < this.worst()) return P.tell(p, WHY.cap, G.cap(p.cz.lv)); s.want = true; this.ver++; return true; }
      if (d[0] === 'stake' || d[0] === 'lock' || d[0] === 'ask') {      // 自己開桌
        if (p.cz.lv < RULES.host.lv) return P.tell(p, WHY.rank, RULES.host.lv); if (this.host && this.host !== p) return P.tell(p, WHY.locked);
        if (d[0] === 'stake') { const n = d[1]; if (this.phase !== 'wait' || !int(n) || n < this.min || n * this.g.worst > G.cap(p.cz.lv)) return P.tell(p, WHY.cap, G.cap(p.cz.lv)); for (const q of this.sitting()) if (q !== s && !q.p.gst && q.want) return P.tell(p, WHY.busy); this.stake = n; for (const q of this.sitting()) if (!this.afford(q.p)) q.want = false; }
        else if (d[0] === 'lock') { this.locked = !!d[1]; for (const q of this.sitting()) this.asked.add(q.p.id); }
        else { if (this.now < this.askAt) return true; this.askAt = this.now + 5; let n = 0; for (const q of P.room.players.values()) { if (q === p || q.zb || q.gone || !q.alive || !q.cz || q.cz.seat || q.cz.lv < this.d.lv) continue; this.asked.add(q.id); n++; P.room.events.push(['GI', q.id, p.id, this.d.i, this.stake]); } P.room.events.push(['GX', p.id, WHY.invited, n]); }
        this.host = p; this.ver++; return true;
      }
      return this.move(p, s, d);
    }
    move() { return false; }
    put(s, n) { n = Math.min(n, s.p.cz.chips); this.pit.take(s.p, n); s.paid += n; this.pot += n; return n; }
    // 一局結束：獎池抽 3%，剩下的照 share（[座位, 多少]）分；每個人放進去多少就算多少信用
    close(share, note) { for (const q of this.play) q.won = 0; for (const [s, n] of share) s.won += n; for (const q of this.play) this.pit.settle(q.p, q.paid, q.won, q.credit === undefined ? q.paid : q.credit, { game: this.g.id }); this.res = note || null; this.pit.call(this, share.length ? [share[0][0].p.id, share[0][1]] : [0, 0]); this.pit.cheat.collect(this); for (const q of this.play) q.in = false; this.set('show', 5); }
    rake(n) { return n - Math.round(n * RULES.rake); }
    tick(now) {
      if (this.busy) { this.run(now); return; }
      if (this.phase === 'show') { if (now < this.until) return; this.sweep(); for (const s of this.sitting()) { s.paid = 0; s.out = false; if (!this.afford(s.p)) s.want = false; } this.pot = 0; this.play = []; this.res = null; this.clean(); this.set('wait'); return; }
      const w = []; let hum = 0; for (const s of this.sitting()) if (s.want && !this.idle(s) && this.afford(s.p)) { w.push(s); if (!s.p.gst) hum++; } const goal = hum > 1 ? this.g.need : FILL[this.g.id];
      if (hum && w.length < goal && now >= this.callAt && this.pit.patrons && !this.locked) { this.callAt = now + 0.9; this.pit.patrons.summon(this); }
      if (this.phase === 'wait') { if (w.length >= this.g.need) this.set('ready', w.length >= this.seats.length ? 2 : hum ? 6 : 3); return; }
      if (w.length < this.g.need) { this.set('wait'); return; } if (now < this.until) return;
      this.play = w; this.pot = 0; this.round++; this.res = null; for (const s of w) { s.in = true; s.out = false; s.paid = 0; s.won = 0; s.credit = undefined; } this.begin();
    }
    clean() {}
    view(p) { const v = this.base(p); v.st = this.stake; v.pot = this.pot; v.worst = this.worst(); if (this.host) v.ho = this.host.id; if (this.locked) v.lk = 1; v.s = [...this.sitting()].map((s) => [s.i, s.p.id, (s.want ? 1 : 0) + (s.in ? 2 : 0) + (s.out ? 4 : 0) + (s.away || s.p.gone ? 8 : 0), s.paid, this.phase === 'show' ? s.won : 0]); return v; }
    alive() { return this.play.filter((s) => !s.out && !this.gone(s.p)); }
  }

  // ================================================================== 接龍：輪流擲兩顆，要大於或等於上一個人；做不到就出局、再補一份
  class ChainTable extends Versus {
    begin() { for (const s of this.play) this.put(s, this.stake); this.play = G.shuffle(this.play.slice(), this.rnd); this.bar = 0; this.turn = 0; this.dice = null; this.set('roll', 8); }
    run(now) {
      const L = this.alive(); if (L.length <= 1) { this.win(L[0]); return; } let s = this.play[this.turn]; if (this.phase === 'roll') { if (s.out || this.gone(s.p)) { this.step(); return; } if (this.idle(s) && this.until - now > 0.8) this.until = now + 0.7; if (now >= this.until) this.throw(s); return; }
      if (now < this.until) return; s = this.play[this.turn]; const n = this.dice[0] + this.dice[1]; if (n >= this.bar) this.bar = n; else { s.out = true; if (!this.gone(s.p)) this.put(s, this.stake); this.bar = 0; } this.dice = null; if (this.alive().length <= 1) { this.win(this.alive()[0]); return; } this.step();
    }
    step() { for (let k = 0; k < this.play.length; k++) { this.turn = (this.turn + 1) % this.play.length; const s = this.play[this.turn]; if (!s.out && !this.gone(s.p)) break; } this.set('roll', 8); }
    throw() { this.dice = this.pit.fate(this, [1 + G.pick(this.rnd, 6), 1 + G.pick(this.rnd, 6)]); this.set('seen', 1.7); }
    move(p, s, d) { if (d[0] !== 'roll' || this.phase !== 'roll' || this.play[this.turn] !== s) return false; this.throw(s); return true; }
    win(s) { this.close(s ? [[s, this.rake(this.pot)]] : []); }
    view(p) { const v = super.view(p); if (this.busy) { v.t = this.play[this.turn] ? this.play[this.turn].i : -1; v.bar = this.bar; if (this.dice) v.r = this.dice; } return v; }
  }

  // ================================================================== 淘汰：同時擲，最低的出局；最低的平手就他們幾個重擲
  class LastTable extends Versus {
    begin() { for (const s of this.play) this.put(s, this.stake); this.pool = this.play.slice(); this.ask(); }
    ask() { this.dice = null; for (const s of this.play) s.ok = false; this.set('roll', 6); }
    run(now) {
      const L = this.alive(); this.pool = this.pool.filter((s) => !s.out && !this.gone(s.p)); if (L.length <= 1) { this.close(L[0] ? [[L[0], this.rake(this.pot)]] : []); return; } if (!this.pool.length) this.pool = L;
      if (this.phase === 'roll') { if (now < this.until && this.pool.some((s) => !s.ok && !this.idle(s))) return; this.dice = this.pit.fate(this, this.pool.map((s) => [s.i, 1 + G.pick(this.rnd, 6), 1 + G.pick(this.rnd, 6)])); this.set('seen', 2.6); return; }
      if (now < this.until) return; const low = Math.min(...this.dice.map((q) => q[1] + q[2])), l = this.dice.filter((q) => q[1] + q[2] === low); if (l.length === 1) { this.play.find((s) => s.i === l[0][0]).out = true; this.pool = this.alive(); } else this.pool = this.play.filter((s) => l.some((q) => q[0] === s.i)); if (this.alive().length <= 1) return; this.ask();
    }
    move(p, s, d) { if (d[0] !== 'roll' || this.phase !== 'roll' || this.pool.indexOf(s) < 0) return false; s.ok = true; this.ver++; return true; }
    view(p) { const v = super.view(p); if (this.busy) { v.pl = this.pool.map((s) => s.i); v.ok = this.play.filter((s) => s.ok).map((s) => s.i); if (this.dice) v.r = this.dice; } return v; }
  }

  // ================================================================== 吹牛
  class BluffTable extends Versus {
    begin() { for (const s of this.play) { this.put(s, this.stake); s.n = this.g.dice; } this.play = G.shuffle(this.play.slice(), this.rnd); this.turn = 0; this.deal(); }
    deal() { for (const s of this.play) s.dice = s.out ? [] : this.pit.cheat.handDice(this, s); this.bid = null; this.by = null; this.shown = null; this.set('turn', RULES.think); }
    total() { return this.play.reduce((a, s) => a + (s.out ? 0 : s.n), 0); }
    run(now) {
      const L = this.alive(); if (L.length <= 1) { this.close(L[0] ? [[L[0], this.rake(this.pot)]] : []); return; }
      if (this.phase === 'turn') { const s = this.play[this.turn]; if (s.out || this.gone(s.p)) { if (this.gone(s.p)) s.out = true; this.after(this.turn); this.set('turn', RULES.think); return; } if (this.idle(s) && this.until - now > 1.4) this.until = now + 1.2; if (now >= this.until) this.auto(s); return; }
      if (now < this.until) return; const q = this.shown, s = q.lose; s.n--; if (s.n <= 0) s.out = true; if (this.alive().length <= 1) return; this.turn = this.play.indexOf(s); if (s.out) this.after(this.turn); this.deal();
    }
    after(k) { for (let i = 1; i <= this.play.length; i++) { const j = (k + i) % this.play.length; if (!this.play[j].out && !this.gone(this.play[j].p)) { this.turn = j; return; } } }
    // 不在的人：第一個喊就喊最少的；別人喊的還算可信就加一個，不然就開
    auto(s) { if (!this.bid) { this.say(s, [1, 6]); return; } const [n, f] = this.bid, mine = G.countFace(s.dice, f); if (n + 1 <= this.total() && G.atLeast(this.total() - s.n, n + 1 - mine) > 0.45) this.say(s, [n + 1, f]); else this.open(s); }
    say(s, b) { if (s.dice && s.dice.length && G.countFace(s.dice, b[1]) === 0) this.pit.casino.nook.lie(); this.bid = b; this.by = s; this.after(this.turn); this.set('turn', RULES.think); }
    open(s) { this.pit.cheat.opening(this, s); const all = [], [n, f] = this.bid; for (const q of this.play) if (!q.out) for (const x of q.dice) all.push(x); const k = G.countFace(all, f); this.shown = { k, lose: k >= n ? s : this.by, who: s }; this.set('open', 3.8); }
    move(p, s, d) {
      if (this.phase !== 'turn' || this.play[this.turn] !== s) return false;
      if (d[0] === 'open') { if (!this.bid) return false; this.open(s); return true; }
      if (d[0] !== 'bid' || !int(d[1]) || !int(d[2]) || d[2] < 2 || d[2] > 6 || d[1] < 1 || d[1] > this.total() || !G.higher([d[1], d[2]], this.bid)) return d[0] === 'bid' ? this.pit.tell(p, WHY.illegal) : false; this.say(s, [d[1], d[2]]); return true;
    }
    view(p) {
      const v = super.view(p), s = this.seatOf(p); if (!this.busy) return v; v.t = this.phase === 'turn' ? this.play[this.turn].i : -1; v.all = this.total(); v.c = this.play.map((q) => [q.i, q.out ? 0 : q.n]); if (this.bid) { v.bid = this.bid; v.by = this.by.i; } if (s && s.in && !s.out) v.my = s.dice;
      if (this.phase === 'open') { v.r = [this.shown.k, this.shown.lose.i, this.shown.who.i]; v.dice = this.play.filter((q) => !q.out).map((q) => [q.i, q.dice]); } return v;
    }
  }

  // ================================================================== 十三張：四家互比，一道一份、打槍六份；開局先押 18 份在桌上，結算退回來
  class ThirteenTable extends Versus {
    begin() { const d = this.pit.cheat.deck(this); this.play.forEach((s, k) => { this.put(s, this.worst()); s.cards = d.slice(k * 13, k * 13 + 13); s.set = G.arrange(s.cards); s.ok = false; s.credit = this.stake * 9; }); this.pot = 0; this.set('set', this.g.time); }
    run(now) {
      if (this.phase === 'set') { if (now < this.until && this.play.some((s) => !s.ok && !this.idle(s))) return; for (const s of this.play) if (!G.legal(s.set)) s.set = G.arrange(s.cards); this.score(); this.set('cmp', 7.5); return; }
      if (now < this.until) return; const share = []; let cut = 0; for (const s of this.play) { const n = s.units * this.stake, k = n > 0 ? Math.round(n * RULES.rake) : 0; cut += k; share.push([s, this.worst() + n - k]); } void cut; share.sort((a, b) => b[1] - a[1]); this.close(share);
    }
    score() { for (const s of this.play) { s.units = 0; s.vs = []; } for (let i = 0; i < this.play.length; i++) for (let j = i + 1; j < this.play.length; j++) { const a = this.play[i], b = this.play[j], n = G.duel(a.set, b.set); a.units += n; b.units -= n; a.vs.push([b.i, n]); b.vs.push([a.i, -n]); } }
    move(p, s, d) {
      if (this.phase !== 'set' || !s.in || s.ok) return false;
      if (d[0] === 'auto') { s.set = G.arrange(s.cards); this.ver++; return true; }
      if (d[0] === 'ok') { if (!G.legal(s.set)) return this.pit.tell(p, WHY.illegal); s.ok = true; this.ver++; return true; }
      if (d[0] !== 'set' || !Array.isArray(d[1]) || d[1].length !== 13) return false; const l = d[1], want = new Set(s.cards); for (const c of l) if (!want.delete(c)) return false; s.set = [l.slice(0, 3), l.slice(3, 8), l.slice(8, 13)]; this.ver++; return true;
    }
    view(p) {
      const v = super.view(p), s = this.seatOf(p); if (!this.busy && this.phase !== 'show') return v; v.ok = this.play.filter((q) => q.ok).map((q) => q.i); if (s && s.set && this.play.indexOf(s) >= 0) { v.my = s.set; v.bad = G.legal(s.set) ? undefined : 1; }
      if (this.phase !== 'set' && this.play.length) v.r = this.play.map((q) => [q.i, q.set, q.units, q.vs]); return v;
    }
  }

  // ================================================================== 德州撲克。每個人這一局最多放進去自己的等級上限（籌碼不夠就是全押）
  const STREET = ['底牌', '翻牌', '轉牌', '河牌'];
  class HoldemTable extends Versus {
    constructor(pit, d) { super(pit, d); this.button = -1; }
    begin() {
      this.board = []; this.street = 0; this.play.sort((a, b) => a.i - b.i);
      let k = this.play.findIndex((s) => s.i > this.button); if (k < 0) k = 0; this.button = this.play[k].i; this.play = this.play.slice(k).concat(this.play.slice(0, k));      // play[0] = 莊家位
      const d = this.pit.cheat.deck(this); this.deckLeft = d;
      for (const s of this.play) { s.cards = [d.pop(), d.pop()]; s.max = Math.min(s.p.cz.chips, G.cap(s.p.cz.lv)); s.bet = 0; s.fold = false; s.did = false; s.tell = null; s.say = ''; }
      const n = this.play.length, sb = n === 2 ? 0 : 1, bb = (sb + 1) % n; this.blind(this.play[sb], Math.max(1, Math.floor(this.stake / 2))); this.blind(this.play[bb], this.stake); this.high = this.stake; this.more = this.stake; this.turn = (bb + 1) % n; this.sbi = this.play[sb].i; this.bbi = this.play[bb].i; this.go();
    }
    blind(s, n) { n = Math.min(n, s.max - s.paid); this.put(s, n); s.bet += n; s.say = '盲注 ' + n; }
    can(s) { return !s.fold && s.paid < s.max && !this.gone(s.p); }
    inn() { return this.play.filter((s) => !s.fold); }
    // 輪到下一個還要做決定的人；沒有人要做決定就發下一張
    go() {
      if (this.inn().length <= 1) { this.finish(); return; } const n = this.play.length, act = this.play.filter((s) => this.can(s));
      for (let i = 0; i < n; i++) { const k = (this.turn + i) % n, s = this.play[k]; if (!this.can(s) || (s.did && s.bet >= this.high) || (act.length <= 1 && s.bet >= this.high)) continue; this.turn = k; this.think = this.now; this.set('turn', RULES.think + 5); return; }
      this.turn = -1; this.set('deal', this.street === 0 && !this.board.length ? 0.9 : act.length <= 1 ? 1.4 : 0.9);
    }
    run(now) {
      if (this.phase === 'turn') { const s = this.play[this.turn]; if (!s || this.gone(s.p)) { if (s) { s.fold = true; s.say = '棄牌'; } this.turn = (this.turn + 1) % this.play.length; this.go(); return; } if (this.idle(s) && this.until - now > 1.1) this.until = now + 1; else if (!s.p.gst && !s.slow && now - this.think > 8) { s.slow = true; this.sign(s, 1); } if (now >= this.until) this.do(s, s.bet >= this.high ? 'call' : 'fold'); return; }
      if (now < this.until) return; if (this.phase === 'cards') { this.finish(); return; }
      if (this.street >= 3) { this.finish(); return; } this.street++; const k = this.street === 1 ? 3 : 1; for (let i = 0; i < k; i++) this.board.push(this.deckLeft.pop()); for (const s of this.play) { s.bet = 0; s.did = false; if (!s.fold && s.paid < s.max) s.say = ''; } this.high = 0; this.more = this.stake; this.turn = 1 % this.play.length; this.go();
    }
    sign(s, k) { s.tell = { k, at: this.now }; this.ver++; }
    move(p, s, d) {
      if (d[0] === 'tell') { if (!s.in || s.fold || !int(d[1]) || d[1] > 2 || (s.tell && this.now - s.tell.at < 3)) return false; this.sign(s, d[1]); return true; }
      if (this.phase !== 'turn' || this.play[this.turn] !== s) return false; if (d[0] === 'raise') { if (!int(d[1])) return false; return this.do(s, 'raise', d[1]); } if (d[0] === 'fold' || d[0] === 'call' || d[0] === 'all') return this.do(s, d[0]); return false;
    }
    do(s, a, to) {
      const room = s.max - s.paid; if (a === 'all') { to = s.bet + room; a = to > this.high ? 'raise' : 'call'; if (a === 'raise') s.push = true; }
      if (a === 'fold') { s.fold = true; s.say = '棄牌'; }
      else if (a === 'call') { const n = Math.min(this.high - s.bet, room); if (n > 0) { this.put(s, n); s.bet += n; } s.say = n > 0 ? (s.paid >= s.max ? '全押 ' : '跟 ') + n : '過牌'; }
      else { const max = s.bet + room; if (to > max) to = max; if (to <= this.high || (to < this.high + this.more && to < max)) return this.pit.tell(s.p, WHY.min, Math.min(max, this.high + this.more)); const n = to - s.bet; if (to - this.high >= this.more) { this.more = to - this.high; for (const q of this.play) if (q !== s) q.did = false; } else for (const q of this.play) if (q !== s && q.bet < to) q.did = false; this.put(s, n); s.bet = to; this.high = to; s.say = s.paid >= s.max ? '全押 ' + to : '加到 ' + to; }
      s.did = true; s.slow = false; this.turn = (this.turn + 1) % this.play.length; this.ver++; this.go(); return true;
    }
    // 攤牌：照每個人放進去多少切成一層一層的獎池，每一層給還沒棄牌的人裡面最大的
    finish() {
      const L = this.inn(); if (L.length > 1 && this.phase !== 'cards') { while (this.board.length < 5) this.board.push(this.deckLeft.pop()); this.set('cards', 5.5); this.rank(L); return; }
      const share = new Map(), lv = [...new Set(this.play.map((s) => s.paid))].filter((n) => n > 0).sort((a, b) => a - b); let from = 0; for (const s of this.play) s.credit = undefined; if (L.length > 1 && !L[0].score) this.rank(L);
      for (const to of lv) { const put = this.play.filter((s) => s.paid > from), pot = put.length * (to - from), who = put.filter((s) => !s.fold); from = to; if (put.length === 1) { const s = put[0]; share.set(s, (share.get(s) || 0) + pot); s.credit = s.paid - pot; continue; }      // 沒有人跟的那一段退回來，不算信用
        let w = who.length ? who : L; if (w.length > 1) { const top = Math.max(...w.map((s) => s.score || 0)); w = w.filter((s) => (s.score || 0) === top); } if (!w.length) continue; const net = this.rake(pot), each = Math.floor(net / w.length); w.forEach((s, i) => share.set(s, (share.get(s) || 0) + each + (i < net - each * w.length ? 1 : 0))); }
      const l = [...share].sort((a, b) => b[1] - a[1]); this.wins = L.length > 1 ? this.wins : null; this.close(l, L.length > 1 ? 1 : 0); for (const s of this.play) s.score = 0;
    }
    rank(L) { for (const s of L) s.score = G.best(s.cards.concat(this.board)); const top = Math.max(...L.map((s) => s.score)); this.wins = L.filter((s) => s.score === top).map((s) => s.i); }
    clean() { for (const s of this.sitting()) { s.cards = null; s.score = 0; s.say = ''; s.tell = null; s.push = false; } this.board = []; this.wins = null; }
    view(p) {
      const v = super.view(p), me = this.seatOf(p); if (this.phase === 'wait' || this.phase === 'ready' || !this.play.length) return v; const show = this.phase === 'cards' || (this.phase === 'show' && this.res === 1);
      v.bo = this.board; v.str = this.street; v.hi = this.high; v.btn = this.button; v.t = this.phase === 'turn' && this.play[this.turn] ? this.play[this.turn].i : -1; if (me && this.play.indexOf(me) >= 0) { v.my = me.cards; v.max = me.max; v.more = Math.min(me.max - me.paid + me.bet, this.high + this.more); }
      v.q = this.play.map((s) => [s.i, s.max - s.paid, s.bet, s.fold ? 1 : s.paid >= s.max ? 2 : 0, s.say, s.tell && this.now - s.tell.at < 4 ? s.tell.k + 1 : 0, show && !s.fold ? s.cards : 0]); if (show && this.wins) v.win = this.wins; return v;
    }
  }
  HoldemTable.STREET = STREET;
  return { Versus, ChainTable, LastTable, BluffTable, ThirteenTable, HoldemTable, nice };
};
