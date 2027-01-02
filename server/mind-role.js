'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的大腦：定位與分工（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 誰是什麼定位寫在 shared/roles.js（坦克、突擊、主攻手、控場、輔助、滲透、指揮、特種，真人另外加「玩家」）。這裡做三件事：
 *
 *   分工 divide   有隊友的時候，照「現在還在場上的人」把幾件事分好，每人最多兩件：
 *       chief 指揮（樂團指揮；沒有就由一個夢魘暫代，站得比較後面、看得到比較多的人）：戰術由他先喊（mind-play.js）。真人開了隊長模式就是他，樂團指揮改當參謀 staff
 *       open 開戰（坦克或突擊，手上有控制技能好了才算；沒有就先不主動開）   front 承傷（坦克；血剩四成就換人）        lead 輸出（主攻手決定集火誰，其他人跟）
 *       cc   接控制的順序（控場在前，一個快結束才放下一個）                 back  看後面（輔助，或離後排最近的人）    rear 斷後（血最多、技能還在的人）
 *       last 收尾（還在成長的人；沒有就誰快誰收）
 *       vip、guard 要保護的人、和留在他身邊的人      star 正在強勢的超級戰士：大家圍著他打      den 特種的人佈置好的地方
 *     大家看到的一樣就會分得一樣，所以不用問來問去；有人倒下、復活、型態改變、站前面的人血不夠，下一次想（EVERY 秒內）就重分。
 *     少了哪一種人，打法跟著變（style）：run 沒坦克，打帶跑；pick 沒控場，先抓落單的；early 沒輔助，早一點撤；trade 沒主攻手，用控制和突擊慢慢換。
 *   先打誰 rolePick、站哪裡 rolePlan（排計畫的時候）和 postAt（走位的時候）、什麼時候放控制 roleCast
 *   真人隊友不派工作（他只收到建議），但是算在「有沒有坦克、有沒有控場」裡——照他實際的打法算（mind-man.js）；真人頂在前面的話，後排照他站的地方站（ref）。
 *   副詞條（術士、超級戰士、保護單位…）怎麼影響打法在 mind-trait.js；看出對手在用什麼戰術在 mind-foil.js。
 *   打不起來的時候  roleTrail 坦克帶頭一起走、roleGear 先撿護甲片、roleCamp 有人傷得重就全隊到補給旁邊整隊
 *   打起來的時候    隊友在頂、自己受傷、補給在附近 → 退下去補血再回來（量過，這一條的作用最大：一個補給 40 點，等於一個人打六秒）
 *   說話         接手站前面「我頂前面」、有人繞到後面「後面有人」（shared/lines.js 的 front、sneak）
 *
 * 知道的事只有自己看到、聽到、隊友說過的：隊友的角色要親眼看過才知道，血量、位置照畫面和他自己說的，倒下看擊殺訊息。
 *
 * this.tm.job   { who 在場的人, sig, at, more 比他們多幾個人, style: { run, pick, early, trade, safe 領先快結束了 }, chief, acting 暫代的, staff, open, front, lead, cc: [], back, rear, last, vip, guard, star, den: { x, y }, fill 前面是不是補位的, ref 隊形以誰當前面（多半就是 front） }（編號，0 = 沒有人）
 * this.tm.crewL [{ id, me, c, main 分工用的定位, card 角色的定位, is 副詞條, tags, name, brief, hpf, max, x, y, t, alive, man }]（同一隊認得出角色的人，自己在最前面）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const Roles = require('../shared/roles.js');
const { WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { ACT } = require('../shared/weapons.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');
const { big } = require('./mind-chain.js');

const P = Mind.prototype, about = Book.about;
const EVERY = 0.3;              // 幾秒看一次要不要重分
const LOW = 0.4, BACK = 0.5;    // 站前面的人血剩幾成就換人；換下去之後回到幾成才再站回來（免得一直換來換去）
const SOFT = { support: 3, chief: 3, carry: 2, control: 1 };      // 後排：誰最需要保護
const has = (o, k) => o.main === k;
const cc = (k) => about(k).cc >= 0.45;

/*
 * 調出來的數字：改了要用 node tools/bots.js team nightmare nightmare+norole 重量（難度後面加 +rk:名字=數字/… 可以只改 A 隊來比，0 = 關掉那一項）。
 *   pick 照定位挑目標    leash 不追太遠          peel 回防            guard 先打追著殘血隊友的人      chase 控制留給正在追殺隊友的人
 *   cast 控制照順序放    follow 控制住之後隊友接得上多少              multi 一招罩得到幾個人          lead 主攻手決定集火誰
 *   post 走位照隊形      march 一起走的隊形      reset 整隊補血       snipe 射手拉開才架              plan 坦克、輔助的積極程度
 *   gate 先等開戰        swap 站前面的人換手     step 沒人頂就退一步  run 沒坦克打帶跑                lone 沒控場抓落單    early 沒輔助早一點撤
 *   swig 輪流退下去補血（rule 走多遠划算）         gear 開戰前先撿護甲片   up 他們少人就壓上去  care 每個角色多小心（TEAM）    ctrl 控場、輔助的招對隊友的價值（TEAM_USE）
 *   副詞條： tpick 挑目標  tfoe 對付對手的副詞條  tself 照自己的副詞條打  ward 保護單位身邊留人  nest 開過槍換地方  tworth 破陣者等人多  awe 關鍵招捏著
 *   led 跟著真人打他正在打的人    den 特種佈置好才開戰    stay 指揮不接戰    foil 識破與反制
 *   bar 林德蠕龍把身體橫在要保護的隊友前面（V0.63，server/mind-wyrm.js 的 wyrmBar）
 */
const KNOB = { pick: 2, leash: 1, peel: 1.5, guard: 1, chase: 1, cast: 1, follow: 2, multi: 1, lead: 1, post: 2, march: 1, reset: 1, snipe: 1, plan: 1, gate: 1, swap: 1, step: 1, run: 1, lone: 1, early: 1, swig: 2, gear: 1, care: 1, up: 1, rule: 1, ctrl: 1, tpick: 1, tfoe: 1, tself: 1, ward: 1, nest: 1, tworth: 1, awe: 1, led: 1, den: 1, stay: 1, foil: 1, bar: 1 };
/*
 * 有隊友在旁邊的時候，跟單挑比要多小心（care）、多積極（push，兩個都是多幾成），以及大招都交出去了要不要先退出來（out）。
 * 單挑的打法資料（playbook）是一對一調的；團戰裡同時有好幾個人在打你，衝太前面的角色要收一點。沒寫的照單挑。
 */
const TEAM = {
  phantom: { care: 0.4 }, vampire: { care: 0.4 }, dullahan: { care: 0.3 }, marksman: { care: 0.5 }, yulefiend: { care: -0.2 }, fortuna: { care: -0.1, push: 0.35 }, miko: { out: true }, skinwalker: { out: true }
};
const NONE = {};

P.startRoles = function (T, fresh) {
  if (!T.rk) T.rk = Object.assign({}, KNOB);
  if (!T.form || fresh) { T.form = {}; T.hot = {}; }
  T.job = null; T.jobAt = 0; T.crewL = []; T.sneak = null; T.post = null; T.stepTo = -1; T.broke = null; T.led = null;
  this.startTraits(T, fresh); this.startMen(T, fresh); this.startFoil(T, fresh);
};
P.roleOn = function () { const T = this.tm; return T.on && T.deal && !T.noRole; };
// 這個敵人是哪一種定位（看得到的樣子）
P.roleOf = function (t) { return this.kindOf(t).main; };

// ------------------------------------------------------------------ 我們這一隊
P.squad = function (now) {
  const T = this.tm, L = this.look, m = L.me, out = [], back = L.mode.respawn || CFG.RESPAWN_TIME, mates = this.knownMates(now), men = this.crewNow(now).men, r0 = this.kindOf(m);
  out.push({ id: m.id, me: true, c: m.c, main: r0.main, card: r0.main, flex: r0.flex || '', is: r0.is, brief: !!r0.brief, tags: r0.tags, name: r0.name || '', show: r0.show || '', hpf: this.hpf, max: m.max, x: m.x, y: m.y, t: now, alive: true, bits: m.bits, lx: m.lx, man: false });
  for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || !r.c || !(L.mode.coop || (r.team >= 0 && r.team === m.team))) continue;
    const o = mates.find((q) => q.id === r.id), k = o && o.k, h = T.heard[id]; if (k) T.form[id] = { bits: k.bits, lx: k.lx, max: k.max };
    const f = T.form[id] || { bits: 0, lx: 0, max: r.c.stats.hp }, w = this.formOf(r.id, r.c, f.bits, f.lx, k ? k.act : 0), man = men.indexOf(r.id) >= 0, his = man && T.men[id] ? T.men[id].main : '', fell = T.fell[id], alive = !!o || !(fell !== undefined && now - fell < back + 0.5 && !(h && h.t > fell));
    out.push({ id: r.id, me: false, c: r.c, main: his || w.main, card: w.main, flex: his ? '' : w.flex || '', is: w.is, brief: !!w.brief, tags: w.tags, name: w.name || '', show: w.show || '', hpf: o ? o.hpf : 1, max: f.max || r.c.stats.hp, x: o ? o.x : 0, y: o ? o.y : 0, t: o ? o.t : -1, alive, bits: f.bits, lx: f.lx, man });
  }
  // V0.63：定位看隊伍缺什麼的角色（林德蠕龍：坦克／控場）——還在場上的隊友裡另外有坦克、又沒有控場，就當控場。兩隻都是的話編號小的當坦克；大家看到的一樣，算出來就一樣
  for (const o of out) if (o.flex && o.alive && out.some((q) => q !== o && q.alive && q.main === o.card && !(q.flex && q.id > o.id)) && !out.some((q) => q !== o && q.alive && q.main === o.flex)) o.main = o.flex;
  return out;
};
const tough = (o) => o.max * o.hpf + (o.c.resist ? 40 : 0);

