'use strict';
/*
 * PIXEL ARENA V0.41 - 團隊擊倒賽（伺服器權威，連線版和單機模式都用這一份）
 *
 * 紅隊對冰藍隊：打倒對方一個人得 1 分，先拿到目標分數、或時間到分數高的隊伍贏；平手就延長到下一次擊倒。
 * 目標分數 this.goal = 開打時每隊幾個人 × each，那一場從頭到尾不變。
 * 數字在 shared/modes.js 的 clash；分隊和補位的電腦在 server/teams.js（和偷禮物共用）；room.js 只有接點（找「V0.41」）。
 *
 * ── 出生與復活 ───────────────────────────────────────────────
 *   一般的地圖沒有分兩邊，所以開場時把出生點照左右分成兩半，哪一隊在哪一邊每一局隨機（this.flip）。
 *   開打之後復活不固定在自己那一邊：挑離敵人遠、敵人看不到、離隊友近的點——不會在敵人臉上復活，也不會被堵在家裡。
 * ── 分數 ────────────────────────────────────────────────────
 *   只算打倒對方隊伍的人（召喚物打倒的算主人的）；炸死自己、離開房間不加也不扣。分數記在隊伍上，打倒人的那個人離開了也還在。
 *   兩隊同一刻一起到目標：不算結束，下一次擊倒決定。
 * ── 斷線 ────────────────────────────────────────────────────
 *   斷線保留中的人不算在場，那段時間由電腦頂著；連回來就讓電腦離開。
 *
 * 快照：hs [紅隊分數, 冰藍隊分數, 是不是延長中, 目標分數]；名單第 12 欄 = 隊伍（第 13 欄固定 0）
 *   'end' 的第 6 欄：[獲勝的隊伍, 紅隊分數, 冰藍隊分數, 擊倒最多的人（0 = 沒有）, 他擊倒幾個, 倒下幾次, 有沒有延長]；表格每一列第 5 個 = 隊伍
 *
 * 測試指令（PA_TEST_HOOKS）：clash { team, score: [紅, 藍], left: 還剩幾秒, goal: 目標分數, freeze: 電腦停住, bots: 0 = 不要電腦 }
 */
const { Teams } = require('./teams.js');

const SEEN = 420;                                        // 復活點離敵人這麼近而且看得到：盡量不用

class Clash extends Teams {
  constructor(room, C, opts) {
    super(room, C, opts);
    this.C = C; this.goal = C.each * Math.max(1, this.min); this.flip = this.rnd() < 0.5 ? 1 : 0;
  }
  // 斷線保留中的人不算在場
  humans(t) { let n = 0; for (const p of this.room.players.values()) if (!p.zb && !p.fill && !p.gone && (t === undefined || p.team === t)) n++; return n; }

  // ------------------------------------------------------------------ 出生點
  // 第 t 隊開場的那一半
  half(t) {
    const s = this.room.map.spawns.slice().sort((a, b) => a.x - b.x || a.y - b.y), n = s.length >> 1;
    return (t ^ this.flip) ? s.slice(s.length - n) : s.slice(0, n);
  }
  spot(p) {
    const room = this.room, map = room.map, open = room.match.state !== 1 || room.time - room.match.startedAt < 1, list = open || map.homes ? this.half(p.team) : map.spawns;
    let best = list[0], bs = -Infinity;
    for (const s of list) {
      let foe = 1e9, pal = 1e9, any = 1e9, seen = false;
      for (const q of room.players.values()) {
        if (q === p || !q.alive) continue;
        const d = Math.hypot(q.x - s.x, q.y - s.y);
        any = Math.min(any, d);
        if (q.team === p.team) { if (!q.zb) pal = Math.min(pal, d); continue; }
        foe = Math.min(foe, d);
        if (d < SEEN && map.lineOfSight(s.x, s.y, q.x, q.y)) seen = true;
      }
      const v = Math.min(foe, 560) - (seen ? SEEN : 0) - (any < 40 ? 2000 : 0) - (pal < 1e9 ? Math.min(Math.max(0, pal - 120), 700) * (open ? 0.1 : 0.35) : 0) + this.rnd() * 60;
      if (v > bs) { bs = v; best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------------ 一局
  newRound() { this.score = [0, 0]; this.ot = false; this.flip = this.rnd() < 0.5 ? 1 : 0; this.reshuffle(); }
  start() { this.score = [0, 0]; this.ot = false; this.sync(); this.goal = this.C.each * this.size(); }
  size() { const n = [0, 0]; for (const p of this.room.players.values()) if (!p.zb && !p.gone) n[p.team]++; return Math.max(1, n[0], n[1]); }
  scored(a, v) { if (this.room.match.state === 1 && a.team !== v.team) this.score[a.team]++; }
  over(now) {
    const s = this.score;
    if (s[0] !== s[1] && Math.max(s[0], s[1]) >= this.goal) return true;
    if (now < this.room.match.endsAt) return false;
    if (s[0] !== s[1]) return true;
    this.ot = true;
    return false;
  }
  get reason() { return this.ot ? 'overtime' : Math.max(this.score[0], this.score[1]) >= this.goal ? 'score' : 'time'; }
  summary() {
    const s = this.score, top = this.room.ranking()[0], k = top && top.kills > 0 ? top : null;
    return [s[0] === s[1] ? -1 : (s[0] > s[1] ? 0 : 1), s[0], s[1], k ? k.id : 0, k ? k.kills : 0, k ? k.deaths : 0, this.ot ? 1 : 0];
  }
  snap(p, msg) { msg.hs = [this.score[0], this.score[1], this.ot ? 1 : 0, this.goal]; }

  debug(p, d) {
    if (d.team === 0 || d.team === 1) { p.team = d.team; this.room.rosterDirty = true; }
    if (Array.isArray(d.score)) this.score = [d.score[0] | 0, d.score[1] | 0];
    if (Number.isFinite(d.goal)) this.goal = d.goal;
    if (Number.isFinite(d.left)) this.room.match.endsAt = this.room.time + d.left;
    if (d.freeze !== undefined) this.frozen = !!d.freeze;
    if (d.bots === 0) { this.min = 0; for (const b of this.bots.slice()) this.room.removePlayer(b.p.sid); this.syncAt = Infinity; }
    return { team: p.team, score: this.score.slice(), goal: this.goal, flip: this.flip, bots: this.bots.map((b) => [b.p.id, b.p.team]) };
  }
}

module.exports = { Clash };
