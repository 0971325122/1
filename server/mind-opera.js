'use strict';
/*
 * PIXEL ARENA V0.54 - 夢魘的大腦：歌劇院的大水晶燈、半邊面具（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 只看地圖資料的 opera 和自己的畫面（look.lamp 是大家都看得到的耐久條；look.tracks 的 lar 是臉上看得到的面具），不看地圖 id。別的地圖全部跳過。
 *
 *   水晶燈 lampTick   每次想的時候：正在掉就當成「幾秒後砸在那裡的一圈」（this.falls，走位和位移都會躲）；看到隊友站在下面就喊
 *          lampZone   耐久低的時候不待在正下方（zonesNow 叫的）
 *          lampWorth  現在把它打下來值多少：敵人在底下、隊友和自己不在、要打幾下（打得越久，底下的人越可能已經走掉）
 *          lampShot   值得就先不打人、改打燈（attack 叫的）；手上有手榴彈、剩一點點的時候也會用丟的
 *          lampLure   一兩下就打得掉的時候：站在濺射範圍的邊上，讓追過來的人從燈底下走
 *   面具   他戴著面具的時候畫面上沒有血條：t.hp 只照「看到的傷害」一路扣下去（senses.js），這裡只負責說出來、去撿
 */
const CFG = require('../shared/config.js');
const { THROWABLES } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');
const { Mind, danger, hyp, clamp, adiff, SLOT } = require('./mind.js');

const about = Book.about, P = Mind.prototype, CODE = LINES.CODE, IN = CFG.IN, HR = CFG.HIT_R;
const LOW = 0.35;                       // 剩不到幾成就不待在正下方
const KEEP = 0.12;                      // 附近沒有人的時候先打到剩幾成就停手，留著一兩下就掉的量
const WAIT = 2.4;                       // 打下來最多花幾秒：再久底下的人早就走了
const SPOT = { x: 0, y: 0 };

P.lampOf = function () { const O = this.look.map.opera; return O && this.look.lamp ? O.lamp : null; };

P.lampTick = function (now, mates) {
  const K = this.lampOf(); if (!K) return; const L = this.look.lamp, m = this.look.me, T = this.tm, S = this.lm || (this.lm = { ph: 0, aim: 0, lure: 0 });
  if (L.ph !== S.ph) {
    S.ph = L.ph;
    if (L.ph === 1) {                                      // 影子：馬上往外跑
      this.falls(K.x, K.y, K.hitR + 4, L.at, K.hitDamage);
      const d = danger('circle', K.x, K.y, L.at, L.at + 0.1, K.splashDamage); d.r = K.splashR; this.dangers.push(d);
      this.planAt = 0; this.stats.lampFalls = (this.stats.lampFalls || 0) + 1;
    }
  }
  if (!T.on) return;
  // 隊友站在快掉下來的燈下面
  if (L.ph === 1 || (L.ph === 0 && L.hp <= K.hp * LOW)) for (const o of mates) if (o.seen && hyp(o.x - K.x, o.y - K.y) < K.hitR + 14) { this.callOut('under', 0, { x: K.x, y: K.y }, now, 7, undefined, 3); break; }
  if (L.ph === 0 && hyp(m.x - K.x, m.y - K.y) < 420) for (const f of this.near) if (f.seen && f.t.lar) { this.callOut('masked', f.id, {}, now, 25, undefined, 8); break; }
};
// 走位：這一塊地方現在多危險（zonesNow 叫的）
P.lampZone = function (now, put) {
  const K = this.lampOf(); if (!K) return; const L = this.look.lamp; if (L.ph !== 0 || L.hp > K.hp * LOW) return;
  const k = 1 - L.hp / (K.hp * LOW); put(K.x, K.y, K.hitR + 12, 22 + 40 * k, 9); if (k > 0.5) put(K.x, K.y, K.splashR, 3, 9);
};

/*
 * 把它打下來值多少（一條命的幾成），不划算回 0。secs = 還要打幾秒
 */