// ------------------------------------------------------------------ 分工
P.divide = function (now) {
  const T = this.tm; if (T.job && now < T.jobAt) return T.job; T.jobAt = now + EVERY;
  const all = T.crewL = this.squad(now); this.traitTick(now); if (all.some((o) => o.man)) this.watchMen(now, all); this.watchHabits(now); const up = all.filter((o) => o.alive), L = up.filter((o) => !o.man).sort((a, b) => a.id - b.id), who = L.map((o) => o.id).join(), last = T.job, old = last && last.who === who ? last : null, n = {}, ccs = {};      // old：在場的人沒變才沿用上一次的（剛開場還沒看到大家的時候先分的那一次不算數）
  for (const o of L) ccs[o.id] = o.me ? this.ccOf({ me: true }, now) : this.ccOf(this.mateOf(o.id).c ? this.mateOf(o.id) : { id: o.id, c: o.c, k: null }, now);
  const J = { who, at: last ? last.at : now, sig: '', style: { run: false, pick: false, early: false, trade: false, safe: false }, chief: 0, acting: false, staff: 0, vip: 0, guard: 0, star: 0, den: null, open: 0, front: 0, lead: 0, cc: [], back: 0, rear: 0, last: 0, fill: false, ref: 0 };
  const free = (o) => (n[o.id] || 0) < 2, give = (o) => { if (o) n[o.id] = (n[o.id] || 0) + 1; return o ? o.id : 0; };
  const best = (list, score) => { let b = null, bs = -1e9; for (const o of list) { if (!free(o)) continue; const s = score(o); if (s > bs) { bs = s; b = o; } } return b; };
  const kind = (k) => L.filter((o) => has(o, k));
  // 承傷：血還夠的坦克；已經在前面的低一點才換。坦克倒了、快倒了：由最耐打的近戰補位
  const tanks = kind('tank').filter((o) => o.hpf >= (old && old.front !== o.id && old.front ? BACK : LOW)); let front = best(tanks, (o) => tough(o) + (old && old.front === o.id ? 60 : 0));
  const his = up.find((o) => o.man && has(o, 'tank')); if (!front && !his && all.some((o) => has(o, 'tank')) && L.length > 1) { front = best(L.filter((o) => !has(o, 'support') && !has(o, 'chief') && !has(o, 'tank') && !this.shooter(o.c) && o.hpf >= LOW && tough(o) >= 65), (o) => tough(o) + (old && old.front === o.id ? 40 : 0)); J.fill = !!front; }
  J.front = give(front); J.ref = J.front || (his ? his.id : 0);
  // 輸出：誰決定集火
  const dps = (o) => (o.hpf > 0.3 ? 1 : 0) + (old && old.lead === o.id ? 0.3 : 0) - o.id * 0.001; const lead = best(kind('carry'), dps) || best(kind('raid'), dps) || best(kind('control'), dps) || best(L.filter((o) => !has(o, 'support') && !has(o, 'chief')), dps); J.lead = give(lead || L[0]);
  // 接控制：控場在前；手上沒有控制技能的不排
  for (const o of L.filter((q) => ccs[q.id] > 0).sort((a, b) => (has(b, 'control') - has(a, 'control')) || (b.id === J.front) - (a.id === J.front) || a.id - b.id)) if (free(o) && J.cc.length < 3) J.cc.push(give(o));
  // 開戰：站前面的人或突擊，而且控制技能好了
  J.open = front && ccs[front.id] > 0 ? front.id : (best(L.filter((o) => has(o, 'raid') && ccs[o.id] > 0), (o) => o.hpf) || {}).id || 0;
  // 看後面：輔助，或離後排最近的人
  const soft = L.filter((o) => SOFT[o.main]); let bx = 0, by = 0; for (const o of soft) { bx += o.x; by += o.y; } if (soft.length) { bx /= soft.length; by /= soft.length; }
  J.back = L.length > 1 ? give(best(kind('support'), (o) => o.hpf) || best(L.filter((o) => o.id !== J.front && !has(o, 'raid') && !has(o, 'scout') && !has(o, 'special')), (o) => -hyp(o.x - bx, o.y - by) + (old && old.back === o.id ? 40 : 0))) : 0;
  J.rear = L.length > 1 ? give(best(L.filter((o) => !has(o, 'support') && !has(o, 'chief')), (o) => tough(o) + (old && old.rear === o.id ? 30 : 0))) : 0;
  J.last = (best(L.filter((o) => this.grower(o.c, o.bits, o.lx)), (o) => o.hpf) || {}).id || 0;
  const S = J.style; S.run = !up.some((o) => has(o, 'tank')); S.pick = !up.some((o) => has(o, 'control')); S.early = !up.some((o) => has(o, 'support') || has(o, 'chief')); S.trade = !up.some((o) => has(o, 'carry'));
  // 指揮：真人的隊長 → 樂團指揮 → 由一個夢魘暫代（不換標籤）。暫代的挑站得比較後面的，換了人才換
  // 指揮邏輯（mind-lead.js）在下令的時候只有一個指揮：伺服器說現在是誰（server/orders.js 的 chair），這裡照著填，不自己另外挑
  { const crew = this.crewNow(now), cap = crew.cap, own = best(kind('chief'), () => 1), cmd = cap ? 0 : crew.lead || 0; J.staff = cap && own ? own.id : 0; if (cap && up.some((o) => o.id === cap)) J.chief = cap; else if (cmd) { J.chief = cmd; J.acting = crew.lead !== crew.chief; } else if (own) J.chief = own.id; else if (L.length > 1) { const q = best(L.filter((o) => o.id !== J.front), (o) => (SOFT[o.main] || 0) * 0.4 + (old && old.chief === o.id ? 1 : 0) - o.id * 0.001); J.chief = give(q || L[0]); J.acting = true; } }
  // 保護單位和留在他身邊的人；正在強勢的超級戰士；特種的人佈置好的地方
  { let v = null; for (const o of up) if (o.is.vip && (!v || (SOFT[o.main] || 0) > (SOFT[v.main] || 0))) v = o; if (v && L.length > 1) { J.vip = v.id; const near = L.filter((o) => o !== v && o.id !== J.front && !has(o, 'scout') && !has(o, 'special')); let g = null, gs = -1e9; for (const o of near) { const s = -hyp(o.x - v.x, o.y - v.y) + (old && old.guard === o.id ? 50 : 0) - (has(o, 'raid') ? 60 : 0); if (s > gs) { gs = s; g = o; } } if (g) J.guard = g.id; } }
  { const s = up.find((o) => o.is.super && o.t > now - 1); if (s) J.star = s.id; }
  if (up.some((o) => has(o, 'special'))) J.den = this.denAt();
  S.safe = this.safeLead();
  if (last && last.front && !J.front && up.length > 1) T.stepTo = now + 0.6;      // 前面沒有人頂了：全隊先退一步
  // 現在我們比他們多幾個人（倒下的都看得到擊殺訊息；記分板上有兩隊的名單）
  { const back = this.look.mode.respawn || CFG.RESPAWN_TIME, R = this.look.roster, t0 = this.look.me.team; let d = 0; for (const id in R) { const r = R[id]; if (r.npc || r.owner || this.look.mode.coop || !(t0 >= 0)) continue; const dead = T.fell[id] !== undefined && now - T.fell[id] < back + 1; if (!dead) d += r.team === t0 ? 1 : -1; } J.more = d; }
  J.sig = up.map((o) => o.id + o.main).join() + '|' + J.front; if (!last || last.sig !== J.sig) { J.at = now; this.planAt = 0; }
  // 補位的人說一聲
  if (last && J.fill && J.front === this.look.me.id && last.front !== J.front) this.say('front', { who: 0, x: this.look.me.x, y: this.look.me.y }, now, 6);
  T.job = J; return J;
};
P.crewOf = function (id) { for (const o of this.tm.crewL) if (o.id === id) return o; return null; };

// ------------------------------------------------------------------ 看到的事：誰正在打誰（mind.js 的 learn 每看到一次命中叫一次）
P.roleHit = function (e, now) {
  const T = this.tm; if (!T.hot || !(e[3] > 0) || e[1] === e[2]) return; const vic = e[1], by = e[2], me = this.look.me.id; { const W = WEAPONS[e[7]]; if (W && W.form) T.fan[by] = (T.fan[by] || 0) | 1 << W.form.no; }
  if (vic !== me && by !== me && this.ally(by) && !this.ally(vic)) { const q = T.hot[vic] || (T.hot[vic] = { t: 0, by: 0 }); q.t = now; q.by = by; (q.of || (q.of = {}))[by] = now; const c = this.crewOf(by); if (c && c.man) this.manHits(vic, by, now); }      // 隊友正在打的人
  if (!this.ally(by)) { const o = vic === me ? T.crewL[0] : this.crewOf(vic); if (o && SOFT[o.main]) T.bitten = { who: by, vic, t: now }; }                 // 後排被打了
};

