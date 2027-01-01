'use strict';
/*
 * PIXEL ARENA V0.70 - 劇本《神無月》每一天的演出：一天一個 generator（s, part）；part 1 = 從那一天的後半段開始。
 * 共用的規則在 server/story-kannazuki.js（kit），另外幾段在 server/story-kannazuki-night.js。
 * 每天的骨架：開場（open）→ 自由的時間（free）→ 她來本殿（come）→ 祝詞、供品、說話 → 自由的時間 → 收場。
 */
module.exports = kit => {
  const { T, DT, P, SPOT, LAMPS, TX, RULE, FILM, CHORES, me, any, far, up, kz, note, add, come, go, norito, serve, line, talk, free, film, open, shut, linger, sense, routine, halt, gossip, sees, startled, onStage } = kit;
  const night = require('./story-kannazuki-night.js')(kit), D = TX.D;

  // ------------------------------------------------------------------ 參拜的人：走上來、許願、搖籤
  function* worship(s, id, o) {
    const m = s.mem, L = TX.LOTS[id], k = L.who; m.busy = true; halt(s);
    note(s, '有人來參拜'); s.sfx(null, 'kz:coin', SPOT.box[0], SPOT.box[1]);
    s.run(s.walk('miko', 36.4, 49.6, 56)); yield* s.walk(k, 33, 49.2, 34); s.look(k, -90); s.pose(k, P.BOW); yield 1; note(s);
    s.look('miko', -140); s.pose(k, P.CLAP); for (let i = 0; i < 2; i++) { s.sfx(null, 'kz:clap', 33, 49); yield 0.5; } s.pose(k, P.BOW);
    yield* sense(s, { t: 1.8 }); s.hold(); m.free = false; s.camera(null, 33, 48); yield 0.5;      // 看過去那邊：這一段不用操作
    for (const t of L.pray) yield* s.say({ who: k, text: t });
    s.camera(null, 41.4, 48);
    s.pose(k, 0); yield* s.walk(k, SPOT.lots[0] - 0.6, SPOT.lots[1] + 0.9, 40); s.look(k, -90); s.sfx(null, 'kz:lots', SPOT.lots[0], SPOT.lots[1]); s.pose(k, P.CLAP);
    // 決定掉出來的是哪一支（離太遠就管不到：隨便掉一支）
    let c = null; const p = me(s);
    s.offer(p, L.q, L.opts.map(t => [t, 0]), i => { c = i; }, 'lot'); yield () => c !== null; s.offer(p); s.sfx(null, 'kz:stick', SPOT.lots[0], SPOT.lots[1]); s.pose(k, 0); yield 0.8;
    m.lot = c; for (const t of L.re[c]) yield* s.say({ who: k, text: t });
    if (c === L.right) m.help |= o.bit; if (L.sus[c]) add(s, L.sus[c], 'lot'); else if (kit.know(s, L.own)) add(s, RULE.own, 'own');
    s.look('miko', 0); s.bubble('miko', L.after[c], 3.4); yield 2.2; s.camera(null); s.free(null, kit.ALLOW); m.free = true;
    m.leaver = s.run((function* () { yield* s.walk(k, 33, 50, 36); yield* s.walk(k, 33, 79, 34); s.hide(k); })()); m.busy = false; yield 1.5;
  }
  // 一天結束：回社務所
  function bed(s) { routine(s, CHORES.evening.slice(0, 5).concat([[[16.4, 39], 0, 1], [[16.4, 41], P.LIE, 999, null, 180]]), false); }
  const asleep = s => { const a = s.actors.get('miko'); return !!a && a.pose === P.LIE; };
  // 晚上自己的時間：她睡著以後就不會再感應（除非守夜）
  function* evening(s, sec) {
    const m = s.mem, guard = m.sus >= RULE.guard; s.light('moon'); m.moon = true; s.sfx(null, 'kz:cricket');
    if (guard) { kit.hangBells(s); m.busy = true; routine(s, [[[33, 42.6], 0, 1, null, 90], [[33, 42.6], P.SEIZA, 4, null, 90]], false); m.watch = s.run((function* () { yield 8; for (;;) { m.busy = false; yield* sense(s, { t: 1.8 }); yield 1; yield* kit.scan(s, { from: 90 }); s.pose('miko', P.SEIZA); yield 9; } })()); note(s, '她今天晚上不睡，坐在門口'); yield 3; note(s); } else bed(s);
    night.prowl(s); const roll = s.run((function* () { for (;;) { yield 0.5; if (!guard && asleep(s)) m.senseOn = false; } })());
    yield* free(s, sec, { least: 8, keep: true, sense: !guard }); m.senseOn = false; s.stop(roll); if (m.watch) s.stop(m.watch); if (m.sensing) yield () => !m.sensing;
  }

  // ================================================================== 十月一日
  function* day1(s, part) {
    const m = s.mem;
    if (part < 1) {
      if (!m.tries) yield* film(s, FILM.OPEN);
      yield* open(s, 'kz1', 'morning', { set() { [[31.4, 32.9, 7], [32.3, 33.1, 5], [34.7, 32.8, 6], [30.7, 33.6, 4]].forEach(q => m.mud.push({ x: q[0] * T, y: q[1] * T, r: q[2] })); s.actor('miko', 18.7, 36.1, -90); s.pose('miko', P.WIPE); gossip(s, 0); } });
      if (!m.tries) { yield* line(s, [TX.TIPS.wake, TX.TIPS.mud]); }
      yield* free(s, 175, { least: 12, steps: [[[18.7, 36.1], P.WIPE, 20, null, -90]].concat(CHORES.morning), loop: false, then() { s.put('miko', SPOT.office[0], SPOT.office[1], 0); } });
      yield* come(s, { tray: 1 }); yield* norito(s, 'morning', { first: 1 }); serve(s, ['sake', 'rice', 'mochi']); s.sfx(null, 'kz:tray', 33, 36);
      yield* talk(s, D.morning1); yield* linger(s); yield* go(s);
      yield* free(s, 80, { least: 8, steps: CHORES.noon }); yield* shut(s, 1);
    }
    yield* open(s, 'kz1b', 'dusk', { sub: '傍晚', set() { s.actor('miko', 19, 38.8, 0); s.actor('saeki', 33, 79.4, -90); gossip(s, 0); if (!m.offer.length) serve(s, ['sake', 'mochi']); } });
    m.leaver = s.run(s.walk('saeki', 33, 56, 21)); note(s, '（石階上有腳步聲。走得很慢。）'); s.run((function* () { yield 4; note(s); })());
    yield* free(s, 60, { skip: false, steps: CHORES.evening, until: () => m.leaver.done, keep: true }); m.senseOn = false; if (m.sensing) yield () => !m.sensing;
    yield* worship(s, 'saeki', { bit: 1 }); yield* go(s, [33, 49.4]);
    yield* come(s); m.offer = []; yield* talk(s, D.evening1, { vars: { lot: TX.LOTS.saeki.after[m.lot] } }); yield* norito(s, 'evening', { short: 1 }); serve(s, ['sake']); yield* linger(s); yield* go(s);
    yield* evening(s, 110);
  }

  // ================================================================== 十月三日
  function* day2(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz2', 'morning', { set() { s.actor('miko', 18.7, 36.1, -90); gossip(s, 1); } });
      yield* free(s, 45, { least: 5, steps: [[[18.7, 36.1], P.WIPE, 8, null, -90], [[20.4, 38.9], 0, 2]], loop: false });
      yield* come(s); yield* norito(s, 'morning'); serve(s, ['rice', 'sake']); yield* talk(s, D.morning2);
      // 光的方向：拿著的時候朝前面，放下來的時候慢慢轉
      m.busy = true; s.pose('miko', 0); yield* s.walk('miko', 34.6, 34.5, 40); s.look('miko', 180); yield 0.6; m.mirror = { x: 0, y: 0, a: Math.PI, held: 1, len: 128, half: 0.42, t: s.clock + 2 }; m.things = []; s.pose('miko', P.MIRROR);
      yield* s.walk('miko', 35.5, 43, 46); yield* s.walk('miko', 33, 48.9, 46); m.busy = false; note(s, '別讓鏡子照到'); s.run((function* () { yield 4; note(s); })());
      s.actor('natsu', 33, 70, -90); m.girl = s.run(girl(s));
      const put = (x, y, deg, sway) => { m.mirror.held = 0; m.mirror.x = x * T; m.mirror.y = y * T; m.mirror.base = deg * Math.PI / 180; m.mirror.sway = sway; m.mirror.t0 = s.clock; s.pose('miko', 0); m.things = [{ id: 'mir', kind: 'easel', x: Math.round(x * T), y: Math.round(y * T) }]; }, take = () => { m.mirror.held = 1; m.things = []; s.pose('miko', P.MIRROR); };
      m.onTick = () => { const q = m.mirror; if (q && !q.held) q.a = q.base + Math.sin((s.clock - q.t0) * 0.42) * q.sway; };
      const carry = (to, deg, sec, sway) => [to, P.MIRROR, 0.2, null, deg, 42, () => { put(to[0] + Math.cos(deg * Math.PI / 180) * 0.9, to[1] + Math.sin(deg * Math.PI / 180) * 0.9, deg, sway); void sec; }];
      routine(s, [carry([24.2, 54.8], 0, 0, 0.5), [[23.2, 55.4], P.WIPE, 20, 'water', -60, 30, null], [[24.2, 54.8], 0, 0.5, null, 0, 40, () => take()],
        carry([28, 50.6], -160, 0, 0.6), [[28.8, 51.2], P.WIPE, 22, null, 200, 30], [[28, 50.6], 0, 0.5, null, 180, 40, () => take()],
        carry([39, 55], 190, 0, 0.55), [[40, 55.6], P.WIPE, 22, null, 190, 30], [[39, 55], 0, 0.5, null, 190, 40, () => take()], [[33, 49.6], P.MIRROR, 0.5, null, -90, 42]], false);
      yield* free(s, 150, { skip: false, until: () => m.rt && m.rt.done, keep: true }); m.senseOn = false; if (m.sensing) yield () => !m.sensing;
      // 搬回來
      m.mirror.held = 1; m.things = []; s.pose('miko', P.MIRROR); m.busy = true; note(s, '她要把鏡子搬回本殿'); yield* s.walk('miko', 33, 49.4, 50); yield 1.2; note(s); yield* s.walk('miko', 33, 41, 34); yield* sense(s, { t: 1.8 }); s.pose('miko', P.MIRROR); yield* s.walk('miko', 34.8, 34.6, 34); m.mirror = null; m.onTick = null; s.pose('miko', 0); s.sfx(null, 'kz:tray', 33, 33.6);
      yield* s.walk('miko', SPOT.seat[0], SPOT.seat[1], 46); s.look('miko', -90); s.pose('miko', P.SEIZA); yield* talk(s, D.noon2); yield* linger(s); yield* go(s); yield* free(s, 40, { least: 4, steps: CHORES.noon }); yield* shut(s, 1);
    }
    yield* open(s, 'kz2b', 'dusk', { sub: '傍晚', set() { s.actor('miko', 19, 38.8, 0); gossip(s, 1); } });
    yield* free(s, 60, { least: 5, steps: CHORES.evening });
    yield* come(s, { tray: 1 }); yield* norito(s, 'evening'); serve(s, ['sake', 'rice']); yield* talk(s, D.evening2, { flags: { girl: !!(m.help & 2) } }); yield* linger(s); yield* go(s);
    yield* evening(s, 100);
  }
  // 場上有一樣可以用風推的東西
  function* girl(s) {
    const m = s.mem, o = { id: 'charm', kind: 'charm', x: 17.6 * T, y: 56.2 * T, vx: 0, vy: 0 }; m.push.push(o);
    yield* s.walk('natsu', 33.4, 59.4, 44); s.bubble('natsu', '不見了……護身符不見了……', 3); yield 2; yield* s.walk('natsu', 31, 57.6, 30); s.look('natsu', 180); s.pose('natsu', P.WEEP); s.sfx(null, 'kz:sob', 31, 57);
    for (let n = 0; n < 400; n++) {
      const q = s.body('natsu'); if (!up(s, 'natsu')) return;
      if (far(q, o.x, o.y) < 24) {
        m.push = m.push.filter(x => x !== o); m.help |= 2; s.pose('natsu', 0); kz(s, 'miracle', Math.round(q.x), Math.round(q.y)); s.sfx(null, 'kz:suzu', 31, 57.6); yield 1; s.bubble('natsu', '……咦？', 1.8); yield 1.9; s.pose('natsu', P.CLAP); s.bubble('natsu', '山神大人……！　謝謝！', 3); yield 2.6; s.pose('natsu', 0); yield* s.walk('natsu', SPOT.ema[0] - 1, SPOT.ema[1] + 0.4, 50); s.look('natsu', -90); yield 3; yield* s.walk('natsu', 33, 78, 54); s.hide('natsu'); return;
      }
      if (n === 200) s.bubble('natsu', '……到底在哪裡。', 2.6); yield 0.4;
    }
    s.pose('natsu', 0); yield* s.walk('natsu', 33, 78, 40); s.hide('natsu'); m.push = m.push.filter(x => x !== o);
  }

  // ================================================================== 十月八日
  function* day3(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz3', 'day', { set() { s.actor('miko', 19, 38.8, 0); gossip(s, 2); serve(s, ['sake', 'mochi'], 1); } });
      // 中間會走到比較遠的地方
      yield* free(s, 120, { least: 6, steps: [[[32, 50], P.SWEEP, 10, 'sweep', 60], [[33, 64], 0, 1], [[33, 82], 0, 1], [[37.4, 84.6], 0, 12, null, 0], [[33, 82], 0, 1], [[33, 64], 0, 1], [[15.6, 47.6], P.HANG, 12, 'hang', -90], ['office', 0, 1], [[16.6, 37], P.SEIZA, 20, 'office', 180]], loop: false, then() { s.put('miko', SPOT.office[0], SPOT.office[1], 0); } });
      // 同一段的後半
      s.light('dusk'); kit.lampsFor(s, 'dusk'); s.actor('mori', SPOT.lost[0], SPOT.lost[1], 90); s.pose('mori', P.COWER); note(s, '（山路那邊，有人在喊。）'); s.sfx(null, 'kz:call', 60, 46); m.road = s.run(postman(s)); night.prowl(s, 2);
      s.run((function* () { yield 4; note(s); })());
      yield* free(s, 125, { least: 14, steps: CHORES.evening, until: () => m.road.done && !up(s, 'mori') }); s.stop(m.road); s.hide('mori'); night.calmDown(s);
      yield* come(s); yield* norito(s, 'evening'); m.offer = []; yield* talk(s, D.evening3); if (m.sus >= RULE.hot) yield* talk(s, D.test); yield* linger(s); yield* go(s); yield* shut(s, 1);
    }
    yield* open(s, 'kz3b', 'moon', { sub: '入夜', moon: true, set() { s.actor('miko', 33, 48.9, -90); serve(s, ['mochi', 'sake'], 1); } });
    m.busy = true; yield* talk(s, D.leave3); m.busy = true; yield* s.walk('miko', 33, 63.4, 74); s.look('miko', 90); yield 0.5; kz(s, 'boom', 33 * T, 64 * T); s.hide('miko'); m.alone = true; yield 0.9;
    yield* film(s, FILM.RING); s.black(null, 0, 0.8); s.free(null, kit.ALLOW); m.free = true; yield 1;
    yield* night.thief(s);
    yield* come(s); if (m.flags.stolen) add(s, RULE.stolen, 'stolen'); m.offer = []; yield* talk(s, D.back3, { flags: { stolen: !!m.flags.stolen } }); serve(s, ['sake'], 1); yield* linger(s); yield* go(s); yield* evening(s, 60);
  }
  // 跟著燈走：下一盞亮了才往前
  function* postman(s) {
    const m = s.mem, lit = i => s.world.out.indexOf(i) < 0, L = LAMPS.road; let said = 0;
    s.run((function* () { for (;;) { yield 9; if (up(s, 'mori') && s.actors.get('mori').pose === P.COWER) s.bubble('mori', any(['有、有人在嗎……', '手電筒沒電了……', '剛剛那邊有東西在動……']), 2.6); } })());
    for (const i of L) { yield () => lit(i) || !up(s, 'mori'); if (!up(s, 'mori')) return; const l = s.map.lamps[i]; s.pose('mori', 0); if (!said++) { s.bubble('mori', '……燈亮了？', 2.2); yield 1; } const y = l.y / T; yield* s.walk('mori', i < 22 ? l.x / T : 58.9, i < 22 ? 71.8 : y, 46); s.pose('mori', P.COWER); yield 0.3; }
    s.pose('mori', 0); m.help |= 4; yield* s.walk('mori', 34, 72, 50); s.look('mori', -90); s.pose('mori', P.BOW); s.bubble('mori', '……謝謝您。', 2.6); yield 2.4; s.pose('mori', 0); yield* s.walk('mori', 33, 80, 54); s.hide('mori');
  }

  // ================================================================== 十月十三日
  const CROWD = [['c0', 42.9, 52.4, 20], ['c1', 42.6, 55.2, 0], ['c2', 43, 57.8, -20], ['c3', 47.4, 60.6, -80], ['c4', 50.4, 60.8, -90], ['c5', 53.4, 60.6, -100], ['c6', 42, 53.8, 0], ['c7', 49, 60.9, -90]];
  function* day4(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz4', 'day', { set() { s.actor('miko', 19, 38.8, 0); } });
      yield* free(s, 35, { least: 4, steps: [[[44.6, 49.6], P.HANG, 7, 'festival', -90], [[43.6, 48.4], P.WIPE, 6, null, -90], ['office', 0, 1]] });
      yield* come(s); yield* norito(s, 'morning', { short: 1 }); serve(s, ['sake', 'kaki'], 1); yield* talk(s, D.morning4); yield* linger(s); yield* go(s);
      s.actor('haruka', 33, 79.4, -90); m.leaver = s.run(s.walk('haruka', 33, 54, 36));
      yield* free(s, 60, { skip: false, steps: [[[56, 49.8], P.HANG, 8, 'festival', -90], [[44.6, 59.4], P.HANG, 8, 'festival', 180]], until: () => m.leaver.done, keep: true }); m.senseOn = false; if (m.sensing) yield () => !m.sensing;
      yield* worship(s, 'haruka', { bit: 8 });
      CROWD.forEach((q, i) => { s.actor(q[0], 31.6 + (i % 4), 76 + i * 0.5, -90); s.run((function* () { yield i * 1.1; yield* s.walk(q[0], q[1], q[2], 46 + (i % 3) * 6); s.look(q[0], q[3]); })()); });
      s.sfx(null, 'kz:flute'); note(s, '神樂要開始了。到神樂殿去'); s.set(null, { goal: p => (onStage(p) ? [] : [[SPOT.stage[0] * T, 60 * T]]) });
      yield* free(s, 42, { skip: false, sense: false, steps: [['office', 0, 6], [[44.2, 54.4], 0, 1], [[50.5, 54.5], P.BOW, 5, null, 90]], loop: false, until: () => m.rt && m.rt.done, keep: true });
      yield* kagura(s); yield* shut(s, 1.2); for (const q of CROWD) s.hide(q[0]); s.light('dusk'); kit.lampsFor(s, 'dusk'); s.put('self', SPOT.throne[0], SPOT.throne[1] + 1, 90); s.put('miko', 33, 47.9, -90); s.black(null, 0, 1); yield 0.6; s.free(null, kit.ALLOW); m.free = true;
      yield* come(s); yield* talk(s, D.evening4, { vars: { kagura: m.bad ? '你今天慢了半拍。' : '今天的鈴，全部都對。' } }); yield* norito(s, 'evening', { short: 1 }); yield* linger(s); yield* go(s); yield* shut(s, 1);
    }
    yield* open(s, 'kz4b', 'moon', { sub: '夜裡', moon: true, set() { s.actor('miko', 19, 38.8, 0); s.actor('gonzo', 33, 79.4, -90); m.offer = []; } });
    routine(s, [[[36, 50], 0, 2], [[44.4, 54], P.SWEEP, 12, null, 0], [[36, 58], 0, 1], ['office', 0, 1], [[16.4, 39], 0, 1], [[16.4, 41], P.LIE, 999, null, 180]], false);
    m.leaver = s.run((function* () { yield 9; yield* s.walk('gonzo', 33, 49.1, 40); s.look('gonzo', -90); s.pose('gonzo', P.BOW); yield 1.4; s.bubble('gonzo', '山神大人，託您的福，打到一頭大的。', 3.2); yield 3.4; s.pose('gonzo', 0); m.offer.push({ id: 'meat', kind: 'meat', x: 33 * T, y: 44.9 * T, good: false }); s.sfx(null, 'kz:tray', 33, 45); s.bubble('gonzo', '最好的一塊，給您放這裡了。', 3); yield 3; yield* s.walk('gonzo', 33, 79, 44); s.hide('gonzo'); })());
    yield* free(s, 34, { skip: false, keep: true, until: () => m.offer.length > 0 }); yield* line(s, '（聞得到。）'); night.prowl(s); yield* free(s, 95, { least: 12, keep: true, until: () => m.meat && m.ate.indexOf('meat') >= 0 && s.clock > (m.fed || (m.fed = s.clock)) + 5 });
  }
  /*
   * 神樂：四段，每段先跳（中央那一圈會移動），再三下鈴。一拍 0.9 秒，前面兩下太鼓是預備。
   * 沒有到台上、沒搖、搖錯 = 沒中；站在中央那一圈裡會被淨化
   */
  const BEAT = 0.9, FLOOR = [[50.5, 54.5, 30], [47.6, 52, 30], [53.3, 56.9, 32], [50.5, 54.5, 42]];
  function* kagura(s) {
    const m = s.mem, a = s.actors.get('miko'); m.busy = true; halt(s); s.free(null, kit.ALLOW); m.free = true; m.stageBell = true; m.bad = 0; m.hits = 0; let n = 0;
    yield* s.walk('miko', 50.5, 54.5, 46); yield* sense(s, { t: 1.6, at: () => near(s) }); s.pose('miko', P.DANCE); m.dance = { x: a.p.x, y: a.p.y, r: 26, t: 0 }; s.set(null, { goal: null }); note(s); s.sfx(null, 'kz:kagura', 50.5, 54.5);
    for (let k = 0; k < 4; k++) {
      const f = FLOOR[k]; s.run(s.slide('miko', f[0], f[1], 2.4)); const t0 = s.clock;
      yield () => { const q = s.clock - t0; m.dance.x = a.p.x; m.dance.y = a.p.y; m.dance.r = Math.round(m.dance.r + (f[2] - m.dance.r) * 0.04); a.want = q * 2.6 * (k & 1 ? -1 : 1); return q >= 4.6; };
      // 兩下太鼓、三下鈴。搖鈴的時間是瀏覽器量的（送 ['beat', 第幾下, 差幾秒]）；沒送的話照鈴真的響的那一刻算
      const base = s.clock + BEAT * 2, n0 = n, got = [null, null, null], set = (i, off) => { if (i >= 0 && i < 3 && near(s) && (got[i] === null || Math.abs(off) < got[i])) got[i] = Math.abs(off); };
      m.onBeat = (id, off) => set(id - n0 - 1, off); m.onRing = b => { if (b.id === 'stage') { const i = Math.max(0, Math.min(2, Math.round((s.clock - base) / BEAT))); set(i, s.clock - base - i * BEAT); } };
      const cue = i => { m.beat = [n0 + i + 1, Math.round((base + i * BEAT - s.clock) * 100) / 100]; }; cue(0);
      for (let i = 0; i < 2; i++) { s.sfx(null, 'kz:taiko', 50.5, 54.5); yield BEAT; }
      for (let i = 0; i < 3; i++) {
        n++; if (m.autoBeat !== undefined) got[i] = m.autoBeat; yield () => s.clock >= base + i * BEAT + 0.4;
        const r = got[i] === null || got[i] > 0.42 ? 2 : (got[i] > 0.2 ? 1 : 0); kz(s, 'beat', n, r); if (r === 2) { if (m.bad++ < RULE.beatMax) add(s, RULE.beat, 'beat'); } else { m.hits++; s.sfx(null, 'kz:bell', 50.5, 48.8); }
        if (i < 2) cue(i + 1);
      }
      m.onBeat = null; m.onRing = null;
      m.beat = null; yield 0.5;
    }
    m.dance = null; m.stageBell = false; s.pose('miko', P.BOW); s.sfx(null, 'kz:cheer', 48, 60); for (const q of CROWD) if (up(s, q[0])) s.pose(q[0], P.CLAP); yield 2.6; s.pose('miko', 0); for (const q of CROWD) if (up(s, q[0])) s.pose(q[0], 0); m.busy = false;
  }
  const near = s => { const p = me(s); return !!p && far(p, SPOT.stage[0] * T, SPOT.stage[1] * T) < 150; };

  // ================================================================== 十月二十日
  function* day5(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz5', 'morning', { set() { s.actor('miko', 19, 38.8, 0); gossip(s, 4); } });
      yield* free(s, 30, { least: 4, steps: [[[18.7, 36.1], P.WIPE, 20, null, -90]], loop: false });
      yield* come(s, { tray: 1 }); yield* norito(s, 'morning'); serve(s, ['sake', 'rice']); yield* talk(s, D.morning5, { flags: { meat: m.meat } }); yield* linger(s); yield* go(s);
      yield* free(s, 105, { least: 8, steps: [[[33, 55], P.SWEEP, 9, 'sweep', 90], [[41.2, 51], P.WIPE, 6, null, -90], [[21.5, 55.2], P.WIPE, 7, 'water', -90], [[33, 66], P.SWEEP, 9, null, 90]], then() { s.put('miko', 36, 58, 90); } });
      yield* deer(s); yield* shut(s, 1);
    }
    yield* open(s, 'kz5b', 'dusk', { sub: '傍晚', set() { s.actor('miko', 19, 38.8, 0); if (part) m.pass = true; } });
    yield* free(s, 45, { least: 5, steps: CHORES.evening });
    yield* come(s, { tray: 1 }); yield* norito(s, 'evening'); yield* talk(s, D.evening5); serve(s, ['half', 'sake']); if (m.sus >= RULE.hot) yield* talk(s, D.test); yield* linger(s); yield* go(s);
    yield* evening(s, 90);
  }
  // 一個地方一個地方走過去，每個地方問一句
  const STOP = { seat: [33, 39.6], stage: [43.6, 54.4], kaki: [44.2, 17], torii: [33, 60.4] }, TRAIL = { seat: [35.6, 42.4], stage: [41.4, 52.4], kaki: [39.6, 19], torii: [34.6, 52.6] };
  function* deer(s) {
    const m = s.mem; m.busy = true; halt(s); note(s, '從出雲來的神使到了。回本殿去'); s.actor('deer', 33, 78, -90); s.sfx(null, 'kz:hoof', 33, 70); s.run(s.walk('miko', 35, 58, 50));
    yield* s.walk('deer', 33, 60, 62); s.look('miko', 180); s.pose('miko', P.BOW); yield 1.4; s.pose('miko', 0); note(s); let at = '', good = 0;
    for (const q of TX.DEER) {
      if (q.at !== at) { at = q.at; const a = STOP[at], b = TRAIL[at]; const h = s.run((function* () { yield 0.7; yield* s.walk('miko', b[0], b[1], 58); s.face('miko', 'deer'); })()); s.set(null, { goal: p => { const w = s.body('deer'); return w && far(p, w.x, w.y) > 90 ? [[w.id]] : []; } }); yield* s.walk('deer', a[0], a[1], 60); s.look('deer', at === 'seat' ? -90 : 90); yield h; yield s.until(() => far(me(s), a[0] * T, a[1] * T) < 120, 30); s.set(null, { goal: null }); if (at === 'seat') yield* sense(s, { t: 1.6 }); const w = me(s); s.face('deer', w.x / T, w.y / T); }
      yield* talk(s, [q], { who: 'deer', judge: k => { if (k !== 'no') good++; kz(s, 'deer', k === 'no' ? 0 : 1); } });
    }
    m.pass = good >= 3; s.face('deer', 'miko'); yield* s.walk('miko', 34.8, 58.6, 60); s.face('miko', 'deer'); s.hold(); m.free = false; yield* line(s, m.pass ? TX.DEEROUT.good : TX.DEEROUT.bad, 'deer'); if (!m.pass) { yield* line(s, '（她轉過頭，看了本殿一眼。）'); add(s, RULE.deer, 'deer'); } s.free(null, kit.ALLOW); m.free = true;
    s.pose('miko', P.BOW); yield* s.walk('deer', 33, 78, 70); s.hide('deer'); s.pose('miko', 0); m.busy = false;
  }

  // ================================================================== 十月二十七日
  function* day6(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz6', 'dusk', { set() { s.actor('miko', 19, 38.8, 0); serve(s, ['sake', 'kaki'], 1); } });
      yield* free(s, 75, { least: 6, steps: CHORES.noon });
      yield* come(s); m.offer = []; yield* norito(s, 'evening', { short: 1 }); yield* talk(s, D.leave6); m.busy = true; s.pose('miko', 0); yield* s.walk('miko', 33, 49, 70); yield* s.walk('miko', 33, 63.4, 90); s.look('miko', 90); yield 0.5; kz(s, 'boom', 33 * T, 64 * T); s.sfx(null, 'kz:boom', 33, 64); s.hide('miko'); yield 2; yield* shut(s, 1);
    }
    yield* night.siege(s);
  }

  // ================================================================== 十月三十一日
  function* day7(s, part) {
    const m = s.mem;
    if (part < 1) {
      yield* open(s, 'kz7', 'dusk', { set() { s.actor('miko', 19, 38.8, 0); serve(s, ['sake', 'kaki'], 1); } });
      yield* free(s, 95, { least: 6, steps: [[[30.6, 47.6], P.ROPE, 9, null, -90], [[35.6, 47.6], P.ROPE, 9, null, -90], [[33, 60.8], P.ROPE, 9, 'rope', 90], [[33, 29], P.ROPE, 8, null, -90]] });
      yield* come(s); m.offer = []; yield* talk(s, D.dusk7); if (m.sus >= RULE.hot) yield* talk(s, D.test); yield* shut(s, 1);
    }
    yield* night.last(s);
  }
  void DT; void sees; void startled;
  return [day1, day2, day3, day4, day5, day6, day7];
};
