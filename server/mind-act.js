'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：選目標、選計畫、出手（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, STEP, armOf, spareCc, follow, clamp, adiff, SLOT } = require('./mind.js');
const { Nav, CELL } = require('./bots.js');       // 只用地圖的尋路

const IN = CFG.IN, FL = CFG.FL, DT = CFG.DT, PR = CFG.PLAYER_R, HR = CFG.HIT_R, D2R = Math.PI / 180;
const about = Book.about, P = Mind.prototype, SPOT = { x: 0, y: 0 };
const DIST = [12, 20, 30, 40, 55, 70, 90, 110, 130, 150, 180, 210, 250, 300];      // 比較「在多遠的地方打」時看的幾個距離
const AWAY = new Set(['retreat', 'kite', 'cut', 'deny', 'sneak', 'evade', 'gather', 'aid', 'flank', 'lurk', 'fake', 'behind', 'relief', 'follow', 'post', 'guide', 'ward', 'stay', 'probe', 'lamplure', 'frun', 'fmate', 'ftouch', 'fhunt', 'fescort', 'ftake', 'fheal', 'shelter', 'mangun']);                           // 這些計畫自己決定往哪裡走
const NONE = {};
const WINDOW = 3;                                                                   // 估一次交手大概幾秒

// ------------------------------------------------------------------ 目標與計畫
P.think = function (now) {
  const L = this.look;
  if (now >= (this.pickAt || 0) || !this.T || !this.T.on) { this.pickAt = now + 0.15; const t = this.pick(now); if (t !== this.T) { this.T = t; this.planAt = 0; } }
  if (now >= (this.planAt || 0)) { this.planAt = now + 0.24 + this.phase * 0.01; this.makePlan(now); }
  this.talk(now);                                                                    // V0.35：有沒有該跟隊友說的（mind-talk.js）
  this.reasonTick(now);                                                              // 推理模式：關鍵時刻才停下來想，一次算一小段（mind-reason.js）
  if (this.pb) this.pubTick(now);                                                    // V0.42：混戰裡跟別人說好的事（mind-pub.js）
  // 重的工作（尋路、找掩護）：整個房間的夢魘輪流，每一刻最多做一件
  if (this.job && this.turns.take(L.id, L.tick)) { const j = this.job; this.job = null; j(); }
};

P.pick = function (now) {
  let best = null, bs = -1e9; const m = this.look.me, B = Book.of(m.c);
  for (const f of this.foes.values()) {
    if (!f.on || (!f.seen && now - f.t.t > 2.5) || (this.pb && this.truced(f, now))) continue;      // truced：V0.42，說好停火
    let s = -f.d / 180 + (1 - f.hp / 150) * 0.6 + (f.seen ? 0.5 : -0.4) + (f.los ? 0.3 : 0);
    if (f === this.T) s += 0.3;
    if (f.id === this.hurtBy && now - this.hurtAt < 1.5) s += 0.25;
    if (f.t.fl & FL.INVULN) s -= 0.6;
    if (f.t.fl & FL.DOWN) s -= 0.3;
    if (f.still > 0.3) s += 0.3;
    const v = B.vs[f.t.c.id]; if (v && v.edge) s += v.edge * 0.4;
    if (B.prefer) s += B.prefer(this, f);
    if (this.roseSoft(f) && this.near.length > 1) s -= 0.35;      // V0.62：我的槍打不到她，有別人就先打別人
    if (f.t.c.dragonkin) s += this.wyrmPick(f, now);              // V0.63：林德蠕龍很硬——有別人就先打別人；龍鱗碎了、快長回來的時候補一下
    if (f.t.car) s += this.houndPick(f, now);                    // V0.64：車上有人的那一輛先打
    if (f.t.c.strings || f.t.jd > 0 || f.t.srnTo > now) s += this.ruPick(f, now);      // V0.68：如意先殺；寶珠快碎的先打
    if (f.t.c.warplate) s += this.impPick(f, now);               // V0.67：禁軍很硬——有別人就先打別人
    if (this.im.up[f.id] > now) s += 0.7;                         // V0.68.1：被龍吼掀到半空——跟上去打
    if (f.t.lu >= 0) s += this.lunarPick(f, now);                // V0.66：月長石混濁的月面騎士先打
    s += this.goalBoost(f) + this.heed(f, now) + this.teamPick(f, now) + this.reasonAim(f, now); if (this.pb) s += this.pubPick(f, now);
    if (s > bs) { bs = s; best = f; }
  }
  return best;
};

// 我（或對手）用某把武器、在距離 d 的時候，每秒大概能打出多少傷害
P.rateAt = function (a, d, turn, evade) {
  if (a.circle) return d > 60 ? 18 : 4;
  if (!a.gun) return d <= a.R - 4 ? a.dps * 0.9 : d <= a.R + 8 ? a.dps * 0.45 : 0;
  if (d > a.R * 0.97) return 0;
  const fly = d / a.speed + 0.12, keep = Math.exp(-turn * fly);
  return a.dps * clamp(keep * 0.95 * evade + (1 - keep) * 0.12, 0, 1) * Math.min(1, Math.atan2(HR, d) / Math.max(0.005, a.spread));
};
// 一招在距離 d 大概值多少傷害
P.skillAt = function (s, d, f) {
  if (!s.dmg) return 0;
  switch (s.shape) {
    case 'cone': case 'self': return d <= s.max - 4 ? s.dmg * 0.7 : 0;
    case 'lock': return d <= s.max - 4 ? s.dmg * 0.9 : 0;
    case 'spot': return d <= s.max + s.r * 0.4 ? s.dmg * (s.delay > 1 ? 0.3 : 0.55) : 0;
    case 'line': { if (d > s.max || d < s.min) return 0; const t = (s.speed ? d / s.speed : 0) + 0.15; return s.dmg * clamp((s.r + 4) / (f.sp * t + 1), 0.15, 0.9); }
  }
  return 0;
};
P.weaponsOf = function () {
  const L = this.look, m = L.me, out = [], sl = L.hud.sl;
  if (!sl) return [this.arm];
  for (const i of sl) {
    const w = WEAPONS[i]; if (i === m.w) { out.push(this.arm); continue; }
    if (!CH.weaponUnlocked(m.c, w.id, m.bits) || !CH.stageWeaponOpen(m.c, w.id, CH.lureOf(m.lx).stage) || (L.mode.guns === false && w.type === 'gun')) continue;
    out.push(armOf(m.c, i, m.bits, m.fl, m.lx, 0, (this.memo['arm' + i] || (this.memo['arm' + i] = {}))));
  }
  return out;
};