P.lampWorth = function (now, secs) {
  const K = this.lampOf(), m = this.look.me; let v = 0; const t = secs + K.fall;
  const at = (x, y) => { const d = hyp(x - K.x, y - K.y); return d <= K.hitR + 4 ? 2 : d <= K.splashR ? 1 : 0; };
  for (const f of this.near) {
    if (!f.seen && now - f.t.t > 0.6) continue; if (f.t.fl & CFG.FL.INVULN) continue;
    const o = this.where(f, Math.min(t, 0.9), SPOT), a = at(o.x, o.y), b = at(f.x, f.y), stay = f.still > t ? 1 : Math.exp(-0.55 * Math.max(0, t - f.still)), s = Math.min(a, b) === 2 ? 2 : Math.max(a, b) ? 1 : 0;
    if (s === 2) v += (Math.min(1, K.hitDamage / f.hpe) + (K.hitDamage >= f.hpe ? 0.4 : 0)) * stay * 0.75 + Math.min(1, K.splashDamage / f.hpe) * (1 - stay) * 0.5;      // 走得出正下方，多半還是會被碎片割到
    else if (s === 1) v += (Math.min(1, K.splashDamage / f.hpe) + (K.splashDamage >= f.hpe ? 0.4 : 0)) * 0.55;
  }
  if (!v) return 0;
  const me = at(m.x, m.y); if (me === 2) return 0; if (me === 1) v -= Math.min(1, K.splashDamage / m.hp) * (this.look.map.opera ? 0.9 : 1) + (K.splashDamage >= m.hp ? 1 : 0);
  if (this.tm.on) for (const o of this.knownMates(now)) { const s = at(o.x, o.y), hp = Math.max(1, o.hpf * ((o.c && o.c.stats.hp) || 100)); if (s === 2) v -= 0.9 * Math.min(1, K.hitDamage / hp); else if (s) v -= Math.min(1, K.splashDamage / hp) * 0.9; }
  return v;
};
// 手上這把槍要幾秒打得掉（打不到 = 99）
P.lampSecs = function () {
  const K = this.lampOf(), L = this.look.lamp, a = this.arm, m = this.look.me; if (!K || L.ph !== 0 || !a.gun || a.circle || !(a.w.damage > 0) || a.w.thread) return 99;
  const d = hyp(K.x - m.x, K.y - m.y); if (d > a.R + K.r - 8) return 99;
  const w = this.look.map.raycast(m.x, m.y, K.x, K.y); if (w && hyp(w.x - K.x, w.y - K.y) > K.r - 4) return 99;
  const n = Math.ceil(L.hp / (a.w.damage * (a.w.pellets || 1))); return (n - 1) * a.cd + d / Math.max(200, a.speed) + Math.max(0, this.atkAt - this.look.now);
};

// 值得就打燈（attack 最前面叫）。回傳 true = 這一刻不打人了
P.lampShot = function (f, now) {
  const K = this.lampOf(); if (!K || this.look.lamp.ph !== 0) return false; const S = this.lm || (this.lm = { ph: 0, aim: 0, lure: 0 }), m = this.look.me, L = this.look.lamp;
  const secs = this.lampSecs();
  if (secs > WAIT) return this.lampNade(now, K, L) || (this.lampWorth(now, 0.6) > 0.3 && this.lampSkill(now, L.hp));
  if (now >= (S.next || 0)) {
    S.next = now + 0.2;
    // 同樣的時間拿來打人能打掉他幾成：正在打的人快死了就先收掉
    const mine = f && f.on && f.los && f.d < this.arm.R ? Math.min(1, this.rateAt(this.arm, f.d, f.turn, 1) * (secs + 0.15) / f.hpe) : 0, v = this.lampWorth(now, secs) - mine;
    const on = v > (now < S.aim || L.hp <= K.hp * KEEP ? 0.02 : 0.08); if (on && now >= S.aim) { this.stats.lampShots = (this.stats.lampShots || 0) + 1; if (this.tm.on) this.callOut('shoot', 0, { x: K.x, y: K.y, self: 1 }, now, 6, undefined, 3); }
    S.aim = on ? now + 0.3 : 0;
  }
  if (now >= S.aim) return false;
  const a = this.arm, d = hyp(K.x - m.x, K.y - m.y); this.look2(Math.atan2(K.y - m.y, K.x - m.x), d, 5); if (this.ch && this.note1) this.note1('lamp', 'lamp');
  const h = this.look.hud; if (h.m === 0) { if (h.r > 0) this.hand.reload(); return true; }
  if (this.off < Math.atan2(K.r - 6, d)) { if (a.w.auto) this.bits |= IN.FIRE; else if (now >= this.atkAt) this.press(IN.FIRE); }
  return true;
};
/*
 * 拿近戰武器的人用飛得出去的招打燈（毀滅之戟、血團、火浪…；衝刺、貼身的招打不到）。least = 至少要這麼痛才放
 */
