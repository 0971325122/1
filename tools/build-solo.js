'use strict';
/*
 * PIXEL ARENA - 做出不需要伺服器的單機版（V0.2.2）
 *
 *   node tools/build-solo.js [輸出資料夾]        （預設 dist/；也可以用 npm run build:solo）
 *
 * 產生兩種，內容一樣，都不需要 Node、資料庫或網路：
 *   dist/solo/                 index.html ＋ css/、js/、shared/、solo/sim.js
 *                              整個資料夾放到任何靜態網站（GitHub Pages、Netlify 之類）就能玩，
 *                              電腦上也可以直接用瀏覽器打開 index.html。
 *   dist/pixel-arena-solo.html 所有東西塞進同一個 HTML 檔：傳到手機上用瀏覽器打開就能玩。
 *
 * 做法：照 public/index.html 的順序收集樣式和程式，前面加上
 *   window.PA_SOLO = true（直接進單機模式、沒有「回到線上對戰」）和 tools/solo-bundle.js 打包的對戰程式。
 * 改了 public/、shared/、server/ 的程式之後，重新跑一次這支就會更新。
 * 之後裝上技能模組庫（它會在 index.html 加 script、在 shared/ 和 server/ 加檔案）也照樣適用。
 */
const fs = require('fs');
const path = require('path');
const { bundle } = require('./solo-bundle.js');

const TITLE = 'PIXEL ARENA 單機模式';
const DESC = 'PIXEL ARENA 單機模式：一個人在瀏覽器裡跟電腦對手打的像素風俯視角射擊對戰，不需要網路';
const SEARCH = 'PIXEL ARENA 單機模式：在瀏覽器裡跟 1 到 15 名電腦對手對打的俯視角像素射擊遊戲，不需要網路。' +
  '可以選電腦對手的數量和難度、五種模式和五張地圖，用鍵盤滑鼠或手機的觸控搖桿移動、開槍、出拳、放技能和丟手榴彈。' +
  '深色背景、像素美術的競技場射擊遊戲（top-down arena shooter）。';