// ------------------------------------------------------------------ 先打誰
P.rolePick = function (f, now) {
  if (!this.roleOn() || !this.tm.job || f.t.npc) return 0; const T = this.tm, K = T.rk, me = T.crewL[0], mates = this.knownMates(now); if (!me) return 0; let v = 0;
  // 保人：正追著殘血隊友的敵人（不看順不順手：這種時候多走幾步也值得）
  if (K.guard && this.hpf > 0.45 && f.d < 230) for (const o of mates) if (o.seen && o.hpf < 0.4 && hyp(o.x - f.x, o.y - f.y) < 120) { v = K.guard * 0.4; break; }
  if (!K.pick) return v;
  const kin = this.kindOf(f.t), his = kin.main, hot = T.hot[f.id], alone = (r) => { for (const g of this.foes.values()) if (g !== f && g.on && !g.t.npc && hyp(g.x - f.x, g.y - f.y) < r) return false; return true; }; let s = 0;
  if (hot && now - hot.t < 1.2) s += me.main === 'carry' ? 0.3 : me.main === 'tank' ? 0.05 : 0.15;                                  // 隊友正在打的人：一起打，主攻手最看重
  if (me.main === 'raid') s += his === 'carry' || his === 'support' || his === 'chief' ? 0.25 : his === 'tank' ? -0.15 : 0;
  else if (me.main === 'scout') s += (his === 'carry' || his === 'support' || his === 'chief' ? 0.2 : 0) + (f.blind ? 0.2 : 0);
  else if (me.main === 'control') s += (alone(140) ? 0.15 : 0) + Math.min(0.2, f.burst / 400);                                       // 落單的、最危險的
  if (K.lone && T.job.style.pick && alone(150)) s += 0.2;                                                                            // 沒控場：先抓落單的
  if (me.main === 'tank' || me.main === 'support') for (const o of mates) { const c = this.crewOf(o.id); if (c && SOFT[c.main] && hyp(o.x - f.x, o.y - f.y) < 110) { s += me.main === 'tank' ? 0.35 : 0.25; break; } }      // 威脅後排的人
  if (K.led && this.hisTurn(f, now)) s += 0.25 * K.led;                                                                                // 真人先動手了：跟上
  if (K.tpick) s += this.traitPick(f, now, me, kin) * K.tpick; if (K.foil) s += this.foilPick(f, now);
  if (T.sneak && now < T.sneak.until && T.sneak.who === f.id) s += 0.4 * K.peel;
  v += s * K.pick * this.handy(f);
  // 不追太遠：他離每個隊友都很遠，而隊友那邊還在打
  if (K.leash && this.near.length > 1 && me.main !== 'scout') { let e = 1e9; for (const o of mates) e = Math.min(e, hyp(o.x - f.x, o.y - f.y)); if (e < 1e9 && e > 170 && this.engaged(now)) v -= Math.min(1, (e - 170) / 130) * 0.35 * K.leash; }
  return v;
};

// ------------------------------------------------------------------ 打起來了沒有
// 我、或看得到的隊友這兩秒打到人、被打
P.engaged = function (now) {
  const T = this.tm; if (now - this.hurtAt < 2 || (this.lastGive && now - this.lastGive < 2)) return true;
  for (const id in T.hot) if (now - T.hot[id].t < 2) return true; return !!T.bitten && now - T.bitten.t < 2;
};
/*
 * 有人繞到後面：離後排（輔助、主攻手、控場）很近、又不在我們正面的敵人。看後面的人、被打的人自己先喊，聽到的人附近沒有事就回防
 */
P.sneakTick = function (now, mates) {
  const T = this.tm, J = T.job, m = this.look.me; if (T.sneak && now > T.sneak.until) T.sneak = null; if (!J || T.sneak || !T.rk.peel || this.near.length < 1) return;
  const me = T.crewL[0], front = J.front && J.front !== m.id ? this.whereIs(J.front) : J.front ? m : null; if (!me || !(J.back === m.id || SOFT[me.main])) return;
  for (const g of this.near) {
    if (!g.seen || g.t.npc) continue; let v = null; for (const o of [m].concat(mates)) { const c = this.crewOf(o.id || m.id); if (c && SOFT[c.main] && hyp(o.x - g.x, o.y - g.y) < 85) { v = o; break; } }
    if (!v) continue; const rogue = this.roleOf(g.t) === 'raid' || this.roleOf(g.t) === 'scout', gone = !front || hyp(front.x - g.x, front.y - g.y) > 120; const bit = T.bitten && T.bitten.who === g.id && now - T.bitten.t < 1; if (!gone || !(bit || (rogue && hyp(v.x - g.x, v.y - g.y) < 60))) continue;      // 真的咬到後排了，或突擊、滲透的人已經貼上來
    if (now - (T.sneakAt || -99) < 14) return; if (v !== m) { if (now - (T.sneakSee || -99) > 2) T.sneakSee = now; if (now - T.sneakSee < 0.5) return; } T.sneakAt = now;      // 被咬的人自己先喊
    if (this.say('sneak', { who: g.id, x: g.x, y: g.y }, now, 6)) { T.sneak = { who: g.id, x: g.x, y: g.y, until: now + 2.5, by: m.id }; this.pickAt = 0; } return;
  }
};
P.hearSneak = function (m, now, alive) {
  const T = this.tm; T.intel[m.who] = { who: m.who, x: m.x, y: m.y, t: now - 0.2, own: false, sure: true, from: m.from, bag: 0 }; if (!alive) return null; T.said['sneak' + m.who] = now;
  T.sneakAt = now; const me = this.look.me, d = hyp(m.x - me.x, m.y - me.y); if (d > 230) return { no: 'far', news: false }; const f = this.T; if (f && f.on && f.id !== m.who && (f.hpe < 35 || f.d < this.arm.R && f.still > 0.3)) return { no: 'better', news: false };
  T.sneak = { who: m.who, x: m.x, y: m.y, until: now + 2.5, by: m.from }; this.pickAt = 0; this.planAt = 0; return { yes: true, news: true };
};

// ------------------------------------------------------------------ 站哪裡
/*
 * 排計畫的時候（mind-act.js 的 makePlan 最後面叫）：照定位改「多積極、離多遠、要不要找掩護」，並記下走位要用的隊形（T.post = { x, y 其他隊友的中間, ux, uy 敵人在哪個方向, want 該站多深, w 站錯扣幾分, side 從旁邊進場 }，postAt 用）。
 * 回傳 true = 往哪裡走已經決定了
 */
