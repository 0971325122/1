'use strict';
/*
 * PIXEL ARENA V0.34.1 - 夢魘一個人遇到特別強的角色（測試用角色）的測試
 *
 * 和 test/v32-bots.js 同一套做法：直接在這個行程裡開房間，不開網路連線。亂數有種子，每次結果一樣。
 * 勝率、平均活幾秒的正式數字用 node tools/bots.js rival nightmare all all；這裡只看規矩有沒有照著做。
 *
 *   執行： npm run test:rivals
 */
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./harness.js');
const { test, group, assert, finish, CFG, IN, ROOT } = H;
const CH = require('../shared/characters.js'), MAPS = require('../shared/maps.js'), W = require('../shared/weapons.js');
const Levels = require('../server/botlevels.js'), Rivals = require('../server/playbook-rivals.js');
const Mind = require('../server/mind.js').Mind, { Room } = require('../server/room.js');
const { Loadout } = W, SEC = CFG.TICK_RATE, DT = CFG.DT;
const official = CH.list.filter((c) => !c.test && !c.npc && !c.retired).map((c) => c.id), testers = CH.list.filter((c) => c.test && !c.npc && !c.retired).map((c) => c.id);

// 測試地圖（960 × 640）：一張什麼都沒有，一張中間有幾根柱子可以躲
const make = (id, wall) => { MAPS.byId[id] = require('../shared/map.js').create({ id, name: '測試', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); if (wall) wall(h); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } }); return id; };
const OPEN = make('t_open34'), POSTS = make('t_posts34', (h) => { for (const x of [14, 26, 38]) for (const y of [10, 20, 29]) h.fill(x, y, x + 3, y + 2, '#'); });

const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
// 一個世界：房間、電腦、照劇本走的假人（和 v32-bots.js 的一樣，只留用得到的）
function world(seed, opts) {
  const R = seeded(seed), w = { bots: [], men: [], log: {}, hits: [], dead: [], R }; Math.random = R;
  const room = w.room = new Room('t', Object.assign({ testHooks: true, maxPlayers: 12, mode: 'ffa', map: OPEN, critMode: 'off', hooks: {}, eventOpen: () => true }, opts || {})), onInput = room.onInput.bind(room);
  room.onInput = (p, d) => { (w.log[p.name] || (w.log[p.name] = [])).push(d.slice()); return onInput(p, d); };
  const add = (name, c, x, y, aim) => {
    const p = room.addPlayer({ id: 's-' + name, emit() {} }, name, { loadout: Loadout.normalize({ c, t: 'frag', e: {} }, { testChars: true }) });
    room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.armor = 0; p.invulnUntil = 0; return p;
  };
  w.man = (name, c, x, y, aim, script) => { const p = add(name, c, x, y, aim); w.men.push({ p, aim: aim || 0, seq: 0, script: script || (() => 0) }); return p; };
  w.bot = (level, name, c, x, y, aim) => { const p = add(name, c, x, y, aim), b = Levels.make(room, p, level, R); w.bots.push(b); return b; };
  w.run = (n, each) => {
    Math.random = R;
    for (let i = 0; i < n; i++) {
      for (const b of w.bots) b.tick();
      for (const m of w.men) { const s = m.script(room.tick, m), a = Array.isArray(s) ? s : [s, m.aim, 100]; room.onInput(m.p, [++m.seq, a[0], a[1], a[2] === undefined ? 100 : a[2]]); }
      if (each && each(i) === true) return i;
      room.step();
      for (const e of room.events) { if (e[0] === 'hit') { w.hits.push([room.tick].concat(e)); const b = w.bots.find((q) => q.p.id === e[1]); if (b) b.hurt(e[2]); } else if (e[0] === 'die') w.dead.push([room.tick, e[1], e[2]]); }
      room.broadcast();
    }
    for (const b of w.bots) if (b.stats.errors) throw b.lastError || new Error('夢魘的程式出錯 ' + b.stats.errors + ' 次');
    return n;
  };
  return w;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), inputs = (w, name) => (w.log[name] || []).map((d) => d.slice(1).join());
