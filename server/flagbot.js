'use strict';
/*
 * PIXEL ARENA V0.69 - 電腦（簡單、普通、困難）在奪旗模式怎麼想：和 heistbot.js 同一種接法，只決定「往哪裡走」，打鬥照原本那一套
 *
 *   goal(bot, now)              沒有對手的時候去哪：扛著旗回家、碰自己掉在地上的旗、追扛走我們旗的人、護送、守旗台、去搶旗
 *   adjust(bot, 對手, 距離, now)  看得到對手的時候：旗比較重要就繼續走，不然回 null（照平常打）
 *   boost(bot, 對手)             挑目標時多看重扛著旗的人
 *
 * 分工：每一隊的第三個、第六個電腦守旗台，其他的去搶。兩面旗在哪裡每個人的畫面上都看得到，所以直接問。
 * 夢魘在 mind-flag.js、蛆蛆在 maggot.js。
 */
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function guards(bot, C) { const l = C.bots.filter((b) => b.p.team === bot.p.team), n = l.length + C.humans(bot.p.team); return n > 2 && l.indexOf(bot) % 3 === 2; }
// 隊上的電腦裡，離那裡第幾近（0 = 最近）
function rank(bot, C, at) { const d = dist(bot.p, at); let n = 0; for (const b of C.bots) if (b !== bot && b.p.team === bot.p.team && b.p.alive && !C.holds(b.p) && dist(b.p, at) < d) n++; return n; }
// 扛著我們的旗的人：往他和他家之間去
function cut(p, C, q) { const to = C.base(q.team), k = dist(p, to) < dist(q, to) ? 0.35 : 0.08; return { x: q.x + (to.x - q.x) * k, y: q.y + (to.y - q.y) * k }; }

function goal(bot, now) {
  const p = bot.p, C = bot.room.ctf; if (bot.room.match.state !== 1) return null;
  if (now < (bot.cfAt || 0) && bot.cfGo && !bot.cfGo.of) return bot.cfGo; bot.cfAt = now + 0.3 + bot.rnd() * 0.25;
  const own = C.flags[p.team], foe = C.flags[1 - p.team], home = C.base(p.team), away = C.base(1 - p.team), def = guards(bot, C); let go = null;
  if (foe.by === p) go = own.st === 2 && dist(p, own) < 220 ? { x: own.x, y: own.y } : dist(p, home) < 14 && own.st !== 0 ? { x: p.x, y: p.y, stay: true } : { x: home.x, y: home.y, home: true };
  else if (own.st === 2 && rank(bot, C, own) < 2) go = { x: own.x, y: own.y };
  else if (own.by && !(foe.st !== 1 && dist(p, foe) < 170) && !(foe.by && rank(bot, C, foe) === 0)) go = Object.assign(cut(p, C, own.by), { of: own.by });
  else if (!def && foe.by) { const q = foe.by, a = Math.atan2(p.y - q.y, p.x - q.x); go = dist(p, q) < 44 ? { x: p.x, y: p.y, stay: true, of: q } : { x: q.x + Math.cos(a) * 30, y: q.y + Math.sin(a) * 30, of: q }; }
  else if (def) { if (!bot.cfPost || dist(p, bot.cfPost) < 12 || now > bot.cfPost.t) { const a = bot.rnd() * Math.PI * 2, r = 30 + bot.rnd() * 50, x = home.x + Math.cos(a) * r, y = home.y + Math.sin(a) * r; bot.cfPost = bot.room.map.circleBlocked(x, y, 7) ? { x: home.x, y: home.y, t: now + 2 } : { x, y, t: now + 4 }; } go = { x: bot.cfPost.x, y: bot.cfPost.y, slow: dist(p, home) < 110 }; }
  else if (p.hp < p.maxHp * 0.35 && dist(p, home) < dist(p, away) * 0.8) go = dist(p, home) < 46 ? { x: p.x, y: p.y, stay: true } : { x: home.x, y: home.y };
  else go = { x: foe.x, y: foe.y };
  return (bot.cfGo = go);
}
function adjust(bot, q, d, now) {
  const p = bot.p, C = bot.room.ctf; if (bot.room.match.state !== 1 || (p.swing && d < 40)) return null;
  const own = C.flags[p.team], foe = C.flags[1 - p.team], home = C.base(p.team), g = goal(bot, now); if (!g) return null;
  if (foe.by === p) return g.stay ? null : d < 34 && p.hp > p.maxHp * 0.6 && dist(p, home) > 90 ? null : g;
  if (own.by === q) return null;                                                   // 他扛著我們的旗：打他
  if (own.st === 2 && dist(p, own) < Math.min(240, d + 60)) return g;              // 旗掉在地上：先碰到再說
  if (own.by) return d < 70 ? null : g;
  if (foe.st !== 1 && dist(p, foe) < 150) return guards(bot, C) ? null : g;        // 快拿到了
  if (guards(bot, C)) return dist(p, home) > 170 && dist(q, home) > 190 ? g : null;
  return d > 105 && p.hp > p.maxHp * 0.45 && !g.stay ? g : null;
}
function boost(bot, q) { const C = bot.room.ctf; return C.flags[bot.p.team].by === q ? 220 : 0; }
module.exports = { goal, adjust, boost, cut };