// 每一種定位該站多深（px；正 = 比其他隊友前面）、站錯了扣多少分
const DEPTH = { front: [45, 0.16], tank: [20, 0.1], raid: [0, 0], scout: [0, 0], control: [-5, 0.1], carry: [-35, 0.16], support: [-60, 0.24], chief: [-72, 0.26], special: [0, 0] };
const BAIL = new Set(['last', 'deny', 'cut', 'retreat', 'evade', 'wait', 'carry', 'deliver', 'gift', 'aid', 'frun', 'fmate', 'fwait', 'ftouch', 'fhunt', 'ftake', 'fheal']);
P.rolePlan = function (f, pl, now) {
  const T = this.tm; T.post = null; if (!this.roleOn() || f.t.npc && !f.t.c.boss) return false; const J = this.divide(now), me = T.crewL[0], K = T.rk, m = this.look.me, S = this.ch.s; if (!me || T.crewL.length < 2) return false;
  // 輪流退下去補血：一個補給是 40 點，等於別人打你六秒。隊友還在頂、補給就在附近、走過去不用經過敵人，就先去補再回來
  // 值不值得走：來回一趟少打幾秒，換到的血要比那段時間打得出去的多；快倒了就不管，遠一點也去。會往敵人那邊走的不算
  const sw = this.heist() ? 0 : K.swig * ((this.look.mode.respawn || CFG.RESPAWN_TIME) < 20 ? 0.7 : 1);      // 幾秒就會復活的模式：命沒那麼貴，不用一受傷就去補。偷禮物比的是禮物，補血會少撿（量過），照原本的
  if (sw && this.hpf < 0.4 + 0.25 * sw && !this.ch.kill && !this.intent && f.still < 0.3 && pl.id !== 'last' && pl.id !== 'cut' && !this.load().n && (S.near || f.d > 130)) {
    const far = 150 + 130 * sw, s = this.loot(far, 20, (x, y, g, d) => (!K.rule || d < (this.hpf < 0.5 ? far : (g - 6) * 6 * K.rule)) && !this.badWay(x, y, f) && hyp(x - f.x, y - f.y) > 45);
    if (s) { pl.id = 'loot'; pl.band = null; pl.free = 1; pl.sprint = 1; pl.cover = 0; pl.wG *= 0.6; this.job = null; this.goTo(s.x, s.y, now); this.note1('r_heal'); return true; }
  }
  // 要站定畫法陣的人（魔彈射手）：旁邊 190 px 內有人就架不起來，所以要站得很後面——打起來之後先拉開，離得夠遠再架
  if (K.snipe && this.arm.circle && S.near && !(this.sc && this.sc.on) && pl.id !== 'last' && f.seen) {
    let e = 1e9; for (const g of this.near) if (g.seen && !g.t.npc) e = Math.min(e, g.d); if (e < 235) { pl.id = 'kite'; pl.band = [260, 420]; pl.wB = 0.5; pl.wG = 0.3; pl.sprint = 1; pl.cover = Math.max(pl.cover, 0.3); this.flee(f, now, 0.6); this.note1('r_far'); return true; }
  }
  if (BAIL.has(pl.id)) return false; const mates = this.knownMates(now), kill = this.ch.kill, front = J.ref && J.ref !== m.id ? this.whereIs(J.ref) : null, on = this.engaged(now), X = TEAM[me.c.id] || NONE;
  let near = null, nd = 1e9; for (const g of this.near) if (g.seen && !g.t.npc) { const d = front ? hyp(g.x - front.x, g.y - front.y) : g.d; if (d < nd) { nd = d; near = g; } }
  const gun = this.arm.gun || this.arm.circle, still = f.still > 0.3, R = f.arm.gun ? 90 : f.arm.R, duel = pl.id === 'press' || pl.id === 'poke';
  const c = this.cx || (this.cx = {}); c.me = me; c.K = K; c.his = this.kindOf(f.t); c.gun = gun; c.R = R; c.kill = kill; c.still = still; c.on = on;
  if (S.near) { pl.wR *= 1 + (X.care || 0) * K.care; pl.wG *= 1 + (X.push || 0); }
  // 他們有人倒下、還沒回來，我們人比較多：趁這幾秒壓上去
  if (K.up && J.more > 0 && this.hpf > 0.35 && (pl.id === 'press' || pl.id === 'poke' || pl.id === 'bait')) { pl.wG *= 1 + 0.2 * K.up; pl.wR *= 1 - 0.18 * K.up; pl.sprint = 1; if (pl.id !== 'press' && f.d < 260) { const Q = this.arm.R; pl.id = 'press'; pl.band = gun ? [Q * 0.4, Q * 0.85] : [Q * 0.35, Q - 5]; pl.wB = 0.35; } this.note1('r_up'); }
  // 打完就退（這個角色適合，或我們沒有坦克）：會影響勝負的招都交出去了，就退到他搆不到的地方等冷卻（快殺掉了、他動不了的時候不退）
  if ((X.out || (K.tself && me.is.caster) || (K.run && J.style.run && this.hpf < f.hp / f.t.max + 0.1)) && S.near && !kill && !still && f.hp / f.t.max > 0.35 && duel && !this.ready.some(big) && !this.combo && f.d < (f.arm.gun ? 150 : f.arm.R + 60)) { const Q = f.arm.gun ? 100 : f.arm.R; pl.id = 'kite'; pl.band = [Q + 28, Q + 110]; pl.wB = 0.35; pl.wG *= 0.7; pl.sprint = 1; this.note1('r_out'); }
  // 開戰：手上沒有控制技能的時候不主動開；有人負責開，突擊和近戰等他接上了再跟
  if (K.gate && !on && !kill && !still && f.hp / f.t.max > 0.5 && S.near && f.d > (gun ? 0 : this.arm.R + 20) && J.open !== m.id && pl.id === 'press' && (!J.open || me.main === 'raid' || !gun)) { pl.id = 'poke'; if (!gun) pl.band = [R + 30, R + 80]; pl.wG *= 0.65; pl.wB = Math.max(pl.wB, 0.3); this.note1('r_wait'); }
  // 前面剛剛沒有人頂了：全隊先退一步
  if (K.step && now < T.stepTo && !kill && !still && f.d < 170 && (pl.id === 'press' || pl.id === 'poke')) { pl.id = 'poke'; pl.band = [R + 26, R + 96]; pl.wB = 0.35; pl.wG *= 0.75; pl.sprint = 1; this.note1('r_step'); }
  if (K.tfoe && this.traitFoe(f, pl, now, c)) return true;                                                           // 對手的副詞條、自己的副詞條、保護單位（mind-trait.js）
  if (K.tself && this.traitSelf(f, pl, now, c)) return true;
  if (K.ward && this.traitWard(f, pl, now, c)) return true;
  if (K.foil && this.foilPlan(f, pl, now)) return true;                                                                         // 看出他們在用什麼戰術、照模式該怎麼打（mind-foil.js）
  // 指揮不接戰：待在後面看得到大家的地方，只在搆得到的時候順手打
  if (K.stay && me.main === 'chief' && S.near && !kill && duel) { pl.id = 'poke'; if (!gun) pl.band = [R + 60, R + 160]; pl.wR *= 1.25; pl.cover = Math.max(pl.cover, 0.25); this.note1('r_chief'); }
  // 特種的人佈置好了、還沒開打：在他的地盤旁邊等，不要自己走出去打
  if (K.den && J.den && !on && !kill && !still && duel && f.d > 120) { const d = hyp(J.den.x - m.x, J.den.y - m.y); if (d > 90 && d < 330 && !this.badWay(J.den.x, J.den.y, f)) { pl.id = 'hold'; pl.band = null; pl.free = 0.7; pl.sprint = 0.7; this.goTo(J.den.x, J.den.y, now); this.note1('r_den'); return true; } if (d <= 90 && pl.id === 'press') { pl.id = 'poke'; pl.wG *= 0.7; this.note1('r_den'); } }
  if (!K.plan) { /* 只改站位 */ }
  else if (me.main === 'tank' && J.front === m.id) { if (S.near && on && pl.id !== 'kite') { pl.wR *= 0.9; pl.wG *= 1.1; pl.sprint = Math.max(pl.sprint, 0.8); } }
  else if (me.main === 'tank' && this.hpf < LOW && !kill && J.front && K.swap) { pl.id = 'relief'; pl.band = [R + 12, R + 62]; pl.wB = 0.35; pl.wR *= 1.2; this.note1('r_swap'); }
  else if (me.main === 'support') { pl.cover = Math.max(pl.cover, 0.2); pl.wR *= 1.12; }
  if (K.post && near && S.near) {
    // 隊形：以「其他隊友的中間」為準，朝敵人的中間算深度（正 = 比大家前面）。突擊、滲透還沒開打的時候不在正面，從旁邊進場
    let x = 0, y = 0, n = 0, ex = 0, ey = 0, k = 0; for (const o of mates) if (hyp(o.x - f.x, o.y - f.y) < 330) { x += o.x; y += o.y; n++; } for (const g of this.near) if (g.seen && !g.t.npc) { ex += g.x; ey += g.y; k++; }
    const D = DEPTH[J.front === m.id ? 'front' : me.main]; if (n && k && D) { x /= n; y /= n; const dx = ex / k - x, dy = ey / k - y, e = hyp(dx, dy); if (e > 30) T.post = { x, y, ux: dx / e, uy: dy / e, want: D[0], w: D[1], side: (me.main === 'raid' || me.main === 'scout') && !on ? 1 : 0 }; }
  }
  return false;
};
// 走位的時候：這個位置合不合隊形（mind-move.js 的 judge 叫，一次走位要叫幾十次，所以只有幾個加減乘除）
P.postAt = function (x, y) {
  const Q = this.tm.post, dx = x - Q.x, dy = y - Q.y, d = dx * Q.ux + dy * Q.uy, K = this.tm.rk.post, off = Q.want > 0 ? Q.want - d : d - Q.want; let v = off > 0 ? -Math.min(1, off / 80) * Q.w * K : 0;      // 該在前面的人太後面、該在後面的人太前面才扣；其他時候照自己的走位
  if (Q.side) { const s = Math.abs(dx * Q.uy - dy * Q.ux); if (s < 70) v -= (1 - s / 70) * 0.1 * K; } return v;
};

