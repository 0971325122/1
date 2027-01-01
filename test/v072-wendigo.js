'use strict';
/*
 * PIXEL ARENA - V0.7.2 溫迪戈更新的測試
 *
 *   盾：舉盾的角度 220°
 *   被動「無止境的飢餓」：同一條命用食人巫術吃掉的人數逐級成長（V0.44 起 3／6／10／15 人），效果累加，死亡後重置
 *   主動「食人巫術」（E，飢餓第 4 級才能用）：抓住近身的一名敵人啃食，對方生命上限 80% 的傷害、自己回 30%
 *   主動「超速進擊」（C）：自動舉盾放不下來、移速 +15%（舉盾的減速不算）、攻擊鍵改成盾擊，6 秒後結束才開始冷卻
 *
 * 和 test/v06-wendigo.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 wendigo），改了數字這裡不用跟著改；
 * 只有「使用者指定的數字」那一項是寫死的，用來確認設定檔沒有被改錯。
 *
 *   執行： npm run test:wendigo2
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN, FL } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Bots = require('../server/bots.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE;
const CWS = W.weaponConfig.charSkillWs;                 // 角色技能 Q／E／C 造成的傷害用的武器代號
const WE = CH.get('wendigo'), HU = WE.skills[0], GN = WE.skills[1], ON = WE.skills[2], DV = WE.devour, HG = WE.hunger, T = HG.tiers;
const HB = WEAPONS[WI.halberd], RIOT = WEAPONS[WI.shield];
const D2R = Math.PI / 180;

CH.define({ id: 't_tank2', name: '測試厚血', stats: { hp: 400 } });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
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
function setChar(p, id) { p.room.debug(p, { cmd: 'char', id }); }
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
const mods = (lv) => CH.hungerMods(HG, lv);

(async () => {
  console.log('PIXEL ARENA V0.7.2 溫迪戈更新測試');

  const room = mkRoom();
  const A = join(room, '溫迪戈'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 220 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  setChar(A, 'wendigo');
  function revive() { for (let i = 0; i < sec(CFG.RESPAWN_TIME) + 5 && [A, B, C].some((p) => !p.alive); i++) run(room, 1); }
  // 甲（溫迪戈）在 LX 面向右，乙在右邊 d 像素面向左，丙放到很遠的地方。lv：先把飢餓設成第幾級（照門檻設吃掉的人數，生命補滿）
  function duel(d, o) {
    o = o || {};
    revive();
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY + (o.dy || 0), Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    if (o.lv) setLv(o.lv);
    run(room, 3); clearAll(room);
  }
  function setLv(lv) { room.debug(A, { cmd: 'hunger', n: lv ? T[lv - 1].at : 0, full: true }); }
  const hit = (v, a, dmg, o) => room.damage(v, a, dmg, Object.assign({ kind: 'melee', w: WI.katana, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
  // 甲殺掉某人（算甲的擊殺；會觸發食人巫術）
  const slay = (v) => { room.debug(v, { cmd: 'hp', hp: 1 }); hit(v, A, 50); };
  const tap = (bit, p) => { p = p || A; p.in.bits |= bit; run(room, 2); p.in.bits &= ~bit; };
  function walk1s(p) { p = p || A; const x0 = p.x; p.in.bits = (p.in.bits & IN.ALT) | IN.RIGHT; run(room, sec(1)); p.in.bits &= IN.ALT; return p.x - x0; }
  const untilEv = (p, type, f, max) => { let n = 0; while (!ev(p, type, f).length && n < max) { run(room, 1); n++; } return n; };
  const csA = (ph, f) => ev(A, 'cs', (e) => e[1] === A.id && e[2] === ph && (!f || f(e)));

  // ================================================================== 設定檔
  group('設定檔');
  await test('使用者指定的數字都在設定檔（shared/characters.js 的 wendigo、shared/weapons.js 的 halberd）', () => {
    assert(HB.braceArc < 220 && HB.braceArc > RIOT.braceArc, '舉盾的角度（V0.7.2 是 220°，V0.8.1 縮小）：' + HB.braceArc);
    assert(DV.heal === 0.5, '食人巫術：恢復 50%：' + DV.heal);
    assert(HG && HG.name === '無止境的飢餓' && T.map((t) => t.at).join() === '3,6,10,15', '無止境的飢餓：3／6／10／15 人：' + JSON.stringify(T.map((t) => t.at)));
    assert(T[0].hpAdd === 50 && T[0].heal === 0.7, '3 人：最大生命 +50、恢復 70%：' + JSON.stringify(T[0]));
    assert(T[1].size === 0.25 && T[1].range === 0.2 && T[1].damageAdd === 10 && T[1].moveAdd === -0.1 && T[1].attackSpeed === 0 && HG.anchor === 2, '6 人：體型 +25%、範圍 +20%、傷害 +10、移速 −10%、攻速不變、不動的目標：' + JSON.stringify(T[1]));
    assert(T[2].size === 0.1 && T[2].moveAdd === 0.15 && T[2].regen === 2 && T[2].calmRegen === 4 && HG.calm === 5 && T[2].hurlDamage === 0 && T[2].hurlRange === 0.5 && T[2].hurlBlastDamage === 10 && T[2].hurlBlastRange === 0.2 && T[2].hurlZoom === 1.5, '10 人：體型 +10%、移速 +15%、恢復 2（脫戰 +4）、毀滅之戟：' + JSON.stringify(T[2]));
    assert(T[3].size === 0.1 && T[3].range === 0.15 && T[3].damageAdd === 15 && T[3].hpAdd === 50 && T[3].moveAdd === -0.05 && T[2].taken === 0.3 && T[3].taken === 0, '15 人：體型 +10%、範圍 +15%、傷害 +15、生命 +50、移速 −5%、減傷 30%：' + JSON.stringify(T[3]));
    assert(GN && GN.kind === 'gnaw' && GN.key === 'E' && GN.name === '食人巫術' && GN.level === 4 && GN.hpFrac === 0.8 && GN.damageAdd === 15 && GN.heal === 0.3, '主動食人巫術（E，第 4 級解鎖、80%、回 30%）：' + JSON.stringify(GN));
    assert(ON && ON.kind === 'onslaught' && ON.key === 'C' && ON.name === '超速進擊' && ON.duration === 6 && ON.moveMult === 1.15, '超速進擊（C，6 秒、移速 +15%）：' + JSON.stringify(ON));
    assert(HU && HU.kind === 'hurl' && HU.key === 'Q', '毀滅之戟還在 Q');
    return '盾 ' + HB.braceArc + '°；飢餓 ' + T.map((t) => t.at).join('／') + ' 人；E ' + GN.name + '、C ' + ON.name;
  });
  await test('效果累加：每一級的效果都是前面幾級加起來（體型、範圍是倍率，傷害、生命是加上去）', () => {
    const m4 = mods(4), m2 = mods(2), m0 = mods(0);
    assert(m0.hpAdd === 0 && m0.sizeMult === 1 && m0.rangeMult === 1 && m0.damageAdd === 0 && m0.moveMult === 1 && m0.regen === 0 && m0.heal === 0, '第 0 級沒有效果：' + JSON.stringify(m0));
    near(m2.sizeMult, 1.25, 1e-9, '第 2 級體型'); near(m2.rangeMult, 1.2, 1e-9, '第 2 級範圍'); assert(m2.damageAdd === 10 && m2.hpAdd === 50 && m2.heal === 0.7, '第 2 級：' + JSON.stringify(m2));
    near(m4.sizeMult, 1.45, 1e-9, '第 4 級體型（+25%、+10%、+10%）'); near(m4.rangeMult, 1.35, 1e-9, '第 4 級範圍（+20%、+15%）');
    assert(m4.damageAdd === 25 && m4.hpAdd === 100 && m4.heal === 0.7 && m4.regen === 2, '第 4 級：' + JSON.stringify(m4));
    near(m4.moveMult, 1, 1e-9, '第 4 級移速'); near(m4.hurlDamageMult, 1 + T[2].hurlDamage, 1e-9, '毀滅之戟傷害'); near(m4.hurlRangeMult, 1 + T[2].hurlRange, 1e-9, '毀滅之戟射程');
    assert([0, 2, 3, 5, 6, 9, 10, 14, 15, 99].map((n) => CH.hungerLevel(HG, n)).join() === '0,0,1,1,2,2,3,3,4,4', '吃掉幾人 → 第幾級');
    assert([0, 3, 5, 10, 14, 15, 20].map((n) => CH.hungerNext(HG, n)).join() === '3,6,6,15,15,0,0', '下一級的門檻（0 = 已滿級）');
    return '第 4 級：體型 ×' + m4.sizeMult + '、範圍 ×' + m4.rangeMult + '、傷害 +' + m4.damageAdd + '、移速 ×' + m4.moveMult;
  });
  await test('使用者給的核對表：每一級的生命、移速、普攻、毀滅之戟（飛行／衝擊波／飛回）、普攻和盾擊的間隔', () => {
    const rows = [0, 1, 2, 3, 4].map((lv) => { const m = mods(lv), h = CH.hurlStats(HU, m); return [WE.stats.hp + m.hpAdd, Math.round(WE.stats.speed * m.moveMult), HB.damage + m.damageAdd, h.hit, h.blastDamage + m.damageAdd, h.returnDamage + m.damageAdd]; });
    const want = [[150, 200, 200, 200, 250], [72, 72, 65, 76, 72], [38, 38, 48, 48, 63], [120, 120, 130, 130, 250], [60, 60, 70, 80, 95], [60, 60, 70, 70, 85]];
    want.forEach((w, i) => assert(rows.map((r) => r[i]).join() === w.join(), '第 ' + (i + 1) + ' 列：' + rows.map((r) => r[i])));
    const h3 = CH.hurlStats(HU, mods(3)); near(h3.range, 450, 1e-6, '射程'); near(h3.blastRadius, 72, 1e-6, '衝擊波'); near(h3.frostRadius, 72, 1e-6, '寒氣'); assert(HU.hitRadius === 14, '判定半徑');
    for (const lv of [1, 2, 3, 4]) assert(mods(lv).attackSpeedMult === 1, '第 ' + lv + ' 級的攻擊速度變了');      // V0.64.7：第 2 級不再變慢
    return rows.map((r) => r.join('/')).join('　');
  });
  await test('寫錯的設定會報錯：舊的 after／hpBonus、沒有食人巫術的飢餓、門檻重複、主動食人巫術的等級超過、超速進擊放兩個', () => {
    const bad = (o) => { try { CH.define(Object.assign({ id: 't_bad' + Math.random().toString(36).slice(2, 7), name: '壞' }, o)); return false; } catch (e) { return true; } };
    const dv = { heal: 0.5, time: 0.8 }, ok = { tiers: [{ at: 2, hpAdd: 10 }] };
    assert(bad({ devour: { heal: 0.5, after: 3, hpBonus: 50 } }), 'devour 不能再寫 after／hpBonus');
    assert(bad({ hunger: ok }), 'hunger 要搭配 devour');
    assert(bad({ devour: dv, hunger: { tiers: [{ at: 3 }, { at: 3 }] } }), '門檻不能重複');
    // 門檻寫亂了順序：照人數排好（不算錯）
    CH.define({ id: 't_order', name: '順序', devour: dv, hunger: { tiers: [{ at: 5, damageAdd: 2 }, { at: 3, hpAdd: 10 }] } });
    const od = CH.get('t_order').hunger;
    assert(od.tiers.map((t) => t.at).join() === '3,5' && CH.hungerMods(od, 1).hpAdd === 10 && CH.hungerMods(od, 1).damageAdd === 0, '照人數排好：' + JSON.stringify(od.tiers));
    assert(bad({ devour: dv, hunger: ok, skills: [{ kind: 'gnaw', level: 2 }] }), '主動食人巫術的等級不能超過飢餓的級數');
    assert(bad({ skills: [{ kind: 'onslaught' }, { kind: 'onslaught' }] }), '超速進擊一個角色只能一個');
    assert(!bad({ devour: dv, hunger: ok, skills: [{ kind: 'gnaw', level: 1 }, null, { kind: 'onslaught' }] }), '寫對的要過');
    return '五種寫錯都擋下來，門檻的順序會自己排好';
  });

  // ================================================================== 盾
  group('盾：舉盾的角度 ' + HB.braceArc + '°');
  await test('正面左右各 ' + HB.braceArc / 2 + '° 以內擋得住，邊上一點點就擋不住', () => {
    duel(60); A.in.bits = IN.ALT; run(room, 3);
    const from = (deg) => { const hp0 = A.hp; hit(A, B, 30, { dir: Math.PI + deg * D2R }); const d = hp0 - A.hp; room.debug(A, { cmd: 'hp', hp: A.maxHp }); return d; };
    const half = HB.braceArc / 2, inL = from(half - 2), inR = from(-(half - 2)), outL = from(half + 2), outR = from(-(half + 2)), back = from(180);
    assert(inL === 0 && inR === 0, (half - 2) + '° 擋得住：' + JSON.stringify([inL, inR]));
    assert(outL === 30 && outR === 30 && back === 30, (half + 2) + '° 和背後擋不住：' + JSON.stringify([outL, outR, back]));
    A.in.bits = 0; run(room, 2);
    return '±' + (half - 2) + '° 擋下，±' + (half + 2) + '° 吃 30';
  });

  // ================================================================== 無止境的飢餓
  group('被動「無止境的飢餓」');
  await test('用食人巫術吃掉 ' + T.map((t) => t.at).join('／') + ' 人時升級：進食事件寫升到第幾級、快照帶著等級', () => {
    setChar(B, 'default'); duel(40);
    const ups = [];
    const eatOne = () => { revive(); room.debug(B, { cmd: 'tp', x: LX + 40, y: LY }); room.debug(B, { cmd: 'noinvuln' }); run(room, 1); slay(B); run(room, sec(DV.time) + 2); };
    for (let lv = 1; lv <= T.length; lv++) {
      // 前一級就用真的吃；之後直接把人數設到門檻的前一個人，再吃最後那一個
      room.debug(A, { cmd: 'hunger', n: T[lv - 1].at - 1, full: true });
      assert(A.hl === lv - 1, '門檻前一個人還是第 ' + (lv - 1) + ' 級：' + A.hl);
      clearAll(room); eatOne();
      const e = ev(A, 'eat', (x) => x[1] === A.id)[0];
      assert(e && e[6] === lv && e[7] === T[lv - 1].at, '吃掉第 ' + T[lv - 1].at + ' 人的進食事件：' + JSON.stringify(e));
      assert(A.hl === lv && CH.hungerOfBits(WE, rowOf(C, A.id)[8]) === lv && A.snap.me.dk === T[lv - 1].at, '等級：' + JSON.stringify([A.hl, rowOf(C, A.id)[8], A.snap.me.dk]));
      ups.push(T[lv - 1].at + ' 人 → 第 ' + e[6] + ' 級');
    }
    clearAll(room); eatOne();
    assert(ev(A, 'eat', (x) => x[1] === A.id)[0][6] === 0 && A.hl === T.length, '滿級後再吃：不會再升級');
    return ups.join('、');
  });
  await test('第 1 級：生命上限 +' + T[0].hpAdd + '；第 2 級起每次攻擊傷害 +' + T[1].damageAdd + '（第 4 級再 +' + T[3].damageAdd + '）', () => {
    setChar(B, 't_tank2');
    const swingDmg = (lv) => { duel(40, { lv }); const b0 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 3); return b0 - B.hp; };
    const d0 = swingDmg(0), d2 = swingDmg(2), d4 = swingDmg(4);
    assert(d0 === HB.damage && d2 === HB.damage + T[1].damageAdd && d4 === HB.damage + T[1].damageAdd + T[3].damageAdd, '長戟一下：' + JSON.stringify([d0, d2, d4]));
    duel(40, { lv: 1 });
    assert(A.maxHp === WE.stats.hp + T[0].hpAdd && A.hp === A.maxHp, '第 1 級的生命上限：' + A.maxHp);
    return '長戟 ' + d0 + ' → ' + d2 + '（第 2 級）→ ' + d4 + '（第 4 級）；上限 ' + A.maxHp;
  });
  await test('攻擊範圍：第 2 級起長戟打得更遠（×' + mods(2).rangeMult + '，第 4 級 ×' + mods(4).rangeMult + '）', () => {
    setChar(B, 't_tank2');
    const reach = HB.range + CFG.PLAYER_R, d = Math.floor(HB.range * mods(2).rangeMult + CFG.PLAYER_R) - 1, d4 = Math.floor(HB.range * mods(4).rangeMult + CFG.PLAYER_R) - 1;
    assert(d > reach && d4 > HB.range * mods(2).rangeMult + CFG.PLAYER_R, '測的距離要在原本的範圍外');
    const swingAt = (dist, lv) => { duel(dist, { lv }); const b0 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 3); return b0 - B.hp; };
    const a0 = swingAt(d, 0), a2 = swingAt(d, 2), b2 = swingAt(d4, 2), b4 = swingAt(d4, 4);
    assert(a0 === 0 && a2 > 0, d + ' px：第 0 級打不到、第 2 級打得到：' + JSON.stringify([a0, a2]));
    assert(b2 === 0 && b4 > 0, d4 + ' px：第 2 級打不到、第 4 級打得到：' + JSON.stringify([b2, b4]));
    return '原本最遠 ' + reach + ' px；第 2 級 ' + d + ' px 打得到、第 4 級 ' + d4 + ' px 打得到';
  });
  await test('第 3 級：移速 +' + T[2].moveAdd * 100 + '%、每秒自動恢復 ' + T[2].regen + ' 生命；' + HG.calm + ' 秒沒受傷也沒打中人（脫戰）再多 ' + T[2].calmRegen, () => {
    duel(250, { lv: 2 });
    const v2 = walk1s();
    duel(250, { lv: 3 });
    const v3 = walk1s();
    near(v2, WE.stats.speed * mods(2).moveMult, 3, '第 2 級的速度'); near(v3, WE.stats.speed * mods(3).moveMult, 3, '第 3 級的速度');
    const gain = (s) => { const h = A.hp; run(room, sec(s)); return A.hp - h; };
    // 受傷、打中人都會重新計時；滿 5 秒之後每秒 2 + 4
    setChar(B, 't_tank2');
    hit(A, C, 1, { dir: 0 }); room.debug(A, { cmd: 'hp', hp: 50 }); const f1 = gain(4.9), c1 = gain(3.2);
    assert(f1 >= 8 && f1 <= 10 && c1 >= 16 && c1 <= 20, '受傷後 4.9 秒、之後 3.2 秒：' + [f1, c1]);
    hit(B, A, 1); const f2 = gain(3); assert(f2 >= 4 && f2 <= 6, '打中人之後 3 秒：' + f2);
    room.debug(A, { cmd: 'hp', hp: 50 }); hit(A, C, 1, { dir: 0 }); run(room, 1);
    const h0 = A.hp; run(room, sec(3));
    assert(A.hp - h0 >= 3 * T[2].regen - T[2].regen && A.hp - h0 <= 3 * T[2].regen, '3 秒回 ' + (A.hp - h0));
    duel(250, { lv: 2 }); room.debug(A, { cmd: 'hp', hp: 50 }); run(room, sec(3));
    assert(A.hp === 50, '第 2 級還沒有自動恢復：' + A.hp);
    return '1 秒走 ' + v2.toFixed(1) + ' → ' + v3.toFixed(1) + ' px；第 3 級 3 秒回 ' + (3 * T[2].regen);
  });
  await test('第 3 級：毀滅之戟的射程增強（最遠 ' + HU.range + ' → ' + Math.round(HU.range * mods(3).hurlRangeMult) + ' px；每次攻擊的 +傷害另外加）', () => {
    setChar(B, 't_tank2');
    const throwAt = (lv, d) => {
      duel(60, { lv }); room.debug(A, { cmd: 'cd0' });
      A.in.d = d; tap(IN.SKILL); let n = 0; while (A.hw && n < sec(HU.charge) + 10) { run(room, 1); n++; }
      untilEv(A, 'hl', (e) => e[2] === 2, 40);
      const land = ev(A, 'hl', (e) => e[2] === 2)[0];
      return { dmg: 400 - B.hp, dist: Math.hypot(land[3] - LX, land[4] - LY) };
    };
    const want = HU.range * mods(3).hurlRangeMult, L = Fd.lane(LX - lane.x + want + 24);      // V0.8.1 射程變長：要一條夠長的空地
    assert(L.x === lane.x && L.y === lane.y, '這張地圖的空地不夠長（要 ' + Math.round(want) + ' px）');
    const r2 = throwAt(2, want), r3 = throwAt(3, want);
    assert(r2.dmg === HU.damage + mods(2).damageAdd && r3.dmg === HU.damage + mods(3).damageAdd, '貫穿傷害：' + JSON.stringify([r2.dmg, r3.dmg]));
    near(r2.dist, HU.range, 2, '第 2 級的最遠距離'); near(r3.dist, want, 2, '第 3 級的最遠距離');
    run(room, sec(HU.stay + 1.5));
    return '傷害 ' + r2.dmg + ' → ' + r3.dmg + '；落點 ' + r2.dist.toFixed(0) + ' → ' + r3.dist.toFixed(0) + ' px';
  });
  await test('+傷害是溫迪戈打別人的每一下都加；第 3 級起挨打 −30%', () => {
    setChar(B, 't_tank2'); duel(40, { lv: 4 });
    const b0 = B.hp; hit(B, A, 10, { dir: 0 });
    assert(b0 - B.hp === 10 + mods(4).damageAdd, '溫迪戈打乙：' + (b0 - B.hp));
    duel(40, { lv: 3 }); const a0 = A.hp; hit(A, B, 10, { dir: Math.PI });
    assert(a0 - A.hp === 7, '乙打第 3 級的溫迪戈：' + (a0 - A.hp));
    return '10 → 35；第 3 級挨打 10 → 7';
  });
  await test('第 4 級：受到的所有傷害 −30%，固定傷害也算；直接處決不打折', () => {
    const took = (o) => { duel(40, { lv: 4 }); const h = A.hp; hit(A, B, 100, Object.assign({ dir: Math.PI }, o)); return h - A.hp; };
    const got = [took({}), took({ pure: true, pierce: true }), took({ kind: 'explosion' })]; assert(got.join() === '70,70,70', '一般、固定傷害、爆炸：' + got);
    duel(40, { lv: 4 }); hit(A, B, A.hp, { dir: Math.PI, pure: true, slay: true }); assert(!A.alive, '處決要死：' + A.hp); revive();
    return '100 → 70；處決照樣倒下';
  });
  await test('體型只是畫大：第 4 級被打的判定和第 0 級一樣（同樣擦身而過的子彈，一樣打不到）', () => {
    // 乙在溫迪戈右邊 60 px 往左開槍，彈道偏開受擊半徑（HIT_R）外幾個像素：體型變大也不會被擦到
    const miss = (lv) => {
      duel(60, { lv }); setChar(B, 'default');
      B.in.aim = Math.PI + Math.atan2(CFG.HIT_R + 6, 60); run(room, 2);
      const h0 = A.hp; room.debug(B, { cmd: 'kit', w: ['pistol'] }); run(room, 2);
      B.in.bits = IN.FIRE; run(room, 2); B.in.bits = 0; run(room, 15);
      return h0 - A.hp;
    };
    const m0 = miss(0), m4 = miss(4);
    assert(m0 === 0 && m4 === 0, '擦身而過：' + JSON.stringify([m0, m4]));
    setChar(B, 't_tank2');
    return '第 0 級、第 4 級都沒被擦到（受擊半徑都是 ' + CFG.HIT_R + ' px，畫出來 ×' + mods(4).sizeMult + '）';
  });
  await test('死亡後重置：等級、吃掉的人數、生命上限都回到一開始', () => {
    duel(250, { lv: 4 });
    assert(A.hl === 4 && A.maxHp === WE.stats.hp + mods(4).hpAdd, '先到第 4 級');
    hit(A, C, 9999, { dir: 0 }); revive(); run(room, 2);
    assert(A.alive && A.hl === 0 && A.dk === 0 && A.maxHp === WE.stats.hp && A.hp === A.maxHp && CH.hungerOfBits(WE, rowOf(C, A.id)[8]) === 0, '重生後：' + JSON.stringify([A.hl, A.dk, A.maxHp, rowOf(C, A.id)]));
    return '第 4 級 → 死亡 → 第 0 級、上限 ' + A.maxHp;
  });

  // ================================================================== 長桿的判定（V0.44）
  group('戟的判定：整條長桿都打得到');
  // 甲朝右，乙放在 (dx, dy)，出第 step 下（0 刺、2 橫掃），回傳扣了多少
  const poke = (dx, dy, lv, step) => {
    duel(200, { lv }); room.debug(B, { cmd: 'tp', x: LX + dx, y: LY + dy });
    if (step) { A.chainStep = step - 1; A.chainW = A.w; A.chainAt = room.time; }
    const h = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 2); return h - B.hp;
  };
  await test('刺擊：旁邊 10 + 身體半徑以內碰到戟桿就中，再出去一點就打不到；背後打不到；寬度跟著攻擊範圍變大', () => {
    const w0 = HB.shaft / 2 + CFG.PLAYER_R, w4 = HB.shaft / 2 * mods(4).rangeMult + CFG.PLAYER_R;      // 其他角色的身體半徑
    const near0 = [poke(12, w0 - 1, 0), poke(12, -(w0 - 1), 0), poke(20, w0 - 1, 0)], out0 = [poke(12, w0 + 1.5, 0), poke(20, -(w0 + 1.5), 0), poke(-(CFG.PLAYER_R + 3), 0, 0)];
    assert(near0.every((d) => d === HB.damage), '該打中：' + near0); assert(out0.every((d) => d === 0), '不該打中：' + out0);
    const in4 = poke(20, w4 - 1, 4), out4 = poke(20, w4 + 1.5, 4), at0 = poke(20, w4 - 1, 0);
    assert(in4 === HB.damage + mods(4).damageAdd && out4 === 0 && at0 === 0, '第 4 級變寬：' + [in4, out4, at0]);
    return '半寬 ' + w0 + ' → ' + w4 + ' px（含身體 ' + CFG.PLAYER_R + '）';
  });
  await test('橫掃一共 110°，戟桿掃過的地方都算：最邊上再加半條戟桿的寬', () => {
    const half = (HB.arc + HB.chain[2].arc) / 2; assert(half === 55, '角度：' + half * 2);
    const at = (deg, d) => poke(Math.cos(deg * D2R) * d, Math.sin(deg * D2R) * d, 0, 2), slack = Math.asin((HB.shaft / 2 + CFG.PLAYER_R) / 40) / D2R;
    const got = [at(0, 40), at(50, 40), at(-50, 40), at(55 + slack - 3, 40), at(-(55 + slack - 3), 40)], out = [at(55 + slack + 3, 40), at(-(55 + slack + 3), 40)];
    assert(got.every((d) => d === HB.damage) && out.every((d) => d === 0), JSON.stringify([got, out])); return '40 px 遠的人在 ±' + Math.floor(55 + slack) + '° 以內被掃到';
  });
  await test('牆和舉盾照樣擋得住戟桿', () => {
    const real = room.map.lineOfSight; room.map.lineOfSight = () => false; let d; try { d = poke(12, 12, 0); } finally { room.map.lineOfSight = real; } assert(d === 0, '隔著牆：' + d);
    setChar(B, 'wendigo'); room.debug(B, { cmd: 'kit', w: null }); duel(30); B.in.bits = IN.ALT; run(room, 3); const h = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(HB.windup + HB.active) + 2);
    assert(B.hp === h && ev(A, 'hit', (e) => e[1] === B.id && e[8] === 2).length === 1, '舉盾：' + (h - B.hp)); B.in.bits = 0; run(room, 2); setChar(B, 't_tank2');
    return '都是 0';
  });
  await test('毀滅之戟的飛行判定半徑 ' + HU.hitRadius + ' px；第 3 級的衝擊波 80 傷害、半徑 72 px，寒氣一樣大', () => {
    const side = (dy) => { duel(120); room.debug(B, { cmd: 'tp', x: LX + 120, y: LY + dy }); room.debug(A, { cmd: 'cd0' }); A.in.d = 260; const h = B.hp; tap(IN.SKILL); untilEv(A, 'hl', (e) => e[2] === 2, sec(HU.charge) + 60); const d = h - B.hp; run(room, sec(HU.stay + 1.2)); return d; };
    const a = side(13), b = side(15.5); assert(a === HU.damage && b === 0, '離飛行的線 13、15.5 px：' + [a, b]);
    const blast = (off) => { duel(200, { lv: 3 }); room.debug(B, { cmd: 'tp', x: LX + 200, y: LY + off }); room.debug(A, { cmd: 'cd0' }); A.in.d = 200; const h = B.hp; tap(IN.SKILL); untilEv(A, 'hl', (e) => e[2] === 2, sec(HU.charge) + 60); const land = ev(A, 'hl', (e) => e[2] === 2)[0], r = room.frosts.length && room.frosts[room.frosts.length - 1].r, d = h - B.hp; run(room, sec(HU.stay + 1.2)); return [d, land[6], r]; };
    const real = room.map.lineOfSight; room.map.lineOfSight = () => true; let i, o; try { i = blast(74); o = blast(80); } finally { room.map.lineOfSight = real; }
    assert(i.join() === '80,72,72' && o[0] === 0, '衝擊波：' + JSON.stringify([i, o])); return '側面 13 px 中、15.5 px 不中；衝擊波 74 px 吃 ' + i[0];
  });

  // ================================================================== 主動「食人巫術」（E）
  group('主動「食人巫術」（E）');
  await test('第 ' + GN.level + ' 級（吃掉 ' + T[GN.level - 1].at + ' 人）以前按 E 沒有作用，提示還要再吃幾人、不進冷卻', () => {
    setChar(B, 't_tank2'); duel(16, { lv: 3 }); room.debug(A, { cmd: 'cd0' });
    room.debug(A, { cmd: 'hunger', n: 12 });
    tap(IN.SKILL2);
    const e = csA(0)[0];
    assert(e && e[3] === T[GN.level - 1].at - 12 && e[4] === 1, '提示：' + JSON.stringify(e));
    assert(!A.fs && B.hp === 400 && !(A.ccd[GN.uid] > room.time), '沒有抓、沒有冷卻');
    return '吃了 12 人：還差 ' + e[3] + ' 人';
  });
  await test('抓住身前的敵人分 ' + GN.bites + ' 口咬：共造成對方生命上限 ' + GN.hpFrac * 100 + '% ＋ ' + GN.damageAdd + ' 的傷害，自己回 ' + GN.heal * 100 + '%（不加飢餓的 +傷害）', () => {
    setChar(B, 't_tank2'); duel(16, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    room.debug(A, { cmd: 'hp', hp: 60 });
    tap(IN.SKILL2);
    const g1 = csA(1)[0];
    assert(g1 && g1[3] === B.id && g1[4] === 1 && g1[5] === GN.uid, '抓到：' + JSON.stringify(g1));
    assert(A.fs && A.fs.id === 'gnaw' && B.grabbedBy === A.id && rowOf(C, A.id)[7] === ACT.GNAW && (rowOf(C, B.id)[6] & FL.DOWN), '撲倒：' + JSON.stringify([rowOf(C, A.id), rowOf(C, B.id)]));
    near(A.ccd[GN.uid] - room.time, GN.cooldown, 0.1, '冷卻');
    run(room, sec(GN.duration) + 3);
    const want = Math.round(400 * GN.hpFrac) + GN.damageAdd, heal = Math.round(A.maxHp * GN.heal);
    const hits = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id && e[7] === CWS[1]);
    assert(hits.length === GN.bites && 400 - B.hp === want, GN.bites + ' 口共 ' + want + '：' + JSON.stringify([hits.map((e) => e[3]), 400 - B.hp]));
    // 第 3 級起每秒自動恢復 2：啃食的這 1 秒多也會跳一兩次
    assert(csA(7).reduce((s, e) => s + e[3], 0) === heal && A.hp >= 60 + heal && A.hp <= 60 + heal + 2 * (T[2].regen + T[2].calmRegen), '回復 ' + heal + '：' + JSON.stringify([A.hp, csA(7).map((e) => e[3])]));
    const end = csA(2)[0];
    assert(end && end[3] === GN.bites && end[6] === B.id && end[7] === 0 && !A.fs && !B.grabbedBy, '放開：' + JSON.stringify(end));
    return '乙 −' + want + '（' + hits.map((e) => e[3]).join(' + ') + '），甲 +' + heal;
  });
  await test('身前沒有人：撲空，只進 ' + GN.whiffCooldown + ' 秒的短冷卻', () => {
    duel(80, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL2);
    const w = csA(6)[0];
    assert(w && w[3] === 0 && !A.fs, '撲空：' + JSON.stringify(w));
    near(A.ccd[GN.uid] - room.time, GN.whiffCooldown, 0.1, '撲空的冷卻');
    return '撲空，冷卻 ' + GN.whiffCooldown + ' 秒';
  });
  await test('對手正面舉盾也擋不住（V0.8.1：盾只擋子彈和近戰普攻）', () => {
    setChar(B, 'wendigo'); room.debug(B, { cmd: 'kit', w: null });     // 測試指令換角色時會留著原本的拳頭：照角色重新拿武器
    duel(16, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    assert(B.w === WI.halberd, '乙拿著戟與盾：' + B.w);
    B.in.bits = IN.ALT; run(room, 3);
    tap(IN.SKILL2);
    const g = csA(1)[0];
    assert(g && g[3] === B.id && A.fs && !csA(6).length, '舉盾照樣被抓住：' + JSON.stringify([g, csA(6)]));
    untilEv(A, 'cs', (e) => e[1] === A.id && e[2] === 2, sec(GN.duration) + 10);
    const bitten = B.maxHp - B.hp;
    assert(bitten > 0, '照樣被咬：' + B.hp);
    B.in.bits = 0; run(room, 2); setChar(B, 'default');
    return '抓住舉盾的乙，咬掉 ' + bitten;
  });
  await test('咬死對方算食人巫術的擊殺：照樣進食、算進飢餓的人數', () => {
    setChar(B, 'default'); duel(16, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    room.debug(B, { cmd: 'hp', hp: 50 });              // 一次咬掉上限的 80%：先讓乙剩一半的血才咬得死
    const dk0 = A.dk;
    tap(IN.SKILL2); untilEv(A, 'die', (e) => e[1] === B.id, sec(GN.duration) + 5);
    const die = ev(A, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CWS[1], '擊殺事件：' + JSON.stringify(die));
    assert(ev(A, 'eat', (e) => e[1] === A.id && e[2] === B.id).length === 1 && A.dk === dk0 + 1, '進食、人數 +1：' + JSON.stringify([dk0, A.dk]));
    run(room, sec(DV.time) + 2);
    return '擊殺武器代號 ' + die[3] + '，吃掉的人數 ' + dk0 + ' → ' + A.dk;
  });
  await test('啃食中被第三人打暈：中斷放開，對方只吃到已經咬下去的那幾口', () => {
    setChar(B, 't_tank2'); duel(16, { lv: 4, cx: LX - 30, cy: LY }); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL2); run(room, sec(GN.duration * 0.5));
    const got = 400 - B.hp;
    hit(A, C, 1, { dir: 0, stun: 0.5 }); run(room, 2);
    const end = csA(2)[0];
    assert(end && end[7] === 2 && !A.fs && !B.grabbedBy, '中斷：' + JSON.stringify(end));
    run(room, sec(GN.duration));
    assert(400 - B.hp === got && got > 0 && got < Math.round(400 * GN.hpFrac), '只吃到前面幾口：' + got);
    return '咬了 ' + end[3] + ' 口（−' + got + '）就被打斷';
  });

  // ================================================================== 主動「超速進擊」（C）
  group('主動「超速進擊」（C）');
  await test('開啟後自動舉盾、放不下來；正面免疫；別人看得到狀態（旗標）', () => {
    duel(60); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3);
    const s = csA(1)[0];
    assert(s && s[4] === 2 && s[5] === ON.uid && s[3] === ON.duration, '開啟事件：' + JSON.stringify(s));
    run(room, 2);
    assert(A.od && A.blocking && (rowOf(B, A.id)[6] & FL.BLOCK) && (rowOf(B, A.id)[6] & FL.ONSLAUGHT), '沒按右鍵也舉著盾：' + JSON.stringify(rowOf(B, A.id)));
    A.in.bits = IN.ALT; run(room, 3); A.in.bits = 0; run(room, 3);
    assert(A.blocking, '按一下右鍵再放開，盾還是舉著');
    const hp0 = A.hp; hit(A, B, 40, { dir: Math.PI, kb: 300, stun: 0.5 });
    assert(A.hp === hp0 && A.kvx === 0, '正面免疫');
    near(A.snap.me.od, ON.duration - (room.time - (A.od.until - ON.duration)), 0.1, '快照的剩餘秒數');
    assert(A.snap.me.odu === ON.uid, '快照的技能編號');
    return '盾一直舉著，快照剩 ' + A.snap.me.od + ' 秒';
  });
  await test('移速在自己的基礎上 +' + Math.round((ON.moveMult - 1) * 100) + '%，舉盾的減速不算；跟飢餓第 3 級的移速疊乘', () => {
    duel(250); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, 1);
    const v = walk1s();
    near(v, WE.stats.speed * ON.moveMult, 3, '超速進擊中走 1 秒');
    duel(250, { lv: 3 }); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, 1);
    const v3 = walk1s();
    near(v3, WE.stats.speed * ON.moveMult * mods(3).rushMult, 3, '第 3 級 + 超速進擊');
    return '1 秒走 ' + v.toFixed(1) + ' px（平常 ' + WE.stats.speed + '、舉盾 ' + (WE.stats.speed * HB.braceMoveMult) + '）；第 3 級 ' + v3.toFixed(1);
  });
  await test('期間按攻擊鍵改成盾擊：' + ON.bashDamage + ' 傷害並擊退；每 ' + ON.bashCooldown + ' 秒一下；揮擊事件多一欄「盾擊」', () => {
    setChar(B, 't_tank2'); duel(20); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, 2); clearAll(room);
    const b0 = B.hp, bx = B.x;
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(ON.bashWindup + ON.bashActive) + 3);
    const sw = ev(A, 'sw', (e) => e[1] === A.id)[0], h1 = ev(A, 'hit', (e) => e[1] === B.id && e[2] === A.id)[0];
    assert(sw && sw[5] === 1, '盾擊的揮擊事件：' + JSON.stringify(sw));
    assert(b0 - B.hp === ON.bashDamage && h1 && h1[7] === CWS[2], '傷害與武器代號：' + JSON.stringify([b0 - B.hp, h1]));
    run(room, 8);
    const pushed = B.x - bx;
    assert(pushed > 10, '被擊退：' + pushed.toFixed(1));
    assert(A.od && A.blocking, '盾擊時盾還是舉著');
    // 按住攻擊鍵：間隔是 bashCooldown
    room.debug(B, { cmd: 'tp', x: LX + 20, y: LY }); run(room, 1); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(2)); A.in.bits = 0;
    const n = ev(A, 'sw', (e) => e[1] === A.id && e[5] === 1).length, want = Math.floor(2 / ON.bashCooldown);
    assert(n >= want - 1 && n <= want + 1, '2 秒內盾擊 ' + n + ' 下（約 ' + want + '）');
    return '乙 −' + ON.bashDamage + '、被推 ' + pushed.toFixed(0) + ' px；2 秒 ' + n + ' 下';
  });
  await test('盾擊也吃飢餓的效果（第 4 級傷害 +' + mods(4).damageAdd + '、範圍 ×' + mods(4).rangeMult + '）', () => {
    setChar(B, 't_tank2'); duel(20, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, 2);
    const b0 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(ON.bashWindup + ON.bashActive) + 3);
    assert(b0 - B.hp === ON.bashDamage + mods(4).damageAdd, '傷害：' + (b0 - B.hp));
    const d = Math.floor(ON.bashRange * mods(4).rangeMult + CFG.PLAYER_R) - 1;
    assert(d > ON.bashRange + CFG.PLAYER_R, '測的距離要在原本的範圍外');
    room.debug(B, { cmd: 'tp', x: LX + d, y: LY }); run(room, sec(ON.bashCooldown / mods(4).attackSpeedMult));
    const b1 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(ON.bashWindup + ON.bashActive) + 3);
    assert(b1 - B.hp === ON.bashDamage + mods(4).damageAdd, d + ' px 也撞得到：' + (b1 - B.hp));
    return '盾擊 ' + (b0 - B.hp) + '，' + d + ' px 撞得到';
  });
  await test('盾擊的判定（V0.64.7）：30 px、180°；前方偏 70°、正前方 33 px 都撞得到，偏 110°、50 px 撞不到', () => {
    assert(ON.bashRange === 30 && ON.bashArc === 180 && ON.bashActive === 0.14, '設定');
    const at = (d, deg) => {
      setChar(B, 't_tank2'); duel(20); room.debug(A, { cmd: 'cd0' }); tap(IN.SKILL3); run(room, 2);
      room.debug(A, { cmd: 'tp', x: LX, y: LY }); room.debug(B, { cmd: 'tp', x: LX + Math.cos(deg * Math.PI / 180) * d, y: LY + Math.sin(deg * Math.PI / 180) * d }); run(room, 2);
      const b0 = B.hp; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(ON.bashWindup + ON.bashActive) + 3); return b0 - B.hp;
    };
    assert(at(18, 70) === ON.bashDamage && at(18, -70) === ON.bashDamage, '偏 70° 沒撞到'); assert(at(33, 0) === ON.bashDamage, '33 px 沒撞到');
    assert(at(18, 110) === 0, '偏 110° 不該撞到'); assert(at(50, 0) === 0, '50 px 不該撞到');
    return '18 px 處撞得到的最大角度：' + [50, 60, 70, 75, 80, 85, 90, 100].filter((g) => at(18, g) > 0).pop() + '°；正前方最遠 ' + [30, 34, 38, 42, 46].filter((d) => at(d, 0) > 0).pop() + ' px';
  });
  await test('期間不能放其他技能（Q 毀滅之戟、E 食人巫術）；投擲物照丟', () => {
    setChar(B, 't_tank2'); duel(16, { lv: 4 }); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, 2); clearAll(room);
    tap(IN.SKILL); run(room, 3); tap(IN.SKILL2); run(room, 3);
    assert(!A.hw && !A.fs && !csA(5).length && !csA(1).length && !csA(6).length, 'Q、E 沒有作用：' + JSON.stringify(A.evs.filter((e) => e[0] === 'cs')));
    const n0 = A.thr.n; A.in.d = 80; tap(IN.THROW); run(room, 3);
    assert(A.thr.n === n0 - 1, '投擲物照丟：' + JSON.stringify([n0, A.thr.n]));
    return 'Q、E 按了沒反應，投擲物剩 ' + A.thr.n;
  });
  await test(ON.duration + ' 秒後自動結束、這時才開始 ' + ON.cooldown + ' 秒冷卻；結束後盾放下來', () => {
    duel(250); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3);
    const t0 = room.time;
    untilEv(A, 'cs', (e) => e[1] === A.id && e[2] === 2, sec(ON.duration) + 10);
    near(room.time - t0, ON.duration, 0.1, '持續時間');
    const end = csA(2)[0];
    assert(end && end[3] === 0 && end[5] === ON.uid, '結束事件：' + JSON.stringify(end));
    run(room, 2);
    assert(!A.od && !A.blocking && !(rowOf(B, A.id)[6] & FL.ONSLAUGHT), '盾放下來');
    near(A.ccd[ON.uid] - room.time, ON.cooldown - 2 / TICK, 0.1, '冷卻從結束算');
    clearAll(room); tap(IN.SKILL3);
    assert(!A.od, '冷卻中按 C 沒有作用');
    return ON.duration + ' 秒後結束，冷卻還剩 ' + (A.ccd[ON.uid] - room.time).toFixed(1) + ' 秒';
  });
  await test('期間被打死：立刻結束、開始冷卻；重生後是一般狀態', () => {
    duel(60); room.debug(A, { cmd: 'cd0' });
    tap(IN.SKILL3); run(room, sec(1));
    hit(A, B, 9999, { dir: 0 }); run(room, 1);
    const end = csA(2)[0];
    assert(!A.alive && !A.od && end && end[3] === 1, '死亡時結束：' + JSON.stringify(end));
    near(A.ccd[ON.uid] - room.time, ON.cooldown, 0.1, '冷卻');
    revive(); run(room, 2);
    assert(A.alive && !A.od && !A.blocking, '重生後沒有超速進擊');
    return '死亡時結束，冷卻 ' + ON.cooldown + ' 秒';
  });

  // ================================================================== 電腦對手
  group('電腦對手');
  await test('電腦溫迪戈：會開超速進擊撞人；飢餓第 4 級時會用食人巫術', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'vampire' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    bp.socket = null; bp.bot = true;
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(); } };
    const ln = H.finder(r.map).lane(330);
    const keep = (d) => () => { t.hp = Math.max(t.hp, 90); t.invulnUntil = 0; t.grabImmuneUntil = 0; t.x = d === null ? bp.x + 14 : ln.x + 50 + d; t.y = d === null ? bp.y : ln.y; t.kvx = 0; t.kvy = 0; };
    const used = () => new Set(evs.filter((e) => e[0] === 'cs' && (e[2] === 1 || e[2] === 6)).map((e) => e[5]));
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 50, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 150, y: ln.y });
    // 1. 中距離：會開超速進擊衝過去盾擊
    step(sec(8), keep(100));
    const u1 = used(), bashes = evs.filter((e) => e[0] === 'sw' && e[5] === 1).length;
    assert(u1.has(ON.uid), '要開超速進擊：' + JSON.stringify(Array.from(u1)));
    // 2. 第 4 級、貼身：會用食人巫術
    evs.length = 0; r.debug(bp, { cmd: 'hunger', n: T[GN.level - 1].at, full: true }); r.debug(bp, { cmd: 'cd0' });
    step(sec(8), () => { keep(null)(); if (bp.od) bp.od.until = Math.min(bp.od.until, r.time); });
    const u2 = used();
    assert(u2.has(GN.uid), '第 4 級要用食人巫術：' + JSON.stringify(Array.from(u2)));
    return '超速進擊（盾擊 ' + bashes + ' 下）、食人巫術都用了';
  });

  finish();
})();
