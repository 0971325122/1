'use strict';
/*
 * PIXEL ARENA - 夢魘賭客怎麼出千、怎麼抓千（V0.57；其他的賭法在 server/patrons.js）
 *
 * 出千：每個角色有自己的誠實程度（shared/cheat.js 的 honest，歌利亞和巫女是 0）。疑心高、有人盯著就收手，快輸光的時候會冒險。
 *   走的路和真人一樣：begin() 拿到節奏、過一會兒 release()，手會抖，所以有時候完美、有時候失手。只用 lack() 說做得到的招。
 * 抓千：照推理模式（server/mind-reason.js）的做法——線索 → 假設 → 把握 → 做法，但是只用這裡看得見、聽得到的東西：
 *   saw() 收到的動作（和真人的瀏覽器收到的 GT 一模一樣；普通的動作偶爾會看錯，所以會冤枉人）、連贏幾局、同一個動作重複幾次、手上的骰子怪不怪、紅黑開得太偏。
 *   每一條線索是「出千的人有這個現象的機會是老實人的幾倍」，乘起來得到把握；一定留一成左右給「我沒想到的情況」，所以把握有上限。
 *   把握到 SURE 才指認；一半一半的時候先驗牌、驗骰，或盯著他繼續看；驗過沒事、或指認錯了，對那個人的懷疑就放下。
 *   貪心或不老實的角色，偶爾不公開指認，改成私下要好處。
 * 永遠不讀 Sleight 的紀錄（recs）或別人的 p.cz.ch。
 */
const X = require('../shared/cheat.js');
const G = require('../shared/gamble.js');
const { SURE, OTHER } = require('./mind-reason.js');
const { RULES: R, TRICKS, byId: ID } = X;

const PRIOR = 0.1, CAP = 1 - OTHER, FADE = 45;                // 一開始覺得一個人出千的機會、把握的上限、線索幾秒後淡掉一半
const OWN = [6, 24, 60];                                      // 專屬千術的破綻很特別：看到一次就很有把握
const LR = [3.2, 7, 15], MISREAD = 0.1, MISLR = 2.6;         // 看到破綻（很小、看得見、很大）是老實人的幾倍；把普通動作看錯的機會、看錯了算幾倍
const WINS = [[7, 3.2], [5, 2.1], [3, 1.4]];                 // 連贏幾局
const SLY = { wendigo: 0.35, skinwalker: 0.45, succubus: 0.4, phantom: 0.35, yulefiend: 0.3, dullahan: 0.25 };      // 私下要好處的機會
const CAT = {}; TRICKS.forEach((q) => { if (q.tell) CAT[q.tell] = q.cat; }); for (let i = 30; i < 50; i++) CAT[i] = 'knack';
const catOf = (t) => (t.g.kind === 'jack' || t.g.kind === 'thirteen' || t.g.kind === 'holdem' ? 'card' : t.g.wheel ? 'wheel' : t.g.kind === 'race' ? 'race' : 'dice');
const TOOL = { jack: 'spare', holdem: 'spare', thirteen: 'spare', bigsmall: 'dice', sum7: 'dice', sicbo: 'dice', chain: 'dice', last: 'dice', bluff: 'dice', mini: 'magnet', amer: 'magnet', french: 'magnet' };

class CheatMind {
  constructor(sl) { this.sl = sl; this.pit = sl.pit; this.at = 0; this.stats = { blamed: 0, right: 0, wrong: 0, checks: 0, tricks: 0, deals: 0 }; }
  get rnd() { return this.pit.rnd; }
  get now() { return this.sl.now; }
  say(p, k) { this.pit.patrons.say(p.gst, k); }

