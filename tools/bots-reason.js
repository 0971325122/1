'use strict';
/*
 * PIXEL ARENA - 量「推理模式」用的工具（第 1 批）。不開伺服器、不接網路，在 Node 裡讓夢魘互打。寫法和 tools/bots.js 一樣：亂數有種子，同一條指令每次結果都一樣。
 *
 *   node tools/bots-reason.js peek <角色[/角色]> [種子 1] [幾場 1] [模式 duel|ffa|team]
 *       印出幾場裡每一題推理的完整記錄（文字，和「推理板」上看到的一樣）。
 *   node tools/bots-reason.js duel <角色,…|all> [每組場數 200] [種子 1] [A on] [B off]
 *       單挑：A（開啟推理）對 B（關閉推理）的勝率。模式可以寫 on、off、shadow（照樣推理但結論不拿來用）。
 *   node tools/bots-reason.js ffa [人數 6] [場數 60] [種子 1] [秒數 120] [A on] [B off]
 *       混戰：一半的人開啟、一半關閉（角色兩兩相同），比哪一邊擊倒多。勝率 = 開啟那一邊擊倒比較多的場數 ÷ 分出勝負的場數。
 *   三對三用原本的工具： node tools/bots.js team nightmare nightmare+reason:off 400 last
 *   node tools/bots-reason.js calib [場數 120] [種子 1]
 *       機率準不準：單挑、混戰、三對三各打一批，把每一題照「說自己有幾成把握」分組，看實際猜對幾成。兩種算法都印：
 *         自己驗證   夢魘自己後來看到的結果（猜對、猜錯；沒機會驗證的不算）
 *         對答案     工具直接看房間裡真正的情況（只有這裡看得到，夢魘看不到）。怎麼對答案寫在 truthOf。
 *   node tools/bots-reason.js cost [人數 6] [秒數 120] [種子 1]
 *       推理花多少時間：每一小段平均、最慢幾微秒；每一刻整個房間最多幾名夢魘在算（應該是 1）；多久有結論。
 *   node tools/bots-reason.js react [次數 72]
 *       閃避反應：別人朝他出招的那一刻，他正在推理（第一小段剛算完）和沒有在推理，操作各晚幾刻才開始不一樣。
 * 最多同時開 4 個行程（環境變數 PAR 可以改）。
 */
const path = require('path');
const { spawn } = require('child_process');
const HERE = path.join(__dirname, '..');
const G = {
  CFG: require(path.join(HERE, 'shared/config.js')), MAPS: require(path.join(HERE, 'shared/maps.js')), CH: require(path.join(HERE, 'shared/characters.js')), W: require(path.join(HERE, 'shared/weapons.js')),
  Bots: require(path.join(HERE, 'server/bots.js')), Room: require(path.join(HERE, 'server/room.js')).Room, Lv: require(path.join(HERE, 'server/botlevels.js')), L: require(path.join(HERE, 'shared/lines.js'))
};
const Team = require('./bots-team.js');
const RATE = G.CFG.TICK_RATE, LIMIT = 90;
const seeded = (seed) => { let s = seed >>> 0; const f = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return f; };
const everyone = () => G.CH.list.filter((c) => !c.test && !c.npc && !c.retired).map((c) => c.id);      // 和 tools/bots.js 一樣：13 個正式角色
function gearOf(c, i) { const l = G.Bots.ARCHETYPES.filter((a) => a.c === c), a = l.length ? l[i % l.length] : { t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }; return G.W.Loadout.normalize({ c, t: a.t, e: Object.assign({}, a.e) }, { testChars: true }); }
// 模式：on、off、shadow；on-cast-trap = 開啟，但是 cast、trap 這兩個地方不照結論改（找哪一樣有用的時候用；名字見 server/mind-reason.js 的 skip）
const setMode = (b, m) => { if (!b.reason) return b; const [id, ...no] = m.split('-'), skip = {}; for (const k of no) skip[k] = true; b.reason(id !== 'off', id === 'shadow', skip); return b; };

