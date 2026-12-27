'use strict';
/*
 * PIXEL ARENA - 賭場的休閒樓層（V0.59）：共同的骨架、百匯餐廳、甜點店、好感、在樓上晃的夢魘
 *
 * 數字、菜單、按得到的東西在 shared/lounge.js（SPOTS 接在 shared/nook.js 後面，F／H 走同一套；server/nook.js 的 act() 看到 lu 就交給這裡）。
 *   nuo.js          桌遊室的六張桌子      lounge-play.js  撞球室、遊藝場、舞廳、放映室
 *   lounge-calm.js  旅館、浴場、圖書室、露台      lounge-far.js   畫廊、空中泳池、釣魚碼頭
 *   各檔把方法裝到 Lounge.prototype：on_<spot id>（按下去）、done_<事情>（花時間的事做完）、pick_<選單>（選了一項）、msg_<代號>（小遊戲送回來的結果）
 *
 * 自己的狀態在 p.cz.lu（fresh()），整晚有效；離場就清掉。效果（吃東西）倒下的時候清掉，換樓層、離開餐廳都還在。
 *
 * 協定（瀏覽器 → 伺服器，socket 'z'）：
 *   ['Lm', 第幾種選單, 第幾項, 參數]      ['Ln', 動作, 參數…] 桌遊室（格式在 server/nuo.js 開頭）      ['Lg', 哪一種遊戲, 分數或參數…] 小遊戲的結果      ['Ls', 對象, 盤子第幾格] 把食物分給別人
 * 協定（伺服器 → 瀏覽器）：
 *   事件 ['Lt', 玩家, 代號, 數字, 其他] 一句話（public/js/loungelines.js 的 SAY）      ['Lm', 玩家, 第幾種選單, 資料] 打開選單      ['Lb', 玩家, 幾秒, 在做什麼] 開始做一件要花時間的事（附近的人看得到）
 *        ['Lw', 哪一種（WORLD）, x, y, 玩家, 數字] 附近的人都看得到、聽得到      ['Lq', 誰（0 = 工作人員）, x, y, 台詞代號, 數字] 附近的人頭上冒出來的話      ['Lp', 玩家, 哪一種遊戲, 資料] 開始一個小遊戲      ['Lk', 玩家, 哪一張紙, 資料] 打開一張紙
 *        ['Lh', 玩家] 全場：有人戴上小丑帽      ['Lr', 玩家, x, y, 第幾層] 按了電梯的鈴      ['Lg', x, y, 第幾層] 電梯到了      ['Ln', …] 桌遊室
 *   快照 lu = 自己的（有變才送）：m 餐廳還能待幾秒、p 盤子 [哪一道…]、f 效果 [[哪一種, 幾秒]…]、e 正在吃、b 幾秒內不能再進餐廳、h 小丑帽幾秒、d 好感 [[角色, 幾格]…]、t 彩票、r [幾號房, 幾秒]、w 手上的事還要幾秒、a 坐著或躺著、s 泡在水裡
 *        lw = 大家共用的（有變才送，只送給在休閒樓層或看得到的人）：p 誰端著盤子 [[玩家, 幾樣, 哪些]…]、h 誰戴著小丑帽、c 誰戴著紙皇冠、d 八個大盤子剩幾份、x 誰身上有看得到的效果 [[玩家, 哪一種]…]、n 桌遊室每一桌 [第幾桌, 幾個人, 階段, 最上面那張, 顏色]、z 誰躺著／泡著
 *        ln = 自己那一桌 nuo（有變才送；離開送 0）      lc = 電梯（server/cab.js）
 */
const C = require('../shared/casino.js');
const L = require('../shared/lounge.js');
const N = require('../shared/nook.js');
const CFG = require('../shared/config.js');
const { spread, navOf, cellsOf } = require('./casinolaw.js');
const { RULES: R, DISHES, dishAt, FX, FXS, SPECIALS, MENUS } = L, T = C.T, { IN } = CFG, HANDS = IN.FIRE | IN.ALT | IN.THROW;

const WORLD = { scoop: 1, spill: 2, burp: 3, crumbs: 4, share: 5, gulp: 6, refill: 7, coin: 8, cake: 9, note: 10, splash: 11, steam: 12, cards: 13, cheer: 14, punch: 15, claw: 16, ball: 17, chime: 18, shush: 19, snore: 20, cast: 21, catch: 22, step: 23, door: 24, spark: 25, slam: 26, page: 27, dive: 28, corn: 29 };
const EATER = { vampire: 'raw', lich: 'ribs', dullahan: 'neck', banshee: 'sorry', skinwalker: 'chew', wendigo: 'more' };      // 每個角色吃東西的樣子（台詞在 loungelines.js）

class Lounge {
  constructor(casino) {
    this.c = casino; this.room = casino.room; this.ver = 1; this.rnd = Math.random; this.stock = DISHES.map(() => R.buffet.stock); this.gone = DISHES.map(() => 0); this.nextFill = 0; this.crew = []; this.crewAt = 0; this.meals = new Map(); this.cells = {}; this.echo = []; this.setup();
  }
  get now() { return this.room.time; }