  // ------------------------------------------------------------------ 線索
  book(g, q) { const n = g.notes || (g.notes = new Map()); let e = n.get(q.id); if (!e) n.set(q.id, e = { p: q, odds: {}, at: this.now, hot: -1e9, seen: {}, why: [] }); return e; }
  clue(g, q, cat, lr, why) { if (this.sl.knack.fond(g.z, q) || this.pit.casino.lounge.friend(g.who, q)) return; const e = this.book(g, q), k = Math.pow(0.5, (this.now - e.at) / FADE); for (const c in e.odds) e.odds[c] = Math.pow(e.odds[c], k); e.at = this.now; e.odds[cat] = (e.odds[cat] || 1) * lr; e.hot = this.now; e.why.push([cat, why, Math.round(lr * 10) / 10]); if (e.why.length > 8) e.why.shift(); g.judge = Math.min(g.judge || 1e9, this.now + 0.7 + this.rnd() * 1.6); }
  // 把握：先驗 × 線索 × 連贏，最多 CAP
  belief(g, q, cat) { const e = g.notes && g.notes.get(q.id); if (!e) return 0; let o = PRIOR / (1 - PRIOR) * Math.pow(e.odds[cat] || 1, Math.pow(0.5, (this.now - e.at) / FADE)); const run = q.cz.run || 0; for (const [n, k] of WINS) if (run >= n) { o *= k; break; } return Math.min(CAP, o / (1 + o)); }
  saw(q, p, code, size) {
    const g = q.gst, c = q.cz.ch; if (c && c.owe === p.id) return; if (code < 50) { const k = CAT[code] || 'card'; this.clue(g, p, k, (k === 'knack' ? OWN : LR)[size] || 3, 'tell'); return; }
    const e = this.book(g, p); e.seen[code] = (e.seen[code] || 0) + 1; const t = this.sl.tableOf(p), cat = t ? catOf(t) : 'race'; if (e.seen[code] === 4) this.clue(g, p, cat, 1.6, 'again'); else if (this.rnd() < MISREAD) this.clue(g, p, cat, MISLR, 'maybe');
  }
  doubt(q, p, cat, w) { if (this.rnd() < w * 4) this.clue(q.gst, p, cat, 1.8, 'afterthought'); }
  signal(q, p, b) { const g = q.gst; if (this.sl.obeys(q, p)) g.hint = { b, until: this.now + 14 }; else this.clue(g, p, 'card', 1.5, 'signal'); }
  // 驗過了：沒事的話大家都放心一點
  checked(t, by) { for (const s of t.sitting()) if (s.p.gst && s.p.gst.notes) for (const e of s.p.gst.notes.values()) for (const c in e.odds) if (c === catOf(t)) e.odds[c] = by === e.p ? e.odds[c] * 3 : Math.min(1, e.odds[c]); }
  right(p, q) { this.stats.right++; this.say(p, 'gotcha'); const e = p.gst.notes && p.gst.notes.get(q.id); if (e) e.odds = {}; }
  cleared(p, q) { if (p.gst) { this.stats.wrong++; const e = p.gst.notes && p.gst.notes.get(q.id); if (e) e.odds = {}; this.say(p, 'sorry'); } for (const o of this.pit.patrons.list) if (o.notes && o.notes.has(q.id)) { const e = o.notes.get(q.id); for (const c in e.odds) e.odds[c] = Math.sqrt(e.odds[c]); } }