/*
 * 附近沒有敵人、一起走的時候（mind-talk.js 的 together 叫）：坦克帶頭，其他人照定位跟在後面，碰到敵人的時候前面的人先接上。有真人的話照舊跟著真人，坦克走在他前面一點。
 * 回傳 { lead 跟著誰（null = 我帶頭）, dx, dy 站在他的哪裡 }；沒有分工就回傳 null，照原本的（跟編號最小的人）
 */
const TRAIL = { tank: -42, raid: 34, scout: 46, special: 40, control: 50, carry: 72, support: 88, chief: 96 };      // 在帶頭的人後面多遠
P.roleTrail = function (now) {
  const T = this.tm, J = T.job, m = this.look.me; if (!this.roleOn() || !J || !T.rk.march || T.crewL.length < 2) return null; const mates = this.knownMates(now); let lead = null;
  for (const o of mates) { const c = this.crewOf(o.id); if (c && c.man && (!lead || o.id < lead.id)) lead = o; }
  if (!lead) { if (!J.ref || J.ref === m.id) return J.ref ? { lead: null } : null; lead = mates.find((o) => o.id === J.ref); if (!lead) return null; }
  // 他往哪裡走：看他這半秒的位移（站著不動就用上一次的）
  const Q = T.trail || (T.trail = { id: 0, x: 0, y: 0, a: 0, t: -9 }); if (Q.id !== lead.id || now - Q.t > 2) { Q.id = lead.id; Q.x = lead.x; Q.y = lead.y; Q.t = now; Q.a = Math.atan2(lead.y - m.y, lead.x - m.x); }
  else if (now - Q.t > 0.4) { const dx = lead.x - Q.x, dy = lead.y - Q.y; if (hyp(dx, dy) > 12) Q.a = Math.atan2(dy, dx); Q.x = lead.x; Q.y = lead.y; Q.t = now; }
  const me = T.crewL[0], back = TRAIL[me.main], side = ((m.id * 0.61) % 1 - 0.5) * (me.main === 'raid' || me.main === 'scout' ? 110 : 56);
  return { lead, dx: -Math.cos(Q.a) * back - Math.sin(Q.a) * side, dy: -Math.sin(Q.a) * back + Math.cos(Q.a) * side };
};

/*
 * 整隊（附近沒有敵人的時候，mind-talk.js 的 together 叫）：有人傷得重、或有人倒下還沒回來，就不要拖著去找下一場架——
 * 全隊一起到最近的補給旁邊，傷的人先補，坦克站在敵人會來的那一邊，後排站在裡面。補好、人到齊就出發；等太久（LONG 秒）也出發。
 * 每個人自己照「大家的血、補給在哪裡」算，算出來的地方一樣，不用問。有真人的話跟著真人走，不自己整隊。
 */
