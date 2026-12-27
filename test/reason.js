'use strict';
/*
 * PIXEL ARENA - 夢魘的推理模式（第 1 批：進入時機、步驟、共通題目、推理板）的測試
 *
 * 場景工具在 test/squad.js（直接在這個行程裡開房間，亂數有種子，每次結果一樣）。
 *   - 進入時機：每一種各擺一個場面，看有沒有停下來想、想的是哪一題。
 *   - 步驟：記錄裡八個步驟都有；2 ~ 4 個假設加一格「我沒想到的情況」；可信度的順序；把握高低怎麼選；1.5 秒內有結論；猜錯馬上改、記下對錯。
 *   - 公平：只算不用（shadow）的時候每一刻的操作和關掉一模一樣；看不到的東西不一樣，推理的記錄也要一模一樣；推理中閃避的反應時間不變。
 *   - 效能：整個房間同一刻只有一名夢魘在算；裝置跟不上的時候少推一步。
 * 勝率、機率準不準的正式數字用 node tools/bots-reason.js（用法在那個檔案開頭）；這裡只看有沒有壞掉。
 *
 *   執行： npm run test:reason（REASON_ONLY=名稱的一部分：只跑那幾項）
 */
const fs = require('fs'), path = require('path');
const H = require('./harness.js'), { squad, match, OX, OY } = require('./squad.js');
const { group, assert, finish, CFG, IN, ROOT } = H, ONLY = process.env.REASON_ONLY ? new RegExp(process.env.REASON_ONLY) : null, test = (name, fn) => (ONLY && !ONLY.test(name) ? Promise.resolve() : H.test(name, fn));
const CH = require('../shared/characters.js'), LINES = require('../shared/lines.js'), Cases = require('../server/mind-cases.js'), Reason = require('../server/mind-reason.js');
const SEC = CFG.TICK_RATE, DT = 1 / SEC, J = JSON.stringify, X = LINES.REASON;
const bare = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const full = (p, k) => { p.hp = p.maxHp * (k || 1); };
// 一個夢魘（A）和一個照劇本走的敵人，空曠的測試地圖、混戰（沒有隊友）
const duel = (seed, bot, foe, dx, script, o) => { const s = {}, w = squad(seed, Object.assign({ mode: 'ffa', map: 't_open35' }, o)), a = w.bot('A', bot, OX, OY, 0), e = w.man('敵', foe, OX + dx, OY, 1, (t, m) => (script && s.w ? script(t, m, s) : [0, Math.PI, 100])); w.start(); return Object.assign(s, { w, a, e, M: a.mind, R: a.mind.rs }); };
// 劇本：一直對著夢魘出手（對準他）
const hit = (t, m, s) => { const a = s.a.p, e = s.e; m.aim = Math.atan2(a.y - e.y, a.x - e.x); return [IN.FIRE, m.aim, Math.max(20, Math.hypot(a.x - e.x, a.y - e.y))]; };
// 把到現在為止想過的都清掉（場面擺好之後才開始算）
const fresh = (s) => { const R = s.R; R.log.length = 0; R.cur = null; R.wait = null; R.hold = {}; R.asked = {}; R.once = {}; R.eye = {}; R.restAt = 0; return s; };
const recs = (R, trig, q) => R.log.filter((c) => (!trig || c.trig === trig) && (!q || c.q === q));
const firstDiff = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return i; return a.length === b.length ? -1 : Math.min(a.length, b.length); };
// 一筆有結論的記錄完不完整
function whole(c) {
  assert(X.Q[c.q] && X.TRIG[c.trig], '題目或起因沒有字：' + c.q + '/' + c.trig); const Hy = X.HYP[c.q];
  for (const q of c.clues) { assert(typeof X.CLUE[q.c] === 'function' || X.CLUE[q.c], '線索沒有字：' + q.c); assert(q.s >= 0 && q.s <= 4 && q.w >= 0 && q.w <= 100 && Array.isArray(q.a), '線索的來源或可信度不對：' + J(q)); const s = X.CLUE[q.c](q.a, () => '某人', () => '某招'); assert(s && !/undefined|NaN|null|\[object/.test(s), '線索的文字壞了：' + q.c + ' ' + s); }
  const real = c.hyps.filter((h) => h.id !== 'other'), other = c.hyps.find((h) => h.id === 'other'); assert(real.length >= 2 && real.length <= 4 && other, '假設要 2 ~ 4 個，另外留一格「我沒想到的情況」：' + c.hyps.map((h) => h.id));
  let s = 0; for (const h of c.hyps) { assert(Hy[h.id], '假設沒有字：' + c.q + '.' + h.id); assert(h.p > 0 && h.p < 1 && h.path.length >= 2, '機率或變化的記錄不對：' + J(h)); s += h.p; } assert(Math.abs(s - 1) < 0.001, '機率加起來不是 1：' + s); assert(other.p >= Reason.OTHER - 0.001, '「我沒想到的情況」少於 ' + Reason.OTHER);
  assert(c.acts.length >= 2, '做法至少兩種'); for (const a of c.acts) assert(X.ACT[a.id] && X.REPLY[a.r] && (c.lite ? a.n === '' : X.NEXT[a.n]) && [a.ev, a.worst, a.top].every(Number.isFinite), '往後推三步不完整：' + J(a));
  assert(c.acts.some((a) => a.id === c.pick) && X.HOW[c.how] && c.conf > 0 && c.conf <= 93 && Hy[c.top], '結論不完整：' + J([c.pick, c.how, c.conf, c.top])); const top = real.reduce((b, h) => (h.p > b.p ? h : b)); assert(top.id === c.top && Math.round(top.p * 100) === c.conf, '把握不是最相信的那個假設的機率');
  assert(c.test && typeof X.TEST[c.test[0]] === 'function' && c.until > c.t, '沒有先說好怎麼驗證：' + J(c.test)); if (c.end) assert(X.END[c.end.how], '結果沒有字');
}

(async () => {
  console.log('PIXEL ARENA 夢魘的推理模式測試（第 1 批）');

  group('文字和結構');
  await test('大腦裡用到的每一個代號在 shared/lines.js 都有字；伺服器的程式裡沒有寫死的文字', async () => {
    const code = bare('server/mind-cases.js'), eng = bare('server/mind-reason.js'), miss = [];
    for (const m of code.matchAll(/clue\(c, '(\w+)'/g)) if (!X.CLUE[m[1]]) miss.push('CLUE.' + m[1]); for (const m of eng.matchAll(/clue\(c, '(\w+)'/g)) if (!X.CLUE[m[1]]) miss.push('CLUE.' + m[1]);
    for (const q in Cases.CASES) { assert(X.Q[q] && X.WHY[q] && X.HYP[q] && LINES.FOR['rsn_' + q], '題目沒有字：' + q); const src = code.slice(code.indexOf('\n  ' + q + ': {')); for (const m of src.slice(0, src.indexOf('\n  },') + 1 || undefined).matchAll(/hypo\(c, '(\w+)'/g)) if (!X.HYP[q][m[1]]) miss.push('HYP.' + q + '.' + m[1]); }
    for (const m of code.matchAll(/R\('(\w+)', (?:mates \? )?'(\w+)'/g)) { if (!X.REPLY[m[1]]) miss.push('REPLY.' + m[1]); if (!X.NEXT[m[2]]) miss.push('NEXT.' + m[2]); }
    for (const m of code.matchAll(/acts: \([^)]*\) => ([^\n]+)/g)) for (const a of m[1].matchAll(/'(\w+)'/g)) if (!X.ACT[a[1]]) miss.push('ACT.' + a[1]);
    for (const m of code.matchAll(/c\.test = ([^;]+);/g)) for (const a of m[1].matchAll(/\['(\w+)'/g)) if (!X.TEST[a[1]]) miss.push('TEST.' + a[1]);
    for (const t of eng.match(/const PRI = \{([^}]+)\}/)[1].matchAll(/(\w+):/g)) if (!X.TRIG[t[1]]) miss.push('TRIG.' + t[1]);
    for (const id of ['stay', 'probe', 'ambush', 'jump']) if (!LINES.PLAN[id]) miss.push('PLAN.' + id);
    assert(!miss.length, '少了：' + [...new Set(miss)].join('、')); assert(Object.keys(Cases.CASES).join() === 'where,kit,intent,trap,who,team,aware' && X.SRC.length === 5, '七個共通題目、五種來源');
    for (const f of ['server/mind-cases.js', 'server/mind-reason.js']) { const c = bare(f); assert(!/['"`][^'"`\n]*[\u4e00-\u9fff]/.test(c), f + ' 裡有寫死的文字'); assert(!/\broom\b|\bplayers\b|\bbyId\.get\b|Math\.random|\bfetch\b|require\('(https?|net|child_process)'\)/.test(c), f + ' 碰了不該碰的東西（房間、亂數、網路）'); }
  });
  await test('線索的可信度：親眼看到 > 聽到聲音 > 隊友回報 > 過去的習慣；越舊越低；「該出現卻沒出現」也算線索', async () => {
    const W = Cases.SRC_W; assert(W[0] > W[1] && W[1] > W[2] && W[2] > W[3] && W[4] > 0, J(W)); const c = { clues: [] };
    for (const s of [0, 1, 2]) { const a = Cases.clue(c, 'last', s, 0, [], null), b = Cases.clue(c, 'last', s, 5, [], null); assert(b.w < a.w && b.w > 0, '舊的沒有比較不可信：' + a.w + ' → ' + b.w); }
    assert(Cases.clue(c, 'habit', 3, 0, [], null).w === Cases.clue(c, 'habit', 3, 30, [], null).w, '習慣不會因為時間變舊'); assert(Cases.clue(c, 'empty', 4, 0, [], null).w === 60, '該出現卻沒出現');
    while (c.clues.length < 9) Cases.clue(c, 'last', 0, 0, [], null); assert(Cases.clue(c, 'last', 0, 0, [], null) === null && c.clues.length === 9, '一題最多 9 條線索');
  });

  group('什麼時候進入');
  await test('平常照快速判斷，關鍵時刻才推理：混戰 6 名夢魘 60 秒，正在推理的時間不到一成', async () => {
    const w = squad(301, { mode: 'ffa', map: 't_open35' }), cs = ['vampire', 'lich', 'wendigo', 'dullahan', 'skinwalker', 'marksman']; cs.forEach((c, i) => w.bot('N' + i, c, 200 + i * 110, 200 + (i % 2) * 220, i)); w.start(); let busy = 0, all = 0, asked = 0;
    w.run(60 * SEC, () => { for (const b of w.bots) if (b.p.alive) { all++; if (b.mind.rs.cur) busy++; } }); for (const b of w.bots) { asked += b.mind.rs.stats.asked; assert(!b.stats.errors, '出錯'); }
    assert(asked > 10 && busy / all < 0.1, `想了 ${asked} 題，${(busy / all * 100).toFixed(1)}% 的時間在推理`); return `想了 ${asked} 題（平均每人 ${(all / SEC / asked).toFixed(0)} 秒一題），${(busy / all * 100).toFixed(1)}% 的時間在推理`;
  });
  await test('線索互相矛盾：他明明殘血卻不跑 → 想「他想做什麼」', async () => {
    const s = duel(302, 'wendigo', 'lich', 90); s.w.tough(s.e, 0.22); s.w.run(5 * SEC, () => { full(s.a.p); return recs(s.R, 'odd', 'intent').some((c) => c.st === 5); });
    const c = recs(s.R, 'odd', 'intent').find((q) => q.st === 5); assert(c, '沒有想：' + J(s.R.log.map((q) => [q.trig, q.q, q.st]))); whole(c); assert(c.clues.some((q) => q.c === 'stays' || q.c === 'low'), '沒有把「殘血卻不跑」當線索：' + c.clues.map((q) => q.c));
  });
  await test('重要的人不見了：交過手的人消失超過 5 秒 → 想「他在哪」；沒交過手的不算', async () => {
    const run = (fight) => { const s = duel(303, 'vampire', 'dullahan', fight ? 60 : 230, fight ? hit : null); let gone = -1; s.w.run(12 * SEC, (i) => { full(s.a.p); full(s.e); if (gone < 0 && (fight ? (s.M.ch.gave[s.e.id] || 0) > 20 && i > 40 : i > 8)) { gone = i; } if (gone >= 0) { s.e.x = 900; s.e.y = 600; } }); return { s, gone }; };
    const a = run(true), c = recs(a.s.R, 'missing', 'where').find((q) => q.st === 5); assert(a.gone >= 0, '沒有打到他'); assert(c, '沒有想：' + J(a.s.R.log.map((q) => [q.trig, q.q, q.st]))); whole(c);
    assert(c.t - a.gone * DT >= Reason.GONE - 0.4, '不到 5 秒就想了：' + (c.t - a.gone * DT).toFixed(1)); assert(c.clues[0].c === 'last' && c.clues[0].s === 0 && c.clues[0].w < 60, '最後看到他是幾秒前的事，可信度要打折：' + J(c.clues[0]));
    assert(recs(a.s.R, 'missing', 'where').length === 1, '同一次不見只想一次'); const b = run(false); assert(!recs(b.s.R, 'missing').length, '沒交過手的人不見也想了');
  });
  await test('要交大招：冷卻長的招好了、他在附近 → 先想他躲不躲得掉（他有位移）或他有沒有防備', async () => {
    const s = duel(304, 'lich', 'dullahan', 150); s.w.tough(s.e, 1); s.w.run(4 * SEC, () => { full(s.a.p); return recs(s.R, 'ult').some((c) => c.st === 5); });
    const c = recs(s.R, 'ult').find((q) => q.st === 5); assert(c && c.q === 'kit' && c.esc === true, '沒有想：' + J(s.R.log.map((q) => [q.trig, q.q, q.st]))); whole(c); assert(Cases.kitOf(s.e.chr).esc.includes(CH.skillByUid(s.e.chr, c.uid)), '想的不是他的位移');
    const t = duel(305, 'lich', 'wendigo', 150); t.w.tough(t.e, 1); t.w.run(4 * SEC, () => { full(t.a.p); return recs(t.R, 'ult').some((c) => c.st === 5); }); const d = recs(t.R, 'ult').find((q) => q.st === 5); assert(d && d.q === 'aware', '他沒有位移的時候要想「他怎麼看我」：' + J(t.R.log.map((q) => [q.trig, q.q])));
  });
  await test('要追進看不到的地方：他從畫面上消失、正要追過去 → 想「是不是陷阱」', async () => {
    const s = duel(306, 'wendigo', 'lich', 120); s.w.tough(s.e, 1); s.w.run(9 * SEC, (i) => { full(s.a.p); if (i > 45) { s.e.x = 900; s.e.y = 600; } return recs(s.R, 'chase', 'trap').some((c) => c.st === 5); });
    const c = recs(s.R, 'chase', 'trap').find((q) => q.st === 5); assert(c, '沒有想：' + J(s.R.log.map((q) => [q.trig, q.q, q.st]))); whole(c); assert(!c.hyps.some((h) => h.id === 'ambush'), '只有一個敵人的時候不會有「有人埋伏」這個假設');
  });
  await test('同樣的方法失敗兩次：同一招對同一個人落空兩次 → 想「他還有什麼招」', async () => {
    const s = duel(307, 'wendigo', 'lich', 200, hit); s.w.tough(s.e, 1); s.a.tick = () => {}; s.w.run(20); const M = s.M, R = s.R, k = s.a.p.chr.allSkills.find((q) => q && q.cooldown >= 5 && Cases.kitOf(s.a.p.chr).key.includes(q)), now = M.look.now; assert(k && M.foes.get(s.e.id), '場面沒擺好');
    M.T = M.foes.get(s.e.id); M.reasonWatch(now); assert(R.eye[s.e.id], '沒有在看他'); R.shots.push({ uid: k.uid, who: s.e.id, t: now - 2, due: now - 1 }, { uid: k.uid, who: s.e.id, t: now - 1, due: now - 0.5 }); M.reasonWatch(now); assert(R.eye[s.e.id].miss === k.uid, '落空兩次沒有記下來');
    const w = M.reasonWhen(now); assert(w && w.trig === 'stuck' && w.q === 'kit' && w.who === s.e.id, J(w));
  });
  await test('本來就沒有腳步聲的角色（女妖、神父）走過去：不會因為沒聲音就懷疑他是假的；硬要想「他是誰」的時候也不拿這個當線索', async () => {
    for (const c of ['banshee', 'priest']) {
      const s = duel(330, 'vampire', c, 130, (t) => [t % 60 < 30 ? IN.DOWN : IN.UP, 0, 60]), id = s.e.id; let far = 0, steps = 0, asked = 0;      // 背對著走來走去：不會因為「貼著卻不出手」被懷疑，只剩沒聲音這一點
      s.w.run(8 * SEC, () => { full(s.a.p); full(s.e); s.a.p.x = OX; s.a.p.y = OY; const t = s.M.look.tracks.get(id), E = s.R.eye[id]; if (t) { far = Math.max(far, t.walked); steps = Math.max(steps, t.steps); } for (const q of [s.R.wait, s.R.cur]) if (q && q.q === 'who' && !(E && E.idleT)) asked++; });
      assert(far > Cases.HUSH + 10 && !steps, c + ' 沒有走夠：' + far + '、' + steps); assert(!asked, c + '：只因為沒有腳步聲就去想他是誰'); assert(!s.R.log.some((q) => q.clues.some((k) => k.c === 'nostep')), c + '：把沒有腳步聲當線索'); assert(!s.M.tm.fake || !s.M.tm.fake[id], c + '：當成假的');
      s.R.cur = null; s.R.wait = null; s.M.reasonOpen({ trig: 'doubt', q: 'who', who: id, pr: 3 }, s.M.look.now); assert(s.R.cur, c + '：開不了題'); s.w.run(SEC, () => { full(s.a.p); }); const q = recs(s.R, 'doubt', 'who').pop(); assert(q && !q.clues.some((k) => k.c === 'nostep') && q.top !== 'skin', c + '：' + J(q && [q.top, q.clues.map((k) => k.c)]));
    }
  });
  await test('懷疑有人假扮：穿著隊友的皮的皮行者在身邊走路沒有聲音 → 想「他是誰」，結論是皮行者', async () => {
    const w = squad(308), a = w.bot('A', 'wendigo', OX - 90, OY, 0), sk = w.man('真皮', 'skinwalker', OX + 45, OY - 40, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 20) % 2]), own = w.man('原主', 'lich', 1000, 640, 0); w.start(); w.room.debug(sk, { cmd: 'skin', of: own.id, wear: 1, left: 60 }); w.run(12); const al = sk.wr && sk.wr.alias; assert(al, '沒有穿上');
    const hurt = w.room.damage.bind(w.room); w.room.damage = (v, ...r) => (v === sk ? 0 : hurt(v, ...r)); const R = a.mind.rs; w.run(6 * SEC, () => { a.p.x = OX - 60; a.p.y = OY; return recs(R, 'doubt', 'who').some((c) => c.st === 5 && c.top === 'skin'); });
    const c = recs(R, 'doubt', 'who').find((q) => q.st === 5 && q.top === 'skin'); assert(c && c.who === al, '沒有發現：' + J(R.log.map((q) => [q.trig, q.q, q.top, q.conf]))); whole(c); assert(c.clues.some((q) => q.c === 'nostep' && q.s === 4), '線索要有「走路沒聲音」（該出現卻沒出現）');
    assert(!J(R.log).includes('"who":' + sk.id + ','), '記錄裡出現了他真正的編號');
  });
  await test('懷疑是陷阱、僵持太久、要喊團隊戰術、要留下來斷後：三對三打 40 秒，隊伍用的那幾題都開得起來，沒有出錯', async () => {
    const seen = {}; let n = 0, errs = 0; for (const seed of [311, 312, 313]) { const w = match(seed, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'succubus']]); w.run(40 * SEC, () => { for (const b of w.bots) if (b.p.alive && b.p.hp < b.p.maxHp * 0.5) full(b.p, 0.8); }); for (const b of w.bots) { errs += b.stats.errors || 0; for (const c of b.mind.rs.log) { seen[c.trig] = 1; seen[c.q] = 1; if (c.st === 5) { whole(c); n++; } } } }
    assert(!errs, '出錯 ' + errs + ' 次'); assert(n > 20 && seen.team && (seen.play || seen.rear || seen.missing), '隊伍的題目沒有開：' + Object.keys(seen)); return n + ' 題，起因和題目：' + Object.keys(seen).join('、');
  });

  group('推理步驟');
  await test('八個步驟都留在記錄裡：混戰 6 名夢魘打 45 秒，每一題有結論的記錄都完整，七個題目裡至少出現五個', async () => {
    const w = squad(320, { mode: 'ffa', map: 't_open35' }), cs = ['vampire', 'lich', 'wendigo', 'dullahan', 'skinwalker', 'marksman'], by = {}; cs.forEach((c, i) => w.bot('N' + i, c, 200 + i * 110, 200 + (i % 2) * 220, i)); w.start(); let n = 0, late = 0, slow = 0;
    const all = new Map(); w.run(45 * SEC, () => { for (const b of w.bots) for (const c of b.mind.rs.log) all.set(b.p.id + ':' + c.n, c); });
    for (const c of all.values()) if (c.st === 5) { whole(c); n++; by[c.q] = (by[c.q] || 0) + 1; if (c.late) late++; } for (const b of w.bots) assert(!b.stats.errors, '出錯：' + (b.lastError && b.lastError.stack));
    assert(n > 15 && Object.keys(by).length >= 5, J(by)); return n + ' 題：' + Object.keys(by).map((q) => X.Q[q] + ' ' + by[q]).join('、') + '；時間到才下結論 ' + late + ' 題'; void slow;
  });
  await test('選做法：把握七成以上照最可能的假設做；不到就選猜錯也不會死的；有便宜的試探就先試探', async () => {
    const s = duel(321, 'wendigo', 'lich', 150); s.a.tick = () => {}; s.w.run(20); const M = s.M, f = M.foes.get(s.e.id), now = M.look.now;
    const pay = { go: { real: 0.5, ambush: -0.6 }, stay: { real: -0.05, ambush: 0.05 }, probe: { real: 0.3, ambush: -0.05 } }, D = (acts) => ({ acts: () => acts, play: (m, c, g, a, h) => ({ r: 'run', n: 'out', v: pay[a][h] }), test: (m, c) => { c.test = ['second']; c.until = now + 3; }, life: 3 });
    const mk = (p, acts) => { const c = { n: 99, t: now, q: 'trap', who: s.e.id, trig: 'chase', st: 4, clues: [], hyps: [{ id: 'real', p0: p, p, path: [] }, { id: 'ambush', p0: 0.92 - p, p: 0.92 - p, path: [] }, { id: 'other', p0: 0.08, p: 0.08, path: [] }], acts: [], anti: null, tested: true }; M.reasonPick(c, D(acts), f, now); return c; };
    let c = mk(0.8, ['go', 'stay']); assert(c.pick === 'go' && c.how === 'sure' && c.conf === 80, '把握高：' + J([c.pick, c.how])); c = mk(0.55, ['go', 'stay']); assert(c.pick === 'stay' && c.how === 'safe', '把握低：' + J([c.pick, c.how]));
    c = mk(0.55, ['go', 'stay', 'probe']); assert(c.pick === 'probe' && c.how === 'probe', '有試探：' + J([c.pick, c.how])); const v = s.R.hold.trap; assert(v && v.act === 'probe' && v.until > now && v.rec === c, '結論沒有留下來給快速判斷用');
  });
  await test('找矛盾：主動找能推翻最相信那個假設的線索，找到了機率就往下掉；沒東西可以檢驗的時候把握最多算八成五', async () => {
    const all = []; for (const seed of [330, 331]) { const w = squad(seed, { mode: 'ffa', map: 't_open35' }); ['vampire', 'lich', 'wendigo', 'dullahan'].forEach((c, i) => w.bot('N' + i, c, 250 + i * 130, 240 + (i % 2) * 160, i)); w.start(); const m = new Map(); w.run(40 * SEC, () => { for (const b of w.bots) for (const c of b.mind.rs.log) m.set(b.p.id + ':' + c.n, c); }); all.push(...m.values()); }
    const done = all.filter((c) => c.st === 5 && !c.late), hit = done.filter((c) => c.anti), drop = hit.filter((c) => c.anti[3] < c.anti[2]), un = done.filter((c) => !c.tested);
    assert(hit.length > 3 && drop.length > 0, '沒有找到過矛盾：' + hit.length + '/' + done.length); for (const c of hit) assert(X.HYP[c.q][c.anti[1]] && c.clues[c.anti[5]] && c.clues[c.anti[5]].c === c.anti[0], '被什麼推翻沒有記清楚：' + J(c.anti)); for (const c of un) assert(c.conf <= 85, '沒檢驗過卻有 ' + c.conf + '% 的把握');
    return done.length + ' 題裡 ' + hit.length + ' 題找到不利的線索，' + hit.filter((c) => c.anti[4]).length + ' 題因此改信別的';
  });
  await test('1.5 秒內一定有結論：一直輪不到他算的時候，時間到就用目前最好的答案（記錄上寫時間到）', async () => {
    const s = duel(340, 'lich', 'dullahan', 150); s.w.tough(s.e, 1); s.M.turns.muse = () => false; fresh(s); let c = null, at = 0; s.w.run(6 * SEC, () => { full(s.a.p); c = c || s.R.log.find((q) => q.st === 5); if (c && !at) at = s.M.look.now; return !!c; });
    assert(c && c.late && c.slices === 0, '沒有結論：' + J(s.R.log.map((q) => [q.q, q.st, q.late]))); whole(c); assert(at - c.t <= Reason.LIMIT + 0.2 && at - c.t >= Reason.LIMIT - 0.1, '花了 ' + (at - c.t).toFixed(2) + ' 秒'); return '開題後 ' + (at - c.t).toFixed(2) + ' 秒下結論';
  });
  await test('驗證和檢討：他在別的地方出現 = 猜錯，馬上改、記下這個人的習慣；常常很有把握卻猜錯，之後的把握會打折', async () => {
    const s = duel(341, 'vampire', 'dullahan', 60, hit); let gone = -1, back = false; const R = s.R;
    s.w.run(16 * SEC, (i) => { full(s.a.p); full(s.e); if (gone < 0 && (s.M.ch.gave[s.e.id] || 0) > 20 && i > 40) gone = i; const c = recs(R, 'missing', 'where').find((q) => q.st === 5); if (gone >= 0 && !c) { s.e.x = 900; s.e.y = 600; } if (c && !back) { back = true; s.e.x = s.a.p.x + 150; s.e.y = s.a.p.y + 90; } return !!(c && c.end); });      // 他其實在我旁邊冒出來
    const c = recs(R, 'missing', 'where').find((q) => q.st === 5); assert(c && c.end, '沒有驗證：' + J(c && [c.top, c.pick, c.end])); assert(c.end.how === (c.top === 'flank' ? 'right' : 'wrong') && c.end.truth === 'flank', J(c.end)); const pr = R.prof[s.e.id]; assert(pr && pr.where && pr.where.n === 1 && pr.where.by.flank === 1, '沒有記下來：' + J(pr));
    if (c.end.how === 'wrong') assert(!R.hold.where || R.hold.where.top === 'flank', '猜錯了結論還留著：' + J(R.hold.where && R.hold.where.top));
    const cal = (R.cal.kit = { n: 0, conf: 0, hit: 0, k: 1 }); for (let i = 0; i < 8; i++) s.M.reasonEnd({ q: 'kit', who: 0, conf: 85, top: 'ready', t: 0 }, i < 2 ? 'right' : 'wrong', 1); assert(cal.k < 0.75 && cal.k >= 0.6, '說八成五、實際只對兩成五，力道應該調小：' + cal.k);
    const c2 = { clues: [], q: 'where', who: s.e.id }; s.M.reasonHabit(c2); assert(c2.clues.length === 1 && c2.clues[0].c === 'habit' && c2.clues[0].s === 3 && c2.clues[0].L.flank > 1, '下一次同一個人、同一題要多一條「過去的習慣」：' + J(c2.clues));
  });
  await test('會被騙：照被騙的結論行動，發現了才修正（隊友回報的位置是假的）', async () => {
    const w = squad(342, { plain: true }), a = w.bot('A', 'vampire', OX, OY, 0), b = w.man('隊友', 'lich', OX - 60, OY + 30, 0), e = w.man('敵', 'dullahan', OX + 60, OY, 1, (t, m) => hit(t, m, { a, e })); w.start(); const M = a.mind, R = M.rs; let gone = -1, told = false;
    w.run(14 * SEC, (i) => { full(a.p); full(e); full(b); if (gone < 0 && (M.ch.gave[e.id] || 0) > 20 && i > 40) gone = i; if (gone >= 0) { e.x = 1300; e.y = 700; } if (gone >= 0 && i > gone + 4 * SEC && !told) { told = true; w.talk(b, 'spot', { who: e.id, x: OX - 200, y: OY - 80, sure: 1 }); } return recs(R, 'missing', 'where').some((c) => c.st === 5); });
    const c = recs(R, 'missing', 'where').find((q) => q.st === 5); assert(c, '沒有想：' + J(R.log.map((q) => [q.trig, q.q, q.st]))); const s = c.clues.find((q) => q.c === 'said'); assert(s && s.s === 2 && s.w < 60, '隊友的回報要算線索（可信度比親眼看到低）：' + J(c.clues.map((q) => [q.c, q.s, q.w])));
    assert(c.top === 'told', '隊友說得很肯定，照他說的地方推：' + c.top + ' ' + J(c.hyps.map((h) => [h.id, Math.round(h.p * 100)])));
  });

  group('公平：只用得到真人看得到的資訊');
  await test('看不到的東西不一樣，推理的記錄一模一樣：他在畫面外躲在哪裡、他在畫面外放掉了哪一招', async () => {
    const where = (x, y) => { const s = duel(350, 'vampire', 'dullahan', 60, hit); let gone = -1; s.w.run(9 * SEC, (i) => { full(s.a.p); full(s.e); if (gone < 0 && (s.M.ch.gave[s.e.id] || 0) > 20 && i > 40) gone = i; if (gone >= 0) { s.e.x = x; s.e.y = y; } return recs(s.R, 'missing', 'where').some((c) => c.st === 5); }); return { log: J(s.R.log.map((c) => Object.assign({}, c, { end: null }))), ins: s.w.log.A.join('|'), n: recs(s.R, 'missing', 'where').length }; };
    const a = where(900, 600), b = where(60, 600); assert(a.n === 1, '沒有想'); assert(a.ins === b.ins, '操作不一樣'); assert(a.log === b.log, '記錄不一樣');
    const kit = (cast) => { const s = duel(351, 'lich', 'dullahan', 520, (t) => [cast && t > 20 && t < 26 ? IN.SKILL : 0, 0, 100]); s.w.tough(s.e, 1); let near = false; s.w.run(8 * SEC, (i) => { full(s.a.p); if (i > 60 && !near) { near = true; s.e.x = s.a.p.x + 150; s.e.y = s.a.p.y; } return recs(s.R, 'ult', 'kit').some((c) => c.st === 5); }); const c = recs(s.R, 'ult', 'kit').find((q) => q.st === 5), k = c && CH.skillByUid(s.e.chr, c.uid); return { c, real: k ? (s.e.ccd[k.cdUid] || 0) - s.w.room.time : 0 }; };
    const x = kit(false), y = kit(true); assert(x.c && y.c, '沒有想'); assert(y.real > 3 && x.real <= 0, '場面沒擺好：' + J([x.real, y.real])); assert(J([x.c.clues, x.c.hyps, x.c.pick]) === J([y.c.clues, y.c.hyps, y.c.pick]), '他在畫面外放掉了，我卻知道'); assert(x.c.clues.some((q) => q.c === 'gap' || q.c === 'never'), '沒看過他放：' + x.c.clues.map((q) => q.c));
  });
  await test('大腦的推理資料裡走得到的每一樣東西，都不是房間、也不是別的玩家', async () => {
    const w = match(352, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'skinwalker']]); w.run(30 * SEC); const bad = new Set([w.room, w.room.players, ...w.room.players.values()]);
    for (const b of w.bots) { const seen = new Set(), q = [b.mind.rs]; while (q.length) { const o = q.pop(); if (o === null || typeof o !== 'object' || seen.has(o)) continue; seen.add(o); assert(!bad.has(o), '推理的資料裡有房間或玩家'); if (o instanceof Map) { for (const [k, v] of o) q.push(k, v); } else if (o instanceof Set) { for (const v of o) q.push(v); } for (const k of Reflect.ownKeys(o)) { const d = Object.getOwnPropertyDescriptor(o, k); if (d && 'value' in d) q.push(d.value); } } assert(seen.size > 20, '沒有東西'); }
  });
  await test('推理不擋手腳：只算不用（shadow）的時候，每一刻送出去的操作和關掉推理一模一樣（單挑、混戰、三對三）', async () => {
    const run = (kind, mode) => {
      let w; if (kind === 'team') w = match(360, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'succubus']]); else { w = squad(kind === 'duel' ? 361 : 362, { mode: 'ffa', map: 't_open35' }); (kind === 'duel' ? ['vampire', 'lich'] : ['vampire', 'lich', 'wendigo', 'dullahan', 'marksman']).forEach((c, i) => w.bot('AB'[i % 2] + i, c, 250 + i * 120, 240 + (i % 2) * 120, i)); w.start(); }
      for (const b of w.bots) b.reason(mode !== 'off', mode === 'shadow'); w.run(25 * SEC); let asked = 0; for (const b of w.bots) { asked += b.mind.rs.stats.done; assert(!b.stats.errors, '出錯'); } return { ins: J(w.log), asked };
    };
    const out = []; for (const kind of ['duel', 'ffa', 'team']) { const off = run(kind, 'off'), sh = run(kind, 'shadow'); assert(off.asked === 0, '關掉了還在想'); assert(sh.asked > 0, kind + '：shadow 沒有在想'); assert(off.ins === sh.ins, kind + '：操作不一樣'); out.push(kind + ' ' + sh.asked + ' 題'); } return '想了 ' + out.join('、') + '，操作完全一樣';
  });
  await test('推理中閃避的反應時間不變：別人朝他出招的那一刻他正在推理，操作開始不一樣的時間和沒有推理的時候一樣', async () => {
    const D = { off: [], on: [] }, chars = ['wendigo', 'vampire', 'lich', 'dullahan', 'succubus', 'marksman'];
    for (let s = 0; s < 36; s++) for (const mode of ['off', 'on']) {
      const at = 14 + (s % 9), run = (go) => {
        const w = squad(400 + s, { mode: 'ffa', map: 't_open35' }), a = w.bot('A', chars[s % 6], 480, 320, 0); let fire = 0; const q = w.man('乙', 'dullahan', 690, 320, 1, (t, m) => { m.aim = Math.atan2(a.p.y - q.y, a.p.x - q.x); return [fire, m.aim, 150]; }); w.start(); a.reason(mode === 'on');
        w.run(at - 2); if (mode === 'on') { const M = a.mind, R = M.rs; R.wait = null; R.cur = null; R.restAt = 0; R.asked = {}; M.reasonOpen({ trig: 'odd', q: 'intent', who: q.id, pr: 3 }, M.look.now); assert(R.cur, '沒有在推理'); } w.run(2); if (mode === 'on') assert(a.mind.rs.cur && a.mind.rs.cur.st >= 1 && a.mind.rs.cur.st < 5, '出招的那一刻要正在推理：' + (a.mind.rs.cur && a.mind.rs.cur.st)); if (go) fire = IN.SKILL; w.run(12); return w;
      };
      const x = run(false), y = run(true), d = firstDiff(x.log.A, y.log.A); if (d >= 0 && !x.hits.length && !(y.hits.length && y.hits[0][0] < d + 2)) D[mode].push((d - x.log.A.length + 12 + 1) * DT);
    }
    const avg = (l) => l.reduce((p, q) => p + q, 0) / l.length, say = `沒有推理 ${avg(D.off).toFixed(3)} 秒（${D.off.length} 次，最快 ${Math.min(...D.off).toFixed(3)}）、推理中 ${avg(D.on).toFixed(3)} 秒（${D.on.length} 次，最快 ${Math.min(...D.on).toFixed(3)}）`;
    assert(D.off.length > 12 && D.on.length > 12, '次數太少：' + say); assert(Math.min(...D.on) > 0.12 && Math.abs(avg(D.on) - avg(D.off)) < 0.02 && avg(D.on) < 0.2, say); return say;
  });

  group('效能和開關');
  await test('整個房間同一刻只有一名夢魘在推理：混戰 6 名夢魘 40 秒，每一刻最多算一小段；平均每一小段不到 0.4 毫秒', async () => {
    const w = squad(370, { mode: 'ffa', map: 't_open35' }), cs = ['vampire', 'lich', 'wendigo', 'dullahan', 'skinwalker', 'marksman']; cs.forEach((c, i) => w.bot('N' + i, c, 200 + i * 110, 200 + (i % 2) * 220, i)); w.start(); let tick = -1, same = 0, most = 0, n = 0, slow = 0, sum = 0, waited = 0, over = 0;
    for (const b of w.bots) { const M = b.mind, step = M.reasonStep; M.reasonStep = function (c, now) { const t0 = process.hrtime.bigint(); step.call(this, c, now); const us = Number(process.hrtime.bigint() - t0) / 1000; n++; sum += us; if (us > slow) slow = us; if (us > 2000) over++; if (w.room.tick === tick) same++; else { tick = w.room.tick; same = 1; } if (same > most) most = same; }; }
    w.run(40 * SEC); for (const b of w.bots) waited += b.mind.rs.stats.waited; assert(n > 50, '沒有在想'); assert(most === 1, '同一刻有 ' + most + ' 名在算'); /* 每一種步驟第一次跑的時候引擎還沒編譯好，會慢一次 */ assert(sum / n < 400 && over <= 2, `平均 ${(sum / n).toFixed(0)} 微秒、最慢 ${slow.toFixed(0)} 微秒、超過 2 毫秒的 ${over} 段`); return `${n} 小段，平均 ${(sum / n).toFixed(0)} 微秒、最慢 ${slow.toFixed(0)} 微秒；讓別人先算 ${waited} 次`;
  });
  await test('裝置跟不上（ease）的時候減少推演步數：只推到「他怎麼回應」，一樣有結論', async () => {
    const s = duel(371, 'lich', 'dullahan', 150); s.a.ease(true); fresh(s); s.w.tough(s.e, 1); s.w.run(6 * SEC, () => { full(s.a.p); return s.R.log.some((c) => c.st === 5); }); const c = s.R.log.find((q) => q.st === 5); assert(c && c.lite, '沒有結論：' + J(s.R.log.map((q) => [q.q, q.st]))); whole(c); assert(c.acts.every((a) => a.n === '' && a.r), '還是推了第三步');
  });
  await test('開關：關掉之後一題都不想、結論也清掉；量測用的寫法 nightmare+reason:off 有接上', async () => {
    const s = duel(372, 'lich', 'dullahan', 150); s.w.tough(s.e, 1); s.w.run(3 * SEC, () => { full(s.a.p); }); assert(s.R.stats.asked > 0, '開著的時候沒有想'); const n = s.R.stats.asked; s.a.limit({ reason: ['off'] }); assert(!s.R.on && !s.R.cur && !Object.keys(s.R.hold).length, '沒有關掉');
    s.w.run(4 * SEC, () => { full(s.a.p); }); assert(s.R.stats.asked === n, '關掉了還在想'); s.a.limit({ reason: ['on'] }); assert(s.R.on && !s.R.shadow, '打不開'); s.a.limit({ reason: ['shadow'] }); assert(s.R.on && s.R.shadow && s.M.reasonHas('kit', 0, s.M.look.now) === null, 'shadow');
  });

  finish();
})();
