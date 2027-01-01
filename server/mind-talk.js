'use strict';
/*
 * PIXEL ARENA V0.35 - 夢魘的大腦：跟隊友說話（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 只有有隊友的模式（喪屍、Boss、偷禮物）才會用到；沒有隊友的時候 this.tm.on 是 false，下面全部跳過。
 * 有哪幾種話、怎麼寫在 shared/lines.js；怎麼送、誰聽得到、延遲多久在 server/radio.js。
 *
 *   talk    每次想的時候：有沒有該說的（SAY 那一段），一次說一句，最急的先
 *   hear    聽到隊友的話：記下來（隊友在哪、敵人在哪、他哪一招交掉了），再決定要不要照做。照做 = 「收到」，不照做 = 「做不到」加原因
 *   focus   集火的對象和分工：誰先控制（cc）、誰站前面承受傷害（tank）、誰留著救人（save）。喊的人分，聽到的人同意了就照做
 *   duty    答應了要去幫誰
 *
 * 說的內容只能是自己看到的（look）、推測的、自己打算做的，一律從大腦自己的資料拿；推測的 sure 是 0。大腦看到的就是真人看得到的，
 * 所以被騙的時候（皮行者穿著別人的皮、學舌的假聲音）會照著被騙的樣子說出去。不會故意說不是真的事——每一欄都是當下自己相信的值。
 *
 * ---- 新增一種話要補什麼 ----  shared/lines.js 加一筆；這裡 talk 裡加「什麼時候說」、HEAR 加「聽到之後怎麼做」。
 * ---- 新增一個角色要補什麼 ----  不用。誰有控制、誰耐打、哪一招算關鍵，都是看角色資料和 playbook.js 的 KINDS 算出來的。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');
const { big } = require('./mind-chain.js');

const P = Mind.prototype, about = Book.about, KINDS = LINES.KINDS, CODE = LINES.CODE, WHY = LINES.WHY_CODE;
const LOG = 40;                 // 收發的紀錄留幾筆（思維顯示用）
const PAUSE = 0.3;              // 兩句話之間至少隔幾秒
const KNOW = 4;                 // 隊友自己說的位置幾秒內還算數
const REACH = 330;              // 多近算「可以一起打」
const cc = (k) => about(k).cc >= 0.45;
// ---- 調出來的數字：改了要用 node tools/bots.js team 重量 ----
const FOCUS = 0.3, WEAK = 0.3, EXTRA = 70;      // 講好集火的人加多少分、他的血越少再加多少；要多走幾 px 才打得到他就不加了（硬拉過去會轉身挨打，量過越用力越差）
const WAIT = 0.12, HOLD = 0.25, CHAIN = 0.25;   // 控制技能先忍一下：輪到別人先放、隊友正要開大、他本來就還動不了
const BUSY = 170;                               // 對手在幾 px 以內算「正在打」：走不開
const NEAR = 220;                               // 去幫忙的時候，離敵人多近就照一般的打法，不再直直趕過去
const HEAL = 0.6;                               // 附近沒有敵人的時候，血少於幾成就先去找補給
const LIFE = 0.7, PACK = 0.8, LATE = 2.5;       // 偷禮物：去幫一個人值幾分、他或他的對手背上每一分再加多少；要走幾秒以上就來不及了（一場架平均四五秒就打完）
const FAN = 40;                                 // 偷禮物：照箭頭走的時候，左右多寬之內算同一個方向
const DOOM = { last: 1, cut: 1, deny: 1 };      // 這些計畫有自己的理由，不要改掉

P.startTeam = function () {
  let T = this.tm;
  if (!T) {
    T = this.tm = {
      on: !!(this.look.mode.coop || this.look.mode.teams) && !this.look.mode.story, deal: true, list: [], at: -1, box: {}, heard: {}, intel: {}, told: {}, coming: {}, eye: {}, said: {}, sent: {}, had: {}, calls: {}, queue: [], log: [],
      sayAt: 0, talkAt: 0, teamAt: -9, mates: 0, focus: null, duty: null, hold: null, role: '', peel: 0, cover: null, callAt: 0, safeTo: -1, leaveTo: -1, standTo: -1, leaveMine: false, leaveX: 0, leaveY: 0, later: [], base: 0, baseAt: -9, waitTo: -1
    };
  }
  this.startCalls(T, T.round !== this.look.round);                 // V0.38：特殊呼叫（mind-call.js）、戰術（mind-play.js）
  this.startOrders(T, T.round !== this.look.round);                // V0.42：真人說的情報、隊長的指令（mind-order.js）
  this.startRoles(T, T.round !== this.look.round);                 // V0.49：定位與分工（mind-role.js）
  this.startLead(T.round !== this.look.round);                     // 指揮型角色的指揮邏輯（mind-lead.js）
  // 新的一回合：大家的冷卻都重來，之前聽說的都不算數了
  if (T.round !== this.look.round) { T.round = this.look.round; for (const k of ['told', 'sent', 'had', 'intel', 'heard', 'eye', 'calls']) T[k] = {}; }
  // 倒下：分工、答應過的事都取消；聽來的消息留著
  T.focus = null; T.duty = null; T.hold = null; T.role = ''; T.peel = 0; T.cover = null; T.callAt = 0; T.safeTo = -1; T.leaveTo = -1; T.standTo = -1; T.queue.length = 0; T.later.length = 0; T.coming = {}; T.at = -1; this.startPlays(T);
};

// ------------------------------------------------------------------ 知道的隊友
// 畫面上看得到的，加上剛剛說過話的（他自己說的位置和血量）。盟約的對方不算：那是暫時的
P.knownMates = function (now) {
  const T = this.tm, L = this.look, out = T.list; if (T.at === L.tick) return out; T.at = L.tick; out.length = 0; if (!T.on) return out;
  for (const t of L.tracks.values()) {
    if (!t.alive || !t.c || t.npc || now - t.t > 0.6 || this.hostile(t) || (L.pact && L.pact.id === t.id)) continue;
    const o = this.mateOf(t.id); o.x = t.x; o.y = t.y; o.hpf = t.hp / t.max; o.t = t.t; o.seen = true; o.c = t.c; o.k = t; o.till = T.coming[t.id] || -1; out.push(o);
  }
  for (const id in T.heard) {
    const h = T.heard[id], r = L.roster[id]; if (now - h.t > KNOW || !r || r.npc || out.some((o) => o.id === +id)) continue;
    const o = this.mateOf(+id); o.x = h.x; o.y = h.y; o.hpf = h.hpf; o.t = h.t; o.seen = false; o.c = r.c; o.k = null; o.till = T.coming[id] || -1; out.push(o);
  }
  return out;
};
P.mateOf = function (id) { const T = this.tm; return T.box[id] || (T.box[id] = { id, x: 0, y: 0, hpf: 1, t: 0, seen: false, c: null, k: null, till: -1 }); };
// 不重複說同一件事：也看得到那裡、會說話的隊友裡，編號比我小的有幾個。他們先說；說了我就不用再說（剛開場還不知道誰會說話：先當作都會）
P.before = function (x, y, now) { const T = this.tm, me = this.look.me.id; if (!T.since) T.since = now; let n = 0; for (const o of this.knownMates(now)) if (o.id < me && hyp(o.x - x, o.y - y) < 250 && ((now - T.since < 8 && !T.heard[o.id]) || (this.talks(o.id) && now - T.heard[o.id].t < 60))) n++; return n; };
// 名單上有幾個隊友（倒下的也算）：一個都沒有就不用說話
P.teamSize = function (now) {
  const T = this.tm, L = this.look, m = L.me; if (now - T.teamAt < 1) return T.mates; T.teamAt = now; T.mates = 0;
  for (const id in L.roster) { const r = L.roster[id]; if (r.id !== m.id && !r.npc && !r.owner && (L.mode.coop || (r.team >= 0 && r.team === m.team))) T.mates++; }
  return T.mates;
};
P.teamFallen = function (e, now) {
  const T = this.tm, id = e[1]; T.fell[id] = now; T.slain[id] = e[2]; delete T.heard[id]; delete T.coming[id]; delete T.intel[id]; delete T.calls[id]; this.leadFallen(e, now);
  if (T.focus && T.focus.who === id) { T.focus = null; T.role = ''; } if (T.duty && T.duty.who === id) T.duty = null; if (T.cover && T.cover.who === id) T.cover = null;
};

// 敵方的福爾圖娜放了「修正」：他們的冷卻歸零了，之前聽說「交掉了」的不算數（自己這一隊的不影響敵人）
P.teamAmend = function (e) { const t = this.look.tracks.get(e[1]); if (e[1] !== this.look.id && !(t && !this.hostile(t))) this.tm.told = {}; };

// ------------------------------------------------------------------ 說
// 想說一句話：排進去，等輪到（同一句話 gap 秒內不重複）
P.say = function (id, o, now, gap) {
  const T = this.tm; if (!T.on || !T.deal || !this.hand.say || !this.teamSize(now)) return false;
  const key = id + (o.who || 0) + (o.re || ''); if (now < (T.said[key] || -99) + (gap || 0)) return false;
  T.said[key] = now; T.queue.push({ id, o, until: now + (o.sure === 0 ? 0.6 : 1.2) }); return true;
};
P.reply = function (id, m, now, o) { o = o || {}; o.who = m.from; o.re = m.k; return this.say(id, o, now, 1.5); };
const RUSH = { play: 1, can: 1, count: 1, halt: 1, yours: 1, aye: 1, late: 1, cant: 1 };      // 戰術的一來一往：不用等上一句說完（V0.38）
const AT = { spot: 1, focus: 1, ult: 1, spent: 1, grown: 1, eating: 1, brim: 1, horse: 1, changed: 1, ara: 1, seer: 1, mine: 1, trade: 1 };      // 這幾種說的是「他在哪裡」：排隊的時候他會動，說出口的那一刻再看一次
// 排隊的時候情況變了：招已經用掉、不去幫了、他倒下了，就不說出口（說出來就不是真的）
P.stillSo = function (id, m) {
  const T = this.tm, him = m.who ? this.look.tracks.get(m.who) : null;
  if (id === 'ready') return this.ready.some((k) => k.uid === m.uid);
  if (id === 'ult') return !!this.intent && this.intent.k.uid === m.uid || this.look.now - (this.castAt[m.uid] === undefined ? -9 : this.castAt[m.uid]) < 0.2;      // 正要放、或剛放出來
  if (id === 'focus') return !!T.focus && T.focus.by === this.look.me.id && T.focus.who === m.who && (!him || him.alive);      // 已經改成照別人喊的了
  if (id === 'ok') return m.re === CODE.help ? !!T.duty && T.duty.who === m.who : m.re === CODE.focus ? !!T.focus && T.focus.by === m.who : true;
  if (id === 'rear' || id === 'go') return !!T.cover && T.cover.who === m.who;
  // V0.38
  if (id === 'play') return !!T.play && T.play.by === this.look.me.id && T.play.D.code === m.play && T.play.st === 'ask' && !T.play.sent;
  if (id === 'can') return !!T.play && T.play.by === m.who && !!T.play.role;
  if (id === 'eating') return !!him && him.alive && (him.act === ACT.GNAW || (him.bits & 4) !== 0);
  if (id === 'horse') return !!him && him.alive && CH.mountedOfBits(him.bits);
  if (id === 'world') return !!him && him.act === ACT.SANZEN;
  if (id === 'mine') return !!him && him.alive && !(T.spare && T.spare.who === m.who);
  if (id === 'full') return this.load().n >= 2;
  if (id === 'gotflag' || id === 'shield' || id === 'flagged' || id === 'flagdown') { const C = this.ctf(); return !!C && (id === 'flagged' ? C.own.st === 1 : id === 'flagdown' ? C.own.st === 2 || C.foe.st === 2 : C.mine); }      // V0.69
  if (id === 'rescue') return !!this.look.boss && this.look.boss[8] === m.who && T.rescue === this.look.me.id;      // 別人先說要去了
  if (id === 'count' || id === 'halt' || id === 'yours' || id === 'jeer') return true;      // jeer：V0.51，罵的就是倒下的人
  if (id === 'where') return this.leadMissing(m.who);      // 已經有人看到了就不用問
  return id === 'no' || !him || him.alive;
};
P.sayOut = function (now) {
  const T = this.tm, Q = T.queue; if (now < T.sayAt && !Q.some((q) => RUSH[q.id] || q.o.re === CODE.play)) return; let b = -1;
  for (let i = Q.length - 1; i >= 0; i--) { if (now > Q[i].until) { Q.splice(i, 1); if (b >= 0) b--; continue; } if (b < 0 || KINDS[CODE[Q[i].id]].u >= KINDS[CODE[Q[b].id]].u) b = i; }
  if (b < 0) return; const q = Q.splice(b, 1)[0], me = this.look.me, m = Object.assign({}, q.o);
  if (!this.stillSo(q.id, m)) return;
  if (q.id === 'havecc') { const b = this.ccLeft(); if (b > 15) q.id = 'nocc'; else { m.num = b < 0.4 ? 0 : Math.ceil(b); m.eta = b; } }      // 排隊的時候可能剛好用掉了：說出口的那一刻再看一次
  T.sayAt = now + PAUSE;
  m.k = CODE[q.id]; if (m.sure === undefined) m.sure = 1; if (AT[q.id] && m.sure && m.who) { const f = this.foes.get(m.who); if (f) { m.x = f.seen ? f.x : f.t.x; m.y = f.seen ? f.y : f.t.y; } } if (q.id === 'spent' && m.sure) { const t = this.look.tracks.get(m.who), k = t && CH.skillByUid(t.c, m.uid), at = k ? t.casts[k.cdUid] : undefined; if (at === undefined) return; m.cd = now - at; } m.mx = me.x; m.my = me.y; m.hp = Math.round(this.hpf * 100);
  let n = 0; for (const f of this.near) if (f.seen && f.d < 260) n++; m.n = n;
  const w = this.load(); if (w.n && !w.flag) m.pts = w.pts; if (w.flag && m.why === WHY.gift) m.why = WHY.flag; if (m.who) { const b = this.bagOf(m.who); if (b) m.bag = b; }
  if (q.id === 'play') T.play.sent = now;
  this.hand.say(m); this.note('out', m, now); const s = this.stats.say || (this.stats.say = {}); s[q.id] = (s[q.id] || 0) + 1;
};
// 他背上看得到幾分的禮物
P.bagOf = function (id) { const b = this.look.bags.get(id); return b ? b.n + 2 * (b.big || 0) : 0; };
P.note = function (dir, m, now, v) { const L = this.tm.log; L.push({ t: Math.round(now * 10) / 10, dir, from: m.from || this.look.id, k: m.k, sure: m.sure ? 1 : 0, who: m.who || 0, why: m.why || 0, num: m.num, play: m.play || 0, uid: m.uid === undefined ? -1 : m.uid, cc: m.cc || 0, tank: m.tank || 0, save: m.save || 0, yes: v && (v.yes || v.no) ? !!v.yes : undefined, no: v && v.no ? WHY[v.no] : 0 }); if (L.length > LOG) L.shift(); };

P.talk = function (now) {
  const T = this.tm, L = this.look, m = L.me; if (!T.on || !T.deal) return;
  if (T.later.length) this.answer(now);
  this.orderTick(now);                                                // V0.42：隊長的指令還在不在、報上做得出來的戰術
  if (this.roleOn()) { this.divide(now); this.sneakTick(now, this.knownMates(now)); this.foilTick(now, this.knownMates(now)); }      // V0.49：分工、有沒有人繞到後面、看不看得出他們在用什麼戰術
  this.leadTick(now);                                                 // 指揮型角色：一秒想一次整隊的事、下指令（mind-lead.js）
  this.playTick(now, this.knownMates(now));                           // V0.38：正在做的戰術、要不要喊一套
  if (T.queue.length) this.sayOut(now);
  if (now < T.talkAt) return; T.talkAt = now + 0.2; if (!this.teamSize(now)) return;
  const mates = this.knownMates(now), f = this.T, on = !!f && f.on && f.seen, S = this.ch.s, md = L.mode, C = this.ch;
  if (T.focus && (now > T.focus.until || !this.stillThere(T.focus, now))) { T.focus = null; T.role = ''; }
  if (T.duty && now > T.duty.until) T.duty = null;
  // ---- 需要支援：打不贏、被圍、快死了、被 Boss 抓住 ----
  const held = md.boss && L.boss && L.boss[8] === m.id;
  if (held) this.say('help', { who: L.boss[2], x: m.x, y: m.y }, now, 3);
  else if (on && f.d < 240) {
    const crowd = this.near.length > 3 && this.near[3].d < 130, lose = f.t.npc ? this.hpf < 0.4 || crowd && this.hpf < 0.7 : C.r < 0.8 || this.hpf < 0.4 && f.d < 160;
    if (lose && S.near < T.mates) this.say('help', { who: f.id, x: m.x, y: m.y }, now, 4);
  }
  // ---- 隊友快倒了、旁邊有人在打他：叫他先走，我去擋 ----
  if (this.hpf > 0.5 && !this.helpless) for (const o of mates) {
    if (!o.seen || o.hpf > 0.3 || hyp(o.x - m.x, o.y - m.y) > 230) continue; const g = this.foeAt(o.x, o.y, 150); if (!g) continue;
    if (this.say('go', { who: o.id, x: o.x, y: o.y }, now, 6)) { T.cover = { who: o.id, until: now + Math.min(3.5, this.reasonRear(now)) }; T.peel = g.id; }
  }
  // ---- 撤退：算進隊友也打不贏 ----
  if (on && C.core === 'retreat' && S.near && C.r < 0.6 && !f.t.npc) { const to = this.rally(mates, f); if (this.say('back', { who: f.id, x: to.x, y: to.y }, now, 6)) { T.leaveTo = now + 2; T.leaveMine = true; T.leaveX = to.x; T.leaveY = to.y; } }
  // ---- 集火 ----
  if (on) this.callFocus(now, mates);
  // ---- 他的招交掉了：隊友不一定看到 ----
  for (const g of this.near) {
    if (!g.seen || (g.t.npc && !(md.boss && g.t.max > 400))) continue; const all = g.t.c.allSkills; if (!all) continue;
    for (const k of all) { if (!k || k.evolved || k.cooldown < 6 || !big(k)) continue; const at = g.t.casts[k.cdUid], key = g.id + ':' + k.cdUid; if (at === undefined || at <= (T.sent[key] || -1e9) + 0.5 || now - at > 2.5 || at > now + 0.1 || now - at < 0.4 * this.before(g.x, g.y, now)) continue; T.sent[key] = at; this.say('spent', { who: g.id, uid: k.uid, x: g.x, y: g.y }, now, 0.5); }
  }
  if (md.ctf) this.flagTalk(now);                                   // V0.69：旗被拿走、拿到旗、要人護送、旗掉了
  this.bandTalk(now, mates);                                         // V0.47：看到敵方的指揮台
  this.callTick(now, mates);                                         // V0.38：特殊呼叫
  // ---- 發現敵人：還沒有人說過、隊友看不到的 ----
  this.sightings(now, mates);
  // ---- 技能好了：旁邊有隊友、正在打 ----
  for (const k of this.ready) if (big(k) && k.cooldown >= 12) { if (T.had[k.uid] === false && on && mates.some((o) => hyp(o.x - m.x, o.y - m.y) < 360)) this.say('ready', { uid: k.uid, cd: 0 }, now, 8); T.had[k.uid] = true; }
  for (const id in T.had) if (T.had[id] && !this.ready.some((k) => k.uid === +id)) T.had[id] = false;
  if (T.queue.length) this.sayOut(now);
};
// 要放大招了（mind-act.js 決定出手的時候叫）：讓隊友知道，控制不要疊在一起
// 「無我」的時候放不出別的技能，不要先喊
P.teamCall = function (k, f, now) { if (this.tm.on && this.look.me.act !== ACT.MUGA && big(k) && (k.ult || k.cooldown >= 20) && this.say('ult', { who: f.id, uid: k.uid, x: f.x, y: f.y }, now, 3)) this.sayOut(now); };

P.foeAt = function (x, y, r) { let b = null, bd = r; for (const f of this.foes.values()) if (f.on && f.seen) { const d = hyp(f.x - x, f.y - y); if (d < bd) { bd = d; b = f; } } return b; };
// 往哪裡退：偷禮物是自己的煙囪；其他模式挑一個地方（出生點、補給箱），離每個敵人都遠、大家走過去都不用經過他們，兩隊各有一個家的話靠自己家那一邊
P.rally = function (mates, f) {
  const L = this.look, m = L.me, map = L.map, H = this.heist(); if (H) { const h = this.homeSpot(H); return { x: h.x, y: h.y }; }
  const us = [m].concat(mates.filter((o) => hyp(o.x - f.x, o.y - f.y) < REACH + 60)), them = this.near.filter((g) => g.d < 420), st = L.mode.teams && map.heist && m.team >= 0 ? map.heist.stacks : null, own = st && st[m.team], his = st && st[1 - m.team]; let b = null, bv = -1e9;
  const tryAt = (x, y, more) => {
    let v = more + (own && his ? (hyp(x - his.x, y - his.y) - hyp(x - own.x, y - own.y)) / 1500 : 0), far = 400; for (const g of them) far = Math.min(far, hyp(x - g.x, y - g.y)); v += far / 200;
    for (const o of us) { const dx = x - o.x, dy = y - o.y, d = hyp(dx, dy) || 1, g = hyp(f.x - o.x, f.y - o.y) || 1; v -= (d / 380 + Math.max(0, (dx * (f.x - o.x) + dy * (f.y - o.y)) / d / g) * 1.4) / us.length; }
    if (v > bv) { bv = v; b = { x, y }; }
  };
  for (const s of map.spawns) tryAt(s.x, s.y, 0); L.supply.forEach((s) => tryAt(s.x, s.y, s.up && this.hpf < 0.7 ? 0.4 : 0));
  return b || { x: m.x, y: m.y };
};
/*
 * 隊友倒下了、現在人比他們少，而這個模式過幾秒就會復活（V0.38）：先退回自己家那邊，等人到齊再打，不要剩幾個人就跟他們耗。
 * 復活的人從家裡出來，所以往家裡退是兩邊一起靠近。已經在家附近就不用再退；要往敵人那邊跑才回得了家也不退
 */
