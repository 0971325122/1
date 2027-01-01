'use strict';
/*
 * PIXEL ARENA - 團隊擊倒賽（V0.41）的測試
 *
 * 和 test/v22-heist.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]。
 * 分隊和補位的底層（server/teams.js）偷禮物也在用，那一邊由 test/v22-heist.js 檢查。
 *
 *   執行： npm run test:clash        環境變數 CLASH_ONLY=文字：只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const MODES = require('../shared/modes.js');
const MAPS = require('../shared/maps.js');
const LINES = require('../shared/lines.js');
const Bots = require('../server/bots.js');
const { LocalServer } = require('../server/local.js');
const { Room } = require('../server/room.js');
const TICK = CFG.TICK_RATE, M = MODES.get('clash'), C = M.clash, J = JSON.stringify, PORT = parseInt(process.env.TEST_PORT, 10) || 3994, ONLY = process.env.CLASH_ONLY || '';
const test = (name, fn) => (ONLY && name.indexOf(ONLY) < 0 ? null : H.test(name, fn));

CH.define({ id: 't_tank41', name: '測試厚血', stats: { hp: 90000 }, weapons: ['dagger'] });
function seeded(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 預設不要電腦補位（team: undefined 才會補）
function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', mode: 'clash', map: 'base', maxPlayers: 16, team: 0 }, o || {})); if (r.sides.min === 0) r.sides.sync = () => {}; return r; }
function join(room, name, team, ch, o) {
  const p = room.addPlayer({ id: 's-' + name + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (m.e) for (const e of m.e) p.evs.push(e); } }, name, o);
  p.evs = []; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (team !== undefined) room.debug(p, { cmd: 'clash', team });
  if (ch) as(room, p, ch);
  return p;
}
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); p.hp = p.maxHp; }
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK), cl = (room, p, d) => room.debug(p, Object.assign({ cmd: 'clash' }, d)), row = (p, id) => (p.ro || []).find((r) => r[0] === id);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 2); }
  for (const cmd of ['reset', 'cd0']) room.debug(p, { cmd }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp;
}
const kill = (room, v, a) => { v.invulnUntil = 0; room.damage(v, a || null, 1e6, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y }); };
const count = (r) => { const n = [0, 0]; for (const p of r.players.values()) if (!p.zb && !p.gone) n[p.team]++; return n; };
const OX = 232, OY = 352;                                // 軍事基地的空地

(async () => {
  console.log('PIXEL ARENA 團隊擊倒賽測試');

  group('設定與分隊');
  await test('長期都在的一般模式：不是活動、在模式清單裡；數字寫在設定檔，說明和數字對得上', () => {
    assert(MODES.order.includes('clash') && !M.event && MODES.open('clash', Date.UTC(2030, 5, 1)) && MODES.open('clash', 0, 'off'), '會被活動開關關掉');
    assert(M.name === '團隊擊倒賽' && M.timeLimit === 360 && C.each === 10 && C.teamMin === 3 && C.teamMax === 8 && C.soloMin === 1 && M.rotateMap && !M.map && !M.coop, J([M.timeLimit, C]));
    assert(M.teams.map((t) => t.name).join() === '紅隊,冰藍隊' && !/聖誕|鹿角|禮物/.test(J(M)), J(M.teams));
  });
  await test('連線：一個人也開得起來，電腦補到 3 對 3；真人越來越多兩隊永遠一樣多，最多 8 對 8，真人不會差超過一個', () => {
    const r = mkRoom({ team: undefined }), hum = []; hum.push(join(r, '甲')); run(r, 5);
    assert(J(count(r)) === '[3,3]' && r.size === 1 && r.match.state === 1 && r.sides.goal === 30, J([count(r), r.size, r.sides.goal]));
    for (let i = 0; i < 15; i++) { hum.push(join(r, 'p' + i)); run(r, 32); const c = count(r), h = [r.sides.humans(0), r.sides.humans(1)]; assert(c[0] === c[1] && Math.abs(h[0] - h[1]) <= 1, J([i, c, h])); }
    assert(J(count(r)) === '[8,8]' && r.size === 16 && r.full && !r.sides.bots.length && r.sides.goal === 30, J([count(r), r.size, r.sides.goal]));
    const red = hum.filter((p) => p.team === 0); for (const p of red.slice(0, 6)) r.removePlayer(p.sid); run(r, 40); assert(J(count(r)) === '[8,8]' && r.sides.bots.length === 6, '一隊走了六個人：' + J(count(r)));
    const late = join(r, '晚來的'); run(r, 40); assert(late.team === 0 && J(count(r)) === '[8,8]', '晚來的要進人少的那一隊');
    for (const p of [...r.players.values()]) if (!p.fill) r.removePlayer(p.sid); assert(r.size === 0 && r.liveCount === 0, '電腦讓空房間留著');
  });
  await test('斷線的人由電腦頂著，連回來電腦就離開；隊伍、戰績和比分都還在', () => {
    const r = mkRoom({ team: undefined }), a = join(r, '甲', undefined, null, { rk: 'key-a' }), b = join(r, '乙'); run(r, 40); a.kills = 4; cl(r, a, { score: [6, 5] }); const t = a.team;
    r.detachPlayer(a.sid); run(r, 40); assert(J(count(r)) === '[3,3]' && r.sides.bots.length === 5, '沒有補上：' + J(count(r)));
    const back = r.resumePlayer('key-a', { id: 'new', emit() {} }); run(r, 40); assert(back === a && a.team === t && a.kills === 4 && a.alive && J(count(r)) === '[3,3]' && r.sides.bots.length === 4 && J(r.sides.score) !== '[0,0]', J([a.team, a.kills, count(r), r.sides.bots.length])); assert(b.alive !== undefined);
  });
  await test('單機：照選的電腦數量平分（1 名 = 1 對 1 … 15 名 = 8 對 8），目標分數 = 每隊人數 × 10；隊友和對手的難度分開，打到一半改也算', () => {
    const out = [];
    for (const n of [1, 3, 5, 7, 11, 15]) {
      const s = new LocalServer({ bots: n, level: 'hard', mate: 'easy', defer: (f) => f(), rnd: seeded(n) }), k = s.socket(); k.on('connect', () => k.emit('join', { name: '我', mode: 'clash' }, () => {})); k.connect(); for (let i = 0; i < 40; i++) s.step();
      const R = s.room, me = s.human, c = count(R), w = (n + 1) / 2; assert(c[0] === w && c[1] === w && R.sides.goal === w * 10 && s.bots === n, J([n, c, R.sides.goal, s.bots]));
      assert(R.sides.bots.every((b) => b.level === (b.p.team === me.team ? 'easy' : 'hard')), R.sides.bots.map((b) => b.p.team + b.level).join()); out.push(w + ' 對 ' + w);
      if (n === 5) { s.configure({ level: 'nightmare', mate: 'maggot' }); assert(R.sides.bots.every((b) => b.level === (b.p.team === me.team ? 'maggot' : 'nightmare')), '改難度'); }
    }
    return out.join('、');
  });

  group('出生與復活');
  await test('開場兩隊各在地圖的一半，哪一邊每一局隨機；五張地圖都分得開', () => {
    const side = [0, 0];
    for (let k = 0; k < 20; k++) {
      const r = mkRoom({ map: MAPS.order[k % 5], team: 8, rnd: null }); r.sides.sync(); const x = [[], []]; for (const p of r.players.values()) x[p.team].push(p.x);
      const L = Math.max(...x[0]) <= Math.min(...x[1]), R = Math.max(...x[1]) <= Math.min(...x[0]); assert(L || R, r.map.id + ' 兩隊混在一起 ' + J(x)); side[L ? 0 : 1]++;
      const at = [...r.players.values()].map((p) => p.x + ',' + p.y); assert(new Set(at).size === 16, r.map.id + ' 有人疊在一起');
    }
    assert(side[0] > 2 && side[1] > 2, '紅隊老是在同一邊 ' + J(side)); return '紅隊在左 ' + side[0] + ' 次、在右 ' + side[1] + ' 次';
  });
  await test('開打後復活：不在敵人 200 px 內、離隊友比離敵人近；3 秒後復活，照樣有 2 秒無敵', () => {
    let foe = 0, pal = 0, n = 0;
    for (const id of MAPS.order) {
      const r = mkRoom({ map: id }), a = join(r, '甲', 0), m = join(r, '友', 0, 't_tank41'), e = join(r, '敵', 1, 't_tank41'); run(r, sec(2)); const S = r.map.spawns;
      for (let i = 0; i < 6; i++) {
        const p = S[i * 3 % S.length], q = S.slice().sort((u, v) => Math.hypot(v.x - p.x, v.y - p.y) - Math.hypot(u.x - p.x, u.y - p.y))[0]; place(r, m, p.x, p.y); place(r, e, q.x, q.y); kill(r, a, e);
        const t = run(r, sec(5), () => { r.debug(m, { cmd: 'tp', x: p.x, y: p.y }); r.debug(e, { cmd: 'tp', x: q.x, y: q.y }); return a.alive; }); near(t / TICK, 3, 0.1, '幾秒復活'); assert(a.invulnUntil - r.time > 1.8, '沒有無敵');
        const df = Math.hypot(a.x - q.x, a.y - q.y), dm = Math.hypot(a.x - p.x, a.y - p.y); assert(df > 200, id + ' 復活在敵人旁邊 ' + Math.round(df)); foe += df; pal += dm; n++;
      }
    }
    assert(pal / n < foe / n, '離隊友比較遠'); return '平均離敵人 ' + Math.round(foe / n) + '、離隊友 ' + Math.round(pal / n) + ' px';
  });

  group('分數與勝負');
  await test('打倒對方得 1 分；召喚物打倒的算主人那一隊；炸死自己不加不扣；打倒人的人離開了分數還在', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'carrion'), b = join(r, '乙', 1), k = r.sides; run(r, 5); kill(r, b, a); run(r, 2); assert(J(k.score) === '[1,0]' && a.kills === 1 && J(a.snap.hs) === J([1, 0, 0, k.goal]), J([k.score, a.snap.hs]));
    run(r, sec(4)); r.debug(a, { cmd: 'summon', x: b.x + 20, y: b.y, n: 1 }); run(r, 1); const z = [...r.players.values()].find((q) => q.zb === 2); assert(z && z.team === 0 && row(b, z.id) !== undefined, '召喚物的隊伍'); kill(r, b, z); assert(J(k.score) === '[2,0]', '召喚物 ' + J(k.score));
    a.invulnUntil = 0; kill(r, a, a); assert(!a.alive && J(k.score) === '[2,0]', '炸死自己 ' + J(k.score)); run(r, sec(4)); kill(r, a, null); assert(J(k.score) === '[2,0]', '沒有主人的傷害'); r.removePlayer(a.sid); run(r, 3); assert(J(k.score) === '[2,0]', '離開後 ' + J(k.score));
  });
  await test('先到目標就結束：結算寫著哪一隊贏、比分、擊倒最多的人，表格帶著隊伍；贏的整隊都算勝場，擊殺照一般模式記', () => {
    const st = [], r = mkRoom({ hooks: { onStats: (d) => st.push(d) } }), a = join(r, '甲', 0, null, { pid: 1 }), a2 = join(r, '甲二', 0, null, { pid: 2 }), b = join(r, '乙', 1, null, { pid: 3 }); run(r, 5); cl(r, a, { goal: 3 });
    for (let i = 0; i < 3; i++) { kill(r, b, i < 2 ? a : a2); if (i < 2) { assert(r.match.state === 1); run(r, sec(4)); } } run(r, 2);
    const e = b.evs.find((x) => x[0] === 'end'); assert(r.match.state === 2 && e && e[2] === 'score' && J(e[5]) === J([0, 3, 0, a.id, 2, 0, 0]), J(e)); assert(e[3].every((x) => x.length === 5 && x[4] === r.byId.get(x[0]).team), J(e[3]));
    const w = Object.fromEntries(st.map((d) => [d.pid, d])); assert(w[1].win && w[2].win && !w[3].win && w[1].kills === 2 && w[3].deaths === 3 && w[1].match === 1 && w[1].mode === 'clash' && w[1].wave === undefined, J(st));
  });
  await test('時間到分數高的贏；平手就延長，下一次擊倒馬上結束；兩隊同一刻一起到目標要再打一個', () => {
    const one = (score, left) => { const r = mkRoom(), a = join(r, '甲', 0), b = join(r, '乙', 1); run(r, 5); cl(r, a, { goal: 10, score, left }); run(r, 40); return { r, a, b, end: () => { const e = a.evs.find((x) => x[0] === 'end'); return e && [e[2], e[5][0]].join(); } }; };
    assert(one([4, 6], 0.2).end() === 'time,1', '時間到'); const o = one([5, 5], 0.2); assert(!o.end() && o.r.sides.ot && o.a.snap.hs[2] === 1, '沒有延長'); run(o.r, sec(20)); assert(!o.end(), '延長沒有上限'); kill(o.r, o.a, o.b); run(o.r, 2); assert(o.end() === 'overtime,1', o.end());
    const s = one([9, 9], 60); kill(s.r, s.a, s.b); kill(s.r, s.b, s.a); run(s.r, 3); assert(J(s.r.sides.score) === '[10,10]' && !s.end(), '同時到目標 ' + J(s.r.sides.score)); run(s.r, sec(4)); kill(s.r, s.b, s.a); run(s.r, 2); assert(s.end() === 'score,0', s.end());
  });
  await test('下一回合：比分歸零、換地圖、重新分隊（真人平均分兩邊）、電腦換一批', () => {
    const r = mkRoom({ team: undefined, map: undefined }), hum = ['甲', '乙', '丙', '丁'].map((n) => join(r, n)), seen = new Set(); run(r, 5);
    for (let k = 0; k < 8; k++) { const map = r.map.id, bots = r.sides.bots.map((b) => b.p.sid).join(); cl(r, hum[0], { score: [30, 2] }); const n = run(r, sec(20), () => r.match.state === 1 && r.map.id !== map); near(n / TICK, M.intermission, 0.3, '結算多久'); assert(J(r.sides.score) === '[0,0]' && r.sides.humans(0) === 2 && J(count(r)) === '[3,3]' && r.sides.bots.map((b) => b.p.sid).join() !== bots, J([r.sides.score, count(r)])); seen.add(hum.map((p) => p.team).join('')); }
    assert(seen.size >= 3, '每次都一樣的隊伍 ' + [...seen].join());
  });

  group('隊友打不到');
  // 站在隊友和敵人中間，把這個角色的每一個按鍵、每一把武器、每一套技能都按過
  const BAD = ['charm', 'vex', 'grabbedBy', 'pin', 'nl', 'mk', 'dim', 'fear', 'link', 'mute', 'wt', 'bleeds', 'abj', 'bow', 'envd', 'hxf', 'nmk', 'bsl', 'fsl', 'grip', 'stunUntil', 'gbUntil', 'pan', 'tangle', 'ember', 'empt', 'bind', 'scorch', 'kneel', 'dst', 'blm', 'topUntil', 'tgt' /* V0.64：被獵犬標定 */, 'sear' /* V0.64.2：砲彈的火 */];
  const ids = CH.list ? CH.list.filter((c) => !c.npc && !c.retired && !/^t_/.test(c.id)).map((c) => c.id) : CH.filter((c) => !c.npc && !c.retired && !/^t_/.test(c.id)).map((c) => c.id);
  await test('每一個角色把所有按鍵按過一輪：隊友一滴血都沒少、沒有中任何負面狀態、沒有被推動；同樣距離的敵人都打得到（數字 = 有幾個鍵影響到敵人）', () => {
    const keys = [IN.FIRE, IN.FIRE, IN.SKILL, IN.SKILL2, IN.SKILL3, IN.THROW, IN.CSKILL, IN.FLY, IN.ULT, IN.ALT, IN.SWAP], out = []; assert(ids.length >= 16, ids.join());
    for (const [k, id] of ids.entries()) {
      const rnd = Math.random; Math.random = seeded(700 + k);
      try {
        const r = mkRoom(), a = join(r, '甲', 0, id), m = join(r, '友', 0, 't_tank41'), e = join(r, '敵', 1, 't_tank41'); run(r, 5); let hurt = 0; const hit = new Set(), W = a.slots ? a.slots.length : 1;
        for (let set = 0; set < (a.chr.sets ? 2 : 1); set++) for (let w = 0; w < W; w++) for (const [n, key] of keys.entries()) {      // 第一下朝兩個人中間，第二下對準敵人
          if (key === IN.SWAP && a.chr.sets) continue; if (key === IN.ULT && a.chr.id === 'conductor') continue;      // 從頭再奏本來就會把隊友拉回去（v47-conductor.js 有測）
          const D = key === IN.THROW ? 62 : key === IN.FIRE ? 14 : 24, aim = n === 1 || key === IN.ULT || key === IN.ALT ? Math.atan2(9, D) : 0; place(r, a, OX, OY, aim); place(r, m, OX + D, OY - 9); place(r, e, OX + D, OY + 9); if (a.chr.id === 'skinwalker') r.debug(a, { cmd: 'skin', of: e.id }); if (a.chr.id === 'yulefiend') r.debug(a, { cmd: 'yule', gifts: ['coal', 'prank'] }); r.debug(a, { cmd: 'blood', n: 100 }); r.debug(a, { cmd: 'lure', kills: 4 }); r.debug(a, { cmd: 'pact', free: 1 }); r.debug(a, { cmd: 'monarch', hv: 0, ov: 100 }); r.debug(a, { cmd: 'hunger', n: 15, full: true }); r.debug(a, { cmd: 'oath', n: 100 }); r.debug(a, { cmd: 'miko', ofr: 10 });
          if (a.chr.sets) r.debug(a, { cmd: 'set', i: set }); if (w) r.onSwitch(a, a.slots[w]); r.debug(a, { cmd: 'cd0' }); a.in.d = D; if (a.chr.id === 'conductor' && key !== IN.CSKILL) r.debug(a, { cmd: 'maestro', up: 1 }); run(r, 12); m.hp = m.maxHp; e.hp = e.maxHp; const x0 = m.x, y0 = m.y, E0 = e.hp;
          let got = 0, low = E0; a.in.bits = key; run(r, 9); if (key === IN.FIRE && a.chr.id === 'marksman') { a.in.bits = 0; run(r, 6); a.in.bits = key; run(r, 4); } /* 魔彈射手：第一下進入瞄準，再按放才射 */ a.in.bits = key === IN.SWAP && !a.car /* 車（V0.64）：方向鍵是轉向，車身轉過去本來就會把貼著的人擠開，不算招式推人 */ ? IN.RIGHT : 0; run(r, sec(key === IN.ALT || key === IN.FLY ? 0.8 : key === IN.FIRE ? 1.7 : 3.4), (i) => { low = Math.min(low, e.hp); if (i === 14) a.in.bits = 0; if (BAD.some((f) => e[f] && (!/Until$/.test(f) || e[f] > r.time)) || e.sgE) got = 1; if (m.sgE) throw new Error(id + ' 的樂章影響到隊友'); r.debug(e, { cmd: 'tp', x: OX + D, y: OY + 9 }); e.invulnUntil = 0; m.invulnUntil = 0; });
          const bad = BAD.filter((f) => m[f] && (!/Until$/.test(f) || m[f] > r.time)); assert(m.hp === m.maxHp && !bad.length && m.alive && Math.hypot(m.x - x0, m.y - y0) < 1, `${id} 第 ${set + 1} 套、第 ${w + 1} 把、按鍵 ${key}：隊友 ${J([m.maxHp - m.hp, bad, Math.round(m.x - x0), Math.round(m.y - y0)])}`); hurt += E0 - low; if (E0 > low || got) hit.add(key);
        }
        if (id === 'ruyi') { assert(hurt > 0 && hit.size === 1 && hit.has(IN.THROW), `如意（V0.68）只有投擲物影響得到敵人：${J([...hit])}`); out.push(id + ' 1'); continue; }
        assert(hurt > 0 && hit.has(IN.FIRE) && hit.has(IN.THROW) && hit.size >= (a.chr.allSkills.some(Boolean) && id !== 'goliath' && id !== 'paragon' && id !== 'imperial' ? 3 : 2) /* 歌利亞、歌利亞勇士的出擊要隊友同意、勇士歌利亞是強化自己；禁軍（V0.67）的 Q、C 是強化自己，E 要按住 1.5 秒才衝得出去（v67-imperial.js 另外測） */, `${id} 影響到敵人的按鍵只有 ${J([...hit])}`); out.push(id + ' ' + hit.size);
      } finally { Math.random = rnd; }
    }
    return out.join('、');
  });
  await test('主人離開之後，留在場上的東西還是照他原本的隊伍', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'brandmgr'), m = join(r, '友', 0, 't_tank41'), e = join(r, '敵', 1, 't_tank41'); run(r, 3); const id = a.id, sid = a.sid; r.removePlayer(sid); run(r, 2); assert(r.allyOwner(id, sid, m) && !r.allyOwner(id, sid, e), '主人離開之後隊伍不對');
  });
  await test('血宴君王：這個模式只處決，不會把人變成眷屬，被處決的人復活後還是原本那一隊、原本的角色；處決算 1 分', () => {
    const r = mkRoom(), a = join(r, '君', 0, 'sovereign'), m = join(r, '友', 0, 't_tank41'), e = join(r, '敵', 1, 'lich'); run(r, 3); place(r, a, OX, OY); place(r, m, OX + 20, OY); place(r, e, OX + 46, OY); r.debug(a, { cmd: 'monarch', hv: 20 });
    run(r, sec(9), () => !e.alive); assert(!e.alive && m.alive && J(r.sides.score) === '[1,0]', J([e.alive, m.alive, r.sides.score])); run(r, sec(4)); assert(e.alive && !e.thrall && e.team === 1 && e.chr.id === 'lich' && !r.ally(a, e), J([e.team, !!e.thrall, e.chr.id]));
  });
  await test('福爾圖娜：線連得到隊友、沒有盟約；魔彈射手的愛人一定是敵隊的人；皮行者穿著皮時，隊伍的標示還是真的', () => {
    for (let k = 0; k < 6; k++) { const r = mkRoom(), a = join(r, '射手', 0, 'marksman'), m = join(r, '友', 0), m2 = join(r, '友二', 0), e = join(r, '敵', 1); run(r, 10); r.debug(a, { cmd: 'pact', redraw: 1 }); run(r, 5); assert(a.pt && a.pt.id === e.id, '愛人是 ' + J([a.pt && a.pt.id, m.id, m2.id, e.id])); }
    const r = mkRoom(), f = join(r, '福', 0, 'fortuna'), m = join(r, '友', 0, 't_tank41'), e = join(r, '敵', 1, 't_tank41'); run(r, 5); place(r, f, OX, OY); place(r, m, OX + 60, OY); place(r, e, OX, OY + 46); assert(r.covMode(f) === 0, '還能結盟'); f.in.bits = IN.FIRE; run(r, 20); f.in.bits = 0; assert(r.ties.some((t) => J(t).includes(String(m.id))) && m.hp === m.maxHp, '沒有連到隊友');
    const s = join(r, '皮', 1, 'skinwalker'); run(r, 5); place(r, s, OX + 80, OY + 60); r.debug(s, { cmd: 'skin', of: m.id, wear: 1 }); run(r, 5); const fake = (f.ro || []).find((x) => x[10]); assert(s.wr && fake && fake[11] === 1 && !f.snap.p.some((x) => x[0] === s.id), J([!!s.wr, fake]));
  });

  group('電腦');
  await test('每一級都打得完一整場；兩隊同級不會一面倒', () => {
    const out = [];
    for (const [level, n] of [['maggot', 1], ['easy', 2], ['normal', 3], ['hard', 3]]) for (let g = 0; g < n; g++) {
      const rnd = Math.random; Math.random = seeded((level === 'maggot' ? 46 : 40) + g); try { const r = new Room('b', { mode: 'clash', map: MAPS.order[g], maxPlayers: 16, level, team: 3 }); r.sides.sync(); Object.defineProperty(r, 'liveCount', { get: () => 1 }); let end = null; for (let i = 0; i < sec(420) && !end; i++) { r.step(); end = r.events.find((e) => e[0] === 'end'); r.broadcast(); } assert(end && end[5][1] + end[5][2] > (level === 'maggot' ? 0 : 20), level + ' ' + J(end && end[5])); out.push(level + ' ' + end[5][1] + ':' + end[5][2]); } finally { Math.random = rnd; }
    }
    return out.join('、');
  });
  await test('夢魘的隊友：會說話給真人看、會講戰術；說的話只有自己那一隊收得到；對手也是夢魘時各說各的', () => {
    const s = new LocalServer({ bots: 7, level: 'nightmare', mate: 'nightmare', defer: (f) => f(), rnd: seeded(10) }), k = s.socket(), rnd = Math.random; Math.random = seeded(10);      // V0.64.4：原本的種子 9 在獵犬改了走法（V0.64.3）之後兩隊 100 秒都沒遇上
    try {
      k.on('connect', () => k.emit('join', { name: '我', mode: 'clash', map: 'city' }, () => {})); const said = new Set(), kinds = {}; k.on('s', (m) => { for (const q of m.rd || []) { said.add(q[0]); const n = LINES.KINDS[q[1]]; kinds[n ? n.id : q[1]] = (kinds[n ? n.id : q[1]] || 0) + 1; } }); k.connect();
      const R = s.room, me = s.human; for (let i = 0; i < sec(100); i++) { if (me.alive) me.invulnUntil = R.time + 1; s.step(); }
      assert(said.size >= 2 && [...said].every((id) => { const p = R.byId.get(id); return !p || p.team === me.team; }), '聽到 ' + J([...said].map((id) => R.byId.get(id) && R.byId.get(id).team)) + ' 我是 ' + me.team);
      const plays = {}; for (const b of R.sides.bots) for (const id in (b.mind && b.mind.stats.play) || {}) plays[id] = (plays[id] || 0) + (b.mind.stats.play[id].ask || 0); assert(Object.keys(kinds).length >= 4 && Object.keys(plays).length, J([kinds, plays])); assert(s.errors === 0, '有 ' + s.errors + ' 個錯誤'); return '說了 ' + Object.values(kinds).reduce((a, b) => a + b, 0) + ' 句、' + Object.keys(kinds).length + ' 種；戰術 ' + J(plays);
    } finally { Math.random = rnd; }
  });

  group('神父的管理員指令');
  await test('管理員放電腦、清場、停住、換圖、結束：兩隊人數還是一樣、比分不會亂；平手時結束不會出錯；隊友被擊殺不算分', () => {
    const r = mkRoom({ team: undefined, map: undefined }), a = join(r, '甲', undefined, 'priest'), b = join(r, '乙'), ctx = { admin: true, ip: '1' }, cmd = (line) => { let o = r.adminRun(a, line, ctx); if (o.confirm) o = r.adminRun(a, line, ctx); return o; }; a.chr.admin = a.chr.admin || true; run(r, 35);
    const even = (why) => { run(r, 40); const c = count(r); assert(c[0] === 3 && c[1] === 3, why + ' ' + J(c)); };
    even('開場'); let o = cmd('bot random 3 hard'); assert(!o.ok && /團隊擊倒賽/.test(o.msg), J(o)); even('放電腦'); o = cmd('clear'); assert(o.ok, J(o)); even('清場');
    o = cmd('freeze on'); assert(o.ok && r.sides.frozen, J(o)); run(r, 135); /* 停住那一刻放到一半的技能會放完（最長的是魅影的 Furioso，三秒多） */ let act = 0; run(r, 40, () => { for (const q of r.sides.bots) if (q.p.alive && (q.p.bits || q.p.moving)) act++; }); assert(!act, '沒有停住：' + act); cmd('freeze off'); assert(!r.sides.frozen);
    cl(r, a, { score: [4, 4] }); const s0 = J(r.sides.score), pal = r.sides.bots.find((q) => q.p.team === a.team && q.p.alive); if (pal) { cmd('kill #' + pal.p.id); assert(J(r.sides.score) === s0, '擊殺隊友加了分 ' + J(r.sides.score)); }
    const m0 = r.map.id; o = cmd('map ' + MAPS.order.find((x) => x !== m0)); assert(o.ok && r.map.id !== m0 && J(r.sides.score) === '[0,0]' && r.match.state === 1, J([o, r.map.id, r.sides.score])); even('換圖');
    cl(r, a, { score: [7, 7] }); o = cmd('end'); assert(o.ok, J(o)); run(r, 2); const e = b.evs.filter((x) => x[0] === 'end').pop(); assert(e && e[2] === 'admin' && e[5][0] === -1 && r.lastResult.winner === null, J(e)); run(r, sec(16)); assert(r.match.state === 1 && J(r.sides.score) === '[0,0]', '下一回合 ' + J(r.sides.score)); even('結束之後');
  });
  await test('神父第二階段：每一招照樣不影響隊友，敵人打得到；Close 不會關到隊友的功能', () => {
    const rnd = Math.random; Math.random = seeded(41); try {
      const r = mkRoom(), a = join(r, '神', 0, 'priest'), m = join(r, '友', 0, 'vampire'), e = join(r, '敵', 1, 't_tank41'); run(r, 5); let hurt = 0, closed = 0;
      for (const key of [IN.FIRE, IN.SKILL, IN.SKILL2, IN.SKILL3, IN.ULT, IN.CSKILL, IN.SWAP, IN.THROW]) for (let ph = 0; ph < 2; ph++) {
        place(r, a, OX, OY); place(r, m, OX + 26, OY - 9); place(r, e, OX + 26, OY + 9, Math.PI); if (ph && !a.xph) { r.wrathRise(a, null, r.time); run(r, sec(3)); place(r, m, OX + 26, OY - 9); } a.in.d = 26; run(r, 12); m.hp = m.maxHp; e.hp = e.maxHp; let low = e.hp;
        for (let k = 0; k < 3; k++) { a.in.bits = key; run(r, 9); a.in.bits = 0; run(r, sec(1.8), () => { low = Math.min(low, e.hp); m.invulnUntil = e.invulnUntil = 0; a.hp = a.maxHp; r.debug(e, { cmd: 'tp', x: OX + 26, y: OY + 9 }); if (e.xc && Object.keys(e.xc).length) closed++; }); }
        const bad = BAD.filter((f) => m[f] && (!/Until$/.test(f) || m[f] > r.time)); assert(m.hp === m.maxHp && m.alive && !bad.length && !(m.xc && Object.keys(m.xc).length), `第 ${ph + 1} 階段按鍵 ${key}：` + J([m.maxHp - m.hp, bad, m.xc])); hurt += e.maxHp - low;
      }
      assert(hurt > 0, '打不到敵人'); return '敵人受到 ' + Math.round(hurt);
    } finally { Math.random = rnd; }
  });

  group('真的連線');
  await test('兩個真人連到同一間房、分到不同隊、看到一樣的比分；用舊的房間設定（自由混戰）不受影響', async () => {
    const sv = await H.startServer(PORT, { PA_TEST_HOOKS: '1', PA_EVENT: 'off' }), a = new H.Bot('甲', PORT), b = new H.Bot('乙', PORT), c = new H.Bot('丙', PORT);
    try {
      await a.connect(); await b.connect(); await c.connect(); const ja = await a.join({ mode: 'clash' }), jb = await b.join({ mode: 'clash' }), jc = await c.join({ mode: 'ffa' }); assert(ja.ok && jb.ok && ja.room === jb.room && ja.team !== jb.team && jc.ok && jc.team === undefined && jc.room !== ja.room, J([ja, jb, jc].map((x) => [x.ok, x.room, x.team])));
      await H.sleep(700); const js = await H.getJson(PORT, '/healthz'); assert(js && J(js).includes(CFG.VERSION), J(js)); return a.id + ' 號在' + M.teams[ja.team].name + '、' + b.id + ' 號在' + M.teams[jb.team].name;
    } finally { for (const x of [a, b, c]) x.close ? x.close() : x.s && x.s.close(); await H.stopServer(sv); }
  });
  finish();
})();