  // ------------------------------------------------------------------ 每半秒一次
  tick(now) { if (now < this.at) return; this.at = now + 0.5; if (this.pit.patrons.frozen) return; for (const g of this.pit.patrons.list.slice()) { const z = g.z; if (!z.alive || !z.cz || g.state === 'out') continue; this.gaze(g, now); if (g.judge && now >= g.judge) { g.judge = 0; this.judge(g, now); } if (z.cz.seat) this.tempt(g, now); } }
  // 坐著的時候偶爾盯著同桌的一個人看
  gaze(g, now) { const z = g.z, c = this.sl.st(z), t = this.sl.tableOf(z); if (!t) { if (c.eye) c.eye = 0; return; } if (now < (g.eyeAt || 0)) return; g.eyeAt = now + 6 + this.rnd() * 9; const l = [...t.sitting()].filter((s) => s.p !== z && !s.away).map((s) => s.p); if (!l.length || this.sl.blind(z)) { c.eye = 0; return; } let b = null, bv = 0.24; for (const q of l) { const v = this.belief(g, q, catOf(t)); if (v > bv) { bv = v; b = q; } } c.eye = b ? b.id : this.rnd() < 0.34 ? l[G.pick(this.rnd, l.length)].id : 0; }
  judge(g, now) {
    const z = g.z, c = this.sl.st(z); if (now < c.lock || !g.notes || this.sl.blind(z)) return; let best = null; for (const e of g.notes.values()) { const q = e.p; if (this.pit.gone(q) || !q.alive || Math.hypot(q.x - z.x, q.y - z.y) > R.blame.near || c.owe === q.id) continue; for (const cat in e.odds) { const v = this.belief(g, q, cat); if (!best || v > best.v) best = { q, cat, v, e }; } } if (!best || best.v < 0.36) return;
    if (this.sl.knack.cowed(z, best.q)) return;                // 被威懾：沒有人敢先開口
    const t = this.sl.tableOf(z), hot = now - best.e.hot < R.blame.window; if (best.v >= SURE && hot) {
      if (this.rnd() < (SLY[g.who] || 0)) { this.stats.deals++; this.sl.deal(z, best.q.id, this.rnd() < 0.6 ? 0 : 1); g.judge = 0; best.e.odds = {}; return; }
      if (this.sl.rank(this.sl.knack.facing(best.q)) - z.cz.lv >= R.blame.gap && this.rnd() < 0.6) { this.sl.eye(z, best.q.id); return; } this.stats.blamed++; this.say(z, 'accuse'); this.sl.blame(z, best.q.id, X.CATS.indexOf(best.cat)); return;
    }
    // 沒把握：先驗，或繼續看
    if (t && best.v > 0.42 && best.cat === catOf(t) && t.cx && now >= t.cx.checkAt && z.cz.chips > 60 && this.rnd() < 0.6) { this.stats.checks++; this.say(z, 'check'); this.sl.check(z); return; } this.sl.eye(z, best.q.id); g.eyeAt = now + 12;
  }

