/*
 * PIXEL ARENA V0.35 - 隊友之間的話（PA.Comms）：頭上的短句、小地圖和上面的標記
 *
 * 只有「自己這一隊裡有會說話的電腦（夢魘）」的時候才出現。伺服器只送自己隊友說的（快照的 rd，格式在 server/radio.js 開頭），
 * 敵人說了什麼這裡不會知道，也沒有東西可以畫。文字全部在 shared/lines.js，這裡只決定畫在哪裡、怎麼動。
 *
 *   net.js     快照有 rd → Net.rd = true（隊上有人會說話）；有新的話 → 事件 'say'
 *   game.js    'say' → onSay()；每一幀 → update()（小地圖）；resetWorld → reset()
 *   render.js  drawOverlay()：每個人的名字那一行量好之後叫 box()（要讓開的地方），最後 overlay()（頭上的短句、集火的準星）
 *
 * 短句放在名字上面。放不下、或會蓋住別人的名字、血條、上方的面板和提示時，換到旁邊的空位（place），再用一條小尾巴指回說話的人。
 * 看不到的隊友說的話寫在小地圖下面。
 *
 * 每一格都是分開畫的像素圖：標記（GLYPH）有各自的 2 ~ 3 格；冒出來和散掉（IN、OUT）也是另外畫的，不是把同一張圖搬來搬去、放大縮小或淡出。
 * 要加一種標記：shared/lines.js 的 MARKS 加名字，這裡的 GLYPH 補圖案、COLOR 補顏色。只算像素的部分（GLYPH、IN、OUT、frameAt、pixels）在 Node 也能載入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.PA = root.PA || {}; root.PA.Comms = factory(root); }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  // . 透明　o 黑框　c 這個標記的顏色　l 它的亮色　w 白
  var INK = '#14121c', WHITE = '#fffdf2';
  var COLOR = { foe: ['#ff5a4f', '#ffd0c4'], maybe: ['#ffd84a', '#fff6c8'], help: ['#ff4fa0', '#ffd3e8'], focus: ['#ff9b3d', '#ffe2bd'], ult: ['#c98bff', '#f3e2ff'], back: ['#6fe08a', '#d8ffe0'], rear: ['#6cb8ff', '#dcefff'], mate: ['#8fe6a4', '#e4ffe9'], warn: ['#ffcf33', '#fff3bd'], play: ['#4fe0d0', '#d4fff8'] };
  var GLYPH = {
    foe: [[
      '....o....',
      '...oco...',
      '..ocwco..',
      '.occwcco.',
      'occcwccco',
      '.occccco.',
      '..ocwco..',
      '...oco...',
      '....o....'], [
      '....o....',
      '...olo...',
      '..olclo..',
      '.olcwclo.',
      'olccwcclo',
      '.olccclo.',
      '..olwlo..',
      '...olo...',
      '....o....']],
    maybe: [[
      '..ooooo..',
      '.occccco.',
      '.ocooocco',
      '..oo.occo',
      '....occo.',
      '...occo..',
      '...oooo..',
      '...occo..',
      '...oooo..'], [
      '.ooooo...',
      'olcccco..',
      'occooocco',
      '.oo..occo',
      '...occo..',
      '..occo...',
      '..oooo...',
      '..olco...',
      '..oooo...']],
    help: [[
      '..ooooo..',
      '.occccco.',
      'occcwccco',
      'occcwccco',
      'ocwwwwwco',
      'occcwccco',
      'occcwccco',
      '.occccco.',
      '..ooooo..'], [
      'ooooooooo',
      'owwwwwwwo',
      'owwwcwwwo',
      'owwwcwwwo',
      'owcccccwo',
      'owwwcwwwo',
      'owwwcwwwo',
      'owwwwwwwo',
      'ooooooooo']],
    focus: [[
      'ccc...ccc',
      'c.......c',
      'c.......c',
      '.........',
      '....w....',
      '.........',
      'c.......c',
      'c.......c',
      'ccc...ccc'], [
      '.........',
      '.ccc.ccc.',
      '.c.....c.',
      '.c..w..c.',
      '...w.w...',
      '.c..w..c.',
      '.c.....c.',
      '.ccc.ccc.',
      '.........'], [
      '.........',
      '....c....',
      '..llcll..',
      '..l.w.l..',
      '.ccwwwcc.',
      '..l.w.l..',
      '..llcll..',
      '....c....',
      '.........']],
    ult: [[
      '....c....',
      '....c....',
      '...clc...',
      '..clwlc..',
      'cclwwwlcc',
      '..clwlc..',
      '...clc...',
      '....c....',
      '....c....'], [
      'c.......c',
      '.c..l..c.',
      '..clwlc..',
      '...www...',
      '.lwwwwwl.',
      '...www...',
      '..clwlc..',
      '.c..l..c.',
      'c.......c']],
    back: [[
      '...oo....',
      '..oco....',
      '.occoooo.',
      'occccccco',
      '.occooocc',
      '..oco..co',
      '...oo.oco',
      '....occo.',
      '....ooo..'], [
      '..oo.oo..',
      '.olooco..',
      'olloccoo.',
      'llcoccccc',
      'olloccooc',
      '.olooco.c',
      '..oo.oocc',
      '....occo.',
      '....ooo..']],
    rear: [[
      'ooooooooo',
      'occcccclo',
      'ocwwwcclo',
      'ocwccccco',
      'ocwccccco',
      '.occccco.',
      '..occco..',
      '...oco...',
      '....o....'], [
      'ooooooooo',
      'olcccccco',
      'occcwwwco',
      'occcccwco',
      'occcccwco',
      '.occccco.',
      '..occco..',
      '...oco...',
      '....o....']],
    // 警告：黃色的三角，驚嘆號一長一短地跳（V0.38）
    warn: [[
      '....o....',
      '...oco...',
      '...oco...',
      '..ocooo..',
      '..occoco.',
      '.occcocco',
      '.occcccco',
      'occccocco',
      'ooooooooo'], [
      '....o....',
      '...olo...',
      '...oloo..',
      '..olccoo.',
      '..occocco',
      '.oclcocco',
      '.occcocco',
      'occcccccc',
      'ooooooooo'], [
      '...ooo...',
      '...olo...',
      '..olllo..',
      '..olwlo..',
      '.ollwllo.',
      '.ollwllo.',
      'olllllllo',
      'ollllwllo',
      'ooooooooo']],
    // 戰術：三支箭頭一起往中間收，碰在一起爆一下（V0.38）
    play: [[
      'c.......c',
      'lc.....cl',
      '.lc...cl.',
      '.........',
      '....w....',
      '.........',
      '....l....',
      '...lcl...',
      '...c.c...'], [
      '.........',
      '.c.....c.',
      '.lc...cl.',
      '..lc.cl..',
      '....w....',
      '....l....',
      '...lcl...',
      '...c.c...',
      '.........'], [
      '....c....',
      '.c..l..c.',
      '..l.w.l..',
      '...lwl...',
      'clwwwwwlc',
      '...lwl...',
      '..l.w.l..',
      '.c..l..c.',
      '....c....']],
    mate: [[
      '..ooo..',
      '.occco.',
      'occlcco',
      'oclwlco',
      'occlcco',
      '.occco.',
      '..ooo..'], [
      '..ooo..',
      '.olllo.',
      'olccclo',
      'olcwclo',
      'olccclo',
      '.olllo.',
      '..ooo..']]
  };
  // 冒出來：一點 → 一圈；散掉：圈斷成四段 → 剩四點
  var IN = [[
    '...',
    '.l.',
    '...'], [
    '..ooo..',
    '.oclco.',
    'oc...co',
    'ol...lo',
    'oc...co',
    '.oclco.',
    '..ooo..']];
  var OUT = [[
    '.cc...cc.',
    'c.......c',
    'c.......c',
    '.........',
    '.........',
    '.........',
    'c.......c',
    'c.......c',
    '.cc...cc.'], [
    'c........',
    '........l',
    '.........',
    '.........',
    '.........',
    '.........',
    '.........',
    'l........',
    '........c']];
  var IN_T = 0.07, OUT_T = 0.09, LOOP_T = 0.22;

  // 一格的像素：{ w, h, px: [[x, y, 顏色], …] }
  function pixels(rows, mark) {
    var C = COLOR[mark] || COLOR.foe, pal = { o: INK, c: C[0], l: C[1], w: WHITE }, w = 0, px = [], x, y;
    for (y = 0; y < rows.length; y++) { w = Math.max(w, rows[y].length); for (x = 0; x < rows[y].length; x++) if (pal[rows[y][x]]) px.push([x, y, pal[rows[y][x]]]); }
    return { w: w, h: rows.length, px: px };
  }
  // 這個標記出現了 age 秒、一共 life 秒：現在是哪一格（['in' | 'loop' | 'out', 第幾格]，null = 沒了）
  function frameAt(mark, age, life) {
    if (age < 0 || age >= life) return null;
    var i = Math.floor(age / IN_T), left = Math.floor((life - age) / OUT_T);
    if (i < IN.length) return ['in', i];
    if (left < OUT.length) return ['out', OUT.length - 1 - left];
    return ['loop', Math.floor((age - IN.length * IN_T) / LOOP_T) % GLYPH[mark].length];
  }
  function rowsOf(mark, f) { return f[0] === 'in' ? IN[f[1]] : f[0] === 'out' ? OUT[f[1]] : GLYPH[mark][f[1]]; }

  var api = { GLYPH: GLYPH, IN: IN, OUT: OUT, COLOR: COLOR, pixels: pixels, frameAt: frameAt, rowsOf: rowsOf, on: false };
  if (!root) return api;

  // ================================================================== 以下只在瀏覽器裡用
  var PA = root.PA, doc = root.document, store = {}, says = {}, marks = [], boxes = [], hudRects = [], hudAt = -1, shown = false, el = null, sig = {}, mapAt = -1, spotAt = -1, base = null, baseOf = null, widths = {}, errSeen = {}, talking = false;      // talking：有人的話還在顯示（沒有的時候大部分的工作都跳過）
  var KNOW = 4;      // 隊友說話時的位置，小地圖上留幾秒
  var FOLLOW = { spot: 1, focus: 1, ult: 1, grown: 1, eating: 1, brim: 1, horse: 1, changed: 1, dry: 1, silent: 1, ara: 1, seer: 1, mine: 1, trade: 1 };      // 這幾種說的是「他在哪裡」：他在畫面裡的時候標記跟著他。其他的（退到哪裡、誰需要支援、誰斷後）說的是一個地方

  var BESIDE = { focus: 1, play: 1, warn: 1 };      // 這幾種標記也畫在那個人的名字旁邊

  function L() { return PA.LINES; }
  function Net() { return PA.Net; }
  // V0.40：神父的 Close 關掉了「小地圖與隊友標示」——小地圖、上面的標記、頭上的短句、集火的準星都不畫。話照樣收著，解除之後還沒過期的會再出現
  function closed() { return !!(PA.Liturgy && PA.Liturgy.mapClosed()); }
  function img(mark, f) {
    var key = mark + f[0] + f[1], c = store[key], P, g; if (c) return c;
    P = pixels(rowsOf(mark, f), mark); c = doc.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d');
    P.px.forEach(function (p) { g.fillStyle = p[2]; g.fillRect(p[0], p[1], 1, 1); });
    return (store[key] = c);
  }
  // 倒數：三、二、一一個字一個字出來，每個字 0.25 秒
  var BEAT = 0.25;
  function shownText(s, now) { return s.count ? s.text.slice(0, 1 + 2 * Math.min(2, Math.max(0, Math.floor((now - s.t0) / BEAT)))) : s.text; }
  function stamp(g, mark, f, x, y, s) { var c = img(mark, f); g.imageSmoothingEnabled = false; g.drawImage(c, Math.round(x - c.width * s / 2), Math.round(y - c.height * s / 2), c.width * s, c.height * s); }
  function nameOf(id) { var r = Net().roster[id]; return (r && r.name) || '隊友'; }
  function charOf(id) { var r = Net().roster[id]; return r ? PA.CHARACTERS.at(r.ch).id : ''; }
  function mates() { var N = Net(), me = N.roster[N.myId], o = [], k, r; for (k in N.roster) { r = N.roster[k]; if (r.id !== N.myId && !r.npc && !r.gone && !r.mo && !r.alias && (N.mode.coop || (me && r.team !== undefined && r.team === me.team))) o.push(r.id); } return o; }

  // 伺服器送來的新的話
  function onSay(rows, t) {
    rows.forEach(function (r) {
      var K = L().KINDS[r[1]], was = says[r[0]]; if (!K) return;
      // 接著上一句說的（倒數、停）：同一個短句換字，不用重新冒出來
      var same = K.chain && was && t - was.t < L().HOLD;
      says[r[0]] = { id: r[0], k: r[1], sure: r[2], who: r[3], x: r[7], y: r[8], t: same ? t - 0.1 : t, t0: t, count: K.id === 'count' && r[9] !== 0, text: L().text(r[1], r[2], r[6], charOf(r[0]), r[9]), u: K.u, mark: K.mark ? (r[2] ? K.mark : 'maybe') : same ? was.mark : '', slot: same ? was.slot : 0 };
      // 小地圖：說的那個地方（看到敵人、集火、開大…），同一個人、同一件事只留最新的
      if (K.mark) { var m = { k: r[1], from: r[0], who: r[3], mark: r[2] ? K.mark : 'maybe', x: r[4], y: r[5], t: t, life: K.life }; marks = marks.filter(function (q) { return !(q.k === m.k && (q.from === m.from || (m.who && q.who === m.who))); }); marks.push(m); if (marks.length > 14) marks.shift(); }
      if (r[0] === Net().myId || !r[7]) return;
      marks = marks.filter(function (q) { return q.k || q.from !== r[0]; }); marks.push({ k: 0, from: r[0], who: 0, mark: 'mate', x: r[7], y: r[8], t: t, life: KNOW });
    });
    mapAt = -1; talking = true;
  }

  // ------------------------------------------------------------------ 頭上的短句
  function box(id, x, y, w, h) { if (talking) boxes.push([x, y, w, h, 3]); }
  function hit(a, x, y, w, h) { var ox = Math.min(a[0] + a[2], x + w) - Math.max(a[0], x), oy = Math.min(a[1] + a[3], y + h) - Math.max(a[1], y); return ox > 0 && oy > 0 ? ox * oy * a[4] : 0; }
  // 面板和正在顯示的提示：放在畫面上面那一層，短句躲到後面就看不到了（半秒量一次）
  var PANELS = ['hud-score', 'hud-heist', 'hud-bag', 'hud-clash', 'hud-clash-me', 'hud-boss', 'hud-board', 'hud-info', 'hud-feed', 'hud-hp', 'hud-skills', 'hud-weapon', 'hud-comms', 'hud-toast', 'hud-stageup', 'hud-banner', 'thoughts'];
  function panels(now, dpr) {
    if (now < hudAt) return hudRects; hudAt = now + 0.4; hudRects.length = 0; var st = doc.getElementById('stage'), o = st && st.getBoundingClientRect ? st.getBoundingClientRect() : { left: 0, top: 0 };
    PANELS.forEach(function (id) {
      var e = doc.getElementById(id), r; if (!e || !e.getBoundingClientRect || (e.classList && e.classList.contains('hidden'))) return; if ((id === 'hud-toast' || id === 'hud-stageup' || id === 'hud-banner') && !e.classList.contains('show')) return;
      r = e.getBoundingClientRect(); if (r.width > 4 && r.height > 4) hudRects.push([(r.left - o.left) * dpr, (r.top - o.top) * dpr, r.width * dpr, r.height * dpr, 2]);
    });
    return hudRects;
  }
  // 找一個不蓋住東西的位置：正上方 → 再高一點 → 左右 → 腳下。都放不下就選蓋到最少的；上一幀放在哪裡就盡量不動，免得跳來跳去
  var TRY = [[0, 0], [0, -1], [0.62, -0.1], [-0.62, -0.1], [0, -2], [0.62, -1.1], [-0.62, -1.1], [0.62, 1.2], [-0.62, 1.2], [0, 3.6], [0, -3.1]];
  function place(s, cx, by, w, h, W, H) {
    var b = 0, bc = 1e18, i, j, x, y, c;
    for (i = 0; i < TRY.length; i++) {
      x = Math.max(4, Math.min(W - w - 4, cx - w / 2 + TRY[i][0] * (w + h * 0.8))); y = by - h + TRY[i][1] * (h + 2); if (y < 3 || y + h > H - 3) continue;
      c = i * h * 0.6 + (i === s.slot ? -h * 2.2 : 0); for (j = 0; j < boxes.length; j++) c += hit(boxes[j], x, y, w, h); for (j = 0; j < hudRects.length; j++) c += hit(hudRects[j], x, y, w, h);
      if (c < bc) { bc = c; b = i; s.px = x; s.py = y; }
    }
    s.slot = b; return bc < 1e18;
  }
  function widthOf(og, font, text) { var k = font + text; return widths[k] || (widths[k] = og.measureText(text).width); }

  /*
   * 覆蓋層：k 世界像素 → 畫面像素；top(e) = 名字那一行的底在哪裡（世界座標）
   */
  function overlay(og, k, cam, W, H, st, top) {
    if (closed()) { boxes.length = 0; return; }
    var now = st.now, dpr = (doc.getElementById('overlay') || {}).width ? W / Math.max(1, root.innerWidth || W) : 1, list = [], i, e, s, u = Math.max(1, Math.round(k * 0.5)), px = Math.max(12, Math.round(k * 4)), font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
    talking = false; for (i in says) { s = says[i]; s.near = false; if (now - s.t > L().HOLD) delete says[i]; else talking = true; }
    if (talking) panels(now, dpr);                                                                      // 沒有人在講話就不用知道哪裡有東西（喪屍多的時候差很多）
    for (i = 0; talking && i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive) continue; var x = (e.x - cam.x) * k, y = (top(e) - cam.y) * k; if (x < -60 || y < -40 || x > W + 60 || y > H + 60) continue;
      boxes.push([x - 8 * k, y + 1.4 * k, 16 * k, 6 * k, 3]);                                         // 血條
      boxes.push([x - 8 * k, y + 8 * k, 16 * k, 14 * k, e.me ? 1.2 : 0.7]);                            // 人
      s = says[e.id]; if (s && s.t <= now && x > 6 && x < W - 6 && y > px && y < H) { s.near = true; s.cx = x; s.by = y - px * 1.25; list.push(s); }
    }
    // 說好一起打的人：名字左邊放一個準星，才知道「他」是誰
    // 戰術的目標、要小心的人也一樣，圖不同；同一個人有好幾個就只畫最新的
    var onWho = {}; for (i = 0; i < marks.length; i++) if (marks[i].who && BESIDE[marks[i].mark]) onWho[marks[i].who] = marks[i];
    for (i = 0; i < marks.length; i++) if (marks[i].who && onWho[marks[i].who] === marks[i]) { var q = marks[i], f = frameAt(q.mark, now - q.t, q.life); if (!f) continue; for (var j = 0; j < st.ents.length; j++) if (st.ents[j].id === q.who && st.ents[j].alive) { e = st.ents[j]; var g = Math.max(1, Math.round(k * 0.6)), qx = (e.x - cam.x) * k, qy = (top(e) - cam.y) * k; stamp(og, q.mark, f, qx - 8 * k - 6 * g, qy + 4 * k, g); boxes.push([qx - 8 * k - 11 * g, qy + 4 * k - 5 * g, 10 * g, 10 * g, 2]); } }
    if (list.length) {
      list.sort(function (a, b) { return b.u - a.u || b.t - a.t; });      // 急的先挑位置
      og.font = font; og.textAlign = 'left'; og.textBaseline = 'middle';
      for (i = 0; i < list.length; i++) { s = list[i]; var ic = s.mark ? 9 * u : 0, tx = shownText(s, now), w = Math.ceil(widthOf(og, font, s.text)) + ic + (ic ? u * 3 : 0) + u * 6, h = px + u * 5; if (!place(s, s.cx, s.by, w, h, W, H)) continue; s.w = w; s.h = h; s.now = tx; if (api.debug.tap) api.debug.tap(s, boxes, hudRects); boxes.push([s.px, s.py, w, h, 4]); bubble(og, s, w, h, u, px, now); }
      og.textAlign = 'center'; og.textBaseline = 'alphabetic';
    }
    boxes.length = 0;
  }
  // 一個短句：兩格冒出來 → 完整 → 兩格散掉，每一格分開畫
  function bubble(og, s, w, h, u, px, now) {
    var age = now - s.t, left = L().HOLD - age, C = COLOR[s.mark || 'mate'][0], x = Math.round(s.px), y = Math.round(s.py), cx = Math.round(s.cx), i, r = function (c, a, b, d, e) { og.fillStyle = c; og.fillRect(Math.round(a), Math.round(b), Math.round(d), Math.round(e)); };
    if (age < 0.05) { r(INK, cx - u * 2, y + h - u * 4, u * 4, u * 4); r(C, cx - u, y + h - u * 3, u * 2, u * 2); return; }
    if (age < 0.1) { var q = Math.min(w * 0.45, u * 14); r(INK, cx - q / 2 - u, y + h - u * 7, q + u * 2, u * 7); r(C, cx - q / 2, y + h - u * 6, q, u); r(C, cx - q / 2, y + h - u * 2, q, u); for (i = -1; i <= 1; i++) r(WHITE, cx + i * u * 3 - u / 2, y + h - u * 4, u, u); return; }
    if (left < 0.06) { r(C, x, y + h - u, u, u); r(C, x + w * 0.3, y, u, u); r(C, x + w * 0.72, y + h - u * 2, u, u); r(C, x + w - u, y + u, u, u); return; }
    if (left < 0.13) { r(C, x, y, w * 0.18, u); r(C, x, y, u, h * 0.4); r(C, x + w * 0.42, y, w * 0.2, u); r(C, x + w - u, y + h * 0.45, u, h * 0.55); r(C, x + w * 0.6, y + h - u, w * 0.4, u); r(C, x + w * 0.1, y + h - u, w * 0.22, u); return; }
    // 尾巴：正上方就往下一格一格變窄；移到旁邊就從最近的角落指回去
    var tx = Math.max(x + u * 3, Math.min(x + w - u * 3, cx)), ty = y + h, below = s.by + u < y;
    if (!below) { r(INK, tx - u * 2, ty, u * 4, u); r(C, tx - u, ty, u * 2, u); r(INK, tx - u, ty + u, u * 2, u); } else { r(INK, tx - u * 2, y - u, u * 4, u); r(C, tx - u, y - u, u * 2, u); }
    r(INK, x + u, y, w - u * 2, h); r(INK, x, y + u, w, h - u * 2);
    r(C, x + u * 2, y + u, w - u * 4, u); r(C, x + u * 2, y + h - u * 2, w - u * 4, u); r(C, x + u, y + u * 2, u, h - u * 4); r(C, x + w - u * 2, y + u * 2, u, h - u * 4);
    var at = x + u * 3;
    if (s.mark) { stamp(og, s.mark, frameAt(s.mark, Math.max(IN.length * IN_T, age), 99), at + 4.5 * u, y + h / 2, u); at += u * 12; }
    og.fillStyle = s.u >= 4 ? '#ffffff' : '#efeadb'; og.fillText(s.now || s.text, at, y + h / 2 + u * 0.4);
  }

  // ------------------------------------------------------------------ 小地圖
  function $(id) { return doc.getElementById(id); }
  function show(v) { if (v === shown) return; shown = v; if (!el) el = { box: $('hud-comms'), map: $('hud-map'), lines: $('hud-comms-lines'), row: [] }; if (el.box) el.box.classList.toggle('hidden', !v); }
  // 牆的底圖：8 個世界像素一格，換地圖才重算
  function mapBase() {
    var M = PA.MAP; if (baseOf === M && base) return base; var w = Math.round(M.PW / 8), h = Math.round(M.PH / 8), c = doc.createElement('canvas'), g, x, y, v, o; c.width = w; c.height = h; g = c.getContext('2d');
    g.fillStyle = '#1b1922'; g.fillRect(0, 0, w, h);
    if (M.circleBlocked) for (y = 0; y < h; y++) { o = -1; for (x = 0; x <= w; x++) { v = x < w && M.circleBlocked(x * 8 + 4, y * 8 + 4, 3); if (v && o < 0) o = x; else if (!v && o >= 0) { g.fillStyle = '#625e72'; g.fillRect(o, y, x - o, 1); o = -1; } } }
    baseOf = M; return (base = c);
  }
  // 放在哪裡：電腦在排行榜下面；手機放在武器面板的左邊，太擠就放在武器面板下面
  function layout(t) {
    if (t < spotAt) return; spotAt = t + 0.5; var touch = doc.body && doc.body.classList && doc.body.classList.contains('touch'), b = $('hud-board'), wp = $('hud-weapon'), s = el.box.style, W = root.innerWidth || 1280, mid, w, gap, key;
    if (!touch) { var y = b && b.offsetHeight ? b.offsetTop + b.offsetHeight + 8 : 0; key = 'd' + y; if (sig.at !== key) { sig.at = key; s.top = y ? y + 'px' : ''; s.right = ''; s.width = ''; sig.w = 0; } return; }
    mid = ['hud-heist', 'hud-clash', 'hud-boss', 'hud-score'].map($).filter(function (e) { return e && e.offsetWidth; }).reduce(function (a, e) { var r = e.getBoundingClientRect(); return Math.max(a, r.right); }, W * 0.6);
    gap = wp && wp.offsetWidth ? wp.getBoundingClientRect().left - mid - 14 : 90; w = Math.max(84, Math.min(132, gap)); key = 't' + [Math.round(mid), Math.round(gap), W].join();
    if (sig.at === key) return; sig.at = key; sig.w = 0; s.width = w + 'px';
    if (gap >= 84) { s.top = wp ? wp.offsetTop + 'px' : ''; s.right = (W - wp.getBoundingClientRect().left + 7) + 'px'; } else { s.top = (wp ? wp.offsetTop + wp.offsetHeight + 6 : 60) + 'px'; s.right = W - (wp ? wp.getBoundingClientRect().right : W - 6) + 'px'; }
  }
  // 小地圖多寬：問一次要重新排版，所以記起來（面板搬動的時候 layout 會清掉）
  function wide(cv, t) { if (!sig.w || t > sig.wAt || t < sig.wAt - 2) { sig.w = cv.clientWidth || 160; sig.wAt = t + 1; } return sig.w; }
  function drawMap(t, me, cam, ents) {
    var B = mapBase(), M = PA.MAP, cv = el.map, dpr = Math.min(3, root.devicePixelRatio || 1), cw = Math.round(wide(cv, t) * dpr), ch = Math.round(cw * B.height / B.width), g, i, m, f, s, N = Net(), X = function (x) { return x / M.PW * cw; }, Y = function (y) { return y / M.PH * ch; }, V = PA.View || PA.CFG;
    if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    g = cv.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(B, 0, 0, cw, ch); s = Math.max(1, Math.round(cw / 110)); var d = Math.max(2, Math.round(s * 1.2));
    var dot = function (x, y, c, r) { g.fillStyle = INK; g.fillRect(Math.round(X(x)) - r - s, Math.round(Y(y)) - r - s, 2 * (r + s), 2 * (r + s)); g.fillStyle = c; g.fillRect(Math.round(X(x)) - r, Math.round(Y(y)) - r, 2 * r, 2 * r); };
    if (M.heist && N.mode.heist) M.heist.stacks.forEach(function (q, j) { dot(q.x, q.y, j ? '#7fd4ff' : '#ff6a5e', d + s); });      // 兩隊的煙囪
    // 現在的畫面看到哪裡：四個角
    if (cam) { var vw = V.w || PA.CFG.VIEW_W, vh = V.h || PA.CFG.VIEW_H, a = [Math.max(0, cam.x), Math.max(0, cam.y), Math.min(M.PW, cam.x + vw), Math.min(M.PH, cam.y + vh)], z = 4 * s; g.fillStyle = '#8a879a'; for (i = 0; i < 4; i++) { var ax = Math.round(X(a[i & 1 ? 2 : 0])), ay = Math.round(Y(a[i & 2 ? 3 : 1])); g.fillRect(i & 1 ? ax - z : ax, i & 2 ? ay - s : ay, z, s); g.fillRect(i & 1 ? ax - s : ax, i & 2 ? ay - z : ay, s, z); } }
    var on = {}; if (ents) { var ms = mates(); for (i = 0; i < ents.length; i++) { on[ents[i].id] = ents[i]; if (ents[i].alive && ms.indexOf(ents[i].id) >= 0) dot(ents[i].x, ents[i].y, COLOR.mate[0], d); } }
    for (i = 0; i < marks.length; i++) {
      m = marks[i]; f = frameAt(m.mark, t - m.t, m.life); if (!f || (m.mark === 'mate' && on[m.from])) continue; var q = L().KINDS[m.k], e = q && FOLLOW[q.id] && m.who ? on[m.who] : null; if (e && !e.alive) continue;      // 他已經倒下了
      // 畫面裡看得到才跟著他；走出畫面就停在最後看到的地方，不會洩漏他後來去了哪裡
      if (e && cam && e.x > cam.x && e.y > cam.y && e.x < cam.x + (V.w || PA.CFG.VIEW_W) && e.y < cam.y + (V.h || PA.CFG.VIEW_H)) { m.x = e.x; m.y = e.y; }
      stamp(g, m.mark, f, X(m.x), Y(m.y), s);
    }
    if (me) dot(me.x, me.y, (Math.floor(t * 2) & 1) ? '#ffe9a0' : '#f2c037', d + (s > 1 ? 1 : 0));
  }
  // 看不到的隊友說的話：寫在小地圖下面，新的在上面
  function lines(t) {
    if (!talking && sig.l === '') return;
    var a = [], i, max = doc.body.classList.contains('touch') ? 2 : 3, key; for (i in says) if (!says[i].near && t - says[i].t < L().HOLD + 0.6) a.push(says[i]);
    a.sort(function (p, q) { return q.u - p.u || q.t - p.t; }); a.length = Math.min(max, a.length); key = a.map(function (s) { return s.id + s.text; }).join('|'); if (sig.l === key) return; sig.l = key;
    for (i = 0; i < 3; i++) {
      var R = el.row[i]; if (!R) { R = el.row[i] = { d: doc.createElement('div'), n: doc.createElement('span'), t: doc.createElement('b') }; R.d.appendChild(R.n); R.d.appendChild(R.t); el.lines.appendChild(R.d); }
      R.d.className = a[i] ? 'on u' + (a[i].u >= 4 ? 2 : 1) : ''; R.n.textContent = a[i] ? nameOf(a[i].id).replace(/^電腦·/, '') : ''; R.t.textContent = a[i] ? a[i].text : ''; if (a[i]) R.t.style.color = COLOR[a[i].mark || 'mate'][0];
    }
  }
  function update(dt, t, me, cam, ents) {
    var N = Net(), v = !!(N && N.joined && N.rd && N.match.state === 1 && !(PA.Story && PA.Story.on) && !closed()); api.on = v; show(v); if (!v || !el || !el.box) { if (!v) boxes.length = 0; return; }
    for (var i = marks.length - 1; i >= 0; i--) if (t - marks[i].t >= marks[i].life) marks.splice(i, 1);
    layout(t); lines(t); if (t < mapAt) return; mapAt = t + 0.1; drawMap(t, me, cam, ents);
  }

  // 特效出錯不能讓整個畫面停住：記一次，畫布的狀態還回去
  function guard(name, fn) { return function (g) { var c = g && g.save ? g : null; if (c) c.save(); try { return fn.apply(null, arguments); } catch (err) { boxes.length = 0; if (!errSeen[name]) { errSeen[name] = 1; if (root.console) root.console.error('comms ' + name, err); } } finally { if (c) c.restore(); } }; }

  api.onSay = guard('onSay', onSay); api.box = box; api.overlay = guard('overlay', overlay); api.update = guard('update', update);
  api.reset = function () { says = {}; marks = []; boxes.length = 0; sig = {}; mapAt = spotAt = hudAt = -1; widths = {}; talking = false; };
  api.debug = { says: function () { return says; }, marks: function () { return marks; }, errors: errSeen, rects: function () { return hudRects; }, tap: null };      // tap(短句, 要讓開的地方, 面板)：測試量有沒有蓋到東西用
  return api;
});
