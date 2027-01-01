'use strict';
/*
 * PIXEL ARENA V0.69 - 奪旗（伺服器權威，連線版和單機模式都用這一份）
 *
 * 紅隊對冰藍隊，兩邊各有一座旗台：走到對方的旗台拿旗，帶回自己的旗台得 1 分；自己的旗不在旗台上就不能得分。
 * 先拿到 goal 分、或時間到分數高的隊伍贏，平手延長到下一次得分。數字、每張地圖的旗台位置在 shared/modes.js 的 ctf；
 * 分隊和補位的電腦在 server/teams.js（和團隊擊倒賽、偷禮物共用）；room.js 只有接點（找「V0.69」，以及 this.sides）。
 *
 * ── 旗子 ────────────────────────────────────────────────────
 *   this.flags[隊伍] = { t 哪一隊的, st: 0 在旗台／1 有人扛著／2 掉在地上, x, y, by: 誰扛著（玩家物件）, sx, sy: 扛的人最後站得住的地方,
 *                       at: 掉在地上的到什麼時候自動回去, no, lock: 剛放下的人這段時間不能自己撿 }
 *   碰到（reach）就算，兩隊同一刻都碰到的話近的算。倒地、被抓住、在空中、召喚物不算；坐在獵犬車上的人可以帶著旗、可以得分，但不能撿。
 *   spill(p)  旗子掉在原地：倒下（0）、飛起來／瞬移／穿牆的招式（1；各招式自己呼叫，和偷禮物同一批）、離開（2）、車被打爆（3）。
 *             站的地方站不住人（塔外、牆裡）就掉在他最後站得住的地方。衝刺、衝撞、騎乘、撲擊不算；被抓、被吞、被車載走、搭電車也不算。
 * ── 自家區 ─────────────────────────────────────────────────
 *   離自己的旗台 zone 以內，活著的自己人每秒回 regen 點生命（打架的時候也算）。
 *
 * ── 事件（都送給全部的人，cfn 只給自己）────────────────────────
 *   ['cfp', 玩家, 哪一隊的旗, x, y]            拿起來
 *   ['cfd', 玩家, 哪一隊的旗, 原因, x, y]      掉在地上
 *   ['cfr', 玩家（0 = 時間到自己回去）, 哪一隊的旗, x, y]      回到旗台
 *   ['cfc', 玩家, 隊伍, 那一隊現在幾分, x, y]  得分
 *   ['cfo']                                  時間到、平手，延長開始
 *   ['cfn', 玩家]                             帶著旗回到自己的旗台，可是自己的旗不在
 * 快照：hs  [紅, 冰藍, 延長中, 目標分數]
 *       flg [[狀態, x, y, 誰扛著, 還有幾秒自動回去, 旗台 x, 旗台 y], …]     紅隊的旗、冰藍隊的旗；每個人都收得到（扛旗的人全場看得到）
 *   名單第 12、13 欄：隊伍、這一局得幾分
 *   'end' 的第 6 欄：[獲勝的隊伍, 紅, 冰藍, 得分最多的人（0 = 沒有）, 幾分, 送回幾次旗, 有沒有延長]
 *
 * 測試指令（PA_TEST_HOOKS）：ctf { team, score, left, give: 1 拿著對方的旗, drop: { t, x, y }, home: 1 兩面都回去, flip, freeze, bots: 0 }
 */
const CFG = require('../shared/config.js');
const { Teams } = require('./teams.js');

const PR = CFG.PLAYER_R, TAU = Math.PI * 2;
const AIR_KINDS = Object.assign({ orbit: 1, escalate: 1 }, require('./heist.js').AIR_KINDS);      // 會飛起來或瞬間移動的技能：偷禮物那一份，加上魅影的環繞、月面騎士的躍進（偷禮物的清單沒列，電腦才會誤用）

class Ctf extends Teams {
  constructor(room, C, opts) {
    super(room, C, opts);
    this.C = C; this.flip = this.rnd() < 0.5 ? 1 : 0;
    const at = Ctf.standsOf(C, room.map); this.stands = at; this.round = at.map((s) => this.ringOf(s)); this.flags = [this.fresh(0), this.fresh(1)];
  }
  // 兩座旗台（[左, 右]）。沒有寫在資料裡的地圖：用最左、最右的出生點
  static standsOf(C, map) {
    const q = C.stands[map.id]; if (q) return q.map(([x, y]) => ({ x, y }));
    const s = map.spawns.slice().sort((a, b) => a.x - b.x || a.y - b.y); return [s[0], s[s.length - 1]].map((o) => ({ x: o.x, y: o.y }));
  }
  // 旗台旁邊站得住、看得到旗台的位置：復活用
  ringOf(s) {
    const map = this.room.map, o = []; for (const r of [34, 52, 70, 88]) for (let i = 0; i < 12; i++) { const a = (i + (r & 4 ? 0.5 : 0)) / 12 * TAU, x = Math.round(s.x + Math.cos(a) * r), y = Math.round(s.y + Math.sin(a) * r); if (!map.circleBlocked(x, y, PR + 3) && map.lineOfSight(s.x, s.y, x, y)) o.push({ x, y }); }
    return o.length ? o : [s];
  }
  base(t) { return this.stands[t ^ this.flip]; }
  fresh(t) { const b = this.base(t); return { t, st: 0, x: b.x, y: b.y, by: null, sx: b.x, sy: b.y, at: 0, no: 0, lock: 0 }; }
  humans(t) { let n = 0; for (const p of this.room.players.values()) if (!p.zb && !p.fill && !p.gone && (t === undefined || p.team === t)) n++; return n; }      // 斷線保留中的人不算在場
  holds(p) { for (const f of this.flags) if (f.by === p) return f; return null; }
  laden(p) { return !!this.holds(p); }
  spills(k) { return !!k && !!AIR_KINDS[k.kind]; }
  slow(p) { return this.holds(p) ? 1 - this.C.slow : 1; }