P.makePlan = function (now) {
  const L = this.look, m = L.me, f = this.T, B = Book.of(m.c);
  const pl = this.plan, was = pl.id;
  pl.band = null; pl.wB = 0; pl.wG = 1; pl.wR = 1; pl.cover = 0; pl.sprint = 0.5; pl.free = 0; pl.ambush = 0;
  // 耐心：盯著同一個人太久、誰都沒打到誰，就慢慢不管風險，自己去找破口（每次遇到人重新抽，兩邊才不會同時動）
  if (f && f.on && f.seen) { if (this.metId !== f.id || now - this.metSeen > 3) { this.metId = f.id; this.metAt = now; this.patience = 3 + this.rnd() * 5; } this.metSeen = now; }
  this.itch = f && f.on ? clamp((now - Math.max(this.metAt, this.lastGive, this.hurtAt) - this.patience) / 4, 0, 1) : 0;
  if (m.c.strings) {                                     // V0.68（如意）：沒有攻擊能力——跟在隊友後面；先照樣算一次利害（思維鏈要記）
    const on = f && f.on && (f.seen || now - f.t.t <= 1.2); if (on) { this.vs = (B.vs && B.vs[f.t.c.id]) || NONE; this.adv = 0.1; this.weigh(f, now, 0.1, false, this.hpf < 0.3); }
    if (this.ruPlan(f, now)) { if (pl.id !== was) this.stats.plans[pl.id] = (this.stats.plans[pl.id] || 0) + 1; this.settle(now, f); return; }
  }
  if (!f || !f.on || (!f.seen && now - f.t.t > 1.2)) { this.roam(now); pl.free = 1; this.dcLean(pl, now); }
  else {
    const vs = this.vs = (B.vs && B.vs[f.t.c.id]) || NONE;
    // 每個距離：我每秒打掉他幾成、他每秒打掉我幾成
    const arms = this.weaponsOf(), wall = this.walled(f, now), all = f.t.c.allSkills, his = this.hisKit; let best = 0, bs = -1e9, adv = 1, bw = this.arm;
    his.length = 0; if (all) for (const k of all) if (k && !k.evolved && !(k.weapon && k.weapon !== f.arm.w.id) && this.foeCd(f, k, now) < 1.5 && Mind.usable(f.t.c, k, f.t.bits, f.t.lx, f.t.skin)) his.push(about(k));
    for (const d of DIST) {
      let mine = 0, w = null, take = 0;
      for (const a of arms) { const r = this.unarmed && !a.gun ? 0 : this.rateAt(a, d, f.turn, 1) * (wall ? 0.1 : 1) * this.impSoft(f.t.c, a); if (r > mine) { mine = r; w = a; } }
      for (const k of this.ready) mine += this.skillAt(about(k), d, f) * this.impBite(f.t.c, k.kind, about(k)) / WINDOW;
      if (!(f.t.armless && !f.arm.bash)) take = this.rateAt(f.arm, d, 1.6, 0.8) * this.impSoft(m.c, f.arm);
      for (const k of his) take += this.skillAt(k, d, this.selfFoe) * 0.6 * (m.c.warplate && k.dmg > 0 ? Math.min(1, m.c.warplate.cap * 2 / k.dmg) : 1) / WINDOW;
      const a = mine / f.val, b = take / (m.hp + (L.hud.ar || 0) * 0.7 + (m.jd || 0)), sc = Math.log((a + 0.02) / (b + 0.02)) + Math.min(1, a * 4) * 0.9 - Math.abs(d - f.d) / 500;
      if (sc > bs) { bs = sc; best = d; adv = (a + 0.02) / (b + 0.02); bw = w || bw; }
    }
    if (vs.edge) adv *= 1 + vs.edge * (this.roleOn() && this.human(f.id) ? 0.3 : 0.5);      // V0.49：真人不一定照角色的套路打，少猜一點、多看記下來的習慣（mind-man.js）
    this.adv = adv;
    const kill = f.hpe < 30 || f.hp / f.t.max < 0.22, dying = this.hpf < 0.3 + this.roleEarly();
    const id = this.weigh(f, now, adv, kill, dying);      // V0.35：利害分析（mind-chain.js）。單挑的時候：adv 0.8 以上或殺得掉就開打、快死了又打不贏就退
    pl.id = id;
    if (bw.gun) pl.band = [Math.max(24, best - 18), best + 24]; else pl.band = [bw.R * 0.35, bw.R - 5];
    pl.wB = id === 'press' ? 0.3 : 0.22;
    if (id === 'retreat') { pl.band = [220, 400]; pl.wB = 0.25; pl.cover = 0.35; pl.wG = 0.5; pl.wR = 1.3; pl.sprint = 1; this.seekHelp(now); }
    if (kill) { pl.wG = 1.4; pl.wR = 0.8; pl.sprint = 1; }
    else if (this.itch && !dying) { pl.wG *= 1 + this.itch * 0.8; pl.wR *= 1 - this.itch * 0.45; if (pl.band && !bw.gun) pl.wB += this.itch * 0.3; }
    { const b = vs.band || (B.band && id !== 'retreat' && B.band(this, f)); if (b) pl.band = b.slice(); }
    if (this.dazed(f, now) && !dying) { pl.wG *= 1.4; pl.wR *= 0.55; pl.sprint = 1; if (!bw.gun) pl.wB += 0.3; }      // 他剛被我閃到：趁現在貼上去
    // 他正強（限時的強化、舉著盾衝過來…）：打不死他就先拉開，等他的時間過去
    if (!kill && !this.ch.rush && (Book.strong(this.viewOf(f)) > 0.5 || now - f.scarT < 3)) this.waitOut(f, pl, now);      // scarT：V0.43，他的面具剛碎，變快了
    this.tempo(f, pl);
    this.situation(f, pl, now);
    if (this.look.pods.length) this.bandBold(pl, now);      // V0.48：快到從頭再奏
    if (B.plan) B.plan(this, f, pl, now);
    if (f.t.car) this.carFlank(f, pl, now);                 // V0.64：對手是有正面裝甲的車——在它正面的近戰繞到車尾
    this.ruFoe(f, pl, now); this.ruBold(f, pl, now);        // V0.68：他身上有高山流水——拉開拖時間；我身上有——壓上去
    if (f.t.c.doctrine) this.dcFoe(f, pl, now);      // V0.71：對手是傷害控制——她的電擊和處決好了就拉開
    if (f.t.c.warplate) this.impFoe(f, pl, now); else this.impShelter(f, pl, now);      // V0.67：對手是禁軍——暴怒拉開、不站牆前、繞到盾後；隊友是禁軍——躲在他盾後打
    if (f.t.lu >= 0) this.lunarFoe(f, pl, now);             // V0.66：對手是月面騎士——混濁的時候全力進攻、近戰繞到盾的背後
    if (f.t.fl & FL.INVULN && f.t.c.moths) this.ch.said = { id: 'wait', why: 'notme' };      // V0.53：「我不在此處」
    if (f.t.fl & FL.INVULN) { const R = f.arm.gun ? 90 : f.arm.R; pl.id = 'wait'; pl.band = [R + 50, R + 150]; pl.wB = 0.35; pl.wG = 0.1; }      // 剛重生、施放中無敵：打了也沒用，先拉開
    else if (!AWAY.has(pl.id) && pl.id !== 'last') this.tactic(f, pl, vs, kill || this.ch.rush);
    this.rival(f, pl, now, kill);                                        // V0.34.1：特別強的角色照另一套規矩（mind-rival.js）
    this.linkBand(f, pl);
    if (this.look.lamp && !AWAY.has(pl.id)) this.lampLure(f, pl, now);      // V0.54：引他走到水晶燈底下
    if (this.look.war) {                                                    // V0.73：躲炮擊、去上機槍、不直衝有人的機槍
      this.warPlan(f, pl, now, AWAY.has(pl.id));
      if (pl.id === 'shelter') { if (pl.id !== was) this.stats.plans[pl.id] = (this.stats.plans[pl.id] || 0) + 1; this.settle(now, f); return; }      // 炮彈不等人：隊友說的、講好的戰術都先放一邊
    }
    if (this.look.map.tokyo && !this.trainRide(pl, now) && !AWAY.has(pl.id)) this.towerShy(f, pl, now);      // V0.60：趕上車逃走；不追出鋼梁
    if (f.ring) this.breakRing(f, pl, now); else if (this.look.myTraps.length && !AWAY.has(pl.id)) this.lure(f, pl, now);
    // 前面的打法已經排了要走去哪裡的話，先放一邊：答應隊友的事、模式的目標、跟隊友講好的（V0.35，mind-talk.js）依序看要不要改，都不改才照原本的
    const path = this.job; this.job = null; const ob = this.tm.on && !this.playing(f) ? this.obey(f, pl, now) : 0;      // V0.42：隊長的指令最先（mind-order.js）；1 = 往哪裡走決定了、2 = 照打，但下面這些先不管
    const word = ob || this.playing(f) ? 0 : this.dcLean(pl, now) ? 1 : this.keepWord(f, pl, now), done = ob === 1 || (!ob && (this.bandWalk(f, pl, now) || this.bandPlan(f, pl, now))) || word === 1 || (!ob && !word && this.askPlan(f, pl, now)) || (!ob && !word && !this.toHold() && this.errand(f, pl, now)) || (!ob && (this.tm.on && this.tm.deal && (this.playMove(f, pl, now) || (!this.playing(f) && this.callPlan(f, pl, now)))) || (!this.playing(f) && (this.teamPlan(f, pl, now) || (!ob && this.rolePlan(f, pl, now))))); if (!done && !this.job) this.job = path;
    if (!done && !ob && !word && !this.playing(f) && this.reasonPlan(f, pl, now, kill)) { /* 推理的結論決定了往哪裡走（mind-reason.js） */ }
    else if (!done && pl.cover <= 0 && !AWAY.has(pl.id)) {
      if (!f.los) { if (!f.seen && this.reasonOnce('trap:' + f.id, f.t.t)) this.reasonAsk('chase', 'trap', f.id, now); this.around(f, pl, now); }      // 要追進看不到的地方：先想一下是不是陷阱
      else if ((!f.clear || f.d > 260) && pl.band && f.d > pl.band[1] + 6) { pl.free = 0.9; this.goTo(f.x, f.y, now); }      // 看得到人、但中間有東西擋著走不過去：照路走
    }
  }
  if (pl.id !== was) this.stats.plans[pl.id] = (this.stats.plans[pl.id] || 0) + 1;
  this.settle(now, f);                                   // 走完一次思維鏈，留下記錄
};

