/*
 * PIXEL ARENA - 賭場（V0.56）的像素圖：地板、牆、家具、打光；大地圖的底圖
 *
 * 只算像素，不碰 canvas，Node 也能載入（tools/casino-image.js 畫俯視圖、測試用）。放到畫面上的是 public/js/casino.js。
 * 地圖太大（289×188 格 = 4624×3008 px），不一次畫完：chunk(cx, cy) 算一塊 128×128 px（8×8 格），走到哪裡算到哪裡。
 * 每一塊只看世界座標，所以怎麼切、先算哪一塊，接起來都一樣。
 *
 * 光：先照材質上色，再乘上「那一區的環境光＋附近的燈」（分成幾階、用網點散開）。每一區的環境光、地板、牆都不一樣，遠遠就認得出來。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/casino.js'), Math, [require('./casinoartmore.js'), require('./loungeart.js')]);
  else { root.PA = root.PA || {}; root.PA.CasinoArt = factory(root.PA.CASINO, Math, [root.PA.CasinoArtMore, root.PA.LoungeArt]); }
})(typeof self !== 'undefined' ? self : this, function (C, Math, MORE) {      // Math 當參數傳進來：每個像素要用好幾次，區域變數比全域的快（測試用的假瀏覽器差很多倍）
  'use strict';
  var T = 16, CH = 128, TAU = Math.PI * 2, W = C.W, H = C.H;
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function pal() { return Array.prototype.map.call(arguments, hx); }
  function hash(a, b) { var h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function noise(x, y, s) {
    var fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u) * (1 - v) + (hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u) * v;
  }
  function step(P, v) { return P[Math.max(0, Math.min(P.length - 1, Math.floor(v * P.length)))]; }
  var now = typeof performance !== 'undefined' && performance.now ? function () { return performance.now(); } : function () { return Date.now(); };
  function up(c, k) { return [Math.min(255, c[0] + k), Math.min(255, c[1] + k), Math.min(255, c[2] + k)]; }

  var INK = [14, 11, 18], GOLD = pal('#4d3513', '#7a5520', '#ac7f31', '#d8ad4b', '#f6d983'), WHITE = [255, 250, 238], WOOD = pal('#2c1a12', '#43281a', '#5f3a24', '#80532f', '#a3713f'), STEEL = pal('#3a4049', '#565e69', '#7b8592', '#a5afbb', '#d3dae2'),
    COB = pal('#292d3b', '#353b4b', '#42495a', '#51596c', '#666f83'), ASPH = pal('#1f222c', '#282c37', '#323743', '#3d434f'), MARB = pal('#a58f6d', '#bda681', '#d3be98', '#e7d6b4', '#f4e9d0'), MARB2 = pal('#5b2a2c', '#6e3436', '#824144', '#965356'),
    LUX = pal('#3e1420', '#50192a', '#642234', '#7a2f41', '#944456'), PLUM = pal('#3a1244', '#4b1858', '#5f206d', '#752c84', '#8f3f9d'), SERV = pal('#34332f', '#403f39', '#4d4b43', '#5b584e', '#6b675a'), PAVE = pal('#5a6152', '#676f5d', '#747d69', '#838c76'), SAND = pal('#a97a48', '#b98a55', '#c99a63', '#d7ab74'), GRAS = pal('#2c5a2a', '#356a31', '#3f7a39', '#4d8a42', '#5f9b4e'),
    PARQ = pal('#6a4427', '#7c5130', '#8f603a', '#a37147', '#b78456'), RUG = pal('#4c1d1f', '#5e2527', '#712f2f', '#873f3b'), VIOL = pal('#2e2350', '#3a2c62', '#463676', '#55438a', '#6a57a3'), DARK = pal('#1f1520', '#291b29', '#342332', '#412d3d', '#51394a'), FELT = pal('#0f3c2c', '#144a36', '#1a5a41', '#226b4d', '#2d8060'), SLATE = pal('#262d3b', '#303949', '#3b4557', '#4a5669', '#5f6c82'), TILE = pal('#8e9aa2', '#a7b3ba', '#c0cbd0', '#d8e1e4', '#eef4f4'),
    BRICK = pal('#3b2220', '#4b2b27', '#5c3630', '#6d433a'), GBRK = pal('#272a35', '#323643', '#3e4352', '#4b5162'), FIRE = pal('#ff8a2c', '#ffb648', '#ffe09a', '#fff8e0'), LEAF = pal('#1c4a2c', '#2a663a', '#3b8248', '#56a05a', '#7dbf72'), GLASS = pal('#4a7f9c', '#7fb4cc', '#b6dcea', '#e6f7fc'), RED = pal('#6b1420', '#8f1c2b', '#b52a38', '#d64a4e', '#f08078'), CRM = pal('#b8a98c', '#d6c9ac', '#efe6cf', '#fffaf0');

  // ---- 每一格是什麼（沒開放的樓層整塊是實心的）----
  var G = new Array(W * H), R = new Array(W * H), x, y;
  // V0.59：每一層單獨載入——走到哪一層才把那一層的格子、燈光、擺設排好（need）；floorOf = 這個位置（或最近的）是哪一層
  var SETS = []; function fill(F) { for (y = F.y0; y < F.h; y++) for (x = 0; x < F.w; x++) { var k0 = (F.at[1] + y) * W + F.at[0] + x, A0 = C.roomAt(F.at[0] + x, F.at[1] + y); G[k0] = F.g[y][x]; R[k0] = A0 ? A0.id : ''; } }
  function floorOf(tx, ty) { var b = 0, bd = 1e9; C.floors.forEach(function (F, i) { var dx = Math.max(F.at[0] - tx, 0, tx - F.at[0] - F.w + 1), dy = Math.max(F.at[1] + F.y0 - ty, 0, ty - F.at[1] - F.h + 1), d = Math.max(dx, dy); if (d < bd) { bd = d; b = i; } }); return b; }
  function tile(tx, ty) { return tx < 0 || ty < 0 || tx >= W || ty >= H ? '#' : G[ty * W + tx] || '#'; }
  function room(tx, ty) { return tx < 0 || ty < 0 || tx >= W || ty >= H ? '' : R[ty * W + tx] || ''; }
  function solid(c) { return c === '#'; }

  /*
   * 每一區的樣子：amb 環境光（乘在顏色上）；top 牆的上面、face 牆朝南的那一面（由上到下三種顏色）、trim 牆邊的線、cap 牆面上緣的亮線；sconce 壁燈的顏色（沒有 = 不掛）、every 幾格一盞
   */
  var LOOK = {
    yard: { amb: [0.5, 0.56, 0.84], top: BRICK, face: [BRICK[2], BRICK[1], BRICK[0]], trim: hx('#8a5a4a'), cap: hx('#c08a68'), win: 1 },
    alley: { amb: [0.42, 0.46, 0.64], top: GBRK, face: [GBRK[2], GBRK[1], GBRK[0]], trim: GBRK[3], cap: hx('#6d7690'), bulb: [255, 196, 120], every: 13 },
    hall: { amb: [0.8, 0.74, 0.66], top: pal('#6e5636', '#7d6340', '#8c704b'), face: [MARB[3], MARB[2], MARB[1]], trim: GOLD[3], cap: GOLD[4], sconce: [255, 214, 140], every: 5 },
    north: { amb: [0.62, 0.52, 0.55], top: pal('#2f1620', '#3a1c28', '#462331'), face: [LUX[3], LUX[2], WOOD[2]], trim: GOLD[1], cap: GOLD[3], sconce: [255, 190, 110], every: 6 },
    coin: { amb: [0.78, 0.62, 0.86], top: pal('#2c0f38', '#381447', '#461a57'), face: [PLUM[4], PLUM[2], PLUM[1]], trim: hx('#ff6fc6'), cap: hx('#ffd34d'), neon: hx('#ff58b8'), sconce: [255, 120, 210], every: 7 },
    staffW: { amb: [0.5, 0.46, 0.38], top: pal('#2c2a26', '#35332e', '#3f3c36'), face: [SERV[3], SERV[2], SERV[1]], trim: SERV[4], cap: hx('#8a8370'), pipe: 1, bulb: [255, 206, 120], every: 9 },
    track: { amb: [0.86, 0.9, 0.86], top: pal('#2c4a35', '#355840', '#40674b'), face: [hx('#f2ead2'), hx('#4a7a56'), hx('#3b6447')], trim: hx('#d8ceb0'), cap: WHITE, flag: 1 },
    dining: { amb: [0.72, 0.58, 0.44], top: pal('#3d2416', '#4a2d1c', '#583725'), face: [PARQ[3], WOOD[3], WOOD[2]], trim: GOLD[2], cap: GOLD[4], sconce: [255, 186, 104], every: 6, glass: 1 },
    lounge: { amb: [0.6, 0.44, 0.36], top: pal('#331a15', '#3f211b', '#4c2a22'), face: [WOOD[4], WOOD[3], WOOD[2]], trim: GOLD[1], cap: GOLD[3], sconce: [255, 170, 90], every: 7 },
    link: { amb: [0.6, 0.54, 0.62], top: pal('#2b1c34', '#362442', '#422d50'), face: [VIOL[4], VIOL[2], WOOD[2]], trim: GOLD[1], cap: GOLD[3], sconce: [255, 206, 150], every: 5 },
    auction: { amb: [0.56, 0.5, 0.72], top: pal('#241a40', '#2e214f', '#392b60'), face: [VIOL[4], VIOL[3], VIOL[2]], trim: GOLD[2], cap: GOLD[4], sconce: [220, 190, 255], every: 7, drape: 1 },
    prep: { amb: [0.5, 0.48, 0.44], top: pal('#2c2a26', '#35332e', '#3f3c36'), face: [SERV[3], SERV[2], SERV[1]], trim: SERV[4], cap: hx('#8a8370'), pipe: 1, bulb: [255, 220, 160], every: 6 },
    lift0: { amb: [0.7, 0.76, 0.9], top: pal('#1d2330', '#262d3c', '#303848'), face: [SLATE[4], SLATE[3], SLATE[2]], trim: STEEL[3], cap: STEEL[4], sconce: [200, 226, 255], every: 5 },
    jack: { amb: [0.52, 0.62, 0.54], top: pal('#0e2c22', '#13382b', '#194535'), face: [FELT[4], FELT[2], WOOD[2]], trim: GOLD[2], cap: GOLD[4], sconce: [255, 224, 160], every: 6 },
    bar: { amb: [0.42, 0.35, 0.5], top: pal('#170f18', '#1f1520', '#291c2a'), face: [DARK[4], DARK[2], DARK[1]], trim: hx('#7a4a9a'), cap: hx('#c07ae8'), neon: hx('#9a5cff'), sconce: [255, 150, 90], every: 8 },
    kitchen: { amb: [0.82, 0.86, 0.9], top: pal('#4a525a', '#565f68', '#646e78'), face: [TILE[4], TILE[3], TILE[2]], trim: STEEL[3], cap: WHITE, tiles: 1 },
    staffE: null,
    // ---- 二樓 ----
    gallery: { amb: [0.66, 0.56, 0.5], top: pal('#4a2f22', '#583a2a', '#674634'), face: [CRM[1], CRM[0], WOOD[3]], trim: GOLD[3], cap: GOLD[4], sconce: [255, 206, 130], every: 6 },
    red: { amb: [0.34, 0.22, 0.25], top: pal('#1d0709', '#270a0e', '#320e13'), face: [RED[1], RED[0], hx('#3a0b12')], trim: GOLD[1], cap: GOLD[2], drape: 1 },
    green: { amb: [0.58, 0.78, 0.6], top: pal('#20402f', '#294d39', '#345c45'), face: [GLASS[1], hx('#3f6f60'), hx('#2c5344')], trim: hx('#8fb8a4'), cap: hx('#d8f0e4'), pane: 1, bulb: [200, 255, 190], every: 8 },
    box1: { amb: [0.52, 0.4, 0.5], top: pal('#2a1020', '#35162a', '#421d35'), face: [hx('#8a3f66'), hx('#6b2d4e'), WOOD[2]], trim: GOLD[2], cap: GOLD[3], sconce: [255, 170, 150], every: 5 },
    boss: { amb: [0.62, 0.52, 0.42], top: pal('#2a1a10', '#362216', '#432c1d'), face: [WOOD[4], WOOD[3], WOOD[2]], trim: GOLD[1], cap: GOLD[3], sconce: [255, 200, 120], every: 5 },
    // ---- 頂樓 ----
    long: { amb: [0.44, 0.44, 0.62], top: pal('#12121f', '#191a2b', '#222338'), face: [hx('#3c3d63'), hx('#2a2b48'), hx('#1e1f36')], trim: GOLD[2], cap: GOLD[4], sconce: [255, 220, 170], every: 9 },
    foyer: { amb: [0.56, 0.62, 0.8], top: pal('#1a2130', '#232c3e', '#2d384d'), face: [SLATE[4], SLATE[3], SLATE[2]], trim: GOLD[2], cap: GOLD[4], sconce: [190, 214, 255], every: 4 },
    goddess: { amb: [0.92, 0.66, 0.84], top: pal('#5a2a48', '#6d3659', '#82446c'), face: [hx('#ffd3ee'), hx('#f09aca'), hx('#c0669c')], trim: hx('#fff0fa'), cap: WHITE, sconce: [255, 170, 226], every: 5 },
    roof: { amb: [0.42, 0.47, 0.72], top: pal('#2b303c', '#353b49', '#404757'), face: [hx('#4a5264'), hx('#3b4252'), hx('#2e3442')], trim: hx('#6d7690'), cap: hx('#8d97b2') },
    // ---- 地下室 ----
    hallB: { amb: [0.44, 0.44, 0.42], top: pal('#25282b', '#2d3134', '#373b3f'), face: [hx('#5d6468'), hx('#4c5256'), hx('#3c4145')], trim: hx('#71797d'), cap: hx('#8b9498'), pipe: 1, bulb: [255, 206, 130], every: 8 },
    guard: { amb: [0.68, 0.74, 0.8], top: pal('#27313a', '#303c47', '#3b4955'), face: [STEEL[4], STEEL[2], hx('#4d6a86')], trim: STEEL[3], cap: WHITE, bulb: [225, 240, 255], every: 5 },
    watch: { amb: [0.34, 0.42, 0.5], top: pal('#161d24', '#1d262f', '#26313c'), face: [hx('#34424f'), hx('#28343f'), hx('#1e2831')], trim: hx('#3fa9bd'), cap: hx('#57d5c8') },
    cell1: { amb: [0.3, 0.3, 0.36], top: pal('#1b1c22', '#22242b', '#2b2d36'), face: [hx('#4b4a52'), hx('#3c3b43'), hx('#2e2d35')], trim: hx('#55545e'), cap: hx('#6a6974'), crack: 1 },
    vault: { amb: [0.74, 0.76, 0.74], top: pal('#2c3230', '#363d3a', '#424a46'), face: [STEEL[3], STEEL[2], STEEL[1]], trim: STEEL[4], cap: WHITE, rivet: 1, bulb: [240, 250, 255], every: 6 },
    inner: { amb: [0.7, 0.66, 0.5], top: pal('#2c3230', '#363d3a', '#424a46'), face: [STEEL[2], STEEL[1], STEEL[0]], trim: GOLD[2], cap: GOLD[4], rivet: 1, bulb: [255, 226, 150], every: 6 }
  };
  LOOK.staffE = LOOK.staff2 = LOOK.staffW; LOOK.landing = LOOK.gallery; LOOK.box2 = LOOK.box3 = LOOK.box4 = LOOK.box1; LOOK.cell2 = LOOK.cell1; LOOK.pipes = LOOK.hallB; LOOK.liftB = LOOK.foyer;
  var VOIDC = pal('#14111b', '#17141f', '#1b1723'), DEF = LOOK.staffW;
  // 這一格牆屬於哪一區的樣子：先看南邊（看得到牆面），再看北、東、西，最後看斜角；都沒有 = 建築內部的實心部分
  var AR = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1], [1, -1], [-1, -1]], WS = new Array(W * H);
  function wallOf(tx, ty) {
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return null; var k = ty * W + tx; if (WS[k] !== undefined) return WS[k]; var i, c, r;
    for (i = 0; i < 8; i++) { c = tile(tx + AR[i][0], ty + AR[i][1]); if (solid(c)) continue; r = room(tx + AR[i][0], ty + AR[i][1]); if (r && LOOK[r]) return (WS[k] = r); if (c === 'D' || c === 'n' || c === 'j' || c === 'b') { r = nearRoom(tx + AR[i][0], ty + AR[i][1]); if (r) return (WS[k] = r); } }
    return (WS[k] = null);
  }
  function nearRoom(tx, ty) { for (var d = 1; d < 12; d++) for (var i = 0; i < 4; i++) { var r = room(tx + AR[i][0] * d, ty + AR[i][1] * d); if (r && LOOK[r]) return r; } return ''; }
  function ambOf(tx, ty) { var r = room(tx, ty), l; if (!r) { r = solid(tile(tx, ty)) ? wallOf(tx, ty) : nearRoom(tx, ty); } l = LOOK[r]; return l ? l.amb : [0.6, 0.6, 0.7]; }

  // ================================================================== 地板
  var HALL = C.byId.hall, F0 = C.floors[0], HX = (F0.at[0] + 75) * T, HY = (F0.at[1] + 72) * T, TRX = (F0.at[0] + 37) * T, TRY = (F0.at[1] + 15.5) * T;
  // 溫室的石板小路（其他地方是草：踩上去沒有腳步聲，見 grass()）
  function slab(px, py) { var gx = px - (C.floors[1].at[0] + 55.4) * T, gy = (py - (C.floors[1].at[1] + 11.6) * T) * 1.5, r2 = Math.sqrt(gx * gx + gy * gy) + noise(px, py, 22) * 26; return (r2 > 118 && r2 < 158) || (Math.abs(gy + 26) < 22 + noise(px, 5, 17) * 9 && gx < -118) || (Math.abs(gx + 108 - noise(3, py, 19) * 12) < 22 && gy > 110); }
  var HUSH = { quiet: 1, hotel: 1, library: 1, suite1: 1, suite2: 1, suite3: 1, suite4: 1, suite5: 1 };      // V0.59：四樓的地毯很厚，走路沒有聲音
  function grass(x, y) { var r = room(x >> 4, y >> 4); return !!HUSH[r] || r === 'green' && !slab(Math.round(x), Math.round(y)); }
  function floorAt(px, py, ch) {
    var tx = px >> 4, ty = py >> 4, lx = px & 15, ly = py & 15, n = noise(px, py, 19) * 0.6 + noise(px + 700, py, 6) * 0.4, s = hash(px, py), c, u, v, a, d, k;
    switch (ch) {
      case 'o': case 'y':                                  // 石板路：大小不一的石塊，濕濕的反光
        a = ch === 'y' ? ASPH : COB; k = Math.floor(py / 9); u = px + (k & 1) * 7 + Math.floor(hash(k, 5) * 5); v = Math.floor(u / 14); c = step(a, 0.12 + hash(v, k) * 0.45 + n * 0.3 + s * 0.06);
        if (py % 9 === 0 || u % 14 === 0) c = a[0]; else if ((py % 9 === 1 || u % 14 === 1) && hash(v, k + 9) > 0.35) c = a[Math.min(a.length - 1, 3)]; if (n > 0.66 && s > 0.6) c = up(c, 16); return c;
      case 'h':                                            // 大理石：米白和酒紅的格子，中間是女神像的圓形徽章
        u = px - HX; v = py - HY; d = Math.sqrt(u * u + v * v);
        if (d < 150) {
          a = Math.atan2(v, u); k = Math.abs(((a / TAU * 16) % 1 + 1) % 1 - 0.5) * 2;
          if (d > 144 || (d > 104 && d < 109) || (d > 56 && d < 60)) return s > 0.5 ? GOLD[3] : GOLD[2];
          if (d > 109) return ((Math.floor(a / TAU * 32) & 1) ? step(MARB, 0.25 + n * 0.6) : step(MARB2, 0.1 + n * 0.8));
          if (d > 60) return d < 60 + k * 42 ? (k > 0.55 ? GOLD[2 + (s > 0.6 ? 1 : 0)] : step(MARB2, 0.2 + n * 0.7)) : step(MARB, 0.3 + n * 0.6);
          return step(MARB, 0.15 + n * 0.5);
        }
        u = Math.floor((px + py) / 24); v = Math.floor((px - py + 8192) / 24); c = ((u + v) & 1) ? step(MARB, 0.2 + n * 0.6) : step(MARB, 0.02 + n * 0.45); if ((px + py) % 24 === 0 || (px - py + 8192) % 24 === 0) c = MARB[0]; if (hash(u * 7, v) > 0.9) c = step(MARB2, 0.2 + n * 0.8);
        if (Math.abs(noise(px, py, 23) - 0.5) < 0.012) c = MARB[1]; return c;
      case 'n': {                                          // 會員走的長廊：深色木地板，中間一條酒紅地毯，金色的邊
        for (k = 0; k < 8; k++) { if (solid(tile(tx, ty - k - 1)) || solid(tile(tx, ty + k + 1)) || solid(tile(tx - k - 1, ty)) || solid(tile(tx + k + 1, ty))) break; }
        d = edge(px, py, 26); if (d >= 20) { d -= 20; if (d < 1 || d === 3) return GOLD[3]; if (d < 4) return GOLD[1]; u = (px + py) % 26; v = (px - py + 8192) % 26; c = step(LUX, 0.15 + n * 0.45 + s * 0.1); if (u === 0 || v === 0) c = LUX[0]; if (u > 10 && u < 16 && v > 10 && v < 16) c = u === 13 || v === 13 ? GOLD[2] : LUX[3]; return c; }
        k = py >> 2; c = WOOD[1 + Math.floor(hash(k, (px + hash(k, 7) * 80) / 44 | 0) * 2.4)]; if ((py & 3) === 3) c = WOOD[0]; return c; }
      case 'c':                                            // 硬幣廳：又吵又俗的地毯——紫底、金色和青色的圈圈
        u = ((px % 48) + 48) % 48 - 24; v = ((py + (Math.floor(px / 48) & 1) * 24) % 48 + 48) % 48 - 24; d = Math.sqrt(u * u + v * v); c = step(PLUM, 0.1 + n * 0.45 + s * 0.1);
        if (d > 17 && d < 20) c = s > 0.25 ? hx2('#d89a2e') : PLUM[0]; else if (d > 11 && d < 13) c = hx2('#2f9c98'); else if (d < 4) c = d < 2 ? hx2('#ffd34d') : hx2('#c43a8a'); else if (d > 20 && ((Math.abs(u) + Math.abs(v)) % 11) < 2) c = hx2('#8a2f7a'); return c;
      case 'u': c = step(SERV, 0.12 + n * 0.55 + s * 0.12); if (px % 48 === 0 || py % 48 === 0) c = SERV[0]; if (noise(px, py, 37) > 0.7) c = step(SERV, 0.02 + n * 0.3); if (Math.abs(noise(px + 50, py, 29) - 0.5) < 0.01) c = SERV[0]; return c;
      case 'r': u = Math.floor(px / 16); v = Math.floor(py / 16); c = step(PAVE, 0.15 + hash(u, v) * 0.4 + n * 0.3); if (lx === 0 || ly === 0) c = PAVE[0]; if (s > 0.9975) c = CRM[2]; return c;      // 看台前面的地磚，掉著幾張廢票
      case 's': case 'f': c = step(SAND, 0.12 + n * 0.6 + s * 0.16); u = px - TRX; v = (py - TRY) * 1.56; d = Math.sqrt(u * u + v * v); if (Math.floor(d) % 23 < 1 && s > 0.35) c = SAND[0]; if (hash(px >> 1, py >> 1) > 0.985) c = SAND[0]; return c;
      case 'g': c = step(GRAS, 0.15 + n * 0.4 + s * 0.14 + ((Math.floor(px / 20) & 1) ? 0.14 : 0)); if (s > 0.994) c = hash(px, 3) > 0.5 ? hx2('#f2e48a') : hx2('#f4f0f4'); return c;      // 修剪過的草地：一條深一條淺
      case 'e': u = ((px + py) >> 3); v = ((px - py + 8192) >> 3); k = ((u >> 1) + (v >> 1)) & 1; c = PARQ[1 + Math.floor(hash(k ? u : u >> 1, k ? v >> 1 : v) * 2.6)]; if (((px + py) & 7) === 0 || ((px - py + 8192) & 7) === 0) c = PARQ[0]; if (n > 0.72) c = up(c, 8); return c;      // 人字拼的木地板
      case 'l': d = edge(px, py, 30); if (d > 9) { d -= 9; if (d < 2 || (d > 4 && d < 6)) return GOLD[2]; u = Math.abs((px % 32) - 16); v = Math.abs((py % 32) - 16); c = step(RUG, 0.15 + n * 0.5 + s * 0.1); if (u + v === 12 || u + v === 13) c = GOLD[1]; if (u + v < 4) c = hx2('#2f4a63'); return c; } k = py >> 2; c = WOOD[2 + Math.floor(hash(k, (px + k * 17) / 36 | 0) * 1.9)]; if ((py & 3) === 3) c = WOOD[1]; return c;
      case 'a': c = step(VIOL, 0.1 + n * 0.5 + s * 0.1); u = px % 32; v = py % 32; if ((u === 16 && Math.abs(v - 16) < 5) || (v === 16 && Math.abs(u - 16) < 5) || (Math.abs(u - 16) === Math.abs(v - 16) && Math.abs(u - 16) < 3)) c = GOLD[1]; if (u === 0 && v % 2 === 0 || v === 0 && u % 2 === 0) c = VIOL[0]; return c;
      case 'b': k = py >> 3; c = DARK[1 + Math.floor(hash(k, (px + hash(k, 3) * 90) / 52 | 0) * 2.6)]; if ((py & 7) === 7) c = DARK[0]; if (n > 0.7) c = up(c, 9); if ((px + Math.floor(hash(k, 3) * 90)) % 52 === 0) c = DARK[0]; return c;
      case 'j': c = step(FELT, 0.1 + n * 0.45 + s * 0.1); u = tx % 4 * 16 + lx; v = ty % 4 * 16 + ly; k = ((tx >> 2) + (ty >> 2)) & 3; if (suit(k, u - 32, v - 32)) c = FELT[3]; if (u === 0 || v === 0) c = FELT[0]; return c;      // 綠地毯，織著四種花色
      case 'v': u = Math.floor(px / 32); v = Math.floor(py / 32); c = step(SLATE, 0.12 + n * 0.45 + ((u + v) & 1) * 0.16); if (px % 32 === 0 || py % 32 === 0) c = STEEL[2]; if (Math.abs(noise(px, py, 21) - 0.5) < 0.012) c = SLATE[4]; return c;
      case 'k': u = Math.floor(px / 8); v = Math.floor(py / 8); c = ((u + v) & 1) ? step(TILE, 0.45 + n * 0.4) : step(TILE, 0.18 + n * 0.35); if ((px & 7) === 0 || (py & 7) === 0) c = TILE[0]; if (noise(px, py, 31) > 0.74) c = step(TILE, 0.05 + n * 0.4); return c;
      case 't': {                                          // 台階：室外的石階、大廳往二樓的大樓梯（中間一條紅毯）
        var out = room(tx, ty) === 'yard', x0 = (F0.at[0] + 68) * T, w = 14 * T, e = Math.min(px - x0, x0 + w - 1 - px); k = py & 7; if (C.floorAt(px, py) !== F0) { x0 = (C.floors[1].at[0] + 32) * T; w = 4 * T; e = Math.min(px - x0, x0 + w - 1 - px) + 38; } c = out ? step(COB, 0.45 + n * 0.3) : step(MARB, 0.25 + n * 0.4 + k / 26); if (k === 0) c = out ? up(COB[4], 26) : MARB[4]; if (k === 7) c = out ? COB[0] : MARB[0];
        if (!out && e > 40) { c = step(RED, 0.2 + n * 0.25 + k / 24); if (k === 0) c = RED[3]; if (k === 7) c = RED[0]; if (e < 44) c = GOLD[k === 7 ? 1 : 3]; } if (!out && e < 6 && w > 100) c = e < 1 || e === 5 ? GOLD[1] : GOLD[3]; return c; }
      case 'i':                                            // 迴廊：米色大理石，靠牆一條酒紅的地毯
        u = Math.floor(px / 24); v = Math.floor(py / 24); c = step(MARB, 0.08 + hash(u, v) * 0.25 + n * 0.45); if (px % 24 === 0 || py % 24 === 0) c = GOLD[1]; if (Math.abs(noise(px, py, 23) - 0.5) < 0.012) c = MARB[0];
        d = edge(px, py, 60); if (d > 14 && d < 44) { if (d < 17 || d > 41) return d === 15 || d === 42 ? GOLD[3] : GOLD[1]; c = step(LUX, 0.25 + n * 0.45 + s * 0.1); if ((px + py) % 18 === 0 || (px - py + 8192) % 18 === 0) c = LUX[0]; } return c;
      case 'd': u = ((px % 40) + 40) % 40 - 20; v = ((py + (Math.floor(px / 40) & 1) * 20) % 40 + 40) % 40 - 20; d = Math.abs(u) + Math.abs(v); c = step(RED, 0.02 + n * 0.32 + s * 0.05); if (d < 4) c = GOLD[2]; else if (d > 12 && d < 15) c = RED[2]; else if (u * u + v * v > 290 && u * u + v * v < 330) c = RED[0]; return c;      // 紅廳：深紅的提花地毯
      case 'w': {                                          // 溫室：草、青苔石板的小路，繞著池塘
        if (slab(px, py)) { k = Math.floor(py / 11); u = Math.floor((px + (k & 1) * 8) / 16); c = step(PAVE, 0.12 + hash(u, k) * 0.5 + n * 0.25); if (py % 11 === 0 || (px + (k & 1) * 8) % 16 === 0) c = LEAF[0]; if (noise(px, py, 13) > 0.7) c = LEAF[1]; return c; }
        c = step(GRAS, 0.06 + n * 0.62 + s * 0.2); if (s > 0.985) c = [hx2('#f2a0c8'), hx2('#f6e27a'), hx2('#d8e8ff')][Math.floor(hash(px, 7) * 3)]; if (noise(px, py, 9) > 0.78) c = LEAF[0]; return c; }
      case 'p': u = Math.abs((px % 24) - 12); v = Math.abs((py % 24) - 12); c = step(pal2.plum, 0.12 + n * 0.5 + s * 0.08); if (u + v === 12) c = pal2.plum[0]; if (u + v < 3) c = GOLD[2]; return c;      // 包廂：厚厚的絨毯
      case 'm': d = edge(px, py, 46); if (d > 34) { d -= 34; if (d < 2) return GOLD[2]; c = step(pal2.navy, 0.2 + n * 0.5); if ((px + py) % 14 === 0 || (px - py + 8192) % 14 === 0) c = pal2.navy[0]; return c; } k = py >> 2; c = WOOD[1 + Math.floor(hash(k, (px + hash(k, 7) * 80) / 40 | 0) * 2.8)]; if ((py & 3) === 3) c = WOOD[0]; return c;
      case 'q': u = Math.floor(px / 32); v = Math.floor(py / 32); c = step(pal2.onyx, 0.08 + n * 0.5 + ((u + v) & 1) * 0.12); if (px % 32 === 0 || py % 32 === 0) c = GOLD[1]; a = Math.abs(noise(px, py, 31) - 0.5); if (a < 0.008) c = GOLD[2]; else if (a < 0.02) c = pal2.onyx[3]; return c;      // 長桌廳：磨亮的黑色大理石，金色的紋路
      case 'z': u = px - (C.floors[2].at[0] + 33) * T; v = py - (C.floors[2].at[1] + 24) * T; d = Math.sqrt(u * u + v * v); a = Math.atan2(v, u); k = Math.abs(((a / TAU * 12) % 1 + 1) % 1 - 0.5) * 2; c = step(pal2.rose, 0.25 + n * 0.55); if (d < 88) { if (d > 84 || (d > 50 && d < 53)) c = GOLD[4]; else if (d > 53 && d < 53 + k * 30) c = k > 0.5 ? WHITE : pal2.rose[4]; else if (d > 53) c = step(pal2.rose, 0.05 + n * 0.4); } else if (Math.floor((px + py) / 12) % 2 === 0) c = up(c, 8); return c;
      case 'x': c = step(pal2.tar, 0.1 + n * 0.6 + s * 0.18); if (px % 64 === 0 || (px + 1) % 64 === 0) c = pal2.tar[0]; if (py % 96 === 0) c = pal2.tar[0]; a = noise(px, py, 41); if (a > 0.7) { c = a > 0.72 ? [24, 34, 66] : hx2('#5d6d99'); if (s > 0.985) c = hx2('#93a6d8'); } return c;      // 屋頂：瀝青防水布、幾攤積水
      case 'Z': c = step(pal2.crud, 0.08 + n * 0.6 + s * 0.12); if (Math.abs(noise(px + 9, py, 17) - 0.5) < 0.014) c = pal2.crud[0]; if (noise(px, py, 33) > 0.72) c = step(pal2.crud, 0.02 + n * 0.25); if (s > 0.996) c = hx2('#6b2a2a'); return c;
      case 'G': u = Math.floor(px / 12); v = Math.floor(py / 12); c = ((u + v) & 1) ? step(STEEL, 0.34 + n * 0.3) : step(pal2.navy, 0.45 + n * 0.4); if (px % 12 === 0 || py % 12 === 0) c = STEEL[0]; return c;
      case 'M': u = Math.floor(px / 20); v = Math.floor(py / 20); c = step(pal2.onyx, 0.22 + hash(u, v) * 0.28 + n * 0.2); if (px % 20 === 0 || py % 20 === 0) c = pal2.onyx[0]; if ((px % 20 - 10) * (px % 20 - 10) + (py % 20 - 10) * (py % 20 - 10) < 5 && hash(u, v + 5) > 0.5) c = INK; return c;
      case 'V': u = px % 10; v = py % 10; c = step(STEEL, 0.2 + n * 0.32 + s * 0.05); if ((Math.floor(px / 10) + Math.floor(py / 10)) & 1 ? u === v && u > 2 && u < 8 : u + v === 9 && u > 2 && u < 8) c = up(c, 26); if (px % 80 === 0 || py % 80 === 0) c = STEEL[0]; return c;      // 金庫：花紋鋼板
      case '~': if (tx >= C.floors[5].at[0]) return city(px, py); return [8, 7, 12];                         // 挑空：大廳的畫面是動的，另外畫（casino.js）
      case 'D': d = doorway(tx, ty); c = step(d === 'u' ? SERV : MARB, 0.2 + n * 0.5); if (d !== 'u' && (lx === 0 || ly === 0 || lx === 15 || ly === 15)) c = GOLD[1]; return c;
    }
    for (k = 0; k < MX.length; k++) { c = MX[k].floor(px, py, ch, n, s); if (c) return c; } return VOIDC[1];
  }
  var HX2 = {}; function hx2(s) { return HX2[s] || (HX2[s] = hx(s)); }
  function doorway(tx, ty) { for (var i = 0; i < 4; i++) { var c = tile(tx + AR[i][0], ty + AR[i][1]); if ('ukGMZV'.indexOf(c) >= 0) return 'u'; } return 'm'; }
  // 離最近的牆幾 px（最多算到 m）
  function edge(px, py, m) { var d = m, tx = px >> 4, ty = py >> 4, i, r = (m >> 4) + 1; for (i = 0; i <= r; i++) { if (solid(tile(tx - i, ty))) { d = Math.min(d, px - ((tx - i + 1) << 4)); break; } } for (i = 0; i <= r; i++) { if (solid(tile(tx + i, ty))) { d = Math.min(d, ((tx + i) << 4) - 1 - px); break; } } for (i = 0; i <= r; i++) { if (solid(tile(tx, ty - i))) { d = Math.min(d, py - ((ty - i + 1) << 4)); break; } } for (i = 0; i <= r; i++) { if (solid(tile(tx, ty + i))) { d = Math.min(d, ((ty + i) << 4) - 1 - py); break; } } return d; }
  // 黑桃、紅心、梅花、方塊
  function suit(k, x, y) {
    var a = Math.abs(x); if (k === 3) return a + Math.abs(y) * 0.72 < 8; if (k === 1) return y < 0 ? (a - 4) * (a - 4) + (y + 2) * (y + 2) < 24 : a < 9 - y * 0.95 && y < 9; if (k === 0) return y > 5 ? a < 1 + (y - 5) * 0.7 && y < 9 : (y > -1 ? (a - 4) * (a - 4) + (y - 1) * (y - 1) < 24 : a < 9 + y * 0.95 && y > -9);
    return y > 4 ? a < 1 + (y - 4) * 0.7 && y < 9 : a * a + (y + 5) * (y + 5) < 17 || (a - 5) * (a - 5) + (y - 1) * (y - 1) < 17;
  }

  // ================================================================== 燈
  var LIGHTS = [], MX = [];                                // MX：V0.58、V0.59 的擺設和新區域（casinoartmore.js、loungeart.js）
  function light(px, py, r, a, q) { LIGHTS.push([px, py, r, a, q || [255, 200, 130]]); }
  var P = C.props.filter(function (o) { return o.open; });
  function propLight(o) {
    var i, n;
    switch (o.t) {
      case 'lamp': light(o.x, o.y, 122, 1.35, [255, 186, 92]); break;
      case 'vend': light(o.x, o.y + 16, 46, 0.7, [140, 220, 255]); break; case 'vendbad': light(o.x, o.y + 16, 40, 0.5, [255, 130, 110]); break;
      case 'neon': n = Math.round(o.w / 56); for (i = 0; i < n; i++) light(o.x - o.w / 2 + (i + 0.5) * o.w / n, o.y + 26, 74, 0.62, o.x > HX + 200 ? [120, 220, 255] : (o.x < HX - 200 ? [255, 180, 80] : [255, 90, 190])); break;
      case 'chandelier': light(o.x, o.y, 330, 0.85, [255, 220, 160]); light(o.x, o.y, 120, 0.3, [255, 236, 190]); break;
      case 'slots': n = Math.max(1, Math.round(Math.max(o.w, o.h) / 48)); for (i = 0; i < n; i++) light(o.w > o.h ? o.x - o.w / 2 + (i + 0.5) * o.w / n : o.x, o.w > o.h ? o.y : o.y - o.h / 2 + (i + 0.5) * o.h / n, 62, 0.62, i & 1 ? [120, 240, 255] : [255, 214, 90]); break;
      case 'dice': light(o.x, o.y, 58, 0.72, [255, 226, 170]); break; case 'roul': light(o.x, o.y, 62, o.f || o.y < (F0.at[1] + 34) * T ? 0.62 : 0.76, [255, 230, 180]); break; case 'cardt': light(o.x, o.y, 58, 0.72, [255, 224, 170]); break; case 'bigwheel': light(o.x, o.y, 84, 0.95, [255, 222, 140]); break; case 'jackt': light(o.x, o.y + 6, 62, 0.8, [255, 236, 190]); break; case 'dine': light(o.x, o.y, 44, 0.62, [255, 190, 100]); break; case 'cart': light(o.x, o.y + 12, 46, 0.6, [255, 220, 130]); break;
      case 'fire': light(o.x, o.y + 20, 104, 1.05, [255, 150, 70]); break; case 'barc': light(o.x, o.y + 30, 128, 1.15, [255, 170, 90]); break; case 'stage': light(o.x, o.y, 78, 0.95, [200, 150, 255]); break; case 'table': light(o.x, o.y, 42, 0.7, [255, 160, 84]); break;
      case 'podium': light(o.x, o.y, 92, 1, [255, 232, 180]); break; case 'stove': light(o.x, o.y, 44, 0.3, [255, 170, 90]); break; case 'fountain': light(o.x, o.y, 90, 0.45, [170, 220, 255]); break; case 'board': light(o.x - 14, o.y, 56, 0.6, [255, 230, 150]); break;
      case 'pool': if (o.f === 1) light(o.x, o.y, 118, 1.5, [255, 214, 140]); else light(o.x, o.y, 62, 1.15, [255, 220, 160]); break; case 'wheel': light(o.x, o.y, 96, 0.5, [255, 190, 236]); break; case 'sign': for (i = 0; i < 4; i++) light(o.x - o.w / 2 + (i + 0.5) * o.w / 4, o.y - 14, 92, 0.85, [255, 90, 160]); break;
      case 'screens': for (i = 0; i < 4; i++) light(o.x - o.w / 2 + (i + 0.5) * o.w / 4, o.y + 22, 70, 0.8, [90, 230, 220]); break; case 'longt': for (i = 0; i < 4; i++) light(o.x - o.w / 2 + (i + 0.5) * o.w / 4, o.y, 76, 0.85, [255, 214, 150]); break; case 'pond': light(o.x, o.y, 110, 0.4, [170, 230, 255]); break; case 'desk': light(o.x, o.y, 52, 0.6, [255, 220, 150]); break; case 'cash': light(o.x, o.y, 40, 0.4, [255, 220, 110]); break;
      case 'counter': light(o.x, o.y + (o.w > o.h ? 10 : 0), 56, 0.45, [255, 210, 140]); break; case 'statue': light(o.x, o.y, 96, 0.35, [255, 240, 200]); break; case 'dark': light(o.x, o.y, 58, -0.55, [255, 255, 255]); break;
      default: for (i = 0; i < MX.length; i++) MX[i].light(o, light);
    }
  }
  function roomLight(fi) {                                           // 賽馬場的投光燈、廚房和電梯廳的頂燈、餐廳落地窗透進來的月光
    var ox = F0.at[0] * T, oy = F0.at[1] * T, i; if (fi === 0) { [[18, 5], [56, 5], [18, 27], [56, 27], [37, 4], [37, 28]].forEach(function (q) { light(ox + q[0] * T, oy + q[1] * T, 210, 0.5, [255, 250, 225]); });
    for (i = 0; i < 5; i++) light(ox + 101.5 * T, oy + (33 + i * 7) * T, 92, 0.5, [236, 246, 255]); [127, 134].forEach(function (q) { light(ox + q * T, oy + 33 * T, 74, 0.6, [210, 230, 255]); }); for (i = 0; i < 6; i++) light(ox + (68.5 + i * 5) * T, oy + 15 * T, 62, 0.42, [130, 170, 255]); }
    // 樓上樓下：梯廳、頂樓前廳、金庫、會員電梯廳的頂燈；長桌廳落地窗的月光；溫室的月光
    [[1, 35.5, 6, 92, 0.6, [255, 220, 170]], [1, 36, 14, 92, 0.6, [255, 220, 170]], [2, 34.5, 6, 88, 0.55, [200, 220, 255]], [2, 34.5, 14, 88, 0.55, [200, 220, 255]], [3, 57, 24.5, 70, 0.6, [210, 230, 255]], [3, 36, 25, 100, 0.4, [235, 245, 255]], [3, 48, 25, 100, 0.4, [235, 245, 255]], [3, 36, 34, 100, 0.45, [255, 226, 150]], [3, 47, 34, 100, 0.45, [255, 226, 150]], [3, 18.5, 9.5, 110, 0.4, [225, 240, 255]], [1, 47, 6, 150, 0.35, [190, 240, 255]], [1, 62, 15, 150, 0.35, [190, 240, 255]], [1, 61.5, 31, 96, 0.4, [255, 214, 150]]].forEach(function (q) { var F = C.floors[q[0]]; if (q[0] === fi) light((F.at[0] + q[1]) * T, (F.at[1] + q[2]) * T, q[3], q[4], q[5]); });
    if (fi === 2) for (i = 0; i < 6; i++) light((C.floors[2].at[0] + 3.5 + i * 5) * T, (C.floors[2].at[1] + 18.6) * T, 76, 0.42, [130, 160, 255]);
  }
  // 壁燈、燈泡：掛在朝南的牆面上
  var SCONCE = [];
  function sconces(F, P) {
  for (y = F.at[1] + F.y0; y < F.at[1] + F.h; y++) for (x = F.at[0]; x < F.at[0] + F.w; x++) {
    if (!solid(tile(x, y)) || solid(tile(x, y + 1)) || !solid(tile(x - 1, y)) || !solid(tile(x + 1, y)) || tile(x, y + 1) === 'D' || tile(x - 1, y + 1) === 'D' || tile(x + 1, y + 1) === 'D') continue;
    var rr = room(x, y + 1), L0 = LOOK[rr]; if (!L0) continue; var col = L0.sconce || L0.bulb; if (!col || (x + (y % 3)) % L0.every !== 2) continue;
    if (P.some(function (o) { return !o.soft && Math.abs(o.x - x * T - 8) < o.w / 2 + 8 && o.y - o.h / 2 < y * T + 34 && o.y > y * T; })) continue;
    SCONCE.push([x * T + 8, y * T + 9, L0.sconce ? 1 : 0, rr]); light(x * T + 8, y * T + 22, L0.sconce ? 66 : 74, L0.sconce ? 0.7 : 0.85, col);
  }
  // 東、西兩面牆和中間沒有牆面的窄通道也要有燈：員工通道每隔幾格一顆燈泡
  F.areas.forEach(function (A) { if (A.kind !== 'staff' && A.id !== 'alley') return; A.rects.forEach(function (r) { if (r[3] - r[1] < 8) return; for (var j = r[1] + 5; j < r[3] - 1; j += A.id === 'alley' ? 11 : 8) { var bx = (F.at[0] + (A.id === 'alley' ? r[2] : (r[0] + r[2] + 1) / 2)) * T + (A.id === 'alley' ? 12 : 0), by = (F.at[1] + j) * T; SCONCE.push([bx, by, 2, A.id]); light(bx - (A.id === 'alley' ? 8 : 0), by, 62, 0.8, [255, 204, 120]); } }); });
  }

  // ================================================================== 一塊
  function Pix(x0, y0, w, h) {
    var d = new Uint8ClampedArray(w * h * 4), Q = {
      w: w, h: h, d: d, x0: x0, y0: y0,
      put: function (px, py, q, a) { px = Math.round(px) - x0; py = Math.round(py) - y0; if (px < 0 || py < 0 || px >= w || py >= h) return; var k = (py * w + px) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = a === undefined ? 255 : a; },
      mix: function (px, py, q, a) { px = Math.round(px) - x0; py = Math.round(py) - y0; if (px < 0 || py < 0 || px >= w || py >= h) return; var k = (py * w + px) * 4; d[k] += (q[0] - d[k]) * a; d[k + 1] += (q[1] - d[k + 1]) * a; d[k + 2] += (q[2] - d[k + 2]) * a; },
      rect: function (px, py, a, b, q) { px = Math.round(px); py = Math.round(py); a = Math.round(a); b = Math.round(b); var i0 = Math.max(0, px - x0), i1 = Math.min(w, px - x0 + a), j1 = Math.min(h, py - y0 + b), i, j, k; for (j = Math.max(0, py - y0); j < j1; j++) for (i = i0; i < i1; i++) { k = (j * w + i) * 4; d[k] = q[0]; d[k + 1] = q[1]; d[k + 2] = q[2]; d[k + 3] = 255; } },
      shade: function (px, py, a, b, s) { px = Math.round(px); py = Math.round(py); for (var j = 0; j < b; j++) for (var i = 0; i < a; i++) Q.mix(px + i, py + j, INK, s); },
      disc: function (cx, cy, r, f) { for (var j = -Math.ceil(r); j <= r; j++) for (var i = -Math.ceil(r); i <= r; i++) { var q = i * i + j * j; if (q <= r * r) f(cx + i, cy + j, Math.sqrt(q) / r, i, j); } },
      oval: function (cx, cy, rx, ry, f) { for (var j = -Math.ceil(ry); j <= ry; j++) for (var i = -Math.ceil(rx); i <= rx; i++) { var q = i * i / rx / rx + j * j / ry / ry; if (q <= 1) f(cx + i, cy + j, Math.sqrt(q), i, j); } },
      line: function (ax, ay, bx, by, q) { var n = Math.max(1, Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)))), i; for (i = 0; i <= n; i++) Q.put(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, q); }
    };
    return Q;
  }
  // 玻璃牆（經理室的單向玻璃、長桌廳的落地窗）；頂樓四周往下看是整座城市的夜景
  var GLASSY = new Uint8Array(W * H); function glaze(F) { F.notes.forEach(function (n) { if (n.t !== 'glass') return; for (var j = n.r[1]; j <= n.r[3]; j++) for (var i = n.r[0]; i <= n.r[2]; i++) if (solid(tile(F.at[0] + i, F.at[1] + j))) GLASSY[(F.at[1] + j) * W + F.at[0] + i] = 1; }); }
  function pane(px, py, tx, ty) { var hz = GLASSY[ty * W + tx - 1] || GLASSY[ty * W + tx + 1], hz2 = hz && !(GLASSY[(ty - 1) * W + tx] || GLASSY[(ty + 1) * W + tx]), u = hz2 ? px : py, v = hz2 ? py & 15 : px & 31, m = hz2 ? 16 : 32; if (v < 2 || v > m - 3) return GOLD[v < 1 || v > m - 2 ? 1 : 3]; if (u % 40 < 2) return GOLD[2]; var g = (px + py) % 40; return g < 5 || (g > 8 && g < 10) ? GLASS[2] : step([GLASS[0], hx2('#3b6a88'), hx2('#335d7a')], noise(px, py, 15)); }
  var RF = C.floors[2]; function cityAt(tx, ty) { if (!C.isOpen(2)) return false; var x0 = RF.at[0], y0 = RF.at[1]; if (tx < x0 - 17 || ty < y0 - 12 || tx > x0 + RF.w + 16 || ty > y0 + RF.h + 11) return false; return !wallOf(tx, ty); }
  function city(px, py) {                                  // 很遠的下面：一塊一塊的屋頂、路燈、車燈
    var bx = Math.floor(px / 46), by = Math.floor(py / 38), u = px - bx * 46, v = py - by * 38, h = hash(bx, by), c; if (u < 7 || v < 6) { c = [20, 22, 38]; if (v === 2 && hash(px >> 1, by) > 0.82) c = [255, 226, 160]; if (v === 4 && hash(px >> 1, by + 7) > 0.86) c = [220, 70, 70]; if (u === 3 && hash(bx, py >> 1) > 0.84) c = [255, 214, 140]; return c; }
    c = [15 + h * 14, 17 + h * 12, 32 + h * 18]; if (u === 7 || v === 6) return [c[0] + 12, c[1] + 12, c[2] + 18]; if ((u - 7) % 5 === 2 && (v - 6) % 6 === 3 && hash(px, py) > 0.55) return hash(px + 3, py) > 0.8 ? [150, 210, 255] : [240, 196, 110]; if (h > 0.8 && Math.abs(u - 26) + Math.abs(v - 21) < 2) return [255, 80, 90]; return c;
  }
  function wallPixel(px, py, tx, ty) {
    if (GLASSY[ty * W + tx]) return pane(px, py, tx, ty); if (cityAt(tx, ty)) return city(px, py);
    var r = wallOf(tx, ty), L, lx = px & 15, ly = py & 15, dn = solid(tile(tx, ty + 1)), n, c;
    if (!r) { n = noise(px, py, 27); return n > 0.62 ? VOIDC[2] : (n > 0.4 ? VOIDC[1] : VOIDC[0]); }
    L = LOOK[r]; if (dn || ly < 5) {                       // 牆的上面
      c = step(L.top, 0.2 + noise(px, py, 11) * 0.6); if (!solid(tile(tx, ty - 1)) && ly < 2) c = ly ? L.top[0] : L.trim; if (!solid(tile(tx - 1, ty)) && lx < 1 || !solid(tile(tx + 1, ty)) && lx > 14) c = L.trim; return c;
    }
    // 朝南的那一面
    if (ly === 5) return L.cap; if (ly === 6) return L.trim; if (ly === 15) return INK;
    if (L.win) {                                           // 外牆：磚、亮著燈的窗
      var w = tx % 5; if ((w === 1 || w === 2) && ly > 7 && ly < 14) { var wx = (w - 1) * 16 + lx; if (wx > 3 && wx < 28) return wx === 4 || wx === 27 || wx === 15 || wx === 16 || ly === 8 || ly === 13 ? WOOD[0] : (hash(tx - w, ty) > 0.3 ? (ly < 11 ? FIRE[2] : FIRE[1]) : COB[1]); }
      return (ly - 7) % 3 === 2 || (px + (Math.floor((ly - 7) / 3) & 1) * 4) % 8 === 0 ? L.face[2] : L.face[(hash(px >> 3, (ly - 7) / 3 | 0) > 0.5 ? 0 : 1)];
    }
    if (L.tiles) return (px & 3) === 0 || ly === 10 ? TILE[1] : (ly < 10 ? L.face[0] : L.face[1]);
    if (L.pipe) { if (ly === 8 || ly === 9) return ly === 8 ? hx2('#b0763f') : hx2('#7a4a26'); if (ly === 10) return SERV[0]; if ((px % 48) < 3 && ly < 12) return hx2('#93602f'); return L.face[ly > 12 ? 2 : 1]; }
    if (L.flag && ly < 11 && ((px >> 3) & 1) && ly - 7 < 4 - Math.abs((px & 7) - 3)) return hash(px >> 3, ty) > 0.5 ? RED[2] : hx2('#3d6fb8');
    if (L.crack) { c = noise(px, py, 8); return Math.abs(c - 0.5) < 0.03 ? L.face[2] : (px + (Math.floor((ly - 7) / 3) & 1) * 6) % 12 === 0 || (ly - 7) % 3 === 2 ? L.face[2] : L.face[c > 0.55 ? 0 : 1]; }
    if (L.rivet) return (px % 24) < 1 ? L.face[2] : (px % 24 === 4 || px % 24 === 20) && (ly === 8 || ly === 13) ? WHITE : L.face[ly < 10 ? 0 : 1];
    if (L.pane) return (px % 20) < 2 || ly === 11 ? L.trim : ((px + ly * 2) % 20) < 7 ? L.face[0] : L.face[ly < 11 ? 1 : 2];
    if (L.drape) return Math.sin(px / 2.6) > 0.35 ? L.face[0] : (Math.sin(px / 2.6) > -0.4 ? L.face[1] : L.face[2]);
    if (L.neon && ly === 13) return hash(px >> 5, ty) > 0.12 ? L.neon : L.face[2];
    if (r === 'dining' && L.glass && ty === F0.at[1] + 14) return (px % 24) < 2 || ly > 13 ? WOOD[2] : ((px % 24) < 7 && ly < 11 ? GLASS[2] : GLASS[0]);      // 落地窗
    if (ly > 11) return (px % 12) === 0 ? up(L.face[2], -18).map(function (v) { return Math.max(0, v); }) : L.face[2]; if (ly === 11) return L.trim; return ((px + ly * 3) % 16) < 2 && ly > 7 ? L.face[1] : L.face[0];
  }

  // ---- 家具 ----
  var FX = {};
  function draw(Q, o) { var f = FX[o.t]; if (f) f(Q, o, Math.round(o.x - o.w / 2), Math.round(o.y - o.h / 2), Math.round(o.w), Math.round(o.h)); }
  function box(Q, x, y, w, h, q, top, lo) { Q.shade(x + 2, y + h, w, 3, 0.42); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, q); if (top) Q.rect(x + 1, y + 1, w - 2, 1, top); if (lo) Q.rect(x + 1, y + h - 2, w - 2, 1, lo); }
  function ball(Q, cx, cy, r, ramp) { Q.disc(cx, cy, r, function (px, py, q, dx, dy) { Q.put(px, py, q > 0.9 ? INK : step(ramp, 0.5 - (dx + dy) / r * 0.34)); }); }
  function bush(Q, cx, cy, r, seed) { Q.shade(cx - r + 2, cy + r - 3, r * 2, 5, 0.4); Q.disc(cx, cy, r, function (px, py, q, dx, dy) { var n = hash(Math.round(px) * 3 + seed, Math.round(py)); if (q > 0.86 && n < 0.35) return; Q.put(px, py, q > 0.9 ? LEAF[0] : step(LEAF, 0.55 - (dx + dy) / r * 0.3 + (n - 0.5) * 0.5)); }); }
  function stool(Q, x, y, q) { Q.mix(x + 1, y + 4, INK, 0.5); Q.disc(x, y, 3.2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.85 ? INK : (dx + dy < -1 ? q[3] : q[2])); }); }

  FX.carpet = function (Q, o, x, y, w, h) { for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var e = Math.min(i, w - 1 - i), px = x + i, py = y + j, n = noise(px, py, 9); Q.put(px, py, e < 1 || (e > 3 && e < 5) ? GOLD[3] : (e < 4 ? RED[0] : ((i + j) % 14 === 0 || (i - j + 1400) % 14 === 0 ? RED[1] : (hash(px, py) > 0.86 || n > 0.8 ? RED[3] : RED[2])))); } Q.rect(x, y + h - 2, w, 2, GOLD[2]); for (i = 1; i < w; i += 3) Q.put(x + i, y + h, GOLD[1]); };
  FX.puddle = function (Q, o, x, y, w, h) { Q.oval(o.x, o.y, w / 2, h / 2, function (px, py, k) { var e = noise(px, py, 8); if (k > 0.72 + e * 0.3) return; Q.mix(px, py, k > 0.6 + e * 0.3 ? [120, 140, 190] : [26, 34, 62], k > 0.6 + e * 0.3 ? 0.35 : 0.72); }); };      // 水窪（霓虹燈的倒影是動的，另外畫）
  FX.vend = FX.vendbad = function (Q, o, x, y, w, h) {
    var bad = o.t === 'vendbad', q = bad ? RED : pal('#17456b', '#1f5c8c', '#2b7ab4', '#48a0d8'); y -= 6; h += 6; box(Q, x, y, w, h, q[2], q[3], q[0]); Q.rect(x + 1, y + 1, w - 2, 7, q[1]); Q.rect(x + 1, y + 7, w - 2, 1, q[3]); Q.rect(x + 3, y + 10, 17, h - 18, GLASS[0]); Q.rect(x + 3, y + 10, 17, 1, GLASS[3]);
    for (var j = 0; j < 2; j++) for (var i = 0; i < 4; i++) { var c = [[255, 90, 90], [255, 214, 80], [110, 230, 140], [240, 240, 255]][(i + j + (o.x | 0)) & 3]; Q.rect(x + 4 + i * 4, y + 12 + j * 6, 3, 4, c); Q.rect(x + 4 + i * 4, y + 12 + j * 6, 1, 4, up(c, 50)); }
    Q.rect(x + 22, y + 11, 7, 6, bad ? [60, 20, 24] : [230, 250, 230]); Q.rect(x + 23, y + 19, 5, 2, GOLD[3]); Q.rect(x + 4, y + h - 6, 16, 4, INK); Q.rect(x + 4, y + h - 6, 16, 1, STEEL[1]); if (bad) { Q.line(x + 6, y + 11, x + 14, y + 22, GLASS[3]); Q.line(x + 11, y + 17, x + 18, y + 14, GLASS[3]); }
  };
  FX.bench = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 4, 0.42); if (w > h) { Q.rect(x, y, w, h, INK); for (var j = 1; j < h - 1; j += 4) { Q.rect(x + 1, y + j, w - 2, 3, WOOD[3]); Q.rect(x + 1, y + j, w - 2, 1, WOOD[4]); } Q.rect(x + 4, y, 3, h, STEEL[1]); Q.rect(x + w - 7, y, 3, h, STEEL[1]); } else { Q.rect(x, y, w, h, INK); for (j = 1; j < w - 1; j += 4) { Q.rect(x + j, y + 1, 3, h - 2, WOOD[3]); Q.rect(x + j, y + 1, 1, h - 2, WOOD[4]); } } };
  FX.bin = function (Q, o) { Q.shade(o.x - 6, o.y + 6, 15, 4, 0.4); ball(Q, o.x, o.y, 8, STEEL); Q.disc(o.x, o.y, 4.4, function (px, py, k) { Q.put(px, py, k > 0.8 ? STEEL[0] : INK); }); Q.rect(o.x - 2, o.y - 2, 3, 2, CRM[1]); };
  FX.lamp = function (Q, o) { Q.shade(o.x + 2, o.y + 4, 22, 3, 0.3); ball(Q, o.x, o.y, 6.4, pal('#1c2130', '#2c3346', '#424b61', '#5e6980')); Q.disc(o.x, o.y, 3.6, function (px, py, k) { Q.put(px, py, k < 0.55 ? FIRE[3] : FIRE[2]); }); };
  FX.carriage = function (Q, o, x, y, w, h) {
    var i, b = Math.round(w * 0.55); Q.shade(x + 3, y + h, w, 6, 0.45); [[4, -3], [b - 13, -3], [4, h - 2], [b - 13, h - 2]].forEach(function (p) { Q.rect(x + p[0], y + p[1], 11, 5, INK); Q.rect(x + p[0] + 1, y + p[1] + 1, 9, 3, WOOD[3]); });
    Q.rect(x, y, b, h, INK); Q.rect(x + 1, y + 1, b - 2, h - 2, hx2('#4a1f2c')); Q.rect(x + 1, y + 1, b - 2, 2, hx2('#7a3547')); Q.rect(x + 5, y + 6, b - 18, h - 12, hx2('#6a2c3d')); Q.rect(x + 5, y + 6, b - 18, 1, GOLD[3]); Q.rect(x + 5, y + h - 7, b - 18, 1, GOLD[2]); Q.rect(x + b - 10, y + 5, 7, h - 10, WOOD[2]); Q.put(x + b - 2, y + 3, FIRE[2]); Q.put(x + b - 2, y + h - 4, FIRE[2]);
    var hxx = x + b + 6; Q.line(x + b, y + h / 2 - 8, hxx + 30, y + h / 2 - 8, WOOD[2]); Q.line(x + b, y + h / 2 + 8, hxx + 30, y + h / 2 + 8, WOOD[2]);      // 馬：從上面看
    var hc = hash(o.x | 0, 3) > 0.5 ? pal('#3a2418', '#553724', '#724b30', '#8f6340') : pal('#6b6660', '#8b857c', '#aba498', '#cdc6b8'); Q.oval(hxx + 15, y + h / 2, 15, 7, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.9 ? INK : step(hc, 0.6 - dy / 14)); }); Q.oval(hxx + 32, y + h / 2, 8, 4, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.85 ? INK : step(hc, 0.7 - dy / 10)); }); Q.rect(hxx + 20, y + h / 2 - 1, 12, 2, hc[0]); Q.line(hxx - 2, y + h / 2, hxx - 8, y + h / 2 + 3, hc[0]); Q.rect(hxx + 9, y + h / 2 - 6, 3, 12, GOLD[2]); void i;
  };
  FX.neon = function (Q, o, x, y, w) { Q.rect(x, y + 4, w, 2, INK); };      // 招牌的字是動的，另外畫
  FX.crate = function (Q, o, x, y, w, h) { for (var j = 0; j + 10 <= h + 4; j += 13) for (var i = 0; i + 10 <= w + 4; i += 14) { var a = Math.min(13, w - i), b = Math.min(12, h - j); if (a < 6 || b < 6) continue; box(Q, x + i, y + j, a, b, hash(i, j + (o.x | 0)) > 0.5 ? WOOD[3] : WOOD[2], WOOD[4], WOOD[1]); Q.line(x + i + 2, y + j + 2, x + i + a - 3, y + j + b - 3, WOOD[1]); } };
  FX.statue = function (Q, o) {
    var r = 46, i; Q.disc(o.x + 3, o.y + 7, r, function (px, py, k) { Q.mix(px, py, INK, 0.35); }); Q.disc(o.x, o.y, r, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.97 ? INK : k > 0.88 ? (dx + dy < 0 ? GOLD[4] : GOLD[2]) : k > 0.6 ? step(pal2.water, 0.3 + noise(px, py, 7) * 0.6) : k > 0.54 ? MARB[1] : step(MARB, 0.45 - (dx + dy) / r * 0.3)); });      // 圓形的水池，中間是石座
    var c = [o.x, o.y - 3]; Q.disc(o.x + 2, o.y + 3, 17, function (px, py) { Q.mix(px, py, INK, 0.35); }); Q.disc(c[0], c[1], 16, function (px, py, k, dx, dy) { var a = Math.atan2(dy, dx), f = Math.sin(a * 11 + k * 3); Q.put(px, py, k > 0.95 ? INK : f > 0.3 ? CRM[3] : f > -0.4 ? CRM[2] : CRM[1]); });      // 長袍的皺褶
    [-1, 1].forEach(function (s) { for (i = 0; i < 17; i++) { var ax = c[0] + s * (9 + i * 0.7), ay = c[1] + 2 - i * 1.15; Q.rect(ax - 1, ay - 1, 4, 4, INK); } for (i = 0; i < 17; i++) { ax = c[0] + s * (9 + i * 0.7); ay = c[1] + 2 - i * 1.15; Q.rect(ax, ay, 2, 2, CRM[3]); } });      // 兩手往前舉著一枚金幣
    Q.disc(c[0], c[1] - 20, 8, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.88 ? INK : k > 0.66 ? GOLD[4] : (dx + dy < -2 ? WHITE : GOLD[3])); }); Q.disc(c[0], c[1] - 1, 7, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.9 ? INK : step([GOLD[1], GOLD[2], GOLD[3], GOLD[4]], 0.6 - (dx + dy) / 18)); }); for (i = 0; i < 8; i++) Q.put(c[0] + Math.cos(i / 8 * TAU) * 8.4, c[1] - 1 + Math.sin(i / 8 * TAU) * 8.4, GOLD[4]);
  };
  FX.gold = function (Q, o) { Q.shade(o.x - 13, o.y + 13, 30, 8, 0.42); Q.rect(o.x - 16, o.y - 16, 32, 32, INK); Q.rect(o.x - 15, o.y - 15, 30, 30, MARB[1]); Q.rect(o.x - 15, o.y - 15, 30, 2, MARB[3]); Q.disc(o.x, o.y, 13, function (px, py, k, dx, dy) { var f = Math.sin(Math.atan2(dy, dx) * 12); Q.put(px, py, k > 0.95 ? INK : k > 0.8 ? (f > 0 ? GOLD[3] : GOLD[1]) : step(GOLD, 0.62 - (dx + dy) / 34)); }); };
  FX.counter = function (Q, o, x, y, w, h) { box(Q, x, y - 3, w, h + 3, WOOD[3], WOOD[4], WOOD[1]); if (w > h) { Q.rect(x + 1, y - 2, w - 2, 9, hx2('#5b3a2a')); Q.rect(x + 1, y - 2, w - 2, 1, GOLD[4]); Q.rect(x + 1, y + 7, w - 2, 1, GOLD[2]); for (var i = 8; i < w - 6; i += 14) Q.rect(x + i, y + 10, 8, h - 13, WOOD[2]); Q.rect(x + 12, y, 9, 5, CRM[2]); Q.rect(x + 13, y + 1, 6, 1, STEEL[1]); Q.disc(x + w - 16, y + 2, 3, function (px, py, k) { Q.put(px, py, k > 0.7 ? GOLD[1] : GOLD[4]); }); } else { Q.rect(x + 2, y, 9, h - 4, hx2('#5b3a2a')); Q.rect(x + 2, y, 1, h - 4, GOLD[4]); for (i = 12; i < h - 10; i += 30) { Q.rect(x + 4, y + i, 5, 9, CRM[2]); Q.rect(x + 5, y + i + 2, 3, 1, RED[2]); Q.rect(x + 5, y + i + 5, 3, 1, STEEL[1]); } } };
  FX.shelf = function (Q, o, x, y, w, h) { box(Q, x, y - 4, w, h + 4, WOOD[2], WOOD[4], WOOD[0]); for (var i = 3; i < w - 5; i += 5) { var c = [RED[2], hx2('#2f6f8c'), GOLD[2], hx2('#4a7a48'), CRM[1]][Math.floor(hash(i, o.x | 0) * 5)]; Q.rect(x + i, y - 2, 4, 6, c); Q.rect(x + i, y - 2, 1, 6, up(c, 40)); Q.rect(x + i, y + 6, 4, h - 8, [CRM[1], WOOD[3], STEEL[2]][Math.floor(hash(i, 77) * 3)]); } };
  FX.rack = function (Q, o, x, y, w, h) { Q.shade(x + 1, y + h, w, 4, 0.4); Q.rect(x, y, w, 2, STEEL[3]); for (var k = 0; k + 6 <= w; k += 6) { var a = [hx2('#2b2a35'), hx2('#6d2a38'), hx2('#28516a'), hx2('#8a6a2a'), hx2('#4a3a6e'), hx2('#c9bda6'), hx2('#24262d')][Math.floor(hash(k, o.y | 0) * 7)], b = h - 1 - Math.floor(hash(k, 5) * 3); Q.rect(x + k, y + 1, 6, b, INK); Q.rect(x + k + 1, y + 2, 4, b - 2, a); Q.rect(x + k + 1, y + 2, 1, b - 2, up(a, 34)); } };
  FX.sofa = function (Q, o, x, y, w, h) { var rm = room(o.x >> 4, o.y >> 4), q = rm === 'red' ? [RED[0], RED[0], RED[1], RED[2]] : rm.slice(0, 3) === 'box' ? pal('#5a3a12', '#7d5420', '#a3762f', '#cfa04a') : o.x > HX + 700 ? pal('#2b2350', '#3b3070', '#4d408c', '#6a5cab') : RED; Q.shade(x + 2, y + h, w, 5, 0.42); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, q[1]); if (w > h) { Q.rect(x + 1, y + 1, w - 2, 6, q[2]); Q.rect(x + 1, y + 1, w - 2, 1, q[3]); for (var i = 4; i + 14 <= w - 2; i += 17) { Q.rect(x + i, y + 8, 15, h - 10, q[2]); Q.rect(x + i, y + 8, 15, 1, q[3]); Q.put(x + i + 7, y + 12, q[0]); } } else { Q.rect(x + 1, y + 1, 6, h - 2, q[2]); Q.rect(x + 1, y + 1, 1, h - 2, q[3]); for (i = 4; i + 14 <= h - 2; i += 17) { Q.rect(x + 8, y + i, w - 10, 15, q[2]); Q.rect(x + 8, y + i, w - 10, 1, q[3]); Q.put(x + 13, y + i + 7, q[0]); } } };
  FX.rope = function (Q, o, x, y, w) { for (var i = 0; i < w; i++) { var s = Math.round(Math.sin((i % 26) / 26 * Math.PI) * 4); Q.mix(x + i, y + 8 + s, INK, 0.35); Q.rect(x + i, y + s, 1, 3, RED[2]); Q.put(x + i, y + s, RED[4]); } for (i = 0; i <= w; i += 26) { ball(Q, x + Math.min(i, w - 1), y + 1, 4.4, [GOLD[1], GOLD[2], GOLD[3], GOLD[4]]); } };
  FX.plant = function (Q, o) { Q.shade(o.x - 6, o.y + 7, 16, 4, 0.4); ball(Q, o.x, o.y + 1, 8.5, pal('#6b3a20', '#8a4d2b', '#a9643a', '#c78252')); bush(Q, o.x, o.y - 1, 9, o.x | 0); };
  FX.slots = function (Q, o, x, y, w, h) {                 // 一排吃角子老虎：背靠背兩排，螢幕朝外（亮的格子是動的，另外畫）
    var hz = w > h, n = Math.round((hz ? w : h) / 16), i, s; Q.shade(x + 2, y + h, w, 5, 0.45); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, hx2('#5b1f4c')); if (hz) Q.rect(x + 1, y + h / 2 - 2, w - 2, 4, hx2('#ffb84d')); else Q.rect(x + w / 2 - 2, y + 1, 4, h - 2, hx2('#ffb84d'));
    for (i = 0; i < n; i++) for (s = 0; s < 2; s++) { var cx = hz ? x + (i + 0.5) * w / n : (s ? x + w - 7 : x + 7), cy = hz ? (s ? y + h - 7 : y + 7) : y + (i + 0.5) * h / n, q = [hx2('#c43a8a'), hx2('#2f9c98'), hx2('#d89a2e')][(i + s) % 3]; Q.rect(cx - 6, cy - 6, 12, 12, INK); Q.rect(cx - 5, cy - 5, 10, 10, q); Q.rect(cx - 5, cy - 5, 10, 1, up(q, 60)); Q.rect(cx - 4, cy - 2, 8, 4, [240, 244, 255]); Q.put(cx + 5, cy, RED[3]); }
    for (i = 0; i < n; i += 1) for (s = 0; s < 2; s++) if (hash(i * 5 + s, o.x | 0) > 0.35) { cx = hz ? x + (i + 0.5) * w / n : (s ? x + w + 6 : x - 6); cy = hz ? (s ? y + h + 6 : y - 5) : y + (i + 0.5) * h / n; stool(Q, cx, cy, RED); }
  };
  FX.dice = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 5, 0.45); Q.oval(o.x, o.y, w / 2, h / 2, function () {}); for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var e = Math.min(i, w - 1 - i, j, h - 1 - j), cr = Math.max(0, 7 - i, i - (w - 8)) + Math.max(0, 7 - j, j - (h - 8)); if (cr > 9) continue; Q.put(x + i, y + j, e < 1 || cr > 8 ? INK : e < 4 ? (j < 4 ? WOOD[4] : WOOD[3]) : e < 5 ? GOLD[3] : ((i + j) % 9 === 0 ? RED[1] : RED[2])); } Q.rect(o.x - 1, y + 5, 1, h - 10, GOLD[3]); Q.rect(x + 8, o.y, w - 16, 1, GOLD[2]); [[-14, -5], [-9, 4], [12, -4], [15, 5]].forEach(function (p, n) { Q.rect(o.x + p[0], o.y + p[1], 5, 5, n < 2 ? CRM[3] : hx2('#5fc7e8')); Q.put(o.x + p[0] + 1, o.y + p[1] + 1, INK); Q.put(o.x + p[0] + 3, o.y + p[1] + 3, INK); if (n & 1) Q.put(o.x + p[0] + 2, o.y + p[1] + 2, INK); }); };
  // 輪盤桌：左邊是輪子的凹槽（轉的是動的，另外畫），右邊是下注格
  FX.roul = function (Q, o, x, y, w, h) { var quiet = room(o.x >> 4, o.y >> 4) !== 'jack' && room(o.x >> 4, o.y >> 4) !== 'coin', F = quiet ? pal('#1b2944', '#20304f', '#2c4068') : pal('#17503a', '#1c5a40', '#27744f'), i, j, e; Q.shade(x + 2, y + h, w, 6, 0.45); for (j = 0; j < h; j++) for (i = 0; i < w; i++) { e = Math.min(i, w - 1 - i, j, h - 1 - j); if (e < 1 && (i < 3 || i > w - 4)) continue; Q.put(x + i, y + j, e < 1 ? INK : e < 4 ? (j < 4 ? WOOD[4] : WOOD[2]) : e < 5 ? GOLD[3] : F[(i * 7 + j * 3) % 11 === 0 ? 2 : (i + j) % 7 === 0 ? 0 : 1]); }
    var cx = Math.round(o.x - o.w / 2 + 15), R = Math.min(13, Math.floor(h / 2) - 3); Q.disc(cx, o.y, R, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.93 ? INK : k > 0.78 ? (dx + dy < 0 ? WOOD[4] : WOOD[2]) : k > 0.7 ? GOLD[3] : k > 0.34 ? WOOD[1] : GOLD[dx + dy < 0 ? 4 : 2]); });
    var gx = cx + R + 4, n = Math.floor((x + w - 7 - gx) / 4); for (i = 0; i < n; i++) for (j = 0; j < 3; j++) { Q.rect(gx + i * 4, o.y - 8 + j * 5, 3, 4, (i + j) % 2 ? RED[2] : hx2('#26202e')); } Q.rect(gx, o.y + 8, n * 4 - 1, 3, F[2]); };
  // 直立的大轉盤：底座和柱子，盤面是動的
  FX.bigwheel = function (Q, o) { Q.disc(o.x + 3, o.y + 7, o.w / 2, function (px, py) { Q.mix(px, py, INK, 0.4); }); Q.rect(o.x - 20, o.y + 24, 40, 7, INK); Q.rect(o.x - 19, o.y + 25, 38, 5, WOOD[3]); Q.rect(o.x - 19, o.y + 25, 38, 1, GOLD[4]); Q.disc(o.x, o.y, o.w / 2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.96 ? INK : dx + dy < 0 ? GOLD[4] : GOLD[2]); }); };
  // 牌桌：橢圓的綠絨布、木邊、一圈椅子
  FX.cardt = function (Q, o, x, y, w, h) { var n = Math.max(6, Math.round((w + h) / 14)), i, a, rm = room(o.x >> 4, o.y >> 4), F = rm === 'bar' ? pal('#5a1626', '#6d2032', '#842a3e') : rm.slice(0, 3) === 'box' ? pal('#2a1f3a', '#352848', '#453560') : pal('#17503a', '#1f6446', '#2a7a56'); for (i = 0; i < n; i++) { a = (i + 0.5) / n * TAU; if (hash(i, o.x | 0) > 0.2) stool(Q, o.x + Math.cos(a) * (w / 2 + 5), o.y + Math.sin(a) * (h / 2 + 4), RED); } Q.oval(o.x + 2, o.y + 5, w / 2, h / 2, function (px, py) { Q.mix(px, py, INK, 0.42); }); Q.oval(o.x, o.y, w / 2, h / 2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.97 ? INK : k > 0.84 ? (dx + dy < 0 ? WOOD[4] : WOOD[2]) : k > 0.8 ? GOLD[3] : F[(dx * 5 + dy * 3 + 900 | 0) % 13 === 0 ? 2 : (dx + dy + 900 | 0) % 6 === 0 ? 0 : 1]); }); [[-10, -3], [-4, -4], [2, -3], [8, -4]].forEach(function (p, k) { if (Math.abs(p[0]) > w / 2 - 8) return; Q.rect(o.x + p[0], o.y + p[1], 4, 6, CRM[3]); Q.put(o.x + p[0] + 1, o.y + p[1] + 2, k & 1 ? RED[2] : INK); }); Q.rect(o.x - 6, o.y + 5, 4, 3, RED[2]); Q.rect(o.x + 3, o.y + 5, 4, 3, hx2('#3d6fb8')); };
  FX.cart = function (Q, o, x, y, w, h) { box(Q, x, y - 6, w, h + 6, hx2('#d9a441'), hx2('#ffdf8a'), hx2('#8a5f1f')); for (var i = 0; i < w; i += 8) { Q.rect(x + i, y - 6, 4, 9, RED[2]); Q.rect(x + i + 4, y - 6, 4, 9, CRM[3]); } Q.rect(x + 5, y + 6, w - 10, h - 9, GLASS[1]); for (i = 7; i < w - 8; i += 5) Q.disc(x + i, y + h - 5, 2, function (px, py, k) { Q.put(px, py, k > 0.8 ? hx2('#b88a3a') : hx2('#fff0b0')); }); };
  FX.stall = function (Q, o, x, y, w, h) { Q.shade(x, y + h, w, 4, 0.4); Q.rect(x, y - 1, w, h + 2, INK); Q.rect(x, y, w, h, WOOD[3]); Q.rect(x, y, w, 1, WOOD[4]); Q.rect(x + w - 4, y - 3, 4, h + 6, WOOD[2]); for (var i = 0; i < 26; i++) { var sx = x + 4 + hash(i, o.y | 0) * (w - 20), sy = y + 10 + hash(i, 9) * 24; Q.line(sx, sy, sx + 5, sy + (hash(i, 4) - 0.5) * 4, hash(i, 6) > 0.5 ? hx2('#d9b65a') : hx2('#b08a3a')); } if (hash(o.y | 0, 5) > 0.35) { var hc = hash(o.y | 0, 8) > 0.5 ? pal('#3a2418', '#553724', '#724b30', '#8f6340') : pal('#1e1a1c', '#2e282b', '#443c40', '#5d5358'); Q.oval(x + 26, y + 20, 15, 7, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.9 ? INK : step(hc, 0.6 - dy / 14)); }); Q.oval(x + 46, y + 20, 8, 4, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.85 ? INK : step(hc, 0.7 - dy / 10)); }); Q.rect(x + 34, y + 19, 12, 2, hc[0]); } };
  FX.stand = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 5, 0.42); Q.rect(x, y, w, h, INK); for (var r = 0; r < 2; r++) { var yy = y + 1 + r * Math.floor((h - 2) / 2), hh = Math.floor((h - 2) / 2); Q.rect(x + 1, yy, w - 2, hh, STEEL[r ? 1 : 2]); for (var i = 2; i + 8 <= w - 2; i += 9) { var c = ((i / 9 | 0) + r) % 4 === 0 ? RED[2] : hx2('#3d6fb8'); Q.rect(x + i, yy + 1, 8, hh - 4, c); Q.rect(x + i, yy + 1, 8, 1, up(c, 44)); } } };
  FX.board = function (Q, o, x, y, w, h) { if (o.f === 3) { Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, hx2('#8a6238')); for (var n = 4; n + 12 < h; n += 15) { Q.rect(x + 2, y + n, w - 4, 12, CRM[2]); Q.rect(x + 4, y + n + 2, w - 8, 5, hx2('#5a4038')); Q.put(x + w / 2, y + n, RED[2]); } return; } Q.rect(x - 3, y, w + 3, h, INK); Q.rect(x - 2, y + 1, w + 1, h - 2, hx2('#1c2a22')); for (var j = 5; j < h - 4; j += 6) { Q.rect(x, y + j, 5, 2, hx2('#ffd34d')); Q.rect(x + 6, y + j, 4, 2, hx2('#7dffb0')); } };
  FX.fountain = function (Q, o, x, y, w, h) { Q.oval(o.x, o.y + 3, w / 2 + 2, h / 2 + 2, function (px, py) { Q.mix(px, py, INK, 0.3); }); Q.oval(o.x, o.y, w / 2, h / 2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.96 ? INK : k > 0.84 ? (dx + dy < 0 ? STEEL[4] : STEEL[2]) : step(pal2.water, 0.3 + noise(px, py, 6) * 0.6)); }); Q.disc(o.x, o.y, 9, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.88 ? INK : step(STEEL, 0.6 - (dx + dy) / 24)); }); };
  FX.dine = function (Q, o) { [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d, i) { if (hash(i, o.x | 0) < 0.22) return; stool(Q, o.x + d[0] * 20, o.y + d[1] * 20, pal('#3b1a1c', '#5b2a2a', '#7a3b36', '#a05a4a')); }); Q.disc(o.x + 2, o.y + 4, 15, function (px, py) { Q.mix(px, py, INK, 0.4); }); Q.disc(o.x, o.y, 15, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.95 ? INK : k > 0.84 && Math.sin(Math.atan2(dy, dx) * 14) > 0.2 ? CRM[1] : (dx + dy < 2 ? CRM[3] : CRM[2])); }); [[-8, 1], [8, -1]].forEach(function (d) { Q.disc(o.x + d[0], o.y + d[1], 3.6, function (px, py, k) { Q.put(px, py, k > 0.7 ? STEEL[3] : WHITE); }); Q.rect(o.x + d[0] - 5, o.y + d[1] - 2, 1, 5, STEEL[2]); }); Q.rect(o.x - 1, o.y - 2, 3, 4, GOLD[2]); Q.put(o.x, o.y - 3, FIRE[3]); };
  FX.fire = function (Q, o, x, y, w, h) { Q.shade(x, y + h, w, 5, 0.3); Q.rect(x, y - 6, w, h + 6, INK); Q.rect(x + 1, y - 5, w - 2, h + 4, hx2('#6d6058')); Q.rect(x + 1, y - 5, w - 2, 2, hx2('#a09080')); Q.rect(x + 10, y, w - 20, h, INK); Q.rect(x + 12, y + 8, w - 24, 4, WOOD[1]); Q.rect(x + 14, y + 6, w - 30, 3, FIRE[0]); };
  FX.podium = function (Q, o, x, y, w, h) { Q.shade(x + 3, y + h, w, 7, 0.45); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, WOOD[3]); for (var i = 1; i < w - 1; i += 7) Q.rect(x + i, y + 1, 1, h - 2, WOOD[2]); Q.rect(x + 1, y + 1, w - 2, 1, GOLD[4]); Q.rect(x + 1, y + h - 7, w - 2, 1, GOLD[3]); Q.rect(x + 1, y + h - 6, w - 2, 5, RED[1]); Q.rect(o.x - 11, o.y - 14, 22, 20, INK); Q.rect(o.x - 10, o.y - 13, 20, 18, RED[2]); Q.rect(o.x - 10, o.y - 13, 20, 1, RED[4]); Q.disc(o.x, o.y - 4, 5, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.86 ? INK : dx + dy < -2 ? GLASS[3] : GLASS[1]); }); Q.rect(x + 6, y + 8, 7, 10, WOOD[1]); Q.rect(x + 7, y + 9, 5, 3, CRM[2]); };      // 展示台：蓋著紅布的座子和一顆寶石、拍賣師的槌子台
  FX.seat = function (Q, o) { var a = o.rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), i, j, u, v; for (j = -12; j <= 12; j++) for (i = -15; i <= 15; i++) { u = i * c + j * s; v = -i * s + j * c; if (Math.abs(u) > 11 || Math.abs(v) > 7.5) continue; var e = Math.min(11 - Math.abs(u), 7.5 - Math.abs(v)); Q.put(o.x + i, o.y + j, e < 1 ? INK : v < -3.5 ? GOLD[2] : (e < 2.4 ? VIOL[4] : hx2('#8d6fd0'))); } };
  FX.jackt = function (Q, o, x, y, w, h) {                  // 半月形的牌桌：平的那一邊是荷官，圓的那一邊坐人
    var j, i, r = w / 2, a; for (i = 0; i < 5; i++) { a = Math.PI * (0.12 + i * 0.19); stool(Q, o.x + Math.cos(a) * (r + 6), y + 4 + Math.sin(a) * (h + 6), pal('#3b1a1c', '#7a3b36', '#a8473f', '#d06a58')); }
    for (j = 0; j < h + 4; j++) for (i = 0; i < w; i++) { a = (i - r + 0.5) / r; var q = a * a + (j / (h + 4)) * (j / (h + 4)); if (q > 1) continue; Q.mix(x + i + 2, y + j + 5, INK, 0.4); } for (j = 0; j < h + 4; j++) for (i = 0; i < w; i++) { a = (i - r + 0.5) / r; q = a * a + (j / (h + 4)) * (j / (h + 4)); if (q > 1) continue; var b = q > 0.95 || j < 1; Q.put(x + i, y + j, b ? INK : q > 0.8 || j < 4 ? (j < 4 ? WOOD[4] : WOOD[3]) : (q > 0.76 ? GOLD[3] : FELT[(i + j) % 7 === 0 ? 3 : 4])); }
    for (i = 0; i < 5; i++) { a = Math.PI * (0.14 + i * 0.18); Q.rect(o.x + Math.cos(a) * r * 0.56 - 2, y + 4 + Math.sin(a) * h * 0.58 - 2, 5, 6, GOLD[2]); Q.rect(o.x + Math.cos(a) * r * 0.56 - 1, y + 4 + Math.sin(a) * h * 0.58 - 1, 3, 4, FELT[2]); } [[-9, 6, 0], [-4, 6, 1], [4, 6, 0]].forEach(function (p) { Q.rect(o.x + p[0], y + p[1], 5, 7, INK); Q.rect(o.x + p[0] + 1, y + p[1] + 1, 3, 5, WHITE); Q.put(o.x + p[0] + 2, y + p[1] + 3, p[2] ? RED[2] : INK); }); Q.rect(x + 8, y + 5, 10, 5, INK); [RED[2], hx2('#3d6fb8'), GOLD[3]].forEach(function (c, k) { Q.rect(x + 9 + k * 3, y + 6, 2, 3, c); });
  };
  FX.cctv = function (Q, o) { Q.rect(o.x - 4, o.y - 3, 9, 7, INK); Q.rect(o.x - 3, o.y - 2, 7, 5, STEEL[3]); Q.put(o.x + 2, o.y, RED[3]); };      // 視線範圍是動的，另外畫
  FX.barc = function (Q, o) {
    var r1 = o.w / 2, r0 = r1 - 20, i, a; Q.oval(o.x + 2, o.y + 6, r1, r1 * 0.96, function (px, py, k) { if (py > o.y && k > r0 / r1) Q.mix(px, py, INK, 0.4); }); for (i = 0; i < 11; i++) { a = Math.PI * (i + 0.5) / 11; if (hash(i, 31) > 0.2) stool(Q, o.x + Math.cos(a) * (r1 + 7), o.y + Math.sin(a) * (r1 * 0.96 + 7), pal('#2b1a30', '#4a2c52', '#6d4378', '#9a66a8')); }
    Q.oval(o.x, o.y, r1, r1 * 0.96, function (px, py, k, dx, dy) { if (dy < 0 || k < r0 / r1) return; var d = (k - r0 / r1) / (1 - r0 / r1); Q.put(px, py, d < 0.06 || d > 0.95 ? INK : d < 0.16 ? WOOD[2] : d > 0.8 ? GOLD[d > 0.88 ? 2 : 4] : (Math.floor(Math.atan2(dy, dx) * 26) % 5 === 0 ? WOOD[3] : WOOD[4])); });
    for (i = 0; i < 9; i++) { a = Math.PI * (0.08 + i * 0.105); Q.rect(o.x + Math.cos(a) * (r1 - 10) - 1, o.y + Math.sin(a) * (r1 * 0.96 - 10) - 2, 3, 5, [GLASS[2], FIRE[1], RED[3]][i % 3]); } Q.rect(o.x - 40, o.y, 80, 9, WOOD[1]); Q.rect(o.x - 40, o.y + 8, 80, 1, GOLD[2]); for (i = 0; i < 19; i++) { var c = [hx2('#4fae6a'), hx2('#c8643a'), GOLD[3], hx2('#7fb4cc'), hx2('#a03a5a')][Math.floor(hash(i, 3) * 5)]; Q.rect(o.x - 38 + i * 4, o.y + 1, 3, 6, c); Q.put(o.x - 38 + i * 4, o.y + 1, up(c, 70)); }
  };
  FX.table = function (Q, o) { [[-0.9, 0.4], [0.9, 0.5], [0.1, -1]].forEach(function (d, i) { if (hash(i, o.x | 0) > 0.18) stool(Q, o.x + d[0] * 16, o.y + d[1] * 16, pal('#241824', '#3d2a3c', '#5b4158', '#7f5f7a')); }); Q.disc(o.x + 2, o.y + 3, o.w / 2, function (px, py) { Q.mix(px, py, INK, 0.4); }); Q.disc(o.x, o.y, o.w / 2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.92 ? INK : k > 0.8 ? WOOD[4] : (dx + dy < -3 ? WOOD[3] : WOOD[2])); }); Q.rect(o.x - 1, o.y - 1, 3, 3, FIRE[1]); Q.put(o.x, o.y, FIRE[3]); Q.rect(o.x + 4, o.y + 2, 3, 4, GLASS[2]); };
  FX.stage = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 6, 0.4); for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { var c = Math.max(0, 14 - i) + Math.max(0, 14 - j); if (c > 18) continue; Q.put(x + i, y + j, c > 16 || i < 1 || j < 1 ? INK : c > 14 || i < 3 || j < 3 ? GOLD[2] : (j % 6 === 5 ? WOOD[1] : WOOD[2 + (hash(j / 6 | 0, (i + (j / 6 | 0) * 13) / 30 | 0) > 0.5 ? 1 : 0)])); } };
  FX.piano = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 5, 0.45); for (var j = 0; j < h; j++) for (var i = 0; i < w; i++) { if (j < h * 0.35 && i > w * 0.62 - j) continue; Q.put(x + i, y + j, i < 1 || j < 1 || i > w - 2 || j > h - 2 ? INK : noise(x + i, y + j, 9) > 0.62 ? hx2('#3a3442') : hx2('#27222e')); } Q.rect(x - 7, y + 3, 7, h - 6, INK); Q.rect(x - 6, y + 4, 5, h - 8, WHITE); for (j = 6; j < h - 6; j += 3) Q.rect(x - 6, y + j, 3, 1, INK); Q.rect(x + 10, y + 12, 16, 8, CRM[2]); };
  FX.stove = function (Q, o, x, y, w, h) { box(Q, x, y - 3, w, h + 3, STEEL[3], STEEL[4], STEEL[1]); for (var j = 6; j < h - 8; j += 20) { var k = (j / 20 | 0) % 3; if (k === 0) { Q.disc(o.x, y + j + 4, 6, function (px, py, q) { Q.put(px, py, q > 0.85 ? INK : q > 0.5 ? STEEL[1] : FIRE[0]); }); } else if (k === 1) { Q.disc(o.x, y + j + 4, 6.5, function (px, py, q) { Q.put(px, py, q > 0.86 ? INK : q > 0.7 ? STEEL[2] : hx2('#c8643a')); }); Q.rect(o.x + 5, y + j + 3, 5, 2, INK); } else { Q.rect(o.x - 6, y + j - 1, 12, 10, WOOD[4]); Q.rect(o.x - 4, y + j + 1, 5, 3, hx2('#7dbf72')); Q.rect(o.x + 1, y + j + 4, 4, 3, RED[3]); } } };
  var pal2 = { water: pal('#1d4c70', '#27638c', '#3680ab', '#57a3c8', '#8fd0e6'), plum: pal('#38122a', '#4a1a38', '#5d2347', '#733058'), navy: pal('#172038', '#1f2b49', '#29385c', '#354872'), onyx: pal('#14131d', '#1b1a27', '#242233', '#302d42'), rose: pal('#c98aa8', '#dca0bb', '#ecb8ce', '#f8d2e0', '#fff0f6'), tar: pal('#262b38', '#2f3544', '#394051', '#444c5f'), crud: pal('#27262d', '#313038', '#3c3a44', '#484650') };
  // ---- 二樓、頂樓、地下室 ----
  FX.big = function (Q, o, x, y, w, h) {                    // 紅廳的大桌：橢圓、深紅絨面、金邊，圍一圈高背椅
    var i, a, rx = w / 2, ry = h / 2; for (i = 0; i < 9; i++) { a = i / 9 * TAU + 0.5; if (a > 4.2 && a < 5.2) continue; var sx = o.x + Math.cos(a) * (rx + 9), sy = o.y + Math.sin(a) * (ry + 9); Q.shade(sx - 5, sy + 4, 12, 4, 0.35); Q.disc(sx, sy, 6, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.86 ? INK : k > 0.6 ? GOLD[1] : (dx + dy < -1 ? RED[3] : RED[1])); }); }
    Q.oval(o.x + 3, o.y + 6, rx, ry, function (px, py) { Q.mix(px, py, INK, 0.5); }); Q.oval(o.x, o.y, rx, ry, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.97 ? INK : k > 0.87 ? (dy < 0 ? WOOD[4] : WOOD[2]) : k > 0.83 ? GOLD[4] : k > 0.6 && k < 0.63 ? GOLD[2] : step(RED, 0.3 + noise(px, py, 8) * 0.25 - dy / h * 0.2)); });
    [[-30, -4], [-22, 6], [24, -8], [30, 4], [2, 12]].forEach(function (p, n) { for (i = 0; i < 3; i++) { Q.rect(o.x + p[0] + i * 4 - 4, o.y + p[1] - i, 3, 5, INK); Q.rect(o.x + p[0] + i * 4 - 4, o.y + p[1] - i, 3, 4, [RED[3], hx2('#3d6fb8'), GOLD[4], WHITE][(i + n) % 4]); } }); for (i = 0; i < 5; i++) { Q.rect(o.x - 12 + i * 6, o.y - 5, 5, 7, INK); Q.rect(o.x - 11 + i * 6, o.y - 4, 3, 5, WHITE); Q.put(o.x - 10 + i * 6, o.y - 2, i & 1 ? RED[2] : INK); }
  };
  FX.pillar = function (Q, o) { Q.shade(o.x - 9, o.y + 9, 22, 7, 0.45); ball(Q, o.x, o.y, 11, [RED[0], RED[1], RED[2], RED[3]]); Q.disc(o.x, o.y, 5, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.8 ? GOLD[1] : dx + dy < 0 ? GOLD[4] : GOLD[3]); }); };
  FX.pond = function (Q, o, x, y, w, h) { var i; Q.oval(o.x, o.y, w / 2 + 6, h / 2 + 6, function (px, py, k, dx, dy) { var a = Math.floor(Math.atan2(dy, dx) * 14); if (k > 0.86) Q.put(px, py, hash(a, 3) > 0.12 ? step(PAVE, 0.1 + hash(a, 9) * 0.8) : LEAF[1]); }); Q.oval(o.x, o.y, w / 2, h / 2, function (px, py, k) { Q.put(px, py, k > 0.97 ? INK : step(pal2.water, 0.02 + noise(px, py, 9) * 0.55 + (k > 0.8 ? 0.2 : 0))); }); for (i = 0; i < 9; i++) { var a = hash(i, 51) * TAU, r = 0.45 + hash(i, 52) * 0.4, cx = o.x + Math.cos(a) * w / 2 * r, cy = o.y + Math.sin(a) * h / 2 * r; Q.disc(cx, cy, 4 + hash(i, 53) * 3, function (px, py, k, dx, dy) { if (Math.abs(Math.atan2(dy, dx) - a / 2) < 0.35) return; Q.put(px, py, k > 0.8 ? LEAF[1] : LEAF[3]); }); if (i % 3 === 0) { Q.disc(cx, cy, 2.4, function (px, py, k) { Q.put(px, py, k < 0.5 ? GOLD[4] : hx2('#ffb8d8')); }); } } };
  FX.bush = function (Q, o, x, y, w, h) {                   // 比人還高的植物：一叢一叢疊起來，有的開花
    var i, n = Math.round(w * h / 420), k0 = o.x | 0; Q.oval(o.x + 4, o.y + 7, w / 2, h / 2, function (px, py) { Q.mix(px, py, INK, 0.4); }); for (i = 0; i < n; i++) { var a = hash(i, k0) * TAU, r = Math.sqrt(hash(i, k0 + 1)) * 0.72; bush(Q, o.x + Math.cos(a) * w / 2 * r, o.y + Math.sin(a) * h / 2 * r, 9 + hash(i, k0 + 2) * 7, k0 + i); }
    for (i = 0; i < 7; i++) { a = i / 7 * TAU + hash(k0, 4); var L = 15 + hash(i, k0 + 5) * 12; for (var j = 2; j < L; j++) { var u = j / L, wd = Math.sin(u * Math.PI) * 3.2, px = o.x + Math.cos(a + u * 0.4) * j, py = o.y + Math.sin(a + u * 0.4) * j * 0.9; for (var v = -wd; v <= wd; v++) Q.put(px - Math.sin(a) * v, py + Math.cos(a) * v, Math.abs(v) < 0.6 ? LEAF[4] : v < 0 ? LEAF[3] : LEAF[2]); } }
    if (hash(k0, 8) > 0.35) for (i = 0; i < 6; i++) { a = hash(i, k0 + 7) * TAU; Q.disc(o.x + Math.cos(a) * w * 0.32, o.y + Math.sin(a) * h * 0.32, 2.6, function (px, py, k) { Q.put(px, py, k < 0.45 ? GOLD[4] : hash(k0, 9) > 0.5 ? hx2('#ff8fd2') : hx2('#ff9a5c')); }); }
  };
  FX.desk = function (Q, o, x, y, w, h) { box(Q, x, y - 3, w, h + 3, WOOD[3], WOOD[4], WOOD[1]); Q.rect(x + 5, y + 1, w - 10, h - 9, o.f === 1 ? hx2('#2a4a38') : hx2('#3a4654')); Q.rect(x + 9, y + 3, 9, 11, CRM[3]); Q.rect(x + 11, y + 5, 5, 1, STEEL[1]); Q.rect(x + 11, y + 8, 5, 1, STEEL[1]); Q.rect(x + 11, y + 11, 3, 1, RED[2]); if (o.f === 1) { Q.rect(x + 24, y + 4, 12, 9, hx2('#e8dcc0')); for (var i = 0; i < 4; i++) Q.rect(x + 26, y + 5 + i * 2, 7, 1, INK); Q.disc(x + w - 14, y + 7, 3.4, function (px, py, k) { if (k > 0.45) Q.put(px, py, GOLD[3]); }); Q.rect(x + w - 12, y + 9, 8, 2, GOLD[3]); Q.rect(x + w - 6, y + 10, 2, 3, GOLD[3]); } else { Q.disc(x + w - 11, y + 6, 4, function (px, py, k) { Q.put(px, py, k > 0.7 ? CRM[1] : WOOD[1]); }); Q.rect(x + 22, y + 3, 10, 7, INK); Q.rect(x + 23, y + 4, 8, 5, hx2('#57d5c8')); } stool(Q, o.x, y - 9, [WOOD[1], WOOD[2], RED[1], RED[2]]); };
  FX.safe = function (Q, o, x, y, w, h) { box(Q, x, y - 4, w, h + 4, STEEL[1], STEEL[3], STEEL[0]); Q.rect(x + 3, y, w - 6, h - 5, STEEL[2]); Q.disc(o.x, o.y - 2, 4, function (px, py, k) { Q.put(px, py, k > 0.75 ? INK : k > 0.4 ? GOLD[3] : GOLD[1]); }); };
  FX.longt = function (Q, o, x, y, w, h) { Q.shade(x + 3, y + h, w, 7, 0.5); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, WOOD[2]); for (var i = 1; i < w - 1; i++) for (var j = 1; j < h - 1; j++) if (noise(x + i, (y + j) * 6, 14) > 0.62) Q.put(x + i, y + j, WOOD[3]); Q.rect(x + 1, y + 1, w - 2, 2, WOOD[4]); Q.rect(x + 5, y + 6, w - 10, 1, GOLD[3]); Q.rect(x + 5, y + h - 7, w - 10, 1, GOLD[2]); Q.rect(x + 5, y + 6, 1, h - 12, GOLD[3]); Q.rect(x + w - 6, y + 6, 1, h - 12, GOLD[3]); Q.rect(x + 22, y + 10, w - 44, h - 20, hx2('#1c2140')); for (i = 0; i < 5; i++) { var cx = x + 30 + i * (w - 60) / 4; Q.rect(cx - 1, o.y - 5, 3, 7, CRM[2]); Q.put(cx, o.y - 7, FIRE[2]); Q.put(cx, o.y - 6, FIRE[3]); Q.rect(cx - 3, o.y + 2, 7, 2, GOLD[3]); } for (i = 0; i < 6; i++) { cx = o.x - 112 + i * 46.4; Q.rect(cx - 3, y + 8, 4, 5, WHITE); Q.rect(cx + 2, y + 8, 4, 5, RED[2]); Q.rect(cx - 3, y + h - 13, 4, 5, RED[2]); Q.rect(cx + 2, y + h - 13, 4, 5, WHITE); } };
  FX.chair = function (Q, o, x, y, w, h) { var up2 = o.f === 2 && o.y < (C.floors[2].at[1] + 9) * T, cell = o.f === 3; Q.shade(x + 2, y + h, w, 4, 0.42); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, cell ? WOOD[2] : pal2.navy[2]); Q.rect(x + 3, y + 4, w - 6, h - 7, cell ? WOOD[3] : pal2.navy[3]); Q.rect(x + 1, up2 || cell ? y + 1 : y + h - 5, w - 2, 4, cell ? WOOD[4] : GOLD[2]); if (cell) { Q.rect(x + 2, y + 9, 3, 2, STEEL[2]); Q.rect(x + w - 5, y + 9, 3, 2, STEEL[2]); } };
  FX.wheel = function (Q, o) { Q.disc(o.x + 3, o.y + 6, o.w / 2, function (px, py) { Q.mix(px, py, INK, 0.35); }); Q.disc(o.x, o.y, o.w / 2, function (px, py, k, dx, dy) { Q.put(px, py, k > 0.96 ? INK : dx + dy < 0 ? GOLD[4] : GOLD[2]); }); };      // 轉盤本身是動的，另外畫
  FX.tower = function (Q, o) { var r = o.w / 2; Q.disc(o.x + 9, o.y + 14, r, function (px, py) { Q.mix(px, py, INK, 0.4); }); [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (d) { Q.rect(o.x + d[0] * r * 0.72 - 3, o.y + d[1] * r * 0.72 - 3, 7, 7, STEEL[1]); }); Q.disc(o.x, o.y - 5, r - 2, function (px, py, k, dx, dy) { var a = Math.atan2(dy, dx); Q.put(px, py, k > 0.96 ? INK : Math.floor(a / TAU * 24) % 2 ? step(WOOD, 0.5 - (dx + dy) / r * 0.3) : step(WOOD, 0.62 - (dx + dy) / r * 0.3)); if (k > 0.62 && k < 0.68) Q.put(px, py, STEEL[1]); }); Q.disc(o.x, o.y - 5, 5, function (px, py, k) { Q.put(px, py, k > 0.7 ? INK : STEEL[3]); }); for (var i = 0; i < 5; i++) { Q.rect(o.x + r - 6, o.y - 10 + i * 5, 9, 1, STEEL[2]); } };
  FX.sign = function (Q, o, x, y, w, h) { Q.shade(x, y + h, w, 5, 0.4); Q.rect(x, y, w, 3, STEEL[1]); Q.rect(x, y + h - 4, w, 3, STEEL[0]); for (var i = 0; i < w; i += 14) { Q.line(x + i, y + 1, x + i + 14, y + h - 3, STEEL[2]); Q.line(x + i + 14, y + 1, x + i, y + h - 3, STEEL[1]); Q.rect(x + i, y - 3, 3, h + 3, STEEL[2]); } Q.rect(x + 3, y + 6, w - 6, 5, hx2('#7a1f4a')); Q.rect(x + 3, y + 7, w - 6, 2, hx2('#ff7ab8')); };      // 霓虹招牌的背面：鐵架，光從另一邊透過來
  FX.box = function (Q, o, x, y, w, h) { box(Q, x, y - 5, w, h + 5, STEEL[2], STEEL[4], STEEL[0]); Q.disc(o.x, o.y - 2, Math.min(w, h) / 2 - 3, function (px, py, k) { Q.put(px, py, k > 0.9 ? INK : STEEL[0]); }); for (var i = 3; i < w - 3; i += 3) Q.rect(x + i, y + h - 6, 1, 4, STEEL[0]); };
  FX.locker = function (Q, o, x, y, w, h) { box(Q, x, y - 6, w, h + 6, STEEL[1], STEEL[3], STEEL[0]); for (var i = 1; i + 13 <= w; i += 14) { Q.rect(x + i, y - 4, 13, h + 1, [hx2('#4d6a86'), hx2('#56728e'), hx2('#456079')][Math.floor(hash(i, 3) * 3)]); Q.rect(x + i, y - 4, 13, 1, hx2('#7f9cb8')); Q.rect(x + i + 3, y, 7, 1, INK); Q.rect(x + i + 3, y + 2, 7, 1, INK); Q.rect(x + i + 10, y + 5, 2, 3, GOLD[3]); if (hash(i, 8) > 0.72) { Q.rect(x + i + 4, y + 8, 6, 5, hx2('#26334a')); Q.rect(x + i + 5, y + 8, 4, 1, GOLD[3]); } } };
  FX.screens = function (Q, o, x, y, w, h) { Q.shade(x, y + h, w, 6, 0.4); Q.rect(x, y - 8, w, h + 8, INK); for (var j = 0; j < 2; j++) for (var i = 0; i < 8; i++) { var sx = x + 2 + i * (w - 4) / 8, sy = y - 6 + j * 11; Q.rect(sx, sy, (w - 4) / 8 - 2, 9, hx2('#123038')); Q.rect(sx, sy, (w - 4) / 8 - 2, 1, hx2('#2f6f78')); } };      // 畫面是動的，另外畫
  FX.boxes = function (Q, o, x, y, w, h) { var hz = w > h, i, j; box(Q, x, y - (hz ? 7 : 0), w, h + (hz ? 7 : 0), GOLD[1], GOLD[3], GOLD[0]); for (j = hz ? -5 : 2; j + 6 <= h; j += 7) for (i = 2; i + (hz ? 9 : 6) <= w; i += hz ? 10 : 7) { Q.rect(x + i, y + j, hz ? 9 : 6, 6, hash(i, j + (o.x | 0)) > 0.08 ? GOLD[2] : INK); Q.rect(x + i, y + j, hz ? 9 : 6, 1, GOLD[4]); Q.put(x + i + (hz ? 4 : 2), y + j + 3, INK); } };
  FX.cash = function (Q, o, x, y, w, h) { Q.shade(x + 2, y + h, w, 6, 0.45); Q.rect(x, y, w, h, INK); Q.rect(x + 1, y + 1, w - 2, h - 2, WOOD[1]); var gold = hash(o.x | 0, 2) > 0.45, i, j; for (j = 0; j < 3; j++) for (i = 0; i < 4; i++) { var bx = x + 3 + i * 11, by = y + 2 + j * 9; if (gold) { Q.rect(bx, by, 10, 7, GOLD[1]); Q.rect(bx, by, 10, 4, GOLD[3]); Q.rect(bx + 1, by, 8, 1, GOLD[4]); } else { Q.rect(bx, by, 10, 7, hx2('#2f6a45')); Q.rect(bx, by, 10, 5, hx2('#6fae7d')); Q.rect(bx + 4, by, 2, 7, CRM[2]); } } if (gold) { for (i = 0; i < 2; i++) { Q.rect(x + 12 + i * 12, y - 4, 10, 6, GOLD[2]); Q.rect(x + 12 + i * 12, y - 4, 10, 3, GOLD[4]); } } else for (i = 0; i < 12; i++) Q.disc(x + 6 + hash(i, 71) * (w - 12), y + h - 2 + hash(i, 72) * 7, 1.6, function (px, py, k) { Q.put(px, py, k > 0.6 ? GOLD[2] : GOLD[4]); }); };
  // ---- 樓層之間 ----
  FX.car = function (Q, o, x, y, w, h) { var staff = o.staff, i; Q.rect(x, y, w, h, INK); for (var j = 1; j < h - 1; j++) for (i = 1; i < w - 1; i++) Q.put(x + i, y + j, staff ? step(STEEL, 0.18 + noise(x + i, y + j, 7) * 0.3) : step(pal2.navy, 0.25 + noise(x + i, y + j, 9) * 0.5)); var q = staff ? hx2('#e0b23a') : GOLD[4]; Q.rect(x + 1, y + 1, w - 2, 2, q); Q.rect(x + 1, y + h - 3, w - 2, 2, q); Q.rect(x + 1, y + 1, 2, h - 2, q); Q.rect(x + w - 3, y + 1, 2, h - 2, q); if (!staff) { Q.disc(o.x, o.y, Math.min(w, h) / 2 - 6, function (px, py, k, dx, dy) { if (k > 0.86 || (k < 0.8 && Math.abs(Math.abs(dx) - Math.abs(dy)) < 1.2)) Q.put(px, py, GOLD[2]); }); } else for (i = 5; i < w - 4; i += 6) Q.rect(x + i, y + 5, 1, h - 10, STEEL[0]); };
  FX.steps = function (Q, o, x, y, w, h) { for (var j = 0; j < h; j++) { var u = o.flip ? h - 1 - j : j, k = u & 7, d = u / h; for (var i = 0; i < w; i++) { var c = k === 0 ? STEEL[3] : k === 7 ? INK : step(o.red ? RED : SERV, 0.5 - d * 0.4 + k / 30); Q.put(x + i, y + j, [c[0] * (1 - d * 0.55), c[1] * (1 - d * 0.55), c[2] * (1 - d * 0.5)]); } } Q.rect(x, y, 2, h, o.red ? GOLD[2] : STEEL[1]); Q.rect(x + w - 2, y, 2, h, o.red ? GOLD[2] : STEEL[1]); };
  FX.ladderway = FX.steps;
  FX.vent = function (Q, o, x, y, w, h) { box(Q, x, y - 3, w, h + 3, STEEL[2], STEEL[4], STEEL[0]); for (var j = 3; j < h - 4; j += 5) { Q.rect(x + 4, y + j, w - 8, 3, INK); Q.rect(x + 4, y + j + 3, w - 8, 1, STEEL[4]); } [[2, 0], [w - 4, 0], [2, h - 4], [w - 4, h - 4]].forEach(function (p) { Q.rect(x + p[0], y + p[1], 2, 2, STEEL[4]); }); };
  C.links.forEach(function (l) { if (!C.isOpen(l.f)) return; var b = l.box, o = { t: l.lift ? 'car' : { vent: 'vent', gvent: 'vent', gvent2: 'vent', sewer: 'ladder', sewer2: 'manhole', crypt: 'hatch', crypt2: 'hatch', dumb: 'dumbbox', dumb2: 'dumbbox' }[l.id] || 'steps', x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h, f: l.f, soft: 1, open: true, staff: l.id === 'stafflift', red: l.id === 'stairs', flip: l.id === 'stairs' && l.f === 0 }; if (l.id !== 'jump' && l.id !== 'stairs') P.push(o); });

  // V0.58：新區域和新擺設
  var KIT = { C: C, FX: FX, LOOK: LOOK, pal: pal, hx: hx, hash: hash, noise: noise, step: step, up: up, box: box, ball: ball, stool: stool, edge: edge, tile: tile, solid: solid, INK: INK, GOLD: GOLD, WOOD: WOOD, STEEL: STEEL, MARB: MARB, RED: RED, CRM: CRM, WHITE: WHITE, GLASS: GLASS, SERV: SERV, FIRE: FIRE, LEAF: LEAF }; MORE.forEach(function (q) { if (q) MX.push(q.install(KIT)); });
  function sea(tx, ty) { return !!MX[0] && MX[0].isSea(tx, ty); }
  function mapc() { MX.forEach(function (q) { for (var r in q.MAPC) MAPC[r] = q.MAPC[r]; }); }

  // 每一件家具會碰到哪裡（影子、椅子會超出一點）
  var ORDER = { carpet: 0, puddle: 0, stage: 1, neon: 1, car: 0, steps: 0, vent: 1, pool: 0, dais: 0, manhole: 0, hatch: 0, ladder: 0 }, BOX = [];
  function boxOf(o) { var m = o.t === 'statue' ? 12 : 34; return { o: o, x0: o.x - o.w / 2 - m, y0: o.y - o.h / 2 - m, x1: o.x + o.w / 2 + m, y1: o.y + o.h / 2 + m }; }
  function order(l) { return l.sort(function (a, b) { var p = ORDER[a.o.t] === undefined ? 5 : ORDER[a.o.t], q = ORDER[b.o.t] === undefined ? 5 : ORDER[b.o.t]; return p - q || a.o.y + a.o.h / 2 - b.o.y - b.o.h / 2; }); }
  // 載入一層：第一次走進去（或電梯正要去）的時候算一次，留著；MS = 花了幾毫秒
  function need(fi) {
    var F = C.floors[fi], L = SETS[fi], t0; if (!L) { t0 = now(); fill(F); glaze(F); L = SETS[fi] = { L: LIGHTS = [], S: SCONCE = [], B: null }; var l = P.filter(function (o) { return o.f === fi; }); l.forEach(propLight); roomLight(fi); MX.forEach(function (q) { if (q.room) q.room(fi, light); }); sconces(F, l); L.B = order(l.map(boxOf)); L.ms = now() - t0; } LIGHTS = L.L; SCONCE = L.S; BOX = L.B; return L;
  }

  /*
   * 一塊分成好幾步算：job(cx, cy).run(ms) 算大約 ms 毫秒就停下來，算完回傳 true（圖在 .Q）。
   * 走路的時候先算外面一圈，一次只花一點點時間，手機也不會頓；chunk() = 一次算完。
   */
  function job(cx, cy) {
    var x0 = cx * CH, y0 = cy * CH, Q = Pix(x0, y0, CH, CH), d = Q.d, i, j, k, px, py, tx, ty, c, ch, near = [], any = false, phase = 0, row = 0, fi0 = floorOf((x0 + CH / 2) >> 4, (y0 + CH / 2) >> 4); need(fi0);
    for (ty = y0 >> 4; ty < (y0 + CH) >> 4 && !any; ty++) for (tx = x0 >> 4; tx < (x0 + CH) >> 4; tx++) if (!solid(tile(tx, ty)) || wallOf(tx, ty) || view(tx, ty) || sea(tx, ty) || GLASSY[ty * W + tx]) { any = true; break; }
    function floorRow() {
      py = y0 + row; if (!any) { for (px = x0; px < x0 + CH; px++) Q.put(px, py, wallPixel(px, py, px >> 4, py >> 4)); return; }
      for (px = x0; px < x0 + CH; px++) {
      tx = px >> 4; ty = py >> 4; ch = tile(tx, ty); k = ((py - y0) * CH + px - x0) * 4;
      if (solid(ch)) c = view(tx, ty) ? garden(px, py) : sea(tx, ty) ? MX[0].sea(px, py) : wallPixel(px, py, tx, ty);
      else { c = floorAt(px, py, ch); var s = 0; if ((py & 15) < 7 && solid(tile(tx, ty - 1))) s = 0.42 - (py & 15) * 0.045; else if ((px & 15) < 3 && solid(tile(tx - 1, ty))) s = 0.26; if (s) c = [c[0] + (INK[0] - c[0]) * s, c[1] + (INK[1] - c[1]) * s, c[2] + (INK[2] - c[2]) * s]; }
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
    }
    function things() {
    need(fi0);
    // 迴廊的欄杆：金色的扶手和一根一根的小柱子
    for (ty = y0 >> 4; ty < (y0 + CH) >> 4; ty++) for (tx = x0 >> 4; tx < (x0 + CH) >> 4; tx++) if (tile(tx, ty) === '~') { X = tx * T; Y = ty * T; [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(function (q) { var o = tile(tx + q[0], ty + q[1]); if (o === '~' || solid(o)) return; for (var u = 0; u < 16; u++) { var rx = q[0] ? (q[0] < 0 ? X : X + 12) : X + u, ry = q[1] ? (q[1] < 0 ? Y : Y + 12) : Y + u; if (q[1]) { Q.rect(rx, ry, 1, 4, [0, 0, 0]); Q.put(rx, ry, GOLD[4]); Q.put(rx, ry + 1, GOLD[3]); Q.put(rx, ry + 2, u % 5 === 0 ? GOLD[3] : GOLD[1]); } else { Q.put(rx, ry, GOLD[4]); Q.put(rx + 1, ry, GOLD[3]); Q.put(rx + 2, ry, u % 5 === 0 ? GOLD[3] : GOLD[1]); Q.put(rx + 3, ry, [0, 0, 0]); } } }); }
    // 跑道的欄杆：白色的橫桿，隔一段一根柱子
    for (ty = y0 >> 4; ty < (y0 + CH) >> 4; ty++) for (tx = x0 >> 4; tx < (x0 + CH) >> 4; tx++) if (tile(tx, ty) === 'f') { var X = tx * T + 8, Y = ty * T + 8, e = false; [[1, 0], [0, 1], [1, 1], [-1, 1], [-1, 0], [0, -1], [-1, -1], [1, -1]].forEach(function (q) { if (tile(tx + q[0], ty + q[1]) !== 'f' || (q[0] && q[1] && (tile(tx + q[0], ty) === 'f' || tile(tx, ty + q[1]) === 'f'))) return; e = true; for (var u = 0; u <= 8; u++) { Q.mix(X + q[0] * u + 1, Y + q[1] * u + 5, INK, 0.35); Q.rect(X + q[0] * u, Y + q[1] * u - 1, 2, 3, u % 8 < 4 ? WHITE : CRM[2]); } }); ball(Q, X, Y, 3.6, [CRM[0], CRM[1], CRM[2], CRM[3]]); void e; }
    // 擂台的鐵籠：一根一根的鐵柱、菱形的網
    for (ty = y0 >> 4; ty < (y0 + CH) >> 4; ty++) for (tx = x0 >> 4; tx < (x0 + CH) >> 4; tx++) if (tile(tx, ty) === 'C') { X = tx * T; Y = ty * T; var side = tile(tx, ty - 1) === 'C' && tile(tx, ty + 1) === 'C' && tile(tx - 1, ty) !== 'C', u1; for (u1 = 0; u1 < 16; u1++) for (var u2 = 0; u2 < (side ? 5 : 9); u2++) if ((u1 + u2) % 5 === 0 || (u1 - u2 + 20) % 5 === 0) { if (side) Q.put(X + 6 + u2, Y + u1, STEEL[2]); else Q.put(X + u1, Y + 3 + u2, STEEL[2]); } if (side) { Q.rect(X + 5, Y, 1, 16, STEEL[3]); Q.rect(X + 11, Y, 1, 16, STEEL[1]); } else { Q.rect(X, Y + 2, 16, 1, STEEL[4]); Q.rect(X, Y + 12, 16, 1, STEEL[1]); Q.shade(X, Y + 13, 16, 3, 0.4); } if ((tx + ty) % 4 === 0) ball(Q, X + 8, Y + 7, 3.4, [STEEL[0], STEEL[1], STEEL[3], STEEL[4]]); }
    for (i = 0; i < BOX.length; i++) if (BOX[i].x1 > x0 && BOX[i].y1 > y0 && BOX[i].x0 < x0 + CH && BOX[i].y0 < y0 + CH) draw(Q, BOX[i].o);
    for (i = 0; i < SCONCE.length; i++) { c = SCONCE[i]; if (c[0] < x0 - 8 || c[1] < y0 - 10 || c[0] > x0 + CH + 8 || c[1] > y0 + CH + 8) continue; if (c[2] === 1) { Q.rect(c[0] - 2, c[1] + 1, 5, 2, GOLD[3]); Q.rect(c[0] - 1, c[1] + 3, 3, 2, GOLD[1]); Q.rect(c[0] - 2, c[1] - 3, 5, 4, LOOK[c[3]].sconce); Q.rect(c[0] - 1, c[1] - 2, 3, 2, WHITE); } else { Q.rect(c[0] - 1, c[1] - 4, 2, 3, STEEL[1]); ball(Q, c[0], c[1], 2.6, [FIRE[1], FIRE[2], FIRE[3], FIRE[3]]); } }
    // ---- 打光（2×2 一格）----
    for (i = 0; i < LIGHTS.length; i++) { c = LIGHTS[i]; if (c[0] + c[2] > x0 && c[1] + c[2] > y0 && c[0] - c[2] < x0 + CH && c[1] - c[2] < y0 + CH) near.push(c); }
    }
    function lightRow() {
      j = row; for (i = 0; i < CH; i += 2) {
      px = x0 + i + 1; py = y0 + j + 1; tx = px >> 4; ty = py >> 4; var am = ambOf(tx, ty), r = am[0], g = am[1], b = am[2], lit = !solid(tile(tx, ty)) || wallOf(tx, ty);
      if (view(tx, ty) || sea(tx, ty)) { r = g = b = 1; lit = false; } if (lit) for (k = 0; k < near.length; k++) { var l = near[k], q = 1 - Math.sqrt((px - l[0]) * (px - l[0]) + (py - l[1]) * (py - l[1])) / l[2]; if (q <= 0) continue; q = q * q * (3 - 2 * q) * l[3] * 0.62; r += q * l[4][0] / 255; g += q * l[4][1] / 255; b += q * l[4][2] / 255; } else if (!view(tx, ty) && !sea(tx, ty)) r = g = b = 1;
      for (var m = 0; m < 4; m++) { var dx = m & 1, dy = m >> 1, dt = (hash(px + dx, py + dy) - 0.5) * 0.06; k = ((j + dy) * CH + i + dx) * 4; d[k] *= Math.max(0.12, Math.min(1.45, Math.floor((r + dt) * 16) / 16)); d[k + 1] *= Math.max(0.12, Math.min(1.42, Math.floor((g + dt) * 16) / 16)); d[k + 2] *= Math.max(0.14, Math.min(1.5, Math.floor((b + dt) * 16) / 16)); }
    }
    }
    return {
      Q: Q, cx: cx, cy: cy,
      run: function (ms) {
        var t = ms === undefined ? 0 : now(), n = 0;
        for (;;) {
          if (phase === 0) { floorRow(); if (++row >= CH) { row = 0; phase = any ? 1 : 3; } } else if (phase === 1) { things(); phase = 2; } else if (phase === 2) { lightRow(); row += 2; if (row >= CH) phase = 3; } else return true;
          if (ms !== undefined && phase < 3 && (++n & 3) === 0 && now() - t >= ms) return false;
        }
      }
    };
  }
  function chunk(cx, cy) { var J = job(cx, cy); J.run(); return J.Q; }
  // 落地窗外面的夜景庭院：只能看——草坡、樹、一池水、遠處的燈
  var VIEW = []; C.floors.forEach(function (F) { if (C.isOpen(F.i)) F.notes.forEach(function (n) { if (n.t === 'view') VIEW.push([F.at[0] + n.r[0], F.at[1] + n.r[1], F.at[0] + n.r[2], F.at[1] + n.r[3]]); }); });
  function view(tx, ty) { for (var i = 0; i < VIEW.length; i++) if (tx >= VIEW[i][0] && tx <= VIEW[i][2] && ty >= VIEW[i][1] && ty <= VIEW[i][3]) return true; return false; }
  var NG = pal('#0f1f2c', '#15303a', '#1c4246', '#275650', '#3a6f5e'), NW = pal('#132a4c', '#1b3a66', '#2a5488', '#5f8fc0');
  function garden(px, py) {      // V0.58：庭院縮短了（北邊是深海廊），水池跟著小一點
   
    var n = noise(px, py, 17) * 0.6 + noise(px, py, 5) * 0.4, s = hash(px, py), v = VIEW[0], cx = (v[0] + v[2] + 1) * 8, cy = (v[1] + v[3] + 1) * 8 + 6, u = (px - cx) / 104, w = (py - cy) / 32, d = u * u + w * w, i, c = step(NG, 0.1 + n * 0.6 + s * 0.08);
    if (d < 1) { c = step(NW, 0.1 + n * 0.45); if (Math.abs(px - cx + 30) < 9 - Math.abs(py - cy + 8) * 0.6 && (py & 3) < 2) c = hx2('#e8eefc'); if (s > 0.995) c = NW[3]; return c; } if (d < 1.12) return STEEL[1];
    for (i = 0; i < 26; i++) { var ax = v[0] * T + hash(i, 61) * (v[2] - v[0] + 1) * T, ay = v[1] * T + hash(i, 62) * (v[3] - v[1] + 1) * T, r = 9 + hash(i, 63) * 13, e = Math.sqrt((px - ax) * (px - ax) + (py - ay) * (py - ay)) / r; if (e < 1 && (ax - cx) * (ax - cx) / 17000 + (ay - cy) * (ay - cy) / 3600 > 1.1) { if (e > 0.85 && s < 0.4) continue; c = step(NG, 0.55 - ((px - ax) + (py - ay)) / r * 0.3 + (s - 0.5) * 0.4); if (i % 4 === 0 && e < 0.16) c = FIRE[2]; } }
    return c;
  }

  // ================================================================== 大地圖的底圖：一格 = S 個點
  var MAPC = { gallery: '#8a6a52', landing: '#8a6a52', red: '#a02336', green: '#3f8a4c', box1: '#8a3f66', box2: '#8a3f66', box3: '#8a3f66', box4: '#8a3f66', boss: '#7a5434', staff2: '#4a463c', long: '#3a3b66', foyer: '#5f7290', goddess: '#e08fbc', roof: '#465066', hallB: '#4c5256', guard: '#5f7f9c', watch: '#3b6a72', cell1: '#4a4854', cell2: '#4a4854', pipes: '#40444a', vault: '#8f9a96', inner: '#b0964a', liftB: '#5f7290', yard: '#33405e', alley: '#2b3142', hall: '#b0935c', north: '#7a4456', coin: '#a040a0', staffW: '#4a463c', staffE: '#4a463c', prep: '#4a463c', track: '#6f8a55', dining: '#a8703f', lounge: '#8a4438', link: '#6d5190', auction: '#6a55b0', lift0: '#6d8097', jack: '#2a8a60', bar: '#54356e', kitchen: '#9aa8b0' };
  function plan(fi, S) {
    var F = C.floors[fi], w = F.w * S, h = F.rows * S, Q = Pix(0, F.y0 * S, w, h), tx, ty, i, j, r, c, ch, q; need(fi); mapc();      // V0.58：最上面一排是 F.y0（地面層往北多了 28 排）
    for (ty = F.y0; ty < F.h; ty++) for (tx = 0; tx < F.w; tx++) {
      ch = F.g[ty][tx]; r = room(F.at[0] + tx, F.at[1] + ty); if (solid(ch) && sea(F.at[0] + tx, F.at[1] + ty)) c = hx2('#0c2540'); else if (solid(ch)) { c = null; for (i = 0; i < 8; i++) if ((F.g[ty + AR[i][1]] || [])[tx + AR[i][0]] && !solid(F.g[ty + AR[i][1]][tx + AR[i][0]])) { c = hx2('#d9cfb8'); break; } if (!c) continue; }
      else c = ch === '~' ? hx2('#1a1420') : ch === 's' ? hx2('#c99a63') : ch === 'g' ? hx2('#4d8a42') : ch === 'f' ? hx2('#f0e6cf') : ch === 'C' ? hx2('#a5afbb') : ch === 't' ? hx2('#d3be98') : hx2(MAPC[r] || '#6b6476');
      for (j = 0; j < S; j++) for (i = 0; i < S; i++) { q = solid(ch) ? c : up(c, ((tx + ty) & 1) ? 0 : 7); Q.put(tx * S + i, ty * S + j, q); }
    }
    F.props.forEach(function (o) { if (o.soft && o.t !== 'barc' || o.t === 'rope' || o.t === 'barp') return; if (o.t === 'pond' || o.t === 'bush' || o.t === 'cash' || o.t === 'boxes' || o.t === 'wheel' || o.t === 'big' || o.t === 'cardt' || o.t === 'bigwheel') { Q.oval(o.x * S, o.y * S, o.w / 2 * S, o.h / 2 * S, function (px, py) { Q.put(px, py, { pond: hx2('#57a3c8'), bush: LEAF[3], cash: GOLD[3], boxes: GOLD[2], wheel: WHITE, big: RED[2], cardt: hx2('#2a7a56'), bigwheel: GOLD[4] }[o.t]); }); return; } var x = (o.x - o.w / 2) * S, y = (o.y - o.h / 2) * S, q = o.t === 'statue' || o.t === 'gold' ? GOLD[4] : o.t === 'slots' ? hx2('#ffd34d') : o.t === 'dice' ? RED[3] : o.t === 'jackt' ? hx2('#7fe0b0') : o.t === 'fountain' ? hx2('#8fd0e6') : hx2('#241d2c'); if (o.t === 'barc') Q.oval(o.x * S, o.y * S, o.w / 2 * S, o.h / 2 * S, function (px, py, k, dx, dy) { if (dy >= 0 && k > 0.78) Q.put(px, py, hx2('#d9a05a')); }); else if (o.round) Q.oval(o.x * S, o.y * S, o.w / 2 * S, o.h / 2 * S, function (px, py) { Q.put(px, py, q); }); else Q.rect(x, y, Math.max(1, o.w * S), Math.max(1, o.h * S), q); });
    return Q;
  }

  // 會員卡的顏色：[底, 亮, 暗]（0 所有人 ~ 11 粉鑽；99 不開放）
  var CARD = { 0: ['#f4f0e4', '#ffffff', '#a89f8a'], 1: ['#8d929e', '#c4c9d4', '#565b66'], 2: ['#a970ff', '#d6b8ff', '#6a3cc0'], 3: ['#3f6fe0', '#8fb0ff', '#2445a0'], 4: ['#d8e4ee', '#ffffff', '#93a5b5'], 5: ['#f59a23', '#ffd08a', '#a8600f'], 6: ['#e8304f', '#ff8a9c', '#971a32'], 7: ['#8df1ff', '#e2fcff', '#3fa9bd'], 8: ['#22c37a', '#86f0b8', '#127a4a'], 9: ['#f4c63a', '#fff0a8', '#a67c12'], 10: ['#2f9bff', '#9fd2ff', '#1761b0'], 11: ['#ff8fd2', '#ffd3ee', '#c04a92'], 99: ['#5a5560', '#8a8494', '#2f2b36'] };
  // 會員卡的小圖（12×9）
  function card(lv) { var q = CARD[lv].map(hx), Q = Pix(0, 0, 13, 9); Q.rect(0, 0, 13, 9, INK); Q.rect(1, 1, 11, 7, q[0]); Q.rect(1, 1, 11, 1, q[1]); Q.rect(1, 7, 11, 1, q[2]); Q.rect(2, 3, 3, 2, lv === 0 ? q[2] : GOLD[4]); for (var i = 6; i < 11; i++) Q.put(i, 3, q[2]); Q.put(6, 5, q[2]); Q.put(7, 5, q[2]); Q.put(9, 5, q[1]); if (lv >= 7 && lv < 99) { Q.put(10, 5, WHITE); Q.put(10, 4, q[1]); } return Q; }

  return { CH: CH, chunk: chunk, job: job, plan: plan, card: card, CARD: CARD, MAPC: MAPC, LOOK: LOOK, need: need, floorOf: floorOf, loaded: function () { return SETS.map(function (q) { return q ? Math.round(q.ms * 10) / 10 : -1; }); }, hx: hx, GOLD: GOLD, hash: hash, grass: grass, PROPS: P, more: function () { return MX[0]; }, lounge: function () { return MX[1]; } };
});
