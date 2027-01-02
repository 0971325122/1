'use strict';
/*
 * PIXEL ARENA V0.72 - 選角階段：按「開始」之後、進場之前（伺服器權威，連線版 server/index.js 和單機 server/local.js 共用）
 *
 *   一間房第一批人一起選（room.draft；這段時間房間不推進）：全部的人都按了確認、或 SECS 秒到了 → 隊伍評估（OUT 秒，可以跳過）→ 一起進場。
 *   房間已經在打：每個中途加入的人自己選自己的（room.lates 裡一人一個），確認了就進場，不用等別人、也沒有評估。
 *   「快速加入」的人進了正在選角的房間：房間直接開打，還在選的人變成中途加入（live()）。
 *   選角的人先佔一個位子（room.picking），所以房間不會超收、也不會被當成空房關掉。
 *
 * ── 瀏覽器 → 伺服器 'pk'（單機走同一個入口；格式不對 = take() 回傳 false）─────────
 *   ['c', 配置]                     換角色或裝備（已經確認的人要先取消）
 *   ['l', 1 確認／0 取消, 存檔編號]   存檔編號 = 這一份和玩家資料裡的第幾組一樣（-1 = 沒有）
 *   ['a', 第幾個位子, 哪一句, id]     預設詞（shared/picklines.js 的 ASK；id = 角色或定位，不用就送 ''）
 *   ['cap', 1 我當隊長／0 不當了]     V0.42 的隊長，進場之後接著當
 *   ['s']                           評估看完了（或出戰的動作播完了）
 * ── 伺服器 → 瀏覽器 ──────────────────────────────────────
 *   'pk' { st: 'pick' | 'out', left 還有幾秒, late, map, team 哪一隊（-1 = 沒有隊友欄）, n 一隊幾個人, me 我的位子, lock, wait: [幾個人確認了, 一共幾個真人],
 *          mates: [[位子, 名字, 種類, 角色 id（'' = 還在想）, 確認了, 說的話, 第幾句, 隊長, 在場上了]], ev: 評估 [說話的位子（0 = 系統）, 角色 id, 名字, [三句]] 或 0 }
 *          種類：0 真人、1 夢魘、2 一般電腦。對方選了什麼完全不送，只有 wait 的人數是全部的真人。
 *   'pkgo'                          進場了，內容和 join 的回應一樣
 *
 * ── 夢魘怎麼選 ─────────────────────────────────────────
 *   一個一個來：先看隊上已經有什麼，缺的定位先補（shared/roles.js 的 need），其他照原本的分工規則（server/lineup.js）。
 *   真人換了角色、停手 CALM 秒之後重新看一次：和人撞角色的讓開；有定位沒人做，就由重複的（或不是必要定位的）那一個改過去，一次改一個。
 *   被真人要求過的、說過「就這樣」的不會自己再換。一般電腦照原本的方式抽角色，不協調，但叫他換就換。
 */
const CHARS = require('../shared/characters.js');
const Roles = require('../shared/roles.js');
const LINES = require('../shared/picklines.js');
const { Loadout } = require('../shared/weapons.js');
const Bots = require('./bots.js');
const Levels = require('./botlevels.js');
const Lineup = require('./lineup.js');
const Eval = require('./draft-eval.js');

