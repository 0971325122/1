'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：看情境（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 *   situation  算完「這個距離打起來誰划算」之後，看情境改計畫：
 *     last     逃不掉了：價錢和風險都不管，把好了的招全部交給換得到最多的那個人；對方是殺人會回血、會長大的（溫迪戈…）就盡量死遠一點
 *     feint    假裝撤退：手上有一招要對方直直追過來才打得中，他卻在旁邊繞——轉身走開一小段，等他追上來再放
 *     cut      他殘血要跑：不要跟在屁股後面追，走他接下來會到的地方（離他最近的急救包、或他前面一秒的位置）
 *   breakRing 我和他中間隔著他的結界：走到邊邊把它打破（打不完就閃著等它消失）
 *   glideNow 滑步（V0.43）、breakFree 被控制時也按得出來的招（V0.43）
 *   slip     脫身：用走的一定會被打掉一大截、而手上有飛行、瞬移這一類的招 → 挑一個落腳的地方用掉它
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff, gapsOf, glide, DB, SLOT } = require('./mind.js');

const IN = CFG.IN, PR = CFG.PLAYER_R, HR = CFG.HIT_R;
const about = Book.about, P = Mind.prototype;

// 殺了人會有好處的角色（回血、長大、拿到一張皮…）：不要死在他手上
const fedBy = (f) => !!(f.t.c.devour || f.t.c.guise || (f.t.c.passive && f.t.c.passive.killHeal));

P.situation = function (f, pl, now) {
  const L = this.look, m = L.me, kill = f.hpe < 30 || f.hp / f.t.max < 0.22;
  // ---- 逃不掉了 ----
  const doomed = this.hpf < 0.3 && f.d < 110 && !kill && this.adv < 0.75 && (f.sp > this.spd * 1.02 || this.stunner(f) < 0.4 || this.st < 12 || f.arm.gun);
  if (doomed && !this.lastAt) this.lastAt = now; else if (!doomed && this.hpf > 0.4) this.lastAt = 0;
  if (doomed && now - this.lastAt > 0.25) {
    // 剩下的招換得到東西才拚；手上什麼都沒有、或對方吃了我會變強，就跑（跑得愈遠愈好，不要死在他腳邊）
    const worth = this.ready.some((k) => { const s = about(k); return s.dmg > 0 && f.d < s.max + s.r + 20; }) || (f.d < this.arm.R + 12 && !this.unarmed);
    if (worth && !(fedBy(f) && f.hpe > 60) && !this.load().n) {                    // 背著禮物也一樣：不要掉在他腳邊
      pl.id = 'last'; pl.wR = 0.3; pl.wG = 1.7; pl.wB = 0.35; pl.sprint = 1; pl.free = 0; pl.cover = 0;
      if (!this.arm.gun) pl.band = [this.arm.R * 0.3, this.arm.R - 4];
      return;
    }
    if (pl.id !== 'retreat') { pl.id = 'deny'; pl.band = [240, 420]; pl.wB = 0.3; pl.wG = 0.4; pl.wR = 1.1; pl.sprint = 1; this.flee(f, now, 0.6); }
    return;
  }
  // ---- 他殘血要跑：截他 ----
  if (kill && f.away && f.d > 46 && f.v > 40 && !this.arm.gun) {
    const o = this.where(f, clamp(f.d / Math.max(40, this.spd * 1.5 - f.v * 0.5), 0.3, 1.4), { x: 0, y: 0 }); let gx = o.x, gy = o.y;
    for (const q of L.points) if (q.up && q.kind === 3) { const dx = q.x - f.x, dy = q.y - f.y, d = hyp(dx, dy); if (d < 220 && (dx * f.vx + dy * f.vy) / ((d || 1) * f.v) > 0.6 && hyp(q.x - m.x, q.y - m.y) < d * 1.25) { gx = q.x; gy = q.y; break; } }
    pl.id = 'cut'; pl.free = 0.7; pl.sprint = 1; this.goTo(gx, gy, now); return;
  }
  // ---- 假裝撤退 ----
  if (this.feint && now < this.feint) {
    if (f.chase && f.d < 150) this.feint = 0;
    else { pl.id = 'feint'; pl.band = [f.d + 40, f.d + 120]; pl.wB = 0.5; pl.wG = 0.3; pl.sprint = 0.4; return; }
  }
  if ((pl.id === 'press' || pl.id === 'poke') && !f.chase && f.still < 0.1 && f.d > 55 && f.d < 175 && f.los && this.hpf > 0.35 && now > (this.feintAt || 0) && this.ready.some((k) => { const s = about(k); return s.shape === 'line' && s.cc > 0.3 && !s.wind; })) {
    this.feintAt = now + 5 + this.rnd() * 4;
    if (this.rnd() < 0.6) { this.feint = now + 0.7 + this.rnd() * 0.5; this.stats.feints++; pl.id = 'feint'; pl.band = [f.d + 40, f.d + 120]; pl.wB = 0.5; pl.wG = 0.3; }
  }
};

