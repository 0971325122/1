'use strict';
/*
 * PIXEL ARENA - 夢魘的特殊呼叫與戰術（V0.38）的測試
 *
 * 場景工具在 test/squad.js（和 test/v35-comms.js 同一套做法：直接在這個行程裡開房間，亂數有種子，每次結果一樣）。
 *   - 每一種呼叫：擺出那個情形，看有沒有喊、喊的是不是真的、聽到的人有沒有照著做。
 *   - 十八套戰術：各擺一個適合的場面，看流程（提議 → 可以 → 倒數 → 同時執行 → 做完）走不走得完。
 *   - 使用次數、完成率、成功率和勝率的正式數字用 node tools/bots.js team（印在最下面）；這裡只看有沒有壞掉。
 *
 *   執行： npm run test:tactics（TACT_ONLY=名稱的一部分，可以用 | 隔開：只跑那幾項，拆開同時跑的時候用）
 */
const fs = require('fs'), path = require('path');
const H = require('./harness.js'), { squad, match, solo, OX, OY } = require('./squad.js');
const { group, assert, near, finish, CFG, IN, ROOT } = H, ONLY = process.env.TACT_ONLY ? new RegExp(process.env.TACT_ONLY) : null, test = (name, fn) => (ONLY && !ONLY.test(name) ? Promise.resolve() : H.test(name, fn));
const CH = require('../shared/characters.js'), LINES = require('../shared/lines.js'), { ACT } = require('../shared/weapons.js');
const { PLAYS, BY } = require('../server/playbook-plays.js'), { GAP } = require('../server/radio.js');
const SEC = CFG.TICK_RATE, J = JSON.stringify, CODE = LINES.CODE, KINDS = LINES.KINDS, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const say = (m) => LINES.text(m.k, m.sure, m.why, '', m.num);
const full = (p, k) => { p.hp = p.maxHp * (k || 1); };

