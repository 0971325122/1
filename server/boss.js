'use strict';
/*
 * PIXEL ARENA V0.10 - Boss 模式：一場打一隻 Boss（伺服器權威，連線版和單機模式都用這一份）
 *
 * Boss 是房間裡的「玩家」（room.addPlayer 加進來的 npc，p.zb = 1，和喪屍同一邊），角色是 shared/characters.js 的 boss_*。
 * 所以普攻、技能、被動、子彈、爆炸、盾全部照一般規則，招式的效果和測試用角色「血宴君王」「品牌經理」是同一份程式；
 * 牠也和真人走同一條路：每個 tick 送一筆 [序號, 按鍵, 瞄準角度, 準心距離] 給 room.onInput()。
 *
 * 這個檔案管四件事：
 *   1. BossFight：一場的流程（倒數 → 降臨 → 戰鬥 → 換階段 → 倒下）、Boss 的生命跟著人數變、全隊共用的復活次數、
 *      救被抓住的隊友、小怪、誰打了多少傷害。規則的數字在 shared/modes.js 的 boss.boss，每一隻 Boss 的數字在牠自己的角色資料。
 *   2. BossBrain：Boss 的操作。繼承電腦對手（bots.js 的 Bot）的走路、瞄準、普攻，自己決定打誰、什麼時候放哪一招。
 *   3. Boss 才有的規則（room.js、monarch.js、brandmgr.js 裡找「V0.10」）：一次最多受到 hitCap 點傷害、處決殺不死、
 *      抓取類的招式打得到牠但控制不住牠、震懾和混亂不會讓牠放不出招、減速有上限。
 *   4. 危險區（warns）：Boss 亮出來的預警記一份，電腦隊友會照自己的難度閃開。
 *
 * 狀態 state：0 還沒開始、1 倒數、2 降臨（無敵、不動）、3 戰鬥、4 換階段（無敵、不動）、5 倒下了（等結算）
 * 事件：['bo', 階段, …]
 *   1 倒數：[…, 1, 角色編號, 幾秒]            2 降臨：[…, 2, 角色編號, x, y, 幾秒]
 *   3 換階段：[…, 3, 角色編號, 第幾階段（0 起算）, x, y, 幾秒, 震波半徑]
 *   4 倒下：[…, 4, 角色編號, x, y, 誰打的最後一下]
 *   5 有人被抓住：[…, 5, 被抓的人, 幾秒, 要打掉多少生命才救得回來]      6 救回來了：[…, 6, 被抓的人, x, y]
 *   7 有人倒下：[…, 7, 倒下的人, 還剩幾次復活, 會不會復活]
 * 快照：msg.bd（一秒一次）= [[編號, 打了 Boss 多少傷害], …]；
 *       msg.bo = [狀態, 倒數還剩幾秒, Boss 的房內編號（0 = 還沒出現）, 角色編號, 生命, 生命上限, 第幾階段, 還剩幾次復活, 被抓的人, 救人進度 %]
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const { WEAPONS } = require('../shared/weapons.js');
const { Bot, Nav, segClear, CELL } = require('./bots.js');
const { fieldOf, pursue, sendInput } = require('./zombies.js');

const IN = CFG.IN, PR = CFG.PLAYER_R, D2R = Math.PI / 180, TAU = Math.PI * 2;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const ST = { IDLE: 0, COUNT: 1, ARRIVE: 2, FIGHT: 3, SHIFT: 4, SLAIN: 5 };
const FIELD_EVERY = 0.25;
const HATE_KEEP = 0.88;          // 每秒剩下多少仇恨（最近打牠最痛的人比較容易被盯上）
// Boss 的操作手感（和 bots.js 的 LEVELS 同一種欄位）
const LEVEL = { id: 'boss', name: 'Boss', react: 0.15, aimErr: 2.5, turn: 0.2, lead: 0.7, viewPad: 0, skillP: 0, throwP: 0, strafe: 0.8, dodge: 0, burst: null, semiGap: 0.12, hunt: 1, cover: 0 };
// 出手前要先亮預警、停一下的招式（其他招式自己就有蓄力或預警）：幾秒
const TELL = { feed: 0.55, cocoon: 0.75, flight: 0.45 };

function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }

// ------------------------------------------------------------------ 一場 Boss 戰
class BossFight {
  /*
   * room：房間；cfg：shared/modes.js 的 boss.boss；pick：指定打哪一隻（角色 id），null = 每一場隨機
   */
  constructor(room, cfg, pick, rnd) {
    this.room = room; this.cfg = cfg; this.rnd = rnd || Math.random;
    this.pick = cfg.list.indexOf(pick) >= 0 ? pick : null;
    this.p = null;                 // Boss 的玩家物件（整個房間只有一個，換 Boss 就換角色）
    this.brain = null;
    this.pool = [];                // 小怪的名額（倒下的留著重複用）
    this.frozen = false;           // 測試指令：Boss 和小怪停住不動
    this.last = null;              // 上一場打的是哪一隻（隨機的時候盡量不重複）
    this.reset();
  }

  static has(id, mode) { return !!(mode && mode.boss && mode.boss.list.indexOf(id) >= 0); }

  reset() {
    if (this.p) this.hide(this.p);
    for (const z of this.pool) this.hide(z);
    this.state = ST.IDLE; this.at = Infinity; this.phase = 0;
    this.revives = 0; this.seen = 0; this.count = 1;
    this.id = null; this.chr = null;
    this.warns = []; this.held = null; this.hate = new Map();
    this.field = null; this.fieldAt = -1; this.nextMinion = 0; this.toSpawn = 0;
    this.chan = null; this.boardAt = 0;
    for (const p of this.room.players.values()) p.bd = 0;
  }

  start(now) {
    this.reset();
    const list = this.cfg.list;
    let id = this.pick;
    if (!id) { const left = list.length > 1 ? list.filter(x => x !== this.last) : list; id = left[Math.floor(this.rnd() * left.length)]; }
    this.id = this.last = id; this.chr = CHARS.get(id);
    this.state = ST.COUNT; this.at = now + this.cfg.first;
    this.crowd();
    this.room.events.push(['bo', 1, this.chr.idx, Math.round(this.cfg.first)]);
  }

  // 結算：Boss 和小怪收掉
  stop() {
    this.state = this.state === ST.SLAIN ? ST.SLAIN : ST.IDLE;
    if (this.p) this.hide(this.p);
    this.clearMinions();
    this.warns.length = 0; this.held = null;
    this.room.rosterDirty = true;
  }

  get ph() { return this.chr.boss.phases[this.phase]; }
  heroes(alive) { const r = []; for (const q of this.room.players.values()) if (!q.zb && !q.gone && (!alive || q.alive)) r.push(q); return r; }

  // ---------------------------------------------------------------- 人數：Boss 的生命、復活次數
  crowd() {
    const n = Math.max(1, this.room.liveCount), C = this.cfg;
    if (n > this.seen) {                                   // 這一場第一次有這麼多人：多給復活次數（離開再回來不會重複給）
      this.revives += (this.seen ? 0 : C.revives) + C.revivesPer * (n - this.seen);
      this.seen = n;
    }
    if (n === this.count) return;
    this.count = n;
    if (this.p && this.p.alive) { this.scale(this.p, true); this.mods(this.p); }
  }
  // Boss 的生命 = 角色資料的生命 ×（1 + perPlayer ×（人數 − 1））。keep：維持現在的比例（中途有人加入、離開）
  scale(p, keep) {
    const k = p.maxHp > 0 ? p.hp / p.maxHp : 1;
    p.bhm = 1 + this.cfg.perPlayer * (this.count - 1);
    p.maxHp = Math.max(1, Math.round(p.eq.maxHp * p.bhm));
    if (keep) p.hp = Math.max(1, Math.round(p.maxHp * k));
  }
  // room.spawn 裡、equip 之後呼叫（Boss 和小怪都會）
  onSpawn(p) {
    p.zas = 1;
    if (!p.chr.boss) { p.zdm = 1; p.zsp = 1; return; }
    this.scale(p, false);
  }

  // ---------------------------------------------------------------- 流程
  // 每個 tick 在房間模擬之前呼叫
  tick(now) {
    const room = this.room, C = this.cfg, b = this.p;
    if (room.match.state !== 1) return;
    this.crowd();
    if (this.state === ST.COUNT && now >= this.at) this.arrive(now);
    else if (this.state === ST.ARRIVE && now >= this.at) { this.state = ST.FIGHT; this.at = Infinity; this.p.invulnUntil = now; this.applyPhase(now); }
    else if (this.state === ST.SHIFT && now >= this.at) { this.state = ST.FIGHT; this.at = Infinity; this.p.invulnUntil = now; if (this.brain) this.brain.rest(now, 0.4); }
    else if (this.state === ST.SLAIN) { if (now >= this.at) { this.at = Infinity; room.endReq = { winner: null, reason: 'slain' }; } return; }
    else if (this.state === ST.FIGHT && b && b.alive) {
      const next = this.chr.boss.phases[this.phase + 1];
      if (next && b.hp <= b.maxHp * next.at && !b.air) this.shift(now);
    }
    if (this.warns.length) this.warns = this.warns.filter(w => now < w.until);
    if (!b || !b.alive) return;
    b.flashUntil = 0;                                      // 閃光彈閃不到牠
    for (const [id, h] of this.hate) { const v = h * Math.pow(HATE_KEEP, CFG.DT); if (v < 1) this.hate.delete(id); else this.hate.set(id, v); }
    this.watchHeld(now);
    this.watchCast(b, now);
    if (this.state === ST.FIGHT) this.minions(now);
    if (this.frozen) { this.brain.send(0, b.aim); for (const z of this.pool) if (z.alive) sendInput(room, z, 0, z.aim); return; }
    this.updateField(now);
    this.brain.tick();
    for (const z of this.pool) if (z.alive) this.think(z, now);
  }

  arrive(now) {
    const room = this.room, C = this.cfg;
    if (!this.p) {
      const zid = room.nextNpcId();
      this.p = room.addPlayer({ id: 'b' + zid, emit() {} }, '', { npc: this.id, zid });
      this.p.bo = true;
    }
    const b = this.p;
    b.lo.c = this.id; b.w = 0; b.gi = 0; b.udAt = 0;
    b.ccd = []; b.fcd = 0;
    const at = this.bossSpot();
    room.spawn(b, at);
    b.ccd = room.zeroCcd(b);
    b.invulnUntil = now + C.arrive + 0.2;
    this.brain = new BossBrain(room, b, this);
    this.state = ST.ARRIVE; this.at = now + C.arrive; this.phase = 0;
    this.mods(b);
    room.rosterDirty = true;
    room.events.push(['bo', 2, this.chr.idx, Math.round(b.x), Math.round(b.y), C.arrive]);
  }
  // 降臨的地方：走得到、離每一名玩家至少 minDist；合格的裡面挑離玩家最近的（不會在地圖另一頭）
  bossSpot() {
    const room = this.room, map = room.map, cols = Nav.of(map).cols, all = fieldOf(map).reachable(map).all, hs = this.heroes(true);
    const cx = (map.tokyo ? map.tokyo.floors[0].w : map.PW) / 2, cy = (map.tokyo ? map.tokyo.floors[0].h : map.PH) / 2;
    let best = null, bs = Infinity;
    for (let i = 0; i < 160; i++) {
      const k = all[Math.floor(this.rnd() * all.length)], x = (k % cols) * CELL, y = Math.floor(k / cols) * CELL;
      let near = Infinity;
      for (const q of hs) near = Math.min(near, Math.hypot(q.x - x, q.y - y));
      if (near === Infinity) near = this.cfg.minDist + Math.hypot(cx - x, cy - y);
      let s = near < this.cfg.minDist ? 2000 + (this.cfg.minDist - near) * 10 : near;
      if (map.circleBlocked(x, y, 16)) s += 400;           // 挑空曠一點的
      if (s < bs) { bs = s; best = { x, y }; }
    }
    return best || map.spawns[0];
  }

  // 這個階段的倍率套到 Boss 身上
  mods(b) { const P = this.ph; b.zdm = P.dealt * (1 + this.cfg.damagePer * (this.count - 1)); b.zsp = P.speed; b.zas = P.attack; }
  applyPhase(now) {
    const b = this.p, P = this.ph, M = P.minions, room = this.room;
    this.mods(b);
    if (P.domain && b.chr.domain) room.brandGain(b, P.domain - (b.gdb || 0), 2);      // V0.10.1：改的是真正有的層數（站在自己的神域裡「視為」的不算）
    if (P.relic && b.chr.relic && b.pv < P.relic) room.relicGain(b, P.relic - b.pv, 2);      // V0.10.1：進入這個階段時「保存」至少有幾層（巨錘升階）
    this.toSpawn = M ? M.first : 0;
    this.nextMinion = now + (M ? M.every : 0);
    if (this.brain) this.brain.rest(now, 0.6);
  }
  shift(now) {
    const room = this.room, C = this.cfg, b = this.p;
    this.phase++;
    this.quiet(b, now);
    this.state = ST.SHIFT; this.at = now + C.shift;
    b.invulnUntil = now + C.shift + 0.2;
    this.applyPhase(now);
    for (const q of this.heroes(true)) {                   // 一圈震波：把貼身的人推開，不造成傷害
      const dx = q.x - b.x, dy = q.y - b.y, d = Math.hypot(dx, dy);
      if (d > C.shiftRadius || q.air || q.grabbedBy || q.pin) continue;
      if (q.fs && q.fs.target === b.id) room.endGrab(q, 2);
      const a = d > 0.5 ? Math.atan2(dy, dx) : this.rnd() * TAU, k = C.shiftPush * (1 - 0.5 * d / C.shiftRadius) * (q.chr.resist ? q.chr.resist.anchor ? 0 : Math.max(0.5, q.chr.resist.knockback) : 1);      // anchor：V0.45，永遠推不動
      q.kvx = Math.cos(a) * k; q.kvy = Math.sin(a) * k;
    }
    room.events.push(['bo', 3, this.chr.idx, this.phase, Math.round(b.x), Math.round(b.y), C.shift, C.shiftRadius]);
  }
  // 牠手上的事全部放下（換階段、倒下）：抓著的人放開、施放中的技能結束
  quiet(b, now) {
    const room = this.room;
    this.free(now, false);
    if (b.fs) room.endGrab(b, 2);
    room.interrupt(b, now);
    if (b.chan) room.endChan(b, now, 2);
    if (b.seq) room.brandEnd(b, 2);
    b.air = null; b.swing = null; b.queue = [];
    room.hails = room.hails.filter(h => h.o !== b.id);
    this.warns.length = 0;
  }

  // ---------------------------------------------------------------- 房間來問的規則
  // damage()：Boss 這一下實際受到多少（階段的倍率、一次的上限）
  capHit(v, dmg) { return Math.min(this.cfg.hitCap, Math.round(dmg * (this.state >= ST.FIGHT ? this.ph.taken : 1))); }
  // damage()：扣完血之後。took = 真的扣掉多少（含護盾）
  onDamage(v, a, took) {
    if (v !== this.p) return;
    if (a && a.zb === 2) { const o = this.room.byId.get(a.mo); a = o && o.sid === a.mos ? o : null; }
    if (!a || a.zb) return;
    a.bd += took;
    this.hate.set(a.id, (this.hate.get(a.id) || 0) + took);
    if (this.held && a.id !== this.held.id) { this.held.got += took; }
  }
  // kill()：玩家倒下。回傳什麼時候復活（Infinity = 沒有復活次數了，看隊友打完）
  onDown(v, now) {
    if (this.state === ST.SLAIN) return now + this.room.respawnTime;
    const up = this.revives > 0;
    if (up) this.revives--;
    this.room.events.push(['bo', 7, v.id, this.revives, up ? 1 : 0]);
    return up ? now + this.room.respawnTime : Infinity;
  }
  // kill()：Boss 倒下
  onSlain(v, a, now) {
    if (this.state === ST.SLAIN) return;
    this.free(now, false);
    this.state = ST.SLAIN; this.at = now + this.cfg.slain;
    this.clearMinions();
    const room = this.room;
    room.hails.length = 0; room.nailQ.length = 0; room.rifts = room.rifts.filter(r => r.o !== v.id);
    room.bullets = room.bullets.filter(s => s.o !== v.id);
    for (const q of this.heroes(true)) { q.nl = null; q.pin = null; q.invulnUntil = Math.max(q.invulnUntil, now + this.cfg.slain + 1); }
    this.warns.length = 0;
    room.events.push(['bo', 4, this.chr.idx, Math.round(v.x), Math.round(v.y), a && !a.zb ? a.id : 0]);
  }
  // 斷線的人回來：倒下的時候斷線的照樣是倒下的（不能靠重新連線多一條命）。回傳 true = 現在不要重生
  onResume(p, now) {
    if (p.downAt === undefined || p.downAt === null) return false;
    const at = p.downAt; p.downAt = null;
    if (this.state < ST.COUNT || now >= at) return false;
    p.respawnAt = at;
    return true;
  }
  // 全隊都倒下、也沒有人在等復活
  get wiped() {
    if (this.state === ST.SLAIN) return false;
    for (const q of this.room.players.values()) if (!q.zb && !q.gone && (q.alive || q.respawnAt < Infinity)) return false;
    return true;
  }

  // ---------------------------------------------------------------- 救被抓住的隊友（血繭、血之冊封的處決）
  watchHeld(now) {
    const b = this.p, room = this.room;
    let q = null, until = 0;
    if (b.fs && b.fs.ck && b.fs.ck.rescue) { q = room.byId.get(b.fs.target); until = b.fs.t0 + b.fs.cfg.duration; }
    else for (const v of room.players.values()) if (v.pin && v.pin.o === b.id && !v.zb) { q = v; until = v.pin.until; break; }
    if (!q) { this.held = null; return; }
    if (!this.held || this.held.id !== q.id || this.held.until !== until) {
      const up = this.heroes(true).length;                 // 站著的人越少，要打的越少（兩個人 = 一半）
      this.held = { id: q.id, until, got: 0, need: Math.max(1, Math.round(b.maxHp * this.cfg.rescue * Math.max(1, up - 1) / Math.max(1, up))) };
      room.events.push(['bo', 5, q.id, Math.round((until - now) * 10) / 10, this.held.need]);
    }
    if (this.held.got >= this.held.need) this.free(now, true);
  }
  free(now, saved) {
    const h = this.held, room = this.room, b = this.p;
    if (!h) return;
    this.held = null;
    const q = room.byId.get(h.id);
    if (!q) return;
    if (b.fs && b.fs.target === q.id) room.endGrab(b, 2);
    if (q.pin && q.pin.o === b.id) { q.pin = null; room.events.push(['iv', b.id, 3, q.id, Math.round(q.x), Math.round(q.y)]); }
    if (!saved) return;
    q.invulnUntil = Math.max(q.invulnUntil, now + 1);       // 剛救下來：給他一秒走開
    if (this.brain) this.brain.rest(now, 1);
    room.events.push(['bo', 6, q.id, Math.round(q.x), Math.round(q.y)]);
  }

  // ---------------------------------------------------------------- 預警
  // room.telegraph() 送出去的時候記一份（只記 Boss 的）
  onWarn(shape, x, y, a, b, ang, dur, follow) { this.warns.push({ shape, x, y, a, b, ang, follow, until: this.room.time + dur + (shape === 1 ? 0.5 : 0.2) }); }
  // 原本的招式沒有的預警（血宴君王）：苛政、環列儀仗、暴政蓄力的時候亮出範圍，飛行亮出落點
  watchCast(b, now) {
    const c = b.hw || b.air || null;
    if (c === this.chan) return;
    this.chan = c;
    if (!c) return;
    if (b.hw) {
      const k = b.hw.k, left = b.hw.t0 + k.charge - now;
      if (k.kind === 'lash') this.room.telegraph(b, 1, b.x, b.y, k.radius, 0, 0, left, b.id);
      else if (k.kind === 'pikes') this.room.telegraph(b, 1, b.x, b.y, 60, 0, 0, left, b.id);
      else if (k.kind === 'torrent') this.onWarn(3, b.x, b.y, k.range, k.width / 2 + 6, b.aim, left + 0.4, 0);      // 瀏覽器本來就會畫血流的路徑：只給電腦隊友看
    } else if (b.air.fly && b.air.fl.burstRadius > 0) this.room.telegraph(b, 1, b.air.x1, b.air.y1, b.air.fl.burstRadius, 0, 0, b.air.dur);
  }
  // 站在 (x, y) 危不危險（電腦隊友用）：回傳要往哪個方向走才出得去，null = 安全
  danger(p) {
    let ang = null, worst = 0;
    for (const w of this.warns) {
      let wx = w.x, wy = w.y;
      if (w.follow) { const f = this.room.byId.get(w.follow); if (f === p) continue; if (f) { wx = f.x; wy = f.y; } }
      const dx = p.x - wx, dy = p.y - wy, d = Math.hypot(dx, dy);
      if (w.shape === 1) {
        const deep = w.a + PR + 5 - d;
        if (deep > worst) { worst = deep; ang = d > 1 ? Math.atan2(dy, dx) : p.id * 2.4; }
      } else {
        const ux = Math.cos(w.ang), uy = Math.sin(w.ang), along = dx * ux + dy * uy, side = dx * -uy + dy * ux;
        if (along < -PR || along > w.a + PR) continue;
        const half = w.shape === 3 ? w.b : Math.min(w.a, Math.tan(Math.min(80, w.b / 2) * D2R) * Math.max(12, along)), deep = half + PR + 5 - Math.abs(side);
        if (deep > worst) { worst = deep; ang = Math.atan2(side >= 0 ? ux : -ux, side >= 0 ? -uy : uy); }
      }
    }
    return ang;
  }
  // 「審判！」多對準幾個人（階段的 volley）：每多一個 = 在另一名玩家腳下也降一場釘雨
  volley(p, k, s, now) {
    if (p !== this.p || !p.alive) return;
    const n = this.ph.volley - 1, main = this.room.hails[this.room.hails.length - 1];
    if (n <= 0 || !main) return;
    const list = this.heroes(true).filter(q => !q.air && Math.hypot(q.x - main.x, q.y - main.y) > k.radius && Math.hypot(q.x - p.x, q.y - p.y) <= k.range * 1.3);
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)), t = list[i]; list[i] = list[j]; list[j] = t; }
    const spots = list.slice(0, n).map(q => ({ x: q.x, y: q.y }));
    while (spots.length < n) {                             // 人不夠：落在目標旁邊，逼人往外多走幾步
      const a = this.rnd() * TAU, d = k.radius * (1.5 + this.rnd());
      spots.push({ x: main.x + Math.cos(a) * d, y: main.y + Math.sin(a) * d });
    }
    for (const at of spots) {
      this.room.hails.push(Object.assign({}, main, { x: at.x, y: at.y, next: main.next }));
      this.room.telegraph(p, 1, at.x, at.y, k.radius, 0, 0, k.warn);
      this.room.events.push(['cs', p.id, 17, 0, s.slot, s.uid, Math.round(at.x), Math.round(at.y), Math.round(k.radius), k.warn, k.nails, k.interval]);
    }
  }

  // ---------------------------------------------------------------- 小怪
  get minionCount() { let n = 0; for (const z of this.pool) if (z.alive) n++; return n; }
  minions(now) {
    const M = this.ph.minions;
    if (!M) return;
    if (now >= this.nextMinion) { this.nextMinion = now + M.every; this.toSpawn = Math.max(1, Math.round(M.n * (1 + 0.34 * (this.count - 1)))); }
    if (this.toSpawn <= 0) return;
    if (this.minionCount >= Math.min(M.max, this.cfg.minionMax)) { this.toSpawn = 0; return; }
    this.toSpawn--;
    this.spawnMinion(M.char);
  }
  spawnMinion(id, at) {
    const room = this.room;
    at = at || this.minionSpot();
    if (!at) return null;
    let z = this.pool.find(q => !q.alive);
    if (z) { if (z.lo.c !== id) { z.lo.c = id; room.rosterDirty = true; } }
    else {
      const zid = room.nextNpcId();
      z = room.addPlayer({ id: 'm' + zid, emit() {} }, '', { npc: id, zid });
      if (!z) return null;
      this.pool.push(z);
    }
    z.zai = { seq: z.zai ? z.zai.seq : 0, sx: at.x, sy: at.y, st: room.time, unstick: 0, ud: 0, prev: 0 };
    room.spawn(z, at);
    return z;
  }
  minionSpot() {
    const room = this.room, map = room.map, b = this.p, hs = this.heroes(true), R = this.cfg.minionDist;
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * TAU, d = 24 + this.rnd() * (R - 24), x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d;
      if (x < 8 || y < 8 || x > map.PW - 8 || y > map.PH - 8 || map.circleBlocked(x, y, PR + 1) || !segClear(map, b.x, b.y, x, y, 3)) continue;
      if (hs.some(q => Math.hypot(q.x - x, q.y - y) < 26)) continue;
      return { x, y };
    }
    return null;
  }
  hide(z) {
    if (z.alive) this.room.releaseAll(z);
    z.alive = false; z.hp = 0; z.respawnAt = Infinity;
    z.swing = null; z.dash = null; z.hw = null; z.pn = null; z.chan = null; z.seq = null; z.queue = []; z.bits = 0; z.moving = false;
  }
  clearMinions() { for (const z of this.pool) if (z.alive) this.hide(z); this.toSpawn = 0; this.room.rosterDirty = true; }

  updateField(now) {
    if (this.field && now - this.fieldAt < FIELD_EVERY) return;
    let src = this.heroes(true).filter(q => !q.wr);        // V0.17：小怪認不出披著皮的人（Boss 本人認得出來）
    const free = src.filter(q => !q.grabbedBy && !q.pin);  // 被 Boss 抓住的人留給 Boss（還有別人的話）
    if (free.length) src = free;
    this.field = fieldOf(this.room.map); this.field.build(src); this.fieldAt = now;
  }
  think(z, now) {
    const f = this.field, node = f.nav.nearest(z.x, z.y);
    let t = node >= 0 && f.dist[node] < Infinity ? this.room.byId.get(f.src[node]) : null;
    if (!t || !t.alive || t.zb || t.wr) {
      let bd = Infinity; t = null;
      for (const q of this.heroes(true)) { if (q.wr) continue; const d = Math.hypot(q.x - z.x, q.y - z.y); if (d < bd) { bd = d; t = q; } }
    }
    if (!t) { sendInput(this.room, z, 0, z.aim); return; }
    const r = pursue(this, z, t, node, now, null);
    sendInput(this.room, z, r.bits, r.aim);
  }

  // ---------------------------------------------------------------- 送給客戶端的
  snap(now) {
    const b = this.p, on = b && b.alive && this.state >= ST.ARRIVE, h = this.held;
    return [this.state, this.at < Infinity ? Math.max(0, Math.ceil((this.at - now) * 10) / 10) : 0, on ? b.id : 0, this.chr ? this.chr.idx : 0,
      on ? Math.max(0, Math.round(b.hp)) : 0, on ? b.maxHp : 0, this.phase, this.revives, h ? h.id : 0, h ? Math.min(100, Math.floor(h.got / h.need * 100)) : 0];
  }
  // 每個人打了 Boss 多少傷害：一秒送一次（快照 bd = [[編號, 傷害], …]），排行榜用
  board(now) {
    if (this.state === ST.IDLE || now < (this.boardAt || 0)) return undefined;
    this.boardAt = now + 1;
    return this.heroes(false).map(q => [q.id, Math.round(q.bd)]);
  }
  summary() { return { id: this.id, phase: this.phase + 1, left: this.p && this.p.alive ? this.p.hp / this.p.maxHp : (this.state === ST.SLAIN ? 0 : 1) }; }

  /*
   * 測試指令 boss：{ now: true 立刻降臨並開打, hp / frac 設定 Boss 的生命（點數／比例）, phase 直接進第幾階段, freeze 停住,
   *   revives 剩幾次復活, minion 放一隻小怪 { c, x, y }, use 立刻用哪一招（kind）, on 對誰, tp { x, y }, rest 幾秒不放招 }。回傳狀態
   */
  debug(d) {
    const now = this.room.time;
    if (d.now && this.state === ST.COUNT) { this.arrive(now); }
    if (d.now && this.state === ST.ARRIVE) this.at = now;
    const b = this.p;
    if (d.freeze !== undefined) this.frozen = !!d.freeze;
    if (Number.isInteger(d.revives)) this.revives = d.revives;
    if (b && b.alive) {
      if (d.tp) { b.x = d.tp.x; b.y = d.tp.y; b.hFrom = this.room.tick; }
      if (Number.isInteger(d.phase)) { this.phase = Math.max(0, Math.min(this.chr.boss.phases.length - 1, d.phase)); this.applyPhase(now); b.hp = Math.round(b.maxHp * this.ph.at); }
      if (Number.isFinite(d.frac)) b.hp = Math.max(1, Math.round(b.maxHp * d.frac));
      if (Number.isFinite(d.hp)) b.hp = d.hp;
      if (d.minion) { const z = this.spawnMinion(d.minion.c, Number.isFinite(d.minion.x) ? d.minion : null); return { id: z ? z.id : 0 }; }
      if (d.use) this.brain.force(d.use, this.room.byId.get(d.on) || null);
      if (Number.isFinite(d.rest)) this.brain.rest(now, d.rest);
    }
    return { state: this.state, id: this.id, pid: b ? b.id : 0, hp: b ? b.hp : 0, maxHp: b ? b.maxHp : 0, phase: this.phase, revives: this.revives, x: b ? b.x : 0, y: b ? b.y : 0,
      minions: this.pool.filter(z => z.alive).map(z => z.id), held: this.held, warns: this.warns.length, plan: this.brain && this.brain.plan ? this.brain.plan.key : null };
  }
}

