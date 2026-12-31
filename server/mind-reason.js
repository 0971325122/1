'use strict';
/*
 * PIXEL ARENA - 夢魘的大腦：推理模式（第 1 批；方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 平常照原本的六步思維鏈快速判斷（server/mind-chain.js，一點都沒有改）。遇到關鍵時刻才「停下來想」：開一題（this.rs.cur），
 * 分成幾小段算完，得到一個結論（this.rs.hold[題目]），接下來幾秒的快速判斷照這個結論偏一點；同時盯著「看到什麼代表我猜錯了」，猜錯馬上改。
 * 推理的時候走位、閃避、出手都照常：這裡只是多算，不會擋住手腳（緊急閃避本來就不經過思維鏈）。
 *
 * 全部是規則和機率計算，沒有接任何外部的東西，也沒有用亂數。知道的只有大腦本來就拿得到的：自己看到的（look、foes）、聽到的（look.heard）、
 * 隊友說過的（tm.intel、tm.told、tm.heard），和自己記下來的習慣（rs.prof）。這個檔案和 server/mind-cases.js 一樣碰不到房間。
 *
 * ---- 什麼時候進入（reasonWhen、reasonAsk）----
 *   odd      線索互相矛盾：他殘血卻不跑、占優勢卻在退、背對著我不動            missing  重要的人不見超過 GONE 秒
 *   ult      要交大招（冷卻長的招）      chase  要追進看不到的地方      rear  要留下來斷後      play  要喊團隊戰術
 *   stuck    同一招對同一個人落空兩次、同一種打法吃虧兩次      stale  僵持太久      doubt  走路沒聲音的人      bait  太容易得手
 *   redo     剛才猜錯      own  角色自己的特別時機（第 2 批：打法資料的 reason.when）
 *
 * ---- 步驟（reasonStep；每一小段做一步，整個房間每一刻最多一個夢魘算一小段，見 server/nightmare.js 的 Turns.muse）----
 *   1 提問   一次只弄清楚一件事：一題（rs.cur），其他想問的最多排一題（rs.wait）
 *   2 找線索 clues：每一條有來源和可信度（親眼看到 > 聽到聲音 > 隊友回報 > 過去的習慣，越舊越不可信；「該出現卻沒出現」也算）
 *   3 列假設 hyps：2 ~ 4 個，各有機率，另外一定留一格「我沒想到的情況」（other，至少 OTHER）
 *   4 找矛盾 reasonDeny：專門去找能推翻「最相信的那一個」的線索；找不到東西可以檢驗的話，把握最多只算 UNTESTED
 *   5 往後推三步 reasonAhead：每一種做法 × 每一個假設：我這樣做 → 他怎麼回應 → 我再怎麼接，各值多少（單位和思維鏈一樣：一條命的幾成）
 *   6 選做法 reasonPick：把握 SURE 以上照最可能的假設做；不到就選「猜錯也不會死」的（最壞情況最好的那個），有便宜的試探就先試探
 *   7 驗證   先說好看到什麼代表猜錯（rec.test）；reasonVerify 每 0.2 秒看一次，猜錯馬上把結論拿掉、照看到的改
 *   8 檢討   reasonEnd：記下對錯（rs.prof 這個人的習慣、rs.cal 我對這一題的把握準不準），下一次遇到同一個人、同一題的時候用得上
 *   從開題算起 LIMIT 秒一定要有結論：來不及就用目前算到的（reasonRush），記錄上會寫「時間到」。
 *
 * ---- 結論怎麼影響快速判斷（都在這個檔案最後一段；rs.shadow = 只算不用，測試和量測用）----
 *   reasonSides   有埋伏、他在等同伴、有人繞後：利害分析的時候把「看不到的敵人」照機率算進去（有隊友的模式要有把握才算）
 *   reasonPlan    不跟進去、先試探、壓上去、截他、退開、逼他先交招、偷襲（改計畫；理由寫進思維鏈）
 *   reasonCast    大招先留著（他多半躲得掉）或現在就放。推理不擋出手：還沒有結論的時候照原本的判斷
 *   reasonHunt    沒有對手的時候：去推理出來的地方找他、或守著等他過來；可能是陷阱的地方先不去
 *   reasonAim     挑目標：沒發現我的人、可能是皮行者的人多看重一點
 *   reasonPlay    喊團隊戰術的時候：結論是「有人繞後」的那幾秒，要大家站定位的戰術估的好處打折
 *
 * ---- 記錄（rs.log，最新的在最後面，最多 KEEP 筆，倒下也留著；只有代號和數字，文字在 shared/lines.js 的 REASON）----
 *   { n 第幾題, t 開始, q 題目, who 對象, trig 為什麼想, st 做到第幾步, late 是不是時間到, lite 裝置跟不上所以少推了,
 *     clues [{ c 代號, s 來源 0~4, w 可信度 %, a [數字…], L { 假設: 幾倍 }, up 最支持誰, dn 最不利誰, own 來自角色特色 }],
 *     hyps  [{ id, p0, p, path [開始, 看完線索, 找完矛盾]（%）, x, y, own }],
 *     anti  [線索代號, 原本最相信的, 之前 %, 之後 %, 有沒有被推翻] 或 null；tested 有沒有東西可以檢驗,
 *     acts  [{ id, ev 期望, worst 猜錯最慘, top 照最可能的假設, r 他怎麼回應, n 我再怎麼接 }]（×100）,
 *     pick 做法, how sure／safe／probe, conf 把握 %, top 最相信的假設, test [代號, …], until 驗證到什麼時候, life 結論算數到什麼時候,
 *     end { how right／wrong／unknown／moot, t 花了幾秒, truth 真正的是哪一個, fix 改成什麼做法 } }
 */
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp } = require('./mind.js');
const Cases = require('./mind-cases.js');

