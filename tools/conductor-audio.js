'use strict';
/*
 * PIXEL ARENA - 剪樂團指揮的錄音、找出中板的拍點（V0.48）
 *
 *   node tools/conductor-audio.js            剪好的放進 public/audio，拍點寫進 shared/beats.js
 *   環境變數 FFMPEG = ffmpeg 的位置（沒有寫就找 PATH）；ONLY=q,e 只剪某幾段
 *
 * 原始檔放在 audio-src/（不進 git；出處、授權見 public/audio/CREDITS.txt）。檔名照 CUTS 的 src 找（只看有沒有包含那幾個字）。
 *
 * 每一段：從第一個音的前一點點開始（IN 秒淡入），在完整的樂句結束的地方收掉（out 秒淡出到 to）。錄音比遊戲裡的演奏時間長一點點，
 * 演完之後最後一個音還在散掉。單聲道、44.1 kHz；四段的響度（EBU R128 integrated）調成一樣 LUFS，最大不超過 PEAK。
 *
 * 拍點：真人的速度會浮動，所以不是固定的間隔，是從剪好的錄音量出來的——
 *   1. 起音強度（26 個頻帶的對數能量往上跳的量）
 *   2. 動態規劃找出每一個四分音符（Ellis 2007：起音要強、間隔要接近那一帶的速度）
 *   3. 哪幾拍是重拍：和聲在哪一拍換最多（整段都是同一組，見 phase()）→ 每小節的第 1、3 拍
 *   4. 起音強度的峰值比真的起音早 LATE 秒（用已知時間的合成音校正過），補回來
 */
const fs = require('fs'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), SRC = path.join(ROOT, 'audio-src'), OUT = path.join(ROOT, 'public', 'audio'), FF = process.env.FFMPEG || 'ffmpeg';
const LUFS = -17, PEAK = -1.5, IN = 0.06, RATE = 96, SR = 22050, LATE = 0.045;

// from / to：原始檔的第幾秒；out：最後幾秒淡出；secs：遊戲裡演奏幾秒
const CUTS = {
  q: { src: 'pitman-adagio', file: 'conductor-adagio.mp3', secs: 45, from: 0.25, to: 47.6, out: 1.7 },
  e: { src: 'toreador-cleaned', file: 'conductor-moderato.mp3', secs: 45, from: null, to: null, out: 0.9, beats: { near: 67.5, bars: 24, speed: (t) => (t < 72 ? 0.505 : t < 95 ? 0.488 : t < 105 ? 0.475 : 0.462), span: [58, 130] } },
  c: { src: '167307', file: 'conductor-presto.mp3', secs: 40, from: 0.5, to: 42.05, out: 0.5 },
  v: { src: '577802', file: 'conductor-aria.mp3', secs: 45, from: 189.75, to: 235.3, out: 1.2 }
};

const find = (name) => { const f = fs.existsSync(SRC) && fs.readdirSync(SRC).find((n) => n.toLowerCase().includes(name.toLowerCase())); return f ? path.join(SRC, f) : null; };
const ff = (args, opt) => { const r = cp.spawnSync(FF, ['-hide_banner', '-nostdin', '-y'].concat(args), Object.assign({ maxBuffer: 1 << 28 }, opt || {})); if (r.error) throw r.error; if (r.status) throw new Error(String(r.stderr).slice(-600)); return r; };
function pcm(file, from, to) { const r = ff((from !== undefined ? ['-ss', String(from), '-t', String(to - from)] : []).concat(['-i', file, '-ac', '1', '-ar', String(SR), '-f', 's16le', '-'])); const b = r.stdout, x = new Float32Array(b.length >> 1); for (let i = 0; i < x.length; i++) x[i] = b.readInt16LE(i * 2) / 32768; return x; }

