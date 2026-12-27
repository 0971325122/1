'use strict';
/*
 * PIXEL ARENA - 地下拳場（V0.58）：全賭場唯一可以合法動手的地方
 *
 * 找場主報名：和別的玩家打（等第二個人來）、對夢魘、挑戰冠軍；沒人報名又有觀眾的時候，場主自己安排兩個夢魘打一場。
 * 一場：open 下注 → fight 關進鐵籠打 → over 公布。倒下只算敗場：不會死、不掉籌碼、不算犯規。鐵籠裡的人只有對手打得到，也打不到外面的人。
 * 下注的錢放進兩邊的池子（莊家先在兩邊各放一點），贏的那邊照比例分，抽一點。場上的人自己不能下注。
 * 故意輸：可以，但是沒有認真打（對手幾乎沒受傷）有機會被看出來，算出千，賭注全部退回。
 *
 * 快照 nw.v = [0 沒事／1 有人在等／2 下注／3 開打／4 公布, 甲, 乙, 哪一種（0 玩家 1 夢魘 2 冠軍 3 表演賽）, 甲的池子, 乙的池子, 還有幾秒, 誰贏（0 甲 1 乙 −1 還沒／平手）, 冠軍是誰]
 */
const C = require('../shared/casino.js');
const N = require('../shared/nook.js');
const G = require('../shared/gamble.js');
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const { RULES } = N, R = RULES.ring, { IN } = CFG, T = 16;
const F = C.floors[3], at = (x, y) => ({ x: (F.at[0] + x) * T, y: (F.at[1] + y) * T }), CORNER = [at(89.4, 35.8), at(98.6, 35.8)], OUT = [at(91.4, 44.6), at(95.8, 44.6)], GONG = at(97.6, 44);
const MOVE = [[1, 0, IN.RIGHT], [-1, 0, IN.LEFT], [0, 1, IN.DOWN], [0, -1, IN.UP]], CAST = ['wendigo', 'vampire', 'lich', 'marksman', 'miko', 'phantom', 'banshee', 'dullahan'], CHAMP = 'goliath';

class Ring {
  constructor(nook) { this.k = nook; this.c = nook.c; this.room = nook.room; this.phase = 'idle'; this.wait = null; this.side = [null, null]; this.kind = 0; this.bets = new Map(); this.pool = [0, 0]; this.until = 0; this.goAt = 0; this.win = -1; this.quietAt = 40; this.gateOpen = false; this.champId = 0; this.press = [0, 0]; }
  get now() { return this.room.time; }
  bump() { this.k.ver++; }
  gone(p) { return !p || this.room.byId.get(p.id) !== p; }
  // 正在籠子裡打的人
  sideOf(p) { return this.phase !== 'fight' || !p ? -1 : this.side.indexOf(p); }
  fighter(p) { return this.sideOf(p) >= 0; }
  booked(p) { return this.wait === p || (this.phase !== 'idle' && this.side.indexOf(p) >= 0); }
  // 打不打得到：籠子裡的只有對手打得到，也打不到外面
  shield(v, a) { if (this.phase !== 'fight') return false; if (a && a.zb === 2) a = this.room.byId.get(a.mo); const i = this.sideOf(v), j = this.sideOf(a); if (i < 0 && j < 0) return false; if (i >= 0 && (!a || a === v)) return false; return !(i >= 0 && j >= 0 && i !== j); }

