'use strict';
/*
 * PIXEL ARENA V0.42 - 夢魘的大腦：聽真人隊友說話、照隊長的指令做（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 真人說的話和夢魘說的走同一條線路（server/radio.js），多一個 man；檢查、限制、隊長是誰在 server/orders.js。聽到之後的處理分兩種：
 *
 *   情報（標記、情報輪盤，MAN）  只是線索。配合說的人在哪裡、血剩多少、是什麼角色、正在跟誰打（伺服器查的，不是他自己填的）解讀，
 *                              再放進自己的利害分析裡決定要不要做：
 *       look 注意他／sweep 先清掉這個   挑目標的時候多看重他（sweep 看重得多）        going 想去這裡   血少 = 陪他走過去擋著，血夠 = 跟他一起過去
 *       care 照顧他   守在那個人旁邊，先打在打他的人；說的是我自己就早一點退          trap 小心       那附近幾秒內盡量繞開
 *       here 這裡有人 沒看到人就當作不確定的線索                                   aidme 幫我      和夢魘的「需要支援」一樣：去得了就去，去不了說原因
 *       charge 我要上了 打得贏就跟著壓上去，打不贏就去掩護他                        leaving 我要退了 血比他多的人留在後面擋一下
 *       myult 我的大招好了  真的好了才算數（伺服器附了還要幾秒）：先控制住他旁邊的敵人
 *       upto 不知道，交給你們  前面那些都放掉，自己找機會                            boom 他要放大招了  馬上散開
 *   指令（ORDER）  大方向照做，走位和放技能的時機自己處理。只有隊長說得出來。
 *       strict  HOLD 秒以內：排在模式的目標、答應隊友的事、自己喊的戰術前面            soft  之後到 SOFT 秒：附近沒有敵人的時候照原本的方向，打起來自己判斷
 *       會白白送死（doomed）就先回「做不到」加原因；隊長 INSIST 秒內再下一次同樣的，就照做
 *       倒下的時候也聽得到：重生的時候還沒過期就照做，那時候才回答
 *
 * 建議（offers）：每 0.5 秒把現在做得出來的戰術報給 server/orders.js——隊長的輪盤顯示最好的兩套；要真人幫忙的、隊長的指令還在所以自己不能喊的，變成「按 T」的建議。
 *
 * this.tm.order  { id 第幾道, k 哪一種, by 隊長, who, x, y, t, until, soft, one 只對我, said 回過了沒有, force }
 * this.tm.asked  { 哪一種情報: { who, from, x, y, until … } }
 */
const CFG = require('../shared/config.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');
const { ACT } = require('../shared/weapons.js');
const { PLAYS, BY } = require('./playbook-plays.js');
const { Mind, hyp, clamp } = require('./mind.js');
const { big } = require('./mind-chain.js');

const P = Mind.prototype, about = Book.about, CODE = LINES.CODE, WHY = LINES.WHY_CODE, KINDS = LINES.KINDS;
const HOLD = 8, SOFT = 20;      // 一道指令：幾秒內一定照做、幾秒後就完全不管了
const LEAD_NEAR = 300;      // 指揮喊集火：看得到的敵人在這麼近就先顧眼前，不轉身跑去別的地方（拿槍的對手 170 px 外照樣打得到人）
const LEAD_HOLD = 4, LEAD_SOFT = 8;      // 指揮（夢魘，mind-lead.js）下的：他每秒重看一次局勢、沒變才續下，所以短很多；「集火他」只是優先打他，打法照自己的
const INSIST = 3.6;             // 回了「做不到」之後，幾秒內再下一次就照做（3 秒，加上話傳過來的時間）
const CLOSE = 80, STRAY = 175;  // 跟著隊長：多近就不用再靠過去；守著、跟著的時候，敵人離那裡多遠就不追
const POST = 58;                // 守這裡：離那個點多遠以內算到了
const BUSY = 170;               // 對手在幾 px 以內算「正在打」
const OFFER = 0.5, LEAST = 0.4;
const TURN = { charge: 4.5, look: 5, sweep: 7, care: 8, going: 7, trap: 7, myult: 7 };      // 每一種情報算數幾秒
const slot = (r, id) => (r.a === id ? 'a' : r.b === id ? 'b' : r.c === id ? 'c' : '');

