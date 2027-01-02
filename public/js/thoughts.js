/*
 * PIXEL ARENA V0.35 - 思維顯示（PA.Thoughts）：選一個夢魘，即時看他在想什麼
 *
 * 只有單機加 &test（/?solo&test）的時候才有：對戰程式就在這個網頁裡跑，直接讀得到電腦的大腦。連線版的瀏覽器收不到這些東西，也沒有這個面板。
 * 畫面左邊一個「思維」按鈕，點開之後：選哪一個夢魘 → 思維鏈（六步）→ 之前的決定（點一下可以回頭看）→ 收發的訊息 → 分工與對手的修正。
 * 分工那一塊（V0.49）：這場誰負責什麼（mind.tm.job，server/mind-role.js）、正在用的戰術、為什麼選它。
 * 「暫停」讓對戰停住，可以慢慢看。
 * 上面三個分頁：「思維鏈」是上面那些；「指揮室」看選到的那個夢魘那一隊的指揮（server/mind-lead.js）：局勢、對方的打算、局勢圖、主計畫與備案、每個人的工作和回覆、指揮紀錄。
 * 指揮型角色是樂團指揮（V0.47）；指揮室裡另外有一個「讓他暫代指揮」的按鈕（只有這個測試面板有），可以讓任何一個夢魘先當指揮來看。
 * 權責（第三批）：指揮現在是隊長、參謀（有真人隊長）、暫代（指揮倒下），還是另一位指揮負責情報，寫在最上面那一行。
 * 「推理板」看選到的那個夢魘的推理模式（server/mind-reason.js）：題目、線索與可信度、各假設的機率變化、被什麼推翻、
 * 往後推三步、結論、先說好怎麼驗證、驗證的結果和檢討；來自角色特色的線索和假設會標「特色」。之前的推理點一下可以回頭看。
 *
 * 這裡不算任何東西，只把大腦記下來的代號和數字換成文字（shared/lines.js）：
 *   mind.ch.log   思維鏈的記錄（格式在 server/mind-chain.js 開頭）      mind.ch.fix   跟每個對手交手之後的修正
 *   mind.tm.play、plays   正在做的戰術、最近做過的（server/mind-play.js）    mind.tm.alert   隊友或自己喊過、還算數的警告（server/mind-call.js）
 *   mind.tm.log   收發的訊息（server/mind-talk.js 的 note）              mind.tm       集火、分工、答應過的事
 *   mind.cmd      指揮邏輯的資料（格式在 server/mind-lead.js 開頭；用詞在 shared/lines.js 的 LEAD）
 *   mind.rs       推理模式的資料（格式在 server/mind-reason.js 開頭；用詞在 shared/lines.js 的 REASON）
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {}, doc = document, el = null, open = false, pick = 0, pinned = 0, sigs = {}, nextAt = 0, seen = false, errSeen = false, page = 'chain', rpin = 0;
  var EVERY = 0.2, KEEP = 'pa-thoughts', PAGES = [['chain', '思維鏈'], ['cmd', '指揮室'], ['rsn', '推理板']];      // 分頁：[代號, 名字]。代號（chain 以外）同時是面板上的 class

  function L() { return PA.LINES; }
  function h(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function crew() { var s = PA.SOLO && PA.SOLO.server; return s && s.room ? s.crew.filter(function (b) { return b && b.mind && b.mind.ch; }) : []; }
  function allowed() { var N = PA.Net; return !!(PA.SOLO && N && N.joined && N.testChars && !(PA.Story && PA.Story.on)); }
  function clock(sec) { return (sec < 10 ? sec.toFixed(1) : Math.round(sec)) + ' 秒前'; }

  function build() {
    var root = h('div', 'panel'), head = h('div', 'th-head'), t;
    root.id = 'thoughts';
    el = { root: root, tab: h('button', 'th-tab', '思維'), body: h('div', 'th-body'), who: h('div', 'th-who'), now: h('div', 'th-now'), past: h('div', 'th-past'), mail: h('div', 'th-mail'), job: h('div', 'th-job'), play: h('div', 'th-play'), more: h('div', 'th-more'), hold: h('button', 'th-hold', '暫停'), pages: h('div', 'th-pages'), cmd: h('div', 'th-cmd'), rsn: h('div', 'th-rsn') };
    el.tab.type = el.hold.type = 'button'; el.tab.title = '看電腦在想什麼（單機加 &test 才有）';
    t = h('b', '', '思維顯示'); head.appendChild(t); head.appendChild(el.hold); var x = h('button', 'th-x', '✕'); x.type = 'button'; head.appendChild(x);
    el.tabs = {}; PAGES.forEach(function (r) { var b = h('button', 'th-page', r[1]); b.type = 'button'; b.addEventListener('click', function () { show(r[0]); }); el.tabs[r[0]] = b; el.pages.appendChild(b); });
    el.body.appendChild(head); el.body.appendChild(el.pages); el.body.appendChild(el.who); var s = h('div', 'th-scroll'); [el.cmd, el.rsn, el.now, el.job, el.play, el.past, el.mail, el.more].forEach(function (e) { s.appendChild(e); }); el.body.appendChild(s); show(page);
    root.appendChild(el.tab); root.appendChild(el.body);
    el.tab.addEventListener('click', function () { toggle(true); }); x.addEventListener('click', function () { toggle(false); });
    el.hold.addEventListener('click', function () { if (PA.SOLO) { PA.SOLO.hold = !PA.SOLO.hold; paintHold(); } });
    // 點面板不要變成開槍、換武器、拖搖桿
    ['mousedown', 'wheel', 'contextmenu', 'touchstart', 'touchmove', 'touchend', 'pointerdown'].forEach(function (n) { root.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true }); });
    var st = doc.getElementById('stage'); (st || doc.body).appendChild(root);
    try { open = window.localStorage.getItem(KEEP) === '1'; } catch (e) { /* 無痕模式之類 */ }
  }
  function toggle(v) { open = v; if (!v && PA.SOLO) PA.SOLO.hold = false; paintHold(); sigs = {}; nextAt = 0; try { window.localStorage.setItem(KEEP, v ? '1' : '0'); } catch (e) { /* 不保存 */ } layout(); }
  function show(p) { page = PAGES.some(function (r) { return r[0] === p; }) ? p : 'chain'; if (!el) return; PAGES.forEach(function (r) { if (r[0] !== 'chain') el.root.classList.toggle(r[0], page === r[0]); el.tabs[r[0]].classList.toggle('on', r[0] === page); }); sigs = {}; nextAt = 0; }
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
    if (me) box.appendChild(h('div', 'th-v', '我是' + (me.show || R.MAIN[me.main].name) + (me.name ? '（' + me.name + '）' : '') + (me.tags.length ? '：' + me.tags.join('・') : '')));
    box.appendChild(h('div', 'th-v', a.join('；')));
    // 全隊的定位。真人寫成「玩家・坦克」；打法和角色的定位差很多的時候，寫他現在實際像哪一種
    box.appendChild(h('div', 'th-sub', '隊伍：' + T.crewL.map(function (o) { return W.n(o.id) + ' ' + (o.show && !o.man ? o.show : R.label(o.card, o.man)) + (o.main !== o.card ? '（打法像' + R.MAIN[o.main].name + '）' : o.name ? '（' + o.name + '）' : '') + (o.alive ? '' : '，倒下了'); }).join('、')));
    a = rivals(M); if (a.length) box.appendChild(h('div', 'th-sub', '對手：' + a.map(function (q) { return W.n(q[0]) + ' ' + q[1]; }).join('、')));
    a = []; for (k in STYLE) if (J.style[k]) a.push(STYLE[k]); if (T.sneak) a.push('有人在後面：' + W.n(T.sneak.who)); if (a.length) box.appendChild(h('div', 'th-sub', a.join('；')));
    box.appendChild(h('div', 'th-v', '正在用的戰術：' + (p ? '「' + ((X.PLAYS[X.PLAY[p.id]] || {}).name || p.id) + '」' : '沒有，各自照定位打')));
    if (p) box.appendChild(h('div', 'th-sub', '為什麼選它：' + p.D.how + '。' + (p.odds ? '成功的機會約 ' + p.odds[0] + '%，做成了值 ' + p.odds[1] + '，沒成賠 ' + p.odds[2] : p.man ? W.n(p.by) + '先動手了，直接接上' : '估計好處 ' + p.v) + (T.seen && T.seen[p.id] ? '，這場被看穿過 ' + T.seen[p.id] + ' 次' : '') + (T.fails[p.id] && T.fails[p.id].n ? '，這場失敗過 ' + T.fails[p.id].n + ' 次' : '')));
  }
  // ------------------------------------------------------------------ 指揮室（指揮型角色的夢魘在想什麼；資料是 mind.cmd，格式在 server/mind-lead.js 開頭）
  function leadOf(C, b) { var i, c, down = null, staff = null; for (i = 0; i < C.length; i++) { c = C[i]; if (c.p.team !== b.p.team || !c.mind.cmd) continue; if (c.mind.cmd.on) return c; if (c.mind.cmd.role === 'staff') staff = c; else if (c.mind.cmd.asked && !c.p.alive && c.mind.cmd.plan) down = c; } return staff || down; }      // 正在下指令的那一個（暫代的也算）；有真人隊長就是當參謀的那一個；都沒有、指揮倒下了就還是他（看他倒下前的計畫）
  function intelOf(C, b, q) { var i, c, out = []; for (i = 0; i < C.length; i++) { c = C[i]; if (c !== q && c.p.team === b.p.team && c.mind.cmd && c.mind.cmd.role === 'intel') out.push(c); } return out; }      // 同隊其他的指揮：負責情報
  function roomSig(C, b) { var q = leadOf(C, b), D = q && q.mind.cmd; return [b.p.id, b.p.name, q ? q.p.id : 0, b.mind.cmd && b.mind.cmd.force ? 1 : 0, b.mind.cmd && b.mind.cmd.asked ? 1 : 0, D ? D.log.length + '|' + D.state + '|' + D.role + '|' + (D.on || D.role === 'staff' ? Math.floor(q.mind.look.now * 2) : 'down') : PA.Net.mode.teams ? 't' : 'x'].join(); }
  function btn(box, text, fn) { var k = h('button', 'th-back', text); k.type = 'button'; k.addEventListener('click', function () { fn(); sigs = {}; nextAt = 0; }); box.appendChild(k); return k; }
  function bal(v) { var b = h('span', 'th-bal' + (v < 0 ? ' neg' : '')), i = h('i'), w = Math.min(50, Math.abs(v) * 50); i.style.left = (v < 0 ? 50 - w : 50) + '%'; i.style.width = Math.max(1, w) + '%'; b.appendChild(i); return b; }
  function cells(cls, a) { var d = h('div', cls), i, c; for (i = 0; i < a.length; i++) { c = a[i]; d.appendChild(c && c.nodeType ? c : h('span', '', String(c))); } return d; }
  function room(box, C, b) {
    var N = PA.Net, X = L(), Z = X.LEAD, q = leadOf(C, b), who = b.p.name.replace(/^電腦·/, ''), d, i;
    if (!N.mode.teams) { box.classList.remove('old'); box.appendChild(h('div', 'dim', '這個模式沒有兩隊對抗。指揮邏輯只在團隊擊倒賽、奪旗和偷禮物啟動。')); return; }
    if (!q) {
      box.classList.remove('old'); d = b.mind.cmd && b.mind.cmd.asked;
      box.appendChild(h('div', 'th-v', d ? who + '是指揮，但現在不是由他下指令（隊上有真人隊長，或同隊另一位指揮先到）。' : '這一隊現在沒有指揮。指揮邏輯是給指揮型角色（樂團指揮）用的。'));
      if (d && b.mind.cmd.force) btn(box, '取消暫代', function () { b.lead(false); }); else if (!d && b.lead) { box.appendChild(h('div', 'dim', '想先看指揮怎麼想，可以讓選到的這個夢魘暫代（只有這個測試面板做得到）：')); btn(box, '讓' + who + '暫代指揮', function () { b.lead(true); }); }
      return;
    }
    var M = q.mind, D = M.cmd, W = names(M), now = M.look.now, S = D.score, P = D.plan, n = function (id) { return id === W.me ? q.p.name.replace(/^電腦·/, '') + '（' + q.p.chr.name + '）' : W.n(id); }, sn = function (id) { return n(id).replace(/（.*$/, ''); };      // n 全名（名字＋角色）；sn 只有名字（表格裡放不下）
    var staff = D.role === 'staff', rk = D.role === 'lead' && D.chief && D.chief !== W.me ? 'act' : D.role, others = intelOf(C, b, q);
    if (!D.on && !staff) { box.classList.add('old'); box.appendChild(h('div', 'th-v th-down', '指揮倒下了，等他回來。還沒有人暫代的這一小段時間沒有人下指令，隊友照自己的判斷。下面是他倒下前的計畫。')); } else box.classList.remove('old');
    d = h('div', 'th-title th-state ' + D.state); d.appendChild(h('b', '', '局勢：' + Z.STATE[D.state])); d.appendChild(h('span', '', (staff ? '參謀：' : rk === 'vice' || rk === 'act' ? '暫代指揮：' : '指揮：') + n(W.me) + (D.force ? '・測試用' : ''))); box.appendChild(d);
    // ---- 權責（第三批）：現在誰說了算
    if (Z.ROLE[rk]) box.appendChild(h('div', 'th-v th-role', '權責：' + Z.ROLE[rk] + (staff && D.cap ? '　隊長：' + sn(D.cap) : (rk === 'vice' || rk === 'act') && D.chief ? '　指揮：' + sn(D.chief) + '，他回來就交還' : '')));
    if (staff) box.appendChild(h('div', 'th-sub', '下面的計畫和分工只是他的建議：他會說「建議集火他／先靠攏／退到這裡／這波先撤」和情報，不會變成指令。夢魘隊友聽真人隊長的。'));
    for (i = 0; i < others.length; i++) box.appendChild(h('div', 'th-sub', '另一位指揮' + others[i].p.name.replace(/^電腦·/, '') + '後到，負責情報（報敵人位置、對方的打算）；主導的倒下時由他接手。'));
    box.appendChild(h('div', 'th-trig', Z.STATE_DO[D.state])); if (D.force) btn(box, '取消暫代', function () { q.lead(false); });
    if (!S || !P) { box.appendChild(h('div', 'dim', '還沒開始想（一秒想一次）。')); return; }
    // ---- 比什麼：我們 對 對方
    d = h('div', 'th-cs'); box.appendChild(d);
    d.appendChild(cells('th-c5', [Z.SCORE.n, S.ours + ' 對 ' + S.theirs, bal(S.n)]));
    d.appendChild(cells('th-c5', [Z.SCORE.hp, S.hpO + '% 對 ' + S.hpT + '%', bal(S.hp)]));
    d.appendChild(cells('th-c5', [Z.SCORE.key, S.keyO + ' 對 ' + S.keyT, bal(S.key)]));
    d.appendChild(cells('th-c5', [Z.SCORE.pos, S.pos > 0.15 ? '我們比較集中' : S.pos < -0.15 ? '我們比較散' : '差不多', bal(S.pos)]));
    if (M.look.score) d.appendChild(cells('th-c5', [Z.SCORE.goal, S.mine + ' 對 ' + S.his, bal(S.goal)]));
    box.appendChild(h('div', 'th-sub', '合計 ' + (S.sum > 0 ? '+' : '') + S.sum.toFixed(2) + '（+0.18 以上優勢、−0.18 以下劣勢、−0.5 以下或人數不到一半是敗勢）'));
    // ---- 對方的打算、局勢圖
    box.appendChild(h('div', 'th-h', '對方的打算（猜的）')); box.appendChild(h('div', 'th-v', Z.GUESS[D.guess.id]([D.guess.id, D.guess.who, D.guess.n], n)));
    box.appendChild(h('div', 'th-h', '局勢圖')); box.appendChild(cells('th-foe head', ['敵人', '位置', '血量', '招', '最後出現', '可信度']));
    var ids = Object.keys(D.board).sort(function (x, y) { return D.board[y].alive - D.board[x].alive || D.board[y].conf - D.board[x].conf; }), e, c;
    for (i = 0; i < ids.length; i++) {
      e = D.board[ids[i]]; c = h('span', 'th-bar g'); c.appendChild(h('i')); c.firstChild.style.width = Math.max(2, Math.round(e.conf * 100)) + '%'; c.appendChild(h('em', '', e.alive ? (e.src < 0 ? '不知道' : Z.SRC[e.src]) : '記分板'));
      box.appendChild(cells('th-foe' + (e.alive ? '' : ' down'), [n(e.id), !e.alive || e.src < 0 ? '—' : Z.AREA[e.area], !e.alive ? '倒下' : e.hp < 0 ? '？' : e.hp + '%', !e.alive ? '—' : e.up < 0 ? '？' : e.up + '/' + e.big, !e.alive ? (e.back >= 100 ? '不會回來' : e.back < 0.5 ? '正要回來' : Math.ceil(e.back) + ' 秒後回來') : e.src < 0 ? '還沒看到' : clock(Math.max(0, now - e.t)), c]));
    }
    if (!ids.length) box.appendChild(h('div', 'dim', '記分板上還沒有對手。')); else box.appendChild(h('div', 'th-sub', '招＝大招好了幾個／一共幾個。？＝還沒看過，不知道。'));
    // ---- 主計畫、備案
    box.appendChild(h('div', 'th-h', staff ? '建議的計畫' : '主計畫'));
    d = h('div', 'th-title th-plan'); d.appendChild(h('b', '', Z.PLAN[P.id] + (P.swap ? '（備案上場）' : ''))); d.appendChild(h('span', '', (P.who ? '目標：' + n(P.who) + '　' : P.x || P.y ? '地點：' + Z.AREA[P.area] + '　' : '') + clock(Math.max(0, now - P.t)) + '定的')); box.appendChild(d);
    box.appendChild(h('div', 'th-trig', '理由：' + P.why.map(function (w) { return Z.WHY[w] || w; }).join('、')));
    for (i = 0; i < P.steps.length; i++) list(step(box, i + 1, ''), [Z.STEP[P.steps[i][0]](P.steps[i], n)]);
    var jobs = P.jobs || {}, by = function (j) { return Object.keys(jobs).filter(function (id) { return jobs[id].job === j; }).map(function (id) { return sn(+id); }); }, open1 = P.open ? [sn(P.open)] : [], hit = by('hit');
    var rear = by('rear'), cut = by('cut');
    if (open1.length || hit.length || P.guard || rear.length || cut.length) box.appendChild(h('div', 'th-sub', '誰開場：' + (open1.join('、') || '—') + '　誰輸出：' + (hit.join('、') || '—') + '　誰保護：' + (P.guard ? sn(P.guard) + ' 守著 ' + sn(P.ward) : '—') + (rear.length ? '　誰斷後：' + rear.join('、') : '') + (cut.length ? '　誰堵退路：' + cut.join('、') : '')));
    box.appendChild(h('div', 'th-sub', '什麼時候放棄：' + Z.OUT[P.out[0]](P.out, n)));
    box.appendChild(h('div', 'th-h', '備案')); box.appendChild(h('div', 'th-v', Z.PLAN[D.alt.id] + '　主計畫的條件不成立就馬上換'));
    // ---- 取捨（第二批）：誰斷後、要不要救，和理由
    box.appendChild(h('div', 'th-h', '取捨')); var X2 = D.deal, any = false, rr = X2.rear, sv = X2.save;
    if (rr) {
      any = true; d = h('div', 'th-v th-deal'); d.appendChild(h('b', '', '斷後：' + sn(rr.id) + (rr.self ? '（指揮自己）' : rr.vol ? '（自願）' : '（指定）'))); d.appendChild(h('span', '', '　拖 ' + rr.num + ' 秒，換到：' + Z.GAIN[rr.gain])); box.appendChild(d);
      box.appendChild(h('div', 'th-sub', rr.vol ? '問了「誰能斷後」，他自己說要留下。' : (rr.self ? '沒有人自願。算下來我自己留下損失最小：' : '沒有人自願，指定損失最小的人：') + Z.RWHY(rr.f) + '。'));
    } else if (X2.ask) { any = true; box.appendChild(h('div', 'th-v th-deal', '正在問隊友：誰能斷後（要拖 ' + X2.ask.need.num + ' 秒，換到：' + Z.GAIN[X2.ask.need.gain] + '）')); box.appendChild(h('div', 'th-sub', '有人自願就用自願的，沒有才指定。真人不指定，只問這一聲。')); }
    if (sv) {
      any = true; d = h('div', 'th-v th-deal ' + (sv.yes ? 'y' : 'n')); d.appendChild(h('b', '', (sv.yes ? '救' : '不救') + sn(sv.who))); d.appendChild(h('span', '', '　' + (sv.yes ? '派' + sn(sv.by) + '去。' : '') + Z.DEAL[sv.why])); box.appendChild(d);
      box.appendChild(h('div', 'th-sub', '他那裡現在是我們 ' + sv.n[0] + ' 個對他們 ' + sv.n[1] + ' 個。' + (sv.yes ? '' : '不派人過去，他照自己的判斷打或退，其他人照原計畫。')));
    }
    if (!any) box.appendChild(h('div', 'dim', '現在沒有要取捨的事：沒有人需要救，也不用留人斷後。'));
    if (X2.last) box.appendChild(h('div', 'th-sub', '上一次斷後的是' + sn(X2.last) + '，下一次不選他，除非沒有別人。'));
    // ---- 學到的（第二批）：對這一隊敵人，哪些計畫有效、敵人的習慣、上一句檢討
    box.appendChild(h('div', 'th-h', '學到的（對這一隊敵人）')); var Lr = D.learn, pk = Object.keys(Lr.plans), hk = Object.keys(Lr.habits), ak = Object.keys(Lr.avoid).filter(function (id) { return Lr.avoid[id] > now; }), k, R;
    for (i = 0; i < pk.length; i++) { k = pk[i]; R = Lr.plans[k]; box.appendChild(cells('th-learn' + (Lr.ban[k] ? ' ban' : ''), [Z.PLAN[k], '有效 ' + R.ok + ' 次、失敗 ' + R.bad + ' 次', Lr.ban[k] ? '連續失敗兩次，先改用' + Z.PLAN[Lr.ban[k].alt] + '（還有 ' + Math.max(0, Math.ceil(Lr.ban[k].until - now)) + ' 秒）' : R.streak ? '剛失敗 1 次，再一次就換打法' : '']));  }
    for (i = 0; i < hk.length; i++) box.appendChild(h('div', 'th-v', '習慣：' + (+hk[i] ? sn(+hk[i]) : '他們整隊') + '殘血會往' + Z.DIR[Lr.habits[hk[i]]] + '跑'));
    for (i = 0; i < ak.length; i++) box.appendChild(h('div', 'th-v', '打' + sn(+ak[i]) + '失敗兩次，有別人可以打就先換人（還有 ' + Math.ceil(Lr.avoid[ak[i]] - now) + ' 秒）'));
    if (Lr.review) box.appendChild(h('div', 'th-v', '上一句檢討：' + X.REVIEW[Lr.review] + '（' + clock(Math.max(0, now - Lr.reviewAt)) + '）'));
    if (!pk.length && !hk.length && !Lr.review) box.appendChild(h('div', 'dim', '還沒有。一個計畫做完才算一次成績。'));
    // ---- 每個人的工作和回覆
    box.appendChild(h('div', 'th-h', staff ? '建議的分工' : '每個人的工作')); box.appendChild(cells('th-task head', ['隊友', staff ? '建議的工作' : '現在的工作', '最近一道指令和回覆']));
    for (i = 0; i < D.crew.length; i++) {
      var o = D.crew[i], j = jobs[o.id], r = D.orders[o.id], a = h('em', 'w', ''), t = '';
      if (!o.alive) t = '倒下' + (o.back >= 100 ? '' : o.back < 0.5 ? '，正要回來' : '，' + Math.ceil(o.back) + ' 秒後回來');
      else if (j) t = Z.JOB[j.job] + (j.job === 'open' || j.job === 'hit' || j.job === 'guard' || j.job === 'cut' ? '：' + sn(j.who) : j.job === 'hold' || j.job === 'out' ? '：' + Z.AREA[P.area] : j.job === 'rear' && D.deal.rear ? '：拖 ' + D.deal.rear.num + ' 秒' : '') + (j.no ? '（剛回過做不到，先不派）' : '');
      if (o.man && o.alive && j && P.man === o.id) t += '（他已經在打，計畫跟著他）';
      if (o.me) { a.textContent = staff ? '（參謀自己）' : '（指揮自己）'; } else if (staff) { a.textContent = o.man ? (o.id === D.cap ? '真人隊長' : '真人') : '不下令（聽隊長的）'; } else if (o.man) { a.textContent = r && r.all && now - r.t < 12 ? '真人：' + X.text(X.CODE[r.k], 1) + '（對全隊說的）' : '真人：不個別下令'; }      // 真人只聽得到對全隊說的，照不照做隨他
      else if (r && now - r.t < 12) { var live = D.on && now < (r.until || r.t + 4); a.className = !live ? 'w' : r.st === 3 ? 'n' : r.st > 0 ? 'y' : 'w'; a.textContent = (live ? '' : '過期 ') + (r.k === 'cover' ? X.text(X.CODE[r.k], 1, r.gain, '', r.secs) : X.text(X.CODE[r.k], 1)) + '：' + (r.st === 2 ? '晚 ' + r.num + ' 秒到' : Z.ANS[r.st]) + (r.st === 3 && X.WHY[r.why] ? '，' + X.WHY[r.why] : ''); }
      box.appendChild(cells('th-task', [n(o.id), t || '—', a]));
    }
    // ---- 紀錄
    box.appendChild(h('div', 'th-h', '指揮紀錄'));
    for (i = D.log.length - 1; i >= Math.max(0, D.log.length - 8); i--) { e = D.log[i]; d = h('div', 'th-log'); d.appendChild(h('i', '', clock(Math.max(0, now - e.t)))); d.appendChild(h('span', '', Z.LOG[e.k] ? Z.LOG[e.k](e.a, sn) : e.k)); box.appendChild(d); }
    if (!D.log.length) box.appendChild(h('div', 'dim', '還沒有。'));
  }

  // ------------------------------------------------------------------ 推理板（推理模式；server/mind-reason.js）
  var STAGE = ['找線索', '列假設', '找矛盾', '往後推三步', '選做法'];
  function pc(v) { return v + '%'; }
  function meter(v, cls) { var b = h('span', 'th-bar ' + (cls || 'g')), i = h('i'); i.style.width = Math.max(2, Math.min(100, v)) + '%'; b.appendChild(i); b.appendChild(h('em', '', pc(v))); return b; }
  function reasonSig(M, rec) { var R = M.rs, c = R.cur; return [R.on ? 1 : 0, R.shadow ? 1 : 0, rpin, c ? c.n + ':' + c.st : '', rec ? [rec.n, rec.st, rec.clues.length, rec.pick, rec.end ? rec.end.how : '', Math.floor((M.look.now - rec.t) * (M.look.now - rec.t < 10 ? 2 : 1))].join() : '', R.log.map(function (q) { return q.n + (q.end ? q.end.how : '') + q.pick; }).join()].join('|'); }
  function board(box, b) {
    var M = b.mind, R = M.rs, X = L().REASON, W = names(M), now = M.look.now, log = R.log, rec = null, d, i, r, H, a, top = null;
    d = h('div', 'th-rtop'); d.appendChild(h('span', R.on ? '' : 'dim', R.on ? (R.cur ? '正在推理：' + X.Q[R.cur.q] + '（' + STAGE[Math.min(4, R.cur.st)] + '）' : '現在照平常的快速判斷') : '推理模式已關閉'));
    r = h('button', 'th-rsw' + (R.on ? ' on' : ''), R.on ? '推理：開' : '推理：關'); r.type = 'button'; r.title = '只有這個測試面板有：把這個夢魘的推理模式關掉或打開，比較有沒有差別'; r.addEventListener('click', function () { if (b.reason) { b.reason(!R.on); sigs = {}; nextAt = 0; } }); d.appendChild(r); box.appendChild(d);
    if (rpin) rec = log.filter(function (q) { return q.n === rpin; })[0] || null; if (!rec) { rpin = 0; rec = log[log.length - 1]; }
    if (!rec) { box.appendChild(h('div', 'dim', '還沒有推理過。遇到關鍵時刻才會停下來想：線索互相矛盾、重要的人不見了、要交大招、要追進看不到的地方、同樣的方法失敗兩次…')); return; }
    if (rpin) { r = h('button', 'th-back', '← 回到最新的'); r.type = 'button'; r.addEventListener('click', function () { rpin = 0; nextAt = 0; }); box.appendChild(r); }
    H = X.HYP[rec.q] || {};
    // 1 提問
    d = h('div', 'th-title'); d.appendChild(h('b', '', X.Q[rec.q] || rec.q)); d.appendChild(h('span', '', (rec.who ? '對象：' + W.n(rec.who) + '　' : '') + clock(Math.max(0, now - rec.t)))); box.appendChild(d);
    d = step(box, 1, '提問'); d.appendChild(h('span', 'th-v', '為什麼停下來想：' + (X.TRIG[rec.trig] || rec.trig) + (rec.late ? '（' + X.END.late + '）' : '') + (rec.lite ? '（裝置跟不上，少推一步）' : '')));
    // 2 找線索
    d = step(box, 2, '線索'); d.appendChild(h('span', 'th-key', '來源／可信度'));
    if (!rec.clues.length) box.appendChild(h('div', 'th-sub dim', rec.st < 1 ? '正在找…' : '沒有可用的線索，只能照一般的情況估'));
    for (i = 0; i < rec.clues.length; i++) {
      a = rec.clues[i]; r = h('div', 'th-clue s' + a.s + (rec.anti && rec.anti[5] === i ? ' anti' : '')); r.appendChild(h('i', '', X.SRC[a.s])); r.appendChild(meter(a.w, 'c'));
      var t = h('span', 'th-ct', typeof X.CLUE[a.c] === 'function' ? X.CLUE[a.c](a.a, W.n, W.k) : a.c); if (a.own) t.appendChild(h('u', 'th-own', '特色')); r.appendChild(t);
      r.appendChild(h('em', a.up ? 'up' : a.dn ? 'dn' : '', a.up ? '支持：' + (H[a.up] || a.up) : a.dn ? '不利：' + (H[a.dn] || a.dn) : '')); box.appendChild(r);
    }
    // 3 列假設
    d = step(box, 3, '假設'); d.appendChild(h('span', 'th-key', '機率的變化：一開始 → 看完線索 → 找完矛盾'));
    for (i = 0; i < rec.hyps.length; i++) if (rec.hyps[i].id !== 'other' && (!top || rec.hyps[i].p > top.p)) top = rec.hyps[i];
    if (!rec.hyps.length) box.appendChild(h('div', 'th-sub dim', '正在列…'));
    for (i = 0; i < rec.hyps.length; i++) {
      a = rec.hyps[i]; r = h('div', 'th-hyp' + (a === top && rec.st >= 2 ? ' on' : '') + (a.id === 'other' ? ' other' : '')); t = h('b', '', H[a.id] || a.id); if (a.own) t.appendChild(h('u', 'th-own', '特色')); r.appendChild(t);
      r.appendChild(meter(a.path.length ? a.path[a.path.length - 1] : Math.round(a.p0 * 100), a.id === 'other' ? 'o' : 'g')); r.appendChild(h('span', 'th-path', a.path.map(pc).join(' → '))); box.appendChild(r);
    }
    // 4 找矛盾
    d = step(box, 4, '找矛盾');
    if (rec.st < 3) d.appendChild(h('span', 'th-v dim', '還沒做到'));
    else if (rec.anti) { d.appendChild(h('span', 'th-v', '「' + (typeof X.CLUE[rec.anti[0]] === 'function' && rec.clues[rec.anti[5]] ? X.CLUE[rec.anti[0]](rec.clues[rec.anti[5]].a, W.n, W.k) : rec.anti[0]) + '」')); box.appendChild(h('div', 'th-sub' + (rec.anti[4] ? ' th-flip' : ''), rec.anti[2] === rec.anti[3] ? '這是最不利的一條，已經算進去了；「' + (H[rec.anti[1]] || rec.anti[1]) + '」還是最可能的' : '讓「' + (H[rec.anti[1]] || rec.anti[1]) + '」從 ' + rec.anti[2] + '% 變成 ' + rec.anti[3] + '%' + (rec.anti[4] ? '：被推翻，改信別的' : '：還是最可能的'))); }
    else d.appendChild(h('span', 'th-v', rec.tested ? '檢查過了，沒有找到能推翻它的線索' : '沒有東西可以檢驗（所以把握最多只算八成五）'));
    // 5 往後推三步
    d = step(box, 5, '往後推三步'); d.appendChild(h('span', 'th-key', '我這樣做 → 他怎麼回應 → 我再怎麼接　｜　照最可能／平均／猜錯最慘'));
    if (!rec.acts.length) box.appendChild(h('div', 'th-sub dim', rec.st < 4 ? '還沒做到' : '—'));
    for (i = 0; i < rec.acts.length; i++) {
      a = rec.acts[i]; r = h('div', 'th-act' + (a.id === rec.pick ? ' on' : '')); r.appendChild(h('b', '', X.ACT[a.id] || a.id)); r.appendChild(h('span', '', '→ ' + (X.REPLY[a.r] || '—') + (a.n ? ' → ' + (X.NEXT[a.n] || a.n) : '')));
      r.appendChild(h('em', a.top >= 0 ? 'y' : 'n', (a.top > 0 ? '+' : '') + a.top)); r.appendChild(h('em', a.ev >= 0 ? 'y' : 'n', (a.ev > 0 ? '+' : '') + a.ev)); r.appendChild(h('em', a.worst >= 0 ? 'y' : 'n', (a.worst > 0 ? '+' : '') + a.worst)); box.appendChild(r);
    }
    if (rec.acts.length) box.appendChild(h('div', 'th-sub dim', '數字 = 大概賺或賠一條命的百分之幾'));
    // 6 選做法
    d = step(box, 6, '結論');
    if (!rec.pick) d.appendChild(h('span', 'th-v dim', rec.end ? X.END[rec.end.how] : '還在想'));
    else { d.appendChild(h('span', 'th-v th-end', '「' + (H[rec.top] || rec.top) + '」把握 ' + rec.conf + '% → ' + (X.ACT[rec.pick] || rec.pick))); box.appendChild(h('div', 'th-sub', X.HOW[rec.how] || rec.how)); }
    // 7 驗證
    d = step(box, 7, '驗證');
    if (!rec.test) d.appendChild(h('span', 'th-v dim', '—'));
    else {
      d.appendChild(h('span', 'th-v', '先說好：看到「' + (typeof X.TEST[rec.test[0]] === 'function' ? X.TEST[rec.test[0]](rec.test.slice(1), W.n, W.k) : rec.test[0]) + '」代表猜錯'));
      box.appendChild(h('div', 'th-sub' + (rec.end ? ' th-' + rec.end.how : ''), rec.end ? X.END[rec.end.how] + (rec.end.how === 'wrong' && rec.end.truth ? '：其實是「' + (H[rec.end.truth] || rec.end.truth) + '」' : '') + (rec.end.fix ? '，改成' + (X.ACT[rec.end.fix] || rec.end.fix) : '') + '（' + rec.end.t + ' 秒後）' : '還在觀察'));
    }
    // 8 檢討
    d = step(box, 8, '檢討'); a = []; var pr = rec.who && R.prof[rec.who] ? R.prof[rec.who][rec.q] : null, cal = R.cal[rec.q];
    if (pr && pr.n) { var bk = '', bn = 0; for (i in pr.by) if (pr.by[i] > bn) { bn = pr.by[i]; bk = i; } a.push('對' + W.n(rec.who) + '這一題驗證過 ' + pr.n + ' 次，' + bn + ' 次是「' + (H[bk] || bk) + '」'); }
    if (cal && cal.n) a.push('這一題我說的把握平均 ' + Math.round(cal.conf / cal.n * 100) + '%，實際猜對 ' + cal.hit + '／' + cal.n + (cal.k < 0.99 ? '，之後的把握打 ' + Math.round(cal.k * 100) + ' 折' : ''));
    d.appendChild(h('span', 'th-v' + (a.length ? '' : ' dim'), a.length ? a.join('；') : '還沒有驗證過的記錄'));
    // 之前的推理
    box.appendChild(h('div', 'th-h', '之前的推理（點一下回頭看）'));
    for (i = log.length - 1; i >= Math.max(0, log.length - 10); i--) (function (q) {
      if (q === rec && !rpin) return; var r = h('button', 'th-row' + (q.n === rpin ? ' on' : '')); r.type = 'button'; r.appendChild(h('b', '', X.Q[q.q] || q.q)); r.appendChild(h('span', 'dim', (q.who ? W.n(q.who) + '　' : '') + (q.pick ? '→ ' + (X.ACT[q.pick] || q.pick) + '（' + q.conf + '%）' : X.TRIG[q.trig] || q.trig)));
      r.appendChild(h('em', q.end ? 'th-' + q.end.how : '', q.end ? X.END[q.end.how] : q.pick ? '觀察中' : '')); r.addEventListener('click', function () { rpin = q.n; nextAt = 0; }); box.appendChild(r);
    })(log[i]);
    if (log.length < 2) box.appendChild(h('div', 'dim', '還沒有。'));
    a = R.stats; box.appendChild(h('div', 'th-sub dim', '這一場想了 ' + a.asked + ' 題：猜對 ' + a.right + '、猜錯 ' + a.wrong + '、沒機會驗證 ' + a.unknown + '、問題不存在了 ' + a.moot + '；時間到才下結論 ' + a.late + ' 題'));
  }

  // ------------------------------------------------------------------ 每 0.2 秒
  function refresh() {
    var C = crew(), N = PA.Net, my = N.roster[N.myId], X = L(), b, i;
    if (!C.length) { pick = 0; paint('who', el.who, 'none', function (box) { box.appendChild(h('div', 'dim', '這一場沒有夢魘。回大廳把難度選成「夢魘」再進場。')); }); ['now', 'job', 'play', 'past', 'mail', 'more', 'cmd', 'rsn'].forEach(function (k) { paint(k, el[k], '', function () {}); }); return; }
    b = C.filter(function (q) { return q.p.id === pick; })[0]; if (!b) { b = C[0]; pick = b.p.id; pinned = 0; }
    paint('who', el.who, C.map(function (q) { var r = N.roster[q.p.id]; return q.p.id + (q.p.alive ? 'a' : 'd') + q.p.chr.id + (r ? r.team : ''); }).join() + '|' + pick, function (box) {
      C.forEach(function (q) {
        var r = N.roster[q.p.id], mate = N.mode.coop || (my && r && r.team !== undefined && r.team === my.team), a = h('button', 'th-chip' + (q.p.id === pick ? ' on' : '') + (q.p.alive ? '' : ' dead') + (mate ? ' mate' : ''));
        a.type = 'button'; a.appendChild(h('b', '', q.p.chr.name)); a.appendChild(h('span', '', q.p.name.replace(/^電腦·/, '') + (N.mode.coop || N.mode.teams ? (mate ? '・隊友' : '・對手') : '')));
        a.addEventListener('click', function () { pick = q.p.id; pinned = 0; rpin = 0; sigs = {}; nextAt = 0; }); box.appendChild(a);
      });
    });
    if (page === 'cmd') { paint('cmd', el.cmd, roomSig(C, b), function (box) { room(box, C, b); }); return; }
    if (page === 'rsn') { var RL = b.mind.rs ? b.mind.rs.log : [], rr = rpin ? RL.filter(function (q) { return q.n === rpin; })[0] : RL[RL.length - 1]; paint('rsn', el.rsn, b.mind.rs ? reasonSig(b.mind, rr) : 'none', function (box) { if (b.mind.rs) board(box, b); else box.appendChild(h('div', 'dim', '這個版本的夢魘沒有推理模式。')); }); return; }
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
  PA.Thoughts = { update: update, open: function (v) { if (el) toggle(v !== false); }, get isOpen() { return open && seen; }, choose: function (id) { pick = id; pinned = 0; rpin = 0; sigs = {}; nextAt = 0; }, get picked() { return pick; }, show: function (p) { show(p); }, get page() { return page; }, get failed() { return errSeen; } };
})();
