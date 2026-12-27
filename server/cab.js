'use strict';
/*
 * PIXEL ARENA - 賭場的公共電梯（V0.59）：大廳東側，直達三樓、四樓
 *
 * 車廂只有一台：停在某一層，別層的人要按鈴等它過來。每一層有一間一樣大的車廂（shared/casinofloors.js 的 shaft），另外有一間「電梯裡」：
 *   門關上之後，站在裡面的人一起搬到「電梯裡」，過幾秒（很慢）再搬到那一層的車廂、開門。相對位置不變，所以畫面看起來就是同一間。
 *   路上的這幾秒，瀏覽器剛好把下一層先載好。
 * 等級：按樓層的人要夠格（三樓生鐵、四樓青金）；一起站在裡面的人跟著走（混得上去，但是警衛看到會請人出去）。
 *
 * mode：idle 停著，有人走近才開門   open 剛到，開著門等   shut 門要關了   go 在走
 * 快照 lc = [mode 0 idle 1 open 2 shut 3 go, 現在在第幾層, 要去第幾層（-1 = 還沒決定）, 這一段還有幾秒, 這一段一共幾秒, 按了哪幾層的位元, 第幾趟]（在車廂裡、或站在電梯門附近的人，有變才送）
 */
const C = require('../shared/casino.js');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const MODE = { idle: 0, open: 1, shut: 2, go: 3 }, LEVEL = { G: 1, 3: 3, 4: 4 };
const STOPS = C.links.filter((l) => l.pub && l.f !== C.CAB).map((l) => ({ f: l.f, l, d: C.doors.find((d) => d.kind === 'lift' && d.f === l.f), lv: LEVEL[C.floors[l.f].id] }));
const INSIDE = C.links.find((l) => l.pub && l.f === C.CAB), stopAt = (f) => STOPS.find((s) => s.f === f);
const RULES = { base: 4, each: 2.5, dwell: 5, close: 0.8, near: 30, ring: 46 };      // 起步加煞車幾秒、每一層幾秒、到了之後開著門幾秒、門關好之後幾秒才動、多近算走過來了、按鈴要多近

class Cab {
  constructor(casino) { this.c = casino; this.room = casino.room; this.at = 0; this.mode = 'idle'; this.until = 0; this.span = 0; this.to = -1; this.calls = []; this.dir = 1; this.trip = 0; this.ver = 1; }
  time(a, b) { return RULES.base + RULES.each * Math.abs(stopAt(a).lv - stopAt(b).lv); }
  inside(p) { const l = C.linkAt(p.x, p.y); return l && l.pub ? l : null; }
  riders(l) { const o = []; for (const p of this.room.players.values()) if (p.alive && !p.gone && C.linkAt(p.x, p.y) === l) o.push(p); return o; }

  // 車廂裡的按鈕
  press(p, f) {
    const l = this.inside(p), s = stopAt(f); if (!l || !s || !this.c.free(p) || this.c.stateOf(p).lv < s.l.need) return false; if (this.mode !== 'go' && f === this.at) { this.open(); return true; }
    if (this.mode === 'go' && f === this.to) return true; this.ask(f); return true;
  }
  // 樓層的鈴
  call(p, f) { const s = stopAt(f); if (!s) return false; if (this.mode !== 'go' && this.at === f) this.open(); else this.ask(f); this.room.events.push(['Lr', p.id, Math.round(s.d.box.x), Math.round(s.d.box.y + s.d.box.h / 2), f]); return true; }
  ask(f) { if (this.calls.indexOf(f) < 0) { this.calls.push(f); this.ver++; } }
  open() { if (this.mode === 'shut' || this.mode === 'idle') { this.mode = 'open'; this.set(RULES.dwell * 0.7); } }
  set(sec) { this.until = this.room.time + sec; this.span = sec; this.ver++; }

  // 下一站：先順著現在的方向，沒有了再回頭
  next() { const h = stopAt(this.at).lv, l = this.calls.filter((f) => f !== this.at).map((f) => [stopAt(f).lv - h, f]); if (!l.length) return -1; const on = l.filter((q) => q[0] * this.dir > 0), q = (on.length ? on : l).sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]))[0]; this.dir = Math.sign(q[0]); return q[1]; }
  carry(from, to, ps) { for (const p of ps) { this.c.move(p, to.box.x + clamp(p.x - from.box.x, 6, to.box.w - 6), to.box.y + clamp(p.y - from.box.y, 6, to.box.h - 6), 8, to); } }

  tick(now) {
    const s = stopAt(this.at);
    if (this.mode === 'go') {
      if (now < this.until) return; const t = stopAt(this.to), ps = this.riders(INSIDE); this.at = this.to; this.to = -1; this.calls = this.calls.filter((f) => f !== this.at); this.mode = 'open'; this.carry(INSIDE, t.l, ps); this.c.hold[t.d.i] = now + 0.5; this.set(RULES.dwell);
      this.room.events.push(['Lg', Math.round(t.d.box.x), Math.round(t.d.box.y + t.d.box.h / 2), this.at]); return;
    }
    if (this.mode === 'open' && now >= this.until) { this.mode = 'idle'; this.ver++; }
    if (this.mode === 'idle' && this.calls.length) { if (this.next() < 0) { this.calls = []; this.ver++; this.open(); return; } this.mode = 'shut'; this.gone = 0; this.set(2); return; }
    if (this.mode === 'shut') {
      if (this.next() < 0) { this.mode = 'idle'; this.calls = []; this.ver++; return; }
      if (this.c.isOpen(s.d.i)) { this.gone = 0; return; } if (!this.gone) { this.gone = now + RULES.close; return; } if (now < this.gone) return;      // 門關好了才走
      this.to = this.next(); this.mode = 'go'; this.trip++; this.carry(s.l, INSIDE, this.riders(s.l)); this.set(this.time(this.at, this.to));
    }
  }
  // 電梯門：剛到的那幾秒一直開著；停著的時候有人走近才開
  doorsFor(near) {
    if (this.mode === 'go' || this.mode === 'shut') return; const s = stopAt(this.at); if (this.mode === 'open') { near.add(s.d.i); return; }
    const b = s.d.leafBox; for (const p of this.room.players.values()) if (p.alive && !p.gone && !p.cg && Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h)) < RULES.near && (C.floorAt(p.x, p.y) || {}).i === s.f) { near.add(s.d.i); return; }
  }
  // 斷線、離開的時候人在電梯裡面：回來站在大廳的電梯門口
  landing(f) { const d = stopAt(f).d, b = d.box; return { x: b.x - 22, y: b.y + b.h / 2 }; }
  row() { const n = this.room.time; let m = 0; for (const f of this.calls) m |= 1 << f; return [MODE[this.mode], this.at, this.mode === 'go' ? this.to : this.calls.length ? this.next2() : -1, Math.round(Math.max(0, this.until - n) * 10) / 10, this.span, m, this.trip]; }
  next2() { const d = this.dir, r = this.next(); this.dir = d; return r; }
  snap(p, msg) {
    const s = p.cz, F = C.floorAt(p.x, p.y), here = F && (F.i === C.CAB || STOPS.some((q) => q.f === F.i && Math.hypot(q.d.box.x - p.x, q.d.box.y + 32 - p.y) < 210)); if (!here) { if (s.lcv) { s.lcv = 0; msg.lc = 0; } return; } if (s.lcv === this.ver) return; s.lcv = this.ver; msg.lc = this.row();
  }
}
module.exports = { Cab, STOPS, INSIDE, RULES, stopAt };
