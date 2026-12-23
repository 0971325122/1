'use strict';
/*
 * PIXEL ARENA V0.13 - 劇本《長冬》的演出（引擎在 server/story.js，地圖在 shared/pass.js）
 *
 * 對白、文件的字都在 server/story-winter-text.js：由 tools/story-text.js 從需求原文取出來，不要在這裡重打。
 * 這個檔案裡寫死的句子只有白天的閒聊、路過聽到的話、任務紙條和按鍵提示。
 * 座標一律是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）。
 *
 * 這個檔案是共用的小工具和第一天到醒來；之後每天一個檔案：server/story-winter-day2.js ～ story-winter-day5.js（每天都會用到的在 story-winter-common.js），最後一場在 story-winter-end.js。
 * 兩個人玩的時候，後進來的那一位自己的那幾段在 server/story-winter-two.js。
 * 要多一場：在 shared/story.js 的 scenes 加一筆、在 SCENES 加一個同名的 generator、在 ORDER 加上去，照順序就會接著演。
 */
const fs = require('fs');
const path = require('path');
const CFG = require('../shared/config.js');
const { POSE: P, ACT, MARK, get: scriptOf } = require('../shared/story.js');
const TX = require('./story-winter-text.js');

const T = CFG.TILE, IN = CFG.IN;
const scenes = scriptOf('winter').scenes.map(s => s.id);

// ------------------------------------------------------------------ 角色
const cast = {
  shield: { name: '盾衛', char: 'st_shield' },
  recruit: { name: '新兵', char: 'st_recruit' },
  commander: { name: '指揮官', char: 'st_commander' },
  veteran: { name: '老兵', char: 'st_veteran' },
  cook: { name: '廚子', char: 'st_cook' },
  medic: { name: '軍醫', char: 'st_medic' },
  g1: { name: '守軍', char: 'st_guard1' }, g2: { name: '守軍', char: 'st_guard2' }, g3: { name: '守軍', char: 'st_guard3' }, g4: { name: '守軍', char: 'st_guard2' },
  g5: { name: '守軍', char: 'st_guard1' }, g6: { name: '守軍', char: 'st_guard3' }, g7: { name: '守軍', char: 'st_guard2' }, g8: { name: '守軍', char: 'st_guard1' },
  foe: { name: '敵人', char: 'st_foe' },
  sentry: { name: '哨兵', char: 'st_sentry', only: 'lead' }
};
// 翻牆進來的、從門裡衝出來的：一大群輪著用（三種樣子）；倒下之後過一會兒就不見
const MOBS = [];
for (let i = 0; i < 24; i++) { const k = 'mob' + i; MOBS.push(k); cast[k] = { name: '敵人', char: 'st_raider' + (i % 3 + 1), only: 'lead', melt: true }; }
// 同一個人在先來的那一位眼裡站在別的地方時，用另外一位演員
for (const k of ['commander', 'veteran', 'recruit', 'cook', 'medic', 'g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8']) cast['by:' + k] = { name: cast[k].name, char: cast[k].char, only: 'lead' };
// 從山下來的隊伍（兩種樣子）
for (let i = 0; i < 7; i++) cast['relief' + i] = { name: '援軍', char: 'st_relief' + (i % 2 + 1) };
const roles = { lead: 'shield', mate: 'recruit' };         // 先進來的人演誰、後進來的人演誰
const roleOf = { shield: 'lead', recruit: 'mate' };
const GUARDS = ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'g8'];
const CREW = ['commander', 'veteran', 'recruit', 'cook', 'medic'].concat(GUARDS);

// ------------------------------------------------------------------ 文件：[代號, 標題, 樣式, [頁…]]；一頁是一句字，或 [樣式, 字, 底下手寫的, 頁角的小字, 被劃掉的那幾個字, 最上面一行的日期]
const TWO = path.join(__dirname, 'story-winter-text-two.js'), two0 = fs.existsSync(TWO) ? require('./story-winter-text-two.js') : null;      // 單機版沒有打包
const DESK = [[[TX.desk0], TX.desk0c], [[TX.desk1, TX.desk2], TX.desk1c], [[TX.desk3, TX.desk4], TX.desk3c], [[TX.desk5, TX.desk6, TX.desk7, TX.desk8, TX.desk9], TX.desk5c]].map(q => ['journal', q[0].join('\n'), '', q[1]]);
const REPORT = [9, 16, 24, 31].map(n => ['report', TX['report' + n], '', '', '', TX['report' + n + 'd']]);      // 每一頁最上面有日期
const DOCS = {
  ledger: ['ledger', '廚房的帳本', 'ledger', [TX.ledger]],
  'ledger:2': ['ledger:2', '廚房的帳本', 'ledger', [TX.ledger, TX.ledgerNew]],
  slip: ['slip', '帳本裡夾的紙條', 'slip', [TX.ledgerNote]],
  carving: ['carving', '西牆上的刻字', 'carving', [TX.carving]],
  records: ['records', '病歷', 'record', [TX.record0, TX.record1, TX.record2, TX.record3, ['back', TX.recordBack]]],
  letter: ['letter', '沒寄出的信', 'letter', [TX.letterA]],
  'letter:2': ['letter:2', '沒寄出的信', 'letter', [TX.letterB]],
  burnt: ['burnt', '燒剩的信', 'burnt', [TX.burnt]],
  legend: ['legend', '舊冊子', 'booklet', [['booklet', TX.legend, TX.legendNote]]],
  desk: ['desk', '指揮官的日誌', 'journal', DESK],
  'desk:9': ['desk:9', '指揮官的日誌', 'report', REPORT.slice(0, 1)],
  'desk:16': ['desk:16', '指揮官的日誌', 'report', REPORT.slice(0, 2)],
  'desk:24': ['desk:24', '指揮官的日誌', 'report', REPORT.slice(0, 3)],
  'desk:31': ['desk:31', '指揮官的日誌', 'report', REPORT],
  'desk:own': ['desk:own', '指揮官的日誌', 'journal', DESK.concat(two0 ? [two0.realNote] : [])],
  roster: ['roster', '輪值表', 'duty', [TX.roster]],
  'roster:2': ['roster:2', '輪值表', 'duty', [['duty', TX.roster, '', '', '盾衛']]],
  'roster:3': ['roster:3', '輪值表', 'duty', [TX.rosterC]],
  'roster:4': ['roster:4', '輪值表', 'duty', [TX.rosterD]],
  meds: ['meds', '用藥紀錄', 'meds', [1, 9, 17].map(n => ['meds', TX.meds, '', n + '-' + (n + 7)])],      // 一頁八天，每天同一句
  diary: ['diary', '新兵的日誌', 'letter', [TX.diary]],
  slip4: ['slip4', '門縫下的紙條', 'slip', [TX.slip4]],
  roomnote: ['roomnote', '門上的紙條', 'slip', [TX.roomNote]]
};
const FIXED = ['letter'];                                 // 撿起來之後就不再換的；其他的再翻一次會換成當時的樣子