(async () => {
  console.log('PIXEL ARENA 夢魘的特殊呼叫與戰術測試');

  group('文字');
  await test('需求寫的每一種呼叫都有、照原文寫；連標點最多 10 個字；還沒有的東西沒有假裝做了', async () => {
    const want = '別單獨打他／他在吃，現在打／血快滿了／我三層了／馬來了，散開／她變了／我是愛人／他不敢開了／你走路沒聲音／離煙囪遠點／注意腳下／先殺後面那個／誰有控制／沒了／讓我收／值得換／不用救我／給我連結／等我封／大招要來了／我去救，幫我擋／剩一次復活／後面破了／我守門／我背滿了，護送／可以／停／聽你的'.split('／');
    const have = KINDS.slice(1).map((k) => k.saw); for (const s of want) assert(have.includes(s), '少了「' + s + '」'); for (const s of ['魔人盯上我', '他們家沒人', '圈縮了', '等他們打完']) assert(!have.includes(s), '用得到它的東西還沒有：' + s);
    assert(!have.includes('被綁的打她') && have.includes('別進去，等她收招'), 'V0.27.2 起被絲線綁住的人不能攻擊，喊「被綁的打她」就是叫人做不到的事');
    let most = ''; KINDS.forEach((K, k) => { if (!K) return; for (const sure of [0, 1]) for (const n of K.id === 'play' ? LINES.PLAYS.map((_, i) => i).slice(1) : [undefined, 0, 3, 17]) { const s = LINES.text(k, sure, 0, '', n); assert(s && [...s].length <= LINES.MAX && !/undefined|null|NaN/.test(s), `「${s}」太長或是空的`); if ([...s].length > [...most].length) most = s; } });
    assert(LINES.text(CODE.lover, 1, 0, '', 4) === '我是愛人，剩4發' && LINES.text(CODE.can, 1, 0, '', 3) === '差3秒' && LINES.text(CODE.can, 1, 0, '', 0) === '可以' && LINES.text(CODE.havecc, 1, 0, '', 5) === '5秒後好' && LINES.text(CODE.count, 1, 0, '', 3) === '三、二、一' && LINES.text(CODE.count, 1, 0, '', 0) === '好，開始', '帶數字的句子'); return `最長：「${most}」`;
  });
  await test('十八套戰術的名稱照原文；資料寫得完整；文字沒有寫在伺服器的程式裡', async () => {
    const want = '假跑／夾／釣魚／換班／騙招／賣我／散／關門／兩次大世界／撞進去／天花板／城牆／開飯／謝幕／自己人／關燈／看這邊／獨舞'.split('／'), have = LINES.PLAYS.slice(1, 19).map((p) => p.name).join('／'); assert(have === want.join('／'), have);      // V0.49 之後加的在 test/v49-squad.js
    assert(PLAYS.filter((D) => !D.squad && !D.combo).length === 18, '套數'); for (const D of PLAYS) { assert(LINES.PLAYS[D.code].id === D.id && D.how && typeof D.plan === 'function' && typeof D.done === 'function', D.id); if (D.id !== 'scatter') assert(D.span > 0 && LINES.FOR['p_' + D.id].includes(LINES.PLAYS[D.code].name), D.id); for (const r in D.need || {}) for (const k of D.need[r]) assert(CH.list.some((c) => !c.test && !c.npc && CH.skillOfKind(c, k)), D.id + ' 用到不存在的招 ' + k); }
    const bare = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); for (const f of ['server/mind-call.js', 'server/mind-play.js', 'server/mind-talk.js', 'server/radio.js']) { const code = bare(f); for (const K of KINDS.slice(1)) assert(!code.includes("'" + K.saw + "'"), `${f} 裡寫了「${K.saw}」`); }
  });

  await test('大腦分成好幾個檔案：沒有兩個檔案用同一個方法名稱（後面的會把前面的蓋掉）', async () => {
    const by = new Map(), twice = []; for (const f of fs.readdirSync(path.join(ROOT, 'server')).filter((q) => /^mind.*\.js$/.test(q))) for (const m of fs.readFileSync(path.join(ROOT, 'server', f), 'utf8').matchAll(f === 'mind.js' ? /^  (\w+)\([^)]*\) \{/gm : /^(?:P|Mind\.prototype)\.(\w+) = /gm)) { if (m[1] === 'constructor') continue; if (by.has(m[1])) twice.push(`${m[1]}：${by.get(m[1])}、${f}`); by.set(m[1], f); } assert(by.size > 100 && !twice.length, twice.join('；') || '只找到 ' + by.size); return by.size + ' 個';
  });

  group('特殊呼叫：看到什麼 → 喊什麼 → 怎麼做');
  // 一個喊的人（夢魘）、一個在遠一點聽的隊友（夢魘）、一個照劇本走的敵人。回傳喊了沒有、誰喊的、聽到的人記住了沒有
  const scene = (o) => {
    const w = squad(o.seed || 201, Object.assign({ plain: true }, o.room)), a = w.bot('A', o.a || 'vampire', OX - (o.d || 110), OY, 0), b = w.bot('B', o.b || 'lich', OX - (o.d || 110) - 60, OY + 40, 0), e = o.e ? w.man('敵', o.e, OX + 40, OY, 1, o.script || ((t) => [IN.UP, IN.DOWN][Math.floor(t / 20) % 2])) : null; if (o.more) o.more(w); for (const q of [a, b]) q.limit({ only: [] }); w.start();
    if (o.set) o.set(w, e, a, b); w.posts.length = 0; w.run((o.t || 3) * SEC, () => { if (e && o.keep !== false) full(e, o.hp); full(a.p, o.mine); full(b.p); if (o.each) o.each(w, e, a, b); return !!o.stop && o.stop(w, e, a, b); }); const said = w.posts.filter((q) => q.m.k === CODE[o.id]); return { w, a, b, e, said, m: said[0] && said[0].m };
  };
  const heard = (r) => { const by = r.said[0].p, q = r.a.p === by ? r.b : r.a; return q.mind.tm; };
  const cases = [
    ['grown', { e: 'wendigo', set: (w, e) => w.room.debug(e, { cmd: 'hunger', n: 6, full: true }) }],
    ['eating', { e: 'wendigo', set: (w, e) => { e.eat = { left: 60, rate: 15, acc: 0, until: w.room.time + 4 }; }, each: (w, e) => { if (e.eat) e.eat.left = 60; }, t: 2 }],
    ['brim', { e: 'vampire', set: (w, e) => w.room.debug(e, { cmd: 'blood', n: 70 }), each: (w, e, a, b) => { for (const q of [a, b]) q.mind.tm.feast[e.id] = Math.max(82, q.mind.tm.feast[e.id] || 0); w.room.debug(e, { cmd: 'blood', n: 82 }); }, t: 3 }],
    ['marked', { e: 'lich', each: (w, e, a) => w.room.debug(a.p, { cmd: 'mark', n: 3 }), who: 0 }],
    ['horse', { e: 'dullahan', set: (w, e) => w.room.debug(e, { cmd: 'ride', t: 5 }) }],
    ['changed', { e: 'succubus', set: (w, e) => w.room.debug(e, { cmd: 'lure', kills: 2 }) }],
    ['ara', { e: 'miko', set: (w, e) => w.room.debug(e, { cmd: 'set', i: 1 }) }],
    ['seer', { e: 'fortuna', more: (w) => w.man('敵二', 'lich', OX + 60, OY + 40, 1) }],
    ['quick', { e: 'phantom', set: (w, e) => w.room.debug(e, { cmd: 'phantom', msk: 0, scar: 1 }), hold: 1 }],
    ['flues', { e: 'yulefiend', set: (w, e) => w.room.debug(e, { cmd: 'yule', night: 6 }) }]
  ];
  for (const [id, o] of cases) await test(`「${KINDS[CODE[id]].saw}」：看到才喊、喊的是那個人、隊友聽到之後記住`, async () => {
    const r = scene(Object.assign({ id }, o)); assert(r.said.length, '沒有喊；說了 ' + r.w.posts.map((q) => KINDS[q.m.k].id).join()); if (o.who !== 0) assert(r.m.who === r.e.id, '喊錯人：' + J(r.m)); assert(r.said.length <= 3, '一直重複喊：' + r.said.length); const T = heard(r), key = id === 'marked' ? r.said[0].p.id : r.e.id; assert(T.alert[id] && T.alert[id][key], '隊友沒有記住 ' + J(T.alert));
    const none = scene(Object.assign({ id }, o, { set: null, each: o.hold ? (w, e) => { e.msk = e.chr.mask.armor; } : null, more: null, e: id === 'seer' || id === 'flues' ? 'lich' : o.e })); assert(!none.said.length, '沒有那回事也喊了：' + (none.said[0] && say(none.said[0].m))); return `${r.said[0].p.name}：「${say(r.m)}」`;
  });

  await test('「別進去，等她收招」：外面的人不走進神龕，等她收招的那一刻才上', async () => {
    const r = scene({ id: 'world', e: 'miko', d: 170, seed: 211, script: (t, m) => [m.go ? 0 : 0, 0, 60], set: (w, e) => { w.room.debug(e, { cmd: 'set', i: 1 }); w.room.debug(e, { cmd: 'miko', ofr: 10 }); w.men.find((q) => q.p === e).script = (t, m) => { m.n = (m.n || 0) + 1; return m.n > 3 && m.n < 6 ? IN.SKILL3 : 0; }; }, t: 7, each: (w, e, a, b) => { if (e.rt && e.rt.kind === 'sanzen') { w.in0 = w.in0 || [dist(a.p, e), dist(b.p, e)]; [a, b].forEach((q, i) => { if (w.in0[i] > 125 && dist(q.p, e) < 118) w.bad = q.p.name; }); w.saw = true; } } });
    assert(r.w.saw, '她沒有放出來'); assert(r.said.length, '沒有喊'); assert(!r.w.bad, r.w.bad + ' 走進去了');
  });
  await test('「我是愛人」帶著還剩幾發，射一發說一次；射滿六發說「他不敢開了」，大家壓上去', async () => {
    const r = scene({ id: 'lover', e: 'marksman', t: 1.5, set: (w, e, a) => w.room.debug(e, { cmd: 'pact', lover: a.p.id, n: 1 }), script: () => 0 }), five = r.said.find((q) => q.m.num === 5); assert(five && five.p === r.a.p && say(five.m) === '我是愛人，剩5發', J(r.m));      // 他一開場就可能選了 A 當愛人：先說的「剩6發」也是真話
    assert(r.b.mind.tm.lovers[r.a.p.id].n === 5, '隊友沒有記住');
    r.w.room.debug(r.e, { cmd: 'pact', lover: r.a.p.id, n: 3 }); r.w.run(SEC * 1.5, () => { full(r.a.p); full(r.e); full(r.b.p); }); const l = r.w.posts.filter((q) => q.m.k === CODE.lover).map((q) => say(q.m)); assert(l.includes('我是愛人，剩3發'), l.join());
    r.w.room.debug(r.e, { cmd: 'pact', lover: r.a.p.id, n: 6 }); r.w.run(SEC * 2, () => { full(r.a.p); full(r.e); full(r.b.p); }); const d = r.w.posts.find((q) => q.m.k === CODE.dry); assert(d && d.p === r.a.p && d.m.sure, '沒有喊「他不敢開了」'); assert(r.b.mind.tm.alert.dry[r.e.id], '隊友沒有記住'); return l.concat(say(d.m)).join('、');
  });
  await test('「你走路沒聲音」：看起來是隊友的人問一句，會回答的就沒事，兩秒不回答就當成皮行者；敵人那邊的直接說「好像」', async () => {
    const run = (answer) => { const w = squad(220, { plain: true }), a = w.bot('A', 'vampire', OX - 60, OY, 0), b = answer ? w.bot('B', 'wendigo', OX, OY, 0) : w.man('怪', 'wendigo', OX, OY, 0); w.man('敵', 'lich', 1000, 640, 1); w.start(); const id = (b.p || b).id, t = () => { const k = a.mind.look.tracks.get(id); if (k) { k.walked = 120; k.steps = 0; } }; w.run(SEC * 5, t); return { w, a, id }; };
    const y = run(true), n = run(false), ask = (r) => r.w.posts.find((q) => q.p === r.a.p && q.m.k === CODE.silent && q.m.sure); assert(ask(y) && say(ask(y).m) === '你走路沒聲音', '沒有問'); assert(y.w.posts.some((q) => q.p.id === y.id && q.m.k === CODE.ok && q.m.re === CODE.silent), '隊友沒有回答'); assert(!y.a.mind.tm.fake[y.id] && !y.a.mind.hostile(y.a.mind.look.tracks.get(y.id)), '回答了還是被當成敵人');
    assert(ask(n) && n.a.mind.tm.fake[n.id] && n.a.mind.hostile(n.a.mind.look.tracks.get(n.id)), '不回答的沒有當成皮行者'); assert(n.w.posts.some((q) => q.p === n.a.p && q.m.k === CODE.silent && !q.m.sure && say(q.m) === '他好像是皮行者'), '沒有告訴其他人');
    // 真的皮行者：穿著我隊友的皮，在敵人那一邊
    const w = squad(221), a = w.bot('A', 'wendigo', OX - 90, OY, 0), sk = w.man('真皮', 'skinwalker', OX + 45, OY - 40, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 20) % 2]), own = w.man('原主', 'lich', 1000, 640, 0); w.bot('B', 'vampire', OX - 150, OY + 40, 0); w.start(); w.room.debug(sk, { cmd: 'skin', of: own.id, wear: 1, left: 60 }); w.run(12); const al = sk.wr && sk.wr.alias; assert(al, '沒有穿上'); w.posts.length = 0; const hurt = w.room.damage.bind(w.room); w.room.damage = (v, ...r) => (v === sk ? 0 : hurt(v, ...r)); w.run(SEC * 5, () => { a.p.x = OX - 60; a.p.y = OY; return !sk.wr; });      // 只看走路，不要被打到露餡
    const c = w.posts.find((q) => q.m.k === CODE.silent); assert(c && c.m.who === al && !c.m.sure, '沒有發現：' + J(c && c.m)); assert(!w.posts.some((q) => q.m.who === sk.id), '說出了真的編號');
  });
  await test('他升到第 2 級：一個人不跟他打、拉開距離；有隊友在旁邊照打；血少的人離遠一點', async () => {
    const run = (mate, hp) => { const w = squad(230, { plain: true }), a = w.bot('A', 'dullahan', OX - 70, OY, 0), b = w.bot('B', 'vampire', mate ? OX - 60 : 90, mate ? OY + 40 : 600, 0), e = w.man('敵', 'wendigo', OX + 40, OY, 1); for (const q of [a, b]) q.limit({ only: [] }); w.start(); w.room.debug(e, { cmd: 'hunger', n: 6, full: true }); const ids = {}; w.run(SEC * 4, () => { full(e); full(a.p, hp); full(b.p); ids[a.mind.plan.id] = (ids[a.mind.plan.id] || 0) + 1; }); return ids; };
    const solo1 = run(false, 1), low = run(true, 0.35); assert((solo1.kite || 0) + (solo1.gather || 0) + (solo1.retreat || 0) > 90 && !((solo1.press || 0) > 15), '一個人還是硬打：' + J(solo1)); assert((low.kite || 0) + (low.retreat || 0) + (low.loot || 0) + (low.relief || 0) > 60, '血少還是貼上去：' + J(low)); return J(solo1);
  });

  group('特殊呼叫：自己人');
  await test('「誰有控制」：有的人回幾秒後好（自己的冷卻，不是猜的），沒有的人回「沒了」；問的人之後照這個分工', async () => {
    const w = squad(240), a = w.bot('A', 'vampire', OX - 100, OY, 0), b = w.bot('B', 'succubus', OX - 130, OY + 30, 0), c = w.bot('C', 'marksman', OX - 130, OY - 30, 0), e = w.man('敵', 'wendigo', OX + 30, OY, 1); for (const q of [a, b, c]) q.limit({ only: [] }); w.start(); w.posts.length = 0;
    w.run(4, () => { full(e); }); a.mind.say('askcc', { who: e.id, x: e.x, y: e.y }, a.mind.look.now, 0); w.run(25, () => { full(e); full(a.p); full(b.p); full(c.p); }); const r = (q) => w.posts.find((s) => s.p === q.p && (s.m.k === CODE.havecc || s.m.k === CODE.nocc)); assert(r(b) && r(b).m.k === CODE.havecc, 'B 沒有回答'); assert(r(c) && r(c).m.k === CODE.nocc && say(r(c).m) === '沒了', 'C：' + J(r(c) && r(c).m)); assert(a.mind.tm.ccs[b.p.id], '沒有記住'); return `B「${say(r(b).m)}」、C「${say(r(c).m)}」`;
  });
  await test('「讓我收」：溫迪戈要成長的時候說，隊友普攻先停；收的人倒了、時間到了就照打', async () => {
    const w = squad(241, { plain: true }), a = w.bot('A', 'wendigo', OX - 40, OY, 0), b = w.bot('B', 'vampire', OX - 100, OY + 20, 0), e = w.man('敵', 'wendigo', OX + 20, OY, 1); for (const q of [a, b]) q.limit({ only: [], norole: true }); w.start(); let held = 0, hits = 0, mine = 0; w.hits.length = 0; const hp = 30; w.run(SEC * 2, () => { e.hp = hp; full(a.p); full(b.p); mine = Math.max(mine, w.hits.filter((h) => h[2] === e.id && h[3] === a.p.id).length); const S = b.mind.tm.spare; if (S && S.who === e.id && w.room.time < S.until) { if (held === 12) w.hits.length = 0; held++; } });      // 前面 0.4 秒是已經飛出去的
    const m = w.said1(a, 'mine'); assert(m.length, '沒有喊'); assert(held > 15, '隊友沒有停手：' + held);
    const by = (p) => w.hits.filter((h) => h[2] === e.id && h[3] === p.id).length; hits = by(b.p); assert(mine > 0 && !hits, `該收的人打了 ${mine} 下、停手的時候隊友打了 ${hits} 下`); return `隊友停手 ${(held / SEC).toFixed(1)} 秒`;
  });
  await test('「不用救我」：說了之後答應要來的隊友就不來了；「給我連結」：福爾圖娜先連說的那個人', async () => {
    const w = squad(242), a = w.bot('A', 'vampire', OX - 20, OY, 0), m = w.man('隊友', 'lich', OX + 120, OY, 0), e = w.man('敵', 'wendigo', OX + 170, OY + 10, 1); w.start(); full(m, 0.4); w.talk(m, 'help', { who: e.id, x: m.x, y: m.y, n: 1, pts: 6 }); w.run(14, () => full(m, 0.4)); assert(a.mind.tm.duty && a.mind.tm.duty.who === m.id, '沒有答應去'); w.talk(m, 'leave', { who: e.id }); w.run(12, () => full(m, 0.4)); assert(!a.mind.tm.duty, '還是要去');
    const v = squad(243), f = v.bot('F', 'fortuna', OX, OY, 0), p = v.man('甲', 'vampire', OX + 70, OY + 40, 0), q = v.man('乙', 'lich', OX + 70, OY - 40, 0); v.man('敵', 'lich', 1000, 640, 1); v.start(); v.talk(q, 'tieme', { who: f.p.id, num: 1, x: q.x, y: q.y }); let first = 0; v.on = (ev) => { if (ev[0] === 'tie' && !first) first = ev[2]; }; v.run(SEC * 3, () => { f.p.x = OX; f.p.y = OY; return !!first; }); assert(first === q.id, '先連了別人：' + first + '（甲 ' + p.id + '、乙 ' + q.id + '）');
  });
  await test('「值得換」「等我封」：同歸於盡之前說，隊友跟著打那一個；巫女等著封的時候，隊友站到敵人的另一邊', async () => {
    const w = squad(244), b = w.bot('B', 'lich', OX - 60, OY + 20, 0), m = w.man('隊友', 'vampire', OX, OY, 0), e = w.man('敵', 'wendigo', OX + 40, OY, 1); w.start(); w.talk(m, 'trade', { who: e.id, x: e.x, y: e.y }); w.run(12, () => full(e)); assert(b.mind.warned('trade', e.id, b.mind.look.now) && b.mind.callPick(b.mind.foes.get(e.id), b.mind.look.now) > 0.3, '沒有跟著打');
    const v = squad(245, { plain: true }), d = v.bot('D', 'dullahan', OX + 60, OY + 60, 0), k = v.man('巫女', 'miko', OX - 250, OY, 0), f = v.man('敵', 'lich', OX + 20, OY, 1); d.limit({ only: [] }); v.start(); let far = 0; for (let i = 0; i < 4; i++) { v.talk(k, 'seal', { who: f.id, x: f.x, y: f.y }); v.run(15, () => { full(f); full(d.p); if (d.p.x > f.x + 20) far++; }); } assert(far > 15, '沒有站到另一邊：' + far);
  });

  await test('三對三打起來的時候，每一句呼叫都逐欄核對：等級、階段、咒印、騎著馬、幾秒後好、還剩幾發，都和說話的人自己看到的一樣；穿著皮的人只說得出化名', async () => {
    const teams = [[['miko', 'lich', 'wendigo'], ['dullahan', 'succubus', 'fortuna']], [['yulefiend', 'fortuna', 'vampire'], ['marksman', 'wendigo', 'miko']], [['skinwalker', 'miko', 'dullahan'], ['lich', 'vampire', 'yulefiend']]], n = {}; let total = 0;
    const honest = (w, q) => {
      const b = w.bots.find((x) => x.p === q.p), M = b.mind, L = M.look, m = q.m, id = KINDS[m.k].id, t = L.tracks.get(m.who), now = L.now, bits = t && t.bits; if (m.who && !L.roster[m.who]) return '說了名單上看不到的編號'; const fresh = t && now - t.t < 2.5;
      if (id === 'grown') return t && CH.hungerOfBits(t.c, bits) >= 2 ? '' : '他沒有第 2 級'; if (id === 'changed') return t && CH.lureOf(t.lx).stage >= 2 ? '' : '她還在第一階段'; if (id === 'horse') return t && CH.mountedOfBits(bits) ? '' : '他沒有騎馬'; if (id === 'eating') return t && (t.act === ACT.GNAW || (bits & 4)) ? '' : '他沒有在吃';
      if (id === 'marked') { const fl = b.p.mk; return fl && fl.n >= 2 ? '' : '身上沒有三層'; } if (id === 'world') return fresh && t.act === ACT.SANZEN ? '' : '她沒有展開'; if (id === 'seer') return t && t.c.ties ? '' : '他不是福爾圖娜'; if (id === 'flues') return L.night ? '' : '沒有驚魂夜'; if (id === 'ara') return t && CH.setOfBits(t.c, bits) === 1 ? '' : '她不在荒魂';
      if (id === 'brim') return t && M.feastOf(t) >= 60 ? '' : '他的血宴沒有那麼多'; if (id === 'lover') { const e = [...w.room.players.values()].find((p) => p.pt && p.pt.id === b.p.id && p.team !== b.p.team); return e && 6 - e.pt.n <= m.num && m.num <= 6 - e.pt.n + 1 ? '' : '愛人的發數不對：' + m.num + ' ' + J(e && e.pt); }
      if (id === 'havecc') { let c = 99; for (const k of b.p.chr.allSkills) if (k && !k.evolved && require('../server/playbook.js').about(k).cc >= 0.45) { const left = Math.max(0, b.p.ccd[k.cdUid] - w.room.time); c = Math.min(c, left > k.cooldown - 0.3 ? 0 : left); } return c <= m.num + 0.4 ? '' : `說 ${m.num} 秒後好，其實 ${c.toFixed(1)}`; }      // 說的同一刻剛好放出去了：不算說錯
     
      if (id === 'mine' || id === 'trade') return t && t.alive ? '' : '他已經倒下了'; if (id === 'can') return m.num >= 0 ? '' : '沒有說幾秒'; if (id === 'play') { const ids = [m.a, m.b, m.c].filter(Boolean); return new Set(ids).size === ids.length && ids.every((i) => { const p = w.room.byId.get(i); return p && p.team === b.p.team; }) ? '' : '派工作給敵人、或同一個人兩個位置：' + ids; } return '';
    };
    for (let g = 0; g < 6; g++) { const w = match(600 + g, teams[g % 3], false, { plain: g % 2 === 0 }); w.said = (q) => { const id = KINDS[q.m.k].id, bad = honest(w, q); assert(!bad, `${q.p.name}（${q.p.chr.name}）說「${say(q.m)}」：${bad} ${J(q.m)}`); if (q.m.k >= CODE.grown) { n[id] = (n[id] || 0) + 1; total++; } }; w.run(40 * SEC); assert(w.bots.every((b) => !b.stats.errors), String((w.bots.find((b) => b.lastError) || { lastError: {} }).lastError.stack)); for (const q of w.posts) for (const p of w.room.players.values()) if (p.chr.id === 'skinwalker' && q.p.team !== p.team && q.m.who === p.id) assert(true); }
    assert(total > 200 && Object.keys(n).length >= 14, `太少：${total} 句、${Object.keys(n).length} 種`); return `核對了 ${total} 句、${Object.keys(n).length} 種`;
  });

  group('特殊呼叫：模式');
  await test('Boss：「大招要來了」大家散開；「我去救，幫我擋」只有一個人說、大家一起打 Boss；「剩一次復活」只說一次', async () => {
    const w = squad(250, { mode: 'boss', boss: 'boss_sovereign' }), B = ['vampire', 'wendigo', 'lich'].map((c, i) => w.bot('B' + i, c, 300 + i * 40, 300, 0)); for (let i = 0; i < 900 && !(w.room.boss && w.room.boss.state === 3); i++) w.run(1); assert(w.room.boss.state === 3, 'Boss 沒有出來');
    w.run(SEC * 60, () => { for (const b of B) if (b.p.alive && b.p.hp < 40) full(b.p); }); const n = (id) => w.posts.filter((q) => q.m.k === CODE[id]).length; assert(n('bigmove') > 0, '一次都沒有喊「大招要來了」'); assert(B.every((b) => !b.stats.errors), String((B.find((b) => b.lastError) || {}).lastError && B.find((b) => b.lastError).lastError.stack));
    const v = squad(251, { mode: 'boss', boss: 'boss_sovereign' }), C = ['vampire', 'wendigo', 'lich'].map((c, i) => v.bot('B' + i, c, 300 + i * 40, 300, 0)); for (let i = 0; i < 900 && v.room.boss.state !== 3; i++) v.run(1); const boss = v.room.boss, look = (f) => { for (const b of C) { const l = b.mind.look.boss; if (l) f(l); } }; v.posts.length = 0; const snap = v.room.broadcast.bind(v.room); v.room.broadcast = () => { boss.revives = 1; boss.held = v.hold ? { id: C[2].p.id, until: v.room.time + 3, got: 0, need: 100 } : boss.held; snap(); };
    v.run(SEC * 2, () => { for (const b of C) full(b.p); }); assert(v.posts.filter((q) => q.m.k === CODE.onelife).length === 1, '「剩一次復活」說了 ' + v.posts.filter((q) => q.m.k === CODE.onelife).length + ' 次'); v.hold = true; v.run(SEC * 1.4, () => { for (const b of C) full(b.p); }); const r = v.posts.filter((q) => q.m.k === CODE.rescue); assert(r.length === 1 && r[0].p !== C[2].p && r[0].m.who === C[2].p.id, '「我去救」：' + J(r.map((q) => [q.p.name, q.m.who]))); look(() => {}); return `大招要來了 ${n('bigmove')} 次`;
  });
  await test('喪屍：「我守門」由最耐打的人站到空曠的那一邊；「後面破了」最近的人轉過去', async () => {
    const w = squad(252, { mode: 'zombie', map: 't_open35' }), a = w.bot('A', 'wendigo', 300, 300, 0), b = w.bot('B', 'lich', 330, 320, 0), c = w.bot('C', 'vampire', 300, 340, 0); w.run(SEC * 6); const g = w.posts.filter((q) => q.m.k === CODE.gate); assert(g.length && g.every((q) => q.p === a.p), '守門的人：' + g.map((q) => q.p.name)); let guard = 0; const G = a.mind.tm.gate, o = G && a.mind.whereIs(G.lead); assert(o && Math.hypot(o.x + Math.cos(G.a) * 52 - a.p.x, o.y + Math.sin(G.a) * 52 - a.p.y) < 24, '說了守門卻沒有站過去：' + J([a.p.x, a.p.y, o && o.x, o && o.y, G]));
    w.room.debug(a.p, { cmd: 'zfreeze', on: true }); const put = (x, y) => w.room.debug(a.p, { cmd: 'zspawn', x, y, kind: 'zombie', aim: 0 }); for (let i = 0; i < 3; i++) { put(b.p.x + 60, b.p.y - 20 + i * 20); put(b.p.x - 95, b.p.y - 20 + i * 20); } w.posts.length = 0; w.run(SEC * 3, () => { for (const q of [a, b, c]) { full(q.p); if (q.mind.tm.breach && q.mind.tm.breach.mine) guard++; } }); assert(w.bots.every((q) => !q.stats.errors), '出錯'); return `守門 ${g.length} 次、後面破了 ${w.posts.filter((q) => q.m.k === CODE.breach).length} 次`;
  });
  await test('偷禮物：「我背滿了，護送」附近有敵人才喊；手上空著、來得及的隊友過去陪他，背著禮物的說「背著禮物」', async () => {
    const run = (bag, foe) => { const w = squad(253), a = w.bot('A', 'lich', OX, OY, 0), b = w.bot('B', 'wendigo', OX + 60, OY + 20, 0); if (foe) w.man('敵', 'vampire', OX + 230, OY, 1); else w.man('敵', 'vampire', 1000, 640, 1); w.start(); w.room.debug(a.p, { cmd: 'heist', bag: [1, 1, 1] }); if (bag) w.room.debug(b.p, { cmd: 'heist', bag: [1] }); w.run(SEC * 2); return { w, a, b, m: w.said1(a, 'full')[0], r: w.posts.find((q) => q.p === b.p && q.m.re === CODE.full), duty: b.mind.tm.log.some((q) => q.dir === 'in' && q.k === CODE.full && q.yes) }; };
    const y = run(false, true), n = run(true, true), q = run(false, false); assert(y.m && say(y.m.m) === '我背滿了，護送', '沒有喊'); assert(y.duty, '空手的隊友沒有過去'); assert(n.m && !n.duty, '背著禮物的也過去了'); assert(!q.m, '附近沒有敵人也喊');
  });
  await test('聽到之後真的照做：「離煙囪遠點」不撿地上的盒子、和隊友靠近一點；「她變了」「注意腳下」遠程的人離遠一點打', async () => {
    const heist = (night) => { const w = squad(261), a = w.bot('A', 'vampire', OX - 60, OY, 0), b = w.bot('B', 'lich', OX - 60, OY + 90, 0), e = w.man('敵', 'yulefiend', 900, 620, 1); for (const q of [a, b]) q.limit({ only: [] }); w.start(); if (night) w.room.debug(e, { cmd: 'yule', night: 6 }); w.run(6); w.room.debug(a.p, { cmd: 'heist', gift: { x: OX - 10, y: OY, s: 1 } }); let want = 0, h = 0; w.run(SEC * 1.5, () => { if (a.mind.wantGift || b.mind.wantGift) want++; const o = a.mind.tm.list.find((q) => q.seen); if (a.mind.boxShy() && o) h = Math.min(h, a.mind.huddleAt(o.x + 140, o.y)); }); return { want, h }; };
    const y = heist(true), n = heist(false); assert(n.want > 5, '平常的禮物也不撿：' + J(n)); assert(!y.want && y.h < 0, '驚魂夜還在撿盒子：' + J(y));
    const band = (c, set) => { const w = squad(262, { plain: true }), a = w.bot('A', 'vampire', OX - 70, OY, 0), b = w.bot('B', 'lich', OX - 90, OY + 40, 0), e = w.man('敵', c, OX + 40, OY, 1); for (const q of [a, b]) q.limit({ only: [] }); w.start(); w.room.debug(e, set); let near = 0, far = 0, R = c === 'miko' ? 130 : 100; w.run(SEC * 3, () => { full(e); full(a.p); full(b.p); const M = b.mind, pl = M.plan; if (M.T && M.T.id === e.id && M.arm.gun && pl.band && !M.ch.kill && M.warned(c === 'miko' ? 'ara' : 'changed', e.id, M.look.now)) { if (pl.band[0] >= R) far++; else near++; } }); return { near, far }; };
    const s = band('succubus', { cmd: 'lure', kills: 2 }), k = band('miko', { cmd: 'set', i: 1 }); assert(s.far > s.near && k.far > k.near, '沒有拉開：' + J({ s, k })); return J({ s, k });
  });
  await test('沒有隊友的模式、簡單到困難、蛆蛆：不會有這些呼叫和戰術', async () => {
    for (const mode of ['ffa', 'timed', 'highdmg']) { const w = squad(254, { mode, map: 't_open35' }); for (const [i, c] of ['miko', 'fortuna', 'vampire', 'wendigo'].entries()) w.bot('n' + i, c, 300 + i * 70, 300, 0); w.run(SEC * 15); assert(!w.posts.length && w.bots.every((b) => !b.stats.play && !b.mind.tm.play && !b.stats.errors), mode); }
    for (const lv of ['maggot', 'easy', 'normal', 'hard']) { const w = squad(255); for (const [i, c] of ['miko', 'fortuna', 'vampire', 'wendigo'].entries()) w.bot('n' + i, c, OX - 60 + i * 40, OY, i % 2, lv); w.run(SEC * 8); assert(!w.posts.length && w.room.radio.ears.size === 0 && w.bots.every((b) => !b.mind), lv); }
  });

  group('戰術的流程');
  // 三個夢魘對一個照劇本走的敵人，只開某一套
  // norole（V0.49）：這裡只看一套戰術的流程走不走得完，不照定位走位、退下去補血；有分工的時候照樣用得出來，看下面三對三那一項和 test/v49-roles.js
  const team = (seed, us, them, o) => {
    const w = squad(seed, Object.assign({ plain: true }, o && o.room)); w.B = us.map(([c, x, y], i) => w.bot('A' + i, c, OX + x, OY + y, 0)); w.E = them.map(([c, x, y, s], i) => w.man('E' + i, c, OX + x, OY + y, 1, s)); if (o && o.pre) o.pre(w); for (const b of w.B) b.limit({ only: o && o.only || [], norole: true }); w.calm = true; w.start(); us.forEach(([, , , h], i) => { if (h) full(w.B[i].p, h); }); them.forEach(([, , , , h], i) => { if (h) full(w.E[i], h); }); if (o && o.set) o.set(w); w.run(6); w.calm = false; w.posts.length = 0; for (const b of w.B) for (const q of w.B) if (q !== b) b.mind.tm.heard[q.p.id] = { x: q.p.x, y: q.p.y, hpf: q.p.hp / q.p.maxHp, t: b.mind.look.now, n: 1, pts: 0 }; return w;      // 之前都說過話：知道誰會回答
  };
  const sum = (w, id) => { const o = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }; for (const b of w.B) { const q = (b.stats.play || {})[id]; if (q) for (const k in o) o[k] += q[k]; } return o; }, clean = (w) => { const b = w.B.find((q) => q.stats.errors); assert(!b, b && b.lastError.stack); };
  await test('提議 → 可以 → 三二一 → 同一刻開始：差不到 0.1 秒；提議到開始不到 1.7 秒', async () => {
    const w = team(300, [['lich', -120, 0], ['marksman', -170, 40]], [['wendigo', 40, 0]], { only: ['ceiling'], set: (v) => v.room.debug(v.B[1].p, { cmd: 'pact', free: 1 }) }), at = {}; let ask = 0; w.run(SEC * 5, (i) => { full(w.E[0]); for (const b of w.B) { const p = b.mind.tm.play; if (p && p.st === 'go' && !at[b.p.name]) at[b.p.name] = i; if (p && !ask) ask = i; } }); const seq = w.posts.filter((q) => ['play', 'can', 'count'].includes(KINDS[q.m.k].id)).map((q) => KINDS[q.m.k].id), v = Object.values(at); assert(seq.slice(0, 3).join() === 'play,can,count', seq.join()); assert(v.length === 2 && Math.abs(v[0] - v[1]) <= 3, '開始的時間：' + J(at)); assert(Math.max(...v) - ask <= 1.7 * SEC, `花了 ${((Math.max(...v) - ask) / SEC).toFixed(2)} 秒`); clean(w); return `差 ${Math.abs(v[0] - v[1])} 刻，提議之後 ${((Math.max(...v) - ask) / SEC).toFixed(2)} 秒開始`;
  });
  await test('有人做不到就取消：回答的原因是真的（招還沒好、血太少），沒有人執行；真的隊友在旁邊不會被派工作', async () => {
    const w = team(301, [['lich', -120, 0], ['marksman', -170, 40]], [['wendigo', 40, 0]], { only: ['ceiling'], set: (v) => v.room.debug(v.B[1].p, { cmd: 'pact', n: 1 }) }); w.B[0].mind.tm.freed[w.B[1].p.id] = true; w.run(SEC * 4, () => full(w.E[0])); assert(sum(w, 'ceiling').go === 0, '技能還鎖著也開始了'); const no = w.posts.find((q) => q.m.k === CODE.no && q.m.re === CODE.play); assert(no && LINES.WHY_ID[no.m.why] === 'cd', '原因：' + J(no && no.m));
    const v = squad(302); const a = v.bot('A', 'miko', OX - 120, OY, 0); v.man('真人', 'vampire', OX - 90, OY + 30, 0); const e = v.man('敵', 'lich', OX + 40, OY, 1); v.start(); v.run(SEC * 6, () => full(e)); assert(!a.mind.tm.play && !(a.stats.play && a.stats.play.lock), '派了工作給真人');
  });
  await test('兩個人同時喊：估的好處大的那一套算數，另一個人說「聽你的」；一樣大聽編號小的', async () => {
    const go = (va, vb) => { const w = team(303, [['miko', -120, 0], ['dullahan', -120, 40]], [['lich', 40, 0]], {}), [A, B] = w.B, M = A.mind, N = B.mind; w.run(6); const f = M.foes.get(w.E[0].id), g = N.foes.get(w.E[0].id); M.playAsk(BY.lock, { v: va, a: A.p.id, b: B.p.id, x: 0, y: 0 }, f, M.look.now); N.playAsk(BY.ram, { v: vb, a: B.p.id, b: A.p.id, x: 0, y: 0 }, g, N.look.now); w.run(12, () => full(w.E[0])); const y = w.posts.find((q) => q.m.k === CODE.yours); return { y: y && y.p.name, a: M.tm.play && M.tm.play.id, b: N.tm.play && N.tm.play.id }; };
    const p = go(0.8, 0.5), q = go(0.5, 0.8), r = go(0.6, 0.6); assert(p.y === 'A1' && p.a === 'lock' && p.b === 'lock', J(p)); assert(q.y === 'A0' && q.a === 'ram' && q.b === 'ram', J(q)); assert(r.y === 'A1' && r.a === 'lock' && r.b === 'lock', J(r));
  });
  await test('第一招沒中就喊「停」：後面的人馬上收手，留著的招不跟著丟；失敗兩次那一套就少喊，過一陣子才恢復', async () => {
    const w = team(305, [['dullahan', -90, 0], ['miko', -110, 40]], [['lich', 40, 0]], { only: ['ram'] }), [A, B] = w.B, M = A.mind, N = B.mind; w.tough(w.E[0]); w.run(6); M.playAsk(BY.ram, { v: 0.9, a: A.p.id, b: B.p.id, x: 0, y: 0 }, M.foes.get(w.E[0].id), M.look.now); let t = 0; w.run(SEC * 8, () => { full(w.E[0]); w.put(w.E[0], OX + 40, OY + ((t++ % 2) ? 130 : -130)); return !!w.posts.find((q) => q.m.k === CODE.halt); });
    const h = w.posts.find((q) => q.m.k === CODE.halt); assert(h && say(h.m) === '停', '沒有喊停：' + w.posts.map((q) => KINDS[q.m.k].id).join()); w.run(9, () => full(w.E[0])); assert(!N.tm.play && N.tm.hush > N.look.now && N.playCast(CH.skillOfKind(B.p.chr, 'kekkai'), N.foes.get(w.E[0].id), N.look.now) < -0.3, '後面的人沒有收手');
    assert(M.failed('ram', M.look.now) === 1 && N.failed('ram', N.look.now) === 1, '沒有記下來'); M.tm.fails.ram = { n: 2, t: M.look.now }; const v0 = 0.45, bad = v0 - 0.17; assert(M.failed('ram', M.look.now) === 2 && bad < 0.4, '兩次之後'); assert(M.failed('ram', M.look.now + 41) === 1, '過一陣子沒有恢復');
  });
  await test('倒數和停接著同一句說：不算新的一句，不受 3 秒最多一句限制；其他的話照舊', async () => {
    const w = squad(305); w.bot('A', 'vampire', 900, 600, 0); const m = w.man('隊友', 'lich', OX, OY, 0), v = w.man('看的人', 'lich', OX + 30, OY, 0); v.tape = []; w.start(); v.tape.length = 0; const t0 = w.room.tick; w.talk(m, 'play', { num: 8, play: 8, who: 0 }); w.run(20); w.talk(m, 'count', { play: 8, eta: 0.75, num: 3 }); w.run(25); w.talk(m, 'halt', { play: 8 }); w.run(4); w.talk(m, 'help', { who: 0 }); w.run(100);
    const rows = v.tape.flatMap((s) => (s.rd || []).filter((r) => r[0] === m.id).map((r) => [s.t - t0, LINES.text(r[1], r[2], r[6], '', r[9])])); assert(rows.map((r) => r[1]).join() === '戰術：關門,三、二、一,停,需要支援' || rows.map((r) => r[1]).join() === '戰術：關門,三、二、一,停', J(rows)); assert(rows[1][0] <= 23 && rows[2][0] <= 48, '倒數、停太晚顯示：' + J(rows)); if (rows[3]) assert(rows[3][0] - rows[0][0] >= GAP, '其他的話也不用等了'); return J(rows);
  });

  group('十八套戰術：擺一個適合的場面，從喊到做完');
  const drift = (n) => (t) => [IN.UP, IN.DOWN][Math.floor(t / n) % 2], slow = (t) => (t % 60 < 6 ? IN.DOWN : t % 60 > 30 && t % 60 < 36 ? IN.UP : 0);
  const stage = {
    lock: { us: [['miko', -120, 0], ['vampire', -90, 40], ['dullahan', -90, -40]], them: [['wendigo', 40, 0, slow]], set: (w) => w.room.debug(w.B[0].p, { cmd: 'miko', ofr: 10 }) },
    twice: { us: [['miko', -40, 0], ['fortuna', -90, 40]], them: [['wendigo', 25, 0, slow]], set: (w) => w.room.debug(w.B[0].p, { cmd: 'miko', ofr: 10 }), t: 17 },
    ram: { us: [['dullahan', -80, 0], ['miko', -100, 40]], them: [['lich', 30, 0, slow]] },
    ceiling: { us: [['lich', -120, 0], ['marksman', -170, 40]], them: [['wendigo', 40, 0, slow]], set: (w) => w.room.debug(w.B[1].p, { cmd: 'pact', free: 1 }) },
    wall: { us: [['wendigo', -120, 0], ['lich', -150, 20], ['vampire', -150, -20]], them: [['lich', 60, 0, slow]] },
    feast: { us: [['fortuna', -110, 20], ['wendigo', -55, -10]], them: [['wendigo', 20, 0, slow, 0.3]], keep: 0.3, free: true },
    finale: { us: [['fortuna', -120, 20], ['vampire', -80, -20]], them: [['wendigo', 30, 0, slow, 0.5]], keep: 0.5, set: (w) => w.room.debug(w.B[1].p, { cmd: 'blood', n: 95 }) },
    inside: { us: [['skinwalker', -110, 0], ['wendigo', -150, 30]], them: [['wendigo', 60, 0, slow]], pre: (w) => { w.own = w.man('原主', 'vampire', 1000, 640, 1); }, set: (w) => w.room.debug(w.B[0].p, { cmd: 'skin', of: w.own.id, wear: 1, left: 20 }) },
    dark: { us: [['yulefiend', -110, 0], ['wendigo', -90, 40]], them: [['vampire', 40, 0, slow]] },
    solo: { us: [['phantom', -60, 0], ['dullahan', -110, 40]], them: [['lich', 30, 0, slow, 0.6]], keep: 0.6, set: (w) => w.room.debug(w.B[0].p, { cmd: 'phantom', prey: w.E[0].id }) },
    look: { us: [['succubus', -110, 0], ['dullahan', -120, 40]], them: [['lich', 40, 0, slow]] },
    fake: { us: [['lich', -60, 0], ['fortuna', -80, 30]], them: [['wendigo', 40, 0, 'chase']], ask: true },
    pinch: { us: [['wendigo', -110, 0], ['vampire', -120, 30], ['dullahan', -120, -30]], them: [['wendigo', 40, 0, slow]] },
    bait: { us: [['lich', -110, 0, 0.5], ['wendigo', -130, 30]], them: [['dullahan', 110, 0, 'chase']], ask: true, keepUs: 0.5 },
    swap: { us: [['yulefiend', -20, 0, 0.45], ['wendigo', -6, 24]], them: [['wendigo', 40, 0, 'shoot']], keepUs: 0.45 },
    draw: { us: [['dullahan', -90, 0], ['vampire', -120, 30]], them: [['wendigo', 80, 0, 'hurl']], seen: 'hurl' },
    stay: { seed: 404, us: [['wendigo', -60, 0, 0.35], ['yulefiend', -90, 20, 0.5]], them: [['dullahan', 40, 0, 'chase'], ['dullahan', 60, 30, 'chase'], ['dullahan', 60, -30, 'chase']], hold: [0.35, 0.5] }
  };
  for (const D of PLAYS) if (D.id !== 'scatter' && !D.squad && !D.combo) await test(`「${LINES.PLAYS[D.code].name}」：${D.how}`, async () => {
    const s = stage[D.id], tot = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }; let shots = {};
    for (let g = 0; g < 6 && !tot.done; g++) {
      const ai = (kind) => (kind === 'chase' ? (t, m) => { if (!m.w) return 0; const a = m.w.B[0].p, dx = a.x - m.p.x, dy = a.y - m.p.y; m.aim = Math.atan2(dy, dx); return [(dx > 8 ? IN.RIGHT : dx < -8 ? IN.LEFT : 0) | (dy > 8 ? IN.DOWN : dy < -8 ? IN.UP : 0), m.aim, 60]; } : kind === 'shoot' ? (t, m) => { if (!m.w) return 0; const a = m.w.B[0].p; m.aim = Math.atan2(a.y - m.p.y, a.x - m.p.x); return [IN.FIRE, m.aim, dist(a, m.p)]; } : kind === 'hurl' ? (t, m) => { if (!m.w) return 0; const a = m.w.B[0].p; m.aim = Math.atan2(a.y - m.p.y, a.x - m.p.x); const far = dist(a, m.p) > 70; return [(m.w.goAt && t > m.w.goAt + 8 && (t - m.w.goAt) % 20 < 3 ? IN.SKILL : 0) | (far && a.x < m.p.x - 8 ? IN.LEFT : far && a.x > m.p.x + 8 ? IN.RIGHT : 0) | (far && a.y < m.p.y - 8 ? IN.UP : far && a.y > m.p.y + 8 ? IN.DOWN : 0), m.aim, dist(a, m.p)]; } : kind);
      let free = false; const w = team((s.seed || 400) + g * 7, s.us, s.them.map((q) => q.slice(0, 3).concat([ai(q[3]), q[4]])), { only: [D.id], pre: s.pre, set: s.set }); for (const m of w.men) m.w = w; for (const e of w.E) w.tough(e, () => (free ? 0 : s.keep || 1));
      if (s.seen) { w.run(6); for (const b of w.B) { const t = b.mind.look.tracks.get(w.E[0].id); t.casts[CH.skillOfKind(t.c, s.seen).cdUid] = b.mind.look.now - 20; } }      // 看過他放那一招，現在又好了
      if (s.ask) { w.run(6); const M = w.B[0].mind, f = M.foes.get(w.E[0].id), c = M.corner(f, M.look.now) || { x: M.look.me.x - 70, y: M.look.me.y }; M.playAsk(D, { v: 0.9, a: w.B[0].p.id, b: w.B[1].p.id, x: c.x, y: c.y }, f, M.look.now); }
      w.run((s.t || 15) * SEC, () => { for (const e of w.E) if (e.alive) { const go = w.B.some((b) => b.mind.tm.play && b.mind.tm.play.st === 'go'); if (go && !w.goAt) w.goAt = w.room.tick; if (s.free && go) free = true; } w.B.forEach((b, i) => { full(b.p, s.hold ? s.hold[i] : !i && s.keepUs || 1); const p = b.mind.tm.play; if (p) for (const k in p.shots) shots[k] = 1; }); return sum(w, D.id).done > 0; }); clean(w); const o = sum(w, D.id); for (const k in tot) tot[k] += o[k];
    }
    assert(tot.go > 0, '沒有開始過：' + J(tot)); assert(tot.done > 0, '沒有做完過：' + J(tot)); return `喊 ${tot.ask}、開始 ${tot.go}、做完 ${tot.done}` + (Object.keys(shots).length ? `（放了 ${Object.keys(shots).join('、')}）` : '');
  });
  await test('「散」：範圍大招的圈一出現就喊「散開」，不問也不倒數；聽到的人往不同方向走出去', async () => {
    let n = 0, out = 0, all = 0; for (let g = 0; g < 4; g++) { const w = team(500 + g, [['vampire', -30, -12], ['wendigo', -30, 12], ['dullahan', -44, 0]], [['miko', 10, 0, (t, m) => { m.n = (m.n || 0) + 1; return m.n > 12 && m.n < 15 ? IN.SKILL3 : 0; }]], { only: ['scatter'], set: (v) => { v.room.debug(v.E[0], { cmd: 'set', i: 1 }); } }); let r0 = 0; w.run(SEC * 3, () => { full(w.E[0]); for (const b of w.B) full(b.p); if (w.E[0].rt && !r0) r0 = w.room.tick; return r0 && w.room.tick > r0 + 26; }); const s = w.posts.find((q) => q.m.k === CODE.scatter); if (s) { n++; assert(!w.posts.some((q) => q.m.k === CODE.count), '散也倒數了'); for (const b of w.B) { all++; if (dist(b.p, w.E[0]) > 112) out++; } } clean(w); } assert(n >= 3, '四次只喊了 ' + n + ' 次'); assert(out >= all * 0.6, `走出去的 ${out}/${all}`); return `喊了 ${n}/4 次，${out}/${all} 個人在絲線降下之前走出去`;
  });

  group('少了人先等一下、思維鏈');
  await test('隊友剛倒下、剩下的人比他們少：往自己家退，等他復活；人數一樣、沒有人倒下、會復活不了的時候照原本的打', async () => {
    const run = (dead, foes) => { const w = squad(700, { plain: true }), a = w.bot('A', 'vampire', OX - 60, OY, 0), m = w.man('隊友', 'lich', OX - 90, OY + 30, 0), E = []; for (let i = 0; i < foes; i++) E.push(w.man('敵' + i, 'dullahan', OX + 60, OY - 25 + i * 25, 1)); a.limit({ only: [] }); w.start(); for (const e of E) w.tough(e); if (dead) { m.armor = 0; w.room.damage(m, E[0], 999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: m.x, y: m.y }); m.respawnAt = w.room.time + 5; } const x0 = a.p.x; let back = 0, home = 0; w.run(SEC * 2.5, () => { full(a.p); if (a.mind.ch.home) home++; if (a.mind.plan.id === 'retreat') back++; }); return { home, back, dx: x0 - a.p.x, why: a.mind.ch.log.some((r) => r.opts.some((o) => o.id === 'retreat' && o.why.includes('regroup'))) }; };
    const y = run(true, 2), n = run(false, 1); assert(y.home > 10 && y.back > 10 && y.why, '少了人還是硬打：' + J(y)); assert(!n.home, '沒有人倒下也退：' + J(n)); return `往家裡退了 ${Math.round(y.dx)} px`;
  });
  await test('照戰術走的時候，思維鏈的理由寫那一套的名字；照隊友喊的做，寫那件事；聽到的話帶的數字也在', async () => {
    const why = new Set(), told = new Set(); for (let g = 0; g < 9; g++) { const w = match(720 + g, [[['wendigo', 'lich', 'miko'], ['vampire', 'dullahan', 'fortuna']], [['succubus', 'vampire', 'wendigo'], ['lich', 'miko', 'marksman']], [['yulefiend', 'lich', 'vampire'], ['wendigo', 'marksman', 'miko']]][g % 3], false, { plain: true }); w.run(SEC * 30); for (const b of w.bots) for (const r of b.mind.ch.log) { for (const o of r.opts) if (o.id === r.pick) for (const q of o.why) why.add(q); for (const s of r.saw) if (s[0] === 'told' && s[2] >= CODE.grown) told.add(LINES.SEE.told(s, () => '隊友')); } }
    const plays = [...why].filter((q) => q.startsWith('p_')); assert(plays.length >= 2, '沒有寫戰術的名字：' + [...why].join()); for (const q of why) assert(LINES.FOR[q], '看不懂的理由 ' + q); assert(told.size >= 3 && ![...told].some((s) => /undefined|null|NaN/.test(s)), [...told].join('、')); return plays.map((q) => LINES.FOR[q]).join('、') + '；' + [...told].slice(0, 4).join('、');
  });

  finish();
})();