  // 在自己的旗台附近（復活、開場都是）：離敵人遠、不和隊友疊在一起
  spot(p) {
    let best = null, bs = -Infinity;
    for (const s of this.round[p.team ^ this.flip]) {
      let foe = 260, pal = 60; for (const q of this.room.players.values()) { if (q === p || !q.alive) continue; const d = Math.hypot(q.x - s.x, q.y - s.y); if (q.team === p.team) pal = Math.min(pal, d); else foe = Math.min(foe, d); }
      const v = foe + pal * 2 + this.rnd() * 30; if (v > bs) { bs = v; best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------------ 一局
  wipe() { this.score = [0, 0]; this.ot = false; this.flags = [this.fresh(0), this.fresh(1)]; for (const p of this.room.players.values()) { p.ht = 0; p.hn = 0; p.cfHeal = 0; } this.room.rosterDirty = true; }
  newRound() {                                           // 換地圖：旗台跟著換，哪一隊在哪一邊重新抽
    this.stands = Ctf.standsOf(this.C, this.room.map); this.round = this.stands.map((s) => this.ringOf(s)); this.flip = this.rnd() < 0.5 ? 1 : 0; this.wipe(); this.reshuffle();
  }
  start() { this.wipe(); this.sync(); }
  over(now) {
    const s = this.score; if (Math.max(s[0], s[1]) >= this.C.goal) return true;
    if (now < this.room.match.endsAt) return false; if (s[0] !== s[1]) return true;
    if (!this.ot) { this.ot = true; this.room.events.push(['cfo']); } return false;
  }
  get reason() { return Math.max(this.score[0], this.score[1]) >= this.C.goal ? 'score' : this.ot ? 'overtime' : 'time'; }
  summary() {
    const s = this.score; let top = null; for (const p of this.room.players.values()) if (!p.zb && p.ht > 0 && (!top || p.ht > top.ht || (p.ht === top.ht && p.hn > top.hn))) top = p;
    return [s[0] === s[1] ? -1 : s[0] > s[1] ? 0 : 1, s[0], s[1], top ? top.id : 0, top ? top.ht : 0, top ? top.hn : 0, this.ot ? 1 : 0];
  }
  left(p) { this.spill(p, 2); super.left(p); }

  // ------------------------------------------------------------------ 每個 tick（模擬之後）
  after(now) {
    super.after(now); const room = this.room; if (room.match.state !== 1) return;
    for (const f of this.flags) {
      const p = f.by;
      if (p) {
        if (!p.alive || p.gone || room.players.get(p.sid) !== p) { this.spill(p, 2); continue; }
        if (p.wr || p.don) room.exposeSkin(p, 1);      // 皮行者：扛著旗就裝不下去
        const ok = !room.map.circleBlocked(p.x, p.y, PR);
        if (p.eq.phase && !ok) { this.spill(p, 1); continue; }      // 穿牆的角色：旗子穿不過去
        if (ok && !(p.air && !p.air.cab)) { f.sx = p.x; f.sy = p.y; } f.x = p.x; f.y = p.y;
      } else if (f.st === 2 && now >= f.at) { this.toHome(f); room.events.push(['cfr', 0, f.t, f.x, f.y]); }
    }
    this.touch(now); this.capture(now); this.mend();
  }
  // 誰碰到了哪一面旗：同一面旗只看最近的那個人
  touch(now) {
    const room = this.room, R = this.C.reach;
    for (const f of this.flags) {
      if (f.st === 1) continue; let b = null, bd = R + 1e-6;
      for (const p of room.players.values()) {
        if (!p.alive || p.zb || p.gone || p.air || p.grabbedBy || p.pin || (p.team === f.t && f.st === 0) || (p.team !== f.t && p.id === f.no && now < f.lock)) continue;
        const d = Math.hypot(p.x - f.x, p.y - f.y); if (d < bd) { bd = d; b = p; }
      }
      if (!b) continue;
      if (b.team === f.t) { const x = f.x, y = f.y; this.toHome(f); b.hn++; room.events.push(['cfr', b.id, f.t, x, y]); } else this.take(b, f);
    }
  }
  take(p, f) { this.room.exposeSkin(p, 1); f.st = 1; f.by = p; f.sx = f.x; f.sy = f.y; f.at = 0; f.no = 0; this.room.events.push(['cfp', p.id, f.t, Math.round(f.x), Math.round(f.y)]); }
  toHome(f) { const b = this.base(f.t); f.st = 0; f.by = null; f.x = b.x; f.y = b.y; f.at = 0; f.no = 0; }
  capture(now) {
    for (const f of this.flags) {
      const p = f.by; if (!p || p.grabbedBy || p.pin || (p.air && !p.air.cab)) continue; const b = this.base(p.team); if (Math.hypot(p.x - b.x, p.y - b.y) > this.C.score) continue;
      if (this.flags[p.team].st !== 0) { if (now >= (p.cfHint || 0)) { p.cfHint = now + 3; this.room.events.push(['cfn', p.id]); } continue; }
      this.toHome(f); this.score[p.team]++; p.ht++; this.room.rosterDirty = true; this.room.events.push(['cfc', p.id, p.team, this.score[p.team], Math.round(p.x), Math.round(p.y)]);
    }
  }
  // 自家區：每秒回 regen
  mend() {
    const room = this.room, C = this.C;
    for (const p of room.players.values()) {
      if (!p.alive || p.zb || p.gone || p.air) continue; const b = this.base(p.team); if (Math.hypot(p.x - b.x, p.y - b.y) > C.zone || p.hp >= p.maxHp) { p.cfHeal = 0; continue; }
      p.cfHeal = (p.cfHeal || 0) + C.regen * CFG.DT; if (p.cfHeal >= 1 - 1e-6) { p.cfHeal -= 1; if (room.canHeal(p)) room.heal(p, 1); }
    }
  }
  spill(p, why) {
    const f = this.holds(p); if (!f) return; const room = this.room, map = room.map, ok = !map.circleBlocked(p.x, p.y, PR), o = ok ? p : { x: f.sx, y: f.sy }, c = map.circleBlocked(o.x, o.y, PR) ? room.freeSpot(o.x, o.y, PR) : o;
    f.st = 2; f.by = null; f.x = Math.round(c.x); f.y = Math.round(c.y); f.at = room.time + this.C.back; f.no = why === 1 ? p.id : 0; f.lock = room.time + this.C.dropLock;
    room.events.push(['cfd', p.id, f.t, why, f.x, f.y]);
  }

  // ------------------------------------------------------------------ 送給畫面的
  snap(p, msg) {
    const now = this.room.time; msg.hs = [this.score[0], this.score[1], this.ot ? 1 : 0, this.C.goal];
    msg.flg = this.flags.map((f) => { const b = this.base(f.t); return [f.st, Math.round(f.x), Math.round(f.y), f.by ? f.by.id : 0, f.st === 2 ? Math.max(0, Math.round((f.at - now) * 10) / 10) : 0, b.x, b.y]; });
  }
  sees(p, e) { return e[0] === 'cfn' ? e[1] === p.id : e[0] === 'cfp' || e[0] === 'cfd' || e[0] === 'cfr' || e[0] === 'cfc' || e[0] === 'cfo' ? true : undefined; }

  debug(p, d) {
    const now = this.room.time; if (d.team === 0 || d.team === 1) { p.team = d.team; this.room.rosterDirty = true; }
    if (Array.isArray(d.score)) this.score = [d.score[0] | 0, d.score[1] | 0]; if (Number.isFinite(d.left)) this.room.match.endsAt = now + d.left;
    if (d.flip === 0 || d.flip === 1) { this.flip = d.flip; d.home = 1; } if (d.home) for (const f of this.flags) this.toHome(f);
    if (d.give) { const f = this.flags[1 - p.team]; if (f.by) this.toHome(f); this.take(p, f); }
    if (d.drop) { const f = this.flags[d.drop.t ? 1 : 0]; f.st = 2; f.by = null; f.x = d.drop.x; f.y = d.drop.y; f.at = now + this.C.back; }
    if (d.freeze !== undefined) this.frozen = !!d.freeze; if (d.bots === 0) { this.min = 0; for (const b of this.bots.slice()) this.room.removePlayer(b.p.sid); this.syncAt = Infinity; }
    return { team: p.team, score: this.score.slice(), flip: this.flip, stands: [this.base(0), this.base(1)], flags: this.flags.map((f) => [f.st, Math.round(f.x), Math.round(f.y), f.by ? f.by.id : 0]), holds: !!this.holds(p), bots: this.bots.map((b) => [b.p.id, b.p.team]) };
  }
}

module.exports = { Ctf };