P.home = function () { const L = this.look, H = L.map.heist, m = L.me; return L.mode.teams && H && m.team >= 0 ? H.stacks[m.team] : null; };
P.waitMates = function (f, now, S) {
  const T = this.tm, L = this.look, h = this.home(); if (!h || L.mode.coop || !this.heeds('regroup') || f.t.npc || S.theirs < S.ours + 0.45) return false; const back = L.mode.respawn || CFG.RESPAWN_TIME; if (back > 20) return false; let n = 0;      // 要等很久、或不會復活的規則就不等
  for (const id in T.fell) { const r = L.roster[id], t = L.tracks.get(+id); if (r && r.team === L.me.team && +id !== L.me.id && now - T.fell[id] < back + 2.5 && !(t && t.alive && now - t.t < 1 && t.t > T.fell[id] + 1)) n++; }
  return n > 0 && hyp(h.x - L.me.x, h.y - L.me.y) > 130 && !this.badWay(h.x, h.y, f);
};
// 照大家講好的地方退，會不會是往敵人那邊跑
P.badWay = function (x, y, f) { const m = this.look.me; return !!f && f.on && f.d < 260 && Math.cos(Math.atan2(y - m.y, x - m.x) - f.ang) > 0.35; };
P.stillThere = function (F, now) { const f = this.foes.get(F.who); if (f) return f.t.alive && now - f.t.t < 4; const q = this.tm.intel[F.who]; return now - F.t < 3 || (!!q && now - q.t < 3); };

