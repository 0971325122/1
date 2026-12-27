'use strict';
/*
 * PIXEL ARENA - 桌遊室的六張 nuo 牌桌（V0.59；牌的規則在 shared/nuo.js）
 *
 * 一桌：wait 坐下等開局（第一個坐下的真人決定加規則、要幾個人打）→ play 打牌 → show 公布輸家 → 回到 wait。
 * 人數不足由夢魘補：開局的時候叫夢魘過來坐，走路的時候就可以先出牌；真人中途離開，由夢魘接手他的牌。
 * 夢魘只拿得到 game.view(自己)，和真人的瀏覽器收到的一樣；熄燈的時候憑記憶（會記錯）。
 * 不賭籌碼。輸的人戴小丑帽 5 分鐘，全賭場都看得到，換裝也遮不住。
 *
 * 協定（瀏覽器 → 伺服器）['Ln', 動作, 參數…]：0 離開   1 開局   2 加規則的位元（NUO.OPTS 的順序）   3 要幾個人（2 ～ 8）   4 出牌 [第幾張, 顏色（-1 = 沒選）, 對第幾個人（-1）]   5 抽牌   6 不出抽到的   7 喊 uno！   8 抓忘了喊的人 [第幾個]
 * 事件 ['Ln', 第幾桌, 第幾局, [[事件…]…]]（事件見 shared/nuo.js 開頭；數字是第幾個人，坐著的和附近的人收得到）
 * 快照 ln = { i 第幾桌, ph 階段, u 還有幾秒, o 加規則位元, w 要幾個人, h 誰是桌主, s 坐著的人, n 第幾局, v 看得到的牌局（view()）, b 手慢了幾次 }；離開送 0
 */
const C = require('../shared/casino.js');
const G = require('../shared/nuo.js');
const L = require('../shared/lounge.js');
const R = L.RULES.nuo, { OPTS } = G, TAU = Math.PI * 2;
const PROPS = C.props.map((o, i) => ({ o, i })).filter((q) => q.o.t === 'nuot');
const face8 = (dx, dy) => ((Math.round(Math.atan2(dy, dx) / (TAU / 8)) % 8) + 8) % 8;
// 每個夢魘打牌的樣子：save4 加四留給喜歡的人   slam 喊不出來，只能拍桌   echo 學上一個人說的話
const HABIT = { succubus: { save4: 1 }, dullahan: { slam: 1 }, skinwalker: { echo: 1 }, vampire: { four: 1.6 }, conductor: { quick: 1 }, wendigo: {}, miko: {} };

class Table {
  constructor(L0, i) {
    const o = PROPS[i].o; this.L = L0; this.i = i; this.prop = PROPS[i].i; this.x = o.x; this.y = o.y; this.pos = []; for (let k = 0; k < R.seats; k++) { const a = Math.PI / 2 + k * TAU / R.seats, x = o.x + Math.cos(a) * (o.w / 2 + 11), y = o.y + Math.sin(a) * (o.h / 2 + 11); this.pos.push({ x: Math.round(x), y: Math.round(y), dir: face8(o.x - x, o.y - y) }); }
    this.seats = Array(R.seats).fill(null); this.phase = 'wait'; this.until = 0; this.opts = 0; this.want = 4; this.game = null; this.order = []; this.n = 0; this.ver = 1; this.queue = []; this.grudge = new Map(); this.hit4 = new Map(); this.said = null;
  }
  get now() { return this.L.now; }
  get rnd() { return this.L.rnd; }
  sitting() { return this.seats.filter(Boolean); }
  humans() { return this.seats.filter((p) => p && !p.gst); }
  host() { return this.humans().sort((a, b) => a.cz.lu.at.t0 - b.cz.lu.at.t0)[0] || null; }
  o() { const o = {}; OPTS.forEach((k, i) => { if (this.opts >> i & 1) o[k] = true; }); return o; }
  free(x, y) { let b = -1, bd = 1e9; this.pos.forEach((q, i) => { if (this.seats[i]) return; const d = Math.hypot(q.x - x, q.y - y); if (d < bd) { bd = d; b = i; } }); return b; }

