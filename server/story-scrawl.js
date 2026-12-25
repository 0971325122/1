'use strict';
/*
 * PIXEL ARENA V0.23 - 劇本《字很醜》的演出（引擎在 server/story.js，地圖在 shared/pass.js）
 *
 * 原文裡的對白在 server/story-scrawl-text.js（tools/story-text.js 產生，不要在這裡重打）；這個檔案裡的句子是閒聊、題目、紙條和按鍵提示。
 * 座標一律是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 一天 = 晚上（night：在外面聽別人說話、把裂開的地方縫好）＋白天（day：看診，用聽來的事回答問題）。
 *   HABITS  聽得到的事；SPOTS 晚上在哪裡聽得到；Q 白天被問的問題（ok = 選對了對方說什麼；no = 選錯了對方自己怎麼圓，會把那件事講出來，所以重來一次一定答得出來）
 * 兩個人玩的時候，後進來的那一位自己的那幾段在 server/story-scrawl-two.js（單機不打包）。每一個等他的地方都要能在他離開之後自己接下去（wm）。
 * 只有先來的那一位知道的事（習慣、裂痕、特寫、面板、只有他看得到的人）一律指名 'lead'，不要送給 null。
 */
const fs = require('fs');
const path = require('path');
const CFG = require('../shared/config.js');
const { POSE: P, ACT, ITEM, MARK, SHOT, get: scriptOf } = require('../shared/story.js');
const TX = require('./story-scrawl-text.js');
const W = require('./story-winter-text.js');

const { weaponConfig } = require('../shared/weapons.js');

const T = CFG.TILE, IN = CFG.IN;
const scenes = scriptOf('scrawl').scenes.map(s => s.id);

// ------------------------------------------------------------------ 角色
const cast = {
  medic: { name: '軍醫', char: 'st_medic' },
  recruit: { name: '新兵', char: 'st_recruit' },
  commander: { name: '指揮官', char: 'st_commander' },
  veteran: { name: '老兵', char: 'st_veteran' },
  shield: { name: '盾衛', char: 'st_shield' },
  cook: { name: '廚子', char: 'st_cook' },
  sentry: { name: '哨兵', char: 'st_sentry' }, courier: { name: '信使', char: 'st_courier' },
  g1: { name: '守軍', char: 'st_guard1' }, g2: { name: '守軍', char: 'st_guard2' }, g3: { name: '守軍', char: 'st_guard3' }, g4: { name: '守軍', char: 'st_guard2' },
  g5: { name: '守軍', char: 'st_guard1' }, g6: { name: '守軍', char: 'st_guard3' }, g7: { name: '守軍', char: 'st_guard2' }, g8: { name: '守軍', char: 'st_guard1' }
};
const roles = { lead: 'medic', mate: 'recruit' }, roleOf = { medic: 'lead', recruit: 'mate' };

// ------------------------------------------------------------------ 位置（醫務室是 31～37.9 × 33～41.9）
const MED = { in: [34, 34.2], out: [34, 31.4], me: [34.7, 36.9], seat: [33.2, 36.9], desk: [35.7, 35.9], shelf: [36.6, 37.6], glass: [35.7, 33.9], tub: [31.6, 38.5], help: [35.6, 38.9], wait: [33.4, 34.6] };
const GRAVE = [40.9, 36.4], GRAVE2 = [40.9, 40];
const SEATS = {
  g1: [53.4, 17.73, -90, P.EAT], recruit: [54.9, 17.73, -90, P.SIT], shield: [56.4, 17.73, -90, P.EAT], g2: [53.4, 16.1, 90, P.EAT], medic: [54.9, 16.1, 90, P.SIT], veteran: [56.4, 16.1, 90, P.EAT],
  commander: [54, 13.35, 90, P.EAT], g3: [52.4, 14.98, -90, P.EAT], g4: [55.6, 14.98, -90, P.EAT], sentry: [51.4, 17.73, -90, P.EAT],
  g5: [52.4, 18.85, 90, P.EAT], g6: [54, 18.85, 90, P.EAT], g7: [53.2, 20.48, -90, P.EAT], g8: [55.4, 20.48, -90, P.EAT], cook: [58, 16.9, 180, P.CUP]
};

// ------------------------------------------------------------------ 聽得到的事：[標題, 內容]
const HABITS = {
  step: ['走路', '走路要有聲音。'],
  hand: ['看手之前', '先說「手伸出來我看看」。'],
  smell: ['藥水', '每天下午灑一次，灑的時候門關著。'],
  shelf: ['藥架', '架子上的東西不讓別人碰，都是他自己拿。'],
  home: ['老家', '有人問，他一律說忘了。'],
  bowl: ['晚飯', '一碗不夠，會添第二碗。'],
  glove: ['看完之後', '每個人都要唸一句「手套記得戴」。'],
  burn: ['燙傷', '塞進雪裡，不泡熱水。'],
  half: ['睡不著的', '只給半匙藥，不給整匙。'],
  debt: ['老兵', '欠他半壺酒，說好下雪就還。']
};
// 晚上在哪裡：at 站的地方、face 面向哪裡（度）、look 看進去的地方、win 那扇窗畫在哪裡（沒有 = 門後、屋角）；folk 誰在裡面 [代號, x, y, 方向, 姿勢]
// n = 第幾夜；say = 他們說的話
const SPOTS = [
  { id: 'hand', n: 1, at: [20, 31], face: 90, look: [21.6, 36.4], win: [20, 32.7], folk: [['g3', 20.6, 36.6, 0, P.GROUND], ['g7', 23, 36.4, 180, P.GROUND]],
    say: [['g3', '你的手給軍醫看了沒？'], ['g7', '明天去。'], ['g3', '他一定先叫你把手伸出來。'], ['g7', '「手伸出來我看看。」每次都這一句。']] },
  { id: 'smell', n: 1, at: [46.5, 17.6], face: 0, look: [50, 16.5], folk: [['g1', 49.7, 17.6, 0, 0], ['g2', 51, 17.8, 180, 0]],
    say: [['g2', '醫務室下午又關著門。'], ['g1', '灑藥水啊。他每天下午都要灑一次。'], ['g2', '那味道，在這裡都聞得到。']] },
  { id: 'shelf', n: 1, at: [56, 28.6], face: -90, look: [55, 25.6], folk: [['g5', 54.2, 25.6, 0, P.GROUND], ['g6', 56, 25.4, 180, P.GROUND]],
    say: [['g5', '我只是想自己拿個糖漿，他臉就黑了。'], ['g6', '他架子上的東西，誰碰都不行。'], ['g5', '「坐著，我拿。」'], ['g6', '對，就這句。']] },
  { id: 'home', n: 1, at: [8.7, 26.4], face: 180, look: [5.4, 25], folk: [['veteran', 5.4, 24.4, 90, 0], ['sentry', 5.4, 26, -90, 0]],
    say: [['sentry', '軍醫老家到底在哪？'], ['veteran', '認識三年，我也不知道。'], ['sentry', '我問過，他說忘了。'], ['veteran', '誰問都是忘了。']] },
  { id: 'bowl', n: 1, at: [68, 13.4], face: 180, look: [64, 13.2], win: [67.4, 13.4], out: [59, 23.4], folk: [['cook', 63.4, 12.65, -90, P.STIR], ['g4', 61.9, 13.4, 0, 0]],
    say: [['g4', '這碗留給誰的？'], ['cook', '軍醫。他一碗不夠，每天都要添。'], ['g4', '那麼瘦，都吃到哪去了。']] },
  { id: 'glove', n: 2, at: [20, 31], face: 90, look: [21.6, 36.4], win: [20, 32.7], folk: [['g4', 20.6, 36.6, 0, P.GROUND], ['g8', 23, 36.4, 180, P.GROUND]],
    say: [['g4', '你手套呢？'], ['g8', '濕的，晾著。'], ['g4', '明天軍醫看完又要唸。'], ['g8', '「手套記得戴。」每個人都要唸一遍才放你走。']] },
  { id: 'burn', n: 2, at: [68, 13.4], face: 180, look: [64, 13.2], win: [67.4, 13.4], folk: [['cook', 63.4, 12.65, -90, P.STIR], ['g1', 61.9, 13.4, 0, 0]],
    say: [['cook', '嘶——又燙到。'], ['g1', '泡熱水？'], ['cook', '泡什麼熱水。軍醫說過，燙到就塞進雪裡。']] },
  { id: 'half', n: 2, at: [13.4, 18.9], face: -90, look: [14.6, 14.6], win: [13.4, 17.7], folk: [['commander', 15.5, 14.1, 90, 0], ['sentry', 14.4, 15.9, -60, 0]],
    say: [['sentry', '又沒睡？'], ['commander', '去跟軍醫要藥，他只給半匙。'], ['sentry', '半匙哪夠。'], ['commander', '他說喝一整匙，敵人來了都叫不醒。']] },
  { id: 'debt', n: 2, at: [8.7, 26.4], face: 180, look: [5.4, 25], folk: [['veteran', 5.4, 24.4, 90, 0], ['g2', 5.4, 26, -90, 0]],
    say: [['g2', '你昨天在唸什麼酒？'], ['veteran', '軍醫欠我的。半壺。'], ['g2', '他會還？'], ['veteran', '他說下雪就還。你看看這雪。']] }
];

// ------------------------------------------------------------------ 白天的題目：who 誰問的、lines 開口說的、opts 選項（第一個是對的）、ok、no（每個選錯的一句）、habit
const Q = {
  hand: { who: 'g7', lines: ['軍醫，我的手。'], opts: ['手伸出來我看看。', '哪裡痛？', '先把鞋脫了。'], ok: '喏。這兩根沒什麼感覺。', no: ['哪裡痛……手啊。你平常不是都說「手伸出來我看看」？……累了吧你。', '鞋？……喔，腳也順便看。手先伸出來給你看，不然你又要唸。'], habit: 'hand' },
  smell: { who: 'g2', lines: ['咳兩天了。', '……你這裡今天味道怎麼這麼重？'], opts: ['剛灑過藥水。', '沒有味道。', '湯打翻了。'], ok: '難怪。我還以為是我的鼻子。', no: ['沒有？……喔，下午灑的藥水嘛，你自己聞習慣了。', '湯？……是藥水吧，你每天下午都灑。你也凍糊塗了。'], habit: 'smell' },
  shelf: { who: 'g5', lines: ['我來拿糖漿。', '就架子上那瓶？我自己拿。'], opts: ['坐著，我拿。', '你拿吧。', '沒有了。'], ok: '好好好，我坐著。', no: ['真的？……不要，你是在試我。你那架子誰碰過。你拿。', '不就在那裡嗎？……喔，你是叫我不要碰。知道啦，你拿。'], habit: 'shelf' },
  glove: { who: 'g8', lines: ['好多了。', '……沒別的要說了？'], after: true, opts: ['手套記得戴。', '沒有了。', '明天再來。'], ok: '就知道。', no: ['不唸手套了？……你今天是真的累。我會戴，我會戴。', '明天還要來？……喔，來給你看我手套有沒有戴。行。'], habit: 'glove' },
  burn: { who: 'cook', lines: ['看一下，又燙到了。', '這要怎麼弄？'], opts: ['塞進雪裡。', '泡熱水。', '包起來就好。'], ok: '知道了。站門口塞去。', no: ['泡熱水？……你在酸我上次泡熱水那件事吧。行，塞雪裡。', '不先塞雪裡？……喔，雪我自己會塞，你只管包。'], habit: 'burn' },
  half: { who: 'sentry', lines: ['指揮官又沒睡，叫我來拿藥。', '給幾匙？'], opts: ['半匙。', '一匙。', '叫他自己來。'], ok: '半匙。跟他說了他也不會信。', no: ['一匙？……喔，你是說分兩次，一次半匙。我跟他說。', '他自己來你也是給半匙。我直接拿半匙走了。'], habit: 'half' },
  // 新兵問的
  'r:home': { who: 'recruit', lines: ['軍醫，你老家在哪裡啊？'], topic: '問他老家在哪', opts: ['忘了。', '南邊。', '山下。'], ok: '哪有人忘記的。', no: ['南邊？大家都說你忘了耶。……不想講就算了嘛。', '山下？那不就跟沒說一樣。大家都說你一律說忘了。'], habit: 'home' },
  'r:bowl': { who: 'recruit', lines: ['軍醫，你晚飯都吃幾碗？'], topic: '問他晚飯吃幾碗', opts: ['兩碗。', '一碗。', '不吃。'], ok: '真好，我那碗都是湯。', no: ['一碗？廚子說你每天都要添。……你是怕別人說話吧。', '不吃？你明明都添第二碗。……你在逗我。'], habit: 'bowl' },
  'r:hand': { who: 'recruit', lines: ['我想學看診。第一句要說什麼？'], topic: '問他看診先說什麼', opts: ['手伸出來我看看。', '哪裡痛？', '坐下。'], ok: '手伸出來我看看。……好，記住了。', no: ['哪裡痛？不是「手伸出來我看看」嗎？……看病人啦，我懂。', '坐下？……喔，坐下之後才是「手伸出來我看看」。'], habit: 'hand' },
  'r:debt': { who: 'recruit', lines: ['老兵說你欠他東西，是什麼啊？'], topic: '問他欠老兵什麼', opts: ['半壺酒。', '一雙襪子。', '沒有欠。'], ok: '他說下雪就要跟你討。', no: ['襪子？他說是半壺酒。……你還不只欠一樣啊。', '沒有？他說半壺酒，下雪就還。……你打算賴掉對不對。'], habit: 'debt' },
  'r:half': { who: 'recruit', lines: ['睡不著的人來拿藥，我要給幾匙？'], topic: '問他睡不著的給幾匙', opts: ['半匙。', '一匙。', '兩匙。'], ok: '半匙。好。', no: ['一匙？指揮官說你只給半匙。……喔，你在考我。', '兩匙？！……半匙啦，指揮官講過。你嚇我。'], habit: 'half' },
  'r:shelf': { who: 'recruit', lines: ['退燒的藥在架子上對不對？我去拿。'], topic: '說要幫他拿藥', opts: ['坐著，我拿。', '你拿吧。', '沒有了。'], ok: '喔。……對，你那架子不能碰。', no: ['真的可以？……算了，上次有人碰，你臉黑了一整天。你拿。', '沒有了？……喔，你是叫我別碰。那你拿嘛。'], habit: 'shelf' },
  'r:glove': { who: 'recruit', lines: ['他的手也凍裂了，我幫他包好了。', '最後還要跟他說什麼嗎？'], topic: '問他包好手以後要說什麼', opts: ['手套記得戴。', '不用了。', '明天再來。'], ok: '手套記得戴。……他聽得到嗎？', no: ['不用？你每個人都要唸手套的。……也對，他又聽不到。', '明天？……喔，明天再跟他唸手套。好。'], habit: 'glove' },
  'r:burn': { who: 'recruit', lines: ['廚子又燙到的話，要泡熱水嗎？'], topic: '問他燙傷怎麼辦', opts: ['塞進雪裡。', '泡熱水。', '不用管他。'], ok: '塞雪裡。他一定又要叫。', no: ['真的泡熱水？廚子說你叫他塞雪裡。……你在生他的氣。', '不管他？……他說你都叫他塞雪裡，他自己會塞啦。'], habit: 'burn' }
};
const DAYS = {
  1: { id: 'clinic', on: '29 天前', title: '二十九天前', list: ['hand', 'smell', 'shelf'], ask: ['r:home', 'r:bowl', 'r:hand'], stiff: 2 },
  2: { id: 'rounds', on: '28 天前', title: '二十八天前', list: ['ugly', 'burn', 'glove', 'half'], ask: ['r:debt', 'r:half', 'r:burn'], stiff: 1 }
};
// 當天半夜：誰睡在哪張床（[誰, x, y, 方向]）、他站在小間的哪裡、戟打得到多遠
const ABED = [['recruit', 20.2, 34, -90], ['veteran', 18.6, 34, -90], ['cook', 18.55, 41.05, 90], ['g1', 24.6, 34, -90], ['g2', 26.15, 34, -90], ['g3', 27.7, 34, -90], ['g4', 21.55, 41.05, 90], ['g5', 23.05, 41.05, 90], ['g6', 24.55, 41.05, 90], ['g7', 27.55, 41.05, 90], ['g8', 29.05, 41.05, 90]];
const FOE = [14.7, 37.3], REACH = 50;
const NIGHTS = { 1: { id: 'eaves', on: '30 天前', title: '三十天前', sec: 100, stiff: 3 }, 2: { id: 'copy', on: '29 天前', title: '二十九天前', sec: 110, stiff: 2 } };
const CURE = { hand: '藥膏', smell: '糖漿', shelf: '糖漿', glove: '藥膏', burn: '布條', half: '藥瓶', ugly: '藥膏' };
const TEAR = 4;                                             // 幾道就撐不住

// ------------------------------------------------------------------ 文件：一頁 = [樣式, 字, 印的, 頁角, 劃掉的, 日期, 字有多歪（沒寫 = 照樣式）]
const OLD = ['廚子。燙傷。雪敷，不聽話。', '指揮官。睡不著。半匙，別多給。'], TOES = '哨兵。凍傷，截兩趾。';
const pages = n => OLD.map(t => ['record', t]).concat(n > 1 ? [['record', n > 3 ? TX.over : TOES, '', '', '', '', 1.6]] : [], n > 2 ? [['record', TX.gone, '', '', '', '', 1.3]] : [], n > 0 ? [['record', TX.chart, '', '', '', '', 2.2]] : [], [['record', TX.last], ['back', TX.lastBack]]);
const DOCS = { chart: ['chart', '病歷', 'record', pages(0)], 'chart:1': ['chart:1', '病歷', 'record', pages(1)], 'chart:2': ['chart:2', '病歷', 'record', pages(2)], 'chart:3': ['chart:3', '病歷', 'record', pages(3)], 'chart:4': ['chart:4', '病歷', 'record', pages(4)] };
// 記下來的事：habits:代號.代號…（跟著進度存在瀏覽器裡）
const listOf = id => { const m = /^habits:([a-z.]{1,90})$/.exec(id); if (!m) return null; const l = m[1].split('.'); return l.every((k, i) => Object.prototype.hasOwnProperty.call(HABITS, k) && l.indexOf(k) === i) ? l : null; };
function doc(id) {
  if (Object.prototype.hasOwnProperty.call(DOCS, id)) return DOCS[id];
  const l = typeof id === 'string' ? listOf(id) : null; if (!l) return null;
  const out = []; for (let i = 0; i < l.length; i += 5) out.push(['habit', l.slice(i, i + 5).map(k => HABITS[k][0] + '：' + HABITS[k][1]).join('\n')]);
  return [id, '記下來的事', 'habit', out];
}

