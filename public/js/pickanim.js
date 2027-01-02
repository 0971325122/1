/*
 * PIXEL ARENA V0.55 - 選角動畫的播放（640×360、每秒 8 格）
 *
 * 畫面事先畫好存在 public/art/stage/<角色>.bin（tools/stage.js 產生，格式寫在那裡）。檔案裡是「多亮」，這裡照 12 階色階＋4×4 網點變成像素，代表色另外一層。
 * 三段：in 登場（只播一次）→ stay 停留（一直循環）→ out 出戰。同一次選角中看過的角色直接從停留開始。
 *   ・先顯示靜止圖（<角色>-still.bin，十幾 KB），整段載好、解開前幾格就接著播；解圖一次一格，中間讓開，不卡介面。
 *   ・設定選「靜止圖」、系統開了「減少動態」、瀏覽器省流量：只顯示停留的第一格。裝置跟不上（連續等不到下一格）：這一次選角改成靜止圖。
 *   ・環境音和短音照 SOUND 的時間表，換角色、離開就停，不會疊在一起。
 *
 *   PA.PickAnim.has(id)、mode()、preload(ids)、show(canvas, id, 失敗時叫什麼)、stop()、exit(做完叫什麼)、skip()、forget()
 * index()、FX 是純計算，Node 也用（tools/stage-gif.js 錄影、test/pick.js）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.PA = root.PA || {}; root.PA.PickAnim = factory(root); }
})(typeof window !== 'undefined' ? window : this, function (win) {
  'use strict';
  var IDS = ['banshee', 'wendigo', 'marksman', 'skinwalker', 'succubus', 'vampire', 'phantom', 'fortuna', 'conductor', 'dullahan', 'goliath', 'miko', 'yulefiend', 'lich', 'happyrose', 'lindworm', 'hound', 'lunarknight', 'imperial', 'ruyi', 'damagecontrol'], W = 640, H = 360, N = W * H, B = 16, TX = W / B, TY = Math.ceil(H / B), LEAD = 6, KEEP = 2, SETTLE = 130;      // SETTLE：停在這個角色身上幾毫秒才開始載整段、放聲音；一路按過去的只閃過靜止圖
  // 每一段的聲音：amb 一直在的環境音；其他是 [第幾格, 音效, 音量]。stay 每循環一次就再放一次，只給本來就一直在響的東西（時鐘）
  var SOUND = {
    wendigo: { amb: { wind: 0.55 }, 'in': [[23, 'stgstep', 0.35], [29, 'stgstep', 0.5], [35, 'stgstep', 0.65], [41, 'stgstep', 0.8], [47, 'stgstep', 0.95], [27, 'stgdrag', 0.3], [39, 'stgdrag', 0.5], [53, 'stgplant', 0.8]], out: [[5, 'swish', 0.9], [8, 'stgslam', 1]] },
    banshee: { amb: { rain: 0.6 }, 'in': [], out: [[5, 'stgpalm', 0.9], [8, 'stgcrack', 0.6], [9, 'stgcrack', 0.8], [10, 'stgcrack', 1]] },
    marksman: { amb: { wind: 0.5, fire: 0.12 }, 'in': [[22, 'stgrune', 0.45]], out: [[3, 'swish', 0.6], [7, 'stgrune', 0.8]] },
    skinwalker: { amb: { fire: 0.16 }, 'in': [[10, 'paper', 0.5], [20, 'paper', 0.5]], out: [[1, 'stgneck', 0.7], [4, 'stgneck', 0.9], [13, 'stgsnuff', 0.8]] },
    succubus: { amb: { room: 0.5 }, 'in': [[10, 'stgdrape', 0.7], [18, 'stgdrape', 0.7], [30, 'stgwing', 0.5]], out: [[7, 'stgdrape', 0.6], [9, 'stgdrape', 0.7]] },
    vampire: { amb: { room: 0.35, fire: 0.14 }, 'in': [[23, 'stgsnuff', 0.35]], out: [[7, 'stgglass', 0.9]] },
    phantom: { amb: { room: 0.7 }, 'in': [[8, 'stgcurtain', 0.8], [40, 'stglamp', 0.7]], out: [[3, 'stgcane', 0.8], [12, 'stglamp', 0.8]] },
    fortuna: { amb: { room: 0.6 }, 'in': [[1, 'stgtick', 0.5], [3, 'stgtick', 0.5], [5, 'stgtick', 0.55], [8, 'stgtick', 0.6], [11, 'stgtick', 0.65], [15, 'stgtick', 0.7], [20, 'stgtick', 0.75], [26, 'stgtick', 0.8], [32, 'stgtick', 0.9]], stay: [[1, 'stgtick', 0.3], [9, 'stgtick', 0.3], [17, 'stgtick', 0.3], [25, 'stgtick', 0.3]], out: [[3, 'stgscale', 0.8], [6, 'stgchime', 1]] },
    conductor: { amb: { room: 0.45 }, 'in': [[0, 'stgtune', 0.8], [5, 'stgtune', 0.6], [14, 'stgwood', 0.5], [18, 'stgwood', 0.55], [22, 'stgwood', 0.6], [26, 'stgwood', 0.7], [30, 'stgwood', 0.7], [32, 'stgwood', 0.85], [35, 'stgwood', 1]], out: [[5, 'swish', 0.6], [7, 'stgbows', 1]] },
    dullahan: { amb: { wind: 0.4, fire: 0.12 }, 'in': [[2, 'hoof', 0.13], [4, 'hoof', 0.14], [6, 'hoof', 0.16], [8, 'hoof', 0.18], [10, 'hoof', 0.20], [12, 'hoof', 0.22], [14, 'hoof', 0.24], [16, 'hoof', 0.27], [18, 'hoof', 0.29], [20, 'hoof', 0.32], [22, 'hoof', 0.35], [24, 'hoof', 0.38], [26, 'hoof', 0.41], [28, 'hoof', 0.44], [30, 'hoof', 0.47], [32, 'hoof', 0.50], [34, 'hoof', 0.54], [36, 'hoof', 0.57], [38, 'hoof', 0.61], [40, 'hoof', 0.65], [42, 'hoof', 0.68], [44, 'hoof', 0.72]], out: [[2, 'stgdrag', 0.6], [4, 'neigh', 0.7], [8, 'swish', 0.9]] },
    goliath: { amb: { wind: 0.3, fire: 0.2 }, 'in': [[6, 'stgstep', 0.35], [14, 'stgstep', 0.5], [22, 'stgstep', 0.65], [30, 'stgstep', 0.85], [38, 'stgstep', 1], [10, 'stgdrag', 0.25], [26, 'stgdrag', 0.45]], out: [[1, 'stgdrag', 0.6], [6, 'swish', 1], [7, 'stgslam', 0.9]] },
    miko: { amb: { wind: 0.22 }, 'in': [[3, 'stgbell', 0.5], [11, 'stgbell', 0.6], [19, 'stgbell', 0.7], [27, 'stgbell', 0.8], [15, 'stgwood', 0.2], [23, 'stgwood', 0.3], [31, 'stgwood', 0.4]], out: [[0, 'stgbell', 0.7], [3, 'stgsnuff', 0.4], [8, 'swish', 1]] },
    yulefiend: { amb: { wind: 0.32, fire: 0.06 }, 'in': [[9, 'stgtick', 0.22], [13, 'stgtick', 0.22], [16, 'stgtick', 0.22], [19, 'stgtick', 0.22], [22, 'stgtick', 0.22], [25, 'stgtick', 0.22], [28, 'stgtick', 0.22], [31, 'stgtick', 0.22], [34, 'stgtick', 0.22], [36, 'stgtick', 0.22], [38, 'stglamp', 0.6], [41, 'stglamp', 0.6], [44, 'bell', 0.5]], out: [[3, 'stglamp', 0.4], [5, 'stglamp', 0.5], [6, 'stglamp', 1], [7, 'yulelaugh', 0.5]] },
    lich: { amb: { room: 0.5, wind: 0.12 }, 'in': [[7, 'stgpages', 0.5], [14, 'stgpages', 0.7], [21, 'stgpages', 0.8], [28, 'stgdrape', 0.6], [41, 'stgrune', 0.5], [43, 'stgrune', 0.5]], out: [[5, 'stgrune', 0.6], [8, 'stgrune', 0.7], [11, 'stgrune', 0.8]] },
    happyrose: { amb: { wind: 0.2, room: 0.3 }, 'in': [[6, 'stgdrag', 0.3], [24, 'stgwing', 0.45], [38, 'stgdrape', 0.5]], out: [[5, 'swish', 1], [6, 'stgdrape', 0.7], [8, 'stgdrape', 0.5]] },
    lindworm: { amb: { wind: 0.38, room: 0.25 }, 'in': [[1, 'stgdrag', 0.5], [9, 'stgdrag', 0.55], [17, 'stgdrag', 0.5], [25, 'stgdrag', 0.42], [33, 'stgdrag', 0.34], [41, 'stgdrag', 0.22], [46, 'stgstep', 0.4], [50, 'stgstep', 0.45]], out: [[1, 'stgwing', 0.6], [5, 'stgsnuff', 0.7], [7, 'stgdrape', 1], [9, 'stgdrape', 0.7]] },
    hound: { amb: { rain: 0.65, wind: 0.12 }, 'in': [[10, 'stgtick', 0.5], [13, 'stgtick', 0.5], [19, 'stglamp', 0.7], [22, 'carengine', 0.35], [24, 'carengine', 0.49], [26, 'carengine', 0.63], [28, 'carengine', 0.76], [30, 'carengine', 0.90], [32, 'carengine', 0.90], [34, 'carengine', 0.90], [36, 'carengine', 0.90], [38, 'carengine', 0.90], [40, 'carengine', 0.90], [42, 'carengine', 0.79], [44, 'carengine', 0.68], [46, 'carengine', 0.57], [48, 'carengine', 0.46], [50, 'carengine', 0.35]], stay: [[2, 'carengine', 0.3], [10, 'carengine', 0.3], [18, 'carengine', 0.3], [26, 'carengine', 0.3]], out: [[3, 'rampopen', 0.85], [8, 'rampdown', 1]] },
    lunarknight: { amb: { wind: 0.3 }, 'in': [[5, 'stgrune', 0.3], [17, 'stgdrape', 0.45], [29, 'stgstep', 0.35], [38, 'stgrune', 0.55]], out: [[6, 'stglamp', 0.6], [8, 'swish', 1], [8, 'stgglass', 0.6]] },
    imperial: { amb: { wind: 0.36, fire: 0.14 }, 'in': [[6, 'stgstep', 0.35], [12, 'stgstep', 0.5], [18, 'stgstep', 0.65], [24, 'stgstep', 0.85], [29, 'stgstep', 0.6], [34, 'stgslam', 0.9], [36, 'stgrune', 0.4]], out: [[2, 'stgrune', 0.6], [7, 'stgslam', 0.85], [7, 'swish', 1]] },
    damagecontrol: { amb: { room: 0.55 }, 'in': [[2, 'stglamp', 0.25], [4, 'stgdrag', 0.18], [6, 'stgstep', 0.25], [7, 'stglamp', 0.32], [10, 'stgstep', 0.3], [14, 'stglamp', 0.4], [15, 'stgdrag', 0.28], [18, 'stgstep', 0.42], [20, 'stglamp', 0.5], [22, 'stgstep', 0.5], [25, 'stgdrag', 0.4], [26, 'stglamp', 0.6], [30, 'stgstep', 0.62], [32, 'stglamp', 0.7], [34, 'stgstep', 0.68], [40, 'stgstep', 0.9]], out: [[3, 'stglamp', 0.7], [4, 'dczap', 0.7], [7, 'swish', 1], [8, 'stglamp', 0.9]] },
    ruyi: { amb: { wind: 0.2 }, 'in': [[3, 'stgqin1', 0.5], [7, 'stgqin2', 0.5], [11, 'stgqin1', 0.55], [16, 'stgqin2', 0.55], [20, 'stgqin1', 0.6], [24, 'stgqin2', 0.65], [28, 'stgqin1', 0.75]], out: [[2, 'rysnap', 0.5], [4, 'rysnap', 0.6], [6, 'rysnap', 0.7], [8, 'ryrend', 0.8]] }
  };
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(function (v) { return (v + 0.5) / 16; });
  // 亮度 × 網點的哪一點 → 第幾階（0～11）；代表色 → 12～16
  var LL = new Uint8Array(256 * 16), LA = new Uint8Array(256 * 16);
  (function () { for (var v = 0; v < 256; v++) for (var b = 0; b < 16; b++) { var a = v / 255 * 4 + BAYER[b] * 0.8; LL[v * 16 + b] = Math.min(11, Math.floor(v / 255 * 11 + BAYER[b])); LA[v * 16 + b] = v > 10 && a > 0.8 ? 12 + Math.min(4, Math.floor(a)) : 255; } })();
  function index(L, A, out) {
    for (var y = 0, p = 0; y < H; y++) { var r = (y & 3) * 4; for (var x = 0; x < W; x++, p++) { var b = r + (x & 3), a = A && A[p] ? LA[A[p] * 16 + b] : 255; out[p] = a !== 255 ? a : LL[L[p] * 16 + b]; } }
    return out;
  }
  // 飄雪：直接點在成品上（不存進檔案，會很佔地方）。n = 從頭數第幾格、k = 0～1 多少
  var FLAKE = null;
  function snow(px, n, k) {
    var i, s = 303, r = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (!FLAKE) { FLAKE = []; for (i = 0; i < 210; i++) { var d = i < 120 ? 0 : i < 190 ? 1 : 2; FLAKE.push([r() * 700, r() * 400, d, 1.3 + d * 1.5 + r() * 1.2, -(0.5 + d * 0.9 + r() * 0.7), r() * 6.28]); } }
    for (i = 0; i < FLAKE.length * k; i++) {
      var f = FLAKE[i], x = Math.round(((f[0] + n * f[4] + Math.sin(n * 0.11 + f[5]) * (3 + f[2] * 2)) % 700 + 700) % 700 - 30), y = Math.round((f[1] + n * f[3]) % 400 - 20), c = f[2] === 0 ? 6 : f[2] === 1 ? 8 : 10, z = f[2] === 2 ? 2 : 1;
      for (var j = 0; j < z; j++) for (var q = 0; q < z; q++) if (x + q >= 0 && x + q < W && y + j >= 0 && y + j < H) px[(y + j) * W + x + q] = c;
    }
  }
  // 往上飄的火星（代表色）：小、慢、忽明忽暗
  var EMBER = null;
  function ember(px, n, k) {
    var i, s = 911, r = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (!EMBER) { EMBER = []; for (i = 0; i < 64; i++) EMBER.push([r() * 640, r() * 400, 0.9 + r() * 1.8, r() * 6.28, 0.3 + r() * 0.5]); }
    for (i = 0; i < EMBER.length * k; i++) { var f = EMBER[i], y = Math.round(((f[1] - n * f[2]) % 400 + 400) % 400 - 20), x = Math.round(f[0] + Math.sin(n * 0.13 + f[3]) * 7 + n * f[4]) % W; if (y >= 0 && y < H && Math.sin(n * 0.7 + f[3] * 5) > -0.45) px[y * W + x] = y > 230 ? 14 : y > 110 ? 13 : 12; }
  }
  // 光裡慢慢飄的灰塵：只有照得到光的地方看得見
  var DUST = null;
  function dust(px, n, k) {
    var i, s = 77, r = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (!DUST) { DUST = []; for (i = 0; i < 150; i++) DUST.push([r() * 640, r() * 380, 0.12 + r() * 0.3, r() * 6.28]); }
    for (i = 0; i < DUST.length * k; i++) { var f = DUST[i], y = Math.round((f[1] + n * f[2]) % 380 - 10), x = Math.round(f[0] + Math.sin(n * 0.05 + f[3]) * 9 + 640) % W, p = y * W + x; if (y >= 0 && y < H && px[p] >= 3 && px[p] < 9 && Math.sin(n * 0.21 + f[3] * 3) > -0.3) px[p] = Math.min(10, px[p] + 2); }
  }
  // 雨絲：斜斜的短線，落得很快，每一格都在不同的地方。只有照得到光的地方看得見（暗處的雨本來就看不到），不蓋住代表色
  var RAIN = null;
  function rain(px, n, k) {
    var i, j, s = 4242, r = function () { s = (s + 0x6D2B79F5) | 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    if (!RAIN) { RAIN = []; for (i = 0; i < 170; i++) RAIN.push([r() * 700, r() * 430, 6 + Math.floor(r() * 9), 47 + r() * 43]); }
    for (i = 0; i < RAIN.length * k; i++) {
      var f = RAIN[i], y = (f[1] + n * f[3]) % 430 - 30, x = ((f[0] - n * f[3] * 0.15) % 700 + 700) % 700 - 20;
      for (j = 0; j < f[2]; j++) { var X = Math.round(x + j * 0.15), Y = Math.round(y - j), p = Y * W + X, c; if (X < 0 || X >= W || Y < 0 || Y >= H) continue; c = px[p]; if (c >= 1 && c < 10) px[p] = c + (c >= 4 ? 2 : 1); }
    }
  }
  var FX = { snow: snow, ember: ember, dust: dust, rain: rain };
  // 這一段的第 f 格，雪要下多少（淡入、收黑的時候跟著少）
  function snowAt(seg, f, len) { return seg === 'in' ? Math.min(1, (f + 1) / 10) : seg === 'out' ? (f >= len - 3 ? 0 : 1) : 1; }
  var API = { IDS: IDS, SOUND: SOUND, index: index, FX: FX, snowAt: snowAt, W: W, H: H };
  if (!win) return API;

  // ================================================================ 載入與解圖
  var files = {}, stills = {}, reels = {}, order = [], seen = {}, cur = null, slow = false, raf = 0, work = null, wg = null;
  function asset(u) { var A = win.PA && win.PA.asset; return A ? A(u) : u; }      // 帶版本號的網址（public/js/packs.js）
  function get(url) { return win.fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' ' + r.status); return r.arrayBuffer(); }); }
  function parse(buf) {
    var u = new Uint8Array(buf); if (u[0] !== 80 || u[1] !== 65 || u[2] !== 83 || u[3] !== 49) throw new Error('格式不對');
    var n = new DataView(buf).getUint32(4, true), h = JSON.parse(new win.TextDecoder().decode(u.subarray(8, 8 + n))), at = 8 + n; h.at = h.frames.map(function (f) { var q = at; at += f[0] + f[1] + f[2]; return q; }); h.u = u;
    h.pal = new Uint32Array(h.ramp.concat(h.key).map(function (c) { return (255 << 24 | parseInt(c.substr(5, 2), 16) << 16 | parseInt(c.substr(3, 2), 16) << 8 | parseInt(c.substr(1, 2), 16)) >>> 0; })); return h;
  }
  function file(id) { return files[id] || (files[id] = get(asset('art/stage/' + id + '.bin')).then(parse).catch(function (e) { delete files[id]; throw e; })); }
  function still(id) { return stills[id] || (stills[id] = get(asset('art/stage/' + id + '-still.bin')).then(parse).then(function (h) { var o = {}; return decode(h, 0, new Uint8Array(N), new Uint8Array(N)).then(function (a) { o.first = a; return decode(h, 1, new Uint8Array(N), new Uint8Array(N)); }).then(function (b) { o.rest = b; o.pal = h.pal; return o; }); }).catch(function (e) { delete stills[id]; throw e; })); }
  function picture(blob) {
    if (win.createImageBitmap) return win.createImageBitmap(blob);
    return new Promise(function (ok, no) { var im = new win.Image(), u = win.URL.createObjectURL(blob); im.onload = function () { win.URL.revokeObjectURL(u); ok(im); }; im.onerror = no; im.src = u; });
  }
  // 解出來的圖有變的方塊抄進 to（m = 哪些有變，沒有 = 整張）；low 以下當成 0（壓縮的雜訊）
  function copy(im, m, to, low) {
    if (!work) { work = document.createElement('canvas'); work.width = W; work.height = H; wg = work.getContext('2d', { willReadFrequently: true }); }
    wg.drawImage(im, 0, 0); if (im.close) im.close(); var d = wg.getImageData(0, 0, W, H).data, p, x, y, t, v;
    if (!m) for (p = 0; p < N; p++) { v = d[p * 4 + 1]; to[p] = v < low ? 0 : v; }
    else for (t = 0; t < TX * TY; t++) if (m[t >> 3] >> (t & 7) & 1) { var x0 = t % TX * B, y0 = (t / TX | 0) * B; for (y = y0; y < Math.min(H, y0 + B); y++) for (x = x0; x < x0 + B; x++) { v = d[(y * W + x) * 4 + 1]; to[y * W + x] = v < low ? 0 : v; } }
  }
  // 解開第 i 格：L、A 是一直留著的那一份亮度和代表色，只更新有變的方塊
  function decode(h, i, L, A) {
    var f = h.frames[i], at = h.at[i], u = h.u, m = f[0] ? u.subarray(at, at + f[0]) : null, web = h.accent === 'webp', pic = function (from, n) { return picture(new win.Blob([u.subarray(from, from + n)], { type: 'image/webp' })); };
    return pic(at + f[0], f[1]).then(function (im) {
      copy(im, m, L, 0); return web && f[2] ? pic(at + f[0] + f[1], f[2]).then(function (e) { copy(e, m, A, 26); }) : null;
    }).then(function () {
      if (web) return index(L, A, new Uint8Array(N));
      A.fill(0); var q = at + f[0] + f[1], end = q + f[2], pos = 0, num = function () { var v = 0, s = 0, c; do { c = u[q++]; v |= (c & 127) << s; s += 7; } while (c & 128); return v; };
      while (q < end) { pos += num(); var n = num(); while (n--) A[pos++] = u[q++]; }
      return index(L, A, new Uint8Array(N));
    });
  }
  // 一個角色解開的影格。照順序解：登場 → 停留 → 出戰（看過的從停留開始）；一次一格，中間讓開
  // used：登場的影格播過就丟了，要重看得重新解
  function reel(id, h, from) {
    var r = reels[id]; if (r && r.from <= from && (from > 0 || !r.used)) { r.off = false; if (!r.done && !r.busy) pump(r); return r; }
    r = reels[id] = { id: id, h: h, px: [], next: from, from: from, L: new Uint8Array(N), A: new Uint8Array(N), done: false, off: false, busy: false }; order.push(id);
    order = order.filter(function (q, i) { return order.lastIndexOf(q) === i; }); while (order.length > KEEP) { var o = order.shift(); if (reels[o]) { reels[o].off = true; delete reels[o]; } }
    pump(r); return r;
  }
  function pump(r) {
    if (r.off || r.next >= r.h.frames.length) { r.busy = false; r.done = r.next >= r.h.frames.length; return; }
    r.busy = true; decode(r.h, r.next, r.L, r.A).then(function (px) { r.px[r.next++] = px; win.setTimeout(function () { pump(r); }, 6); }, function () { r.busy = false; r.off = true; });
  }

  // ================================================================ 播放
  function mode() {
    var s = win.PA.Settings && win.PA.Settings.data, c = win.navigator && win.navigator.connection;
    return (s && s.pickAnim === 'still') || slow || (c && c.saveData) || (win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'still' : 'full';
  }
  function sound(name, vol) { try { if (win.PA.Audio) win.PA.Audio.play(name, undefined, undefined, undefined, vol); } catch (e) { /* 沒有聲音不影響 */ } }
  function amb(o) { try { if (win.PA.Audio && win.PA.Audio.ambient) win.PA.Audio.ambient(o ? { wind: o.wind || 0, fire: o.fire || 0, crowd: 0, rain: o.rain || 0, room: o.room || 0 } : null); } catch (e) { /* 同上 */ } }
  function paint(c, px, pal, fx, n, k) {
    var g = c.g || (c.g = c.cv.getContext('2d')), im = c.im || (c.im = g.createImageData(W, H)), o = c.o || (c.o = new Uint32Array(im.data.buffer)), q = px, i;
    if (FX[fx] && k > 0) { q = c.tmp || (c.tmp = new Uint8Array(N)); q.set(px); FX[fx](q, n, k); }
    for (i = 0; i < N; i++) o[i] = pal[q[i]]; g.putImageData(im, 0, 0);
  }
  function begin(c, seg, t) { c.seg = seg; c.f = -1; c.t0 = t; }
  function tick(t) {
    raf = 0; var c = cur; if (!c) return; raf = win.requestAnimationFrame(tick);
    if (!c.r || document.hidden) { c.last = t; return; }
    if (c.last && t - c.last > 400) c.t0 += t - c.last - 125; c.last = t;      // 分頁藏起來、主執行緒停了一下：從停的地方接著播
    if (!c.seg) { var n = c.r.next - c.start; if (n < LEAD && !c.r.done) return; begin(c, c.start ? 'stay' : 'in', t); if (c.wait) { win.clearTimeout(c.wait); c.wait = 0; } }
    var s = c.h.seg[c.seg], f = Math.floor((t - c.t0) * c.h.fps / 1000), S = SOUND[c.id];
    if (f <= c.f) return; if (f > c.f + 1) { f = c.f + 1; c.t0 = t - f * 1000 / c.h.fps; }      // 慢了就慢慢播，不跳格
    if (f >= s[1]) {
      if (c.seg === 'in') { seen[c.id] = 1; begin(c, 'stay', t); f = 0; s = c.h.seg.stay; } else if (c.seg === 'stay') { c.t0 += s[1] * 1000 / c.h.fps; c.f = -1; f = 0; } else { finish(c); return; }
    }
    var px = c.r.px[s[0] + f]; if (!px) { if (++c.miss > 40) { slow = true; rest(c); } return; }      // 解不及：停在這一格等；等太久就改成靜止圖
    c.miss = 0; c.f = f; c.n++; paint(c, px, c.h.pal, c.h.fx, c.n, snowAt(c.seg, f, s[1])); if (c.seg === 'in') { c.r.px[s[0] + f] = null; c.r.used = true; }
    if (S && S[c.seg]) S[c.seg].forEach(function (q) { if (q[0] === f) sound(q[1], q[2]); });
  }
  function rest(c) { c.r = null; c.stopped = true; still(c.id).then(function (o) { if (cur === c) paint(c, o.rest, o.pal, '', 0, 0); }, function () { if (cur === c && c.fail) c.fail(); }); }
  function finish(c) { var f = c.after; c.after = null; c.r = null; c.stopped = true; if (f) f(); }

  API.has = function (id) { return IDS.indexOf(id) >= 0 && !!win.fetch; };
  API.mode = mode;
  API.preload = function () { IDS.forEach(function (id) { if (API.has(id)) still(id).catch(function () { /* 等選到的時候再試 */ }); }); };
  API.show = function (cv, id, fail) {
    if (cur && cur.id === id && !cur.stopped && mode() === 'full') return;
    API.stop(true); var c = cur = { cv: cv, id: id, fail: fail, seg: '', f: -1, n: 0, miss: 0, r: null, start: 0 }, full = mode() === 'full';
    c.wait2 = win.setTimeout(function () { c.wait2 = 0; amb(SOUND[id] && SOUND[id].amb); if (full) load(c); }, SETTLE); if (!full) { rest(c); return; }
    // 先給一張靜止的：沒看過的是登場的第一個畫面，看過的是停留的第一格
    still(id).then(function (o) { if (cur === c && !c.seg) paint(c, seen[id] ? o.rest : o.first, o.pal, '', 0, 0); }, function () { /* 等整段的 */ });
    c.wait = win.setTimeout(function () { if (cur === c && !c.seg) { seen[id] = 1; still(id).then(function (o) { if (cur === c && !c.seg) paint(c, o.rest, o.pal, '', 0, 0); }, function () { /* 沒有就算了 */ }); if (c.h) { c.start = c.h.seg.stay[0]; c.r = reel(id, c.h, c.start); } } }, 2500);      // 網路太慢：直接看停留的樣子
    if (!raf) raf = win.requestAnimationFrame(tick);
  };
  function load(c) { file(c.id).then(function (h) { if (cur !== c) return; c.h = h; c.start = seen[c.id] ? h.seg.stay[0] : 0; c.r = reel(c.id, h, c.start); }, function () { if (cur === c && c.fail) c.fail(); }); }
  API.stop = function (quiet) { if (cur) { if (cur.wait) win.clearTimeout(cur.wait); if (cur.wait2) win.clearTimeout(cur.wait2); if (cur.r && reels[cur.id] && !reels[cur.id].done) { reels[cur.id].off = true; delete reels[cur.id]; } } cur = null; if (raf) { win.cancelAnimationFrame(raf); raf = 0; } if (!quiet) amb(null); };
  // 出戰：從停留切到出戰那一段，播完叫 done。沒有在播、還沒解好：馬上叫
  API.exit = function (done) {
    var c = cur, s = c && c.h && c.h.seg.out; if (!c || !c.r || !c.r.done || mode() !== 'full') { done(); return false; }
    c.after = done; begin(c, 'out', win.performance.now()); c.last = 0; if (!raf) raf = win.requestAnimationFrame(tick); return !!s;
  };
  API.skip = function () { if (cur && cur.after) finish(cur); };
  // 重新進選角畫面：再看一次登場；上次跟不上的也再試一次
  API.forget = function () { seen = {}; slow = false; };
  API.debug = function () { return cur ? { id: cur.id, seg: cur.seg, f: cur.f, n: cur.n, ready: cur.r ? cur.r.next : 0, done: !!(cur.r && cur.r.done), slow: slow, mode: mode() } : { id: '', slow: slow, mode: mode() }; };
  return API;
});
