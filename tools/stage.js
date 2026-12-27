'use strict';
/*
 * PIXEL ARENA - 把選角動畫存成遊戲用的檔案（V0.55 第二批）
 *
 *   node tools/stage.js                全部重新輸出
 *   node tools/stage.js wendigo        只輸出這幾個
 *   node tools/stage.js --check        只檢查：畫的程式改了、檔案有沒有跟著重做（test/pick.js 也會查）
 *
 * 每個角色輸出 public/art/stage/<id>.bin（整段）和 <id>-still.bin（兩張靜止圖：登場的第一個畫面、停留的第一格）。
 * 存的是「多亮」，不是成品：到玩家那邊再照 12 階色階＋4×4 網點變成像素（public/js/pickanim.js），所以可以用有損壓縮，畫面還是一格一格利落的像素。
 *   檔案 = 'PAS1' ＋ 標頭長度（4 byte，小端）＋ 標頭 JSON ＋ 一格一格接著放
 *   標頭 { id, w, h, fps, seg: { in: [從第幾格, 幾格], … }, ramp: 12 色, key: 代表色 5 色, frames: [[方塊表長度, WebP 長度, 代表色長度], …] }
 *        accent: 'webp' = 代表色面積大（巫女的袴），也用 WebP 存，一樣只更新有變的方塊；0 長度 = 代表色沒變
 *   一格 = 16×16 的方塊哪些有變（一塊一個位元；整張都變就是 0 長度）＋ 亮度的 WebP（沒變的方塊不用管）＋ 代表色（一段一段：跳過幾點、幾點、每點 1 byte）
 */
const fs = require('fs'), path = require('path'), Render = require('./stage-render.js'), { encode } = require('./webp.js');
const ROOT = path.join(__dirname, '..'), DIR = path.join(__dirname, 'stage'), OUT = path.join(ROOT, 'public/art/stage'), W = 640, H = 360, N = W * H, B = 16, TX = W / B, TY = Math.ceil(H / B), FPS = 8, FIRST = 9;
const ids = () => fs.readdirSync(DIR).filter((f) => f.endsWith('.js') && f !== 'engine.js' && f !== 'kit.js' && !/-/.test(f)).map((f) => f.slice(0, -3)).sort();

function accent(A) { const o = [], put = (v) => { while (v > 127) { o.push(v & 127 | 128); v >>= 7; } o.push(v); }; let last = 0; for (let p = 0; p < N;) { if (A[p] <= 10) { p++; continue; } let e = p; while (e < N && A[e] > 10) e++; put(p - last); put(e - p); for (let i = p; i < e; i++) o.push(A[i]); last = e; p = e; } return Buffer.from(o); }
// 跟上一格比，哪些方塊有變。差一點點（不到半階的零頭）不算，一直沒更新的也不會越差越多：比的是「上次真的送出去的那一份」
function tiles(L, sent, A, sentA) { const m = Buffer.alloc(Math.ceil(TX * TY / 8)); let n = 0; for (let ty = 0; ty < TY; ty++) for (let tx = 0; tx < TX; tx++) { let s = 0, big = 0; for (let y = ty * B; y < Math.min(H, ty * B + B); y++) for (let x = tx * B; x < tx * B + B; x++) { const d = Math.abs(L[y * W + x] - sent[y * W + x]); s += d; if (d > 9) big++; if (A && Math.abs(A[y * W + x] - sentA[y * W + x]) > 8) big += 3; } if (s > 150 || big > 2) { const i = ty * TX + tx; m[i >> 3] |= 1 << (i & 7); n++; } } return { m, n }; }
const HEAVY = 700;      // 代表色平均一格超過這麼多 byte，就改用 WebP 存
function pack(frames, key, q) {      // key(i) = 這一格一定要整張送
  const rle = frames.map((F) => accent(F.A)), web = rle.reduce((v, a) => v + a.length, 0) / frames.length > HEAVY, sent = new Uint8Array(N), sentA = web ? new Uint8Array(N) : null, list = []; list.web = web; frames.forEach((F, i) => {
    const all = key(i), t = all ? { m: Buffer.alloc(0), n: TX * TY } : tiles(F.L, sent, web ? F.A : null, sentA), d = new Uint8Array(F.L), e = web ? new Uint8Array(F.A) : null; let moved = all; if (!all) {
      const on = (x, y) => x >= 0 && y >= 0 && x < TX && y < TY && t.m[y * TX + x >> 3] >> (y * TX + x & 7) & 1;
      for (let ty = 0; ty < TY; ty++) for (let tx = 0; tx < TX; tx++) {
        // 沒變的方塊：旁邊有變的，就把那一塊邊上的像素往外延伸（填平灰的話，壓縮會在方塊的邊壓出一圈框）；其他填灰
        const me = on(tx, ty), nb = []; if (!me) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (on(tx + i, ty + j)) nb.push([(tx + i) * B, (ty + j) * B]);
        for (let y = ty * B; y < Math.min(H, ty * B + B); y++) for (let x = tx * B; x < tx * B + B; x++) { const p = y * W + x; if (me) { sent[p] = F.L[p]; if (web) { if (sentA[p] !== F.A[p]) moved = true; sentA[p] = F.A[p]; } continue; } let best = 1e9, v = 40, c = 0; for (const [a, b] of nb) { const cx = x < a ? a : x > a + B - 1 ? a + B - 1 : x, cy = y < b ? b : y > b + B - 1 ? b + B - 1 : Math.min(y, H - 1), q = (cx - x) * (cx - x) + (cy - y) * (cy - y); if (q < best) { best = q; v = F.L[Math.min(H - 1, cy) * W + cx]; if (web) c = F.A[Math.min(H - 1, cy) * W + cx]; } } d[p] = v; if (web) e[p] = c; }
      } } else { sent.set(F.L); if (web) sentA.set(F.A); }
    list.push({ w: W, h: H, d, q: q(i, t.n), m: t.m, a: web ? Buffer.alloc(0) : rle[i], e: web && moved ? e : null, n: t.n }); }); return list;
}
function file(head, list, webp) { head.frames = list.map((s, i) => [s.m.length, webp[i].length, s.a.length]); const j = Buffer.from(JSON.stringify(head)), n = Buffer.alloc(4); n.writeUInt32LE(j.length); return Buffer.concat([Buffer.from('PAS1'), n, j, ...list.flatMap((s, i) => [s.m, webp[i], s.a])]); }
const read = (f) => { const b = fs.readFileSync(f), n = b.readUInt32LE(4); return JSON.parse(b.subarray(8, 8 + n).toString()); };
function stale(id) { try { return read(path.join(OUT, id + '.bin')).stamp !== Render.stamp(id, 2); } catch (e) { return true; } }