// ------------------------------------------------------------------ 小工具
const lead = s => s.person('lead'), mate = s => s.person('mate'), isLead = p => p.sy.role === 'lead', isMate = p => p.sy.role === 'mate';
const dist = (p, x, y) => (p ? Math.hypot(p.x - x * T, p.y - y * T) : Infinity);
function at(s, key, t) { if (!s.body(key)) s.actor(key); s.put(key, t[0], t[1], t[2]); s.pose(key, t[3] || 0); }
function clear(s) { for (const k of s.actors.keys()) s.hide(k); }
function doors(s, open) { for (const d of s.map.doors) s.door(d.id, d.id === 'block' || d.id.indexOf('pile') === 0 || open.indexOf(d.id) >= 0); }
function inside(s, p, id) { const z = s.map.zones.find(q => q.id === id); return !!p && !!z && p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h; }
function* cut(s, sec) { s.black(null, 1, sec || 0.9); s.hold(); yield (sec || 0.9) + 0.25; s.settle(); s.fresh(); }
function* knock(s, key, to) { s.sfx(to, 'knock', 34, 32.6); for (let i = 0; i < 3; i++) { const p = s.body(key); if (!p) return; s.emit(to, 'act', p.id, ACT.KNOCK, 0.19); yield 0.21; } yield 0.4; }
// 等另一位做一件事：他走了、或等太久了就自己接下去
const wm = (s, f, max) => s.until(() => !mate(s) || f(), max);
const has = (s, k) => (s.mem.habits || []).indexOf(k) >= 0;
// 記住一件事：卡片、身上那一份跟著換
function gain(s, k) {
  const p = lead(s); if (!p || has(s, k)) return;
  s.mem.habits.push(k); s.mem.fresh = k;
  const d = doc('habits:' + s.mem.habits.join('.'));
  p.sy.docs = p.sy.docs.filter(x => x[0].indexOf('habits:') !== 0).concat([d]);
  s.emit('lead', 'card', HABITS[k][0], HABITS[k][1]); s.sfx('lead', 'paper');
}
function chart(s, n) { const p = lead(s); s.mem.chart = Math.max(s.mem.chart || 0, n); if (p) { const id = s.mem.chart ? 'chart:' + s.mem.chart : 'chart'; p.sy.docs = [DOCS[id]].concat(p.sy.docs.filter(x => x[0].split(':')[0] !== 'chart')); } }
// 面板、裂了幾道
function skin(s) { s.set('lead', { skin: s.mem.worn ? [s.mem.cracks, s.mem.sewn, s.mem.face ? 1 : 0] : null }); }
function panels(s, on) { s.panel('lead', '皮行者', on, '？', ['扮演', '軍醫']); s.panel('mate', '新兵', on); }
function crack(s) { s.mem.cracks++; skin(s); s.sfx('lead', 'rip'); s.emit('lead', 'shake', 2); }
// 每一場的開頭
function open(s, id, light, on, door) {
  s.scene(id, 1, light); s.fresh(); s.clearProps(); clear(s); doors(s, door); s.task(null);
  s.set(null, { only: null, item: 0 }); s.world.quiet = []; Object.assign(s.mem, { apart: false, busy: false, seeing: false, asking: false, late: false });
  panels(s, on); skin(s);
  if (!mate(s)) s.actor('recruit', MED.help[0], MED.help[1], 180);
  s.set('lead', { goal: null }); s.set('mate', { goal: null });
}
const stiff = (s, n) => { s.world.stiff = n ? ['medic', n] : null; };
// 旁邊沒有人的時候，才聽得到皮拉緊的聲音；裂得越多越常
function* creak(s) {
  for (;;) {
    yield Math.max(2.2, 6.5 - s.mem.cracks * 1.1) * (0.7 + Math.random() * 0.7);
    const p = lead(s); if (!p) return;
    if (!s.mem.worn || (p.sy.black && p.sy.black[0] > 0.5) || p.sy.line || Array.from(s.room.players.values()).some(q => q !== p && q.alive && s.close(p, q, 118) && s.visible(p, q))) continue;
    s.sfx('lead', 'skin');
  }
}
// 走過一扇關著的門（門不打開：另一位看得到門）
function* through(s, x, y0, y1) { s.hold('lead'); s.sfx('lead', 'door', x, 32.6); yield* s.slide('medic', x, y0, 0.25); yield* s.slide('medic', x, y1, 0.55); s.free('lead', 0); }
const say = (s, who, text, o) => s.say({ who, text }, o);
const narr = (s, text, o) => s.say({ text }, Object.assign({ to: 'lead' }, o));

const two = fs.existsSync(path.join(__dirname, 'story-scrawl-two.js')) ? require('./story-scrawl-two.js') : null;
const kit = { TX, W, HABITS, inside, COT: [20.05, 41.05], SPOTS, Q, DAYS, MED, SEATS, lead, mate, isLead, isMate, dist, at, inside, knock, wm };
const TW = two ? two(kit) : null;
// 另一位自己的那一段；沒有人（或單機）就不演
function other(s, name, ...a) { if (TW && mate(s)) return s.run(TW[name](s, ...a)); return { done: true }; }

// ------------------------------------------------------------------ 照鏡子：縫一道、練表情
const FACES = ['笑', '皺眉', '點頭'];
function* mirror(s, o) {
  o = o || {}; const p = lead(s); if (!p) return;
  s.mem.busy = true; s.hold('lead'); s.look('medic', -90); let did = -1, face = 0, quit = false, used = false;
  const show = (mode, f) => s.shot('lead', SHOT.MIRROR, mode, f || 0, s.mem.cracks, s.mem.sewn);
  show(o.first ? 3 : 0);
  if (o.first) { yield 4.6; s.shot('lead'); s.free('lead', 0); s.mem.busy = false; return; }
  yield 0.7;
  while (!quit) {
    const no = !s.mem.cracks || !!o.faces, opts = [[s.mem.cracks ? (o.faces ? '沒有針線' : '縫一道') : '沒有要縫的了', no], ['練表情'], ['走開']]; did = -1;
    s.offer(p, '', opts, i => { if (i || !no) did = i; });
    yield () => did >= 0 || !!(o.stop && o.stop()); s.offer(p, '', null);
    if (did === 0) { show(1); s.pose('medic', P.SEW); yield 8; s.pose('medic', 0); s.mem.cracks--; s.mem.sewn = Math.min(6, s.mem.sewn + 1); skin(s); s.sfx('lead', 'thread'); show(0); yield 0.4; used = true; }
    else if (did === 1) {
      let k = -1; s.offer(p, '', FACES.map(t => [t]), i => { k = i; }); yield () => k >= 0 || !!(o.stop && o.stop()); s.offer(p, '', null);
      if (k >= 0) { face = k; show(2, face * 4 + Math.min(3, s.mem.prac[face]++)); yield 5; s.mem.face = true; skin(s); used = true; }
      show(0);
    } else quit = true;
  }
  s.shot('lead'); s.free('lead', 0); s.mem.busy = false; if (o.done) o.done(used);
}

// ------------------------------------------------------------------ 晚上
function* night(s, n) {
  const N = NIGHTS[n], over = () => s.clock >= s.mem.dawn;
  open(s, N.id, 'night', N.on, ['med', 'store']); stiff(s, N.stiff);
  s.mem.dawn = Infinity; s.mem.face = false; skin(s); if (!mate(s)) at(s, 'recruit', [27.55, 41.05, 90, P.LIE]);
  at(s, 'medic', [MED.desk[0], 36.2, -90, 0]); s.set('lead', { only: 'lead' });
  const here = SPOTS.filter(q => q.n === n), left = here.concat(SPOTS.filter(q => q.n < n && !has(s, q.id)));
  for (const q of here) for (const f of q.folk) at(s, f[0], f.slice(1));
  // 沒在說話的人：睡了
  for (const [k, x, y, a] of [['shield', 12, 36.3, -90], ['g3', 24.6, 34, -90], ['g6', 26.15, 34, -90], ['g7', 27.7, 34, -90], ['g2', 23.05, 41.05, 90], ['g5', 24.55, 41.05, 90]]) if (!here.some(q => q.folk.some(f => f[0] === k))) at(s, k, [x, y, a, P.LIE]);
  for (const q of here) if (q.win) s.mark('lead', 'win' + q.id, MARK.LIT, q.win[0], q.win[1], q.win[0] > 60 ? 90 : 0);
  s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75); s.mark('lead', 'mound', MARK.MOUND, GRAVE[0], GRAVE[1]);
  s.black(null, 1, 0, N.title, '夜裡'); s.hold();
  const his = other(s, 'night', n);
  s.run(creak(s));
  yield 2.6; s.black('lead', 0, 1.2); yield 1.2;
  if (n === 1) {
    yield* narr(s, '臉上裂了一道。鏡子在桌子旁邊。');
    s.free('lead', 0); let sewn = false;
    s.task('lead', [['到鏡子前面縫好']]); s.set('lead', { goal: () => (s.mem.busy ? [] : [[MED.glass[0] * T, MED.glass[1] * T]]) });
    s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 26, text: '照鏡子', show: p => isLead(p) && !s.mem.busy, use: () => s.run(mirror(s, { done: () => { sewn = true; } })) });
    yield () => sewn; s.drop('glass');
    yield* narr(s, '他們還沒睡。窗戶外面聽得到他們說話。');
  } else yield* practice(s);
  // ---- 蠟燭開始燒 ----
  s.free('lead', 0); s.mem.dawn = s.clock + N.sec; s.timer('lead', N.sec);
  const heard = () => s.mem.habits.length - n0, n0 = s.mem.habits.length;
  let told = '', rest = false;
  const list = () => { const t = heard() + '／' + left.length; if (t !== told) { told = t; s.task('lead', [['聽他們怎麼說你', !left.some(q => !has(s, q.id)), t], ['天亮以前回醫務室']]); } };
  list(); s.set('lead', { goal: p => { if (s.mem.busy) return []; const l = left.filter(q => !has(s, q.id)).sort((a, b) => dist(p, a.at[0], a.at[1]) - dist(p, b.at[0], b.at[1])); return l.slice(0, 2).map(q => [q.at[0] * T, q.at[1] * T]).concat(l.length ? [] : [[MED.desk[0] * T, MED.desk[1] * T]]); } });
  for (const q of left) s.prop('ear:' + q.id, { x: q.at[0], y: q.at[1], r: 24, text: '聽', show: p => isLead(p) && !s.mem.busy && !has(s, q.id) && !over(), use: () => s.run(listen(s, q)) });
  s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 26, text: '照鏡子', show: p => isLead(p) && !s.mem.busy, use: () => s.run(mirror(s, { stop: over })) });
  s.prop('dawn', { x: MED.desk[0], y: 36.6, r: 18, text: '坐到天亮', show: p => isLead(p) && !s.mem.busy, use: () => { rest = true; } });
  yield () => { list(); return !s.mem.busy && (rest || over()); };
  s.timer('lead'); s.hold('lead'); s.task('lead'); s.black('lead', 1, 1.4); yield 1.6;
  if (!his.done) { s.mem.late = true; yield wm(s, () => his.done, 9); }
  s.mem.day = s.mem.cracks;
  yield* cut(s, 0.6);
}
// 站在外面聽：鏡頭看進去；同一間屋裡的另一位看得到他們頭上的字
function* listen(s, q) {
  s.mem.busy = true; s.hold('lead');
  yield* s.slide('medic', q.at[0], q.at[1], 0.3); s.look('medic', q.face); s.pose('medic', P.LISTEN);
  // 之前漏掉的：同樣的人換到這裡來說（畫面上只看得到窗裡的影子，位置不重要）
  for (const f of q.folk) { const b = s.body(f[0]); if (!b || !b.alive || (dist(b, f[1], f[2]) > 40 && !(inside(s, b, 'dorm') && q.look[1] > 33))) at(s, f[0], f.slice(1)); }
  s.camera('lead', q.look[0], q.look[1]); yield 0.9;
  for (const [k, t] of q.say) {
    const m = mate(s), b = s.body(k);
    if (m && b && s.close(m, b, 150)) s.bubble(k, t, 2.6, 'mate');
    yield* say(s, k, t, { to: 'lead', time: Math.max(1.9, 0.9 + t.length * 0.11), gap: 0.1 });
  }
  s.camera('lead'); s.pose('medic', 0); gain(s, q.id); yield 0.5;
  s.free('lead', 0); s.mem.busy = false;
}
// 照著病歷上的字練；翻到最後一頁
function* practice(s) {
  s.free('lead', 0); let step = 0, act = false;
  s.task('lead', [['照著病歷練字']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] });
  s.prop('write', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '坐下', show: p => isLead(p) && !act, use: () => { act = true; } });
  yield () => act; s.drop('write'); const p = lead(s); s.mem.busy = true;
  s.hold('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.pose('medic', P.WRITE);
  chart(s, 0); s.read(p, 'chart'); yield () => !lead(s).sy.doc;
  while (step < 3) {
    s.shot('lead', SHOT.WRITE, step, OLD[step & 1]); s.sfx('lead', 'pen'); yield 3.4; s.sfx('lead', 'pen'); yield 0.8;
    step++; let go = false;
    if (step < 3) { s.offer(p, '', [['再寫一次']], () => { go = true; }); yield () => go; s.offer(p, '', null); }
  }
  s.shot('lead', SHOT.PAGE, 0, TX.last); s.sfx('lead', 'paper'); yield 1.6;
  let pick = -1; const ask = tried => s.offer(p, '', [[TX.tear, tried], ['闔上']], i => { pick = i; });
  ask(false); yield () => pick >= 0;
  if (pick === 0) {
    s.offer(p, '', null); s.shot('lead', SHOT.PAGE, 1, TX.last); yield 4.6;
    yield* narr(s, '手停住了。'); yield* narr(s, '他會寫的字，都是從這一本看來的。');
    pick = -1; ask(true); yield () => pick === 1;
  }
  s.offer(p, '', null); s.shot('lead'); s.pose('medic', 0); s.mem.busy = false; yield 0.4;
}

// ------------------------------------------------------------------ 白天：看診、晚飯
function* day(s, n) {
  const D = DAYS[n]; let keep = s.mem.day === undefined ? s.mem.cracks : s.mem.day;
  for (s.mem.tries = 0; ; s.mem.tries++) {
    s.mem.cracks = keep; s.mem.torn = false;
    yield* shift(s, n);
    if (!s.mem.torn) return;
    // 撐不住了：回到這天早上。記下來的事留著
    s.settle(); s.hold(); s.offer(lead(s), '', null); s.shot('lead', SHOT.MIRROR, 4, 0, TEAR, s.mem.sewn); s.sfx('lead', 'rip'); yield 2.6;
    s.black(null, 1, 0.8); yield 1; s.shot('lead'); s.black('lead', 1, 0, '皮撐不住了。', '回到這天早上', 2); s.black('mate', 1, 0, D.title, ''); yield 3;
    keep = Math.min(2, keep);
  }
}
// 選一個回答：順序每次不一樣；選錯了對方自己圓過去
function* answer(s, id) {
  const q = Q[id], p = lead(s), order = [0, 1, 2].sort(() => Math.random() - 0.5); let k = -1;
  s.offer(p, '', order.map(i => [q.opts[i].replace(/。$/, '')]), i => { k = order[i]; }); yield () => k >= 0; s.offer(p, '', null);
  yield* say(s, 'medic', q.opts[k]);
  if (k === 0) { yield* say(s, q.who, q.ok); return true; }
  s.pose(q.who, q.who === 'recruit' ? 0 : P.SIT); yield 0.7;                        // 愣一下
  if (s.mem.face) { s.mem.face = false; skin(s); } else crack(s);
  yield* say(s, q.who, q.no[k - 1]); gain(s, q.habit);
  if (s.mem.cracks >= TEAR) { if (s.mem.tries < 2) s.mem.torn = true; else { s.mem.cracks = TEAR - 1; skin(s); } }      // 同一天重來兩次之後就不再重來：怎麼答都走得下去
  return false;
}
// 一位病人：叫進來 → 問答 → 拿東西 → 弄好 → 出去
function* patient(s, id, D) {
  const q = Q[id], who = id === 'ugly' ? 'veteran' : q.who, back = [33.2 + Math.random() * 0.6, 30.2];
  s.free(null, 0); s.set(null, { goal: null });
  if (mate(s)) {
    let call = false; s.task('mate', [['叫下一個進來']]); s.set('mate', { goal: () => [[MED.wait[0] * T, MED.wait[1] * T]] });
    s.prop('call', { x: 34, y: 34.4, r: 34, text: '叫下一個', pri: 2, show: p => isMate(p) && !call, use: () => { call = true; } });
    yield wm(s, () => call || s.mem.torn, 16); s.drop('call'); s.bubble('recruit', '下一個——', 1.8); s.task('mate'); s.set('mate', { goal: null });
  } else { yield 1; s.look('recruit', -90); s.bubble('recruit', '下一個——', 1.8); yield 0.6; }
  s.sfx(null, 'door', 34, 32.6); yield* s.walk(who, 33.6, 34.6, 58); yield* s.walk(who, MED.seat[0], MED.seat[1], 50); s.look(who, 0); s.pose(who, P.SIT);
  // ---- 他過來看 ----
  let on = false; s.task('lead', [['看診']]); s.set('lead', { goal: () => (on ? [] : [[s.body(who).id]]) });
  s.prop('see', { at: who, r: 34, text: '看診', pri: 2, show: p => isLead(p) && !on && !s.mem.asking, use: () => { on = true; } });
  yield () => s.mem.torn || (on && !s.mem.asking && !s.mem.busy); s.drop('see'); if (s.mem.torn) return; s.set('lead', { goal: null }); s.hold('lead');
  s.mem.seeing = true; yield* s.slide('medic', MED.me[0], MED.me[1], 0.5); s.look('medic', 180); yield 0.3;
  if (id === 'ugly') {
    let k = -1; yield* s.say(TX.ugly0); s.offer(lead(s), '', [[TX.uglyA], [TX.uglyB], [TX.uglyC]], i => { k = i; }); yield () => k >= 0; s.offer(lead(s), '', null);
    yield* say(s, 'medic', [TX.uglyA, TX.uglyB, TX.uglyC][k]); yield 0.6; yield* s.say(TX.ugly1);
  } else if (!q.after) { for (const t of q.lines) yield* say(s, who, t); yield* answer(s, id); if (s.mem.torn) return; } else yield* say(s, who, '軍醫，手裂了。');
  s.free('lead', 0); s.mem.seeing = false;
  // ---- 拿東西、弄好；另一位端熱水 ----
  let got = false, done = false, tub = !mate(s);
  const thing = CURE[id];
  s.task('lead', [['拿' + thing]]); s.set('lead', { goal: () => (got ? [[s.body(who).id]] : [[MED.shelf[0] * T, MED.shelf[1] * T]]) });
  s.prop('shelf', { x: MED.shelf[0], y: MED.shelf[1], r: 26, text: '拿' + thing, show: p => isLead(p) && !got && !s.mem.asking, use: p => { p.aim = 0; s.sfx(null, 'clink', 37, 37.6); s.work(p, 0.9, 0, () => { got = true; s.item('medic', ITEM.SALVE); s.task('lead', [[id === 'half' ? '交給他' : '幫他弄好']]); }); } });
  const water = mate(s) ? s.run(TW.water(s, who, () => { tub = true; })) : s.run(helper(s));
  s.prop('treat', { at: who, r: 32, text: id === 'half' ? '給他' : '弄好', pri: 2, show: p => isLead(p) && got && !done && !s.mem.asking, use: p => { p.aim = Math.atan2(s.body(who).y - p.y, s.body(who).x - p.x); s.sfx(null, 'cloth', 33.4, 36.8); s.work(p, id === 'half' ? 0.7 : 2, P.KNEEL, () => { done = true; s.item('medic', 0); }); } });
  yield () => done || s.mem.torn; yield wm(s, () => tub || s.mem.torn, 14); s.stop(water); for (const k of ['shelf', 'treat', 'tub', 'set']) s.drop(k); s.mark(null, 'tub'); s.item('medic', 0);
  if (mate(s)) Object.assign(mate(s).sy, { carry: null, pose: 0, work: null }); s.set(null, { goal: null }); s.item('recruit', 0); s.task(null);
  yield () => !s.mem.asking && !s.mem.busy; if (s.mem.torn) return;
  if (q && q.after) { s.hold('lead'); s.mem.seeing = true; s.look('medic', 180); for (const t of q.lines) yield* say(s, who, t); yield* answer(s, id); s.mem.seeing = false; if (s.mem.torn) return; s.free('lead', 0); }
  s.pose(who, 0); yield 0.3; if (id !== 'half') s.bubble(who, id === 'ugly' ? '謝了。' : '走了。', 1.6);
  s.run((function* () { yield* s.walk(who, 34, 34, 50); yield* s.walk(who, back[0], 30.4, 56); yield* s.walk(who, 27, 30.6, 56); s.hide(who); })());
  yield 1.2;
}
// 沒有第二位玩家的時候，新兵自己端水
function* helper(s) { if (mate(s)) return; s.pose('recruit', 0); yield* s.walk('recruit', MED.tub[0], MED.tub[1], 44); s.item('recruit', ITEM.BASIN); yield 0.8; yield* s.walk('recruit', 32.4, 38.2, 38); s.item('recruit', 0); s.mark(null, 'tub', MARK.TUB, 32.3, 37.7); yield 3; s.mark(null, 'tub'); yield* s.walk('recruit', MED.help[0], MED.help[1], 44); s.look('recruit', 180); }
// 新兵的問題 → 他要回答的題目
function* asked(s, id) {
  s.mem.asking = true; s.mem.askDone = true; s.hold(); s.hush(lead(s)); { const w = lead(s).sy.work; if (w) { w.until = s.clock; yield 0.1; } }
  s.face('recruit', 'medic'); s.face('medic', 'recruit'); yield 0.3;
  for (const t of Q[id].lines) yield* say(s, 'recruit', t);
  yield* answer(s, id);
  s.mem.asking = false; if (!s.mem.torn) s.free(null, 0);
}
function* shift(s, n) {
  const D = DAYS[n];
  open(s, D.id, 'day', D.on, ['med', 'cmd', 'mess', 'store', 'dorm', 'room']); stiff(s, D.stiff);
  s.mem.askDone = false; skin(s);
  at(s, 'medic', [35.4, 36.4, 180, 0]); at(s, 'recruit', [MED.help[0], MED.help[1], 180, 0]);
  s.mark(null, 'stool', MARK.STOOL, MED.seat[0] - 0.1, MED.seat[1] + 0.1); s.mark(null, 'tray', MARK.TUB, 31.6, 37.5); s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75);
  D.list.forEach((id, i) => at(s, id === 'ugly' ? 'veteran' : Q[id].who, [32.8 - i * 1.1, 30.7, 0, 0]));
  s.black(null, 1, 0, D.title, ''); s.hold(); yield 2.4; s.black(null, 0, 1.2); yield 1.2; s.free(null, 0);
  s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 22, text: '照鏡子', pri: 0, show: p => isLead(p) && !s.mem.seeing && !s.mem.asking && !s.mem.busy, use: () => { s.mem.busy = true; s.shot('lead', SHOT.MIRROR, 0, 0, s.mem.cracks, s.mem.sewn); s.hold('lead'); s.run((function* () { let q = false; s.offer(lead(s), '', [['走開']], () => { q = true; }); yield () => q; s.offer(lead(s), '', null); s.shot('lead'); s.mem.busy = false; s.free('lead', 0); })()); } });
  if (mate(s)) TW.asking(s, n, id => s.run(asked(s, id)));
  for (let i = 0; i < D.list.length; i++) {
    yield* patient(s, D.list[i], D); if (s.mem.torn) return;
    if (i === 0 && !mate(s) && !s.mem.askDone) { s.look('recruit', -90); yield 0.8; yield* asked(s, D.ask[0]); }
    if (s.mem.torn) return;
  }
  if (!s.mem.askDone) {                                     // 病人都走了，他還沒問
    if (mate(s)) { s.task('mate', [['跟軍醫說話']]); s.set('mate', { goal: () => [[s.body('medic').id]] }); yield wm(s, () => s.mem.askDone, 30); }
    if (!s.mem.askDone) yield* asked(s, D.ask[0]);
    yield () => !s.mem.asking;
  }
  yield () => !s.mem.asking; if (s.mem.torn) return;
  s.drop('ask'); s.drop('glass'); s.task(null); yield 0.8;
  yield* cut(s);
  yield* supper(s, n);
}
// 晚飯：不管選什麼，那一碗最後都推給旁邊的人
function* supper(s, n) {
  const D = DAYS[n], to = n === 1 ? 'recruit' : 'shield';
  open(s, D.id, 'evening', D.on, ['mess']); s.mem.apart = false;
  for (const k of Object.keys(SEATS)) at(s, k, SEATS[k]);
  if (n === 2) s.pose('shield', P.SIT);
  s.mark(null, 'bowl', MARK.BOWL, 54.9, 16.85); if (n === 1) s.mark(null, 'bowl2', MARK.EMPTY, 54.9, 17.1);
  s.hold(); s.black(null, 1, 0, '', '晚飯'); s.camera(null, 54.6, 16.6); yield 1.6; s.black(null, 0, 1); yield 1.4;
  const mur = s.run((function* () { const L = [['g3', '今天的湯有肉味。'], ['g7', '是你餓了。'], ['veteran', '吃你的。'], ['g5', '柴還夠燒幾天？']]; for (let i = 0; ; i++) { yield 4.2; s.bubble(L[i % 4][0], L[i % 4][1], 2.2); } })());
  const p = lead(s); let k = -1, drank = false;
  const ask = () => s.offer(p, '', [['喝', drank], ['推給旁邊的人']], i => { k = i; });
  for (ask(); ;) {
    yield () => k >= 0; const c = k; k = -1; if (c === 1) break; if (drank) continue;
    s.offer(p, '', null); drank = true; s.pose('medic', P.DRINK); yield 2; s.pose('medic', P.SIT); yield* narr(s, '喝不下去。'); ask();
  }
  s.offer(p, '', null); s.pose('medic', P.PUSH); yield 0.5;
  s.mark(null, 'bowl', MARK.BOWL, n === 1 ? 54.9 : 56.2, n === 1 ? 17.1 : 17); if (n === 1) s.mark(null, 'bowl2'); s.sfx(null, 'scrape', 54.9, 16.8); s.pose('medic', P.SIT); yield 0.5;
  if (n === 1) { s.face('recruit', 'medic'); yield* say(s, 'recruit', '給我的？'); yield* s.say({ who: 'medic', text: '嗯。' }); }
  else { s.look('shield', -120); yield* s.say(TX.bowl0); yield* s.say(TX.bowl1); }
  if (n === 1 && mate(s)) { let ate = false; const m = mate(s); s.ask(m, '吃', () => { ate = true; }); yield wm(s, () => ate, 10); if (mate(s)) s.ask(mate(s)); }
  s.pose(to, P.EAT); yield 1.6;
  if (n === 1) { yield* say(s, 'cook', '軍醫，今天不添了？'); yield* s.say({ who: 'medic', text: '……留給他們。' }); yield* say(s, 'cook', '難得。'); } else yield 1.2;
  s.stop(mur);
  yield* cut(s, 1.2);
  if (n === 2) yield* note(s, 1, '二十八天前', '28 天前');
}
// 當天晚上寫的那一頁（k = 病歷現在寫到第幾種）
function* note(s, k, title, on) {
  open(s, s.world.scene, 'night', on, ['med']); at(s, 'medic', [35.7, 36.2, -90, P.WRITE]); s.hide('recruit'); s.set('lead', { only: 'lead' });
  s.hold(); s.black('mate', 1, 0, '', ''); s.black('lead', 0, 0.8); yield 1;
  chart(s, k); s.shot('lead', SHOT.WRITE, k === 1 ? 3 : 4, k === 1 ? TX.chart : TOES); s.sfx('lead', 'pen'); yield 3.6; s.sfx('lead', 'pen'); yield 1.2;
  const p = lead(s); s.shot('lead'); s.peek(p, k === 1 ? 'page:1' : 'page:2'); yield () => !lead(s) || !lead(s).sy.doc;
  yield* cut(s, 1);
}
DOCS['page:1'] = ['page:1', '病歷', 'record', [pages(1)[2]]]; DOCS['page:2'] = ['page:2', '病歷', 'record', [pages(2)[2]]]; DOCS['page:3'] = ['page:3', '病歷', 'record', [pages(3)[3]]];
DOCS['page:4'] = ['page:4', '病歷', 'record', [pages(4)[2]]]; DOCS['page:foot'] = ['page:foot', '醫書', 'habit', [['habit', '黑的地方再往上走，\n就再切高一點。'], ['habit', '走到這裡，\n就不用切了。']]];
DOCS['page:hot'] = ['page:hot', '醫書', 'habit', [['habit', '發燒。\n額頭敷雪，化了就換。\n水，一次一小口。\n守到天亮。']]];

