// 檢查所有地圖（shared/maps.js 的 list）：
//   外框是否全實心、重生點/補給箱/物品點有沒有卡在牆或物件裡、所有可走的地方是否互相走得到、
//   重生點數量與間距、物品種類數量。每張地圖印一行摘要，有問題就逐條列出，結束代碼 1。
// 用法：
//   node tools/check-map.js                檢查全部
//   node tools/check-map.js --ascii        檢查全部並印出每張地圖的 ASCII
//   node tools/check-map.js --ascii city   只印指定地圖的 ASCII（檢查仍然跑全部）
const MAPS = require('../shared/maps.js');
const CFG = require('../shared/config.js');

const R = CFG.PLAYER_R;          // 玩家碰撞半徑
const T = CFG.TILE;
const STEP = 4;                  // 洪水填充的取樣間距（px）
const MIN_SPAWNS = 16;           // 一個房間 16 人
const MIN_SPAWN_DIST = 48;       // 重生點之間至少隔 3 格
const COVER_DIST = 5 * T;        // 重生點周圍這個距離內要有掩體
const WIDE_R = 15;               // 「兩格寬通道」檢查用的半徑：直徑 30 px，2 格（32 px）的門剛好過得去，再窄就過不去
const MIN_MASK = 60;             // 半邊面具離重生點至少多遠
const ITEM_KINDS = ['weapon', 'ammo', 'med', 'armor', 'throw'];
const ITEM_MIN = { weapon: 6, ammo: 4, med: 4, armor: 2, throw: 4 };
const SUPPLY_MIN = 4, SUPPLY_MAX = 6;

const args = process.argv.slice(2);
const asciiAt = args.indexOf('--ascii');
const wantAscii = asciiAt >= 0;
const asciiId = wantAscii && args[asciiAt + 1] && args[asciiAt + 1][0] !== '-' ? args[asciiAt + 1] : null;

// ---------- ASCII：地磚 + 物件（大寫）+ 重生點 @ + 物品點 * ----------
const OBJ_CHAR = { seats: '=', stand: 'j', piano: 'J', harp: 'J', urn: 'u', throne: 'H', trunk: 'T', flat: 'F', crates: 'K', rack: 'R', statue: 'S', vanity: 'V', dress: 'D', ropes: 'o', bench: 'n', chair: 'i', column: 'P', booth: 'V', car: 'C', barrier: 'B', crate: 'K', barrel: 'O', container: 'N', sandbag: 'A', tank: 'Q', stump: 't', hedgehog: 'h', ammo: 'K', stove: 'V', bunk: 'n', howitzer: 'M', tent: 'F', machine: 'M', pillar: 'P', supply: '$' };
function ascii(MAP) {
  const rows = MAP.tiles.map(r => r.slice());
  const put = (px, py, c) => { const tx = Math.floor(px / T), ty = Math.floor(py / T); if (rows[ty] && rows[ty][tx] !== undefined) rows[ty][tx] = c; };
  MAP.objects.forEach(o => { for (let y = o.y; y < o.y + o.h; y += 4) for (let x = o.x; x < o.x + o.w; x += 4) put(x, y, OBJ_CHAR[o.type] || '?'); });
  MAP.items.forEach(s => put(s.x, s.y, '*'));
  MAP.spawns.forEach(s => put(s.x, s.y, '@'));
  const ruler = n => { let s = ''; for (let x = 0; x < MAP.W; x++) s += n === 0 ? (x % 10 === 0 ? String(Math.floor(x / 10) % 10) : ' ') : String(x % 10); return s; };
  const out = ['    ' + ruler(0), '    ' + ruler(1)];
  rows.forEach((r, y) => out.push(String(y).padStart(3, ' ') + ' ' + r.join('')));
  out.push('    物件：C 車  B 路障  K 木箱  O 油桶  N 貨櫃  A 沙包  M 機具  P 柱子  $ 補給箱   @ 重生點  * 物品點');
  return out.join('\n');
}

