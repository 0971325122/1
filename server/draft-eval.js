'use strict';
/*
 * PIXEL ARENA V0.72 - 進場前的隊伍評估：這個陣容的優點、缺點、建議的打法，用說話那個人的語氣講三句
 *
 *   judge(team, mode)   team = [角色資料…]、mode = shared/modes.js 的模式 → { good, bad, play（戰術 id）, name, say }
 *   speak(id, j)        換成角色 id 的語氣（'' = 系統）→ [三句話]
 *
 * 打法照 playbook 裡的戰術挑：PLANS 是「什麼陣容適合哪一套」和一句短說明（進場前只有 4 秒，playbook 的 how 太長念不完）。
 * 關掉的（off）、這個模式不能用的（playbook 的 boss／horde／mode）不會被推薦；test/v72-draft.js 會檢查每一筆都還在 playbook 裡。
 *
 * ---- 新增一個正式角色要補什麼 ----
 *   VOICE 加一筆 [優點, 缺點, 打法]：(句子) => 整句、(句子) => 整句、(戰術名, 說明) => 整句。沒寫的用中性的。有專屬組合的話 PLANS 加一筆。
 */
const CH = require('../shared/characters.js');
const Roles = require('../shared/roles.js');
const { WEAPONS } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const { PLAYS } = require('./playbook-plays.js');

const BY_ID = {}; for (const p of PLAYS) BY_ID[p.id] = p;
const GUN = {}; for (const w of WEAPONS) GUN[w.id] = w.type === 'gun';
const shooter = (c) => (c.weapons || []).some((w) => GUN[w]);

// [戰術 id, 多適合, 條件 (t) => 對不對, 一句短說明]。t = { has(角色…) 全部都在, any(角色…) 有其中一個, n(定位) 幾個, far 幾個打得遠, size }
const PLANS = [
  ['verdict', 3.2, (t) => t.has('fortuna', 'goliath'), '福爾圖娜先指引，歌利亞再砍'],
  ['cell', 3.2, (t) => t.has('miko', 'goliath'), '結界關住他，歌利亞進去揮劍'],
  ['bath', 3.2, (t) => t.has('lich', 'vampire'), '巫妖把人吸成一團，吸血鬼放血夜'],
  ['twice', 3.1, (t) => t.has('miko', 'fortuna'), '三千大世界放完，修正再放一次'],
  ['finale', 3.1, (t) => t.has('fortuna', 'vampire'), '先指引，吸血鬼再開幕收尾'],
  ['ceiling', 3.1, (t) => t.has('lich', 'marksman'), '漩渦把人吸在魔彈底下'],
  ['courier', 3, (t) => t.has('goliath', 'yulefiend'), '把聖誕魔人丟到他們背後'],
  ['cannon', 3, (t) => t.has('goliath') && t.n('raid') > 0, '歌利亞把突擊丟進他們後排'],
  ['ram', 3, (t) => t.has('dullahan') && t.any('miko', 'yulefiend'), '杜拉罕把人撞進結界或禮物'],
  ['herd', 3, (t) => t.has('skinwalker') && t.any('miko', 'yulefiend', 'goliath'), '皮行者撕皮，把人趕進陷阱'],
  ['tempo', 2.9, (t) => t.has('conductor'), '中板響起，一起打同一個人'],
  ['domino', 2.8, (t) => t.has('lich') && t.size > 2, '巫妖把人串起來，打最好打的'],
  ['lock', 2.7, (t) => t.has('miko'), '結界封住一個人，進去打他'],
  ['wall', 2.7, (t) => t.has('wendigo') && t.far > 0, '躲在溫迪戈的盾後面往前推'],
  ['dark', 2.6, (t) => t.has('yulefiend'), '驚魂夜一開，大家馬上貼上去'],
  ['inside', 2.6, (t) => t.has('skinwalker'), '皮行者先混進去，再從反方向打'],
  ['look', 2.6, (t) => t.has('succubus'), '深淵減速，魅惑過來一起打'],
  ['grind', 2.6, (t) => t.n('tank') > 0 && t.n('control') > 0, '坦克堵窄口，控場把喪屍聚起來'],
  ['shift', 2.6, (t) => t.n('tank') > 1, '兩個耐打的輪流吸引 Boss'],
  ['dig', 2.5, (t) => t.n('tank') > 0 && t.n('raid') > 0, '坦克正面拖住，突擊繞去打後排'],
  ['block', 2.3, (t) => t.n('control') > 0 && t.size > 2, '控場先封退路，其他人正面壓上'],
  ['cross', 2.2, (t) => t.far > 1, '兩個遠程站成直角一起打'],
  ['decoy', 2.1, (t) => t.n('tank') > 0 && t.n('carry') > 0 && t.size > 2, '引開他們的坦克，打他身後的人'],
  ['feast', 1.9, (t) => t.any('wendigo', 'succubus'), '殘血留給還在成長的人收'],
  ['pinch', 1.5, (t) => t.size > 1, '一個人正面拖住，其他人繞兩側'],
  ['swap', 1, () => true, '受傷就退，讓後面的人接上']
];
const fits = (id, mode) => { const p = BY_ID[id]; return !!p && !p.off && !(p.mode && p.mode !== mode.id) && !(mode.boss && !p.boss) && !(mode.horde && !p.horde); };

