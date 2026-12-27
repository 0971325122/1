'use strict';
/*
 * PIXEL ARENA - 畫「每一種定位打起來的時候實際站在哪裡」（V0.49）。不開伺服器，用 tools/bots-team.js 的對戰跑出來。
 *
 *   node tools/bots-post.js <輸出.html> [場數 60] [種子 1] [規則 meet] [陣容 mix4] [A 的難度 nightmare] [B 的難度 nightmare+norole]
 *
 * 上半：把「其他隊友的中間」放在圓心、敵人的中間轉到右邊，每種定位各一張（真人的「玩家」不算），顏色越深 = 越常站在那裡。
 * 下半：真的地圖上的幾場架，每個人這一場走過的路，圓點 = 打到一半的那一刻站的地方。
 * 只算 A 隊、還活著、兩隊都還有人、離敵人 320 px 以內、而且這三秒有人受傷（真的在打）的時候，每 0.2 秒記一次。退下去補血的人也算在裡面。
 */
const fs = require('fs'), path = require('path');
const Team = require('./bots-team.js'), Roles = require('../shared/roles.js'), Tool = require('./bots.js');

const [out, n = 60, seed = 1, rule = 'meet', cast = 'mix4', A = 'nightmare', B = 'nightmare+norole'] = process.argv.slice(2);
if (!out) { console.log('用法：node tools/bots-post.js <輸出.html> [場數] [種子] [規則] [陣容] [A] [B]'); process.exit(1); }
const COL = { tank: '#8fb7e8', raid: '#ff9a5c', carry: '#ff7480', control: '#6fd8b4', support: '#f0d27a', scout: '#c9a2ff', chief: '#f4f0e2', special: '#b9d86a' }, KINDS = Roles.LIST.filter((k) => k !== 'man');
const R = 210, CELL = 14, W = Math.ceil(2 * R / CELL), grid = {}, sum = {}, SHOW = 4, fights = []; for (const k of KINDS) { grid[k] = new Float64Array(W * W); sum[k] = { n: 0, x: 0, y: 0, near: 0, lone: 0 }; }
const mid = (l) => { let x = 0, y = 0; for (const o of l) { x += o.p.x; y += o.p.y; } return { x: x / l.length, y: y / l.length }; };
const ctx = Tool.context();
let map = null;
for (let g = 0; g < +n; g++) {
  const F = { t: 0, rows: [], who: null }; let hot = -1e9; ctx.watch = (room, P, k) => {
    for (const e of room.events) if (e[0] === 'hit' && e[3] > 0) hot = k; if (k % 6 || k - hot > 90 || room.match.state !== 1) return; map = room.map; const us = P.filter((o) => !o.side && o.p.alive), them = P.filter((o) => o.side && o.p.alive); if (!us.length || !them.length) return;
    const e = mid(them); let any = false;
    for (const o of us) {
      const rest = us.filter((q) => q !== o); if (!rest.length) continue; const c = mid(rest), a = Math.atan2(e.y - c.y, e.x - c.x), cs = Math.cos(-a), sn = Math.sin(-a);
      let d = 1e9; for (const q of them) d = Math.min(d, Math.hypot(q.p.x - o.p.x, q.p.y - o.p.y)); if (d > 320) continue; any = true;
      const k0 = Roles.of(o.p.chr, room.charBits ? room.charBits(o.p) : 0, 0).main, dx = o.p.x - c.x, dy = o.p.y - c.y, x = dx * cs - dy * sn, y = dx * sn + dy * cs, i = Math.floor((x + R) / CELL), j = Math.floor((y + R) / CELL), S = sum[k0];
      if (us.length > 1) { if (i >= 0 && j >= 0 && i < W && j < W) grid[k0][j * W + i]++; S.n++; S.x += x; S.y += Math.abs(y); S.near += d; }
    }
    if (any) F.rows.push(P.map((o) => [o.p.x, o.p.y, o.p.alive ? 1 : 0])); if (!F.who) F.who = P.map((o) => ({ side: o.side, name: o.p.chr.name, role: Roles.of(o.p.chr, 0, 0).main }));
  };
  Team.game(ctx, A, B, cast, +seed, g, 0, rule); if (F.rows.length > 25 && F.rows.length < 200) fights.push(F);
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const panel = (k) => {
  const G = grid[k], top = Math.max(...G) || 1, S = sum[k]; let s = `<svg viewBox="0 0 ${2 * R} ${2 * R}" width="226" height="226"><rect width="${2 * R}" height="${2 * R}" fill="#15171e"/>`;
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { const v = G[j * W + i] / top; if (v > 0.02) s += `<rect x="${i * CELL}" y="${j * CELL}" width="${CELL}" height="${CELL}" fill="${COL[k]}" opacity="${Math.pow(v, 0.7).toFixed(2)}"/>`; }
  s += `<path d="M${R} ${R - 8}V${R + 8}M${R - 8} ${R}H${R + 8}" stroke="#fff" stroke-width="2"/><path d="M${2 * R - 60} ${R}h46m-10 -7l10 7l-10 7" stroke="#ff5a5a" stroke-width="3" fill="none"/><text x="${2 * R - 8}" y="${R - 14}" fill="#ff8a8a" font-size="17" text-anchor="end">敵人</text></svg>`;
  return `<figure><figcaption><b style="color:${COL[k]}">${Roles.MAIN[k].name}</b>　離最近的敵人平均 ${S.n ? Math.round(S.near / S.n) : '—'} px，比其他隊友的中間${S.n ? (S.x >= 0 ? '前面 ' : '後面 ') + Math.abs(Math.round(S.x / S.n)) + ' px' : '—'}</figcaption>${s}</figure>`;
};
const scene = (F) => {
  // 挑一刻：我方活著的人最多、彼此最近、離敵人也近；線只畫那一刻前後三秒
  const mine = F.who.map((w, i) => i).filter((i) => !F.who[i].side), foes = F.who.map((w, i) => i).filter((i) => F.who[i].side); let at = 0, bv = -1e9;
  F.rows.forEach((r, i) => { const a = mine.filter((k) => r[k][2]), b = foes.filter((k) => r[k][2]); if (i < 8 || !a.length || !b.length) return; const c = mid(a.map((k) => ({ p: { x: r[k][0], y: r[k][1] } }))), e = mid(b.map((k) => ({ p: { x: r[k][0], y: r[k][1] } }))); let far = 0; for (const k of a.concat(b)) far = Math.max(far, Math.hypot(r[k][0] - (c.x + e.x) / 2, r[k][1] - (c.y + e.y) / 2)); const v = (a.length + b.length) * 100 - far; if (v > bv) { bv = v; at = i; } });
  const half = F.rows[at], live = half.filter((r) => r[2]), span = F.rows.slice(Math.max(0, at - 15), at + 16); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const r of live) { x0 = Math.min(x0, r[0]); x1 = Math.max(x1, r[0]); y0 = Math.min(y0, r[1]); y1 = Math.max(y1, r[1]); }
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, vw = Math.max(300, x1 - x0 + 90, (y1 - y0 + 90) * 1.5), vh = vw / 1.5, z = vw / 300;
  let s = `<svg viewBox="${cx - vw / 2} ${cy - vh / 2} ${vw} ${vh}" width="465" height="310"><rect x="${cx - vw}" y="${cy - vh}" width="${vw * 2}" height="${vh * 2}" fill="#1d2028"/>`;
  for (const r of map.rects) s += `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="#3a3f4e"/>`;
  F.who.forEach((w, i) => { const pts = span.filter((r) => r[i][2]).map((r) => r[i][0].toFixed(0) + ',' + r[i][1].toFixed(0)).join(' '); s += `<polyline points="${pts}" fill="none" stroke="${w.side ? '#767c8c' : COL[w.role]}" stroke-width="${1.2 * z}" opacity="${w.side ? 0.35 : 0.6}"/>`; });
  F.who.forEach((w, i) => { const r = half[i]; if (!r[2]) return; s += `<circle cx="${r[0]}" cy="${r[1]}" r="${5.5 * z}" fill="${w.side ? '#767c8c' : COL[w.role]}" stroke="#000" stroke-width="${z}"/><text x="${r[0]}" y="${r[1] - 9 * z}" fill="${w.side ? '#aeb4c2' : '#fff'}" font-size="${8.5 * z}" text-anchor="middle" paint-order="stroke" stroke="#000" stroke-width="${2.4 * z}">${esc(w.side ? '敵・' + w.name : Roles.MAIN[w.role].name + '・' + w.name)}</text>`; });
  return s + '</svg>';
};
const pickd = fights.filter((F) => new Set(F.who.filter((w) => !w.side).map((w) => w.role)).size >= 3 && F.who.some((w) => !w.side && w.role === 'tank')).slice(0, SHOW), rest = fights.filter((F) => pickd.indexOf(F) < 0);
while (pickd.length < SHOW && rest.length) pickd.push(rest.shift());
fs.writeFileSync(path.resolve(out), `<!doctype html><meta charset="utf-8"><title>各定位實際站的位置</title><style>body{margin:0;padding:18px;width:964px;background:#0e1015;color:#e8eaf0;font:15px/1.5 "Microsoft JhengHei",sans-serif}h2{font-size:18px;margin:6px 0 10px}.g{display:flex;flex-wrap:wrap;gap:14px 18px}figure{margin:0;width:226px}figcaption{font-size:12px;min-height:54px}figcaption b{font-size:16px}.s{display:flex;flex-wrap:wrap;gap:14px 24px}p{color:#9aa1b2;font-size:13px;margin:4px 0 14px}</style><h2>打起來的時候各定位站在哪裡（${n} 場${esc(cast)}）</h2><p>十字 = 其他隊友的中間，敵人在右邊；顏色越深 = 越常站在那裡。</p><div class="g">${KINDS.map(panel).join('')}</div><h2 style="margin-top:22px">真的地圖上的四場架（圓點 = 那一刻站的地方，線 = 前後三秒走過的路，灰色 = 敵人）</h2><div class="s">${pickd.map(scene).join('')}</div>`);
for (const k of KINDS) { const S = sum[k]; console.log(Roles.MAIN[k].name.padEnd(4, '　') + (S.n ? `離最近的敵人 ${Math.round(S.near / S.n)} px　比其他隊友往前 ${Math.round(S.x / S.n)} px　往旁邊 ${Math.round(S.y / S.n)} px　（${S.n} 筆）` : '沒有出場')); }