// 這個聲音多半是隊友自己的：剛剛還看到（或他說過）在那附近。聽不出上下，所以上面、下面都算
P.mateNoise = function (h, now) {
  const T = this.tm, L = this.look; if (!T.on) return false; const my = 2 * L.me.y - h.y, near = (x, y, age) => { const R = 110 + 95 * age; return hyp(x - h.x, y - h.y) < R || hyp(x - h.x, y - my) < R; };
  for (const t of L.tracks.values()) if (t.alive && t.c && !t.npc && now - t.t < 5 && !this.hostile(t) && near(t.x, t.y, now - t.t)) return true;
  for (const id in T.heard) { const q = T.heard[id]; if (now - q.t < 5 && near(q.x, q.y, now - q.t)) return true; }
  return false;
};

P.sightings = function (now, mates) {
  const T = this.tm, L = this.look, m = L.me; let any = false;
  for (const f of this.near) {
    if (!f.seen) continue; any = true; const q = T.intel[f.id]; if (q && now - q.t < (q.own ? 5 : 3)) { delete T.eye[f.id]; continue; }
    { const n = this.before(f.x, f.y, now), e = T.eye[f.id]; if (n) { if (e === undefined || now - e > 3) { T.eye[f.id] = now; continue; } if (now - e < 0.35 * n) continue; } delete T.eye[f.id]; }
    if (f.t.npc && !(f.t.max > 400 || (this.near.length > 3 && f === this.near[0]))) continue;                                   // 小怪一隻一隻的不說，成群才說
    let blind = mates.length < this.teamSize(now); for (const o of mates) if (hyp(o.x - f.x, o.y - f.y) > 220) { blind = true; break; }
    for (const id in T.intel) { const o = T.intel[id]; if (!o.own && o.sure && now - o.t < 2.5 && hyp(o.x - f.x, o.y - f.y) < 170) blind = false; }
    T.intel[f.id] = { who: f.id, x: f.x, y: f.y, t: now, own: true, sure: true }; if (blind) this.say('spot', { who: f.id, x: f.x, y: f.y }, now, f.t.npc ? 10 : 4);
  }
  if (any) return;
  // 只聽到聲音：猜的。隊友在那附近的話就是他們自己的聲音；喪屍、Boss 模式裡會開槍、放技能的多半是自己人，不猜
  if (L.mode.coop) return;
  for (const h of L.heard) {
    const w = 0.35 * this.before(h.x, h.y, now); if (now - h.t > 0.8 + w || now - h.t < w || h.kind === 'step' || hyp(h.x - m.x, h.y - m.y) < 60 || this.mateNoise(h, now)) continue;
    let told = false; for (const id in T.intel) { const o = T.intel[id]; if (now - o.t < 3 && hyp(o.x - h.x, o.y - h.y) < 170) told = true; } if (told) continue;
    let g = null; for (const f of this.foes.values()) if (f.t.alive && !f.seen && now - f.t.t < 2.5 && hyp(f.t.x - h.x, f.t.y - h.y) < 130) g = f;
    if (g && h.kind === 'skill') { this.say('spent', { who: g.id, sure: 0, uid: -1, x: h.x, y: h.y }, now, 6); break; }
    if (this.say('spot', { who: 0, sure: 0, x: h.x, y: h.y }, now, 7)) break;
  }
};

