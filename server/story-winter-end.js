'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》：第三天夜裡（bowl），一直到收尾
 *
 * 角色、共用的小工具（kit）在 server/story-winter.js。對白的字都從 server/story-winter-text.js 拿，這裡寫死的只有等人時的那一行小字。
 * 座標是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 匯出一個函式：把 kit 傳進來，回傳 { bowl }。照順序是：
 *   桌邊（table）→ 選一個（choose）→ 兩條路其中一條（together / alone）→ 收尾（close）。
 * 選的是先來的那一位。收尾各演各的：每個人照自己的「結尾過場」設定（p.ending，見 shared/story.js 的 CLOSING），誰先演完、先離開都不影響另一位。
 * 兩條路走到最後都一樣算演完。
 */
const CFG = require('../shared/config.js');
const { POSE: P, ITEM, MARK } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE;
const BENCH = 17.73, BOWL = 16.95, MID = 16.4, LOW = 17.5;      // 他坐的那條長凳、碗、鏡頭（y）；LOW = 要選的時候看低一點，按鈕才不會蓋住他
const ROOMS = ['cmd', 'dorm', 'room', 'med', 'stable', 'drift', 'mess', 'pile0', 'pile1', 'pile2', 'pile3', 'pile4', 'pile5'];
const DAYTIME = ['cmd', 'mess', 'dorm', 'room', 'pile0', 'pile1', 'pile2', 'pile3', 'pile4', 'pile5'];
const GATE = [45, 41.3];                                 // 南門裡面，門前
// 名單照倒下的順序（reap 會記下來）；從選單直接開始的時候用這一份
const FELL = ['medic', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8', 'cook', 'recruit'];
// 還站著的六位，圍著他坐：[離他多遠, y, 方向]
const SIX = ['by:commander', 'by:veteran', 'by:medic', 'by:g1', 'by:g2', 'sentry'];
const ROUND = [[-1.6, 16.1, 90], [1.7, 16.1, 90], [-2.2, 17.73, -90], [2.2, 17.73, -90], [0.6, 14.98, -90], [-1.1, 18.85, 90], [-3.3, 16.1, 90], [-1.4, 14.98, -90], [1.3, 18.85, 90], [2.6, 14.98, -90], [-3.9, 17.73, -90]];
// 從選單直接開始的時候，地上的人：[樣子, x, y, 角度]
const LYING = [['mob0', 43.4, 15.2, 200], ['mob1', 44.2, 18.6, 130], ['mob2', 42.1, 16.8, 180], ['mob0', 45, 13.6, 240], ['mob1', 43.1, 20.1, 100], ['mob2', 41.2, 18.3, 160], ['mob0', 44.8, 16.2, 190], ['foe', 52.3, 20.1, 20]];
const SENTRY = [51.9, 17.73, -90, P.SIT];
// 從山下來的人：靠著牆、站在門邊
const RELIEF = [[48.8, 14.3, 10], [48.9, 19.3, -15], [50.7, 12.6, 60], [50.9, 21.2, -60], [57.6, 21.2, -110], [59, 14.2, 160], [58.9, 19.4, 190]];
const SOUNDS = ['laugh', 'mutter', 'clink', 'laugh', 'mutter', 'mutter', 'laugh'];

module.exports = kit => {
  const { at, clear, doors, lead, mate, cut, tally, isLead, CREW, SEATS, cast } = kit;
  const hall = CREW.concat(['sentry']);
  const other = k => (k === 'sentry' ? k : 'by:' + k);      // 只有先來的那位看得到的那一位
  const seatOf = k => (k === 'sentry' ? SENTRY : SEATS[k]);
  const seated = k => k !== 'cook';                         // 廚子一直站著
  const own = q => q.sa || q.sy;                            // 演員的、玩家的那一份狀態

  // ------------------------------------------------------------------ 小工具
  // 熱鬧：笑聲、碰杯、聽不清楚的閒話，輪到誰就舉一下杯子。to = 給誰聽
  function* merry(s, to, keys) {
    for (let i = 0; ; i++) {
      const on = keys.filter(k => { const q = s.body(k); return q && q.alive && q.sa; }), k = on[Math.random() * on.length | 0], q = k && s.body(k), a = q && q.sa;
      if (a) {
        s.sfx(to, SOUNDS[i % SOUNDS.length], q.x / T, q.y / T);
        if (a.item === ITEM.MUG && !a.path && (a.pose === P.SIT || a.pose === 0)) s.run((function* () {
          const was = a.pose, up = was === P.SIT ? P.TOAST : P.CHEER; a.pose = up; yield 1.1 + Math.random() * 0.6; if (a.pose === up) a.pose = was;
        })());
      }
      yield 0.28 + Math.random() * 0.42;
    }
  }
  // 大家坐好、手上拿著杯子。who = 代號怎麼換（誰看得到的那一位）
  function gather(s, who, but) {
    for (const k of hall) {
      const key = who(k); if (but && but(k)) continue;
      at(s, key, seatOf(k)); if (seated(k)) s.pose(key, P.SIT);
      s.item(key, k === 'cook' ? 0 : ITEM.MUG);
    }
  }
  // 一起把杯子舉起來、放下來；to = 看著誰
  function raise(s, keys, to) {
    for (const k of keys) {
      const q = s.body(k), a = q && q.alive ? own(q) : null; if (!a) continue;
      if (to && k !== to) s.face(k, to);
      if (a.item === ITEM.MUG) a.pose = a.pose === 0 || a.pose === P.CHEER ? P.CHEER : P.TOAST;
    }
  }
  function lower(s, keys) { for (const k of keys) { const q = s.body(k), a = q ? own(q) : null; if (a && a.pose === P.TOAST) a.pose = P.SIT; else if (a && a.pose === P.CHEER) a.pose = 0; } }
  // 端起來一口氣喝完；面板上的那個數字跟著變
  function* gulp(s, x) {
    s.mark(null, 'soup', 0); s.item('shield', ITEM.BOWL); s.pose('shield', P.GULP);
    yield 1.7;
    s.mem.ate++; s.panel('lead', '溫迪戈', s.mem.day, '守軍 ' + s.mem.k, s.mem.ate);
    yield 1.6;
    s.item('shield', 0); s.pose('shield', P.SIT); s.mark(null, 'soup', MARK.EMPTY, x, BOWL);
  }

  // ------------------------------------------------------------------ 桌邊：畫面還是黑的，把人和東西擺好。回傳他坐在哪裡（x）
  function table(s, cold, mild) {
    const L = lead(s), M = mate(s);
    s.settle(); s.clearProps(); s.task(null); s.hold();
    if (cold) {
      kit.dress(s, {}); tally(s, FELL.length, 13); s.mem.list = FELL.slice(); s.hold();
      at(s, 'shield', [SEATS.shield[0], BENCH, -90, P.SIT]);
      for (const [k, x, y, a] of LYING) s.lay('lead', k, x * T, y * T, a * Math.PI / 180);
      if (M) { s.downed(M); s.panel('mate', '新兵', 31, undefined, 1, '已死亡'); }
    }
    s.mem.take = () => {};
    clear(s); doors(s, ROOMS);
    if (mild) at(s, 'shield', [SEATS.shield[0], BENCH, -90, P.SIT]);
    const x = L.x / T, down = mild ? [] : L.sy.bodies;
    s.look('shield', -90);
    s.scene('bowl', 4, 'hollow');
    s.set('lead', { stage: mild ? 1 : 3, light: mild ? 'evening' : 'storm', hush: !mild, faces: ['mess'], bodies: down, marks: [] });
    s.set('mate', { hush: false, bodies: [], marks: [], faces: null, note: '等盾衛決定…' });
    s.mark(null, 'soup', MARK.BOWL, x, BOWL); s.mark(null, 'gear', MARK.GEAR, 58.7, 18.75, 24);
    s.camera(null, x, LOW);
    if (mild) gather(s, other);
    else {                                                  // 躺著人的地方不坐
      const room = (px, py) => Math.min.apply(null, [9].concat(down.map(b => Math.hypot(b[0] / T - px, b[1] / T - py))));
      const free = ROUND.filter(q => x + q[0] > 50.9 && x + q[0] < 57.4 && room(x + q[0], q[1]) > 1.4);
      SIX.forEach((k, i) => { const q = free[i]; if (q) at(s, k, [x + q[0], q[1], q[2], P.SIT]); });
    }
    return x;
  }

  // ------------------------------------------------------------------ 選一個。回傳第幾個
  function* choose(s, mild) {
    const L = () => lead(s), URGE = [TX.urge0, TX.urge1, TX.urge2, TX.urge3];
    let got = -1, hurry = false, grey = mild, asked = false;
    const opts = () => [[TX.choice0], [TX.choice1, grey]];
    const skip = p => { if (p.sy.line) p.sy.next = p.sy.line[0]; };
    const on = i => {
      const p = L(); if (!p || got >= 0) return;
      if (i === 1 && grey) { hurry = true; skip(p); return; }      // 還是灰的：下一位接著說
      if (i === 1 && mild && !asked) { asked = true; s.offer(p, TX.sure, opts(), on); return; }
      got = i; s.offer(p); skip(p);
    };
    let noise = mild ? s.run(merry(s, 'lead', hall.map(other))) : null;
    s.black(null, 0, 1.6); yield mild ? 2.2 : 3.4;
    s.offer(L(), '', opts(), on);
    if (mild) {
      yield s.until(() => got >= 0 || hurry, 3.2);
      for (const l of URGE) {
        if (got >= 0) break;
        hurry = false;
        const k = 'by:' + l.who, q = s.body(k); if (q && q.sa) { q.sa.pose = seated(l.who) ? P.SIT : 0; s.face(k, 'shield'); }
        yield* s.say(l, { by: k, gap: 0 });
        yield s.until(() => got >= 0 || hurry, 1.2);
      }
      if (got < 0) {                                        // 都說完了
        s.stop(noise); noise = null; s.set('lead', { hush: true });
        yield 0.25;
        for (const k of hall.map(other)) { const q = s.body(k); if (!q || !q.sa) continue; q.sa.item = 0; q.sa.pose = k === 'by:cook' ? 0 : P.SIT; s.face(k, 'shield'); }
        yield 1.1;
        grey = false; s.offer(L(), '', opts(), on);
      }
    }
    yield () => got >= 0;
    yield 0.35;
    if (got === 0 && mild && !noise) {                      // 又熱鬧起來
      s.set('lead', { hush: false });
      for (const k of hall.map(other)) if (k !== 'by:cook') s.item(k, ITEM.MUG);
      raise(s, SIX, 'shield'); s.run(merry(s, 'lead', hall.map(other)));
      yield 1.9;
    }
    return got;
  }

  // ------------------------------------------------------------------ 一起走出去
  function* together(s) {
    s.black(null, 1, 0.9); yield 1.2;
    s.settle(); clear(s); doors(s, DAYTIME);
    s.scene('bowl', 1, 'sunny');
    s.set(null, { hush: false, faces: null, bodies: [], marks: [], note: '' });
    const x = SEATS.shield[0], relief = RELIEF.map((q, i) => 'relief' + i), M = mate(s);
    for (const r of ['lead', 'mate']) s.guise('shield', r, 'st_shield');
    at(s, 'shield', [x, BENCH, -90, P.SIT]);
    if (M) { s.rise(M); at(s, 'recruit', SEATS.recruit); s.item('recruit', ITEM.MUG); }
    gather(s, k => k, k => k === 'recruit' && !!M);
    s.show('sentry');
    RELIEF.forEach((q, i) => { at(s, relief[i], q); s.item(relief[i], i % 3 === 2 ? 0 : ITEM.MUG); });
    s.mark(null, 'soup', MARK.BOWL, x, BOWL);
    s.camera(null, 55, MID); s.hold();
    s.mem.take = (px, py, a, pose) => { at(s, 'recruit', [px, py, a * 180 / Math.PI, pose]); if (pose) s.item('recruit', ITEM.MUG); };      // 走到一半也一樣：帶著他走的那一段會接著走
    const all = hall.concat(relief), noise = s.run(merry(s, null, all));
    yield 0.3;
    s.black(null, 0, 1.5); yield 3.6;

    s.run((function* () { yield 0.7; raise(s, ['veteran', 'medic', 'recruit', 'g1', 'g2', 'g5', 'g6', 'commander', 'relief1', 'relief3'], 'shield'); })());
    yield* gulp(s, x);
    yield 0.7;
    // 你看我、我看你
    s.sfx(null, 'cheer', 54, 16);
    raise(s, all, 'shield');
    for (const k of ['recruit', 'veteran', 'medic']) { s.face('shield', k); yield 0.95; }

    // 大家站起來：門邊的先走，他走在中間
    s.stop(noise); const talk = s.run((function* () { for (let i = 0; ; i++) { s.sfx(null, i % 3 ? 'mutter' : 'laugh', 50 - i % 3 * 2, 16.5); yield 0.45 + Math.random() * 0.4; } })());
    for (const k of all.concat(['shield'])) { s.pose(k, 0); s.item(k, 0); }
    s.camera(null);
    yield 0.5;
    const out = (k, wait, i) => s.run((function* () {
      yield wait;
      if (k === 'recruit') yield* s.slide(k, s.body(k).x / T, 18.35, 0.4);
      yield* s.walk(k, 41 - i % 4 * 0.9, 15.4 + i * 5 % 9 * 0.5, 46 + i % 3 * 3);
    })());
    relief.forEach((k, i) => out(k, 0.1 + i * 0.22, i));
    ['commander', 'g1', 'g2', 'recruit', 'g3', 'g4', 'g5', 'g7'].forEach((k, i) => out(k, 0.5 + i * 0.24, i + 2));
    ['veteran', 'medic', 'sentry', 'g6', 'g8', 'cook'].forEach((k, i) => out(k, 1.5 + i * 0.3, i + 4));
    yield 0.7;
    yield* s.slide('shield', x, 18.35, 0.45);
    yield* s.walk('shield', 48.9, 16.7, 50);
    s.run(s.walk('shield', 42.4, 16.9, 44));
    s.black(null, 1, 2.3, '', '', 1);
    yield 2.7;
    s.stop(talk); s.settle();
    s.black(null, 1, 1.2);
    yield 1.6;
  }

  // ------------------------------------------------------------------ 一個人走出去
  function* alone(s, x) {
    s.settle(); clear(s); doors(s, ROOMS);
    s.scene('bowl', 4, 'hollow');
    s.set('lead', { hush: true, faces: null, bodies: [] }); s.set('mate', { note: '' });
    s.look('shield', -90);
    yield 2.3;
    const names = s.mem.list.map(k => cast[k].name);
    s.set('lead', { kills: names.slice(0, 1) });
    yield 0.7;
    yield* s.say({ text: '「' + TX.firstWords + '」' }, { to: 'lead', time: 4.6, gap: 0.8 });
    s.camera('lead', 51.6, 15.2);
    for (let i = 1; i < names.length; i++) {
      yield i === 1 ? 0.7 : 0.64;
      if (i === 6) s.camera('lead', 57, 18.6);
      s.set('lead', { kills: names.slice(0, i + 1) });
    }
    yield 1.6;
    s.camera('lead', x, MID); yield 1.7;
    yield* gulp(s, x);
    yield 1.5;
    s.pose('shield', 0); yield 0.45;
    yield* s.slide('shield', x, 18.4, 0.55);

    // 往南門
    s.set('lead', { hush: false }); s.camera('lead'); s.camera('mate', 'shield');
    s.set('lead', { goal: () => [[GATE[0] * T, GATE[1] * T]] }); s.free('lead', 0);
    const t0 = s.clock;
    yield () => kit.dist(lead(s), GATE[0], GATE[1]) < 34 || s.clock > t0 + 60;      // 一直沒有過去：自己走過去
    s.hold('lead'); s.set('lead', { goal: null });
    yield* s.walk('shield', GATE[0], GATE[1], 62); s.look('shield', 90);
    yield 0.7;
    s.sfx(null, 'creak', 45, 43.5); s.door('gateS', true);
    yield 1.5;
    s.run(s.walk('shield', 45, 45.4, 38));
    yield 0.9;
    s.black(null, 1, 1.7); yield 2.4;
    s.black(null, 1, 0, TX.epilogue, '', 2);
    yield 6.6;
    s.black(null, 1, 0);
    yield 0.7;
  }

  // ------------------------------------------------------------------ 收尾：每個人各演各的
  function fin(s, p) { s.set(p, { panel: null, kills: null, vista: 0, hush: true, black: [1, 0, '', ''], end: ['done', '長冬', ''] }); }
  function* gaze(s, p, more) {
    s.set(p, { hush: false, vista: more ? 2 : 1 });
    yield more ? 13.4 : 9.2;
    fin(s, p);
  }
  // 桌邊再坐一會兒：大家都在，他坐在正中間。who = 看這一段的人
  function* feast(s, who) {
    clear(s); doors(s, DAYTIME); s.scene('bowl', 1, 'evening');
    s.set(who, { hush: false, faces: null, bodies: [], marks: [] });
    const all = hall.concat(['shield']), sit = (k, q) => { at(s, k, q); s.pose(k, seated(k) ? P.SIT : 0); s.item(k, ITEM.MUG); };
    const again = k => (x, y, a) => sit(k, [x, y, a * 180 / Math.PI]);
    for (const k of hall) sit(k, k === 'recruit' ? SEATS.shield : seatOf(k));
    sit('shield', SEATS.recruit); s.show('sentry');
    s.mem.take = again('recruit'); s.mem.stand = again('shield');
    s.camera(who, 54.6, 15.2); s.hold(who);
    s.run(merry(s, who, hall));
    yield 0.5;
    s.black(who, 0, 1.8); yield 3.2;
    s.camera(who, 54.9, MID);
    s.sfx(who, 'cheer', 54.9, 16); raise(s, all, 'shield');
    yield 2.4;
    lower(s, all); s.face('shield', 'medic');
    yield 2.6;
    s.sfx(who, 'cheer', 54, 17); raise(s, all, 'shield');
    yield 1.8;
    s.black(who, 1, 1.8); yield 2.2;
    for (const p of who) fin(s, p);
  }
  function* close(s, end) {
    s.closing = true; s.mem.take = () => {}; s.settle(); s.hold();
    const cosy = p => end === 0 && p.ending === 'mild', all = s.people(), a = all.filter(cosy), hs = [];
    for (const p of all) if (!cosy(p)) hs.push(s.run(gaze(s, p, end === 1 && !!s.mem.guided && isLead(p) && p.ending === 'mild')));
    if (a.length) hs.push(s.run(feast(s, a)));
    yield () => hs.every(h => h.done);
  }

  return {
    // ================================================================ 第三天夜裡，食堂
    *bowl(s) {
      const cold = s.world.scene !== 'gate';
      if (cold) yield* cut(s, 0.6);
      const mild = s.mem.guided = !!lead(s) && lead(s).ending === 'mild', x = table(s, cold, mild);
      yield 0.6;
      const end = yield* choose(s, mild);
      if (end === 0) yield* together(s); else yield* alone(s, x);
      yield* close(s, end);
    }
  };
};
