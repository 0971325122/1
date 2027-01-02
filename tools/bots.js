'use strict';
/*
 * PIXEL ARENA - 量電腦難度用的工具（V0.32）。不開伺服器、不接網路，在 Node 裡讓電腦互打。
 *
 *   node tools/bots.js duel <A 難度> <B 難度> <角色,角色…|all> [每組場數 400] [種子 1]
 *       單挑勝率。角色寫 vampire = 兩邊同角色；寫 vampire/lich = A 用吸血鬼、B 用巫妖。
 *   node tools/bots.js matrix <A 難度> <B 難度> [每格場數 40] [種子 1] [A 的角色,…]
 *       每個角色（列）對每個角色（欄）的勝率，平手算半場。
 *   node tools/bots.js rival <難度> <角色,…|all> <測試角色,…|all> [每組場數 60] [種子 1] [幾名 1]
 *       對上測試角色：勝率、平均活幾秒（活到最後、或把他打倒了都算 90 秒）。幾名大於 1 = 同一隊，角色照順序輪流；難度寫 nightmare+mute = 不跟隊友交流。
 *       環境變數 SEE=1：他像真人一樣從上面看，牆後面的人也看得到（一般的電腦要直直看得到人才算）。
 *       測試角色由「困難」的電腦操作；遊戲裡電腦選不到的利刃、環繞世界之蛇、神父、歌利亞勇士用固定腳本代替（見 scripted），數字只能參考。
 *   node tools/bots.js team <A 難度> <B 難度> [場數 200] [規則 last|meet|kills|heist] [陣容 mix|角色,角色,角色] [種子 1]
 *       三對三的勝率（V0.35）。難度寫 nightmare+mute = 不跟隊友交流的夢魘。規則和怎麼算平手寫在 tools/bots-team.js 開頭。
 *       陣容 mix4 = 四對四。畫出各定位站在哪裡：node tools/bots-post.js。
 *   node tools/bots.js time <難度> [幾名 6] [模式 ffa] [秒數 120]
 *       每一刻（1/30 秒）花多久：平均、99%、最慢。同一場固定種子重跑 5 次、每一刻取最快的一次，濾掉別的程式搶 CPU 的雜訊。
 *   node tools/bots.js same <另一份程式的資料夾>
 *       蛆蛆、簡單、普通、困難有沒有變：固定種子跑同一批場景（每個模式都有），每一刻的位置、血量、按鍵…都要一模一樣。
 *       例： git archive <舊的 commit> | tar -x -C 某個資料夾，再拿那個資料夾來比。
 *
 * 單挑的規則：
 *   - 一條命，先死的輸。同一刻一起死 = 平手；90 秒沒分出勝負 = 逾時。平手、逾時都不算贏（勝率 = 贏的場數 ÷ 全部場數）。
 *   - 每一種開場（地圖、兩個出生點、配置）打兩場，第二場兩邊互換位置、也互換進房間的先後。
 *   - 誤差是 95% 信賴區間。亂數有種子，同一份程式、同一條指令每次結果都一樣。
 * 環境變數 BOT_EASE=1：夢魘用「裝置跟不上」時少想一點的樣子打（單機的畫面一直掉格才會這樣，見 server/local.js 的 light）。
 * 最多同時開 4 個行程（環境變數 PAR 可以改）。量的時候不要同時跑別的重工作（勝率不受影響，時間會）。
 */
const path = require('path');
const { spawn } = require('child_process');
const Team = require('./bots-team.js');
const G_IN = require('../shared/config.js').IN;

