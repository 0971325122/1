'use strict';
/*
 * PIXEL ARENA V0.22 - 偷禮物模式（伺服器權威，連線版和單機模式都用這一份）
 *
 * 兩隊對抗：撿起地上的禮物，背回自己的煙囪旁邊一個一個送進去。數字全部在 shared/modes.js 的 heist，
 * 煙囪、聖誕樹、禮物出現的位置在 shared/yuletown.js 的 heist。這個檔案是 server/room.js 的延伸：
 * 房間有 this.heist 才會跑，room.js 在固定的幾個地方呼叫它（找「V0.22」就看得到每一個接點）。
 *
 * ── 分隊 ────────────────────────────────────────────────────
 *   V0.41 起在 server/teams.js（和團隊擊倒賽共用）；這個類別繼承它。
 * ── 禮物 ────────────────────────────────────────────────────
 *   this.gifts  Map 編號 → { id, x, y, s: 1 小 / 3 大, no: 誰暫時不能撿, at: 到什麼時候 }
 *   p.bag       背著的 [分數, …]；p.bagT 在煙囪旁邊站到什麼時候可以再送一個；p.ht／p.hn 這一局送進多少分、幾個
 *   spill(p)    全部放在原地：倒下、離開，以及「會飛起來、瞬間移動、穿牆」的招式。
 *               哪些招式算，由各個招式自己呼叫 spill()；電腦對手事先看 spills(技能)。
 *               貼著地面跑、會被牆擋住、途中打得到的（衝刺、衝撞、騎乘、四足奔行、撲擊）不算；被抓、被吞、被帶走也不算
 * ── 和聖誕魔人的盒子分不出來 ─────────────────────────────────
 *   聖誕魔人（角色）放在地上的禮物和陷阱（room.boxes）是另一回事，規則照舊；但在這個模式裡和要運送的禮物走同一份清單 hg：
 *   同一個編號來源（room.nextYule）、照編號排、一樣的欄位，盒子也隨機分大小（b.size，比例和真的一樣）。
 *   快照不送 yb；「放下盒子」的事件 ybx 只送給自己和隊友。哪個是陷阱照舊只在 me.yt 告訴放的人和隊友。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['hsp', 玩家, x, y, 分數, 背了幾個]            撿起一個（附近的人）
 *   ['hsl', 玩家, 幾個, 原因, x, y]                掉出來：0 倒下、1 用了移動招式、2 離開（附近的人）
 *   ['hsd', 玩家, 隊伍, 得幾分, 那一隊現在幾分, x, y]      送進一個（全部的人）
 *   ['hsf', 玩家]                                 背滿了，撿不起來（只送給自己）
 *   ['hso']                                       時間到、平手，延長開始
 * 快照：
 *   hs   [紅隊分數, 冰藍隊分數, 是不是延長中]
 *   hg   地上的禮物 [[編號, x, y, 1 = 大的], …]（這個人看得到的有變才送）
 *   hk   背著禮物的人 [[玩家, 幾個, 其中幾個大的], …]（只列送給這個人的那些玩家）
 *   me.hq  自己 [背的每一個幾分…]；me.hd 在自己的煙囪旁邊，再幾秒送進下一個（不在旁邊就沒有）
 *   名單第 12、13 欄：隊伍、這一局送進多少分
 *   'end' 的第 6 欄：[獲勝的隊伍, 紅隊分數, 冰藍隊分數, 送最多的人（0 = 沒有）, 他送了幾分, 幾個, 有沒有延長]
 *
 * 測試指令（PA_TEST_HOOKS）：heist { team, score: [紅, 藍], left: 還剩幾秒, bag: [1, 3, …], gift: { x, y, s }, clear: 1 清掉地上的, freeze: 電腦停住, bots: 0 = 不要電腦 }
 */
const CFG = require('../shared/config.js');
const { Teams } = require('./teams.js');

const PR = CFG.PLAYER_R;
const AIR_KINDS = { impale: 1, sever: 1, wrath: 1, assault: 1, lash: 1, pikes: 1, blink: 1, flue: 1, opening: 1 };      // 會飛起來或瞬間移動的技能（kind）

