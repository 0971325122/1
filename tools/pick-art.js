'use strict';
/*
 * PIXEL ARENA - 把選角畫面要的角色圖事先畫好（V0.55）
 *
 *   node tools/pick-art.js          畫好寫進 public/art/pick.png 和 public/js/pickart.js（每個角色一張頭像、一張站姿）
 *   node tools/pick-art.js --check  只檢查：現在的角色圖和檔案裡的一不一樣（test/pick.js 也會查）
 *
 * 為什麼：頭像原本要先在瀏覽器裡算完整張角色圖才切得出來，14 個正式角色在電腦上要五、六秒，手機更久。
 * 改了任何角色的外觀、加了新角色，都要重跑一次（測試會提醒）。畫的程式就是遊戲裡的那一份（public/js/sprites.js），這裡沒有另外畫。
 */
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const { Canvas, png } = require('./soft-canvas.js');
const ROOT = path.join(__dirname, '..'), PNG = path.join(ROOT, 'public/art/pick.png'), JS = path.join(ROOT, 'public/js/pickart.js');
const FACE = 26, W = 640, H = 360, WIDE = 512;

// 照 index.html 的順序載入到 sprites.js 為止
function load() {
  if (global.PA && global.PA.Sprites) return global.PA;
  const g = global; g.window = g; g.self = g; g.document = { createElement: (t) => { if (t !== 'canvas') throw new Error('這裡只有畫布：' + t); return new Canvas(); } };
  if (!g.localStorage) g.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8'), re = /<script src="([^"]+)"><\/script>/g; let m;
  while ((m = re.exec(html))) { const f = m[1].charAt(0) === '/' ? m[1].slice(1) : 'public/' + m[1]; vm.runInThisContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), { filename: f }); if (/\/sprites\.js$/.test(f)) break; }
  g.PA.Sprites.init(); return g.PA;
}
function box(c) { let x0 = W, y0 = H, x1 = -1, y1 = -1; for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (c.d[(y * c.width + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; }
function render() {
  const PA = load(), list = PA.CHARACTERS.visible(true), at = {}, parts = [];
  for (const c of list) {
    const f = new Canvas(FACE, FACE), b = new Canvas(W, H); PA.Sprites.drawIcon(f, 'char', c.id); PA.Sprites.drawChar(b, c.id, 0, 0, 2, 0, 1);
    const r = box(b); if (r[2] <= 0) throw new Error(c.name + ' 畫出來是空的'); parts.push({ id: c.id, k: 'f', c: f, r: [0, 0, FACE, FACE] }, { id: c.id, k: 'b', c: b, r }); at[c.id] = {};
  }
  // 高的先放，一排一排排
  let x = 0, y = 0, row = 0; for (const p of parts.slice().sort((a, b) => b.r[3] - a.r[3])) { if (x + p.r[2] > WIDE) { x = 0; y += row; row = 0; } p.x = x; p.y = y; x += p.r[2]; row = Math.max(row, p.r[3]); }
  const out = new Canvas(WIDE, y + row), g = out.getContext();
  for (const p of parts) { g.drawImage(p.c, p.r[0], p.r[1], p.r[2], p.r[3], p.x, p.y, p.r[2], p.r[3]); at[p.id][p.k] = p.k === 'f' ? [p.x, p.y] : [p.x, p.y, p.r[2], p.r[3]]; }
  return { w: out.width, h: out.height, d: out.d, at, hash: crypto.createHash('sha1').update(out.d).update(JSON.stringify(at)).digest('hex').slice(0, 12) };
}
function saved() { try { return (/hash: '([0-9a-f]+)'/.exec(fs.readFileSync(JS, 'utf8')) || [])[1] || ''; } catch (e) { return ''; } }
module.exports = { render, saved, PNG, JS };

if (require.main === module) {
  const t = Date.now(), r = render();
  if (process.argv.includes('--check')) { const ok = saved() === r.hash; console.log(ok ? '選角用的角色圖是最新的' : '角色圖變了：請重跑 node tools/pick-art.js'); process.exit(ok ? 0 : 1); }
  const file = png(r.w, r.h, r.d); fs.mkdirSync(path.dirname(PNG), { recursive: true }); fs.writeFileSync(PNG, file);
  fs.writeFileSync(JS, '/*\n * PIXEL ARENA - 選角畫面用的角色圖在 public/art/pick.png 的哪裡。這個檔案是 tools/pick-art.js 產生的，不要手改；改了角色的外觀就重跑一次。\n *   at[角色]：f = 頭像（' + FACE + '×' + FACE + '）的左上角、b = 站姿 [x, y, 寬, 高]\n */\n(function () {\n  \'use strict\';\n  var PA = window.PA = window.PA || {};\n  PA.PickArt = { url: \'art/pick.png?' + r.hash + '\', hash: \'' + r.hash + '\', face: ' + FACE + ', at: ' + JSON.stringify(r.at) + ' };\n})();\n');
  console.log(Object.keys(r.at).length + ' 個角色，' + r.w + '×' + r.h + '，' + (file.length / 1024).toFixed(1) + ' KB，' + ((Date.now() - t) / 1000).toFixed(1) + ' 秒');
}