P.startOrders = function (T, fresh) { if (!T.asked || fresh) { T.asked = {}; T.order = null; T.refused = null; T.manAt = {}; T.said1 = {}; } T.offerAt = 0; T.keep = null; T.keepTo = 0; };
P.crewNow = function (now) { const T = this.tm; if (T.crew && now - T.crewAt < 0.2) return T.crew; T.crewAt = now; return (T.crew = this.hand.team ? this.hand.team() : { men: [], cap: 0 }); };
// 會自己回答的隊友（夢魘）才算得上「說好一起做」；真人聽得到，但不一定會回
P.talks = function (id) { const h = this.tm.heard[id]; return !!h && !h.man; };
P.askedOf = function (kind, now) { const q = this.tm.asked[kind]; return q && now < q.until ? q : null; };

// ------------------------------------------------------------------ 聽（mind-talk.js 的 hear 叫；回傳值和 HEAR 一樣）
P.hearMan = function (K, m, now, at, alive) {
  const T = this.tm; T.manAt[m.from] = now; if (K.cmd) return this.hearOrder(K, m, now, at, alive); if (m.to && m.to !== this.look.me.id) return null;      // 指揮只對某個人說的（照顧他）
  const h = MAN[K.id]; return h ? h(this, m, now, at, alive) : null;
};
const note = (M, kind, m, now) => { M.tm.asked[kind] = { who: m.who || 0, from: m.from, x: m.x, y: m.y, t: now, until: now + (TURN[kind] || 5) }; M.pickAt = 0; M.planAt = 0; };
const seenBy = (M, m, now, sure) => { if (m.who && m.who !== M.look.me.id) M.tm.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: now - 0.2, own: false, sure, from: m.from, bag: 0 }; };
const MAN = {
  look(M, m, now) { seenBy(M, m, now, true); note(M, 'look', m, now); return { yes: true, news: true }; },
  sweep(M, m, now) { seenBy(M, m, now, true); note(M, 'sweep', m, now); return { yes: true, news: true }; },
  here(M, m, now) {      // 說的是一個地方，不是哪一個人：那附近我看得到敵人就當他說的是那個，看不到就是不確定的線索
    const f = M.foeAt(m.x, m.y, 90); M.tm.intel[f ? f.id : 'g' + m.from] = { who: f ? f.id : 0, x: m.x, y: m.y, t: now - 0.2, own: false, sure: !!f, from: m.from, bag: 0 }; return { yes: true, news: true };
  },
  going(M, m, now, at, alive) { if (!alive) return null; note(M, 'going', m, now); M.tm.asked.going.weak = m.hp < 45; return { yes: true, news: true }; },
  care(M, m, now, at, alive) { if (!alive) return null; const T = M.tm; if (m.who === M.look.me.id) { T.safeTo = now + 6; return { yes: true, news: true }; } if (T.play && T.play.role && T.play.st === 'go') return { no: 'busy', news: false }; note(M, 'care', m, now); return { yes: true, news: true }; },
  trap(M, m, now) { const L = M.tm.shy || (M.tm.shy = []); L.push({ x: m.x, y: m.y, r: 46, until: now + TURN.trap }); if (L.length > 6) L.shift(); return { yes: true, news: false }; },
  aidme(M, m, now, at, alive) {      // 和夢魘的「需要支援」走同一套：量力而為，去得了就去，去不了說原因
    return M.helpHim(Object.assign({}, m, { k: CODE.help, n: Math.max(1, m.n || 0) }), now, at, alive);
  },
  charge(M, m, now, at, alive) {
    seenBy(M, m, now, true); if (!alive) return null; const T = M.tm, f = m.who ? M.foes.get(m.who) : null, us = 1 + M.knownMates(now).filter((o) => o.id !== m.from && hyp(o.x - m.x, o.y - m.y) < 280).length + 1, them = Math.max(1, m.n || 1);
    if (M.hpf < 0.25 || (us < them - 0.5 && m.hp < 50) || (m.hp < 25 && !(f && f.hpe < 40))) { T.asked.care = { who: m.from, from: m.from, x: m.x, y: m.y, t: now, until: now + 4 }; T.cover = { who: m.from, until: now + 3 }; T.peel = m.who || 0; M.planAt = 0; return { no: M.hpf < 0.25 ? 'hp' : 'lose', news: true }; }      // 他這樣上去多半打不贏：不跟著衝，改成掩護他
    note(M, 'charge', m, now); return { yes: true, news: true };
  },
  leaving(M, m, now, at, alive) {
    if (!alive) return null; const T = M.tm; T.said['back' + (m.who || 0)] = now; const f = m.who ? M.foes.get(m.who) : null;
    if (M.hpf > 0.45 && M.hpf * 100 > m.hp && f && f.on && f.d < 260 && (m.n || 1) < 3) { T.cover = { who: m.from, until: now + 3.5 }; T.peel = m.who; note(M, 'care', { who: m.from, from: m.from, x: m.x, y: m.y }, now); T.asked.care.until = now + 3.5; }      // 我血比他多：留在後面擋一下
    else if (!f || M.ch.r < 1.1) { T.safeTo = now + 4; const to = M.rally(M.knownMates(now), f || M.T || { x: m.x, y: m.y }); T.leaveTo = now + 2; T.leaveMine = false; T.leaveX = to.x; T.leaveY = to.y; }
    M.planAt = 0; return { yes: true, news: true };
  },
  myult(M, m, now, at, alive) { if (!alive || (m.cd || 0) > 0.6) return { no: 'cd', news: false }; note(M, 'myult', m, now); return { yes: true, news: false }; },
  upto(M, m, now) { const T = M.tm; T.asked = {}; T.duty = null; T.playAt = 0; T.bold = now + 5; M.planAt = 0; return { yes: true, news: false }; },
  boom(M, m, now) { M.tm.known['bigmove:' + (m.who || 0)] = { t: now, n: 0, seen: 0 }; M.tm.apart = { until: now + 2, x: m.x, y: m.y }; M.planAt = 0; return { yes: true, news: true }; }
};

