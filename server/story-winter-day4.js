'use strict';
/*
 * PIXEL ARENA - 劇本《長冬》：第四天（早晨 fourth、傍晚 shut、深夜 listen）
 *
 * 角色、文件、共用的小工具（kit）在 server/story-winter.js 和 story-winter-common.js；後進來的那一位自己的部分在 server/story-winter-two.js。
 * 對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有閒聊、自言自語、任務紙條和按鍵提示。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { fourth, shut, listen }（每一場一個 generator）。每一場都可以從選單直接開始（cold）。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE;
const DOOR = [47.6, 16.5], KNOCK = [46.6, 16.5], TABLE = [21.4, 18.7], BOWL = [45.7, 20.4], DIARY = [20.2, 34.5];

// ------------------------------------------------------------------ 站位
// 廣場上
const AROUND = {
  'by:commander': [TABLE[0], TABLE[1], 0, 0], 'by:veteran': [31.4, 21.4, 0, P.SIT], 'by:medic': [36.6, 21.4, 180, P.WARM], 'by:g5': [28.9, 28.1, -90, P.HIT],
  'by:g6': [38.8, 15.4, 0, P.SHOVEL], 'by:g7': [27.4, 14.8, 90, 0], 'by:g8': [42.6, 26.8, 180, P.SHOVEL]
};
// 屋子裡（後進來的那位去得到的地方）
const HOUSES = {
  commander: [15.6, 14.4, 90, 0], g7: [13, 14.6, 0, P.GROUND], g8: [18.4, 15.6, 180, P.GROUND],
  cook: [52, 12.8, 90, 0], g3: [50.4, 18.1, -90, 0], g4: [55.6, 13.2, 180, P.GROUND], g5: [55.2, 36.2, 180, P.COWER], g6: [55.6, 38.2, 200, P.GROUND]
};
// 傍晚起：都在食堂裡
const MESS = {
  commander: [52.4, 15.2, 180, 0], cook: [50.9, 16.5, 180, 0], g3: [51, 18.2, 180, 0], g4: [51.4, 14.7, 180, 0],
  g5: [54.4, 18.2, 190, P.GROUND], g6: [55.6, 15.4, 180, P.GROUND], g7: [54, 12.6, -90, P.WARM], g8: [58.6, 20.6, 200, P.COWER]
};
// 夜裡，大間的床中間
const AISLE = { 'by:g5': [19.4, 36.8, 0, 0], 'by:g6': [21.4, 38.9, 0, 0], 'by:g7': [26.4, 36.4, 0, 0], 'by:g8': [27.8, 38.7, 0, 0], 'by:cook': [24.9, 39.2, 0, 0], 'by:medic': [28.9, 36.6, 0, 0] };
const NAMES = ['盾衛', '老兵', '哨兵', '軍醫', '廚子', '新兵', '指揮官'].concat(new Array(8).fill('守軍'));      // 名冊上的十五個；第 0 個是他自己

// 五個線索：[代號, x, y, 半徑, 按鍵提示, 看完自己說的話]
const CLUES = [
  ['feet', 31.4, 26.4, 34, '看腳印', '好大的腳印。'],
  ['bowl', BOWL[0], BOWL[1] + 0.7, 28, '看雪裡的碗', '……這是我的碗。'],
  ['frame', 18.4, 38, 20, '看門框', '有東西硬擠過去。'],
  ['board', 13.1, 37.1, 22, '看床板', '床板斷了。誰這麼重？'],
  ['meds', 36.4, 35.6, 24, '看用藥紀錄', '……每天都有人來拿。']
];
const PRINTS = [46.4, 16.8, 45.6, 23.6, 41, 26, 31.4, 26.4, 27, 28.6, 23, 31.4, 23, 34.2, 22.6, 37.6, 17.6, 38, 14.4, 37.6, 13, 37.1];      // 他自己的：從食堂門口一路到床邊
const GONE = [[24.4, 30.9, 33, 30.8, 41, 30.4, 45.4, 28.6, 46.6, 18.6], [21.4, 30.8, 16.6, 28.6, 16.2, 19.4], [25, 31, 38, 31.6, 47, 34.6, 51.6, 36.2]];      // 其他人的

module.exports = kit => {
  const { at, place, lead, mate, isLead, noDoc, cut, papers, chatter, dist, doors, dress, scars, afar, walkabout, knock, OPEN, TALK } = kit;
  const DAY = { day: 4, on: 24, k: 3, ate: 5, folk: {}, shy: [] };
  const WORDS = {
    'by:commander': ['腳印還在雪上，順著看。', '門框、床板，都去看一遍。藥也點一點。'],
    'by:veteran': ['碗也會長腳？丟在食堂外面那個，是誰的？', TALK.veteran[2]],
    'by:medic': ['藥櫃的紀錄在桌上，你自己看。', '手套記得戴。'],
    'by:g5': ['宿舍昨天晚上好大一聲。', '我還以為屋頂塌了。'],
    'by:g6': ['這腳印不是我的。你看，差這麼多。'], 'by:g7': ['十五個都在，我點過了。'], 'by:g8': TALK.recruit.slice(0, 1)
  };
  const trails = s => {
    s.emit('lead', 'trail', PRINTS.map(v => Math.round(v * T)), 3);
    for (const g of GONE) s.emit('lead', 'trail', g.map(v => Math.round(v * T)), 0, 1);
  };
  // 這一天開始的樣子；living = 其他人在哪裡（先來的那位看不到他們）
  function open(s, living, shut) {
    dress(s, DAY); doors(s, OPEN.filter(d => d !== 'mess').concat(shut ? [] : ['mess', 'cmd']), shut ? ['block'] : []);
    for (const k of Object.keys(living)) { at(s, k, living[k]); s.show(k, 'mate'); }
    for (let i = 0; i < 3; i++) s.mark(null, 'dump' + i, MARK.EMPTY, BOWL[0] + [0, 0.7, -0.55][i], BOWL[1] + [0, 0.35, 0.6][i]);
    s.mem.found = 0; s.mem.take = () => { s.mem.sent = true; };
  }

  // ------------------------------------------------------------------ 聽得到有人跑開、關上門，走過去什麼都沒有
  const RUNS = [
    { x: 45.4, y: 17, r: 150, by: [44, 18.4, 46.6, 16.6, 50, 16.5], door: 'mess' },
    { x: 16, y: 19.4, r: 140, by: [20, 21, 16.4, 18.6, 16, 15], door: 'cmd' },
    { x: 50.4, y: 36, r: 150, by: [46, 34, 51.6, 36, 55, 36], door: 'stable' },
    { x: 23, y: 34.4, r: 120, by: [26.4, 36.4, 23, 33.4, 23, 30.6, 31, 28.6] },
    { x: 34, y: 34, r: 100, by: [34, 31.4, 38, 30.6, 45, 29] }
  ];
  function* scurry(s, q) {
    s.emit('lead', 'trail', q.by.map(v => Math.round(v * T)), 0, 1);
    for (let i = 0; i + 3 < q.by.length; i += 2) {
      const n = Math.max(1, Math.round(Math.hypot(q.by[i + 2] - q.by[i], q.by[i + 3] - q.by[i + 1]) / 1.5));
      for (let j = 0; j < n; j++) { s.sfx('lead', 'run', q.by[i] + (q.by[i + 2] - q.by[i]) * j / n, q.by[i + 1] + (q.by[i + 3] - q.by[i + 1]) * j / n); yield 0.17; }
    }
    if (!q.door) return;
    const d = s.map.door(q.door), x = d.x + d.w / 2, y = d.y + d.h / 2;
    s.door(q.door, false); s.sfx(null, 'door', x / T, y / T); yield 0.35; s.sfx(null, 'bolt', x / T, y / T);
  }
  function* hiding(s) {
    const back = RUNS.map(() => 0);
    for (;;) {
      yield 0.2;
      const p = lead(s); if (!p) return;
      for (let i = 0; i < RUNS.length; i++) {
        const q = RUNS[i], d = dist(p, q.x, q.y);
        if (d < q.r && back[i] <= s.clock) { back[i] = Infinity; s.run(scurry(s, q)); }
        else if (back[i] === Infinity && d > 330) { back[i] = s.clock + 25; if (q.door) { s.door(q.door, true); s.sfx('mate', 'creak', q.x, q.y); } }      // 他走遠了才又打開
      }
    }
  }

  // ------------------------------------------------------------------ 門裡在拖東西：聽得到，很遠也還聽得到一點
  function* dragging(s, when) {
    for (let i = 0; ; i++) {
      yield 2.2 + (i * 7 % 4) * 0.8;
      if (when() && !(mate(s) && kit.two && !s.mem.piled)) afar(s, 'lead', 'drag', 50, 15.4 + i % 3, 250);      // 兩個人玩的時候，聲音是另一位拖出來的；拖完了才由這裡接著
    }
  }

  // ==================================================================
  return {
    // ================================================================ 早晨到下午
    *fourth(s) {
      const L = () => lead(s);
      yield* cut(s, 1.2);
      s.scene('fourth', 4, 'bleak');
      open(s, HOUSES); place(s, AROUND);
      s.black('lead', 1, 0, '第四天'); s.black('mate', 1, 0, '第二十四天');
      at(s, 'shield', [23.2, 19.2, 190, 0]); s.hold(); s.camera('lead', 22.4, 18.6); trails(s);
      if (!mate(s)) s.mem.sent = true;
      else { at(s, 'recruit', [15.9, 15.7, -90, 0]); if (kit.two) s.mem.two = s.run(kit.two.notes(s)); }
      yield 2.7;
      s.black(null, 0, 1.6); yield 2.2;
      yield* s.say(TX.find0, { by: 'by:commander', gap: 0.5 });
      s.camera('lead'); s.free('lead', 0);
      papers(s, 4); chatter(s, WORDS, 4); s.run(hiding(s));
      s.mark(null, 'diary', MARK.BOOK, DIARY[0], DIARY[1], 12); s.prop('diary', { x: DIARY[0], y: DIARY[1] + 1.1, r: 22, text: '翻日誌', use: p => s.read(p, 'diary') });
      s.mark(null, 'meds', MARK.BOOK, 36.5, 34.4, -8);

      // ---------------------------------------------------------------- 五個線索
      const got = {}; let last = s.clock;
      const left = () => CLUES.filter(q => !got[q[0]]);
      const list = () => s.task('lead', [['找出混進來的人', 0, (CLUES.length - left().length) + '／' + CLUES.length]]);
      list();
      for (const [id, x, y, r, text, words] of CLUES) s.prop('clue:' + id, {
        x, y, r, pri: 3, text, show: p => isLead(p) && !got[id],
        use: p => {
          const done = () => { got[id] = 1; last = s.clock; s.mem.found++; list(); s.bubble('shield', words, 3, 'lead'); };
          if (id === 'meds') { s.read(p, 'meds', done); return; }
          s.work(p, 1.1, P.KNEEL, done);
        }
      });
      // 找了很久都沒有新的：小箭頭指一下最近的那一個
      s.set('lead', { goal: p => { if (s.clock < last + 45) return []; const q = left().sort((a, b) => dist(p, a[1], a[2]) - dist(p, b[1], b[2]))[0]; return q ? [[q[1] * T, q[2] * T]] : []; } });
      yield () => !left().length && !L().sy.doc;
      for (const q of CLUES) s.drop('clue:' + q[0]);
      yield 1.6;

      // ---------------------------------------------------------------- 名冊
      s.task('lead', [['找出混進來的人', 0, '去跟指揮官說']]);
      s.set('lead', { goal: () => { const q = s.body('by:commander'); return q ? [[q.id]] : []; } });
      s.drop('talk:by:commander');
      let told = false;
      s.prop('report', { at: 'by:commander', r: 34, pri: 4, text: '說話', show: p => isLead(p) && !told, use: () => { told = true; } });
      yield () => told;
      s.drop('report'); s.hush(L()); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.mem.quiet = true;
      s.face('shield', 'by:commander'); s.camera('lead', TABLE[0] + 0.4, TABLE[1] - 0.4);
      const mine = Object.keys(AROUND), acts = {}; yield 0.6;
      for (;;) {
        let i = -1;
        s.offer(L(), '名冊', NAMES.map(n => [n]), n => { i = n; s.offer(L()); }, 'list');
        yield () => i >= 0;
        yield 0.5;
        if (i > 0) break;
        // 他選了自己
        s.set('lead', { hush: true });
        for (const k of mine) { const a = s.actors.get(k); if (!a) continue; acts[k] = a.pose; a.pose = a.pose === P.SIT ? P.SIT : 0; }
        yield 2;
        s.set('lead', { hush: false });
        yield* s.say(TX.find2, { by: 'by:commander', gap: 0.3 });
        for (const k of mine) if (acts[k]) s.pose(k, acts[k]);
      }
      yield* s.say(TX.find1, { by: 'by:commander', gap: 0.7 });
      s.camera('lead'); s.free('lead', 0);
      yield 1.2;
      if (mate(s)) yield s.until(() => !mate(s) || s.mem.sent, 40);      // 另一位的東西還沒送完：晚一點再天黑
      yield () => noDoc(s);
    },

    // ================================================================ 傍晚，食堂的門口
    *shut(s) {
      const L = () => lead(s), two = () => !!mate(s) && !!kit.two;
      yield* cut(s, 1.1);
      s.scene('shut', 4, 'dusk');
      open(s, MESS, !mate(s)); if (mate(s)) { s.door('mess', false); s.door('cmd', false); }
      place(s, { 'by:veteran': AROUND['by:veteran'], 'by:medic': AROUND['by:medic'], 'by:commander': [38.4, 18.6, 0, 0] });
      s.put('shield', 34.2, 23.6, 0); trails(s); s.mem.door = false; s.mem.piled = !mate(s);
      if (two()) s.mem.two = s.run(kit.two.barricade(s, 0)); else if (mate(s)) at(s, 'recruit', [52, 17.8, 180, 0]);
      yield 0.5; s.black(null, 0, 1.6); s.free('lead', 0); papers(s, 4);
      const far = () => !s.mem.door, noise = s.run(dragging(s, far));
      s.sfx('lead', 'drag', 48, 16.5);
      s.task('lead', [['去食堂']]); s.set('lead', { goal: () => [[KNOCK[0] * T, KNOCK[1] * T]] });
      let asked = false;
      s.prop('ask', { x: KNOCK[0], y: KNOCK[1], r: 28, text: '敲門', show: p => isLead(p) && !asked, use: () => { asked = true; } });
      yield () => asked;
      s.drop('ask'); s.hush(L()); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null });
      s.mem.door = true;
      yield* s.slide('shield', KNOCK[0], KNOCK[1], 0.35); s.look('shield', 0);
      yield* knock(s, 'shield', DOOR[0], DOOR[1], 2);
      s.stand('cook'); s.pose('cook', 0); s.face('cook', DOOR[0], DOOR[1]);
      yield 0.8;
      for (const l of [TX.shut0, TX.shut1, TX.shut2, TX.shut3]) yield* s.say(l, { to: s.people(), wait: 'lead', gap: 0.45 });      // 看不到人，隔著門聽得到
      // 門縫下面露出一張紙
      let read = false;
      s.mark(null, 'slip', MARK.NOTE, 46.9, 17.7, 80); s.sfx('lead', 'paper', 46.9, 17.6);
      s.prop('slip', { x: 46.6, y: 17.7, r: 26, pri: 2, text: '看紙條', use: p => s.read(p, 'slip4', () => { if (!p.sy || isLead(p)) read = true; }) });
      s.free('lead', 0);
      const t0 = s.clock;
      yield () => { const p = L(); if (!p || p.sy.doc) return false; const d = dist(p, DOOR[0], DOOR[1]); if (d > 90) s.mem.door = false; return (read && d > 110) || d > 190 || s.clock > t0 + 45; };
      s.mem.door = false; yield 2.2;
      yield () => noDoc(s);
      s.stop(noise);
    },

    // ================================================================ 深夜
    *listen(s) {
      const L = () => lead(s), cold = s.world.scene !== 'shut', st = s.mem.ear = { quiet: false, away: false };
      yield* cut(s, 1.1);
      s.scene('listen', 4, 'night');
      open(s, MESS, !mate(s)); if (mate(s)) s.door('mess', false);
      s.door('cmd', false); s.mem.quiet = true; if (!mate(s)) s.mem.piled = true; else if (cold) s.mem.piled = false;
      place(s, AISLE); trails(s); papers(s, 4);
      s.mark(null, 'slip', MARK.NOTE, 46.9, 17.7, 80); s.prop('scrap', { x: 46.6, y: 17.9, r: 22, text: '看紙條', use: p => s.read(p, 'slip4') });
      at(s, 'shield', [36.8, 22.6, 180, 0]);
      const other = mate(s) && kit.two ? s.run(kit.two.barricade(s, 1)) : { done: true };
      yield 0.5; s.black('lead', 0, 1.8);
      let ear = false, leant = false;
      s.prop('ear', { x: KNOCK[0], y: KNOCK[1], r: 24, pri: 2, text: '貼著門聽', show: p => isLead(p) && !leant && !st.away, use: () => { ear = leant = true; } });
      const weep = s.run((function* () {
        for (let n = 0, close = 0; ; n++) {
          yield ear ? 0.9 : 1.5 + Math.random() * 1.3;
          const p = L(); if (!p) return;
          const d = dist(p, DOOR[0], DOOR[1]);
          if (st.quiet) { if (d > 150) st.away = true; continue; }
          if (ear) {                                        // 整個人靠在門上
            s.hush(p); s.hold('lead'); yield* s.slide('shield', 46.95, 16.5, 0.35); s.look('shield', 0); s.pose('shield', P.PUSH);
            yield 0.8; s.sfx('lead', 'sob', 49, 17); s.sfx('mate', 'sob', 58.6, 20.6); yield 2.2; s.sfx('lead', 'sob', 49, 17); yield 1.5;
            s.sfx('lead', 'tread', 46.9, 16.5); yield 0.35; s.sfx('lead', 'held', 48.6, 16.5); st.quiet = true;
            yield 3.4; s.pose('shield', 0); s.free('lead', 0); ear = false; continue;
          }
          close = d < 46 ? close + 1 : 0;
          if (close > 2) { s.sfx('lead', 'held', 48.6, 16.5); st.quiet = true; continue; }
          s.sfx('mate', 'sob', 58.6, 20.6); if (d < 330) s.sfx('lead', 'sob', 50.4, 17);
        }
      })());
      const noise = s.run(dragging(s, () => st.away));
      yield* walkabout(s);
      s.stop(weep); st.quiet = true; st.away = true; s.mem.bed = true;
      yield 1.6;
      s.black('lead', 1, 4.2);
      yield 6.4;
      yield s.until(() => other.done, 45);
      yield () => noDoc(s);
      s.stop(noise);
      yield 0.8;
    }
  };
};
