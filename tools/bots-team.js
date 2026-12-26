'use strict';
/*
 * PIXEL ARENA - 量「有隊友的時候打得怎麼樣」（V0.35，由 tools/bots.js 的 team 叫用）。不是給玩家選的模式，只在這裡量勝率。
 *
 *   node tools/bots.js team <A 難度> <B 難度> [場數 200] [規則 last] [陣容 mix] [種子 1]
 *       難度後面加 +mute = 不說、不聽，也沒有事先講好的分工，其他全部一樣。例： team nightmare nightmare+mute 400 last
 *
 *   規則  last   三對三淘汰：偷禮物模式的地圖、隊伍和出生點，但是沒有禮物、倒下不復活。從各自的煙囪旁邊出發，先全滅的那一隊輸；
 *                打到 120 秒就比誰剩下的人多，一樣多（或同一刻一起全滅）= 平手。
 *         meet   一樣是淘汰，但開打的時候兩隊就面對面（隔 210 px，隨機一個路口）：大家一開始就都看得到彼此。
 *         kills  三對三比擊倒：同一張地圖、沒有禮物，倒下 5 秒後在自己的煙囪旁邊復活，打 3 分鐘，擊倒多的贏，一樣多 = 平手。
 *         heist  真的打一場偷禮物（5 分鐘），照遊戲的規則：分數高的贏，平手就延長到下一次得分，所以不會有平手。
 *   陣容  mix    每一種開場隨機抽三個不同的正式角色；或自己指定，例： vampire,lich,miko。兩隊的角色、投擲物、裝備永遠一樣。
 *   每一種開場打兩場，第二場兩隊互換邊、也互換進房間的先後。亂數有種子，同一份程式、同一條指令每次結果都一樣。
 *   勝率 = A 贏的場數 ÷ 分出勝負的場數；誤差是 95% 信賴區間。
 */
const N = 3, LIMIT = 120, LONG = 180;            // 一隊幾個人；淘汰最多打幾秒、比擊倒打幾秒

