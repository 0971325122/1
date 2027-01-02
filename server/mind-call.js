'use strict';
/*
 * PIXEL ARENA V0.38 - 夢魘的大腦：特殊呼叫（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 每一種呼叫都是「看到什麼 → 喊什麼 → 怎麼做」。喊的字在 shared/lines.js，這裡分成三段：
 *   看到什麼   callTick 裡一段一段的條件。只看自己的眼睛（look、foes）和自己的 HUD；同一件事一個人喊過就不再喊（known／told）
 *   聽到之後   CALL_HEAR：記進 this.tm.alert[哪一種][誰]，或直接改答應過的事；mind-talk.js 的 HEAR 叫
 *   怎麼做     callPlan（排計畫的時候改走位和積極程度）、callPick（挑目標加減分）、boxShy（驚魂夜不撿盒子）、gateStand（守門站哪裡）、apartAt／huddleAt（走位的時候散開、靠近一點）
 *
 * 記著的東西（都在 this.tm，新的一回合清掉；倒下的時候聽來的留著）：
 *   alert   { 種類: { 編號: { t 什麼時候, till 到什麼時候 } } }      feast   每個吸血鬼大概幾層（看他打了多少傷害推算，見 feastOf）
 *   shots   每個魔彈射手射了幾發（看到、聽到槍聲數的）                  lovers  { 隊友: { n 射了幾發, t } }（他自己說的）
 *   ccs     { 隊友: { at 控制技能什麼時候好 } }（他自己說的，比我推算的準）
 *   spare   講好留給誰收 { who, by, until }                           fake    { 編號: true } 走路沒有聲音的人（皮行者）
 *   doubt   { 編號: 什麼時候問的 } 問了還沒回答的隊友                  apart   { until } 散開中
 *
 * 需求寫的呼叫裡，這一版沒有做的（用得到它們的東西遊戲裡還沒有）：偷禮物的「魔人盯上我」「他們家沒人」、大逃殺的「圈縮了」「等他們打完」。
 * ---- 新增一種呼叫要補什麼 ----  shared/lines.js 的 KINDS 最後加一筆 → 這裡 callTick 加「看到什麼」、CALL_HEAR 加「聽到之後」、需要的話 callPlan 加「怎麼做」。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');
const { big } = require('./mind-chain.js');

const FL = CFG.FL, P = Mind.prototype, about = Book.about, CODE = LINES.CODE;
const cc = (k) => about(k).cc >= 0.45;
const AWARE = 6;                // 一個警告記幾秒
const BRIM = 78;                // 血宴大概幾層以上算「快滿了」（90 層滿）
const QUIET = 90;               // 在身邊走了多少 px 一步聲音都沒有，才算「走路沒聲音」（一步 25 ~ 32 px）
const ANSWER = 2;               // 問了之後等幾秒
const level = (t) => CH.hungerOfBits(t.c, t.bits), stage = (t) => CH.lureOf(t.lx).stage;
const eating = (t) => t.act === ACT.GNAW || !!(t.c.devour && (t.bits & 4));
const marks = (fl) => ((fl & FL.CURSE1) ? 1 : 0) + ((fl & FL.CURSE2) ? 2 : 0);

P.startCalls = function (T, fresh) {
  if (!T.alert || fresh) { T.alert = {}; T.feast = {}; T.shots = {}; T.lovers = {}; T.ccs = {}; T.fake = {}; T.doubt = {}; T.known = {}; T.freed = {}; T.ties = {}; }
  T.apart = null; T.sealing = null; T.scat = null; T.trading = null; T.rescue = 0; T.breach = null; T.gate = null; T.pin = null; T.ccAt = 0; T.born = this.look.now;
};
// 量每一種呼叫各有多少用的時候，可以關掉其中幾種的「怎麼做」
P.heeds = function (kind) { const D = this.tm.deaf; return !D || !D.has(kind); };
P.warned = function (kind, who, now) { if (!this.heeds(kind)) return false; const a = this.tm.alert[kind], q = a && a[who]; return !!q && now < q.till; };
P.alertOf = function (kind, who, now, life) { const a = this.tm.alert[kind] || (this.tm.alert[kind] = {}); a[who] = { t: now, till: now + (life || AWARE) }; };
// 喊一種警告：我知道、隊友也喊過的就不用再喊。n = 這件事現在到第幾級（等級、階段…升了才再喊一次）
P.callOut = function (id, who, o, now, gap, n, life) {
  const T = this.tm, key = id + ':' + who, q = T.known[key]; if (q && now - q.t < gap && !(n !== undefined && n > q.n)) return false; const f = who && this.foes.get(who), x = o.x === undefined && f ? f.x : o.x, y = o.y === undefined && f ? f.y : o.y;
  const w = (T.noRole ? 0.3 : 0.45) * this.before(x || this.look.me.x, y || this.look.me.y, now); if (o.sure !== 0 && w && !o.self) { if (!q || !q.seen || now - q.seen > 3) { T.known[key] = { t: q ? q.t : -1e9, n: q ? q.n : -1, seen: now }; return false; } if (now - q.seen < w) return false; }      // 編號小的隊友也看得到：讓他先說
  delete o.self; o.who = who || 0; o.x = x; o.y = y; if (!this.say(id, o, now, 1)) return false; T.known[key] = { t: now, n: n === undefined ? 0 : n, seen: 0 }; this.alertOf(id, who, now, life); return true;
};

// ------------------------------------------------------------------ 每次收到新的事件：數血宴、數子彈
P.callLearn = function (e, now) {
  const T = this.tm; if (!T.on || !T.deal) return; if (e[0] === 'cs' && this.roleOn()) this.foilLearn(e, now);
  if (e[0] === 'hit') { const t = this.look.tracks.get(e[2]); if (e[3] > 0 && t && t.c && t.c.passive && t.c.passive.kind === 'bloodfeast' && e[1] !== e[2]) T.feast[e[2]] = (T.feast[e[2]] || 0) + e[3] / 10 * ((t.fl & FL.FRENZY) ? 2 : 1); }
  else if (e[0] === 'hxf') T.shots[e[1]] = (T.shots[e[1]] || 0) + 1;
  else if (e[0] === 'die') { delete T.fan[e[1]]; delete T.peak[e[1]]; delete T.feast[e[1]]; delete T.shots[e[1]]; delete T.freed[e[1]]; delete T.lovers[e[1]]; delete T.ccs[e[1]]; for (const k in T.alert) delete T.alert[k][e[1]]; for (const k in T.known) if (k.endsWith(':' + e[1])) delete T.known[k]; const L = T.lovers; for (const k in L) if (L[k].by === e[1]) delete L[k]; }
  else if (e[0] === 'cs' && e[2] === 1) { const t = this.look.tracks.get(e[1]); if (t && t.c && t.c.pact) T.freed[e[1]] = true; }      // 放得出技能 = 契約已經解除
};
// 這個吸血鬼現在大概幾層：看得到的樣子（15、35、60 層各有不同）是下限，加上看到他打出去的傷害
P.feastOf = function (t) {
  const b = t.bits, F = this.tm.feast; if (b & 8) return 100; const lo = b & 4 ? 60 : b & 2 ? 35 : b & 1 ? 15 : 0, hi = b & 4 ? 89 : b & 2 ? 59 : b & 1 ? 34 : 14; return (F[t.id] = clamp(F[t.id] || 0, lo, hi));
};

// ------------------------------------------------------------------ 看到什麼 → 喊什麼
P.callTick = function (now, mates) {
  const T = this.tm, L = this.look, m = L.me, md = L.mode, h = L.hud, f = this.T, on = !!f && f.on && f.seen; let any = false; if (T.noCall) return;
  for (const g of this.near) {
    if (!g.seen || g.t.npc) continue; const t = g.t, c = t.c; any = true;
    if (c.hunger && level(t) >= 2) this.callOut('grown', g.id, {}, now, 40, level(t), 40);
    if (c.devour && eating(t)) this.callOut('eating', g.id, {}, now, 3, undefined, 1.6);
    if (c.passive && c.passive.kind === 'bloodfeast' && !CH.ultUnlocked(c, t.bits)) { const n = this.feastOf(t); if (n >= BRIM) this.callOut('brim', g.id, { sure: now - t.since > 6 ? 1 : 0 }, now, 14, undefined, 10); }      // 一直看著他數出來的才算「看到」
    if (c.mount && CH.mountedOfBits(t.bits) && g.d < 330) this.callOut('horse', g.id, {}, now, 7, undefined, 4);
    if (c.craving && stage(t) >= 2) this.callOut('changed', g.id, {}, now, 60, stage(t), 60);
    if (c.pact && !T.freed[g.id] && (T.shots[g.id] || 0) >= 6 && !h.lf) this.callOut('dry', g.id, { sure: 0 }, now, 20, undefined, 12);      // 照槍聲數的：可能漏了一兩發
    if (c.offering && CH.setOfBits(c, t.bits) === 1 && g.d < 260 && this.foeCdOf(g, 'sanzen') < 0.5 && t.act !== ACT.SANZEN) this.callOut('ara', g.id, {}, now, 45, undefined, 8);
    if (t.act === ACT.SANZEN) this.callOut('world', g.id, {}, now, 12, undefined, 6.5);
    if (c.mask && CH.lureOf(t.lx).scar) this.callOut('quick', g.id, {}, now, 600, undefined, 4.5);      // V0.43：面具碎了（每條命喊一次，他倒下就忘掉）
    if (CH.lureOf(t.lx).champ) { this.callOut('champ', g.id, {}, now, 12, undefined, 5); if (g.d < 200) T.apart = { until: now + 0.6, x: g.x, y: g.y }; }      // V0.45：全員先散開
    if (c.war && t.act === ACT.BURY && g.d < 300) this.callOut('wedged', g.id, {}, now, 9, undefined, 1.6);      // V0.50（怎麼打在 mind-maul.js）
    if (c.war && CH.warOfBits(c, t.bits) >= 3) this.callOut('rage', g.id, {}, now, 20, CH.warOfBits(c, t.bits), 8);
    if (c.ties && this.near.some((q) => q !== g && !q.t.npc)) this.callOut('seer', g.id, {}, now, 30, undefined, 20);
    if (t.walked > QUIET && !t.steps && !c.silent && !T.fake[g.id]) { T.fake[g.id] = true; this.callOut('silent', g.id, { sure: 0, self: 1 }, now, 30, undefined, 20); }      // 敵人那邊的人不會回答：直接當成皮行者
  }
  // 看起來是自己人、走路卻沒有聲音：問他一句，兩秒沒有回答就當成皮行者
  for (const o of mates) if (o.k && o.seen) {
    const id = o.id; if (o.k.walked > QUIET && !o.k.steps && !(o.c && o.c.silent) && !T.doubt[id] && !T.fake[id]) { if (this.say('silent', { who: id, x: o.x, y: o.y }, now, 4)) T.doubt[id] = now; }
    if (T.doubt[id] > 0 && now - T.doubt[id] > ANSWER + 0.5) { T.fake[id] = true; T.at = -1; this.callOut('silent', id, { sure: 0, self: 1, x: o.x, y: o.y }, now, 30); }
  }
  if (marks(m.fl) >= 3) { const g = this.near.find((q) => q.t.c.curse); this.callOut('marked', g ? g.id : 0, { x: m.x, y: m.y, self: 1 }, now, 7, undefined, 5); }
  if (h.lf) { const n = h.lf[0], left = Math.max(0, h.lf[1] - n), g = [...L.tracks.values()].find((t) => t.c && t.c.pact && this.hostile(t)), q = T.known.lover; if (left > 0 && (!q || q.n !== n) && this.teamSize(now)) { if (this.say('lover', { who: g ? g.id : 0, num: left, x: m.x, y: m.y }, now, 0.5)) T.known.lover = { n, t: now }; } if (!left) this.callOut('dry', g ? g.id : 0, { self: 1, x: m.x, y: m.y }, now, 15, undefined, 15); }
  if (L.night) this.callOut('flues', L.night.o, { x: m.x, y: m.y }, now, 12, undefined, Math.max(1, L.night.left));

  // ---- 自己人 ----
  if (on && !f.t.npc) {
    const close = mates.filter((o) => hyp(o.x - f.x, o.y - f.y) < 280);
    if (close.length && f.still < 0.2 && f.d < 220 && now > T.ccAt && this.ccOf({ me: true }, now) <= 0 && !close.some((o) => this.ccOf(o, now) > 0) && close.some((o) => !(T.ccs[o.id] && now - T.ccs[o.id].t < 15))) { T.ccAt = now + 24; this.say('askcc', { who: f.id, x: f.x, y: f.y }, now, 20); }
    // 讓我收：吃得到好處的人、或要親手殺死愛人的射手
    const pt = h.pt, need = pt && pt[0] === 1 && pt[2] === f.id && pt[1] < 6, reach = this.arm.gun ? this.arm.R : this.arm.R + 26;
    if ((need ? f.hpe < 95 : this.grower(m.c, m.bits, m.lx) && this.takes({ me: true }, f, now)) && this.hpf > 0.25 && close.length && !(T.spare && T.spare.who === f.id)) this.say('mine', { who: f.id, x: f.x, y: f.y }, now, 5);
    if (this.plan.id === 'last' && f.hpe < 85 && close.length && !T.trading) { T.trading = f.id; this.say('trade', { who: f.id, x: f.x, y: f.y }, now, 8); }
  }
  if ((this.plan.id === 'last' || this.plan.id === 'deny') && this.hpf < 0.3 && on) { let e = 99; for (const o of mates) e = Math.min(e, Math.max(0, hyp(o.x - m.x, o.y - m.y) - 90) / 100); let ask = false; for (const id in T.coming) if (T.coming[id] > now) ask = true; if (e > 2.6 && (ask || now - (T.said['help' + f.id] || -99) < 4)) this.say('leave', { who: f.id, x: m.x, y: m.y }, now, 8); }
  if (this.plan.id !== 'last') T.trading = null;
  for (const o of mates) if (o.c && o.c.ties && o.seen && !L.lines.some((q) => q.o === o.id && q.q === m.id && q.left > 2)) {
    let low = this.hpf < 0.6; for (const q of mates) if (q.id !== o.id && q.hpf < this.hpf) low = false; const ult = on && this.ready.some((k) => big(k) && k.cooldown >= 20); if ((low || ult) && hyp(o.x - m.x, o.y - m.y) < 270) this.say('tieme', { who: o.id, x: m.x, y: m.y, num: low ? 1 : 2 }, now, 14);
  }
  if (on && CH.skillOfKind(m.c, 'kekkai') && !f.t.npc && this.mineCd('kekkai') < 1 && f.d > 205 && f.d < 330 && !f.t.c.boss && !T.play && mates.some((o) => hyp(o.x - f.x, o.y - f.y) < 200)) { if (this.say('seal', { who: f.id, x: f.x, y: f.y }, now, 9)) T.sealing = { by: m.id, who: f.id, until: now + 3 }; }

  // ---- 模式 ----
  if (md.boss && L.boss) {
    for (const g of this.near) if (g.t.npc && g.wind && g.wind.at - now > 0.7 && (g.wind.s.dmg >= 60 || g.wind.s.r >= 80)) this.callOut('bigmove', g.id, {}, now, 4, undefined, 3);
    for (const d of this.dangers) if (d.at - now > 0.45 && (d.r >= 70 || d.len >= 150) && hyp(d.x - m.x, d.y - m.y) < 260) { this.callOut('bigmove', L.boss[2], { x: d.x, y: d.y }, now, 4, undefined, 3); break; }
    const held = L.boss[8]; if (held && held !== m.id && this.hpf > 0.3 && !T.rescue) { const t = L.tracks.get(held), q = T.heard[held], him = t && now - t.t < 3 ? t : q && now - q.t < 6 ? q : null; let k = him ? 0 : 1; if (!him) { for (const id in T.heard) if (+id < m.id && +id !== held && L.roster[id]) k++; } else for (const o of mates) if (o.id !== held && o.hpf > 0.35 && hyp(o.x - him.x, o.y - him.y) + (o.id < m.id ? -25 : 25) < hyp(m.x - him.x, m.y - him.y)) k++; if (!T.heldAt || T.heldWho !== held) { T.heldAt = now; T.heldWho = held; } if (now >= T.heldAt + k * (T.noRole ? 0.45 : 0.65) && this.say('rescue', { who: held, x: (him || m).x, y: (him || m).y }, now, 5)) T.rescue = m.id; }
    if (!held) { T.rescue = 0; T.heldAt = 0; }
    if (L.boss[7] === 1 && L.boss[0] === 3 && !T.known.onelife) { let k = 0; for (const id in T.heard) if (+id < m.id && L.roster[id]) k++; if (now - (T.oneAt || (T.oneAt = now)) >= 1.3 * k) { T.known.onelife = { t: now, n: 0 }; this.say('onelife', { x: m.x, y: m.y }, now, 60); } }
  } else if (md.coop) {
    // 後面破了：我正對著一邊打，另一邊又來了一群，那裡沒有隊友
    if (on && this.near.length >= 3) { let n = 0, x = 0, y = 0; for (const g of this.near) if (g.seen && g.d < 170 && Math.abs(adiff(g.ang, f.ang)) > 1.9) { n++; x += g.x; y += g.y; } if (n >= 2) { x /= n; y /= n; if (!mates.some((o) => hyp(o.x - x, o.y - y) < 85)) if (this.say('breach', { who: 0, x, y, n }, now, 9)) T.breach = { x, y, until: now + 4, by: m.id }; } }
    if (!on && L.wave && !any) this.gateTick(now, mates);
  }
  if (md.heist) { const w = this.load(), H = this.heist(); if (H && w.n >= 3) { const home = this.homeSpot(H); let foe = w.pts >= 5; for (const g of this.foes.values()) if (g.t.alive && now - g.t.t < 4 && hyp(g.t.x - m.x, g.t.y - m.y) < 360) foe = true; for (const id in T.intel) { const q = T.intel[id]; if (q.who && now - q.t < 4 && hyp(q.x - m.x, q.y - m.y) < 360) foe = true; } if (home.d > 200 && foe) this.say('full', { who: 0, x: m.x, y: m.y }, now, 12); } }
  if (mates.some((o) => o.seen && Mind.hefty(o.c))) this.pinTick(now);      // V0.45
  this.scatterTick(now, mates); this.mothTick(now, mates); this.roseTick(now); this.houndTick(now);      // mothTick：V0.51；houndTick：V0.64
};

/*
 * 散：範圍大招的圈已經看得到（或 Boss 正在蓄大招），而且我和隊友都在裡面或旁邊——馬上喊、馬上各走各的，不用問也不用倒數。
 * 走出圈本來就是走位的事（mind-move.js 的 judge 看得到圈就會走），這裡多的是：提早通知看不到的人、大家不要往同一邊擠
 */