/*
 * 對這個角色的打法（打法資料的 vs）：
 *   key   他的關鍵技能：還沒交出來之前待在 idle 的距離，等他放掉（或等太久失去耐心）才進去
 *   way   'close' 貼上去打、'far' 保持距離，只在他動不了的時候靠近、'raid' 正面打不贏：等 by 那一招好了衝進去打一輪，沒好就離他遠一點
 *   cover 他打得比我遠：還沒貼到他身邊以前，走看不到的路線（躲在牆後，等他自己走近）
 */
P.tactic = function (f, pl, vs, kill) {
  if (kill || f.still > 0.35 || f.ring) return;
  if (vs.key && this.itch < 0.5 && this.hpf > 0.25) {
    let up = false; for (const q of vs.key) { const k = CH.skillOfKind(f.t.c, q); if (k && this.foeCd(f, k) < 0.4 && Mind.usable(f.t.c, k, f.t.bits, f.t.lx, f.t.skin)) up = true; }
    if (up) { pl.id = 'bait'; pl.band = (vs.idle || [f.arm.R + 40, f.arm.R + 110]).slice(); pl.wB = 0.45; pl.wG *= 0.7; pl.sprint = Math.max(pl.sprint, 0.6); return; }
  }
  if (vs.way === 'raid' && !this.arm.gun && this.itch < 0.6) {
    const now = this.look.now, k = this.has(vs.by || 'dash') || CH.skillOfKind(this.look.me.c, vs.by || 'dash'), on = k && now - (this.castAt[k.uid] || -9) < (vs.stay || 0.95), up = this.mineCd(vs.by || 'dash') < 0.25;
    if (on || f.still > 0.15) return;                                // 正在打這一輪
    if (up) { pl.id = 'poke'; pl.band = (vs.band || [52, 118]).slice(); pl.wB = 0.35; pl.sprint = Math.max(pl.sprint, 0.6); }
    else { pl.id = 'kite'; pl.band = [f.arm.R + 48, f.arm.R + 170]; pl.wB = 0.45; pl.wG = 0.35; pl.sprint = 1; if (f.d < f.arm.R + 46) this.flee(f, now, 0.35); }
    return;
  }
  if (vs.cover && f.d > this.arm.R + 34 && this.itch < 0.6) { pl.cover = vs.cover; pl.wB *= 0.6; }
  if (vs.way === 'close') { const R = this.arm.gun ? 30 : this.arm.R; pl.band = [R * 0.35, R - 5]; pl.wB = 0.4; pl.sprint = 1; if (pl.id === 'poke' || pl.id === 'farm') pl.id = 'press'; }
  else if (vs.way === 'far') { pl.band = (vs.band || [f.arm.R + 26, f.arm.R + 90]).slice(); pl.wB = 0.4; pl.wG *= 0.75; if (pl.id === 'press') pl.id = 'poke'; }
};

// 他的盾舉著、而且面對我：普攻和子彈都打不進去
P.walled = function (f, now) { return (f.t.fl & FL.BLOCK) !== 0 && f.t.brokenTo < now && Math.abs(adiff(f.t.aim, f.ang + Math.PI)) < 1.45; };
// 等他的強勢時間過去：退到他搆不到的地方，順便往空曠的地方走。跑不贏他就算了，照原本的打
P.waitOut = function (f, pl, now) {
  const gun = f.arm.gun, R = gun ? 0 : f.arm.R; if (gun || this.spd * 1.25 < f.sp) return false;
  pl.id = 'kite'; pl.band = [R + 45, R + 150]; pl.wB = 0.4; pl.wG = 0.35; pl.sprint = 1; if (f.d < R + 40) this.flee(f, now, 0.35); return true;
};
// 看得到人（鏡頭從上面看，牆擋不住視線）但中間隔著牆：他正往這裡來的話，不要跑去牆角跟他撞在一起，退開一點、在空曠的地方等他出來；
// 他不來才繞過去
P.around = function (f, pl, now) {
  const m = this.look.me, w = this.wait;
  if (w.id !== f.id || now - w.last > 1) { w.id = f.id; w.t = now; w.d = f.d; }
  w.last = now;
  const coming = f.v > 40 && (-(f.vx * Math.cos(f.ang) + f.vy * Math.sin(f.ang)) > 10 || f.d < w.d - 20);
  if (coming) { w.t = now; w.d = f.d; }
  if (f.d < 240 && (coming || now - w.t < 0.9)) { const lo = pl.ambush || 105; pl.band = [lo, lo + 70]; pl.wB = 0.35; return; }
  pl.free = 1; this.goTo(f.x, f.y, now);
};

