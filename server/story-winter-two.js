'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》：兩個人玩的時候，後進來的那一位在最後一場的那一段
 *
 * 其餘的場景兩個人一起演，都在 server/story-winter.js。單機模式只有一個人，用不到這一段，
 * 所以 tools/solo-bundle.js 不打包這個檔案（story-winter.js 找得到才載入）。
 * 匯出一個函式：把 story-winter.js 的小工具傳進來，回傳 { asleep, door }。
 */
const T = require('../shared/config.js').TILE;
const { POSE: P } = require('../shared/story.js');

// 大間的床：[x, y, 方向]（頭朝牆）
const BEDS = [[18.6, 34, -90], [20.2, 34, -90], [24.6, 34, -90], [26.15, 34, -90], [27.7, 34, -90], [29.25, 34, -90],
  [18.55, 41.05, 90], [20.05, 41.05, 90], [21.55, 41.05, 90], [23.05, 41.05, 90], [24.55, 41.05, 90], [26.05, 41.05, 90], [27.55, 41.05, 90], [29.05, 41.05, 90]];

module.exports = ({ at, mate, GUARDS }) => ({
  // 大家都睡著了
  asleep(s) {
    const all = ['recruit', 'veteran', 'cook'].concat(GUARDS), bed = [1, 0, 6, 2, 3, 4, 8, 9, 10, 12, 13];
    all.forEach((k, i) => at(s, k, BEDS[bed[i]].concat([P.LIE])));
    s.black('mate', 1, 0);
  },

  // 被聲響吵醒，走到隔壁門口，推開門。門推開的那一刻先來的那一位畫面就暗了；一直不去推，過一陣子也會結束
  *door(s, bx, by, ba) {
    s.lay('mate', 'medic', bx, by, ba);
    s.sfx('mate', 'thud', 14, 38);
    yield 1.4;
    s.sfx('mate', 'thud', 14, 38);
    s.camera('mate', 20.6, 36.4);
    s.panel('mate', '新兵', 9);
    s.black('mate', 0, 1.8);
    yield 1.9;
    if (!mate(s)) return;
    at(s, 'recruit', [21.25, 35.4, 90, 0]); s.camera('mate');
    s.sfx('mate', 'cloth', 21, 35);
    s.task('mate', [['看看隔壁是什麼聲音']]);
    s.set('mate', { goal: () => [[17.5 * T, 38 * T]] });
    s.free('mate', 0);
    let pushed = false;
    s.prop('push', { x: 18.5, y: 38, r: 22, text: '推門', show: p => p.sy.role === 'mate' && s.mem.act === 'after', use: () => { pushed = true; } });
    yield () => !mate(s) || s.mem.act === 'after';
    yield s.until(() => !mate(s) || pushed, 60);
    s.drop('push');
    s.black('lead', 1, 0.25);
    if (!mate(s)) return;
    s.task('mate'); s.set('mate', { goal: null }); s.hold('mate');
    s.put('recruit', 18.1, 38, 180);
    s.door('room', true); s.sfx('mate', 'creak', 17.5, 38);
    s.camera('mate', 15.4, 38);
    yield 1.5;
    s.face('shield', 'recruit');
    yield 0.9;
    s.panel('mate', '新兵', 9, undefined, 1);
    yield 3.4;
  }
});