  // ------------------------------------------------------------------ 每個人自己的
  fresh() { return { ver: 0, wver: 0, pass: 0, plate: [], fx: [], hpAdd: 0, eqRef: null, eat: null, ate: 0, swept: null, ban: 0, hat: 0, crown: 0, fond: {}, tix: 0, room: -1, roomT: 0, work: null, at: null, lie: null, soak: false, tap: 0, cool: {}, area: '', game: null, spill: 0, last: null, noise: 0, greet: 0, met: {} }; }
  st(p) { const s = this.c.stateOf(p); return s.lu || (s.lu = this.fresh()); }
  touch(p) { this.st(p).ver = 0; }
  renew(p) { this.wipe(p); const o = this.st(p), n = this.fresh(); n.hat = o.hat; n.fond = o.fond; p.cz.lu = n; this.ver++; }      // 離場再進來：小丑帽拿不下來，好感留著
  wipe(p) { this.up(p); const k = this.st(p); this.clear(p, k); k.plate = []; k.eat = k.work = k.lie = k.game = null; k.soak = false; }
  left(p) { const s = p.cz; if (!s || !s.lu) return; this.up(p); this.leftPlay(p); this.crewLeft(p); }
  parted(p) { const s = p.cz; if (s && s.lu) this.up(p); }
  downed(p) { if (p.cz && p.cz.lu) { this.wipe(p); this.ver++; this.touch(p); } }
  // 從桌上、水裡、床上起來（被抓、被搬走、倒下、有人打他）
  up(p) { const k = p.cz && p.cz.lu; if (!k) return; if (k.at) this.leaveTable(p); if (k.lie || k.eat || k.work) { k.lie = k.eat = k.work = null; this.touch(p); this.ver++; } }
  busy(p) { const k = p.cz && p.cz.lu; return !!(k && (k.at || k.game && k.game.hold)); }
  gate(p, bits) { const k = p.cz && p.cz.lu; if (!k) return bits; if (k.at || (k.game && k.game.hold)) return 0; if (k.plate.length || k.soak) bits &= ~HANDS; return bits; }

  // ------------------------------------------------------------------ 送東西給瀏覽器
  tell(p, code, n, x) { if (!p.gst && !p.cg) this.room.events.push(['Lt', p.id, code, n === undefined ? 0 : n, x === undefined ? 0 : x]); return true; }
  paper(p, id, data) { this.room.events.push(['Lk', p.id, id, data === undefined ? 0 : data]); return true; }
  menu(p, kind, data) { this.room.events.push(['Lm', p.id, MENUS.indexOf(kind), data === undefined ? 0 : data]); return true; }
  world(kind, x, y, p, n) { this.room.events.push(['Lw', WORLD[kind], Math.round(x), Math.round(y), p ? p.id : 0, n || 0]); return true; }
  // 頭上冒出一句話：p = 誰（工作人員給 null 和位置）
  speak(p, key, n, x, y) { this.room.events.push(['Lq', p ? p.id : 0, Math.round(p ? p.x : x), Math.round(p ? p.y : y), key, n || 0]); return true; }
  staff(name, key, n) { const q = C.npcs.find((o) => o.name === name); if (q) this.speak(null, key, n, q.x, q.y); }
  play(p, kind, data) { this.room.events.push(['Lp', p.id, kind, data === undefined ? 0 : data]); return true; }
  pay(p, n) { return this.c.pay(p, n); }
  give(p, n) { p.cz.chips += n; p.cz.ver = 0; }
  // 花時間的事：站著別動
  start(p, what, sec, extra) { const k = this.st(p); k.lie = null; k.work = Object.assign({ what, until: this.now + sec, x: p.x, y: p.y }, extra); this.room.events.push(['Lb', p.id, sec, what]); this.touch(p); return true; }
  cooled(k, id, sec) { if (this.now < (k.cool[id] || 0)) return false; k.cool[id] = this.now + sec; return true; }
  whoOf(p) { return p.gst ? p.gst.who : p.chr ? p.chr.id : ''; }
  people(f) { const l = []; for (const p of this.room.players.values()) if (p.alive && !p.gone && p.cz && !p.cg && (!p.zb || p.gst) && (!f || f(p))) l.push(p); return l; }
  near(p, r, f) { const F = C.floorAt(p.x, p.y); return this.people((q) => q !== p && C.floorAt(q.x, q.y) === F && Math.hypot(q.x - p.x, q.y - p.y) < r && (!f || f(q))); }