const LONG = 14, HURT = 0.62, WELL = 0.8, ROOM = 46;
// 還沒打起來：先把附近的護甲片撿齊（一片 30 點，比補給還划算）、把血補滿，再去找人
P.roleGear = function (now, pl) {
  const T = this.tm; if (!this.roleOn() || !T.job || !T.rk.gear || T.crewL.length < 2 || this.look.now - this.hurtAt < 1.5) return false; const s = this.loot(260 * T.rk.gear, 18); if (!s) return false;
  this.goTo(s.x, s.y, now); pl.id = 'loot'; pl.sprint = 0.6; this.way('loot', 0.7, 0.1, 'near'); return true;
};
P.roleCamp = function (now, pl) {
  const T = this.tm, J = T.job, m = this.look.me, L = this.look; if (!this.roleOn() || !J || !T.rk.reset || T.crewL.some((o) => o.man) || !L.supply.length) return false;
  let n = 0, low = 1, avg = 0, x = 0, y = 0, out = 0; for (const o of T.crewL) { if (!o.alive) { if ((L.mode.respawn || CFG.RESPAWN_TIME) < 20) out++; continue; } if (o.t < 0) continue; n++; low = Math.min(low, o.hpf); avg += o.hpf; x += o.x; y += o.y; } if (!n) return false; avg /= n; x /= n; y /= n;
  const C = T.camp || (T.camp = { on: false, from: 0, rest: -99, x: 0, y: 0 }), safe = J.style.safe;      // safe：領先快結束了，待在補給旁邊守著就好
  if (safe) { if (!C.on) { C.on = true; C.x = 0; } C.from = now; } else if (C.on) { if ((low > WELL - 0.1 && avg > WELL && !out) || now - C.from > LONG) { C.on = false; C.rest = now; } } else if (now - C.rest > 6 && (low < HURT || avg < 0.7 || out)) { C.on = true; C.from = now; C.x = 0; }
  if (!C.on) return false;
  // 哪一個補給：離大家近、還有東西；挑好了就不換，除非用掉了而且旁邊還有別的
  if (!C.x || now - (C.at || 0) > 3) { C.at = now; let b = null, bv = -1e9; for (const s of L.supply) { let v = (s.up ? 260 : 0) - hyp(s.x - x, s.y - y) - (C.x === s.x && C.y === s.y ? -60 : 0); for (const q of L.supply) if (q !== s && q.up && hyp(q.x - s.x, q.y - s.y) < 220) v += 60; if (v > bv) { bv = v; b = s; } } C.x = b.x; C.y = b.y; }
  if (this.hpf < 0.9) { const s = this.loot(this.hpf < 0.6 ? 420 : 240, 12); if (s) { this.goTo(s.x, s.y, now); pl.id = 'loot'; pl.sprint = 1; this.way('loot', 0.8, 0.1, 'hp'); return true; } }
  // 敵人會從哪裡來：最後知道他們在哪裡；不知道就當作從地圖中間來
  let ex = L.map.PW / 2, ey = L.map.PH / 2, et = -1e9; for (const f of this.foes.values()) if (f.t.alive && !f.t.npc && f.t.t > et) { et = f.t.t; ex = f.t.x; ey = f.t.y; } for (const id in T.intel) { const q = T.intel[id]; if (q.t > et) { et = q.t; ex = q.x; ey = q.y; } }
  const a = Math.atan2(ey - C.y, ex - C.x), me = T.crewL[0], far = J.front === m.id ? 58 : { tank: 40, raid: 34, scout: 60, special: 30, control: 20, carry: -26, support: -40, chief: -44 }[me.main], side = ((m.id * 0.61) % 1 - 0.5) * 76, spot = (k) => ({ x: clamp(C.x + Math.cos(a) * far * k - Math.sin(a) * side, 16, L.map.PW - 16), y: clamp(C.y + Math.sin(a) * far * k + Math.cos(a) * side, 16, L.map.PH - 16) });
  // 不要站在補給前面：人和人會互相擋住，傷的人會走不進去
  let q = spot(1), e = hyp(q.x - C.x, q.y - C.y); if (e < ROOM) { const k = ROOM / Math.max(1, e), dx = e < 1 ? Math.cos(a) * ROOM : (q.x - C.x) * k, dy = e < 1 ? Math.sin(a) * ROOM : (q.y - C.y) * k; q = { x: clamp(C.x + dx, 16, L.map.PW - 16), y: clamp(C.y + dy, 16, L.map.PH - 16) }; if (hyp(q.x - C.x, q.y - C.y) < ROOM - 6) q = { x: C.x - dx, y: C.y - dy }; } const gx = q.x, gy = q.y;
  pl.id = 'camp'; this.way('camp', 0.75, 0.15, 'regroup'); if (hyp(gx - m.x, gy - m.y) < 26) this.look2(a, 160, 0.4);
  pl.sprint = hyp(gx - m.x, gy - m.y) > 120 ? 1 : 0.4; this.goTo(gx, gy, now); return true;
};

// ------------------------------------------------------------------ 什麼時候放
/*
 * 控制技能照順序放：排在前面的人還有、他現在又還能動，就先讓前面的人放；快結束了才接下一個（疊在一起的扣分在 teamCast 的 CHAIN）。
 * 控場的人：附近沒有隊友接得上、自己也打不完的，先留著
 */
P.roleCast = function (k, f, now) {
  if (!this.roleOn() || !this.tm.job || !cc(k) || f.t.npc) return 0; const T = this.tm, J = T.job, K = T.rk.cast, me = this.look.me.id; let v = 0, g = 0;
  if (T.rk.chase) for (const o of this.knownMates(now)) if (o.seen && o.hpf < 0.45 && hyp(o.x - f.x, o.y - f.y) < 110) { g = 0.18 * T.rk.chase; break; }      // 他正追著殘血的隊友：控制留給這種時候最值得
  if (!K) return g; const i = J.cc.indexOf(me);
  if (i > 0 && f.still < 0.1) for (let j = 0; j < i; j++) { const o = this.whereIs(J.cc[j]); if (o && hyp(o.x - f.x, o.y - f.y) < 170 && !(T.hold && T.hold.by === J.cc[j])) { v -= 0.1; break; } }
  if (T.crewL[0] && T.crewL[0].main === 'control' && f.hpe > about(k).dmg + 40) { let n = 0; for (const o of this.knownMates(now)) if (hyp(o.x - f.x, o.y - f.y) < (o.c && this.shooter(o.c) ? 220 : 120)) n++; v += n ? 0.08 : -0.12; }
  return v * K + g;
};
P.roleEarly = function () { const T = this.tm; return T.job && T.rk.early && T.job.style.early && this.ch.s.near ? 0.05 : 0; };      // 沒輔助：早一點撤
/*
 * 有隊友的時候，一招多值多少（mind-act.js 的 rateShape 叫）。原本只算「我自己接得上多少、主要目標掉多少」，分工之後還要看：
 *   follow  把他控制住，旁邊接得上的隊友這段時間打得到多少    multi  同一招還罩得到幾個人
 * p = 打中主要目標的機率，a、d = 準心指的地方
 */
