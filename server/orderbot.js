'use strict';
/*
 * PIXEL ARENA V0.42 - 簡單、普通、困難的電腦怎麼照隊長的指令做（server/bots.js 呼叫；只決定「往哪裡走」和「先打誰」，打鬥照原本那一套）
 *
 * 只聽得懂四種：跟我、守這裡、集火他、撤退。聽不懂的由 server/orders.js 替他們回「做不到，聽不懂」。
 * 沒有指令的時候 of() 回 null，bots.js 裡的每一個接點都跳過，走的路、丟的骰子和以前完全一樣（test/v42-orders.js 有一項逐刻比對）。
 *
 *   of(bot)                      現在該照哪一道做（server/orders.js 的 forBot：反應時間過了、還沒過期、是對他說的）
 *   move(bot, 指令, 對手, now)    往哪裡走：{ x, y } 或 { stay: true }；null = 照平常打
 *   boost(bot, 指令, q)          挑目標時的加減（數字越大越優先，和 bots.js 的 s 相減）
 */
const NEAR = 60, FAR = 120, STRAY = 170;

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function of(bot) { const r = bot.room; return r.orders && r.orders.any ? r.orders.forBot(bot.p) : null; }

// 往哪裡退：離每個敵人都遠、走過去不用經過他們的出生點（兩隊對抗的模式離隊友近的優先）；同一道指令只算一次
function rally(bot, o) {
  const p = bot.p, room = bot.room; if (bot.odSpot && bot.odSpot.id === o.id) return bot.odSpot; let b = null, bs = -1e9; const foes = bot.visible.filter((q) => q.alive);
  for (const s of room.map.spawns) { let v = -d2(s, p) / 400; for (const q of foes) v += Math.min(420, d2(s, q)) / 200 - (Math.cos(Math.atan2(s.y - p.y, s.x - p.x) - Math.atan2(q.y - p.y, q.x - p.x)) > 0.5 ? 1.2 : 0); if (v > bs) { bs = v; b = s; } }
  return (bot.odSpot = { id: o.id, x: b.x, y: b.y });
}
function move(bot, o, tgt) {
  const p = bot.p, k = o.k.id; let g = o;
  if (k === 'strike') { if (tgt && tgt === o.q) return null; if (tgt && d2(tgt, p) < 60) return null; return { x: o.x, y: o.y }; }      // 還沒看到他：去隊長看到他的地方
  if (k === 'fall') { g = rally(bot, o); return d2(g, p) < 24 ? (tgt ? null : { stay: true, x: p.x, y: p.y }) : { x: g.x, y: g.y }; }
  if (k === 'follow') g = o.by; const d = d2(g, p);
  if (d > FAR) return tgt && d2(tgt, p) < 40 ? null : { x: g.x, y: g.y };
  if (tgt) return d2(tgt, g) < STRAY ? null : d > NEAR ? { x: g.x, y: g.y } : { stay: true, x: p.x, y: p.y };                              // 守在附近：敵人進來才打，不追出去
  return d > NEAR ? { x: g.x, y: g.y } : { stay: true, x: p.x, y: p.y };
}
function boost(bot, o, q) {
  const k = o.k.id; if (k === 'strike') return q === o.q ? 400 : 0; if (k === 'follow' || k === 'hold') return d2(q, k === 'follow' ? o.by : o) < STRAY ? 60 : 0; return 0;
}

module.exports = { of, move, boost };