// 逃跑、拉開距離：挑一個離對手遠、路上不會經過他、又空曠的地方（尋路排隊做）
P.flee = function (f, now, w) {
  const pl = this.plan, m = this.look.me; pl.free = w || 0.6;
  if (this.away && now < this.away.until && hyp(this.away.x - m.x, this.away.y - m.y) > 40) { this.goTo(this.away.x, this.away.y, now); return; }
  const map = this.look.map, open = Mind.spacious(map); let b = null, bv = -1e9;
  const tryAt = (x, y, more) => {
    const dx = x - m.x, dy = y - m.y, d = hyp(dx, dy); if (d < 70) return;
    const to = Math.cos(Math.atan2(dy, dx) - f.ang), v = Math.min(400, hyp(x - f.x, y - f.y)) / 200 - d / 500 - Math.max(0, to) * 1.2 + open(x, y) + more + this.rnd() * 0.3;
    if (v > bv) { bv = v; b = { x, y }; }
  };
  for (const s of map.spawns) tryAt(s.x, s.y, 0); for (const s of map.supplies) tryAt(s.x, s.y, 0);
  for (const q of this.look.points) if (q.up) { const g = this.gainOf(q.kind); if (g > 10) tryAt(q.x, q.y, g / 25); }
  if (this.look.map.tokyo) for (const l of this.tokyoExits()) tryAt(l.x, l.y, l.more);      // V0.60：樓梯、電梯也是一條退路
  if (b) { this.away = { x: b.x, y: b.y, until: now + 1.5 }; this.goTo(b.x, b.y, now); }
};

// 手上沒有目標：聽到聲音的地方 → 最後看到人的地方 → 缺什麼去拿什麼 → 到處找
P.roam = function (now) {
  const L = this.look, m = L.me, pl = this.plan; pl.id = 'roam'; pl.sprint = 0.3; this.stance = ''; if (this.tm.on && this.obeyIdle(now, pl)) return;      // V0.42
  if (this.bandWalk(null, pl, now) || this.bandIdle(now, pl)) return;                        // V0.47：指揮去登台、守台、拆台（mind-band.js）
  if (this.look.war && this.warIdle(now, pl)) return;                                         // V0.73：炮擊快來了待在戰壕裡、去上機槍
  let g = null, gs = 0;
  const o = this.objective(now); if (this.teamGo(now, o)) return;
  if (o) { this.goTo(o.x, o.y, now); pl.id = o.id; pl.sprint = o.run === false ? 0 : 1; return; }
  if (this.escort(now, pl) || this.shy(now, pl) || this.together(now, pl)) return;      // together：V0.35，跟隊友一起走（mind-talk.js）
  { const s = this.loot(this.hpf < 0.6 ? 700 : 420, 15); if (s) { this.goTo(s.x, s.y, now); pl.id = 'loot'; pl.sprint = 1; return; } }
  if (this.wy.fled && this.wyrmHold(now, pl)) return;                                       // V0.63：林德蠕龍不追跑遠的人
  if (this.reasonHunt(now, pl)) return;                                                     // 推理出他在哪：去那裡找、或守著等他過來（mind-reason.js）
  let gf = null;
  for (const h of L.heard) { const age = now - h.t; if (age > 5 || this.wary(h.x, h.y, now) || this.mateNoise(h, now)) continue; const v = 1 - age / 5 + (h.kind === 'shot' || h.kind === 'fight' ? 0.4 : 0) - hyp(h.x - m.x, h.y - m.y) / 900; if (v > gs) { gs = v; g = h; } }
  for (const f of this.foes.values()) if (f.t.alive) { const age = now - f.t.t; if (age < MEM_HUNT && !this.wary(f.t.x, f.t.y, now) && !this.reasonShy(f.id, now)) { const v = 1.3 - age / MEM_HUNT - f.d / 1200; if (v > gs) { gs = v; gf = f; g = { x: f.t.x + clamp(f.t.vx, -90, 90) * 0.6, y: f.t.y + clamp(f.t.vy, -90, 90) * 0.6 }; } } }
  if (gf && !gf.t.npc && this.reasonOnce('trap:' + gf.id, gf.t.t)) this.reasonAsk('chase', 'trap', gf.id, now);                          // 要去他最後出現的地方找：先想一下是不是陷阱
  if (gf && L.map.tokyo) g = this.tokyoTrail(gf, g, now);                       // V0.60：他走樓梯跑了，跟過去
  if (g) { this.scout = null; this.goTo(g.x, g.y, now); pl.id = 'hunt'; return; }
  if (L.map.tokyo) { const s = this.tokyoGoal(now); if (s) { this.scout = null; this.goTo(s.x, s.y, now); pl.id = s.id; pl.sprint = 0.5; return; } }      // V0.60：上塔拿補給、去地鐵站看看
  if (L.lamp) { const s = this.lampGoal(); if (s) { this.scout = null; this.goTo(s.x, s.y, now); pl.id = 'lampset'; return; } }      // V0.54：趁沒有人的時候先去把水晶燈打殘
  // 沒有線索：挑一個沒去過的補給點或出生點走過去
  if (!this.scout || hyp(this.scout.x - m.x, this.scout.y - m.y) < 50 || now > this.scout.until) {
    const c = L.map.supplies.concat(L.map.spawns, L.lamp ? this.lampSpots() : [], L.war ? this.warSpots() : []); let b = null, bv = -1e9;      // V0.73：戰壕兩邊各守各的會遇不到人，多往中間和對面走；V0.54：歌劇院的大廳也常常去看看
    for (let i = 0; i < 6; i++) { const s = c[Math.floor(this.rnd() * c.length)], d = hyp(s.x - m.x, s.y - m.y), v = (d > 120 ? 1 : 0) - Math.abs(d - 300) / 300 + this.rnd() * 0.6 - (this.wary(s.x, s.y, now) ? 2 : 0); if (v > bv) { bv = v; b = s; } }
    this.scout = { x: b.x, y: b.y, until: now + 12 };
  }
  this.goTo(this.scout.x, this.scout.y, now);
};
const MEM_HUNT = 8;

