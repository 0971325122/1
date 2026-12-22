'use strict';
/*
 * PIXEL ARENA - 劇本的取字腳本（V0.13）
 *
 * 對白和文件要逐字照用，所以不手打：這支腳本從需求原文把要用的句子抓出來，寫成 server/story-winter-text.js。
 * 只抓目前做到的階段用得到的句子，其他的一律不會進到輸出檔。
 *
 * 需求原文和測試的對照表只留在本機的 docs/private/，不進 git，用 local(檔名) 找。
 * 沒有那些資料的電腦照樣能玩（輸出檔有進 git），只是不能重新產生，也不能比對。
 *
 * 用法：
 *   node tools/story-text.js          重新產生 server/story-winter-text.js
 *   node tools/story-text.js --check  只比對：輸出檔和原文不一致就結束碼 1（test/v13-story.js 也會比對）
 * 這台電腦沒有需求原文時，兩種用法都是結束碼 2。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'server', 'story-winter-text.js');

// 本機資料在哪裡：這個資料夾的 docs/private/；git worktree 不會帶著沒進 git 的檔案，所以再找主資料夾的（worktree 的 .git 是一個檔案，寫著主資料夾在哪）
function local(name) {
  const dirs = [ROOT];
  try { const m = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/.exec(fs.readFileSync(path.join(ROOT, '.git'), 'utf8')); if (m) dirs.push(m[1]); } catch (e) { /* 這裡就是主資料夾，或者不是 git */ }
  return dirs.map((d) => path.join(d, 'docs', 'private', name)).find((f) => fs.existsSync(f)) || null;
}
const SRC = local('劇本-長冬-需求原文.md');          // 這台電腦沒有的話是 null

// 說話的人（原文的稱呼 → 程式裡的代號）
const WHO = { 指揮官: 'commander', 老兵: 'veteran', 盾衛: 'shield', 新兵: 'recruit', 廚子: 'cook', 軍醫: 'medic' };

/*
 * 要抓的句子：代號 → [哪一節, 哪一小段（那一節裡以它開頭的一行，之後的縮排行都算它的）, 第幾行（從 0 起）]
 *   say  「某人：……」      → { who, text }
 *   narr 「（……）」        → { text }（括號照留）
 *   page 「……」（引號裡的字） → 字串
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
  ['page', 'carving', '文件', '- 老兵', -1], ['page', 'recordBack', '文件', '- 病歷', -1]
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
function quoted(l) { const a = l.indexOf('「'), b = l.lastIndexOf('」'); if (a < 0 || b <= a) throw new Error('這一行沒有引號：' + l); return l.slice(a + 1, b); }
function clean(s, l) { if (/[[\]]/.test(s)) throw new Error('抓到方括號裡的說明了：' + l); return s; }

function build() {
  const sec = sections(fs.readFileSync(SRC, 'utf8')), out = {};
  for (const [kind, key, s, head, n] of PLAN) {
    if (!sec[s]) throw new Error('原文裡找不到【' + s + '】');
    const l = pick(sec[s], head, n);
    if (kind === 'say') {
      const c = l.indexOf('：'), who = WHO[l.slice(0, c)];
      if (c < 0 || !who) throw new Error('看不出是誰說的：' + l);
      out[key] = { who, text: clean(l.slice(c + 1), l) };
    } else if (kind === 'narr') {
      if (l[0] !== '（' || l[l.length - 1] !== '）') throw new Error('不是括號裡的敘述：' + l);
      out[key] = { text: clean(l, l) };
    } else out[key] = clean(quoted(l), l);
  }
  return out;
}

function render(t) {
  return '\'use strict\';\n// 由 tools/story-text.js 從需求原文取字產生，不要手動修改（要改字請改原文再重新產生）\nmodule.exports = {\n' +
    Object.keys(t).map((k) => '  ' + k + ': ' + (typeof t[k] === 'string' ? JSON.stringify(t[k]) : '{ ' + Object.keys(t[k]).map((f) => f + ': ' + JSON.stringify(t[k][f])).join(', ') + ' }')).join(',\n') + '\n};\n';
}

module.exports = { build, render, local, SRC, OUT, PLAN };

if (require.main === module) {
  if (!SRC) { console.error('這台電腦沒有需求原文（docs/private/），沒辦法產生，也沒辦法比對'); process.exit(2); }
  const s = render(build());
  if (process.argv.includes('--check')) {
    const now = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8').replace(/\r\n/g, '\n') : '';
    if (now !== s) { console.error('server/story-winter-text.js 和原文不一致，請跑 node tools/story-text.js'); process.exit(1); }
    console.log('一致');
  } else { fs.writeFileSync(OUT, s); console.log('已寫入 server/story-winter-text.js（' + Object.keys(build()).length + ' 句）'); }
}
