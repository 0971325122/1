'use strict';
/*
 * PIXEL ARENA V0.47 - 夢魘的大腦：樂團（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 自己是指揮（bandLead，打法資料的 step 叫它）
 *   stageSpot  在哪裡登台：隊伍後方、敵人看不到的地方；走過去再升，喊「各就各位」並指定一個隊友守著
 *   bandLead   什麼時候換下一首、什麼時候留著從頭再奏（server/mind-songs.js 的 decide：沒有理由就演完；不為一個人用掉從頭再奏；返始詠嘆調等到有人受傷，最多留幾秒），
 *              照台子掉血的速度算還撐幾秒，快碎了先下台；撐不住、隊友還在旁邊：叫大家別管他先走
 * 隊友是指揮
 *   bandBold   快到從頭再奏了（指揮頭上的樂譜看得到）：打得大膽一點，反正回得來
 *   onBeat     我方正在演奏中板：普攻的命中對準拍子（技能不會暴擊，不等）（等不到 0.35 秒才等）
 *   bandPlan / bandIdle   被指定守指揮台的人：待在台子旁邊，先打靠近台子的人；聽到「別管我，先走」就離開
 * 敵方有指揮台
 *   喊「先拆台」並挑一個最能打的人繞過去（razer），其他人離得近才順手打
 *
 * 知道的事都是畫面上看得到的：指揮台的位置和生命（look.pods，小地圖和台子上的血條）、樂章的情報（look.vitals / pings，只有我方演奏的時候才有）、自己的 HUD。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { ACT, weaponConfig } = require('../shared/weapons.js');
const BEATS = require('../shared/beats.js');
const Songs = require('./mind-songs.js');
const Book = require('./playbook.js');
const { BY } = require('./playbook-plays.js');
const { Mind, hyp, clamp, gapsOf, clearLine } = require('./mind.js');

const P = Mind.prototype, IN = CFG.IN, about = Book.about, BIT = { adagio: IN.SKILL, moderato: IN.SKILL2, presto: IN.SKILL3, aria: IN.CSKILL, dacapo: IN.ULT };
const GUARD = 62;                // 守在離指揮台多近的地方
const WARD = 185;                // 離指揮台這麼近的敵人由守的人先打
const WAIT = 0.35;               // 等拍子最多等幾秒
const podOf = (M, id) => { for (const d of M.look.pods) if (d[0] === id) return d; return null; };
const isPod = (c) => !!c && !!c.aux && c.aux.kind === 'podium';

// ------------------------------------------------------------------ 拍子
// 還要等幾秒出手才會落在拍子上（0 = 現在就可以）；lead = 按下去之後幾秒打到
P.toBeat = function (lead) {
  const g = this.look.hud.sog; if (!g || g[0] !== 2) return 0; const t = g[3] + lead + CFG.DT, W = CH.skillOfKind(CH.get('conductor'), 'moderato').window - 0.07;
  if (Math.abs(BEATS.off(t)) <= W) return 0; const w = BEATS.next(t) - t - W * 0.5; return g[1] < w + lead ? 0 : w;      // 這一首在那之前就結束了：不用等
};
P.offBeat = function (lead, cd, f) {
  if (this.arm && this.arm.w.heft || this.look.me.c.luck) return false;         // 不會暴擊（歌利亞的大劍）、本來就一定暴擊（福爾圖娜）的：拍子沒有用
  if (f && f.val && this.arm && f.t.hp + (f.t.armor || 0) <= this.arm.dmg) return false;      // 這一下就打得倒：不等
  if (this.plan.id === 'last' || cd < 0.32) return false;                       // 很快的武器：等拍子反而少打一下
  const w = this.toBeat(lead); return w > 0 && w <= (cd > 0.66 && cd < 0.98 ? 0.5 : Math.min(WAIT, cd * 0.45));      // 間隔和一拍（大約一秒）差不多的武器：等一次就一直對得上，等久一點也划算
};

// ------------------------------------------------------------------ 每次想的時候
P.bandLearn = function (now) {
  const L = this.look, T = this.tm; if (!T.on) return;
  for (const e of L.events) {
    if (e[0] === 'opg') for (const r of e[2]) if (!L.tracks.get(r[0]) || !L.tracks.get(r[0]).seen) T.intel[r[0]] = { who: r[0], x: r[1], y: r[2], t: now - 0.15, own: false, sure: true, from: e[1], bag: 0 };      // 中板的情報：每個敵人在哪裡
    if (e[0] === 'obt' && this.pods1) this.pods1.hits = (this.pods1.hits || 0) + 1;
    if (e[0] === 'opd' && T.gard && e[1] === T.gard.by && e[2] !== 1 && e[2] !== 2) T.gard = null;
    if (e[0] === 'opd' && T.raze && e[1] === T.raze.who && e[2] !== 2) T.raze = null;
  }
  if (T.gard && now > T.gard.until) T.gard = null; if (T.raze && now > T.raze.until) T.raze = null;
};
// 我自己和看得到的、說過話的隊友裡，誰最能打（拿來拆台、守台）。me = 自己也算
P.fighter = function (mates, x, y, me) {
  const T = this.tm; let b = 0, bs = 0; const put = (id, c, hpf, X, Y) => { if (!c || isPod(c) || hpf < 0.35) return; const w = this.memo['dps' + c.id] || (this.memo['dps' + c.id] = Mind.armOf(c, weaponConfig.index[c.weapons[0]], 0, 0, 0, 0, {}).dps), s = (0.4 + w / 60) * (c.stats.hp / 110) * Math.min(1, c.stats.speed / 80) * hpf / (1 + hyp(X - x, Y - y) / 420); if (s > bs) { bs = s; b = id; } };
  if (me) put(this.look.id, this.look.me.c, this.hpf, this.look.me.x, this.look.me.y); for (const o of mates) if (this.talks(o.id) || !me) put(o.id, o.c, o.hpf, o.x, o.y); return b;
};
P.bandTalk = function (now, mates) {
  const T = this.tm, L = this.look;
  if (this.heist()) { T.gard = null; T.raze = null; T.quit = null; return; }      // 偷禮物：三個人裡少一個人搬就輸了，不守台、不繞去拆台（V0.48 量過：分數從對方的四分之一變成八成）
  this.takePost(now, mates);
  // 敵方的指揮台：大家的小地圖上都有
  for (const d of L.pods) {
    if (!d[3] || this.podMine(d[0])) continue; const key = 'smash:' + d[0], q = T.known[key]; if (q && now - q.t < 16) continue;
    if (mates.some((o) => o.id < L.id && this.talks(o.id)) && !(q && q.seen && now - q.seen > 0.6)) { T.known[key] = { t: q ? q.t : -99, n: 0, seen: q && q.seen ? q.seen : now }; continue; }
    const tank = this.fighter(mates, d[1], d[2], true); if (!this.say('smash', { who: d[0], x: d[1], y: d[2], tank }, now, 8)) continue; T.known[key] = { t: now, n: 0, seen: 0 };
    if (tank === L.id) T.raze = { who: d[0], x: d[1], y: d[2], until: now + 14 };
  }
};
/*
 * 沒有人守的我方指揮台（指揮是真人、一般的電腦，或守的人倒下了）：大家各自算出誰最合適，算到自己就過去，說「我守指揮台」。
 * 台子出現後先等 1.5 秒：指揮是夢魘的話他會自己點名（places）。T.posts = { 指揮: { by 誰在守, t 什麼時候說的, seen 什麼時候看到台子 } }
 */