// ------------------------------------------------------------------ 集火與分工
// 對整隊來說先打誰最划算：血少、動不了、落單、大家都搆得到
P.teamWorth = function (g, mates) {
  const T = this.tm; let s = (1 - g.hp / Math.max(70, g.t.max)) * 0.9 - g.hpe / 420 + (g.still > 0.3 ? 0.35 : 0) + this.goalBoost(g) - g.d / 260 + (g.los ? 0.15 : 0), n = 0, d = 0;
  for (const o of mates) { const e = hyp(o.x - g.x, o.y - g.y); if (e < REACH) { d += e; n++; } } if (n) s -= d / n / 420;
  for (const q of this.foes.values()) if (q !== g && q.on && hyp(q.x - g.x, q.y - g.y) < 130) s -= 0.12;
  return s;
};
P.callFocus = function (now, mates) {
  const T = this.tm, F = T.focus, me = this.look.me; if (now - (T.focusSaid || -9) < 1.6 || (T.order && T.order.k === 'strike' && !T.order.lead && this.under(now) === 2)) return;      // V0.42：隊長已經說打誰了（指揮喊的比較軟：眼前的人照樣可以自己喊集火）
  const close = mates.filter((o) => { const f = this.T; return hyp(o.x - f.x, o.y - f.y) < REACH; }); if (!close.length) { T.callAt = 0; return; }
  let b = null, bs = -9; for (const g of this.near) { if (!g.seen || g.d > 300 || !this.hittable(g) || (g.t.npc && (g.t.max < 100 || this.near.length < 2))) continue; const s = this.teamWorth(g, close) + (F && F.who === g.id ? 0.35 : 0) + (g === this.T ? 0.12 : 0) + (T.order && T.order.lead && T.order.k === 'strike' && T.order.who === g.id && now < T.order.until ? 0.4 : 0); if (s > bs) { bs = s; b = g; } }
  if (!b) return;
  if (F && F.who === b.id && (F.by !== me.id || F.until - now > 1.5)) return;                  // 已經在集火他了
  if (F && F.by !== me.id && now - F.t < 2.5) return;                                           // 隊友剛喊過：先照他的
  // 有控制開場的人先喊；其他人等一下下，別人先喊了就照他的
  const J = this.roleOn() && T.rk.lead ? T.job : null, chief = J && J.lead && (J.lead === me.id || close.some((o) => o.id === J.lead)) ? J.lead : 0;      // V0.49：主攻手決定集火誰
  if (!T.callAt) { const mine = this.ccOf({ me: true }, now) > 0; let k = 0; for (const o of close) { const his = this.ccOf(o, now) > 0; if (chief ? o.id === chief : his !== mine ? his : o.id < me.id) k++; } T.callAt = now + (chief === me.id ? 0 : k * 0.35); } if (now < T.callAt) return; T.callAt = 0;
  const j = this.share(b, close, now); if (!this.say('focus', { who: b.id, x: b.x, y: b.y, cc: j.cc, tank: j.tank, save: j.save }, now, 1.5)) return;
  T.focusSaid = now; T.focus = { who: b.id, by: me.id, x: b.x, y: b.y, t: now, until: now + 5, cc: j.cc, tank: j.tank, save: j.save }; this.myRole();
};
P.myRole = function () { const T = this.tm, F = T.focus, me = this.look.me.id; T.role = !F ? '' : F.cc === me ? 'cc' : F.tank === me ? 'tank' : F.save === me ? 'save' : ''; };
// 誰有控制：自己看冷卻，隊友看他的角色和看過他放的招（他說過好了的也算）
P.ccOf = function (o, now) {
  if (o.me) { let b = 0; for (const k of this.ready) if (cc(k)) b = Math.max(b, about(k).cc); return b; }
  { const q = this.tm.ccs[o.id]; if (q && now - q.t < 15) return q.at <= now + 0.4 ? 0.6 : 0; }      // 他自己說過好了沒有（V0.38）
  let b = 0; for (const k of (o.c && o.c.allSkills) || []) { if (!k || k.evolved || !cc(k)) continue; if (o.k && !Mind.usable(o.c, k, o.k.bits, o.k.lx, o.k.skin)) continue; const at = o.k ? o.k.casts[k.cdUid] : undefined; if (at !== undefined && at + k.cooldown > now + 0.5) continue; b = Math.max(b, about(k).cc); }
  return b;
};
P.share = function (g, mates, now) {
  const me = this.look.me, T = this.tm, list = [{ me: true, id: me.id, c: me.c, x: me.x, y: me.y, hpf: this.hpf, k: null }]; for (const o of mates) if (this.talks(o.id) && now - T.heard[o.id].t < 40) list.push(o);      // 只分給會回話的人（真人不一定在聽）
  const out = { cc: 0, tank: 0, save: 0 }, left = list.slice(), take = (score) => { let b = -1, bs = 0; left.forEach((o, i) => { const s = score(o); if (s > bs) { bs = s; b = i; } }); return b < 0 ? 0 : left.splice(b, 1)[0].id; };
  out.cc = take((o) => { const v = this.ccOf(o, now); return v ? v + 1 - hyp(o.x - g.x, o.y - g.y) / 400 : 0; });
  out.tank = take((o) => { const c = o.c; return c ? (o.me ? me.max || c.stats.hp : o.k ? o.k.max : c.stats.hp) / 100 * o.hpf + (c.resist ? 0.4 : 0) + 0.05 : 0.1; });
  out.save = take((o) => (o.c && (o.c.ties || o.c.sets) ? 0.2 : 0.1) + o.hpf);
  return out;
};