// ------------------------------------------------------------------ 站位
const LINEUP = {
  commander: [34, 16.4, 90],
  g1: [30.4, 18.2, -90], recruit: [31.6, 18.2, -90], shield: [32.8, 18.2, -90], veteran: [34, 18.2, -90], cook: [35.2, 18.2, -90], medic: [36.4, 18.2, -90], g2: [37.6, 18.2, -90],
  g3: [31, 19.5, -90], g4: [32.2, 19.5, -90], g5: [33.4, 19.5, -90], g6: [34.6, 19.5, -90], g7: [35.8, 19.5, -90], g8: [37, 19.5, -90]
};
// 白天各自在做的事：[x, y, 方向, 姿勢, 走過去的速度]
const DAY = {
  commander: [15.5, 14.1, -90, 0], veteran: [31.4, 21.4, 0, P.SIT], cook: [63.4, 12.65, -90, P.STIR], medic: [33.6, 30.9, -90, 0],
  recruit: [35.2, 10.4, 0, P.SHOVEL],
  g1: [36.6, 21.4, 180, P.WARM], g2: [28.9, 28.1, -90, P.HIT], g3: [15.6, 24.55, -90, P.HIT], g4: [5, 17, 180, 0], g5: [33.4, 8.7, 90, 0], g6: [25.4, 14.35, -90, 0],
  g7: [62.7, 19.4, 0, 0], g8: [29.25, 34.2, -90, P.LIE]
};
const PILES = 6, STOVES = [['hearth', '食堂', 54, 12.5], ['range', '廚房', 64, 12.7], ['stove', '宿舍', 24, 38.6]];
const SEATS = {
  g1: [53.4, 17.73, -90, P.EAT], recruit: [54.9, 17.73, -90, P.SIT], shield: [56.4, 17.73, -90, P.SIT],
  g2: [53.4, 16.1, 90, P.EAT], medic: [54.9, 16.1, 90, P.SIT], veteran: [56.4, 16.1, 90, P.EAT],
  commander: [54, 13.35, 90, P.EAT], g3: [52.4, 14.98, -90, P.EAT], g4: [55.6, 14.98, -90, P.EAT],
  g5: [52.4, 18.85, 90, P.EAT], g6: [54, 18.85, 90, P.EAT], g7: [53.2, 20.48, -90, P.EAT], g8: [55.4, 20.48, -90, P.EAT],
  cook: [58, 16.9, 180, P.CUP]
};

// ------------------------------------------------------------------ 閒聊（白天找他們說話；第一次照順序說完，之後只說最後一句）
const TALK = {
  commander: ['路上的雪先清乾淨，別讓人摔著。', '這張地圖我看了一個早上，眼睛都花了。', '去忙吧。'],
  veteran: ['柴在廣場西南角，一次抱一捆就好，別逞強。', '忙完來西牆找我，今天輪我們兩個巡。', '慢慢來，雪又不會跑。'],
  recruit: ['我昨天才鏟過這裡，今天又滿了。', '你的盾借我擋一下風好不好？……開玩笑的。', '我再鏟一下就好。'],
  cook: ['別擋著火。', '柴放那邊就好。爐子一滅，晚上誰都別想吃熱的。', '去去去，還沒好。'],
  medic: ['裡面剛灑過藥水，味道重，晚點再來。', '手伸出來我看看。……沒凍傷，去忙吧。', '手套記得戴。'],
  g1: ['手指頭都沒感覺了。', '借我再烤五分鐘就好，別跟指揮官說。'],
  g2: ['這批柴太濕，劈半天才劈開一塊。', '你力氣大，幫我搬幾趟進去？'],
  g3: ['指揮官說每天要練兩百下。', '我算到一百多就忘了，只好重來。'],
  g4: ['今天霧大，什麼都看不到。', '不過那邊一年到頭都這樣。'],
  g5: ['門閂凍住了，敲也敲不動。', '反正這門我來之後就沒開過。'],
  g6: ['輪值表又改了。', '我看看……今天晚上不是我，太好了。'],
  g7: ['搬到第三趟，腰快斷了。', '這袋比昨天輕，是我力氣變大了嗎？'],
  g8: ['……我剛下夜班，讓我睡。']
};
// 路過聽到的：[[誰, 說什麼], …] 一組一組輪流
const MURMUR = [
  [['g1', '昨天那把牌，你還欠我。'], ['veteran', '記著，記著。']],
  [['g3', '……六十七、六十八。']],
  [['cook', '誰又把勺子拿走了？']],
  [['g5', '好冷。']],
  [['g2', '嘿！'], ['g2', '……再來。']],
  [['g6', '這字誰寫的，看不懂。']],
  [['veteran', '這種天，膝蓋比鐘還準。'], ['g1', '又要下大了？'], ['veteran', '還要下。']],
  [['g7', '讓一讓，讓一讓。']],
  [['g4', '（哈欠）']],
  [['recruit', '呼……再一點。']]
];

