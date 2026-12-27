'use strict';
/*
 * PIXEL ARENA - 量「有隊友的時候打得怎麼樣」（V0.35，由 tools/bots.js 的 team 叫用）。不是給玩家選的模式，只在這裡量勝率。
 *
 *   node tools/bots.js team <A 難度> <B 難度> [場數 200] [規則 last] [陣容 mix] [種子 1]
 *       難度後面加 +mute = 不說、不聽，也沒有事先講好的分工，其他全部一樣。例： team nightmare nightmare+mute 400 last
 *
 *                 +talk = 只有第一批的交流（V0.35 的樣子，沒有特殊呼叫和戰術）；+nocall = 沒有特殊呼叫；+no:夾的代號/… = 不用這幾套；+only:代號/… = 只用這幾套
 *                 +coin = 丟銅板（V0.38）：A 每次要喊戰術的時候，一半的機會不喊（全隊 6 秒內也不喊），比較接下來 8 秒的擊倒差、血量差。
 *                         一場只有一個勝負、一場裡有很多次戰術，所以看哪一套有沒有用，這樣比看勝率準得多。例： team nightmare+coin nightmare+talk 800 kills
 *       印出 A 那一隊的呼叫次數，和每一套戰術喊了幾次、真的開始幾次、做完幾成、成功幾成（V0.38）。
 *
 *   規則  last   三對三淘汰：偷禮物模式的地圖、隊伍和出生點，但是沒有禮物、倒下不復活。從各自的煙囪旁邊出發，先全滅的那一隊輸；
 *                打到 120 秒就比誰剩下的人多，一樣多（或同一刻一起全滅）= 平手。
 *         meet   一樣是淘汰，但開打的時候兩隊就面對面（隔 210 px，隨機一個路口）：大家一開始就都看得到彼此。
 *         scrap  和 meet 一樣面對面開打，但只看前 25 秒：比誰剩下的人和血多（一個滿血的人 = 2 分）。後半場的追逃不算，調分工的數字用（V0.49）
 *         kills  三對三比擊倒：同一張地圖、沒有禮物，倒下 5 秒後在自己的煙囪旁邊復活，打 3 分鐘，擊倒多的贏，一樣多 = 平手。
 *         heist  真的打一場偷禮物（5 分鐘），照遊戲的規則：分數高的贏，平手就延長到下一次得分，所以不會有平手。
 *                 +norole = 沒有定位與分工（V0.49，server/mind-role.js），也沒有看定位、角色組合的新戰術；交流和原本十八套照舊；+rk:名字=數字/… = 只改分工裡的某幾個數字（mind-role.js 的 KNOB）
 *   陣容  mix    （mix4 = 四對四）每一種開場隨機抽三個不同的正式角色；或自己指定，例： vampire,lich,miko。除了 with: 以外，兩隊的角色、投擲物、裝備永遠一樣。
 *         with:goliath   看一個角色在隊伍裡值多少（V0.45）：兩隊有兩個隨機的角色一樣，第三個 A 是他、B 是另一個隨機的角色。五成 = 和一般角色差不多。
 *   每一種開場打兩場，第二場兩隊互換邊、也互換進房間的先後。亂數有種子，同一份程式、同一條指令每次結果都一樣。
 *   勝率 = A 贏的場數 ÷ 分出勝負的場數；誤差是 95% 信賴區間。
 */
const N = 3, LIMIT = 120, LONG = 180;            // 一隊幾個人；淘汰最多打幾秒、比擊倒打幾秒

// 難度後面加的字
function tune(b, opt) {
  if (!opt.length || !b.limit) return; if (opt.includes('mute')) b.mute(true); const o = { talk: opt.includes('talk'), nocall: opt.includes('nocall'), norole: opt.includes('norole') }; for (const q of opt) { const [k, v] = q.split(':'); if (v) o[k] = v.split('/'); } b.limit(o);
}
/*
 * 丟銅板：watch 包住每個 A 的 playAsk，step 每一刻結算到期的。每一套記兩組（做、不做）的次數、總和、平方和
 */
