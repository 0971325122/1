'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》：第二天（早晨 day2、下午 wall、入夜 watch、深夜 late）
 *
 * 角色、文件、共用的小工具（kit）在 server/story-winter.js；後進來的那一位自己的部分在 server/story-winter-two.js；
 * 對打在 server/story-fight.js。對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有閒聊、路過聽到的話、任務紙條和按鍵提示。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { day2, wall, watch, late }（每一場一個 generator）。每一場都可以從選單直接開始（cold）。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK, ACT } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE, IN = CFG.IN;
const SWEPT = ['pile0', 'pile1', 'pile2', 'pile3', 'pile4', 'pile5'];
const OPEN = ['mess', 'dorm', 'room', 'med', 'stable', 'drift'].concat(SWEPT);

// ------------------------------------------------------------------ 站位
const KNOCK = [16, 18.35], OLD = [4.4, 31.2], REST = [4.5, 32.55], ROPE = [8.85, 22], BED = [12, 36.3], DOORWAY = [17.5, 38];
const BOWL_AT = { door: [48.75, 18.35], bed: [13.75, 36.9] };
const FOLK = {
  commander: [16, 15.9, 90, 0], veteran: OLD.concat([0, P.GROUND]), cook: [63.4, 12.65, -90, P.STIR],
  g1: [60.6, 26.5, -80, P.KNEEL], g2: [62.1, 26.6, -110, 0], g3: [15.6, 24.55, -90, P.HIT], g4: [25.4, 14.35, -90, 0],
  g5: [62.7, 19.4, 0, 0], g6: [64.4, 18.6, 180, 0], g7: [45.6, 22.6, 90, P.SHOVEL], g8: [27.4, 30.6, 0, 0]
};
const SHY = ['veteran', 'cook', 'g1', 'g2', 'g3', 'g4', 'g7', 'g8'];
// 廣場營火邊的兩位
const FIRESIDE = { 'by:g5': [36.6, 21.4, 180, P.WARM], 'by:g6': [31.4, 21.4, 0, P.SIT] };

