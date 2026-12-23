'use strict';
/*
 * PIXEL ARENA V0.14 - 劇本《長冬》：第三天（早晨 third、下午 wall、入夜 watch、深夜 late）
 *
 * 角色、文件、共用的小工具（kit）在 server/story-winter.js 和 story-winter-common.js；後進來的那一位自己的部分在 server/story-winter-two.js；
 * 對打在 server/story-fight.js。對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有閒聊、路過聽到的話、任務紙條和按鍵提示。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { third, wall, watch, late }（每一場一個 generator）。每一場都可以從選單直接開始（cold）。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE, IN = CFG.IN;

// ------------------------------------------------------------------ 站位（沒有人落單：都是兩個兩個一起）
const OLD = [4.4, 31.2], REST = [4.5, 32.55], ROPE = [8.85, 22], DOORWAY = [17.5, 38], TABLE = [56.4, 16.95], DUMP = [45.7, 20.4];
const FOLK = {
  commander: [16, 15.9, 90, 0], veteran: OLD.concat([0, P.GROUND]), cook: [63.4, 12.65, -90, P.STIR], g8: [64.8, 13, 180, 0],
  g1: [60.6, 26.5, -80, P.KNEEL], g2: [62.1, 26.6, -110, 0], g3: [30.6, 25.4, 0, P.HIT], g4: [32.1, 25.9, 180, 0],
  g5: [41.8, 20.6, 20, 0], g6: [42.6, 21.6, -40, 0], g7: [27.2, 14.6, -90, 0]
};
const DAY = { day: 3, on: 16, k: 1, ate: 2, folk: FOLK, shy: ['veteran', 'cook', 'g1', 'g2', 'g3', 'g4', 'g7', 'g8'] };
const PATROL = '去西牆巡一圈';
const FIRESIDE = { 'by:g5': [36.6, 21.4, 180, P.WARM], 'by:g6': [31.4, 21.4, 0, P.SIT] };

module.exports = kit => {
  const { at, place, clear, doors, goTo, lead, mate, noDoc, cut, papers, chatter, tally, reap, dist, isLead, inside, seen, aside, near, up, dress, whispers, raid, retreat, indoors, hints, walkabout, MOBS, SEATS, TALK, MURMUR } = kit;

  // ------------------------------------------------------------------ 閒聊（先來的找他們說話時）
  const WORDS = {
    g1: ['沒、沒有包袱。這、這是柴。'],
    g2: ['我、我們兩個一起的。你、你不用過來。'],
    g3: ['我、我陪他。', '我們都兩個兩個一起……沒、沒什麼。'],
    g4: ['劈、劈柴。人多比較快。'],
    g7: ['表、表上寫的，不是我說的。'],
    g8: ['鍋、鍋子很燙，你別過來。'],
    cook: ['碗、碗不夠了。你、你的我另外收。'],
    veteran: ['你、你怎麼上來了……指揮官好像在找你。'],
    recruit: ['我、我還有事。'],
    'by:g5': TALK.g1.slice(1), 'by:g6': [MURMUR[0][1][1], TALK.veteran[2]], 'by:cook': TALK.cook.slice(2), 'by:medic': TALK.medic.slice(2)
  };
  const WHISPER = [[['g1', '繩子綁好了。'], ['g2', '噓。']], [['g3', '……別回頭。']], [['g7', '「不用排了」。']], [['g4', '他看過來了沒？'], ['g3', '還沒。']]];
  const daytime = s => s.world.scene === 'third' || s.world.scene === 'wall';
  function company(s) { place(s, FIRESIDE); s.run(whispers(s, WHISPER, () => daytime(s))); }

  // 他用過的碗：等他走遠一點，兩個人一起進來拿走，丟到外面的雪地裡
  function* bowls(s) {
    yield () => { const p = lead(s); return !p || dist(p, TABLE[0], TABLE[1]) > 74; };
    s.stand('g5'); s.stand('g6');
    s.run(s.walk('g6', 48.7, 18.9, 62));
    yield* s.walk('g5', 57.7, 17.7, 66);
    s.look('g5', 200); yield 0.4; s.mark(null, 'used'); s.item('g5', ITEM.BOWL); s.pose('g5', P.CUP); s.sfx(null, 'clink', TABLE[0], TABLE[1]); yield 0.35;
    s.run((function* () { yield 0.5; yield* s.walk('g6', 44.7, 19.7, 64); s.look('g6', 60); })());
    yield* s.walk('g5', DUMP[0] - 0.4, DUMP[1] - 1, 66); s.look('g5', 80); yield 0.3;
    s.item('g5', 0); s.pose('g5', 0); s.mark(null, 'dump', MARK.EMPTY, DUMP[0], DUMP[1]); s.sfx(null, 'drop', DUMP[0], DUMP[1]); s.emit(null, 'puff', DUMP[0] * T, DUMP[1] * T); yield 0.6;
    s.shy('g5', { r: 78, speed: 52 }); s.shy('g6', { r: 78, speed: 52 });
  }
  const dumped = s => { s.mark(null, 'dump', MARK.EMPTY, DUMP[0], DUMP[1]); s.mark(null, 'dump1', MARK.EMPTY, DUMP[0] + 0.7, DUMP[1] + 0.35); s.mark(null, 'dump2', MARK.EMPTY, DUMP[0] - 0.55, DUMP[1] + 0.6); };

  // ------------------------------------------------------------------ 入夜：背著包袱的兩個人
  /*
   * st.run[代號] = 演到哪裡：'wait' 還沒動身 → 'way' 往繩子走 → 'rope' 到了繩子底下 → 'wall' 在牆上想辦法翻出去 → 'down'。
   * 外面那道牆結了冰：爬到一半就滑下來，換一段再試；先來的那位靠近了就先閃開。
   */
  function pack(s, st) {
    st.run = { g1: 'wait', g2: 'wait' };
    ['g1', 'g2'].forEach((k, i) => {
      const a = s.actors.get(k); s.stand(k); s.pose(k, 0); s.item(k, ITEM.PACK); s.guise(k, 'lead', 'st_raider' + (i + 1));
      a.foe = true; a.p.maxHp = a.p.hp = 70; a.flee = { from: 'shield', r: 74, speed: 50 };
      a.onHurt = () => { s.emit('lead', 'glyph', a.p.id, [2 + i], 1.6); s.sfx('lead', 'voice', a.p.x / T, a.p.y / T); };
      a.onDown = (v, by) => { st.run[k] = 'down'; st.two++; reap(s, k, 'mob' + i, by); };
    });
  }
  const TRY = [[3], [2, 2], [2], [2, 3]];                     // 先來的那位聽到的（幾個字）；後來的那位看到的是 story-winter-two.js 的 cry
  function* escape(s, st, k, i) {
    const a = s.actors.get(k), alive = () => a.p.alive && st.run[k] !== 'down';
    const shout = () => { const n = (st.cry = (st.cry || 0) + 1) % TRY.length; if (kit.two) s.bubble(k, kit.two.cry.rope[n], 1.8, 'mate'); s.emit('lead', 'glyph', a.p.id, TRY[n], 1.7); s.sfx('lead', 'voice', a.p.x / T, a.p.y / T); };
    // 上繩子
    s.stand(k); s.pose(k, P.CLIMB); s.look(k, 180); s.sfx(null, 'cloth', 8, 22);
    yield* s.slide(k, 6.05, 22 + (i ? 0.5 : -0.5), 1.7);
    if (!alive()) return;
    st.run[k] = 'wall'; st.up = st.up || s.clock;
    let y = 22;
    while (alive()) {
      // 離他遠一點、又不要太遠的一段牆
      const L = lead(s), ly = L ? L.y / T : 22; let best = y, bs = -1e9;
      for (let n = 0; n < 9; n++) { const q = 11 + Math.random() * 28, m = Math.min(9, Math.abs(q - ly)) * 2 - Math.abs(q - a.p.y / T) + Math.random() * 3; if (m > bs) { bs = m; best = q; } }
      y = best;
      let there = false;
      s.pose(k, 0); s.slip(k, { to: () => [4.5 * T, y * T], there: () => { there = true; }, speed: 52, near: 60 });
      yield s.until(() => there || !alive(), 5);
      if (!alive()) return;
      if (!there) continue;
      // 往上爬：他靠近就放手
      s.stand(k); s.look(k, 180); s.pose(k, P.CLIMB); s.sfx(null, 'scrape', 3.8, y);
      const x0 = a.p.x, y0 = a.p.y, t0 = s.clock, sec = 1.5;
      for (;;) {
        yield CFG.DT; if (!alive()) return;
        const u = Math.min(1, (s.clock - t0) / sec); a.p.x = x0 - 9 * u; a.p.y = y0; a.p.hFrom = s.room.tick;
        if (u >= 1 || s.close(lead(s), a.p, 40)) break;
      }
      s.emit(null, 'puff', a.p.x, a.p.y); s.sfx(null, 'snow', 4, y); if (Math.random() < 0.6) shout();
      yield* s.slide(k, 4.7, y, 0.22);
      if (!alive()) return;
      s.pose(k, 0); yield 0.25;
    }
  }
  // 沒有人帶的時候：兩個人自己從院子那邊摸過來
  function* sneak(s, st, k, i) {
    const a = s.actors.get(k); st.run[k] = 'way';
    if (!seen(s, a.p) && dist(a.p, ROPE[0], ROPE[1]) > 330) { s.put(k, 23.5 + i, 25 + i * 0.6, 200); s.item(k, ITEM.PACK); }
    let there = false;
    s.slip(k, { to: () => [(ROPE[0] + i * 0.3) * T, (ROPE[1] + (i ? 0.5 : -0.5)) * T], there: () => { there = true; }, speed: 54, near: 66 });
    yield s.until(() => there || !a.p.alive, 16);
    if (!a.p.alive) return;
    if (!there) s.put(k, ROPE[0], ROPE[1] + (i ? 0.5 : -0.5), 180);
    yield* escape(s, st, k, i);
  }

  // 鐘響了：廣場那邊也有人衝出來
  function alarm(s, st) {
    st.bell = s.clock; let n = 0;
    for (const [x, y] of [[29, 25.4], [40.4, 24], [30.4, 13.2], [41, 16], [36, 27.4], [26, 18]]) {
      const key = MOBS.find(k => !up(s, k)); if (!key || n >= 4 || dist(lead(s), x, y) < 270) continue;
      const a = s.actor(key, x, y, 0); a.foe = true; a.p.hp = a.p.maxHp; a.onDown = () => { st.down++; };
      s.item(key, [ITEM.AXE, ITEM.SWORD, ITEM.SPEAR][n % 3]); s.hunt(key, { reach: n % 3 === 2 ? 27 : 21, speed: 56 }); n++;
    }
  }

  // ==================================================================
  return {
    // ================================================================ 早晨，食堂
    *third(s) {
      yield* cut(s, 1.2);
      s.scene('third', 3, 'murk');
      dress(s, DAY); s.show('cook', 'mate'); s.show('g8', 'mate');
      s.black('lead', 1, 0, '第三天'); s.black('mate', 1, 0, '第十六天');
      at(s, 'shield', SEATS.shield); s.pose('shield', P.SIT); s.hold('lead'); s.camera('lead', 54.2, 14.6);
      at(s, 'by:cook', [58, 16.9, 180, P.CUP]); s.mark(null, 'used', MARK.EMPTY, TABLE[0], TABLE[1]); dumped(s); s.mark(null, 'dump');
      if (mate(s) && kit.two) s.mem.two = s.run(kit.two.cover(s)); else { at(s, 'recruit', [43, 26.8, 60, P.SHOVEL]); s.shy('recruit', { r: 78, speed: 54 }); }
      yield 2.7;
      s.black(null, 0, 1.6);
      yield 2.6;
      s.face('shield', 51, 11.4); s.camera('lead', 52.2, 13.4); yield 1.4;
      s.face('by:cook', 'shield');
      yield* s.say(TX.glass0, { to: 'lead', gap: 0.5 });
      s.face('shield', 'by:cook'); s.camera('lead', 54.6, 15.4);
      yield* s.say(TX.glass1, { by: 'by:cook', gap: 0.5 });
      s.pose('shield', 0); s.camera('lead'); s.free('lead', 0);
      company(s); papers(s, 3); chatter(s, WORDS, 3); s.run(bowls(s));
      s.run((function* () { yield () => { const p = lead(s); return !p || (!inside(s, p, 'mess') && dist(p, 54, 16.5) > 210); }; s.hide('by:cook'); s.show('cook'); s.show('g8'); yield () => dist(lead(s), 35.7, 36) > 270; at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]); })());
      s.task('lead', [[PATROL]]); s.set('lead', { goal: () => [[(OLD[0] + 0.9) * T, OLD[1] * T]] });
      yield () => { const p = lead(s); return !!p && !p.sy.doc && p.x < 38 * T; };
    },

    // ================================================================ 下午，西牆
    *wall(s) {
      const cold = s.world.scene !== 'third', L = () => lead(s);
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, DAY); dumped(s); for (const k of ['g5', 'g6']) s.shy(k, { r: 78, speed: 52 });
        s.put('shield', 33, 19.4, 180);
        if (mate(s)) s.put('recruit', 57.6, 28.6, -30); else { at(s, 'recruit', [43, 26.8, 60, P.SHOVEL]); s.shy('recruit', { r: 78, speed: 54 }); }
        at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]);
      }
      s.scene('wall', 3, 'ashen');
      if (cold) { company(s); papers(s, 3); chatter(s, WORDS, 3); s.free('lead', 0); s.black(null, 0, 1.4); if (mate(s) && kit.two) s.mem.two = s.run(kit.two.pact(s)); }
      s.task('lead', [[PATROL]]);
      s.set('lead', { goal: () => [[(OLD[0] + 0.9) * T, OLD[1] * T]] });
      // 牆上那一位
      s.drop('talk:veteran');
      const old = s.actors.get('veteran');
      at(s, 'by:veteran', [OLD[0], OLD[1], 0, P.SNOWED]); s.show('veteran', 'mate'); s.stand('veteran');
      const settle = () => { s.hush(old.talk); at(s, 'veteran', [OLD[0], OLD[1], 0, P.SNOWED]); s.mem.still = true; };
      const still = s.run((function* () {
        yield () => !old.talk;
        yield* goTo(s, 'veteran', [OLD[0], OLD[1], 0, P.GROUND, 40]);
        yield s.until(() => !s.close(mate(s), old.p, 250), 9);
        settle();
      })());
      yield () => { const p = L(); return !!p && !p.sy.doc && p.x < 6.9 * T && dist(p, OLD[0], OLD[1]) < 42; };
      s.hush(L()); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.mem.quiet = true;
      if (!still.done) { s.stop(still); settle(); }
      aside(s, 5.85, 31.9);
      yield* s.walk('shield', 5.85, 31.9, 48); s.face('shield', 'by:veteran');
      yield 0.6;
      yield* s.say(TX.wall0, { to: near(s, OLD[0], OLD[1], 130), wait: 'lead', gap: 1 });
      s.face('by:veteran', 'shield');
      yield 0.4;
      yield* s.say(TX.wall1, { by: 'by:veteran', gap: 0.4 });
      aside(s, REST[0], REST[1]);
      yield* s.walk('shield', REST[0], REST[1], 44); s.look('shield', 0); yield 0.25;
      s.pose('shield', P.GROUND); s.seem('shield', 'mate', { pose: P.KNEEL, item: 0, deg: -90 }); s.sfx(null, 'snow', REST[0], REST[1]);
      yield 0.9;
      yield* s.say(TX.wall2, { by: 'by:veteran', gap: 0.5 });
      // 一人一半
      s.item('by:veteran', ITEM.JERKY); s.pose('by:veteran', P.SIT); yield 0.5;
      s.item('shield', ITEM.JERKY); s.sfx('lead', 'cloth', REST[0], REST[1]); yield 0.5;
      let ate = false;
      const eat = p => { s.ask(p, null); s.look('by:veteran', 0); s.pose('by:veteran', P.EAT); s.sfx(null, 'chew', REST[0], REST[1]); s.work(p, 3, P.EAT, q => { q.sy.pose = P.GROUND; ate = true; }); };
      s.ask(L(), '吃', eat);
      yield s.until(() => ate, 45);
      if (!ate) { if (!L().sy.work) eat(L()); yield () => ate; }
      yield 0.5;
      s.black('lead', 1, 1.7); yield 2.4;
      s.hide('by:veteran'); s.hide('veteran'); s.item('shield', 0);
      s.lay('mate', 'veteran', OLD[0] * T, (OLD[1] - 0.15) * T, -0.5);
      s.mark('lead', 'dent', MARK.DENT, OLD[0], OLD[1], 0); s.mark(null, 'legend', MARK.BOOK, OLD[0] + 0.15, OLD[1] + 0.2, 25);
      s.light('evening');
      s.hide('by:g5'); s.hide('by:g6'); s.hide('by:medic');
      const grown = tally(s, 1, 3); s.mend('shield', 90, 3);
      yield 1.6;
      s.black('lead', 0, 2.2); yield 2.5;
      if (grown) kit.grew(s, L().id, grown);
      yield 1.1;
      s.pose('shield', 0); s.seem('shield', 'mate'); s.free('lead', 0);
      let read = false;
      s.prop('legend', { x: OLD[0] + 0.15, y: OLD[1] + 0.2, r: 30, text: '翻開冊子', show: p => isLead(p) && !read, use: p => s.read(p, 'legend', () => { read = true; }) });
      yield s.until(() => read, 45);
      yield () => !L().sy.doc;
      s.drop('legend');
      yield 0.9;
      if (mate(s)) yield s.until(() => !mate(s) || s.mem.sent, 25);      // 另一位的話還沒傳完：天晚一點再黑
    },

    // ================================================================ 入夜，西牆
    *watch(s) {
      const cold = s.world.scene !== 'wall', L = () => lead(s), st = { down: 0, two: 0, run: null, up: 0, bell: 0 };
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, Object.assign({}, DAY, { ate: 3 })); dumped(s); s.hide('veteran'); s.put('shield', 5.3, 29.6, 0);
        s.lay('mate', 'veteran', OLD[0] * T, (OLD[1] - 0.15) * T, -0.5);
        s.mark('lead', 'dent', MARK.DENT, OLD[0], OLD[1], 0); s.mark(null, 'legend', MARK.BOOK, OLD[0] + 0.15, OLD[1] + 0.2, 25);
        if (mate(s)) s.put('recruit', 57.6, 28.6, -30);
      }
      s.scene('watch', 3, 'night', true); s.mem.quiet = true; s.mem.night = st;
      // 天黑了，大家都進屋裡去（有人在旁邊看著就自己走，沒有人看到就直接收）
      indoors(s, ['cook', 'commander', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'by:g5', 'by:g6', 'by:medic', 'by:cook'].concat(mate(s) ? [] : ['recruit']));
      s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); indoors(s, ['recruit']); };
      if (cold) { s.free(null, 0); s.black(null, 0, 1.4); }
      s.task('lead', [[TX.duskTask]]);
      s.free('lead', IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3);
      s.set('lead', { goal: p => (st.bell && s.clock < st.bell + 16 ? [[34 * T, 17 * T]] : (p.x < 8 * T ? [] : [[5.4 * T, 27 * T]])) });
      pack(s, st);
      const tip = s.run(hints(s, st, TX.duskTask, [IN.SKILL, IN.SKILL3]));
      yield 2.4;
      const done = () => st.two >= 2;
      s.run(raid(s, st, [3, 4, 4, 4, 4, 3, 3, 3, 3], 1, 12, done));
      // 那兩個人
      if (mate(s) && kit.two) s.run(kit.two.night(s, st, { escape, sneak, alarm }));
      else { yield s.until(() => st.down >= 5, 22); s.run(sneak(s, st, 'g1', 0)); s.run((function* () { yield s.until(() => st.run.g1 === 'down', 5); yield 1.5; yield* sneak(s, st, 'g2', 1); })()); }
      const t0 = s.clock;
      yield () => done() || s.clock > Math.max(t0 + 60, st.up || 0) + (mate(s) ? 110 : 75);
      if (!done()) {                                          // 一直沒有遇上：畫面暗一下，這一夜就這樣過去
        s.hold('lead'); s.black('lead', 1, 0.8); yield 1.1;
        for (const k of MOBS) s.hide(k);
        for (const k of ['g1', 'g2']) if (up(s, k)) { const a = s.actors.get(k); if (a.p.x > 8 * T) s.put(k, 5.2, 24 + st.two * 1.8, 0); s.room.damage(a.p, L(), 999, { kind: 'melee', w: L().w, dir: 0, kb: 0, stun: 0, x: a.p.x, y: a.p.y }); if (up(s, k)) { a.p.alive = false; a.onDown(a.p, L()); } }
        s.put('shield', 5.4, 26.6, 180); yield 0.8; s.free('lead', 0); s.black('lead', 0, 1.4); yield 1.2;
      }
      s.stop(tip);
      for (const k of MOBS) if (up(s, k)) s.run(retreat(s, k));
      s.task('lead'); s.set('lead', { goal: null, allow: 0 }); s.calm(L());
      yield 2.6;
    },

    // ================================================================ 深夜，回房
    *late(s) {
      const cold = s.world.scene !== 'watch', L = () => lead(s);
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, Object.assign({}, DAY, { k: 3, ate: 5 })); dumped(s); clear(s); s.put('shield', 9.4, 31, 0);
        s.lay('mate', 'veteran', OLD[0] * T, (OLD[1] - 0.15) * T, -0.5); s.mark(null, 'legend', MARK.BOOK, OLD[0] + 0.15, OLD[1] + 0.2, 25);
        s.free('lead', 0); s.black('lead', 0, 1.4);
      }
      s.scene('late', 3, 'night'); s.mem.quiet = true;
      s.mem.take = () => {};
      for (const h of s.mem.leaving || []) s.stop(h);
      for (const k of Array.from(s.actors.keys())) s.hide(k);
      doors(s, kit.OPEN.filter(d => d !== 'mess'));
      papers(s, 3);
      s.mark('lead', 'bowl', MARK.BOWL, 13.75, 36.9);
      s.emit('lead', 'trail', [46.4, 16.6, 46, 29.6, 42, 30.6, 24, 30.9, 22.8, 31.7, 23, 34.2, 22.6, 37.6, 17.6, 38, 14.4, 37.4].map(v => Math.round(v * T)), 2);
      const other = mate(s) && kit.two ? s.run(kit.two.late(s)) : { done: true };
      const facing = s.run(corner(s));
      // 房門的框
      s.run((function* () {
        yield () => { const p = L(); return !!p && p.x < 18.3 * T && p.x > 16 * T && Math.abs(p.y - 38 * T) < 24; };
        s.sfx(null, 'bump', DOORWAY[0], DOORWAY[1]); s.sfx(null, 'scrape', DOORWAY[0], DOORWAY[1]); s.emit('lead', 'shake', 3);
        s.mark(null, 'post0', MARK.SCRAPE, 17.1, 36.75); s.mark(null, 'post1', MARK.SCRAPE, 17.1, 39.35);
        s.emit(null, 'splinter', 17.5 * T, 37 * T, 5);
      })());
      yield* walkabout(s);
      yield 0.45;
      s.mark(null, 'split', MARK.SPLIT, 12, 36.5); s.sfx(null, 'snap', 12, 36.4); s.emit('lead', 'shake', 3); s.emit(null, 'splinter', 12 * T, 36.6 * T, 6);
      yield 2.4;
      s.black('lead', 1, 3.2);
      yield 5;
      yield s.until(() => other.done, 60);
      yield () => noDoc(s);
      s.stop(facing);
      yield 0.6;
    }
  };

  // 大間的盡頭有一個人面向牆壁站著；他走近、又走開之後，那個人才跑掉。選「溫和」的時候沒有這一段
  function* corner(s) {
    const K = 'g8', X = 17.95, Y = 35.6, p0 = lead(s);
    if (!p0 || p0.ending === 'mild') return;
    at(s, K, [X, Y, 180, 0]);
    let was = false;
    for (let n = 0; ; n++) {
      yield 0.1;
      const p = lead(s), a = s.actors.get(K); if (!p || !a || !a.p.alive) return;
      const d = dist(p, X, Y); if (d < 62) was = true;
      if (d < 58 && n % 23 === 0) s.sfx('lead', 'held', X, Y);
      if (was && (p.x < 16.2 * T || d > 118)) break;
    }
    yield 0.7;
    s.run((function* () { for (let i = 0; i < 16; i++) { const a = s.actors.get(K); if (!a || !a.p.alive) return; s.sfx('lead', 'run', a.p.x / T, a.p.y / T); yield 0.21; } })());
    yield* s.walk(K, 23, 33.6, 118); yield* s.walk(K, 23, 30.2, 118); yield* s.walk(K, 30, 28.6, 118);
    s.hide(K);
  }
};
