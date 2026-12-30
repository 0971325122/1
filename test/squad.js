'use strict';
/*
 * PIXEL ARENA - 夢魘的測試共用的場景工具（V0.38；從 test/v35-comms.js 整理出來的，用法一樣）
 *
 *   squad(種子, 房間設定)   一個世界：預設是偷禮物模式的房間（兩隊、不補位、地上沒有禮物），站在北街中央的空地 (OX, OY)；o.mode 可以換別的模式
 *     .man(名字, 角色, x, y, 隊伍, 劇本)   照劇本走的真人；劇本(第幾刻, 這個人) 回傳按鍵，或 [按鍵, 準心角度, 準心距離]
 *     .bot(名字, 角色, x, y, 隊伍, 難度)   電腦（預設夢魘）      .start() 等開賽、把人放回原位
 *     .run(幾刻, 每一刻做的事)            .posts 每一句說出口的話 { t, p, m }      .said1(電腦, 哪一種) 他說過的
 *     .talk(誰, 哪一種, 內容)             讓任何人說一句話
 *   match(種子, [[三個角色], [三個角色]])  三對三，兩隊都是夢魘       solo(種子, 設定, 進場)  單機的房間
 */
const H = require('./harness.js');
const { assert, CFG } = H;
const MAPS = require('../shared/maps.js'), W = require('../shared/weapons.js'), LINES = require('../shared/lines.js');
const Levels = require('../server/botlevels.js'), { Room } = require('../server/room.js'), { LocalServer } = require('../server/local.js');
const { Loadout } = W, J = JSON.stringify, CODE = LINES.CODE;
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
MAPS.byId.t_open35 = require('../shared/map.js').create({ id: 't_open35', name: '測試', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });

/*
 * 一個世界。預設是偷禮物模式的房間（兩隊、不補位、地上沒有禮物），站在北街中央的空地 (OX, OY)；o.mode 可以換別的模式。
 * posts 記下每一句說出口的話 { t, p, m }；man = 照劇本走的真人，bot = 電腦。start() = 等開賽、把人放回原位
 */
