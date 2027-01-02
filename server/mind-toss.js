'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：投擲物（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 *   破片手榴彈  丟在他跑不掉、或一定要經過的地方
 *   閃光彈      準備進攻之前丟在他面前，爆的那一刻自己轉頭；之後趁他看不見的一兩秒貼上去
 *   煙霧彈      逃跑的時候丟在自己要跑的方向，鑽進去就看不到人；拿近戰武器要靠近一直射我的人時，丟在兩個人中間
 *   shield      地上有閃光彈快爆了（誰丟的都一樣）：轉頭不要看
 */
const CFG = require('../shared/config.js');
const { THROWABLES } = require('../shared/weapons.js');
const { Mind, hyp, clamp, adiff } = require('./mind.js');
const Book = require('./playbook.js');

const IN = CFG.IN, DT = CFG.DT, P = Mind.prototype, SPOT = { x: 0, y: 0 };
const BY_CODE = {}; for (const k in THROWABLES) BY_CODE[THROWABLES[k].code] = THROWABLES[k];
// 丟出去停在多遠的地方（輕拋 = 55% 的速度）
const reach = (T, soft) => 8 + T.speed * (soft ? 0.55 : 1) / T.drag * (1 - Math.exp(-T.drag * T.fuse));

P.toss = function (now, f) {
  const h = this.look.hud; if (!h.th || !h.th[1] || this.busy || this.mounted || now < this.thrAt + 1.2 || this.look.mode.throwables === false) return;
  const T = BY_CODE[h.th[0]], B = Book.of(this.look.me.c); if (!T || !f.seen || !this.hittable(f)) return;
  if (B.hold && !B.swingOnly && B.hold(this, f, now)) return;      // swingOnly（V0.63）：那個 hold 只管普攻什麼時候揮，丟東西照常
                          // 打法說先不要出手（例如穿著皮、還沒走到他背後）：丟東西也算出手
  if (T.id === 'frag' && f.t.c.doctrine) return;                    // V0.71：炸不傷她
  const u = T.id === 'frag' ? this.tossFrag(T, f) : T.id === 'flash' ? this.tossFlash(T, f, now) : T.id === 'smoke' ? this.tossSmoke(T, f) : null; if (!u) return;
  if (T.id === 'frag' && this.look.me.body && !this.wyrmTossOk(T, u, reach(T, u.soft))) return;      // V0.63：身體很長，不要炸到自己的尾巴
  this.look2(u.a, u.d, 4); if (Math.abs(adiff(u.a, this.aim)) > 0.12) return;
  if (u.soft) this.bits |= IN.ALT;
  if (this.press(IN.THROW)) { this.thrAt = now; this.stats.throws = (this.stats.throws || 0) + 1; if (T.id === 'flash') this.dazeAt = now + T.fuse; }
};
P.tossFrag = function (T, f) {
  if (!f.los) return null;
  const far = reach(T), near = reach(T, true), o = this.where(f, Math.min(T.fuse, f.still + 0.5), SPOT), m = this.look.me, d = hyp(o.x - m.x, o.y - m.y);
  const soft = Math.abs(d - near) < Math.abs(d - far), off = Math.abs(d - (soft ? near : far));
  if (soft && !(f.still > 0.6)) return null;                             // 太近的自己也會炸到
  if (off > 26 || (f.still < 0.5 && f.chase === false && f.v > 30)) return null;
  return { a: Math.atan2(o.y - m.y, o.x - m.x), d, soft };
};
P.tossFlash = function (T, f, now) {
  const id = this.plan.id; if (!f.los || f.d < 92 || f.d > 200 || f.still > 0.5 || this.hpf < 0.25 || now < this.dazeAt + 3) return null;
  if (id !== 'press' && id !== 'farm' && id !== 'poke' && id !== 'bait' && id !== 'feint' && id !== 'evade') return null;      // evade：甩掉特別強的角色，閃到他就有一兩秒可以離開
  if (Math.abs(adiff(f.t.aim, f.ang + Math.PI)) > 1.3) return null;      // 他背對著：閃不到多少，還會提醒他
  const m = this.look.me, r = reach(T); if (!this.look.map.lineOfSight(m.x + Math.cos(f.ang) * r, m.y + Math.sin(f.ang) * r, f.x, f.y)) return null;
  return { a: f.ang, d: f.d };
};
P.tossSmoke = function (T, f) {
  const m = this.look.me, id = this.plan.id, run = id === 'retreat' || id === 'deny' || id === 'evade';
  if (this.look.haz.some((z) => z.k === 'smoke' && hyp(z.x - m.x, z.y - m.y) < 90)) return null;
  if (run && f.los && f.d < 230) { const w = this.waypoint; if (!w) return null; const a = Math.atan2(w.y - m.y, w.x - m.x); return Math.abs(adiff(a, f.ang)) < 0.9 ? null : { a, d: 90, soft: f.d < 90 }; }
  if (!run && f.los && f.arm.gun && !this.arm.gun && f.d > 125 && f.d < 230 && this.adv < 1.3) return { a: f.ang, d: f.d };
  return null;
};

// 閃光彈快爆了：回傳 true = 這一刻先轉頭
P.shield = function (now) {
  const m = this.look.me, L = this.look, T = THROWABLES.flash; if (this.T && this.T.on && this.T.d < T.hideDist - 12) return false;      // 他就貼在旁邊：閃到了也還看得見他，轉頭反而把背給他打
  for (const g of L.nades) {
    if (g[1] !== T.code) continue; const q = this.nadeMem && this.nadeMem.get(g[0]); if (!q) continue;
    const at = q.t0 + T.fuse - L.lag * DT, dx = q.x + q.vx * 0.2 - m.x, dy = q.y + q.vy * 0.2 - m.y; if (now < at - 0.2 || now > at + 0.08 || hyp(dx, dy) > T.radius + 10 || !L.map.lineOfSight(m.x, m.y, clamp(m.x + dx, 1, L.map.PW - 1), clamp(m.y + dy, 1, L.map.PH - 1))) continue;
    this.look2(Math.atan2(-dy, -dx), 120, 12); return true;
  }
  return false;
};
// 剛才那顆閃光彈閃到他了沒有：畫面上看不出來，只能照位置猜。回傳他大概還要瞎幾秒
P.dazed = function (f, now) { const t = now - this.dazeAt; return t > 0 && t < 1.6 && f.d < 190 ? 1.6 - t : 0; };