// 地上的東西對我值多少（換算成幾點生命）：急救包、補給箱看缺多少血，護甲片看還裝得下多少
P.gainOf = function (kind) {
  const m = this.look.me, h = this.look.hud, miss = m.max - m.hp;
  if (kind === 3) return miss < 8 ? 0 : Math.min(40, miss);
  if (kind === 4) { const cap = CFG.ITEMS.armor.max * ((m.c.scales && m.c.scales.mult) || 1) - (h.ar || 0); return cap < 6 ? 0 : Math.min(30, cap) * 0.9; }
  if (kind === 6) return 30 - (m.lar || 0) < 8 ? 0 : (30 - (m.lar || 0)) * 1.1;      // V0.54：半邊面具——全額吸收，還會把狀態藏起來
  if (kind === 5) return this.lo.t && h.th && h.th[1] === 0 ? 8 : 0;
  return 0;
};
// 這附近值得去拿的東西：回傳最划算的 { x, y, gain, i 補給箱第幾個 }
P.loot = function (max, least, ok) {      // ok(x, y, 補多少, 多遠)（V0.49，可省略）：這個地方值不值得去
  const L = this.look, m = L.me; let b = null, bv = 0;
  const put = (x, y, gain, i) => { if (gain < (least || 1)) return; const d = hyp(x - m.x, y - m.y); if (d > max || (ok && !ok(x, y, gain, d))) return; let v = gain / (d + 90); for (const f of this.foes.values()) if (f.on && hyp(f.x - x, f.y - y) < d * 0.8) v *= 0.5; if (v > bv) { bv = v; b = { x, y, gain, i }; } };
  for (const q of L.points) if (q.up) put(q.x, q.y, this.gainOf(q.kind));
  for (const q of L.items.values()) if (q.kind === 6) put(q.x, q.y, this.gainOf(6));      // V0.54：看到地上有半邊面具
  const box = this.gainOf(3); if (box) L.supply.forEach((s, i) => { if (s.up && !((this.memo.dud || {})[i] > L.now)) { const q = standBy(L.map, s); if (q) put(q.x, q.y, box * 0.9, i); } });
  return b;
};
// 補給箱常常靠著牆或箱子：站在哪裡才按得到 F（只跟地圖有關，算一次就好）
const STAND = new WeakMap();
function standBy(map, s) {
  let o = STAND.get(map); if (!o) STAND.set(map, (o = new Map())); const key = s.x + ',' + s.y; if (o.has(key)) return o.get(key);
  // 補給箱本身會擋人：挑按得到的範圍裡、走得到、旁邊最空的那一格
  const nav = Nav.of(map), n = Math.ceil(CFG.SUPPLY_RADIUS / CELL), ci = Math.round(s.x / CELL), cj = Math.round(s.y / CELL); let b = null, bv = -1e9;
  for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) {
    if (i < 1 || j < 1 || i >= nav.cols - 1 || j >= nav.rows - 1 || !nav.walk[j * nav.cols + i]) continue; const x = i * CELL, y = j * CELL, d = hyp(x - s.x, y - s.y); if (d > CFG.SUPPLY_RADIUS - 1.5) continue;
    let v = -d; for (let q = -1; q <= 1; q++) for (let r = -1; r <= 1; r++) v += nav.walk[(j + r) * nav.cols + i + q] * 0.3; if (v > bv) { bv = v; b = { x, y }; }
  }
  o.set(key, b); return b;
}
P.seekHelp = function (now) {
  const m = this.look.me, f = this.T, s = this.loot(420, 15);
  if (s && (!f || hyp(s.x - f.x, s.y - f.y) > hyp(s.x - m.x, s.y - m.y) * 0.9)) { this.goTo(s.x, s.y, now); this.plan.free = 0.6; return true; }
  return false;
};
// 站在補給箱旁邊就用（按 F）
P.useSupply = function (now) {
  const L = this.look, m = L.me; if (this.gainOf(3) < 12 || now < (this.useAt || 0) || !this.hand.use) return;
  for (let i = 0; i < L.supply.length; i++) { const s = L.supply[i]; if (!s.up || hyp(s.x - m.x, s.y - m.y) > CFG.SUPPLY_RADIUS) continue; const d = this.memo.dud || (this.memo.dud = {}), k = this.memo.tried || (this.memo.tried = {}); this.hand.use(i); this.useAt = now + 0.5; k[i] = (k[i] || 0) + 1; if (k[i] > 3) { d[i] = now + 15; k[i] = 0; } return; }      // 按了好幾次都沒反應：先當它是空的
};

// ------------------------------------------------------------------ 出手
P.act = function (now) {
  const L = this.look, m = L.me, f = this.T, B = Book.of(m.c);
  if (L.hud.gq || this.tossBy) this.tossReply(now); if (!L.hud.gq) this.useSupply(now);      // V0.45：有隊友要丟我的時候 F 是同意，先想好再按
  if (f && f.on) this.look2(f.ang, f.d, 1); if (this.pb) this.pubLook(now);
  if (m.c.warplate && this.impFree()) { this.intent = null; return; }      // V0.67：被混亂、沉默、恐懼——牢不可破放得出來
  if (this.breakFree()) { this.intent = null; return; }                 // V0.43：被控制時也按得出來的那一招
  if (this.helpless) { this.intent = null; return; }
  if (m.c.strings) { this.ruAct(now, f); return; }                       // V0.68（如意）：沒有普攻，只放技能、丟投擲物（mind-ruyi.js）
  if (m.c.warplate && this.impHold(now, f)) return;                      // V0.67（禁軍）：蓄力中要一直按著、對準了才放開；衝鋒中什麼都不按
  if (m.c.luster && this.lunarHold(now, f)) return;                      // V0.66（月面騎士）：舉槍瞄準中要一直按著、對準了才放開；騰空、連擊中什麼都不按
  if (m.c.aux && m.c.aux.kind === 'medkit' && this.dcMedic(now)) return;      // V0.71（傷害控制）：隊友殘血先治療；施放中什麼都不按
  if (this.wind) { this.guide(now); return; }
  if (this.heftAim(now) || this.tossAim(now)) { this.intent = null; return; }      // V0.45：舉著大劍、抓著隊友
  if (this.look.nades.length && this.shield(now)) return;
  if (this.tm.play && this.playAct(now)) return;                        // V0.38：照戰術輪到我放的那一招
  if (this.arm.circle && this.scope(now)) return;
  if (this.dive(now) || this.maulSlip(now) || this.slip(now, f) || (f && this.bolt(f, now)) || this.idle(now)) return;
  if (this.look.hud.gl && this.tossTick(now)) return;                   // V0.45：請隊友讓我丟出去
  if (B.step && B.step(this, f, now)) return;
  if (!f || !f.on || (!f.seen && now - f.t.t > 0.7)) { this.intent = null; if (!(L.lamp && this.lampPrep(now))) this.glance(now); this.guard(now); return; }
  if (this.intent && !this.doIntent(now)) this.intent = null;
  if (!this.intent) this.choose(now, f);
  if (!this.intent) { this.swapSet(now, f); this.changeWeapon(now, f); }
  this.toss(now, f);
  this.attack(now, f);
  this.guard(now);
};

// 沒有人可以打：看著要走的方向，聽到聲音就轉過去看
P.glance = function (now) {
  const L = this.look, m = L.me; let g = null, gt = now - 1.6;
  { const k = this.wy.peek; if (k && now < k.until) { this.look2(Math.atan2(k.y - m.y, k.x - m.x), Math.min(170, hyp(k.x - m.x, k.y - m.y)), 0.6); return; } }      // V0.63：皮行者多看一眼地上的龍鱗
  for (const h of L.heard) if (h.t > gt) { gt = h.t; g = h; }
  if (g) { this.look2(Math.atan2(g.y - m.y, g.x - m.x), 170, 0.5); return; }
  if (this.stance && this.want) return;                                  // 正在躲人：看著他會來的那一邊（shy 指好了）
  const w = this.waypoint; if (w) this.look2(Math.atan2(w.y - m.y, w.x - m.x), 140, 0.3);
};