// ------------------------------------------------------------------ 小工具
function at(s, key, t) {
  if (!s.body(key)) s.actor(key);
  s.put(key, t[0], t[1], t[2]); s.pose(key, t[3] || 0);
}
function place(s, table) { for (const k of Object.keys(table)) at(s, k, table[k]); }
function clear(s, keep) { for (const k of s.actors.keys()) if (!keep || keep.indexOf(k) < 0) s.hide(k); }
// 只有列出來的門開著；食堂門後堆的東西（block）平常沒有，shut 裡寫了才有
function doors(s, open, shut) { for (const d of s.map.doors) s.door(d.id, d.id === 'block' ? !(shut && shut.indexOf('block') >= 0) : open.indexOf(d.id) >= 0); }
// 演員走到定位，到了就擺好姿勢
function* goTo(s, key, t, wait) {
  if (wait) yield wait;
  yield* s.walk(key, t[0], t[1], t[4]);
  const a = s.actors.get(key); if (!a) return;
  s.put(key, t[0], t[1]); s.look(key, t[2]); s.pose(key, t[3] || 0);
}
// 演員帶路：走在前面，後面的人沒跟上就停下來等
function* guide(s, key, who, x, y, speed) {
  const a = s.go(key, x, y, speed); if (!a) return;
  while (a.path) {
    const far = !s.close(s.body(who), a.p, 92);
    a.hold = far ? s.clock + 0.2 : 0;
    if (far && s.body(who)) a.want = Math.atan2(s.body(who).y - a.p.y, s.body(who).x - a.p.x);
    yield 0.1;
  }
}
function lead(s) { return s.person('lead'); }
function mate(s) { return s.person('mate'); }
function eachOf(s, fn) { return s.people().every(fn); }
function noDoc(s) { return eachOf(s, p => !p.sy.doc || (!!mate(s) && s.clock > p.sy.docAt + 60)); }      // 兩個人玩的時候，其中一位翻開之後就離開座位的話，不讓另一位一直等
// (x, y) 旁邊 d px 站得下人的地方：先找方向 a 的反方向，不行再往兩邊找（像素座標；找不到回傳 null）
function beside(s, x, y, a, d) {
  return [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, 3.14].map(t => [x - Math.cos(a + t) * d, y - Math.sin(a + t) * d]).find(q => !s.map.circleBlocked(q[0], q[1], 5)) || null;
}
// 換場：收掉每個人手上的事，畫面變暗之後才擺下一場
function* cut(s, sec) {
  s.black(null, 1, sec || 0.9); s.hold();
  yield (sec || 0.9) + 0.25;
  s.settle(); s.fresh();
}

function panels(s) { s.panel('lead', '盾衛', 1); s.panel('mate', '新兵', 1); }
// 一天比一天：第三天起有些人沒有影子、他的腳印越來越大、呼吸越來越重；前一夜熄掉的燈重新算
function mood(s, day) {
  Object.assign(s.world, { thin: day >= 3, feet: [0, 0, 1, 2, 3, 4][day] || 0 }); s.outs([]);
  s.set('lead', { breath: [0, 0, 1, 2, 3, 4][day] || null }); s.set('mate', { breath: null });
}
// 白天的門：醫務室關著、馬廄被雪堵住，其餘都開著
const DAY_DOORS = ['cmd', 'mess', 'store', 'dorm', 'room'];
function dayDoors(s) {
  const open = DAY_DOORS.slice();
  for (let i = 0; i < PILES; i++) if (s.mem.piles && s.mem.piles[i]) open.push('pile' + i);
  doors(s, open);
}
function allSwept(s) { s.mem.piles = []; for (let i = 0; i < PILES; i++) s.mem.piles.push(1); }

// day = 第幾天：帳本、日誌、輪值表每天不一樣
function readables(s, day) {
  s.prop('ledger', { x: 61.45, y: 14.95, r: 26, text: '翻帳本', use: p => s.read(p, day >= 3 ? 'ledger:2' : 'ledger', q => s.read(q, 'slip')) });
  s.prop('carving', { x: 4.3, y: 29, r: 24, text: '看牆上的字', use: p => s.read(p, 'carving') });
  s.prop('roster', { x: 25.4, y: 14.1, r: 24, text: '看輪值表', use: p => s.peek(p, day === 1 ? 'roster' : 'roster:' + Math.min(4, day)) });
  if (day === 1) {
    s.prop('journal', { x: 15.5, y: 13.75, r: 28, text: '翻日誌', use: p => s.read(p, 'desk') });
    s.prop('cot', { x: 20.05, y: 39.9, r: 20, text: '哨兵的床', show: () => !s.mem.cot, use: p => { s.mem.cot = 1; p.aim = Math.PI / 2; s.sfx(null, 'cloth', 20.05, 40.6); s.work(p, 0.8, P.KNEEL, () => s.mark(null, 'cot', MARK.COT, 20.05, 41.05)); } });
  }
}
function talkers(s) {
  s.mem.said = s.mem.said || {};
  for (const k of Object.keys(TALK)) {
    s.prop('talk:' + k, {
      at: k, r: 26, pri: 0, text: '說話',
      show: p => { const a = s.actors.get(k); return !!a && a.p !== p && a.p.alive && !a.talk && (!p.sy.chat || p.sy.chat.done) && !s.mem.quiet; },
      use: p => {
        const id = k + ':' + p.id, L = TALK[k], again = s.mem.said[id];
        s.mem.said[id] = 1;
        s.chat(p, k, again ? L.slice(-1) : L);
      }
    });
  }
}
function* murmurs(s) {
  let i = 0;
  for (;;) {
    yield 5.5 + (i * 7 % 5) * 0.9;
    const g = MURMUR[i++ % MURMUR.length];
    for (const [k, t] of g) {
      const a = s.actors.get(k);
      if (!a || !a.p.alive || a.talk) break;
      s.bubble(k, t, 2.6); yield 2.1;
    }
  }
}
// 牆上的哨、儲藏室搬東西的人：來回走
function* beat(s, key, x, y0, y1) {
  for (;;) {
    yield* s.walk(key, x, y1, 26); s.look(key, 180); yield 3.4;
    yield* s.walk(key, x, y0, 26); s.look(key, 180); yield 3.4;
  }
}
function* haul(s, key) {
  for (;;) {
    s.look(key, 180); yield 1.6; s.pose(key, P.CARRY);
    yield* s.walk(key, 62.6, 14.6, 34); s.look(key, 180); yield 0.5; s.pose(key, 0); yield 1.4;
    yield* s.walk(key, 62.7, 19.4, 42);
  }
}
// 只有一個人玩的時候：新兵自己也會鏟掉幾堆
function* helper(s) {
  const mine = [0, 1];
  for (const i of mine) {
    yield 15;
    if (mate(s) || s.mem.piles[i]) continue;
    const d = s.map.door('pile' + i), x = (d.x + d.w / 2) / T, y = (d.y + d.h + 7) / T;
    s.pose('recruit', 0);
    yield* s.walk('recruit', x, y, 50); s.look('recruit', -90); s.pose('recruit', P.SHOVEL);
    yield 3.2;
    if (!s.mem.piles[i]) sweep(s, i);
    yield 0.6; s.pose('recruit', 0);
  }
  yield* goTo(s, 'recruit', DAY.recruit, 1);
}

