/*
 * PIXEL ARENA - 賭場裡的人（V0.56 第 4 批，PA.CasinoFolk）：客人、荷官、酒保、警衛…和賽馬的像素圖
 *
 * 俯視（從正上方看，和其他角色一樣）、44×44 的格子、8 個方向、程式產生、沒有外部圖片。
 * 身體拆成橢圓球和管子，擺好姿勢、轉到那個方向，再從正上方看：高的蓋住低的，照光的方向分四階，最後描邊、加上腳下的影子。
 * 動作是一格一格不同的圖（FRAMES），不是把一張圖拿來移動或縮放。
 *
 * 只算像素、不碰 canvas，瀏覽器和 Node 都能載入：
 *   frame(扮相 id, 第幾格, 方向 0～7, 環境光 [r, g, b]) → { w, h, d（RGBA） }       人站的位置 = 格子正中間
 *   at(動作, 第幾拍) → 第幾格；ANIM[動作] = { at, n, sec 一格幾秒, order }
 *   horse(第幾匹, 第幾格 0～3, 方向 0～15, 有沒有在跑) → { w, h, d }                  64×64
 *   LOOKS = 所有扮相；誰站在哪裡、什麼時候做什麼在 casinocrowd.js
 *
 * 座標：f 往前、r 往右、u 往上（單位 = 像素）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.CasinoFolk = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var CELL = 44, INK = [16, 12, 22], LX = -0.5, LY = -0.45, LZ = 0.74, TAU = Math.PI * 2;

  // ================================================================== 動作
  var ANIM = {}, FRAMES = [];
  function anim(name, n, sec, order) { ANIM[name] = { at: FRAMES.length, n: n, sec: sec, order: order || null }; for (var i = 0; i < n; i++) FRAMES.push([name, i]); }
  anim('stand', 2, 0.9); anim('walk', 4, 0.15); anim('sit', 2, 1.1);
  anim('play', 3, 0.28, [0, 0, 0, 1, 2, 2, 0, 0, 0, 0, 0]);                       // 站在老虎機前面：伸手、拉下來
  anim('bet', 3, 0.32, [0, 0, 0, 0, 1, 2, 2, 0, 0, 0, 0, 0, 0]);                  // 往桌上推籌碼
  anim('talk', 3, 0.4, [0, 1, 1, 2, 1, 0, 0, 2, 0]);                              // 比手畫腳
  anim('sittalk', 3, 0.42, [0, 1, 0, 2, 2, 0, 0, 1]);
  anim('drink', 2, 0.7, [0, 0, 0, 1, 1, 0, 0, 0, 0]); anim('sitdrink', 2, 0.7, [0, 0, 1, 1, 0, 0, 0, 0]);
  anim('cheer', 2, 0.22); anim('clap', 2, 0.16);
  anim('deal', 4, 0.26, [0, 1, 2, 3, 0, 0, 0, 0, 1, 2, 1, 2, 3, 3, 0, 0]);        // 發牌、收牌
  anim('work', 3, 0.3, [0, 1, 2, 1]);                                             // 搖酒、切菜、寫字：兩隻手在身體前面忙
  anim('tray', 4, 0.17); anim('traystand', 1, 1);                                 // 端盤子走、端盤子站著
  anim('keys', 4, 0.19, [0, 2, 1, 3, 0, 1, 3, 2, 1, 2]);                          // 彈琴
  anim('umwalk', 4, 0.17); anim('umstand', 2, 1);                                 // 撐傘
  anim('run', 4, 0.1); anim('seize', 2, 0.18); anim('panic', 2, 0.12);            // 警衛跑、伸手抓；嚇得抱頭
  anim('bow', 2, 0.6); anim('point', 2, 0.5, [0, 0, 1, 1, 1, 0]);                                      // 舉手喊價、指著一邊
  function at(name, k) { var a = ANIM[name] || ANIM.stand, L = a.order ? a.order.length : a.n; k = ((k % L) + L) % L; return a.at + (a.order ? a.order[k] : k); }

  // ================================================================== 小工具
  function hx(s) { var v = parseInt(s.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function mul(a, k) { return [Math.min(255, a[0] * k | 0), Math.min(255, a[1] * k | 0), Math.min(255, a[2] * k | 0)]; }
  function mix(a, b, k) { return [a[0] + (b[0] - a[0]) * k | 0, a[1] + (b[1] - a[1]) * k | 0, a[2] + (b[2] - a[2]) * k | 0]; }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263 + 974711) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  // 一個主色 → [暗, 中, 亮, 反光]；很暗的顏色反光要多一點，不然整個人糊成一塊
  function tones(c, hi) { if (typeof c === 'string') c = hx(c); var l = (c[0] + c[1] + c[2]) / 765; return [mix(mul(c, 0.46), [22, 16, 42], 0.24), mul(c, 0.74), c.slice(), mix(c, [255, 246, 226], hi === undefined ? 0.2 + (l < 0.25 ? 0.12 : 0) : hi)]; }
  function flat(c) { if (typeof c === 'string') c = hx(c); return [c, c, c, c]; }

  // ================================================================== 一格的畫布：顏色、高度、哪一節
  function Frame(size, th) { var n = size * size; this.w = size; this.o = size / 2; this.cs = Math.cos(th); this.sn = Math.sin(th); this.z = new Float32Array(n).fill(-1e9); this.c = new Uint8Array(n * 3); this.p = new Uint8Array(n); }
  // 橢圓球：中心 C、三個方向的半徑 R。mat = 四階顏色，或 (f, r, 朝上多少 0～1) → 四階顏色 / null
  Frame.prototype.ball = function (C, R, mat, pid) {
    var cs = this.cs, sn = this.sn, W = this.w, X = this.o + C[0] * cs - C[1] * sn, Y = this.o + C[0] * sn + C[1] * cs, m = Math.max(R[0], R[1]) + 1, x0 = Math.max(0, Math.floor(X - m)), x1 = Math.min(W - 1, Math.ceil(X + m)), y0 = Math.max(0, Math.floor(Y - m)), y1 = Math.min(W - 1, Math.ceil(Y + m)), x, y, dx, dy, a, b, q, s, u, i, c, nf, nr, nu, l, fn = typeof mat === 'function';
    for (y = y0; y <= y1; y++) for (x = x0; x <= x1; x++) {
      dx = x + 0.5 - X; dy = y + 0.5 - Y; a = (dx * cs + dy * sn) / R[0]; b = (dy * cs - dx * sn) / R[1]; q = 1 - a * a - b * b; if (q < 0) continue;
      s = Math.sqrt(q); u = C[2] + R[2] * s; i = y * W + x; if (u <= this.z[i]) continue; c = fn ? mat(a * R[0], b * R[1], s) : mat; if (!c) continue;
      nf = a / R[0]; nr = b / R[1]; nu = s / R[2]; l = 1 / Math.sqrt(nf * nf + nr * nr + nu * nu); nf *= l; nr *= l; nu *= l; l = (nf * cs - nr * sn) * LX + (nf * sn + nr * cs) * LY + nu * LZ; c = c[l > 0.9 ? 3 : l > 0.55 ? 2 : l > 0.16 ? 1 : 0];
      this.z[i] = u; this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pid;
    }
  };
  Frame.prototype.tube = function (A, B, ra, rb, mat, pid) { var d = Math.sqrt((A[0] - B[0]) * (A[0] - B[0]) + (A[1] - B[1]) * (A[1] - B[1]) + (A[2] - B[2]) * (A[2] - B[2])), n = Math.max(1, Math.ceil(d / 0.9)), i, k, r; for (i = 0; i <= n; i++) { k = i / n; r = ra + (rb - ra) * k; this.ball([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k], [r, r, r], mat, pid); } };
  // 平的圓盤（帽簷、盤子、傘）
  Frame.prototype.disc = function (C, R, mat, pid) { this.ball(C, [R[0], R[1], 0.6], mat, pid); };
  Frame.prototype.dot = function (P, c, pid, up) { var x = Math.floor(this.o + P[0] * this.cs - P[1] * this.sn), y = Math.floor(this.o + P[0] * this.sn + P[1] * this.cs), i = y * this.w + x; if (x < 0 || y < 0 || x >= this.w || y >= this.w || P[2] + (up || 2) < this.z[i]) return; this.z[i] = P[2] + (up || 2); this.c[i * 3] = c[0]; this.c[i * 3 + 1] = c[1]; this.c[i * 3 + 2] = c[2]; this.p[i] = pid || 90; };
  Frame.prototype.line = function (A, B, c, pid, up) { var n = Math.ceil(Math.max(Math.abs(A[0] - B[0]), Math.abs(A[1] - B[1]), Math.abs(A[2] - B[2])) * 1.6) || 1, i, k; for (i = 0; i <= n; i++) { k = i / n; this.dot([A[0] + (B[0] - A[0]) * k, A[1] + (B[1] - A[1]) * k, A[2] + (B[2] - A[2]) * k], c, pid, up); } };
  // 描邊、內框（不同節而且落差夠大的地方壓暗）、腳下的影子、環境光
  Frame.prototype.finish = function (amb, sx, sy) {
    var W = this.w, z = this.z, p = this.p, d = new Uint8ClampedArray(W * W * 4), x, y, i, j, k, c, o, A = amb || [1, 1, 1], N = [1, -1, W, -W], glow = this.glow;
    function lit(v, q) { return v * (1 - 0.62 + 0.62 * Math.min(1.15, A[q] * 1.16)); }
    for (y = 0; y < W; y++) for (x = 0; x < W; x++) {
      i = y * W + x; o = i * 4;
      if (z[i] > -1e8) {
        c = 1; for (k = 0; k < 4; k++) { j = i + N[k]; if ((k < 2 && Math.floor(j / W) !== y) || j < 0 || j >= W * W || z[j] < -1e8) continue; if (p[j] !== p[i] && z[j] - z[i] > 2.4) { c = 0.56; break; } }
        if (glow && glow[p[i]]) { d[o] = this.c[i * 3]; d[o + 1] = this.c[i * 3 + 1]; d[o + 2] = this.c[i * 3 + 2]; } else { d[o] = lit(this.c[i * 3] * c, 0); d[o + 1] = lit(this.c[i * 3 + 1] * c, 1); d[o + 2] = lit(this.c[i * 3 + 2] * c, 2); } d[o + 3] = 255;
      } else {
        var edge = false; for (k = 0; k < 4 && !edge; k++) { j = i + N[k]; if ((k < 2 && Math.floor(j / W) !== y) || j < 0 || j >= W * W) continue; if (z[j] > -1e8) edge = true; }
        if (edge) { d[o] = INK[0]; d[o + 1] = INK[1]; d[o + 2] = INK[2]; d[o + 3] = 255; }
        else if (x >= sx && y >= sy) { j = (y - sy) * W + x - sx; if (z[j] > -1e8 || (x > sx && z[j - 1] > -1e8) || (y > sy && z[j - W] > -1e8)) { d[o] = 8; d[o + 1] = 5; d[o + 2] = 14; d[o + 3] = 96; } }
      }
    }
    return { w: W, h: W, d: d };
  };

  // ================================================================== 扮相
  var SKIN = ['#f0c8a4', '#dba67c', '#b87d54', '#8a5636', '#f6d8bc'], HAIR = ['#2a1d18', '#5a3620', '#8a5a2c', '#c79a4a', '#8d8f98', '#d9d6cf', '#7a2a1c', '#16141c'];
  var LOOKS = {};
  function L(id, o) { o.id = id; o.n = Object.keys(LOOKS).length; LOOKS[id] = o; }
  // 客人：男
  L('tux', { coat: '#34374e', shirt: '#f4efe4', bow: '#b8242f', hair: 0, skin: 0, style: 'slick', pocket: '#e8d9b0' });
  L('navy', { coat: '#2f4a7a', shirt: '#e8ecf4', tie: '#c9a13c', hair: 1, skin: 1, style: 'part', pocket: '#e8d9b0' });
  L('wine', { coat: '#7a2338', shirt: '#f4efe4', bow: '#1c1620', hair: 4, skin: 0, style: 'part', lapel: '#2a1420' });
  L('ivory', { coat: '#e6dcc6', shirt: '#fffaf0', bow: '#1c1620', hair: 7, skin: 2, style: 'slick', pants: '#22222c', pocket: '#b8242f' });
  L('tweed', { coat: '#8a6a42', shirt: '#e6dcc0', tie: '#5a2a1c', hair: 2, skin: 0, hat: 'fedora', hatc: '#5d452c' });
  L('tophat', { coat: '#33283f', shirt: '#f4efe4', bow: '#e0b84a', hair: 5, skin: 4, hat: 'top', hatc: '#2b2436', band: '#b8242f', cane: 1 });
  L('green', { coat: '#2f6a52', shirt: '#efe8d6', tie: '#1c2a24', hair: 6, skin: 0, style: 'curl' });
  L('bald', { coat: '#4a4f5e', shirt: '#dfe4ec', tie: '#8f2a34', hair: 1, skin: 1, style: 'bald', wide: 1.16 });
  L('mustard', { coat: '#c08a2c', shirt: '#2a2430', tie: '#e8d9b0', hair: 7, skin: 3, style: 'afro' });
  L('smoke', { coat: '#5c5470', shirt: '#d6d0e0', tie: '#2a2438', hair: 4, skin: 1, hat: 'fedora', hatc: '#3f3950', cigar: 1 });
  // 客人：女
  L('red', { f: 1, gown: '#c4243c', trim: '#ff7a86', hair: 0, skin: 0, style: 'bun', gem: '#ffe08a' });
  L('emerald', { f: 1, gown: '#1f8a62', trim: '#7fe0b0', hair: 6, skin: 4, style: 'long', gem: '#ffe08a' });
  L('goldie', { f: 1, gown: '#d9a53a', trim: '#fff0b8', hair: 1, skin: 2, style: 'bob', gem: '#ffffff' });
  L('violet', { f: 1, gown: '#7a45b8', trim: '#d0a8f4', hair: 3, skin: 0, style: 'curls', gem: '#8df1ff' });
  L('midnight', { f: 1, gown: '#2c3a7c', trim: '#8fa6f0', hair: 5, skin: 1, style: 'bun', fur: '#d9d6cf', gem: '#8df1ff' });
  L('pearl', { f: 1, gown: '#e9dfe6', trim: '#ffffff', hair: 7, skin: 3, style: 'bun', gem: '#ffd34d' });
  L('coral', { f: 1, gown: '#e8754a', trim: '#ffd0a8', hair: 2, skin: 0, style: 'long', gem: '#ffffff' });
  L('plume', { f: 1, gown: '#3a2f42', trim: '#e0b84a', hair: 7, skin: 4, hat: 'wide', hatc: '#2f2638', feather: '#c4243c', fur: '#4a3c52' });
  L('teal', { f: 1, gown: '#2a8a9a', trim: '#a8f0f4', hair: 3, skin: 1, style: 'bob', gem: '#ffe08a' });
  // 外場：大衣、傘
  L('coatA', { coat: '#59637a', shirt: '#c9b48a', hair: 1, skin: 1, hat: 'fedora', hatc: '#3a4152', long: 1, umb: '#2f3a52' });
  L('coatB', { f: 1, gown: '#8a3340', trim: '#e0b84a', hair: 2, skin: 0, style: 'long', fur: '#8a6a52', umb: '#b8303c' });
  L('coatC', { coat: '#6b5136', shirt: '#dcd0b4', hair: 4, skin: 0, style: 'part', long: 1, umb: '#4a6a4e' });
  L('coatD', { f: 1, gown: '#465a8a', trim: '#b8c8f0', hair: 7, skin: 2, style: 'bun', umb: '#d0a03a' });
  // V0.58：新區域的人
  L('oldgown', { coat: '#3f2a4e', shirt: '#e8dcc4', bow: '#c9a05a', hair: 5, skin: 0, hat: 'top', hatc: '#2a1c36', band: '#c9a05a', tails: 1, pocket: '#c9a05a', cane: 1 });
  L('tailor', { coat: '#c9b8a0', vest: '#5a3a5e', shirt: '#ffffff', tie: '#d8ad4b', hair: 5, skin: 0, style: 'part', apron: '#e8dcc4', sleeve: '#f0ebe0' });
  L('doctor', { coat: '#eef4f4', shirt: '#b8d4d8', tie: '#3b6a88', hair: 4, skin: 1, style: 'slick', long: 1, glove: '#dcecec' });
  L('promoter', { coat: '#7a2a24', vest: '#2a1f2e', shirt: '#f0ebe0', bow: '#e0b84a', hair: 1, skin: 2, hat: 'fedora', hatc: '#4a1c18', cigar: 1, wide: 1.16 });
  L('champion', { coat: '#8a3b30', vest: '#d8ad4b', shirt: '#c79b78', hair: 0, skin: 3, style: 'bald', wide: 1.34, glove: '#c4242f' });
  L('drifter', { coat: '#5b5040', shirt: '#8a7f6a', tie: '#3a2f28', hair: 4, skin: 0, style: 'curl', beard: 1, long: 1 });
  L('watchman', { coat: '#4a4436', shirt: '#8a7f6a', hair: 4, skin: 1, hat: 'flat', hatc: '#3a3428', long: 1, beard: 1 });
  L('blank1', { coat: '#2f2a26', shirt: '#8f8676', bow: '#1c1814', hair: 0, skin: 4, hat: 'top', hatc: '#221e1a', band: '#5a4a34', tails: 1 });
  L('blank2', { f: 1, gown: '#4a3a34', trim: '#8f7a5c', hair: 0, skin: 4, hat: 'wide', hatc: '#2c2420', feather: '#6b5a48' });
  L('blank3', { coat: '#3f372e', shirt: '#8f8676', tie: '#1c1814', hair: 0, skin: 4, hat: 'fedora', hatc: '#2c2620' });
  // 工作人員
  L('dealer', { coat: '#f0ebe0', vest: '#2a1f2e', bow: '#c4243c', hair: 0, skin: 0, style: 'slick', pants: '#22202a', visor: '#2f8a5c', sleeve: '#f0ebe0' });
  L('dealerF', { coat: '#f0ebe0', vest: '#7a2338', bow: '#1c1620', hair: 1, skin: 1, style: 'bun', pants: '#22202a', sleeve: '#f0ebe0' });
  L('waiter', { coat: '#24222c', vest: '#f0ebe0', shirt: '#ffffff', bow: '#1c1620', hair: 7, skin: 1, style: 'slick', apron: '#f4f0e6', glove: '#ffffff' });
  L('waitress', { coat: '#f0ebe0', vest: '#24222c', bow: '#c4243c', hair: 6, skin: 0, style: 'bun', apron: '#f4f0e6', pants: '#24222c' });
  L('barman', { coat: '#e8e0cc', vest: '#5a2a22', bow: '#1c1620', hair: 4, skin: 1, style: 'slick', apron: '#3a2c28', beard: 1, wide: 1.08 });
  L('chef', { coat: '#f4f2ec', shirt: '#ffffff', tie: '#c4243c', hair: 1, skin: 0, hat: 'toque', hatc: '#ffffff', apron: '#ffffff', wide: 1.14 });
  L('pianist', { coat: '#1f1d29', shirt: '#ffffff', bow: '#ffffff', hair: 5, skin: 3, style: 'curl', tails: 1 });
  L('guard', { coat: '#2c3352', shirt: '#c9d2ea', tie: '#141626', hair: 0, skin: 1, hat: 'cap', hatc: '#252b47', band: '#e0b84a', wide: 1.18, badge: 1, glove: '#e8e8f0' });
  L('warden', { coat: '#3a1f28', shirt: '#e8dcc4', tie: '#141018', hair: 4, skin: 1, hat: 'cap', hatc: '#331a22', band: '#e0b84a', wide: 1.26, badge: 1, epaulet: 1, beard: 1, glove: '#1c1820', long: 1 });
  L('monitor', { coat: '#3f5560', shirt: '#b8d4d8', hair: 1, skin: 4, style: 'part', phones: 1 });
  L('clerk', { f: 1, gown: '#5a3a7a', trim: '#e0b84a', hair: 2, skin: 0, style: 'bun', jacket: '#4a2f68', badge: 1 });
  L('coatroom', { f: 1, gown: '#5a4a6a', trim: '#e8dcc4', hair: 5, skin: 0, style: 'bun', jacket: '#7a5a48', apron: '#efe6d2' });      // 衣帽間的老太太
  L('cleaner', { coat: '#5f7f86', vest: '#466068', shirt: '#dfe8e6', hair: 4, skin: 2, hat: 'flat', hatc: '#3f565c', apron: '#c9d6d2' });
  L('manager', { coat: '#23262f', vest: '#7a1f2a', shirt: '#ffffff', tie: '#e0b84a', hair: 7, skin: 4, style: 'slick', pocket: '#e0b84a', wide: 1.1, chain: 1, cigar: 1 });
  L('host', { coat: '#1f1d29', vest: '#c9b48a', shirt: '#ffffff', bow: '#1c1620', hair: 7, skin: 0, style: 'slick', tails: 1, glove: '#ffffff' });
  L('auctioneer', { coat: '#4a2f7a', vest: '#e0b84a', shirt: '#ffffff', bow: '#1c1620', hair: 5, skin: 4, style: 'curl', tails: 1, wide: 1.06 });
  L('bookie', { coat: '#e8dcc0', vest: '#8f2a34', shirt: '#ffffff', tie: '#2a2430', hair: 2, skin: 0, visor: '#c4243c', style: 'part', sleeve: '#e8dcc0' });
  L('groom', { coat: '#8a7250', vest: '#4a6a3e', shirt: '#dcd0b4', hair: 1, skin: 2, hat: 'flat', hatc: '#6b5a3e' });
  L('coachman', { coat: '#2f3a34', shirt: '#dcd0b4', tie: '#7a2a24', hair: 4, skin: 1, hat: 'top', hatc: '#262e2a', band: '#8a6a42', long: 1, whip: 1 });
  L('shark', { coat: '#3f3228', shirt: '#7a1f2a', hair: 7, skin: 2, hat: 'fedora', hatc: '#1f1a1c', band: '#7a1f2a', fur: '#7a6248', wide: 1.3, chain: 1, cigar: 1, long: 1 });
  L('broker', { coat: '#6a5a40', shirt: '#2a2630', hair: 7, skin: 0, hat: 'fedora', hatc: '#54462f', band: '#1c1820', long: 1, collar: 1 });
  L('banker', { coat: '#1b1a2c', vest: '#3f2f6a', shirt: '#e8e4f0', bow: '#e0b84a', hair: 5, skin: 4, style: 'slick', tails: 1, glove: '#ffffff', wide: 1.08 });
  L('goddess', { f: 1, gown: '#ffd6ea', trim: '#ffffff', hairc: '#ff9acb', skin: 4, style: 'flow', gem: '#ffe08a', crown: '#ffe08a', big: 1.12 });

  // V0.59：樓上的工作人員和客人
  L('dj', { coat: '#2a1a4a', shirt: '#ff58d0', hair: 7, skin: 1, style: 'afro', phones: 1, chain: 1 });
  L('lifeguard', { coat: '#d64a4e', shirt: '#ffffff', pants: '#d64a4e', hair: 2, skin: 2, style: 'part', visor: '#ffffff', sleeve: '#e8c4a0' });
  L('oldman', { coat: '#4a5a5e', shirt: '#a89a7a', hair: 4, skin: 1, hat: 'flat', hatc: '#3a4648', beard: 1, long: 1 });
  L('librarian', { f: 1, gown: '#3a4a3a', trim: '#d8c89a', hair: 5, skin: 0, style: 'bun', jacket: '#5a6a4a' });
  L('patissier', { f: 1, gown: '#ffd0dc', trim: '#ffffff', hair: 2, skin: 0, style: 'bun', jacket: '#ffffff', apron: '#ffe6ee' });
  L('okami', { f: 1, gown: '#2f5a6a', trim: '#f0e0b0', hair: 7, skin: 0, style: 'bun', jacket: '#3f7a8a' });
  L('robe', { coat: '#f0ece0', shirt: '#e8c4a0', pants: '#e8c4a0', hair: 3, skin: 1, style: 'slick', long: 1 });

  function dress(L0) {                                       // 扮相 → 每一種料子的四階顏色（算一次留著）
    if (L0.m) return L0.m; var c = hx(L0.f ? L0.gown : L0.coat), m = L0.m = {};
    m.coat = tones(c); m.coatD = tones(mul(c, 0.78)); m.skin = tones(SKIN[L0.skin || 0], 0.14); m.hair = tones(L0.hairc || HAIR[L0.hair || 0], 0.26); m.shirt = tones(L0.shirt || '#efe8d6', 0.3); m.pants = tones(L0.pants || mix(mul(c, 0.55), [30, 28, 38], 0.4)); m.shoe = tones(L0.f ? L0.trim : '#241c20', 0.3); m.vest = L0.vest ? tones(L0.vest) : null;
    m.hat = tones(L0.hatc || '#2a2430'); m.band = tones(L0.band || '#c9a13c'); m.glove = L0.glove ? tones(L0.glove, 0.3) : null; m.trim = tones(L0.trim || '#e0b84a', 0.35); m.fur = L0.fur ? tones(L0.fur, 0.3) : null; m.apron = L0.apron ? tones(L0.apron, 0.3) : null; m.umb = tones(L0.umb || '#2f3a52', 0.24); m.umbD = tones(mul(hx(L0.umb || '#2f3a52'), 0.8), 0.2); m.gold = tones('#e0b84a', 0.5); m.jacket = L0.jacket ? tones(L0.jacket) : null; m.sleeve = L0.sleeve ? tones(L0.sleeve, 0.3) : null; return m;
  }

  // ================================================================== 頭
  function head(F, D, M, H, big) {
    var R = 4.5 * (big || 1), s = D.style, i, a;
    F.ball(H, [R, R * 0.95, R], function (f, r) { if (s === 'bald') return f < -2.6 ? M.hair : M.skin; return f > R * 0.34 + (Math.abs(r) > R * 0.62 ? 0.8 : 0) ? M.skin : M.hair; }, 30);
    F.dot([H[0] + R * 0.98, H[1], H[2] - 0.6], M.skin[1], 30, 5);                                                                     // 鼻尖
    if (s !== 'long' && s !== 'flow' && s !== 'curls') { F.ball([H[0] + 0.2, H[1] - R * 0.98, H[2] - 1], [1.1, 0.9, 1.2], M.skin, 30); F.ball([H[0] + 0.2, H[1] + R * 0.98, H[2] - 1], [1.1, 0.9, 1.2], M.skin, 30); }
    if (D.beard) F.ball([H[0] + R * 0.72, H[1], H[2] - 2], [2, 2.6, 2.4], M.hair, 31);
    if (s === 'slick') { F.line([H[0] - 3.4, H[1] - 1.4, H[2] + 3.6], [H[0] + 1, H[1] - 1.8, H[2] + 4], M.hair[3], 30, 1.5); F.line([H[0] - 3.4, H[1] + 1.4, H[2] + 3.6], [H[0] + 1, H[1] + 1.6, H[2] + 4], M.hair[1], 30, 1.5); }
    if (s === 'part') F.line([H[0] - 2.6, H[1] - 1.4, H[2] + 4], [H[0] + 1.4, H[1] - 1.6, H[2] + 4], M.skin[1], 30, 1.5);
    if (s === 'curl' || s === 'curls' || s === 'afro') for (i = 0; i < 9; i++) { a = i / 9 * TAU; if (Math.cos(a) > 0.72 && s !== 'afro') continue; F.ball([H[0] - 0.8 + Math.cos(a) * R * 0.86, H[1] + Math.sin(a) * R * 0.98, H[2] + 0.6 - (s === 'curls' ? 2 : 0)], [2.1, 2.1, 2.2], M.hair, 32 + (i & 1)); }
    if (s === 'afro') F.ball([H[0] - 0.9, H[1], H[2] + 1], [R + 0.7, R + 1.1, R], function (f, r) { return f > R * 0.5 ? null : M.hair; }, 32);
    if (s === 'bun') { F.ball([H[0] - R * 1.02, H[1], H[2] + 0.4], [2.7, 2.7, 2.6], M.hair, 33); F.dot([H[0] - R * 0.62, H[1], H[2] + 3.4], M.trim[2], 33, 2); }
    if (s === 'bob') F.ball([H[0] - 0.9, H[1], H[2] - 1], [R + 0.2, R + 1.3, R - 0.4], function (f) { return f > 2.2 ? null : M.hair; }, 32);
    if (s === 'long') { F.ball([H[0] - R * 0.9, H[1], H[2] - 4], [4.4, R + 0.9, 5], function (f, r) { return Math.abs(Math.sin(r * 1.7)) < 0.28 ? [M.hair[0], M.hair[0], M.hair[1], M.hair[2]] : M.hair; }, 32); }
    if (s === 'flow') F.ball([H[0] - 5, H[1], H[2] - 5], [6.6, 5.8, 6], function (f, r) { return Math.abs(Math.sin(r * 1.35 + f * 0.25)) < 0.3 ? [M.hair[0], M.hair[1], M.hair[1], M.hair[2]] : M.hair; }, 32);
    if (D.crown) for (i = 0; i < 7; i++) { a = i / 7 * TAU; F.dot([H[0] + Math.cos(a) * 3.4, H[1] + Math.sin(a) * 3.4, H[2] + 3.6], i & 1 ? [255, 255, 255] : M.gold[3], 40, 4); }
    // 帽子
    if (D.hat === 'top') { F.disc([H[0], H[1], H[2] + 2.4], [7, 6.6], M.hat, 34); F.ball([H[0], H[1], H[2] + 7], [4.6, 4.5, 2.4], function (f, r) { return f * f + r * r > 15.6 ? M.band : M.hat; }, 35); }
    if (D.hat === 'fedora') { F.disc([H[0] + 0.3, H[1], H[2] + 2], [7.4, 6.8], M.hat, 34); F.ball([H[0] - 0.2, H[1], H[2] + 4.4], [4.9, 4.3, 3.2], function (f, r) { return f * f * 0.8 + r * r > 15.4 ? M.band : Math.abs(r) < 0.7 && f > -2 ? [M.hat[0], M.hat[0], M.hat[1], M.hat[1]] : M.hat; }, 35); }
    if (D.hat === 'wide') { F.disc([H[0], H[1], H[2] + 2.4], [9.6, 9.4], function (f, r) { return f * f + r * r > 76 ? M.trim : M.hat; }, 34); F.ball([H[0], H[1], H[2] + 3.6], [4.6, 4.6, 3], M.hat, 35); if (D.feather) { var fe = tones(D.feather); F.tube([H[0] + 2, H[1] + 3.6, H[2] + 6], [H[0] - 7, H[1] + 6.4, H[2] + 6.6], 1.3, 2, fe, 36); } }
    if (D.hat === 'cap') { F.disc([H[0] + 2.6, H[1], H[2] + 2.6], [5.4, 4.6], flat('#15131c'), 34); F.ball([H[0] - 0.4, H[1], H[2] + 3], [5.3, 5.3, 3], function (f) { return f > 3.6 ? M.band : M.hat; }, 35); F.dot([H[0] + 3.4, H[1], H[2] + 5.2], M.gold[3], 36, 4); F.dot([H[0] + 2.6, H[1], H[2] + 5.4], M.gold[2], 36, 4); }
    if (D.hat === 'flat') { F.ball([H[0] + 0.5, H[1], H[2] + 2.4], [5.6, 5, 2.6], M.hat, 35); F.dot([H[0], H[1], H[2] + 5], M.hat[0], 35, 3); }
    if (D.hat === 'toque') { F.ball([H[0], H[1], H[2] + 2], [4.7, 4.7, 2], M.hat, 34); for (i = 0; i < 6; i++) { a = i / 6 * TAU; F.ball([H[0] + Math.cos(a) * 2.9, H[1] + Math.sin(a) * 2.9, H[2] + 6], [2.9, 2.9, 2.4], M.hat, 35 + (i & 1)); } }
    if (D.visor) { var vs = tones(D.visor, 0.35); F.ball([H[0] + 2.2, H[1], H[2] + 1.4], [4.8, 4.9, 1.6], function (f) { return f > 0.4 ? vs : null; }, 34); F.line([H[0] + 1.8, H[1] - 4.4, H[2] + 2], [H[0] + 1.8, H[1] + 4.4, H[2] + 2], vs[0], 34, 3); }
    if (D.phones) { F.line([H[0], H[1] - 4.6, H[2] + 2], [H[0], H[1] + 4.6, H[2] + 2], [30, 34, 42], 36, 4); for (i = -1; i < 2; i += 2) F.ball([H[0], H[1] + i * 5, H[2] - 0.4], [2.2, 1.5, 2.2], tones('#39434f'), 36); }
    if (D.cigar) { F.line([H[0] + 4.4, H[1] + 1.4, H[2] - 1], [H[0] + 7.4, H[1] + 2.2, H[2] - 1], [120, 78, 44], 37, 6); F.dot([H[0] + 7.8, H[1] + 2.4, H[2] - 1], [255, 130, 60], 38, 7); }
  }

  // ================================================================== 身體。Z：lean 往前、twist 扭腰、foot 兩隻腳往前多少、arm 兩隻手的位置、low 坐低多少
  function person(F, D, Z) {
    var M = dress(D), w = (D.wide || 1) * (D.f ? 0.84 : 1), b = Z.breath ? 1.03 : 1, low = Z.low || 0, tw = Z.twist || 0, ct = Math.cos(tw), st = Math.sin(tw), ln = Z.lean || 0, i, s, a, H = [ln + 1.2 + (Z.nod || 0), Z.turn || 0, 33 - low];
    function up(p) { return [ln + p[0] * ct - p[1] * st, p[0] * st + p[1] * ct, p[2] - low]; }
    // 腿和鞋子；坐著的時候大腿往前
    for (i = 0; i < 2; i++) { s = i ? 1 : -1; var ff = Z.foot ? Z.foot[i] : 0; if (Z.sit) { F.tube([0, s * 3.2, 12], [7.4, s * 3.6, 11], 2.9, 2.5, D.f ? M.coat : M.pants, 2 + i); F.ball([10, s * 3.7, 4], [3.4, 2, 2], M.shoe, 4 + i); } else { F.tube([0, s * 3.1 * w, 13], [ff, s * 3.3 * w, 4], 2.8, 2.2, M.pants, 2 + i); F.ball([ff + 1.8, s * 3.4 * w, 2.2], [3.9, 2.1, 2], M.shoe, 4 + i); } }
    if (D.f && !D.vest) {                                     // 長裙：一圈一圈的褶子；走路的時候往兩邊擺，後面拖一點
      var sw = Z.sway || 0, big = (Z.sit ? 0.88 : 1) * (D.big || 1); F.ball([ln * 0.4 - 1.6 + (Z.sit ? 3 : 0), sw, 6], [10.4 * big, 9.4 * big, 13], function (f, r, u) { var an = Math.atan2(r, f - 1), k = Math.sin(an * 9 + sw * 0.5); if (u < 0.3) return M.trim; return k > 0.55 ? [M.coat[1], M.coat[2], M.coat[3], M.coat[3]] : k < -0.6 ? [M.coat[0], M.coat[0], M.coat[1], M.coat[2]] : M.coat; }, 6);
      if (!Z.sit) F.ball([-5.6 * big, sw * 1.8, 1.6], [7, 7.6, 3], M.coatD, 7);
    }
    if (D.long) F.ball([-1.4, (Z.sway || 0) * 0.7, 8], [7 * w, 8 * w, 12], function (f, r) { return Math.abs(r) < 0.8 && f < -1 ? [M.coat[0], M.coat[0], M.coat[1], M.coat[1]] : M.coatD; }, 6);
    if (D.tails && !Z.sit) for (i = -1; i < 2; i += 2) F.tube([-3, i * 2.6, 14], [-8.4 - (Z.foot ? Math.abs(Z.foot[0]) * 0.2 : 0), i * 2.8 + (Z.sway || 0), 6], 2.5, 1.5, M.coat, 7);
    // 軀幹：襯衫的領口、領結、背心、圍裙
    var T = up([0, 0, 20]);
    F.ball(T, [5.4 * (D.wide ? 1.1 : 1), 8.3 * w * b, 7.4], function (f, r) {
      var q = f * ct + 0, ar = Math.abs(r); void q; if (D.f && !D.vest) { if (M.jacket) return ar < 1.1 && f > 0.6 ? M.trim : M.jacket; return f > -1.4 && f < 4.6 && ar < 5.4 && ar + f * 0.5 > 1.2 && f > 0.2 ? M.skin : M.coat; }
      if (f > 0.4 && ar < 0.7 + f * 0.62) return M.shirt; if (D.lapel && f > 0 && ar < 1.7 + f * 0.7) return tones(D.lapel); if (M.vest) return ar < 5.4 ? M.vest : (M.sleeve || M.coat); if (f > 0 && ar > 0.7 + f * 0.62 && ar < 1.6 + f * 0.7) return [M.coat[1], M.coat[2], M.coat[3], M.coat[3]]; return M.coat;
    }, 10);
    if (M.apron) F.ball(up([3.4, 0, 15]), [3.6, 5.4 * w, 7], M.apron, 11);
    if (D.f && !D.vest && !M.jacket) F.ball(up([0, 0, 23]), [3.4, 5.6, 3.6], M.skin, 12);                                               // 肩頸
    // 手臂
    for (i = 0; i < 2; i++) {
      s = i ? 1 : -1; var h = Z.arm[i], sh = up([0, s * 7.4 * w * b, 23]), hd = [h[0] + ln, h[1] * (h.raw ? 1 : w), h[2] - low], el = h.e ? [h.e[0] + ln, h.e[1] * w, h.e[2] - low] : [(sh[0] + hd[0]) / 2 - 1.6, (sh[1] + hd[1]) / 2 + s * 1.9, (sh[2] + hd[2]) / 2 - 1], arm = M.sleeve || (D.f && !D.vest ? (M.jacket || M.skin) : M.vest && !D.tails && D.id !== 'waiter' ? M.coat : M.coat);
      F.ball(sh, [3.3, 3.1, 3.4], D.epaulet ? M.gold : arm, 14 + i); F.tube(sh, el, 2.7, 2.4, arm, 14 + i); F.tube(el, hd, 2.4, 1.9, D.f && !D.vest && !M.jacket ? (M.glove || M.skin) : arm, 16 + i); F.ball(hd, [2, 1.9, 1.9], M.glove || M.skin, 18 + i);
    }
    if (D.bow) { F.ball(up([4.4, -1.4, 26.4]), [0.9, 1.3, 1], flat(D.bow), 20); F.ball(up([4.4, 1.4, 26.4]), [0.9, 1.3, 1], flat(D.bow), 20); }
    if (D.tie) F.line(up([4.6, 0, 25]), up([6, 0, 21]), hx(D.tie), 20, 4);
    if (D.pocket) F.dot(up([3.4, -4, 25]), hx(D.pocket), 20, 5);
    if (D.badge) { F.dot(up([3.2, -4.4, 25]), M.gold[3], 21, 5); F.dot(up([3.9, -4.4, 25]), M.gold[2], 21, 5); }
    if (M.fur) for (i = 0; i < 12; i++) { a = i / 12 * TAU; if (Math.cos(a) > 0.86) continue; F.ball(up([Math.cos(a) * 4.6 - 0.4, Math.sin(a) * 7.4 * w, 26]), [2.4, 2.4, 2], i & 1 ? M.fur : [M.fur[0], M.fur[1], M.fur[1], M.fur[2]], 22 + (i & 1)); }
    if (D.collar) for (i = -1; i < 2; i += 2) F.ball(up([-1.6, i * 3.6, 29]), [3.4, 2, 2.6], M.coat, 23);
    if (D.chain) for (i = 0; i < 9; i++) { a = -1.1 + i / 8 * 2.2; F.dot(up([Math.cos(a) * 6.2, Math.sin(a) * 6, 27]), i & 1 ? M.gold[3] : M.gold[1], 24, 6); }
    if (D.gem) for (i = 0; i < 5; i++) { a = -0.7 + i / 4 * 1.4; F.dot(up([Math.cos(a) * 4.8, Math.sin(a) * 4.6, 27]), hx(D.gem), 24, 5); }
    head(F, D, M, H, D.big);
    // 手上的東西
    var P = Z.arm, k;
    if (Z.item === 'glass') { k = P[1]; F.ball([k[0] + ln + 1.6, k[1], k[2] - low + 1], [1.7, 1.7, 1.6], function (f, r) { return f * f + r * r > 1.7 ? flat('#e8fbff') : flat('#ffcf5a'); }, 50); }
    if (Z.item === 'chips') { k = P[1]; F.ball([k[0] + ln + 1.8, k[1], k[2] - low + 0.6], [1.9, 1.9, 1.2], function (f, r) { return Math.abs(f) < 0.7 && Math.abs(r) < 0.7 ? flat('#ffffff') : flat('#e8404a'); }, 50); }
    if (Z.item === 'cards') { k = P[Z.hand === undefined ? 1 : Z.hand]; F.line([k[0] + ln + 1, k[1] - 1.2, k[2]], [k[0] + ln + 4.4, k[1] - 1.2, k[2]], [250, 248, 240], 50, 5); F.line([k[0] + ln + 1, k[1] - 0.2, k[2]], [k[0] + ln + 4.4, k[1] - 0.2, k[2]], [250, 248, 240], 50, 5); F.line([k[0] + ln + 1, k[1] + 0.8, k[2]], [k[0] + ln + 4.4, k[1] + 0.8, k[2]], [214, 74, 78], 50, 5); }
    if (Z.item === 'tray') { F.disc([9.6, 7.4, 34], [6.6, 6.4], function (f, r) { var q = f * f + r * r; return q > 34 ? flat('#8b93a4') : q > 27 ? flat('#e8eef6') : flat('#bcc6d4'); }, 50); [[8, 5, '#ffcf5a'], [12, 8.4, '#ff8a9a'], [8, 10.4, '#8df1ff']].forEach(function (g) { F.ball([g[0], g[1], 36], [1.7, 1.7, 1.6], function (f, r) { return f * f + r * r > 1.7 ? flat('#ffffff') : flat(g[2]); }, 51); }); }
    if (D.cane && !Z.sit) F.line([P[1][0] + 1, P[1][1] + 1.4, P[1][2] + 2], [P[1][0] + 6, P[1][1] + 2.4, 2], [96, 62, 40], 52, 3);
    if (D.whip && !Z.sit) { F.line([P[1][0], P[1][1], P[1][2]], [P[1][0] + 11, P[1][1] + 3, 30], [120, 84, 52], 52, 6); }
    if (Z.item === 'umb') { F.disc([-3.6 + (Z.bob || 0), (Z.sway || 0) * 0.6, 44], [12.4, 12.4], function (f, r) { var an = Math.atan2(r, f) / TAU * 8, q = f * f + r * r, e = Math.abs(an - Math.round(an)); if (q > 136) return M.umbD; if (e * Math.sqrt(q) * 0.8 < 0.42 && q > 3) return [M.umb[0], M.umb[0], M.umb[1], M.umb[1]]; return (Math.floor(an + 8) & 1) ? M.umb : M.umbD; }, 60); F.dot([-3.6 + (Z.bob || 0), (Z.sway || 0) * 0.6, 46], [240, 236, 226], 61, 4); }
  }

  // ================================================================== 姿勢：每一格都不一樣
  function P3(f, r, u) { return [f, r, u]; }
  function pose(name, i) {
    var Z = { arm: [P3(1.4, -9, 13), P3(1.4, 9, 13)] }, k;
    if (name === 'run') { k = [1, 0.1, -1, -0.1][i]; Z.foot = i & 1 ? (i === 1 ? [-2, 4] : [4, -2]) : [k * 9, -k * 9]; Z.twist = -k * 0.2; Z.lean = 2.8; Z.sway = k * 1.6; Z.arm = [P3(3 - k * 7, -8, 18), P3(3 + k * 7, 8, 18)]; }
    else if (name === 'seize') { Z.lean = i ? 3 : 2; Z.foot = [4, -3]; Z.arm = i ? [P3(14, -4, 21), P3(14, 4, 21)] : [P3(12, -6.4, 22), P3(12, 6.4, 22)]; }
    else if (name === 'bow') { Z.lean = i ? 5 : 3.6; Z.nod = i ? 3 : 2; Z.low = i ? 1.5 : 0.8; Z.arm = [P3(4, -7, 14), P3(9, 1.6, 20)]; }      // 低頭讓路
    else if (name === 'panic') { Z.low = 4; Z.lean = i ? 1.6 : 0.8; Z.turn = i ? 0.8 : -0.8; Z.sway = i ? 0.8 : -0.8; Z.nod = 0.8; Z.arm = [P3(3.4, -3.8, 41), P3(3.4, 3.8, 41)]; Z.arm[0].e = P3(4, -9, 34); Z.arm[1].e = P3(4, 9, 34); }
    else if (name === 'walk' || name === 'tray' || name === 'umwalk') {
      k = [1, 0.1, -1, -0.1][i]; Z.foot = [k * 6.2, -k * 6.2]; Z.twist = -k * 0.13; Z.sway = [1.1, 0.2, -1.1, -0.2][i]; Z.lean = 0.8; Z.turn = [0.25, 0, -0.25, 0][i]; Z.arm = [P3(1.2 - k * 5, -8.8, 14 + Math.abs(k)), P3(1.2 + k * 5, 8.8, 14 + Math.abs(k))]; if (i & 1) { Z.foot = i === 1 ? [-1, 2.4] : [2.4, -1]; Z.breath = 1; }
      if (name === 'tray') { Z.arm[1] = P3(7, 7.6, 31); Z.item = 'tray'; Z.lean = 0; } if (name === 'umwalk') { Z.arm[1] = P3(6, 4, 24); Z.item = 'umb'; Z.bob = [0.7, 0, -0.7, 0][i]; }
    }
    else if (name === 'stand') { Z.breath = i; Z.turn = i * 0.5; Z.sway = i * 0.4; Z.arm = [P3(2 + i * 0.4, -8.6, 13), P3(2, 8.6, 13)]; }
    else if (name === 'sit') { Z.sit = 1; Z.low = 6; Z.breath = i; Z.lean = -0.6; Z.arm = [P3(6, -5, 15), P3(6, 5, 15)]; }
    else if (name === 'play') { Z.lean = [0, 1.2, 0.6][i]; Z.twist = [0, -0.16, -0.08][i]; Z.arm = [P3(3, -8, 15), [P3(5, 8, 17), P3(11, 6.4, 24), P3(10, 7.4, 15)][i]]; Z.nod = [0, 0.4, 0.8][i]; }
    else if (name === 'bet') { Z.lean = [0.4, 1.8, 1.2][i]; Z.arm = [P3(6, -6.6, 15), [P3(6, 6.6, 15), P3(12.4, 3.4, 15), P3(9.6, 5.4, 15)][i]]; Z.item = i ? 'chips' : null; Z.nod = [0.2, 0.7, 0.6][i]; }
    else if (name === 'talk') { Z.breath = i & 1; Z.turn = [0, 0.7, -0.5][i]; Z.arm = [[P3(2, -8.6, 13), P3(7.4, -7, 20), P3(3, -8.4, 14)][i], [P3(3, 8.4, 14), P3(4, 8.6, 15), P3(8.6, 7.4, 21)][i]]; Z.lean = [0, 0.7, 0.4][i]; }
    else if (name === 'sittalk') { Z.sit = 1; Z.low = 6; Z.turn = [0, 0.8, -0.6][i]; Z.arm = [[P3(6, -5, 15), P3(9, -6, 21), P3(6, -5, 15)][i], [P3(6, 5, 15), P3(6, 5, 15), P3(9.4, 6.4, 22)][i]]; Z.lean = [-0.4, 0.5, 0.3][i]; }
    else if (name === 'drink') { Z.item = 'glass'; Z.arm = [P3(2, -8.6, 13), i ? P3(6.6, 2.6, 30) : P3(7, 6.4, 19)]; Z.nod = i ? -0.8 : 0; Z.lean = i ? -0.6 : 0; }
    else if (name === 'sitdrink') { Z.sit = 1; Z.low = 6; Z.item = 'glass'; Z.arm = [P3(6, -5, 15), i ? P3(6.4, 2.4, 30) : P3(8.6, 5.4, 17)]; Z.nod = i ? -0.7 : 0.2; }
    else if (name === 'cheer') { Z.arm = i ? [P3(10, -7, 36), P3(10, 7, 36)] : [P3(5, -10.6, 30), P3(5, 10.6, 30)]; Z.breath = i; Z.nod = -0.5; Z.foot = i ? [1.4, -1.4] : [0, 0]; }
    else if (name === 'clap') { Z.arm = i ? [P3(8.6, -1.3, 21), P3(8.6, 1.3, 21)] : [P3(7.6, -4.6, 21), P3(7.6, 4.6, 21)]; Z.arm[0].raw = Z.arm[1].raw = 1; }
    else if (name === 'deal') { Z.lean = [0.4, 1.6, 1.4, 0.8][i]; Z.arm = [P3(7, -3.4, 16), [P3(7, 3, 16), P3(12.6, 7, 15), P3(12.8, -2.4, 15), P3(9, 8.6, 15)][i]]; Z.item = i === 3 ? 'chips' : 'cards'; Z.hand = i === 0 ? 0 : 1; Z.nod = 0.6; Z.twist = [0, 0.1, -0.14, 0.12][i]; }
    else if (name === 'work') { Z.lean = 1; Z.nod = [0.6, 0.8, 0.7][i]; Z.arm = [P3([8, 9.4, 8.6][i], [-3, -4, -2][i], 17), P3([9, 7.4, 9.8][i], [3.4, 2.2, 4.4][i], [18, 21, 16][i])]; Z.twist = [0, 0.09, -0.09][i]; }
    else if (name === 'traystand') { Z.arm = [P3(-3, -5, 14), P3(7, 7.6, 31)]; Z.item = 'tray'; }
    else if (name === 'keys') { Z.sit = 1; Z.low = 6; Z.lean = [1, 1.6, 1.2, 0.8][i]; Z.sway = [0, 1, 0, -1][i]; Z.turn = [-0.8, 0.4, 0.9, -0.2][i]; Z.arm = [P3([9.6, 8.2, 9.4, 8.4][i], [-7, -4.6, -2.4, -6][i], [17, 19, 17, 19][i]), P3([8.2, 9.6, 8.4, 9.4][i], [2.2, 4.4, 7.4, 5.4][i], [19, 17, 19, 17][i])]; Z.nod = [0.3, 0.8, 0.5, 0][i]; }
    else if (name === 'umstand') { Z.breath = i; Z.bob = i ? 0.9 : -0.5; Z.sway = i; Z.arm = [P3(2, -8.6, 13), P3(5, 5, 24)]; Z.item = 'umb'; }
    else if (name === 'point') { Z.arm = [P3(3, -8.4, 14), i ? P3(11.4, 8, 31) : P3(6, 8.4, 22)]; Z.lean = i ? 0.9 : 0.2; Z.nod = i ? -0.3 : 0; }
    return Z;
  }

  function frame(id, n, dir, amb) { var D = LOOKS[id] || LOOKS.tux, q = FRAMES[n] || FRAMES[0], F = new Frame(CELL, dir * TAU / 8); if (D.gem || D.cigar) F.glow = { 38: 1 }; person(F, D, pose(q[0], q[1])); return F.finish(amb, 2, 3); }

  // ================================================================== 賽馬和騎師：64×64、16 個方向、跑步四格
  var COATS = ['#6b4326', '#2e2624', '#a9703c', '#c9c2b4', '#8a4a2a', '#4a3a34'], SILK = [['#e8404a', '#ffffff'], ['#3d7fe0', '#ffd34d'], ['#f2c94c', '#2a2430'], ['#38b06a', '#ffffff'], ['#a35ae0', '#ffd6ea'], ['#ff8a3a', '#24386a']];
  function horse(k, i, dir, run) {
    var F = new Frame(64, dir * TAU / 16), c = tones(COATS[k % 6], 0.24), dk = tones(mul(hx(COATS[k % 6]), 0.55)), sk = [tones(SILK[k % 6][0], 0.3), tones(SILK[k % 6][1], 0.3)], hoof = tones('#2a2220'), j, s, g;
    // 腿：收起來、伸出去、著地、往後蹬；沒在跑的時候一步一步走
    var fr = run ? [[15, 19], [21, 15], [12, 8], [7, 12]][i] : [[10, 13], [12, 11], [13, 10], [11, 12]][i], bk = run ? [[-9, -6], [-12, -15], [-21, -18], [-15, -18]][i] : [[-10, -13], [-12, -11], [-13, -10], [-11, -12]][i], bob = run ? [0, 2.2, 0.8, -1.6][i] : [0, 0.5, 0, -0.5][i];
    for (j = 0; j < 2; j++) { s = j ? 1 : -1; F.tube([9, s * 4.6, 12], [fr[j], s * 6.6, 3], 2.1, 1.5, dk, 2 + j); F.ball([fr[j] + 1.4, s * 6.8, 2], [2, 1.5, 1.4], hoof, 4); F.tube([-10, s * 5, 12], [bk[j], s * 7.2, 3], 2.4, 1.5, dk, 5 + j); F.ball([bk[j] + 0.6, s * 7.4, 2], [2, 1.5, 1.4], hoof, 7); }
    F.ball([-10, 0, 18], [8.4, 6.8, 7], c, 10); F.ball([0, 0, 17.6], [11, 6.2, 6.8], c, 10); F.ball([8.6, 0, 18], [7, 6, 7], c, 10);
    F.tube([12, 0, 21], [21 + bob, 0, 26], 4, 2.7, c, 11); F.tube([21 + bob, 0, 26.6], [27.6 + bob, 0, 24.4], 2.8, 1.8, c, 12); F.ball([28.4 + bob, 0, 24], [1.8, 1.6, 1.4], dk, 13);
    for (j = -1; j < 2; j += 2) F.ball([20 + bob, j * 2, 29.4], [1.5, 0.9, 1.4], dk, 14);
    for (j = 0; j < 6; j++) F.ball([20 - j * 1.9 + bob * 0.6, (j & 1 ? 0.7 : -0.7), 28 - j * 0.9], [1.7, 1.1, 1.3], dk, 15);
    F.tube([-17, 0, 19], [-26 - (run ? bob : -3), [1.4, -1, -1.6, 1][i], run ? 18 : 10], 2, 1.4, dk, 16);
    F.ball([-1, 0, 19.4], [6, 6.9, 6], function (f, r) { return Math.abs(r) > 5.2 ? sk[1] : sk[0]; }, 17);                                  // 鞍布
    // 騎師：縮著身子、臉貼著馬脖子
    g = run ? 3.4 + bob * 0.5 : 0.6; for (j = -1; j < 2; j += 2) { F.tube([-2, j * 4, 24], [3, j * 6, 20], 2.1, 1.7, tones('#f4f0e6', 0.3), 18); F.tube([g + 1.6, j * 4, 29], [g + 8, j * 2.2, 27], 1.8, 1.4, sk[0], 19); }
    F.ball([g - 2, 0, 28], [5.6, 4.7, 4.6], function (f, r) { return Math.abs(Math.abs(f) - 1.9) < 0.9 ? sk[1] : sk[0]; }, 20); F.ball([g + 4.6, 0, 32], [3.5, 3.3, 3.2], function (f) { return f > 2.4 ? tones(SKIN[k % 4]) : sk[1]; }, 21); F.ball([g + 7, 0, 32], [2, 2.6, 0.9], sk[0], 21);
    return F.finish([0.95, 0.98, 0.95], 3, 4);
  }

  return { CELL: CELL, LOOKS: LOOKS, ANIM: ANIM, FRAMES: FRAMES, at: at, frame: frame, horse: horse, hash: hash };
});