const P = Mind.prototype, about = Book.about;
const LIMIT = 1.5;              // 開題之後幾秒內一定要有結論
const KEEP = 12;                // 記錄留幾筆
const SURE = 0.7;               // 把握幾成以上算「高」：照最可能的假設做
const LIVE = 0.15;              // 機率低於這個的假設，選「猜錯也不會死」的時候不用怕它
const OTHER = 0.08;             // 「我沒想到的情況」至少留幾成
const CAP = 0.93;               // 把握最高算到幾成
const UNTESTED = 0.85;          // 找不到東西可以檢驗的時候，把握最高算到幾成
const AGAIN = 4;                // 同一題、同一個人，幾秒內不重問
const REST = 0.25;              // 兩題之間至少隔幾秒
const GONE = 5;                 // 重要的人幾秒沒看到算「不見了」（需求寫的）
const WATCH = 0.2;              // 幾秒看一次「有沒有該停下來想的事」和「結論還對不對」
const MAXCLUE = 9;              // 一題最多幾條線索
const PRI = { ult: 5, chase: 4, play: 4, rear: 4, redo: 4, own: 3, doubt: 3, odd: 3, bait: 3, stuck: 2, missing: 2, stale: 1 };
const PROBE = { probe: 1, test: 1 };      // 這幾種做法算「小小試探」
const pct = (v) => Math.round(v * 100);
const costly = (k) => !!k && (!!k.ult || k.cooldown >= 20);      // 代價很大的招：大招、冷卻 20 秒以上的（和 mind-talk.js 的「我要開大」同一把尺）

P.startReason = function () {
  let R = this.rs; const L = this.look;
  if (!R) {
    R = this.rs = {
      on: true, shadow: false, skip: {}, cur: null, wait: null, log: [], n: 0, hold: {}, eye: {}, prof: {}, cal: {}, asked: {}, once: {}, casts: {}, shots: [], watchAt: 0, restAt: 0, round: -1, seenFail: 0, gate: null, teamAt: -1e9,
      stats: { asked: 0, done: 0, late: 0, moot: 0, right: 0, wrong: 0, unknown: 0, slices: 0, waited: 0, by: {}, trig: {}, used: {} }
    };
  }
  if (R.cur) this.reasonEnd(R.cur, 'moot', L.now);                       // 倒下：正在想的那一題不算
  for (const q in R.hold) this.reasonEnd(R.hold[q].rec, 'unknown', L.now);
  R.cur = null; R.wait = null; R.hold = {}; R.eye = {}; R.once = {}; R.shots.length = 0; R.gate = null; R.teamAt = -1e9;
  if (R.round !== L.round) { R.round = L.round; R.asked = {}; R.casts = {}; }      // 新的一回合：問過什麼重新算；對每個人的了解（prof）留著
};

// ------------------------------------------------------------------ 每次想的時候（mind-act.js 的 think 叫）
P.reasonTick = function (now) {
  const R = this.rs, L = this.look; if (!R.on || L.mode.coop || L.mode.story) return;      // 合作模式的對手是喪屍和 Boss：照原本的打
  if (now >= R.watchAt) { R.watchAt = now + WATCH; this.reasonWatch(now); this.reasonVerify(now); if (!R.cur && !R.wait && now >= R.restAt) R.wait = this.reasonWhen(now); }
  if (!R.cur && R.wait && now >= R.restAt) { const w = R.wait; R.wait = null; this.reasonOpen(w, now); }
  const c = R.cur; if (!c) return;
  if (now - c.t >= LIMIT) { this.reasonRush(c, now); return; }             // 時間到：用目前最好的答案
  const T = this.turns; if (T && T.muse && !T.muse(L.id, L.tick)) { c.waited++; R.stats.waited++; return; }      // 這一刻輪到別人算
  this.reasonStep(c, now);
};

// 這一題、這個人最近問過了沒有
P.reasonFresh = function (q, who, now) { const a = this.rs.asked[q + ':' + (who || 0)]; return a !== undefined && now - a < AGAIN; };
// 想問一題（決定要做代價很大的事之前叫）：排進去，等這一題想完。回傳 true = 排進去了
P.reasonAsk = function (trig, q, who, now) {
  const R = this.rs; if (!R.on || !Cases.CASES[q] || this.look.mode.coop || this.look.mode.story) return false; const c = R.cur;
  if (c && c.q === q && c.who === (who || 0)) return true;                                   // 正在想的就是這一題
  if (this.reasonFresh(q, who, now)) return false;
  if (!Cases.CASES[q].ok(this, null, this.reasonWho(q, who), now)) return false;             // 這一題現在問不成（對象不在、條件不成立）：不排，叫的人照原本的做
  const pr = PRI[trig] || 1; if (R.wait && (R.wait.pr > pr || (R.wait.q === q && R.wait.who === (who || 0)))) return R.wait.q === q && R.wait.who === (who || 0);
  R.wait = { trig, q, who: who || 0, pr }; return true;
};
// 同一次「不見了」只問一次：key = 題目:編號，mark = 他最後一次被看到的時間（他再出現、再不見才會再問）
P.reasonOnce = function (key, mark) { const O = this.rs.once; if (O[key] === mark) return false; O[key] = mark; return true; };
// 這一題現在有沒有算數的結論（shadow：只算不用的時候當作沒有）
P.reasonHas = function (q, who, now) { const R = this.rs; if (!R || !R.on || R.shadow) return null; const v = R.hold[q]; return v && now < v.until && (!who || v.who === who) ? v : null; };
// 正在想、或排著要想這一題（大招等的就是它）
P.reasonBusy = function (q, who) { const R = this.rs, c = R.cur, w = R.wait; return (!!c && c.q === q && c.who === who) || (!!w && w.q === q && w.who === who); };

