'use strict';
/*
 * PIXEL ARENA V0.23 - 劇本《字很醜》：兩個人玩的時候，後進來的那一位自己的那幾段（單機不打包，tools/solo-bundle.js 的 SKIP_SERVER）
 *
 * 匯出一個函式：把 kit（story-scrawl.js 的小工具）傳進來。每一段都和先來的那一位同時演；他中途離開的話，每一個等待都要能自己結束（out）。
 * 這裡只寫後來的那位看得到的東西：一律指名 'mate'。
 */
const T = require('../shared/config.js').TILE;
const { POSE: P, ITEM, MARK } = require('../shared/story.js');

const BED = [27.55, 41.05, 90], LAST = [20.2, 34, -90];      // LAST：當天晚上睡的那一張
// 夜裡在宿舍聽到的：[誰, 站哪裡, 一句一句, 明天可以問的]
const GOSSIP = {
  1: [['g3', null, ['你問我他老家在哪？', '我問過。他說忘了。', '你去問問看，看他跟你怎麼說。'], 'r:home'],
    ['g7', null, ['軍醫？人不錯啊，就是話少。', '吃得倒是不少，一碗都不夠。', '不信你自己問他。'], 'r:bowl'],
    ['g8', [25.6, 39.3, 200, P.GROUND], ['你想跟他學？', '他每次看手都先講同一句，我都會背了。', '你去問他第一句是什麼。'], 'r:hand']],
  2: [['g4', null, ['老兵說軍醫欠他東西。', '欠什麼，他不肯跟我說。', '你在那邊幫忙，問一下嘛。'], 'r:debt'],
    ['g8', null, ['指揮官又睡不著了。', '明天要是有人來拿藥，你知道要給幾匙嗎？', '……問清楚再給。'], 'r:half'],
    ['g3', [25.6, 39.3, 200, P.GROUND], ['廚子又燙到手了，叫得整條路都聽到。', '那個要怎麼弄啊？', '問軍醫啊，問我幹嘛。'], 'r:burn']]
};
const MUTTER = [['g8', '再一把，再一把。'], ['shield', '（打呼）'], ['g3', '爐子別滅了。'], ['g7', '（哈欠）'], ['g4', '誰把襪子放這的。']];