P.takePost = function (now, mates) {
  const T = this.tm, L = this.look, S = T.posts || (T.posts = {}); for (const id in S) if (!podOf(this, +id)) delete S[id];
  for (const d of L.pods) {
    if (d[0] === L.id || !this.podMine(d[0])) continue; const q = S[d[0]] || (S[d[0]] = { by: 0, t: 0, seen: now }), G = T.gard;
    if (G && G.by === d[0]) { G.until = now + 6; continue; }
    if (G || now - q.seen < 1.5 || (q.by && q.by !== L.id && !(T.fell[q.by] > q.t) && now - q.t < 40)) continue;
    if (T.quit && now < T.quit.until || this.hpf < 0.4 || L.hud.hq && L.hud.hq.length || this.fighter(mates, d[1], d[2], true) !== L.id) continue;
    q.by = L.id; q.t = now; T.gard = { by: d[0], x: d[1], y: d[2], until: now + 6 }; this.planAt = 0; this.say('stagehand', { who: d[0], x: d[1], y: d[2] }, now, 6);
  }
};
P.podMine = function (id) { const r = this.look.roster[id], m = this.look.me; return id === this.look.id || !!this.look.mode.coop || (!!r && r.team >= 0 && r.team === m.team); };

// 打台子上的人要先打掉台子
P.podHp = function (id) { const d = podOf(this, id); return d ? d[4] : 0; };
P.bandPick = function (f) {
  const T = this.tm, d = podOf(this, f.id); let s = 0;
  if (T.raze && T.raze.who === f.id) s += 1.1; else if (d) s += (d[3] ? 0.15 : 0.35) * this.handy(f);      // 還在升的台子只有一點生命：順手打掉
  if (T.gard) { const e = hyp(f.x - T.gard.x, f.y - T.gard.y); if (e < WARD) s += 0.6 * (1 - e / WARD) + 0.2; }
  return s;
};
// 看得到對手：守台、拆台。回傳 true = 往哪裡走已經決定了
P.bandPlan = function (f, pl, now) {
  const T = this.tm, m = this.look.me; if (!T.on || pl.id === 'last' || (T.play && T.play.id === 'encore' && T.play.st === 'go' && f.d < 260)) return false; const G = T.gard, R = T.raze;      // 放手打的時候守台的人也上（V0.49）
  if (T.quit && now < T.quit.until) { if (f.d < 90 && f.chase && this.spd < f.sp) return false; pl.id = 'retreat'; pl.sprint = 1; pl.free = 0.7; pl.cover = 0; pl.wG *= 0.5; this.goTo(T.quit.x, T.quit.y, now); this.way('retreat', 0.7, 0.2, 'told'); return true; }
  if (G && this.hpf > 0.25) {
    const d = hyp(G.x - m.x, G.y - m.y), e = hyp(f.x - G.x, f.y - G.y); if (e < WARD || d < GUARD + 30 && f.d < 150) { if (pl.id === 'retreat') return false; pl.wG *= 1.15; return false; }      // 靠近台子的：照開打的計畫打
    pl.id = 'post'; pl.band = null; pl.free = 1; pl.sprint = d > 160 ? 1 : 0.4; pl.cover = 0; this.guardSpot(G, f, now); this.way('post', 0.8, 0.15, 'stage'); return true;
  }
  if (R && this.hpf > 0.35 && f.id !== R.who && (f.d > 105 || !f.chase)) { pl.id = 'flank'; pl.band = null; pl.free = 0.85; pl.sprint = 1; pl.cover = 0.3; this.goTo(R.x, R.y, now); this.way('flank', 0.8, 0.35, 'smash'); return true; }      // 路上的人不理他，除非貼上來
  if (R && f.id === R.who) { pl.wG *= 1.35; pl.sprint = 1; }
  return false;
};
P.guardSpot = function (G, f, now) { const m = this.look.me, a = f ? Math.atan2(f.y - G.y, f.x - G.x) : Math.atan2(m.y - G.y, m.x - G.x), map = this.look.map; let x = G.x + Math.cos(a) * GUARD * 0.7, y = G.y + Math.sin(a) * GUARD * 0.7; if (map.circleBlocked(x, y, CFG.PLAYER_R + 1)) { x = G.x; y = G.y; } this.goTo(x, y, now); };
// 附近沒有敵人
P.bandIdle = function (now, pl) {
  const T = this.tm, m = this.look.me; if (!T.on) return false;
  if (T.raze && this.hpf > 0.45) { pl.id = 'flank'; pl.sprint = 1; this.goTo(T.raze.x, T.raze.y, now); this.way('flank', 0.8, 0.35, 'smash'); return true; }
  if (T.gard) { pl.id = 'post'; const d = hyp(T.gard.x - m.x, T.gard.y - m.y); this.way('post', 0.8, 0.1, 'stage'); if (d < GUARD) { pl.sprint = 0; pl.free = 0; this.path = null; return true; } pl.sprint = d > 160 ? 1 : 0.4; this.guardSpot(T.gard, null, now); return true; }
  return false;
};

