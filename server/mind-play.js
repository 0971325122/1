'use strict';
/*
 * PIXEL ARENA V0.38 - 夢魘的大腦：戰術的流程（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 有哪幾套、每一套怎麼打寫在 server/playbook-plays.js；這裡只管流程：
 *
 *   提議 ask    說「戰術：關門」，帶著要打誰、誰站哪個位置、估的好處。旁邊的人聽到（0.2 秒後）看自己做不做得到
 *   回答        有位置的人說「可以」或「差幾秒」，做不到就說「做不到」加原因 → 取消。等超過 REPLY 秒沒有回答也取消
 *   到位 set    差幾秒的等他幾秒；要先站好位置的（夾）等大家到位
 *   倒數 count  「三、二、一」：一次說完，帶著「幾秒後開始」，所以大家數到的是同一刻
 *   執行 go     每個人照自己的位置走位、放招。出第一招的人看有沒有中，沒中就說「停」，後面的人立刻收手（留著的招 HUSH 秒內不跟著丟）
 *   做完        看他有沒有倒下、掉了幾成血，記下成功還是失敗；失敗（停、或做完了沒有效果）兩次之後那一套就少用
 *               第一步就沒騙到人、沒打中（停）算「被看穿」一次，同一場兩次之後整場都少用（this.tm.seen，不會忘）
 *   選哪一套    照估的好處挑最高的；差不到 TIE 就選步驟少的（資料的 steps）。V0.49 的那幾套好處是「成功的機會 × 好處 − 失敗的機會 × 賠多少」（odds），這一場成功、失敗過會跟著調（this.tm.rec）
 *   真人        不會分到關鍵的位置（只收到建議，mind-order.js）；他自己放了其中一招，做得到下一步的人直接接上（mind-foil.js 的 joinMan）
 *
 *   誰喊        指揮先（mind-role.js 的 chief；要用到自己的招的那幾套除外），再來是有開場控制技能的人、看到最多敵人的人；其他人多等一下（RANK 秒），前面的人喊了就聽他的。
 *   同時喊      比估的好處，大的那一套算數（一樣大就聽編號小的），另一個人說「聽你的」。估的好處 99 = 一定聽他的（留給之後真人喊的戰術）
 *
 * this.tm.play（現在這一套；沒有就是 null）：
 *   D 那一筆資料、id、by 誰喊的、v 好處、who 打誰、a b c 各個位置是誰、x y tx 要去的地方、role 我的位置（'' = 沒分到）、
 *   st 現在在哪一步（ask／set／count／go）、t0 什麼時候喊的、at 什麼時候開始、go 開始的那一刻、key 第一招（1 中、-1 沒中）、keyAt、ok 做完的那一刻、
 *   yes 誰說可以（要幾秒）、shots 我在這一套裡放了哪些招、hp0 開始的時候他的血
 * this.tm.plays = 做過的幾次（思維顯示用）；this.stats.play[代號] = { ask 喊了幾次, go 真的開始幾次, done 做完, win 成功, miss 喊停 }（只有喊的人記）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const LINES = require('../shared/lines.js');
const { ACT, WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { PLAYS, BY } = require('./playbook-plays.js');
const { Mind, hyp, clamp, adiff, gapsOf, clearLine, SLOT } = require('./mind.js');
const { big } = require('./mind-chain.js');

const HW = CFG.VIEW_W / 2, HH = CFG.VIEW_H / 2, IN = CFG.IN, P = Mind.prototype, about = Book.about, CODE = LINES.CODE;
const REPLY = 1.15;             // 最多等別人回答幾秒（傳過去、想一下、傳回來大約 0.6 秒）
const COUNT = 0.75;             // 三、二、一各 0.25 秒
const HUSH = 0.8;               // 喊停之後，留著的招幾秒內先不要丟
const RANK = 0.3;               // 輪到前面的人先喊：每一位多等幾秒
const LEAST = 0.4;              // 估的好處至少多少才喊
const FAIL = 0.17, FORGET = 40; // 失敗兩次之後少算幾分；幾秒之後忘掉一次
const EVERY = 0.35;             // 幾秒看一次有沒有適合的
const TIE = 0.05;               // 好處差不到這麼多就選步驟少的
const AGAIN = 6;                // 做完之後隔幾秒才再喊下一套：一直喊、一直停下來等，不如好好打
const SKIP = 15;                // 有人說做不到（招還沒好、還鎖著…）的那一套，幾秒內不再問
const AWAY = new Set(['gather', 'escort', 'join', 'hunt', 'roam']);
const letter = (p, id) => (p.a === id ? 'a' : p.b === id ? 'b' : p.c === id ? 'c' : '');
const others = (p) => [p.a, p.b, p.c].filter((id, i, l) => id && id !== p.by && l.indexOf(id) === i);

P.startPlays = function (T) { T.play = null; T.playAt = 0; T.wantAt = 0; T.want = ''; T.hush = 0; T.hushed = null; T.spare = null; T.skip = {}; if (!T.rec) T.rec = {}; if (!T.fails) { T.fails = {}; T.plays = []; T.fell = {}; T.slain = {}; if (!T.noPlay) T.noPlay = null; } };

// ------------------------------------------------------------------ 每次想的時候
P.playTick = function (now, mates) {
  const T = this.tm, p = T.play, me = this.look.me; if (!p) { if (now >= T.playAt) this.playCall(now, mates); return; }
  const f = p.who ? this.foes.get(p.who) : null, D = p.D, mine = p.by === me.id, on = f && f.on && (f.seen || now - f.t.t < 1.5) ? f : null;
  const dead = p.who && T.fell[p.who] > p.t0;
  if (p.st !== 'go') {
    if (dead || now > p.until || (p.who && !f) || (others(p).concat(p.by)).some((id) => T.fell[id] > p.t0) || (mine && on && p.st !== 'ask' && others(p).some((id) => { const o = this.whereIs(id); return !o || hyp(o.x - on.x, o.y - on.y) > 330; }))) { if (mine && p.sent) this.say('halt', { play: D.code }, now, 0); this.playEnd(now, 'drop'); return; }      // 情況變了：跟大家說一聲，不要讓他們一直留著招等
    if (mine && p.st === 'ask') {
      if (p.no) { T.skip[p.id] = now + SKIP; this.say('halt', { play: D.code }, now, 0); this.playEnd(now, 'drop'); return; }
      const L = others(p); if (!p.sent) return;      // 還沒說出口
      if (L.every((id) => p.yes[id] !== undefined)) { let w = 0; for (const id of L) w = Math.max(w, p.yes[id]); p.at = now + w; p.st = 'set'; p.until = now + w + 3; } else if (now - p.sent > REPLY) { this.say('halt', { play: D.code }, now, 0); this.playEnd(now, 'drop'); return; }
    }
    if (mine && p.st === 'set' && now >= p.at && (!D.set || D.set(this, p, on, now))) {
      if (D.quick) { p.st = 'count'; p.at = now + 0.2; this.say('count', { who: p.who, play: D.code, eta: 0.2, num: 0 }, now, 0); }
      else { p.st = 'count'; p.at = now + COUNT; this.say('count', { who: p.who, play: D.code, eta: COUNT, num: 3 }, now, 0); }
      this.sayOut(now);
    }
    if (p.st === 'count' && now >= p.at) this.playGo(now, p, on);
    return;
  }
  // ---- 開始了 ----
  if (D.id === 'feast' && !dead && on) T.spare = p.role === 'a' ? null : { who: p.who, by: p.a, until: Math.min(p.until, p.go + 1.6) };
  if (D.leave && !dead && on) T.spare = p.role === 'a' ? null : { who: p.who, by: p.a, until: p.until, hold: D.leave };      // V0.43 獨舞：他剩這麼多血的時候就停手，讓 a 收
  if (dead) { p.key = 1; if (!p.ok) p.ok = now; this.playEnd(now, D.won && !D.won(this, p, null, now) ? 'done' : 'win'); return; }
  if (!p.key && D.broke && D.broke(this, p, on, now)) { if (mine) { this.say('halt', { who: p.who, play: D.code }, now, 0); this.sayOut(now); } this.playEnd(now, 'part'); return; }      // V0.49：第一招還沒出就做不下去了（要丟的人跑走了…）：不算被看穿
  const judge = D.first ? p[D.first] : p.by;
  if (!p.key && D.key) {
    const k = D.key(this, p, on, now); if (k > 0) { p.key = 1; p.keyAt = now; this.planAt = 0; }
    else if (k < 0 && judge === me.id) { this.say('halt', { who: p.who, play: D.code }, now, 0); this.sayOut(now); this.playEnd(now, 'miss'); return; }
  }
  if (!p.ok && D.done(this, p, on, now)) p.ok = now;
  if (p.ok && now - p.ok >= (D.after || 2)) { this.playEnd(now, this.playWon(p, on, now) ? 'win' : 'done'); return; }
  if (!p.ok && now > p.until) { if (D.key && !p.key && judge === me.id) { this.say('halt', { who: p.who, play: D.code }, now, 0); this.sayOut(now); } this.playEnd(now, p.key < 0 || (D.key && !p.key) ? 'miss' : 'part'); }
};
P.playWon = function (p, f, now) {
  if (p.D.won) return !!p.D.won(this, p, f, now); const g = this.foes.get(p.who), hp = g ? g.hp / g.t.max : 0; return !g ? T0(this, p) : p.hp0 - hp >= (p.D.cut || 0.4) * (g.t.c.boss ? 0.15 : 1);
};
const T0 = (M, p) => M.tm.fell[p.who] > p.go;

P.playGo = function (now, p, f) {
  p.st = 'go'; p.go = now; p.until = now + p.D.span; p.hp0 = f ? f.hp / f.t.max : 1; this.planAt = 0; this.pickAt = 0; this.path = null;
  if (p.by === this.look.me.id) this.mark(p.id, 'go');
};
P.mark = function (id, what) { const S = this.stats.play || (this.stats.play = {}), s = S[id] || (S[id] = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }); s[what]++; };
// 收掉這一套：win 做完而且成功、done 做完沒有效果、part 時間到了沒做完、miss 第一招沒中（喊停）、drop 還沒開始就取消
P.playEnd = function (now, how) {
  const T = this.tm, p = T.play; if (!p) return; const mine = p.by === this.look.me.id; T.play = null; T.spare = null; T.playAt = now + (how === 'drop' ? 1.2 : AGAIN); T.wantAt = 0; this.planAt = 0;
  if (p.st === 'go') {
    { const r = T.rec[p.id] || (T.rec[p.id] = { w: 0, l: 0 }); if (how === 'win') r.w++; else if (how !== 'drop') r.l++; if (how === 'miss') T.seen[p.id] = (T.seen[p.id] || 0) + 1; if (how === 'miss' && p.D.back === 'step' && p.role) T.stepTo = now + 0.8; }      // V0.49：第一步沒中的退路是大家先退一步
    if (mine) { if (how === 'win' || how === 'done') this.mark(p.id, 'done'); if (how === 'win') this.mark(p.id, 'win'); if (how === 'miss') this.mark(p.id, 'miss'); }
    const F = T.fails[p.id] || (T.fails[p.id] = { n: 0, t: now }); if (how === 'win') F.n = Math.max(0, F.n - 1); else F.n = Math.min(4, F.n + 1); F.t = now;
    if (how === 'miss') { T.hush = now + HUSH; T.hushed = p.D.need && p.role ? p.D.need[p.role] || null : null; }
  }
  if (p.st === 'go' || mine) { T.plays.push({ t: now, id: p.id, by: p.by, who: p.who, how, role: p.role }); if (T.plays.length > 8) T.plays.shift(); }
};
// 失敗過幾次：每 FORGET 秒忘掉一次
P.failed = function (id, now) { const F = this.tm.fails[id]; if (!F || !F.n) return 0; const k = Math.floor((now - F.t) / FORGET); if (k > 0) { F.n = Math.max(0, F.n - k); F.t = now; } return F.n; };

// ------------------------------------------------------------------ 喊
P.playCall = function (now, mates) {
  const T = this.tm, m = this.look.me, f = this.T; T.playAt = now + EVERY; if ((this.under(now) === 2 && !T.order.lead) || !f || !f.on || !f.seen || this.helpless || this.muted || this.wind || this.stance || (f.t.fl & CFG.FL.INVULN)) { T.wantAt = 0; return; }
  if (this.load().n >= 2 || (this.heist() && (this.plan.id === 'carry' || this.plan.id === 'deliver'))) return;      // 背著禮物：先回家
  const boss = !!f.t.c.boss, horde = f.t.npc && !boss, near = this.partners(mates, f, now), J = this.roleOn() ? T.job : null; if (!near.length) { T.wantAt = 0; return; }
  if (horde && this.near.length < 4) return;
  const cold = this.quiet(2); let b = null, D = null; for (const q of PLAYS) {
    if (q.id === 'scatter' || !this.playFits(q, J) || (q.cold && !cold) || (boss && !q.boss) || (horde && !q.horde) || (T.noPlay && T.noPlay.has(q.id)) || now < (T.skip[q.id] || 0)) continue; const r = q.plan(this, f, near, now); if (!r || (q.own && q.need[letter(r, m.id)])) continue;      // 要用到我的招的：等我自己覺得現在該放那一招的時候才喊（playFirst），不為了湊戰術硬放
    r.v -= this.worn(q, now); if (T.want === q.id) r.v += 0.03; r.v += this.reasonPlay(q, f, now, false); if (r.v >= LEAST - (now < (T.bold || 0) ? 0.12 : 0) && (!b || (Math.abs(r.v - b.v) < TIE ? (q.steps || 2) < (D.steps || 2) || ((q.steps || 2) === (D.steps || 2) && r.v > b.v) : r.v > b.v))) { b = r; D = q; }
  }
  if (!b) { T.wantAt = 0; T.want = ''; return; }
  this.reasonPlay(D, f, now, true);                         // 推理模式：要開團隊戰術了，想一下敵隊的計畫（不等它：戰術照喊，結論出來之後影響接下來幾秒要不要再喊；mind-reason.js）
  // 輪到誰先喊
  if (T.want !== D.id || !T.wantAt) {
    const cc = this.ccOf({ me: true }, now) > 0, seen = this.near.filter((g) => g.seen).length; let k = 0;
    if (!(b.a === m.id && (D.quick || (D.need && D.need.a)))) { if (J && J.chief && J.chief !== m.id && near.some((o) => o.id === J.chief)) k++; if (!(J && J.chief === m.id)) for (const o of near) { const his = this.ccOf(o, now) > 0, n = (T.heard[o.id] || {}).n || 0; if (his !== cc ? his : n !== seen ? n > seen : o.id < m.id) k++; } }
    T.want = D.id; T.wantAt = now + k * RANK;
  }
  if (now < T.wantAt) { T.playAt = Math.min(T.playAt, T.wantAt); return; }
  this.playAsk(D, b, f, now);
};
// 這一套現在用不用：關掉的（off）不用、看定位的那幾套要有分工，看模式的只在那個模式。關掉的只有指名要量、要測的時候（tools/bots.js 的 +only）才用得出來
P.playFits = function (D, J) { return (!D.off || !!(this.tm.tryOff && this.tm.tryOff.has(D.id))) && (!(D.squad || D.combo) || !!J) && (!D.mode || D.mode === this.look.mode.id); };
// 失敗過、被看穿過：少算幾分
P.worn = function (D, now) { const n = this.failed(D.id, now), s = this.tm.seen && this.tm.seen[D.id] || 0; return (n >= 2 ? FAIL * (n - 1) : 0) + (s >= 2 ? 0.2 : 0); };
// 找得到誰一起做：會說話的、剛剛還看得到他在哪裡的，他的畫面裡也看得到那個敵人，而且沒有正在跟別的敵人貼身打
P.partners = function (mates, f, now) {
  const T = this.tm, L = this.look, W = L.map.PW, H = L.map.PH; return mates.filter((o) => {
    if (!o.c || !this.talks(o.id) || now - T.heard[o.id].t > 40 || now - o.t > 1.5) return false; const cx = clamp(o.x, HW, W - HW), cy = clamp(o.y, HH, H - HH); if (Math.abs(f.x - cx) > HW - 6 || Math.abs(f.y - cy) > HH - 6) return false;
    const e = hyp(o.x - f.x, o.y - f.y); for (const g of this.foes.values()) if (g !== f && g.on && !g.t.npc) { const d = hyp(o.x - g.x, o.y - g.y); if (d < 90 && d < e - 40) return false; } return true;
  });
};
// 這幾秒沒有打到人、也沒有被打：還沒真的打起來
P.quiet = function (sec) { const now = this.look.now; return now - this.hurtAt > sec && (!this.lastGive || now - this.lastGive > sec); };
P.playAsk = function (D, b, f, now) {
  const T = this.tm, m = this.look.me; T.wantAt = 0; T.want = ''; const v = Math.round(clamp(b.v, 0, 0.98) * 100), msg = { who: D.crowd ? 0 : b.who || f.id, play: D.code, num: D.code, v, a: b.a || 0, b: b.b || 0, c: b.c || 0, x: Math.round(b.x), y: Math.round(b.y), tx: b.tx || 0 };
  if (!this.say('play', msg, now, 1)) return false; T.play = this.newPlay(D, m.id, msg, now); T.play.odds = b.odds || null; this.mark(D.id, 'ask'); this.sayOut(now); return true;
};
/*
 * 正要自己放一招，而旁邊的隊友配合得上（冷卻不到 20 秒的小招，打到一半的時候機會稍縱即逝，不等）：先喊那一套，大家數到同一刻再放，不要自己一個人先丟掉。
 * 回傳 true = 喊了，這一招先留著。快死了、這一招就打得死他的時候不等
 */