// ------------------------------------------------------------------ 指令
P.hearOrder = function (K, m, now, at, alive) {
  const T = this.tm, me = this.look.me.id, lead = !m.man && this.crewNow(now).lead === m.from;      // 指揮型角色的夢魘下的（不是真人隊長）
  if (lead && K.id !== 'free' && K.id !== 'spread') (T.said1 || (T.said1 = {}))[m.to || 0] = { k: K.id, who: m.who || 0, x: m.x, y: m.y, t: at, by: m.from, to: m.to || 0 };      // 指揮下過的指令大家都聽得到（對別人說的也是）：他倒下的時候，暫代的人接著做（mind-lead.js 的 leadInherit）
  if (lead && K.id === 'free') T.said1 = {};
  if (m.to && m.to !== me) return null;      // 只對別人說的
  if (m.who && K.aim) seenBy(this, m, now, true);
  const O = { id: m.oid || 0, k: K.id, by: m.from, who: m.who || 0, x: m.x, y: m.y, mx: m.mx, my: m.my, t: at, until: at + (lead ? LEAD_HOLD : HOLD), soft: at + (lead ? LEAD_SOFT : SOFT), one: !!m.to, said: false, force: false, lead };
  if (lead && now < T.standTo && (O.k === 'fall' || O.k === 'follow' || O.k === 'hold')) return null;      // 我正在替隊伍斷後（自願的或被指定的）：對全隊喊的撤退、歸隊不是對我說的，時間到了再走
  if (lead && T.play && O.k !== 'fall') return null;      // 指揮的指令比較軟：正在做說好的戰術就先做完（撤退例外）。指揮自己也聽得到戰術，本來就不會對戰術裡的人下令（mind-lead.js 的 leadJobs）
  const R = T.refused; if (!lead && R && R.k === O.k && now - R.t < INSIST && (O.k !== 'strike' || R.who === O.who)) O.force = true;
  if (T.play && T.play.st !== 'go') this.playEnd(now, 'drop'); else if (T.play) this.playEnd(now, 'part');      // 新的指令蓋掉正在做的戰術
  T.queue = T.queue.filter((q) => !KINDS[CODE[q.id]].re); T.order = O; if (!lead) T.duty = null; if (!alive) return { yes: true, news: false };
  return this.decide(O, now);
};
P.decide = function (O, now) {
  const T = this.tm, why = O.force ? '' : this.doomed(O, now); O.said = true; this.planAt = 0; this.pickAt = 0;
  if (why) { T.refused = { k: O.k, who: O.who, t: now }; T.order = null; this.answerTo('cant', O, { why: WHY[why] }); return { no: why, news: true }; }
  T.refused = null; if (O.k === 'spread') T.apart = { until: now + 2.6, x: O.x, y: O.y, wide: true }; if (O.k === 'fall') { const to = this.rally(this.knownMates(now), this.T || { x: O.x, y: O.y }); O.x = to.x; O.y = to.y; T.safeTo = now + 6; }
  if (O.k === 'free') { T.order = null; T.asked = {}; }
  if (O.lead) { if (O.k !== 'strike') this.dash1(O, now); return { yes: true, news: true }; }      // 指揮的指令：照做就不用回（回一句要占掉 3 秒說話的空檔，報敵人位置那些更要緊）；做不到才說
  const s = this.etaOf(O, now); if (s > 1) this.answerTo('late', O, { num: Math.min(9, Math.ceil(s)) }); else this.answerTo('aye', O, {}); this.dash1(O, now); return { yes: true, news: true };
};
// 回覆排在最前面、不等上一句說完
P.answerTo = function (id, O, o) { const T = this.tm; o.who = O.by; o.re = CODE[O.k]; o.oid = O.id; if (T.on && T.deal && this.hand.say) T.queue.push({ id, o, until: this.look.now + 1.2 }); };
const goal = (M, O, now) => { if (O.k === 'follow') { const a = M.whereIs(O.by); if (a) { O.x = a.x; O.y = a.y; } return { x: O.x, y: O.y, r: CLOSE }; } if (O.k === 'strike') { const f = M.foes.get(O.who), q = M.tm.intel[O.who]; if (f && f.on) return { x: f.x, y: f.y, r: M.arm.gun ? M.arm.R * 0.8 : M.arm.R + 10 }; return q ? { x: q.x, y: q.y, r: 40 } : { x: O.x, y: O.y, r: 40 }; } return { x: O.x, y: O.y, r: O.k === 'hold' ? POST : 40 }; };
P.etaOf = function (O, now) {
  let s = this.helpless ? 1.2 : 0; if (O.k === 'free' || O.k === 'spread' || O.k === 'fall') return s; const g = goal(this, O, now), m = this.look.me; return s + Math.max(0, hyp(g.x - m.x, g.y - m.y) - g.r) / Math.max(60, this.spd * 1.3);
};
/*
 * 照做會不會白白送死：回傳原因，'' = 可以。撤退、散開、自由行動一定照做。
 * 看的是「那裡」有幾個敵人、我們去得了幾個、我自己還剩多少血——只用自己看到的和隊友說過的
 */
