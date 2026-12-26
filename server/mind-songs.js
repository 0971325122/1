'use strict';
/*
 * PIXEL ARENA V0.47 - 樂團指揮：現在該演奏哪一首、從頭再奏值不值得（電腦、夢魘、給真人的建議共用）
 *
 * 只看傳進來的數字，不碰房間：一般電腦和建議的數字由 server/maestro.js 的 bandView 算，夢魘的由 server/mind-band.js 照自己看得到的算。
 */
const PIECES = ['', 'adagio', 'moderato', 'presto'];

/*
 * 現在該演奏哪一首（電腦、夢魘、給真人的建議共用；只看傳進來的數字）。回傳 'adagio' / 'moderato' / 'presto' 或 ''（繼續演奏、都還沒好）。
 *   adv    我方佔多少（0 ~ 1，0.5 = 均勢）     ready  三首好了沒       cur 正在演奏第幾首（0 = 沒有）、left 還剩幾秒
 *   step   完整演出接到第幾首了（1 = 演過慢板、2 = 演過中板）         calm  現在沒有人在打
 */
function choose(o) {
  if (o.cur && o.left > 0.35) return '';
  const r = o.ready, first = (l) => { for (const i of l) if (r[i - 1]) return PIECES[i]; return ''; };
  if (o.step === 1 && r[1] && o.adv > 0.3) return 'moderato';       // 慢板 → 中板 → 急板接得起來就接：最後那一首多四秒、結束不會變慢
  if (o.step === 2 && r[2]) return 'presto';
  if (o.adv >= 0.58) return first([3, 2, 1]);
  if (o.adv <= 0.42) return first([1, 2, 3]);
  if (o.calm && r[0] && r[1] && r[2]) return 'adagio';              // 還沒打起來、三首都好了：從頭演完整的一套
  return first([2, 1]);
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

module.exports = { PIECES, choose, worthIt };
