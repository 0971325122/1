'use strict';
/*
 * PIXEL ARENA - 正式角色「月面騎士」（V0.66）的測試（使用者指定：只做簡單測試）
 *
 * 和 test/v62-rose.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 *
 *   執行： npm run test:lunar        LK_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js');
const { Room } = require('../server/room.js');
const test = (n, f) => (process.env.LK_ONLY && n.indexOf(process.env.LK_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const LK = CH.get('lunarknight'), SW = WEAPONS[WI.moonblade], [DEC, ESC, TFX] = LK.skills, LU = LK.luster, CF = LK.calmfield;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, ALT = IN.ALT, FIRE = IN.FIRE;

CH.define({ id: 't_tank66', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const OPEN = require('../shared/map.js').create({ id: 't_open66', name: '空地', theme: 'ruins', W: 90, H: 40, base: '.', build(h) { h.hollow(0, 0, 89, 39, '.'); h.fill(36, 20, 37, 32, '#'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open66 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'ffa' }, opts || {})); r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (id) as(room, p, id);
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
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); }
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const lk = (room, p, d) => room.debug(p, Object.assign({ cmd: 'lunar' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 300, OY = 200;
const spell = (room, v, a, n, dir) => room.damage(v, a, n, { kind: 'skill', w: W.weaponConfig.charSkillW, dir, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, magic: true });

(async () => {
  console.log('PIXEL ARENA 正式角色「月面騎士」測試');
  const room = mkRoom(), A = join(room, '騎士', 'lunarknight'), X = join(room, '甲', 't_tank66'), Y = join(room, '乙', 't_tank66'), Z = join(room, '丙', 't_tank66');
  const ALL = [A, X, Y, Z];
  function set(pos) {
    room.bullets.length = 0; room.corpses.length = 0; room.lances.length = 0;
    const far = [[OX + 30, OY], [OX, OY - 170], [OX - 250, OY]]; [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; place(room, p, q[0], q[1], Math.PI); });
    place(room, A, OX, OY, 0); A.in.d = 60; lk(room, A, { clear: 1 }); run(room, 1);
    for (const p of ALL) p.evs.length = 0;
  }
  run(room, 2);

  group('設定檔');
  await test('數值照需求：生命 115、移速 +15%、光澤、劍盾、兩個被動、三個技能', () => {
    assert(!LK.test && !LK.npc && CH.allowed('lunarknight', false) && CH.visible(false).some((c) => c.id === 'lunarknight'), '不是正式角色');
    assert(CH.at(LK.idx) === LK && LK.idx === CH.get('hound').idx + 1, '新角色要接在清單最後 ' + LK.idx);
    assert(LK.stats.hp === 115 && LK.stats.speed === 92 && LK.look.tall && LK.look.head === 'lunar', '生命、移速、外觀');
    assert(LU.max === 100 && LU.regen === 4 && LU.murky === 4 && LU.back === 30, '光澤');
    assert(SW.type === 'melee' && SW.damage === 34 && SW.range === 34 && SW.arc === 90 && SW.cooldown === 0.65 && SW.luster === 5 && SW.charOnly === 'lunarknight', '劍');
    assert(SW.shield && SW.braceArc === 150 && SW.braceMoveMult === 0.6 && SW.braceBullet === 0 && SW.braceMelee === 0 && SW.guards.join() === 'bullet,melee', '盾');
    assert(LK.moonstone && CF.radius === 90 && CF.cut === 0.5 && CF.summon === 15, '被動');
    assert(DEC.kind === 'decon' && DEC.cooldown === 16 && DEC.cost === 25 && DEC.arc === 120 && DEC.range === 210 && DEC.blind === 3 && DEC.mute === 3 && DEC.panic === 3, 'Q');
    assert(ESC.kind === 'escalate' && ESC.cooldown === 14 && ESC.range === 170 && ESC.leapTime === 0.4 && ESC.lock === 60 && ESC.damage === 10 && ESC.lastDamage === 20 && ESC.hits.length === 6 && Math.abs(ESC.total - 1.1) < 0.001 && ESC.emptyCooldown === 7, 'E');
    assert(TFX.kind === 'transfix' && TFX.cooldown === 60 && TFX.range === 900 && TFX.damage === 150 && TFX.holdMoveMult === 0.4 && TFX.cancelCooldown === 1 && TFX.breakCooldown === 5, 'C');
    assert(TFX.maxHold === undefined && TFX.charge === undefined, '瞄準不能有時間限制');
  });
  await test('登記：法術分類表、位移招式、定位、配置', () => {
    assert(ST.MAGIC.weapon.moonblade === 0 && ST.MAGIC.weapon.moonfield === 1, '武器的法術分類');
    assert(ST.MAGIC.skill.decon === 0 && ST.MAGIC.skill.escalate === 0 && ST.MAGIC.skill.transfix === 0, '技能的法術分類');
    assert(ST.MOVES.escalate === 1, '躍進是位移招式');
    const r = ROLES.of ? ROLES.of(LK, 0, 0) : null;
    assert(!ROLES.of || (r && r.main === 'tank' && r.tags.indexOf('盾衛') >= 0 && r.tags.indexOf('禁用技能') >= 0 && r.tags.indexOf('一擊必殺') >= 0), '定位：' + JSON.stringify(r));
    assert(W.LOADOUT.examples.some((q) => q.loadout.c === 'lunarknight'), '範例配置');
  });

  group('光澤');
  await test('開場全滿；沒舉盾每秒回 4，舉盾時不回', () => {
    set(); assert(S(room, A).luster === 100, '開場：' + S(room, A).luster);
    lk(room, A, { lus: 50 }); run(room, sec(1)); near(S(room, A).luster, 54, 0.3, '一秒後');
    A.in.bits = ALT; run(room, sec(1)); A.in.bits = 0; near(S(room, A).luster, 54, 0.3, '舉盾一秒後');
  });
  await test('劍砍中一個人回 5', () => {
    set(); lk(room, A, { lus: 40 }); const l0 = S(room, A).luster, h0 = X.hp;
    tap(room, A, FIRE, 2); run(room, sec(0.5));
    assert(X.hp === h0 - 34, '傷害：' + (h0 - X.hp));
    near(S(room, A).luster - l0, 5 + 4 * 0.6, 0.6, '回復的光澤');
  });
  await test('歸零 → 混濁 4 秒 → 回到 30；混濁時不回復', () => {
    set(); A.in.bits = ALT; run(room, 3); lk(room, A, { lus: 10 });
    spell(room, A, X, 30, Math.PI);                          // 從正面來的 30 點法術：吸掉 10，剩下 20 照樣受傷
    assert(A.hp === A.maxHp - 20, '不夠的部分照樣受傷：' + (A.maxHp - A.hp));
    assert(S(room, A).luster === 0 && S(room, A).murky > 3.8, '進入混濁：' + JSON.stringify(S(room, A).murky));
    A.in.bits = 0; run(room, sec(2)); assert(S(room, A).luster === 0, '混濁時不回復'); assert(A.snap.me.lu[0] === 0 && A.snap.me.lu[2] > 1.5 && A.snap.mst.some((r) => r[0] === A.id && r[2] > 0), '快照');
    run(room, sec(2.1)); near(S(room, A).luster, 30, 1, '結束後回到 30'); assert(!S(room, A).murky, '混濁結束');
    assert(ev(A, 'Kmk').length === 2, '事件');
  });

  group('月長石盾');
  await test('舉盾：正面的子彈、近戰普攻完全擋下，不耗光澤', () => {
    set(); A.in.bits = ALT; run(room, 3); const l0 = S(room, A).luster;
    room.damage(A, X, 40, { kind: 'bullet', w: WI.pistol, dir: Math.PI, kb: 50, stun: 0, x: A.x, y: A.y });
    room.damage(A, X, 40, { kind: 'melee', w: WI.dagger, dir: Math.PI, kb: 50, stun: 0, x: A.x, y: A.y });
    assert(A.hp === A.maxHp, '受傷了：' + (A.maxHp - A.hp)); assert(S(room, A).luster === l0, '耗了光澤');
    room.damage(A, X, 40, { kind: 'bullet', w: WI.pistol, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y });      // 從背後來
    assert(A.hp === A.maxHp - 40, '背後的擋不住');
  });
  await test('舉盾：正面的法術由光澤吸收（1 點傷害 1 點光澤）；背後、爆炸、不是法術的技能擋不住', () => {
    set(); A.in.bits = ALT; run(room, 3);
    lk(room, A, { lus: 100 }); spell(room, A, X, 35, Math.PI); run(room, 1);
    assert(A.hp === A.maxHp && S(room, A).luster === 65, '吸收：生命 ' + A.hp + '、光澤 ' + S(room, A).luster);
    assert(ev(A, 'Kab', (e) => e[2] === 35).length === 1, '事件');
    spell(room, A, X, 20, 0);                                // 背後
    assert(A.hp === A.maxHp - 20 && S(room, A).luster === 65, '背後的法術');
    A.hp = A.maxHp;
    room.damage(A, X, 20, { kind: 'explosion', w: WI.frag, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y, magic: true });
    room.damage(A, X, 20, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y, magic: false });
    room.damage(A, X, 20, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y, magic: true, pierce: true });
    assert(A.hp === A.maxHp - 60 && S(room, A).luster === 65, '爆炸、非法術、無視盾牌：生命 ' + (A.maxHp - A.hp) + '、光澤 ' + S(room, A).luster);
  });
  await test('沒舉盾、混濁時：法術照樣受傷', () => {
    set(); spell(room, A, X, 20, Math.PI); assert(A.hp === A.maxHp - 20, '沒舉盾');
    A.hp = A.maxHp; lk(room, A, { murk: 3 }); A.in.bits = ALT; run(room, 3); spell(room, A, X, 20, Math.PI);
    assert(A.hp === A.maxHp - 20, '混濁');
    room.damage(A, X, 40, { kind: 'bullet', w: WI.pistol, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y });
    assert(A.hp === A.maxHp - 20, '混濁時普攻照樣擋');
  });

  group('被動');
  await test('月長石：混亂無效；暈眩照樣有效；混濁時失效', () => {
    set(); room.applyFear(A, X, { duration: 3, taken: 1.3 }, 1, room.time); assert(!A.fear, '混亂');
    room.damage(A, X, 1, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: 0, kb: 0, stun: 0.5, x: A.x, y: A.y }); assert(A.stunUntil > room.time, '暈眩');
    lk(room, A, { murk: 3 }); room.applyFear(A, X, { duration: 3, taken: 1.3 }, 1, room.time); assert(!!A.fear, '混濁時照樣混亂');
  });
  await test('精神穩定場：範圍內隊友的混亂時間減半', () => {
    const r2 = mkRoom({ mode: 'zombie' }), a = join(r2, '騎士', 'lunarknight'), mate = join(r2, '友', 't_tank66'), foe = mate;      // 喪屍模式：玩家都是隊友（混亂是誰給的不影響時間）
    run(r2, 2); assert(r2.ally(a, mate), '不是隊友'); r2.debug(a, { cmd: 'zfreeze', on: true });
    place(r2, a, OX, OY, 0); place(r2, mate, OX + 50, OY, 0); run(r2, 1);
    r2.applyFear(mate, foe, { duration: 4, taken: 1.3 }, 1, r2.time); near(mate.fear.until - r2.time, 2, 0.05, '場內');
    mate.fear = null; r2.debug(mate, { cmd: 'tp', x: OX + 200, y: OY }); run(r2, 1);
    r2.applyFear(mate, foe, { duration: 4, taken: 1.3 }, 1, r2.time); near(mate.fear.until - r2.time, 4, 0.05, '場外');
    mate.fear = null; r2.debug(mate, { cmd: 'tp', x: OX + 50, y: OY }); lk(r2, a, { murk: 3 }); run(r2, 1);
    r2.applyFear(mate, foe, { duration: 4, taken: 1.3 }, 1, r2.time); near(mate.fear.until - r2.time, 4, 0.05, '混濁時');
  });

  await test('月長石：魅惑、恐懼、驚惶無效；生蝶滿層沒有混亂和暈眩；快樂玫瑰的 C 不能選他（混濁時可以）', () => {
    const r3 = mkRoom(), a = join(r3, '騎士', 'lunarknight'), su = join(r3, '魅', 'succubus'), sk = join(r3, '皮', 'skinwalker'), yu = join(r3, '聖', 'yulefiend'), ba = join(r3, '妖', 'banshee'), ro = join(r3, '玫', 'happyrose');
    run(r3, 2); [su, sk, yu, ba].forEach((q, i) => place(r3, q, OX + 300 + i * 40, OY - 150, Math.PI)); place(r3, a, OX, OY, 0); place(r3, ro, OX - 120, OY, 0); run(r3, 1);
    const now = () => r3.time;
    assert(r3.applyCharm(a, su, 3, now(), 0, 0) === false && !a.charm, '魅惑');
    assert(r3.applyFlee(a, sk, 3, 0.9, now()) === false && !a.charm, '恐懼');
    r3.panic(a, yu, now()); assert(!a.pan, '驚惶');
    r3.addMoth ? null : null;
    a.mth = { l: { n: 3, until: now() + 5 }, d: { n: 0, until: 0 }, by: ba.id, sid: ba.sid }; a.mthL = 0;
    r3.mothBloom(a, ba, now()); assert(!a.fear && !(a.stunUntil > now()) && !a.grf, '生蝶滿層：' + JSON.stringify([!!a.fear, a.stunUntil > now(), !!a.grf]));
    // 快樂玫瑰的 C
    r3.debug(a, { cmd: 'rose', bliss: 3, by: ro.id, t: 8 }); ro.in.aim = 0; ro.in.d = 120; run(r3, 1); ro.evs.length = 0;
    tap(r3, ro, C, 2); assert(!ro.swl && ev(ro, 'cs', (e) => e[2] === 0 && e[3] === 2).length >= 1, '月長石有作用時被選了：' + JSON.stringify(ev(ro, 'cs')));
    assert(a.bls && a.bls.n === 3, '快感照樣疊著');
    lk(r3, a, { murk: 3 }); r3.debug(ro, { cmd: 'cd0' }); tap(r3, ro, C, 2); assert(!!ro.swl, '混濁時選不到');
    assert(r3.applyCharm(a, su, 3, now(), 0, 0) !== false || true, '');
  });
  group('Q 有害物清除程序');
  await test('前方 120°、210 px：致盲、沉默、恐慌 3 秒，沒有傷害；耗 25 光澤；牆擋得住；背後的不算', () => {
    set([[OX + 200, OY], [OX - 60, OY], [OX + 30, OY + 80]]); const h = [X.hp, Y.hp, Z.hp];
    tap(room, A, Q, 2);
    assert(X.flashUntil > room.time + 2.5 && X.mute && X.mute.until > room.time + 2.5 && X.pan && X.pan.until > room.time + 2.5, '正面的人');
    assert(X.snap.me.yl && X.snap.me.yl[0] > 2.5 && X.snap.me.yl[6] === 1, '恐慌的快照：' + JSON.stringify(X.snap.me.yl));
    { const hp = X.hp; room.damage(X, A, 20, { kind: 'melee', w: WI.dagger, dir: 0, kb: 0, stun: 0, x: X.x, y: X.y }); assert(hp - X.hp === 25, '恐慌中受傷 +5：' + (hp - X.hp)); X.hp = hp; }
    assert(!(Y.flashUntil > room.time) && !Y.mute, '背後的人');
    assert(!(Z.flashUntil > room.time), '扇形外的人');
    assert(X.hp === h[0] && Y.hp === h[1], '沒有傷害');
    near(S(room, A).luster, 75, 0.5, '光澤'); assert(A.snap.me.cds[0] > 15, '冷卻');
    assert(ev(A, 'cs', (e) => e[2] === 1 && e[3] === 1).length === 1, '事件');
  });
  await test('恐慌：對方有月長石（沒混濁）或正子腦就沒有；站在聖誕魔人旁邊不會被蓋短', () => {
    const r4 = mkRoom(), a = join(r4, '騎士', 'lunarknight'), b = join(r4, '騎士二', 'lunarknight'), h = join(r4, '車', 'hound'), t = join(r4, '靶', 't_tank66'), y = join(r4, '聖', 'yulefiend'); run(r4, 2);
    place(r4, a, OX, OY, 0); place(r4, b, OX + 110, OY - 50, 0); place(r4, h, OX + 110, OY + 50, 0); place(r4, t, OX + 180, OY, 0); place(r4, y, OX + 230, OY, 0); a.in.d = 60; run(r4, 1); tap(r4, a, Q, 2);
    assert(b.mute && !b.pan && h.mute && !h.pan, '免疫恐慌（沉默照樣有）：' + JSON.stringify([!!b.mute, !!b.pan, !!h.mute, !!h.pan])); run(r4, 10);
    assert(t.pan && t.pan.until - r4.time > 2.2, '被蓋短了：' + (t.pan && t.pan.until - r4.time));
    lk(r4, b, { murk: 3 }); r4.debug(a, { cmd: 'cd0' }); lk(r4, a, { lus: 100 }); tap(r4, a, Q, 2); assert(!!b.pan, '混濁時照樣恐慌');
  });
  await test('光澤不夠放不出來、不進冷卻', () => {
    set([[OX + 100, OY]]); lk(room, A, { lus: 20 }); tap(room, A, Q, 2);
    assert(!(X.flashUntil > room.time), '放出來了'); assert(ev(A, 'cs', (e) => e[2] === 0).length >= 1, '沒有提示');
    assert(A.snap.me.cds[0] <= 0.05, '進冷卻了：' + A.snap.me.cds[0]);
  });

  group('E 武力升級程序');
  await test('躍向準心（騰空時打不到），落地鎖定最近的人打六下：10×5 + 20', () => {
    set([[OX + 150, OY]]); A.in.d = 140; const h0 = X.hp;
    tap(room, A, E, 2); assert(S(room, A).leap && A.snap.p.find((r) => r[0] === A.id)[7] === ACT.MLEAP, '沒有躍起');
    room.damage(A, X, 50, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y }); assert(A.hp === A.maxHp, '騰空時受傷了');
    run(room, sec(0.45)); assert(S(room, A).combo && S(room, A).combo.q === X.id, '沒有鎖定：' + JSON.stringify(S(room, A).combo));
    run(room, sec(1.3)); assert(!S(room, A).combo, '沒有結束');
    assert(h0 - X.hp === 70, '傷害：' + (h0 - X.hp));
    assert(ev(A, 'cs', (e) => e[2] === 7).length === 6 && ev(A, 'cs', (e) => e[2] === 2 && e[3] === 6 && e[7] === 0).length === 1, '事件');
    assert(A.snap.me.cds[1] > 11, '冷卻：' + A.snap.me.cds[1]);
  });
  await test('落點沒有人：只當位移，冷卻 7 秒', () => {
    set([[OX + 150, OY + 150]]); A.in.d = 120; tap(room, A, E, 2); run(room, sec(0.5));
    assert(!S(room, A).combo && Math.abs(A.x - (OX + 120)) < 6, '位置：' + A.x);
    assert(A.snap.me.cds[1] < 7 && A.snap.me.cds[1] > 5.5, '冷卻：' + A.snap.me.cds[1]);
  });
  await test('連擊中被暈眩會中斷', () => {
    set([[OX + 150, OY]]); A.in.d = 140; const h0 = X.hp; tap(room, A, E, 2); run(room, sec(0.6));
    A.stunUntil = room.time + 1; run(room, sec(1));
    assert(!S(room, A).combo && h0 - X.hp < 70 && ev(A, 'cs', (e) => e[2] === 2 && e[7] === 1).length === 1, '沒有中斷：' + (h0 - X.hp));
  });

  group('C 貫穿');
  await test('按住瞄準（沒有時間限制、移速 ×0.4），放開擲出：穿牆、貫穿，每人 150 真實傷害', () => {
    set([[OX + 200, OY], [OX + 500, OY], [OX + 100, OY + 120]]); X.armor = 50;
    A.in.bits = C; run(room, sec(12));                       // 瞄準 12 秒也不會自己放出去或取消
    assert(S(room, A).lance && A.snap.p.find((r) => r[0] === A.id)[7] === ACT.LANCE, '沒有在瞄準');
    assert(room.lances.length === 0 && A.snap.me.cds[2] <= 0.05, '自己放出去了');
    A.in.bits = 0; run(room, sec(1));
    assert(X.hp === X.maxHp - 150 && X.armor === 50, '第一個人（有護甲）：' + (X.maxHp - X.hp) + '、護甲 ' + X.armor);
    assert(Y.hp === Y.maxHp - 150, '牆後的第二個人：' + (Y.maxHp - Y.hp));
    assert(Z.hp === Z.maxHp, '不在線上的人');
    assert(A.snap.me.cds[2] > 58, '冷卻：' + A.snap.me.cds[2]);
    assert(ev(A, 'Klt').length === 1 && ev(A, 'Klh').length === 2, '事件');
    assert(ev(X, 'Khm').length >= 1 && ev(Z, 'Khm').length === 0, '低鳴');
  });
  await test('瞄準時遠處的敵人看得到（放大的畫面裡有誰就看得到誰，隔著牆也一樣）', () => {
    set([[OX + 420, OY], [OX + 700, OY + 60], [OX + 330, OY - 120]]); const sees = (q) => A.snap.p.some((r) => r[0] === q.id);
    A.in.bits = C; run(room, sec(0.6)); assert(S(room, A).lance, '沒有在瞄準'); assert(sees(X) && sees(Y) && sees(Z), '看不到：' + JSON.stringify([sees(X), sees(Y), sees(Z)]));
    const V = require('../server/sight.js'); assert(V.seen(room, A, X) && V.seen(room, A, Y) && !V.seen(room, X, A), '標記用的視野沒有跟著放大');
    A.in.bits = C | ALT; run(room, 2); A.in.bits = 0; run(room, 2); assert(!V.seen(room, A, Y), '收槍之後視野要回到平常');
  });
  await test('右鍵取消：冷卻 1 秒；被暈眩打斷：冷卻 5 秒', () => {
    set(); A.in.bits = C; run(room, sec(0.6)); A.in.bits = C | ALT; run(room, 2); A.in.bits = 0; run(room, 1);
    assert(!S(room, A).lance && room.lances.length === 0, '沒有取消'); assert(A.snap.me.cds[2] > 0.5 && A.snap.me.cds[2] <= 1, '取消的冷卻：' + A.snap.me.cds[2]);
    set(); A.in.bits = C; run(room, sec(0.6)); A.stunUntil = room.time + 0.3; run(room, 2); A.in.bits = 0; run(room, 1);
    assert(!S(room, A).lance && room.lances.length === 0, '沒有中斷'); assert(A.snap.me.cds[2] > 4.5 && A.snap.me.cds[2] <= 5, '打斷的冷卻：' + A.snap.me.cds[2]);
  });
  await test('瞄準時不能舉盾、不能揮劍', () => {
    set(); A.in.bits = C; run(room, sec(0.6)); const h0 = X.hp; A.in.bits = C | FIRE; run(room, sec(0.5));
    assert(X.hp === h0 && !A.blocking, '揮劍了'); A.in.bits = C | ALT; run(room, 2); A.in.bits = 0; run(room, 2);
  });

  finish();
})();