// ------------------------------------------------------------------ 聽（mind-call.js 的 CALL_HEAR 用）
const HEAR = {
  places(M, m, now, at, alive) { const T = M.tm; if (M.heist()) return { yes: true, news: false }; (T.posts || (T.posts = {}))[m.from] = { by: m.who, t: now, seen: now }; if (!alive || m.who !== M.look.id) return { yes: true, news: false }; if (M.hpf < 0.3) return { no: 'hp', news: false }; T.gard = { by: m.from, x: m.x, y: m.y, until: now + 40 }; M.planAt = 0; M.say('stagehand', { who: m.from, x: m.x, y: m.y }, now, 6); return { yes: true, news: true }; },
  smash(M, m, now, at, alive) { const T = M.tm; T.known['smash:' + m.who] = { t: now, n: 0, seen: 0 }; if (!alive) return null; if (m.tank === M.look.id && M.hpf > 0.4) { T.raze = { who: m.who, x: m.x, y: m.y, until: now + 14 }; M.planAt = 0; return { yes: true, news: true }; } return { yes: true, news: false }; },
  forsake(M, m, now, at, alive) {      // 指揮撐不住了：守台、幫忙都放掉，往講好的地方退
    const T = M.tm; T.gard = null; delete T.calls[m.from]; if (T.duty && T.duty.who === m.from) T.duty = null; if (T.cover && T.cover.who === m.from) T.cover = null; T.later = T.later.filter((q) => q.m.from !== m.from); if (!alive) return null;
    const to = M.rally(M.knownMates(now).filter((o) => o.id !== m.from), M.T || { x: m.x, y: m.y }); T.quit = { until: now + 3.5, x: to.x, y: to.y }; M.planAt = 0; return { yes: true, news: true };
  },
  forte(M, m, now) { M.tm.bold = now + 6; M.planAt = 0; return { yes: true, news: false }; }, offbeat: () => null, capo: () => null, curtain: (M, m) => { if (M.tm.gard && M.tm.gard.by === m.from) M.tm.gard = null; return null; }, stagehand(M, m, now) { const S = M.tm.posts || (M.tm.posts = {}), q = S[m.who] || (S[m.who] = { by: 0, t: 0, seen: now }); q.by = m.from; q.t = now; if (M.tm.gard && M.tm.gard.by === m.who && m.from < M.look.id) M.tm.gard = null; return null; }
};
P.bandHear = function (id, m, now, at, alive) { return HEAR[id] ? HEAR[id](this, m, now, at, alive) : undefined; };

