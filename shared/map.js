/*
 * PIXEL ARENA - 地圖引擎與碰撞（伺服器與瀏覽器共用）
 *
 * 地圖用程式建出來，每格 16 px。伺服器用它做權威碰撞與彈道判定，
 * 瀏覽器用同一份資料畫圖與預測移動，所以兩邊永遠一致。
 *
 * V0.2：改成「地圖工廠」。createMap(def) 會回傳一張獨立的地圖（各自的碰撞資料、
 * 重生點、補給箱、物品刷新點）。這個檔案本身內建 V0.1 的「都市廢墟」，
 * 其餘四張新地圖在 shared/maps.js。
 *
 * 地磚字元：
 *   '#' 建築牆（擋人、擋子彈）      'X' 實心廢墟／岩壁（擋人、擋子彈）
 *   '~' 坑洞積水（擋人、不擋子彈）
 *   def.gap 指定的字元 = 半空（V0.60，東京塔外面的 'V'）：走路會在邊緣停住、不擋子彈；loose = true 的時候（伺服器在算擊退、拉扯、衝刺、瞬移）當作不存在，所以出得去、掉得下去
 *   可以走的地面（只影響外觀）：'.' 馬路  ':' 人行道  '_' 室內地板  ',' 泥土碎石  '+' 廣場地磚
 *                              'c' 水泥地  '=' 金屬板  'g' 草地  's' 沙地
 *                              （劇本的地圖自己畫，字元的意思寫在那張地圖的檔案裡：shared/pass.js）
 * 物件（車、路障、箱子、貨櫃、沙包、機具、柱子、補給箱）是獨立的矩形，全部擋人也擋子彈。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./config.js'));
  else { root.PA = root.PA || {}; root.PA.MAP_ENGINE = factory(root.PA.CFG); }
})(typeof self !== 'undefined' ? self : this, function (CFG) {
  'use strict';

  var T = CFG.TILE;
  var CELL = 32; // 空間索引的格子大小

  /*
   * def: { id, name, theme, W, H, build(h) }
   * build(h) 裡可以用的工具（座標單位是「格」，物件座標是中心點、可帶小數）：
   *   h.fill(x0,y0,x1,y1,c)  h.hollow(x0,y0,x1,y1,floor)  h.set(x,y,c)
   *   h.carH/carV(cx,cy,v)  h.barH/barV(cx,cy)  h.crate(cx,cy,v)  h.barrel(cx,cy)
   *   h.containerH/containerV(cx,cy,v)  h.sandH/sandV(cx,cy)  h.machine(cx,cy,v)  h.pillar(cx,cy)
   *   h.supply(cx,cy)   補給箱（按 F：回血並補滿備彈）
   *   h.spawn(cx,cy)    重生點
   *   h.item(cx,cy,kind,sub)  物品刷新點；kind: 'weapon' | 'ammo' | 'med' | 'armor' | 'throw'
   *                           sub: 指定武器 id（weapon）或投擲物 id（throw），不寫就由伺服器輪流出
   *   h.mark(type,a,b,c,style) 路面標線（只影響外觀）：'dashH' y,x0,x1 | 'dashV' x,y0,y1 | 'zebraV' x,y0,y1 | 'zebraH' y,x0,x1（像素）
   * 劇本的地圖（V0.13）多的工具，對戰地圖用不到：
   *   h.deco(type,cx,cy,w,h,v)      只畫、不擋人的擺設（w、h 是像素）
   *   h.lamp(cx,cy,r,kind,till)     燈火：照亮半徑 r 格；till = 亮到第幾個階段（1～3）
   *   h.zone(id,x0,y0,x1,y1,opt)    有名字的區域（含牆）；opt.roof = 有屋頂的房間（人在外面時看不到裡面）、opt.doors = 屬於它的門
   *   h.veil(cx,cy,w,h)             固定的布幕（V0.54，歌劇院；w、h 是像素）：擋視線，不擋人也不擋子彈。隔著布幕的兩個人看不到對方（和煙霧一樣由伺服器藏起來）
   *   h.door(id,type,cx,cy,w,h,v)   可以開關的東西（門、雪堆；V0.54 水晶燈的殘骸）：關著擋人，開了就不擋。狀態用 setDoor／doorBits／setDoorBits 改，每張地圖各自一份
   */
  function createMap(def) {
  var W = def.W, H = def.H, GAP = def.gap || null;      // gap（V0.60）：這張地圖用哪個字元當半空（沒寫 = 沒有；賭場的 'V' 是普通的地板）
  function build() {
    var g = [], x, y;
    for (y = 0; y < H; y++) { g.push([]); for (x = 0; x < W; x++) g[y].push(def.base || ':'); }
    var objects = [], spawns = [], supplies = [], items = [], marks = [], decos = [], lamps = [], zones = [], doors = [], veils = [];
    function fill(x0, y0, x1, y1, c) {
      for (var yy = y0; yy <= y1; yy++) for (var xx = x0; xx <= x1; xx++) g[yy][xx] = c;
    }
    function obj(type, cx, cy, w, h, variant) {
      objects.push({ type: type, x: Math.round(cx * T - w / 2), y: Math.round(cy * T - h / 2), w: w, h: h, v: variant || 0 });
    }
    var h = {
      W: W, H: H, T: T,
      fill: fill,
      hollow: function (x0, y0, x1, y1, floor) { fill(x0, y0, x1, y1, '#'); fill(x0 + 1, y0 + 1, x1 - 1, y1 - 1, floor || '_'); },
      set: function (xx, yy, c) { g[yy][xx] = c; },
      get: function (xx, yy) { return g[yy][xx]; },
      obj: obj,
      carH: function (cx, cy, v) { obj('car', cx, cy, 30, 14, v); },
      carV: function (cx, cy, v) { obj('car', cx, cy, 14, 30, v); },
      barH: function (cx, cy) { obj('barrier', cx, cy, 16, 6); },
      barV: function (cx, cy) { obj('barrier', cx, cy, 6, 16); },
      crate: function (cx, cy, v) { obj('crate', cx, cy, 12, 12, v); },
      barrel: function (cx, cy) { obj('barrel', cx, cy, 8, 8); },
      containerH: function (cx, cy, v) { obj('container', cx, cy, 34, 14, v); },
      containerV: function (cx, cy, v) { obj('container', cx, cy, 14, 34, v); },
      sandH: function (cx, cy) { obj('sandbag', cx, cy, 18, 7); },
      sandV: function (cx, cy) { obj('sandbag', cx, cy, 7, 18); },
      machine: function (cx, cy, v) { obj('machine', cx, cy, 22, 14, v); },
      pillar: function (cx, cy) { obj('pillar', cx, cy, 10, 10); },
      supply: function (cx, cy) { supplies.push({ x: cx * T, y: cy * T }); obj('supply', cx, cy, 10, 10, supplies.length - 1); },
      spawn: function (cx, cy) { spawns.push({ x: cx * T, y: cy * T }); },
      item: function (cx, cy, kind, sub) { items.push({ x: cx * T, y: cy * T, kind: kind, sub: sub || null }); },
      mark: function (type, a, b, c, style) { marks.push([type, a, b, c, style || 'lane']); },
      deco: function (type, cx, cy, w, hh, v) { decos.push({ type: type, x: Math.round(cx * T - w / 2), y: Math.round(cy * T - hh / 2), w: w, h: hh, v: v || 0 }); },
      lamp: function (cx, cy, r, kind, till) { lamps.push({ x: cx * T, y: cy * T, r: r * T, kind: kind || 'lantern', till: till || 1 }); },
      zone: function (id, x0, y0, x1, y1, o) { zones.push({ id: id, x: x0 * T, y: y0 * T, w: (x1 - x0 + 1) * T, h: (y1 - y0 + 1) * T, roof: !!(o && o.roof), doors: (o && o.doors) || [] }); },
      veil: function (cx, cy, w, hh) { veils.push({ x: Math.round(cx * T - w / 2), y: Math.round(cy * T - hh / 2), w: w, h: hh }); },
      door: function (id, type, cx, cy, w, hh, v) { doors.push({ id: id, type: type, x: Math.round(cx * T - w / 2), y: Math.round(cy * T - hh / 2), w: w, h: hh, v: v || 0, open: false }); }
    };
    def.build(h);
    return { g: g, objects: objects, spawns: spawns, supplies: supplies, items: items, marks: marks, decos: decos, lamps: lamps, zones: zones, doors: doors, veils: veils };
  }

  // ---------- 把地磚合併成矩形 ----------
  function solidClass(c) { return (c === '#' || c === 'X') ? 2 : (c === '~' ? 1 : (GAP && c === GAP ? 3 : 0)); }

  function mergeTiles(g) {
    var rects = [], open = {}, y, x;
    for (y = 0; y < H; y++) {
      var runs = [];
      x = 0;
      while (x < W) {
        var cls = solidClass(g[y][x]);
        if (!cls) { x++; continue; }
        var x0 = x;
        while (x < W && solidClass(g[y][x]) === cls) x++;
        runs.push({ x0: x0, x1: x - 1, cls: cls });
      }
      var next = {};
      for (var i = 0; i < runs.length; i++) {
        var r = runs[i], key = r.x0 + '_' + r.x1 + '_' + r.cls;
        if (open[key]) { open[key].h += T; next[key] = open[key]; }
        else {
          var rect = { x: r.x0 * T, y: y * T, w: (r.x1 - r.x0 + 1) * T, h: T, bullet: r.cls === 2, type: r.cls === 2 ? 'wall' : (r.cls === 3 ? 'void' : 'pit') };
          if (r.cls === 3) { rect.gap = true; hasGap = true; }
          rects.push(rect); next[key] = rect;
        }
      }
      open = next;
    }
    return rects;
  }

  var hasGap = false, loose = false;      // V0.60：這張地圖有沒有半空；loose = 現在半空擋不擋人
  var raw = build();
  var rects = mergeTiles(raw.g);
  var objStart = rects.length;
  raw.objects.forEach(function (o, i) {
    rects.push({ x: o.x, y: o.y, w: o.w, h: o.h, bullet: true, type: o.type, obj: i });
  });
  // 可以開關的東西（V0.13）：一樣是矩形，off = 開著（不擋人、不擋子彈）
  var doorById = {};
  raw.doors.forEach(function (d) {
    d.rect = { x: d.x, y: d.y, w: d.w, h: d.h, bullet: true, type: 'door', off: false };
    rects.push(d.rect); doorById[d.id] = d;
  });
  function setDoor(id, open) { var d = doorById[id]; if (!d || d.open === !!open) return false; d.open = d.rect.off = !!open; return true; }
  function doorBits() { var b = 0; for (var i = 0; i < raw.doors.length; i++) if (raw.doors[i].open) b |= 1 << i; return b; }
  function setDoorBits(b) { for (var i = 0; i < raw.doors.length; i++) setDoor(raw.doors[i].id, !!(b & (1 << i))); }

  // ---------- 空間索引 ----------
  var GW = Math.ceil(W * T / CELL), GH = Math.ceil(H * T / CELL);
  var grid = [];
  for (var gi = 0; gi < GW * GH; gi++) grid.push([]);
  rects.forEach(function (r, idx) {
    var cx0 = Math.max(0, Math.floor(r.x / CELL)), cx1 = Math.min(GW - 1, Math.floor((r.x + r.w - 0.001) / CELL));
    var cy0 = Math.max(0, Math.floor(r.y / CELL)), cy1 = Math.min(GH - 1, Math.floor((r.y + r.h - 0.001) / CELL));
    for (var cy = cy0; cy <= cy1; cy++) for (var cx = cx0; cx <= cx1; cx++) grid[cy * GW + cx].push(idx);
  });
  var stamp = new Int32Array(rects.length), stampId = 0;

  function forRects(x0, y0, x1, y1, fn) {
    stampId++;
    var cx0 = Math.max(0, Math.floor(x0 / CELL)), cx1 = Math.min(GW - 1, Math.floor(x1 / CELL));
    var cy0 = Math.max(0, Math.floor(y0 / CELL)), cy1 = Math.min(GH - 1, Math.floor(y1 / CELL));
    for (var cy = cy0; cy <= cy1; cy++) for (var cx = cx0; cx <= cx1; cx++) {
      var cell = grid[cy * GW + cx];
      for (var i = 0; i < cell.length; i++) {
        var idx = cell[i];
        if (stamp[idx] === stampId) continue;
        stamp[idx] = stampId;
        fn(rects[idx], idx);
      }
    }
  }

  // 圓形 vs 所有擋人的矩形：把圓推出來。out = {x, y}
  var tmp = { x: 0, y: 0 };
  function resolveCircle(x, y, r, out) {
    out = out || tmp;
    for (var iter = 0; iter < 3; iter++) {
      var moved = false;
      forRects(x - r, y - r, x + r, y + r, function (rc) {
        if (rc.off || (loose && rc.gap)) return;
        var cx = x < rc.x ? rc.x : (x > rc.x + rc.w ? rc.x + rc.w : x);
        var cy = y < rc.y ? rc.y : (y > rc.y + rc.h ? rc.y + rc.h : y);
        var dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) return;
        if (d2 > 1e-9) {
          var d = Math.sqrt(d2), push = r - d;
          x += dx / d * push; y += dy / d * push;
        } else {
          // 圓心在矩形裡面：往最近的邊推出去
          var l = x - rc.x, rr = rc.x + rc.w - x, t = y - rc.y, b = rc.y + rc.h - y;
          var m = Math.min(l, rr, t, b);
          if (m === l) x = rc.x - r; else if (m === rr) x = rc.x + rc.w + r;
          else if (m === t) y = rc.y - r; else y = rc.y + rc.h + r;
        }
        moved = true;
      });
      if (!moved) break;
    }
    out.x = x; out.y = y;
    return out;
  }

  // 移動圓形（長距離會拆成小步，避免穿牆）
  function moveCircle(x, y, dx, dy, r, out) {
    out = out || tmp;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(1, Math.ceil(dist / (r * 0.8)));
    var sx = dx / steps, sy = dy / steps;
    for (var i = 0; i < steps; i++) {
      resolveCircle(x + sx, y + sy, r, out);
      x = out.x; y = out.y;
    }
    out.x = x; out.y = y;
    return out;
  }

  function circleBlocked(x, y, r) {
    var hit = false;
    forRects(x - r, y - r, x + r, y + r, function (rc) {
      if (hit || rc.off || (loose && rc.gap)) return;
      var cx = x < rc.x ? rc.x : (x > rc.x + rc.w ? rc.x + rc.w : x);
      var cy = y < rc.y ? rc.y : (y > rc.y + rc.h ? rc.y + rc.h : y);
      var dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < r * r - 1e-6) hit = true;
    });
    return hit;
  }

  // 線段 vs 擋子彈的矩形。回傳 null 或 {t, x, y, nx, ny, rect}，t 介於 0~1。
  function raycast(x0, y0, x1, y1) {
    var best = null, dx = x1 - x0, dy = y1 - y0;
    forRects(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), function (rc) {
      if (!rc.bullet || rc.off) return;
      var tmin = 0, tmax = 1, nx = 0, ny = 0, t1, t2, n;
      if (Math.abs(dx) < 1e-9) { if (x0 < rc.x || x0 > rc.x + rc.w) return; }
      else {
        t1 = (rc.x - x0) / dx; t2 = (rc.x + rc.w - x0) / dx; n = -1;
        if (t1 > t2) { var s = t1; t1 = t2; t2 = s; n = 1; }
        if (t1 > tmin) { tmin = t1; nx = n; ny = 0; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return;
      }
      if (Math.abs(dy) < 1e-9) { if (y0 < rc.y || y0 > rc.y + rc.h) return; }
      else {
        t1 = (rc.y - y0) / dy; t2 = (rc.y + rc.h - y0) / dy; n = -1;
        if (t1 > t2) { var s2 = t1; t1 = t2; t2 = s2; n = 1; }
        if (t1 > tmin) { tmin = t1; nx = 0; ny = n; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) return;
      }
      if (!best || tmin < best.t) best = { t: tmin, nx: nx, ny: ny, rect: rc };
    });
    if (best) { best.x = x0 + dx * best.t; best.y = y0 + dy * best.t; }
    return best;
  }

  function lineOfSight(x0, y0, x1, y1) { return !raycast(x0, y0, x1, y1); }

  // 兩點之間有沒有隔著布幕（V0.54）：貼得很近（VEIL_NEAR）就看得到
  var VEIL_NEAR = 26;
  function veiled(x0, y0, x1, y1) {
    var l = raw.veils, dx = x1 - x0, dy = y1 - y0, i, k, a, b, t0, t1, p, u, lo, hi;
    if (!l.length || dx * dx + dy * dy <= VEIL_NEAR * VEIL_NEAR) return false;
    for (i = 0; i < l.length; i++) {
      t0 = 0; t1 = 1;
      for (k = 0; k < 2; k++) {
        p = k ? y0 : x0; u = k ? dy : dx; lo = k ? l[i].y : l[i].x; hi = lo + (k ? l[i].h : l[i].w);
        if (Math.abs(u) < 1e-9) { if (p < lo || p > hi) { t0 = 2; break; } continue; }
        a = (lo - p) / u; b = (hi - p) / u; if (a > b) { var s = a; a = b; b = s; }
        if (a > t0) t0 = a; if (b < t1) t1 = b;
      }
      if (t0 <= t1) return true;
    }
    return false;
  }

  /*
   * 玩家移動一步（固定步長 CFG.DT）。伺服器與客戶端預測都用這個函式，
   * 所以同樣的輸入一定得到同樣的結果。
   *   p: { x, y, st(體力), ex(是否力竭) }  會被直接修改
   *   bits: 輸入位元   speedMult: 速度倍率（武器、舉盾、蓄力…）   canSprint: 目前能否衝刺
   *   eq: 裝備的體力倍率 { drainMult, regenMult }，可省略
   */
  // 穿牆的移動（V0.9.1，角色的 phase）：不撞牆和掩體，只夾在地圖最外圈的牆裡面
  var phaseOut = { x: 0, y: 0 };
  function movePhase(x, y, dx, dy, r, out) {
    out = out || phaseOut;
    var b = def.floorAt ? def.tokyo.floors[def.floorAt(x, y)] : null;      // V0.60：分樓層的地圖——夾在自己這一層的外牆裡面，不會穿到隔壁層
    if (b) { out.x = Math.max(b.x + T + r, Math.min(b.x + b.w - T - r, x + dx)); out.y = Math.max(b.y + T + r, Math.min(b.y + b.h - T - r, y + dy)); return out; }
    out.x = Math.max(T + r, Math.min(W * T - T - r, x + dx));
    out.y = Math.max(T + r, Math.min(H * T - T - r, y + dy));
    return out;
  }
  /*
   * V0.60：半空。sunk(x, y) = 身體中心離「踩得到的地方」還差多少（<= 0 = 還踩著，數字是離邊緣多遠，最遠看 HANG）
   * 走路（stepPlayer）不會讓這個數字變大到超過 0，所以怎麼按都走不下去；已經被打到邊緣外面一點點的人，走路只會往裡面走
   */
  var HANG = 4;
  function gapAt(x, y) { var row = raw.g[Math.floor(y / T)]; return !!row && row[Math.floor(x / T)] === GAP; }
  function sunk(x, y) {
    if (!hasGap) return -HANG;
    var tx = Math.floor(x / T), ty = Math.floor(y / T), best = 1e9, i, j, inV = gapAt(x, y);
    for (j = ty - 1; j <= ty + 1; j++) for (i = tx - 1; i <= tx + 1; i++) {
      var row = raw.g[j]; if (!row || row[i] === undefined || (row[i] === GAP) === inV) continue;
      var dx = x - Math.max(i * T, Math.min(i * T + T, x)), dy = y - Math.max(j * T, Math.min(j * T + T, y)), d = Math.sqrt(dx * dx + dy * dy); if (d < best) best = d;
    }
    return inV ? Math.min(best, T) : -Math.min(best, HANG);
  }
  function walkGap(p, o) {
    var cap = Math.max(-HANG, sunk(p.x, p.y)) + 1e-6, X = o.x, Y = o.y;
    if (sunk(X, Y) <= cap) return o;
    if (sunk(X, p.y) <= cap) { o.y = p.y; return o; }
    if (sunk(p.x, Y) <= cap) { o.x = p.x; return o; }
    o.x = p.x; o.y = p.y; return o;
  }
  /*
   * 車輛（V0.64，角色資料的 vehicle → eq.car；伺服器和瀏覽器的移動預測共用）：W／S 是油門和倒車，A／D 是車身往左、往右轉，有慣性。
   *   p.ch 車頭方向（弧度）、p.cvx / p.cvy 速度（px/s）。這三個數字跟著玩家走，伺服器每一次快照都送給本人（me.car）。
   *   speedMult = moveMods 算出來的倍率（角色的移速、緩速都在裡面）；0 = 動不了（暈眩、定身、被抓住）：速度直接歸零。
   *   eq.cap = 這一刻的最高速度再乘多少（「全速」、開著後門；沒寫 = 1）；eq.acc = 加速再乘多少（「全速」）。
   *   最高速度 = BASE_SPEED × speedMult × cap；倒車 = 它的 reverse 倍；靜止到全速 accelTime 秒。
   *   轉向：原地最快（turn 度／秒），越快越慢（turnFast）。車身轉了，原本的速度不會馬上跟著轉——垂直車身的那一部分照 grip 慢慢消掉，
   *   速度越快抓地越差（gripFast），所以高速轉彎會側滑。
   *   撞牆：撞進牆的那一部分速度沒了；撞得夠正（損失超過 crash 成）而且夠快（撞掉的速度超過 crashSpeed）整個歸零——很慢的時候只會貼著牆滑，不然卡在門框上出不來。p.bump = 這一步撞掉了多少速度（px/s，沒撞 = 0；只給音效用）。
   * 不看體力、不能衝刺。
   */
  var D2R = Math.PI / 180;
  function stepCar(p, bits, speedMult, eq) {
    var IN = CFG.IN, DT = CFG.DT, C = eq.car;
    var th = ((bits & IN.UP) ? 1 : 0) - ((bits & IN.DOWN) ? 1 : 0), tn = ((bits & IN.RIGHT) ? 1 : 0) - ((bits & IN.LEFT) ? 1 : 0);
    if (typeof p.ch !== 'number') { p.ch = 0; p.cvx = 0; p.cvy = 0; }
    p.st = (eq && eq.stMax) || CFG.STAMINA_MAX; p.ex = 0; p.sprinting = false; p.bump = 0;
    if (!(speedMult > 0)) { p.cvx = 0; p.cvy = 0; p.moving = false; return p; }
    var top = CFG.BASE_SPEED * speedMult * (eq.cap || 1), rev = top * C.reverse, ref = CFG.BASE_SPEED * (eq.moveMult || 1);
    var c = Math.cos(p.ch), s = Math.sin(p.ch), f = p.cvx * c + p.cvy * s, k = Math.min(1, Math.abs(f) / (ref || 1));
    if (tn) {
      p.ch += tn * (C.turn + (C.turnFast - C.turn) * k) * D2R * DT;
      if (p.ch > Math.PI) p.ch -= Math.PI * 2; else if (p.ch <= -Math.PI) p.ch += Math.PI * 2;
      c = Math.cos(p.ch); s = Math.sin(p.ch); f = p.cvx * c + p.cvy * s;
    }
    var l = -p.cvx * s + p.cvy * c, acc = ref / C.accelTime * (eq.acc || 1) * DT, brk = C.brake * DT;
    if (th > 0) f = f < 0 ? Math.min(0, f + brk) : (f > top ? Math.max(top, f - brk) : Math.min(top, f + acc));
    else if (th < 0) f = f > 0 ? Math.max(0, f - brk) : (f < -rev ? Math.min(-rev, f + brk) : Math.max(-rev, f - acc));
    else f = f > 0 ? Math.max(0, f - C.coast * DT) : Math.min(0, f + C.coast * DT);
    if (f > top) f = Math.max(top, f - brk);
    l *= Math.exp(-(C.grip + (C.gripFast - C.grip) * k) * DT);
    if (Math.abs(l) < 0.5) l = 0;
    p.cvx = f * c - l * s; p.cvy = f * s + l * c;
    var dx = p.cvx * DT, dy = p.cvy * DT, mv = Math.sqrt(dx * dx + dy * dy);
    if (mv > 1e-6) {
      var was = loose; if (hasGap) loose = true;
      var pr = (eq && eq.r) || CFG.PLAYER_R, o = moveCircle(p.x, p.y, dx, dy, pr);
      if (hasGap) { loose = was; o = walkGap(p, o); }
      var ax = o.x - p.x, ay = o.y - p.y, lx = dx - ax, ly = dy - ay, lost = Math.sqrt(lx * lx + ly * ly);
      if (lost > 0.02) {
        p.bump = lost / DT;
        /*
         * 撞到東西（V0.64.3 改過：原本擦到一點點就整個歸零，正對著箱子、柱子會整輛停住）：
         *   1. 踩著油門、幾乎被擋死（順著滑不動）：看左右 assist px 以內有沒有過得去的地方——箱子、桶子、柱子這種小東西，或只比車寬一點點的門框。
         *      有就往那一邊滑過去（速度 = slide 和「現在車速 × slideK」取大的），往前的速度留下 keep 成，繞過去之後接著開；正在轉向就先看轉的那一邊。
         *   2. 沒有路可以繞、而且撞得夠正（撞掉的超過 crash 成、超過 crashSpeed）：速度歸零——正面撞上一整面牆。
         *   3. 其他（斜斜擦到牆）：順著牆滑。踩著油門的時候往前的速度留著，只是上限降低（× (1 − scrape × 撞掉的比例)）；沒踩油門就只剩順著牆的那一部分。
         */
        var am = Math.sqrt(ax * ax + ay * ay), side = 0, hard = lost > mv * C.crash && p.bump > C.crashSpeed;
        if (th && C.slide > 0 && C.assist > 0 && (am < mv * 0.35 || hard)) {      // hard：本來會算成撞牆的（擦到箱子的角也是）——旁邊有路就不算，往前要多看一段，免得斜斜撞牆也當成有路
          var hx = th > 0 ? c : -c, hy = th > 0 ? s : -s, kk, sd, tx, ty, first = tn ? (th > 0 ? tn : -tn) : 1, look = am < mv * 0.35 ? 8 : 16;
          for (kk = 3; kk <= C.assist && !side; kk += 3) for (sd = first; !side; sd = -sd) {
            tx = o.x - hy * kk * sd; ty = o.y + hx * kk * sd;
            if (!circleBlocked(tx, ty, pr) && !circleBlocked(tx + hx * look, ty + hy * look, pr)) side = sd;
            if (sd !== first) break;
          }
          if (side) {
            var sl = Math.max(C.slide, Math.abs(f) * C.slideK) * DT, ox = o.x, oy = o.y, o2 = moveCircle(ox, oy, -hy * side * sl, hx * side * sl, pr);
            if (hasGap) o2 = walkGap({ x: ox, y: oy }, o2);
            o = o2; var fk = Math.max(-top * C.keep, Math.min(top * C.keep, f)); p.cvx = fk * c; p.cvy = fk * s;
          }
        }
        if (!side) {
          if (hard) { p.cvx = 0; p.cvy = 0; }
          else if (th && am > mv * 0.2) {                  // 踩著油門擦牆：引擎照樣往車頭的方向推，擦得越正上限越低；實際走的是順著牆的那一部分
            var ratio = lost / mv, cap = top * (1 - C.scrape * ratio), f2;
            if (ratio > C.crash) cap = Math.min(cap, 0.9 * C.crashSpeed / ratio);      // 很正的角度：壓在「會算成撞牆」的速度以下，慢慢蹭過去，不要一下衝一下停
            f2 = Math.max(-cap, Math.min(cap, f)); p.cvx = f2 * c; p.cvy = f2 * s;
          }
          else { p.cvx = ax / DT; p.cvy = ay / DT; }
        }
      }
      p.x = o.x; p.y = o.y;
    }
    p.moving = p.cvx * p.cvx + p.cvy * p.cvy > 16;
    return p;
  }
  /*
   * 車輛的「往這個方向開」：手機的搖桿、電腦對手給的是方向，換成 W／S／A／D。回傳輸入位元（只有方向的那四個）。
   *   ch 現在的車頭方向、want 想去的方向（弧度）、speed 現在往前的速度（px/s；倒車中給 0）；back = 可以用倒車（想去的方向在正後方的時候）。
   * 差一點點就不轉（不然會左右抖）；差一些就放開油門邊滑邊轉；差很多而且還很快就先煞車，停下來原地轉——不然會甩出去。
   */
  function carSteer(ch, want, speed, back) {
    var IN = CFG.IN, d = want - ch, bits = 0;
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    var a = Math.abs(d);
    if (back && a > 2.5) {                                  // 幾乎在正後方：直接倒車，車尾對著那邊
      var r = d > 0 ? d - Math.PI : d + Math.PI;
      if (Math.abs(r) > 0.07) bits |= r > 0 ? IN.RIGHT : IN.LEFT;
      return bits | IN.DOWN;
    }
    if (a > 0.05) bits |= d > 0 ? IN.RIGHT : IN.LEFT;
    if (a < 0.4 || (a < 1 && speed < 35)) bits |= IN.UP;   // 對得差不多才踩油門；差一些就慢慢邊走邊轉
    else if (a > 1 && speed > 45) bits |= IN.DOWN;          // 差很多而且還很快：先煞車，停下來原地轉
    return bits;
  }
  function stepPlayer(p, bits, speedMult, canSprint, eq) {
    if (eq && eq.car) return stepCar(p, bits, speedMult, eq);
    if (api.ground && !(eq && eq.phase)) speedMult *= api.ground(p.x, p.y);      // V0.73：地形（戰壕的鐵絲網、彈坑的坑緣）；離地漂浮的人、車輛不受影響
    var IN = CFG.IN, DT = CFG.DT;
    var mx = ((bits & IN.RIGHT) ? 1 : 0) - ((bits & IN.LEFT) ? 1 : 0);
    var my = ((bits & IN.DOWN) ? 1 : 0) - ((bits & IN.UP) ? 1 : 0);
    var moving = (mx !== 0 || my !== 0) && speedMult > 0;
    var sprint = moving && (bits & IN.SPRINT) !== 0 && canSprint && !p.ex && p.st > 0;
    if (sprint) {
      p.st -= CFG.STAMINA_DRAIN * (eq ? eq.drainMult : 1) * DT;
      if (p.st <= 0) { p.st = 0; p.ex = 1; }
    } else {
      p.st = Math.min((eq && eq.stMax) || CFG.STAMINA_MAX, p.st + CFG.STAMINA_REGEN * (eq ? eq.regenMult : 1) * DT);   // 體力上限看角色（eq.stMax）
      if (p.ex && p.st >= CFG.STAMINA_RECOVER) p.ex = 0;
    }
    if (moving) {
      var k = (mx !== 0 && my !== 0) ? 0.7071067811865476 : 1;
      var sp = CFG.BASE_SPEED * speedMult * (sprint ? CFG.SPRINT_MULT : 1) * DT * k;
      var was = loose; if (hasGap) loose = true;                      // 半空不當牆算（不然會把人推回去、抵消擊退），改由 walkGap 擋
      var pr = (eq && eq.r) || CFG.PLAYER_R, o = eq && eq.phase ? movePhase(p.x, p.y, mx * sp, my * sp, pr) : moveCircle(p.x, p.y, mx * sp, my * sp, pr);   // phase（V0.9.1）：穿牆
      if (hasGap) { loose = was; o = walkGap(p, o); }
      p.x = o.x; p.y = o.y;
    }
    p.moving = moving; p.sprinting = sprint;
    return p;
  }

  var api = {
    id: def.id, name: def.name, theme: def.theme || def.id,
    ground: null,                                                               // V0.73：走在 (x, y) 的速度倍率；shared/maps.js 接上，沒有 = 哪裡都一樣
    W: W, H: H, T: T, PW: W * T, PH: H * T,
    tiles: raw.g, objects: raw.objects, spawns: raw.spawns, supplies: raw.supplies, items: raw.items, marks: raw.marks,
    rects: rects, objStart: objStart,
    decos: raw.decos, lamps: raw.lamps, zones: raw.zones, doors: raw.doors,      // V0.13：劇本的地圖才有內容
    setDoor: setDoor, doorBits: doorBits, setDoorBits: setDoorBits, door: function (id) { return doorById[id] || null; },
    resolveCircle: resolveCircle, moveCircle: moveCircle, movePhase: movePhase, circleBlocked: circleBlocked,
    veils: raw.veils, veiled: veiled,
    // V0.60：鏡頭中心夾在哪裡（hw、hh = 畫面一半）：分樓層的地圖夾在自己這一層，比畫面小的那一邊就置中
    clampView: function (x, y, hw, hh) {
      var b = def.floorAt ? def.tokyo.floors[def.floorAt(x, y)] : null, x0 = b ? b.x : 0, y0 = b ? b.y : 0, w = b ? b.w : W * T, h = b ? b.h : H * T;
      return { x: b && w < hw * 2 ? x0 + w / 2 : Math.max(x0 + hw, Math.min(Math.max(x0 + hw, x0 + w - hw), x)), y: b && h < hh * 2 ? y0 + h / 2 : Math.max(y0 + hh, Math.min(Math.max(y0 + hh, y0 + h - hh), y)) };
    },
    floorOf: function (x, y) { return def.floorAt ? def.floorAt(x, y) : 0; },
    hasGap: hasGap, sunk: sunk, gapAt: gapAt,                                   // V0.60：半空
    get loose() { return loose; }, set loose(v) { loose = !!v && hasGap; },
    raycast: raycast, lineOfSight: lineOfSight, stepPlayer: stepPlayer, carSteer: carSteer,      // carSteer：V0.64
    ascii: function () { return raw.g.map(function (r) { return r.join(''); }).join('\n'); }
  };
  return api;
  } // createMap

  // ================================================================== V0.1 地圖：都市廢墟（內容與 V0.1 完全相同，只多了物品刷新點）
  var RUINS = {
    id: 'ruins', name: '都市廢墟', theme: 'ruins', W: 64, H: 44, base: ':',
    build: function (h) {
      var W = h.W, H = h.H, fill = h.fill, hollow = h.hollow, set = h.set, carH = h.carH, carV = h.carV, barH = h.barH, barV = h.barV,
        crate = h.crate, barrel = h.barrel, supply = h.supply, spawn = h.spawn, item = h.item, T = h.T;
      // ---------- 外牆 ----------
      fill(0, 0, W - 1, 0, 'X'); fill(0, H - 1, W - 1, H - 1, 'X');
      fill(0, 0, 0, H - 1, 'X'); fill(W - 1, 0, W - 1, H - 1, 'X');

      // ---------- 馬路 ----------
      fill(1, 6, 62, 8, '.');      // 北橫街
      fill(1, 35, 62, 37, '.');    // 南橫街
      fill(8, 1, 10, 42, '.');     // 西縱街
      fill(53, 1, 55, 42, '.');    // 東縱街
      fill(1, 19, 62, 24, '.');    // 中央大道（東西向）
      fill(29, 1, 34, 42, '.');    // 中央大道（南北向）
      fill(26, 16, 37, 27, '+');   // 中央廣場

      // ---------- 西北街區：倉庫 ----------
      hollow(12, 10, 21, 16);
      set(15, 16, '_'); set(16, 16, '_');          // 南門
      set(21, 12, '_'); set(21, 13, '_');          // 東門
      set(12, 10, ','); set(13, 10, ','); set(12, 11, ','); // 西北角被炸開
      fill(24, 10, 26, 12, 'X');                   // 實心廢墟
      crate(14.5, 12.5, 0); crate(15.5, 12.5, 1); crate(14.5, 13.5, 1);
      crate(19, 14.6, 0);
      supply(17.5, 11.6);

      // ---------- 東北街區：辦公樓（有隔間）----------
      hollow(42, 10, 51, 16);
      set(46, 16, '_'); set(47, 16, '_');          // 南門
      set(42, 12, '_'); set(42, 13, '_');          // 西門
      set(51, 14, '_');                            // 東側破口
      fill(47, 11, 47, 13, '#');                   // 隔間牆（下方留通道）
      fill(37, 10, 39, 12, 'X');
      crate(44.5, 14.6, 1); crate(49.5, 11.6, 0); crate(49.5, 12.6, 1);
      supply(44.5, 11.6);

      // ---------- 西南街區：停車場 ----------
      fill(12, 26, 21, 33, ',');
      fill(12, 26, 21, 26, '#'); fill(12, 33, 21, 33, '#');
      fill(12, 26, 12, 33, '#'); fill(21, 26, 21, 33, '#');
      fill(15, 26, 18, 26, ',');                   // 北側大缺口
      fill(21, 29, 21, 31, ',');                   // 東側出入口
      set(12, 30, ','); set(16, 33, ','); set(17, 33, ',');
      carV(14, 29.2, 0); carV(16, 29.2, 1); carV(19, 28.6, 2);
      carH(15, 31.9, 3);
      barrel(19.5, 31.6); barrel(20.1, 32.2);
      supply(18.5, 31.2);
      fill(24, 31, 26, 33, 'X');

      // ---------- 東南街區：倒塌的大樓（中間有彈坑）----------
      fill(42, 26, 51, 33, ',');
      fill(42, 26, 46, 26, '#'); fill(50, 26, 51, 26, '#');
      fill(42, 26, 42, 28, '#'); fill(42, 32, 42, 33, '#');
      fill(42, 33, 45, 33, '#'); fill(49, 33, 51, 33, '#');
      fill(51, 26, 51, 29, '#'); set(51, 33, '#'); set(51, 32, '#');
      fill(45, 29, 47, 30, '~');                   // 彈坑
      set(44, 28, 'X'); set(49, 31, 'X'); set(48, 28, 'X');
      crate(43.6, 31.5, 0); crate(49.6, 27.6, 1);
      supply(47.5, 31.6);
      fill(37, 31, 39, 33, 'X');

      // ---------- 北側邊帶 ----------
      fill(13, 2, 17, 3, 'X'); fill(23, 1, 26, 2, 'X');
      fill(37, 1, 40, 2, 'X'); fill(45, 2, 49, 3, 'X');
      // ---------- 南側邊帶 ----------
      fill(13, 40, 16, 41, 'X'); fill(22, 41, 26, 42, 'X');
      fill(37, 41, 41, 42, 'X'); fill(46, 40, 50, 41, 'X');
      // ---------- 西側邊帶 ----------
      fill(2, 11, 5, 13, 'X'); fill(1, 28, 3, 30, 'X');
      fill(3, 2, 5, 3, 'X'); fill(3, 40, 5, 41, 'X');
      // ---------- 東側邊帶 ----------
      fill(58, 11, 61, 13, 'X'); fill(60, 28, 62, 30, 'X');
      fill(58, 2, 60, 3, 'X'); fill(58, 40, 60, 41, 'X');
      // 邊帶上的小掩體
      crate(6.5, 16.5, 0); crate(6.5, 17.5, 1); crate(57.5, 16.5, 1); crate(57.5, 17.5, 0);
      crate(20.5, 4.5, 0); crate(43.5, 4.6, 1); crate(19.5, 39.5, 1); crate(44.5, 39.4, 0);
      barrel(4.5, 33.5); barrel(59.5, 33.5); barrel(31.5, 2.5); barrel(32.2, 41.4);

      // ---------- 中央廣場：乾涸噴水池與路障 ----------
      fill(30, 21, 33, 22, '~');
      barH(31, 19.6); barH(33, 19.6); barH(31, 24.4); barH(33, 24.4);
      barV(28.4, 21); barV(28.4, 23); barV(35.6, 21); barV(35.6, 23);
      supply(32, 18);
      crate(27.5, 17.5, 0); crate(36.5, 26.5, 1); crate(36.5, 17.5, 1); crate(27.5, 26.5, 0);

      // ---------- 路上的廢棄車與路障 ----------
      carH(15, 20.6, 0); carH(20, 22.9, 2); carH(44, 22.6, 1); carH(49, 20.4, 3);
      carV(30.4, 11, 2); carV(33.3, 13.6, 0); carV(30.6, 31, 1); carV(33.4, 33.5, 3);
      carH(19, 7, 1); carH(41, 7.4, 2); carH(23, 36.4, 3); carH(46, 36, 0);
      carV(9, 14, 3); carV(9.4, 30, 1); carV(54, 15, 0); carV(54.4, 29, 2);
      barV(24, 20.5); barV(24, 22.5); barV(40, 21); barV(40, 23);
      barH(30.5, 15); barH(33, 15.4); barH(30.5, 28.6); barH(33, 29);
      barH(9, 19); barH(54, 25); barH(9.5, 24.6); barH(54.5, 19.4);
      barV(26, 7); barV(38, 7.5); barV(27, 36); barV(39, 36.6);
      crate(36.2, 20, 1); crate(27.8, 24, 0);
      barrel(22.5, 18.5); barrel(41.5, 25.5); barrel(11.6, 21.5); barrel(52.4, 22.5);

      // ---------- 重生點（盡量放在有牆遮蔽的角落）----------
      spawn(2, 1.8); spawn(6.5, 4.5); spawn(61.5, 1.8); spawn(57, 4.5);
      spawn(2, 42); spawn(6.5, 39.5); spawn(61.5, 42); spawn(57, 39.5);
      spawn(20, 1.8); spawn(43, 1.8); spawn(19, 42); spawn(44, 42);
      spawn(2, 15.5); spawn(2.5, 26.5); spawn(61.5, 15.5); spawn(61, 26.5);
      spawn(19, 11.5); spawn(49.5, 14.5); spawn(13.6, 32); spawn(50.5, 30.5);
      spawn(27.5, 4); spawn(36.5, 4); spawn(27.5, 39.5); spawn(36, 39.5);
      // ---------- V0.2：路面標線改成資料（外觀與 V0.1 相同）----------
      h.mark('dashH', 22 * T - 1, T, 63 * T, 'lane'); h.mark('dashV', 32 * T - 1, T, 43 * T, 'lane');
      h.mark('dashH', 7 * T + 7, T, 63 * T, 'dim'); h.mark('dashH', 36 * T + 7, T, 63 * T, 'dim');
      h.mark('dashV', 9 * T + 7, T, 43 * T, 'dim'); h.mark('dashV', 54 * T + 7, T, 43 * T, 'dim');
      h.mark('zebraV', 23 * T + 3, 19 * T, 25 * T); h.mark('zebraV', 39 * T + 3, 19 * T, 25 * T);
      h.mark('zebraH', 13 * T + 3, 29 * T, 35 * T); h.mark('zebraH', 29 * T + 3, 29 * T, 35 * T);
      h.mark('zebraV', 11 * T + 3, 19 * T, 25 * T); h.mark('zebraV', 51 * T + 3, 19 * T, 25 * T);

      // ---------- V0.2：物品刷新點 ----------
      item(16.5, 14.2, 'weapon'); item(48.5, 14.5, 'weapon'); item(17, 27.8, 'weapon'); item(44.5, 30.5, 'weapon');
      item(32, 25.6, 'weapon'); item(4.5, 21.5, 'weapon'); item(59.5, 21.5, 'weapon');
      item(9.5, 5, 'ammo'); item(54.5, 5, 'ammo'); item(9.5, 39, 'ammo'); item(54.5, 39, 'ammo');
      item(32, 9, 'med'); item(32, 34.5, 'med'); item(22.5, 21.5, 'med'); item(41.5, 21.5, 'med');
      item(32, 4.5, 'armor'); item(32, 39.5, 'armor');
      item(12.5, 21.5, 'throw'); item(51.5, 21.5, 'throw'); item(32, 13, 'throw'); item(32, 30.5, 'throw');
    }
  };

  var ruins = createMap(RUINS);
  ruins.create = createMap;   // 給 shared/maps.js 建立其他地圖用
  return ruins;
});
