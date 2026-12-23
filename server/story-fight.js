'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本模式的對打（server/story.js 的一部分：install() 把這些函式裝到 Story 上）
 *
 * 玩家這一邊（揮擊、技能、舉盾、擊退、生命）照 room.js 的一般規則；這裡是演員那一邊：追人、舉起來、打下去、守在一個位置、從旁邊繞過去。
 * 演員的 fight = 對打的設定，每個 tick 由 a.ai 帶著跑：
 *   reach 多近就出手（像素）, wind 舉起來到打下去幾秒, rest 打完停幾秒, dmg 打中時畫面上的數字, take 對方的生命扣多少（0 = 不扣）, w 打中的特效用哪一把武器的,
 *   speed 走多快（像素／秒）, who() 可以打的人（房間裡的玩家物件）, sight 多近才開始追（沒寫 = 一直追）
 *   以下是跑的時候自己記的：hit 這一下什麼時候打下去（0 = 沒有在出手）, next 什麼時候才能再出手, on 現在對著誰, pickAt 什麼時候重挑, nav 找路用的
 * 打中送的是和一般對戰一樣的 'hit' 事件；對方舉著盾、而且面對著自己就算擋下。
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const { ACT } = require('../shared/story.js');

const DT = CFG.DT, T = CFG.TILE, DEG = Math.PI / 180;
const GAP = 13;                              // 演員之間至少隔多遠（像素）
const TURN = 0.17;                           // 同一刻不要一大群人一起打下來：前後兩個人出手至少隔幾秒

function r2(v) { return Math.round(v * 100) / 100; }
function bend(a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }

const FIGHT = {
  reach: 21, wind: 0.42, rest: 1.1, dmg: 12, take: 0, w: weaponConfig.index.machete, speed: 44, sight: 0, who: null,
  hit: 0, next: 0, on: null, pickAt: 0, nav: null
};

