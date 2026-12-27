'use strict';
/*
 * PIXEL ARENA - 把灰階圖存成 WebP（V0.55 第二批）。Node 沒有 WebP，所以開一個看不到的 Chrome 或 Edge 來存（環境變數 PA_BROWSER 可以指定）。
 *   await encode([{ w, h, d: 每一點的亮度 0～255 }, …], 品質 0～1) → [Buffer, …]
 */
const http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
function browser() {
  const P = process.env, list = [P.PA_BROWSER, ...['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap((x) => [P.ProgramFiles, P['ProgramFiles(x86)'], P.LOCALAPPDATA].filter(Boolean).map((d) => path.join(d, x))), '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  const b = list.find((x) => x && fs.existsSync(x)); if (!b) throw new Error('找不到 Chrome 或 Edge；用環境變數 PA_BROWSER 指定'); return b;
}
const PAGE = `<!doctype html><meta charset="utf-8"><script>(async()=>{const J=await(await fetch('/list')).json();const one=async(i)=>{const q=J[i],d=new Uint8Array(await(await fetch('/in?i='+i)).arrayBuffer()),c=document.createElement('canvas');c.width=q.w;c.height=q.h;const g=c.getContext('2d'),m=g.createImageData(q.w,q.h);for(let p=0;p<d.length;p++){m.data[p*4]=m.data[p*4+1]=m.data[p*4+2]=d[p];m.data[p*4+3]=255}g.putImageData(m,0,0);const b=await new Promise(r=>c.toBlob(r,'image/webp',q.q));await fetch('/out?i='+i,{method:'POST',body:b})};let n=0;await Promise.all([0,1,2,3].map(async()=>{while(n<J.length)await one(n++)}));fetch('/done')})().catch(e=>fetch('/fail?'+encodeURIComponent(e.message)))</script>`;
function encode(list, q) {
  return new Promise((done, fail) => {
    const out = [], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pa-webp-')); let c = null; const end = (e) => { clearTimeout(tm); srv.close(); if (c) c.kill(); setTimeout(() => { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (x) { /* 瀏覽器還沒放開 */ } }, 1500).unref(); if (e) fail(e); else done(out); };
    const srv = http.createServer((req, res) => {
      const u = req.url, i = +(/i=(\d+)/.exec(u) || [])[1]; if (u === '/') { res.setHeader('Content-Type', 'text/html'); return res.end(PAGE); } if (u === '/list') return res.end(JSON.stringify(list.map((s) => ({ w: s.w, h: s.h, q: s.q === undefined ? q : s.q }))));
      if (u.startsWith('/in')) return res.end(Buffer.from(list[i].d)); if (u.startsWith('/out')) { const b = []; req.on('data', (x) => b.push(x)); return req.on('end', () => { out[i] = Buffer.concat(b); res.end(); }); }
      res.end(); if (u === '/done') end(); else if (u.startsWith('/fail')) end(new Error('存 WebP 失敗：' + decodeURIComponent(u.slice(6))));
    }), tm = setTimeout(() => end(new Error('存 WebP 太久沒有完成')), 100000);
    srv.listen(0, '127.0.0.1', () => { c = spawn(browser(), ['--headless=new', '--disable-gpu', '--no-first-run', '--user-data-dir=' + tmp, 'http://127.0.0.1:' + srv.address().port + '/'], { stdio: 'ignore' }); c.on('error', end); });
  });
}
module.exports = { encode };
