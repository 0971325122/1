'use strict';
/*
 * PIXEL ARENA V0.62 - 夢魘的大腦：快樂玫瑰（方法裝到 Mind.prototype 上，總說明在 server/mind.js；怎麼站、什麼時候放招在 server/playbook-rose.js 的 BOOK.happyrose）
 *
 * 只看角色資料的 thrill、supple，不看角色 id。快感的層數（頭上的小花瓣）、越脹越大的頭畫面上大家都看得到：senses.js 把它放在 t.bl、look.sw。
 *   自己是快樂玫瑰   roseCount  身邊幾個人滿層了、最多的幾層（BOOK 的 plan / use 用）
 *   對手是快樂玫瑰   roseWary   身上快滿了（差一層）就不站在她搆得到的地方；自己的頭在脹：跑出牽制的距離
 *                    roseBreak  她在蓄力：能打斷她（暈眩、抓住）的招加分，喊隊友打斷
 *                    roseSoft   手上是槍（遠程普攻對她沒用）：不對她開槍，技能看得比較划算
 */
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const { Mind, hyp } = require('./mind.js');

const P = Mind.prototype;

P.roseFoe = function () { for (const f of this.foes.values()) if (f.t.c && f.t.c.thrill && f.t.alive) return f; return null; };
// 身邊（r 以內）幾個敵人滿層了、最多的幾層
P.roseCount = function (r) { const B = this.look.me.c.thrill; let n = 0, most = 0; if (!B) return [0, 0]; for (const g of this.near) { if (!g.seen && !(g.d < r)) continue; const b = g.t.bl || 0; if (g.d < r && b >= B.need) n++; if (b > most) most = b; } return [n, most]; };
// 誰的頭在脹：[快樂玫瑰, 目標, 還剩幾秒]
P.roseSwell = function (id) { for (const s of this.look.sw || []) if (s[1] === id) return s; return null; };

// 每次想的時候：她在蓄力就喊一聲
P.roseTick = function (now) {
  if (!this.tm.on) return;
  for (const f of this.near) if (f.t.c.thrill && f.seen && f.t.act === ACT.SWELL && f.d < 360) this.callOut('hush', f.id, {}, now, 8, undefined, 2);
};
// 危險的地方（mind-move.js 的 zonesNow）
P.roseWary = function (now, area) {
  const m = this.look.me, mine = this.roseSwell(m.id);
  if (mine) {                                              // 我的頭在脹：跑得出去就跑（她身邊一整圈都不能待）
    const a = this.foes.get(mine[0]), c = a && a.t.c, k = c && CH.skillOfKind(c, 'pop'); if (a && k) { const z = area(a.t.x, a.t.y, k.leash + 12); z.at = Math.max(0.05, mine[2]); z.burst = 400; this.stats.popRun = (this.stats.popRun || 0) + 1; }
    return;
  }
  const f = this.roseFoe(); if (!f || now - f.t.t > 5 || m.c.unshaken || (m.lu >= 0 && !(m.murk > now))) return; const B = f.t.c.thrill, b = m.bl || 0;      // V0.66：月長石亮著——她的 C 選不到我、狂喜也亂不了我，不用躲
  if (b < B.need - 1) return;                              // 差一層就滿：離開她技能搆得到的地方，等快感散掉
  const q = CH.skillOfKind(f.t.c, 'thrust'), r = Math.max(q ? q.range : 0, 120) + 14;
  if (hyp(f.t.x - m.x, f.t.y - m.y) < r + 120) { const z = area(f.t.x, f.t.y, r + 16); z.dps = b >= B.need ? 60 : 40; z.to = 2; this.stats.blissAway = (this.stats.blissAway || 0) + 1; if (f.d < r + 10 && this.hpf > 0.2) this.flee(f, now, 0.6); }
};
// 她在蓄力：會暈、會抓的招加分（她只有被暈眩、抓住才會停）
P.roseBreak = function (f, s) { return f.t.act === ACT.SWELL && s.cc >= 0.3 ? 0.6 : 0; };
// 我手上的是槍、他有柔體：普攻打不到
P.roseSoft = function (f) { return !!(f && f.t.c && f.t.c.supple && this.arm.gun); };

module.exports = {};