// 代表色那幾張一起存成 WebP，放回每一格的 a
async function heavy(list, cut) { const g = list.filter((s) => s.e); if (!g.length) return; const w = await encode(g.map((s) => ({ w: W, h: H, d: s.e, q: 0.62 * cut }))); g.forEach((s, i) => { s.a = w[i]; }); }
async function bake(id) {
  const r = await Render.all(id), S = r.D.SEG, seq = [...r.frames.in, ...r.frames.stay, ...r.frames.out], a = S.in, b = S.in + S.stay, head = { id, stamp: r.stamp, w: W, h: H, fps: FPS, seg: { in: [0, a], stay: [a, S.stay], out: [b, S.out] }, ramp: r.D.RAMP, key: r.D.KEY, fx: r.D.FX || '', accent: '' };
  const list = pack(seq, (i) => i === 0 || i === a || i === b, (i) => (i === a || i === b ? 0.6 : i < a ? 0.36 : 0.46)), st = pack([r.frames.in[FIRST], r.frames.stay[0]], () => true, () => 0.55), LIMIT = 490 * 1024;
  // 超過 500 KB 就把品質往下調一點再存（使用者定的上限；留一點空間）
  let w = null, cut = 1; for (;;) { if (list.web) await heavy(list, cut); if (st.web) await heavy(st, 1); w = await encode([...list.map((q) => Object.assign({}, q, { q: q.q * cut })), ...st]); const n = w.slice(0, list.length).reduce((v, x) => v + x.length, 0) + list.reduce((v, q) => v + q.m.length + q.a.length, 0) + 6000; if (n <= LIMIT || cut < 0.5) break; cut *= Math.max(0.8, Math.min(0.95, LIMIT / n)); }
  fs.mkdirSync(OUT, { recursive: true }); const f = file(Object.assign({}, head, { accent: list.web ? 'webp' : '' }), list, w), g = file(Object.assign({}, head, { accent: st.web ? 'webp' : '', seg: { first: [0, 1], rest: [1, 1] } }), st, w.slice(list.length)); fs.writeFileSync(path.join(OUT, id + '.bin'), f); fs.writeFileSync(path.join(OUT, id + '-still.bin'), g);
  const kb = (x) => (x / 1024).toFixed(0) + ' KB', part = (s, e) => kb(list.slice(s, e).reduce((v, q, i) => v + q.m.length + q.a.length + w[s + i].length, 0));
  console.log(id + '：' + seq.length + ' 格 ' + kb(f.length) + '（登場 ' + part(0, a) + '、停留 ' + part(a, b) + '、出戰 ' + part(b) + '），靜止圖 ' + kb(g.length) + '，品質 ×' + cut.toFixed(2) + '；算畫面 ' + (r.took / 1000).toFixed(0) + ' 秒');
}
module.exports = { ids, stale, read, OUT };
if (require.main === module) (async () => {
  const pick = process.argv.slice(2).filter((x) => x[0] !== '-'), list = pick.length ? pick : ids();
  if (process.argv.includes('--check')) { const bad = list.filter(stale); console.log(bad.length ? '要重新輸出：' + bad.join('、') : '選角動畫的檔案都是最新的'); process.exit(bad.length ? 1 : 0); }
  for (const id of list) await bake(id); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