  // ------------------------------------------------------------------ 按下去
  act(p, q) { const k = this.st(p), f = this['on_' + q.id]; if (this.now < k.tap) return true; k.tap = this.now + 0.3; if (k.at || k.work) return true; return f.call(this, p, q, k) !== false; }
  handles(q) { return !!q.lu && !!this['on_' + q.id]; }
  message(p, d) {
    const s = p.cz; if (!s || !d.slice(1).every(Number.isInteger) || d.length > 7) return false; if (s.held || s.jail || s.out || !p.alive) return true; const k = this.st(p);
    if (d[0] === 'Ln') return this.cards(p, d);
    if (d[0] === 'Ls') { this.share(p, d[1], d[2]); return true; }
    if (d[0] === 'Lg') { const G = k.game; if (!G || G.kind !== d[1]) return true; const f = this['msg_' + G.id]; if (f) f.call(this, p, k, G, d.slice(2)); return true; }
    if (d[0] !== 'Lm' || d.length < 3) return false; const kind = MENUS[d[1]]; if (!kind || !this.c.free(p) || this.busy(p) || s.seat || s.mach) return true; const f = this['pick_' + kind]; if (!this.beside(p, kind)) { this.tell(p, 'far'); return true; } if (f) f.call(this, p, d[2], d[3] === undefined ? -1 : d[3], k); return true;
  }
  // 選單開著的時候人還在旁邊嗎
  beside(p, kind) { const S = { sweets: 'sweets', prize: 'prize', hotel: 'desk', service: 'service', books: 'book', cue: 'cue', film: 'reel', claw: 'claw' }[kind]; if (!S) return true; return N.SPOTS.some((q) => q.lu && q.id === S && C.floorAt(p.x, p.y) === C.floors[q.f] && N.reach(q, p.x, p.y) < q.r + 30); }

  // ================================================================== 吃了什麼：最多兩種，每種 3 分鐘；第三種會把最舊的換掉
  effect(p, id) {
    const k = this.st(p), i = FXS.indexOf(id); if (i < 0) return; const had = k.fx.find((e) => e.i === i); if (id === 'chef') { const s = L.special(this.now); if (had) had.s = s; else this.push(k, { i, s }); } else if (!had) this.push(k, { i });
    const e = k.fx.find((x) => x.i === i); e.until = this.now + R.buffet.fx; this.apply(p, k); this.touch(p); this.ver++;
  }
  push(k, e) { if (k.fx.length >= R.buffet.kinds) { k.fx.sort((a, b) => a.until - b.until); k.fx.shift(); } e.until = 0; k.fx.push(e); }
  // 效果的數字：主廚特餐看今天是哪一種
  mods(k) { return k.fx.map((e) => (FXS[e.i] === 'chef' ? SPECIALS[e.s] : FX[FXS[e.i]])); }
  apply(p, k) { if (k.eqRef && k.eqRef !== p.eq) k.hpAdd = 0; let n = 0; for (const m of this.mods(k)) n += m.hp || 0; if (n !== k.hpAdd || k.eqRef !== p.eq) { const d = n - k.hpAdd; k.hpAdd = n; k.eqRef = p.eq; if (d) { p.eq.maxHp += d; p.maxHp = Math.max(1, p.maxHp + d); p.hp = d > 0 ? Math.min(p.maxHp, p.hp + d) : Math.min(p.maxHp, p.hp); } } }
  clear(p, k) { if (!k.fx.length) return; k.fx = []; this.apply(p, k); this.touch(p); }
  sum(p, id, mul) { const k = p.cz && p.cz.lu; if (!k || !k.fx.length) return mul ? 1 : 0; let v = mul ? 1 : 0; for (const m of this.mods(k)) if (m[id]) v = mul ? v * m[id] : v + m[id]; return v; }
  nerve(p) { return this.sum(p, 'nerve'); }                                 // 咖啡：手感的寬度加多少（server/cheat.js）
  calm(p) { return this.sum(p, 'calm', true); }                              // 沙拉：疑心降得快幾倍
  seen(p) { return this.sum(p, 'seen', true) * (this.steamy(p) ? 0.5 : 1); }      // 警衛看得到多遠
  garlic(p) { const k = p.cz && p.cz.lu; return !!k && (k.fx.some((e) => FXS[e.i] === 'garlic') || k.plate.indexOf(dishAt.garlic) >= 0); }
  moveOf(p) { const k = p.cz && p.cz.lu; if (!k) return 1; let m = this.sum(p, 'speed', true); if (k.plate.length) m *= R.buffet.slow; if (k.soak) m *= R.pool.slow; if (k.fast && this.now < k.fast.until) m *= k.fast.mult; return m; }
  hatted(p) { const k = p.cz && p.cz.lu; return !!k && this.now < k.hat; }      // 小丑帽：換了裝也認得出來