/*
 * 一招現在值不值得放：回傳 { v 分數, a 準心角度, d 準心距離, tol 角度可以差多少 }，不划算回傳 null。
 * 分數 = 打掉對方幾成的命 × 打得中的機率 + 控制 − 價錢（冷卻愈久愈珍惜）
 */
P.rate = function (k, f, now) {
  const m = this.look.me, B = Book.of(m.c), s = about(k, this.arm.hun), own = (B.use && B.use[k.kind]) || Book.USE[k.kind];
  const soft = (u) => (u && this.ruFree(f.t) ? this.ruRate(k, s, f, u) : u && f.t.c.dragonkin ? this.wyrmRate(k, s, f, u) : u && f.t.lu >= 0 ? this.lunarRate(k, s, f, u) : u && f.t.c.warplate ? this.impRate(k, s, f, u) : u);      // V0.63：類龍種不吃控制——純控制的招不丟在他身上；V0.66：月長石亮著的時候魅惑、恐懼、混亂沒有用
  if (own) { const r = own(this, k, f, s, now); if (r !== undefined) return soft(this.tm.job ? this.roleRate(k, s, f, now, r) : r); }      // roleRate：V0.49，對隊友的價值（mind-role.js）
  const r = this.rateShape(k, s, f, now); return soft(this.tm.job ? this.roleRate(k, s, f, now, r) : r);
};
P.price = function (k) { const id = this.plan.id; return (0.08 + k.cooldown * 0.005) * (id === 'last' ? 0 : id === 'press' ? 0.8 : id === 'poke' ? 1 : 1.3); };
P.worth = function (f, dmg, p, more, slow) {
  const e = dmg * p; return Math.min(1, e / f.val) + (e >= f.hpe * 0.95 ? 0.35 : 0) + Math.min(0.7, (more || 0) / f.val) * p + (slow || 0) * 0.15 * p;
};
// 放這一招的時候自己有一段時間動不了：那段時間裡他有空，又有東西好了，就會被他打回來。p = 我這一招打中（把他打暈）的機率
P.risk = function (s, f, p) {
  const lock = s.lock; if (lock < 0.12 || s.safe) return 0;
  const hit = (s.wind ? 0 : s.delay) + (s.speed ? f.d / s.speed : 0), m = this.look.me, hp = m.hp + Math.min(m.hp, this.look.hud.ar || 0) * 0.8;
  let worst = 0; const near = s.rush ? 0.45 : 1;                            // 衝出去的話多半會離他遠一點
  for (let i = 0; i < 2; i++) {                                             // 打中（他會暈到什麼時候）、沒打中各算一次
    const free = lock - Math.max(f.still, i ? 0 : s.cc ? hit + s.cc : 0); if (free <= 0) continue; const w = i ? 1 - p : p; let loss = 0;
    for (const n of f.near) { if (f.d > n.R + 26 || n.ram) continue;
      if (n.firm) { const e = f.t.swT + n.wu - this.look.now; if (e > 0 && e < lock + 0.15) loss = Math.max(loss, n.dmg); }      // V0.45：大劍已經舉起來了，打暈他也停不下來
      if (n.beats) { let sum = 0; for (const b of n.beats) if (b[0] > this.look.now + 0.1 && b[0] < this.look.now + lock) sum += b[1]; loss = Math.max(loss, sum); continue; }      // 他正在連斬：站著放技能就會把剩下的每一刀都吃完
      const left = free - Math.max(0, n.k ? this.foeCd(f, n.k) : f.ready) - n.wu; if (left > 0) loss = Math.max(loss, n.dmg * (n.k ? 0.6 : 1 + Math.floor(left / n.cd)) * Math.min(1, left / 0.2)); }
    for (const l of f.line) { if (f.d > l.max + 10) continue; const left = free - (l.at ? Math.max(0, l.at - this.look.now) : l.k ? Math.max(0, this.foeCd(f, l.k)) : 0) - (l.speed ? f.d / l.speed : 0); if (left > 0) loss = Math.max(loss, l.gun ? l.dmg * 2 * left : l.dmg * 0.65 * Math.min(1, left / 0.2)); }
    worst += Math.min(1, loss / hp) * w * (i ? near : 1);
  }
  return worst;
};
// 他正在蓄力：在他放出來之前（at 那一刻）把他打暈，可以省下多少
P.stops = function (f, at) { const w = f.wind; if (!w || w.at < at + 0.03) return 0; const m = this.look.me; return Math.min(0.6, w.s.dmg / m.hp * 0.5); };
P.followUp = function (k, s, f) {
  const m = this.look.me; let go = 0;
  if (s.rush && s.cc) { const w = this.look.map.raycast(m.x, m.y, m.x + Math.cos(f.ang) * s.max, m.y + Math.sin(f.ang) * s.max); go = w ? Math.max(20, hyp(w.x - m.x, w.y - m.y) - PR) : 0; }      // 他後面有牆的話，衝過去會停在他旁邊
  return follow(this.ready, k, spareCc(s, f.d, go, this.mounted ? 240 : this.spd * 1.5), this.arm, this.unarmed || false);
};
P.rateShape = function (k, s, f, now) {
  if (!this.hittable(f) || (s.wall && !f.los)) return null;
  if (f.ring && (s.shape === 'line' || s.rush || s.lock > 0.8)) return null;                 // 中間隔著結界：飛過去的、自己衝過去的都會被擋下來
  if (s.lock > 0.25 && !s.cc && s.dmg < f.hpe && this.beating(f, now) > 0) return null;      // 他正在連斬：先閃，等他砍完再還手（打得斷、打得死他的招例外）
  const w = this.price(k);
  let p = 0, a = f.ang, d = f.d, tol = 0.3;
  switch (s.shape) {
    case 'line': {
      if (f.rush && s.rush && f.rush.d > s.max - 4) return null;
      const far = s.rush ? s.max + (f.chase ? f.v : f.away ? -f.v : 0) * (s.max / s.speed) * 0.8 - 6 : s.max;      // 他正衝過來的話，遠一點就可以放
      if (f.d > far || f.d < s.min || (s.rush && !f.clear)) return null;
      p = this.memo.p = this.pLine(f, s.speed, s.r, s.wind ? 0 : s.delay);
      this.leadTo(f, (s.speed ? f.d / s.speed : 0) + (s.wind ? 0 : s.delay)); a = this.la; d = this.ld; tol = Math.max(0.05, Math.atan2(s.r * 0.6, f.d));
      break;
    }
    case 'cone': if (f.d > s.max - 2) return null; p = this.pSelf(f, s.max, s.delay + (s.speed ? f.d / s.speed : 0) + (s.time || 0) * 0.45); tol = s.arc * D2R * 0.3; break;
    case 'self': p = this.pSelf(f, s.r, s.delay); tol = 9; break;
    case 'spot': {
      if (f.d > s.max + s.r * 0.4) return null;
      p = this.pSpot(f, s.r, s.delay); this.leadTo(f, s.delay * 0.8); a = this.la; d = Math.min(s.max, this.ld); tol = Math.atan2(s.r * 0.4, f.d);
      if (s.group && this.crowd(f, s.r) < s.group) return null;
      break;
    }
    case 'lock': if (f.d > s.max - 5) return null; p = 0.96; tol = 0.35; break;
    default: return null;
  }
  const v = this.worth(f, s.dmg, p, this.followUp(k, s, f), s.slow) + (this.tm.job ? this.roleWorth(k, s, f, p, a, d, now) : 0) + this.mothBreak(f, s, k) * p + this.roseBreak(f, s) * p + this.lunarEdge(f, s, k) * p + (this.roseSoft(f) ? 0.12 : 0) + (s.cc > 0.2 && !s.wind ? this.stops(f, now + s.delay + (s.speed ? f.d / s.speed : 0)) * p : 0) - w - (this.plan.id === 'last' ? 0 : this.risk(s, f, p) * 0.8);
  return v > 0 ? { v, a, d, tol } : null;
};
P.crowd = function (f, r) { let n = 0; for (const g of this.foes.values()) if (g.on && g.seen && hyp(g.x - f.x, g.y - f.y) <= r) n++; return n; };
// 準心要指在哪裡才打得到 t 秒之後的他
P.leadTo = function (f, t) { const m = this.look.me, o = this.where(f, t, SPOT); this.la = Math.atan2(o.y - m.y, o.x - m.x); this.ld = hyp(o.x - m.x, o.y - m.y); };

