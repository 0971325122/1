'use strict';
/*
 * PIXEL ARENA V0.33 - 夢魘的大腦：線、盟約、連結隊友（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 知道的只有畫面和 HUD 上有的（server/senses.js 從封包整理出來）：
 *   look.pact  我正在盟約裡：{ id 對方, mine 是不是我連的, left 還剩幾秒, cut 還要幾秒才能剪, line, on }      自己的 HUD，即時
 *   look.ties  我連出去的線 [{ id, line, left, on }]                                              自己的 HUD，即時
 *   look.lines 畫面上看得到的別人的線 [{ o, q, line, left, pact }]                                   晚一點才看到
 *   hud.fn     預見：只有本人的封包裡有。別人的大腦摸不到（test/v33-fortuna.js 有檢查）
 * 隊友的冷卻和對手一樣，是照看過他放招推算的（track.casts），沒看到的就不知道。金線救過誰也是看到才記得（saved）。
 *
 *   pactTick   盟約開始、結束的那一刻重新選目標；被結盟的人決定要剪斷還是繼續合作
 *   partZone   快結束了：離他遠一點（或反過來貼著，結束的那一刻先出手）
 *   weave      連結隊友：金線留給殘血的，線快斷了就補
 *   tiedWaiting 被連結的人有多少大招在等（修正用）
 *   escort     沒有對手的時候跟著隊友走
 */
const CH = require('../shared/characters.js');
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, gapsOf, clearLine } = require('./mind.js');

const IN = CFG.IN, F = CH.fate, P = Mind.prototype, about = Book.about;
const REFRESH = 2.5;             // 線剩下幾秒以內就補
const HOLD = 8;                  // 手上是金線、大家都還健康：最多留著幾秒等人受傷

// ------------------------------------------------------------------ 盟約
P.pactTick = function (now) {
  const L = this.look, k = L.pact, id = k ? k.id : 0;
  if (id !== this.pactId) { if (this.pactId) this.metPact[this.pactId] = now; this.pactId = id; this.T = null; this.intent = null; this.combo = null; this.pickAt = 0; this.planAt = 0; this.cutAt = now + 0.5; }
  if (!k || k.mine || k.cut > 0 || now < this.cutAt || !this.hand.cut) return;
  this.cutAt = now + 0.4;
  if (this.betray(now, k)) { this.hand.cut(); this.stats.cuts = (this.stats.cuts || 0) + 1; }
};
// 要不要剪斷：身邊還有別的對手、或自己傷得重，就留著（有人幫忙打，每秒還回 2 滴）；
// 只剩他一個、自己又占便宜的話，走到打得到他的地方再剪
P.betray = function (now, k) {
  const q = this.look.tracks.get(k.id); if (!q || now - q.t > 0.6 || !this.turnOn(now, q)) return false;
  const m = this.look.me, d = hyp(q.x - m.x, q.y - m.y), R = this.arm.gun ? Math.min(150, this.arm.R * 0.7) : this.arm.R + 34;
  return d < R && !this.busy;
};
P.turnOn = function (now, q) {
  if (!q.alive) return false;
  for (const f of this.foes.values()) if (f.on && f.d < 330 && now - f.t.t < 2) return false;
  if (this.edgeOn(q) < 0 || this.hpf < 0.55 && q.hp / q.max > 0.35) return false;
  return true;
};
P.edgeOn = function (t) { const v = Book.of(this.look.me.c).vs[t.c && t.c.id]; return v && v.edge !== undefined ? v.edge : this.arm.dps > 18 ? 0.3 : 0; };
// 盟約裡的對方現在在哪裡、我要離他多遠：占便宜的人貼著，不占便宜的人最後三秒先走開
P.partZone = function (out, area) {
  const k = this.look.pact, q = k && this.look.tracks.get(k.id); if (!q || !q.alive || k.left > 3.2 || this.edgeOn(q) > 0.2) return;
  const z = area(out, q.x, q.y, 150); z.dps = 26; z.from = 0; z.to = 9;
};