P.reasonOpen = function (w, now) {
  const R = this.rs, D = Cases.CASES[w.q], f = this.reasonWho(w.q, w.who); if (!D || !D.ok(this, null, f, now)) { R.asked[w.q + ':' + w.who] = now; return; }
  const c = { n: ++R.n, t: Math.round(now * 100) / 100, q: w.q, who: w.who, trig: w.trig, st: 0, late: false, lite: !!this.slack, clues: [], hyps: [], anti: null, tested: false, acts: [], pick: '', how: '', conf: 0, top: '', test: null, until: 0, life: 0, end: null, slices: 0, waited: 0, w: null };
  R.cur = c; R.asked[w.q + ':' + w.who] = now; R.log.push(c); if (R.log.length > KEEP) R.log.shift();
  const S = R.stats; S.asked++; S.by[w.q] = (S.by[w.q] || 0) + 1; S.trig[w.trig] = (S.trig[w.trig] || 0) + 1;
};
// 這一題說的是誰：敵人看 foes；「他是誰」問的可能是看起來像隊友的人，直接看畫面上的那個人
P.reasonWho = function (q, who) { if (!who) return null; const f = this.foes.get(who); if (f) return f; const t = this.look.tracks.get(who); return t ? { t, id: who, lone: true } : null; };

// 角色特色（第 2 批的接點，V0.63 先只有林德蠕龍；打法資料的 reason）：多看到的線索（clues）、盲點（blind：這幾種線索打幾折）
P.reasonOwn = function (c, f, now) {
  const own = Book.of(this.look.me.c).reason; if (!own) return;
  if (own.clues) own.clues(this, c, f, now, Cases.clue);
  const B = own.blind ? own.blind(this, c, f, now) : null; if (B) for (const q of c.clues) if (B[q.c] !== undefined && !q.own) q.w = Math.round(q.w * B[q.c]);
};
P.reasonStep = function (c, now) {
  const R = this.rs, D = Cases.CASES[c.q], f = this.reasonWho(c.q, c.who);
  if (!D.ok(this, c, f, now)) { this.reasonEnd(c, 'moot', now); R.cur = null; R.restAt = now + REST; return; }
  c.slices++; R.stats.slices++;
  if (c.st === 0) { if (D.clues(this, c, f, now) !== false) { this.reasonOwn(c, f, now); this.reasonHabit(c); c.st = 1; } }
  else if (c.st === 1) { if (D.hyps(this, c, f, now) !== false) { this.reasonBelief(c, true); c.st = 2; } }
  else if (c.st === 2) { this.reasonDeny(c, D, f, now); c.st = 3; }
  else if (c.st === 3) { this.reasonAhead(c, D, f, now); c.st = 4; }
  else this.reasonPick(c, D, f, now);
};
// 時間到了：還沒做的步驟用最省的方式補完，馬上下結論
P.reasonRush = function (c, now) {
  const R = this.rs, D = Cases.CASES[c.q], f = this.reasonWho(c.q, c.who); c.late = true; R.stats.late++;
  if (!D.ok(this, c, f, now)) { this.reasonEnd(c, 'moot', now); R.cur = null; R.restAt = now + REST; return; }
  if (c.st <= 1) { if (c.st === 0) { c.rush = true; D.clues(this, c, f, now); this.reasonOwn(c, f, now); this.reasonHabit(c); } c.rush = true; D.hyps(this, c, f, now); this.reasonBelief(c, true); }
  if (c.st <= 3) this.reasonAhead(c, D, f, now);
  this.reasonPick(c, D, f, now);
};

// ------------------------------------------------------------------ 2、3 線索和假設 → 機率
// 過去的習慣：同一題、同一個人，之前驗證過幾次、最常是哪一個
P.reasonHabit = function (c) {
  const pr = c.who ? this.rs.prof[c.who] : null, h = pr && pr[c.q]; if (!h || !h.n) return; let b = '', bn = 0; for (const k in h.by) if (h.by[k] > bn) { bn = h.by[k]; b = k; }
  if (b && b !== 'other') Cases.clue(c, 'habit', 3, 0, [c.who, c.q, b, h.n, bn], { [b]: 1 + 0.8 * Math.min(3, bn) * bn / h.n });
};
/*
 * 從每個假設一開始的機率（p0）出發，把每一條線索乘上去：一條線索對一個假設是「幾倍」（L），可信度（w）是它的指數——
 * 可信度 100% 就乘滿，50% 就只乘一半的力道，0% 等於沒有這條線索。「我沒想到的情況」不吃任何線索，其他的都被否定的時候它自然會變大。
 * temper：我對這一題的把握準不準（rs.cal；常常很有把握卻猜錯，就把力道調小）
 */
P.reasonBelief = function (c, first) {
  const H = c.hyps, cal = this.rs.cal[c.q], temper = (cal ? cal.k : 1) * (Cases.TEMPER[c.q] || 1); let s = 0, o = null;
  for (const h of H) {
    let lp = Math.log(Math.max(0.005, h.p0));
    if (h.id !== 'other') for (const q of c.clues) { const l = q.L ? q.L[h.id] : undefined; if (l !== undefined) lp += q.w / 100 * temper * Math.log(clamp(l, 0.02, 50)); }
    else o = h;
    h.p = Math.exp(lp); s += h.p;
  }
  for (const h of H) h.p /= s;
  if (o && o.p < OTHER) { const k = (1 - OTHER) / (1 - o.p); for (const h of H) h.p = h === o ? OTHER : h.p * k; }
  let top = null; for (const h of H) if (h.id !== 'other' && (!top || h.p > top.p)) top = h;
  const cap = c.st >= 2 && !c.tested ? UNTESTED : CAP; if (top && top.p > cap) { const k = (1 - cap) / (1 - top.p); for (const h of H) h.p = h === top ? cap : h.p * k; }
  for (const h of H) { if (first && !h.path.length) h.path.push(pct(h.p0)); h.path.push(pct(h.p)); }
  if (first) for (const q of c.clues) Cases.lean(q);
};
const topOf = (c) => { let t = null; for (const h of c.hyps) if (h.id !== 'other' && (!t || h.p > t.p)) t = h; return t || c.hyps[0]; };