// ------------------------------------------------------------------ 隔著敵方的結界
P.breakRing = function (f, pl, now) {
  const r = f.ring, m = this.look.me, a = this.arm, left = r.until - now, hp = 120 * r.hp; if (pl.id === 'retreat' || pl.id === 'deny' || pl.id === 'bait') return;
  if (left < 0.5 || hp / Math.max(1, a.dps) > left) { pl.free = 0; pl.band = null; pl.id = 'wait'; return; }      // 打不完：不要貼在邊上，閃著等
  pl.id = 'break'; pl.band = null; pl.sprint = 0.6; if (a.gun) return;
  const q = Math.atan2(m.y - r.y, m.x - r.x), e = r.r + (r.in ? -1 : 1) * (a.R - HR) * 0.55; pl.free = 0.8; this.goTo(r.x + Math.cos(q) * e, r.y + Math.sin(q) * e, now);
};
// 朝結界最近的那一邊打。搆不到就回傳 false
P.hitRing = function (f, now) {
  const r = f.ring, m = this.look.me, a = this.arm, d = hyp(m.x - r.x, m.y - r.y), gap = Math.abs(r.r - d), q = Math.atan2(m.y - r.y, m.x - r.x) + (r.in ? 0 : Math.PI);
  if (a.gun) { this.look2(f.ang, f.d, 3); if (f.seen && f.los && this.off < 0.2 && this.look.hud.m !== 0) { if (a.w.auto) this.bits |= IN.FIRE; else if (now >= this.atkAt) this.press(IN.FIRE); } return true; }
  if (gap > a.R - HR - 2) return true;
  if (!(f.d < a.R - 2 && f.los)) this.look2(q, 40, 4); else this.look2(f.ang, f.d, 4);
  if (now >= this.atkAt - 0.07 && this.off < 0.5) this.bits |= IN.FIRE;
  return true;
};

// 準心指向 a、離 d 的地方，站得下人的落腳點（和伺服器的 landSpot 同一種算法：指在牆裡就退回來）
P.landAt = function (a, d) {
  const m = this.look.me, map = this.look.map, ux = Math.cos(a), uy = Math.sin(a);
  for (let q = d; q > 0; q -= 4) { const x = clamp(m.x + ux * q, PR + 1, map.PW - PR - 1), y = clamp(m.y + uy * q, PR + 1, map.PH - PR - 1); if (!map.circleBlocked(x, y, PR)) return { x, y, d: q }; }
  return { x: m.x, y: m.y, d: 0 };
};

