/*
 * PIXEL ARENA - 背景執行緒：算角色圖集（V0.37 只有最早的四個角色；V0.74 起所有大張圖集都在這裡算，同時開好幾個，由 sprites.js 的 pump() 分工）
 * 一張圖集要兩百到一千多毫秒（慢的手機好幾秒），在這裡算，畫面完全不會停。哪個角色要載入哪些檔案寫在 atlas.js；輪到那個角色才載入。
 *   收 { key, head, look, lv, ver }　回 { key, T（圖集，格式見 figure.js 的 maker）, white / dark / halo（剪影）, ix、pal（每個像素是第幾種顏色，格式見 sprites.js 的 keep）, from: 'made' | 'kept', ms }
 *     瀏覽器做得到的話，圖和剪影直接做成 ImageBitmap（T.bmp、white…），像素就不送回去了
 * 算好的存在瀏覽器（IndexedDB），下次開同一份圖就直接拿：ver = 那幾個檔案和外觀的版本（sprites.js 算的），不一樣就重算、蓋掉舊的。沒有 ver、存不了（無痕模式）就每次算。
 */
/* global importScripts */
'use strict';
if (!(self.PA && self.PA.Atlas)) importScripts('atlas.js');      // 打包好的那一份已經放在前面了
var have = {}, urls = null, ART = ['skinwalker.js', 'figure.js', 'mikoart.js', 'goliathart.js', 'titanart.js'];
function need(list) { var l = list.filter(function (f) { return !have[f]; }); if (!l.length) return; importScripts.apply(null, l.map(function (f) { return (urls && urls[f]) || f; })); l.forEach(function (f) { have[f] = true; }); }

// ------------------------------------------------------------------ 瀏覽器裡存的那一份
var DB = 'pixel-arena-art', STORE = 'sheets', dbP = null;
function open() {
  if (!dbP) dbP = new Promise(function (ok) {
    try {
      var r = self.indexedDB.open(DB, 1); r.onupgradeneeded = function () { r.result.createObjectStore(STORE); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = r.onblocked = function () { ok(null); }; setTimeout(function () { ok(null); }, 3000);
    } catch (e) { ok(null); }
  });
  return dbP;
}
function ask(mode, fn) {
  return open().then(function (db) {
    return !db ? null : new Promise(function (ok) { try { var r = fn(db.transaction(STORE, mode).objectStore(STORE)); r.onsuccess = function () { ok(r.result); }; r.onerror = function (e) { if (e.preventDefault) e.preventDefault(); ok(null); }; } catch (e) { ok(null); } });
  });
}
function flow(bytes, T) { return new Response(new Blob([bytes]).stream().pipeThrough(new T('gzip'))).arrayBuffer(); }
var ZIP = typeof self.CompressionStream === 'function' && typeof self.DecompressionStream === 'function';
function keep(key, ver, T, data, solid) {                // data、solid 是另外複製的一份（原本的已經交出去了）
  var M = {}, k; for (k in T) if (k !== 'data' && k !== 'solid' && k !== 'bmp') M[k] = T[k];
  return (ZIP ? Promise.all([flow(data, self.CompressionStream), flow(solid, self.CompressionStream)]) : Promise.resolve([data.buffer, solid.buffer]))
    .then(function (z) { return ask('readwrite', function (s) { return s.put({ ver: ver, zip: ZIP, T: M, data: z[0], solid: z[1] }, key); }); }).catch(function () { /* 存不了就算了 */ });
}
function kept(key, ver) {
  return ask('readonly', function (s) { return s.get(key); }).then(function (o) {
    if (!o || o.ver !== ver || (o.zip && !ZIP)) return null;
    return (o.zip ? Promise.all([flow(o.data, self.DecompressionStream), flow(o.solid, self.DecompressionStream)]) : Promise.resolve([o.data, o.solid])).then(function (z) {
      var T = o.T; T.data = new Uint8ClampedArray(z[0]); T.solid = new Uint8Array(z[1]); return T.data.length === T.w * T.h * 4 && T.solid.length === T.w * T.h ? T : null;
    });
  }).catch(function () { return null; });
}

// ------------------------------------------------------------------ 算
function make(q) { need(self.PA.Atlas.kind(q.look).f); return self.PA.Atlas.build(q.look, q.lv); }
function send(q, T, from, t0) {
  var P = self.PA.Atlas.paint(q.look, T), out = { key: q.key, T: T, ix: P.ix, pal: P.pal, white: P.white, dark: P.dark, halo: P.halo, from: from, ms: 0 }, give = P.ix ? [P.ix.buffer] : [], names = ['white', 'dark', 'halo'].filter(function (k) { return P[k]; });
  function post() { out.ms = t0 ? performance.now() - t0 : 0; self.postMessage(out, give); }
  if (typeof self.createImageBitmap !== 'function' || typeof self.ImageData !== 'function') { give.push(T.data.buffer, T.solid.buffer); names.forEach(function (k) { give.push(P[k].buffer); }); post(); return null; }
  return Promise.all([T.data].concat(names.map(function (k) { return P[k]; })).map(function (d) { return self.createImageBitmap(new ImageData(d, T.w, T.h)); })).then(function (B) {
    var M = {}, k; for (k in T) if (k !== 'data' && k !== 'solid') M[k] = T[k];
    M.bmp = B[0]; out.T = M; names.forEach(function (n, i) { out[n] = B[i + 1]; }); give = give.concat(B); post();
  });
}
function bad(q, e) { self.postMessage({ key: q.key, error: String((e && e.message) || e) }); }
self.onmessage = function (m) {
  urls = m.data.urls || urls;      // 打包好的版本：每個檔案帶版本號的網址（public/js/packs.js 的 px）
  var q = m.data, t0 = typeof performance !== 'undefined' ? performance.now() : 0;
  if (q.art) { need(ART); var S = self.PA[q.art][q.fn].apply(null, q.args); self.postMessage({ key: q.key, art: 1, w: S.w, h: S.h, d: S.d }, [S.d.buffer]); return; }      // V0.50：大張的特效影格（titan.js 要的），回 { key, art, w, h, d }
  if (!q.ver || !self.indexedDB) { var r = send(q, make(q), 'made', t0); if (r) r.catch(function (e) { bad(q, e); }); return; }
  kept(q.key, q.ver).then(function (T) {
    if (T) return send(q, T, 'kept', t0);
    T = make(q); var d = T.data.slice(), s = T.solid.slice();
    return Promise.resolve(send(q, T, 'made', t0)).then(function () { keep(q.key, q.ver, T, d, s); });      // 先交出去再慢慢存
  }).catch(function (e) { bad(q, e); });
};
