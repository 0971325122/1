'use strict';
/*
 * PIXEL ARENA - 把前端打包好、壓縮好（V0.74）。部署時自動跑（package.json 的 postinstall），也可以手動：npm run build:web
 *   產生 dist/web/（不進 git）：packs 的內容、每個檔案縮過的版本、各一份 .br 和 .gz，還有 manifest.json。
 * server/index.js 開起來的時候比對原始檔：和打包時一模一樣才用打包好的，改過任何一個就照舊送原始檔——所以開發的時候不用管這個，也不會看到舊的東西。
 * 要 esbuild（只用來拿掉註解和空白，名字都不動，出錯時看得懂）；沒有裝就不打包，網站照樣能開。
 * 只讀 index.html、public/、shared/ 和單機版的對戰程式（tools/solo-bundle.js）；docs/ 不會碰到，讀到別的地方會直接停下來。
 */
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), OUT = process.env.PA_WEB_DIR ? path.resolve(process.env.PA_WEB_DIR) : path.join(ROOT, 'dist', 'web');      // PA_WEB_DIR：測試用，放到別的地方
const Q = Math.max(1, Math.min(11, +process.env.WEB_Q || 11));      // 壓多用力：部署用最高；自己測試可以 WEB_Q=4，快很多、大一兩成
const sha = (b) => crypto.createHash('sha1').update(b).digest('base64url').slice(0, 16);

// 網址 → 原始檔。只准 public/、shared/
function fileOf(url) {
  const f = url.startsWith('/shared/') ? path.join(ROOT, url.slice(1)) : path.join(ROOT, 'public', url.slice(1)), ok = [path.join(ROOT, 'public') + path.sep, path.join(ROOT, 'shared') + path.sep];
  if (!ok.some((d) => f.startsWith(d))) throw new Error('不能打包這個檔案：' + url); return f;
}
function walk(dir, url, out) { for (const d of fs.readdirSync(dir, { withFileTypes: true })) { if (d.name[0] === '.') continue; const u = url + '/' + d.name; if (d.isDirectory()) walk(path.join(dir, d.name), u, out); else out.push(u); } return out; }
const stamp = (f) => { const s = fs.statSync(f); return s.size + ':' + Math.round(s.mtimeMs); };
const sources = () => walk(path.join(ROOT, 'public'), '', []).concat(walk(path.join(ROOT, 'shared'), '/shared', [])).sort();
// 單機版的對戰程式用到的伺服器檔案，也算在「有沒有改過」裡
const simSources = () => require('./solo-bundle.js').collect(ROOT).filter(([r]) => r.startsWith('/server/')).map(([, f]) => f);

// index.html 裡的程式分到每一包
function plan() {
  const P = require('./packs.js'), html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8'), tags = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]), abs = (f) => (f[0] === '/' ? f : '/' + f), late = new Map(), at = tags.indexOf(P.BATTLE_FROM);
  if (at < 0) throw new Error('index.html 裡沒有 ' + P.BATTLE_FROM);
  const own = (f, p) => { if (tags.indexOf(f) < 0) throw new Error('index.html 裡沒有 ' + f + '（tools/packs.js 的 ' + p + '）'); if (late.has(f)) throw new Error(f + ' 同時在 ' + late.get(f) + ' 和 ' + p); late.set(f, p); };
  for (const k in P.MODES) P.MODES[k].js.forEach((f) => own(f, k)); for (const k in P.CHARS) P.CHARS[k].px.concat(P.CHARS[k].fx).forEach((f) => own(f, 'c-' + k));
  const packs = { core: tags.slice(0, at).filter((f) => !late.has(f)).map(abs), battle: tags.slice(at).filter((f) => !late.has(f)).map(abs) }, px = {};
  for (const k in P.MODES) packs[k] = tags.filter((f) => late.get(f) === k).map(abs);      // 先後照 index.html
  for (const k in P.CHARS) { px['c-' + k] = P.CHARS[k].px.map(abs); packs['c-' + k] = P.CHARS[k].fx.map(abs); }
  return { P, html, packs, px, worker: ['/js/atlas.js', '/js/quartworker.js'] };
}