// ------------------------------------------------------------------ 照著書做：每一步 [書上怎麼說, 要的東西, 另外兩樣]
const STEPS = [['刀先用滾水燙過', '滾水', '藥膏', '布條'], ['腳踝上面綁緊', '布條', '針線', '滾水'], ['給他咬著', '木塊', '刀', '藥膏'], ['一次切下去', '刀', '剪子', '木塊'], ['壓住，等血停', '乾布', '滾水', '針線'], ['包起來', '繃帶', '布條', '刀']];

// 五天前：他躺的床、裝雪的地方、湯放哪裡、碗後來放哪裡、南門
const SICK = [32.1, 41.05, 90, P.FEVER], SNOW = [40.6, 32.6], BROTH = [31.5, 39.2], AWAY = [37, 35.4], GATE = [45, 41.6];
// 前一天：他的靴子放哪裡、宿舍裡他那張床、走過來要多遠才算
const SHOES = [33.5, 41.2], COT = [20.05, 41.05];
// 三個回答選一個，順序每次不一樣；回傳選了第幾個
function* pick3(s, l) { const o = [0, 1, 2].sort(() => Math.random() - 0.5); let k = -1; s.offer(lead(s), '', o.map(i => [l[i].replace(/。$/, '')]), i => { k = o[i]; }); yield () => k >= 0; s.offer(lead(s), '', null); return k; }
function* leave(s, key) { s.pose(key, 0); yield* s.walk(key, 34, 34, 52); yield* s.walk(key, 33.8, 30.6, 56); if (s.actors.has(key)) s.hide(key); }

// 當天：排隊的位置、白天各自在做的事、晚飯坐哪裡、在門口說的三句話
const LINEUP = { commander: [34, 16.4, 90], g1: [30.4, 18.2, -90], recruit: [31.6, 18.2, -90], shield: [32.8, 18.2, -90], veteran: [34, 18.2, -90], cook: [35.2, 18.2, -90], medic: [36.4, 18.2, -90], g2: [37.6, 18.2, -90], g3: [31, 19.5, -90], g4: [32.2, 19.5, -90], g5: [33.4, 19.5, -90], g6: [34.6, 19.5, -90], g7: [35.8, 19.5, -90], g8: [37, 19.5, -90] };
const DAY1 = { commander: [15.5, 14.1, -90, 0], veteran: [31.4, 21.4, 0, P.SIT], cook: [63.4, 12.65, -90, P.STIR], medic: [33.6, 30.9, -90, 0], recruit: [35.2, 10.4, 0, P.SHOVEL], g1: [36.6, 21.4, 180, P.WARM], g2: [28.9, 28.1, -90, P.HIT], g3: [15.6, 24.55, -90, P.HIT], g4: [5, 17, 180, 0], g5: [33.4, 8.7, 90, 0], g6: [25.4, 14.35, -90, 0], g7: [62.7, 19.4, 0, 0], g8: [29.25, 34.2, -90, P.LIE] };
const TABLE = Object.assign({}, SEATS, { shield: [56.4, 17.73, -90, P.SIT] }); delete TABLE.sentry;
const DOOR = ['裡面剛灑過藥水，味道重，晚點再來。', '手伸出來我看看。……沒凍傷，去忙吧。', '手套記得戴。'];
function* goTo(s, key, t, wait) { if (wait) yield wait; yield* s.walk(key, t[0], t[1], 52); if (!s.actors.has(key)) return; s.put(key, t[0], t[1]); s.look(key, t[2]); s.pose(key, t[3] || 0); }
// 路上的雪堆
function sweep(s, i) {
  const M = s.mem; if (M.piles[i]) return; M.piles[i] = 1; s.door('pile' + i, true);
  const d = s.map.door('pile' + i); s.emit(null, 'puff', d.x + d.w / 2, d.y + d.h / 2); s.sfx(null, 'snow', (d.x + d.w / 2) / T, (d.y + d.h / 2) / T); if (M.list) M.list();
}
const STOVES = [['hearth', '食堂', 54, 12.5], ['range', '廚房', 64, 12.7], ['stove', '宿舍', 24, 38.6]];
// 盾衛這一天：鏟雪、搬柴；醫務室門口有人站著，就過去看一眼；然後上牆
function* shieldDay(s) {
  const M = s.mem, call = () => M.ready && !M.visited; let n = 0;
  const visit = function* () { s.pose('shield', 0); yield* s.walk('shield', 33.6, 29.4, 56); s.look('shield', 90); M.there = true; yield () => M.visited; yield 0.6; };
  yield 0.6;
  for (const i of [1, 0, 3, 2, 4, 5]) {
    if (call()) yield* visit(); if (M.walk) break; if (M.piles[i]) continue;
    const d = s.map.door('pile' + i), x = (d.x + d.w / 2) / T, y = (d.y + d.h + 7) / T; yield* s.walk('shield', x, y, 56); if (M.piles[i]) continue; s.look('shield', -90); s.pose('shield', P.SHOVEL); yield 2.6; sweep(s, i); yield 0.5; s.pose('shield', 0);
  }
  while (!M.walk && n < 12) {
    if (call()) { yield* visit(); continue; } const w = STOVES.find(q => !M.wood[q[0]]); if (!w) { yield 0.4; if (M.visited) break; continue; }
    yield* s.walk('shield', 25.9, 28.2, 56); if (call() || M.walk) continue; s.pose('shield', P.CARRY); M.wood[w[0]] = 1; yield* s.walk('shield', w[2], w[3] + 0.6, 50); s.pose('shield', 0); s.sfx(null, 'wood', w[2], w[3]); if (M.list) M.list(); n++;
  }
  if (!M.visited) { yield () => call(); yield* visit(); }
  M.wall = true; s.bubble('veteran', '走，上牆去。', 2.4); s.pose('veteran', 0); s.run((function* () { yield* s.walk('veteran', 5.1, 14.4, 62); s.look('veteran', 180); M.top = true; })()); yield* s.walk('shield', 5.6, 15.6, 60); s.look('shield', 180);
  if (mate(s)) yield s.until(() => M.joined || !mate(s), 60); if (!M.joined) { yield () => M.top && M.walk; s.go('veteran', 5.1, 33.4, 34); yield 0.8; s.go('shield', 5.1, 32.4, 34); }
}
// 深夜：桌上的病歷，有人翻了
function* reader(s) {
  const M = s.mem; yield () => M.away; yield 3; if (!mate(s)) { yield* s.walk('shield', 34.9, 35.9, 34); s.look('shield', -60); yield 1.4; s.sfx(null, 'paper', 35.7, 34.7); yield 2.6; s.sfx(null, 'paper', 35.7, 34.7); yield 3; M.read = true; return; }
  yield s.until(() => M.read || !mate(s), 34); if (!M.read) { yield* s.walk('shield', 34.9, 35.9, 34); s.look('shield', -60); s.sfx(null, 'paper', 35.7, 34.7); yield 2.4; M.read = true; }
}

