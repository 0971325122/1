'use strict';
/*
 * PIXEL ARENA - 樂團指揮的試聽頁（V0.48，開發用的小工具，不是遊戲的一部分）
 *
 *   node tools/listen.js [連接埠]          然後用瀏覽器開 http://localhost:3398
 *   node tools/listen.js --out 檔名.html    做成單一檔案（錄音、程式都包在裡面，不用開伺服器）
 *
 * 用的就是遊戲那一份 public/js/score.js、shared/beats.js 和 public/audio/ 的錄音，所以聽到的、看到的拍點和遊戲裡一樣。
 */
const fs = require('fs'), path = require('path'), http = require('http');
const ROOT = path.join(__dirname, '..'), rd = (p) => fs.readFileSync(path.join(ROOT, p));

function page() {
  const FILES = require('../public/js/score.js').FILES, data = {}; for (const F of FILES.slice(1)) if (F.len && fs.existsSync(path.join(ROOT, 'public', F.src))) data[F.src] = rd('public/' + F.src).toString('base64');
  const js = (s) => String(s).replace(/<\/script/gi, '<\\/script');
  return rd('tools/listen/index.html').toString('utf8').replace('/*SCRIPTS*/', () => 'window.PA = {}; window.AUDIO = ' + JSON.stringify(data) + ';\n' + js(rd('shared/beats.js')) + '\n' + js(rd('public/js/score.js')));
}
if (require.main === module) {
  const a = process.argv.slice(2), o = a.indexOf('--out');
  if (o >= 0) { fs.writeFileSync(a[o + 1], page()); console.log(a[o + 1], (fs.statSync(a[o + 1]).size / 1024).toFixed(0) + ' KB'); }
  else { const port = +a[0] || 3398; http.createServer((q, r) => { if (q.url !== '/') { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); r.end(page()); }).listen(port, '127.0.0.1', () => console.log('試聽頁： http://localhost:' + port + '/')); }
}
module.exports = { page };
