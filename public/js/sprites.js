/*
 * PIXEL ARENA - 程式產生的像素美術
 * 沒有任何外部圖片：地磚、牆、車、角色、武器全部在載入時畫到離屏畫布上。
 * 美術方向：「黃昏廢墟」——低彩度的冷色場景，配上高彩度的角色外套與血液。
 *
 * V0.2：
 *   - 地圖底圖改成 mapLayer(map)：五張地圖各有自己的主題色（ruins 與 V0.1 完全相同），
 *     新地磚（水泥、金屬板、草地、沙地）、新物件（貨櫃、沙包、機具、柱子）、標線讀 map.marks
 *   - 武器圖 0..22（新增拳套、消防斧、鐵鎚、長柄武器、衝鋒槍、輕機槍、左輪、三種手持投擲物）
 *   - 飛行中的投擲物、地面物品圖、倒地姿勢、介面圖示（drawIcon）
 */
(function () {
  'use strict';
  var PA = window.PA, T = PA.CFG.TILE;
  var MAP = null;   // 只在 buildMapLayer(map) 執行期間指向正在畫的那張地圖；平常不保存「目前地圖」

  function mk(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function ctxOf(c) { var x = c.getContext('2d'); x.imageSmoothingEnabled = false; return x; }

  // 可重現的亂數（同一格永遠長一樣）
  function rng(seed) {
    var s = seed >>> 0;
    return function () { s = (s + 0x6D2B79F5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash2(x, y) { var h = (x * 374761393 + y * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return (h ^ (h >>> 16)) >>> 0; }

  var PAL = {
    outline: '#14121c',
    road: ['#2b2e3a', '#282b36', '#2f3340', '#262933'],
    roadCrack: '#1d1f29', lane: '#b9a24e', laneDim: '#8a7c48', white: '#8d909c',
    walk: ['#4b4d5b', '#474957', '#505361'], walkLine: '#3b3d4a', walkHi: '#5a5d6c',
    plaza: ['#5b5462', '#665e6d'], plazaLine: '#48424f',
    floor: ['#433b3c', '#4a4142', '#3d3637'], floorLine: '#322c2d',
    dirt: ['#4e4135', '#574839', '#463a30'], pebble: '#6d5c49', weed: '#4f6a3c',
    roof: '#767c8c', roofHi: '#8e94a4', roofLo: '#5b6070', face: '#484c5b', faceLo: '#393c49', window: '#20283a', windowLit: '#d9a441',
    ruin: '#5e6272', ruinHi: '#727787', ruinLo: '#474a58', ruinFace: '#3a3d4a', rubble: '#8a8d98',
    water: ['#1f3a4a', '#24445a'], waterHi: '#3f7888', waterEdge: '#15242e',
    blood: ['#b01828', '#8c1220', '#d42a38', '#6e0c18'],
    // ---- V0.2 新地磚與主題用的顏色（ruins 主題就是這一組）----
    base: '#2b2e3a' /* = road[0]，牆底下的底色 */, waterRim: '#6b6470', manhole: ['#1c1e27', '#34384a'],
    concrete: ['#55585f', '#5a5d65', '#505359'], concreteLine: '#42454c', concreteHi: '#666972', stain: '#44464d',
    metal: ['#3d4350', '#434a58'], metalLine: '#2a2f39', metalHi: '#5c6474', rivet: '#767f90',
    grass: ['#3f4f3a', '#465840', '#394835'], grassHi: '#5d7448', grassLo: '#2f3d2c',
    sand: ['#8a7a58', '#927f5c', '#80714f'], sandHi: '#a8966e', sandLo: '#6a5d42',
    wallStyle: 'window', litChance: 0.08, shadow: 'rgba(8,8,16,0.32)'
  };
  PA.PAL = PAL;

  // 各地圖主題：只寫跟 PAL 不一樣的顏色
  var THEME_DIFF = {
    ruins: {},
    // 都市街區：比較完整的街道，冷藍的柏油、亮一點的人行道，黃昏亮起來的窗戶比較多
    city: {
      road: ['#262a38', '#232733', '#2b3040', '#20242f'], roadCrack: '#191c26', lane: '#c9b458', laneDim: '#93864c', white: '#a4a8b6', base: '#262a38',
      walk: ['#565968', '#515463', '#5b5e6e'], walkLine: '#434654', walkHi: '#676a7b',
      plaza: ['#62596a', '#6d6475'], plazaLine: '#4d4654',
      floor: ['#4a4046', '#51474d', '#433a40'], floorLine: '#372f34',
      roof: '#6d7791', roofHi: '#8791ab', roofLo: '#535c74', face: '#454b5f', faceLo: '#343949', window: '#1e2a40', windowLit: '#e0b04e', litChance: 0.3,
      ruin: '#666b7c', ruinHi: '#7b8092', ruinLo: '#4e5261', ruinFace: '#3f4250',
      grass: ['#3d5340', '#445c46', '#374b3a'], grassHi: '#5f7c52', grassLo: '#2d3f30'
    },
    // 工業倉庫：水泥地與金屬板，浪板鐵皮牆，偏青灰與鏽色
    warehouse: {
      road: ['#2e3036', '#2b2d33', '#33353c', '#282a2f'], roadCrack: '#1e2025', lane: '#c2a23c', laneDim: '#8c7a3a', white: '#9a9c9f', base: '#2e3036',
      walk: ['#4e5154', '#4a4d50', '#535659'], walkLine: '#3c3f42', walkHi: '#5f6266',
      floor: ['#4a4744', '#514d4a', '#44413e'], floorLine: '#383533',
      concrete: ['#53565a', '#585b60', '#4e5155'], concreteLine: '#3f4246', concreteHi: '#64676c', stain: '#3f3d3a',
      metal: ['#414952', '#47505a'], metalLine: '#2c3239', metalHi: '#606b76', rivet: '#7b8792',
      roof: '#5d6b6e', roofHi: '#778789', roofLo: '#465256', face: '#3d484c', faceLo: '#2d3639', window: '#1d2a2e', windowLit: '#d9a441',
      ruin: '#5a5e68', ruinHi: '#6e7380', ruinLo: '#43464f', ruinFace: '#363942',
      wallStyle: 'corrugated'
    },
    // 軍事基地：橄欖綠的草地與沙地，掩體水泥牆
    base: {
      road: ['#303239', '#2d2f36', '#35373f', '#2a2c32'], roadCrack: '#202227', lane: '#c8b860', laneDim: '#8f8650', white: '#a2a595', base: '#303239',
      walk: ['#5a5a52', '#56564e', '#5f5f57'], walkLine: '#45453f', walkHi: '#6b6b62',
      floor: ['#45463e', '#4b4c44', '#3f4038'], floorLine: '#34352e',
      plaza: ['#5a5d4c', '#626554'], plazaLine: '#474a3b',
      concrete: ['#5c5e58', '#62645d', '#565852'], concreteLine: '#464842', concreteHi: '#6e7069', stain: '#484a44',
      dirt: ['#514634', '#5a4e3a', '#493f2f'], pebble: '#70624a', weed: '#55703f',
      roof: '#6b735c', roofHi: '#848d72', roofLo: '#535a47', face: '#454b3b', faceLo: '#33382c', window: '#1c2018', windowLit: '#d9a441',
      ruin: '#6a6658', ruinHi: '#807b6a', ruinLo: '#514e43', ruinFace: '#403d35', rubble: '#8f8a78',
      wallStyle: 'bunker'
    },
    // 地下設施：深色岩壁、鋼板走道、青色燈條、綠色冷卻液
    underground: {
      road: ['#262731', '#23242d', '#2a2b36', '#20212a'], roadCrack: '#191a21', lane: '#b89a3a', laneDim: '#806f38', white: '#84879a', base: '#1d1b22',
      walk: ['#3f4250', '#3b3e4b', '#444756'], walkLine: '#30323e', walkHi: '#4f5262',
      plaza: ['#474257', '#514b62'], plazaLine: '#383446',
      floor: ['#39404e', '#3f4756', '#333a47'], floorLine: '#2a303b',
      concrete: ['#454852', '#4a4d58', '#40434c'], concreteLine: '#33363e', concreteHi: '#565a66', stain: '#34363d',
      metal: ['#363d4c', '#3c4454'], metalLine: '#252a35', metalHi: '#566076', rivet: '#6e7a92',
      dirt: ['#3f3640', '#463c47', '#383039'], pebble: '#5a4f5c', weed: '#3d6a5e',
      roof: '#4f5b74', roofHi: '#66748f', roofLo: '#3b455a', face: '#333c50', faceLo: '#252c3c', window: '#14303a', windowLit: '#4fd6d0', litChance: 0.5,
      ruin: '#3d3742', ruinHi: '#4d4654', ruinLo: '#2d2832', ruinFace: '#252129', rubble: '#5c5564',
      water: ['#1d4a44', '#22574f'], waterHi: '#58c8a8', waterEdge: '#112a28', waterRim: '#4a5566',
      wallStyle: 'panel', shadow: 'rgba(4,4,10,0.42)'
    }
  };
  var themeCache = {};
  function themeOf(name) {
    if (themeCache[name]) return themeCache[name];
    var d = THEME_DIFF[name] || {}, out = {}, k;
    for (k in PAL) out[k] = PAL[k];
    for (k in d) out[k] = d[k];
    return (themeCache[name] = out);
  }
  var P = PAL;      // 正在畫的地圖的主題色（buildMapLayer 設定）

  // 16 位玩家的外套配色（亮、暗）
  var PLAYER_COLORS = [
    ['#e5484d', '#9d2a33'], ['#3e9be6', '#235f9c'], ['#f2c037', '#a97f1c'], ['#4cc76a', '#2a8244'],
    ['#b668e8', '#74389f'], ['#f08a3c', '#a65620'], ['#3fd2c8', '#218a84'], ['#f06fa8', '#a83c70'],
    ['#c8d24a', '#84902a'], ['#7f8cf5', '#4a55b0'], ['#e8e4d8', '#9a968c'], ['#9a6a44', '#5e3e26'],
    ['#58b8f0', '#2f7aa8'], ['#d94f8c', '#8c2a58'], ['#8fd68a', '#4f9150'], ['#f0a8a0', '#b06a64']
  ];
  var SKINS = ['#e9b98c', '#c98d5e', '#8c5c3c', '#f1cba6'];
  var HAIRS = ['#2a1e16', '#5c3a1e', '#c9a23a', '#1a1a22', '#b84a1e', '#8a8a92'];
  PA.PLAYER_COLORS = PLAYER_COLORS;

  // ------------------------------------------------------------------ 地圖底圖
  // 顏色一律取自 P（目前這張地圖的主題色）。ruins 主題的 P 與 V0.1 的 PAL 完全相同，
  // 而且 . : + _ , ~ # X 這幾種地磚取亂數的順序沒有變，所以都市廢墟畫出來跟 V0.1 一模一樣。
  function drawGroundTile(g, c, tx, ty) {
    var r = rng(hash2(tx, ty)), px = tx * T, py = ty * T, i;
    function speck(col, n) { g.fillStyle = col; for (var k = 0; k < n; k++) g.fillRect(px + (r() * T | 0), py + (r() * T | 0), 1, 1); }
    if (c === '.') {
      g.fillStyle = P.road[r() * 2 | 0]; g.fillRect(px, py, T, T);
      speck(P.road[2], 5); speck(P.road[3], 4);
      if (r() < 0.10) { // 裂縫
        g.fillStyle = P.roadCrack; var cx = r() * 10 | 0, cy = r() * 10 | 0;
        for (i = 0; i < 6; i++) { g.fillRect(px + cx, py + cy, 1, 1); cx += (r() < 0.6 ? 1 : 0); cy += (r() < 0.5 ? 1 : 0); }
      }
      if (r() < 0.02) { g.fillStyle = P.manhole[0]; g.fillRect(px + 4, py + 5, 7, 6); g.fillStyle = P.manhole[1]; g.fillRect(px + 5, py + 6, 5, 4); g.fillStyle = P.manhole[0]; g.fillRect(px + 6, py + 7, 3, 1); g.fillRect(px + 6, py + 9, 3, 1); } // 人孔蓋
    } else if (c === ':') {
      g.fillStyle = P.walk[r() * 3 | 0]; g.fillRect(px, py, T, T);
      g.fillStyle = P.walkLine; g.fillRect(px, py + T - 1, T, 1); g.fillRect(px + T - 1, py, 1, T);
      g.fillStyle = P.walkHi; g.fillRect(px, py, T - 1, 1);
      speck(P.walkLine, 3);
      if (r() < 0.08) { g.fillStyle = P.weed; g.fillRect(px + (r() * 12 | 0), py + T - 2, 2, 1); g.fillRect(px + (r() * 12 | 0) + 1, py + T - 3, 1, 1); }
      if (r() < 0.06) { g.fillStyle = P.rubble; g.fillRect(px + 3 + (r() * 8 | 0), py + 3 + (r() * 8 | 0), 2, 1); }
    } else if (c === '+') {
      g.fillStyle = P.plaza[(tx + ty) & 1]; g.fillRect(px, py, T, T);
      g.fillStyle = P.plazaLine; g.fillRect(px, py, T, 1); g.fillRect(px, py, 1, T);
      speck(P.plazaLine, 3);
    } else if (c === '_') {
      g.fillStyle = P.floor[(tx & 1) ? 0 : 1]; g.fillRect(px, py, T, T);
      g.fillStyle = P.floorLine; g.fillRect(px, py + 7, T, 1); g.fillRect(px, py + 15, T, 1);
      g.fillRect(px + ((ty & 1) ? 4 : 11), py, 1, 7); g.fillRect(px + ((ty & 1) ? 11 : 4), py + 8, 1, 7);
      speck(P.floor[2], 4);
    } else if (c === ',') {
      g.fillStyle = P.dirt[r() * 3 | 0]; g.fillRect(px, py, T, T);
      speck(P.dirt[1], 8); speck(P.dirt[2], 8); speck(P.pebble, 3);
      if (r() < 0.15) { g.fillStyle = P.weed; g.fillRect(px + (r() * 13 | 0), py + (r() * 13 | 0), 2, 1); }
    } else if (c === '~') {
      g.fillStyle = P.water[(tx + ty) & 1]; g.fillRect(px, py, T, T);
      g.fillStyle = P.waterHi;
      for (i = 0; i < 3; i++) g.fillRect(px + (r() * 12 | 0), py + (r() * 15 | 0), 3, 1);
    } else if (c === 'c') {
      // 水泥地：2×2 格一塊的大板，板縫、污漬、偶爾一道裂痕
      g.fillStyle = P.concrete[r() * 3 | 0]; g.fillRect(px, py, T, T);
      speck(P.concreteHi, 3); speck(P.concreteLine, 3);
      g.fillStyle = P.concreteLine;
      if (!(tx & 1)) g.fillRect(px, py, 1, T);
      if (!(ty & 1)) g.fillRect(px, py, T, 1);
      if (r() < 0.07) { g.fillStyle = P.stain; var sx = 2 + (r() * 8 | 0), sy = 2 + (r() * 8 | 0); g.fillRect(px + sx, py + sy, 4, 3); g.fillRect(px + sx + 1, py + sy - 1, 2, 5); }
      if (r() < 0.06) { g.fillStyle = P.concreteLine; var kx = 2 + (r() * 9 | 0), ky = 2 + (r() * 6 | 0); for (i = 0; i < 5; i++) { g.fillRect(px + kx, py + ky, 1, 1); kx += (r() < 0.5 ? 1 : 0); ky += 1; } }
    } else if (c === '=') {
      // 金屬板：每格一塊，四角鉚釘、防滑紋
      g.fillStyle = P.metal[(tx + ty) & 1]; g.fillRect(px, py, T, T);
      g.fillStyle = P.metalHi; g.fillRect(px, py, T - 1, 1); g.fillRect(px, py, 1, T - 1);
      g.fillStyle = P.metalLine; g.fillRect(px, py + T - 1, T, 1); g.fillRect(px + T - 1, py, 1, T);
      for (i = 0; i < 4; i++) { g.fillRect(px + 4 + (i % 2) * 5 + ((i >> 1) ? 2 : 0), py + 5 + (i >> 1) * 5, 2, 1); }
      g.fillStyle = P.rivet; g.fillRect(px + 2, py + 2, 1, 1); g.fillRect(px + T - 4, py + 2, 1, 1); g.fillRect(px + 2, py + T - 4, 1, 1); g.fillRect(px + T - 4, py + T - 4, 1, 1);
      if (r() < 0.10) { g.fillStyle = P.metalLine; g.fillRect(px + 3 + (r() * 8 | 0), py + 3 + (r() * 8 | 0), 3, 1); }
    } else if (c === 'g') {
      // 草地：深淺草色、草叢、偶爾一朵小花
      g.fillStyle = P.grass[r() * 3 | 0]; g.fillRect(px, py, T, T);
      speck(P.grass[1], 6); speck(P.grassLo, 6);
      g.fillStyle = P.grassHi;
      for (i = 0; i < 3; i++) { var gx = r() * 14 | 0, gy = 1 + (r() * 13 | 0); g.fillRect(px + gx, py + gy, 1, 2); g.fillRect(px + gx + 1, py + gy - 1, 1, 2); }
      if (r() < 0.05) { g.fillStyle = '#cfc7a0'; g.fillRect(px + 2 + (r() * 11 | 0), py + 2 + (r() * 11 | 0), 1, 1); }
    } else if (c === 's') {
      // 沙地：細顆粒加幾道風紋
      g.fillStyle = P.sand[r() * 3 | 0]; g.fillRect(px, py, T, T);
      speck(P.sandHi, 6); speck(P.sandLo, 6);
      g.fillStyle = P.sandLo;
      if (r() < 0.35) { var wy = 2 + (r() * 11 | 0), wx = r() * 8 | 0; g.fillRect(px + wx, py + wy, 5, 1); g.fillRect(px + wx + 4, py + wy + 1, 3, 1); }
      if (r() < 0.06) { g.fillStyle = P.pebble; g.fillRect(px + 3 + (r() * 9 | 0), py + 3 + (r() * 9 | 0), 2, 1); }
    } else {
      g.fillStyle = P.base; g.fillRect(px, py, T, T);
    }
  }

  function solid(tx, ty) { var row = MAP.tiles[ty]; if (!row) return true; var c = row[tx]; return c === undefined || c === '#' || c === 'X'; }

  function drawWallTile(g, c, tx, ty) {
    var r = rng(hash2(tx + 99, ty + 7)), px = tx * T, py = ty * T, ruin = c === 'X', k;
    var top = ruin ? P.ruin : P.roof, hi = ruin ? P.ruinHi : P.roofHi, lo = ruin ? P.ruinLo : P.roofLo;
    var up = solid(tx, ty - 1), dn = solid(tx, ty + 1), lf = solid(tx - 1, ty), rt = solid(tx + 1, ty);
    var style = ruin ? 'window' : P.wallStyle;
    g.fillStyle = top; g.fillRect(px, py, T, T);
    // 屋頂紋理
    if (style === 'corrugated') {            // 浪板：直條紋
      g.fillStyle = lo; for (k = 3; k < T; k += 4) g.fillRect(px + k, py, 1, T);
      g.fillStyle = hi; for (k = 1; k < T; k += 4) g.fillRect(px + k, py, 1, T);
      if (r() < 0.18) { g.fillStyle = '#6a4a38'; g.fillRect(px + (r() * 12 | 0), py + (r() * 9 | 0), 3, 2); }      // 鏽斑
    } else if (style === 'bunker') {         // 掩體水泥：板縫與彈痕
      g.fillStyle = lo; if (!(tx & 1)) g.fillRect(px, py, 1, T); if (!(ty & 1)) g.fillRect(px, py, T, 1);
      for (k = 0; k < 3; k++) g.fillRect(px + (r() * 15 | 0), py + (r() * 11 | 0), 1, 1);
      g.fillStyle = hi; for (k = 0; k < 3; k++) g.fillRect(px + (r() * 15 | 0), py + (r() * 11 | 0), 2, 1);
    } else if (style === 'panel') {          // 鋼板：每格一塊，四角螺栓
      g.fillStyle = lo; g.fillRect(px, py + T - 1, T, 1); g.fillRect(px + T - 1, py, 1, T);
      g.fillStyle = hi; g.fillRect(px + 1, py + 1, T - 3, 1); g.fillRect(px + 1, py + 1, 1, T - 3);
      g.fillStyle = lo; g.fillRect(px + 3, py + 3, 1, 1); g.fillRect(px + T - 5, py + 3, 1, 1); g.fillRect(px + 3, py + T - 5, 1, 1); g.fillRect(px + T - 5, py + T - 5, 1, 1);
    } else {
      g.fillStyle = lo; for (k = 0; k < (ruin ? 7 : 3); k++) g.fillRect(px + (r() * 15 | 0), py + (r() * 11 | 0), ruin ? 2 : 1, 1);
      g.fillStyle = hi; for (k = 0; k < (ruin ? 4 : 2); k++) g.fillRect(px + (r() * 15 | 0), py + (r() * 11 | 0), 1, 1);
      if (ruin && r() < 0.4) { g.fillStyle = P.rubble; g.fillRect(px + 2 + (r() * 10 | 0), py + 2 + (r() * 7 | 0), 2, 2); g.fillStyle = P.outline; g.fillRect(px + 3 + (r() * 10 | 0), py + 3 + (r() * 7 | 0), 2, 1); }
    }
    // 邊緣高光與陰影
    if (!up) { g.fillStyle = hi; g.fillRect(px, py, T, 1); }
    if (!lf) { g.fillStyle = hi; g.fillRect(px, py, 1, T); }
    if (!rt) { g.fillStyle = lo; g.fillRect(px + T - 1, py, 1, T); }
    // 朝南的牆面（假的高度感）
    if (!dn) {
      g.fillStyle = ruin ? P.ruinFace : P.face; g.fillRect(px, py + T - 6, T, 6);
      g.fillStyle = P.faceLo; g.fillRect(px, py + T - 1, T, 1);
      g.fillStyle = lo; g.fillRect(px, py + T - 7, T, 1);
      if (ruin) {
        g.fillStyle = P.faceLo; g.fillRect(px + (r() * 10 | 0), py + T - 5, 3, 2); g.fillRect(px + (r() * 12 | 0), py + T - 3, 2, 2);
      } else if (style === 'corrugated') {
        g.fillStyle = P.faceLo; for (k = 1; k < T; k += 3) g.fillRect(px + k, py + T - 6, 1, 5);
        if (r() < 0.12) { g.fillStyle = P.windowLit; g.fillRect(px + 7, py + T - 5, 2, 2); }                          // 壁燈
      } else if (style === 'bunker') {
        g.fillStyle = P.window; g.fillRect(px + 3, py + T - 4, 10, 1);                                                // 射口
        g.fillStyle = P.faceLo; g.fillRect(px + (r() * 12 | 0), py + T - 6, 2, 1);
      } else if (style === 'panel') {
        g.fillStyle = P.faceLo; g.fillRect(px, py + T - 6, 1, 5); g.fillRect(px + 8, py + T - 6, 1, 5);
        g.fillStyle = r() < P.litChance ? P.windowLit : P.window; g.fillRect(px + 2, py + T - 4, 5, 1); g.fillRect(px + 10, py + T - 4, 5, 1);   // 燈條
      } else {
        var lit = r() < P.litChance;
        g.fillStyle = lit ? P.windowLit : P.window;
        g.fillRect(px + 3, py + T - 5, 4, 3); g.fillRect(px + 9, py + T - 5, 4, 3);
      }
    }
    // 外框
    g.fillStyle = P.outline;
    if (!up) g.fillRect(px, py - 1, T, 1);
    if (!dn) g.fillRect(px, py + T, T, 1);
    if (!lf) g.fillRect(px - 1, py, 1, T);
    if (!rt) g.fillRect(px + T, py, 1, T);
  }

  var CAR_COLORS = [['#8e3d30', '#6a2a22', '#b85a48'], ['#2f6f74', '#204e52', '#4a9298'], ['#a8882f', '#7a6220', '#c9a84a'], ['#565f7a', '#3c4358', '#737da0']];

  function drawCar(g, o) {
    var col = CAR_COLORS[o.v % 4], horiz = o.w > o.h;
    var c = mk(30, 14), x = ctxOf(c), r = rng(o.x * 31 + o.y);
    x.fillStyle = PAL.outline; x.fillRect(1, 0, 28, 14); x.fillRect(0, 1, 30, 12);
    x.fillStyle = '#17161c'; x.fillRect(4, 0, 5, 14); x.fillRect(21, 0, 5, 14);          // 輪胎
    x.fillStyle = col[0]; x.fillRect(1, 1, 28, 12);
    x.fillStyle = col[2]; x.fillRect(2, 1, 26, 1); x.fillRect(1, 2, 1, 3);
    x.fillStyle = col[1]; x.fillRect(2, 11, 26, 2); x.fillRect(27, 2, 2, 10);
    x.fillStyle = '#1b2230'; x.fillRect(8, 2, 4, 10); x.fillRect(19, 2, 3, 10);          // 前後擋風玻璃
    x.fillStyle = '#2c3a52'; x.fillRect(9, 3, 1, 4); x.fillRect(20, 3, 1, 3);
    x.fillStyle = col[1]; x.fillRect(12, 2, 7, 10);                                      // 車頂
    x.fillStyle = col[0]; x.fillRect(13, 3, 5, 8);
    x.fillStyle = '#e8d890'; x.fillRect(1, 2, 1, 2); x.fillRect(1, 10, 1, 2);            // 頭燈
    x.fillStyle = '#7a1c1c'; x.fillRect(28, 2, 1, 2); x.fillRect(28, 10, 1, 2);
    x.fillStyle = '#4a2a1c'; for (var k = 0; k < 7; k++) x.fillRect(2 + (r() * 26 | 0), 1 + (r() * 12 | 0), 1 + (r() * 2 | 0), 1); // 鏽斑
    if (o.v % 2 === 1) { x.fillStyle = '#17161c'; x.fillRect(22, 4, 5, 5); x.fillStyle = '#2b2622'; x.fillRect(23, 5, 3, 3); }          // 燒毀的引擎蓋
    g.save();
    if (horiz) { if (o.v >= 2) { g.translate(o.x + 30, o.y); g.scale(-1, 1); g.drawImage(c, 0, 0); } else g.drawImage(c, o.x, o.y); }
    else { g.translate(o.x + 14, o.y); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); }
    g.restore();
  }

  // 把一張「橫的」物件圖貼到物件位置；直的物件轉 90 度（圖的左端朝上）
  function blitObj(g, c, o) {
    if (o.w >= o.h) { g.drawImage(c, o.x, o.y); return; }
    g.save(); g.translate(o.x + o.w, o.y); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); g.restore();
  }

  // 貨櫃：鏽紅、藍、綠、土黃四色；浪板條紋、兩端角柱、一端是門（門栓）
  var CONTAINER_COLORS = [['#9c4a34', '#733425', '#bd6648'], ['#3f6494', '#2b4669', '#5b83b6'], ['#4d7c58', '#35573d', '#6b9c76'], ['#b08a3c', '#806428', '#cfa957']];
  function drawContainer(g, o) {
    var col = CONTAINER_COLORS[o.v % 4], c = mk(34, 14), x = ctxOf(c), r = rng(o.x * 17 + o.y * 3 + 5), k;
    x.fillStyle = PAL.outline; x.fillRect(0, 0, 34, 14);
    x.fillStyle = col[0]; x.fillRect(1, 1, 32, 12);
    x.fillStyle = col[1]; for (k = 4; k < 30; k += 3) x.fillRect(k, 2, 1, 10);                    // 浪板
    x.fillStyle = col[2]; for (k = 5; k < 30; k += 3) x.fillRect(k, 2, 1, 10);
    x.fillStyle = col[2]; x.fillRect(1, 1, 32, 1);                                                // 上緣高光
    x.fillStyle = col[1]; x.fillRect(1, 11, 32, 2);                                               // 下緣陰影
    x.fillStyle = col[1]; x.fillRect(1, 1, 2, 12); x.fillRect(31, 1, 2, 12);                      // 角柱
    x.fillStyle = '#c8ccd6'; x.fillRect(1, 1, 1, 1); x.fillRect(32, 1, 1, 1); x.fillRect(1, 12, 1, 1); x.fillRect(32, 12, 1, 1); // 角件
    x.fillStyle = PAL.outline; x.fillRect(28, 2, 1, 10);                                          // 門縫
    x.fillStyle = '#c8ccd6'; x.fillRect(29, 3, 1, 8); x.fillRect(30, 6, 1, 2);                    // 門栓
    x.fillStyle = '#e8e4d8'; x.fillRect(8, 5, 5, 1); x.fillRect(8, 7, 3, 1);                      // 噴字
    x.fillStyle = '#5a3424'; for (k = 0; k < 6; k++) x.fillRect(3 + (r() * 24 | 0), 2 + (r() * 10 | 0), 1 + (r() * 2 | 0), 1); // 鏽斑
    blitObj(g, c, o);
  }

  // 沙包：三個一排的麻布袋（圓角、上亮下暗、中間一道摺痕）
  function drawSandbag(g, o) {
    var c = mk(18, 7), x = ctxOf(c), k, bx;
    x.fillStyle = PAL.outline; x.fillRect(1, 0, 16, 7); x.fillRect(0, 1, 18, 5);
    for (k = 0; k < 3; k++) {
      bx = 1 + k * 6 - (k ? 1 : 0);                     // 三袋：x = 1..5、6..11、12..16
      var bw = k ? 6 : 5; if (k === 2) bw = 5;
      x.fillStyle = '#a8946a'; x.fillRect(bx, 1, bw, 5);
      x.fillStyle = '#c6b288'; x.fillRect(bx + 1, 1, bw - 2, 1); x.fillRect(bx, 2, 1, 2);
      x.fillStyle = '#7d6c4c'; x.fillRect(bx + 1, 5, bw - 1, 1); x.fillRect(bx + bw - 1, 3, 1, 3);
      x.fillStyle = '#8f7d58'; x.fillRect(bx + 1, 3, bw - 3, 1);
    }
    x.fillStyle = '#4a4030'; x.fillRect(5, 1, 1, 5); x.fillRect(11, 1, 1, 5);                     // 袋與袋之間的縫
    x.fillStyle = PAL.outline; x.fillRect(5, 1, 1, 1); x.fillRect(5, 5, 1, 1); x.fillRect(11, 1, 1, 1); x.fillRect(11, 5, 1, 1);
    blitObj(g, c, o);
  }

  // 機具（22×14）：0 加油機／發電機（紅）、1 控制台（灰，螢幕）、2 風扇機組（綠）、3 壓縮機（藍，管線）
  function drawMachine(g, o) {
    var x = o.x, y = o.y, v = o.v % 4;
    var body = ['#a4452f', '#5b6272', '#4f7256', '#3d5f8a'][v], hi = ['#c9644a', '#7c8496', '#6c9474', '#5a80ae'][v], lo = ['#74301f', '#3f4552', '#365040', '#294364'][v];
    // 都市街區的 0、1 號機具是加油站的兩台加油機：1 號畫成同款的黃色機身，不畫成控制台
    if (MAP && MAP.theme === 'city' && v === 1) { v = 0; body = '#b5912f'; hi = '#d6b450'; lo = '#80641c'; }
    g.fillStyle = PAL.outline; g.fillRect(x - 1, y - 1, 24, 16);
    g.fillStyle = body; g.fillRect(x, y, 22, 14);
    g.fillStyle = hi; g.fillRect(x, y, 22, 1); g.fillRect(x, y, 1, 14);
    g.fillStyle = lo; g.fillRect(x, y + 11, 22, 3); g.fillRect(x + 21, y, 1, 14);
    if (v === 0) {
      g.fillStyle = '#1a1c24'; g.fillRect(x + 3, y + 3, 8, 6);                                    // 儀表窗
      g.fillStyle = '#9fd0e8'; g.fillRect(x + 4, y + 4, 3, 1); g.fillStyle = '#e8d890'; g.fillRect(x + 4, y + 6, 5, 1);
      g.fillStyle = '#1a1c24'; g.fillRect(x + 14, y + 2, 5, 8); g.fillStyle = '#3c3f4c'; g.fillRect(x + 15, y + 3, 3, 6);   // 油槍座
      g.fillStyle = body === '#b5912f' ? '#2a2c36' : '#d9a441'; g.fillRect(x + 1, y + 11, 3, 1); g.fillRect(x + 7, y + 11, 3, 1); g.fillRect(x + 13, y + 11, 3, 1); g.fillRect(x + 19, y + 11, 2, 1);  // 警示條
    } else if (v === 1) {
      g.fillStyle = '#12202a'; g.fillRect(x + 2, y + 2, 9, 6); g.fillRect(x + 13, y + 2, 7, 6);   // 兩個螢幕
      g.fillStyle = '#4fd6a0'; g.fillRect(x + 3, y + 3, 5, 1); g.fillRect(x + 3, y + 5, 3, 1); g.fillRect(x + 7, y + 6, 2, 1);
      g.fillStyle = '#58b8f0'; g.fillRect(x + 14, y + 3, 2, 3); g.fillRect(x + 17, y + 4, 2, 2);
      g.fillStyle = '#e5484d'; g.fillRect(x + 3, y + 9, 1, 1); g.fillStyle = '#f2c037'; g.fillRect(x + 5, y + 9, 1, 1); g.fillStyle = '#4cc76a'; g.fillRect(x + 7, y + 9, 1, 1);
      g.fillStyle = '#2a2c36'; g.fillRect(x + 11, y + 9, 9, 1);                                   // 鍵盤
    } else if (v === 2) {
      g.fillStyle = '#1a1c24'; g.fillRect(x + 2, y + 2, 9, 9); g.fillStyle = '#3c3f4c'; g.fillRect(x + 3, y + 3, 7, 7);    // 風扇
      g.fillStyle = '#1a1c24'; g.fillRect(x + 6, y + 3, 1, 7); g.fillRect(x + 3, y + 6, 7, 1); g.fillStyle = '#aab4c4'; g.fillRect(x + 6, y + 6, 1, 1);
      g.fillStyle = lo; g.fillRect(x + 13, y + 3, 7, 1); g.fillRect(x + 13, y + 5, 7, 1); g.fillRect(x + 13, y + 7, 7, 1); // 散熱鰭片
      g.fillStyle = '#d9a441'; g.fillRect(x + 13, y + 9, 3, 1);
    } else {
      g.fillStyle = lo; g.fillRect(x + 2, y + 2, 10, 8); g.fillStyle = hi; g.fillRect(x + 3, y + 3, 8, 2);                 // 氣槽
      g.fillStyle = body; g.fillRect(x + 3, y + 5, 8, 4);
      g.fillStyle = '#aab4c4'; g.fillRect(x + 12, y + 4, 4, 1); g.fillRect(x + 15, y + 4, 1, 5); g.fillRect(x + 15, y + 8, 4, 1);   // 管線
      g.fillStyle = '#1a1c24'; g.fillRect(x + 16, y + 2, 4, 4); g.fillStyle = '#e8e4d8'; g.fillRect(x + 17, y + 3, 2, 2); g.fillStyle = '#e5484d'; g.fillRect(x + 18, y + 3, 1, 1); // 壓力表
    }
  }

  function drawObject(g, o) {
    var x = o.x, y = o.y, w = o.w, h = o.h, i;
    if (o.type === 'car') { drawCar(g, o); return; }
    if (o.type === 'container') { drawContainer(g, o); return; }
    if (o.type === 'sandbag') { drawSandbag(g, o); return; }
    if (o.type === 'machine') { drawMachine(g, o); return; }
    if (o.type === 'pillar') {
      // 水泥方柱：外框、頂面、右下的暗面，底部一圈警示漆
      g.fillStyle = PAL.outline; g.fillRect(x - 1, y - 1, w + 2, h + 2);
      g.fillStyle = '#7d8088'; g.fillRect(x, y, w, h);
      g.fillStyle = '#9b9ea8'; g.fillRect(x, y, w, 1); g.fillRect(x, y, 1, h);
      g.fillStyle = '#5b5e66'; g.fillRect(x + w - 2, y + 1, 2, h - 1); g.fillRect(x + 1, y + h - 2, w - 1, 2);
      g.fillStyle = '#8c8f98'; g.fillRect(x + 2, y + 2, w - 5, h - 5);
      g.fillStyle = '#a9acb6'; g.fillRect(x + 2, y + 2, w - 5, 1);
      g.fillStyle = '#d9a441'; g.fillRect(x + 1, y + h - 2, 2, 1); g.fillRect(x + 5, y + h - 2, 2, 1);
      return;
    }
    if (o.type === 'barrier') {
      g.fillStyle = PAL.outline; g.fillRect(x - 1, y - 1, w + 2, h + 2);
      g.fillStyle = '#a2a3aa'; g.fillRect(x, y, w, h);
      g.fillStyle = '#c4c5cc'; g.fillRect(x, y, w, 1);
      if (w > h) { g.fillStyle = '#6f7078'; g.fillRect(x, y + h - 2, w, 2); for (i = 0; i < w; i += 4) { g.fillStyle = (i / 4) & 1 ? '#2a2a30' : '#d9a441'; g.fillRect(x + i, y + 1, 4, 2); } }
      else { g.fillStyle = '#6f7078'; g.fillRect(x + w - 2, y, 2, h); for (i = 0; i < h; i += 4) { g.fillStyle = (i / 4) & 1 ? '#2a2a30' : '#d9a441'; g.fillRect(x + 1, y + i, 2, 4); } }
      return;
    }
    if (o.type === 'crate') {
      var metal = o.v === 1;
      g.fillStyle = PAL.outline; g.fillRect(x - 1, y - 1, w + 2, h + 2);
      g.fillStyle = metal ? '#5a6478' : '#8c643a'; g.fillRect(x, y, w, h);
      g.fillStyle = metal ? '#7a869c' : '#ab7e4c'; g.fillRect(x, y, w, 1); g.fillRect(x, y, 1, h);
      g.fillStyle = metal ? '#3e4656' : '#6a4826'; g.fillRect(x, y + h - 2, w, 2); g.fillRect(x + w - 1, y, 1, h);
      g.fillStyle = metal ? '#3e4656' : '#6a4826';
      if (metal) { g.fillRect(x + 2, y + 3, w - 4, 1); g.fillRect(x + 2, y + 6, w - 4, 1); g.fillStyle = '#d9a441'; g.fillRect(x + 4, y + 4, 4, 2); }
      else { for (i = 1; i < w - 1; i++) { g.fillRect(x + i, y + i, 1, 1); g.fillRect(x + w - 1 - i, y + i, 1, 1); } }
      return;
    }
    if (o.type === 'barrel') {
      g.fillStyle = PAL.outline; g.fillRect(x + 1, y - 1, 6, 10); g.fillRect(x - 1, y + 1, 10, 6); g.fillRect(x, y, 8, 8);
      g.fillStyle = '#b5472f'; g.fillRect(x + 1, y, 6, 8); g.fillRect(x, y + 1, 8, 6);
      g.fillStyle = '#d96a4a'; g.fillRect(x + 2, y + 1, 3, 2);
      g.fillStyle = '#7c2c1e'; g.fillRect(x + 1, y + 6, 6, 1); g.fillRect(x + 6, y + 2, 1, 4);
      g.fillStyle = '#2a2a30'; g.fillRect(x + 3, y + 3, 2, 2);
      return;
    }
  }

  // 可以畫標線的地面：柏油、水泥、金屬板（人行道、草地、室內不畫）
  function markable(ch) { return ch === '.' || ch === 'c' || ch === '='; }

  function buildMapLayer(map) {
    var prevMap = MAP, prevP = P;
    MAP = map; P = themeOf(map.theme || 'ruins');
    var c = mk(MAP.PW, MAP.PH), g = ctxOf(c), tx, ty, ch, i, o;
    function at(x, y) { var row = MAP.tiles[y]; return row ? row[x] : undefined; }
    // 1) 地面
    for (ty = 0; ty < MAP.H; ty++) for (tx = 0; tx < MAP.W; tx++) {
      ch = MAP.tiles[ty][tx];
      if (ch === '#' || ch === 'X') { g.fillStyle = P.base; g.fillRect(tx * T, ty * T, T, T); }
      else drawGroundTile(g, ch, tx, ty);
    }
    // 水坑邊緣
    for (ty = 0; ty < MAP.H; ty++) for (tx = 0; tx < MAP.W; tx++) if (MAP.tiles[ty][tx] === '~') {
      g.fillStyle = P.waterEdge;
      if (at(tx, ty - 1) !== '~') g.fillRect(tx * T, ty * T, T, 2);
      if (at(tx, ty + 1) !== '~') g.fillRect(tx * T, ty * T + T - 1, T, 1);
      if (at(tx - 1, ty) !== '~') g.fillRect(tx * T, ty * T, 2, T);
      if (at(tx + 1, ty) !== '~') g.fillRect(tx * T + T - 1, ty * T, 1, T);
      g.fillStyle = P.waterRim;
      if (at(tx, ty - 1) !== '~') g.fillRect(tx * T, ty * T - 2, T, 2);
      if (at(tx, ty + 1) !== '~') g.fillRect(tx * T, ty * T + T, T, 2);
      if (at(tx - 1, ty) !== '~') g.fillRect(tx * T - 2, ty * T - 2, 2, T + 4);
      if (at(tx + 1, ty) !== '~') g.fillRect(tx * T + T, ty * T - 2, 2, T + 4);
    }
    // 2) 路面標線（讀 map.marks；虛線只畫在馬路／水泥／金屬板上）
    function isRoad(x, y) { var r = MAP.tiles[y / T | 0]; return !!r && markable(r[x / T | 0]); }
    function dashH(y, x0, x1, col) { g.fillStyle = col; for (var x = x0; x < x1; x += 14) for (var k = 0; k < 8; k++) if (isRoad(x + k, y)) g.fillRect(x + k, y, 1, 2); }
    function dashV(x, y0, y1, col) { g.fillStyle = col; for (var y = y0; y < y1; y += 14) for (var k = 0; k < 8; k++) if (isRoad(x, y + k)) g.fillRect(x, y + k, 2, 1); }
    function zebraV(x, y0, y1, col) { g.fillStyle = col; for (var y = y0 + 2; y < y1 - 2; y += 5) g.fillRect(x, y, 10, 2); }
    function zebraH(y, x0, x1, col) { g.fillStyle = col; for (var x = x0 + 2; x < x1 - 2; x += 5) g.fillRect(x, y, 2, 10); }
    var marks = MAP.marks || [];
    for (i = 0; i < marks.length; i++) {
      var m = marks[i], dim = m[4] === 'dim';
      if (m[0] === 'dashH') dashH(m[1], m[2], m[3], dim ? P.laneDim : P.lane);
      else if (m[0] === 'dashV') dashV(m[1], m[2], m[3], dim ? P.laneDim : P.lane);
      else if (m[0] === 'zebraV') zebraV(m[1], m[2], m[3], P.white);
      else if (m[0] === 'zebraH') zebraH(m[1], m[2], m[3], P.white);
    }
    // 3) 陰影
    g.fillStyle = P.shadow;
    for (i = 0; i < MAP.rects.length; i++) {
      var rc = MAP.rects[i]; if (rc.type === 'pit') continue;
      var d = rc.type === 'wall' ? 4 : 2;
      g.fillRect(rc.x + d, rc.y + d, rc.w, rc.h);
    }
    // 4) 牆
    for (ty = 0; ty < MAP.H; ty++) for (tx = 0; tx < MAP.W; tx++) {
      ch = MAP.tiles[ty][tx];
      if (ch === '#' || ch === 'X') drawWallTile(g, ch, tx, ty);
    }
    // 5) 物件（補給箱會開關，不畫進底圖）
    for (i = 0; i < MAP.objects.length; i++) { o = MAP.objects[i]; if (o.type !== 'supply') drawObject(g, o); }
    MAP = prevMap; P = prevP;
    return c;
  }

  function buildSupplySprites() {
    var on = mk(12, 12), g = ctxOf(on);
    g.fillStyle = PAL.outline; g.fillRect(0, 0, 12, 12);
    g.fillStyle = '#3fa66a'; g.fillRect(1, 1, 10, 10);
    g.fillStyle = '#62cf8c'; g.fillRect(1, 1, 10, 1); g.fillRect(1, 1, 1, 10);
    g.fillStyle = '#2a7448'; g.fillRect(1, 9, 10, 2);
    g.fillStyle = '#f4f4ec'; g.fillRect(5, 3, 2, 6); g.fillRect(3, 5, 6, 2);
    var off = mk(12, 12); g = ctxOf(off);
    g.fillStyle = PAL.outline; g.fillRect(0, 0, 12, 12);
    g.fillStyle = '#3a3c48'; g.fillRect(1, 1, 10, 10);
    g.fillStyle = '#22232c'; g.fillRect(2, 2, 8, 8);
    g.fillStyle = '#4c4f5e'; g.fillRect(1, 1, 10, 1);
    return { on: on, off: off };
  }

  // ------------------------------------------------------------------ 角色
  // 以「局部座標」描述俯視角色（lx 朝前、ly 朝右），再對 8 個方向做最近鄰取樣，
  // 這樣斜向也是乾淨的像素，不會有旋轉後的模糊。
  var S = 16, C = 8;
  var POSES = 6; // 0,1 站立呼吸；2~5 走路四格

  function hex(c) { return [parseInt(c.substr(1, 2), 16), parseInt(c.substr(3, 2), 16), parseInt(c.substr(5, 2), 16)]; }
  function shade(c, k) { var a = hex(c); return [Math.max(0, Math.min(255, a[0] * k | 0)), Math.max(0, Math.min(255, a[1] * k | 0)), Math.max(0, Math.min(255, a[2] * k | 0))]; }

  /*
   * 角色外觀（V0.4）：shared/characters.js 每個角色的 look。沒指定的項目照玩家編號自動決定（V0.3 以前的樣子）。
   * 外套永遠是玩家自己的顏色（場上靠它分辨誰是誰）；角色決定頭部造型、膚色、髮色、鞋子、背包、強調色和體型。
   * 例外：look.coat 有寫的角色用自己的外套顏色（測試用角色「利刃」的黑色長風衣）。
   * 「利刃」用到的額外造型：head 'mask'（防毒面具）、longCoat（長風衣下襬）、hoses（頭和背後的軟管）、sheath（腰間的刀鞘）。
   * 「吸血鬼」用到的：head 'slick'（後梳短髮，露出額頭和整張臉，暗紅的眼睛）、cape（高領披風：豎起來的領子、披在肩上、拖到身後）、
   *   lining（披風內襯的顏色：領子內側和下襬的邊看得到）。
   * 「溫迪戈」用到的：head 'antler'（鹿角鐵盔：整顆頭包住，面甲的縫裡兩點冰藍的光，兩側各一支分岔的鹿角；鹿角的顏色是 look.hair）、
   *   plate（厚重的舊鎧甲：兩片大肩甲、背上的鐵板、鏽斑；鏽的顏色是 look.accent）、
   *   size（整個人放大：格子從 16×16 變成 24×24，回傳的 cell 就是格子邊長，畫的人要照它取圖）。
   * 「巫妖」（V0.8）用到的：head 'crown'（骷髏頭：兩個黑眼窩裡各一點靈火（look.accent）、鼻孔、一排牙；頭上一圈殘缺的王冠（look.hair），
   *   後面缺了一段、尖齒有長有短，正後方一顆靈火色的寶石）、robe（破舊的長袍：比一般外套寬的肩、兩隻寬袖和袖口的骨手、
   *   拖在身後的破下襬——邊緣一截一截參差不齊、有破洞，走路時左右擺；袍子上零星的符文是 look.accent）、
   *   float（離地漂浮：不畫腳；浮起來的高度和影子由 render.js 處理）。
 * 「喪屍」（V0.9，喪屍模式的電腦對手）用到的：head 'rot'（腐爛的頭：一塊塊掉光的頭髮、腐斑、兩點發亮的眼睛（look.accent）、
 *   咧開帶血的嘴）、rags（破爛的衣服：破洞露出皮膚、血跡）、reach（兩隻手直直往前伸）。
 * 「無止境的飢餓」（V0.7.2，溫迪戈）：lv = 第幾級、grow = 這一級的體型倍率（再乘上 size；大到 1.45 倍以上格子變成 32×32）。一級比一級猙獰：
 *   1 面甲縫裡的光從冰藍變成血紅、面甲和胸口沾血；2 鹿角變長多一根分岔、鎧甲裂開透出暗紅的光；
 *   3 肩甲長出骨刺、眼睛的光變大；4 鹿角再分岔成一大叢、面甲下面咧開一排尖牙、裂縫的光變亮。
   * 「狼之時刻」（V0.9.2）用的是另一種圖：look.tall = 48×48 的高個子角色圖（V0.9.3 起和其他角色一樣是從正上方看的，只是比較大、動作畫在圖裡），像素由 public/js/tall.js 算，
   *   這裡的 genTallSheet 只負責貼到 canvas 上、做全白和黑影兩張剪影。回傳的東西多了 tall、ax / ay（玩家的位置在格子裡的哪一點）、
   *   cig（菸頭的位置）、dark（黑影的樣子：超速、暗黑強襲用）；外套顏色固定，所以不分玩家顏色。
   */
  var HEAD_STYLES = ['hair', 'cap', 'helmet', 'hood', 'mask', 'slick', 'antler', 'crown', 'rot', 'veil', 'beak', 'regal'];   // 9 veil、10 beak：V0.9.1 食腐者之王、食腐者；11 regal：V0.9.4 血宴君王（另外一套畫法，見 genRegalSheet）
  // 王冠的尖齒（V0.8，巫妖）：[角度（頭的正後方 = π）, 長度]；殘缺的王冠——有一支斷了、後面左邊缺了一段
  var CROWN_TINES = [[Math.PI, 1.15], [Math.PI - 0.75, 0.95], [Math.PI + 0.75, 0.45], [Math.PI - 1.5, 0.8], [Math.PI + 1.5, 0.9]];
  // 點 (x, y) 到線段的距離（畫鹿角用）
  function segDist(x, y, x0, y0, x1, y1) {
    var dx = x1 - x0, dy = y1 - y0, t = ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    var px = x0 + dx * t - x, py = y0 + dy * t - y;
    return Math.sqrt(px * px + py * py);
  }
  // 鹿角（右邊那一支；左邊鏡射）：主幹從鐵盔側面往外、往後長，末端往前彎；中段一根往前的分岔，後面一根短的
  var ANTLER = [[0.3, 1.8, -0.6, 4.4], [-0.6, 4.4, 0.4, 7.0], [-0.1, 3.0, 1.9, 3.9], [-0.6, 4.4, -2.1, 5.6], [-0.2, 5.6, 1.5, 6.1]];
  // 「無止境的飢餓」第 2 級起鹿角變長、多一根分岔；第 4 級再長成一大叢（V0.7.2）
  var ANTLER2 = [[0.4, 7.0, 1.5, 7.9], [0.1, 6.4, -1.3, 7.6]];
  var ANTLER4 = [[1.5, 7.9, 2.8, 8.2], [0.9, 7.5, 0.6, 8.9], [-1.3, 7.6, -2.5, 8.3], [1.9, 3.9, 3.0, 3.5], [-2.1, 5.6, -3.0, 6.6]];
  // 第 3 級起肩甲長出的骨刺（局部座標，ly 取絕對值、左右對稱）
  var SPIKES = [[0.1, 5.2, -0.5, 7.3], [-1.5, 4.8, -2.4, 6.7], [1.3, 4.6, 1.5, 6.4]];
  function css(a) { return 'rgb(' + a[0] + ',' + a[1] + ',' + a[2] + ')'; }
  function lookOf(chIdx) { var C = PA.CHARACTERS; return (C && C.at(chIdx || 0).look) || {}; }
  function lookColors(colorIdx, look) {
    var skin = look.skin || SKINS[colorIdx % SKINS.length], hair = look.hair || HAIRS[(colorIdx * 5 + 1) % HAIRS.length];
    return { skin: skin, hair: hair };
  }

  /*
   * 君王（V0.9.4，測試用角色「血宴君王」；look.head 'regal'）：48×48 的大圖，和上面那一套「16 格放大」的畫法分開，直接用像素當單位畫。
   * 一樣是俯視、用局部座標（lx 朝前、ly 朝右）對 8 個方向取樣。由上往下蓋的順序：
   *   王冠（一圈血凝成的晶刺，後面最長；底下一道金圈，後腦一顆紅寶石）→ 頭（蒼白的臉、兩點發亮的紅眼、往後梳的銀白頭髮）
   *   → 披到背上的長髮（髮尾分成兩束）→ 豎起來的高領（外面是夜色、內側是血紅、領口一道金邊）
   *   → 兩隻手（黑甲、金袖口、蒼白的手、紅色的指爪）→ 胸甲（黑甲鑲金邊，胸口一顆發亮的血核）
   *   → 蝠翼一樣的大肩甲（四根翼骨往側後方張開，骨尖鑲金，骨與骨之間是血紅的翼膜，外緣像蝙蝠翅膀一樣一段一段凹進去）
   *   → 拖在身後的披風（夜色的布、一道一道的摺、零星的星點；邊上翻出血紅的內襯和一道金線；下襬裂成五條尾巴，走路時左右擺）
   * 顏色：coat 披風外面、lining 內襯與翼膜、trim 金邊、hair 頭髮、skin 皮膚、accent 眼睛、血晶和血核。
   */
  var REGAL_CELL = 48;
  var REGAL_SPIKES = [[Math.PI, 6.6], [2.45, 5.6], [-2.45, 5.6], [1.75, 4.4], [-1.75, 4.4]];      // 王冠的晶刺（都在後半圈，不擋臉）：[角度（正前方 = 0）, 長度]
  var REGAL_FINGERS = [[-0.8, 7.4], [-0.12, 12.4], [0.5, 13.0], [1.08, 10.4]];                                              // 翼骨：[角度（0 = 正側面、負的往前、π/2 = 正後方）, 長度]
  function genRegalSheet(colorIdx, look) {
    var S2 = REGAL_CELL, C2 = S2 / 2, out = hex(PAL.outline);
    var coat = look.coat || '#17122b', lin = look.lining || '#b0102a', trimC = look.trim || '#d9a441', acc = look.accent || '#ff2a3c';
    var hairC = look.hair || '#dcd8ea', skinC = look.skin || '#ece2dc';
    var cl = hex(coat), clL = shade(coat, 1.7), clD = shade(coat, 0.58);
    var li = hex(lin), liD = shade(lin, 0.6), liH = shade(lin, 1.35);
    var gold = hex(trimC), goldD = shade(trimC, 0.6), goldH = shade(trimC, 1.32);
    var skin = hex(skinC), skinD = shade(skinC, 0.78);
    var hair = hex(hairC), hairD = shade(hairC, 0.74), hairDD = shade(hairC, 0.5);
    var eye = hex(acc), eyeH = [255, 214, 220], cryD = shade(acc, 0.5), cryM = shade(acc, 0.76);
    var arm = [22, 18, 34], armL = [50, 44, 72], armD = [10, 8, 18], star = [207, 200, 255];
    var sheet = mk(S2 * POSES, S2 * 8), g = ctxOf(sheet);
    var white = mk(S2 * POSES, S2 * 8), gw = ctxOf(white);
    var F = REGAL_FINGERS, SPK = REGAL_SPIKES, i;

    for (var dir = 0; dir < 8; dir++) for (var pose = 0; pose < POSES; pose++) {
      var th = dir * Math.PI / 4, cs = Math.cos(th), sn = Math.sin(th);
      var img = g.createImageData(S2, S2), d = img.data, filled = new Uint8Array(S2 * S2);
      var stride = pose >= 2 ? [3.2, 0, -3.2, 0][pose - 2] : 0, twist = pose >= 2 ? [0.12, 0, -0.12, 0][pose - 2] : 0;
      var breathe = pose === 1 ? 1 : 0, ct = Math.cos(twist), st = Math.sin(twist);
      for (var py = 0; py < S2; py++) for (var px = 0; px < S2; px++) {
        var wx = px + 0.5 - C2, wy = py + 0.5 - C2;
        var lx = wx * cs + wy * sn, ly = -wx * sn + wy * cs, ay = Math.abs(ly), sgn = ly < 0 ? -1 : 1;
        var lightSide = (wx + wy) < 0.8;      // 光從左上來
        var c = null, hx = lx - 1.5, hr = Math.sqrt(hx * hx + ly * ly);
        // ---- 王冠的晶刺
        if (hr > 3.3 && hr < 11.6) for (i = 0; i < SPK.length && !c; i++) {
          var sa = SPK[i][0], sl = SPK[i][1], bx0 = Math.cos(sa) * 3.4, by0 = Math.sin(sa) * 3.4, tx0 = Math.cos(sa) * (4.2 + sl), ty0 = Math.sin(sa) * (4.2 + sl);
          var fr = ((hx - bx0) * (tx0 - bx0) + (ly - by0) * (ty0 - by0)) / ((tx0 - bx0) * (tx0 - bx0) + (ty0 - by0) * (ty0 - by0));
          fr = fr < 0 ? 0 : (fr > 1 ? 1 : fr);
          if (segDist(hx, ly, bx0, by0, tx0, ty0) < 1.25 * (1 - fr) + 0.42) c = fr > 0.8 ? eyeH : (fr < 0.3 ? cryD : (lightSide ? eye : cryM));      // 血晶：根部暗紅、中段鮮紅、尖端發白
        }
        // ---- 頭
        if (!c && hr <= 4.5) {
          if (hx > 0.45) {
            c = lightSide ? skin : skinD;
            if (hx > 1.9 && hx < 3.3 && ay > 0.9 && ay < 2.3) c = eye;                                                  // 兩點發亮的紅眼
            else if (hx > 3.4 && ay < 0.75) c = skinD;
          } else {
            var hs = Math.floor((ly + 12) * 1.25) & 1;
            c = lightSide ? (hs ? hair : hairD) : (hs ? hairD : hairDD);
            if (ay < 0.5) c = hairDD;                                                                                   // 中分的髮線
          }
          if (hr > 3.55 && hx < 0.6 && hx > -3.5) c = lightSide ? gold : goldD;                                         // 王冠的金圈（細細一圈，只圍著後腦）
          if (hx <= -3.4 && ay < 1.1) c = eye;                                                                          // 後腦的紅寶石
        }
        // ---- 披到背上的長髮：往後越來越窄，髮尾分成兩束、參差不齊
        if (!c && lx < -1.4 && lx > -11.2) {
          var hl = -lx, hy2 = ly - stride * 0.2 * (hl / 10), hw0 = 3.7 - 0.17 * (hl - 1.4);
          if (Math.abs(hy2) < hw0 && !(hl > 6.8 && Math.abs(hy2) < 0.55) && !(hl > 9.8 && (Math.floor((hy2 + 9) * 1.6) & 1))) {
            var hs2 = Math.floor((hy2 + 12) * 1.25) & 1;
            c = lightSide ? (hs2 ? hair : hairD) : (hs2 ? hairD : hairDD);
          }
        }
        // ---- 高領：圍著後腦和兩側
        if (!c && hr > 4.5 && hr <= 6.9 && hx < 1.5) c = hx > 0.4 && hr > 5.6 ? (lightSide ? gold : goldD) : (hr < 5.5 ? (lightSide ? li : liD) : (hr > 6.2 ? clD : (lightSide ? clL : cl)));      // 裡面血紅、外面夜色，只有前面兩個領尖是金的
        // ---- 手：黑甲的袖子、金袖口、蒼白的手、紅色的指爪（走路時一前一後）
        if (!c) {
          var sw = stride * 0.4 * sgn, ax = lx - 1.4 - sw, ayy = ay - 7.6;
          if ((ax * ax) / (2.9 * 2.9) + (ayy * ayy) / (2.2 * 2.2) <= 1) c = ax > 2.0 ? (lightSide ? gold : goldD) : (lightSide ? armL : arm);
          else if ((lx - 4.5 - sw) * (lx - 4.5 - sw) + (ay - 7.3) * (ay - 7.3) <= 1.7) c = lightSide ? skin : skinD;
        }
        // ---- 胸甲
        if (!c) {
          var bx = (lx + 0.6) * ct + ly * st, by = -(lx + 0.6) * st + ly * ct, bry = 8.7 + 0.3 * breathe, bv = (bx * bx) / (5.4 * 5.4) + (by * by) / (bry * bry);
          if (bv <= 1) {
            c = lightSide ? armL : arm;
            if (bv > 0.8) c = Math.abs(by) > 5.6 ? (lightSide ? gold : goldD) : armD;                                   // 肩頭鑲金，其他地方是暗邊
            else if (bx > 1.2 && bx < 3.7 && Math.abs(by) < 1.75) c = bx > 1.9 && bx < 3.0 && Math.abs(by) < 0.75 ? eyeH : eye;      // 胸口的血核
            else if (Math.abs(by) < 0.6) c = goldD;                                                                     // 中線
            else if (Math.abs(Math.abs(by) - 6.2) < 0.75 && Math.abs(bx - 0.4) < 0.75) c = goldH;                       // 肩上的金釘
            else if (((px * 7 + py * 13 + dir * 5) % 11) === 0) c = armD;
          }
        }
        // ---- 蝠翼肩甲
        if (!c) {
          var vx = lx - 0.5, vy = ay - 7.2, wr = Math.sqrt(vx * vx + vy * vy), wa = Math.atan2(-vx, vy) + twist * sgn;      // 0 = 正側面、π/2 = 正後方
          if (wr < 14 && vy > -1.5 && wa > F[0][0] - 0.16 && wa < F[3][0] + 0.2) {
            var R = 0, fi;
            if (wa <= F[0][0]) R = F[0][1] * 0.86; else if (wa >= F[3][0]) R = F[3][1] * 0.9;
            else for (fi = 0; fi < 3; fi++) if (wa >= F[fi][0] && wa <= F[fi + 1][0]) {
              var ft = (wa - F[fi][0]) / (F[fi + 1][0] - F[fi][0]);
              R = F[fi][1] + (F[fi + 1][1] - F[fi][1]) * ft - 2.7 * Math.sin(Math.PI * ft);                              // 兩根翼骨之間的翼膜往內凹
            }
            R += 0.5 * breathe;
            var bone = -1;
            for (fi = 0; fi < 4; fi++) if (Math.abs(wa - F[fi][0]) * wr < 0.8 && wr <= F[fi][1] + 0.5 * breathe) bone = fi;
            if (wr < 3.6) c = wr > 2.7 ? (lightSide ? gold : goldD) : (lightSide ? armL : arm);                          // 肩上的甲片
            else if (bone >= 0) c = wr > F[bone][1] - 1.2 ? (lightSide ? goldH : gold) : (lightSide ? armL : armD);      // 翼骨，骨尖鑲金
            else if (wr <= R) c = wr > R - 1.2 ? liD : (((Math.floor(wa * 9) + Math.floor(wr * 0.8)) & 3) === 0 ? (lightSide ? liH : li) : (lightSide ? li : liD));      // 翼膜（幾道放射狀的亮紋）
          }
        }
        // ---- 披風
        if (!c && lx < -1) {
          var ml = -lx, my = ly - stride * 0.5 * Math.min(1, ml / 18), amy = Math.abs(my);
          var mt = ml < 17 ? ml / 17 : 1, mhw = 6.2 + 7.6 * Math.pow(mt, 1.15), medge = 16.6 + 5.2 * Math.pow(Math.abs(Math.cos(my * 0.52)), 0.8);      // 越往下襬越寬；下襬裂成五條尾巴
          if (amy <= mhw && ml <= medge) {
            var de = Math.min(mhw - amy, medge - ml), fold = Math.sin(my * 0.85 + 0.6), hsh = hash2(Math.floor(ml) + 31, Math.floor(my + 40));
            if (de < 1.3) c = lightSide ? li : liD;                                                                     // 邊上翻出血紅的內襯
            else if (de < 2.2 && ml > 5) c = lightSide ? gold : goldD;                                                  // 一道金線
            else if (hsh % 37 === 0) c = hsh % 74 === 0 ? goldH : star;                                                 // 星點
            else if (fold < -0.55) c = clD;
            else c = lightSide ? (fold > 0.62 ? clL : cl) : (fold > 0.62 ? cl : clD);
          }
        }
        if (c) { var k = (py * S2 + px) * 4; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; filled[py * S2 + px] = 1; }
      }
      var wimg = gw.createImageData(S2, S2), wd = wimg.data;
      for (py = 0; py < S2; py++) for (px = 0; px < S2; px++) {
        var idx = py * S2 + px, kk = idx * 4;
        if (filled[idx]) { wd[kk] = 255; wd[kk + 1] = 255; wd[kk + 2] = 255; wd[kk + 3] = 255; continue; }
        var near = (px > 0 && filled[idx - 1]) || (px < S2 - 1 && filled[idx + 1]) || (py > 0 && filled[idx - S2]) || (py < S2 - 1 && filled[idx + S2]);
        if (near) { d[kk] = out[0]; d[kk + 1] = out[1]; d[kk + 2] = out[2]; d[kk + 3] = 255; wd[kk] = 255; wd[kk + 1] = 255; wd[kk + 2] = 255; wd[kk + 3] = 255; }
      }
      g.putImageData(img, pose * S2, dir * S2); keep(sheet, d, S2, S2, pose * S2, dir * S2);
      gw.putImageData(wimg, pose * S2, dir * S2);
    }
    return { sheet: sheet, white: white, cell: S2 };
  }

  function genCharSheet(colorIdx, look, lv, grow) {
    look = look || {}; lv = lv || 0;
    if (look.head === 'regal') return genRegalSheet(colorIdx, look);      // 君王（V0.9.4）：48×48，另外一套畫法
    var col = PLAYER_COLORS[colorIdx % 16], lc = lookColors(colorIdx, look);
    var jacket = look.coat ? hex(look.coat) : hex(col[0]), jacketD = look.coat ? shade(look.coat, 0.55) : hex(col[1]);
    var skin = hex(lc.skin);
    var hair = hex(lc.hair), hairD = shade(lc.hair, 0.7);
    var boots = look.boots ? hex(look.boots) : [38, 34, 44], pack = look.pack ? hex(look.pack) : shade(col[1], 0.62), out = hex(PAL.outline);
    var strap = look.accent ? hex(look.accent) : shade(col[1], 0.8);
    var style = HEAD_STYLES.indexOf(look.head); if (style < 0) style = colorIdx % 4; // 0 頭髮 1 鴨舌帽 2 鋼盔 3 兜帽
    var capC = style === 1 ? shade(col[1], 0.85) : style === 2 ? [86, 96, 84] : jacketD;
    var capH = style === 1 ? hex(col[0]) : style === 2 ? [128, 140, 122] : jacket;
    if (look.accent && style !== 0 && style !== 4) { capH = hex(look.accent); capC = shade(look.accent, 0.7); }
    var build = look.build || 1;
    // 防毒面具、軟管、長風衣、刀鞘用的顏色
    var maskL = shade(lc.hair, 1.9), maskD = hex(lc.hair), lens = [229, 72, 77], metal = [92, 96, 112], metalD = [58, 60, 72];
    var hoseL = [78, 78, 92], hoseD = [40, 40, 50], tail = shade(look.coat || col[1], 0.78), tailD = shade(look.coat || col[1], 0.4);
    var sheath = look.sheath ? hex(look.sheath) : null, sheathD = look.sheath ? shade(look.sheath, 0.6) : null;
    // 披風：外面是外套的顏色，內襯另外一個顏色；後梳短髮的眼睛
    var lining = look.lining ? hex(look.lining) : shade(look.coat || col[1], 1.6), liningD = look.lining ? shade(look.lining, 0.62) : shade(look.coat || col[1], 1.1);
    var capeL = look.coat ? shade(look.coat, 0.9) : shade(col[0], 0.86), capeD = look.coat ? shade(look.coat, 0.66) : shade(col[1], 0.7), eyeC = [176, 22, 42];
    // 溫迪戈：放大倍率與格子大小、鐵盔和鎧甲的明暗、鏽斑、鹿角、面甲縫裡的冰藍光
    // （飢餓的等級：grow 讓整個人再變大，1.45 倍以上用 32 格才裝得下鹿角）
    var sc = (look.size > 1 ? look.size : 1) * (grow > 1 ? grow : 1), S2 = sc <= 1 ? S : (sc < 1.45 ? 24 : 32), C2 = S2 / 2;
    var ironL = shade(look.coat || col[0], 1.32), ironH = shade(look.coat || col[0], 1.7), ironD = shade(look.coat || col[1], 0.62), rust = look.accent ? hex(look.accent) : [107, 74, 58];
    var bone = hair, boneD = shade(lc.hair, 0.62), frostEye = [159, 216, 255];
    // 飢餓的等級越高越猙獰：眼睛的光、血、鎧甲裂縫的光、尖牙
    var eyeLit = lv >= 1 ? (lv >= 3 ? [255, 92, 72] : [232, 44, 52]) : frostEye, eyeW = lv >= 3 ? 1.45 : 1.3, eyeIn = lv >= 3 ? 0.35 : 0.5;
    var gore = [126, 12, 24], goreL = [176, 22, 38], crack = lv >= 4 ? [255, 96, 52] : [176, 34, 30], tooth = [236, 228, 208], maw = [52, 6, 12];
    var antW = lv >= 3 ? 0.42 : 0.36, horns = ANTLER.concat(lv >= 2 ? ANTLER2 : [], lv >= 4 ? ANTLER4 : []);
    // 巫妖（V0.8）：骨頭的明暗、眼窩、王冠的金、靈火、長袍的滾邊與破下襬
    var boneL = skin, boneS = shade(lc.skin, 0.72), socket = [22, 14, 34], gold = hair, goldD = shade(lc.hair, 0.6), goldH = shade(lc.hair, 1.35);
    var soul = look.accent ? hex(look.accent) : [93, 255, 196], soulD = look.accent ? shade(look.accent, 0.55) : [31, 150, 110];
    // 喪屍（V0.9）：腐肉的暗面、腐斑、眼睛的光、嘴裡的血
    var skinD = shade(lc.skin, 0.72), rotSpot = shade(lc.skin, 0.5), zEye = look.accent ? hex(look.accent) : [232, 224, 112], zMouth = [110, 14, 22];
    var robeL = jacket, robeD = jacketD, robeT = shade(look.coat || col[0], 1.4), hemD = look.lining ? hex(look.lining) : shade(look.coat || col[1], 0.4), hemDD = look.lining ? shade(look.lining, 0.6) : shade(look.coat || col[1], 0.25);
    // 食腐者（V0.9.1）：骨白的長喙、眼睛的光
    var beakL = skin, beakD = shade(lc.skin, 0.62), redEye = look.accent ? hex(look.accent) : [255, 59, 78];

    var PN = POSES + 2;                                    // V0.30：最後兩格是受擊——6 從前面被打（頭往後甩、身體後仰）、7 從後面被打（頭往前栽）
    var sheet = mk(S2 * PN, S2 * 8), g = ctxOf(sheet);
    var white = mk(S2 * PN, S2 * 8), gw = ctxOf(white);

    for (var dir = 0; dir < 8; dir++) for (var pose = 0; pose < PN; pose++) {
      var th = dir * Math.PI / 4, cs = Math.cos(th), sn = Math.sin(th);
      var img = g.createImageData(S2, S2), d = img.data, filled = new Uint8Array(S2 * S2);
      var hurt = pose >= POSES ? (pose === POSES ? 1 : -1) : 0;
      var stride = hurt ? 1.9 * hurt : pose >= 2 ? [2.3, 0, -2.3, 0][pose - 2] : 0;
      var twist = hurt ? 0.42 * hurt : pose >= 2 ? [0.16, 0, -0.16, 0][pose - 2] : 0;
      var ry = (pose === 1 ? 4.3 : 4.6) * build, rx = 2.8 * Math.min(1.1, Math.max(0.92, build)), ct = Math.cos(twist), st = Math.sin(twist);
      for (var py = 0; py < S2; py++) for (var px = 0; px < S2; px++) {
        var wx = px + 0.5 - C2, wy = py + 0.5 - C2;
        var lx = (wx * cs + wy * sn) / sc, ly = (-wx * sn + wy * cs) / sc;      // 放大的角色：把座標縮回去，所有形狀就跟著變大
        if (hurt) {                                        // 頭（中間）往後甩得最遠，肩膀跟不上、整個人扭過去，外側的披風和手被甩開
          var hd2 = lx * lx + ly * ly, hw2 = Math.exp(-hd2 / 9), hsw = 0.2 * hurt * (1 - hw2), hc = Math.cos(hsw), hs2 = Math.sin(hsw), hx2 = lx * hc - ly * hs2, hy2 = lx * hs2 + ly * hc;
          lx = hx2 + hurt * 2.1 * hw2 - hurt * 0.5 * (1 - hw2); ly = hy2 * (hw2 + (1 - hw2) * 0.93) - 0.8 * hw2;
        }
        var lightSide = (wx + wy) < 0.4; // 光從左上來
        var c = null, ex, ey;
        // 頭
        ex = lx - 0.7; ey = ly;
        if (ex * ex + ey * ey <= (style === 7 ? 2.75 * 2.75 : 2.3 * 2.3)) {      // 骷髏頭（巫妖）大一點，五官才看得出來
          if (style === 0) { c = ex > 1.1 ? skin : (lightSide ? hair : hairD); }
          else if (style === 3) { c = ex > 1.0 && Math.abs(ey) < 1.7 ? skin : (lightSide ? capH : capC); }
          else if (style === 5) {                                     // 後梳短髮：髮線很高，露出蒼白的額頭和臉；前額中間一個美人尖，兩點暗紅的眼睛
            c = ex > -0.35 ? skin : (lightSide ? hair : hairD);
            if (ex > -0.35 && ex < 0.55 && Math.abs(ey) < 0.55) c = hairD;
            else if (ex > 1.3 && ex < 2.0 && Math.abs(ey) > 0.6 && Math.abs(ey) < 1.35) c = eyeC;
            else if (ex <= -0.35 && Math.abs(ey) < 0.45) c = lightSide ? hairD : hair;    // 往後梳的髮流
          }
          else if (style === 4) {                                     // 防毒面具：整顆頭包住，前面兩片紅色鏡片，後腦接著軟管
            c = lightSide ? maskL : maskD;
            if (ex > 0.6 && ex < 1.7 && Math.abs(ey) > 0.7 && Math.abs(ey) < 1.7) c = lens;
            else if (ex < -0.6 && Math.abs(Math.abs(ey) - 1.0) < 0.5) c = ((px + py) & 1) ? hoseL : hoseD;
          }
          else if (style === 6) {                                     // 鹿角鐵盔：整顆頭包在鐵盔裡，頭頂一道稜線，面甲一條橫縫、裡面兩點冰藍的光
            c = lightSide ? ironL : ironD;
            if (Math.abs(ey) < 0.42 && ex < 1.0) c = lightSide ? ironH : ironL;
            if (ex > 1.05 && ex < 1.8 && Math.abs(ey) < eyeW + 0.35) c = Math.abs(ey) > eyeIn && Math.abs(ey) < eyeW ? eyeLit : out;
            else if (lv >= 1 && ex > 1.5 && ((px * 3 + py * 7 + dir) % 4) === 0) c = gore;            // 飢餓第 1 級起：面甲下半沾滿血
            else if (lv >= 2 && Math.abs(ey) > 0.6 && ((px * 7 + py * 3 + dir) % 9) === 0) c = crack;  // 第 2 級起：鐵盔裂開透出紅光
            else if (((px * 5 + py * 11 + dir * 3) % 13) === 0) c = rust;
          }
          else if (style === 7) {                                     // 骷髏頭：兩個黑眼窩裡各一點靈火、鼻孔、一排牙；頭頂被王冠圍住
            var aey = Math.abs(ey), cr0 = Math.sqrt(ex * ex + ey * ey);
            c = lightSide ? boneL : boneS;
            if (ex > 0.75 && ex < 2.0 && aey > 0.5 && aey < 1.75) c = soul;                             // 眼窩裡的靈火
            else if (ex > 1.7 && aey <= 0.5) c = socket;                                                // 鼻孔和嘴
            else if (ex > -0.1 && ex <= 0.75 && aey > 0.5 && aey < 1.75) c = socket;                    // 眼窩的暗影（火的後面）
            else if (cr0 > 1.85 && ex < 0.1 && !(ey < -0.7 && ex < -1.0)) c = lightSide ? gold : goldD; // 王冠的金圈（後面左邊缺了一段，露出頭骨）
          }
          else if (style === 10) {                                    // 食腐者（V0.9.1）：兜帽一樣的黑頭，兩點魂火一樣的眼睛，喙從前面長出去
            c = lightSide ? hair : hairD;
            if (ex > 0.9 && ex < 1.9 && Math.abs(ey) > 0.7 && Math.abs(ey) < 1.7) c = redEye;
          }
          else if (style === 8) {                                     // 腐爛的頭：頭髮掉得一塊一塊，腐斑，兩點發亮的眼睛，咧開帶血的嘴
            var zey = Math.abs(ey);
            c = lightSide ? skin : skinD;
            if (ex < -0.1 && ((px * 5 + py * 3 + dir) % 3) !== 0) c = lightSide ? hair : hairD;
            if (ex > 0.6 && ex < 1.6 && zey > 1.0 && zey < 2.0) c = zEye;           // 像素中心落在 ex = 0.8、ey = ±1.5（取樣點之間的範圍畫不出來）
            else if (ex > 1.6 && zey < 1.0) c = zMouth;
            else if (((px * 7 + py * 5 + dir * 3) % 11) === 0) c = rotSpot;
          }
          else { c = ex > 1.5 ? skin : (lightSide ? capH : capC); if (style === 2 && Math.abs(ey) < 0.6 && ex < 1.2) c = [150, 162, 144]; }
        }
        // 食腐者的長喙（V0.9.1）：骨白、往前收尖，下緣暗一點
        if (!c && style === 10 && lx > 2.0 && lx < 4.8) {
          var bw = 1.05 * (1 - (lx - 2.0) / 2.9);
          if (Math.abs(ly) < bw) c = ly > 0.15 ? beakD : beakL;
        }
        // 王冠的尖齒：從金圈往外長（有一支斷了）
        if (!c && style === 7) {
          var hx0 = lx - 0.7, hr0 = Math.sqrt(hx0 * hx0 + ly * ly), ha0 = Math.atan2(ly, hx0), ti;
          if (hr0 > 2.75 && hr0 < 4.2 && !(ly < -0.7 && hx0 < -1.0)) for (ti = 0; ti < CROWN_TINES.length && !c; ti++) {
            var td0 = Math.abs(Math.atan2(Math.sin(ha0 - CROWN_TINES[ti][0]), Math.cos(ha0 - CROWN_TINES[ti][0])));
            if (td0 < 0.19 && hr0 < 2.75 + CROWN_TINES[ti][1]) c = hr0 > 2.5 + CROWN_TINES[ti][1] ? goldH : (lightSide ? gold : goldD);
          }
        }
        // 鹿角：從鐵盔兩側長出去（飢餓的等級越高越長、分岔越多、越粗；第 2 級起尖端染血）
        if (!c && style === 6) {
          var ay = Math.abs(ly), an;
          for (an = 0; an < horns.length && !c; an++) {
            if (segDist(lx, ay, horns[an][0], horns[an][1], horns[an][2], horns[an][3]) < antW) c = lv >= 2 && an >= ANTLER.length && ((px + py) & 1) ? goreL : (lightSide ? bone : boneD);
          }
          // 第 4 級：面甲下面咧開一張嘴，一排尖牙
          if (!c && lv >= 4 && lx > 2.7 && lx < 3.9 && Math.abs(ly) < 1.5) c = lx > 3.25 ? (((Math.floor((ly + 2) * 2.4) + dir) & 1) ? tooth : out) : maw;
        }
        // 第 3 級起：肩甲長出骨刺
        if (!c && lv >= 3 && look.plate) {
          var sy = Math.abs(ly), sp;
          for (sp = 0; sp < SPIKES.length && !c; sp++) {
            var sd = segDist(lx, sy, SPIKES[sp][0], SPIKES[sp][1], SPIKES[sp][2], SPIKES[sp][3]);
            var sl = Math.hypot(lx - SPIKES[sp][2], sy - SPIKES[sp][3]) / Math.hypot(SPIKES[sp][0] - SPIKES[sp][2], SPIKES[sp][1] - SPIKES[sp][3]);
            if (sd < 0.25 + 0.4 * Math.min(1, sl)) c = sl < 0.3 ? (lightSide ? bone : boneD) : (lightSide ? boneD : shade(lc.hair, 0.45));   // 根部粗、尖端細
          }
        }
        // 帽簷
        if (!c && style === 1 && lx > 2.6 && lx < 4.6 && Math.abs(ly) < 1.9) c = capC;
        // 面具前面的濾毒罐
        if (!c && style === 4 && lx > 2.8 && lx < 4.3 && Math.abs(ly) < 1.1) c = lx > 3.6 ? metalD : metal;
        // 軟管：從面具兩側繞過肩膀接到背後的裝置，中間再一條從後腦直接下去
        if (!c && look.hoses) {
          var hy = Math.abs(ly), hd = Math.sqrt((lx + 1.2) * (lx + 1.2) + (hy - 2.2) * (hy - 2.2));
          if (Math.abs(hd - 1.9) < 0.55 && hy > 2.2 && lx < 0.7) c = ((px + py) & 1) ? hoseL : hoseD;
          else if (lx < -1.5 && lx > -2.7 && hy < 0.55) c = hoseL;
        }
        // 高領披風：豎起來的領子（內側是內襯的顏色）圍著後腦，披肩蓋住肩膀和背，下襬拖在身後、走路時左右擺
        if (!c && look.cape) {
          ex = lx - 0.7; ey = ly;
          var cr = Math.sqrt(ex * ex + ey * ey);
          if (cr <= 3.55 && lx < 1.3) c = cr < 2.95 ? (lightSide ? lining : liningD) : (lightSide ? capeL : capeD);
          if (!c) {
            ex = lx + 2.5; ey = ly - stride * 0.4;
            var cv2 = (ex * ex) / (3.7 * 3.7) + (ey * ey) / (5.3 * 5.3);
            if (cv2 <= 1 && lx < 0.4) {
              if (cv2 > 0.74 && ex < -0.6) c = lightSide ? lining : liningD;            // 下襬的邊翻出內襯
              else if (Math.abs(ey) < 0.5 && ex < -0.8) c = capeD;                      // 中間的摺痕
              else c = lightSide ? capeL : capeD;
            }
          }
        }
        // 長袍（V0.8，巫妖）：兩隻寬袖（袖口露出骨手）、寬肩的袍身（中間一道暗縫、邊上的滾邊、零星的符文）、拖在身後的破下襬
        if (!c && look.robe) {
          var say = Math.abs(ly);
          ex = lx - 2.0; ey = say - 4.0 * build;
          if (ex * ex + ey * ey <= 0.5) c = boneL;                                             // 骨手（袖口露出一點點）
          if (!c) { ex = lx - 0.5; ey = say - 4.1 * build; if ((ex * ex) / 3.4 + (ey * ey) / 2.0 <= 1) c = ex > 0.9 ? robeT : (lightSide ? robeL : robeD); }   // 袖子（袖口一圈滾邊）
          if (!c) {
            var bx2 = (lx + 0.5) * ct + ly * st, by2 = -(lx + 0.5) * st + ly * ct, bv = (bx2 * bx2) / (rx * rx * 1.5) + (by2 * by2) / (ry * ry * 0.95);
            if (bv <= 1) {
              c = lightSide ? robeL : robeD;
              if (Math.abs(by2) < 0.4 && bx2 > -1.2) c = hemD;                                 // 前襟的暗縫
              else if (bv > 0.78) c = lightSide ? robeT : robeL;                               // 肩上的滾邊
              else if (((px * 7 + py * 5 + dir * 3) % 17) === 0) c = soul;                      // 袍子上的符文
            }
          }
          if (!c) {                                                             // 破下襬：邊緣一截一截參差不齊，還有破洞
            ex = lx + 3.4; ey = ly - stride * 0.5;
            var ha = Math.atan2(ey, ex), jag = [0.92, 0.7, 1.0, 0.62, 0.86, 1.0, 0.66, 0.94, 0.74, 1.0][((Math.floor((ha + Math.PI) * 2.4) % 10) + 10) % 10];
            var hv = (ex * ex) / (4.3 * 4.3) + (ey * ey) / (4.7 * 4.7);
            if (hv <= jag && lx < 0.6) {
              if (hv > 0.3 && ((px * 3 + py * 7 + dir * 5) % 13) === 0) c = null;               // 破洞
              else if (hv > jag - 0.2) c = lightSide ? hemD : hemDD;                            // 磨破的邊
              else if (Math.abs(ey) < 0.45 && ex < 0) c = hemD;                                 // 中間的摺痕
              else c = lightSide ? robeD : hemD;
            }
          }
        }
        // 往前伸的兩隻手（V0.9，喪屍）：從肩膀直直伸到身前，走路時一前一後晃；手掌是皮膚的顏色
        if (!c && look.reach) {
          var ray = Math.abs(ly), rlen = 5.6 + (ly > 0 ? 1 : -1) * stride * 0.3;
          if (lx > 0.6 && lx < rlen && Math.abs(ray - 2.05 * build) < 0.6) c = lx > rlen - 1.1 ? (lightSide ? skin : skinD) : (lightSide ? jacket : jacketD);
        }
        // 腰間的刀鞘：掛在左側、往後斜出去
        if (!c && sheath && ly < -3.9 && ly > -4.9 && lx > -5.8 && lx < -0.2) c = lx > -1.1 ? metalD : (lx < -4.9 ? sheathD : sheath);
        // 軀幹（肩膀）；穿長袍的（巫妖）上面已經畫了
        if (!c && !look.robe) {
          var tx2 = (lx + 0.4) * ct + ly * st, ty2 = -(lx + 0.4) * st + ly * ct;
          if (look.plate && (tx2 * tx2) / (rx * rx * 1.25) + (ty2 * ty2) / (ry * ry * 1.12) <= 1) {
            // 厚重的舊鎧甲：兩片大肩甲（外緣一道亮邊、一顆鉚釘）、背上的鐵板、胸口的暗色甲片，到處是鏽斑
            var sh2 = Math.abs(ty2);
            if (sh2 > 2.3 * build) c = sh2 > ry * 1.06 - 0.8 ? (lightSide ? ironL : ironD) : (lightSide ? ironL : jacketD);
            else if (tx2 < -1.3) c = lightSide ? jacketD : ironD;
            else c = lightSide ? jacket : jacketD;
            if (sh2 > 2.3 * build && Math.abs(sh2 - 3.5 * build) < 0.4 && Math.abs(tx2 - 0.9) < 0.4) c = ironH;
            else if (Math.abs(sh2 - 2.3 * build) < 0.32) c = out;
            else if (lv >= 2 && ((px * 3 + py * 5 + dir * 2) % (lv >= 4 ? 6 : 8)) === 0) c = crack;              // 飢餓第 2 級起：鎧甲的裂縫透出紅光
            else if (lv >= 1 && sh2 <= 2.3 * build && tx2 > 0.2 && ((px * 5 + py * 3 + dir) % 5) === 0) c = gore;   // 第 1 級起：胸口沾血
            else if (((px * 7 + py * 13 + dir * 5) % 11) === 0) c = rust;
          }
          else if ((tx2 * tx2) / (rx * rx) + (ty2 * ty2) / (ry * ry) <= 1) {
            c = lightSide ? jacket : jacketD;
            if (tx2 < -1.5 && Math.abs(ty2) < 2.1) { c = pack; if (look.hoses && tx2 < -2.2 && Math.abs(Math.abs(ty2) - 1.4) < 0.4) c = [160, 20, 38]; }   // 背包（利刃：背上的裝置，兩顆紅燈）
            else if (Math.abs(Math.abs(ty2) - 2.6 * build) < 0.5 && tx2 > -1.3) c = look.rags ? c : strap; // 背帶（角色的強調色；喪屍沒有）
            if (look.rags) {                                                                  // 破爛的衣服（V0.9，喪屍）：破洞露出皮膚、血跡
              if (((px * 3 + py * 7 + dir) % 7) === 0) c = skinD;
              else if (((px * 11 + py * 5 + dir * 2) % 13) === 0) c = style === 10 ? shade(look.skin || '#d8d2bd', 0.62) : gore;      // 食腐者沒有血跡：露出來的骨頭
            }
          }
        }
        // 長風衣的下襬：往身後拖出去，走路時跟著左右擺
        if (!c && look.longCoat) {
          ex = lx + 3.3; ey = ly - stride * 0.45;
          var tv = (ex * ex) / (3.1 * 3.1) + (ey * ey) / (3.7 * 3.7);
          if (tv <= 1) c = Math.abs(ey) < 0.5 && ex < 0.4 ? tailD : (tv > 0.7 ? (lightSide ? jacket : tail) : (lightSide ? tail : tailD));
        }
        // 腳（離地漂浮的角色不畫）
        if (!c && !look.float) {
          ex = lx - (0.9 + stride); ey = ly - 2.0;
          if ((ex * ex) / 3.0 + (ey * ey) / 1.5 <= 1) c = boots;
          ex = lx - (0.9 - stride); ey = ly + 2.0;
          if (!c && (ex * ex) / 3.0 + (ey * ey) / 1.5 <= 1) c = boots;
        }
        if (c) { var k = (py * S2 + px) * 4; d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255; filled[py * S2 + px] = 1; }
      }
      // 外框
      var wimg = gw.createImageData(S2, S2), wd = wimg.data;
      for (py = 0; py < S2; py++) for (px = 0; px < S2; px++) {
        var idx = py * S2 + px, kk = idx * 4;
        if (filled[idx]) { wd[kk] = 255; wd[kk + 1] = 255; wd[kk + 2] = 255; wd[kk + 3] = 255; continue; }
        var near = (px > 0 && filled[idx - 1]) || (px < S2 - 1 && filled[idx + 1]) || (py > 0 && filled[idx - S2]) || (py < S2 - 1 && filled[idx + S2]);
        if (near) { d[kk] = out[0]; d[kk + 1] = out[1]; d[kk + 2] = out[2]; d[kk + 3] = 255; wd[kk] = 255; wd[kk + 1] = 255; wd[kk + 2] = 255; wd[kk + 3] = 255; }
      }
      g.putImageData(img, pose * S2, dir * S2); keep(sheet, d, S2, S2, pose * S2, dir * S2);
      gw.putImageData(wimg, pose * S2, dir * S2);
    }
    return { sheet: sheet, white: white, cell: S2, hurt: [POSES, POSES + 1] };
  }

  /*
   * 48×48 的高個子角色圖（V0.9.2，look.tall）：像素是 PA.Tall.build() 算好的，這裡貼到 canvas 上。
   * white = 全白的剪影（受擊閃白）；dark = 黑影的樣子（整個人塗黑、邊緣一圈紫光：衝刺的殘影、暗黑強襲的連擊）。
   */
  // 環繞世界之蛇的站立圖（試做，正面／背面／側面 256×256，public/js/serpentstand.js）：設定選「站立」時用它，選「俯視」用原本的 serpent.js
  /*
   * 沒有自己畫受擊姿勢的角色（V0.30）：從站著的那一格重新取樣出受擊的樣子——被打中的地方凹進去、身體彎成弓形、四肢往外甩開，受力的那一側亮一圈。
   * 每個像素都照新的形狀重算（不是平移整張圖）。hd = 往哪個方向被打（0 ~ 7，畫面的方向）、f = 0 剛被打、1 正在站穩。第一次用到才算
   */
  /*
   * 從一大張圖集讀一格的像素（V0.31）。不能在打架的時候才向瀏覽器要（getImageData）：要等顯示卡把圖搬回來，一次好幾毫秒，圖集還會變成每次畫都要重新上傳。
   * 所以圖集做好的時候順手留一份「每個像素是第幾種顏色」（keep），一個像素一個位元組；顏色超過 255 種的才退回去問瀏覽器
   */
  var peek = null;
  function keep(cv, data, w, h, x0, y0) {
    if (cv.bad) return; if (!cv.ix) { cv.ix = new Uint8Array(cv.width * cv.height); cv.pal = new Uint8ClampedArray(1024); cv.pn = 1; cv.pm = {}; }
    var ix = cv.ix, W = cv.width, n = w * h, i, k, c, last = -1, li = 0;
    for (i = 0; i < n; i++) {
      k = i * 4; if (!data[k + 3]) continue;
      c = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
      if (c !== last) { last = c; li = cv.pm[c]; if (!li) { if (cv.pn > 255) { cv.ix = null; cv.bad = true; return; } li = cv.pm[c] = cv.pn++; cv.pal[li * 4] = data[k]; cv.pal[li * 4 + 1] = data[k + 1]; cv.pal[li * 4 + 2] = data[k + 2]; cv.pal[li * 4 + 3] = 255; } }
      ix[(y0 + ((i / w) | 0)) * W + x0 + i % w] = li;
    }
  }
  function cellPixels(src, sx, sy, n) {
    if (src.ix) {
      var o = new Uint8ClampedArray(n * n * 4), x, y, c, k = 0, P = src.pal, W = src.width;
      for (y = 0; y < n; y++) for (x = 0; x < n; x++, k += 4) { c = src.ix[(sy + y) * W + sx + x] * 4; if (c) { o[k] = P[c]; o[k + 1] = P[c + 1]; o[k + 2] = P[c + 2]; o[k + 3] = 255; } }
      return o;
    }
    if (!peek) { peek = mk(4, 4); peek.g = peek.getContext('2d', { willReadFrequently: true }); }
    if (peek.width !== n) { peek.width = n; peek.height = n; } else peek.g.clearRect(0, 0, n, n);
    peek.g.imageSmoothingEnabled = false; peek.g.drawImage(src, sx, sy, n, n, 0, 0, n, n);
    return peek.g.getImageData(0, 0, n, n).data;
  }
  function hurtOf(ch, src, sx, sy, key, hd, f, data) {
    if (!ch.hurtC || ch.hurtN > 900) { ch.hurtC = {}; ch.hurtN = 0; }
    var C = ch.hurtC, k = key + ',' + hd + ',' + f, n = ch.cell; if (C[k]) return C[k];
    var S0 = C['s' + key] || (C['s' + key] = data || cellPixels(src, sx, sy, n));
    var cv = mk(n, n), g = ctxOf(cv), img = g.createImageData(n, n), d = img.data, ca = Math.cos(hd * Math.PI / 4), sa = Math.sin(hd * Math.PI / 4), R = n * 0.3, X0 = ch.ax === undefined ? n / 2 : ch.ax, Y0 = ch.ay === undefined ? n / 2 : ch.ay, A = f ? 1.4 : 2.8, x, y, i, j;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x + 0.5 - X0, dy = y + 0.5 - Y0, u = dx * ca + dy * sa, w = -dx * sa + dy * ca, rr = Math.sqrt(dx * dx + dy * dy) / R, bend = A * (1 - Math.min(1.6, w * w / (R * R) * 1.5)), sp = 1 - (f ? 0.03 : 0.07) * Math.min(1, rr);
      var px = Math.floor(X0 + dx * sp - ca * bend), py = Math.floor(Y0 + dy * sp - sa * bend); if (px < 0 || py < 0 || px >= n || py >= n) continue;
      i = (py * n + px) * 4; j = (y * n + x) * 4; if (!S0[i + 3]) continue;
      var hot = !f && u < -R * 0.25 && rr < 1.15 ? 0.22 : 0;
      d[j] = S0[i] + (255 - S0[i]) * hot; d[j + 1] = S0[i + 1] + (255 - S0[i + 1]) * hot; d[j + 2] = S0[i + 2] + (255 - S0[i + 2]) * hot; d[j + 3] = 255;
    }
    g.putImageData(img, 0, 0); return (C[k] = cv);
  }
  /*
   * 最早的四個角色（V0.37：吸血鬼、溫迪戈、巫妖、利刃）：48×48，像素由 vampire.js、wendigo.js、lich.js、blademan.js 算，姿勢和長兵器在 quartet.js。
   * 溫迪戈一級一張圖集。圖集交給背景執行緒（quartworker.js）算，這裡只把算好的貼到 canvas 上；開不起來才在這裡算，每隔幾幀算一個姿勢。
   * 真的升級了還沒算好，就先用低一級的圖頂著，不會讓畫面停下來；第 0 級一定要有，還沒好就當場算完。
   * 全白、黑影兩張剪影第一次用到才做。大廳、小頭像、倒在地上的樣子只要其中一格，用 quartFrame() 單獨算，不必等整張。
   */
  var QART = { slick: PA.Vampire, antler: PA.Wendigo, crown: PA.Lich, mask: PA.Blademan, goliath: PA.Goliath, paragon: PA.Paragon }, qJobs = {}, qFrames = {}, qTick = 0;
  function quartOf(look) { return look && look.tall && QART[look.head] ? QART[look.head] : null; }
  function qJob(idx, lv) { return qJobs[idx + ':' + lv] || (qJobs[idx + ':' + lv] = quartOf(lookOf(idx)).maker(lookOf(idx), lv)); }
  function tint(sheet, col) { var c = mk(sheet.width, sheet.height), g = ctxOf(c); g.drawImage(sheet, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = col; g.fillRect(0, 0, c.width, c.height); return c; }
  // T = 算好的圖集；K = 背景執行緒順便算好的「每個像素是第幾種顏色」（沒有就自己算）
  function genQuartet(idx, lv, T, K) {
    var look = lookOf(idx), A = quartOf(look), sheet, white = null, dark = null; T = T || qJob(idx, lv).done(); delete qJobs[idx + ':' + lv];
    sheet = paper(T.bmp || T.data, T.w, T.h); if (K) tag(sheet, K); else keep(sheet, T.data, T.w, T.h, 0, 0);
    return { sheet: sheet, get white() { return white || (white = tint(sheet, '#ffffff')); }, get dark() { return dark || (dark = tint(sheet, '#0e0a14')); }, cell: T.cell, tall: true, quartet: look.head, lv: lv, ax: T.ax, ay: T.ay, up: 0, ring: T.ring, cig: null, head: T.head, poses: T.poses, info: T.info, wp: T.wp,
      hurt: [A.POSE.HURT, A.POSE.HURT + 1], dash: A.DASH, float: 0 };
  }
  // 一張圖集的畫布：px = ImageBitmap（背景執行緒做好的）或 RGBA 像素
  function paper(px, w, h) {
    if (!px) return null; var c = mk(w, h), g = ctxOf(c), im;
    if (px.length === undefined) { g.drawImage(px, 0, 0); if (px.close) px.close(); } else { im = g.createImageData(w, h); im.data.set(px); g.putImageData(im, 0, 0); }
    return c;
  }
  // 遊戲畫布多記一件事（V0.75）：現在的座標是不是世界座標，effects.js 的 off() 才能判斷「整個在鏡頭外面就不畫」
  function smart(g) {
    if (g.smart) return g; g.smart = true;
    // g.world：現在的座標是不是世界座標（render.js 移到鏡頭的位置之後設成 true）。有人再移動、旋轉就不是了，還原之後才又是
    g.world = false; var old = [], push = g.save, pop = g.restore;
    g.save = function () { old.push(g.world); push.call(g); };
    g.restore = function () { if (old.length) g.world = old.pop(); pop.call(g); };
    ['translate', 'rotate', 'scale', 'transform', 'setTransform', 'resetTransform'].forEach(function (k) { var f = g[k]; if (f) g[k] = function () { g.world = false; return f.apply(g, arguments); }; });
    return g;
  }
  function tag(sheet, K) { if (K.ix) { sheet.ix = K.ix; sheet.pal = K.pal; } else sheet.bad = true; }
  // 對戰中要用的那一張；lv 還沒算好就先回傳比較低的一級
  function quartSheet(idx, lv) {
    var key = 'q:' + idx + ':', l; for (l = lv; l > 0; l--) if (charCache[key + l]) break;
    if (!charCache[key + l]) charCache[key + l] = here(function () { return genQuartet(idx, l); });
    if (l < lv) want(idx, lv, true); else if (lv < 4 && quartOf(lookOf(idx)) === QART.antler) want(idx, lv + 1);      // 現在這一級有了：先準備下一級
    return charCache[key + l];
  }
  /*
   * 大張圖集（look.tall、look.knight）一律先交給背景執行緒算（V0.74；public/js/quartworker.js，同時開好幾個），算好存在瀏覽器，下次開直接拿。
   *   want(idx, lv, 急不急)  排一張；急的插到最前面（自己選的角色、名單上出現的人）
   *   ready([idx 或 'idx:lv'…], 好了, 進度)  等這幾張都好了再往下走，等的時候畫面不會停
   *   沒有背景執行緒（單一檔案的單機版、很舊的瀏覽器）：排隊，由 step1() 在畫面執行緒上一張一張慢慢算
   * 真的還沒算好就要畫（很少見）：char() 照舊當場算完，圖不會錯，只是會頓一下。
   */
  var crew = null, todo = [], sent = {}, waits = [], versions = null, count = { made: 0, kept: 0, here: 0, hereMs: 0, sent: 0 };
  function keyOf(idx, lv) {
    var look = lookOf(idx), k = PA.Atlas && PA.Atlas.kind(look); if (!k || standOn(look)) return '';
    return k.quart ? 'q:' + idx + ':' + (lv || 0) : k.knight ? 'k:' + idx : 't:' + idx;
  }
  function hash(t) { for (var h = 2166136261, i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return (h >>> 0).toString(36); }
  // 這張圖的版本 = 算它的那幾個檔案＋外觀資料；少一個就不存
  function verOf(look) {
    var out = [hash(JSON.stringify(look))], ok = !!versions; if (ok) ['atlas.js'].concat(PA.Atlas.kind(look).f).forEach(function (f) { if (!versions[f]) ok = false; out.push(versions[f]); });
    return ok ? out.join('.') : '';
  }
  function hire() {
    if (crew !== null) return; crew = false;
    if (typeof window.Worker !== 'function') return;
    try {
      var n = Math.max(1, Math.min(4, ((window.navigator && window.navigator.hardwareConcurrency) || 3) - 1)), i, w, list = [];
      for (i = 0; i < n; i++) { w = new window.Worker((PA.Packs && PA.Packs.worker) || '/js/quartworker.js'); w.job = null; w.onmessage = got; w.onerror = fire; list.push(w); }
      crew = list; crew.hold = true;
      // 先問伺服器每個檔案的版本（存在瀏覽器的那一份還能不能用）；問不到就不存、每次都算
      var go = function (v) { if (!crew || !crew.hold) return; versions = v; crew.hold = false; pump(); };
      if (PA.Packs && PA.Packs.px) { crew.hold = false; versions = PA.Packs.px; setTimeout(pump, 0); return; }      // 打包好的版本：網址裡就有版本
      setTimeout(function () { go(null); }, 1500);
      window.fetch('/api/art').then(function (r) { return r.ok ? r.json() : null; }).then(function (o) { go(o && o.files ? o.files : null); }, function () { go(null); });
    } catch (e) { fire(); }
  }
  // 開不起來、或有一張算不出來：全部改成自己算
  function fire() {
    var l = crew || [], k; crew = false; for (k = 0; k < l.length; k++) { if (l[k].job && !l[k].job.art) { delete sent[l[k].job.key]; todo.unshift(l[k].job); } try { l[k].terminate(); } catch (e) { /* 忽略 */ } }
    todo = todo.filter(function (j) { return !j.art; }); settle();
  }
  function pump() {
    if (!crew || crew.hold) return;
    for (var i = 0; i < crew.length && todo.length; i++) {
      if (crew[i].job) continue; var j = todo.shift(), look;
      if (!j.art) { if (charCache[j.key]) { i--; continue; } look = lookOf(j.idx); sent[j.key] = 1; count.sent++; }
      crew[i].job = j; crew[i].postMessage(j.art || { key: j.key, head: look.head, look: look, lv: j.lv, ver: verOf(look), urls: PA.Packs && PA.Packs.px });
    }
  }
  function got(m) {
    var d = m.data, j = this.job, k; this.job = null;
    if (d.error) { this.job = j; fire(); return; }
    if (d.art) { k = artBack[d.key]; delete artBack[d.key]; pump(); if (k) k(d); return; }
    pump();
    if (!charCache[d.key]) { charCache[d.key] = d.key[0] === 'q' ? genQuartet(j.idx, j.lv, d.T, d) : d.key[0] === 'k' ? genKnightSheet(lookOf(j.idx), d.T, d) : genTallSheet(lookOf(j.idx), d.T, d); count[d.from]++; }
    settle();
  }
  function want(idx, lv, now) {
    var k = keyOf(idx, lv), i; if (!k || charCache[k] || sent[k]) return;
    for (i = 0; i < todo.length; i++) if (todo[i].key === k) { if (now) todo.unshift(todo.splice(i, 1)[0]); return; }
    var j = { key: k, idx: idx, lv: lv || 0 }; if (now) todo.unshift(j); else todo.push(j);
    hire(); pump();
  }
  // 有圖好了：看看誰在等它
  function settle() {
    waits.slice().forEach(function (w) {
      var left = w.keys.filter(function (k) { return !charCache[k]; }); if (left.length < w.left) { w.left = left.length; w.at = Date.now(); }
      if (!left.length) { waits.splice(waits.indexOf(w), 1); w.done(); } else if (w.step) w.step(w.keys.length - left.length, w.keys.length);
    });
  }
  function ready(list, done, step) {
    var w = { keys: [], left: 0, at: Date.now(), done: done, step: step };
    list.slice().reverse().forEach(function (q) { q = String(q).split(':'); var k = keyOf(+q[0], +q[1] || 0); if (!k || charCache[k] || w.keys.indexOf(k) >= 0) return; w.keys.push(k); want(+q[0], +q[1] || 0, true); });
    w.left = w.keys.length; if (!w.left) { done(); return; }
    waits.push(w); if (step) step(0, w.left);
    (function watch() {
      if (waits.indexOf(w) < 0) return;
      if (crew === false) { var k0 = todo[0] && todo[0].key; while (todo[0] && todo[0].key === k0 && !step1()); }      // 自己算：一次一張，中間讓畫面更新進度
      else if (Date.now() - w.at > 30000) { fire(); }      // 半分鐘都沒有一張算好：背景執行緒卡住了，改成自己算
      setTimeout(watch, crew === false ? 8 : 500);
    })();
  }
  // 這個角色的圖好了沒有；還沒好就先排，好了叫 back（大廳的預覽、小頭像用）。沒有背景執行緒：一律回傳 true，照舊當場算
  function soon(idx, lv, back) {
    var k = keyOf(idx, lv); if (!k || charCache[k] || PA.Atlas.kind(lookOf(idx)).quart) return true;
    hire(); if (!crew && !packed(idx, back)) return false; if (!crew) return true; ready([idx + ':' + (lv || 0)], back); return false;
  }
  // 請背景執行緒算一張特效影格（V0.50）：art 模組名、fn 函式名、args 參數；算好叫 back({ w, h, d })。沒有背景執行緒回傳 false，自己算
  var artBack = {}, artN = 0;
  function artJob(art, fn, args, back) { if (!crew) return false; var k = 'art:' + (++artN); artBack[k] = back; todo.unshift({ key: k, art: { key: k, art: art, fn: fn, args: args, urls: PA.Packs && PA.Packs.px } }); pump(); return true; }
  // 自己算的時候要先有那個角色的程式（用到才載，public/js/packs.js）；還沒有就先去載，回傳 false
  function packed(idx, back) { var K = PA.Packs; if (!K || K.hasChar(idx)) return true; K.ready(K.ofChar(idx), back || function () {}); return false; }
  // 自己算的時候：往前一步（最早的那幾個角色一次一個姿勢，其他的一次一張）；全部算完回傳 true
  function step1() {
    var q = todo[0]; if (!q) return true;
    if (charCache[q.key]) { todo.shift(); return !todo.length; }
    if (!packed(q.idx)) { todo.push(todo.shift()); return false; }
    if (q.key[0] !== 'q') PA.Sprites.char(0, q.idx); else if (qJob(q.idx, q.lv).step()) { charCache[q.key] = genQuartet(q.idx, q.lv); }
    if (charCache[q.key]) { todo = todo.filter(function (j) { return j.key !== q.key; }); settle(); }
    return !todo.length;
  }
  // 靜止的圖（大廳、小頭像）：記號色的縫直接塗成暗紅；遊戲裡會動的光在 colossus.js
  function seamGlow(d, M) { for (var i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] === M[0] && d[i + 1] === M[1] && d[i + 2] === M[2]) { d[i] = 210; d[i + 1] = 58; d[i + 2] = 34; } }
  // 只要一格：{ img, cell, info, wp }
  function quartFrame(idx, lv, pose, dir) {
    var k = [idx, lv, pose, dir].join(), f = qFrames[k], o, g, im; if (f) return f;
    o = quartOf(lookOf(idx)).maker(lookOf(idx), lv).one(pose, dir);
    if (lookOf(idx).head === 'paragon') seamGlow(o.d, PA.Paragon.SEAM);      // V0.50：甲縫永遠透著光
    f = qFrames[k] = { img: mk(o.cell, o.cell), cell: o.cell, info: o.info, wp: o.wp }; g = ctxOf(f.img); im = g.createImageData(o.cell, o.cell); im.data.set(o.d); g.putImageData(im, 0, 0); return f;
  }
  // 倒在地上的樣子（頭朝右，畫的時候再旋轉）：吸血鬼仰面、頭在後面，所以拿朝左的那一格
  function quartDown(look, dead) { var A = quartOf(look), C = PA.CHARACTERS, i; for (i = 0; i < C.list.length; i++) if (C.list[i].look === look) break; return quartFrame(i, 0, dead ? A.LIE : A.DOWN, look.head === 'slick' ? 4 : 0).img; }
  function standOn(look) { return !!look && look.head === 'serpent' && !!look.tall && !!PA.SerpentStand && PA.Settings.data.serpentView !== 'top'; }
  // 林德蠕龍的身體（V0.63）：每一節、每個方向、每一種樣子一格（格式在 public/js/wyrm.js 的 body()），用到才算、算一次
  var wyrmBodies = {};
  function wyrmBody(chIdx) {
    var k = chIdx || 0, o = wyrmBodies[k]; if (o) return o;
    var T = PA.Wyrm.body(lookOf(k)), c = mk(T.w, T.h), g = ctxOf(c), im = g.createImageData(T.w, T.h); im.data.set(T.data); g.putImageData(im, 0, 0);
    return (wyrmBodies[k] = { img: c, cell: T.cell, ax: T.ax, ay: T.ay, dirs: T.dirs, segs: T.segs, vars: T.vars });
  }
  // 靜止的林德蠕龍（角色預覽、選角）：身體拖在頭後面（coil = 盤成一圈），(cx, cy) = 頭的位置、k 放大倍率
  function stillWyrm(g, sh, chIdx, cx, cy, k, pose, dir, coil) {
    var B = wyrmBody(chIdx), W = PA.Wyrm, n = B.cell, a0 = dir * Math.PI / 4 + Math.PI, bare = pose >= sh.half, pts = [[0, 0]], x = 0, y = 0, a = a0, i, pass;
    for (i = 0; i < B.segs; i++) { a += coil ? (i < 2 ? 0.5 : 0.92) : (i & 2 ? -0.22 : 0.22); x += Math.cos(a) * 12; y += Math.sin(a) * 12; pts.push([x, y]); }
    for (pass = 0; pass < 2; pass++) for (i = B.segs; i >= 0; i--) {
      var px, py, sg, an;
      if (i === 0) { px = pts[1][0] / 2; py = pts[1][1] / 2; sg = 0; an = Math.atan2(-pts[1][1], -pts[1][0]); }
      else { px = pts[i][0]; py = pts[i][1]; sg = i - 1; var q = pts[Math.min(B.segs, i + 1)], p = pts[i - 1]; an = Math.atan2(p[1] - q[1], p[0] - q[0]); }
      var d = ((Math.round(an / (Math.PI * 2 / B.dirs)) % B.dirs) + B.dirs) % B.dirs, v = pass ? (bare ? W.VAR.BARE : W.VAR.SCALE) : W.VAR.EDGE;
      g.drawImage(B.img, d * n, (sg * B.vars + v) * n, n, n, Math.round(cx + (Math.round(px) - B.ax) * k), Math.round(cy + (Math.round(py) - B.ay) * k), n * k, n * k);
    }
    g.drawImage(sh.sheet, pose * sh.cell, dir * sh.cell, sh.cell, sh.cell, Math.round(cx - sh.ax * k), Math.round(cy - sh.ay * k), sh.cell * k, sh.cell * k);
  }
  // 在畫面執行緒上當場算（記下來幾次、多久：tools/perf 看有沒有漏掉沒先算的）
  function here(fn) { var t = Date.now(), r = fn(); count.here++; count.hereMs += Date.now() - t; return r; }
  // 像素怎麼算、剪影什麼顏色都在 atlas.js；T、P = 背景執行緒算好的（沒有就自己算）
  function genTallSheet(look, T, P) {
    if (look.head === 'veil' && PA.Carrion) return lazySheet(look, PA.Carrion);
    if (standOn(look)) return lazySheet(look, PA.SerpentStand, PA.asset ? PA.asset('/js/serpentstand.js') : '/js/serpentstand.js');
    if (!T) return here(function () { var t = PA.Atlas.build(look); return genTallSheet(look, t, PA.Atlas.paint(look, t)); });
    var k = PA.Atlas.kind(look), o = { sheet: paper(T.bmp || T.data, T.w, T.h), white: paper(P.white, T.w, T.h), dark: paper(P.dark, T.w, T.h), cell: T.cell, tall: true, ax: T.ax, ay: T.ay, up: T.up || 0, ring: T.ring || 15, cig: T.cig, head: T.head, poses: T.poses, info: T.info || null };
    PA.Atlas.FLAGS.forEach(function (f) { o[f] = k.flag === f; });      // lilim（V0.12）：info[方向][姿勢] = 頭、眼睛、手、尾巴尖、翼尖的位置；float = 第二型態離地漂浮抬高幾個像素
    o.tag = o.imperial ? T.tag : null; o.half = T.half || 0; o.maestro = k.flag === 'maestro'; o.float = T.float || 0;
    tag(o.sheet, P); return o;
  }

  /*
   * 半人馬重甲騎士的角色圖（V0.9.5，look.knight；測試用角色「品牌經理」）：像素是 PA.Knight.build() 算好的（俯視、48×48 的格子，連手上的巨錘一起畫），這裡貼到 canvas 上。
   * 回傳的東西和高個子角色同一個格式（tall: true：位置照 ax / ay、姿勢由 render.js 挑；這個角色的 ax / ay 是格子正中間），多了 knight: true、info（錘頭、左手、胸口在每一格裡的位置）、
   * halo（外圈的金光：剪影往外擴 3 個像素，越外面越淡；render.js 畫在人的底下，層數越高畫越多層）、mid / span（預覽置中用）。
   */
  var knightJobs = {};                                    // 畫到一半的重甲騎士角色圖（V0.10，見 PA.Sprites.prep）
  function genKnightSheet(look, T, P) {
    if (!T || T.done) return here(function () { var t = T ? T.done() : PA.Knight.build(look); return genKnightSheet(look, t, PA.Atlas.paint(look, t)); });
    var sheet = paper(T.bmp || T.data, T.w, T.h); tag(sheet, P);
    return { sheet: sheet, white: paper(P.white, T.w, T.h), halo: paper(P.halo, T.w, T.h), dark: null, cell: T.cell, tall: true, knight: true, ax: T.ax, ay: T.ay, mid: T.mid, span: T.span, head: T.head, info: T.info, poses: T.poses, cig: null };
  }
  // 半人馬重甲騎士倒在地上的樣子（屍體和被壓制共用，頭朝右）：後半身側躺、四條腿攤開，馬衣上的金線，前面是上半身和頭盔；倒下之後眼睛的光就熄了
  function drawKnightDown(r, look, dead) {
    var coat = look.coat || '#1b1a22', hi = css(shade(coat, 2.2)), gold = dead ? css(shade(look.accent || '#f2c037', 0.62)) : (look.glow || '#ffd84a'), cloth = css(shade(coat, 0.6));
    r(0, 3, 13, 8, gold); r(11, 2, 5, 10, gold); r(15, 3, 4, 8, gold); r(2, 0, 2, 3, gold); r(8, 0, 2, 3, gold); r(2, 11, 2, 3, gold); r(8, 11, 2, 3, gold); r(18, 4, 2, 2, gold); r(18, 8, 2, 2, gold);      // 金色的輪廓
    r(1, 4, 11, 6, coat); r(1, 4, 11, 1, hi);                                                           // 後半身
    r(2, 5, 8, 4, cloth); r(1, 7, 10, 1, gold); r(4, 5, 1, 4, gold); r(8, 5, 1, 4, gold);               // 馬衣：一格一格的金線
    r(3, 1, 1, 2, coat); r(9, 1, 1, 2, coat); r(3, 11, 1, 2, coat); r(9, 11, 1, 2, coat);               // 四條腿
    r(12, 3, 3, 8, coat); r(12, 3, 3, 2, hi); r(12, 6, 3, 1, gold);                                     // 上半身、肩甲
    r(15, 4, 3, 6, coat); r(15, 4, 3, 1, hi); r(18, 5, 1, 1, coat); r(18, 8, 1, 1, coat);               // 頭盔、兩根尖角
    r(17, 5, 1, 1, dead ? '#3a3340' : '#fffad6'); r(17, 8, 1, 1, dead ? '#3a3340' : '#fffad6');         // 眼睛
  }

  // 無頭騎士（V0.11）倒在地上的樣子（屍體和被壓制共用，頭……頸部朝右）：攤開的破披風、黑甲、兩片肩甲，頸部的斷口朝右——活著的時候還冒著藍火，死了就熄了；大劍掉在身邊
  function drawRiderDown(r, look, dead) {
    var coat = look.coat || '#262a3a', hi = css(shade(coat, 1.7)), cape = look.lining || '#141722', steel = look.skin || '#8f98ad', fl = look.accent || '#5fb4ff';
    r(0, 2, 18, 10, PAL.outline); r(3, 1, 12, 12, PAL.outline);
    r(1, 3, 8, 8, cape); r(0, 4, 2, 2, cape); r(0, 8, 3, 2, cape); r(2, 3, 3, 1, css(shade(cape, 1.6)));      // 披風（撕破的邊）
    r(2, 5, 5, 1, '#101118'); r(2, 8, 5, 1, '#101118');                                                        // 腿
    r(7, 3, 8, 8, coat); r(7, 3, 8, 2, hi); r(10, 6, 3, 2, css(shade(coat, 0.6)));                              // 胸甲
    r(11, 1, 4, 3, hi); r(11, 10, 4, 3, css(shade(coat, 1.3))); r(12, 0, 2, 1, steel); r(12, 13, 2, 1, steel);    // 兩片肩甲、尖角
    r(15, 5, 2, 4, css(shade(steel, 0.5))); r(16, 6, 1, 2, '#0b0c12');                                           // 頸部的鐵領、斷口
    if (!dead) { r(17, 6, 2, 2, fl); r(18, 6, 1, 1, look.glow || '#bfe6ff'); r(19, 7, 1, 1, fl); } else r(17, 7, 1, 1, css(shade(fl, 0.45)));      // 火
    r(5, 12, 13, 1, steel); r(3, 12, 2, 1, '#2e2226'); r(5, 11, 1, 3, css(shade(steel, 0.6))); r(9, 12, 1, 1, look.trim || '#5d4763'); r(13, 12, 1, 1, look.trim || '#5d4763');      // 掉在身邊的大劍
  }

  // 魔彈射手（V0.16）倒在地上的樣子（被壓制時用；死掉的樣子是 marksman.js 的五格倒下動畫，由 devilshot.js 畫，這張只是後備）：攤開的深藍外套、金色滾邊、灰白的長髮，寬簷帽壓在頭上，獵槍掉在身邊
  function drawMarksmanDown(r, look, dead) {
    var coat = look.coat || '#1f2740', hi = look.trim || '#46598c', gold = look.accent || '#d8b45a', hat = look.pack || '#2a2f45', hair = look.hair || '#8c93a8', wood = look.sheath || '#4a3a34';
    r(0, 2, 18, 10, PAL.outline); r(12, 1, 8, 12, PAL.outline); r(2, 11, 17, 3, PAL.outline);
    r(1, 3, 8, 8, coat); r(1, 3, 8, 1, hi); r(1, 6, 7, 1, css(shade(coat, 0.6))); r(1, 3, 1, 8, gold);                 // 攤開的衣襬、金色滾邊
    r(0, 5, 1, 1, look.boots || '#12141f'); r(0, 8, 1, 1, look.boots || '#12141f');
    r(8, 3, 6, 8, coat); r(8, 3, 6, 2, hi); r(9, 6, 4, 1, gold); r(9, 1, 3, 2, coat); r(10, 11, 3, 1, coat);          // 上半身、披肩、兩隻手
    r(13, 4, 2, 6, hair); r(12, 5, 1, 3, hair);                                                                      // 頭髮
    r(14, 2, 5, 10, hat); r(15, 3, 3, 8, css(shade(hat, 1.35))); r(15, 5, 1, 4, gold); r(18, 4, 1, 6, css(shade(hat, 0.6)));      // 寬簷帽、帽帶
    if (!dead) { r(19, 5, 1, 1, look.glow || '#a9c4ff'); r(19, 8, 1, 1, look.glow || '#a9c4ff'); }
    r(3, 12, 5, 1, wood); r(8, 12, 9, 1, '#8791a8'); r(8, 12, 1, 1, gold);                                            // 獵槍
  }

  // 巫女（V0.27）倒在地上的樣子（被壓制時用；死掉的動畫由 kagura.js 畫）：攤開的緋紅袴、白色小袖、散開的黑長髮、脫手的御幣
  // 福爾圖娜（V0.33）倒在地上的樣子：頭在右邊、臉朝下（看到的是背後的頭髮），所以她的右腳在下面（白襪）、左腳在上面（黑襪）——和朝右站著的角色圖同一邊
  // 歌利亞（V0.45）倒在地上的樣子（小圖，後備用；遊戲裡逐格倒下的樣子由 quartet.js 畫）：一整塊黑鐵趴著，大劍壓在旁邊
  function drawGoliathDown(r, look) {
    var K0 = look.coat || '#23242b', H = look.accent || '#5e626f', M = look.vestTrim || '#4b4e5a';
    r(0, 4, 4, 3, look.boots || '#121318'); r(0, 9, 4, 3, look.boots || '#121318'); r(2, 1, 14, 14, PAL.outline); r(14, 4, 7, 8, PAL.outline); r(3, 2, 12, 12, K0); r(4, 2, 9, 1, H); r(4, 5, 9, 1, PAL.outline); r(4, 10, 9, 1, PAL.outline); r(4, 3, 9, 2, M); r(4, 11, 9, 2, M); r(15, 5, 5, 6, M); r(15, 5, 5, 1, H); r(19, 6, 1, 4, '#050507'); r(5, 15, 17, 1, '#8d93a4'); r(3, 15, 2, 1, '#3c2b28');
  }
  // 樂團指揮（V0.47）倒在地上的樣子：趴著、頭在右邊，銀灰短髮，兩片燕尾往左攤開；指揮棒脫手
  function drawMaestroDown(r, look, dead) {
    var K0 = look.coat || '#1d2a4e', K1 = '#283968', L0 = look.lining || '#c9d3e6', H0 = look.hair || '#b4bac6', P0 = look.pants || '#171c30';
    r(0, 4, 8, 3, PAL.outline); r(0, 9, 8, 3, PAL.outline); r(4, 3, 13, 10, PAL.outline); r(15, 4, 6, 8, PAL.outline);
    r(1, 5, 6, 1, P0); r(1, 10, 6, 1, P0); r(4, 5, 4, 2, K1); r(4, 9, 4, 2, K1); r(4, 5, 1, 2, L0); r(4, 9, 1, 2, L0);
    r(6, 4, 10, 8, K0); r(8, 5, 7, 1, K1); r(8, 10, 7, 1, K1); r(7, 7, 1, 1, L0); r(7, 9, 1, 1, L0); r(14, 5, 1, 6, L0);
    r(16, 5, 4, 6, H0); r(17, 6, 2, 1, '#e6e9ef'); r(17, 9, 2, 1, '#7d8494'); if (!dead) r(20, 7, 1, 2, look.skin || '#e8d2c2');
    r(16, 2, 2, 2, '#f4f5f8'); r(16, 12, 2, 2, '#f4f5f8'); r(18, 14, 5, 1, '#ffffff'); r(17, 14, 1, 1, '#b08c6c');
  }
  // 林德蠕龍（V0.63）倒在地上的樣子（頭朝右）：身體捲在後面，角和一隻前爪攤著。屍體平常由 wyrmfx.js 逐格畫，這張是後備（被壓制的時候）
  function drawWyrmDown(r, look, dead) {
    var G0 = look.skin || '#3f5a3a', G1 = look.coat || '#6b8f52', D0 = look.pants || '#2f4630', B0 = look.vestTrim || '#e6dfc4', V0 = look.vest || '#c9c49a';
    r(0, 3, 12, 9, PAL.outline); r(1, 4, 10, 7, G0); r(2, 5, 8, 2, G1); r(3, 8, 6, 2, D0); r(4, 6, 4, 3, PAL.outline); r(5, 7, 2, 1, V0);      // 盤起來的身體
    r(10, 4, 8, 7, PAL.outline); r(11, 5, 6, 5, G0); r(12, 6, 4, 2, G1); r(17, 6, 3, 4, PAL.outline); r(17, 7, 2, 2, G1);                    // 頭和吻部
    r(9, 4, 3, 1, B0); r(9, 10, 3, 1, B0); r(12, 2, 1, 2, B0); r(13, 11, 2, 1, B0); r(15, 12, 2, 1, B0);                                      // 角、前爪
    r(15, 6, 1, 1, dead ? D0 : (look.glow || '#f2b632')); r(15, 9, 1, 1, dead ? D0 : (look.glow || '#f2b632')); r(4, 5, 1, 1, B0); r(7, 5, 1, 1, B0);
  }
  // 獵犬（V0.64）的殘骸（24×16 的小圖，大廳和後備用；對戰裡的殘骸由 kennel.js 照倒下時的方向畫）：燒黑的車身、歪掉的砲塔
  function drawHoundDown(r, look, dead) {
    var A = dead ? '#2b2a28' : (look.coat || '#4b4e57'), B = dead ? '#1d1c1b' : (look.lining || '#33353d'), T = dead ? '#3a3835' : (look.vest || '#5e626d'), K = '#17181c', G = look.accent || '#5cff7a';
    r(0, 2, 24, 12, PAL.outline); r(1, 3, 22, 2, K); r(1, 11, 22, 2, K); r(2, 5, 20, 6, A); r(2, 5, 20, 1, B); r(2, 10, 20, 1, B); r(19, 6, 3, 4, dead ? B : '#666a75');
    r(8, 5, 8, 6, PAL.outline); r(9, 6, 6, 4, T); r(15, 7, dead ? 4 : 8, 2, K); if (!dead) { r(21, 5, 1, 1, G); r(21, 10, 1, 1, G); r(3, 5, 1, 1, G); } else { r(10, 7, 3, 2, K); r(5, 6, 2, 2, K); }
  }
  // 禁軍（V0.67）倒在地上的樣子：像素由 public/js/imperial.js 算好
  function drawImperialDown(c, look, dead) { var D = PA.Imperial.down(look, dead), g = ctxOf(c), im = g.createImageData(D.w, D.h); im.data.set(D.data); g.putImageData(im, 0, 0); }
  // 傷害控制（V0.71）倒在地上的樣子：像素由 public/js/coif.js 算好
  function drawCoifDown(c, look, dead) { var D = PA.Coif.down(look, dead), g = ctxOf(c), im = g.createImageData(D.w, D.h); im.data.set(D.data); g.putImageData(im, 0, 0); }
  // 如意（V0.68）倒在地上的樣子：像素由 public/js/ruyi.js 算好
  function drawRuyiDown(c, look, dead) { var D = PA.Ruyi.down(look, dead), g = ctxOf(c), im = g.createImageData(D.w, D.h); im.data.set(D.data); g.putImageData(im, 0, 0); }
  // 月面騎士（V0.66）倒在地上的樣子：仰躺、頭在右邊，銀白的板甲（V0.66.2）、兩片亮邊的肩甲，胸口一點乳白（死了就混濁）；盾掉在上面、劍落在下面
  function drawLunarDown(r, look, dead) {      // 畫布是 20×14
    var K0 = '#8b93a4', K1 = look.lining || '#3a3f4c', T0 = look.trim || '#f0f4fa', P0 = look.coat || '#b9c1d0', G0 = dead ? '#9ea6b0' : (look.vest || '#dfe6ee'), S0 = look.vestTrim || '#8f9bb2', H0 = look.hair || '#cdd4e0', B0 = look.boots || '#98a1b2', N0 = look.pants || '#a6afbf';      // V0.66.2：銀白的板甲
    r(0, 4, 6, 4, PAL.outline); r(0, 7, 6, 4, PAL.outline); r(4, 3, 11, 9, PAL.outline); r(14, 4, 6, 7, PAL.outline);
    r(0, 5, 2, 2, B0); r(2, 5, 3, 2, N0); r(0, 8, 2, 2, B0); r(2, 8, 3, 2, N0); r(3, 5, 1, 2, P0); r(3, 8, 1, 2, P0);
    r(5, 4, 9, 7, K0); r(5, 6, 3, 3, K1); r(9, 6, 4, 3, P0); r(10, 4, 4, 2, P0); r(10, 9, 4, 2, P0); r(10, 4, 4, 1, T0); r(10, 10, 4, 1, T0);
    r(11, 7, 2, 1, G0); if (!dead) r(11, 7, 1, 1, '#ffffff');
    r(15, 5, 4, 5, H0); r(15, 6, 2, 3, look.skin || '#c2cad9'); r(15, 6, 1, 1, '#08090e'); r(15, 8, 1, 1, '#08090e'); r(17, 5, 1, 5, T0); r(17, 7, 1, 1, dead ? S0 : (look.accent || '#bcd8ff')); r(18, 7, 1, 1, T0); r(14, 4, 1, 7, K1);      // 鋼盔、面甲的兩道眼縫、額頭的亮邊
    r(3, 0, 8, 6, PAL.outline); r(4, 1, 6, 4, T0); r(5, 2, 4, 2, P0); r(4, 1, 1, 1, PAL.outline); r(9, 1, 1, 1, PAL.outline); r(4, 4, 1, 1, PAL.outline); r(9, 4, 1, 1, PAL.outline); r(6, 2, 2, 2, G0); if (!dead) r(6, 2, 1, 1, '#ffffff');
    r(5, 12, 3, 1, K1); r(8, 11, 1, 3, T0); r(9, 12, 8, 1, S0); r(17, 12, 2, 1, '#eef2f8');
  }
  // 快樂玫瑰（V0.62）倒在地上的樣子：藤尾攤直，花歪在一邊，掉了兩片花瓣
  function drawRoseDown(r, look, dead) {
    var R0 = look.skin || '#d8303a', R1 = look.hair || '#9c1f2a', G0 = look.coat || '#5fae4c', G1 = look.lining || '#3d7a36', Y0 = look.vest || '#f2b632', T0 = look.vestTrim || '#f4f7ea';
    r(0, 6, 11, 4, PAL.outline); r(1, 7, 9, 2, G0); r(1, 8, 9, 1, G1); r(2, 5, 1, 1, T0); r(5, 5, 1, 1, T0); r(8, 5, 1, 1, T0); r(3, 10, 1, 1, T0); r(6, 10, 1, 1, T0);
    r(9, 2, 10, 12, PAL.outline); r(8, 4, 12, 8, PAL.outline); r(10, 3, 8, 10, R0); r(9, 5, 10, 6, R0); r(10, 3, 8, 1, R1); r(10, 12, 8, 1, R1); r(9, 5, 1, 6, R1); r(12, 6, 4, 4, R1); r(13, 7, 2, 2, Y0);
    r(16, 5, 1, dead ? 1 : 2, '#100c14'); r(16, 9, 1, dead ? 1 : 2, '#100c14'); r(20, 2, 2, 2, R0); r(21, 12, 2, 1, R1);
  }
  // 女妖（V0.51）倒在地上的樣子：喪服攤成一片，蕾絲的邊，面紗下兩道淚痕
  function drawBansheeDown(r, look, dead) {
    var K0 = look.coat || '#1a1720', K1 = '#2c2738', K2 = '#40394f', A0 = '#8f86ab', G0 = look.glow || '#bfe4ff';
    r(0, 3, 16, 10, PAL.outline); r(2, 1, 11, 14, PAL.outline); r(13, 4, 7, 8, PAL.outline); r(1, 4, 14, 8, K0); r(3, 2, 9, 12, K0); r(1, 4, 1, 8, A0); r(3, 2, 9, 1, A0); r(3, 13, 9, 1, A0); r(4, 5, 9, 1, K1); r(3, 8, 11, 1, K2); r(4, 11, 9, 1, K1);
    r(14, 5, 5, 6, K2); r(15, 5, 3, 1, '#5d547a'); r(18, 5, 1, 6, '#0c0a10'); r(18, 6, 2, 1, G0); r(18, 9, 2, 1, dead ? '#5f8fb8' : G0); r(15, 2, 2, 1, look.skin || '#cfd3e2'); r(15, 13, 2, 1, look.skin || '#cfd3e2');
  }
  // 魅影（V0.43）倒在地上的樣子
  function drawPhantomDown(r, look, dead) {
    var K0 = look.coat || '#1b1a22', KD = '#2c2736', R0 = look.lining || '#7c1424', H0 = look.hair || '#1c1a22', M0 = look.vest || '#f4f2ee';
    r(1, 2, 15, 12, PAL.outline); r(2, 1, 11, 14, PAL.outline); r(14, 4, 6, 8, PAL.outline); r(0, 5, 3, 2, look.boots || '#0f0e14'); r(0, 9, 3, 2, look.boots || '#0f0e14');
    r(2, 3, 13, 10, K0); r(3, 2, 9, 12, K0); r(2, 3, 1, 10, R0); r(3, 2, 9, 1, R0); r(3, 13, 9, 1, R0); r(5, 4, 9, 1, KD); r(4, 7, 10, 1, KD); r(5, 10, 9, 1, KD); r(13, 4, 1, 2, R0); r(13, 10, 1, 2, R0);
    r(15, 5, 4, 6, H0); r(16, 6, 2, 1, '#565670'); r(18, 9, 2, 2, M0); if (!dead) r(19, 6, 1, 2, look.skin || '#e6cdbd');
    r(16, 2, 2, 2, '#f2f1f4'); r(16, 12, 2, 2, '#f2f1f4'); r(19, 13, 4, 1, '#70544c'); r(18, 13, 1, 1, '#eef0f7');
  }
  function drawFortunaDown(r, look, dead) {
    var W0 = look.vest || '#f6f4ef', G0 = look.vestTrim || '#d9a83a', H0 = look.hair || '#dde2ea', HD = '#a9b1bf', K0 = look.pants || '#1b1b23', B0 = look.boots || '#121217';
    r(0, 3, 7, 4, PAL.outline); r(0, 8, 7, 4, PAL.outline); r(5, 2, 14, 11, PAL.outline);
    r(1, 4, 1, 2, B0); r(2, 4, 4, 2, '#34343f'); r(1, 9, 1, 2, B0); r(2, 9, 4, 2, '#ffffff');      // 上：左腳黑襪；下：右腳白襪
    r(6, 4, 3, 7, K0); r(6, 6, 3, 1, '#2c2c38'); r(6, 9, 3, 1, '#2c2c38');
    r(9, 3, 6, 9, W0); r(9, 3, 1, 9, G0); r(9, 3, 5, 1, G0); r(9, 11, 5, 1, G0); r(8, 3, 1, 2, W0); r(8, 10, 1, 2, W0);
    r(8, 6, 7, 3, H0); r(5, 7, 4, 1, H0); r(6, 6, 2, 1, HD); r(13, 4, 5, 7, H0); r(14, 5, 3, 1, '#ffffff'); r(13, 10, 5, 1, HD); r(9, 8, 5, 1, HD);
    if (!dead) { r(16, 3, 2, 1, look.skin || '#f3dccb'); r(16, 11, 2, 1, look.skin || '#f3dccb'); }
  }
  function drawMikoDown(r, look, dead) {
    var coat = look.coat || '#f7f2ea', coatD = look.lining || '#cfc6bd', red = look.pants || '#c8202f', redD = css(shade(red, 0.66)), hair = look.hair || '#1d1a24', skin = look.skin || '#f3d9c4';
    r(1, 3, 17, 9, PAL.outline); r(2, 2, 8, 11, PAL.outline); r(13, 3, 7, 9, PAL.outline);
    r(1, 5, 1, 2, look.boots || '#efe6da'); r(1, 8, 1, 2, look.boots || '#efe6da');
    r(2, 3, 8, 9, red); r(2, 6, 8, 1, redD); r(2, 9, 8, 1, redD); r(3, 11, 6, 1, redD);
    r(9, 4, 5, 7, coat); r(9, 9, 5, 2, coatD); r(10, 2, 4, 2, coat); r(10, 11, 4, 2, coatD); r(12, 6, 2, 2, red);
    r(13, 5, 5, 5, hair); r(8, 6, 6, 2, hair); r(9, 6, 1, 2, look.accent || '#d8152b'); r(8, 6, 1, 2, '#ffffff'); r(16, 6, 3, 3, skin);
    r(13, 1, 5, 1, '#b98a52'); r(17, 0, 2, 3, '#ffffff'); r(19, 1, 1, 3, '#d8d0cc');
    if (!dead) { r(18, 6, 1, 1, '#2a1c22'); r(18, 8, 1, 1, '#2a1c22'); }
  }

  // 聖誕魔人（V0.21）倒在地上的樣子（被壓制時用；死掉的動畫由 yulenight.js 畫）：攤開的紅袍、滾出來的大麻袋、彎角和羊蹄
  function drawYuleDown(r, look, dead) {
    var coat = look.coat || '#a3212b', coatD = css(shade(coat, 0.62)), fur = look.lining || '#d9d2c4', sack = look.pack || '#6d5638', sackD = css(shade(sack, 0.65)), hair = look.hair || '#2a2326', horn = look.sheath || '#c9b9a0', skin = look.skin || '#6b5a55';
    r(1, 3, 17, 9, PAL.outline); r(3, 1, 10, 13, PAL.outline); r(13, 2, 7, 10, PAL.outline);
    r(1, 4, 4, 2, skin); r(1, 9, 4, 2, skin); r(1, 4, 2, 2, look.boots || '#1d181b'); r(1, 9, 2, 2, look.boots || '#1d181b');      // 腿和蹄
    r(5, 3, 9, 9, coat); r(5, 9, 9, 3, coatD); r(5, 3, 1, 9, fur); r(8, 5, 2, 2, look.trim || '#1f4a38');
    r(4, 1, 7, 5, sack); r(4, 5, 7, 1, sackD); r(6, 2, 2, 1, css(shade(sack, 1.3)));                                               // 麻袋
    r(14, 4, 4, 6, hair); r(17, 6, 2, 2, skin); r(13, 2, 5, 1, horn); r(18, 3, 1, 1, horn); r(13, 11, 5, 1, horn); r(18, 10, 1, 1, horn);
    r(18, 8, 2, 1, '#c8404e');
    if (!dead) { r(17, 5, 1, 1, look.glow || '#ffd24a'); r(17, 8, 1, 1, look.glow || '#ffd24a'); }
  }

  // 皮行者（V0.17）倒在地上的樣子（被壓制時用；死掉的樣子是 skinwalker.js 的五格倒下動畫，由 guise.js 畫，這張只是後備）：披著的皮攤開來，底下露出暗紅的肉和一節一節的脊椎，過長的手臂往前垂，骨爪張著
  function drawSkinwalkerDown(r, look, dead) {
    var skin = look.skin || '#c9a88c', skinD = css(shade(skin, 0.72)), flesh = look.coat || '#7a2f2c', fleshD = css(shade(flesh, 0.62)), bone = look.accent || '#e8dcc0', hair = look.hair || '#3b2b2c', seam = look.trim || '#4a3a34';
    r(1, 3, 17, 8, PAL.outline); r(4, 1, 11, 12, PAL.outline); r(13, 2, 7, 10, PAL.outline); r(0, 1, 5, 3, PAL.outline); r(0, 10, 5, 3, PAL.outline);
    r(1, 2, 4, 1, flesh); r(4, 3, 3, 1, flesh); r(1, 11, 4, 1, fleshD); r(4, 10, 3, 1, fleshD);                 // 反折的腿
    r(5, 3, 9, 8, skin); r(5, 8, 9, 3, skinD); r(6, 2, 3, 1, skin); r(7, 11, 5, 1, skinD);                      // 攤開的皮
    r(6, 6, 7, 2, flesh); r(6, 7, 7, 1, fleshD); r(7, 6, 1, 1, bone); r(9, 6, 1, 1, bone); r(11, 6, 1, 1, bone);  // 背上的裂口、脊椎
    r(8, 5, 1, 1, seam); r(10, 5, 1, 1, seam); r(8, 8, 1, 1, seam); r(10, 8, 1, 1, seam);                       // 縫線
    r(12, 1, 4, 1, flesh); r(12, 12, 4, 1, fleshD); r(16, 1, 3, 1, bone); r(16, 12, 3, 1, bone); r(17, 3, 2, 1, bone); r(17, 10, 2, 1, bone);      // 手臂、骨爪
    r(13, 4, 5, 6, hair); r(15, 5, 3, 4, skin); r(15, 8, 3, 1, skinD);                                          // 頭髮、臉皮
    r(17, 5, 1, 1, dead ? PAL.outline : (look.glow || '#ffd9a0')); r(17, 8, 1, 1, dead ? PAL.outline : (look.glow || '#ffd9a0'));
  }

  // 環繞世界之蛇（V0.19）倒在地上的樣子（被壓制時用；死掉的樣子是 serpent.js 的倒下動畫，由 leviathan.js 畫，這張只是後備）：攤開的披風、長靴，深藍長髮散在旁邊、髮尾青綠
  function drawSerpentDown(r, look, dead) {
    var coat = look.coat || '#1c2f66', coatD = css(shade(coat, 0.62)), trim = look.trim || '#3fb8a8', hair = look.hair || '#23427e', tip = look.lining || '#37c2ad', skin = look.skin || '#f0d9cc', boots = look.boots || '#16203f';
    r(3, 1, 11, 12, PAL.outline); r(0, 3, 5, 8, PAL.outline); r(12, 2, 8, 10, PAL.outline);
    r(1, 4, 5, 2, boots); r(1, 8, 5, 2, boots); r(4, 4, 1, 2, trim); r(4, 8, 1, 2, trim);
    r(5, 2, 8, 10, coat); r(5, 8, 8, 4, coatD); r(4, 3, 1, 8, trim); r(5, 2, 8, 1, trim); r(5, 11, 8, 1, trim); r(8, 4, 1, 6, coatD);
    r(12, 3, 6, 8, hair); r(9, 1, 5, 2, hair); r(9, 11, 5, 2, hair); r(7, 1, 2, 1, tip); r(7, 12, 2, 1, tip); r(9, 2, 1, 1, tip); r(9, 11, 1, 1, tip);
    r(15, 5, 3, 4, skin); r(15, 5, 1, 1, trim); r(15, 8, 1, 1, trim); r(17, 5, 1, 1, dead ? PAL.outline : (look.glow || '#c8f26a')); r(17, 8, 1, 1, dead ? PAL.outline : (look.glow || '#c8f26a'));
  }

  // 魅魔（V0.12）倒在地上的樣子（屍體和被壓制共用，頭朝右；兩個型態共用）：攤開的一對蝙蝠翼、黑色皮革束身衣、露出來的肩膀、過膝長靴，
  // 紫髮、一對往前彎的角，尾巴拖在腳邊、尾端一顆愛心；活著的時候眼睛還亮著，死了就熄了、愛心也暗掉
  function drawLilimDown(r, look, dead) {
    var coat = look.coat || '#1a1620', coatL = css(shade(coat, 2.2)), skin = look.skin || '#f3cdbd', skinD = css(shade(skin, 0.78)), hair = look.hair || '#4a2c6e', hairL = css(shade(hair, 1.4));
    var horn = look.shirt || '#c62b47', wing = look.pack || '#7d2a5c', wingD = css(shade(wing, 0.66)), gold = look.accent || '#d8b45a', heart = dead ? '#8c2f5c' : '#f24b9a';
    r(4, 0, 10, 14, PAL.outline); r(0, 3, 20, 9, PAL.outline); r(13, 1, 6, 12, PAL.outline); r(0, 10, 4, 4, PAL.outline);
    r(5, 1, 8, 3, wing); r(6, 1, 1, 1, PAL.outline); r(9, 1, 1, 1, PAL.outline); r(12, 1, 1, 1, PAL.outline); r(5, 3, 8, 1, wingD);                 // 上面那片翼（外緣一個一個尖）
    r(5, 10, 8, 3, wing); r(6, 12, 1, 1, PAL.outline); r(9, 12, 1, 1, PAL.outline); r(12, 12, 1, 1, PAL.outline); r(5, 10, 8, 1, wingD);            // 下面那片翼
    r(1, 4, 5, 2, look.boots || '#100d15'); r(1, 8, 5, 2, look.boots || '#100d15'); r(1, 4, 5, 1, coatL); r(4, 5, 1, 1, gold); r(4, 9, 1, 1, gold);   // 過膝長靴、靴口的金扣
    r(6, 4, 1, 2, skin); r(6, 8, 1, 2, skinD);                                                                                                   // 大腿
    r(7, 4, 5, 6, coat); r(7, 4, 5, 1, coatL); r(8, 6, 1, 2, gold); r(10, 6, 2, 2, skin);                                                         // 束身衣、腰鍊、露出來的背
    r(12, 3, 2, 8, skin); r(12, 9, 2, 2, skinD); r(11, 2, 2, 1, coatL); r(11, 11, 2, 1, coat);                                                    // 肩膀、攤開的兩隻手（黑手套）
    r(14, 4, 5, 6, hair); r(14, 4, 5, 2, hairL); r(17, 5, 2, 4, skin);                                                                            // 頭髮、臉
    r(15, 2, 2, 2, horn); r(17, 3, 2, 1, horn); r(15, 10, 2, 2, horn); r(17, 10, 2, 1, horn); r(19, 3, 1, 1, css(shade(horn, 1.5))); r(19, 10, 1, 1, css(shade(horn, 1.5)));      // 一對往前彎的角
    r(18, 5, 1, 1, dead ? '#3a3340' : (look.glow || '#ff6fe0')); r(18, 8, 1, 1, dead ? '#3a3340' : (look.glow || '#ff6fe0'));                      // 眼睛
    r(3, 10, 4, 1, css(shade(horn, 0.7))); r(2, 11, 2, 1, css(shade(horn, 0.7)));                                                                 // 尾巴
    r(0, 11, 1, 1, heart); r(2, 11, 1, 1, heart); r(0, 12, 3, 1, heart); r(1, 13, 1, 1, heart);                                                   // 尾端的愛心
  }

  // 高個子角色（狼之時刻）倒在地上的樣子：屍體和被壓制共用，頭朝右。黑夾克、紫背心、棕褲子、狼頭（兩隻耳朵、長鼻子）、往後攤開的鬃毛、金鍊
  function drawWolfDown(r, look, lc, dead) {
    var coat = look.coat || '#27262f', coatL = css(shade(coat, 1.7)), fur = lc.hair, furL = lc.skin, gold = look.accent || '#e0b040', pants = look.pants || '#3a2b27';
    r(0, 4, 20, 6, PAL.outline); r(6, 2, 9, 10, PAL.outline); r(13, 1, 7, 12, PAL.outline);
    r(1, 5, 6, 2, pants); r(1, 8, 6, 2, pants); r(0, 5, 2, 2, look.boots || '#121116'); r(0, 8, 2, 2, look.boots || '#121116');      // 兩條長腿、黑皮鞋
    r(7, 3, 7, 8, coat); r(7, 3, 7, 2, coatL);                                                                                          // 夾克
    r(9, 6, 4, 2, look.vest || '#8a5cc8'); r(10, 6, 1, 1, look.vestTrim || '#c9c6d6'); r(12, 7, 1, 1, look.vestTrim || '#c9c6d6');      // 敞開的夾克裡露出背心
    r(8, 2, 3, 1, coat); r(8, 11, 3, 1, coat);                                                                                          // 攤開的兩隻手
    r(13, 4, 1, 6, gold);                                                                                                               // 項鍊
    r(11, 1, 3, 2, fur); r(10, 2, 2, 1, furL); r(11, 11, 3, 2, fur); r(9, 12, 3, 1, fur);                                               // 鬃毛
    r(14, 4, 4, 6, furL); r(14, 8, 4, 2, fur); r(18, 6, 2, 2, furL); r(19, 7, 1, 1, fur);                                               // 頭（亮面朝上）、鼻子
    r(15, 2, 2, 2, furL); r(15, 10, 2, 2, fur); r(16, 12, 1, 1, gold);                                                                  // 耳朵、耳環
    r(17, 5, 1, 1, dead ? '#3a3340' : '#ecdca0'); r(17, 8, 1, 1, dead ? '#3a3340' : '#ecdca0');                                         // 眼睛（倒下就熄了）
  }

  /*
   * 食腐者之王（64×64 的俯視圖，public/js/carrion.js）的屍體與倒地：直接剪角色圖裡「長袍塌落」的那幾格（朝右）——
   * 屍體 = 只剩一攤空袍子和長髮；倒地（被壓制）= 塌到一半，還看得出人形。52×52，繪製時照中心旋轉
   */
  function genVeilDown(colorIdx, look, pose) {
    var sh = PA.Sprites.char(colorIdx, PA.CHARACTERS.get('carrion').idx), c = mk(52, 52);
    ctxOf(c).drawImage(sh.frame(0, pose, true).img, 26 - sh.ax, 26 - sh.ay);
    return c;
  }

  /*
   * 食腐者之王的角色圖（64×64、8 個方向 × 一百多格，V0.9.5 之後重畫）：一次全部算完要一秒多，畫面會整個停住，
   * 所以不做整張圖集，用到哪一格才算那一格（一格 1 ~ 2 毫秒，慢的手機大約十倍），算好的留著下次直接貼。
   *   frame(方向, 姿勢, 一定要)  → { img 64×64 的 canvas, solid, tip / eyes / head / lh / rh 那一格裡的位置 }
   *       算圖的時間記帳：每一幀畫面還 SPEND 毫秒，還沒還完就先用同方向、最接近的一格頂著（位置也跟著那一格，特效不會歪掉），還完了再算下一格。
   *       所以平均下來每一幀只多花 SPEND 毫秒——電腦上幾乎每一幀都算得了一格，慢十倍的手機大約八幀算一格
   *   ahead(方向, 姿勢)          → 同一個動作接下來的幾格先排隊
   *   tick()                     → render.js 每一幀叫一次：還帳；沒欠的時候從隊伍裡算一格
   *   white(那一格)              → 全白的剪影（受擊閃白）；共用同一張小畫布，拿到馬上畫
   * 最多留 KEEP 格（一格 16 KB），太久沒用到的丟掉、畫布拿去重用。
   */
  var lazies = [];
  // T = 哪一套圖（PA.Carrion、PA.SerpentStand）；file = 那個檔案也能當 Web Worker：整套交給背景執行緒先算，畫面不會頓（沒有 Worker 就照舊一幀算一格）
  function lazySheet(look, T, file) {
    var n = T.CELL, PN = T.POSES, KEEP = file ? 8 * PN : 560, SPEND = T.SPEND || 1.5, SC = T.SCALE || 1, wk = null, fly = 0, busy = {}, slot = [], count = 0, clock = 0, debt = 0, queue = [], pool = [], wc = null, wg = null, wi = null;
    var stat = { made: 0, ms: 0, max: 0, near: 0, drop: 0 };
    function ms() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }
    function make(k, got) {
      var t0 = ms(), dir = Math.floor(k / PN), pose = k % PN, f = got || T.frame(look, dir, pose), an, c, g, im, t;
      if (file) {                                        // 裁過的圖（PA.SerpentStand）：x、y、w、h 和 info 都換成世界像素（SC 個圖的像素 = 1 個世界像素）；像素資料不留，省一半記憶體
        var one = function (p) { return p && [p[0] / SC, p[1] / SC]; }, I = f.info;
        c = mk(f.w, f.h); g = ctxOf(c); im = g.createImageData(f.w, f.h); im.data.set(f.data); g.putImageData(im, 0, 0);
        I = { head: one(I.head), eyes: I.eyes.map(one), hands: I.hands.map(one), foot: one(I.foot) };
        slot[k] = { img: c, x: f.x / SC, y: f.y / SC, w: f.w / SC, h: f.h / SC, head: I.head, eyes: I.eyes, info: I, dir: dir, pose: pose, used: clock }; count++; stat.bytes = (stat.bytes || 0) + f.w * f.h * 4;
        t = ms() - t0; debt += t; stat.made++; stat.ms += t; if (t > stat.max) stat.max = t;
        return slot[k];
      }
      an = T.anchors(dir, pose); c = pool.pop() || mk(n, n); g = ctxOf(c); im = g.createImageData(n, n);
      im.data.set(f.data); g.putImageData(im, 0, 0);
      if (count >= KEEP) evict();
      slot[k] = { img: c, data: f.data, solid: f.solid, tip: an.tip, eyes: an.eyes, head: an.head, lh: an.lh, rh: an.rh, dir: dir, pose: pose, used: clock }; count++;
      t = ms() - t0; debt += t; stat.made++; stat.ms += t; if (t > stat.max) stat.max = t;
      return slot[k];
    }
    // 滿了：丟掉最久沒用到的四分之一
    function evict() {
      var list = [], k, i; for (k in slot) if (slot[k]) list.push([slot[k].used, +k]);
      list.sort(function (a, b) { return a[0] - b[0]; });
      for (i = 0; i < KEEP >> 2 && i < list.length; i++) { if (list[i][0] >= clock - 1) break; pool.push(slot[list[i][1]].img); slot[list[i][1]] = null; count--; stat.drop++; }
      if (pool.length > 24) pool.length = 24;
    }
    function act(pose) { for (var a in T.ACTS) if (pose >= T.ACTS[a].at && pose < T.ACTS[a].at + T.ACTS[a].n) return T.ACTS[a]; return null; }
    function near(dir, pose) {
      var a = act(pose), i, f; for (i = 1; i < a.n; i++) { f = slot[dir * PN + a.at + (pose - a.at + a.n - i) % a.n]; if (f) return f; }
      return slot[dir * PN + T.POSE.IDLE] || slot[dir * PN + T.POSE.MOVE] || null;
    }
    // 背景執行緒連第一格都還沒算好（剛載入的那一小段）：先用任何一個方向站著的，再沒有就是空的一格（名字、血條、影子照畫），不要讓畫面停下來等
    var none = null;
    function blank() {
      for (var d = 0; d < 8; d++) if (slot[d * PN + T.POSE.IDLE]) return slot[d * PN + T.POSE.IDLE];
      if (!none) { var h = [T.AX / SC, T.AY / SC - 32]; none = { img: mk(1, 1), x: h[0], y: h[1], w: 1 / SC, h: 1 / SC, head: h, eyes: [], info: { head: h, eyes: [], hands: [], foot: null }, dir: 2, pose: 0 }; }
      return none;
    }
    // 交給背景執行緒：一次請它算兩格，畫面正需要的插到最前面；出錯或 8 秒沒回應就改回一幀算一格
    function pump() {
      while (wk && fly < 2 && queue.length) { var k = queue.shift(); if (slot[k] || busy[k]) continue; busy[k] = 1; fly++; wk.postMessage({ look: look, list: [[Math.floor(k / PN), k % PN]] }); }
      if (wk && !fly) { wk.terminate(); wk = null; }
    }
    function help(src) {
      if (typeof window.Worker !== 'function') return;
      try {
        wk = new window.Worker(src); var got = 0, stop = function () { if (!wk) return; wk.terminate(); wk = null; fly = 0; for (var k in busy) if (!slot[k]) queue.unshift(+k); busy = {}; };
        wk.onmessage = function (m) { var k = m.data.dir * PN + m.data.pose; got++; fly--; delete busy[k]; if (!slot[k]) { make(k, m.data.f); debt = 0; } pump(); };
        wk.onerror = stop; setTimeout(function () { if (!got) stop(); }, 8000);
        pump();
      } catch (e) { wk = null; }
    }
    var sh = {
      cell: n / SC, tall: true, lazy: true, ax: T.AX / SC, ay: T.AY / SC, up: T.UP, ring: T.RING, poses: PN, stat: stat, stand: !!file, serpent: !!file,
      frame: function (dir, pose, must) {
        var k = dir * PN + pose, f = slot[k];
        if (!f) { if (!must && (debt > 0 || wk) && (f = near(dir, pose) || (file && wk ? blank() : null))) { stat.near++; if (file) { var q = queue.indexOf(k); if (q > 0) { queue.splice(q, 1); queue.unshift(k); } } } else f = make(k); }
        f.used = clock; return f;
      },
      ahead: function (dir, pose) {
        var a = act(pose), i, k; if (wk || queue.length > 40) return;
        for (i = 1; i <= 3; i++) { k = dir * PN + a.at + (pose - a.at + i) % a.n; if (!slot[k] && queue.indexOf(k) < 0) queue.unshift(k); }
      },
      tick: function () {
        clock++; debt = Math.max(0, debt - SPEND);
        while (!debt && queue.length) { var k = queue.shift(); if (!slot[k]) { make(k); break; } }
      },
      // 裁過的圖畫到世界座標 (x, y)（玩家的位置）；img = 換成別的版本（全白、褪色），大小和那一格一樣
      blit: function (g, f, x, y, img) {
        g.imageSmoothingEnabled = PA.View.res !== SC; g.imageSmoothingQuality = 'high'; g.drawImage(img || f.img, x - sh.ax + f.x, y - sh.ay + f.y, f.w, f.h); g.imageSmoothingEnabled = false;
      },
      white: function (f) {
        if (file) { if (!wc) wc = mk(1, 1); wc.width = f.img.width; wc.height = f.img.height; wg = ctxOf(wc); wg.drawImage(f.img, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#fff'; wg.fillRect(0, 0, wc.width, wc.height); return wc; }
        if (!wc) { wc = mk(n, n); wg = ctxOf(wc); wi = wg.createImageData(n, n); wi.data.fill(255); }
        for (var i = 0, d = wi.data; i < n * n; i++) d[i * 4 + 3] = f.solid[i] ? 255 : 0;
        wg.putImageData(wi, 0, 0); return wc;
      }
    };
    // 場上一出現就先排：每個方向各一格站著、移動、普攻（轉身、出手時至少有一格可以頂）
    if (file) {                                          // 整套都排：每個方向先一格站著，再走路、踹、指，最後才是受傷和倒下
      var A = T.ACTS, d, j; ['IDLE', 'WALK', 'KICKR', 'KICKL', 'POINT', 'HURT', 'FALL'].forEach(function (a) { for (j = 0; j < A[a].n; j++) for (d = 0; d < 8; d++) queue.push(d * PN + A[a].at + j); });
      help(file);
    } else { ['BOLT_MOVE', 'BOLT', 'MOVE', 'IDLE'].forEach(function (a) { for (var d = 0; d < 8; d++) queue.push(d * PN + T.POSE[a]); }); queue.reverse(); }
    lazies.push(sh);
    return sh;
  }
  // 屍體（頭朝右，繪製時再旋轉）
  function genCorpse(colorIdx, look) {
    if (look && look.head === 'veil' && look.tall) return genVeilDown(colorIdx, look, PA.Carrion.POSE.HEAP);
    if (quartOf(look)) return quartDown(look, true);
    var col = PLAYER_COLORS[colorIdx % 16], c = mk(20, 14), g = ctxOf(c), lc = lookColors(colorIdx, look || {});
    var skin = lc.skin;
    function r(x, y, w, h, f) { g.fillStyle = f; g.fillRect(x, y, w, h); }
    if (look && look.knight) { drawKnightDown(r, look, true); return c; }      // 重甲騎士（V0.9.5）：不流血
    if (look && look.tall && look.head === 'headless') { drawRiderDown(r, look, true); return c; }      // 無頭騎士（V0.11）：盔甲裡是空的，不流血
    if (look && look.tall && look.head === 'succubus') { drawLilimDown(r, look, true); r(9, 7, 2, 2, PAL.blood[1]); r(7, 9, 2, 1, PAL.blood[2]); return c; }      // 魅魔（V0.12）
    if (look && look.tall && look.head === 'marksman') { drawMarksmanDown(r, look, true); return c; }      // 魔彈射手（V0.16）
    if (look && look.tall && look.head === 'yulefiend') { drawYuleDown(r, look, true); return c; }      // 聖誕魔人（V0.21）
    if (look && look.tall && look.head === 'maestro') { drawMaestroDown(r, look, true); return c; }      // 樂團指揮（V0.47）
    if (look && look.tall && look.head === 'phantom') { drawPhantomDown(r, look, true); return c; }      
    if (look && look.tall && look.head === 'lindworm') { drawWyrmDown(r, look, true); return c; }      // 林德蠕龍（V0.63）
    if (look && look.tall && look.head === 'rose') { drawRoseDown(r, look, true); return c; }      // 快樂玫瑰（V0.62）
    if (look && look.tall && look.head === 'coif' && PA.Coif) { drawCoifDown(c, look, true); return c; }      // 傷害控制（V0.71）
    if (look && look.tall && look.head === 'ruyi' && PA.Ruyi) { drawRuyiDown(c, look, true); return c; }      // 如意（V0.68）
    if (look && look.tall && look.head === 'imperial' && PA.Imperial) { drawImperialDown(c, look, true); return c; }      // 禁軍（V0.67）
    if (look && look.tall && look.head === 'lunar') { drawLunarDown(r, look, true); return c; }      // 月面騎士（V0.66）
    if (look && look.tall && look.head === 'hound') { drawHoundDown(r, look, true); return c; }      // 獵犬（V0.64）
    if (look && look.tall && look.head === 'banshee') { drawBansheeDown(r, look, true); return c; }      // 女妖（V0.51）      // 魅影（V0.43）
    if (look && look.tall && (look.head === 'goliath' || look.head === 'paragon')) { drawGoliathDown(r, look); return c; }      // 歌利亞（V0.45）
    if (look && look.tall && look.head === 'fortuna') { drawFortunaDown(r, look, true); return c; }      // 福爾圖娜（V0.33）
    if (look && look.tall && look.head === 'miko') { drawMikoDown(r, look, true); return c; }      // 巫女（V0.27）
    if (look && look.tall && look.head === 'skinwalker') { drawSkinwalkerDown(r, look, true); return c; }      // 皮行者（V0.17）
    if (look && look.tall && look.head === 'serpent') { drawSerpentDown(r, look, true); return c; }
    if (look && look.tall) { r(8, 5, 5, 5, PAL.blood[3]); r(6, 6, 9, 3, PAL.blood[1]); drawWolfDown(r, look, lc, true); r(10, 8, 2, 1, PAL.blood[1]); return c; }   // 高個子角色（V0.9.2）
    r(1, 3, 18, 8, PAL.outline); r(3, 1, 12, 12, PAL.outline); r(14, 2, 6, 10, PAL.outline);
    var b0 = (look && look.coat) || col[0], b1 = (look && look.coat) ? css(shade(look.coat, 0.55)) : col[1];
    r(2, 4, 5, 2, '#26222c'); r(1, 8, 6, 2, '#26222c');           // 腿
    r(7, 3, 7, 8, b1); r(7, 3, 7, 3, b0);                         // 身體
    if (look && look.longCoat) { r(3, 3, 5, 8, b1); r(3, 3, 5, 2, b0); }      // 長風衣蓋住腿
    if (look && look.cape) {                                      // 披風攤在地上：一角翻出內襯
      var ln = look.lining || '#7a0f1c';
      r(2, 2, 10, 10, b1); r(2, 2, 10, 3, b0); r(2, 10, 6, 2, ln); r(2, 8, 2, 2, ln); r(13, 3, 2, 8, ln);
    }
    r(9, 1, 2, 2, skin); r(11, 11, 3, 2, skin);                   // 手
    r(15, 4, 4, 6, lc.hair); r(17, 5, 2, 4, skin);
    if (look && look.head === 'slick') { r(16, 5, 3, 4, skin); r(18, 5, 1, 1, '#b0162a'); r(18, 8, 1, 1, '#b0162a'); }
    if (look && look.head === 'mask') { r(18, 5, 1, 1, '#e5484d'); r(18, 8, 1, 1, '#e5484d'); }
    if (look && look.head === 'antler') {                         // 溫迪戈：鐵盔、兩支鹿角、肩甲
      var ir = css(shade(look.coat || col[0], 1.32)), bn = look.hair || '#d8d0bc';
      r(15, 4, 4, 6, b1); r(15, 4, 4, 2, ir); r(18, 5, 1, 1, '#9fd8ff'); r(18, 8, 1, 1, '#9fd8ff');
      r(14, 1, 1, 3, bn); r(15, 0, 3, 1, bn); r(17, 1, 1, 2, bn); r(14, 10, 1, 3, bn); r(15, 13, 3, 1, bn); r(17, 11, 1, 2, bn);
      r(11, 2, 3, 3, ir); r(11, 9, 3, 3, ir);
    }
    if (look && look.sheath) r(4, 11, 8, 1, look.sheath);
    if (look && look.head === 'crown') {                          // 巫妖：一攤長袍、滾出去的頭骨、歪掉的王冠；眼窩裡的火熄了
      var ln3 = look.lining || '#1c1236', gd = look.hair || '#b9923a';
      r(2, 2, 12, 10, b1); r(2, 2, 12, 3, b0); r(1, 5, 2, 2, ln3); r(2, 10, 3, 2, ln3); r(5, 11, 2, 1, ln3); r(8, 10, 4, 2, ln3);
      r(15, 4, 4, 6, lc.skin); r(17, 5, 1, 1, '#16101f'); r(17, 8, 1, 1, '#16101f'); r(18, 6, 1, 2, '#16101f');
      r(14, 3, 1, 3, gd); r(13, 2, 1, 1, gd); r(14, 9, 1, 2, gd); r(12, 12, 2, 1, gd);
      r(9, 1, 2, 2, lc.skin); r(11, 11, 3, 2, lc.skin);
      return c;                                                   // 骷髏不流血
    }
    if (look && look.head === 'regal') {                          // 血宴君王（V0.9.4）：攤開的夜色披風（一角翻出血紅的內襯、金邊）、散開的銀髮、滾出去的血晶王冠
      var kl = look.lining || '#b0102a', kt = look.trim || '#d9a441', kh = lc.hair, ka = look.accent || '#ff2a3c';
      r(0, 1, 15, 12, PAL.outline); r(1, 2, 13, 10, b1); r(1, 2, 13, 3, b0); r(1, 11, 6, 1, kl); r(1, 8, 1, 3, kl); r(9, 11, 4, 1, kt); r(13, 3, 1, 8, kl);
      r(4, 5, 1, 1, '#cfc8ff'); r(8, 8, 1, 1, kt); r(10, 4, 1, 1, '#cfc8ff');
      r(14, 3, 5, 8, kh); r(13, 5, 1, 4, kh); r(17, 5, 2, 4, lc.skin); r(18, 5, 1, 1, '#5a0c18'); r(18, 8, 1, 1, '#5a0c18');
      r(16, 0, 1, 2, ka); r(18, 1, 1, 1, ka); r(15, 12, 1, 2, ka); r(17, 12, 2, 1, kt);
      r(8, 6, 3, 3, PAL.blood[1]); r(6, 12, 3, 1, PAL.blood[2]);
      return c;
    }
    if (look && look.head === 'beak') {                           // 食腐者（V0.9.1，其實死了會崩散，不會留下來）
      r(15, 4, 4, 6, lc.hair); r(18, 6, 2, 2, lc.skin); r(17, 5, 1, 1, '#141c1a'); r(17, 8, 1, 1, '#141c1a');
    }
    if (look && look.head === 'rot') {                            // 喪屍（V0.9）：爛掉的頭、熄掉的眼睛、破衣服上的血
      r(15, 4, 4, 6, css(shade(lc.skin, 0.8))); r(15, 4, 2, 6, lc.hair); r(16, 7, 1, 1, lc.skin);
      r(17, 5, 1, 1, '#3a2a1e'); r(17, 8, 1, 1, '#3a2a1e'); r(18, 6, 1, 2, '#6e0e16');
      r(8, 4, 1, 1, lc.skin); r(12, 8, 1, 1, lc.skin); r(10, 9, 2, 1, PAL.blood[2]);
    }
    r(9, 6, 3, 3, PAL.blood[1]);
    return c;
  }

  // 被壓制倒地（還活著）：跟屍體同一個身形，但沒有血泊，雙手抱頭
  function genDowned(colorIdx, look) {
    if (look && look.head === 'veil' && look.tall) return genVeilDown(colorIdx, look, PA.Carrion.POSE.DOWN);
    if (quartOf(look)) return quartDown(look, false);
    var col = PLAYER_COLORS[colorIdx % 16], c = mk(20, 14), g = ctxOf(c), lc = lookColors(colorIdx, look || {});
    var skin = lc.skin;
    function r(x, y, w, h, f) { g.fillStyle = f; g.fillRect(x, y, w, h); }
    if (look && look.knight) { drawKnightDown(r, look, false); return c; }     // 重甲騎士（V0.9.5）
    if (look && look.tall && look.head === 'headless') { drawRiderDown(r, look, false); return c; }      // 無頭騎士（V0.11）
    if (look && look.tall && look.head === 'succubus') { drawLilimDown(r, look, false); return c; }      // 魅魔（V0.12）
    if (look && look.tall && look.head === 'marksman') { drawMarksmanDown(r, look, false); return c; }      // 魔彈射手（V0.16）
    if (look && look.tall && look.head === 'yulefiend') { drawYuleDown(r, look, false); return c; }      // 聖誕魔人（V0.21）
    if (look && look.tall && look.head === 'maestro') { drawMaestroDown(r, look, false); return c; }      // 樂團指揮（V0.47）
    if (look && look.tall && look.head === 'phantom') { drawPhantomDown(r, look, false); return c; }
    if (look && look.tall && look.head === 'lindworm') { drawWyrmDown(r, look, false); return c; }      // 林德蠕龍（V0.63）
    if (look && look.tall && look.head === 'rose') { drawRoseDown(r, look, false); return c; }      // 快樂玫瑰（V0.62）
    if (look && look.tall && look.head === 'coif' && PA.Coif) { drawCoifDown(c, look, false); return c; }      // 傷害控制（V0.71）
    if (look && look.tall && look.head === 'ruyi' && PA.Ruyi) { drawRuyiDown(c, look, false); return c; }      // 如意（V0.68）
    if (look && look.tall && look.head === 'imperial' && PA.Imperial) { drawImperialDown(c, look, false); return c; }      // 禁軍（V0.67）
    if (look && look.tall && look.head === 'lunar') { drawLunarDown(r, look, false); return c; }      // 月面騎士（V0.66）
    if (look && look.tall && look.head === 'hound') { drawHoundDown(r, look, false); return c; }      // 獵犬（V0.64）
    if (look && look.tall && look.head === 'banshee') { drawBansheeDown(r, look, false); return c; }      // 女妖（V0.51）      // 魅影（V0.43）
    if (look && look.tall && look.head === 'fortuna') { drawFortunaDown(r, look, false); return c; }      // 福爾圖娜（V0.33）
    if (look && look.tall && look.head === 'miko') { drawMikoDown(r, look, false); return c; }      // 巫女（V0.27）
    if (look && look.tall && look.head === 'skinwalker') { drawSkinwalkerDown(r, look, false); return c; }      // 皮行者（V0.17）
    if (look && look.tall && look.head === 'serpent') { drawSerpentDown(r, look, false); return c; }
    if (look && look.tall) { drawWolfDown(r, look, lc, false); return c; }      // 高個子角色（V0.9.2）
    r(1, 3, 18, 8, PAL.outline); r(3, 2, 12, 10, PAL.outline); r(12, 1, 8, 12, PAL.outline);
    var b0 = (look && look.coat) || col[0], b1 = (look && look.coat) ? css(shade(look.coat, 0.55)) : col[1];
    r(2, 4, 5, 2, '#26222c'); r(2, 8, 5, 2, '#26222c');           // 腿（併攏）
    r(7, 3, 7, 8, b1); r(7, 3, 7, 3, b0);                         // 身體
    if (look && look.cape) { var ln2 = look.lining || '#7a0f1c'; r(3, 2, 9, 10, b1); r(3, 2, 9, 3, b0); r(3, 10, 5, 2, ln2); r(13, 4, 1, 6, ln2); }
    r(15, 4, 4, 6, lc.hair); r(17, 5, 2, 4, skin);   // 頭
    if (look && look.head === 'slick') r(16, 5, 3, 4, skin);
    if (look && look.head === 'antler') { r(15, 4, 4, 6, b1); r(15, 4, 4, 2, css(shade(look.coat || col[0], 1.32))); r(15, 0, 3, 1, look.hair || '#d8d0bc'); r(15, 13, 3, 1, look.hair || '#d8d0bc'); }
    if (look && look.head === 'crown') {                          // 巫妖：長袍蓋住腿，骷髏頭、王冠、眼窩裡的火還亮著
      r(2, 3, 11, 8, b1); r(2, 3, 11, 3, b0); r(2, 10, 4, 1, look.lining || '#1c1236');
      r(15, 4, 4, 6, lc.skin); r(17, 5, 1, 1, look.accent || '#5dffc4'); r(17, 8, 1, 1, look.accent || '#5dffc4'); r(14, 4, 1, 6, look.hair || '#b9923a');
    }
    if (look && look.head === 'rot') { r(15, 4, 2, 6, lc.hair); r(17, 5, 1, 1, look.accent || '#e8e070'); r(17, 8, 1, 1, look.accent || '#e8e070'); }   // 喪屍（V0.9）
    if (look && look.head === 'beak') { r(15, 4, 4, 6, lc.hair); r(18, 6, 2, 2, lc.skin); r(17, 5, 1, 1, look.accent || '#d4dccb'); r(17, 8, 1, 1, look.accent || '#d4dccb'); }
    if (look && look.head === 'regal') {                          // 血宴君王（V0.9.4）：披風蓋住全身，銀髮、紅眼、王冠還在頭上
      r(1, 2, 12, 10, b1); r(1, 2, 12, 3, b0); r(1, 11, 5, 1, look.lining || '#b0102a'); r(12, 3, 1, 8, look.trim || '#d9a441');
      r(14, 4, 5, 6, lc.hair); r(17, 5, 2, 4, lc.skin); r(18, 5, 1, 1, look.accent || '#ff2a3c'); r(18, 8, 1, 1, look.accent || '#ff2a3c'); r(14, 3, 1, 8, look.accent || '#ff2a3c');
    }
    r(13, 2, 4, 2, skin); r(13, 10, 4, 2, skin);                  // 兩隻手護著頭
    r(13, 2, 1, 2, b0); r(13, 10, 1, 2, b1);
    return c;
  }

  // ------------------------------------------------------------------ 武器（朝右，pivot 是握把）
  function pix(rows, pal) {
    var w = 0; rows.forEach(function (r) { if (r.length > w) w = r.length; });
    var c = mk(w, rows.length), g = ctxOf(c);
    rows.forEach(function (row, y) { for (var x = 0; x < row.length; x++) { var ch = row[x]; if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } } });
    return c;
  }
  var WP = {
    o: '#14121c', h: '#3a2a1e', w: '#b98a52', W: '#dcae6e', g: '#3c3f4c', G: '#5a5e70', s: '#aab4c4', S: '#eef2f8', b: '#7a5232', m: '#2a2c36', y: '#d9a441', r: '#b5472f', B: '#34507a', D: '#1e2a44', L: '#6a8ab8', V: '#9fd0e8',
    // V0.2 新增
    X: '#a01426', R: '#d96a4a', K: '#5c6b3c', k: '#3f4a2a', n: '#6f8a4a', c: '#58b8f0', C: '#2f7aa8', e: '#cfd6e0', E: '#8e97a6', t: '#e8e4d8', p: '#8c643a',
    // V0.7.1（吸血鬼）：Z 鮮紅的血、z 發亮的猩紅、q 淡粉紅的反光
    Z: '#e5484d', z: '#ff2a3c', q: '#ffd0d6',
    // V0.9（喪屍）：A 灰綠的腐肉、a 暗的那一面、j 感染者灰白的皮、J 暗的那一面
    A: '#7f9a6a', a: '#556a48', j: '#a7a89a', J: '#6e6f64',
    // V0.8（巫妖）：v 青綠的靈火（卷軸上的符文）
    v: '#1fd69a',
    // 食腐者之王：x 黑杖、i 黑杖的反光、Q 灰綠的魂火、u 魂火的芯、l 魂火暗的那一面；食腐者的爪：f 骨白、F 暗的那一面
    x: '#121917', i: '#3c4a43', Q: '#aebfae', u: '#eef0e4', l: '#5f7868', f: '#d8d2bd', F: '#7d7667',
    // V0.9.2（狼之時刻）：M 紫色的袖口
    M: '#8a5cc8'
  };
  function buildWeapons() {
    var list = [
      { img: pix(['......oooooo.', 'ooooooWWWWWWo', 'ohhwwwwwwwwWo', 'ooooooWWWWWWo', '......oooooo.'], WP), px: 2, py: 2, hold: 3, len: 12 },                       // 0 球棍
      { img: pix(['ooooooooooooooooo', 'ohhyoSSSSSSSSSSSo', 'oooo.ossssssssoo.', '.....ooooooooo...'], WP), px: 2, py: 1, hold: 3, len: 16 },               // 1 武士刀
      { img: pix(['oooooooo', 'ohyoSSSo', 'oooooooo'], WP), px: 1, py: 1, hold: 4, len: 7 },                                                                  // 2 匕首
      { img: pix(['....oooooooo.', 'oooooSSSSSSSo', 'ohhyoSSSSSSSo', 'oooo.osssssoo', '.....ooooooo.'], WP), px: 2, py: 2, hold: 3, len: 12 },                // 3 砍刀
      { img: pix(['.ooo.', 'oDDDo', 'oBLDo', 'oBLDo', 'oBVDo', 'oBVDo', 'oBVDo', 'oBLDo', 'oBLDo', 'oBLDo', 'oBDDo', 'oDDDo', '.ooo.'], WP), px: 2, py: 6, hold: 6, len: 3 }, // 4 防暴盾
      { img: pix(['oooooo.', 'ogGGGGo', 'oggooo.', 'ooo....'], WP), px: 1, py: 1, hold: 5, len: 6 },                                                          // 5 手槍
      { img: pix(['...oooooooooooo', 'oooogGGGGGGGGGo', 'obbbgggmoooooo.', 'ooooooomo......', '......ooo......'], WP), px: 5, py: 1, hold: 3, len: 10 },    // 6 步槍
      { img: pix(['......oooo..........', 'ooooooGGGGoooooooooo', 'obbbgGGGGGGGGGGGGGGo', 'obboogoooooooooooooo', 'ooo.ooo.............'], WP), px: 5, py: 2, hold: 3, len: 15 }, // 7 狙擊步槍
      { img: pix(['oooooooooooooo', 'obbbgGGGGGGGGo', 'obbogwwwoooooo', 'ooo.ooooo.....'], WP), px: 4, py: 1, hold: 3, len: 10 },                                 // 8 霰彈槍
      { img: pix(['.........ooooo', '.........oGGGo', 'oooooooooosGGo', 'ohhwwwwwwwsGGo', 'oooooooooosGGo', '.........ogggo', '.........ooooo'], WP), px: 2, py: 3, hold: 3, len: 13 }, // 9 碎顱猛擊的大鎚
      // 10 拳頭：一雙紅色拳套（左右手各一，握在身體前方）
      { img: pix(['.oooo.', 'otrRRo', 'otrrRo', 'otrrRo', '.oooo.', '......', '......', '......', '.oooo.', 'otrRRo', 'otrrRo', 'otrrRo', '.oooo.'], WP), px: 1, py: 6, hold: 5, len: 5 },
      // 11 消防斧：紅色斧頭偏在握柄的一側，刃口是亮鋼
      { img: pix(['..........ooooo.', '..........oSSSSo', '..........osssso', '..........orrRro', 'ooooooooooorrRro', 'oyhwwwwwwwwrrRro', 'ooooooooooorrroo', '..........ooooo.'], WP), px: 2, py: 5, hold: 3, len: 14 },
      // 12 鐵鎚：短柄、對稱的黑鐵鎚頭
      { img: pix(['.......ooooo', '.......oGGgo', 'oooooooosGgo', 'ohhywwwwsGgo', 'oooooooosGgo', '.......oGGgo', '.......ooooo'], WP), px: 2, py: 3, hold: 3, len: 10 },
      // 13 長柄武器：長木桿、紅纓、槍頭
      { img: pix(['.....................oooooo.', 'oooooooooooooooooooooorSSSoo', 'owwhwwwwwwwwwwwwwwwwwyrsSSSo', 'oooooooooooooooooooooorSSSoo', '.....................oooooo.'], WP), px: 6, py: 2, hold: 3, len: 22 },
      // 14 衝鋒槍：短槍身、鐵絲槍托、直彈匣
      { img: pix(['...ooooooooo', 'oooogGGGGGGo', 'ommggggmooo.', 'ooooo.omo...', '......omo...', '......ooo...'], WP), px: 4, py: 1, hold: 3, len: 8 },
      // 15 輕機槍：長槍管、橄欖綠彈箱、槍口附近的腳架
      { img: pix(['.....ooooo...........', 'oooooGGGGGooooooooooo', 'obbbgGGGGGGGGGGGGGGGo', 'obbognnnKooooooomoooo', 'ooo.onKKKo.....omo...', '....oooooo.....ooo...'], WP), px: 5, py: 2, hold: 3, len: 15 },
      // 16 左輪：亮鋼槍管、鼓起的彈巢、木握把
      { img: pix(['...ooo....', 'oooGGGoooo', 'obsGGGssSo', 'obboGooooo', 'obo.ooo...', 'ooo.......'], WP), px: 1, py: 2, hold: 5, len: 8 }
    ];
    list[17] = list[18] = list[19] = list[10];                    // 連打／痛扁／衝刺都是空手技能
    list[23] = list[24] = list[10];                               // 全員——處刑！、炎龍貫拳也是空手
    list[25] = list[2];                                           // 抽筋剝皮用匕首
    // 28 利刃（測試用角色的長刀）：比武士刀長，暗紅色的刀柄纏帶；29 黑霧沒有自己的圖
    list[28] = { img: pix(['ooooooooooooooooooooo', 'oXXmoSSSSSSSSSSSSSSSo', 'oooo.osssssssssssoo.', '.....oooooooooooo...'], WP), px: 2, py: 1, hold: 3, len: 20 };
    list[29] = list[28];
    // 31 利爪（吸血鬼的專屬武器）：蒼白的手，三根帶血的長爪
    list[31] = { img: pix(['....ooooo.', '.oootSSXXo', 'otttoooo..', 'ottttSSXXo', 'otttoooo..', '.oootSSXXo', '....ooooo.'], WP), px: 1, py: 3, hold: 4, len: 8 };
    list[30] = list[31];
    // 35 夜宴（吸血鬼的第 2 把武器，V0.7.1）：一隻盛滿血的銀色高腳杯，杯口朝前；血流從杯口噴出去
    list[35] = { img: pix(['......ooooo.', '.....oSSssso', 'oo..osZZZZXo', 'oeEEEsZZqZXo', 'oo..osZZZZXo', '.....oSSssso', '......ooooo.'], WP), px: 2, py: 3, hold: 4, len: 10 };
    // 32 戟與盾（溫迪戈的專屬武器）：黑鐵長桿、暗紅纏帶，前端一片斧刃、一根長刺，背面一個倒鉤。握在右手；
    //    另一手的大盾是 .shield（從上面看是一長條：黑鐵盾面、亮邊、中間一道暗紅的橫紋、兩顆鉚釘），由 render.js 分開畫
    list[32] = {
      img: pix([
        '.............................oooooo....',
        '............................oSSSSSso...',
        '............................oSssssggo..',
        'ooooooooooooooooooooooooooooosssggooooo',
        'omGmmGmmmmmmmmmmmmmmmmmmmXXXGgggggsSSSSo',
        'oooooooooooooooooooooooooooooggggoooooo',
        '............................oGggo......',
        '.............................ooo.......'
      ], WP), px: 10, py: 4, hold: 3, len: 29,
      shield: { img: pix(['.oooo.', 'omGGSo', 'omGGSo', 'omGGso', 'omGyso', 'omGGso', 'omGGSo', 'oXXXXo', 'oXXXXo', 'omGGSo', 'omGGso', 'omGyso', 'omGGso', 'omGGSo', 'omGGSo', '.oooo.'], WP), px: 2, py: 8 }
    };
    list[26] = list[7];                                           // 瞄準眉心用狙擊步槍
    list[36] = list[31];                                          // 流血（猩紅之爪造成的，事件代號）沒有自己的圖：用利爪
    // 37 卷軸（巫妖的專屬武器，V0.8）：一卷攤開的舊羊皮紙，兩頭是深色的木軸，紙上幾行發亮的符文。不握在手上，漂浮在身邊（render.js 另外畫）
    list[37] = { img: pix(['.oooooooooo.', 'ohhhhhhhhhho', 'oWWWWWWWWWWo', 'oWvWvvWvWWWo', 'oWWWWWWWWWWo', 'oWvvWvWvvWWo', 'oWWWWWWWWWWo', 'oWvWvvWWvWWo', 'oWWWWWWWWWWo', 'ohhhhhhhhhho', '.oooooooooo.'], WP), px: 6, py: 5, hold: 7, len: 6 };
    list[38] = list[37];                                          // 咒印（事件代號）沒有自己的圖：用卷軸
    // 42 硬血長矛（吸血鬼的第 3 把武器，V0.8.1「杯中滿溢」才解鎖）：凝固的血結成的長矛，暗紅的矛身一節一節，前端一片發亮的猩紅矛頭
    list[42] = { img: pix([
      '.......................oo.....',
      '......................oZzo....',
      'ooooooooooooooooooooooXZzzooo.',
      'oXqXXZXXXXZXXXXZXXXXXXZzqqzzzo',
      'ooooooooooooooooooooooXZzzooo.',
      '......................oZzo....',
      '.......................oo.....'
    ], WP), px: 6, py: 3, hold: 3, len: 24 };
    list[43] = list[31];                                          // 開幕（R 的終結技，事件代號）沒有自己的圖：用利爪
    list[44] = list[35];                                          // 血液擴散（事件代號）沒有自己的圖：用夜宴
    // 45 撕咬（普通喪屍，V0.9）：一隻灰綠的爛手，指頭往前張開，指尖沾血
    list[45] = { img: pix(['....oooo..', '..ooAAaXo.', 'oooAAAoo..', 'oaAAAAAaXo', 'oooAAAoo..', '..ooAAaXo.', '....oooo..'], WP), px: 1, py: 3, hold: 3, len: 8 };
    // 46 抓撓（特殊感染者，V0.9）：灰白的手，又長又尖的指甲
    list[46] = { img: pix(['....ooooo.', '.oooJjSSo.', 'ojjjoooo..', 'oJjjjjSSXo', 'ojjjoooo..', '.oooJjSSo.', '....ooooo.'], WP), px: 1, py: 3, hold: 3, len: 8 };
    // 47 法術（食腐者之王）：一根扭曲的黑杖（一節一節扭著），杖頂彎成一個鉤，裡面一團往上竄的灰綠色魂火。拿在手上的樣子畫在 64×64 的角色圖裡，這張只給武器欄、圖鑑和擊殺訊息用
    list[47] = { img: pix([
      '...............oooooo....',
      '..............oxxixxo....',
      'ooooooooooooooxiooolQo...',
      'oixxixxoxxixxxxolQQuuQlQ.',
      'oxxoxxixxixxoxxolQuuuQQ.l',
      'ooooooooooooooxiooolQQo..',
      '..............oxxixo.....',
      '...............oooo......'
    ], WP), px: 3, py: 4, hold: 3, len: 21, glow: [19, 4] };
    // 48 食腐者的爪（V0.9.1）：近黑的手，三根骨白的鉤爪，爪尖發暗
    list[48] = { img: pix(['....oooo..', '..ooxxfFo.', 'oooxxxoo..', 'oixxxxffFo', 'oooxxxoo..', '..ooxxfFo.', '....oooo..'], WP), px: 1, py: 3, hold: 3, len: 8 };
    // 49 拳腳（狼之時刻，V0.9.2）：一雙黑色的拳頭、紫色的袖口。出拳和踢腿畫在角色圖裡（武器的 body），這張圖只給武器欄和擊殺訊息用
    list[49] = { img: pix(['.oooo.', 'oMxiio', 'oMxxio', 'oMxxxo', '.oooo.', '......', '......', '......', '.oooo.', 'oMxiio', 'oMxxio', 'oMxxxo', '.oooo.'], WP), px: 1, py: 6, hold: 5, len: 5 };
    // 50 君主之刃（血宴君王，V0.9.4）：血凝成的長劍。黑握柄、金護手，劍身中間一道發亮的血槽，上緣是一顆一顆凝結的血晶
    list[50] = { img: pix([
      '.....o.....o......o.....o....',
      '....oyo.ooozoooooozooooozoo..',
      'ooooyyoozZZzZZZZZZzZZZZZzZZzo',
      'oxioyyoqzzzzqzzzzzzzqzzzzzzqo',
      'ooooyyooXXXXXXXXXXXXXXXXXXXzo',
      '....oyo..ooooooooooooooooooo.',
      '.....o.......................'
    ], WP), px: 2, py: 3, hold: 9, len: 26 };
    // 51 凝血矛（血宴君王，V0.9.4）：一支凝血的長矛，矛身一節一節的暗紅，矛尖又長又亮
    list[51] = { img: pix([
      '.....................oo....',
      'oooooooooooooooooooooozqo..',
      'oXZXXZXXZXXZXXZXXZXXZzzzqqo',
      'oooooooooooooooooooooozqo..',
      '.....................oo....'
    ], WP), px: 9, py: 2, hold: 7, len: 18 };
    list[52] = list[51];                                          // 環列儀仗的硬血長槍（事件代號）沒有自己的圖：用凝血矛
    list[53] = list[54] = list[55] = list[50];                    // 不墜王座、夜翼君臨、血之冊封（事件代號）：用君主之刃
    // 巨錘（品牌經理，V0.9.5；代號照武器 id 找）：發金光的長柄、黑底金條的雙頭錘。揮擊畫在角色圖裡（武器的 body），這張圖只給武器欄和擊殺訊息用
    // 荊棘大劍（杜拉罕，V0.11；代號照武器 id 找）：揮擊畫在角色圖裡（武器的 body），武器欄和擊殺訊息用圖示 'weapon:thornblade'；這裡放一張後備的圖（武士刀）
    var WIX = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index : {};
    if (WIX.thornblade >= 0) list[WIX.thornblade] = list[1];
    if (WIX.char_skill_mount >= 0) list[WIX.char_skill_mount] = list[1];
    // 魅魔（V0.12；代號照武器 id 找）。惡魔尾鞭：揮擊畫在角色圖裡（武器的 body），武器欄和擊殺訊息用圖示 'weapon:tailwhip'，這裡放一張後備的圖（一條尾端是愛心的尾巴）。
    // 暴食的渴望：一張長滿利齒的暗紫色巨口（朝右張開）。不是拿在手上的東西；武器欄和擊殺訊息用圖示 'weapon:gluttony'
    var LW = { o: '#14121c', d: '#2a1238', P: '#74389f', p: '#b668e8', w: '#eef2f8', f: '#ff6fb5', F: '#c2337a', R: '#8e1f33', r: '#c62b47' };
    if (WIX.tailwhip >= 0) list[WIX.tailwhip] = { img: pix(['.........ooooo..', '..oooooooofFffo.', '.orrRrrRrrfffwfo', '..oooooooofFffo.', '.........ooooo..'], LW), px: 2, py: 2, hold: 3, len: 14 };
    if (WIX.gluttony >= 0) list[WIX.gluttony] = { img: pix([
      '..ooooooo..',
      '.odPPPPPwo.',
      'odPPpPwPwwo',
      'odPPkkkwkko',
      'odPkkFFkkk.',
      'odPkFffFkk.',
      'odPkkFFkkk.',
      'odPPkkkwkko',
      'odPPpPwPwwo',
      '.odPPPPPwo.',
      '..ooooooo..'
    ], LW), px: 3, py: 5, hold: 8, len: 8 };
    // 魔彈（魔彈射手，V0.16；代號照武器 id 找）：獵槍畫在角色圖裡（武器的 body），武器欄和擊殺訊息用圖示 'weapon:magicbullet'；這裡放一張後備的圖（一發魔彈）
    if (WIX.magicbullet >= 0) list[WIX.magicbullet] = { img: pix(['.oooooooo...', 'oAaaqqqqWoo.', 'oDAaaqqWWWwo', 'oAaaqqqqWoo.', '.oooooooo...'], { o: '#14121c', D: '#0c1534', A: '#1b3a96', a: '#3f6bff', q: '#94b8ff', W: '#f2f7ff', w: '#ffffff' }), px: 2, py: 2, hold: 3, len: 11 };
    // 樺樹枝（聖誕魔人，V0.21）：畫在角色圖裡（武器的 body），武器欄和擊殺訊息用圖示 'weapon:birch'；這裡放一張後備的圖
    if (WIX.birch >= 0) list[WIX.birch] = { img: pix(['........o..', '.ooooootto.', 'orrtttttTto', '.ooooootto.', '........o..'], { o: '#14121c', r: '#a3212b', t: '#c9bd9c', T: '#8a6a4c' }), px: 2, py: 2, hold: 3, len: 10 };
    if (WIX.gohei >= 0) list[WIX.gohei] = { img: pix(['......wW.wW.', '.ooooowwWww.', 'orbbbbbrwWwW', '.oooooWwwWw.', '......wW.wW.'], { o: '#14121c', r: '#c8202f', b: '#b98a52', w: '#f6efe2', W: '#d8d0cc' }), px: 2, py: 2, hold: 3, len: 11 };      // 御幣（V0.27）：畫在角色圖裡，這張是後備
    if (WIX.goldthread >= 0) list[WIX.goldthread] = list[WIX.covenant] = { img: pix(['.......yy...', 'oooo.yy..yy.', 'owGyy......y', 'oooo........'], { o: '#14121c', w: '#f6f4ef', G: '#b98a2a', y: '#f0c24a' }), px: 2, py: 2, hold: 3, len: 11 };      // 絲線、盟約（V0.33）：手上沒有拿東西，這張只有圖鑑在用
    if (WIX.cane >= 0) [WIX.cane].concat((PA.WEAPONS[WIX.cane].fickle || []).map(function (id) { return WIX[id]; })).forEach(function (wi) { list[wi] = { img: pix(['.........oo.', 'ooooooooowwo', 'oTTTTTTTTGwo', 'ooooooooommo', '.........oo.'], { o: '#14121c', T: '#6a4c46', G: '#aab4c4', w: '#eef0f7', m: '#7d8496' }), px: 2, py: 2, hold: 3, len: 11 }; });      // 變幻莫測（V0.43）：手上的武器由 masque.js 畫，這張是後備
    if (WIX.autocannon >= 0) list[WIX.autocannon] = { img: pix(['............', '.GGGG.......', 'oGggGooooooo', 'oGggGkkkkkko', 'oGggGooooooo', '.GGGG.......'], { o: '#14121c', G: '#5e626d', g: '#4b4e57', k: '#1a1b20' }), px: 2, py: 3, hold: 3, len: 11 };      // 35mm 自動砲（V0.64）：架在砲塔上，由 kennel.js 畫，這張是後備
    if (WIX.lightmissile >= 0) list[WIX.lightmissile] = { img: pix(['............', 'oooooooooo..', 'oGwGwGwGwko.', 'oGGGGGGGGko.', 'oooooooooo..'], { o: '#14121c', G: '#4b4e57', w: '#e6e9ef', k: '#1a1b20' }), px: 2, py: 2, hold: 3, len: 10 };      // 輕型飛彈（V0.64）
    if (WIX.bloomtail >= 0) list[WIX.bloomtail] = { img: pix(['.w..w..w..w.', 'oooooooooooo', 'onnNnnNnnNno', 'oooooooooooo', '..w..w..w...'], { o: '#14121c', n: '#5fae4c', N: '#3d7a36', w: '#f4f7ea' }), px: 2, py: 2, hold: 3, len: 11 };      // 花尾（V0.62）：動作畫在角色圖裡，這張是後備
    // 消防斧、匕首（V0.71）：動作畫在角色圖裡，這兩張是後備（頭像、擊殺訊息）
    if (WIX.redaxe >= 0) list[WIX.redaxe] = { img: pix(['.........ss.', '........sSSw', 'orrrrrrrrSSw', '.ooooooosSSw', '........s.sw'], { o: '#14121c', r: '#c8312b', s: '#7b8496', S: '#b9c2d0', w: '#ffffff' }), px: 2, py: 2, hold: 3, len: 11 };
    if (WIX.secknife >= 0) list[WIX.secknife] = { img: pix(['.kssss..', 'kkSSSSSw', '.kssss..'], { k: '#2a2c36', s: '#7b8496', S: '#b9c2d0', w: '#ffffff' }), px: 1, py: 1, hold: 4, len: 7 };
    if (WIX.dragonmace >= 0) list[WIX.dragonmace] = { img: pix(['..o.........', '.omooooooooo', 'okmGwGGwGGwo', '.omooooooooo', '..o.........'], { o: '#14121c', k: '#2a2d36', m: '#6b7385', G: '#7b8496', w: '#dfe3ea' }), px: 2, py: 2, hold: 3, len: 11 };      // 重盾與鐧（V0.67）：動作畫在角色圖裡，這張是後備
    if (WIX.moonblade >= 0) list[WIX.moonblade] = { img: pix(['..o.........', '.omoooooooo.', 'okmGGGGGGGwo', '.omoooooooo.', '..o.........'], { o: '#14121c', k: '#2a2d36', m: '#6b7385', G: '#9aa3b5', w: '#eef2f8' }), px: 2, py: 2, hold: 3, len: 11 };      // 月長石劍盾（V0.66）：動作畫在角色圖裡，這張是後備
    if (WIX.wyrmclaw >= 0) list[WIX.wyrmclaw] = list[WIX.venombreath] = { img: pix(['..........ww', 'oooooooooowo', 'onnNnnNnnwwo', 'oooooooooowo', '..........ww'], { o: '#14121c', n: '#6b8f52', N: '#3f5a3a', w: '#e6dfc4' }), px: 2, py: 2, hold: 3, len: 11 };      // 前爪與尾掃、毒液吐息（V0.63）：動作畫在角色圖裡，這張是後備
    if (WIX.dirge >= 0) list[WIX.dirge] = { img: pix(['............', 'oooooooooooo', 'okwkwwkwkwko', 'oooooooooooo'], { o: '#14121c', k: '#1a1622', w: '#b3a9d2' }), px: 2, py: 2, hold: 3, len: 11 };      // 咒言（V0.51）：從面紗下飄出來，手上沒有東西，這張是後備
    if (WIX.baton >= 0) list[WIX.baton] = { img: pix(['............', 'oooooooooooo', 'occwwwwwwwwo', 'oooooooooooo'], { o: '#14121c', c: '#b08c6c', w: '#ffffff' }), px: 2, py: 2, hold: 3, len: 11 };      // 指揮棒（V0.47）：畫在角色圖裡，這張是後備
    if (WIX.lighthammer >= 0) list[WIX.lighthammer] = { img: pix(['........wwww', 'oooooooowyyw', 'oyyyyyyywyyw', 'oooooooowyyw', '........wwww'], { o: '#14121c', w: '#fff6d8', y: '#d9a83a' }), px: 2, py: 2, hold: 3, len: 11 };      // 光之巨錘（V0.36）：平常不顯現、揮的時候畫在 liturgy.js，這張只有圖鑑在用
    if (WIX.colossusblade >= 0) list[WIX.colossusblade] = { img: pix(['.........oooooooooooo.', 'oooooooooGGGGGGGGGGGwo', 'oTTTTTTooggggggggggwwo', 'oooooooooGGGGGGGGGGGwo', '.........oooooooooooo.'], { o: '#14121c', T: '#3c2b28', G: '#8d93a4', g: '#33353f', w: '#ffffff' }), px: 3, py: 2, hold: 3, len: 20 };      // 大劍（V0.45）：手上的由 quartet.js 畫，這張是後備
    if (WIX.titansword >= 0) list[WIX.titansword] = { img: pix(['........oooooooooooooooooo.', 'oooooooowGGGGGGGGGGGGGGGGwo', 'oTTTTTooGrrrrrrrrrrrrrGGGwo', 'oooooooowGGGGGGGGGGGGGGGGwo', '........oooooooooooooooooo.'], { o: '#14121c', T: '#3c2b28', G: '#8d93a4', r: '#33353f', w: '#ffffff' }), px: 3, py: 2, hold: 3, len: 24 };      // 巨劍（V0.50）：後備
    if (WIX.shide >= 0) list[WIX.shide] = { img: pix(['.www...', '..WWW..', '...www.', '..WWW..'], { w: '#ffffff', W: '#d8d0cc' }), px: 3, py: 2, hold: 0, len: 6 };
    // 骨爪（皮行者，V0.17）：畫在角色圖裡（武器的 body），武器欄和擊殺訊息用圖示 'weapon:boneclaw'；這裡放一張後備的圖
    if (WIX.boneclaw >= 0) list[WIX.boneclaw] = { img: pix(['..oooooooo.', '.oRwwwwwwwo', 'oRRoooooooo', 'oRRwwwwwwwo', 'oRRoooooooo', '.oRwwwwwwwo', '..oooooooo.'], { o: '#14121c', R: '#7a2f2c', w: '#e8dcc0' }), px: 2, py: 3, hold: 3, len: 10 };
    // 踹、巨尾（環繞世界之蛇，V0.19）：動作畫在角色圖裡，武器欄和擊殺訊息用圖示；這裡放後備的圖（一隻長靴、一截尾巴尖）
    if (WIX.stomp >= 0) list[WIX.stomp] = { img: pix(['oooooooo...', 'oTNNNNNNoo.', 'oTNNNNNNNNo', 'oTNNnnnnnno', 'ooooooooooo'], { o: '#14121c', N: '#23427e', n: '#16203f', T: '#3fb8a8' }), px: 2, py: 2, hold: 3, len: 10 };
    if (WIX.worldtail >= 0) list[WIX.worldtail] = { img: pix(['oooooo.......', 'oNNNNNooo....', 'oTtTtTtTNoo..', 'otTtTtTtTtNoo', 'oTtTtTttooo..', 'oooooooo.....'], { o: '#14121c', N: '#23427e', T: '#2bab98', t: '#62dcbf' }), px: 2, py: 3, hold: 3, len: 12 };
    var maulW = PA.weaponConfig && PA.weaponConfig.index ? PA.weaponConfig.index.maul : -1;
    if (maulW >= 0) list[maulW] = { img: pix([
      '................ooooo..',
      '................oxxxo..',
      '................oxyxo..',
      'oooooooooooooooooxxxoo.',
      'oyyyyyyyyyyyyyyyyyyyyyo',
      'oooooooooooooooooxxxoo.',
      '................oxyxo..',
      '................oxxxo..',
      '................ooooo..'
    ], WP), px: 2, py: 4, hold: 3, len: 22 };
    // 20 / 21 / 22 手上的破片／閃光／煙霧彈
    list[20] = { img: pix(['.oooo.', 'onnKyo', 'onKnKo', 'onnKko', '.oooo.'], WP), px: 2, py: 2, hold: 6, len: 4 };
    list[21] = { img: pix(['.oooo.', 'oecCeo', 'oecCEo', 'oecCEo', '.oooo.'], WP), px: 2, py: 2, hold: 6, len: 4 };
    list[22] = { img: pix(['.oooo.', 'oGnGGo', 'oGnGgo', 'oGnggo', '.oooo.'], WP), px: 2, py: 2, hold: 6, len: 4 };
    return list;
  }

  // 武器被角色技能強化時的樣子（索引 = 武器索引；沒有的就照原本的畫）。V0.7.1：31 猩紅之爪——整隻爪子染成發亮的猩紅
  function buildWeaponsAlt() {
    var out = [];
    out[31] = { img: pix(['....ooooo.', '.ooozzzZZo', 'oZZZoooo..', 'oZZZZqzZZo', 'oZZZoooo..', '.ooozzzZZo', '....ooooo.'], WP), px: 1, py: 3, hold: 4, len: 8 };
    return out;
  }

  // 飛行中的投擲物（5×5，索引 = code：1 破片、2 閃光、3 煙霧）
  function buildGrenades() {
    var out = [];
    out[1] = pix(['.ooo.', 'onnyo', 'onKno', 'oKnko', '.ooo.'], WP);
    out[2] = pix(['.ooo.', 'oecEo', 'oecEo', 'oecEo', '.ooo.'], WP);
    out[3] = pix(['.ooo.', 'oGngo', 'oGngo', 'oGngo', '.ooo.'], WP);
    out[0] = out[1];
    return out;
  }

  // ------------------------------------------------------------------ 介面圖示（12×12）
  var IP = {
    o: '#14121c', w: '#eef2f8', b: '#d8d2c0', B: '#a39c8a', r: '#e5484d', R: '#9d2a33', y: '#f2c037', Y: '#a97f1c', c: '#3fd2c8', C: '#218a84',
    g: '#5a5e70', G: '#aab4c4', k: '#2a2c36', n: '#6f8a4a', N: '#465a30', O: '#f08a3c', p: '#b668e8', P: '#74389f', u: '#3e9be6', U: '#235f9c',
    s: '#e9b98c', S: '#c98d5e', t: '#9c8a62', T: '#6a5c42', e: '#4cc76a', m: '#7d8496',
    // 食腐者之王：h 灰綠、i 魂火的芯、j 暗灰綠、l 近黑的墨綠
    h: '#aebfae', i: '#eef0e4', j: '#5f7868', l: '#28362f',
    // V0.12（魅魔）：f 粉紅、F 玫紅、d 暗紫（巨口、深淵）、v 墨綠、V 亮一點的綠
    f: '#ff6fb5', F: '#c2337a', d: '#2a1238', v: '#1f6b4a', V: '#46b07e',
    // V0.16（魔彈射手）：a 藍、A 深藍、D 近黑的藍、q 淺藍、W 火的芯
    a: '#3f6bff', A: '#1b3a96', D: '#0c1534', q: '#94b8ff', W: '#f2f7ff',
    // V0.66（月面騎士）：L 月長石的乳白、M 月光、K 深灰的輕甲
    L: '#dfe6ee', M: '#bcd8ff', K: '#3b3f4a'
  };
  var ICON_ROWS = {
    // ---- 技能 ----
    'skill:barrage': ['......ooooo.', '.OOO.osssSSo', '..OO.osssSSo', '.OOO.ooooooo', '...ooooo....', 'OO.osssSSo..', '.O.osssSSo..', 'OO.ooooooo..', '......ooooo.', '.OOO.osssSSo', '..OO.osssSSo', '......ooooo.'],
    'skill:pound': ['....ooooo...', '...osssSSo..', '...osssSSo..', '...osssSSo..', '...orrrRRo..', '...ooooooo..', '.y...pp...y.', '..y.pppp.y..', 'y..pppppp..y', '.oooooooooo.', 'okkkkkkkkkko', 'oooooooooooo'],
    'skill:rush': ['............', '.oo...oo....', '.oco..oco...', '.occo.occo..', '..occo.occo.', '...occo.occo', '...occo.occo', '..occo.occo.', '.occo.occo..', '.oco..oco...', '.oo...oo....', '............'],
    // ---- V0.3：跟著武器走的技能 ----
    'skill:execute': ['.....oo.....', '....orro....', '....orro....', '.ooorrrrooo.', '..orrrrrro..', '...orrrro...', '....orro....', '.yy..oo..yy.', 'y..yyyyyy..y', 'y.yy....yy.y', '.yy.yyyy.yy.', '...yyyyyy...'],
    'skill:dragon': ['..O.........', '.OyO..oooo..', '.OyyOosssSo.', 'OyywyosssSo.', 'OywwyosssSo.', 'OyywyorrrRo.', '.OyyOooooo..', '.OyO.O......', '..O.OyO.....', '....OyyO....', '.....OO.....', '............'],
    'skill:flay': ['.........oo.', '........owwo', '.......owwGo', '......owwGo.', '.....owwGo..', '..o.owwGo...', '.oyoowGo....', '..oyyoo.....', '.oTTyo..r...', 'oTTo.o.rr...', 'oTo....rr...', '.o......r...'],
    'skill:headshot': ['.....rr.....', '...rrrrrr...', '..rr.rr.rr..', '.rr..rr..rr.', '.r...oo...r.', 'rrrrowworrrr', 'rrrrowworrrr', '.r...oo...r.', '.rr..rr..rr.', '..rr.rr.rr..', '...rrrrrr...', '.....rr.....'],
    // ---- V0.4：角色專屬技能。角色資料沒有自己畫 icon 時，照技能種類（kind）用這四個 ----
    'ckind:dash': ['............', '..cc...cc...', '...cc...cc..', '....cc...cc.', '.....cc...cc', 'cccc..cc...c', 'cccc..cc...c', '.....cc...cc', '....cc...cc.', '...cc...cc..', '..cc...cc...', '............'],
    'ckind:heal': ['............', '....oooo....', '....oeeo....', '....oeeo....', '.ooooeeoooo.', '.oeeeeeeeeo.', '.oeeeeeeeeo.', '.ooooeeoooo.', '....oeeo....', '....oeeo....', '....oooo....', '............'],
    'ckind:buff': ['.....yy.....', '....yyyy....', '...yyyyyy...', '..yyyyyyyy..', '.yyyyyyyyyy.', '....yyyy....', '....yyyy....', '....yyyy....', '....YYYY....', '............', '..yy.yy.yy..', '............'],
    'ckind:bloodnight': ['....RRRR....', '..RRrrrrRR..', '.RrrrRRrrrR.', '.RrRRkkRRrR.', 'RrrRkkkkRrrR', 'RrRkkwwkkRrR', 'RrRkkwwkkRrR', 'RrrRkkkkRrrR', '.RrRRkkRRrR.', '.RrrrRRrrrR.', '..RRrrrrRR..', '....RRRR....'],
    // ---- V0.5：角色被動（血之歡喜）：一滴血 ----
    'passive:bloodfeast': ['.....rr.....', '.....rr.....', '....rrrr....', '....rwrr....', '...rrwrrr...', '...rwrrrR...', '..rrwrrrRR..', '..rrrrrrRR..', '..rrrrrRRR..', '..RrrrRRRR..', '...RRRRRR...', '....RRRR....'],
    // ---- V0.5.4：角色的飛行（紅翼蝠王）：一隻張開紅色翅膀的蝙蝠 ----
    'cfly:bat': ['............', 'R..........R', 'Rr...kk...rR', 'RrR.kkkk.RrR', 'RrrRkwkwRrrR', 'RrrrkkkkrrrR', '.RrrRkkRrrR.', '.R.R.kk.R.R.', '.....kk.....', '....k..k....', '............', '............'],
// ---- V0.6：溫迪戈。投擲（毀滅之戟）、被動「不屈」（一面盾）、被動「食人巫術」（一張咬下去的嘴）
    'ckind:hurl': ['.........ww.', '........wwGw', '..c....wGGw.', '.c.c..wGgw..', '..c..oGgo...', '....oGgo.c..', '...oGgo.c.c.', '..oGgo...c..', '.oGgo.......', 'oGgo...c....', 'ogo...c.c...', '.o.....c....'],
    'passive:resist': ['............', '.oooooooooo.', '.oGGGGGGGgo.', '.oGwGGGGggo.', '.oGGGooGggo.', '.oGGoRRoggo.', '.oGGoRRoggo.', '.oGGGooGggo.', '..oGGGGggo..', '...oGGggo...', '....oggo....', '.....oo.....'],
    'passive:devour': ['............', '.RRRRRRRRRR.', 'RrrrrrrrrrrR', 'RwrwrwrwrwrR', 'RwrwrwrwrwrR', 'RkkkkkkkkkkR', 'RkkkRRkkkkkR', 'RkkRrrRkkkkR', 'RwkwkwkwkwkR', 'RwrwrwrwrwrR', '.RrrrrrrrrR.', '..RRRRRRRR..'],
    // ---- V0.7.2：被動「無止境的飢餓」：長著鹿角的頭骨，紅眼，牙上滴血 ----
    'passive:hunger': ['G.G......G.G', '.GG......GG.', '..G.oooo.G..', '...oGGGGo...', '..oGGGGGGo..', '..oGrGGrGo..', '..oGrGGrGo..', '..oGGooGGo..', '...oGGGGo...', '...owRwRo...', '....rRrR....', '.....r..r...'],
    // ---- V0.8：巫妖。被動「古老巫術」（一個發亮的咒印）、被動「陰影」（一道黑影、兩點靈火的眼睛）、換技能組（兩本疊著的書）
    'passive:curse': ['....cccc....', '..cc....cc..', '.c...cc...c.', '.c..c..c..c.', 'c..c.ww.c..c', 'c.c.wccw.c.c', 'c.c.wccw.c.c', 'c..c.ww.c..c', '.c..c..c..c.', '.c...cc...c.', '..cc....cc..', '....cccc....'],
    'passive:shade': ['....PPPP....', '...PkkkkP...', '..PkkkkkkP..', '..PkckkckP..', '..PkkkkkkP..', '.PPkkkkkkPP.', 'PkkkkkkkkkkP', 'PkkkkkkkkkkP', 'PkkkkkkkkkkP', '.PkkPkkPkkP.', '.PkP.PP.PkP.', '..P......P..'],
    'cset:0': ['............', '.oooooooooo.', '.occccccccCo', '.ocwwwwwwcCo', '.ocwccccwcCo', '.ocwwwwwwcCo', '.ocwccccwcCo', '.ocwwwwwwcCo', '.occccccccCo', '.oCCCCCCCCCo', '.oooooooooo.', '............'],
    'cset:1': ['............', '.oooooooooo.', '.oppppppppPo', '.opwwwwwwpPo', '.opwppppwpPo', '.opwwwwwwpPo', '.opwppppwpPo', '.opwwwwwwpPo', '.oppppppppPo', '.oPPPPPPPPPo', '.oooooooooo.', '............'],
    'ckind:blink': ['..pppp......', '.p....p.....', 'p..ww..p....', 'p.w..w.p....', 'p..ww..pcc..', '.p....pc..c.', '..ppppc.ww.c', '......c.ww.c', '......c....c', '.......c..c.', '........cc..', '............'],
    'ckind:blast': ['.O...OO...O.', '..O.OyyO.O..', '...OyyyyO...', '.OOyywwyyOO.', 'OyyywwwwyyyO', 'OyywwwwwwyyO', 'OyyywwwwyyyO', '.OOyywwyyOO.', '...OyyyyO...', '..O.OyyO.O..', '.O...OO...O.', '............'],
    // ---- 食腐者之王。被動「枯朽法術」（一片枯掉的葉子，灰屑往下掉）、被動「血肉回收」（一縷縷魂絲流進一隻攤開的骨手，中間一顆小骷髏）
    'passive:wither': ['.......jh...', '......jhhj..', '.....jlhhj..', '....jhlhhj..', '...jhllhj...', '..jhlhhj....', '..jlhhj.....', '.jljjj......', '.ll....h....', 'l....h...j..', '...j....h...', '.h...h......'],
    'passive:reclaim': ['h....j....h.', '.h..j....h..', '..h.h.bb.h.j', 'j..h.bbbbj.h', 'h.j.hkbkbh..', '.h..jbbbb.h.', '..j..bkb.h..', 'b..h.h..h.b.', 'bb..h.hh.bb.', '.bb.bbbbbbb.', '..bbbbbbbb..', '...bbbbbb...'],
    // ---- V0.9.2：狼之時刻。被動「狼之時刻」（一面被兩道紫色爪痕劃開的盾）、被動「熱身完畢」（一團金色的火，裡面一顆心）、恐嚇（狼頭張嘴）、暗黑強襲（一道黑影劃過）
    'passive:pierce': ['.oooooooooo.', '.oGGGGpGGgo.', '.oGGGpPGggo.', '.oGGpPGGpgo.', '.oGpPGGpPgo.', '.opPGGpPGgo.', '.oPGGpPGggo.', '.oGGpPGgggo.', '..opPGggo...', '...oPggo....', '....ogo.....', '.....o......'],
    'passive:rally': ['.....y......', '....yy......', '....yyy..y..', '...yyOyy.y..', '..yyOOOyyy..', '..yOOrOOyy..', '.yyOrrrOOyy.', '.yOOrwrrOOy.', '.yOrrrrrrOy.', '.yyOrrrrOyy.', '..yyOOOOyy..', '...yyyyyy...'],
    'ckind:intimidate': ['..m......m..', '.mkm....mkm.', '.mkkmmmmkkm.', 'mkkkkkkkkkkm', 'mkykkkkkkykm', 'mkkkkkkkkkkm', '.mkkkkkkkkm.', '.mwkwkkwkwm.', '..mRRRRRRm..', '..mwRRRRwm..', '...mmmmmm...', '............'],
    'ckind:assault': ['kk........pp', 'kkk......ppP', '.kkk....ppP.', '..kkk..ppP..', '...kkkppP...', '....kPPP....', '....pPPk....', '...ppP.kk...', '..ppP...kk..', '.ppP.....kk.', 'ppP.......kk', 'pP.........k'],
    'weapon:brawl': ['............', '...oooooo...', '..okkkkkgo..', '.okkgkkkkgo.', '.okkkkkkkgo.', '.okkkkkkggo.', '.ookkkkgggo.', '.okookkggo..', '..oooooooo..', '..oppppPyo..', '..oppppPPo..', '..oooooooo..'],
    // ---- V0.9.4：血宴君王。被動「滿斟」（滿出來的高腳杯）、「不墜王座」（王冠下一顆不碎的心）、「血稅」（落進金盤的血滴）、
    //      「暴君的脈搏」（一道心跳）、「血之冊封」（王冠下的一滴血）；強化版的飛行（張開的大紅翼、頭上有王冠）；兩套技能組（高腳杯、王冠）
    'passive:overflow': ['..r......r..', '.rRr.rr.rRr.', '.yyyyyyyyyy.', '.yrrrrrrrry.', '.yrrwrrrrry.', '..yrrrrrry..', '...yrrrry...', '....yyyy....', '.....yy.....', '.....yy.....', '...yyyyyy...', '..YYYYYYYY..'],
    'passive:undying': ['.y..y..y..y.', '.yyyyyyyyyy.', '..yyyyyyyy..', '............', '..rr....rr..', '.rrrr..rrrr.', '.rrwrrrrrrr.', '.rrrrrrrrrR.', '..rrrrrrRR..', '...rrrrRR...', '....rrRR....', '.....RR.....'],
    'passive:harvest': ['.....r......', '....rrr.....', '....rwr.....', '.....r...r..', '..r.....rrr.', '.rrr....rwr.', '.rwr.....r..', '..r.........', '.yyyyyyyyyy.', '.yYYYYYYYYy.', '..yyyyyyyy..', '............'],
    'passive:fury': ['............', '............', '.....r......', '.....r......', '....rrr.....', '....r.r...r.', 'rrr.r.r..rrr', '..r.r.r.rr..', '..rrr.r.r...', '......rrr...', '.......r....', '............'],
    'passive:investiture': ['.y...yy...y.', '.yy.yyyy.yy.', '.yyyyyyyyyy.', '.yrYYrrYYry.', '.yyyyyyyyyy.', '............', '.....rr.....', '....rrrr....', '....rwrr....', '...rrrrrR...', '...rrrrRR...', '....RRRR....'],
    'cfly:wing': ['R..........R', 'RR........RR', 'RrR..yy..RrR', 'RrrR.yy.RrrR', 'RrrrRkkRrrrR', 'RrrrrkkrrrrR', '.RrrRkkRrrR.', '.R.R.kk.R.R.', '....rkkr....', '...r.kk.r...', '.....rr.....', '............'],
    'cset:sovereign:0': ['............', '.yyyyyyyyyy.', '.yrrrrrrrry.', '.yrrwrrrrry.', '..yrrrrrry..', '...yrrrry...', '....yyyy....', '.....yy.....', '.....yy.....', '....yyyy....', '..yyyyyyyy..', '............'],
    'cset:sovereign:1': ['............', '.y...yy...y.', '.y...yy...y.', '.yy.yyyy.yy.', '.yyyyyyyyyy.', '.yryyrryyry.', '.yyyyyyyyyy.', '.YYYYYYYYYY.', '............', '..r..rr..r..', '.r..r..r..r.', '............'],
    // ---- V0.9.5（品牌經理）：兩個被動、四種技能的預設圖示、巨錘 ----
    'passive:domain': ['....yyyy....', '..yy....yy..', '.y..yyyy..y.', '.y.y....y.y.', 'y.y..ww..y.y', 'y.y.wyyw.y.y', 'y.y.wyyw.y.y', 'y.y..ww..y.y', '.y.y....y.y.', '.y..yyyy..y.', '..yy....yy..', '....yyyy....'],
    'passive:oath': ['.ooo.ooo.ooo', '.oyo.oyo.oyo', '.oyo.oyo.oyo', '.oyo.oyo.oyo', '.oYo.oyo.oYo', '.oYo.oyo.oYo', '..o..oyo..o.', '.....oyo....', '.....oYo....', '.....oYo....', '......o.....', '............'],
    // ---- V0.10.1（品牌經理追加的）：被動「約定之錘」（裂開的錘頭）、「保存神域的宣告」（圓頂下立著的錘）；三種技能的預設圖示；兩套技能組（揮落的錘、圓頂）----
    'passive:relic': ['oooooooooooo', 'okkkywykkkko', 'okyykwyyykko', 'okkkkywkkkko', 'okyyykwyyyko', 'oooooywooooo', '....oyyo....', '....oyyo....', '....oyyo....', '....oyyo....', '....oyyo....', '.....oo.....'],
    'passive:laststand': ['....wwww....', '..ww....ww..', '.w..kyyk..w.', 'w...kyyk...w', 'w....yy....w', 'w....yy....w', 'w.r..yy....w', 'w.rr.yy....w', '.w.r.yy...w.', 'YyyyyYYyyyyY', '.Y.Y.YY.Y.Y.', '............'],
    'ckind:revelation': ['.....kk.....', '....kyyk....', '....kyyk....', '.....yy.....', '.....yy.....', '.....yy.....', '..y..yy..y..', '.y...YY...y.', 'y..yyyyyy..y', 'y.y......y.y', '.y.yyyyyy.y.', '..yy....yy..'],
    'ckind:vow': ['...yyyyyy...', '..y......y..', '.y..kyyk..y.', 'y...kyyk...y', 'y....yy....y', 'y....yy....y', 'y..w.yy.w..y', 'y....yy....y', '.y...yy...y.', '..y..YY..y..', '...yyyyyy...', '....Y..Y....'],
    'ckind:proclaim': ['....yyyy....', '..yy....yy..', '.y..kyyk..y.', 'y...kyyk...y', 'y....yy....y', 'y.y..yy..y.y', 'y....yy....y', 'y..y.yy.y..y', '.y...YY...y.', 'YyyyyYYyyyyY', '.Y.Y.YY.Y.Y.', '............'],
    'cset:brandmgr:0': ['............', '.oooooooo...', '.okkyykko...', '.okyyyyko.y.', '.okkyykko.y.', '.oooyyooo.Y.', '....yy......', '....yy..y...', '....yy..y...', '....yy..Y...', '..yyyyyy....', '.YYYYYYYY...'],
    'cset:brandmgr:1': ['....yyyy....', '..yyYYYYyy..', '.yY......Yy.', '.y..oooo..y.', 'yY..okko..Yy', 'y...oyyo...y', 'y....yy....y', 'y....yy....y', 'yY...yy...Yy', '.yyyyYYyyyy.', '.Y.Y.YY.Y.Y.', '............'],
    'ckind:verdict': ['..y...y...y.', '..y...y...y.', '..Y.y.Y.y.Y.', '....y...y...', '.y..Y...Y.y.', '.y........y.', '.Y..yyyy..Y.', '..yy....yy..', '.y..wwww..y.', '.y.w....w.y.', '..yy....yy..', '....yyyy....'],
    'ckind:impale': ['.....yy.....', '.....yy.....', '....kyyk....', '...kkyykk...', '...kkyykk...', '....kyyk....', '....kyyk....', '...k.yy.k...', '..k..yy..k..', '.....yy.....', '.yyyyyyyyyy.', 'YYYYYYYYYYYY'],
    'ckind:crusade': ['........yyyy', '.......ykkky', 'y.....yykkky', '.y...yy.yyyy', 'y...yy......', '.y.yy.......', '..yy....y...', '.yy....y.y..', 'yy....y.....', 'y....y.y....', '....y.......', '............'],
    'ckind:sever': ['.yyyyyy.....', '.ykkkky..y..', '.ykkkky..y..', '.yyyyyy..Y..', '...yy.......', '...yy...y...', '...yy...y...', '...yy...Y...', '.w.yy.w.....', '..wyyw..w...', 'yyYwwYyyyyyy', 'Y.Y..Y.Y..Y.'],
    'weapon:maul': ['oooooooooooo', 'okkkkyykkkko', 'okyykyykyyko', 'okkkkyykkkko', 'oooooyyooooo', '....oyyo....', '....oyyo....', '....oyyo....', '....oyyo....', '....oyyo....', '....oyyo....', '....oooo....'],
    // ---- 拳頭（武器欄用；武器圖本身只有兩顆小拳套，放進圖示看不清楚）----
    // ---- V0.11（杜拉罕）----
    'weapon:thornblade': ['.........ooo', '........oGwo', '..p....oGwo.', '......oGwo.p', '.p...oGwo...', '....oGwo.p..', '...oGwo.....', '.ooGwo..p...', 'okoooo......', '.oko........', 'oTo.........', 'oo..........'],
    'passive:rider': ['......u.....', '.....uu.oo..', '....ucuokko.', '...uucokkko.', '..ucuokkwko.', '..uuokkkkko.', '.ucokkkkkko.', '.uokkkkokko.', '..okkkko.oo.', '..okkko.....', '..okko......', '..ooo.......'],
    'passive:headless': ['.....u......', '....uu......', '....ucu.....', '...uucuu....', '...ucwcu....', '....ucu.....', '..oogGgoo...', '.okkgggkko..', 'okkkkkkkkko.', 'okGkkkkkGko.', 'okkkkkkkkko.', '.ooooooooo..'],
    'ckind:behead': ['.........ww.', '........wGw.', '..u....wGw..', '.u.u..wGw...', 'u...uwGw....', '.u..wGwu....', '..uwGw..u...', '..kGw....u..', '.kTk..u...u.', 'kTk....uuu..', '.k..........', '............'],
    'ckind:mount': ['............', '.....kk.....', '....kukk....', '...kuUukk...', '..kuUUuuuk..', '.kuUkkUuuuk.', '.kUk.kUUuuk.', '..k..kUUUuk.', '....kUUUUk..', '...kUkkUUk..', '...kk..kUk..', '........kk..'],
    // ---- V0.12（魅魔）：兩把武器、四個被動／狀態、六種技能的預設圖示（第一套粉紅玫紅；第二套傲慢暗金、暴怒猩紅、嫉妒墨綠）、兩套技能組 ----
    'weapon:tailwhip': ['............', '......ff.ff.', '.....fffffff', '.....fwfffff', '......fffff.', '.......fff..', '..rrr...f...', '.r...r.r....', '.r....r.....', '.r..........', '..r.........', '...rr.......'],
    'weapon:gluttony': ['..dddddddd..', '.dPPPPPPPPd.', 'dPwPwPwPwPPd', 'dPwPwPwPwPPd', 'dPkkkkkkkkPd', 'dPkkFFFFkkPd', 'dPkFffffFkPd', 'dPkkkkkkkkPd', 'dPwPwPwPwPPd', 'dPwPwPwPwPPd', '.dPPPPPPPPd.', '..dddddddd..'],
    'passive:craving': ['............', '.fff....fff.', 'fffff..fffff', 'fwffffffffff', 'fwfffkkfffff', 'ffffkkkkffff', '.fffkkkkfff.', '..fffkkfff..', '...ffkkff...', '....ffff....', '.....ff.....', '............'],
    'passive:noble': ['............', 'r....yy....r', 'rr...yy...rr', '.rr.yyyy.rr.', '.rr.yyyy.rr.', '.yyyyyyyyyy.', '.yfyypPyyfy.', '.yyyyyyyyyy.', '.YYYYYYYYYY.', '............', '..p..pp..p..', '............'],
    'passive:abject': ['............', '.RRR...RRR..', 'RRRRR.RRRRR.', 'RRRRkRRRRRR.', 'RRRkkRRRRRR.', '.RRRkRRRRR..', '..RRkkRRR...', '...RRkRR....', '....RRR..r..', '.....R...r..', '........rrr.', '.........r..'],
    'passive:charm': ['.....f.f....', '....fffff...', '.....fff....', '......f.....', '.ff.ff.ff.ff', 'fffffffwffff', 'fwfffffwffff', 'fffffffffff.', '.fff...fff..', '..f.....f...', '............', '............'],
    'ckind:kiss': ['............', '............', '..FF....FF..', '.FffF..FffF.', 'FffffFFffffF', 'FfwffffffffF', 'kFFFFkkFFFFk', 'FffffffffffF', '.FffffffffF.', '..FFffffFF..', '....FFFF....', '............'],
    'ckind:abyss': ['....pppp....', '..ppffffpp..', '.pffPPPPffp.', '.pfPPddPPfp.', 'pfPPddddPPfp', 'pfPddkkddPfp', 'pfPddkkddPfp', 'pfPPddddPPfp', '.pfPPddPPfp.', '.pffPPPPffp.', '..ppffffpp..', '....pppp....'],
    'ckind:haze': ['............', '...fff......', '..fffff.ff..', '.fffwfffffff', 'ffffffffffff', 'ffFFffffFFff', '.ffffffffff.', '..ff.fff.ff.', '............', '.f..f..f....', '..f...f..f..', '............'],
    'ckind:pride': ['.Y...YY...Y.', '.YY.YYYY.YY.', '.YYYYYYYYYY.', '.YyyyyyyyyY.', '............', '.....yy.....', '.....YY.....', '.....YY.....', '..Y..YY..Y..', '...Y.YY.Y...', '....YYYY....', '.....YY.....'],
    'ckind:wrath': ['...rrrrrr...', '..rrwrrrrr..', '..rrrrrrrr..', '..rRrRrRrr..', '..RRRRRRRR..', '............', 'rrrrrrrrrrrr', '..R..rr..R..', '.R..r..r..R.', 'R...r...r...', '...r.....r..', '............'],
    'ckind:envy': ['..v..v..v...', '..v..v..v.v.', '..v..v..v.v.', '..vV.vV.vVv.', 'v.vvVvvVvvv.', 'vVvvvvvvvvv.', '.vvvvkkvvvv.', '..vvkVwkvvV.', '..Vvvkkvvv..', '...Vvvvvv...', '....vvvV....', '....vvvV....'],
    'cset:succubus:0': ['............', '..fff..fff..', '.fffffffFff.', '.fwffffffFf.', '.fwffffffFf.', '.fffffffFFf.', '..fffffFFf..', '...ffffFf...', '....ffFf....', '.....ff.....', '............', '............'],
    'cset:succubus:1': ['.....yy.....', '.....yy.....', '.ff......rr.', '.ff..pp..rr.', '....pPPp....', '....pPPp....', 'uu...pp...vv', 'uu........vv', '............', '...OO..PP...', '...OO..PP...', '............'],
    // ---- V0.16（魔彈射手）：法陣裡的一發魔彈、契約（被貫穿的心）、藍黑色的火、三種技能的預設圖示 ----
    'weapon:magicbullet': ['....yyyy....', '..yyaaaayy..', '.yaa.yy.aay.', '.ya.yWWy.ay.', 'ya..yWWy..ay', 'ya.yWWWWy.ay', 'ya.yqWWqy.ay', 'ya.yYYYYy.ay', '.ya.yyyy.ay.', '.yaa....aay.', '..yyaaaayy..', '....yyyy....'],
    'passive:pact': ['............', '.aaa...aaa..', 'aqqaa.aaaaa.', 'aqaaaaaaaaa.', 'yyyyyyyyyyWW', 'YyyyyyyyyyWW', '.aaaaaaaaa..', '..aaaaaaa...', '...aaaaa....', '....aaa.....', '.....a......', '............'],
    'passive:hexfire': ['.....D......', '....DAD.....', '...DAaD..D..', '..DAaaD.DAD.', '..DaaaADDaD.', '.DAaqaaAaaD.', '.DaaqqaaaqD.', 'DAaqWqaaqaAD', 'DaaqWWqqqaAD', 'DAaqWWWqaaAD', '.DAaqWWqaAD.', '..DDDDDDDD..'],
    'ckind:seeker': ['yyy......yyy', 'y..........y', 'y...qaaa...y', '..aa....a...', '.a......a...', '.a..yy..q...', '.a.yWWy.W...', '..a.yy.WW...', '...aaaWW....', 'y..........y', 'y..........y', 'yyy......yyy'],
    'ckind:downpour': ['...yyyyyy...', '.yyaaaaaayy.', 'yaaqqqqqqaay', '.yyaaaaaayy.', '...yyyyyy...', '..W..W..W...', '..q.Wq..q.W.', '..a.qa..a.q.', '..A.a...A.a.', '....A.....A.', '.DADADADADA.', '..DADADADA..'],
    'ckind:seventh': ['.....yy.....', '....y..y....', '...y....y...', '...y.aa.y...', 'DAAAaaaaAAAD', 'AaaaqqqqaaaA', 'aqqWWWWWWWWW', 'AaaaqqqqaaaA', 'DAAAaaaaAAAD', '...y.aa.y...', '....y..y....', '.....yy.....'],
    // ---- V0.17（皮行者）：骨爪、剝下來的皮、縫在一起的兩張臉、假的腳步聲和槍聲、撕開的皮
    // V0.19（環繞世界之蛇）：踹、巨尾、兩個被動
    'weapon:stomp': ['...Aaaa.....', '...ACCC.....', '...Aaaa.....', '...Aaaa.....', '...Aaaa..w..', '...Aaaaa...w', '..AAaaaaaa..', '..Aaaaaaaa.w', '..DDDDDDDD..', '..w..w...w..', '.w.y..y.y...', '...y.y..y...'],
    'weapon:worldtail': ['......a.....', '.....aAc....', '....aAAcc...', '....aAcCc...', '...aAAccCc..', '...aAcCccc..', '...aAccCcC..', '..aAAcccCc..', '..aAcCcccC..', '.TtaAccCcTt.', 'Tt.T.tT.t.Tt', '..T..t...T..'],
    'passive:scales': ['............', '.cc..cc..cc.', 'ciCcciCcciCc', 'cCCcCCCcCCCc', '.CccCccCccC.', '..ciCcciCc..', '..cCCccCCc..', '..DCccCccD..', '....ciCc....', '....cCCc....', '.....CC.....', '............'],
    'passive:omen': ['....cccc....', '..ccCCCCcc..', '.cCC....CCc.', '.cC......Cc.', 'cC........Cc', 'cC...aa...Cc', 'cC...aa...Cc', 'cC........Cc', '.cC.....ccc.', '.cCC...cyccc', '..ccCC.ccccr', '....ccc.cc..'],
    // ---- V0.21（聖誕魔人）：樺樹枝、恐怖至極、禮物、煙囪、驚喜禮物、聖誕驚魂夜、鑽煙囪
    // ---- V0.27（巫女）：御幣、紙垂、荒魂之火、三個被動、六招、兩套技能組
    // ---- V0.36（神父）：光之巨錘、不受動搖、Close
    // ---- V0.43（魅影）：短杖、九種武器、三個被動、滑步、三個技能
    // ---- V0.47（樂團指揮）：指揮棒、三個樂章、指揮台、從頭再奏
    'weapon:baton': ['.........w..', '........w..w', '.......w..w.', '......w..w..', '.....w..w..w', '....w..w..w.', '...w....w...', '..w....w....', '.ow.........', 'oTo.........', 'oTo.........', '.o..........'],
    'weapon:cane': ['.........ww.', '........wGGw', '........wGGm', '.......oomm.', '......oTo...', '.....oTo....', '....oTo.....', '...oTo......', '..oTo.......', '.oTo........', '.mo.........', 'm...........'],
    'weapon:phaxe': ['......ww....', '.....wGGw...', '....wGGGGw..', '...wGGGmGG..', '..wGGGm.oTo.', '..wGGm.oTo..', '...wm.oTo...', '.....oTo....', '....oTo.....', '...oTo......', '..oTo.......', '..oo........'],
    'weapon:phawl': ['..........w.', '.........ww.', '........wG..', '.......wG...', '......wG....', '.....wG.....', '..m.wG......', '...mG.......', '..okm.......', '.okkom......', '.oko........', '..o.........'],
    'weapon:phsword': ['..........ww', '.........wGw', '........wGw.', '.......wGw..', '......wGw...', '.....wGw....', '.m..wGw.....', '.mmwGw......', '..mmw.......', '..kmm.......', '.k..mm......', 'G...........'],
    'weapon:phgun': ['............', '............', '.....wwwwwww', '....GGGGGGGw', '..mTmmmmmmm.', '..TTTToo....', '.TTTT.......', '.TTo........', 'oTTo........', 'oTT.........', '.oo.........', '............'],
    'weapon:phhammer': ['......wwww..', '.....wGGGGw.', '.....GGGGGm.', '....GGGGmm..', '....mGGmTo..', '.....mmoTo..', '......oTo...', '.....oTo....', '....oTo.....', '...oTo......', '..oTo.......', '..oo........'],
    'weapon:phgreat': ['.........www', '........wGrG', '.......wGrGm', '......wGrGm.', '.....wGrGm..', '....wGrGm...', '.m.wGrGm....', '.mmGrGm.....', '..mmGm......', '..kmmm......', '.k...mm.....', 'r...........'],
    'weapon:phlance': ['.........www', '........wGGw', '........GGw.', '.......kGw..', '......kr....', '.....k......', '....k.......', '...k........', '..k.........', '.k..........', 'k...........', '............'],
    'weapon:phwhip': ['....rrrr....', '..rrRRRRrr..', '.rR......Rr.', '.r........r.', '.r...rr...r.', '.rr..r.r..r.', '..rrrr..r.r.', '.......r.rr.', '..oo..rr....', '.oTTorr.....', 'oTTo........', '.oo.........'],
    'weapon:phscythe': ['...wwwww....', '..wGGGGGwoo.', '.wGGmm.Gwko.', '.wGm....oko.', 'wGm.....oko.', 'wm......oko.', 'w......oko..', '.......oko..', '......oko...', '......oko...', '.....oko....', '.....oo.....'],
    // ---- V0.45（歌利亞）：大劍、撞牆、被動、兩個技能
    'weapon:colossusblade': ['.........www', '........wGGw', '.......wGGGw', '......wGGGw.', '.....wGGGw..', '....wGGGw...', '...wGGGw....', '.g.wGGw.....', '..ggww......', '..kgg.......', '.kk..g......', 'k...........'],
    'weapon:titansword': ['........wwww', '.......wGrGw', '......wGrGGw', '.....wGrGGw.', '....wGrGGw..', '...wGrGGw...', '.g.GrGGw....', '.ggrGGw.....', '..gggw......', '..kggg......', '.kk..gg.....', 'kk..........'],      // V0.50
    // ---- V0.64（獵犬）：兩把武器、車毀彈出、三個被動、全速、三個技能
    'weapon:autocannon': ['............', '............', '.GGGGG......', 'GGgggGG.....', 'GgggggGkkkkk', 'GgggggGwwwwk', 'GgggggGkkkkk', 'GGgggGG.....', '.GGGGG......', '............', '.y.y.y......', '............'],
    'weapon:lightmissile': ['.........r..', '........rrw.', '.......wwwr.', '......wwww..', '.g...wwww...', '.gg.wwww....', '..gwwww.....', '..gggw......', '.y.gg.......', 'yOy.gg......', '.y....g.....', '............'],
    'weapon:hound_wreck': ['...y....O...', '.O...yy.....', '....yOOy..y.', '..yOOOOOOy..', '.kkkkkkkkkk.', 'kggggkkggggk', 'kgGGgkkgGGgk', 'kggggggggggk', '.kkkkkkkkkk.', '.k.k.kk.k.k.', '............', '............'],
    'weapon:shellfire': ['.....O......', '....OO...O..', '.O..OyO.OO..', '.OO.OyyOyO..', '.OyOyyyyyO..', 'kOyyywyyyOk.', 'kOyywwwyyOk.', 'kOyywwwyyOk.', '.kOyywyyOk..', '..kkOOOkk...', '....kkk.....', '............'],      // V0.64.2
    'passive:vehicle': ['............', '.kkkkkkkkkk.', 'kgkgkgkgkgkk', '.GGGGGGGGGG.', '.GgggGGGggG.', '.GgggGwGggGe', '.GgggGGGggGe', '.GGGGGGGGGG.', 'kgkgkgkgkgkk', '.kkkkkkkkkk.', '............', '............'],
    'passive:frontArmor': ['............', '..wwwwwwww..', '.wGGGGGGGGw.', '.wGgggggGGw.', '.wGgGGGGgGw.', '.wGgGwwGgGw.', '.wGgGwwGgGw.', '..wGgGGgGw..', '..wGggggGw..', '...wGGGGw...', '....wwww....', '............'],
    // ---- V0.65（利刃）：三種傷害的代號、四個被動、非線性移動
    'weapon:realm': ['....r..r....', '..rkkkkkkr..', '.rkkkGkkkkr.', '.kkkkGkkkkk.', 'rkkkkGkkkkkr', 'kkkkkGkkkkkk', 'kkkkkGkkkkkk', 'rkkkkGkkkkkr', '.kkkGGGkkkk.', '.rkkkGkkkkr.', '..rkkkkkkr..', '....r..r....'],
    'weapon:paradigm': ['RRR......RRR', 'R..........R', '............', '..rrrrrrrr..', '..r......r..', '..r.kkkk.r..', '..r.kkkk.r..', '..r......r..', '..rrrrrrrr..', '............', 'R..........R', 'RRR......RRR'],
    'weapon:converge': ['............', '.kkk....kkk.', 'kGGGk..krrrk', 'kGGGk..krrrk', '.kkk....kkk.', '..k..r...k..', '...r..k.r...', '..k.r..k.k..', '............', 'GGGGGGrrrrrr', 'GGGGGGrrrrrr', '............'],
    'passive:realm': ['....r..r....', '..rkkkkkkr..', '.rkkkGkkkkr.', '.kkkkGkkkkk.', 'rkkkkGkkkkkr', 'kkkkkGkkkkkk', 'kkkkkGkkkkkk', 'rkkkkGkkkkkr', '.kkkGGGkkkk.', '.rkkkGkkkkr.', '..rkkkkkkr..', '....r..r....'],
    'passive:paradigm': ['RRR......RRR', 'R..........R', '............', '..rrrrrrrr..', '..r......r..', '..r.kkkk.r..', '..r.kkkk.r..', '..r......r..', '..rrrrrrrr..', '............', 'R..........R', 'RRR......RRR'],
    'passive:converge': ['............', '.kkk....kkk.', 'kGGGk..krrrk', 'kGGGk..krrrk', '.kkk....kkk.', '..k..r...k..', '...r..k.r...', '..k.r..k.k..', '............', 'GGGGGGrrrrrr', 'GGGGGGrrrrrr', '............'],
    'cfly:hop': ['............', '.kk.........', '.kk.........', 'kkkk....RR..', 'kkkk....RR..', '.kk....RRRR.', '.kk....RRRR.', '.kk.....RR..', 'k..k....RR..', 'k..k....RR..', '.......R..R.', '.......R..R.'],
    'passive:positronic': ['............', '...eeeeee...', '..e.e..e.e..', '.ee.eeee.ee.', '.e.ee..ee.e.', '.eee.ww.eee.', '.eee.ww.eee.', '.e.ee..ee.e.', '.ee.eeee.ee.', '..e.e..e.e..', '...eeeeee...', '............'],
    'cfly:boost': ['............', '.........ee.', '.......eeee.', '..y..eeeeee.', '.yOyeeeeeeee', 'yOOOeeeeeeee', '.yOyeeeeeeee', '..y..eeeeee.', '.......eeee.', '.........ee.', '............', '............'],
    'ckind:smokeshot': ['....GGww....', '..GGwwwwGG..', '.GwwwwwwwwG.', '.GwwGGwwwwG.', '..GGwwwwGG..', '....GwwG....', '.....gg.....', '....kggk....', '....kgek....', '....kggk....', '....kggk....', '....kkkk....'],
    'ckind:ramp': ['kkkkkkkkkkkk', 'kggggggggggk', 'kgkkkkkkkkgk', 'kgk......kgk', 'kgk..ee..kgk', 'kgk.eeee.kgk', 'kgk..ee..kgk', 'kgk..ee..kgk', 'kgkkkkkkkkgk', '.gGGGGGGGGg.', '..gGGGGGGg..', '...gggggg...'],
    'ckind:designate': ['.....ee.....', '.....ee.....', '...eeeeee...', '..ee....ee..', '..e..rr..e..', 'eee.rwwr.eee', 'eee.rwwr.eee', '..e..rr..e..', '..ee....ee..', '...eeeeee...', '.....ee.....', '.....ee.....'],
    // ---- V0.62（快樂玫瑰）：花尾、快感引爆、兩個被動
    'weapon:bloomtail': ['.........ww.', '......w.wnnw', '.....wnwnNw.', '..w...wnNw..', '.wnw.wnNw...', '..wnwnNw.w..', '...wnNwwnw..', '..wnNw..w...', '.wnNw.......', 'wnNw........', 'wNw.........', '.w..........'],
    'weapon:bliss_burst': ['.f...rr...f.', '..f.rffr.f..', '...rffffr...', '.rrfffwffrr.', 'rfffwwwwfffr', 'rffwwyywwffr', 'rffwwyywwffr', 'rfffwwwwfffr', '.rrfffwffrr.', '...rffffr...', '..f.rffr.f..', '.f...rr...f.'],
    'passive:supple': ['............', '...nnnn.....', '..nNNNNn....', '.nN....Nn...', '.nN.....Nn..', '..nN....Nn.w', '...nNN..Nnw.', '.....nNNnw..', '.GG...nnw...', 'GGGG..w.w...', '.GG..w...w..', '............'],
    'passive:thrill': ['............', '..rr....rr..', '.rffr..rffr.', 'rfwffrrffffr', 'rfwffffffffr', 'rffffffffffr', '.rffffffffr.', '..rffffffr..', '...rffffr...', '....rffr....', '.....rr.....', '............'],
    'ckind:thrust': ['..........ww', '.........wnw', '........wnnw', '.......wnNw.', '..w...wnNw..', '.wnw.wnNw...', '.wnNwnNw....', '..wnNNw.rr..', '...wNw.rffr.', '..wnNw..rfr.', '.wnNw....r..', '.ww.........'],
    'ckind:giggle': ['...rrrrrr...', '..rRrrrrRr..', '.rrrrrrrrrr.', 'rrkkrrrrkkrr', 'rrkwrryrkwrr', 'rrrrryyrrrrr', 'rrkrrrrrrkrr', '.rrkkkkkkrr.', '..rrkffkrr..', '...rrrrrr...', 'y....yy....y', '.y...yy...y.'],
    'ckind:pop': ['f..r....r..f', '..rfr..rfr..', '.r.ssssss.r.', '..ssssssss..', 'r.skksskks.r', '..skwsskws..', '..ssssssss..', 'r.ssrrrrss.r', '..sssrrsss..', '.r.ssssss.r.', '..rfr..rfr..', 'f..r....r..f'],
    'ckind:climax': ['.f...rr...f.', '..f.rffr.f..', '...rffffr...', '.rrfffwffrr.', 'rfffwwwwfffr', 'rffwwyywwffr', 'rffwwyywwffr', 'rfffwwwwfffr', '.rrfffwffrr.', '...rffffr...', '..f.rffr.f..', '.f...rr...f.'],
    // ---- V0.68（如意）：空手、高山流水、伯牙絕弦
    // ---- V0.71（傷害控制）：消防斧、匕首、老大哥的意志（一隻眼睛）、傷害控制（盾形裡一個紅十字）
    'weapon:redaxe': ['...oooo.....', '..oGGGGo....', '.owGGGGGo...', 'owGGGGGrr...', 'owGGGGrrr...', 'owGGGrrro...', '.owGrrro....', '..orrro.....', '..rrro......', '.rrro.......', 'rrro........', 'rro.........'],
    'weapon:secknife': ['..........ww', '.........wGw', '.ww.....wGw.', 'wGw....wGw..', '.wGw..kGw...', '..wGwkkw....', '...wkkk.....', '..kkkww.....', '.kk.kwGw....', 'kk...kwGw...', 'k.....kwGw..', '.......kkw..'],
    'passive:doctrine': ['............', '....wwww....', '..wwooooww..', '.wooqqqqoow.', 'wooqaaaaqoow', 'woqaaooaaqow', 'woqaaooaaqow', 'wooqaaaaqoow', '.wooqqqqoow.', '..wwooooww..', '....wwww....', '............'],
    'passive:triage': ['.oooooooooo.', 'owwwwwwwwwwo', 'owwwwrrwwwwo', 'owwwwrrwwwwo', 'owwrrrrrrwwo', 'owwrrrrrrwwo', 'owwwwrrwwwwo', '.owwwrrwwwo.', '.owwwwwwwwo.', '..owwwwwwo..', '...oowwoo...', '.....oo.....'],
    'weapon:openhand': ['.....ww.....', '...w.ww.w...', '...w.ww.w...', '...w.ww.w...', '.w.w.ww.w...', '.w.wwwwww...', '.wwwwwwww...', '..wwwwwww...', '...wwwwww...', '...wwwww....', '....wwww....', '............'],
    'passive:serene': ['.....ww.....', '....wwww....', '.w..wwww..w.', '...wwwwww...', '..wwwwwwww..', '............', 'L..LLL..LLLL', '.LL...LL....', '............', 'LLL..LLL..LL', '...LL...LL..', '............'],
    'passive:strings': ['w..w..w..w..', 'w..w..w..w..', 'w..w..w..w..', 'w..w..w...w.', 'w..w..w.....', 'w..w..w.w...', 'w..w..w..w..', 'w..w..w..w..', 'w..w..w..w..', 'w..w..w..w..', 'LLLLLLLLLLLL', 'LLLLLLLLLLLL'],
    // ---- V0.67（禁軍）：重盾與鐧、禁軍重甲
    'weapon:dragonmace': ['.ooooooo..w.', 'oKKKKKKKogGg', 'oKwKwKwKo.w.', 'oKKwwwKKogGg', 'oKwGwGwKo.w.', 'oKKwwwKKogGg', 'oKwKwKwKo.w.', 'oKKwKwKKogGg', '.oKKwKKo.kkk', '.oKKKKKo..k.', '..oKKKo...k.', '...ooo....G.'],
    'passive:warplate': ['..w......y..', '.y.w....w...', 'KKKKKKKKKKKK', 'KggggggggggK', 'KKKKKKKKKKKK', '.KggggggggK.', '.KKKKKKKKKK.', '..KggggggK..', '..KKKKKKKK..', '...KggggK...', '...KKKKKK...', '....rrrr....'],
    // V0.68.1：兩個被動、兩套技能組（盾、破開的鐧）
    'passive:seethe': ['.....r......', '....rr..r...', '...rrf.rr...', '..rrffrrr...', '.KrfwwffrrK.', '.KKrfwwfrKK.', 'KggKrffrKggK', 'KgggKrrKgggK', 'KggrKKKKrggK', '.KgrggggrgK.', '.KKgrggrgKK.', '...KKrrKK...'],
    'passive:reversal': ['..KKKKKKKK..', '.KggggggggK.', 'KggKggggKggK', 'KgKKKggKKKgK', 'KgrrKggKrrgK', 'KrfwrggrwfrK', 'KgrrKggKrrgK', '.KgKggggKgK.', '.KggKggKggK.', '..KggKKggK..', '...KggggK...', '....KKKK....'],
    'cset:imperial:0': ['............', '.KKKKKKKKKK.', '.KggggggggK.', '.KgKwggwKgK.', '.KggKKKKggK.', '.KgKwKKwKgK.', '.KggKKKKggK.', '.KgggKKgggK.', '..KgKwwKgK..', '..KggggggK..', '...KKggKK...', '.....KK.....'],
    'cset:imperial:1': ['r.........ww', '.r.......wgw', '..r.....wgw.', 'r..r...wgw..', '.r....wgw.r.', '.....wgw.r..', 'r.r.wgw.....', '...wgw...r..', '.kwgw..r..r.', '.kkw....r...', 'Gkkk.....r..', 'GG.........r'],
    // ---- V0.66（月面騎士）：月長石劍盾、精神穩定場（傷害的代號）、兩個被動、三個技能
    'weapon:moonblade': ['.........w..', '.mmmmmm..wG.', 'mKKKKKKm.wG.', 'mKKKKKKm.wG.', 'mKKwLKKm.wG.', 'mKKLLKKm.wG.', 'mKKKKKKm.wG.', 'mKKKKKKm.wG.', '.mKKKKm.gggg', '..mKKm...kk.', '...mm....kk.', '.........GG.'],
    'weapon:moonfield': ['....MMMM....', '..MM....MM..', '.M........M.', '.M........M.', 'M....qq....M', 'M...qLLq...M', 'M...qLLq...M', 'M....qq....M', '.M........M.', '.M........M.', '..MM....MM..', '....MMMM....'],
    'passive:moonstone': ['............', '....qqqq....', '...qLLLLq...', '..qLwwLLLq..', '.qLwwLLLLMq.', '.qLwLLLLMMq.', '.qLLLLLMMMq.', '.qLLLLMMMMq.', '..qLLMMMMq..', '...qMMMMq...', '....qqqq....', '............'],
    'passive:calmfield': ['...MMMMMM...', '.MM......MM.', '.M...ss...M.', 'M....ss....M', 'M...GGGG...M', 'M..GGLLGG..M', 'M..G.GG.G..M', 'M....GG....M', 'M...G..G...M', '.M..G..G..M.', '.MM......MM.', '...MMMMMM...'],
    'ckind:decon': ['w....ww....w', '.w...ww...w.', '..w......w..', '....qLLq....', 'ww.qLwwLq.ww', 'ww.qLwwLq.ww', '....qLLq....', '..w..mm..w..', '.w..mKKm..w.', 'w...mKKm...w', '.....mm.....', '.....GG.....'],
    'ckind:escalate': ['.........w..', '..ss....w..w', '..ss...w..w.', '.GGGG.w..w..', 'GGmmGG..w...', 'G.mmm.G.....', '..mmmk......', '..m..kk...w.', '.kk...kk.w..', '.k.....kw...', '.......w....', '..qq.qq.qq..'],
    'ckind:transfix': ['.....gg.....', '.....gk.....', '...M.gg.M...', '....Mkg.....', '.....gg..w..', 'mmmmmMMmmwwq', '.....gg..w..', '....Mgk.....', '...M.gg.M...', '.....kg.....', '.....gg.....', '.....gk.....'],
    // ---- V0.63（林德蠕龍）：前爪與尾掃、毒液吐息、中毒、三個被動（長身、類龍種、龍鱗）
    'weapon:wyrmclaw': ['.........b.b', '........bwbw', '..nn...bwbwb', '.nNNn.bwbwb.', 'nNNNNnbwbb..', 'nNNNNNbbbw..', '.nNNNNNbwb..', '..nNNNNnb...', '...nNNNn....', '....nNNn....', '.....nn.....', '............'],
    'weapon:venombreath': ['............', '.nnn........', 'nNNNn..e....', 'nNyNNne.e.e.', 'nNNNNneeVe.e', '.nNNkkVeeeVe', '.nNNkkVeeeVe', 'nNNNNneeVe.e', 'nNyNNne.e.e.', 'nNNNn..e....', '.nnn........', '............'],
    'weapon:venom': ['............', '.....e......', '....eVe.....', '....eVe.....', '...eVVVe....', '..eVVVVVe...', '.eVVkVkVVe..', '.eVVVVVVVe..', '.eVVkkkVVe..', '..eVVVVVe...', '...eeeee....', '............'],
    'passive:wyrm': ['............', '.....nnnn...', '....nNNNNn..', '...nNn..nNn.', '...nNn...nNn', '....nNnn.nNn', '.bb..nNNnNn.', 'bnnb..nnNn..', 'nyNnnnnNn...', 'nNNNNNNn....', '.nnnnnn.....', '............'],
    'passive:dragonkin': ['.b........b.', '.bb......bb.', '..bnnnnnnb..', '..nNNNNNNn..', '.nNyNNNNyNn.', '.nNNNNNNNNn.', '.nNNNnnNNNn.', '..nNNNNNNn..', '..nNkNNkNn..', '...nNNNNn...', '....nnnn....', '............'],
    'passive:dragonscale': ['............', '..nnn.nnn...', '.nNNNnNNNn..', '.nNwNnNNNn..', '..nNnnnNn...', '.nnnNNNnnn..', 'nNNNnNnNNNn.', 'nNwNnnnNNNn.', '.nNn.n.nNn..', '..n.nNn.n...', '.....n......', '............'],
    // ---- V0.51（女妖）：咒言、死蝶、兩個被動
    'weapon:dirge': ['............', '.GG.G..GG.G.', '.G.GG.GG.GG.', '..G.G..G..G.', '............', '...G.GG.G...', '...GG.G.GG..', '............', '......w...w.', '......wwUww.', '.......wUw..', '......w...w.'],
    'weapon:moth_burst': ['.R........R.', '.RR..rr..RR.', '..RRr..rRR..', '...RRrrRR...', '.r..RwwR..r.', 'r..rwwwwr..r', 'r..rwwwwr..r', '.r..RwwR..r.', '...RRrrRR...', '..RRr..rRR..', '.RR..rr..RR.', '.R........R.'],
    'passive:moths': ['ww..........', 'wUw.w.......', '.wUUw.......', '..wUUw......', '.wUwwUw.....', '.ww..ww.....', '......R....R', '......RR..RR', '.......RrrR.', '......RrRRrR', '......RR..RR', '............'],
    'passive:tears': ['.....w......', '.....U......', '....wUw.....', '....UUU.....', '...wUUUw....', '...UUUUU....', '..wUUwUUw...', '..UUUwUUU...', '..UUUUUUU.w.', '...UUUUU..U.', '....UUU..wUw', '..........U.'],
    'ckind:condole': ['.R........R.', 'RrR..RR..RrR', 'RrrRRrrRRrrR', '.RrrRrrRrrR.', '..RRRwwRRR..', '...RwwwwR...', '..RRRwwRRR..', '.RrrRrrRrrR.', 'RrrRRrrRRrrR', 'RrR..RR..RrR', '.R........R.', '............'],
    'ckind:lament': ['............', '.ww......ww.', 'wUUw.ww.wUUw', 'wUUUwUUwUUUw', '.wUUUwwUUUw.', '..wwUwwUww..', '...wUwwUw...', '..wUUwwUUw..', '..wUw..wUw..', '...w....w...', '............', '............'],
    'ckind:keening': ['....GGGG....', '...GmmmmG...', '..GmmmmmmG..', '..GmwmmwmG..', '..GmUmmUmG..', 'w.GmUmmUmG.w', '..GmUwwUmG..', 'w..GmwwmG..w', '.w..GwwG..w.', 'w.w..GG..w.w', '.w........w.', '..ww....ww..'],
    'cset:banshee:0': ['.wwwwwwwww..', '.wkkkkkkkw..', '.wwwwwwwww..', '.wkkkkkwww..', '.wwwwwwwww..', '.wkkkkkkkw..', '.wwwwwwwww..', '.wkkkwwUUw..', '.wwwwwwUUw..', '.wkkkkkwww..', '.wwwwwwwww..', '............'],
    'cset:banshee:1': ['..kkkkkkkkk.', '..kkkkkkkkk.', '..kkkGGGGGk.', '..kUUkkkkkk.', '..kUUkkGGGk.', '..kkkkkkkkk.', '..kGGGGGGGk.', '..kkkkkkkkk.', '..kkkGGGGGk.', '..kkkkkkkkk.', '..kGGGGGGGk.', '..kkkkkkkkk.'],      // V0.53：手稿的正面、背面（字是倒的）
    'passive:war': ['.....R......', '....RR..R...', '...RrR.RR...', '...RrrRrR...', '..RrwwrrR...', '..RrwwwrR.w.', '...RrwrR.wGw', '....RRR.wGw.', '..g....wGw..', '..gg..wGw...', '...ggwGw....', '..kkggg.....'],
    'weapon:towerfall': ['.....rr.....', '.....rr.....', '....rRRr....', '....r..r....', '...rRRRRr...', '...r....r...', '..rRRRRRRr..', '..r..ww..r..', '.r..wwww..r.', '.r...ww...r.', 'r....ww....r', 'r...w..w...r'],
    'weapon:fallenbody': ['.....ww.....', '.....ww.....', '...wwwwww...', '..w..ww..w..', '.....ww.....', '....w..w....', '............', '..r..rr..r..', '...r.rr.r...', '.rrrrrrrrrr.', '..r......r..', '.r........r.'],
    // V0.73（戰壕）：重機槍、迫擊炮、鐵絲網
    'weapon:heavymg': ['............', '............', '..k.........', '.ggkGGGGGGGg', 'gGGGgggggggg', 'gggggGGGGGGg', '..gykkk.....', '..yy.g.g....', '..yy.g..g...', '....g....g..', '...g......g.', '............'],
    'weapon:mortar': ['.....O......', '...O.yO.O...', '..OyywyyO...', '...OywwyO...', '..OywwyyO...', '....OyyO....', '....k..k....', '...kGGGGk...', '..kGggggGk..', '..kgggggkk..', '..kkkkkkkk..', '.k........k.'],
    'weapon:barbwire': ['............', '..G....G....', '.G.GG.G.GG..', 'G...GG...GG.', '.GG.GG.GG..G', '...G..G...G.', '..G....G....', '.G.GG.G.GG..', 'G...GG...GG.', '.GG.GG.GG..G', '...G..G...G.', '............'],
    'weapon:lasttrain': ['..cccccccc..', '.cwwwwwwwwc.', '.cwccwwccwc.', '.cwccwwccwc.', '.cwwwwwwwwc.', '.cccccccccc.', '.cyycccccyyc'.slice(0, 12), '.cyyccccyyc.', '.cccccccccc.', '..c.c..c.c..', '..cccccccc..', '.c........c.'],
    'weapon:chandelier': ['.....oo.....', '.....yy.....', '.w..w..w..w.', '.y..y..y..y.', 'yyyyyyyyyyyy', 'YYYYYYYYYYYY', '.c.c.cc.c.c.', '.w.c.ww.c.w.', '...YYYYYY...', '....c..c....', '....wccw....', '.....ww.....'],
    'weapon:shield_crash': ['..oooooooooo', '..oGGoGGGoGG', '..ooGooooooo', '..GoGGGoGGGo', 'r.oooGooGooo', 'rrGGooooGGGo', 'r.oooGooooGo', '..GGoGGoGGGo', '..ooooGooooo', '..oGGGoGGoGG', '..oooooooooo', '............'],
    'passive:plating': ['............', '.ooooooooo..', 'oGwGGGGGGgo.', 'oGGkGGGkGgo.', 'oGGGGGGGGgo.', 'ooooooooooo.', '.oGwGGGGGGgo', '.oGGkGGGkGgo', '.oGGGGGGGGgo', '.ooooooooooo', '..oggggggo..', '...oooooo...'],      // V0.47.1：一層疊一層的鐵片
    'passive:goliath': ['.oooooooooo.', '.oGGGGGGGGo.', '.oGwGGGGGGo.', '.oGGGGGGGGo.', '.ookkkkkkoo.', '.oGGGGGGGGo.', 'ooGGGggGGGoo', 'oGGGGggGGGGo', 'oGGGGggGGGGo', 'oGGGGggGGGGo', 'oggggggggggo', 'oooooooooooo'],
    'ckind:sortie': ['.........yy.', '........ywwy', '......y.ywwy', '.....y...yy.', '...y....y...', '..y.........', '.oo..oo.....', 'oGGooGGo....', 'oGGGGGGo....', 'oGggggGo....', '.oGGGGo.....', '..oooo......'],
    'ckind:champion': ['.....ww.....', '.....ww.....', '....wGGw....', '....wGGw....', '....wGGw....', '....wGGw....', '....wGGw....', '.rr.wGGw.rr.', '.rRRRRRRRRr.', '..r..GG..r..', '.....GG.....', '.....rr.....'],
    'passive:fickle': ['.....ww.....', '...wwGGww...', '..wG.rr.Gw..', '.wG.r..r.Gw.', '.w.....r..w.', 'wG....rr..Gw', 'wG...rr...Gw', '.w...r....w.', '.wG......Gw.', '..wG.rr.Gw..', '...wwGGww...', '.....ww.....'],
    'passive:mask': ['............', '.wwwwwr.....', 'wwwwwwr.r...', 'wwwwwr..r...', 'wkkwwwr.....', 'wwkkwr...r..', 'wwwwwwr.r...', 'wwwwwr......', '.wwwwwr.....', '.wwkkr......', '..www.r.....', '....w.......'],
    'passive:grace': ['yy...yy...yy', 'yyy.y..y.yyy', '.yyy.yy.yyy.', '..yyyyyyyy..', '....yyyy....', '...r.yy.y...', '....ryyr....', '...y.yy.r...', '....ryyr....', '.....yy.....', '.....yy.....', '.....yy.....'],
    'cfly:slide': ['............', '......GG....', 'kk...GwwG...', '..kkk.GG....', 'RR..kkkkk...', '..RRkkkkkk..', 'kk..kkkkkkk.', '..kkkk.kkk..', 'RR.kkk..kkk.', '..RkR....kkk', 'kkRR......mm', '............'],
    'ckind:unbind': ['............', 'GG........GG', '.GG......GG.', '..GG.rr.GG..', '...GGrrGG...', '....rwwr....', '....rwwr....', '...GGrrGG...', '..GG.rr.GG..', '.RR......RR.', 'RR........RR', '............'],
    'ckind:orbit': ['....rrrr....', '..rrRRRRrr..', '.rRR....RRr.', '.rR......RR.', 'rR...GG...R.', 'rR..GwwG..Rr', 'rR..GwwG..Rr', '.R...GG...Rr', '.RR......Rr.', '.rRR....RRr.', '..rrRRRRrr..', '....rrrr....'],
    'ckind:furioso': ['G....w....G.', '.G...w...G..', '..G..w..G...', '...G.w.G....', '....Gwr.....', 'wwwwwwwwwwww', '....rwG.....', '...G.w.r....', '..G..w..r...', '.G...w...r..', 'G....w....r.', '.....w......'],
    'weapon:lighthammer': ['.....wwwwww.', '....wyyyyyyw', '....wyywwyyw', '....wyyyyyyw', '.....wwwwww.', '......yy....', '.....yy.....', '....yy......', '...yy.......', '..yy........', '.yy.........', 'yy..........'],
    'passive:unshaken': ['....yyyy....', '..yywwwwyy..', '.yywwwwwwyy.', '.ywwwwwwwwy.', 'ywwwwoowwwwy', 'ywwwoooowwwy', 'ywwwoooowwwy', 'ywwwwoowwwwy', '.ywwwwwwwwy.', '.yywwwwwwyy.', '..yywwwwyy..', '....yyyy....'],
    'passive:close': ['.yyy.yyy.yyy', '..Y...Y...Y.', '..Y...Y...Y.', '..Y...Y...Y.', '..w...w...w.', '............', '.yyyyyyyyyy.', '.yw......wy.', '.y.ww..ww.y.', '.y...ww...y.', '.y.ww..ww.y.', '.yyyyyyyyyy.'],
    'passive:duty': ['....yyyy....', '..yy....yy..', '.y..yyyy..y.', '.y.yw..wy.y.', 'y.yw.ww.wy.y', 'y.y.wyyw.y.y', 'y.y.wyyw.y.y', 'y.yw.ww.wy.y', '.y.yw..wy.y.', '.y..yyyy..y.', '..yy....yy..', '....yyyy....'],
    'passive:admbook': ['.yyyyyyyyy..', '.y.......yy.', '.y.yyyyy.yy.', '.y.......yy.', '.y.yyy...yy.', '.y.......yy.', '.y.yyyyy.yy.', '.y.......yy.', '.y.yy....yy.', '.y.......yy.', '.yyyyyyyyyy.', '..yyyyyyyyy.'],
    'passive:admconsole': ['yyyyyyyyyyyy', 'y..........y', 'y.w........y', 'y..w.......y', 'y...w......y', 'y..w.......y', 'y.w...wwww.y', 'y..........y', 'y..........y', 'y..........y', 'yyyyyyyyyyyy', '............'],
    'passive:diesirae': ['.....yy.....', '..y..yy..y..', '...y.yy.y...', '....yyyy....', '.yyyyooyyyy.', 'yyyyooooyyyy', 'yyyyooooyyyy', '.yyyyooyyyy.', '....yyyy....', '...y.yy.y...', '..y..yy..y..', '.....yy.....'],
    // ---- V0.33（福爾圖娜）----
    'weapon:goldthread': ['..........yy', '.........yww', '........yYy.', '..yyy..yY...', '.yY.Yy.y....', '.y...yyy....', '.yy...yY....', '..Yy..y.....', '...yyyY.....', '..yY........', '.yY.........', 'yY..........'],
    'weapon:covenant': ['............', '.yyyy.......', 'yY..Yy......', 'y....y.wwww.', 'y..wwyww..Ww', 'y..w.y.....w', 'y..w.y.....w', 'yY.wYy.....w', '.yywy.....Ww', '...Ww....Ww.', '....wwwwww..', '............'],
    'passive:luck': ['....yyyy....', '..yyYYYYyy..', '.yYyyyyyyYy.', '.yYywwyyyYy.', 'yYywyyyyyyYy', 'yYywyYYyyyYy', 'yYyyyYYyyyYy', 'yYyyyyyyyyYy', '.yYyyyyyyYy.', '.yYyyyyyyYy.', '..yyYYYYyy..', '....yyyy....'],
    'passive:ties': ['.oo......oo.', 'owwo....okko', 'owwo....okko', '.oo.yyyy.oo.', '.wwyy..yykk.', 'owwo....okko', 'owwo....okko', 'owwo....okko', '.ww.yyyy.kk.', '.wyy....yyk.', '.oo......oo.', '............'],
    'passive:foresee': ['....yyyy....', '..yyw.yoyy..', '.ywww.yooky.', '.ywwwwyookk.', 'ywwww.yookky', 'yyyyywwyyyyy', 'yyyyywwyyyyy', 'ykkoo.ywwwwy', '.kkooyywwwy.', '.ykoo.ywwwy.', '..yyo.ywyy..', '....yyyy....'],
    'ckind:guide': ['.....yy.....', '....yyyy....', '.....yy.....', '..yyywwyyy..', '.yo..ww..oy.', '.y..wwww..y.', 'yywwwyywwwyy', '.y..wwww..y.', '.yo..ww..oy.', '..yyywwyyy..', '.....yy.....', '............'],
    'ckind:utter': ['....yyyy....', '...yY..Yy...', '...y....y...', '...y....y...', '.wwwwwwwwww.', '.wkkkkkkkkw.', '.wkkkyykkkw.', '.wkkkyykkkw.', '.wkkkkykkkw.', '.wkkkkkkkkw.', '.wwwwwwwwww.', '............'],
    'ckind:amend': ['...y........', '..yy.yyy....', '.yyyyyYyyy..', '..yy....Yyy.', '...y..w..Yy.', '.....www..yy', 'yy..wwwww.yy', '.yY..www.Yy.', '.yyY..w.Yyy.', '..yyyYYyyy..', '....yyyy....', '............'],
    'weapon:gohei': ['.........bb.', '........bbB.', '..rr...bbB..', '.rwwr.bbB...', '.wwwrbbB....', 'WWwwbbrw....', '.WW.Brwww...', '..wwW.WWww..', '.wwW...wwW..', 'WW....WWw...', '.ww....wwW..', '..WW....WW..'],
    'weapon:shide': ['............', '.wwww.......', '.wwwwb......', '...bwwww....', '....wwwwb...', '......bwwww.', '......wwwwb.', '....wwwwb...', '....wwwb....', '..wwwwb.....', '..wwwb......', '............'],
    'weapon:hellfire': ['.....r......', '....rr...r..', '.r..rOr.rr..', '.rr.rOrrOr..', '.rOrrOOrOr..', 'krOOrOyOOrk.', 'krOyOOyyOrk.', 'krOyyOwyOrk.', 'kRrywwwyrRk.', '.kRrywyrRk..', '..kkRrRkk...', '....kkk.....'],
    'passive:offering': ['............', 'RRRRRRRRRRRR', '.rrrrrrrrrr.', '..rr.yy.rr..', '.rrrrrrrrrr.', '..rR....rR..', '..rR....rR..', '..rR.yy.rR..', '..rRyYYyrR..', '..rR.yy.rR..', '..rR.w..rR..', '..rR....rR..'],
    'passive:sense': ['............', '.....yy.....', '..y......y..', '....wwww....', '..wwbyybww..', '.wbyyooyybw.', 'wbyyooooyybw', '.wbyyooyybw.', '..wwbyybww..', '....wwww....', '..y......y..', '.....yy.....'],
    'passive:hell': ['..r......r..', '.rr..rr..rr.', '.rOr.rr.rOr.', 'kkrrrrrrrrkk', 'krrwwrrwwrrk', 'krrwrrrrwrrk', 'krrrrrrrrrrk', '.krwrwrwrrk.', '.krrwrwrrrk.', '..kRrrrrRk..', '...kRRRRk...', '....kkkk....'],
    'ckind:kagura': ['.....oo.....', '....oooo....', '....osso.y..', '..wwwsswwyy.', '.ww.wwww.y..', 'yy..rwwr....', '.y..rrrr..w.', 'y..rrrrrr.ww', '..rrRrrRrr.w', '..rRrrRrrr..', '.rrrRrrRrrr.', '...b....b...'],
    'ckind:kekkai': ['....rwrw....', '..wr.ww.rw..', '.r...rr...r.', '.w........w.', 'r..........r', 'ww...yy...ww', 'ww...yy...ww', 'r..........r', '.w........w.', '.r...rr...r.', '..wr.ww.rw..', '....rwrw....'],
    'ckind:harae': ['.....ww.....', '.w...ww...w.', '..w..ww..w..', '...w.ww.w...', '....wyyw....', 'wwwwyyyywwww', 'wwwwyyyywwww', '....wyyw....', '...w.ww.w...', '..w..ww..w..', '.w...ww...w.', '.....ww.....'],
    'ckind:homura': ['.......rr...', '......rOOr..', '.....rOyyOr.', '..r.rOywyOr.', '.rOrOyywOrk.', '..rOyywyOrk.', '.rOyywyOrk..', 'rOywyOOrk...', 'rOyyOrrk....', '.rOOrkk.....', '..rrk.......', '...k........'],
    'ckind:muga': ['w..........w', '.ww......ww.', '..www..www..', '...wwwwww...', '....wwww....', '...rwwwwr...', '..rwwkkwwr..', '.rwwk..kwwr.', '.www....www.', 'www......www', 'ww........ww', 'w..........w'],
    'ckind:sanzen': ['r..r..r..r..', 'r..r..r..rw.', '.r.r..r.rww.', '.r..rr..ww..', '..r.rr.ww...', '..rrrrww.r..', '..krrwwrrk..', '.krrwwrrrrk.', 'krrwwkkrrrrk', 'krwwrkkrrrrk', '.wwkrrrrrrk.', 'ww..kkkkkk..'],
    'cset:miko:0': ['....yyyy....', '..yywwwwyy..', '.ywwwwwwwwy.', '.ywwwwwwrry.', 'ywwwwwwrrrry', 'ywwrrrrrrrry', 'yrrrrrrrwwwy', 'yrrrrwwwwwwy', '.yrrwwwwwwy.', '.ywwwwwwwwy.', '..yywwwwyy..', '....yyyy....'],
    'cset:miko:1': ['....rrrr....', '..rrkkkkrr..', '.rkkkkkkkkr.', '.rkkkkkkOOr.', 'rkkkkkkOOOOr', 'rkkOOOOOOOOr', 'rOOOOOOOkkkr', 'rOOOOkkkkkkr', '.rOOkkkkkkr.', '.rkkkkkkkkr.', '..rrkkkkrr..', '....rrrr....'],
    'weapon:birch': ['.......b.b..', '.b....b.b..b', '..b..b.b..b.', '.b.b.bb.bbb.', '..bBbbbbb...', '...bBbBb..b.', '...bbBbbbb..', '...rrBb.....', '..tTrr......', '.tTt........', 'tTt.........', 'Tt..........'],
    'passive:terror': ['.....yy.....', '....yOOy....', '..w.yOYy.w..', '.w.yOOOYy.w.', 'w..yOOOYy..w', 'w.yOOOOOYy.w', 'w.yOTOOOYy.w', '..yOOTOOYy..', '.yOOOOOTOYy.', '.YYYYYYYYYY.', '.....kk.....', '.....kk.....'],
    'passive:gifts': ['..VV....VV..', '.V..V..V..V.', '..VVVVVVVV..', 'rrrrrVvrrrrr', 'rrrrrVvrrrrr', 'oooooooooooo', '.rrrrVvrrRR.', '.rrrrVvrrRR.', '.rrrrVvrrRR.', '.rrrrVvrrRR.', '.RRRRVvRRRR.', '.oooooooooo.'],
    'ckind:chimney': ['....gg......', '.....ggg....', '....ggg.....', '..wwwwwwww..', '..wkkkkkkw..', '..Rkoooo.R..', '..rrRrrRrr..', '..RRRRRRRR..', '..rRrrRrrR..', '..RRRRRRRR..', '..rrRrrRrr..', '..RRRRRRRR..'],
    'ckind:maw': ['..VV....VV..', '..VVVVVVVV..', 'rrrrrVvrrrrr', 'rwrwrwrwrwrw', '.w.w.w.w.w..', '.oooooooooo.', '.oRRssssRRo.', '..w.wSS.w.w.', '.rwrwSSwrwR.', '.rrrrSSrrRR.', '.rrrVSSvrRR.', '.RRRVvSvRRR.'],
    'ckind:yulenight': ['v..v..v..v..', '.vv.vv.vv.vv', '.r..k..y..k.', '............', '..kk...kk...', '.kyyk.kyyk..', '.kkyk.kykk..', '............', 'k.w.w.w.w.k.', '.kkwkwkwkk..', '..kkkkkkk.k.', 'k....k.....k'],
    'weapon:gift_coal': ['............', '.....y......', '....yYy.....', '...yYoY.....', '...oooooo...', '..oOOoooooo.', '.oOOooooOoo.', '.oooooooooo.', 'ooooOOooooyo', 'oyooooooooYo', '.oYoooooooo.', '..oooooooo..'],
    'weapon:gift_prank': ['r....y....r.', '.r..rrr..r..', '..rrrrrrr...', '...wrwrw....', 'y..rrrrr..y.', '...rwwwr....', '....rrr.....', '...oOo......', '.....oOo....', '...oOo......', 'rrrrrrrrrr..', 'oooooooooo..'],
    'ckind:unwrap': ['..VV....VV..', '.V.VV..VV.V.', 'w..VVVVVV..w', '.w........w.', 'rrrr.yy.rrrr', 'rrr.yyyy.rrr', 'ooo.yyyy.ooo', '.rrr.yy.rrR.', '.rrrr..rrRR.', '.rrrrVvrrRR.', '.RRRRVvRRRR.', '.oooooooooo.'],
    'ckind:putgift': ['..VV..VV....', '..VVVVVV....', 'rrrrVvrrrr..', 'oooooooooo..', '.rrrVvrrR...', '.rrrVvrrR...', '.RRRVvRRR...', '.ooooooooo..', '.....w......', '...w.w.w....', '....www.....', 'gggggwgggggg'],
    'ckind:flue': ['...gg.......', '..gGGg......', '.gGGGGg.w...', '..gGGg..ww..', '...gGg.wwww.', '....gg..ww..', '....gg..ww..', '..wwwwwwww..', '..RkoookkR..', '..rrRrrRrr..', '..RRRRRRRR..', '..rRrrRrrR..'],
    'weapon:boneclaw': ['..w....w....', '.wb...wb..w.', '.wb..wb..wb.', 'wB...wb..wb.', 'wB...wb..wb.', 'wBb..wb.wb..', '.wb..wBwb..w', '.rRr.rRrr.wb', '..rrrrrrrwb.', '..RrrrrrrR..', '...RrrrRR...', '....RRR.....'],
    'passive:flay': ['..sss..sss..', '.ssssssssss.', '.ssssssssSS.', 'sskksssskkSS', 'ssk.kssk.kSS', '.sskssssksS.', '..ssssssSS..', '..sskkkkSS..', '..ssk..kSS..', '...ss..SS...', '...s...rS...', '.......r....'],
    'ckind:guise': ['...ssssRk...', '..ssssskRR..', '.sssssSkRRk.', '.sssssskRRk.', '.skkssSkyyk.', '.skkssskyyk.', '.sssssSkRRk.', '.sssssskRRk.', '.sskkkSkwkw.', '..ssssskkk..', '...ssssRk...', '....ssSk....'],
    'ckind:mimic': ['.........c..', '.ss....c..c.', 'ssss.c..c..c', 'sSSs..c.c..c', '.ss...c.c..c', '.SS..c..c..c', '......yc..c.', '.y...y...c..', '..y.y..y....', '.yyyyyyy.ss.', '..y.y...ssss', '.y...y...SS.'],
    'ckind:shed': ['r..ss.rss..r', '.r.ssrrss.r.', '..ssrRrrss..', '.sssrRRrsss.', 'sskkrRwrkkss', 'ss.krwRrk.ss', '.sssrRwrsss.', '..ssrwRrss..', '.rssrRrrssr.', 'r..ssrrss..r', '...ss..ss...', '...S....S...'],
    'weapon:fists': ['............', '...oooooo...', '..orrrrrRo..', '.orrwrrrrRo.', '.orrrrrrrRo.', '.orrrrrrRRo.', '.oorrrrRRRo.', '.oroorrRRo..', '..oooooooo..', '..owwwwwGo..', '..owwwwwGo..', '..oooooooo..'],
    // ---- 投擲物 ----
    'throw:frag': ['....ooooo...', '....oGGGoyy.', '....oogoo.y.', '...onnnno.y.', '..onnNnnNo..', '.onnNnnNnNo.', '.onNnnNnnNo.', '.onnNnnNnNo.', '.onNnnNnNNo.', '..onNnNNNo..', '...oooooo...', '............'],
    'throw:flash': ['....oooo.yy.', '....oGGo..y.', '...oogooo.y.', '...owwwGo...', '...ouuuUo...', '...owwwGo...', '...owkwGo...', '...owwwGo...', '...ouuuUo...', '...owwwGo...', '...oooooo...', '............'],
    'throw:smoke': ['....oooo.yy.', '....oGGo..y.', '...oogooo.y.', '...ommmgo...', '...owwwGo...', '...ommmgo...', '...ommmgo...', '...oeeeNo...', '...ommmgo...', '...ommmgo...', '...oooooo...', '............'],
    // ---- 裝備 ----
    'equip:helmet': ['............', '....oooo....', '..oonnnnoo..', '.onnnnnnnNo.', '.onnnnnnnNo.', 'onnnnnnnnnNo', 'onnnnnnnnNNo', 'oNNNNNNNNNNo', 'oooooooooooo', '..ot....to..', '...ot..to...', '....oooo....'],
    'equip:tac_helmet': ['....oooo....', '..ookkkkoo..', '.okkggkkkko.', '.okgkkkkkko.', 'okkkkkkkkkko', 'okooooooooko', 'okoccccCCoko', 'okoccCCCCoko', 'okooooooooko', 'okko....okko', '.oo......oo.', '............'],
    'equip:light_vest': ['............', '..oo....oo..', '.oGGo..oGGo.', '.oGGoooGGmo.', '.oGGGGGGGmo.', '.oGGGGGGGmo.', '.oGmmmGGGmo.', '.oGmmmGGGmo.', '.oGGGGGGmmo.', '.ommmmmmmmo.', '..oooooooo..', '............'],
    'equip:heavy_vest': ['ooo......ooo', 'ogoo....oogo', 'oggooooooggo', 'okkkkkkkkkko', 'okggggggggko', 'okgyygggggko', 'okggggggggko', 'okkkkkkkkkko', 'okgggkkgggko', 'okgggkkgggko', 'okkkkkkkkkko', '.oooooooooo.'],
    'equip:ammo_rig': ['............', '.oyo.oyo.oyo', '.oyo.oyo.oyo', 'oooooooooooo', 'otttttttttTo', 'oooooooooooo', 'onnnonnnonno', 'onNnonNnonNo', 'onnnonnnonno', 'oNNNoNNNoNNo', 'oooooooooooo', '............'],
    'equip:mobility': ['....ooooo...', '....omGGo...', 'cc..omGGo...', '....omGGo...', 'ccc.omGGo...', '....omGGoo..', 'cc..ommGGGo.', '...oommmGGGo', '...okkkkkkko', '...okkkkkkko', '...ooooooooo', '............'],
    // ---- 模式 ----
    'mode:ffa': ['ow........wo', 'oGw......wGo', '.oGw....wGo.', '..oGw..wGo..', '...oGwwGo...', '....oGGo....', '...oGwwGo...', '.yoGw..wGoy.', '.yyw....wyy.', '.tyy....yyt.', 'ott......tto', 'oo........oo'],
    'mode:timed': ['....oyyo....', '.....oo.....', '...oooooo...', '..owwwwwwo..', '.owwwrwwwGo.', '.owwwrwwwGo.', '.owwwrrrwGo.', '.owwwwwwwGo.', '.owwwwwwGGo.', '..owwGGGGo..', '...oooooo...', '............'],
    'mode:rotation': ['....cccc....', '..cccccccc..', '.ccc....ccc.', '.cc......ccc', 'ccccc.....c.', '.ccc........', '........yyy.', '.y.....yyyyy', 'yyy......yy.', '.yyy....yyy.', '..yyyyyyyy..', '....yyyy....'],
    'mode:melee': ['............', '..oooooooo..', '.osososoSSo.', '.osssssssSo.', '.osssssssSoo', '.ossssssssSo', '.oooooosssSo', '.orrrrrossSo', '.orrrrroooo.', '.orrrrRo....', '.ooooooo....', '............'],
    'mode:highdmg': ['.....r......', 'r...ryr...r.', '.r.ryyyr.r..', '..ryyyyyr...', '.ryywwwyyr..', 'ryyywywyyyr.', '.ryyyywyyr..', '.ryywwyyyr..', '.ryywwwyyr..', '..ryyyyyr...', '.r.rrrrr.r..', 'r.........r.']
  };
  var iconCache = {};
  function uiIcon(key) {
    if (iconCache[key]) return iconCache[key];
    var rows = ICON_ROWS[key];
    return rows ? (iconCache[key] = pix(rows, IP)) : null;
  }

  // ------------------------------------------------------------------ 地面物品圖（≤ 14×14）
  // 把一張圖逆時針轉 45 度塞進 n×n（最近鄰取樣；太長的武器會縮小一點）
  function diagIcon(src, n) {
    var sw = src.width, sh = src.height, sd = ctxOf(src).getImageData(0, 0, sw, sh).data;
    var out = mk(n, n), g = ctxOf(out), img = g.createImageData(n, n), d = img.data;
    var k = Math.min(1, (n * 1.36) / sw), cs = Math.SQRT1_2, x, y;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      var dx = x + 0.5 - n / 2, dy = y + 0.5 - n / 2;
      // 目標朝右上（-45 度）：反推回來源座標
      var u = (dx * cs - dy * cs) / k + sw / 2, v = (dx * cs + dy * cs) / k + sh / 2;
      var ix = Math.floor(u), iy = Math.floor(v);
      if (ix < 0 || iy < 0 || ix >= sw || iy >= sh) continue;
      var si = (iy * sw + ix) * 4, di = (y * n + x) * 4;
      if (sd[si + 3] < 128) continue;
      d[di] = sd[si]; d[di + 1] = sd[si + 1]; d[di + 2] = sd[si + 2]; d[di + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return out;
  }
  var ITEM_ROWS = {
    // 彈藥箱：橄欖綠鐵箱，上面露出一排黃銅彈頭
    2: ['..y.y.y.y...', '.oyoyoyoyo..', 'oooooooooooo', 'onnnnnnnnnNo', 'onyynnnnnnNo', 'onnnnnnnnnNo', 'oNNNNNNNNNNo', 'oooooooooooo'],
    // 急救包：白底紅十字
    3: ['...oooo...', '.ooo..ooo.', 'owwwwwwwwo', 'owwwrrwwGo', 'owwrrrrwGo', 'owwrrrrwGo', 'owwwrrwwGo', 'owGGGGGGGo', 'oooooooooo'],
    // 護甲：藍灰色防彈板背心
    4: ['.oo....oo.', 'ouuo..ouUo', 'ouuoooouUo', 'ouuuuuuuUo', 'oucccccuUo', 'oucccccuUo', 'ouuuuuuuUo', 'ouuuuuuUUo', 'oUUUUUUUUo', '.oooooooo.']
  };
  var itemCache = {};
  function itemIcon(kind, sub) {
    if (kind === 6 && PA.OperaHouse) return PA.OperaHouse.itemIcon();      // V0.54：半邊面具
    var key = kind + ':' + (sub | 0), c = itemCache[key];
    if (c) return c;
    if (kind === 1) {
      var w = PA.Sprites.weapons && PA.Sprites.weapons[sub | 0];
      if (!w) w = PA.Sprites.weapons[5];
      c = (w.img.width <= 8 && w.img.height <= 13) ? w.img : diagIcon(w.img, 14);
    } else if (kind === 5) {
      c = uiIcon('throw:' + (['frag', 'frag', 'flash', 'smoke'][sub | 0] || 'frag'));
    } else {
      c = pix(ITEM_ROWS[kind] || ITEM_ROWS[2], IP);
    }
    return (itemCache[key] = c);
  }

  // ------------------------------------------------------------------ drawIcon：把圖示置中畫進任意大小的 canvas
  function weaponIndex(id) {
    if (typeof id === 'number') return id;
    var cfg = PA.weaponConfig, i;
    if (cfg && cfg.index && cfg.index[id] !== undefined) return cfg.index[id];
    if (PA.WEAPONS) for (i = 0; i < PA.WEAPONS.length; i++) if (PA.WEAPONS[i] && PA.WEAPONS[i].id === id) return i;
    return -1;
  }
  var THROW_BY_CODE = ['frag', 'frag', 'flash', 'smoke'], SKILL_BY_W = { 17: 'barrage', 18: 'pound', 19: 'rush', 23: 'execute', 24: 'dragon', 25: 'flay', 26: 'headshot' }, THROW_BY_W = { 20: 'frag', 21: 'flash', 22: 'smoke' };
  function iconSource(kind, id) {
    if (kind === 'weapon') {
      var i = weaponIndex(id);
      if (THROW_BY_W[i]) return { img: uiIcon('throw:' + THROW_BY_W[i]), diag: false };
      if (i === 10) return { img: uiIcon('weapon:fists'), diag: false };
      if (PA.WEAPONS && PA.WEAPONS[i] && (PA.WEAPONS[i].body || PA.WEAPONS[i].maw || /^(chandelier|towerfall|fallenbody|lasttrain|venom|moonfield|heavymg|mortar|barbwire)$/.test(PA.WEAPONS[i].id) || /^gift_/.test(PA.WEAPONS[i].id)) && uiIcon('weapon:' + PA.WEAPONS[i].id)) return { img: uiIcon('weapon:' + PA.WEAPONS[i].id), diag: false };      // 空手的武器（V0.9.2 拳腳）
      if (SKILL_BY_W[i]) return { img: uiIcon('skill:' + SKILL_BY_W[i]), diag: false };
      var w = PA.Sprites.weapons && PA.Sprites.weapons[i];
      return w ? { img: w.img, diag: true } : null;
    }
    if (kind === 'skill' && typeof id === 'number') id = SKILL_BY_W[id];
    if (kind === 'throw' && typeof id === 'number') id = THROW_BY_CODE[id];
    if (kind === 'cendless') { var ek = PA.CHARACTERS.skillOfKind(PA.CHARACTERS.get(String(id)), 'keening').endless, ec = 'endless:' + id; return { img: cskillCache[ec] || (cskillCache[ec] = pix(ek.icon, IP)), diag: false }; }      // V0.51：十層淚水的 C
    if (kind === 'cskill') return { img: charSkillIcon(id), diag: false };
    if (kind === 'char') return { img: charPortrait(id), diag: false };
    var img = uiIcon(kind + ':' + id);
    return img ? { img: img, diag: false } : null;
  }
  // 角色的小頭像（16×16，面向下方的站姿；外套用第一個玩家顏色）：配置摘要、圖鑑用
  var portraitCache = {};
  // 食腐者之王的即時特效（魂火、火裡的人臉、髮絲間的目光）在靜止的圖上也要有：f = 那一格、(x, y) 那一格左上角畫在哪裡、k 放大倍率
  function stillKing(g, f, x, y, k) {
    function r(rx, ry, w, h, c, a) { g.globalAlpha = a || 1; g.fillStyle = c; g.fillRect(x + rx * k, y + ry * k, w * k, h * k); g.globalAlpha = 1; }
    var tx = f.tip[0], ty = f.tip[1];
    [[-1, 1, 3, 1, '#5f7868'], [-2, 0, 5, 1, '#869e8b'], [-3, -3, 7, 3, '#869e8b'], [-2, -5, 6, 2, '#869e8b'], [-2, -7, 4, 2, '#869e8b'], [-1, -9, 2, 2, '#5f7868'], [0, -11, 1, 2, '#5f7868'],
      [-2, -3, 5, 3, '#aebfae'], [-1, -5, 4, 2, '#aebfae'], [-1, -7, 2, 2, '#aebfae'], [-1, 0, 3, 1, '#aebfae'], [-1, -3, 3, 3, '#d4dccb'], [0, -5, 2, 2, '#d4dccb']].forEach(function (q) { r(tx + q[0], ty + q[1], q[2], q[3], q[4]); });
    r(tx - 1, ty - 3, 1, 1, '#28362f'); r(tx + 1, ty - 3, 1, 1, '#28362f'); r(tx, ty - 1, 1, 1, '#40544a');      // 火裡的臉
    f.eyes.forEach(function (e) { r(e[0] - 1, e[1], 3, 1, '#869e8b', 0.35); r(e[0], e[1], 1, 1, '#d4dccb'); });
  }
  // 靜止的幽藍火（無頭騎士頸部的斷口，遊戲裡是 wildhunt.js 一幀一幀畫的）：(x, y) 火的根、k 放大倍率
  function stillBlue(g, x, y, k) {
    [[-1, -2, 3, 3, '#5fb4ff'], [-1, -5, 2, 3, '#2f66c8'], [0, -7, 1, 3, '#5fb4ff'], [0, -1, 2, 2, '#bfe6ff'], [0, 0, 1, 1, '#f5fcff']].forEach(function (r) { g.fillStyle = r[4]; g.fillRect(x + r[0] * k, y + r[1] * k, r[2] * k, r[3] * k); });
  }
  function standPortrait(idx) {                         // 站立圖（試做）：取正面的頭那一塊，四個像素併成一個（平均），小圖示才不會破碎
    var f = PA.Sprites.char(0, idx).frame(2, 0, true), M = 24, z = 4, W = f.img.width, H = f.img.height, X = Math.round((f.head[0] - f.x) * 4) - 48, Y = Math.round((f.head[1] - f.y) * 4) - 46, d = f.img.getContext('2d').getImageData(0, 0, W, H).data, c = mk(M, M), g = ctxOf(c), im = g.createImageData(M, M), x, y, i, k, j;
    for (y = 0; y < M; y++) for (x = 0; x < M; x++) {
      var s = [0, 0, 0], q = 0; for (k = 0; k < z; k++) for (i = 0; i < z; i++) { var u = X + x * z + i, v = Y + y * z + k; if (u < 0 || v < 0 || u >= W || v >= H) continue; j = (v * W + u) * 4; if (d[j + 3]) { q++; s[0] += d[j]; s[1] += d[j + 1]; s[2] += d[j + 2]; } }
      j = (y * M + x) * 4; if (q > 7) { im.data[j] = s[0] / q; im.data[j + 1] = s[1] / q; im.data[j + 2] = s[2] / q; im.data[j + 3] = 255; }
    }
    g.putImageData(im, 0, 0); return c;
  }
  function charPortrait(charId) {
    var C = PA.CHARACTERS, ch = C ? C.get(charId) : null; if (ch && standOn(ch.look)) return portraitCache[charId + ':stand'] || (portraitCache[charId + ':stand'] = standPortrait(ch.idx));
    if (portraitCache[charId]) return portraitCache[charId];
    if (ch && quartOf(ch.look)) { var qf = quartFrame(ch.idx, 0, 0, 2), qc = mk(24, 24), qh = qf.info.head; ctxOf(qc).drawImage(qf.img, Math.max(0, Math.min(qf.cell - 24, qh[0] - 12)), Math.max(0, Math.min(qf.cell - 24, qh[1] - 13)), 24, 24, 0, 0, 24, 24); return (portraitCache[charId] = qc); }      // V0.37：頭和肩膀那一塊
    var sh = PA.Sprites.char(0, ch ? ch.idx : 0), n = sh.cell || S, c, g;
    if (sh.tall) {                                       // 高個子角色（48 格）：只取中間那一塊（24×24：頭、肩膀、鼻子），整格縮進小圖示會糊掉
      if (sh.knight) {                                   // 半人馬重甲騎士（V0.9.5，俯視）：取頭那一塊（20×20），肩甲和頭冠都放進來
        var hp = (sh.head && sh.head[2] && sh.head[2][0]) || [n >> 1, n >> 1];
        c = mk(20, 20); g = ctxOf(c);
        g.drawImage(sh.sheet, Math.max(0, hp[0] - 10), 2 * n + Math.max(0, hp[1] - 12), 20, 20, 0, 0, 20, 20);
        return (portraitCache[charId] = c);
      }
      c = mk(24, 24); g = ctxOf(c);
      if (sh.lazy) {                                     // 食腐者之王（64 格）：取頭那一塊，修成一顆頭的輪廓——骨刺冠、垂下來的長髮、髮絲間的目光（圖示很小，目光畫大一點才認得出來）
        var kf = sh.frame(2, 0, true), kx = 12 - kf.head[0], ky = 9 - kf.head[1], px, py, w;
        for (py = 0; py < 24; py++) {
          w = py < 9 ? Math.sqrt(Math.max(0, 81 - (py - 9) * (py - 9))) : 9 - (py - 9) * 0.3 + ((py * 5) % 3 - 1); if (w <= 0.5) continue;
          for (px = Math.ceil(12 - w); px < 12 + w; px++) { g.fillStyle = '#0a0e0d'; g.fillRect(px, py, 1, 1); }
          g.drawImage(kf.img, Math.ceil(12 - w) + 1 - kx, py - ky, Math.max(1, Math.floor(w * 2) - 2), 1, Math.ceil(12 - w) + 1, py, Math.max(1, Math.floor(w * 2) - 2), 1);
        }
        [[7, 15], [14, 15]].forEach(function (e) { g.fillStyle = '#5f7868'; g.fillRect(e[0] - 1, e[1], 5, 2); g.fillStyle = '#d4dccb'; g.fillRect(e[0], e[1], 3, 1); g.fillRect(e[0] + 1, e[1] + 1, 1, 1); });
        return (portraitCache[charId] = c);
      }
      g.drawImage(sh.sheet, sh.ax - 12, 2 * n + sh.ay - 12, 24, 24, 0, 0, 24, 24);
      if (sh.rider && sh.head) stillBlue(g, sh.head[2][0][0] - sh.ax + 12, sh.head[2][0][1] - sh.ay + 12, 1);
      return (portraitCache[charId] = c);
    }
    c = mk(n, n); g = ctxOf(c);
    g.drawImage(sh.sheet, 0, 2 * n, n, n, 0, 0, n, n);
    return (portraitCache[charId] = c);
  }
  // 角色技能的圖示：id 是「角色代號:技能的 uid」（固定的技能 uid = 第幾格：0 = Q、1 = E、2 = C；跟著武器的技能從 3 開始，V0.7.1；
  // 只寫角色代號 = 第一個角色技能）。角色資料有自己畫的 icon 就用它，沒有就用技能種類的預設圖示；沿用武器技能的那一格用那個武器技能的圖示。
  var cskillCache = {};
  function charSkillIcon(id) {
    id = String(id || '');
    if (cskillCache[id] !== undefined) return cskillCache[id];
    var C = PA.CHARACTERS, cut = id.indexOf(':'), charId = cut >= 0 ? id.slice(0, cut) : id, slot = cut >= 0 ? +id.slice(cut + 1) : -1;
    var c = C && C.has(charId) ? C.get(charId) : null, k = null, img = null, i;
    if (c && slot >= 0) k = (C.skillByUid && C.skillByUid(c, slot)) || C.skillAt(c, slot);
    else if (c) for (i = 0; i < 3 && !k; i++) if (c.skills[i] && c.skills[i].kind !== 'weapon') k = c.skills[i];
    if (k && k.kind === 'weapon') img = uiIcon('skill:' + k.ref);
    else if (k) { try { img = k.icon ? pix(k.icon, IP) : uiIcon('ckind:' + k.kind); } catch (e) { img = uiIcon('ckind:' + k.kind); } }
    return (cskillCache[id] = img);
  }
  /*
   * 角色外觀預覽：把角色面向下方的站姿放大畫進 canvas（大廳的角色選擇用）。
   *   charId 角色代號、colorIdx 用哪個玩家顏色的外套（大廳預覽固定用同一個，進場後才知道自己的顏色）、pose 0~5
   */
  // 最早的四個角色（V0.37）：只算這一格，不等整張圖集；手上的長兵器一起畫（超出框的切掉）
  function drawQuart(g, Wc, Hc, ch, pose, dir, lv, scale) {
    var A = quartOf(ch.look), P = pose === 2 ? A.POSE.WALK : pose, f = quartFrame(ch.idx, lv, P, dir), n = f.cell, k = scale || Math.max(1, Math.floor((Math.min(Wc, Hc) + 8) / (n > 64 ? 62 : 28))), x = Math.round(Wc / 2 - n / 2 * k), y = Math.round(Hc / 2 - n / 2 * k), w, h, a, im, c;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, Wc, Hc); g.imageSmoothingEnabled = false;
    var back = f.wp && f.wp.back, sx = 0, sy = 0, far = ch.look.head === 'paragon' && Hc > 100;
    if (far) { h = f.info.grip; a = dir * Math.PI / 4 + f.wp.a; w = A.LEN * A.SCALE; sx = -Math.round((h[0] - n / 2 + Math.cos(a) * w) * k * 0.4); sy = -Math.round((h[1] - n / 2 + Math.sin(a) * w) * k * 0.4); x += sx; y += sy; }      // V0.50：扛在肩上的巨劍比人還長，一樣往反方向挪
    if (back) { h = f.info.grip; a = dir * Math.PI / 4 + f.wp.a; w = A.LEN * A.SCALE; sx = -Math.round((h[0] - n / 2 + Math.cos(a) * w) * k * 0.34); sy = -Math.round((h[1] - n / 2 + Math.sin(a) * w) * k * 0.34); x += sx; y += sy; }      // V0.47.1：整個人往劍的反方向挪一點，劍尖才不會被框切掉
    g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(((Wc - 17 * k) >> 1) + sx, (Hc >> 1) + 7 * k + sy, 17 * k, 4 * k); if (!back) g.drawImage(f.img, x, y, n * k, n * k);      // back：V0.45，拖在身後的大劍先畫
    if (f.wp && (scale || Hc > 60) && (ch.look.head !== 'paragon' || far) && (w = A.halberd || A.katana || A.blade)) { h = f.info.grip || f.info.hands[1]; a = dir * Math.PI / 4 + f.wp.a; im = w(ch.look, a, f.wp.p, lv); c = mk(im.w, im.h); var q = ctxOf(c), d = q.createImageData(im.w, im.h); d.data.set(im.d); q.putImageData(d, 0, 0); g.drawImage(c, x + (h[0] - im.x) * k, y + (h[1] - im.y) * k, im.w * k, im.h * k); }
    if (back) g.drawImage(f.img, x, y, n * k, n * k);
  }
  // lv：「無止境的飢餓」第幾級（V0.7.2，圖鑑裡比較各級的樣子用）；scale：指定放大倍率（不給就照框的大小算）
  function drawChar(canvas, charId, colorIdx, pose, dir, lv, scale) {
    if (!canvas || !canvas.getContext) return;
    var g = canvas.getContext('2d'), Wc = canvas.width, Hc = canvas.height, C = PA.CHARACTERS;
    var ch = C ? C.get(charId) : null;
    if (ch && quartOf(ch.look)) { drawQuart(g, Wc, Hc, ch, pose || 0, dir === undefined ? 2 : dir, ch.hunger ? lv || 0 : 0, scale); return; }
    var sh = PA.Sprites.char(colorIdx || 0, ch ? ch.idx : 0, lv || 0), sheet = sh.sheet, n = sh.cell || S;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, Wc, Hc); g.imageSmoothingEnabled = false;
    if (sh.stand) {                                      // 站立圖（試做）：zs = 一個圖的像素畫成幾個；框比人矮（角色卡）就只畫頭和肩膀
      var df = sh.frame(dir === undefined ? 2 : dir, pose || 0, true), card = Hc < 90, zs = scale || (card ? Hc / 104 : Hc / 208), px = zs * 4;
      g.imageSmoothingEnabled = zs !== 1; g.imageSmoothingQuality = 'high';
      if (!card) { g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(Wc / 2 - 36 * zs, Hc - 13 * zs, 72 * zs, 9 * zs); }
      g.drawImage(df.img, (card ? Wc / 2 - df.head[0] * px : Wc / 2 - sh.ax * px) + df.x * px, (card ? Hc * 0.5 - df.head[1] * px : Hc - 6 * zs - (244 * zs)) + df.y * px, df.w * px, df.h * px);
      g.imageSmoothingEnabled = false; return;
    }
    if (sh.lazy) {                                       // 食腐者之王（64 格）：整格都有東西（枯枝伸到邊上），照整格算倍率才不會被框切掉
      var ks = scale || Math.max(1, Math.floor(Math.min(Wc, Hc) / n)), sf = sh.frame(dir === undefined ? 2 : dir, pose || 0, true), sx = (Wc - n * ks) >> 1, sy0 = (Hc - n * ks) >> 1;
      g.fillStyle = 'rgba(10,8,16,0.3)'; g.fillRect((Wc >> 1) - 14 * ks, (Hc >> 1) + 9 * ks, 28 * ks, 6 * ks);
      g.drawImage(sf.img, 0, 0, n, n, sx, sy0, n * ks, n * ks); stillKing(g, sf, sx, sy0, ks);
      return;
    }
    if (sh.tall) {                                       // 高個子角色（48 格，俯視）：站著大約是 20×29（連鬃毛），照框的大小挑整數倍，身體正中間對著框的正中間
      var kt, fx, fy;
      if (sh.wyrm) {                                     // 林德蠕龍（V0.63）：頭後面拖著身體。小框（角色卡）只放得下頭和前爪，身體往後伸出框外；大框把身體盤成一圈放進去
        var wd = dir === undefined ? 2 : dir, small = Math.min(Wc, Hc) < 72, wa = wd * Math.PI / 4;
        kt = scale || (small ? 2 : Math.max(1, Math.floor(Math.min(Wc, Hc) / 46)));
        if (scale && Wc >= 320) stillWyrm(g, sh, ch.idx, Wc >> 1, Hc >> 1, kt, pose || 0, wd, false);      // 選角用的大圖：身體拉直一點，整條都看得到
        else stillWyrm(g, sh, ch.idx, Math.round(Wc / 2 + (small ? Math.cos(wa) * 3 : Math.cos(wa) * 9 - Math.sin(wa) * 6) * kt), Math.round(Hc / 2 + (small ? Math.sin(wa) * 3 : Math.sin(wa) * 9 + Math.cos(wa) * 6) * kt), kt, pose || 0, wd, !small);
        return;
      }
      if (sh.knight) {                                   // 半人馬重甲騎士（V0.9.5，俯視，連巨錘一起畫）：sh.span / sh.mid = 整個人大約佔多大、身體中段在格子裡的高度
        if (!scale && Hc < 88) {                         // 框太小放不下整個人（角色卡的 48 px）：放大 2 倍只畫頭和上半身
          var dk = dir === undefined ? 2 : dir, hp2 = (sh.head && sh.head[dk] && sh.head[dk][pose || 0]) || [n >> 1, n >> 1], bw = Wc >> 1, bh = Hc >> 1;
          g.drawImage(sheet, (pose || 0) * n + Math.max(0, Math.min(n - bw, hp2[0] - (bw >> 1))), dk * n + Math.max(0, Math.min(n - bh, hp2[1] - (bh >> 1))), bw, bh, 0, 0, bw * 2, bh * 2);
          return;
        }
        kt = scale || Math.max(1, Math.floor(Hc / (sh.span || 44))); fx = (Wc - n * kt) >> 1; fy = Math.round(Hc / 2 - (sh.mid || 23) * kt);      // 影子在身體底下，不用另外畫
      } else {
        // 框比放大後的格子小也沒關係：格子四周是留給出拳、踢腿的空白，切掉的只有鬃毛的尾巴（角色卡的 48 px 框 = 放大 2 倍，看到中間 24×24）
        kt = scale || Math.max(1, Math.floor((Math.min(Wc, Hc) + 8) / 28));
        if (!scale && sh.lilim && (pose || 0) >= PA.Lilim.POSE.F2) kt = Math.max(1, Math.floor(Math.min(Wc, Hc) / 44));      // 魅魔的第二型態：雙翼完全展開（整個人 41 px 寬），照整格算倍率才不會被框切掉
        fx = Math.round(Wc / 2 - sh.ax * kt); fy = Math.round(Hc / 2 - sh.ay * kt);
        g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect((Wc - 15 * kt) >> 1, (Hc >> 1) + 7 * kt, 15 * kt, 4 * kt);
      }
      g.drawImage(sheet, (pose || 0) * n, (dir === undefined ? 2 : dir) * n, n, n, fx, fy, n * kt, n * kt);
      if (sh.rider && sh.head) { var np = sh.head[dir === undefined ? 2 : dir][pose || 0]; if (np) stillBlue(g, fx + np[0] * kt, fy + np[1] * kt, kt); }
      return;
    }
    // 放大倍率照標準的 16 格算：體型大的角色（24 格）在同樣大的框裡就真的比別人大一圈，超出框的部分（鹿角尖）會被切掉一點
    var k = scale || Math.max(1, Math.floor(Math.min(Wc, Hc) / (n >= 48 ? n : (n > S ? S + 4 : S))));      // 48×48 的君王（V0.9.4）：照整張圖的大小算，不然會被框切掉
    var sw = n >= 48 ? 23 : (n > 24 ? 15 : (n > S ? 12 : 9)), sy = n >= 48 ? 8 : (n > 24 ? 7 : (n > S ? 5 : 4));     // 腳下的影子跟著體型變大
    g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect((Wc - sw * k) >> 1, (Hc >> 1) + sy * k, sw * k, 3 * k);
    g.drawImage(sheet, (pose || 0) * n, (dir === undefined ? 2 : dir) * n, n, n, (Wc - n * k) >> 1, (Hc - n * k) >> 1, n * k, n * k);
  }
  function drawIcon(canvas, kind, id) {
    if (!canvas || !canvas.getContext) return;
    if (kind === 'char' && PA.CHARACTERS && PA.CHARACTERS.has(id) && !portraitCache[id] && !soon(PA.CHARACTERS.get(id).idx, 0, function () { drawIcon(canvas, kind, id); })) return;      // 圖集還在背後算：好了再畫上去
    var g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = false;
    var src = iconSource(kind, id);
    if (!src || !src.img) return;
    var img = src.img, iw = img.width, ih = img.height;
    function q(s) { return s >= 1 ? Math.floor(s) : s; }                    // 放大只用整數倍，像素才不會糊
    var sH = q(Math.min((W - 2) / iw, (H - 2) / ih));
    var sD = q(Math.min(W - 2, H - 2) / ((iw + ih) * Math.SQRT1_2));
    if (sH <= 0) return;
    if (src.diag && sD > sH) {
      // 細長的武器斜放（朝右上）比較放得大
      g.save(); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 4); g.scale(sD, sD);
      g.drawImage(img, -iw / 2, -ih / 2); g.restore();
    } else {
      var dw = Math.max(1, Math.round(iw * sH)), dh = Math.max(1, Math.round(ih * sH));
      g.drawImage(img, 0, 0, iw, ih, (W - dw) >> 1, (H - dh) >> 1, dw, dh);
    }
  }

  // 血跡印章
  // 血跡拼在同一張圖上（V0.75）：地上常常有好幾百塊，每塊是一張小圖的話顯示卡要一直換圖。at[顏色][形狀] = [x, y, 寬, 高]
  function splatSheet(rows) {
    var W = 0, H = 0, c, g, at = []; rows.forEach(function (row) { var w = 0, h = 0; row.forEach(function (i) { w += i.width + 2; h = Math.max(h, i.height); }); W = Math.max(W, w); H += h + 2; });
    c = mk(W, H); g = ctxOf(c); H = 0; rows.forEach(function (row) { var x = 0, h = 0, l = []; row.forEach(function (i) { g.drawImage(i, x, H); l.push([x, H, i.width, i.height]); x += i.width + 2; h = Math.max(h, i.height); }); at.push(l); H += h + 2; });
    return { img: c, at: at };
  }
  function buildSplats() {
    var out = [], shapes = [
      ['.x.', 'xxx', '.x.'], ['xx.', 'xxx', '.xx'], ['.xx..', 'xxxx.', '.xxxx', '..xx.'],
      ['..xx...', '.xxxxx.', 'xxxxxxx', '.xxxxx.', '..xxx..'], ['x.x', '.x.', 'x..'], ['xx', 'xx'],
      ['...xxx....', '.xxxxxxx..', 'xxxxxxxxx.', 'xxxxxxxxxx', '.xxxxxxxx.', '..xxxxx...', '...xx.....']
    ];
    for (var v = 0; v < PAL.blood.length; v++) {
      var row = [];
      for (var i = 0; i < shapes.length; i++) row.push(pix(shapes[i], { x: PAL.blood[v] }));
      out.push(row);
    }
    return out;
  }

  // 飛行中的蝙蝠（紅翼蝠王）：兩格拍翅膀的動畫，13×7
  var BATP = { R: '#8c1220', r: '#e5484d', k: '#1c1a24', e: '#ffd0d6' };
  var batFrames = null;
  function bats() {
    if (!batFrames) batFrames = [
      pix(['RR.........RR', 'RrR.......RrR', 'RrrRR.k.RRrrR', '.RrrRkkkRrrR.', '..RRRekeRRR..', '....RkkkR....', '.....k.k.....'], BATP),
      pix(['.............', '.....k.k.....', '..RRRkkkRRR..', '.RrrRekeRrrR.', 'RrrRRkkkRRrrR', 'RrR..k.k..RrR', 'RR.........RR'], BATP)
    ];
    return batFrames;
  }
  // 夜翼君臨（V0.9.4，血宴君王的飛行）：一片張開的大紅翼（中間一道黑影、頭上一點金），兩格拍翅膀的動畫，31×13
  var WINGP = { R: '#6e0c1c', r: '#c8102e', h: '#ff2a3c', k: '#0c0a16', y: '#d9a441', e: '#ffd0d6' };
  var wingFrames = null;
  function wings() {
    if (!wingFrames) wingFrames = [
      pix([
        'RR...........................RR',
        'RrRR.......................RRrR',
        'RrrrRR.........y.........RRrrrR',
        '.RrrrrRRR.....kyk.....RRRrrrrR.',
        '.RrhrrrrrRRR.kkkkk.RRRrrrrrhrR.',
        '..RrrhrrrrrrRkekekRrrrrrrhrrR..',
        '..RrrrrhrrrrrkkkkkrrrrrhrrrrR..',
        '...RrrrrrRrrrRkkkRrrrRrrrrrR...',
        '...RrrRR.RrrR.kkk.RrrR.RRrrR...',
        '....RR....RR..k.k..RR....RR....',
        '..............k.k..............'
      ], WINGP),
      pix([
        '...............y...............',
        '..............kyk..............',
        '.............kkkkk.............',
        '...RRRRRRRRRRkekekRRRRRRRRRR...',
        '.RRrrrhrrrrrrkkkkkrrrrrrhrrrRR.',
        'RrrrrrrrrhrrrRkkkRrrrhrrrrrrrrR',
        'RrrhrrrrrrrRR.kkk.RRrrrrrrrhrrR',
        'RrrrrRRrrrR...k.k...RrrrRRrrrrR',
        'RrrRR..RrR....k.k....RrR..RRrrR',
        'RrR.....R.............R.....RrR',
        'RR...........................RR'
      ], WINGP)
    ];
    return wingFrames;
  }
  // 放大兩倍但不變成方塊（Scale2x／EPX）：斜邊和圓角會跟著補上，像素密度看起來還是一致的
  function scale2x(src) {
    var w = src.width, h = src.height, sd = ctxOf(src).getImageData(0, 0, w, h).data, out = mk(w * 2, h * 2), og = ctxOf(out), oi = og.createImageData(w * 2, h * 2), od = oi.data;
    function at(x, y) { if (x < 0 || y < 0 || x >= w || y >= h) return 0; var k = (y * w + x) * 4; return sd[k + 3] < 128 ? 0 : ((sd[k] << 16) | (sd[k + 1] << 8) | sd[k + 2]) + 1; }
    function put(x, y, v) { if (!v) return; var k = (y * w * 2 + x) * 4; v -= 1; od[k] = (v >> 16) & 255; od[k + 1] = (v >> 8) & 255; od[k + 2] = v & 255; od[k + 3] = 255; }
    for (var y = 0; y < h; y++) for (var x = 0; x < w; x++) {
      var P = at(x, y), A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
      put(x * 2, y * 2, C === A && C !== D && A !== B ? A : P);
      put(x * 2 + 1, y * 2, A === B && A !== C && B !== D ? B : P);
      put(x * 2, y * 2 + 1, D === C && D !== B && C !== A ? C : P);
      put(x * 2 + 1, y * 2 + 1, B === D && B !== A && D !== C ? D : P);
    }
    og.putImageData(oi, 0, 0);
    return out;
  }
  var wingBigFrames = null;
  function wingsBig() { if (!wingBigFrames) wingBigFrames = wings().map(scale2x); return wingBigFrames; }      // 君王飛行時用的：62×22
  // 安息之臂（V0.8）的手：枯槁的手臂。reach = 從地裡伸出來（手指朝上張開），slam = 整隻手掌捶在地上（從上面看）。畫的時候放大兩倍
  var HANDP = { k: '#14121c', b: '#cfc9b4', B: '#8f8a78', d: '#5c5a52' }, HANDP2 = { k: '#0c0816', b: '#5a4a86', B: '#3a2c5e', d: '#241a40' };
  var handCache = null, shadeCache = {};
  function buildHand(pal) {
    return {
      reach: pix([
        '..k.k.k.k....', '.kbkbkbkbk...', '.kbkbkbkbk...', '.kbkbkbkBk.k.', '.kbkbkbkBkkbk', '.kbkbkbkBkbBk', '.kbbbbbbBkbk.', '.kbbbbbbbbBk.', '.kbBbbbbbBk..',
        '..kbbbbbBk...', '..kBbbbBk....', '...kbbBk.....', '...kbdBk.....', '...kbBBk.....', '...kbbBk.....', '...kbdBk.....', '..kbbbBBk....', '..kbbdbBk....', '..kbbbbBk....'
      ], pal),
      slam: pix([
        '...k..k..k......', '..kbk.kbk.kbk...', '..kbk.kbk.kBk.k.', '..kbk.kbk.kBkkbk', '..kbkkbkkkbkkBk.', '.kkbbbbbbbbbbk..', 'kbkbbdbbbdbbBk..',
        'kbbbbbbbbbbBBk..', '.kbbbbdbbbBBk...', '..kbbbbbBBBk....', '...kkbbBBkk.....', '.....kkkk.......'
      ], pal)
    };
  }
  var charCache = {}, corpseCache = {}, downedCache = {}, layerCache = {};
  PA.Sprites = {
    mk: mk, ctxOf: ctxOf, rng: rng,
    // 地圖底圖不在這裡建：等知道要打哪張地圖，再由 mapLayer(map) 建（每張只建一次）
    init: function () {
      this.supply = buildSupplySprites();
      this.weapons = buildWeapons();
      this.weaponsAlt = buildWeaponsAlt();
      this.grenade = buildGrenades();
      this.splats = buildSplats(); this.splatSheet = splatSheet(this.splats);
    },
    mapLayer: function (map) {
      map = map || PA.MAP;
      if (map.theme === 'shrine' && PA.Shrine) return PA.Shrine.layer(map);      // V0.70（劇本）
      if (map.theme === 'pass' && PA.Frontier) return PA.Frontier.layer(map);      // V0.13：劇本的地圖自己畫（frontier.js）
      if (map.theme === 'yule' && PA.Yuletown) return PA.Yuletown.layer(map);      // V0.22：聖誕街區（yuletown.js）
      if (map.tokyo) return null;                         // V0.60：東京（tokyo.js 自己分層畫）
      if (map.trench && PA.Trench) return PA.Trench.layer(map);      // V0.73：戰壕（trenchwar.js）
      if (map.theme === 'opera' && PA.OperaHouse) return PA.OperaHouse.layer(map);      // V0.54：歌劇院（operahouse.js）
      var key = map.id || 'ruins';
      if (!layerCache[key] || layerCache[key].src !== map) layerCache[key] = { src: map, canvas: buildMapLayer(map) };
      return layerCache[key].canvas;
    },
    themeOf: themeOf,
    // chIdx：角色在 shared/characters.js 清單裡的編號（不給 = 預設角色）。同一個顏色 × 角色 ×（飢餓的）等級只產生一次。
    // lv：「無止境的飢餓」第幾級（V0.7.2；沒有這個被動的角色不用給）：體型照那一級的倍率變大、外觀更猙獰
    // 先把等一下要用的角色圖分格畫好（V0.10；Boss 倒數的時候每一幀叫一次，降臨那一刻才不會卡一下）：全部好了回傳 true
    prep: function (chIdx) {
      var ch = PA.CHARACTERS.at(chIdx || 0), kk = 'k:' + (chIdx || 0);
      if (!ch || !ch.look || !ch.look.knight) { this.char(0, chIdx); return true; }
      if (charCache[kk]) return true;
      if (crew) { want(chIdx || 0, 0, true); return false; }      // V0.74：交給背景執行緒；沒有才一格一格在這裡畫
      var m = knightJobs[kk] || (knightJobs[kk] = PA.Knight.maker(ch.look));
      if (m.step()) this.char(0, chIdx);
      return !!charCache[kk];
    },
    char: function (colorIdx, chIdx, lv) {
      var C = PA.CHARACTERS, ch = C ? C.at(chIdx || 0) : null;
      if (ch && ch.look && ch.look.knight) { var kk = 'k:' + (chIdx || 0); return charCache[kk] || (charCache[kk] = genKnightSheet(ch.look, knightJobs[kk])); }      // 重甲騎士（V0.9.5）
      if (ch && quartOf(ch.look)) return quartSheet(ch.idx, ch.hunger ? Math.max(0, Math.min(ch.hunger.tiers.length, lv || 0)) : 0);      // 最早的四個角色（V0.37）
      if (ch && ch.look && ch.look.tall && PA.Tall) { var tk = 't:' + (chIdx || 0) + (standOn(ch.look) ? ':stand' : ''); return charCache[tk] || (charCache[tk] = genTallSheet(ch.look)); }      // 高個子角色（V0.9.2）：外套顏色固定，不分玩家顏色
      lv = ch && ch.hunger ? Math.max(0, Math.min(ch.hunger.tiers.length, lv || 0)) : 0;
      var k = colorIdx + ':' + (chIdx || 0) + ':' + lv;
      return charCache[k] || (charCache[k] = genCharSheet(colorIdx, lookOf(chIdx), lv, lv ? C.hungerMods(ch.hunger, lv).sizeMult : 1));
    },
    corpse: function (colorIdx, chIdx) { var k = colorIdx + ':' + (chIdx || 0); return corpseCache[k] || (corpseCache[k] = genCorpse(colorIdx, lookOf(chIdx))); },
    downed: function (colorIdx, chIdx) { var k = colorIdx + ':' + (chIdx || 0); return downedCache[k] || (downedCache[k] = genDowned(colorIdx, lookOf(chIdx))); },
    drawChar: drawChar, standOn: standOn, hurtOf: hurtOf, cellPixels: cellPixels, wyrmBody: wyrmBody,
    // 每一幀畫面叫一次（render.js）：用到才算的角色圖（食腐者之王）排隊的那幾格，一次算一格
    tick: function () { for (var i = 0; i < lazies.length; i++) lazies[i].tick(); if (crew === false && todo.length && ++qTick % 5 === 0) step1(); },
    // 一開遊戲就請背景執行緒先算這幾個角色的圖集（排在前面的先算）；沒有背景執行緒的時候回傳還要不要繼續叫（一次算一點）
    warm: function (list) { (list || []).forEach(function (c) { want(c.idx, 0); }); hire(); return crew === false ? step1() : true; },
    has: function (idx) { var k = keyOf(idx, 0); return !k || !!charCache[k]; },
    smart: smart,
    want: want, ready: ready, soon: soon, atlasStat: function () { return { made: count.made, kept: count.kept, here: count.here, hereMs: count.hereMs, sent: count.sent, left: todo.length, crew: crew ? crew.length : 0 }; },
    quartOf: quartOf, artJob: artJob,
    bats: bats, wings: wings, wingsBig: wingsBig,
    hasIcon: function (kind, id) { return !!ICON_ROWS[kind + ':' + id]; },      // 有沒有這個圖示（V0.9.4：角色自己的技能組圖示，沒有就用通用的）
    // V0.8（巫妖）：陰影分身用的剪影（整張角色圖塗成暗紫色）；安息之臂的手（reach 往上伸、slam 捶在地上；dark = 陰影放的那一種）
    shadeSheet: function (colorIdx, chIdx) {
      var k = colorIdx + ':' + (chIdx || 0), c = shadeCache[k];
      if (c) return c;
      var src = this.char(colorIdx, chIdx).white, g;
      c = mk(src.width, src.height); g = ctxOf(c);
      g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#1b1033'; g.fillRect(0, 0, c.width, c.height);
      return (shadeCache[k] = c);
    },
    graveHand: function (dark) {
      if (!handCache) handCache = [buildHand(HANDP), buildHand(HANDP2)];
      return handCache[dark ? 1 : 0];
    },
    weapons: null, weaponsAlt: null, grenade: null, supply: null, splats: null,
    itemIcon: function (kind, sub) { if (!this.weapons) this.init(); return itemIcon(kind, sub); },
    drawIcon: function (canvas, kind, id) { if (!this.weapons) this.init(); drawIcon(canvas, kind, id); },
    S: S, POSES: POSES
  };
})();
