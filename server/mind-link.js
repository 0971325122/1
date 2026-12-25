'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：連段，以及「現在誰強誰弱」（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 *   viewMe、viewOf  把自己、對手整理成同一種樣子，打法資料的 strong、weak 兩邊共用同一份：
 *                   看自己 = 什麼時候該上、什麼時候該小心；看對手 = 什麼時候先避開、什麼時候趁虛而入
 *   tempo           照雙方的強弱，調整這一刻要多積極
 *   link            連段（打法資料的 combos）：第一招打中了，馬上準備下一招（先走到搆得到的距離、分數加高）；
 *                   第一招沒中就停手，剩下的留著，不把整套放完
 */
const CH = require('../shared/characters.js');
const { weaponConfig } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind } = require('./mind.js');

const about = Book.about, P = Mind.prototype;

P.viewMe = function () {
  const m = this.look.me, v = this.vMe || (this.vMe = { me: true, cd: (kind) => this.mineCd(kind) });
  v.c = m.c; v.bits = m.bits; v.fl = m.fl; v.act = m.act; v.lx = m.lx; v.hpf = this.hpf; v.armless = this.unarmed; v.mounted = this.mounted; v.w = this.arm.w.id; return v;
};
P.viewOf = function (f) {
  const t = f.t, v = f.view || (f.view = { me: false, cd: (kind) => this.foeCdOf(f, kind) });
  v.c = t.c; v.bits = t.bits; v.fl = t.fl; v.act = t.act; v.lx = t.lx; v.hpf = f.hp / t.max; v.armless = t.armless; v.mounted = CH.mountedOfBits(t.bits); v.w = f.arm.w.id; return v;
};
P.tempo = function (f, pl) {
  const a = this.viewMe(), up = Book.strong(a), low = Book.weak(a), open = Book.weak(this.viewOf(f));
  pl.wG *= 1 + 0.2 * up + 0.3 * open - 0.2 * low; pl.wR *= 1 + 0.2 * low - 0.2 * open - 0.1 * up;
};

// ------------------------------------------------------------------ 連段
const free = (k) => { const s = about(k); return s.shape === 'buff' || s.shape === 'set' || s.shape === 'util' || s.shape === 'heal'; };      // 不是用來打中人的招：放出來就算成功
// 我剛放了 k：正在連段就往下一步，不然看看它是不是哪一套的第一招
P.link = function (k, now) {
  const C = this.combo, f = this.T;
  if (C && C.steps[C.i] === k.kind) { C.i++; this.linkAt(C, k, now); return; }
  this.combo = null; const L = Book.of(this.look.me.c).combos; if (!L || !f || !f.on) return;
  for (const c of L) if (c.steps[0] === k.kind && (!c.need || c.need(this, f))) { this.combo = { id: c.id, steps: c.steps, i: 1, f, t: now, hit: false, by: 0 }; this.linkAt(this.combo, k, now); return; }
};
P.linkAt = function (C, k, now) {
  const s = about(k); C.t = now; C.hit = free(k); C.by = now + (s.wind ? 0 : s.delay) + (s.speed ? s.max / s.speed : 0) + 0.3;      // 最晚什麼時候會知道有沒有中
  if (C.i >= C.steps.length) this.linkEnd(true);
};
P.linkEnd = function (done) { if (done) this.stats.combos++; this.combo = null; };
P.linkTick = function (now) {
  const C = this.combo; if (!C) return; const f = C.f, h = this.lastHit[f.id];
  if (!f.on || f !== this.T) { this.linkEnd(false); return; }
  if (!C.hit) {
    if (h && h.t >= C.t - 0.01) { C.hit = true; C.t = now; this.planAt = 0; }                             // 中了：馬上改走位
    else if (now > C.by) { this.whiff = { t: now, rest: C.steps.slice(C.i) }; this.stats.whiffs = (this.stats.whiffs || 0) + 1; this.linkEnd(false); }
    return;
  }
  if (now - C.t > 1.5) { this.linkEnd(false); return; }
  const n = C.steps[C.i];
  if (n === 'hit') { if (h && h.t > C.t + 0.02) { C.i++; C.t = now; if (C.i >= C.steps.length) this.linkEnd(true); } }      // 這一步是普攻
  else if (n.slice(0, 2) === 'w:') {                                                                       // 這一步是換武器
    const w = n.slice(2); if (this.arm.w.id === w) { C.i++; if (C.i >= C.steps.length) this.linkEnd(true); }
    else if (!this.busy && now > this.swapAt + 0.4) { const i = weaponConfig.index[w]; if (this.look.hud.sl && this.look.hud.sl.indexOf(i) >= 0) { this.hand.weapon(i); this.swapAt = now; this.stats.swaps++; } else this.linkEnd(false); }
  }
};
// 這一招現在因為連段要加減多少分
P.linkBonus = function (k, f, now) {
  const C = this.combo; if (C && C.hit && C.f === f && C.steps[C.i] === k.kind) return 0.3;
  const w = this.whiff; return w && now - w.t < 0.8 && f.still < 0.1 && w.rest.indexOf(k.kind) >= 0 ? -0.3 : 0;
};
// 下一步要多近才搆得到
P.linkBand = function (f, pl) {
  const C = this.combo; if (!C || !C.hit || C.f !== f) return; const n = C.steps[C.i], k = n === 'hit' || n.slice(0, 2) === 'w:' ? null : CH.skillOfKind(this.look.me.c, n), s = k && about(k), R = s && s.max ? s.max : this.arm.gun ? 0 : this.arm.R;
  if (!R || R > 120) return; pl.id = 'combo'; pl.band = [2, Math.max(12, R - 9)]; pl.wB = Math.max(pl.wB, 0.6); pl.sprint = 1; pl.free = 0; pl.cover = 0;
};