class Heist extends Teams {
  constructor(room, H, opts) {
    super(room, H, opts);                                // 分隊、補位的電腦（V0.41 抽到 server/teams.js）
    this.H = H; this.map = room.map.heist;
    this.mult = 1;                                       // 得分的倍率（之後的規則會用到）
    this.gifts = new Map(); this.treeAt = Infinity; this.scatAt = Infinity; this.pair = null;
  }
  left(p) { this.spill(p, 2); super.left(p); }           // 離開的人把禮物留下來

  // 在自己的煙囪旁邊復活：挑離隊友最遠的那一個點
  spot(p) {
    const list = this.map.spawns[p.team] || this.map.spawns[0];
    let best = list[0], bs = -Infinity;
    for (const s of list) {
      let d = 200;
      for (const q of this.room.players.values()) if (q !== p && q.alive) d = Math.min(d, Math.hypot(q.x - s.x, q.y - s.y));
      d += this.rnd() * 30;
      if (d > bs) { bs = d; best = s; }
    }
    return best;
  }

  // ------------------------------------------------------------------ 一局
  // 新的一局（room.nextRound，還沒重生）
  newRound() {
    this.sweep();
    for (const p of this.room.players.values()) { p.ht = 0; p.hn = 0; }
    this.reshuffle();
  }
  start(now) {
    this.sweep();
    for (const p of this.room.players.values()) { p.ht = 0; p.hn = 0; }
    this.room.rosterDirty = true;
    this.sync();
    this.treeAt = now + 1; this.scatAt = now + this.H.scatterEvery;
    for (let i = 0; i + 1 < this.H.scatter; i += 2) { this.scatter(now); this.scatter(now); }
  }
  sweep() {
    this.gifts.clear(); this.score[0] = this.score[1] = 0; this.ot = false; this.pair = null; this.treeAt = this.scatAt = Infinity;
    for (const p of this.room.players.values()) { p.bag = []; p.bagT = 0; }
  }
  // 時間到了沒、延長要不要結束（room.updateMatch）。回傳 true = 這一局打完了
  over(now) {
    if (now < this.room.match.endsAt) return false;
    if (this.score[0] !== this.score[1]) return true;
    if (!this.ot) { this.ot = true; this.room.events.push(['hso']); }
    return false;
  }
  summary() {
    const s = this.score, win = s[0] === s[1] ? -1 : (s[0] > s[1] ? 0 : 1);
    let top = null;
    for (const p of this.room.players.values()) if (!p.zb && p.ht > 0 && (!top || p.ht > top.ht || (p.ht === top.ht && p.hn > top.hn))) top = p;
    return [win, s[0], s[1], top ? top.id : 0, top ? top.ht : 0, top ? top.hn : 0, this.ot ? 1 : 0];
  }

