'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》：第三天（清晨 day3、上午 knock、傍晚 gate）
 *
 * 角色、文件、共用的小工具（kit）在 server/story-winter.js；後進來的那一位自己的部分在 server/story-winter-two.js；
 * 對打在 server/story-fight.js。對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有閒聊、任務紙條和按鍵提示。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { day3, knock, gate }（每一場一個 generator）。每一場都可以從選單直接開始（cold）。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK, ACT } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE, IN = CFG.IN, ALL = IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3;
const OPEN = ['cmd', 'dorm', 'room', 'med', 'stable', 'drift', 'pile0', 'pile1', 'pile2', 'pile3', 'pile4', 'pile5'];
const DOOR = [47.6, 16.5], KNOCK = [46.6, 16.5], REST = [46.3, 16.5];

// ------------------------------------------------------------------ 站位
// 清晨，廣場
const ROLL = {
  'by:commander': [34.4, 16.4, 90],
  'by:g1': [30.4, 18.2, -90], 'by:recruit': [31.6, 18.2, -90], sentry: [34, 18.2, -90], 'by:veteran': [35.2, 18.2, -90], 'by:cook': [36.4, 18.2, -90], 'by:medic': [37.6, 18.2, -90], 'by:g2': [38.8, 18.2, -90],
  'by:g3': [31, 19.5, -90], 'by:g4': [32.2, 19.5, -90], 'by:g5': [33.4, 19.5, -90], 'by:g6': [34.6, 19.5, -90], 'by:g7': [35.8, 19.5, -90], 'by:g8': [37, 19.5, -90]
};
const PLACE = [32.8, 18.2, -90];
// 食堂裡：白天、傍晚
const INSIDE = {
  commander: [51.9, 15.5, 180, 0], cook: [51.9, 18.2, 180, 0], g3: [50.6, 18.3, 180, P.PUSH], g4: [54.4, 18.4, 200, 0], g5: [50.6, 15.05, 180, 0],
  g6: [55.6, 15.6, 160, 0], g7: [54, 12.6, -90, P.WARM], g8: [58.6, 20.7, 180, 0], recruit: [50.6, 15.9, 180, P.COWER]
};
const DUSK = {
  g3: [50.6, 15.5, 180, P.PUSH], g4: [50.6, 18.2, 180, P.PUSH], g5: [52, 15.3, 180, 0], g6: [52, 18.4, 180, 0], g7: [53.3, 15.9, 180, 0], g8: [53.3, 18, 180, 0], cook: [54.8, 15.5, 180, 0], recruit: [55.4, 18.3, 180, P.COWER]
};
// 傍晚，門口：[誰, x, y, 手上的東西]
const POSTS = [
  ['by:commander', 43.7, 15.4, ITEM.SWORD], ['by:recruit', 44.8, 17.9, ITEM.SPEAR], ['by:veteran', 44.9, 15.1, ITEM.AXE], ['by:cook', 45.6, 19, ITEM.LADLE], ['by:medic', 43.1, 18.2, ITEM.SWORD],
  ['by:g1', 45.5, 13.9, ITEM.SPEAR], ['by:g2', 44.2, 19.6, ITEM.SWORD], ['by:g3', 45.7, 20.7, ITEM.SPEAR], ['by:g4', 42.6, 16.7, ITEM.AXE], ['by:g5', 42.2, 15.2, ITEM.SPEAR],
  ['by:g6', 42.7, 20.1, ITEM.SWORD], ['by:g7', 41.6, 18.3, ITEM.SPEAR], ['by:g8', 45.7, 12.4, ITEM.SWORD], ['sentry', 41.1, 16.6, ITEM.SPEAR]
];
// 門破了以後：退開站成半圈，門前空出來
const FAN = {
  'by:g3': [44.6, 21], 'by:g4': [40.9, 20.4], 'by:cook': [41.2, 18.7], 'by:g5': [40.8, 16.2], 'by:g6': [41.3, 13.9], 'by:g7': [44.9, 11.3], 'by:g8': [39.9, 22.4], 'by:recruit': [42.8, 11.3],
  'by:commander': [38.9, 17.3], 'by:veteran': [39.1, 14.8], 'by:medic': [39.2, 19.4], 'by:g1': [40.9, 11.5], 'by:g2': [42.4, 22.8], sentry: [37.4, 16]
};
// 衝出來的人先往哪裡散開
const SPILL = [[43.2, 18.5], [42.8, 15.2], [45.2, 19.6], [41.9, 16.9], [45.4, 13.2], [43.4, 17], [44.3, 20.2], [42.4, 18], [45.6, 11.9], [44, 15.8]];
// 從裡面出來的人：手上拿什麼、打到的時候扣多少。一組一組出來
const TOOL = { g3: [ITEM.BAR, 12], g4: [ITEM.CLEAVER, 14], g5: [ITEM.STOOL, 10], g6: [ITEM.BAR, 12], g7: [ITEM.CLEAVER, 14], g8: [ITEM.STOOL, 10], cook: [ITEM.LADLE, 5] };
const GROUPS = [['g3', 'g4'], ['g5', 'g6'], ['g7', 'g8'], ['cook']], SEVEN = Object.keys(TOOL);
const ARMS = [ITEM.AXE, ITEM.SWORD, ITEM.SPEAR];
// 最後坐的位子（x；長桌南邊那一排）、碗放在哪裡（y）
const SEAT = [55, 53.4, 56.4, 52], BENCH = 17.73, BOWL = 16.95;
// 還站著的人坐在哪裡：[離他多遠, y, 方向]
const ROUND = [[-1.6, 16.1, 90], [1.7, 16.1, 90], [-2.2, 17.73, -90], [2.2, 17.73, -90], [0.6, 14.98, -90], [-1.1, 18.85, 90], [-3.3, 16.1, 90], [-1.4, 14.98, -90], [1.3, 18.85, 90], [2.6, 14.98, -90], [-3.9, 17.73, -90]];

