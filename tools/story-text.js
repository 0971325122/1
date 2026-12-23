'use strict';
/*
 * PIXEL ARENA - 劇本的取字腳本（V0.13）
 *
 * 對白和文件要逐字照用，所以不手打：這支腳本從需求原文把要用的句子抓出來，寫成兩個檔案：
 *   server/story-winter-text.js      一個人、兩個人都用得到的
 *   server/story-winter-text-two.js  兩個人玩才用得到的（tools/solo-bundle.js 不打包）
 * 只抓演出用得到的句子，其他的一律不會進到輸出檔。
 *
 * 需求原文和測試的對照表只留在本機的 docs/private/，不進 git，用 local(檔名) 找。
 * 沒有那些資料的電腦照樣能玩（輸出檔有進 git），只是不能重新產生，也不能比對。
 *
 * 用法：
 *   node tools/story-text.js          重新產生那兩個檔案
 *   node tools/story-text.js --check  只比對：輸出檔和原文不一致就結束碼 1（test/v13-story.js 也會比對）
 * 這台電腦沒有需求原文時，兩種用法都是結束碼 2。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');

// 本機資料在哪裡：這個資料夾的 docs/private/；git worktree 不會帶著沒進 git 的檔案，所以再找主資料夾的（worktree 的 .git 是一個檔案，寫著主資料夾在哪）
function local(name) {
  const dirs = [ROOT];
  try { const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/.exec(fs.readFileSync(path.join(ROOT, '.git'), 'utf8')); if (m) dirs.push(m[1]); } catch (e) { /* 這裡就是主資料夾，或者不是 git */ }
  return dirs.map((d) => path.join(d, 'docs', 'private', name)).find((f) => fs.existsSync(f)) || null;
}
const SRC = local('劇本-長冬-需求原文.md');          // 這台電腦沒有的話是 null

// 說話的人（原文的稱呼 → 程式裡的代號）
const WHO = { 指揮官: 'commander', 老兵: 'veteran', 盾衛: 'shield', 新兵: 'recruit', 廚子: 'cook', 軍醫: 'medic', 哨兵: 'sentry' };

/*
 * 要抓的句子：代號 → [哪一節, 哪一小段（那一節裡以它開頭的一行，之後的縮排行都算它的）, 第幾行（從 0 起；-1 = 標題那一行）, 第幾個引號]
 *   say  「某人：……」      → { who, text }
 *   narr 「（……）」        → { text }（括號照留）
 *   page 「……」（引號裡的字） → 字串；一行有好幾個引號的時候，最後那個數字說要第幾個（從 0 起，不寫 = 第一個）
 */
const PLAN = [
  ['say', 'morning0', '第一天', '早晨，廣場', 0], ['say', 'morning1', '第一天', '早晨，廣場', 1],
  ['say', 'patrol0', '第一天', '巡牆', 0], ['say', 'patrol1', '第一天', '巡牆', 1], ['say', 'patrol2', '第一天', '巡牆', 2], ['say', 'patrol3', '第一天', '巡牆', 3],
  ['narr', 'supper0', '第一天', '晚飯', 0], ['say', 'supper1', '第一天', '晚飯', 1], ['say', 'supper2', '第一天', '晚飯', 2], ['narr', 'supper3', '第一天', '晚飯', 3],
  ['say', 'night0', '第一天', '深夜，醫務室', 0],
  ['page', 'record0', '第一天', '深夜，醫務室', 2], ['page', 'record1', '第一天', '深夜，醫務室', 3], ['page', 'record2', '第一天', '深夜，醫務室', 4], ['page', 'record3', '第一天', '深夜，醫務室', 5],
  ['say', 'night1', '第一天', '深夜，醫務室', 6],
  ['page', 'ledger', '文件', '- 廚子', -1], ['page', 'ledgerNote', '文件', '- 夾在', -1],
  ['page', 'letterA', '文件', '- 未寄出', 0],
  ['page', 'carving', '文件', '- 老兵', -1], ['page', 'recordBack', '文件', '- 病歷', -1],

  ['say', 'mess0', '第二天', '早晨，食堂', 0], ['say', 'mess1', '第二天', '早晨，食堂', 1], ['say', 'mess2', '第二天', '早晨，食堂', 2], ['say', 'mess3', '第二天', '早晨，食堂', 3],
  ['narr', 'mess4', '第二天', '早晨，食堂', 4], ['say', 'mess5', '第二天', '早晨，食堂', 5], ['say', 'mess6', '第二天', '早晨，食堂', 6],
  ['say', 'door0', '第二天', '上午，指揮官室', 0], ['say', 'door1', '第二天', '上午，指揮官室', 1], ['say', 'door2', '第二天', '上午，指揮官室', 2], ['page', 'doorTask', '第二天', '上午，指揮官室', 3],
  ['say', 'wall0', '第二天', '下午，西牆', 0], ['say', 'wall1', '第二天', '下午，西牆', 1], ['say', 'wall2', '第二天', '下午，西牆', 2],
  ['page', 'duskTask', '第二天', '入夜', -1],
  ['page', 'burnt', '文件', '- 燒剩的信', -1], ['page', 'letterB', '文件', '- 未寄出', 1],
  ['page', 'legend', '文件', '- 冰心', 0], ['page', 'legendNote', '文件', '- 冰心', 1],

  ['say', 'roll0', '第三天', '清晨，廣場點名', 0], ['say', 'roll1', '第三天', '清晨，廣場點名', 1], ['say', 'roll2', '第三天', '清晨，廣場點名', 2], ['say', 'roll3', '第三天', '清晨，廣場點名', 3], ['say', 'roll4', '第三天', '清晨，廣場點名', 4],
  ['page', 'knockTask', '第三天', '上午', -1],
  ['say', 'knock0', '第三天', '上午', 0], ['narr', 'knock1', '第三天', '上午', 1], ['say', 'knock2', '第三天', '上午', 2], ['say', 'knock3', '第三天', '上午', 3], ['page', 'knock4', '第三天', '上午', 4],
  ['page', 'gateTask', '第三天', '傍晚', -1], ['say', 'gate0', '第三天', '傍晚', 1],
  ['say', 'after0', '第三天', '戰鬥結束', 0],
  ['page', 'journal', '文件', '- 指揮官日誌', -1, 0], ['page', 'journalLast', '文件', '- 指揮官日誌', -1, 1],

  ['page', 'choice0', '結局', '【結局】', -1, 0], ['page', 'choice1', '結局', '【結局】', -1, 1],
  ['say', 'urge0', '結局', '- 選擇結局時', 0], ['say', 'urge1', '結局', '- 選擇結局時', 1], ['say', 'urge2', '結局', '- 選擇結局時', 2], ['say', 'urge3', '結局', '- 選擇結局時', 3],
  ['page', 'sure', '結局', '- 選「看看四周」', -1, 1],
  ['page', 'firstWords', '結局', '- 食堂空無一人', -1, 1], ['page', 'epilogue', '結局', '- 黑底白字', -1, 0]
];
const PLAN_TWO = [
  ['say', 'in0', '雙人', '- 第三天', 0], ['say', 'in1', '雙人', '- 第三天', 1], ['say', 'in2', '雙人', '- 第三天', 2]
];
const FILES = [
  { out: path.join(ROOT, 'server', 'story-winter-text.js'), plan: PLAN },
  { out: path.join(ROOT, 'server', 'story-winter-text-two.js'), plan: PLAN_TWO }
];

