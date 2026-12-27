'use strict';
/*
 * PIXEL ARENA V0.32 - 電腦的五級難度，由弱到強：！？蛆蛆？！、簡單、普通、困難、夢魘
 *
 *   maggot                 server/maggot.js（什麼都做不好）
 *   easy / normal / hard   server/bots.js 的 Bot，一行都沒有改（test/v32-bots.js 有一項逐刻比對；和舊版整份程式比用 tools/bots.js same）
 *   nightmare              server/nightmare.js（只看得到真人看得到的東西，照 server/playbook.js 的打法資料打）
 *
 * 要放一個電腦進房間的地方（單機的 server/local.js、兩隊對抗的 server/teams.js）一律用 make()，不要自己 new。
 * make() 回傳的東西都有 p、tick()（在 room.step() 之前叫）、hurt(攻擊者編號)、stats、level。
 */
const Bots = require('./bots.js');
const { Maggot } = require('./maggot.js');
const { makeNightmare } = require('./nightmare.js');

const LIST = [
  { id: 'maggot', name: '！？蛆蛆？！' },
  { id: 'easy', name: '簡單' },
  { id: 'normal', name: '普通' },
  { id: 'hard', name: '困難' },
  { id: 'nightmare', name: '夢魘' }
];
const IDS = LIST.map((l) => l.id);
const has = (id) => typeof id === 'string' && IDS.indexOf(id) >= 0;
const clean = (id, d) => (has(id) ? id : d);
const picks = (id) => id === 'nightmare';      // 這一級會看隊上缺什麼定位來挑角色（V0.49，server/lineup.js）
const nameOf = (id) => { const l = LIST.find((x) => x.id === id); return l ? l.name : ''; };

// p：room.addPlayer() 回傳的玩家。電腦不需要快照（夢魘例外：它要靠跟真人一樣的快照才看得到東西，make 會自己接上）
function make(room, p, level, rnd) {
  p.socket = null; p.bot = true; p.lvl = level;           // lvl（V0.42）：哪一級。隊長下指令的時候，聽得懂多少、多久才回答照它（server/orders.js）
  if (room.radio) room.radio.leave(p);                    // V0.35：場上換了難度，這個電腦不再跟隊友說話（夢魘會自己再接上）
  if (level === 'maggot') return new Maggot(room, p, rnd);
  if (level === 'nightmare') return makeNightmare(room, p, rnd);
  return new Bots.Bot(room, p, level, rnd);
}

module.exports = { LIST, IDS, has, clean, picks, nameOf, make };
