'use strict';
/*
 * PIXEL ARENA V0.32 - 最弱的一級電腦「！？蛆蛆？！」
 *
 * 和其他電腦走同一條路：每個 tick 送一筆 [序號, 按鍵, 瞄準角度, 準心距離]，冷卻、傷害、碰撞照一般規則。差別全部在腦袋：
 *   反應    看到人（或被打到）之後 REACT 秒以上才有反應；瞄的是對方 LAG 秒以前站的地方，再加很大的誤差；轉得慢，偶爾轉錯方向
 *   走路    一次只想一段路（walk），走到一半就忘記要去哪；多半直直走、不看牆，撞上了還繼續走一陣子
 *   不防禦  不舉盾、不躲招、不閃投擲物、殘血也照樣往前走
 *   亂放    技能沒有條件，時間到就隨便按一個；衝刺型的先轉去對著最近的牆；手榴彈往旁邊的牆丟，自己再走過去
 *   恍神    停下來原地轉圈，頭上冒出「？」（p.huh = 到什麼時候；快照 sx 的 LURE.HUH，畫面在 public/js/huh.js）
 */
const CFG = require('../shared/config.js');
const { WEAPONS, THROWABLES } = require('../shared/weapons.js');
const { Bot } = require('./bots.js');

const IN = CFG.IN, TAU = Math.PI * 2, D2R = Math.PI / 180;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const ENDED = 2;

const L = {
  id: 'maggot', name: '！？蛆蛆？！', viewPad: -50,
  react: [1.6, 2.9],       // 看到人之後幾秒才有反應（最少、最多）
  lag: 1.5,                // 瞄的是對方幾秒以前的位置
  aimErr: 26,              // 瞄準誤差（度，標準差）
  turn: 0.085,             // 每個 tick 最多轉幾弧度
  wrong: 0.28,             // 要轉過去的時候，轉錯方向的機率
  wrongFor: [0.7, 1.7],    // 轉錯方向幾秒才發現
  fire: [0.25, 0.9],       // 一次按住攻擊幾秒
  rest: [0.5, 1.9],        // 兩次攻擊之間發呆幾秒
  skill: [1.6, 4.5],       // 每隔幾秒亂按一個技能
  thr: [6, 14],            // 每隔幾秒亂丟一次投擲物
  huh: [1.3, 2.3],         // 恍神轉圈幾秒
  huhP: 0.13               // 每想一段新的路，恍神的機率
};

function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

class Maggot extends Bot {
  constructor(room, p, rnd) {
    super(room, p, 'easy', rnd);
    this.L = L;
    this.stats.huh = 0; this.stats.wrong = 0; this.stats.forgot = 0;
  }

  reset() {
    super.reset();
    this.walk = null; this.hist = []; this.reactAt = Infinity; this.seenAt = -1e9;
    this.huhUntil = 0; this.spin = 1; this.p.huh = 0;
    this.wrongUntil = 0; this.wrongAim = 0; this.wrongRoll = 0;
    this.fireUntil = 0; this.fireAt = 0; this.skillAt = 0; this.thrAt = 0; this.combo = null;
    this.hold = null; this.lookAng = 0; this.lookUntil = 0;
  }
  between(r) { return r[0] + this.rnd() * (r[1] - r[0]); }

  // 被打到：過很久才想到要回頭，而且不一定轉對方向
  hurt(aid) {
    const q = aid ? this.room.byId.get(aid) : null;
    if (!q || q === this.p || !q.alive || this.alertUntil > this.room.time) return;
    const at = this.room.time + this.between(L.react);
    this.alertAt = at; this.alertUntil = at + 1.5;
    this.alertX = q.x; this.alertY = q.y;
  }

  // 看得到的人裡面最近的一個（不看血量、不看威脅）
  look(now) {
    const p = this.p;
    let best = null, bd = Infinity;
    for (const q of this.room.players.values()) {
      if (!this.canSee(q, now)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < bd) { bd = d; best = q; }
    }
    if (best !== this.target) { this.target = best; this.hist.length = 0; if (best) this.reactAt = now + this.between(L.react); }
    if (best) this.seenAt = now;
  }