// ------------------------------------------------------------------ 白天的雜事
function sweep(s, i) {
  if (s.mem.piles[i]) return;
  s.mem.piles[i] = 1; s.door('pile' + i, true);
  const d = s.map.door('pile' + i);
  s.emit(null, 'puff', d.x + d.w / 2, d.y + d.h / 2); s.sfx(null, 'snow', (d.x + d.w / 2) / T, (d.y + d.h / 2) / T);
  chores(s);
}
function chores(s) {
  const n = s.mem.piles.reduce((a, b) => a + (b ? 1 : 0), 0), left = STOVES.filter(w => !s.mem.wood[w[0]]);
  s.mem.swept = n; s.mem.fed = STOVES.length - left.length;
  s.task(null, [
    ['把路上的雪鏟開', n >= PILES, n >= PILES ? '' : n + '／' + PILES],
    ['搬柴進去', !left.length, left.length ? '還差' + left.map(w => w[1]).join('、') : '']
  ]);
}
// 畫面邊緣的小箭頭：離自己最近的一堆雪；搬著柴 = 還沒添柴的爐子，沒有 = 柴堆
function choreGoals(s, p) {
  const out = [], near = (list) => { let b = null, bd = Infinity; for (const q of list) { const d = Math.hypot(q[0] - p.x, q[1] - p.y); if (d < bd) { bd = d; b = q; } } if (b) out.push(b); };
  const left = STOVES.filter(w => !s.mem.wood[w[0]]);
  if (p.sy.carry) { near(left.map(w => [w[2] * T, w[3] * T])); return out; }
  near(s.mem.piles.map((v, i) => (v ? null : s.map.door('pile' + i))).filter(Boolean).map(d => [d.x + d.w / 2, d.y + d.h / 2]));
  if (left.length) out.push([25.9 * T, 26.9 * T]);
  return out;
}

