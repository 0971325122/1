'use strict';
/*
 * PIXEL ARENA V0.35 - 夢魘的大腦：思維鏈與利害分析（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 每一次重要的決定都走完六步，並留下一筆記錄（this.ch.log，最新的在最後面，最多 KEEP 筆，倒下也留著）：
 *   1 看到什麼 saw      2 推測什麼 guess      3 有哪些選擇 opts（至少三個）      4 各自的利害 opts[].gain / risk / why
 *   5 決定 pick，以及什麼情況要改變主意 flip      6 事後檢查 after，並修正對這個對手的判斷（this.ch.fix）
 * 記錄只有代號和數字，文字在 shared/lines.js（PLAN、TRIG、SEE、THINK、FOR、FLIP、AFTER）；單機加 &test 的思維顯示直接讀它。
 *
 * 什麼時候想（news）：有新情況才重新決定——換了對手、有人加入或離開、誰掉了一截血、他交了招或招回來了、我的招好了、他突然動不了、
 * 隊友的話、太久沒有進展，還有上一次說好的條件到了。沒有新情況就延續原本的決定，除非別的選擇明顯比較好（STICK）。
 * 算一次只是幾十次加減乘除，和原來的計畫一起做（每 0.24 秒左右），所以不會因為多想而慢半拍。
 * 緊急的閃避不經過這裡：走位（mind-move.js 的 judge）每一次想的時候都會看，看到危險直接閃。
 *
 * 利害分析（weigh）用同一把尺比較每一個選擇：r = 我每掉一成命，他會掉幾成（mind-act.js 的 adv，照雙方的武器、好了的招、距離算出來的），再乘上
 *   ours / theirs   旁邊的隊友、敵人（人數差的影響照平方律，接近平方）      third  沒有隊友的模式：旁邊可能來撿便宜的人
 *   cost            倒下的代價：背著的禮物、全隊剩幾次復活、比賽快結束而且領先      fix    跟這個對手交手的結果
 * 開打的淨好處 = (r − 1) / (r + 1)，也就是「好處占幾成」減「風險占幾成」。邊拉邊打 = 0：打得少、挨得也少，隨時可以走。
 * 差距不到 CLOSE 的時候選有退路的那一個。單挑的時候旁邊沒有別人，這把尺和 V0.32 的規則一模一樣（adv 0.8 以上就開打、快死了而且打不贏就退），多的只有 fix 和 STICK。
 */
