'use strict';
/*
 * PIXEL ARENA - 夢魘看定位的戰術（V0.49）的測試：八套看定位的、三套看模式的、怎麼選、識破、真人（玩家定位、接上他的動作）、副詞條、挑角色補位
 * 場景工具在 test/squad.js。有沒有比較會贏用 node tools/bots.js team nightmare+coin … 量，這裡只看有沒有照規則做。
 *   執行： npm run test:squad      SQUAD_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js'), { squad, OX, OY } = require('./squad.js');
const { group, assert, finish, CFG } = H, IN = CFG.IN, ONLY = process.env.SQUAD_ONLY;
const test = (name, fn) => (ONLY && !name.includes(ONLY) ? Promise.resolve() : H.test(name, fn));
const CH = require('../shared/characters.js'), Roles = require('../shared/roles.js'), LINES = require('../shared/lines.js'), MAPS = require('../shared/maps.js'), { ACT } = require('../shared/weapons.js');
const { PLAYS, BY } = require('../server/playbook-plays.js'), Bots = require('../server/bots.js'), Lineup = require('../server/lineup.js');
const SEC = CFG.TICK_RATE, CODE = LINES.CODE, J = JSON.stringify, NEW = PLAYS.filter((D) => D.squad);
const full = (p, k) => { p.hp = p.maxHp * (k || 1); }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// 走道：一條橫的、上下都是牆；用在封路和絞肉機
MAPS.byId.t_hall46 = require('../shared/map.js').create({ id: 't_hall46', name: '測試走道', theme: 'ruins', W: 70, H: 40, base: '.', build(h) { h.hollow(0, 0, 69, 39, '.'); for (let x = 20; x < 50; x++) { h.fill(x, 0, x, 16, '#'); h.fill(x, 22, x, 39, '#'); } for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });

const drift = (n) => (t) => [IN.UP, IN.DOWN][Math.floor(t / n) % 2], slow = (t) => (t % 60 < 6 ? IN.DOWN : t % 60 > 30 && t % 60 < 36 ? IN.UP : 0), still = () => [0, Math.PI, 60];
const chase = (i) => (t, m) => { if (!m.w) return 0; const a = m.w.B[i].p, dx = a.x - m.p.x, dy = a.y - m.p.y; m.aim = Math.atan2(dy, dx); return [(dx > 8 ? IN.RIGHT : dx < -8 ? IN.LEFT : 0) | (dy > 8 ? IN.DOWN : dy < -8 ? IN.UP : 0), m.aim, 60]; };
// us、them：[角色, x, y, 劇本, 幾成血]；o.only 只開某幾套戰術
function team(seed, us, them, o) {
  o = o || {}; const w = squad(seed, Object.assign({ plain: !o.gifts }, o.room)), X = o.x === undefined ? OX : o.x, Y = o.y === undefined ? OY : o.y;
  w.B = us.map(([c, x, y], i) => w.bot('電腦·A' + i, c, X + x, Y + y, 0)); w.E = them.map(([c, x, y, s], i) => w.man('敵' + i, c, X + x, Y + y, 1, s)); if (o.pre) o.pre(w); for (const b of w.B) b.limit({ only: o.only || [] }); w.calm = true; w.start();
  for (const m of w.men) m.w = w; us.forEach(([, , , , h], i) => { if (h) full(w.B[i].p, h); }); them.forEach(([, , , , h], i) => { if (h) full(w.E[i], h); }); if (o.set) o.set(w); w.run(6); w.calm = false; return w;
}
const sum = (w, id) => { const o = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }; for (const b of w.B) { const q = (b.stats.play || {})[id]; if (q) for (const k in o) o[k] += q[k]; } return o; };
const clean = (w) => { const b = w.B.find((q) => q.stats.errors); assert(!b, b && b.lastError && b.lastError.stack); };

(async () => {
  console.log('PIXEL ARENA 夢魘看定位的戰術測試');

  const S = {
    dig: { room: { mode: 'clash', map: 't_open35' }, x: 480, y: 300, us: [['wendigo', -30, 0], ['dullahan', -30, 110], ['lich', -90, 40]], them: [['wendigo', 10, 0, still], ['fortuna', 90, 100, slow]] },
    turn: { us: [['vampire', -30, -10], ['dullahan', -30, 20]], them: [['phantom', 10, 0, (t, m) => { m.n = (m.n || 0) + 1; return [m.n % 150 === 40 ? IN.SKILL : 0, 0, 60]; }], ['lich', 40, 34, slow]] },
    cross: { room: { mode: 'clash', map: 't_open35' }, x: 480, y: 320, us: [['lich', -120, 0], ['fortuna', -120, 24]], them: [['wendigo', 30, 0, slow]] },
    block: { room: { mode: 'clash', map: 't_hall46' }, x: 560, y: 304, us: [['lich', -60, 0], ['wendigo', -20, 14], ['vampire', -50, -14]], them: [['vampire', 10, 0, slow]] },
    net: { us: [['wendigo', -70, 0], ['vampire', -90, 40], ['dullahan', -90, -40]], them: [['lich', 90, 0, slow], ['vampire', 420, 200, still]], set: (w) => { w.room.damage(w.E[1], w.B[0].p, 999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: w.E[1].x, y: w.E[1].y }); w.E[1].respawnAt = 1e9; } },
    decoy: { us: [['phantom', -44, 0], ['vampire', -60, 70]], them: [['wendigo', 0, 0, chase(0)], ['lich', 60, 70, slow]] },
    starve: { us: [['lich', -60, 0, null, 0.35], ['dullahan', -40, 30]], them: [['wendigo', 50, 0, slow]], hold: [0.35, 1] },
    allin: { us: [['succubus', -90, 0], ['lich', -110, 30], ['vampire', -80, -30]], them: [['wendigo', 20, 0, slow]], bold: true },
    empty: { gifts: true, us: [['wendigo', -24, 0], ['dullahan', -150, -20], ['vampire', -20, 24]], them: [['wendigo', 20, 0, slow]], set: (w) => { for (const [x, y] of [[-215, -10], [-225, 20]]) w.room.debug(w.B[0].p, { cmd: 'heist', gift: { x: OX + x, y: OY + y } }); } },
    grind: { zombie: true, room: { mode: 'zombie', map: 't_hall46' }, x: 480, y: 304, us: [['wendigo', 0, 0], ['lich', -40, 10], ['vampire', -40, -10]], them: [] },
    shift: { boss: true, room: { mode: 'boss', boss: 'boss_sovereign' }, us: [['wendigo', 0, 0], ['dullahan', 30, 30]], them: [] }
  };

  group('資料');
  await test('八套看定位、三套看模式：名稱照原文，每一套都有步驟數、退路、一句話說明；給真人的位置都寫了要做什麼', async () => {
    assert(NEW.map((D) => LINES.PLAYS[D.code].name).join() === '挖心,轉火,十字,封路,收網,引開,餓他,梭哈,搬空,絞肉機,輪班', NEW.map((D) => D.id).join()); for (const D of NEW) { assert(D.how && D.steps >= 1 && D.back !== undefined && D.span > 0, D.id); for (const s of ['a', 'b', 'c']) if (!(D.need && D.need[s]) && D.first !== s && !(D.hold && s !== 'c')) { const u = LINES.JOB[D.id]; assert(u && (u[s] || s === 'c'), D.id + ' ' + s); if (u[s]) assert([...u[s]].length <= 10, u[s]); } }
    for (const k of ['fishy', 'core', 'lob', 'strung']) for (const s of [0, 1]) assert([...LINES.text(CODE[k], s)].length <= LINES.MAX, k); return NEW.length + ' 套';
  });
  await test('關掉的戰術（搬空，量過會變差）：電腦不會用，隊長的輪盤也不會出現；指名要量的時候才用得出來', async () => {
    assert(NEW.filter((D) => D.off).map((D) => D.id).join() === 'empty'); const w = team(1450, S.empty.us, S.empty.them, { only: ['empty'], gifts: true, set: S.empty.set }), M = w.B[0].mind; assert(M.playFits(BY.empty, M.tm.job || {})); w.B[0].limit({}); assert(!M.playFits(BY.empty, M.tm.job || {}) && M.playFits(BY.dig, {}) && !M.playFits(BY.grind, {}));
  });

  group('擺一個適合的場面，從喊到做完');
  for (const D of NEW) await test(`「${LINES.PLAYS[D.code].name}」：${D.how}`, async () => {
    const s = S[D.id], tot = { ask: 0, go: 0, done: 0, win: 0, miss: 0 };
    for (let g = 0; g < 20 && !tot.done; g++) {      // 擺不擺得出來要看開局（「十字」60 局大約開始 13 ~ 20 次），多試幾個
      const w = team((s.seed || 1400) + g * 7, s.us, s.them, { only: [D.id], room: s.room, set: s.set, x: s.x, y: s.y, gifts: s.gifts }); for (const e of w.E) if (e.alive) w.tough(e);
      if (s.bold) for (const b of w.B) { const say = b.mind.weigh; b.mind.weigh = function () { const r = say.apply(this, arguments); this.ch.r = 0.8; this.ch.s.near = true; return r; }; }      // 局面差一點點輸
      if (s.zombie) { w.room.debug(w.B[0].p, { cmd: 'zfreeze', on: true }); for (let i = 0; i < 8; i++) w.room.debug(w.B[0].p, { cmd: 'zspawn', x: 590 + (i % 4) * 16, y: 292 + Math.floor(i / 4) * 24, kind: 'zombie', aim: Math.PI }); }
      if (s.boss) { for (let i = 0; i < 900 && !(w.room.boss && w.room.boss.state === 3); i++) w.run(1); }
      w.run(14 * SEC, () => { for (const e of w.E) if (e.alive) full(e); w.B.forEach((b, i) => { if (b.p.alive) full(b.p, s.boss ? (i ? 1 : 0.5) : s.hold ? s.hold[i] : 1); }); return sum(w, D.id).done > 0; }); clean(w); const o = sum(w, D.id); for (const k in tot) tot[k] += o[k];
    }
    assert(tot.go > 0, '沒有開始過：' + J(tot)); assert(tot.done > 0, '沒有做完過：' + J(tot)); return `喊 ${tot.ask}、開始 ${tot.go}、做完 ${tot.done}`;
  });

  group('選哪一套');
  await test('好處差不多就選步驟少的；這一場成功或失敗過，機會跟著調；被看穿兩次整場少用（不會忘）', async () => {
    const w = team(1500, [['wendigo', -60, 0], ['vampire', -90, 30]], [['lich', 60, 0, slow]]), M = w.B[1].mind; w.run(20, () => { for (const b of w.B) full(b.p); full(w.E[0]); }); M.tm.rec = {}; const D = BY.starve, plan = D.plan, now = M.look.now;
    const fake = (id, v, steps) => { const q = BY[id]; return [q, q.plan, q.steps, () => ({ v, a: w.B[0].p.id, b: w.B[1].p.id, x: 0, y: 0 }), steps]; }, set = [fake('starve', 0.6, 1), fake('dig', 0.63, 3)]; w.B[0].limit({}); w.B[1].limit({});
    const others = PLAYS.filter((q) => q !== set[0][0] && q !== set[1][0]).map((q) => [q, q.plan]); try { for (const [q] of others) q.plan = () => null; for (const [q, , , f, n] of set) { q.plan = f; q.steps = n; } const pick = () => { M.tm.play = null; M.stance = false; M.wind = null; M.tm.playAt = 0; M.tm.wantAt = 0; M.tm.want = ''; M.playCall(now, M.knownMates(now)); return M.tm.want || (M.tm.play && M.tm.play.id); }; assert(pick() === 'starve', '沒有選步驟少的：' + pick()); set[1][0].plan = () => ({ v: 0.75, a: w.B[0].p.id, b: w.B[1].p.id, x: 0, y: 0 }); assert(pick() === 'dig', '差很多的時候沒有選好的'); } finally { for (const [q, p] of others) q.plan = p; for (const [q, p, n] of set) { q.plan = p; q.steps = n; } }
    M.tm.seen = { dig: 1 }; assert(M.worn(BY.dig, now) === 0); M.tm.seen.dig = 2; assert(M.worn(BY.dig, now) >= 0.2 && M.worn(BY.dig, now + 300) >= 0.2, '忘掉了'); assert(plan === D.plan);
  });
  await test('指揮先喊：沒有樂團指揮的時候由一個夢魘暫代，標籤不變；每個人算出來是同一個', async () => {
    const w = team(1501, [['wendigo', -40, 0], ['vampire', -70, 30], ['fortuna', -110, 0]], [['lich', 60, 0, slow]]); w.run(SEC, () => { for (const b of w.B) full(b.p); full(w.E[0]); }); const c = w.B.map((b) => b.mind.tm.job.chief); assert(c.every((q) => q === w.B[2].p.id), J(c)); assert(w.B.every((b) => b.mind.tm.job.acting) && w.B[2].mind.tm.crewL[0].main === 'support'); return '福爾圖娜暫代';
  });

  group('識破');
  await test('只有一個人單獨露面、他的隊友都不見了：說「好像在釣魚」，不追出去；看得到他的隊友就照打', async () => {
    const go = (hide, g) => { const w = team(1510 + g, [['wendigo', -40, 0], ['vampire', -70, 30]], [['vampire', 190, 0, still, 0.6], ['dullahan', hide ? 560 : 200, hide ? 330 : 30, still], ['lich', hide ? 580 : 210, hide ? 350 : -30, still]]); let far = 0; w.run(SEC * 3.5, () => { for (const b of w.B) full(b.p); full(w.E[0], 0.6); far = Math.max(far, ...w.B.map((b) => b.p.x - (OX - 40))); }); clean(w); return { said: w.posts.filter((q) => q.m.k === CODE.fishy).length, far }; };
    const y = [0, 1, 2].map((g) => go(true, g)), n = [0, 1, 2].map((g) => go(false, g)); assert(y.filter((q) => q.said).length >= 2, '沒有看出來：' + J(y)); assert(n.every((q) => !q.said), '看得到隊友也說是釣魚：' + J(n)); return `往前最多 ${y.map((q) => Math.round(q.far)).join('、')} px`;
  });
  await test('歌利亞抓起隊友：喊「他要丟人過來」，後排散開；被融合之線串住：喊「被串住，分開」，血最少的人先離開', async () => {
    const w = team(1520, [['fortuna', -150, 0], ['lich', -150, 20], ['wendigo', -100, 0]], [['goliath', 40, 0, still], ['dullahan', 60, 10, still]]); w.run(20); for (const b of w.B) { const t = b.mind.look.tracks.get(w.E[0].id); Object.defineProperty(t, 'act', { get: () => ACT.HOIST, set() {}, configurable: true }); } const d0 = dist(w.B[0].p, w.B[1].p); w.run(28); const l = w.posts.filter((q) => q.m.k === CODE.lob); assert(l.length === 1 && l[0].m.who === w.E[0].id, '喊了 ' + l.length + ' 次'); assert(dist(w.B[0].p, w.B[1].p) > d0 + 15, `沒有散開：${Math.round(d0)} → ${Math.round(dist(w.B[0].p, w.B[1].p))}`);
    const v = team(1521, [['vampire', -80, 0], ['dullahan', -80, 30, null, 0.4]], [['lich', 60, 0, (t, m) => { m.n = (m.n || 0) + 1; return [m.w && (m.k = (m.k || 0) + 1) > 14 && m.k < 18 ? IN.SKILL3 : 0, Math.PI, 140]; }]], { set: (q) => q.room.debug(q.E[0], { cmd: 'set', i: 1 }) }); let away = 0; v.run(SEC * 3, () => { full(v.E[0]); full(v.B[0].p); full(v.B[1].p, 0.4); if (['kite', 'retreat', 'relief', 'loot'].includes(v.B[1].mind.plan.id)) away++; }); const s = v.posts.filter((q) => q.m.k === CODE.strung); assert(s.length === 1, '串住了喊了 ' + s.length + ' 次；' + v.posts.map((q) => LINES.KINDS[q.m.k].id).join()); assert(away > 5, '血少的人沒有先離開');
  });
  await test('正面只剩坦克、他們的突擊不見了：說「好像要挖後排」，後排靠到隊友旁邊', async () => {
    let said = 0, close = 0; for (let g = 0; g < 4; g++) { const w = team(1530 + g, [['wendigo', -30, 0], ['vampire', -60, 10], ['fortuna', -190, 60]], [['wendigo', 20, 0, still], ['dullahan', 150, -60, (t) => (t < 9999 ? 0 : 0)], ['lich', 160, 60, still]]); w.run(SEC * 0.8, () => { for (const b of w.B) full(b.p); }); const d0 = dist(w.B[2].p, w.B[1].p); w.put(w.E[1], 1000, 640); w.put(w.E[2], 1020, 600); let near = 1e9; w.run(SEC * 5, () => { for (const b of w.B) full(b.p); full(w.E[0]); near = Math.min(near, dist(w.B[2].p, w.B[1].p), dist(w.B[2].p, w.B[0].p)); }); clean(w); if (w.posts.some((q) => q.m.k === CODE.core)) said++; if (near < Math.max(95, d0 - 20)) close++; } assert(said >= 3, `四次只看出 ${said} 次`); assert(close >= 3, `四次只靠過來 ${close} 次`); return `${said}/4`;
  });

  group('照模式');
  await test('團隊擊倒賽：領先而且剩不到 60 秒就守住——待在補給旁邊、不追出去；還早、或落後的時候照樣找人打', async () => {
    const go = (score, left) => { const w = team(1580, [['wendigo', -60, 0], ['vampire', -80, 30], ['lich', -90, -30]], [['lich', 500, 200, still]], { only: [], room: { mode: 'clash', map: 'city' }, x: 300, y: 330 }), S = w.room.map.supplies; w.room.debug(w.B[0].p, { cmd: 'clash', score, left, goal: 99 }); let safe = 0, walk = 0, near = 0, n = 0; const x = w.B[0].p; let px = x.x, py = x.y; w.run(SEC * 14, (i) => { for (const b of w.B) full(b.p); full(w.E[0]); w.put(w.E[0], 1000, 640); if (w.B[0].mind.tm.job && w.B[0].mind.tm.job.style.safe) safe++; walk += Math.hypot(x.x - px, x.y - py); px = x.x; py = x.y; if (i > SEC * 8) { n++; if (S.some((q) => Math.hypot(q.x - x.x, q.y - x.y) < 110)) near++; } }); clean(w); return { safe: safe > SEC * 5, walk: Math.round(walk), near: near / n }; };
    const y = go([12, 8], 50), n = go([8, 12], 50), e = go([12, 8], 200); assert(y.safe && !n.safe && !e.safe, J([y, n, e])); assert(y.near > 0.8, '沒有守在補給旁邊：' + J(y)); assert(n.walk > y.walk && e.walk > y.walk, '守住的時候還到處走：' + J([y, n, e])); return `14 秒走了：守住 ${y.walk}、落後 ${n.walk}、還早 ${e.walk} px`;
  });

  group('真人');
  await test('玩家定位：標籤寫「玩家・坦克」；不派工作；站在後面打的坦克，過幾秒就不算坦克，改成有人補位；回到前面又算回來', async () => {
    assert(Roles.label('tank', true) === '玩家・坦克' && Roles.label('tank') === '坦克'); let back = false; const w = squad(1540, { plain: true }), me = w.man('我', 'wendigo', OX - 40, OY, 0, (t, m) => { const x = back ? OX - 260 : OX - 30; return [Math.abs(m.p.x - x) < 6 ? 0 : m.p.x < x ? IN.RIGHT : IN.LEFT, 0, 60]; }), a = w.bot('電腦·A', 'dullahan', OX - 80, OY + 30, 0), b = w.bot('電腦·B', 'lich', OX - 110, OY - 30, 0), e = w.man('敵', 'wendigo', OX + 30, OY, 1, still); for (const q of [a, b]) q.limit({ only: [] }); w.start(); w.tough(e);
    const go = (s) => w.run(SEC * s, () => { full(me); full(a.p); full(b.p); if (dist(e, { x: OX + 30, y: OY }) > 12) w.put(e, OX + 30, OY); }), him = () => b.mind.tm.crewL.find((o) => o.id === me.id); go(6); assert(him().man && him().main === 'tank' && him().card === 'tank' && b.mind.tm.job.ref === me.id, J(him())); back = true; go(14); assert(him().main !== 'tank' && him().card === 'tank', '沒有看出他站在後面打：' + J([him().main, b.mind.tm.men[me.id]])); assert(b.mind.tm.job.style.run || b.mind.tm.job.front === a.p.id, J(b.mind.tm.job)); assert(w.room.manStyle && w.room.manStyle.get(me.sid), '房間沒有記下來'); back = false; go(14); assert(him().main === 'tank', '回到前面沒有算回來：' + J(b.mind.tm.men[me.id]));
    const J1 = b.mind.tm.job; assert(![J1.open, J1.front, J1.lead, J1.back, J1.rear, J1.last, J1.guard].concat(J1.cc).includes(me.id), '派了工作給真人'); return 'ok';
  });
  await test('真人先放了戰術的第一招：做得到下一步的夢魘不用問，直接接上', async () => {
    let on = 0; for (let g = 0; g < 4; g++) { const w = squad(1550 + g, { plain: true }), me = w.man('我', 'dullahan', OX - 90, OY, 0, (t, m) => { m.n = (m.n || 0) + 1; return [m.on && m.on++ < 5 ? IN.SKILL : 0, 0, 100]; }), a = w.bot('電腦·A', 'miko', OX - 110, OY + 30, 0), e = w.man('敵', 'lich', OX + 20, OY, 1, still); a.limit({ only: ['ram'] }); w.start(); w.tough(e); w.run(20); w.men[0].on = 1; let saw = null; w.run(SEC * 4, () => { full(me); full(a.p); const p = a.mind.tm.play; if (p && p.man && !saw) saw = { id: p.id, by: p.by === me.id, role: p.role }; }); if (saw && saw.by && saw.role === 'b') on++; assert(!w.posts.some((q) => q.m.k === CODE.play), '還是去問了'); } assert(on >= 3, `四次接上 ${on} 次`); return `${on}/4`;
  });
  await test('敵方的真人：不會因為是真人就先打他；固定的對戰資料少看一點', async () => {
    const seen = [], go = (name) => { const w = squad(1560, { plain: true }), a = w.bot('電腦·A', 'vampire', OX - 60, OY, 0), b = w.bot('電腦·B', 'lich', OX - 80, OY + 40, 0), e = w.man(name, 'dullahan', OX + 40, OY - 30, 1, still), f = w.man('電腦·二', 'dullahan', OX + 40, OY + 30, 1, still); w.start(); let n = 0, k = 0; w.run(SEC * 4, () => { for (const q of [e, f, a.p, b.p]) full(q); if (a.mind.T) { k++; if (a.mind.T.id === e.id) n++; } }); seen.push(a.mind.human(e.id)); return n / Math.max(1, k); }; const m = go('真人甲'), c = go('電腦·一'); assert(seen[0] === true && seen[1] === false, J(seen)); assert(Math.abs(m - c) < 0.35, `真人 ${m.toFixed(2)}、電腦 ${c.toFixed(2)}`); return `被當成目標的時間：真人 ${(m * 100).toFixed(0)}%、電腦 ${(c * 100).toFixed(0)}%`;
  });

  group('副詞條');
  await test('勇士歌利亞、永恆血夜、Furioso 看得出是超級戰士；勇士歌利亞一結束，對手反打、他自己先退', async () => {
    const L = CH.lure, sup = (id, bits, lx, x) => !!Roles.of(CH.get(id), bits, lx, x).is.super; assert(sup('goliath', 0, L.CHAMP) && !sup('goliath', 0, 0) && sup('vampire', 8, 0, { act: ACT.CHAR_CAST }) && !sup('vampire', 8, 0, { act: 0 }) && !sup('vampire', 0, 0, { act: ACT.CHAR_CAST }) && sup('phantom', 0, 0, { fan: 9 }) && !sup('phantom', 0, 0, { fan: 8 }) && sup('succubus', 0, 3 << L.STAGE_SHIFT));
    const w = team(1570, [['vampire', -120, 0], ['dullahan', -140, 30]], [['goliath', 30, 0, still]]), M = w.B[0].mind; w.run(10); M.tm.peak[w.E[0].id] = { on: true, end: 0 }; w.run(12, () => full(w.E[0])); assert(M.ebbing(w.E[0].id, M.look.now), '沒有發現他的強勢結束了'); const why = new Set(); w.run(SEC, () => { full(w.E[0]); for (const b of w.B) if (b.mind.ch.said) why.add(b.mind.ch.said.why); }); assert(why.has('r_ebb'), [...why].join());
  });
  await test('保護單位身邊留一個人：離他最近的那個；坦克、滲透、特種的人不用', async () => {
    const w = team(1571, [['wendigo', -30, 0], ['marksman', -200, 0], ['lich', -150, 20], ['skinwalker', -160, -20]], [['vampire', 60, 0, slow]]); w.run(SEC, () => { for (const b of w.B) full(b.p); full(w.E[0]); }); const j = w.B[0].mind.tm.job; assert(j.vip === w.B[1].p.id && j.guard === w.B[2].p.id, J([j.vip, j.guard, w.B.map((b) => b.p.id)]));
  });

  group('挑角色補位');
  await test('夢魘挑角色：指揮要三名夢魘以上、特種要坦克主攻手控場都有了，各只有一個；先補隊上沒有的定位；真人照實際的打法算', async () => {
    const all = Bots.ARCHETYPES.map((a, i) => i), R = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(); let sp = 0; for (let g = 0; g < 300; g++) { const o = all.map((i) => [R(), i]).sort((a, b) => a[0] - b[0]).map((q) => q[1]), n = 2 + g % 5, have = [{ c: ['wendigo', 'vampire', 'lich', 'fortuna'][g % 4] }]; for (let k = 0; k < n; k++) { const before = new Set(have.map((h) => Lineup.mainOf(h.c))), i = Lineup.pick(o, have, n), c = Bots.ARCHETYPES[i].c, m = Lineup.mainOf(c); if (m === 'special') { sp++; assert(before.has('tank') && before.has('carry') && before.has('control') && !before.has('special'), J(have)); } if (m === 'chief') assert(n >= 3 && !before.has('chief')); if (before.size < 5 && k < 3) assert(!before.has(m), '已經有了還選 ' + m + J(have)); have.push({ c }); } } assert(sp > 10, '特種幾乎沒有被選到');
    const o = [all.find((i) => Bots.ARCHETYPES[i].c === 'wendigo'), all.find((i) => Bots.ARCHETYPES[i].c === 'lich')]; assert(Bots.ARCHETYPES[Lineup.pick(o, [{ c: 'goliath' }], 2)].c === 'lich' && Bots.ARCHETYPES[Lineup.pick(o, [{ c: 'goliath', main: 'carry' }], 2)].c === 'wendigo', '沒有照真人實際的打法補');
  });
  finish();
})();
