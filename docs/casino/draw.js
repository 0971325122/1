'use strict';
/*
 * 把賭場的設計稿畫成 PNG：node docs/casino/draw.js [輸出資料夾，預設 docs/casino]
 * 先組成 SVG 網頁，再用電腦裡的 Edge 或 Chrome（無視窗模式）截成圖。五張：四層樓各一張、四層怎麼連一張。
 */
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const P = require('./plan.js'), out = path.resolve(process.argv[2] || __dirname);
const GATE = ['#ffffff', '#8d929e', '#a970ff', '#3f6fe0', '#e6edf5', '#f59a23', '#e8304f', '#8df1ff', '#22c37a', '#f4c63a', '#2f9bff', '#ff8fd2'], gc = (g) => g === P.NO ? '#5a5560' : GATE[g], gn = (g) => g === P.NO ? '不開放' : P.RANKS[g];
const FLOOR = { o: '#2b3146', y: '#262a38', h: '#6d5a3c', n: '#4a3f52', c: '#6a2f5c', u: '#3d3a33', r: '#4e5a3a', s: '#b08a56', f: '#e9dcc0', g: '#3f7a3a', e: '#7a5a38', l: '#6b3a30', a: '#4a3a66', b: '#2c2136', j: '#1f5a44', v: '#3e4c63', k: '#57606a', t: '#8a7446',
  i: '#5c4a3a', d: '#4a0f18', p: '#5a2a44', w: '#1f5236', m: '#4a3b2c', '~': '#1a1510', q: '#2a2b44', z: '#8a4a72', x: '#20283a', G: '#3b434c', M: '#28323c', V: '#4b4f45', D: '#00000000',
  P: '#5a4630', T: '#5c4658', S: '#6e6a64', L: '#17324a', O: '#4a3524', W: '#3e3a42', H: '#5f7a78', Q: '#443a38', A: '#b9a27a', E: '#4a4034', K: '#2f3a34', C: '#8f98a6' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

function props(F, k) {      // 家具：簡單的俯視圖形
  const o = [], R = (p, c, rx, st) => `<rect x="${(p.x - p.w / 2) * k}" y="${(p.y - p.h / 2) * k}" width="${p.w * k}" height="${p.h * k}" rx="${(rx || 0) * k}" fill="${c}"${st || ' stroke="#0a0810" stroke-width="1.2"'}${p.rot && p.t === 'seat' ? ` transform="rotate(${p.rot} ${p.x * k} ${p.y * k})"` : ''}/>`,
    E = (p, c, st) => `<ellipse cx="${p.x * k}" cy="${p.y * k}" rx="${p.w / 2 * k}" ry="${p.h / 2 * k}" fill="${c}"${st || ' stroke="#0a0810" stroke-width="1.2"'}/>`, dot = (x, y, r, c, m) => `<circle cx="${x * k}" cy="${y * k}" r="${r * k}" fill="${c}"${m || ''}/>`;
  for (const p of F.props) {
    const c = { vend: '#4fb7e8', vendbad: '#e8624f', bench: '#8a6a48', bin: '#6c7480', crate: '#8c6b43', gold: '#f2c94c', counter: '#a9773f', shelf: '#6d5138', rack: '#7a4a78', sofa: '#a8434a', rope: '#e0384f', plant: '#4aa35a', cart: '#f0b04a', stall: '#7d5a38', stand: '#8d97a5', board: '#dcd6c4', fire: '#ff9a3c', podium: '#e2c26a', seat: '#a88bd0', stove: '#aeb6bf', table: '#8d6238', piano: '#101014',
      big: '#a32036', pillar: '#241016', bush: '#3fa35a', desk: '#8c5e36', safe: '#8d949c', longt: '#8a5a2c', chair: '#a07a4e', wheel: '#ffb3dc', tower: '#7f8a96', sign: '#ff4f8a', box: '#5f6b7a', locker: '#6f8794', screens: '#57d5c8', boxes: '#d0a53c', cash: '#e8c84a', carriage: '#6b3f2a', jars: '#7fe0c0', grille: '#9aa4b0', oldjar: '#ffd34d', oillamp: '#ffcf6a', scales: '#d8ad4b', dais: '#8a5a78', dummy: '#e8d2b0', altar: '#d9d2c2', prieststool: '#a8434a', confess: '#5f3a24', pew: '#80532f', candles: '#ffd98a', oldt: '#6b4a2c', crank: '#b98a3a', oldbar: '#7a5430', oldshelf: '#5a3f28', photos: '#e8dcc0', pillar2: '#8a6a48', kero: '#ffb648',
      winners: '#f2c94c', oldslot: '#ff7ac0', portrait: '#d8ad4b', scope: '#c8d2dc', covered: '#b8a98c', pedestal: '#cfe0ff', callbell: '#ffd34d', creeper: '#7dff9a', telescope: '#c8d2dc', bed: '#eef4f4', curtain: '#8fc7b8', cabinet: '#c0cbd0', bleach: '#8a6a48', betdesk: '#c23a50', champ: '#f2c94c', gong: '#ffd34d', rack2: '#8c6b43', trunks: '#7a5430', sheet: '#c9c2b4', stairrail: '#7b8592', poster: '#ff4f8a', bulb: '#ffe2a0', dine: '#f3ead8', jackt: '#2fa673', dice: '#c23a50', slots: '#ff7ac0' }[p.t];
    if (p.t === 'carpet') o.push(R(p, '#b3202f', 0, ' stroke="#f2c94c" stroke-width="2"'));
    else if (p.t === 'puddle') o.push(E(p, '#5570a8', ' opacity=".45"'));
    else if (p.t === 'neon') o.push(R(p, '#ff4fa0', 0.3, ' opacity=".85"'));
    else if (p.t === 'lamp') o.push(dot(p.x, p.y, 2.2, '#ffd98a', ' opacity=".16"') + dot(p.x, p.y, 0.45, '#ffe2a0'));
    else if (p.t === 'chandelier') o.push(E(p, 'none', ' stroke="#ffe2a0" stroke-width="2" stroke-dasharray="7 6" opacity=".8"'));
    else if (p.t === 'pool') o.push(E(p, '#ffdf9a', ' opacity=".16"'));
    else if (p.t === 'dark') o.push(E(p, '#000', ' opacity=".55"'));
    else if (p.t === 'track' || p.t === 'barp') continue;
    else if (p.t === 'barc') { const r1 = p.w / 2 * k, r0 = r1 - 1.25 * k; o.push(`<path d="M${p.x * k - r1} ${p.y * k}A${r1} ${r1 * .95} 0 0 0 ${p.x * k + r1} ${p.y * k}L${p.x * k + r0} ${p.y * k}A${r0} ${r0 * .95} 0 0 1 ${p.x * k - r0} ${p.y * k}Z" fill="#b5803f" stroke="#0a0810" stroke-width="1.2"/>`); }
    else if (p.t === 'statue') o.push(E(p, '#d9d2c2') + dot(p.x, p.y, 1.5, '#f2c94c'));
    else if (p.t === 'fountain' || p.t === 'pond') o.push(E(p, '#4a9fd0') + E({ x: p.x, y: p.y, w: p.w * .45, h: p.h * .45 }, '#9fd8f2', ''));
    else if (p.t === 'stage') o.push(R(p, '#7a5230', 0.4));
    else if (p.t === 'cctv') { const a = p.rot * Math.PI / 180, r = 13, w = 0.36; o.push(`<path d="M${p.x * k} ${p.y * k}L${(p.x + Math.cos(a - w) * r) * k} ${(p.y + Math.sin(a - w) * r) * k}A${r * k} ${r * k} 0 0 1 ${(p.x + Math.cos(a + w) * r) * k} ${(p.y + Math.sin(a + w) * r) * k}Z" fill="#ff5a5a" opacity=".2"/>` + dot(p.x, p.y, 0.5, '#ff5a5a')); }
    else if (p.t === 'slots') { o.push(R(p, '#7d2f66', 0.2)); const h = p.w > p.h, n = Math.round((h ? p.w : p.h) / 1.1), L = h ? p.w : p.h; for (let i = 0; i < n; i++) for (const s of [-0.5, 0.5]) { const u = -L / 2 + (i + 0.5) * L / n; o.push(dot(p.x + (h ? u : s), p.y + (h ? s : u), 0.32, i % 3 ? '#ffd34d' : '#6ff0ff')); } }
    else if (p.t === 'jackt') { const w = p.w / 2 * k; o.push(`<path d="M${p.x * k - w} ${(p.y - p.h / 2) * k}h${2 * w}a${w} ${p.h * k} 0 0 1 ${-2 * w} 0Z" fill="${c}" stroke="#e9d9a8" stroke-width="2"/>`); }
    else if (p.t === 'dice') o.push(R(p, c, 0.5, ' stroke="#e9d9a8" stroke-width="2"'));
    else if (p.t === 'big') o.push(E(p, c, ' stroke="#f2c94c" stroke-width="2.4"'));
    else if (p.t === 'wheel') { o.push(E(p, '#ff8fd2')); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; o.push(`<path d="M${p.x * k} ${p.y * k}l${Math.cos(a) * 2.2 * k} ${Math.sin(a) * 2.2 * k}" stroke="#fff" stroke-width="2"/>`); } o.push(dot(p.x, p.y, 0.6, '#fff')); }
    else if (p.t === 'dine') o.push(E(p, c) + dot(p.x, p.y, 0.25, '#ffb03c'));
    else if (p.round) o.push(E(p, c || '#888')); else o.push(R(p, c || '#888', 0.2));
  }
  return o.join('');
}
// 名字放在哪裡（格；沒寫 = 第一塊的正中間）；s = 字的大小倍率、v = 直排
const LABEL = {
  yard: [40, 101], alley: [3.5, 49, .6, 1], hall: [75, 60, 1.2], north: [50, 41.9], coin: [31.8, 48.9 + 7, 1], staffW: [9.5, 57, .45, 1], track: [37, 10.8], dining: [75, 27.6, .85], lounge: [89.6, 23.6, .55], link: [99.6, 13, .5, 1], auction: [116.6, 14.4, .85], prep: [116, 23, .6], lift0: [130.6, 33, .62], jack: [126, 49.2, 1.05], bar: [112, 86, .95], kitchen: [99.6, 36, .5, 1], staffE: [107, 33, .4, 1],
  gallery: [35, 26, .9], landing: [38.2, 12.5, .6, 1], red: [15.6, 18.4, 1.1], green: [49, 9.6, .95], box1: [9, 26.3, .6], box2: [9, 35.3, .6], box3: [9, 44.3, .6], box4: [59.5, 48, .6], boss: [61, 32.6, .8], staff2: [35, 52, .6],
  long: [14.8, 14.6, 1.05], foyer: [34.6, 10, .6], goddess: [33, 30.6, .62], roof: [14, 28.4, .8],
  pawn: [14.6, 85, .62], tailor: [44, 83, .62], staffT: [29.6, 80.6, .42], chapel: [139, 73.6, .7], deep: [87, 2, .8], old: [33.6, -6.4, 1.1], under: [68.4, 21.6, .6], infirm: [67.4, 9.6, .6], ring: [93.5, 45.6, .9], cage: [93.6, 35.6, .8], depot: [89.6, 14.2, .8], sewer: [100, 53.4, .5],
  hallB: [22, 18, .7], guard: [18.4, 13.4, .68], watch: [34, 12.8, .68], cell1: [8, 22.6, .56], cell2: [18, 22.6, .56], pipes: [14.5, 31.6, .56], vault: [43, 23.8, .72], inner: [42, 33.4, .8], liftB: [57, 22.3, .45, 1]
};
function svgFloor(F, k, plain) {
  const o = [], q = new Map(), fs0 = plain ? 0 : Math.max(22, k * 1.15);
  o.push(`<rect y="${F.y0 * k}" width="${F.w * k}" height="${F.rows * k}" fill="#15131c"/>`);
  for (let y = F.y0; y < F.h; y++) for (let x = 0, x0 = 0; x < F.w; x = x0) { const c = F.g[y][x]; x0 = x + 1; while (x0 < F.w && F.g[y][x0] === c) x0++; if (c === '#' || c === 'D') continue; o.push(`<rect x="${x * k}" y="${y * k}" width="${(x0 - x) * k + .6}" height="${k + .6}" fill="${FLOOR[c] || '#888'}"/>`); }
  for (const n of F.notes) { const r = n.r, X = r[0] * k, Y = r[1] * k, w = (r[2] - r[0] + 1) * k, h = (r[3] - r[1] + 1) * k; if (n.t === 'sea') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#0b1c33"/><rect x="${X}" y="${n.r[1] < 0 ? Y + h - k * .22 : Y}" width="${w}" height="${k * .22}" fill="#9fd8f2" opacity=".7"/>`); if (n.t === 'view') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#1b2a4a"/><rect x="${X}" y="${Y + h}" width="${w}" height="${k}" fill="#9fd8f2" opacity=".55"/>`); if (n.t === 'glass') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#9fd8f2" opacity=".6"/>`); if (n.t === 'void') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#120e0a" stroke="#d9a94a" stroke-width="${k * .3}"/><path d="M${X} ${Y}l${w} ${h}M${X + w} ${Y}l${-w} ${h}" stroke="#d9a94a" opacity=".22"/>`); }
  // 牆的邊線
  for (let y = F.y0; y < F.h; y++) for (let x = 0; x < F.w; x++) if (F.g[y][x] === '#') { const at = (i, j) => (F.g[j] || [])[i]; let near = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const c = at(x + i, y + j); if (c && c !== '#') near = 1; } if (near && !F.notes.some((n) => n.t !== 'void' && x >= n.r[0] && x <= n.r[2] && y >= n.r[1] && y <= n.r[3])) o.push(`<rect x="${x * k}" y="${y * k}" width="${k + .6}" height="${k + .6}" fill="#8b8397"/>`); }
  o.push(props(F, k));
  for (const d of F.doors) {
    const r = d.r, X = r[0] * k, Y = r[1] * k, w = (r[2] - r[0] + 1) * k, h = (r[3] - r[1] + 1) * k, c = d.kind === 'main' ? '#ffffff' : gc(d.gate);
    if (d.kind === 'open') { o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="none" stroke="#ffffff" stroke-dasharray="4 4" opacity=".7"/>`); continue; }
    if (d.kind === 'brick') { o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#b5543a" stroke="#ffcf9f" stroke-width="2" stroke-dasharray="4 3"/>`); continue; }
    const long = Math.max(w, h) > 5.5 * k && d.kind === 'gate' && Math.min(w, h) > 4 * k;      // 大廳往北那兩條長的走道口：只畫門那一段
    o.push(`<rect x="${X}" y="${long ? Y + h - 2 * k : Y}" width="${w}" height="${long ? 1.2 * k : h}" fill="${c}" stroke="#0a0810" stroke-width="2"/>`);
    if (d.kind === 'boards') o.push(`<path d="M${X} ${Y}l${w} ${h}M${X + w} ${Y}l${-w} ${h}" stroke="#c79a5a" stroke-width="${k * .35}"/>`);
    if (d.kind === 'mirror') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#cfeaf6" stroke="#ff9df0" stroke-width="2.4" stroke-dasharray="3 3"/>`);
    if (d.kind === 'grate' || d.kind === 'cage') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#3a4049" stroke="#d3dae2" stroke-width="2.4" stroke-dasharray="4 3"/>`);
    if (d.kind === 'staff' || d.kind === 'secret') o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="none" stroke="${d.kind === 'secret' ? '#ff9df0' : '#ffcf5a'}" stroke-width="2.4" stroke-dasharray="${d.kind === 'secret' ? '3 3' : '7 4'}"/>`);
  }
  if (plain) return o.join('');
  const text = (x, y, s, size, c, extra) => `<text x="${x * k}" y="${y * k}" font-size="${size}" fill="${c || '#fff'}" text-anchor="middle" paint-order="stroke" stroke="#0b0910" stroke-width="${size * .26}" stroke-linejoin="round" ${extra || ''}>${esc(s)}</text>`;
  for (const l of F.links) { const r = l.r, X = r[0] * k, Y = r[1] * k, w = (r[2] - r[0] + 1) * k, h = (r[3] - r[1] + 1) * k; o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="#0f1a2a" opacity=".82"/><rect x="${X}" y="${Y}" width="${w}" height="${h}" fill="none" stroke="${l.gate === P.NO ? '#ffcf5a' : '#5ff0c0'}" stroke-width="3"/>`); q.set(l, 1); }
  for (const l of F.links) { const r = l.r, cx = (r[0] + r[2] + 1) / 2, up = r[1] * k > fs0 * 1.6, big = l.id === 'jump' || l.id === 'stairs'; let x = cx, y = big ? (r[1] + r[3] + 1) / 2 + .35 : up ? r[1] - .4 : r[3] + 2; const half = l.name.length * fs0 * .36 / k; x = Math.max(half + .3, Math.min(F.w - half - .3, x)); if (l.id === 'vent' && F.id === 'R') x -= 4; o.push(text(x, y, l.name, fs0 * .72, l.gate === P.NO ? '#ffdf8a' : '#8dffd8')); }
  for (const n of F.notes) if (n.t !== 'glass') o.push(text((n.r[0] + n.r[2] + 1) / 2, (n.r[1] + n.r[3] + 1) / 2 + .3, n.name, fs0 * .8, '#cfe0ff')); else o.push(n.r[2] - n.r[0] > 5 ? text((n.r[0] + n.r[2] + 1) / 2 + 1, n.r[1] + .8, n.name, fs0 * .68, '#dff6ff') : text(n.r[0] + 1, n.r[1] - .4, n.name, fs0 * .6, '#dff6ff'));
  for (const n of F.npcs) { o.push(`<circle cx="${n.x * k}" cy="${n.y * k}" r="${k * .42}" fill="${n.guard ? '#ff6a5a' : '#ffe08a'}" stroke="#0a0810" stroke-width="2"/>`); const w = n.name.length * fs0 * .3 / k; o.push(text(Math.max(w + .2, n.x), n.y - .65, n.name, fs0 * .56, n.guard ? '#ffb0a6' : '#ffeec0')); }
  for (const A of F.areas) {
    const L = LABEL[A.id] || [(A.rects[0][0] + A.rects[0][2] + 1) / 2, (A.rects[0][1] + A.rects[0][3] + 1) / 2], s = (L[2] || 1) * fs0 * 1.25, chip = gn(A.gate), size = A.size ? A.size : '';
    if (L[3]) { [...A.name.replace(/[（）]/g, '')].forEach((ch, i) => o.push(text(L[0], L[1] + i * s * 1.08 / k, ch, s))); continue; }
    o.push(text(L[0], L[1], A.name, s));
    const t2 = s * .62, w = (chip.length + .9) * t2, tw = size.length * t2 * .62, X = L[0] * k - (w + (size ? tw + 6 : 0)) / 2, Y = L[1] * k + s * .34;
    o.push(`<rect x="${X}" y="${Y}" width="${w}" height="${t2 * 1.35}" rx="${t2 * .3}" fill="${gc(A.gate)}" stroke="#0b0910" stroke-width="2"/><text x="${X + w / 2}" y="${Y + t2 * 1.03}" font-size="${t2 * .92}" text-anchor="middle" fill="${[2, 3, 6, 99].includes(A.gate) ? '#fff' : '#15131c'}">${chip}</text>`);
    if (size) o.push(`<text x="${X + w + 6}" y="${Y + t2 * 1.03}" font-size="${t2 * .92}" fill="#fff" paint-order="stroke" stroke="#0b0910" stroke-width="${t2 * .25}">${esc(size)}</text>`);
  }
  return o.join('');
}
const css = `*{margin:0;box-sizing:border-box}body{background:#0d0b12;color:#eee;font-family:"Microsoft JhengHei","Noto Sans TC",sans-serif}svg text{font-family:"Microsoft JhengHei","Noto Sans TC",sans-serif;font-weight:700}`;
function legend(y, w, fsz) {      // 圖例：會員等級、門的種類
  const o = []; let x = 40, Y = y + fsz * 1.2; const put = (draw, s) => { const n = fsz * 1.7 + [...s].length * fsz + fsz * .9; if (x + n > w - 20) { x = 40; Y += fsz * 1.9; } o.push(draw(x, Y) + `<text x="${x + fsz * 1.7}" y="${Y}" font-size="${fsz}" fill="#eee">${s}</text>`); x += n; }, box = (c, ex) => (X, Yy) => `<rect x="${X}" y="${Yy - fsz * .9}" width="${fsz * 1.3}" height="${fsz * 1.05}" fill="${c}" ${ex || 'stroke="#000"'}/>`;
  P.RANKS.forEach((n, i) => put(box(GATE[i]), i ? n : '所有人（大門）')); x = 40; Y += fsz * 1.9;
  put(box('#5a5560', 'stroke="#ffcf5a" stroke-width="2.4" stroke-dasharray="7 4"'), '員工門（不開放）'); put(box('#5a5560', 'stroke="#ff9df0" stroke-width="2.4" stroke-dasharray="3 3"'), '包廂暗門'); put(box('#b5543a', 'stroke="#ffcf9f" stroke-width="2" stroke-dasharray="4 3"'), '鬆動的磚'); put(box('none', 'stroke="#fff" stroke-dasharray="4 4"'), '通道（沒有門）'); put(box('#0f1a2a', 'stroke="#5ff0c0" stroke-width="3"'), '通往別層樓'); put(box('#0f1a2a', 'stroke="#ffcf5a" stroke-width="3"'), '通往別層樓（員工）');
  put((X, Yy) => `<circle cx="${X + fsz * .6}" cy="${Yy - fsz * .36}" r="${fsz * .42}" fill="#ffe08a" stroke="#000"/>`, 'NPC'); put((X, Yy) => `<circle cx="${X + fsz * .6}" cy="${Yy - fsz * .36}" r="${fsz * .42}" fill="#ff6a5a" stroke="#000"/>`, '警衛');
  return { s: o.join(''), h: Y - y + fsz };
}
function page(F, k, sub) {
  const M = 40, top = 74, w = F.w * k + M * 2, L = legend(0, w, Math.max(18, k * .95)), o = [`<text x="${M}" y="46" font-size="34" fill="#ffe3a0">賭場　${F.name}</text><text x="${M + 190 + F.name.length * 34}" y="45" font-size="20" fill="#bdb6c8">${sub}</text>`]; let h = top + F.rows * k;
  o.push(`<g transform="translate(${M} ${top - F.y0 * k})">${svgFloor(F, k)}`); for (let x = 0; x <= F.w; x += 10) o.push(`<path d="M${x * k} ${F.y0 * k}v${F.rows * k}" stroke="#fff" opacity=".07"/><text x="${x * k}" y="${F.y0 * k - 6}" font-size="14" fill="#8d86a0" text-anchor="middle">${x}</text>`); for (let y = Math.ceil(F.y0 / 10) * 10; y <= F.h; y += 10) o.push(`<path d="M0 ${y * k}h${F.w * k}" stroke="#fff" opacity=".07"/><text x="-7" y="${y * k + 5}" font-size="14" fill="#8d86a0" text-anchor="end">${y}</text>`); o.push('</g>');
  o.push(`<g transform="translate(0 ${h + 14})">${L.s}</g>`); h = Math.ceil(h + 14 + L.h + 10); return { w: Math.ceil(w), h, svg: o.join('') };
}
function overview() {      // 四層的位置、怎麼連
  const k = 8, M = 40, top = 74, w = P.W * k + M * 2, h = top + P.H * k + 60, o = [`<text x="${M}" y="46" font-size="34" fill="#ffe3a0">賭場　四層怎麼連</text><text x="${M + 340}" y="45" font-size="20" fill="#bdb6c8">四層緊貼著排大約 260×150 格，遊戲裡樓層之間再拉開；遊戲裡只畫、也只傳現在這一層</text><g transform="translate(${M} ${top})"><rect width="${P.W * k}" height="${P.H * k}" fill="#0a0910" stroke="#3a3548" stroke-width="2"/>`];
  const col = { stairs: '#ffd34d', lift: '#5ff0c0', stafflift: '#ff9f5a', staffstairs: '#ff9f5a', vent: '#8fb8ff', jump: '#ff8fd2', under: '#ffffff', ringstairs: '#c79aff', cellar: '#ff9f5a', crypt: '#d3dae2', dumb: '#7dff9a', sewer: '#8fb8ff', gvent: '#8fb8ff' }, nm = { stairs: '大樓梯', lift: '專用電梯（四層都停，每一層要的等級不同）', stafflift: '員工電梯', staffstairs: '員工樓梯', vent: '通風口（只能下）', jump: '從迴廊跳下去（只能下）', under: '外場、酒吧往地下', sewer: '下水道、通風口、地窖、送餐梯' }, ctr = (f, id) => { const F = P.floors.find((q) => q.id === f), l = F.links.find((q) => q.id === id), r = l ? l.r : [74, 65, 75, 66]; return [(F.at[0] + (r[0] + r[2] + 1) / 2) * k, (F.at[1] + (r[1] + r[3] + 1) / 2) * k]; };
  for (const F of P.floors) o.push(`<g transform="translate(${F.at[0] * k} ${F.at[1] * k})">${svgFloor(F, k, true)}<rect y="${F.y0 * k}" width="${F.w * k}" height="${F.rows * k}" fill="none" stroke="#f2c94c" stroke-width="2"/><text x="${F.id === 'G' ? 0 : F.w * k / 2}" y="${F.id === 'G' ? F.y0 * k - 14 : F.id === 'R' ? F.h * k * .47 : F.id === '2' ? F.h * k * .7 : F.h * k * .93}" font-size="${F.id === 'G' ? 32 : 28}" fill="#fff" ${F.id === 'G' ? '' : 'text-anchor="middle"'} paint-order="stroke" stroke="#0b0910" stroke-width="8">${F.name} ${F.w}×${F.rows}</text></g>`);
  for (const t of P.TRAVEL) { if (t.id === 'lift' && !(t.a[0] === 'G')) continue; if (t.id === 'stafflift' && t.a[0] !== 'G') continue; const a = ctr(...t.a), b = ctr(...t.b), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2 - Math.min(90, Math.abs(a[0] - b[0]) * .12); o.push(`<path d="M${a}Q${mx} ${my} ${b}" fill="none" stroke="#0b0910" stroke-width="8" opacity=".6"/><path d="M${a}Q${mx} ${my} ${b}" fill="none" stroke="${col[t.id]}" stroke-width="4" ${t.one ? 'stroke-dasharray="10 7"' : ''}/>`); for (const p of [a, b]) o.push(`<circle cx="${p[0]}" cy="${p[1]}" r="8" fill="${col[t.id]}" stroke="#0b0910" stroke-width="3"/>`); }
  o.push('</g>'); let x = M; for (const i of ['stairs', 'lift', 'stafflift', 'vent', 'jump', 'under', 'sewer']) { const s = i === 'stafflift' ? '員工電梯、員工樓梯' : nm[i]; o.push(`<path d="M${x} ${h - 26}h34" stroke="${col[i]}" stroke-width="5" ${i === 'vent' || i === 'jump' ? 'stroke-dasharray="10 7"' : ''}/><text x="${x + 42}" y="${h - 19}" font-size="20" fill="#eee">${s}</text>`); x += 42 + [...s].length * 20 + 34; }
  return { w, h, svg: o.join('') };
}
const by = Object.fromEntries(P.floors.map((F) => [F.id, F])), jobs = [['1-地面層', page(by.G, 15, '150×138 格（往北多 28 排；1 格 = 16 px，衝刺 1 秒約 7.8 格）')], ['2-二樓', page(by['2'], 26, '70×54 格')], ['3-頂樓', page(by.R, 38, '40×33 格')], ['4-地下室', page(by.B, 21, '112×56 格')], ['5-四層怎麼連', overview()]];
const exe = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => fs.existsSync(p)), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'casino-')); if (!exe) { console.error('找不到 Edge 或 Chrome'); process.exit(1); }
Promise.all(jobs.map(([n, p], i) => new Promise((ok, no) => {
  const html = path.join(tmp, i + '.html'), png = path.join(out, 'plan-' + n + '.png'); fs.writeFileSync(html, `<!DOCTYPE html><meta charset="utf-8"><style>${css}</style><svg xmlns="http://www.w3.org/2000/svg" width="${p.w}" height="${p.h}" style="display:block">${p.svg}</svg>`);
  const c = spawn(exe, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--user-data-dir=' + path.join(tmp, 'u' + i), '--window-size=' + p.w + ',' + p.h, '--screenshot=' + png, 'file:///' + html.replace(/\\/g, '/')], { stdio: 'ignore' }); c.on('exit', (e) => { if (e || !fs.existsSync(png)) return no(new Error(n + ' 沒畫出來（' + e + '）')); console.log(png + '　' + p.w + '×' + p.h); ok(); });
}))).then(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }), (e) => { console.error(e.message); process.exit(1); });
