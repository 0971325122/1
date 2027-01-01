'use strict';
/*
 * PIXEL ARENA V0.68 - 簡單、普通、困難的電腦怎麼操作「如意」這一類角色（沒有普攻、有被動 strings）。夢魘在 mind-ruyi.js
 *
 * think(bot, tgt, now) → { bits, move, sprint, aim, aimD }（server/bots.js 的 tick 照著送）；沒有活著的隊友回傳 null（照一般的走法）
 *   站在離自己最近的隊友背後（對手的另一邊）；有人貼過來就往另一個隊友那邊跑。看到人就放寶珠（大家都還有的話留著）；E 只有困難會用：自己快不行了、隊友還健康
 */
const CFG = require('../shared/config.js');
const IN = CFG.IN, BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];

function think(bot, tgt, now) {
  const p = bot.p, room = bot.room, mates = room.ruyiMates(p); if (!mates.length) return null;
  let m = null, md = 1e9; for (const q of mates) { const d = Math.hypot(q.x - p.x, q.y - p.y) + (q.hp < q.maxHp * 0.3 ? 120 : 0); if (d < md) { md = d; m = q; } }
  let bits = 0, move = null, sprint = false, aim = bot.aim, aimD = 80; const fx = tgt ? tgt.x : m.x + Math.cos(m.aim) * 80, fy = tgt ? tgt.y : m.y + Math.sin(m.aim) * 80, a = Math.atan2(m.y - fy, m.x - fx), gap = tgt ? 56 : 40;
  let x = m.x + Math.cos(a) * gap, y = m.y + Math.sin(a) * gap; if (room.map.circleBlocked(x, y, CFG.PLAYER_R + 2)) { x = m.x; y = m.y; }
  const d = Math.hypot(x - p.x, y - p.y); if (d > (tgt ? 18 : 44)) { move = { x, y }; sprint = d > 120 || (!!tgt && Math.hypot(tgt.x - p.x, tgt.y - p.y) < 110); }
  if (tgt) { aim = Math.atan2(tgt.y - p.y, tgt.x - p.x); aimD = Math.hypot(tgt.x - p.x, tgt.y - p.y); } else if (move) aim = Math.atan2(y - p.y, x - p.x);
  if (room.mode.skills !== false && now >= p.lockUntil && !(bot.prevBits & (IN.SKILL | IN.SKILL2))) for (let i = 0; i < 3; i++) {
    const k = p.cs[i]; if (!k || now < p.ccd[k.cdUid === undefined ? k.uid : k.cdUid]) continue;
    if (k.kind === 'pearl' && tgt) { let lack = k.armor - Math.min(k.armor, p.jd), all = k.armor; for (const q of mates) { lack += k.armor - Math.min(k.armor, q.jd); all += k.armor; } if (lack > all * 0.45) { bits |= BITS[i]; break; } }
    if (k.kind === 'rend' && tgt && bot.L.skillP >= 0.8 && p.hp < p.maxHp * 0.6 && p.hp >= p.maxHp * k.need && aimD < 120 && mates.filter((q) => q.hp > q.maxHp * 0.5).length >= 2) { bits |= BITS[i]; break; }
  }
  const T = p.thr; if (tgt && T && T.id && T.n > 0 && room.mode.throwables !== false && now >= p.thrNext && aimD > 90 && aimD < 190 && bot.rnd() < 0.02) bits |= IN.THROW;
  return { bits, move, sprint, aim, aimD };
}
module.exports = { think };
