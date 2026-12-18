'use strict';
/*
 * PIXEL ARENA V0.4 - 角色系統的測試
 *
 * 和 test/v03-skills.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 *
 * 正式的角色清單（shared/characters.js）目前只有「預設角色」（沒有專屬技能）。
 * 為了測「只要加一筆資料就能新增角色」，這裡用同一個入口 CHARACTERS.define() 臨時加四個測試角色，
 * 四種技能（衝刺、回復、強化、範圍）各一個；它們只存在這個測試行程裡，不會出現在遊戲。
 *
 *   執行： npm run test:characters
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MAPm = require('../shared/maps.js');
const { Room } = require('../server/room.js');
const { WEAPONS, SKILLS, Loadout, moveMods } = W;
const WI = {}; WEAPONS.forEach((w, i) => { WI[w.id] = i; });
const TICK = CFG.TICK_RATE, V = IN.CSKILL, Q = IN.SKILL, C3 = IN.SKILL3;
const CHAR_W = W.weaponConfig.charSkillW;

// ---------------------------------------------------------------- 測試角色（跟寫在 shared/characters.js 清單裡的格式完全一樣）
const T = {
  dash: { id: 't_dash', name: '測試衝刺', stats: { hp: 80, speed: 96, stamina: 150, staminaRegen: 36, staminaDrain: 18 }, look: { head: 'cap', accent: '#3fd2c8', build: 0.9 },
    skill: { kind: 'dash', name: '滑步', cooldown: 5, distance: 100, speed: 500, damage: 25, knockback: 200, stun: 0.2 } },
  heal: { id: 't_heal', name: '測試回復', stats: { hp: 140, speed: 72 }, look: { head: 'helmet', build: 1.15 },
    skill: { kind: 'heal', name: '包紮', cooldown: 8, amount: 40, over: 2 } },
  buff: { id: 't_buff', name: '測試強化', look: { head: 'hood', skin: '#8c5c3c' },
    skill: { kind: 'buff', name: '腎上腺素', cooldown: 9, duration: 3, moveMult: 1.5, damageTaken: 0.5, damageDealt: 2, color: '#ff5fd2', icon: ['............', '.....pp.....', '....pppp....', '...pppppp...', '..pppppppp..', '.pppppppppp.', '....pppp....', '....pppp....', '....pppp....', '....pppp....', '............', '............'] } },
  blast: { id: 't_blast', name: '測試範圍', skill: { kind: 'blast', name: '震地', cooldown: 7, radius: 50, damage: 30, knockback: 300, stun: 0.4 } },
  pure: { id: 't_pure', name: '測試純位移', skill: { kind: 'dash', name: '閃身', cooldown: 4, distance: 80, damage: 0 } }
};
const listBefore = CH.list.map((c) => c.id);
for (const k of Object.keys(T)) CH.define(T[k]);

// ---------------------------------------------------------------- 小工具（和 v03-skills.js 相同）
function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.ro) p.ro = m.ro; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.ro = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each) each(i);
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; }
function hold(p, w) { p.room.debug(p, { cmd: 'weapon', id: w }); }
function setChar(p, id) { p.room.debug(p, { cmd: 'char', id }); }
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, w) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (w === undefined || e[7] === w));
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function press(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }

(async () => {
  console.log('PIXEL ARENA V0.4 角色系統測試');

  const room = mkRoom();
  const A = join(room, '甲'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 140 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  function duel(d, o) {
    o = o || {};
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY, Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    if (o.bHp) room.debug(B, { cmd: 'hp', hp: o.bHp });
    run(room, 3); clearAll(room);
  }

  // ================================================================== 設定檔
  group('角色設定檔（shared/characters.js）');
  await test('正式清單裡有預設角色：數值和 V0.3 以前一樣、沒有專屬技能', () => {
    const d = CH.get('default');
    assert(listBefore[0] === 'default' && CH.defaultId === 'default', '清單第一個應該是預設角色：' + listBefore);
    assert(d.stats.hp === CFG.MAX_HP && d.stats.speed === CFG.BASE_SPEED && d.stats.stamina === CFG.STAMINA_MAX && d.stats.staminaRegen === CFG.STAMINA_REGEN && d.stats.staminaDrain === CFG.STAMINA_DRAIN,
      '預設角色的數值要和 shared/config.js 一樣：' + JSON.stringify(d.stats));
    assert(d.skill === null, '預設角色不該有專屬技能');
    assert(Object.keys(d.look).every((k) => k === 'build' || k === 'size' ? d.look[k] === 1 : d.look[k] === null), '預設角色的外觀應該全部照玩家編號自動決定：' + JSON.stringify(d.look));
    const m = CH.mods('default');
    assert(m.maxHp === 100 && m.stMax === 100 && m.moveMult === 1 && m.drainMult === 1 && m.regenMult === 1, '預設角色的倍率應該全是 1：' + JSON.stringify(m));
    return '生命 ' + d.stats.hp + '、移速 ' + d.stats.speed + '、體力 ' + d.stats.stamina + '；正式角色 ' + listBefore.length + ' 個';
  });
  await test('加一筆資料就多一個角色：沒寫的欄位自動補預設值，寫錯的會被擋下來', () => {
    const c = CH.get('t_blast');
    assert(c.stats.hp === 100 && c.stats.speed === 80 && c.look.build === 1 && c.skill.kindName === '範圍' && c.skill.color, '沒寫的欄位應該補上預設值：' + JSON.stringify(c));
    assert(CH.get('t_dash').idx === listBefore.length && CH.at(CH.get('t_heal').idx).id === 't_heal', '角色編號應該照清單順序');
    assert(CH.get('t_pure').skill.speed === CH.kinds.dash.speed, '技能沒寫的數字用那一種的預設值');
    let e1 = null, e2 = null, e3 = null;
    try { CH.define({ id: 't_dash', name: '重複' }); } catch (e) { e1 = e; }
    try { CH.define({ id: 't_x', skill: { kind: 'teleport' } }); } catch (e) { e2 = e; }
    try { CH.define({ id: 'Bad Id!' }); } catch (e) { e3 = e; }
    assert(e1 && e2 && e3 && !CH.has('t_x'), '重複的 id、不認得的技能種類、不合法的 id 都要丟錯誤');
    assert(CH.get('沒有這個角色').id === 'default' && CH.get(undefined).id === 'default', '找不到的角色一律回預設角色');
    return '測試角色 ' + Object.keys(T).length + ' 個；三種寫錯的資料都被擋下';
  });
  await test('角色存在配置裡：舊配置自動套用預設角色，不存在的角色也改成預設', () => {
    const old = Loadout.normalize({ p: 'rifle', s: 'katana', k: ['barrage', 'pound', 'rush'], t: 'frag', e: { h: 'helmet', b: null, x: null } });
    assert(old.c === 'default', '沒有角色欄的舊配置應該套用預設角色：' + JSON.stringify(old));
    assert(Loadout.normalize({ c: 'nope' }).c === 'default' && Loadout.normalize({ c: 5 }).c === 'default' && Loadout.normalize(null).c === 'default', '不存在或不合法的角色要改成預設');
    const n = Loadout.normalize({ p: 'smg', s: 'fists', c: 't_heal' });
    assert(n.c === 't_heal' && Loadout.valid(n), '選了存在的角色要原樣保留');
    assert(W.LOADOUT.defaults.c === 'default' && W.LOADOUT.examples.every((x) => x.loadout.c === 'default'), '預設配置和三組範例都要帶角色欄');
    const m = Loadout.equipMods({ c: 't_dash', e: { h: null, b: 'heavy_vest', x: 'mobility' } });
    near(m.moveMult, 96 / 80 * 0.92, 0.001, '移動倍率 = 角色 × 裝備');
    near(m.drainMult, 0.5 * 0.7, 0.001, '體力消耗倍率 = 角色 × 裝備'); near(m.regenMult, 1.5 * 1.25, 0.001, '體力回復倍率 = 角色 × 裝備');
    assert(m.maxHp === 80 && m.stMax === 150, '生命與體力上限看角色：' + JSON.stringify(m));
    return '舊配置 → 預設角色；倍率 = 角色 × 裝備';
  });

  // ================================================================== 數值
  group('角色數值：生命、移速、體力');
  await test('預設角色：行為和 V0.3 完全一樣（100 生命、每秒 80 px、V 沒有作用、沒有冷卻欄位）', () => {
    setChar(A, 'default'); duel(200);
    assert(A.maxHp === 100 && A.hp === 100 && A.snap.me.cc === -1, '預設角色：生命 100、cc 應為 -1：' + JSON.stringify([A.maxHp, A.hp, A.snap.me.cc]));
    hold(A, 'pistol'); run(room, 2);
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, CFG.BASE_SPEED, 1.5, '1 秒走的距離');
    clearAll(room); press(room, A, V, 3); run(room, sec(0.5));
    assert(ev(A, 'cs').length === 0 && !A.dash && !A.buff, '預設角色按 V 不該有任何反應');
    return '走 1 秒 ' + (A.x - x0).toFixed(1) + ' px；按 V 沒有事件';
  });
  await test('生命上限看角色：重生、補給、急救包都以它為上限', () => {
    setChar(A, 't_heal'); place(room, A, LX, LY, 0); run(room, 2);
    assert(A.maxHp === 140 && A.hp === 140, '換成 140 生命的角色後 reset 應該回滿 140：' + A.hp);
    room.debug(A, { cmd: 'hp', hp: 120 }); room.debug(A, { cmd: 'item', kind: 'med', x: LX + 4, y: LY }); run(room, 3);
    assert(A.hp === 140, '急救包應該補到 140 為止（120 + 40 封頂）：' + A.hp);
    room.debug(A, { cmd: 'item', kind: 'med', x: LX + 4, y: LY }); run(room, 3);
    assert(room.items.size > 0 && ev(A, 'got').length === 1, '滿血不該再撿急救包');
    setChar(A, 't_dash'); place(room, A, LX, LY, 0); run(room, 2);
    assert(A.maxHp === 80 && A.hp === 80, '80 生命的角色：' + A.hp);
    room.debug(A, { cmd: 'hp', hp: 0.5 }); A.hp = 1; room.kill(A, null, { w: 5, dir: 0 }); run(room, sec(CFG.RESPAWN_TIME + 0.3));
    assert(A.alive && A.hp === 80 && A.st === 150, '重生後生命、體力應該回到角色的上限：' + JSON.stringify([A.alive, A.hp, A.st]));
    for (const it of Array.from(room.items.values())) if (!it.pt) room.items.delete(it.id);
    return '140 生命的角色補到 140；80 生命的角色重生 80 生命、150 體力';
  });
  await test('移動速度和體力看角色，伺服器和瀏覽器的預測用同一組倍率', () => {
    setChar(A, 't_dash'); duel(250); hold(A, 'pistol'); run(room, 2);
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, 96, 1.5, '速度 96 的角色 1 秒走的距離');
    // 瀏覽器端的預測：用同一份 equipMods + stepPlayer 自己算一次，位置要一樣
    place(room, A, LX, LY, 0); hold(A, 'pistol'); run(room, 2);
    const pred = { x: A.x, y: A.y, st: A.st, ex: 0 }, eq = Loadout.equipMods({ c: 't_dash' });
    A.in.bits = IN.RIGHT | IN.SPRINT;
    run(room, sec(1.5), () => {
      const m = moveMods(WI.pistol, { blocking: false, steady: false, swinging: false, act: 0, stunned: false, frozen: false, flinch: 0, eqMove: eq.moveMult });
      room.map.stepPlayer(pred, IN.RIGHT | IN.SPRINT, m.mult, m.canSprint, eq);
    });
    A.in.bits = 0;
    near(pred.x, A.x, 0.01, '預測位置'); near(pred.st, A.st, 0.01, '預測體力');
    near(A.st, 150 - CFG.STAMINA_DRAIN * 0.5 * 1.5, 1, '衝刺 1.5 秒後的體力（消耗是預設的一半）');
    run(room, sec(6));
    near(A.st, 150, 0.01, '體力回復到角色的上限 150');
    setChar(A, 't_heal'); place(room, A, LX, LY, 0); hold(A, 'pistol'); run(room, 2);
    const x1 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x1, 72, 1.5, '速度 72 的角色 1 秒走的距離');
    return '速度 96 → 1 秒 96 px、速度 72 → 72 px；體力上限 150、消耗減半；預測位置完全一致';
  });

  // ================================================================== 專屬技能
  group('角色專屬技能（V）：四種效果');
  await test('衝刺：朝瞄準方向衝出去，撞到人造成傷害；冷卻由伺服器計時，一直按不會重複發動', () => {
    setChar(A, 't_dash'); duel(60, { bHp: 100 }); hold(A, 'pistol'); run(room, 2); clearAll(room);
    near(A.snap.me.cc, 0, 0.01, '一開始沒有冷卻');
    A.in.bits = V; run(room, sec(0.6));
    const start = ev(B, 'cs', (e) => e[1] === A.id && e[2] === 1), hits = hitsOn(A, B.id, CHAR_W);
    assert(start.length === 1, '別人要看得到發動事件，而且只有一次：' + JSON.stringify(ev(B, 'cs')));
    assert(hits.length === 1 && hits[0][3] === 25, '撞到乙應該 25 傷害一次：' + JSON.stringify(hits.map((e) => e[3])));
    assert(ev(A, 'cs', (e) => e[2] === 2 && e[3] === 1).length === 1, '結束事件要記錄撞到 1 人');
    near(A.snap.me.cc, 5 - 0.6, 0.15, '冷卻剩餘');
    run(room, sec(3));
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 1, '冷卻中一直按著不該再發動');
    run(room, sec(1.6));
    // 冷卻到了、按鍵還按著：不會自己發動（要重新按一下）
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 1, '按鍵一直按著沒放開，冷卻好了也不該自己發動');
    A.in.bits = 0; run(room, 2);                       // 放開
    press(room, A, V, 2); run(room, sec(0.5));
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 2, '冷卻好了再按一次要能發動');
    // 純位移的衝刺：穿過去不傷人
    setChar(A, 't_pure'); duel(40, { bHp: 100 }); hold(A, 'pistol'); run(room, 2); clearAll(room);
    const x0 = A.x; press(room, A, V, 2); run(room, sec(0.6));
    assert(hitsOn(A, B.id).length === 0 && B.hp === 100, '傷害 0 的衝刺不該傷到人');
    assert(A.x - x0 > 20, '純位移衝刺應該有移動：' + (A.x - x0).toFixed(1));
    return '衝刺撞到人 25 傷害、冷卻 5 秒；按著不放不會連發；傷害 0 的衝刺不傷人';
  });
  await test('回復：2 秒內回 40 生命，不超過角色的生命上限；滿血按了不發動也不進冷卻', () => {
    setChar(A, 't_heal'); duel(250); clearAll(room);
    press(room, A, V, 2); run(room, sec(0.3));
    assert(ev(A, 'cs', (e) => e[2] === 0).length === 1 && ev(B, 'cs').length === 0 && A.snap.me.cc === 0, '滿血：只通知自己「沒發動」，不進冷卻：' + JSON.stringify([ev(A, 'cs'), A.snap.me.cc]));
    room.debug(A, { cmd: 'hp', hp: 60 }); clearAll(room);
    press(room, A, V, 2); run(room, sec(1) - 2);
    assert(A.hp > 75 && A.hp < 85 && A.snap.me.cf > 0.8, '回到一半（1 秒）應該約 +20：' + A.hp + '，剩 ' + A.snap.me.cf + ' 秒');
    run(room, sec(1.3));
    assert(A.hp === 100 && !A.regen, '2 秒後剛好 +40：' + A.hp);
    room.debug(A, { cmd: 'cd0' }); room.debug(A, { cmd: 'hp', hp: 125 }); press(room, A, V, 2); run(room, sec(2.3));
    assert(A.hp === 140, '快滿血時只回到上限 140：' + A.hp);
    return '60 → 100（2 秒）；125 → 140 封頂；滿血不發動';
  });
  await test('強化：移動變快、受到的傷害減半、造成的傷害加倍，時間到就結束；別人看得到強化中的狀態', () => {
    setChar(A, 't_buff'); duel(60, { bHp: 100 }); hold(A, 'pistol'); hold(B, 'pistol'); run(room, sec(0.5)); clearAll(room);
    press(room, A, V, 2);
    assert(rowOf(B, A.id)[6] & FL.BUFF, '別人的快照裡要有強化旗標');
    // 甲打乙：手槍 20 → 40
    A.in.bits = IN.FIRE; run(room, 3); A.in.bits = 0; run(room, sec(0.4));
    const out = hitsOn(A, B.id, WI.pistol);
    assert(out.length === 1 && out[0][3] === 40, '強化中手槍應該 40：' + JSON.stringify(out.map((e) => e[3])));
    // 乙打甲：20 → 10
    B.in.bits = IN.FIRE; run(room, 3); B.in.bits = 0; run(room, sec(0.4));
    const inn = hitsOn(A, A.id, WI.pistol);
    assert(inn.length === 1 && inn[0][3] === 10, '強化中被手槍打應該只吃 10：' + JSON.stringify(inn.map((e) => e[3])));
    // 移動 ×1.5（伺服器和預測用同一個倍率）
    place(room, A, LX, LY, 0); hold(A, 'pistol'); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    press(room, A, V, 2);
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, 120, 2, '強化中 1 秒走的距離');
    run(room, sec(2.2));
    assert(!A.buff && !(rowOf(B, A.id)[6] & FL.BUFF) && ev(A, 'cs', (e) => e[2] === 2).length === 1, '3 秒後強化結束，要有結束事件');
    const x1 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x1, 80, 1.5, '強化結束後回到原本的速度');
    return '手槍 20 → 40、挨打 20 → 10、移速 ×1.5；3 秒後結束';
  });
  await test('範圍：以自己為中心，圈內的人都吃傷害，圈外和牆後的不會；用角色技能擊殺記在「角色技能」', () => {
    setChar(A, 't_blast'); duel(40, { cx: LX + 100, cy: LY, bHp: 100 }); hold(A, 'pistol'); run(room, 2); clearAll(room);
    press(room, A, V, 2); run(room, 4);
    const st = ev(C, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(st && st[3] === 1, '發動事件要記錄打中 1 人：' + JSON.stringify(st));
    assert(hitsOn(A, B.id, CHAR_W).length === 1 && hitsOn(A, B.id, CHAR_W)[0][3] === 30 && hitsOn(A, C.id).length === 0, '40 px 的乙吃 30、100 px 的丙不受傷');
    assert(B.stunUntil > room.time, '被震到的人要暈一下');
    // 擊殺：武器代號是角色技能
    duel(30, { bHp: 20 }); room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'noinvuln' }); hold(A, 'pistol'); run(room, 2); clearAll(room);
    const k0 = A.acc.wk.charskill || 0;
    press(room, A, V, 2); run(room, 4);
    const die = ev(C, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CHAR_W && WEAPONS[CHAR_W].name === '角色技能', '擊殺事件的武器應該是角色技能：' + JSON.stringify(die));
    assert((A.acc.wk.charskill || 0) === k0 + 1 && A.acc.wu.charskill >= 1, '統計要記在 charskill：' + JSON.stringify([A.acc.wk, A.acc.wu]));
    run(room, sec(CFG.RESPAWN_TIME + 0.5));
    return '圈內 30 傷害並暈眩、圈外不受傷；擊殺記為「' + WEAPONS[CHAR_W].name + '」';
  });

  // ================================================================== 和武器技能的關係
  group('角色技能和武器技能分開、另外疊加');
  await test('兩邊各算各的冷卻：放了角色技能不影響 Q／E／C，換武器、放武器技能也不影響 V', () => {
    setChar(A, 't_buff'); room.debug(A, { cmd: 'skills', k: ['barrage', 'pound', 'rush'] });
    duel(70, { bHp: 300 }); hold(A, 'fists'); run(room, 2); clearAll(room);
    press(room, A, V, 2);                              // 先開強化
    assert(A.buff && A.snap.me.cds.every((c) => c === 0), '放角色技能後三個武器技能都還是好的：' + JSON.stringify(A.snap.me.cds));
    press(room, A, C3, 3); run(room, sec(1));          // 強化中放超速：兩個效果疊在一起
    const hr = hitsOn(A, B.id, SKILLS.rush.w);
    assert(hr.length === 1 && hr[0][3] === 120, '強化（×2）疊在超速（60）上應該 120：' + JSON.stringify(hr.map((e) => e[3])));
    const cc = A.ccd, cdRush = A.cd.rush;
    assert(cc > room.time && cdRush > room.time && Math.abs((cc - room.time) - (cdRush - room.time)) > 0.5, '兩個冷卻各自計時');
    hold(A, 'sniper'); run(room, sec(0.5)); hold(A, 'fists'); run(room, 2);
    assert(A.ccd === cc && A.cd.rush === cdRush, '換武器再換回來，兩邊的冷卻都沒有被動到');
    assert(A.snap.me.ks.join() === 'barrage,pound,rush' && A.snap.me.cc > 0, '快照同時帶著武器技能列和角色技能冷卻');
    // 蓄力中不能放角色技能（按鍵留在緩衝裡也不會在蓄完之後自己放出去）
    setChar(A, 't_blast'); room.debug(A, { cmd: 'skills', k: ['execute', 'dragon', 'rush'] }); duel(40, { bHp: 300 }); hold(A, 'fists'); run(room, 2); clearAll(room);
    A.in.bits = Q; run(room, sec(1)); A.in.bits = Q | V; run(room, 3); A.in.bits = Q; run(room, sec(0.5));
    assert(ev(A, 'cs').length === 0 && A.sk === 1, '蓄力中按 V 不該發動');
    A.in.bits = Q | IN.ALT; run(room, 2); A.in.bits = 0; run(room, sec(0.3));
    assert(ev(A, 'cs').length === 0, '取消蓄力之後，之前按的 V 不該補發');
    return '強化 ×2 疊在超速上 = 120；兩邊冷卻互不影響；蓄力中不能放';
  });
  await test('不能用技能的模式（武器輪替）角色技能也不能用；下一回合冷卻歸零', () => {
    const r2 = mkRoom({ legacy: false, mode: 'rotation' });
    const P = join(r2, '輪'), Q2 = join(r2, '替');
    r2.debug(P, { cmd: 'char', id: 't_blast' }); r2.debug(Q2, { cmd: 'tp', x: P.x + 30, y: P.y }); run(r2, 3);
    assert(P.chr.id === 't_blast' && P.snap.me.cc === -1, '這個模式快照裡不該有角色技能冷卻：' + P.snap.me.cc);
    press(r2, P, V, 3); run(r2, sec(0.5));
    assert(ev(P, 'cs').length === 0, '不能用技能的模式按 V 不該發動');
    // 一般模式：下一回合冷卻歸零
    const r3 = mkRoom({ legacy: false, mode: 'ffa' });
    const X = join(r3, '回', { loadout: Loadout.normalize({ c: 't_blast' }) }), Y = join(r3, '合', { loadout: Loadout.normalize(null) });
    run(r3, 3);
    assert(X.chr.id === 't_blast' && r3.info(X).ch === 't_blast' && r3.info(Y).ch === 'default', '加入資訊要帶角色');
    const ro = X.ro || r3.roster(), rx = ro.find((r) => r[0] === X.id), ry = ro.find((r) => r[0] === Y.id);
    assert(rx[6] === CH.get('t_blast').idx && ry[6] === 0, '名單要帶每個人的角色編號（別人才畫得出他的外觀）：' + JSON.stringify(ro));
    press(r3, X, V, 3); run(r3, 3);
    assert(X.ccd > r3.time, '放完應該在冷卻');
    r3.debug(X, { cmd: 'match', inter: 0.2, time: 0.1 }); run(r3, sec(1));
    assert(r3.match.round >= 2 && X.ccd === 0, '下一回合角色技能冷卻要歸零：第 ' + r3.match.round + ' 回合，ccd ' + X.ccd);
    return '武器輪替模式不能用；加入資訊與名單帶角色；新回合冷卻歸零';
  });
  await test('輸入驗證：V 鍵的位元（2048）合法，超出範圍的位元照樣拒收', () => {
    assert(CFG.IN.CSKILL === 2048 && CFG.IN.FLY === 4096 && CFG.IN_MAX === 8191, '輸入位元設定：' + JSON.stringify([CFG.IN.CSKILL, CFG.IN.FLY, CFG.IN_MAX]));
    assert(room.onInput(A, [++A.in.seq, CFG.IN_MAX, 0, 0]) === true, '全部按鍵一起按應該合法');
    assert(room.onInput(A, [++A.in.seq, CFG.IN_MAX + 1, 0, 0]) === false, '超出範圍的位元要拒收');
    run(room, 2);
    return 'IN.CSKILL = 2048，IN.FLY = 4096（V0.5.4 的飛行），IN_MAX = 8191';
  });
  await test('所有地圖、所有測試角色：重生後的生命與體力都等於角色的上限', () => {
    let n = 0;
    for (const mid of MAPm.order) {
      const r = mkRoom({ map: mid });
      for (const k of Object.keys(T)) {
        const p = join(r, k);
        r.debug(p, { cmd: 'char', id: T[k].id }); r.debug(p, { cmd: 'reset' });
        const c = CH.get(T[k].id);
        assert(p.maxHp === c.stats.hp && p.hp === c.stats.hp && p.st === c.stats.stamina, mid + ' / ' + k + '：' + JSON.stringify([p.maxHp, p.hp, p.st]));
        n++;
      }
      run(r, 3);
    }
    return MAPm.order.length + ' 張地圖 × ' + Object.keys(T).length + ' 個角色 = ' + n + ' 次';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