function build(log) {
  const es = require('esbuild'), t0 = Date.now(), pl = plan(), files = {}, src = {}, min = new Map();
  fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
  const shrink = (code, loader) => es.transformSync(code, { loader, minifyWhitespace: true, minifySyntax: true, charset: 'utf8', legalComments: 'none' }).code;
  const js = (u) => { if (!min.has(u)) min.set(u, shrink(fs.readFileSync(fileOf(u), 'utf8'), 'js')); return min.get(u); };
  let n = 0;
  function put(url, buf, squeeze) {
    const h = sha(buf), name = String(n++), e = { h, n: buf.length, f: name }; fs.writeFileSync(path.join(OUT, name), buf);
    if (squeeze) {
      const br = zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: Q, [zlib.constants.BROTLI_PARAM_LGWIN]: 22, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length } }), gz = zlib.gzipSync(buf, { level: Math.min(9, Q) });
      if (br.length < buf.length * 0.95) { fs.writeFileSync(path.join(OUT, name + '.br'), br); fs.writeFileSync(path.join(OUT, name + '.gz'), gz); e.br = br.length; e.gz = gz.length; }
    }
    files[url] = e; return url + '?v=' + h;
  }
  // 單獨送的程式：背景執行緒要的。其他的都在包裡。圖、動畫、錄音本來就壓過了：不複製，只記版本（own = 直接送原始檔）
  const ART = require('../public/js/atlas.js').FILES.concat('mikoart.js', 'goliathart.js', 'titanart.js'), alone = new Set(ART.concat('residue.js', 'tailart.js', 'serpentstand.js', 'closeup.js').map((f) => '/js/' + f).concat(...Object.values(pl.px)));
  for (const u of sources()) {
    const raw = fs.readFileSync(fileOf(u)), ext = path.extname(u); src[u] = sha(raw);
    if (alone.has(u)) put(u, Buffer.from(js(u)), true); else if (!/^\.(js|css|html|txt)$/.test(ext)) files[u] = { h: src[u], n: raw.length, own: 1 };
  }
  for (const f of simSources()) src['@' + path.basename(f)] = sha(fs.readFileSync(f));
  const url = {}, join = (name, list) => (list.length ? put('/p/' + name + '.js', Buffer.from(list.map(js).join(';\n')), true) : null), one = (u) => u + '?v=' + files[u].h;
  for (const k in pl.packs) url[k] = join(k, pl.packs[k]); const worker = join('worker', pl.worker), sim = put('/p/sim.js', Buffer.from(shrink(require('./solo-bundle.js').bundle(ROOT), 'js')), true);
  const sheets = [...pl.html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map((m) => '/' + m[1]), css = put('/p/style.css', Buffer.from(sheets.map((u) => shrink(fs.readFileSync(fileOf(u), 'utf8'), 'css')).join('\n')), true);

  // 網頁要知道的：每一包的網址、哪個模式和角色要哪幾包、其他檔案帶版本號的網址
  const C = require('../shared/characters.js').list, P = pl.P, M = { packs: {}, modes: {}, chars: {}, px: {}, urls: {}, worker };
  for (const k in P.MODES) { M.packs[k] = [url[k]]; P.MODES[k].modes.forEach((m) => { M.modes[m] = (M.modes[m] || []).concat(k); }); }
  for (const k in P.CHARS) M.packs['c-' + k] = pl.px['c-' + k].map(one).concat(url['c-' + k] || []);
  const of = (id) => { const c = P.CHARS[id]; return c ? (c.with ? of(c.with) : []).concat('c-' + id) : []; };
  for (const c of C) { const l = of(c.id).concat(c.base && c.base !== c.id ? of(c.base) : []); if (l.length) M.chars[c.idx] = [...new Set(l)]; }
  if (P.MODES.boss) M.modes.boss = M.modes.boss.concat(...C.filter((c) => c.boss).map((c) => of(c.base || c.id))).filter((x, i, a) => a.indexOf(x) === i);      // Boss 是誰要進場才知道
  for (const f of ART) M.px[f] = one('/js/' + f);      // 背景執行緒要載的
  for (const u in files) if (!/^\/p\/|^\/shared\/|\.css$/.test(u) && (!/\.js$/.test(u) || /\/(residue|tailart|serpentstand|closeup)\.js$/.test(u))) M.urls[u] = one(u);
  const tag = '<script>window.PA_PACKS=' + JSON.stringify(M).replace(/</g, '\\u003c') + ';window.PA_SOLO_SIM_URL=' + JSON.stringify(sim) + '</script>\n  <script src="' + url.core + '"></script>\n  <script src="' + url.battle + '"></script>';
  let first = true, sheet = true, html = pl.html.replace(/[ \t]*<link rel="stylesheet" href="[^"]+">\r?\n/g, () => { if (!sheet) return ''; sheet = false; return '  <link rel="stylesheet" href="' + css + '">\n  <link rel="preload" as="script" href="' + url.core + '">\n  <link rel="preload" as="script" href="' + url.battle + '">\n'; });
  html = html.replace(/[ \t]*<script src="[^"]+"><\/script>\r?\n?/g, () => { if (!first) return ''; first = false; return '  ' + tag + '\n'; });
  put('/index.html', Buffer.from(html), true);
  const stat = {}; for (const u in src) stat[u] = stamp(u[0] === '@' ? path.join(ROOT, 'server', u.slice(1)) : fileOf(u));
  fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify({ made: 1, src, stat, files }));
  if (log) { const K = (u) => (files[u].br / 1024).toFixed(0) + ' KB'; log('前端打包好了（' + ((Date.now() - t0) / 1000).toFixed(1) + ' 秒）：' + ['core', 'battle', ...Object.keys(P.MODES)].map((k) => k + ' ' + K('/p/' + k + '.js')).join('、') + '、角色 ' + (Object.keys(P.CHARS).reduce((a, k) => a + pl.px['c-' + k].reduce((b, u) => b + files[u].br, 0) + (files['/p/c-' + k + '.js'] || { br: 0 }).br, 0) / 1024).toFixed(0) + ' KB、單機 ' + K('/p/sim.js')); }
  return { files, M };
}
// 打包好的還能不能用：每個原始檔都和打包時一樣。大小和修改時間都沒變就當作一樣；變了才真的讀內容來比（免費主機的 CPU 很少，開機時不要每個檔都讀一遍）
function open() {
  let m; try { m = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8')); } catch (e) { return null; }
  try {
    const now = sources(), sims = simSources(); if (now.length + sims.length !== Object.keys(m.src).length) return { stale: '檔案數量不一樣' };
    const same = (u, f) => m.src[u] && ((m.stat && m.stat[u] === stamp(f)) || m.src[u] === sha(fs.readFileSync(f)));
    for (const u of now) if (!same(u, fileOf(u))) return { stale: u }; for (const f of sims) if (!same('@' + path.basename(f), f)) return { stale: path.basename(f) };
  } catch (e) { return { stale: e.message }; }
  return { dir: OUT, files: m.files };
}
// 裝套件的時候自動跑：打包不成也不要讓部署失敗，伺服器會改送原始檔
function auto() { try { build(console.log); return true; } catch (e) { fs.rmSync(OUT, { recursive: true, force: true }); console.error('前端沒有打包（伺服器會改送原始檔）：' + e.message); return false; } }
module.exports = { build, open, plan, auto, OUT };
if (require.main === module && !auto()) process.exit(1);