module.exports = kit => {
  const { at, clear, doors, lead, mate, cut, papers, chatter, become, tally, reap, dist, isLead, inside, up, knock, MOBS } = kit;

  // ------------------------------------------------------------------ 閒聊（b = 後來的找他們說話時）
  const WORDS = {
    commander: { b: ['援、援軍已經過河了。', '……再撐一下就好。'] },
    cook: { b: ['鍋子都刷乾淨了。沒東西好煮。', '別看我，看門。'] },
    g3: { b: ['我每天練兩百下，結果在這裡頂桌子。'] },
    g4: { b: ['照班表，今天是我守門。', '……還真的在守門。'] },
    g5: { b: ['這條縫我看了一早上。', '看不到他的時候，更怕。'] },
    g6: { b: ['這樣夠不夠重？再搬一張吧。'] },
    g7: { b: ['柴剩最後幾根了，省著燒。'] },
    g8: { b: ['床也搬過來了。反正沒有人睡得著。'] }
  };

  // ------------------------------------------------------------------ 這一天的樣子
  function dress(s, table) {
    s.settle(); s.clearProps(); clear(s); s.fresh(); doors(s, OPEN, ['block']); s.task(null);
    Object.assign(s.mem, { act: null, quiet: false, said: {}, day: 31, door: false, still: false, rolled: false, reapAt: 0 });
    s.mem.take = (x, y, a) => at(s, 'recruit', [x, y, a * 180 / Math.PI, P.COWER]);
    become(s, 5); tally(s, 3, 5); s.panel('mate', '新兵', 31, undefined, 1);
    for (const k of Object.keys(table)) at(s, k, table[k]);
  }
  const tracks = s => s.emit(null, 'trail', [22.9, 31.6, 24.2, 30.4, 27.4, 26.6, 30.6, 22.4, 32.5, 19.6, 32.8, 18.4].map(v => Math.round(v * T)));
  function around(s) {
    papers(s); chatter(s, WORDS);
    s.prop('journal', { x: 15.5, y: 13.75, r: 28, text: '翻日誌', use: p => s.read(p, 'journal') });
  }
  // 食堂裡有人在敲東西；先來的那位走近了就停
  function* hammer(s) {
    for (let i = 0; !s.mem.door; i++) {
      yield 2.6 + (i * 7 % 5) * 0.5;
      if (mate(s) && kit.two) continue;                       // 兩個人玩：聲音是另一位敲出來的
      for (let n = 0; n < 3 && dist(lead(s), DOOR[0], DOOR[1]) > 130; n++) { s.sfx('lead', 'knock', 49.6, 16.5); yield 0.42; }
    }
  }

  // ------------------------------------------------------------------ 傍晚：門
  function* roars(s) {
    for (let i = 0; ; i++) { yield 3.4 + (i * 5 % 4) * 0.9; s.sfx('lead', i % 3 === 2 ? 'growl' : 'roar', 52 + i % 4, 13 + (i * 3 % 7)); s.emit('lead', 'shake', 1.6); }
  }
  // 門震一下
  function slam(s, st) {
    st.rams++;
    s.sfx('lead', 'ram', 48.8, DOOR[1]); s.sfx('mate', 'ram', 47.2, DOOR[1]);
    s.emit(null, 'splinter', Math.round(DOOR[0] * T), Math.round(DOOR[1] * T), 5 + st.rams * 2);
    s.emit('lead', 'shake', 3 + st.rams * 0.5); if (inside(s, mate(s), 'mess')) s.emit('mate', 'shake', 2.5 + st.rams * 0.4);
  }
  // 頂住門：站穩、整個人壓上去
  function* brace(s, st) {
    if (st.busy || st.open || !lead(s)) return;
    st.busy = true; s.hold('lead');
    yield* s.slide('shield', 46.7, 16.5, 0.22); s.look('shield', 0);
    if (!lead(s)) return;
    s.pose('shield', P.PUSH); s.emit(null, 'act', lead(s).id, ACT.SHOVE, 0.62);
    yield 0.3;
    slam(s, st);
    yield 0.44;
    if (!st.open && lead(s)) { s.pose('shield', 0); s.free('lead'); }
    st.busy = false;
  }

  // ------------------------------------------------------------------ 傍晚：從門裡衝出來的人
  const crew = s => POSTS.map(q => s.actors.get(q[0])).filter(a => a && a.p.alive).map(a => a.p);
  function* pour(s, st, key, i) {
    const y = 15.7 + Math.random() * 1.6, a = s.actor(key, 49.3, y, 180); a.foe = true; a.p.hp = a.p.maxHp; a.onDown = () => { st.down++; };
    s.item(key, ARMS[i % 3]);
    yield* s.slide(key, 46.4, y, 0.5);
    if (!a.p.alive) return;
    const to = SPILL[i % SPILL.length]; s.go(key, to[0] + Math.random() - 0.5, to[1] + Math.random() - 0.5, 96);
    yield s.until(() => !a.path || !a.p.alive, 1.6);
    if (!a.p.alive) return;
    s.hunt(key, { reach: i % 3 === 2 ? 27 : 21, speed: 46 + (i * 7 % 5) * 3, who: () => { const p = lead(s); return !p ? [] : (i % 5 < 2 ? [p] : [p].concat(crew(s))); } });
  }
  function* flood(s, st) {
    for (let i = 0; !st.last;) {
      const n = up(s, MOBS), most = st.fell < 2 ? 8 : (st.fell < 6 ? 7 : 4), key = n < most ? MOBS.find(k => !up(s, k)) : null;
      if (key) s.run(pour(s, st, key, i++));
      yield n < 4 ? 0.24 : 0.85;
    }
  }
  // 退回門裡
  function* back(s, key) {
    const a = s.stand(key); if (!a || !a.p.alive) return;
    yield Math.random() * 0.5;
    if (a.p.alive) s.go(key, 46.6, 16.1 + Math.random() * 0.8, 98);
    yield s.until(() => !a.path || !a.p.alive, 4);
    if (!a.p.alive) return;
    a.path = null; if (a.p.x > 45.5 * T) yield* s.slide(key, 49.3, 16.5, 0.4);
    if (a.p.alive) s.hide(key);
  }
  // k 倒下：面板和場上跟著變
  function fell(s, k, look, by) {
    reap(s, k, look, by);
    const b = 'by:' + k; if (!up(s, b)) return;
    const q = s.body(b); s.lay('lead', b, q.x, q.y, q.aim + Math.PI); s.sfx('lead', 'drop', q.x / T, q.y / T); s.hide(b);
  }
  // 爬過堆在門後的東西出來
  function* out(s, st, k, i) {
    const a = s.actors.get(k), low = a.p.y > 16.9 * T, tool = TOOL[k];
    s.stand(k); s.pose(k, 0);
    yield* s.walk(k, 50.6, low ? 18.1 : 15.6, 84);
    s.pose(k, P.CLIMB); s.look(k, 180); s.sfx(null, 'scrape', 49.4, 16.5);
    yield* s.slide(k, 48.2, low ? 17.1 : 15.9, 0.75);
    a.foe = true; a.p.maxHp = a.p.hp = 100;
    a.onHurt = () => { s.emit('lead', 'glyph', a.p.id, [2 + i % 2], 1.4); s.sfx('lead', 'voice', a.p.x / T, a.p.y / T); };
    a.onDown = (v, by) => { st.fell++; st.at = s.clock; fell(s, k, 'mob' + (i % 3), by); };
    yield* s.slide(k, 46.4, low ? 17 : 16, 0.45);
    if (!a.p.alive) return;
    s.hunt(k, { reach: 23, wind: 0.5, rest: 1.3, dmg: tool[1], take: tool[1], speed: 52 }); s.item(k, tool[0]);
  }
  // 還站著的都倒下（一直沒有遇上的時候）
  function settle(s, st, list) {
    for (const k of list) {
      if (!up(s, k)) continue;
      const a = s.actors.get(k), L = lead(s); s.stand(k); s.stop(st.out && st.out[k]);
      if (!a.onDown) { a.foe = true; a.onDown = (v, by) => { st.fell++; fell(s, k, 'mob' + (SEVEN.indexOf(k) % 3), by); }; }
      if (a.p.x > 47 * T) s.put(k, 45.4 + (st.fell % 3) * 0.6, 15.2 + (st.fell * 5 % 4) * 0.9, 180);
      const f = a.onDown; a.p.alive = false; a.p.hp = 0; a.p.respawnAt = Infinity; f(a.p, L);
    }
  }

  // ==================================================================
  return {
    // ================================================================ 清晨，廣場
    *day3(s) {
      yield* cut(s, 1.2);
      s.scene('day3', 3, 'pale');
      dress(s, INSIDE);
      s.black('lead', 1, 0, '第三天'); s.black('mate', 1, 0, '第三十一天');
      for (const k of Object.keys(ROLL)) at(s, k, ROLL[k]);
      at(s, 'shield', PLACE); s.hold(); tracks(s);
      s.camera(null, 34, 18);
      if (mate(s) && kit.two) s.mem.two = s.run(kit.two.dawn(s, true));
      yield 2.7;
      s.black(null, 0, 1.6);
      yield 1.9;
      yield* s.say(TX.roll0, { by: 'by:commander', gap: 0.35 });
      yield* s.say(TX.roll1, { gap: 0.5 });
      s.face('shield', 'sentry'); yield 0.45;
      yield* s.say(TX.roll2, { wait: 'lead' });
      s.mem.rolled = true;
      s.face('sentry', 'shield'); yield 0.35;
      yield* s.say(TX.roll3, { gap: 0.6 });
      s.face('shield', 'by:commander'); s.look('sentry', -90);
      yield* s.say(TX.roll4, { by: 'by:commander', gap: 0.7 });
      s.black('lead', 1, 1); yield 1.7;
      for (const k of Object.keys(ROLL)) s.hide(k);
    },

    // ================================================================ 上午，食堂的門口
    *knock(s) {
      const cold = s.world.scene !== 'day3', L = () => lead(s);
      if (cold) { yield* cut(s, 0.6); dress(s, INSIDE); at(s, 'shield', PLACE); tracks(s); }
      s.scene('knock', 3, 'bleak');
      if (cold && mate(s) && kit.two) s.mem.two = s.run(kit.two.dawn(s, false));
      s.look('shield', 0); s.camera('lead'); s.free('lead', 0); s.black(cold ? null : 'lead', 0, 1.6);
      around(s); s.run(hammer(s));
      s.task('lead', [[TX.knockTask]]);
      s.set('lead', { goal: () => [[KNOCK[0] * T, KNOCK[1] * T]] });
      let asked = false;
      s.prop('ask', { x: KNOCK[0], y: KNOCK[1], r: 27, text: '敲門', show: p => isLead(p) && !asked, use: () => { asked = true; } });
      yield () => asked;
      s.drop('ask'); s.hush(L()); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null });
      s.mem.door = true; s.mem.quiet = true;
      yield* s.slide('shield', KNOCK[0], KNOCK[1], 0.4); s.look('shield', 0);
      yield 0.3;
      yield* knock(s, 'shield', DOOR[0], DOOR[1], 3);
      yield 0.6;
      yield* s.say(TX.knock0, { wait: 'lead' });
      // 門裡：兩個人玩的時候，要等另一位讓大家都不出聲
      yield* s.say(TX.knock1, { to: 'lead', time: 5 });
      if (mate(s) && kit.two) yield s.until(() => !mate(s) || s.mem.still, 11);
      s.mem.still = true;
      yield 0.5;
      s.face('cook', DOOR[0], DOOR[1]);
      yield* s.say(TX.knock2, { wait: 'lead' });
      yield* s.say(TX.knock3, { wait: 'lead', gap: 0.7 });
      // 門裡的人小聲講話
      const other = mate(s) && kit.two ? s.run(kit.two.whisper(s)) : s.run((function* () { yield 4.4; })());
      const hum = s.run((function* () { for (let i = 0; ; i++) { s.sfx('lead', 'mutter', 49.4, 15.4 + i % 3); yield 0.9 + (i * 3 % 4) * 0.2; } })());
      yield* s.say({ text: TX.knock4 }, { to: 'lead', time: 20, stay: () => other.done });
      s.stop(hum);
      yield 0.4;
      // 坐在門口等
      s.mem.lapse = true;
      yield* s.slide('shield', REST[0], REST[1], 0.4); s.look('shield', 180); yield 0.4;
      s.pose('shield', P.GROUND); s.sfx(null, 'snow', REST[0], REST[1]);
      yield 1.8;
      s.light('ashen'); yield 2.6;
      s.light('evening'); yield 3.2;
    },

    // ================================================================ 傍晚，門口
    *gate(s) {
      const L = () => lead(s), st = { rams: 0, nailed: 0, busy: false, open: false, down: 0, fell: 0, at: 0, last: false, over: false, out: {} };
      yield* cut(s, 1.1);
      s.scene('gate', 3, 'storm', true);
      dress(s, DUSK); s.mem.quiet = true; s.mem.night = st;
      SEVEN.forEach((k, i) => { s.item(k, TOOL[k][0]); s.guise(k, 'lead', 'st_raider' + (i % 3 + 1)); });
      for (const [k, x, y, item] of POSTS) { at(s, k, [x, y, 0, 0]); s.item(k, item); }
      at(s, 'shield', [REST[0], REST[1], 180, P.GROUND]); s.hold(); s.camera(null);
      s.set('lead', { faces: ['mess'] });
      if (mate(s) && kit.two) s.mem.two = s.run(kit.two.dusk(s, st));
      yield 0.6;
      s.black(null, 0, 1.8); yield 1.5;
      s.sfx('lead', 'roar', 54, 14); s.emit('lead', 'shake', 2.6);
      yield 1.5;
      s.pose('shield', 0); yield 0.2; s.look('shield', 0);
      const noise = s.run(roars(s));
      yield 0.9;
      yield* s.say(TX.gate0, { by: 'by:commander', gap: 0.2 });

      // ---------------------------------------------------------------- 守住大門
      s.task('lead', [[TX.gateTask]]);
      s.set('lead', { goal: () => (st.open ? [] : [[DOOR[0] * T, DOOR[1] * T]]) });
      s.prop('brace', { x: 46.75, y: 16.5, r: 31, text: '頂住門', show: p => isLead(p) && !st.busy && !st.open, use: () => s.run(brace(s, st)) });
      s.free('lead', 0);
      const need = () => 5 + Math.min(3, st.nailed);
      while (st.rams < need()) {
        const n = st.rams;
        yield s.until(() => st.rams > n, 6.5);
        if (st.rams > n || st.busy) continue;
        s.hold('lead'); yield* s.walk('shield', 46.7, 16.5, 66); yield* brace(s, st);      // 沒有過去頂：自己走過去
      }
      st.open = true; s.drop('brace'); s.stop(noise);
      s.hold('lead'); s.door('mess', true); s.sfx(null, 'smash', DOOR[0], DOOR[1]); s.emit(null, 'shake', 8);
      s.emit(null, 'splinter', Math.round(DOOR[0] * T), Math.round(DOOR[1] * T), 40);
      s.pose('shield', 0); yield* s.slide('shield', 42.9, 16.5, 0.46);
      s.sfx('lead', 'roar', 49, 16.5); yield 0.5;
      const foes = () => MOBS.map(k => s.actors.get(k)).filter(a => a && a.p.alive && a.ai).map(a => a.p);
      POSTS.forEach(([k], i) => s.guard(k, { post: FAN[k], face: Math.atan2(DOOR[1] - FAN[k][1], DOOR[0] - FAN[k][0]) * 180 / Math.PI, who: foes, dmg: 18, take: 15, rest: 1.9, reach: 23, speed: 56 + i % 3 * 4 }));
      s.free('lead', ALL);
      st.at = s.clock;
      s.run(flood(s, st));
      s.run((function* () {
        yield 1.6;
        for (const g of GROUPS) {
          for (const k of g) { st.out[k] = s.run(out(s, st, k, SEVEN.indexOf(k))); yield 0.8; }
          const t = s.clock; yield () => g.every(k => !up(s, k)) || s.clock > t + 22;
          yield 1.1;
        }
      })());
      const done = () => SEVEN.every(k => !up(s, k));
      yield () => done() || s.clock > st.at + (mate(s) ? 85 : 65);
      if (!done()) {                                          // 一直沒有遇上：畫面暗一下，就這樣過去
        s.hold('lead'); s.black(null, 1, 0.8); yield 1.1;
        for (const k of MOBS) s.hide(k);
        settle(s, st, SEVEN);
        s.put('shield', 45.4, 16.5, 0); yield 1.4; s.free('lead', 0); s.black(null, 0, 1.4); yield 1;
      }

      // ---------------------------------------------------------------- 門裡還有一個
      st.last = true;
      for (const k of MOBS) if (up(s, k)) s.run(back(s, k));
      yield 1.2;
      const r = () => s.body('recruit');
      const arm = () => {                                     // 後來的那位、或演員：現在碰得到他了
        const q = r(), a = q && (q.sa || q.sy); if (!a) return;
        s.guise('recruit', 'lead', 'st_foe'); a.foe = true;
        a.onHurt = () => s.pose('recruit', P.HANDS);
        a.onDown = (v, by) => finish(v, by);
        if (q.sa) { s.pose('recruit', 0); q.maxHp = q.hp = 140; a.flee = { from: 'shield', r: 58, speed: 40 }; } else s.run(corner(s, st));
      };
      const voice = s.run((function* () {
        for (;;) {
          yield 0.6; const q = r(); if (!q || !q.alive) return;
          s.emit('lead', 'glyph', q.id, [2, 4], 2.6); s.sfx('lead', 'voice', q.x / T, q.y / T); s.bubble('recruit', '別打。我是新兵。', 2.6, 'mate');
          yield 3.8;
        }
      })());
      const finish = (v, by) => {
        if (st.over) return;
        st.over = true; s.stop(voice); s.set(null, { hush: true }); s.set('lead', { allow: 0, goal: null }); s.task('lead'); s.hold('lead'); s.mem.take = () => {};
        st.x = v.x / T; st.y = v.y / T;
        fell(s, 'recruit', 'foe', by);
        if (v.sy) s.run(gone(s, st.x, st.y));
      };
      s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); arm(); };
      // 先把堆在門後的東西推開
      let pushed = false;
      s.set('lead', { goal: () => (pushed ? (r() && r().alive ? [[r().id]] : []) : [[DOOR[0] * T, DOOR[1] * T]]) });
      s.prop('push', { x: 47.3, y: 16.5, r: 34, text: '推開', show: p => isLead(p) && !pushed, use: () => { pushed = true; } });
      yield s.until(() => pushed, 40);
      s.drop('push'); s.hold('lead');
      if (!pushed) { yield* s.walk('shield', 46.8, 16.5, 66); pushed = true; }
      yield* s.slide('shield', 47.5, 16.5, 0.35); s.look('shield', 0); s.pose('shield', P.PUSH);
      for (let i = 0; i < 2; i++) { if (L()) s.emit(null, 'act', L().id, ACT.SHOVE, 0.52); yield 0.26; s.sfx(null, 'ram', 48.7, 16.5); s.emit(null, 'splinter', Math.round(48.6 * T), Math.round(16.5 * T), 9); s.emit(null, 'shake', 4); yield 0.36; }
      s.door('block', true); s.sfx(null, 'smash', 49.2, 16.5); s.emit(null, 'splinter', Math.round(49.2 * T), Math.round(16.5 * T), 36); s.emit(null, 'shake', 6);
      s.pose('shield', 0); yield 0.5;
      arm(); s.free('lead', ALL);
      POSTS.forEach(([k], i) => { if (up(s, k)) { s.item(k, POSTS[i][3]); s.follow(k, 'shield', k === 'by:recruit' ? 34 : 46 + i * 5, 68); } });
      const t0 = s.clock;
      yield () => st.over || s.clock > t0 + (mate(s) ? 75 : 55);
      if (!st.over) {
        s.hold('lead'); s.black(null, 1, 0.8); yield 1.1;
        const q = r(), a = q && (q.sa || q.sy);
        if (a && q.alive) { q.alive = false; q.hp = 0; q.respawnAt = Infinity; a.flee = null; s.put('shield', q.x / T - 1.6, q.y / T, 0); finish(q, L()); } else { st.over = true; }
        yield 0.8; s.black('lead', 0, 1.4);
      }

      // ---------------------------------------------------------------- 安靜下來
      yield 3.6;
      for (const [k] of POSTS) if (up(s, k)) { s.stand(k); s.face(k, 'shield'); }
      const c = s.actors.get('by:commander');
      if (c && dist(c.p, L().x / T, L().y / T) > 120) { const q = kit.beside(s, L().x, L().y, L().aim, 40); if (q) s.put('by:commander', q[0] / T, q[1] / T, 0); s.item('by:commander', ITEM.SWORD); s.face('by:commander', 'shield'); }
      s.face('shield', 'by:commander'); yield 0.7;
      yield* s.say(TX.after0, { by: 'by:commander', gap: 1 });
      // 坐下
      const b = s.body('by:recruit'), lying = [[st.x, st.y]].concat(b ? [[b.x / T, b.y / T]] : []);
      const room = (x, y) => Math.min.apply(null, lying.map(q => Math.hypot(q[0] - x, q[1] - y)));
      const x = SEAT.slice().sort((m, n) => Math.min(3, room(n, BENCH)) - Math.min(3, room(m, BENCH)))[0];
      yield* s.walk('shield', x, 18.4, 46);
      yield* s.slide('shield', x, BENCH, 0.5); s.look('shield', -90); s.pose('shield', P.SIT); s.camera('lead', x, 16.6);
      yield 2.2;
      s.black('lead', 1, 0.7); yield 1.2;
      const free = ROUND.filter(q => x + q[0] > 50.9 && x + q[0] < 57.2 && room(x + q[0], q[1]) > 1.4);
      POSTS.filter(([k]) => up(s, k)).forEach(([k], i) => { const q = free[i]; if (!q) { s.hide(k); return; } s.stand(k); s.item(k, 0); at(s, k, [x + q[0], q[1], q[2], P.SIT]); });
      s.mark('lead', 'soup', MARK.BOWL, x, BOWL); yield 0.5;
      s.black('lead', 0, 1.6); yield 5.6;
    }
  };

  // ------------------------------------------------------------------ 最後那一段：後來的那位
  // 離得近了就由演出帶著他往後退
  function* corner(s, st) {
    yield () => !mate(s) || st.over || s.close(lead(s), mate(s), 92);
    if (!mate(s) || st.over) return;
    s.hush(mate(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); s.pose('recruit', 0);
    const a = { p: null, flee: { from: 'shield', r: 58, speed: 40 }, want: 0 };
    for (;;) {
      const p = mate(s), q = lead(s); if (!p || !p.alive || !q || st.over) return;
      a.p = p; p.moving = false; s.backOff(a); p.hFrom = s.room.tick; p.sy.face = { x: q.x, y: q.y };
      yield CFG.DT;
    }
  }
  function* gone(s, x, y) {
    s.hush(mate(s)); s.set('mate', { down: true, goal: null }); s.hold('mate'); s.task('mate'); s.camera('mate', x, y);
    yield 1.1;
    s.panel('mate', '新兵', 31, undefined, 1, '已死亡');
    yield 1.8;
    s.black('mate', 1, 5);
  }
};
