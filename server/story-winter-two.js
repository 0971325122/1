'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》：兩個人玩的時候，後進來的那一位自己的那幾段
 *
 * 其餘的場景兩個人一起演（server/story-winter.js、story-winter-day2.js、story-winter-day3.js…）。單機模式只有一個人，用不到這個檔案，
 * 所以 tools/solo-bundle.js 不打包它（story-winter.js 找得到才載入）。
 * 匯出一個函式：把 kit（story-winter.js 的小工具）傳進來，回傳 { talk, cry, asleep, door, day, hide, cover, pact, night, late, notes, barricade, dawn, whisper, dusk }。
 * talk = 後來的那位找別人搭話時聽到的（第幾天 → 誰 → 一句一句）；cry = 他看到的短句；其餘每一段都是 generator，和先來的那一位的場景同時演；他中途離開的話，每一個等待都要能自己結束（!mate(s)）。
 */
const T = require('../shared/config.js').TILE;
const { POSE: P, ITEM, MARK, ACT } = require('../shared/story.js');
const X = require('./story-winter-text-two.js');

// 大間的床：[x, y, 方向]（頭朝牆）
const BEDS = [[18.6, 34, -90], [20.2, 34, -90], [24.6, 34, -90], [26.15, 34, -90], [27.7, 34, -90], [29.25, 34, -90],
  [18.55, 41.05, 90], [20.05, 41.05, 90], [21.55, 41.05, 90], [23.05, 41.05, 90], [24.55, 41.05, 90], [26.05, 41.05, 90], [27.55, 41.05, 90], [29.05, 41.05, 90]];

// 後來的那位找他們說話時
const TALK = {
  2: {
    g1: ['包袱不能太大，不然爬不上去。', '別跟他們說我手在抖。'],
    g2: ['下山的路都埋掉了。', '……總比待在這裡強。'],
    g3: ['我問過他了。', '……他說剛剛還在跟軍醫說話。'],
    g4: ['他的名字是我劃掉的。'],
    g5: ['馬廄裡什麼都沒有。連馬都沒有。'],
    g6: ['我不要自己一個人去找。'],
    g7: ['手一停下來就會亂想。'],
    g8: ['昨天晚上的聲音，你也聽到了吧。', '我把床搬去跟他們擠了。'],
    cook: ['火我顧著。你去看看別人。'],
    veteran: ['他又沒對我怎麼樣。', '你們怕你們的，我陪他走一段。']
  },
  3: {
    commander: ['……你、你有睡嗎？'],
    cook: ['他的碗丟出去了。', '我知道碗不夠。丟出去。'],
    g3: ['我去上個茅房，他也要跟。', '……是我叫他跟的。'],
    g4: ['兩個人比較不會亂想。'],
    g7: ['我寫的。「不用排了」。', '老兵還坐在上面。叫他，他不下來。'],
    g8: ['別留我一個人在這裡。']
  },
  4: {
    commander: ['我、我沒事。我數過了，外面剩他一個。', '……不是，外面、外面都沒有人。'],
    g7: ['他剛剛站在窗戶外面。', '……站了好久。'],
    g8: ['別開門。拜託。'],
    cook: ['水燒了，沒東西下鍋。', '他昨天跟我說湯很好喝。我昨天沒煮湯。'],
    g3: ['兩個人一起，不要單獨。表上寫的。'],
    g4: ['他走路整條路都在響。'],
    g5: ['馬廄很冷，可是他不進來。'],
    g6: ['我聽到他在外面跟人講話。', '……外面沒有人。']
  },
  5: {
    commander: ['援、援軍已經過河了。', '……再撐一下就好。'],
    cook: ['鍋子都刷乾淨了。沒東西好煮。', '別看我，看門。'],
    g3: ['我每天練兩百下，結果在這裡頂桌子。'],
    g4: ['照班表，今天是我守門。', '……還真的在守門。'],
    g5: ['這條縫我看了一早上。', '看不到他的時候，更怕。'],
    g6: ['這樣夠不夠重？再搬一張吧。'],
    g7: ['柴剩最後幾根了，省著燒。'],
    g8: ['床也搬過來了。反正沒有人睡得著。']
  }
};
// 頭上的短句
const CRY = { rope: ['結冰了，抓不住！', '再、再一次。', '換那邊！', '快點，他來了！'], last: '別打。我是新兵。' };

