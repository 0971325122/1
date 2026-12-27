'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘挑角色：同一隊的夢魘看隊上已經有什麼定位（shared/roles.js），缺什麼補什麼
 *
 *   指揮   隊上至少 CHIEF 名夢魘才會選，一隊只有一個
 *   特種   坦克、主攻手、控場都有人了才選，一隊只有一個
 *   其他   先挑隊上還沒有的定位；都有了就挑還沒有人用的角色
 *   真人   照他的角色算；之前幾局看得出打法明顯不同的（server/mind-man.js），照實際的打法算
 * 候選的順序是呼叫的人給的（已經洗過牌），所以每一局的陣容還是不一樣。簡單、普通、困難、蛆蛆不走這裡，照原本的。
 */
const CH = require('../shared/characters.js');
const Roles = require('../shared/roles.js');
const Bots = require('./bots.js');

const CHIEF = 3;
const mainOf = (id) => Roles.of(CH.get(id), 0, 0).main;
/*
 * order  候選（Bots.ARCHETYPES 的索引，照順序挑第一個合適的）
 * have   隊上已經有的人 [{ c: 角色 id, main: 實際的打法（可省略） }]
 * n      這一隊一共會有幾名夢魘
 * 回傳 Bots.ARCHETYPES 的索引；沒有合適的就回傳 -1
 */
function pick(order, have, n) {
  const used = new Set(have.map((o) => o.c)), mains = new Set(have.map((o) => o.main || mainOf(o.c)));
  const legal = (m) => (m === 'chief' ? n >= CHIEF && !mains.has('chief') : m === 'special' ? mains.has('tank') && mains.has('carry') && mains.has('control') && !mains.has('special') : true);
  for (const fresh of [true, false]) for (const i of order) { const c = Bots.ARCHETYPES[i].c, m = mainOf(c); if (!used.has(c) && legal(m) && !(fresh && mains.has(m))) return i; }
  return -1;
}
// 房間記著每個真人實際的打法（由夢魘看出來的，server/mind-man.js）
const styleOf = (room, p) => (room.manStyle && room.manStyle.get(p.sid)) || '';

module.exports = { pick, styleOf, mainOf, CHIEF };