const HERE = path.join(__dirname, '..');
const LIMIT = 90;                 // 單挑最多打幾秒
const seeded = (seed) => { let s = seed >>> 0; const f = () => { f.n++; s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.n = 0; return f; };
const eased = (b) => { if (process.env.BOT_EASE && b.ease) b.ease(true); return b; };
const load = (root) => ({
  CFG: require(path.join(root, 'shared/config.js')), MAPS: require(path.join(root, 'shared/maps.js')), MODES: require(path.join(root, 'shared/modes.js')), CH: require(path.join(root, 'shared/characters.js')),
  W: require(path.join(root, 'shared/weapons.js')), Bots: require(path.join(root, 'server/bots.js')), Room: require(path.join(root, 'server/room.js')).Room
});

// ------------------------------------------------------------------ 單挑一場
function gearOf(G, c, i) {
  const l = G.Bots.ARCHETYPES.filter((a) => a.c === c), a = l.length ? l[i % l.length] : { t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } };
  return G.W.Loadout.normalize({ c, t: a.t, e: Object.assign({}, a.e) }, { testChars: true });
}
function play(G, Lv, la, lb, ca, cb, seed, g, swap) {
  const R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R;
  const maps = G.MAPS.order.filter((id) => id !== 'tokyo' && id !== 'trench'), room = new G.Room('duel', { maxPlayers: 8, mode: 'ffa', map: maps[Math.floor(S() * maps.length)], hooks: {}, testHooks: true });
  const sp = room.map.spawns, i = Math.floor(S() * sp.length); let j, t = 0;
  do { j = Math.floor(S() * sp.length); } while (++t < 200 && (j === i || Math.hypot(sp[i].x - sp[j].x, sp[i].y - sp[j].y) < 160));      // 兩個人不要一開始就貼在一起
  const kit = Math.floor(S() * 6), at = swap ? [sp[j], sp[i]] : [sp[i], sp[j]], order = swap ? [1, 0] : [0, 1], P = [], B = [];
  for (const k of order) { const p = room.addPlayer({ id: 'duel' + k, emit() {} }, k ? 'B' : 'A', { loadout: gearOf(G, k ? cb : ca, kit) }); p.x = at[k].x; p.y = at[k].y; if (room.carPlace) room.carPlace(p); P[k] = p; B[k] = eased(Lv.make(room, p, k ? lb : la, R)); }
  const errs = () => (B[0].stats.errors || 0) + (B[1].stats.errors || 0);
  for (let n = 0; n < LIMIT * G.CFG.TICK_RATE; n++) {
    for (const k of order) B[k].tick();
    room.step();
    let d0 = false, d1 = false;
    for (const e of room.events) {
      if (e[0] === 'hit') { if (e[1] === P[0].id) B[0].hurt(e[2]); else if (e[1] === P[1].id) B[1].hurt(e[2]); }
      if (e[0] === 'die') { if (e[1] === P[0].id) d0 = true; if (e[1] === P[1].id) d1 = true; }
    }
    room.broadcast();
    if (d0 || d1) return { r: d0 && d1 ? 'draw' : d1 ? 'win' : 'lose', t: n / G.CFG.TICK_RATE, errs: errs() };
  }
  return { r: 'out', t: LIMIT, errs: errs() };
}
// V0.60：單挑、對上測試角色固定用原本的六張地圖——勝率的門檻是在那六張上量的；東京很大又分三層，另外用 tools/bots-tokyo.js 看
function duels(la, lb, pair, n, seed) {
  const G = load(HERE), Lv = require(path.join(HERE, 'server/botlevels.js')), [ca, cb] = pair.split('/'), o = { win: 0, lose: 0, draw: 0, out: 0, n: 0, t: 0, errs: 0 };
  for (let g = 0; g < n / 2; g++) for (const s of [0, 1]) { const x = play(G, Lv, la, lb, ca, cb || ca, seed, g, s); o[x.r]++; o.n++; o.t += x.t; o.errs += x.errs; }
  return o;
}

// ------------------------------------------------------------------ 對上測試角色
/*
 * 電腦不會操作的四個角色：底下還是「困難」的電腦，只多教它這個角色最基本的用法。
 *   利刃          坍縮照對方走的方向往前抓半步（放出去 0.45 秒才結算）
 *   環繞世界之蛇  貼身用踹，其他時候用巨尾，落點往對方走的方向抓一段（影子出現 1.1 秒才砸下）
 *   歌利亞勇士    看得到的人走進 148 px 就舉劍（困難的電腦自己會等到貼身才出手，那樣太弱）；舉劍的時候一直轉向最近的人，揮下來之前照他走的方向往前抓一點
 *   神父          走近就揮錘；三個技能好了就放：永久刪除 → 身上有兩根釘就受刑吧 → 審判（落點抓半步）
 */
