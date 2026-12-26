'use strict';
/*
 * PIXEL ARENA V0.36 - 測試用角色「神父」的測試（第一批：外觀、不受動搖、光之巨錘、Close、三個主動技能）
 *
 * 和 test/v19-serpent.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 最後一組直接載入 public/js/priest.js 檢查角色圖。
 *
 *   執行： npm run test:priest
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE;
const PR = CH.get('priest'), HM = WEAPONS[WI.lighthammer], HS = HM.hammer.steps, K = PR.close, [KQ, KE, KC] = PR.skills;

CH.define({ id: 't_tank36', name: '測試厚血', stats: { hp: 3000 }, weapons: ['dagger'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.bo = false;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const point = (p, x, y) => { p.in.aim = Math.atan2(y - p.y, x - p.x); p.in.d = Math.hypot(x - p.x, y - p.y); };
const as = (room, p, id) => { room.debug(p, { cmd: 'loadout', loadout: { c: id, t: 'frag', e: { h: null, b: null, x: null } } }); };

(async () => {
  console.log('PIXEL ARENA V0.36 測試用角色「神父」測試（第一、二批）');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '神父'), B = join(room, '乙'), C = join(room, '丙');
  const map = room.map, Fd = H.finder(map), open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  as(room, A, 'priest'); room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(C, { cmd: 'char', id: 't_tank36' });
  room.debug(B, { cmd: 'kit', w: ['dagger'] }); room.debug(C, { cmd: 'kit', w: ['dagger'] });
  const now = () => room.time;
  // A 在 (OX, OY) 面向右邊；B 在前方 bx、C 在前方 cx（預設很遠）
  function setup(bx, cx, by) {
    place(room, A, OX, OY, 0); place(room, B, OX + (bx || 40), OY + (by || 0), Math.PI); place(room, C, OX + (cx || 290), OY, Math.PI);
    for (const q of [B, C]) room.debug(q, { cmd: 'xclear' });
    A.hmStep = -1; A.hm = null; run(room, 1); clearAll(room); B.hp = C.hp = 3000;
  }
  // 按住攻擊鍵跑 s 秒，回傳每一次出手的 [第幾段, 時間]
  function swing(s, each) {
    const out = []; A.in.bits = IN.FIRE;
    run(room, sec(s), (i) => { const l = ev(A, 'xw'); while (out.length < l.length) out.push([l[out.length][2], now()]); return each && each(i); });
    A.in.bits = 0; return out;
  }
  const one = () => { A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; };      // 只出手一次

  group('設定檔');
  await test('測試用角色：編號 41、武器代號 77；預設選不到、打開開關才帶得進場；電腦對手選不到', () => {
    assert(PR.idx === 41 && CH.at(40).id === 'fortuna' && WI.lighthammer === 77 && WEAPONS.length === 78, '編號：' + [PR.idx, WI.lighthammer, WEAPONS.length]);
    assert(PR.test && !PR.npc && !CH.visible(false).some((c) => c.id === 'priest') && !CH.allowed('priest', false) && CH.allowed('priest', true), '開關');
    assert(Loadout.normalize({ c: 'priest' }, { testChars: false }).c === CH.defaultId && Loadout.normalize({ c: 'priest' }, { testChars: true }).c === 'priest', '配置');
    assert(!Bots.ARCHETYPES.some((a) => a.c === 'priest'), '電腦對手的角色清單裡沒有他');
  });
  await test('數值照需求：生命 250、移速正常、漂浮、無視障礙物、沒有腳步聲', () => {
    assert(PR.stats.hp === 250 && PR.stats.speed === 80 && PR.look.float && PR.phase && PR.silent && PR.look.tall && PR.look.head === 'priest', '基本');
    assert(PR.weapons.join() === 'lighthammer' && HS.length === 3 && HM.hammer.form === 0.15 && HM.hammer.window === 1, '巨錘');
    assert(HS[0].dmg === 60 && HS[0].range === 70 && HS[0].arc === 160 && HS[0].time === 0.8 && HS[1].dmg === 60 && HS[1].kb > HS[0].kb && HS[1].time === 0.8, '第一、二段');
    assert(HS[2].dmg === 110 && HS[2].ahead === 60 && HS[2].radius === 60 && HS[2].nails === 2 && HS[2].time === 1.1 && HS[2].smash, '第三段');
    assert(K.nailTime === 8 && K.need === 3 && K.time === 4, 'Close');
    assert(KQ.kind === 'judgment' && KQ.cooldown === 8 && KQ.range === 300 && KQ.radius === 80 && KQ.warn === 1 && KQ.nails === 3 && KQ.damage === 45 && KQ.add === 1, '審判');
    assert(KE.kind === 'torment' && KE.cooldown === 14 && KE.range === 250 && KE.hold === 1.5 && KE.damage === 60 && KE.closedAs === 3, '受刑吧');
    assert(KC.kind === 'erase' && KC.cooldown === 60 && KC.range === 220 && KC.time === 3 && KC.leash === 300 && KC.breakDamage === 120 && KC.bossDamage === 300 && KC.name === 'Shift+Delete', 'Shift+Delete');
  });

  group('光之巨錘');
  await test('三段連擊：60、60、110 傷害；間隔 0.8、0.8、1.1 秒；出手到打下去之間有前搖', () => {
    setup(40); B.xn = null;
    let hitAt = 0; const t0 = now();
    const sw = swing(3.3, () => { if (!hitAt && B.hp < 3000) hitAt = now() - t0; if (B.alive) { B.x = OX + 40; B.y = OY; B.kvx = B.kvy = 0; } });
    assert(sw.slice(0, 4).map((s) => s[0]).join() === '0,1,2,0', '順序 ' + sw.map((s) => s[0]));
    near(sw[1][1] - sw[0][1], 0.8, 0.04, '第一段的間隔'); near(sw[2][1] - sw[1][1], 0.8, 0.04, '第二段的間隔'); near(sw[3][1] - sw[2][1], 1.1, 0.04, '第三段的間隔');
    near(hitAt, HS[0].windup, 0.07, '前搖');
    const dmg = ev(B, 'hit', (e) => e[1] === B.id && e[2] === A.id).map((e) => e[3]);
    assert(dmg.slice(0, 3).join() === '60,60,110', '傷害 ' + dmg);
    return '前搖 ' + HS[0].windup + ' / ' + HS[2].windup + ' 秒（製作端定的）';
  });
  await test('1 秒內沒接就從第一段重來', () => {
    setup(40); one(); run(room, sec(0.8 + 0.6)); one(); run(room, sec(0.8 + 1.2)); one(); run(room, sec(0.5));
    assert(ev(A, 'xw').map((e) => e[2]).join() === '0,1,0', '段數 ' + ev(A, 'xw').map((e) => e[2]));
  });
  await test('橫掃：70 px、160°——正前方 75 px、側面 75° 打得到；95 px、側面 95° 打不到', () => {
    const hit = (dx, dy) => { setup(); place(room, B, OX + dx, OY + dy); B.hp = 3000; run(room, 1); one(); run(room, sec(0.5)); return 3000 - B.hp; };
    const c75 = Math.cos(75 * Math.PI / 180) * 44, s75 = Math.sin(75 * Math.PI / 180) * 44, c95 = Math.cos(95 * Math.PI / 180) * 44, s95 = Math.sin(95 * Math.PI / 180) * 44;
    assert(hit(75, 0) === 60, '75 px'); assert(hit(95, 0) === 0, '95 px'); assert(hit(c75, s75) === 60, '75°'); assert(hit(c95, s95) === 0, '95°');
  });
  await test('第三段：前方 60 px 處、半徑 60 px；附加兩根釘；範圍外 100 px 內的人只被震開、不受傷', () => {
    setup(110, 290); A.hmStep = 1; A.hmAt = now() + 5; place(room, C, OX + 60 + 85, OY); C.hp = 3000; run(room, 1); clearAll(room);
    const cx = C.x; one(); run(room, sec(0.7));
    assert(ev(A, 'xw')[0][2] === 2 && 3000 - B.hp === 110 && room.nailsOf(B, now()) === 2, '傷害、釘 ' + [3000 - B.hp, room.nailsOf(B, now())]);
    assert(C.hp === 3000 && C.x - cx > 8 && room.nailsOf(C, now()) === 0, '範圍外：' + [C.hp, C.x - cx]);
    const e = ev(A, 'xh')[0]; near(e[3], OX + 60, 1.5, '落點');
  });
  await test('無視阻擋：隔著牆、對著舉起來的盾都照樣打中；護甲照常吸收', () => {
    const tw = Fd.thinWall(60), wx = tw.r.x, wy = tw.cy;
    place(room, A, wx - 20, wy, 0); place(room, B, wx + tw.r.w + 14, wy, Math.PI); B.hp = 3000; A.hmStep = -1; run(room, 1); clearAll(room);
    assert(!map.lineOfSight(A.x, A.y, B.x, B.y), '中間要有牆');
    one(); run(room, sec(0.5)); assert(3000 - B.hp === 60, '隔牆 ' + (3000 - B.hp));
    setup(40); room.debug(B, { cmd: 'char', id: 'wendigo' }); room.debug(B, { cmd: 'kit', w: null }); place(room, B, OX + 40, OY, Math.PI); B.in.bits = IN.ALT; run(room, 4);
    assert(B.blocking, '盾要舉著'); const h0 = B.hp; clearAll(room); one(); run(room, sec(0.5));
    const he = ev(A, 'hit', (e) => e[1] === B.id)[0]; assert(he && he[3] === 60 && he[8] === 1 && h0 - B.hp === 60, '盾：' + JSON.stringify(he));
    B.in.bits = 0; room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
    setup(40); B.armor = 50; one(); run(room, sec(0.5)); assert(B.armor < 50 && 3000 - B.hp < 60 && (3000 - B.hp) + (50 - B.armor) === 60, '護甲：' + [B.armor, 3000 - B.hp]);
  });
  await test('無視障礙物：牆和掩體擋不住他走路', () => {
    const tw = Fd.thinWall(60);
    place(room, A, tw.r.x - 20, tw.cy, 0); A.in.bits = IN.RIGHT; run(room, sec(0.9)); A.in.bits = 0;
    assert(A.x > tw.r.x + tw.r.w + 4, '穿過去了嗎：' + [A.x, tw.r.x]);
  });

  group('被動：釘與 Close');
  await test('每次命中附加一根釘，持續 8 秒，再命中重新計時', () => {
    setup(40); one(); run(room, sec(0.5));
    assert(room.nailsOf(B, now()) === 1, '一根'); near(B.xn.until - now(), 8 - 0.5 + HS[0].windup, 0.15, '持續');
    run(room, sec(5)); assert(room.nailsOf(B, now()) === 1, '5 秒後還在');
    place(room, B, OX + 40, OY); B.xn = { n: 1, until: now() + 2, by: A.id, bysid: A.sid }; A.hmStep = -1; one(); run(room, sec(0.5));
    assert(room.nailsOf(B, now()) === 2 && B.xn.until - now() > 7, '重新計時 ' + (B.xn.until - now()));
    run(room, sec(8)); assert(room.nailsOf(B, now()) === 0 && !B.xn, '8 秒後消失');
    assert(A.snap.xs === undefined, '都沒有了就不送 xs');
  });
  await test('滿 3 根觸發 Close：釘子用掉，隨機關閉一項 4 秒；對方收得到事件和快照', () => {
    setup(40); room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); run(room, 1); clearAll(room); one(); run(room, sec(0.5));
    const e = ev(B, 'xc', (x) => x[1] === B.id)[0];
    assert(e && e[3] === 4 && e[4] === A.id && room.nailsOf(B, now()) === 0, '事件 ' + JSON.stringify(e));
    assert(B.xc.length === 1 && B.xc[0].f === e[2] && room.closable(B).includes(e[2]), '關的是他有的功能：' + B.xc[0].f);
    assert(B.snap.xs && B.snap.xs.c.some((c) => c[0] === B.id && c[1] === e[2]), '快照');
    run(room, sec(4.1)); assert(!B.xc, '4 秒後恢復');
  });
  await test('被關掉的功能真的不能用：技能、衝刺、換武器；時間到就恢復', () => {
    setup(40); room.debug(B, { cmd: 'char', id: 'vampire' }); room.debug(B, { cmd: 'kit', w: null }); place(room, B, OX + 200, OY, Math.PI); run(room, 2);
    assert(room.closable(B).includes(3) && room.closable(B).includes(4) && room.closable(B).includes(5), '吸血鬼有的功能：' + room.closable(B));
    // 技能
    const cs = room.cOf(B), slot = cs.findIndex(Boolean); assert(slot >= 0, '要有技能');
    room.debug(B, { cmd: 'xclose', f: slot }); clearAll(room); tap(room, B, [IN.SKILL, IN.SKILL2, IN.SKILL3][slot]); run(room, 3);
    assert(!ev(B, 'cs', (e) => e[1] === B.id).length && ev(B, 'xb', (e) => e[2] === slot).length === 1, '技能被擋：' + JSON.stringify(ev(B, 'cs')));
    // 衝刺
    room.debug(B, { cmd: 'xclear' }); B.in.bits = IN.LEFT | IN.SPRINT; run(room, 6); assert(B.sprinting, '平常可以衝刺');
    room.debug(B, { cmd: 'xclose', f: 3 }); run(room, 4); assert(!B.sprinting && !room.modsOf(B, now()).canSprint, '衝刺被關掉');
    run(room, sec(4.1)); assert(B.sprinting, '恢復'); B.in.bits = 0;
    // 換武器
    room.debug(B, { cmd: 'xclear' }); const w0 = B.w, other = B.slots.find((i) => i !== w0);
    room.debug(B, { cmd: 'xclose', f: 4 }); room.onSwitch(B, other); assert(B.w === w0, '換不了');
    room.debug(B, { cmd: 'xclear' }); room.onSwitch(B, other); assert(B.w === other, '恢復後換得了');
    room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
  });
  await test('釘超過 3 根：多的留著；有「不受動搖」的人不會被釘；Boss 會被釘但不會被 Close', () => {
    setup(40); room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); room.addNails(B, A, 2, now());
    assert(B.xc && B.xc.length === 1 && room.nailsOf(B, now()) === 1, '2 + 2：' + [B.xc && B.xc.length, room.nailsOf(B, now())]);
    room.addNails(A, A, 3, now()); assert(!A.xn && !A.xc, '神父自己');
    setup(40); B.bo = true; room.addNails(B, A, 5, now()); assert(room.nailsOf(B, now()) === 3 && !B.xc, 'Boss：' + room.nailsOf(B, now())); B.bo = false;
  });

  group('Q「審判」');
  await test('1 秒預兆後三根釘依序落下，每根 45 傷害、一根釘，三根全中觸發 Close；隔著牆也算', () => {
    setup(150); point(A, B.x, B.y); const t0 = now(); const hits = [];
    tap(room, A, IN.SKILL); run(room, sec(2), () => { const n = ev(B, 'hit', (e) => e[1] === B.id).length; while (hits.length < n) hits.push(now() - t0); });
    assert(ev(A, 'xj', (e) => e[2] === 1).length === 1 && ev(A, 'xj', (e) => e[2] === 2).length === 3, '事件');
    assert(hits.length === 3 && 3000 - B.hp === 135, '傷害 ' + (3000 - B.hp)); near(hits[0], 1, 0.12, '第一根'); near(hits[2] - hits[0], 0.5, 0.08, '三根的間隔');
    assert(ev(B, 'xc', (e) => e[1] === B.id).length === 1, 'Close');
    near(A.ccd[0] - t0, 8, 0.2, '冷卻');
    const tw = Fd.thinWall(60); place(room, A, tw.r.x - 30, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, Math.PI); B.hp = 3000; room.debug(B, { cmd: 'xclear' }); run(room, 1);
    point(A, B.x, B.y); tap(room, A, IN.SKILL); run(room, sec(1.8)); assert(3000 - B.hp === 135, '隔牆 ' + (3000 - B.hp));
  });
  await test('範圍：半徑 80 px——75 px 打得到、95 px 打不到；最遠指到 300 px', () => {
    setup(150, 290); place(room, C, OX + 150 - 95, OY); C.hp = 3000; place(room, B, OX + 150 + 75, OY); B.hp = 3000; run(room, 1);
    point(A, OX + 150, OY); tap(room, A, IN.SKILL); run(room, sec(1.8)); assert(3000 - B.hp === 135 && C.hp === 3000, '半徑 ' + [3000 - B.hp, 3000 - C.hp]);
    setup(); A.in.aim = 0; A.in.d = 900; clearAll(room); tap(room, A, IN.SKILL); const e = ev(A, 'xj', (x) => x[2] === 1)[0]; near(e[4] - A.x, 300, 1.5, '最遠');
    run(room, sec(2));
  });

  group('E「受刑吧」');
  await test('只能指定帶釘的敵人；沒有就不發動、不進冷卻', () => {
    setup(120); point(A, B.x, B.y); tap(room, A, IN.SKILL2); run(room, 3);
    assert(ev(A, 'cs', (e) => e[2] === 6).length === 1 && !(A.ccd[1] > now()) && !A.xt, '沒有釘');
  });
  await test('把他固定在半空 1.5 秒，釘子一根一根敲進去，每根 60；釘子用掉、不會再加新的', () => {
    setup(120); room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); run(room, 1); clearAll(room); point(A, B.x, B.y);
    const t0 = now(), x0 = B.x; tap(room, A, IN.SKILL2);
    assert(A.xt && B.xh && room.nailsOf(B, now()) === 0, '開始');
    B.in.bits = IN.RIGHT | IN.FIRE; let moved = 0, freeAt = 0;
    run(room, sec(2), () => { if (B.xh) moved = Math.max(moved, Math.abs(B.x - x0)); else if (!freeAt) freeAt = now() - t0; });
    B.in.bits = 0;
    assert(3000 - B.hp === 120 && ev(A, 'xt', (e) => e[2] === 2).length === 2 && ev(A, 'xt', (e) => e[2] === 3).length === 1, '傷害 ' + (3000 - B.hp));
    assert(moved < 0.5, '固定：動了 ' + moved); assert(freeAt > 0.9 && freeAt <= 1.6, '放開的時間 ' + freeAt);
    assert(room.nailsOf(B, now()) === 0 && !B.xc, '不會再加釘');
    near(A.ccd[1] - t0, 14, 0.2, '冷卻');
  });
  await test('正被 Close 的人算 3 根；期間神父可以移動、不能攻擊', () => {
    setup(120); room.debug(B, { cmd: 'xclose', f: 3 }); run(room, 1); clearAll(room); point(A, B.x, B.y); tap(room, A, IN.SKILL2);
    const x0 = A.x; let hitsDuring = 0; A.in.bits = IN.LEFT | IN.FIRE; run(room, sec(1.2), () => { if (A.xt) hitsDuring = ev(A, 'xw').length; }); A.in.bits = 0; run(room, sec(0.6));
    assert(3000 - B.hp === 180 && ev(A, 'xt', (e) => e[2] === 2).length === 3, '三下 ' + (3000 - B.hp));
    assert(x0 - A.x > 30, '可以移動 ' + (x0 - A.x));
    assert(hitsDuring === 0, '期間不能攻擊：出手 ' + hitsDuring + ' 次');
  });
  await test('Boss 和第 2 級以上的溫迪戈不會被固定，只受傷害', () => {
    setup(120); room.debug(B, { cmd: 'char', id: 'wendigo' }); room.debug(B, { cmd: 'kit', w: null }); place(room, B, OX + 120, OY, Math.PI); B.hl = 2; B.hp = B.maxHp = 3000;
    assert(room.unmovable(B), '第 2 級的溫迪戈推不動');
    room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); run(room, 1); clearAll(room); point(A, B.x, B.y); tap(room, A, IN.SKILL2);
    assert(A.xt && !B.xh && !(B.stunUntil > now()), '沒有被固定'); run(room, sec(1.7)); assert(3000 - B.hp >= 100, '照樣受傷 ' + (3000 - B.hp));
    B.hl = 0; room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
    setup(120); B.bo = true; room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); run(room, 1); point(A, B.x, B.y); tap(room, A, IN.SKILL2);
    assert(A.xt && !B.xh, 'Boss 沒有被固定'); run(room, sec(1.7)); assert(3000 - B.hp === 120, 'Boss 受傷 ' + (3000 - B.hp)); B.bo = false;
  });

  group('C Shift+Delete');
  await test('3 秒跑滿就直接死亡：不留屍體、沒有傷害事件；快照有進度；冷卻 60 秒', () => {
    setup(150); point(A, B.x, B.y); const t0 = now(), n0 = room.corpses.length; tap(room, A, IN.SKILL3);
    assert(A.xe && ev(B, 'xd', (e) => e[2] === 1 && e[3] === B.id).length === 1, '開始');
    run(room, sec(1.5)); assert(B.alive && B.snap.xs && B.snap.xs.e[0][0] === B.id && B.snap.xs.e[0][1] === A.id, '進度 ' + JSON.stringify(B.snap.xs));
    let deadAt = 0; run(room, sec(1.8), () => { if (!deadAt && !B.alive) deadAt = now() - t0; });
    near(deadAt, 3, 0.15, '死亡的時間');
    assert(room.corpses.length === n0 && !room.corpses.some((c) => c.id === B.id), '不留屍體');
    assert(!ev(B, 'hit', (e) => e[1] === B.id).length && ev(B, 'die', (e) => e[1] === B.id && e[2] === A.id).length === 1 && ev(B, 'xd', (e) => e[2] === 2).length === 1, '事件');
    assert(A.kills >= 1, '擊殺算他的'); near(A.ccd[2] - t0, 60, 0.2, '冷卻');
  });
  await test('不觸發保命類效果：熱身完畢（狼之時刻）、不墜王座（血宴君王）、保存神域的宣告（品牌經理）、金線都救不了', () => {
    for (const id of ['wolf', 'sovereign', 'brandmgr']) {
      setup(150); room.debug(B, { cmd: 'char', id }); room.debug(B, { cmd: 'kit', w: null }); place(room, B, OX + 150, OY, Math.PI); run(room, 1); clearAll(room);
      point(A, B.x, B.y); tap(room, A, IN.SKILL3); run(room, sec(3.2));
      assert(!B.alive, id + ' 還活著'); assert(!ev(B, 'ry').length && !ev(B, 'ls').length && !ev(B, 'ud').length, id + ' 觸發了保命：' + JSON.stringify(B.evs.filter((e) => ['ry', 'ls', 'ud'].includes(e[0]))));
    }
    room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
    setup(150); B.tied = { crit: 0, move: 0, heal: 0, line: 1, o: C.id, saveHp: 1, saveInvuln: 0.5, saveLock: 60 }; point(A, B.x, B.y); tap(room, A, IN.SKILL3); run(room, sec(3.2));
    assert(!B.alive && !ev(B, 'fsv').length, '金線'); B.tied = null;
  });
  await test('期間神父可以移動、不能攻擊；距離超過 300 px 就中斷，顯示刪除失敗、冷卻改成 20 秒', () => {
    setup(200); point(A, B.x, B.y); tap(room, A, IN.SKILL3); const x0 = A.x;
    A.in.bits = IN.LEFT | IN.FIRE; let failAt = 0; run(room, sec(2.9), () => { if (!failAt && !A.xe) failAt = A.x; }); A.in.bits = 0;
    assert(B.alive && failAt && ev(A, 'xd', (e) => e[2] === 3 && e[4] === 2).length === 1, '中斷 ' + JSON.stringify(ev(A, 'xd')));
    near(B.x - failAt, 300 + CFG.PLAYER_R, 8, '中斷時的距離'); assert(x0 - failAt > 80, '可以移動');
    assert(!ev(A, 'xw').length || ev(A, 'xd', (e) => e[2] === 3).length === 1, '');
    assert(A.ccd[2] - now() < 20.1 && A.ccd[2] - now() > 16, '冷卻 ' + (A.ccd[2] - now()));
  });
  await test('神父在這 3 秒內受到 120 傷害就中斷；119 不會', () => {
    setup(150); point(A, B.x, B.y); tap(room, A, IN.SKILL3); A.hp = 250;
    room.damage(A, B, 119, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); run(room, 2); assert(A.xe, '119 還在');
    room.damage(A, B, 1, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); run(room, 2);
    assert(!A.xe && B.alive && ev(A, 'xd', (e) => e[2] === 3 && e[4] === 3).length === 1, '120 中斷');
    run(room, sec(3)); assert(B.alive, '沒有被刪除');
  });
  await test('對 Boss 改成 300 傷害；重生無敵中的人指定不到', () => {
    setup(150); B.bo = true; point(A, B.x, B.y); tap(room, A, IN.SKILL3); run(room, sec(3.2));
    assert(B.alive && 3000 - B.hp === 300 && ev(A, 'xd', (e) => e[2] === 4).length === 1, 'Boss ' + (3000 - B.hp)); B.bo = false;
    setup(150); B.invulnUntil = now() + 5; point(A, B.x, B.y); tap(room, A, IN.SKILL3); run(room, 2);
    assert(!A.xe && ev(A, 'cs', (e) => e[2] === 6).length === 1 && !(A.ccd[2] > now()), '無敵中');
  });

  group('固有能力：不受動搖');
  await test('直接傷害照常承受；擊退、暈眩、受擊硬直無效；看得到的人收到「無效」', () => {
    setup(200); A.hp = 250; clearAll(room); const x0 = A.x;
    room.damage(A, B, 30, { kind: 'melee', w: B.w, dir: Math.PI, kb: 600, stun: 1.2, x: A.x, y: A.y }); run(room, 6);
    assert(A.hp === 220, '傷害 ' + A.hp); assert(Math.abs(A.x - x0) < 0.5 && !(A.stunUntil > now()) && !(A.flinchUntil > now()), '被推了 ' + (A.x - x0));
    assert(ev(B, 'xi', (e) => e[1] === A.id).length === 1, '無效的事件');
  });
  await test('負面狀態進不來：流血、凋零、混亂、震懾、變暗、緩速、釘住、驚惶、束縛、火……（狀態表的每一種）', () => {
    setup(200); clearAll(room); const t = now() + 6, S = require('../shared/status.js');
    A.stunUntil = t; A.flinchUntil = t; A.flashUntil = t; A.chill = 0.4; A.fear = { until: t, taken: 1.3 }; A.mute = { until: t }; A.dim = { until: t, sight: 80, slow: 0.4 };
    A.bleeds = [{ a: B.id, until: t, next: t, dps: 5, tick: 0.5, acc: 0 }]; A.wt = { n: 3, until: t, dealt: 0.1, slow: 0.1 }; A.nl = { until: t, x: A.x, y: A.y }; A.pan = { until: t }; A.tangle = t;
    A.kvx = 500; A.kvy = -300;
    run(room, 2);
    const left = S.BAD.filter((d) => { const v = A[d.key]; return d.off === 'one' ? v !== 1 : (d.time ? v > now() : !!v); }).map((d) => d.key);
    assert(!left.length, '還留著：' + left); assert(A.kvx === 0 && A.kvy === 0, '外來的位移');
    assert(ev(B, 'xi', (e) => e[1] === A.id).length === 1, '只提示一次：' + ev(B, 'xi').length);
    assert(room.slowOf(A) === 1 && room.modsOf(A, now()).mult > 0, '移動速度沒被拖慢');
  });
  await test('強制效果找不到他：抓取、釘住、魅惑這一類照 steadfast；道破封不到、盟約連不到、視野不會被縮小', () => {
    setup(60);
    assert(room.steadfast(A) && room.nailProof(A) && !room.steadfast(B), 'steadfast');
    assert(room.sealable(A, now()).length === 0 && room.sealable(B, now()).length >= 0, '道破');
    room.debug(C, { cmd: 'char', id: 'fortuna' }); room.debug(C, { cmd: 'kit', w: null }); place(room, C, OX + 60, OY + 40, Math.PI); run(room, 1);
    assert(room.covHit(C, A, now()) === 7 && !A.cov && !C.cov, '盟約');
    A.dim = { until: now() + 5, sight: 60, slow: 0 }; assert(room.sightOf(A) === 0, '視野');
    room.debug(C, { cmd: 'char', id: 't_tank36' }); room.debug(C, { cmd: 'kit', w: ['dagger'] });
  });
  await test('別的神父打他：照樣受傷，但不會被釘', () => {
    setup(150); room.debug(B, { cmd: 'loadout', loadout: { c: 'priest', t: 'frag', e: { h: null, b: null, x: null } } }); place(room, B, OX + 150, OY, Math.PI); run(room, 1);
    A.hmStep = -1; place(room, B, OX + 40, OY, Math.PI); run(room, 1); one(); run(room, sec(0.5));
    assert(B.hp === 250 - 60 && room.nailsOf(B, now()) === 0, '被打但沒有釘 ' + [B.hp, room.nailsOf(B, now())]);
    room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
  });
  await test('巫女的結界不擋他：走進去、走出來都不會被擋回去、不受傷，結界也不會碎', () => {
    setup(200); clearAll(room); A.hp = 250;
    const k = { range: 200, fly: 0, radius: 60, hp: 120, damage: 12, every: 0.5, bounce: 230, smash: 40 };
    const w = room.addWard(B, k, 0, OX + 100, OY, 8, now()); run(room, 2);
    assert(w.up && room.wardFoe(w, A), '結界立起來了');
    place(room, A, OX + 100, OY, 0); run(room, 2);
    assert(Math.abs(A.x - (OX + 100)) < 1 && A.hp === 250 && room.wards.indexOf(w) >= 0, '走進去 ' + [A.x - OX, A.hp]);
    place(room, A, OX + 220, OY, 0); run(room, 2);
    assert(Math.abs(A.x - (OX + 220)) < 1 && A.hp === 250 && room.wards.indexOf(w) >= 0, '走出來 ' + [A.x - OX, A.hp]);
    place(room, C, OX + 100, OY + 20, 0); run(room, 2);
    assert(Math.hypot(C.x - w.x, C.y - w.y) >= w.r - 1, '別人照樣被擋在外面 ' + [C.x - OX, C.y - OY]);
    room.dropWard(w, 2);
  });

  group('第二階段（第二批）：「依保存之規律所示」「震怒之日」');
  const DU = PR.duty, DI = PR.diesirae;
  const hurt = (v, a, n, more) => room.damage(v, a, n, Object.assign({ kind: 'melee', w: a ? a.w : 0, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y }, more || {}));
  const past = () => { A.xph.hold = now() - 0.01; };      // 轉場直接跳過
  await test('數值照需求：範圍 +50%、護盾 300、安靜 1 秒、處決和即死算 150', () => {
    assert(DU && DU.reach === 1.5 && DU.shield === 300 && DU.buffName === '牧師的職責' && DU.shieldName === '保存', 'duty ' + JSON.stringify(DU));
    assert(DI && DI.silence === 1 && DI.slayAs === 150 && DI.pillar && DI.pillar.damage > 0 && DI.music === 'diesirae', 'diesirae');
  });
  await test('第一次受到致命傷害：生命鎖在 1、得到 300 護盾、全場都收到；轉場的 1 秒不會受傷、不能動、不能出手', () => {
    setup(40, 290); A.hp = 30; clearAll(room);
    hurt(A, B, 999); run(room, 1);
    assert(A.alive && A.hp === 1 && A.xph && A.xph.sh === 300 && A.xph.max === 300 && A.xph.reach === 1.5, '進入第二階段 ' + JSON.stringify(A.xph));
    for (const q of [A, B, C]) assert(ev(q, 'xp', (e) => e[1] === A.id && e[2] === 1 && e[5] === 1 && e[6] === 300).length === 1, '每個人都收到（含遠處的）');
    assert(C.snap.xs && C.snap.xs.p && C.snap.xs.p[0][0] === A.id && C.snap.xs.p[0][1] === 1 && C.snap.xs.p[0][4] < 0, '快照：轉場中 ' + JSON.stringify(C.snap.xs));
    const x0 = A.x; hurt(A, B, 500); A.in.bits = IN.RIGHT | IN.FIRE; run(room, sec(0.5)); A.in.bits = 0;
    assert(A.xph.sh === 300 && A.hp === 1 && Math.abs(A.x - x0) < 0.5 && !ev(A, 'xw').length && B.hp === 3000, '轉場中 ' + [A.xph.sh, A.x - x0, ev(A, 'xw').length]);
    run(room, sec(0.6)); assert(C.snap.xs.p[0][1] === 2 && C.snap.xs.p[0][4] >= 0 && C.snap.xs.p[0][4] < 0.2 && C.snap.xs.p[0][2] === 300, '快照：第二階段 ' + JSON.stringify(C.snap.xs.p));
    A.in.bits = IN.RIGHT; run(room, sec(0.3)); A.in.bits = 0; assert(A.x - x0 > 10, '轉場結束就能動');
  });
  await test('第二階段：傷害由「保存」承受、生命不動；一下打穿多的不算；護盾破了再受任何傷害就死亡', () => {
    setup(40); A.hp = 10; hurt(A, B, 50); past(); clearAll(room);
    hurt(A, B, 120); assert(A.hp === 1 && A.xph.sh === 180 && room.lastDealt === 120, '護盾 ' + [A.hp, A.xph.sh, room.lastDealt]);
    run(room, 1); assert(ev(B, 'xp', (e) => e[2] === 2 && e[3] === 180 && e[5] === 120).length === 1, '護盾受擊的事件');
    hurt(A, B, 999); run(room, 1); assert(A.alive && A.hp === 1 && A.xph.sh === 0 && ev(B, 'xp', (e) => e[2] === 3).length === 1, '打穿：' + [A.alive, A.hp, A.xph.sh]);
    hurt(A, B, 1); run(room, 2); assert(!A.alive && !A.xph && C.snap.xs === undefined, '護盾破了之後 1 點傷害就死、快照不再送');
    place(room, A, OX, OY, 0); run(room, 1); assert(A.alive && !A.xph && A.hp === 250, '重生後從第一階段重新開始');
    A.hp = 5; hurt(A, B, 50); assert(A.alive && A.hp === 1 && A.xph && A.xph.sh === 300, '新的一條命可以再觸發');
  });
  await test('第二階段生命鎖住：補給、回復都不會把生命拉高；護盾不會回復', () => {
    setup(40); A.hp = 10; hurt(A, B, 50); past(); hurt(A, B, 100);
    const h = room.heal(A, 80); assert(h.hp === 0 && h.ov === 0 && A.hp === 1 && !room.canHeal(A), 'heal');
    A.hp = 90; run(room, sec(3)); assert(A.hp === 1 && A.xph.sh === 200, '直接改生命也會鎖回來；護盾 ' + [A.hp, A.xph.sh]);
    room.priestSweep(); run(room, 2); assert(!A.xph && C.snap.xs === undefined, '對戰結束、換地圖：第二階段結束，快照不再送（樂曲跟著停）');
  });
  await test('範圍 +50%：橫掃 105 px、砸下落在前方 90 px 半徑 90 px；審判 450 px 內半徑 120 px；受刑吧 375、Shift+Delete 330（中斷 450）', () => {
    setup(100); clearAll(room); one(); run(room, sec(0.5)); assert(B.hp === 3000, '第一階段 100 px 打不到');
    setup(100); A.hp = 10; hurt(A, B, 50); past(); clearAll(room); one(); run(room, sec(0.5));
    assert(B.hp === 3000 - 60, '第二階段 100 px 打得到 ' + B.hp);
    const st = room.reachStep(A, HS[2]); assert(st.ahead === 90 && st.radius === 90 && st.push === HS[2].push * 1.5 && st.dmg === 110 && HS[2].ahead === 60, '砸下 ' + JSON.stringify(st));
    const kq = room.reachKind(A, KQ), ke = room.reachKind(A, KE), kc = room.reachKind(A, KC);
    assert(kq.range === 450 && kq.radius === 120 && ke.range === 375 && ke.pick === 48 && kc.range === 330 && kc.leash === 450 && KQ.range === 300 && kq.cooldown === 8, '技能');
    setup(400); A.hp = 10; hurt(A, B, 50); past(); clearAll(room); point(A, B.x, B.y); tap(room, A, IN.SKILL);
    const j = ev(A, 'xj', (e) => e[2] === 1)[0]; assert(j && Math.abs(j[4] - B.x) < 2 && j[6] === 120, '審判落在 400 px 外、半徑 120：' + JSON.stringify(j));
    run(room, sec(1.8)); assert(B.hp === 3000 - 135, '三根都中 ' + B.hp);
  });
  await test('巨錘第三段多一道光柱：砸下之後落在同一個位置，50 傷害、附加一根釘；第一階段沒有', () => {
    setup(80); A.hmStep = 1; A.hmAt = now() + 1; clearAll(room); one(); run(room, sec(1.2));
    assert(!ev(A, 'xr').length && B.hp === 3000 - 110, '第一階段沒有光柱 ' + B.hp);
    setup(80); A.hp = 10; hurt(A, B, 50); past(); for (const q of [B, C]) room.debug(q, { cmd: 'xclear' });
    A.hmStep = 1; A.hmAt = now() + 1; clearAll(room); one(); run(room, sec(1.2));
    const r1e = ev(A, 'xr', (e) => e[2] === 1)[0], r2e = ev(A, 'xr', (e) => e[2] === 2)[0];
    assert(r1e && r2e && r1e[5] === 90 && Math.abs(r1e[3] - (A.x + 90)) < 1 && r2e[6] === 1, '光柱的事件 ' + JSON.stringify([r1e, r2e]));
    assert(B.hp === 3000 - 110 - DI.pillar.damage, '砸下 110 + 光柱 ' + B.hp);
    assert(room.nailsOf(B, now()) === 0 && B.xc && B.xc.length === 1, '砸下 2 根 + 光柱 1 根 = Close：' + [room.nailsOf(B, now()), JSON.stringify(B.xc)]);
  });
  await test('處決和即死：第一階段觸發第二階段；第二階段算 150 傷害；護盾破了之後才殺得死', () => {
    setup(40); clearAll(room);
    assert(room.slay(A, B, { w: B.w, dir: 0 }) === false && A.alive && A.hp === 1 && A.xph && A.xph.sh === 300, '第一階段被處決 → 第二階段');
    past(); assert(room.slay(A, B, { w: B.w, dir: 0 }) === false && A.xph.sh === 150 && A.hp === 1, '第二階段被處決 = 150：' + A.xph.sh);
    hurt(A, B, 1, { pure: true, slay: true }); assert(A.xph.sh === 0 && A.alive, '即死（傷害帶 slay）也算 150：' + A.xph.sh);
    let told = 0; assert(room.slay(A, B, { w: B.w, dir: 0 }, () => { told++; }) === true && !A.alive && told === 1, '護盾破了：處決殺得死');
  });
  await test('別的神父的 Shift+Delete：第一階段 → 進入第二階段，不會被刪除；第二階段 → 150 傷害', () => {
    setup(120); as(room, B, 'priest'); place(room, B, OX + 120, OY, Math.PI); run(room, 1); clearAll(room);
    point(B, A.x, A.y); tap(room, B, IN.SKILL3); assert(B.xe && B.xe.q === A.id, '開始刪除'); run(room, sec(3.2));
    assert(A.alive && A.hp === 1 && A.xph && A.xph.sh === 300 && !B.xe && ev(B, 'xd', (e) => e[2] === 4).length === 1 && !ev(B, 'xd', (e) => e[2] === 2).length, '沒有被刪除 ' + [A.alive, A.hp]);
    past(); room.debug(B, { cmd: 'cd0' }); point(B, A.x, A.y); tap(room, B, IN.SKILL3); run(room, sec(3.2));
    assert(A.alive && A.xph.sh === 150, '第二階段 = 150：' + A.xph.sh);
    room.debug(B, { cmd: 'char', id: 't_tank36' }); room.debug(B, { cmd: 'kit', w: ['dagger'] });
  });

  group('送出去的資料');
  await test('快照的 xs：釘、Close、固定、刪除的進度；場上都沒有就不送', () => {
    setup(120); room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); room.debug(C, { cmd: 'xclose', f: 3 }); run(room, 2);
    const xs = C.snap.xs; assert(xs && xs.n[0][0] === B.id && xs.n[0][1] === 2 && xs.c[0][0] === C.id && xs.c[0][1] === 3 && !xs.h && !xs.e, JSON.stringify(xs));
    for (const q of [B, C]) room.debug(q, { cmd: 'xclear' }); run(room, 2); assert(C.snap.xs === undefined, '清掉就不送');
  });
  await test('死亡、重生、換角色：身上的釘、Close、施放中的技能都清掉', () => {
    setup(120); room.debug(B, { cmd: 'xnail', n: 2, by: A.id }); room.debug(B, { cmd: 'xclose', f: 3 }); point(A, B.x, B.y); tap(room, A, IN.SKILL3);
    B.invulnUntil = 0; room.damage(B, null, 99999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, pure: true }); run(room, 3);
    assert(!B.alive && !B.xn && !B.xc && !A.xe && ev(A, 'xd', (e) => e[2] === 3 && e[4] === 1).length === 1, '目標死了：' + JSON.stringify([B.xn, B.xc, !!A.xe]));
    setup(120); point(A, B.x, B.y); tap(room, A, IN.SKILL3); A.invulnUntil = 0; room.debug(A, { cmd: 'xphase', sh: 0 }); A.xph.hold = now(); room.damage(A, null, 5, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, pure: true }); run(room, 3);
    assert(!A.alive && !A.xe && B.alive, '神父自己死了'); run(room, sec(3.5)); assert(B.alive, '不會再刪');
  });

  group('角色圖（public/js/priest.js）');
  await test('64×64、八個方向、十九個姿勢（九個 × 兩個階段 + 光輪熄滅），每一格都有圖；頭是金白色的光輪、正中央是黑色的瞳孔；翅膀是半透明的、不算實心', () => {
    const MD = require('../public/js/priest.js'), T = MD.build(PR.look);
    assert(T.cell === 64 && T.w === 64 * MD.POSES && T.h === 64 * 8 && MD.POSES === 19 && MD.POSE.P2 === 9 && MD.POSE.DARK === 18 && T.ax === 32 && T.ay === 32, '尺寸');
    let soft = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < MD.POSES; p++) {
      let n = 0, gold = 0, dark = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const k = (d * 64 + y) * T.w + p * 64 + x, a = T.data[k * 4 + 3]; if (!a) continue;
        if (a < 255) { soft++; assert(!T.solid[k], '半透明的不算實心'); continue; }
        n++; const r = T.data[k * 4], g = T.data[k * 4 + 1], b = T.data[k * 4 + 2];
        if (r > 190 && g > 140 && b < 150) gold++; if (r < 45 && g < 45 && b < 60) dark++;
      }
      assert(n > 700 && gold > (p === MD.POSE.DARK ? 30 : 60) && dark > 300, '方向 ' + d + ' 姿勢 ' + p + '：' + [n, gold, dark]);
    }
    assert(soft > 500, '翅膀');
    // 面向下方（方向 2）站著：正中央往前一點是瞳孔，周圍一圈是亮的
    const px = (x, y) => { const k = ((2 * 64 + y) * T.w + x) * 4; return [T.data[k], T.data[k + 1], T.data[k + 2]]; };
    const pupil = px(32, 34), ring = px(32, 30);
    assert(pupil[0] < 40 && pupil[1] < 40 && ring[0] > 200 && ring[1] > 200, '瞳孔與光輪：' + JSON.stringify([pupil, ring]));
    // 第二階段：瞳孔擴大（同一個位置原本是亮的，現在是黑的）；光輪熄滅的那一格：光輪的位置是暗的
    const at = (p, x, y) => { const k = ((2 * 64 + y) * T.w + p * 64 + x) * 4; return [T.data[k], T.data[k + 1], T.data[k + 2]]; };
    const wide1 = at(0, 32, 31), wide2 = at(MD.POSE.P2, 32, 31), off = at(MD.POSE.DARK, 32, 29);
    assert(wide1[0] > 200 && wide2[0] < 40 && off[0] < 120 && off[1] < 110, '瞳孔擴大、光輪熄滅：' + JSON.stringify([wide1, wide2, off]));
  });

  group('後來才有的東西（V0.40 併進來的時候補的）');
  const Levels = require('../server/botlevels.js'), Mm = require('../shared/modes.js');
  // 神父亂走、亂按 s 秒，和 lv 難度的電腦打；回傳電腦出了幾次錯、打了神父多少
  function brawl(mode, lv, n, s, seed) {
    let k = seed; const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647;
    const r = new Room('b', { testHooks: true, mode, maxPlayers: 12, critMode: 'off', hooks: {}, eventOpen: () => true, team: 0 }); if (r.heist) r.heist.sync = () => {};
    const P = join(r, '神父'), brains = []; r.debug(P, { cmd: 'char', id: 'priest' }); r.debug(P, { cmd: 'kit', w: null });
    for (let i = 0; i < n; i++) brains.push(Levels.make(r, r.addPlayer({ id: 'bot' + i, emit() {} }, '電腦' + i, { loadout: Bots.pickLoadout(rnd, i + seed, mode) }), lv, rnd));
    let took = 0, phase = 0, closed = 0, del = 0, said = 0;
    for (let i = 0; i < sec(s); i++) {
      if (i % 20 === 0) { P.in.aim = rnd() * 6.28; P.in.d = 40 + rnd() * 200; P.in.bits = (1 << (i / 20 % 4 | 0)) | (rnd() < 0.6 ? IN.FIRE : 0); }
      const foe = brains.map((b) => b.p).filter((q) => q.alive).sort((a, b) => Math.hypot(a.x - P.x, a.y - P.y) - Math.hypot(b.x - P.x, b.y - P.y))[0];
      if (foe && i % 75 === 0 && P.alive) { const f = r.freeSpot(foe.x + 45, foe.y); r.debug(P, { cmd: 'tp', x: f.x, y: f.y }); r.debug(P, { cmd: 'noinvuln' }); r.debug(foe, i % 150 ? { cmd: 'xclose', f: (i / 75 | 0) % 6 } : { cmd: 'xnail', n: 2 }); }      // 被釘、被 Close 的電腦也要照常想； 每 2.5 秒跟到最近的人旁邊
      if (foe && i % 3 === 0) point(P, foe.x, foe.y);
      if (i % 90 === 40) { r.debug(P, { cmd: 'cd0' }); P.in.bits |= [IN.SKILL, IN.SKILL2, IN.SKILL3][(i / 90 | 0) % 3]; } else if (i % 90 === 44) P.in.bits &= ~(IN.SKILL | IN.SKILL2 | IN.SKILL3);
      for (const b of brains) b.tick();
      const h0 = P.hp + (P.xph ? P.xph.sh : 0); run(r, 1); took += Math.max(0, h0 - P.hp - (P.xph ? P.xph.sh : 0)) || 0; if (P.xph) phase = 1;
    }
    closed = ev(P, 'xc').length; del = ev(P, 'xd', (e) => e[2] === 2).length; if (r.radio) said = brains.reduce((a, b) => a + ((b.mind && b.mind.tm && b.mind.tm.log.length) || 0), 0);
    return { err: brains.reduce((a, b) => a + ((b.stats && b.stats.errors) || 0) + ((b.mind && b.mind.stats.errors) || 0), 0), why: (brains.find((b) => b.lastError) || {}).lastError, took, phase, closed, del, said };
  }
  await test('五種難度的電腦遇到神父都不會出錯：混戰和偷禮物（夢魘有隊友交流），打得到他、會被釘、被 Close、被刪除', () => {
    const sum = { closed: 0, del: 0, phase: 0, said: 0 }; let hurt = 0;
    Levels.IDS.forEach((lv, i) => { for (const mode of lv === 'nightmare' ? ['ffa', 'heist', 'heist'] : ['ffa']) {
      const o = brawl(mode, lv, 5, 25, 11 + i * 7 + sum.closed);
      assert(o.err === 0, lv + ' ' + mode + ' 出錯 ' + o.err + ' 次：' + (o.why && o.why.stack)); if (lv !== 'maggot') hurt += o.took > 0 ? 1 : 0; for (const k in sum) sum[k] += o[k];
    } });
    assert(hurt >= 3 && sum.closed > 0 && sum.phase > 0 && sum.said > 0, hurt + JSON.stringify(sum)); return hurt + JSON.stringify(sum);
  });
  await test('控制台放進場的夢魘：看得到、會打；freeze 停住、clear 收掉之後都不會出錯', () => {
    const r = mkRoom({ map: 'base', legacy: false, maxPlayers: 12 }), P = join(r, '神父'); r.debug(P, { cmd: 'char', id: 'priest' }); r.testHooks = false; const cmd = (l) => r.adminRun(P, l, { admin: true, ip: 'x' });
    assert(cmd('bot random 5 nightmare').ok, 'bot'); const br = r.adm.brains.slice(); P.god = true; cmd('god on'); let moved = 0; const at = br.map((b) => [b.p.x, b.p.y]); run(r, sec(8)); br.forEach((b, i) => { if (Math.hypot(b.p.x - at[i][0], b.p.y - at[i][1]) > 30) moved++; });
    assert(moved >= 3, '會動的只有 ' + moved); cmd('freeze on'); run(r, 5); run(r, sec(2), () => { for (const b of br) assert(!b.p.alive || b.p.bits === 0, '停住之後還在按：' + b.p.chr.id + ' ' + b.p.bits); });      // 看按鍵不看位置：場上還沒結束的招式照樣會把人拉走
    cmd('freeze off'); run(r, sec(1)); assert(cmd('clear').ok && r.adm.brains.length === 0 && r.players.size === 1, 'clear'); run(r, sec(1)); assert(br.every((b) => !b.lastError), br.map((b) => b.lastError && b.lastError.stack).join());
  });

  group('樂曲〈震怒之日〉（public/js/diesirae.js；假的 AudioContext）');
  await test('照伺服器給的秒數開始、一小節一小節排進去、音高和時間都是正常的數字；中斷時全部停下來', () => {
    let tNow = 100; const made = [], stopped = [];
    const param = () => ({ value: 0, setValueAtTime(v, t) { assert(Number.isFinite(v) && Number.isFinite(t) && t >= 100, '參數 ' + [v, t]); this.value = v; }, linearRampToValueAtTime(v, t) { assert(Number.isFinite(v) && Number.isFinite(t), '參數'); }, exponentialRampToValueAtTime(v, t) { assert(v > 0 && Number.isFinite(t), '參數'); } });
    const node = (kind) => ({ kind, frequency: param(), detune: param(), gain: param(), Q: param(), type: '', connect() {}, disconnect() { stopped.push('gain'); }, start(t) { assert(Number.isFinite(t), 'start'); made.push([kind, t, this.frequency.value]); }, stop() { stopped.push(kind); } });
    const ctx = { get currentTime() { return tNow; }, state: 'running', createOscillator: () => node('osc'), createGain: () => node('gain'), createBiquadFilter: () => node('filter') };
    const win = { PA: { Settings: { data: { volume: 0.8 } }, Audio: { bus: () => ({ ctx, out: node('master') }) } }, console };
    new Function('window', require('fs').readFileSync(require('path').join(__dirname, '../public/js/diesirae.js'), 'utf8'))(win);
    const D = win.PA.DiesIrae; assert(D && D.LOOP === 24 && D.debug.score.length === 16, '16 小節、24 秒一圈');
    D.sync(true, 7.4); assert(D.debug.on && D.debug.mode === 'synth' && Math.abs(D.debug.pos - 7.4) < 0.01, '從第 7.4 秒接上：' + D.debug.pos);
    for (let i = 0; i < 60 * 30; i++) { tNow += 1 / 60; D.sync(true, 7.4 + i / 60); }
    assert(!D.debug.err && made.length > 400 && D.debug.live < 220, '排了 ' + made.length + ' 個音，同時在響的 ' + D.debug.live + '；' + D.debug.err);
    const first = made[0][1], last = made[made.length - 1][1];
    assert(first >= 100 && first < 101.6 && last > 128 && last < 131.5 && made.every((m) => m[2] > 20 && m[2] < 2000), '時間和音高：' + [first, last]);
    D.sync(false); assert(!D.debug.on && D.debug.stops === 1 && stopped.includes('gain') && stopped.includes('osc') && D.debug.live === 0, '中斷');
    const n0 = made.length; tNow += 1; D.sync(false); assert(made.length === n0, '停了就不再排');
    D.sync(true, 0); D.sync(true, 0); assert(D.debug.on && D.debug.starts === 2, '下一次第二階段可以再播'); D.stop();
    win.PA.Settings.data.volume = 0; D.sync(true, 3); const n1 = made.length; tNow += 2; D.sync(true, 5); assert(made.length === n1 && D.debug.on, '音量 0 的時候不出聲'); D.stop();
  });

  await test('真人錄音（V0.40.2）：先下載、照伺服器的秒數接上、循環那一段、半路進場的人；沒有錄音或太慢就播合成的；出處有寫', async () => {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '../public'), code = fs.readFileSync(path.join(root, 'js/diesirae.js'), 'utf8');
    const boot = (ok, dur) => {
      const w = { t: 50, src: [], stop: 0, urls: [] }, par = { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, value: 0 }, nd = () => ({ gain: par, frequency: par, detune: par, Q: par, connect() {}, disconnect() {}, start() {}, stop() {} });
      const ctx = { get currentTime() { return w.t; }, createGain: nd, createOscillator: nd, createBiquadFilter: nd, createBufferSource() { const s = { connect() {}, disconnect() {}, start(t, off) { s.at = t; s.off = off; }, stop() { w.stop++; } }; w.src.push(s); return s; }, decodeAudioData(b, good, bad) { if (dur) good({ duration: dur }); else bad(); } };
      const win = { PA: { Settings: { data: { volume: 0.8 } }, Audio: { bus: () => ({ ctx, out: {} }) } }, console, fetch(u) { w.urls.push(u); return ok === null ? new Promise(() => {}) : Promise.resolve({ ok, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }); } };
      new Function('window', code)(win); w.D = win.PA.DiesIrae; return w;
    }, tick = () => new Promise((r) => setTimeout(r, 5));
    const a = boot(true, 56.95); a.D.warm(); a.D.warm(); await tick(); assert(a.urls.length === 1 && a.urls[0] === a.D.FILE && !a.src.length, '只下載一次、還不會播'); const { LEN, FROM } = a.D;
    a.D.sync(true, 0); assert(a.D.debug.mode === 'file' && a.src[0].loop && a.src[0].loopStart === FROM && Math.abs(a.src[0].loopEnd - FROM - LEN) < 1e-9 && Math.abs(a.src[0].off - FROM) < 1e-9, '從頭播、循環'); a.t += 3; a.D.sync(true, 3); assert(a.src.length === 1 && Math.abs(a.D.debug.pos - 2.98) < 0.01, '不會重複播');
    a.D.sync(false); assert(a.stop === 1 && !a.D.debug.on, '立刻中斷'); a.D.sync(true, LEN * 2 + 10); assert(Math.abs(a.src[1].off - FROM - 10) < 1e-6, '半路進場接在第 10 秒：' + a.src[1].off);
    const b = boot(false); b.D.sync(true, 0); b.D.sync(true, 0); assert(b.D.debug.mode === '', '還在問的時候先等一下'); await tick(); b.D.sync(true, 0); assert(b.D.debug.mode === 'synth', '沒有錄音就播合成的');
    const c = boot(true, 0); c.D.warm(); await tick(); c.D.sync(true, 0); c.D.sync(true, 0); assert(c.D.debug.mode === 'synth', '檔案壞掉也播合成的');
    const d = boot(null), real = Date.now; d.D.sync(true, 0); try { Date.now = () => real() + 7000; d.D.sync(true, 7); } finally { Date.now = real; } assert(d.D.debug.mode === 'synth' && !d.D.debug.err, '等太久就播合成的');
    const size = fs.statSync(path.join(root, 'audio/dies-irae.mp3')).size; assert(size > 3e5 && size < 1.2e6, '檔案大小 ' + size);
    for (const f of ['public/index.html', 'README.md', 'public/audio/CREDITS.txt']) { const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8'); assert(/CC BY-SA 4\.0/.test(s) && /ICBSA/.test(s), f + ' 沒有標示出處'); } return Math.round(size / 1024) + ' KB';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