const SCENES = {
  // ================================================================ 早晨，廣場
  *morning(s) {
    s.scene('morning', 1, 'dawn'); s.fresh();
    dayDoors(s); panels(s); s.task(null); s.hold();
    place(s, LINEUP);
    s.camera(null, 34, 18);
    s.black(null, 1, 0, '長冬', '第一天');
    yield 3;
    s.sfx(null, 'bell', 34, 14.9);
    s.black(null, 0, 1.8);
    yield 2.4;
    yield* s.say(TX.morning0);
    s.look('commander', 78);
    s.face('g1', 'veteran'); s.face('recruit', 'veteran'); s.face('cook', 'veteran');
    yield* s.say(TX.morning1);
    s.bubble('g4', '哈哈。', 1.6); yield 0.5; s.bubble('g7', '噗。', 1.4);
    yield 1.1;
    s.camera(null);
  },

  // ================================================================ 白天：鏟雪、搬柴、閒聊
  *chores(s) {
    const cold = s.world.scene !== 'morning';
    s.scene('chores', 1, 'day'); s.fresh();
    s.mem.piles = [0, 0, 0, 0, 0, 0]; s.mem.wood = {};
    dayDoors(s); panels(s);
    if (cold) { place(s, LINEUP); s.black(null, 0, 1); }
    let i = 0;
    for (const k of CREW) { if (k === 'recruit' && mate(s)) continue; s.run(goTo(s, k, DAY[k], 0.2 + (i++ * 5 % 7) * 0.22)); }
    const extra = [s.run((function* () { yield 14; yield* beat(s, 'g4', 5, 17, 31); })()), s.run((function* () { yield 14; yield* haul(s, 'g7'); })()), s.run(murmurs(s))];
    if (!mate(s)) extra.push(s.run(helper(s)));
    chores(s); talkers(s); readables(s, 1);
    s.set(null, { goal: p => choreGoals(s, p) });
    s.free(null, 0);
    for (let n = 0; n < PILES; n++) {
      const d = s.map.door('pile' + n);
      s.prop('pile' + n, {
        x: (d.x + d.w / 2) / T, y: (d.y + d.h / 2) / T, r: 27, text: '鏟雪',
        show: p => !s.mem.piles[n] && !p.sy.carry,
        use: p => { p.aim = Math.atan2(d.y + d.h / 2 - p.y, d.x + d.w / 2 - p.x); s.sfx(null, 'shovel', p.x / T, p.y / T); s.work(p, 1.15, P.SHOVEL, () => sweep(s, n)); }
      });
    }
    const left = () => STOVES.filter(w => !s.mem.wood[w[0]]).length;
    s.prop('wood', {
      x: 25.9, y: 26.9, r: 36, text: '搬柴',
      show: p => !p.sy.carry && left() > s.people().filter(q => q.sy.carry).length,
      use: p => { s.sfx(null, 'wood', 25.9, 26.9); s.work(p, 0.45, P.KNEEL, () => { p.sy.carry = 'wood'; p.sy.pose = P.CARRY; }); }
    });
    for (const [id, , x, y] of STOVES) {
      s.prop('feed:' + id, {
        x, y, r: 30, text: '添柴', show: p => !!p.sy.carry && !s.mem.wood[id],
        use: p => {
          p.sy.carry = null; p.sy.pose = 0; s.mem.wood[id] = 1; s.sfx(null, 'wood', x, y);
          s.work(p, 0.7, P.KNEEL, () => { p.sy.pose = 0; s.sfx(null, 'flare', x, y); s.emit(null, 'flare', x * T, (y - 1) * T); });
          chores(s);
        }
      });
    }
    yield () => s.mem.swept >= PILES && s.mem.fed >= STOVES.length;
    yield 1.2;
    for (const h of extra.slice(1)) s.stop(h);
    yield () => noDoc(s);
  },

  // ================================================================ 巡牆
  *patrol(s) {
    const cold = s.world.scene !== 'chores';
    s.scene('patrol', 1, 'dusk');
    for (let n = 0; n < PILES; n++) s.drop('pile' + n);
    s.drop('wood'); for (const w of STOVES) s.drop('feed:' + w[0]);
    if (cold) {
      s.fresh(); allSwept(s); dayDoors(s); panels(s);
      place(s, DAY); s.put('shield', 12.5, 20, 180); if (mate(s)) s.put('recruit', 13.4, 20.8, 180);
      talkers(s); readables(s, 1);
      s.free(null, 0); s.black(null, 0, 1.4);
      s.run(beat(s, 'g4', 5, 17, 31));
    }
    s.mem.piles = s.mem.piles || [];
    s.drop('talk:veteran');
    const top = [5.1, 14.4], walk = s.run((function* () { if (cold) { s.put('veteran', top[0], top[1], 180); } else yield* goTo(s, 'veteran', [top[0], top[1], 180, 0, 62], 0.4); })());
    if (!cold) s.bubble('veteran', '走，上牆去。', 2.4);
    s.task(null, [['去西牆找老兵']]);
    s.set(null, { goal: () => { const q = s.body('veteran'); return walk.done && q ? [[q.id]] : [[top[0] * T, top[1] * T]]; } });
    let told = '';
    yield () => {
      const q = s.body('veteran'), here = p => walk.done && !!p && s.close(p, q, 54), ok = here(lead(s));
      const t = !ok && here(mate(s)) ? '等盾衛過來' : '';      // 第二個人先到：紙條上寫在等誰
      if (t !== told) { told = t; s.task('mate', [['去西牆找老兵', 0, t]]); }
      return ok;
    };
    s.hush(lead(s));
    s.task(null, [['陪老兵巡完西牆']]);
    s.face('veteran', 'shield'); yield 0.5;
    yield* guide(s, 'veteran', 'shield', 5.1, 19.6, 34);
    s.look('veteran', 180); yield 0.7;
    yield* s.say(TX.patrol0);
    s.face('veteran', 'shield');
    yield* s.say(TX.patrol1);
    s.look('veteran', 180);
    yield* s.say(TX.patrol2, { gap: 0.9 });
    yield* guide(s, 'veteran', 'shield', 5.1, 25.4, 34);
    s.face('veteran', 'shield');
    yield* s.say(TX.patrol3);
    yield* guide(s, 'veteran', 'shield', 5.1, 33.4, 40);
    s.set(null, { goal: null });
    yield () => noDoc(s);
    yield 0.4;
  },

  // ================================================================ 晚飯
  *supper(s) {
    yield* cut(s, 1);
    s.scene('supper', 1, 'evening');
    allSwept(s); dayDoors(s); panels(s); s.task(null); s.clearProps();
    place(s, SEATS);
    s.camera(null, 54.6, 16.3);
    yield 0.4;
    s.black(null, 0, 1.4);
    yield 1.6;
    const puzzled = s.run((function* () {
      for (;;) { s.face('recruit', 53.6, 16.6); yield 0.75; s.face('recruit', 56.6, 16.6); yield 0.75; s.face('recruit', 54.9, 15.6); yield 0.6; }
    })());
    yield* s.say(TX.supper0);
    s.stop(puzzled);
    s.face('recruit', 'cook');
    yield* s.say(TX.supper1);
    s.face('cook', 'recruit');
    yield* s.say(TX.supper2);
    // 盛湯、添柴邊演邊講
    s.face('recruit', 54.9, 15.6);
    s.run((function* () {
      yield* s.walk('cook', 57.75, 17.35, 40); s.face('cook', 'shield'); s.pose('cook', P.POUR); s.sfx(null, 'pour', 56.4, 17.2);
      yield 2.2; s.pose('cook', P.CUP); s.look('cook', 180);
    })());
    const stoke = s.run((function* () {
      yield 1.5; s.pose('veteran', P.SIT); yield 0.8; s.pose('veteran', 0);
      yield* s.walk('veteran', 58.2, 15.5, 44); yield* s.walk('veteran', 57.6, 12.6, 44); s.look('veteran', -90); s.pose('veteran', P.KNEEL); s.sfx(null, 'wood', 57.6, 12); yield 0.8;
      s.pose('veteran', 0); yield* s.walk('veteran', 55, 12.5, 40); s.look('veteran', -90); s.pose('veteran', P.KNEEL); yield 0.6; s.sfx(null, 'flare', 54, 12); s.emit(null, 'flare', 54 * T, 11.6 * T);
    })());
    yield* s.say(TX.supper3, { time: 6.4 });
    yield s.until(() => stoke.done, 9);
    // 每個人把自己那碗喝完
    const drink = p => { s.ask(p, null); s.sfx(p, 'sip'); s.work(p, 2.3, P.EAT, q => { q.sy.pose = P.SIT; q.sy.ate = true; }); };
    for (const p of s.people()) { p.sy.ate = false; s.ask(p, '喝湯', drink); }
    if (!mate(s)) s.pose('recruit', P.EAT);
    yield s.until(() => eachOf(s, p => p.sy.ate), 45);
    for (const p of s.people()) if (!p.sy.ate && !p.sy.work) drink(p);
    yield () => eachOf(s, p => p.sy.ate);
    yield 1;
  },

  // ================================================================ 深夜，醫務室
  *night(s) {
    yield* cut(s, 1.1);
    s.scene('night', 1, 'night');
    clear(s, ['medic']); doors(s, ['med']); panels(s); s.task(null); s.clearProps();
    at(s, 'medic', [35.7, 35.8, -90, P.WRITE]);
    s.put('shield', 33.7, 34.5, 40); if (mate(s)) s.put('recruit', 32.9, 33.9, 45);
    s.camera(null, 34.6, 36.6);
    yield 0.6;
    s.black(null, 0, 1.6);
    yield 1.9;
    s.pose('medic', P.SIT); s.face('medic', 'shield'); s.face('shield', 'medic'); s.face('recruit', 'medic');
    yield 0.5;
    yield* s.say(TX.night0);
    s.camera(null);
    s.free(null, 0);
    s.task(null, [['等軍醫回來']]);
    const out = s.run((function* () {
      yield* goTo(s, 'medic', [36.4, 36.6, -90, 0, 44]); yield* s.walk('medic', 34, 33.6, 44); yield* s.walk('medic', 34, 31, 44);
      s.hide('medic'); s.door('med', false); s.sfx(null, 'door', 34, 32.6);
    })());
    s.mem.seen = {};
    const open = (id, x, y, r, text, doc) => s.prop(id, { x, y, r, text, use: p => { s.mem.seen[id] = (s.mem.seen[id] || 0); s.read(p, doc, () => { s.mem.seen[id] = s.clock; }); } });
    open('desk', 35.7, 34.7, 30, '翻看', 'records');
    open('drawer', 31.75, 35.2, 26, '打開抽屜', 'letter');
    yield () => out.done;
    // 病歷看完再等一會兒（抽屜也看了就不多等）；一直不看就等久一點
    const t0 = s.clock;
    yield () => { const a = s.mem.seen.desk, b = s.mem.seen.drawer; return noDoc(s) && ((a && s.clock > a + (b ? 1.6 : 15)) || s.clock > t0 + 80); };
    s.clearProps(); s.task(null);
    s.door('med', true); s.sfx(null, 'door', 34, 32.6);
    s.actor('medic', 34, 31.2, 90); s.pose('medic', P.CUP);
    s.hold();
    const L = lead(s), q = { x: L ? L.x / T : 34, y: L ? L.y / T : 36 };
    yield* s.walk('medic', 34, 33.9, 46); s.pose('medic', P.CUP);
    if (L && !s.close(L, s.body('medic'), 26)) { const d = Math.hypot(q.x - 34, q.y - 33.9), k = Math.max(0, d - 1.35) / d; yield* s.walk('medic', 34 + (q.x - 34) * k, 33.9 + (q.y - 33.9) * k, 46); s.pose('medic', P.CUP); }
    s.face('medic', 'shield'); s.face('shield', 'medic'); s.face('recruit', 'medic');
    yield 0.5;
    yield* s.say(TX.night1);
    const drink = p => { s.ask(p, null); s.sfx(p, 'sip'); s.pose('medic', 0); s.work(p, 1.9, P.DRINK, z => { z.sy.pose = 0; z.sy.ate = true; }); };
    for (const p of s.people()) p.sy.ate = p.sy.role !== 'lead';
    if (lead(s)) s.ask(lead(s), '喝藥', drink);
    yield s.until(() => eachOf(s, p => p.sy.ate), 40);
    for (const p of s.people()) if (!p.sy.ate && !p.sy.work) drink(p);
    yield () => eachOf(s, p => p.sy.ate);
    yield 0.6;
  },

  // ================================================================ 醒來，宿舍的小間
  *wake(s) {
    yield* cut(s, 1.8);
    s.scene('wake', 1, 'wake', true);
    s.clearProps(); clear(s); doors(s, []); s.task(null);
    if (!lead(s).sy.panel) panels(s);
    s.mem.day = 1; mood(s, 1);
    s.mem.quiet = true; s.mem.act = 'sleep';
    at(s, 'shield', [12, 36.3, -90, P.LIE]);
    const foe = s.actor('foe', 14.7, 37.3, 190);
    foe.foe = true; foe.p.maxHp = foe.p.hp = s.charOf('foe').stats.hp;
    const pair = mate(s) ? two : null;
    if (pair) pair.asleep(s);
    s.camera('lead', 13.6, 38);
    yield 2.2;
    s.black('lead', 0, 2.6);
    yield 2.6;
    s.face('shield', 'foe');
    at(s, 'shield', [13.25, 37.1, 5, 0]); s.camera('lead');
    s.sfx('lead', 'cloth', 13, 37);
    yield 0.6;
    const say = s.run((function* () { for (;;) { s.emit('lead', 'glyph', foe.p.id, [2, 4], 2.6); s.sfx('lead', 'voice', foe.p.x / T, foe.p.y / T); yield 4.4; } })());
    foe.flee = { from: 'shield', r: 58, speed: 40 };
    // 一步一步照著做
    let held = 0;
    s.free('lead', IN.ALT);
    s.task('lead', [['舉盾', 0, '{alt}']]);
    yield () => { const p = lead(s); held = p && p.blocking ? held + CFG.DT : 0; return held > 0.5; };
    s.task('lead', [['舉盾', 1], ['靠近他']]);
    yield 0.8;                                             // 本來就站在旁邊的時候，這一條也要看得到
    yield () => s.close(lead(s), foe.p, 34);
    s.mem.act = 'fight';
    s.free('lead', IN.ALT | IN.FIRE);
    s.task('lead', [['舉盾', 1], ['靠近他', 1], ['左鍵攻擊', 0, '{fire}']]);
    let down = false;
    foe.onHurt = () => { s.pose('foe', P.HANDS); };
    foe.onDown = () => { down = true; };
    yield () => down;
    s.stop(say);
    // ---- 安靜下來 ----
    s.mem.act = 'still';
    s.set('lead', { hush: true, allow: 0 }); s.task('lead'); s.hold('lead');
    const bx = Math.max(11.9 * T, Math.min(15.8 * T, foe.p.x)), by = Math.max(36.8 * T, Math.min(40 * T, foe.p.y));      // 倒下的地方不要疊到牆上
    const ba = Math.atan2(foe.p.y - lead(s).y, foe.p.x - lead(s).x);      // 往後倒
    s.lay('lead', 'foe', bx, by, ba);
    // 在牆角倒下的時候兩個人會疊在一起：站著的往後退一步，把位置讓出來
    const back = Math.hypot(lead(s).x - bx, lead(s).y - by) < 21 ? beside(s, bx, by, ba, 22) : null;
    if (back) { s.face('shield', bx / T, by / T); s.run(s.slide('shield', back[0] / T, back[1] / T, 0.5)); }
    const other = pair && mate(s) ? s.run(pair.door(s, bx, by, ba)) : { done: true };
    yield 1.7;
    s.black('lead', 1, 0.5); yield 0.8;
    s.set('lead', { bodies: [] }); s.light('hearth', 'lead'); s.panel('lead', '', 1, '1');
    become(s, 1);
    at(s, 'by:medic', [16.1, 38, 180, P.CUP]);
    if (dist(lead(s), 16.1, 38) < 30) s.put('shield', 13.6, 38.2, 0);
    s.black('lead', 0, 1.8); yield 1.9;
    s.face('shield', 'by:medic'); yield 0.8;
    yield* s.say(TX.calm0, { by: 'by:medic', wait: 'lead', gap: 0.9 });
    // ---- 自己走回去躺下 ----
    if (dist(lead(s), 13.1, 37) > 12) yield* s.walk('shield', 13.1, 37, 38);
    at(s, 'shield', [12, 36.3, -90, P.LIE]); s.camera('lead', 13.6, 38);
    yield 1.6;
    s.black('lead', 1, 2.2); yield 2.5;
    s.hide('by:medic'); s.set('lead', { light: null });
    // 蹲在腳那一邊
    const spot = beside(s, bx, by, ba, 10) || [bx, by];
    s.put('shield', spot[0] / T, spot[1] / T); s.face('shield', bx / T, by / T); s.pose('shield', P.KNEEL);
    s.mem.act = 'after';
    yield 3;
    if (lead(s).ending !== 'mild') s.run((function* () { s.set('lead', { hush: false }); for (;;) { const p = lead(s); if (!p) return; s.sfx(p, 'chew', p.x / T + 19, p.y / T); yield 1.05 + Math.random() * 0.75; } })());      // 一直到下一場的字卡出現才停
    become(s, 2);
    yield 6;
    yield () => other.done;
  }
};