  // ------------------------------------------------------------------ 坐下、離開
  sit(p) {
    let i = this.free(p.x, p.y); if (i < 0) { const k = this.seats.findIndex((q) => q && q.gst && (this.phase !== 'play')); if (k < 0) return false; this.kick(this.seats[k]); i = k; } this.seats[i] = p; const s = this.L.st(p); s.at = { t: this, i, t0: this.now, slow: 0 }; s.eat = s.lie = null; if (!p.gst) this.L.c.pit.place(p, this.pos[i]); this.ver++; this.L.ver++; return true;
  }
  kick(p) { const s = this.L.st(p); if (s.at && s.at.t === this) { this.seats[s.at.i] = null; s.at = null; this.ver++; this.L.ver++; } if (p.gst) this.L.crewMove(p.gst); }
  // 真人離開：牌局還在打，就讓位子空著、由夢魘的打法接手
  leave(p) {
    const k = this.order.findIndex((q) => q.p === p); this.kick(p); if (this.game && !this.game.over && k >= 0) { const q = this.order[k]; q.p = null; q.bot = { who: 'proxy', mem: null }; if (!this.humans().length) this.close(); else this.plan(); } else if (!this.humans().length && this.phase !== 'play') this.close();
  }
  close() { this.game = null; this.order = []; this.queue = []; this.phase = 'wait'; for (const p of this.sitting()) this.kick(p); this.ver++; this.L.ver++; }

  // ------------------------------------------------------------------ 開局
  start(p) {
    if (this.phase !== 'wait' || this.host() !== p) return false; const need = Math.max(2, Math.min(R.seats, Math.max(this.want, this.sitting().length))); this.fill(need); const l = this.seats.map((q, i) => [q, i]).filter((q) => q[0]); if (l.length < 2) return this.L.tell(p, 'nocrew'), true;
    this.order = l.map(([q]) => ({ p: q, id: q.id, bot: q.gst ? { who: q.gst.who, mem: null } : null })); this.game = new G.Game(this.order.map((q) => q.id), this.o(), this.rnd); this.phase = 'play'; this.n++; this.queue = []; this.hit4.clear(); this.said = null; this.ver++; this.L.ver++; this.L.world('cards', this.x, this.y, p, 0); this.turn(); return true;
  }
  // 補夢魘：先找附近閒著的，不夠就叫新的過來
  fill(need) {
    const L0 = this.L, free = L0.crew.filter((g) => g.z.alive && !L0.st(g.z).at && !L0.st(g.z).eat && !(g.who === 'wendigo' && g.lounge.job === 'dine') && C.floorAt(g.z.x, g.z.y).i === 4).sort((a, b) => Math.hypot(a.z.x - this.x, a.z.y - this.y) - Math.hypot(b.z.x - this.x, b.z.y - this.y)); let guard = 12;
    while (this.sitting().length < need && guard-- > 0) { let g = free.shift(); if (!g) { const busy = new Set(this.sitting().filter((q) => q.gst).map((q) => q.gst.who)), c = L0.cast.filter((w) => !busy.has(w)), q = L0.entry(this); g = L0.hire({ who: c[Math.floor(this.rnd() * c.length)], at: q, lv: 1 + Math.floor(this.rnd() * 4), job: 'nuo' }); if (!g) break; } if (this.sitting().some((q) => q.gst && q.gst.who === g.who)) continue; g.lounge.until = this.now + 9; g.goal = null; g.field = null; this.sit(g.z); }
  }