  // ------------------------------------------------------------------ 場主的選單
  menu(p) { const k = this.k.st(p), b = this.bets.get(p); return this.k.menu(p, 'ring', [this.booked(p) ? 1 : 0, b ? [b.side, b.n] : 0, Math.max(0, Math.round((k.cool.purse || 0) - this.now)), k.wins || 0, k.losses || 0]); }
  pick(p, i, a) {
    const k = this.k, s = p.cz; if (i === 5) { if (this.wait === p) { this.wait = null; this.phase = 'idle'; this.bump(); } return; }
    if (i === 3 || i === 4) {                               // 下注：a = 多少
      const sd = i - 3; if (this.phase !== 'open' || this.booked(p)) return void k.tell(p, 'notnow'); if (a < 5 || a > G.cap(s.lv)) return void this.c.sayTo(p, 8, 5); const had = this.bets.get(p); if (had && had.side !== sd) return void k.tell(p, 'otherside'); if ((had ? had.n : 0) + a > G.cap(s.lv) || a > s.chips) return void this.c.sayTo(p, 8, a); this.c.pit.take(p, a); if (had) had.n += a; else this.bets.set(p, { side: sd, n: a }); this.pool[sd] += a; this.bump(); k.log(p, 'ringbet', a); k.tell(p, 'betted', a, this.side[sd] ? this.side[sd].id : 0); return;
    }
    if (this.booked(p) || s.stars || (this.phase !== 'idle' && this.phase !== 'wait')) return void k.tell(p, s.stars ? 'wantedring' : 'ringbusy');
    if (i === 0) { if (this.wait && this.wait !== p && !this.gone(this.wait)) { const o = this.wait; this.wait = null; this.start(o, p, 0); } else { this.wait = p; this.phase = 'wait'; this.until = this.now + 90; this.bump(); k.tell(p, 'waiting'); } return; }
    if (i === 1 || i === 2) { const z = this.hire(i === 2 ? CHAMP : null, i === 2); if (!z) return void k.tell(p, 'ringbusy'); this.wait = null; this.start(p, z, i); }
  }
  // 請一位夢魘（或冠軍）上場
  hire(who, champ) {
    const room = this.room, zid = room.nextNpcId(), l = CAST.filter((c) => !this.side.some((q) => q && q.chr && q.chr.id === c)), z = room.addPlayer({ id: 'cf' + zid, emit() {} }, '', { npc: who || l[Math.floor(this.k.rnd() * l.length)], zid }); if (!z) return null; const s = this.c.stateOf(z); z.zb = 1; z.cf = { seq: 0, skill: 0, bit: 0, off: 0, way: 1, turn: 0, champ: !!champ }; s.in = true; s.lv = champ ? 6 : 3; s.base = s.lv; s.chips = 0; const q = OUT[this.k.rnd() < 0.5 ? 0 : 1]; room.spawn(z, { x: q.x + (champ ? 150 : 60), y: q.y + 20 }); z.invulnUntil = 0; if (champ) { z.maxHp = Math.round(z.maxHp * R.champ); this.champId = z.id; } z.hp = z.maxHp; return z;
  }
  start(a, b, kind) { this.side = [a, b]; this.kind = kind; this.phase = 'open'; this.until = this.now + R.open; this.bets.clear(); const h = R.house; this.pool = kind === 2 ? [h * 0.5, h * 1.5] : [h, h]; this.win = -1; this.k.world('gong', GONG.x, GONG.y, null, 1); this.bump(); for (const p of this.side) if (p && !p.zb) this.k.tell(p, 'booked', Math.round(R.open)); }