P.scatterTick = function (now, mates) {
  const T = this.tm, m = this.look.me, S = T.scat;
  if (S) { if (!S.ok && now > S.at - 0.04) { let n = hyp(m.x - S.x, m.y - S.y) < S.r ? 1 : 0, all = 1; for (const o of mates) if (o.seen && S.ids.indexOf(o.id) >= 0) { all++; if (hyp(o.x - S.x, o.y - S.y) < S.r) n++; } S.ok = true; if (n <= all * 0.25) { this.mark('scatter', 'done'); S.done = true; } } if (now > S.at + 1.2) { if (S.done && !S.ids.some((id) => T.fell[id] > S.t)) this.mark('scatter', 'win'); T.scat = null; } return; }
  if (T.noPlay && T.noPlay.has('scatter')) return; let z = null; const run = Math.max(60, this.spd * 1.3), see = (x, y, r, at) => { const d = hyp(x - m.x, y - m.y); if (r >= 58 && at - now > 0.35 && at - now < 3 && d < r + 24 && (r - d) / run < at - now + 0.15 && (!z || r > z.r)) z = { x, y, r, at }; };      // 跑不出去的（太大、太快）喊了也沒有用
  for (const d of this.dangers) if (d.k === 'circle' && !d.who) see(d.x, d.y, d.r, d.at); for (const g of this.near) if (g.wind && g.wind.s.shape === 'self') see(g.x, g.y, g.wind.s.r, g.wind.at);
  for (const h of this.look.haz) if (!h.mine && !(h.o && this.ally(h.o))) { if (h.k === 'world' && now - h.born < 0.45) see(h.x, h.y, h.r, h.born + 0.85); else if (h.k === 'pour' && h.from > now) see(h.x, h.y, h.r, h.from); else if (h.k === 'ward' && !h.up) see(h.x, h.y, h.r, now + 0.4); }
  if (!z) { T.scatFrom = 0; return; } if (!T.scatFrom) T.scatFrom = now; if (now - T.scatFrom < 0.24 * this.before(z.x, z.y, now) && z.at - now > 0.6) return;      // 編號小的先喊，不要大家一起喊
  const ids = mates.filter((o) => o.seen && hyp(o.x - z.x, o.y - z.y) < z.r + 24).map((o) => o.id); if (!ids.length || now - (T.scatAt || -9) < 5) return; T.scatAt = now;
  if (!this.say('scatter', { who: 0, x: z.x, y: z.y, tx: Math.round(z.r), eta: z.at - now }, now, 3)) return; this.sayOut(now); T.apart = { until: z.at + 0.1, x: z.x, y: z.y, r: z.r }; T.scat = { t: now, at: z.at, x: z.x, y: z.y, r: z.r, ids, ok: false, done: false }; this.mark('scatter', 'ask'); this.mark('scatter', 'go');
};
// 我守門（喪屍）：下一波還沒來的時候，最耐打的人站到比較空曠的那一邊，擋在大家和喪屍會來的方向中間
P.gateTick = function (now, mates) {
  const T = this.tm, m = this.look.me, L = this.look; if (now - T.born < 1.2 || (T.gate && now < T.gate.until)) return; if (L.wave[1] !== 0 && this.near.length) return;
  const near = mates.filter((o) => hyp(o.x - m.x, o.y - m.y) < 170); if (!near.length) return; const tough = (c, hpf) => c.stats.hp * hpf + (c.resist ? 40 : 0); if (this.hpf < 0.5 || near.some((o) => o.c && (T.heard[o.id] || now - (T.since || (T.since = now)) < 8) && tough(o.c, o.hpf) > tough(m.c, this.hpf))) return;
  let lead = null; for (const o of near) if (!lead || o.id < lead.id) lead = o; const open = Mind.spacious(L.map); let b = 0, bv = -1; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, x = lead.x + Math.cos(a) * 110, y = lead.y + Math.sin(a) * 110; if (x < 10 || y < 10 || x > L.map.PW - 10 || y > L.map.PH - 10) continue; const v = open(x, y) + open(lead.x + Math.cos(a) * 60, lead.y + Math.sin(a) * 60); if (v > bv) { bv = v; b = a; } }
  T.gate = { by: m.id, lead: lead.id, a: b, until: now + 9 }; this.say('gate', { x: lead.x + Math.cos(b) * 52, y: lead.y + Math.sin(b) * 52 }, now, 25);
};