module.exports = kit => {
  const { at, place, clear, doors, goTo, lead, mate, noDoc, cut, readables, chatter, become, tally, reap, dist, isLead, inside, seen, aside, near, up, quit, MOBS, SEATS, TALK, MURMUR } = kit;

  // ------------------------------------------------------------------ 閒聊。a = 先來的找他說話時，b = 後來的找他說話時
  const WORDS = {
    g1: { a: ['我、我們只是在收東西。', '你、你去忙吧。'], b: ['包袱不能太大，不然爬不上去。', '別跟他們說我手在抖。'] },
    g2: { a: ['沒、沒什麼。今天風大，是吧。'], b: ['下山的路都埋掉了。', '……總比待在這裡強。'] },
    g3: { a: ['早、早啊……我正要走。'], b: ['我每天都練兩百下。', '……你說，練了有用嗎？'] },
    g4: { a: ['班、班表改了。你、你去休息就好。'], b: ['這張表早就沒有人在排了。'] },
    g7: { a: ['你、你先過，你先過。'], b: ['我鏟給自己看的。手一停下來就會亂想。'] },
    g8: { a: ['裡、裡面沒人。你要睡就、就去睡。'], b: ['昨天晚上的聲音，你也聽到了吧。', '我把床搬去跟他們擠了。'] },
    cook: { a: ['你、你坐外面就好。這裡油，會滑。'], b: ['火我顧著。你去看看別人。'] },
    veteran: { a: ['你、你怎麼上來了……指揮官好像在找你。'], b: ['風大，站裡面一點。'] },
    recruit: { a: ['我、我去鏟雪。'] },
    'by:g5': { a: TALK.g1 }, 'by:g6': { a: [MURMUR[0][1][1], TALK.veteran[2]] },
    'by:medic': { a: TALK.medic.slice(1) }, 'by:cook': { a: TALK.cook.slice(2) }
  };
  const WHISPER = [[['g1', '……今晚？'], ['g2', '噓。']], [['g3', '……一百九十九。']], [['g7', '還在下。']], [['g8', '別往那邊看。']], [['g4', '……']]];

  // ------------------------------------------------------------------ 這一天的樣子
  // ate = 面板上那個數字；人都站到白天的位置
  function dress(s, ate) {
    s.settle(); s.clearProps(); clear(s); s.fresh(); doors(s, OPEN); s.task(null);
    Object.assign(s.mem, { act: null, quiet: false, said: {}, day: 9 });
    s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); s.shy('recruit', { r: 70, speed: 50 }); };
    become(s, ate); tally(s, 1, ate); s.panel('mate', '新兵', 9, undefined, 1);
    for (const k of Object.keys(FOLK)) at(s, k, FOLK[k]);
    s.actors.get('cook').only = 'mate';                       // 先來的那位還在食堂裡的時候，廚房先不看
    for (const k of SHY) s.shy(k, { r: 62, speed: 46 });
  }
  function company(s) { place(s, FIRESIDE); s.run(oldWords(s)); s.run(whispers(s)); }
  // 營火邊的兩位自己聊自己的
  function* oldWords(s) {
    for (;;) {
      yield 6.5;
      for (const [k, t] of MURMUR[0]) { const a = s.actors.get('by:' + (k === 'g1' ? 'g5' : 'g6')); if (!a || !a.p.alive || a.talk) break; s.bubble(a.key, t, 2.6); yield 2.1; }
    }
  }
  // 其他人小聲說的話：先來的那位走近了就不說了
  function* whispers(s) {
    for (let i = 0; ; i++) {
      yield 4 + (i * 5 % 4);
      for (const [k, t] of WHISPER[i % WHISPER.length]) {
        const a = s.actors.get(k); if (!a || !a.p.alive || a.talk || s.close(lead(s), a.p, 84)) break;
        s.bubble(k, t, 2.4); yield 1.9;
      }
    }
  }
  // 早晨那一桌散了之後：廚子回廚房；醫務室有人
  function* settled(s) {
    yield () => { const p = lead(s); return !p || (!inside(s, p, 'mess') && dist(p, 54, 16.5) > 210); };
    s.hide('by:cook'); s.hide('by:medic');
    const c = s.actors.get('cook'); if (c) c.only = null;
    yield () => dist(lead(s), 35.7, 36) > 270;
    at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]);
  }
  function papers(s) {
    readables(s);
    s.prop('ashes', { x: 65.7, y: 12.55, r: 24, text: '翻爐灰', use: p => s.read(p, 'burnt') });
    s.prop('desk', { x: 35.7, y: 34.9, r: 28, text: '翻看', use: p => s.read(p, 'records') });
    s.prop('drawer', { x: 31.75, y: 35.2, r: 26, text: '打開抽屜', use: p => s.read(p, 'letter:2') });
  }

  // 敲門：身體往前一頓，兩下
  function* knock(s, key, x, y, n) {
    for (let i = 0; i < n; i++) { const p = s.body(key); if (!p) return; s.emit(null, 'act', p.id, ACT.KNOCK, 0.42); yield 0.2; s.sfx(null, 'knock', x, y); yield 0.32; }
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
  const TRY = [['結冰了，抓不住！', [3]], ['再、再一次。', [2, 2]], ['換那邊！', [2]], ['快點，他來了！', [2, 3]]];
  function* escape(s, st, k, i) {
    const a = s.actors.get(k), alive = () => a.p.alive && st.run[k] !== 'down';
    const shout = () => { const t = TRY[(st.cry = (st.cry || 0) + 1) % TRY.length]; s.bubble(k, t[0], 1.8, 'mate'); s.emit('lead', 'glyph', a.p.id, t[1], 1.7); s.sfx('lead', 'voice', a.p.x / T, a.p.y / T); };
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
    *day2(s) {
      yield* cut(s, 1.2);
      s.scene('day2', 2, 'murk');
      dress(s, 2);
      s.black('lead', 1, 0, '第二天'); s.black('mate', 1, 0, '第九天');
      at(s, 'shield', SEATS.shield); s.hold();
      at(s, 'by:medic', [56.4, 16.1, 90, P.SIT]); at(s, 'by:cook', [58, 16.9, 180, P.CUP]);
      at(s, 'recruit', [43.8, 16.5, 0, P.CUP]); s.item('recruit', ITEM.BOWL);
      s.camera(null, 54.6, 16.3);
      yield 2.7;
      s.black(null, 0, 1.6);
      yield 1.9;
      yield* s.say(TX.mess0, { by: 'by:medic' });
      yield* s.say(TX.mess1, { wait: 'lead' });
      yield* s.say(TX.mess2, { by: 'by:medic', gap: 0.7 });
      s.face('by:cook', 54.9, 17.73); s.face('shield', 'by:cook');
      yield* s.say(TX.mess3, { by: 'by:cook', gap: 0.5 });
      // 端著碗進來
      const seen = { stop: false };
      const come = s.run((function* () {
        yield* s.walk('recruit', 49.3, 17.1, 44); s.face('recruit', 'shield'); seen.stop = true;
        yield 1.5;
        s.face('recruit', BOWL_AT.door[0], BOWL_AT.door[1]); yield 0.25;
        s.pose('recruit', P.KNEEL); s.item('recruit', 0); s.mark(null, 'bowl', MARK.BOWL, BOWL_AT.door[0], BOWL_AT.door[1]); s.sfx(null, 'drop', BOWL_AT.door[0], BOWL_AT.door[1]);
        yield 0.5; s.pose('recruit', 0);
        yield* s.walk('recruit', 45.4, 16.6, 78);
        if (mate(s)) { if (kit.two) s.mem.two = s.run(kit.two.day(s)); return; }
        yield* s.walk('recruit', 44.6, 27.4, 70); s.look('recruit', 90); s.shy('recruit', { r: 74, speed: 52 });
      })());
      yield () => seen.stop || come.done;
      s.face('shield', 'recruit'); s.face('by:cook', 'shield');
      yield* s.say(TX.mess4, { wait: 'lead', time: 4.6 });
      yield s.until(() => come.done || dist(s.body('recruit'), 47, 16.5) < 26, 4);
      yield* s.say(TX.mess5, { wait: 'lead' });
      s.face('shield', 'by:cook');
      yield* s.say(TX.mess6, { by: 'by:cook', gap: 0.5 });
      s.pose('shield', 0); s.camera('lead'); s.free('lead', 0);
      company(s); papers(s); chatter(s, WORDS); s.run(settled(s));

      // ---------------------------------------------------------------- 上午，隔著門說話
      let asked = false;
      s.task('lead', [['去問指揮官今天的班']]);
      s.set('lead', { goal: () => [[KNOCK[0] * T, KNOCK[1] * T]] });
      s.prop('ask', { x: KNOCK[0], y: KNOCK[1] - 0.1, r: 26, text: '敲門', show: p => isLead(p) && !asked, use: () => { asked = true; } });
      yield () => asked;
      s.drop('ask'); s.hush(lead(s)); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null });
      s.mem.door = true;                                      // 門口有人在說話：另一位先等一等
      aside(s, KNOCK[0], KNOCK[1] + 0.1);
      yield* s.slide('shield', KNOCK[0], KNOCK[1] + 0.1, 0.4); s.look('shield', -90);
      yield 0.35;
      yield* knock(s, 'shield', 16, 17.6, 3);
      yield 0.9;
      s.face('commander', 16, 17.6);
      const hear = () => near(s, KNOCK[0], KNOCK[1], 130);
      yield* s.say(TX.door0, { to: hear(), wait: 'lead' });
      yield* s.say(TX.door1, { to: hear(), wait: 'lead' });
      yield* s.say(TX.door2, { to: hear(), wait: 'lead', gap: 0.6 });
      s.mem.door = false;
      s.free('lead', 0);
    },

    // ================================================================ 下午，西牆
    *wall(s) {
      const cold = s.world.scene !== 'day2', L = () => lead(s);
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, 2); s.actors.get('cook').only = null;
        s.put('shield', KNOCK[0], 19.4, 90); s.mark(null, 'bowl', MARK.BOWL, BOWL_AT.door[0], BOWL_AT.door[1]);
        if (mate(s)) s.put('recruit', 44.6, 24.4, 90); else { at(s, 'recruit', [44.6, 27.4, 90, 0]); s.shy('recruit', { r: 74, speed: 52 }); }
        at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]);
      }
      s.scene('wall', 2, 'ashen');
      if (cold) { company(s); papers(s); chatter(s, WORDS); s.free('lead', 0); s.black(null, 0, 1.4); if (mate(s) && kit.two) s.mem.two = s.run(kit.two.day(s)); }
      s.task('lead', [[TX.doorTask]]);
      s.set('lead', { goal: () => [[(OLD[0] + 0.9) * T, OLD[1] * T]] });
      // 牆上那一位
      s.drop('talk:veteran');
      const old = s.actors.get('veteran');
      at(s, 'by:veteran', [OLD[0], OLD[1], 0, P.SNOWED]); old.only = 'mate'; s.stand('veteran');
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
      if (grown) s.emit(null, 'grow', L().id, grown);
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
        dress(s, 3); s.hide('veteran'); s.put('shield', 5.3, 29.6, 0);
        s.lay('mate', 'veteran', OLD[0] * T, (OLD[1] - 0.15) * T, -0.5);
        s.mark('lead', 'dent', MARK.DENT, OLD[0], OLD[1], 0); s.mark(null, 'legend', MARK.BOOK, OLD[0] + 0.15, OLD[1] + 0.2, 25);
        if (mate(s)) s.put('recruit', 57.6, 28.6, -30);
      }
      s.scene('watch', 2, 'night', true); s.mem.quiet = true; s.mem.night = st;
      // 天黑了，大家都進屋裡去（有人在旁邊看著就自己走，沒有人看到就直接收）
      for (const k of ['cook', 'commander', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'by:g5', 'by:g6', 'by:medic'].concat(mate(s) ? [] : ['recruit'])) s.run(quit(s, k, 45.4, 16.6));
      s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); s.run(quit(s, 'recruit', 45.4, 16.6)); };
      if (cold) { s.free(null, 0); s.black(null, 0, 1.4); }
      s.task('lead', [[TX.duskTask]]);
      s.free('lead', IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3);
      s.set('lead', { goal: p => (st.bell && s.clock < st.bell + 16 ? [[34 * T, 17 * T]] : (p.x < 8 * T ? [] : [[5.4 * T, 27 * T]])) });
      pack(s, st);
      // 紙條下面的小字：兩個技能各提一次
      const hints = s.run((function* () {
        for (const [bit, tx] of [[IN.SKILL, '{q}'], [IN.SKILL3, '{c}']]) {
          yield s.until(() => st.down >= (bit === IN.SKILL ? 2 : 5), 30);
          s.task('lead', [[TX.duskTask, 0, tx]]);
          yield s.until(() => { const p = L(); return !!p && (bit === IN.SKILL ? p.thrown : !!p.od); }, 20);
          s.task('lead', [[TX.duskTask]]);
        }
      })());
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
      s.stop(hints);
      for (const k of MOBS) if (up(s, k)) s.run(retreat(s, k));
      s.task('lead'); s.set('lead', { goal: null, allow: 0 }); s.calm(L());
      yield 2.6;
    },

    // ================================================================ 深夜，回房
    *late(s) {
      const cold = s.world.scene !== 'watch', L = () => lead(s);
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, 5); tally(s, 3, 5); clear(s); s.put('shield', 9.4, 31, 0);
        s.lay('mate', 'veteran', OLD[0] * T, (OLD[1] - 0.15) * T, -0.5); s.mark(null, 'legend', MARK.BOOK, OLD[0] + 0.15, OLD[1] + 0.2, 25);
        s.free('lead', 0); s.black('lead', 0, 1.4);
      }
      s.scene('late', 2, 'night'); s.mem.quiet = true;
      s.mem.take = () => {};
      doors(s, OPEN.filter(d => d !== 'mess'));
      s.mark(null, 'bowl'); s.mark('lead', 'bowl', MARK.BOWL, BOWL_AT.bed[0], BOWL_AT.bed[1]);
      s.emit('lead', 'trail', [46.4, 16.6, 46, 29.6, 42, 30.6, 24, 30.9, 22.8, 31.7].map(v => Math.round(v * T)));
      s.task('lead', [['回房']]);
      s.set('lead', { goal: p => [inside(s, p, 'dorm') ? [DOORWAY[0] * T, DOORWAY[1] * T] : (inside(s, p, 'room') ? [13.6 * T, 37 * T] : [22.9 * T, 31.9 * T])] });
      const other = mate(s) && kit.two ? s.run(kit.two.late(s)) : { done: true };
      // 裡面有人在搬東西
      let lying = false;
      const moving = s.run((function* () {
        for (let i = 0; ; i++) {
          yield 3.4 + (i * 3 % 4) * 0.6;
          if (mate(s) && kit.two) continue;                   // 兩個人玩：聲音是另一位搬出來的
          if (lying) s.sfx('lead', 'drag', 20 + i % 3, 36); else s.sfx('lead', 'drag', 50, 16.5);
        }
      })());
      // 房門的框
      s.run((function* () {
        yield () => { const p = L(); return !!p && p.x < 18.3 * T && p.x > 16 * T && Math.abs(p.y - 38 * T) < 24; };
        s.sfx(null, 'scrape', DOORWAY[0], DOORWAY[1]); s.emit('lead', 'shake', 3);
        s.mark(null, 'post0', MARK.SCRAPE, 17.1, 36.75); s.mark(null, 'post1', MARK.SCRAPE, 17.1, 39.35);
        s.emit(null, 'splinter', 17.5 * T, 37 * T, 5);
      })());
      s.prop('lie', { x: 12.9, y: 37.1, r: 24, text: '躺下', show: p => isLead(p) && !lying, use: () => { lying = true; } });
      yield () => lying;
      s.drop('lie'); s.task('lead'); s.set('lead', { goal: null }); s.hold('lead');
      yield* s.slide('shield', 13.1, 37, 0.3); s.camera('lead', 13.6, 38);
      at(s, 'shield', [BED[0], BED[1], -90, P.LIE]); s.sfx('lead', 'cloth', 13, 37);
      yield 1.2;
      s.black('lead', 1, 3.2);
      const t1 = s.clock;
      yield 6.4;
      yield s.until(() => other.done, 40);
      yield () => noDoc(s);
      s.stop(moving);
      if (s.clock - t1 < 7.5) yield 1;
    }
  };
};
