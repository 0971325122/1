'use strict';
/*
 * PIXEL ARENA - 賭場的出千與抓千（V0.57；招式和數字在 shared/cheat.js）
 *
 * Sleight（casino.pit.cheat）管共同的部分：手感小遊戲、疑心、破綻給誰看到、盯著誰、指認、驗牌、私下談、搜身、懲罰、工具。
 * 每一招的效果分在 cheat-card.js（牌）、cheat-dice.js（骰子）、cheat-wheel.js（輪盤）、cheat-race.js（賽馬）；夢魘怎麼出千、怎麼抓在 cheat-mind.js；專屬千術在 knack.js。
 *
 * ── 一招的流程 ─────────────────────────────────────────────
 *   begin 檢查做不做得到 → 決定這一條的節奏（zone）→ release 放開的時間 → perform：效果（失手就沒有）、熟練度、疑心、破綻。
 *   破綻：先擲一次「會不會露餡」（shared/cheat.js 的 seen）。露餡 → 盯著他的人收到真的破綻動作；沒有人盯著就隨便一個在附近的人剛好看到。
 *   沒露餡、或沒輪到的人，收到的是長得像的普通動作，或什麼都沒有。老實坐著的人也會隨機做同樣的普通動作（fidget），所以光看封包分不出誰在出千。
 *   紀錄（recs）只留在伺服器：指認、證據、私下談都查這一份。
 *
 * ── 放在哪裡 ───────────────────────────────────────────────
 *   p.cz.ch = 這個人今晚的狀態（fresh()）；p.cz.knack = { 招式 id: 熟練的點數 }，存進資料庫
 *   桌子.cx = 這張桌子被動了什麼手腳：marks 摺過的牌、fake 換過的骰子、plan 下一次發牌的安排、bribe 買通的荷官、rig 作弊輪盤、mag 磁鐵、ball 加速球
 *
 * ── 協定 ─────────────────────────────────────────────────
 *   瀏覽器 → 伺服器：['h', 動作, 參數…]
 *     'on' 第幾招 參數 參數      'off' 按了幾毫秒      'eye' 誰（0 = 不盯了）      'blame' 誰 第幾類      'check' 驗這一桌的牌、骰子或輪盤      'deal' 誰 0 要一半／1 以後聽我的
 *     'ans' 第幾個答案      'drop' 第幾格（-1 袖子裡的牌、-2 藏著的骰子）      'pass' 誰 第幾格      'buy' 第幾種      'bribe'      'late' 多少（加速球補注）      其他：專屬千術（knack.js）
 *   事件：
 *     ['GT', 收的人, 誰, x, y, 動作代碼（TELLS）, 0 很小／1 看得見／2 很大]
 *     ['GC', 本人, 代號, …]   1 做不到 [第幾招, 缺什麼]   2 開始 [第幾招, 幾秒, 最準的點, 完美半寬, 普通半寬]   3 取消 [第幾招, 缺什麼]   4 結果 [第幾招, 0 完美 1 普通 2 失手, 熟練度, 有沒有升級]   5 荷官看了你一眼
 *         6 警衛要過來搜身   7 搜身的結果 [搜到幾樣]   8 被抓到 [哪一類, 輕重, 罰金, 扣幾點信用, 沒收的賭注]   9 抓到人了 [誰, 拿到多少, 幾點信用]   10 指認錯了 [誰, 賠多少, 幾點信用]   11 被誣賴 [誰, 拿到多少]
 *         12 警衛說要有證據   13 不能指認的時候 [還要幾秒]   14 驗過了 [0 沒問題 1 抓到了, 誰]   15 這張桌子不讓你坐 [還要幾秒，0 = 整晚]   16 暗號 [誰, 第幾種]   17 有人盯著你（心理施壓）[誰, 幾秒]   18 私下談 [誰, 0／1, 幾秒, 多少]   19 談的結果 [誰, 0 沒這回事 1 給了 2 答應聽你的 3 拒絕, 多少]
 *         20 工具 [0 買了 1 丟了 2 塞給別人 3 口袋多了東西 4 被守門人搜走 5 沒空位 6 袖子裡的牌沒了, 哪一種]   21 荷官 [0 收下了 1 不肯收]   22 看到球大概落在哪 [第幾秒內, 格子…]   23 覺得不對勁   24 打聽到的 [哪一匹, 狀態]   25 消息 [0 傳開了 1 被拆穿了 2 沒有人信, 哪一匹]
 *         26 他有你的把柄 [誰]   27 骰子怪怪的（剛拿到別人動過的骰子）   28 撤注的手續費 [多少]   29 牌上的記號 [幾張]   30 藏起來的牌 [哪一張]   31 換了牌 [換掉哪一張, 換成哪一張]
 *     ['GH', x, y, 代號, …]   附近都看得到：1 荷官停了一下 [第幾桌, 誰]   2 當場抓到 [誰, 誰抓的, 哪一類, 輕重]   3 驗過了 [第幾桌, 有沒有問題]   4 指認錯了 [誰指認的, 誰]   5 搜身 [誰, 有沒有搜到]   其他：knack.js
 *   快照 ch（只送本人，有變才送）：{ s 疑心, w 幾個人盯著, b 口袋 [[哪一種, 還能用幾次]…], sl 袖子裡的牌, d 1 = 藏著骰子, m 現在用得到的招 [[第幾招, 缺什麼]…], k 每一招的等級, l 不能指認還要幾秒, o 聽我的人, u 我聽誰的, q 等著回答的事 [種類, 誰, 還有幾秒, …], v 盯著誰, t 桌邊幾秒內能驗, n 專屬千術的狀態 }
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const X = require('../shared/cheat.js'), { watched } = require('../shared/nook.js');
const { RULES: R, TRICKS, TOOLS, LACK, PLAIN, CATS } = X;

const int = (v) => Number.isInteger(v), gapOf = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const IDS = { 9: 1, 10: 1, 11: 1, 14: 2, 16: 1, 17: 1, 18: 1, 19: 1, 26: 1, 40: 1, 41: 1, 42: 1, 43: 1, 44: 1, 45: 1, 49: 1, 54: 1, 55: 1, 56: 1, 59: 1 };
const INSIDE = (p) => { const A = C.areaAt(p.x, p.y); return !!A && A.id !== 'yard' && A.id !== 'alley'; };

class Sleight {
  constructor(pit) {
    this.pit = pit; this.casino = pit.casino; this.room = pit.room; this.recs = []; this.tells = []; this.soon = []; this.dark = -10; this.stepAt = 0; this.quiet = false;      // quiet：不要小動作（測試用）
    pit.sleight = (t, out) => this.fate(t, out); for (const t of pit.tables) t.cx = this.clean();
    this.mind = new (require('./cheat-mind.js').CheatMind)(this); this.knack = new (require('./knack.js').Knacks)(this);
  }
  get rnd() { return this.pit.rnd; }
  get now() { return this.room.time; }
  clean() { return { marks: new Map(), fake: null, plan: null, bribe: null, rig: null, mag: null, ball: null, checkAt: 0, last: [], top: null, dirty: 0 }; }

  // ------------------------------------------------------------------ 每個人今晚的狀態
  st(p) { const s = p.cz; return s.ch || (s.ch = this.fresh()); }
  fresh() { return { susp: 0, at: -1e9, warned: false, warnAt: 0, bag: [], sleeve: null, die: null, mg: null, last: { t: null, k: -1, n: 0 }, signs: {}, caught: 0, bans: new Map(), eye: 0, lock: 0, owe: 0, ask: null, search: null, bet: { n: 0, t: -1e9 }, take: 0, cd: {}, fx: {}, sway: 0, fidget: 0, sent: '', sendAt: 0, tips: null, lv: null, kn: {} }; }
  // 重新進場、換人：今晚的事都忘掉（熟練度在 p.cz.knack，不在這裡）
  renew(p) { this.wipe(p); this.knack.gone(p); if (p.cz) p.cz.ch = null; }
  xp(p) { return p.cz.knack || (p.cz.knack = {}); }
  // 資料庫讀出來的熟練度：每一招取比較高的
  learn(p, t) { let o = null; try { o = typeof t === 'string' ? JSON.parse(t || '{}') : t; } catch (e) { /* 壞掉就當作沒有 */ } if (!o || typeof o !== 'object') return; const x = this.xp(p); for (const q of TRICKS) if (Number.isFinite(o[q.id])) x[q.id] = Math.max(x[q.id] || 0, Math.min(1e6, Math.floor(o[q.id]))); }
  // GH 事件傳多遠（熄燈全場都看得到）
  reach(e) { return this.knack.reach(e) || 420; }
  lv(p, id) { return X.level(this.xp(p)[id] || 0); }
  // 送給 p 的一句話；裡面有別人的編號的話，偽裝中的人換成化名（IDS：第幾格是玩家編號）
  gc(p, ...a) { if (p.gst) return false; const i = IDS[a[0]]; if (i && a[i]) { const q = this.room.byId.get(a[i]); if (q) a[i] = q === p ? q.id : this.as(q); } this.room.events.push(['GC', p.id, ...a]); return false; }
  as(q) { return q.wr ? q.wr.alias : q.id; }
  gh(x, y, ...a) { this.room.events.push(['GH', Math.round(x), Math.round(y), ...a]); }
  by(id) { let p = this.room.byId.get(id); if (!p && id >= 65536) for (const q of this.room.players.values()) if (q.wr && q.wr.alias === id) p = q; return p && !p.gone && p.cz ? p : null; }
  tableOf(p) { const s = p.cz && p.cz.seat; return s ? s.t : null; }
  after(sec, f) { this.soon.push({ at: this.now + sec, f }); }

  // ------------------------------------------------------------------ 誰看得到、誰在盯著
  sees(q, p, r) { return q !== p && q.alive && !q.gone && !!q.cz && C.floorAt(q.x, q.y) === C.floorAt(p.x, p.y) && gapOf(q, p) < (r || 200) && (C.areaAt(q.x, q.y) === C.areaAt(p.x, p.y) || this.room.map.lineOfSight(q.x, q.y, p.x, p.y)); }      // 同一區裡都看得到（賭桌會擋住子彈，但是擋不住視線）
  blind(q) { const c = q.cz.ch; return this.now < this.dark || !!c && this.knack.dazed(q); }
  // 盯著 p 的人；警衛站在旁邊看著也算
  watchers(p) {
    const l = []; for (const q of this.room.players.values()) if (q.cz && q.cz.ch && q.cz.ch.eye === p.id && this.sees(q, p, 260) && !this.blind(q)) l.push(q);
    for (const g of this.casino.law.guards) if (g.loom && g.loom.id === p.id && g.z.alive && gapOf(g.z, p) < 90 && !this.knack.dazedGuard(g)) l.push(g.z); return l;
  }
  crowd(p) { const l = []; for (const q of this.room.players.values()) if (!q.cg && this.sees(q, p) && !this.blind(q)) l.push(q); return l; }
  camera(p) { return watched(p.x, p.y, this.now); }      // V0.58：四支監視器會轉、有一支是壞的，站在死角就拍不到
  eye(p, id) { const c = this.st(p), q = id ? this.by(id) : null; c.eye = q && q !== p && gapOf(q, p) < 260 ? q.id : 0; c.sent = ''; return true; }

  // ------------------------------------------------------------------ 訊息
  act(p, d) {
    const s = p.cz, a = d[1]; if (s.held || s.jail || s.out || !p.alive || typeof a !== 'string') return false; for (let i = 2; i < d.length; i++) if (!int(d[i]) && !(Array.isArray(d[i]) && d[i].length <= 8 && d[i].every(int))) return false;
    if (a === 'on') return this.begin(p, d[2], d[3], d[4]);
    if (a === 'off') return this.release(p, d[2]);
    if (a === 'eye') return this.eye(p, d[2]);
    if (a === 'blame') return this.blame(p, d[2], d[3]);
    if (a === 'check') return this.check(p);
    if (a === 'deal') return this.deal(p, d[2], d[3]);
    if (a === 'ans') return this.answer(p, d[2]);
    if (a === 'drop') return this.drop(p, d[2]);
    if (a === 'pass') return this.pass(p, d[2], d[3]);
    if (a === 'buy') return this.buy(p, d[2]);
    if (a === 'bribe') return this.bribe(p);
    if (a === 'late') return this.late(p, d[2]);
    return this.knack.act(p, d);
  }

  // ------------------------------------------------------------------ 一招：開始、放開、結果
  // 這一招現在缺什麼（0 = 可以）
  lack(p, k, a, b) {
    const q = TRICKS[k], c = this.st(p), t = this.tableOf(p); if (!q || p.cz.lv < 1) return LACK.seat; if (q.cat !== 'race' && q.id !== 'rigwheel' && (!t || q.games.indexOf(t.g.id) < 0)) return LACK.seat;
    if (c.cd[q.id] && this.now < c.cd[q.id]) return LACK.wait; return this['can_' + q.id](p, t, a, b) || 0;
  }
  // 現在這個地方用得到哪幾招
  here(p) {
    const t = this.tableOf(p), l = []; let cat = null; if (t) cat = (q) => q.games.indexOf(t.g.id) >= 0; else { const A = C.areaAt(p.x, p.y); if (A && A.id === 'track') cat = (q) => q.cat === 'race'; else if (A && A.kind === 'staff' && A.f < 2) cat = (q) => q.id === 'rigwheel'; } if (!cat) return l;
    for (const q of TRICKS) if (cat(q)) l.push([q.i, this.lack(p, q.i)]); return l;
  }
  begin(p, k, a, b) {
    const q = TRICKS[k], c = this.st(p); if (!q || c.mg || !this.casino.free(p)) return false; if (q.arg && (!int(a) || ((q.arg === 'say' || q.arg === 'rumor' || q.arg === 'order') && !int(b)))) return false; const no = this.lack(p, k, a, b); if (no) return this.gc(p, 1, k, no);      // 要選的沒選
    if (!q.grade) return this['do_' + q.id](p, this.tableOf(p), a, b, 0) !== false;
    const z = X.zone(this.rnd, this.lv(p, q.id)), nv = this.pit.casino.lounge.nerve(p); z.g += nv; z.p += nv / 4; c.mg = { k, a, b, z, t0: this.now }; c.sent = ''; this.gc(p, 2, k, z.dur, z.at, z.p, z.g); return z;
  }
  release(p, ms) {
    const c = this.st(p), m = c.mg; if (!m) return false; if (m.kn) return this.knack.release(p, m, ms); c.mg = null; c.sent = ''; const real = this.now - m.t0; let sec = int(ms) ? ms / 1000 : real; if (Math.abs(sec - real) > R.play.slack) sec = real;      // 差太多就照伺服器量到的
    const no = this.lack(p, m.k, m.a, m.b); if (no) return this.gc(p, 3, m.k, no); return this.perform(p, m.k, m.a, m.b, X.timing(m.z, sec), this.knack.free(p));
  }
  // t：0 完美、1 普通、2 失手
  perform(p, k, a, b, t, free) {
    const q = TRICKS[k], c = this.st(p), tb = this.tableOf(p), was = this.lv(p, q.id), xp = this.xp(p), now = this.now; let r = null; if (t < 2) r = this['do_' + q.id](p, tb, a, b, t) || {};
    if (R.got[t]) { xp[q.id] = (xp[q.id] || 0) + R.got[t]; p.cz.dirty = true; } const lv = this.lv(p, q.id), up = lv > was; this.gc(p, 4, k, t, lv, up ? 1 : 0); if (free) { c.last = { t: tb, k, n: 0 }; return true; }      // free：熄燈的時候做的，不留破綻
    const w = this.watchers(p).length, again = c.last.t === (tb || q.cat) && c.last.k === k && now - c.at < 120; c.last = { t: tb || q.cat, k, n: again ? c.last.n + 1 : 0 }; c.at = now; const odd = r && r.odd || 1;
    const x = this.rnd() < X.seen(t, w, was, q.size, odd * this.knack.loose(p)); c.susp += X.gain({ grade: q.grade, t, watch: w, camera: this.camera(p) ? this.knack.lens(p) : 0, run: p.cz.run || 0, again, seen: x, mult: this.knack.soft(p) * (r && r.heat || 1) });
    this.leave(p, { k, cat: q.cat, grade: q.grade, tell: q.tell, as: q.as, size: t === 0 ? 0 : t === 1 ? 1 : 2, t: tb, seen: x }, r && r.delay); c.sent = ''; this.mind.did(p, q.id); return true;
  }
  // 留下紀錄，等動作真的看得到的時候（輪盤的球要轉完）再給別人看
  leave(p, o, delay) { const rec = Object.assign({ p, at: this.now, tellAt: this.now + (delay || 0.12), cam: this.camera(p), by: new Set(), keep: 0, keepBy: 0 }, o); this.recs.push(rec); this.tells.push(rec); return rec; }
  // 一筆紀錄的動作出現了：決定誰看到真的、誰看到長得像的
  show(rec) {
    const p = rec.src || rec.p; if (!p.alive || p.gone) return; const all = this.crowd(p).filter((q) => q !== rec.p), eyes = this.watchers(rec.p).filter((q) => !q.cg && all.indexOf(q) >= 0);      // src：動作出現在別人身上（被魅惑的人）
    let real = []; if (rec.seen) { real = eyes.length ? eyes : all.length ? [all[Math.floor(this.rnd() * all.length)]] : []; if (rec.size === 2) for (const q of all) if (real.indexOf(q) < 0 && real.length < 4) real.push(q); if (rec.loud) real = all; }
    for (const q of all) { const hit = real.indexOf(q) >= 0; if (hit) { rec.by.add(q.id); this.tell(q, p, rec.tell, rec.size); } else if (rec.as && this.rnd() < 0.5) this.tell(q, p, rec.as, this.rnd() < 0.5 ? 0 : 1); }
  }
  tell(q, p, code, size) { if (q.gst) this.mind.saw(q, p, code, size); else this.room.events.push(['GT', q.id, p.id, Math.round(p.x), Math.round(p.y), code, size]); }
  // 每個坐著的人隔一陣子做一個普通的小動作
  fidget(p, c, now) { if (!c.fidget) { c.fidget = now + 4 + this.rnd() * 20; return; } if (now < c.fidget) return; c.fidget = now + 14 + this.rnd() * 18; if (this.quiet) return; const code = PLAIN[Math.floor(this.rnd() * PLAIN.length)], size = this.rnd() < 0.5 ? 0 : 1; for (const q of this.crowd(p)) this.tell(q, p, code, size); }

  // ------------------------------------------------------------------ 疑心
  tick(now) {
    for (let i = this.tells.length - 1; i >= 0; i--) if (now >= this.tells[i].tellAt) { const r = this.tells[i]; this.tells.splice(i, 1); this.show(r); }
    for (let i = this.soon.length - 1; i >= 0; i--) if (now >= this.soon[i].at) { const e = this.soon[i]; this.soon.splice(i, 1); e.f(); }
    if (now < this.stepAt) return; const dt = Math.min(1, now - this.stepAt + 0.2); this.stepAt = now + 0.2; while (this.recs.length && now - this.recs[0].at > 90) this.recs.shift();
    for (const p of [...this.room.players.values()]) { const s = p.cz; if (!s || p.cg || p.gone) continue; const c = this.st(p); if (p.alive && !s.out) this.person(p, s, c, now, dt); }
    for (const t of this.pit.tables) this.tidy(t, now); this.race(now); this.mind.tick(now); this.knack.tick(now, dt);
  }
  person(p, s, c, now, dt) {
    if (c.mg && now > c.mg.t0 + c.mg.z.dur + R.play.slack) this.release(p, 1e6 | 0);      // 一直沒放開 = 失手
    if (s.seat || s.mach) this.fidget(p, c, now); const inn = INSIDE(p), hide = inn && (c.sleeve || c.die);
    if (inn !== c.inn) { if (inn && c.inn === false && !p.gst && c.bag.length && this.frontDoor(p) && this.rnd() < R.door) this.pat(p, c); c.inn = inn; }
    if (hide) c.susp += R.susp.hide * dt * this.knack.soft(p); else if (c.susp > 0) c.susp = Math.max(0, c.susp - R.susp.fall * dt * this.pit.casino.lounge.calm(p));
    if (c.warnAt && now - c.warnAt >= R.susp.calm) { if (c.at < c.warnAt) c.susp = Math.min(c.susp, R.susp.back); c.warnAt = 0; }
    if (c.ask && now >= c.ask.until) this.answer(p, 0, true);
    if (c.susp >= R.susp.warn && !c.warned) { c.warned = true; c.warnAt = now; if (c.susp > R.susp.full - 4) c.susp = R.susp.full - 4; const t = s.seat && s.seat.t; if (t && t.until !== Infinity) { t.until += 1.4; t.ver++; } this.gc(p, 5); this.gh(p.x, p.y, 1, t ? t.d.i : -1, p.id); }
    if (c.susp >= R.susp.full && !c.search && !s.held && !s.stars) this.send(p, c, now); if (c.search) this.escort(p, c, now); if (c.eye) { const q = this.by(c.eye); if (!q || gapOf(q, p) > 280 || !q.alive) this.eye(p, 0); }
  }
  frontDoor(p) { const d = C.doors.find((q) => q.id === 'front'), b = d.leafBox; return gapOf(p, { x: b.x + b.w / 2, y: b.y + b.h / 2 }) < 120; }
  // 守門人搜到工具：沒收、扣一點信用
  pat(p, c) { const i = Math.floor(this.rnd() * c.bag.length), q = c.bag.splice(i, 1)[0]; this.casino.dock(p, R.fine[1].credit); c.susp = Math.max(c.susp, 30); c.sent = ''; this.gc(p, 20, 4, q.k); }

  // ------------------------------------------------------------------ 搜身
  send(p, c, now) { c.search = { until: now + R.search.run, g: null, at: now }; this.gc(p, 6); this.fetch(p, c); }
  // 最近的警衛走過來
  fetch(p, c) { let b = null, bd = 1e9; for (const g of this.casino.law.guards) { if (!g.z.alive || g.mode !== 'calm' || g.boss || C.floorAt(g.z.x, g.z.y) !== C.floorAt(p.x, p.y)) continue; const d = gapOf(g.z, p); if (d < bd) { bd = d; b = g; } } if (!b || this.casino.law.frozen) return; b.mode = 'search'; b.tgt = p.id; b.since = this.now; b.field = null; this.casino.law.mood(b, 2); c.search.g = b; }
  escort(p, c, now) {
    const q = c.search, g = q.g; if (p.cz.stars || p.cz.held) { this.unsend(c); return; } if (g && g.z.alive && g.mode === 'search' && g.tgt === p.id) { if (gapOf(g.z, p) < 24) { this.frisk(p); return; } if (now < q.until + 6) { if (now >= q.until && !p.cz.seat) { this.unsend(c); c.susp = 50; this.casino.law.crime(p, 'dodge'); } return; } }
    if (!g && now - q.at > 4) { this.frisk(p); return; } if (now >= q.until) this.frisk(p);      // 沒有警衛走得過來：旁邊的工作人員動手
  }
  unsend(c) { const g = c.search && c.search.g; c.search = null; if (g && g.mode === 'search') this.casino.law.stand(g, 0.6); }
  frisk(p) {
    const c = this.st(p), t = this.tableOf(p); this.unsend(c); const n = c.bag.length + (c.sleeve ? 1 : 0) + (c.die ? 1 : 0); let rec = null, cat = n ? (c.sleeve ? 'card' : c.die ? 'dice' : TOOLS[c.bag[0].k].cat) : null, grade = 2;
    if (!n && t) { const ev = this.physical(t).find((e) => e.by === p); if (ev) { cat = ev.cat; grade = ev.grade; rec = ev; } } this.gh(p.x, p.y, 5, p.id, cat ? 1 : 0); this.gc(p, 7, n);
    if (cat) { this.caught(p, { cat, grade, t, k: rec ? rec.k : -1 }, null, { hard: true }); return true; }
    c.susp = R.search.clean; if (t) { c.bans.set(t.d.i, this.now + R.search.away); this.pit.up(p); this.gc(p, 15, R.search.away); } c.sent = ''; return false;
  }
  // 坐下之前：這張桌子還讓不讓你坐（0 = 可以、-1 = 整晚不行、其他 = 還要幾秒）
  barred(p, d) { const c = p.cz.ch, u = c && c.bans.get(d.i), f = c && c.fx && c.fx.night; if (f && this.now < f.until) return Math.ceil(f.until - this.now); if (p.wr && p.wr.skin.guard) return 30; return !u || this.now >= u ? 0 : u === Infinity ? -1 : Math.ceil(u - this.now); }

  // ------------------------------------------------------------------ 指認
  // 這張桌子上摸得到的證據
  physical(t) {
    const l = [], x = t.cx, now = this.now, id = (k) => X.byId[k]; if (!x) return l; const mine = new Set(x.marks.values()); for (const q of mine) l.push({ by: q, cat: 'card', grade: 1, k: id('crimp').i }); if (x.fake) l.push({ by: x.fake.by, cat: 'dice', grade: 2, k: id('dswap').i, soft: x.fake.kind === 'bias' });
    if (x.mag) l.push({ by: x.mag.by, cat: 'wheel', grade: 2, k: id('magnet').i }); if (x.ball) l.push({ by: x.ball.by, cat: 'wheel', grade: 2, k: id('fastball').i }); if (x.rig && now < x.rig.until) l.push({ by: x.rig.by, cat: 'wheel', grade: 3, k: id('rigwheel').i }); return l;
  }
  // q 有沒有做過這一類的事：剛剛的動作、還放在桌上的東西、藏在身上的東西。回傳紀錄或 null
  guilt(q, cat, p) {
    const now = this.now, c = q.cz.ch, w = (this.knack.slow(p) ? 3 : R.blame.window) + R.blame.slack; let best = null; for (let i = this.recs.length - 1; i >= 0; i--) { const r = this.recs[i]; if (r.p !== q || (cat && r.cat !== cat) || r.done) continue; if ((now >= r.tellAt && now - r.tellAt <= w) || (r.keepBy === p.id && now < r.keep)) { best = r; break; } } if (best) return best; if (cat === 'knack') return this.knack.running(q);
    if ((!cat || cat === 'card') && c && c.sleeve) return { p: q, cat: 'card', grade: 2, k: X.byId.palm.i, t: this.tableOf(q), by: new Set() }; if ((!cat || cat === 'dice') && c && c.die) return { p: q, cat: 'dice', grade: 2, k: X.byId.dsteal.i, t: this.tableOf(q), by: new Set() };
    for (const t of this.pit.tables) { if (gapOf(q, t.d) > 240 || C.floors[t.d.f] !== C.floorAt(q.x, q.y)) continue; const e = this.physical(t).find((x) => x.by === q && (!cat || x.cat === cat)); if (e) return { p: q, cat: e.cat, grade: e.grade, k: e.k, t, by: new Set(), thing: true }; } const o = this.owned && this.owned.by === q && (!cat || cat === 'race') ? { p: q, cat: 'race', grade: 3, k: X.byId.owner.i, t: this.pit.race, by: new Set() } : null; return o;
  }
  // 警衛要的證據：摸得到的東西、監視錄影、另一個看到的人
  proof(q, cat, p) {
    const now = this.now; for (const t of this.pit.tables) if (this.physical(t).some((e) => e.by === q && e.cat === cat)) return true; for (const r of this.recs) { if (r.p !== q || r.cat !== cat || now - r.at > R.blame.witness || now < r.tellAt) continue; if (r.cam) return true; for (const id of r.by) if (id !== p.id && this.by(id)) return true; } return false;
  }
  rank(p) { return p.cz.lv + this.knack.airs(p); }
  blame(p, id, k) {
    const q = this.by(id), c = this.st(p), now = this.now, cat = CATS[k]; if (!q || q === p || q.cg || !cat || !q.alive || C.floorAt(q.x, q.y) !== C.floorAt(p.x, p.y) || gapOf(q, p) > R.blame.near) return false; if (now < c.lock) return this.gc(p, 13, Math.ceil(c.lock - now)); if (c.owe === q.id) return this.gc(p, 26, q.id);
    const face = this.knack.facing(q); if ((this.rank(face) - p.cz.lv >= R.blame.gap || this.knack.airs(q)) && !this.proof(q, cat, p)) { c.lock = now + R.blame.ask; c.sent = ''; return this.gc(p, 12); }      // 對錯都是同一句，不能拿來試探
    const rec = this.guilt(q, cat, p); if (rec) { const v = this.knack.bearer(q); if (v && v !== p) this.caught(v, Object.assign({}, rec, { p: v, cat: rec.cat === 'knack' ? 'card' : rec.cat, grade: Math.min(2, rec.grade) }), p); else this.caught(q, rec, p); return true; }
    const n = Math.min(p.cz.chips, Math.max(R.blame.min, this.stakeOf(q))); p.cz.chips -= n; p.cz.ver = 0; q.cz.chips += n; q.cz.ver = 0; this.casino.dock(p, R.blame.wrong); c.lock = now + R.blame.lock; c.sent = ''; this.gc(p, 10, q.id, n, R.blame.wrong); this.gc(q, 11, p.id, n); this.gh(q.x, q.y, 4, p.id, q.id); this.mind.cleared(p, q); return true;
  }
  // 他這一局放了多少在桌上；剛打完的那一局也算
  stakeOf(q) {
    const t = this.tableOf(q), c = this.st(q); let n = 0; if (t) { const k = t.g.kind, s = t.seatOf(q); if (k === 'spots') { const b = t.bets.get(q); n = b ? b.total : 0; } else if (k === 'jack') n = s ? (s.hands.length ? s.hands.reduce((a, h) => a + h.bet, 0) : s.bet) : 0; else n = s && s.in ? s.paid : 0; } const b = this.pit.race.bets.get(q); if (b) n = Math.max(n, b.total);
    return n || (this.now - c.bet.t < 20 ? c.bet.n : 0);
  }
  // 沒收這一局的賭注，回傳多少
  seize(q, cat) {
    const t = this.tableOf(q), c = this.st(q); let n = 0; const B = this.pit.race; if (cat === 'race' && B.bets.has(q)) { n = B.bets.get(q).total; B.bets.delete(q); q.cz.raceVer = 0; return n; }
    if (t) { const s = t.seatOf(q), k = t.g.kind; if (k === 'spots') { const b = t.bets.get(q); if (b) { n = b.total; t.bets.delete(q); } } else if (k === 'jack' && s) { n = s.hands.length ? s.hands.reduce((a, h) => a + h.bet, 0) : s.bet; const mine = t.phase === 'play' && t.turn === s.i; s.hands = []; s.bet = 0; if (mine) t.next(); } else if (s && s.in && t.busy) { n = s.paid; t.pot = Math.max(0, t.pot - n); s.paid = 0; s.won = 0; s.credit = 0; s.out = true; s.fold = true; this.pullOut(t, s, k); } t.ver++; }
    if (!n && this.now - c.bet.t < 20) { n = Math.min(q.cz.chips, c.bet.n); q.cz.chips -= n; q.cz.ver = 0; } return n;
  }
  pullOut(t, s, k) { if (k === 'thirteen') t.play = t.play.filter((x) => x !== s); else if (k === 'bluff') { s.n = 0; s.dice = []; } else if (k === 'holdem') { if (t.phase !== 'cards' && t.inn().length <= 1) t.finish(); else if (t.phase === 'turn' && t.play[t.turn] === s) { t.turn = (t.turn + 1) % t.play.length; t.go(); } } s.in = false; if (k !== 'thirteen' && k !== 'holdem') s.in = true; }
  // 被抓到。by = 指認的人（沒有 = 搜身或驗牌）；o.hard = 證據掉在桌上，會員等級也保不了
  caught(q, rec, by, o) {
    if (rec.cat === 'knack') return this.knack.caught(q, rec, by, o); if (this.knack.cover(q, rec, by)) return true; const s = q.cz, c = this.st(q), F = R.fine[rec.grade], g = rec.grade, bet = this.seize(q, rec.cat), t = this.tableOf(q) || rec.t, thing = !!rec.thing || !!(o && o.hard) || (!!t && !!t.cx && this.physical(t).some((e) => e.by === q && e.cat === rec.cat)), fine = Math.round(s.chips * F.rate); s.chips -= fine; s.ver = 0; rec.done = true; for (const r of this.recs) if (r.p === q && r.cat === rec.cat) r.done = true;
    if (g >= 2) { c.bag = []; c.sleeve = null; c.die = null; } this.wipe(q, rec.cat); const lost = this.casino.dock(q, F.credit); c.caught++; if (t && c.caught >= R.ban) c.bans.set(t.d.i, Infinity); if (this.owned && this.owned.by === q) this.disown(); this.pit.up(q); this.unsend(c); c.susp = 20; c.take = 0; c.mg = null; c.sent = ''; this.casino.mood(q, -1);
    this.gh(q.x, q.y, 2, q.id, by ? by.id : 0, CATS.indexOf(rec.cat), g); this.gc(q, 8, CATS.indexOf(rec.cat), g, fine, lost, bet); if (c.caught >= R.ban && t) this.gc(q, 15, 0);
    if (by) { by.cz.chips += bet; by.cz.ver = 0; this.casino.credit(by, R.blame.credit); this.gc(by, 9, q.id, bet, R.blame.credit); this.casino.mood(by, 1); if (by.gst) this.mind.right(by, q); } this.knack.exposed(q);
    if (q.gst) this.mind.busted(q, F.star); else if (F.star) this.casino.law.crime(q, F.star === 1 ? 'sham' : 'scam', null, thing); return true;
  }
  // 這個人留在各張桌子上的手腳收掉（cat 不給 = 全部）
  wipe(q, cat) { for (const t of this.pit.tables) { const x = t.cx; if (!x) continue; if (!cat || cat === 'card') { for (const [k, v] of [...x.marks]) if (v === q) x.marks.delete(k); if (x.plan && x.plan.by === q) x.plan = null; } if ((!cat || cat === 'dice') && x.fake && x.fake.by === q) x.fake = null; if (!cat || cat === 'wheel') { if (x.mag && x.mag.by === q) x.mag = null; if (x.ball && x.ball.by === q) x.ball = null; if (x.rig && x.rig.by === q) x.rig = null; } if (!cat && x.bribe && x.bribe.by === q) x.bribe = null; t.ver++; } }

  // 驗牌、驗骰、驗輪盤：每一桌隔幾分鐘一次
  check(p) {
    const t = this.tableOf(p), s = p.cz; if (!t) return false; const x = t.cx, now = this.now; if (now < x.checkAt) return this.gc(p, 13, Math.ceil(x.checkAt - now)); if (s.chips < R.check.cost) return this.gc(p, 1, -1, LACK.bet); s.chips -= R.check.cost; s.ver = 0; x.checkAt = now + R.check.every; t.ver++;
    const e = this.physical(t).find((q) => !q.soft || this.rnd() < R.house.soft); this.gh(t.d.x, t.d.y, 3, t.d.i, e ? 1 : 0); if (!e) { this.gc(p, 14, 0, 0); this.mind.checked(t, null); return false; } s.chips += R.check.cost; const q = e.by; this.gc(p, 14, 1, q.id); this.mind.checked(t, q); if (this.by(q.id) === q && q !== p) this.caught(q, { cat: e.cat, grade: e.grade, t, k: e.k }, null, { hard: true }); else this.wipe(q, e.cat); return true;
  }

  // ------------------------------------------------------------------ 私下談
  deal(p, id, mode) {
    const q = this.by(id), c = this.st(p), now = this.now; if (!q || q === p || q.cg || !q.alive || gapOf(q, p) > R.blame.near || (mode !== 0 && mode !== 1)) return false; if (now < c.lock) return this.gc(p, 13, Math.ceil(c.lock - now)); const rec = this.guilt(q, null, p), d = this.st(q); if (!rec || d.ask) { c.lock = now + 8; c.sent = ''; return this.gc(p, 19, q.id, 0, 0); }
    rec.keep = now + R.deal.wait + R.deal.hold; rec.keepBy = p.id; if (this.recs.indexOf(rec) < 0) { rec.tellAt = rec.at = now; this.recs.push(rec); } const n = Math.max(R.blame.min, Math.floor(R.deal.half * Math.max(d.take, this.stakeOf(q)))); d.ask = { kind: 1, from: p, mode, n: Math.min(n, q.cz.chips), rec, until: now + R.deal.wait }; d.sent = ''; this.gc(q, 18, p.id, mode, R.deal.wait, d.ask.n); if (q.gst) this.after(1.5 + this.rnd() * 2, () => this.mind.ponder(q)); return true;
  }
  // 回答等著的事：0 拒絕、1 答應
  answer(p, n, late) {
    const c = this.st(p), a = c.ask; if (!a) return false; if (a.kind !== 1) return this.knack.answer(p, a, n, late); c.ask = null; c.sent = ''; const q = a.from; if (this.pit.gone(q)) return true; if (n !== 1) { a.rec.keep = this.now + R.deal.hold; this.gc(q, 19, p.id, 3, 0); return true; }
    a.rec.done = true; if (a.mode === 0) { const k = Math.min(a.n, p.cz.chips); p.cz.chips -= k; q.cz.chips += k; p.cz.ver = q.cz.ver = 0; c.take = 0; this.gc(q, 19, p.id, 1, k); } else { c.owe = q.id; this.st(q).sent = ''; this.gc(q, 19, p.id, 2, 0); } return true;
  }
  obeys(q, p) { return !!q.cz.ch && q.cz.ch.owe === p.id; }

  // ------------------------------------------------------------------ 工具
  has(p, id) { const c = this.st(p); return c.bag.find((q) => q.k === X.toolAt[id]) || null; }
  wear(p, id) { const c = this.st(p), q = this.has(p, id); if (!q || !TOOLS[q.k].uses) return; if (--q.n <= 0) c.bag.splice(c.bag.indexOf(q), 1); c.sent = ''; }
  give(p, k, n) { const c = this.st(p), T = TOOLS[k]; if (c.bag.length >= R.bag) return false; const q = { k, n: n || T.uses }; if (T.id === 'spare') q.cards = [0, 1, 2].map(() => 8 + Math.floor(this.rnd() * 5) + 13 * Math.floor(this.rnd() * 4)); c.bag.push(q); c.sent = ''; return q; }
  buy(p, k) { const T = TOOLS[k], s = p.cz, u = C.useAt(p.x, p.y); if (!T || !u || u.kind !== 'fence') return false; if (this.st(p).bag.length >= R.bag) return this.gc(p, 20, 5, k); if (!this.casino.pay(p, T.cost)) return true; this.give(p, k); this.gc(p, 20, 0, k); return true; }
  // 丟掉：第幾格，-1 袖子裡的牌、-2 藏著的骰子
  drop(p, i) { const c = this.st(p); let k = -1; if (i === -1 && c.sleeve) c.sleeve = null; else if (i === -2 && c.die) c.die = null; else if (c.bag[i]) k = c.bag.splice(i, 1)[0].k; else return false; c.sent = ''; this.gc(p, 20, k < 0 ? 6 : 1, k); this.gh(p.x, p.y, 6, p.id, k); return true; }
  // 塞給旁邊的人：多半不會被發現
  pass(p, id, i) { const q = this.by(id), c = this.st(p), T = c.bag[i]; if (!q || q === p || !T || q.cg || gapOf(q, p) > 70 || !q.alive) return false; if (!this.give(q, T.k, T.n)) return this.gc(p, 20, 5, T.k); c.bag.splice(i, 1); c.sent = ''; this.gc(p, 20, 2, T.k); this.after(4, () => { if (!this.pit.gone(q)) this.gc(q, 20, 3, T.k); }); if (this.rnd() < 0.25) this.tell(q, p, 3, 1); return true; }
  // 買通荷官：幾分鐘內算你有發牌權；也才能動輪盤
  bribe(p) {
    const t = this.tableOf(p), x = t && t.cx; if (!t || x.bribe && this.now < x.bribe.until || !(t.g.kind === 'jack' || t.g.kind === 'thirteen' || t.g.kind === 'holdem' || t.g.wheel)) return false; const n = Math.max(R.bribe.min, t.min * R.bribe.cost); if (!this.casino.pay(p, n)) return true;
    if (this.rnd() < R.bribe.no) { p.cz.chips += n; p.cz.ver = 0; const c = this.st(p); c.susp += 15; c.sent = ''; return this.gc(p, 21, 1); } x.bribe = { by: p, until: this.now + R.bribe.last }; this.st(p).sent = ''; t.ver++; this.gc(p, 21, 0, R.bribe.last); return true;
  }
  bribed(p, t) { const b = t.cx.bribe; return !!b && b.by === p && this.now < b.until; }

  // ------------------------------------------------------------------ 賭桌叫的
  // 一局結束（pit.settle）：記住押了多少、最近贏了多少
  settled(p, paid, net) { const c = this.st(p); if (paid > 0) c.bet = { n: paid, t: this.now }; if (this.now - c.at < 60) c.take = Math.max(0, c.take + net); this.knack.settled(p, paid, net); }
  // 有人離開座位：留在桌上的骰子換不回來了
  left(p, t) { const c = this.st(p); if (t.cx.fake && t.cx.fake.by === p) t.cx.fake.left = true; if (t.cx.plan && t.cx.plan.by === p) t.cx.plan = null; if (c.die && c.die.t === t) c.die = null; c.mg = null; c.sent = ''; }
  // 桌子沒人了就換新的牌、骰子
  tidy(t, now) { const x = t.cx; if (x.rig && now >= x.rig.until) { x.rig = null; t.ver++; } if (x.bribe && now >= x.bribe.until) x.bribe = null; if (t.people || t.g.kind === 'race') { x.dirty = 0; return; } if (!x.marks.size && !x.fake) return; if (!x.dirty) x.dirty = now + 25; else if (now >= x.dirty) { x.marks.clear(); if (x.fake) this.found(t, null); x.fake = null; x.dirty = 0; } }
  // 出千的結果都從這裡經過：桌子抽出來的結果 → 動過手腳的結果
  fate(t, out) { if (!t.g) return out; const k = t.g.kind; if (k === 'spots') { const o = t.g.dice ? this.houseDice(t, out) : t.g.wheel ? this.wheel(t, out) : out; return this.knack.pacts.length ? this.knack.blessed(t, o) : o; } if (k === 'chain') return this.chainDice(t, out); if (k === 'last') return this.lastDice(t, out); if (k === 'race') return out; return out; }

  // ------------------------------------------------------------------ 送給本人的狀態
  snap(p, msg) {
    const c = p.cz.ch, now = this.now; if (!c || p.gst || now < c.sendAt) return; c.sendAt = now + 0.15; const o = { s: Math.min(100, Math.round(c.susp)), w: this.watchers(p).length }, t = this.tableOf(p); if (c.bag.length) o.b = c.bag.map((q) => [q.k, q.n]); if (c.sleeve) o.sl = c.sleeve.c; if (c.die) o.d = 1; const m = this.here(p); if (m.length) o.m = m;
    const kn = TRICKS.map((q) => this.lv(p, q.id)); if (kn.some((n) => n)) o.k = kn; if (now < c.lock) o.l = Math.ceil(c.lock - now); if (c.owe) o.u = c.owe; const mine = []; for (const q of this.room.players.values()) if (q.cz && q.cz.ch && q.cz.ch.owe === p.id) mine.push(q.id); if (mine.length) o.o = mine; if (c.eye) o.v = c.eye; if (c.search) o.f = 1;
    if (c.ask) o.q = c.ask.kind === 1 ? [1, this.as(c.ask.from), Math.max(0, Math.ceil(c.ask.until - now)), c.ask.mode, c.ask.n] : this.knack.asking(c.ask, now); if (t) { if (now < t.cx.checkAt) o.t = Math.ceil(t.cx.checkAt - now); if (this.bribed(p, t)) o.r = Math.ceil(t.cx.bribe.until - now); else if (t.g.kind === 'jack' || t.g.kind === 'thirteen' || t.g.kind === 'holdem' || t.g.wheel) o.r = -Math.max(R.bribe.min, t.min * R.bribe.cost); if (t.cx.fake && t.cx.fake.by === p) o.fk = 1; } const n = this.knack.snap(p, now); if (n) o.n = n;
    const s = JSON.stringify(o); if (s === c.sent) return; c.sent = s; msg.ch = o;
  }
}
Object.assign(module.exports, { Sleight, INSIDE, gapOf });
require('./cheat-card.js').install(Sleight); require('./cheat-dice.js').install(Sleight); require('./cheat-wheel.js').install(Sleight); require('./cheat-race.js').install(Sleight);
void G;