  // ------------------------------------------------------------------ 每個 tick
  // 模擬之後：禮物出現、撿、送；被打到的電腦記下是誰打的
  after(now) {
    const room = this.room, H = this.H;
    super.after(now);
    if (room.match.state !== 1) return;
    if (now >= this.treeAt) { this.treeAt = now + H.treeEvery; this.underTree(now); }
    if (now >= this.scatAt) { this.scatAt = now + H.scatterEvery; this.scatter(now); }
    for (const p of room.players.values()) {
      if (!p.alive || p.zb || p.gone) continue;
      if (p.eq.phase && p.bag.length) {                  // 會穿牆的角色：禮物穿不過去，留在牆外面
        if (room.map.circleBlocked(p.x, p.y, PR)) this.spill(p, 1, p.bagAt); else p.bagAt = { x: p.x, y: p.y };
      }
      if (p.air || p.grabbedBy || p.pin) { p.bagT = 0; continue; }
      if (this.gifts.size) this.pick(p, now);
      this.deposit(p, now);
    }
  }
  pick(p, now) {
    const room = this.room, H = this.H;
    for (const g of this.gifts.values()) {
      const dx = g.x - p.x, dy = g.y - p.y;
      if (dx * dx + dy * dy > H.reach * H.reach || (g.no === p.id && now < g.at)) continue;
      if (p.bag.length >= H.carry) { if (now >= p.bagHint) { p.bagHint = now + 2.5; room.events.push(['hsf', p.id]); } return; }
      this.gifts.delete(g.id);
      p.bag.push(g.s); p.bagAt = { x: p.x, y: p.y };
      room.events.push(['hsp', p.id, g.x, g.y, g.s, p.bag.length]);
    }
  }
  near(p, t) { const s = this.map.stacks[t]; return Math.hypot(p.x - s.x, p.y - s.y) <= this.H.zone; }
  deposit(p, now) {
    if (!p.bag.length || !this.near(p, p.team)) { p.bagT = 0; return; }
    if (!p.bagT) { p.bagT = now + this.H.deposit; return; }
    if (now < p.bagT - 1e-4) return;
    p.bagT = now + this.H.deposit;
    const s = p.bag.shift(), n = s * this.mult;
    p.ht += n; p.hn++;
    this.score[p.team] += n;
    this.room.rosterDirty = true;
    this.room.events.push(['hsd', p.id, p.team, n, this.score[p.team], Math.round(p.x), Math.round(p.y)]);
  }

  // ------------------------------------------------------------------ 禮物
  put(x, y, s, no, at) {
    const room = this.room, id = room.nextYule++;
    if (room.nextYule > 60000) room.nextYule = 1;
    const g = { id, x: Math.round(x), y: Math.round(y), s, no: no || 0, at: at || 0 };
    this.gifts.set(id, g);
    return g;
  }
  size(p) { return this.rnd() < p ? this.H.big : this.H.small; }
  fakeSize() { return this.size((this.H.treeBig + this.H.scatterBig) / 2); }      // 聖誕魔人放下的盒子：大小的比例和真的一樣
  taken(s) { for (const g of this.gifts.values()) if (Math.hypot(g.x - s.x, g.y - s.y) < 18) return true; return false; }
  free(list) { return list.filter((s) => !this.taken(s)); }
  underTree() {
    if (this.gifts.size >= this.H.max) return;
    const l = this.free(this.map.under);
    if (l.length) { const s = l[Math.floor(this.rnd() * l.length)]; this.put(s.x, s.y, this.size(this.H.treeBig)); }
  }
  // 街上的：先隨機挑一個位置，下一次放在另一邊對稱的位置，大小一樣——兩隊拿得到的一樣多
  scatter() {
    const L = this.map.scatter;
    if (this.gifts.size >= this.H.max) return;
    let i, s;
    if (this.pair) { i = this.pair.i; s = this.pair.s; this.pair = null; }
    else {
      const l = L.map((q, k) => k).filter((k) => !this.taken(L[k]) && !this.taken(L[k ^ 1]));
      if (!l.length) return;
      i = l[Math.floor(this.rnd() * l.length)]; s = this.size(this.H.scatterBig);
      this.pair = { i: i ^ 1, s };
    }
    if (!this.taken(L[i])) this.put(L[i].x, L[i].y, s);
  }
  // 背著的全部放在原地（at 沒給 = 自己的位置），散開一點、不會掉進牆裡
  spill(p, why, at) {
    if (!p.bag || !p.bag.length) return;
    const room = this.room, bag = p.bag, o = at || p, n = bag.length;
    p.bag = []; p.bagT = 0;
    const c = room.map.circleBlocked(o.x, o.y, PR) ? room.freeSpot(o.x, o.y, PR) : { x: o.x, y: o.y }, a0 = this.rnd() * Math.PI * 2;
    bag.forEach((s, i) => {
      const a = a0 + i / n * Math.PI * 2, d = n > 1 || why === 0 ? 11 : 0, q = room.map.moveCircle(c.x, c.y, Math.cos(a) * d, Math.sin(a) * d, PR, { x: 0, y: 0 });
      this.put(q.x, q.y, s, why === 1 ? p.id : 0, room.time + this.H.dropLock);
    });
    room.events.push(['hsl', p.id, n, why, Math.round(c.x), Math.round(c.y)]);
  }
  // 這個技能會不會讓身上的禮物掉出來（電腦對手背著禮物的時候不用）
  spills(k) { return !!k && !!AIR_KINDS[k.kind]; }
  laden(p) { return p.bag.length > 0; }
  slow(p) { return p.bag && p.bag.length ? 1 - this.H.slow * p.bag.length : 1; }

