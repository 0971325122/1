/*
 * PIXEL ARENA V0.35 - 思維顯示（PA.Thoughts）：選一個夢魘，即時看他在想什麼
 *
 * 只有單機加 &test（/?solo&test）的時候才有：對戰程式就在這個網頁裡跑，直接讀得到電腦的大腦。連線版的瀏覽器收不到這些東西，也沒有這個面板。
 * 畫面左邊一個「思維」按鈕，點開之後：選哪一個夢魘 → 思維鏈（六步）→ 之前的決定（點一下可以回頭看）→ 收發的訊息 → 分工與對手的修正。
 * 分工那一塊（V0.49）：這場誰負責什麼（mind.tm.job，server/mind-role.js）、正在用的戰術、為什麼選它。
 * 「暫停」讓對戰停住，可以慢慢看。
 *
 * 這裡不算任何東西，只把大腦記下來的代號和數字換成文字（shared/lines.js）：
 *   mind.ch.log   思維鏈的記錄（格式在 server/mind-chain.js 開頭）      mind.ch.fix   跟每個對手交手之後的修正
 *   mind.tm.play、plays   正在做的戰術、最近做過的（server/mind-play.js）    mind.tm.alert   隊友或自己喊過、還算數的警告（server/mind-call.js）
 *   mind.tm.log   收發的訊息（server/mind-talk.js 的 note）              mind.tm       集火、分工、答應過的事
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {}, doc = document, el = null, open = false, pick = 0, pinned = 0, sigs = {}, nextAt = 0, seen = false, errSeen = false;
  var EVERY = 0.2, KEEP = 'pa-thoughts';

  function L() { return PA.LINES; }
  function h(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function crew() { var s = PA.SOLO && PA.SOLO.server; return s && s.room ? s.crew.filter(function (b) { return b && b.mind && b.mind.ch; }) : []; }
  function allowed() { var N = PA.Net; return !!(PA.SOLO && N && N.joined && N.testChars && !(PA.Story && PA.Story.on)); }
  function clock(sec) { return (sec < 10 ? sec.toFixed(1) : Math.round(sec)) + ' 秒前'; }

  function build() {
    var root = h('div', 'panel'), head = h('div', 'th-head'), t;
    root.id = 'thoughts';
    el = { root: root, tab: h('button', 'th-tab', '思維'), body: h('div', 'th-body'), who: h('div', 'th-who'), now: h('div', 'th-now'), past: h('div', 'th-past'), mail: h('div', 'th-mail'), job: h('div', 'th-job'), play: h('div', 'th-play'), more: h('div', 'th-more'), hold: h('button', 'th-hold', '暫停') };
    el.tab.type = el.hold.type = 'button'; el.tab.title = '看電腦在想什麼（單機加 &test 才有）';
    t = h('b', '', '思維顯示'); head.appendChild(t); head.appendChild(el.hold); var x = h('button', 'th-x', '✕'); x.type = 'button'; head.appendChild(x);
    el.body.appendChild(head); el.body.appendChild(el.who); var s = h('div', 'th-scroll'); [el.now, el.job, el.play, el.past, el.mail, el.more].forEach(function (e) { s.appendChild(e); }); el.body.appendChild(s);
    root.appendChild(el.tab); root.appendChild(el.body);
    el.tab.addEventListener('click', function () { toggle(true); }); x.addEventListener('click', function () { toggle(false); });
    el.hold.addEventListener('click', function () { if (PA.SOLO) { PA.SOLO.hold = !PA.SOLO.hold; paintHold(); } });
    // 點面板不要變成開槍、換武器、拖搖桿
    ['mousedown', 'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'pointerdown'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true }); });
    var st = doc.getElementById('stage'); (st || doc.body).appendChild(root);
    try { open = window.localStorage.getItem(KEEP) === '1'; } catch (e) { /* 無痕模式之類 */ }
  }
  function toggle(v) { open = v; if (!v && PA.SOLO) PA.SOLO.hold = false; paintHold(); sigs = {}; nextAt = 0; try { window.localStorage.setItem(KEEP, v ? '1' : '0'); } catch (e) { /* 不保存 */ } layout(); }
  function paintHold() { var on = !!(PA.SOLO && PA.SOLO.hold); el.hold.textContent = on ? '繼續' : '暫停'; el.hold.classList.toggle('on', on); }
  // 放在左邊、生命面板讓出來的地方：電腦在它上面（高度照剩下的空間），手機在它下面
  function layout() {
    el.root.classList.toggle('open', open); var hp = doc.getElementById('hud-hp'), st = doc.getElementById('stage'); if (!hp || !st || !hp.getBoundingClientRect) return;
    var touch = doc.body.classList.contains('touch'), r = hp.getBoundingClientRect(), H = window.innerHeight || 700, s = el.root.style, key; if (!r.height) return;
    var top = touch ? r.bottom + 5 : el.root.offsetTop, max = touch ? H - top - 6 : r.top - top - 6; key = Math.round(top) + ',' + Math.round(max); if (sigs.at === key) return; sigs.at = key;
    s.top = touch ? Math.round(open ? Math.min(top, H * 0.42) : top) + 'px' : ''; s.maxHeight = Math.max(150, Math.round(open && touch ? H * 0.56 : max)) + 'px';
  }
  // 內容有變才重畫那一塊
  function paint(key, box, sig, make) { if (sigs[key] === sig) return; sigs[key] = sig; box.textContent = ''; make(box); }

  // ------------------------------------------------------------------ 代號 → 文字
  function names(M) {
    var r = M.look.roster, me = M.look.id;
    return {
      me: me,
      n: function (id) { var q = r[id], s = q ? String(q.name || '').replace(/^電腦·/, '') : ''; return id === me ? '自己' : s ? s + (q.c ? '（' + q.c.name + '）' : '') : q && q.c ? q.c.name : '某人'; },      // 喪屍、小怪沒有名字
      k: function (id, uid) { var c = id === me ? M.look.me.c : r[id] && r[id].c, k = PA.CHARACTERS.skillByUid(c, uid); return k ? k.name : '那一招'; }
    };
  }
  function word(T, a, W) { var f = T[a[0]]; return typeof f === 'function' ? f(a, W.n, W.k) : f || a[0]; }
  function step(box, no, title) { var d = h('div', 'th-step'); d.appendChild(h('i', '', String(no))); d.appendChild(h('span', 'th-t', title)); box.appendChild(d); return d; }
  function list(d, a) { d.appendChild(h('span', 'th-v', a.length ? a.join('　') : '—')); }
  function bar(v, cls) { var b = h('span', 'th-bar ' + cls), i = h('i'); i.style.width = Math.max(2, Math.min(100, v)) + '%'; b.appendChild(i); b.appendChild(h('em', '', String(v))); return b; }

  function chain(box, rec, W, now) {
    var X = L(), d, i, o, r;
    d = h('div', 'th-title'); d.appendChild(h('b', '', X.PLAN[rec.pick] || rec.pick)); d.appendChild(h('span', '', (rec.who ? '對手：' + W.n(rec.who) + '　' : '') + clock(Math.max(0, now - rec.t)))); box.appendChild(d);
    box.appendChild(h('div', 'th-trig', '為什麼重想：' + (X.TRIG[rec.trig] || rec.trig)));
    list(step(box, 1, '看到'), rec.saw.map(function (a) { return word(X.SEE, a, W); }));
    list(step(box, 2, '推測'), rec.guess.map(function (a) { return word(X.THINK, a, W); }));
    d = step(box, 3, '有哪些選擇'); d.appendChild(h('i', '', '4')); d.appendChild(h('span', 'th-t', '各自的利害')); d.appendChild(h('span', 'th-key', '好處／風險（％）'));
    var t = h('div', 'th-opts'); box.appendChild(t);
    for (i = 0; i < rec.opts.length; i++) {
      o = rec.opts[i]; r = h('div', 'th-opt' + (o.id === rec.pick ? ' on' : '')); r.appendChild(h('b', '', X.PLAN[o.id] || o.id)); r.appendChild(bar(o.gain, 'g')); r.appendChild(bar(o.risk, 'r'));
      r.appendChild(h('span', 'th-why', (o.why || []).map(function (w) { return X.FOR[w] || w; }).join('、'))); t.appendChild(r);
    }
    d = step(box, 5, '決定'); d.appendChild(h('span', 'th-v', '「' + (X.PLAN[rec.pick] || rec.pick) + '」' + (rec.keep ? '（沒有新情況，照原本的）' : rec.close ? '（差不多，選有退路的）' : '')));
    if (rec.flip.length) box.appendChild(h('div', 'th-sub', '改變主意的條件：' + rec.flip.map(function (a) { return word(X.FLIP, a, W); }).join('；')));
    d = step(box, 6, '事後檢查'); d.appendChild(h('span', 'th-v', rec.after ? afterText(rec, W) : '還在進行'));
  }
  function afterText(rec, W) { var a = rec.after, s = (L().AFTER[a.how] || a.how) + '（' + a.t + ' 秒'; if (a.gave || a.took) s += '，打掉他 ' + (a.gave || 0) + '、挨了 ' + (a.took || 0); s += '）'; if (rec.who && a.fix && Math.abs(a.fix - 1) > 0.02) s += '　對他的判斷 ×' + a.fix; return s; }

  function mailRow(m, W) {
    var X = L(), K = X.KINDS[m.k], d = h('div', 'th-msg ' + m.dir), t = '「' + X.text(m.k, m.sure, m.why, '', m.num) + '」';
    d.appendChild(h('i', '', m.dir === 'out' ? '說' : '聽')); d.appendChild(h('span', '', m.dir === 'out' ? '自己' : W.n(m.from))); d.appendChild(h('b', '', t));
    if (K && K.guess) d.appendChild(h('span', 'dim', m.sure ? '看到的' : '猜的'));
    if (m.who && K && K.id !== 'ok' && K.id !== 'no') d.appendChild(h('span', 'dim', (K.id === 'go' || K.id === 'rear' ? '給 ' : '') + W.n(m.who)));
    if (m.uid >= 0 && (m.who || K.id === 'ready')) d.appendChild(h('span', 'dim', '：' + W.k(K && (K.id === 'ult' || K.id === 'ready') ? (m.dir === 'out' ? W.me : m.from) : m.who, m.uid)));
    if (K && K.id === 'focus' && (m.cc || m.tank || m.save)) d.appendChild(h('span', 'dim', '　先控制 ' + (m.cc ? W.n(m.cc) : '—') + '、站前面 ' + (m.tank ? W.n(m.tank) : '—') + '、留著救人 ' + (m.save ? W.n(m.save) : '—')));
    if (m.dir === 'in' && m.yes !== undefined) d.appendChild(h('em', m.yes ? 'y' : 'n', m.yes ? '照做' : '不照做' + (m.no ? '：' + X.WHY[m.no] : '')));
    return d;
  }

  // ---- 戰術與警告（V0.38）----
  var STEP = { ask: '等大家回答', set: '等大家到位', count: '倒數', go: '執行中' }, HOW = { win: '成功', done: '做完了，沒有效果', part: '沒做完', miss: '第一招沒中，喊停', drop: '還沒開始就取消' };
  function warns(T, now) { var o = [], k, id; for (k in T.alert) for (id in T.alert[k]) if (T.alert[k][id].till > now && L().CODE[k]) o.push([k, +id]); return o; }
  function playSig(T, now) { var p = T.play; return (p ? [p.id, p.st, p.by, p.key, p.ok ? 1 : 0, Object.keys(p.yes).length].join() : '') + '|' + T.plays.map(function (q) { return q.id + Math.round(q.t * 10); }).join() + '|' + warns(T, now).join(';') + '|' + Object.keys(T.fails).map(function (k) { return k + T.fails[k].n; }).join() + '|' + (T.spare && T.spare.until > now ? T.spare.who : ''); }
  function plays(box, T, W, now) {
    var X = L(), p = T.play, P = function (id) { return (X.PLAYS[X.PLAY[id]] || {}).name || id; }, a, i, q, f;
    box.appendChild(h('div', 'th-h', '戰術'));
    if (!p) box.appendChild(h('div', 'dim', '現在沒有。'));
    else {
      box.appendChild(h('div', 'th-v', '「' + P(p.id) + '」　' + STEP[p.st] + (p.who ? '　目標：' + W.n(p.who) : '') + '　' + (p.by === W.me ? '自己喊的' : W.n(p.by) + '喊的') + '（估計好處 ' + p.v + '）'));
      a = [['a', p.a], ['b', p.b], ['c', p.c]].filter(function (r) { return r[1]; }).map(function (r) { return W.n(r[1]) + (p.yes[r[1]] !== undefined ? (p.yes[r[1]] > 0.35 ? '：差 ' + Math.ceil(p.yes[r[1]]) + ' 秒' : '：可以') : ''); }); box.appendChild(h('div', 'th-sub', '位置：' + a.join('、') + (p.role ? '' : '（我沒有分到位置，跟著打）') + (p.st === 'go' ? '；第一招：' + (p.key > 0 ? '中了' : '還不知道') + (p.ok ? '；做完了，看有沒有效果' : '') : '')));
    }
    for (i = T.plays.length - 1; i >= Math.max(0, T.plays.length - 4); i--) { q = T.plays[i]; f = h('div', 'th-sub', P(q.id) + (q.who ? '（' + W.n(q.who) + '）' : '') + '：' + HOW[q.how]); box.appendChild(f); }
    a = Object.keys(T.fails).filter(function (k) { return T.fails[k].n >= 2 || (T.seen && T.seen[k] >= 2); }); if (a.length) box.appendChild(h('div', 'dim', '失敗過、或被看穿兩次以上，先少用：' + a.map(P).join('、')));
    a = warns(T, now).map(function (r) { return '「' + X.KINDS[X.CODE[r[0]]].saw + '」' + (r[1] ? '（' + W.n(r[1]) + '）' : ''); }); if (T.spare && T.spare.until > now) a.push('把 ' + W.n(T.spare.who) + ' 留給 ' + W.n(T.spare.by));
    if (a.length) box.appendChild(h('div', 'th-v', '記著的呼叫：' + a.join('、')));
  }

  // ---- 分工（V0.49，server/mind-role.js）----
  var JOB = [['chief', '指揮'], ['open', '開戰'], ['front', '承傷'], ['lead', '輸出'], ['cc', '接控制'], ['back', '看後面'], ['rear', '斷後'], ['last', '收尾'], ['guard', '保護']];
  var STYLE = { run: '沒有坦克：打帶跑', pick: '沒有控場：先抓落單的', early: '沒有輔助：早一點撤', trade: '沒有主攻手：用控制和突擊慢慢換', safe: '領先又快結束了：守住，不追人' };
  function jobSig(T) { var J = T.job; return J ? [J.open, J.front, J.lead, J.cc.join('.'), J.back, J.rear, J.last, J.fill, J.chief, J.guard, J.vip, J.star, T.sneak ? T.sneak.who : 0].join() + JSON.stringify(J.style) + T.crewL.map(function (o) { return o.id + o.main + o.card + o.name + o.alive; }).join() + '|' + (T.play ? T.play.id + T.play.st : '') : ''; }
  // 認得出角色的對手各是哪一種定位；真人一樣寫成「玩家・…」（只是標出來，不會因為是真人就先打他）
  function rivals(M) { var R = PA.ROLES, l = []; M.foes.forEach(function (f) { if (f.t && f.t.c && !f.t.npc && f.t.alive) l.push([f.id, R.label(M.kindOf(f.t).main, M.human(f.id))]); }); return l.slice(0, 8); }
  function jobs(box, T, W, M) {
    var J = T.job, R = PA.ROLES, X = L(), p = T.play, me = null, a, k;
    box.appendChild(h('div', 'th-h', '這場的分工')); if (!J || T.crewL.length < 2) { box.appendChild(h('div', 'dim', J ? '身邊沒有認得出角色的隊友，不用分。' : '還沒分。')); return; }
    T.crewL.forEach(function (o) { if (o.me) me = o; });
    a = JOB.map(function (r) {
      var v = J[r[0]], s = r[0] === 'cc' ? v.map(W.n).join(' → ') : v ? W.n(v) : ''; if (!s) s = r[0] === 'open' ? '控制還沒好，先不主動開' : r[0] === 'last' ? '誰快誰收' : r[0] === 'front' ? '沒有人，不正面站' : r[0] === 'guard' ? '' : '—';
      if (r[0] === 'guard' && s) s += '留在' + W.n(J.vip) + '身邊';
      return s ? r[1] + '：' + s + (r[0] === 'front' && J.fill ? '（補位）' : r[0] === 'chief' && J.acting ? '（暫代）' : '') : '';
    }).filter(Boolean); if (J.staff) a.push('參謀：' + W.n(J.staff)); if (J.star) a.push('圍著' + W.n(J.star) + '打（超級戰士）');
    if (me) box.appendChild(h('div', 'th-v', '我是' + R.MAIN[me.main].name + (me.name ? '（' + me.name + '）' : '') + (me.tags.length ? '：' + me.tags.join('・') : '')));
    box.appendChild(h('div', 'th-v', a.join('；')));
    // 全隊的定位。真人寫成「玩家・坦克」；打法和角色的定位差很多的時候，寫他現在實際像哪一種
    box.appendChild(h('div', 'th-sub', '隊伍：' + T.crewL.map(function (o) { return W.n(o.id) + ' ' + R.label(o.card, o.man) + (o.main !== o.card ? '（打法像' + R.MAIN[o.main].name + '）' : o.name ? '（' + o.name + '）' : '') + (o.alive ? '' : '，倒下了'); }).join('、')));
    a = rivals(M); if (a.length) box.appendChild(h('div', 'th-sub', '對手：' + a.map(function (q) { return W.n(q[0]) + ' ' + q[1]; }).join('、')));
    a = []; for (k in STYLE) if (J.style[k]) a.push(STYLE[k]); if (T.sneak) a.push('有人在後面：' + W.n(T.sneak.who)); if (a.length) box.appendChild(h('div', 'th-sub', a.join('；')));
    box.appendChild(h('div', 'th-v', '正在用的戰術：' + (p ? '「' + ((X.PLAYS[X.PLAY[p.id]] || {}).name || p.id) + '」' : '沒有，各自照定位打')));
    if (p) box.appendChild(h('div', 'th-sub', '為什麼選它：' + p.D.how + '。' + (p.odds ? '成功的機會約 ' + p.odds[0] + '%，做成了值 ' + p.odds[1] + '，沒成賠 ' + p.odds[2] : p.man ? W.n(p.by) + '先動手了，直接接上' : '估計好處 ' + p.v) + (T.seen && T.seen[p.id] ? '，這場被看穿過 ' + T.seen[p.id] + ' 次' : '') + (T.fails[p.id] && T.fails[p.id].n ? '，這場失敗過 ' + T.fails[p.id].n + ' 次' : '')));
  }

  // ------------------------------------------------------------------ 每 0.2 秒
  function refresh() {
    var C = crew(), N = PA.Net, my = N.roster[N.myId], X = L(), b, i;
    if (!C.length) { pick = 0; paint('who', el.who, 'none', function (box) { box.appendChild(h('div', 'dim', '這一場沒有夢魘。回大廳把難度選成「夢魘」再進場。')); }); ['now', 'job', 'play', 'past', 'mail', 'more'].forEach(function (k) { paint(k, el[k], '', function () {}); }); return; }
    b = C.filter(function (q) { return q.p.id === pick; })[0]; if (!b) { b = C[0]; pick = b.p.id; pinned = 0; }
    paint('who', el.who, C.map(function (q) { var r = N.roster[q.p.id]; return q.p.id + (q.p.alive ? 'a' : 'd') + q.p.chr.id + (r ? r.team : ''); }).join() + '|' + pick, function (box) {
      C.forEach(function (q) {
        var r = N.roster[q.p.id], mate = N.mode.coop || (my && r && r.team !== undefined && r.team === my.team), a = h('button', 'th-chip' + (q.p.id === pick ? ' on' : '') + (q.p.alive ? '' : ' dead') + (mate ? ' mate' : ''));
        a.type = 'button'; a.appendChild(h('b', '', q.p.chr.name)); a.appendChild(h('span', '', q.p.name.replace(/^電腦·/, '') + (N.mode.coop || N.mode.teams ? (mate ? '・隊友' : '・對手') : '')));
        a.addEventListener('click', function () { pick = q.p.id; pinned = 0; sigs = {}; nextAt = 0; }); box.appendChild(a);
      });
    });
    var M = b.mind, W = names(M), log = M.ch.log, now = M.look.now, rec = null, T = M.tm;
    if (pinned) rec = log.filter(function (q) { return q.n === pinned; })[0] || null; if (!rec) { pinned = 0; rec = log[log.length - 1]; }
    paint('now', el.now, rec ? pinned + '|' + rec.n + '|' + rec.pick + '|' + (rec.after ? 1 : 0) + '|' + Math.floor((now - rec.t) * (now - rec.t < 10 ? 2 : 1)) : '', function (box) {
      if (!rec) { box.appendChild(h('div', 'dim', '還沒開始想。')); return; }
      if (pinned) { var k = h('button', 'th-back', '← 回到現在'); k.type = 'button'; k.addEventListener('click', function () { pinned = 0; nextAt = 0; }); box.appendChild(k); }
      chain(box, rec, W, now);
    });
    paint('job', el.job, T.on ? jobSig(T) + rivals(M).join() : 'off', function (box) { if (T.on) jobs(box, T, W, M); });
    paint('play', el.play, T.on ? playSig(T, now) : 'off', function (box) { if (T.on) plays(box, T, W, now); });
    paint('past', el.past, log.map(function (q) { return q.n + q.pick + (q.after ? q.after.how : ''); }).join() + pinned, function (box) {
      box.appendChild(h('div', 'th-h', '之前的決定（點一下回頭看）'));
      for (i = log.length - 2; i >= Math.max(0, log.length - 9); i--) (function (q) {
        var r = h('button', 'th-row' + (q.n === pinned ? ' on' : '')); r.type = 'button'; r.appendChild(h('b', '', X.PLAN[q.pick] || q.pick)); r.appendChild(h('span', 'dim', (q.who ? W.n(q.who) + '　' : '') + (X.TRIG[q.trig] || q.trig))); r.appendChild(h('em', '', q.after ? X.AFTER[q.after.how] || q.after.how : ''));
        r.addEventListener('click', function () { pinned = q.n; nextAt = 0; }); box.appendChild(r);
      })(log[i]);
      if (log.length < 2) box.appendChild(h('div', 'dim', '還沒有。'));
    });
    paint('mail', el.mail, T.on ? T.log.length + '|' + (T.log.length ? T.log[T.log.length - 1].t + T.log[T.log.length - 1].dir + T.log[T.log.length - 1].k + T.log[T.log.length - 1].from : '') : 'off', function (box) {
      box.appendChild(h('div', 'th-h', '收發的訊息')); if (!T.on) { box.appendChild(h('div', 'dim', '這個模式沒有隊友，不能私下傳訊息。')); return; }
      for (i = T.log.length - 1; i >= Math.max(0, T.log.length - 9); i--) box.appendChild(mailRow(T.log[i], W)); if (!T.log.length) box.appendChild(h('div', 'dim', '還沒有。'));
    });
    var F = T.focus, D = T.duty, V = T.cover, fix = Object.keys(M.ch.fix).filter(function (id) { return Math.abs(M.ch.fix[id]) > 0.03 && M.look.roster[id]; }), role = { cc: '先控制', tank: '站前面承受傷害', save: '留著救人' }[T.role] || '';
    paint('more', el.more, [F && F.who, T.role, D && D.who, V && V.who, fix.map(function (id) { return id + ':' + M.ch.fix[id].toFixed(2); })].join('|'), function (box) {
      if (T.on) {
        box.appendChild(h('div', 'th-h', '集火')); var a = [];
        a.push(F ? '集火 ' + W.n(F.who) + '（' + (F.by === M.look.id ? '自己喊的' : W.n(F.by) + '喊的') + '）' + (role ? '，我負責' + role : '') : '現在沒有說好一起打誰'); if (D) a.push('答應去幫 ' + W.n(D.who)); if (V) a.push('幫 ' + W.n(V.who) + '擋著'); box.appendChild(h('div', 'th-v', a.join('；')));
      }
      box.appendChild(h('div', 'th-h', '跟對手交手之後的修正'));
      if (!fix.length) box.appendChild(h('div', 'dim', '還沒有（兩邊加起來掉了大約四成五的血，才看得出跟預想的一不一樣）。'));
      fix.forEach(function (id) { var v = Math.exp(M.ch.fix[id]); box.appendChild(h('div', 'th-v', W.n(id) + '　×' + v.toFixed(2) + (v > 1 ? '　比帳面上好打，大膽一點' : '　比帳面上難打，保守一點'))); });
    });
  }

  function update(t) {
    try {
      var on = allowed(); if (!on && !el) return; if (!el) build();
      if (on !== seen) { seen = on; el.root.classList.toggle('hidden', !on); if (!on && PA.SOLO) PA.SOLO.hold = false; paintHold(); sigs = {}; layout(); }
      if (!on || t < nextAt) return; nextAt = t + EVERY; layout(); if (open) refresh();
    } catch (e) { if (!errSeen) { errSeen = true; if (window.console) console.error('thoughts', e); } }
  }
  PA.Thoughts = { update: update, open: function (v) { if (el) toggle(v !== false); }, get isOpen() { return open && seen; }, choose: function (id) { pick = id; pinned = 0; sigs = {}; nextAt = 0; }, get picked() { return pick; }, get failed() { return errSeen; } };
})();
