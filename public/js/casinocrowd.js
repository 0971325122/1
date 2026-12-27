/*
 * PIXEL ARENA - 賭場裡的客人、工作人員和賽馬（V0.56 第 4 批，PA.CasinoCrowd）
 *
 * 客人只是背景：不擋人、打不到、不影響勝負。**伺服器完全不管他們**——每個人在第幾秒站在哪裡、做什麼動作，都是「共用的時間」算出來的，
 *   所以同一個房間的人看到的是同一群客人，也不用多傳任何東西。看不到的區域不算。
 * 工作人員（C.npcs，位置在 shared/casino.js）站在自己的位置上，靠近會說話，說什麼看會員等級（casinotalk.js）。
 *
 * 上半部只算位置（瀏覽器和 Node 都能載入，測試用）：
 *   guests          每一個客人 { i, a 哪一區, look, st 站的位置 [{ x, y, dir, acts }], kind: 'stay' 待著 / 'move' 換位置 / 'roam' 到處走 / 'serve' 端盤子 }
 *   prep(g, 擋不擋人)   第一次要用到的時候，算好他走的路
 *   pose(g, t, out)  這一刻的 { x, y, dir, fr 第幾格, act, walk }
 *   staff           工作人員 { x, y, dir, act, look, role }；race(t) 賽馬的狀態、steed(k, t, out) 每一匹馬
 * 下半部 view() 是畫面：圖第一次用到才算、放進幾張大圖裡重複用；一幀最多算幾張，手機的客人只有四成。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/casino.js'), require('./casinofolk.js'), require('../../shared/gamble.js'), null);
  else { root.PA = root.PA || {}; root.PA.CasinoCrowd = factory(root.PA.CASINO, root.PA.CasinoFolk, root.PA.GAMBLE, root.PA); }
})(typeof self !== 'undefined' ? self : this, function (C, K, G, PA) {
  'use strict';
  var T = 16, TAU = Math.PI * 2, H = K.hash, SPEED = 40, CELL = 8, TALK = 64;      // TALK：離工作人員多近會說話（隔著櫃檯也要聽得到）
  function dirOf(dx, dy) { return ((Math.round(Math.atan2(dy, dx) / (TAU / 8)) % 8) + 8) % 8; }

  // ================================================================== 每一種家具旁邊可以站（坐）在哪裡
  var SPOT = {
    slots: function (o, add) { var hz = o.w > o.h, n = Math.round((hz ? o.w : o.h) / 16), j, s, L = o.x - o.w / 2, U = o.y - o.h / 2; for (s = 0; s < 2; s++) for (j = s; j < n; j += 2) if (hz) add(L + (j + 0.5) * o.w / n, s ? o.y + o.h / 2 + 9 : U - 9, s ? 6 : 2, 'slot'); else add(s ? o.x + o.w / 2 + 9 : L - 9, U + (j + 0.5) * o.h / n, s ? 4 : 0, 'slot'); },
    dice: function (o, add) { var y = o.y + o.h / 2 + 9; [-17, 0, 17].forEach(function (q) { add(o.x + q, y, 6, 'bet'); }); add(o.x - o.w / 2 - 10, o.y + 2, 0, 'bet'); add(o.x + o.w / 2 + 10, o.y + 2, 4, 'bet'); add(o.x - 20, o.y - o.h / 2 - 9, 2, 'bet'); add(o.x + 20, o.y - o.h / 2 - 9, 2, 'watch'); },
    roul: function (o, add) { SPOT.dice(o, add); }, bigwheel: function (o, add) { for (var i = 0; i < 5; i++) add(o.x + (i - 2) * 19, o.y + o.h / 2 + 20, 6, 'watch'); }, cardt: function (o, add) { [[-1, 0.5], [1, 0.5], [-0.5, 1.1], [0.5, 1.1]].forEach(function (d) { var x = o.x + d[0] * (o.w / 2 + 11), y = o.y + d[1] * (o.h / 2 + 7); add(x, y, dirOf(o.x - x, o.y - y), 'card'); }); },
    jackt: function (o, add) { var r = o.w / 2; for (var i = 0; i < 5; i++) { var a = Math.PI * (0.12 + i * 0.19), x = o.x + Math.cos(a) * (r + 8), y = o.y - o.h / 2 + 4 + Math.sin(a) * (o.h + 8); add(x, y, dirOf(o.x - x, o.y - y), 'card'); } },
    dine: function (o, add) { [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(function (d, i) { if (K2(i, o.x | 0) < 0.22) return; add(o.x + d[0] * 21, o.y + d[1] * 21, dirOf(-d[0], -d[1]), 'meal'); }); },
    table: function (o, add) { [[-0.9, 0.4], [0.9, 0.5], [0.1, -1]].forEach(function (d, i) { if (K2(i, o.x | 0) > 0.18) add(o.x + d[0] * 17, o.y + d[1] * 17, dirOf(-d[0], -d[1]), 'meal'); }); },
    barc: function (o, add) { var r1 = o.w / 2, i, a; for (i = 0; i < 11; i++) { a = Math.PI * (i + 0.5) / 11; if (K2(i, 31) > 0.2) add(o.x + Math.cos(a) * (r1 + 9), o.y + Math.sin(a) * (r1 * 0.96 + 9), dirOf(-Math.cos(a), -Math.sin(a)), 'meal'); } },
    big: function (o, add) { for (var i = 0; i < 9; i++) { var a = i / 9 * TAU + 0.5; if (a > 4.2 && a < 5.2) continue; add(o.x + Math.cos(a) * (o.w / 2 + 10), o.y + Math.sin(a) * (o.h / 2 + 10), dirOf(-Math.cos(a), -Math.sin(a)), 'card'); } },
    seat: function (o, add) { var F = C.floors[0]; add(o.x, o.y, dirOf((F.at[0] + 124.8) * T - o.x, (F.at[1] + 16) * T - o.y), 'lot'); },
    // V0.58：拳場的看台、教堂的長椅、舊館的賭桌和手搖機器
    bleach: function (o, add) { var B = C.byId.cage, F = C.floors[B.f], cx = (F.at[0] + 94) * T, hz = o.w > o.h, r, i; for (r = 0; r < 2; r++) for (i = r ? 14 : 5; i + 10 < (hz ? o.w : o.h); i += 19) if (hz) add(o.x - o.w / 2 + 6 + i, o.y - 6 + r * 12, 2, 'ring'); else add(o.x + (r ? 6 : -6), o.y - o.h / 2 + 6 + i, o.x < cx ? 0 : 4, 'ring'); },
    pew: function (o, add) { [-26, 0, 26].forEach(function (q) { add(o.x + q, o.y + 3, 6, 'pray'); }); },
    oldt: function (o, add) { for (var i = 0; i < 6; i++) { var a = i / 6 * TAU + 0.4, x = o.x + Math.cos(a) * (o.w / 2 + 8), y = o.y + Math.sin(a) * (o.h / 2 + 7); add(x, y, dirOf(o.x - x, o.y - y), 'card'); } },
    crank: function (o, add) { add(o.x + (o.flip ? -20 : 20), o.y + 2, o.flip ? 0 : 4, 'slot'); },
    stand: function (o, add) { for (var r = 0; r < 2; r++) for (var i = r ? 14 : 4; i + 12 < o.w; i += 20) add(o.x - o.w / 2 + 6 + i, o.y - o.h / 2 + 7 + r * 12, 6, 'fan'); },
    sofa: function (o, add) { var hz = o.w > o.h, n = Math.max(1, Math.floor((hz ? o.w : o.h) / 24)); for (var i = 0; i < n; i++) if (hz) add(o.x - o.w / 2 + (i + 0.5) * o.w / n, o.y + 3, 2, 'lounge'); else add(o.x + 3, o.y - o.h / 2 + (i + 0.5) * o.h / n, 0, 'lounge'); },
    bench: function (o, add) { var hz = o.w > o.h, up = o.y > (C.floors[0].at[1] + 90) * T && o.f === 0; for (var i = 0; i < 2; i++) if (hz) add(o.x + (i ? 14 : -14), o.y + (up ? -2 : 3), up ? 6 : 2, 'lounge'); else add(o.x - 3, o.y + (i ? 14 : -14), 4, 'lounge'); },
    chair: function (o, add) { add(o.x, o.y, o.y < C.floors[2].box.y + 9 * T ? 2 : 6, 'card'); },
    vend: function (o, add) { add(o.x, o.y + 27, 6, 'wait'); }, vendbad: function (o, add) { add(o.x, o.y + 27, 6, 'mad'); },
    cart: function (o, add) { add(o.x - 8, o.y + 22, 6, 'wait'); add(o.x + 16, o.y + 40, 6, 'wait'); },
    counter: function (o, add) { if (o.w > o.h) { add(o.x, o.y - 22, 2, 'wait'); add(o.x - 6, o.y - 48, 2, 'wait'); add(o.x + 8, o.y - 74, 2, 'wait'); } else for (var i = 0; i < 6; i++) add(o.x - 24, o.y - o.h / 2 + 24 + i * 34, 0, 'wait'); },
    carriage: function (o, add) { add(o.x - 6, o.y + 40, 6, 'wait'); },
    // V0.59：休閒樓層的家具
    ltable: function (o, add) { for (var i = 8; i < o.w - 6; i += 18) { add(o.x - o.w / 2 + i, o.y - o.h / 2 - 7, 2, 'meal'); add(o.x - o.w / 2 + i, o.y + o.h / 2 + 7, 6, 'meal'); } }, rtable: function (o, add) { for (var i = 0; i < 5; i++) { var a = i / 5 * TAU + 0.4; add(o.x + Math.cos(a) * 27, o.y + Math.sin(a) * 27, dirOf(-Math.cos(a), -Math.sin(a)), 'meal'); } },
    dish: function (o, add) { add(o.x - 14, o.y + 26, 6, 'wait'); add(o.x + 16, o.y + 26, 6, 'wait'); }, stable: function (o, add) { [[-1, 0.2], [1, -0.1]].forEach(function (d) { add(o.x + d[0] * 18, o.y + d[1] * 18, dirOf(-d[0], -d[1]), 'meal'); }); }, cseat: function (o, add) { for (var i = 8; i < o.w; i += 17) add(o.x - o.w / 2 + i, o.y + 2, 6, 'lounge'); },
    billiard: function (o, add) { add(o.x - o.w / 2 - 12, o.y, 0, 'watch'); add(o.x + 20, o.y + o.h / 2 + 12, 6, 'watch'); }, claw: function (o, add) { add(o.x, o.y + 25, 6, 'slot'); }, arcab: function (o, add) { add(o.x, o.y + 25, 6, 'slot'); }, mole: function (o, add) { add(o.x, o.y + 27, 6, 'bet'); }, punch: function (o, add) { add(o.x + 18, o.y + 18, 5, 'watch'); },
    lounger: function (o, add) { add(o.x, o.y + 4, 2, 'lounge'); }, saunabench: function (o, add) { for (var i = 14; i < o.w; i += 34) add(o.x - o.w / 2 + i, o.y + 2, o.y > C.floors[5].box.y + 50 * T ? 6 : 2, 'lounge'); }, rdesk: function (o, add) { for (var i = 14; i < o.w - 8; i += 32) { add(o.x - o.w / 2 + i, o.y - o.h / 2 - 8, 2, 'lot'); add(o.x - o.w / 2 + i, o.y + o.h / 2 + 8, 6, 'lot'); } }, armchair: function (o, add) { add(o.x, o.y + 3, 2, 'lounge'); }, dancefloor: function (o, add) { for (var i = 0; i < 26; i++) add(o.x - 130 + (i % 9) * 32 + H(i, 3) * 14, o.y - 74 + Math.floor(i / 9) * 56 + H(i, 4) * 26, Math.floor(H(i, 5) * 8), 'dance'); }
  };
  function K2(a, b) { return HA(a, b); }
  var HA = null;                                           // casinoart.js 的 hash：畫椅子用的是它，空的椅子才會對得上（下面 bind）
  function group(x, y, n, k) { var o = [], i, a; for (i = 0; i < n; i++) { a = i / n * TAU + k * 1.3; o.push({ x: x + Math.cos(a) * 15, y: y + Math.sin(a) * 14, dir: dirOf(-Math.cos(a), -Math.sin(a)), acts: 'chat', n: n, k: i, g: k }); } return o; }

  // 每一種位置會做的動作：[動作, 幾成的時間]；sit = 坐著
  var ACTS = {
    slot: ['play', 'play', 'play', 'play', 'drink', 'play'], bet: ['bet', 'bet', 'stand', 'bet', 'drink', 'talk'], watch: ['stand', 'talk', 'clap', 'drink', 'stand'], card: ['sit', 'sittalk', 'sit', 'sitdrink', 'bet', 'sit'],
    meal: ['sitdrink', 'sittalk', 'sit', 'sittalk', 'sitdrink'], lot: ['sit', 'sit', 'sit', 'sittalk'], fan: ['sit', 'sittalk', 'sit', 'sitdrink'], lounge: ['sit', 'sittalk', 'sitdrink', 'sit'], wait: ['stand', 'stand', 'talk', 'stand'], mad: ['point', 'stand', 'point', 'talk'], idle: ['stand', 'stand', 'drink', 'stand'],
    ring: ['sit', 'cheer', 'sit', 'sittalk', 'clap', 'cheer', 'sit'], pray: ['sit', 'sit', 'sit', 'sit', 'bow'], dance: ['cheer', 'clap', 'cheer', 'talk', 'cheer']
  };

  /*
   * 哪一區有誰。use = { 家具: 坐了幾成 }、move = 幾成的人會換位置、chat = 站著聊天的一圈人 [x, y, 幾個]、roam = 到處走的人、serve = 端盤子的；looks = 會出現的扮相
   */
  var M1 = ['tux', 'navy', 'wine', 'ivory', 'tweed', 'tophat', 'green', 'bald', 'mustard', 'smoke'], W1 = ['red', 'emerald', 'goldie', 'violet', 'midnight', 'pearl', 'coral', 'plume', 'teal'], ALL = M1.concat(W1);
  var COATS = ['coatA', 'coatB', 'coatC', 'coatD'];
  var WHO = {
    yard: { use: { bench: 0.4, vend: 0.4, vendbad: 1, carriage: 0.7 }, chat: [[22, 100, 3], [48, 99.4, 2], [66.4, 97, 3], [88.6, 97.4, 2], [118, 101, 3], [141, 97.4, 2]], roam: 9, looks: COATS, umb: 1 },
    alley: { use: {}, roam: 1, looks: ['coatC'] },
    hall: { use: { sofa: 0.7, counter: 0.7 }, chat: [[68, 61, 3], [82.4, 61.4, 2], [70, 83, 3], [81, 82.6, 2], [61, 76, 2], [89.4, 67, 3], [75, 59.4, 2]], roam: 8, looks: ALL, serve: 1 },
    north: { use: { bench: 0.55 }, chat: [[30, 42, 2], [51, 41.6, 3], [84.4, 41.4, 2]], roam: 7, looks: ALL },
    coin: { use: { slots: 0.52, dice: 0.55, roul: 0.5, bigwheel: 0.8, cart: 0.8 }, move: 0.4, chat: [[42.6, 55.6, 2], [28.6, 75, 2]], roam: 4, rush: 22, looks: ALL, serve: 1 },
    track: { use: { stand: 0.62, counter: 0.7 }, chat: [[58.6, 32, 3], [18, 31, 2]], roam: 5, looks: ALL },
    dining: { use: { dine: 0.62, sofa: 0.6, roul: 0.2, cardt: 0.3 }, looks: ['tux', 'wine', 'ivory', 'tophat', 'red', 'violet', 'midnight', 'pearl', 'emerald'], serve: 3 },
    link: { use: {}, chat: [[99.6, 14, 2]], roam: 2, looks: ['tux', 'ivory', 'pearl', 'midnight', 'tophat'] },
    auction: { use: { seat: 0.8 }, chat: [[136.6, 25, 2]], looks: ['tux', 'tophat', 'ivory', 'bald', 'plume', 'midnight', 'pearl', 'goldie', 'wine'] },
    lift0: { use: { sofa: 0.6 }, looks: ['wine', 'violet', 'ivory'] },
    jack: { use: { jackt: 0.3, roul: 0.4, dice: 0.4, cardt: 0.3 }, move: 0.3, chat: [[126, 49, 2]], roam: 3, looks: ALL, serve: 1 },
    bar: { use: { barc: 0.6, table: 0.6, cardt: 0.3 }, chat: [[121, 82.6, 2]], roam: 2, looks: ALL, serve: 1 },
    gallery: { use: {}, chat: [[19, 37, 2], [51, 30, 2]], roam: 3, looks: ['tux', 'ivory', 'tophat', 'midnight', 'pearl', 'plume', 'violet'] },
    landing: { use: {}, roam: 1, looks: ['tophat', 'midnight'] },
    red: { use: { big: 0.4, sofa: 0.25, roul: 0.4 }, looks: ['tux', 'smoke', 'bald', 'plume', 'red', 'wine'] },
    green: { use: { bench: 1 }, chat: [[46, 9.8, 2]], roam: 2, looks: ['ivory', 'pearl', 'emerald', 'teal', 'green', 'violet'] },
    long: { use: { chair: 0.3 }, looks: ['tophat', 'smoke', 'plume', 'bald'] },
    foyer: { use: { sofa: 0.5 }, looks: ['tux', 'midnight'] },
    roof: { use: {}, chat: [[13, 28, 2]], looks: ['smoke', 'plume'] },
    vault: { use: {}, chat: [[37, 25.6, 1]], looks: ['tophat'] },
    // V0.58 的新區域
    pawn: { use: { bench: 0.8 }, looks: ['coatC', 'tweed', 'coatA'] }, tailor: { use: {}, roam: 1, looks: ['ivory', 'pearl', 'goldie'] }, chapel: { use: { pew: 0.2 }, looks: ['midnight', 'coatA', 'tweed', 'plume'] }, deep: { use: { bench: 0.5 }, roam: 3, looks: ['tophat', 'midnight', 'smoke', 'violet'] },
    under: { use: { bench: 0.5 }, chat: [[69, 24, 3]], looks: ['smoke', 'mustard', 'red', 'bald'] }, ring: { use: { bleach: 0.62 }, chat: [[82, 27.4, 3], [104.4, 44.2, 2]], roam: 4, looks: ALL }, old: { use: { oldt: 0.72, crank: 0.45 }, roam: 2, looks: ['blank1', 'blank2', 'blank3'] },
    // V0.59
    atrium: { use: { sofa: 0.6 }, chat: [[52, 30, 3], [88, 31, 2], [52, 42, 2], [87.6, 42, 3], [70, 46.4, 2]], roam: 9, looks: ALL, serve: 1 }, buffet: { use: { ltable: 0.42, rtable: 0.4, dish: 0.3 }, chat: [[31, 27.6, 2]], roam: 4, looks: ALL, serve: 1 }, den: { use: { armchair: 1 }, chat: [[41.4, 47.6, 2]], roam: 1, looks: ['tweed', 'green', 'mustard', 'teal', 'coral'] }, sweets: { use: { stable: 0.7 }, chat: [[55, 60.4, 2]], looks: W1.concat(['ivory', 'mustard']), serve: 1 },
    arcade: { use: { claw: 0.5, arcab: 0.6, mole: 0.4, punch: 0.5 }, chat: [[117, 15.6, 3], [104, 17, 2]], roam: 5, looks: ALL }, cueroom: { use: { billiard: 0.5, sofa: 0.6 }, chat: [[111, 36.4, 2]], roam: 2, looks: M1 }, dance: { use: { dancefloor: 0.62, stable: 0.5, sofa: 0.6 }, roam: 1, looks: ALL, serve: 1 }, cinema: { use: { cseat: 0.3 }, looks: ['midnight', 'navy', 'smoke', 'violet', 'teal'] },
    quiet: { use: { bench: 0.3 }, roam: 2, looks: ['ivory', 'navy', 'pearl', 'tweed'] }, terrace: { use: { bench: 0.5 }, chat: [[50, 42.6, 1]], looks: ['smoke', 'midnight'] }, hotel: { use: { sofa: 0.4 }, chat: [[78, 20, 2]], roam: 1, looks: ['tux', 'pearl', 'tweed'] }, bath: { use: { saunabench: 0.4 }, chat: [[8, 38.4, 2]], roam: 1, looks: ['robe'] }, library: { use: { rdesk: 0.36, armchair: 0.5 }, roam: 1, looks: ['tweed', 'smoke', 'ivory', 'pearl'] },
    museum: { use: { bench: 0.5 }, chat: [[16, -21.4, 2], [25, -6, 1]], roam: 2, looks: ['tux', 'ivory', 'pearl', 'midnight', 'plume'] }, skypool: { use: { lounger: 0.4, stable: 0.5 }, chat: [[48, 16.4, 2]], roam: 2, looks: ['robe', 'ivory', 'coral', 'teal'] }, dock: { use: { bench: 0.4 }, chat: [[44, 57.6, 1]], roam: 1, looks: COATS }
  };

  var guests = [], byArea = {};
  function build(hashArt) {
    HA = hashArt; guests.length = 0; byArea = {};
    C.areas.forEach(function (A) {
      var Q = WHO[A.id], F = C.floors[A.f], list = [], seats = [], n = 0, i, s; if (!Q) return;
      function guest(kind, st, look) { var k = guests.length, W = Q.looks; look = look || W[Math.floor(H(k * 7 + 3, A.i + 11) * W.length)]; if (list.length && list[list.length - 1].look === look && !/^wait/.test(look)) look = W[(W.indexOf(look) + 1 + (k % 3)) % W.length]; s = { i: k, a: A.i, area: A.id, look: look, st: st, kind: kind, ph: H(k, 5) * 400, n: n++, ready: st.length === 1, legs: null, len: 0 }; guests.push(s); list.push(s); return s; }
      C.props.forEach(function (o, pi) { if (o.f !== A.f || !(o.t in Q.use) || !SPOT[o.t]) return; var B = C.areaAt(o.x, o.y) || C.areaAt(o.x, o.y + 24) || C.areaAt(o.x + 24, o.y); if (B !== A) return; if (o.t === 'counter' && A.id === 'track' && o.w > o.h) return; var j = 0; SPOT[o.t](o, function (x, y, dir, acts) { if (H(pi * 13 + j++, A.i * 5 + 2) < Q.use[o.t]) seats.push({ x: x, y: y, dir: dir, acts: acts }); }); });
      // 會換位置的人：一個人佔兩個位置，輪流去
      var order = seats.map(function (q, k) { return [H(k, A.i + 71), q]; }).sort(function (a, b) { return a[0] - b[0]; }).map(function (q) { return q[1]; });
      for (i = 0; i < order.length; i++) { if (Q.move && i + 1 < order.length && H(i, A.i + 40) < Q.move && order[i].acts !== 'wait') { guest('move', [order[i], order[i + 1]]); i++; } else guest('stay', [order[i]]); }
      (Q.chat || []).forEach(function (c, k) { group((F.at[0] + c[0]) * T, (F.at[1] + c[1]) * T, c[2], k + A.i * 3).forEach(function (q) { if (c[2] === 1) q.acts = 'idle'; guest('stay', [q]); }); });
      for (i = 0; i < (Q.roam || 0); i++) { s = guest('roam', []); s.ready = false; s.umb = !!Q.umb && H(i, 91) < 0.62; }
      for (i = 0; i < (Q.rush || 0); i++) { s = guest('roam', []); s.ready = false; s.rush = true; }      // V0.58：人多的時候才出現
      for (i = 0; i < (Q.serve || 0); i++) { s = guest('serve', [], (A.i + i) & 1 ? 'waiter' : 'waitress'); s.ready = false; }
      // 手機只留四成：打散，不要一整區的人都不見
      list.forEach(function (g) { g.few = H(g.i, 23) < 0.4 || g.kind === 'serve' || (g.st[0] && g.st[0].acts === 'chat' && H(g.st[0].g, 29) < 0.5); if (g.st[0] && g.st[0].acts === 'chat') g.few = H(g.st[0].g, 29) < 0.5; }); byArea[A.id] = list;
    });
    return guests;
  }

  // ================================================================== 走路：這一區自己的格子（8 px 一格），找一條路、拉直
  var grids = {};
  // ms = 這一次最多算多久；還沒算完回傳 null，下一幀接著算
  function gridOf(A, blocked, ms) {
    if (grids[A.i] && grids[A.i].free) return grids[A.i]; var J = grids[A.i], t0 = ms ? performance.now() : 0, F = C.floors[A.f], B = A.box ? [A.box] : A.rects, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0, w, h, i, j, x, y, walk, free;
    B.forEach(function (r) { x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[2] + 1); y1 = Math.max(y1, r[3] + 1); }); x0 = (F.at[0] + x0) * T; y0 = (F.at[1] + y0) * T; w = Math.round(((F.at[0] + x1) * T - x0) / CELL); h = Math.round(((F.at[1] + y1) * T - y0) / CELL); if (!J) J = grids[A.i] = { row: 0, walk: new Uint8Array(w * h), open: [], free: null }; walk = J.walk; free = J.open;
    var st = C.links.filter(function (l) { return l.f === A.f && l.walk; }).map(function (l) { return l.box; });
    for (j = J.row; j < h; j++) { if (ms && performance.now() - t0 > ms) { J.row = j; return null; } for (i = 0; i < w; i++) { x = x0 + (i + 0.5) * CELL; y = y0 + (j + 0.5) * CELL; if (C.areaAt(x, y) !== A || blocked(x, y, 9) || st.some(function (b) { return x > b.x - 10 && y > b.y - 10 && x < b.x + b.w + 10 && y < b.y + b.h + 10; })) continue; walk[j * w + i] = 1; if (!blocked(x, y, 13)) free.push(j * w + i); } }
    // 只留最大的一塊（被家具圍起來的小角落不去）
    var tag = new Int32Array(w * h), best = 0, bn = 0, t = 0; for (i = 0; i < walk.length; i++) if (walk[i] && !tag[i]) { var q = [i], n = 0; tag[i] = ++t; while (q.length) { var k = q.pop(); n++; [1, -1, w, -w].forEach(function (d) { var m = k + d; if (m < 0 || m >= walk.length || !walk[m] || tag[m] || Math.abs(m % w - k % w) > 1) return; tag[m] = t; q.push(m); }); } if (n > bn) { bn = n; best = t; } }
    for (i = 0; i < walk.length; i++) if (tag[i] !== best) walk[i] = 0;
    return (grids[A.i] = { x: x0, y: y0, w: w, h: h, walk: walk, free: free.filter(function (k) { return walk[k]; }) });
  }
  function node(G, x, y) { var ci = Math.floor((x - G.x) / CELL), cj = Math.floor((y - G.y) / CELL), r, i, j, b = -1, bd = 1e9, d; for (r = 0; r < 9 && b < 0; r++) for (j = cj - r; j <= cj + r; j++) for (i = ci - r; i <= ci + r; i++) { if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= G.w || j >= G.h || !G.walk[j * G.w + i]) continue; d = (i - ci) * (i - ci) + (j - cj) * (j - cj); if (d < bd) { bd = d; b = j * G.w + i; } } return b; }
  function clear(G, a, b) { var ax = a % G.w, ay = Math.floor(a / G.w), bx = b % G.w, by = Math.floor(b / G.w), n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2, i, x, y; for (i = 1; i < n; i++) { x = ax + (bx - ax) * i / n; y = ay + (by - ay) * i / n; if (!G.walk[Math.round(y) * G.w + Math.round(x)] || !G.walk[Math.floor(y) * G.w + Math.floor(x)] || !G.walk[Math.ceil(y) * G.w + Math.ceil(x)]) return false; } return true; }
  function path(G, A, B) {
    var s = node(G, A.x, A.y), e = node(G, B.x, B.y), D, B0 = [], left = 0, d, i, k, n, l, ST = [[1, 10], [-1, 10], [G.w, 10], [-G.w, 10], [G.w + 1, 14], [G.w - 1, 14], [1 - G.w, 14], [-G.w - 1, 14]], out, chain = [], j; if (s < 0 || e < 0) return null;
    D = new Int32Array(G.w * G.h).fill(1e9); for (i = 0; i < 16; i++) B0.push([]); D[e] = 0; B0[0].push(e); left = 1;
    for (d = 0; left > 0 && D[s] > d; d++) { l = B0[d & 15]; for (i = 0; i < l.length; i++) { k = l[i]; left--; if (D[k] !== d) continue; for (j = 0; j < 8; j++) { n = k + ST[j][0]; if (n < 0 || n >= D.length || !G.walk[n] || Math.abs(n % G.w - k % G.w) > 1) continue; if (j > 3 && (!G.walk[Math.floor(k / G.w) * G.w + n % G.w] || !G.walk[Math.floor(n / G.w) * G.w + k % G.w])) continue; if (d + ST[j][1] < D[n]) { D[n] = d + ST[j][1]; B0[D[n] & 15].push(n); left++; } } } l.length = 0; }
    if (D[s] >= 1e9) return null; k = s; chain.push(k); while (k !== e) { var b = -1, bv = D[k]; for (j = 0; j < 8; j++) { n = k + ST[j][0]; if (n < 0 || n >= D.length || D[n] >= bv || Math.abs(n % G.w - k % G.w) > 1) continue; if (j > 3 && (!G.walk[Math.floor(k / G.w) * G.w + n % G.w] || !G.walk[Math.floor(n / G.w) * G.w + k % G.w])) continue; b = n; bv = D[n]; } if (b < 0) return null; k = b; chain.push(k); }
    out = [[A.x, A.y]]; for (i = 0; i < chain.length;) { out.push([G.x + (chain[i] % G.w + 0.5) * CELL, G.y + (Math.floor(chain[i] / G.w) + 0.5) * CELL]); if (i === chain.length - 1) break; for (j = Math.min(chain.length - 1, i + 60); j > i + 1; j--) if (clear(G, chain[i], chain[j])) break; i = j; } out.push([B.x, B.y]);
    var len = 0, acc = [0]; for (i = 1; i < out.length; i++) { len += Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]); acc.push(len); } return { p: out, acc: acc, len: len };
  }
  // 算好一個人的行程：站的位置、每一段路。回傳 false = 這個人沒路可走（拿掉）
  function prep(g, blocked, ms) {
    if (g.ready) return true; var A = C.areas[g.a], G = gridOf(A, blocked, ms), i, n, k, P; if (!G) return false; g.ready = true;
    if (g.kind === 'roam' || g.kind === 'serve') { n = g.kind === 'serve' ? 5 : 4; if (G.free.length < 8) { g.off = true; return false; } for (i = 0; i < n; i++) { k = G.free[Math.floor(H(g.i * 31 + i * 7, 17) * G.free.length)]; g.st.push({ x: G.x + (k % G.w + 0.5) * CELL, y: G.y + (Math.floor(k / G.w) + 0.5) * CELL, dir: Math.floor(H(g.i, i + 60) * 8), acts: g.kind === 'serve' ? 'serve' : 'idle' }); } }
    g.legs = []; g.stay = []; g.len = 0; n = g.st.length;
    for (i = 0; i < n; i++) { g.stay.push(g.kind === 'move' ? 26 + H(g.i, i + 80) * 44 : g.kind === 'serve' ? 2.5 + H(g.i, i + 80) * 4 : 1.2 + H(g.i, i + 80) * 7); P = path(G, g.st[i], g.st[(i + 1) % n]); if (!P) { if (g.kind === 'move') { g.st = [g.st[0]]; g.legs = null; g.kind = 'stay'; return true; } g.off = true; return false; } g.legs.push(P); g.len += g.stay[i] + P.len / speed(g); }
    return true;
  }
  function speed(g) { return g.kind === 'serve' ? 50 : g.kind === 'roam' ? 30 + H(g.i, 44) * 16 : SPEED; }

  function act(g, S0, t, out) {
    var a = S0.acts, k, q, L; out.x = S0.x; out.y = S0.y; out.dir = S0.dir; out.walk = false; out.win = false;
    if (a === 'chat') { q = Math.floor(t / 3.1 + S0.g * 0.7) % S0.n; a = q === S0.k ? 'talk' : H(Math.floor(t / 6 + g.ph), g.i) < 0.22 ? 'drink' : 'stand'; }
    else if (a === 'serve') a = 'traystand';
    else if (a === 'slot') { k = Math.floor((t + g.ph) / 6.2); if (H(k, g.i + 77) < 0.075 && (t + g.ph) % 6.2 < 2.2) { a = 'cheer'; out.win = true; } else { L = ACTS.slot; a = L[Math.floor(H(k, g.i) * L.length)]; } }
    else if (a === 'fan') { k = race(t); if (k.run && k.left < 13) a = H(Math.floor(t / 2), g.i) < 0.75 ? 'cheer' : 'clap'; else { L = ACTS.fan; a = L[Math.floor(H(Math.floor((t + g.ph) / 7), g.i) * L.length)]; } }
    else if (a === 'lot') { k = t % 34; q = Math.floor(t / 34); if (k > 28) a = 'clap'; else if (k > 8 && H(Math.floor(k / 2.6) + q * 13, 3) * 60 < g.n + 1 && H(Math.floor(k / 2.6) + q * 13, 3) * 60 >= g.n - 1) a = 'point'; else { L = ACTS.lot; a = L[Math.floor(H(Math.floor((t + g.ph) / 7), g.i) * L.length)]; } }
    else { L = ACTS[a] || ACTS.idle; a = L[Math.floor(H(Math.floor((t + g.ph) / 6.6), g.i) * L.length)]; }
    if (g.umb && (a === 'stand' || a === 'drink')) a = 'umstand';
    out.act = a; out.fr = K.at(a, Math.floor(t / K.ANIM[a].sec + g.ph)); return out;
  }
  function pose(g, t, out) {
    if (g.st.length === 1) return act(g, g.st[0], t, out); var u = (t + g.ph) % g.len, i, L, d, v = speed(g), P, k;
    for (i = 0; i < g.st.length; i++) {
      if (u < g.stay[i]) return act(g, g.st[i], t, out); u -= g.stay[i]; L = g.legs[i]; d = u * v;
      if (d < L.len) { P = L.p; for (k = 1; k < P.length - 1 && L.acc[k] <= d; k++); var s = L.acc[k] - L.acc[k - 1] || 1, f = (d - L.acc[k - 1]) / s; out.x = P[k - 1][0] + (P[k][0] - P[k - 1][0]) * f; out.y = P[k - 1][1] + (P[k][1] - P[k - 1][1]) * f; out.dir = dirOf(P[k][0] - P[k - 1][0], P[k][1] - P[k - 1][1]); out.walk = true; out.win = false; out.act = g.kind === 'serve' ? 'tray' : g.umb ? 'umwalk' : 'walk'; out.fr = K.at(out.act, Math.floor(d / 7.5)); return out; }
      u -= L.len / v;
    }
    return act(g, g.st[0], t, out);
  }

  // ================================================================== 工作人員：扮相、面向、在做什麼、說話時是哪一種人
  var JOB = {
    '放貸人': ['shark', 2, 'stand', 'shark'], '裁縫': ['tailor', 2, 'work', 'tailor'], '醫生': ['doctor', 2, 'work', 'doctor'], '場主': ['promoter', 6, 'stand', 'promoter'], '擂台冠軍': ['champion', 4, 'stand', 'champion'], '落魄的賭客': ['drifter', 2, 'sit', 'drifter'], '櫃檯後的人': ['blank1', 2, 'stand', 'faceless'], '看不清臉的人': ['blank3', 2, 'deal', 'faceless'], '舊貨商': ['shark', 0, 'stand', 'junk'], '車伕': ['coachman', 2, 'stand', 'coachman'], '註冊櫃檯': ['clerk', 6, 'work', 'clerk'], '衣帽間': ['coatroom', 6, 'work', 'coatroom'], '看門警衛': ['guard', 2, 'stand', 'guard'],
    '投注員': ['bookie', 4, 'deal', 'bookie'], '馬伕': ['groom', 0, 'work', 'groom'], '領班': ['host', 2, 'stand', 'host'], '拍賣師': ['auctioneer', 1, 'point', 'auctioneer'], '情報販子': ['broker', 0, 'stand', 'broker'], '酒保': ['barman', 2, 'work', 'barman'], '琴師': ['pianist', 0, 'keys', 'pianist'],
    '主廚': ['chef', 2, 'work', 'bigchef'], '收銀員': ['clerk', 2, 'work', 'cashier'], '桌遊室老闆': ['bookie', 2, 'stand', 'gamer'], '甜點師': ['patissier', 6, 'work', 'patissier'], '兌獎員': ['dealerF', 4, 'stand', 'prizer'], '計分員': ['host', 2, 'stand', 'marker'], 'DJ': ['dj', 2, 'work', 'dj'], '放映師': ['cleaner', 6, 'work', 'reelman'], '旅館櫃檯': ['clerk', 2, 'work', 'reception'], '浴場老闆娘': ['okami', 2, 'stand', 'okami'], '圖書管理員': ['librarian', 2, 'work', 'librarian'], '館員': ['host', 4, 'stand', 'curator'], '救生員': ['lifeguard', 4, 'stand', 'lifeguard'], '碼頭老人': ['oldman', 4, 'stand', 'fisher'],      // V0.59
    '廚師': ['chef', 4, 'work', 'chef'], '荷官': ['dealer', 2, 'deal', 'dealer'], '莊家': ['banker', 2, 'deal', 'banker'], '女神': ['goddess', 3, 'stand', 'goddess'], '警衛長': ['warden', 6, 'stand', 'warden'], '監控員': ['monitor', 6, 'work', 'monitor'], '清潔工': ['cleaner', 4, 'work', 'cleaner'], '經理': ['manager', 2, 'work', 'manager']
  };
  var FAR = { '酒保': 104 };      // 吧台很深，點得到酒的地方都離他 69 px 以上
  var staff = C.npcs.map(function (n, i) { var J = JOB[n.name] || JOB['荷官'], A = C.areaAt(n.x, n.y); return { i: i, name: n.name, x: n.x, y: n.y, f: n.f, area: A ? A.id : '', look: n.name === '荷官' && (i & 1) ? 'dealerF' : J[0], dir: n.dir === undefined ? J[1] : n.dir, act: J[2], role: n.role || J[3], ph: H(i, 9) * 20, live: J[3] === 'guard' || J[3] === 'warden', far: FAR[n.name] || TALK }; });      // live：第 5 批起是真的會追人的警衛，位置看伺服器

  // ================================================================== 賽馬：六匹馬、每 3 分鐘一場。賽程和名次是伺服器抽的（feed()），跑的樣子用 shared/gamble.js 的 run() 算，每個人看到一樣
  var LAP = G.RACE.every, HERD = G.RACE.n, FEED = null, TK = C.props.filter(function (o) { return o.t === 'track'; })[0], RACE = { run: false, left: 0, n: 0, u: 0 }, HOME = (function () { var F = C.floors[0]; return { x: (F.at[0] + 17) * T, y: (F.at[1] + 27.4) * T }; })();
  // o = { n 第幾場, start 幾秒開跑（共用的時間）, hs 六匹馬, look 看起來的樣子, run 開跑了沒, seed, order, seed2 }
  function feed(o, t) { if (FEED && o && FEED.n === o.n) { FEED.start = o.start; FEED.run = o.run; FEED.seed = o.seed; FEED.hs = o.hs; FEED.look = o.look; if (o.order) { FEED.order = o.order; FEED.seed2 = o.seed2; } return; } var had = FEED; FEED = o; if (o) o.born = had && t !== undefined ? t : had ? 'now' : null; }
  function race(t) { var F = FEED, u = F ? t - F.start : -99; if (F && F.born === 'now') F.born = t; RACE.n = F ? F.n : 0; RACE.u = u; RACE.run = !!F && F.run && u >= 0 && u < G.RACE.run + 1; RACE.left = G.RACE.run - u; return RACE; }
  function laps(k, t) { return FEED && FEED.run && t > FEED.start ? G.run(FEED, k, t - FEED.start) : 0; }
  function trouble(t) { return FEED && FEED.run && t > FEED.start ? G.incident(FEED, t - FEED.start) : null; }
  // V0.58：開跑前輪流暖身（開跑前 98 ～ 14 秒，一匹 7 秒）：沿著跑道小跑一小段再走回來；精神好的跑得比較遠
  var WARM = { from: 98, to: 14, one: 7 };
  function warm(k, t, look, out) {
    var u = FEED.start - t, c = (u - WARM.to) / WARM.one, p, d, v, q; if (u >= WARM.from || u < WARM.to || Math.floor(c) % HERD !== HERD - 1 - k) return false; p = 1 - (c - Math.floor(c)); d = (0.055 + 0.012 * look) * Math.sin(Math.PI * p); q = C.steed(k, d); v = (0.055 + 0.012 * look) * Math.PI / WARM.one * Math.cos(Math.PI * p) * q.sp;
    out.x = q.x; out.y = q.y; out.v = Math.abs(v); out.run = false; out.dir = ((Math.round((v < 0 ? q.a + Math.PI : q.a) / (TAU / 16)) % 16) + 16) % 16; out.fr = Math.abs(v) < 4 ? 0 : Math.floor(d * q.sp / 7) & 3; return true;
  }
  function steed(k, t, out) {
    var R = race(t), d = laps(k, t), q = C.steed(k, d), v = R.run || (FEED && FEED.run) ? (laps(k, t + 0.1) - d) * q.sp / 0.1 : 0, w, look = FEED && FEED.look ? FEED.look[k] : 0; out.x = q.x; out.y = q.y; out.v = Math.max(0, v); out.run = v > 70; out.d = d * q.sp; out.dir = ((Math.round(q.a / (TAU / 16)) % 16) + 16) % 16; out.fr = v < 4 ? 0 : Math.floor(out.d / (out.run ? 15 : 7)) & 3;
    if (FEED && !FEED.run) { w = typeof FEED.born === 'number' ? (t - FEED.born - k * 0.7) / 6 : 1; if (w < 1) { w = Math.max(0, w); out.x = HOME.x + (q.x - HOME.x) * w; out.y = HOME.y + (q.y - HOME.y) * w; out.v = 40; out.dir = ((Math.round(Math.atan2(q.y - HOME.y, q.x - HOME.x) / (TAU / 16)) % 16) + 16) % 16; out.fr = Math.floor(t * 5 + k) & 3; } else if (!warm(k, t, look || 0, out) && look > 0 && H(Math.floor(t * 3), k + 40) < 0.18 * look) out.fr = 1 + (Math.floor(t * 6) & 1); }      // 新的一場：從馬廄走到起跑線；精神好的會刨地
    return out;
  }

  var api = { build: build, guests: guests, areas: function () { return byArea; }, prep: prep, pose: pose, staff: staff, race: race, steed: steed, gridOf: gridOf, WHO: WHO, JOB: JOB, HERD: HERD, LAP: LAP, feed: feed, laps: laps, trouble: trouble };
  if (!PA) return api;

  // ================================================================== 畫面：圖放進大圖裡重複用（用到才算，最久沒用的讓出來）
  var CE = K.CELL, HS = 64, PAGE = 1012, PER = Math.floor(PAGE / CE), pages = [], slots = {}, free = [], used = 0, stamp = 0, made = 0, O = {}, P2 = {}, near = null, seenWin = {}, chat = [], clockOff = null, ready = false, store = { n: 0 };
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function maxPages() { return touchy() ? 1 : 2; }
  function clock(t) { var n = PA.Net, b = n && n.latestTick > 0 ? n.latestTick / PA.CFG.TICK_RATE : t; if (clockOff === null || Math.abs(b - t - clockOff) > 0.6) clockOff = b - t; else clockOff += (b - t - clockOff) * 0.02; return t + clockOff; }
  function slot(key, make, big) {                          // 拿一張圖；這一幀的時間用完就回傳 null（下一幀再算）
    var s = slots[key], c, g, P, im; if (s) { s.t = stamp; return s; } if (made && spent >= budget) return null; made++; c = performance.now(); P = make(); spent += performance.now() - c;
    if (big) { c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); store.n++; return (slots[key] = { c: c, x: 0, y: 0, t: stamp }); }
    if (!free.length) { if (pages.length < maxPages()) { c = document.createElement('canvas'); c.width = c.height = PAGE; pages.push(c); for (var i = PER * PER - 1; i >= 0; i--) free.push({ c: c, x: (i % PER) * CE, y: Math.floor(i / PER) * CE }); } else { var l = Object.keys(slots).filter(function (k) { return slots[k].back; }).sort(function (a, b) { return slots[a].t - slots[b].t; }); for (i = 0; i < l.length && i < 60 && slots[l[i]].t < stamp - 1; i++) { free.push(slots[l[i]].back); delete slots[l[i]]; used--; } if (!free.length) return null; } }
    s = free.pop(); g = s.c.getContext('2d'); im = g.createImageData(CE, CE); im.data.set(P.d); g.putImageData(im, s.x, s.y); used++; return (slots[key] = { c: s.c, x: s.x, y: s.y, t: stamp, back: s });
  }
  var budget = 5, spent = 0, AMB = {};                     // 這一幀算新圖最多花幾毫秒（至少算一張）
  function amb(a) { if (!AMB[a]) { var L = PA.CasinoArt.LOOK[a], c = L ? L.amb : [0.8, 0.8, 0.8]; AMB[a] = [c[0] * 1.05 + 0.1, c[1] * 1.05 + 0.1, c[2] * 1.05 + 0.1]; } return AMB[a]; }
  function man(g, who, look, fr, dir, area, x, y) {
    var id = look + '.' + fr + '.' + dir + '.' + area, s = slot(id, function () { return K.frame(look, fr, dir, amb(area)); }); if (s) who.lk = id; else { s = slots[who.lk]; if (!s) return; }      // 還沒輪到算的，先用他上一格的圖
    s.t = stamp; g.drawImage(s.c, s.x, s.y, CE, CE, Math.round(x) - CE / 2, Math.round(y) - CE / 2, CE, CE);
  }
  // 玩家站得很近的時候，客人往旁邊讓一點（只是畫面）
  function yieldTo(o, ents) { var i, e, dx, dy, d; if (!ents) return; for (i = 0; i < ents.length; i++) { e = ents[i]; if (!e.alive) continue; dx = o.x - e.x; dy = o.y - e.y; d = dx * dx + dy * dy; var far = e.me && PA.Nook && PA.Nook.smelly() ? 46 : 20; if (d > far * far || d < 0.01) continue; d = Math.sqrt(d); o.x += dx / d * (far - d) * 0.6; o.y += dy / d * (far - d) * 0.6; } }      // V0.58：從下水道出來的人，客人離得遠一點
  function inView(x, y, cam, vw, vh, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + vw + m && y < cam.y + vh + m; }
  function boxIn(A, cam, vw, vh) { var F = C.floors[A.f], B = A.box ? [A.box] : A.rects, i, r; for (i = 0; i < B.length; i++) { r = B[i]; if ((F.at[0] + r[2] + 2) * T > cam.x && (F.at[0] + r[0] - 1) * T < cam.x + vw && (F.at[1] + r[3] + 2) * T > cam.y && (F.at[1] + r[1] - 1) * T < cam.y + vh) return true; } return false; }

  // 每一幀開頭叫一次
  function begin(cold) { stamp++; made = 0; spent = 0; budget = cold ? 45 : touchy() ? 4 : 5; chat.length = 0; }
  function draw(g, cam, vw, vh, t, ents) {
    if (!ready) { build(PA.CasinoArt.hash); ready = true; } var few = touchy(), MAP = PA.MAP, i, j, l, q, id, paths = few ? 1 : 2, blocked = function (x, y, r) { return MAP.circleBlocked(x, y, r); }, S0 = PA.Casino.state, lines = [];
    // 賽馬：在客人下面
    if (inView(TK.x, TK.y, cam, vw, vh, 330)) for (i = 0; i < HERD; i++) { steed(i, t, P2); if (!inView(P2.x, P2.y, cam, vw, vh, 34)) continue; q = slot('h' + i + '.' + P2.fr + '.' + P2.dir + (P2.run ? 'r' : ''), (function (k, f, d, r) { return function () { return K.horse(k, f, d, r); }; })(i, P2.fr, P2.dir, P2.run), true); if (q) { horses[i] = q; } else q = horses[i]; if (q) g.drawImage(q.c, Math.round(P2.x) - HS / 2, Math.round(P2.y) - HS / 2); if (FEED && FEED.look && !FEED.run) mood(g, i, P2, t); }
    for (id in byArea) {
      if (!boxIn(C.byId[id], cam, vw, vh)) continue; l = byArea[id];
      for (i = 0; i < l.length; i++) {
        q = l[i]; if (q.off || (few && !q.few) || (q.rush && !PA.NOOK.rush(t))) continue; if (!q.ready) { if (paths <= 0) continue; paths--; if (!prep(q, blocked, few ? 2 : 3)) { paths = 0; continue; } }
        pose(q, t, O); if (scares.length) fright(q, O, t); if (pulls.length && O.act !== 'panic') attract(q, O, t); if (!inView(O.x, O.y, cam, vw, vh, 24)) continue; yieldTo(O, ents); lines.push({ y: O.y, x: O.x, q: q, fr: O.fr, dir: O.dir, a: id, look: q.look, act: O.act, win: O.win });
      }
    }
    for (i = 0; i < staff.length; i++) { q = staff[i]; if (q.live && PA.CasinoLaw && PA.CasinoLaw.guard(i) !== undefined) continue; if (!inView(q.x, q.y, cam, vw, vh, 24) || PA.NookScene && PA.NookScene.absent(q, t)) continue; var a = q.name === '荷官' && PA.NOOK && PA.NOOK.away(t) ? 'stand' : q.act, dr = q.dir, m = S0.me, dx = m ? m.x - q.x : 999, dy = m ? m.y - q.y : 999, cl = dx * dx + dy * dy < q.far * q.far; if (cl && (a === 'stand' || a === 'work')) { dr = dirOf(dx, dy); if (a === 'work') a = 'talk'; else a = Math.floor(t / 3) & 1 ? 'talk' : 'stand'; } lines.push({ y: q.y, x: q.x, q: q, fr: K.at(a, Math.floor(t / K.ANIM[a].sec + q.ph)), dir: dr, a: q.area || 'staffW', look: q.look, act: a, win: false }); }
    lines.sort(function (a0, b) { return a0.y - b.y; });
    for (i = 0; i < lines.length; i++) { q = lines[i]; man(g, q.q, q.look, q.fr, q.dir, q.a, q.x, q.y); if (q.win) win(g, q, t); }
    // 頭上的短句：聊天的人偶爾說一句
    var me = S0.me; if (me && PA.CasinoTalk) for (i = 0; i < lines.length && chat.length < (few ? 1 : 3); i++) { q = lines[i]; if (!q.q.kind || !/talk/.test(q.act)) continue; j = Math.floor(t / 4.4 + q.q.ph); if (H(j, q.q.i + 9) > (q.a === 'bar' ? 0.26 + 0.5 * PA.NOOK.late(t) : 0.3) || Math.abs(q.x - me.x) > 170 || Math.abs(q.y - me.y) > 100) continue; if (chat.some(function (c) { return Math.abs(c.x - q.x) < 96 && Math.abs(c.y - q.y) < 26; })) continue; chat.push({ x: q.x, y: q.y - 20, s: PA.CasinoTalk.murmur(q.a, H(j, q.q.i)), k: 0 }); }
    return lines.length;
  }
  // 開跑前看得出來的樣子：精神好的身邊發亮，狀態差的喘氣、低著頭
  function mood(g, k, p, t) { var m = FEED.look[k], i, u; if (m > 0) for (i = 0; i < m * 2; i++) { u = (t * 0.8 + i * 0.37 + k * 0.2) % 1; if (u > 0.5) continue; g.fillStyle = '#fff6cf'; var x = Math.round(p.x + Math.cos(i * 2.6 + k) * 24), y = Math.round(p.y - 8 + Math.sin(i * 2.6 + k) * 14 - u * 8); g.fillRect(x, y - 1, 1, 3); g.fillRect(x - 1, y, 3, 1); } else if (m < 0) for (i = 0; i < -m * 2; i++) { u = (t * 0.7 + i * 0.5 + k * 0.3) % 1; g.fillStyle = u < 0.5 ? '#e8eef6' : '#a9b4c4'; g.fillRect(Math.round(p.x + Math.cos(p.dir * TAU / 16) * (30 + u * 12) + i), Math.round(p.y + Math.sin(p.dir * TAU / 16) * (30 + u * 12) - u * 6), u < 0.4 ? 2 : 3, 2); } }
  var horses = [], scares = [], pulls = [], CRY = ['騙子！', '還錢！', '我就說那台怪怪的！', '叫經理出來！', '太過分了！', '我也輸在那一台！'];
  // 有人大贏、升級：附近的客人圍過來看；n 越大來的人越多。angry = 有人公開做局的證據，大家鼓譟
  function gather(x, y, n, angry) { var t = performance.now() / 1000; pulls.push({ x: x, y: y, at: t, until: t + 4.6 + n, r: angry ? 330 : 90 + n * 45, angry: !!angry, way: {} }); if (pulls.length > 4) pulls.shift(); }
  function attract(g, o, t) { var n = performance.now() / 1000, i, s, d, k, w, MAP = PA.MAP, near = null; for (i = pulls.length - 1; i >= 0; i--) { s = pulls[i]; if (n > s.until) { pulls.splice(i, 1); continue; } d = Math.hypot(o.x - s.x, o.y - s.y); if (d < s.r) { near = s; break; } } if (!near || g.kind === 'serve') return; s = near; k = Math.min(1, (n - s.at - H(g.i, 3) * 0.6) / 1.1, (s.until - n) / 1); if (k <= 0) return; o.win = false;
    if (s.way[g.i] === undefined) s.way[g.i] = !s.angry && d > 46 && !/sit/.test(o.act) && MAP.lineOfSight(o.x, o.y, s.x, s.y) ? Math.min(d - 40 - H(g.i, 5) * 22, 64) : 0; w = s.way[g.i]; o.dir = dirOf(s.x - o.x, s.y - o.y); if (w > 0) { o.x += (s.x - o.x) / d * w * k; o.y += (s.y - o.y) / d * w * k; } if (w > 0 && k < 1) { o.walk = true; o.act = 'walk'; o.fr = K.at('walk', Math.floor(n * 7)); return; } if (/sit/.test(o.act)) return; o.act = s.angry ? (H(g.i, 8) < 0.5 ? 'point' : 'cheer') : H(g.i, 8) < 0.5 ? 'clap' : 'cheer'; o.fr = K.at(o.act, Math.floor(n / K.ANIM[o.act].sec + g.ph)); if (s.angry && H(Math.floor(n / 2), g.i) < 0.12 && chat.length < 5) chat.push({ x: o.x, y: o.y - 20, s: CRY[g.i % CRY.length], k: 0 }); }
  function uproar(x, y) { gather(x, y, 3, true); }
  // 有人拔武器、打人：附近的客人抱頭往外躲幾秒（只在這個瀏覽器的畫面上）
  function panic(x, y) { var t = performance.now() / 1000; scares.push({ x: x, y: y, at: t, until: t + 5 }); if (scares.length > 6) scares.shift(); }
  function fright(g, o, t) { var n = performance.now() / 1000, i, s, d, k; for (i = scares.length - 1; i >= 0; i--) { s = scares[i]; if (n > s.until) { scares.splice(i, 1); continue; } d = Math.hypot(o.x - s.x, o.y - s.y); if (d > 165) continue; k = Math.min(1, (n - s.at - d / 420) / 0.35, (s.until - n) / 0.6); if (k <= 0) continue; o.x += (o.x - s.x) / (d || 1) * k * 11; o.y += (o.y - s.y) / (d || 1) * k * 11; o.act = 'panic'; o.win = false; o.walk = false; o.dir = dirOf(o.x - s.x, o.y - s.y); o.fr = K.at('panic', Math.floor(n * 7 + g.ph)); return; } void t; }
  // 中獎：硬幣噴出來（一格一格的方塊），聲音交給 casinosound.js
  function win(g, q, t) { var k = Math.floor((t + q.q.ph) / 6.2), u = (t + q.q.ph) % 6.2, i, a, r, f = Math.floor(u * 12); if (seenWin[q.q.i] !== k) { seenWin[q.q.i] = k; if (PA.CasinoSound) PA.CasinoSound.jackpot(q.x, q.y); } for (i = 0; i < 14; i++) { a = H(i, k) * TAU; r = ((f + i * 3) % 14); g.fillStyle = (f + i) & 1 ? '#ffe98a' : '#f0b429'; if (r < 11) g.fillRect(Math.round(q.x + Math.cos(a) * (6 + r * 2)), Math.round(q.y + Math.sin(a) * (5 + r * 1.6) - Math.sin(r / 11 * Math.PI) * 9), 3, r & 1 ? 2 : 3); } }

  // ================================================================== 說話（高解析度那一層）
  function wrap(og, s, w) { var out = [], l = '', i; for (i = 0; i < s.length; i++) { if (og.measureText(l + s[i]).width > w && l && !/[，。！？、：」…]/.test(s[i])) { out.push(l); l = ''; } l += s[i]; } if (l) out.push(l); return out; }
  // 畫面上的面板（會員卡、生命、武器…）壓在這一層上面，泡泡要避開。每 0.4 秒量一次位置 → [[左, 上, 右, 下]]
  var PANEL = ['hud-casino', 'hud-hp', 'hud-weapon', 'hud-skills', 'casino-info'], boxes = { at: -1e9, l: [] };
  function panels(og) {
    var n = performance.now(), c = og.canvas, r, k, l = []; if (c === boxes.c && n >= boxes.at && n - boxes.at < 400) return boxes.l; boxes.at = n; boxes.c = c;
    if (c && c.getBoundingClientRect) { r = c.getBoundingClientRect(); k = r.width ? c.width / r.width : 1; PANEL.forEach(function (id) { var e = document.getElementById(id), q; if (!e || e.classList.contains('hidden')) return; q = e.getBoundingClientRect(); if (q.width > 0 && q.height > 0) l.push([(q.left - r.left) * k - 4, (q.top - r.top) * k - 4, (q.left + q.width - r.left) * k + 4, (q.top + q.height - r.top) * k + 4]); }); }
    return (boxes.l = l);
  }
  function hits(l, X, Y, w, h) { for (var i = 0; i < l.length; i++) if (X < l[i][2] && X + w > l[i][0] && Y < l[i][3] && Y + h > l[i][1]) return l[i]; return null; }
  // 泡泡放哪裡：頭上 → 往左或往右讓開（還在他旁邊）→ 腳下 → 被擋住的面板下面。x、y = 他頭上那一點；回傳 [左, 上, 是不是在腳下]
  function place(og, x, y, w, h, W, k) {
    var l = panels(og), X = Math.max(4, Math.min(W - w - 4, x - w / 2)), Y = Math.max(4, y - h), p = hits(l, X, Y, w, h), t; if (!p) return [X, Y, 0];
    t = [[p[0] - w, Y, 0], [p[2], Y, 0], [X, y + k * 44, 1]].filter(function (q) { return q[0] >= 2 && q[0] + w <= W - 2 && x > q[0] - k * 8 && x < q[0] + w + k * 8 && !hits(l, q[0], q[1], w, h); }).sort(function (a, b) { return a[2] - b[2] || Math.abs(a[0] - X) - Math.abs(b[0] - X); }); return t[0] || [X, p[3], 0];
  }
  function bubble(og, x, y, px, who, text, w, W, dim) {
    og.font = '700 ' + px + 'px "Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif'; var L = wrap(og, text, px * (touchy() ? 12 : 15)), h = (L.length + (who ? 1.05 : 0)) * px * 1.32 + px * 0.7, i, bw = who ? og.measureText(who).width : 0; for (i = 0; i < L.length; i++) bw = Math.max(bw, og.measureText(L[i]).width); bw += px * 1.2; var u = Math.max(2, Math.round(px / 6)), at = place(og, x, y, bw, h, W, px / 3.8), X = Math.round(at[0]), Y = Math.round(at[1]); if (dim && (at[2] || Math.abs(at[0] + bw / 2 - x) > bw || Y > y)) return; x = Math.max(X + u * 5, Math.min(X + bw - u * 5, x));
    og.fillStyle = '#0e0b12'; og.fillRect(X - u, Y, bw + u * 2, h); og.fillRect(X, Y - u, bw, h + u * 2); og.fillStyle = dim ? '#2a2536' : '#f6ecd6'; og.fillRect(X, Y, bw, h); og.fillStyle = '#0e0b12'; og.fillRect(Math.round(x) - u * 2, at[2] ? Y - u * 2 : Y + h, u * 5, u * 2); og.fillStyle = dim ? '#2a2536' : '#f6ecd6'; og.fillRect(Math.round(x) - u, at[2] ? Y - u : Y + h - u, u * 3, u * 2);
    og.textAlign = 'left'; og.textBaseline = 'alphabetic'; var yy = Y + px * 1.25; if (who) { og.fillStyle = '#a03a3a'; og.fillText(who, X + px * 0.6, yy); yy += px * 1.36; } og.fillStyle = dim ? '#cfc6e0' : '#2a1d1a'; for (i = 0; i < L.length; i++) { og.fillText(L[i], X + px * 0.6, yy); yy += px * 1.32; } og.textAlign = 'center'; void w;
  }
  // 離得最近的工作人員；說的話每 5 秒換一句，走開再回來從頭說
  // 要在同一區，或是看得到他（站在門口的時候）。附近沒有固定的工作人員，才輪到走過來的巡邏警衛
  function nearest(me) {
    var b = null, bd = 1e9, i, q, d, A = me && (C.areaAt(me.x, me.y) || {}).id; if (!me) return null;
    for (i = 0; i < staff.length; i++) { q = staff[i]; if (PA.NookScene && PA.NookScene.absent(q, PA.Casino.state.ct)) continue; if (q.live && PA.CasinoLaw) { d = PA.CasinoLaw.guard(i); if (d === null) continue; q.ex = d ? d.x : q.x; q.ey = d ? d.y : q.y; } else { q.ex = q.x; q.ey = q.y; } d = Math.hypot(q.ex - me.x, q.ey - me.y); if (d < q.far && d < bd && (A === q.area || PA.MAP.lineOfSight(me.x, me.y, q.ex, q.ey))) { bd = d; b = q; } }
    if (b || !PA.CasinoLaw || !PA.CasinoLaw.patrol) return b; d = PA.CasinoLaw.patrol(me.x, me.y, TALK); if (!d || A !== (C.areaAt(d.x, d.y) || {}).id && !PA.MAP.lineOfSight(me.x, me.y, d.x, d.y)) return null;
    q = walkers[d.id] || (walkers[d.id] = { i: -1, id: d.id, name: '巡邏警衛' }); q.role = d.mood === 5 ? 'hired' : d.mood === 6 ? 'loom' : 'patrol'; q.name = d.mood === 5 ? '隨行的警衛' : '巡邏警衛'; q.ex = d.x; q.ey = d.y; return q;
  }
  var walkers = {};
  // 選單最上面要說話的人 → { name, role, key }；name 不給 = 離我最近的警衛
  function talker(name, me) {
    var i, g; if (name) { for (i = 0; i < staff.length; i++) if (staff[i].name === name) return { name: name, role: staff[i].role, key: name }; return null; }
    g = me && PA.CasinoLaw && PA.CasinoLaw.closest(me.x, me.y, 60); if (!g) return { name: '警衛', role: 'guard', key: 'guard' };
    if (g.mood === 5) return { name: '隨行的警衛', role: 'hired', key: 'g' + g.id }; if (g.post < 0) return { name: '巡邏警衛', role: g.mood === 6 ? 'loom' : 'patrol', key: 'g' + g.id }; return { name: staff[g.post].name, role: staff[g.post].role, key: 'g' + g.id };
  }
  function overlay(og, k, cam, w, h, t) {
    var S0 = PA.Casino.state, me = S0.me, q = PA.Casino.mapOpen ? null : nearest(me), px = Math.max(11, Math.round(k * (touchy() ? 3.6 : 3.9))), i, c; if (!q) near = null; else if (!near || near.q !== q) near = { q: q, at: t };
    for (i = 0; i < chat.length; i++) { c = chat[i]; if (q && Math.abs(c.x - q.ex) < 110 && Math.abs(c.y - q.ey) < 60) continue; bubble(og, (c.x - cam.x) * k, (c.y - cam.y) * k, Math.round(px * 0.84), '', c.s, 0, w, true); }
    i = near ? Math.floor((t - near.at) / 5) : 0; if (near && q.role === 'hired' && i % 4) return;      // 隨行的那一位一直都在旁邊，每 20 秒才說一句
    if (near && PA.CasinoTalk && !(PA.Pit && (PA.Pit.open === 'menu' || PA.Pit.calling(q.ex, q.ey)))) bubble(og, (q.ex - cam.x) * k, (q.ey - 22 - cam.y) * k, px, q.name, near.s = q.role === 'drifter' && i === 0 && PA.Nook && PA.Nook.knows() ? PA.NookLines.LAST : PA.Nook && PA.Nook.smelly() && i === 0 && !/guard|warden|patrol|drifter|faceless/.test(q.role) ? '……您身上是什麼味道？' : PA.CasinoTalk.say(q.role, PA.NookLines ? PA.NookLines.polite(S0.lv + (PA.Knack ? PA.Knack.airs() : 0), PA.Nook.fit()) : S0.lv, i, q, S0.mood || 0), 0, w, false);
  }
  api.begin = begin; api.draw = draw; api.man = man; api.bubble = bubble; api.panic = panic; api.gather = gather; api.uproar = uproar; api.overlay = overlay; api.clock = clock; api.nearest = nearest; api.talker = talker; api.place = place; api.debug = function () { return { slots: used, horses: store.n, pages: pages.length, made: made, chat: chat, near: near && near.q.name, said: near && near.s, guests: guests.length }; };
  api.now = function (t) { return clockOff === null ? t : t + clockOff; };
  return api;
});
