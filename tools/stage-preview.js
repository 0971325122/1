'use strict';
/*
 * PIXEL ARENA - 畫選角動畫的時候邊畫邊看（低品質、快）
 *   node tools/stage-preview.js <角色> <哪幾格> <輸出.png> [一排幾張] [縮小幾倍] [取樣 1 或 2]
 *       哪幾格：in:0-48/4,stay:0,stay:16,out:0-14　（0-48/4 = 0 到 48 每 4 格一張）
 *   node tools/stage-preview.js <角色> --loop      檢查停留那一輪頭尾接不接得起來：印出每一格跟下一格差多少
 * 開幾個執行緒：環境變數 PA_STAGE_WORKERS（預設 4）。
 */
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), fs = require('fs'), path = require('path'), W = 640, H = 360, N = W * H;
if (!isMainThread) { const D = require(path.join(__dirname, 'stage', workerData.id + '.js')); parentPort.on('message', ([i, s, f]) => { const t = Date.now(), o = D.draw(s, f, { ss: workerData.ss }); parentPort.postMessage([i, o.L, o.A, Date.now() - t]); }); }
else (async () => {
  const [, , id, what, out, cols, small, ss] = process.argv, D = require(path.join(__dirname, 'stage', id + '.js')), { index, FX } = require('../public/js/pickanim.js'), { png } = require('./soft-canvas.js');
  const loop = what === '--loop', jobs = []; let seg = 'stay';
  if (loop) { jobs.push(['in', D.SEG.in - 1]); for (let f = 0; f < D.SEG.stay; f++) jobs.push(['stay', f]); jobs.push(['out', 0]); }
  else for (const q of what.split(',')) { let r = q; if (q.includes(':')) [seg, r] = q.split(':'); const m = /^(\d+)(?:-(\d+)(?:\/(\d+))?)?$/.exec(r); for (let f = +m[1]; f <= +(m[2] || m[1]); f += +(m[3] || 1)) if (f < D.SEG[seg]) jobs.push([seg, f]); }
  const res = []; let next = 0, ms = 0; const n = Math.min(+process.env.PA_STAGE_WORKERS || 4, jobs.length);
  await Promise.all(Array.from({ length: n }, () => new Promise((done, fail) => { const w = new Worker(__filename, { workerData: { id, ss: +ss || 1 } }), go = () => { if (next < jobs.length) { w.postMessage([next, ...jobs[next]]); next++; } else { w.terminate(); done(); } }; w.on('error', fail); w.on('message', ([i, L, A, t]) => { ms += t; res[i] = { L, A }; go(); }); go(); })));
  console.log(jobs.length + ' 格，一格平均 ' + (ms / jobs.length / 1000).toFixed(1) + ' 秒');
  const u8 = (a) => { const o = new Uint8Array(N); for (let i = 0; i < N; i++) o[i] = Math.round(Math.max(0, Math.min(1, a[i])) * 255); return o; };
  if (loop) { const d = (a, b) => { let s = 0; for (let i = 0; i < N; i++) s += Math.abs(a.L[i] - b.L[i]) + Math.abs(a.A[i] - b.A[i]); return s / N * 1000; }, k = D.SEG.stay, st = res.slice(1, 1 + k), v = st.map((a, i) => d(a, st[(i + 1) % k])); console.log('停留每一格到下一格差多少（最後一個是接回第 0 格）：' + v.map((x) => x.toFixed(1)).join(' ')); console.log('登場最後一格 → 停留第 0 格：' + d(res[0], st[0]).toFixed(1) + '；停留第 0 格 → 出戰第 0 格：' + d(st[0], res[1 + k]).toFixed(1) + '（都應該跟上面的數字差不多）'); return; }
  const C = +cols || Math.min(4, jobs.length), k = +small || (jobs.length > 4 ? 2 : 1), w = W / k, h = H / k, R = Math.ceil(jobs.length / C), P = [...D.RAMP, ...D.KEY].map((c) => [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16))), o = new Uint8ClampedArray(w * C * h * R * 4);
  res.forEach((r, i) => { const px = index(u8(r.L), u8(r.A), new Uint8Array(N)); if (FX[D.FX] && !(jobs[i][0] === 'out' && jobs[i][1] >= D.SEG.out - 3)) FX[D.FX](px, i * 5 + 40, 1); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const a = [0, 0, 0]; for (let j = 0; j < k; j++) for (let m = 0; m < k; m++) { const c = P[px[(y * k + j) * W + x * k + m]]; for (let z = 0; z < 3; z++) a[z] += c[z] / k / k; } const q = ((Math.floor(i / C) * h + y) * w * C + (i % C) * w + x) * 4; o[q] = a[0]; o[q + 1] = a[1]; o[q + 2] = a[2]; o[q + 3] = 255; } });
  fs.writeFileSync(out, png(w * C, h * R, o)); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