// ------------------------------------------------------------------ 4 找矛盾
P.reasonDeny = function (c, D, f, now) {
  const top = topOf(c), before = top.p, n0 = c.clues.length, can = D.deny ? D.deny(this, c, f, now, top.id) : null;      // null = 沒有東西可以檢驗；true／false = 檢驗過了（有沒有找到反證）
  c.tested = can !== null && can !== undefined; let worst = null, wl = 0.93;
  for (let i = 0; i < c.clues.length; i++) { const q = c.clues[i], l = q.L ? q.L[top.id] : undefined; if (l === undefined) continue; const e = Math.pow(clamp(l, 0.02, 50), q.w / 100); if (e < wl || (i >= n0 && e < 0.97 && !(worst && c.clues.indexOf(worst) >= n0 && wl <= e))) { wl = e; worst = q; } }
  for (let i = n0; i < c.clues.length; i++) Cases.lean(c.clues[i]);
  this.reasonBelief(c, false); const after = top.p, now2 = topOf(c);
  c.anti = worst ? [worst.c, top.id, pct(before), pct(after), now2 !== top ? 1 : 0, c.clues.indexOf(worst)] : null;
};

// ------------------------------------------------------------------ 5 往後推三步
// 每一種做法、每一個假設：我這樣做 → 他怎麼回應 → 我再怎麼接，值多少。裝置跟不上（lite）的時候只推到「他怎麼回應」
P.reasonAhead = function (c, D, f, now) {
  const ids = D.acts(this, c, f, now), top = topOf(c); c.acts.length = 0;
  for (const id of ids) {
    const a = { id, ev: 0, worst: 9, top: 0, r: '', n: '' }; let sum = 0, pw = 0, lo = 9, op = 0;
    for (const h of c.hyps) {
      if (h.id === 'other') { op = h.p; continue; }
      const o = D.play(this, c, f, id, h.id, c.lite), v = clamp(c.lite ? o.v0 === undefined ? o.v : o.v0 : o.v, -0.99, 0.99);
      sum += h.p * v; pw += h.p; if (v < lo) lo = v; if (h.p >= LIVE && v < a.worst) a.worst = v; if (h === top) { a.top = v; a.r = o.r; a.n = c.lite ? '' : o.n; }
    }
    const un = pw > 0 ? (sum / pw + lo) / 2 - 0.03 : 0;                     // 我沒想到的情況：當作「平均和最壞之間」，再差一點
    a.ev = sum + op * un; if (op >= LIVE && un < a.worst) a.worst = un; if (a.worst > 8) a.worst = lo;
    c.acts.push(a);
  }
};

// ------------------------------------------------------------------ 6 選做法、7 先說好怎麼驗證
P.reasonPick = function (c, D, f, now) {
  const R = this.rs, top = topOf(c), conf = top.p; let b = null, how = 'sure';
  if (!c.acts.length) this.reasonAhead(c, D, f, now);
  if (conf >= SURE) { for (const a of c.acts) if (!b || a.top > b.top + 1e-9) b = a; }
  else {
    how = 'safe'; for (const a of c.acts) if (!b || a.worst > b.worst + 0.02 || (a.worst > b.worst - 0.02 && a.ev > b.ev)) b = a;
    const pr = c.acts.find((a) => PROBE[a.id]); if (pr && pr !== b && pr.ev >= b.ev - 0.05 && pr.worst >= b.worst - 0.1) b = pr; if (b && PROBE[b.id]) how = 'probe';
  }
  c.pick = b ? b.id : ''; c.how = how; c.conf = pct(conf); c.top = top.id; c.st = 5;
  for (const a of c.acts) { a.ev = pct(a.ev); a.worst = pct(a.worst); a.top = pct(a.top); }
  const life = D.life || 3; c.life = now + life; D.test(this, c, f, now); if (!c.until) c.until = now + life;
  const ps = {}; for (const h of c.hyps) ps[h.id] = h.p;
  const old = R.hold[c.q]; if (old && old.rec !== c && !old.rec.end) this.reasonEnd(old.rec, 'unknown', now);
  R.hold[c.q] = { n: c.n, q: c.q, who: c.who, top: top.id, p: conf, act: c.pick, how, until: c.life, check: c.until, ps, x: top.x, y: top.y, rec: c, t: now };
  R.cur = null; R.restAt = now + REST; c.w = null; const S = R.stats; S.done++; S.used[c.pick] = (S.used[c.pick] || 0) + 1;
  if (!R.shadow && D.done) D.done(this, c, f, now);                         // 結論一出來就要做的事（把人當成皮行者…）
  if (!R.shadow) this.planAt = Math.min(this.planAt, now);                  // 有結論了：計畫馬上重排一次
};

// ------------------------------------------------------------------ 7 驗證、8 檢討
P.reasonVerify = function (now) {
  const R = this.rs;
  for (const q in R.hold) {
    const v = R.hold[q], c = v.rec, D = Cases.CASES[q], f = this.reasonWho(q, v.who);
    if (c.end) { if (now >= v.until) delete R.hold[q]; continue; }
    let r = D.check ? D.check(this, c, f, now, v) : '';
    if (!r && now >= v.check) r = D.over ? D.over(this, c, f, now, v) || 'unknown' : 'unknown';
    if (!r) continue;
    this.reasonEnd(c, r, now);
    if (r === 'wrong') {                                                    // 猜錯馬上改：知道真正的是哪一個，就直接照它挑做法；不知道就把結論拿掉，照原本的快速判斷
      const tr = c.end.truth; delete R.hold[q];
      if (tr && tr !== 'other' && f && D.ok(this, c, f, now)) { let b = '', bv = -9; for (const id of D.acts(this, c, f, now)) { const o = D.play(this, c, f, id, tr, true); if (o.v > bv) { bv = o.v; b = id; } } if (b) { c.end.fix = b; R.hold[q] = { n: c.n, q, who: v.who, top: tr, p: 0.9, act: b, how: 'sure', until: now + 2.5, check: now, ps: { [tr]: 0.9, other: 0.1 }, x: v.x, y: v.y, rec: c, t: now }; } }
      if (!R.shadow) this.planAt = Math.min(this.planAt, now);
    } else if (r === 'right' && now >= v.until) delete R.hold[q];
  }
};
/*
 * 一題結束。how：right 猜對、wrong 猜錯、unknown 沒機會驗證、moot 問題不存在了（他倒下、我倒下、情況變了）。
 * 對錯記兩個地方：
 *   prof[這個人][這一題] = { n 驗證過幾次, by { 假設: 幾次是它 } }      下一次同一個人、同一題的時候變成一條「過去的習慣」
 *   cal[這一題] = { n, conf 說的把握加起來, hit 猜對幾次, k }             我說七成的事是不是真的七成：差太多就把之後的力道調小（k 0.6 ~ 1）
 */
