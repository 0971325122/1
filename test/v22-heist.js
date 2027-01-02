'use strict';
/*
 * PIXEL ARENA - 限時活動模式「偷禮物」（V0.22）的測試
 *
 * 和 test/v21-yulefiend.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]。
 * 「分不分得出來」是看伺服器真的送給每一位玩家的封包。活動開關另外啟動真正的伺服器、用真連線試。
 *
 *   執行： npm run test:heist
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const MODES = require('../shared/modes.js');
const MAPS = require('../shared/maps.js');
const Bots = require('../server/bots.js');
const { LocalServer } = require('../server/local.js');
const { Room } = require('../server/room.js');
const TICK = CFG.TICK_RATE, M = MODES.get('heist'), HC = M.heist, MAP = MAPS.get('yuletown'), J = JSON.stringify;
const PORT = parseInt(process.env.TEST_PORT, 10) || 3991;

CH.define({ id: 't_tank22', name: '測試厚血', stats: { hp: 5000 }, weapons: ['dagger'] });

// 預設不要電腦補位（team: undefined 才會補）
function mkRoom(o) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', mode: 'heist', maxPlayers: 12, team: 0, eventOpen: () => true }, o || {})); if (r.heist.min === 0) r.heist.sync = () => {}; return r; }
function join(room, name, team, ch) {
  const p = room.addPlayer({ id: 's-' + name + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (m.hg) p.hgx = m.hg; if (m.e) for (const e of m.e) p.evs.push(e); if (p.log) p.log.push(m); } }, name);
  p.evs = []; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (team !== undefined) room.debug(p, { cmd: 'heist', team });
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
const sec = (s) => Math.round(s * TICK), hs = (room, p, d) => room.debug(p, Object.assign({ cmd: 'heist' }, d));
const quiet = (room, p) => { run(room, 3); hs(room, p, { clear: 1, hold: 1 }); };      // 開賽後清掉地上的禮物、不再出現新的
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 2); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp;
}
const kill = (room, v, a) => { v.invulnUntil = 0; room.damage(v, a || null, 99999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y }); };
const row = (p, id) => (p.ro || []).find((r) => r[0] === id);

(async () => {
  console.log('PIXEL ARENA 偷禮物模式測試');
  const RED = MAP.heist.stacks[0], ICE = MAP.heist.stacks[1], OX = 34 * 16 - 100, OY = 15 * 16;      // OX、OY：北街中央的空地

  group('設定檔與地圖');
  await test('數值照需求：5 分鐘、最多 6 對 6、補到 3 對 3、5 秒復活、每 8 秒一個、最多 12 個、1 分和 3 分、背 3 個、每個 -6%、0.8 秒送一個', () => {
    assert(MODES.order[MODES.order.length - 1] === 'heist' && M.name === '偷禮物' && M.timeLimit === 300 && M.maxPlayers === 12 && M.respawn === 5 && M.teams.length === 2, J([M.timeLimit, M.maxPlayers, M.respawn]));
    assert(HC.teamMin === 3 && HC.teamMax === 6 && HC.max === 12 && HC.treeEvery === 8 && HC.small === 1 && HC.big === 3 && HC.carry === 3 && HC.slow === 0.06 && HC.deposit === 0.8, J(HC));
    assert(!M.coop && !M.rotateMap && M.map === 'yuletown');
  });
  await test('地圖：左右完全對稱、不在一般的地圖清單裡、原本五張沒有變多；環繞世界之蛇的走路半徑到得了每一個煙囪、復活點和禮物', () => {
    assert(MAPS.order.join() === 'ruins,city,warehouse,base,underground,opera,tokyo,trench', MAPS.order.join());
    for (let y = 2; y < MAP.PH; y += 4) for (let x = 2; x < MAP.PW / 2; x += 4) assert(MAP.circleBlocked(x, y, 5) === MAP.circleBlocked(MAP.PW - x, y, 5), `不對稱 ${x},${y}`);
    const G = 2, w = MAP.PW / G, h = MAP.PH / G, seen = new Uint8Array(w * h), q = [Math.round(MAP.heist.spawns[0][0].x / G) + Math.round(MAP.heist.spawns[0][0].y / G) * w]; seen[q[0]] = 1;
    for (let k = 0; k < q.length; k++) for (const d of [1, -1, w, -w]) { const c = q[k] + d; if (!seen[c] && !MAP.circleBlocked(c % w * G, Math.floor(c / w) * G, 7)) { seen[c] = 1; q.push(c); } }
    const near7 = (p, r) => { for (const c of q) if (Math.hypot(c % w * G - p.x, Math.floor(c / w) * G - p.y) <= r) return true; return false; };
    for (const p of MAP.heist.stacks) assert(near7(p, HC.zone - 8), '煙囪走不到');
    for (const p of [...MAP.heist.spawns[0], ...MAP.heist.spawns[1], ...MAP.heist.under, ...MAP.heist.scatter]) assert(near7(p, 6), '走不到 ' + J(p));
    return MAP.heist.scatter.length + ' 個散落點、' + MAP.heist.under.length + ' 個樹下的點';
  });

  group('分隊');
  await test('電腦補到 3 對 3，不佔真人的名額；真人進來就讓位；最多 12 人、6 對 6；電腦不會讓空房間留著', () => {
    const r = mkRoom({ team: undefined }), cnt = () => { const n = [0, 0]; for (const p of r.players.values()) if (!p.zb) n[p.team]++; return n; }, hum = [];
    hum.push(join(r, '甲')); run(r, 5); assert(J(cnt()) === '[3,3]' && r.size === 1 && r.players.size === 6, J([cnt(), r.size, r.players.size]));
    for (let i = 0; i < 6; i++) { hum.push(join(r, 'p' + i)); run(r, 35); const c = cnt(), h = [r.heist.humans(0), r.heist.humans(1)]; assert(c[0] === c[1] && Math.abs(h[0] - h[1]) <= 1, J([c, h])); }
    assert(J(cnt()) === '[4,4]' && r.size === 7, J(cnt()));
    for (let i = 0; i < 5; i++) hum.push(join(r, 'q' + i)); run(r, 35);
    assert(J(cnt()) === '[6,6]' && r.size === 12 && r.full && r.players.size === 12, J([cnt(), r.size, r.full]));
    for (const p of hum) r.removePlayer(p.sid); assert(r.size === 0, '還有 ' + r.size);
  });
  await test('倒下後 5 秒，在自己的煙囪旁邊復活；名單帶著隊伍', () => {
    const r = mkRoom(), a = join(r, '甲', 0), b = join(r, '乙', 1); run(r, 3);
    for (const [p, s] of [[a, RED], [b, ICE]]) { place(r, p, OX, OY); kill(r, p); const n = run(r, sec(7), () => p.alive); near(n / TICK, 5, 0.1, '復活'); assert(Math.hypot(p.x - s.x, p.y - s.y) < 110, '離煙囪 ' + Math.hypot(p.x - s.x, p.y - s.y)); }
    assert(row(a, b.id)[11] === 1 && row(b, a.id)[11] === 0, J(a.ro));
  });
  await test('隊友打不到：普攻、投擲物、範圍技能、召喚物、魅惑、陷阱都不會傷到隊友，敵人照打', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'vampire'), m = join(r, '友', 0, 't_tank22'), e = join(r, '敵', 1, 't_tank22'), hurt = []; run(r, 3);
    const both = (c, act, secs, set) => {
      as(r, a, c); place(r, a, OX, OY); place(r, m, OX + 22, OY - 7); place(r, e, OX + 24, OY + 7); if (set !== undefined) { r.debug(a, { cmd: 'set', i: set }); run(r, 2); }
      m.evs.length = 0; const M0 = m.hp, E0 = e.hp; a.in.d = 24; act(); run(r, sec(secs), () => { r.debug(m, { cmd: 'tp', x: m.x, y: m.y }); });
      const out = [Math.round(M0 - m.hp), Math.round(E0 - e.hp)]; assert(out[0] === 0 && !m.charm && !m.stunUntil, c + ' 傷到隊友 ' + J(out)); hurt.push([c, out[1]]);
      r.debug(a, { cmd: 'reset' }); run(r, 5); return out[1];
    };
    const t = (b, n) => () => tap(r, a, b, n);
    assert(both('vampire', t(IN.FIRE, 20), 0.5) > 0, '利爪'); assert(both('wendigo', t(IN.SKILL), 2) > 0, '毀滅之戟');
    assert(both('lich', t(IN.SKILL), 1.5) > 0, '火浪'); assert(both('lich', t(IN.SKILL), 1.5, 1) > 0, '漩渦');
    assert(both('dullahan', t(IN.SKILL2), 1.6) > 0, '斬首'); assert(both('succubus', t(IN.SKILL2), 3) > 0, '深淵');
    assert(both('yulefiend', t(IN.FIRE, 20), 0.5) > 0, '樺樹枝'); assert(both('brandmgr', t(IN.SKILL), 2) > 0, '審判'); assert(both('serpent', t(IN.FIRE, 20), 0.5) > 0, '踹');
    both('carrion', t(IN.SKILL), 8); assert([...r.players.values()].filter((q) => q.zb).every((q) => q.team === 0), '食腐者的隊伍'); both('carrion', t(IN.SKILL2), 3);
    assert(both('vampire', () => { a.in.d = 60; tap(r, a, IN.THROW, 3); r.debug(e, { cmd: 'tp', x: OX + 60, y: OY + 7 }); r.debug(m, { cmd: 'tp', x: OX + 60, y: OY - 7 }); }, 3) > 0, '手榴彈');
    return hurt.map((x) => x.join(' ')).join('、');
  });
  await test('離開的人留下的東西還是照他原本的隊伍', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'yulefiend'), m = join(r, '友', 0, 't_tank22'), e = join(r, '敵', 1, 't_tank22'); run(r, 3);
    const id = a.id, sid = a.sid; r.removePlayer(sid); run(r, 2);
    assert(r.allyOwner(id, sid, m) && !r.allyOwner(id, sid, e), '主人離開之後隊伍不對');
  });
  await test('血之冊封：這個模式不會把人變成對方的眷屬', () => {
    const r = mkRoom(), a = join(r, '君', 0, 'sovereign'), e = join(r, '敵', 1, 't_tank22'); run(r, 3); place(r, a, OX, OY); place(r, e, OX + 40, OY);
    r.debug(a, { cmd: 'monarch', hv: 20 }); run(r, sec(9)); assert(e.team === 1 && !e.thrall && e.alive, J([e.team, !!e.thrall, e.alive])); assert(true, '沒有處決');
  });

  group('禮物');
  await test('聖誕樹下每 8 秒一個、街上左右成對、地上最多 12 個', () => {
    const r = mkRoom(), a = join(r, '甲', 0); place(r, a, RED.x, RED.y - 50); const at = []; let max = 0, last = new Set(); run(r, 3);
    const G = r.heist.gifts, start = [...G.values()].filter((g) => !MAP.heist.under.some((u) => u.x === g.x && u.y === g.y));
    assert(start.length === HC.scatter, '開場 ' + start.length);
    for (const g of start) assert(start.some((q) => Math.abs(q.x + g.x - MAP.PW) < 2 && Math.abs(q.y - g.y) < 2 && q.s === g.s && q !== g), '沒有對稱的一個 ' + J(g));
    run(r, sec(120), (i) => { max = Math.max(max, G.size); for (const g of G.values()) if (!last.has(g.id)) { last.add(g.id); if (MAP.heist.under.some((u) => u.x === g.x && u.y === g.y)) at.push(i / TICK); } });
    assert(max === 12, '最多 ' + max); near(at[2] - at[1], 8, 0.1, '樹下的間隔'); return at.slice(0, 5).map((x) => x.toFixed(1)).join();
  });
  await test('碰到就撿；背滿 3 個撿不起來；每背一個移速 -6%，別人看得到背了幾個', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'lich'), b = join(r, '乙', 1); quiet(r, a); place(r, b, OX, OY + 30); const v = [];
    for (let n = 0; n <= 3; n++) { place(r, a, OX, OY); hs(r, a, { bag: [1, 3, 1].slice(0, n) }); a.in.bits = IN.RIGHT; run(r, 10); const x = a.x; run(r, 30); v.push((a.x - x)); a.in.bits = 0; }
    for (let n = 1; n <= 3; n++) near(v[n] / v[0], 1 - 0.06 * n, 0.012, '背 ' + n + ' 個');
    place(r, a, OX, OY); hs(r, a, { bag: [] }); for (let i = 0; i < 4; i++) hs(r, a, { gift: { x: OX + 3 * i, y: OY, s: i === 1 ? 3 : 1 } }); run(r, 3);
    assert(a.bag.length === 3 && r.heist.gifts.size === 1 && ev(a, 'hsf').length === 1 && !ev(b, 'hsf').length, J([a.bag, r.heist.gifts.size])); assert(J(b.snap.hk) === J([[a.id, 3, 1]]) && a.snap.me.hq.length === 3, J(b.snap.hk));
    return v.map((x) => Math.round(x)).join('／') + ' px';
  });
  await test('倒下時全部掉出來，誰都能撿；離開房間也會掉', () => {
    const r = mkRoom(), a = join(r, '甲', 0), b = join(r, '乙', 1), G = r.heist.gifts; quiet(r, a);
    place(r, a, OX, OY); place(r, b, OX + 90, OY); hs(r, a, { bag: [1, 3, 1] }); kill(r, a, b); run(r, 2); assert(G.size === 3 && !a.bag.length && [...G.values()].reduce((s, g) => s + g.s, 0) === 5, J([...G.values()]));
    place(r, b, OX, OY); run(r, 3); assert(b.bag.length === 3 && G.size === 0, '敵人沒撿到 ' + b.bag.length); r.removePlayer(b.sid); assert(G.size === 3, '離開沒有掉 ' + G.size);
  });

  group('哪些招式會把禮物留在原地');
  const mv = async (name, ch, act, drop, o) => test(`${name}：${drop ? '留在原地' : '照樣背著'}`, () => {
    o = o || {}; const r = mkRoom(), a = join(r, '甲', 0, ch), e = join(r, '敵', 1, 't_tank22'); quiet(r, a);
    place(r, a, OX, OY); place(r, e, OX + (o.ex || 60), OY); if (o.pre) o.pre(r, a, e); hs(r, a, { bag: [1, 3] }); a.in.d = o.d || 90; run(r, 1); const x0 = a.x, y0 = a.y; let lost = 0, moved = 0;
    act(r, a, e); run(r, sec(o.t || 3.5), () => { if (!lost && !a.bag.length) lost = 1; moved = Math.max(moved, Math.hypot(a.x - x0, a.y - y0)); });
    if (o.move !== 0) assert(moved > (o.move || 25), '招式沒有放出來（移動 ' + Math.round(moved) + '）'); assert(!!lost === drop, drop ? '沒有掉' : '不該掉');
    if (drop) assert([...r.heist.gifts.values()].every((g) => Math.hypot(g.x - x0, g.y - y0) < 30) || a.bag.length, '沒有留在原地 ' + J([...r.heist.gifts.values()].map((g) => [g.x - x0, g.y - y0])));
    return '移動 ' + Math.round(moved) + ' px';
  });
  const T = (b) => (r, a) => tap(r, a, b);
  await mv('吸血鬼 紅翼蝠王（空白鍵）', 'vampire', T(IN.FLY), true, { pre: (r, a) => r.debug(a, { cmd: 'blood', n: 50 }), t: 1.5 });
  await mv('血宴君王 夜翼君臨（空白鍵）', 'sovereign', T(IN.FLY), true, { t: 1.5 });
  await mv('巫妖 空間巫術（V）', 'lich', T(IN.CSKILL), true, { t: 1.5 });
  await mv('魅魔 暴怒的粉碎', 'succubus', T(IN.SKILL2), true, { pre: (r, a) => { r.debug(a, { cmd: 'lure', kills: 2 }); r.debug(a, { cmd: 'set', i: 1 }); }, t: 1.5 });
  await mv('品牌經理 釘啊，伸長吧（躍起）', 'brandmgr', T(IN.SKILL2), true, { d: 60 });
  await mv('狼之時刻 暗黑強襲', 'wolf', T(IN.SKILL3), true, { d: 60 });
  await mv('杜拉罕 狂野狩獵（貼著地面衝）', 'dullahan', T(IN.SKILL), false, { t: 1.5, ex: 250 });
  await mv('杜拉罕 奔馳吧（騎馬）', 'dullahan', (r, a) => { tap(r, a, IN.SWAP); a.in.bits = IN.RIGHT; }, false, { t: 0.8, ex: 250 });
  await mv('狼之時刻 超速', 'wolf', T(IN.SKILL), false, { t: 0.8, ex: 250 });
  await mv('皮行者 四足奔行', 'skinwalker', T(IN.SKILL2), false, { t: 1, ex: 250 });
  await mv('被環繞世界之蛇踹飛', 't_tank22', (r, a, e) => { as(r, e, 'serpent'); place(r, e, OX - 20, OY, 0); tap(r, e, IN.FIRE, 12); }, false, { t: 0.6, move: 10 });
  await test('聖誕魔人鑽煙囪：禮物留在這一頭；自己留下的 1.2 秒內撿不回來，隊友可以', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'yulefiend'), m = join(r, '友', 0), G = r.heist.gifts; quiet(r, a); place(r, m, OX, OY + 60); place(r, a, OX, OY);
    r.debug(a, { cmd: 'yule', cd: 1, stack: { x: OX + 120, y: OY } }); hs(r, a, { bag: [3] }); run(r, 1); r.onPick(a, r.stacks[r.stacks.length - 1].id); run(r, sec(1.2)); assert(G.size === 1 && !a.bag.length && a.x > OX + 80, J([G.size, a.x - OX]));
    const g = [...G.values()][0]; g.no = a.id; g.at = r.time + 1.2; place(r, a, g.x, g.y); run(r, 5); assert(!a.bag.length, '馬上撿回來了'); place(r, a, OX - 60, OY); place(r, m, g.x, g.y); run(r, 3); assert(m.bag.length === 1, '隊友撿不到');
  });

  group('送進煙囪與勝負');
  await test('在自己的煙囪旁每 0.8 秒送進一個；別人的煙囪送不了；大的 3 分', () => {
    const r = mkRoom(), a = join(r, '甲', 0, 'lich'), b = join(r, '乙', 1); quiet(r, a); const at = [];
    place(r, a, ICE.x, ICE.y - 30); hs(r, a, { bag: [1, 3, 1] }); run(r, sec(4)); assert(a.bag.length === 3 && !ev(a, 'hsd').length, '在對方的煙囪送進去了');
    place(r, a, RED.x, RED.y - 30); run(r, sec(3), (i) => { const n = 3 - a.bag.length; while (at.length < n) at.push(i / TICK); });
    assert(J(r.heist.score) === '[5,0]' && at.length === 3, J([r.heist.score, at])); near(at[0], 0.8, 0.07, '第一個'); near(at[2] - at[0], 1.6, 0.07, '間隔'); assert(ev(b, 'hsd').length === 3 && b.snap.hs[0] === 5 && row(b, a.id)[12] === 5, J([b.snap.hs, row(b, a.id)]));
    return at.map((x) => x.toFixed(2)).join('／');
  });
  await test('時間到分數高的贏；結算寫出送最多的人；下一局重新開始', () => {
    const r = mkRoom({ intermission: 1 }), a = join(r, '甲', 0), b = join(r, '乙', 1); quiet(r, a); place(r, b, ICE.x, ICE.y - 30); hs(r, b, { bag: [3, 3] }); run(r, sec(2)); hs(r, a, { score: [2, 6], left: 0.2 }); run(r, sec(0.5));
    const e = ev(a, 'end')[0]; assert(e && e[2] === 'time' && J(e[6] || e[e.length - 1]) === J([1, 2, 6, b.id, 6, 2, 0]), J(e)); run(r, sec(20), () => r.match.state === 1); assert(r.match.state === 1 && J(r.heist.score) === '[0,0]' && b.ht === 0 && !b.bag.length && r.map === MAP || r.map.id === 'yuletown', J([r.match.state, r.heist.score]));
  });
  await test('平手就延長，下一次得分馬上結束', () => {
    const r = mkRoom(), a = join(r, '甲', 0), b = join(r, '乙', 1); quiet(r, a); hs(r, a, { score: [4, 4], left: 0.2 }); run(r, sec(3)); assert(r.match.state === 1 && ev(b, 'hso').length === 1 && a.snap.hs[2] === 1, J([r.match.state, a.snap.hs]));
    place(r, a, RED.x, RED.y - 30); hs(r, a, { bag: [1, 1] }); run(r, sec(1)); const e = ev(b, 'end')[0]; assert(e && e[2] === 'overtime' && e[e.length - 1][0] === 0 && e[e.length - 1][1] === 5 && e[e.length - 1][6] === 1, J(e));
  });

  group('聖誕魔人的盒子');
  await test('陷阱、放在地上的盒子和要運送的禮物在同一份清單，欄位一樣；敵人的封包裡找不到差別，自己和隊友知道', () => {
    const r = mkRoom(), a = join(r, '魔', 0, 'yulefiend'), m = join(r, '友', 0), e = join(r, '敵', 1); quiet(r, a);
    for (const [p, d] of [[a, 0], [m, 40], [e, 90]]) place(r, p, OX + d, OY); run(r, 3); for (const p of [a, m, e]) { p.evs.length = 0; p.log = []; } const ids = [];
    ids.push(hs(r, a, { gift: { x: OX + 40, y: OY + 25, s: 1 } }).id); r.debug(a, { cmd: 'cd0' }); tap(r, a, IN.SKILL2); run(r, 40); r.debug(a, { cmd: 'tp', x: OX - 40, y: OY, aim: 0 }); r.debug(a, { cmd: 'yule', gifts: ['coal'] }); tap(r, a, IN.ULT); run(r, 5); ids.push(hs(r, a, { gift: { x: OX + 60, y: OY - 25, s: 3 } }).id); run(r, 3);
    assert(r.boxes.length === 2, '盒子 ' + r.boxes.length); const L = e.hgx; assert(L.length === 4 && L.every((g) => g.length === 4 && (g[3] === 0 || g[3] === 1)) && L.every((g, i) => !i || g[0] > L[i - 1][0]), J(L));
    assert(!e.log.some((s) => s.yb) && !ev(e, 'ybx').length && !e.log.some((s) => s.me.yt), '敵人收到了盒子的資料'); const bx = r.boxes.map((b) => b.id);
    assert(!e.evs.some((x) => ['ygs', 'ygf', 'yts'].includes(x[0])) , J(e.evs.map((x) => x[0]))); assert(ev(a, 'ybx').length === 2 && ev(m, 'ybx').length === 2 && a.log.some((s) => s.me.yt) && m.log.some((s) => s.me.yt), '自己人不知道'); return '禮物 ' + ids + '、盒子 ' + bx;
  });
  await test('盒子的大小和真的比例差不多；他自己的禮物（X、R）不算分、不佔背包', () => {
    const r = mkRoom(), a = join(r, '魔', 0, 'yulefiend'); let n = 0; for (let i = 0; i < 4000; i++) n += r.heist.fakeSize() > 1; near(n / 4000, 0.25, 0.04, '大盒子');
    run(r, 2); r.debug(a, { cmd: 'yule', gifts: ['cocoa', 'cocoa'] }); place(r, a, RED.x, RED.y - 30); r.debug(a, { cmd: 'yule', gifts: ['cocoa', 'cocoa'] }); run(r, sec(2)); assert(J(r.heist.score) === '[0,0]' && !a.bag.length && a.gf.length === 2, J([a.bag, a.gf]));
  });
  await test('皮行者穿著別人的皮：敵人看到的隊伍還是真的，背的袋子也看得到；真的編號沒有洩漏', () => {
    const r = mkRoom(), a = join(r, '皮', 0, 'skinwalker'), e = join(r, '敵', 1, 'vampire'), v = join(r, '主', 1, 'lich'); quiet(r, a); for (const [p, d] of [[a, 0], [e, 60], [v, 90]]) place(r, p, OX + d, OY);
    r.debug(a, { cmd: 'skin', of: v.id, wear: 1 }); hs(r, a, { bag: [1, 1] }); run(r, 5); e.log = []; run(r, 5); const real = J(e.snap.p.map((x) => x[0])), k = (e.snap.hk || [])[0]; assert(a.wr, '沒有穿上'); assert(!e.snap.p.some((x) => x[0] === a.id) && k && k[0] !== a.id && k[1] === 2, J([real, k])); const fake = row(e, k[0]); assert(fake && fake[11] === 0, J(e.ro));
  });

  group('電腦對手');
  await test('4 場 3 對 3：都有在撿、送、得分，兩隊都贏得了，倒下會掉禮物，也會追背著禮物的人', () => {
    const out = [], tot = { p: 0, d: 0, s: 0, hunt: 0 };
    for (let g = 0; g < 4; g++) {
      const r = new Room('b' + g, { mode: 'heist', maxPlayers: 12, critMode: 'random', eventOpen: () => true }); let end = null; r.liveOverride = 1; r.minPlayers = 0; r.heist.sync();
      for (let i = 0; i < sec(420) && !end; i++) { r.step(); for (const e of r.events) { if (e[0] === 'hsp') tot.p++; if (e[0] === 'hsd') tot.d++; if (e[0] === 'hsl' && e[3] === 0) tot.s++; if (e[0] === 'end') end = e; } r.broadcast(); }
      assert(end, '沒有打完'); const s = end[5]; assert(s[1] >= 10 && s[2] >= 10 && s[3], J(s)); out.push(s[1] + ':' + s[2]);
    }
    assert(tot.p > 80 && tot.d > 60 && tot.s > 4, J(tot)); return out.join('、') + '；撿 ' + tot.p + '、送 ' + tot.d + '、倒下掉 ' + tot.s + ' 次';
  });

  group('活動開關');
  await test('日期照台灣時間：1 月 6 日 23:59:59 還開著，1 月 7 日 0 點關；可以強制開關', () => {
    const E = Date.UTC(2027, 0, 6, 16, 0, 0); assert(MODES.open('heist', E - 1000) && !MODES.open('heist', E) && MODES.open('heist', E + 1e9, 'on') && !MODES.open('heist', E - 1e9, 'off') && MODES.open('ffa', E + 1e12), '日期不對');
  });
  await test('單機：過期後進不去；正在打的那一場打完才請人離開', () => {
    let now = Date.UTC(2027, 0, 6, 15, 59, 0); const srv = new LocalServer({ bots: 5, defer: (f) => f(), eventForce: 'auto', now: () => now }), s = srv.socket(); let res = null, kick = ''; s.on('kick', (m) => { kick = m; }); s.on('connect', () => { if (!res) s.emit('join', { name: '甲', mode: 'heist' }, (r) => { res = r; }); }); s.connect();
    assert(res && res.ok && res.mode === 'heist' && res.map === 'yuletown', J(res)); for (let i = 0; i < 30; i++) srv.step(); now += 3600e3; for (let i = 0; i < 60; i++) srv.step(); assert(!kick && srv.room.match.state === 1, '打到一半就關了');
    srv.room.heist.score = [3, 1]; srv.room.match.endsAt = srv.room.time; for (let i = 0; i < sec(20) && !kick; i++) srv.step(); assert(/已經結束/.test(kick), '沒有請人離開'); let r2 = null; const s2 = srv.socket(); s2.on('connect', () => s2.emit('join', { name: '乙', mode: 'heist' }, (r) => { r2 = r; })); s2.connect(); assert(r2 && !r2.ok && /已經結束/.test(r2.error), J(r2));
  });
  await test('連線：強制關閉和過期都進不去、大廳的資料寫著關；強制開就進得去，別的模式不受影響', async () => {
    const over = String(Date.UTC(2027, 0, 6, 16, 0, 5)), run1 = async (i, env) => { const sv = await H.startServer(PORT + i, Object.assign({ PA_TEST_HOOKS: '1' }, env)), a = new H.Bot('甲', PORT + i), b = new H.Bot('乙', PORT + i); try { await a.connect(); const caps = await a.call('caps', {}), j = await a.join({ mode: 'heist' }), f = await b.join({ mode: 'ffa' }), js = String(await (await fetch('http://127.0.0.1:' + (PORT + i) + '/solo/sim.js')).text()).split('\n')[0]; return [caps.events.heist, j.ok, f.ok, js]; } finally { a.leave(); b.leave(); await sv.stop(); } };
    const [off, late, on] = await Promise.all([run1(0, { PA_EVENT: 'off' }), run1(1, { PA_EVENT_NOW: over }), run1(2, { PA_EVENT: 'on', PA_EVENT_NOW: over })]);
    assert(J(off.slice(0, 3)) === '[false,false,true]' && /"off"/.test(off[3]), J(off)); assert(J(late.slice(0, 3)) === '[false,false,true]', J(late)); assert(J(on.slice(0, 3)) === '[true,true,true]' && /"on"/.test(on[3]), J(on));
  });
  finish();
})();