const SECS = LINES.SECS, OUT = 4;          // 選角最多幾秒、評估（或出戰動作）最多幾秒
const SHARE = 30;                          // 剩不到這麼多秒才進來的人另外算 60 秒（大家進場時他還沒選好，就變成中途加入）
const FIRST = 0.9, NEXT = 1.1, CALM = 1, THINK = 0.45, GAP = 0.4;      // 夢魘第一個什麼時候選、每一個隔幾秒、真人停手幾秒才重新看、多久回話；真人兩句話最少隔幾秒
const KIND = { man: 0, mare: 1, bot: 2 };
const NUM = ['零', '一', '兩', '三', '四', '五', '六', '七', '八'];
const mainOf = Lineup.mainOf, nameOf = (id) => CHARS.get(id).name, roleName = (m) => Roles.MAIN[m].name;
const LOST = { tank: '沒人頂前面', carry: '沒人打輸出', control: '沒人控場', support: '沒人保護後排', raid: '沒人從側面進場', scout: '沒人去摸他們背後', chief: '沒人指揮', special: '沒人佈置陷阱' };
// 每個角色電腦用的第一組配置（沒有的角色電腦不會用）
const KIT = new Map(); Bots.ARCHETYPES.forEach((a, i) => { if (!KIT.has(a.c)) KIT.set(a.c, i); });
const shuffle = (l, rnd) => l.map((v) => [rnd(), v]).sort((a, b) => a[0] - b[0]).map((q) => q[1]);

class Draft {
  // o = { level, mate 電腦的難度, bots 合作模式有幾個電腦隊友, rnd, late, secs, done(人) 進場了 }
  constructor(room, o) {
    this.room = room; this.o = o; this.rnd = o.rnd || Math.random; this.late = !!o.late; this.t = 0; this.until = o.secs || SECS; this.st = 'pick'; this.seq = 0;
    this.men = []; this.bots = []; this.nextAt = [FIRST, FIRST]; this.calmAt = 0; this.syncAt = 5; this.dirty = true; this.over = false; this.sig = '';
    this.sided = !!room.sides; this.co = this.sided || room.coop;
    const pool = Bots.ARCHETYPES.map((a, i) => i).filter((i) => room.mode.id !== 'boss' || Bots.ARCHETYPES[i].boss !== false), seen = new Set();
    // 兩隊的候選順序一樣，陣容才公平（server/teams.js 的 cast）
    this.order = this.sided ? room.sides.cast.slice() : shuffle(pool, this.rnd).filter((i) => !seen.has(Bots.ARCHETYPES[i].c) && seen.add(Bots.ARCHETYPES[i].c));
  }

  // ------------------------------------------------------------------ 人
  // m = { sock, name, loadout, tests 能不能用測試用角色, enter(m) 進場並回傳 join 的回應 }
  add(m) {
    m.id = ++this.seq; m.lock = false; m.say = ''; m.sn = 0; m.cap = false; m.done = false; m.last = -9; m.slot = -1; m.at = this.t;
    m.until = this.late || this.until - this.t >= SHARE ? this.until : this.t + SECS;
    if (m.team === undefined) m.team = this.sided ? this.side() : 0;
    this.men.push(m); this.room.picking++; this.fill(); this.calmAt = this.t + CALM; this.dirty = true; return m;
  }
  // 進真人比較少的那一隊（還在選的也算）
  side() {
    const n = [0, 1].map((t) => this.room.sides.humans(t) + pickers(this.room).filter((q) => q.team === t).length);
    return n[0] === n[1] ? (this.rnd() < 0.5 ? 0 : 1) : n[0] < n[1] ? 0 : 1;
  }
  drop(m) { const i = this.men.indexOf(m); if (i < 0) return; this.men.splice(i, 1); this.room.picking--; this.fill(); this.calmAt = this.t + CALM; this.dirty = true; if (!this.men.length) this.close(); }
  close() { this.over = true; const r = this.room; if (r.draft === this) r.draft = null; const i = r.lates.indexOf(this); if (i >= 0) r.lates.splice(i, 1); }