const { FL } = require('../shared/config.js');
const CH = require('../shared/characters.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp } = require('./mind.js');

const P = Mind.prototype, about = Book.about;
const KEEP = 16;                // 記錄留幾筆
const STICK = 0.08;             // 沒有新情況的時候，別的選擇要好多少才換
const CLOSE = 0.06;             // 差距多小算「差不多」
const POW = 1.7;                // 人數差的影響
const net = (r) => (r - 1) / (r + 1);
const pct = (v) => Math.round(v * 100);
const big = (k) => { const s = about(k); return s.dmg >= 40 || s.cc >= 0.5; };      // 會影響勝負的招

P.startChain = function () {
  let C = this.ch;
  if (!C) {
    C = this.ch = {
      log: [], n: 0, cur: null, fix: {}, gave: {}, took: {}, book: {}, r: 1, r1: 1, adv: 1, born: true, core: 'poke', rush: false, close: false, trig: '', opts: [], why: [], news: [], said: null, home: 0,
      s: { ours: 1, theirs: 1, third: 0, soon: 0, eta: 99, near: 0, cost: 1, team: false },
      at: { who: 0, hpf: 1, fhp: 1, theirs: 1, ours: 1, third: 0, cast: -1e9, back: 1e9, ready: 0, still: false, gave: 0, took: 0, t: -1e9, stale: 1e9 }
    };
  }
  if (C.cur) this.after(this.look.now, this.wasAlive && !this.look.me.alive ? 'died' : 'left');
  C.cur = null; C.born = true; C.at.who = 0; C.trig = ''; C.opts.length = 0;
};

// ------------------------------------------------------------------ 局勢：旁邊有誰
P.sides = function (f, now) {
  const S = this.ch.s, L = this.look, m = L.me, T = this.tm, md = L.mode; S.ours = 1; S.theirs = 1; S.third = 0; S.soon = 0; S.eta = 99; S.near = 0; S.team = T.on;
  // 隊友：跟我差不多時間到得了他身邊的算「一起打」，晚一點才到的算「等一下會到」（等幾秒看他比我晚多少）
  const mine = Math.max(0, f.d - 95) / 95, H = this.heist();
  if (T.on) for (const o of this.knownMates(now)) {
    const eta = Math.max(0, hyp(o.x - f.x, o.y - f.y) - 95) / 95, late = eta - mine, w = 0.35 + 0.65 * o.hpf;
    // 偷禮物的時候大家各撿各的：說了要來的才算「等一下會到」
    if (late < 0.7 && eta < 4) { S.ours += w; S.near++; } else if (late < 6 && (o.till > now || (o.seen && !H))) { S.soon += w; if (late < S.eta) S.eta = late; }
  }
  for (const g of this.foes.values()) {
    if (g === f || !g.on || g.t.npc || now - g.t.t > 2) continue;
    if (hyp(g.x - m.x, g.y - m.y) > 230 && hyp(g.x - f.x, g.y - f.y) > 170) continue;
    const w = (0.35 + 0.65 * Math.min(1, g.hp / g.t.max)) * (g.still > 0.8 ? 0.5 : 1); if (this.pb && this.truced(g, now)) { if (this.pb.deals[g.id].who === f.id) S.ours += w * 0.6; continue; }      // V0.42：混戰裡說好停火、一起打的人
    if (T.on) S.theirs += w; else S.third += w;
  }
  if (T.on) for (const id in T.intel) { const q = T.intel[id]; if (!q.who || q.who === f.id || now - q.t > 2.5 || !q.sure) continue; const g = this.foes.get(q.who); if (g && g.on && now - g.t.t < 2) continue; if (hyp(q.x - f.x, q.y - f.y) < 200) S.theirs += 0.8; }      // 隊友說看到的、自己看不到的
  // 倒下的代價
  let c = 1; const w = this.load();
  if (w.n) c += Math.min(0.5, w.pts * 0.12);
  if (md.boss && L.boss) c += L.boss[7] <= 0 ? 0.5 : L.boss[7] === 1 ? 0.25 : 0;
  if (md.teams && L.score && m.team >= 0 && L.match[1] >= 0 && L.match[1] < 25) c *= L.score[m.team] > L.score[1 - m.team] ? 1.15 : 0.85;
  this.reasonSides(f, S, now);                           // 推理模式：可能有埋伏的時候，看不到的敵人照機率算進去（mind-reason.js）
  S.cost = c; return S;
};
P.fixOf = function (id) { const v = this.ch.fix[id]; return v ? Math.exp(v) : 1; };

// ------------------------------------------------------------------ 有沒有新情況
P.fresh = function (f, now, S) {
  const C = this.ch, A = C.at, fhp = f.hp / f.t.max;
  let cast = -1e9, back = 1e9; const all = f.t.c.allSkills; if (all) for (const k of all) if (k && !k.evolved && k.cooldown >= 5 && big(k)) { const left = this.foeCd(f, k, now), q = f.t.casts[k.cdUid]; if (q !== undefined && q > cast) cast = q; if (left > 0.4 && now + left < back) { back = now + left; C.backUid = k.uid; } }
  let ready = 0; for (const k of this.ready) if (big(k)) ready++;
  let t = '';
  if (A.who !== f.id) t = A.who ? 'target' : 'first';
  else if (this.hpf < A.hpf - 0.16 || (this.hpf < 0.3 && A.hpf >= 0.3)) t = 'hurt';
  else if (fhp < A.fhp - 0.2 || (fhp < 0.3 && A.fhp >= 0.3)) t = 'foehp';
  else if (S.theirs + S.third > A.theirs + A.third + 0.45) t = 'joined';
  else if (S.theirs + S.third < A.theirs + A.third - 0.45) t = 'gone';
  else if (S.ours < A.ours - 0.45) t = 'matedown';
  else if (S.ours > A.ours + 0.45) t = 'mateup';
  else if (f.still > 0.35 && !A.still) t = 'chance';
  else if (cast > A.cast + 0.01) t = 'cast';
  else if (now >= A.back) t = 'recast';
  else if (ready > A.ready) t = 'ready';
  else if (C.news.length) t = 'mail';
  else if (now >= A.stale && (C.gave[f.id] || 0) - A.gave < 1 && (C.took[f.id] || 0) - A.took < 1) t = 'stale';
  else if (now - A.t > 6) t = 'time';
  A.still = f.still > 0.35; if (ready < A.ready) A.ready = ready;
  if (t) { A.who = f.id; A.hpf = this.hpf; A.fhp = fhp; A.theirs = S.theirs; A.third = S.third; A.ours = S.ours; A.cast = cast; A.back = back; A.ready = ready; A.gave = C.gave[f.id] || 0; A.took = C.took[f.id] || 0; A.t = now; A.stale = now + 4; }
  return t;
};

const opt = (O, i, id, v, gain, risk) => { const o = O[i] || (O[i] = { id: '', net: 0, gain: 0, risk: 0 }); o.id = id; o.net = v; o.gain = gain === undefined ? clamp((1 + v) / 2, 0.02, 0.98) : gain; o.risk = risk === undefined ? clamp((1 - v) / 2, 0.02, 0.98) : risk; return o; };

/*
 * 看得到對手的時候：開打、邊拉邊打、退開、跟隊友會合，比一比。回傳計畫的代號（後面的打法資料還可以再改）。
 * adv 我每掉一成命他掉幾成、kill 殺得掉、dying 我快死了
 */
P.weigh = function (f, now, adv, kill, dying) {
  const C = this.ch, S = this.sides(f, now), T = this.tm, alone = S.theirs === 1 && S.ours === 1 && !S.third && !S.soon;
  const r1 = adv * this.fixOf(f.id) / (1 + 0.35 * S.third) / S.cost / 0.8, r = alone ? r1 : dying ? r1 / S.theirs : r1 * Math.pow(S.ours / S.theirs, POW), O = C.opts;
  const press = net(r) + (kill ? (S.theirs > 1.6 ? 0.6 : 2) : 0) + (T.on ? this.askPress(f, now) : 0), poke = 0;      // askPress：真人隊友說要上了、隊長喊集火（V0.42）
  // 退開：快死了又打不贏；或是他們人多、打下去不划算。有人說要幫我斷後就早一點走
  const weak = dying || (T.on && this.hpf < 0.45 && now < T.safeTo);
  let back = weak && !kill && f.d > 45 ? 0.2 + (1.5 - r1) * 0.3 : S.theirs > S.ours + 0.2 ? 0.05 + (0.35 - r) * 0.5 : -0.4;
  if (T.on && now < T.leaveTo && !kill) back = Math.max(back, 0.45);
  C.home = !alone && !kill && T.on && T.deal && this.waitMates(f, now, S) ? 1 : 0; if (C.home) back = Math.max(back, press + 0.1, 0.35);      // V0.38：少了人，先退回去等他復活
  if (T.on && now < T.standTo) { back = Math.min(back, -0.2); C.home = 0; }      // 正在替隊伍斷後（自願的、或指揮指定的，mind-lead.js）：這幾秒不走
  const load = this.look.bags.has(f.id);      // 他背著禮物：打倒了就全掉出來，不用等人到齊
  O.length = Math.min(O.length, 4); opt(O, 0, 'press', press); opt(O, 1, 'poke', poke, 0.3, 0.3); opt(O, 2, 'retreat', back);
  // 會合：隊友幾秒內會到，先拖住、往他們那邊靠，人到齊再打
  let join = -9; if (S.soon > 0 && !load && (!S.near || S.theirs > S.ours + 0.5)) { const rs = r1 * Math.pow((S.ours + S.soon) / S.theirs, POW); if (rs > r * 1.15) join = net(rs) - 0.1 - 0.03 * S.eta; opt(O, 3, 'gather', join > -9 ? join : -0.5); } else O.length = 3;
  let id = 'press', v = press; if (poke >= v) { id = 'poke'; v = poke; } if (back > v) { id = 'retreat'; v = back; } if (join > v) { id = 'gather'; v = join; }
  C.close = false;
  if (!alone && id === 'press' && !kill && v - Math.max(poke, join) < CLOSE) { C.close = true; id = join > poke ? 'gather' : 'poke'; v = Math.max(poke, join); }      // 差不多：選有退路的
  // 沒有新情況：照原本的決定，除非別的好很多
  const trig = this.fresh(f, now, S); C.keep = false;
  if (!trig && C.core !== id) for (const o of O) if (o.id === C.core && o.net > v - STICK) { id = C.core; C.keep = true; break; }
  C.trig = trig; C.core = id; C.r = r; C.r1 = r1; C.adv = adv * this.fixOf(f.id); C.kill = !!kill; C.rush = T.on && !dying && id === 'press' && r > 2 && S.ours > S.theirs + 0.5;      // 人比他們多：壓上去，不用再等他先出招
  this.study(f, now, adv);
  return id;
};

// ------------------------------------------------------------------ 記錄
// 計畫都定好了（打法資料、分工、模式的事情都加進去之後）：有新情況、或決定變了就留一筆
P.settle = function (now, f) {
  const C = this.ch, c = C.cur, plan = this.plan.id, on = f && f.on && (f.seen || now - f.t.t <= 1.2);
  if (!on) { this.settleIdle(now); return; }
  if (!C.trig && c && c.who === f.id && (c.plan === plan || now - c.t < 0.5)) return;
  const L = this.look, m = L.me, S = C.s, rec = this.open(now, f.id, C.trig || 'edge'), saw = rec.saw, g = rec.guess;
  // 聖誕魔人站在自己的陷阱後面等他過來，打法資料用的也是 bait 這個計畫：記錄上要寫真正的原因，不是「騙他先出招」
  const said = C.said && C.said.id === plan ? C.said.why : ''; C.said = null;      // 照戰術走的寫戰術的名字，照隊友喊的做的寫那件事（V0.38）
  const id = plan === 'bait' && L.myTraps.some((t) => hyp(t.x - m.x, t.y - m.y) < 150) ? 'lure' : plan; rec.plan = plan;
  saw.push(['foe', f.id, Math.round(f.d), pct(f.hp / f.t.max)], ['me', pct(this.hpf)]);
  if (f.still > 0.3) saw.push(['still', Math.round(f.still * 10) / 10]);
  if (S.theirs > 1.3 || S.third > 0.3) saw.push(['foes', 1 + this.near.filter((o) => o !== f && o.d < 260).length]);
  if (S.near) saw.push(['mates', S.near]);
  const w = this.load(); if (w.n) saw.push(w.flag ? ['flagon'] : ['carry', w.n]);
  if (L.mode.boss && L.boss) saw.push(['revive', L.boss[7]]);
  // 他的招：看過他放的，推算什麼時候回來
  let seen = 0; const all = f.t.c.allSkills || []; for (const k of all) if (k && !k.evolved && big(k)) { const q = f.t.casts[k.cdUid], left = this.foeCd(f, k, now); if (q !== undefined && now - q < 12 && seen < 2) { saw.push(['cast', f.id, k.uid, Math.max(0, Math.round(now - q))]); seen++; } if (q !== undefined && left < 0.5 && g.length < 2) g.push(['ready', f.id, k.uid]); }
  if (!seen && !g.length && all.some((k) => k && !k.evolved && big(k))) g.push(['unseen']);      // 沒有技能的（普通喪屍）就不用猜
  for (const k of this.ready) if (big(k) && saw.length < 8) saw.push(['mine', m.id, k.uid]);
  g.push(['adv', r1(C.adv), r1(1 / Math.max(0.05, C.adv))]);
  if (S.theirs > 1.2 || S.ours > 1.2) g.push(['side', r1(S.ours), r1(S.theirs)]);
  if (S.third > 0.3) g.push(['third', Math.max(1, Math.round(S.third))]);
  if (Math.abs(C.fix[f.id] || 0) > 0.08) g.push(['fix', this.fixOf(f.id)]);
  if (f.chase) g.push(['come']); else if (f.away) g.push(['run']);
  this.mothGuess(f, g);      // V0.51：蝴蝶
  this.hears(rec);
  for (const o of C.opts) rec.opts.push({ id: o.id, gain: pct(o.gain), risk: pct(o.risk), why: this.whyOf(o.id, f, S) });
  // 帳面上比出來的，就照帳面；打法資料、模式的目標、跟隊友講好的事直接決定的，寫出那個原因，利害也要跟著算進去
  const me = rec.opts.find((o) => o.id === id); rec.pick = id;
  if (id === C.core) { if (C.close) rec.close = true; if (C.keep) rec.keep = true; }
  else { if (me) me.why = ['plan']; else rec.opts.push(this.special(id, f, C)); if (said) rec.opts.find((q) => q.id === id).why = [said]; this.settled(rec, f); }
  const A = C.at, fl = rec.flip;
  const low = (v, cut) => pct(Math.max(v - cut, v >= 0.3 ? 0.3 : 0)); if (low(A.hpf, 0.16) > 2) fl.push(['hp', low(A.hpf, 0.16)]); if (low(A.fhp, 0.2) > 2) fl.push(['foehp', low(A.fhp, 0.2)]);      // 和 fresh 的門檻一樣
  if (A.back < now + 12) fl.push(['castback', f.id, C.backUid, Math.max(1, Math.round(A.back - now))]);
  fl.push(['join']); if (S.near) fl.push(['matedown']); if (S.soon) fl.push(['mateup']); fl.push(['stale', 4]);
};
const r1 = (v) => Math.round(v * 10) / 10;
/*
 * 規則直接決定的做法：規則的意思就是「現在這樣比帳面上最好的那個還好」，所以好處不會寫得比它低、風險不會比它高——不然數字和決定會互相矛盾。
 *   先辦正事（FIRST）：好處再高一點；其他的是「準備好再打」：一樣打得到，風險減半。
 */
const FIRST = new Set(['gift', 'carry', 'deliver', 'loot', 'aid', 'escort', 'cover', 'join']);
const lift = (opts, id) => {
  const me = opts.find((o) => o.id === id), first = FIRST.has(id); let top = null; for (const o of opts) if (o !== me && (!top || o.gain - o.risk > top.gain - top.risk)) top = o;
  if (!me || !top || me.gain - me.risk > top.gain - top.risk) return;
  me.gain = Math.min(99, Math.max(me.gain, top.gain + (first ? 5 : 0))); me.risk = Math.min(me.risk, Math.round(top.risk * (first ? 0.9 : 0.5)));
};
P.settled = function (rec, f) {
  const id = rec.pick, O = rec.opts, at = (k) => O.find((o) => o.id === k), me = at(id);
  if (id === 'wait' || id === 'break') { const no = f.ring && !(f.t.fl & FL.INVULN) ? 'ring' : 'wall'; for (const k of ['press', 'poke', 'gather']) { const o = at(k); if (o) { o.gain = 2; o.why = [no]; } } }      // 打不到他：硬打沒有好處
  else if (id === 'last') { let b = 0; for (const o of O) { o.risk = Math.max(o.risk, 90); if (o !== me && o.id !== 'retreat') b = Math.max(b, o.gain); } const o = at('retreat'), q = at('poke'); if (o) { o.gain = 2; o.why = ['noexit']; } if (q) q.why = ['slow']; me.gain = Math.min(99, Math.max(me.gain, b + 5)); }      // 跑不掉：每一條路都很危險，選換得到最多的
  else if (this.heist() && (id === 'gift' || id === 'carry' || id === 'deliver') && !this.look.bags.has(f.id)) { const o = at('press'); if (o) o.why.push('off'); }      // 偷禮物比的是禮物，不是擊殺
  lift(O, id);
};
// 這個選擇好在哪裡、壞在哪裡
P.whyOf = function (id, f, S) {
  const C = this.ch, w = [], kill = f.hpe < 30 || f.hp / f.t.max < 0.22;
  if (id === 'press') {
    if (kill) w.push('kill'); if (f.still > 0.3) w.push('still'); if (S.ours > S.theirs + 0.3) w.push('more'); else if (S.theirs > S.ours + 0.3) w.push('less');
    if (S.third > 0.3) w.push('third'); if (this.ready.some(big)) w.push('cd'); else w.push('nocd'); if (S.cost > 1.08) w.push(this.load().n ? (this.load().flag ? 'flagon' : 'gift') : this.look.mode.boss ? 'last' : 'ahead'); else if (S.cost < 0.95) w.push('behind'); if (Math.abs(C.fix[f.id] || 0) > 0.08) w.push('fix'); if (this.look.bags.has(f.id)) w.push('carrier');
  } else if (id === 'poke') w.push('exit', 'slow');
  else if (id === 'retreat') { w.push('exit'); if (this.hpf < 0.45) w.push('hp'); if (S.theirs > S.ours + 0.3) w.push('less'); if (C.home) w.push('regroup'); if (this.tm.on && this.look.now < this.tm.leaveTo) w.push(this.tm.leaveMine ? 'called' : 'told'); }
  else if (id === 'gather') w.push('soon', S.ours < S.theirs ? 'alone' : 'sure');
  return w;
};
// 打法資料、模式的事情決定的做法：照同一把尺估一下大概的利害。理由要寫真正的：同一個做法有好幾種原因的，看當下是哪一種
const still = (or) => (M, f) => (f.still > 0.3 ? 'still' : or), because = (w, M, f) => (typeof w === 'function' ? w(M, f) : w);
const SPECIAL = {      // [跟開打比，好處乘多少、風險乘多少, 原因（代號，或看情況挑一個）]
  bait: [0.9, 0.5, 'key'], feint: [0.9, 0.6, 'shy'], cut: [1.4, 0.8, 'kill'], last: [1.1, 0.9, 'noexit'], evade: [0.35, 0.25, 'strong'], farm: [0.6, 0.4, 'feast'], combo: [1.4, 0.8, still('chain')], finish: [1.4, 0.9, still('kill')],
  kite: [0.35, 0.25, (M, f) => (M.unarmed && !M.arm.bash ? 'unarmed' : Book.strong(M.viewOf(f)) > 0.5 || CH.anchored(f.t.c, CH.hungerOfBits(f.t.c, f.t.bits)) ? 'strong' : M.ready.some(big) ? 'plan' : 'nocd')],
  wait: [0.1, 0.1, (M, f) => (f.ring && !(f.t.fl & FL.INVULN) ? 'ring' : 'wall')], break: [0.5, 0.4, 'ring'], deny: [0.2, 0.5, (M, f) => (M.load().n ? (M.load().flag ? 'flagon' : 'gift') : f.t.c.devour || f.t.c.guise || (f.t.c.passive && f.t.c.passive.killHeal) ? 'fed' : 'nocd')],
  follow: [0.8, 0.5, 'order'], post: [0.7, 0.5, 'order'], push: [1.1, 0.8, 'asked'], guide: [0.7, 0.5, 'asked'], ward: [0.8, 0.6, 'asked'],
  stay: [0.3, 0.2, 'plan'], probe: [0.6, 0.35, 'plan'], jump: [1.3, 0.8, 'plan'],      // 推理模式的做法（mind-reason.js；原因由 note1 寫成推理的那一題）
  shelter: [0.3, 0.1, 'storm'], mangun: [1.1, 0.5, 'gunner'],      // V0.73
  lure: [0.8, 0.5, 'trap'], ride: [0.9, 0.6, 'cd'], escort: [0.6, 0.4, 'mate'], flank: [0.9, 0.5, 'plan'], lurk: [0.9, 0.3, 'plan'], lead: [0.9, 0.6, 'plan'], fake: [0.9, 0.5, 'plan'], behind: [0.9, 0.5, 'plan'], shield: [0.9, 0.7, 'plan'], relief: [0.6, 0.4, 'plan'], strike: [1.3, 0.8, 'plan'], hold: [0.8, 0.4, 'plan'], spare: [0.7, 0.5, 'spare'], spread: [0.7, 0.5, 'call'], guard: [0.7, 0.6, 'job'], sneak: [0.9, 0.4, 'guise'], aid: [1, 0.7, 'mate'], cover: [0.7, 0.6, 'job'], carry: [0.9, 0.4, 'goal'], deliver: [1.2, 0.4, 'goal'], gift: [0.8, 0.5, 'goal'], loot: [0.6, 0.4, 'hp']
};
P.special = function (id, f, C) { const s = SPECIAL[id] || [0.8, 0.6, 'plan'], g = C.r / (C.r + 1) * s[0], q = 1 / (C.r + 1) * s[1]; return { id, gain: pct(clamp(g, 0.02, 0.98)), risk: pct(clamp(q, 0.02, 0.98)), why: [because(s[2], this, f)] }; };

// 開一筆新的記錄（前一筆先檢查結果）
P.open = function (now, who, trig, pick) {
  const C = this.ch; if (C.cur) this.after(now, '', who, pick);
  const rec = { n: ++C.n, t: Math.round(now * 100) / 100, trig, who, saw: [], guess: [], opts: [], pick: '', flip: [], after: null, gave: C.gave[who] || 0, took: C.took[who] || 0, r: C.r, hpf: this.hpf, bag: this.load().n, ar: this.look.hud.ar || 0 };
  C.cur = rec; C.born = false; C.log.push(rec); if (C.log.length > KEEP) C.log.shift();
  return rec;
};
// 剛才聽到的、會影響這個決定的話
P.hears = function (rec) { const C = this.ch; for (const q of C.news) if (rec.saw.length < 11) rec.saw.push(q); C.news.length = 0; };

// ------------------------------------------------------------------ 沒有對手的時候：去哪裡
// 每個去處：mind-act.js 的 roam、mind-talk.js 的 teamGo 決定的時候順便放進 ch.way（代號、好處、風險、原因）
P.way = function (id, gain, risk, why) { const W = this.ch.ways || (this.ch.ways = []), i = W.findIndex((o) => o.id === id); if (i >= 0) { if (W[i].gain >= pct(clamp(gain, 0, 0.99))) return; W.splice(i, 1); } W.push({ id, gain: pct(clamp(gain, 0, 0.99)), risk: pct(clamp(risk, 0, 0.99)), why: why ? [why] : [] }); };
const IDLE = { roam: 'scout', hunt: 'clue', escort: 'pack', loot: (M) => (M.hpf < 0.6 ? 'hp' : 'near') };      // 沒有另外寫原因的去處
P.settleIdle = function (now) {
  const C = this.ch, c = C.cur, id = this.plan.id, W = C.ways || (C.ways = []);
  C.at.who = 0; const mail = C.news.length > 0;
  if (c && !c.who && c.pick === id && !mail) { W.length = 0; return; }
  if (c && !c.who && now - c.t < 0.5 && !mail) { W.length = 0; return; }
  const q = c && c.who ? this.foes.get(c.who) : null, rec = this.open(now, 0, !c ? (C.born ? 'spawn' : 'clear') : c.who ? (q && q.t.alive && now - q.t.t < 8 ? 'lost' : 'clear') : mail ? 'mail' : c.pick !== id ? 'swap' : 'time', id), L = this.look; let lost = null;
  rec.saw.push(['clear'], ['me', pct(this.hpf)]); const w = this.load(); if (w.n) rec.saw.push(w.flag ? ['flagon'] : ['carry', w.n]);
  if (L.score && L.me.team >= 0) rec.saw.push(['lead', L.score[L.me.team], L.score[1 - L.me.team]]);
  const mates = this.tm.on ? this.knownMates(now).filter((o) => o.seen).length : 0; if (mates) rec.saw.push(['mates', mates]);
  this.hears(rec);
  for (const f of this.foes.values()) if (f.t.alive && now - f.t.t < 8 && (!lost || f.t.t > lost.t.t)) lost = f;
  if (lost) rec.guess.push(['mem', lost.id]); if (L.heard.some((h) => now - h.t < 4)) rec.guess.push(['heard']); if (!rec.guess.length) rec.guess.push(['nothing']);
  // 至少比三個去處：決定的那個一定在，其他的補上不去的原因
  if (!W.some((o) => o.id === id)) this.way(id, id === 'roam' ? 0.3 : 0.6, 0.2, because(IDLE[id] || 'goal', this));
  if (!W.some((o) => o.id === 'loot')) { const need = this.hpf < 0.95; this.way('loot', need ? (1 - this.hpf) * 0.5 : 0.02, 0.1, need ? 'far' : 'full'); }
  if (!W.some((o) => o.id === 'hunt')) this.way('hunt', lost ? 0.35 : 0.05, lost ? 0.3 : 0.05, lost ? 'far' : 'gone');
  if (W.length < 3 && !W.some((o) => o.id === 'roam')) this.way('roam', 0.2, 0.2, 'scout');
  const i = W.findIndex((o) => o.id === id); if (i > 5) W.unshift(W.splice(i, 1)[0]);      // 只列六個，決定的那個一定要在
  for (const o of W) if (rec.opts.length < 6) rec.opts.push(o); C.ways = []; lift(rec.opts, id);
  rec.pick = id; rec.flip.push(['see']); if (this.tm.on) rec.flip.push(['mail']); if (id === 'loot' || id === 'gift' || id === 'carry' || (id[0] === 'f' && this.look.mode.ctf)) rec.flip.push(['done']);
};

// ------------------------------------------------------------------ 事後檢查
// 誰打了誰多少（learn 每看到一次命中就叫一次）
P.tally = function (e) {
  const C = this.ch, me = this.look.me.id; if (!(e[3] > 0)) return;
  if (e[1] === me && e[2] !== me) C.took[e[2]] = (C.took[e[2]] || 0) + e[3]; else if (e[2] === me && e[1] !== me) C.gave[e[1]] = (C.gave[e[1]] || 0) + e[3];
};
// 有人倒下（擊殺訊息大家都看得到）
P.fallen = function (e, now) {
  const C = this.ch, c = C.cur; if (c && c.who === e[1]) { this.after(now, e[2] === this.look.me.id || (C.gave[e[1]] || 0) - c.gave > 8 ? 'killed' : 'left'); C.cur = null; C.at.who = 0; }
  this.mothFell(e, now); if (this.tm.on) this.teamFallen(e, now);
};
P.after = function (now, how, who, pick) {
  const C = this.ch, c = C.cur; if (!c || c.after) return; const L = this.look;
  if (!c.who) {      // 去某個地方：東西拿到了沒有，還是半路改做別的
    const n = this.load().n, ok = c.pick === 'loot' ? this.hpf > c.hpf + 0.03 || (L.hud.ar || 0) > c.ar + 2 : c.pick === 'gift' ? n > c.bag : c.pick === 'carry' || c.pick === 'deliver' ? n < c.bag : false;
    c.after = { how: how === 'died' ? 'fell' : ok ? 'done' : who ? 'met' : pick === c.pick ? 'on' : 'next', t: Math.round((now - c.t) * 10) / 10 }; return;
  }
  const t = L.tracks.get(c.who), gave = (C.gave[c.who] || 0) - c.gave, took = (C.took[c.who] || 0) - c.took, a = gave / ((t && t.max) || 100), b = took / (L.me.max || 100);
  let k = how; if (!k) { if (a + b < 0.08) k = 'none'; else { const real = (a + 0.05) / (b + 0.05), pred = clamp(c.r * 0.8, 0.2, 5); k = real > pred * 1.5 ? 'better' : real < pred / 1.5 ? 'worse' : 'same'; } }
  c.after = { how: k, gave: Math.round(gave), took: Math.round(took), t: Math.round((now - c.t) * 10) / 10, fix: Math.round(this.fixOf(c.who) * 100) / 100 };
};
/*
 * 修正對這個對手的判斷：同一次交手，兩邊加起來掉了大約四成五的命，就拿「實際上誰吃虧」和「原本以為」比。
 * 比預想的難打就保守一點、好打就大膽一點，每次只修差距的 15%（最多 ×0.70 ~ ×1.35），整場都記得，倒下也不會忘。
 */
P.study = function (f, now, adv) {
  const C = this.ch, q = C.book[f.id] || (C.book[f.id] = { gave: C.gave[f.id] || 0, took: C.took[f.id] || 0, s: 0, n: 0, t: now });
  if (now - q.t > 8) { q.gave = C.gave[f.id] || 0; q.took = C.took[f.id] || 0; q.s = 0; q.n = 0; }      // 隔太久：算新的一次交手
  q.t = now; q.s += Math.log(clamp(adv, 0.15, 6)); q.n++;
  const a = ((C.gave[f.id] || 0) - q.gave) / Math.min(160, f.t.max), b = ((C.took[f.id] || 0) - q.took) / (this.look.me.max || 100); if (a + b < 0.45 || q.n < 4) return;
  const err = clamp(Math.log((a + 0.08) / (b + 0.08)) - q.s / q.n, -1.2, 1.2);
  const w = this.roleOn() && this.human(f.id) ? 0.25 : 0.15; C.fix[f.id] = clamp((C.fix[f.id] || 0) * (1 - w) + err * w, -0.35, 0.3); q.gave = C.gave[f.id] || 0; q.took = C.took[f.id] || 0; q.s = 0; q.n = 0;
};

module.exports = { big, KEEP };