// 手上有沒有脫身用的招：飛行（空白鍵）、瞬移（V）
P.slipKey = function () {
  if (this.fly) return { bit: IN.FLY, min: this.fly.minRange || 0, max: this.fly.range, ghost: true };
  const c = this.look.me.c, k = c.aux; if (k && k.kind === 'blink' && this.look.hud.vc === 0 && !this.muted) return { bit: IN.CSKILL, min: k.minRange || 0, max: k.range };
  return null;
};
P.slip = function (now, f) {
  if (this.slipTo) {
    const s = this.slipTo; if (now > s.until || !this.slipKey()) { this.slipTo = null; return false; }
    this.look2(s.a, s.d, 8); if (Math.abs(adiff(s.a, this.aim)) < 0.5 && this.press(s.bit)) { this.slipTo = null; this.stats.slips = (this.stats.slips || 0) + 1; }
    return true;
  }
  if (this.busy || this.mounted || now < (this.slipAt || 0) || CH.lureOf(this.look.me.lx).bound || this.load().n) return false;      // 背著禮物不飛：會全部掉在原地
  const danger = this.moveV < -0.42 && this.near.length > 0, last = this.hpf < 0.3 && f && f.on && f.d < 60 && f.hpe > 35 && f.chase;
  if ((danger || last) && this.flue(now)) return true;
  const key = (danger || last) && this.slipKey(); if (!key) return false;
  const m = this.look.me, map = this.look.map, open = Mind.spacious(map); let b = null, bv = -1e9;
  for (let i = 0; i < 12; i++) for (const q of [1, 0.6]) {
    const a = i * Math.PI / 6, to = this.landAt(a, Math.max(key.min, key.max * q)); if (to.d < key.max * 0.3) continue;
    let v = open(to.x, to.y) * 0.4 - Math.abs(adiff(a, this.aim)) * 0.06;
    for (const g of this.near) { const d = hyp(g.x - to.x, g.y - to.y); v += Math.min(1, d / 180) * (g === f ? 1 : 0.6); if (!map.lineOfSight(g.x, g.y, to.x, to.y)) v += this.stance ? 1 : 0.35; }
    for (const z of this.zones || []) if (hyp(z.x - to.x, z.y - to.y) < (z.r || 0) + 6) v -= 1;
    for (const r of this.rings) if ((hyp(to.x - r.x, to.y - r.y) < r.r) !== r.in) v -= 2;
    if (v > bv) { bv = v; b = { a, d: Math.max(key.min, key.max * q), bit: key.bit, until: now + 0.3 }; }
  }
  this.slipAt = now + 0.5; if (!b) return false;
  this.slipTo = b; return this.slip(now, f);
};

/*
 * 滑步（V0.43，有 slide 的角色）：想好往哪裡走之後，看看用滑的划不划算。三種時候：
 *   收尾   這一下已經打出去了，離下一次出手還久：滑掉收尾，落在下一把打得到他的地方，馬上再出手
 *   貼近   好了、就差一點搆得到
 *   閃     怎麼走都會被打掉一截：滑到他搆不到的地方
 * 方向是走路的方向（真人也一樣），所以會改掉這一刻要按的方向鍵。回傳要按的方向
 */