// ------------------------------------------------------------------ 對答案（只有工具看得到房間；夢魘拿不到這些）
/*
 * 結論出來的那一刻，真正的情況是哪一個假設。看不出來的回傳 ''（不列入「對答案」那一張表）。
 *   where   他真正的位置離哪一個猜的位置最近（150 px 內）；他其實在我身邊 210 px 內 = 繞過來；都不是 = 我沒想到的情況
 *   kit     那一招真正的冷卻：0.3 秒內好 = 好了、2.5 秒內 = 快好了、其他 = 還在冷卻
 *   who     那個編號是不是皮行者的化名
 *   aware   他（也是夢魘的時候）的大腦這半秒有沒有看到我
 *   intent  他（也是夢魘的時候）現在的計畫：退 = 想逃、引 = 想引我過去、等招 = 在等技能、打 = 想跟我硬打、去找隊友 = 在等同伴
 *   trap    我看不到的敵人有沒有在他要帶我去的地方 260 px 內（有 = 有人埋伏）；沒有的話，他的計畫是引、等招 = 等我進去放招，其他 = 不是陷阱
 *   team    敵隊真正的位置：有人在我背後 450 px 內而且我看不到 = 有人繞後；兩個以上圍著我一個落單的隊友 = 抓落單的；兩個以上站在一起（230 px 內）、離我 520 px 內 = 抱團推過來；
 *           活著的都離我 600 px 以上 = 守著等我們過去；都不是 = 看不出來
 */
const FLEE = { retreat: 1, kite: 1, evade: 1, deny: 1 }, STALL = { bait: 1, wait: 1, feint: 1, stay: 1, probe: 1 }, LURE = { lure: 1, fake: 1, lurk: 1 }, MATES = { gather: 1, follow: 1, aid: 1, escort: 1, relief: 1 };
function truthOf(room, o, all, c) {
  const me = o.p, M = o.b.mind, now = room.time, real = (id) => { const p = room.byId.get(id); if (p) return p; for (const q of room.players.values()) if (q.wr && q.wr.alias === id) return q; return null; };
  const t = c.who ? real(c.who) : null, tb = t ? all.find((x) => x.p === t) : null, tm = tb && tb.b.mind ? tb.b.mind : null;
  if (c.q === 'who') return t ? (t.wr && t.wr.alias === c.who ? 'skin' : 'real') : '';
  if (c.q === 'team') {
    const foes = all.filter((x) => x.p.alive && x !== o && !room.ally(x.p, me)), mates = all.filter((x) => x.p.alive && x !== o && room.ally(x.p, me)), d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y); if (foes.length < 1 || c.fa === undefined) return '';
    for (const x of foes) { const tr = M.look.tracks.get(x.p.wr ? x.p.wr.alias : x.p.id); if (tr && tr.seen) continue; let a = Math.atan2(x.p.y - me.y, x.p.x - me.x) - c.fa; a = Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); if (a > 1.9 && d(x.p, me) < 450) return 'flank'; }
    for (const y of mates.concat([o])) { if (mates.concat([o]).some((z) => z !== y && d(z.p, y.p) < 220)) continue; if (foes.filter((x) => d(x.p, y.p) < 250).length >= 2) return 'pick'; }
    for (const x of foes) for (const y of foes) if (x !== y && d(x.p, y.p) < 230 && Math.min(d(x.p, me), d(y.p, me)) < 520) return 'group';
    if (foes.every((x) => d(x.p, me) > 600)) return 'turtle';
    return '';
  }
  if (!t || !t.alive) return '';
  if (c.q === 'where') { if (Math.hypot(t.x - me.x, t.y - me.y) < 210) return 'flank'; let b = 'other', bd = 150; for (const h of c.hyps) if (h.x !== undefined && h.id !== 'flank') { const d = Math.hypot(h.x - t.x, h.y - t.y); if (d < bd) { bd = d; b = h.id; } } return b; }
  if (c.q === 'kit') { const K = G.CH.skillByUid(t.chr, c.uid); if (!K) return ''; const left = (t.ccd[K.cdUid === undefined ? K.uid : K.cdUid] || 0) - now; return left <= 0.3 ? 'ready' : left <= 2.5 ? 'soon' : 'spent'; }
  if (c.q === 'aware') { if (!tm) return ''; const f = tm.foes.get(me.id) || [...tm.foes.values()].find((x) => x.t && x.t.id === (me.wr ? me.wr.alias : me.id)); return f && f.t.seen && now - f.t.t < 0.5 ? 'knows' : 'unaware'; }
  if (c.q === 'intent') { if (!tm) return ''; const id = tm.plan.id; return FLEE[id] ? 'flee' : LURE[id] ? 'lure' : STALL[id] ? 'stall' : MATES[id] ? 'mates' : id === 'roam' || id === 'hunt' || id === 'loot' ? '' : 'fight'; }
  if (c.q === 'trap') {
    for (const x of all) { if (x === o || x.p === t || !x.p.alive || (room.ally && room.ally(x.p, me))) continue; const tr = M.look.tracks.get(x.p.wr ? x.p.wr.alias : x.p.id); if (tr && tr.seen) continue; if (Math.hypot(x.p.x - c.X, x.p.y - c.Y) < 260 || Math.hypot(x.p.x - me.x, x.p.y - me.y) < 260) return 'ambush'; }
    return tm && (LURE[tm.plan.id] || STALL[tm.plan.id]) ? 'snare' : 'real';
  }
  return '';
}
// 接上一個夢魘：每一題結束的時候記一筆（sink）。結論出來的那一刻順便對答案
function tap(room, o, all, sink) {
  const M = o.b.mind; if (!M || !M.rs) return; const pick = M.reasonPick, end = M.reasonEnd;
  M.reasonPick = function (c, D, f, now) { pick.call(this, c, D, f, now); c.took = now - c.t; try { c.real = truthOf(room, o, all, c); } catch (e) { c.real = ''; } };
  M.reasonEnd = function (c, how, now) { const was = c.end; end.call(this, c, how, now); if (!was && c.end) sink({ q: c.q, trig: c.trig, st: c.st, conf: c.conf, top: c.top, how, real: c.real || '', pick: c.pick, by: c.how, late: c.late ? 1 : 0, slices: c.slices, waited: c.waited, took: c.took || 0, n: c.clues.length, tested: c.tested ? 1 : 0 }); };
}

