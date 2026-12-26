/*
 * PIXEL ARENA - 最早的四個角色（吸血鬼、溫迪戈、巫妖、利刃）的 48×48 角色圖共用的畫法（V0.37，PA.Figure）
 *
 * 做法和 public/js/miko.js、yulefiend.js 一樣：把身體拆成立體的形狀（管子、橢圓球、一片布），擺好姿勢，八個方向一起從正上方投影，高的蓋住低的，再打光、描框。
 * 每一格姿勢都是重新擺、重新畫的，不是把同一張圖平移或縮放。用 skinwalker.js 的 kit 畫管子和球；這裡多的是：
 *   Stage      可以指定格子多大、整個人放大幾倍（溫迪戈吃了人會長大）、要畫哪幾個方向（長兵器一次只畫一個角度）
 *   cloth()    一片布（披風、長袍、風衣的下襬）：給一個 (u, v) → 位置的函式，自己算每一點朝哪裡，打出來的光才看得出皺褶
 *   maker()    一次畫一個姿勢（step()），或一口氣畫完（done()，遊戲裡由背景執行緒 quartworker.js 做）；one() 只畫其中一格
 *   single()   只畫一個角度，裁到剛好大小（長戟、長矛、長刀：長度超過格子，和身體分開畫，角度跟著準心）
 *
 * 只算像素（不碰 canvas），瀏覽器和 Node 都能載入。maker(…).done() 回傳的格式和 PA.Tall.build() 一樣，多 wp（每個姿勢的長兵器怎麼拿）。
 * 座標：f 往前、r 往右、u 往上（單位 = 像素；地面 u = 0）。方向 dir 的角度 = dir × 45°（0 = 朝右，順時針）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./skinwalker.js').kit);
  else { root.PA = root.PA || {}; root.PA.Figure = factory(root.PA.Skinwalker.kit); }
})(typeof self !== 'undefined' ? self : this, function (K) {
  'use strict';
  var LX = -0.5, LY = -0.45, LZ = 0.74;              // 光的方向（從畫面的左上方照下來；和 skinwalker.js 同一個）
  var EIGHT = []; for (var q8 = 0; q8 < 8; q8++) EIGHT.push(q8 * Math.PI / 4);

  function Stage(cell, scale, angles) {
    this.cell = cell; this.k = scale || 1; this.n = angles.length; this.mid = cell / 2; this.N = cell * cell;
    this.cs = angles.map(Math.cos); this.sn = angles.map(Math.sin); this.d = []; this.c = []; this.p = [];
    for (var i = 0; i < this.n; i++) { this.d.push(new Float32Array(this.N).fill(-1e9)); this.c.push(new Uint8Array(this.N * 3)); this.p.push(new Uint8Array(this.N)); }
  }
  Stage.prototype.clear = function () { for (var i = 0; i < this.n; i++) this.d[i].fill(-1e9); };
  ['tube', 'ball', 'dot', 'line'].forEach(function (m) { Stage.prototype[m] = K.Frame.prototype[m]; });
  Stage.prototype.put = function (P, pal, n, pid, bias) {
    var k = this.k, a = P[0] * k, b = P[1] * k, d = P[2] + (bias || 0), i, x, y, j, c, l, cs, sn, C = this.cell;
    for (i = 0; i < this.n; i++) {
      cs = this.cs[i]; sn = this.sn[i]; x = Math.floor(this.mid + a * cs - b * sn); y = Math.floor(this.mid + a * sn + b * cs);
      if (x < 0 || y < 0 || x >= C || y >= C) continue;
      j = y * C + x; if (d <= this.d[i][j]) continue;
      if (pal.fix) c = pal; else { l = (n[0] * cs - n[1] * sn) * LX + (n[0] * sn + n[1] * cs) * LY + n[2] * LZ; c = pal[l > 0.9 ? 3 : (l > 0.5 ? 2 : (l < 0.05 ? 0 : 1))]; }
      this.d[i][j] = d; this.c[i][j * 3] = c[0]; this.c[i][j * 3 + 1] = c[1]; this.c[i][j * 3 + 2] = c[2]; this.p[i][j] = pal.fix ? 99 : pid;
    }
  };
  // 模型裡的一個點 → 第 i 個方向那一格的像素
  Stage.prototype.px = function (P, i) { var k = this.k; return [Math.floor(this.mid + (P[0] * this.cs[i] - P[1] * this.sn[i]) * k), Math.floor(this.mid + (P[0] * this.sn[i] + P[1] * this.cs[i]) * k)]; };
  // 一片布：at(u, v) → 位置，u、v 都是 0 ~ 1；mat 是調色盤，或 (u, v, n) → 調色盤（回傳 null = 這裡是破洞）。nu、nv = 取樣幾格
  Stage.prototype.cloth = function (at, nu, nv, mat, pid) {
    var fn = typeof mat === 'function', row = [], i, j, k, e = this.k > 1.25 ? 1.3 : 1; nu = Math.ceil(nu * e); nv = Math.ceil(nv * e);
    for (i = 0; i <= nu; i++) { row.push([]); for (j = 0; j <= nv; j++) row[i].push(at(i / nu, j / nv)); }
    for (i = 0; i <= nu; i++) for (j = 0; j <= nv; j++) {
      var P = row[i][j]; if (!P) continue;
      var a = row[Math.min(nu, i + 1)][j] || P, b = row[Math.max(0, i - 1)][j] || P, c = row[i][Math.min(nv, j + 1)] || P, d = row[i][Math.max(0, j - 1)] || P, x = [a[0] - b[0], a[1] - b[1], a[2] - b[2]], y = [c[0] - d[0], c[1] - d[1], c[2] - d[2]];
      var n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], l = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1; if (n[2] < 0) l = -l;
      n = [n[0] / l, n[1] / l, n[2] / l]; k = fn ? mat(i / nu, j / nv, n) : mat; if (k) this.put(P, k, n, pid);
    }
  };
  // 第 i 個方向畫完了：分出不同節的內框、描外框，寫進一張大圖 out（寬 W 像素）的 (ox, oy)
  Stage.prototype.ink = function (i, out, W, ox, oy, solid, line) {
    var C = this.cell, D = this.d[i], c = this.c[i], p = this.p[i], x, y, j, o, sk, h;
    function on(q) { return D[q] > -1e8; }
    function under(q) { return D[q] - h > 2.2 && p[q] !== p[j]; }
    for (y = 0; y < C; y++) for (x = 0; x < C; x++) {
      j = y * C + x; o = (oy + y) * W + ox + x;
      if (on(j)) {
        h = D[j]; sk = p[j] < 90 && ((x > 0 && under(j - 1)) || (x < C - 1 && under(j + 1)) || (y > 0 && under(j - C)) || (y < C - 1 && under(j + C))) ? 0.6 : 1;
        out[o * 4] = c[j * 3] * sk; out[o * 4 + 1] = c[j * 3 + 1] * sk; out[o * 4 + 2] = c[j * 3 + 2] * sk; out[o * 4 + 3] = 255; if (solid) solid[o] = 1;
      } else if ((x > 0 && on(j - 1)) || (x < C - 1 && on(j + 1)) || (y > 0 && on(j - C)) || (y < C - 1 && on(j + C))) {
        out[o * 4] = line[0]; out[o * 4 + 1] = line[1]; out[o * 4 + 2] = line[2]; out[o * 4 + 3] = 255; if (solid) solid[o] = 1;
      }
    }
  };

  /*
   * 一整張圖集，一次畫一個姿勢。o = { cell, scale, poses, line 外框的顏色, draw(E, 第幾個姿勢, info), lift, ring, up }
   * draw 在 info 裡記的點（一個點或一排點）會換成每個方向那一格裡的像素；info.wp = 這個姿勢的長兵器怎麼拿（原樣留著）
   */
  function maker(o) {
    var C = o.cell || 48, w = o.poses * C, h = 8 * C, data = new Uint8ClampedArray(w * h * 4), solid = new Uint8Array(w * h), head = [], infoAll = [], wp = [], E = new Stage(C, o.scale || 1, EIGHT), at = 0, d;
    for (d = 0; d < 8; d++) { head.push([]); infoAll.push([]); }
    var T = { cell: C, ax: C / 2, ay: C / 2, up: o.up || 0, lift: o.lift || 8, ring: o.ring || 15, poses: o.poses, dirs: 8, w: w, h: h, data: data, solid: solid, head: head, info: infoAll, wp: wp, cig: null };
    // 畫一個姿勢（八個方向一起）。全部畫完回傳 true
    function step() {
      if (at >= o.poses) return true;
      var info = {}, i, I; E.clear(); o.draw(E, at, info); wp.push(info.wp || null); delete info.wp;
      for (i = 0; i < 8; i++) { E.ink(i, data, w, at * C, i * C, solid, o.line); I = points(E, i, info); head[i].push(I.head || null); infoAll[i].push(I); }
      return ++at >= o.poses;
    }
    return { step: step, done: function () { while (!step()); return T; }, one: function (pose, dir) { return one(o, pose, dir); } };
  }
  function points(S, i, info) {
    var I = {}, k; for (k in info) I[k] = !info[k] ? null : (typeof info[k][0] === 'number' ? S.px(info[k], i) : info[k].map(function (P) { return S.px(P, i); })); return I;
  }
  // 整張圖集還沒畫好、只要其中一格的時候（大廳的預覽、小頭像、倒在地上的樣子）：{ cell, d（RGBA）, info, wp }
  function one(o, pose, dir) {
    var C = o.cell || 48, S = new Stage(C, o.scale || 1, [EIGHT[dir]]), d = new Uint8ClampedArray(C * C * 4), info = {}, wp;
    o.draw(S, pose, info); wp = info.wp || null; delete info.wp; S.ink(0, d, C, 0, 0, null, o.line);
    return { cell: C, d: d, info: points(S, 0, info), wp: wp };
  }
  // 只畫一個角度、裁到剛好大小：{ w, h, d（RGBA）, x, y（原點在圖裡的位置）}
  function single(cell, scale, ang, line, draw) {
    var E = new Stage(cell, scale, [ang]), d = new Uint8ClampedArray(cell * cell * 4), x, y, x0 = cell, y0 = cell, x1 = -1, y1 = -1;
    draw(E); E.ink(0, d, cell, 0, 0, null, line);
    for (y = 0; y < cell; y++) for (x = 0; x < cell; x++) if (d[(y * cell + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return { w: 1, h: 1, d: new Uint8ClampedArray(4), x: 0, y: 0 };
    var w = x1 - x0 + 1, h = y1 - y0 + 1, r = new Uint8ClampedArray(w * h * 4);
    for (y = 0; y < h; y++) r.set(d.subarray(((y + y0) * cell + x0) * 4, ((y + y0) * cell + x0 + w) * 4), y * w * 4);
    return { w: w, h: h, d: r, x: cell / 2 - x0, y: cell / 2 - y0 };
  }
  // 每個像素是第幾種顏色（和 sprites.js 的 keep() 同一個格式，在背景執行緒先算好）；超過 255 種回傳 ix: null
  function index(data) {
    var n = data.length / 4, ix = new Uint8Array(n), pal = new Uint8ClampedArray(1024), pm = {}, pn = 1, last = -1, li = 0, i, k, c;
    for (i = 0; i < n; i++) { k = i * 4; if (!data[k + 3]) continue; c = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2]; if (c !== last) { last = c; li = pm[c]; if (!li) { if (pn > 255) return { ix: null, pal: null }; li = pm[c] = pn++; pal[li * 4] = data[k]; pal[li * 4 + 1] = data[k + 1]; pal[li * 4 + 2] = data[k + 2]; pal[li * 4 + 3] = 255; } } ix[i] = li; }
    return { ix: ix, pal: pal };
  }
  function pal4(c, a, b, d, e) { return [K.mul(c, a), K.mul(c, b), K.mul(c, d), K.mul(c, e)]; }
  return { kit: K, Stage: Stage, maker: maker, single: single, index: index, pal4: pal4 };
});