P.playFirst = function (k, f, now) {
  const T = this.tm; if (!T.on || !T.deal || T.play || (this.under(now) === 2 && !T.order.lead && !(T.order.k === 'strike' && T.order.who === f.id)) || now < T.hush || now < T.playAt - EVERY || (k.cooldown < 20 && (!this.quiet(1.5) || f.still > 0.2)) || this.plan.id === 'last' || this.hpf < 0.25 || f.hpe < about(k).dmg || this.muted || this.load().n >= 2) return false;
  const J = this.roleOn() ? T.job : null; for (const D of PLAYS) {
    if (!this.playFits(D, J)) continue; let slot = ''; for (const s in D.need || {}) if (D.need[s].indexOf(k.kind) >= 0) slot = s; if (D.starts && D.starts(k)) slot = 'a'; if (!slot || (D.own && slot !== D.first) || (T.noPlay && T.noPlay.has(D.id)) || now < (T.skip[D.id] || 0) || (f.t.c.boss ? !D.boss : f.t.npc && !D.horde)) continue; const near = this.partners(this.knownMates(now), f, now); if (!near.length) return false;
    const r = D.plan(this, f, near, now); if (!r) continue; r.v -= this.worn(D, now); if (r.v >= LEAST && r[slot] === this.look.me.id && this.playAsk(D, r, f, now)) return true;
  }
  return false;
};
P.newPlay = function (D, by, m, now) {
  return { D, id: D.id, by, v: m.v || 0, who: m.who || 0, a: m.a || 0, b: m.b || 0, c: m.c || 0, x: m.x || 0, y: m.y || 0, tx: m.tx || 0, role: letter(m, this.look.me.id), st: 'ask', t0: now, sent: 0, at: 0, go: 0, key: 0, keyAt: 0, ok: 0, until: now + 6, yes: {}, no: 0, shots: {}, hp0: 1 };
};
// 我這個位置做不做得到：回傳要幾秒，或做不到的原因
P.playAble = function (p, now) {
  const D = p.D, f = this.foes.get(p.who), m = this.look.me, r = p.role, w = this.load(); if (!r) return 0;
  if (this.helpless || this.muted) return 'busy'; if (w.n && w.pts >= 2) return 'gift'; if (this.hpf < 0.2 && !(D.id === 'swap' || D.id === 'stay')) return 'hp'; if (D.loose && D.loose.indexOf(r) >= 0) return 0; if (!f || !f.on) return 'blind';
  const g = this.T, T = this.tm; if (!D.quick && !f.seen) return 'far'; if (!D.quick && T.duty && now < T.duty.until && T.duty.foe !== f.id) return 'busy';      // 說好要去幫別人了
  if (g && g.on && g.seen && g !== f && !g.t.npc && !D.quick && (g.d < 90 ? f.d > g.d + 40 : g.d < 200 && !this.quiet(1.2))) return 'busy';      // 正在跟別人打
  let s = 0; for (const k of (D.need && D.need[r]) || []) { const K = CH.skillOfKind(m.c, k); if (!K || !Mind.usable(m.c, K, m.bits, m.lx, true) || (K.ult && !this.full())) return 'cd'; s = Math.max(s, K.ult ? this.look.hud.uc || 0 : this.upIn(k)); } if (s > 3) return 'cd';
  if (D.reach && D.reach[r]) s = Math.max(s, (f.d - D.reach[r]) / Math.max(60, this.spd * 1.25)); if (D.can) { const e = D.can(this, p, r, f, now); if (typeof e === 'string') return e; s = Math.max(s, e); } if (s > 3.5) return 'far'; return Math.max(0, s);
};