// ------------------------------------------------------------------ 隊友
// 看得到的隊友（盟約的對方也算）；召喚物不算
P.mates = function (now) {
  const L = this.look, m = L.me, out = this.mateList; out.length = 0;
  for (const t of L.tracks.values()) {
    if (!t.alive || !t.c || t.npc || now - t.t > 0.6 || this.hostile(t)) continue;
    const o = this.mateBox[t.id] || (this.mateBox[t.id] = {}), lead = Math.min(0.3, now - t.t + CFG.DT);
    o.t = t; o.id = t.id; o.x = t.x + t.vx * lead; o.y = t.y + t.vy * lead; o.d = hyp(o.x - m.x, o.y - m.y); o.hpf = t.hp / t.max; o.tie = L.ties.find((e) => e.id === t.id) || null; out.push(o);
  }
  return out;
};
// 這個人還有多少大招在冷卻（只算看過他放的；冷卻不到 12 秒的小招不算，一招最多算 40 秒）
P.pending = function (t, now) {
  let s = 0; if (t.c && t.c.allSkills) for (const k of t.c.allSkills) if (k && !k.evolved && k.kind !== 'amend' && k.kind !== 'covenant' && k.cooldown >= 12) { const at = t.casts[k.cdUid]; if (at !== undefined) s += clamp(at + k.cooldown - now, 0, 40); }
  return s;
};
// 被連結的人裡，身邊有對手的那幾個一共有多少大招在等
P.tiedWaiting = function () {
  const L = this.look, now = L.now; let s = 0;
  for (const e of L.ties) {
    const t = L.tracks.get(e.id); if (!t || !t.alive || now - t.t > 0.6 || (L.pact && L.pact.left < 5)) continue;      // 盟約快結束了：不要幫下一個對手重置
    let near = false; for (const f of this.foes.values()) if (f.on && now - f.t.t < 1 && hyp(f.x - t.x, f.y - t.y) < 260) near = true;
    if (!near) continue;
    const big = (t.c.allSkills || []).some((k) => k && k.kind !== 'amend' && k.kind !== 'covenant' && k.cooldown >= 20 && t.casts[k.cdUid] !== undefined && t.casts[k.cdUid] + k.cooldown - now > k.cooldown * 0.7);
    s += this.pending(t, now) + (big ? 12 : 0);      // 剛放完大招（冷卻 20 秒以上的）
  }
  return s;
};
// 連結隊友。回傳 true = 這一刻的準心和攻擊鍵給它用了
P.weave = function (now) {
  const L = this.look, m = L.me, h = L.hud, K = m.c.ties; if (!K || this.busy || L.pact || !this.arm.w.thread) return false;
  for (const e of L.events) if (e[0] === 'fsv') this.saved[e[1]] = now;
  const gold = !!h.fn && h.fn[0] === F.GOLD; if (gold !== this.goldNow) { this.goldNow = gold; this.goldT = now; }
  const list = this.mates(now); if (!list.length) return false;
  const map = L.map, G = gapsOf(map), used = L.ties.filter((e) => e.left > REFRESH).length; let b = null, bs = 0;
  for (const o of list) {
    if (o.d > this.arm.R * 0.92 || o.d < 6 || !clearLine(map, G, m.x, m.y, o.x, o.y)) continue;
    const e = o.tie, fresh = !!e && e.left > REFRESH, safe = this.saved[o.id] !== undefined && now - this.saved[o.id] < K.saveLock;
    const urgent = gold && o.hpf < 0.5 && !safe && !(e && e.line === F.GOLD);
    if ((fresh || used >= K.max) && !urgent) continue;
    if (gold && !urgent && !safe && o.hpf > 0.65 && now - this.goldT < HOLD && !this.askedTie(o.id, now)) continue;      // 金線先留著，看誰會受傷
    const s = 1 + (urgent ? 2 : 0) + (gold ? 1 - o.hpf : this.pending(o.t, now) / 80) + (e ? 0.3 : 0) - o.d / 1000 + this.askedTie(o.id, now);
    if (s > bs) { bs = s; b = o; }
  }
  if (!b || now < this.atkAt - 0.25) return false;
  const fly = b.d / this.arm.speed + 0.05, x = b.x + b.t.vx * fly, y = b.y + b.t.vy * fly, a = Math.atan2(y - m.y, x - m.x);
  this.look2(a, b.d, 7); if (now >= this.atkAt - CFG.DT && this.off < Math.max(0.05, Math.atan2(7, b.d))) this.bits |= IN.FIRE;
  return true;
};
// 「給我連結」：六秒內跟我要過的優先（血最少的 1、準備開大的 0.6）。V0.38
P.askedTie = function (id, now) { const T = this.tm, q = T.ties && T.ties[id]; return Math.max(q && now - q.t < 6 ? q.w : 0, T.job && T.job.star === id ? 0.9 : 0, T.play && T.play.D.tie && T.play[T.play.D.tie] === id ? 0.95 : 0); };      // V0.49：正強的超級戰士優先連
// 沒有對手的時候：跟著最需要我的那個隊友
P.escort = function (now, pl) {
  const k = this.look.pact, w = k && !k.mine && this.look.tracks.get(k.id);
  if (w && now - w.t < 8 && this.turnOn(now, w)) { this.goTo(w.x, w.y, now); pl.id = 'escort'; pl.sprint = 0.3; return true; }      // 打算剪斷：先走到她旁邊
  if (!this.look.me.c.ties) return false; let b = null, bs = 1e9;
  for (const t of this.look.tracks.values()) { if (!t.alive || !t.c || t.npc || now - t.t > 8 || this.hostile(t)) continue; const d = hyp(t.x - this.look.me.x, t.y - this.look.me.y), s = d + t.hp / t.max * 60 - (this.look.ties.some((e) => e.id === t.id) ? 200 : 0); if (s < bs) { bs = s; b = t; } }
  if (!b) return false; const d = hyp(b.x - this.look.me.x, b.y - this.look.me.y);
  if (d < 80 && now - b.t < 0.6) { pl.id = 'escort'; pl.free = 0; pl.sprint = 0; this.path = null; return true; }
  this.goTo(b.x, b.y, now); pl.id = 'escort'; pl.sprint = d > 150 ? 1 : 0.3; return true;
};
// 有對手的時候站在哪裡：跟緊隊友，盡量讓隊友在我和對手中間
P.behind = function (f, pl, now) {
  let b = null, bs = 1e9; for (const o of this.mates(now)) { const s = o.d + o.hpf * 60 - (o.tie ? 160 : 0); if (s < bs) { bs = s; b = o; } }
  if (!b) return false;
  const map = this.look.map, m = this.look.me, e = hyp(b.x - f.x, b.y - f.y) || 1, seen = clearLine(map, gapsOf(map), m.x, m.y, b.x, b.y);
  if (b.d > 150 || !seen) { const k = 45 / e; pl.free = 0.8; pl.id = 'escort'; pl.sprint = 1; this.goTo(clamp(b.x + (b.x - f.x) * k, 12, map.PW - 12), clamp(b.y + (b.y - f.y) * k, 12, map.PH - 12), now); }
  return true;
};
// 道破會封住他哪一招（照自己的預見和推算的冷卻）：值幾分
P.sealWorth = function (f, now) {
  const c = f.t.c, want = this.look.hud.fn ? this.look.hud.fn[2] : 0, set = CH.skillsFor(c, f.arm.w.id, CH.setOfBits(c, f.t.bits)), ok = (k) => k && Mind.usable(c, k, f.t.bits, f.t.lx, f.t.skin) && this.foeCd(f, k, now) < 0.3;
  let k = ok(set[want]) ? set[want] : null; for (let i = 0; i < 3 && !k; i++) if (ok(set[i])) k = set[i];
  if (!k) return 0; const s = about(k); return Math.min(0.45, (s.dmg + s.cc * 45) / 220) + Math.min(0.12, k.cooldown / 400);
};
// 這個人是不是隊友正在打的
P.helped = function (f) { for (const o of this.mateList) if (hyp(o.x - f.x, o.y - f.y) < 200) return true; return false; };
// 這個人剛結過盟（同一個人 40 秒內不能再結），或上一次沒連成是因為他不能
P.shunned = function (id) { const t = this.metPact[id]; return t !== undefined && this.look.now - t < 40; };