module.exports = ({ at, lead, mate, isMate, dist, up, inside, afar, GUARDS }) => ({
  talk: TALK, cry: CRY,
  // 大家都睡著了
  asleep(s) {
    const all = ['recruit', 'veteran', 'cook'].concat(GUARDS), bed = [1, 0, 6, 2, 3, 4, 8, 9, 10, 12, 13];
    all.forEach((k, i) => at(s, k, BEDS[bed[i]].concat([P.LIE])));
    s.black('mate', 1, 0);
  },

  // 被聲響吵醒，走到隔壁門口，推開門（先來的那一位這時候已經閉上眼睛了）
  *door(s, bx, by, ba) {
    s.lay('mate', 'medic', bx, by, ba);
    s.sfx('mate', 'thud', 14, 38);
    yield 1.4;
    s.sfx('mate', 'thud', 14, 38);
    s.camera('mate', 20.6, 36.4);
    s.black('mate', 0, 1.8);
    yield 1.9;
    if (!mate(s)) return;
    at(s, 'recruit', [21.25, 35.4, 90, 0]); s.camera('mate');
    s.sfx('mate', 'cloth', 21, 35);
    s.task('mate', [['看看隔壁是什麼聲音']]);
    s.set('mate', { goal: () => [[17.5 * T, 38 * T]] });
    s.free('mate', 0);
    let pushed = false;
    s.prop('push', { x: 18.5, y: 38, r: 22, text: '推門', show: p => p.sy.role === 'mate' && s.mem.act === 'after', use: () => { pushed = true; } });
    yield () => !mate(s) || s.mem.act === 'after';
    yield s.until(() => !mate(s) || pushed, 16);            // 一直不去推，過一陣子門也會自己開
    s.drop('push');
    if (!mate(s)) return;
    s.task('mate'); s.set('mate', { goal: null }); s.hold('mate');
    s.put('recruit', 18.1, 38, 180);
    s.door('room', true); s.sfx('mate', 'creak', 17.5, 38);
    s.camera('mate', 15.4, 38);
    yield 1.5;
    s.face('shield', 'recruit');
    yield 0.9;
    s.panel('mate', '新兵', 1, undefined, 1);
    yield 3.4;
    s.black('mate', 1, 1.2); yield 1.3;
  },

  // ================================================================ 第二天，白天：替指揮官傳話，跟大家一起找人
  *day(s) {
    const M = () => mate(s), CMD = [16, 18.2], free = p => !p.sy.chat || p.sy.chat.done;
    const busy = () => !!s.mem.door || s.close(lead(s), { x: CMD[0] * T, y: CMD[1] * T }, 104);
    s.camera('mate'); s.free('mate', 0);
    let heard = false, told = null, inn = false;
    s.set('mate', { goal: () => [[CMD[0] * T, CMD[1] * T]] });
    s.prop('two:cmd', {
      x: CMD[0], y: CMD[1], r: 28, text: '敲門', pri: 2, show: p => isMate(p) && !heard && free(p) && !busy(),
      use: p => {
        s.emit(null, 'act', p.id, ACT.KNOCK, 0.4); s.sfx(null, 'knock', CMD[0], 17.6); inn = true;
        const L = lead(s), hi = s.world.scene !== 'day2' ? ['……他、他走了？', ['recruit', '往西牆去了。']] : ['誰？……是、是你啊。他沒、沒跟過來吧？', ['recruit', inside(s, L, 'mess') ? '他還在食堂。' : '沒有。']];
        s.chat(p, 'commander', hi.concat(['去跟大家說，今天離他遠一點。別、別一個人走動。', '還、還有軍醫……從昨晚就沒看到人。你也幫忙找找。']), () => { heard = true; });
      }
    });
    yield () => {
      if (!M()) return true;
      if (free(M())) inn = false; else if (inn && busy()) { s.hush(M()); inn = false; }      // 他走近了：門裡就不出聲了
      const w = busy() ? '等盾衛走開' : ''; if (w !== told && !heard) { told = w; s.task('mate', [['去找指揮官', 0, w]]); }
      return heard;
    };
    s.drop('two:cmd');
    if (!M()) return;
    // 兩件事一起做：兩個地方要傳話；三個地方要找
    const TO = {
      cook: ['廚子', [['recruit', '指揮官說，今天離他遠一點。'], '操，用得著他說？', '湯我照煮。他要喝就給他喝，別讓他進來就好。']],
      g1: ['後院的兩個人', [['recruit', '指揮官說，今天離他遠一點。'], '不用他說。', ['g2', '軍醫呢？你有沒有看到他？'], ['recruit', '……沒有。']]]
    };
    const SPOT = [['醫務室', 33.6, 36.4, 'g8', [32.6, 37.4, 90, 0], '床是涼的。'], ['馬廄', 57, 36, 'g6', [58.4, 35.4, 90, 0], '這裡也沒有。'], ['宿舍', 24.6, 36.4, 'g7', [26.4, 37.2, 180, 0], '這裡沒有。']], seen = [0, 0, 0];
    const keys = Object.keys(TO), left = { cook: 1, g1: 1 }, togo = () => keys.filter(k => left[k]), rest = () => SPOT.filter((q, i) => !seen[i]);
    const list = () => { const a = togo().map(k => TO[k][0]), b = rest().map(q => q[0]); s.task('mate', [['替指揮官傳話', !a.length, a.length ? '還差' + a.join('、') : ''], ['跟大家找軍醫', !b.length, b.length ? '還沒找過' + b.join('、') : '']]); };
    for (const k of keys) s.prop('two:' + k, {
      at: k, r: 32, pri: 2, text: '傳話', show: p => isMate(p) && !!left[k] && free(p),
      use: p => s.chat(p, k, TO[k][1], () => { left[k] = 0; list(); })
    });
    SPOT.forEach((q, i) => {
      if (q[4] && up(s, q[3])) { s.stand(q[3]); s.run((function* () { yield* s.walk(q[3], q[4][0], q[4][1], 60); const a = s.actors.get(q[3]); if (a && a.p.alive && !s.mem.leaving) { s.look(q[3], q[4][2]); s.shy(q[3], { r: 72, speed: 50 }); } })()); }
      s.prop('two:look' + i, { x: q[1], y: q[2], r: 30, pri: 2, text: '找找看', show: p => isMate(p) && !seen[i] && free(p), use: p => s.work(p, 1.2, P.KNEEL, () => { seen[i] = 1; list(); if (up(s, q[3]) && s.close(p, s.body(q[3]), 150)) s.bubble(q[3], q[5], 2.4, 'mate'); }) });
    });
    list();
    s.run((function* () { for (;;) { yield 6.5; if (!rest().length || s.world.scene === 'horn' || !M()) return; const k = ['g8', 'g6', 'g7'][Math.floor(Math.random() * 3)]; if (up(s, k) && !s.close(lead(s), s.body(k), 150)) s.bubble(k, '軍醫——', 1.8, 'mate'); } })());
    s.set('mate', { goal: p => nearest(p, rest().map(q => [q[1], q[2]]).concat(togo().map(k => s.body(k)).filter(q => q && q.alive).map(q => [q.x / T, q.y / T, q.id]))).map(q => (q.length > 2 ? [q[2]] : q)) });
    yield () => !M() || (!togo().length && !rest().length);
    s.mem.sent = true; if (!M()) return;
    yield 2;
    s.task('mate', [['回去跟指揮官說']]);
    s.set('mate', { goal: () => [[CMD[0] * T, CMD[1] * T]] });
    let back = false;
    s.prop('two:cmd', { x: CMD[0], y: CMD[1], r: 28, text: '敲門', pri: 2, show: p => isMate(p) && !back && free(p) && !busy(), use: p => { s.emit(null, 'act', p.id, ACT.KNOCK, 0.4); s.sfx(null, 'knock', CMD[0], 17.6); s.chat(p, 'commander', [['recruit', '都找過了。沒有。'], '……知、知道了。', '天、天黑以後都過來這裡睡。別讓他知道。'], () => { back = true; }); } });
    yield () => !M() || back;
    if (!M()) return;
    s.drop('two:cmd'); s.task('mate', [['天黑以後到指揮官室']]); s.set('mate', { goal: null });
    yield () => !M() || s.world.scene === 'horn';
  },

  // ================================================================ 第二天，入夜到深夜：大家擠在指揮官室；等他回房，去把門閂上。now = 直接從裡面開始
  *hide(s, now) {
    const M = () => mate(s), DOOR = [16, 18.2];
    let inn = false;
    if (!now) {
      s.hush(M()); s.free('mate', 0);
      s.task('mate', [['到指揮官室']]); s.set('mate', { goal: () => [[DOOR[0] * T, DOOR[1] * T]] });
      s.prop('two:in', { x: DOOR[0], y: DOOR[1], r: 28, text: '進去', pri: 2, show: p => isMate(p) && !inn, use: () => { inn = true; } });
      yield () => !M() || inn || s.world.scene === 'pot';
      s.drop('two:in');
      if (!M()) return;
      s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); s.sfx('mate', 'door', 16, 17.6); s.black('mate', 1, 0.6); yield 0.8;
    }
    if (!M()) return;
    for (const h of s.mem.leaving || []) s.stop(h);
    // ---- 屋子裡 ----
    const SIT = { commander: [15.6, 14.4, 90, P.SIT], cook: [13, 14.2, 0, P.GROUND], veteran: [18.6, 15.8, 200, P.GROUND], g1: [12.6, 15.2, 0, P.LIE], g2: [14, 15.6, 180, P.GROUND], g3: [17.4, 14.2, 90, P.GROUND], g4: [18, 13, 180, P.LIE], g5: [13.2, 12.8, 0, P.GROUND], g6: [14.4, 16.3, -90, P.COWER], g7: [16.9, 15.9, 180, P.GROUND], g8: [12.2, 13.4, 0, P.LIE] };
    for (const k of Object.keys(SIT)) { at(s, k, SIT[k]); s.show(k); }
    at(s, 'recruit', [15.9, 15.7, 90, 0]); s.camera('mate'); s.free('mate', 0);
    yield 0.4; s.black('mate', 0, 1.2); s.task('mate', [['別出聲']]);
    const SAY = [['g6', '他在外面走。'], ['g3', '噓。'], ['cook', '我火沒關。……操。'], ['veteran', '讓他走。走累了就會睡。'], ['g5', '他停下來了。'], ['commander', '別、別看窗戶。']];
    for (let i = 0; M() && !s.mem.bed; i++) {
      yield s.until(() => !M() || !!s.mem.bed, 7.5);
      if (!M() || s.mem.bed) break;
      if (s.world.scene === 'pot') { const q = SAY[i % SAY.length]; s.bubble(q[0], q[1], 2.6, 'mate'); }
    }
    if (!M()) return;
    // ---- 他睡了：去把宿舍的門從外面閂上 ----
    s.bubble('commander', '他、他回房了。去。', 2.6, 'mate');
    yield 1.6; if (!M()) return;
    s.hold('mate'); s.black('mate', 1, 0.6); yield 0.8; if (!M()) return;
    s.put('recruit', 21.6, 29.4, 60); s.door('dorm', false); s.free('mate', 0); s.black('mate', 0, 0.8);
    s.task('mate', [['把宿舍的門閂上', 0, '輕一點']]); s.set('mate', { goal: () => [[23 * T, 31.8 * T]] });
    let shut = false;
    s.prop('two:bolt', { x: 23, y: 31.6, r: 28, text: '閂門', pri: 3, show: p => isMate(p) && !shut, use: p => { shut = true; p.aim = Math.PI / 2; s.work(p, 1.4, P.PUSH, () => { s.sfx(null, 'bolt', 23, 32.6); s.mem.bolted = true; }); } });
    yield s.until(() => !M() || s.mem.bolted, 40);
    s.drop('two:bolt'); if (!M()) return;
    s.task('mate'); s.set('mate', { goal: null }); yield 1.2;
    s.hold('mate'); s.black('mate', 1, 1.4); yield 1.6;
  },

  // ================================================================ 第三天，早晨：把鏡子蓋起來
  *cover(s) {
    const M = () => mate(s), G = [['g0', 27.4, 32.75, 27.4, 35.5], ['g1', 14.6, 34.75, 14.6, 36.5], ['g2', 35.7, 32.75, 35.7, 34.3]], ok = [0, 0, 0], n = () => ok.reduce((a, b) => a + b, 0);
    at(s, 'recruit', [21.4, 36, -90, 0]); s.camera('mate'); s.hold('mate');
    G.forEach(q => s.mark('mate', q[0], MARK.GLASS, q[1], q[2]));
    yield 3.4; if (!M()) return;
    s.free('mate', 0);
    const list = () => s.task('mate', [['把鏡子蓋起來', n() >= 3, n() >= 3 ? '' : n() + '／3']]);
    list(); s.set('mate', { goal: p => nearest(p, G.filter((q, i) => !ok[i]).map(q => [q[3], q[4]])) });
    G.forEach((q, i) => s.prop('two:' + q[0], { x: q[3], y: q[4], r: 26, pri: 2, text: '蓋上', show: p => isMate(p) && !ok[i], use: p => { p.aim = -Math.PI / 2; s.sfx(null, 'cloth', q[3], q[4]); s.work(p, 0.9, P.HIT, () => { ok[i] = 1; s.mark('mate', q[0]); list(); }); } }));
    yield () => !M() || n() >= 3;
    if (!M()) return;
    yield 1.2;
    yield* this.pact(s);
  },
  // 第三天，白天：後院的兩個人今天晚上要走
  *pact(s) {
    const M = () => mate(s); let told = false;
    s.free('mate', 0); s.task('mate', [['去後院找他們兩個']]);
    s.set('mate', { goal: () => { const q = s.body('g1'); return q && q.alive ? [[q.id]] : []; } });
    s.prop('two:g1', { at: 'g1', r: 32, pri: 2, text: '說話', show: p => isMate(p) && !told && (!p.sy.chat || p.sy.chat.done) && !s.close(lead(s), s.body('g1'), 110), use: p => s.chat(p, 'g1', ['今天晚上走。', '繩子綁好了，在西牆的內側。', ['g2', '……他呢？'], ['recruit', '我會想辦法。']], () => { told = true; s.mem.sent = true; }) });
    yield () => !M() || told || s.world.scene === 'watch';
    s.drop('two:g1'); if (!M()) return;
    s.task('mate', [['天黑以後送他們兩個出去', 0, '先在後院等']]);
    yield () => !M() || s.world.scene === 'watch';
  },

  // ================================================================ 第三天，入夜：送兩個人到西牆的繩子；敲鐘
  *night(s, st, o) {
    const M = () => mate(s), ROPE = [9.1, 22], BELL = [34, 15.7], two = ['g1', 'g2'], me = M();
    s.stop(s.mem.two); for (const k of Array.from(s.props.keys())) if (k.indexOf('two:') === 0) s.drop(k);
    s.hush(me); s.free('mate', 0);
    const alone = () => two.forEach((k, i) => { if (up(s, k) && (st.run[k] === 'wait' || st.run[k] === 'way')) s.run(o.sneak(s, st, k, i)); });
    s.prop('two:bell', { x: BELL[0], y: BELL[1], r: 32, text: '敲鐘', show: p => isMate(p) && s.clock > (st.bell || -99) + 15, use: p => { s.work(p, 0.6, P.HIT, () => { s.sfx(null, 'bell', 34, 14.9); o.alarm(s, st); }); } });
    s.task('mate', [['到後院接他們兩個']]);
    s.set('mate', { goal: () => { const q = two.map(k => s.body(k)).find(q => q && q.alive); return q ? [[q.id]] : []; } });
    yield s.until(() => !M() || two.some(k => up(s, k) && s.close(M(), s.body(k), 62)) || st.two >= 2, 45);
    if (!M() || !two.some(k => up(s, k) && s.close(M(), s.body(k), 62))) { alone(); if (!M()) return; } else {
      two.forEach((k, i) => { if (up(s, k)) { st.run[k] = 'way'; s.follow(k, 'recruit', 24 + i * 15, 70); } });
      s.bubble('g2', '走吧。', 1.8, 'mate');
      s.task('mate', [['送他們到西牆的繩子']]);
      const wall = () => { const p = lead(s); return !!p && dist(p, ROPE[0], ROPE[1]) < 190; }, ready = p => two.every(k => !up(s, k) || (st.run[k] === 'way' && s.close(p, s.body(k), 84)));
      let hold = false, told = '';
      s.set('mate', { goal: () => [[ROPE[0] * T, ROPE[1] * T]].concat(wall() ? [[BELL[0] * T, BELL[1] * T]] : []) });
      s.prop('two:rope', { x: ROPE[0], y: ROPE[1], r: 36, text: '扶住繩子', show: p => isMate(p) && !hold && ready(p), use: p => { hold = true; p.aim = Math.PI; s.work(p, 1.6, P.PUSH, () => {}); } });
      yield s.until(() => {
        if (!M() || hold || st.two >= 2) return true;
        const w = wall() ? '他就在牆上。敲鐘也許能引開他' : ''; if (w !== told) { told = w; s.task('mate', [['送他們到西牆的繩子', 0, w]]); }
        return false;
      }, 80);
      s.drop('two:rope');
      if (hold) two.forEach((k, i) => { if (up(s, k)) { st.run[k] = 'rope'; s.run((function* () { yield i * 0.9; if (up(s, k)) yield* o.escape(s, st, k, i); })()); } }); else alone();
      if (!M()) return;
    }
    yield 0.5;
    s.task('mate', [['引開盾衛', 0, '廣場的鐘']]);
    s.set('mate', { goal: () => (s.clock > (st.bell || -99) + 15 ? [[BELL[0] * T, BELL[1] * T]] : []) });
    yield () => !M() || st.two >= 2;
    s.drop('two:bell');
    s.task('mate'); s.set('mate', { goal: null });
  },

  // ================================================================ 第三天，深夜：西牆的冊子，在食堂裡傳看
  *late(s) {
    const M = () => mate(s), OLD = [4.55, 31.4];
    s.hush(M()); s.hold('mate'); s.task('mate'); s.black('mate', 1, 1.1); yield 1.3;
    if (!M()) return;
    s.put('recruit', 9.1, dist(lead(s), 9.1, 33.6) < 230 ? 14 : 33.6, 180); s.free('mate', 0); s.black('mate', 0, 1.2);
    s.task('mate', [['去西牆看看老兵']]);
    s.set('mate', { goal: () => [[OLD[0] * T, OLD[1] * T]] });
    let got = false;
    s.prop('two:legend', { x: OLD[0], y: OLD[1], r: 32, pri: 2, text: '撿起冊子', show: p => isMate(p) && !got, use: p => { s.mark(null, 'legend'); s.read(p, 'legend', () => { got = true; }); } });
    yield s.until(() => !M() || got, 55);
    s.drop('two:legend'); s.mark(null, 'legend');
    if (!M()) return;
    s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); s.black('mate', 1, 0.9); yield 1.2;
    if (!M()) return;
    // ---- 大家都在食堂 ----
    const SIT = { commander: [50.8, 15, 40], recruit: [50.7, 16.1, -40], cook: [52, 15, 150], g3: [52, 16.1, 200], g4: [53.2, 15.05, 180], g5: [53.2, 16.1, 190], g6: [50.7, 17.9, -70], g7: [51.9, 18.1, -100] };
    for (const k of Object.keys(SIT)) at(s, k, SIT[k]);
    s.camera('mate', 52, 16.5); s.sfx('mate', 'door', 47.6, 16.5);
    yield 0.4; s.black('mate', 0, 1.1); yield 1.4;
    // 冊子一個一個傳下去
    const hand = ['recruit', 'commander', 'cook', 'g5', 'g3'];
    for (let i = 0; i < hand.length; i++) {
      const k = hand[i]; if (!s.body(k)) return;
      if (i) { s.item(hand[i - 1], 0); s.pose(hand[i - 1], 0); s.face(hand[i - 1], k); }
      s.item(k, ITEM.BOOK); s.pose(k, P.READ); s.sfx('mate', 'paper', s.body(k).x / T, s.body(k).y / T);
      yield i === 0 ? 0.9 : 1.5;
      if (k === 'cook') yield* s.say({ who: 'cook', text: '……操。' }, { to: 'mate', gap: 0.2 });
      if (!M()) return;
    }
    s.item('g3', 0); s.pose('g3', 0);
    for (const k of GUARDS.slice(2, 7).concat(['cook'])) s.face(k, 'commander');
    s.camera('mate'); s.free('mate', 0); s.task('mate', [['別出聲']]);
    yield 9; if (!M()) return;
    s.hold('mate'); s.black('mate', 1, 1.6); yield 1.9;
  },
  // ================================================================ 第四天，白天：把一張紙條塞進每一扇門底下
  *notes(s) {
    const M = () => mate(s), free = p => !p.sy.chat || p.sy.chat.done, near = () => { const p = lead(s), m = M(); return !!p && !!m && Math.hypot(p.x - m.x, p.y - m.y) < 118; };
    let got = false, told = null;
    yield 5.4; if (!M()) return;
    s.camera('mate'); s.free('mate', 0); s.task('mate', [['跟指揮官說話']]);
    s.set('mate', { goal: () => { const q = s.body('commander'); return q ? [[q.id]] : []; } });
    s.prop('two:cmd', { at: 'commander', r: 34, pri: 2, text: '說話', show: p => isMate(p) && !got && free(p), use: p => s.chat(p, 'commander', ['這、這張你看一下。每一扇門底下都塞一張。', '天黑以前，大、大家都到食堂。', ['recruit', '他呢？'], '別、別讓他知道。'], () => s.read(p, 'slip4', () => { got = true; })) });
    yield () => !M() || got;
    s.drop('two:cmd'); if (!M()) return;
    const TO = [['食堂', 46.4, 16.5, 'cook', '……收到了。'], ['馬廄', 51.3, 36, 'g5', '知道了。你快走。'], ['宿舍', 23, 31.5, '', '']], ok = [0, 0, 0], rest = () => TO.filter((q, i) => !ok[i]);
    const list = () => { const w = near() ? '等盾衛走開' : (rest().length ? '還差' + rest().map(q => q[0]).join('、') : ''); if (w === told) return; told = w; s.task('mate', [['把紙條塞進門縫', !rest().length, w]]); };
    list(); s.set('mate', { goal: p => nearest(p, rest().map(q => [q[1], q[2]])) });
    TO.forEach((q, i) => s.prop('two:slip' + i, {
      x: q[1], y: q[2], r: 28, pri: 2, text: '塞紙條', show: p => isMate(p) && !ok[i] && !near(),
      use: p => s.work(p, 0.9, P.KNEEL, () => { ok[i] = 1; s.sfx('mate', 'paper', q[1], q[2]); s.mark('mate', 'slip' + i, MARK.NOTE, q[1] + (i ? 0.3 : 0.5), q[2] + 0.4, 70); list(); if (q[3]) s.bubble(q[3], q[4], 2.4, 'mate'); })
    }));
    yield () => { list(); return !M() || !rest().length; };
    TO.forEach((q, i) => s.drop('two:slip' + i)); s.mem.sent = true; if (!M()) return;
    yield 1.4; if (!M()) return;
    s.task('mate', [['天黑以前到食堂']]); s.set('mate', { goal: null });
  },

  // ================================================================ 第四天，傍晚（part 0）和深夜（part 1）：把桌子搬到食堂的門口
  *barricade(s, part) {
    const M = () => mate(s), ear = s.mem.ear || {};
    if (!M()) return;
    at(s, 'recruit', [52.2, 17.9, 180, 0]); s.camera('mate', 51.6, 16.6); s.hold('mate');
    let n = part ? 3 : 0;
    const put = [[48.9, 15.1, 90], [48.9, 17.9, 90], [49.4, 16.5, 90], [50, 15.3, 90], [50, 17.7, 90]], end = part ? put.length : 3;
    for (let i = 0; i < n; i++) s.mark('mate', 'table' + i, MARK.TABLE, put[i][0], put[i][1], put[i][2]);
    if (part) { yield 0.6; s.black('mate', 0, 1.4); yield 1.2; } else {
      yield 2.4;
      yield* s.say({ who: 'commander', text: '桌子。把、把桌子搬到門口。' }, { to: 'mate' });
      yield* s.say({ who: 'cook', text: '輕一點。' }, { to: 'mate' });
    }
    if (!M()) return;
    // ---- 搬桌子：他在門外的時候全部停下來 ----
    const HANDS = ['g3', 'g4', 'cook'];
    let still = false, last = -9;
    const outside = () => !!s.mem.door || (!!part && !s.mem.bed && dist(lead(s), 47.6, 16.5) < 120);
    const count = () => s.task('mate', [still ? ['別出聲'] : ['把桌子搬到門口', n >= end, n >= end ? '' : (n - (part ? 3 : 0)) + '／' + (end - (part ? 3 : 0))]]);
    count(); s.camera('mate'); s.free('mate', 0);
    s.set('mate', { goal: () => (still || n >= end ? [] : [[51.2 * T, 16.7 * T]]) });
    s.prop('two:push', {
      x: 50.6, y: 16.6, r: 44, text: '推桌子', show: p => isMate(p) && n < end && !outside() && !still && s.clock > last + 1.4,
      use: p => {
        s.face('commander', 49, 16.5); p.aim = Math.PI;
        for (const k of HANDS) { s.look(k, 180); s.pose(k, P.PUSH); }
        s.sfx('mate', 'drag', 49.4, 16.5); afar(s, 'lead', 'drag', 50, 16.5, 250);
        s.work(p, 1.7, P.PUSH, () => { last = s.clock; s.mark('mate', 'table' + n, MARK.TABLE, put[n][0], put[n][1], put[n][2]); n++; s.sfx('mate', 'drop', 49, 16.5); for (const k of HANDS) s.pose(k, 0); count(); });
      }
    });
    const t0 = s.clock;
    for (;;) {
      yield 0.2; if (!M()) return;
      const o = outside();
      if (o && !still) { still = true; count(); if (part) { s.bubble('cook', '噓。', 1.6, 'mate'); s.sfx('mate', 'hush', 50.9, 16.5); } for (const k of HANDS) { s.look(k, 180); s.pose(k, 0); } }
      if (!o && still) { still = false; count(); s.bubble('g4', part ? '……走了。' : '走了沒？', 1.8, 'mate'); }
      if (n >= end || (part && s.mem.bed && s.clock > t0 + 90)) break;
      if (!part && s.world.scene !== 'shut') return;
    }
    s.drop('two:push'); s.mem.piled = true; s.set('mate', { goal: null });
    if (!part) return;
    // 堆好了：整扇門後面都是東西
    yield 0.6; if (!M()) return;
    if (M().x < 51.6 * T) yield* s.slide('recruit', 51.9, Math.max(14.9, Math.min(18.3, M().y / T)), 0.5);
    s.door('block', false); for (let i = 0; i < put.length; i++) s.mark('mate', 'table' + i);
    s.sfx('mate', 'drop', 49, 16.5); s.task('mate', [['別出聲']]);
    yield () => !M() || s.mem.bed;
    yield 2; if (!M()) return;
    s.hold('mate'); s.task('mate'); s.black('mate', 1, 2.6); yield 3;
  },

  // ================================================================ 第五天，清晨到上午：食堂裡。peek = 從門縫看得到廣場
  *dawn(s, peek) {
    const M = () => mate(s);
    at(s, 'recruit', [50.6, 15.9, 180, 0]); s.hold('mate'); s.camera('mate', 52.4, 16.4);
    if (peek) {
      yield 3.7;
      s.bubble('g5', '他一個人站在廣場上。', 2.4, 'mate');
      yield 1.9; if (!M()) return;
      s.camera('mate', 34, 18);
      yield s.until(() => !M() || s.mem.rolled, 18);
      yield 2.3; if (!M()) return;
      s.camera('mate', 52.4, 16.4); yield 1.3;
    }
    if (!M()) return;
    s.camera('mate'); s.free('mate', 0);
    // ---- 釘木板 ----
    const up3 = [0, 0, 0], n = () => up3.reduce((a, b) => a + b, 0), tell = () => s.task('mate', [['加固門板', n() >= 3, n() >= 3 ? '' : n() + '／3']]);
    boards(s, up3, () => !s.mem.door, tell); tell();
    s.set('mate', { goal: p => nearest(p, SLOT.filter((q, i) => !up3[i])) });
    yield () => !M() || n() >= 3 || s.mem.door;
    if (!M()) return;
    if (n() >= 3) yield s.until(() => s.mem.door, 1);
    for (let i = 0; i < 3; i++) s.drop('two:nail' + i);
    // ---- 讓大家安靜 ----
    const LOUD = { g4: '他會進來的。他會進來的。', g6: '（咳、咳……）', g8: '我不要死在這裡。' }, keys = Object.keys(LOUD), left = keys.slice();
    const list = () => s.task('mate', [['讓大家安靜', !left.length, left.length ? (keys.length - left.length) + '／' + keys.length : '']]);
    const calm = k => { left.splice(left.indexOf(k), 1); s.hush(M()); s.look(k, 180); s.pose(k, P.COWER); };
    list();
    s.set('mate', { goal: p => { const q = nearest(p, left.map(k => s.body(k)).filter(b => b && b.alive).map(b => [b.x / T, b.y / T, b.id])); return q.length ? [[q[0][2]]] : []; } });
    for (const k of keys) {
      s.run((function* () { yield keys.indexOf(k) * 0.9; while (left.indexOf(k) >= 0 && !s.mem.still) { s.bubble(k, LOUD[k], 2.3, 'mate'); const b = s.body(k); if (b) s.sfx('mate', 'mutter', b.x / T, b.y / T); yield 3.1; } })());
      s.prop('two:hush:' + k, {
        at: k, r: 34, pri: 2, text: '噓', show: p => isMate(p) && left.indexOf(k) >= 0 && !s.mem.still,
        use: p => { s.face(k, 'recruit'); s.sfx('mate', 'hush', p.x / T, p.y / T); s.bubble('recruit', '噓。', 1.2, 'mate'); calm(k); list(); }
      });
    }
    yield () => !M() || !left.length || s.mem.still;
    for (const k of keys) s.drop('two:hush:' + k);
    if (!M()) return;
    for (const k of left.slice()) calm(k);
    s.mem.still = true; s.set('mate', { goal: null });
    s.task('mate', [['別出聲']]);
  },

  // 門裡的人小聲講話
  *whisper(s) {
    for (const k of ['cook', 'commander']) { const a = s.actors.get(k); if (a) a.pose = 0; }
    s.face('cook', 'commander'); s.face('commander', 47.6, 16.5);
    for (const l of [X.in0, X.in1, X.in2]) { if (!mate(s)) return; yield* s.say(l, { to: 'mate', gap: 0.3 }); }
  },

  // ================================================================ 第五天，傍晚：門一直在震；門破了之後
  *dusk(s, st) {
    const M = () => mate(s);
    at(s, 'recruit', [52.2, 16.05, 180, 0]); s.hold('mate'); s.camera('mate', 51.6, 16.6);
    const up3 = [1, 1, 1];
    for (let i = 0; i < 3; i++) board(s, i, true);
    yield 2.3;
    s.bubble('cook', '他坐在那裡一整天了。', 2.5, 'mate');
    yield () => { const p = lead(s); return !M() || !p || p.sy.pose !== P.GROUND; };
    yield 0.9;
    if (!M()) return;
    s.bubble('g5', '他站起來了。', 2, 'mate'); s.camera('mate'); s.free('mate', 0);
    const tell = () => { const n = up3.reduce((a, b) => a + b, 0); s.task('mate', [['加固門板', 0, n >= 3 ? '' : n + '／3']]); };
    boards(s, up3, () => !st.open, () => { if (st.open) { for (let i = 0; i < 3; i++) board(s, i, false); return; } st.nailed++; tell(); }); tell();
    s.set('mate', { goal: p => nearest(p, SLOT.filter((q, i) => !up3[i])) });
    const CRY = [['g3', '他在撞門！'], ['g6', '頂住！'], ['g4', '木板！快！'], ['g8', '桌子、桌子要倒了！'], ['g7', '再來一下就要破了……']];
    let seen = 0;
    for (;;) {
      yield () => !M() || st.open || st.rams > seen;
      if (!M()) return;
      if (st.open) break;
      seen = st.rams;
      const c = CRY[(seen - 1) % CRY.length]; s.bubble(c[0], c[1], 1.7, 'mate');
      const k = [0, 1, 2].map(i => (i + seen) % 3).find(i => up3[i]);      // 震掉一塊
      if (k !== undefined) { up3[k] = 0; board(s, k, false); tell(); }
    }
    // ---- 門破了 ----
    for (let i = 0; i < 3; i++) { s.drop('two:nail' + i); board(s, i, false); }
    s.bubble('g3', '別讓他進來！', 2, 'mate');
    s.task('mate', [['躲起來']]);
    s.set('mate', { goal: p => (dist(p, 58.6, 20.6) < 40 ? [] : [[58.6 * T, 20.6 * T]]) });
    let said = false;
    yield () => {
      if (!said && st.out.cook) { said = true; s.bubble('cook', '操，你待在後面。', 2.2, 'mate'); }
      return !M() || st.last;
    };
    if (!M()) return;
    s.task('mate', [['別出聲']]);
  }
});

