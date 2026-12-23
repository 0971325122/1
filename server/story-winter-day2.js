'use strict';
/*
 * PIXEL ARENA V0.14 - 劇本《長冬》：第二天（早晨 day2、下午 post、入夜 horn、深夜 pot）
 *
 * 角色、文件、共用的小工具（kit）在 server/story-winter.js 和 story-winter-common.js；後進來的那一位自己的部分在 server/story-winter-two.js；
 * 對打在 server/story-fight.js。對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有閒聊、路過聽到的話、任務紙條和按鍵提示。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { day2, post, horn, pot }（每一場一個 generator）。每一場都可以從選單直接開始（cold）。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE, IN = CFG.IN;

// ------------------------------------------------------------------ 站位
const KNOCK = [16, 18.35], TOP = [5.1, 15.2], GATE = [7.5, 34], BOWL = [48.75, 18.35];
const FOLK = {
  commander: [16, 15.9, 90, 0], veteran: TOP.concat([180, 0]), cook: [63.4, 12.65, -90, P.STIR],
  g1: [60.6, 26.5, -80, P.KNEEL], g2: [62.1, 26.6, -110, 0], g3: [45.4, 20.6, 60, P.SHOVEL], g4: [25.4, 14.35, -90, 0],
  g5: [62.7, 19.4, 0, 0], g6: [64.4, 18.6, 180, 0], g7: [28.9, 28.1, -90, P.HIT], g8: [27.4, 30.6, 0, 0]
};
const SHY = ['cook', 'g1', 'g2', 'g4', 'g5', 'g6', 'g7', 'g8'];
const DAY = { day: 2, on: 9, k: 1, ate: 2, folk: FOLK, shy: SHY };
// 廣場營火邊的兩位
const FIRESIDE = { 'by:g5': [36.6, 21.4, 180, P.WARM], 'by:g6': [31.4, 21.4, 0, P.SIT] };
const NIGHT = '有人翻牆進來了';

module.exports = kit => {
  const { at, place, lead, mate, cut, papers, chatter, dist, isLead, inside, aside, near, up, knock, noDoc, dress, whispers, raid, retreat, indoors, hints, walkabout, MOBS, SEATS, TALK, MURMUR, CREW } = kit;

  // ------------------------------------------------------------------ 閒聊（先來的找他們說話時）
  const WORDS = {
    g1: ['我、我們只是在收東西。', '你、你去忙吧。'],
    g2: ['沒、沒什麼。今天風大，是吧。'],
    g4: ['班、班表改了。你、你去休息就好。'],
    g5: ['我、我搬完就走。'],
    g6: ['沒、沒事。裡面很亂，你別進來。'],
    g7: ['你、你先過，你先過。'],
    g8: ['裡、裡面沒人。你要睡就、就去睡。'],
    cook: ['你、你坐外面就好。這裡油，會滑。'],
    recruit: ['我、我去鏟雪。'],
    'by:g5': TALK.g1, 'by:g6': [MURMUR[0][1][1], TALK.veteran[2]],
    'by:medic': TALK.medic.slice(1), 'by:cook': TALK.cook.slice(2)
  };
  const WHISPER = [[['g1', '……今晚？'], ['g2', '噓。再等等。']], [['g5', '你找過馬廄了沒？'], ['g6', '找過了。']], [['g7', '軍醫還沒回來。']], [['g8', '別往那邊看。']], [['g4', '……']]];

  const daytime = s => s.world.scene === 'day2' || s.world.scene === 'post';       // 路過聽到的話只在白天；天一黑就停
  function company(s) { place(s, FIRESIDE); s.run(oldWords(s)); s.run(whispers(s, WHISPER, () => daytime(s))); }
  // 營火邊的兩位自己聊自己的
  function* oldWords(s) {
    for (;;) {
      yield 6.5;
      if (!daytime(s)) return;
      for (const [k, t] of MURMUR[0]) { const a = s.actors.get('by:' + (k === 'g1' ? 'g5' : 'g6')); if (!a || !a.p.alive || a.talk || !daytime(s)) break; s.bubble(a.key, t, 2.6); yield 2.1; }
    }
  }
  // 早晨那一桌散了之後：廚子回廚房；醫務室有人
  function* settled(s) {
    yield () => { const p = lead(s); return !p || (!inside(s, p, 'mess') && dist(p, 54, 16.5) > 210); };
    s.hide('by:cook'); s.hide('by:medic');
    s.show('cook');
    yield () => dist(lead(s), 35.7, 36) > 270;
    at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]);
  }

  // ==================================================================
  return {
    // ================================================================ 早晨，食堂
    *day2(s) {
      yield* cut(s, 1.2);
      s.scene('day2', 2, 'murk');
      dress(s, DAY); s.show('cook', 'mate');                  // 先來的那位還在食堂裡的時候，廚房先不看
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
        s.face('recruit', BOWL[0], BOWL[1]); yield 0.25;
        s.pose('recruit', P.KNEEL); s.item('recruit', 0); s.mark(null, 'bowl', MARK.BOWL, BOWL[0], BOWL[1]); s.sfx(null, 'drop', BOWL[0], BOWL[1]);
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
      company(s); papers(s, 2); chatter(s, WORDS, 2); s.run(settled(s));

      // ---------------------------------------------------------------- 出了食堂：門外有人在等
      let asked = false;
      s.task('lead', [['去問指揮官今天的班']]);
      s.set('lead', { goal: () => [[KNOCK[0] * T, KNOCK[1] * T]] });
      yield () => { const p = lead(s); return !!p && p.x < 46.4 * T && !p.sy.doc && !p.sy.work; };
      s.hush(lead(s)); s.hold('lead'); s.stand('g3'); s.pose('g3', 0); s.face('g3', 'shield');
      const L = lead(s), side = L.y > 18 * T ? -1 : 1;
      yield* s.walk('g3', Math.max(42.4, L.x / T - 2.3), L.y / T + side * 0.9, 40);
      s.face('g3', 'shield'); s.face('shield', 'g3'); yield 0.6;
      const ear = () => near(s, L.x / T, L.y / T, 140);
      yield* s.say(TX.seek0, { by: 'g3', to: ear(), wait: 'lead' });
      yield* s.say(TX.seek1, { to: ear(), wait: 'lead', gap: 0.7 });
      yield* s.say(TX.seek2, { by: 'g3', to: ear(), wait: 'lead', gap: 0.3 });
      s.run((function* () { yield* s.walk('g3', 41.4, 24.2, 74); s.look('g3', 90); s.shy('g3', { r: 74, speed: 50 }); })());
      s.free('lead', 0);

      // ---------------------------------------------------------------- 上午，隔著門說話
      s.prop('ask', { x: KNOCK[0], y: KNOCK[1] - 0.1, r: 26, pri: 2, text: '敲門', show: p => isLead(p) && !asked, use: () => { asked = true; } });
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
    *post(s) {
      const cold = s.world.scene !== 'day2', L = () => lead(s);
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, DAY);
        s.put('shield', KNOCK[0], 19.4, 90); s.mark(null, 'bowl', MARK.BOWL, BOWL[0], BOWL[1]);
        if (mate(s)) s.put('recruit', 44.6, 24.4, 90); else { at(s, 'recruit', [44.6, 27.4, 90, 0]); s.shy('recruit', { r: 74, speed: 52 }); }
        at(s, 'g3', [41.4, 24.2, 90, 0]); s.shy('g3', { r: 74, speed: 50 });
        at(s, 'by:medic', [35.7, 35.8, -90, P.WRITE]);
      }
      s.scene('post', 2, 'ashen');
      if (cold) { company(s); papers(s, 2); chatter(s, WORDS, 2); s.free('lead', 0); s.black(null, 0, 1.4); if (mate(s) && kit.two) s.mem.two = s.run(kit.two.day(s)); }
      s.task('lead', [[TX.doorTask]]);
      s.set('lead', { goal: () => { const q = s.body('veteran'); return [[q.id]]; } });
      yield () => { const p = L(), q = s.actors.get('veteran'); return !!p && !p.sy.doc && !q.talk && s.close(p, q.p, 50); };
      s.hush(L()); s.hold('lead'); s.mem.wall = true;
      s.face('veteran', 'shield'); s.face('shield', 'veteran'); yield 0.6;
      const ear = () => near(s, L().x / T, L().y / T, 120), say = (l, o) => s.say(l, Object.assign({ to: ear(), wait: 'lead' }, o));
      yield* say(TX.post0);
      yield* say(TX.post1, { gap: 0.4 });
      s.free('lead', 0); s.task('lead', [['陪老兵巡完西牆']]);
      yield* kit.guide(s, 'veteran', 'shield', 5.1, 23.4, 36);
      s.hold('lead'); s.face('veteran', 'shield'); s.face('shield', 'veteran'); yield 0.4;
      yield* say(TX.post2);
      yield* say(TX.post3);
      s.look('veteran', 180);
      yield* say(TX.post4, { gap: 0.6 });
      s.free('lead', 0);
      // ---- 小門 ----
      yield* kit.guide(s, 'veteran', 'shield', 5.2, 33.3, 40);
      yield () => s.close(L(), s.body('veteran'), 62);
      s.hold('lead'); s.task('lead'); s.set('lead', { goal: null });
      s.face('veteran', 'shield'); s.face('shield', 'veteran'); yield 0.35;
      yield* say(TX.post5, { gap: 0.35 });
      yield* say(TX.post6, { gap: 0.2 });
      aside(s, 9, GATE[1]);
      yield* s.walk('shield', 5.8, GATE[1], 50);
      const through = s.run(s.walk('shield', 9.7, GATE[1], 42));
      yield () => through.done || L().x > (GATE[0] - 0.45) * T;
      s.sfx(null, 'bump', GATE[0], GATE[1]); s.sfx(null, 'scrape', GATE[0], GATE[1]); s.emit('lead', 'shake', 3);
      s.mark(null, 'gate0', MARK.SCRAPE, GATE[0], 32.95); s.mark(null, 'gate1', MARK.SCRAPE, GATE[0], 35.05); s.emit(null, 'splinter', GATE[0] * T, 33.1 * T, 5);
      yield () => through.done;
      yield 0.3; s.face('shield', GATE[0], 33.2); yield 1.7;
      s.run(kit.goTo(s, 'veteran', [5.1, 27, 180, 0, 34]));
      s.free('lead', 0); s.mem.wall = false;
      yield 5;
      yield () => !L().sy.doc;
      s.light('dusk');
      if (mate(s)) yield s.until(() => !mate(s) || s.mem.sent, 70);      // 另一位的事還沒做完：天晚一點再黑
    },

    // ================================================================ 入夜，西牆
    *horn(s) {
      const cold = s.world.scene !== 'post', L = () => lead(s), st = { down: 0 };
      if (cold) {
        yield* cut(s, 0.6);
        dress(s, DAY); s.put('shield', 9.8, 33.6, 180);
        if (mate(s)) s.put('recruit', 30.2, 22.6, 180);
      }
      s.scene('horn', 2, 'night', true); s.mem.quiet = true; s.mem.night = st;
      s.stop(s.mem.two); for (const k of Array.from(s.props.keys())) if (k.indexOf('two:') === 0) s.drop(k);
      indoors(s, CREW.filter(k => k !== 'medic' && (k !== 'recruit' || !mate(s))).concat(['by:g5', 'by:g6', 'by:medic']));
      s.mem.take = (x, y, a) => { at(s, 'recruit', [x, y, a * 180 / Math.PI, 0]); indoors(s, ['recruit']); };
      if (cold) { s.free(null, 0); s.black(null, 0, 1.4); }
      s.sfx('lead', 'roar', 1, 24);
      s.task('lead', [[NIGHT]]);
      s.free('lead', IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3);
      s.set('lead', { goal: p => (p.x < 8 * T ? [] : [[5.4 * T, 27 * T]]) });
      if (mate(s) && kit.two) s.mem.two = s.run(kit.two.hide(s));
      const tip = s.run(hints(s, st, NIGHT, [IN.SKILL, IN.SKILL3]));
      yield 2.2;
      const t0 = s.clock, done = () => st.down >= 15 || s.clock > t0 + 130;
      s.run(raid(s, st, [3, 3, 4, 4, 4, 4], 1, 12, done));
      yield () => done() || (st.down >= 8 && s.clock > t0 + 85);
      st.down = Math.max(st.down, 15); s.stop(tip);
      for (const k of MOBS) if (up(s, k)) s.run(retreat(s, k));
      s.task('lead'); s.set('lead', { goal: null, allow: 0 }); s.calm(L());
      yield 3.2;
    },

    // ================================================================ 深夜：廚房的燈還亮著
    *pot(s) {
      const cold = s.world.scene !== 'horn';
      if (cold) { yield* cut(s, 0.6); dress(s, DAY); if (mate(s) && kit.two) s.mem.two = s.run(kit.two.hide(s, true)); } else { s.hold('lead'); s.black('lead', 1, 1.2); yield 1.6; }
      for (const k of Array.from(s.actors.keys())) if (!mate(s) || k.indexOf('by:') === 0 || MOBS.indexOf(k) >= 0) s.hide(k);
      s.scene('pot', 2, 'night'); s.mem.quiet = true; s.mem.take = () => {};
      kit.doors(s, kit.OPEN);
      papers(s, 2); s.drop('note');
      s.put('shield', 38.6, 19.6, 0); s.camera('lead');
      // 沒有人，爐上的鍋子自己在滾
      const POT = [63.25, 11.14], POT2 = [64.75, 11.14]; let open = false;
      s.mark(null, 'bowl'); s.mark(null, 'pot', MARK.STEAM, POT[0], POT[1]); s.mark(null, 'pot2', MARK.STEAM, POT2[0], POT2[1]);
      const boil = s.run((function* () { for (;;) { s.sfx(null, 'boil', POT[0], POT[1]); yield 1.05; if (!open && Math.random() < 0.5) s.sfx(null, 'clink', POT[0], POT[1]); } })());
      s.prop('pot', { x: POT[0], y: 12.7, r: 28, text: '打開鍋蓋', show: () => !open, use: p => { open = true; p.aim = -Math.PI / 2; s.sfx(null, 'clink', POT[0], POT[1]); s.work(p, 0.7, P.STIR, () => s.mark(null, 'pot', MARK.BROTH, POT[0], POT[1])); } });
      s.black('lead', 0, 1.8); yield 1.2;
      yield* walkabout(s);
      s.stop(boil); s.mem.bed = true;
      yield 1.2;
      s.black('lead', 1, 3);
      yield 4.6;
      // 門從外面閂上
      if (mate(s) && s.mem.two && kit.two) yield s.until(() => !mate(s) || s.mem.bolted, 45);
      if (!s.mem.bolted) { s.sfx(null, 'bolt', 23, 32.6); yield 1.6; }
      yield () => noDoc(s);
      yield 1.4;
    }
  };
};