// ------------------------------------------------------------------ 把一筆記錄變成文字（和推理板一樣的內容）
function show(c, look) {
  const R = G.L.REASON, n = (id) => { const r = look.roster[id]; return r ? r.name : '#' + id; }, k = (id, uid) => { const r = look.roster[id], t = look.tracks.get(id), ch = (r && r.c) || (t && t.c), s = ch ? G.CH.skillByUid(ch, uid) : null; return s ? s.name : '那一招'; };
  const out = [], H = R.HYP[c.q] || {};
  out.push(`#${c.n} [${c.t.toFixed(1)}s] ${R.Q[c.q]}${c.who ? '（' + n(c.who) + '）' : ''}　起因：${R.TRIG[c.trig]}${c.late ? '　※時間到' : ''}${c.lite ? '　※少推一步' : ''}`);
  for (const q of c.clues) out.push(`   線索 ${R.SRC[q.s]} ${String(q.w).padStart(3)}%　${R.CLUE[q.c] ? R.CLUE[q.c](q.a, n, k) : '??' + q.c}${q.up ? '　→ 支持「' + H[q.up] + '」' : ''}${q.dn ? '　不利「' + H[q.dn] + '」' : ''}${q.own ? '　★角色特色' : ''}`);
  for (const h of c.hyps) out.push(`   假設 ${(H[h.id] || h.id).padEnd(10, '　')} ${h.path.map((p) => p + '%').join(' → ')}`);
  if (c.anti) out.push(`   找矛盾：「${R.CLUE[c.anti[0]] ? R.CLUE[c.anti[0]](c.clues[c.anti[5]].a, n, k) : c.anti[0]}」讓「${H[c.anti[1]]}」${c.anti[2]}% → ${c.anti[3]}%${c.anti[4] ? '（被推翻）' : ''}`); else if (c.st >= 3) out.push(`   找矛盾：${c.tested ? '檢查過，沒找到反證' : '沒有東西可以檢驗（把握最多算 85%）'}`);
  for (const a of c.acts) out.push(`   做法 ${R.ACT[a.id].padEnd(9, '　')} → ${R.REPLY[a.r] || ''} → ${R.NEXT[a.n] || '—'}　　照最可能 ${a.top}　期望 ${a.ev}　猜錯最慘 ${a.worst}`);
  if (c.pick) out.push(`   結論：${H[c.top]}（把握 ${c.conf}%）→ ${R.ACT[c.pick]}　［${R.HOW[c.how]}］`);
  if (c.test) out.push(`   先說好：看到「${R.TEST[c.test[0]] ? R.TEST[c.test[0]](c.test.slice(1), n, k) : c.test[0]}」代表猜錯`);
  if (c.end) out.push(`   結果：${R.END[c.end.how]}${c.end.truth && c.end.how === 'wrong' ? '，其實是「' + (H[c.end.truth] || c.end.truth) + '」' : ''}${c.end.fix ? ' → 改成' + R.ACT[c.end.fix] : ''}（${c.end.t} 秒後）${c.real !== undefined && c.real ? '　［對答案：' + (H[c.real] || c.real) + '］' : ''}`);
  return out.join('\n');
}