  // ------------------------------------------------------------------ 輪到誰：計時、夢魘要想一下
  turn() { const g = this.game; if (!g || g.over) return; this.until = this.now + (g.drawn >= 0 ? R.drawn : R.think); this.turnAt = this.now; this.ver++; this.plan(); }
  plan() {
    const g = this.game; if (!g || g.over) return; this.queue = this.queue.filter((q) => q.k === 'say' || q.k === 'uno'); const q = this.order[g.turn], T = R.bot, wait = (T[0] + this.rnd() * (T[1] - T[0])) * (q.bot && HABIT[q.bot.who] && HABIT[q.bot.who].quick ? 0.55 : 1); if (q.bot) this.queue.push({ k: 'turn', i: g.turn, at: this.now + wait });
    const o = g.o; if (o.jump && !g.dark) this.order.forEach((r, i) => { if (r.bot && i !== g.turn && !g.p[i].out && G.choices(g.view(i), o).length && this.rnd() < 0.5) this.queue.push({ k: 'jump', i, at: this.now + 0.5 + this.rnd() * 0.7 }); });
    g.p.forEach((w, i) => { if (!w.open) return; this.order.forEach((r, j) => { if (r.bot && j !== i && !g.p[j].out && this.rnd() < 0.34) this.queue.push({ k: 'grab', i: j, w: i, at: this.now + 1.1 + this.rnd() * 2.2 }); }); });
  }
  tick(now) {
    if (this.phase === 'show') { if (now >= this.until) { this.phase = 'wait'; this.game = null; for (const p of this.sitting()) if (p.gst) this.kick(p); this.ver++; this.L.ver++; } return; } if (this.phase !== 'play') return; const g = this.game;
    // 做一件事會把清單整個換掉（輪到下一個人），所以每次都重新找一件到時間的
    for (let n = 0; n < 24; n++) { const i = this.queue.findIndex((q) => now >= q.at); if (i < 0) break; const q = this.queue.splice(i, 1)[0]; this.run(q); if (this.phase !== 'play' || this.game !== g) return; }
    if (now >= this.until) { const i = g.turn, q = this.order[i]; if (q.p && !q.bot) { const s = this.L.st(q.p); if (s.at) s.at.slow++; this.L.tell(q.p, 'slowcard'); this.speaker('conductor', 'late', i); } this.done(i, g.drawn >= 0 ? g.pass(i) : g.draw(i)); }
  }
  run(q) {
    const g = this.game, r = this.order[q.i]; if (q.k === 'say') { if (r && r.p) this.say(q.i, q.key, q.n, true); return; } if (q.k === 'uno') { const ev = g.uno(q.i); if (ev) { this.emit(ev); this.ver++; } return; } if (!r || !r.bot) return;
    if (q.k === 'grab') { const ev = g.grab(q.i, q.w); if (ev) { this.done(q.i, ev, true); this.say(q.i, 'caught', q.w); } return; }
    if (q.k === 'jump') { const l = G.choices(g.view(q.i), g.o); if (l.length && q.i !== g.turn) { this.shout(q.i, r); this.done(q.i, g.play(q.i, l[0], undefined, undefined)); } return; }
    if (q.i !== g.turn) return; const m = this.think(q.i, r); if (!m) { this.done(q.i, g.drawn >= 0 ? g.pass(q.i) : g.draw(q.i)); return; } this.shout(q.i, r); if (this.game.p[q.i].hand[m.k] === G.FOUR && r.bot.who === 'vampire') this.say(q.i, 'four'); this.done(q.i, g.play(q.i, m.k, m.color, m.who));
  }
  // 剩兩張、要出之前喊。杜拉罕喊不出來，只能拍桌，常常來不及；其他人偶爾會忘
  shout(i, r) { const g = this.game, q = g.p[i]; if (q.hand.length !== 2) return; const slam = HABIT[r.bot.who] && HABIT[r.bot.who].slam; if (slam) { this.L.world('slam', this.pos[0].x, this.y, r.p, i); if (this.rnd() < R.late) { this.queue.push({ k: 'uno', i, at: this.now + 1.4 + this.rnd() * 1.6 }); return; } } else if (this.rnd() < 0.09) return; const ev = i === g.turn ? g.uno(i) : null; if (ev) this.emit(ev); }