// 這一招現在放會不會害到自己：衝過去的路上、或停下來的地方有陷阱、快爆炸的東西；放的時候自己動不了，腳下卻正要出事
P.unsafe = function (k, s, u) {
  const m = this.look.me, Z = this.zones; if (!Z || !Z.length) return false; const a = u.a === undefined ? this.aim : u.a, go = s.rush ? s.max || 0 : 0, lock = s.safe ? 0 : s.lock;
  for (const z of Z) {
    if (z.cage) continue;                                                // 結界落下來不會痛，只是被關住
    if (go) {
      const dx = z.x - m.x, dy = z.y - m.y, al = dx * Math.cos(a) + dy * Math.sin(a), of = Math.abs(dy * Math.cos(a) - dx * Math.sin(a)), end = hyp(m.x + Math.cos(a) * go - z.x, m.y + Math.sin(a) * go - z.y);
      if (z.touch && of < z.r && al > -z.r && al < go + z.r && z.from < 0.5) return true;
      if (z.burst && z.at < 1.2 && (end < z.r + 8 || of < z.r && al > 0 && al < go && z.at < 0.4)) return true;
    }
    if (lock > 0.25 && hyp(m.x - z.x, m.y - z.y) < z.r + 2 && (z.touch ? z.from < lock : z.burst ? z.at < lock : z.dps > 20 && z.from < lock && z.to > 0.2)) return true;
  }
  return false;
};
P.choose = function (now, f) {
  if (this.busy || this.muted || now < (this.castNext || 0)) return;
  if ((this.look.me.fl & FL.SWING) && !this.arm.bash && now < this.swAt + this.arm.wu + 0.05) return;      // 這一下還沒揮完
  let b = null, bk = null;
  for (const k of this.ready) { if (this.spills(k.kind)) continue; let u = this.rate(k, f, now); if (this.stance) u = this.stall(k, u, f, now); if (u) u.v += this.linkBonus(k, f, now) + this.teamCast(k, f, now); if (u && u.v > 0) u.v += this.reasonCast(k, f, now, u); if (u && u.v > 0 && (!b || u.v > b.v) && !this.unsafe(k, about(k), u)) { b = u; bk = k; } }
  if (!b || (this.tm.on && this.playFirst(bk, f, now))) return;      // V0.38：旁邊的隊友配合得上，先喊戰術再一起放
  this.intent = { k: bk, f, until: now + 0.3, v: b.v };
  if (!this.doIntent(now)) this.intent = null; else this.teamCall(bk, f, now);
};
// 已經決定要放：準心轉過去，對準了就按下去
P.doIntent = function (now) {
  const I = this.intent, f = I.f, k = I.k;
  if (I.sent) { if (now - I.sent > 0.12 || (this.castAt[k.uid] || -1) >= I.sent - 0.01) { this.castNext = now + 0.05; return false; } }
  if (now > I.until || !f.on || this.ready.indexOf(k) < 0) return false;
  let u = this.rate(k, f, now); if (this.stance) u = this.stall(k, u, f, now); if (!u) return false;
  this.look2(u.a === undefined ? f.ang : u.a, u.d || f.d, 6);
  const diff = Math.abs(adiff(this.want.a, this.aim));
  if (diff - 0.45 > (u.tol || 0.3)) return true;                        // 這一刻轉不過去，下一刻再說
  const b = k.ult ? IN.ULT : k.aux ? IN.CSKILL : k.covenant ? IN.ALT : (k.mount || k.guise) ? IN.SWAP : SLOT[k.slot];
  if (!I.sent && this.press(b)) I.sent = now;
  return true;
};

// 蓄力中（毀滅之戟這一類，時間到自己放出去）：準心一路跟著，放出去的那一刻要指在他會到的地方。快放了還打不中就取消，冷卻短很多
P.guide = function (now) {
  const k = this.wind, s = about(k, this.arm.hun), h = this.look.hud, left = h.cf, f = this.T;
  if (!f || !f.on) { if (left < 0.2 && k.cancelCooldown) this.press(IN.ALT); return; }
  if (s.shape === 'self') { if (left < 0.1 && k.cancelCooldown && f.d > s.r + 30) this.press(IN.ALT); return; }
  if (s.ruin && this.ruinGuide(left, s)) return;                         // V0.61：第 4 級的毀滅之戟——瞄最多人排成一線、站得近的地方
  const t = left + (s.speed ? f.d / s.speed : 0);
  this.leadTo(f, Math.min(t, 0.9)); this.look2(this.la, clamp(this.ld, k.minRange || 0, s.max || k.range), 9);
  if (left < 0.14 && k.cancelCooldown) {
    const p = f.seen && f.los ? Math.max(this.pLine(f, s.speed, s.r, 0), f.d < (s.max || k.range) ? this.pSpot(f, s.splash || 1, f.d / s.speed) * 0.5 : 0) : 0;
    if (p < 0.2 || !this.hittable(f)) { this.press(IN.ALT); this.stats.cancel = (this.stats.cancel || 0) + 1; }
  }
};