  // ================================================================== 好感：每個夢魘記得你幾分（0 ～ 5）
  fondOf(p, who) { const k = p.cz && p.cz.lu; return (k && k.fond[who]) || 0; }
  like(p, who, n) { if (p.gst || !who) return; const k = this.st(p), a = k.fond[who] || 0, b = Math.max(-2, Math.min(5, a + n)); if (a === b) return; k.fond[who] = b; this.touch(p); if (n > 0) this.tell(p, 'fond', b, who); }
  // 好感夠的夢魘比較不會懷疑你、指認你（server/cheat-mind.js）
  friend(who, p) { const f = this.fondOf(p, who); return f >= 2 && this.rnd() < 0.3 + f * 0.13; }
  // 吃完一餐：同一張桌子、剛剛也在吃的人，彼此好感 +1
  mates(p, k, prop) {
    const now = this.now; let n = 0; for (const q of this.near(p, 200)) { const o = q.cz.lu; if (!o || !((o.eat && o.eat.prop === prop) || (o.last && o.last.prop === prop && now - o.last.t < 40))) continue; const key = Math.min(p.id, q.id) + '.' + Math.max(p.id, q.id); if (now < (this.meals.get(key) || 0)) continue; this.meals.set(key, now + R.mate.again); n++;
      if (q.gst) { this.like(p, q.gst.who, 1); if (this.fondOf(p, q.gst.who) >= 3 && this.rnd() < 0.7) this.whisper(p, q); } else if (p.gst) { this.like(q, p.gst.who, 1); } else { this.c.mood(p, 1); this.c.mood(q, 1); this.like(p, 'p' + q.id, 1); this.like(q, 'p' + p.id, 1); } }
    return n;
  }
  // 好感夠的夢魘會講一件真的事：哪一匹馬、哪扇員工門、哪一台機器
  whisper(p, q) { const nk = this.c.nook, l = [1, 2, 3, 4].map((i) => [i, nk.truth(i)]).filter((x) => x[1] >= 0); if (!l.length) return; const x = l[Math.floor(this.rnd() * l.length)]; this.speak(q, 'lean'); this.tell(p, 'whisper', x[0] * 10000 + x[1], q.id); }

