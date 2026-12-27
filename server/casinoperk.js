'use strict';
/*
 * PIXEL ARENA - 賭場的會員待遇與服務（V0.56 第 6 批；數字在 shared/gamble.js 的 RULES）
 *
 * 信用：每下注 1 籌碼得 1 點（賭桌在 server/gamble.js 結算的時候算好差額再交進來）；到門檻就升級，全場響鈴。
 *   扣信用（debit）：出千被抓、搶劫、欠債不還、誣賴別人；低於門檻當場降級。每一種扣多少在 RULES.penalty。
 * 會員卡別在胸前，所有人看得到等級；可以收起來，收起來就跟遊客一樣，什麼待遇都沒有。
 * 粉鑽只由老闆邀請：藍鑽會員這一趟淨賺夠多、而且場上沒有別的粉鑽。只在這一趟有效，全場同時最多一位。
 * 服務（站在旁邊按 F 打開選單，再選一項；每一次都重新檢查人在不在旁邊、等級夠不夠）：
 *   coat 換裝、寄放武器   bar 點酒   intel 買情報   groom 打聽馬（V0.57：不收錢的時候幫忙刷馬）、下場騎馬   vault 保管箱、雇用警衛   guard 指控、請人出去   boss 找經理私了   loan 借錢、打工、抵押（只有入口）   fence 後巷的舊貨商（V0.57：買東西走 ['h', 'buy', …]）
 * 證據：機器正在對你做局的時候把它拆開，或到監控室翻紀錄。私下找經理賠 500；當眾公開，賭場等級上升，經理從此記恨。
 *
 * 協定（瀏覽器 → 伺服器）：['m', 哪一種, 第幾項, 參數]   ['card', 1 別上／0 收起來]   ['cash', 多少] 試走用
 * 事件：['GQ', 玩家, 哪一種, 資料] 打開選單   ['GN', 玩家, 代號, 數字] 只給本人的一句話   ['GU', 玩家, 等級, 1 升／0 降] 全場都聽得到
 *       ['GP', 玩家, x, y, 賭場等級] 當眾公開   ['GK', 玩家] 老闆的邀請   ['GA', 玩家, 被指控的人, 結果] 指控   ['GF', 玩家, x, y] 服務生送飲料
 */
const C = require('../shared/casino.js');
const G = require('../shared/gamble.js');
const { RULES } = G, CHEAT = require('../shared/cheat.js').RULES;

const SAY = { soon: 1, stored: 2, back: 3, drink: 4, fast: 5, treat: 6, rank: 7, poor: 8, horse: 9, noslot: 10, slot: 11, door: 12, tip: 13, tipped: 14, boxin: 15, boxout: 16, hired: 17, noguard: 18, proof: 19, pry: 20, noproof: 21, paid: 22, grudge: 23, nocrowd: 24, rest: 25, unrest: 26, card: 27, nocard: 28, ride: 29, noride: 30, pink: 31, far: 32, expel: 33, believed: 34, doubted: 35, exposed: 36, slandered: 37, warned: 38, pardon: 39, blind: 40, robbed: 41, broke: 42, vow: 43, aside: 44, nowatch: 45, caught: 46, search: 47, ridden: 48, gone: 49, shy: 50, brush: 51, brushed: 52 };
const MENU = ['coat', 'bar', 'intel', 'groom', 'vault', 'guard', 'boss', 'loan', 'fence'];
const PUBLIC = { hall: 1, coin: 1, jack: 1, bar: 1, track: 1, dining: 1, north: 1 };