P.doomed = function (O, now) {
  if (O.k === 'fall' || O.k === 'spread' || O.k === 'free') return ''; const T = this.tm, m = this.look.me, g = goal(this, O, now), w = this.load(), boss = this.look.mode.boss;
  if (w.n && w.pts >= 2 && O.k !== 'follow') return 'gift';
  let them = 0, hp = 0; const near = (x, y) => hyp(x - g.x, y - g.y) < 170, cnt = new Set();
  for (const f of this.foes.values()) if (f.on && f.t.alive && now - f.t.t < 2.5 && near(f.x, f.y)) { cnt.add(f.id); them += f.t.npc && !f.t.c.boss ? 0.3 : 1; hp += f.hpe; }
  for (const id in T.intel) { const q = T.intel[id]; if (q.who && !cnt.has(q.who) && q.sure && now - q.t < 3 && near(q.x, q.y) && !(this.look.tracks.get(q.who) || {}).npc) { them += 1; hp += 100; } }
  if (!them) return ''; let us = 1; for (const o of this.knownMates(now)) if (hyp(o.x - g.x, o.y - g.y) < 300) us += 0.4 + 0.6 * o.hpf;
  if (this.hpf < 0.25 && !(O.k === 'strike' && hp < 45)) return 'hp';
  if (!boss && them - us >= 1.4) return 'many';
  if (!boss && O.k === 'strike' && us < 1.8 && this.hpf < 0.4 && hp > 80) return 'lose'; return '';
};
// 0.3 秒內要動起來：路還沒算好（整個房間的夢魘輪流算）之前先直直往那邊走
P.dash1 = function (O, now) {
  if (O.k === 'free' || O.k === 'spread' || this.rooted) return; const g = goal(this, O, now), m = this.look.me; if (hyp(g.x - m.x, g.y - m.y) < g.r) return; this.path = { gx: g.x, gy: g.y, pts: [g.x, g.y], i: 0, until: now + 0.3 };
};
// 現在照不照隊長的做：2 = 一定、1 = 只在沒事的時候、0 = 沒有
P.under = function (now) { const O = this.tm.order; return !O || !this.tm.on ? 0 : now < O.until ? 2 : now < O.soft ? 1 : 0; };

