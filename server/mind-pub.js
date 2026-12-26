'use strict';
/*
 * PIXEL ARENA V0.42 - 夢魘的大腦：自由混戰裡聽別人說的公開短句（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 混戰沒有隊友，說的話所有看得到他的人都看得到，沒有約束力，也可能是騙人的。聽到之後看利害：答應、拒絕、或假裝答應。
 *   答應停火    TRUCE 秒內不打他（這段時間不算他是對手；他先動手就作廢）
 *   答應一起打  GANG 秒內不打他，優先打說好的那個人；那個人倒下就結束
 *   假裝答應    嘴上說好，等他放心（TRICK 秒）再動手
 * 信任值 trust[編號]（0 ~ 1，一開始 START）：說好了又打我 −BETRAY、喊「後面有人」但是沒有 −LIE、真的一起打倒了 +KEPT。低於 LOW 就不再答應他，還會優先報仇。
 * 記在這一場裡，倒下不會忘，換場重新計算。
 *
 * 只有沒有隊友的模式才有 this.pb（有隊友的是 null，走 mind-talk.js、mind-order.js）。
 *
 * ---- 給第三批（合作與背叛）的接點 ----
 *   pubSay(哪一種, 對誰)          說一句公開短句（shared/lines.js 裡 pub 的那幾種）      pubDeal(誰, 打誰, 幾秒, 假的嗎)   記下一筆約定（現在只有「答應別人」會用到）
 *   pubWorth(s, who)             答應的好處（正數 = 划算），背叛要不要的好處可以用同一把尺         trustOf(誰)、trustMove(誰, 加減)
 *   this.pb.deals[編號] = { who 說好打誰（0 = 只是停火）, until, fake, t }                       主動提議、目標快死的時候要不要背叛，加在 pubTick
 */
const LINES = require('../shared/lines.js');
const { Mind, hyp, clamp } = require('./mind.js');
const Rivals = require('./playbook-rivals.js');

const P = Mind.prototype, KINDS = LINES.KINDS, CODE = LINES.CODE;
const TRUCE = 5, GANG = 8, TRICK = 1.3, START = 0.6, LOW = 0.3, BETRAY = 0.45, LIE = 0.2, KEPT = 0.1, GRUDGE = 12;
const VEX = 0.6;                // 停火剛開始的這幾秒，已經飛出去的子彈、揮到一半的那一下不算背叛

P.startPub = function () {
  const md = this.look.mode, on = !(md.coop || md.teams || md.story); if (!on) { this.pb = null; return; }
  if (!this.pb || this.pb.round !== this.look.round) this.pb = { round: this.look.round, trust: {}, deals: {}, mad: {}, check: null, back: null, log: [], sayAt: 0 };
  this.pb.check = null;
};
P.trustOf = function (id) { const v = this.pb.trust[id]; return v === undefined ? START : v; };
P.trustMove = function (id, d) { this.pb.trust[id] = clamp(this.trustOf(id) + d, 0, 1); };
P.pubSay = function (id, who) { if (this.hand.say) { this.hand.say({ k: CODE[id], sure: 1, who: who || 0, mx: this.look.me.x, my: this.look.me.y }); this.pubLog('out', id, who || 0, ''); } };
P.pubLog = function (dir, id, who, what) { const L = this.pb.log; L.push({ t: Math.round(this.look.now * 10) / 10, dir, id, who, what }); if (L.length > 20) L.shift(); };
P.pubDeal = function (s, who, sec, fake) { const now = this.look.now; this.pb.deals[s] = { who: who || 0, until: now + (fake ? TRICK : sec), end: now + sec, fake: !!fake, t: now }; this.pickAt = 0; this.planAt = 0; this.intent = null; };
// 現在說好不打他（真的）。假裝答應的那一小段也先不動手
P.truced = function (f, now) { const d = this.pb && this.pb.deals[f.id]; return !!d && now < d.until; };

/*
 * 答應他划不划算。s = 說話的人（看得到的對手），who = 要一起打的人（null = 只是停火）
 *   他快倒了、又打得到：不停火比較好    我快倒了、打不過他：停火很划算    旁邊有第三個人：少一個敵人比較好    要打的人本來就在打、或特別強：一起上比較好
 */
P.pubWorth = function (s, who, now) {
  const mine = this.hpf, his = s.hp / Math.max(1, s.t.max); let v = (this.trustOf(s.id) - 0.5) * 0.9, third = 0;
  for (const g of this.foes.values()) if (g !== s && g.on && g.seen && !g.t.npc && g.d < 260) third++;
  v += clamp((his - mine) * 0.5 + (s.hpe - this.look.me.hp - (this.look.hud.ar || 0)) / 320, -0.35, 0.45); if (third) v += 0.18; if (s === this.T && s.d < 130 && s.hpe < 45 && mine > 0.3) v -= 0.6; if (s !== this.T && this.T && this.T.seen) v += 0.2;
  if (who) { v += who === this.T ? 0.25 : who.d < 220 ? 0.1 : -0.15; const R = Rivals.of(who.t.c); if (R) v += 0.4; if (who.hp / Math.max(1, who.t.max) > his + 0.2) v += 0.1; }
  return v;
};
// 決定：1 答應、0 不要、2 假裝答應（他比較弱、佔得到便宜的時候）
P.pubAnswer = function (s, who, now) {
  if (this.trustOf(s.id) < LOW || now < (this.pb.mad[s.id] || 0)) return 0; const v = this.pubWorth(s, who, now), his = s.hp / Math.max(1, s.t.max), weak = his < 0.45 && this.hpf > his + 0.15 && s.d < 200;
  if (weak && this.rnd() < 0.5) return 2; return v > 0.12 ? 1 : 0;
};