P.reasonEnd = function (c, how, now) {
  if (!c || c.end) return; const R = this.rs, S = R.stats; c.end = { how, t: Math.round((now - c.t) * 10) / 10, truth: c.truth || '', fix: '' }; c.w = null;
  if (how === 'moot') { S.moot++; return; } if (how === 'unknown') { S.unknown++; return; }
  S[how]++; const truth = c.truth || (how === 'right' ? c.top : '');
  if (c.who && truth) { const pr = R.prof[c.who] || (R.prof[c.who] = {}), h = pr[c.q] || (pr[c.q] = { n: 0, by: {} }); h.n++; h.by[truth] = (h.by[truth] || 0) + 1; }
  const cal = R.cal[c.q] || (R.cal[c.q] = { n: 0, conf: 0, hit: 0, k: 1 }); cal.n++; cal.conf += c.conf / 100; if (how === 'right') cal.hit++;
  if (cal.n >= 4) cal.k = clamp(1 - 1.2 * (cal.conf / cal.n - (cal.hit + 1) / (cal.n + 2)), 0.6, 1);
};

// ------------------------------------------------------------------ 有沒有該停下來想的事
/*
 * 每 WATCH 秒看一次身邊的人，記幾個「持續多久了」的時間（rs.eye[編號]）：
 *   lowT 殘血卻不走從什麼時候開始、backT 一直往後退從什麼時候開始、blindT 背對著我從什麼時候開始、openT 他有好機會放招卻沒放累積了幾秒、
 *   edgeT 一直站在我大招剛好打不到的地方、idleT 打得到人卻不出手、inT 我在他畫面裡多久了、faced 我一靠近他就轉過來、miss 我同一招對他落空幾次、stale 僵持幾次、
 *   retreat 他往哪裡退過 [x, y, 幾次]、swT 他上一次出手
 */
P.reasonWatch = function (now) {
  const R = this.rs, L = this.look, m = L.me, C = this.ch, HW = Cases.HW, HH = Cases.HH;
  for (const id in R.eye) { const f = this.foes.get(+id) || (L.tracks.get(+id) ? { t: L.tracks.get(+id) } : null); if (!f || !f.t.alive || now - f.t.t > 12) delete R.eye[id]; }
  // 我自己的招有沒有落空（同一招對同一個人兩次 = 同樣的方法失敗兩次）
  for (const k of m.c.allSkills || []) { if (!k) continue; const at = this.castAt[k.uid]; if (at !== undefined && at !== R.casts[k.uid]) { R.casts[k.uid] = at; const s = about(k); if (this.T && s.dmg > 0 && k.cooldown >= 5 && (s.shape === 'line' || s.shape === 'spot' || s.shape === 'cone')) R.shots.push({ uid: k.uid, who: this.T.id, t: at, due: at + 0.6 + (s.delay || 0) + (s.time || 0) + (s.speed ? s.max / s.speed : 0) }); } }
  while (R.shots.length && now >= R.shots[0].due) { const s = R.shots.shift(), h = this.lastHit[s.who], E = R.eye[s.who]; if (!E) continue; const key = 'm' + s.uid; if (h && h.t >= s.t - 0.05) E[key] = 0; else { E[key] = (E[key] || 0) + 1; if (E[key] >= 2) { E.miss = s.uid; E[key] = 0; } } }
  for (const f of this.near) {
    const t = f.t; if (t.npc || !f.on) continue; const E = R.eye[f.id] || (R.eye[f.id] = { lowT: 0, backT: 0, blindT: 0, openT: 0, edgeT: 0, idleT: 0, inT: 0, faced: false, miss: -1, stale: 0, retreat: null, at: now, d: f.d, staleAt: 0 });
    const dt = Math.min(0.5, now - E.at); E.at = now; if (!f.seen) { E.lowT = E.backT = E.blindT = E.edgeT = E.idleT = 0; continue; }
    const hf = f.hp / t.max, mine = f === this.T;
    E.lowT = hf < 0.3 && !f.away && f.d < 260 && f.still < 0.2 ? E.lowT || now : 0;
    E.backT = f.away && f.still < 0.1 ? E.backT || now : 0;
    if (E.backT && now - E.backT > 0.6) { const r = E.retreat; if (!r || hyp(r[0] - f.x, r[1] - f.y) > 140) { if (!r || now - r[3] > 3) E.retreat = [f.x, f.y, r && hyp(r[0] - f.x, r[1] - f.y) < 260 ? r[2] + 1 : 1, now]; } else r[3] = now; }
    const blind = f.blind && f.still < 0.2 && now - this.hurtAt > 1.5 && !(this.lastHit[f.id] && now - this.lastHit[f.id].t < 2.5);
    if (!blind && E.blindT && now - E.blindT > 0.4 && f.d < E.d - 6) E.faced = true;      // 我靠近的時候他轉過來了
    E.blindT = blind ? E.blindT || now : 0; if (blind && !E.blindT) E.faced = false;
    { const map = L.map, C = map.clampView(f.x + Math.cos(t.aim) * 35, f.y + Math.sin(t.aim) * 35, HW, HH), cx = C.x, cy = C.y; E.inT = Math.abs(m.x - cx) < HW - 6 && Math.abs(m.y - cy) < HH - 6 ? E.inT || now : 0; }      // 我在不在他的畫面裡（鏡頭會往準心的方向偏一點；準心多遠看不到，當作 125）
    // 他有好機會放關鍵招卻沒放：面對我、我在那一招的距離裡、中間沒有牆
    const K = Cases.keyOf(this, f, false); if (K && f.los && !f.blind && f.d < about(K).max - 6 && f.still < 0.1 && this.foeCd(f, K, now) < 0.3) E.openT += dt; else if (K && t.casts[K.cdUid] !== undefined && now - t.casts[K.cdUid] < 0.4) E.openT = 0;
    // 我的大招好了，他一直站在剛好打不到的地方
    let R1 = 0; for (const k of this.ready) if (costly(k) && about(k).dmg > 0) R1 = Math.max(R1, about(k).max + (about(k).shape === 'self' ? 0 : about(k).r * 0.3)); E.edgeT = R1 > 0 && f.d > R1 + 4 && f.d < R1 + 55 && !f.blind ? E.edgeT || now : 0; E.ult = R1;
    // 打得到人卻不出手（穿著皮的皮行者不能出手）
    const sw = Math.max(t.swT, t.shotT); E.idleT = f.los && !f.blind && f.d < (f.arm.R || 40) + 6 && f.still < 0.1 && now - sw > 1 ? E.idleT || now : 0;
    if (mine && C.trig === 'stale' && now - E.staleAt > 2) { E.stale++; E.staleAt = now; } else if (mine && (C.trig === 'foehp' || C.trig === 'hurt')) E.stale = 0;
    E.d = f.d;
  }
  // 同一種打法對同一個人吃虧兩次（思維鏈的事後檢查）
  const G = C.log; for (let i = G.length - 1; i >= 0 && G[i].n > R.seenFail; i--) { const a = G[i]; if (!a.after || !a.who) continue; if (a.after.how === 'worse' || a.after.how === 'died') { for (let j = i - 1; j >= 0; j--) { const b = G[j]; if (b.who === a.who && b.pick === a.pick && b.after && (b.after.how === 'worse' || b.after.how === 'died')) { const E = R.eye[a.who]; if (E) E.lost2 = a.n; break; } } } }
  if (G.length) R.seenFail = G[G.length - 1].after ? G[G.length - 1].n : G[G.length - 1].n - 1;
};