const DPS = new Map();
const dpsOf = (M, c) => { let v = DPS.get(c); if (v === undefined) { v = 0; for (const id of c.weapons) { const W = WEAPONS.find((w) => w.id === id); if (W && W.cooldown > 0) v = Math.max(v, W.damage * (W.pellets || 1) / W.cooldown); } DPS.set(c, (v = Math.min(80, v || 25))); } return v; };
P.roleWorth = function (k, s, f, p, a, d, now) {
  if (!this.roleOn() || !this.tm.job || f.t.npc && !f.t.c.boss) return 0; const T = this.tm, K = T.rk, m = this.look.me; let v = 0;
  const catches = (g, q) => {      // 控制住 g：旁邊接得上的隊友打得到多少
    const left = s.cc - Math.max(0, g.still - (s.delay || 0)); if (left < 0.25) return 0; let w = 0;
    for (const o of this.knownMates(now)) if (o.c && o.hpf > 0.15) { const e = hyp(o.x - g.x, o.y - g.y), R = this.shooter(o.c) ? 200 : 62; if (e < R + 90) w += dpsOf(this, o.c) * (e < R ? 1 : 1 - (e - R) / 90); }
    return Math.min(0.6, w * left * 0.5 / g.val) * q;
  };
  if (K.follow && s.cc >= 0.3) v += catches(f, p) * K.follow;
  if (K.multi && (s.dmg > 0 || s.cc > 0.2)) for (const g of this.near) {
    if (g === f || !g.seen || !this.hittable(g)) continue; let q = 0;
    if (s.shape === 'self') q = this.pSelf(g, s.r, s.delay);
    else if (s.shape === 'spot') { const x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d, e = hyp(g.x - x, g.y - y); q = e < s.r ? clamp((s.r - e) / 30, 0.3, 0.9) : 0; }
    else if (s.shape === 'cone') q = g.d < s.max && Math.abs(adiff(g.ang, a)) < s.arc * Math.PI / 360 ? 0.8 : 0;
    else if (s.shape === 'line' && k.pierce) q = g.d < s.max && Math.abs(Math.sin(adiff(g.ang, a))) * g.d < s.r + 4 && Math.cos(adiff(g.ang, a)) > 0 ? 0.6 : 0;
    if (q > 0) v += (Math.min(1, s.dmg * q / g.val) * 0.8 + (s.slow || 0) * 0.1 * q + (s.cc >= 0.3 ? catches(g, q) : 0)) * K.multi;
  }
  if (K.tworth && T.crewL[0]) v += this.traitWorth(k, s, f, T.crewL[0]) * K.tworth;
  return v;
};
/*
 * 控場、輔助的招對「隊友」的價值：單挑的打法資料只算自己打得出多少，所以會把這些招留著等自己的時機（例如巫妖等三層咒印）。
 * 旁邊有隊友一起打的時候，照罩得到幾個人、隊友打不打得到他們加分；原本覺得不值得放的，加上去划算就放。這是分工裡作用最大的一條。
 * 只列量過有幫助的：結界、三千大世界、淨化、香霧、撕皮、低語、毀滅之戟、斬首、血液擴散都試過（各六百多場），加了沒有比較好，照原本的時機放。
 *   team = 隊友這幾秒大概打得出他幾成的命（一個人實際上每秒大約 8 點，不是帳面上的三四十）
 */
const REAL = 8;
const over = (M, r, dly, fn) => { let v = 0; for (const g of M.near) if (g.seen && !g.t.npc && M.hittable(g)) { const p = M.pSelf(g, r, dly); if (p > 0.15) v += p * fn(g); } return v; };
const team = (M, g, sec) => { let n = 0; for (const o of M.knownMates(M.look.now)) if (o.c && o.hpf > 0.15 && hyp(o.x - g.x, o.y - g.y) < (M.shooter(o.c) ? 230 : 130)) n++; return (n + 0.7) * REAL * sec / g.val; };
const around = (M, x, y, r) => { let n = 0; for (const g of M.near) if (g.seen && !g.t.npc && M.hittable(g) && hyp(g.x - x, g.y - y) < r) n++; return n; };
// 隊友的大劍正舉著、這個人就在劍下：現在讓他多痛幾成，那一刀就多幾成（福爾圖娜的指引、道破）
const sworded = (M, g, up) => { const now = M.look.now; for (const o of M.knownMates(now)) { const w = Mind.hefty(o.c); if (w && o.k && o.k.act === ACT.HEFT && now - o.k.swT < w.windup && hyp(o.x - g.x, o.y - g.y) < w.range + 6) return up * w.damage / g.val + 0.12; } return 0; };
const TEAM_USE = {
  dread: (M, k) => over(M, k.radius, 0.05, (g) => (k.taken - 1) * team(M, g, k.duration) + 0.12),                             // 混亂：受傷變多、不能放技能
  vortex: (M, k, f) => (around(M, f.x, f.y, k.radius) - 1) * 0.2 + team(M, f, 1.2),                                          // 把人吸在一起
  gravearms: (M, k, f) => (around(M, f.x, f.y, k.radius) - 1) * 0.25 + team(M, f, 0.8),
  tether: (M, k, f) => Math.max(0, around(M, f.x, f.y, k.radius) - 1) * 0.28,                                                // 串起來一起痛
  guide: (M, k, f) => k.bonus * team(M, f, k.duration) + (M.tm.focus && M.tm.focus.who === f.id ? 0.06 : 0) + sworded(M, f, k.bonus),                 // 大家打他都更痛
  utter: (M, k, f) => (k.taken - 1) * team(M, f, k.duration) + Math.min(0.15, f.burst / 700) + sworded(M, f, k.taken - 1),
  abyss: (M, k, f) => (around(M, f.x, f.y, k.radius) - 1) * 0.18 + team(M, f, k.charm * 0.6),
  yulenight: (M, k) => over(M, 200, 0.3, () => 0.14) - 0.14,                                                                  // 他們全部看不遠
};
P.roleRate = function (k, s, f, now, r) {
  const T = this.tm, U = TEAM_USE[k.kind]; if (r && T.rk.awe && T.job && T.crewL[0] && this.aweHold(k, T.crewL[0])) return null; if (!U || !T.rk.ctrl || !this.ch.s.near || !T.job || f.t.npc) return r; const v = U(this, k, f) * T.rk.ctrl; if (!(v > 0)) return r;
  if (r) { r.v += v; return r; } const q = this.rateShape(k, s, f, now); if (q) { q.v += v; return q; }
  const w = v - this.price(k); if (w <= 0 || (s.wall && !f.los)) return null;
  if (s.shape === 'self') return { v: w, a: f.ang, d: f.d, tol: 9 };
  if (s.shape === 'spot') { if (f.d > s.max + s.r * 0.4) return null; this.leadTo(f, (s.delay || 0) * 0.8); return { v: w, a: this.la, d: Math.min(s.max, this.ld), tol: Math.atan2(s.r * 0.4, f.d) }; }
  if (s.shape === 'lock' && f.d < s.max - 5 && this.hittable(f)) return { v: w, a: f.ang, d: f.d, tol: 0.35 };
  return null;
};
module.exports = { KNOB };