// ------------------------------------------------------------------ 第二天以後用的小工具
// 搭話：table[誰] = [先來的找他說話時…]；後來的找他們說話時，照 story-winter-two.js 的 talk[第幾天]。沒寫的就不能搭話
function chatter(s, table, day) {
  const other = (two && two.talk[day]) || {}, words = (k, p) => (p.sy.role === 'lead' ? table : other)[k];
  s.mem.said = s.mem.said || {};
  for (const k of new Set(Object.keys(table).concat(Object.keys(other)))) {
    s.prop('talk:' + k, {
      at: k, r: 28, pri: 0, text: '說話',
      show: p => { const a = s.actors.get(k); return !!words(k, p) && !!a && a.p.alive && !a.talk && s.visible(p, a.p) && (!p.sy.chat || p.sy.chat.done) && !s.mem.quiet; },
      use: p => {
        const id = k + ':' + p.sy.role + ':' + s.world.scene, L = words(k, p), again = s.mem.said[id];
        s.mem.said[id] = 1;
        s.chat(p, k, again ? L.slice(-1) : L);
      }
    });
  }
}
// 先來的那一位換成現在的樣子，直接設到吃了幾個（從選單接著玩的時候也用）
function become(s, ate) {
  const p = lead(s); if (!p) return;
  if (p.chr.id !== 'wendigo') s.turn('shield', 'wendigo');
  s.guise('shield', 'lead', s.mem.shown ? null : 'st_shield');
  s.feed('shield', ate); p.regen = null; p.hp = p.maxHp;
}
function dist(p, x, y) { return p ? Math.hypot(p.x - x * T, p.y - y * T) : Infinity; }
const isLead = p => p.sy.role === 'lead', isMate = p => p.sy.role === 'mate';
// 在不在某一間（shared/pass.js 的 zone）、頭上是哪一間的屋頂（食堂和廚房是通的，算同一間；在外面 = ''）
function inside(s, p, id) { const z = s.map.zones.find(q => q.id === id); return !!p && !!z && p.x >= z.x && p.x < z.x + z.w && p.y >= z.y && p.y < z.y + z.h; }
function roofOf(s, p) { const z = s.map.zones.find(q => q.roof && inside(s, p, q.id)); return z ? (z.id === 'kitchen' ? 'mess' : z.id) : ''; }
// 有沒有哪一位正看著他：換位置、收掉之前先問
function seen(s, q) { const r = roofOf(s, q); return s.people().some(p => p !== q && s.visible(p, q) && s.close(p, q, 310) && !(p.sy.black && p.sy.black[0] >= 1) && (!r || roofOf(s, p) === r)); }
// 演出要站到 (x, y)（格），另一位剛好擋在那裡：請他往旁邊讓一步
function aside(s, x, y) {
  const m = mate(s); if (!m || !s.close(m, { x: x * T, y: y * T }, 17)) return;
  const q = beside(s, x * T, y * T, Math.atan2(y * T - m.y, x * T - m.x), 24);
  if (q) s.run(s.slide('recruit', q[0] / T, q[1] / T, 0.3));
}
// 還站著嗎；給一串代號 = 還有幾個站著
function up(s, k) { if (Array.isArray(k)) return k.reduce((n, q) => n + (up(s, q) ? 1 : 0), 0); const a = s.actors.get(k); return !!a && a.p.alive; }
// 收掉一位演員：有人看著就讓他自己走到 (x, y)，走到了、或沒有人看著了才收
function* quit(s, key, x, y) {
  if (!up(s, key)) return;
  const a = s.stand(key);
  if (seen(s, a.p) && !roofOf(s, a.p)) { s.pose(key, 0); s.item(key, 0); s.go(key, x, y, 60); yield s.until(() => !a.path || !seen(s, a.p), 25); }
  s.hide(key);
}
// 說出口的話：先來的那位，加上在旁邊、手上沒事的人（座標是格，d 是像素）
function near(s, x, y, d) { return s.people().filter(p => isLead(p) || (dist(p, x, y) < d && !p.sy.line && !p.sy.doc && !p.sy.work && !(p.sy.chat && !p.sy.chat.done))); }
// 敲門：身體往前一頓，n 下
function* knock(s, key, x, y, n) {
  for (let i = 0; i < n; i++) { const p = s.body(key); if (!p) return; s.emit(null, 'act', p.id, ACT.KNOCK, 0.42); yield 0.2; s.sfx(null, 'knock', x, y); yield 0.32; }
}
// 第二天起翻得到的東西
function papers(s, day) {
  readables(s, day);
  {
    // 指揮官室門外多了一張小桌：兩個人翻開看到的不一樣。身上那一份也跟著換
    s.mark(null, 'stand', MARK.STAND, 20.2, 18.45);
    for (const p of s.people()) s.swap(p, isLead(p) ? 'desk:' + s.mem.day : 'desk:own');
    s.prop('journal', { x: 20.2, y: 18.9, r: 22, text: '翻日誌', use: p => s.read(p, isLead(p) ? 'desk:' + s.mem.day : 'desk:own') });
  }
  if (day === 2) { s.mark(null, 'note', MARK.NOTE, 24.6, 32.3); s.prop('note', { x: 24.6, y: 31.7, r: 20, text: '看紙條', use: p => s.read(p, 'roomnote') }); }
  s.prop('ashes', { x: 65.7, y: 12.55, r: 24, text: '翻爐灰', use: p => s.read(p, 'burnt') });
  s.prop('desk', { x: 35.7, y: 34.9, r: 28, text: '翻看', use: p => s.read(p, 'records') });
  s.prop('drawer', { x: 31.75, y: 35.2, r: 26, text: '打開抽屜', use: p => s.read(p, 'letter:2') });
}
// 兩個數字、和跟著它變的等級，直接設成這樣（面板寫到哪裡看 s.mem.shown）。這一次升到第幾級就回傳幾（沒有升 = 0）
function tally(s, k, ate) {
  Object.assign(s.mem, { k, ate });
  if (s.mem.shown) s.panel('lead', '溫迪戈', s.mem.day, '守軍 ' + k, ate); else s.panel('lead', '', s.mem.day, String(k));
  return s.feed('shield', ate);
}
// 升了一級：面板還沒寫的時候，只有另外一位看得到
function grew(s, id, n) { s.emit(s.mem.shown ? null : 'mate', 'grow', id, n); }
// 要記的人倒下：兩個數字各加一，回復一點生命。look = 躺在地上的人在先來的那位眼裡是哪一位演員的樣子
function reap(s, key, look, by) {
  const p = s.body(key), ang = by ? Math.atan2(p.y - by.y, p.x - by.x) : p.aim;
  s.lay('lead', look, p.x, p.y, ang); s.lay('mate', key, p.x, p.y, ang); s.sfx(null, 'drop', p.x / T, p.y / T);
  if (s.mem.list) s.mem.list.push(key);                                                               // 倒下的順序（dress 先填好之前的）
  const wait = Math.max(0, (s.mem.reapAt || 0) + 0.45 - s.clock); s.mem.reapAt = s.clock + wait;      // 一下打倒兩個：數字一個一個跳
  s.run((function* () {
    if (wait) yield wait;
    const L = lead(s), grown = tally(s, s.mem.k + 1, s.mem.ate + 1); if (!L) return;
    s.mend('shield', L.maxHp * 0.35, 1.6);
    if (grown) { yield 0.7; grew(s, L.id, grown); }
  })());
}

