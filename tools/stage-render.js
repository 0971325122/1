'use strict';
/*
 * PIXEL ARENA - 選角動畫：把每一格算出來（V0.55 第二批）
 *   require('./stage-render.js').all('wendigo', { ss: 2, workers: 12, only: ['in', 'stay', 'out'] }) → { seg: [{ L, A }, …] }，L 多亮、A 代表色多亮，都是 0～255
 * 一格要好幾秒，所以開好幾個執行緒一起算；算過的放在 dist/stage/（不進 git），畫的程式沒有變就直接用。
 */
const { Worker, isMainThread, workerData, parentPort } = require('worker_threads'), fs = require('fs'), path = require('path'), crypto = require('crypto'), os = require('os');
const ROOT = path.join(__dirname, '..'), DIR = path.join(__dirname, 'stage'), N = 640 * 360;
if (!isMainThread && workerData && workerData.stage) {
  const D = require(path.join(DIR, workerData.stage + '.js'));
  parentPort.on('message', ([seg, f]) => { const t = Date.now(), o = D.draw(seg, f, { ss: workerData.ss }), L = new Uint8Array(N), A = new Uint8Array(N); for (let i = 0; i < N; i++) { L[i] = Math.round(o.L[i] * 255); A[i] = Math.round(o.A[i] * 255); } parentPort.postMessage([seg, f, L, A, Date.now() - t], [L.buffer, A.buffer]); });
}
// 畫的程式的指紋：引擎＋這個角色自己的檔案
function stamp(id, ss) { const h = crypto.createHash('sha1').update('ss' + ss); for (const f of fs.readdirSync(DIR).sort()) if (f === 'engine.js' || f === 'kit.js' || f === id + '.js' || f.startsWith(id + '-')) h.update(fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n')); return h.digest('hex').slice(0, 12); }
async function all(id, o) {
  o = Object.assign({ ss: 2, workers: +process.env.PA_STAGE_WORKERS || Math.max(2, Math.min(12, os.cpus().length - 3)) }, o); const D = require(path.join(DIR, id + '.js')), mark = stamp(id, o.ss), dir = path.join(ROOT, 'dist/stage', id + '-' + mark), jobs = [], out = {}, t0 = Date.now(); let ms = 0, made = 0;
  fs.mkdirSync(dir, { recursive: true });
  for (const seg of o.only || Object.keys(D.SEG)) { out[seg] = []; for (let f = 0; f < D.SEG[seg]; f++) { const p = path.join(dir, seg + f + '.raw'); if (fs.existsSync(p) && fs.statSync(p).size === N * 2) { const b = fs.readFileSync(p); out[seg][f] = { L: new Uint8Array(b.buffer, b.byteOffset, N), A: new Uint8Array(b.buffer, b.byteOffset + N, N) }; } else jobs.push([seg, f]); } }
  await Promise.all(Array.from({ length: Math.min(o.workers, jobs.length) }, () => new Promise((done, fail) => {
    const w = new Worker(__filename, { workerData: { stage: id, ss: o.ss } }), next = () => { const j = jobs.shift(); if (j) w.postMessage(j); else { w.terminate(); done(); } };
    w.on('error', fail); w.on('message', ([seg, f, L, A, t]) => { ms += t; made++; out[seg][f] = { L, A }; fs.writeFileSync(path.join(dir, seg + f + '.raw'), Buffer.concat([Buffer.from(L.buffer), Buffer.from(A.buffer)])); next(); }); next(); })));
  return { D, frames: out, stamp: mark, made, each: made ? ms / made : 0, took: Date.now() - t0 };
}
module.exports = { all, stamp, N };
if (isMainThread && require.main === module) (async () => { for (const id of process.argv.slice(2)) { const r = await all(id); console.log(id + '：算了 ' + r.made + ' 格，一格平均 ' + (r.each / 1000).toFixed(1) + ' 秒，共 ' + (r.took / 1000).toFixed(0) + ' 秒'); } })();