// ------------------------------------------------------------------ 聽（mind-talk.js 的 HEAR 叫）
P.hearPlay = function (m, now, alive) {
  const T = this.tm, D = BY[m.play], me = this.look.me; if (!D || !alive) return null; const old = T.play && m.v >= 99 ? null : T.play, role = letter(m, me.id);
  if (m.v >= 99) { if (T.play) this.playEnd(now, T.play.st === 'go' ? 'part' : 'drop'); T.queue = T.queue.filter((q) => q.id !== 'play' && q.id !== 'count'); T.order = null; }      // V0.42：真人喊的一定聽，手上那一套、隊長之前的指令都放下
  if (old && old.by !== m.from) {
    if (old.st === 'go' || old.st === 'count' || old.by !== me.id) { if (role) { this.reply('no', m, now, { why: LINES.WHY_CODE.busy }); return { no: 'busy', news: false }; } return null; }      // 已經在做別的了
    if (old.v > m.v || (old.v === m.v && me.id < m.from)) return { no: 'better', news: false };                                                                                     // 兩個人同時喊：我的比較好，等他聽我的
    this.playEnd(now, 'drop'); T.queue = T.queue.filter((q) => q.id !== 'play'); this.reply('yours', m, now);
  }
  const p = T.play = this.newPlay(D, m.from, m, now); p.sent = now; p.until = now + 4.5; if (!role) return { yes: true, news: false };
  const s = this.playAble(p, now); if (typeof s === 'string') { T.play = null; this.reply('no', m, now, { why: LINES.WHY_CODE[s] }); return { no: s, news: true }; }
  this.reply('can', m, now, { eta: s, num: s > 0.35 ? Math.ceil(s) : 0 }); return { yes: true, news: true };
};
P.hearCan = function (m, now) { const p = this.tm.play; if (p && p.st === 'ask' && p.by === this.look.me.id && letter(p, m.from)) p.yes[m.from] = m.eta || 0; return null; };
P.hearCant = function (m) { const p = this.tm.play; if (p && p.st !== 'go' && p.by === this.look.me.id && m.who === p.by && m.re === CODE.play && letter(p, m.from)) { const l = letter(p, m.from); if (p.D.extra && p.D.extra.indexOf(l) >= 0) { p[l] = 0; if (others(p).length) return; } p.no = m.from; } };      // V0.49：少了這個位置也做得起來的，就少他一個照做
P.hearCount = function (m, now, at) { const p = this.tm.play; if (!p || p.by !== m.from || p.D.code !== m.play || p.st === 'go') return null; p.st = 'count'; p.at = at + (m.eta || 0); p.until = p.at + 2; return { yes: true, news: false }; };
P.hearHalt = function (m, now) { const p = this.tm.play; if (!p || p.D.code !== m.play || !(p.by === m.from || letter(p, m.from))) return null; const was = p.st; this.playEnd(now, was === 'go' ? 'miss' : 'drop'); return { yes: true, news: was === 'go' }; };

