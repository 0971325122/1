'use strict';
/*
 * PIXEL ARENA V0.48 - 樂團指揮：什麼時候換下一首、什麼時候放從頭再奏（一般電腦、夢魘、給真人的建議共用）
 *
 * 順序是固定的（Q 慢板 → E 中板 → C 急板 → R 從頭再奏 → V 返始詠嘆調 → 回到 Q），所以不用選哪一首，只要決定：
 *   這一首要演完，還是提早換下一首（從頭再奏的冷卻有 120 秒，早走到也放不出來，所以沒有理由就不要提早）
 *   從頭再奏現在就放，還是先留著（一次救回最多人；放完三首才會重新開放，所以也不能一直不放）
 * 只看傳進來的數字，不碰房間：一般電腦和建議的數字由 server/maestro.js 的 bandView 算，夢魘的由 server/mind-band.js 照自己看得到的算。
 */
const PIECES = ['', 'adagio', 'moderato', 'presto', 'aria'];
const HOLD = 9;                  // 三首都用完、沒有音樂了，從頭再奏最多再留幾秒
const ARIA_HOLD = 5;             // 返始詠嘆調最多留幾秒

/*
 * 下一步要按什麼：'adagio' / 'moderato' / 'presto' / 'aria' / 'dacapo'，'hold' = 從頭再奏好了但是先留著，'' = 繼續演奏
 *   nx     輪到第幾首（1 ~ 3 = Q、E、C，4 = 從頭再奏，5 = 返始詠嘆調開放中）      cur 正在演奏第幾首（0 = 沒有）      sw 這一首演奏夠久了，可以換
 *   adv    我方佔多少（0 ~ 1，0.5 = 均勢）    calm 現在沒有人在打    hurt 隊友平均少了幾成生命    rIn 從頭再奏還要幾秒才能放（冷卻、急板的 15 秒）
 *   other  隊上另一位指揮正在演奏
 *   ttb    照現在掉血的速度，台子還撐幾秒
 *   lose   現在倒回去的話，大家一共會少掉多少生命（÷ 上限的加總）    idle 沒有音樂幾秒了    其餘見 worthIt
 */
function decide(o) {
  const c = pick(o); return o.other && c && c !== 'dacapo' && c !== 'hold' ? '' : c;      // V0.48.3：隊上另一位指揮正在演奏——現在開始就會把他的蓋掉，等他演完
}
function pick(o) {
  if (o.nx === 4) {
    if (o.rIn > 0) return '';
    if (worthIt(o) || o.ttb < 5) return 'dacapo';                    // 台子快撐不住了：現在不放，等重新升台又是半分鐘
    if (o.cur) return 'hold';                                       // 急板還在演奏：留著，等到救得回最多人
    if (!o.mates) return 'dacapo';                                  // 沒有隊友的模式：重新開放三首最要緊
    if (o.idle < HOLD && (!o.calm || o.lose > 0.3 * o.up)) return 'hold';      // 還在打（下一刻可能就有人倒）、大家剛補好血：再等一下
    return 'dacapo';
  }
  if (o.cur && !o.sw) return '';
  if (o.cur === 4) return 'adagio';                                 // 返始詠嘆調的效果在開頭就給完了：可以換就接慢板
  if (!o.cur) return o.nx !== 5 ? PIECES[o.nx] : o.hurt >= 0.2 || !o.mates || o.idle >= ARIA_HOLD ? 'aria' : '';      // 大家剛被拉回來、都很健康：等幾秒，有人受傷再重置
  const rush = o.adv <= 0.3 && !o.calm && o.rIn < 20;               // 快輸了：早一點走到從頭再奏
  if (o.cur === 1) return rush || (o.adv >= 0.66 && !o.calm && o.hurt < 0.12) ? 'moderato' : '';      // 大家都很健康又正在打：回血用不到，換中板
  if (o.cur === 2) return rush || (o.adv >= 0.68 && !o.calm) ? 'presto' : '';                         // 佔上風：用急板壓上去
  return '';                                                        // 急板演到完
}
/*
 * 從頭再奏值不值得：不為了救一個人用掉。
 *   mates 有幾個隊友、dead 現在倒下而且救得回來的、regain 大家一共拿得回多少生命（÷ 上限的加總）、soon 還有人快倒了、window 最早倒下的那個人還剩幾秒救得到、turn 這一放目標就翻得過來
 */
function worthIt(o) {
  if (!o.mates) return false;
  const most = o.dead >= 2 ? o.dead >= o.mates * 0.5 : o.dead === 1 && o.mates === 1;
  if (!most && !(o.turn && o.dead > 0) && !(o.regain >= Math.max(1.2, o.mates * 0.6))) return false;
  return !(o.soon && o.window > 2.6);                    // 還有人快倒了、又等得起：再等一下，一次救回最多人
}

/*
 * 現在上台有沒有東西可以演：輪到從頭再奏、冷卻又還很久的時候，上去只是當靶子
 */
function idle(nx, cd) { return nx === 4 && cd > 8; }

module.exports = { PIECES, decide, worthIt, idle };