const methods = {
  // ------------------------------------------------------------------ 給演出用的
  // 追著對手打：who() 不給 = 先來的那位
  hunt(key, o) {
    const a = this.actors.get(key); if (!a) return null;
    a.path = null; a.flee = null; a.pose = 0;
    a.fight = Object.assign({}, FIGHT, { nav: {}, next: this.clock + 0.3 + Math.random() * 0.8, who: () => { const p = this.person('lead'); return p ? [p] : []; } }, o);
    a.ai = q => this.tickHunt(q);
    return a;
  },
  // 守在一個位置（post：[x, y] 格）：對手靠近就上前打，打完回到原位；face = 平常面向哪裡（度）
  guard(key, o) {
    const a = this.actors.get(key); if (!a) return null;
    a.path = null; a.flee = null; a.pose = 0;
    a.fight = Object.assign({}, FIGHT, { nav: {}, next: this.clock + Math.random(), sight: 62, leash: 40, speed: 58, face: 0, post: [a.p.x / T, a.p.y / T], who: () => [] }, o);
    a.ai = q => this.tickGuard(q);
    return a;
  },
  /*
   * 往一個地方去、不想碰到先來的那位：離他近了就從旁邊閃過去。to() 回傳現在要去哪裡（像素），到了就呼叫 there(a)；
   * near = 多近開始閃（像素）
   */
  slip(key, o) {
    const a = this.actors.get(key); if (!a) return null;
    a.path = null; a.flee = null;
    a.fight = Object.assign({}, FIGHT, { nav: {}, near: 58, speed: 50, side: Math.random() < 0.5 ? 1 : -1, to: () => null, there: null }, o);
    a.ai = q => this.tickSlip(q);
    return a;
  },
  // 停下來：站在原地，什麼都不做
  stand(key) { const a = this.actors.get(key); if (a) { a.ai = null; a.fight = null; a.flee = null; a.path = null; } return a; },

  // ------------------------------------------------------------------ 每個 tick
  dazed(a) {                                 // 被打暈：舉起來的那一下也不算了
    const f = a.fight;
    if (this.room.time >= a.p.stunUntil) return false;
    if (f && f.hit) { f.hit = 0; f.next = this.clock + 0.4; }
    return true;
  },
  // 走一步（ang 弧度；null = 站著），同時和旁邊的人保持距離；被打到、站在寒氣裡會變慢
  step(a, ang, speed) {
    const p = a.p, R = this.room;
    let vx = 0, vy = 0;
    if (ang !== null && speed > 0) { vx = Math.cos(ang) * speed; vy = Math.sin(ang) * speed; }
    for (const b of this.actors.values()) {
      if (b === a || !b.ai || !b.p.alive) continue;
      const dx = p.x - b.p.x, dy = p.y - b.p.y, d2 = dx * dx + dy * dy;
      if (d2 >= GAP * GAP) continue;
      const d = Math.sqrt(d2) || 1, k = (GAP - d) / GAP * 80;
      vx += (d2 ? dx / d : Math.cos(p.id)) * k; vy += (d2 ? dy / d : Math.sin(p.id)) * k;
    }
    if (vx * vx + vy * vy < 25) return 0;
    const m = (R.time < p.flinchUntil ? 0.35 : 1) * R.slowOf(p);
    return this.shift(a, vx * m, vy * m);
  },
  pick(a) {
    const f = a.fight, p = a.p;
    if (f.on && f.on.alive && this.clock < f.pickAt) return f.on;
    let best = null, bd = Infinity;
    for (const q of f.who()) {
      if (!q || !q.alive) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y) * (q.sy ? 0.85 : 1);
      if (d < bd) { bd = d; best = q; }
    }
    f.pickAt = this.clock + 0.8 + Math.random() * 0.5; f.on = best;
    return best;
  },
  // 舉起來 → 打下去。回傳 true = 這個 tick 正在出手
  swing(a, q, d) {
    const f = a.fight, p = a.p, now = this.clock;
    if (f.hit) {
      if (now < f.hit) return true;
      f.hit = 0; f.next = now + f.rest * (0.8 + Math.random() * 0.5);
      if (d <= f.reach + 9 && this.map.lineOfSight(p.x, p.y, q.x, q.y)) this.blow(p, q, f);
      return true;
    }
    if (d > f.reach || now < f.next || (q.sy && now < (this.turnAt || 0))) return false;
    if (q.sy) this.turnAt = now + TURN;
    f.hit = now + f.wind;
    this.emit(a.only, 'act', p.id, ACT.STRIKE, f.wind);
    return true;
  },
  tickHunt(a) {
    if (this.dazed(a)) return;
    const f = a.fight, p = a.p, q = this.pick(a);
    if (!q) { this.step(a, null, 0); return; }
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
    if (f.sight && !f.hit) { if (d > f.sight) { this.step(a, null, 0); if (d < f.sight * 1.6) a.want = Math.atan2(dy, dx); return; } f.sight = 0; }
    if (this.swing(a, q, d)) { a.want = Math.atan2(dy, dx); this.step(a, null, 0); return; }
    if (d <= f.reach - 3) { a.want = Math.atan2(dy, dx); this.step(a, null, 0); return; }
    const ang = this.toward(a, q.x, q.y, f.nav);
    a.want = d < 60 || ang === null ? Math.atan2(dy, dx) : ang;
    this.step(a, d <= f.reach ? null : ang, f.speed);
  },
  tickGuard(a) {
    if (this.dazed(a)) return;
    const f = a.fight, p = a.p, px = f.post[0] * T, py = f.post[1] * T, home = Math.hypot(px - p.x, py - p.y);
    const q = this.pick(a), d = q ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity;
    if (q && d <= f.sight) {
      a.want = Math.atan2(q.y - p.y, q.x - p.x);
      if (this.swing(a, q, d)) { this.step(a, null, 0); return; }
      this.step(a, d > f.reach - 2 && home < f.leash ? a.want : null, f.speed);
      return;
    }
    f.hit = 0;
    if (home > 5) { const ang = this.toward(a, px, py, f.nav); if (ang !== null) a.want = ang; this.step(a, ang, f.speed); } else { a.want = f.face * DEG; this.step(a, null, 0); }
  },
  tickSlip(a) {
    if (this.dazed(a)) return;
    const f = a.fight, p = a.p, to = f.to(a), q = this.person('lead');
    if (!to) { this.step(a, null, 0); return; }
    const d = Math.hypot(to[0] - p.x, to[1] - p.y);
    if (d < 5) { if (f.there) f.there(a); return; }
    let ang = this.toward(a, to[0], to[1], f.nav);
    if (ang === null) return;
    const gap = q && q.alive ? Math.hypot(q.x - p.x, q.y - p.y) : Infinity;
    if (gap < f.near) {                      // 往旁邊閃：越近偏得越多；一邊過不去就換一邊
      const off = Math.atan2(p.y - q.y, p.x - q.x), k = 1 - gap / f.near;
      if (Math.abs(bend(ang, off + Math.PI)) < 1.7) {
        let turn = off + f.side * (1.25 - k * 0.7);
        if (this.map.circleBlocked(p.x + Math.cos(turn) * 7, p.y + Math.sin(turn) * 7, CFG.PLAYER_R)) { f.side = -f.side; turn = off + f.side * (1.25 - k * 0.7); }
        ang = turn;
      }
    }
    a.want = ang;
    this.step(a, ang, f.speed * (gap < f.near ? 1.25 : 1));
  },

  // ------------------------------------------------------------------ 打中
  // p（演員）打中 v：o 是 fight 那一份（dmg、take、w）
  blow(p, v, o) {
    const R = this.room, now = R.time;
    if (!v.alive || now < v.invulnUntil) return 0;
    const dir = Math.atan2(v.y - p.y, v.x - p.x), sh = WEAPONS[v.w];
    let res = 1, dmg = o.dmg;
    if (v.sy && v.blocking && sh && sh.shield && Math.abs(bend(v.aim, dir + Math.PI)) <= sh.braceArc * DEG / 2) { res = 2; dmg = 0; }
    if (res === 1) {
      const rs = v.chr.resist;
      v.flinchUntil = now + CFG.FLINCH_TIME * (rs ? rs.flinch : 1);
      if (o.take) v.hp = Math.max(v.sy ? 1 : 0, v.hp - o.take);
    }
    R.events.push(['hit', v.id, p.id, dmg, Math.round(v.x), Math.round(v.y), r2(dir), o.w, res, v.hp, 0, 0, 0, 0]);
    if (v.sa && v.hp <= 0) { v.alive = false; v.respawnAt = Infinity; v.moving = false; v.kvx = 0; v.kvy = 0; this.killed(v, p); }
    return res;
  },
  // 演員倒下：melt = 躺一會兒就不見（不記在地上的人裡面）
  fallen(a, by) {
    const p = a.p;
    if (a.melt) this.sfx(a.only, 'drop', p.x / T, p.y / T);
    if (a.melt) this.emit(a.only, 'fall', p.chr.idx, Math.round(p.x), Math.round(p.y), r2(by ? Math.atan2(p.y - by.y, p.x - by.x) : p.aim));
    a.ai = null; a.path = null; a.flee = null;
  }
};

module.exports = { install(Story) { Object.assign(Story.prototype, methods); } };