// ---------- 洪水填充：半徑 r 的圓從 (sx, sy) 出發走得到哪些取樣點 ----------
function flood(MAP, r, starts) {
  const GW = Math.floor(MAP.PW / STEP) + 1, GH = Math.floor(MAP.PH / STEP) + 1;
  const free = new Uint8Array(GW * GH);
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const px = x * STEP, py = y * STEP;
    // 地圖範圍外一律不能走（外框應該是實心的，這裡只是保險）
    free[y * GW + x] = (px < r || py < r || px > MAP.PW - r || py > MAP.PH - r || MAP.circleBlocked(px, py, r)) ? 0 : 1;
  }
  const seen = new Uint8Array(GW * GH);
  const q = [];
  const idx = (px, py) => Math.round(py / STEP) * GW + Math.round(px / STEP);
  for (const s of starts) { const k = idx(s.x, s.y); if (free[k] && !seen[k]) { seen[k] = 1; q.push(k); break; } }   // 從第一個沒被擋住的起點開始
  // V0.60：分樓層的地圖——走到踏板就等於到了另一頭；上了電車等於到了「電車裡」那一塊
  const K = MAP.tokyo, C = K && K.train, hop = (k) => {
    const x = k % GW, y = (k - x) / GW, px = x * STEP, py = y * STEP, l = K.linkAt(px, py), to = l ? K.links[l.to].land : K.onTrack(px, py) ? { x: px + C.dx, y: py } : null; if (!to) return;
    const j = idx(to.x, to.y); if (free[j] && !seen[j]) { seen[j] = 1; q.push(j); }
  };
  while (q.length) {
    const k = q.pop(), x = k % GW, y = (k - x) / GW;
    if (K) hop(k);
    if (x + 1 < GW && free[k + 1] && !seen[k + 1]) { seen[k + 1] = 1; q.push(k + 1); }
    if (x > 0 && free[k - 1] && !seen[k - 1]) { seen[k - 1] = 1; q.push(k - 1); }
    if (y + 1 < GH && free[k + GW] && !seen[k + GW]) { seen[k + GW] = 1; q.push(k + GW); }
    if (y > 0 && free[k - GW] && !seen[k - GW]) { seen[k - GW] = 1; q.push(k - GW); }
  }
  return { GW, GH, free, seen, at: (px, py) => seen[idx(px, py)] === 1 };
}

// 把走不到的空格分成一塊一塊（密閉的口袋），回報每一塊的大小與位置
function pockets(f) {
  const { GW, GH, free, seen } = f, done = new Uint8Array(GW * GH), list = [];
  for (let k0 = 0; k0 < free.length; k0++) {
    if (!free[k0] || seen[k0] || done[k0]) continue;
    const q = [k0]; done[k0] = 1;
    let n = 0, sx = 0, sy = 0;
    while (q.length) {
      const k = q.pop(), x = k % GW, y = (k - x) / GW;
      n++; sx += x; sy += y;
      const nb = [x + 1 < GW ? k + 1 : -1, x > 0 ? k - 1 : -1, y + 1 < GH ? k + GW : -1, y > 0 ? k - GW : -1];
      for (const j of nb) if (j >= 0 && free[j] && !seen[j] && !done[j]) { done[j] = 1; q.push(j); }
    }
    list.push({ cells: n, tx: +(sx / n * STEP / T).toFixed(1), ty: +(sy / n * STEP / T).toFixed(1) });
  }
  return list;
}

const tile = p => '(' + +(p.x / T).toFixed(2) + ', ' + +(p.y / T).toFixed(2) + ')';