  // ------------------------------------------------------------------ 開打
  begin() {
    if (this.side.some((p) => this.gone(p) || !p.alive || (p.cz && (p.cz.held || p.cz.jail || p.cz.out)))) return this.cancel(); this.phase = 'fight'; this.goAt = this.now + 2.5; this.until = this.goAt + R.fight; this.press = [0, 0]; this.gateOpen = false; this.rang = false;
    this.side.forEach((p, i) => { const s = p.cz, q = CORNER[i], k = p.zb ? null : this.k.st(p); this.c.pit.up(p); this.room.releaseAll(p); if (k) { k.sit = k.work = k.hide = null; this.k.touch(p); } s.keepHp = p.hp; p.hp = p.maxHp; if (p.zb) { p.x = q.x; p.y = q.y; p.hFrom = this.room.tick; } else this.c.move(p, q.x, q.y, 8, null, 0); p.aim = i ? Math.PI : 0; s.armed = true; s.hot = this.now + 999; s.drawAt = 0; s.ver = 0; p.stunUntil = 0; }); this.c.ver++; this.k.world('gong', GONG.x, GONG.y, null, 2); this.bump();
  }
  // 按鍵：倒數的時候不能動；開打之後照自己的操作
  gate(p, bits) { const i = this.sideOf(p); if (i < 0) return bits; if (this.now < this.goAt) return 0; if (bits & (IN.FIRE | IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.THROW)) this.press[i]++; return bits; }
  // 被打到倒下：不會死，這一場結束。回傳 true = 這一下交給拳場處理了
  knock(v) { const i = this.sideOf(v); if (i < 0) return false; v.hp = 1; this.finish(1 - i); return true; }
  finish(w) {
    if (this.phase !== 'fight') return; const k = this.k, L = w < 0 ? null : this.side[1 - w], Wn = w < 0 ? null : this.side[w], hurt = w < 0 ? 1 : 1 - Wn.hp / Wn.maxHp; let dive = false; this.phase = 'over'; this.until = this.now + R.over; this.win = w; this.gateOpen = true;
    if (L && !L.zb && !this.gone(L) && hurt < R.hit && this.press[1 - w] < 14 && k.rnd() < R.seen) dive = true;                              // 沒有認真打：被看出來
    this.k.world('ko', CORNER[0].x + 74, CORNER[0].y, L, dive ? 3 : w < 0 ? 2 : 1); const total = this.pool[0] + this.pool[1];
    for (const [p, b] of this.bets) { if (this.gone(p)) continue; if (dive || w < 0) { this.c.pit.give(p, b.n); k.tell(p, dive ? 'divebets' : 'drawbets', b.n); continue; } const back = b.side === w ? Math.floor(b.n * total * (1 - R.rake) / this.pool[w]) : 0; this.c.pit.settle(p, b.n, back, b.n, { game: 'ring' }); k.tell(p, back ? 'ringwon' : 'ringlost', back || b.n); } this.bets.clear();
    this.side.forEach((p, i) => {
      if (this.gone(p)) return; const s = p.cz; p.hp = Math.max(1, Math.min(p.maxHp, Math.max(s.keepHp || 1, Math.round(p.maxHp * (i === w ? 0.6 : 0.3))))); s.hot = this.now; if (p.zb) return; this.c.law.sheath(p); const K = k.st(p); this.room.releaseAll(p); const q = OUT[i]; this.c.move(p, q.x, q.y, 8, null, 0);
      if (dive && p === L) { k.tell(p, 'dive'); this.c.caught(p, 'cheat'); K.losses = (K.losses || 0) + 1; return; } if (w < 0) { k.tell(p, 'ringdraw'); return; } if (i !== w) { K.losses = (K.losses || 0) + 1; k.log(p, 'lostring'); k.tell(p, 'lostring'); return; }
      K.wins = (K.wins || 0) + 1; k.log(p, 'wonring'); const free = this.kind === 0 || this.now >= (K.cool.purse || 0), n = free ? R.purse[this.kind] + (this.kind === 0 ? Math.round(total * 0.1) : 0) : 0; if (free && this.kind) K.cool.purse = this.now + R.cool; if (n) k.give(p, n); if (this.kind === 2) this.c.mood(p, 1); k.tell(p, n ? 'wonring' : 'practice', n);
    }); this.bump();
  }
  cancel() { for (const [p, b] of this.bets) if (!this.gone(p)) this.c.pit.give(p, b.n); this.bets.clear(); this.clear(); }
  clear() { for (const p of this.side) if (p && p.cf && !this.gone(p)) this.room.removePlayer(p.sid); this.side = [null, null]; this.phase = 'idle'; this.gateOpen = false; this.champId = 0; this.quietAt = this.now + 55; this.win = -1; this.bump(); }
  left(p) { if (this.wait === p) { this.wait = null; this.phase = 'idle'; this.bump(); } this.bets.delete(p); const i = this.side.indexOf(p); if (i < 0) return; if (this.phase === 'open') this.cancel(); else if (this.phase === 'fight') this.finish(1 - i); }