// 把 index.html 裡的 src / href 換成實際的檔案
function fileFor(root, ref) {
  const clean = ref.split(/[?#]/)[0];
  if (clean.startsWith('/shared/')) return path.join(root, clean);
  return path.join(root, 'public', clean.replace(/^\//, ''));
}
// 輸出資料夾裡的相對路徑（/shared/x.js → shared/x.js）
function relFor(ref) { return ref.split(/[?#]/)[0].replace(/^\//, ''); }

// 放進 <script> 或 <style> 裡面時，不能讓內容提早結束標籤
function inlineSafe(src, tag) {
  return src.replace(new RegExp('</(' + tag + ')', 'gi'), '<\\/$1').replace(/<!--/g, '<\\!--');
}

function attrEsc(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }

// 讀 index.html，改成單機版的標題與開頭；回傳 HTML 和用到的樣式、程式
function prepare(root) {
  let html = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  const styles = [], scripts = [];
  html.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (m, href) => { styles.push(href); return m; });
  html.replace(/<script\s+src="([^"]+)"\s*><\/script>/g, (m, src) => { scripts.push(src); return m; });
  if (!scripts.length) throw new Error('index.html 裡找不到 <script src>');
  if (scripts.indexOf('js/solo.js') < 0) throw new Error('index.html 沒有載入 js/solo.js（需要 V0.2.2 以上）');
  for (const ref of styles.concat(scripts)) if (!fs.existsSync(fileFor(root, ref))) throw new Error('找不到 ' + ref);

  html = html.replace(/<title>[^<]*<\/title>/, '<title>' + TITLE + '</title>\n  <meta name="claude:search" content="' + attrEsc(SEARCH) + '">');
  html = html.replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="' + attrEsc(DESC) + '">');
  // 原本給「前端和伺服器不在同一個網域」用的設定：單機版用不到
  html = html.replace(/\s*<!-- 如果前端和伺服器不在同一個網域[^>]*-->\s*<script>window\.PA_SERVER_URL[^<]*<\/script>/, '');
  return { html, styles, scripts };
}

const SOLO_FLAG = '<script>window.PA_SOLO = true;   /* 單機版：直接進單機模式，不連任何伺服器 */</script>';

// 多個檔案的版本：dist/solo/
function buildFolder(root, outDir) {
  const { html, styles, scripts } = prepare(root);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const copy = (ref) => {
    const dest = path.join(outDir, relFor(ref));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(fileFor(root, ref), dest);
  };
  styles.forEach(copy);
  scripts.forEach(copy);
  fs.cpSync(path.join(root, 'public', 'art'), path.join(outDir, 'art'), { recursive: true });      // 選角用的角色圖（V0.55）；單一檔案的版本不帶，當場算
  fs.cpSync(path.join(root, 'public', 'audio'), path.join(outDir, 'audio'), { recursive: true });      // 神父的樂曲（V0.40.2）和出處；單一檔案的版本不帶，播合成的
  fs.mkdirSync(path.join(outDir, 'solo'), { recursive: true });
  const sim = bundle(root);
  fs.writeFileSync(path.join(outDir, 'solo', 'sim.js'), sim);

  let out = html;
  out = out.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (m, href) => '<link rel="stylesheet" href="' + relFor(href) + '">');
  let first = true;
  out = out.replace(/<script\s+src="([^"]+)"\s*><\/script>/g, (m, src) => {
    const tag = '<script src="' + relFor(src) + '"></script>';
    if (!first) return tag;
    first = false;
    return SOLO_FLAG + '\n  <script src="solo/sim.js"></script>\n  ' + tag;
  });
  fs.writeFileSync(path.join(outDir, 'index.html'), out);
  return { dir: outDir, files: styles.length + scripts.length + 2, simBytes: Buffer.byteLength(sim) };
}

// 單一檔案的版本：dist/pixel-arena-solo.html
function buildSingle(root, outFile) {
  const { html, styles } = prepare(root);
  let out = html;
  out = out.replace(/<link\s+rel="stylesheet"\s+href="([^"]+)"\s*\/?>/g, (m, href) =>
    '<style>/* ' + relFor(href) + ' */\n' + inlineSafe(fs.readFileSync(fileFor(root, href), 'utf8'), 'style') + '\n</style>');
  let first = true;
  out = out.replace(/<script\s+src="([^"]+)"\s*><\/script>/g, (m, src) => {
    const tag = '<script>/* ' + relFor(src) + ' */\n' + inlineSafe(fs.readFileSync(fileFor(root, src), 'utf8'), 'script') + '\n</script>';
    if (!first) return tag;
    first = false;
    return SOLO_FLAG + '\n<script>/* solo/sim.js */\n' + inlineSafe(bundle(root), 'script') + '\n</script>\n' + tag;
  });
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, out);
  return { file: outFile, bytes: Buffer.byteLength(out), styles: styles.length };
}

function build(root, outBase) {
  root = root || path.join(__dirname, '..');
  outBase = outBase || path.join(root, 'dist');
  const folder = buildFolder(root, path.join(outBase, 'solo'));
  const single = buildSingle(root, path.join(outBase, 'pixel-arena-solo.html'));
  return { folder, single };
}

module.exports = { build, buildFolder, buildSingle, prepare, TITLE };

if (require.main === module) {
  const root = path.join(__dirname, '..');
  const out = process.argv[2] ? path.resolve(process.argv[2]) : path.join(root, 'dist');
  const r = build(root, out);
  console.log('單機版（資料夾）：' + path.relative(process.cwd(), r.folder.dir) + '/index.html，' + r.folder.files + ' 個檔案（對戰程式 ' + Math.round(r.folder.simBytes / 1024) + ' KB）');
  console.log('單機版（單一檔案）：' + path.relative(process.cwd(), r.single.file) + '，' + Math.round(r.single.bytes / 1024) + ' KB');
}