  // ------------------------------------------------------------------ 電腦的位子
  // 每一隊補到幾個人（和 server/teams.js 的 sync 同一套算法）；合作模式 = 單機選的電腦數量
  fill() {
    if (this.late || !this.co || this.st !== 'pick') return;
    if (!this.sided) { const n = Math.min(this.o.bots || 0, this.room.maxPlayers - this.men.length); this.seats(0, n); return; }
    const h = [0, 1].map((t) => this.men.filter((m) => m.team === t).length), S = this.room.sides, want = Math.max(S.min, h[0], h[1]);
    this.seats(0, want - h[0]); this.seats(1, want - h[1]);
  }
  seats(t, n) {
    const mine = this.bots.filter((b) => b.team === t);
    while (mine.length > n) { const b = mine.pop(); this.bots.splice(this.bots.indexOf(b), 1); }
    while (mine.length < n) {
      const used = new Set(this.bots.map((b) => b.name)), free = Bots.NAMES.filter((x) => !used.has(Bots.NAME_PREFIX + x)), k = mine.length + this.men.filter((m) => m.team === t).length;
      const lvl = this.o.mate && (!this.sided || this.men.some((m) => m.team === t)) ? this.o.mate : this.o.level, b = { id: ++this.seq, team: t, name: Bots.NAME_PREFIX + (free.length ? free[Math.floor(this.rnd() * free.length)] : '電腦' + this.seq), smart: Levels.picks(lvl), c: '', pin: false, asked: new Set(), say: '', sn: 0, todo: null };
      if (!b.smart) b.c = Bots.ARCHETYPES[this.order[k % this.order.length]].c;      // 一般電腦：照原本的，一進來就選好了
      mine.push(b); this.bots.push(b);
    }
  }
  team(t) { return this.men.filter((m) => m.team === t).concat(this.bots.filter((b) => b.team === t)); }
  cid(s) { return s.loadout ? s.loadout.c : s.c; }
  others(b) { return this.team(b.team).filter((s) => s !== b && this.cid(s)); }
  have(b) { return this.others(b).map((s) => ({ c: this.cid(s), main: s.loadout ? Lineup.styleOf(this.room, s) : '' })); }
  mains(b) { return this.have(b).map((o) => o.main || mainOf(o.c)); }
  talk(s, text) { s.say = text; s.sn++; this.dirty = true; }

  // 這個位子現在最適合的角色：缺的定位先補。main = 只找這一種定位的；not = 不要這幾個角色
  best(b, main, ...not) {
    const have = this.have(b), used = new Set(have.map((o) => o.c)), A = Bots.ARCHETYPES, list = this.order.filter((i) => not.indexOf(A[i].c) < 0);
    if (main) { const l = list.filter((i) => mainOf(A[i].c) === main), i = l.find((j) => !used.has(A[j].c)); return i !== undefined ? A[i].c : l.length ? A[l[0]].c : ''; }
    const need = Roles.need(this.mains(b), this.team(b.team).length), rank = (i) => { const q = need.indexOf(mainOf(A[i].c)); return q < 0 ? 9 : q; };
    const k = Lineup.pick(list.slice().sort((x, y) => rank(x) - rank(y)), have, this.bots.filter((q) => q.team === b.team && q.smart).length); return A[k >= 0 ? k : list[0]].c;
  }
  // 夢魘第一次選：說自己走什麼
  choose(b) {
    b.c = this.best(b); const m = mainOf(b.c), man = this.others(b).find((s) => s.loadout && Roles.has(CHARS.get(s.loadout.c)));
    this.talk(b, man && mainOf(man.loadout.c) !== m && this.rnd() < 0.4 ? '你走' + roleName(mainOf(man.loadout.c)) + '，我當' + roleName(m) + '。' : Roles.CORE.indexOf(m) >= 0 ? roleName(m) + '我來。' : '我走' + roleName(m) + '。');
  }
  // 真人換了角色之後重新看一次。回傳 true = 有人換了
  adapt(t) {
    const free = this.bots.filter((b) => b.team === t && b.smart && b.c && !b.pin && !b.todo); if (!free.length) return false;
    for (const b of free) if (this.others(b).some((s) => this.cid(s) === b.c && (s.loadout || s.pin || s.id < b.id))) { const was = b.c; b.c = this.best(b, '', was); this.talk(b, nameOf(was) + '給你，我換' + nameOf(b.c) + '。'); return true; }
    const all = this.team(t).filter((s) => this.cid(s)), mains = all.map((s) => mainOf(this.cid(s))), need = Roles.need(mains, this.team(t).length); if (!need.length) return false;
    const n = (m) => mains.filter((x) => x === m).length, dup = free.filter((b) => n(mainOf(b.c)) > 1), b = dup[dup.length - 1] || free.filter((q) => Roles.CORE.indexOf(mainOf(q.c)) < 0).pop(); if (!b) return false;
    const was = mainOf(b.c), k = n(was), to = this.best(b, need[0]); if (!to) return false;
    b.c = to; this.talk(b, k > 1 ? '已經有' + NUM[Math.min(8, k)] + '個' + roleName(was) + '了，我改' + roleName(need[0]) + '。' : '沒人當' + roleName(need[0]) + '，我改過去。'); return true;
  }