// ------------------------------------------------------------------ 單挑
function duel(ma, mb, ca, cb, seed, g, swap, sink, each) {
  const R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = G.MAPS.order.filter((id) => id !== 'tokyo' && id !== 'trench'), room = new G.Room('duel', { maxPlayers: 8, mode: 'ffa', map: maps[Math.floor(S() * maps.length)], hooks: {}, testHooks: true });
  const sp = room.map.spawns, i = Math.floor(S() * sp.length); let j, t = 0; do { j = Math.floor(S() * sp.length); } while (++t < 200 && (j === i || Math.hypot(sp[i].x - sp[j].x, sp[i].y - sp[j].y) < 160));
  const kit = Math.floor(S() * 6), at = swap ? [sp[j], sp[i]] : [sp[i], sp[j]], order = swap ? [1, 0] : [0, 1], P = [], B = [], all = [];
  for (const k of order) { const p = room.addPlayer({ id: 'duel' + k, emit() {} }, k ? 'B' : 'A', { loadout: gearOf(k ? cb : ca, kit) }); p.x = at[k].x; p.y = at[k].y; if (room.carPlace) room.carPlace(p); P[k] = p; B[k] = setMode(G.Lv.make(room, p, 'nightmare', R), k ? mb : ma); all[k] = { p, b: B[k], side: k }; }
  if (sink) for (const o of all) tap(room, o, all, (r) => { r.side = o.side; r.mode = 'duel'; sink(r, o); });
  const errs = () => (B[0].stats.errors || 0) + (B[1].stats.errors || 0);
  for (let n = 0; n < LIMIT * RATE; n++) {
    for (const k of order) B[k].tick();
    room.step(); let d0 = false, d1 = false;
    for (const e of room.events) { if (e[0] === 'hit') { if (e[1] === P[0].id) B[0].hurt(e[2]); else if (e[1] === P[1].id) B[1].hurt(e[2]); } if (e[0] === 'die') { if (e[1] === P[0].id) d0 = true; if (e[1] === P[1].id) d1 = true; } }
    room.broadcast(); if (each) each(room, all, n);
    if (d0 || d1) return { r: d0 && d1 ? 'draw' : d1 ? 'win' : 'lose', t: n / RATE, errs: errs(), all, room };
  }
  return { r: 'out', t: LIMIT, errs: errs(), all, room };
}
// ------------------------------------------------------------------ 混戰：一半開、一半關（第 i 個和第 i + 1 個同角色、一開一關）
function ffa(n, secs, seed, g, swap, modes, sink, each) {
  const R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = G.MAPS.order.filter((id) => id !== 'tokyo' && id !== 'trench'), room = new G.Room('ffa', { maxPlayers: 16, mode: 'ffa', map: maps[Math.floor(S() * maps.length)], hooks: {}, testHooks: true, fill: false });
  const pool = everyone(), sp = room.map.spawns.slice(), all = [], kit = Math.floor(S() * 6), kills = [0, 0], deaths = [0, 0];
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? all[i - 1].c : pool.splice(Math.floor(S() * pool.length), 1)[0], side = (i % 2) ^ (swap ? 1 : 0), at = sp.splice(Math.floor(S() * sp.length), 1)[0] || room.map.spawns[i % room.map.spawns.length];
    const p = room.addPlayer({ id: 'f' + i, emit() {} }, 'AB'[side] + (i >> 1), { loadout: gearOf(c, kit + (i >> 1)) }); p.x = at.x; p.y = at.y; if (room.carPlace) room.carPlace(p);
    all.push({ p, b: setMode(G.Lv.make(room, p, 'nightmare', R), modes[side]), side, c });
  }
  if (sink) for (const o of all) tap(room, o, all, (r) => { r.side = o.side; r.mode = 'ffa'; sink(r, o); });
  for (let k = 0; k < secs * RATE; k++) {
    for (const o of all) o.b.tick();
    room.step();
    for (const e of room.events) { const o = all.find((x) => x.p.id === e[1]); if (!o) continue; if (e[0] === 'hit') o.b.hurt(e[2]); else if (e[0] === 'die') { deaths[o.side]++; const a = all.find((x) => x.p.id === e[2]); if (a && a !== o) kills[a.side]++; } }
    room.broadcast(); if (each) each(room, all, k);
  }
  return { kills, deaths, errs: all.reduce((a, o) => a + (o.b.stats.errors || 0), 0), all, room };
}
// ------------------------------------------------------------------ 平行跑
function farm(jobs, each) {
  const par = Math.max(1, +process.env.PAR || 4); let next = 0, live = 0;
  return new Promise((done) => {
    const go = () => {
      while (live < par && next < jobs.length) {
        const j = jobs[next++]; live++; let out = '';
        const c = spawn(process.execPath, [__filename, '_child', JSON.stringify(j)], { stdio: ['ignore', 'pipe', 'inherit'] });
        c.stdout.on('data', (d) => { out += d; }); c.on('close', () => { live--; let r = null; try { r = JSON.parse(out); } catch (e) { console.error('!! 子行程沒有回結果：' + out.slice(0, 200)); } each(j, r); if (next >= jobs.length && !live) done(); else go(); });
      }
    };
    if (!jobs.length) done(); else go();
  });
}
const ci = (p, n) => (196 * Math.sqrt(p * (1 - p) / Math.max(1, n))).toFixed(1);