P.reasonWhen = function (now) {
  const R = this.rs, L = this.look, f = this.T, C = this.ch, T = this.tm; let b = null;
  const want = (trig, q, who) => { const pr = PRI[trig]; if ((b && b.pr >= pr) || this.reasonFresh(q, who, now) || !Cases.CASES[q].ok(this, null, this.reasonWho(q, who), now)) return; b = { trig, q, who: who || 0, pr }; };
  if (f && f.on && f.seen && !f.t.npc) {
    const E = R.eye[f.id], id = f.id, pl = this.plan.id;
    if (E) {
      if (E.lowT && now - E.lowT > 0.8 && C.r1 >= 1.15 && this.hpf > 0.3) want('odd', 'intent', id);                       // 他明明殘血卻不跑
      if (E.backT && now - E.backT > 0.8 && C.r1 < 0.85 && (pl === 'press' || pl === 'poke')) want('odd', 'intent', id);   // 他明明占優勢卻在退
      if (E.backT && now - E.backT > 0.8 && f.hp / f.t.max < 0.35 && C.r1 >= 1 && this.reasonHidden(now, f.id).n > 0) want('bait', 'trap', id);      // 太容易得手：殘血、往後退、還有人不知道在哪
      if (E.blindT && now - E.blindT > 0.6 && f.d < 260 && f.d > 50) want('odd', 'aware', id);                             // 他背對著我不動
      if (E.miss >= 0) { E.miss = -1; want('stuck', 'kit', id); }                                                           // 同一招對他落空兩次
      if (E.lost2) { E.lost2 = 0; want('stuck', Cases.keyOf(this, f, false) ? 'kit' : 'intent', id); }                      // 同一種打法吃虧兩次
      if (E.stale >= 2) { E.stale = 0; want('stale', 'intent', id); }                                                       // 僵持太久
      if (!E.ult) E.ultAsk = false; else if (!E.ultAsk && f.d < E.ult + 90 && pl !== 'last' && !this.muted) { const q = Cases.keyOf(this, f, true) ? 'kit' : 'aware'; want('ult', q, id); if (b && b.trig === 'ult') E.ultAsk = true; }      // 我的大招好了、他在附近：先想好，等一下要放的時候就不用等（大招每好一次只先想一次）
    }
  }
  // 走路沒有聲音的人（敵人、看起來像隊友的都算）
  for (const t of L.tracks.values()) if (t.seen && t.alive && !t.npc && t.c && t.walked > Cases.HUSH && !t.steps && !t.c.silent && !T.fake[t.id]) want('doubt', 'who', t.id);      // silent：女妖、神父本來就沒有腳步聲（和 mind-call.js 一樣）
  { const g = this.near[0]; if (g && g.seen && !g.t.npc) { const E = R.eye[g.id]; if (E && E.idleT && now - E.idleT > 2.5 && !T.fake[g.id]) want('doubt', 'who', g.id); } }      // 貼著我卻一直不出手
  // 重要的人不見了
  const H = this.reasonHidden(now, 0); let worst = null, wv = 0.6;
  for (const g of H.list) { const age = now - g.t.t; if (age < GONE || age > 14 || R.once['where:' + g.id] === g.t.t) continue; const v = Cases.weight(this, g); if (v > wv) { wv = v; worst = g; } }
  if (worst) { want('missing', 'where', worst.id); if (b && b.q === 'where' && b.who === worst.id) R.once['where:' + worst.id] = worst.t.t; }      // 同一次不見只問一次
  { const own = Book.of(L.me.c).reason, w = own && own.when ? own.when(this, now) : null; if (w) want('own', w.q, w.who); }      // 角色自己的特別時機（V0.63：林德蠕龍擋住路的時候、發現自己被磨掉的時候）
  if (T.on && H.n >= 2 && H.n >= H.all - 1 && now - R.teamAt > 20 && now - (C.at.t || 0) < 30) { want('missing', 'team', 0); if (b && b.q === 'team') R.teamAt = now; }      // 幾乎整隊都不見了：他們在計畫什麼（15 秒內不重問）
  return b;
};
/*
 * 還活著、現在看不到的敵人。list = 看過、記得最後在哪裡的；n = 總共幾個不知道在哪（沒看過的也算，記分板上數得出來）；all = 敵人總共幾個
 * 記分板上看得到誰倒下了（擊殺訊息），所以倒下還沒回來的不算
 */
