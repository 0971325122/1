'use strict';
/*
 * PIXEL ARENA V0.14 - 劇本《長冬》：第二天以後每一天都會用到的東西
 *
 * 每天的樣子（dress）、路過聽到的話（whispers）、翻牆進來的人（raid）、深夜自己走動的那一段（walkabout、blower、tread）。
 * 角色、文件、更小的工具在 server/story-winter.js；這裡匯出一個函式：把 kit 傳進來，回傳要加進 kit 的東西。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK } = require('../shared/story.js');

const T = CFG.TILE;
const SWEPT = ['pile0', 'pile1', 'pile2', 'pile3', 'pile4', 'pile5'];
const OPEN = ['mess', 'dorm', 'room', 'med', 'stable', 'drift'].concat(SWEPT);

module.exports = kit => {
  const { at, clear, doors, lead, isLead, become, tally, dist, seen, up, quit, inside, MOBS } = kit;

  // ------------------------------------------------------------------ 這一天的樣子
  // o: { day 第幾天, on 面板上的天數, k／ate 那兩個數字, folk 大家站在哪裡, shy 看到他就往旁邊讓的人 }
  function dress(s, o) {
    s.settle(); s.clearProps(); clear(s); s.fresh(); doors(s, OPEN); s.task(null);
    Object.assign(s.mem, { act: null, quiet: false, said: {}, day: o.on, door: false, still: false, sent: false, wall: false, leaving: null, bed: false, bolted: false });
    s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); s.shy('recruit', { r: 70, speed: 50 }); };
    become(s, o.ate); tally(s, o.k, o.ate); s.panel('mate', '新兵', o.on, undefined, 1);
    kit.mood(s, o.day);
    scars(s, o.day);
    for (const k of Object.keys(o.folk)) at(s, k, o.folk[k]);
    for (const k of o.shy) s.shy(k, { r: 62, speed: 46 });
  }
  // 門框、床板：前幾天撞到的地方
  function scars(s, day) {
    if (day > 2) { s.mark(null, 'gate0', MARK.SCRAPE, 7.5, 32.95); s.mark(null, 'gate1', MARK.SCRAPE, 7.5, 35.05); }
    if (day > 3) { s.mark(null, 'post0', MARK.SCRAPE, 17.1, 36.75); s.mark(null, 'post1', MARK.SCRAPE, 17.1, 39.35); s.mark(null, 'split', MARK.SPLIT, 12, 36.5); s.run(stare(s)); }
  }
  // 只有先來的那位看得到的人：不管他走到哪裡，都面向他（在走路、在對打的除外）
  function* stare(s) {
    for (;;) {
      const p = lead(s); if (!p) return;
      for (const a of s.actors.values()) if (a.p.alive && !a.path && !a.ai && a.only === 'lead' && !a.foe && MOBS.indexOf(a.key) < 0) a.want = Math.atan2(p.y - a.p.y, p.x - a.p.x);
      yield 0.1;
    }
  }
  // 從很遠的地方傳來的聲音：不管多遠都還聽得到一點
  function afar(s, to, name, x, y, max) {
    const p = s.person(to); if (!p) return;
    const dx = x * T - p.x, dy = y * T - p.y, g = Math.hypot(dx, dy) || 1, d = Math.min(g, max);
    s.sfx(to, name, (p.x + dx / g * d) / T, (p.y + dy / g * d) / T);
  }
  // 其他人小聲說的話：先來的那位走近了就不說了。ok() 不成立就停
  function* whispers(s, table, ok) {
    for (let i = 0; ; i++) {
      yield 4 + (i * 5 % 4);
      for (const [k, t] of table[i % table.length]) {
        if (!ok()) return;
        const a = s.actors.get(k); if (!a || !a.p.alive || a.talk || s.close(lead(s), a.p, 84)) break;
        s.bubble(k, t, 2.4); yield 1.9;
      }
    }
  }

  // ------------------------------------------------------------------ 入夜：翻牆進來的人
  function* overWall(s, key, y) {
    const a = s.actor(key, 3.35, y, 0); a.foe = true; a.p.hp = a.p.maxHp;
    s.pose(key, P.CLIMB); s.sfx('lead', 'scrape', 3.6, y);
    yield* s.slide(key, 4.55, y, 0.85);
    if (!a.p.alive) return;
    s.pose(key, 0); s.item(key, [ITEM.AXE, ITEM.SWORD, ITEM.SPEAR][MOBS.indexOf(key) % 3]);
    s.hunt(key, { reach: MOBS.indexOf(key) % 3 === 2 ? 27 : 21, speed: 44 + (MOBS.indexOf(key) * 7 % 5) * 3 });
  }
  // 一波一波：每波幾個人；剩下 low 個（或等了 gap 秒）就換下一波；stop() 成立就不再來
  function* raid(s, st, waves, low, gap, stop) {
    let side = 1;
    for (const n of waves) {
      for (let i = 0; i < n; i++) {
        if (stop()) return;
        const key = MOBS.find(k => !up(s, k)), p = lead(s); if (!key || !p) { yield 0.5; continue; }
        side = -side;
        const y = Math.max(9.8, Math.min(40.2, p.y / T + side * (3 + Math.random() * 5)));
        s.actor(key, 3.35, y, 0).onDown = () => { st.down++; };
        s.run(overWall(s, key, y));
        yield 0.35 + Math.random() * 0.5;
      }
      yield s.until(() => stop() || up(s, MOBS) <= low, gap);
      if (stop()) return;
      yield 0.6;
    }
  }
  // 退走：翻出牆外
  function* retreat(s, key) {
    const a = s.stand(key); if (!a || !a.p.alive) return;
    a.foe = false; yield Math.random() * 0.7;
    if (Math.abs(a.p.x / T - 5.5) < 1.6) { yield* s.walk(key, 4.5, a.p.y / T, 90); s.pose(key, P.CLIMB); s.look(key, 180); yield* s.slide(key, 3.3, a.p.y / T, 0.6); } else { const p = lead(s); yield s.until(() => !p || dist(p, a.p.x / T, a.p.y / T) > 250, 2.5); }
    s.hide(key);
  }
  // 天黑了，大家都進屋裡去（有人在旁邊看著就自己走，沒有人看到就直接收）
  function indoors(s, keys) { s.mem.leaving = keys.map(k => s.run(quit(s, k, 45.4, 16.6))); }
  // 紙條下面的小字：兩個技能各提一次（只有第一次拿得到的那一夜）
  function* hints(s, st, text, bits) {
    if (s.mem.taught) return;
    s.mem.taught = true;
    for (const [bit, tx, n, used] of [[bits[0], '{q}', 2, p => p.thrown], [bits[1], '{c}', 5, p => !!p.od]]) {
      if (!bit) continue;
      yield s.until(() => st.down >= n, 30);
      s.task('lead', [[text, 0, tx]]);
      yield s.until(() => { const p = lead(s); return !!p && used(p); }, 20);
      s.task('lead', [[text]]);
    }
  }

  // ------------------------------------------------------------------ 深夜：自己走動
  // 遠處的燈在他走到之前就熄了：一次一盞，只挑他正往那邊走的、還在外面的那幾盞
  function* blower(s) {
    let x = null, y = null;
    for (;;) {
      yield 0.4;
      const p = lead(s); if (!p) return;
      const dx = x === null ? 0 : p.x - x, dy = x === null ? 0 : p.y - y, d = Math.hypot(dx, dy); x = p.x; y = p.y;
      if (d < 6) continue;
      let best = -1, bd = 235;
      s.map.lamps.forEach((l, i) => {
        if (l.till < s.world.stage || s.world.out.indexOf(i) >= 0 || s.map.zones.some(z => z.roof && l.x >= z.x && l.x < z.x + z.w && l.y >= z.y && l.y < z.y + z.h)) return;
        const lx = l.x - p.x, ly = l.y - p.y, g = Math.hypot(lx, ly);
        if (g > 105 && g < bd && (lx * dx + ly * dy) / (g * d) > 0.62) { bd = g; best = i; }
      });
      if (best >= 0) { s.snuff(best); yield 2.2 + Math.random() * 1.6; }
    }
  }
  // 另一位聽得到他在外面走動：腳步聲從他那個方向傳過來，太遠了就當作隔著幾道牆
  function* tread(s) {
    let x = 0, y = 0;
    for (;;) {
      yield 0.52;
      const p = lead(s), m = kit.mate(s); if (!p || !m) return;
      const d = Math.hypot(p.x - x, p.y - y); x = p.x; y = p.y; if (d < 8 || p.sy.lock) continue;
      const dx = p.x - m.x, dy = p.y - m.y, g = Math.hypot(dx, dy) || 1, far = Math.max(60, Math.min(g, 300));
      s.sfx('mate', 'tread', (m.x + dx / g * far) / T, (m.y + dy / g * far) / T);
    }
  }
  // 走到什麼時候都可以，走回床邊躺下就結束；沒有紙條、沒有箭頭
  function* walkabout(s) {
    let lying = false;
    s.free('lead', 0); s.task('lead'); s.set('lead', { goal: null });
    const w = [s.run(blower(s)), s.run(tread(s))];
    s.prop('lie', { x: 12.9, y: 37.1, r: 24, text: '躺下', show: p => isLead(p) && !lying && inside(s, p, 'room'), use: () => { lying = true; } });
    yield () => lying;
    s.drop('lie'); s.hold('lead'); for (const h of w) s.stop(h);
    yield* s.slide('shield', 13.1, 37, 0.3); s.camera('lead', 13.6, 38);
    at(s, 'shield', [12, 36.3, -90, P.LIE]); s.sfx('lead', 'cloth', 13, 37);
  }

  return { OPEN, dress, scars, afar, whispers, raid, retreat, indoors, hints, blower, tread, walkabout };
};