// 釘木板的三個地方：站在哪裡；木板釘在哪裡 [x, y, 角度]
const SLOT = [[50.6, 15.6], [50.6, 18.1], [49.3, 19.25]], NAILED = [[49.8, 15.4, 7], [49.8, 17.7, -9], [49.2, 18.35, 84]];
function board(s, i, on) { s.mark('mate', 'board' + i, on ? MARK.PLANKS : 0, NAILED[i][0], NAILED[i][1], NAILED[i][2]); }
function nearest(p, list) { let b = null, bd = Infinity; for (const q of list) { const d = Math.hypot(q[0] * T - p.x, q[1] * T - p.y); if (d < bd) { bd = d; b = q; } } return !b ? [] : [b.length > 2 ? b : [b[0] * T, b[1] * T]]; }
// up3 = 三塊各自釘著沒有；done() = 多釘好一塊
function boards(s, up3, ok, done) {
  SLOT.forEach((q, i) => s.prop('two:nail' + i, {
    x: q[0], y: q[1], r: 25, pri: 2, text: '釘木板', show: p => p.sy.role === 'mate' && !up3[i] && ok(),
    use: p => {
      s.hush(p); p.aim = Math.atan2(NAILED[i][1] * T - p.y, NAILED[i][0] * T - p.x);
      s.run((function* () { for (let k = 0; k < 3; k++) { yield 0.26; s.sfx(null, 'knock', NAILED[i][0], NAILED[i][1]); yield 0.14; } })());
      s.work(p, 1.3, P.HIT, () => { if (up3[i]) return; up3[i] = 1; board(s, i, true); done(); });
    }
  }));
}