// ------------------------------------------------------------------ 聽
P.pubHear = function (now) {
  const L = this.look, B = this.pb, me = L.me; if (!B) return;
  for (const m of L.mail) {
    const K = KINDS[m.k]; if (!K || !K.pub) continue; const s = this.foes.get(m.from), to = m.who || 0; this.pubLog('in', K.id, m.from, to); if (!me.alive || !s || !s.on) continue;
    const other = () => { let b = null, bd = 1e9; for (const g of this.foes.values()) if (g !== s && g.on && g.seen && !g.t.npc) { const d = hyp(g.x - s.x, g.y - s.y) + g.d; if (d < bd) { bd = d; b = g; } } return b; };
    const deal = (who, sec) => { const a = this.pubAnswer(s, who, now); if (!a) { this.pubSay('nope', s.id); return; } this.pubDeal(s.id, who ? who.id : 0, sec, a === 2); this.pubSay('yes', s.id); if (who && !(a === 2)) this.pubLog('do', 'gang', who.id, ''); };
    if (K.id === 'gang') { if (to === me.id) { delete B.deals[s.id]; B.mad[s.id] = now + 4; this.pickAt = 0; continue; } const w = to && this.foes.get(to); if (w && w.on && w.seen) deal(w, GANG); }      // 叫大家打我：當作他要來了
    else if (K.id === 'with') { if (to && to !== me.id) continue; const w = other(); deal(w && w.d < 300 ? w : null, w ? GANG : TRUCE); }
    else if (K.id === 'truce') { if (to && to !== me.id) continue; deal(null, TRUCE); }
    else if (K.id === 'nope') { if (!to || to === me.id) delete B.deals[s.id]; }
    else if (K.id === 'behind') { if (to && to !== me.id) continue; if (this.trustOf(s.id) >= 0.5 && !B.check && !(s === this.T && s.d < 90)) { B.check = { from: s.id, a: this.aim + Math.PI, t: now, until: now + 0.5 }; } }
    else if (K.id === 'keepoff') { if (to && to !== me.id) continue; if (this.pubWorth(s, null, now) > 0) B.back = { id: s.id, until: now + 3 }; }
    else if (K.id === 'thanks') { if (to === me.id) this.trustMove(s.id, 0.04); }
  }
};

// 每次想的時候（think 叫）：約定到期、假裝答應的時間到了、回頭看過了
P.pubTick = function (now) {
  const B = this.pb; for (const id in B.deals) { const d = B.deals[id], w = d.who && this.look.tracks.get(d.who); if (now > d.end || (w && !w.alive && now > d.t + 0.3)) { if (w && !w.alive && !d.fake) this.trustMove(+id, KEPT); delete B.deals[id]; this.pickAt = 0; } }
  const c = B.check; if (c && now > c.until) {
    let real = false; const m = this.look.me; for (const f of this.foes.values()) if (f.id !== c.from && f.on && now - f.t.t < 1.5 && f.d < 260 && Math.cos(Math.atan2(f.y - m.y, f.x - m.x) - c.a) > 0.2) real = true;
    this.trustMove(c.from, real ? 0.08 : -LIE); B.check = null;
  }
};
// 轉頭看一下背後（act 叫）
P.pubLook = function (now) { const c = this.pb.check; if (c && now < c.until && !this.intent) this.look2(c.a, 150, 5); };
// 有人打了我（learn 看到命中就叫）：說好了還打 = 背叛
P.pubHit = function (e, now) {
  const B = this.pb, a = e[2]; if (e[1] !== this.look.me.id || !a || a === e[1] || !(e[3] > 0)) return; const d = B.deals[a]; if (!d || now - d.t < VEX) return;
  if (!d.fake) { this.trustMove(a, -BETRAY); B.mad[a] = now + GRUDGE; this.pubLog('do', 'betrayed', a, ''); } delete B.deals[a]; this.pickAt = 0; this.planAt = 0;
};
// 挑目標（pick 叫）
P.pubPick = function (f, now) {
  const B = this.pb; let s = 0; for (const id in B.deals) { const d = B.deals[id]; if (d.who === f.id && !d.fake) s += 0.9; } if (now < (B.mad[f.id] || 0)) s += 0.45; const d = B.deals[f.id]; if (d && d.fake && now >= d.until) s += 0.6; if (B.back && B.back.id === f.id && now < B.back.until) s -= 0.4; return s;
};

module.exports = { TRUCE, GANG, TRICK, START, LOW, BETRAY };