const firstDiff = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return i; return a.length === b.length ? -1 : Math.min(a.length, b.length); };
// 當作沒有分級資料再跑一次（夢魘把每個人都當普通對手打）
const without = (f) => { const of = Rivals.of; Rivals.of = () => null; try { return f(); } finally { Rivals.of = of; } };

(async () => {
  console.log('PIXEL ARENA 夢魘遇到特別強的角色');

  group('分級資料');
  await test('每個測試用角色都有一筆，分級照需求：較強 = 神父、品牌經理、環繞世界之蛇，一般 = 食腐者之王、血宴君王，較弱 = 狼之時刻，特別小心 = 利刃', async () => {
    const want = { priest: 'strong', brandmgr: 'strong', serpent: 'strong', carrion: 'even', sovereign: 'even', wolf: 'weak', blade: 'lethal' };
    assert(testers.slice().sort().join() === Object.keys(Rivals.RIVALS).sort().join(), '測試用角色 ' + testers + '；有資料的 ' + Object.keys(Rivals.RIVALS)); for (const k in want) assert(Rivals.RIVALS[k].tier === want[k], k + '：' + Rivals.RIVALS[k].tier);
    assert(Rivals.of({ id: 'xx', test: true }).tier === 'even' && Rivals.of({ id: 'xx', test: true, npc: true }) === null, '沒寫的算一般、Boss 和小怪不算');
    for (const id of official) assert(Rivals.of(CH.byId[id] || CH.list.find((c) => c.id === id)) === null, '正式角色不該有分級：' + id);
  });
  await test('每一筆都寫齊：十個正式角色的優劣和做法、一句重點；寫到的招式那個角色真的有', async () => {
    for (const k in Rivals.RIVALS) {
      const R = Rivals.RIVALS[k], c = CH.list.find((x) => x.id === k); assert(R.note && R.note.length > 12, k + ' 沒有重點');
      for (const id of official) { const v = R.vs[id]; assert(Array.isArray(v) && Math.abs(v[0]) <= 1 && typeof v[1] === 'string' && v[1].length >= 5, k + ' 對 ' + id + ' 沒寫'); } assert(Object.keys(R.vs).length === official.length, k + ' 多寫了');
      for (const q of R.big) assert(CH.skillOfKind(c, q), k + ' 沒有這一招：' + q);
    }
    const bl = Rivals.RIVALS.blade; assert(bl.near === 120 && bl.finish === 280 && bl.duck === 0.5 && bl.band.join() === '150,220', '利刃的距離和需求不一樣');
  });

  group('不該受影響的地方');
  await test('Boss 模式完全不套用：把分級資料整份拿掉再打一次同一場，夢魘每一刻的操作都一樣', async () => {
    let n = 0; for (const boss of ['boss_brandmgr', 'boss_sovereign']) {
      const go = () => { const w = world(41, { mode: 'boss', boss, map: 'ruins', maxPlayers: 16 }); w.bot('nightmare', 'A', 'vampire', 300, 320, 0); w.bot('nightmare', 'B', 'lich', 340, 320, 0); w.run(40 * SEC, () => { for (const b of w.bots) assert(!b.mind.stance, 'Boss 模式卻有 ' + b.mind.stance); }); return inputs(w, 'A').concat(inputs(w, 'B')); };
      const a = go(), b = without(go); assert(a.length > 60 * SEC, '沒打起來：' + a.length); assert(firstDiff(a, b) < 0, boss + ' 第 ' + firstDiff(a, b) + ' 筆開始不一樣'); n += a.length;
    }
    return '比了 ' + n + ' 筆操作';
  });
  await test('場上只有正式角色的時候也完全沒有變', async () => {
    const go = () => { const w = world(42, { map: 'city' }); w.bot('nightmare', 'A', 'vampire', 300, 320, 0); w.bot('nightmare', 'B', 'miko', 640, 320, 0); w.bot('hard', 'C', 'wendigo', 500, 200, 0); w.bot('hard', 'D', 'yulefiend', 800, 500, 0); w.run(60 * SEC); return inputs(w, 'A').concat(inputs(w, 'B')); };
    const a = go(), b = without(go); assert(firstDiff(a, b) < 0, '第 ' + firstDiff(a, b) + ' 筆開始不一樣'); return '比了 ' + a.length + ' 筆操作';
  });
  await test('靠外觀辨認：皮行者穿著品牌經理的皮，夢魘照樣躲；品牌經理的樣子被認成別人就不躲', async () => {
    const see = (c, skin) => { const w = world(43, { map: POSTS }), b = w.bot('nightmare', 'A', 'vampire', 300, 320, 0), q = w.man('乙', c, 470, 330, Math.PI); w.run(1); if (skin) w.room.debug(q, { cmd: 'skin', c: skin, name: '某人', wear: 1, left: 30 }); w.run(30); return b.mind.stance; };
    assert(see('brandmgr') === 'away' && see('skinwalker', 'brandmgr') === 'away', '本人 ' + see('brandmgr') + '、穿皮的 ' + see('skinwalker', 'brandmgr')); assert(!see('skinwalker', 'lich') && !see('lich'), '正式角色不該躲');
  });
  await test('他真正的冷卻不同，夢魘的操作一筆都不差（只能照看過他放招推算）', async () => {
    let n = 0; for (const c of testers) {
      const go = (cd) => { const w = world(44, { map: POSTS }); w.a = w.bot('nightmare', 'A', 'lich', 300, 320, 0); const q = w.man('乙', c, 500, 330, Math.PI, (t) => [IN.UP, IN.DOWN, IN.LEFT, IN.RIGHT][Math.floor(t / 13) % 4]); if (cd) { for (let i = 0; i < q.ccd.length; i++) q.ccd[i] = 9999; q.fcd = 9999; } w.run(8 * SEC, () => w.hits.length > 0); return inputs(w, 'A'); };
      const a = go(false), b = go(true), m = Math.min(a.length, b.length) - 1; assert(m > 20 && firstDiff(a.slice(0, m), b.slice(0, m)) < 0, c + '：第 ' + firstDiff(a.slice(0, m), b.slice(0, m)) + ' 刻不一樣（比了 ' + m + ' 刻）'); n += m;
    }
    return '比了 ' + n + ' 刻';
  });

  await test('看不到的地方放的坍縮，不會因為事件裡的代碼剛好和自己的編號一樣就知道；看得到的才會躲', async () => {
    const see = (x) => { const w = world(45), b = w.bot('nightmare', 'A', 'vampire', 120, 320, 0), q = w.man('乙', 'blade', x, 320, Math.PI); assert(b.p.id === 1, '這一項要夢魘是 1 號'); let own = 0, warn = 0; w.run(20, (i) => { if (i === 8) { q.aim = 0; q.aimD = 20; w.room.startCollapse(q, CH.skillOfKind(q.chr, 'collapse'), w.room.time, 0); } own += b.mind.look.own.filter((e) => e[0] === 'cx').length; warn += b.mind.dangers.length; }); return [own, warn]; };
    const far = see(800), near = see(330); assert(far[0] === 0 && far[1] === 0, '隔著整張地圖也知道：' + far); assert(near[0] === 0 && near[1] > 0, '就在眼前卻沒看到：' + near);
  });

  group('照分級的規矩');
  // 夢魘遇到站在 170 px 外、會走過來的他：三秒之內要離開他搆得到又看得到的地方
  const chase = (foe) => (t, m) => { const to = Math.atan2(m.at.y - m.p.y, m.at.x - m.p.x), k = Math.round(to / (Math.PI / 4)); return [[IN.RIGHT, IN.RIGHT | IN.DOWN, IN.DOWN, IN.LEFT | IN.DOWN, IN.LEFT, IN.LEFT | IN.UP, IN.UP, IN.RIGHT | IN.UP][(k + 8) % 8], to, 100]; };
  await test('較強的：不單獨硬打，一直躲在他看不到、或搆不到的地方（他一路走過來追，不出手）', async () => {
    const out = []; for (const foe of ['brandmgr', 'serpent']) for (const c of ['vampire', 'miko', 'wendigo']) {
      let far = 0, n = 0; for (let s = 0; s < 4; s++) { const w = world(50 + s, { map: 'city' }), b = w.bot('nightmare', 'A', c, 300, 320, 0), sp = w.room.map.spawns[s * 3 % w.room.map.spawns.length]; b.p.x = sp.x; b.p.y = sp.y; const o = w.room.map.spawns.filter((q) => dist(q, sp) > 150).sort((x, y) => dist(x, sp) - dist(y, sp))[0], q = w.man('乙', foe, o.x, o.y, 0, chase()); w.men[0].at = b.p; q.maxHp = q.hp = 1e6;
        w.run(12 * SEC, (i) => { if (i < 2 * SEC) return; n++; if (!w.room.map.lineOfSight(q.x, q.y, b.p.x, b.p.y) || dist(q, b.p) > 260) far++; }); }
      out.push(`${c}/${foe} ${Math.round(far / n * 100)}%`); assert(far / n > 0.5, out.join('、'));
    }
    return '躲著的時間：' + out.join('、');
  });
  await test('一般的：三樣都符合才動手（克制、關鍵技能好了、他殘血或剛交大招），少一樣就不', async () => {
    const see = (c, hp, cd, cast) => { const w = world(60), b = w.bot('nightmare', 'A', c, 300, 320, 0), q = w.man('乙', 'carrion', 520, 320, Math.PI); w.run(2); if (hp) q.hp = q.maxHp * hp; if (cd) { for (let i = 0; i < b.p.ccd.length; i++) b.p.ccd[i] = w.room.time + 20; }
      let fight = 0; w.run(24, () => { if (cast && b.mind.look.tracks.get(q.id)) b.mind.look.tracks.get(q.id).casts[CH.skillOfKind(q.chr, 'blight').cdUid] = b.mind.look.now - 0.5; if (b.mind.stance === 'fight') fight++; }); return fight > 6; };
    assert(see('lich', 0.2) && see('lich', 0, 0, 1), '巫妖：他殘血 ' + see('lich', 0.2) + '、剛交大招 ' + see('lich', 0, 0, 1)); assert(!see('lich', 0), '他滿血、沒有交大招'); assert(!see('lich', 0.2, 1), '自己的技能沒好'); assert(!see('skinwalker', 0.2), '不克制他的角色');
  });
  await test('較弱的：克制他的角色直接上，不克制的保持距離', async () => {
    const near = (c) => { const w = world(61), b = w.bot('nightmare', 'A', c, 300, 320, 0), q = w.man('乙', 'wolf', 480, 320, Math.PI, () => 0); q.maxHp = q.hp = 1e6; let min = 1e9; w.run(5 * SEC, () => { const t = b.mind.look.tracks.get(q.id); if (t) for (const k of ['dash', 'assault', 'intimidate']) t.casts[CH.skillOfKind(q.chr, k).cdUid] = b.mind.look.now - 0.5; min = Math.min(min, dist(b.p, q)); b.p.hp = b.p.maxHp; }); return [min, b.mind.stance]; };      // 他的招都交出去了，只剩拳頭
    const a = near('yulefiend'), b = near('skinwalker'); assert(a[0] < 50 && a[1] === 'fight', '聖誕魔人：最近 ' + a); assert(b[0] > 100 && b[1] !== 'fight', '皮行者：最近 ' + b); return `聖誕魔人走到 ${Math.round(a[0])} px，皮行者最近 ${Math.round(b[0])} px`;
  });
  await test('利刃：不待在 120 px 內；他剩一口氣也不在 280 px 以內收頭，夠遠的射手才開槍', async () => {
    const w = world(62, { map: POSTS }), b = w.bot('nightmare', 'A', 'vampire', 300, 320, 0), q = w.man('乙', 'blade', 380, 320, Math.PI); let close = 0; w.run(6 * SEC, (i) => { if (i > SEC && dist(b.p, q) < 120) close++; }); assert(close < 0.4 * SEC, '還有 ' + close + ' 刻在 120 px 內');
    for (const c of ['vampire', 'lich', 'succubus']) { const v = world(63), n = v.bot('nightmare', 'A', c, 300, 320, 0), z = v.man('乙', 'blade', 470, 320, Math.PI); v.run(1); z.hp = 6; v.run(5 * SEC); assert(z.alive, c + ' 在 ' + Math.round(dist(n.p, z)) + ' px 收了頭'); }
    const v = world(64), n = v.bot('nightmare', 'A', 'marksman', 860, 560, 0), z = v.man('乙', 'blade', 200, 90, Math.PI); v.run(1); v.room.debug(n.p, { cmd: 'pact', free: 1 }); z.hp = 6; const t = v.run(20 * SEC, () => !z.alive); assert(!z.alive, '隔著整張地圖的射手沒有收掉他'); return `射手 ${(t * DT).toFixed(1)} 秒從 ${Math.round(dist(n.p, z))} px 外收掉`;
  });
  await test('利刃隔著牆站在旁邊也要離開（坍縮牆擋不住）：每張地圖隨機挑 8 個「隔著牆、直線不到 120 px」的位置，4 秒後大多離他 200 px 以上', async () => {
    const near = []; let n = 0;
    for (const id of MAPS.order) for (let s = 0; s < 8; s++) {
      const w = world(900 + s * 13, { map: id }), M = w.room.map, R = w.R; let A, B, ok = false;
      for (let t = 0; t < 20000 && !ok; t++) {
        A = [20 + R() * (M.PW - 40), 20 + R() * (M.PH - 40)]; const a = R() * 6.283, d = 70 + R() * 45; B = [A[0] + Math.cos(a) * d, A[1] + Math.sin(a) * d];
        ok = B[0] > 20 && B[1] > 20 && B[0] < M.PW - 20 && B[1] < M.PH - 20 && !M.circleBlocked(A[0], A[1], 9) && !M.circleBlocked(B[0], B[1], 9) && !M.lineOfSight(A[0], A[1], B[0], B[1]);
      }
      const c = ['vampire', 'lich', 'skinwalker', 'miko', 'succubus', 'yulefiend'][s % 6], b = w.bot('nightmare', 'A', c, A[0], A[1], 0), q = w.man('乙', 'blade', B[0], B[1], 0); q.maxHp = q.hp = 1e6;
      w.run(120); n++; if (dist(b.p, q) < 200) near.push(id + ' ' + c + ' ' + dist(b.p, q).toFixed(0));
    }
    assert(n === MAPS.order.length * 8 && near.length <= 3, near.length + ' 次還在旁邊：' + near.join('、'));
  });
  await test('坍縮、巨尾：看到預警就走出去，走不出去的時候馬上用位移（各 40 次，被瞄到正中心）', async () => {
    const run = (foe, act, team, cd) => { let dodge = 0; for (let s = 0; s < 40; s++) { const w = world(70 + s), b = w.bot('nightmare', 'A', team[s % team.length], 480, 320, 0), q = w.man('乙', foe, 480 + 230 * Math.cos(s), 320 + 200 * Math.sin(s), 0); q.maxHp = q.hp = 1e6; w.run(12 + s % 9); const hp = b.p.hp = b.p.maxHp; if (cd) { for (let i = 0; i < b.p.ccd.length; i++) b.p.ccd[i] = w.room.time + 20; b.p.vcd = w.room.time + 20; w.run(3); } act(w, q, b.p); w.run(Math.round(1.3 * SEC)); if (b.p.alive && b.p.hp > hp - 60) dodge++; } return dodge; };
    const tail = run('serpent', (w, q, p) => w.room.debug(q, { cmd: 'tail', x: p.x, y: p.y }), ['vampire', 'lich', 'miko', 'succubus']); assert(tail >= 30, '巨尾只離開中心 ' + tail + ' / 40');
    const grab = (w, q, p) => { const k = CH.skillOfKind(q.chr, 'collapse'); q.aim = Math.atan2(p.y - q.y, p.x - q.x); q.aimD = dist(p, q); w.room.startCollapse(q, Object.assign({}, k, { range: 999 }), w.room.time, 0); }, up = run('blade', grab, ['skinwalker', 'lich']), no = run('blade', grab, ['skinwalker', 'lich'], true);
    assert(up >= 34 && up > no + 8, `坍縮：衝刺、瞬移好了閃過 ${up} / 40，沒好 ${no} / 40`); return `巨尾離開中心 ${tail} / 40；坍縮閃過 ${up} / 40（衝刺、瞬移都沒好的時候 ${no} / 40）`;
  });
  await test('最後一個位移留著：還沒真的要被打掉一大截，不會把它用掉', async () => {
    let used = 0, kept = 0; for (let s = 0; s < 12; s++) { const w = world(90 + s, { map: 'city' }), b = w.bot('nightmare', 'A', 'dullahan', 300, 320, 0), sp = w.room.map.spawns[s % w.room.map.spawns.length], q = w.man('乙', 'brandmgr', sp.x, sp.y, 0, chase()); b.p.x = sp.x + 90; b.p.y = sp.y; if (w.room.map.circleBlocked(b.p.x, b.p.y, 8)) b.p.x = sp.x - 90; w.men[0].at = b.p; w.run(1);
      b.p.ccd[b.p.chr.mount.cdUid] = w.room.time + 99; w.run(5 * SEC); if (b.p.ccd[CH.skillOfKind(b.p.chr, 'dash').cdUid] > w.room.time) used++; else kept++; }
    assert(kept > used, `用掉 ${used} 次、留著 ${kept} 次`); return `他只是追、沒有出手：12 次裡留著 ${kept} 次`;
  });
  await test('身邊的人夠多就照平常的打法一起上（較強的要兩個、其他一個），散了又回到一個人的規矩', async () => {
    const see = (foe, n, far) => {
      const w = world(100, { map: OPEN }), b = w.bot('nightmare', 'A', 'vampire', 300, 320, 0), mates = []; for (let i = 0; i < n; i++) mates.push(w.man('友' + i, 'wendigo', far ? 60 : 330, (far ? 60 : 280) + i * 80, 0));
      const q = w.man('乙', foe, 460, 320, Math.PI); q.maxHp = q.hp = 1e6; const us = new Set([b.p, ...mates]), side = (p) => (us.has(p) ? 0 : 1), room = w.room, ro = room.roster.bind(room);
      room.ally = (x, y) => !!x && !!y && x !== y && side(x) === side(y); room.roster = () => ro().map((r) => { while (r.length < 11) r.push(0); r.push(side(room.byId.get(r[0]))); return r; }); room.rosterDirty = true;
      let on = 0, k = 0; w.run(40, (i) => { b.p.hp = b.p.maxHp; if (i < 15) return; k++; if (!b.mind.stance) on++; }); return on / k;
    };
    const s2 = see('brandmgr', 2), s1 = see('brandmgr', 1), e1 = see('wolf', 1), f2 = see('brandmgr', 2, true);
    assert(s2 > 0.8 && s1 < 0.2, `品牌經理：兩個隊友 ${s2}、一個 ${s1}`); assert(e1 > 0.8, '狼之時刻：一個隊友 ' + e1); assert(f2 < 0.2, '隊友都在遠處也衝上去：' + f2);
  });
  await test('結盟過的人、結盟結束的時候已經好幾秒沒看到他：重新當成對手，不會出錯，照樣避開他', async () => {
    let back = 0;
    for (let k = 0; k < 4; k++) {
      const w = world(800 + k, { map: OPEN }), b = w.bot('nightmare', 'A', 'fortuna', 200, 320, 0), q = w.man('乙', 'blade', 360, 320, Math.PI); q.maxHp = q.hp = 1e6;
      w.run(15); w.room.debug(b.p, { cmd: 'fate', cov: q.id, left: 7 }); w.run(12); assert(w.room.ally(b.p, q), '沒有結成盟'); w.room.debug(q, { cmd: 'tp', x: 900, y: 600, aim: Math.PI });
      w.run(7.6 * SEC); const f = b.mind.foes.get(q.id); if (f && !f.on) back++; w.run(30);
    }
    assert(back >= 3, '結盟結束之後沒有重新當成對手：' + back);
  });
  await test('甩掉他之後不回頭去找他', async () => {
    let back = 0; for (let s = 0; s < 8; s++) { const w = world(110 + s, { map: 'city' }), b = w.bot('nightmare', 'A', 'vampire', 0, 0, 0), S = w.room.map.spawns, sp = S[s * 2 % S.length], q = w.man('乙', 'sovereign', sp.x, sp.y, 0); const o = S.filter((x) => dist(x, sp) > 160).sort((x, y) => dist(x, sp) - dist(y, sp))[0]; b.p.x = o.x; b.p.y = o.y; w.run(6 * SEC); w.run(8 * SEC, () => { if (dist(b.p, q) < 150 && w.room.map.lineOfSight(b.p.x, b.p.y, q.x, q.y)) { back++; return true; } }); }
    assert(back <= 1, '8 次裡有 ' + back + ' 次自己走回他面前');
  });

  group('混戰、時間');
  await test('混戰裡把他帶到別的敵人那一邊：躲的地方離其他敵人比離他近', async () => {
    let to = 0, n = 0; for (let s = 0; s < 24; s++) { const w = world(130 + s, { map: 'city' }), S = w.room.map.spawns, sp = S[s % S.length], b = w.bot('nightmare', 'A', 'vampire', 0, 0, 0), near = S.filter((x) => dist(x, sp) > 120).sort((x, y) => dist(x, sp) - dist(y, sp)); b.p.x = sp.x; b.p.y = sp.y;
      const q = w.man('乙', 'brandmgr', near[0].x, near[0].y, 0), z = w.man('丙', 'wendigo', near[1].x, near[1].y, 0); w.run(2 * SEC); const d = b.mind.den; if (!d) continue; n++; if (dist(d, z) < dist(d, q)) to++; }
    assert(n > 12 && to / n > 0.55, `${to} / ${n}`); return `${to} / ${n} 次`;
  });
  await test('找地方躲這件事夠快：一次大多不到 2 毫秒，一刻最多一個人做', async () => {
    const w = world(150, { map: 'city' }); w.bot('hard', 'B', 'brandmgr', 640, 360, 0); for (let i = 0; i < 6; i++) { const b = w.bot('nightmare', 'N' + i, official[i], 200 + i * 60, 300, 0); b.p.x = w.room.map.spawns[i].x; b.p.y = w.room.map.spawns[i].y; }
    const hide = Mind.prototype.hide, T = []; let per = 0, most = 0; Mind.prototype.hide = function (...a) { const t = process.hrtime.bigint(), r = hide.apply(this, a); T.push(Number(process.hrtime.bigint() - t) / 1e6); per++; return r; };
    try { w.run(40 * SEC, () => { most = Math.max(most, per); per = 0; }); } finally { Mind.prototype.hide = hide; }
    T.sort((x, y) => x - y); const mid = T[T.length >> 1]; assert(T.length > 60 && mid < 2 && most <= 1, `${T.length} 次、中位數 ${mid.toFixed(2)} 毫秒、一刻最多 ${most} 次`); return `${T.length} 次、中位數 ${mid.toFixed(2)} 毫秒`;
  });
  await test('量測工具（tools/bots.js rival）跑得起來，利刃和環繞世界之蛇用固定腳本代替', async () => {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/bots.js'), 'rival', 'nightmare', 'lich', 'blade,serpent', '2', '3'], { encoding: 'utf8', timeout: 110000 });
    assert(r.status === 0 && /lich\s+\d+% \/ [\d.]+\s+\d+% \/ [\d.]+/.test(r.stdout) && !/錯誤/.test(r.stdout), (r.stdout + r.stderr).slice(0, 400));
  });

  finish();
})();