function childDuel(j) {
  const o = { win: 0, lose: 0, draw: 0, out: 0, n: 0, t: 0, errs: 0, rows: [] }, sink = j.rows ? (r) => o.rows.push(r) : null;
  for (let g = j.from; g < j.from + j.n; g++) for (const s of [0, 1]) { const x = duel(j.a, j.b, j.ca, j.cb, j.seed, g, s, sink); o[x.r]++; o.n++; o.t += x.t; o.errs += x.errs; }
  return o;
}
function childFfa(j) {
  const o = { win: 0, lose: 0, draw: 0, n: 0, ka: 0, kb: 0, da: 0, db: 0, errs: 0, rows: [] }, sink = j.rows ? (r) => o.rows.push(r) : null;
  for (let g = j.from; g < j.from + j.n; g++) for (const s of [0, 1]) { const x = ffa(j.players, j.secs, j.seed, g, s, j.modes, sink); o.n++; o[x.kills[0] > x.kills[1] ? 'win' : x.kills[0] < x.kills[1] ? 'lose' : 'draw']++; o.ka += x.kills[0]; o.kb += x.kills[1]; o.da += x.deaths[0]; o.db += x.deaths[1]; o.errs += x.errs; }
  return o;
}
// 三對三：借 tools/bots-team.js 的規則打，兩隊都開啟推理，只收集記錄
function childTeam(j) {
  const o = { n: 0, rows: [], errs: 0 }, make = G.Lv.make, ctx = { G, Lv: G.Lv, seeded: (s) => { const f = seeded(s); f.n = 0; return f; }, gearOf: (GG, c, i) => gearOf(c, i), everyone: everyone() };
  let room = null, all = [];
  G.Lv.make = function (rm, p, lv, R) { const b = make.call(this, rm, p, lv, R); if (rm !== room) { room = rm; all = []; } const x = { p, b, side: all.length % 2 }; all.push(x); const mine = all; tap(rm, x, mine, (r) => { r.side = 0; r.mode = 'team'; o.rows.push(r); }); return b; };
  try { for (let g = j.from; g < j.from + j.n; g++) for (const s of [0, 1]) { const r = Team.child(ctx, 'nightmare', 'nightmare', 'mix', j.seed, g, 1, j.rule || 'last'); o.n += r.n; o.errs += r.errs; if (s) break; } } finally { G.Lv.make = make; }
  return o;
}