  // 下一段路：目的地或方向，走幾秒就忘記
  plan(now) {
    const p = this.p, room = this.room, t = this.target, r = this.rnd();
    if (this.walk && !this.walk.done) this.stats.forgot++;
    if (r < L.huhP) { this.walk = null; this.huhUntil = now + this.between(L.huh); this.spin = this.rnd() < 0.5 ? 1 : -1; this.stats.huh++; return; }
    if (r < L.huhP + 0.12) { this.walk = { stop: true, until: now + 0.5 + this.rnd() * 0.9 }; return; }      // 站著發呆
    const until = now + 0.8 + this.rnd() * 2.2;
    const hz = room.heist;
    if (hz && this.rnd() < 0.75) {                         // 偷禮物：會想到要撿、要送，但常常走錯家
      if (p.bag.length) {
        const home = hz.map.stacks[p.team], wrong = this.rnd() < 0.3, s = wrong ? hz.map.stacks[1 - p.team] : home;
        if (home && Math.hypot(home.x - p.x, home.y - p.y) < hz.H.zone - 6) { this.walk = { stop: true, until: now + 1 + this.rnd() }; return; }      // 到家了：站著發呆，禮物自己會送進去
        if (s) { this.walk = { x: s.x, y: s.y, path: true, until: until + 2 + this.rnd() * 4 }; return; }
      }
      let g = null, gd = 260;
      for (const o of hz.gifts.values()) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < gd) { gd = d; g = o; } }
      if (g) { this.walk = { x: g.x, y: g.y, path: true, until }; return; }
    }
    const cf = room.ctf;
    if (cf && this.rnd() < 0.7) {                          // 奪旗（V0.69）：會想到要拿旗、要帶回家，但常常走錯邊
      const has = cf.laden(p), b = has ? cf.base(this.rnd() < 0.3 ? 1 - p.team : p.team) : this.rnd() < 0.35 ? cf.flags[p.team] : cf.flags[1 - p.team];
      this.walk = { x: b.x, y: b.y, path: true, until: until + 2 + this.rnd() * 4 }; return;
    }
    if (t && now >= this.reactAt) {
      const old = this.hist[0] || [now, t.x, t.y], a = Math.atan2(old[2] - p.y, old[1] - p.x);
      if (r < 0.62) this.walk = { ang: a + (this.rnd() - 0.5) * 0.9, until };              // 往他（剛才在）的方向直直走
      else if (r < 0.8) { this.walk = { ang: a + Math.PI + (this.rnd() - 0.5), until }; this.stats.wrong++; }      // 走反了
      else this.walk = { ang: this.rnd() * TAU, until };
      return;
    }
    if (r < 0.62) {                                        // 決定去某個地方（會繞路），多半走到一半就忘了
      const s = room.map.spawns[Math.floor(this.rnd() * room.map.spawns.length)];
      this.walk = { x: s.x, y: s.y, path: true, until: now + 1.6 + this.rnd() * 3 };
    } else this.walk = { ang: this.rnd() * TAU, until };   // 隨便一個方向，撞到牆也不管
  }

  // 最近的牆在哪個方向（80 px 內；找不到就隨便一個方向）
  wallDir() {
    const p = this.p, map = this.room.map;
    let best = this.rnd() * TAU, bd = 80;
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, h = map.raycast(p.x, p.y, p.x + Math.cos(a) * 80, p.y + Math.sin(a) * 80);
      if (h && h.t * 80 < bd) { bd = h.t * 80; best = a; }
    }
    return best;
  }

  // 亂按技能：回傳要按的鍵。衝刺、飛行這一類先轉去對著牆（combo），轉好了才按
  randomSkill(now) {
    const p = this.p, room = this.room, c = p.chr, list = [];
    if (room.mode.skills === false) return 0;
    const ks = room.kOf(p), cs = room.cOf(p);
    for (let i = 0; i < 3; i++) if (ks[i] || cs[i]) list.push([SLOT_BITS[i], cs[i] && cs[i].kind === 'dash' ? 1 : 0]);
    if (c.sets || c.mount || c.guise || c.gifts) list.push([IN.SWAP, 0]);
    if (c.aux && c.aux.kind !== 'flue') list.push([IN.CSKILL, 1]);
    if (c.ult || c.gifts) list.push([IN.ULT, 0]);
    if (c.flight || c.slide) list.push([IN.FLY, 1]);       // slide：V0.43
    if (c.covenant) list.push([IN.ALT, 0]);                // V0.33：盟約也亂射，結了盟也不知道要剪
    if (!list.length) return 0;
    const [bit, wall] = list[Math.floor(this.rnd() * list.length)];
    this.stats.skills++;
    if (wall) { this.lookAng = this.wallDir(); this.lookUntil = now + 1.6; this.combo = { bit, at: now + 0.9 }; return 0; }
    this.aimD = 20 + this.rnd() * 260;                     // 準心也是隨便放
    this.hold = { bit, until: now + 0.1 + this.rnd() * 0.8 };      // 有些技能要按住：隨便按多久
    return bit;
  }

  // 瞄準、畫法陣才射得出去的武器（魔彈射手）：亂畫，畫一畫又關掉
  scribble(now) {
    const p = this.p;
    if (!this.pen || now >= this.pen.until) {
      this.pen = { a: this.rnd() * TAU, d: 40 + this.rnd() * 260, down: now + 0.4 + this.rnd() * 1.5, up: 0, until: now + 3 + this.rnd() * 3, quit: this.rnd() < 0.5 };
      this.pen.up = this.pen.down + 0.2 + this.rnd() * 0.7;
      if (this.pen.quit && p.mz.ph === 1) return IN.ALT;   // 忽然不瞄了
    }
    this.aim += clamp(angDiff(this.pen.a, this.aim), -L.turn, L.turn);
    this.aimD += clamp(this.pen.d - this.aimD, -7, 7);
    return now >= this.pen.down && now < this.pen.up ? IN.FIRE : 0;
  }

  tick() {
    const room = this.room, p = this.p, now = room.time;
    if (!p.alive || room.match.state === ENDED) { if (this.wasAlive) this.reset(); this.send(0, this.aim); return; }
    if (!this.wasAlive) { this.reset(); this.wasAlive = true; this.aim = p.aim; this.skillAt = now + this.between(L.skill); this.thrAt = now + this.between(L.thr); }
    if ((room.tick + this.phase) % 5 === 0) this.look(now);
    const t = this.target && this.target.alive ? this.target : null;
    if (t) { this.hist.push([now, t.x, t.y]); while (this.hist.length > 1 && now - this.hist[0][0] > L.lag) this.hist.shift(); }

    // 恍神：停下來原地轉圈（魔彈射手瞄準中不會）
    if (now < this.huhUntil && !p.mz) {
      p.huh = this.huhUntil;
      this.send(0, this.aim + this.spin * 0.34);
      return;
    }
    p.huh = 0;
    if (p.mz) { this.send(this.scribble(now), this.aim); return; }
    if (!this.walk || now >= this.walk.until) { this.plan(now); if (now < this.huhUntil) { this.send(0, this.aim); return; } }

    // ---- 走路：直直走不看牆；有目的地的會繞路
    const k = this.walk;
    let mb = 0;
    if (k && !k.stop) {
      if (k.path) {
        mb = this.follow(k.x, k.y, now);
        if (Math.hypot(k.x - p.x, k.y - p.y) < 14) { k.done = true; k.until = now; }
      } else {
        for (const [a, b] of [[0, IN.RIGHT], [Math.PI / 2, IN.DOWN], [Math.PI, IN.LEFT], [-Math.PI / 2, IN.UP]]) if (Math.cos(k.ang - a) > 0.38) mb |= b;
      }
    }

    // ---- 看哪裡：反應過來之後看對方剛才站的地方；常常先轉錯邊；沒有人就看著走的方向
    let goal = this.aim, eyes = false;
    if (now < this.lookUntil) goal = this.lookAng;
    else if (t && now >= this.reactAt) {
      const old = this.hist[0] || [now, t.x, t.y];
      goal = Math.atan2(old[2] - p.y, old[1] - p.x) + this.err; eyes = true;
      this.aimD = Math.hypot(old[1] - p.x, old[2] - p.y);
      if (now >= this.wrongRoll) {
        this.wrongRoll = now + 1.6 + this.rnd() * 1.6;
        if (this.rnd() < L.wrong) { this.wrongUntil = now + this.between(L.wrongFor); this.wrongAim = goal + Math.PI + (this.rnd() - 0.5) * 1.6; this.stats.wrong++; }
      }
      if (now < this.wrongUntil) goal = this.wrongAim;
    } else if (now >= (this.alertAt || Infinity) && now < this.alertUntil) goal = Math.atan2(this.alertY - p.y, this.alertX - p.x) + this.err * 1.6;
    else if (mb) goal = Math.atan2(((mb & IN.DOWN) ? 1 : 0) - ((mb & IN.UP) ? 1 : 0), ((mb & IN.RIGHT) ? 1 : 0) - ((mb & IN.LEFT) ? 1 : 0));
    if (now >= this.errAt) {
      let u = this.rnd() + this.rnd() + this.rnd() - 1.5;  // 大約是常態分布
      this.errGoal = u * 2 * L.aimErr * D2R; this.errAt = now + 0.4 + this.rnd() * 0.7;
    }
    this.err += (this.errGoal - this.err) * 0.12;
    const aim = this.aim + clamp(angDiff(goal, this.aim), -L.turn, L.turn);

    // ---- 攻擊：反應過來之後一陣一陣亂揮，不管打不打得到；沒有人的時候偶爾也對空氣揮
    let bits = mb;
    if (now >= this.fireAt && now >= this.fireUntil) {
      const go = eyes || this.rnd() < 0.12;
      this.fireUntil = go ? now + this.between(L.fire) : 0;
      this.fireAt = (go ? this.fireUntil : now) + this.between(L.rest);
      if (go) this.stats.shots++;
    }
    const w = WEAPONS[p.w];
    if (now < this.fireUntil && (eyes || !t)) {
      if (!w.circle || !(this.prevBits & IN.FIRE)) bits |= IN.FIRE;
      const am = p.ammo[p.w]; if (w.type === 'gun' && am && am.mag <= 0) room.onReload(p);
    }

    // ---- 技能、投擲物、換武器：時間到就亂來
    if (this.combo && now >= this.combo.at) { bits |= this.combo.bit; if (now > this.combo.at + 0.08) this.combo = null; }
    if (this.hold) { if (now < this.hold.until) bits |= this.hold.bit; else this.hold = null; }
    if (now >= this.skillAt) { this.skillAt = now + this.between(L.skill); bits |= this.randomSkill(now); }
    if (now >= this.thrAt) {
      this.thrAt = now + this.between(L.thr);
      if (room.mode.throwables !== false && p.thr.id && p.thr.n > 0 && THROWABLES[p.thr.id]) {
        // 對著旁邊的牆丟（會彈回來），再自己走過去
        const a = this.wallDir();
        this.lookAng = a; this.lookUntil = now + 0.8; this.combo = { bit: IN.THROW, at: now + 0.6 };
        this.walk = { ang: a, until: now + 0.6 + (THROWABLES[p.thr.id].fuse || 1.5) + 0.3 };
        this.stats.throws++;
      }
      if (p.slots && p.slots.length > 1 && this.rnd() < 0.5) { const s = p.slots[Math.floor(this.rnd() * p.slots.length)]; if (s !== p.w && room.canCarry(p, s)) { room.onSwitch(p, s); this.stats.switches++; } }
    }
    this.send(bits, aim);
  }
}

module.exports = { Maggot, L };
