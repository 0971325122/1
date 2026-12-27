/*
 * PIXEL ARENA - 賭場的聲音（V0.56 第 4 批，PA.CasinoSound）：全部用程式合成，沒有音檔
 *
 *   底層（一直在響，走到哪一區就慢慢換）：人群低語、風、小雨、機器的嗡嗡聲。每一區多大聲寫在 ROOM；越高的樓層越安靜，頂樓幾乎只剩風聲。
 *     隔壁比較吵的地方會悶悶地傳過來一點（seep）。
 *   有位置的聲音（靠近才清楚）：老虎機、骰子、籌碼和牌、馬蹄、鋼琴、噴泉、壁爐、餐具、廚房、滴水、輪盤、中獎的硬幣。
 *   包廂隔音：門裡門外互相只聽得到一點點；迴廊聽得到樓下大廳的聲音（hear()，audio.js 的 out() 會來問）。
 * 鋼琴是自己寫的一首慢圓舞曲，照共用的時間彈，所以每個人聽到同一拍。
 * PLAN 是純資料、tune() 只算音符，Node 也能載入（測試用）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../../shared/casino.js'), null);
  else { root.PA = root.PA || {}; root.PA.CasinoSound = factory(root.PA.CASINO, root.PA); }
})(typeof self !== 'undefined' ? self : this, function (C, PA) {
  'use strict';
  var T = 16, LOUD = 0.1, MIX = { crowd: 0.2, wide: 0.09 };      // LOUD：人聲循環的平均音量；MIX：再乘上這個才送出去（大廳約 -39 dB，比腳步聲小很多）
  // 每一區：[人聲, 多悶（低通 Hz）, 風, 雨, 嗡嗡聲]
  var ROOM = {
    // V0.59：休閒樓層
    atrium: [0.62, 1700, 0, 0, 0], buffet: [0.85, 2100, 0, 0, 0.05], den: [0.36, 1300, 0, 0, 0], sweets: [0.4, 1700, 0, 0, 0], arcade: [0.6, 2300, 0, 0, 0.08], cueroom: [0.26, 1200, 0, 0, 0], dance: [0.5, 1500, 0, 0, 0.06], cinema: [0.05, 700, 0, 0, 0.12], quiet: [0.012, 420, 0.02, 0, 0], terrace: [0.03, 500, 0.5, 0, 0.03], library: [0.006, 360, 0, 0, 0], hotel: [0.03, 600, 0, 0, 0], bath: [0.06, 800, 0, 0, 0.1], museum: [0.05, 700, 0, 0, 0.02], skypool: [0.05, 700, 0.42, 0, 0], dock: [0.02, 400, 0.16, 0, 0.05], stackway: [0.01, 340, 0, 0, 0.3],
    pubG: [0.04, 500, 0, 0, 0.2], pub3: [0.04, 500, 0, 0, 0.2], pub4: [0.02, 500, 0, 0, 0.2], cab: [0, 400, 0, 0, 0.42], wellB: [0.03, 420, 0.05, 0, 0.2], wellG: [0.05, 420, 0.04, 0, 0.16], well2F: [0.03, 420, 0.04, 0, 0.16], well3F: [0.05, 420, 0.04, 0, 0.16], well4F: [0.01, 420, 0.05, 0, 0.16], wellR: [0.01, 420, 0.1, 0, 0.12], suite1: [0.004, 260, 0, 0, 0], suite2: [0.004, 260, 0, 0, 0], suite3: [0.004, 260, 0, 0, 0], suite4: [0.004, 260, 0, 0, 0], suite5: [0.004, 260, 0, 0, 0],
    yard: [0.17, 900, 0.14, 0.4, 0], alley: [0.05, 420, 0.2, 0.34, 0.12], hall: [0.5, 1500, 0, 0, 0], north: [0.34, 1300, 0, 0, 0], coin: [0.78, 2300, 0, 0, 0], staffW: [0.05, 380, 0, 0, 0.4], track: [0.5, 1800, 0.05, 0, 0], dining: [0.32, 1300, 0, 0, 0], link: [0.16, 1200, 0, 0, 0],
    auction: [0.2, 1300, 0, 0, 0], prep: [0.03, 360, 0, 0, 0.24], lift0: [0.13, 900, 0, 0, 0.08], jack: [0.3, 1700, 0, 0, 0], bar: [0.5, 1500, 0, 0, 0], kitchen: [0.05, 600, 0, 0, 0.22], staffE: [0.05, 380, 0, 0, 0.4],
    gallery: [0.3, 1000, 0, 0, 0], landing: [0.12, 760, 0, 0, 0], red: [0.09, 560, 0, 0, 0.03], green: [0.02, 420, 0.03, 0.05, 0], box1: [0.02, 260, 0, 0, 0], box2: [0.02, 260, 0, 0, 0], box3: [0.02, 260, 0, 0, 0], box4: [0.02, 260, 0, 0, 0], boss: [0.03, 300, 0, 0, 0.03], staff2: [0.03, 340, 0, 0, 0.34],
    long: [0.012, 500, 0.16, 0, 0], foyer: [0.012, 500, 0.1, 0, 0.03], goddess: [0, 400, 0.05, 0, 0], roof: [0, 400, 0.85, 0.1, 0],
    hallB: [0.02, 300, 0, 0, 0.42], guard: [0.02, 400, 0, 0, 0.22], watch: [0, 300, 0, 0, 0.5], cell1: [0, 300, 0, 0, 0.14], cell2: [0, 300, 0, 0, 0.14], pipes: [0, 300, 0, 0, 0.46], vault: [0.01, 400, 0, 0, 0.2],
    // V0.58 的新區域
    pawn: [0.03, 420, 0.03, 0.12, 0.05], tailor: [0.08, 700, 0, 0, 0], staffT: [0.04, 360, 0, 0, 0.3], chapel: [0.01, 320, 0.09, 0.12, 0], deep: [0.03, 260, 0.06, 0, 0.3], old: [0.12, 420, 0.05, 0, 0], under: [0.3, 520, 0, 0, 0.16], infirm: [0.01, 400, 0, 0, 0.16], ring: [0.78, 1700, 0, 0, 0.05], depot: [0, 300, 0, 0, 0.12], sewer: [0, 300, 0.08, 0, 0.2],
    inner: [0, 300, 0, 0, 0.16], liftB: [0.01, 400, 0, 0, 0.12]
  };
  // 有位置的聲音：[家具, 聲音, 每秒平均幾次, 聽得到多遠, 音量]
  var SPOTS = [['slots', 'reel', 1, 230, 0.26], ['dice', 'dice', 0.3, 210, 0.24], ['jackt', 'chips', 0.3, 200, 0.42], ['jackt', 'card', 0.42, 160, 0.36], ['big', 'chips', 0.34, 190, 0.36], ['longt', 'chips', 0.12, 230, 0.34], ['dine', 'fork', 0.22, 170, 0.3], ['barc', 'glass', 0.7, 230, 0.34], ['stove', 'pan', 0.8, 220, 0.34],
    ['cardt', 'chips', 0.3, 190, 0.36], ['cardt', 'card', 0.3, 150, 0.32], ['roul', 'ball', 0.3, 190, 0.24], ['roul', 'chips', 0.26, 190, 0.34], ['bigwheel', 'tick', 2.2, 210, 0.2], ['statue', 'water', 2.4, 170, 0.05], ['fountain', 'water', 2.4, 190, 0.05], ['pond', 'water', 3, 170, 0.1], ['pond', 'cricket', 0.35, 320, 0.09], ['fire', 'crackle', 4, 190, 0.26], ['wheel', 'tick', 3, 200, 0.2], ['screens', 'beep', 0.7, 190, 0.12], ['neon', 'buzz', 0.5, 200, 0.07], ['cart', 'pop', 2.4, 130, 0.12], ['board', 'flip', 0.5, 170, 0.2], ['locker', 'drip', 0.1, 300, 0.1],
    ['kero', 'crackle', 0.9, 150, 0.1], ['crank', 'ratchet', 0.3, 200, 0.22], ['jars', 'glass', 0.12, 150, 0.1], ['candles', 'crackle', 0.5, 110, 0.06], ['creeper', 'creak', 0.08, 130, 0.12], ['covered', 'breath', 0.3, 130, 0.22], ['dummy', 'creak', 0.05, 110, 0.12], ['oldslot', 'buzz', 0.4, 110, 0.12], ['cabinet', 'glass', 0.1, 130, 0.12], ['stairrail', 'crowdlow', 0.6, 260, 0.2],
    ['fount3', 'water', 3, 230, 0.12], ['range', 'pan', 1.4, 260, 0.36], ['dish', 'fork', 0.3, 170, 0.3], ['ltable', 'fork', 0.24, 180, 0.28], ['nuot', 'card', 0.3, 170, 0.28], ['claw', 'reel', 0.24, 190, 0.2], ['arcab', 'beep', 0.8, 170, 0.12], ['mole', 'pop', 0.7, 170, 0.2], ['billiard', 'tick', 0.24, 210, 0.3], ['popcorn', 'pop', 2.2, 140, 0.16], ['projector', 'flip', 0.7, 190, 0.12], ['fire4', 'crackle', 3.4, 170, 0.22], ['hotstone', 'pan', 0.3, 150, 0.2], ['rowboat', 'water', 1.4, 420, 0.1], ['rockpile', 'water', 1.4, 230, 0.08], ['cakecase', 'glass', 0.16, 150, 0.2]];
  var DRIP = { staffW: 1, staffE: 1, staff2: 1, hallB: 1, pipes: 2.2, cell1: 1.4, cell2: 1.4, inner: 0.4, alley: 1.2 };

  // ================================================================== 鋼琴：三拍的慢圓舞曲，十六小節一輪；右手每一輪換一點花樣
  var BEAT = 0.56, CH = [[36, 52, 55, 59], [33, 49, 55, 57], [38, 53, 57, 60], [31, 53, 55, 59], [40, 55, 59, 62], [33, 52, 55, 60], [38, 54, 57, 60], [31, 53, 55, 62], [36, 52, 55, 59], [36, 52, 58, 60], [41, 53, 57, 64], [41, 53, 56, 62], [40, 55, 59, 62], [33, 49, 55, 59], [38, 53, 57, 64], [31, 53, 57, 59]];
  var LEAD = [[76, 0, 74, 72], [73, 0, 0, 76], [77, 76, 74, 0], [71, 0, 74, 0], [79, 0, 78, 79], [76, 0, 72, 0], [74, 76, 78, 81], [79, 0, 0, 0], [84, 0, 83, 79], [82, 0, 79, 76], [81, 0, 79, 77], [80, 77, 74, 0], [79, 0, 76, 74], [73, 76, 79, 0], [77, 0, 74, 72], [71, 74, 72, 0]];
  function h2(a, b) { var h = (a * 374761393 + b * 668265263 + 77773) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // 第 b 拍要彈哪些音：[音高（MIDI）, 晚多少秒, 多大聲, 多長]
  function tune(b) { var bar = Math.floor(b / 3), k = ((bar % 16) + 16) % 16, q = ((b % 3) + 3) % 3, turn = Math.floor(bar / 16), c = CH[k], l = LEAD[k], o = [], rest = turn % 4 === 3 && k < 8; if (q === 0) o.push([c[0], 0, 0.5, 1.5]); else { o.push([c[1], 0, 0.2, 0.7]); o.push([c[2], 0.012, 0.18, 0.7]); if (h2(b, 3) > 0.4) o.push([c[3], 0.024, 0.18, 0.7]); } if (rest) return o; if (q === 0 && l[0]) o.push([l[0], h2(b, 5) * 0.03, 0.46, 1.4]); if (q === 1 && l[1]) o.push([l[1], 0, 0.36, 0.9]); if (q === 1 && l[2]) o.push([l[2], BEAT * 0.5, 0.36, 0.9]); if (q === 2 && l[3]) o.push([l[3], h2(b, 6) < 0.4 ? BEAT * 0.33 : 0, 0.4, 1.2]); if (q === 2 && turn & 1 && h2(b, 9) > 0.62) { o.push([c[3] + 24, BEAT * 0.5, 0.2, 0.6]); o.push([c[2] + 24, BEAT * 0.75, 0.18, 0.6]); } return o; }
  var api = { ROOM: ROOM, SPOTS: SPOTS, tune: tune, BEAT: BEAT, on: false, babble: babble, babbleRun: babbleRun, MIX: MIX, LOUD: LOUD }; if (!PA) return api;

  // ================================================================== 人群的低語：十幾個人同時含糊地說話，合成一段循環。一次算一點，不要卡住畫面
  var bed = null, walla = null, piano = C.props.filter(function (o) { return o.t === 'piano'; })[0], src = {}, lastBeat = null, roomAt = 0, cur = null, step = [], wasRun = false, acc = {}, hearO = { x: 0, y: 0, k: 1 };
  function babble(rate) { return { rate: rate, n: Math.floor(rate * 7), v: 0, i: 0, d: new Float32Array(Math.floor(rate * 7)), s: null }; }
  function babbleRun(B, ms) {
    var t0 = performance.now(), N = 9, s, i, k, dt = 1 / B.rate;
    while (B.v < N) {
      if (!B.s) { var f = B.v % 3 === 0 ? 105 : B.v % 3 === 1 ? 145 : 205; B.s = { f: f * (0.88 + Math.random() * 0.26), ph: 0, left: 0, f1: 500, f2: 1400, a: 0, to: 0, y1: 0, y2: 0, z1: 0, z2: 0, pitch: 1, word: Math.floor(Math.random() * 9), rest: 0 }; B.i = 0; } s = B.s;
      for (; B.i < B.n; B.i++) {
        if ((B.i & 4095) === 0 && performance.now() - t0 > ms) return false; i = B.i;
        if (s.left-- <= 0) { s.left = B.rate * (0.1 + Math.random() * 0.17); if (--s.word < 0) { s.rest = Math.random() < 0.55 ? 3 + Math.floor(Math.random() * 9) : 0; s.word = s.rest + 5 + Math.floor(Math.random() * 14); } s.to = s.rest-- > 0 || Math.random() < 0.16 ? 0 : 0.2 + Math.random() * 0.8;      // 說一句、停一下
          s.f1 = 300 + Math.random() * 520; s.f2 = 900 + Math.random() * 1300; s.pitch = 0.86 + Math.random() * 0.32; s.c1 = 2 * 0.985 * Math.cos(6.2832 * s.f1 * dt); s.c2 = 2 * 0.978 * Math.cos(6.2832 * s.f2 * dt); }
        s.a += (s.to - s.a) * 0.0016; s.ph += s.f * s.pitch * dt; if (s.ph > 1) s.ph -= 1; k = (s.ph < 0.12 ? 1 - s.ph / 0.12 : -0.1) + (Math.random() - 0.5) * 0.12; k *= s.a;
        var y = k + s.c1 * s.y1 - 0.970 * s.y2; s.y2 = s.y1; s.y1 = y; var z = k + s.c2 * s.z1 - 0.9565 * s.z2; s.z2 = s.z1; s.z1 = z; B.d[i] += y * 0.05 + z * 0.028;
      }
      B.v++; B.s = null;
    }
    // 去掉低頻的轟轟聲，再把音量調到固定的大小（平均 LOUD）：不調的話會比槍聲還大
    var lp = 0, q = 0, a = 1 - Math.exp(-6.2832 * 240 * dt); for (i = 0; i < B.n; i++) { lp += (B.d[i] - lp) * a; B.d[i] -= lp; q += B.d[i] * B.d[i]; } q = LOUD / Math.sqrt(q / B.n || 1); for (i = 0; i < B.n; i++) { k = B.d[i] * q; B.d[i] = k > 0.6 ? 0.6 : k < -0.6 ? -0.6 : k; }
    for (i = 0; i < 2000; i++) { k = i / 2000; B.d[i] = B.d[i] * k + B.d[B.n - 2000 + i] * (1 - k); } return true;
  }
  function start(K) {                                       // 底層的幾條路：都接在總音量上，一開始是 0
    var ctx = K.ctx, buf = ctx.createBuffer(1, walla.n, walla.rate), layer = function (b, type, f, q, at) { var s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(K.master); s.start(0, at); return { g: g.gain, f: fl.frequency }; };
    var sway = function (p, hz, depth) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz; g.gain.value = depth; o.connect(g); g.connect(p); o.start(); };
    buf.getChannelData(0).set(walla.d.subarray(0, walla.n - 2000)); bed = { crowd: layer(buf, 'lowpass', 1200, 0.5, 0), wide: layer(buf, 'bandpass', 700, 0.7, 3.1), wind: layer(K.buf, 'bandpass', 380, 0.9, 0), gust: layer(K.buf, 'bandpass', 900, 3, 0.4), rain: layer(K.buf, 'highpass', 4200, 0.4, 0.2), hum: null };
    sway(bed.wind.f, 0.11, 160); sway(bed.gust.f, 0.07, 330); var o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), hg = ctx.createGain(), hl = ctx.createBiquadFilter(); o1.type = 'sawtooth'; o1.frequency.value = 59.6; o2.frequency.value = 120.4; hl.type = 'lowpass'; hl.frequency.value = 260; hg.gain.value = 0; o1.connect(hl); o2.connect(hl); hl.connect(hg); hg.connect(K.master); o1.start(); o2.start(); bed.hum = { g: hg.gain };
  }
  function boxOf(A) { return A && /^box/.test(A.id) ? A.id : A && (A.id === 'boss' || A.id === 'inner') ? A.id : ''; }
  // 這個位置的聲音，耳朵聽起來在哪裡、剩幾成（audio.js）
  function hear(x, y, ear) { var o = hearO, m; o.x = x; o.y = y; o.k = 1; if (!api.on) return o; if (cur && cur.f === 1) { m = C.floorAt(x, y); if (m && m.i === 0) { o.x = x + C.DX; o.y = y + C.DY; o.k = 0.55; return o; } } var a = boxOf(cur), b = Math.abs(x - ear.x) > 700 || Math.abs(y - ear.y) > 700 ? a : boxOf(C.areaAt(x, y)); if (a !== b) o.k = 0.1; return o; }

  // ================================================================== 一次性的聲音
  var S = {
    // V0.58：鑼、槌子、敲門、開門、踢機器、呼吸、水花…
    gong: function (K, d) { [98, 147, 233, 311].forEach(function (f, i) { K.tone(d, { dur: 2.2 - i * 0.4, f0: f, f1: f * 0.985, wave: i ? 'sine' : 'triangle', vol: 0.34 - i * 0.06, attack: 0.004 }); }); K.noise(d, { dur: 0.12, f0: 900, f1: 300, vol: 0.5 }); }, gavel: function (K, d) { for (var i = 0; i < 2; i++) { K.tone(d, { dur: 0.07, f0: 310, f1: 150, wave: 'triangle', vol: 0.7 }, i * 0.16); K.noise(d, { dur: 0.03, f0: 1500, f1: 700, type: 'bandpass', q: 3, vol: 0.6 }, i * 0.16); } },
    knock: function (K, d, n) { var P = [[0, 0.22], [0, 0.18, 0.36], [0, 0.2], [0, 0.16, 0.32, 0.6], [0, 0.3], [0, 0.18, 0.5], [0, 0.6, 1.2]][(n | 0) % 7] || [0, 0.2]; P.forEach(function (t) { K.tone(d, { dur: 0.06, f0: 170, f1: 95, wave: 'triangle', vol: 0.8 }, t); K.noise(d, { dur: 0.025, f0: 800, f1: 400, vol: 0.4 }, t); }); }, creak: function (K, d, r) { K.tone(d, { dur: 0.5, f0: 150 + r * 60, f1: 230 + r * 90, wave: 'sawtooth', vol: 0.1, attack: 0.08 }); K.noise(d, { dur: 0.4, f0: 1100, f1: 1700, type: 'bandpass', q: 9, vol: 0.16, attack: 0.1 }); },
    splash: function (K, d) { K.noise(d, { dur: 0.5, f0: 1500, f1: 420, type: 'bandpass', q: 1, vol: 0.6 }); K.tone(d, { dur: 0.16, f0: 420, f1: 130, wave: 'sine', vol: 0.4 }, 0.06); }, breath: function (K, d) { K.noise(d, { dur: 1.4, f0: 260, f1: 420, type: 'bandpass', q: 2, vol: 0.5, attack: 0.6 }); K.noise(d, { dur: 1.5, f0: 380, f1: 200, type: 'bandpass', q: 2, vol: 0.4, attack: 0.4 }, 1.6); }, hushed: function (K, d) { K.tone(d, { dur: 0.7, f0: 92, f1: 60, wave: 'sine', vol: 0.7, attack: 0.05 }); }, ratchet: function (K, d) { for (var i = 0; i < 6; i++) K.noise(d, { dur: 0.02, f0: 1700, f1: 900, type: 'bandpass', q: 6, vol: 0.6 }, i * 0.09); K.tone(d, { dur: 0.1, f0: 210, f1: 120, wave: 'triangle', vol: 0.4 }, 0.56); },
    munch: function (K, d) { for (var i = 0; i < 3; i++) K.noise(d, { dur: 0.06, f0: 1300, f1: 600, type: 'bandpass', q: 2, vol: 0.6 }, i * 0.16); }, plink: function (K, d) { K.tone(d, { dur: 0.08, f0: 3100, f1: 2700, wave: 'triangle', vol: 0.3 }); K.noise(d, { dur: 0.16, f0: 1500, f1: 500, type: 'bandpass', q: 2, vol: 0.4 }, 0.5); K.tone(d, { dur: 0.1, f0: 520, f1: 980, wave: 'sine', vol: 0.3 }, 0.56); }, match: function (K, d) { K.noise(d, { dur: 0.35, f0: 5200, f1: 2600, type: 'bandpass', q: 1, vol: 0.4, attack: 0.02 }); }, steps: function (K, d) { for (var i = 0; i < 3; i++) K.noise(d, { dur: 0.05, f0: 260, f1: 120, vol: 0.7 }, i * 0.34); }, clue: function (K, d) { K.tone(d, { dur: 1.1, f0: 659, wave: 'sine', vol: 0.2, attack: 0.02 }); K.tone(d, { dur: 1.3, f0: 622, wave: 'sine', vol: 0.14, attack: 0.02 }, 0.22); }, claps: function (K, d) { for (var i = 0; i < 26; i++) K.noise(d, { dur: 0.02, f0: 1500 + Math.random() * 1200, f1: 1000, type: 'bandpass', q: 2, vol: 0.34 }, Math.random() * 1.3); }, crowdlow: function (K, d, r) { K.noise(d, { dur: 0.9, f0: 300 + r * 120, f1: 240, type: 'bandpass', q: 2, vol: 0.4, attack: 0.3 }); },
    reel: function (K, d, r) { var f = [523, 587, 659, 784, 880, 1047][Math.floor(r * 6)], i, n = 2 + Math.floor(r * 17 % 3); for (i = 0; i < n; i++) K.tone(d, { dur: 0.07, f0: f * [1, 1.26, 1.5, 1.33][(i + Math.floor(r * 31)) % 4], wave: 'square', vol: 0.09 }, i * 0.075); if (r > 0.6) K.noise(d, { dur: 0.22, f0: 2600, f1: 1800, type: 'bandpass', q: 7, vol: 0.18 }); },
    dice: function (K, d, r) { for (var i = 0; i < 6; i++) K.noise(d, { dur: 0.025, f0: 2300 + ((r * 97 * (i + 1)) % 1) * 2200, f1: 1400, type: 'bandpass', q: 6, vol: 0.62 - i * 0.07 }, i * 0.05 + ((r * 13 * (i + 2)) % 1) * 0.035); },
    chips: function (K, d, r) { for (var i = 0; i < 3 + Math.floor(r * 3); i++) { K.tone(d, { dur: 0.05, f0: 3300 + ((r * 41 * (i + 1)) % 1) * 1500, f1: 2700, wave: 'triangle', vol: 0.17 }, i * 0.055); K.noise(d, { dur: 0.018, f0: 5200, f1: 3800, type: 'bandpass', q: 4, vol: 0.2 }, i * 0.055); } },
    card: function (K, d) { K.noise(d, { dur: 0.05, f0: 3800, f1: 1700, type: 'bandpass', q: 1.6, vol: 0.4 }); }, fork: function (K, d, r) { K.tone(d, { dur: 0.16, f0: 2500 + r * 1500, f1: 2450 + r * 1500, wave: 'triangle', vol: 0.11 }); K.noise(d, { dur: 0.012, f0: 6500, f1: 5000, type: 'bandpass', q: 5, vol: 0.18 }); },
    glass: function (K, d, r) { K.tone(d, { dur: 0.42, f0: 1750 + r * 900, f1: 1745 + r * 900, wave: 'sine', vol: 0.17 }); K.tone(d, { dur: 0.26, f0: 4100 + r * 1500, wave: 'sine', vol: 0.07 }); if (r > 0.72) for (var i = 0; i < 5; i++) K.noise(d, { dur: 0.05, f0: 3000, f1: 2400, type: 'bandpass', q: 3, vol: 0.2 }, 0.2 + i * 0.11); },
    pan: function (K, d, r) { if (r > 0.75) { K.tone(d, { dur: 0.24, f0: 690 + r * 260, f1: 670, wave: 'triangle', vol: 0.2 }); K.noise(d, { dur: 0.04, f0: 3000, f1: 1800, type: 'bandpass', q: 3, vol: 0.35 }); } else K.noise(d, { dur: 0.7, f0: 5200, f1: 4200, type: 'bandpass', q: 0.7, vol: 0.16, attack: 0.18 }); },
    water: function (K, d, r) { K.noise(d, { dur: 0.3, f0: 700 + r * 900, f1: 1100 + r * 700, type: 'bandpass', q: 2.4, vol: 0.42, attack: 0.1 }); if (r > 0.7) K.tone(d, { dur: 0.06, f0: 620 + r * 420, f1: 1100 + r * 400, wave: 'sine', vol: 0.22 }); },
    cricket: function (K, d, r) { for (var i = 0; i < 5; i++) K.tone(d, { dur: 0.03, f0: 4300 + r * 400, wave: 'sine', vol: 0.3 }, i * 0.052); }, crackle: function (K, d, r) { K.noise(d, { dur: 0.02 + r * 0.02, f0: 1500 + r * 2800, f1: 900, type: 'bandpass', q: 4, vol: 0.7 }); if (r < 0.2) K.noise(d, { dur: 0.7, f0: 240, f1: 170, vol: 0.5, attack: 0.2 }); },
    tick: function (K, d) { K.noise(d, { dur: 0.02, f0: 2700, f1: 2000, type: 'bandpass', q: 9, vol: 0.8 }); }, beep: function (K, d, r) { K.tone(d, { dur: 0.05, f0: r > 0.5 ? 1318 : 988, wave: 'square', vol: 0.12 }); }, buzz: function (K, d, r) { K.tone(d, { dur: 0.35 + r * 0.4, f0: 100, f1: 101, wave: 'sawtooth', vol: 0.3, attack: 0.05 }); }, pop: function (K, d, r) { K.noise(d, { dur: 0.022, f0: 900 + r * 700, f1: 400, type: 'bandpass', q: 2, vol: 0.9 }); },
    flip: function (K, d) { for (var i = 0; i < 6; i++) K.noise(d, { dur: 0.016, f0: 2100, f1: 1500, type: 'bandpass', q: 4, vol: 0.5 }, i * 0.045); }, drip: function (K, d, r) { K.tone(d, { dur: 0.09, f0: 900 + r * 700, f1: 1700 + r * 700, wave: 'sine', vol: 0.36 }); K.tone(d, { dur: 0.09, f0: 900 + r * 700, f1: 1700 + r * 700, wave: 'sine', vol: 0.1 }, 0.17); },
    bell: function (K, d) { for (var i = 0; i < 9; i++) { K.tone(d, { dur: 0.3, f0: 1480, wave: 'square', vol: 0.1 }, i * 0.09); K.tone(d, { dur: 0.3, f0: 2217, wave: 'triangle', vol: 0.12 }, i * 0.09); } },
    coins: function (K, d) { var i, f; for (i = 0; i < 4; i++) K.tone(d, { dur: 0.13, f0: [784, 988, 1175, 1568][i], wave: 'square', vol: 0.12 }, i * 0.085); for (i = 0; i < 26; i++) { f = 2900 + Math.random() * 2600; K.tone(d, { dur: 0.07, f0: f, f1: f * 0.97, wave: 'triangle', vol: 0.13 }, 0.3 + i * 0.055 + Math.random() * 0.03); } },
    whistle: function (K, d) { for (var i = 0; i < 2; i++) { K.tone(d, { dur: 0.16 + i * 0.12, f0: 2350, f1: 2500, wave: 'sine', vol: 0.34 }, i * 0.2); K.tone(d, { dur: 0.16 + i * 0.12, f0: 2410, f1: 2560, wave: 'sine', vol: 0.24 }, i * 0.2); } }, gasp: function (K, d) { for (var i = 0; i < 4; i++) K.noise(d, { dur: 0.24, f0: 900 + i * 260, f1: 1700 + i * 200, type: 'bandpass', q: 3, vol: 0.3, attack: 0.06 }, i * 0.05); },
    cuff: function (K, d) { for (var i = 0; i < 3; i++) K.noise(d, { dur: 0.02, f0: 3200 - i * 300, f1: 2200, type: 'bandpass', q: 7, vol: 0.7 }, i * 0.06); K.tone(d, { dur: 0.14, f0: 160, f1: 70, wave: 'sine', vol: 0.5 }); }, cell: function (K, d) { K.tone(d, { dur: 0.5, f0: 96, f1: 48, wave: 'sine', vol: 0.8 }); K.noise(d, { dur: 0.32, f0: 700, f1: 160, vol: 0.5 }); }, brick: function (K, d) { K.noise(d, { dur: 0.09, f0: 1100, f1: 420, type: 'bandpass', q: 1.6, vol: 0.7 }); K.tone(d, { dur: 0.05, f0: 210, f1: 120, wave: 'triangle', vol: 0.4 }); },
    cash: function (K, d) { for (var i = 0; i < 5; i++) K.tone(d, { dur: 0.05, f0: 3000 + i * 260, f1: 2700, wave: 'triangle', vol: 0.24 }, i * 0.045); }, stamp: function (K, d) { K.tone(d, { dur: 0.1, f0: 190, f1: 80, wave: 'sine', vol: 0.8 }); K.tone(d, { dur: 0.22, f0: 784, wave: 'triangle', vol: 0.24 }, 0.16); K.tone(d, { dur: 0.4, f0: 1175, wave: 'triangle', vol: 0.24 }, 0.26); }, drink: function (K, d) { K.tone(d, { dur: 0.09, f0: 210, f1: 120, wave: 'triangle', vol: 0.5 }); K.noise(d, { dur: 0.25, f0: 5200, f1: 3600, type: 'highpass', vol: 0.2, attack: 0.02 }, 0.24); }, clunk: function (K, d) { K.tone(d, { dur: 0.12, f0: 130, f1: 80, wave: 'triangle', vol: 0.7 }); K.tone(d, { dur: 0.3, f0: 196, f1: 146, wave: 'square', vol: 0.1 }, 0.2); }, cloth: function (K, d) { K.noise(d, { dur: 0.3, f0: 1500, f1: 700, type: 'bandpass', q: 1, vol: 0.5, attack: 0.08 }); }, deny: function (K, d) { K.tone(d, { dur: 0.12, f0: 233, f1: 196, wave: 'square', vol: 0.1 }); },
    // 賭局：骰盅、輪盤的球、轉盤、升級的鈴、群眾的噓聲、遠遠的馬蹄
    shake: function (K, d) { for (var i = 0; i < 16; i++) K.noise(d, { dur: 0.03, f0: 1900 + Math.random() * 1500, f1: 1200, type: 'bandpass', q: 5, vol: 0.5 }, i * 0.085 + Math.random() * 0.03); K.tone(d, { dur: 0.1, f0: 150, f1: 80, wave: 'triangle', vol: 0.6 }, 1.62); S.dice(K, d, 0.4); },
    ball: function (K, d) { for (var i = 0; i < 9; i++) K.noise(d, { dur: 0.02, f0: 3600 - i * 120, f1: 2600, type: 'bandpass', q: 9, vol: 0.34 }, Math.pow(i / 9, 0.7) * 0.9); },
    spinw: function (K, d) { var t = 0, i; for (i = 0; i < 42 && t < 4.6; i++) { K.noise(d, { dur: 0.016, f0: 2900, f1: 2100, type: 'bandpass', q: 9, vol: 0.42 }, t); t += 0.045 + Math.pow(i / 42, 2.4) * 0.38; } },
    fan: function (K, d, n) { n = n || 2; var l = [0, 4, 7, 12, 16, 19, 24], m = Math.min(7, 3 + Math.floor(n / 2)), i, k; for (i = 0; i < 3 + Math.floor(n / 3); i++) { K.tone(d, { dur: 0.9, f0: 1318, wave: 'triangle', vol: 0.26 }, i * 0.16); K.tone(d, { dur: 0.7, f0: 2637, wave: 'sine', vol: 0.12 }, i * 0.16); } for (i = 0; i < m; i++) for (k = 0; k < (n >= 7 ? 2 : 1); k++) K.tone(d, { dur: 0.28 + (i === m - 1 ? 0.9 : 0), f0: 392 * Math.pow(2, (l[i] + k * 12) / 12), wave: k ? 'triangle' : 'square', vol: k ? 0.16 : 0.13 }, 0.42 + i * 0.13); },
    boo: function (K, d) { for (var i = 0; i < 10; i++) K.noise(d, { dur: 0.7, f0: 420 + Math.random() * 500, f1: 260, type: 'bandpass', q: 4, vol: 0.32, attack: 0.12 }, i * 0.16 + Math.random() * 0.1); }, hooves: function (K, d) { for (var i = 0; i < 6; i++) K.noise(d, { dur: 0.05, f0: 190 + Math.random() * 60, f1: 90, vol: 0.8 }, i * 0.075 + Math.random() * 0.02); },
    key: function (K, d, n) { var f = 440 * Math.pow(2, (n[0] - 69) / 12), v = n[2], L = n[3] * (n[0] < 48 ? 1.5 : 1); K.tone(d, { dur: L, f0: f, f1: f * 0.999, wave: 'triangle', vol: v * 0.62, attack: 0.004 }, n[1]); K.tone(d, { dur: L * 0.6, f0: f * 2.002, wave: 'sine', vol: v * 0.26, attack: 0.003 }, n[1]); K.tone(d, { dur: L * 0.3, f0: f * 3.01, wave: 'sine', vol: v * 0.12, attack: 0.002 }, n[1]); K.noise(d, { dur: 0.02, f0: 1700, f1: 700, vol: v * 0.12 }, n[1]); }
  };
  function play(K, name, x, y, vol, range, arg) { var d = K.out(x, y, vol, range); if (d) try { S[name](K, d, arg === undefined ? Math.random() : arg); } catch (e) { /* 聲音失敗不影響遊戲 */ } return !!d; }
  // 第 5 批（哨子、手銬、籌碼…）：x 不給 = 介面音
  function cue(n, x, y, v, a) { var K = PA.Audio && PA.Audio.kit && PA.Audio.kit(); if (K && S[n]) play(K, n, x, y, v || 0.3, 420, a); }
  function jackpot(x, y) { var K = PA.Audio && PA.Audio.kit && PA.Audio.kit(); if (K && api.on) play(K, 'coins', x, y, 0.42, 330); }

  // 每一幀。A = 現在在哪一區、t = 共用的時間、ear = 耳朵的位置
  function update(dt, t, A, ear) {
    api.on = !!A; if (!A) { off(); return; } cur = A; var K = PA.Audio && PA.Audio.kit && PA.Audio.kit(), i, o, s, n, r, k; if (!K) return;
    if (!bed) { if (!walla) walla = babble(16000); if (!babbleRun(walla, 3)) return; start(K); }
    if (dt > 0.2) dt = 0.2; r = PA.CasinoCrowd ? PA.CasinoCrowd.race(t) : { run: false };
    if (t > roomAt + 0.25 || t < roomAt - 1) { roomAt = t; mix(K, A, ear, r); }
    // 有位置的聲音：只看聽得到的
    for (i = 0; i < SPOTS.length; i++) {
      s = SPOTS[i]; if (!src[s[0]]) src[s[0]] = C.props.filter(function (q) { return q.t === s[0]; }); o = src[s[0]]; n = 0; for (k = 0; k < o.length; k++) if (Math.abs(o[k].x - ear.x) < s[3] && Math.abs(o[k].y - ear.y) < s[3]) n++; if (!n) continue;
      acc[i] = (acc[i] || 0) + dt * s[2] * Math.min(n, 4); if (acc[i] < 1) continue; acc[i] -= 0.6 + Math.random() * 0.8; k = Math.floor(Math.random() * n); for (n = 0; n < o.length; n++) if (Math.abs(o[n].x - ear.x) < s[3] && Math.abs(o[n].y - ear.y) < s[3] && k-- === 0) { play(K, s[1], o[n].x + (Math.random() - 0.5) * o[n].w * 0.7, o[n].y, s[4], s[3]); break; }
    }
    if (DRIP[A.id]) { acc.d = (acc.d || 0) + dt * 0.4 * DRIP[A.id]; if (acc.d > 1) { acc.d -= 0.5 + Math.random(); play(K, 'drip', ear.x + (Math.random() - 0.5) * 260, ear.y + (Math.random() - 0.5) * 180, 0.16, 300); } }
    // 馬蹄：照每一匹馬真的跑了多遠
    if (PA.CasinoCrowd) { if (r.run && !wasRun) { o = src.track || (src.track = C.props.filter(function (q) { return q.t === 'track'; })); play(K, 'bell', o[0].x, o[0].y + 170, 0.5, 620); } wasRun = r.run; for (i = 0; i < PA.CasinoCrowd.HERD; i++) { PA.CasinoCrowd.steed(i, t, H1); k = Math.floor(H1.d / (H1.run ? 30 : 14)); if (step[i] !== undefined && k !== step[i] && H1.v > 4 && Math.abs(H1.x - ear.x) < 460 && Math.abs(H1.y - ear.y) < 420) PA.Audio.play('hoof', H1.x, H1.y, undefined, H1.run ? 0.34 : 0.14, 440); step[i] = k; }
      // 開跑的時候全場都聽得到遠遠的馬蹄聲
      if (r.run && A.id !== 'track') { acc.h = (acc.h || 0) + dt; if (acc.h > 0.46) { acc.h = 0; play(K, 'hooves', undefined, undefined, A.f === 0 ? 0.13 : A.f === 1 ? 0.07 : 0.035, 420); } } }
    // 鋼琴。V0.58：可以點歌；不該出現的人走進餐廳就停下來
    var sg = PA.Nook ? PA.Nook.song() : 0, BT = BEAT * [1, 1, 1.35, 0.7, 1.15][Math.max(0, sg)]; k = Math.floor((t + 0.06) / BT); if (lastBeat === null || k < lastBeat || k > lastBeat + 2) lastBeat = k; else if (k !== lastBeat) { lastBeat = k; if (sg >= 0 && Math.abs(piano.x - ear.x) < 640 && Math.abs(piano.y - ear.y) < 640 && A.f === 0) { n = tune(k + sg * 144); if (sg > 1) n = n.map(function (q) { return sg === 2 ? [q[0] - (q[0] % 12 === 4 || q[0] % 12 === 11 ? 1 : 0), q[1], q[2], q[3] * 1.4] : sg === 3 ? [q[0], q[1] * 0.7, q[2], q[3] * 0.4] : [q[0] + 12, q[1], q[2] * 0.7, q[3] * 1.2]; }); s = A.id === 'bar' ? 0.55 : 0.2; for (i = 0; i < n.length; i++) play(K, 'key', piano.x, piano.y, s, 560, n[i]); } }
  }
  var H1 = {};
  function near(A, ear) { var F = C.floors[A.f], B = A.box ? [A.box] : A.rects, i, r, d = 1e9; for (i = 0; i < B.length; i++) { r = B[i]; d = Math.min(d, Math.hypot(Math.max((F.at[0] + r[0]) * T - ear.x, 0, ear.x - (F.at[0] + r[2] + 1) * T), Math.max((F.at[1] + r[1]) * T - ear.y, 0, ear.y - (F.at[1] + r[3] + 1) * T))); } return d; }
  function mix(K, A, ear, r) {
    var R = ROOM[A.id] || ROOM.north, c = R[0], cut = R[1], t = K.ctx.currentTime, i, q, d, v, quiet = boxOf(A) ? 0.12 : 1; if (A.id === 'track' && r.run) c *= 1.1 + (r.left < 13 ? 0.9 : 0);
    for (i = 0; i < C.areas.length; i++) { q = C.areas[i]; if (q === A || q.f !== A.f || q.part || !ROOM[q.id]) continue; d = near(q, ear); if (d > 220) continue; v = ROOM[q.id][0] * (1 - d / 220) * (1 - d / 220) * 0.42 * quiet; if (v > c) { c = v; cut = Math.max(cut, 620); } }
    api.level = c; bed.crowd.g.setTargetAtTime(c * MIX.crowd, t, 0.45); bed.crowd.f.setTargetAtTime(cut, t, 0.45); bed.wide.g.setTargetAtTime(c * MIX.wide, t, 0.6); bed.wind.g.setTargetAtTime(R[2] * 0.26, t, 0.7); bed.gust.g.setTargetAtTime(R[2] * 0.09, t, 0.9); bed.rain.g.setTargetAtTime(R[3] * (PA.NOOK && PA.Casino && PA.NOOK.rain(PA.Casino.state.ct) ? 0.09 : 0.02), t, 0.6); bed.hum.g.setTargetAtTime(R[4] * 0.03, t, 0.5);
  }
  function off() { var K = bed && PA.Audio && PA.Audio.kit && PA.Audio.kit(), k; api.on = false; cur = null; lastBeat = null; if (!K || api.level === 0) return; api.level = 0; for (k in bed) bed[k].g.setTargetAtTime(0, K.ctx.currentTime, 0.2); }
  api.add = function (n, f) { if (!S[n]) S[n] = f; };      // V0.57：出千的小動作（cheatart.js）
  api.update = update; api.off = off; api.hear = hear; api.jackpot = jackpot; api.cue = cue; api.level = 0; api.debug = function () { return { bed: !!bed, room: cur && cur.id, level: api.level, babble: walla ? walla.v : 0 }; };
  return api;
});