// ------------------------------------------------------------------ 聽
P.hear = function (now) {
  const T = this.tm, L = this.look, C = this.ch, alive = L.me.alive && !!L.me.c;
  for (const m of L.mail) {
    const K = KINDS[m.k]; if (!K) continue; const at = now - (L.tick - m.t) / CFG.TICK_RATE;
    T.heard[m.from] = { x: m.mx || 0, y: m.my || 0, hpf: (m.hp || 0) / 100, t: at, n: m.n || 0, pts: m.pts || 0, man: !!m.man }; T.at = -1;
    const v = K.man || K.cmd ? this.hearMan(K, m, now, at, alive) : K.re ? this.leadHear(K, m, now) : K.id === 'where' ? this.leadAsked(m, now, alive) : K.lead ? this.leadLine(K, m, now, at, alive) : HEAR[K.id] ? HEAR[K.id](this, m, now, at, alive) : this.callHear(K.id, m, now, at, alive); if (K.id === 'rear') this.leadRear(m, now); this.note('in', m, now, v);      // re：隊友回覆指揮的指令；lead：指揮問誰能斷後、指定斷後、檢討；rear：有人自願斷後（都在 mind-lead.js）
    if (v && v.news && C.news.length < 4) C.news.push(['told', m.from, m.k, m.sure, m.why || 0, m.num]);
    if (v && alive) { if (v.yes) this.stats.agree = (this.stats.agree || 0) + 1; else if (v.no) this.stats.decline = (this.stats.decline || 0) + 1; }
  }
};
// 說「我斷後」之前：隊友走掉以後，自己一個人擋不擋得住（擋不住就不要說）
const holds = (M) => M.ch.r1 / Math.pow(M.ch.s.theirs, 1.7) > 0.85;
const etaTo = (M, x, y) => Math.max(0, hyp(x - M.look.me.x, y - M.look.me.y) - 80) / Math.max(60, M.spd * 1.25);
// 答應之前想一下：我過去有沒有用、會不會白白送死、手上的事放不放得下。回傳原因代號，'' = 可以
function reject(M, m, now, foe) {
  const T = M.tm, w = M.load(), f = M.T, near = f && f.on && f.seen && f.d < 130 ? f : null, eta = etaTo(M, m.x || m.mx, m.y || m.my);
  if (w.n && w.pts >= 2) return 'gift';
  if (M.hpf < 0.3) return 'hp';
  const p = T.play; if (p && p.role && !p.ok && (p.st === 'go' || p.st === 'count') && p.who !== foe && eta > 0.6) return 'busy';      // 正照戰術走到一半
  if (eta > (M.heist() ? LATE : 6)) return 'far';
  if (m.k === CODE.help && M.heist() && M.stake('aid', (m.pts || 0) + (m.bag || 0), hyp(m.x - M.look.me.x, m.y - M.look.me.y)) < M.goalNow(now)) return 'goal';
  if (f && f.on && f.seen && !f.t.npc && f.id !== foe && f.d < BUSY && hyp(f.x - m.x, f.y - m.y) > 140) return f.hpe < 35 ? 'better' : 'busy';      // 正在跟別人打：轉身就走等於白挨打
  if (near && near.id !== foe) { if (near.hpe < 35) return 'better'; if (M.near.length > 1 && M.near[1].d < 130 || near.chase && M.ch.r1 < 0.9) return 'busy'; }
  const n = Math.max(1, m.n || 1), with1 = 1 + T.list.filter((o) => o.id !== m.from && hyp(o.x - m.mx, o.y - m.my) < 200).length;
  if (n >= 3 && with1 + 1 < n - 1 && (m.hp || 100) < 30) return 'lose';
  return '';
}
const HEAR = {
  spot(M, m, now, at) {
    M.tm.intel[m.who || 'g' + m.from] = { who: m.who || 0, x: m.x, y: m.y, t: at, own: false, sure: !!m.sure, from: m.from, bag: m.bag || 0 };
    return { news: false };
  },
  help(M, m, now, at, alive) {
    const T = M.tm; if (m.who) T.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: at, own: false, sure: !!m.sure, from: m.from, bag: m.bag || 0 }; if (!alive) return null;
    T.calls[m.from] = { x: m.x, y: m.y, who: m.who || 0, n: m.n || 1, t: now, took: 0 };
    const no = reject(M, m, now, m.who); if (no) { T.later.push({ at: now + 0.1, m, no }); return { no, news: true }; }
    // 有隊友比我近、又有空：先讓他回答，免得大家都去
    const eta = etaTo(M, m.x, m.y); let wait = 0; for (const o of M.knownMates(now)) if (o.id !== m.from && o.hpf > 0.35 && hyp(o.x - m.x, o.y - m.y) + 30 < hyp(M.look.me.x - m.x, M.look.me.y - m.y)) wait = T.noRole ? 0.4 : 0.75;      // V0.49：主攻手會先喊集火，兩句話隔 PAUSE 秒，所以多等一下
   
    T.later.push({ at: now + wait, m, eta }); return { yes: true, news: true };
  },
  focus(M, m, now, at, alive) {
    const T = M.tm, F = T.focus, me = M.look.me; T.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: at, own: false, sure: !!m.sure, from: m.from, bag: m.bag || 0 }; if (!alive) return null; T.callAt = 0;
    const no = reject(M, m, now, m.who);
    if (no) { T.later.push({ at: now, m, no }); return { no, news: true }; }
    // 兩個人差不多同時喊：都照編號小的那個人的，不用再吵一次
    if (F && F.who !== m.who && F.by === me.id && now - F.t < 0.6 && me.id < m.from) return { no: 'better', news: false };
    const same = F && F.who === m.who, was = T.role; T.focus = { who: m.who, by: m.from, x: m.x, y: m.y, t: now, until: now + 5, cc: m.cc || 0, tank: m.tank || 0, save: m.save || 0 }; M.myRole();
    if (same && T.role === was) return { yes: true, news: false }; T.later.push({ at: now, m, eta: etaTo(M, m.x, m.y) }); return { yes: true, news: true };
  },
  ult(M, m, now) { M.tm.hold = { by: m.from, who: m.who || 0, until: now + 1.4 }; return { news: false }; },
  ready: () => null,
  spent(M, m, now, at) {
    if (!(m.uid >= 0) || !m.who) return null; const r = M.look.roster[m.who], k = r && r.c ? CH.skillByUid(r.c, m.uid) : null; if (!k) return null;
    const T = M.tm, q = T.told[m.who] || (T.told[m.who] = {}); q[k.cdUid] = Math.max(q[k.cdUid] || -1e9, at - (m.cd || 0)); T.sent[m.who + ':' + k.cdUid] = Math.max(T.sent[m.who + ':' + k.cdUid] || -1e9, q[k.cdUid]); return { news: false };
  },
  back(M, m, now, at, alive) {
    M.tm.said['back' + (m.who || 0)] = now; if (!alive) return null; const T = M.tm, C = M.ch, f = M.T, on = f && f.on && f.seen && f.d < 260;      // 有人喊了：我不用再喊一次
    const no = !on ? '' : C.kill ? 'better' : C.r > 1.4 && M.hpf > 0.5 ? 'fine' : ''; if (no) { T.later.push({ at: now, m, no }); return { no, news: true }; }      // 眼前這個馬上就能收掉、或打得贏
    T.leaveTo = now + 2.2; T.leaveMine = false; T.leaveX = m.x; T.leaveY = m.y;
    // 血最多的人留在後面擋一下；他們人多的話就一起走，不要留一個人下來
    if (on && M.hpf > 0.5 && (m.n || 1) < 3 && holds(M) && !M.knownMates(now).some((o) => o.id !== m.from && o.hpf > M.hpf)) { T.leaveTo = now + 0.8; M.say('rear', { who: m.from, x: M.look.me.x, y: M.look.me.y }, now, 5); T.cover = { who: m.from, until: now + Math.min(3, M.reasonRear(now)) }; T.peel = f.id; } else T.later.push({ at: now + 0.1, m, eta: 0 });
    return { yes: true, news: true };
  },
  rear(M, m, now) { const T = M.tm; if (m.who === M.look.me.id || now < T.leaveTo) T.safeTo = now + 3.5; return { yes: true, news: m.who === M.look.me.id }; },
  go(M, m, now, at, alive) {
    M.tm.said['go' + m.who] = now; if (!alive || m.who !== M.look.me.id) return null; const T = M.tm;
    if (M.hpf > 0.5) { T.later.push({ at: now, m, no: 'fine' }); return { no: 'fine', news: true }; }
    T.safeTo = now + 4; T.later.push({ at: now, m, eta: 0 }); return { yes: true, news: true };
  },
  front: () => ({ yes: true, news: false }), sneak(M, m, now, at, alive) { return M.hearSneak(m, now, alive); },      // V0.49
  flagged(M, m, now, at, alive) { return M.flagHear('flagged', m, now, alive); }, gotflag(M, m, now, at, alive) { return M.flagHear('gotflag', m, now, alive); }, flagdown(M, m, now, at, alive) { return M.flagHear('flagdown', m, now, alive); }, shield(M, m, now, at, alive) { return M.flagHear('shield', m, now, alive); },      // V0.69
  play(M, m, now, at, alive) { return M.hearPlay(m, now, alive); }, can(M, m, now) { return M.hearCan(m, now); }, count(M, m, now, at) { return M.hearCount(m, now, at); }, halt(M, m, now) { return M.hearHalt(m, now); }, yours: () => null,
  ok(M, m, now) { const T = M.tm; if (T.doubt[m.from]) T.doubt[m.from] = -1; if (m.who === M.look.me.id && (m.re === CODE.help || m.re === CODE.focus)) { T.coming[m.from] = now + Math.min(8, (m.eta || 0) + 1.5); return { news: m.re === CODE.help }; } const c = T.calls[m.who]; if (c && m.re === CODE.help) c.took = (c.took || 0) + 1; return null; },
  no(M, m, now) { const T = M.tm; M.hearCant(m); if (m.who === M.look.me.id) { if (m.re !== CODE.play) delete T.coming[m.from]; return { news: m.re === CODE.help }; } return null; }
};
P.helpHim = function (m, now, at, alive) { return HEAR.help(this, m, now, at, alive); };      // V0.42：真人說「幫我」走同一套
// 想好了要怎麼回答
P.answer = function (now) {
  const T = this.tm; for (let i = 0; i < T.later.length; i++) {
    const q = T.later[i], m = q.m; if (now < q.at) continue; T.later.splice(i--, 1);
    if (m.k === CODE.help && !T.calls[m.from]) continue;                                      // 還沒回答他就倒下了
    if (q.no) { this.reply('no', m, now, { why: WHY[q.no] }); continue; }
    if (m.k === CODE.help) {
      const c = T.calls[m.from]; if (c.took && c.n <= 1) { this.reply('no', m, now, { why: WHY.taken }); continue; }      // 有人去了：不重複做同一件事
      T.duty = { id: 'aid', who: m.from, foe: m.who || 0, x: m.x, y: m.y, until: now + Math.min(8, q.eta + 3), pts: (m.pts || 0) + (m.bag || 0) };
      if ((m.hp || 100) < 40 && q.eta < 1.5 && this.hpf > 0.5 && (!this.T || this.T.id !== m.who || holds(this))) { this.say('rear', { who: m.from, x: this.look.me.x, y: this.look.me.y }, now, 5); T.cover = { who: m.from, until: now + Math.min(3.5, this.reasonRear(now)) }; T.peel = m.who || 0; }
    }
    if (m.k === CODE.full) T.duty = { id: 'aid', who: m.from, foe: 0, x: m.x, y: m.y, until: now + 7, pts: m.pts || 3, walk: true };      // 護送（V0.38）
    this.reply('ok', m, now, { eta: q.eta });
  }
};