  // ================================================================== 百匯餐廳
  on_till(p, q, k) {
    if (this.now < k.ban) return this.tell(p, 'banned', Math.ceil((k.ban - this.now) / 60)); if (this.now < k.pass) return this.tell(p, 'paid', Math.ceil((k.pass - this.now) / 60)); if (!this.pay(p, R.buffet.cost)) return true;
    k.pass = this.now + R.buffet.last; k.ate = 0; k.swept = new Set(); this.touch(p); this.staff('收銀員', 'enjoy'); return this.tell(p, 'pass', R.buffet.last / 60);
  }
  allowed(p, k) { if (this.now < k.ban) { this.tell(p, 'banned', Math.ceil((k.ban - this.now) / 60)); return false; } if (this.now >= k.pass) { this.tell(p, 'payfirst', R.buffet.cost); return false; } return true; }
  on_dish(p, q, k) {
    const i = q.arg; if (!this.allowed(p, k)) return true; if (k.plate.length >= R.buffet.plate) return this.tell(p, 'plateful', R.buffet.plate); if (this.stock[i] <= 0) return this.tell(p, 'emptydish', i); this.stock[i]--; k.plate.push(i); this.ver++; this.touch(p); this.world('scoop', p.x, p.y, p, i);
    const w = this.whoOf(p); if (w === 'vampire' && i === dishAt.steak) { this.staff('主廚', 'rawsteak'); return this.tell(p, 'raw'); } if (w === 'banshee' && i === dishAt.fish) { this.speak(p, 'sorry'); return true; } if (w === 'vampire' && i === dishAt.garlic) { k.plate.pop(); this.stock[i]++; return this.tell(p, 'nogarlic'); } return this.tell(p, 'took', i, k.plate.length);
  }
  // 溫迪戈：整盤掃光。八個大盤子都是他吃空的 → 客氣地請出去，10 分鐘內不能再進來
  on_sweep(p, q, k) { if (this.whoOf(p) !== 'wendigo') return false; if (!this.allowed(p, k)) return true; if (this.stock[q.arg] <= 0) { this.mark(p, k, q.arg); return this.tell(p, 'emptydish', q.arg); } return this.start(p, 'gulp', R.buffet.gulp, { i: q.arg }); }
  done_gulp(p, k, w) { this.stock[w.i] = 0; this.gone[w.i] = this.now + 60; this.ver++; if (!p.gst) this.room.heal(p, 12); this.world('gulp', p.x, p.y, p, w.i); if (DISHES[w.i].fx) this.effect(p, DISHES[w.i].fx); this.speak(p, 'more', w.i); this.mark(p, k, w.i); }
  mark(p, k, i) { if (!k.swept) k.swept = new Set(); k.swept.add(i); if (k.swept.size >= DISHES.length) { k.swept = null; this.showOut(p, k); } }
  showOut(p, k) {
    k.ban = this.now + R.buffet.ban; k.pass = 0; k.plate = []; k.eat = null; this.ver++; this.touch(p); this.staff('主廚', 'closed'); this.staff('收銀員', 'goodbye'); this.tell(p, 'shown', R.buffet.ban / 60); const d = C.doors.find((x) => x.id === 'buffetE').box; if (!p.gst) this.c.move(p, d.x + d.w + 34, d.y + d.h / 2, 7, null, 0);
  }
  // 坐下吃：同一張桌子的人就是同桌。吸血鬼受不了旁邊的蒜味
  on_eat(p, q, k) {
    if (k.eat) { k.eat = null; this.touch(p); this.ver++; return true; } if (!k.plate.length) return this.tell(p, 'noplate'); if (this.whoOf(p) === 'vampire' && this.stinky(p, q.prop)) return this.tell(p, 'garlicky');
    k.eat = { prop: q.prop, x: p.x, y: p.y, at: this.now + R.buffet.bite, n: k.plate.length }; this.ver++; this.touch(p); if (this.garlic(p)) this.fleeGarlic(p, q.prop); return true;
  }
  stinky(p, prop) { return this.near(p, 60, (q) => this.garlic(q)).length > 0 || this.people((q) => q !== p && q.cz.lu && q.cz.lu.eat && q.cz.lu.eat.prop === prop && this.garlic(q)).length > 0; }
  fleeGarlic(p, prop) { for (const q of this.people((o) => o !== p && o.cz.lu && o.cz.lu.eat && o.cz.lu.eat.prop === prop && this.whoOf(o) === 'vampire')) { q.cz.lu.eat = null; this.touch(q); this.ver++; this.speak(q, 'garlic'); this.tell(q, 'garlicky'); if (q.gst) this.crewMove(q.gst); } }
  eating(p, k, now) {
    const e = k.eat; if (Math.hypot(p.x - e.x, p.y - e.y) > 6) { k.eat = null; this.touch(p); this.ver++; return; } if (now < e.at) return; const i = k.plate.shift(), D = DISHES[i], w = this.whoOf(p); e.at = now + R.buffet.bite; if (i === undefined) { k.eat = null; return; } this.ver++; this.touch(p); k.ate++;
    if (D.fx) this.effect(p, D.fx); if (D.heal) this.room.heal(p, D.heal); this.world(w === 'lich' ? 'crumbs' : 'burp', p.x, p.y, p, i); if (w === 'dullahan') this.stock[i] = Math.min(R.buffet.stock, this.stock[i] + 1);      // 杜拉罕想了一下，又放回去
    const key = EATER[w]; if (key && (w !== 'vampire' || i === dishAt.steak) && (w !== 'banshee' || i === dishAt.fish)) this.speak(p, key, i); if (!p.gst) { this.tell(p, i === dishAt.chef ? 'chefate' : 'ate', i); if (this.garlic(p)) this.fleeGarlic(p, e.prop); }
    if (!k.plate.length) { k.eat = null; k.last = { prop: e.prop, t: now }; const n = this.mates(p, k, e.prop); if (n && !p.gst) this.tell(p, 'mates', n); }
  }
  on_bus(p, q, k) { if (!k.plate.length) return this.tell(p, 'bussed', 0); k.plate = []; this.ver++; this.touch(p); return this.tell(p, 'bussed', 1); }
  // 分給旁邊的人
  share(p, to, i) {
    const k = this.st(p), o = this.room.byId.get(to); if (!Number.isInteger(i) || k.plate[i] === undefined || !o || o === p || !o.cz || !o.alive || o.cg || (o.zb && !o.gst) || C.floorAt(o.x, o.y) !== C.floorAt(p.x, p.y) || Math.hypot(o.x - p.x, o.y - p.y) > 60) return void this.tell(p, 'far');
    const d = k.plate.splice(i, 1)[0], b = this.st(o); this.world('share', o.x, o.y, o, d); this.touch(p); this.ver++; if (o.gst) { this.like(p, o.gst.who, this.whoOf(o) === 'vampire' && d === dishAt.garlic ? -1 : 1); this.speak(o, this.whoOf(o) === 'vampire' && d === dishAt.garlic ? 'garlic' : 'thanks', d); return; }
    this.c.mood(p, 1); if (b.plate.length < R.buffet.plate) b.plate.push(d); else if (DISHES[d].fx) this.effect(o, DISHES[d].fx); this.touch(o); this.tell(p, 'shared', d, o.id); this.tell(o, 'given', d, p.id);
  }
  // 端著盤子衝刺撞到人：灑一樣在地上
  bump(p, k, now) {
    if (!k.plate.length || now < k.spill || !(p.bits & IN.SPRINT) || !(p.bits & 15)) return; const q = this.near(p, R.spill.r)[0]; if (!q) return; k.spill = now + R.spill.cool; const d = k.plate.pop(); this.ver++; this.touch(p); this.world('spill', (p.x + q.x) / 2, (p.y + q.y) / 2, p, d); this.tell(p, 'spilled', d, q.id); this.tell(q, 'splat', d, p.id);
    if (q.gst) { this.like(p, q.gst.who, -1); this.speak(q, 'hey', d); }
  }
  // 走進餐廳：主廚看到溫迪戈，臉就白了
  entered(p, k, id, was) {
    if (id === 'buffet') { if (this.now < k.ban && !p.gst) { this.staff('收銀員', 'notyet'); this.tell(p, 'banned', Math.ceil((k.ban - this.now) / 60)); const d = C.doors.find((x) => x.id === 'buffetE').box; this.c.move(p, d.x + d.w + 34, d.y + d.h / 2, 7, null, 0); return; } if (this.whoOf(p) === 'wendigo' && this.now > k.greet) { k.greet = this.now + 90; this.staff('主廚', 'pale'); } }
    if (was === 'buffet' && k.plate.length && !p.gst && this.cooled(k, 'take', 30)) this.tell(p, 'takeout');
    this.enteredMore(p, k, id, was);
  }