P.lampSkill = function (now, least) {
  const K = this.lampOf(), m = this.look.me; if (!K || this.busy || this.muted || this.mounted || now < (this.castNext || 0)) return false;
  const d = hyp(K.x - m.x, K.y - m.y), a = Math.atan2(K.y - m.y, K.x - m.x); let b = null;
  for (const k of this.ready) {
    const s = about(k); if (s.rush || k.ult || k.covenant || k.mount || k.aux || !(s.dmg >= least) || k.cooldown > 16) continue;
    if (s.shape === 'line' ? d < s.max + K.r - 10 && d > (s.min || 0) : s.shape === 'spot' && d < s.max && s.r > 20) if (!b || k.cooldown < b.cooldown) b = k;
  }
  if (!b || !this.look.map.lineOfSight(m.x, m.y, K.x, K.y)) return false;
  this.look2(a, Math.min(d, about(b).max || d), 5); if (Math.abs(adiff(a, this.aim)) > 0.2) return true;
  if (this.press(SLOT[b.slot])) { this.castNext = now + 0.4; this.stats.lampCasts = (this.stats.lampCasts || 0) + 1; } return true;
};
// 剩一點點、手上有手榴彈、燈底下有人：丟過去（飛過去算一次、爆炸再算一次）
P.lampNade = function (now, K, L) {
  const h = this.look.hud, m = this.look.me; if (!h.th || h.th[0] !== THROWABLES.frag.code || !h.th[1] || L.hp > 70 || now < this.thrAt + 1.2 || this.look.mode.throwables === false) return false;
  const d = hyp(K.x - m.x, K.y - m.y); if (d < 70 || d > 190 || this.lampWorth(now, 1.2) < 0.35 || !this.look.map.lineOfSight(m.x, m.y, K.x, K.y)) return false;
  const a = Math.atan2(K.y - m.y, K.x - m.x); this.look2(a, d, 5); if (Math.abs(adiff(a, this.aim)) > 0.12) return true;
  if (this.press(IN.THROW)) { this.thrAt = now; this.stats.throws = (this.stats.throws || 0) + 1; } return true;
};

/*
 * 附近沒有人的時候先把它打殘：留著一兩下就掉得下來的量，之後有人走到底下就用得上（server/mind-act.js 的 act、roam 叫）
 * 打的時候會出聲、會露出位置，所以聽到附近有人就不打
 */