const kit = {
  mood, grew,
  at, place, clear, doors, goTo, guide, lead, mate, eachOf, noDoc, beside, cut, readables, papers, chatter, become, dist, isLead, isMate, inside, seen, aside, up, quit, near, knock, tally, reap, two: null,
  GUARDS, CREW, MOBS, SEATS, LINEUP, TALK, MURMUR, PILES, cast
};
// 單機版沒有打包這個檔案（只有一個人，用不到）
Object.assign(kit, require('./story-winter-common.js')(kit));
const two = kit.two = fs.existsSync(path.join(__dirname, 'story-winter-two.js')) ? require('./story-winter-two.js')(kit) : null;
Object.assign(SCENES, require('./story-winter-day2.js')(kit), require('./story-winter-day3.js')(kit), require('./story-winter-day4.js')(kit), require('./story-winter-day5.js')(kit), require('./story-winter-end.js')(kit));

const ORDER = ['morning', 'chores', 'patrol', 'supper', 'night', 'wake', 'day2', 'post', 'horn', 'pot', 'third', 'wall', 'watch', 'late', 'fourth', 'shut', 'listen', 'day3', 'knock', 'gate', 'bowl'];
// 從選單接著玩：直接從那一場開始；白天的雜事接在早晨後面，不單獨列出來
function* main(s) {
  for (let i = Math.max(0, ORDER.indexOf(s.at)); i < ORDER.length; i++) yield* SCENES[ORDER[i]](s);      // 最後一場自己收尾（每個人各演各的）
}

