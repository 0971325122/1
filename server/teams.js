'use strict';
/*
 * PIXEL ARENA V0.41 - 兩隊對抗的共用底層（伺服器權威，連線版和單機模式都用這一份）
 *
 * 從 V0.22 的偷禮物模式抽出來的：分隊、補位的電腦、離開的人記得是哪一隊。偷禮物（server/heist.js）和團隊擊倒賽（server/clash.js）都繼承它。
 * 房間有 this.sides 就是兩隊對抗；room.js 的 ally()／teamOf()／allyOwner() 都看 p.team，所以每個角色的招式、召喚物、場上的東西不用各自處理。
 *
 *   p.team  0 = 紅隊、1 = 冰藍隊；每個人（含電腦、召喚物）都有。
 *   真人加入時進真人比較少的那一隊（一樣多就隨機），每一局重新隨機分。電腦由這裡自己管（this.bots，單機和連線都是）：
 *   兩隊都補到 max(this.min, 真人比較多的那一隊)，真人進來就讓一個電腦離開、真人走了再補回來。
 *   電腦不算房間的人數（p.fill、room.nb）：只剩電腦的房間會關掉。
 *   主人已經離開的東西（還在飛的子彈、火、霧…）記得他原本是哪一隊（this.old），不會打到自己的隊友。
 *
 * 繼承的人要給：T = { teamMin, teamMax, soloMin? }（shared/modes.js），以及 spot(p)、start(now)、newRound()、over(now)、summary()、snap(…)、debug(…)。
 * 每一場的分數放在 this.score = [紅, 冰藍]，延長中 this.ot = true；快照的 hs = [紅, 冰藍, 延長中]。
 */
const MODES = require('../shared/modes.js');
const Bots = require('./bots.js');
const Levels = require('./botlevels.js');
const Lineup = require('./lineup.js');

class Teams {
  constructor(room, T, opts) {
    this.room = room; this.T = T;
    this.level = Levels.clean(opts.level, 'normal');
    this.mate = Levels.clean(opts.mate, null);            // V0.32：和真人同一隊的電腦用哪一級（只有單機會給；null = 都用 level）
    this.min = Math.max(0, Math.min(T.teamMax, opts.team === undefined ? T.teamMin : opts.team));
    this.eventOpen = opts.eventOpen || (() => MODES.open(room.mode.id, Date.now()));
    this.rnd = opts.rnd || Math.random;
    this.bots = []; this.botSeq = 0; this.syncAt = 0; this.frozen = false;
    this.old = new Map();                                // 離開的人（連線編號）→ 隊伍
    this.score = [0, 0]; this.ot = false;
    this.plan = null;                                    // V0.72：選角階段排好的電腦 [紅隊 [{ name, loadout }…], 冰藍隊]，只用一次（server/draft.js）
    this.cast = []; this.recast();
  }
  // 單機選了 n 名電腦，每一隊幾個人（連自己平分成兩隊）；mode = shared/modes.js 的模式資料
  static sizeFor(mode, n) { const T = mode.heist || mode.clash || mode.ctf; return T ? Math.max(T.soloMin || T.teamMin, Math.min(T.teamMax, Math.round((n + 1) / 2))) : undefined; }
  resize(n) { this.min = Teams.sizeFor(this.room.mode, n); }

