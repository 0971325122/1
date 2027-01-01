'use strict';
/*
 * PIXEL ARENA V0.70 - 劇本《神無月》的另外幾段：prowl、thief、siege、last（什麼時候用到看 server/story-kannazuki-days.js）。
 * 對手是演員（a.foe2 = KIND 的那一列、a.hp），移動和出手在這裡算，不走 room.js 的傷害；打中時 story-kannazuki.js 的 tick() 會呼叫 m.strike。
 */
module.exports = kit => {
  const { T, DT, P, SPOT, TX, RULE, FILM, me, any, far, up, kz, note, add, caught, come, go, norito, talk, free, film, open, shut, quiet, linger, sense, scan, halt, clear, inGrounds, inHall, hangBells, HANG, startSense, splat } = kit;
  // r 多大（像素）、w 多重（吹不吹得動）、reach 多近出手、wind 舉起來幾秒、rest 隔幾秒、seat 碰到目標的時候一秒幾成
  const KIND = {
    imp: { r: 6, w: 1, hp: 24, speed: 60, dmg: 7, reach: 15, wind: 0.32, rest: 1.1, seat: 0.018 },
    andon: { r: 6, w: 0.8, hp: 30, speed: 42, dmg: 8, reach: 96, wind: 0.55, rest: 2.5, seat: 0.012 },
    brute: { r: 13, w: 6, hp: 260, speed: 27, dmg: 18, reach: 27, wind: 0.8, rest: 1.9, seat: 0.045 }
  };
  const SIT = [SPOT.throne[0] * T, (SPOT.throne[1] + 1.4) * T];

  function arm(s) {
    const m = s.mem; m.strike = (a, dmg, c, n) => {
      a.hp -= dmg; a.hitT = s.clock; a.kx = c * 70 / a.foe2.w; a.ky = n * 70 / a.foe2.w; s.sfx(null, 'kz:hit', a.p.x / T, a.p.y / T); if (a.onHit) a.onHit(a);
      if (a.hp <= 0) fell(s, a);
    };
  }
  function fell(s, a) { const f = a.onFell, kind = a.key.replace(/\d+$/, ''); kz(s, 'pop', Math.round(a.p.x), Math.round(a.p.y), kind); s.sfx(null, 'kz:pop', a.p.x / T, a.p.y / T); s.hide(a.key); a.foe2 = null; a.onFell = a.onHit = null; if (f) f(a); }
  function spawn(s, key, x, y, think) {
    const k = KIND[key.replace(/\d+$/, '')], a = s.actor(key, x, y, 90); a.foe2 = k; a.hp = k.hp; a.kx = a.ky = 0; a.stun = 0; a.nextT = s.clock + 0.6 + Math.random(); a.act = null; a.nav = {}; a.home = [x * T, y * T]; a.onFell = a.onHit = null;
    a.ai = q => { const d = Math.hypot(q.kx, q.ky); if (d > 4) { s.shift(q, q.kx, q.ky); const f = Math.pow(0.02, DT); q.kx *= f; q.ky *= f; } if (s.clock < q.stun) return; think(q); }; return a;
  }
  function walk(s, a, x, y, k) { const g = s.toward(a, x, y, a.nav), v = a.foe2.speed * (k || 1); if (g === null) return; a.want = g; s.shift(a, Math.cos(g) * v, Math.sin(g) * v); }
  function hurt(s, n) { const m = s.mem, p = me(s); if (s.clock < (m.hurtT || 0)) return; m.hurtT = s.clock + 0.55; p.hp = Math.max(0, p.hp - n); kz(s, 'hurt', Math.round(p.x), Math.round(p.y)); s.sfx(null, 'kz:hurt', p.x / T, p.y / T); if (p.hp <= 0) { p.hp = 1; caught(s, 'hp'); } }

  // ------------------------------------------------------------------ prowl
  const HAUNT = [[58.6, 36], [24, 19.4], [5, 16], [58.6, 54], [51.6, 13.4]];
  function prowl(s, n) {
    arm(s); HAUNT.slice(0, n || 4).forEach((q, i) => {
      spawn(s, 'imp' + (6 + i), q[0], q[1], a => {
        const p = me(s), d = p ? far(p, a.p.x, a.p.y) : 999, near = p && !inGrounds(p) && d < 104 && clear(s, a.p.x, a.p.y, p.x, p.y);
        if (!near) { if (!a.goal || s.clock > a.goalT) { a.goal = [a.home[0] + (Math.random() - 0.5) * 60, a.home[1] + (Math.random() - 0.5) * 60]; a.goalT = s.clock + 2 + Math.random() * 3; } if (Math.hypot(a.goal[0] - a.p.x, a.goal[1] - a.p.y) > 5) walk(s, a, a.goal[0], a.goal[1], 0.4); return; }
        if (d > 13) { walk(s, a, p.x, p.y); return; }
        if (s.clock < a.nextT) return; a.nextT = s.clock + 2.2; a.stun = s.clock + 1; s.pose(a.key, P.MUNCH); s.run((function* () { yield 0.8; if (up(s, a.key)) s.pose(a.key, 0); })());
        kz(s, 'hurt', Math.round(p.x), Math.round(p.y)); s.sfx(null, 'kz:bite', p.x / T, p.y / T); splat(s, p.x, p.y + 3, 6); s.work(p, 0.7, 0, () => {}); const h = s.actors.get('miko'); if (h && h.p.alive && h.pose !== P.LIE && !s.mem.busy) startSense(s);      // 碰到：停一下
      });
    });
  }
  function calmDown(s) { for (const a of s.actors.values()) if (a.foe2 && a.p.alive) { s.hide(a.key); a.foe2 = null; } }

  // ------------------------------------------------------------------ thief
  function* thief(s) {
    const m = s.mem, a0 = [33.2, 24]; let took = false, gone = false, down = false; arm(s);
    const a = spawn(s, 'imp0', a0[0], a0[1], q => {
      const cake = m.offer.find(z => z.kind === 'mochi'), p = me(s);
      if (q.flee) { walk(s, q, 33 * T, 23 * T, 1.5); if (q.p.y < 24.4 * T) { gone = true; s.hide(q.key); q.foe2 = null; } return; }
      if (!took) { if (!cake) { q.flee = true; return; } if (Math.hypot(cake.x - q.p.x, cake.y + 9 - q.p.y) > 9) { walk(s, q, cake.x, cake.y + 10, p && far(p, q.p.x, q.p.y) < 60 ? 1.1 : 0.9); return; } if (!q.grab) { q.grab = s.clock + 2.2; s.pose(q.key, P.MUNCH); s.sfx(null, 'kz:bite', q.p.x / T, q.p.y / T); } if (s.clock < q.grab) return; took = true; m.offer = m.offer.filter(z => z !== cake); s.pose(q.key, 0); q.cake = cake; q.flee = true; }
    });
    a.hp = 36; a.flee = false; a.grab = 0; a.cake = null; a.onHit = q => { q.grab = 0; if (up(s, q.key)) s.pose(q.key, 0); if (q.cake) { m.offer.push(Object.assign({}, q.cake, { x: 33 * T, y: 35.05 * T })); q.cake = null; took = false; q.flee = false; } }; a.onFell = () => { down = true; };
    let rang = false; const t0 = s.clock; s.free(null, kit.ALLOW); m.free = true; note(s, '（供桌那邊，有什麼東西進來了。）');
    yield () => { if (!rang && s.clock - t0 > 5) { rang = true; note(s); } return down || gone || s.clock - t0 > 34; };
    // 後半
    yield 1.5; note(s, '（石階底下有腳步聲。她回來了。）'); s.sfx(null, 'kz:geta', 33, 70); yield 7; note(s); m.alone = false; s.actor('miko', 33, 81, -90); m.busy = true; const h = s.run((function* () { yield* s.walk('miko', 33, 58, 52); })());
    yield () => { if (!down && !gone && a.foe2 && a.p.alive && up(s, 'miko') && far(s.body('miko'), a.p.x, a.p.y) < 200 && clear(s, a.p.x, a.p.y, s.body('miko').x, s.body('miko').y)) { s.bubble('miko', '……喂。', 1.6); fell(s, a); down = true; } return h.done; };
    if (!down && !gone && a.foe2) { s.hide('imp0'); a.foe2 = null; gone = took; } m.flags.stolen = gone && (took || !!a.cake); m.busy = false; yield 0.4;
  }

  // ------------------------------------------------------------------ siege
  const JUNK = [['lant', 30.4, 48.2], ['lant', 35.6, 48.2], ['jar', 30.7, 36.7], ['jar', 35.3, 36.7], ['screen', 29.8, 39.6], ['screen', 36.4, 39.6], ['broom', 28.4, 48.9], ['tub', 24.6, 51.4], ['flag', 31.2, 60.2], ['flag', 34.8, 60.2], ['plaque', 39.2, 51.6]];
  const SOUTH = [33, 67], NORTH = [33, 22.6];
  // 每一波：[種類, 幾隻, 從哪裡, 隔幾秒]
  const WAVES = [[['imp', 4, SOUTH, 1.4]], [['imp', 4, NORTH, 1.2], ['andon', 1, SOUTH, 1]], [['imp', 3, SOUTH, 1.2], ['imp', 3, NORTH, 1.2], ['andon', 2, NORTH, 2]], [['brute', 1, SOUTH, 1], ['imp', 4, NORTH, 1.6]], [['imp', 4, SOUTH, 1.1], ['imp', 3, NORTH, 1.3], ['andon', 2, SOUTH, 2], ['brute', 1, NORTH, 1]]];
  function smash(s, o) { if (!o || o.broke) return; o.broke = true; kz(s, 'break', o.x, o.y, o.kind); s.sfx(null, 'kz:crack', o.x / T, o.y / T); }
  function raider(s, a) {
    const m = s.mem, p = me(s), K = a.foe2, C = s.clock, kind = a.key.replace(/\d+$/, ''), d = far(p, a.p.x, a.p.y), see = d < 130 && clear(s, a.p.x, a.p.y, p.x, p.y), at = Math.hypot(SIT[0] - a.p.x, SIT[1] - a.p.y);
    if (a.act) {                                             // 正在出手：舉起來 → 打下去
      if (C < a.act.t) return; const q = a.act; a.act = null; a.nextT = C + K.rest; s.pose(a.key, 0);
      if (kind === 'andon') { const id = ++m.shotN, g = Math.atan2(p.y - a.p.y, p.x - a.p.x); m.embers.push({ id, x: a.p.x, y: a.p.y, c: Math.cos(g), n: Math.sin(g), left: 170 }); kz(s, 'ember', id, Math.round(a.p.x), Math.round(a.p.y), Math.round(g * 100) / 100); s.sfx(null, 'kz:ember', a.p.x / T, a.p.y / T); return; }
      if (far(p, a.p.x, a.p.y) < K.reach + 7) hurt(s, K.dmg); if (kind === 'brute') { kz(s, 'slam', Math.round(a.p.x), Math.round(a.p.y)); s.sfx(null, 'kz:slam', a.p.x / T, a.p.y / T); m.junk.forEach(o => { if (Math.hypot(o.x - a.p.x, o.y - a.p.y) < 34) smash(s, o); }); } void q; return;
    }
    for (const o of m.junk) if (!o.broke && Math.hypot(o.x - a.p.x, o.y - a.p.y) < K.r + 9 && Math.random() < (kind === 'brute' ? 0.2 : 0.012)) { smash(s, o); break; }
    if (C > a.nextT && see && d < K.reach) { a.act = { t: C + K.wind }; a.want = Math.atan2(p.y - a.p.y, p.x - a.p.x); s.pose(a.key, P.LUNGE); return; }
    if (at < 22) { a.sit = 1; m.seat += K.seat * DT; s.face(a.key, SPOT.throne[0], SPOT.throne[1] - 1); if (C > a.nextT && d < 40) a.nextT = C; return; }
    if (kind === 'andon' && see && d < 84) { const g = Math.atan2(a.p.y - p.y, a.p.x - p.x); a.want = g + Math.PI; if (d < 64) s.shift(a, Math.cos(g) * K.speed * 0.7, Math.sin(g) * K.speed * 0.7); return; }
    const hunt = kind !== 'andon' && see && d < (kind === 'brute' ? 60 : 78); walk(s, a, hunt ? p.x : SIT[0], hunt ? p.y : SIT[1]);
    for (const b of s.actors.values()) if (b !== a && b.foe2 && b.p.alive) { const dx = a.p.x - b.p.x, dy = a.p.y - b.p.y, q = Math.hypot(dx, dy), w = K.r + b.foe2.r; if (q < w && q > 0.1) s.shift(a, dx / q * 26, dy / q * 26); }
  }
  function* siege(s) {
    const m = s.mem; arm(s);
    yield* open(s, 'kz6b', 'night', { sub: '入夜', set() { m.alone = true; m.fight = true; m.seat = 0; m.embers = []; m.smash = o => smash(s, o); m.junk = JUNK.map((q, i) => ({ id: 'j' + i, kind: q[0], x: Math.round(q[1] * T), y: Math.round(q[2] * T), broke: false })); m.offer = []; } });
    const used = { imp: 0, andon: 0, brute: 0 }, alive = () => { let n = 0; for (const a of s.actors.values()) if (a.foe2 && a.p.alive) n++; return n; };
    m.onTick = p => {
      let sat = false; for (const a of s.actors.values()) if (a.foe2 && a.p.alive && a.sit) { a.sit = 0; sat = true; } if (!sat) m.seat = Math.max(0, m.seat - 0.03 * DT); if (m.seat >= 1) { caught(s, 'seat'); return; }
      for (const q of m.embers) { const v = 96 * DT, x = q.x + q.c * v, y = q.y + q.n * v; q.left -= v; if (q.left <= 0 || !clear(s, q.x, q.y, x, y)) { q.done = 1; kz(s, 'emberEnd', q.id, Math.round(q.x), Math.round(q.y)); continue; } q.x = x; q.y = y; if (far(p, x, y) < 8) { q.done = 1; kz(s, 'emberEnd', q.id, Math.round(x), Math.round(y)); hurt(s, KIND.andon.dmg); } else for (const o of m.junk) if (!o.broke && Math.hypot(o.x - x, o.y - y) < 8) { q.done = 1; kz(s, 'emberEnd', q.id, Math.round(x), Math.round(y)); smash(s, o); break; } }
      if (m.embers.length) m.embers = m.embers.filter(q => !q.done); if (inHall(p) && s.clock > (m.hurtT || 0) + 4) p.hp = Math.min(p.maxHp, p.hp + 4 * DT);
    };
    s.task(null, [['守住神座', 0, '今天晚上，沒有人看得到']]); note(s, '（有東西，從石階爬上來了。）'); s.sfx(null, 'kz:growl', 33, 66); yield 4; note(s);
    for (let w = 0; w < WAVES.length; w++) {
      const jobs = WAVES[w].map(q => s.run((function* () { for (let i = 0; i < q[1]; i++) { let k = null; const top = q[0] === 'imp' ? 12 : (q[0] === 'andon' ? 5 : 2); for (let n = 0; n < top && !k; n++) { const id = q[0] + ((used[q[0]] + n) % top); if (!up(s, id)) k = id; } if (k) { used[q[0]]++; spawn(s, k, q[2][0] + (Math.random() - 0.5) * 2.4, q[2][1], a => raider(s, a)); } yield q[3]; } })()));
      for (const j of jobs) yield j; yield () => alive() === 0; yield w + 1 < WAVES.length ? 4.5 : 1.5; if (w + 1 < WAVES.length) s.sfx(null, 'kz:growl', 33, w & 1 ? 66 : 26);
    }
    m.fight = false; m.onTick = null; s.task(null); yield* film(s, FILM.FAR); s.light('predawn'); s.black(null, 0, 1); s.free(null, kit.ALLOW); m.free = true;
    yield* tidy(s);
  }
  // 收拾：限時
  function* tidy(s) {
    const m = s.mem, left = () => m.junk.filter(o => o.broke), SEC = 80;
    s.task(null, [['收拾乾淨', 0, '她快回來了']]); s.timer(null, SEC); m.junk.forEach(o => s.prop('fix' + o.id, { x: o.x / T, y: o.y / T, r: 22, pri: 2, text: '扶起來', show: () => o.broke && m.free, use: p => s.work(p, 0.9, 0, () => { o.broke = false; kz(s, 'mend', o.x, o.y); s.sfx(null, 'kz:tray', o.x / T, o.y / T); }) }));
    s.set(null, { goal: p => left().map(o => [o.x, o.y]).concat(m.mud.map(q => [q.x, q.y])).sort((a, b) => far(p, a[0], a[1]) - far(p, b[0], b[1])).slice(0, 3) });
    const t0 = s.clock; m.canWait = 0; yield () => { if (!left().length && !m.mud.length && !m.canWait) { m.canWait = s.clock; s.task(null, [['收拾乾淨', 1, '']]); note(s, '（都收好了。回神座上等。）'); } return s.clock - t0 >= SEC || !!m.wait; };
    m.wait = 0; m.canWait = 0; note(s); s.timer(null); s.task(null); s.set(null, { goal: null }); const dirty = m.mud.length, broke = left().length; m.junk.forEach(o => s.drop('fix' + o.id)); m.alone = false;
    s.light('dawn'); s.actor('miko', 33, 80, -90); m.busy = true; s.sfx(null, 'kz:geta', 33, 76); yield* s.walk('miko', 33, 58, 84); if (dirty) add(s, Math.min(24, dirty * 3), 'stain'); if (broke) { yield 0.8; add(s, Math.min(30, broke * 6), 'broken'); } m.mud = [];
    yield* come(s); yield* talk(s, TX.D.back6, { flags: { clean: !dirty && !broke } }); yield* linger(s); yield* norito(s, 'morning', { short: 1 }); yield* go(s); yield 1;
  }

  // ------------------------------------------------------------------ last
  const SEALS = [[24.4, 56.6], [43.4, 58.4], [46.8, 41.4], [22.9, 45.3]], YARD = [[30, 51.4], [36, 51.4], [30, 57], [36, 57], [23.4, 48.6], [43, 47.6]], NIGHT = 175;
  function* last(s) {
    const m = s.mem; let over = null;
    yield* open(s, 'kz7b', 'moon', { sub: '深夜', moon: true, set() { s.actor('miko', SPOT.seat[0], SPOT.seat[1], -90); s.pose('miko', P.SEIZA); m.seals = SEALS.map((q, i) => ({ id: 'seal' + i, x: Math.round(q[0] * T), y: Math.round(q[1] * T), on: true })); s.door('sealS', false); s.door('sealN', false); m.busy = true; m.round = 0; } });
    const tier = () => (m.sus < RULE.hot ? 0 : (m.sus < RULE.guard ? 1 : 2)), t1 = tier(); if (t1) hangBells(s, t1 > 1 ? HANG.concat(YARD) : HANG); m.free = true; m.canWait = 0;
    yield* norito(s, 'great'); m.busy = true;
    const open2 = () => m.seals.every(q => !q.on), tasks = () => s.task(null, [['天亮之前，離開神社', 0, ''], ['吹熄四處結界的火', open2() ? 1 : 0, open2() ? '' : 'E　' + m.seals.filter(q => !q.on).length + '／4']]);
    m.unseal = b => { const p = me(s); if (!b.on || p.sy.work) return; s.work(p, 5.2, 0, () => { if (!b.on) return; b.on = false; kz(s, 'unseal', b.x, b.y); s.sfx(null, 'blow', b.x / T, b.y / T); tasks(); if (tier() > 0) m.alarm = [b.x / T, b.y / T]; if (open2()) { s.door('sealS', true); s.door('sealN', true); note(s, '（結界開了。）'); s.sfx(null, 'kz:unseal'); s.run((function* () { yield 3; note(s); })()); } }); };
    m.onRing = b => { if (b.id !== 'suzu' || tier() > 0) m.alarm = [b.x / T, b.y / T]; }; tasks(); s.timer(null, NIGHT); const t0 = s.clock;
    s.set(null, { goal: p => (inHall(p) ? [] : (open2() ? [[33 * T, 62 * T], [33 * T, 27 * T]] : m.seals.filter(q => q.on).map(q => [q.x, q.y]))) });
    // 一輪一輪：間隔和範圍看現在是第幾階
    m.watch = s.run((function* () {
      yield 1; yield* sense(s, { t: 2 }); s.pose('miko', P.SEIZA);
      for (;;) {
        const t = tier(); s.pose('miko', P.SEIZA); s.sfx(null, 'kz:murmur', SPOT.seat[0], SPOT.seat[1]); yield s.until(() => !!m.alarm, [21, 15, 11][t]);
        if (m.alarm) { const q = m.alarm; m.alarm = null; s.bubble('miko', '……誰？', 1.6); s.pose('miko', 0); yield 0.9; yield* s.walk('miko', q[0], q[1] + (q[1] > 47 ? -1.4 : 1.2), 58); yield* scan(s, { from: 90, sec: 4.4, len: 130 }); m.alarm = null; yield* s.walk('miko', SPOT.seat[0], SPOT.seat[1], 52); s.look('miko', -90); yield 0.6; }
        yield* sense(s, { t: 2 }); s.pose('miko', P.SEIZA); yield 0.5;
        if (t && inHall(me(s))) yield* scan(s, { from: t > 1 ? -90 : -170, span: t > 1 ? 360 : 200, dir: 1, sec: t > 1 ? 5 : 3.6 });
        // 走出去的那一圈
        if (open2()) continue; const dark = m.seals.filter(q => !q.on), q = dark.length ? any(dark) : (m.round++ & 1 ? any(m.seals) : null); if (!q) continue;
        s.pose('miko', 0); yield* s.walk('miko', 33, 48.9, 58); yield* s.walk('miko', q.x / T + (q.x < 33 * T ? 1.3 : -1.3), q.y / T, 58); s.face('miko', q.x / T, q.y / T);
        if (!q.on && !open2()) { s.bubble('miko', '……滅了。', 2); yield 1.4; if (!q.on && !open2()) { q.on = true; kz(s, 'seal', q.x, q.y); s.sfx(null, 'kz:lit', q.x / T, q.y / T); tasks(); } } else yield 0.8;
        if (t) yield* scan(s, { from: 90, sec: 4.4, len: 140 }); yield* s.walk('miko', 33, 48.9, 58); yield* s.walk('miko', SPOT.seat[0], SPOT.seat[1], 54); s.look('miko', -90);
      }
    })());
    m.onTick = p => { const y = p.y / T; if (y > 65.5 || y < 25.4) over = over || 'out'; };
    let pale = false; yield () => { if (!pale && s.clock - t0 > NIGHT - 48) { pale = true; s.light('predawn'); m.moon = false; note(s, '（西邊的天空，開始有顏色了。）'); s.run((function* () { yield 4; note(s); })()); } return !!over || s.clock - t0 >= NIGHT; };
    m.calm = true; m.onTick = null; m.onRing = null; s.stop(m.watch); m.beam = null; s.timer(null); s.task(null); note(s); s.set(null, { goal: null }); s.door('sealS', true); s.door('sealN', true);
    const helps = [1, 2, 4, 8].filter(b => m.help & b).length, kind = over ? (m.sus < RULE.calm && helps >= RULE.helpNeed && !m.meat ? 'home' : 'seat') : 'white';
    if (!over) { s.light('dawn'); s.sfx(null, 'kz:dawn'); yield 1.6; } yield* shut(s, kind === 'white' ? 0.4 : 1.4); m.ending = kind; quiet(s); m.live = false; for (const k of s.actors.keys()) s.hide(k); s.clearProps();
    yield* film(s, kind === 'home' ? FILM.HOME : (kind === 'seat' ? FILM.SEAT : FILM.WHITE), { cap: TX.CAPTION[kind] || [] }); s.black(null, 1, 0, '', '', kind === 'white' ? 1 : 0); yield 0.6;
    s.set(null, { end: ['done', TX.CARD.done, '「' + TX.CARD[kind] + '」'] }); s.sfx(null, 'kz:wood'); yield 9999;
  }
  void free; void halt;
  return { prowl, calmDown, thief, siege, last, spawn, KIND, WAVES, JUNK, SEALS };
};