const OX = 444, OY = 240;
const { Teams } = require('../server/teams.js'), DRAWS = 30;
function squad(seed, o) {
  const R = seeded(seed), w = { bots: [], men: [], log: {}, posts: [], hits: [], at: new Map(), on: null }; Math.random = R;
  // 這裡的房間不補位（sync 關掉了），電腦用哪些角色的那一次洗牌用不到，但是它每多一組配置就多抽一個亂數：加一個電腦會選的角色，下面每一套照種子擺的場面就全部跟著變。
  // 所以固定抽 DRAWS 個（V0.61 那時候的配置數），之後再加角色，這些測試擺出來的場面還是原本那一場
  const recast = function () { for (let i = 0; i < DRAWS; i++) this.rnd(); this.cast = [0]; }, real = Teams.prototype.recast; Teams.prototype.recast = recast;
  const room = w.room = new Room('t', Object.assign({ testHooks: true, maxPlayers: 12, mode: 'heist', team: 0, critMode: 'off', hooks: {}, eventOpen: () => true }, o)); Teams.prototype.recast = real; if (room.sides) { room.sides.sync = () => {}; room.sides.recast = recast; } if (o && o.plain) { const md = Object.assign({}, room.mode); delete md.heist; room.mode = md; }      // plain：同一張地圖、同樣分兩隊，但是沒有禮物的事（不會跑去撿）
  const onInput = room.onInput.bind(room); room.onInput = (p, d) => { (w.log[p.name] || (w.log[p.name] = [])).push(d.slice(1).join()); return onInput(p, d); };
  const add = (name, c, x, y, aim, team) => {
    const p = room.addPlayer({ id: 's-' + name, emit(n, m) { if (n === 's' && p.tape) p.tape.push(JSON.parse(J(m))); } }, name, { loadout: Loadout.normalize({ c, t: 'frag', e: {} }, { testChars: true }), team: team || 0, fill: !!room.sides });
    if (room.sides) { p.fill = false; room.nb--; } w.at.set(p, [x, y, aim || 0]); return p;
  };
  const wire = () => { const r = room.radio; if (!r || r.taped) return; r.taped = true; const post = r.post.bind(r); r.post = (p, m) => { const id = post(p, m); if (id) { const q = { t: room.tick, p, m: Object.assign({}, m), id }; w.posts.push(q); if (w.said) w.said(q); } return id; }; };
  w.man = (name, c, x, y, team, script) => { const p = add(name, c, x, y, 0, team); w.men.push({ p, aim: 0, seq: 0, script: script || (() => 0) }); return p; };
  w.bot = (name, c, x, y, team, level) => { const p = add(name, c, x, y, 0, team), b = Levels.make(room, p, level || 'nightmare', R); w.bots.push(b); wire(); return b; };
  w.run = (n, each) => {
    Math.random = R;
    for (let i = 0; i < n; i++) {
      if (!w.calm) for (const b of w.bots) b.tick();      // calm：電腦先站著不動（擺場面的時候）
      for (const m of w.men) { const s = m.script(room.tick, m), a = Array.isArray(s) ? s : [s, m.aim, 100]; room.onInput(m.p, [++m.seq, a[0], a[1], a[2] === undefined ? 100 : Math.round(a[2])]); }
      if (each && each(i) === true) return i;
      room.step(); wire();
      for (const e of room.events) { if (w.on) w.on(e); if (e[0] === 'hit') { w.hits.push([room.tick].concat(e)); const b = w.bots.find((q) => q.p.id === e[1]); if (b) b.hurt(e[2]); } }
      room.broadcast(); if (w.after) w.after(i);
    }
    return n;
  };
  w.put = (p, x, y, aim) => { room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); };
  w.start = () => {
    for (let i = 0; i < 400 && room.match.state !== 1; i++) w.run(1); assert(room.match.state === 1, '沒有開賽'); if (room.heist) room.debug([...w.at.keys()][0], { cmd: 'heist', clear: 1, hold: 1 });
    for (const [p, [x, y, aim]] of w.at) { room.debug(p, { cmd: 'reset' }); w.put(p, x, y, aim); p.armor = 0; p.invulnUntil = 0; } w.run(8); w.posts.length = 0; w.hits.length = 0; return w;
  };
  // 真人（或任何人）說一句話：現在自己在哪裡、血多少照實填
  // 打不死的靶子：每一刻結算完把血補回 k 成（k 可以是函式；回傳 0 = 這一刻起照一般規則）
  w.tough = (p, k) => { const step = room.step.bind(room), of = () => (typeof k === 'function' ? k() : k || 1); room.step = () => { const q = p.alive && of(); if (q) p.hp = 1e4; step(); if (q && p.alive) p.hp = p.maxHp * q; }; };
  w.talk = (p, id, m) => room.radio.post(p, Object.assign({ k: CODE[id], sure: 1, mx: p.x, my: p.y, hp: Math.round(100 * p.hp / p.maxHp), n: 1 }, m));
  w.said1 = (b, id) => w.posts.filter((q) => q.p === b.p && (!id || q.m.k === CODE[id]));
  return w;
}
const solo = (seed, o, join) => {
  const R = seeded(seed); Math.random = R; const srv = new LocalServer(Object.assign({ defer: (f) => f(), rnd: R, event: 'on', bots: 5 }, o)), sock = srv.socket(); let res = null;
  sock.on('connect', () => sock.emit('join', Object.assign({ name: '真人', loadout: { c: 'vampire', t: 'frag', e: {} } }, join), (r) => { res = r; })); sock.connect(); srv.res = res; return srv;
};
// 三對三：兩隊都是夢魘，各站一邊；humans = 兩隊各多一個站著不動的真人（看他收到什麼）
function match(seed, casts, humans, o) {
  const w = squad(seed, o); for (const t of [0, 1]) casts[t].forEach((c, i) => w.bot('AB'[t] + i, c, OX + (t ? 150 : -150), OY - 40 + i * 40, t));
  if (humans) { w.h = [0, 1].map((t) => { const p = w.man('真人' + t, 'vampire', OX + (t ? 210 : -210), OY, t); p.tape = []; return p; }); } return w.start();
}


module.exports = { squad, match, solo, seeded, OX, OY };