// 每次想的時候（talk 叫）：指令還在不在、重生之後補回答、報戰術
P.orderTick = function (now) {
  const T = this.tm, O = T.order, crew = this.crewNow(now); if (O) {
    const cap = crew.cap || crew.lead || 0; if (now > O.soft || cap !== O.by || (O.k === 'strike' && this.gone1(O, now))) T.order = null;      // 沒有真人隊長的時候，指揮（夢魘）下的也算數（mind-lead.js）
    else if (!O.said) { if (now < O.until) this.decide(O, now); else O.said = true; }
  }
  if (T.shy && T.shy.length && now > T.shy[0].until) T.shy.shift();
  if (now >= T.offerAt && this.hand.offer) { T.offerAt = now + OFFER; if (crew.men.length) this.offers(now, crew); }
};
P.gone1 = function (O, now) { const t = this.look.tracks.get(O.who); return (!!t && !t.alive) || this.tm.fell[O.who] > O.t; };

// ------------------------------------------------------------------ 照做：挑目標（pick 叫）
P.askPick = function (f, now) {
  const T = this.tm; let s = 0; if (!T.on) return 0; const O = T.order, u = O ? this.under(now) : 0;
  if (u) {
    if (O.k === 'strike') { if (f.id === O.who) s += O.lead ? (u === 2 ? 1.2 : 0.3) * (f.d < 300 ? 0.3 + 0.7 * this.handy(f) : 0.3) : u === 2 ? 4 : 0.5; }      // 指揮喊的：順手才換過去打（硬拉過去會轉身挨打）
    else if (O.k === 'follow' || O.k === 'hold') { const g = goal(this, O, now), e = hyp(f.x - g.x, f.y - g.y); s += (e < STRAY ? 0.5 : -0.9) * (u === 2 ? 1 : 0.4); }
  }
  const h = f.d < 300 ? 0.4 + 0.6 * this.handy(f) : 0.2; let q = this.askedOf('sweep', now); if (q && q.who === f.id) s += 1.6 * h;
  q = this.askedOf('look', now); if (q && q.who === f.id) s += 0.8 * h; q = this.askedOf('charge', now); if (q && q.who === f.id) s += 0.6 * h;
  q = this.askedOf('care', now); if (q) { const o = this.whereIs(q.who); if (o && hyp(f.x - o.x, f.y - o.y) < 130) s += 0.55; }
  q = this.askedOf('myult', now); if (q) { const o = this.whereIs(q.from); if (o && hyp(f.x - o.x, f.y - o.y) < 150) s += 0.25; } return s;
};
// 利害分析（weigh 叫）：隊友說要上了，一起上比較划算；隊長喊集火的那個人也是
P.askPress = function (f, now) { const q = this.askedOf('charge', now); let s = 0; if (q && (q.who === f.id || hyp(f.x - q.x, f.y - q.y) < 160)) s += 0.22; const O = this.tm.order; if (O && O.k === 'strike' && O.who === f.id && this.under(now) === 2) s += O.lead ? 0.15 : 0.6; return s; };
// 控制技能、大招（teamCast 叫）：隊友的大招好了就先控制住；隊長喊集火的時候，留著的招可以交出來了（Boss 露出破綻就是這時候喊的）
P.askCast = function (k, f, now) {
  let v = 0; const s = about(k), q = this.askedOf('myult', now); if (q && s.cc >= 0.45 && f.still < 0.2) { const o = this.whereIs(q.from); if (o && hyp(f.x - o.x, f.y - o.y) < 200) v += 0.25; }
  const O = this.tm.order; if (O && O.k === 'strike' && this.under(now) === 2) v += O.lead ? (O.who === f.id ? (big(k) ? 0.15 : 0.05) : 0) : O.who === f.id ? (big(k) ? 0.3 : 0.1) : -0.2;      // 指揮喊的：招照樣可以用在眼前的人身上（真人隊長喊的才會留著）
  if (O && O.k === 'fall' && this.under(now) === 2 && s.rush) v -= 0.6;
  const T = this.tm, g = T.crew && T.crew.sug || (now < T.keepTo ? T.keep : null), D = g && BY[g.play], l = D && D.need && D.need[g.slot]; if (l && l.indexOf(k.kind) >= 0 && f.hpe > s.dmg) v -= 0.5; return v;      // 建議還在等真人按 T：要用到的招先留著（最多 2 秒）
};
/*
 * 看得到對手、排計畫的時候（makePlan 最後那一段最先問這裡）。
 * 回傳 1 = 往哪裡走已經決定了；2 = 照開打的計畫，但是模式的目標、自己喊的戰術、會合先不管；0 = 沒有指令
 */
