/*
 * PIXEL ARENA - 背景執行緒：算最早四個角色（吸血鬼、溫迪戈、巫妖、利刃）和歌利亞（V0.45）的圖集（V0.37）
 * 一張圖集要兩百到四百多毫秒（慢的手機好幾秒），在這裡算，畫面完全不會停。由 sprites.js 的 qWant() 開；開不起來就在畫面執行緒一個姿勢一個姿勢慢慢算。
 *   收 { key, head, look, lv }　回 { key, T（圖集，格式見 figure.js 的 maker）, ix、pal（每個像素是第幾種顏色，格式見 sprites.js 的 keep）}
 */
/* global importScripts */
'use strict';
importScripts('skinwalker.js', 'figure.js', 'vampire.js', 'wendigo.js', 'lich.js', 'blademan.js', 'goliath.js');
self.onmessage = function (m) {
  var q = m.data, P = self.PA, M = { slick: P.Vampire, antler: P.Wendigo, crown: P.Lich, mask: P.Blademan, goliath: P.Goliath }[q.head], T = M.maker(q.look, q.lv).done(), K = P.Figure.index(T.data);
  self.postMessage({ key: q.key, T: T, ix: K.ix, pal: K.pal }, [T.data.buffer, T.solid.buffer].concat(K.ix ? [K.ix.buffer] : []));
};