  // ------------------------------------------------------------------ 真人說的話
  ask(m, seat, code, arg) {
    const A = LINES.ASK[code], s = this.team(m.team).find((q) => q.id === seat); if (!A || !s || s === m || !this.co || this.st !== 'pick') return;
    if (this.t - m.last < GAP) return; const bot = !s.loadout; if (A.man && bot) return;
    const X = A.arg === 'char' ? CHARS.get(arg) : null; if (A.arg === 'char' && !(X && X.id === arg && KIT.has(arg))) return; if (A.arg === 'role' && !(Roles.LIST.indexOf(arg) >= 0 && arg !== 'man')) return;
    m.last = this.t; this.talk(m, (A.man ? '' : s.name.replace(Bots.NAME_PREFIX, '') + '，') + A.say(X ? X.name : A.arg ? roleName(arg) : '')); if (!bot) return;
    if (s.todo) this.flush(s); s.todo = [this.t + THINK, () => this.answer(s, A, arg)];
  }
  flush(b) { const f = b.todo; b.todo = null; if (f) f[1](); }
  answer(b, A, arg) {
    if (A.id === 'done') { if (!b.c) b.c = this.best(b); b.pin = true; this.talk(b, '好，就這樣。'); return; }
    if (A.id === 'mine') {
      const was = b.c, to = b.smart ? this.best(b, '', arg, was) : (this.order.map((i) => Bots.ARCHETYPES[i].c).find((c) => c !== arg && c !== was && !this.have(b).some((o) => o.c === c)) || was);
      b.c = to; b.pin = false; b.asked.clear(); this.talk(b, '好，' + nameOf(arg) + '給你，我玩' + nameOf(to) + '。'); return;
    }
    const to = A.arg === 'char' ? arg : this.best(b, arg, b.c && mainOf(b.c) === arg ? '' : b.c), main = to && mainOf(to), now = b.c ? mainOf(b.c) : '', key = A.arg + arg;
    if (b.c && (A.arg === 'char' ? b.c === arg : now === arg)) { b.pin = true; this.talk(b, '我已經是' + (A.arg === 'char' ? nameOf(arg) : roleName(arg)) + '了。'); return; }
    if (!to) return; const mains = this.mains(b), dup = mains.filter((x) => x === main).length, lost = now && now !== main && mains.indexOf(now) < 0 ? LOST[now] : '';
    const need = Roles.need(mains.concat(main), this.team(b.team).length), hole = lost || (need.length ? LOST[need[0]] : '');
    // 夢魘：換過去會讓同一個定位有兩個人 → 第一次先說明為什麼不要；同一個要求說第二次就照做
    if (b.smart && dup && now !== main && !b.asked.has(key)) { b.asked.add(key); this.talk(b, '隊上已經有' + NUM[Math.min(8, dup)] + '個' + roleName(main) + '了，' + (hole ? '我再換就' + hole + '。' : '再多一個也幫不上忙。')); return; }
    b.c = to; b.pin = true;
    this.talk(b, b.asked.delete(key) ? '好，聽你的。不過這樣' + (hole || '打法會很單調') + '，要小心。' : '好，我換' + nameOf(to) + '。');
  }

