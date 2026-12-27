'use strict';
/*
 * PIXEL ARENA - 其他樓層新增的地方（V0.59）：二樓畫廊、頂樓空中泳池、地下室釣魚碼頭。裝到 Lounge.prototype（server/lounge.js 開頭有說明）；數字在 shared/lounge.js 的 RULES。
 *
 * 畫廊：十幅畫、三座雕像，有幾幅會跟著現在的賭場變。
 * 空中泳池：下水游泳（走得慢、每秒回 2），躺椅、吧台、往下看外場。
 * 釣魚：拋竿 → 伺服器決定幾秒後上鉤（瀏覽器在那一刻才知道）→ 1.3 秒內提竿 → 拉扯幾秒 → 釣到什麼。魚可以送人、賣給碼頭的店。
 *   事件 ['Lp', 玩家, 'fish', [階段 1 拋出去 2 上鉤了 3 拉扯（種子、幾秒）4 結束, …]]；瀏覽器送 ['Lg', 7, 1 提竿] 和 ['Lg', 7, 2, 撐住了幾成（0～100）]
 */
const C = require('../shared/casino.js');
const L = require('../shared/lounge.js');
const N = require('../shared/nook.js');
const { RULES: R } = L;
// 釣得到的東西：名稱、多重（公克）、機會、一公斤賣多少
const CATCH = [{ name: '盲眼的小魚', w: [80, 300], p: 34, v: 16 }, { name: '銀背魚', w: [300, 1200], p: 26, v: 14 }, { name: '黑鰭', w: [900, 3200], p: 14, v: 13 }, { name: '會發光的鰻魚', w: [600, 2400], p: 8, v: 26 }, { name: '一隻左腳的靴子', p: 7 }, { name: '泡爛的賭票', p: 5 }, { name: '舊硬幣', p: 3 }, { name: '瓶子裡的紙條', p: 3 }];
exports.CATCH = CATCH;
exports.install = function (Lounge) {
  const P = Lounge.prototype;
  // ================================================================== 畫廊
  P.on_paint = function (p, q, k) { const n = q.arg, out = this.people().filter((o) => !o.gst); k.met['p' + n] = (k.met['p' + n] || 0) + 1; this.world('note', p.x, p.y, p, n); return this.paper(p, 'paint', [n, k.met['p' + n], n === 3 ? out.length : n === 6 ? p.id : n === 8 ? Math.round(this.c.nook.gloom * 3) : 0, L.NOMIRROR[this.whoOf(p)] ? 1 : 0]); };
  P.on_bust = function (p, q) { return this.tell(p, 'bust', q.arg); };

  // ================================================================== 空中泳池
  P.on_lounger = function (p, q, k) { if (k.lie) { k.lie = null; this.touch(p); this.ver++; return true; } k.lie = { kind: 5, x: p.x, y: p.y, at: this.now + 1, heal: 3 }; this.touch(p); this.ver++; return this.tell(p, 'lounger'); };
  P.on_poolbar = function (p, q, k) { if (!this.pay(p, 20)) return true; this.room.heal(p, 30); k.fast = { until: this.now + 60, mult: 1.05 }; this.world('cake', p.x, p.y, p, 9); return this.tell(p, 'pooldrink', 30); };
  P.on_rim = function (p) { let n = 0; for (const o of this.people()) if ((C.areaAt(o.x, o.y) || {}).id === 'yard') n++; return this.paper(p, 'rim', n); };

  // ================================================================== 釣魚碼頭
  P.on_fish = function (p, q, k) {
    if (k.plate.length) return this.tell(p, 'handsfull'); if (!this.pay(p, R.fish.cost)) return true; const w = R.fish.wait; k.game = { id: 'fish', kind: 7, at: this.now, hold: true, phase: 1, bite: this.now + w[0] + this.rnd() * (w[1] - w[0]), x: q.x, y: q.y, fake: this.now + 2 + this.rnd() * 3 }; this.ver++; this.world('cast', q.x, q.y + 46, p, 0); return this.play(p, 'fish', [1]);
  };
  P.msg_fish = function (p, k, G, d) {
    const now = this.now; if (d[0] === 0) { this.endGame(p); return void this.play(p, 'fish', [4]); }
    if (d[0] === 1) { if (G.phase === 1) { this.endGame(p); this.play(p, 'fish', [4]); return void this.tell(p, 'tooearly'); } if (G.phase !== 2 || now > G.bite + R.fish.bite + 0.35) return; G.phase = 3; G.t0 = now; G.what = this.hook(); G.sec = CATCH[G.what].w ? 4 + Math.min(5, G.what * 1.4) : 3; return void this.play(p, 'fish', [3, Math.floor(this.rnd() * 1e6), Math.round(G.sec * 10) / 10]); }
    if (d[0] !== 2 || G.phase !== 3) return; const ok = d[1] >= 55 && d[1] <= 100 && now - G.t0 >= G.sec - 0.6; this.endGame(p); this.play(p, 'fish', [4]); if (!ok) return void this.tell(p, G.what >= 2 && G.what < 4 ? 'snapped' : 'slipped'); this.land(p, k, G);
  };
  P.hook = function () { let r = this.rnd() * CATCH.reduce((a, q) => a + q.p, 0); for (let i = 0; i < CATCH.length; i++) { r -= CATCH[i].p; if (r <= 0) return i; } return 0; };
  P.land = function (p, k, G) {
    const i = G.what, D = CATCH[i], nk = this.c.nook, S = nk.st(p); this.world('catch', p.x, p.y, p, i); if (this.whoOf(p) === 'banshee' && D.w) this.speak(p, 'sorry'); if (i === 4) return void this.tell(p, 'boot'); if (i === 5) { if (nk.add(p, 'ticket', 5 + Math.floor(this.rnd() * 20))) this.tell(p, 'wetticket'); return; } if (i === 6) { S.oc++; nk.dirty(p); return void this.tell(p, 'coinup'); } if (i === 7) { if (nk.add(p, 'bottle', Math.floor(this.rnd() * 3))) this.tell(p, 'bottle'); return; }
    const g = Math.round(D.w[0] + this.rnd() * this.rnd() * (D.w[1] - D.w[0])), best = !k.big || g > k.big; if (best) k.big = g; if (!nk.add(p, 'catch', i * 100000 + g)) return void this.tell(p, 'letgo', i, g); this.tell(p, best ? 'bigfish' : 'fished', i, g);
  };
  // 賣魚：口袋裡的魚一次全賣
  P.on_bait = function (p) { const nk = this.c.nook; let n = 0, m = 0, q; while ((q = nk.take(p, 'catch'))) { const D = CATCH[Math.floor(q[1] / 100000)]; n++; m += Math.max(2, Math.round((q[1] % 100000) / 1000 * D.v)); } if (!n) return this.tell(p, 'bait'); this.give(p, m); return this.tell(p, 'soldfish', n, m); };
  P.on_rack8 = function (p) { return this.tell(p, 'rack8', Math.floor(this.rnd() * 3)); }; P.on_dark = function (p) { return this.paper(p, 'lake', Math.floor(this.now / 40) % 4); };

  P.enteredFar = function () {};
  P.farTick = function (p, k, id, now) {
    const G = k.game; if (!G || G.id !== 'fish') return; if (G.phase === 1 && now >= G.fake && now < G.bite - 1.5) { G.fake = now + 2 + this.rnd() * 4; this.play(p, 'fish', [5]); }      // 浮標動了一下：假的
    if (G.phase === 1 && now >= G.bite) { G.phase = 2; this.play(p, 'fish', [2]); this.world('splash', G.x, G.y + 46, p, 2); } else if (G.phase === 2 && now > G.bite + R.fish.bite + 0.4) { this.endGame(p); this.play(p, 'fish', [4]); this.tell(p, 'gotaway'); }
  };
  // 大家共用的快照：遊藝場的紀錄、舞廳多熱鬧、蒸氣還有幾秒
  P.snapMore = function (w) { if (this.best.some((n) => n)) w.b = this.best; if (this.fever) w.v = this.fever; if (this.now < this.stone) w.s = Math.round(this.stone - this.now); const o = this.cues.filter((t) => t.phase !== 'idle').map((t) => t.i); if (o.length) w.q = o; };
  void N;
};