P.lampPrep = function (now) {
  const K = this.lampOf(), L = this.look.lamp, a = this.arm, m = this.look.me; if (!K || L.ph !== 0 || L.hp <= K.hp * KEEP || this.hpf < 0.5 || this.busy) return false;
  const d = hyp(K.x - m.x, K.y - m.y); if (!a.gun) return d > K.hitR + 30 && this.lampSkill(now, 15);
  if (L.hp <= a.w.damage * (a.w.pellets || 1) || d < K.hitR + 30 || this.lampSecs() > 90 || (a.w.mag > 0 && !a.w.noAmmo && this.look.hud.r < a.w.mag)) return false;
  for (const h of this.look.heard) if (now - h.t < 1.5 && h.near) return false;
  if (this.tm.on) for (const o of this.knownMates(now)) if (hyp(o.x - K.x, o.y - K.y) < K.hitR && L.hp < K.hp * 0.5) return false;
  this.look2(Math.atan2(K.y - m.y, K.x - m.x), d, 2); if (this.off < Math.atan2(K.r - 8, d)) { if (a.w.auto) this.bits |= IN.FIRE; else if (now >= this.atkAt) this.press(IN.FIRE); }
  return true;
};
// 沒有線索的時候：拿著不耗彈藥的槍、燈還有很多耐久，就走到看得到它的地方去打
P.lampGoal = function () {
  const K = this.lampOf(), L = this.look.lamp, a = this.arm, m = this.look.me; if (!K || L.ph !== 0 || a.circle || a.w.thread || !(a.w.damage > 0) || L.hp <= K.hp * KEEP || this.hpf < 0.5) return null;
  if (a.gun ? this.lampSecs() < 90 : !this.ready.some((k) => { const s = about(k); return !s.rush && !k.ult && !k.covenant && !k.mount && !k.aux && s.dmg >= 15 && k.cooldown <= 16 && (s.shape === 'line' && s.max > 150 || s.shape === 'spot'); })) return null; let b = null, bd = 620; for (const s of this.lampSpots()) { const d = hyp(s.x - m.x, s.y - m.y); if (d < bd && this.look.map.lineOfSight(s.x, s.y, K.x, K.y)) { bd = d; b = s; } }
  return b;
};
// 沒有線索的時候可以去看看的地方：大廳四周（濺射範圍外面，看得到燈）
P.lampSpots = function () { const K = this.lampOf(); if (!K) return []; return this.lampAt || (this.lampAt = [[-1, 0], [1, 0], [-1, 0.35], [1, 0.35], [-1, -0.35], [1, -0.35]].map(([x, y]) => ({ x: K.x + x * (K.splashR + 20), y: K.y + y * 60 }))); };

// 引人進來：他是近戰、正追著我，燈一兩下就掉。站到燈的另一邊、濺射範圍剛好外面，他直直追過來就會走過正下方
P.lampLure = function (f, pl, now) {
  const K = this.lampOf(); if (!K || !f || !f.on || f.arm.gun || this.itch > 0.7 || pl.id === 'retreat' || pl.id === 'last' || f.d < 70 || f.hpe < 35) return false;
  const L = this.look.lamp, m = this.look.me, a = this.arm; if (L.ph !== 0 || !a.gun || a.circle || !(a.w.damage > 0) || Math.ceil(L.hp / (a.w.damage * (a.w.pellets || 1))) * a.cd > 1.3) return false;
  const dm = hyp(m.x - K.x, m.y - K.y), df = hyp(f.x - K.x, f.y - K.y); if (dm > 300 || df > 330 || df < K.hitR) return false;
  const R = Math.min(K.splashR + 12, a.R + K.r - 16), g = Math.atan2(K.y - f.y, K.x - f.x); let b = null, bv = 1e9;
  for (let i = -3; i <= 3; i++) { const x = K.x + Math.cos(g + i * 0.3) * R, y = K.y + Math.sin(g + i * 0.3) * R; if (this.look.map.circleBlocked(x, y, 8) || !this.look.map.lineOfSight(x, y, K.x, K.y)) continue; const v = hyp(x - m.x, y - m.y) + Math.abs(i) * 14; if (v < bv) { bv = v; b = { x, y }; } }
  if (!b || bv > 260) return false;
  pl.id = 'lamplure'; pl.band = null; pl.free = 0.9; pl.sprint = 1; pl.wG *= 0.8; pl.cover = 0; this.goTo(b.x, b.y, now);
  const S = this.lm; if (S && now > S.lure) this.stats.lampLures = (this.stats.lampLures || 0) + 1; if (S) S.lure = now + 3;
  return true;
};

// 聽到隊友說：別站燈下、我打燈 → 那一圈先不要去
const OPERA_HEAR = {
  under(M, m, now) { const K = M.lampOf(); if (K) shun(M, K, K.hitR + 26, now + 3); return { yes: true, news: false }; },
  shoot(M, m, now) { const K = M.lampOf(); if (K) shun(M, K, K.splashR * 0.8, now + 3); return { yes: true, news: false }; },
  masked(M, m, now) { M.tm.known['masked:' + m.who] = { t: now, n: 0, seen: 0 }; M.alertOf('masked', m.who, now, 8); return { yes: true, news: false }; }
};
function shun(M, K, r, until) { const L = M.tm.shy || (M.tm.shy = []); L.push({ x: K.x, y: K.y, r, until }); if (L.length > 6) L.shift(); }

module.exports = { OPERA_HEAR, CODE, HR, clamp };