// ------------------------------------------------------------------ Boss 的操作
class BossBrain extends Bot {
  constructor(room, p, fight) {
    super(room, p, 'hard', fight.rnd);
    this.L = LEVEL;
    this.F = fight;
    this.plan = null;              // 正要放的招式 { key, k, slot, set, until, tell 預警亮到什麼時候 }
    this.nextSkill = 0;
    this.busy = false;
    this.used = {};                // 每一招上一次是什麼時候放的（久沒放的優先）
    this.moodAt = 0;
    this.targetAt = 0;
    this.stand = null;
  }
  rest(now, t) { this.nextSkill = Math.max(this.nextSkill, now + t); this.plan = null; }
  force(key, q) { this.nextSkill = 0; this.forced = key; if (q) { this.target = q; this.targetAt = this.room.time + 3; } }

  // 牠一直知道每個人在哪（不看視野、煙霧、變暗），但要看得到（中間沒牆）才會出手
  canSee(q) {                                            // V0.17：偽裝騙不過 Boss
    const p = this.p;
    return q !== p && q.alive && !q.gone && !this.room.ally(p, q) && Math.hypot(q.x - p.x, q.y - p.y) < 460 && this.room.map.lineOfSight(p.x, p.y, q.x, q.y);
  }
  // 打誰：近的優先，最近打牠最痛的人加分；盯上之後至少 3 秒不換
  perceive(now) {
    const p = this.p, hate = this.F.hate;
    let sum = 0;
    for (const h of hate.values()) sum += h;
    const vis = [];
    for (const q of this.room.players.values()) if (this.canSee(q)) vis.push(q);
    this.visible = vis;
    let best = null, bs = Infinity;
    for (const q of vis) {
      let s = Math.hypot(q.x - p.x, q.y - p.y) - (sum > 0 ? 130 * (hate.get(q.id) || 0) / sum : 0);
      if (q === this.target) s -= now < this.targetAt ? 1000 : 40;
      if (now < q.invulnUntil || (q.rt && now < q.wuUntil) || q.grabbedBy || q.pin) s += 400;
      if (s < bs) { bs = s; best = q; }
    }
    if (best && best !== this.target) { this.target = best; this.targetAt = now + 3; this.tpx = null; if (now - this.lastSeenAt > 1.2) this.firstSeen = now + this.L.react; }
    if (best) { this.lastSeenAt = now; this.lastX = best.x; this.lastY = best.y; }
  }
  // 看不到人：往最近的那一個走過去（不撿補給、不亂晃）
  pickGoal() {
    const p = this.p;
    let best = null, bd = Infinity;
    for (const q of this.F.heroes(true)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    return best ? { x: best.x, y: best.y } : null;
  }
  tryUse() {}
  hurt() {}

  // 遠近兩把武器的 Boss：每隔幾秒決定這一段要貼身還是拉開打
  chooseWeapon(q, now) {
    const p = this.p, room = this.room;
    if (!p.slots || p.slots.length < 2 || p.swing || room.busy(p)) return;
    const gun = p.slots.find(i => WEAPONS[i].type === 'gun'), mel = p.slots.find(i => WEAPONS[i].type === 'melee');
    if (gun === undefined || mel === undefined) return;
    if (now >= this.moodAt) { this.moodAt = now + 5 + this.rnd() * 4; this.ranged = this.rnd() < 0.4; }
    const d = q ? Math.hypot(q.x - p.x, q.y - p.y) : 0;
    const want = this.ranged ? (d < 46 ? mel : gun) : (d > 150 ? gun : mel);
    if (want !== p.w && now >= this.nextSwitch) { room.onSwitch(p, want); this.nextSwitch = now + 0.9; }
  }

  tick() {
    const F = this.F, now = this.room.time;
    if (F.state !== ST.FIGHT) {                             // 降臨、換階段：站著，面向最近的人
      const g = this.pickGoal();
      this.wasAlive = true; this.plan = null;
      this.aimD = 0;
      this.send(0, g ? Math.atan2(g.y - this.p.y, g.x - this.p.x) : this.p.aim);
      return;
    }
    super.tick();
  }

  // 這一招這個階段能不能用、冷卻好了沒
  allowed(k, key, now) {
    const p = this.p;
    if (!this.F.ph.skills[key] && this.forced !== key) return false;
    if (this.forced && this.forced !== key) return false;
    if (key === 'flight') return !!p.chr.flight && (now >= p.fcd || this.forced === key);
    if (k.kind === 'cocoon' && this.F.heroes(true).length < 2) return false;      // 只剩一個人站著：沒有人能救，不用這一招
    return now >= p.ccd[k.cdUid !== undefined ? k.cdUid : k.uid] || this.forced === key;
  }
  // 現在能放的招式裡挑一招：在搆得到的距離、最久沒放的優先
  choose(q, dist, now) {
    const p = this.p, room = this.room, list = [];
    const clear = () => segClear(room.map, p.x, p.y, q.x, q.y, PR - 1);
    const add = (k, slot, set) => {
      if (!k) return;
      const key = k.kind + (k.grand ? '+' : '');
      if (this.allowed(k, key, now) && this.charSkillMove(k, q, dist, 0, clear, now)) list.push({ key, k, slot, set });
    };
    // V0.10.1：技能組裡的技能也可能有強化版（品牌經理的 C）——照現在的層數換
    if (p.chr.sets) for (let g = 0; g < 2; g++) { const s = CHARS.skillsFor(p.chr, null, g); for (let i = 0; i < 3; i++) add(s[i] && s[i].evolve ? CHARS.evolveOf(p.chr, s[i], p.gd) : s[i], i, g); }
    else { const s = room.cOf(p); for (let i = 0; i < 3; i++) add(s[i], i, -1); }
    if (this.allowed(null, 'flight', now) && dist >= 34 && dist <= p.chr.flight.range + 20 && !q.air) list.push({ key: 'flight', k: null, slot: -1, set: -1 });
    let best = null, bs = Infinity;
    for (const c of list) { const s = (this.used[c.key] || 0) + this.rnd() * 9; if (s < bs) { bs = s; best = c; } }
    return best;
  }

  fight(q, dist, aimGoal, now) {
    const p = this.p, room = this.room;
    this.skillOk = false; this.swapAt = Infinity;           // 招式由這裡決定，不用一般電腦的那一套
    const act = !!(p.hw || p.chan || p.seq || p.fs || p.pn || p.air);
    if (act) { this.busy = true; this.plan = null; this.forced = null; return super.fight(q, dist, aimGoal, now); }
    if (this.busy) {                                        // 剛放完一招：喘口氣（這就是反擊的空檔）
      this.busy = false;
      const g = this.F.ph.gap;
      this.nextSkill = Math.max(this.nextSkill, now + g[0] + this.rnd() * (g[1] - g[0]));
    }
    if (!this.plan && now >= this.nextSkill && now >= p.lockUntil && now >= this.firstSeen && now >= q.invulnUntil && !p.swing) {
      const c = this.choose(q, dist, now);
      if (c) this.plan = Object.assign(c, { until: now + 2.2, tell: 0 });
      else if (!this.forced) this.nextSkill = now + 0.25;
    }
    const P = this.plan;
    if (!P) return super.fight(q, dist, aimGoal, now);
    if (now > P.until) { this.plan = null; this.nextSkill = now + 0.4; return super.fight(q, dist, aimGoal, now); }
    // 準備放：停下普攻，站著對準目標
    const out = { bits: 0, move: null, sprint: false };
    if (P.set >= 0 && p.gi !== P.set) { if (!(this.prevBits & IN.SWAP)) out.bits |= IN.SWAP; return out; }
    const err = Math.abs(angDiff(aimGoal, this.aim)), T = TELL[P.key] || 0;
    if (T && !P.tell) {
      if (err > 0.15) return out;
      P.tell = now + T; P.ang = this.aim; P.until = now + T + 0.8;
      if (P.key === 'feed') room.telegraph(p, 1, q.x, q.y, 16, 0, 0, T, q.id);                           // 被盯上了：圈跟著你，躲到牆後面就撲不到
      else if (P.key === 'cocoon') room.telegraph(p, 3, p.x, p.y, P.k.range, P.k.width + PR, P.ang, T);   // 血絲的路徑：方向在這一刻就定了，往旁邊走開
      else if (P.key === 'flight') { P.at = { x: q.x, y: q.y }; room.telegraph(p, 1, q.x, q.y, p.chr.flight.burstRadius, 0, 0, T); }
    }
    if (T) {
      if (P.key === 'cocoon') this.lookAwayAng = P.ang; else if (P.key === 'flight') { this.lookAwayAng = Math.atan2(P.at.y - p.y, P.at.x - p.x); this.aimD = Math.hypot(P.at.x - p.x, P.at.y - p.y); }
      if (P.key !== 'feed') this.lookAwayUntil = now + 0.1;     // 預警亮著的時候方向鎖住
      if (now < P.tell) return out;
    }
    if (!T && !this.charSkillMove(P.k, q, dist, err, () => segClear(room.map, p.x, p.y, q.x, q.y, PR - 1), now)) {
      if (dist > 60) out.move = { x: q.x, y: q.y };
      return out;
    }
    const bit = P.slot < 0 ? IN.FLY : SLOT_BITS[P.slot];
    if (this.prevBits & bit) return out;                    // 要重新按一次
    out.bits |= bit; this.used[P.key] = now; this.stats.skills++;
    if (T || now > P.until - 0.5) { this.plan = null; this.nextSkill = now + 0.6; }
    else P.until = Math.min(P.until, now + 0.3);
    return out;
  }
}

module.exports = { BossFight, BossBrain, ST };