module.exports = {
  id: 'winter', scenes, cast, roles, roleOf, main,
  fixed: FIXED,
  docIds: Object.keys(DOCS), doc: id => DOCS[id] || null,
  waitAt: [32.8, 18.2],
  // 每次從頭（或從某一場）開始之前
  setup(s) {
    s.world.scene = 'wait'; s.mem = {}; s.clearProps(); clear(s); s.fresh(); s.set(null, { panel: null, kills: null, end: null, tasks: null, down: false, spent: false, breath: null }); mood(s, 1);
    for (const p of s.people()) { const c = cast[roles[p.sy.role]].char; if (p.chr.id !== c) s.turn(roles[p.sy.role], c); p.regen = null; p.hp = p.maxHp; if (!p.alive) { p.alive = true; p.respawnAt = 0; } }
  },
  // 第二個人中途離開：演員從他站的地方接著演。收尾的時候兩個人都可能走
  takeOver(s, p) {
    const x = p.x / T, y = p.y / T, a = p.aim, pose = p.sy.pose, first = isLead(p);
    p.sy = null;
    if (first) { if (s.mem.stand) s.mem.stand(x, y, a); return; }
    if (s.mem.act) return;                                  // 醒來之後的那一段不用補人
    if (s.mem.take) { s.mem.take(x, y, a, pose); return; }  // 第二天起：那一場自己決定
    const n = s.actor('recruit', x, y); n.p.aim = n.want = a; s.pose('recruit', s.world.scene === 'supper' ? P.EAT : (s.world.scene === 'chores' ? 0 : pose));
    if (s.world.scene === 'night') s.hide('recruit');
  },
  // 名牌上的稱呼：照他演的是誰
  nameFor(s, viewer, q) { return q.sy && q !== viewer && !(q.sy.looks && q.sy.looks[viewer.sy.role]) ? cast[roles[q.sy.role]].name : null; }
};
