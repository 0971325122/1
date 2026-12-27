'use strict';
/*
 * PIXEL ARENA - 賭場裡的夢魘賭客（V0.56 第 6 批）
 *
 * 夢魘是房間裡的「玩家」（room.addPlayer 的 npc，p.gst = 自己的紀錄），會走路、坐下、下注、贏錢、輸光，一樣升級、降級、破產。不佔真人的人數，不記戰績。
 * 決定怎麼賭的時候只拿得到 table.view(自己) —— 和真人的瀏覽器收到的一模一樣，看不到別人的底牌，也不知道下一局的結果；送的訊息也走同一個 pit.act()，一樣會被檢查。
 *
 * 每個角色的賭法寫在 STYLE（使用者指定：巫妖、歌利亞、杜拉罕、溫迪戈、樂團指揮、福爾圖娜、皮行者；其他人照角色原本的設定）：
 *   bet 一次押身上的幾成（1 = 全押）   ev 多在意賠率（1 = 只押最划算的、0 = 隨便押）   bluff 吹牛、唬人的膽子   nerve 願意跟多大的注   stay 一次坐幾局 [最少, 最多]   like 喜歡的玩法
 * 真人在對賭的桌子等人的時候，summon() 叫最近的一位過來；真人想坐而位子滿了，yield() 讓位。
 *
 * 事件：['GS', 玩家, x, y, 哪一句（SPEAK）]   台詞在 public/js/casinotalk.js
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const CFG = require('../shared/config.js');
const { spread, navOf, cellsOf } = require('./casinolaw.js');
const { GAMES, RULES } = G, T = C.T;

const STYLE = {
  lich: { bet: 0.04, ev: 1, bluff: 0.12, nerve: 0.4, stay: [10, 20], slow: 1.6, like: { jack: 4, french: 3, thirteen: 3, bigsmall: 2 }, kit: 'patient' },
  goliath: { bet: 1, ev: 0.6, bluff: 0.3, nerve: 1, stay: [2, 6], slow: 0.6, like: { bigsmall: 4, holdem: 3, last: 2, amer: 2 }, kit: 'allin' },
  dullahan: { bet: 0.12, ev: 0.7, bluff: 0.85, nerve: 0.75, stay: [5, 12], slow: 0.8, like: { bluff: 7, holdem: 4, race: 2 }, kit: 'liar' },
  wendigo: { bet: 0.1, ev: 0.5, bluff: 0.3, nerve: 0.7, stay: [6, 18], slow: 0.8, like: { slots: 3, last: 3, wheel54: 2, jack: 2 }, kit: 'greedy' },
  conductor: { bet: 0.08, ev: 0.8, bluff: 0.35, nerve: 0.5, stay: [6, 14], slow: 1, like: { french: 4, amer: 3, thirteen: 2, jack: 2 }, kit: 'quitter' },
  fortuna: { bet: 0.1, ev: 0.3, bluff: 0.4, nerve: 0.6, stay: [5, 14], slow: 0.8, like: { wheel54: 5, amer: 3, mini: 3, slots: 2 }, kit: 'sulky' },
  skinwalker: { bet: 0.08, ev: 0.6, bluff: 0.5, nerve: 0.5, stay: [5, 12], slow: 1, like: { bigsmall: 3, sicbo: 3, amer: 2, wheel54: 2 }, kit: 'mimic' },
  // 下面照角色原本的設定推出來的
  vampire: { bet: 0.09, ev: 0.8, bluff: 0.45, nerve: 0.6, stay: [6, 12], slow: 1, like: { jack: 4, holdem: 3, amer: 2 }, kit: 'poised' },           // 沉得住氣，連贏就慢慢加
  succubus: { bet: 0.07, ev: 0.6, bluff: 0.7, nerve: 0.5, stay: [5, 12], slow: 1, like: { holdem: 4, bluff: 4, french: 2 }, kit: 'charmer' },       // 專挑有人的桌，愛演
  marksman: { bet: 0.14, ev: 0.2, bluff: 0.25, nerve: 0.5, stay: [7, 7], slow: 1.2, like: { amer: 5, mini: 4, sicbo: 2 }, kit: 'sniper' },           // 只瞄準一個號碼，第七發一定走
  yulefiend: { bet: 0.06, ev: 0.3, bluff: 0.5, nerve: 0.6, stay: [6, 14], slow: 0.9, like: { slots: 4, wheel54: 3, last: 2 }, kit: 'prankster' },    // 到處撒一點，看別人緊張
  miko: { bet: 0.05, ev: 0.9, bluff: 0.1, nerve: 0.35, stay: [4, 8], slow: 1.2, like: { bigsmall: 3, chain: 3, jack: 2 }, kit: 'modest' },           // 小注，見好就收
  phantom: { bet: 0.12, ev: 0.4, bluff: 0.6, nerve: 0.7, stay: [4, 10], slow: 0.8, like: { holdem: 3, sicbo: 3, bluff: 3, wheel54: 2 }, kit: 'fickle' },   // 每一局換一種押法
  banshee: { bet: 0.06, ev: 0.7, bluff: 0.35, nerve: 0.35, stay: [6, 12], slow: 1.3, like: { french: 4, race: 3, thirteen: 2, chain: 2 }, kit: 'gloomy' }   // 總是押比較不被看好的那一邊
};
const CAST = Object.keys(STYLE), SPEAK = { win: 0, lose: 1, big: 2, broke: 3, sulk: 4, stop: 5, copy: 6, allin: 7, liar: 8, come: 9, accuse: 10, gotcha: 11, sorry: 12, check: 13, busted: 14 };
const STAKE = { chain: 1, last: 1, bluff: 1, thirteen: 1, holdem: 1 };

class Patrons {
  constructor(pit) { this.pit = pit; this.casino = pit.casino; this.room = pit.room; this.list = []; this.next = 0; this.used = 0; this.frozen = false; this.max = null; this.gone = []; }
  get rnd() { return this.pit.rnd; }
  get walk() { return navOf(this.room.map); }

  // ------------------------------------------------------------------ 進場、離場
  add(o) {
    o = o || {}; const R = this.room, busy = new Set(this.list.map((g) => g.who)); let who = o.who; if (!who) { const l = CAST.filter((c) => !busy.has(c)); who = l.length ? l[G.pick(this.rnd, l.length)] : CAST[G.pick(this.rnd, CAST.length)]; }
    const zid = R.nextNpcId(), z = R.addPlayer({ id: 'cp' + zid, emit() {} }, '', { npc: who, zid }); if (!z) return null; const s = this.casino.stateOf(z), lv = o.lv || Math.min(8, 1 + Math.floor(Math.pow(this.rnd(), 1.4) * (who === 'lich' || who === 'conductor' ? 6 : 5)));
    const g = { z, who, S: STYLE[who], seq: 0, px: 0, py: 0, stuck: 0, post: -1, mode: 'calm', f: 0, field: null, goal: null, state: 'roam', at: R.time + 1 + this.rnd() * 3, left: 0, row: 0, spot: null, wait: 0, tilt: 0, t: null, m: null };
    z.gst = g; z.zb = 1; s.base = lv; s.credit = Math.round((G.TIERS[lv].credit || 0) * (1 + this.rnd() * 0.5)); s.in = true; s.armed = false; s.chips = s.seed = Math.round(Math.max(60, Math.min(G.cap(lv), 40000) * (0.8 + this.rnd() * 2.4))); s.lv = lv; this.list.push(g);
    const q = o.at || (o.door ? C.front[G.pick(this.rnd, C.front.length)] : this.somewhere(this.areaFor(g))); R.spawn(z, { x: q.x, y: q.y }); this.pit.cheat.mind.arm(g); z.invulnUntil = 0; g.px = z.x; g.py = z.y; this.casino.ver++; return g;
  }
  drop(g) { const z = g.z; this.pit.up(z); this.pit.drop(z); this.room.removePlayer(z.sid); const i = this.list.indexOf(g); if (i >= 0) this.list.splice(i, 1); this.casino.ver++; }
  // 這一位去得了的地面層區域
  areaFor(g) { const lv = g.z.cz.lv, l = ['hall', 'coin', 'coin']; if (lv >= 2) l.push('jack', 'jack', 'bar', 'bar'); if (lv >= 3) l.push('track'); if (lv >= 4) l.push('dining', 'lounge'); return l[G.pick(this.rnd, l.length)]; }
  spots(id) { this.cells = this.cells || {}; if (this.cells[id]) return this.cells[id]; return (this.cells[id] = cellsOf(this.room.map, C.byId[id]).filter((q) => id !== 'track' || Math.hypot((q[0] - C.TRACK.x) / C.TRACK.w, (q[1] - C.TRACK.y) / C.TRACK.h) > 0.56)); }
  somewhere(id) { const l = this.spots(id), q = l[G.pick(this.rnd, l.length)] || [C.front[0].x, C.front[0].y]; return { x: q[0], y: q[1] }; }
  seen(x, y, r) { for (const p of this.room.players.values()) if (!p.zb && !p.gone && p.alive && C.floorAt(p.x, p.y) === C.floorAt(x, y) && Math.abs(p.x - x) < (r || 300) && Math.abs(p.y - y) < (r || 300) * 0.7) return true; return false; }
  say(g, k) { this.room.events.push(['GS', g.z.id, Math.round(g.z.x), Math.round(g.z.y), SPEAK[k]]); }

  // ------------------------------------------------------------------ 每個 tick
  tick(now) {
    if (!this.casino.law.ready || this.frozen) return; let hum = 0; for (const p of this.room.players.values()) if (!p.zb && !p.gone) hum++; const want = this.max !== null ? this.max : Math.max(3, RULES.nights - Math.floor(hum / 4));
    if (now >= this.next) { const n = this.list.filter((g) => !g.lounge).length; this.next = now + (this.used < want ? 0.12 : 8); if (n < want) { this.add({ door: this.used >= want }); this.used++; } else if (n > want + 1) { const g = this.list.find((q) => !q.lounge && q.state === 'roam' && !q.t && !this.seen(q.z.x, q.z.y)); if (g) this.drop(g); } }
    for (const g of this.list.slice()) { const z = g.z; if (!z.alive) { if (!g.dead) g.dead = now + 14; else if (now >= g.dead) this.drop(g); continue; } this.live(g, now); }
  }
  live(g, now) {
    if (g.lounge) { this.casino.lounge.live(g, now); return; }      // V0.59：在休閒樓層的夢魘歸 server/lounge.js 管
    const s = g.z.cz, law = this.casino.law; if (s.seat || s.mach) { this.casino.law.input(g, 0, g.z.aim); if (now >= g.at) this.play(g, now); return; }
    if (g.t || g.m || g.goal) {                             // 正在走過去
      const to = g.m || (g.t && g.t.d) || g.goal, q = g.m ? g.m : g.t ? this.near(g) : g.goal; if (!q) { this.lose(g); return; } const d = Math.hypot(q.x - g.z.x, q.y - g.z.y); void to;
      if (d < (g.t ? 22 : 12)) { if (g.m) { const m = g.m; g.m = null; if (this.pit.machine(g.z, m)) this.settleIn(g, now); } else if (g.t) { const t = g.t; g.t = null; if (this.pit.sit(g.z, t.d)) this.settleIn(g, now); } else { g.goal = null; g.at = now + 1 + this.rnd() * 4; if (g.state === 'out') { this.drop(g); return; } } g.field = null; law.input(g, 0, g.z.aim); return; }
      if (now > g.giveUp) { this.lose(g); return; } if (!g.field || g.fx !== q.x || g.fy !== q.y) { g.field = spread(this.walk, q.x, q.y, 400, g.field); g.fx = q.x; g.fy = q.y; } law.toward(g, g.field, q, g.rush ? CFG.IN.SPRINT : 0, d); return;
    }
    law.input(g, 0, g.z.aim); if (now >= g.at) this.choose(g, now);
  }
  lose(g) { g.t = null; g.m = null; g.goal = null; g.field = null; g.rush = false; g.at = this.room.time + 1; }
  near(g) { const t = g.t, i = t.free(g.z.x, g.z.y); if (i < 0) return null; return t.d.seats[i]; }
  settleIn(g, now) { g.state = 'sit'; g.rush = false; g.row = 0; const [a, b] = g.S.stay; g.left = a + G.pick(this.rnd, b - a + 1); g.base = g.z.cz.chips; g.at = now + 0.6 + this.rnd(); }

  // 接下來做什麼：破產就走人；不然挑一張喜歡、進得去、坐得起的桌子，偶爾到處走走
  choose(g, now) {
    const s = g.z.cz, r = this.rnd; g.giveUp = now + 40; if (g.state === 'out' || s.chips < 5) { if (g.state !== 'out') { g.state = 'out'; this.say(g, 'broke'); } g.goal = C.front[G.pick(r, C.front.length)]; g.giveUp = now + 60; return; }
    if (r() < 0.22) { g.state = 'roam'; g.goal = this.somewhere(this.areaFor(g)); return; } const l = []; let sum = 0;
    for (const t of this.pit.tables) { if (t.d.f !== 0 || t.d.lv > s.lv || t.locked || t.g.kind === 'race' || s.chips < t.min * (t.g.worst || 1) * 2) continue; const i = t.free(g.z.x, g.z.y); if (i < 0) continue; let w = (g.S.like[t.g.id] || 0.6) * (STAKE[t.g.id] ? 0.4 : 1); if (g.S.kit === 'charmer' && t.people) w *= 2; l.push([w, t]); sum += w; }
    const sl = g.S.like.slots || 0.4; let k = r() * (sum + sl); if (k < sl) { const ms = Object.values(C.machines).filter((m) => m.f === 0 && !this.pit.ring.has(m.id)); g.m = ms[G.pick(r, ms.length)]; g.state = 'go'; return; } k -= sl; for (const q of l) { k -= q[0]; if (k <= 0) { g.t = q[1]; g.state = 'go'; return; } } g.goal = this.somewhere('hall');
    if (g.S.like.race && s.lv >= 3 && r() < 0.5) this.races(g);
  }
  // 賽馬：看公開的三項和看得到的樣子，不知道真正的狀態
  races(g) { const T0 = this.pit.race, v = T0.view(g.z); if (v.r || v.u < 6 || g.z.cz.lv < 3) return; const w = v.h.map((h, i) => G.power(h, v.l[i] * 0.6) * (this.pit.cheat.word && this.pit.cheat.word.k === i ? (this.pit.cheat.word.up ? 1.5 : 0.6) : 1) * v.o[i]); let k = 0; for (let i = 1; i < 6; i++) if (w[i] > w[k]) k = i; const n = this.size(g, T0.min); if (n) T0.put(g.z, k, n); }

  // 這一次押多少：照個性抓身上的幾成，落在最低和上限之間
  size(g, min) {
    const s = g.z.cz, S = g.S, top = Math.min(G.cap(s.lv), s.chips); if (top < min) return 0; let k = S.bet; if (S.kit === 'allin') return top; if (S.kit === 'greedy' && s.run > 0) k *= 1 + s.run * 0.8; if (S.kit === 'poised' && s.run > 1) k *= 1.5; if (g.tilt > 0) k *= 2.2; k *= 0.8 + this.rnd() * 0.5; k *= this.pit.cheat.knack.bold(g.z); let n = Math.max(min, Math.min(top, s.chips * k)); const step = n >= 1000 ? 100 : n >= 100 ? 10 : n >= 20 ? 5 : 1; n = Math.max(min, Math.floor(n / step) * step); return Math.min(n, top);
  }
  leave(g, why) { if (why) this.say(g, why); this.pit.up(g.z); g.state = 'roam'; g.t = g.m = g.goal = null; g.field = null; g.at = this.room.time + 1.5 + this.rnd() * 4; g.tilt = 0; if (why === 'sulk') { g.goal = this.somewhere('hall'); g.giveUp = this.room.time + 40; } }

  // ------------------------------------------------------------------ 坐著的時候：看自己看得到的東西，決定下一步
  play(g, now) {
    const s = g.z.cz, S = g.S, pace = S.slow * (0.7 + this.rnd() * 0.8); g.at = now + 0.7 * pace; if (s.mach) { this.slot(g, now); return; } const t = s.seat.t, v = this.pit.view(t, g.z), k = t.g.kind;
    if (k === 'spots') this.spots1(g, v, t, now); else if (k === 'jack') this.jack(g, v, t, now); else this.versus(g, v, t, k, now);
  }
  enough(g) { return g.left <= 0 || g.z.cz.chips < 5; }
  slot(g, now) { const s = g.z.cz, M = s.mach; if (now < M.until + 0.3) return; if (this.enough(g) || s.chips < 5) { this.leave(g, s.chips < 5 ? 'broke' : 0); return; } g.left--; const l = [50, 20, 5].filter((n) => n <= Math.min(s.chips, G.cap(s.lv))); const n = g.S.kit === 'allin' ? l[0] : l[l.length - 1 - (s.chips > 600 && l.length > 1 ? 1 : 0)]; this.pit.act(g.z, ['g', 'spin', n]); g.at = now + 2.6 + this.rnd() * 2; }
  spots1(g, v, t, now) {
    if (v.ph !== 'bet') { g.betR = -1; if (v.ph === 'spin') this.pit.cheat.mind.late(g, t); return; } if (g.betR === v.n) return; if (this.enough(g) || g.z.cz.chips < t.min) { this.leave(g, g.z.cz.chips < 5 ? 'broke' : 0); return; } if (v.u < 1.2 || (this.rnd() < 0.35 && v.u > 5)) return; g.betR = v.n; g.left--;
    const S = g.S, r = this.rnd, L = t.g.spots, n = this.size(g, t.min); if (!n) return; if (S.kit === 'allin') this.say(g, 'allin');
    const id = (q) => t.g.at[q], even = L.filter((q) => q.even || q.pay === 1).map((q) => q.i), cheap = L.map((q) => [this.edge(t.g, q.i), q.i]).sort((a, b) => a[0] - b[0]), best = cheap.filter((q) => q[0] < cheap[0][0] + 0.004).map((q) => q[1]); let pickI = this.pit.cheat.mind.lean(g, t);
    if (pickI !== undefined) { this.pit.act(g.z, ['g', 'b', pickI, n]); return; } if (S.kit === 'mimic') { const w = this.pit.lastWin[t.g.id]; if (w && w.bets && w.p !== g.z && now - w.t < 60) { pickI = [...w.bets].sort((a, b) => b[1] - a[1])[0][0]; if (r() < 0.4) this.say(g, 'copy'); } }
    if (S.kit === 'sulky' && g.tilt > 0 && g.spot !== null && g.spot < L.length) pickI = g.spot;                        // 鬧脾氣：偏要押同一格，押更大
    if (S.kit === 'sniper') { if (g.lock === undefined || !L[g.lock] || L[g.lock].num === undefined) { const q = L.filter((x) => x.num !== undefined); if (q.length) g.lock = q[G.pick(r, q.length)].i; } if (g.lock !== undefined && L[g.lock]) pickI = g.lock; }
    if (S.kit === 'prankster' || S.kit === 'fickle') { const m = S.kit === 'fickle' ? 1 + G.pick(r, 3) : 3; let c = Math.max(t.min, Math.floor(n / m)), room = Math.min(g.z.cz.chips, G.cap(g.z.cz.lv)); for (let i = 0; i < m && room >= c; i++) { this.pit.act(g.z, ['g', 'b', G.pick(r, L.length), c]); room -= c; } return; }
    if (S.kit === 'gloomy' && even.length && v.h && v.h.length) { const l = even.map((i) => [v.h.reduce((a, o) => a + (t.g.back(i, o) > 1 ? 1 : 0), 0), i]).sort((a, b) => a[0] - b[0]); pickI = l[0][1]; }
    if (pickI === undefined) pickI = r() < S.ev ? best[G.pick(r, best.length)] : G.pick(r, L.length); g.spot = pickI; void id; this.pit.act(g.z, ['g', 'b', pickI, n]);
  }
  edge(g, i) { g.edges = g.edges || []; if (g.edges[i] === undefined) { let e = 0; for (const [o, p] of g.all()) e += p * g.back(i, o); g.edges[i] = 1 - e; } return g.edges[i]; }
  jack(g, v, t, now) {
    const me = v.s.find((q) => q[0] === v.me); if (!me) return; if (v.ph === 'bet') { if (me[2]) return; if (this.enough(g) || g.z.cz.chips < t.min) { this.leave(g, g.z.cz.chips < 5 ? 'broke' : 0); return; } if (v.u < 1 || this.rnd() < 0.3) return; g.left--; const n = this.size(g, t.min); if (n) this.pit.act(g.z, ['g', 'b', 0, n]); if (n && g.S.kit === 'allin') this.say(g, 'allin'); return; }
    if (v.ph !== 'play' || v.t !== v.me) return; const h = me[3][v.k]; if (!h) return; let a = G.basic(h[0], v.d[0], !!(v.can & 1), !!(v.can & 2)); const n = G.points(h[0]).n; if (this.pit.cheat.mind.flip(g)) a = a === 'h' ? 's' : 'h'; if (g.S.ev < 0.7 && this.rnd() < 0.18) a = n < 17 ? 'h' : 's'; if (g.S.kit === 'greedy' && n === 17 && this.rnd() < 0.3) a = 'h'; this.pit.act(g.z, ['g', a]); g.at = now + (0.8 + this.rnd() * 0.9) * g.S.slow;
  }
  versus(g, v, t, k, now) {
    const me = v.s.find((q) => q[0] === v.me); if (!me) return; const act = (...a) => this.pit.act(g.z, ['g', ...a]), r = this.rnd;
    if (v.ph === 'wait' || v.ph === 'ready') { if (me[2] & 1) { let hum = false; for (const q of t.sitting()) if (!q.p.gst) hum = true; if (!hum && v.ph === 'wait' && (g.idle = (g.idle || 0) + 1) > 14) { g.idle = 0; this.leave(g); } return; } if (!t.afford(g.z) || g.left <= 0) { this.leave(g, g.z.cz.chips < 5 ? 'broke' : 0); return; } g.left--; g.idle = 0; act('join', 1); return; }
    if (v.ph === 'show' || !(me[2] & 2) || me[2] & 4) return;
    if (k === 'chain') { if (v.ph === 'roll' && v.t === v.me) act('roll'); return; }
    if (k === 'last') { if (v.ph === 'roll' && v.pl.indexOf(v.me) >= 0) act('roll'); return; }
    if (k === 'thirteen') { if (v.ph !== 'set' || v.ok.indexOf(v.me) >= 0) return; g.setN = (g.setN || 0) + 1; if (g.setN > 4 + r() * 6) { g.setN = 0; act('ok'); } return; }
    if (k === 'bluff') { if (v.ph === 'turn' && v.t === v.me) this.bluff(g, v, act, now); return; }
    if (k === 'holdem') { if (v.ph === 'turn' && v.t === v.me) this.holdem(g, v, act, now, t); else if (r() < 0.012) act('tell', G.pick(r, 3)); }
  }
  // 吹牛：自己有幾個、別人湊得出來的機會；膽子大的人喊得比手上多
  bluff(g, v, act, now) {
    const r = this.rnd, S = g.S, mine = v.my, rest = v.all - mine.length, cnt = (f) => G.countFace(mine, f); let top = 6; for (let f = 2; f <= 6; f++) if (cnt(f) >= cnt(top)) top = f; g.at = now + (0.8 + r() * 1.2) * S.slow; if (g.mull !== v.n * 100 + (v.bid ? v.bid[0] * 7 + v.bid[1] : 0)) { g.mull = v.n * 100 + (v.bid ? v.bid[0] * 7 + v.bid[1] : 0); return; }
    if (!v.bid) { const n = Math.max(1, Math.min(v.all, Math.round(cnt(top) + rest / 3 * (0.35 + S.bluff * 0.7) + (r() - 0.5)))); act('bid', n, r() < S.bluff * 0.4 ? 2 + G.pick(r, 5) : top); return; }
    if (this.pit.cheat.mind.flip(g)) { act('open'); return; } const [n, f] = v.bid, ok = G.atLeast(rest, n - cnt(f)); if (ok < 0.28 + (1 - S.nerve) * 0.16 - S.bluff * 0.08) { act('open'); return; }
    // 找一個比上一個大、又最可信的喊法
    let best = null, bp = -1; for (let q = 2; q <= 6; q++) { const m = q > f ? n : n + 1; if (m > v.all) continue; const p = G.atLeast(rest, m - cnt(q)) + (r() - 0.5) * 0.14; if (p > bp) { bp = p; best = [m, q]; } } if (!best || bp < ok * 0.55 - S.bluff * 0.25) { act('open'); return; } if (r() < S.bluff * 0.22 && best[0] + 1 <= v.all) best[0]++; if (S.kit === 'liar' && r() < 0.3) this.say(g, 'liar'); act('bid', best[0], best[1]);
  }
  // 德州：用自己的兩張和公共牌隨機發完幾十次，估贏的機會；再看要付多少、自己的個性
  chance(my, board, foes) { const seen = new Set(my.concat(board)), left = []; for (let c = 0; c < 52; c++) if (!seen.has(c)) left.push(c); const N = 44, k = Math.min(foes, 4), r = this.rnd; let w = 0; for (let i = 0; i < N; i++) { const need = 5 - board.length + 2 * k; for (let j = 0; j < need; j++) { const q = j + G.pick(r, left.length - j), t = left[j]; left[j] = left[q]; left[q] = t; } const b = board.concat(left.slice(0, 5 - board.length)), me = G.best(my.concat(b)); let ok = 1; for (let f = 0; f < k; f++) { const at = 5 - board.length + f * 2, s = G.best([left[at], left[at + 1]].concat(b)); if (s > me) { ok = 0; break; } if (s === me) ok = 0.5; } w += ok; } return w / N; }
  holdem(g, v, act, now) {
    const r = this.rnd, S = g.S, q = v.q.find((x) => x[0] === v.me), foes = v.q.filter((x) => x[0] !== v.me && x[3] !== 1).length; if (g.brood !== v.n * 10 + v.str + v.hi) { g.brood = v.n * 10 + v.str + v.hi; g.p = this.chance(v.my, v.bo, foes); const strong = g.p > 1.4 / (foes + 1), sly = r() < 0.6 ? strong : !strong; if (r() < 0.45) act('tell', sly ? 0 : r() < 0.5 ? 1 : 2); g.at = now + (1.2 + r() * 2.6) * S.slow * (r() < 0.15 ? 2 : 1); return; }      // 小動作：六成是真的
    const need = v.hi - q[2], pot = v.pot, odds = need / (pot + need), fair = 1 / (foes + 1), p = g.p + (S.nerve - 0.5) * 0.08 + (g.tilt > 0 ? 0.08 : 0) + this.pit.cheat.knack.misread(g.z, this.pit.tables[v.i]), KN = this.pit.cheat.knack; if (need && !KN.rash(g.z) && KN.folds(g.z)) { act('fold'); return; } if (KN.rash(g.z) && r() < 0.55) { const to = Math.min(v.max, Math.max(v.more, Math.floor(v.hi + pot * 0.8))); if (to > v.hi && act('raise', to) !== false && this.pit.tables[v.i].view(g.z).t !== v.me) return; act('call'); return; } if (S.kit === 'allin' && (p > fair * 0.9 || r() < 0.25)) { this.say(g, 'allin'); act('all'); return; }
    const H = g.hint && this.room.time < g.hint.until ? g.hint.b : -1; g.hint = null; if (need && (H === 3 || H === 1 || this.pit.cheat.mind.flip(g))) { act('fold'); return; } if (H === 2 || H === 0) { act('call'); return; } const bluff = r() < S.bluff * 0.16; if (p > fair * 1.75 || bluff) { const to = Math.min(v.max, Math.max(v.more, Math.floor(v.hi + pot * (0.4 + r() * 0.5)))); if (to > v.hi && r() < 0.75) { if (act('raise', to) !== false) { /* 不夠加就改跟 */ } if (v.t === v.me && this.pit.tables[v.i].view(g.z).t !== v.me) return; } act('call'); return; }
    if (!need || p > odds * (1.15 - S.nerve * 0.3) + 0.02) act('call'); else act('fold');
  }

  // ------------------------------------------------------------------ 結算的時候 pit.settle 會叫：心情、台詞、要不要走
  result(p, net, o) {
    const g = p.gst, S = g.S, s = p.cz; if (o.game === 'race') return; const r = this.rnd(); if (net > 0) { if (net > s.seed * 0.5 && r < 0.6) this.say(g, 'big'); else if (r < 0.12) this.say(g, 'win'); g.tilt = 0; if (S.kit === 'greedy') g.left += 1; if (S.kit === 'modest' && s.chips > g.base * 1.3) g.left = 0; if (S.kit === 'poised' && s.chips > g.base * 1.8) g.left = Math.min(g.left, 1); }
    else if (net < 0) { if (S.kit === 'quitter' && s.run <= -3) { g.left = 0; g.quit = true; this.say(g, 'stop'); return; } if (S.kit === 'sulky') { if (s.run <= -4) { g.left = 0; this.say(g, 'sulk'); } else if (s.run <= -2 || r < 0.3) { if (!g.tilt) this.say(g, 'sulk'); g.tilt = 2; } return; } if (r < 0.1) this.say(g, 'lose'); }
  }

  // ------------------------------------------------------------------ 真人的桌子缺人：叫一位過來
  // 自己慢慢晃過來的不算「已經叫到了」（可能要走四十秒），一樣可以叫他快一點
  summon(t) {
    let on = 0; for (const g of this.list) if (g.t === t && g.rush) on++; const free = t.seats.filter((q) => !q).length; if (on >= free || this.frozen) return null; const need = Math.max(t.worst() * 3, 60), fit = (g) => !g.lounge && g.z.alive && g.z.cz.lv >= t.d.lv && t.afford(g.z) && g.z.cz.chips >= t.worst() * 2 && !(g.t === t && g.rush) && !(g.z.cz.seat && (g.z.cz.seat.t === t || g.z.cz.seat.t.live(g.z.cz.seat.t.seatOf(g.z)) || g.z.cz.seat.t.humans)) && g.state !== 'out'; let b = null, bd = 1e9;
    for (const g of this.list) { if (!fit(g)) continue; const d = Math.hypot(g.z.x - t.d.x, g.z.y - t.d.y) + (C.floorAt(g.z.x, g.z.y).i === t.d.f ? 0 : 3000) - (g.S.like[t.g.id] || 0) * 40 - this.fans(t, g) * 60; if (d < bd) { bd = d; b = g; } }
    if (!b) {                                               // 沒有人夠格：換一位進來（把一位沒人看到的送走）
      const o = this.list.find((g) => !g.lounge && g.t !== t && !this.seen(g.z.x, g.z.y) && !(g.z.cz.seat && g.z.cz.seat.t.humans)); if (o) this.drop(o); else if (this.list.filter((g) => !g.lounge).length >= RULES.nights + 6) return null; const l = CAST.filter((c) => !this.list.some((g) => g.who === c)).sort((x, y) => (STYLE[y].like[t.g.id] || 0) - (STYLE[x].like[t.g.id] || 0) + (this.rnd() - 0.5) * 3); b = this.add({ who: l[0], lv: Math.max(t.d.lv, G.TIERS.findIndex((q) => q.max >= t.worst())) }); if (!b) return null; b.z.cz.chips = b.z.cz.seed = Math.max(b.z.cz.chips, Math.round(need * (1 + this.rnd() * 2)));
    }
    if (b.z.cz.seat || b.z.cz.mach) this.pit.up(b.z); this.lose(b); if (!this.seen(b.z.x, b.z.y)) { const q = this.entry(t); if (q) { b.z.x = q.x; b.z.y = q.y; b.z.hFrom = this.room.tick; b.px = q.x; b.py = q.y; } } b.t = t; b.state = 'go'; b.rush = true; b.giveUp = this.room.time + 14; b.f = t.d.f; if (this.rnd() < 0.4) this.say(b, 'come'); return b;
  }
  // V0.59：和這一桌的真人一起吃過飯的夢魘，比較願意過來
  fans(t, g) { let n = 0; for (const q of t.sitting()) if (!q.p.gst) n = Math.max(n, this.casino.lounge.fondOf(q.p, g.who)); return n; }
  // 從哪裡走過來：同一區裡離桌子遠一點、真人看不太到的地方；小房間就在門邊
  entry(t) { const A = C.areaAt(t.d.seats[0].x, t.d.seats[0].y); if (!A) return null; const l = this.spots(A.id); let b = null, bs = -1e9; for (let i = 0; i < 30; i++) { const q = l[G.pick(this.rnd, l.length)]; if (!q) break; const d = Math.hypot(q[0] - t.d.x, q[1] - t.d.y); let s = -Math.abs(d - 190); for (const p of this.room.players.values()) if (!p.zb && p.alive && Math.hypot(p.x - q[0], p.y - q[1]) < 120) s -= 300; if (s > bs) { bs = s; b = q; } } return b && { x: b[0], y: b[1] }; }
  yield(t) { for (const q of t.sitting()) if (q.p.gst && !t.live(q)) { this.leave(q.p.gst); return true; } return false; }
  // 夢魘走近的門會打開（等級夠才行）
  doorsFor(near, D) { for (const g of this.list) { const z = g.z; if (!z.alive || z.cz.seat || z.cz.mach) continue; for (const d of this.casino.perFloor[C.floorAt(z.x, z.y) ? C.floorAt(z.x, z.y).i : 0]) { const b = d.leafBox; if (d.gate > z.cz.lv && d.gate !== 0) { const c = d.axis === 'y' ? z.y - b.y - b.h / 2 : z.x - b.x - b.w / 2; if (c * d.side <= 0) continue; } if (d.kind === 'brick' || d.kind === 'vault' || this.casino.locked.has(d.i)) continue; if (Math.hypot(Math.max(b.x - z.x, 0, z.x - b.x - b.w), Math.max(b.y - z.y, 0, z.y - b.y - b.h)) < D.near) near.add(d.i); } } }
}
module.exports = { Patrons, STYLE, CAST, SPEAK };
void GAMES;