P.obey = function (f, pl, now) {
  const T = this.tm, O = T.order, m = this.look.me; if (!O || !O.said || this.under(now) !== 2) return 0; const g = goal(this, O, now), d = hyp(g.x - m.x, g.y - m.y), e = hyp(f.x - g.x, f.y - g.y), touch = f.los && f.clear && f.d < (this.arm.gun ? 60 : this.arm.R + 14);
  const to = (id, x, y, run) => { pl.id = id; pl.band = null; pl.free = 1; pl.sprint = run === undefined ? 1 : run; pl.cover = 0; this.goTo(clamp(x, 14, this.look.map.PW - 14), clamp(y, 14, this.look.map.PH - 14), now); this.note1('order'); return 1; };
  switch (O.k) {
    case 'follow': case 'hold': {
      if (O.lead && (f.d < BUSY || this.ch.kill)) return 0;      // 指揮喊的集合、守點：眼前正在打就先打完（轉身走會挨打），沒有人纏著才過去
      const id = O.k === 'hold' ? 'post' : 'follow', far = O.k === 'hold' ? POST : 130; if (d > far + 60) { pl.wG *= 0.5; return to(id, g.x, g.y); }      // 還很遠：先過去再說
      if (e > STRAY && !touch) { pl.wG *= 0.7; const q = this.spotBy(g.x, g.y, O.k === 'hold' ? 34 : 52); return to(id, q.x, q.y, d > 90 ? 1 : 0.3); }      // 敵人在外面：不追，留在原地（打得到就照打）
      if (AWAYS.has(pl.id) && d > 40) { pl.wG *= 0.9; const q = this.spotBy(g.x, g.y, 40); return to(id, q.x, q.y); }                                         // 本來想跑去別的地方：往隊長說的地方退
      if (pl.id === 'press' || pl.id === 'poke') this.note1('order'); return 2;
    }
    case 'strike': {
      if (O.lead) { if (f.id === O.who) { this.note1('order'); return 0; } if (f.d < BUSY || this.ch.kill || (f.seen && f.d < LEAD_NEAR)) return 0; return to('join', g.x, g.y); }      // 指揮喊的集火：眼前有人在打就先顧眼前，沒有才過去；打法、戰術都照自己的
      if (f.id !== O.who) { if (f.d < 90 && f.chase) return 2; return to('join', g.x, g.y); }      // 還沒看到他：先往他那裡去；路上被貼住就先顧眼前
      if (f.t.fl & CFG.FL.INVULN || f.ring) return 2; if (this.hpf < 0.15 && !O.force && f.hpe > 60) return 2;      // 打不進去、自己快倒了：時機自己抓
      pl.id = 'strike'; pl.wG *= 1.3; pl.wR *= 0.87; pl.sprint = 1; pl.cover = 0; pl.free = 0; if (!this.arm.gun && !this.arm.circle) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; this.note1('order', 'strike'); if (!f.los || (f.d > 240 && !this.arm.gun)) return to('strike', f.x, f.y); return 2;
    }
    case 'fall': { if (d > 40) { pl.wG *= 0.4; pl.wR *= 1.2; return this.badWay(g.x, g.y, f) && f.d < 120 ? (this.flee(f, now, 0.9), pl.id = 'retreat', pl.band = null, pl.sprint = 1, this.note1('order'), 1) : to('retreat', g.x, g.y); } pl.id = 'retreat'; pl.band = [200, 420]; pl.wB = 0.3; pl.sprint = 1; this.note1('order'); return 2; }
  }
  return 0;
};
const AWAYS = new Set(['retreat', 'kite', 'gather', 'evade', 'deny', 'gift', 'loot', 'carry', 'frun', 'fmate', 'ftouch', 'fhunt']);
// 不要全部擠在同一點：照編號站在不同的方向
P.spotBy = function (x, y, r) {
  const m = this.look.me, map = this.look.map; for (let i = 0; i < 6; i++) { const a = (m.id * 2.4 + i * 1.05) % 6.283, q = { x: clamp(x + Math.cos(a) * r, 14, map.PW - 14), y: clamp(y + Math.sin(a) * r, 14, map.PH - 14) }; if (!map.circleBlocked(q.x, q.y, 7)) return q; } return { x, y };
};
// 真人說的情報會改走位的：想去這裡、照顧他。排在自己答應的事後面。回傳 true = 往哪裡走已經決定了
P.askPlan = function (f, pl, now) {
  const T = this.tm, C = this.ch, m = this.look.me; if (!T.on || pl.id === 'last' || C.kill) return false; const go = (id, x, y) => { pl.id = id; pl.band = null; pl.free = 0.9; pl.sprint = 1; pl.cover = 0; this.goTo(x, y, now); this.note1('asked'); return true; };
  let q = this.askedOf('care', now); if (q && f.d > 95) { const o = this.whereIs(q.who); if (o) { const d = hyp(o.x - m.x, o.y - m.y), e = hyp(f.x - o.x, f.y - o.y); if (d > 110 && e > 60) return go('ward', o.x, o.y); } }
  q = this.askedOf('going', now); if (q && f.d > 110 && !(f.chase && f.d < 150)) { const o = this.whereIs(q.from); if (o && hyp(o.x - m.x, o.y - m.y) > 120 && this.hpf > 0.35) return go('guide', o.x, o.y); }
  q = this.askedOf('charge', now); if (q && (q.who === f.id) && C.r > 0.75 && this.hpf > 0.25 && (pl.id === 'poke' || pl.id === 'press' || pl.id === 'gather')) { pl.id = 'push'; pl.wG *= 1.2; pl.wR *= 0.92; pl.sprint = 1; if (!this.arm.gun && !this.arm.circle) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; this.note1('asked', 'push'); if (f.d > 170 && !this.arm.gun) return go('push', f.x, f.y); }
  return false;
};
// 沒有對手的時候：照隊長的方向，或真人說的
P.obeyIdle = function (now, pl) {
  const T = this.tm, O = T.order, m = this.look.me, u = O && O.said ? this.under(now) : 0; const go = (id, x, y, near, why) => { const d = hyp(x - m.x, y - m.y); pl.id = id; this.way(id, 0.95, 0.2, why); if (d < near) { pl.sprint = 0; pl.free = 0; this.path = null; return true; } pl.sprint = d > 90 ? 1 : 0.3; this.goTo(clamp(x, 14, this.look.map.PW - 14), clamp(y, 14, this.look.map.PH - 14), now); return true; };
  if (!u && this.load().n) return false; if (u && !(u === 1 && this.heist())) {
    const g = goal(this, O, now), d = hyp(g.x - m.x, g.y - m.y);
    if (O.k === 'follow') { if (d > 130) return go('follow', g.x, g.y, 40, 'order'); const q = this.spotBy(g.x, g.y, 50); return go('follow', q.x, q.y, 16, 'order'); }
    if (O.k === 'hold') { const q = this.spotBy(g.x, g.y, 32); return go('post', q.x, q.y, 14, 'order'); }
    if (O.k === 'strike') return go('join', g.x, g.y, 30, 'order');
    if (O.k === 'fall' && u === 2) return go('retreat', g.x, g.y, 34, 'order');
  }
  const c = this.askedOf('care', now); if (c) { const o = this.whereIs(c.who); if (o) return go('ward', o.x, o.y, 55, 'asked'); }
  const q = this.askedOf('going', now); if (q && !this.heist()) { const o = this.whereIs(q.from), x = q.weak && o ? o.x : q.x, y = q.weak && o ? o.y : q.y; return go('guide', x, y, 44, 'asked'); }      // 他血少：陪在他旁邊；不然就一起過去
  const p = this.askedOf('charge', now); if (p) { const o = this.whereIs(p.from) || p; return go('push', o.x, o.y, 60, 'asked'); } return false;
};
// 小心：那附近盡量繞開（judge 叫）
P.shyAt = function (x, y) { let v = 0; for (const z of this.tm.shy) { const d = hyp(x - z.x, y - z.y); if (d < z.r) v -= 0.3 * (1.3 - d / z.r); } return v; };