  // ------------------------------------------------------------------ 送給畫面的
  // rows = 送給 p 的那幾位玩家；sight = 這個人看得到多遠（0 = 沒有限制）
  snap(p, msg, rows, sight) {
    const room = this.room, near = (o) => !sight || !p.alive || room.near(p, o.x, o.y, sight), l = [], k = [];
    msg.hs = [this.score[0], this.score[1], this.ot ? 1 : 0];
    for (const g of this.gifts.values()) if (near(g)) l.push([g.id, g.x, g.y, g.s > 1 ? 1 : 0]);
    for (const b of room.boxes) if (!b.victim && ((b.o === p.id && b.osid === p.sid) || near(b))) l.push([b.id, Math.round(b.x), Math.round(b.y), b.size > 1 ? 1 : 0]);
    l.sort((a, b) => a[0] - b[0]);
    const sig = l.join(';');
    if (sig !== p.hgSig) { p.hgSig = sig; msg.hg = l; }
    for (const r of rows) { const q = room.byId.get(r[0]); if (q && q.alive && q.bag && q.bag.length) k.push([q.id, q.bag.length, q.bag.filter((s) => s > 1).length]); }
    if (k.length) msg.hk = k;
    if (p.bag.length) { msg.me.hq = p.bag; if (p.bagT) msg.me.hd = Math.max(0, Math.round((p.bagT - room.time) * 100) / 100); }
  }
  // 這個事件要不要送給 p（回傳 undefined = 不是這裡的事件）
  sees(p, e) {
    const room = this.room;
    switch (e[0]) {
      case 'hsd': case 'hso': return true;
      case 'hsf': return e[1] === p.id;
      case 'hsp': return e[1] === p.id || room.near(p, e[2], e[3], CFG.EVENT_RANGE);
      case 'hsl': return e[1] === p.id || room.near(p, e[4], e[5], CFG.EVENT_RANGE);
      case 'ybx': { const q = room.byId.get(e[1]); return e[1] === p.id || (!!q && room.ally(p, q)); }      // 放下盒子：只有自己人知道
    }
    return undefined;
  }

  debug(p, d) {
    const now = this.room.time, m = this.room.match;
    if (d.team === 0 || d.team === 1) { p.team = d.team; this.room.rosterDirty = true; }
    if (Array.isArray(d.score)) { this.score[0] = d.score[0] | 0; this.score[1] = d.score[1] | 0; }
    if (Number.isFinite(d.left)) m.endsAt = now + d.left;
    if (d.clear) this.gifts.clear();
    if (d.hold) { this.treeAt = this.scatAt = Infinity; }
    if (Array.isArray(d.bag)) { p.bag = d.bag.slice(0, this.H.carry); p.bagT = 0; p.bagAt = { x: p.x, y: p.y }; }
    if (d.freeze !== undefined) this.frozen = !!d.freeze;
    if (d.bots === 0) { this.min = 0; for (const b of this.bots.slice()) this.room.removePlayer(b.p.sid); this.syncAt = Infinity; }
    const g = d.gift && Number.isFinite(d.gift.x) ? this.put(d.gift.x, d.gift.y, d.gift.s > 1 ? this.H.big : this.H.small) : null;
    return { id: g ? g.id : 0, team: p.team, score: this.score.slice(), gifts: Array.from(this.gifts.values(), (q) => [q.id, q.x, q.y, q.s]), bag: p.bag.slice(), bots: this.bots.map((b) => [b.p.id, b.p.team]) };
  }
}

module.exports = { Heist, AIR_KINDS };