function game(ctx, A, B, cast, seed, g, swap, rule) {
  const { G, Lv, seeded, gearOf, everyone } = ctx, R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const room = new G.Room('team', { maxPlayers: 16, mode: 'heist', hooks: {}, eventOpen: () => true, team: 0, testHooks: true }), H = room.heist, real = rule === 'heist', dm = rule === 'kills', max = real ? 340 : dm ? LONG : LIMIT; H.sync = () => {};
  if (!real) { const md = Object.assign({}, room.mode); delete md.heist; room.mode = md; }                  // 沒有禮物的規則：電腦也不會想去撿
  const pool = everyone.slice(), list = cast === 'mix' ? Array.from({ length: N }, () => pool.splice(Math.floor(S() * pool.length), 1)[0]) : cast.split(','), kit = Math.floor(S() * 6), P = [];
  for (let i = 0; i < list.length; i++) for (const s of i % 2 ? [1, 0] : [0, 1]) {      // side 0 = A。swap 的時候 A 站右邊、晚進房間
    const side = swap ? 1 - s : s, p = room.addPlayer({ id: 't' + side + i, emit() {} }, 'AB'[side] + i, { loadout: gearOf(G, list[i], kit + i), team: s, fill: true }), [lv, mute] = (side ? B : A).split('+'); p.fill = false; room.nb--;
    const b = Lv.make(room, p, lv, R); if (mute === 'mute' && b.mute) b.mute(true); P.push({ p, b, side, i });
  }
  const alive = [list.length, list.length], kills = [0, 0], errs = () => P.reduce((a, o) => a + (o.b.stats.errors || 0), 0); let met = rule !== 'meet';
  for (let k = 0; k < max * G.CFG.TICK_RATE; k++) {
    for (const o of P) o.b.tick();
    room.step(); const on = room.match.state === 1;
    if (!met && on) {
      met = true; const map = room.map, at = map.supplies.concat(map.spawns), c = at[Math.floor(S() * at.length)], a = S() * 6.283;
      for (const o of P) for (let q = 0; q < 200; q++) { const s = (o.side === 0) !== !!swap ? 1 : -1, r = 20 + q * 1.5, x = c.x + Math.cos(a) * 105 * s + Math.cos(a + 1.57) * (o.i - 1) * 40 + (S() - 0.5) * r, y = c.y + Math.sin(a) * 105 * s + Math.sin(a + 1.57) * (o.i - 1) * 40 + (S() - 0.5) * r; if (x > 24 && y > 24 && x < map.PW - 24 && y < map.PH - 24 && !map.circleBlocked(x, y, 9)) { o.p.x = x; o.p.y = y; break; } }
      for (const o of P) o.p.invulnUntil = 0;
    }
    if (!real) { H.gifts.clear(); H.treeAt = H.scatAt = Infinity; if (!dm) for (const o of P) if (!o.p.alive) o.p.respawnAt = Infinity; }
    let over = false;
    for (const e of room.events) {
      if (e[0] === 'end') over = true; const o = P.find((x) => x.p.id === e[1]); if (!o) continue;
      if (e[0] === 'hit') o.b.hurt(e[2]); else if (e[0] === 'die') { if (on) alive[o.side]--; const a = P.find((x) => x.p.id === e[2]); if (a && a.side !== o.side) kills[a.side]++; }
    }
    const sc = over ? H.score.slice() : null; room.broadcast(); const t = k / G.CFG.TICK_RATE;
    if (real) { if (over) { const a = sc[swap ? 1 : 0], b = sc[swap ? 0 : 1]; return { r: Math.sign(a - b), t, a, b, kills, errs: errs() }; } }
    else if (!dm && (alive[0] <= 0 || alive[1] <= 0)) return { r: Math.sign(Math.max(0, alive[0]) - Math.max(0, alive[1])), t, a: Math.max(0, alive[0]), b: Math.max(0, alive[1]), kills, errs: errs() };
  }
  const [a, b] = dm ? kills : alive; return { r: Math.sign(a - b), t: max, a, b, kills, errs: errs() };
}
const zero = () => ({ n: 0, win: 0, lose: 0, draw: 0, t: 0, a: 0, b: 0, ka: 0, kb: 0, d2: 0, errs: 0 });
// 子行程：第 from 種開場起跑 n 種，每一種打兩場
function child(ctx, A, B, cast, seed, from, n, rule) {
  const o = zero(); for (let g = from; g < from + n; g++) for (const s of [0, 1]) { const x = game(ctx, A, B, cast, seed, g, s, rule); o.n++; o[x.r > 0 ? 'win' : x.r < 0 ? 'lose' : 'draw']++; o.t += x.t; o.a += x.a; o.b += x.b; o.d2 += (x.a - x.b) ** 2; o.ka += x.kills[0]; o.kb += x.kills[1]; o.errs += x.errs; } return o;
}
async function run(farm, A, B, total, rule, cast, seed) {
  const sum = zero(), jobs = [], per = rule === 'heist' ? 4 : 10; for (let g = 0; g < total / 2; g += per) jobs.push({ args: ['team', A, B, cast, seed, g, Math.min(per, total / 2 - g), rule] });
  await farm(jobs, (j, r) => { if (r) for (const k in sum) sum[k] += r[k]; });
  const o = sum, d = o.win + o.lose, p = o.win / Math.max(1, d), mean = (o.a - o.b) / o.n, se = Math.sqrt(Math.max(0, o.d2 / o.n - mean * mean) / o.n) * 1.96, what = rule === 'heist' ? '分數' : rule === 'kills' ? '擊倒' : '剩下幾個人';
  console.log(`三對三　${A}（A）對 ${B}（B）　規則 ${rule}　陣容 ${cast}　${o.n} 場　種子 ${seed}`);
  console.log(`  A 贏 ${o.win}　輸 ${o.lose}　平手 ${o.draw}　　分出勝負的 ${d} 場裡 A 贏 ${(p * 100).toFixed(1)}% ±${(196 * Math.sqrt(p * (1 - p) / Math.max(1, d))).toFixed(1)}`);
  console.log(`  平均 ${(o.t / o.n).toFixed(1)} 秒　${what} ${(o.a / o.n).toFixed(2)} 對 ${(o.b / o.n).toFixed(2)}（差 ${mean.toFixed(2)} ±${se.toFixed(2)}）　擊倒 ${(o.ka / o.n).toFixed(2)} 對 ${(o.kb / o.n).toFixed(2)}${o.errs ? '　!! 程式出錯 ' + o.errs + ' 次' : ''}`);
}
module.exports = { child, run };