// ------------------------------------------------------------------ 現在做得出來的戰術
P.offers = function (now, crew) {
  const T = this.tm, f = this.T, out = []; if (!f || !f.on || !f.seen || this.helpless || this.muted || this.wind || this.stance || (f.t.fl & CFG.FL.INVULN) || this.look.me.act === ACT.MUGA || this.load().n >= 2) { this.hand.offer(out); return; }
  const all = this.knownMates(now), bots = this.partners(all, f, now), men = all.filter((o) => o.seen && crew.men.indexOf(o.id) >= 0 && hyp(o.x - f.x, o.y - f.y) < 300), boss = !!f.t.c.boss, horde = f.t.npc && !boss, held = this.under(now) === 2; if (!bots.length && !men.length) { this.hand.offer(out); return; }
  for (const D of PLAYS) {
    if (D.id === 'scatter' || !this.playFits(D, this.roleOn() ? T.job : null) || (boss && !D.boss) || (horde && !D.horde) || (T.noPlay && T.noPlay.has(D.id))) continue; let r = bots.length ? D.plan(this, f, bots, now) : null, man = 0;
    if (!r && men.length) { r = D.plan(this, f, bots.concat(men), now); if (r) for (const o of men) { const s = slot(r, o.id); if (!s) continue; man = 1; if ((D.need && D.need[s]) || D.first === s || (D.hold && s !== 'c') || (D.reach && D.reach[s] && hyp(o.x - f.x, o.y - f.y) > D.reach[s])) { r = null; break; } } }      // 要真人幫忙的：只給他不用特定技能、也不用出第一招的位置
    if (!r) continue; const v = r.v - this.worn(D, now) - (man ? 0.05 : 0); if (v < LEAST) continue;
    out.push({ play: D.code, v, who: r.who || f.id, a: r.a || 0, b: r.b || 0, c: r.c || 0, x: Math.round(r.x), y: Math.round(r.y), tx: r.tx || 0, man, held, span: D.span, quick: !!D.quick });
  }
  // 剛報了一套要真人幫忙、又要用到我的招的：建議跳出來之前先留一下，不然他按了 T 才發現招已經放掉（十秒內只留一次，不會一直等）
  if (now - (T.keepAt || -99) > 10) for (const o of out) { const D = BY[o.play], l = slot(o, this.look.me.id); if (o.man && D.need && D.need[l]) { T.keepAt = now; T.keepTo = now + 0.6; T.keep = { play: o.play, slot: l }; break; } }
  this.hand.offer(out);
};

module.exports = { MAN, HOLD, SOFT, INSIST, LEAD_HOLD, LEAD_SOFT };