// ------------------------------------------------------------------ 照做
P.playPick = function (f, now) {
  const T = this.tm, p = T.play; if (p && p.D.pick && !p.ok) return p.D.pick(this, p, p.role, f, now); if (!p || p.who !== f.id || p.ok) return 0; const q = this.handy(f); return p.role ? 0.15 + 0.5 * q : p.st === 'go' || p.st === 'count' ? 0.2 * q : 0;      // 只輕輕拉一把，而且搆得到才拉：硬要他丟下眼前的人去打別人，轉身就是挨打（V0.35 量過）
};
// 排計畫的時候。f = 現在的對手（可能不是戰術要打的那一個；沒有對手是 null）。回傳 true = 往哪裡走已經決定了
P.playMove = function (f, pl, now) {
  const p = this.tm.play; if (!p || pl.id === 'last' && p.id !== 'stay') return false; const g = this.foes.get(p.who), t = p.D.crowd ? f : g && g.on ? g : null; if (f && t && f !== t && f.d < 80 && p.id !== 'stay' && !(p.D.loose && p.D.loose.indexOf(p.role) >= 0)) return false;      // 別的敵人貼著我：先顧眼前
  const was = pl.id; let r = !!p.D.move && p.D.move(this, p, p.role, t, pl, now);
  // 有位置、要出的招還沒出：先走到打得到、看得到他的地方，不要跑去撿東西
  const R = p.role && p.D.reach && p.D.reach[p.role], N = p.role && p.D.need && p.D.need[p.role];
  if (!r && R && t && !p.key && !(N && N.every((k) => p.shots[k]))) { if (t.d > R - 6 || !t.los) { pl.id = 'flank'; pl.band = null; pl.free = 0.9; pl.sprint = 1; pl.cover = 0; this.goTo(t.x, t.y, now); r = true; } else if (AWAY.has(pl.id) || pl.id === 'gift' || pl.id === 'loot') { pl.id = 'hold'; pl.free = 0; } } if (r || pl.id !== was) this.note1('p_' + p.id); return r;
};
// 正在照戰術打這個人，而且有自己的位置：其他的呼叫、會合先不管
P.playing = function (f) { const p = this.tm.play; return !!(p && p.st === 'go' && p.role && !p.ok && f && p.who === f.id); };      // 做完了（只剩看有沒有效果）就照平常的
// 我這個位置現在該放的招。回傳 true = 這一刻的準心和按鍵給它用了
P.playAct = function (now) {
  const T = this.tm, p = T.play; if (!p || !p.role || !p.D.shot || this.busy || this.muted) return false; const g = this.foes.get(p.who), s = p.D.shot(this, p, p.role, g && g.on ? g : null, now); if (!s) return false;
  const c = this.look.me.c, k = CH.skillOfKind(c, s.kind); if (!k) return false;
  if (c.sets && k.set >= 0 && k.set !== this.set) { if (now > this.setAt + c.sets.swap + 0.05 && !(this.look.me.fl & CFG.FL.SWING) && this.press(IN.SWAP)) this.setAt = now; return false; }      // 先換到那一套
  if (s.prep || this.ready.indexOf(k) < 0) return false;
  this.look2(s.a, s.d, 11); this.intent = null; if (Math.abs(adiff(s.a, this.aim)) - 0.45 > (s.tol || 0.2)) return true;
  if (this.press(k.ult ? IN.ULT : k.aux ? IN.CSKILL : SLOT[k.slot])) { if (!s.more) p.shots[s.kind] = now; } return true;
};
// 留著不放的招、喊停之後收手
P.playCast = function (k, f, now) {
  const T = this.tm, p = T.play; if (T.hushed && now < T.hush && T.hushed.indexOf(k.kind) >= 0) return -0.6; if (p && p.role === 'b' && p.D.leave && p.st !== 'go' && f.id === p.who && about(k).cc >= 0.45) return -9; if (p && p.role && p.D.hold && !p.ok && p.D.hold(this, p, p.role, k, now)) return f.id === p.who && f.hpe < about(k).dmg * 0.8 ? 0 : -9; if (!p || !p.role || !p.D.need) return 0; const l = p.D.need[p.role];      // leave：V0.43 獨舞，控制的招等數到一
  if (!l || l.indexOf(k.kind) < 0 || p.shots[k.kind]) return 0;
  return f.id === p.who && f.hpe < about(k).dmg * 0.8 ? 0 : -9;      // 留著，等數到一；這一招就打得死他的話不用等
};
// 普攻現在可不可以出手（資料的 swing）：1 先不要、2 現在就出、0 照平常。大劍要提早舉，所以要和別人的招對好
P.playSwing = function (f, now) { const p = this.tm.play; return p && p.role && p.D.swing && !p.ok && (p.st !== 'ask' && f.id === p.who || p.D.toss) ? p.D.swing(this, p, p.role, now) : 0; };
// 說好由我拖住對方、別人去搬（搬空）：自己不要跑去撿
P.toHold = function () { const p = this.tm.play; return !!(p && p.st === 'go' && p.D.mode === 'heist' && p.role && p.role !== 'a'); };
P.playSet = function () { const p = this.tm.play; return !!(p && p.role && p.D.need && p.D.need[p.role] && !p.ok); };      // 正在等的那一招在這一套技能組：不要換走
// 講好留給隊友收的人：普攻、會打死他的招都先停。他反過來要打死我、或收的人走遠了就不等了
P.spared = function (f, now) {
  const p = this.tm.play; if (p && p.role && p.st !== 'go' && p.D.quiet && p.D.quiet.indexOf(p.role) >= 0 && now - this.hurtAt > 0.6) return true;      // 還沒數到一：先不要出手
  const s = this.tm.spare; if (!s || s.who !== f.id || now > s.until) return false; const o = this.whereIs(s.by); if (!o || this.hpf < 0.3 || (!(o.c && o.c.pact) && hyp(o.x - f.x, o.y - f.y) > 80)) { this.tm.spare = null; return false; }      // 收的人要就在他旁邊、馬上打得到；射手是從遠處收的
  return f.hpe < (s.hold || 40);
};