  // ------------------------------------------------------------------ 每個 tick
  tick(now) {
    if (this.phase === 'idle') { if (now >= this.quietAt && this.room.tick % 30 === 0) { this.quietAt = now + 20; let n = 0; for (const p of this.k.people((q) => !q.gst)) if ((C.areaAt(p.x, p.y) || {}).id === 'ring') n++; if (n) { const a = this.hire(), b = a && this.hire(a.chr.id === 'goliath' ? null : null); if (a && b) this.start(a, b, 3); else if (a) this.room.removePlayer(a.sid); } } return; }
    if (this.phase === 'wait') { if (this.gone(this.wait) || !this.wait.alive || now >= this.until || (C.areaAt(this.wait.x, this.wait.y) || {}).id !== 'ring') { if (!this.gone(this.wait)) this.k.tell(this.wait, 'nobody'); this.wait = null; this.phase = 'idle'; this.bump(); } return; }
    if (this.phase === 'open') { for (const p of this.side) if (p && p.cf) this.idle(p); if (this.side.some((p) => this.gone(p))) this.cancel(); else if (now >= this.until) { for (const p of this.side) if (!p.zb && (C.areaAt(p.x, p.y) || {}).id !== 'ring') { this.k.tell(p, 'noshow'); return this.cancel(); } this.begin(); } return; }
    if (this.phase === 'fight') {
      if (!this.rang && now >= this.goAt) { this.rang = true; this.bump(); }      // 倒數完：重新送一次剩下的時間
      for (let i = 0; i < 2; i++) { const p = this.side[i]; if (this.gone(p) || !p.alive || p.gone) return this.finish(1 - i); const A = C.roomAt(Math.floor(p.x / T), Math.floor(p.y / T)); if (!p.air && !p.dash && (!A || A.id !== 'cage')) { const x0 = (F.at[0] + 87.6) * T, y0 = (F.at[1] + 30.6) * T; p.x = Math.max(x0, Math.min(x0 + 12.8 * T, p.x)); p.y = Math.max(y0, Math.min(y0 + 10.8 * T, p.y)); p.kvx = p.kvy = 0; p.hFrom = this.room.tick; } if (p.cf) this.drive(p, this.side[1 - i], now); }
      if (now >= this.until) { const [a, b] = this.side, d = a.hp / a.maxHp - b.hp / b.maxHp; this.finish(Math.abs(d) < 0.03 ? -1 : d > 0 ? 0 : 1); } return;
    }
    for (const p of this.side) if (p && p.cf && !this.gone(p)) this.idle(p); if (now >= this.until) this.clear();
  }
  send(z, bits, aim, d) { this.room.onInput(z, [++z.cf.seq, bits, Math.round(aim * 1000) / 1000, Math.max(0, Math.min(400, Math.round(d || 0)))]); }
  idle(z) { this.send(z, 0, z.aim, 0); }
  // 夢魘怎麼打：近戰的貼上去、遠程的拉開繞圈，隔幾秒放一個技能
  drive(z, foe, now) {
    const c = z.cf, dx = foe.x - z.x, dy = foe.y - z.y, d = Math.hypot(dx, dy), w = WEAPONS[z.w], melee = !w || w.type !== 'gun', want = melee ? Math.max(12, (w && w.range || 30) * 0.7) : 92; if (now >= c.turn) { c.turn = now + 0.5 + this.k.rnd() * 1.1; c.way = this.k.rnd() < 0.5 ? 1 : -1; c.off = (this.k.rnd() - 0.5) * (c.champ ? 0.14 : 0.3); }
    let vx = 0, vy = 0; if (d > want + 8) { vx = dx / d; vy = dy / d; } else if (!melee && d < want - 20) { vx = -dx / d; vy = -dy / d; } vx += -dy / (d || 1) * c.way * 0.7; vy += dx / (d || 1) * c.way * 0.7; let bits = 0; for (const [mx, my, b] of MOVE) if (vx * mx + vy * my > 0.35) bits |= b; const aim = Math.atan2(dy, dx) + c.off, beat = Math.floor(now * 9);
    if (d < (melee ? want + 22 : 220) && beat % (c.champ ? 3 : 4) !== 0) bits |= IN.FIRE; if (now >= c.skill) { c.skill = now + (c.champ ? 2.6 : 4) + this.k.rnd() * 2.5; c.bit = [IN.SKILL, IN.SKILL2, IN.SKILL3][Math.floor(this.k.rnd() * 3)]; c.hold = now + 0.7; } if (now < (c.hold || 0)) bits |= c.bit; this.send(z, bits, aim, d);
  }
  view() { const P = { idle: 0, wait: 1, open: 2, fight: 3, over: 4 }[this.phase]; return P ? [P, P === 1 ? this.wait.id : this.side[0] ? this.side[0].id : 0, P > 1 && this.side[1] ? this.side[1].id : 0, this.kind, Math.round(this.pool[0]), Math.round(this.pool[1]), Math.max(0, Math.round(((P === 3 && this.now < this.goAt ? this.goAt : this.until) - this.now) * 10) / 10), this.win, this.champId] : [0]; }
}

exports.install = function (Nook) {
  const P = Nook.prototype; P.ringSetup = function () { this.ring = new Ring(this); };
  P.pick_ring = function (p, i, a) { this.ring.pick(p, i, a); };
  P.on_fight = function (p) { return this.paper(p, 'poster'); }; P.on_champ = function (p) { return this.tell(p, this.ring.champId ? 'champout' : 'champ', Math.floor(this.rnd() * 3)); };
  P.on_gong = function (p) { if (!this.cooled('gong', 6)) return true; return this.world('gong', p.x, p.y, p, 0); };
};