// ================================================================== 自己是指揮
P.isLead = function () { return isPod(this.look.me.c); };
// 雙方的情況，照看得到的算（格式和 server/maestro.js 的 bandView 一樣，server/mind-songs.js 的 decide、worthIt 共用）
P.bandView = function (now) {
  const L = this.look, m = L.me, T = this.tm, k = m.c.ult, V = this.bv || (this.bv = {}); let us = 0, them = 0, mates = 0, up = 0, dead = 0, regain = 0, soon = false, win = 9, lose = 0, hurt = 0, foe = 1e9, calm = !this.near.length; const teams = !!(L.mode.coop || L.mode.teams), hp = {};
  if (L.vitals) for (const r of L.vitals) hp[r[0]] = r[1] / r[2];
  if (teams) for (const id in L.roster) {
    const r = L.roster[id]; if (r.id === m.id || r.npc || r.owner || !this.podMine(r.id)) continue; mates++; const t = L.tracks.get(r.id), h = T.heard[id], fell = T.fell[id], back = (t && t.alive && t.t > (fell || -9) + 0.3) || (h && h.t > (fell || -9) + 0.3), down = fell !== undefined && !back;
    if (down) { if (now - fell < k.back) { dead++; regain += k.revive; win = Math.min(win, k.back - (now - fell)); } continue; }
    up++; const f = hp[id] !== undefined ? hp[id] : t && now - t.t < 4 ? t.hp / t.max : h && now - h.t < 6 ? h.hpf : 0.8, was = this.past1 && this.past1[id]; us += 0.35 + 0.65 * f;
    hurt += 1 - f; if (was && was.length) { regain += Math.max(0, was[0][1] - f); lose += Math.max(0, f - was[0][1]); } if (f < 0.25) soon = true;      // was：他大約 back 秒前的生命
    this.past1 = this.past1 || {}; const q = this.past1[id] || (this.past1[id] = []); if (!q.length || now - q[q.length - 1][0] > 0.5) q.push([now, f]); while (q.length && now - q[0][0] > k.back + 0.3) q.shift();
  } else us = 0.35 + 0.65 * this.hpf;
  for (const f of this.foes.values()) if (f.t.alive && now - f.t.t < 5) { them += (f.t.npc ? (f.t.max > 400 ? 1.5 : 0.25) : 1) * (0.35 + 0.65 * f.hp / f.t.max); foe = Math.min(foe, f.on ? f.d : 400); }
  if (L.mode.teams) { let n = 0; for (const id in L.roster) { const r = L.roster[id]; if (!r.npc && !r.owner && !this.podMine(r.id) && !(T.fell[id] !== undefined && now - T.fell[id] < (L.mode.respawn || CFG.RESPAWN_TIME))) n++; } const seen = [...this.foes.values()].filter((f) => f.t.alive && now - f.t.t < 5).length; them += Math.max(0, n - seen) * 0.8; }      // 沒看到的敵人也算在內
  const L2 = L.match[1], s = L.score, behind = s && L.mode.teams ? s[1 - m.team] > s[m.team] : false; V.turn = dead > 0 && L2 >= 0 && L2 < 25 && behind;      // 快結束、落後：這一放就可能翻回來
  const d = podOf(this, m.id), h = this.look.hud, mp = h.mp || [], nx = mp[3] || 1; V.adv = us + them > 0 ? us / (us + them) : 0.5; V.nx = nx; V.sw = mp[4] <= 0.02; V.rIn = Math.max(h.uc || 0, nx === 4 ? mp[4] : nx < 4 ? 99 : 0); V.lose = lose; V.hurt = up ? hurt / up : 0; if (d && d[7]) this.lastSong = now; V.idle = now - (this.lastSong || (this.pods1 && this.pods1.t) || now); V.cur = d ? d[7] : 0; V.calm = calm; V.mates = mates; V.up = up; V.dead = dead; V.regain = regain; V.soon = soon; V.window = win - k.cast; V.foe = foe; V.other = L.pods.some((q) => q[0] !== m.id && q[7] > 0 && this.podMine(q[0])); return V;
};
// 登台的地方：離敵人遠、他們看不到、離隊友不要太遠、不要在死巷裡
P.stageSpot = function (now) {
  const L = this.look, m = L.me, map = L.map, G = gapsOf(map), open = Mind.spacious(map), mates = this.knownMates(now), foes = [...this.foes.values()].filter((f) => f.t.alive && now - f.t.t < 6), A = 230; let b = null, bs = 0.25;
  for (const d of [0, 45, 95, 150, 210]) for (let i = 0; i < (d ? 10 : 1); i++) {
    const a = i / 10 * 6.2832 + d, x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d; if (x < 26 || y < 26 || x > map.PW - 26 || y > map.PH - 26 || map.circleBlocked(x, y, CFG.PLAYER_R + 2)) continue;
    let s = 1 - d / 420 + open(x, y) * 0.2; if (mates.length) { let n = 1e9; for (const o of mates) n = Math.min(n, hyp(o.x - x, o.y - y)); s -= clamp((n - 130) / 260, 0, 1.2); }
    for (const f of foes) { const fx = f.on ? f.x : f.t.x, fy = f.on ? f.y : f.t.y, e = hyp(fx - x, fy - y), see = clearLine(map, G, x, y, fx, fy); s += see ? (e < A ? -1 : -0.3) : e < 120 ? -0.7 : 0.12; for (const o of mates) if (e > hyp(o.x - fx, o.y - fy) + 20) { s += 0.12; break; } }      // 隊友在我和敵人中間：加分
    if (s > bs) { bs = s; b = { x, y, s }; }
  }
  return b;
};
/*
 * 指揮的每一刻（mind-act.js 的 act 裡，選招之前）。回傳 true = 這一刻不用再看別的（普攻還是照打：回傳之前自己叫 attack）
 */
