'use strict';
/*
 * PIXEL ARENA - 特效新舊對照展示頁（V0.30，開發用的小工具，不是遊戲的一部分）
 *
 *   node tools/fx-demo.js [連接埠]        然後用瀏覽器開 http://localhost:3399
 *
 * 左邊是改之前的遊戲（從 git 取出 REV 那一版的整個前端和對戰程式，不是另外畫的示意圖），右邊是現在這個資料夾的遊戲。
 * 兩邊各跑一份真的單機模式，外層用同一個假時鐘、同一組亂數、同一份按鍵一格一格推進，所以同一招會同時播放，也可以放慢或逐格看。
 *
 * 遊戲本體不會載入這裡的任何檔案（index.html 沒有引用、server/index.js 也不提供 tools/），所以不影響玩家。
 */
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const { execFileSync } = require('child_process');

const REV = 'fd70e4c';                                    // 改之前的最後一版（V0.28.0）
const ROOT = path.join(__dirname, '..'), HERE = path.join(__dirname, 'fx-demo');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

// 取出舊版（只做一次，放在系統的暫存資料夾）
function oldRoot() {
  const dir = path.join(os.tmpdir(), 'pixel-arena-fx-demo-' + REV), done = path.join(dir, '.done');
  if (fs.existsSync(done)) return dir;
  fs.mkdirSync(dir, { recursive: true });
  const tar = path.join(dir, 'old.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', tar, REV, 'public', 'shared', 'server', 'tools'], { cwd: ROOT });
  execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe') : 'tar', ['-xf', 'old.tar'], { cwd: dir });
  fs.unlinkSync(tar); fs.writeFileSync(done, REV);
  return dir;
}

const sims = {};
function sim(root) { return sims[root] || (sims[root] = require(path.join(root, 'tools', 'solo-bundle.js')).bundle(root)); }

function page(root, side) {
  return fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8')
    .replace(/(src|href)="\/shared\//g, '$1="/' + side + '/shared/')
    .replace('<head>', '<head><script>window.PA_SOLO = true; window.PA_SOLO_SIM_URL = "/' + side + '/sim.js";</script><script src="/shim.js"></script>');
}

function handler(roots) {
  return (req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]), send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    try {
      if (p === '/') return send(200, TYPES['.html'], fs.readFileSync(path.join(HERE, 'index.html')));
      if (p === '/shim.js' || p === '/moves.js') return send(200, TYPES['.js'], fs.readFileSync(path.join(HERE, p)));
      const m = /^\/(old|new)\/(.*)$/.exec(p);
      if (!m) return send(404, 'text/plain', '404');
      const root = roots[m[1]];
      if (!m[2]) return send(200, TYPES['.html'], page(root, m[1]));
      if (m[2] === 'sim.js') return send(200, TYPES['.js'], sim(root));
      const base = path.join(root, m[2].startsWith('shared/') ? '' : 'public'), f = path.join(base, m[2]);
      if (!f.startsWith(base + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) return send(404, 'text/plain', '404');
      return send(200, TYPES[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
    } catch (e) { return send(500, 'text/plain; charset=utf-8', String(e && e.stack || e)); }
  };
}

function start(port) {
  const roots = { old: oldRoot(), new: ROOT };
  return new Promise((ok, no) => { const s = http.createServer(handler(roots)); s.on('error', no); s.listen(port, '127.0.0.1', () => ok(s)); });
}

module.exports = { start, REV, oldRoot };
if (require.main === module) {
  start(Number(process.argv[2]) || 3399).then((s) => console.log('特效新舊對照：http://localhost:' + s.address().port + '（按 Ctrl+C 結束）'), (e) => { console.error('開不起來：' + e.message); process.exit(1); });
}
