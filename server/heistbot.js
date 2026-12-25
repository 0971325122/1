'use strict';
/*
 * PIXEL ARENA V0.22 - 電腦在偷禮物模式怎麼想（server/bots.js 呼叫；只決定「往哪裡走」，打鬥照原本那一套）
 *
 *   goal(bot, now)              沒有對手的時候要去哪：背滿了回家、站在煙囪旁邊送、去撿、去攔背著禮物的人、都沒有就回 null（照平常找人打）
 *   adjust(bot, 對手, 距離, now)  看得到對手的時候：背著禮物就繼續往家裡跑（近身才還手），手上空著而且禮物比對手近就先撿。回 null = 照平常打
 *   boost(bot, 對手)             挑目標時多看重背著禮物的人
 *
 * 電腦知道地上的禮物在哪（和真人一樣是照快照裡看得到的整張清單），也分不出哪個是聖誕魔人放的盒子：
 * 每個盒子照難度擲一次骰子決定會不會上當（和平常撿補給的那一套一樣）。
 */
const CARRIER = 520;             // 「攔截」的人會去追多遠以內、背著兩個以上的對手

function H(bot) { return bot.room.heist; }
function home(bot) { return H(bot).map.stacks[bot.p.team]; }
function pts(p) { let n = 0; for (const s of p.bag) n += s; return n; }
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
// 每一隊的第三個、第六個電腦專門攔截，其他的以撿為主
function hunter(bot) { const l = H(bot).bots.filter((b) => b.p.team === bot.p.team); return l.indexOf(bot) % 3 === 2; }

// 最划算的禮物：近的、大的優先；隊友比較近的讓給他
function pickGift(bot) {
  const p = bot.p, room = bot.room, h = H(bot), sight = room.sightOf(p), list = [];
  let best = null, bs = Infinity;
  for (const g of h.gifts.values()) if (!(g.no === p.id && room.time < g.at)) list.push(g);
  for (const b of room.boxes) {
    if (b.victim || b.o === p.id || room.allyOwner(b.o, b.osid, p)) continue;
    if (!bot.boxOk.has(b.id)) bot.boxOk.set(b.id, bot.rnd() < bot.L.lure);
    if (bot.boxOk.get(b.id)) list.push(b);
  }
  for (const g of list) {
    const d = dist(p, g);
    if (sight && d > sight) continue;
    let s = d - ((g.s || g.size) > 1 ? 90 : 0) + (g.id === bot.hzGift ? -40 : 0);
    for (const o of h.bots) if (o !== bot && o.p.team === p.team && o.hzGift === g.id && o.p.alive && dist(o.p, g) < d) s += 260;
    if (s < bs) { bs = s; best = g; }
  }
  bot.hzGift = best ? best.id : 0;
  return best;
}

// 背著禮物的對手：往他和他家之間的地方去
function pickCarrier(bot, range) {
  const p = bot.p, room = bot.room;
  let best = null, bs = Infinity;
  for (const q of room.players.values()) {
    if (!q.alive || q.gone || q.zb || q.team === p.team || !q.bag.length || (q.wr && p.sawSkin !== q.wr.alias)) continue;
    const d = dist(p, q), n = pts(q);
    if (d > range || (q.bag.length < 2 && n < 3)) continue;
    const s = d - n * 40;
    if (s < bs) { bs = s; best = q; }
  }
  if (!best) return null;
  const to = H(bot).map.stacks[best.team], k = dist(p, to) < dist(best, to) ? 0.3 : 0.08;
  return { x: best.x + (to.x - best.x) * k, y: best.y + (to.y - best.y) * k, d: dist(p, best) };
}

function goal(bot, now) {
  const p = bot.p, h = H(bot), C = h.H, hm = home(bot), n = p.bag.length;
  if (bot.room.match.state !== 1) return null;
  if (n && h.near(p, p.team)) return { x: p.x, y: p.y, stay: true };
  if (now >= (bot.hzAt || 0) || !bot.hzGo) {
    bot.hzAt = now + 0.35 + bot.rnd() * 0.25;
    const dh = dist(p, hm), left = bot.room.match.endsAt - now, g = n < C.carry ? pickGift(bot) : null;
    let go = null;
    if (n && (n >= C.carry || !g || p.hp < p.maxHp * 0.4 || left < dh / 60 + 4 || dist(p, g) > 110 + (C.carry - n) * 70 || (h.ot && n))) go = { x: hm.x, y: hm.y, home: true };
    if (!go && !n && hunter(bot)) go = pickCarrier(bot, CARRIER);
    if (!go && n < 2) { const c = pickCarrier(bot, 200); if (c && (!g || c.d < dist(p, g))) go = c; }
    if (!go && g) go = { x: g.x, y: g.y };
    if (!go) go = pickCarrier(bot, CARRIER);
    if (!go) {                                           // 沒事做：到聖誕樹旁邊等下一個
      const t = h.map.tree, a = Math.atan2(p.y - t.y, p.x - t.x) + (bot.rnd() - 0.5) * 1.6, r = t.r + 34;
      go = { x: t.x + Math.cos(a) * r, y: t.y + Math.sin(a) * r, slow: true };
    }
    bot.hzGo = go;
  }
  const o = bot.hzGo;
  // 到自己的煙囪：煙囪本身擋路，走到旁邊那一圈就好
  if (o.home) { const d = dist(p, hm), k = (C.zone - 12) / Math.max(1, d); return { x: hm.x + (p.x - hm.x) * k, y: hm.y + (p.y - hm.y) * k, home: true }; }
  return o;
}

function adjust(bot, q, d, now) {
  const p = bot.p, n = p.bag.length;
  if (bot.room.match.state !== 1 || p.swing && d < 40) return null;
  if (n) {
    const g = goal(bot, now);
    if (!g) return null;
    if (g.stay) return d < 60 ? null : g;                // 正在送：對手貼上來才打
    if (n >= 2 || pts(p) >= 3) return d < 38 && p.hp > p.maxHp * 0.5 ? null : g;
    return d < 90 ? null : g;
  }
  if (q.bag && q.bag.length) return null;                // 對手背著禮物：打他
  const g = pickGift(bot);
  if (g && dist(p, g) < Math.min(150, d * 0.8) && d > 60) return { x: g.x, y: g.y };
  return null;
}

function boost(bot, q) { return q.bag && q.bag.length ? 25 + pts(q) * 18 : 0; }

module.exports = { goal, adjust, boost };
