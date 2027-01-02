/*
 * PIXEL ARENA - 畫面的步調（V0.75）：FPS 上限、自動降畫質
 *
 *   due(ms, cap)      這一次螢幕更新要不要畫（cap = 每秒最多幾幀，0 = 不限）。只管「畫不畫」：輸入、預測照固定步進算，和 FPS 無關
 *   Auto(touch)       自動畫質：note(gap, js, cap) 每畫一幀叫一次（gap = 離上一幀多久、js = 這一幀程式花了多久，都是毫秒），回傳現在該用的畫質 2 高 / 1 中 / 0 低
 *
 * 規則：連續一段時間都太慢才降一級（手機 1.5 秒、電腦 4 秒），順了很久才升一級（15 秒）；升上去又馬上撐不住，下次要順更久才再試（每次加倍，最多 2 分鐘），不會一直跳來跳去。
 * 偶爾卡一下不算。只算數字、不碰畫面，Node 也能載入（測試用）。
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else { root.PA = root.PA || {}; root.PA.Pace = factory(); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var RULE = {
    slow: 24,                  // 平均每幀超過幾毫秒算太慢（約 42 FPS）；有 FPS 上限的話看上限的 1.25 倍
    down: { touch: 1500, pc: 4000 }, up: 15000, upMax: 120000,
    fail: 20000,               // 升上去之後多久之內又降下來，算「撐不住」
    window: 500,               // 每幾毫秒結算一次平均
    skip: 250                  // 隔這麼久才有下一幀 = 切到別的分頁之類，不算
  };

  // FPS 上限：照固定的拍子走，不是「離上一幀滿 16.7 毫秒」（那樣在 100 Hz 的螢幕上會變成 50）
  function Gate() {
    var next = 0;
    return function (ms, cap) {
      if (!(cap > 0)) { next = 0; return true; }
      var step = 1000 / cap; if (!next || ms - next > step * 4 || next - ms > step * 2) { next = ms + step; return true; }
      if (ms < next - step * 0.3) return false;
      next = Math.abs(ms - next) < 1 ? ms + step : next + step; if (next < ms) next = ms + step * 0.5; return true;      // 對上螢幕的拍子就重新對齊，60 Hz 的螢幕選 60 才不會每隔幾秒漏一幀
    };
  }

  function Auto(touch) {
    var level = 2, sum = 0, work = 0, n = 0, bad = 0, good = 0, wait = RULE.up, since = Infinity, D = touch ? RULE.down.touch : RULE.down.pc;
    return {
      get level() { return level; },
      // 換一場、手動選過畫質：從高重新開始
      reset: function () { level = 2; sum = work = n = bad = good = 0; wait = RULE.up; since = Infinity; },
      note: function (gap, js, cap) {
        if (!(gap > 0) || gap > RULE.skip) return level;
        sum += gap; work += js; n++; if (sum < RULE.window) return level;
        var avg = sum / n, load = work / sum, lim = Math.max(RULE.slow, cap > 0 ? 1250 / cap : 0), len = sum; sum = work = n = 0; since += len;
        // 省電模式把螢幕壓在 30 FPS 的時候，每幀間隔長但程式很閒：降畫質沒有用，不降
        if (avg > lim && (load > 0.35 || avg > 40)) { bad += len; good = 0; } else if (avg < lim * 0.85 && load < 0.6) { good += len; bad = 0; } else { bad = 0; good = 0; }
        if (bad >= D && level > 0) { if (since < RULE.fail) wait = Math.min(RULE.upMax, wait * 2); level--; bad = good = 0; since = Infinity; }
        else if (good >= wait && level < 2) { level++; bad = good = 0; since = 0; }
        return level;
      }
    };
  }
  return { RULE: RULE, Gate: Gate, due: Gate(), Auto: Auto };
});