// ------------------------------------------------------------------ 起音強度
function onset(x) {
  const N = 1024, H = 256, fr = Math.floor((x.length - N) / H), cos = [], sin = []; for (let i = 0; i < N; i++) { cos.push(Math.cos(2 * Math.PI * i / N)); sin.push(Math.sin(2 * Math.PI * i / N)); }
  const fft = (re, im) => { for (let i = 1, j = 0; i < N; i++) { let k = N >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } } for (let l = 2; l <= N; l <<= 1) { const s = N / l; for (let i = 0; i < N; i += l) for (let k = 0; k < l / 2; k++) { const c = cos[k * s], q = -sin[k * s], a = i + k, d = a + l / 2, tr = re[d] * c - im[d] * q, ti = re[d] * q + im[d] * c; re[d] = re[a] - tr; im[d] = im[a] - ti; re[a] += tr; im[a] += ti; } } };
  const edge = []; for (let i = 0; i <= 26; i++) edge.push(Math.round(N * (60 * Math.pow(100, i / 26)) / SR));
  const on = new Float32Array(fr), dt = H / SR, W = Math.round(0.5 / dt), o = new Float32Array(fr); let prev = null;
  for (let t = 0; t < fr; t++) { const re = new Float64Array(N), im = new Float64Array(N), m = []; for (let i = 0; i < N; i++) re[i] = x[t * H + i] * (0.5 - 0.5 * cos[i]); fft(re, im); for (let k = 0; k < 26; k++) { let s = 0; for (let j = edge[k]; j <= Math.max(edge[k], edge[k + 1] - 1); j++) s += Math.hypot(re[j], im[j]); m.push(Math.log1p(s * 4)); } if (prev) for (let k = 0; k < 26; k++) on[t] += Math.max(0, m[k] - prev[k]); prev = m; }
  for (let t = 0; t < fr; t++) { let s = 0, n = 0; for (let j = Math.max(0, t - W); j < Math.min(fr, t + W); j++) { s += on[j]; n++; } o[t] = Math.max(0, on[t] - s / n); }
  return { o, dt, fr };
}
// 每一個四分音符（秒）
function quarters(S, a, z, speed) {
  const { o, dt } = S, A = Math.round(a / dt), Z = Math.round(z / dt), sc = new Float64Array(Z), pr = new Int32Array(Z).fill(-1), C = (t) => o[t] + 0.5 * (o[t - 1] || 0) + 0.5 * (o[t + 1] || 0); let mean = 0;
  for (let t = A; t < Z; t++) mean += C(t); mean /= Z - A;
  for (let t = A; t < Z; t++) { const p = speed(t * dt) / dt; let b = 0, bi = -1; for (let q = Math.max(A, Math.round(t - 1.5 * p)); q <= t - 0.6 * p; q++) { const l = Math.log((t - q) / p), s = sc[q] - 120 * l * l; if (s > b) { b = s; bi = q; } } sc[t] = C(t) / mean + b; pr[t] = bi; }
  let e = Z - 1, b = -1; for (let t = Z - Math.round(0.6 / dt); t < Z; t++) if (sc[t] > b) { b = sc[t]; e = t; } const r = []; while (e >= 0) { r.push(e * dt); e = pr[e]; } return r.reverse();
}
// 每一拍的和聲和前一拍差多少，照「除以 4 的餘數」加起來：最大的那一組是每小節的第一拍
function phase(x, T) {
  const pw = (m, a, z) => { const w = 2 * Math.PI * 440 * Math.pow(2, (m - 69) / 12) / SR; let r = 0, i = 0; for (let n = a; n < z; n++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * (n - a) / (z - a)); r += x[n] * h * Math.cos(w * n); i += x[n] * h * Math.sin(w * n); } return Math.hypot(r, i) / (z - a); };
  const ch = []; for (let i = 0; i + 1 < T.length; i++) { const v = new Float64Array(12); for (let m = 52; m <= 88; m++) v[m % 12] += Math.sqrt(pw(m, Math.round((T[i] + 0.04) * SR), Math.round((T[i + 1] + 0.02) * SR))); ch.push(v); }
  const mean = new Float64Array(12); for (const c of ch) { const n = Math.hypot(...c); for (let k = 0; k < 12; k++) { c[k] /= n; mean[k] += c[k] / ch.length; } } for (const c of ch) { for (let k = 0; k < 12; k++) c[k] -= mean[k]; const n = Math.hypot(...c); for (let k = 0; k < 12; k++) c[k] /= n; }
  const h = [0, 0, 0, 0]; for (let i = 1; i < ch.length; i++) { let d = 0; for (let k = 0; k < 12; k++) d += ch[i][k] * ch[i - 1][k]; h[i % 4] += (1 - d) / ch.length * 4; } return h;
}

