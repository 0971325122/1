'use strict';
/*
 * PIXEL ARENA - 角色專屬千術：共同的規則（V0.57；招式和數字在 shared/knack.js，一般千術在 server/cheat.js）
 *
 * Knacks（casino.pit.cheat.knack）管：誰能用哪一招、冷卻、手感、破綻、被抓的懲罰、作用在別人身上的效果。各角色的效果裝在 Knacks.prototype 上：
 *   knack-noble.js 吸血鬼、溫迪戈      knack-guise.js 杜拉罕、皮行者、魅影      knack-lure.js 魅魔、魔彈射手（契約）
 *   can_招式(p, a, b) → 缺什麼（0 = 可以）      do_招式(p, a, b, 手感) → { delay 幾秒後破綻才出現, loud 附近的人都看得到, on 作用多久 }
 *   end_招式(p, 為什麼) → 作用結束
 *
 * 狀態：p.cz.ch.kn = { cd 冷卻, on: { 招式: { until … } } 正在作用的, last { id, end } 上一招什麼時候結束（連招用）, n 今晚被抓幾次 }
 *       p.cz.ch.fx = { 效果: { until, by … } } 別人加在這個人身上的：wine 喝了酒、dazed 被魅惑、loom 被威懾、rash 一時衝動、night 離桌、gent 有好感
 *       this.banned = 同一晚第二次被抓的人，幾分鐘內不能進門（記在房間裡，重新連線也算）；this.locked = 被抓過的招式鎖到什麼時候
 * 對真人只改他看到的東西：這個檔案和 knack-*.js 都不會替真人下注、簽約、答應、離開座位（test/v57-knack.js 有一項會查）。
 *
 * 協定：
 *   瀏覽器 → 伺服器：['h', 'kn', 第幾招, 參數, 參數]（參數可以是陣列）；放開照舊送 ['h', 'off', 幾毫秒]；回答照舊 ['h', 'ans', 第幾個]
 *     'hop' 第幾個位子（熄燈的時候換位子）   'quiz' 誰（問他一件只有本人知道的事）   'opt' 1 關掉「美妙夜晚」／0 打開   'when' 1（契約：就是這一局）   'rip' 1（提早結束契約）   'home' 0 贖回／1 闖進去（被扣住的馬）
 *   事件 GC 的代號 40 起（給本人）：40 心跳 [誰, 0 聽不到 1 心虛 2 有把握]   41 攤開手 [誰, 1 袖子裡有牌 + 2 有假骰子]   42 認出皮行者 [誰]   43 知道了一件事 [誰, 哪一種, 資料…]   44 對方答應了 [誰, 第幾招]   45 對方拒絕了 [誰, 第幾招]
 *         46 剛剛有人叫了你的名字   47 專屬被抓 [罰多少, 降到第幾級, 第幾次]   48 契約 [發生什麼, 多少]   49 你被魅惑 [誰, 幾秒]   50 你一時衝動 [幾秒]   51 他們在酒吧聊了一會兒（關掉「美妙夜晚」的人看到的）   52 門關上、燈熄了   53 馬 [0 帶進去了 1 被馬伕撞見 2 被扣住了 3 贖回來了 4 跑出來了]
 *         54 他問了你一件只有本人知道的事 [誰]   55 問的結果 [誰, 0 沒問題 1 答不出來]   56 他要你把手攤開 [誰]   57 摸到的東西 [0 牌 1 骰子 2 籌碼, 多少]   58 你不能進門 [還要幾秒]   59 被威懾 [誰, 幾秒]
 *   事件 GH 的代號 20 起（附近都看得到）：20 敬酒 [誰, 給誰, 0 拒絕 1 喝了 2 都在演]   21 整張桌子安靜下來 [誰]   22 把頭留在座位上 [誰, 幾秒]   23 頭掉下來、滾到桌子中間 [誰, 第幾桌]   24 酒打翻了 [誰]   25 好幾個人一起衝動 [誰]   26 契約燒起來 [誰, 給誰]   27 被直接打出去 [誰]
 *         30 全場熄燈 [誰, 幾秒]（全場都看得到）   31 桌上多了一朵玫瑰   32 遞手套 [誰, 給誰]   33 巡視 [誰]
 *   快照 ch.n：{ k: [[第幾招, 缺什麼, 還要冷卻幾秒]…], on: [[第幾招, 還剩幾秒]…], fx: [[哪一種, 還剩幾秒, 誰]…], p 契約, h 1 = 馬被扣住, z 最近換過幾次馬, x 空位（熄燈的時候可以換過去） }
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js');
const K = require('../shared/knack.js');
const { RULES: R, KNACKS, LINKS } = K;
const FX = ['wine', 'dazed', 'loom', 'rash', 'night', 'gent'];
const LACK = { cool: 9, on: 16, locked: 23, foe: 24, seat: 22 };
const PLAIN = { wine: 52, airs: 61, pulse: 58, loom: 60, patrol: 61, mask: 60, steed: 59, night: 60, charm: 60, rash: 56, tipsy: 52, pact: 59, guise: 61, opera: 61, gent: 61 };      // 沒露餡的時候，別人看到的普通動作

class Knacks {
  constructor(sl) { this.sl = sl; this.pit = sl.pit; this.casino = sl.casino; this.room = sl.room; this.banned = new Map(); this.locked = new Map(); this.stabled = new Map(); this.pacts = []; this.roses = []; this.glow = null; }
  get rnd() { return this.pit.rnd; }
  get now() { return this.sl.now; }
  st(p) { const c = this.sl.st(p); return c.kn.on ? c.kn : (c.kn = { cd: {}, on: {}, last: null, n: 0, quiz: 0, shy: false, horse: false, key: null, borrow: null }); }
  fx(q) { const c = this.sl.st(q); return c.fx || (c.fx = {}); }
  has(q, k) { const f = q.cz && q.cz.ch && q.cz.ch.fx && q.cz.ch.fx[k]; return !!f && this.now < f.until; }
  put(q, k, sec, by, o) { this.fx(q)[k] = Object.assign({ until: this.now + sec, by }, o); this.sl.st(q).sent = ''; }
  tag(p) { return p.rk || p.pid || p.sid; }
  gc(p, ...a) { return this.sl.gc(p, ...a); }
  gh(p, ...a) { this.sl.gh(p.x, p.y, ...a); }
  mates(p) { const t = this.sl.tableOf(p), l = []; if (t) for (const s of t.sitting()) if (s.p !== p && !s.away) l.push(s.p); return l; }
  mate(p, id) { return this.mates(p).find((q) => q.id === id || (q.wr && q.wr.alias === id)) || null; }
  // 附近的一個人（同一層、多近、看得到）
  near(p, id, r) { const q = this.sl.by(id); return q && q !== p && !q.cg && q.alive && this.sl.sees(q, p, r) ? q : null; }

  // ------------------------------------------------------------------ 誰能用、缺什麼
  mine(p, q) { const k = this.st(p); return q.char === p.chr.id || (k.borrow && k.borrow.i === q.i && this.now < k.borrow.until); }
  list(p) { return KNACKS.filter((q) => this.mine(p, q)); }
  // 連招：這一招接在剛剛那一招後面
  linked(p, id) { const k = this.st(p), pre = LINKS[id]; return !!pre && (!!k.on[pre] || (!!k.last && k.last.id === pre && this.now - k.last.end <= R.link)); }
  lack(p, i, a, b) {
    const q = KNACKS[i], k = this.st(p); if (!q || !this.mine(p, q) || p.cz.lv < R.lv || p.cz.base < R.lv) return LACK.seat; if (this.now < (this.locked.get(this.tag(p) + q.id) || 0)) return LACK.locked; if (this.now < (k.cd[q.id] || 0)) return LACK.cool; const busy = Object.keys(k.on); if (busy.length && !this.linked(p, q.id)) return LACK.on; return this['can_' + q.id](p, a, b) || 0;
  }
  act(p, d) {
    const a = d[1]; if (a === 'kn') return this.begin(p, d[2], d[3], d[4]); if (a === 'opt') { this.st(p).shy = d[2] === 1; return true; } if (a === 'hop') return this.hop(p, d[2]); if (a === 'quiz') return this.quiz(p, d[2]); if (a === 'when') return this.when(p); if (a === 'rip') return this.rip(p); if (a === 'home') return this.home(p, d[2]); return false;
  }
  begin(p, i, a, b) { const c = this.sl.st(p), q = KNACKS[i]; if (!q || c.mg || !this.casino.free(p) || (q.arg && q.arg !== 'body' && !Number.isInteger(a)) || (q.arg === 'near' && !Number.isInteger(b)) || (q.arg === 'terms' && !Array.isArray(b))) return false; const no = this.lack(p, i, a, b); if (no) return this.gc(p, 1, 100 + i, no); const z = X.zone(this.rnd, 1); c.mg = { kn: true, k: i, a, b, z, t0: this.now }; this.gc(p, 2, 100 + i, z.dur, z.at, z.p, z.g); return z; }
  release(p, m, ms) { const c = this.sl.st(p), real = this.now - m.t0; let sec = Number.isInteger(ms) ? ms / 1000 : real; c.mg = null; c.sent = ''; if (Math.abs(sec - real) > X.RULES.play.slack) sec = real; const no = this.lack(p, m.k, m.a, m.b); if (no) return this.gc(p, 3, 100 + m.k, no); return this.perform(p, m.k, m.a, m.b, X.timing(m.z, sec)); }
  perform(p, i, a, b, t) {
    const q = KNACKS[i], k = this.st(p), c = this.sl.st(p), link = this.linked(p, q.id), w = this.sl.watchers(p).length; k.cd[q.id] = this.now + R.cool; let r = {}; if (t < 2) { const pre = link && LINKS[q.id]; if (pre && k.on[pre] && pre !== 'tipsy') this.stop(p, pre, 'link'); r = this['do_' + q.id](p, a, b, t, link) || {}; if (r.on) k.on[q.id] = Object.assign({ until: this.now + r.on }, r.data); else if (!r.later) k.last = { id: q.id, end: this.now }; }
    this.gc(p, 4, 100 + i, t, 0, 0); const S = R.seen, base = w ? S.watch[t] + S.more * (w - 1) : S.free[t], x = this.rnd() < Math.min(S.top, base * q.size * this.loose(p) * (r.odd || 1)); c.at = this.now; c.susp += R.susp[t] * (w ? X.RULES.susp.watch : 1) * (this.sl.camera(p) ? 1 + (X.RULES.susp.camera - 1) * this.lens(p) : 1) * this.soft(p) * (r.heat || 1) + (x ? X.RULES.susp.seen : 0); c.sent = '';
    this.sl.leave(p, { k: 100 + i, cat: 'knack', grade: 3, tell: q.tell, as: PLAIN[q.id], size: t === 2 ? 2 : t === 0 ? 0 : 1, t: this.sl.tableOf(p), seen: x || !!r.loud, loud: t === 2 || !!r.loud, src: r.src }, r.delay); return true;
  }
  // 專屬的破綻再出現一次（作用中、作用結束的時候）
  slip(p, id, seen, delay, loud) { const q = K.byId[id]; return this.sl.leave(p, { k: 100 + q.i, cat: 'knack', grade: 3, tell: q.tell, as: PLAIN[id], size: loud ? 2 : 1, t: this.sl.tableOf(p), seen, loud: !!loud }, delay); }
  stop(p, id, why) { const k = this.st(p), o = k.on[id]; if (!o) return; delete k.on[id]; k.last = { id, end: this.now }; this.sl.st(p).sent = ''; if (this['end_' + id]) this['end_' + id](p, o, why); }
  tick(now) {
    if (this.pacts.length) this.pactTick(now); this.tickGuise(now); for (const p of this.room.players.values()) {
      const s = p.cz; if (!s || !s.ch || p.cg) continue; const c = s.ch; if (c.fx) for (const f of Object.keys(c.fx)) if (now >= c.fx[f].until) { const e = c.fx[f]; delete c.fx[f]; c.sent = ''; if (this['over_' + f]) this['over_' + f](p, e); } if (c.kn.on) for (const id of Object.keys(c.kn.on)) { if (!c.kn.on[id]) continue; if (now >= c.kn.on[id].until || !p.alive) this.stop(p, id, p.alive ? 'time' : 'dead'); else if (this['tick_' + id]) this['tick_' + id](p, c.kn.on[id], now); }
      const u = this.banned.get(this.tag(p)); if (u && now < u && s.in && !s.jail && !s.held && p.alive && !p.gst) this.kick(p, u - now);
    }
  }
  kick(p, sec) { this.pit.up(p); this.room.releaseAll(p); const f = C.front[Math.floor(this.rnd() * C.front.length)]; this.casino.move(p, f.x, f.y, 7, null, 0); this.gc(p, 58, Math.ceil(sec)); }
  gone(p) { const c = p.cz && p.cz.ch; if (!c || !c.kn.on) return; for (const id of Object.keys(c.kn.on)) this.stop(p, id, 'gone'); this.pactGone(p); if (this.horse && this.horse.by === p) this.horse = null; }

  // ------------------------------------------------------------------ 一般千術那邊會問的事
  dazed(q) { return this.has(q, 'dazed'); }
  dazedGuard(g) { return this.now < (g.dazed || 0); }
  loose(p) { return this.has(p, 'wine') ? R.wine.loose : 1; }
  slow(p) { return this.has(p, 'wine'); }
  sober(p) { const c = p.cz.ch; if (c && c.fx) delete c.fx.wine; }      // V0.58：醫務室解酒
  soft(p) { const k = p.cz.ch && p.cz.ch.kn; return k && k.on && k.on.tipsy ? R.tipsy.soft : 1; }
  lens(p) { const k = p.cz.ch && p.cz.ch.kn; return k && k.on && k.on.patrol ? R.patrol.camera : 1; }
  airs(p) { const k = p.cz.ch && p.cz.ch.kn; return k && k.on && k.on.airs ? R.airs.up : 0; }
  cowed(z, q) { const f = z.cz.ch && z.cz.ch.fx && z.cz.ch.fx.loom; return !!f && this.now < f.until && f.by === q; }
  scared(z) { return this.has(z, 'loom'); }
  fond(z, q) { const f = z.cz.ch && z.cz.ch.fx && z.cz.ch.fx.gent; return !!f && this.now < f.until && f.by === q; }
  peek(p) { const t = this.sl.tableOf(p), k = t && t.cx.peek; return !!k && k.by === p && this.now < k.until; }
  steed(i) { const h = this.horse; return h && h.k === i && h.in ? (h.full ? R.steed.power : R.steed.slow) : 1; }
  facing(q) { return q; }
  unseen() { return this.now < this.sl.dark; }
  reach(e) { return e[3] === 30 ? 1e9 : 0; }
  settled(p, paid, net) { this.pactSettled(p, paid, net); }
  // 正在作用的專屬千術：這時候指認也算對
  running(q) { const k = q.cz.ch && q.cz.ch.kn; if (!k || !k.on) return null; const on = Object.keys(k.on).filter((id) => id !== 'opera'), id = on[0] || (this.horse && this.horse.by === q ? 'steed' : null); return id ? { p: q, cat: 'knack', grade: 3, k: 100 + K.byId[id].i, t: this.sl.tableOf(q), by: new Set() } : null; }
  // 夢魘下注的大小、要不要棄牌（server/patrons.js 問）
  bold(z) { let m = 1; if (this.scared(z)) m *= R.loom.small; const f = z.cz.ch && z.cz.ch.fx && z.cz.ch.fx.rash; if (f && this.now < f.until) m *= f.more; return m; }
  folds(z) { return this.scared(z) && this.rnd() < R.loom.fold; }
  rash(z) { return this.has(z, 'rash'); }
  // 對手擺出來的表情讓夢魘看錯牌（假頭）：有把握 → 覺得自己比較弱
  misread(z, t) { let m = 0; for (const s of t.play || []) { const k = s.p !== z && s.p.cz && s.p.cz.ch && s.p.cz.ch.kn, f = k && k.on && k.on.mask; if (f && !s.fold) m += f.face === 1 ? -0.09 : f.face === 2 ? 0.09 : 0; } return m; }

  // ------------------------------------------------------------------ 被抓到
  caught(q, rec, by) {
    const s = q.cz, c = this.sl.st(q), k = this.st(q), id = KNACKS[rec.k - 100] ? KNACKS[rec.k - 100].id : 'wine', bet = this.sl.seize(q, 'knack') || this.sl.seize(q, 'race'), fine = Math.round(s.chips * R.fine); s.chips -= fine; s.ver = 0; rec.done = true; for (const r of this.sl.recs) if (r.p === q && r.cat === 'knack') r.done = true;
    const lv = Math.max(1, s.base - 1), was = s.base; if (s.base >= 1) { s.pink = false; s.base = lv; s.credit = Math.min(s.credit, G.TIERS[lv].credit); s.dirty = true; if (s.trial !== null) s.trial = null; this.casino.rerank(q); if (lv < was) this.room.events.push(['GU', q.id, lv, 0]); this.casino.save(q); }
    this.locked.set(this.tag(q) + id, this.now + R.lock); for (const o of Object.keys(k.on)) this.stop(q, o, 'caught'); if (q.wr) this.room.skinOff(q, 0); if (id === 'steed') this.impound(q); this.pactCaught(q); c.bag = []; c.sleeve = null; c.die = null; c.tune = null; this.sl.wipe(q); this.pit.up(q); this.sl.unsend(c); c.mg = null; c.susp = 20; c.take = 0; c.caught++; k.n++; c.sent = ''; s.mood = -2; s.ver = 0;      // 全場都知道他做過什麼
    this.gh(q, 2, q.id, by ? by.id : 0, X.CATS.indexOf('knack'), 4); this.gc(q, 47, fine, lv, k.n);
    if (by) { const all = bet + Math.min(fine, bet * (R.blame.bonus - 1)); by.cz.chips += all; by.cz.ver = 0; this.casino.credit(by, R.blame.credit); this.gc(by, 9, q.id, all, R.blame.credit); this.casino.mood(by, 1); if (by.gst) this.sl.mind.right(by, q); }
    if (q.gst) { this.sl.mind.busted(q, R.star); return true; } this.casino.law.crime(q, 'grand', null, true); if (this.rnd() < R.warden) this.casino.law.sendWarden(q);
    if (k.n >= 2) { this.banned.set(this.tag(q), this.now + R.away); this.casino.law.clear(q); if (this.rnd() < R.thrown * 2) this.beaten(q); else this.kick(q, R.away); } else if (this.rnd() < R.thrown) this.beaten(q); return true;
  }
  // 直接被打出去：倒在外面
  beaten(q) { this.gh(q, 27, q.id); this.casino.law.clear(q); this.room.kill(q, null, { w: 0, dir: 0 }); }
  exposed(q) { for (const id of ['mask', 'guise']) if (this.st(q).on[id] && id === 'mask') this.stop(q, id, 'caught'); }

  // ------------------------------------------------------------------ 等對方回答的事：2 敬酒、3 美妙夜晚、4 在酒吧長談、5 契約、6 對方要求刪掉一條
  ask(q, kind, from, sec, data) { const c = this.sl.st(q); if (c.ask) return false; c.ask = Object.assign({ kind, from, until: this.now + sec }, data); c.sent = ''; if (q.gst) this.sl.after(1.2 + this.rnd() * 2.4, () => { if (!this.pit.gone(q) && c.ask && c.ask.kind === kind) this.ponder(q, c.ask); }); return true; }
  answer(p, a, n, late) { const c = this.sl.st(p); if (a.kind === 5) return this.reply(p, a, n, late); if (a.kind === 6) return this.replyCut(p, a, n); c.ask = null; c.sent = ''; const q = a.from; if (this.pit.gone(q)) return true; const yes = n === 1 && !late; if (a.kind === 2) this.wineBack(p, q, yes, late); else this.nightBack(p, q, yes); return true; }
  asking(a, now) { const s = Math.max(0, Math.ceil(a.until - now)), o = [a.kind, this.sl.as(a.from), s]; if (a.kind === 3 || a.kind === 4) o.push(R.night.gift); if (a.kind === 5) o.push(a.c.good, a.c.sum, a.c.price, a.c.traps, a.hint); if (a.kind === 6) o.push(a.i); return o; }
  // 夢魘怎麼回答
  ponder(q, a) { const g = q.gst; let yes = false; if (a.kind === 2) yes = q.chr.id !== 'skinwalker' && this.rnd() < R.wine.npc; else if (a.kind === 3 || a.kind === 4) yes = a.sure || (g.who !== 'miko' && this.rnd() < R.night.npc); else if (a.kind === 5) { this.weigh(q, a); return; } else if (a.kind === 6) yes = this.rnd() < 0.6; this.sl.answer(q, yes ? 1 : 0); }

  // ------------------------------------------------------------------ 夢魘用專屬千術：比一般千術少很多；高階的更謹慎，快破產的才冒險
  tempt(g, now) {
    const z = g.z; if (now < (g.knackAt || 0)) return false; g.knackAt = now + 20 + this.rnd() * 25; const d = X.RULES.honest[g.who] || 0, broke = z.cz.chips < z.cz.seed * 0.35, lv = z.cz.lv; if (!d || this.st(z).n) return false; if (this.sl.watchers(z).length || this.sl.st(z).susp > 30) return false;
    if (this.rnd() > d * (broke ? 0.3 : 0.12) * (lv >= 5 ? 0.5 : 1)) return false; const t = this.sl.tableOf(z), foe = this.mates(z).map((q) => q.id), one = foe[Math.floor(this.rnd() * foe.length)], A = { wine: [one], pulse: [one], charm: [t && (t.g.kind === 'jack') ? -1 : one], night: [one], gent: [one, 2], mask: [1], pact: [one, this.draft(z)] };
    for (const q of this.list(z).sort(() => this.rnd() - 0.5)) { if (q.id === 'guise' || q.id === 'steed' || (q.arg === 'mate' && one === undefined)) continue; const [a, b] = A[q.id] || [], no = this.lack(z, q.i, a, b); if (no) continue; const m = this.begin(z, q.i, a, b); if (!m || m === true) continue; this.sl.mind.stats.knacks = (this.sl.mind.stats.knacks || 0) + 1; const off = (this.rnd() + this.rnd() + this.rnd() - 1.5) * 0.14, at = Math.max(0.1, (m.at + off) * m.dur); this.sl.after(at, () => { if (this.room.byId.get(z.id) === z && this.sl.st(z).mg) this.sl.release(z, Math.round(at * 1000)); }); return true; } return false;
  }

  // ------------------------------------------------------------------ 送給本人
  snap(p, now) {
    const l = this.list(p), k = this.st(p), o = {}, c = p.cz.ch; if (l.length && p.cz.base >= 1) o.k = l.map((q) => [q.i, this.lack(p, q.i), Math.max(0, Math.ceil((k.cd[q.id] || 0) - now))]); const on = Object.keys(k.on); if (on.length) o.on = on.map((id) => [K.byId[id].i, Math.max(0, Math.ceil(k.on[id].until - now))]);
    if (c.fx) { const f = FX.map((n, i) => (c.fx[n] && now < c.fx[n].until ? [i, Math.ceil(c.fx[n].until - now), c.fx[n].by ? this.sl.as(c.fx[n].by) : 0] : null)).filter((q) => q && q[0] !== 5); if (f.length) o.fx = f; } const u = this.pactSnap(p, now); if (u) o.p = u; if (k.horse) o.h = 1; if (this.mine(p, K.byId.steed)) { const n = this.steeds(p); if (n) o.z = n; } if (now < this.sl.dark && this.mine(p, K.byId.opera)) { const s = this.seats(p); if (s.length) o.x = s; } return Object.keys(o).length ? o : undefined;
  }
  // 偽裝中的人：賭場自己的清單也換成化名（server/skinwalker.js 的 maskFor 最後叫）
  mask(p, msg, m) { const id = (i) => { const q = m.get(i); return q ? q.wr.alias : i; }, z = msg.cz; if (z && z.w) z.w = z.w.map((r) => (m.has(r[0]) ? [id(r[0])].concat(r.slice(1)) : r)); if (z && z.n) for (const q of m.values()) if (q.wr.skin.guard) z.n = z.n.concat([[q.wr.alias, -1, 0]]); const t = msg.gt; if (t && t.s) t.s = t.s.map((r) => (m.has(r[1]) ? [r[0], id(r[1])].concat(r.slice(2)) : r)); if (t && t.ho) t.ho = id(t.ho); if (msg.ch) { if (msg.ch.v) msg.ch.v = id(msg.ch.v); if (msg.ch.u) msg.ch.u = id(msg.ch.u); } }
}
Object.assign(module.exports, { Knacks, LACK });
require('./knack-noble.js').install(Knacks); require('./knack-guise.js').install(Knacks); require('./knack-lure.js').install(Knacks);