const WIN = 8, LATER = 16, QUIET = 6;
function coins(ctx, room, P, R, pts) {      // pts（V0.49）：偷禮物的分數差，那個模式看的是接下來 LATER 秒多拿幾分
  const open = [], goal = [], down = [], quiet = [-1, -1], hp = (side) => { let s = 0; for (const o of P) if (o.side === side && o.p.alive) s += o.p.hp / o.p.maxHp; return s; }, S = ctx.sum || (ctx.sum = { say: {}, play: {} }); S.coin = S.coin || {};
  for (const o of P) if (!o.side && o.b.mind) {
    const M = o.b.mind, ask = M.playAsk; M.playAsk = function (D, b, f, now) {
      const t = room.time; if (quiet[0] > t) return false; const q = { id: D.id, on: R() < 0.5 ? 1 : 0, t, a: hp(0), b: hp(1), s: pts ? pts() : 0 }; if (pts) goal.push(q); if (q.on) { const r = ask.call(this, D, b, f, now); if (r) open.push(q); else q.no = true; return r; }
      open.push(q); quiet[0] = t + QUIET; this.tm.wantAt = 0; this.tm.want = ''; this.tm.playAt = now + QUIET; return false;
    };
  }
  return { fell: (side) => down.push([room.time, side]), step: () => { while (goal.length && room.time >= goal[0].t + LATER) { const q = goal.shift(), C = S.coin[q.id] || (S.coin[q.id] = {}), v = pts() - q.s; if (q.no) continue; C['m' + q.on] = (C['m' + q.on] || 0) + 1; C['s' + q.on] = (C['s' + q.on] || 0) + v; C['ss' + q.on] = (C['ss' + q.on] || 0) + v * v; } while (open.length && room.time >= open[0].t + WIN) {
    const q = open.shift(), C = S.coin[q.id] || (S.coin[q.id] = {}); let k = 0; for (const [t, side] of down) if (t > q.t && t <= q.t + WIN) k += side ? 1 : -1; const h = hp(0) - q.a - (hp(1) - q.b); for (const [n, v] of [['n', 1], ['k', k], ['kk', k * k], ['h', h], ['hh', h * h]]) C[n + q.on] = (C[n + q.on] || 0) + v;
  } } };
}
function game(ctx, A, B, cast, seed, g, swap, rule) {
  const { G, Lv, seeded, gearOf, everyone } = ctx, R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const room = new G.Room('team', { maxPlayers: 16, mode: 'heist', hooks: {}, eventOpen: () => true, team: 0, testHooks: true }), H = room.heist, real = rule === 'heist', dm = rule === 'kills', scrap = rule === 'scrap', max = real ? 340 : dm ? LONG : scrap ? 40 : LIMIT; H.sync = () => {};
  if (!real) { const md = Object.assign({}, room.mode); delete md.heist; if (!dm) md.respawn = 9999; room.mode = md; }                  // 沒有禮物的規則：電腦也不會想去撿；倒下就不復活的規則：電腦也要知道，不要退回去等
  const star = cast.slice(0, 5) === 'with:' ? cast.slice(5) : '', pool = everyone.filter((c) => c !== star), list = cast.startsWith('mix') || star ? Array.from({ length: star ? N : +cast.slice(3) || N }, () => pool.splice(Math.floor(S() * pool.length), 1)[0]) : cast.split(','), kit = Math.floor(S() * 6), P = [], foil = star ? pool[Math.floor(S() * pool.length)] : ''; if (star) list[0] = star;
  for (let i = 0; i < list.length; i++) for (const s of i % 2 ? [1, 0] : [0, 1]) {      // side 0 = A。swap 的時候 A 站右邊、晚進房間
    const side = swap ? 1 - s : s, p = room.addPlayer({ id: 't' + side + i, emit() {} }, '電腦·' + 'AB'[side] + i, { loadout: gearOf(G, star && side && !i ? foil : list[i], kit + i), team: s, fill: true }), [lv, ...opt] = (side ? B : A).split('+'); p.fill = false; room.nb--;
    const b = Lv.make(room, p, lv, R); tune(b, opt); P.push({ p, b, side, i });
  }
  const flip = A.split('+').includes('coin') ? coins(ctx, room, P, seeded(seed * 131 + g * 2 + (swap ? 1 : 0)), real ? () => (H.score[0] - H.score[1]) * (swap ? -1 : 1) : null) : null;
  const alive = [list.length, list.length], kills = [0, 0], errs = () => { for (const o of P) if (!o.side && o.b.stats) tally(ctx, o.b.stats); for (const o of P) if (o.b.lastError) (ctx.sum || (ctx.sum = { say: {}, play: {} })).err = { [String(o.b.lastError.stack || o.b.lastError).split('\n').slice(0, 3).join(' ')]: 1 }; return P.reduce((a, o) => a + (o.b.stats.errors || 0), 0); }; let met = rule !== 'meet' && !scrap, till = Infinity; const left = (side) => { let s = 0; for (const o of P) if (o.side === side && o.p.alive) s += 1 + o.p.hp / o.p.maxHp; return s; };
  for (let k = 0; k < max * G.CFG.TICK_RATE; k++) {
    for (const o of P) o.b.tick();
    room.step(); const on = room.match.state === 1;
    if (!met && on) {
      met = true; if (scrap) till = k + 25 * G.CFG.TICK_RATE; const map = room.map, at = map.supplies.concat(map.spawns), c = at[Math.floor(S() * at.length)], a = S() * 6.283;
      for (const o of P) for (let q = 0; q < 200; q++) { const s = (o.side === 0) !== !!swap ? 1 : -1, r = 20 + q * 1.5, x = c.x + Math.cos(a) * 105 * s + Math.cos(a + 1.57) * (o.i - 1) * 40 + (S() - 0.5) * r, y = c.y + Math.sin(a) * 105 * s + Math.sin(a + 1.57) * (o.i - 1) * 40 + (S() - 0.5) * r; if (x > 24 && y > 24 && x < map.PW - 24 && y < map.PH - 24 && !map.circleBlocked(x, y, 9)) { o.p.x = x; o.p.y = y; break; } }
      for (const o of P) o.p.invulnUntil = 0;
    }
    if (!real) { H.gifts.clear(); H.treeAt = H.scatAt = Infinity; if (!dm) for (const o of P) if (!o.p.alive) o.p.respawnAt = Infinity; }
    let over = false;
    for (const e of room.events) {
      if (e[0] === 'end') over = true; const o = P.find((x) => x.p.id === e[1]); if (!o) continue;
      if (e[0] === 'hit') o.b.hurt(e[2]); else if (e[0] === 'die') { if (flip) flip.fell(o.side); if (on) alive[o.side]--; const a = P.find((x) => x.p.id === e[2]); if (a && a.side !== o.side) kills[a.side]++; }
    }
    if (flip) flip.step(); if (ctx.watch) ctx.watch(room, P, k);
    const sc = over ? H.score.slice() : null; room.broadcast(); const t = k / G.CFG.TICK_RATE;
    if (real) { if (over) { const a = sc[swap ? 1 : 0], b = sc[swap ? 0 : 1]; return { r: Math.sign(a - b), t, a, b, kills, errs: errs() }; } }
    else if (scrap && (k >= till || (on && (alive[0] <= 0 || alive[1] <= 0)))) { const a = left(0), b = left(1); return { r: Math.sign(a - b), t, a, b, kills, errs: errs() }; }
    else if (!dm && (alive[0] <= 0 || alive[1] <= 0)) return { r: Math.sign(Math.max(0, alive[0]) - Math.max(0, alive[1])), t, a: Math.max(0, alive[0]), b: Math.max(0, alive[1]), kills, errs: errs() };
  }
  const [a, b] = dm ? kills : alive; return { r: Math.sign(a - b), t: max, a, b, kills, errs: errs() };
}
// A 那一隊喊了什麼、做了哪幾套戰術（加總到 ctx.sum）
function tally(ctx, s) { const S = ctx.sum || (ctx.sum = { say: {}, play: {} }); for (const k in s.say || {}) S.say[k] = (S.say[k] || 0) + s.say[k]; for (const k in s.play || {}) { const o = S.play[k] || (S.play[k] = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }); for (const q in o) o[q] += s.play[k][q]; } }
function merge(a, b) { for (const k in b) if (typeof b[k] === 'object') merge(a[k] || (a[k] = {}), b[k]); else a[k] = (a[k] || 0) + b[k]; return a; }
function report(sum, games) {
  const L = require('../shared/lines.js'), say = Object.keys(sum.say || {}).sort((x, y) => sum.say[y] - sum.say[x]), pc = (a, b) => (b ? (a / b * 100).toFixed(0) + '%' : '—').padStart(5);
  if (!say.length) return; console.log('  A 平均每場說：' + say.map((k) => { const K = L.KINDS[L.CODE[k]]; return (K ? K.saw : k) + ' ' + (sum.say[k] / games).toFixed(2); }).join('、'));
  const ids = L.PLAYS.slice(1).filter((p) => sum.play[p.id]); if (!ids.length) return; console.log('  戰術（A，' + games + ' 場）　　喊了　開始　做完　成功　喊停　完成率　成功率');
  for (const p of ids) { const o = sum.play[p.id]; console.log('    ' + p.name.padEnd(8, '　') + [o.ask, o.go, o.done, o.win, o.miss].map((n) => String(n).padStart(6)).join('') + '   ' + pc(o.done, o.go) + '   ' + pc(o.win, o.go)); }
  if (!sum.coin) return; console.log(`  丟銅板：喊戰術（做）和不喊比，接下來 ${WIN} 秒　　做　不做　　擊倒差　　　　　血量差（一個人的血 = 1）`); const all = {}; for (const id in sum.coin) for (const k in sum.coin[id]) all[k] = (all[k] || 0) + sum.coin[id][k];
  const line = (name, C) => { const n1 = C.n1 || 0, n0 = C.n0 || 0; if (n1 < 2 || n0 < 2) return; const d = (k) => { const m = [0, 1].map((i) => (C[k + i] || 0) / C['n' + i]), v = [0, 1].map((i) => ((C[k + k + i] || 0) / C['n' + i] - m[i] * m[i]) / C['n' + i]); return (m[1] - m[0]).toFixed(3).padStart(8) + ' ±' + (1.96 * Math.sqrt(v[0] + v[1])).toFixed(3); }; console.log('    ' + name.padEnd(8, '　') + String(n1).padStart(6) + String(n0).padStart(6) + '  ' + d('k') + '  ' + d('h') + (C.m1 > 1 && C.m0 > 1 ? '  ' + e(C) : '')); }, e = (C) => { const m = [0, 1].map((i) => C['s' + i] / C['m' + i]), v = [0, 1].map((i) => (C['ss' + i] / C['m' + i] - m[i] * m[i]) / C['m' + i]); return `${LATER} 秒內多拿 ${(m[1] - m[0]).toFixed(2)} ±${(1.96 * Math.sqrt(v[0] + v[1])).toFixed(2)} 分`; };
  line('全部', all); for (const p of L.PLAYS.slice(1)) if (sum.coin[p.id]) line(p.name, sum.coin[p.id]);
}
const zero = () => ({ n: 0, win: 0, lose: 0, draw: 0, t: 0, a: 0, b: 0, ka: 0, kb: 0, d2: 0, errs: 0 });
// 子行程：第 from 種開場起跑 n 種，每一種打兩場
function child(ctx, A, B, cast, seed, from, n, rule) {
  const o = zero(); for (let g = from; g < from + n; g++) for (const s of [0, 1]) { const x = game(ctx, A, B, cast, seed, g, s, rule); o.n++; o[x.r > 0 ? 'win' : x.r < 0 ? 'lose' : 'draw']++; o.t += x.t; o.a += x.a; o.b += x.b; o.d2 += (x.a - x.b) ** 2; o.ka += x.kills[0]; o.kb += x.kills[1]; o.errs += x.errs; } o.more = ctx.sum || {}; return o;
}
async function run(farm, A, B, total, rule, cast, seed) {
  const sum = zero(), more = { say: {}, play: {} }, jobs = [], per = rule === 'heist' ? 4 : 10; for (let g = 0; g < total / 2; g += per) jobs.push({ args: ['team', A, B, cast, seed, g, Math.min(per, total / 2 - g), rule] });
  await farm(jobs, (j, r) => { if (!r) return; for (const k in sum) sum[k] += r[k]; merge(more, r.more); });

  const o = sum, d = o.win + o.lose, p = o.win / Math.max(1, d), mean = (o.a - o.b) / o.n, se = Math.sqrt(Math.max(0, o.d2 / o.n - mean * mean) / o.n) * 1.96, what = rule === 'heist' ? '分數' : rule === 'kills' ? '擊倒' : '剩下幾個人';
  console.log(`三對三　${A}（A）對 ${B}（B）　規則 ${rule}　陣容 ${cast}　${o.n} 場　種子 ${seed}`);
  console.log(`  A 贏 ${o.win}　輸 ${o.lose}　平手 ${o.draw}　　分出勝負的 ${d} 場裡 A 贏 ${(p * 100).toFixed(1)}% ±${(196 * Math.sqrt(p * (1 - p) / Math.max(1, d))).toFixed(1)}`);
  console.log(`  平均 ${(o.t / o.n).toFixed(1)} 秒　${what} ${(o.a / o.n).toFixed(2)} 對 ${(o.b / o.n).toFixed(2)}（差 ${mean.toFixed(2)} ±${se.toFixed(2)}）　擊倒 ${(o.ka / o.n).toFixed(2)} 對 ${(o.kb / o.n).toFixed(2)}${o.errs ? '　!! 程式出錯 ' + o.errs + ' 次' : ''}`);
  for (const e in more.err || {}) console.log('  !! ' + e); if (!process.env.BRIEF) report(more, o.n);
}
module.exports = { child, run, tune, tally, merge, report, game };