  // ================================================================== 甜點店
  on_sweets(p) { return this.menu(p, 'sweets'); }
  pick_sweets(p, i, a, k) {
    const D = R.sweets[i % 10]; if (!D) return; const box = i >= 10; if (box && (!D.gift || !this.c.nook.has)) return; if (box) { if (this.c.nook.st(p).bag.length >= N.RULES.bag) return void this.tell(p, 'bagfull'); if (this.pay(p, D.cost)) { this.c.nook.add(p, 'cake', i % 10); this.tell(p, 'boxed', i % 10); } return; }
    if (!this.pay(p, D.cost)) return; this.room.heal(p, D.heal); if (D.fast) k.fast = { until: this.now + D.last, mult: 1 + D.fast }; this.world('cake', p.x, p.y, p, i); this.tell(p, 'sweet', i, D.heal);
  }
  // 口袋裡的東西：甜點自己吃、瓶子裡的紙條打開看（server/nook.js 的 pocket）
  useItem(p, id, n) { if (id === 'cake') { const D = R.sweets[n] || R.sweets[0]; this.room.heal(p, D.heal); this.tell(p, 'sweet', n, D.heal); return true; } if (id === 'bottle') { this.c.nook.add(p, 'bottle', n); this.paper(p, 'bottle', n); return true; } return false; }
  // 櫃子裡永遠留著的那一塊
  on_saved(p) { return this.paper(p, 'cake', Math.floor(this.now / 60)); }
  on_dir(p) { return this.paper(p, 'dir'); }
  on_coin3(p, q, k) { if (!this.cooled(k, 'coin3', 1.5) || !this.pay(p, 1)) return true; const w = this.rnd() < 0.05; this.world('coin', q.x, q.y, p, w ? 1 : 0); if (w) { this.give(p, 15); return this.tell(p, 'fount', 15); } return this.tell(p, 'wish3', Math.floor(this.rnd() * 4)); }
  on_mirror2(p) { return this.tell(p, L.NOMIRROR[this.whoOf(p)] ? 'nomirror' : 'mirror'); }

  // ================================================================== 每個 tick
  tick(now) {
    this.cardsTick(now); this.playTick(now); if (this.room.tick % 3) return; const slow = this.room.tick % 15 === 0;
    for (const p of this.room.players.values()) { const s = p.cz; if (!s || p.cg || !s.lu || (p.zb && !p.gst)) continue; this.person(p, s, s.lu, now); }
    if (slow) { this.kitchen(now); this.crewTick(now); }
  }
  person(p, s, k, now) {
    if (k.hat && now >= k.hat) { k.hat = 0; this.ver++; this.touch(p); this.tell(p, 'hatoff'); } if (!p.alive || p.gone || s.out) return; if (s.held || s.jail) { if (k.at || k.eat || k.work || k.lie || k.plate.length) { this.up(p); if (k.plate.length) { k.plate = []; this.ver++; } } return; }
    if (k.eqRef && k.eqRef !== p.eq) { k.hpAdd = 0; this.apply(p, k); } const A = C.roomAt(Math.floor(p.x / T), Math.floor(p.y / T)), id = A ? A.id : k.area; if (id !== k.area) { const was = k.area; k.area = id; this.entered(p, k, id, was); }
    if (k.fx.length) { const n = k.fx.length; k.fx = k.fx.filter((e) => now < e.until); if (k.fx.length !== n) { this.apply(p, k); this.touch(p); this.ver++; this.tell(p, 'worn'); } const g = this.sum(p, 'regen'); if (g && now >= (k.regen || 0)) { k.regen = now + 1; if (p.hp < p.maxHp) this.room.heal(p, g); } if (k.fx.some((e) => FXS[e.i] === 'chef' && SPECIALS[e.s].id === 'hiccup') && now >= (k.hic || 0)) { k.hic = now + 3 + this.rnd() * 6; this.speak(p, 'hic'); } }
    if (k.work) { const w = k.work; if (Math.hypot(p.x - w.x, p.y - w.y) > 7) { k.work = null; this.room.events.push(['Lb', p.id, 0, '']); this.touch(p); } else if (now >= w.until) { k.work = null; this.touch(p); this['done_' + w.what](p, k, w); } }
    if (k.eat) this.eating(p, k, now); this.bump(p, k, now); this.calmTick(p, k, id, now); if (k.pass && now >= k.pass) { k.pass = 0; this.touch(p); if (id === 'buffet') this.tell(p, 'timeup'); }
  }
  // 廚房補菜
  kitchen(now) { if (now < this.nextFill) return; this.nextFill = now + R.buffet.refill / DISHES.length; const i = this.fillAt = ((this.fillAt || 0) + 1) % DISHES.length; if (this.stock[i] < R.buffet.stock && now >= this.gone[i]) { this.stock[i] = Math.min(R.buffet.stock, this.stock[i] + (this.stock[i] ? 1 : 4)); this.ver++; } }