P.bandLead = function (now, f) {
  const L = this.look, m = L.me, h = L.hud, mp = h.mp; if (!mp) return false; const d = podOf(this, m.id), T = this.tm, k = m.c.aux;
  if (mp[0] < 0) {
    this.pods1 = null;
    if (this.heist() && this.objective(now)) return false;      // 有禮物可以搬：先去搬
    if (this.muted || this.busy || h.vc > 0 || Songs.idle(mp[3], h.uc)) return this.lastStand(now, f);
    if (h.hq && h.hq.length) return false;                                       // 背著禮物：先送回家
    const hot = f && f.on && f.los && f.d < 125 && !f.t.npc; if (hot) return this.lastStand(now, f);
    if (now >= (this.stageT || 0)) { this.stageT = now + 0.6; this.stagePt = this.stageSpot(now); } const s = this.stagePt; if (!s) return false;
    if (hyp(s.x - m.x, s.y - m.y) < 13) { if (this.press(IN.CSKILL)) { this.pods1 = { t: now, hp: 0, loss: 0, hits: 0 }; if (T.on) this.say('places', { who: this.fighter(this.knownMates(now), m.x, m.y, false), x: m.x, y: m.y }, now, 5); } return true; }
    this.stageGo = now + 0.3; return false;                                      // 往那裡走（bandWalk）
  }
  const q = this.pods1 || (this.pods1 = { t: now, hp: 0, loss: 0, hits: 0 });
  if (mp[5] > 0) return true;                                                     // 舉棒中
  { const lost = q.hp ? Math.max(0, q.hp - mp[1]) : 0, dt = Math.max(0.001, now - (q.at || now - 0.066)); q.loss = q.loss * Math.exp(-dt / 0.9) + lost / 0.9; q.hp = mp[1]; q.at = now; }      // 每秒掉多少
  const ttb = q.loss > 6 ? mp[1] / q.loss : 99; if (now >= (this.viewT || 0)) { this.viewT = now + 0.2; this.viewV = this.bandView(now); } const v = this.viewV; v.ttb = ttb;
  if (this.vhold && now < this.vhold) { this.bits |= IN.CSKILL; return true; }      // 返始詠嘆調開放的時候，要按住 V 才是下台
  if ((ttb < 1.15 && mp[1] < mp[2] * 0.55) || (mp[0] === 0 && f && f.on && f.d < 90 && ttb < 2.2)) { if (this.press(IN.CSKILL)) { if (mp[3] === 5 && mp[0] === 1) { this.vhold = now + m.c.aux.hold + 0.12; this.tap &= ~IN.CSKILL; } this.stats.stepdown = (this.stats.stepdown || 0) + 1; this.say('curtain', { x: m.x, y: m.y }, now, 5); this.lastStand(now, f); } return true; }      // 不等到被打碎：碎了要暈 1.5 秒、等 30 秒
  if (mp[0] === 1 && v.nx === 4) this.bandEncore(now);
  if (mp[0] === 1 && now - (q.songAt || -9) > 0.6) {
    const c = Songs.decide(v), go = c && c !== 'hold' && (c !== 'dacapo' || ttb > m.c.ult.cast + 0.2);
    if (go && this.press(BIT[c])) {
      q.songAt = now; if (c === 'dacapo') { this.say('capo', { x: m.x, y: m.y }, now, 5); this.stats.capo = (this.stats.capo || 0) + 1; return true; }
      this.stats.songs = (this.stats.songs || 0) + 1; if (c === 'presto') this.say('forte', { x: m.x, y: m.y }, now, 6); q.hits = 0; q.song = c;
    } else if (q.song === 'moderato' && now - q.songAt > 12) { if (!q.hits && this.near.length && v.mates) this.say('offbeat', { x: m.x, y: m.y }, now, 20); q.hits = 0; q.songAt = now; }      // 十幾秒沒有一下打在拍子上
  }
  if (f && f.on && f.seen) this.attack(now, f); else this.glance(now);
  return true;
};
/*
 * 重來（V0.49，playbook-combo.js 的 encore）：從頭再奏好了、台子還穩、大家正在打，叫大家放手換掉對方，再把人拉回來。
 * 已經有人倒了、或沒有人在打：照平常的時機放就好。回傳站哪個位置，null = 現在不適合
 */