// ------------------------------------------------------------------ 戰術資料用得到的小工具
P.whereIs = function (id) { const m = this.look.me; if (id === m.id) return m.alive ? m : null; for (const o of this.knownMates(this.look.now)) if (o.id === id) return o; return null; };
// 我這一招還要幾秒。剛放出去的那一秒，畫面上的冷卻可能還沒開始算（衝刺類是停下來才算）
P.upIn = function (kind) { const k = CH.skillOfKind(this.look.me.c, kind); return k && this.look.now - (this.castAt[k.uid] === undefined ? -9 : this.castAt[k.uid]) < 1.2 ? k.cooldown : k ? this.cdNow(k) : 99; };      // 放陷阱不會有事件（別人會知道那是陷阱），所以看技能列，不看自己記的
P.hostileTo = function (id) { const t = this.look.tracks.get(id); return !!t && this.hostile(t); };
P.isBig = big;
P.shooter = (c) => { if (c) for (const w of c.weapons) { const W = WEAPONS.find((q) => q.id === w); if (W && W.type === 'gun') return true; } return false; };
// 還在成長、吃人頭有好處的角色
P.grower = (c, bits, l) => (!!c.hunger && CH.hungerOfBits(c, bits) < 4) || (!!c.craving && CH.lureOf(l).stage < 3);
// 他（me = 我自己）現在一下就收得掉這個人嗎：溫迪戈一戟（怎麼殺都算吃掉）、魅魔要用主動技能才算數
const TAKE = ['wrath', 'envy', 'kiss', 'pride'];
P.takes = function (o, f, now) {
  const m = o.me ? this.look.me : o, c = m.c, d = hyp(m.x - f.x, m.y - f.y); if (!c) return false;
  if (c.hunger) { const W = WEAPONS.find((q) => q.id === c.weapons[0]); return f.hpe <= W.damage * 1.05 && d < W.range + 8; }
  if (c.craving) for (const k of TAKE) { const K = CH.skillOfKind(c, k), s = K && about(K); if (s && s.dmg >= f.hpe && d < s.max && (o.me ? Mind.usable(c, K, this.look.me.bits, this.look.me.lx, true) && this.upIn(k) < 0.2 : this.mateCd(o, k, now) < 0.2)) return true; }
  return false;
};
P.pactFree = function () { const pt = this.look.hud.pt; return !pt || pt[0] >= 2; };
// 隊友的那一招大概還要幾秒：他說過的最準，不然照看過他放的推算；沒看過就當作好了
P.mateCd = function (o, kind, now) {
  const k = CH.skillOfKind(o.c, kind); if (!k) return 99; if (o.k && !Mind.usable(o.c, k, o.k.bits, o.k.lx, true)) return 99; const at = o.k ? o.k.casts[k.cdUid] : undefined; return at === undefined ? 0 : Math.max(0, at + k.cooldown - now);
};
// 他還沒交、看起來好了的大招（冷卻 12 秒以上、很痛或控制很久）
P.bigOf = function (f, now) { let b = null, s = 0; for (const k of f.t.c.allSkills || []) { if (!k || k.evolved || k.cooldown < 10 || !Mind.usable(f.t.c, k, f.t.bits, f.t.lx, f.t.skin) || this.foeCd(f, k, now) > 0.3) continue; const a = about(k), v = a.dmg + a.cc * 50; if (a.shape !== 'buff' && a.shape !== 'set' && v >= 70 && v > s) { s = v; b = k; } } return b; };
// 結界要放在哪裡：他在圈裡、離邊緣遠一點，別的敵人盡量在圈外
P.sealAt = function (f) {
  const m = this.look.me, k = CH.skillOfKind(m.c, 'kekkai'), o = this.where(f, k.fly * 0.8, { x: 0, y: 0 }); let b = null, bv = -1e9;
  for (let i = 0; i < 9; i++) {
    const a = i * Math.PI / 4, x = o.x + (i ? Math.cos(a) * 48 : 0), y = o.y + (i ? Math.sin(a) * 48 : 0), d = hyp(x - m.x, y - m.y); if (d > k.range) continue; let v = i ? -0.15 : 0;
    for (const g of this.foes.values()) if (g !== f && g.on && !g.t.npc && hyp(g.x - x, g.y - y) < k.radius + 6) v -= 0.5; v += Math.min(0, d - 20) * 0.001; if (v > bv) { bv = v; b = { x, y, d }; }
  }
  if (!b) { const e = Math.min(1, k.range / Math.max(1, hyp(o.x - m.x, o.y - m.y))); b = { x: m.x + (o.x - m.x) * e, y: m.y + (o.y - m.y) * e, d: k.range }; }
  return { a: Math.atan2(b.y - m.y, b.x - m.x), d: hyp(b.x - m.x, b.y - m.y), tol: 0.22 };
};
// 把他往外撞會撞進哪一個自己人的陷阱（要在他後面 20 ~ 90 px）
P.trapFor = function (f) { for (const t of this.look.myTraps) { const d = hyp(t.x - f.x, t.y - f.y); if (t.on && d > 18 && d < 78) return t; } return null; };
P.lined = function (f, p) { return Math.abs(adiff(Math.atan2(p.y - f.y, p.x - f.x), f.ang)) < 0.42; };
/*
 * 附近適合埋伏的地方：從他那裡看不到、離我不遠、走過去不用經過他，而且從轉角走出來到那裡很近（他一轉過來就在打得到的距離）。
 * 只看十六個方向、三個距離，結果記一秒
 */