// ------------------------------------------------------------------ 指令
const pad = (s, n) => String(s).padStart(n);
async function cmdDuel(chars, total, seed, a, b) {
  const list = chars === 'all' ? everyone() : chars.split(','), jobs = [], sum = {}; for (const c of list) { const [ca, cb] = c.split('/'); sum[c] = { win: 0, lose: 0, draw: 0, out: 0, n: 0, t: 0, errs: 0 }; for (let g = 0; g < total / 2; g += 10) jobs.push({ kind: 'duel', a, b, ca, cb: cb || ca, seed, from: g, n: Math.min(10, total / 2 - g), key: c }); }
  await farm(jobs, (j, r) => { if (r) for (const k in sum[j.key]) sum[j.key][k] += r[k]; });
  console.log(`單挑　夢魘（推理 ${a}）＝A　對　夢魘（推理 ${b}）＝B　每組 ${total} 場　種子 ${seed}`); console.log('  角色              A 贏   B 贏  平手  逾時    A 的勝率（平手、逾時各算半場）');
  const T = { win: 0, lose: 0, draw: 0, out: 0, n: 0, errs: 0 };
  for (const c of list) { const o = sum[c], p = (o.win + (o.draw + o.out) / 2) / o.n; for (const k in T) T[k] += o[k]; console.log('  ' + c.padEnd(16) + pad(o.win, 6) + pad(o.lose, 7) + pad(o.draw, 6) + pad(o.out, 6) + '    ' + (p * 100).toFixed(1) + '% ±' + ci(p, o.n) + (o.errs ? '  !! 出錯 ' + o.errs : '')); }
  const p = (T.win + (T.draw + T.out) / 2) / T.n; console.log('  ' + '全部'.padEnd(14) + pad(T.win, 6) + pad(T.lose, 7) + pad(T.draw, 6) + pad(T.out, 6) + '    ' + (p * 100).toFixed(1) + '% ±' + ci(p, T.n) + (T.errs ? '  !! 出錯 ' + T.errs : ''));
}
async function cmdFfa(players, total, seed, secs, ma, mb) {
  const jobs = [], T = { win: 0, lose: 0, draw: 0, n: 0, ka: 0, kb: 0, da: 0, db: 0, errs: 0 }; for (let g = 0; g < total / 2; g += 3) jobs.push({ kind: 'ffa', players, secs, seed, modes: [ma, mb], from: g, n: Math.min(3, total / 2 - g) });
  await farm(jobs, (j, r) => { if (r) for (const k in T) T[k] += r[k]; });
  const d = T.win + T.lose, p = T.win / Math.max(1, d);
  console.log(`混戰　${players} 名夢魘（${players / 2} 名推理 ${ma}＝A、${players / 2} 名推理 ${mb}＝B，角色兩兩相同）　每場 ${secs} 秒　${T.n} 場　種子 ${seed}`);
  console.log(`  A 擊倒比較多 ${T.win} 場　B 比較多 ${T.lose} 場　一樣多 ${T.draw} 場　　分出勝負的 ${d} 場裡 A 贏 ${(p * 100).toFixed(1)}% ±${ci(p, d)}`);
  console.log(`  平均每場擊倒　A ${(T.ka / T.n).toFixed(2)}　B ${(T.kb / T.n).toFixed(2)}　　倒下　A ${(T.da / T.n).toFixed(2)}　B ${(T.db / T.n).toFixed(2)}${T.errs ? '　!! 出錯 ' + T.errs : ''}`);
}
const BUCKETS = [[0, 50], [50, 60], [60, 70], [70, 80], [80, 90], [90, 101]];
function table(rows, title, truth) {
  console.log('  ' + title); console.log('    說的把握      題數   實際猜對   平均說的');
  let N = 0, hit = 0, cf = 0, gap = 0;
  for (const [lo, hi] of BUCKETS) { let n = 0, h = 0, c = 0; for (const r of rows) { const ok = truth(r); if (ok === null || r.conf < lo || r.conf >= hi) continue; n++; if (ok) h++; c += r.conf; } if (!n) continue; N += n; hit += h; cf += c; gap += Math.abs(h / n * 100 - c / n) * n; console.log('    ' + (lo + '～' + Math.min(100, hi) + '%').padEnd(10) + pad(n, 8) + pad((h / n * 100).toFixed(0) + '%', 10) + pad((c / n).toFixed(0) + '%', 10)); }
  if (N) console.log('    ' + '全部'.padEnd(8) + pad(N, 8) + pad((hit / N * 100).toFixed(0) + '%', 10) + pad((cf / N).toFixed(0) + '%', 10) + `　　平均差 ${(gap / N).toFixed(1)} 個百分點`);
}
async function cmdCalib(total, seed) {
  const rows = [], jobs = [], chars = everyone(); let errs = 0;
  for (let g = 0; g < total / 2; g += 10) { const ca = chars[(g / 10) % chars.length], cb = chars[(g / 10 * 5 + 3) % chars.length]; jobs.push({ kind: 'duel', a: 'on', b: 'on', ca, cb, seed, from: g, n: Math.min(10, total / 2 - g), rows: true }); }
  for (let g = 0; g < total / 8; g += 2) jobs.push({ kind: 'ffa', players: 6, secs: 120, seed, modes: ['on', 'on'], from: g, n: 2, rows: true });
  for (let g = 0; g < total / 4; g += 4) jobs.push({ kind: 'team', seed, from: g, n: 4 });
  await farm(jobs, (j, r) => { if (!r) return; errs += r.errs || 0; for (const x of r.rows) rows.push(x); });
  const R = G.L.REASON, done = rows.filter((r) => r.st === 5);
  console.log(`機率準不準　單挑 ${total} 場＋混戰 ${Math.ceil(total / 8) * 2} 場＋三對三 ${Math.ceil(total / 4) * 2} 場，全部開啟推理　種子 ${seed}${errs ? '　!! 出錯 ' + errs : ''}`);
  console.log(`  總共想了 ${rows.length} 題，${done.length} 題有結論（其餘是想到一半問題就不存在了）；時間到才下結論的 ${done.filter((r) => r.late).length} 題`);
  console.log('  題目          題數   猜對  猜錯  沒機會驗證  平均幾秒有結論  平均幾小段  平均幾條線索');
  for (const q in R.Q) { const l = done.filter((r) => r.q === q); if (!l.length) continue; const c = (h) => l.filter((r) => r.how === h).length, avg = (k) => (l.reduce((a, r) => a + r[k], 0) / l.length); console.log('  ' + R.Q[q].padEnd(8, '　') + pad(l.length, 6) + pad(c('right'), 7) + pad(c('wrong'), 6) + pad(c('unknown') + c('moot'), 10) + pad(avg('took').toFixed(2), 14) + pad(avg('slices').toFixed(1), 12) + pad(avg('n').toFixed(1), 12)); }
  console.log('  起因：' + Object.keys(R.TRIG).map((t) => [t, rows.filter((r) => r.trig === t).length]).filter((x) => x[1]).map((x) => R.TRIG[x[0]] + ' ' + x[1]).join('、'));
  console.log('  怎麼選的：' + Object.keys(R.HOW).map((h) => R.HOW[h].split('，')[0] + (h === 'probe' ? '（試探）' : h === 'safe' ? '（保守）' : '') + ' ' + done.filter((r) => r.by === h).length).join('、'));
  const self = (r) => (r.how === 'right' ? true : r.how === 'wrong' ? false : null), real = (r) => (r.real ? r.real === r.top : null);
  table(done, '自己驗證（夢魘後來自己看到的結果）', self); table(done, '對答案（工具看房間裡真正的情況）', real);
  if (process.env.DETAIL) for (const q in R.Q) {      // 猜的是哪一個 → 真正是哪一個（各幾題）
    const l = done.filter((r) => r.q === q), M = {}, S = {}; for (const r of l) { if (r.real) { const k = r.top + ' → ' + r.real; M[k] = (M[k] || 0) + 1; } if (r.how === 'right' || r.how === 'wrong') { const k = r.top + ' ' + r.how; S[k] = (S[k] || 0) + 1; } }
    console.log('  [' + q + '] 對答案 ' + JSON.stringify(M)); console.log('  [' + q + '] 自己驗證 ' + JSON.stringify(S) + '　起因 ' + JSON.stringify(l.reduce((a, r) => { a[r.trig] = (a[r.trig] || 0) + 1; return a; }, {})) + '　模式 ' + JSON.stringify(l.reduce((a, r) => { a[r.mode] = (a[r.mode] || 0) + 1; return a; }, {})));
  }
  for (const q in R.Q) { const l = done.filter((r) => r.q === q); if (l.filter((r) => real(r) !== null).length >= 20) table(l, '對答案：' + R.Q[q], real); else if (l.filter((r) => self(r) !== null).length >= 20) table(l, '自己驗證：' + R.Q[q], self); }
}
function cmdPeek(pair, seed, games, mode) {
  const [ca, cb] = pair.split('/');
  for (let g = 0; g < games; g++) {
    const recs = new Map(), sink = (r, o) => {}; void sink; let x;
    const keep = (room, all) => { for (const o of all) if (o.b.mind && o.b.mind.rs) for (const c of o.b.mind.rs.log) recs.set(o.p.name + ':' + c.n, { c, o }); };
    if (mode === 'ffa') x = ffa(6, 60, seed, g, 0, ['on', 'on'], () => {}, keep); else x = duel('on', 'on', ca, cb || ca, seed, g, 0, () => {}, keep);
    console.log(`==== 第 ${g + 1} 場（${mode || 'duel'}，${x.room.map.id}）${x.r ? '　結果 ' + x.r + '　' + x.t.toFixed(1) + ' 秒' : ''}`);
    for (const { c, o } of [...recs.values()].sort((a, b) => a.c.t - b.c.t)) console.log(`【${o.p.name}・${o.p.chr.name}】` + show(c, o.b.mind.look));
  }
}
function cmdCost(players, secs, seed) {
  const T = [], perTick = new Map(); let maxSame = 0, n = 0, took = [], total = 0, ticks = 0;
  const x = ffa(players, secs, seed, 0, 0, ['on', 'on'], (r) => { if (r.st === 5) took.push(r.took); }, (room) => { ticks++; });
  void x; // 第二次：包住每一小段量時間（包了會變慢一點點，所以分開跑）
  const P = require(path.join(HERE, 'server/mind.js')).Mind.prototype, step = P.reasonStep, rush = P.reasonRush; let tickNow = -1, same = 0;
  const wrap = (f) => function (c, now) { const t0 = process.hrtime.bigint(); f.call(this, c, now); const dt = Number(process.hrtime.bigint() - t0) / 1000; T.push(dt); total += dt; n++; const tk = this.look.tick + ':' + (this.turns ? 1 : 0); if (tk === tickNow) same++; else { tickNow = tk; same = 1; } if (same > maxSame) maxSame = same; };
  P.reasonStep = wrap(step); P.reasonRush = wrap(rush);
  try { ffa(players, secs, seed, 0, 0, ['on', 'on'], null, null); ffa(players, secs, seed, 1, 0, ['on', 'on'], null, null); } finally { P.reasonStep = step; P.reasonRush = rush; }
  T.sort((a, b) => a - b); took.sort((a, b) => a - b); const q = (l, p) => (l.length ? l[Math.min(l.length - 1, Math.floor(l.length * p))] : 0);
  console.log(`推理花多少時間　${players} 名夢魘混戰（全部開啟推理）　${secs} 秒 × 2 場　種子 ${seed}`);
  console.log(`  算了 ${n} 小段：平均 ${(total / Math.max(1, n)).toFixed(1)} 微秒、中間值 ${q(T, 0.5).toFixed(1)}、99% ${q(T, 0.99).toFixed(1)}、最慢 ${q(T, 1).toFixed(1)} 微秒（一刻 = 33,333 微秒）`);
  console.log(`  同一刻、同一個房間最多 ${maxSame} 名夢魘在算`);
  console.log(`  從開題到有結論：中間值 ${q(took, 0.5).toFixed(2)} 秒、95% ${q(took, 0.95).toFixed(2)} 秒、最久 ${q(took, 1).toFixed(2)} 秒（上限 1.5 秒；${took.length} 題）`);
}

if (require.main === module) {
  const [cmd, ...a] = process.argv.slice(2);
  if (cmd === '_child') { const j = JSON.parse(a[0]); const r = j.kind === 'duel' ? childDuel(j) : j.kind === 'ffa' ? childFfa(j) : childTeam(j); process.stdout.write(JSON.stringify(r)); }
  else if (cmd === 'peek') cmdPeek(a[0] || 'vampire', +a[1] || 1, +a[2] || 1, a[3] || 'duel');
  else if (cmd === 'duel') cmdDuel(a[0] || 'all', +a[1] || 200, +a[2] || 1, a[3] || 'on', a[4] || 'off');
  else if (cmd === 'ffa') cmdFfa(+a[0] || 6, +a[1] || 60, +a[2] || 1, +a[3] || 120, a[4] || 'on', a[5] || 'off');
  else if (cmd === 'calib') cmdCalib(+a[0] || 120, +a[1] || 1);
  else if (cmd === 'cost') cmdCost(+a[0] || 6, +a[1] || 120, +a[2] || 1);
  else console.log('用法寫在這個檔案最上面');
}
module.exports = { duel, ffa, show, truthOf, tap, everyone, seeded };