  // ------------------------------------------------------------------ 收訊息
  take(m, d) {
    if (!Array.isArray(d) || d.length > 4) return false; const now = this.t;
    if (d[0] === 's') { if (this.st === 'out') m.done = true; return true; }
    if (d[0] === 'c') {
      if (!d[1] || typeof d[1] !== 'object') return false; if (m.lock || this.st !== 'pick') return true;
      const l = Loadout.normalize(d[1], { testChars: m.tests }); if (CHARS.unfit(CHARS.get(l.c), this.room.mode)) return true;
      if (l.c !== m.loadout.c) this.calmAt = now + CALM; m.loadout = l; this.dirty = true; return true;
    }
    if (d[0] === 'l') { if (d[1] !== 0 && d[1] !== 1) return false; if (this.st !== 'pick') return true; m.lock = d[1] === 1; m.slot = Number.isInteger(d[2]) ? d[2] : -1; this.dirty = true; return true; }
    if (d[0] === 'a') { if (!Number.isInteger(d[1]) || !Number.isInteger(d[2]) || typeof d[3] !== 'string' || d[3].length > 24) return false; this.ask(m, d[1], d[2], d[3]); return true; }
    if (d[0] === 'cap') {
      if (d[1] !== 0 && d[1] !== 1) return false; if (!this.co || !this.room.radio || this.late || this.st !== 'pick') return true;
      if (d[1] && this.men.some((q) => q !== m && q.team === m.team && q.cap)) return true; m.cap = d[1] === 1; this.dirty = true; return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ 時間
  tick(dt) {
    if (this.over) return; this.t += dt; const now = this.t;
    if (this.st === 'pick') {
      for (const b of this.bots) if (b.todo && now >= b.todo[0]) this.flush(b);
      for (const t of [0, 1]) {      // 兩隊各自一個一個來
        if (now < this.nextAt[t]) continue; const b = this.bots.find((q) => q.team === t && q.smart && !q.c && !q.todo);
        if (b) { this.choose(b); this.nextAt[t] = now + NEXT; } else if (now >= this.calmAt && this.adapt(t)) this.nextAt[t] = now + NEXT;
      }
      if (this.men.every((m) => m.lock) || now >= this.until) this.out();
    } else if (now >= this.until || this.men.every((m) => m.done)) { this.finish(); return; }
    if (this.late) { const s = JSON.stringify(this.view(this.men[0]).mates); if (s !== this.sig) { this.sig = s; this.dirty = true; } }      // 場上的隊友換了人
    if (now >= this.syncAt) { this.syncAt = now + 5; this.dirty = true; }      // 隔幾秒對一次時間（單機暫停過、分頁在背後）
    if (this.dirty) { this.dirty = false; for (const m of this.men) m.sock.emit('pk', this.view(m)); }
  }
  // 選完了：還沒選好的夢魘馬上決定；晚進來、時間還沒到的人留下來自己選
  out() {
    for (const b of this.bots) if (b.todo) this.flush(b);
    for (const b of this.bots) if (!b.c) b.c = this.best(b);
    for (const t of [0, 1]) for (let i = 0; i < 9 && this.adapt(t); i++);
    for (const m of this.men.slice()) if (!m.lock && m.until > this.t + 0.5) this.part(m);
    this.st = 'out'; this.until = this.t + OUT; this.dirty = true;
    this.ev = [0, 1].map((t) => (this.co && !this.late ? this.judge(t) : 0));
  }
  // 誰來說：全部是真人 → 系統；不然先找指揮定位的，再找隊長，再來由一個夢魘（沒有就任何一個電腦）代替
  judge(t) {
    const l = this.team(t); if (!l.length || !this.men.some((m) => m.team === t)) return 0;
    const b = l.every((s) => s.loadout) ? null : l.find((s) => mainOf(this.cid(s)) === 'chief') || l.find((s) => s.cap) || l.find((s) => s.smart) || l.find((s) => !s.loadout), id = b ? this.cid(b) : '';
    return [b ? b.id : 0, id, b ? b.name : '系統', Eval.speak(id, Eval.judge(l.map((s) => CHARS.get(this.cid(s))), this.room.mode))];
  }
  part(m) {      // 從這一批分出去，變成中途加入
    this.men.splice(this.men.indexOf(m), 1); this.room.picking--; const D = new Draft(this.room, Object.assign({}, this.o, { late: true, secs: Math.max(5, m.until - this.t) })); this.room.lates.push(D); const lock = m.lock; D.add(m); m.lock = lock; if (m.moved) m.moved(D);
  }
  live() { for (const m of this.men.slice()) this.part(m); this.close(); }
  finish() {
    const men = this.men, room = this.room, S = room.sides; this.men = []; this.close();
    if (!this.late && S) S.plan = [0, 1].map((t) => this.bots.filter((b) => b.team === t).map((b) => ({ name: b.name, loadout: Bots.loadoutOf(KIT.get(b.c)) })));
    const mates = S ? null : this.bots.map((b) => ({ name: b.name, loadout: Bots.loadoutOf(KIT.get(b.c)) }));
    for (const m of men) {
      room.picking--; const res = m.enter(m, mates); if (!res) { m.sock.emit('pkgo', { ok: false, error: '房間滿了，請再試一次' }); continue; }
      if (m.cap && room.orders && m.player) room.orders.captain(m.player, 1, 0);
      m.sock.emit('pkgo', res);
    }
    if (S && !this.late) { S.sync(); S.plan = null; }
  }

  // ------------------------------------------------------------------ 送給一個人的樣子：只有他那一隊
  view(m) {
    const on = this.co && this.room.mode.id !== 'story', mates = !on ? [] : this.team(m.team).map((s) => (s.loadout ? [s.id, s.name, KIND.man, s.loadout.c, s.lock ? 1 : 0, s.say, s.sn, s.cap ? 1 : 0, 0] : [s.id, s.name, s.smart ? KIND.mare : KIND.bot, s.c, s.c && !s.todo ? 1 : 0, s.say, s.sn, 0, 0]));
    if (on && this.late) for (const p of this.room.players.values()) if (!p.zb && !p.gone && (!this.sided || p.team === m.team)) mates.push([-p.id, p.name, p.bot || p.fill ? (Levels.picks(p.lvl) ? KIND.mare : KIND.bot) : KIND.man, p.chr.id, 1, '', 0, 0, 1]);
    return { st: this.st, left: Math.max(0, Math.round((this.until - this.t) * 10) / 10), late: this.late ? 1 : 0, map: this.room.map.id, team: !on ? -1 : m.team, sided: this.sided ? 1 : 0, n: mates.length, me: m.id, lock: m.lock ? 1 : 0, wait: [this.men.filter((q) => q.lock).length, this.men.length], mates, ev: this.st === 'out' && this.ev ? this.ev[m.team] : 0 };
  }
}

// ---------------------------------------------------------------- 房間用的入口
// 這間房還在選的每一個人
function pickers(room) { let l = room.draft ? room.draft.men.slice() : []; for (const d of room.lates) l = l.concat(d.men); return l; }
// 進選角：有一批在選就一起；沒有人在場上就開新的一批；已經在打（或大家正要進場）就自己選自己的。m.draft = 他在哪一個選角裡
function open(room, m, o) {
  m.moved = (D) => { m.draft = D; };
  let D = room.draft && room.draft.st === 'pick' ? room.draft : null;
  if (!D) { const late = !!room.draft || room.size > room.picking; D = new Draft(room, Object.assign({}, o, { late })); if (late) room.lates.push(D); else room.draft = D; }
  m.draft = D; D.add(m); D.dirty = false; for (const q of D.men) if (q !== m) q.sock.emit('pk', D.view(q)); return D.view(m);
}
function tick(room, dt) { if (room.draft) room.draft.tick(dt); for (const d of room.lates.slice()) d.tick(dt); }
function live(room) { if (room.draft) room.draft.live(); }

module.exports = { Draft, open, tick, live, pickers, SECS, OUT, KIT, LOST };