function scripted(room, p, b) {
  if (process.env.SEE) {                                                // 像真人從上面看：牆後面的人也看得到（只看得到，招要不要隔牆照原本的規則）
    const map = room.map, see = b.canSee.bind(b); b.canSee = (q, now) => { const f = map.lineOfSight; map.lineOfSight = () => true; try { return see(q, now); } finally { map.lineOfSight = f; } };
  }
  const id = p.chr.id, send = b.send.bind(b), lead = id === 'blade' ? 0.35 : id === 'serpent' ? 0.6 : id === 'priest' ? 0.4 : id === 'paragon' ? 0.15 : 0; if (!lead) return b;
  b.send = (bits, aim) => {
    let q = b.target;
    if (id === 'paragon' && p.alive) {                                  // 最近的、砍得到的那一個；沒有就照原本的電腦走過去
      let bd = 1e9; for (const o of room.players.values()) if (o !== p && o.alive && !o.air && !room.ally(p, o)) { const d = Math.hypot(o.x - p.x, o.y - p.y); if (d < bd && room.map.lineOfSight(p.x, p.y, o.x, o.y)) { bd = d; q = o; } }
      bits &= ~G_IN.FIRE; if (q && bd < 148 && room.time >= p.invulnUntil) bits |= G_IN.FIRE;
      if (q && q.alive && (bd < 1e9 || p.gs)) { const l = p.gs ? Math.max(0, p.gs.hitAt - room.time) * 0.6 : lead, x = q.x + (b.tvx || 0) * l - p.x, y = q.y + (b.tvy || 0) * l - p.y; aim = Math.atan2(y, x); b.aimD = Math.hypot(x, y); }
      if (bd > 60 && bd < 1e9 && !p.gs && !p.bury && !room.map.raycast(p.x, p.y, q.x, q.y)) { const a = Math.atan2(q.y - p.y, q.x - p.x), i = Math.round(a / (Math.PI / 4)) & 7; bits = (bits & ~15) | [G_IN.RIGHT, G_IN.RIGHT | G_IN.DOWN, G_IN.DOWN, G_IN.LEFT | G_IN.DOWN, G_IN.LEFT, G_IN.LEFT | G_IN.UP, G_IN.UP, G_IN.RIGHT | G_IN.UP][i] | (p.st > 25 ? G_IN.SPRINT : 0); }
      send(bits, aim); return;
    }
    if (q && q.alive) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (id === 'serpent' && room.time > (b.swapT || 0)) { const w = p.chr.weapons, i = room.constructor.W.index[d < 40 ? w[0] : w[1]]; if (p.w !== i) { room.onSwitch(p, i); b.swapT = room.time + 0.6; } }
      if (id === 'priest' && !p.hm && !p.xe && !p.xt && p.alive) {      // 刪除 → 敲釘 → 審判，好了就放（牆擋不住）
        const now = room.time, ok = (i) => { const k = p.chr.skills[i]; return !(p.ccd[k.cdUid === undefined ? k.uid : k.cdUid] > now) && d < k.range - 6; }, i = ok(2) ? 2 : room.nailsOf(q, now) >= 2 && ok(1) ? 1 : ok(0) ? 0 : -1;
        if (i >= 0) { const x = q.x + (i ? 0 : b.tvx * lead) - p.x, y = q.y + (i ? 0 : b.tvy * lead) - p.y; aim = Math.atan2(y, x); b.aimD = Math.hypot(x, y); bits = (bits & 15) | [G_IN.SKILL, G_IN.SKILL2, G_IN.SKILL3][i]; }
      }
      if (p.chold || (id === 'serpent' && d >= 40)) { const x = q.x + b.tvx * lead - p.x, y = q.y + b.tvy * lead - p.y; aim = Math.atan2(y, x); b.aimD = Math.hypot(x, y); }
    }
    send(bits, aim);
  };
  return b;
}
// K 個同隊的人對一個測試角色，一條命。回傳 { win, t: [每個人活了幾秒] }
function rivalPlay(G, Lv, level, team, foe, seed, g, swap) {
  const R = seeded(seed * 7919 + g * 104729 + (swap ? 1 : 0)), S = seeded(seed * 31 + g * 977); Math.random = R; G.Room.W = G.W.weaponConfig;
  const maps = G.MAPS.order.filter((id) => id !== 'tokyo' && id !== 'trench'), room = new G.Room('rival', { maxPlayers: 8, mode: 'ffa', map: maps[Math.floor(S() * maps.length)], hooks: {}, testHooks: true });
  const sp = room.map.spawns, i = Math.floor(S() * sp.length); let j, t = 0; do { j = Math.floor(S() * sp.length); } while (++t < 200 && (j === i || Math.hypot(sp[i].x - sp[j].x, sp[i].y - sp[j].y) < 160));
  const kit = Math.floor(S() * 6), A = swap ? sp[j] : sp[i], B = swap ? sp[i] : sp[j], P = [], bots = [], side = (q) => (q.zb === 2 ? side(room.byId.get(q.mo) || q) : q.thrall ? 1 : q.side || 0);
  if (team.length > 1) {                                            // 同一隊：打不到彼此，記分板上也寫著同一隊
    room.mode = Object.assign({}, room.mode, { teams: true }); room.ally = (a, b) => !!a && !!b && a !== b && side(a) === side(b); const ro = room.roster.bind(room); room.roster = () => ro().map((r) => { while (r.length < 11) r.push(0); r.push(side(room.byId.get(r[0]))); return r; });
  }
  const join = (k, c, at) => { const p = room.addPlayer({ id: 'r' + k, emit() {} }, 'P' + k, { loadout: gearOf(G, c, kit) }); p.side = k < 0 ? 1 : 0; const q = [[0, 0], [22, 0], [0, 22], [-22, 0]][Math.max(0, k)]; p.x = at.x; p.y = at.y; if (!room.map.circleBlocked(at.x + q[0], at.y + q[1], 8)) { p.x += q[0]; p.y += q[1]; } if (room.carPlace) room.carPlace(p); return p; };
  const them = () => { const p = join(-1, foe, B); return { p, b: scripted(room, p, Lv.make(room, p, 'hard', R)) }; }, us = () => team.forEach((c, k) => { P[k] = join(k, c, A); bots[k] = Lv.make(room, P[k], level.split('+')[0], R); if (level.endsWith('+mute') && bots[k].mute) bots[k].mute(true); });
  let E; if (swap) { E = them(); us(); } else { us(); E = them(); }
  const life = team.map(() => LIMIT), cause = [], dig = [0, 0, 0, 0]; let win = false, left = team.length, wasDig = false, hitDig = false;      // dig：他拔劍時挨的傷害、全部挨的傷害、拔劍幾次、其中幾次有被打到（V0.50）
  for (let n = 0; n < LIMIT * G.CFG.TICK_RATE && left && !win; n++) {
    for (const b of swap ? [E.b].concat(bots) : bots.concat([E.b])) if (b.p.alive || !b.done) b.tick();
    room.step();
    for (const e of room.events) {
      if (e[0] === 'hit') { const k = P.findIndex((p) => p.id === e[1]); if (k >= 0) bots[k].hurt(e[2]); else if (e[1] === E.p.id) { E.b.hurt(e[2]); dig[1] += e[3]; if (E.p.bury) { dig[0] += e[3]; hitDig = true; } } }
      if (e[0] === 'die') { if (e[1] === E.p.id) win = true; const k = P.findIndex((p) => p.id === e[1]); if (k >= 0 && life[k] === LIMIT) { life[k] = n / G.CFG.TICK_RATE; left--; cause.push(e[3]); } }
    }
    if (!!E.p.bury !== wasDig) { wasDig = !wasDig; if (wasDig) { dig[2]++; hitDig = false; } else if (hitDig) dig[3]++; }
    for (let k = 0; k < P.length; k++) if (life[k] < LIMIT) { P[k].respawnAt = Infinity; bots[k].done = true; }
    room.broadcast();
  }
  return { win, life, cause, dig, errs: bots.reduce((a, b) => a + (b.stats.errors || 0), 0), hp: Math.max(0, E.p.hp) / E.p.maxHp };
}
function rivals(level, team, foe, n, seed) {
  const G = load(HERE), Lv = require(path.join(HERE, 'server/botlevels.js')), o = { win: 0, out: 0, n: 0, t: 0, lives: 0, errs: 0, hp: 0, d0: 0, d1: 0, d2: 0, d3: 0, by: {} };
  for (let g = 0; g < n / 2; g++) for (const s of [0, 1]) { const x = rivalPlay(G, Lv, level, team.split('+'), foe, seed, g, s); o.n++; if (x.win) o.win++; else if (x.life.some((t) => t === LIMIT)) o.out++; for (const t of x.life) { o.t += t; o.lives++; } o.errs += x.errs; o.hp += x.hp; x.dig.forEach((v, i) => { o['d' + i] += v; }); for (const c of x.cause) { const w = G.W.WEAPONS[c]; o.by[w ? w.id : c] = (o.by[w ? w.id : c] || 0) + 1; } }
  return o;
}

