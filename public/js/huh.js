/*
 * PIXEL ARENA V0.32 - 頭上的「？」（PA.Huh）
 *
 * 最弱的那一級電腦（！？蛆蛆？！）恍神的時候會停下來原地轉圈，頭上冒出問號。伺服器只送「正在恍神」（快照 sx 的 LURE.HUH）。
 * 每一格都是分開畫的像素圖（FRAMES），不是把同一張圖搬來搬去：
 *   POP   冒出來：一點 → 拉長 → 撐開
 *   LOOP  晃：站直、往右歪、壓扁、往左歪
 *   END   散掉：裂成幾塊 → 剩下幾點
 * render.js 畫完血條之後叫 draw()。只算像素的部分（FRAMES、pixels）在 Node 也能載入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.PA = root.PA || {}; root.PA.Huh = factory(root); }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';
  // . 透明　o 黑框　y 黃　h 亮　s 暗
  var PAL = { o: '#14121c', y: '#ffd84a', h: '#fff7cf', s: '#d98f1f' };
  var FRAMES = [
    // 0 冒出來：一點
    ['.oo.',
     'ohyo',
     'oyso',
     '.oo.'],
    // 1 一點往上拉出一截
    ['..ooo.',
     '.ohyyo',
     'ohyoso',
     '.oosyo',
     '..oyo.',
     '..ooo.',
     '..oyo.',
     '..ooo.'],
    // 2 拉得又高又細
    ['..ooo..',
     '.ohhyo.',
     '.oyoyyo',
     '.oo.oyo',
     '....oyo',
     '...oyyo',
     '...oyo.',
     '..oyyo.',
     '..oyo..',
     '..oso..',
     '..ooo..',
     '..ohyo.',
     '..osyo.',
     '...oo..'],
    // 3 站直
    ['..ooooo..',
     '.ohhyyyo.',
     'ohyyoyyso',
     'oyyo.oyso',
     '.oo..oyso',
     '....oyyo.',
     '...oyyo..',
     '...oyso..',
     '...oooo..',
     '...ohyo..',
     '...oyso..',
     '....oo...'],
    // 4 往右歪
    ['....ooooo.',
     '...ohhyyyo',
     '..ohyyooyyo',
     '..oyyo.oyso',
     '..ooo.oyyo.',
     '.....oyyo..',
     '....oyso...',
     '...oyyo....',
     '...osso....',
     '..ooooo....',
     '.ohyo......',
     '.oyso......',
     '..oo.......'],
    // 5 壓扁
    ['..ooooooo..',
     '.ohhhyyyyo.',
     'ohyyoooyyso',
     'oyso...oyso',
     '.oo...oyyo.',
     '....ooyyo..',
     '....oyso...',
     '....oooo...',
     '....ohyso..',
     '....ooooo..'],
    // 6 往左歪
    ['.ooooo.....',
     'ohhyyyo....',
     'oyyoooyo...',
     'oyso..oyo..',
     '.oo...oyso.',
     '.....oyyo..',
     '....oyyo...',
     '....oyso...',
     '....osyo...',
     '.....ooooo.',
     '......ohyo.',
     '......oyso.',
     '.......oo..'],
    // 7 散掉：裂成幾塊
    ['.oo...oo...',
     'ohyo.oyso..',
     '.oo...oo...',
     '...........',
     'oo......oo.',
     'yo.....oyyo',
     '........oo.',
     '...oo......',
     '..oyso...o.',
     '...oo...oyo',
     '.........o.'],
    // 8 剩下幾點
    ['y.........h',
     '...........',
     '......y....',
     '...........',
     '...........',
     's..........',
     '..........y',
     '...........',
     '....h......',
     '...........',
     '..y......s.']
  ];
  var POP = [0, 1, 2], LOOP = [3, 4, 3, 5, 3, 6, 3, 5], END = [7, 8], POP_T = 0.06, LOOP_T = 0.13, END_T = 0.09;

  // 一格的像素：{ w, h, px: [[x, y, 顏色], …] }
  function pixels(i) {
    var F = FRAMES[i], w = 0, px = [], x, y;
    for (y = 0; y < F.length; y++) { w = Math.max(w, F[y].length); for (x = 0; x < F[y].length; x++) if (PAL[F[y][x]]) px.push([x, y, PAL[F[y][x]]]); }
    return { w: w, h: F.length, px: px };
  }

  var cache = [], seen = {};
  function img(i) {
    if (cache[i]) return cache[i];
    var P = pixels(i), c = root.document.createElement('canvas'), g; c.width = P.w; c.height = P.h; g = c.getContext('2d');
    P.px.forEach(function (p) { g.fillStyle = p[2]; g.fillRect(p[0], p[1], 1, 1); });
    return (cache[i] = c);
  }
  // 現在該畫哪一格（-1 = 不畫）。on = 這一刻正在恍神
  function frameAt(id, on, now) {
    var s = seen[id];
    if (on) {
      if (!s || s.off) s = seen[id] = { at: now, off: 0 };
      var t = now - s.at, p = Math.floor(t / POP_T);
      return p < POP.length ? POP[p] : LOOP[Math.floor((t - POP.length * POP_T) / LOOP_T) % LOOP.length];
    }
    if (!s) return -1;
    if (!s.off) s.off = now;
    var e = Math.floor((now - s.off) / END_T);
    if (e < END.length) return END[e];
    delete seen[id];
    return -1;
  }
  // e：這個人；(x, y)：頭頂（問號的底邊正中間）
  function draw(g, e, x, y, now) {
    var on = !!((e.lx || 0) & root.PA.CHARACTERS.lure.HUH) && e.alive;
    if (!on && !seen[e.id]) return;
    var i = frameAt(e.id, on, now); if (i < 0) return;
    var c = img(i);
    g.drawImage(c, Math.round(x) - (c.width >> 1), Math.round(y) - c.height);
  }

  return { FRAMES: FRAMES, POP: POP, LOOP: LOOP, END: END, pixels: pixels, frameAt: frameAt, draw: draw, reset: function () { seen = {}; } };
});
