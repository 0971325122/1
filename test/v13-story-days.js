'use strict';
/*
 * PIXEL ARENA - 劇本模式（V0.13）的測試：第二天起
 *
 * 直接在這個行程裡開房間，用假玩家（test/story-player.js）去玩；第一天到醒來、連線、打包檔在 test/v13-story.js，第三天夜裡到收尾在 test/v13-story-end.js。
 * 演到某一刻誰該看到什麼，只寫在本機的 docs/private/ 的對照表（不進 git），這個檔案不寫劇情；沒有那份資料的電腦會略過要比對的項目。
 *
 *   執行： npm run test:story2
 */
const fs = require('fs');
const H = require('./harness.js');
const { test, skip, group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const { SCRIPTS } = require('../server/story.js');
const TX = Object.assign({}, require('../server/story-winter-text.js'), require('../server/story-winter-text-two.js'));
const { ACT, MARK, POSE } = require('../shared/story.js');
const TEXT = require('../tools/story-text.js');
const { start, tick, until, wait } = require('./story-player.js');

const T = CFG.TILE, TICK = CFG.TICK_RATE, J = JSON.stringify;
const wantFile = TEXT.local('劇本-長冬-測試對照表.json'), ALL = wantFile && JSON.parse(fs.readFileSync(wantFile, 'utf8')), W = ALL && ALL.days;
const testIf = (name, fn) => (W ? test(name, fn) : skip(name, '這台電腦沒有 docs/private/ 的資料'));
const DEF = SCRIPTS.winter;
const ended = v => v.sy && (v.sy.nd || v.sy.sc === 'bowl');      // 最後一天演完了：夜裡那一場在 test/v13-story-end.js
const pn = v => (v.sy && v.sy.pn ? v.sy.pn.slice(0, 4) : null), last = v => v.panels[v.panels.length - 1].pn.slice(0, 4);
const same = (a, b) => J(a) === J(b);
const say = k => (typeof TX[k] === 'string' ? TX[k] : TX[k].text);
const LATER = DEF.scenes.slice(DEF.scenes.indexOf('day2')).filter(k => k !== 'bowl'), NOW = LATER;      // 大廳列得出來的，最後一場除外
const sfx4 = (v, name) => v.ev.filter(e => e[2] === 'sfx' && e[3] === name).length;
const on = v => { if (v.sy.dc) v.room.story.onMessage(v.p, ['close']); else if (v.sy.ln) v.room.story.onMessage(v.p, ['next', v.sy.ln[0]]); };
const faceOf = (v, p) => CH.at((v.ro.find(r => r[0] === p.id) || [])[6]).id;
// 直接玩到某一場、可以走動了
function open(seats, at) { const g = start(seats, at); until(g, () => g.a.sy.sc === at && !g.a.sy.lk, 60, at + ' 開始'); return g; }
const actor = (g, k) => g.st.actors.get(k), up = (g, k) => { const a = actor(g, k); return !!a && a.p.alive; };
function goTo(g, v, x, y, sec) { until(g, () => Math.hypot(v.p.x - x, v.p.y - y) < 12, sec || 40, '走到 ' + [x, y].map(q => (q / T).toFixed(1)), () => { if (!v.sy.lk) v.go(x, y); }); }

(async () => {
  console.log('PIXEL ARENA 劇本模式測試（第二天起）');

  // ================================================================== 每一場
  group('每一場開始的樣子');
  await testIf('從每一場直接開始：面板、升到第幾級、任務紙條照對照表；生命是滿的', () => {
    for (const at of LATER) {
      const w = W.scenes[at], g = start(1, at); assert(w, '對照表少了 ' + at);
      until(g, () => g.a.sy.sc === at && g.a.sy.pn, 20, at);
      assert(same(pn(g.a), w.panel), at + ' 的面板：' + J(pn(g.a)));
      assert(g.a.p.chr.id === ALL.turnedInto && g.a.p.dk === w.ate && g.a.p.hp === g.a.p.maxHp, at + '：' + [g.a.p.chr.id, g.a.p.dk, g.a.p.hp, g.a.p.maxHp]);
      if (W.level[at] !== undefined) assert(g.a.p.hl === W.level[at], at + ' 第 ' + g.a.p.hl + ' 級');
      if (NOW.indexOf(at) >= 0) assert(faceOf(g.a, g.a.p) === ALL.looksLead, at + ' 自己看到的樣子');
    }
    return LATER.join('、');
  });
  await testIf('兩位玩家各看各的：對一位玩家不在場的演員，他收到的位置、名單、姿勢、手上的東西、說的話、動作、受傷裡都沒有', () => {
    let n = 0; const ids = new Set();
    for (const at of LATER) {
      const g = start(2, at); g.a.skip = g.b.skip = true;
      until(g, () => { const end = ended(g.a) && ended(g.b); return end; }, 900, at + ' 演完', () => {
        const hid = []; for (const a of g.st.actors.values()) if (a.only === 'lead' && a.p.alive) { hid.push(a.p.id); ids.add(a.key); }
        if (!hid.length || !g.b.sy) return;
        const s = g.b.sy, out = [].concat(g.b.rows.map(r => r[0]), (g.b.ro || []).map(r => r[0]), (s.hd || []).map(r => r[0]), (s.it || []).map(r => r[0]), s.nf || [], s.ln ? [s.ln[3]] : [], (s.pr || []).filter(r => r[2] === null).map(r => r[1]));
        for (const id of hid) assert(out.indexOf(id) < 0, at + '：另一位收到了 ' + g.st.world.scene + ' 的 ' + id); n++;
      });
      const only = new Set(Array.from(g.st.actors.values()).filter(a => (DEF.cast[a.key].only === 'lead')).map(a => a.p.id));
      const bad = g.b.ev.find(e => ['act', 'bub', 'glyph', 'grow'].indexOf(e[2]) >= 0 && only.has(e[3])) || g.b.ev.find(e => e[2] === 'fall') || g.b.other.find(e => (e[0] === 'hit' && (only.has(e[1]) || only.has(e[2]))) || (e[0] === 'sw' && only.has(e[1])));
      assert(!bad, at + '：另一位收到了事件 ' + J(bad));
    }
    for (const at of LATER) for (const k of W.scenes[at].extra || []) assert(ids.has(k), '沒有出現過 ' + k);
    return ids.size + ' 個演員、檢查了 ' + n + ' 次';
  });
  await testIf('正式的對白：後進來的那位聽得到哪幾句，照對照表', () => {
    const all = {}, out = []; for (const k of Object.keys(TX)) all[say(k)] = all[say(k)] || k;
    for (const [at, must, may] of [['day2', W.must, W.may], ['day3', W.must5, []]]) {
      const g = start(2, at); until(g, () => ended(g.a) && ended(g.b), 900, '演完');
      const heard = Array.from(new Set(g.b.lines.map(l => all[l[4]]).filter(Boolean)));
      const no = heard.filter(k => !must.concat(may).some(q => say(q) === say(k))); assert(!no.length, '不應該聽到：' + no);
      for (const k of must) assert(heard.indexOf(k) >= 0, '沒聽到 ' + k); out.push(heard.length);
    }
    return out.join('、') + ' 句';
  });
  await test('閒聊的泡泡只出現在該說話的人頭上（一個人、兩個人各從第二天演到最後）', () => {
    const out = [];
    for (const seats of [1, 2]) {
      const g = start(seats, 'day2'); let i = 0, n = 0;
      const foe = id => { const q = Array.from(g.room.players.values()).find(r => r.id === id), a = q && (q.sa || q.sy); return !!a && !!CH.get((a.looks && a.looks.lead) || q.chr.id).look.foe; };
      until(g, () => ended(g.a) && (!g.b || ended(g.b)), 900, '演完', () => {
        for (; i < g.a.ev.length; i++) { const e = g.a.ev[i]; if (e[2] === 'bub') { n++; assert(!foe(e[3]), g.st.world.scene + ' 的泡泡：' + J(e)); } }
        const l = g.a.sy && g.a.sy.ln; if (l && l[3]) assert(!foe(l[3]), g.st.world.scene + ' 的對白：' + J(l));
      });
      assert(n > 3, '泡泡只有 ' + n + ' 個'); out.push(n);
    }
    return out.join('、') + ' 句';
  });
  await testIf('後進來的那位的面板：每一場都照對照表', () => {
    const seen = {};
    for (const at of ['day2', 'day3']) { const g = start(2, at); until(g, () => ended(g.a) && ended(g.b), 900, '演完', () => { if (g.b.sy && g.b.sy.pn) { const k = g.b.sy.sc; if (!seen[k]) seen[k] = []; const v = J(pn(g.b)); if (seen[k].indexOf(v) < 0) seen[k].push(v); } }); }
    for (const at of LATER) assert(seen[at] && seen[at][0] === J(W.matePanel[at]), at + '：' + J(seen[at]));
    return '';
  });

  // ================================================================== 第二天
  group('第二天');
  await testIf('早晨：兩位玩家各自看到哪些人，照對照表', () => {
    const g = start(2, 'day2'); until(g, () => g.a.sy.sc === 'day2' && g.a.sy.bg[0] === 0, 20, '早晨'); wait(g, 0.5);
    const see = v => Array.from(g.room.players.values()).filter(q => q.alive && g.st.visible(v.p, q));
    assert(see(g.b).length === W.scenes.day2.alive, '另一位看到 ' + see(g.b).length + ' 個');
    const more = see(g.a).filter(q => q.sa && !g.st.visible(g.b.p, q)).map(q => q.sa.key).sort();
    assert(same(more, W.scenes.day2.extra.slice().sort()), '多出來的：' + more);
    return see(g.b).length + ' 個、' + see(g.a).length + ' 個';
  });
  await testIf('任務紙條一張接一張；搭話的第一句照對照表；路上的人會讓開，走遠了再回來做事', () => {
    const g = start(1, 'day2'), got = [];
    until(g, () => ended(g.a), 900, '演完', () => { const k = g.a.sy && g.a.sy.tk ? g.a.sy.tk[0][0] : null; if (k && got.indexOf(k) < 0) got.push(k); });
    assert(same(got, W.tasks), J(got)); { const g5 = start(1, 'day3'), t5 = []; until(g5, () => ended(g5.a), 900, '演完', () => { const k = g5.a.sy && g5.a.sy.tk ? g5.a.sy.tk[0][0] : null; if (k && t5.indexOf(k) < 0) t5.push(k); }); assert(same(t5, W.tasks5), J(t5)); }
    let n = 0, h = null;
    for (const sc of Object.keys(W.talk)) { h = open(1, sc); h.a.idle = true; if (sc === 'day2') wait(h, 9); for (const re of Object.keys(W.talk[sc])) for (const k of W.talk[sc][re]) {
      const a = actor(h, k); if (!a || !a.p.alive) { if (!/^by:/.test(k)) assert(false, '沒有 ' + k); continue; }
      h.st.debug(h.a.p, { put: [a.p.x / T, a.p.y / T + 1.3] }); tick(h);
      const o = h.st.props.get('talk:' + k); if (!o || !h.st.visible(h.a.p, a.p)) continue;
      const at = h.a.lines.length; o.use(h.a.p); wait(h, 0.1); const l = h.a.lines[at]; assert(l && new RegExp(re).test(l[4]), k + '：' + J(l)); h.st.hush(h.a.p); n++;
    } }
    const g3 = actor(h, 'g3'); h.st.debug(h.a.p, { put: [34, 20] }); wait(h, 7); const x = g3.p.x, y = g3.p.y; h.st.debug(h.a.p, { put: [x / T, y / T + 1.4] }); wait(h, 1.2);
    const moved = Math.hypot(g3.p.x - x, g3.p.y - y); assert(moved > 8, '沒有往後退：' + moved);
    h.st.debug(h.a.p, { put: [34, 20] }); wait(h, 7); assert(Math.hypot(g3.p.x - x, g3.p.y - y) < 4 && g3.pose > 0, '沒有回來做事');
    assert(n >= 20, '只問了 ' + n + ' 個人'); return got.length + ' 張、' + n + ' 個人搭話';
  });
  await testIf('文件：這一天找得到的字和原文一樣；同一封信看找到的時間不同字也不同，拿到之後不會再變', () => {
    const get = (docs, at, prop) => { const g = start(1, at, { story: { docs } }); until(g, () => g.a.sy.sc === at && !g.a.sy.lk && g.st.props.has(prop), 60, at); g.a.idle = true; const o = g.st.props.get(prop); g.st.debug(g.a.p, { put: [o.x, o.y + 0.9] }); wait(g, 0.2); o.use(g.a.p); wait(g, 0.15); return g.a.sy; };
    let s = get([], 'day2', 'drawer'); assert(s.dc[3][0] === TX[W.letter.late], '這時候找到的：' + J(s.dc)); const second = s.dc;
    s = get(['letter'], 'day2', 'drawer'); assert(s.dc[3][0] === TX[W.letter.early] && s.dl.filter(d => /^letter/.test(d[0])).length === 1, '之前就拿到的不能變：' + J(s.dl));
    s = get([], 'night', 'drawer'); assert(s.dc[3][0] === TX[W.letter.early] && s.dc[1] === second[1] && s.dc[2] === second[2], '標題和樣式要完全一樣：' + J([s.dc, second]));
    s = get([], 'day2', 'ashes'); assert(s.dc[3][0] === TX.burnt, J(s.dc));
    const g = start(1, 'wall'); until(g, () => g.a.docs.some(d => d[0] === 'legend'), 200, '冊子'); const d = g.a.docs.find(q => q[0] === 'legend'); assert(J(d[3]).indexOf(TX.legend) > 0 && J(d[3]).indexOf(TX.legendNote) > 0, J(d));
    s = get(['ledger', 'slip'], 'wall', 'ledger'); assert(J(s.dc[3]).indexOf(TX.ledgerNew) > 0 && s.dl.filter(q => /^ledger/.test(q[0])).length === 1, '帳本多了一頁：' + J(s.dl));
    s = get([], 'day2', 'note'); assert(J(s.dc[3]).indexOf(TX.roomNote) > 0, J(s.dc)); s = get([], 'wall', 'roster'); assert(J(s.dc[3]).indexOf(TX.rosterC) > 0, J(s.dc)); s = get([], 'day2', 'roster'); assert(s.dc[3][0][1] === TX.roster && s.dc[3][0][4] === '盾衛', J(s.dc));
    return '';
  });
  await testIf('同一本日誌：先來的那位翻開是整齊的、一天多一頁、每一頁最上面有日期，身上那一份也跟著換；另一位看到的還是原本的字、沒有日期；兩個人的紙張不一樣', () => {
    const D = W.desk, has = (doc, keys) => keys.every(k => J(doc[3]).indexOf(say(k)) > 0), read = (g, v) => { v.idle = true; const o = g.st.props.get('journal'); g.st.debug(v.p, { put: [o.x, o.y + 0.7] }); wait(g, 0.2); o.use(v.p); wait(g, 0.2); return v.sy.dc; };
    const dated = doc => doc[3].map(q => q[5] || '').join(), days = { day2: '第 9 日', wall: '第 9 日,第 16 日', fourth: '第 9 日,第 16 日,第 24 日', knock: '第 9 日,第 16 日,第 24 日,第 31 日' };
    for (const at of Object.keys(days)) {
      const g = start(2, at, { story: { docs: ['desk'] } }); until(g, () => g.a.sy.sc === at && !g.a.sy.lk && !g.b.sy.lk && g.st.props.has('journal'), 60, at);
      const a0 = g.a.sy.dl.find(d => /^desk/.test(d[0])); assert(a0 && has(a0, D[at]) && !has(a0, D.first.slice(0, 1)), at + ' 身上那一份：' + J(a0));
      const a = read(g, g.a), b = read(g, g.b); assert(a[2] === 'report' && a[3].length === D[at].length && has(a, D[at]), J(a)); assert(b[2] === 'journal' && has(b, D.first) && J(b[3]).indexOf(TX[D.mate]) > 0 && !D[at].some(k => has(b, [k])), J(b)); assert(a[1] === b[1], '標題');
      const a1 = g.a.sy.dl.find(d => /^desk/.test(d[0])), b1 = g.b.sy.dl.find(d => /^desk/.test(d[0])); assert(dated(a) === days[at] && dated(a1) === days[at] && a[3].every(q => q[0] === 'report') && !/第 \d+ 日/.test(J([b[3], b1[3]])), '日期：' + J([dated(a), dated(a1), dated(b), dated(b1)]));
      assert(g.a.sy.dl.filter(d => /^desk/.test(d[0])).length === 1, '重複收了');
    }
    return '';
  });
  await testIf('進得去的地方照對照表；兩位玩家在同一個地方，同一個人不會同時說兩種話', () => {
    const g = open(1, 'day2'); const z = g.st.map.zones.find(q => q.id === 'stable'); g.a.idle = true;
    wait(g, 8); g.st.debug(g.a.p, { put: [z.x / T + z.w / T / 2, z.y / T - 3] }); wait(g, 0.2); if (g.a.sy.lk) until(g, () => !g.a.sy.lk, 60, '說完話'); goTo(g, g.a, z.x + z.w / 2, z.y + z.h / 2, 60);
    for (const a of g.st.actors.values()) assert(!a.p.alive || a.p.x < z.x || a.p.x > z.x + z.w || a.p.y < z.y || a.p.y > z.y + z.h, a.key + ' 在馬廄裡');
    // 兩個人都在門口：同一個人不會同時對兩個人說不同的話
    const h = start(2, 'day2'); until(h, () => h.st.world.scene === 'watch', 500, '入夜', () => {
      const p = h.a.sy && h.a.sy.ln, q = h.b.sy && h.b.sy.ln; if (p && q && p[3] === q[3] && p[3] !== h.a.p.id && p[3] !== h.b.p.id) assert(p[0] === q[0], '同時說兩句：' + J([p, q]));
    });
    return '';
  });
  await testIf('入夜：生命和面板上的數字什麼時候變，照對照表；不記戰績', () => {
    const w = W.scenes.watch, g = open(1, 'watch'), hp = g.a.p.maxHp; let down = 0, panels = g.a.panels.length;
    g.a.idle = true; until(g, () => g.a.other.filter(e => e[0] === 'hit' && e[1] === g.a.p.id && e[8] === 1).length >= 6, 60, '被打中');
    assert(g.a.p.hp === hp && hp > 0, '生命少了：' + g.a.p.hp + '／' + hp); assert(!g.a.p.kills, ''); g.a.idle = false;
    until(g, () => g.a.sy.sc !== 'watch', 260, '這一夜過去', () => {
      const n = w.counted.filter(k => !actor(g, k).p.alive).length, k = g.a.panels.length - panels; if (g.a.sy.sc !== 'watch') return;
      if (n !== down) { down = n; } assert(k <= down, '還沒有人倒下，數字就變了：' + k + '、' + down); assert(g.a.p.hp >= hp, '生命少了');
    });
    assert(g.a.ev.filter(e => e[2] === 'fall').length >= 5, '倒下的只有 ' + g.a.ev.filter(e => e[2] === 'fall').length); assert(same(last(g.a), w.end), J(last(g.a)));
    assert(!g.a.other.some(e => e[0] === 'die' || e[0] === 'combo') && g.a.p.kills === 0, '不記戰績');
    return g.a.ev.filter(e => e[2] === 'fall').length + ' 個倒下，面板換了 ' + (g.a.panels.length - panels) + ' 次';
  });
  await testIf('六種玩法都走得到下一場，面板照對照表：站著不動、一直用技能、跑到院子去、另一位敲鐘／不動／中途離開', () => {
    const w = W.scenes.watch, out = [], done = (g, what) => { const sec = until(g, () => g.a.sy.sc !== 'watch', 330, what); assert(same(last(g.a), w.end) && g.a.p.dk === w.endAte, what + '：' + J(last(g.a))); out.push(what + ' ' + sec.toFixed(0)); };
    let g = open(1, 'watch'); g.a.idle = true; done(g, '不動');
    g = open(1, 'watch'); g.a.skills = true; done(g, '用技能'); assert(g.a.other.some(e => e[0] === 'hl') && g.a.other.some(e => e[0] === 'cs'), '技能沒有放出來');
    g = open(1, 'watch'); g.a.idle = true; const y = actor(g, w.counted[0]).p; goTo(g, g.a, y.x, y.y - 40, 60); g.a.idle = false; done(g, '去院子');
    g = open(2, 'watch'); done(g, '兩個人'); assert(g.b.ev.some(e => e[2] === 'sfx' && e[3] === 'bell'), '鐘沒有響');
    g = open(2, 'watch'); g.b.idle = true; done(g, '另一位不動');
    g = open(2, 'watch'); wait(g, 12); g.room.removePlayer(g.b.sock.id); g.v.pop(); done(g, '另一位離開');
    return out.join('、') + ' 秒';
  });
  await testIf('入夜開放的按鍵：攻擊、舉盾、兩個技能；另一位什麼都不能用，打不到任何人', () => {
    const g = open(2, 'watch'); assert(g.a.sy.al === (IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3) && g.a.sy.ar === 1, '開放的：' + g.a.sy.al);
    assert(!g.b.sy.al, '另一位：' + g.b.sy.al); wait(g, 10);
    for (const x of g.st.actors.values()) { assert(!g.st.canHurt(x.p, g.b.p), x.key); assert(!g.st.canHurt(g.b.p, x.p), '另一位會被打到'); }
    assert(!g.st.canHurt(g.a.p, g.b.p) && !g.st.canHurt(g.b.p, g.a.p), '兩位玩家');
    return '';
  });
  await testIf('深夜：躺下之後才換下一天；另一位那邊的事一直不做也不會卡住', () => {
    const g = open(1, 'late'); g.a.idle = true; assert(g.a.p.hl === W.level.late, ''); wait(g, 6); assert(g.a.sy.sc === 'late', '沒有躺下就過去了');
    assert(!g.a.sy.tk && !(g.a.sy.go || []).length, '沒有紙條、沒有箭頭'); g.a.idle = false; until(g, () => g.a.sy.sc !== 'late', 60, '躺下');
    assert(g.a.ev.some(e => e[2] === 'splinter') && g.a.ev.some(e => e[2] === 'sfx' && e[3] === 'bump') && g.a.ev.some(e => e[2] === 'sfx' && e[3] === 'snap'), '聲音');
    const h = open(2, 'late'); h.b.idle = true; const sec = until(h, () => h.a.sy.sc !== 'late', 260, '另一位不動');
    return sec.toFixed(0) + ' 秒';
  });

  await testIf('第一次夜裡：打再多，面板上的數字也不變、沒有升級；開放的按鍵和第三天一樣，兩個技能各提示一次；另一位待在屋子裡看不到這些', () => {
    const w = W.scenes.horn, g = open(1, 'horn'), L = g.a, n0 = L.panels.length; assert(L.sy.al === (IN.FIRE | IN.ALT | IN.SKILL | IN.SKILL3), '開放的：' + L.sy.al);
    until(g, () => L.sy.sc !== 'horn', 200, '打完'); const falls = L.ev.filter(e => e[2] === 'fall').length;
    assert(falls >= 8 && L.panels.length === n0 && same(last(L), w.end) && L.p.dk === w.endAte && L.p.kills === 0, falls + '、' + J(L.panels.slice(n0)));
    const tips = new Set(L.tasks.map(t => t[0][2]).filter(Boolean)); assert(tips.has('{q}'), '提示：' + Array.from(tips));
    const i = open(1, 'horn'); i.a.idle = true; const sec = until(i, () => i.a.sy.sc !== 'horn', 200, '不動'); assert(i.a.p.hp === i.a.p.maxHp, '生命少了');
    const h = start(2, 'horn'); until(h, () => h.a.sy.sc === 'pot', 200, '兩個人'); assert(!h.b.ev.some(e => e[2] === 'fall') && !h.b.other.some(e => e[0] === 'hit'), '另一位看到了');
    return falls + ' 個、不動 ' + sec.toFixed(0) + ' 秒';
  });
  await testIf('深夜自己走動：遠處的燈會先熄掉（走近的、屋子裡的不會），另一位聽得到腳步、把門閂上；沒有人閂的時候也聽得到；鍋蓋打得開', () => {
    const g = open(1, 'pot'); g.a.idle = true; assert(!g.a.sy.tk && !g.a.sy.al, J(g.a.sy.tk)); const lit = () => (g.a.sy.lo || []).slice(); assert(!lit().length, J(lit()));
    let near1 = Infinity; const seen = new Set(), walk = (x, y) => { goTo(g, g.a, x * T, y * T, 60); };
    const o = g.st.props.get('pot'); g.st.debug(g.a.p, { put: [o.x, o.y + 0.6] }); wait(g, 0.2); o.use(g.a.p); wait(g, 1.2); assert((g.a.sy.mk || []).some(m => m[0] === MARK.BROTH), '鍋子');
    g.st.debug(g.a.p, { put: [44, 19.6] }); for (const [x, y] of [[30, 20], [30, 29], [22.9, 30.5]]) { until(g, () => Math.hypot(g.a.p.x - x * T, g.a.p.y - y * T) < 14, 60, '走過去', () => { g.a.go(x * T, y * T); for (const i of lit()) if (!seen.has(i)) { seen.add(i); const l = g.st.map.lamps[i]; near1 = Math.min(near1, Math.hypot(l.x - g.a.p.x, l.y - g.a.p.y)); } }); }
    assert(seen.size >= 2 && near1 > 90, '熄了 ' + seen.size + ' 盞、最近 ' + near1); g.a.idle = false; until(g, () => g.a.sy.sc !== 'pot', 90, '躺下'); assert(g.a.ev.filter(e => e[2] === 'sfx' && e[3] === 'bolt').length === 1, '門閂');
    const h = open(2, 'pot'); until(h, () => h.a.sy.sc !== 'pot', 120, '兩個人'); assert(h.b.ev.filter(e => e[2] === 'sfx' && e[3] === 'tread').length >= 5 && !h.a.ev.some(e => e[2] === 'sfx' && e[3] === 'tread'), '腳步'); assert(h.a.ev.filter(e => e[2] === 'sfx' && e[3] === 'bolt').length === 1, '門閂響了幾次');
    const m = open(2, 'pot'); m.b.idle = true; until(m, () => m.a.sy.sc !== 'pot', 160, '另一位不動'); assert(m.a.ev.some(e => e[2] === 'sfx' && e[3] === 'bolt'), '門閂');
    return seen.size + ' 盞';
  });
  await testIf('一天比一天：呼吸、腳印、影子照天數變；選「溫和」的時候呼吸不會多一聲，也沒有站在盡頭的那一位', () => {
    const at = (sc, mode) => { const g = start(1, sc, { ending: [mode || 'full'] }); until(g, () => g.a.sy.sc === (sc === 'morning' ? 'chores' : sc) && !g.a.sy.lk, 60, sc); wait(g, 0.4); return g; };
    const a = at('morning').a.sy, b = at('post').a.sy, c = at('wall').a.sy, d = at('wall', 'mild').a.sy; assert(!a.br && !a.ft && !a.ns && !(a.nf || []).length, '第一天：' + J([a.br, a.ft, a.ns, a.nf]));
    assert(b.br[0] === 1 && b.ft[1] === 1 && b.nf.length && !b.ns, '第二天：' + J([b.br, b.ft, b.ns, b.nf])); assert(c.br[0] === 2 && c.ft[1] === 2 && c.ns, '第三天：' + J([c.br, c.ft, c.ns])); assert(c.br[1] === 1 && !d.br[1] && d.br[0] === 2, '呼吸：' + J([c.br, d.br]));
    const g = at('late'), h = at('late', 'mild'), k = W.quiet.mild[0]; assert(up(g, k) && !up(h, k), '盡頭');
    const q = g.st.body(k); g.a.idle = true; goTo(g, g.a, q.x - 3, q.y + 30, 60); wait(g, 3); assert(g.a.ev.some(e => e[2] === 'sfx' && e[3] === 'held') && up(g, k), '走近'); goTo(g, g.a, 14.5 * T, 38 * T, 30); wait(g, 6); assert(g.a.ev.some(e => e[2] === 'sfx' && e[3] === 'run'), '走開之後'); 
    return '';
  });

  // ================================================================== 第四天
  group('第四天');
  const lit = v => v.sy.op && v.sy.op[3] === 'list', D4 = W && W.fourth;
  // 走到名冊（一個一個找；each = 每一格）
  const roll = (seats, each) => { const g = open(seats, 'fourth'); g.a.name1 = null; until(g, () => lit(g.a), 200, '名冊', each); return g; };
  await testIf('白天：要找的照對照表，一樣一樣算；一開始沒有箭頭，很久沒找到新的才有；開門、關門只在走近的時候', () => {
    const g = open(1, 'fourth'), L = g.a, ids = () => Array.from(g.st.props.keys()).filter(k => /^clue:/.test(k)).map(k => k.slice(5)); L.idle = true;
    assert(same(ids().sort(), D4.clues.slice().sort()), ids().join()); wait(g, 30); assert(!(L.sy.go || []).length && !L.sy.al, '太早指路：' + J(L.sy.go)); wait(g, 20); assert((L.sy.go || []).length === 1, '很久了還沒有箭頭');
    let n = 0; for (const id of D4.clues) { const o = g.st.props.get('clue:' + id); g.st.debug(L.p, { put: [o.x, o.y] }); wait(g, 0.2); assert(!L.sy.lk, id); g.room.onUse(L.p); until(g, () => L.sy.tk[0][2].indexOf(++n && String(D4.clues.indexOf(id) + 1)) === 0, 8, id, () => { if (L.sy.dc) on(L); }); assert(!(L.sy.go || []).length || id === D4.clues[D4.clues.length - 1], id + ' 之後還有箭頭'); }
    until(g, () => (L.sy.go || []).length === 1 && L.sy.go[0][0] === actor(g, D4.who).p.id, 10, '去找他說'); assert(sfx4(L, 'run') > 6 && sfx4(L, 'bolt') >= 2, '腳步和門');
    return D4.clues.length + ' 樣';
  });
  await testIf('名冊：十五個名字照對照表；選別人就過去；選他自己：所有人停下來、安靜兩秒、一句話，再回到名冊，選幾次都一樣', () => {
    const g = roll(1), L = g.a, n = {}; L.sy.op[2].forEach(o => { n[o[0]] = (n[o[0]] || 0) + 1; assert(!o[1], '灰的'); }); assert(L.sy.op[2].length === 15 && Object.keys(D4.names).every(k => n[k] === D4.names[k]) && L.sy.op[2][0][0] === '盾衛', J(n));
    wait(g, 20); assert(lit(L), '沒選就過去了');
    for (let i = 0; i < 3; i++) {
      const q = L.sy.op[0], l = L.lines.length; g.st.onMessage(L.p, ['pick', q, 0]); let quiet = 0, moving = 0;
      until(g, () => lit(L) && L.sy.op[0] !== q, 20, '回到名冊', () => { if (!L.sy.hu) return; quiet++; for (const a of g.st.actors.values()) if (a.p.alive && a.only === 'lead' && (a.path || (a.pose && a.pose !== POSE.SIT))) moving++; assert(!L.sy.ln, '還在說話'); });
      assert(Math.abs(quiet / TICK - 2) < 0.2 && moving <= 60, '安靜 ' + quiet / TICK + ' 秒、還在動 ' + moving); assert(L.lines.length === l + 1 && L.lines[l][4] === say(D4.self), J(L.lines.slice(l)));
    }
    const out = []; for (const k of [1, 6, 14]) { const h = roll(1), l = h.a.lines.length; h.a.name1 = k; until(h, () => h.a.sy.sc === 'shut', 40, '第 ' + k + ' 個'); assert(h.a.lines[l][4] === say(D4.any) && h.a.lines.length === l + 1, J(h.a.lines.slice(l))); out.push(k); }
    return '選自己 3 次、別人 ' + out.length + ' 種';
  });
  await testIf('兩個人的時候：名冊、安靜、那幾句話另一位都收不到；另一位的事一直不做、中途離開也不會卡住', () => {
    const g = roll(2), M = g.b, l = M.lines.length, e = M.ev.length; g.st.onMessage(g.a.p, ['pick', g.a.sy.op[0], 0]);
    until(g, () => g.a.lines.some(q => q[4] === say(D4.self)), 10, '那句話', () => assert(!M.sy.hu && !M.sy.op, '另一位也看到了')); assert(!M.lines.slice(l).some(q => [say(D4.self), say(D4.any)].indexOf(q[4]) >= 0), J(M.lines.slice(l)));
    assert(M.docs.some(d => d[0] === 'slip4'), '紙條'); assert(!M.ev.slice(e).some(q => q[2] === 'trail'), '');
    const h = open(2, 'fourth'); h.b.idle = true; const sec = until(h, () => h.a.sy.sc === 'day3', 420, '另一位不動'); const out = [sec.toFixed(0)];
    for (const [at, t] of [['fourth', 9], ['fourth', 24], ['shut', 5], ['shut', 14], ['listen', 6], ['listen', 16]]) { const i = open(2, at); wait(i, t); if (i.a.sy.sc !== at) continue; i.room.removePlayer(i.b.sock.id); i.v.pop(); until(i, () => i.a.sy.sc === 'day3', 420, at + ' ' + t + ' 秒離開'); out.push(at + t); }
    return out.join('、') + ' 秒';
  });
  await testIf('傍晚、深夜：門一直關著；貼著門聽得到，之後就安靜了，走遠了才又有別的聲音；沒有紙條也沒有箭頭，回床上躺下才結束', () => {
    const near = g => { g.st.debug(g.a.p, { put: [46.6, 16.5] }); wait(g, 0.2); };
    let g = open(1, 'listen'), L = g.a; L.idle = true; assert(!L.sy.tk && !(L.sy.go || []).length && !L.sy.al, '紙條'); wait(g, 5); const n0 = sfx4(L, 'sob'); assert(n0 > 0 && !sfx4(L, 'drag'), '一開始：' + n0);
    near(g); g.room.onUse(L.p); until(g, () => L.sy.lk, 4, '貼著門'); until(g, () => !L.sy.lk, 20, '聽完'); const n1 = sfx4(L, 'sob'); assert(n1 > n0 && sfx4(L, 'held') > 0, '聽到'); wait(g, 12); assert(sfx4(L, 'sob') === n1 && !sfx4(L, 'drag'), '應該都安靜了');
    g.st.debug(L.p, { put: [30, 26] }); wait(g, 12); assert(sfx4(L, 'drag') >= 2 && sfx4(L, 'sob') === n1, '走遠了：' + sfx4(L, 'drag')); assert(L.sy.sc === 'listen' && !g.st.map.door('mess').open, '自己過去了'); L.idle = false; const d = sfx4(L, 'drag'); until(g, () => L.sy.sc === 'day3', 90, '躺下'); assert(sfx4(L, 'drag') > d + 1, '一直到最後');
    g = open(2, 'listen'); const M = g.b; until(g, () => M.sy.tk, 10, '另一位'); assert(!M.sy.al && !M.lines.length, ''); until(g, () => g.a.sy.sc === 'day3', 200, '兩個人'); assert(sfx4(M, 'drag') >= 2 && sfx4(g.a, 'drag') >= 2, '搬東西');
    g = open(1, 'shut'); until(g, () => g.a.sy.sc !== 'shut', 120, '傍晚', () => assert(!g.st.map.door('mess').open, '門開了')); assert(g.a.lines.length === 4 && sfx4(g.a, 'drag') > 0, g.a.lines.length + ' 句'); return '';
  });
  await testIf('只有先來的那位看得到的人：不管他走到哪裡都面向他', () => {
    let n = 0; for (const at of ['fourth', 'shut', 'listen', 'day3']) { const g = start(1, at); until(g, () => g.a.sy.sc === at && g.a.sy.bg && g.a.sy.bg[0] === 0, 30, at); g.a.idle = true; for (const [x, y] of [[30, 27], [36, 18]]) { if (at !== 'day3') g.st.debug(g.a.p, { put: [x, y] }); wait(g, 0.8); for (const a of g.st.actors.values()) if (a.p.alive && a.only === 'lead' && !a.path && !a.talk) { const w = Math.atan2(g.a.p.y - a.p.y, g.a.p.x - a.p.x); assert(Math.abs(Math.atan2(Math.sin(w - a.p.aim), Math.cos(w - a.p.aim))) < 0.15, at + ' ' + a.key); n++; } } }
    return n + ' 次';
  });

  // ================================================================== 第五天
  group('第五天');
  const some = v => Array.from(v.g.room.players.values()).filter(q => q.alive && v.g.st.visible(v.p, q));
  const sfx = (v, name) => v.ev.filter(e => e[2] === 'sfx' && e[3] === name).length, acts = (v, k) => v.ev.filter(e => e[2] === 'act' && e[4] === k && e[3] === v.p.id).length;
  await testIf('清晨：兩位玩家各自看到哪些人，照對照表；關著的門一直關著', () => {
    const w = W.scenes.day3, g = start(2, 'day3'); g.a.g = g.b.g = g; until(g, () => g.a.sy.sc === 'day3' && g.a.sy.bg && g.a.sy.bg[0] === 0, 20, '清晨'); wait(g, 0.5);
    const n = [some(g.b).length, some(g.a).length]; assert(n[0] === w.alive, '另一位看到 ' + n[0] + ' 個');
    const more = () => some(g.a).filter(q => q.sa && !g.st.visible(g.b.p, q)).map(q => q.sa.key).sort(); assert(same(more(), w.extra.slice().sort()), '多出來的：' + more());
    assert(g.a.ev.filter(e => e[2] === 'trail').length === 1 && g.b.ev.filter(e => e[2] === 'trail').length === 1, '雪地');
    const shut = at => W.shut[at].forEach(id => assert(!g.st.map.door(id).open, at + '：' + id + ' 開著')); shut('day3');
    until(g, () => g.a.sy.sc === 'knock' && !g.a.sy.lk, 40, '可以走動了'); assert(!more().length, '還有：' + more()); shut('knock');
    until(g, () => g.a.sy.sc === 'gate', 90, '傍晚'); wait(g, 0.2); shut('gate');
    until(g, () => ended(g.a), 300, '演完', () => { for (const id of ['store']) assert(!g.st.map.door(id).open, id + ' 開了'); });
    return n.join(' 個、') + ' 個';
  });
  await testIf('上午：兩位玩家同時各自看到的字照對照表；另一位一直不做事也只會多等一下', () => {
    const g = open(2, 'knock'); let at = 0, seen = new Set(); const mine = say(W.whisper.lead), theirs = W.whisper.mate.map(say);
    until(g, () => g.a.sy.sc === 'gate', 90, '傍晚', () => { const p = g.a.sy.ln, q = g.b.sy.ln; if (q && theirs.indexOf(q[4]) >= 0) { seen.add(q[4]); assert(p && p[4] === mine, '先來的那位這時候看到：' + J(p)); at++; } if (p && theirs.indexOf(p[4]) >= 0) assert(false, '先來的那位聽到了 ' + p[4]); });
    assert(seen.size === theirs.length && at > 0, '另一位聽到 ' + seen.size + ' 句');
    assert(g.b.tasks.length >= 3, '另一位的任務紙條：' + J(g.b.tasks));
    const h = open(2, 'knock'); h.b.idle = true; h.b.skip = false; const sec = until(h, () => h.a.sy.sc === 'gate', 120, '另一位不動');
    return sec.toFixed(0) + ' 秒';
  });
  await testIf('傍晚：門的聲音和動作一次對一次，次數照對照表；另一位做的事只會讓它晚一點；一直不動也走得下去', () => {
    const w = W.scenes.gate, out = [], rams = (g, what) => { until(g, () => g.st.map.door('mess').open, 150, what); const n = sfx(g.a, 'ram'); assert(n === acts(g.a, ACT.SHOVE), what + '：聲音 ' + n + ' 次、動作 ' + acts(g.a, ACT.SHOVE) + ' 次'); assert(n >= w.ram[0] && n <= w.ram[1], what + '：' + n + ' 下'); assert(g.a.p.hp === g.a.p.maxHp, what + '：生命 ' + g.a.p.hp); out.push(what + ' ' + n); return n; };
    let g = open(1, 'gate'); assert(rams(g, '一個人') === w.ram[0], '一個人的次數'); assert(!g.st.map.door('block').open, '門後');
    g = open(1, 'gate'); g.a.idle = true; rams(g, '不動');
    g = open(2, 'gate'); const n = rams(g, '兩個人'); assert(n > w.ram[0], '次數沒有變多'); assert(sfx(g.b, 'ram') === n, '另一位聽到 ' + sfx(g.b, 'ram') + ' 次');
    g = open(2, 'gate'); g.b.idle = true; assert(rams(g, '另一位不動') === w.ram[0], '另一位不動的次數');
    return out.join('、') + ' 下';
  });
  await testIf('傍晚：數字什麼時候變、一起變的有哪些、順序、升級的時間，都照對照表；生命什麼時候會少也照對照表，不會低於 1', () => {
    const w = W.scenes.gate, g = open(1, 'gate'); g.a.g = g; const L = g.a, key = id => { const a = Array.from(g.st.actors.values()).find(q => q.p.id === id); return a && a.key; };
    const side = Object.keys(DEF.cast).filter(k => w.extra.indexOf(k) >= 0 && up(g, k)); assert(side.length === w.side && side.every(k => g.st.visible(L.p, actor(g, k).p)), '身邊 ' + side.length + ' 個');
    const order = [], base = w.opened; let hp = L.p.hp, seen = 0, low = 0;
    until(g, () => ended(L), 400, '演完', () => {
      for (const k of w.counted) if (g.st.map.door('mess').open && order.indexOf(k) < 0 && !up(g, k)) { order.push(k); assert(!up(g, w.pairs[k]), k + '：' + w.pairs[k] + ' 沒有跟著變'); }
      for (const k of w.counted) if (order.indexOf(k) < 0) assert(up(g, w.pairs[k]), w.pairs[k] + ' 太早了');
      if (L.sy.pn && !L.sy.pn[0]) assert(same(pn(L), w.panel), '門還沒開：' + J(pn(L)));
      if (L.sy.pn && L.sy.pn[0]) { const ate = L.sy.pn[3] - base[3], kill = +L.sy.pn[2].slice(3) - +base[2].slice(3); assert(ate === kill && ate <= order.length && ate >= order.length - 2, '倒下 ' + order.length + '、數字 ' + kill + '／' + ate); assert((L.p.hl >= w.endLevel) === (L.p.dk >= w.levelAt), '第 ' + L.p.hl + ' 級、' + L.p.dk); }
      const hits = L.other.slice(seen).filter(e => e[0] === 'hit' && e[1] === L.p.id); seen = L.other.length;
      if (L.p.hp < hp) { low += hp - L.p.hp; assert(hits.some(e => w.counted.indexOf(key(e[2])) >= 0), '生命少了 ' + (hp - L.p.hp) + '，打到他的是 ' + hits.map(e => key(e[2]))); } hp = L.p.hp; assert(hp >= 1, '生命 ' + hp);
    });
    assert(order.length === w.counted.length && order[order.length - 1] === w.lastOne, order.join()); assert(same(last(L), w.end), J(last(L)));
    assert(L.ev.filter(e => e[2] === 'grow').length === 1 && L.p.kills === 0 && !L.other.some(e => e[0] === 'die'), '升級、戰績');
    return order.length + ' 個，生命一共少了 ' + low;
  });
  await testIf('門開的那一刻：完全沒有聲音，面板換成新的一版、自己的樣子也換了，過幾秒才又有聲音；另一位那邊照常', () => {
    const w = W.scenes.gate, g = open(2, 'gate'), L = g.a, M = g.b; until(g, () => g.st.map.door('mess').open, 150, '門開'); tick(g); assert(L.sy.hu === 1 && !M.sy.hu, '聲音'); until(g, () => L.sy.pn[0], 2, '換面板', () => assert(L.sy.hu, '聲音')); const v0 = L.panels[L.panels.length - 2].pn[4]; tick(g);
    assert(L.sy.hu === 1 && !M.sy.hu && same(pn(L), w.opened) && L.sy.pn[4] === v0 + 1, J([L.sy.hu, M.sy.hu, L.sy.pn])); assert(faceOf(L, L.p) === ALL.turnedInto, faceOf(L, L.p)); assert(L.panels.slice(0, -1).every(q => q.pn[0] === ''), '太早換了');
    const t = until(g, () => !L.sy.hu, 10, '又有聲音'); assert(t > 2.5 && t < 6, t + ' 秒'); assert(!L.ev.some(e => e[2] === 'sfx' && e[3] === 'smash') && M.ev.some(e => e[2] === 'sfx' && e[3] === 'smash'), '那一聲'); return t.toFixed(1) + ' 秒';
  });
  await testIf('傍晚的最後一段：兩位玩家各自能做什麼、面板最後的樣子，照對照表', () => {
    const w = W.scenes.gate, k = w.lastOne, g = open(1, 'gate'); until(g, () => g.st.map.door('block').open && !g.a.sy.lk && actor(g, k).foe, 260, '最後一位'); g.a.idle = true;
    const a = actor(g, k), id = a.p.id; assert(!a.item && !a.ai, '手上：' + a.item); assert((g.a.ro || []).some(r => r[0] === id && CH.at(r[6]).id === w.faces.lead), '樣子');
    g.st.debug(g.a.p, { put: [a.p.x / T - 2, a.p.y / T] }); const x = a.p.x, y = a.p.y; wait(g, 1.6); assert(Math.hypot(a.p.x - x, a.p.y - y) > 14, '沒有動');
    g.a.idle = false; until(g, () => ended(g.a), 200, '演完'); assert(!g.a.other.some(e => (e[0] === 'sw' && e[1] === id) || (e[0] === 'hit' && e[2] === id)), '不應該有的動作');
    const h = open(2, 'gate'), M = h.b; let hurt = 0;
    until(h, () => ended(h.a) && ended(M), 400, '兩個人演完', () => { const n = h.st.mem.night; if (!n.last) { assert(!h.st.canHurt(h.a.p, M.p) && M.p.hp === M.p.maxHp, '太早了'); } else if (M.p.hp < M.p.maxHp) hurt++; if (M.sy.al) assert(false, '另一位可以攻擊'); });
    assert(hurt && !M.p.alive && M.p.hp === 0, '另一位：' + [hurt, M.p.alive, M.p.hp]); const f = M.panels[M.panels.length - 1].pn; assert(f[5] === W.mateEnd && same(f.slice(0, 4), W.matePanel.gate), J(f));
    assert(same(last(h.a), w.end) && !M.other.some(e => (e[0] === 'sw' || e[0] === 'hit') && (e[1] === M.p.id && e[0] === 'sw' || e[2] === M.p.id)), J(last(h.a)));
    return '';
  });
  await testIf('傍晚的各種玩法都走得到結束，面板和最後一位都照對照表', () => {
    const w = W.scenes.gate, out = [];
    const play = (what, seats, each, sec) => {
      const g = open(seats, 'gate'), fell = []; let t = 0;
      const s = until(g, () => ended(g.a), sec || 400, what, () => { t += 1 / TICK; const n = g.st.mem.night; each(g, n, t); if (n.open) for (const k of w.counted) { const q = g.st.body(k); if (fell.indexOf(k) < 0 && (!q || !q.alive)) fell.push(k); } });
      assert(same(last(g.a), w.end) && fell.length === w.counted.length && fell[fell.length - 1] === w.lastOne, what + '：' + J(last(g.a)) + fell.join()); out.push(what + ' ' + s.toFixed(0));
    };
    play('一直用技能', 1, g => { g.a.skills = true; });
    play('後半不動', 1, (g, n) => { g.a.idle = n.open; });
    play('跑到院子去', 1, (g, n) => { g.a.idle = n.open && !n.last; if (g.a.idle && !g.a.sy.lk) g.a.go(30 * T, 26 * T); });
    play('最後不動', 1, (g, n) => { g.a.idle = n.last; });
    play('另一位不動', 2, g => { g.b.idle = true; });
    for (const at of [6, 22, 33, 41]) play('另一位第 ' + at + ' 秒離開', 2, (g, n, t) => { if (t > at && g.v.length > 1) { g.room.removePlayer(g.b.sock.id); g.v.pop(); } });
    return out.join('、') + ' 秒';
  });
  await testIf('這一天的最後：安靜下來、坐好、說完最後一句，接著就是夜裡那一場', () => {
    const g = open(2, 'gate'); let sat = 0; g.a.skills = true;
    until(g, () => ended(g.a) && ended(g.b), 400, '演完', () => { if (g.a.sy.sc === 'gate' && g.a.p.sy.pose === ALL.bowl.pose) { sat++; assert(g.a.sy.hu, '聲音'); } });
    assert(sat > TICK * 2 && g.a.sy.sc === 'bowl' && !g.a.sy.nd, sat + '、' + g.a.sy.sc); assert(g.a.lines[g.a.lines.length - 1][4] === say('after0'), J(g.a.lines[g.a.lines.length - 1]));
    return (sat / TICK).toFixed(1) + ' 秒';
  });
  finish();
})().catch((e) => { console.error(e); process.exit(1); });
