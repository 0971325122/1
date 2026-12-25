'use strict';
/*
 * PIXEL ARENA V0.22 - 偷禮物模式（伺服器權威，連線版和單機模式都用這一份）
 *
 * 兩隊對抗：撿起地上的禮物，背回自己的煙囪旁邊一個一個送進去。數字全部在 shared/modes.js 的 heist，
 * 煙囪、聖誕樹、禮物出現的位置在 shared/yuletown.js 的 heist。這個檔案是 server/room.js 的延伸：
 * 房間有 this.heist 才會跑，room.js 在固定的幾個地方呼叫它（找「V0.22」就看得到每一個接點）。
 *
 * ── 分隊 ────────────────────────────────────────────────────
 *   p.team  0 = 紅隊、1 = 冰藍隊；每個人（含電腦、召喚物）都有。room.js 的 ally()／teamOf()／allyOwner() 都看它。
 *   真人加入時進真人比較少的那一隊（一樣多就隨機），每一局重新隨機分。電腦由這裡自己管（this.bots，單機和連線都是）：
 *   兩隊都補到 max(teamMin, 真人比較多的那一隊)，真人進來就讓一個電腦離開、真人走了再補回來。
 *   電腦不算房間的人數（p.fill、room.nb）：只剩電腦的房間會關掉。
 *   主人已經離開的東西（還在飛的子彈、火、霧…）記得他原本是哪一隊（this.old），不會打到自己的隊友。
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
const MODES = require('../shared/modes.js');
const Bots = require('./bots.js');
const Levels = require('./botlevels.js');

const PR = CFG.PLAYER_R;
const AIR_KINDS = { impale: 1, sever: 1, wrath: 1, assault: 1, lash: 1, pikes: 1, blink: 1, flue: 1, opening: 1 };      // 會飛起來或瞬間移動的技能（kind）

class Heist {
  constructor(room, H, opts) {
    this.room = room; this.H = H;
    this.map = room.map.heist;
    this.level = Levels.clean(opts.level, 'normal');
    this.mate = Levels.clean(opts.mate, null);            // V0.32：和真人同一隊的電腦用哪一級（只有單機會給；null = 都用 level）
    this.min = Math.max(0, Math.min(H.teamMax, opts.team === undefined ? H.teamMin : opts.team));
    this.eventOpen = opts.eventOpen || (() => MODES.open(room.mode.id, Date.now()));
    this.rnd = opts.rnd || Math.random;
    this.bots = []; this.botSeq = 0; this.syncAt = 0; this.frozen = false;
    this.old = new Map();                                // 離開的人（連線編號）→ 隊伍
    this.score = [0, 0]; this.ot = false; this.mult = 1; // mult：得分的倍率（之後的規則會用到）
    this.gifts = new Map(); this.treeAt = Infinity; this.scatAt = Infinity; this.pair = null;
    this.cast = []; this.recast();
  }

  // ------------------------------------------------------------------ 分隊與電腦
  recast() {                                             // 這一局電腦用哪些角色：兩隊的第 k 個用一樣的，陣容才公平
    const seen = new Set(), list = [];
    Bots.ARCHETYPES.map((a, i) => [this.rnd(), a, i]).sort((x, y) => x[0] - y[0]).forEach(([, a, i]) => { if (!seen.has(a.c)) { seen.add(a.c); list.push(i); } });
    this.cast = list;
  }
  humans(t) { let n = 0; for (const p of this.room.players.values()) if (!p.zb && !p.fill && (t === undefined || p.team === t)) n++; return n; }
  // 真人加入之前：決定進哪一隊，位子滿了就先請一個電腦離開
  enter() {
    const a = this.humans(0), b = this.humans(1), t = a === b ? (this.rnd() < 0.5 ? 0 : 1) : (a < b ? 0 : 1);
    if (!this.room.freeIds.length) this.dropBot(t) || this.dropBot(1 - t);
    return t;
  }
  sync() {
    const want = Math.max(this.min, this.humans(0), this.humans(1));
    const lack = [0, 0];
    for (let t = 0; t < 2; t++) {
      let n = this.bots.filter((b) => b.p.team === t).length;
      const need = this.min || this.humans() ? want - this.humans(t) : 0;
      while (n > need && this.dropBot(t)) n--;
      lack[t] = need - n;
    }
    // 兩隊輪流補（先後隨機）：同一刻誰先動作照進房間的順序，一次補完一整隊會讓那一隊佔便宜
    let t = this.rnd() < 0.5 ? 0 : 1, k = 0;
    while (lack[0] > 0 || lack[1] > 0) {
      if (lack[t] <= 0) t = 1 - t;
      if (!this.addBot(t)) break;
      lack[t]--;
      if (k++ % 2 === 0) t = 1 - t;                      // 甲乙乙甲甲乙…
    }
  }
  addBot(t) {
    const room = this.room;
    if (!room.freeIds.length) return false;
    const used = new Set(this.bots.map((b) => b.p.name)), free = Bots.NAMES.filter((n) => !used.has(Bots.NAME_PREFIX + n));
    const k = this.bots.filter((b) => b.p.team === t).length + this.humans(t);
    const p = room.addPlayer({ id: 'hbot-' + room.id + '-' + (++this.botSeq), emit() {} }, Bots.NAME_PREFIX + free[Math.floor(this.rnd() * free.length)],
      { loadout: Bots.pickLoadout(this.rnd, this.cast[k % this.cast.length], room.mode.id), fill: true, team: t });
    if (!p) return false;
    this.bots.push(Levels.make(room, p, this.levelOf(t), this.rnd));
    return true;
  }
  // V0.32：第 t 隊的電腦是哪一級。單機的真人那一隊用「隊友難度」，另一隊用「對手難度」
  levelOf(t) { return this.mate && this.humans(t) ? this.mate : this.level; }
  // 難度改了：場上的電腦換一個腦袋，人（位置、血量、背著的禮物）不變
  relevel(level, mate) {
    this.level = level; this.mate = mate;
    this.bots = this.bots.map((b) => {
      const want = this.levelOf(b.p.team);
      if (b.level === want) return b;
      if (Bots.LEVELS[b.level] && Bots.LEVELS[want]) { b.L = Bots.LEVELS[want]; return b; }      // 簡單、普通、困難是同一個腦袋，換一組數字就好
      return Levels.make(this.room, b.p, want, this.rnd);
    });
  }
  // 請一個電腦離開：先挑倒下的、再挑身上沒有禮物的
  dropBot(t) {
    let best = null, bs = Infinity;
    for (const b of this.bots) {
      if (b.p.team !== t) continue;
      const s = (b.p.alive ? 10 : 0) + b.p.bag.length;
      if (s < bs) { bs = s; best = b; }
    }
    if (!best) return false;
    this.room.removePlayer(best.p.sid);
    return true;
  }
  // room.removePlayer：人（或電腦）離開了
  left(p) {
    this.spill(p, 2);
    this.old.set(p.sid, p.team);
    if (this.old.size > 200) this.old.delete(this.old.keys().next().value);
    this.bots = this.bots.filter((b) => b.p !== p);
    this.syncAt = 0;
  }
  teamOfSid(sid) { const t = this.old.get(sid); return t === undefined ? -1 : t; }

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
  isOpen() { return !!this.eventOpen(); }
  // 新的一局（room.nextRound，還沒重生）：重新隨機分隊，真人平均分到兩邊
  newRound() {
    this.sweep();
    const hs = [];
    for (const p of this.room.players.values()) { p.ht = 0; p.hn = 0; if (!p.zb && !p.fill) hs.push([this.rnd(), p]); }
    const first = this.rnd() < 0.5 ? 0 : 1;
    hs.sort((a, b) => a[0] - b[0]).forEach(([, p], i) => { p.team = (i + first) % 2; });
    for (const b of this.bots.slice()) this.room.removePlayer(b.p.sid);      // 電腦也換一批（角色、隊伍）
    this.recast(); this.sync();
    this.room.rosterDirty = true;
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
  // 模擬之前（room.step 開頭）：電腦決定這一刻的操作
  tick(now) {
    if (now >= this.syncAt) { this.syncAt = now + 1; if (this.humans() || this.min) this.sync(); }
    if (this.frozen) return;
    for (const b of this.bots) b.tick();
  }
  // 模擬之後：禮物出現、撿、送；被打到的電腦記下是誰打的
  after(now) {
    const room = this.room, H = this.H;
    for (const e of room.events) if (e[0] === 'hit' && e[2]) { const b = this.bots.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); }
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

module.exports = { Heist };