// 優點、缺點：照順序找第一個說得通的
const GOOD = [
  [(t) => t.n('tank') && t.n('carry') && t.n('control') && t.n('support'), '該有的定位都有'],
  [(t) => t.n('tank') && t.n('support'), '前面有人頂，後面有人保'],
  [(t) => t.n('tank') && t.n('carry') && t.n('control'), '頂得住、控得住、打得死'],
  [(t) => t.n('tank') && t.n('carry'), '有人扛，有人打'],
  [(t) => t.n('control') && t.n('carry'), '控得住，也打得死'],
  [(t) => t.n('chief'), '有人指揮，不會各打各的'],
  [(t) => t.n('tank') > 1, '前排很硬，不怕正面'],
  [(t) => t.n('raid') > 1, '衝得快，抓落單很順手'],
  [(t) => t.far > 1, '打得遠，可以先消耗'],
  [(t) => t.n('tank'), '前面站得住'], [(t) => t.n('carry'), '傷害夠痛'], [(t) => t.n('control'), '抓得住人'], [(t) => t.n('support'), '隊友不容易死'],
  [() => true, '每個人都能自己打']
];
const BAD = [
  [(t) => t.lack('tank'), '沒有坦克，正面站不住'],
  [(t) => t.lack('carry'), '沒有主攻手，收不掉人'],
  [(t) => t.lack('control'), '沒有控場，抓不住跑得快的'],
  [(t) => t.lack('support'), '沒有輔助，受了傷沒人救'],
  [(t) => Roles.LIST.some((m) => t.n(m) > 2), '太多人做同一件事'],
  [(t) => !t.far, '全是近戰，會被放風箏'],
  [() => true, '一走散就會被各個擊破']
];
function judge(team, mode) {
  const ids = new Set(team.map((c) => c.id)), mains = team.map((c) => Roles.of(c, 0, 0).main), need = Roles.need(mains, team.length);
  const t = { size: team.length, far: team.filter(shooter).length, has: (...l) => l.every((i) => ids.has(i)), any: (...l) => l.some((i) => ids.has(i)), n: (m) => mains.filter((x) => x === m).length, lack: (m) => need.indexOf(m) >= 0 };
  let best = null; for (const p of PLANS) if ((!best || p[1] > best[1]) && fits(p[0], mode) && p[2](t)) best = p;
  return { good: GOOD.find((g) => g[0](t))[1], bad: BAD.find((b) => b[0](t))[1], play: best[0], name: LINES.PLAYS[LINES.PLAY[best[0]]].name, say: best[3] };
}