P.corner = function (f, now) {
  const C = this.memo.corner; if (C && now - C.t < 1 && C.f === f.id) return C.r; const m = this.look.me, map = this.look.map, G = gapsOf(map); let b = null, bv = 0;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, away = -Math.cos(a - f.ang); if (away < -0.35) continue;
    for (const d of [70, 115, 160]) {
      const x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d; if (x < 16 || y < 16 || x > map.PW - 16 || y > map.PH - 16 || G.at(x, y) < 9 || clearLine(map, G, f.x, f.y, x, y)) continue;
      const ux = Math.cos(a), uy = Math.sin(a); let open = 0; for (const s of [-1, 1]) for (const q of [26, 46]) if (clearLine(map, G, f.x, f.y, clamp(x - uy * s * q, 4, map.PW - 4), clamp(y + ux * s * q, 4, map.PH - 4))) { open = Math.max(open, q === 26 ? 1 : 0.6); break; }
      const walk = clearLine(map, G, m.x, m.y, x, y) ? 0 : 0.35, v = 0.4 + open * 0.4 + away * 0.25 - d / 500 - walk; if (v > bv) { bv = v; b = { x, y, q: clamp(v, 0, 1) }; }
    }
  }
  this.memo.corner = { t: now, f: f.id, r: bv > 0.35 ? b : null }; return this.memo.corner.r;
};
// 夾：我該站在他的哪一側。以站正面的人為準，b 走近的那一側、c 走另一側
P.flankOf = function (p, role, f) {
  const a = this.whereIs(p.a), b = this.whereIs(p.b); if (!a || !b) return null; const a0 = Math.atan2(a.y - f.y, a.x - f.x), q = adiff(Math.atan2(b.y - f.y, b.x - f.x), a0), s = (Math.abs(q) < 0.12 ? (p.b % 2 ? 1 : -1) : Math.sign(q)) * (role === 'c' ? -1 : 1), map = this.look.map, G = gapsOf(map);
  for (const [w, r] of [[2, 92], [1.6, 92], [2.4, 80], [1.3, 80]]) { const x = f.x + Math.cos(a0 + s * w) * r, y = f.y + Math.sin(a0 + s * w) * r; if (x > 12 && y > 12 && x < map.PW - 12 && y < map.PH - 12 && G.free(x, y) && clearLine(map, G, f.x, f.y, x, y)) return { x, y }; }
  return null;
};

module.exports = { PLAYS };