  // ------------------------------------------------------------------ 夢魘怎麼挑牌：只看 view()
  think(i, r) {
    const g = this.game, o = g.o, v = g.view(i), me = v.p[i], who = r.bot.who, H = HABIT[who] || {}, mad = this.grudge.get(who), alive = v.p.map((q, k) => k).filter((k) => k !== i && !v.p[k].out), nxt = g.after(i), next = v.p[nxt], hated = (k) => mad !== undefined && v.p[k].id === mad, soft = (k) => { const p = this.order[k].p; return p && !p.gst && this.L.fondOf(p, who) >= 2; };
    if (me.owe) return null; let hand = v.hand; if (v.dark) { if (!r.bot.mem || r.bot.mem.length > hand.length) r.bot.mem = (r.bot.mem || []).slice(0, hand.length); hand = hand.map((f, k) => (r.bot.mem[k] === undefined ? -2 : r.bot.mem[k])); } else r.bot.mem = v.hand.map((f) => (this.rnd() < 0.86 ? f : Math.floor(this.rnd() * 52)));      // 平常就記著，偶爾記錯
    const S = { top: v.top, color: v.color, debt: v.debt, face: v.face }, l = hand.map((f, k) => [f, k]).filter(([f, k]) => f >= 0 && (v.drawn < 0 || k === v.drawn) && G.fits(f, S, o)); if (!l.length) return null;
    const few = alive.slice().sort((a, b) => v.p[a].n - v.p[b].n)[0], dangerN = next.n <= 2, count = [0, 0, 0, 0]; hand.forEach((f) => { if (f >= 0 && f < 52) count[G.colorOf(f)]++; }); let best = null, bs = -1e9;
    for (const [f, k] of l) {
      let s = this.rnd() * 3, color = -1, w = -1; const val = G.valueOf(f), hit = val === G.TWO || f === G.FOUR || val === G.SKIP; if (f < 52) s += 10 + (val < 10 ? val * 0.4 : 0) + count[G.colorOf(f)] * 0.8; else s += 2; if (hit) s += (dangerN ? 14 : 2) + (hated(nxt) ? 16 : 0) - (soft(nxt) ? 9 : 0); if (val === G.REV) s += dangerN ? 9 : 1;
      if (f === G.FOUR) { s *= 1; if (H.four) s += 7; if (H.save4 && l.length > 1) { const fav = this.favorite(i, alive); s += fav === nxt ? 30 : -40; } } if (G.asksColor(f)) color = count.indexOf(Math.max(...count));
      if (G.asksWho(f, o)) { const m = alive.find(hated); w = m !== undefined ? m : few; if (f === G.SWAP || val === 7) { w = few; const gain = hand.length - 1 - v.p[few].n; s += gain > 0 ? gain * 5 : -25 + gain * 3; } if (f === G.BACK) s += v.p[w].n <= 2 ? 18 : -4; if (f === G.NAME) s += v.p[w].n <= 2 ? 16 : 0; } if (val === 0 && o.seven && f < 52) { const from = v.p[((k0) => { let a = i; do a = ((a - v.dir) % v.p.length + v.p.length) % v.p.length; while (v.p[a].out); return a; })()].n; s += (hand.length - 1 - from) * 4; } if (f === G.DARK) s += 4;
      if (s > bs) { bs = s; best = { k, color, who: w }; }
    }
    return best;
  }
  // 魅魔最喜歡的人：好感最高的真人，沒有就固定一個
  favorite(i, alive) { let b = alive[0], bv = -1; for (const k of alive) { const p = this.order[k].p, v = p && !p.gst ? 1 + this.L.fondOf(p, 'succubus') : 0.5; if (v > bv) { bv = v; b = k; } } return b; }