const NOPE = new Set(['wait', 'hold', 'bait', 'lurk', 'fake']);
P.glideNow = function (now, mv) {
  const L = this.look, m = L.me, h = L.hud, S = m.c.slide, vf = h.vf; if (!S || !vf || vf[5] > 0 || now < this.glideAt || this.helpless || this.rooted || this.wind || this.mounted || CH.lureOf(m.lx).bound) return mv;
  const cost = vf[6] > 0 ? 0 : S.cost * (this.eq.drainMult || 1) * (m.c.grace ? Math.pow(1 - m.c.grace.stamina, vf[3]) : 1); if (cost && (h.ex || this.st < cost + 2)) return mv;
  const f = this.T, on = !!f && f.on && f.seen, w = this.lastForm, end = w ? this.swAt + (w.windup || 0) + (w.active || 0) : 0, left = this.atkAt - now, a = this.arm;
  if (now < end - 0.02) return mv;                                              // 這一下還沒打出去
  const flee = this.moveV < -0.3 && this.near.length > 0, away = this.plan.id === 'retreat' || this.plan.id === 'deny' || this.plan.id === 'kite' || this.plan.id === 'evade';
  const cut = on && !away && left > 0.12 && f.d < a.R + S.distance && this.hittable(f), close = on && !away && !NOPE.has(this.plan.id) && left < 0.15 && !a.gun && f.los && f.d > a.R + 3 && f.d < a.R + S.distance + 12 && this.hittable(f) && this.moveV > -0.2 && (!cost || this.st > 30), run = away && on && f.d < f.arm.R + 40 && !f.arm.gun && (!cost || this.st > 30);
  if (!flee && !cut && !close && !run) return mv;
  const map = L.map, G = gapsOf(map), t = S.distance / S.speed, out = flee && !cut || run; let b = 0, bv = -1e9;
  for (let i = 1; i < 9; i++) {
    let q = glide(map, G, m.x, m.y, Mind.DX[i] * S.distance * 0.5, Mind.DY[i] * S.distance * 0.5), x = q.x, y = q.y; q = glide(map, G, x, y, Mind.DX[i] * S.distance * 0.5, Mind.DY[i] * S.distance * 0.5); x = q.x; y = q.y;
    if (hyp(x - m.x, y - m.y) < S.distance * 0.5) continue; let v = DB[i] === (mv & 15) ? 0.12 : 0;
    for (const z of this.zones || []) if (hyp(z.x - x, z.y - y) < (z.r || 0) + 4) v -= z.touch ? 2 : 0.6;
    for (const r of this.rings) if ((hyp(x - r.x, y - r.y) < r.r) !== r.in) v -= 3;
    for (const g of this.near) if (g !== f && !g.arm.gun) { const e = hyp(g.x - x, g.y - y); if (e < g.arm.R + 6) v -= 0.4; }
    if (on) {
      const o = this.where(f, t, { x: 0, y: 0 }), dx = o.x - x, dy = o.y - y, e = hyp(dx, dy);
      if (out) v += clamp((e - f.arm.R) / 60, -1, 1);
      else if (a.gun) v += e < 40 ? -0.5 : e < 150 ? 0.4 : 0;
      else {
        if (e > a.R - 3 || !map.lineOfSight(x, y, o.x, o.y)) { if (cut || close) v -= 1.2; } else v += 0.6;
        if (e < 11) v -= 0.4;
        if (!f.arm.gun && a.R > f.arm.R + 6 && e > f.arm.R + 1) v += 0.35;       // 我的比較長：落在他搆不到的地方
        if (f.ready < 0.3 && f.still < 0.1 && !f.arm.gun && e > Math.min(f.arm.R, 50)) v += 1.5;                    // 他正要出手：先滑到搆不太到的地方，下一次再滑進來
        if (Math.abs(adiff(Math.atan2(dy, dx), f.t.aim)) < 1.4) v += a.w.form && a.w.form.back ? 0.6 : 0.25;      // 他的背後
      }
    }
    if (v > bv) { bv = v; b = i; }
  }
  if (!b || bv < (out ? -0.2 : 0.3) || !this.press(IN.FLY)) return mv;
  this.glideAt = now + 0.25; this.stats.glides = (this.stats.glides || 0) + 1; this.di = b; this.diAt = now; return DB[b];
};
// 被恐懼、混亂、魅惑的時候也按得出來的那一招（V0.43 斬斷思維）：好了就馬上按
P.breakFree = function () {
  const m = this.look.me, c = m.c, k = c.fickle ? CH.skillOfKind(c, 'unbind') : null, x = k && CH.lureOf(m.lx); if (!k || this.look.hud.cds[k.slot] !== 0 || (m.fl & (CFG.FL.MUTE | CFG.FL.STUN | CFG.FL.DOWN))) return false;
  return ((m.fl & CFG.FL.FEAR) !== 0 || x.charm || x.flee) && this.press(SLOT[k.slot]);
};