  // ================================================================== 樓上的夢魘：吃飯、打牌、到處晃。只有三樓有真人的時候才在
  humansOn(f) { let n = 0; for (const p of this.room.players.values()) if (!p.zb && !p.gone && p.alive && (C.floorAt(p.x, p.y) || {}).i === f) n++; return n; }
  spot(id) { const l = this.cells[id] || (this.cells[id] = cellsOf(this.room.map, C.byId[id])); return l[Math.floor(this.rnd() * l.length)]; }
  hire(o) { const g = this.c.pit.patrons.add(o); if (!g) return null; g.lounge = { job: o.job || 'stroll', until: 0, prop: -1 }; this.crew.push(g); return g; }
  dismiss(g) { const i = this.crew.indexOf(g); if (i >= 0) this.crew.splice(i, 1); if (this.room.byId.get(g.z.id) === g.z) { this.up(g.z); this.c.pit.patrons.drop(g); } }
  crewTick(now) {
    if (!this.c.law.ready || this.c.pit.patrons.frozen) return; const here = this.humansOn(4); for (const g of this.crew.slice()) if (!g.z.alive || this.room.byId.get(g.z.id) !== g.z) this.dismiss(g); else if (!here && !g.z.cz.lu.at) this.dismiss(g);
    if (!here || now < this.crewAt) return; this.crewAt = now + 4; const idle = this.crew.filter((g) => !(g.z.cz.lu && g.z.cz.lu.at)).length; if (idle < 5) { const q = this.spot(this.rnd() < 0.6 ? 'buffet' : 'atrium'); if (q && !this.c.pit.patrons.seen(q[0], q[1], 260)) this.hire({ at: { x: q[0], y: q[1] }, lv: 1 + Math.floor(this.rnd() * 4), job: this.rnd() < 0.65 ? 'dine' : 'stroll' }); }
  }
  go(g, x, y, run) { const law = this.c.law, z = g.z, d = Math.hypot(x - z.x, y - z.y); if (!g.field || g.fx !== x || g.fy !== y) { g.field = spread(navOf(this.room.map), x, y, 400, g.field); g.fx = x; g.fy = y; } law.toward(g, g.field, { x, y }, run ? IN.SPRINT : 0, d); return d; }
  halt(g) { this.c.law.input(g, 0, g.z.aim); }
  // 換一張桌子
  crewMove(g) { if (!g.lounge) return; g.lounge.prop = -1; g.lounge.until = 0; g.goal = null; g.field = null; }
  // patrons.js 的 live() 看到 g.lounge 就交給這裡
  live(g, now) {
    const z = g.z, k = this.st(z), J = g.lounge; if (k.at) { this.halt(g); const s = k.at.t.pos[k.at.i], d = Math.hypot(s.x - z.x, s.y - z.y); if (d > 4) { if (d < 9 || now > J.until) this.c.pit.place(z, s); else this.go(g, s.x, s.y, true); } return; }
    if (k.work) { this.halt(g); return; } if (k.eat) { this.halt(g); return; }
    if (g.who === 'wendigo' && J.job === 'dine') return this.feast(g, k, J, now);
    if (J.job === 'dine') {
      if (k.plate.length >= 1 + (z.id % 3)) {               // 端著盤子去找位子：喜歡坐在有人的桌子
        if (J.prop < 0) { const l = C.props.map((o, i) => [o, i]).filter((q) => (q[0].t === 'ltable' || q[0].t === 'rtable') && !(g.who === 'vampire' && this.stinky(z, q[1]))), s = l.map((q) => [this.people((o) => !o.zb && o.cz.lu && o.cz.lu.eat && o.cz.lu.eat.prop === q[1]).length * 3 + this.rnd(), q]).sort((a, b) => b[0] - a[0])[0][1], o = s[0], side = this.rnd() < 0.5 ? -1 : 1; J.prop = s[1]; J.to = { x: o.x + (this.rnd() - 0.5) * (o.w - 20), y: o.y + side * (o.h / 2 + 9) }; J.until = now + 25; }
        if (now > J.until) { this.crewMove(g); k.plate = []; this.ver++; return; } if (this.go(g, J.to.x, J.to.y) < 9) { this.halt(g); z.aim = Math.atan2(C.props[J.prop].y - z.y, 0); k.eat = { prop: J.prop, x: z.x, y: z.y, at: now + 2 + this.rnd() * 3, n: k.plate.length }; this.ver++; J.prop = -1; J.next = now + 14; } return;
      }
      if (now < (J.next || 0)) { this.halt(g); return; } if (!J.dish) { const l = N.SPOTS.filter((q) => q.id === 'dish' && this.stock[q.arg] > 0 && !(g.who === 'vampire' && q.arg === dishAt.garlic)); if (!l.length) { this.halt(g); return; } J.dish = g.who === 'vampire' && this.stock[0] ? l[0] : l[Math.floor(this.rnd() * l.length)]; J.dx = (this.rnd() - 0.5) * 40; J.until = now + 25; }
      if (now > J.until) { J.dish = null; return; } if (this.go(g, J.dish.x + J.dx, J.dish.y + J.dish.h / 2 + 9) < 10) { this.halt(g); const i = J.dish.arg; if (this.stock[i] > 0) { this.stock[i]--; k.plate.push(i); this.ver++; this.world('scoop', z.x, z.y, z, i); if (g.who === 'banshee' && i === dishAt.fish) this.speak(z, 'sorry'); if (g.who === 'vampire' && i === 0) this.staff('主廚', 'rawsteak'); } J.dish = null; J.next = now + 1 + this.rnd(); } return;
    }
    if (!g.goal || now > g.giveUp) { const q = this.spot(['atrium', 'atrium', 'buffet', 'sweets', 'arcade', 'den'][Math.floor(this.rnd() * 6)]); if (!q) return; g.goal = { x: q[0], y: q[1] }; g.giveUp = now + 30; } if (this.go(g, g.goal.x, g.goal.y) < 14) { this.halt(g); g.goal = null; g.giveUp = 0; J.next = now + 2 + this.rnd() * 5; g.goal = { x: z.x, y: z.y }; g.giveUp = J.next; if (this.rnd() < 0.3) J.job = 'dine'; }
  }
  // 夢魘溫迪戈：從第一盤吃到最後一盤，然後被客氣地請出去
  feast(g, k, J, now) {
    if (now < k.ban) { if (!J.out) { J.out = this.spot('atrium'); J.until = now + 30; } if (now > J.until || this.go(g, J.out[0], J.out[1]) < 14) { this.dismiss(g); } return; }
    const i = J.step || 0; if (i >= DISHES.length) { this.showOut(g.z, k); return; } const q = N.SPOTS.find((s) => s.id === 'dish' && s.arg === i); if (!J.until || J.on !== i) { J.on = i; J.until = now + 25; } if (now > J.until) { J.step = i + 1; return; } if (this.go(g, q.x, q.y + q.h / 2 + 9) < 11) { this.halt(g); g.z.aim = -Math.PI / 2; this.start(g.z, 'gulp', R.buffet.gulp + 1, { i }); J.step = i + 1; }
  }
  crewLeft() {}