function loud(file) { const r = cp.spawnSync(FF, ['-hide_banner', '-nostdin', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { maxBuffer: 1 << 28 }), s = String(r.stderr), a = s.slice(s.lastIndexOf('Summary:')); return { i: +/I:\s+(-?[\d.]+)/.exec(a)[1], p: +/Peak:\s+(-?[\d.]+)/.exec(a)[1] }; }

function cut(id) {
  const c = CUTS[id], src = find(c.src); if (!src) { console.log(`${id}  沒有原始檔（audio-src 裡要有檔名包含「${c.src}」的）`); return; }
  let from = c.from, to = c.to, strong = null;
  if (c.beats) {
    const x = pcm(src), S = onset(x), all = quarters(S, c.beats.span[0], c.beats.span[1], c.beats.speed), h = phase(x, all), i0 = all.reduce((b, t, i) => (Math.abs(t - c.beats.near) < Math.abs(all[b] - c.beats.near) ? i : b), 0), n = c.beats.bars * 4;
    console.log(`${id}  和聲變化（依拍子除以 4 的餘數）${h.map((v) => v.toFixed(2)).join(' ')}；樂句從第 ${i0} 拍開始，餘數 ${i0 % 4}`); if (h.indexOf(Math.max(...h)) !== i0 % 4) throw new Error('樂句的開頭不是和聲變化最多的那一拍');
    from = all[i0] + LATE - 0.12; to = all[i0 + n] + LATE + 0.12; strong = []; for (let i = i0; i <= i0 + n; i += 2) strong.push(all[i] + LATE - from);
  }
  if (from === null) { console.log(`${id}  還沒決定從哪裡剪到哪裡`); return; }
  const len = to - from, tmp = path.join(SRC, id + '.wav'); ff(['-i', src, '-ac', '1', '-ar', '44100', '-af', `atrim=start=${from}:duration=${len},asetpts=PTS-STARTPTS,afade=t=in:d=${IN},afade=t=out:st=${(len - c.out).toFixed(3)}:d=${c.out}`, tmp]);      // atrim：照取樣點剪；時間從 0 重新算，淡出才對得上
  const L = loud(tmp), gain = Math.min(LUFS - L.i, PEAK - L.p + 6), out = path.join(OUT, c.file), lim = Math.pow(10, PEAK / 20).toFixed(4);
  ff(['-i', tmp, '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=${lim}:level=false:attack=4:release=60`, '-ac', '1', '-c:a', 'libmp3lame', '-b:a', RATE + 'k', '-map_metadata', '-1', out]);
  const M = loud(out); console.log(`${id}  ${from.toFixed(2)} ~ ${to.toFixed(2)} 秒（${len.toFixed(2)} 秒）　響度 ${L.i} → ${M.i} LUFS、最大 ${M.p} dB　${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
  return { len, strong };
}

if (require.main === module) {
  const only = process.env.ONLY ? process.env.ONLY.split(',') : Object.keys(CUTS), R = {}; for (const id of only) R[id] = cut(id);
  if (R.e) {
    const t = R.e.strong.map((q) => Math.round(q * 1000) / 1000), gap = t.slice(1).map((q, i) => q - t[i]); console.log(`   重拍 ${t.length} 個，間隔 ${Math.min(...gap).toFixed(3)} ~ ${Math.max(...gap).toFixed(3)} 秒`);
    const f = path.join(ROOT, 'shared', 'beats.js'), s = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''; const rows = []; for (let i = 0; i < t.length; i += 12) rows.push('    ' + t.slice(i, i + 12).map((q) => q.toFixed(3)).join(', '));
    if (!/\/\* 拍點開始 \*\//.test(s)) console.log(rows.join(',\n')); else fs.writeFileSync(f, s.replace(/\/\* 拍點開始 \*\/[\s\S]*?\/\* 拍點結束 \*\//, `/* 拍點開始 */\n${rows.join(',\n')}\n    /* 拍點結束 */`));
  }
}
module.exports = { CUTS, onset, quarters, phase, pcm, SR, LATE };
