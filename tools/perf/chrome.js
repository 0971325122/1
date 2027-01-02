'use strict';
/*
 * PIXEL ARENA - 量效能用的瀏覽器驅動（不裝任何套件）：開一個獨立的無頭 Chrome（自己的暫存設定檔，不碰使用者的瀏覽器），
 * 用 DevTools 協定控制。Node 要有內建的 WebSocket（22 以上）。
 *   const b = await open({ gpu: true }); const t = await b.tab(); await t.send('Page.navigate', { url }); …; await b.close();
 * 環境變數 PERF_CHROME：瀏覽器的位置。
 */
const { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const CHROME = process.env.PERF_CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => fs.existsSync(f));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(o) {
  o = o || {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-perf-'));
  const args = ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--mute-audio', '--disable-extensions', '--disable-background-networking',
    '--disable-component-update', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--js-flags=--expose-gc', '--window-size=1920,1080'].concat(o.args || []);
  const proc = spawn(CHROME, args.concat('about:blank'), { stdio: ['ignore', 'ignore', 'pipe'] });
  const ws = await new Promise((ok, bad) => {
    let s = ''; const t = setTimeout(() => bad(new Error('Chrome 沒有開起來：' + s)), 20000);
    proc.stderr.on('data', (d) => { s += d; const m = /DevTools listening on (ws:\S+)/.exec(s); if (m) { clearTimeout(t); ok(m[1]); } });
  });
  const sock = new WebSocket(ws); await new Promise((ok, bad) => { sock.onopen = ok; sock.onerror = bad; });
  let seq = 0; const wait = new Map(), subs = new Map();
  sock.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const w = wait.get(m.id); wait.delete(m.id); if (w) { if (m.error) w[1](new Error(w[2] + ': ' + m.error.message)); else w[0](m.result); } return; }
    const l = subs.get(m.sessionId || ''); if (l) for (const f of l) f(m.method, m.params);
  };
  const send = (method, params, sessionId) => new Promise((ok, bad) => { const id = ++seq; wait.set(id, [ok, bad, method]); sock.send(JSON.stringify({ id, method, params: params || {}, sessionId })); });
  const contexts = new Map();
  return {
    dir, send,
    // ctx：同一個名字 = 同一份快取（第二次開）；不同名字 = 全新的瀏覽器
    async tab(ctx) {
      let bc; if (ctx) { bc = contexts.get(ctx); if (!bc) { bc = (await send('Target.createBrowserContext')).browserContextId; contexts.set(ctx, bc); } }
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId: bc });
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
      const on = []; subs.set(sessionId, on);
      const t = {
        send: (m, p) => send(m, p, sessionId), on: (f) => on.push(f),
        async eval(code) { const r = await send('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }, sessionId); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; },
        async until(code, ms) { const end = Date.now() + (ms || 60000); for (;;) { const v = await t.eval(code).catch(() => null); if (v) return v; if (Date.now() > end) throw new Error('等太久：' + code.slice(0, 120)); await sleep(50); } },
        close: () => send('Target.closeTarget', { targetId })
      };
      await t.send('Page.enable'); await t.send('Runtime.enable'); await t.send('Network.enable');
      return t;
    },
    async close() {
      try { await Promise.race([send('Browser.close'), sleep(3000)]); } catch (e) { /* 已經關了 */ }
      await sleep(400); try { proc.kill(); } catch (e) { /* 忽略 */ }
      for (let i = 0; i < 5; i++) { try { fs.rmSync(dir, { recursive: true, force: true }); break; } catch (e) { await sleep(500); } }
    }
  };
}
// DevTools 內建的兩種手機網速（下載、上傳 Mbps，延遲毫秒）
const NET = { none: null, fast4g: { down: 9, up: 1.5, lat: 165, name: '4G（9 Mbps／165 ms）' }, slow4g: { down: 1.6 * 0.9, up: 0.675, lat: 562, name: '慢速 4G（1.4 Mbps／562 ms）' } };
async function throttle(t, net, cpu) {
  const n = NET[net]; if (n) await t.send('Network.emulateNetworkConditions', { offline: false, latency: n.lat, downloadThroughput: n.down * 125000, uploadThroughput: n.up * 125000 });
  if (cpu > 1) {
    await t.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  }
}
async function phone(t) {
  await t.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 3, mobile: true, screenOrientation: { type: 'landscapePrimary', angle: 90 } });
  await t.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
}
const med = (a) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : 0; };
const pct = (a, p) => { a = a.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0; };
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
// 瀏覽器只能讓畫面執行緒變慢，背景執行緒變慢不了：手機的量測改成送一份「算完再空轉三倍時間」的背景執行緒程式（算圖、做剪影都 × 4）
function slowWorker(server) {
  const fs = require('fs'), path = require('path'), on = server.listeners('request').slice(); server.removeAllListeners('request');
  server.on('request', (req, res) => {
    if (!/^\/js\/quartworker\.js/.test(req.url)) { for (const f of on) f.call(server, req, res); return; }
    const src = fs.readFileSync(path.join(__dirname, '../../public/js/quartworker.js'), 'utf8') + `
;(() => { const slow = (f) => function () { const t = performance.now(), r = f.apply(this, arguments), e = t + (performance.now() - t) * 4; while (performance.now() < e); return r; };
  if (typeof make === 'function') { make = slow(make); self.PA.Atlas.paint = slow(self.PA.Atlas.paint); } })();`;
    res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' }); res.end(src);
  });
}
module.exports = { slowWorker, open, throttle, phone, sleep, med, pct, avg, NET };