function sections(src) {
  const out = {};
  let cur = null;
  for (const line of src.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^【([^】]+)】/.exec(line);
    if (m) { cur = m[1]; out[cur] = [line]; } else if (/^━+$/.test(line)) cur = null; else if (cur) out[cur].push(line);
  }
  return out;
}
// 小段的標題行（at = -1）或它下面第 n 行
function pick(sec, head, n) {
  const i = sec.findIndex((l) => l.startsWith(head));
  if (i < 0) throw new Error('原文裡找不到「' + head + '」');
  const l = n < 0 ? sec[i] : sec[i + 1 + n];
  if (l === undefined) throw new Error('「' + head + '」下面沒有第 ' + n + ' 行');
  return l.trim();
}
// 一行裡第 n 個引號裡的字（引號裡面還有引號的話算外面那一層）
function quoted(l, n) {
  let deep = 0, from = 0, k = 0;
  for (let i = 0; i < l.length; i++) {
    if (l[i] === '「') { if (!deep++) from = i + 1; } else if (l[i] === '」' && deep && !--deep && k++ === (n || 0)) return l.slice(from, i);
  }
  throw new Error('這一行沒有第 ' + (n || 0) + ' 個引號：' + l);
}
function clean(s, l) { if (/[[\]]/.test(s)) throw new Error('抓到方括號裡的說明了：' + l); return s; }

function build(plan) {
  const sec = sections(fs.readFileSync(SRC, 'utf8')), out = {};
  for (const [kind, key, s, head, n, q] of plan || PLAN) {
    if (!sec[s]) throw new Error('原文裡找不到【' + s + '】');
    const l = pick(sec[s], head, n).replace(/^\[[^\]]+\]\s*/, '');      // 句子前面給製作端看的記號不要
    if (kind === 'say') {
      const m = /^([^：（]+)(?:（[^）]*）)?：(.+)$/.exec(l), who = m && WHO[m[1]];
      if (!who) throw new Error('看不出是誰說的：' + l);
      out[key] = { who, text: clean(m[2], l) };
    } else if (kind === 'narr') {
      if (l[0] !== '（' || l[l.length - 1] !== '）') throw new Error('不是括號裡的敘述：' + l);
      out[key] = { text: clean(l, l) };
    } else out[key] = clean(quoted(l, q), l);
  }
  return out;
}

function render(t) {
  return '\'use strict\';\n// 由 tools/story-text.js 從需求原文取字產生，不要手動修改（要改字請改原文再重新產生）\nmodule.exports = {\n' +
    Object.keys(t).map((k) => '  ' + k + ': ' + (typeof t[k] === 'string' ? JSON.stringify(t[k]) : '{ ' + Object.keys(t[k]).map((f) => f + ': ' + JSON.stringify(t[k][f])).join(', ') + ' }')).join(',\n') + '\n};\n';
}

module.exports = { build, render, local, SRC, FILES };

if (require.main === module) {
  if (!SRC) { console.error('這台電腦沒有需求原文（docs/private/），沒辦法產生，也沒辦法比對'); process.exit(2); }
  for (const f of FILES) {
    const t = build(f.plan), s = render(t), name = path.relative(ROOT, f.out).split(path.sep).join('/');
    if (process.argv.includes('--check')) {
      const now = fs.existsSync(f.out) ? fs.readFileSync(f.out, 'utf8').replace(/\r\n/g, '\n') : '';
      if (now !== s) { console.error(name + ' 和原文不一致，請跑 node tools/story-text.js'); process.exit(1); }
      console.log(name + ' 一致');
    } else { fs.writeFileSync(f.out, s); console.log('已寫入 ' + name + '（' + Object.keys(t).length + ' 句）'); }
  }
}