const PLAIN = [(s) => s + '。', (s) => '不過' + s + '。', (n, s) => '先用「' + n + '」：' + s + '。'];
const SYSTEM = [(s) => '優點：' + s + '。', (s) => '缺點：' + s + '。', (n, s) => '建議打法「' + n + '」：' + s + '。'];
const VOICE = {
  vampire: [(s) => s + '，今晚喝得到血。', (s) => '只是' + s + '。', (n, s) => '開胃菜是「' + n + '」：' + s + '。'],
  wendigo: [(s) => s + '。夠了。', (s) => s + '。記著。', (n, s) => '「' + n + '」。' + s + '。'],
  lich: [(s) => '卷軸上寫著：' + s + '。', (s) => '下一行寫著：' + s + '。', (n, s) => '照「' + n + '」那一頁做：' + s + '。'],
  dullahan: [(s) => s + '，可以衝。', (s) => s + '，所以別停下來。', (n, s) => '「' + n + '」：' + s + '。跟上馬蹄聲。'],
  succubus: [(s) => s + '，真乖。', (s) => '可是' + s + '呢。', (n, s) => '陪我玩「' + n + '」：' + s + '。'],
  marksman: [(s) => s + '，射界很好。', (s) => s + '。這是契約的代價。', (n, s) => '「' + n + '」：' + s + '。'],
  skinwalker: [(s) => s + '……很像真的隊伍。', (s) => s + '……會被看穿。', (n, s) => '「' + n + '」……' + s + '。'],
  yulefiend: [(s) => '呵呵，' + s + '。', (s) => '可惜，' + s + '。', (n, s) => '今年的禮物是「' + n + '」：' + s + '。'],
  miko: [(s) => s + '，是吉兆。', (s) => s + '，要當心。', (n, s) => '先行「' + n + '」：' + s + '。'],
  fortuna: [(s) => '金線說，' + s + '。', (s) => '銀線說，' + s + '。', (n, s) => '下一條線是「' + n + '」：' + s + '。'],
  phantom: [(s) => s + '，這齣戲能演。', (s) => s + '，別在台上忘詞。', (n, s) => '第一幕「' + n + '」：' + s + '。'],
  goliath: [(s) => s + '。', (s) => s + '。走慢一點，等我。', (n, s) => '「' + n + '」。' + s + '。'],
  conductor: [(s) => s + '，音準可以。', (s) => s + '，這裡會漏拍。', (n, s) => '第一樂章「' + n + '」：' + s + '。各就各位。'],
  banshee: [(s) => s + '，輓歌先不急。', (s) => s + '，我先替你們哭。', (n, s) => '「' + n + '」：' + s + '。'],
  happyrose: [(s) => s + '，大家都好開心！', (s) => s + '，有一點點難過。', (n, s) => '來玩「' + n + '」：' + s + '。'],
  lindworm: [(s) => s + '。這條路是我們的。', (s) => s + '。', (n, s) => '「' + n + '」。' + s + '。'],
  hound: [(s) => '報告：' + s + '。', (s) => '警告：' + s + '。', (n, s) => '建議執行「' + n + '」：' + s + '。'],
  lunarknight: [(s) => s + '，可以一戰。', (s) => s + '，不要逞強。', (n, s) => '以「' + n + '」迎敵：' + s + '。'],
  imperial: [(s) => s + '，守得住。', (s) => s + '，陣線自己補上。', (n, s) => '傳令「' + n + '」：' + s + '。'],
  ruyi: [(s) => '弦上聽得出，' + s + '。', (s) => '有一個音是空的：' + s + '。', (n, s) => '這一曲是「' + n + '」：' + s + '。'],
  damagecontrol: [(s) => '評估：' + s + '。', (s) => '缺失：' + s + '。', (n, s) => '執行「' + n + '」：' + s + '。請保持冷靜。']
};
function speak(id, j) { const V = id ? VOICE[id] || PLAIN : SYSTEM; return [V[0](j.good), V[1](j.bad), V[2](j.name, j.say)]; }

module.exports = { judge, speak, VOICE, PLANS, fits, BY_ID, CH };