  // ------------------------------------------------------------------ 分隊與電腦
  recast() {                                             // 這一局電腦用哪些角色：兩隊的第 k 個用一樣的，陣容才公平
    const seen = new Set(), list = [];
    Bots.ARCHETYPES.map((a, i) => [this.rnd(), a, i]).sort((x, y) => x[0] - y[0]).forEach(([, a, i]) => { if (!seen.has(a.c)) { seen.add(a.c); list.push(i); } });
    if (list.length > 1 && Bots.ARCHETYPES[list[0]].team) list.push(list.shift());      // V0.47：一隊只有一兩個人的時候，不要剛好全是樂團指揮
    this.cast = list;
  }
  humans(t) { let n = 0; for (const p of this.room.players.values()) if (!p.zb && !p.fill && (t === undefined || p.team === t)) n++; return n; }
  // 真人加入之前：決定進哪一隊，位子滿了就先請一個電腦離開
  // want（V0.72）：選角的時候已經分好了
  enter(want) {
    const a = this.humans(0), b = this.humans(1), t = want === 0 || want === 1 ? want : a === b ? (this.rnd() < 0.5 ? 0 : 1) : (a < b ? 0 : 1);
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
    const k = this.bots.filter((b) => b.p.team === t).length + this.humans(t), as = this.plan && this.plan[t].shift();      // V0.72：選角的時候講好的那一個（名字、角色）
    const p = room.addPlayer({ id: 'hbot-' + room.id + '-' + (++this.botSeq), emit() {} }, as ? as.name : Bots.NAME_PREFIX + free[Math.floor(this.rnd() * free.length)],
      { loadout: as ? as.loadout : Bots.pickLoadout(this.rnd, this.seatOf(t, k), room.mode.id), fill: true, team: t });
    if (!p) return false;
    this.bots.push(Levels.make(room, p, this.levelOf(t), this.rnd));
    return true;
  }
  // 第 t 隊的第 k 個電腦用哪個角色。V0.49：場上有夢魘的話，兩隊都照隊上缺什麼定位來補（server/lineup.js），候選的順序兩隊一樣，陣容才公平
  seatOf(t, k) {
    const as = this.cast[k % this.cast.length]; if (!Levels.picks(this.level) && !Levels.picks(this.mate)) return as;
    const have = [...this.room.players.values()].filter((p) => !p.zb && !p.gone && p.team === t).map((p) => ({ c: p.chr.id, main: p.fill ? '' : Lineup.styleOf(this.room, p) })), i = Lineup.pick(this.cast, have, Math.max(this.min, this.humans(0), this.humans(1)) - this.humans(t));
    return i < 0 ? as : i;
  }
  // V0.32：第 t 隊的電腦是哪一級。單機的真人那一隊用「隊友難度」，另一隊用「對手難度」
  levelOf(t) { return this.mate && this.humans(t) ? this.mate : this.level; }
  // 難度改了：場上的電腦換一個腦袋，人（位置、血量、背著的禮物）不變
  relevel(level, mate) {
    this.level = level; this.mate = mate;
    this.bots = this.bots.map((b) => {
      const want = this.levelOf(b.p.team);
      if (b.level === want) return b;
      if (Bots.LEVELS[b.level] && Bots.LEVELS[want]) { b.L = Bots.LEVELS[want]; b.p.lvl = want; return b; }      // 簡單、普通、困難是同一個腦袋，換一組數字就好
      return Levels.make(this.room, b.p, want, this.rnd);
    });
  }
  // 請一個電腦離開：先挑倒下的、再挑身上沒有禮物的
  dropBot(t) {
    let best = null, bs = Infinity;
    for (const b of this.bots) {
      if (b.p.team !== t) continue;
      const s = (b.p.alive ? 10 : 0) + b.p.bag.length + (this.laden(b.p) ? 5 : 0);
      if (s < bs) { bs = s; best = b; }
    }
    if (!best) return false;
    this.room.removePlayer(best.p.sid);
    return true;
  }
  // room.removePlayer：人（或電腦）離開了
  left(p) {
    this.old.set(p.sid, p.team);
    if (this.old.size > 200) this.old.delete(this.old.keys().next().value);
    this.bots = this.bots.filter((b) => b.p !== p);
    this.syncAt = 0;
  }
  teamOfSid(sid) { const t = this.old.get(sid); return t === undefined ? -1 : t; }

  // ------------------------------------------------------------------ 一局
  isOpen() { return !!this.eventOpen(); }
  // 新的一局：重新隨機分隊，真人平均分到兩邊；電腦換一批（角色、隊伍）
  reshuffle() {
    const hs = [];
    for (const p of this.room.players.values()) if (!p.zb && !p.fill) hs.push([this.rnd(), p]);
    const first = this.rnd() < 0.5 ? 0 : 1;
    hs.sort((a, b) => a[0] - b[0]).forEach(([, p], i) => { p.team = (i + first) % 2; });
    for (const b of this.bots.slice()) this.room.removePlayer(b.p.sid);
    this.recast(); this.sync();
    this.room.rosterDirty = true;
  }
  // 結算寫的原因（hud.js 的 REASON）
  get reason() { return this.ot ? 'overtime' : 'time'; }
  scored() {}                                            // 有人打倒對方的人（room.kill）；擊倒算分的模式才用得到
  // 身上帶著模式的東西（禮物、旗子）：掉在原地、變慢、哪些招式會讓它掉。沒有這種東西的模式什麼都不做（V0.69）
  spill() {}
  slow() { return 1; }
  laden() { return false; }
  spills() { return false; }
  sees() { return undefined; }

  // ------------------------------------------------------------------ 每個 tick
  // 模擬之前（room.step 開頭）：電腦決定這一刻的操作
  tick(now) {
    if (now >= this.syncAt) { this.syncAt = now + 1; if (this.humans() || this.min) this.sync(); }
    if (this.frozen) return;
    for (const b of this.bots) b.tick();
  }
  // 模擬之後：被打到的電腦記下是誰打的
  after() {
    for (const e of this.room.events) if (e[0] === 'hit' && e[2]) { const b = this.bots.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); }
  }
}

module.exports = { Teams };
