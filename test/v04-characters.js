'use strict';
/*
 * PIXEL ARENA V0.4 / V0.7 - 角色系統的測試
 *
 * 和 test/v03-skills.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 *
 * V0.7 起以角色為主：武器、數值、被動和主動技能都跟著角色，主動技能放在 Q / E / C（數量看角色）。
 * 為了測「只要加一筆資料就能新增角色」，這裡用同一個入口 CHARACTERS.define() 臨時加幾個測試角色：
 * 四種技能（衝刺、回復、強化、範圍）各一個、三格都有技能的、以及把保留下來的武器技能放進格子的；
 * 它們只存在這個測試行程裡，不會出現在遊戲。
 *
 *   執行： npm run test:characters
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MAPm = require('../shared/maps.js');
const MODES = require('../shared/modes.js');
const { Room } = require('../server/room.js');
const { WEAPONS, SKILLS, Loadout, moveMods } = W;
const WI = {}; WEAPONS.forEach((w, i) => { WI[w.id] = i; });
const TICK = CFG.TICK_RATE, Q = IN.SKILL, E2 = IN.SKILL2, C3 = IN.SKILL3;
const CHAR_WS = W.weaponConfig.charSkillWs, CHAR_W = CHAR_WS[0];

// ---------------------------------------------------------------- 測試角色（跟寫在 shared/characters.js 清單裡的格式完全一樣）
const T = {
  dash: { id: 't_dash', name: '測試衝刺', stats: { hp: 80, speed: 96, stamina: 150, staminaRegen: 36, staminaDrain: 18 }, look: { head: 'cap', accent: '#3fd2c8', build: 0.9 },
    weapons: ['pistol'], skills: [{ kind: 'dash', name: '滑步', cooldown: 5, distance: 100, speed: 500, damage: 25, knockback: 200, stun: 0.2 }] },
  heal: { id: 't_heal', name: '測試回復', stats: { hp: 140, speed: 72 }, look: { head: 'helmet', build: 1.15 },
    weapons: ['pistol'], skills: [{ kind: 'heal', name: '包紮', cooldown: 8, amount: 40, over: 2 }] },
  buff: { id: 't_buff', name: '測試強化', look: { head: 'hood', skin: '#8c5c3c' }, weapons: ['pistol'],
    skills: [{ kind: 'buff', name: '腎上腺素', cooldown: 9, duration: 3, moveMult: 1.5, damageTaken: 0.5, damageDealt: 2, color: '#ff5fd2', icon: ['............', '.....pp.....', '....pppp....', '...pppppp...', '..pppppppp..', '.pppppppppp.', '....pppp....', '....pppp....', '....pppp....', '....pppp....', '............', '............'] }] },
  blast: { id: 't_blast', name: '測試範圍', weapons: ['pistol'], skills: [{ kind: 'blast', name: '震地', cooldown: 7, radius: 50, damage: 30, knockback: 300, stun: 0.4 }] },
  pure: { id: 't_pure', name: '測試純位移', weapons: ['pistol'], skills: [{ kind: 'dash', name: '閃身', cooldown: 4, distance: 80, damage: 0 }] },
  // 三格都有角色技能：Q 衝刺、E 範圍、C 強化
  multi: { id: 't_multi', name: '測試三格', weapons: ['pistol', 'katana'],
    skills: [{ kind: 'dash', name: '閃身', cooldown: 4, distance: 80, damage: 0 }, { kind: 'blast', name: '震地', cooldown: 7, radius: 50, damage: 30, knockback: 300, stun: 0.4 }, { kind: 'buff', name: '狂熱', cooldown: 9, duration: 3, moveMult: 1, damageTaken: 1, damageDealt: 1.5 }] },
  // 把保留下來的武器技能放進格子：Q 是角色自己的強化，E 超速、C 全員——處刑！（原本是拳頭的技能）
  kit: { id: 't_kit', name: '測試沿用', weapons: ['pistol', 'fists'],
    skills: [{ kind: 'buff', name: '腎上腺素', cooldown: 9, duration: 3, moveMult: 1, damageTaken: 1, damageDealt: 2 }, 'rush', 'execute'] }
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
  console.log('PIXEL ARENA V0.4 / V0.7 角色系統測試');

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
  await test('V0.7：無能力的預設角色退役成「基礎體格」（編號 0 保留、選單看不到），新配置預設用吸血鬼', () => {
    const d = CH.get('default');
    assert(listBefore[0] === 'default' && d.idx === 0 && d.retired === true, '清單第一個仍然是 default（編號不能動），而且標成退役：' + listBefore);
    assert(d.stats.hp === CFG.MAX_HP && d.stats.speed === CFG.BASE_SPEED && d.stats.stamina === CFG.STAMINA_MAX && d.stats.staminaRegen === CFG.STAMINA_REGEN && d.stats.staminaDrain === CFG.STAMINA_DRAIN,
      '基礎體格的數值要和 shared/config.js 一樣：' + JSON.stringify(d.stats));
    assert(d.skills.every((k) => k === null) && d.weapons.length === 0, '基礎體格沒有武器、沒有主動技能');
    assert(!CH.allowed('default') && CH.visible().every((c) => c.id !== 'default'), '退役的角色不能選、不出現在選單');
    assert(CH.defaultId === 'vampire' && CH.allowed(CH.defaultId) && W.LOADOUT.defaults.c === 'vampire', '預設角色應該是吸血鬼：' + CH.defaultId);
    const m = CH.mods('default');
    assert(m.maxHp === 100 && m.stMax === 100 && m.moveMult === 1 && m.drainMult === 1 && m.regenMult === 1, '基礎體格的倍率應該全是 1：' + JSON.stringify(m));
    return '基礎體格：生命 ' + d.stats.hp + '、移速 ' + d.stats.speed + '；清單 ' + listBefore.length + ' 個（含退役與測試用），預設 ' + CH.defaultId;
  });
  await test('加一筆資料就多一個角色：沒寫的欄位自動補預設值，寫錯的會被擋下來', () => {
    const c = CH.get('t_blast');
    assert(c.stats.hp === 100 && c.stats.speed === 80 && c.look.build === 1 && c.skills[0].kindName === '範圍' && c.skills[0].color && c.skills[0].key === 'Q' && c.skills[1] === null, '沒寫的欄位應該補上預設值：' + JSON.stringify(c));
    assert(CH.get('t_dash').idx === listBefore.length && CH.at(CH.get('t_heal').idx).id === 't_heal', '角色編號應該照清單順序');
    assert(CH.get('t_pure').skills[0].speed === CH.kinds.dash.speed, '技能沒寫的數字用那一種的預設值');
    const bad = [
      ['重複的 id', { id: 't_dash', name: '重複' }],
      ['不認得的技能種類', { id: 't_x1', skills: [{ kind: 'teleport' }] }],
      ['不合法的 id', { id: 'Bad Id!' }],
      ['舊的 skill 欄位（V0.6 以前）', { id: 't_x2', skill: { kind: 'dash' } }],
      ['舊的 weapon 欄位', { id: 't_x3', weapon: 'pistol' }],
      ['超過三個主動技能', { id: 't_x4', skills: [{ kind: 'dash' }, { kind: 'heal' }, { kind: 'buff' }, { kind: 'blast' }] }],
      ['不存在的武器技能代號', { id: 't_x5', skills: ['nope'] }],
      ['不存在的武器', { id: 't_x6', weapons: ['laser'] }],
      ['別的角色的專屬武器', { id: 't_x7', weapons: ['claws'] }],
      ['毀滅之戟沒有武器可以擲', { id: 't_x8', skills: [{ kind: 'hurl' }] }]
    ];
    const missed = [];
    for (const [why, raw] of bad) { let e = null; try { CH.define(raw); } catch (x) { e = x; } if (!e) missed.push(why); }
    assert(!missed.length, '這些寫錯的資料應該丟錯誤：' + missed.join('、'));
    assert(['t_x1', 't_x2', 't_x3', 't_x4', 't_x5', 't_x6', 't_x7', 't_x8'].every((id) => !CH.has(id)), '寫錯的角色不能留在清單裡');
    assert(CH.get('沒有這個角色').id === 'default' && CH.get(undefined).id === 'default', '找不到的角色一律回基礎體格（畫面用；配置會先換成正式角色）');
    return '測試角色 ' + Object.keys(T).length + ' 個；' + bad.length + ' 種寫錯的資料都被擋下';
  });
  await test('武器和保留下來的武器技能：角色可以帶任何武器、把武器技能的代號放進 Q／E／C', () => {
    const k = CH.get('t_kit');
    assert(k.weapons.join() === 'pistol,fists' && k.weapon === 'pistol', '武器照順序：' + k.weapons);
    assert(k.skills[0].kind === 'buff' && k.skills[1].kind === 'weapon' && k.skills[1].ref === 'rush' && k.skills[2].ref === 'execute', 'Q 角色技能、E 超速、C 處刑：' + JSON.stringify(k.skills.map((x) => x && [x.kind, x.ref])));
    assert(k.skills[1].name === SKILLS.rush.name && k.skills[1].cooldown === SKILLS.rush.cooldown && k.skills[2].hold === !!SKILLS.execute.hold && k.skills[1].key === 'E',
      '沿用的技能名稱、冷卻從 weapons.js 補上');
    const sl = W.slotSkills(k, null);
    assert(sl[0].k === k.skills[0] && sl[1].id === 'rush' && sl[2].id === 'execute' && sl[1].key === 'E', '畫面用的三格：' + JSON.stringify(sl.map((x) => x && x.sig)));
    const v = CH.get('vampire'), wd = CH.get('wendigo');
    assert(v.weapons.join() === 'claws,nightfeast,lance' && v.skills[2].kind === 'bloodnight' && v.skills[2].key === 'C' && CH.skillsFor(v, 'claws')[0].kind === 'empower' && CH.skillsFor(v, 'nightfeast')[0].kind === 'frenzy', '吸血鬼（V0.7.1）：利爪和夜宴、Q／E 跟著武器、C 永恆血夜（V0.8.1 多第三把硬血長矛）');
    assert(wd.weapons.join() === 'halberd' && wd.skills[0].kind === 'hurl' && wd.skills[0].key === 'Q', '溫迪戈：戟與盾、Q 毀滅之戟');
    return 't_kit：手槍＋拳頭，Q 腎上腺素、E ' + SKILLS.rush.name + '、C ' + SKILLS.execute.name;
  });
  await test('配置改成角色＋裝備＋投擲物：舊配置自動轉換成一個合理的角色', () => {
    const shape = (o) => Object.keys(o).sort().join();
    const old = Loadout.normalize({ p: 'rifle', s: 'katana', k: ['barrage', 'pound', 'rush'], t: 'smoke', e: { h: 'helmet', b: null, x: null } });
    assert(shape(old) === 'c,e,t' && old.c === 'vampire' && old.t === 'smoke' && old.e.h === 'helmet', 'V0.3 的配置（近戰武士刀）→ 吸血鬼，投擲物和裝備照舊：' + JSON.stringify(old));
    assert(Loadout.normalize({ c: 'default', p: 'lmg', s: 'shield' }).c === 'wendigo', 'V0.4～V0.6 選預設角色、拿盾 → 溫迪戈');
    assert(Loadout.normalize({ c: 'default', p: 'shotgun', s: 'fists' }).c === 'vampire', '副武器是拳頭 → 吸血鬼（先看副武器）');
    assert(Loadout.normalize({ c: 'default', p: 'lmg' }).c === 'wendigo', '沒有副武器就看主武器：輕機槍 → 溫迪戈');
    assert(Loadout.normalize({ c: 'nope' }).c === 'vampire' && Loadout.normalize({ c: 5 }).c === 'vampire' && Loadout.normalize(null).c === 'vampire', '不存在或不合法的角色改成預設角色');
    assert(Loadout.normalize({ c: 'wendigo', p: 'smg', s: 'fists' }).c === 'wendigo', '選了正式角色就照選的（舊欄位丟掉）');
    const n = Loadout.normalize({ c: 't_heal', t: 'frag' });
    assert(n.c === 't_heal' && Loadout.valid(n) && !Loadout.valid(Object.assign({ p: 'pistol' }, n)), '選了存在的角色要原樣保留；多出舊欄位的不算合法');
    assert(W.LOADOUT.examples.every((x) => CH.allowed(x.loadout.c) && shape(Loadout.normalize(x.loadout)) === 'c,e,t'), '三組範例都要是正式角色');
    const m = Loadout.equipMods({ c: 't_dash', e: { h: null, b: 'heavy_vest', x: 'mobility' } });
    near(m.moveMult, 96 / 80 * 0.92, 0.001, '移動倍率 = 角色 × 裝備');
    near(m.drainMult, 0.5 * 0.7, 0.001, '體力消耗倍率 = 角色 × 裝備'); near(m.regenMult, 1.5 * 1.25, 0.001, '體力回復倍率 = 角色 × 裝備');
    assert(m.maxHp === 80 && m.stMax === 150, '生命與體力上限看角色：' + JSON.stringify(m));
    return '舊配置 → 吸血鬼／溫迪戈；倍率 = 角色 × 裝備';
  });

  // ================================================================== 數值
  group('角色數值：生命、移速、體力');
  await test('基礎體格（測試相容房的自由玩家）：100 生命、每秒 80 px、Q／E／C 沒有作用', () => {
    setChar(A, 'default'); duel(200);
    assert(A.maxHp === 100 && A.hp === 100 && A.snap.me.cds.every((c) => c === -1), '基礎體格：生命 100、三格都沒有技能：' + JSON.stringify([A.maxHp, A.hp, A.snap.me.cds]));
    hold(A, 'pistol'); run(room, 2);
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, CFG.BASE_SPEED, 1.5, '1 秒走的距離');
    clearAll(room); press(room, A, Q | E2 | C3, 3); run(room, sec(0.5));
    assert(ev(A, 'cs').length === 0 && ev(A, 'sk').length === 0 && !A.dash && !A.buff, '沒有技能的角色按 Q／E／C 不該有任何反應');
    return '走 1 秒 ' + (A.x - x0).toFixed(1) + ' px；按 Q／E／C 沒有事件';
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
    setChar(A, 't_dash'); duel(250); run(room, 2);
    assert(A.slots.join() === String(WI.pistol) && A.w === WI.pistol, '武器欄照角色：' + JSON.stringify(A.slots));
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, 96, 1.5, '速度 96 的角色 1 秒走的距離');
    // 瀏覽器端的預測：用同一份 equipMods + stepPlayer 自己算一次，位置要一樣
    place(room, A, LX, LY, 0); run(room, 2);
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
    setChar(A, 't_heal'); place(room, A, LX, LY, 0); run(room, 2);
    const x1 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x1, 72, 1.5, '速度 72 的角色 1 秒走的距離');
    return '速度 96 → 1 秒 96 px、速度 72 → 72 px；體力上限 150、消耗減半；預測位置完全一致';
  });

  // ================================================================== 角色技能
  group('角色的主動技能（Q／E／C）：四種效果');
  await test('衝刺：朝瞄準方向衝出去，撞到人造成傷害；冷卻由伺服器計時，一直按不會重複發動', () => {
    setChar(A, 't_dash'); duel(60, { bHp: 100 }); run(room, 2); clearAll(room);
    near(A.snap.me.cds[0], 0, 0.01, '一開始沒有冷卻');
    A.in.bits = Q; run(room, sec(0.6));
    const start = ev(B, 'cs', (e) => e[1] === A.id && e[2] === 1), hits = hitsOn(A, B.id, CHAR_W);
    assert(start.length === 1 && start[0][4] === 0, '別人要看得到發動事件（第 0 格），而且只有一次：' + JSON.stringify(ev(B, 'cs')));
    assert(hits.length === 1 && hits[0][3] === 25, '撞到乙應該 25 傷害一次：' + JSON.stringify(hits.map((e) => e[3])));
    assert(ev(A, 'cs', (e) => e[2] === 2 && e[3] === 1).length === 1, '結束事件要記錄撞到 1 人');
    near(A.snap.me.cds[0], 5 - 0.6, 0.15, '冷卻剩餘');
    run(room, sec(3));
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 1, '冷卻中一直按著不該再發動');
    run(room, sec(1.6));
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 1, '按鍵一直按著沒放開，冷卻好了也不該自己發動');
    A.in.bits = 0; run(room, 2);                       // 放開
    press(room, A, Q, 2); run(room, sec(0.5));
    assert(ev(A, 'cs', (e) => e[2] === 1).length === 2, '冷卻好了再按一次要能發動');
    // 純位移的衝刺：穿過去不傷人
    setChar(A, 't_pure'); duel(40, { bHp: 100 }); run(room, 2); clearAll(room);
    const x0 = A.x; press(room, A, Q, 2); run(room, sec(0.6));
    assert(hitsOn(A, B.id).length === 0 && B.hp === 100, '傷害 0 的衝刺不該傷到人');
    assert(A.x - x0 > 20, '純位移衝刺應該有移動：' + (A.x - x0).toFixed(1));
    return '衝刺撞到人 25 傷害、冷卻 5 秒；按著不放不會連發；傷害 0 的衝刺不傷人';
  });
  await test('回復：2 秒內回 40 生命，不超過角色的生命上限；滿血按了不發動也不進冷卻', () => {
    setChar(A, 't_heal'); duel(250); clearAll(room);
    press(room, A, Q, 2); run(room, sec(0.3));
    assert(ev(A, 'cs', (e) => e[2] === 0).length === 1 && ev(B, 'cs').length === 0 && A.snap.me.cds[0] === 0, '滿血：只通知自己「沒發動」，不進冷卻：' + JSON.stringify([ev(A, 'cs'), A.snap.me.cds]));
    room.debug(A, { cmd: 'hp', hp: 60 }); clearAll(room);
    press(room, A, Q, 2); run(room, sec(1) - 2);
    assert(A.hp > 75 && A.hp < 85 && A.snap.me.cf > 0.8 && A.snap.me.cfs === 0, '回到一半（1 秒）應該約 +20：' + A.hp + '，剩 ' + A.snap.me.cf + ' 秒（第 ' + A.snap.me.cfs + ' 格）');
    run(room, sec(1.3));
    assert(A.hp === 100 && !A.regen, '2 秒後剛好 +40：' + A.hp);
    room.debug(A, { cmd: 'cd0' }); room.debug(A, { cmd: 'hp', hp: 125 }); press(room, A, Q, 2); run(room, sec(2.3));
    assert(A.hp === 140, '快滿血時只回到上限 140：' + A.hp);
    return '60 → 100（2 秒）；125 → 140 封頂；滿血不發動';
  });
  await test('強化：移動變快、受到的傷害減半、造成的傷害加倍，時間到就結束；別人看得到強化中的狀態', () => {
    setChar(A, 't_buff'); duel(60, { bHp: 100 }); hold(B, 'pistol'); run(room, sec(0.5)); clearAll(room);
    press(room, A, Q, 2);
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
    place(room, A, LX, LY, 0); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    press(room, A, Q, 2);
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, 120, 2, '強化中 1 秒走的距離');
    run(room, sec(2.2));
    assert(!A.buff && !(rowOf(B, A.id)[6] & FL.BUFF) && ev(A, 'cs', (e) => e[2] === 2 && e[4] === 0).length === 1, '3 秒後強化結束，要有結束事件（帶格子）');
    const x1 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x1, 80, 1.5, '強化結束後回到原本的速度');
    return '手槍 20 → 40、挨打 20 → 10、移速 ×1.5；3 秒後結束';
  });
  await test('範圍：以自己為中心，圈內的人都吃傷害，圈外和牆後的不會；用角色技能擊殺記在「角色技能」', () => {
    setChar(A, 't_blast'); duel(40, { cx: LX + 100, cy: LY, bHp: 100 }); run(room, 2); clearAll(room);
    press(room, A, Q, 2); run(room, 4);
    const st = ev(C, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(st && st[3] === 1, '發動事件要記錄打中 1 人：' + JSON.stringify(st));
    assert(hitsOn(A, B.id, CHAR_W).length === 1 && hitsOn(A, B.id, CHAR_W)[0][3] === 30 && hitsOn(A, C.id).length === 0, '40 px 的乙吃 30、100 px 的丙不受傷');
    assert(B.stunUntil > room.time, '被震到的人要暈一下');
    // 擊殺：武器代號是角色技能
    duel(30, { bHp: 20 }); room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'noinvuln' }); run(room, 2); clearAll(room);
    const k0 = A.acc.wk.charskill || 0;
    press(room, A, Q, 2); run(room, 4);
    const die = ev(C, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CHAR_W && WEAPONS[CHAR_W].name === '角色技能', '擊殺事件的武器應該是角色技能：' + JSON.stringify(die));
    assert((A.acc.wk.charskill || 0) === k0 + 1 && A.acc.wu.charskill >= 1, '統計要記在 charskill：' + JSON.stringify([A.acc.wk, A.acc.wu]));
    run(room, sec(CFG.RESPAWN_TIME + 0.5));
    return '圈內 30 傷害並暈眩、圈外不受傷；擊殺記為「' + WEAPONS[CHAR_W].name + '」';
  });

  // ================================================================== 三格
  group('Q／E／C 三格：數量看角色、各算各的冷卻');
  await test('三格都有技能的角色：E、C 也能放，事件和傷害的武器代號照格子（Q 27、E 33、C 34）', () => {
    setChar(A, 't_multi'); duel(40, { cx: LX + 100, cy: LY, bHp: 300 }); run(room, 2); clearAll(room);
    assert(A.snap.me.cds.join() === '0,0,0', '三格都好了：' + A.snap.me.cds);
    press(room, A, E2, 2); run(room, 4);
    const st = ev(A, 'cs', (e) => e[2] === 1)[0], hb = hitsOn(A, B.id);
    assert(st && st[4] === 1 && hb.length === 1 && hb[0][7] === CHAR_WS[1] && hb[0][3] === 30, 'E 的範圍：第 1 格、武器代號 ' + CHAR_WS[1] + '：' + JSON.stringify([st, hb]));
    assert(A.snap.me.cds[0] === 0 && A.snap.me.cds[1] > 6 && A.snap.me.cds[2] === 0, '只有 E 進冷卻：' + A.snap.me.cds);
    clearAll(room); press(room, A, C3, 2); run(room, 2);
    assert(A.buff && A.buff.slot === 2 && A.snap.me.cfs === 2 && ev(A, 'cs', (e) => e[2] === 1 && e[4] === 2).length === 1, 'C 的強化：第 2 格；快照說效果是 C 的：' + A.snap.me.cfs);
    near(A.snap.me.cds[2], 9, 0.2, 'C 的冷卻');
    clearAll(room); const x0 = A.x; press(room, A, Q, 2); run(room, sec(0.5));
    assert(A.x - x0 > 20 && ev(A, 'cs', (e) => e[2] === 1 && e[4] === 0).length === 1, 'Q 的衝刺照樣能放');
    // E 擊殺：死亡事件的武器代號是 33
    duel(30, { bHp: 20 }); room.debug(A, { cmd: 'cd0' }); room.debug(B, { cmd: 'noinvuln' }); run(room, 2); clearAll(room);
    press(room, A, E2, 2); run(room, 4);
    const die = ev(C, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[3] === CHAR_WS[1] && WEAPONS[CHAR_WS[1]].name === '角色技能' && WEAPONS[CHAR_WS[1]].slot === 1, 'E 擊殺的武器代號：' + JSON.stringify(die));
    run(room, sec(CFG.RESPAWN_TIME + 0.5));
    return 'Q 衝刺、E 震地（代號 ' + CHAR_WS[1] + '）、C 狂熱（代號 ' + CHAR_WS[2] + '），冷卻各自計時';
  });
  await test('保留下來的武器技能放在角色的格子裡：不用拿著原本的武器也能放，冷卻和角色技能分開', () => {
    setChar(A, 't_kit'); duel(70, { bHp: 300 }); run(room, 2); clearAll(room);
    assert(A.slots.join() === [WI.pistol, WI.fists].join() && A.w === WI.pistol, '武器欄：手槍、拳頭：' + JSON.stringify(A.slots));
    assert(A.snap.me.ks.join() === ',rush,execute', '快照的格子：' + JSON.stringify(A.snap.me.ks));
    press(room, A, Q, 2);                              // 先開強化
    assert(A.buff && A.snap.me.cds[1] === 0 && A.snap.me.cds[2] === 0, '放角色技能後另外兩格還是好的：' + JSON.stringify(A.snap.me.cds));
    press(room, A, E2, 3); run(room, sec(1));          // 拿著手槍放超速：強化疊在超速上
    const hr = hitsOn(A, B.id, SKILLS.rush.w);
    assert(hr.length === 1 && hr[0][3] === 120, '強化（×2）疊在超速（60）上應該 120：' + JSON.stringify(hr.map((e) => e[3])));
    const cc = A.ccd[0], cdRush = A.cd.rush;
    assert(cc > room.time && cdRush > room.time && Math.abs((cc - room.time) - (cdRush - room.time)) > 0.5, '兩個冷卻各自計時');
    hold(A, 'fists'); run(room, sec(0.5)); hold(A, 'pistol'); run(room, 2);
    assert(A.ccd[0] === cc && A.cd.rush === cdRush, '換武器再換回來，兩邊的冷卻都沒有被動到');
    // 蓄力中不能放別格（按鍵留在緩衝裡也不會在蓄完之後自己放出去）
    duel(40, { bHp: 300 }); room.debug(A, { cmd: 'cd0' }); run(room, 2); clearAll(room);
    A.in.bits = C3; run(room, sec(1)); A.in.bits = C3 | Q; run(room, 3); A.in.bits = C3; run(room, sec(0.5));
    assert(ev(A, 'cs').length === 0 && A.sk === 1, '處刑蓄力中按 Q 不該發動');
    A.in.bits = C3 | IN.ALT; run(room, 2); A.in.bits = 0; run(room, sec(0.3));
    assert(ev(A, 'cs').length === 0 && A.sk === 0, '取消蓄力之後，之前按的 Q 不該補發');
    return '強化 ×2 疊在超速上 = 120；兩邊冷卻互不影響；蓄力中不能放';
  });

  // ================================================================== 模式
  group('模式');
  await test('武器輪替模式已經拿掉：清單裡沒有它，舊紀錄的名字還認得；指定它的房間改用一般模式', () => {
    assert(!MODES.get('rotation') && MODES.order.indexOf('rotation') < 0, '模式清單：' + MODES.order);
    assert(MODES.name('rotation') === '武器輪替（已移除）' && MODES.name('ffa') === MODES.get('ffa').name, '舊統計裡的模式名稱：' + MODES.name('rotation'));
    const r = mkRoom({ legacy: false, mode: 'rotation' });
    assert(r.mode.id === 'ffa', '指定 rotation 的房間應該改用 ffa：' + r.mode.id);
    return '模式：' + MODES.order.join('、');
  });
  await test('不能用槍的模式（近戰競技）：角色的槍不帶，一把都不剩就拿拳頭；下一回合冷卻歸零', () => {
    const r4 = mkRoom({ legacy: false, mode: 'melee' });
    const P = join(r4, '近', { loadout: Loadout.normalize({ c: 't_kit' }) }), P2 = join(r4, '戰', { loadout: Loadout.normalize({ c: 't_dash' }) }), P3 = join(r4, '吸', { loadout: Loadout.normalize({ c: 'vampire' }) });
    run(r4, 3);
    assert(P.slots.join() === String(WI.fists) && P2.slots.join() === String(WI.fists) && P3.slots.join() === [WI.claws, WI.lance].join(), '近戰模式的武器欄：' + JSON.stringify([P.slots, P2.slots, P3.slots]));
    // 一般模式：下一回合冷卻歸零
    const r3 = mkRoom({ legacy: false, mode: 'ffa' });
    const X = join(r3, '回', { loadout: Loadout.normalize({ c: 't_blast' }) }), Y = join(r3, '合', { loadout: Loadout.normalize(null) });
    run(r3, 3);
    assert(X.chr.id === 't_blast' && r3.info(X).ch === 't_blast' && r3.info(Y).ch === CH.defaultId, '加入資訊要帶角色');
    const ro = X.ro || r3.roster(), rx = ro.find((r) => r[0] === X.id), ry = ro.find((r) => r[0] === Y.id);
    assert(rx[6] === CH.get('t_blast').idx && ry[6] === CH.get(CH.defaultId).idx, '名單要帶每個人的角色編號（別人才畫得出他的外觀）：' + JSON.stringify(ro));
    press(r3, X, Q, 3); run(r3, 3);
    assert(X.ccd[0] > r3.time, '放完應該在冷卻');
    r3.debug(X, { cmd: 'match', inter: 0.2, time: 0.1 }); run(r3, sec(1));
    assert(r3.match.round >= 2 && X.ccd.every((t) => t === 0), '下一回合角色技能冷卻要歸零：第 ' + r3.match.round + ' 回合，ccd ' + X.ccd);
    return '近戰模式：手槍＋拳頭 → 拳頭、只有手槍 → 拳頭、利爪照帶；新回合冷卻歸零';
  });
  await test('輸入驗證：舊的 V 鍵位元（2048）照樣合法但沒有作用，超出範圍的位元照樣拒收', () => {
    assert(CFG.IN.CSKILL === 2048 && CFG.IN.FLY === 4096 && CFG.IN.SWAP === 8192 && CFG.IN.ULT === 16384 && CFG.IN_MAX === 32767, '輸入位元設定：' + JSON.stringify([CFG.IN.CSKILL, CFG.IN.FLY, CFG.IN.SWAP, CFG.IN.ULT, CFG.IN_MAX]));
    assert(room.onInput(A, [++A.in.seq, CFG.IN_MAX, 0, 0]) === true, '全部按鍵一起按應該合法');
    assert(room.onInput(A, [++A.in.seq, CFG.IN_MAX + 1, 0, 0]) === false, '超出範圍的位元要拒收');
    run(room, sec(1.5));                               // 全部按鍵一起按時開了一槍：等子彈飛完再測
    setChar(A, 't_blast'); duel(40, { bHp: 100 }); run(room, 2); clearAll(room);
    press(room, A, IN.CSKILL, 3); run(room, sec(0.3));
    assert(ev(A, 'cs').length === 0 && B.hp === 100, '按舊的 V 鍵不該放出任何技能：' + JSON.stringify([ev(A, 'cs'), B.hp, A.evs.slice(0, 6)]));
    return 'IN.CSKILL = 2048（沒有附屬技能的角色按了沒有作用），IN.FLY = 4096，IN.SWAP = 8192（V0.8），IN.ULT = 16384（V0.8.1），IN_MAX = 32767';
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