const SCENES = {
  // ================================================================ 三十天前
  *dawn(s) {
    open(s, 'dawn', 'dawn', '30 天前', ['mess', 'dorm', 'cmd']); stiff(s, 3); s.world.quiet = ['medic'];
    Object.assign(s.mem, { worn: false, cracks: 0, sewn: 0, apart: true, back: false, knocked: false }); panels(s, '30 天前'); skin(s);
    s.set('lead', { only: 'lead' }); if (mate(s)) s.set('mate', { only: 'mate' }); else s.hide('recruit');
    s.guise('medic', 'lead', 'skinwalker'); s.set('lead', { panel: null });
    at(s, 'medic', [33.8, 36.8, -60, P.PRONE]); s.lay('lead', 'medic', 32.3 * T, 38 * T, -0.6, true);
    s.mark('lead', 'mw', MARK.AJAR, 31.2, 32.75); s.mark('lead', 'snow', MARK.PUDDLE, 31.6, 33.8); s.mark('lead', 'vials', MARK.VIALS, 36.4, 34.5);
    s.hold(); s.black(null, 1, 0, '字很醜', ''); yield 3; s.black(null, 1, 0, '三十天前', ''); yield 2.4;
    const his = other(s, 'dawn');
    s.sfx('lead', 'gasp'); s.black('lead', 0, 2.2); yield 3; s.pose('medic', P.KNEEL); yield 1.4; s.pose('medic', 0); yield 0.6;
    // ---- 看看四周 ----
    const SEE = { win: [31.4, 34, '看窗戶', '窗戶開著。雪飄進來了。'], vial: [36.1, 35.6, '看桌上', '三個藥瓶，都空了。'], man: [32.6, 37.6, '看地上的人', '是軍醫。已經冷了。'] }, did = {}; let run = false;
    const left = () => Object.keys(SEE).filter(k => !did[k]);
    const list = () => s.task('lead', [['看看四周', !left().length, (3 - left().length) + '／3']]);
    list(); s.free('lead', 0); s.set('lead', { goal: () => (run ? [] : left().slice(0, 1).map(k => [SEE[k][0] * T, SEE[k][1] * T])) });
    for (const k of Object.keys(SEE)) s.prop('see:' + k, { x: SEE[k][0], y: SEE[k][1], r: 24, text: SEE[k][2], show: p => isLead(p) && !did[k] && !run, use: () => { run = true; s.run((function* () { s.hold('lead'); if (k === 'man') s.pose('medic', P.KNEEL); yield* narr(s, SEE[k][3]); s.pose('medic', 0); did[k] = 1; run = false; list(); s.free('lead', 0); })()); } });
    yield () => !left().length && !run; s.hold('lead'); s.task('lead'); yield 0.4;
    s.shot('lead', SHOT.HANDS); yield 4.4; yield* narr(s, '指甲裡有血。'); s.shot('lead');
    s.sfx('lead', 'tread', 34, 30); yield 0.8; s.sfx('lead', 'tread', 36, 30); yield* narr(s, '外面有人走過去。');
    // ---- 穿上 ----
    let go = false; s.free('lead', 0); s.task('lead', [['變成他']]); s.set('lead', { goal: () => [[32.6 * T, 37.6 * T]] });
    s.prop('wear', { x: 32.6, y: 37.6, r: 26, text: '穿上', show: p => isLead(p) && !go, use: () => { go = true; } });
    yield () => go; s.drop('wear'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.pose('medic', P.KNEEL); s.sfx('lead', 'cloth'); s.black('lead', 1, 1.2); yield 1.6; s.sfx('lead', 'skin'); yield 1.2; s.sfx('lead', 'skin'); yield 1.1;
    s.set('lead', { bodies: [] }); s.mark('lead', 'roll', MARK.ROLL, 32.3, 38); s.guise('medic', 'lead', null); Object.assign(s.mem, { worn: true, cracks: 1 }); s.pose('medic', P.PULL); s.put('medic', 33.6, 36.8, -90); s.black('lead', 0, 0.8); yield 2.2;
    s.pose('medic', 0); yield* s.walk('medic', MED.glass[0], MED.glass[1], 40); s.look('medic', -90); yield 0.4;
    panels(s, '30 天前'); skin(s); yield* mirror(s, { first: true }); s.run(creak(s));
    // ---- 埋起來 ----
    let have = false, stage = 0, home = false;
    s.task('lead', [['把他埋進雪裡', 0, '東邊，沒有人走的地方']]);
    s.set('lead', { goal: p => (home ? [] : (!have ? [[32.6 * T, 37.6 * T]] : (stage > 5 ? [[34 * T, 31.5 * T]] : (inside(s, p, 'med') ? [[34 * T, 33.6 * T]] : [[GRAVE[0] * T, GRAVE[1] * T]])))) });
    s.prop('lift', { x: 32.6, y: 37.6, r: 26, text: '抱起來', show: p => isLead(p) && !have, use: p => s.work(p, 1, P.KNEEL, () => { have = true; s.mark('lead', 'roll'); p.sy.carry = 'roll'; p.sy.item = ITEM.ROLL; }) });
    s.prop('exit', { x: 34, y: 33.7, r: 24, text: '出去', show: p => isLead(p) && have && stage < 1 && inside(s, p, 'med'), use: () => s.run(through(s, 33.95, 33.6, 31.4)) });
    const DIG = [['放下', 0.6, 0], ['挖', 1.5, MARK.HOLE], ['挖', 1.5, MARK.DEEP], ['放進去', 1.1, MARK.LAID], ['蓋起來', 1.4, MARK.HOLE], ['蓋起來', 1.4, MARK.MOUND]];
    s.prop('dig', { x: GRAVE[0], y: GRAVE[1], r: 26, text: () => DIG[stage] && DIG[stage][0], show: p => isLead(p) && have && stage < DIG.length, use: p => { const q = DIG[stage]; p.aim = Math.atan2(GRAVE[1] * T - p.y, GRAVE[0] * T - p.x); s.sfx('lead', stage ? 'shovel' : 'drop', GRAVE[0], GRAVE[1]); s.work(p, q[1], P.KNEEL, () => { if (!stage) { p.sy.carry = null; p.sy.item = 0; p.sy.pose = 0; s.mark('lead', 'roll', MARK.ROLL, GRAVE[0] - 1, GRAVE[1] + 1); } if (q[2] === MARK.LAID) s.mark('lead', 'roll'); if (q[2]) { s.mark('lead', 'mound', q[2], GRAVE[0], GRAVE[1]); s.emit('lead', 'puff', GRAVE[0] * T, GRAVE[1] * T); } stage++; if (stage >= DIG.length) s.task('lead', [['回醫務室']]); }); } });
    s.prop('entry', { x: 34, y: 31.4, r: 24, text: '進去', show: p => isLead(p) && stage >= DIG.length && !home && !inside(s, p, 'med'), use: () => { home = true; s.run(through(s, 33.95, 31.5, 33.9)); } });
    yield () => home && !lead(s).sy.lock; for (const k of ['lift', 'exit', 'dig', 'entry']) s.drop(k);
    // ---- 收拾，然後有人敲門 ----
    const tidy = { win: 0, vial: 0 }; const tl = () => s.task('lead', [['關窗戶', tidy.win], ['收掉瓶子', tidy.vial]]); tl(); s.mem.back = true;
    s.set('lead', { goal: () => (!tidy.win ? [[31.4 * T, 34 * T]] : (!tidy.vial ? [[36.1 * T, 35.6 * T]] : [])) });
    s.prop('tidy1', { x: 31.4, y: 34, r: 24, text: '關上', show: p => isLead(p) && !tidy.win, use: p => s.work(p, 0.8, P.PUSH, () => { tidy.win = 1; s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75); s.mark('lead', 'snow'); s.sfx('lead', 'drop', 31.2, 32.7); tl(); }) });
    s.prop('tidy2', { x: 36.1, y: 35.6, r: 24, text: '收起來', show: p => isLead(p) && !tidy.vial, use: p => s.work(p, 0.8, 0, () => { tidy.vial = 1; s.mark('lead', 'vials'); s.sfx('lead', 'clink', 36.4, 34.5); tl(); }) });
    yield () => tidy.win && tidy.vial; s.drop('tidy1'); s.drop('tidy2'); s.set('lead', { goal: null }); s.task('lead');
    yield 1;
    if (mate(s) && !s.mem.knocked) {                        // 他還沒來：先在鏡子前面等
      s.task('lead', [['等著']]); s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 26, text: '照鏡子', show: p => isLead(p) && !s.mem.busy, use: () => s.run(mirror(s, { stop: () => s.mem.knocked, faces: true })) });
      yield wm(s, () => s.mem.knocked, 45); s.drop('glass'); yield s.until(() => !s.mem.busy, 12); s.task('lead');
    }
    s.set(null, { only: null }); s.mem.apart = false; s.stop(his); if (mate(s)) { s.hush(mate(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); }
    if (!s.mem.knocked) { if (!s.body('recruit') || !s.body('recruit').alive) s.actor('recruit', 27, 30.6, 0); if (dist(s.body('recruit'), 34, 31.4) > 160) s.put('recruit', 29, 30.6, 0); yield* s.walk('recruit', 34, 31.5, 56); }
    s.show('recruit'); s.look('recruit', 90); yield* knock(s, 'recruit'); yield* s.say(TX.door0);
    let ans = false; s.task('lead', [['應門']]); s.free('lead', 0); s.set('lead', { goal: () => [[34 * T, 33.8 * T]] }); s.prop('answer', { x: 34, y: 34, r: 30, text: '應門', show: p => isLead(p) && !ans, use: () => { ans = true; } });
    yield s.until(() => ans, 60); s.drop('answer'); s.task('lead'); s.set('lead', { goal: null }); s.hold('lead'); s.look('medic', -90); yield 1.2;
    yield* s.say(TX.door1); s.door('med', true); s.sfx(null, 'door', 34, 32.6); s.run(s.walk('medic', MED.me[0], MED.me[1], 36));
    s.mark(null, 'stool', MARK.STOOL, MED.seat[0] - 0.1, MED.seat[1] + 0.1); yield 0.5; yield* s.walk('recruit', 33.6, 34.6, 50); yield* s.walk('recruit', MED.seat[0], MED.seat[1], 46); s.look('recruit', 0); s.pose('recruit', P.SIT); yield 0.6; s.look('medic', 180);
    // ---- 看他的手 ----
    s.camera(null); let out = !mate(s);
    if (!out) { s.ask(mate(s), '把手伸出來', () => { out = true; }); yield wm(s, () => out, 12); if (mate(s)) s.ask(mate(s)); }
    yield 1; yield* say(s, 'recruit', '搬柴搬到一半就這樣了。'); yield 1.4;                  // 他頭轉得很慢
    let got = false, done = false; s.task('lead', [['拿藥膏']]); s.free('lead', 0); s.set('lead', { goal: () => (got ? [[s.body('recruit').id]] : [[MED.shelf[0] * T, MED.shelf[1] * T]]) });
    s.prop('shelf', { x: MED.shelf[0], y: MED.shelf[1], r: 26, text: '找藥膏', show: p => isLead(p) && !got, use: p => { p.aim = 0; s.sfx(null, 'clink', 37, 37.6); s.work(p, 1.8, 0, () => { got = true; s.item('medic', ITEM.SALVE); s.task('lead', [['幫他擦']]); }); } });
    s.prop('treat', { at: 'recruit', r: 32, text: '擦藥', show: p => isLead(p) && got && !done, use: p => { p.aim = Math.PI; s.sfx(null, 'cloth', 33.4, 36.8); s.work(p, 2.6, P.KNEEL, () => { done = true; s.item('medic', 0); }); } });
    yield () => done; s.drop('shelf'); s.drop('treat'); s.task(null); s.set(null, { goal: null }); s.hold('lead');
    yield* say(s, 'recruit', '你今天手好冰。'); yield 0.5; yield* say(s, 'recruit', '那我回去搬柴了。'); s.pose('recruit', 0);
    // ---- 跟出去 ----
    s.task('lead', [['跟出去']]); s.set('lead', { goal: () => [[s.body('recruit').id]] });
    if (mate(s)) { s.free('mate', 0); s.task('mate', [['回去搬柴']]); s.set('mate', { goal: () => [[25.9 * T, 26.9 * T]] }); } else s.go('recruit', 27.6, 29.9, 44);
    s.free('lead', 0);
    const outs = () => { const a = lead(s), b = s.body('recruit'); return a && b && !inside(s, a, 'med') && !inside(s, b, 'med'); };
    yield s.until(() => outs() && s.close(lead(s), s.body('recruit'), 62), 30);
    s.hold(); s.task(null); s.set(null, { goal: null }); const r = s.body('recruit'); if (r.sa) r.sa.path = null;
    if (!outs() || !s.close(lead(s), r, 90)) { if (inside(s, r, 'med')) s.put('recruit', 32, 30.6, 180); const q = s.body('recruit'); s.put('medic', Math.min(66, q.x / T + 1.6), q.y / T, 180); }
    yield 0.8; s.face('recruit', 'medic'); s.face('medic', 'recruit'); yield 0.5; s.emit(null, 'shake', 1); yield* s.say(TX.step0);
    yield 0.8; gain(s, 'step'); s.world.quiet = []; stiff(s, 2);
    // 從這裡開始，他走路才有聲音
    if (mate(s)) { s.free('mate', 0); } else s.go('recruit', 24, 29, 50);
    s.free('lead', 0); const x0 = lead(s).x, y0 = lead(s).y; yield s.until(() => { const p = lead(s); return Math.hypot(p.x - x0, p.y - y0) > 60; }, 9); yield 1.4;
    yield* cut(s, 1.4);
  },
  *eaves(s) { yield* night(s, 1); },
  *clinic(s) { yield* day(s, 1); },
  *copy(s) { yield* night(s, 2); },
  *rounds(s) { yield* day(s, 2); },

  // ================================================================ 八天前
  *book(s) {
    open(s, 'book', 'murk', '8 天前', ['med', 'cmd', 'mess', 'dorm', 'store']); stiff(s, 0); s.mem.cracks = Math.min(1, s.mem.cracks); chart(s, 1); skin(s);
    at(s, 'medic', [16, 15.2, -90, 0]); at(s, 'commander', [15.5, 14.1, 90, 0]); at(s, 'sentry', [33.2, 37.4, 0, P.SIT]); s.mark(null, 'stool', MARK.STOOL, 33.1, 37.6); s.mark(null, 'tray', MARK.TRAY, 32.2, 38.8); s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75);
    at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'veteran', [31.4, 21.4, 0, P.SIT]); at(s, 'g1', [36.6, 21.4, 180, P.WARM]); at(s, 'g3', [15.6, 24.55, -90, P.HIT]);
    at(s, 'recruit', mate(s) ? [35, 38.6, 180, 0] : [35, 38.6, 180, 0]);
    s.black(null, 1, 0, '八天前', ''); s.hold(); yield 2.6; s.mem.water = false; const his = other(s, 'boil');
    s.black(null, 0, 1.2); yield 1.4;
    let k = false; s.free('lead', 0); s.task('lead', [['問指揮官']]); s.prop('cmd', { at: 'commander', r: 44, text: '說話', show: p => isLead(p) && !k, use: () => { k = true; } });
    yield () => k; s.drop('cmd'); s.hold('lead'); s.face('medic', 'commander'); yield* say(s, 'medic', '哨兵的腳，兩根黑了。', { to: 'lead' }); yield* s.say(TX.cut0, { to: 'lead' });
    s.free('lead', 0); s.task('lead', [['回醫務室', 0, '桌上有一本書']]); let open1 = false; s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] });
    s.prop('read', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '翻書', show: p => isLead(p) && !open1, use: () => { open1 = true; } });
    yield () => open1; s.drop('read'); s.set('lead', { goal: null }); s.hold('lead'); s.task('lead');
    const book = function* () { let z = false; const p = lead(s); s.shot('lead', SHOT.BOOK, STEPS.map(q => q[0])); s.sfx('lead', 'paper'); yield 1; s.offer(p, '', [['看好了']], () => { z = true; }); yield () => z; s.offer(p, '', null); s.shot('lead'); };
    yield* book();
    if (mate(s) && !s.mem.water) { s.free('lead', 0); s.task('lead', [['等熱水']]); yield wm(s, () => s.mem.water, 45); s.hold('lead'); s.task('lead'); }
    s.stop(his); s.mark(null, 'tub', MARK.TUB, 32, 37.2); s.hold(); s.task(null); s.set(null, { goal: null }); if (mate(s)) { s.hush(mate(s)); s.item('recruit', 0); mate(s).sy.carry = null; }
    s.run(s.walk('medic', 34.6, 37.4, 46)); yield* s.walk('recruit', 32.4, 39.4, 50); yield 0.6; s.look('medic', 180); s.look('recruit', -70); s.pose('medic', P.KNEEL);
    // ---- 一步一步 ----
    for (let i = 0; i < STEPS.length; i++) {
      const q = STEPS[i], p = lead(s); let ok = false, bad = 0;
      s.shot(null, SHOT.CUT, i, 0);
      while (!ok) {
        const order = [1, 2, 3].sort(() => Math.random() - 0.5); let c = -1;
        s.offer(p, '第 ' + (i + 1) + ' 步', order.map(n => [q[n]]).concat([['再看一次書']]), n => { c = n < 3 ? order[n] : 9; }); yield () => c >= 0; s.offer(p, '', null);
        if (c === 9) { yield* book(); s.shot('lead', SHOT.CUT, i, 0); } else if (c === 1) ok = true; else { bad++; s.shot('lead', SHOT.CUT, i, 1); yield 1.8; yield* narr(s, bad > 1 ? '書上畫的是：' + q[0] + '。' : '不對。書上不是這個。'); s.shot('lead', SHOT.CUT, i, 0); }
      }
      yield* say(s, 'medic', q[1] + '。', { time: 1.6 });
      if (mate(s)) yield* TW.hand(s, q); else yield 0.5;
      s.shot(null, SHOT.CUT, i, 2); s.sfx(null, ['clink', 'cloth', 'wood', 'cloth', 'cloth', 'cloth'][i]);
      if (i === 3) { yield 1.4; s.sfx(null, 'cut'); yield 2.6; } else yield 2.8;
      if (i === 1) { s.shot(null, SHOT.CUT, 6, 0); yield* s.say(TX.cut1); yield 0.8; yield* s.say(TX.cut2); yield 0.5; }
    }
    s.shot(null, SHOT.CUT, 6, 1); yield* s.say(TX.cut3); yield 0.8;
    s.shot(null); s.pose('medic', 0); yield 0.6; yield* cut(s, 1.4);
  },

  // ================================================================ 八天前，深夜
  *door(s) {
    open(s, 'door', 'night', '8 天前', ['med', 'dorm']); stiff(s, 0); chart(s, 1); s.set('lead', { only: 'lead' });
    at(s, 'medic', [34.8, 37.4, 180, 0]); s.mark('lead', 'mound', MARK.MOUND, GRAVE[0], GRAVE[1]); s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75); s.mark('lead', 'tray', MARK.WRAP, 32.2, 38.8);
    if (!mate(s)) s.hide('recruit');
    s.black(null, 1, 0, '八天前', '深夜'); s.hold(); yield 2.4; const his = other(s, 'home'); s.black('lead', 0, 1.2); yield 1.2; s.run(creak(s));
    // ---- 拿出去埋 ----
    let have = false, n = 0; s.free('lead', 0); s.task('lead', [['把布包拿出去埋了']]);
    s.set('lead', { goal: p => (!have ? [[32.6 * T, 38.6 * T]] : (n > 2 ? [] : (inside(s, p, 'med') ? [[34 * T, 33 * T]] : [[GRAVE2[0] * T, GRAVE2[1] * T]]))) });
    s.prop('take', { x: 32.6, y: 38.6, r: 26, text: '拿起布包', show: p => isLead(p) && !have, use: p => s.work(p, 0.8, P.KNEEL, () => { have = true; s.mark('lead', 'tray'); s.item('medic', ITEM.WRAP); }) });
    const W = [['挖', MARK.HOLE], ['放進去', MARK.HOLE], ['蓋起來', MARK.MOUND]];
    s.prop('dig', { x: GRAVE2[0], y: GRAVE2[1], r: 26, text: () => W[n] && W[n][0], show: p => isLead(p) && have && n < 3, use: p => { p.aim = Math.atan2(GRAVE2[1] * T - p.y, GRAVE2[0] * T - p.x); s.sfx('lead', 'shovel', GRAVE2[0], GRAVE2[1]); s.work(p, 1.3, P.KNEEL, () => { s.mark('lead', 'mound2', W[n][1], GRAVE2[0], GRAVE2[1]); s.emit('lead', 'puff', GRAVE2[0] * T, GRAVE2[1] * T); n++; if (n === 2) s.item('medic', 0); if (n > 2) s.task('lead', [['回去把病歷寫好']]); }); } });
    yield () => n > 2; let sit = false; s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] });
    s.prop('write', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '寫病歷', show: p => isLead(p) && !sit, use: () => { sit = true; } });
    yield () => sit; s.drop('write'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.pose('medic', P.WRITE);
    chart(s, 2); s.shot('lead', SHOT.WRITE, 4, TOES); s.sfx('lead', 'pen'); yield 3.6; s.sfx('lead', 'pen'); yield 1.2; s.shot('lead'); s.peek(lead(s), 'page:2'); yield () => !lead(s).sy.doc;
    // ---- 有人敲門 ----
    s.door('med', false); s.actor('cook', 34, 31.5, 90); s.show('cook', 'lead'); yield 1.4; yield* knock(s, 'cook', 'lead'); s.pose('medic', 0); let a = false;
    s.free('lead', 0); s.task('lead', [['應門']]); s.set('lead', { goal: () => [[34 * T, 33.8 * T]] }); s.prop('answer', { x: 34, y: 34, r: 30, text: '應門', show: p => isLead(p) && !a, use: () => { a = true; } });
    yield () => a; s.hold('lead'); s.task('lead'); yield* s.slide('medic', 33.95, 34.3, 0.4); s.look('medic', -90); s.door('med', true); s.sfx('lead', 'creak', 34, 32.6); yield 1;
    yield* s.say(TX.late0, { to: 'lead' }); yield 0.6; yield* s.say(TX.late1, { to: 'lead' }); yield 1; yield* s.say(TX.late2, { to: 'lead' }); yield 0.5;
    yield* s.walk('cook', 38, 30.6, 40); yield* s.walk('cook', 45, 29, 44); s.hide('cook');
    yield 1.2; s.door('med', false); s.sfx('lead', 'door', 34, 32.6); yield 2; s.sfx('lead', 'skin'); yield 1.4; s.black('lead', 1, 2.2); yield 2.6;
    s.mem.late = true; if (!his.done) yield wm(s, () => his.done, 40);
    yield* cut(s, 1);
  },

  // ================================================================ 五天前，夜裡
  *fever(s) {
    open(s, 'fever', 'night', '5 天前', ['med', 'dorm', 'mess', 'store']); stiff(s, 0); chart(s, 2); s.mem.cracks = Math.min(2, s.mem.cracks); skin(s);
    Object.assign(s.mem, { tries: 9, topics: [], askDone: false, snow: 0, saw: false, soup: false, off: false, abed: false });
    at(s, 'courier', SICK); at(s, 'medic', [34.4, 38, 160, 0]); at(s, 'g1', [33.3, 38.3, 110, 0]); at(s, 'g4', [32.4, 38.5, 90, 0]); at(s, 'recruit', [35.4, 39.2, 180, 0]);
    at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'veteran', [22.4, 38.2, 0, P.SIT]); at(s, 'g3', [25.6, 39.3, 200, P.GROUND]); for (const [k, x, y, a] of [['g7', 29.25, 34, -90], ['g5', 24.55, 41.05, 90], ['g8', 24.6, 34, -90], ['sentry', 20.05, 41.05, 90]]) at(s, k, [x, y, a, P.LIE]);
    s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75); s.mark(null, 'candle', MARK.CANDLE, 31.35, 38.1); s.mark('lead', 'mound', MARK.MOUND, GRAVE[0], GRAVE[1]); s.mark('lead', 'mound2', MARK.DEEP, GRAVE2[0], GRAVE2[1]);
    s.black(null, 1, 0, '五天前', '夜裡'); s.hold(); yield 2.6; s.black(null, 0, 1.2); yield 1.4;
    yield* say(s, 'g1', '倒在南門外面。再晚一點就埋掉了。'); yield* say(s, 'g4', '送信的。燙得跟爐子一樣。'); yield* say(s, 'courier', '馬……馬倒了……'); yield* say(s, 'medic', '……放著。我來。');
    s.run((function* () { s.run(leave(s, 'g4')); yield 0.7; yield* leave(s, 'g1'); })());
    const his = other(s, 'sick'); if (mate(s)) { s.free('mate', 0); TW.asking(s, { ask: ['r:shelf', 'r:glove'] }, id => s.run(asked(s, id))); }
    // ---- 書上怎麼寫 ----
    let read = false; s.free('lead', 0); s.task('lead', [['看書上怎麼寫']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] });
    s.prop('read', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '翻書', show: p => isLead(p) && !read && !s.mem.asking, use: () => { read = true; } });
    yield s.until(() => read, 40); s.drop('read'); if (read) { s.sfx('lead', 'paper'); s.peek(lead(s), 'page:hot'); yield () => !lead(s).sy.doc; }
    // ---- 一整夜：裝雪、換布 ----
    let c = 0, have = false, stale = 0, told = '', force = false; const M = s.mem, idle = p => isLead(p) && !M.busy && !M.asking, cold = () => s.clock < stale;
    const list = () => { const t = have ? '把雪端過去' : (M.snow < 1 && !cold() ? '出去裝一盆雪' : (cold() ? '守著他' : (c ? '布不冰了，換一塊' : '把冰的布敷在額頭上'))); if (t !== told) { told = t; s.task('lead', [[t]]); } };
    s.run((function* () { for (;;) { if (!M.busy && !M.asking) list(); yield 0.4; } })());
    s.set('lead', { goal: p => (M.busy || M.asking ? [] : (have || M.snow > 0 || cold() ? [[s.body('courier').id]] : (inside(s, p, 'med') ? [[34 * T, 29.8 * T]] : [[SNOW[0] * T, SNOW[1] * T]]))) });
    s.prop('scoop', { x: SNOW[0], y: SNOW[1], r: 30, text: '裝雪', show: p => idle(p) && !have && M.snow < 1 && !cold(), use: p => { s.sfx('lead', 'snow', SNOW[0], SNOW[1]); s.work(p, 1.3, P.KNEEL, () => { have = true; s.item('medic', ITEM.SNOW); if (!M.saw) s.run(found()); }); } });
    const found = function* () { M.busy = true; s.hold('lead'); s.look('medic', 90); yield 0.5; s.camera('lead', GRAVE2[0], GRAVE2[1] - 0.8); yield 1.6; yield* narr(s, '上次埋東西的地方，被挖開了。'); yield* narr(s, '裡面是空的。'); s.camera('lead'); yield 0.8; M.saw = true; M.busy = false; s.free('lead', 0); };
    s.prop('put', { at: 'courier', r: 36, text: '放下', show: p => idle(p) && have, use: p => s.work(p, 0.6, P.KNEEL, () => { have = false; s.item('medic', 0); M.snow = 2; s.mark(null, 'snow', MARK.SNOW, 33.3, 39.7); s.sfx(null, 'scrape', 33.3, 39.7); }) });
    s.prop('cloth', { at: 'courier', r: 36, text: () => (c ? '換布' : '敷上'), show: p => idle(p) && !have && M.snow > 0 && !cold(), use: p => { p.aim = Math.atan2(s.body('courier').y - p.y, s.body('courier').x - p.x); s.sfx(null, 'cloth', SICK[0], SICK[1]); s.work(p, 1.6, P.KNEEL, () => { M.snow--; c++; stale = s.clock + 15; s.item('courier', ITEM.WRAP); if (!M.snow) s.mark(null, 'snow'); if (c === 1) s.run((function* () { M.busy = true; s.hold('lead'); s.shot('lead', SHOT.FEVER, 0); yield 3.8; s.shot('lead'); s.free('lead', 0); M.busy = false; })()); }); } });
    // 等到換了 n 次；他一直不動的話，夜照樣過去
    const till = function* (n) { yield s.until(() => c >= n && !M.busy && !M.asking, 75); if (c < n) { c = n; force = true; } yield () => !M.busy && !M.asking; force = false; };
    yield* till(1);
    // 餵水：書上寫過一次多少
    M.busy = true; s.hold('lead'); s.task('lead', [['餵他喝水']]); told = ''; yield 0.4;
    const bad = []; for (let ok = false; !ok;) {
      const o = [0, 1, 2].filter(i => !bad.includes(i)).sort(() => Math.random() - 0.5), W = ['一小口', '半碗', '一整碗']; let k = -1; s.offer(lead(s), '餵多少？', o.map(i => [W[i]]), i => { k = o[i]; }); yield () => k >= 0; s.offer(lead(s), '', null);
      s.face('medic', 'courier'); s.pose('medic', P.KNEEL); s.sfx(null, 'pour', SICK[0], SICK[1]); yield 1.4; s.pose('medic', 0); ok = k === 0; if (ok) s.task('lead'); if (!ok) bad.push(k);
      if (!ok) { s.bubble('courier', '咳、咳——', 1.8); yield 1.4; yield* narr(s, '嗆到了。書上不是這樣寫的。'); }
    }
    s.free('lead', 0); M.busy = false;
    // 廚房端來一碗湯
    if (mate(s)) { yield wm(s, () => M.soup, 45); yield () => !M.asking && !M.busy; }
    if (!M.soup) {
      s.actor('cook', 34, 30.8, 90); s.sfx(null, 'door', 34, 32.6); yield* s.walk('cook', 33.9, 35.6, 50); yield* s.walk('cook', 31.9, 38.9, 46); yield () => !M.busy && !M.asking;
      M.busy = true; s.hold('lead'); yield* say(s, 'cook', '聽說還活著。'); yield* say(s, 'cook', '給他喝的。趁熱。'); s.mark(null, 'bowl', MARK.BOWL, BROTH[0], BROTH[1]); s.sfx(null, 'clink', BROTH[0], BROTH[1]); M.soup = true; s.run(leave(s, 'cook')); s.free('lead', 0); M.busy = false;
    }
    let fed = false; s.prop('feed', { x: BROTH[0], y: BROTH[1], r: 34, pri: 2, text: '餵湯', show: p => idle(p) && !have && !fed, use: () => { fed = true; } });
    yield s.until(() => fed, 25); s.drop('feed'); yield () => !M.busy && !M.asking; M.busy = true; s.hold('lead'); s.face('medic', 'courier'); s.pose('medic', P.KNEEL); yield 1.2; s.bubble('courier', '……不要……', 1.8); yield 0.6;
    yield* narr(s, '他把頭轉開，嘴閉得很緊。'); s.pose('medic', 0); s.mark(null, 'bowl'); s.item('medic', ITEM.BOWL); yield 0.6; yield* narr(s, '湯裡有肉味。'); yield* s.walk('medic', 36, 37, 46); s.item('medic', 0); s.mark(null, 'bowl', MARK.BOWL, AWAY[0], AWAY[1]); s.sfx(null, 'clink', AWAY[0], AWAY[1]); yield 0.5; s.free('lead', 0); M.busy = false;
    yield* till(2);
    // 叫新兵去睡
    if (!mate(s) && !M.askDone) { yield* asked(s, 'r:shelf'); }
    M.busy = true; s.drop('ask'); s.hold(); if (mate(s)) { s.offer(mate(s), '', null); s.hush(mate(s)); if (mate(s).sy.work) mate(s).sy.work = null; } s.face('medic', 'recruit'); s.face('recruit', 'medic'); yield 0.3;
    yield* say(s, 'medic', '去睡。'); yield* say(s, 'recruit', '那你呢？'); yield* say(s, 'medic', '不睡。'); yield* say(s, 'recruit', '你這樣會倒的。……天亮叫我。');
    M.off = true; if (!mate(s)) { s.item('recruit', 0); s.run(leave(s, 'recruit')); } yield 1.6;
    s.black('lead', 1, 1, '', '半夜'); yield 2.2; stale = 0; s.black('lead', 0, 1); yield 1; s.run(creak(s)); s.free('lead', 0); M.busy = false;
    s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 26, text: '照鏡子', pri: 0, show: p => idle(p) && !have && (!mate(s) || !inside(s, mate(s), 'med')), use: () => s.run(mirror(s, { stop: () => force })) });
    yield* till(3);
    // ---- 他爬起來了 ----
    M.busy = true; yield 1.6; s.item('courier', 0); s.pose('courier', P.WOBBLE); s.put('courier', 33, 39.4, -60); s.sfx(null, 'cloth', SICK[0], SICK[1]); s.bubble('courier', '……要回去了……', 2.2); const wander = s.run(s.walk('courier', 34, 34.6, 13));
    let got = false; s.task('lead', [['扶他回去躺著']]); told = ''; s.set('lead', { goal: () => [[s.body('courier').id]] }); s.free('lead', 0); s.prop('catch', { at: 'courier', r: 30, pri: 3, text: '扶住', show: p => isLead(p) && !got, use: () => { got = true; } });
    yield s.until(() => got, 30); s.drop('catch'); s.stop(wander); if (s.actors.get('courier').path) s.actors.get('courier').path = null; s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.face('medic', 'courier'); s.face('courier', 'medic'); yield 0.8;
    s.run(s.walk('medic', 33.4, 39, 30)); yield* s.walk('courier', 32.7, 39.5, 24); at(s, 'courier', SICK); s.item('courier', ITEM.WRAP); s.sfx(null, 'cloth', SICK[0], SICK[1]); s.face('medic', 'courier'); s.pose('medic', P.KNEEL); yield 1;
    s.shot('lead', SHOT.FEVER, 1); yield 2.4; yield* say(s, 'courier', '……哥？', { to: 'lead' });
    let k = -1; const A = ['嗯。', '我是軍醫。', '……'], B = ['睡吧。', '不冷了。', '我在。'], pick = function* (L) { k = -1; s.offer(lead(s), '', L.map(t => [t.replace(/。$/, '')]), i => { k = i; }); yield () => k >= 0; s.offer(lead(s), '', null); yield* say(s, 'medic', L[k], { to: 'lead' }); yield 0.5; };
    yield* pick(A); yield* say(s, 'courier', ['你怎麼在這裡……', '你又騙我……', '……不說話，那就是你了。'][k], { to: 'lead' }); yield* say(s, 'courier', '外面好冷。', { to: 'lead' });
    yield* pick(B); yield* say(s, 'courier', '……你的手也好冰。', { to: 'lead' }); yield 1.4; yield* narr(s, '他沒有把手抽回來。'); yield 0.6; s.shot('lead'); s.pose('medic', 0); s.free('lead', 0); s.set('lead', { goal: p => (M.busy ? [] : (have || M.snow > 0 || cold() ? [[s.body('courier').id]] : (inside(s, p, 'med') ? [[34 * T, 29.8 * T]] : [[SNOW[0] * T, SNOW[1] * T]]))) }); stale = 0; M.busy = false;
    yield* till(4);
    // ---- 天亮前 ----
    M.busy = true; s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.black('lead', 1, 1.2, '', '天亮前'); yield 2.6; s.item('medic', 0); have = false; s.item('courier', 0); s.pose('courier', P.LIE); s.mark(null, 'snow'); s.put('medic', 33.4, 39.2, 150); s.light('dawn', 'lead'); s.black('lead', 0, 1.6); yield 1.8;
    let feel = false; s.free('lead', 0); s.set('lead', { goal: () => [[s.body('courier').id]] }); s.task('lead', [['看看他']]); s.prop('feel', { at: 'courier', r: 36, pri: 3, text: '摸他的額頭', show: p => isLead(p) && !feel, use: () => { feel = true; } });
    yield s.until(() => feel, 40); s.drop('feel'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.face('medic', 'courier'); s.pose('medic', P.KNEEL); s.shot('lead', SHOT.FEVER, 2); yield 3.4; yield* narr(s, '不燙了。'); yield 1.4; s.shot('lead'); s.pose('medic', 0); yield 0.8;
    s.black('lead', 1, 1.2); M.late = true; yield 1.4; if (!his.done) yield wm(s, () => his.done, 9);
    yield* cut(s, 0.6);
  },

  // ================================================================ 五天前，天亮前
  *slip(s) {
    open(s, 'slip', 'dawn', '5 天前', ['dorm', 'mess', 'store', 'cmd']); stiff(s, 0); chart(s, 2); const M = s.mem; Object.assign(M, { sent: false, gate: false, gave: false, shut: false, push: false });
    at(s, 'courier', [SICK[0], SICK[1], SICK[2], P.LIE]); at(s, 'medic', [34.6, 37.6, -60, 0]); s.hide('recruit'); at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'veteran', [22.4, 38.2, 0, P.SIT]); at(s, 'g3', [53.4, 17.73, -90, P.EAT]); for (const [k, x, y, a] of [['g7', 29.25, 34, -90], ['sentry', 20.05, 41.05, 90]]) at(s, k, [x, y, a, P.LIE]);
    s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75); s.mark(null, 'bowl', MARK.BOWL, AWAY[0], AWAY[1]); s.mark('lead', 'mound', MARK.MOUND, GRAVE[0], GRAVE[1]); s.mark('lead', 'mound2', MARK.DEEP, GRAVE2[0], GRAVE2[1]);
    s.black(null, 1, 0, '五天前', '天亮前'); s.hold(); yield 2.4; const his = other(s, 'path'); s.black('lead', 0, 1.2); yield 1.4;
    // ---- 字條 ----
    let sit = false, tuck = false; s.free('lead', 0); s.task('lead', [['寫一張字條']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] });
    s.prop('write', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '坐下', show: p => isLead(p) && !sit, use: () => { sit = true; } });
    yield () => sit; s.drop('write'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.pose('medic', P.WRITE);
    s.shot('lead', SHOT.SLIP, 0, TX.slip); s.sfx('lead', 'pen'); yield 3; s.sfx('lead', 'pen'); yield 3.6; let fold = false; s.offer(lead(s), '', [['摺起來']], () => { fold = true; }); yield () => fold; s.offer(lead(s), '', null); s.sfx('lead', 'paper'); s.shot('lead'); s.pose('medic', 0);
    s.free('lead', 0); s.task('lead', [['放進他的口袋']]); s.set('lead', { goal: () => [[s.body('courier').id]] }); s.prop('tuck', { at: 'courier', r: 36, text: '塞進口袋', show: p => isLead(p) && !tuck, use: () => { tuck = true; } });
    yield () => tuck; s.drop('tuck'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.face('medic', 'courier'); s.pose('medic', P.KNEEL); s.shot('lead', SHOT.SLIP, 1, ''); yield 1.2; s.sfx('lead', 'paper'); yield 2.4; s.shot('lead'); s.pose('medic', 0); yield 0.7;
    // ---- 指揮官 ----
    s.actor('commander', 34, 30.8, 90); s.sfx('lead', 'tread', 34, 31); yield 0.9; s.door('med', true); s.sfx('lead', 'creak', 34, 32.6); s.look('medic', -80); yield* s.walk('commander', 33.9, 36, 48); s.face('commander', 'medic'); s.face('medic', 'commander'); yield 0.4;
    yield* s.say(TX.sent0, { to: 'lead' }); yield 0.9; yield* s.say(TX.sent1, { to: 'lead' }); yield 0.7; s.face('commander', 'courier'); yield 0.8;
    yield* say(s, 'commander', '湯也不喝？', { to: 'lead' }); yield* say(s, 'medic', '一口都沒喝。', { to: 'lead' }); s.face('commander', 'medic'); yield* say(s, 'commander', '……我叫人去開南門。', { to: 'lead' });
    s.run((function* () { yield* s.walk('commander', 34, 34, 50); yield* s.walk('commander', 40.6, 30.6, 56); s.look('commander', 180); M.sent = true; if (!mate(s)) { yield 6; yield* s.walk('commander', 24, 29, 50); s.hide('commander'); } })()); yield 2.6;
    // ---- 叫醒他，送他走 ----
    let up = false; s.free('lead', 0); s.task('lead', [['叫醒他']]); s.set('lead', { goal: () => [[s.body('courier').id]] }); s.prop('wake', { at: 'courier', r: 36, text: '叫醒他', show: p => isLead(p) && !up, use: () => { up = true; } });
    yield () => up; s.drop('wake'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.sfx('lead', 'cloth', SICK[0], SICK[1]); yield 0.8; s.pose('courier', 0); s.put('courier', 33, 39.3, -40); s.face('medic', 'courier'); s.face('courier', 'medic'); yield 0.6;
    yield* say(s, 'courier', '軍醫……我好像不燙了。', { to: 'lead' }); yield* say(s, 'medic', '嗯。', { to: 'lead' }); yield 0.4; yield* say(s, 'medic', '出南門以前，別站直。', { to: 'lead' }); yield* say(s, 'courier', '……喔。', { to: 'lead' });
    at(s, 'g1', [43.4, 42.1, 0, 0]); at(s, 'g4', [46.6, 42.1, 180, 0]); if (!mate(s)) { at(s, 'recruit', [43.6, 40.4, 0, 0]); s.item('recruit', ITEM.WRAP); }
    s.follow('courier', 'medic', 20, 46); s.pose('courier', P.WOBBLE); s.free('lead', 0); s.task('lead', [['送他到南門']]); s.set('lead', { goal: p => (inside(s, p, 'med') ? [[34 * T, 29.8 * T]] : [[GATE[0] * T, GATE[1] * T]]) });
    yield s.until(() => dist(lead(s), GATE[0], GATE[1]) < 40 && s.close(lead(s), s.body('courier'), 70), 120); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.actors.get('courier').ai = null;
    if (dist(lead(s), GATE[0], GATE[1]) > 80) s.put('medic', 45, 39.6, 90); if (dist(s.body('courier'), GATE[0], GATE[1]) > 80) s.put('courier', 45, 40.4, 90);
    M.gate = true; s.run(s.walk('medic', 45.8, 40.2, 50)); yield* s.walk('courier', GATE[0], GATE[1], 30); s.look('courier', 90); s.pose('courier', P.WOBBLE); s.look('medic', 130); yield 0.4;
    yield* say(s, 'g1', '燒成這樣還走得動？'); yield* say(s, 'g4', '指揮官說的。');
    if (mate(s)) yield wm(s, () => M.gave, 14);
    if (!M.gave) { if (!mate(s)) { if (dist(s.body('recruit'), 45, 41.6) > 90 || !s.body('recruit').alive) { at(s, 'recruit', [43.6, 40.4, 0, 0]); s.item('recruit', ITEM.WRAP); } yield* s.walk('recruit', 44.2, 40.9, 40); s.face('recruit', 'courier'); } }
    s.hold(); s.task(null); s.set(null, { goal: null }); s.face('courier', 'recruit'); yield* say(s, 'recruit', '麵包。路上吃，硬是硬了點。'); s.item('recruit', 0); if (mate(s)) mate(s).sy.carry = null; s.item('courier', ITEM.WRAP); yield* say(s, 'courier', '……謝了。'); s.item('courier', 0);
    s.pose('courier', P.WOBBLE); s.look('courier', 90); s.sfx(null, 'creak', 45, 43.5); s.door('gateS', true); yield 1.6; s.camera(null, 45, 42.6); yield* s.walk('courier', 45, 42.3, 13); yield 0.5;
    s.pose('courier', 0); yield 0.7; yield* narr(s, '他的手伸進口袋，停住了。'); yield 0.5; s.look('courier', -90); yield 1.6; s.look('courier', 90); yield 0.6; s.run(s.walk('courier', 45, 45.7, 34)); yield 1.2; s.hide('courier'); yield 0.8;
    s.bubble('g1', '……他走得還挺直的。', 2.4); yield 1.4; if (mate(s)) { s.ask(mate(s), '把門推上', () => { M.push = true; }); yield wm(s, () => M.push, 8); if (mate(s)) s.ask(mate(s)); }
    s.sfx(null, 'creak', 45, 43.5); s.door('gateS', false); yield 1; s.camera(null); s.hide('commander'); M.shut = true; yield 0.4; if (mate(s)) s.free('mate', 0); else s.go('recruit', 45, 30, 50);
    // ---- 廚子來收碗 ----
    at(s, 'cook', [36, 37, -30, 0]); s.free('lead', 0); s.task('lead', [['回去把病歷寫好']]); s.set('lead', { goal: p => (inside(s, p, 'med') ? [[MED.desk[0] * T, MED.desk[1] * T]] : [[34 * T, 33.6 * T]]) });
    yield s.until(() => inside(s, lead(s), 'med') && lead(s).y > 34 * T, 90); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); if (!inside(s, lead(s), 'med')) s.put('medic', 34, 34.6, 90); yield* s.walk('medic', 34.4, 35.6, 46); s.face('medic', 'cook'); yield 0.6; s.face('cook', 'medic');
    yield* say(s, 'cook', '他一口都沒喝？', { to: 'lead' }); yield* say(s, 'medic', '沒有。', { to: 'lead' }); yield 0.6; yield* say(s, 'cook', '可惜了。我再熱一熱，你喝？', { to: 'lead' }); yield 0.8; yield* say(s, 'medic', '……不餓。', { to: 'lead' }); yield 1; yield* say(s, 'cook', '喔。', { to: 'lead' });
    s.mark(null, 'bowl'); s.item('cook', ITEM.BOWL); s.sfx('lead', 'clink', AWAY[0], AWAY[1]); yield* s.walk('cook', 34, 36.6, 44); yield* s.walk('cook', 33.6, 34, 44); s.run((function* () { yield* s.walk('cook', 33.6, 30.8, 50); s.hide('cook'); })()); yield 1.6;
    let w = false; s.free('lead', 0); s.task('lead', [['寫病歷']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] }); s.prop('chart', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '坐下', show: p => isLead(p) && !w, use: () => { w = true; } });
    yield () => w; s.drop('chart'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.pose('medic', P.WRITE); s.door('med', false);
    chart(s, 3); s.shot('lead', SHOT.WRITE, 4, TX.gone); s.sfx('lead', 'pen'); yield 3.6; s.sfx('lead', 'pen'); yield 1.4; s.shot('lead'); s.peek(lead(s), 'page:3'); yield () => !lead(s).sy.doc; yield 0.8; s.sfx('lead', 'skin'); yield 1.4; s.black('lead', 1, 2.2); yield 2.6;
    M.late = true; if (!his.done) yield wm(s, () => his.done, 30);
    yield* cut(s, 0.6);
  },

  // ================================================================ 前一天
  *ward(s) {
    open(s, 'ward', 'day', '前一天', ['med', 'dorm', 'mess', 'store', 'cmd']); stiff(s, 0); chart(s, 3); s.mem.cracks = Math.min(1, s.mem.cracks); s.mem.sewn = Math.max(1, Math.min(1, s.mem.sewn)); skin(s);
    const M = s.mem; Object.assign(M, { tries: 9, topics: [], off: false, chatty: false, gone: false });
    at(s, 'sentry', SICK); at(s, 'medic', [34.6, 38.2, 160, 0]); at(s, 'recruit', [35.4, 39.2, 180, 0]); at(s, 'cook', [63.4, 12.65, -90, P.STIR]); at(s, 'veteran', [31.4, 21.4, 0, P.SIT]); at(s, 'g1', [36.6, 21.4, 180, P.WARM]); at(s, 'g3', [15.6, 24.55, -90, P.HIT]); at(s, 'g5', [5.4, 24.4, 180, 0]); at(s, 'g2', [53.4, 17.73, -90, P.EAT]);
    s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75); s.mark(null, 'candle', MARK.CANDLE, 31.35, 38.1); s.mark(null, 'shoes', MARK.BOOTS, SHOES[0], SHOES[1]); s.mark(null, 'cot', MARK.COT, COT[0], COT[1]);
    s.black(null, 1, 0, '前一天', ''); s.hold(); yield 2.6; s.black(null, 0, 1.2); yield 1.4;
    yield* say(s, 'sentry', '軍醫，腳不痛了。'); yield* say(s, 'recruit', '不痛了？那是快好了吧。'); s.face('medic', 'sentry'); yield 0.6; yield* narr(s, '他掀開被子看了一眼，又蓋回去。'); yield* narr(s, '黑的地方已經過了腳踝。');
    const his = other(s, 'nurse'); s.free('lead', 0); if (mate(s)) s.free('mate', 0);
    // ---- 架子上能用的，一樣一樣用掉 ----
    const LEFT = ['退燒的糖漿', '剩下的藥膏', '最後一瓶藥水'], used = []; let have = '', busy = false; const idle = p => isLead(p) && !busy;
    const SAY = { '退燒的糖漿': ['好苦。', '你以前那瓶，還有加一點甜的。'], '剩下的藥膏': ['你的手還是一樣冰。', '……這時候倒是舒服。'], '最後一瓶藥水': ['這瓶你不是捨不得用嗎？', '……留給別人啦。'] }, HOW = ['還是燙。', '更燙了。', '燙得被子都濕了。'], WHEN = ['中午', '下午'];
    const list = () => s.task('lead', [[have ? '給他用藥' : '去藥架上找', 0, have || (3 - used.length) + ' 樣能用的']]); list();
    s.set('lead', { goal: () => (busy ? [] : (have ? [[s.body('sentry').id]] : [[MED.shelf[0] * T, MED.shelf[1] * T]])) });
    s.prop('shelf', { x: MED.shelf[0], y: MED.shelf[1], r: 28, text: '找藥', show: p => idle(p) && !have && used.length < 3, use: p => { busy = true; p.aim = 0; s.sfx(null, 'clink', 37, 37.6); const l = LEFT.filter(t => !used.includes(t)); s.offer(p, '', l.map(t => [t]), i => { s.offer(p, '', null); have = l[i]; s.item('medic', ITEM.SALVE); s.sfx(null, 'clink', 37, 37.6); busy = false; list(); }); } });
    s.prop('dose', { at: 'sentry', r: 36, pri: 2, text: '用藥', show: p => idle(p) && !!have, use: p => { busy = true; p.aim = Math.atan2(s.body('sentry').y - p.y, s.body('sentry').x - p.x); s.sfx(null, 'cloth', SICK[0], SICK[1]); s.work(p, 1.8, P.KNEEL, () => { s.item('medic', 0); s.run(dose()); }); } });
    const dose = function* () {
      s.hold('lead'); s.task('lead'); used.push(have); for (const t of SAY[have]) yield* say(s, 'sentry', t, { to: 'lead' }); have = ''; const n = used.length;
      if (n === 2) yield* eat();
      if (n < 3) { s.black('lead', 1, 0.9, '', WHEN[n - 1]); yield 2; if (n === 2) { s.light('dusk', 'lead'); s.item('sentry', ITEM.WRAP); } s.black('lead', 0, 0.9); yield 1; }
      s.pose('medic', P.KNEEL); s.face('medic', 'sentry'); yield 0.8; yield* narr(s, HOW[n - 1]); s.pose('medic', 0); s.free('lead', 0); busy = false; list();
    };
    // 新兵問的：怎麼回答他都信；沒有答錯，還是裂了一道
    const eat = function* () {
      if (mate(s)) { yield wm(s, () => !M.chatty, 12); s.hush(mate(s)); s.hold('mate'); mate(s).sy.work = null; }
      const r = s.body('recruit'); if (!inside(s, r, 'med')) { s.put('recruit', 34, 35.4, 90); } if (r.sa) yield* s.walk('recruit', 34.8, 38.8, 46); s.face('recruit', 'medic'); s.face('medic', 'recruit'); yield 0.3;
      yield* say(s, 'recruit', '他會好吧？'); const A = ['會。', '不知道。', '……'], k = yield* pick3(s, A); yield* say(s, 'medic', A[k]); yield* say(s, 'recruit', ['那就好。', '你是軍醫耶。……你一定有辦法的。', '……你不說話，我當作會喔。'][k]);
      yield 0.4; crack(s); yield 0.9; yield* narr(s, '沒有人說他答錯。皮還是裂了一道。');
      yield* say(s, 'medic', '去吃飯。'); yield* say(s, 'recruit', '那我順便去頂他那一班。'); M.off = true; if (!mate(s)) s.run(leave(s, 'recruit')); else s.free('mate', 0);
    };
    yield () => used.length > 2 && !busy; s.drop('dose'); s.prop('bare', { x: MED.shelf[0], y: MED.shelf[1], r: 28, text: '找藥', show: p => idle(p), use: () => { have = 'x'; } }); s.drop('shelf'); s.task('lead', [['再去找找看']]); s.set('lead', { goal: () => [[MED.shelf[0] * T, MED.shelf[1] * T]] });
    // 這時候新兵已經不在屋裡了
    if (mate(s) && inside(s, mate(s), 'med')) s.run((function* () { yield wm(s, () => !inside(s, mate(s), 'med'), 16); const m = mate(s); if (m && inside(s, m, 'med')) { s.black('mate', 1, 0.4); yield 0.6; if (mate(s)) s.put('recruit', 30, 30.6, 180); s.black('mate', 0, 0.6); } })());
    yield s.until(() => have === 'x', 45); s.drop('bare'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.walk('medic', MED.shelf[0], MED.shelf[1], 46); s.look('medic', 0); s.sfx('lead', 'clink', 37, 37.6); yield 1;
    yield* narr(s, '只剩讓人睡覺的藥。那個治不了這個。'); yield* narr(s, '最裡面還有半瓶酒。');
    let take = false; s.offer(lead(s), '', [['拿出來']], () => { take = true; }); yield () => take; s.offer(lead(s), '', null); yield wm(s, () => !inside(s, mate(s), 'med'), 20);
    s.item('medic', ITEM.MUG); s.sfx('lead', 'pour', 36.6, 37.6); M.apart = true; s.door('med', false); s.show('sentry', 'lead'); s.set('lead', { only: 'lead' }); if (!mate(s)) s.hide('recruit'); for (const k of ['mw', 'candle', 'shoes']) { s.mark(null, k); } s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75); s.mark('lead', 'candle', MARK.CANDLE, 31.35, 38.1); s.mark('lead', 'shoes', MARK.BOOTS, SHOES[0], SHOES[1]);
    let sip = false; s.free('lead', 0); s.task('lead', [['先給他喝兩口']]); s.set('lead', { goal: () => [[s.body('sentry').id]] }); s.prop('sip', { at: 'sentry', r: 36, text: '扶他起來', show: p => isLead(p) && !sip, use: () => { sip = true; } });
    yield s.until(() => sip, 60); s.drop('sip'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); if (dist(lead(s), SICK[0], SICK[1]) > 50) yield* s.walk('medic', 33.5, 39.8, 46); s.face('medic', 'sentry'); s.pose('medic', P.KNEEL); s.item('sentry', 0);
    s.shot('lead', SHOT.VIGIL, 0); yield 1.4; s.sfx('lead', 'pour'); yield 2; yield* say(s, 'sentry', '……你想起來了。', { to: 'lead' }); yield* say(s, 'medic', '嗯。', { to: 'lead' }); yield 0.6; s.shot('lead'); s.item('medic', 0); s.pose('medic', 0); yield 0.5;
    yield* say(s, 'sentry', '我那班，是誰在頂？', { to: 'lead' }); yield* say(s, 'medic', '大家分。', { to: 'lead' }); yield* say(s, 'sentry', '別都推給盾衛。他不會說不要。', { to: 'lead' }); yield 0.4;
    yield* say(s, 'sentry', '我睡一下。你忙你的。', { to: 'lead' }); yield* say(s, 'sentry', '聽得到你走來走去，比較好睡。', { to: 'lead' }); s.pose('sentry', P.LIE);
    // ---- 走給他聽 ----
    let far = 0, px = lead(s).x, py = lead(s).y, spot = 0; const t0 = s.clock, ROUND = [[35.6, 39.8], [35.4, 36.6], [32.8, 35.4], [33.6, 38.2]]; s.free('lead', 0); s.task('lead', [['在屋裡走動', 0, '讓他聽得到']]);
    s.run((function* () { for (let i = 0; i < 5; i++) { yield 4 + i * 1.4; s.sfx('lead', 'cloth', SICK[0], SICK[1]); } })());
    s.set('lead', { goal: p => { if (dist(p, ROUND[spot][0], ROUND[spot][1]) < 34) spot = (spot + 1) % 4; return [[ROUND[spot][0] * T, ROUND[spot][1] * T]]; } });
    yield () => { const p = lead(s), d = Math.hypot(p.x - px, p.y - py); if (d < 40) far += d; px = p.x; py = p.y; if (far > 260 && !M.gone) { M.gone = true; s.light('evening', 'lead'); } return far > 640 && s.clock - t0 > 11 || s.clock - t0 > 40; };
    s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); s.light('evening', 'lead'); yield 1.6; yield* narr(s, '屋裡只剩下他自己的腳步聲。');
    let feel = false; s.free('lead', 0); s.task('lead', [['看看他']]); s.set('lead', { goal: () => [[s.body('sentry').id]] }); s.prop('feel', { at: 'sentry', r: 36, pri: 3, text: '摸他的額頭', show: p => isLead(p) && !feel, use: () => { feel = true; } });
    yield s.until(() => feel, 45); s.drop('feel'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); if (dist(lead(s), SICK[0], SICK[1]) > 50) yield* s.walk('medic', 33.5, 39.8, 40); s.face('medic', 'sentry'); s.pose('medic', P.KNEEL);
    s.shot('lead', SHOT.VIGIL, 1); yield 3.6; yield* narr(s, '不燙了。'); yield 1.6; yield* narr(s, '也沒有在喘。'); yield 1.6; s.shot('lead'); s.pose('medic', 0); yield 1;
    let look = false; s.free('lead', 0); s.task('lead', [['看書上怎麼寫']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] }); s.prop('read', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '翻書', show: p => isLead(p) && !look, use: () => { look = true; } });
    yield s.until(() => look, 45); s.drop('read'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); if (look) { s.sfx('lead', 'paper'); s.peek(lead(s), 'page:foot'); yield () => !lead(s).sy.doc; } yield* narr(s, '後面就是別的病了。');
    // ---- 指揮官 ----
    s.sfx('lead', 'tread', 34, 31); s.actor('commander', 34, 30.8, 90); s.show('commander', 'lead'); yield 1.2; s.door('med', true); s.sfx('lead', 'creak', 34, 32.6); yield* s.walk('commander', 34, 36.4, 42); s.door('med', false); yield* s.walk('commander', 34.3, 39.4, 30); s.face('commander', 'sentry'); s.face('medic', 'commander'); yield 1.6;
    yield* say(s, 'commander', '……什麼時候的事？', { to: 'lead' }); yield* say(s, 'medic', '剛剛。', { to: 'lead' }); yield 1.4; s.face('commander', 'medic'); yield* s.say(TX.hush0, { to: 'lead' }); yield 0.8;
    yield* say(s, 'medic', '他說，他那班別都推給盾衛。', { to: 'lead' }); s.look('commander', 180); yield 1; yield* say(s, 'commander', '……我會講。', { to: 'lead' }); yield 0.6; s.look('commander', 40); yield 0.6; yield* s.say(TX.hush1, { to: 'lead' }); yield 0.6; yield* say(s, 'commander', '人先放柴堆後面。等地軟了再埋。', { to: 'lead' });
    s.look('commander', -90); yield 0.4;
    let veil = false, shoes = false; s.free('lead', 0); const last = () => s.task('lead', [['幫他蓋好', veil], ['拿他的靴子', shoes]]); last(); s.set('lead', { goal: () => (!veil ? [[s.body('sentry').id]] : (!shoes ? [[SHOES[0] * T, SHOES[1] * T]] : [])) });
    s.prop('veil', { at: 'sentry', r: 36, text: '蓋上', pri: 2, show: p => isLead(p) && !veil, use: p => { p.aim = Math.atan2(s.body('sentry').y - p.y, s.body('sentry').x - p.x); s.sfx('lead', 'cloth', SICK[0], SICK[1]); s.work(p, 1.6, P.KNEEL, () => { veil = true; s.pose('sentry', P.COVER); last(); }); } });
    s.prop('shoes', { x: SHOES[0], y: SHOES[1], r: 30, text: '拿起來', show: p => isLead(p) && veil && !shoes, use: p => s.work(p, 0.8, P.KNEEL, () => { shoes = true; s.mark('lead', 'shoes'); s.item('medic', ITEM.BOOTS); last(); }) });
    yield s.until(() => shoes, 90); s.pose('sentry', P.COVER); s.hold('lead'); s.drop('veil'); s.drop('shoes'); s.set('lead', { goal: null }); yield 0.8; s.task('lead'); s.black('lead', 1, 1.8); yield 2.2; yield* narr(s, '天黑以後，他們兩個把人抬出去。沒有人看見。');
    M.late = true; if (!his.done) yield wm(s, () => his.done, 14);
    yield* cut(s, 0.6);
  },

  // ================================================================ 前一天，夜裡
  *eve(s) {
    open(s, 'eve', 'night', '前一天', ['dorm', 'mess', 'store', 'cmd']); stiff(s, 0); chart(s, 3); s.mem.cracks = Math.max(1, Math.min(2, s.mem.cracks)); s.mem.sewn = 1; skin(s);
    const M = s.mem; Object.assign(M, { tries: 9, given: false, made: false, abed: false, wheel: false, off: false }); let n = 0;
    at(s, 'medic', [34.8, 37.2, 180, 0]); s.item('medic', ITEM.BOOTS); at(s, 'recruit', [27, 38.6, 180, 0]); at(s, 'veteran', [29.6, 30.4, 0, 0]); at(s, 'g8', [22.4, 38.2, 0, P.SIT]); at(s, 'g3', [25.6, 39.3, 200, P.GROUND]); at(s, 'g4', [36.6, 21.4, 180, P.WARM]);
    for (const [k, x, y, a] of [['g7', 29.25, 34, -90], ['g5', 24.55, 41.05, 90], ['g6', 26.15, 34, -90], ['shield', 12, 36.3, -90]]) at(s, k, [x, y, a, P.LIE]);
    s.mark(null, 'mw', MARK.SHUT, 31.2, 32.75); s.mark(null, 'cot', MARK.COT, COT[0], COT[1]); s.mark('lead', 'candle', MARK.CANDLE, 31.35, 38.1); s.door('med', true);
    s.black(null, 1, 0, '前一天', '夜裡'); s.hold(); yield 2.6; const his = other(s, 'shoes'); s.black('lead', 0, 1.2); yield 1.4;
    // 有人問，就照指揮官說的講。怎麼講他們都信，每講一次裂一道
    const lie = function* (who, q, A, R, o) { s.hold('lead'); s.hush(lead(s)); s.face('medic', who); s.face(who, 'medic'); yield 0.3; for (const t of q) yield* say(s, who, t, o); const k = yield* pick3(s, A); yield* say(s, 'medic', A[k], o); yield* say(s, who, R[k], o); crack(s); n++; yield 1; };
    s.free('lead', 0); s.task('lead', [['把靴子拿給新兵', 0, '他在宿舍']]); s.set('lead', { goal: p => (inside(s, p, 'med') ? [[33.6 * T, 30 * T]] : (inside(s, p, 'dorm') ? [[s.body('recruit').id]] : [[23 * T, 35 * T]])) });
    yield s.until(() => !inside(s, lead(s), 'med') && s.close(lead(s), s.body('veteran'), 62), 60); if (inside(s, lead(s), 'med') || !s.close(lead(s), s.body('veteran'), 90)) s.put('medic', 31.6, 30.5, 180);
    yield* lie('veteran', ['哨兵今天怎麼樣？'], ['在養傷。', '好多了。', '……'], ['嗯。叫他不要急。我幫他把刀磨好了，等他回來拿。', '我就說那小子命硬。刀我幫他磨好了，叫他自己來拿。', '……睡了是吧。那不吵他。刀我磨好了，先放我這。'], { to: 'lead' });
    s.free('lead', 0); s.go('veteran', 31.4, 22.4, 40);
    yield s.until(() => inside(s, lead(s), 'dorm') && lead(s).y > 35 * T, 60); if (!inside(s, lead(s), 'dorm')) s.put('medic', 23, 34.4, 90); s.hold('lead'); s.run(s.walk('medic', 23, 36.4, 46)); yield 0.8;
    yield* lie('g8', ['軍醫。他那張床，先給人睡行不行？離爐子近。'], ['留著。', '他快回來了。', '……'], ['喔。那就留著。', '這麼快？那不用了，留給他。', '……好啦，我問問而已。'], null);
    if (mate(s)) { s.hush(mate(s)); s.hold('mate'); mate(s).sy.work = null; Object.assign(mate(s).sy, { carry: null, pose: 0 }); s.item('recruit', 0); }
    { const r = s.body('recruit'); if (!inside(s, r, 'dorm')) s.put('recruit', 27, 38.6, 180); } s.set(null, { goal: null }); s.task(null); yield* s.walk('medic', s.body('recruit').x / T - 1.5, s.body('recruit').y / T, 46); s.face('medic', 'recruit'); s.face('recruit', 'medic'); yield 0.4;
    yield* say(s, 'medic', '給你。'); s.item('medic', 0); s.item('recruit', ITEM.BOOTS); s.sfx(null, 'cloth', 27, 38.6); yield 0.6; yield* say(s, 'recruit', '靴子？……這不是哨兵的嗎？');
    yield* lie('recruit', [], ['他在養傷，用不到。', '先穿著。', '……'], ['那他腳好了怎麼辦？……我先借，等他好了再還他。', '他肯借我？……那等他好了我再還他。', '……我知道了，先借我穿。等他好了我再還他。'], null);
    if (mate(s)) { let on = false; s.ask(mate(s), '穿上', () => { on = true; }); yield wm(s, () => on, 12); if (mate(s)) s.ask(mate(s)); }
    s.pose('recruit', P.KNEEL); s.item('recruit', 0); s.sfx(null, 'cloth', 27, 38.6); yield 1.6; s.pose('recruit', 0); yield 0.3; yield* say(s, 'recruit', '剛好耶。不進水了。'); yield* say(s, 'recruit', '我去把他的床鋪好，他回來就能睡。'); M.given = true;
    if (mate(s)) s.free('mate', 0); else s.run((function* () { yield* s.walk('recruit', COT[0] + 0.1, 39.7, 46); s.look('recruit', 90); s.pose('recruit', P.KNEEL); yield 3; s.pose('recruit', 0); s.mark(null, 'cot'); M.made = true; yield 1; yield* s.walk('recruit', 27.55, 39.9, 46); yield* s.slide('recruit', 27.55, 41.05, 0.5); s.pose('recruit', P.LIE); M.abed = true; })());
    s.free('lead', 0); s.task('lead', [['回醫務室']]); s.set('lead', { goal: p => (inside(s, p, 'med') && p.y > 34 * T ? [] : (inside(s, p, 'dorm') ? [[23 * T, 30 * T]] : [[34 * T, 35.4 * T]])) });
    yield 1.4; s.bubble('g3', '廚子說，明天晚上有肉。', 2.8); yield 2.8; s.bubble('g7', '……總算。', 2);
    yield s.until(() => inside(s, lead(s), 'med') && lead(s).y > 34 * T, 90); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); if (!inside(s, lead(s), 'med')) s.put('medic', 34, 34.6, 90); s.door('med', false); s.sfx('lead', 'door', 34, 32.6); s.set('lead', { only: 'lead' }); M.apart = true; yield 1; s.run(creak(s)); yield* narr(s, '臉上到處都在拉。');
    // ---- 縫：縫好一道，旁邊又裂一道 ----
    let sit = false, sew = 0, told = 0; s.free('lead', 0); s.task('lead', [['到鏡子前面縫好']]); s.set('lead', { goal: () => [[MED.glass[0] * T, MED.glass[1] * T]] }); s.prop('glass', { x: MED.glass[0], y: MED.glass[1], r: 28, text: '照鏡子', show: p => isLead(p) && !sit, use: () => { sit = true; } });
    yield s.until(() => sit, 45); s.drop('glass'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.walk('medic', MED.glass[0], MED.glass[1], 46); s.look('medic', -90);
    const show = m => s.shot('lead', SHOT.MIRROR, m, 0, M.cracks, M.sewn); show(0); yield 1.4;
    while (sew < 3) {
      let k = -1; s.offer(lead(s), '', [[sew ? '再縫一道' : '縫一道'], ['練習說「他在養傷」', told > 1]], i => { if (!i || told < 2) k = i; }); yield s.until(() => k >= 0, 40); s.offer(lead(s), '', null);
      if (k === 1) { told++; show(6); yield 0.6; yield* say(s, 'medic', '他在養傷。', { to: 'lead', time: 2 }); yield 2.2; show(0); yield 0.5; continue; }
      show(5); s.pose('medic', P.SEW); yield 5.4; s.sfx('lead', 'thread'); yield 0.6; s.sfx('lead', 'rip'); s.emit('lead', 'shake', 2); s.pose('medic', 0); M.sewn++; skin(s); yield 2; sew++;
      if (sew === 1) yield* narr(s, '縫好一道，旁邊又裂一道。'); else if (sew === 2) yield* narr(s, '線沒有斷，針也沒有歪。'); show(0); yield 0.4;
    }
    yield* narr(s, '縫不好。'); s.shot('lead'); yield 0.8;
    // ---- 外面有輪子的聲音 ----
    s.actor('cook', 24.6, 28.8, 0); s.show('cook', 'lead'); s.item('cook', ITEM.CART); s.pose('cook', P.PUSH); M.wheel = true; const roll = s.run((function* () { for (;;) { const c = s.body('cook'); if (c && c.alive && !M.halt) s.sfx(null, 'wheel', c.x / T, c.y / T); yield 1.9; } })());
    s.run((function* () { yield* s.walk('cook', 29.2, 30.2, 17); })()); yield 2.2; yield* narr(s, '外面有輪子的聲音。');
    let peek = false; s.free('lead', 0); s.task('lead', [['看窗外']]); s.set('lead', { goal: () => [[31.6 * T, 34 * T]] }); s.prop('peek', { x: 31.6, y: 34, r: 28, text: '看外面', show: p => isLead(p) && !peek, use: () => { peek = true; } });
    yield s.until(() => peek, 45); s.drop('peek'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.walk('medic', 31.5, 34, 46); s.look('medic', -90); s.sfx('lead', 'blow', 31.4, 38); s.mark('lead', 'candle'); yield 1;
    s.shot('lead', SHOT.PANE); yield 4.6; M.halt = true; yield 3; M.halt = false; yield 6.8; s.shot('lead'); s.put('cook', 38, 30.2, 0); s.run((function* () { yield* s.walk('cook', 45.4, 28, 26); yield* s.walk('cook', 45.6, 17, 30); s.stop(roll); s.hide('cook'); })()); yield 1.6;
    yield* narr(s, '他往廚房去了。'); yield 1; s.mark('lead', 'lit', MARK.LIT, 67.4, 13.4, 90); s.camera('lead', 66.4, 14); yield 1.2; yield* narr(s, '廚房的燈亮著。'); yield 1.6; s.camera('lead'); yield 1; s.stop(roll); s.hide('cook'); s.mark('lead', 'candle', MARK.CANDLE, 31.35, 38.1);
    // ---- 補上最後一個字 ----
    let w = false; s.free('lead', 0); s.task('lead', [['寫病歷']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] }); s.prop('chart', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '坐下', show: p => isLead(p) && !w, use: () => { w = true; } });
    yield () => w; s.drop('chart'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.pose('medic', P.WRITE);
    chart(s, 4); s.shot('lead', SHOT.WRITE, 5, TX.over); yield 2.8; s.sfx('lead', 'pen'); yield 3.4; s.shot('lead'); s.peek(lead(s), 'page:4'); yield () => !lead(s).sy.doc; s.pose('medic', 0); yield 0.8;
    // 屋裡沒有別人了，他還是走了一圈
    yield* s.walk('medic', 34.6, 38.6, 34); yield* s.walk('medic', 33.2, 39.6, 30); s.look('medic', 120); yield 1.4; s.run((function* () { yield* s.walk('medic', 35.4, 40, 28); yield* s.walk('medic', 35.6, 36.8, 28); yield* s.walk('medic', 33.4, 35.6, 28); yield* s.walk('medic', 33.2, 39.4, 28); })()); yield 1; yield* narr(s, '沒有人在聽了。他還是走來走去。'); yield 3.4; s.black('lead', 1, 2.4); yield 2.8;
    M.late = true; if (!his.done) yield wm(s, () => his.done, 30);
    yield* cut(s, 0.6);
  },

  // ================================================================ 當天
  // 站的位置、說的話、先後順序都不能改（test/v23-scrawl.js 會比對）；多出來的只有他自己看得到、聽得到的
  *roll(s) {
    open(s, 'roll', 'dawn', 1, ['cmd', 'mess', 'store', 'dorm', 'room']); stiff(s, 0); chart(s, 4);
    const M = s.mem; Object.assign(M, { wall: false, top: false, there: false, joined: false, sweep: i => sweep(s, i), tries: 9, cracks: 3, sewn: 4, piles: [0, 0, 0, 0, 0, 0], wood: {}, list: null, ready: false, visited: false, walk: false }); skin(s);
    for (let i = 0; i < 6; i++) s.door('pile' + i, false);
    s.hold(); for (const k of Object.keys(LINEUP)) at(s, k, LINEUP[k]); s.camera(null, 34, 18);
    s.black(null, 1, 0, '第一天', ''); yield 3; s.sfx(null, 'bell', 34, 14.9); s.black(null, 0, 1.8); yield 2.4;
    yield* s.say(W.morning0); s.look('commander', 78); s.face('g1', 'veteran'); s.face('recruit', 'veteran'); s.face('cook', 'veteran'); yield* s.say(W.morning1);
    s.bubble('g4', '哈哈。', 1.6); yield 0.5; s.bubble('g7', '噗。', 1.4); yield 1.1; yield* narr(s, '沒有人往他這邊看。'); s.camera(null);
    // ---- 大家散開，各做各的 ----
    s.light('day'); let i = 0; for (const k of Object.keys(DAY1)) if (k !== 'medic' && !(k === 'recruit' && mate(s))) s.run(goTo(s, k, DAY1[k], 0.2 + (i++ * 5 % 7) * 0.22));
    s.run(shieldDay(s)); s.run((function* () { const L = [[['g1', '昨天那把牌，你還欠我。'], ['veteran', '記著，記著。']], [['g3', '……六十七、六十八。']], [['g5', '好冷。']]]; for (let n = 0; !M.walk; n++) { yield 9; for (const q of L[n % 3]) { s.bubble(q[0], q[1], 2.6); yield 2.1; } } })());
    if (!mate(s)) s.run((function* () { yield 9; while (!M.walk) { s.pose('recruit', P.SHOVEL); yield 6; s.pose('recruit', 0); yield 3; } })());
    const his = other(s, 'row'); s.run(creak(s));
    let stage = 0, bed = false, smell = false; const inn = p => inside(s, p, 'med'), bottle = () => stage === 2;
    s.mark('lead', 'mess', MARK.COT, 32.1, 41.05); s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75);
    const list = () => s.task('lead', stage < 1 ? [['回醫務室']] : [['把病床鋪平', bed], ['灑藥水', smell]]); s.free('lead', 0); list();
    s.set('lead', { goal: p => (stage < 1 ? [[34 * T, 31.4 * T]] : (!inn(p) ? [] : (!bed ? [[32.6 * T, 39.9 * T]] : (!smell ? (bottle() ? [[34.4 * T, 38.4 * T]] : [[MED.shelf[0] * T, MED.shelf[1] * T]]) : [])))) });
    s.prop('in', { x: 34, y: 31.4, r: 26, text: '進去', show: p => isLead(p) && stage < 1, use: () => { stage = 1; list(); s.run(through(s, 33.95, 31.5, 33.9)); } });
    s.prop('bed', { x: 32.6, y: 40, r: 30, text: '鋪平', show: p => isLead(p) && stage > 0 && !bed, use: p => { p.aim = Math.PI / 2; s.sfx('lead', 'cloth', 32.1, 41); s.work(p, 2.2, P.KNEEL, () => { bed = true; s.mark('lead', 'mess'); list(); }); } });
    s.prop('phial', { x: MED.shelf[0], y: MED.shelf[1], r: 28, text: '拿藥水', show: p => isLead(p) && stage === 1 && !smell, use: p => { p.aim = 0; s.sfx('lead', 'clink', 37, 37.6); s.work(p, 0.5, 0, () => { stage = 2; s.item('medic', ITEM.SALVE); }); } });
    s.prop('spill', { x: 34.4, y: 38.4, r: 30, text: '灑藥水', show: p => isLead(p) && stage === 2 && !smell, use: p => { s.sfx('lead', 'pour', 34, 38); s.work(p, 2, P.POUR, () => { smell = true; s.item('medic', 0); list(); }); } });
    yield () => bed && smell; for (const k of ['in', 'bed', 'phial', 'spill']) s.drop(k); s.task('lead'); yield* narr(s, '鋪平了，就看不出來有人躺過。');
    // ---- 站在門口，門關著 ----
    let post = false; s.task('lead', [['出去，站在門口']]); s.set('lead', { goal: p => (inn(p) ? [[34 * T, 33.8 * T]] : []) }); s.prop('out', { x: 34, y: 33.9, r: 26, text: '出去', show: p => isLead(p) && !post, use: () => { post = true; } });
    yield () => post; s.drop('out'); s.hold('lead'); s.set('lead', { goal: null }); s.sfx('lead', 'door', 34, 32.6); yield* s.slide('medic', 33.95, 33.6, 0.25); yield* s.slide('medic', DAY1.medic[0], DAY1.medic[1], 0.55); s.look('medic', -90); s.task('lead', [['別讓人進去']]); s.free('lead', 0); M.ready = true;
    yield s.until(() => M.there, 40); if (!M.there) { s.put('shield', 33.6, 29.4, 90); M.there = true; } s.hold('lead'); s.task('lead'); if (!s.close(lead(s), { x: DAY1.medic[0] * T, y: DAY1.medic[1] * T }, 26)) yield* s.walk('medic', DAY1.medic[0], DAY1.medic[1], 50); s.face('medic', 'shield'); s.face('shield', 'medic'); yield 0.8;
    for (let n = 0; n < 3; n++) { let go = false; s.ask(lead(s), n === 1 ? '看他的手' : '說話', () => { go = true; }); yield s.until(() => go, 20); s.ask(lead(s)); if (n === 1) s.pose('shield', P.HANDS); yield* s.say({ who: 'medic', text: DOOR[n] }); s.pose('shield', 0); yield 0.3; }
    M.visited = true; yield 1; yield* narr(s, '三句話，沒有一句是用想的。');
    // ---- 下午 ----
    let back = false, saw = false, smile = false; const after = () => s.task('lead', !back ? [['進去等天黑']] : [['照鏡子', smile], ['看看外面', saw]]); s.free('lead', 0); after(); s.set('lead', { goal: p => (!back ? [[34 * T, 31.4 * T]] : (!smile ? [[MED.glass[0] * T, MED.glass[1] * T]] : (!saw ? [[31.6 * T, 34 * T]] : []))) });
    s.prop('in', { x: 34, y: 31.4, r: 26, text: '進去', show: p => isLead(p) && !back, use: () => s.run((function* () { back = true; yield* through(s, 33.95, 31.5, 33.9); after(); })()) });
    s.prop('smile', { x: MED.glass[0], y: MED.glass[1], r: 28, text: '照鏡子', show: p => isLead(p) && back && !smile && !M.busy, use: () => s.run((function* () { M.busy = true; s.hold('lead'); s.look('medic', -90); s.shot('lead', SHOT.MIRROR, 2, 3, M.cracks, M.sewn); yield 5; yield* narr(s, '他笑了一下。和別人的一樣。'); s.shot('lead'); s.free('lead', 0); smile = true; M.busy = false; after(); })()) });
    s.prop('peek', { x: 31.6, y: 34, r: 26, text: '看外面', show: p => isLead(p) && back && smile && !saw && !M.busy, use: () => s.run((function* () { M.busy = true; s.hold('lead'); s.look('medic', -90); yield s.until(() => M.wall && s.body('shield').x < 7 * T, 14); M.walk = true; yield 0.3; s.camera('lead', 6.6, 21); yield 2.4; yield* narr(s, '盾衛在牆上，和老兵一起走。'); yield 1.6; s.camera('lead'); yield 0.8; s.free('lead', 0); saw = true; M.busy = false; after(); })()) });
    yield s.until(() => smile && saw && !M.busy, 150); yield () => !M.busy; M.walk = true; s.drop('in'); s.drop('smile'); s.drop('peek'); s.hold('lead'); s.task('lead'); yield 0.6; s.black('lead', 1, 1.6); yield 1.8;
    if (!his.done) yield wm(s, () => his.done, 45); M.late = true; if (!his.done) yield wm(s, () => his.done, 8);
    yield* cut(s, 0.6);
  },

  // ================================================================ 當天，晚上
  *broth(s) {
    open(s, 'broth', 'evening', 1, ['cmd', 'mess', 'store', 'dorm', 'room']); stiff(s, 0); chart(s, 4);
    const M = s.mem; Object.assign(M, { tries: 9, cracks: 3, sewn: 4, gulp: false, out: false, ate: false }); skin(s);
    s.hold(); for (const k of Object.keys(TABLE)) at(s, k, TABLE[k]); s.camera(null, 54.6, 16.3); s.black(null, 1, 0, '第一天', '晚上'); yield 2.4; s.black(null, 0, 1.4); yield 1.6;
    const puzzled = s.run((function* () { for (;;) { s.face('recruit', 53.6, 16.6); yield 0.75; s.face('recruit', 56.6, 16.6); yield 0.75; s.face('recruit', 54.9, 15.6); yield 0.6; } })());
    yield* s.say(W.supper0); s.stop(puzzled); s.face('recruit', 'cook'); yield* s.say(W.supper1); s.face('cook', 'recruit'); yield* s.say(W.supper2); s.face('recruit', 54.9, 15.6);
    s.run((function* () { yield* s.walk('cook', 57.75, 17.35, 40); s.face('cook', 'shield'); s.pose('cook', P.POUR); s.sfx(null, 'pour', 56.4, 17.2); yield 2.2; s.pose('cook', P.CUP); s.look('cook', 180); })());
    const stoke = s.run((function* () { yield 1.5; s.pose('veteran', P.SIT); yield 0.8; s.pose('veteran', 0); yield* s.walk('veteran', 58.2, 15.5, 44); yield* s.walk('veteran', 57.6, 12.6, 44); s.look('veteran', -90); s.pose('veteran', P.KNEEL); s.sfx(null, 'wood', 57.6, 12); yield 0.8; s.pose('veteran', 0); yield* s.walk('veteran', 55, 12.5, 40); s.look('veteran', -90); s.pose('veteran', P.KNEEL); yield 0.6; s.sfx(null, 'flare', 54, 12); s.emit(null, 'flare', 54 * T, 11.6 * T); })());
    yield* s.say(W.supper3, { time: 6.4 }); yield s.until(() => stoke.done, 9);
    // ---- 他面前也有一碗 ----
    const his = other(s, 'bowl'); let k = -1, lift = false; if (!mate(s)) s.pose('recruit', P.EAT);
    s.shot('lead', SHOT.BOWL, 0); yield 1.6; yield* narr(s, '他面前也有一碗。');
    for (; k !== 1;) { k = -1; s.offer(lead(s), '', [['喝', lift], ['握著']], i => { if (i || !lift) k = i; }); yield s.until(() => k >= 0, 30); if (k < 0) k = 1; s.offer(lead(s), '', null); if (k) break; lift = true; s.shot('lead', SHOT.BOWL, 2); yield 2.6; yield* narr(s, '他拿到嘴邊，又放下來。'); s.shot('lead', SHOT.BOWL, 0); }
    s.shot('lead', SHOT.BOWL, 1); yield 1.6; yield* narr(s, '他沒有推過去。'); yield 0.8; s.shot('lead'); s.face('medic', 'shield'); yield 0.6;
    let w = -1; s.offer(lead(s), '', [['別喝'], ['……']], i => { w = i; }); yield s.until(() => w >= 0, 20); s.offer(lead(s), '', null); s.pose('shield', P.EAT); s.sfx('lead', 'sip'); yield 1.6; if (w === 0) yield* narr(s, '他張開嘴，沒有發出聲音。'); s.pose('shield', P.SIT); yield* narr(s, '盾衛把碗喝到見底。'); M.gulp = true; yield 1;
    if (mate(s)) yield wm(s, () => M.ate, 14); s.black(null, 1, 1.2); yield 1.5;
    // ---- 那一碗，他端出去 ----
    s.set(null, { cam: null }); s.settle(); s.camera(null); s.light('night'); clear(s); for (const q of ['sweep', 'talk']) s.drop(q); M.out = true; const aft = other(s, 'wash'); if (!mate(s)) at(s, 'recruit', [20.2, 34, -90, P.LIE]);
    s.set('lead', { only: 'lead' }); M.apart = true; at(s, 'medic', [39.4, 33.4, 90, 0]); s.item('medic', ITEM.BOWL); s.mark('lead', 'mound', MARK.MOUND, GRAVE[0], GRAVE[1]); s.mark('lead', 'old', MARK.HOLE, GRAVE2[0], GRAVE2[1]); s.run(creak(s)); s.black('lead', 0, 1.2); yield 1.4;
    let n = 0, flat = false; const POT = [41, 38.2], DO = [['挖', 1.5, MARK.HOLE, 'shovel'], ['挖深一點', 1.6, MARK.DEEP, 'shovel'], ['倒進去', 1.4, MARK.DEEP, 'pour'], ['蓋起來', 1.5, MARK.HOLE, 'shovel'], ['蓋起來', 1.5, MARK.MOUND, 'shovel']];
    s.free('lead', 0); s.task('lead', [['把那碗湯埋起來', 0, '東邊，沒有人走的地方']]); s.set('lead', { goal: () => [[POT[0] * T, POT[1] * T]] });
    s.prop('dig', { x: POT[0], y: POT[1], r: 28, text: () => DO[n] && DO[n][0], show: p => isLead(p) && n < DO.length, use: p => { const q = DO[n]; p.aim = Math.atan2(POT[1] * T - p.y, POT[0] * T - p.x); if (!n) { s.item('medic', 0); s.mark('lead', 'soup', MARK.BOWL, POT[0] + 0.2, POT[1] - 0.95); } s.sfx('lead', q[3], POT[0], POT[1]); s.work(p, q[1], P.KNEEL, () => { s.mark('lead', 'pot', q[2], POT[0], POT[1]); if (!flat) { flat = true; s.run(narr(s, '旁邊那個坑還是空的，雪積了一半。')); } if (n === 2) s.mark('lead', 'soup', MARK.EMPTY, POT[0] + 0.2, POT[1] - 0.95); n++; }); } });
    yield () => n >= DO.length && !lead(s).sy.work; s.drop('dig'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield 0.6; yield* narr(s, '湯早就涼了。'); yield* narr(s, '這一次他埋得很深。'); yield 1; s.black('lead', 1, 1.6); yield 1.8;
    if (!aft.done) yield wm(s, () => aft.done, 30); M.late = true; if (!aft.done) yield wm(s, () => aft.done, 8);
    yield* cut(s, 0.6);
  },

  // ================================================================ 當天，深夜
  *deep(s) {
    open(s, 'deep', 'night', 1, []); stiff(s, 0); chart(s, 4);
    const M = s.mem; Object.assign(M, { tries: 9, cracks: 3, sewn: 4, go: false, bed: false, came: false, away: false, read: false, home: false, drunk: false }); skin(s);
    at(s, 'medic', [35.7, 35.8, -90, P.WRITE]); at(s, 'shield', [23, 36.4, -90, 0]); at(s, 'recruit', [21.6, 35.6, 90, 0]); if (!mate(s)) s.hide('recruit');
    for (const [k, q, x, y, a] of [['g3', 0, 24.6, 34, -90], ['g7', 0, 29.25, 34, -90], ['g6', 0, 26.15, 34, -90], ['g5', 0, 24.55, 41.05, 90], ['g8', 0, 29.05, 41.05, 90], ['veteran', 0, 18.6, 34, -90]]) at(s, k, [x, y, a, P.LIE]);
    s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75); s.mark('lead', 'cart', MARK.CART, 63.7, 14.7); s.door('dorm', true); s.set('lead', { only: 'lead' }); M.apart = true;
    s.hold(); s.black(null, 1, 0, '第一天', '深夜'); yield 2.6; const his = other(s, 'vigil'); s.run(creak(s)); s.shot('lead', SHOT.WRITE, 4, '半匙，別多給。'); s.black('lead', 0, 0.8); yield 1; s.sfx('lead', 'pen'); yield 3.4; s.sfx('lead', 'pen'); yield 1.4; s.shot('lead'); yield 0.5; yield* narr(s, '還是歪的。');
    // ---- 有人來了 ----
    yield wm(s, () => M.go, 45); s.sfx('lead', 'tread', 33, 30.6); yield* narr(s, '外面有腳步聲。很重，走得很慢。');
    const come = s.run((function* () { if (dist(s.body('shield'), 23, 36.4) < 40) { yield* s.walk('shield', 23, 30.6, 52); } yield* s.walk('shield', 34, 31, 52); })()); yield s.until(() => come.done, 18);
    s.door('med', true); s.sfx(null, 'door', 34, 32.6); if (mate(s)) { yield wm(s, () => s.close(mate(s), s.body('shield'), 60), 12); if (mate(s)) { s.hush(mate(s)); s.hold('mate'); s.task('mate'); s.set('mate', { goal: null }); if (!s.close(mate(s), s.body('shield'), 60)) s.put('recruit', 33.2, 31, 90); s.run(s.walk('recruit', 32.9, 33.9, 46)); } }
    s.set('lead', { only: null }); M.apart = false; yield* s.walk('shield', 33.7, 34.5, 46); yield 0.3; s.camera(null, 34.6, 36.6); s.pose('medic', P.SIT); s.face('medic', 'shield'); s.face('shield', 'medic'); s.face('recruit', 'medic'); yield 0.5;
    yield* s.say(W.night0); s.camera(null); M.came = true;
    // ---- 去拿藥 ----
    let got = false, hot = false, spoon = false; s.pose('medic', 0); s.put('medic', 36.4, 36.6, 0); s.free('lead', 0); const hall = p => inside(s, p, 'mess') || inside(s, p, 'kitchen');
    s.door('mess', true); const need = () => s.task('lead', [['拿架子上的藥', got], ['去廚房裝熱水', hot], ['拿回去給他', 0]]); need();
    s.set('lead', { goal: p => (!got ? [[MED.shelf[0] * T, MED.shelf[1] * T]] : (!hot ? (inside(s, p, 'med') ? [[34 * T, 30.6 * T]] : (hall(p) ? [[64 * T, 12.7 * T]] : [[49 * T, 16.4 * T]])) : (hall(p) ? [[45.6 * T, 16.5 * T]] : [[34 * T, 31 * T]]))) });
    s.prop('drug', { x: MED.shelf[0], y: MED.shelf[1], r: 30, text: '拿藥', show: p => isLead(p) && !got, use: p => { p.aim = 0; s.sfx(null, 'clink', 37, 37.6); s.work(p, 0.7, 0, () => { got = true; s.item('medic', ITEM.SALVE); need(); s.run(narr(s, '架子上只剩這一瓶了。')); }); } });
    s.run((function* () { yield () => got && !inside(s, lead(s), 'med') && lead(s).y < 31.8 * T; s.door('med', false); s.sfx(null, 'door', 34, 32.6); s.set('lead', { only: 'lead' }); M.apart = true; M.away = true; })());
    s.run(reader(s)); let near = false;
    s.run((function* () { yield () => s.close(lead(s), { x: 63.7 * T, y: 14.7 * T }, 58); near = true; yield* narr(s, '推車停在牆邊。布洗過了，摺得很整齊。'); })());
    s.prop('kettle', { x: 64, y: 12.7, r: 30, text: '裝熱水', show: p => isLead(p) && got && !hot && !M.busy, use: p => { p.aim = -Math.PI / 2; s.sfx('lead', 'pour', 64, 12); s.work(p, 1.4, P.POUR, () => { M.busy = true; s.run(dose()); }); } });
    // 幾匙：選錯了他自己會停下來
    const dose = function* () { s.hold('lead'); const gone = {}; let k = -1; while (!spoon) { const l = ['半匙', '一匙', '整瓶'].filter(t => !gone[t]); k = -1; s.offer(lead(s), '', l.map(t => [t]), i => { k = i; }); yield () => k >= 0; s.offer(lead(s), '', null); if (l[k] === '半匙') spoon = true; else { gone[l[k]] = 1; yield* narr(s, l[k] === '整瓶' ? '那樣他就不會醒了。' : '睡不著，只給半匙。別多給。'); } } s.sfx('lead', 'clink', 64, 12.7); s.item('medic', ITEM.MUG); yield 0.6; yield* narr(s, '剛剛好半匙。'); hot = true; need(); s.free('lead', 0); M.busy = false; };
    yield () => hot && !M.busy; yield s.until(() => lead(s).y > 28.6 * T && s.close(lead(s), { x: 34 * T, y: 31 * T }, 44), 90); if (!s.close(lead(s), { x: 34 * T, y: 31 * T }, 60)) s.put('medic', 34, 31.2, 90);
    if (!M.read) yield s.until(() => M.read, 8); M.home = true; s.hold(); s.drop('drug'); s.drop('kettle'); s.task('lead'); s.set('lead', { goal: null, only: null }); M.apart = false;
    if (mate(s)) { s.hush(mate(s)); mate(s).sy.doc = null; mate(s).sy.work = null; s.task('mate'); s.ask(mate(s)); } s.door('med', true); s.sfx(null, 'door', 34, 32.6); s.pose('medic', P.CUP); yield* s.walk('medic', 34, 33.9, 46); s.pose('medic', P.CUP); s.face('shield', 'medic'); s.face('recruit', 'medic'); s.face('medic', 'shield'); yield 0.8;
    // ---- 病歷翻在最後一頁 ----
    s.look('medic', 40); s.sfx('lead', 'paper', 35.7, 34.8); s.shot('lead', SHOT.PAGE, 2, TX.last); yield 4.6; yield* narr(s, '病歷翻在最後一頁。'); yield 1; s.shot('lead'); { const q = s.body('shield'), dx = q.x / T - 34, dy = q.y / T - 33.9, d = Math.hypot(dx, dy) || 1; if (d > 1.6) yield* s.walk('medic', 34 + dx * (d - 1.35) / d, 33.9 + dy * (d - 1.35) / d, 46); } s.pose('medic', P.CUP); s.face('medic', 'shield'); s.face('shield', 'medic'); yield 0.4;
    let word = -1, mum = false; while (word !== 0) { word = -1; s.offer(lead(s), '', mum ? [['字很醜吧']] : [['字很醜吧'], ['……']], i => { word = i; }); yield s.until(() => word >= 0, 30); if (word < 0) word = 0; s.offer(lead(s), '', null); if (word) { mum = true; yield 1.2; yield* narr(s, '盾衛在等他說話。'); } }
    yield* s.say(W.night1); s.pose('medic', 0); s.item('medic', 0); s.pose('shield', P.DRINK); s.sfx(null, 'sip', 34, 35); yield 1.9; s.pose('shield', 0); M.drunk = true; yield 1;
    // ---- 他走了 ----
    if (mate(s)) { s.black('mate', 1, 1.4); yield 1.6; if (mate(s)) { s.set('mate', { only: 'mate' }); s.put('recruit', 20.2, 34, -90); s.pose('recruit', P.LIE); } } s.set('lead', { only: 'lead' }); M.apart = true; M.bed = true; if (!mate(s)) s.hide('recruit');
    s.show('shield', 'lead'); yield* s.walk('shield', 34, 33.6, 40); yield* s.walk('shield', 34, 30.8, 40); s.door('med', false); s.sfx('lead', 'door', 34, 32.6); s.run((function* () { for (let q = 0; q < 6; q++) { s.sfx('lead', 'tread', 33 - q * 1.6, 30.6); yield 0.9; } })()); s.hide('shield');
    let shut = false; s.free('lead', 0); s.task('lead', [['把病歷闔上']]); s.set('lead', { goal: () => [[MED.desk[0] * T, MED.desk[1] * T]] }); s.prop('shut', { x: MED.desk[0], y: MED.desk[1], r: 28, text: '闔上', show: p => isLead(p) && !shut, use: () => { shut = true; } });
    yield s.until(() => shut, 60); s.drop('shut'); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); yield* s.slide('medic', 35.7, 36.2, 0.4); s.look('medic', -90); s.shot('lead', SHOT.PAGE, 0, TX.last); yield 2.2; yield* narr(s, '他看完了。什麼都沒有說。'); yield 0.8; s.sfx('lead', 'paper'); s.shot('lead'); s.pose('medic', P.SIT); yield 1; yield* narr(s, '腳步聲往宿舍去了。'); yield 1.4; yield* narr(s, '他坐著聽，聽到沒有聲音為止。'); yield 2; s.black('lead', 1, 2.4); yield 2.8;
    M.late = true; if (!his.done) yield wm(s, () => his.done, 20);
    yield* cut(s, 0.6);
  },

  // ================================================================ 當天，半夜
  *hush(s) {
    open(s, 'hush', 'night', 1, ['med', 'dorm']); stiff(s, 0); chart(s, 4);
    const M = s.mem; Object.assign(M, { cracks: 3, sewn: 4, act: 'sleep', tuck: false }); skin(s);
    for (const b of ABED) at(s, b[0], [b[1], b[2], b[3], P.LIE]); at(s, 'medic', [35.7, 36.2, -90, P.SIT]); at(s, 'shield', [12, 36.3, -90, P.LIE]);
    s.set('lead', { only: 'lead' }); M.apart = true; s.mark('lead', 'mw', MARK.SHUT, 31.2, 32.75);
    s.hold(); s.black(null, 1, 0, '第一天', '半夜'); yield 2.6; other(s, 'doze'); s.run(creak(s)); s.black('lead', 0, 1.2); yield 1.6;
    yield* narr(s, '走廊上沒有聲音了。'); yield 0.8; yield* narr(s, '半匙。不知道夠不夠。'); yield 0.4;
    // ---- 走過去看看 ----
    s.pose('medic', 0); yield* s.slide('medic', 35.2, 36.8, 0.4); s.free('lead', 0); s.task('lead', [['去宿舍看看他']]); let push = false;
    s.set('lead', { goal: p => (inside(s, p, 'med') ? [[34 * T, 31 * T]] : (inside(s, p, 'dorm') ? [[18.6 * T, 38 * T]] : (p.x > 25 * T ? [[23.4 * T, 30.9 * T]] : [[23 * T, 34.2 * T]]))) });
    s.prop('quilt', { x: 20.2, y: 35.3, r: 24, pri: 0, text: '拉好被子', show: p => isLead(p) && !M.tuck, use: p => { M.tuck = true; p.aim = -Math.PI / 2; s.sfx('lead', 'cloth', 20.2, 34.6); s.work(p, 1, P.KNEEL, () => { s.run(narr(s, '新兵把被子踢掉了。睡得很沉。')); }); } });
    s.prop('small', { x: 18.5, y: 38, r: 24, text: '推門', show: p => isLead(p) && !push, use: () => { push = true; } });
    yield s.until(() => push, 150); s.drop('small'); s.drop('quilt'); s.hush(lead(s)); s.hold('lead'); s.task('lead'); s.set('lead', { goal: null }); lead(s).sy.work = null; s.pose('medic', 0); M.act = 'in';
    if (dist(lead(s), 18.5, 38) > 40) s.put('medic', 18.6, 38, 180);
    s.look('medic', 180); s.door('room', true); s.sfx('lead', 'creak', 17.5, 38); yield 0.7; yield* s.walk('medic', 16.2, 38, 40); s.door('room', false); s.sfx('lead', 'door', 17.5, 38); s.light('wake');
    yield* s.walk('medic', FOE[0], FOE[1], 34); s.look('medic', 190); yield 0.6; yield* narr(s, '盾衛躺著，眉頭皺在一起。'); yield 0.8;
    // ---- 他站起來了 ----
    const sh = s.actors.get('shield'), q = sh.p; s.pose('shield', 0); s.sfx('lead', 'cloth', 13, 37); yield* s.slide('shield', 13.25, 37.1, 0.4); s.face('shield', 'medic'); yield 0.5;
    s.world.armed = true; q.bits = IN.ALT; s.sfx('lead', 'clink', 13.25, 37); yield 0.9; yield* s.say(TX.still0, { to: 'lead' }); yield 0.5;
    const o = { mode: 'near', sw: null, next: 0, n: 0, hand: 0, busy: false, dead: false }, p = lead(s), HW = weaponConfig.index.halberd;
    sh.ai = a => {
      const v = lead(s); if (!v || !v.alive) { q.bits = 0; return; }
      const dx = v.x - q.x, dy = v.y - q.y, d = Math.hypot(dx, dy), ang = Math.atan2(dy, dx); a.want = ang;
      if (o.sw) { q.bits = 0; if (!o.sw.hit && s.clock >= o.sw.t0 + 0.22) { o.sw.hit = true; if (d <= REACH + 9) { s.blow(q, v, { dmg: 38, take: 38, w: HW }); if (v.hp <= 1) o.dead = true; else { s.pose('medic', P.HANDS); v.kvx = Math.cos(ang) * 90; v.kvy = Math.sin(ang) * 90; } } } if (s.clock >= o.sw.t0 + 0.7) o.sw = null; return; }
      q.bits = IN.ALT; if (o.mode === 'wait') { s.step(a, null, 0); return; }
      if (o.mode === 'strike' && d <= REACH - 6 && s.clock >= o.next) { o.sw = { t0: s.clock }; o.next = s.clock + 1.7; s.room.events.push(['sw', q.id, HW, o.n % 3, o.n % 3 === 2 ? 1 : 0]); o.n++; s.step(a, null, 0); return; }
      const near = o.mode === 'strike' ? 32 : 36; s.step(a, d > near ? ang : null, o.mode === 'strike' ? 42 : 27);
    };
    // 只能往後退：能走的方向每一刻照盾衛在哪裡決定
    const back = s.run((function* () { let m = 0; for (;;) { const v = lead(s); if (!v) return; const d = Math.hypot(v.x - q.x, v.y - q.y) || 1, ux = (v.x - q.x) / d, uy = (v.y - q.y) / d, on = (b, k) => k > (m & b ? 0.2 : 0.32); m = o.busy ? 0 : (on(IN.RIGHT, ux) ? IN.RIGHT : 0) | (on(IN.LEFT, -ux) ? IN.LEFT : 0) | (on(IN.DOWN, uy) ? IN.DOWN : 0) | (on(IN.UP, -uy) ? IN.UP : 0); v.sy.moves = m; v.sy.face = { x: q.x, y: q.y }; yield 0.03; } })());
    // 按了攻擊：手抬起來，又放下
    const raise = function* () { o.busy = true; o.hand++; const was = o.mode; if (o.hand === 1) o.mode = 'wait'; s.sfx('lead', 'skin'); if (o.hand === 1) s.shot('lead', SHOT.HAND); s.emit('lead', 'act', p.id, ACT.FALTER, o.hand === 1 ? 3.4 : 1.5); yield o.hand === 1 ? 3.4 : 1.5; s.shot('lead'); o.busy = false; if (o.hand === 1) { o.mode = was; s.task('lead', [['往後退']]); } };
    s.free('lead', IN.FIRE); s.set('lead', { moves: 0, onFire: () => { if (!o.busy && !o.dead) s.run(raise()); } }); s.face('medic', 'shield'); s.task('lead', [['往後退'], ['左鍵攻擊', 0, '{fire}']]);
    yield s.until(() => o.hand > 0 && !o.busy, 11); yield s.until(() => !o.busy, 4); yield 0.9; yield s.until(() => !o.busy, 4);
    o.mode = 'wait'; yield* s.say(TX.still1, { to: 'lead' }); o.mode = 'strike'; o.next = s.clock + 0.5;
    const again = s.run((function* () { for (;;) { yield 4.4; s.bubble('medic', TX.still1.text, 2.6, 'lead'); s.sfx('lead', 'voice', p.x / T, p.y / T); } })());
    yield s.until(() => o.dead, 40);
    // ---- 安靜下來 ----
    s.stop(again); s.stop(back); sh.ai = null; q.bits = 0; M.act = 'still'; s.closing = true;
    if (lead(s)) { s.set('lead', { moves: null, onFire: null, allow: 0, hush: true, shot: null }); s.hush(p); s.task('lead'); s.hold('lead'); }
    const bx = Math.max(11.9 * T, Math.min(15.8 * T, p.x)), by = Math.max(36.8 * T, Math.min(40 * T, p.y)), ba = Math.atan2(p.y - q.y, p.x - q.x);
    if (lead(s)) s.downed(p); s.lay('lead', 'medic', bx, by, ba); s.camera('lead', bx / T, by / T);
    if (Math.hypot(q.x - bx, q.y - by) < 21) s.run(s.slide('shield', (bx - Math.cos(ba) * 23) / T, (by - Math.sin(ba) * 23) / T, 0.5));
    const his = other(s, 'wake', bx, by, ba);
    yield 3; s.set('lead', { skin: null }); s.panel('lead', '軍醫', 1, undefined, undefined, '已死亡'); yield 6; s.black('lead', 1, 2); yield 2.6;
    s.world.armed = false; s.put('shield', (bx - Math.cos(ba) * 10) / T, (by - Math.sin(ba) * 10) / T); s.face('shield', bx / T, by / T); s.pose('shield', P.KNEEL); M.act = 'after';
    const all = [s.run(coda(s, 'lead')), s.run((function* () { yield () => his.done; yield* coda(s, 'mate'); })())];
    yield () => all.every(h => h.done); yield () => false;
  }
};
// 收尾：兩位各演各的，照自己的「結尾過場」設定（p.ending）；誰先演完、先離開都不影響另一位
const PAGES = [TX.chart, TOES, TX.gone, TX.over, '半匙，別多給。'];
function* coda(s, role) {
  const p = s.person(role); if (!p) return; s.set(role, { panel: null, skin: null, bodies: [], cam: null, note: '', hush: false, black: [1, 0, '', ''] });
  yield 1.2; s.sfx(role, 'mutter'); yield 0.9; s.sfx(role, 'clink'); yield 0.8; yield* s.say(TX.still2, { to: role, wait: role, bare: true }); s.sfx(role, 'clink'); yield 1.6; s.set(role, { hush: true }); yield 1.4;
  if (p.ending === 'mild') {
    s.set(role, { hush: false }); for (let i = 0; i < PAGES.length; i++) { s.shot(role, SHOT.LEDGER, i, PAGES[i], i ? PAGES[i - 1] : ''); if (i) s.sfx(role, 'paper'); else { s.black(role, 0, 1.4); yield 1.2; } yield i === PAGES.length - 1 ? 5.4 : 3.6; }
  } else if (role === 'lead') { s.shot(role, SHOT.ROOM, 1, 3, 4); s.black(role, 0, 1.6); yield 12; s.shot(role, SHOT.FADE, 3, 4); yield 17; }
  else { s.shot(role, SHOT.ROOM, 0); s.black(role, 0, 1.6); yield 14.5; }      // 鏡子裡有什麼，只有先來的那一位知道
  s.black(role, 1, 1.8); yield 2.2; s.set(role, { shot: null, hush: true, end: ['done', '《字很醜》完', ''] });
}
const ORDER = ['dawn', 'eaves', 'clinic', 'copy', 'rounds', 'book', 'door', 'fever', 'slip', 'ward', 'eve', 'roll', 'broth', 'deep', 'hush'];
function* main(s) { for (let i = Math.max(0, ORDER.indexOf(s.at)); i < ORDER.length; i++) yield* SCENES[ORDER[i]](s); }