// V0.22：某個模式專用的地圖（MAPS.only）人數、補給比較少，重生點照那個模式的人數；另外檢查左右對稱和模式用到的位置
function checkMap(MAP, own) {
  const problems = [];
  const bad = msg => problems.push(msg);
  const strict = MAP.id !== 'ruins' && !own;   // V0.1 的都市廢墟維持原樣，只檢查它已有的東西

  // 1. 外框全實心
  let open = 0;
  for (let x = 0; x < MAP.W; x++) { if ('#X'.indexOf(MAP.tiles[0][x]) < 0) open++; if ('#X'.indexOf(MAP.tiles[MAP.H - 1][x]) < 0) open++; }
  for (let y = 0; y < MAP.H; y++) { if ('#X'.indexOf(MAP.tiles[y][0]) < 0) open++; if ('#X'.indexOf(MAP.tiles[y][MAP.W - 1]) < 0) open++; }
  if (open) bad('BORDER OPEN  外框有 ' + open + ' 格不是實心');

  // 2. 可走範圍（玩家半徑）
  const f = flood(MAP, R + 0.5, MAP.spawns);
  let freeCnt = 0, seenCnt = 0;
  for (let i = 0; i < f.free.length; i++) { freeCnt += f.free[i]; seenCnt += f.seen[i]; }
  pockets(f).forEach(p => bad('SEALED POCKET  走不到的空地 ' + p.cells + ' 格，約在 (' + p.tx + ', ' + p.ty + ')'));

  // 3. 重生點
  const needS = own ? 12 : MIN_SPAWNS;
  if (MAP.spawns.length < needS) bad('SPAWN COUNT  只有 ' + MAP.spawns.length + ' 個（至少 ' + needS + '）');
  MAP.spawns.forEach((s, i) => {
    if (MAP.circleBlocked(s.x, s.y, R + 1)) bad('SPAWN BLOCKED  #' + i + ' ' + tile(s));
    else if (!f.at(s.x, s.y)) bad('SPAWN UNREACHABLE  #' + i + ' ' + tile(s));
    // 周圍 5 格內要有能擋子彈的掩體
    let cover = false;
    for (let a = 0; a < 24 && !cover; a++) {
      const an = a / 24 * Math.PI * 2;
      if (MAP.raycast(s.x, s.y, s.x + Math.cos(an) * COVER_DIST, s.y + Math.sin(an) * COVER_DIST)) cover = true;
    }
    if (!cover) bad('SPAWN NO COVER  #' + i + ' ' + tile(s) + ' 周圍 5 格內沒有掩體');
  });
  let minD = Infinity;
  for (let i = 0; i < MAP.spawns.length; i++) for (let j = i + 1; j < MAP.spawns.length; j++) {
    const a = MAP.spawns[i], b = MAP.spawns[j], d = Math.hypot(a.x - b.x, a.y - b.y);
    if (d < minD) minD = d;
    if (d < MIN_SPAWN_DIST) bad('SPAWN TOO CLOSE  #' + i + ' ' + tile(a) + ' 與 #' + j + ' ' + tile(b) + ' 只隔 ' + d.toFixed(1) + ' px');
  }

  // 4. 補給箱：旁邊要有走得到的地面
  if (strict && !MAP.trench && (MAP.supplies.length < SUPPLY_MIN || MAP.supplies.length > SUPPLY_MAX)) bad('SUPPLY COUNT  ' + MAP.supplies.length + ' 個（應為 ' + SUPPLY_MIN + '~' + SUPPLY_MAX + '）');
  MAP.supplies.forEach((s, i) => {
    // 互動距離內（CFG.SUPPLY_RADIUS）要有走得到的取樣點，玩家才按得到 E
    let ok = false;
    const reachR = CFG.SUPPLY_RADIUS - 1;
    for (let dy = -reachR; dy <= reachR && !ok; dy++) for (let dx = -reachR; dx <= reachR && !ok; dx++) {
      const px = Math.round(s.x) + dx, py = Math.round(s.y) + dy;
      if (px % STEP || py % STEP || dx * dx + dy * dy > reachR * reachR) continue;
      if (f.at(px, py)) ok = true;
    }
    if (!ok) bad('SUPPLY UNREACHABLE  #' + i + ' ' + tile(s));
  });

  // 5. 物品刷新點
  const kinds = {};
  ITEM_KINDS.forEach(k => { kinds[k] = 0; });
  MAP.items.forEach((it, i) => {
    if (ITEM_KINDS.indexOf(it.kind) < 0) { bad('ITEM KIND  #' + i + ' ' + tile(it) + ' 不認得的種類 ' + it.kind); return; }
    kinds[it.kind]++;
    if (MAP.circleBlocked(it.x, it.y, R + 0.5)) bad('ITEM BLOCKED  #' + i + ' ' + it.kind + ' ' + tile(it));
    else if (!f.at(it.x, it.y)) bad('ITEM UNREACHABLE  #' + i + ' ' + it.kind + ' ' + tile(it));
  });
  if (strict) ITEM_KINDS.forEach(k => { if (kinds[k] < ITEM_MIN[k]) bad('ITEM COUNT  ' + k + ' 只有 ' + kinds[k] + ' 個（至少 ' + ITEM_MIN[k] + '）'); });

  // 6. 新地圖：重生點、補給箱、物品點之間的路線至少約兩格寬（門與通道不能只有一格）
  if (strict || own) {
    const wide = flood(MAP, WIDE_R, MAP.spawns);
    const near = p => { for (let dy = -8; dy <= 8; dy += 4) for (let dx = -8; dx <= 8; dx += 4) if (wide.at(p.x + dx, p.y + dy)) return true; return false; };
    const nearFar = (p, d) => { for (let a = 0; a < 16; a++) { const an = a / 16 * Math.PI * 2; if (near({ x: p.x + Math.cos(an) * d, y: p.y + Math.sin(an) * d })) return true; } return false; };
    MAP.spawns.forEach((s, i) => { if (!near(s) && !nearFar(s, 12)) bad('NARROW ROUTE  重生點 #' + i + ' ' + tile(s) + ' 只能經過不到兩格寬的缺口'); });
    MAP.supplies.forEach((s, i) => { if (!nearFar(s, 20) && !nearFar(s, 28)) bad('NARROW ROUTE  補給箱 #' + i + ' ' + tile(s) + ' 只能經過不到兩格寬的缺口'); });
    MAP.items.forEach((s, i) => { if (!near(s) && !nearFar(s, 12)) bad('NARROW ROUTE  物品點 #' + i + ' ' + s.kind + ' ' + tile(s) + ' 只能經過不到兩格寬的缺口'); });
  }

  // 7. 兩隊對抗用的地圖（V0.22）：左右對稱、禮物的位置走得到
  if (MAP.heist) {
    const h = MAP.heist, W = MAP.PW;
    for (let y = 0; y < MAP.H; y++) for (let x = 0; x < MAP.W / 2; x++) if (MAP.tiles[y][x] !== MAP.tiles[y][MAP.W - 1 - x]) bad('NOT MIRRORED  地磚 (' + x + ', ' + y + ')');
    MAP.objects.forEach(o => { if (!MAP.objects.some(q => q.type === o.type && q.y === o.y && q.w === o.w && q.h === o.h && Math.abs(q.x + q.w - (W - o.x)) <= 1)) bad('NOT MIRRORED  物件 ' + o.type + ' (' + (o.x / T).toFixed(1) + ', ' + (o.y / T).toFixed(1) + ')'); });
    const wide = flood(MAP, WIDE_R, MAP.spawns);
    [['under', h.under], ['scatter', h.scatter]].forEach(([k, list]) => list.forEach((s, i) => {
      if (MAP.circleBlocked(s.x, s.y, R + 2)) bad('GIFT BLOCKED  ' + k + ' #' + i + ' ' + tile(s));
      else { let ok = false; for (let a = 0; a < 16 && !ok; a++) for (let d = 0; d <= 14 && !ok; d += 7) if (wide.at(s.x + Math.cos(a / 8 * Math.PI) * d, s.y + Math.sin(a / 8 * Math.PI) * d)) ok = true; if (!ok) bad('GIFT UNREACHABLE  ' + k + ' #' + i + ' ' + tile(s)); }
    }));
  }

  // 8. 歌劇院（V0.54）：牆左右對稱、每個房間至少兩個出口、面具的位置走得到而且不在重生點旁邊或水晶燈正下方、殘骸掉下來也不會把路堵死
  if (MAP.opera) {
    const O = MAP.opera, K = O.lamp;
    for (let y = 0; y < MAP.H; y++) for (let x = 0; x < MAP.W / 2; x++) if (MAP.tiles[y][x] !== MAP.tiles[y][MAP.W - 1 - x]) bad('NOT MIRRORED  地磚 (' + x + ', ' + y + ')');
    const walk = (x, y) => MAP.tiles[y] && MAP.tiles[y][x] !== undefined && '#X~'.indexOf(MAP.tiles[y][x]) < 0;
    O.areas.forEach(a => {
      let n = 0;      // 繞著房間的外圈走一圈，數有幾段連續的開口
      const ring = [];
      for (let x = a.x0; x <= a.x1; x++) ring.push(walk(x, a.y0 - 1) && walk(x, a.y0)); ring.push(false);
      for (let y = a.y0; y <= a.y1; y++) ring.push(walk(a.x1 + 1, y) && walk(a.x1, y)); ring.push(false);
      for (let x = a.x1; x >= a.x0; x--) ring.push(walk(x, a.y1 + 1) && walk(x, a.y1)); ring.push(false);
      for (let y = a.y1; y >= a.y0; y--) ring.push(walk(a.x0 - 1, y) && walk(a.x0, y)); ring.push(false);
      ring.forEach((v, i) => { if (v && !ring[i - 1]) n++; });
      if (n < 2) bad('ONE EXIT  ' + a.name + ' 只有 ' + n + ' 個出口');
    });
    const wide = flood(MAP, WIDE_R, MAP.spawns);
    if (O.mask.spots.length < 20) bad('MASK COUNT  面具的位置只有 ' + O.mask.spots.length + ' 個');
    O.mask.spots.forEach((s, i) => {
      if (MAP.circleBlocked(s.x, s.y, R + 1)) bad('MASK BLOCKED  #' + i + ' ' + tile(s));
      else { let ok = false; for (let q = 0; q < 16 && !ok; q++) for (let d = 0; d <= 12 && !ok; d += 6) if (wide.at(s.x + Math.cos(q / 8 * Math.PI) * d, s.y + Math.sin(q / 8 * Math.PI) * d)) ok = true; if (!ok) bad('MASK UNREACHABLE  #' + i + ' ' + tile(s)); }
      MAP.spawns.forEach((p, j) => { const d = Math.hypot(p.x - s.x, p.y - s.y); if (d < MIN_MASK) bad('MASK NEAR SPAWN  #' + i + ' ' + tile(s) + ' 離重生點 #' + j + ' ' + tile(p) + ' 只有 ' + d.toFixed(0) + ' px'); });
      if (Math.hypot(s.x - K.x, s.y - K.y) < K.hitR + 24) bad('MASK UNDER LAMP  #' + i + ' ' + tile(s));
    });
    O.areas.forEach(a => { if (!O.mask.spots.some(s => s.x >= a.x0 * T && s.x < (a.x1 + 1) * T && s.y >= a.y0 * T && s.y < (a.y1 + 1) * T)) bad('NO MASK  ' + a.name + ' 沒有面具會出現的位置'); });
    const wreck = MAP.doors.filter(d => d.type === 'wreck'); wreck.forEach(d => MAP.setDoor(d.id, false));
    const g = flood(MAP, R + 0.5, MAP.spawns); MAP.spawns.concat(MAP.items).forEach(p => { if (!g.at(p.x, p.y)) bad('WRECK BLOCKS  殘骸掉下來之後走不到 ' + tile(p)); }); pockets(g).forEach(p => bad('WRECK POCKET  殘骸圍出走不到的空地，約在 (' + p.tx + ', ' + p.ty + ')'));
    wreck.forEach(d => MAP.setDoor(d.id, true));
  }

  // 9. 東京（V0.60）：三層都走得到、踏板成對、塔上至少三條路、塔的外圍都是半空、重生點只在街道上、街道左右大致公平
  if (MAP.tokyo) {
    const K = MAP.tokyo, F = K.floors, wide = flood(MAP, WIDE_R, MAP.spawns);
    MAP.spawns.forEach((s, i) => { if (K.floorAt(s.x, s.y) !== 0) bad('SPAWN FLOOR  #' + i + ' ' + tile(s) + ' 不在街道上'); if (K.links.some(l => Math.hypot(l.cx - s.x, l.cy - s.y) < 40)) bad('SPAWN ON EXIT  #' + i + ' ' + tile(s) + ' 緊貼著出入口'); });
    K.links.forEach(l => {
      const o = K.links[l.to]; if (!o || o.to !== l.i || o.id !== l.id || o.f === l.f) bad('LINK PAIR  ' + l.name + ' 沒有成對');
      if (K.floorAt(l.cx, l.cy) !== l.f || K.floorAt(l.land.x, l.land.y) !== l.f) bad('LINK FLOOR  ' + l.name);
      if (MAP.circleBlocked(l.land.x, l.land.y, WIDE_R) || !wide.at(l.land.x, l.land.y)) bad('LINK LAND  ' + l.name + ' ' + F[l.f].name + ' 的落腳處太窄或走不到');
      if (K.linkAt(l.land.x, l.land.y)) bad('LINK LOOP  ' + l.name + ' 一出來又踩到踏板');
      if (MAP.sunk(l.land.x, l.land.y) > -4) bad('LINK EDGE  ' + l.name + ' 一出來就在邊緣');
    });
    const up = K.links.filter(l => l.f === 2).length; if (up < 3) bad('TOWER WAYS  只有 ' + up + ' 條路能下塔');
    const S = F[0], half = [0, 0], cnt = [0, 0]; let gap = 0;
    for (let y = S.y0 + 1; y < S.y1; y++) for (let x = S.x0 + 1; x < S.x1; x++) if ('#X~'.indexOf(MAP.tiles[y][x]) < 0) half[x < 36 ? 0 : 1]++;
    MAP.spawns.forEach(s => cnt[s.x < 36 * T ? 0 : 1]++);
    if (Math.abs(half[0] - half[1]) > 0.1 * (half[0] + half[1]) / 2) bad('UNFAIR  左右可以走的地方差太多：' + half); if (Math.abs(cnt[0] - cnt[1]) > 2) bad('UNFAIR  左右重生點 ' + cnt);
    const W2 = F[2]; for (let y = W2.y0; y <= W2.y1; y++) for (let x = W2.x0; x <= W2.x1; x++) { if (MAP.tiles[y][x] === 'V') gap++; else if (MAP.tiles[y][x] === 'X' && x > W2.x0 && x < W2.x1 && y > W2.y0 && y < W2.y1) bad('TOWER WALL  塔外面不該有牆 (' + x + ', ' + y + ')'); }
    const off = K.floors.map((f, i) => MAP.supplies.concat(MAP.items).filter(q => K.floorAt(q.x, q.y) === i).length);
    console.log('  三層：' + F.slice(0, 3).map((f, i) => f.name + ' 補給 ' + off[i]).join('、') + '；街道左右可走 ' + half.join(' / ') + ' 格、重生點 ' + cnt.join(' / ') + '；半空 ' + gap + ' 格；樓層連接 ' + K.links.length / 2 + ' 組');
  }

  // 10. 戰壕（V0.73）：左右對稱、補給三處、重生點都在第三道、每一道戰壕都有好幾個出口、機槍的位置、彈坑不在牆裡、炸滿彈坑也走得到
  if (MAP.trench) {
    const K = MAP.trench, W = MAP.war, wide = flood(MAP, WIDE_R, MAP.spawns), out = [0, 0, 0];
    for (let y = 0; y < MAP.H; y++) for (let x = 0; x < MAP.W / 2; x++) if (MAP.tiles[y][x] !== MAP.tiles[y][MAP.W - 1 - x]) bad('NOT MIRRORED  地磚 (' + x + ', ' + y + ')');
    MAP.objects.forEach(o => { if (!MAP.objects.some(q => q.type === o.type && q.y === o.y && q.w === o.w && q.h === o.h && Math.abs(q.x + q.w - (MAP.PW - o.x)) <= 1)) bad('NOT MIRRORED  物件 ' + o.type + ' (' + (o.x / T).toFixed(1) + ', ' + (o.y / T).toFixed(1) + ')'); });
    if (MAP.supplies.length !== 3) bad('SUPPLY COUNT  ' + MAP.supplies.length + ' 個（第二道各一、中央一）');
    MAP.supplies.forEach((s, i) => { if (i === K.rich.i ? !W.nml(s.x, s.y) : W.band(s.x, s.y) !== 1) bad('SUPPLY PLACE  #' + i + ' ' + tile(s)); });
    MAP.spawns.forEach((s, i) => { if (W.band(s.x, s.y) !== 2) bad('SPAWN PLACE  #' + i + ' ' + tile(s) + ' 不在第三道戰壕'); if (W.pitAt(s.x, s.y) >= 0) bad('SPAWN IN CRATER  #' + i); });
    for (let y = 1; y < MAP.H - 1; y++) for (let x = 1; x < MAP.W / 2; x++) if (MAP.tiles[y][x] === 'l') { const b = W.band(x * T + 8, y * T + 8); if (b >= 0) out[b]++; if (MAP.circleBlocked(x * T + 8, y * T + 8, R)) bad('LADDER BLOCKED  (' + x + ', ' + y + ')'); }
    out.forEach((n, i) => { if (n < 6) bad('FEW EXITS  ' + K.lines[i].name + ' 的木梯只有 ' + n / 2 + ' 道'); });
    K.guns.forEach((g, i) => {
      if (MAP.circleBlocked(g.sx, g.sy, R)) bad('GUN SEAT BLOCKED  #' + i); else if (!wide.at(g.sx - Math.cos(g.face) * 8, g.sy)) bad('GUN UNREACHABLE  #' + i);
      if (W.band(g.sx, g.sy) !== 0) bad('GUN PLACE  #' + i + ' 不在第一道戰壕');
      for (let a = -60; a <= 60; a += 10) { const t = g.face + a * Math.PI / 180, q = MAP.raycast(g.mx, g.y, g.mx + Math.cos(t) * 40, g.y + Math.sin(t) * 40); if (q) bad('GUN BLOCKED  #' + i + ' ' + a + ' 度'); }
    });
    K.craters.forEach((c, i) => { if (MAP.circleBlocked(c[0], c[1], 4)) bad('CRATER BLOCKED  #' + i + ' ' + tile({ x: c[0], y: c[1] })); });
    let wire = 0, half = 0; for (let y = 1; y < MAP.H - 1; y++) for (let x = K.nml.x0; x <= K.nml.x1; x++) { if (MAP.tiles[y][x] === 'w') wire++; half++; }
    console.log('  木梯 前線／支援／預備 各 ' + out.map(n => n / 2).join('／') + ' 道；彈坑 ' + K.craters.length + ' 個；鐵絲網 ' + wire + ' 格（無人區 ' + half + ' 格）');
  }

  return {
    problems, freeCnt, seenCnt, kinds, minD,
    summary: [MAP.id, MAP.name, MAP.W + 'x' + MAP.H, 'rects', MAP.rects.length, 'objects', MAP.objects.length, 'spawns', MAP.spawns.length,
      'supplies', MAP.supplies.length, 'items', MAP.items.length, 'free cells', freeCnt, 'reachable', seenCnt, 'problems', problems.length].join(' ')
  };
}

let total = 0;
const OWN = MAPS.only.map(id => MAPS.get(id));
MAPS.list.concat(OWN).forEach(MAP => {
  if (wantAscii && (!asciiId || asciiId === MAP.id)) console.log(ascii(MAP));
  const res = checkMap(MAP, OWN.indexOf(MAP) >= 0);
  console.log(res.summary);
  res.problems.forEach(p => console.log('  ! ' + p));
  if (wantAscii && (!asciiId || asciiId === MAP.id)) {
    console.log('  items ' + ITEM_KINDS.map(k => k + ' ' + res.kinds[k]).join(', ') + '; min spawn distance ' + res.minD.toFixed(0) + ' px');
  }
  total += res.problems.length;
});
if (asciiId && !MAPS.byId[asciiId] && MAPS.only.indexOf(asciiId) < 0) console.log('找不到地圖 id：' + asciiId + '（可用：' + MAPS.order.join(', ') + '）');
console.log(total ? 'FAILED  共 ' + total + ' 個問題' : 'OK  ' + (MAPS.list.length + OWN.length) + ' 張地圖都沒有問題');
process.exit(total ? 1 : 0);
