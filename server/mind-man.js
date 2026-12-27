'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的大腦：真人（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 同一隊的真人（watchMen）：不一定照自己角色的定位打。看他打起來的時候站在哪裡、從哪一邊進場、都在打誰，
 *   跟角色的定位差很多、而且連續 SURE 秒都這樣，分工就照他實際的打法算（mind-role.js 的 crewL[].main；角色原本的定位留在 card）。打法變了就跟著改。
 *   只看畫面上看得到的，隔著牆、離太遠的時候不算。
 *   hisTurn  他先動手了：他正在打的人大家跟上；他放了某一套戰術的第一招，後面的人不用問就接（mind-play.js 的 joinMan）
 *
 * 對手（habitOf）：每個對手都記，真人的更看重記下來的習慣、少用固定的對戰資料去猜（mind-act.js 的 vs.edge、mind-chain.js 的 study）。
 *   chase 他離開隊友追出來的習慣有多重（0 ~ 1）。引開、釣魚、假跑用得到。不會因為他是真人就特別去打他：挑目標的地方完全不看 human()
 *
 * this.tm.men[編號] = { n 看了幾次, deep 比我們其他人前面多少 px, side 偏到旁邊多少, gap 離最近的敵人多遠（都是慢慢平均的）, main 實際的打法（'' = 照角色）, want, since, hit: { 定位: 打了幾下 } }
 * this.tm.hab[編號] = { chase, n }
 */
const Roles = require('../shared/roles.js');
const { Mind, hyp } = require('./mind.js');

const P = Mind.prototype;
const SLOW = 0.08;              // 慢慢平均：一次大約 0.3 秒，所以看的是最近四秒左右
const LOOK = 14;                // 至少看過幾次（四秒的架）才下判斷
const SURE = 4;                 // 連續幾秒都這樣才改
const FRONT = { tank: 1, raid: 1, scout: 1 };
const BOT = /^電腦·/;

P.startMen = function (T, fresh) { if (!T.men || fresh) { T.men = {}; T.hab = {}; T.habAt = 0; } };
// 名字看得出來是不是電腦（記分板、頭上的名字，真人也看得到）
P.human = function (id) { const r = this.look.roster[id]; return !!r && !r.npc && !r.owner && !BOT.test(r.name || ''); };

// ------------------------------------------------------------------ 同一隊的真人
P.watchMen = function (now, all) {
  const T = this.tm, L = this.near.filter((g) => g.seen && (!g.t.npc || g.t.c.boss)); if (!L.length || !this.engaged(now)) return;
  let ex = 0, ey = 0; for (const g of L) { ex += g.x; ey += g.y; } ex /= L.length; ey /= L.length;
  for (const o of all) {
    if (!o.man || !o.alive || o.t < now - 0.6) continue; let x = 0, y = 0, n = 0; for (const q of all) if (q !== o && q.alive && !q.man && q.t > now - 1 && hyp(q.x - ex, q.y - ey) < 340) { x += q.x; y += q.y; n++; }
    if (!n || hyp(o.x - ex, o.y - ey) > 340) continue; x /= n; y /= n; const dx = ex - x, dy = ey - y, e = hyp(dx, dy); if (e < 24) continue;
    const q = T.men[o.id] || (T.men[o.id] = { n: 0, deep: 0, side: 0, gap: 120, main: '', want: '', since: now, hit: {} }), ux = dx / e, uy = dy / e, k = q.n < 6 ? 0.3 : SLOW; let gap = 400; for (const g of L) gap = Math.min(gap, hyp(g.x - o.x, g.y - o.y));
    const deep = (o.x - x) * ux + (o.y - y) * uy, side = Math.abs((o.x - x) * uy - (o.y - y) * ux); q.n++; q.deep += (deep - q.deep) * k; q.side += (side - q.side) * k; q.gap += (gap - q.gap) * k;
    if (q.n < LOOK) continue; const w = this.styleOf(o, q); if (w !== q.want) { q.want = w; q.since = now; } else if (q.main !== w && now - q.since > SURE) { q.main = w; if (this.hand.style) this.hand.style(o.id, w); }
  }
};
/*
 * 他實際上像哪一種。跟角色的定位差不多的就回傳 ''（照角色）：前排的人站在後面打、後排的人衝到最前面、坦克老是從旁邊繞，才算不一樣
 */
P.styleOf = function (o, q) {
  const card = o.card, front = !!FRONT[card], shoot = this.shooter(o.c), tough = o.max >= 130 || !!o.c.resist;
  if (front) { if (q.gap > 150 && q.deep < -15) return shoot ? 'carry' : 'support'; if (card === 'tank' && q.side > 95 && q.gap < 120) return 'raid'; if (card !== 'tank' && tough && q.deep > 35 && q.side < 45 && q.gap < 70) return 'tank'; return ''; }
  if (q.gap < 72 && q.deep > 22) return tough ? 'tank' : 'raid'; if (card === 'support' && q.gap < 90 && q.deep > 0) return 'carry'; return '';
};
P.manHits = function (vic, by, now) {      // 他打到人了（roleHit 叫）
  const T = this.tm, q = T.men[by], f = this.foes.get(vic); if (!f) return; if (q) { const r = this.roleOf(f.t); q.hit[r] = (q.hit[r] || 0) + 1; } T.led = { by, who: vic, t: now };
};
// 他正在打的人：跟上去（分數不大，搆得到才算）
P.hisTurn = function (f, now) { const q = this.tm.led; return q && q.who === f.id && now - q.t < 1.6 ? 1 : 0; };
// 他平常都在打哪一種人（打得夠多下才說得準）
P.manLikes = function (id) { const q = this.tm.men[id]; if (!q) return ''; let b = '', n = 0, all = 0; for (const k in q.hit) { all += q.hit[k]; if (q.hit[k] > n) { n = q.hit[k]; b = k; } } return all >= 8 && n > all * 0.5 ? b : ''; };

// ------------------------------------------------------------------ 對手的習慣
// 離開自己人追出來的時候記一次「追」，明明可以追卻留在原地記一次「不追」
P.watchHabits = function (now) {
  const T = this.tm; if (now < T.habAt) return; T.habAt = now + 0.5; const L = this.near.filter((g) => g.seen && !g.t.npc); if (L.length < 2) return;
  for (const g of L) {
    let e = 1e9, mate = 1e9; for (const h of L) if (h !== g) mate = Math.min(mate, hyp(h.x - g.x, h.y - g.y)); for (const o of [this.look.me].concat(T.list)) if (o.seen !== false) e = Math.min(e, hyp(o.x - g.x, o.y - g.y));
    if (e > 220 || e < 30) continue; const q = T.hab[g.id] || (T.hab[g.id] = { chase: this.human(g.id) ? 0.5 : g.arm.gun ? 0.3 : 0.5, n: 0 }), run = mate > 120 && g.v > 40 && !g.away ? 1 : mate < 90 ? 0 : -1; if (run < 0) continue; q.n++; q.chase += (run - q.chase) * (this.human(g.id) ? 0.12 : 0.07);
  }
};
P.habitOf = function (id) { const q = this.tm.hab && this.tm.hab[id]; return q ? q.chase : 0.45; };

module.exports = { Roles };