// ------------------------------------------------------------------ 分給幾個行程跑
function farm(jobs, each) {
  const par = Math.max(1, +process.env.PAR || 4);
  return new Promise((done) => {
    let run = 0;
    (function next() {
      while (run < par && jobs.length) {
        const j = jobs.shift(); run++; let buf = '';
        const p = spawn(process.execPath, [__filename, '--child'].concat(j.args.map(String)));
        p.stdout.on('data', (d) => { buf += d; }); p.stderr.on('data', (d) => { buf += d; });
        p.on('close', () => { run--; let r; try { r = JSON.parse(buf.slice(buf.lastIndexOf('\n{') + 1)); } catch (e) { console.error(buf.slice(0, 1500)); process.exitCode = 1; r = null; } each(j, r); next(); });
      }
      if (!run && !jobs.length) done();
    })();
  });
}
const half = (n) => Math.max(2, Math.ceil(n / 2) * 2);
const everyone = () => load(HERE).CH.list.filter((c) => !c.test && !c.npc && !c.retired).map((c) => c.id);

async function duel(la, lb, list, N, seed) {
  const pairs = list === 'all' ? everyone() : list.split(','), sum = {}, jobs = [], per = Math.min(half(N), 100);
  for (const c of pairs) { sum[c] = { win: 0, lose: 0, draw: 0, out: 0, n: 0, t: 0, errs: 0 }; for (let left = half(N), s = seed; left > 0; left -= per, s++) jobs.push({ c, args: ['duel', la, lb, c, Math.min(per, left), s] }); }
  await farm(jobs, (j, r) => { if (r) for (const k in sum[j.c]) sum[j.c][k] += r[k]; });
  console.log(`${la}（A）對 ${lb}（B），種子 ${seed} 起。勝率 = A 贏的場數 ÷ 全部場數`);
  for (const c of pairs) { const o = sum[c], p = o.win / o.n; console.log(`  ${c.padEnd(22)} ${String(o.win).padStart(4)} / ${o.n}　${(p * 100).toFixed(1)}% ±${(196 * Math.sqrt(p * (1 - p) / o.n)).toFixed(1)}　平手 ${o.draw}　逾時 ${o.out}　平均 ${(o.t / o.n).toFixed(1)} 秒${o.errs ? '　!! 程式出錯 ' + o.errs + ' 次' : ''}`); }
}
async function matrix(la, lb, N, seed, rows) {
  const all = everyone(), A = rows ? rows.split(',') : all, out = {}, jobs = []; for (const a of A) for (const b of all) jobs.push({ k: a + '/' + b, args: ['duel', la, lb, a + '/' + b, half(N), seed] });
  await farm(jobs, (j, r) => { out[j.k] = r; });
  console.log(`${la}（列）對 ${lb}（欄），每格 ${half(N)} 場，平手和逾時算半場`); console.log(' '.repeat(12) + all.map((b) => b.slice(0, 9).padStart(10)).join('') + '      平均');
  for (const a of A) { let s = 0; console.log(a.padEnd(12) + all.map((b) => { const o = out[a + '/' + b], w = o ? (o.win + (o.draw + o.out) / 2) / o.n * 100 : NaN; s += w; return w.toFixed(0).padStart(10); }).join('') + (s / all.length).toFixed(1).padStart(10)); }
  const slow = Object.keys(out).filter((k) => out[k].out / out[k].n >= 0.15).sort((x, y) => out[y].out / out[y].n - out[x].out / out[x].n); if (slow.length) console.log('常常打到逾時的（90 秒沒有人倒下，占幾成）：' + slow.map((k) => k + ' ' + Math.round(out[k].out / out[k].n * 100) + '%').join('、'));
}