// 說了我守門：站到大家和空曠的那一邊中間，等喪屍來
P.gateStand = function (now, pl) {
  const G = this.tm.gate, m = this.look.me; if (!G || G.by !== m.id || now > G.until) return false; const o = this.whereIs(G.lead); if (!o) return false;
  const x = clamp(o.x + Math.cos(G.a) * 52, 14, this.look.map.PW - 14), y = clamp(o.y + Math.sin(G.a) * 52, 14, this.look.map.PH - 14); pl.id = 'escort'; this.way('escort', 0.6, 0.2, 'pack'); if (hyp(x - m.x, y - m.y) < 14) { pl.sprint = 0; pl.free = 0; this.path = null; return true; } pl.sprint = 0.5; this.goTo(x, y, now); return true;
};

// 我最快的那一招控制還要幾秒（沒有、或現在放不出來 = 99）
P.ccLeft = function () { const m = this.look.me, c = m.c; let b = 99; if (this.muted) return b; for (const k of c.allSkills || []) if (k && !k.evolved && cc(k) && Mind.usable(c, k, m.bits, m.lx, true)) b = Math.min(b, k.ult ? this.look.hud.uc || 0 : this.upIn(k.kind)); return b; };

// ------------------------------------------------------------------ 聽到之後
const close = (M, id) => M.near.some((f) => f.id === id && f.d < 300);      // 說的人就在我附近才算新情況：遠處的事記著就好，不用每聽一句就把打算重想一遍
const warn = (kind, life) => (M, m, now) => { const T = M.tm; T.known[kind + ':' + (m.who || 0)] = { t: now, n: 9, seen: 0 }; if (kind === 'grown' || kind === 'changed') T.known[kind + ':' + m.who].n = 2; M.alertOf(kind, m.who || 0, now, life); if (m.who) T.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: now - 0.2, own: false, sure: !!m.sure, from: m.from, bag: m.bag || 0 }; return { yes: true, news: close(M, m.who) }; };
const CALL_HEAR = {
  grown: warn('grown', 40), eating: warn('eating', 1.6), brim: warn('brim', 10), horse: warn('horse', 4), changed: warn('changed', 60), ara: warn('ara', 8), world: warn('world', 6), seer: warn('seer', 20), quick: warn('quick', 4.5), champ: warn('champ', 5), wedged: warn('wedged', 1.6), rage: warn('rage', 8), hush: warn('hush', 2), ripe: warn('ripe', 4), jeer: () => null,      // jeer：女妖罵人，聽聽就好（V0.51）
  swarm(M, m, now) { M.tm.apart = { until: now + 1.6, x: m.x, y: m.y, r: 90 }; return { yes: true, news: false }; },
  // V0.64（獵犬）：請上車——血少、離得近、上得去的人去車尾上車；已抵達、少一名只是讓大家知道；目標已標定 = 那個人現在隔著煙也看得到
  aboard(M, m, now, at, alive) { if (!alive) return null; return M.boardHear(m, now) ? { yes: true, news: true } : { yes: true, news: false }; },
  arrived: () => ({ yes: true, news: false }), onedown: () => ({ yes: true, news: false }),
  tagged(M, m, now, at) { if (m.who) M.tm.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: at, own: false, sure: true, from: m.from, bag: 0 }; return { yes: true, news: false }; },
  pinned(M, m, now, at, alive) { if (!alive) return null; M.tm.pin = { who: m.who, by: m.from, until: now + 1.6 }; return { yes: true, news: !!Mind.hefty(M.look.me.c) }; },      // V0.45：只有拿大劍的人要馬上重想
  toss: () => ({ yes: true, news: false }),      // 要不要答應在 mind-heft.js 的 tossReply
  flues(M, m, now) { M.tm.known['flues:' + m.who] = { t: now, n: 0, seen: 0 }; M.alertOf('flues', m.who, now, 7); return { yes: true, news: true }; },
  dry(M, m, now) { M.alertOf('dry', m.who, now, 15); M.tm.known['dry:' + m.who] = { t: now, n: 0, seen: 0 }; return { yes: true, news: close(M, m.who) }; },
  marked(M, m, now) { M.alertOf('marked', m.from, now, 5); M.tm.pressed = { who: m.who, until: now + 5 }; return { yes: true, news: true }; },
  lover(M, m, now) { M.tm.lovers[m.from] = { n: m.num || 0, by: m.who || 0, t: now }; return { yes: true, news: true }; },
  silent(M, m, now, at, alive) {
    const T = M.tm; if (m.who === M.look.me.id && m.sure) { if (alive) M.reply('ok', m, now); return { yes: true, news: false }; }      // 問我的：馬上回一句
    if (!m.sure) { T.fake[m.who] = true; T.known['silent:' + m.who] = { t: now, n: 0, seen: 0 }; T.at = -1; return { yes: true, news: true }; } T.doubt[m.who] = T.doubt[m.who] || now; return null;
  },
  askcc(M, m, now, at, alive) { if (!alive) return null; const b = M.ccLeft(); if (b > 15) M.reply('nocc', m, now); else M.reply('havecc', m, now, { num: b < 0.4 ? 0 : Math.ceil(b), eta: b }); return { yes: true, news: false }; },
  havecc(M, m, now) { M.tm.ccs[m.from] = { t: now, at: now + (m.eta || 0) }; return null; },
  nocc(M, m, now) { M.tm.ccs[m.from] = { t: now, at: now + 20 }; return null; },
  mine(M, m, now, at, alive) { const T = M.tm; if (!M.heeds('mine') || !alive || M.hpf < 0.3) return alive ? { no: 'hp', news: false } : null; const f = M.foes.get(m.who); if (f && f.on && f.d < 60 && f.chase && f.hpe < 14) return { no: 'better', news: false }; T.spare = { who: m.who, by: m.from, until: now + (M.look.roster[m.from] && M.look.roster[m.from].c && M.look.roster[m.from].c.pact ? 1.8 : 1.1) }; return { yes: true, news: true }; },
  trade(M, m, now, at, alive) { if (!alive) return null; M.alertOf('trade', m.who, now, 3); return { yes: true, news: close(M, m.who) }; },
  leave(M, m, now) { const T = M.tm; delete T.calls[m.from]; if (T.duty && T.duty.who === m.from) T.duty = null; if (T.cover && T.cover.who === m.from) T.cover = null; T.later = T.later.filter((q) => !(q.m.from === m.from && q.m.k === CODE.help)); return { yes: true, news: true }; },
  tieme(M, m, now) { if (m.who !== M.look.me.id) return null; M.tm.ties[m.from] = { t: now, w: m.num === 1 ? 1 : 0.6 }; return { yes: true, news: false }; },
  seal(M, m, now, at, alive) { if (!alive) return null; M.tm.sealing = { by: m.from, who: m.who, until: now + 3 }; return { yes: true, news: true }; },
  bigmove(M, m, now) { M.tm.known['bigmove:' + m.who] = { t: now, n: 0, seen: 0 }; M.tm.apart = { until: now + 1.6, x: m.x, y: m.y }; return { yes: true, news: true }; },
  scatter(M, m, now) { M.tm.scatAt = now; M.tm.apart = { until: now + clamp(m.eta || 1, 0.3, 3), x: m.x, y: m.y, r: m.tx || 0 }; return { yes: true, news: true }; },
  rescue(M, m, now) { M.tm.rescue = m.from; M.alertOf('rescue', m.who, now, 6); return { yes: true, news: true }; },
  onelife(M, m, now) { M.tm.queue = M.tm.queue.filter((q) => q.id !== 'onelife'); M.tm.known.onelife = { t: now, n: 0 }; return { yes: true, news: true }; },
  breach(M, m, now, at, alive) { if (!alive) return null; const T = M.tm, me = M.look.me; T.breach = { x: m.x, y: m.y, until: now + 4, by: m.from }; let near = true; for (const o of M.knownMates(now)) if (hyp(o.x - m.x, o.y - m.y) + 20 < hyp(me.x - m.x, me.y - m.y) && o.hpf > 0.4) near = false; T.breach.mine = near; return { yes: near, news: near }; },      // 最近的那個人轉過去
  gate(M, m, now) { M.tm.gate = { by: m.from, until: now + 9, x: m.x, y: m.y }; return { yes: true, news: false }; },
  full(M, m, now, at, alive) {
    if (!alive || !M.heist()) return null; const w = M.load(), me = M.look.me, d = hyp(m.x - me.x, m.y - me.y), s = d / Math.max(60, M.spd * 1.25); if (w.n) return { no: 'gift', news: false }; if (s > 2.2) return { no: 'far', news: false }; if (M.hpf < 0.4) return { no: 'hp', news: false };
    if (M.stake('aid', m.pts || 3, d) < M.goalNow(now)) return { no: 'goal', news: false }; if (M.tm.later.some((q) => q.m.k === CODE.full)) return null; M.tm.later.push({ at: now + s * 0.25, m, eta: s }); return { yes: true, news: true };
  }
};
P.callHear = function (id, m, now, at, alive) { const h = CALL_HEAR[id] || require('./mind-foil.js').FOIL_HEAR[id] || require('./mind-opera.js').OPERA_HEAR[id] || require('./mind-tokyo.js').TOKYO_HEAR[id] || require('./mind-trench.js').WAR_HEAR[id], b = h ? undefined : this.bandHear(id, m, now, at, alive); return h ? h(this, m, now, at, alive) : b === undefined ? null : b; };

