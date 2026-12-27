/*
 * PIXEL ARENA - 賭場會動的光和空氣（V0.56 第 4 批，PA.CasinoLight）
 *
 * 不會動的燈光算在地圖的底圖裡（casinoart.js 的 LIGHTS）；這裡只畫會動的，每一區不一樣，看不到的不畫：
 *   floor()  地上的光（人的下面）：硬幣廳掃來掃去的彩色燈、大廳吊燈灑下來的光點、舞台和拍賣台的聚光燈、壁爐和蠟燭、螢幕的冷光、員工通道忽明忽暗的燈泡
 *   air()    空氣裡的東西（人的上面）：外場的小雨、溫室的螢火蟲、頂樓的風、紅廳的菸、水管的蒸氣、女神之間的花瓣、金庫的反光
 * 光是用網點畫的圓（一顆一顆像素亮或不亮），位置和大小一格一格跳，不做淡入淡出。
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, H = PA.CasinoFolk.hash, T = 16, TAU = Math.PI * 2, store = {}, BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], ITEMS = null;
  function spot(col, R, a) {
    var k = col + R + '.' + a, c, g, im, x, y, r, o, v; if (store[k]) return store[k]; c = document.createElement('canvas'); c.width = c.height = R * 2; g = c.getContext('2d'); im = g.createImageData(R * 2, R * 2); v = parseInt(col.slice(1), 16);
    for (y = 0; y < R * 2; y++) for (x = 0; x < R * 2; x++) { r = ((x - R + 0.5) * (x - R + 0.5) + (y - R + 0.5) * (y - R + 0.5)) / (R * R); if (r >= 1) continue; if ((1 - r) * 17 < BAYER[(y & 3) * 4 + (x & 3)] + 0.5) continue; o = (y * R * 2 + x) * 4; im.data[o] = v >> 16; im.data[o + 1] = (v >> 8) & 255; im.data[o + 2] = v & 255; im.data[o + 3] = a; }
    g.putImageData(im, 0, 0); return (store[k] = c);
  }
  function lay(g, col, R, a, x, y) { var s = spot(col, R, a); g.drawImage(s, Math.round(x) - R, Math.round(y) - R); }
  function few() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function boxes(id) { var A = C.byId[id], F = C.floors[A.f]; return (A.box ? [A.box] : A.rects).map(function (r) { return { x: (F.at[0] + r[0]) * T, y: (F.at[1] + r[1]) * T, w: (r[2] - r[0] + 1) * T, h: (r[3] - r[1] + 1) * T }; }); }
  function pt(f, x, y) { var F = C.floors[f]; return [(F.at[0] + x) * T, (F.at[1] + y) * T]; }
  function props(t) { return C.props.filter(function (o) { return o.t === t; }); }
  function build() {
    var B = {}; ['coin', 'yard', 'alley', 'green', 'roof', 'hall', 'goddess', 'inner', 'track', 'watch'].forEach(function (id) { B[id] = boxes(id)[0]; });
    ITEMS = { box: B, fires: props('fire'), dines: props('dine').concat(props('table'), props('oldt')), big: props('big'), pond: props('pond')[0], tower: props('tower')[0], cash: props('cash'), stage: pt(0, 122.9, 86.4), podium: pt(0, 124.8, 15.4), hall: pt(0, 75, 72), wheel: props('wheel')[0], stands: props('stand'), bulbs: [] };
    // 員工通道的燈泡：每 9 格一盞，和底圖的燈差不多的位置
    ['staffW', 'staffE', 'staff2', 'hallB', 'pipes'].forEach(function (id) { boxes(id).forEach(function (b) { for (var y = b.y + 40; y < b.y + b.h; y += 144) for (var x = b.x + 24; x < b.x + b.w; x += 144) ITEMS.bulbs.push([x, y]); }); });
  }
  function hit(b, cam, vw, vh, m) { m = m || 0; return b.x + b.w + m > cam.x && b.x - m < cam.x + vw && b.y + b.h + m > cam.y && b.y - m < cam.y + vh; }
  function on(x, y, cam, vw, vh, m) { return x > cam.x - m && x < cam.x + vw + m && y > cam.y - m && y < cam.y + vh + m; }

  function floor(g, cam, vw, vh, t) {
    if (!ITEMS) build(); var I = ITEMS, B = I.box, i, x, y, k, o, b, f = Math.floor(t * 8), lite = few();
    if (hit(B.coin, cam, vw, vh)) for (i = 0; i < (lite ? 3 : 6); i++) { b = B.coin; x = b.x + b.w * (0.5 + 0.44 * Math.sin(t * (0.21 + i * 0.037) + i * 2.1)); y = b.y + b.h * (0.5 + 0.42 * Math.sin(t * (0.27 + i * 0.041) + i * 1.3)); if (on(x, y, cam, vw, vh, 56)) lay(g, ['#ff4fb0', '#45d8ff', '#ffd23e', '#8a5bff', '#4dff9d', '#ff7a3a'][i], 52, 62, x, y); }
    if (on(I.hall[0], I.hall[1], cam, vw, vh, 330)) { g.fillStyle = '#fff3c4'; for (i = 0; i < (lite ? 22 : 46); i++) { k = H(i, 3) * TAU + t * 0.045 * (i & 1 ? 1 : -1); o = 74 + H(i, 5) * 230; x = Math.round(I.hall[0] + Math.cos(k) * o); y = Math.round(I.hall[1] + Math.sin(k) * o * 0.8); if (!on(x, y, cam, vw, vh, 4) || H(i, Math.floor(t * 2.5)) < 0.3) continue; g.globalAlpha = 0.34; g.fillRect(x, y, 3, 2); g.fillRect(x + 1, y - 1, 1, 4); } g.globalAlpha = 1; }
    if (on(I.stage[0], I.stage[1], cam, vw, vh, 70)) lay(g, '#ffe6b0', 44 + ((f >> 2) & 1) * 2, 70, I.stage[0] + 8, I.stage[1]);
    if (on(I.podium[0], I.podium[1], cam, vw, vh, 90)) { lay(g, '#e8d8ff', 58, 60, I.podium[0], I.podium[1]); }
    for (i = 0; i < I.fires.length; i++) { o = I.fires[i]; if (on(o.x, o.y + 26, cam, vw, vh, 80)) { k = Math.floor(H(f, i) * 3); lay(g, '#ff9a3c', 46 + k * 7, 54, o.x, o.y + 26); lay(g, '#ffd27a', 24 + k * 3, 60, o.x, o.y + 16); } }
    if (!lite) for (i = 0; i < I.dines.length; i++) { o = I.dines[i]; if (on(o.x, o.y, cam, vw, vh, 24)) lay(g, '#ffcf7a', 17 + Math.floor(H(f >> 1, i) * 3) * 2, 34, o.x, o.y); }
    if (hit(B.watch, cam, vw, vh)) lay(g, ['#6fe0d8', '#7fb8e8', '#8fe0a0'][Math.floor(H(f >> 2, 4) * 3)], 62, 46, B.watch.x + B.watch.w / 2, B.watch.y + 34);
    // 員工通道：偶爾有一盞燈泡閃幾下
    for (i = 0; i < I.bulbs.length; i++) { o = I.bulbs[i]; if (!on(o[0], o[1], cam, vw, vh, 70)) continue; k = Math.floor(t / 1.7); if (H(k, i) < 0.16 && H(Math.floor(t * 11), i + 5) < 0.5) lay(g, '#0a0708', 66, 150, o[0], o[1]); }
    // 最後直線：看台的閃光燈
    if (hit(B.track, cam, vw, vh) && PA.CasinoCrowd) { k = PA.CasinoCrowd.race(t); if (k.run && k.left < 12) { g.fillStyle = '#ffffff'; for (i = 0; i < I.stands.length; i++) if (H(Math.floor(t * 9), i) < 0.24) { o = I.stands[i]; x = Math.round(o.x + (H(Math.floor(t * 9), i + 3) - 0.5) * o.w * 0.8); y = Math.round(o.y - 6); if (on(x, y, cam, vw, vh, 10)) { g.fillRect(x - 6, y, 13, 1); g.fillRect(x, y - 6, 1, 13); g.fillRect(x - 2, y - 2, 5, 5); } } } }
  }

  function air(g, cam, vw, vh, t) {
    if (!ITEMS) build(); var I = ITEMS, B = I.box, i, x, y, k, o, u, n, f = Math.floor(t * 10), lite = few(), b;
    // 小雨：從正上方看，只有落地的那一點水花（後巷和外場）
    for (n = 0; n < 2; n++) { b = n ? B.alley : B.yard; if (!hit(b, cam, vw, vh)) continue; for (i = 0; i < (PA.NOOK && PA.NOOK.rain(t) ? (lite ? 34 : 110) : lite ? 6 : 14); i++) { k = Math.floor(t * 5 + i * 0.37);      // V0.58：平常只有零星幾滴，輪到下雨才大
      x = Math.round(cam.x + H(i, k) * vw); y = Math.round(cam.y + H(i + 90, k) * vh); if (x < b.x || y < b.y || x > b.x + b.w || y > b.y + b.h) continue; u = (t * 5 + i * 0.37) % 1; g.fillStyle = u < 0.4 ? '#c8daf6' : '#7f95bd'; if (u < 0.25) g.fillRect(x, y - 3, 1, 4); else if (u < 0.6) { g.fillRect(x - 1, y, 3, 1); } else { g.fillRect(x - 2, y, 1, 1); g.fillRect(x + 2, y, 1, 1); g.fillRect(x, y - 1, 1, 1); } } }
    if (hit(B.green, cam, vw, vh)) { b = B.green; for (i = 0; i < (lite ? 12 : 26); i++) { x = Math.round(b.x + 12 + H(i, 1) * (b.w - 24) + Math.sin(t * 0.5 + i) * 16); y = Math.round(b.y + 12 + H(i, 2) * (b.h - 24) + Math.cos(t * 0.37 + i * 1.7) * 14); k = (t * 0.45 + H(i, 7)) % 1; if (k > 0.55 || !on(x, y, cam, vw, vh, 4)) continue; g.fillStyle = k < 0.12 || k > 0.43 ? '#7fae4a' : '#e8ff9a'; g.fillRect(x, y, 2, 2); if (k > 0.2 && k < 0.36) { g.fillStyle = '#b9e860'; g.fillRect(x - 1, y, 1, 2); g.fillRect(x + 2, y, 1, 2); g.fillRect(x, y - 1, 2, 1); g.fillRect(x, y + 2, 2, 1); } } }
    if (hit(B.roof, cam, vw, vh)) { b = B.roof; g.fillStyle = '#aebbe0'; for (i = 0; i < (lite ? 7 : 16); i++) { k = (t * (0.7 + H(i, 3) * 0.5) + H(i, 4)) % 1; x = Math.round(b.x - 30 + k * (b.w + 60)); y = Math.round(b.y + H(i, Math.floor(t * (0.7 + H(i, 3) * 0.5) + H(i, 4)) + 8) * b.h + Math.sin(k * 9 + i) * 5); n = 14 + Math.floor(H(i, 5) * 22); if (x < b.x || x + n > b.x + b.w) continue; g.globalAlpha = 0.3; g.fillRect(x, y, n, 1); g.globalAlpha = 0.55; g.fillRect(x + n - 6, y, 6, 1); } g.globalAlpha = 1; o = I.tower; if ((f % 14) < 5) { lay(g, '#ff3b46', 30, 90, o.x, o.y - 5); g.fillStyle = '#ff5a5a'; PA.FX.pdisc(g, Math.round(o.x), Math.round(o.y) - 5, 3); } }
    // 紅廳、長桌廳的菸：一小團一小團往上飄
    for (i = 0; i < I.big.length; i++) { o = I.big[i]; if (!on(o.x, o.y, cam, vw, vh, 70)) continue; for (n = 0; n < 5; n++) { k = (t * 0.13 + n / 5 + H(i, n)) % 1; u = 2 + Math.floor(k * 5); g.fillStyle = '#c9a0a0'; g.globalAlpha = k < 0.6 ? 0.2 : 0.1; PA.FX.pdisc(g, Math.round(o.x - 30 + n * 15 + Math.sin(k * 6 + n) * 6), Math.round(o.y - 4 - Math.floor(k * 9) * 5), u); } g.globalAlpha = 1; }
    // 水管漏的蒸氣
    for (i = 0; i < I.bulbs.length; i += 2) { o = I.bulbs[i]; if (!on(o[0], o[1], cam, vw, vh, 40)) continue; k = (t / 3.4 + H(i, 8)) % 1; if (k > 0.4) continue; g.fillStyle = '#b8b2a4'; for (n = 0; n < 6; n++) { u = k / 0.4; g.globalAlpha = 0.34 - u * 0.24; PA.FX.pdisc(g, Math.round(o[0] + 40 + n * 4 * u * 2 + Math.sin(n + f) * 2), Math.round(o[1] - 34 + n * 3 * u), 2 + Math.floor(u * 4)); } g.globalAlpha = 1; }
    if (hit(B.goddess, cam, vw, vh)) { b = B.goddess; for (i = 0; i < 16; i++) { k = (t * 0.09 + H(i, 6)) % 1; x = Math.round(b.x + ((H(i, 1) + k * 0.4) % 1) * b.w); y = Math.round(b.y + k * b.h); g.fillStyle = i & 1 ? '#ffffff' : '#ff9acb'; n = Math.floor(t * 4 + i) & 3; g.fillRect(x, y, n === 1 ? 3 : 2, n === 3 ? 3 : 2); g.fillStyle = '#e070a8'; g.fillRect(x, y + (n === 3 ? 2 : 1), 1, 1); } }
    for (i = 0; i < I.cash.length; i++) { o = I.cash[i]; k = Math.floor(t * 1.4 + i * 0.37); u = (t * 1.4 + i * 0.37) % 1; if (u > 0.3 || !on(o.x, o.y, cam, vw, vh, 20)) continue; x = Math.round(o.x + (H(k, i) - 0.5) * o.w * 0.8); y = Math.round(o.y + (H(k, i + 9) - 0.5) * o.h * 0.6); n = u < 0.1 || u > 0.2 ? 2 : 4; g.fillStyle = '#fffbe0'; g.fillRect(x - n, y, n * 2 + 1, 1); g.fillRect(x, y - n, 1, n * 2 + 1); }
  }
  PA.CasinoLight = { floor: floor, air: air };
})();