exports.SAY = SAY; exports.MENU = MENU;
exports.install = function (Casino) {
  const P = Casino.prototype;
  P.sayTo = function (p, code, n) { if (!p.gst) this.room.events.push(['GN', p.id, code, n || 0]); return true; };

  // ------------------------------------------------------------------ 等級與信用
  P.rankOf = function (s) { return s.as !== undefined && s.as !== null ? s.as : s.hid ? 0 : s.trial !== null ? s.trial : s.pink ? 11 : s.base; };
  P.rerank = function (p) { const s = p.cz, n = this.rankOf(s); if (s.lv !== n) { s.lv = n; this.ver++; } s.ver = 0; };
  P.credit = function (p, n) {
    const s = p.cz; if (s.base < 1 || n <= 0) return; s.credit += Math.round(n); s.dirty = true; s.ver = 0; const to = G.tierOf(s.credit); if (to <= s.base) return; s.base = to; if (s.trial !== null && s.trial < to) s.trial = null; this.rerank(p); this.room.events.push(['GU', p.id, to, 1]); this.save(p);
  };
  // why = cheat / rob / debt / slander；times = 扣幾倍。回傳扣了多少
  P.debit = function (p, why, times) {
    const s = p.cz, q = RULES.penalty[why]; if (!q || s.base < 1) return 0; return this.dock(p, Math.round(Math.max(q.min, s.credit * q.rate) * (times || 1)));
  };
  // 扣幾點信用（V0.57：千術的懲罰是固定的點數），不夠門檻就降級
  P.dock = function (p, k) {
    const s = p.cz; if (s.base < 1 || k <= 0) return 0; const n = Math.min(s.credit, Math.round(k)); s.credit -= n; s.dirty = true; s.ver = 0; const to = G.tierOf(s.credit); if (s.pink) { s.pink = false; }
    if (to < s.base) { s.base = to; if (s.trial !== null) s.trial = null; this.room.events.push(['GU', p.id, to, 0]); } this.rerank(p); this.save(p); return n;
  };
  // 工作人員當場抓到不守規矩的人：扣信用、降級、趕下桌、算犯規（一般千術的懲罰在 server/cheat.js 的 caught）
  P.caught = function (p, why) { this.pit.up(p); const n = this.debit(p, why || 'cheat'); this.law.crime(p, 'cheat'); this.sayTo(p, SAY.caught, n); return n; };
  P.card = function (p, on) { const s = p.cz; if (s.base < 1 && s.trial === null) return this.sayTo(p, SAY.nocard); s.hid = !on; this.rerank(p); this.sayTo(p, SAY.card, on ? 1 : 0); if (s.hid && s.seat && s.seat.t.d.lv > 0) this.pit.up(p); return true; };
  P.bell = function (p) { this.nook.heard('jackpot', p); this.room.events.push(['GE', p.id, Math.round(p.x), Math.round(p.y)]); };      // 老虎機的頭獎：整個廳都聽得到
  // NPC 看你做過的事：好的往上、壞的往下（−2 ～ 2）；第一句話看等級，之後的態度看這個
  P.mood = function (p, d) { const s = p.cz; if (!s) return; const n = Math.max(-2, Math.min(2, (s.mood || 0) + d)); if (n !== s.mood) { s.mood = n; s.ver = 0; } };
  P.net = function (s) { return s.chips + s.box - s.seed; };

  // 粉鑽：每隔一陣子看一次有沒有人夠格
  P.pinkTick = function (now) {
    if (now < (this.pinkAt || 0)) return; this.pinkAt = now + 3; let have = false; for (const p of this.room.players.values()) if (p.cz && p.cz.pink) have = true; if (have) return;
    for (const p of this.room.players.values()) { const s = p.cz; if (!s || p.zb || p.gone || s.base < G.TOP || s.asked || s.play || this.net(s) < RULES.pink.profit) continue; s.asked = now + 60; this.room.events.push(['GK', p.id]); return; }
  };

  // ------------------------------------------------------------------ 選單
  P.menu = function (p, kind, data) { this.room.events.push(['GQ', p.id, MENU.indexOf(kind), data === undefined ? 0 : data]); return true; };
  P.nearby = function (p, r, f) { const l = []; for (const q of this.room.players.values()) { if (q === p || !q.alive || q.gone || !q.cz || q.cg || C.floorAt(q.x, q.y) !== C.floorAt(p.x, p.y)) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < r && (!f || f(q))) l.push([d, q]); } return l.sort((a, b) => a[0] - b[0]).map((q) => q[1]); };
  P.guardNear = function (p, r) { let b = null, bd = r || 44; for (const g of this.law.guards) { if (!g.z.alive || g.mode === 'chase') continue; const d = Math.hypot(g.z.x - p.x, g.z.y - p.y); if (d < bd && C.floorAt(g.z.x, g.z.y) === C.floorAt(p.x, p.y)) { bd = d; b = g; } } return b; };
  // 按 F：打開哪一個選單
  P.openMenu = function (p, u) {
    const s = p.cz, lv = s.lv;
    if (u.kind === 'coat') return this.menu(p, 'coat', [s.coat ? 1 : 0, s.dg ? 1 : 0]);
    if (u.kind === 'bar') return lv < RULES.order.lv ? this.sayTo(p, SAY.rank, RULES.order.lv) : this.menu(p, 'bar');
    if (u.kind === 'intel') return lv < RULES.broker.lv ? this.sayTo(p, SAY.rank, RULES.broker.lv) : this.menu(p, 'intel');
    if (u.kind === 'groom') return this.pit.cheat.groomAway() ? this.sayTo(p, SAY.gone) : this.menu(p, 'groom', [p.chr.id === 'dullahan' && this.pit.race.phase === 'open' && !this.pit.race.jockey ? 1 : 0, this.pit.cheat.groomShy() ? 1 : 0]);
    if (u.kind === 'vault') return this.menu(p, 'vault', [s.box, lv >= RULES.box.lv ? 1 : 0]);
    if (u.kind === 'boss') return s.grudge ? this.sayTo(p, SAY.grudge) : this.menu(p, 'boss', [s.proof ? 1 : 0]);
    if (u.kind === 'fence') return this.menu(p, 'fence');
    if (u.kind === 'guard') return this.menu(p, 'guard', [this.nearby(p, RULES.slander.near).slice(0, 5).map((q) => q.id), lv >= RULES.expel.lv ? this.nearby(p, RULES.slander.near, (q) => q.cz.lv < Math.min(6, lv - 3)).slice(0, 5).map((q) => q.id) : 0]);
    return false;
  };
  P.at = function (p, kind) { if (kind === 'guard') return !!this.guardNear(p, 56); const u = C.useAt(p.x, p.y); return !!u && u.kind === kind; };
  P.pay = function (p, n) { const s = p.cz; if (s.chips < n) { this.sayTo(p, SAY.poor, n); return false; } s.chips -= n; s.ver = 0; return true; };
  P.choose = function (p, k, i, arg) {
    const s = p.cz, kind = MENU[k], now = this.room.time, R = RULES; if (!kind || !this.free(p) || s.seat || s.mach || s.jail) return false; if (!this.at(p, kind)) return this.sayTo(p, SAY.far);
    if (kind === 'coat') { if (i === 0) return this.dressUp(p); if (s.lv < R.coat.lv) return this.sayTo(p, SAY.rank, R.coat.lv); s.coat = !s.coat; if (s.coat) this.law.sheath(p); s.ver = 0; return this.sayTo(p, s.coat ? SAY.stored : SAY.back); }
    if (kind === 'bar' && i === 9) return this.nook.treat(p, arg);      // V0.58：請某個人喝一杯
    if (kind === 'bar') {
      const d = R.drinks[i]; if (!d || s.lv < R.order.lv) return false; if (d.heal && !d.treat && p.hp >= p.maxHp) return this.note(p, 13); if (!this.pay(p, d.cost)) return true;
      if (d.treat) { this.room.heal(p, d.heal); for (const q of this.nearby(p, 150)) this.room.heal(q, d.heal); this.mood(p, 1); return this.sayTo(p, SAY.treat); } if (d.speed) { s.fast = { until: now + d.last, mult: 1 + d.speed }; return this.sayTo(p, SAY.fast, d.last); } this.room.heal(p, d.heal); return this.sayTo(p, SAY.drink, d.heal);
    }
    if (kind === 'intel') {
      const d = R.intel[i]; if (!d || s.lv < R.broker.lv) return false; if (d.id === 'slots') { let t = null; for (const q of this.room.players.values()) if (q.cz && !q.cg) { if (now < (q.cz.allRig || 0)) t = [q, null]; for (const [id, m] of q.cz.slots) if (m.rig) t = [q, id]; } if (!t) return this.sayTo(p, SAY.noslot); if (!this.pay(p, d.cost)) return true; s.map = t[1]; return this.sayTo(p, SAY.slot, t[1] === null ? -1 : t[1]); }
      if (!this.pay(p, d.cost)) return true; if (d.id === 'door') { const j = this.ajar ? this.ajar.i : this.nextDoor; return this.sayTo(p, SAY.door, j); } const T = this.pit.race, w = T.hs.map((h, k2) => [G.power(h, T.form[k2]), k2]).sort((a, b) => b[0] - a[0]); this.tipOn(p, w[0][1]); return this.sayTo(p, SAY.horse, w[0][1]);
    }
    if (kind === 'groom') {
      if (i === 1) { if (this.pit.race.mount(p)) return this.sayTo(p, SAY.ride); return this.sayTo(p, SAY.noride); } if (!Number.isInteger(arg) || arg < 0 || arg > 5 || this.pit.race.phase !== 'open') return false; const T = this.pit.race; if (s.tips && s.tips.n === T.n && s.tips.m.has(arg)) return this.sayTo(p, SAY.tipped, arg); if (s.tips && s.tips.n === T.n && s.tips.m.size >= 2) return this.sayTo(p, SAY.vow); if (i === 2) { if (s.work) return true; s.work = { kind: 'brush', until: now + CHEAT.groom.brush, x: p.x, y: p.y, k: arg, n: T.n }; return this.sayTo(p, SAY.brush, CHEAT.groom.brush); } if (this.pit.cheat.groomShy()) return this.sayTo(p, SAY.shy); if (!this.pay(p, R.tip)) return true; this.tipOn(p, arg); this.pit.cheat.tipped(p); return this.sayTo(p, SAY.tip, arg * 10 + T.form[arg] + 2);
    }
    if (kind === 'vault') {
      if (i === 2) { if (s.lv < R.hire.lv) return this.sayTo(p, SAY.rank, R.hire.lv); const g = this.law.recruit(p); if (!g) return this.sayTo(p, SAY.noguard); if (!this.pay(p, R.hire.cost)) { this.law.dismiss(g); return true; } return this.sayTo(p, SAY.hired, R.hire.last); }
      if (s.lv < R.box.lv) return this.sayTo(p, SAY.rank, R.box.lv); if (i === 0) { const n = s.chips; if (!n) return true; s.box += n; s.chips = 0; s.ver = 0; return this.sayTo(p, SAY.boxin, n); } if (i === 1) { const n = s.box; if (!n) return true; s.chips += n; s.box = 0; s.ver = 0; return this.sayTo(p, SAY.boxout, n); } return false;
    }
    if (kind === 'boss') { if (!s.proof || s.grudge) return this.sayTo(p, SAY.noproof); if (s.hush) return this.sayTo(p, SAY.vow); s.proof = null; s.hush = true; s.chips += R.rig.settle; s.ver = 0; return this.sayTo(p, SAY.paid, R.rig.settle); }
    if (kind === 'loan') return this.sayTo(p, SAY.soon);
    if (kind === 'guard') { const q = this.room.byId.get(arg); if (!q || !q.cz || q === p || !q.alive || Math.hypot(q.x - p.x, q.y - p.y) > R.slander.near + 60) return this.sayTo(p, SAY.far); if (i === 1) { if (s.lv < R.expel.lv || q.cz.lv >= Math.min(6, s.lv - 3)) return false; this.law.expel(q, this.guardNear(p, 56)); return this.sayTo(p, SAY.expel); } return this.accuse(p, q); }
    return false;
  };
  P.tipOn = function (p, k) { const s = p.cz, T = this.pit.race; if (!s.tips || s.tips.n !== T.n) s.tips = { n: T.n, m: new Map() }; s.tips.m.set(k, T.form[k]); s.raceVer = 0; };
  P.dressUp = function (p) { const r = this.law.dress(p), L = this.cfg.law; return this.note(p, r === 1 ? 1 : r === 3 ? 3 : r === 4 ? 4 : 14, r === 1 ? L.dress : L.dressed); };

  // ------------------------------------------------------------------ 指控：警衛先相信等級高的人；監視器或別人作證會揭穿
  P.accuse = function (p, q) {
    const s = p.cz, t = q.cz, now = this.room.time, S = RULES.slander; if (now < (s.accAt || 0)) return this.sayTo(p, SAY.vow); s.accAt = now + 30; const real = (t.log || []).some((e) => now - e.t < S.look && (!e.v || e.v === p.id || e.k !== 'hurt')); if (real) { this.law.crime(q, 'hurt'); this.law.alertAll(q); this.room.events.push(['GA', p.id, q.id, 1]); this.mood(p, 1); return this.sayTo(p, SAY.believed); }
    if (s.lv <= t.lv) { const n = this.debit(p, 'slander'); this.mood(p, -1); return this.sayTo(p, SAY.doubted, n); }
    this.nook.lie(); this.law.crime(q, 'draw'); this.law.alertAll(q); this.room.events.push(['GA', p.id, q.id, 0]); this.sayTo(p, SAY.believed);
    // 有監視器、或有第三個人在場：過一陣子調出紀錄來，誣賴的人扣三倍
    const A = C.areaAt(p.x, p.y), seen = (A && A.id === 'jack') || this.nearby(p, S.near).some((w) => w !== q); if (seen) this.reviews.push({ by: p, on: q, at: now + S.review, hi: s.lv }); return true;
  };
  P.reviewTick = function (now) { for (let i = this.reviews.length - 1; i >= 0; i--) { const r = this.reviews[i]; if (now < r.at) continue; this.reviews.splice(i, 1); if (this.pit.gone(r.by)) continue; const n = this.debit(r.by, 'slander', RULES.slander.top); this.mood(r.by, -2); this.sayTo(r.by, SAY.exposed, n); this.room.events.push(['GA', r.by.id, r.on.id, 2]); if (!this.pit.gone(r.on)) { this.law.clear(r.on); r.on.cz.chips += r.on.cz.paidFor || 0; r.on.cz.paidFor = 0; r.on.cz.ver = 0; this.sayTo(r.on, SAY.slandered); } } };

  // ------------------------------------------------------------------ 做局的證據
  P.pry = function (p) { const s = p.cz, M = s.mach; if (!M || s.work) return false; s.work = { kind: 'pry', until: this.room.time + 4, x: p.x, y: p.y, rig: this.pit.rigged(p, M.q) }; this.law.noise(p); return this.sayTo(p, SAY.pry, 4); };
  P.search = function (p) { const s = p.cz; if (s.work) return true; s.work = { kind: 'look', until: this.room.time + 3, x: p.x, y: p.y }; return this.sayTo(p, SAY.search, 3); };
  P.workTick = function (p, s, now) {
    const w = s.work; if (!p.alive || s.held || s.jail || Math.hypot(p.x - w.x, p.y - w.y) > 6 || (w.kind === 'pry' && !s.mach)) { s.work = null; return; } if (now < w.until) return; s.work = null; if (w.kind === 'brush') { const T = this.pit.race; if (w.n !== T.n || T.phase !== 'open') return; this.tipOn(p, w.k); this.pit.cheat.tipped(p); this.sayTo(p, SAY.brushed, w.k * 10 + T.form[w.k] + 2); return; }
    let any = w.kind === 'pry' ? w.rig : false; if (w.kind === 'look') for (const q of this.room.players.values()) if (q.cz && q.cz.rigged) any = true; if (!any) { this.sayTo(p, w.kind === 'pry' ? SAY.noproof : SAY.nowatch); return; } s.proof = w.kind === 'pry' ? 1 : 2; s.ver = 0; this.sayTo(p, SAY.proof);
  };
  // 當眾公開：客人鼓譟、賭場等級上升、經理從此記恨
  P.expose = function (p) { const s = p.cz, A = C.areaAt(p.x, p.y); if (!s.proof) return this.sayTo(p, SAY.noproof); if (!A || !PUBLIC[A.id]) return this.sayTo(p, SAY.nocrowd); s.proof = null; s.grudge = 1; s.dirty = true; this.pit.level++; this.nook.heard('expose', p); this.mood(p, 1); this.ver++; this.save(p); this.room.events.push(['GP', p.id, Math.round(p.x), Math.round(p.y), this.pit.level]); return true; };

  // ------------------------------------------------------------------ 坐下休息（白金以上）：走動就停
  P.rest = function (p) { const s = p.cz; if (s.lv < RULES.rest.lv) return this.sayTo(p, SAY.rank, RULES.rest.lv); if (s.rest) { s.rest = null; return this.sayTo(p, SAY.unrest); } s.rest = { x: p.x, y: p.y, at: this.room.time + 1, a: (C.areaAt(p.x, p.y) || {}).id, talk: this.room.time + 6 }; return this.sayTo(p, SAY.rest, RULES.rest.heal); };
  P.moveOf = function (p) { const f = p.cz && p.cz.fast; return (f && this.room.time < f.until ? f.mult : 1) * this.nook.moveOf(p) * this.lounge.moveOf(p); };
  P.lifeTick = function (now) {
    for (const p of this.room.players.values()) {
      const s = p.cz; if (!s || p.cg) continue; if (s.fast && now >= s.fast.until) s.fast = null; if (s.work) this.workTick(p, s, now);
      if (s.rest) { if (!p.alive || s.held || Math.hypot(p.x - s.rest.x, p.y - s.rest.y) > 5) s.rest = null; else if (now >= s.rest.at) { s.rest.at = now + 1; if (p.hp < p.maxHp) this.room.heal(p, RULES.rest.heal); } }
      if (s.dirty && now >= (s.saveAt || 0) && !p.gst) { s.saveAt = now + RULES.save; this.save(p); }
      if (s.chips <= 0 && !s.box && !s.seat && !s.mach && !s.out && p.alive && !p.gst && !s.broke && !this.pit.race.bets.has(p)) { s.broke = true; this.nook.heard('broke', p); this.sayTo(p, SAY.broke, this.seedOf(p)); } else if (s.chips > 0) s.broke = false;
    }
    if (this.reviews.length) this.reviewTick(now); this.pinkTick(now);
  };
  // 騎在馬上：跟著馬跑
  P.riding = function (p, k, on) { const s = p.cz; s.ride = on ? { k, from: this.room.time } : null; if (!on) { const n = C.npcs.find((q) => q.name === '馬伕'); this.move(p, n.x + 24, n.y + 10, 1, null, 0); } this.ver++; };
};