P.encoreFor = function (now) {
  const L = this.look, v = this.viewV, mp = L.hud.mp, d = podOf(this, L.id); if (!v || !d || !mp || mp[0] !== 1 || mp[6] > 0 || v.nx !== 4 || v.rIn > 0.4 || v.ttb < 9 || v.dead || v.adv < 0.22 || this.heist()) return null;
  const foes = [...this.foes.values()].filter((f) => f.t.alive && now - f.t.t < 2.5 && (!f.t.npc || f.t.c.boss)); if (!foes.length) return null; const gap = (o) => { let e = 1e9; for (const f of foes) e = Math.min(e, hyp((f.on ? f.x : f.t.x) - o.x, (f.on ? f.y : f.t.y) - o.y)); return e; };
  const us = this.knownMates(now).filter((o) => this.talks(o.id) && now - o.t < 1.5 && o.hpf > 0.3 && gap(o) < 150).sort((p, q) => gap(p) - gap(q)); if (!us.length || !foes.some((f) => this.tm.hot[f.id] && now - this.tm.hot[f.id].t < 1.2) || us.length + 1 < Math.min(3, v.up + 1)) return null;      // 真的打起來了、大家都在，才值得放手換
  return { b: us[0].id, c: us[1] ? us[1].id : 0, x: us[0].x, y: us[0].y, n: us.length, m: foes.length, adv: v.adv };
};
P.bandEncore = function (now) {
  const T = this.tm, D = BY.encore; if (!T.on || !T.deal || T.play || !this.roleOn() || now < (this.encoreAt || 0) || now < T.hush || (T.noPlay && T.noPlay.has('encore')) || now < (T.skip.encore || 0) || this.under(now) === 2) return false; this.encoreAt = now + 0.5;
  const r = D.plan(this, null, null, now); return !!r && r.v - this.worn(D, now) >= 0.4 && this.playAsk(D, r, { id: 0 }, now);
};
// 我方的指揮快要可以從頭再奏了（畫面上那一排樂譜看得到輪到第幾首、還要幾秒）、台子也還穩：這幾秒打得大膽一點，換掉的血、倒下的人回得來
P.bandBold = function (pl, now) {
  const T = this.tm; if (!T.on || pl.id === 'last' || this.isLead()) return;
  for (const d of this.look.pods) if (d[0] !== this.look.id && d[11] === 4 && d[12] >= 0 && d[12] < 3 && d[3] && d[4] > d[5] * 0.35 && this.podMine(d[0])) { T.bold = now + 0.6; pl.wG *= 1.18; pl.wR *= 0.72; this.stats.bold = (this.stats.bold || 0) + 1; return; }
};
// 沒有台子、被逼到了：血少又跑不掉、隊友趕過來也打不贏 → 叫他們別管我
P.lastStand = function (now, f) {
  const T = this.tm, m = this.look.me; if (!T.on || !f || !f.on) return false; const mates = this.knownMates(now).filter((o) => hyp(o.x - m.x, o.y - m.y) < 330), foes = this.near.filter((g) => g.d < 200 && !(g.t.npc && g.t.max < 100)).length;
  if (this.hpf < 0.4 && f.d < 150 && mates.length && foes > mates.filter((o) => o.hpf > 0.5).length && this.say('forsake', { x: m.x, y: m.y }, now, 15)) this.stats.forsake = (this.stats.forsake || 0) + 1;
  return false;
};
// 指揮怎麼走：去登台的地方；沒有的話待在隊伍後面。回傳 true = 決定了
P.bandWalk = function (f, pl, now) {
  if (!this.isLead()) return false; const L = this.look, m = L.me, h = L.hud; if (h.mp && h.mp[0] >= 0) { pl.id = 'post'; pl.band = null; pl.free = 0; pl.wG = 0.2; pl.sprint = 0; this.way('post', 0.9, 0.2, 'stage'); return true; }
  if (this.stagePt && now < (this.stageGo || 0)) { pl.id = 'post'; pl.band = null; pl.free = 0.9; pl.sprint = 1; pl.cover = 0.3; this.goTo(this.stagePt.x, this.stagePt.y, now); this.way('post', 0.8, 0.2, 'stage'); return true; }
  return false;
};