module.exports = ({ W, Q, DAYS, MED, COT, inside, lead, mate, isMate, dist, at, wm }) => {
  // 那一夜門口的那一段只有一份
  let old = null; const OLD = () => old || (old = require('./story-winter-two.js')({ at, lead, mate, isMate, dist, up: () => false, inside, afar: () => [], GUARDS: [] }));
  const sleep = s => { const p = mate(s); if (!p) return; s.hush(p); s.ask(p); s.look('recruit', -90); s.pose('recruit', P.LIE); s.black('mate', 1, 1.6); };
  const m = s => mate(s), gone = s => !mate(s);
  const out = (s, f, max) => (max ? s.until(() => gone(s) || f(), max) : () => gone(s) || f());
  const goal = (s, f) => s.set('mate', { goal: () => { const g = f(); return g ? [g.length === 1 ? g : [g[0] * T, g[1] * T]] : []; } });
  const carry = (s, item) => { const p = m(s); if (!p) return; p.sy.carry = item ? 'x' : null; p.sy.pose = item ? P.CARRY : 0; p.sy.item = item && item > 0 ? item : 0; };
  const narr = (s, text) => s.say({ text }, { to: 'mate' });
  // 找一個人說話，說完了叫 done
  function talk(s, id, key, lines, done, o) {
    let had = false;
    s.prop('talk:' + id, Object.assign({ at: key, r: 28, pri: 0, text: '說話',
      show: p => { const a = s.actors.get(key); return isMate(p) && !!a && a.p.alive && !a.talk && (!p.sy.chat || p.sy.chat.done); },
      use: p => { s.chat(p, key, had ? lines.slice(-1) : lines, () => { had = true; if (done) done(); }); } }, o));
  }

  return {
    // ---------------------------------------------------------------- 三十天前：搬柴、手腫、去敲門
    *dawn(s) {
      at(s, 'recruit', [27.55, 39.4, -90, 0]); at(s, 'veteran', [22.4, 38.2, 0, P.SIT]); at(s, 'g3', [24.6, 34, -90, P.LIE]); at(s, 'g7', [29.25, 34, -90, P.LIE]); at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'g1', [53.4, 17.73, -90, P.SIT]);
      yield 0.4; s.black('mate', 0, 1.6); yield 1.8; if (gone(s)) return;
      const FIRE = [['stove', '宿舍', 24, 38.6], ['hearth', '食堂', 54, 12.5]], fed = {}; let near = null;
      const left = () => FIRE.filter(f => !fed[f[0]]), list = () => s.task('mate', [['搬柴進去', !left().length, left().length ? '還差' + left().map(f => f[1]).join('、') : '']]);
      list(); s.free('mate', 0);
      goal(s, () => { const p = m(s); if (!p || !left().length) return null; if (!p.sy.carry) return [25.9, 26.9]; near = left()[0]; return [near[2], near[3]]; });
      talk(s, 'veteran', 'veteran', ['起得真早。', '柴在廣場西南角，一次抱一捆就好。']);
      s.prop('wood', { x: 25.9, y: 26.9, r: 36, text: '搬柴', show: p => isMate(p) && !p.sy.carry && left().length > 0, use: p => { s.sfx('mate', 'wood', 25.9, 26.9); s.work(p, 0.6, P.KNEEL, () => carry(s, -1)); } });
      for (const [id, , x, y] of FIRE) s.prop('feed:' + id, { x, y, r: 30, text: '添柴', show: p => isMate(p) && !!p.sy.carry && !fed[id], use: p => { s.sfx('mate', 'wood', x, y); s.work(p, 0.8, P.KNEEL, () => { fed[id] = 1; carry(s, 0); list(); }); } });
      yield out(s, () => !left().length); if (gone(s)) return;
      s.drop('wood'); for (const f of FIRE) s.drop('feed:' + f[0]);
      s.set('mate', { goal: null }); yield 0.6; s.hold('mate'); yield* narr(s, '手腫起來了。戴著手套都看得出來。'); if (gone(s)) return; s.free('mate', 0);
      talk(s, 'cook', 'cook', ['手怎麼了？', '去給軍醫看，別拿來攪我的湯。']); talk(s, 'veteran', 'veteran', ['軍醫？今天早上還沒看到他出來。', '手先塞進雪裡，再去敲敲看。']);
      // 去敲門：還沒有人應就先去旁邊把手塞進雪裡，等一下再來
      for (let i = 0; ; i++) {
        let hit = false; s.task('mate', [[i ? '再去敲敲看' : '去找軍醫']]); goal(s, () => [34, 31.5]);
        s.prop('knock', { x: 34, y: 31.4, r: 26, text: '敲門', show: p => isMate(p) && !hit, use: () => { hit = true; } });
        yield out(s, () => hit); s.drop('knock'); if (gone(s)) return;
        if (s.mem.back) { s.set('mate', { goal: null }); s.task('mate'); s.hold('mate'); s.mem.knocked = true; return; }
        s.hold('mate'); s.look('recruit', 90); for (let k = 0; k < 3; k++) { s.sfx('mate', 'knock', 34, 32.6); yield 0.34; } yield 1; yield* narr(s, i ? '還是沒有人應。' : '沒有人應。'); if (gone(s)) return; s.free('mate', 0);
        let cold = false; s.task('mate', [['等一下再來', 0, '先把手塞進雪裡']]); goal(s, () => [29, 29.4]);
        s.prop('ice', { x: 29, y: 29.4, r: 26, text: '把手塞進雪裡', show: p => isMate(p) && !cold, use: p => { s.sfx('mate', 'snow', 29, 29.4); s.work(p, 3.4, P.KNEEL, () => { cold = true; }); } });
        yield out(s, () => cold); s.drop('ice'); if (gone(s)) return; yield* narr(s, i ? '手指頭沒感覺了。這樣比較不痛。' : '好冰。'); if (gone(s)) return;
      }
    },

    // ---------------------------------------------------------------- 夜裡，宿舍
    *night(s, n) {
      const late = () => !!s.mem.late, G = GOSSIP[n]; s.mem.late = false; s.mem.topics = [];
      at(s, 'recruit', [27, 38.6, 180, 0]); for (const g of G) if (g[1]) at(s, g[0], g[1]);
      yield 2.6; s.black('mate', 0, 1.4); s.camera('mate'); yield 1.6; if (gone(s)) return;
      let logs = 0, rolls = 0, won = 0, round = 0, busy = false, bed = false; const LOG = 2, ROLL = 5, heard = {};
      const list = () => s.task('mate', [['添柴', logs >= LOG, logs >= LOG ? '' : logs + '／' + LOG], n === 1 ? null : ['捲繃帶', rolls >= ROLL, rolls >= ROLL ? '' : rolls + '／' + ROLL], ['跟他們聊聊軍醫', Object.keys(heard).length >= G.length, Object.keys(heard).length + '／' + G.length], ['睡覺']].filter(Boolean));
      list(); s.free('mate', 0);
      goal(s, () => { const p = m(s); if (!p || busy) return null; if (p.sy.carry) return [24, 38.6]; if (logs < LOG) return [29.2, 37.6]; if (n === 2 && rolls < ROLL) return [28.6, 39.4]; const g = G.find(q => !heard[q[3]]), b = g && s.body(g[0]); return b ? [b.id] : [BED[0], 39.9]; });
      s.prop('log', { x: 29.2, y: 37.6, r: 26, text: '拿柴', show: p => isMate(p) && !p.sy.carry && logs < LOG, use: p => s.work(p, 0.5, P.KNEEL, () => carry(s, -1)) });
      s.prop('feed', { x: 24, y: 38.6, r: 28, text: '添柴', pri: 2, show: p => isMate(p) && !!p.sy.carry, use: p => { s.sfx('mate', 'wood', 24, 38); s.work(p, 0.7, P.KNEEL, () => { logs++; carry(s, 0); list(); }); } });
      if (n === 2) s.prop('roll', { x: 28.6, y: 39.4, r: 24, text: '捲繃帶', show: p => isMate(p) && !p.sy.carry && rolls < ROLL, use: p => { s.sfx('mate', 'cloth', 28.6, 39.4); s.work(p, 1.8, P.KNEEL, () => { rolls++; list(); }); } });
      for (const [k, , lines, topic] of G) talk(s, k, k, lines, () => { if (!heard[topic]) { heard[topic] = 1; s.mem.topics.push(topic); s.emit('mate', 'card', '明天可以問', Q[topic].topic.replace(/^問/, '')); list(); } }, { pri: 1 });
      // 骰子：猜大小
      const dicer = n === 1 ? 'g6' : 'g7'; s.mem.dicer = dicer; at(s, dicer, [22.6, 39.2, 0, P.GROUND]);
      s.prop('dice', { at: dicer, r: 28, pri: 0, text: '猜大小', show: p => isMate(p) && !busy && !p.sy.carry, use: p => {
        if (p.sy.chat && !p.sy.chat.done) return; busy = true; s.hold('mate');
        s.offer(p, '三顆骰子，大還是小？', [['大'], ['小'], ['不玩了']], i => { s.offer(p, '', null); if (i === 2) { busy = false; s.free('mate', 0); return; } s.run((function* () {
          s.sfx('mate', 'clink', 22.6, 39.2); yield 0.9; const d = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 6)), sum = d[0] + d[1] + d[2], hit = (sum > 10) === (i === 0); round++; if (hit) won++;
          yield* s.say({ who: dicer, text: d.join('、') + '，' + (sum > 10 ? '大' : '小') + '。' + (hit ? '算你運氣好。' : '拿來。') + (round > 1 ? '（贏' + won + '／' + round + '）' : '') }, { to: 'mate' }); busy = false; if (!late()) s.free('mate', 0); })()); });
      } });
      const mut = s.run((function* () { for (let i = 0; ; i++) { yield 7 + (i * 5 % 4); const g = MUTTER[i % MUTTER.length], a = s.actors.get(g[0]); if (a && !a.talk && a.p.alive) s.bubble(g[0], g[1], 2.2, 'mate'); } })());
      s.prop('bed', { x: BED[0], y: 39.9, r: 22, text: '睡覺', pri: 0, show: p => isMate(p) && !p.sy.carry && !busy, use: () => { bed = true; } });
      yield out(s, () => bed || (late() && !busy)); for (const k of ['log', 'feed', 'roll', 'dice', 'bed'].concat(G.map(g => 'talk:' + g[0]))) s.drop(k); if (gone(s)) return;
      s.hush(m(s)); s.offer(m(s), '', null); carry(s, 0); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null });
      yield* s.walk('recruit', BED[0], 39.9, 70); if (gone(s)) return; yield* s.slide('recruit', BED[0], BED[1], 0.5); s.look('recruit', 90); s.pose('recruit', P.LIE);
      // 睡不著：翻身、聽爐火，等到天亮
      let turn = 0; if (!late()) s.ask(m(s), '翻身', () => { if (s.clock < turn) return; turn = s.clock + 1.2; s.sfx('mate', 'cloth', BED[0], BED[1]); s.look('recruit', turn % 2 > 1 ? 70 : 110); });
      yield out(s, late); if (m(s)) { s.ask(m(s)); s.black('mate', 1, 1.6); } s.stop(mut); yield 1.7;
    },

    // ---------------------------------------------------------------- 白天：跟他說話，選一件事問
    asking(s, n, fn) {
      const D = DAYS[n] || n, done = {}, free = () => !s.mem.asking && !s.mem.seeing && !s.mem.busy && !s.mem.torn, L = () => { const l = D.ask.filter(k => s.mem.topics.indexOf(k) >= 0); return (l.length ? l : D.ask.slice(0, 2)).filter(k => !done[k]); };
      s.prop('ask', { at: 'medic', r: 34, text: '跟軍醫說話', pri: 0, show: p => isMate(p) && free() && L().length > 0 && !p.sy.carry && !p.sy.pick, use: p => {
        const l = L(); s.offer(p, '', l.map(k => [Q[k].topic]).concat([['沒事']]), i => {
          if (i >= l.length) { s.offer(p, '', null); return; } if (!free()) { s.offer(p, '', null); s.bubble('recruit', '……等一下再說。', 1.6); return; } s.offer(p, '', null); done[l[i]] = 1; fn(l[i]); });
      } });
    },
    // 看診的時候幫忙端熱水
    *water(s, who, done) {
      const p = m(s); if (!p) return; let have = false, ok = false;
      s.task('mate', [['端熱水過去']]); goal(s, () => { const b = s.body(who); return have ? (b ? [b.id] : null) : MED.tub; });
      s.prop('tub', { x: MED.tub[0], y: MED.tub[1], r: 26, text: '端熱水', pri: 2, show: q => isMate(q) && !have && !s.mem.asking, use: q => { q.aim = Math.PI; s.work(q, 0.8, 0, () => { have = true; carry(s, ITEM.BASIN); }); } });
      s.prop('set', { at: who, r: 32, text: '放下', pri: 2, show: q => isMate(q) && have && !ok && !s.mem.asking, use: q => s.work(q, 0.7, P.KNEEL, () => { ok = true; carry(s, 0); s.mark(null, 'tub', MARK.TUB, 32.3, 37.7); s.sfx(null, 'scrape', 32.3, 37.7); s.task('mate'); s.set('mate', { goal: null }); done(); }) });
      yield out(s, () => ok);
    },

    // ---------------------------------------------------------------- 八天前：去廚房端熱水
    *boil(s) {
      yield 1.8; if (gone(s)) return; let have = false, put = false, cloth = false;
      const list = () => s.task('mate', [['去廚房端熱水', put], ['把布條撕好', cloth]]); list(); s.free('mate', 0);
      goal(s, () => (put ? (cloth ? null : [36.4, 38.6]) : (have ? [32.4, 38.2] : [63.6, 13.4])));
      talk(s, 'sentry', 'sentry', ['兩根都黑了。你要看嗎？', '不看也好。', '反正早就沒感覺了。']); talk(s, 'veteran', 'veteran', ['要切了？', '跟他說，我年輕的時候也少一根。少一根照樣走。']);
      s.prop('hot', { at: 'cook', r: 34, text: '要熱水', show: p => isMate(p) && !have && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'cook', ['要切了？', '……拿穩，燙。'], () => { if (have) return; have = true; carry(s, ITEM.BASIN); s.sfx('mate', 'pour', 63.6, 13); }) });
      s.prop('set', { x: 32.4, y: 38.2, r: 30, text: '放下', pri: 2, show: p => isMate(p) && have && !put, use: p => s.work(p, 0.7, P.KNEEL, () => { put = true; carry(s, 0); s.mark(null, 'tub', MARK.TUB, 32, 37.2); s.sfx(null, 'scrape', 32, 37.2); s.mem.water = true; list(); }) });
      s.prop('cloth', { x: 36.4, y: 38.6, r: 24, text: '撕布條', show: p => isMate(p) && !cloth && !p.sy.carry, use: p => { s.sfx(null, 'cloth', 36.4, 38.6); s.work(p, 2.4, 0, () => { cloth = true; list(); }); } });
      yield out(s, () => put && cloth);
    },
    // 軍醫要什麼，從托盤上拿給他；拿錯了他會說不是；太久沒動作他就自己拿
    *hand(s, q) {
      const p = m(s); if (!p) return; const order = [1, 2, 3].sort(() => Math.random() - 0.5); let ok = false, bad = false;
      s.offer(p, '拿給他', order.map(i => [q[i]]), i => { if (order[i] === 1) ok = true; else if (!bad) { bad = true; s.run((function* () { yield* s.say({ who: 'medic', text: '不是這個。' }, { time: 1.5 }); bad = false; })()); } });
      yield out(s, () => ok, 14); s.offer(m(s), '', null); if (ok) s.sfx(null, 'clink'); yield () => !bad; yield 0.2;
    },

    // ---------------------------------------------------------------- 八天前，深夜：送他回去
    *home(s) {
      at(s, 'recruit', [30, 31, 180, 0]); at(s, 'sentry', [31, 31, 180, 0]); s.show('sentry', 'mate'); at(s, 'veteran', [22.4, 38.2, 0, P.SIT]); for (const [k, x, y, a] of [['g3', 24.6, 34, -90], ['g7', 29.25, 34, -90], ['g5', 24.55, 41.05, 90]]) at(s, k, [x, y, a, P.LIE]);
      s.black('mate', 0, 1.4); yield 1.6; if (gone(s)) return;
      let down = false, quilt = false, cup = 0, bed = false; const late = () => !!s.mem.late;
      s.follow('sentry', 'recruit', 19, 40); s.task('mate', [['扶哨兵回宿舍', 0, '他走得慢']]); goal(s, () => [20.4, 39.4]); s.free('mate', 0); { const p = m(s); if (p) p.sy.carry = 'x'; }      // 扶著人，走得慢
      s.run((function* () { yield 3; s.bubble('sentry', '慢一點，慢一點。', 2, 'mate'); yield 7; s.bubble('sentry', '好像還在一樣。癢癢的。', 2.6, 'mate'); })());
      yield out(s, () => { const a = s.body('sentry'); return a && dist(a, 20.05, 39.6) < 64 && dist(m(s), 20.05, 39.6) < 64; }, 60); if (gone(s)) return;
      const a = s.actors.get('sentry'); a.ai = null; carry(s, 0); yield* s.walk('sentry', 20.05, 39.9, 40); s.put('sentry', 20.05, 41.05, 90); s.pose('sentry', P.LIE); down = true;
      const list = () => s.task('mate', [['幫他蓋好', quilt], ['倒水給他', cup > 1], ['睡覺']]); list();
      goal(s, () => (!quilt ? [20.05, 40] : (cup === 0 ? [24, 38.6] : (cup === 1 ? [20.05, 40] : [BED[0], 39.9]))));
      s.prop('quilt', { x: 20.05, y: 40, r: 24, text: '蓋被子', show: p => isMate(p) && down && !quilt, use: p => { s.sfx('mate', 'cloth', 20.05, 40.6); s.work(p, 1.4, P.KNEEL, () => { quilt = true; list(); }); } });
      s.prop('pour', { x: 24, y: 38.6, r: 26, text: '倒水', show: p => isMate(p) && quilt && !cup, use: p => { s.sfx('mate', 'pour', 24, 38); s.work(p, 1.2, P.POUR, () => { cup = 1; s.item('recruit', ITEM.MUG); }); } });
      s.prop('give', { x: 20.05, y: 40, r: 24, text: '給他', show: p => isMate(p) && cup === 1, use: p => { cup = 2; s.item('recruit', 0); list(); s.chat(p, 'sentry', ['謝了。', '你明天還要去那邊幫忙？', '……他手很穩，一下都沒抖。']); } });
      s.prop('bed', { x: BED[0], y: 39.9, r: 22, text: '睡覺', pri: 0, show: p => isMate(p) && cup === 2, use: () => { bed = true; } });
      yield out(s, () => bed || (late() && !quilt), 120); if (gone(s)) return; for (const k of ['quilt', 'pour', 'give', 'bed']) s.drop(k);
      s.hush(m(s)); s.item('recruit', 0); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); yield* s.walk('recruit', BED[0], 39.9, 70); if (gone(s)) return; yield* s.slide('recruit', BED[0], BED[1], 0.5); s.look('recruit', 90); s.pose('recruit', P.LIE); yield 1.6; s.black('mate', 1, 2); yield 2.2;
    },

    // ---------------------------------------------------------------- 五天前，夜裡：端湯、裝雪、撕布條，然後被叫去睡
    *sick(s) {
      const M = s.mem; let have = '', rag = false, more = 0, told = '', bed = false;
      const list = () => { const l = [['去廚房端湯', M.soup], ['撕布條', rag], M.saw ? ['再裝一盆雪', more > 0] : null].filter(Boolean), t = JSON.stringify(l); if (t !== told) { told = t; s.task('mate', l.every(q => q[1]) ? null : l); } };
      const ok = p => isMate(p) && !M.asking && !M.off;
      goal(s, () => (M.off ? null : (have === 'soup' ? [31.6, 39] : (have === 'snow' ? [33.2, 39.3] : (!M.soup ? [63.6, 13.4] : (!rag ? [36.4, 38.6] : (M.saw && !more ? [29, 29.4] : null)))))));
      s.prop('broth', { at: 'cook', r: 34, text: '要一碗湯', show: p => isMate(p) && !M.soup && !have && !M.off && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'cook', ['聽說還活著。', '……拿去。叫他趁熱喝。'], () => { if (have || M.soup) return; have = 'soup'; s.item('recruit', ITEM.BOWL); }) });
      s.prop('serve', { x: 31.6, y: 39.1, r: 32, text: '放下', pri: 2, show: p => ok(p) && have === 'soup', use: p => s.work(p, 0.6, P.KNEEL, () => { have = ''; s.item('recruit', 0); if (!M.soup) s.mark(null, 'bowl', MARK.BOWL, 31.5, 39.2); M.soup = true; s.sfx(null, 'clink', 31.5, 39.2); }) });
      s.prop('rag', { x: 36.4, y: 38.6, r: 24, text: '撕布條', show: p => ok(p) && !have && !rag, use: p => { s.sfx(null, 'cloth', 36.4, 38.6); s.work(p, 2.4, 0, () => { rag = true; }); } });
      s.prop('fill', { x: 29, y: 29.4, r: 28, text: '裝雪', show: p => ok(p) && !have && M.saw && !more, use: p => { s.sfx('mate', 'snow', 29, 29.4); s.work(p, 1.4, P.KNEEL, () => { have = 'snow'; s.item('recruit', ITEM.SNOW); }); } });
      s.prop('down', { x: 33.2, y: 39.4, r: 32, text: '放下', pri: 2, show: p => ok(p) && have === 'snow', use: p => s.work(p, 0.6, P.KNEEL, () => { have = ''; more = 1; s.item('recruit', 0); M.snow = Math.max(M.snow, 2); s.mark(null, 'snow', MARK.SNOW, 33.3, 39.7); s.sfx(null, 'scrape', 33.3, 39.7); }) });
      while (!M.off && !gone(s)) { if (!M.asking) list(); yield 0.3; }
      for (const k of ['broth', 'serve', 'rag', 'fill', 'down']) s.drop(k); if (gone(s)) return;
      s.hush(m(s)); s.item('recruit', 0); carry(s, 0); s.free('mate', 0); s.task('mate', [['回宿舍睡覺']]); goal(s, () => (bed ? null : [BED[0], 39.9]));
      talk(s, 'veteran', 'veteran', ['那個送信的，還活著？', '命硬。我看過比他燙的。', '……後來？後來就不燙了。']); talk(s, 'g3', 'g3', ['他有沒有說山下怎麼樣了？', '……也對，都燒到說胡話了，問了也是白問。']);
      s.prop('bed', { x: BED[0], y: 39.9, r: 22, text: '睡覺', pri: 0, show: p => isMate(p) && !bed, use: () => { bed = true; } });
      yield out(s, () => bed || M.late); for (const k of ['bed', 'talk:veteran', 'talk:g3']) s.drop(k); if (gone(s)) return;
      s.hush(m(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null });
      if (!M.late) { yield* s.walk('recruit', BED[0], 39.9, 70); if (gone(s)) return; yield* s.slide('recruit', BED[0], BED[1], 0.5); s.look('recruit', 90); s.pose('recruit', P.LIE); let turn = 0; s.ask(m(s), '翻身', () => { if (s.clock < turn) return; turn = s.clock + 1.2; s.sfx('mate', 'cloth', BED[0], BED[1]); s.look('recruit', turn % 2 > 1 ? 70 : 110); }); }
      yield out(s, () => M.late); if (m(s)) { s.ask(m(s)); s.black('mate', 1, 1.4); } yield 1.6;
    },

    // ---------------------------------------------------------------- 五天前，天亮前：鏟路、拿吃的、送到南門
    *path(s) {
      const M = s.mem; at(s, 'recruit', [27, 38.6, 180, 0]); yield 0.4; s.black('mate', 0, 1.4); yield 1.6; if (gone(s)) return;
      const DIG = [[45, 33], [45, 36.6], [45, 40.2]], dug = {}, left = () => DIG.filter((q, i) => !dug[i]); let wood = 0, food = 0, told = '';
      const list = () => { const l = M.sent && food < 1 ? [['找指揮官']] : (food === 1 ? [['跟廚子拿點吃的']] : (food === 2 ? [['送到南門', 0, '給那個送信的']] : (left().length ? [['鏟南門的路', 0, (3 - left().length) + '／3']] : (wood < 2 ? [['搬柴去食堂']] : null)))), t = JSON.stringify(l); if (t !== told) { told = t; s.task('mate', l); } };
      goal(s, () => { const c = s.body('commander'); if (M.gate) return M.gave || food !== 2 ? null : [s.body('courier').id]; if (M.sent && food < 1) return [c.id]; if (food === 1) return [63.6, 13.4]; if (food === 2) return [44, 40.4]; const l = left(); return l.length ? l[0] : (wood === 0 ? [25.9, 26.9] : (wood === 1 ? [54, 12.5] : null)); });
      s.free('mate', 0); talk(s, 'veteran', 'veteran', ['又下了一夜。', '南門那條路，去鏟一鏟。']);
      DIG.forEach((q, i) => s.prop('dig:' + i, { x: q[0], y: q[1], r: 28, text: '鏟雪', show: p => isMate(p) && !dug[i] && !M.sent, use: p => { p.aim = Math.PI / 2; s.sfx('mate', 'shovel', q[0], q[1]); s.work(p, 1.9, P.SHOVEL, () => { dug[i] = 1; }); } }));
      s.prop('wood', { x: 25.9, y: 26.9, r: 36, text: '搬柴', show: p => isMate(p) && !left().length && wood === 0 && !M.sent, use: p => { s.sfx('mate', 'wood', 25.9, 26.9); s.work(p, 0.6, P.KNEEL, () => { wood = 1; carry(s, -1); }); } });
      s.prop('hearth', { x: 54, y: 12.5, r: 30, text: '添柴', show: p => isMate(p) && wood === 1, use: p => { s.sfx('mate', 'wood', 54, 12.5); s.work(p, 0.8, P.KNEEL, () => { wood = 2; carry(s, 0); }); } });
      s.prop('order', { at: 'commander', r: 34, pri: 2, text: '說話', show: p => isMate(p) && M.sent && food < 1 && !M.gate && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'commander', ['那個送信的要走了。', '跟廚子拿點路上吃的，送到南門。'], () => { if (food < 1) { food = 1; if (wood === 1) { wood = 2; carry(s, 0); } } }) });
      s.prop('food', { at: 'cook', r: 34, pri: 2, text: '要路上吃的', show: p => isMate(p) && food === 1 && !M.gate && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'cook', ['要走了？湯都沒喝。', '……麵包。就這些。'], () => { if (food === 1) { food = 2; s.item('recruit', ITEM.WRAP); } }) });
      s.prop('give', { at: 'courier', r: 34, pri: 3, text: '給他', show: p => isMate(p) && food === 2 && M.gate && !M.gave, use: () => { M.gave = true; } });
      while (!M.gate && !gone(s)) { list(); yield 0.3; } if (gone(s)) return;
      for (const k of ['dig:0', 'dig:1', 'dig:2', 'wood', 'hearth', 'order', 'food', 'talk:veteran']) s.drop(k);
      if (food !== 2) { s.hush(m(s)); carry(s, 0); s.item('recruit', ITEM.WRAP); food = 2; } if (dist(m(s), 45, 41) > 120) { s.black('mate', 1, 0.4); yield 0.5; if (gone(s)) return; s.put('recruit', 43.6, 39.8, 60); s.black('mate', 0, 0.6); }
      s.task('mate', [['把吃的給他']]);
      yield out(s, () => M.shut); s.drop('give'); if (gone(s)) return;
      let logs = 0; const home = () => s.task('mate', [['回宿舍添柴', logs > 1], ['睡一下']]); carry(s, 0); home(); goal(s, () => (logs === 0 ? [29.2, 37.6] : (logs === 1 ? [24, 38.6] : [BED[0], 39.9])));
      talk(s, 'veteran', 'veteran', ['走了？', '山下比這裡好。……至少沒有這麼多雪。']);
      s.prop('log', { x: 29.2, y: 37.6, r: 26, text: '拿柴', show: p => isMate(p) && logs === 0, use: p => s.work(p, 0.5, P.KNEEL, () => { logs = 1; carry(s, -1); }) });
      s.prop('feed2', { x: 24, y: 38.6, r: 28, text: '添柴', pri: 2, show: p => isMate(p) && logs === 1, use: p => { s.sfx('mate', 'wood', 24, 38); s.work(p, 0.7, P.KNEEL, () => { logs = 2; carry(s, 0); home(); }); } });
      let nap = false; s.prop('bed', { x: BED[0], y: 39.9, r: 22, text: '躺下', pri: 0, show: p => isMate(p) && logs > 1 && !nap, use: () => { nap = true; } });
      yield out(s, () => nap || M.late); for (const k of ['log', 'feed2', 'bed', 'talk:veteran']) s.drop(k); if (gone(s)) return;
      s.hush(m(s)); carry(s, 0); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); if (!M.late) { yield* s.walk('recruit', BED[0], 39.9, 70); if (gone(s)) return; yield* s.slide('recruit', BED[0], BED[1], 0.5); s.look('recruit', 90); s.pose('recruit', P.LIE); yield 1.8; } s.black('mate', 1, 1.8); yield 2;
    },

    // ---------------------------------------------------------------- 前一天：換水、撕布條、陪他說話；然後去吃飯、上牆頂他那一班
    *nurse(s) {
      const M = s.mem; let water = 0, rag = false, talked = false, told = '';
      const ok = p => isMate(p) && !M.off, list = () => { const l = [['換一盆熱水', water > 1], ['撕布條', rag], ['陪哨兵說說話', talked]], t = JSON.stringify(l); if (t !== told) { told = t; s.task('mate', l.every(q => q[1]) ? [['在旁邊等著']] : l); } };
      goal(s, () => (M.off ? null : (water === 0 ? MED.tub : (water === 1 ? [33.2, 39.3] : (!rag ? [36.4, 38.6] : (!talked ? [s.body('sentry').id] : null))))));
      s.prop('tub', { x: MED.tub[0], y: MED.tub[1], r: 26, text: '端熱水', show: p => ok(p) && water === 0, use: p => { p.aim = Math.PI; s.work(p, 0.8, 0, () => { water = 1; carry(s, ITEM.BASIN); }); } });
      s.prop('set', { x: 33.2, y: 39.4, r: 30, text: '放下', pri: 2, show: p => ok(p) && water === 1, use: p => s.work(p, 0.7, P.KNEEL, () => { water = 2; carry(s, 0); s.mark(null, 'tub', MARK.TUB, 33.4, 39.4); s.sfx(null, 'scrape', 33.4, 39.4); }) });
      s.prop('rag', { x: 36.4, y: 38.6, r: 24, text: '撕布條', show: p => ok(p) && water !== 1 && !rag, use: p => { s.sfx(null, 'cloth', 36.4, 38.6); s.work(p, 2.4, 0, () => { rag = true; }); } });
      s.prop('talk:sentry', { at: 'sentry', r: 32, pri: 0, text: '說話', show: p => ok(p) && water !== 1 && !talked && (!p.sy.chat || p.sy.chat.done), use: p => { M.chatty = true; s.chat(p, 'sentry', ['你靴子又開口了。', '走路都進水吧？跟指揮官講啊。', '……不敢講喔。那我幫你講。'], () => { talked = true; M.chatty = false; }); } });
      while (!M.off && !gone(s)) { list(); yield 0.3; } for (const k of ['tub', 'set', 'rag', 'talk:sentry']) s.drop(k); if (gone(s)) return; M.chatty = false;
      carry(s, 0); s.item('recruit', 0);
      // 吃飯，然後上牆：掃雪、看外面，一直到換班
      let ate = false, up = false, look = 0; const swept = {}, SW = [[5.4, 20], [5.4, 28]], done = () => Object.keys(swept).length, OUT = [[4.7, 22], [4.7, 26]];
      const jobs = () => s.task('mate', !ate ? [['去食堂吃飯']] : (!up ? [['到西牆上頂哨兵的班', 0, '石階在西邊']] : [['掃牆上的雪', done() > 1, done() + '／2'], ['看看外面', look > 1, look + '／2'], ['等人來換班']])); jobs();
      goal(s, () => { if (!ate) return [54, 18.9]; if (!up) return [5.4, 23]; const i = SW.findIndex((q, j) => !swept[j]); if (i >= 0) return SW[i]; return look < 2 ? OUT[look] : null; });
      s.prop('supper', { x: 54.9, y: 18.4, r: 30, text: '吃飯', show: p => isMate(p) && !ate, use: p => { s.sfx('mate', 'clink', 54.9, 17.4); s.work(p, 2.6, P.EAT, () => { ate = true; jobs(); s.run((function* () { yield* narr(s, '湯裡都是菜葉。'); })()); }); } });
      talk(s, 'cook', 'cook', ['哨兵那碗要不要留？', '……還在養傷啊。那我收起來了。']); talk(s, 'g5', 'g5', ['你來頂哨兵的班？', '他平常都站那一頭，說那邊看得比較遠。', '其實什麼都看不到。']);
      SW.forEach((q, i) => s.prop('sweep:' + i, { x: q[0], y: q[1], r: 28, text: '掃雪', show: p => isMate(p) && ate && !swept[i], use: p => { p.aim = Math.PI / 2; s.sfx('mate', 'shovel', q[0], q[1]); s.work(p, 1.9, P.SHOVEL, () => { swept[i] = 1; jobs(); }); } }));
      s.prop('gaze', { x: 4.7, y: 24, r: 44, text: '看外面', pri: 0, show: p => isMate(p) && up && look < 2, use: p => { p.aim = Math.PI; s.work(p, 1.8, 0, () => { look++; jobs(); s.run((function* () { yield* narr(s, look > 1 ? '還是只有雪。他每天都在看這個。' : '什麼都沒有，只有雪。'); })()); }); } });
      yield out(s, () => { const p = m(s); if (!up && ate && inside(s, p, 'west') && p.x < 7 * T) { up = true; s.light('dusk', 'mate'); jobs(); } return M.late && !p.sy.work || up && done() > 1 && look > 1; }); if (gone(s)) return;
      for (const k of ['supper', 'talk:cook', 'sweep:0', 'sweep:1', 'gaze']) s.drop(k);
      // 等人來換班：雪一直在積，掃過的地方過一陣子又白了
      let again = 0, white = -1, turn = 0; const stamp = () => { if (s.clock < turn) return; turn = s.clock + 1; s.sfx('mate', 'tread', 5.4, 24); };
      const wait = () => { if (gone(s)) return; s.task('mate', white < 0 ? [['等人來換班']] : [['雪又積起來了，再掃一次'], ['等人來換班']]); if (white < 0) s.ask(m(s), '跺跺腳', stamp); else s.ask(m(s)); }; wait(); goal(s, () => (white < 0 ? null : SW[white]));
      SW.forEach((q, i) => s.prop('sweep:' + i, { x: q[0], y: q[1], r: 28, text: '掃雪', show: p => isMate(p) && white === i, use: p => { p.aim = Math.PI / 2; s.sfx('mate', 'shovel', q[0], q[1]); s.work(p, 1.9, P.SHOVEL, () => { white = -1; wait(); }); } }));
      s.run((function* () { while (!M.late && !gone(s)) { yield 9; if (white < 0 && !M.late) { white = again++ % 2; wait(); } } })());
      let dim = false; yield out(s, () => { if (M.gone && !dim) { dim = true; s.light('evening', 'mate'); } return M.late && !m(s).sy.work; }); s.drop('sweep:0'); s.drop('sweep:1'); if (gone(s)) return; s.ask(m(s)); s.drop('talk:g5');
      s.hush(m(s)); s.hold('mate'); s.task('mate'); if (inside(s, m(s), 'west')) { yield* s.say({ who: 'g5', text: '換我了。你回去睡。' }, { to: 'mate' }); if (gone(s)) return; } s.black('mate', 1, 1.4); yield 1.6;
    },

    // ---------------------------------------------------------------- 前一天，夜裡：等到一雙靴子，把那張床鋪好，睡覺
    *shoes(s) {
      const M = s.mem; let logs = 0, bed = false; s.black('mate', 0, 1.2); yield 1.4; if (gone(s)) return;
      const list = () => s.task('mate', [['烘襪子', logs > 2], ['添柴', logs > 1]]); list(); s.free('mate', 0);
      goal(s, () => (M.given || logs > 2 ? null : (logs === 0 ? [29.2, 37.6] : (logs === 1 || logs === 2 ? [24, 38.6] : null))));
      s.prop('log', { x: 29.2, y: 37.6, r: 26, text: '拿柴', show: p => isMate(p) && logs === 0 && !M.given, use: p => s.work(p, 0.5, P.KNEEL, () => { logs = 1; carry(s, -1); }) });
      s.prop('fire', { x: 24, y: 38.6, r: 28, text: () => (logs === 1 ? '添柴' : '烘襪子'), pri: 2, show: p => isMate(p) && (logs === 1 || logs === 2) && !M.given, use: p => { s.sfx('mate', logs === 1 ? 'wood' : 'cloth', 24, 38); s.work(p, logs === 1 ? 0.7 : 3, logs === 1 ? P.KNEEL : P.WARM, () => { if (logs === 1) carry(s, 0); logs++; list(); if (logs > 2) s.run((function* () { yield* narr(s, '靴子又進水了。襪子擰得出水來。'); })()); }); } });
      talk(s, 'g3', 'g3', ['你在他那邊幫忙，哨兵到底怎麼樣？', '……在養傷。大家都這樣講。', '好啦，那就是在養傷。']); talk(s, 'g8', 'g8', ['爐子旁邊那張床，空著多可惜。', '等軍醫來了我問問他。']);
      yield out(s, () => M.given); for (const k of ['log', 'fire', 'talk:g3', 'talk:g8']) s.drop(k); if (gone(s)) return;
      const next = () => s.task('mate', M.made ? [['睡覺']] : [['把哨兵的床鋪好']]); next(); goal(s, () => (bed ? null : (M.made ? [BED[0], 39.9] : [COT[0], 39.8])));
      s.prop('make', { x: COT[0], y: 39.8, r: 26, text: '鋪床', show: p => isMate(p) && !M.made, use: p => { p.aim = Math.PI / 2; s.sfx(null, 'cloth', COT[0], COT[1]); s.work(p, 3, P.KNEEL, () => { M.made = true; s.mark(null, 'cot'); next(); s.run((function* () { yield* narr(s, '被子拉得很平。這樣他回來就能睡。'); })()); }); } });
      s.prop('bed', { x: BED[0], y: 39.9, r: 22, text: '睡覺', pri: 0, show: p => isMate(p) && M.made && !bed, use: () => { bed = true; } });
      yield out(s, () => bed || M.wheel || M.late); s.drop('make'); s.drop('bed'); if (gone(s)) return; if (!M.made) { M.made = true; s.mark(null, 'cot'); }
      s.hush(m(s)); carry(s, 0); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); yield* s.walk('recruit', BED[0], 39.9, 70); if (gone(s)) return; yield* s.slide('recruit', BED[0], BED[1], 0.5); s.look('recruit', 90); s.pose('recruit', P.LIE); M.abed = true;
      let turn = 0; s.ask(m(s), '翻身', () => { if (s.clock < turn) return; turn = s.clock + 1.2; s.sfx('mate', 'cloth', BED[0], BED[1]); s.look('recruit', turn % 2 > 1 ? 70 : 110); });
      yield out(s, () => M.wheel || M.late); if (gone(s)) return; yield 3; if (gone(s)) return; yield* narr(s, '外面有輪子的聲音。'); if (gone(s)) return; yield 0.6; yield* s.say({ who: 'g7', text: '……廚子在搬東西。睡你的。' }, { to: 'mate' }); if (gone(s)) return; s.ask(m(s)); yield 1.6; s.black('mate', 1, 2.4); yield 2.6;
    },

    // ---------------------------------------------------------------- 當天：鏟雪、搬柴，然後跟著上牆走一圈
    *row(s) {
      const M = s.mem, STOVES = [['hearth', '食堂', 54, 12.5], ['range', '廚房', 64, 12.7], ['stove', '宿舍', 24, 38.6]], left = () => STOVES.filter(q => !M.wood[q[0]]), pile = i => { const d = s.map.door('pile' + i); return [(d.x + d.w / 2) / T, (d.y + d.h / 2) / T]; }, some = () => [0, 1, 2, 3, 4, 5].filter(i => !M.piles[i]);
      const jobs = () => !some().length && !left().length; let top = false;
      M.list = () => { if (gone(s) || M.wall) return; s.task('mate', [['鏟掉路上的雪', !some().length, (6 - some().length) + '／6'], ['搬柴', !left().length, left().length ? '還差' + left().map(q => q[1]).join('、') : '']]); }; M.list(); s.free('mate', 0);
      goal(s, () => { const p = m(s); if (!p || top) return null; if (M.wall && !p.sy.carry) return [5.4, 17]; if (p.sy.carry) { const w = STOVES.find(q => q[0] === p.sy.carry); return w ? [w[2], w[3]] : null; } const l = some().sort((a, b) => dist(p, ...pile(a)) - dist(p, ...pile(b))); return l.length ? pile(l[0]) : (left().length ? [25.9, 26.9] : null); });
      for (let i = 0; i < 6; i++) { const q = pile(i); s.prop('pile' + i, { x: q[0], y: q[1], r: 29, text: '鏟雪', show: p => isMate(p) && !M.piles[i] && !p.sy.carry, use: p => { p.aim = Math.atan2(q[1] * T - p.y, q[0] * T - p.x); s.sfx(null, 'shovel', p.x / T, p.y / T); s.work(p, 1.4, P.SHOVEL, () => M.sweep(i)); } }); }
      s.prop('wood', { x: 25.9, y: 26.9, r: 36, text: '搬柴', show: p => isMate(p) && !p.sy.carry && left().length > 0, use: p => { const w = left()[0]; M.wood[w[0]] = 2; s.sfx(null, 'wood', 25.9, 26.9); s.work(p, 0.5, P.KNEEL, () => { carry(s, -1); p.sy.carry = w[0]; M.list(); }); } });
      for (const [id, , x, y] of STOVES) s.prop('feed:' + id, { x, y, r: 30, text: '添柴', pri: 2, show: p => isMate(p) && p.sy.carry === id, use: p => { s.sfx(null, 'wood', x, y); s.work(p, 0.7, P.KNEEL, () => { carry(s, 0); s.emit(null, 'flare', x * T, (y - 1) * T); }); } });
      talk(s, 'g2', 'g2', ['劈柴暖兩次。', '劈的時候一次，燒的時候一次。']); talk(s, 'g1', 'g1', ['哨兵的床是你鋪的？', '鋪得真平，都不敢坐了。']); talk(s, 'g6', 'g6', ['名單上還是十四個。', '反正名字在，人就在。']); talk(s, 'cook', 'cook', ['晚上有肉。', '不要問，等著吃。']);
      yield out(s, () => M.wall || M.late); const drop = () => { for (const k of ['wood', 'talk:g2', 'talk:g1', 'talk:g6', 'talk:cook']) s.drop(k); for (let i = 0; i < 6; i++) s.drop('pile' + i); }; drop(); if (gone(s)) return;
      s.task('mate', [['跟老兵他們上西牆']]); yield out(s, () => M.late || M.top && s.close(m(s), s.body('shield'), 70)); for (const q of STOVES) s.drop('feed:' + q[0]); if (gone(s)) return; top = true; M.joined = true; carry(s, 0);
      if (!M.late) {
        s.task('mate', [['跟著他們走一圈']]); s.set('mate', { goal: () => [[s.body('shield').id]] }); s.go('veteran', 5.1, 19.6, 40); s.go('shield', 5.6, 18.4, 40); yield 1.6; if (gone(s)) return; s.look('veteran', 180);
        yield 1.2; if (gone(s)) return; for (const k of ['patrol0', 'patrol1', 'patrol2', 'patrol3']) { yield* s.say(W[k], { to: 'mate' }); if (gone(s)) return; }
        s.go('veteran', 5.1, 33.4, 40); s.go('shield', 5.6, 32.2, 40); s.light('evening', 'mate'); yield out(s, () => M.late || dist(s.body('shield'), 5.6, 32.2) < 20 && s.close(m(s), s.body('shield'), 90), 30); if (gone(s)) return; yield* narr(s, '走完一圈，天就黑了。'); if (gone(s)) return;
      }
      s.hush(m(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); s.black('mate', 1, 1.4); yield 1.6;
    },

    // ---------------------------------------------------------------- 當天，晚上：找肉；然後幫廚子收碗
    *bowl(s) {
      const M = s.mem; s.set('mate', { cam: null }); s.task('mate', [['喝湯']]); let go = false; s.ask(m(s), '找肉', () => { go = true; }); yield out(s, () => go, 20); if (gone(s)) return; s.ask(m(s));
      s.pose('recruit', P.STIR); s.sfx('mate', 'clink', 54.9, 17.2); yield 1.8; if (gone(s)) return; yield* narr(s, '翻到碗底，有一小塊。'); if (gone(s)) return; go = false; s.ask(m(s), '吃', () => { go = true; }); yield out(s, () => go, 20); if (gone(s)) return; s.ask(m(s)); s.pose('recruit', P.EAT); yield 2.4; if (gone(s)) return; s.pose('recruit', P.SIT); yield* narr(s, '真的是肉。'); M.ate = true; s.task('mate');
    },
    *wash(s) {
      const M = s.mem, B = [[53.4, 16.9], [55.4, 19.7], [54, 14.2]], got = {}; let has = 0, n = 0, told = false;
      at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'recruit', [55.6, 18.9, 180, 0]); B.forEach((q, i) => s.mark('mate', 'b' + i, MARK.EMPTY, q[0], q[1])); s.light('evening', 'mate'); yield 0.3; s.black('mate', 0, 1.2); yield 1.4; if (gone(s)) return;
      const left = () => B.findIndex((q, i) => !got[i]), list = () => s.task('mate', n > 2 ? [['跟廚子說一聲', told]] : [['幫廚子收碗', 0, n + '／3']]); list(); s.free('mate', 0);
      goal(s, () => (n > 2 ? (told ? null : [s.body('cook').id]) : (has ? [62.4, 13.6] : (left() >= 0 ? [B[left()][0], B[left()][1] + 0.8] : null))));
      B.forEach((q, i) => s.prop('bowl:' + i, { x: q[0], y: q[1] + 0.5, r: 28, text: '收碗', show: p => isMate(p) && !has && !got[i], use: p => { p.aim = -Math.PI / 2; s.work(p, 0.5, 0, () => { got[i] = 1; has = 1; carry(s, ITEM.BOWL); s.mark('mate', 'b' + i); s.sfx('mate', 'clink', q[0], q[1]); }); } }));
      s.prop('sink', { x: 62.2, y: 13.6, r: 32, text: '放下', pri: 2, show: p => isMate(p) && !!has, use: p => s.work(p, 0.6, 0, () => { has = 0; n++; carry(s, 0); s.sfx('mate', 'clink', 62.2, 13.4); list(); }) });
      s.prop('tell', { at: 'cook', r: 36, text: '說話', show: p => isMate(p) && n > 2 && !told && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'cook', ['少一個碗。', '……軍醫端走了吧。他端走的時候還是滿的。', '跟我玩絕食啊。明天再問他。'], () => { told = true; list(); }) });
      yield out(s, () => told || M.late); for (const k of ['bowl:0', 'bowl:1', 'bowl:2', 'sink', 'tell']) s.drop(k); if (gone(s)) return; carry(s, 0); s.hush(m(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); yield 0.6; s.black('mate', 1, 1.4); yield 1.6;
    },

    // ---------------------------------------------------------------- 當天，深夜：睡不著，跟著盾衛去拿藥；等的時候桌上有一本病歷
    *vigil(s) {
      const M = s.mem; s.set('mate', { only: 'mate' }); s.put('recruit', LAST[0], LAST[1], -90); s.pose('recruit', P.LIE); s.black('mate', 0, 1.4); yield 1.8; if (gone(s)) return;
      let n = 0, up = false; s.task('mate', [['睡覺']]); while (n < 2 && !gone(s)) { let t = false; s.ask(m(s), '翻身', () => { t = true; }); yield out(s, () => t, 12); if (gone(s)) return; n++; s.ask(m(s)); s.sfx('mate', 'cloth', LAST[0], LAST[1]); s.look('recruit', n % 2 ? -110 : -70); yield 1; }
      if (gone(s)) return; yield* narr(s, '睡不著。'); if (gone(s)) return; s.sfx('mate', 'tread', 23, 36.4); s.set('mate', { only: null }); s.pose('recruit', 0); yield* s.slide('recruit', LAST[0], 35.6, 0.5); if (gone(s)) return; s.free('mate', 0); s.task('mate', [['盾衛也醒著', 0, '去跟他說話']]); goal(s, () => [s.body('shield').id]);
      s.prop('wake', { at: 'shield', r: 34, text: '說話', show: p => isMate(p) && !up && (!p.sy.chat || p.sy.chat.done), use: p => s.chat(p, 'shield', ['你也睡不著？', '……去找軍醫拿藥。一起吧。'], () => { up = true; }) }); yield out(s, () => up, 40); s.drop('wake'); if (gone(s)) return; s.hush(m(s)); s.task('mate', [['跟盾衛去醫務室']]); M.go = true;
      yield out(s, () => M.away); if (gone(s)) return;
      // 門關上了：等他回來
      let seen = false, sat = false; s.free('mate', 0); const list = () => s.task('mate', seen ? [['等軍醫回來']] : [['等軍醫回來'], ['桌上有一本病歷']]); list(); goal(s, () => (seen ? null : [35.4, 36.2]));
      s.prop('turn', { x: 35.7, y: 34.9, r: 34, text: '翻看', show: p => isMate(p) && !M.home && !p.sy.doc, use: p => { p.aim = -Math.PI / 2; s.sfx(null, 'paper', 35.7, 34.7); s.peek(p, 'chart:4', () => { if (!seen) { seen = true; list(); s.run((function* () { s.go('shield', 34.9, 35.9, 34); yield* narr(s, '最後一頁，字特別小。盾衛也看到了。'); s.look('shield', -60); yield 1.2; M.read = true; })()); } }); } });
      s.prop('sit', { x: 32.4, y: 36.9, r: 26, text: '坐著等', pri: 0, show: p => isMate(p) && seen && !sat && !M.home, use: p => { sat = true; s.work(p, 1.6, P.SIT, () => { sat = false; }); } });
      yield out(s, () => M.home); s.drop('turn'); s.drop('sit'); if (gone(s)) return;
      yield out(s, () => M.bed); if (gone(s)) return; yield 0.6; if (gone(s)) return; s.black('mate', 0, 1.4); yield 1.6; if (gone(s)) return;
      let turn = 0; s.ask(m(s), '翻身', () => { if (s.clock < turn) return; turn = s.clock + 1.2; s.sfx('mate', 'cloth', LAST[0], LAST[1]); s.look('recruit', turn % 2 > 1 ? -110 : -70); });
      yield 3; if (gone(s)) return; yield* narr(s, '苦的。喝下去，眼睛就睜不開了。'); if (gone(s)) return; yield 2; if (gone(s)) return; yield* narr(s, '那本病歷上的字，真的很醜。'); if (gone(s)) return; yield 2.4; if (gone(s)) return; s.ask(m(s)); s.black('mate', 1, 2.4); yield 2.6;
    },

    // ================================================================ 當天，半夜：半睡半醒
    *doze(s) {
      const M = s.mem, still = () => M.act === 'sleep'; s.set('mate', { only: null }); let said = 0, turn = 0;
      yield 1.4; if (gone(s)) return; s.black('mate', 0.82, 2.4); yield 2.6; if (gone(s) || !still()) return sleep(s);
      const TOSS = ['被子好重。', '爐子裡的火劈啪響了一聲。', '不知道誰在說夢話。', '……再睡一下。'];
      s.ask(m(s), '翻身', () => { if (s.clock < turn) return; turn = s.clock + 3.4; s.sfx('mate', 'cloth', LAST[0], LAST[1]); s.look('recruit', said % 2 ? -70 : -110); if (said < TOSS.length) s.run(narr(s, TOSS[said])); said++; });
      yield out(s, () => !still() || M.tuck, 160); if (gone(s)) return;
      if (M.tuck && still()) { s.hush(m(s)); turn = s.clock + 6; yield 0.7; if (gone(s)) return; yield* narr(s, '有人把被子拉上來了。'); if (gone(s)) return; yield* narr(s, '想說謝謝，嘴巴動不了。'); if (gone(s)) return; yield out(s, () => !still(), 120); }
      return sleep(s);
    },
    // 被聲響吵醒，走過去看
    *wake(s, bx, by, ba) { if (gone(s)) return; sleep(s); s.black('mate', 1, 0); yield* OLD(s).door(s, bx, by, ba); }
  };
};
