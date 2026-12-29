'use strict';
/*
 * PIXEL ARENA V0.60 - 電腦不要自己衝下東京塔（簡單到夢魘、Boss 模式的 Boss 和隊友都用）
 *
 * wary(room, p, bits, aim, dist)：這一刻要按的鍵裡面，會帶著自己跑的招（衝刺、躍起、飛行、瞬移）照準心的方向過去會落在半空、
 * 或中途會經過半空，就把那個鍵放開。真人不會經過這裡——真人自己衝下去就是掉下去。
 */
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');
const IN = CFG.IN, SLOT = [IN.SKILL, IN.SKILL2, IN.SKILL3], MOVES = { blink: 1, slide: 1, impale: 1, sever: 1, pounce: 1, assault: 0, orbit: 0 };
const roams = (k) => { if (!k || typeof k === 'string') return !!k; if (MOVES[k.kind] !== undefined) return !!MOVES[k.kind]; return !!Book.about(k).rush; };
const reachOf = (k) => (typeof k === 'string' ? 120 : k.distance || k.leapDist || k.range || k.maxRange || 100);
// 往 a 走 d：over = 只看落點（在空中不會掉），不然沿路都看
function off(map, x, y, a, d, over) {
  const c = Math.cos(a), s = Math.sin(a); if (over) return map.sunk(x + c * d, y + s * d) > -2;
  for (let q = 6; q < d + 10; q += 6) { const X = x + c * q, Y = y + s * q, row = map.tiles[Math.floor(Y / 16)], t = row && row[Math.floor(X / 16)]; if (t === '#' || t === 'X' || t === '~' || t === undefined) return false; if (t === 'V') return true; } return false;
}
const hop = (map, p, aim, k, d) => { const air = typeof k !== 'string' && Book.about(k).shape === 'spot', R = reachOf(k); return off(map, p.x, p.y, aim, air ? Math.min(R, d) : Math.min(R + 8, 260), air); };      // 跳過去的只看落點
function wary(room, p, bits, aim, dist) {
  const map = room.map; if (!map.hasGap || !p.alive || map.floorOf(p.x, p.y) !== 2) return bits;
  const cs = room.cOf(p), ks = room.kOf(p), d = dist > 0 ? dist : 1e9;
  for (let i = 0; i < 3; i++) if (bits & SLOT[i]) { const k = cs[i] || ks[i]; if (roams(k) && hop(map, p, aim, k, d)) bits &= ~SLOT[i]; }
  if (bits & IN.FLY) { const f = p.chr.flight, s = p.chr.slide; if (f && off(map, p.x, p.y, aim, Math.max(f.minRange || 0, Math.min(f.range, d)), true)) bits &= ~IN.FLY; else if (s && [0, 1, 2, 3, 4, 5, 6, 7].some((i) => off(map, p.x, p.y, i * Math.PI / 4, (s.distance || 60) + 6))) bits &= ~IN.FLY; }
  if ((bits & IN.CSKILL) && p.chr.aux && p.chr.aux.kind === 'blink' && off(map, p.x, p.y, aim, Math.min(p.chr.aux.range, d), true)) bits &= ~IN.CSKILL;
  return bits;
}
module.exports = { wary, off };
