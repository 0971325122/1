'use strict';
/*
 * PIXEL ARENA - 奪旗（V0.69）的測試。直接在這個行程裡開房間，玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]；做法和 test/v41-clash.js 一樣。
 *
 *   執行： npm run test:ctf        環境變數 CTF_ONLY=文字：只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), MODES = require('../shared/modes.js'), MAPS = require('../shared/maps.js'), LINES = require('../shared/lines.js');
const { Nav, CELL } = require('../server/bots.js'), Levels = require('../server/botlevels.js'), { LocalServer } = require('../server/local.js'), { Room } = require('../server/room.js');
const M = MODES.get('ctf'), C = M.ctf, TICK = CFG.TICK_RATE, J = JSON.stringify, sec = (s) => Math.round(s * TICK), test = (n, f) => (process.env.CTF_ONLY && n.indexOf(process.env.CTF_ONLY) < 0 ? null : H.test(n, f));
CH.define({ id: 't_tank69', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function mk(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', mode: 'ctf', map: 'ruins', maxPlayers: 16, team: 0, hooks: {} }, o || {})); if (r.ctf && r.ctf.min === 0) r.ctf.sync = () => {}; return r; }
function join(r, name, team, ch) {
  const p = r.addPlayer({ id: 's-' + name + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } }, name); p.evs = []; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  r.debug(p, { cmd: 'ctf', team }); if (ch) { p.testW = null; p.testK = null; r.debug(p, { cmd: 'char', id: ch }); r.debug(p, { cmd: 'kit', w: null }); } return p;
}
function run(r, n, each) { for (let i = 0; i < n; i++) { for (const p of r.players.values()) if (p.in && !p.gone) r.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]); r.step(); if (r.tap) r.tap(r.events); r.broadcast(); if (each && each(i)) return i; } return n; }
function put(r, p, x, y) { if (!p.alive) { p.respawnAt = 0; run(r, 2); } for (const cmd of ['reset', 'cd0']) r.debug(p, { cmd }); r.debug(p, { cmd: 'tp', x, y, aim: 0 }); p.invulnUntil = 0; p.in.bits = 0; p.bits = 0; p.hp = p.maxHp; }
const kill = (r, v, a) => { v.invulnUntil = 0; r.damage(v, a || null, 1e6, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y }); }, ev = (p, k) => p.evs.filter((e) => e[0] === k);
// 兩隊各兩個人，已經開打；紅隊在左邊
function duel(o, a, x) { const r = mk(o), A = join(r, '甲', 0, a || 't_tank69'), B = join(r, '乙', 0, 't_tank69'), X = join(r, '丙', 1, x || 't_tank69'), Y = join(r, '丁', 1, 't_tank69'); run(r, 400, () => r.match.state === 1); r.debug(A, { cmd: 'ctf', flip: 0 }); const K = r.ctf, far = K.base(0); put(r, B, far.x + 40, far.y - 60); put(r, Y, K.base(1).x - 50, K.base(1).y - 60); run(r, 2); for (const p of [A, B, X, Y]) p.evs.length = 0; return { r, K, A, B, X, Y, H0: K.base(0), H1: K.base(1) }; }

function dist(nav, x, y) {
  const { cols, rows } = nav, D = new Float64Array(cols * rows).fill(1e9), s = nav.nearest(x, y), B = []; D[s] = 0; (B[0] = []).push(s);      // 一格一格往外擴（桶子照距離排）
  for (let b = 0; b < B.length; b++) for (const k of B[b] || []) { if (Math.floor(D[k] / 4) !== b) continue; const cx = k % cols, cy = (k / cols) | 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = cx + i, Y = cy + j, q = Y * cols + X; if ((!i && !j) || X < 0 || Y < 0 || X >= cols || Y >= rows || !nav.walk[q] || (i && j && (!nav.walk[cy * cols + X] || !nav.walk[Y * cols + cx]))) continue; const e = D[k] + CELL * (i && j ? 1.414 : 1); if (e < D[q] - 1e-6) { D[q] = e; const c = Math.floor(e / 4); (B[c] || (B[c] = [])).push(q); } } }
  return D;
}

(async () => {
  console.log('PIXEL ARENA 奪旗測試');
  group('設定與地圖');
  await test('需求的數字寫在設定檔；在模式清單裡、不是活動', () => {
    assert(MODES.order.includes('ctf') && !M.event && M.name === '奪旗' && M.timeLimit === 480 && M.respawn === 6 && M.rotateMap && !M.map, J(M)); assert(C.goal === 3 && C.slow === 0.1 && C.back === 10 && C.zone === 60 && C.regen === 3, J(C));
  });
  await test('每一張對戰地圖都有兩座旗台：在地圖兩端、站得住、旁邊空得出復活的位置，車也開得到；走到地圖中央的距離兩邊差 2% 以內。東京的在街道', () => {
    const out = []; for (const id of MAPS.order) {
      const s = C.stands[id], m = MAPS.byId[id]; assert(s && s.length === 2, id + ' 沒有'); const nav = Nav.of(m, 13), F = m.tokyo ? m.tokyo.floors[0] : { x: 0, y: 0, w: m.PW, h: m.PH }, c = nav.spotFor(F.x + F.w / 2, F.y + F.h / 2), D = dist(nav, c.x, c.y), d = s.map(([x, y]) => D[nav.nearest(x, y)]);
      assert(d.every((v) => v < 1e8) && Math.abs(d[0] - d[1]) / Math.max(...d) < 0.02, `${id}：${d.map(Math.round)}`); assert((s[0][0] - F.x) / F.w < 0.2 && (s[1][0] - F.x) / F.w > 0.8, id + ' 不在兩端'); for (const [x, y] of s) assert(!m.circleBlocked(x, y, 20), `${id} ${x},${y} 太擠`);
      if (m.tokyo) for (const [x, y] of s) assert(m.floorOf(x, y) === 0, '不在街道'); const r = mk({ map: id }); assert(r.ctf.round.every((q) => q.length >= 8), id + ' 復活的位置太少'); out.push(MAPS.byId[id].name + ' ' + d.map(Math.round).join('／')); }
    return out.join('、');
  });

  group('規則');
  await test('走到對方旗台拿旗、帶回自己旗台得 1 分；先到 3 分結束，贏的隊伍、得分最多的人寫在結算', () => {
    const { r, K, A, H0, H1, Y } = duel(); for (let i = 1; i <= 3; i++) { put(r, A, H1.x + 60, H1.y); run(r, 2); assert(!K.holds(A), '離旗 60 px 就拿到了'); put(r, A, H1.x + 8, H1.y); run(r, 1); assert(K.holds(A) === K.flags[1], '沒有拿到'); put(r, A, H0.x + 40, H0.y); run(r, 2); assert(K.score[0] === i - 1, '還沒到就得分'); put(r, A, H0.x + 10, H0.y); run(r, 1); assert(K.score[0] === i && K.flags[1].st === 0 && !K.holds(A), '第 ' + i + ' 分：' + K.score); }
    run(r, 3); assert(r.match.state === 2, '沒有結束'); const e = ev(Y, 'end')[0]; assert(e && e[2] === 'score' && e[5][0] === 0 && e[5][1] === 3 && e[5][2] === 0 && e[5][3] === A.id && e[5][4] === 3, J(e)); assert(ev(Y, 'cfp').length === 3 && ev(Y, 'cfc').length === 3, '對方收不到');
  });
  await test('自己的旗不在旗台：帶到了也不得分，旗送回來的那一刻才得', () => {
    const { r, K, A, B, X, H0, H1 } = duel(); put(r, X, H0.x, H0.y + 6); run(r, 1); assert(K.holds(X), '對方沒有拿到'); put(r, X, 500, 352); put(r, A, H1.x, H1.y); run(r, 1); put(r, A, H0.x, H0.y + 5); run(r, 20); assert(K.score[0] === 0 && K.holds(A) && ev(A, 'cfn').length === 1, '沒有旗也得分 ' + K.score);
    put(r, X, H0.x + 70, H0.y); kill(r, X, B); run(r, 1); assert(K.flags[0].st === 2, '沒掉下來'); put(r, B, K.flags[0].x, K.flags[0].y); run(r, 2); assert(K.score[0] === 1 && K.flags[0].st === 0, '送回來了沒得分 ' + K.score);
  });
  await test('扛旗的人倒下，旗掉在原地；自己人碰到立刻回旗台、敵方碰到接著扛、10 秒沒人碰自己回去', () => {
    const { r, K, A, B, X, Y, H1 } = duel({ map: 'base' }), PX = 232; const drop = () => { put(r, A, H1.x, H1.y); run(r, 1); put(r, A, PX, 352); run(r, 1); kill(r, A, X); run(r, 1); const f = K.flags[1]; assert(f.st === 2 && Math.hypot(f.x - PX, f.y - 352) < 3, J([f.st, f.x, f.y])); return f; };
    let f = drop(); put(r, Y, f.x + 10, f.y); run(r, 1); assert(f.st === 0 || K.flags[1].st === 0, '自己人碰到沒有回去'); assert(ev(A, 'cfr').some((e) => e[1] === Y.id), '沒有事件'); put(r, Y, H1.x - 90, H1.y); f = drop(); put(r, B, f.x - 10, f.y); run(r, 1); assert(K.holds(B), '隊友沒有接著扛'); kill(r, B, X); run(r, 1);
    run(r, sec(9.8)); assert(K.flags[1].st === 2 && K.flags[1].x === PX - 10, '太早回去'); run(r, sec(0.4)); assert(K.flags[1].st === 0 && ev(A, 'cfr').some((e) => e[1] === 0), '沒有自己回去');
  });
  await test('扛旗慢 10%；每個人都收得到兩面旗的位置和誰扛著（再遠也一樣）；離開、斷線也會掉旗', () => {
    const { r, K, A, X, H1 } = duel(); put(r, X, H1.x - 40, H1.y + 40); const go = () => { put(r, A, 200, 352); A.in.bits = IN.RIGHT; run(r, 8); const x = A.x; run(r, 15); const v = A.x - x; A.in.bits = 0; return v; }; const a = go(); r.debug(A, { cmd: 'ctf', give: 1 }); const b = go(); near(b / a, 0.9, 0.01, '速度'); run(r, 2);
    const q = X.snap.flg[1]; assert(q[0] === 1 && q[3] === A.id && Math.hypot(q[1] - A.x, q[2] - A.y) < 3 && Math.hypot(X.x - A.x, X.y - A.y) > 200, J(X.snap.flg)); assert(X.snap.hs.join() === '0,0,0,3', J(X.snap.hs)); r.detachPlayer(A.sid); run(r, 1); assert(K.flags[1].st === 2, '斷線沒有掉旗');
  });
  await test('自家區 60 px：自己人每秒回 3，敵人不會；倒下 6 秒後在自己的旗台旁邊復活', () => {
    const { r, A, X, H0 } = duel(); put(r, A, H0.x + 50, H0.y); put(r, X, H0.x - 30, H0.y + 30); A.hp = 100; X.hp = 100; r.ctf.flags[0].x += 0; run(r, sec(4)); near(A.hp, 112, 1, '自己人'); assert(X.hp <= 100, '敵人也回血'); put(r, A, H0.x + 72, H0.y); A.hp = 100; run(r, sec(2)); assert(A.hp === 100, '區外也回血');
    kill(r, A, X); const t0 = r.time; run(r, sec(9), () => A.alive); near(r.time - t0, 6, 0.15, '復活'); assert(Math.hypot(A.x - H0.x, A.y - H0.y) < 100, '復活的地方離旗台 ' + Math.hypot(A.x - H0.x, A.y - H0.y));
  });
  await test('8 分鐘到分數高的贏；平手延長到下一次得分', () => {
    for (const s of [[1, 0], [1, 1]]) { const { r, K, A, H1, H0 } = duel(); K.score = s.slice(); r.debug(A, { cmd: 'ctf', left: 0.1 }); run(r, 10); if (s[0] !== s[1]) { assert(r.match.state === 2 && ev(A, 'end')[0][5][0] === 0 && ev(A, 'end')[0][2] === 'time', '沒有照時間結束'); continue; } assert(r.match.state === 1 && ev(A, 'cfo').length === 1 && A.snap.hs[2] === 1, '沒有延長'); put(r, A, H1.x, H1.y); run(r, 1); put(r, A, H0.x, H0.y); run(r, 3); assert(r.match.state === 2 && ev(A, 'end')[0][2] === 'overtime', J(ev(A, 'end'))); }
  });

  group('角色');
  await test('會飛起來、瞬移的招式放了就掉旗，衝刺不會；每個角色把每個鍵按過一輪，旗子都沒有跟著人跳過去', () => {
    const fell = []; for (const id of CH.visible(true).map((c) => c.id).filter((i) => !/^t_/.test(i))) {
      const rnd = Math.random; Math.random = seeded(69); try { const { r, K, A, X } = duel({ map: 'base' }, id); for (let set = 0; set < (A.chr.sets ? 2 : 1); set++) for (const key of [IN.SPRINT | IN.RIGHT, IN.SKILL, IN.SKILL2, IN.SKILL3, IN.CSKILL, IN.FLY, IN.ULT]) {
        K.toHome(K.flags[1]); put(r, A, 232, 352); put(r, X, 290, 352); if (A.chr.sets) r.debug(A, { cmd: 'set', i: set }); r.debug(A, { cmd: 'cd0' }); r.debug(A, { cmd: 'ctf', give: 1 }); K.score = [0, 0]; A.in.aim = 0; A.in.d = 58; run(r, 2); let px = A.x, py = A.y, jump = 0, held = true; A.in.bits = key;
        run(r, sec(1.6), (i) => { if (i === 8) A.in.bits = 0; X.hp = X.maxHp; A.hp = A.maxHp; if (!A.alive) return true; if (K.holds(A)) { if (A.air && !A.air.cab && !A.grabbedBy) jump = Math.max(jump, 99); jump = Math.max(jump, Math.hypot(A.x - px, A.y - py)); } else held = false; px = A.x; py = A.y; }); assert(jump < 34, `${id} 第 ${set + 1} 套、按鍵 ${key}：旗子跟著跳了 ${jump.toFixed(0)} px`); if (key & IN.SPRINT) assert(held, id + ' 衝刺就掉旗'); else if (!held && A.alive) fell.push(CH.get(id).name + (key === IN.SKILL ? 'Q' : key === IN.SKILL2 ? 'E' : key === IN.SKILL3 ? 'C' : key === IN.CSKILL ? 'V' : key === IN.ULT ? 'R' : '空白')); } } finally { Math.random = rnd; } }
    { const { r, K, A } = duel({ map: 'base' }, 'vampire'); put(r, A, 232, 352); r.debug(A, { cmd: 'blood', n: 40 }); r.debug(A, { cmd: 'ctf', give: 1 }); A.in.d = 70; A.in.bits = IN.FLY; run(r, 4); assert(A.air && !K.holds(A) && K.flags[1].st === 2, '紅翼蝠王起飛沒有掉旗'); }
    assert(fell.length >= 4, fell.join()); return '會掉旗的：' + [...new Set(fell)].join('、');
  });
  await test('獵犬載著扛旗的隊友：旗還在乘客身上，開到旗台照樣得分；車被打爆旗就掉下來', () => {
    for (const boom of [0, 1]) { const { r, K, A, B, X, H0 } = duel({ map: 'base' }, 'hound'); put(r, A, 232, 352); put(r, B, 200, 352); r.debug(B, { cmd: 'ctf', give: 1 }); r.cabEnter(A, B, r.time); run(r, 3); assert(K.holds(B) && B.air && B.air.cab === A.id, '上車就掉旗'); if (boom) { kill(r, A, X); run(r, 1); assert(!K.holds(B) && K.flags[1].st === 2, '車爆了旗還在身上'); } else { A.x = H0.x + 4; A.y = H0.y; run(r, 3); assert(K.score[0] === 1, '坐在車上沒有得分 ' + J([B.x, B.y, H0])); } }
  });
  await test('皮行者偽裝著去拿旗就露餡，扛著的時候穿不上', () => {
    const { r, K, A, X, H1 } = duel({}, 'skinwalker'); r.debug(A, { cmd: 'skin', of: X.id, wear: 1 }); run(r, 1); assert(A.wr, '沒有穿上'); put; A.x = H1.x; A.y = H1.y; run(r, 2); assert(K.holds(A) && !A.wr, '還在偽裝'); assert(!ev(X, 'cfp').some((e) => e[1] !== A.id), '編號不對'); r.debug(A, { cmd: 'skin', of: X.id }); A.ccd.fill ? A.ccd.fill(0) : 0; r.debug(A, { cmd: 'cd0' }); A.in.bits = IN.SWAP; run(r, 40); assert(!A.wr && !A.don, '扛著旗穿上了');
  });
  await test('召喚物不能拿旗；在塔外、牆裡倒下的話旗掉在站得住的地方', () => {
    const { r, K, A, H1 } = duel({ map: 'tokyo' }); put(r, A, H1.x, H1.y); run(r, 1); assert(K.holds(A)); const F = r.map.tokyo.floors[2]; let gap = null, ok = null; for (let y = F.y0; y <= F.y1 && !gap; y++) for (let x = F.x0 + 1; x <= F.x1; x++) if (r.map.tiles[y][x] === 'V' && r.map.tiles[y][x - 1] !== 'V' && r.map.tiles[y][x - 1] !== 'X') { gap = { x: x * 16 + 24, y: y * 16 + 8 }; ok = { x: x * 16 - 8, y: y * 16 + 8 }; break; }
    assert(gap, '找不到邊緣'); A.x = ok.x; A.y = ok.y; r.ctf.after(r.time); const s = K.flags[1]; const at = [s.sx, s.sy]; A.x = gap.x; A.y = gap.y; r.kill(A, null, { w: 0, dir: 0 }); assert(K.flags[1].st === 2 && !r.map.circleBlocked(K.flags[1].x, K.flags[1].y, CFG.PLAYER_R) && Math.hypot(K.flags[1].x - at[0], K.flags[1].y - at[1]) < 20, J([K.flags[1].x, K.flags[1].y, at]));
    const { r: q, K: L, A: Z } = duel({ map: 'base' }, 'carrion'); q.debug(Z, { cmd: 'summon', x: 232, y: 352, n: 1 }); run(q, 2); const pet = [...q.players.values()].find((p) => p.zb === 2); assert(pet, '沒有召喚物'); pet.x = L.base(1).x; pet.y = L.base(1).y; q.step(); assert(L.flags[1].st === 0, '召喚物拿到旗了');
  });

  group('電腦');
  const bots = (lv, n, seed, secs, o) => { const rnd = Math.random; Math.random = seeded(seed); try { const r = mk(Object.assign({ level: lv, mate: lv, team: n, map: 'city' }, o)), h = o && o.human ? join(r, '真人', 0, 't_tank69') : null, log = { cfp: 0, cfc: 0, cfd: 0, cfr: 0, say: {} }; if (!h) { const z = join(r, '看', 0, 't_tank69'); z.hide = 1; } r.tap = (es) => { for (const e of es) if (log[e[0]] !== undefined) log[e[0]]++; }; run(r, sec(secs), () => r.match.state === 2); for (const b of r.ctf.bots) assert(!b.lastError, b.p.chr.id + '：' + (b.lastError && b.lastError.stack)); return { r, log }; } finally { Math.random = rnd; } };
  for (const [lv, least] of [['maggot', 0], ['easy', 1], ['normal', 2], ['hard', 2], ['nightmare', 1]]) if (Levels.LIST.some((l) => (l.id || l) === lv)) await test(`${lv}：三對三玩得起來——會拿旗、會送回、不出錯`, () => { const { r, log } = bots(lv, 3, 6900, 150); assert(r.ctf.bots.length >= 5, '電腦 ' + r.ctf.bots.length); assert(log.cfp >= least, J(log)); return J(log); });
  const scene = (seed, cast) => {      // 照劇本擺：cast = [[名字, 角色, 隊伍, x, y, 難度或 0], …]，位置相對於紅隊旗台／地圖
    const { squad } = require('./squad.js'), w = squad(seed, { mode: 'ctf', map: 'ruins', plain: true, hooks: {} }); const at = {}; for (const [n, c, t, x, y, lv] of cast) at[n] = lv ? w.bot(n, c, x, y, t, lv) : { p: w.man(n, c, x, y, t, () => 0) }; w.room.ctf.flip = 0; w.calm = true; w.start(); w.calm = false; w.room.ctf.flip = 0; for (const f of w.room.ctf.flags) w.room.ctf.toHome(f); for (const n in at) w.tough(at[n].p); return { w, at, K: w.room.ctf, H0: w.room.ctf.base(0), H1: w.room.ctf.base(1) };
  };
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  await test('夢魘：三個人有一個守旗台、其他的去搶；旗被拿走就追扛旗的人；旗掉在地上先去碰', () => {
    const S = scene(6910, [['甲', 'dullahan', 0, 200, 560, 'nightmare'], ['乙', 'lich', 0, 160, 520, 'nightmare'], ['丙', 'vampire', 0, 200, 500, 'nightmare'], ['敵', 't_tank69', 1, 900, 200, 0]]), { w, at, K, H0, H1 } = S, B = ['甲', '乙', '丙'].map((n) => at[n]); w.run(sec(4)); const home = B.filter((b) => gap(b.p, H0) < 130).length, out = B.filter((b) => gap(b.p, H1) < gap(H0, H1) - 220).length; assert(home === 1 && out === 2, `守 ${home}、搶 ${out}`);
    w.room.debug(at['敵'].p, { cmd: 'tp', x: 500, y: 352 }); w.room.debug(at['敵'].p, { cmd: 'ctf', give: 1 }); const d0 = Math.min(...B.map((b) => gap(b.p, at['敵'].p))); w.run(sec(3)); const d1 = B.filter((b) => gap(b.p, at['敵'].p) < 170).length; assert(d1 >= 2, `只有 ${d1} 個人追過去（原本最近 ${d0.toFixed(0)}）`);
    for (const k of ['flagged', 'gotflag']) void k; assert(w.posts.some((q) => q.m.k === LINES.CODE.flagged), '沒有喊旗被拿了'); K.spill(at['敵'].p, 0); w.room.debug(at['敵'].p, { cmd: 'tp', x: 940, y: 200 }); const i = w.run(sec(5), () => K.flags[0].st === 0); assert(K.flags[0].st === 0, '沒有人去碰'); assert(i < sec(4), '太慢'); for (const b of B) assert(!b.lastError, b.lastError && b.lastError.stack);
  });
  await test('夢魘：扛著旗往自己的旗台跑、會叫人護送；隊友會靠過去；血少、前面有敵人就往隊友那邊走', () => {
    const { w, at, K, H0 } = scene(6920, [['扛', 'imperial', 0, 560, 352, 'nightmare'], ['友', 'vampire', 0, 480, 250, 'nightmare'], ['敵', 't_tank69', 1, 700, 352, 0]]); w.run(12); w.room.debug(at['扛'].p, { cmd: 'ctf', give: 1 }); const d0 = gap(at['扛'].p, H0); w.run(sec(3)); assert(gap(at['扛'].p, H0) < d0 - 120, '沒有往家裡跑 ' + [d0, gap(at['扛'].p, H0)]); assert(gap(at['扛'].p, at['友'].p) < 150, '隊友沒有靠過來 ' + gap(at['扛'].p, at['友'].p)); assert(w.posts.some((q) => q.m.k === LINES.CODE.gotflag), '沒有說拿到旗'); void K;
    { const e = at['敵'].p, c = at['扛'].p; w.room.debug(c, { cmd: 'tp', x: 560, y: 352 }); if (!w.room.ctf.holds(c)) w.room.debug(c, { cmd: 'ctf', give: 1 }); w.run(sec(9), () => { e.x = Math.min(1000, c.x + 60); e.y = c.y; return w.posts.some((q) => q.m.k === LINES.CODE.shield); }); assert(w.posts.some((q) => q.m.k === LINES.CODE.shield), '被追著跑也沒有叫人護送'); }
    const S = scene(6921, [['扛', 'lich', 0, 560, 352, 'nightmare'], ['友', 't_tank69', 0, 640, 480, 0], ['敵', 't_tank69', 1, 440, 352, 0]]); w.calm = false; S.w.room.debug(S.at['扛'].p, { cmd: 'ctf', give: 1 }); const c = S.at['扛'].p, g0 = gap(c, S.at['友'].p); const step = S.w.room.step.bind(S.w.room); S.w.room.step = () => { step(); if (c.alive) c.hp = Math.round(c.maxHp * 0.25); }; S.w.run(sec(1.2)); assert(gap(c, S.at['友'].p) < g0 - 40, `離隊友 ${g0.toFixed(0)} → ${gap(c, S.at['友'].p).toFixed(0)}`);
  });
  await test('單機模式：人數照選的電腦分成兩隊，真人拿得到旗、收得到快照', () => {
    const srv = new LocalServer({ defer: (f) => f(), rnd: seeded(5), bots: 5, level: 'normal' }), s = srv.socket(); let snap = null; s.on('s', (m) => { if (m.flg) snap = m; }); s.on('connect', () => s.emit('join', { name: '我', mode: 'ctf', map: 'city', loadout: { c: 'vampire', t: 'frag', e: {} } }, () => {})); s.connect(); for (let i = 0; i < 90; i++) srv.tick ? srv.tick(1000 / 30) : srv.step(); assert(srv.room.mode.id === 'ctf' && srv.room.ctf, '沒有開起來'); const n = [0, 0]; for (const p of srv.room.players.values()) n[p.team]++; assert(n[0] === 3 && n[1] === 3, n); assert(snap && snap.flg.length === 2, '快照沒有旗'); 
  });
  await test('四句呼叫都有字、不超過上限，思維顯示的每一種去處都有名稱', () => { for (const k of ['flagged', 'gotflag', 'shield', 'flagdown']) assert(LINES.KINDS[LINES.CODE[k]].saw.length <= LINES.MAX, k); assert(['旗被拿了', '我拿到旗了', '護送我', '旗掉了'].every((t) => LINES.KINDS.some((k) => k && k.saw === t)), '字不對'); for (const k of ['frun', 'fmate', 'fwait', 'ftouch', 'fhunt', 'fescort', 'fguard', 'ftake', 'fheal']) assert(LINES.PLAN[k], k); });
  finish();
})();