module.exports = {
  id: 'scrawl', soft: true, scenes, cast, roles, roleOf, main, HABITS, SPOTS, Q, DAYS, STEPS, TEAR, DOOR, ABED, FOE, PAGES,
  prints: true,                                             // 只有一個人看得到的時候，腳印和影子照樣有
  fixed: [], docIds: Object.keys(DOCS).filter(k => k.indexOf('chart') === 0), docOk: id => !!listOf(id), doc,
  waitAt: [33.4, 31],
  setup(s) {
    s.world.scene = 'wait'; s.world.quiet = []; s.world.stiff = null; s.outs([]);
    const p0 = lead(s), had = p0 ? p0.sy.docs.map(d => listOf(d[0])).find(Boolean) : null, ch = p0 && p0.sy.docs.map(d => /^chart:(\d)$/.exec(d[0])).find(Boolean);
    s.mem = { habits: had ? had.slice() : [], chart: ch ? +ch[1] : 0, worn: ORDER.indexOf(s.at) > 0, cracks: s.at === 'eaves' ? 1 : 0, sewn: ORDER.indexOf(s.at) > 1 ? 1 : 0, prac: [0, 0, 0], face: false, topics: [] };
    s.clearProps(); clear(s); s.fresh();
    s.set(null, { panel: null, kills: null, end: null, tasks: null, down: false, spent: false, breath: null, only: null, skin: null });
    for (const p of s.people()) { const c = cast[roles[p.sy.role]].char; if (p.chr.id !== c) s.turn(roles[p.sy.role], c); p.hp = p.maxHp; if (!p.alive) { p.alive = true; p.respawnAt = 0; } }
  },
  // 第二位中途離開：演員從他站的地方接著演
  takeOver(s, p) {
    const x = p.x / T, y = p.y / T, a = p.aim, pose = p.sy.pose, it = p.sy.item; if (p.sy.role !== 'mate') return;
    p.sy = null; const n = s.actor('recruit', x, y); n.p.aim = n.want = a; s.pose('recruit', pose); s.item('recruit', it);
    if (s.mem.apart || s.world.scene === 'deep' || s.world.scene === 'hush' || s.world.scene === 'door' || s.world.scene === 'slip' && !s.mem.gate || s.world.scene === 'ward' && s.mem.off) s.hide('recruit'); else if (s.world.scene === 'roll') { if (s.mem.list) { at(s, 'recruit', DAY1.recruit); s.item('recruit', 0); } } else if (s.world.scene === 'broth') { at(s, 'recruit', TABLE.recruit); s.pose('recruit', P.EAT); } else if (s.world.scene === 'eve') { s.put('recruit', s.mem.abed ? 27.55 : 27, s.mem.abed ? 41.05 : 38.6, 90); s.pose('recruit', s.mem.abed ? P.LIE : 0); } else if (s.world.scene === 'fever' && s.mem.off) { s.put('recruit', 27.55, 41.05, 90); s.pose('recruit', P.LIE); } else if (s.world.scene === 'eaves' || s.world.scene === 'copy') { s.put('recruit', 27.55, 41.05, 90); s.pose('recruit', P.LIE); }
  },
  nameFor(s, viewer, q) { return q.sy && q !== viewer ? cast[roles[q.sy.role]].name : null; }
};