// ------------------------------------------------------------------ 照做
// 選目標的加分：講好集火的人、追著隊友打的人
P.teamPick = function (f, now) {
  const T = this.tm; if (!T.on) return 0; let s = T.deal ? this.playPick(f, now) + this.callPick(f, now) * this.handy(f) + this.bandPick(f) : 0; const F = T.focus; s += this.askPick(f, now) + this.rolePick(f, now);
  if (F && F.who === f.id && now < F.until) { const q = this.handy(f); s += (FOCUS + WEAK * (1 - Math.min(1, f.hp / f.t.max))) * q; }
  if (T.cover && now < T.cover.until) { if (T.peel === f.id) s += 0.5; } else if (T.peel) T.peel = 0;
  if (T.role === 'save') for (const o of this.knownMates(now)) if (o.seen && o.hpf < 0.4 && hyp(o.x - f.x, o.y - f.y) < 120) { s += 0.6; break; }      // 留著救人的：先打追著血少的隊友的那個
  return s;
};
// 順不順手（0 ~ 1）：打得到、或跟離我最近的敵人差不多遠是 1，要多走 EXTRA px 就是 0（硬拉過去會轉身挨打）
P.handy = function (f) { let d = 1e9; for (const g of this.near) if (g.seen && g.d < d) d = g.d; return clamp(1 - Math.max(0, f.d - Math.max(d, this.arm.gun ? this.arm.R * 0.8 : this.arm.R)) / EXTRA, 0, 1); };
// 控制技能接著放，不要疊在一起
P.teamCast = function (k, f, now) {
  const T = this.tm; if (!T.on) return 0; let v = T.deal ? this.playCast(k, f, now) : 0; v += this.askCast(k, f, now) + this.roleCast(k, f, now); if (T.deal && about(k).dmg >= f.hpe * 0.8 && this.spared(f, now)) v -= 0.8; if (!cc(k)) return v; v += this.pinWorth(k, f, now); const F = T.focus, me = this.look.me.id, s = about(k);
  if (F && F.who === f.id && now < F.until) { if (F.cc === me) v += f.still < 0.15 ? 0.25 : 0; else if (F.cc && now - F.t < 1.2 && f.still < 0.1) v -= WAIT; }
  if (T.hold && T.hold.who === f.id && now < T.hold.until) v -= HOLD;
  if (this.ch.s.near && f.still > (s.delay || 0) + 0.45) v -= CHAIN;
  return v;
};
/*
 * 看得到對手、又答應了要去幫人：說到做到，排在模式的目標前面（答應之前已經比過了）。
 * 回傳 0 = 沒有這回事、1 = 正在趕過去（往哪裡走已經決定了）、2 = 眼前這個就是要幫忙打的人，照開打的計畫
 */
