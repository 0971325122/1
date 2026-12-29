'use strict';
/*
 * PIXEL ARENA V0.61 - 夢魘的大腦：溫迪戈「無止境的飢餓」第 4 級的毀滅之戟（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 只看招式資料裡的 ruin（shared/characters.js 的 hurlRuin），不看角色名字。
 *   自己  ruinAim    一秒蓄力加飛行之後，往哪裡丟最划算：排在同一條線上的、落點 140 px 內站得近的都算
 *         ruinUse    現在開始蓄力值多少（playbook.js 的 BOOK.wendigo.use 叫的）
 *         ruinGuide  蓄力中一直重新瞄（guide 叫的）
 *   對手  ruinFlee   看到黑紅色蓄力：橫著離開那條線最好；沿著線直直後退、留在落點那一圈裡最糟（judge 叫的）
 */
const CFG = require('../shared/config.js');
const { Mind, hyp, clamp, adiff, clearLine, gapsOf, PX, PY, S, SH } = require('./mind.js');

const P = Mind.prototype, HR = CFG.HIT_R, O = { x: 0, y: 0 };

// lead = 還要蓄多久。回傳 { a, d, v, n }：v 是幾條命、n 是大概打得到幾個人
P.ruinAim = function (lead, s) {
  const m = this.look.me, map = this.look.map, G = gapsOf(map), L = [];
  for (const g of this.near) {
    if (!g.on || (!g.seen && this.look.now - g.t.t > 0.6) || (g.t.fl & CFG.FL.INVULN)) continue;
    const q = this.where(g, lead + g.d / s.speed, O), x = q.x, y = q.y, d = hyp(x - m.x, y - m.y); if (d > s.max + s.splash) continue;
    L.push({ g, x, y, d, a: Math.atan2(y - m.y, x - m.x), loose: 6 + Math.min(40, Math.max(g.v, g.sp * 0.5) * lead * 0.45) });
  }
  let b = null;
  const look = (a, d) => {
    d = clamp(d, 60, s.max); const ux = Math.cos(a), uy = Math.sin(a), w = map.raycast(m.x, m.y, m.x + ux * d, m.y + uy * d); if (w) d = Math.max(0, hyp(w.x - m.x, w.y - m.y) - 3);
    const ex = m.x + ux * d, ey = m.y + uy * d; let v = 0, n = 0;
    for (const q of L) {
      const dx = q.x - m.x, dy = q.y - m.y, al = dx * ux + dy * uy, of = Math.abs(dx * uy - dy * ux), e = hyp(q.x - ex, q.y - ey); let p = 0, dmg = 0;
      if (al > 0 && al < d + s.r) { p = clamp((s.r + HR + q.loose - of) / (q.loose * 2), 0, 1) * 0.9; dmg += s.hit * p; }
      if (e < s.splash && clearLine(map, G, ex, ey, q.x, q.y)) { const z = clamp((s.splash - e) / 40, 0, 1) * 0.85; dmg += s.sd * z; p = Math.max(p, z); }
      if (p > 0.15) { n++; v += this.worth(q.g, dmg, 1, 0, 0.4 * p); }
    }
    if (!b || v > b.v + 0.02) b = { a, d, v, n };
  };
  for (const q of L) {
    look(q.a, q.d); look(q.a, q.d + 70);                         // 穿過他、落在後面的人旁邊
    for (const r of L) if (r !== q) { const x = (q.x + r.x) / 2, y = (q.y + r.y) / 2; look(Math.atan2(y - m.y, x - m.x), hyp(x - m.x, y - m.y)); if (r.d > q.d) look(q.a, r.d); }
  }
  return b;
};
P.ruinUse = function (k, f, s, now) {
  if (!f.seen && !f.los) return null; const b = this.ruinAim(k.charge, s); if (!b || b.d < 40) return null;
  const v = b.v - this.price(k) - this.risk(s, f, 0.6) * 0.8; if (!(v > 0)) return null;
  this.memo.p = clamp(b.v, 0, 1); return { v, a: b.a, d: b.d, tol: 0.5 };      // 蓄力的一秒裡還會一直瞄，開始的時候不用很準
};
P.ruinGuide = function (left, s) {
  const b = this.ruinAim(left, s); if (!b || !b.n) return false;
  this.look2(b.a, b.d, 9); if (left < 0.14) this.stats.ruins = (this.stats.ruins || 0) + 1; if (b.n > 1 && left < 0.14) this.stats.ruinMany = (this.stats.ruinMany || 0) + 1; return true;
};

/*
 * 對手在蓄第 4 級的毀滅之戟：PX、PY 是這一種走法接下來每 0.1 秒的位置。line = 離他瞄的那條線多遠；落點不知道，
 * 當作最可能瞄的是「線上離我最近的地方」和「線的盡頭（牆）」
 */
P.ruinFlee = function (now) {
  let v = 0; const m = this.look.me, map = this.look.map;
  for (const f of this.near) {
    const w = f.wind; if (!w || !w.s.ruin || !f.seen || w.at < now - 0.05) continue; const s = w.s;
    const a = f.t.aim, ux = Math.cos(a), uy = Math.sin(a), at = (x, y) => [(x - f.x) * ux + (y - f.y) * uy, Math.abs((x - f.x) * uy - (y - f.y) * ux)], [al0, of0] = at(m.x, m.y);
    if (al0 < -30 || al0 > s.max + s.splash || of0 > s.splash + 60) continue;
    const [al, of] = at(PX[S], PY[S]), hp = Math.max(1, m.hp), side = clamp((of - of0) / 60, -1, 1);
    v += side * 0.9;                                                             // 橫著跑開
    v -= clamp((s.r + HR + 6 - of) / 20, 0, 1) * Math.min(1.2, s.hit / hp) * 0.6;      // 還在線上
    v -= Math.max(0, clamp((al - al0) / 80, 0, 1) - clamp((of - of0) / 40, 0, 1)) * 0.35;      // 沿著線直直後退
    const h = map.raycast(f.x, f.y, f.x + ux * s.max, f.y + uy * s.max), end = h ? hyp(h.x - f.x, h.y - f.y) : s.max;
    for (const d of [Math.min(end, Math.max(60, al0)), end]) { const e = hyp(PX[S] - f.x - ux * d, PY[S] - f.y - uy * d), x = f.x + ux * d, y = f.y + uy * d; if (e < s.splash + 10 && map.lineOfSight(f.x + ux * (d - 4), f.y + uy * (d - 4), PX[S], PY[S])) v -= (1 - e / (s.splash + 10)) * Math.min(1, s.sd / hp) * (d === end && end > al0 + 60 ? 0.35 : 0.8) + 0.1; }
    this.stats.ruinSeen = (this.stats.ruinSeen || 0) + (this.wk.di === 0 ? 1 : 0);
  }
  return v;
};
module.exports = { SH, adiff };