const testers = () => load(HERE).CH.list.filter((c) => c.test && !c.npc).map((c) => c.id);
async function rival(level, list, foes, N, seed, K) {
  const A = list === 'all' ? everyone() : list.split(','), F = foes === 'all' ? testers() : foes.split(','), out = {}, jobs = [], per = Math.min(half(N), 20);
  const teams = K > 1 ? A.map((c, i) => Array.from({ length: K }, (_, k) => A[(i + k) % A.length]).join('+')) : A;
  for (const a of teams) for (const f of F) { out[a + '/' + f] = null; for (let left = half(N), s = seed; left > 0; left -= per, s++) jobs.push({ k: a + '/' + f, args: ['rival', level, a, f, Math.min(per, left), s] }); }
  await farm(jobs, (j, r) => { if (!r) return; const o = out[j.k]; if (!o) { out[j.k] = r; return; } for (const k in r) if (k !== 'by') o[k] += r[k]; for (const c in r.by) o.by[c] = (o.by[c] || 0) + r.by[c]; });
  console.log(`${level}${K > 1 ? ' × ' + K + '（同一隊）' : ''} 對上測試角色（困難的電腦操作；利刃、環繞世界之蛇、歌利亞勇士是固定腳本），每組 ${half(N)} 場，種子 ${seed} 起。勝率 % ／平均活幾秒（最多 ${LIMIT}）`);
  const wide = K > 1 ? 34 : 12; console.log(' '.repeat(wide) + F.map((f) => f.padStart(15)).join('')); const sum = F.map(() => [0, 0, 0, 0]); let errs = 0;
  for (const a of teams) console.log(a.padEnd(wide) + F.map((f, i) => { const o = out[a + '/' + f]; if (!o) return '?'.padStart(15); sum[i][0] += o.win; sum[i][1] += o.n; sum[i][2] += o.t; sum[i][3] += o.lives; errs += o.errs; return ((o.win / o.n * 100).toFixed(0) + '% / ' + (o.t / o.lives).toFixed(1)).padStart(15); }).join(''));
  console.log('平均'.padEnd(wide - 2) + sum.map((s) => ((s[0] / s[1] * 100).toFixed(1) + '% / ' + (s[2] / s[3]).toFixed(1)).padStart(15)).join(''));
  if (process.env.WHY) for (const k in out) if (out[k]) console.log('  ' + k + '　逾時 ' + out[k].out + '　他剩 ' + (out[k].hp / out[k].n * 100).toFixed(0) + '%' + (out[k].d2 ? '　拔劍 ' + out[k].d2 + ' 次、' + (out[k].d3 / out[k].d2 * 100).toFixed(0) + '% 有被打到，挨的傷害 ' + (out[k].d0 / Math.max(1, out[k].d1) * 100).toFixed(0) + '% 在拔劍時' : '') + '　死於 ' + Object.keys(out[k].by).sort((x, y) => out[k].by[y] - out[k].by[x]).map((c) => c + ' ' + out[k].by[c]).join('、'));
  if (errs) console.log('  !! 程式出錯 ' + errs + ' 次');
}