  // ------------------------------------------------------------------ 要不要出千
  honest(g) { return R.honest[g.who] === undefined ? 0.2 : R.honest[g.who]; }
  // 進場的時候身上帶不帶工具：越不老實越可能
  arm(g) { const d = this.honest(g), l = ['dice', 'spare', 'magnet', 'ball']; if (this.rnd() < d * 0.8) this.sl.give(g.z, X.toolAt[l[G.pick(this.rnd, l.length)]]); if (this.rnd() < d * 0.4) this.sl.give(g.z, X.toolAt[l[G.pick(this.rnd, l.length)]]); const x = this.sl.xp(g.z); for (const q of TRICKS) if (this.rnd() < d * 0.6) x[q.id] = G.pick(this.rnd, 24); }
  tempt(g, now) {
    const z = g.z, c = this.sl.st(z), s = z.cz, t = this.sl.tableOf(z), x = t.cx; if (c.mg) return; if (this.sl.knack.tempt(g, now)) return; const d = this.honest(g), broke = s.chips < s.seed * 0.35;
    if (x.fake && x.fake.by === z && (g.left <= 1 || c.susp > 60) && now >= (g.backAt || 0)) { g.backAt = now + 3; this.go(g, 'dswap'); return; }      // 走之前把骰子換回來
    if (c.susp > 62 && (c.sleeve || c.die)) { this.sl.drop(z, c.sleeve ? -1 : -2); return; } if (!d || now < (g.trickAt || 0)) return; g.trickAt = now + 5 + this.rnd() * 7; const eyes = this.sl.watchers(z).length; if (c.susp > (broke ? 80 : 50) || c.search || (eyes && this.rnd() > (broke ? 0.4 : 0.06))) return;
    if (this.rnd() > d * (broke ? 0.75 : 0.34) * (c.caught ? 0.35 : 1) * ((s.run || 0) >= 3 ? 0.4 : 1)) return; const l = this.plans(g, t, c); for (const [id, a, b] of l) if (!this.sl.lack(z, ID[id].i, a, b)) { this.go(g, id, a, b); return; }
  }
  // 這張桌子上想做的事，先後就是喜歡的程度
  plans(g, t, c) {
    const k = t.g.id, z = g.z, r = this.rnd, foe = [...t.sitting()].filter((s) => s.p !== z).map((s) => s.p.id), l = []; if (X.CARDS.indexOf(k) >= 0) { l.push(['swap']); if (r() < 0.6) l.push(['palm']); if (r() < 0.5) l.push(['crimp']); if (foe.length) l.push(['gaze', foe[G.pick(r, foe.length)]]); if (k === 'holdem' || this.sl.right(z, t)) l.unshift(r() < 0.5 ? ['second'] : ['under', z.id]); return l; }
    if (X.HOUSE_DICE.indexOf(k) >= 0) { if (!c.tune && !(t.cx.fake)) l.push([r() < 0.6 ? 'bias' : 'load', 6]); if (!t.cx.fake && c.tune) l.push(['dswap']); return l; }
    if (k === 'chain' || k === 'last' || k === 'bluff') { const p = c.roll && c.roll.t === t ? c.roll.l.reduce((a, b) => a + b, 0) : 0; if (k !== 'bluff' && p >= 9) l.push(['dfake']); if (k !== 'chain') l.push(['dsteal']); if (k === 'bluff' && foe.length) l.push(['gaze', foe[G.pick(r, foe.length)]]); return l; }
    if (t.g.wheel) { const at = t.g.wheel[G.pick(r, t.g.wheel.length)]; l.push(['magnet', at], ['fastball']); return l; } return l;
  }
  // 出手：和真人一樣先拿到節奏，過一會兒放開；手會抖
  go(g, id, a, b) {
    const z = g.z, q = ID[id], m = this.sl.begin(z, q.i, a, b); if (!m || m === true) return; this.stats.tricks++; const off = (this.rnd() + this.rnd() + this.rnd() - 1.5) * 0.17, at = Math.max(0.1, (m.at + off) * m.dur); this.sl.after(at, () => { if (this.sl.room.byId.get(z.id) !== z || !this.sl.st(z).mg) return; this.sl.release(z, Math.round(at * 1000)); const x = this.sl.tableOf(z) && this.sl.tableOf(z).cx; if (x && x.mag && x.mag.by === z) g.aim = { t: this.sl.tableOf(z), l: x.mag.l }; });
  }
  did() {}
  // 押格子的時候押哪裡：動過手腳就押那邊。回傳 undefined = 照原本的
  lean(g, t) { const z = g.z, x = t.cx; if (x.fake && x.fake.by === z && x.fake.kind !== 'plain') { const at = t.g.at; return at.big !== undefined ? at.big : at.over; } if (x.mag && x.mag.by === z) { const l = x.mag.l, n = l[G.pick(this.rnd, l.length)]; return t.g.at['n' + n]; } if (x.rig && x.rig.by === z) return t.g.at[x.rig.color ? 'black' : 'red']; return undefined; }
  // 加速球：看到大概落在哪之後補注
  late(g, t) { const b = t.cx.ball; if (!b || b.by !== g.z || !b.hint || b.done) return; const n = Math.max(t.min, Math.floor(Math.min(G.cap(g.z.cz.lv), g.z.cz.chips) * 0.5 / b.hint.length)); this.sl.late(g.z, n); }
  // 被心理施壓：下一個決定有 15% 的機會改變（一次）
  flip(g) { const c = g.z.cz.ch; if (!c || this.now >= c.sway) return false; c.sway = 0; return this.rnd() < R.sway; }
  // 有人私下來談：怕事的給錢，手上乾淨的時候不理
  ponder(q) { const c = this.sl.st(q), a = c.ask; if (!a || a.kind !== 1) return; const cheap = a.mode === 0 ? a.n < q.cz.chips * 0.5 : this.rnd() < 0.55; this.sl.answer(q, cheap && this.rnd() < 0.8 ? 1 : 0); }
  // 被抓到：收拾東西走人
  busted(q, star) { const g = q.gst; this.say(q, 'busted'); g.t = g.m = g.goal = null; g.field = null; g.left = 0; g.at = this.now + 1.2; if (star) g.state = 'out'; else g.state = 'roam'; }
}
module.exports = { CheatMind, SURE, PRIOR };
void TOOL;