// 普攻
P.attack = function (now, f) {
  const a = this.arm, m = this.look.me;
  if (this.busy || this.mounted || (this.unarmed && !a.bash) || a.circle) return;
  if ((this.tm.spare || this.tm.play) && this.spared(f, now)) return;                      // V0.38：講好留給隊友收
  if (this.look.map.tokyo && this.shoveNow(f, now)) return;               // V0.60：推得下去就推
  if (this.look.lamp && this.lampShot(f, now)) return;                    // V0.54：把水晶燈打下來比較划算
  if (this.intent && !this.intent.sent && this.intent.v > 0.12) return;      // 準備放技能，不要剛好在這時候揮
  if (this.roseSoft(f)) return;                                            // V0.62：遠程普攻對柔體沒用，不浪費在她身上（改用技能）
  { const s = this.tm.play ? this.playSwing(f, now) : 0; if (s === 1) return; if (s !== 2) { const B = Book.of(m.c); if (B.hold && B.hold(this, f, now)) return; } }      // playSwing：V0.49，照戰術等一下再揮、或現在就揮
  if (f.ring && this.hitRing(f, now)) return;
  if (this.heftDodge(f, now, a.gun ? 0 : a.wu + a.act)) return;             // V0.45：他的大劍舉起來了，這一下揮完就來不及出去了
  if (a.gun) {
    if (!f.los || !f.seen) return;
    this.leadTo(f, f.d / a.speed); this.look2(this.la, this.ld, 3);
    if (this.impHush(f, now)) return;                                       // V0.67：禁軍舉著盾，子彈會被拉走——不射
    if (!this.hittable(f) || f.d > a.R * 0.98) return;
    const h = this.look.hud; if (h.m === 0) { if (h.r > 0) this.hand.reload(); return; }
    if (this.offBeat(f.d / a.speed, a.cd, f)) return;                       // V0.47：中板——等到拍子上再打
    if (this.off < Math.atan2(HR + 2, f.d) + a.spread + 0.03) { if (a.w.auto) this.bits |= IN.FIRE; else if (now >= this.atkAt) this.press(IN.FIRE); }
    return;
  }
  // 近戰：揮下去要一點時間才打得到，看的是「那時候」的距離（判定開著的那一小段裡，搆到一次就算）
  // 自己這段時間不一定會繼續往前走，所以只算一半；他也不一定會照原本的速度靠過來
  const v0 = this.spd * (this.di ? 0.5 : 0) * (a.w.swingMoveMult || 1); let d = 1e9, an = f.ang;
  for (let j = 0; j < 2; j++) {
    const t = a.wu + DT * 0.5 + (j ? Math.max(0, a.act - DT) : 0), o = this.where(f, f.still > 0.05 ? t : t * 0.8, SPOT), mx = m.x + Mind.DX[this.di] * v0 * t, my = m.y + Mind.DY[this.di] * v0 * t, dd = hyp(o.x - mx, o.y - my);
    if (dd < d) { d = dd; an = Math.atan2(o.y - my, o.x - mx); }
  }
  if (f.d < a.R + 60) this.look2(an, f.d, 3);
  if (now < this.atkAt - STEP - DT * 0.5 || !this.hittable(f) || !f.los) return;      // 下一次想的時候才好的，現在就先按著：好了的那一刻馬上揮出去
  if (f.t.fl & FL.BLOCK && f.t.brokenTo < now && Math.abs(adiff(f.t.aim, f.ang + Math.PI)) < 1.45 && !a.bash && !(a.w && a.w.sunder)) return;      // 盾舉著、我在他正面：打不進去
  if (this.offBeat(a.wu + Math.max(0, this.atkAt - now), a.cd, f)) return;      // V0.47
  if (d <= a.R - 2 && Math.abs(adiff(an, this.aim)) < a.arc * D2R * 0.5 + 0.35) this.bits |= IN.FIRE;
};

// 舉盾：有擋得掉的東西快打到我、而且我這一下還沒要出手
P.guard = function (now) {
  const a = this.arm, m = this.look.me; if (m.c.warplate) { this.impGuard(now); return; } if (m.c.luster) { this.lunarGuard(now); return; }      // V0.66（月面騎士）：舉盾的時候不回光澤，什麼時候才舉照另一套（mind-lunar.js）
  if (!a.shield || a.bash || this.busy || this.look.hud.gk > 0) return;
  if (this.bits & IN.FIRE) return;
  for (const f of this.near) if (this.mauls(f) && f.d < f.arm.R + 30 && this.maulUp(f, now)) return;      // V0.50：巨劍不要擋——擋得住也會被推去撞牆，舉著盾還走不快
  let need = 0, ang = 0;
  for (const b of this.bullets.values()) {
    const dx = m.x - (b.x + b.ux * b.v * (now - b.t0)), dy = m.y - (b.y + b.uy * b.v * (now - b.t0)), al = dx * b.ux + dy * b.uy, off = Math.abs(dx * b.uy - dy * b.ux);
    if (al > 0 && al < b.v * 0.22 && off < 11) { need = 1; ang = Math.atan2(-b.uy, -b.ux); break; }
  }
  if (!need) for (const f of this.near) for (const n of f.near) if (n.guard && !n.bury && !(n.firm && this.wallBehind(f)) && f.los && f.d < n.R + 10 && (n.firm || f.still < 0.1)) {
    const sw = f.t.swT + n.wu + 0.12; if ((now < sw && now > f.t.swT) || f.ready < 0.12) { need = 1; ang = f.ang; }
  }
  if (!need && this.brace > now && this.T && this.T.los && !(this.T.arm.w && this.T.arm.w.heft && this.T.d < this.T.arm.R + 20 && this.wallBehind(this.T)) && now > this.swAt + a.wu + a.act + 0.05) { need = 1; ang = this.T.ang; }      // 舉著盾走過去
  if (!need) return;
  if (Math.abs(adiff(ang, this.aim)) > 1.4) this.look2(ang, 60, 4);
  this.bits |= IN.ALT;
};

// 兩套技能組：這一套都在冷卻、另一套有好的就換過去
P.swapSet = function (now, f) {
  const m = this.look.me, c = m.c; if (!c.sets || this.busy || this.muted || now < this.setAt + Math.max(0.5, c.sets.swap) || (m.fl & FL.SWING) || (this.combo && this.combo.hit)) return;
  if (!CH.setOpen(c, CH.lureOf(m.lx).stage, CH.tearsOfBits(c, m.bits)) || this.playSet()) return;
  const B = Book.of(c), to = this.set ? 0 : 1, want = B.stance ? B.stance(this, f, now) : null; let b = 0;      // 這一套現在沒有想放的（不然就不會走到這裡）
  for (const k of CH.skillsFor(c, this.arm.w.id, to)) if (k && this.mineCd(k.kind) < 0.05 && Mind.usable(c, k, m.bits, m.lx, false) && !this.spills(k.kind)) { const u = this.rate(k, f, now); if (u && u.v > b && !this.unsafe(k, about(k), u)) b = u.v; }
  if ((b > (want === this.set ? 0.3 : 0.12) || (want === to && now > this.setAt + 1.5)) && this.press(IN.SWAP)) { this.setAt = now; this.stats.sets = (this.stats.sets || 0) + 1; }
};

// 換武器：在這個距離哪一把比較划算（換過去要 0.3 秒才能出手，差很多才換）
P.changeWeapon = function (now, f) {
  const L = this.look, m = L.me; if (m.c.wyrm && this.wyrmArm(now, f)) return; if (m.c.vehicle) return; /* V0.64：車的兩把武器什麼時候換在 mind-hound.js 的 houndArm */      // V0.63：林德蠕龍兩把都是近戰那一類，照搆不搆得到換
  if (this.busy || now < this.swapAt + 0.7 || !L.hud.sl || L.hud.sl.length < 2 || (m.fl & FL.SWING)) return;
  const arms = this.weaponsOf(), d = f.d - clamp(f.chase ? 14 : 0, 0, 14); let b = this.arm, bv = this.rateAt(this.arm, d, f.turn, 1) * 1.35 + 3;
  for (const a of arms) if (a !== this.arm) { const v = this.rateAt(a, d, f.turn, 1); if (v > bv) { bv = v; b = a; } }
  if (b !== this.arm && b.w) { this.hand.weapon(b.w.idx); this.swapAt = now; this.stats.swaps++; }
};