// ------------------------------------------------------------------ 每一刻花多久（和單機一樣：電腦想 → 房間推進 → 送出畫面，場上另外有一位真人）
function time(level, K, mode, secs) {
  const G = load(HERE), Lv = require(path.join(HERE, 'server/botlevels.js')), N = secs * G.CFG.TICK_RATE, think = new Float64Array(N).fill(1e9), sim = new Float64Array(N).fill(1e9); let errs = 0, early = false;
  for (let r = 0; r < 5; r++) {
    const R = seeded(7); Math.random = R;
    const room = new G.Room('time', { maxPlayers: 16, mode, map: 'city', hooks: {}, boss: 'boss_sovereign', eventOpen: () => true }), B = [];
    const me = room.addPlayer({ id: 'me', emit() {} }, '真人', { loadout: gearOf(G, 'vampire', 0) });
    for (let i = 0; i < K; i++) { const p = room.addPlayer({ id: 'b' + i, emit() {} }, 'b' + i, { loadout: G.Bots.pickLoadout(R, i, mode) }); B.push(eased(Lv.make(room, p, level, R))); }
    early = !!B[0].early;
    for (let n = 0; n < N; n++) {
      room.onInput(me, [n + 1, [1, 5, 4, 6, 2, 10, 8, 9][(n / 25 | 0) % 8], n * 0.05 % 3, 80]);
      const t0 = performance.now(); if (early) for (const b of B) b.early();
      const t1 = performance.now(); for (const b of B) b.tick();
      const t2 = performance.now(); room.step();
      for (const e of room.events) if (e[0] === 'hit') { const b = B.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); }
      room.broadcast(); const t3 = performance.now(), a = early ? t1 - t0 : t2 - t1; think[n] = Math.min(think[n], a); sim[n] = Math.min(sim[n], t3 - t0 - a);
    }
    errs += B.reduce((a, b) => a + (b.stats.errors || 0), 0);
  }
  const line = (a) => { const s = Array.from(a).sort((x, y) => x - y); return `平均 ${(s.reduce((x, y) => x + y, 0) / N).toFixed(3)}　99% ${s[Math.floor(N * 0.99)].toFixed(3)}　最慢 ${s[N - 1].toFixed(3)}`; };
  console.log(`${Lv.nameOf(level)} × ${K}（${mode}，${secs} 秒，毫秒／刻；一刻 33.3 毫秒、畫面一幀 16.7 毫秒）`);
  console.log(`  電腦思考　　　　　　　　　${line(think)}`); console.log(`  房間推進、送出畫面　　　　${line(sim)}`); console.log(`  合計　　　　　　　　　　　${line(think.map((v, i) => v + sim[i]))}`);
  if (early) console.log(`  單機攤到兩幀，重的那一幀　${line(think.map((v, i) => Math.max(v, sim[i])))}`);
  if (errs) console.log('  !! 程式出錯 ' + errs + ' 次');
}