P.reasonHidden = function (now, but) {
  const R = this.rs, L = this.look, m = L.me, o = R.hid || (R.hid = { at: -1, but: -1, list: [], n: 0, all: 0, seen: 0 }); if (o.at === L.tick && o.but === but) return o;
  o.at = L.tick; o.but = but; o.list.length = 0; o.n = 0; o.all = 0; o.seen = 0; const back = L.mode.respawn || CFG.RESPAWN_TIME;
  for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || r.lord) continue; const t = L.tracks.get(r.id);
    if (t ? !this.hostile(t) : (L.mode.teams || (r.team >= 0 && m.team >= 0)) && r.team === m.team) continue;
    o.all++; if (r.id === but) continue;
    if (t && t.seen && t.alive) { o.seen++; continue; }
    if (t && !t.alive && now - t.t < back + 1.5) continue;                 // 剛倒下，還沒回來
    o.n++; if (t && t.alive && t.c) { const f = this.foes.get(r.id); if (f) o.list.push(f); }
  }
  return o;
};

// ------------------------------------------------------------------ 結論怎麼影響快速判斷
// 利害分析：看不到的敵人照機率算進去（只有選了保守做法的時候；決定追進去就照「沒有埋伏」打）
P.reasonSides = function (f, S, now) {
  if (this.rs.skip.sides) { S.guess = 0; return; }
  // 量出來的：沒把握的猜測也算進去的話，夢魘會一直覺得對面多半個人、該打的不打，三對三的勝率掉到四成五。所以有隊友的模式只算「有把握」的結論
  let add = 0; const sure = (v) => !!v && (!this.tm.on || v.how === 'sure'), a = this.reasonHas('trap', f.id, now), b = this.reasonHas('intent', f.id, now), c = this.reasonHas('team', 0, now);
  if (sure(a) && a.act !== 'go' && a.top === 'ambush') add = Math.max(add, 0.8 * (a.ps.ambush || 0));
  if (sure(b) && (b.act === 'stay' || b.act === 'back') && (b.top === 'mates' || b.top === 'lure')) add = Math.max(add, 0.7 * ((b.ps.mates || 0) + (b.ps.lure || 0)));
  if (c && this.tm.on && c.act === 'guard' && c.top === 'flank') add = Math.max(add, 0.8 * (c.ps.flank || 0));      // 多半有人繞到後面：看不到的那一個先算進去
  if (add > 0.05) { if (this.tm.on) S.theirs += add; else S.third += add; S.guess = add; } else S.guess = 0;
};
// 排計畫：照結論改做法。回傳 true = 往哪裡走已經決定了（後面不用再排追過去的路）
P.reasonPlan = function (f, pl, now, kill) {
  const R = this.rs; if (!R.on || R.shadow || f.t.npc || pl.id === 'last' || pl.id === 'deny' || pl.id === 'wait') return false;
  const me = this.look.me, reach = f.arm.gun ? 60 : f.arm.R || 40, why = (q) => this.note1('rsn_' + q, pl.id);
  const hold = (id, q) => { pl.id = id; pl.band = [Math.max(reach + 40, Math.min(f.d - 8, 230)), Math.max(reach + 120, f.d + 70)]; pl.wB = 0.4; pl.wG *= 0.6; pl.free = 0; this.job = null; this.path = null; why(q); return true; };
  const K = R.skip; let v = K.trap ? null : this.reasonHas('trap', f.id, now);
  if (v && (v.act === 'stay' || v.act === 'probe') && (!f.los || f.away || f.d > 150)) {                     // 可能是陷阱：不跟進去／先在外面試探
    if (v.act === 'stay') return hold('stay', 'trap');
    pl.id = 'probe'; pl.band = f.los ? [reach + 30, reach + 115] : [125, 200]; pl.wB = 0.4; pl.wG *= 0.8; pl.free = 0; this.job = null; this.path = null; why('trap'); return true;
  }
  v = K.intent ? null : this.reasonHas('intent', f.id, now);
  if (v) {
    if (v.act === 'stay' && pl.id !== 'retreat') return hold('stay', 'intent');
    if (v.act === 'back' && pl.id !== 'retreat') { pl.id = 'retreat'; pl.band = [220, 400]; pl.wB = 0.25; pl.cover = 0.35; pl.wG = 0.5; pl.wR = 1.3; pl.sprint = 1; this.seekHelp(now); why('intent'); return false; }
    if (v.act === 'press' && pl.id !== 'retreat') { pl.wG *= 1.25; pl.wR *= 0.9; pl.sprint = 1; if (pl.id === 'poke' || pl.id === 'bait') { pl.id = 'press'; if (!this.arm.gun) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; } why('intent'); }
    else if (v.act === 'cut' && !this.arm.gun && f.away && f.d > 46 && pl.id !== 'cut' && pl.id !== 'retreat') { const o = this.where(f, clamp(f.d / Math.max(40, this.spd * 1.5 - f.v * 0.5), 0.3, 1.4), { x: 0, y: 0 }); pl.id = 'cut'; pl.free = 0.7; pl.sprint = 1; this.goTo(o.x, o.y, now); why('intent'); return true; }
  }
  v = K.kit ? null : this.reasonHas('kit', f.id, now);
  if (v && v.act === 'bait' && !kill && pl.id !== 'retreat' && this.hpf > 0.25) {                             // 先逼他把那一招交出來：站在那一招打得到、但我閃得掉的距離
    const K = Cases.keyOf(this, f, v.rec.esc), s = K ? about(K) : null;
    if (s && !v.rec.esc && s.max > 30) { pl.id = 'bait'; pl.band = [Math.max(reach + 30, s.max * 0.72), s.max + 60]; pl.wB = 0.45; pl.wG *= 0.7; pl.sprint = Math.max(pl.sprint, 0.6); why('kit'); }
  }
  v = K.aware ? null : this.reasonHas('aware', f.id, now);
  if (v && v.act === 'jump' && pl.id !== 'retreat') { pl.id = pl.id === 'poke' || pl.id === 'bait' || pl.id === 'press' ? 'jump' : pl.id; pl.wG *= 1.3; pl.wR *= 0.85; pl.sprint = 1; pl.cover = 0; if (pl.id === 'jump' && !this.arm.gun) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; why('aware'); }
  else if (v && v.act === 'feint' && !this.feint && now > (this.feintAt || 0) && (pl.id === 'press' || pl.id === 'poke') && f.d > 55 && f.d < 190 && me.alive) { this.feint = now + 0.8; this.feintAt = now + 5; }
  return false;
};
// 出手：這一招的分數照結論加減多少。推理不擋出手：還沒有結論的時候照原本的判斷放
P.reasonCast = function (k, f, now, u) {
  const R = this.rs; if (!R.on || f.t.npc || R.skip.cast) return 0; const big = costly(k); let v = 0;
  if (big && about(k).dmg > 0) {
    const esc = Cases.keyOf(this, f, true), q = esc ? 'kit' : 'aware';
    if (!R.hold[q] || R.hold[q].who !== f.id || now >= R.hold[q].until) {
      if (this.reasonAsk('ult', q, f.id, now)) R.gate = { uid: k.uid, t: now, v: u.v };      // 要交大招了：想一下（不等它，這一下照原本的判斷放；通常在大招好了、他走近的時候就先想過了）
    }
  }
  const K = this.reasonHas('kit', f.id, now), A = this.reasonHas('aware', f.id, now), s = about(k);
  if (K && K.rec.esc && s.dmg > 0) {
    const dodge = (s.shape === 'line' || s.shape === 'spot' || (s.shape === 'cone' && s.delay >= 0.25) || s.wind) && (s.delay || 0) + (s.speed ? f.d / s.speed : 0) >= 0.18;
    if (K.act === 'commit') v += big ? 0.05 : 0; else if (dodge && big && f.still < 0.15) v -= u.v * 0.6 * ((K.ps.ready || 0) + 0.5 * (K.ps.soon || 0));      // 他那一招還在：多半躲得掉，先留著
  }
  if (A && s.dmg > 0) { if (A.act === 'jump') v += 0.08 * A.p; else if (A.act === 'feint' && big) v -= 0.08; }
  return v;
};
// 沒有對手的時候（roam）：去推理出來的地方找、或守著等他來。回傳 true = 這一次要做什麼已經決定了
P.reasonHunt = function (now, pl) {
  const v = this.rs.skip.hunt ? null : this.reasonHas('where', 0, now); if (!v) return false; const f = this.foes.get(v.who), m = this.look.me; if (!f || !f.t.alive || f.t.seen) return false;
  if (v.act === 'hunt' && v.x !== undefined) { if (hyp(v.x - m.x, v.y - m.y) < 46) return false; this.scout = null; this.goTo(v.x, v.y, now); pl.id = 'hunt'; pl.sprint = 0.6; this.way('hunt', 0.3 + 0.4 * v.p, 0.3, 'rsn_where'); return true; }
  if (v.act === 'watch') { pl.id = 'ambush'; pl.sprint = 0; pl.free = 0; this.path = null; this.job = null; if (v.x !== undefined) this.look2(Math.atan2(v.y - m.y, v.x - m.x), 170, 0.6); this.way('ambush', 0.3 + 0.3 * v.p, 0.15, 'rsn_where'); return true; }
  if (v.act === 'regroup') { const s = this.loot(700, 5); let o = null, od = 1e9; for (const q of this.knownMates(now)) { const d = hyp(q.x - m.x, q.y - m.y); if (d < od) { od = d; o = q; } } const g = o && od > 90 ? o : s; if (g) { this.goTo(g.x, g.y, now); pl.id = o && g === o ? 'escort' : 'loot'; pl.sprint = 1; this.way(pl.id, 0.4, 0.15, 'rsn_where'); return true; } }
  return false;
};
// 這個不見的人先不要去找（可能是陷阱、或推理說他不在那裡）
P.reasonShy = function (id, now) {
  if (this.rs.skip.shy) return false;
  let v = this.reasonHas('trap', id, now); if (v && v.act !== 'go') return true;
  v = this.reasonHas('where', id, now); return !!v && (v.act !== 'hunt' || v.top !== 'hide');
};
// 挑目標：沒發現我的人、可能是皮行者的人
P.reasonAim = function (f, now) {
  if (this.rs.skip.aim) return 0;
  let s = 0, v = this.reasonHas('aware', f.id, now); if (v && v.act === 'jump') s += 0.25 * v.p;
  v = this.reasonHas('who', f.id, now); if (v && v.act === 'strike') s += 0.15; return s;
};
// 喊團隊戰術的時候：多半有人繞後 → 要大家站定位的戰術估的好處打折；還沒想過就開一題（ask = 真的要喊了）。不等結論，這一次照喊
P.reasonPlay = function (D, f, now, ask) {
  const R = this.rs; if (!R.on) return 0; const v = this.reasonHas('team', 0, now);
  if (!v) { if (ask && !R.hold.team) this.reasonAsk('play', 'team', 0, now); return 0; }
  if (this.rs.skip.play) return 0;
  return v.top === 'flank' && !D.quick ? -0.15 * v.p : v.act === 'push' ? 0.03 : 0;      // 多半有人繞後：要大家站定位的戰術先打折（救急的那幾套照喊）
};
// 留下來斷後之前（mind-talk.js 叫）：他們會不會一起壓上來。已經有結論：回傳最多擋幾秒
P.reasonRear = function (now) {
  const R = this.rs; if (!R.on) return 9; const v = this.reasonHas('team', 0, now);
  if (!v) { if (!R.hold.team) this.reasonAsk('rear', 'team', 0, now); return 9; }
  if (R.skip.rear) return 9;
  return v.top === 'pick' && v.how === 'sure' ? 1.5 : 9;      // 有把握他們專抓落單的：我留下來就是那個落單的，擋一下就走。其他時候照原本的擋法（量出來的：動不動就提早走，隊友會倒）
};

module.exports = { LIMIT, KEEP, SURE, OTHER, GONE, costly };