// ------------------------------------------------------------------ 怎麼做
P.callPick = function (f, now) {
  const T = this.tm; let s = 0; const t = f.t; if (T.noCall) return 0; if (this.look.war) s += this.warPick(f, now); if (T.fake[f.id] && this.heeds('silent')) s += 0.15; if (this.warned('eating', f.id, now) || (t.c.devour && eating(t) && this.heeds('eating'))) s += f.d < 150 ? 0.35 : 0;
  if (this.warned('trade', f.id, now) && f.d < 220) s += 0.4; if (this.warned('dry', f.id, now)) s += 0.45; if (this.warned('seer', f.id, now) || t.c.ties && this.heeds('seer')) s += f.d < 260 ? 0.2 : 0; if (this.warned('changed', f.id, now)) s += 0.15;
  if (T.pressed && this.heeds('marked') && now < T.pressed.until && T.pressed.who === f.id) s += 0.35; if (this.heeds('lover')) for (const id in T.lovers) { const q = T.lovers[id]; if (now - q.t < 30 && (q.by === f.id || (!q.by && t.c.pact))) { s += 0.25; break; } }
  if (T.breach && T.breach.mine && now < T.breach.until && hyp(f.x - T.breach.x, f.y - T.breach.y) < 75) s += 0.6; return s;
};
// 排計畫的時候。回傳 true = 往哪裡走已經決定了
P.callPlan = function (f, pl, now) {
  const T = this.tm, C = this.ch, m = this.look.me, t = f.t, c = t.c, S = C.s; if (T.noCall || pl.id === 'last' || pl.id === 'deny' || pl.id === 'cut') return false; const kill = C.kill, R = f.arm.gun ? 0 : f.arm.R;
  const off = (id, lo, hi, why) => { pl.id = id; pl.band = [lo, hi]; pl.wB = 0.42; pl.wG *= 0.55; pl.sprint = 1; this.note1(why); if (f.d < lo - 14) this.flee(f, now, 0.45); return false; };
  const go = (why) => { pl.id = 'strike'; pl.wG *= 1.3; pl.wR *= 0.88; pl.sprint = 1; pl.cover = 0; if (!this.arm.gun) pl.band = [this.arm.R * 0.35, this.arm.R - 5]; this.note1(why); return false; };
  if (T.rescue && this.look.boss && t.c.boss) return go('mate');                                                            // 救被抓住的隊友：打掉他一截血就會放人
  if (t.act === ACT.SANZEN && this.heeds('world')) { const k = CH.skillOfKind(c, 'sanzen'), t0 = t.act0[ACT.SANZEN] || now, left = t0 + k.total - now; if (CH.lureOf(m.lx).bound) return false; return left > 0.25 ? off('hold', k.radius + 18, k.radius + 70, 'dance') : go('open'); }      // 外面的人不進去，等她收招的那一刻一起上
  if (kill) return false;
  if (marks(m.fl) >= 3 && this.heeds('marked')) { const g = this.near.find((q) => q.t.c.curse); if (g === f) { pl.cover = 0.9; return off('kite', 235, 330, 'seal3'); } }
  if (c.devour && eating(t) && this.heeds('eating') && (this.arm.gun ? f.d < this.arm.R : f.d < 130) && S.theirs < S.ours + 0.9) return go('free');
  if (c.hunger && level(t) >= 2 && !m.c.hunger && (this.warned('grown', f.id, now)) && (S.ours < 1.3 || this.hpf < 0.45) && C.r1 < 1.3) return off('kite', R + 44, R + 150, S.ours < 1.3 ? 'lone' : 'hp');
  if (this.warned('brim', f.id, now) && !(t.bits & 8)) { if (S.ours > S.theirs + 0.3 && C.r > 1) return go('more'); if (S.ours < S.theirs && C.r < 0.9 && !this.arm.gun) { pl.cover = 0.6; return off('kite', 200, 290, 'ebb'); } }
  if (this.warned('quick', f.id, now)) return off('kite', R + 44, R + 150, 'quick');                                    // V0.43：他剛變快，先不要貼著他
  if (CH.lureOf(t.lx).champ && this.heeds('champ')) return off('kite', R + 50, R + 160, 'champ');                        // V0.45：勇士歌利亞只有 5.5 秒，先散開
  if (c.mount && CH.mountedOfBits(t.bits) && this.heeds('horse')) { this.brace = 0; T.apart = { until: now + 0.5, x: f.x, y: f.y }; }
  if (this.warned('dry', f.id, now) && c.pact && S.theirs < S.ours + 0.6) return go('call');
  // 遠程的人離她遠一點打：魅魔第二階段打得遠、會瞬間貼上來；荒魂的巫女腳下隨時會展開神龕（半徑 120 px）
  if (this.arm.gun && pl.band) { const far = this.warned('changed', f.id, now) ? 100 : this.warned('ara', f.id, now) && this.foeCdOf(f, 'sanzen') < 1 ? 130 : 0; if (far > pl.band[0] && this.arm.R > far + 40) { pl.band = [far, Math.max(pl.band[1], far + 45)]; this.note1('call'); } }
  if (this.warned('trade', f.id, now) && f.d < 200 && (C.r > 0.7 || S.ours >= S.theirs)) return go('call');
  const q = T.sealing; if (q && this.heeds('seal') && q.who === f.id && now < q.until && q.by !== m.id) { const a = this.whereIs(q.by); if (a) { const e = Math.max(1, hyp(a.x - f.x, a.y - f.y)), x = f.x + (f.x - a.x) / e * 78, y = f.y + (f.y - a.y) / e * 78, M = this.look.map; if (e > 200 && f.d < 220 && x > 12 && y > 12 && x < M.PW - 12 && y < M.PH - 12 && !M.circleBlocked(x, y, 9)) { pl.id = 'flank'; pl.free = 1; pl.wR *= 0.65; pl.sprint = 1; pl.band = null; this.goTo(x, y, now); this.note1('call'); return true; } } }      // 站到他的另一邊，把他往巫女那裡趕
  return false;
};
// 這個做法真正的原因（思維鏈寫的就是它；之後計畫又被改掉的話就不算）
P.note1 = function (why, id) { this.ch.said = { why, id: id || this.plan.id }; };
// 分開走：散開中、或騎馬的人衝過來的時候，離隊友遠一點的走法加一點分（mind-move.js 的 judge 叫）
P.apartAt = function (x, y) { const A = this.tm.apart; const e = A.r ? A.r + 8 - hyp(x - A.x, y - A.y) : 0; let v = e > 0 ? -0.3 - 0.9 * e / A.r : 0; for (const o of this.tm.list) if (o.seen) { const d = hyp(o.x - x, o.y - y), R = A.wide ? 115 : 64; if (d < R) v -= (R - d) / R * (A.wide ? 0.6 : 0.16); } return v; };      // wide：隊長喊散開（V0.42）

// 聖誕驚魂夜：不撿地上的盒子（分不出是不是陷阱）、和隊友靠近一點
P.boxShy = function () { const T = this.tm; return !!(this.look.night && T.on && T.deal && !T.noCall && this.heeds('flues')); };
P.huddleAt = function (x, y) { let b = 1e9; for (const o of this.tm.list) if (o.seen) b = Math.min(b, hyp(o.x - x, o.y - y)); return b < 1e9 && b > 80 ? -Math.min(1, (b - 80) / 120) * 0.12 : 0; };

module.exports = { CALL_HEAR };