// ------------------------------------------------------------------ 三級有沒有變
function scenes() {
  const L = [];
  for (const level of ['maggot', 'easy', 'normal', 'hard']) {
    for (const map of ['ruins', 'city', 'base']) L.push({ mode: 'ffa', map, level, bots: 7 });
    L.push({ mode: 'timed', map: 'warehouse', level, bots: 11 }, { mode: 'melee', map: 'ruins', level, bots: 5 }, { mode: 'highdmg', map: 'city', level, bots: 5 }, { mode: 'zombie', map: 'base', level, bots: 5 },
      { mode: 'boss', map: 'ruins', level, bots: 3, boss: 'boss_sovereign' }, { mode: 'boss', map: 'city', level, bots: 5, boss: 'boss_brandmgr' }, { mode: 'heist', level, bots: 7 });
  }
  L.push({ mode: 'heist', server: true });      // 連線版的補位電腦
  return L;
}
function scene(root, i, secs) {
  const G = load(root), { LocalServer } = require(path.join(root, 'server/local.js')), sc = scenes()[i], R = seeded(1000 + i * 77), hr = seeded(1005 + i * 77); Math.random = R;      // 真人的操作用另一條亂數
  let room, step, human;
  if (sc.server) {
    room = new G.Room('t', { maxPlayers: 16, mode: 'heist', hooks: {}, eventOpen: () => true }); human = room.addPlayer({ id: 'h1', emit() {} }, '測試員', { loadout: { c: 'vampire', t: 'frag', e: {} } });
    room.heist.sync(); step = () => { room.step(); room.broadcast(); };
  } else {
    const srv = new LocalServer({ defer: (f) => f(), rnd: Math.random, bots: sc.bots, level: sc.level, event: 'on' }), sock = srv.socket();
    sock.on('connect', () => sock.emit('join', { name: '測試員', mode: sc.mode, map: sc.map, boss: sc.boss, loadout: { c: 'wendigo', t: 'frag', e: {} } }, () => {})); sock.connect();
    room = srv.room; human = srv.human; step = () => srv.step();
  }
  let h = 2166136261, bits = 0, aim = 0; const marks = [];
  for (let n = 0; n < secs * G.CFG.TICK_RATE; n++) {
    if (n % 20 === 0) { bits = [1, 2, 4, 8, 5, 9, 6, 10][Math.floor(hr() * 8)] | (hr() < 0.6 ? 32 : 0) | (hr() < 0.2 ? 64 : 0) | (hr() < 0.3 ? 128 : 0) | (hr() < 0.2 ? 512 : 0) | (hr() < 0.1 ? 1024 : 0); aim = (hr() - 0.5) * 6; }
    if (room.byId.get(human.id) === human) room.onInput(human, [n + 1, bits, aim, 80]);
    step(); let s = room.match.state + '|';
    for (const p of room.players.values()) s += [p.id, p.x, p.y, p.aim, p.hp, p.armor, p.w, p.bits, p.alive ? 1 : 0, p.kills, p.deaths, p.st, p.chr.id, p.team, p.bag ? p.bag.length : 0].join(',') + ';';
    s += room.bullets.length + '/' + room.grenades.length + '/' + room.items.size;
    for (let q = 0; q < s.length; q++) { h ^= s.charCodeAt(q); h = Math.imul(h, 16777619) >>> 0; }
    if ((n + 1) % 300 === 0) marks.push(h.toString(16));
  }
  return { marks, rnd: R.n };
}
async function same(other) {
  const L = scenes(), a = [], b = [], jobs = []; for (let i = 0; i < L.length; i++) jobs.push({ i, to: a, args: ['scene', HERE, i, 60] }, { i, to: b, args: ['scene', path.resolve(other), i, 60] });
  await farm(jobs, (j, r) => { j.to[j.i] = r; }); let bad = 0;
  L.forEach((sc, i) => { const x = a[i], y = b[i]; if (x && y && x.rnd === y.rnd && x.marks.join() === y.marks.join()) return; bad++; const at = x && y ? x.marks.findIndex((m, k) => m !== y.marks[k]) : 0; console.log(`✗ ${JSON.stringify(sc)} 第 ${at * 10} ~ ${at * 10 + 10} 秒開始不一樣`); });
  console.log(bad ? `${bad} 個場景不一樣` : `${L.length} 個場景（各 60 秒）每一刻都一模一樣`); if (bad) process.exitCode = 1;
}