  // ------------------------------------------------------------------ 做完一件事：廣播、台詞、換下一個人
  emit(ev) { if (ev && ev.length) this.L.room.events.push(['Ln', this.i, this.n, ev]); }
  done(i, ev, quiet) {
    if (!ev) return false; const g = this.game; this.emit(ev); this.lines(i, ev); this.L.ver++; if (g.over) { this.finish(); return true; } if (quiet) { this.ver++; this.plan(); } else this.turn(); return true;
  }
  lines(i, ev) {
    const g = this.game; for (const e of ev) {
      if (e[0] === 'draw' && e[3] === 2 && e[2] >= 4) { const w = this.order[e[1]], h = this.hit4.get(e[1]) || { n: 0 }; h.n++; h.by = ev[0][0] === 'play' ? ev[0][1] : h.by === undefined ? i : h.by; this.hit4.set(e[1], h); if (w.bot && w.p) { this.say(e[1], w.bot.who === 'wendigo' ? 'again' : 'ouch', 0); if (h.n >= 2 && this.order[h.by]) this.grudge.set(w.bot.who, this.order[h.by].id); } }
      else if (e[0] === 'draw' && e[3] !== 2) this.hit4.delete(e[1]); if (e[0] === 'play' && G.valueOf(e[2]) === G.FOUR && g.o.stack) this.last4 = e[1];
      if (e[0] === 'rev' && i >= 0) { const k = this.order.findIndex((q) => q.bot && q.bot.who === 'miko' && q.p); if (k >= 0 && k !== i && this.rnd() < 0.7) this.say(k, 'whorev', 0); } if (e[0] === 'play' && G.valueOf(e[2]) === G.TWO && this.order[i].bot && this.order[i].bot.who === 'conductor') this.say(i, 'beat', 0); if (e[0] === 'wrong') this.say(i, 'oops', 0); if (e[0] === 'out' && this.order[e[1]].bot) this.say(e[1], 'won', 0);
    }
  }
  // 一個人說一句：旁邊的皮行者會跟著學
  say(i, key, n, copy) { const r = this.order[i]; if (!r || !r.p) return; this.L.speak(r.p, 'n_' + key, n); if (copy) return; const k = this.order.findIndex((q, j) => j !== i && q.bot && q.bot.who === 'skinwalker' && q.p); if (k >= 0 && this.rnd() < 0.75) this.queue.push({ k: 'say', i: k, key, n, at: this.now + 0.9 + this.rnd() * 0.5 }); }
  speaker(who, key, n) { const k = this.order.findIndex((q) => q.bot && q.bot.who === who && q.p); if (k >= 0) this.say(k, key, n); }
  finish() {
    const g = this.game, q = this.order[g.loser]; this.phase = 'show'; this.until = this.now + R.show; this.queue = []; this.ver++; this.L.ver++; if (q && q.p) this.L.hat(q.p); const w = this.order[g.p.findIndex((r) => r.out === 1)]; if (w && w.p && !w.p.gst) { this.L.tell(w.p, 'nuowin'); this.L.c.mood(w.p, 1); } for (const r of this.order) if (r.p && !r.p.gst) for (const s of this.order) if (s.p && s.p.gst && this.rnd() < 0.34) this.L.like(r.p, s.p.gst.who, 1);
  }

  view(p) { const g = this.game, h = this.host(), v = { i: this.i, ph: this.phase, o: this.opts, w: this.want, h: h ? h.id : 0, s: this.sitting().map((q) => q.id), n: this.n }; if (this.phase !== 'wait') { v.u = Math.max(0, Math.round((this.until - this.now) * 10) / 10); const k = this.order.findIndex((q) => q.p === p); v.v = g.view(k >= 0 ? k : -1); if (g.o) v.go = OPTS.reduce((a, x, i) => a | (g.o[x] ? 1 << i : 0), 0); } return v; }
}