  // ================================================================== 送給玩家
  sees(p, e) {
    const k = e[0]; if (k === 'Lh') return true; if (k === 'Lw') return this.room.near(p, e[2], e[3], 330); if (k === 'Lq') return this.room.near(p, e[2], e[3], 300); if (k === 'Lr') return e[1] === p.id || this.room.near(p, e[2], e[3], 260); if (k === 'Lg') return this.room.near(p, e[1], e[2], 330);
    if (k === 'Lb') { if (e[1] === p.id) return true; const q = this.room.byId.get(e[1]); return !!q && this.room.near(p, q.x, q.y, 260); } if (k === 'Ln') return this.cardsSee(p, e); return e[1] === p.id;
  }
  snap(p, msg) {
    const k = this.st(p), now = this.now, r = (v) => Math.max(0, Math.round((v - now) * 10) / 10), f = Math.floor(p.y / T), up = p.cz; void f; void up;
    if (!k.ver) {
      k.ver = 1; const o = {}; if (now < k.pass) o.m = r(k.pass); if (k.plate.length) o.p = k.plate; if (k.fx.length) o.f = k.fx.map((e) => [e.i, r(e.until)]); if (k.eat) o.e = [k.eat.n - k.plate.length, k.eat.n, r(k.eat.at)]; if (now < k.ban) o.b = r(k.ban); if (now < k.hat) o.h = r(k.hat); const d = Object.keys(k.fond).filter((w) => k.fond[w]).map((w) => [w, k.fond[w]]); if (d.length) o.d = d;
      if (k.tix) o.t = k.tix; if (k.room >= 0 && now < k.roomT) o.r = [k.room, r(k.roomT)]; if (k.work) o.w = r(k.work.until); if (k.lie) o.a = k.lie.kind; if (k.soak) o.s = 1; msg.lu = o;
    }
    if (k.wver !== this.ver) {
      k.wver = this.ver; const w = { d: this.stock }, P = [], H = [], K = [], X = [], Z = []; for (const q of this.room.players.values()) { const e = q.cz && q.cz.lu; if (!e || !q.alive) continue; if (e.plate.length) P.push([q.id, e.plate, e.eat ? 1 : 0]); if (now < e.hat) H.push(q.id); if (now < e.crown) K.push(q.id); for (const x of e.fx) { const s = FXS[x.i] === 'chef' ? SPECIALS[x.s].id : FXS[x.i]; if (s === 'garlic' || s === 'glow') X.push([q.id, s === 'glow' ? 1 : 0]); } if (e.lie || e.soak) Z.push([q.id, e.lie ? 1 : 2]); }
      if (P.length) w.p = P; if (H.length) w.h = H; if (K.length) w.c = K; if (X.length) w.x = X; if (Z.length) w.z = Z; const n = this.cardsBrief(); if (n.length) w.n = n; this.snapMore(w); msg.lw = w;
    }
    this.cardsSnap(p, k, msg);
  }
}

require('./nuo.js').install(Lounge, { WORLD });
require('./lounge-play.js').install(Lounge, { WORLD });
require('./lounge-calm.js').install(Lounge, { WORLD });
require('./lounge-far.js').install(Lounge, { WORLD });
module.exports = { Lounge, WORLD };