// 給 tools/bots-post.js（畫各定位站在哪裡）用：開一場三對三需要的東西
module.exports = { context: () => ({ G: load(HERE), Lv: require(path.join(HERE, 'server/botlevels.js')), seeded, gearOf, everyone: everyone() }) };
if (require.main === module) (async () => {
  const a = process.argv.slice(2), num = (v, d) => (v === undefined || !(+v > 0) ? d : +v);
  if (a[0] === '--child' && a[1] === 'team') { const G = load(HERE); console.log('\n' + JSON.stringify(Team.child({ G, Lv: require(path.join(HERE, 'server/botlevels.js')), seeded, gearOf, everyone: everyone() }, a[2], a[3], a[4], +a[5], +a[6], +a[7], a[8]))); return; }
  if (a[0] === '--child') { console.log('\n' + JSON.stringify(a[1] === 'duel' ? duels(a[2], a[3], a[4], +a[5], +a[6]) : a[1] === 'rival' ? rivals(a[2], a[3], a[4], +a[5], +a[6]) : scene(a[2], +a[3], +a[4]))); return; }
  if (a[0] === 'duel' && a[3]) await duel(a[1], a[2], a[3], num(a[4], 400), num(a[5], 1));
  else if (a[0] === 'matrix' && a[2]) await matrix(a[1], a[2], num(a[3], 40), num(a[4], 1), a[5]);
  else if (a[0] === 'rival' && a[3]) await rival(a[1], a[2], a[3], num(a[4], 60), num(a[5], 1), num(a[6], 1));
  else if (a[0] === 'team' && a[2]) await Team.run(farm, a[1], a[2], half(num(a[3], 200)), a[4] || 'last', a[5] || 'mix', num(a[6], 1));
  else if (a[0] === 'time' && a[1]) time(a[1], num(a[2], 6), a[3] || 'ffa', num(a[4], 120));
  else if (a[0] === 'same' && a[1]) await same(a[1]);
  else console.log(require('fs').readFileSync(__filename, 'utf8').split('*/')[0].split('\n').slice(2).map((l) => l.replace(/^ \* ?/, '')).join('\n'));
})();