exports.install = function (Lounge) {
  const P = Lounge.prototype;
  P.setup = function () { this.tables = PROPS.map((_, i) => new Table(this, i)); this.cast = require('./patrons.js').CAST; this.setupPlay(); };
  P.on_nuo = function (p, q, k) { const t = this.tables[q.arg]; if (k.plate.length) return this.tell(p, 'handsfull'); if (t.phase === 'play' && !t.seats.some((x) => !x)) return this.tell(p, 'tablefull'); if (!t.sit(p)) return this.tell(p, 'tablefull'); return true; };
  P.leaveTable = function (p) { const k = p.cz.lu, a = k.at; if (!a) return; a.t.leave(p); if (k.at) k.at = null; k.lnv = 0; k.lnOff = true; };
  // 打到一半自己走掉（動作 0）也算輸：不然看到要輸了就站起來，帽子永遠戴不到
  P.cards = function (p, d) {
    const k = this.st(p); if (!k.at) return true; const t = k.at.t, a = d[1], g = t.game, i = g && t.phase === 'play' ? t.order.findIndex((q) => q.p === p) : -1; if (a === 0) { const quit = i >= 0 && !g.over && !g.p[i].out && t.sitting().length > 1; this.leaveTable(p); if (quit) this.hat(p); return true; } if (a === 1) { t.start(p); return true; }
    if (a === 2 && d[2] >= 0 && d[2] < 32) { if (t.phase === 'wait' && t.host() === p) { t.opts = d[2]; t.ver++; } return true; } if (a === 3 && d[2] >= 2 && d[2] <= R.seats) { if (t.phase === 'wait' && t.host() === p) { t.want = d[2]; t.ver++; } return true; }
    if (i < 0) return true; if (a === 4) t.done(i, g.play(i, d[2], d[3], d[4])); else if (a === 5) t.done(i, g.draw(i)); else if (a === 6) t.done(i, g.pass(i)); else if (a === 7) { const ev = g.uno(i); if (ev) { t.emit(ev); t.ver++; } } else if (a === 8) t.done(i, g.grab(i, d[2]), true); return true;
  };
  P.cardsTick = function (now) { for (const t of this.tables) t.tick(now); };
  // 小丑帽：5 分鐘，全場都知道，拿不下來
  P.hat = function (p) { const k = this.st(p); k.hat = this.now + R.hat; this.touch(p); this.ver++; this.room.events.push(['Lh', p.id]); this.tell(p, 'hat', R.hat / 60); };
  P.cardsSee = function (p, e) { const t = this.tables[e[1]]; return !!(p.cz.lu && p.cz.lu.at && p.cz.lu.at.t === t) || this.room.near(p, t.x, t.y, 210); };
  P.cardsBrief = function () { return this.tables.filter((t) => t.sitting().length).map((t) => [t.i, t.sitting().length, t.phase === 'wait' ? 0 : t.phase === 'play' ? 1 : 2, t.game ? t.game.top : -1, t.game ? t.game.color : 0, t.game && t.game.dark ? 1 : 0]); };
  P.cardsSnap = function (p, k, msg) { if (k.at) { const t = k.at.t; if (k.lnv !== t.ver || k.lnt !== t.i) { k.lnv = t.ver; k.lnt = t.i; k.lnOff = false; msg.ln = t.view(p); } } else if (k.lnOff) { k.lnOff = false; k.lnv = 0; msg.ln = 0; } };
  // 夢魘從哪裡走過來：房間裡離桌子遠一點、真人看不太到的地方
  P.entry = function (t) { let b = null, bs = -1e9; for (let i = 0; i < 24; i++) { const q = this.spot(this.rnd() < 0.7 ? 'den' : 'atrium'); if (!q) continue; const d = Math.hypot(q[0] - t.x, q[1] - t.y); let s = -Math.abs(d - 170); for (const p of this.room.players.values()) if (!p.zb && p.alive && Math.hypot(p.x - q[0], p.y - q[1]) < 90) s -= 260; if (s > bs) { bs = s; b = q; } } return b ? { x: b[0], y: b[1] } : { x: t.x + 90, y: t.y }; };
  P.on_losers = function (p) { return this.paper(p, 'losers', this.shame || 0); }; P.on_game = function (p) { return this.tell(p, 'shelf', Math.floor(this.rnd() * 5)); };
};
exports.Table = Table;