P.keepWord = function (f, pl, now) {
  const T = this.tm, D = T.duty; if (!T.on || !D || now > D.until || (this.look.mode.ctf && this.flagBusy(now)) || DOOM[pl.id] || pl.id === 'retreat') return 0; this.dutyAt(D, now);
  if (D.foe === f.id || hyp(f.x - D.x, f.y - D.y) < 140) { if (f.d < 110 || (f.los && f.clear && f.d < NEAR)) return 2; pl.id = 'aid'; pl.band = null; pl.free = 0.9; pl.sprint = 1; pl.cover = 0; this.goTo(f.x, f.y, now); return 1; }
  if (f.d < BUSY && (!f.t.npc || f.chase || pl.id === 'press')) return 0;
  pl.id = 'aid'; pl.band = null; pl.free = 1; pl.sprint = 1; pl.cover = 0; this.goTo(D.x, D.y, now); return 1;
};
// 看得到對手的時候：會合、分工
P.teamPlan = function (f, pl, now) {
  const T = this.tm, m = this.look.me, C = this.ch; if (!T.on || DOOM[pl.id]) return false; const mates = this.knownMates(now), F = T.focus;
  if (C.core === 'gather') {
    let b = null, bd = 1e9; for (const o of mates) { const e = hyp(o.x - f.x, o.y - f.y), d = hyp(o.x - m.x, o.y - m.y); if (e / 95 < 6 && d < bd && (d < 70 || !this.badWay(o.x, o.y, f))) { bd = d; b = o; } }      // 隊友在敵人另一邊：不要穿過敵人去找他
    if (b && !(bd > 70 && !f.arm.gun && f.d < f.arm.R + 30 && f.sp >= this.spd * 1.2)) {      // 他貼著我、又跑不贏他：轉身只會挨打
      const R = f.arm.gun ? 130 : f.arm.R + 50; pl.id = 'gather'; pl.band = [R, R + 90]; pl.wB = 0.35; pl.wG = 0.7; pl.wR = 1.1; pl.sprint = 0.8; pl.cover = 0; if (bd > 70) { pl.free = 0.55; this.goTo(b.x, b.y, now); } return true; }
  }
  if (C.core === 'retreat' && C.home && !pl.free) { const h = this.home(); pl.id = 'retreat'; pl.sprint = 1; pl.free = 0.7; pl.cover = 0; this.goTo(h.x, h.y, now); return true; }
  if (C.core === 'retreat' && now < T.leaveTo) { if (pl.free || this.badWay(T.leaveX, T.leaveY, f)) return false; pl.id = 'retreat'; pl.sprint = 1; pl.free = 0.5; this.goTo(T.leaveX, T.leaveY, now); return true; }      // 要去拿補給、或那邊有敵人：照自己的退法
  if (T.cover && now < T.cover.until && T.peel === f.id && C.r > 0.8) { pl.id = 'cover'; pl.wG *= 1.15; pl.sprint = 1; if (pl.band && !this.arm.gun) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; return false; }
  if (F && F.who === f.id && now < F.until) {
    if (T.role === 'tank' && pl.id === 'press') { pl.wG *= 1.15; pl.wR *= 0.92; pl.sprint = 1; }
  }
  return false;
};
P.dutyAt = function (D, now) { const h = this.tm.heard[D.who], t = this.look.tracks.get(D.who); if (t && now - t.t < 1.5) { D.x = t.x; D.y = t.y; } else if (h && now - h.t < 4) { D.x = h.x; D.y = h.y; } };
// 沒有對手的時候：去幫隊友、去隊友看到敵人的地方，和模式的目標（o）比哪一個值得
const GOAL = { deliver: 1.2, carry: 0.95, loot: 0.4, frun: 1.3, fmate: 1.3, fwait: 1.2, ftouch: 1.2, fhunt: 1.1, fescort: 0.8, ftake: 0.7, fguard: 0.7, fheal: 0.7 };
/*
 * 走過去值多少，和模式的目標用同一把尺比。
 *   偷禮物：照「每秒多幾分」算（一個小禮物、走兩秒 ≈ 0.55；還沒看到禮物 = 0.2）。量過：倒下一個人只差大約 1 分，所以身上沒有禮物的隊友求救，
 *   過去不如去撿下一個；他或他的對手背著禮物、而且趕得上才值得（越晚到越幫不上忙）。攔截值對方身上的禮物
 *   其他模式：打架就是目標，近的先去
 */
P.stake = function (kind, pts, d) {
  const s = d / Math.max(60, this.spd * 1.25);
  if (this.heist()) return kind === 'aid' ? (LIFE + PACK * pts) * Math.max(0, 1 - s / LATE) / (s + 4) : kind === 'cut' ? 0.9 * pts / (s + 4) : 2.5 * pts / (s + 2.5);
  return (kind === 'aid' ? 0.9 : 0.62) - s * 0.05;
};
// 手上正在做的（模式的目標）值多少
P.goalNow = function (now) {
  const T = this.tm, id = this.plan.id; if (now - T.baseAt < 0.6) return T.base; if (id === 'carry' || id === 'deliver') return GOAL[id];
  return this.giftNow();
};
// 正要去撿的那一個；還沒看到（照箭頭走、在樹下等）就只值一點點
P.giftNow = function () { const m = this.look.me, G = this.wantGift ? this.look.gifts.get(this.wantGift) : null; return G ? Math.min(0.94, this.stake('gift', G.big ? 3 : 1, hyp(G.x - m.x, G.y - m.y))) : 0.2; };
// 背著禮物的人會往他家的煙囪跑：在半路上攔他。追不到就回傳 null
P.ahead = function (x, y, age) {
  const H = this.heist(), m = this.look.me; if (!H) return { x, y }; const h = H.stacks[1 - m.team] || H.stacks[0], L = Math.max(1, hyp(h.x - x, h.y - y)), ux = (h.x - x) / L, uy = (h.y - y) / L, v = 78, mine = Math.max(60, this.spd * 1.25);
  for (let s = 0; s * v < L - 30; s += 0.5) { const q = { x: x + ux * v * s, y: y + uy * v * s }; if (hyp(q.x - m.x, q.y - m.y) / mine <= Math.max(0, s - age)) return q; }
  return null;
};
// 不重複做同一件事：隊友（看得到的、說過自己在哪裡的）比我近的那個禮物讓給他去撿；背滿了的、旁邊有敵人正在打的不算（他不會去撿）
const full = (M, o) => { const b = M.look.bags.get(o.id); return b ? b.n >= 3 : (M.tm.heard[o.id] || {}).pts >= 3; };
P.teamGift = function (g, d) { const T = this.tm; if (!T.deal) return 0; let s = 0; for (const o of this.knownMates(this.look.now)) if (!o.seen && !(T.heard[o.id] && T.heard[o.id].n) && !full(this, o) && hyp(o.x - g.x, o.y - g.y) < d * 0.8) s += 150; return s; };      // 看得到的隊友 bestGift 已經算過了
/*
 * 身邊的箭頭指著最近的禮物。事先講好：樹下留一個人守著（編號最小的），其他人看到箭頭就去撿街上的；同一個方向只去一個——比較靠近那邊的人。
 * 沒有講好的話：在樹下就一直等著，離開樹下的時候才照箭頭走
 */
P.teamArrow = function (a, dt, tree) {
  const T = this.tm, m = this.look.me; if (!T.deal) return dt > 150;
  const ux = Math.cos(a), uy = Math.sin(a), all = this.knownMates(this.look.now); let keep = dt < 150 ? m.id : 0; for (const o of all) if (hyp(o.x - tree.x, o.y - tree.y) < 140 && !full(this, o) && (!keep || o.id < keep)) keep = o.id;
  if (keep === m.id) return false;                       // 我守著
  for (const o of all) { if (o.id === keep || full(this, o) || o.hpf < 0.3) continue; const dx = o.x - m.x, dy = o.y - m.y, p = dx * ux + dy * uy, q = Math.abs(dx * uy - dy * ux); if (p > 12 && q < p * 0.6 + FAN) return false; }
  return true;
};
/*
 * 附近沒有敵人的時候一起走（事先講好的），才不會落單被各個擊破：跟著編號最小的那一位——單機裡就是真人。
 * 帶頭的人走慢一點，有人落後就停下來等一下；傷得重的人先去找補給。偷禮物的時候大家各撿各的，不用這一套。
 */
P.together = function (now, pl) {
  const T = this.tm, m = this.look.me; if (!T.on || !T.deal || this.heist()) return false; if (this.hpf < 0.45) return this.roleCamp(now, pl); let lead = null, heavy = null, far = 0;
  if (this.gateStand(now, pl)) return true;      // 說好我守門（V0.38，mind-call.js）
  if (!(T.gate && now < T.gate.until) && (this.roleGear(now, pl) || this.roleCamp(now, pl))) return true;       // V0.49：有人傷得重、還沒回來，一起到補給旁邊整隊（mind-role.js）
  for (const o of this.knownMates(now)) { const d = hyp(o.x - m.x, o.y - m.y); if (o.id < (lead ? lead.id : m.id)) lead = o; if (Mind.hefty(o.c)) heavy = heavy && heavy.id < o.id ? heavy : o; if (d > far && d < 420) far = d; }
  if (Mind.hefty(m.c)) lead = null; else if (heavy) lead = heavy;      // V0.45：拿大劍的人走最前面，大家跟著他
  const W = this.roleTrail(now); if (W) lead = W.lead;                    // V0.49：坦克帶頭，其他人照定位跟在後面（mind-role.js）
  if (!lead) { if (far < 170) { T.waitTo = -1; return false; } if (T.waitTo < 0) T.waitTo = now + 2.5; if (now > T.waitTo) { if (now > T.waitTo + 4) T.waitTo = -1; return false; } pl.id = 'escort'; pl.sprint = 0; pl.free = 0; this.path = null; this.way('escort', 0.6, 0.2, 'pack'); return true; }      // 我帶頭
  const d = hyp(lead.x - m.x, lead.y - m.y); if (T.job && T.gate && lead.id === T.gate.by && now < T.gate.until && d < 200) { const Q = T.stand && now - T.stand.t < 1 ? T.stand : (T.stand = { x: m.x, y: m.y, t: 0 }); Q.t = now; this.goTo(Q.x, Q.y, now); pl.id = 'escort'; pl.sprint = 0; this.way('escort', 0.6, 0.2, 'pack'); return true; }      // V0.49：他守門，我們就待在原地，不要跟著他跑（他是照我們的位置站的）
  const s = this.loot(this.hpf < 0.75 ? 420 : 200, 15); if (s && (d < 170 || this.hpf < 0.75) && hyp(s.x - lead.x, s.y - lead.y) < 330) { this.goTo(s.x, s.y, now); pl.id = 'loot'; pl.sprint = 1; return true; }      // 他附近的補給順路拿
  pl.id = 'escort'; this.way('escort', 0.6, 0.2, 'pack'); if (d < 90 && lead.seen && (!W || hyp(lead.x + W.dx - m.x, lead.y + W.dy - m.y) < 40)) { pl.sprint = 0; pl.free = 0; this.path = null; return true; }
  // 不要全部擠在同一點：照編號站在他後面不同的方向
  const a = Math.atan2(m.y - lead.y, m.x - lead.x) + ((m.id * 0.61) % 1 - 0.5) * 1.6, x = clamp(lead.x + (W ? W.dx : Math.cos(a) * 55), 20, this.look.map.PW - 20), y = clamp(lead.y + (W ? W.dy : Math.sin(a) * 55), 20, this.look.map.PH - 20); this.goTo(x, y, now); pl.sprint = d > 150 ? 1 : 0.3; return true;
};
P.teamGo = function (now, o) {
  const T = this.tm, m = this.look.me, pl = this.plan; if (!T.on || !T.deal) return false;
  const base = !o ? 0 : o.id === 'gift' ? this.giftNow() : GOAL[o.id] || 0.4; if (o) this.way(o.id, base, 0.2, 'goal'); T.base = base; T.baseAt = now;
  if (!o && !this.heist() && this.hpf < HEAL && !(T.duty && now < T.duty.until && this.hpf > 0.35)) { const s = this.loot(this.hpf < 0.35 ? 700 : 420, 15); if (s) { this.goTo(s.x, s.y, now); pl.id = 'loot'; pl.sprint = 1; return true; } }
  if (now < T.leaveTo && !o && !this.badWay(T.leaveX, T.leaveY, this.T)) { pl.id = 'retreat'; pl.sprint = 1; this.goTo(T.leaveX, T.leaveY, now); this.way('retreat', 0.6, 0.2, T.leaveMine ? 'called' : 'told'); return true; }
  let b = null, bv = Math.max(base, 0.1), D = T.duty;
  if (D && now < D.until) { this.dutyAt(D, now); const d = hyp(D.x - m.x, D.y - m.y); if (d < 50) D.until = Math.min(D.until, now + 1); else { const v = Math.max(this.stake('aid', D.pts || 0, d), bv + 0.01); this.way('aid', v, 0.3, 'mate'); if (v > bv) { bv = v; b = D; } } }
  const F = T.focus; if (F && now < F.until) { const q = T.intel[F.who], x = q ? q.x : F.x, y = q ? q.y : F.y, d = hyp(x - m.x, y - m.y), v = this.stake(q && q.bag ? 'cut' : 'see', q ? q.bag || 0 : 0, d); if (d > 40) { this.way('join', v, 0.3, 'told'); if (v > bv) { bv = v; b = { id: 'join', x, y }; } } }
  for (const id in T.intel) {
    const q = T.intel[id], age = now - q.t; if (age > 5) { delete T.intel[id]; continue; } if (q.own) continue; const at = q.bag ? this.ahead(q.x, q.y, age) : q; if (!at) continue; const d = hyp(at.x - m.x, at.y - m.y); if (d < 60) continue;
    const v = this.stake(q.bag ? 'cut' : 'see', q.bag || 0, d) - age * 0.04 - (q.sure ? 0 : 0.2); if (v > bv && this.hpf > 0.35) { bv = v; b = { id: 'join', x: at.x, y: at.y }; } if (!F && v > 0.1) this.way('join', v, 0.35, q.sure ? 'told' : 'maybe');
  }
  if (!b) return false;
  pl.id = b.id; pl.sprint = 1; this.goTo(b.x, b.y, now); return true;
};
