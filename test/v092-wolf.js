'use strict';
/*
 * PIXEL ARENA - 角色「狼之時刻」（V0.9.2，先做成測試用角色）的測試
 *
 * 和 test/v091-carrion.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 wolf、shared/weapons.js 的 brawl），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:wolf
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const Tall = require('../public/js/tall.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT, SKILLS, FIST_SKILL_BASE } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, FL = CFG.FL, PR = CFG.PLAYER_R;
const WF = CH.get('wolf');
const BRAWL = WEAPONS[WI.brawl];
const DASH = WF.skills[0], ROAR = WF.skills[1], ASLT = WF.skills[2], PC = WF.pierce, RL = WF.rally;
const KICK = BRAWL.chain[2];

CH.define({ id: 't_tank92', name: '測試厚血', stats: { hp: 300 }, weapons: ['bat'] });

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
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);

(async () => {
  console.log('PIXEL ARENA 角色「狼之時刻」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地，也有薄掩體
  const A = join(room, '狼'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if ((Math.abs(y - OY) > 300 || Math.abs(x - OX) > 600) && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p) => place(room, p, far.x, far.y, 0));
  const tank = (...ps) => ps.forEach((p) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id: 't_tank92' }); room.debug(p, { cmd: 'kit', w: null }); });
  room.debug(A, { cmd: 'char', id: 'wolf' }); room.debug(A, { cmd: 'kit', w: null });
  tank(B, C, D);
  run(room, 2);

  // ================================================================== 設定檔與開關
  group('設定檔與開關');
  await test('狼之時刻先做成測試用角色：加在清單最後（編號固定），預設不出現、不能放進配置；打開開關才選得到', () => {
    assert(WF.idx === 9 && CH.at(9) === WF && CH.list.length - 1 >= 9, '編號：' + WF.idx);
    assert(WF.test === true && WF.name === '狼之時刻' && !WF.npc && !WF.retired, '測試用：' + JSON.stringify([WF.test, WF.name]));
    assert(CH.testEnabled === false && !CH.visible().some((c) => c.id === 'wolf') && !CH.allowed('wolf'), '開關預設關閉');
    assert(Loadout.normalize({ c: 'wolf' }).c === CH.defaultId && Loadout.normalize({ c: 'wolf' }, { testChars: true }).c === 'wolf', '配置');
    CH.enableTest(true);
    const on = CH.visible().some((c) => c.id === 'wolf');
    CH.enableTest(false);
    assert(on, '打開開關後選單有狼之時刻');
    const order = CH.list.slice(0, 9).map((c) => c.id).join();
    assert(order === 'default,blade,vampire,wendigo,lich,zombie,infected,carrion,scavenger', '前面的編號不能動：' + order);
    return '編號 9；開關打開才選得到';
  });
  await test('數值：生命 250、移速 +20%；武器只有拳腳（近戰）；被動「狼之時刻」「熱身完畢」；技能 Q 超速、E 恐嚇、C 暗黑強襲', () => {
    assert(A.chr.id === 'wolf' && A.maxHp === 250 && WF.stats.hp === 250, '生命：' + A.maxHp);
    near(WF.stats.speed / CH.get(CH.baseId).stats.speed, 1.2, 0.001, '移速倍率');
    assert(A.slots.length === 1 && A.slots[0] === WI.brawl && A.w === WI.brawl, '武器：' + A.slots);
    assert(BRAWL.type === 'melee' && BRAWL.charOnly === 'wolf' && BRAWL.chain.length === 3 && KICK.kick && KICK.kb > 1, '拳腳的設定');
    assert(PC && PC.armor && PC.shield && PC.noStun && PC.name === '狼之時刻', '被動 pierce：' + JSON.stringify(PC));
    assert(RL && RL.uses === 1 && RL.heal === 0.1 && RL.invuln === 1 && RL.name === '熱身完畢', '被動 rally：' + JSON.stringify(RL));
    assert(WF.skills.map((k) => k.kind).join() === 'dash,intimidate,assault', '技能：' + WF.skills.map((k) => k.kind));
    assert(WF.skills.map((k) => k.name).join() === '超速,恐嚇,暗黑強襲' && WF.skills.map((k) => k.key).join('') === 'QEC', '名稱與鍵');
    assert(WF.look.tall && WF.look.head === 'wolf' && WF.look.cig && WF.look.pockets && WF.look.shirt && WF.look.vest && WF.look.pants, '外觀的欄位');
    const all = Object.keys(FL).map((k) => FL[k]);
    assert(new Set(all).size === all.length && all.every((v) => v > 0 && v < 2147483648) && FL.MUTE === 1073741824, '旗標位元不重複、不超過 31 位');
    return BRAWL.damage + ' 傷害／' + BRAWL.cooldown + ' 秒';
  });
  await test('移動速度比基礎體格快 20%', () => {
    const ln = Fd.lane(200);
    farAway(B, C, D);
    place(room, A, ln.x + 10, ln.y, 0);
    A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    const dx = A.x - (ln.x + 10);
    near(dx, WF.stats.speed * BRAWL.moveMult, 4, '一秒走的距離');
    return Math.round(dx) + ' px／秒（基礎 ' + CH.get(CH.baseId).stats.speed + '）';
  });

  // ================================================================== 拳腳
  group('拳腳：拳、拳、踢三段連擊');
  await test('按住攻擊：左拳、右拳、踢。前兩下各 ' + BRAWL.damage + '，第三下比較痛、把人踢退；踢完收腿比較慢', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 14, OY, Math.PI);
    run(room, 2); clearAll(room);
    const at = [], pos = [];
    let seen = 0;
    A.in.bits = IN.FIRE;
    run(room, sec(1.5), () => { const n = ev(A, 'sw', (e) => e[1] === A.id).length; while (seen < n) { at.push(room.tick); pos.push(B.x); seen++; } });
    A.in.bits = 0; run(room, sec(0.4));
    const sw = ev(A, 'sw', (e) => e[1] === A.id), hits = hitsOn(A, B.id, (e) => e[2] === A.id);
    assert(sw.length >= 4 && sw.slice(0, 4).map((e) => e[3]).join() === '0,1,2,0', '連段：' + sw.map((e) => e[3]));
    assert(sw[2][4] === 1 && sw[0][4] === 0 && sw[1][4] === 0, '第三下是收尾');
    assert(hits.length >= 3 && hits[0][3] === BRAWL.damage && hits[1][3] === BRAWL.damage, '前兩拳的傷害：' + hits.map((e) => e[3]));
    const kickDmg = Math.round(BRAWL.damage * KICK.dmg);
    assert(hits[2][3] === kickDmg && kickDmg > BRAWL.damage, '踢擊的傷害：' + hits[2][3] + '（預期 ' + kickDmg + '）');
    // 踢退：第三下之後 B 被踢開的距離比前兩拳大很多
    const d12 = pos[2] - pos[0], d3 = (pos[3] === undefined ? B.x : pos[3]) - pos[2];
    assert(d3 > 22 && d3 > d12 * 2, '踢退：前兩拳一共 ' + d12.toFixed(1) + ' px，踢擊 ' + d3.toFixed(1) + ' px');
    const g12 = at[1] - at[0], g34 = at[3] - at[2];
    assert(g34 > g12 && g34 >= sec(BRAWL.cooldown * KICK.cd) - 1, '踢完的間隔：' + g12 + ' → ' + g34 + ' tick');
    return '傷害 ' + hits.slice(0, 3).map((e) => e[3]).join('、') + '；踢退 ' + Math.round(d3) + ' px；間隔 ' + g12 + ' → ' + g34 + ' tick';
  });
  await test('踢擊打得比拳遠：站在拳打不到、踢得到的地方，只有第三下打中', () => {
    const gap = BRAWL.range + PR + 3;                    // 拳的距離 + 3 px
    assert(gap < BRAWL.range + KICK.range + PR, '設定：踢擊要比拳遠');
    place(room, A, OX, OY, 0); place(room, B, OX + gap, OY, Math.PI);
    run(room, 2); clearAll(room);
    let n = 0;
    A.in.bits = IN.FIRE | IN.LEFT;                       // 邊往後走邊打：收尾不會往前踏（位置由下面固定）
    run(room, sec(BRAWL.cooldown * 2 + 0.2), () => { A.x = OX; A.y = OY; A.kvx = 0; B.x = OX + gap; B.kvx = 0; n = ev(A, 'sw', (e) => e[1] === A.id).length; });
    A.in.bits = 0; run(room, 4);
    const hits = hitsOn(A, B.id, (e) => e[2] === A.id);
    assert(n === 3, '出了三下：' + n);
    assert(hits.length === 1 && hits[0][3] === Math.round(BRAWL.damage * KICK.dmg), '只有踢擊打中：' + JSON.stringify(hits.map((e) => e[3])));
    return '距離 ' + gap + ' px：只有第三下打中';
  });

  // ================================================================== 被動「狼之時刻」
  group('被動「狼之時刻」：攻擊無視防禦（護甲、盾牌），自己不會被暈眩');
  await test('無視護甲：護甲 60 的人被打，護甲一點都沒少、生命照扣；別的角色打同一個人，護甲會吸收', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 14, OY, Math.PI);
    place(room, C, OX, OY + 60, 0); place(room, D, OX + 16, OY + 60, Math.PI);
    room.debug(B, { cmd: 'armor', v: 60 }); room.debug(D, { cmd: 'armor', v: 60 });
    run(room, 2); clearAll(room);
    const hp0 = B.hp, dhp0 = D.hp;
    tap(room, A, IN.FIRE); tap(room, C, IN.FIRE); run(room, sec(0.4));
    const h = hitsOn(A, B.id, (e) => e[2] === A.id)[0], hc = hitsOn(C, D.id, (e) => e[2] === C.id)[0];
    assert(h && h[3] === BRAWL.damage && h[12] === 0 && B.armor === 60 && hp0 - B.hp === BRAWL.damage, '狼的一拳：' + JSON.stringify([h && h[3], h && h[12], B.armor, hp0 - B.hp]));
    assert(hc && hc[12] > 0 && D.armor < 60 && dhp0 - D.hp < hc[3], '對照組（球棍）：護甲吸收 ' + (hc && hc[12]));
    return '狼：護甲 60 → ' + B.armor + '、生命 −' + (hp0 - B.hp) + '；球棍：護甲吸收 ' + hc[12];
  });
  await test('無視盾牌：正面舉著防暴盾照樣吃滿傷害（結果不是「被盾擋下」）；別的角色打會被擋', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 14, OY, Math.PI);
    place(room, C, OX, OY + 60, 0); place(room, D, OX + 16, OY + 60, Math.PI);
    room.debug(B, { cmd: 'kit', w: ['shield'] }); room.debug(D, { cmd: 'kit', w: ['shield'] });
    B.in.bits = IN.ALT; D.in.bits = IN.ALT; B.in.aim = Math.PI; D.in.aim = Math.PI;
    run(room, 4); clearAll(room);
    assert(B.blocking && D.blocking, '兩個人都舉著盾');
    tap(room, A, IN.FIRE); tap(room, C, IN.FIRE); run(room, sec(0.4));
    const h = hitsOn(A, B.id, (e) => e[2] === A.id)[0], hc = ev(C, 'hit', (e) => e[1] === D.id && e[2] === C.id)[0];
    B.in.bits = 0; D.in.bits = 0;
    assert(h && h[3] === BRAWL.damage && h[8] === 1, '狼的一拳：' + JSON.stringify(h && [h[3], h[8]]));
    assert(hc && hc[8] === 2 && hc[3] < WEAPONS[WI.bat].damage, '對照組（球棍）被盾擋下：' + JSON.stringify(hc && [hc[3], hc[8]]));
    return '狼打盾 ' + h[3] + '（滿傷害）；球棍打盾 ' + hc[3];
  });
  await test('溫迪戈正面舉盾對近戰免疫，狼照樣打得進去；硬血甲冑也不吸收', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 14, OY, Math.PI);
    place(room, C, OX, OY + 60, 0); place(room, D, OX + 16, OY + 60, Math.PI);
    for (const p of [B, D]) { p.testW = null; room.debug(p, { cmd: 'char', id: 'wendigo' }); room.debug(p, { cmd: 'kit', w: null }); p.in.bits = IN.ALT; p.in.aim = Math.PI; }
    run(room, 4); clearAll(room);
    assert(B.blocking && D.blocking && B.w === WI.halberd, '兩個溫迪戈都舉著盾');
    tap(room, A, IN.FIRE); tap(room, C, IN.FIRE); run(room, sec(0.4));
    const h = hitsOn(A, B.id, (e) => e[2] === A.id)[0], hc = ev(C, 'hit', (e) => e[1] === D.id && e[2] === C.id)[0];
    B.in.bits = 0; D.in.bits = 0;
    assert(h && h[3] === BRAWL.damage && h[8] === 1, '狼打溫迪戈的盾：' + JSON.stringify(h && [h[3], h[8]]));
    assert(hc && hc[3] === 0 && hc[8] === 2, '對照組（球棍）：' + JSON.stringify(hc && [hc[3], hc[8]]));
    // 硬血甲冑（吸血鬼的杯中滿溢）：特殊護甲條也不吸收
    tank(D); room.debug(B, { cmd: 'char', id: 'vampire' }); room.debug(B, { cmd: 'kit', w: null });
    place(room, A, OX, OY, 0); place(room, B, OX + 14, OY, Math.PI);
    room.debug(B, { cmd: 'blood', n: 95 }); run(room, 2);
    const hb0 = B.hb, hp0 = B.hp; clearAll(room);
    assert(hb0 > 0, '吸血鬼有硬血甲冑：' + hb0);
    tap(room, A, IN.FIRE); run(room, sec(0.3));
    const hv = hitsOn(A, B.id, (e) => e[2] === A.id)[0];
    assert(hv && B.hb === hb0 && hp0 - B.hp === hv[3] && hv[12] === 0, '硬血甲冑：' + JSON.stringify([hb0, B.hb, hp0 - B.hp, hv && hv[3]]));
    tank(B);
    return '溫迪戈的盾：' + h[3] + ' 傷害；硬血甲冑 ' + hb0 + ' → ' + B.hb;
  });
  await test('自己不會被暈眩：被鐵鎚打中不暈（照樣被擊退）；別的角色會暈', () => {
    const HAM = WEAPONS[WI.hammer];
    assert(HAM.stun > 0, '鐵鎚會暈');
    place(room, A, OX + 16, OY, Math.PI); place(room, C, OX, OY, 0);
    place(room, B, OX + 16, OY + 60, Math.PI); place(room, D, OX, OY + 60, 0);
    room.debug(C, { cmd: 'kit', w: ['hammer'] }); room.debug(D, { cmd: 'kit', w: ['hammer'] });
    run(room, 2); clearAll(room);
    tap(room, C, IN.FIRE); tap(room, D, IN.FIRE);
    let aStun = false, bStun = false, aMoved = 0;
    const ax0 = A.x;
    run(room, sec(0.6), () => { if (room.time < A.stunUntil) aStun = true; if (room.time < B.stunUntil) bStun = true; aMoved = Math.max(aMoved, A.x - ax0); });
    const h = hitsOn(C, A.id, (e) => e[2] === C.id)[0];
    assert(h && h[3] === HAM.damage, '鐵鎚打中狼：' + JSON.stringify(h));
    assert(!aStun && !(A.snap && (rowOf(A)[6] & FL.STUN)), '狼不會暈');
    assert(bStun, '對照組會暈');
    assert(aMoved > 10, '狼照樣被擊退：' + aMoved.toFixed(1));
    tank(C, D);
    return '鐵鎚（暈 ' + HAM.stun + ' 秒）：狼沒暈、被打退 ' + Math.round(aMoved) + ' px';
  });

  // ================================================================== 被動「熱身完畢」
  group('被動「熱身完畢」：第一次受到致命傷害時不會死');
  await test('致命傷害：不會死，生命回到上限的 10%，無敵 1 秒（這 1 秒打不到）；1 秒後再受到致命傷害就死', () => {
    farAway(B, D);
    place(room, A, OX + 16, OY, Math.PI); place(room, C, OX, OY, 0);
    run(room, 2);
    assert(A.snap.me.ry === RL.uses, '快照：還剩 ' + A.snap.me.ry + ' 次');
    room.debug(A, { cmd: 'hp', hp: 20 });
    clearAll(room);
    tap(room, C, IN.FIRE); run(room, sec(0.25));
    const keep = Math.round(A.maxHp * RL.heal), ry = ev(A, 'ry', (e) => e[1] === A.id)[0];
    assert(A.alive && A.hp === keep, '沒死，生命 ' + A.hp + '（預期 ' + keep + '）');
    assert(ry && ry[2] === keep && ry[3] === RL.invuln && ry[4] === C.id, '事件：' + JSON.stringify(ry));
    assert(A.ry === 1 && A.snap.me.ry === 0 && A.snap.me.wu > 0 && (rowOf(A)[6] & FL.INVULN), '用掉一次、無敵中');
    // 無敵的 1 秒：再打也沒用（自己出手也不會提早結束）
    clearAll(room);
    room.debug(A, { cmd: 'tp', x: OX + 16, y: OY, aim: Math.PI });      // 被打退了：放回丙的面前
    A.in.aim = Math.PI; tap(room, A, IN.FIRE);
    C.in.bits = IN.FIRE; run(room, sec(0.3)); C.in.bits = 0; run(room, sec(0.2));      // 丙再揮一下（還在無敵的 1 秒裡）
    const blocked = ev(C, 'hit', (e) => e[1] === A.id && e[2] === C.id);
    assert(blocked.length >= 1 && blocked.every((e) => e[8] === 3 && e[3] === 0) && A.hp === keep, '無敵中打不到：' + JSON.stringify(blocked.map((e) => [e[3], e[8]])));
    // 1 秒過後：再受到致命傷害就死
    run(room, sec(0.5)); clearAll(room);
    room.debug(A, { cmd: 'tp', x: OX + 16, y: OY, aim: Math.PI });
    assert(!(rowOf(A)[6] & FL.INVULN), '無敵結束');
    C.in.bits = IN.FIRE; run(room, sec(1.2)); C.in.bits = 0;
    assert(!A.alive && ev(A, 'die', (e) => e[1] === A.id).length === 1 && ev(A, 'ry').length === 0, '第二次就死了：' + JSON.stringify([A.alive, A.hp, A.x - C.x, ev(A, 'die').length, ev(A, 'ry').length, ev(C, 'sw').length, ev(C, 'hit').map((e) => [e[1], e[3], e[8]])]));
    return '20 生命挨 ' + WEAPONS[WI.bat].damage + ' → 剩 ' + keep + '，無敵 ' + RL.invuln + ' 秒；之後照樣會死';
  });
  await test('固定傷害、一下打掉全部生命一樣擋得住；重生後補滿', () => {
    place(room, A, OX + 16, OY, Math.PI); place(room, C, OX, OY, 0);
    run(room, 2);
    assert(A.alive && A.ry === 0 && A.snap.me.ry === RL.uses && A.hp === A.maxHp, '重生後補滿：' + JSON.stringify([A.ry, A.hp]));
    clearAll(room);
    room.damage(A, C, 99999, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, pure: true, pierce: true, nocrit: true });
    run(room, 1);
    assert(A.alive && A.hp === Math.round(A.maxHp * RL.heal) && ev(A, 'ry').length === 1, '固定傷害：' + A.hp);
    run(room, sec(RL.invuln + 0.1));
    room.damage(A, C, 99999, { kind: 'skill', w: W.weaponConfig.charSkillW, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, pure: true, pierce: true, nocrit: true });
    run(room, 1);
    assert(!A.alive, '第二次死了');
    return '滿血挨 99999 固定傷害 → 剩 ' + Math.round(WF.stats.hp * RL.heal);
  });

  // ================================================================== Q 超速
  group('Q「超速」：加強版的超速，可以連衝兩次');
  await test('比原本的超速衝得遠、傷害高；沒撞到人衝滿 ' + DASH.distance + ' px', () => {
    assert(DASH.distance > SKILLS.rush.distance && DASH.damage > FIST_SKILL_BASE * SKILLS.rush.damageMult && DASH.again === 1, '設定');
    const ln = Fd.lane(DASH.distance + 40);
    farAway(B, C, D);
    place(room, A, ln.x + 10, ln.y, 0);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL);
    let act = 0;
    run(room, sec(DASH.distance / DASH.speed + 0.2), () => { const r = rowOf(A); if (r && r[7]) act = r[7]; });
    near(A.x - (ln.x + 10), DASH.distance, 5, '衝刺距離');
    const cs = ev(A, 'cs', (e) => e[1] === A.id);
    assert(cs.length === 2 && cs[0][2] === 1 && cs[0][3] === 0 && cs[1][2] === 2 && cs[0][5] === DASH.uid, '事件：' + JSON.stringify(cs));
    assert(act === ACT.RUSH, '動作代號：' + act);
    return '衝 ' + Math.round(A.x - ln.x - 10) + ' px（原本的超速 ' + SKILLS.rush.distance + '）';
  });
  await test('連衝兩次：衝完 ' + DASH.againWindow + ' 秒內可以再按一次（不用等冷卻），第三次就要等冷卻；冷卻從最後一次開始算', () => {
    const ln = Fd.lane(DASH.distance + 40);
    place(room, A, ln.x + 10, ln.y, 0);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL); run(room, sec(DASH.distance / DASH.speed + 0.1));
    const x1 = A.x;
    assert(A.rd && A.rd.left === 1 && A.snap.me.dg && A.snap.me.dg[0] === DASH.uid && A.snap.me.dg[2] === 1 && A.snap.me.cds[0] === 0, '可以再衝：' + JSON.stringify(A.snap.me.dg) + ' cds ' + A.snap.me.cds);
    run(room, sec(1));
    A.in.aim = Math.PI; run(room, 1);                    // 轉身往回衝
    tap(room, A, IN.SKILL); run(room, sec(DASH.distance / DASH.speed + 0.1));
    near(x1 - A.x, DASH.distance, 5, '第二次衝刺');
    const starts = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1);
    assert(starts.length === 2 && starts[1][3] === 1, '第二次的事件：' + JSON.stringify(starts));
    assert(!A.rd && !A.snap.me.dg, '不能再衝了');
    const cd = A.snap.me.cds[0];
    near(cd, DASH.cooldown - DASH.distance / DASH.speed - 0.1, 0.25, '冷卻（從第二次衝出去開始算）');
    const x2 = A.x;
    tap(room, A, IN.SKILL); run(room, sec(0.4));
    assert(Math.abs(A.x - x2) < 1 && ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1).length === 2, '第三次：冷卻中');
    return '兩次各 ' + DASH.distance + ' px；第二次之後冷卻 ' + cd.toFixed(1) + ' 秒';
  });
  await test('過了 ' + DASH.againWindow + ' 秒沒再衝：機會沒了，冷卻從第一次開始算', () => {
    const ln = Fd.lane(DASH.distance + 40);
    place(room, A, ln.x + 10, ln.y, 0);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL);
    const t0 = room.time;
    run(room, sec(DASH.distance / DASH.speed + DASH.againWindow + 0.2));
    assert(!A.rd && !A.snap.me.dg, '機會沒了');
    near(A.snap.me.cds[0], DASH.cooldown - (room.time - t0), 0.2, '冷卻');
    const x1 = A.x;
    tap(room, A, IN.SKILL); run(room, sec(0.4));
    assert(Math.abs(A.x - x1) < 1, '不能衝');
    return '冷卻還剩 ' + A.snap.me.cds[0].toFixed(1) + ' 秒';
  });
  await test('撞到第一名敵人：' + DASH.damage + ' 傷害、擊飛、停下來；馬上再衝一次又撞一次', () => {
    const ln = Fd.lane(DASH.distance * 2);
    farAway(C, D);
    place(room, A, ln.x + 10, ln.y, 0); place(room, B, ln.x + 80, ln.y, Math.PI);
    run(room, 2); clearAll(room);
    const hp0 = B.hp, bx0 = B.x;
    tap(room, A, IN.SKILL); run(room, 6);
    const h1 = hitsOn(A, B.id, (e) => e[2] === A.id);
    assert(h1.length === 1 && h1[0][3] === DASH.damage && h1[0][7] === W.weaponConfig.charSkillWs[0], '第一次撞到：' + JSON.stringify(h1.map((e) => [e[3], e[7]])));
    assert(!A.dash && A.x < bx0 && A.rd, '撞到就停：' + A.x.toFixed(1));
    tap(room, A, IN.SKILL);                              // 還在上一次的硬直裡也按得出來
    run(room, sec(0.6));
    const h2 = hitsOn(A, B.id, (e) => e[2] === A.id);
    assert(h2.length === 2 && hp0 - B.hp === DASH.damage * 2, '再衝一次又撞到：' + JSON.stringify(h2.map((e) => e[3])) + '，生命 −' + (hp0 - B.hp));
    assert(B.x - bx0 > 40, '被撞飛：' + (B.x - bx0).toFixed(1));
    return '兩次各 ' + DASH.damage + '，乙被撞飛 ' + Math.round(B.x - bx0) + ' px';
  });

  // ================================================================== E 恐嚇
  group('E「恐嚇」：範圍內的敵人 ' + ROAR.duration + ' 秒內不能使用技能');
  const tw = Fd.thinWall(60);
  await test('震懾半徑 ' + ROAR.radius + ' px 內的敵人（穿牆），外面的不受影響；不造成傷害', () => {
    place(room, A, tw.r.x - 30, tw.cy, 0);
    place(room, B, tw.r.x - 55, tw.cy, 0);                // 身邊
    place(room, C, tw.r.x + tw.r.w + 30, tw.cy, 0);      // 牆的另一邊
    place(room, D, far.x, far.y, 0);                      // 很遠
    assert(!map.lineOfSight(A.x, A.y, C.x, C.y) && Math.hypot(C.x - A.x, C.y - A.y) < ROAR.radius, '丙在牆後、範圍內');
    run(room, 2); clearAll(room);
    const hp = [B.hp, C.hp];
    tap(room, A, IN.SKILL2); run(room, 2);
    const cs = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(cs && cs[3] === 2 && cs[5] === ROAR.uid, '事件：' + JSON.stringify(cs));
    assert(B.mute && C.mute && !D.mute, '被震懾的人');
    assert((rowOf(A, B.id)[6] & FL.MUTE) && !(rowOf(A)[6] & FL.MUTE), '旗標');
    assert(ev(B, 'mu', (e) => e[1] === B.id && e[3] === A.id).length === 1 && B.snap.me.mu > ROAR.duration - 0.3, '通知本人：' + B.snap.me.mu);
    assert(B.hp === hp[0] && C.hp === hp[1] && ev(A, 'hit').length === 0, '不造成傷害');
    near(A.snap.me.cds[1], ROAR.cooldown, 0.3, '冷卻');
    run(room, sec(ROAR.duration + 0.1));
    assert(!B.mute && !C.mute && !(rowOf(A, B.id)[6] & FL.MUTE), '時間到就解除');
    return '震懾 2 人（一個在牆後），' + ROAR.duration + ' 秒後解除';
  });
  await test('被震懾的人放不出技能（Q、C 都按不出來），普通攻擊照常；時間到就能放', () => {
    farAway(C, D);
    B.testW = null; room.debug(B, { cmd: 'char', id: 'wendigo' }); room.debug(B, { cmd: 'kit', w: null });
    place(room, A, OX, OY, 0); place(room, B, OX + 50, OY, Math.PI);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2); run(room, 2);
    assert(B.mute, '乙被震懾');
    tap(room, B, IN.SKILL); run(room, 3);                 // Q 毀滅之戟
    tap(room, B, IN.SKILL3); run(room, 3);                // C 超速進擊
    assert(!B.hw && !B.od && ev(B, 'cs', (e) => e[1] === B.id).length === 0, '技能放不出來');
    tap(room, B, IN.FIRE); run(room, 4);
    assert(ev(B, 'sw', (e) => e[1] === B.id).length === 1, '普通攻擊照常');
    run(room, sec(ROAR.duration));
    tap(room, B, IN.SKILL); run(room, 2);
    assert(B.hw, '時間到之後放得出來');
    return '震懾中 Q、C 沒反應，攻擊照常';
  });
  await test('蓄力中的技能被打斷；無敵中的人不受影響', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 50, OY, Math.PI);
    place(room, C, OX, OY + 40, 0);
    C.invulnUntil = room.time + 5;
    run(room, 2);
    tap(room, B, IN.SKILL); run(room, 3);
    assert(B.hw, '乙正在蓄力毀滅之戟');
    clearAll(room);
    tap(room, A, IN.SKILL2); run(room, 2);
    const cancel = ev(B, 'cs', (e) => e[1] === B.id && e[2] === 4);
    assert(!B.hw && cancel.length === 1 && B.mute, '蓄力被打斷：' + JSON.stringify(cancel));
    assert(!C.mute, '無敵中的丙不受影響');
    C.invulnUntil = 0; tank(B);
    return '毀滅之戟的蓄力被打斷';
  });

  // ================================================================== C 暗黑強襲
  group('C「暗黑強襲」：閃到準心附近的敵人身後連打 ' + ASLT.hits + ' 下');
  const total = (ASLT.hits - 1) * ASLT.damage + ASLT.finishDamage;
  await test('閃到目標身後，' + ASLT.hits + ' 下一共 ' + total + ' 傷害，最後一腳把人踢飛；目標被壓制', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY, 0);      // 乙背對著狼
    A.in.d = 110;
    run(room, 2); clearAll(room);
    const hp0 = B.hp, bx0 = B.x, by0 = B.y;
    tap(room, A, IN.SKILL3, 1);
    const cs = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 1)[0];
    assert(cs && cs[3] === B.id && cs[5] === ASLT.uid && Math.abs(cs[6] - OX) < 1 && Math.abs(cs[8] - A.x) < 1, '事件：' + JSON.stringify(cs));
    near(A.x, bx0 - ASLT.behind, 1.5, '落在目標身後（x）'); near(A.y, by0, 1.5, '落在目標身後（y）');
    assert(Math.abs(A.aim) < 0.05, '面向目標：' + A.aim);
    assert(rowOf(A)[7] === ACT.ASSAULT && (rowOf(A, B.id)[6] & FL.DOWN) && B.grabbedBy === A.id, '動作代號、目標被壓制');
    const times = [];
    let seen = 0;
    const t0 = room.time;
    run(room, sec(ASLT.total + 0.3), () => { const n = hitsOn(A, B.id, (e) => e[2] === A.id).length; while (seen < n) { times.push(room.time - t0); seen++; } });
    const hits = hitsOn(A, B.id, (e) => e[2] === A.id);
    assert(hits.length === ASLT.hits && sum(hits) === total && hp0 - B.hp === total, '傷害：' + JSON.stringify(hits.map((e) => e[3])));
    assert(hits[ASLT.hits - 1][3] === ASLT.finishDamage && hits[ASLT.hits - 1][13] === 1 && hits[0][7] === W.weaponConfig.charSkillWs[2], '最後一腳');
    near(times[0], ASLT.first, 0.07, '第一下的時間'); near(times[ASLT.hits - 1], ASLT.total, 0.07, '最後一下的時間');
    assert(B.x - bx0 > 30 && !B.grabbedBy, '被踢飛：' + (B.x - bx0).toFixed(1));
    assert(!A.air && !A.fs && rowOf(A)[7] !== ACT.ASSAULT, '結束');
    near(A.snap.me.cds[2], ASLT.cooldown - ASLT.total - 0.3, 0.3, '冷卻');
    const end = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(end && end[3] === ASLT.hits && end[6] === B.id && end[7] === 0, '結束事件：' + JSON.stringify(end));
    return hits.map((e) => e[3]).join('+') + ' = ' + total + '；踢飛 ' + Math.round(B.x - bx0) + ' px';
  });
  await test('目標面對著自己：閃到他背後（從他身邊穿過去）；目標舉著盾也一樣', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY, Math.PI);
    room.debug(B, { cmd: 'kit', w: ['shield'] });
    B.in.bits = IN.ALT; B.in.aim = Math.PI; A.in.d = 110;
    run(room, 3); clearAll(room);
    assert(B.blocking, '乙舉著盾面對狼');
    const bx0 = B.x;
    tap(room, A, IN.SKILL3, 1);
    near(A.x, bx0 + ASLT.behind, 1.5, '落在目標背後');
    assert(Math.abs(Math.abs(A.aim) - Math.PI) < 0.05 && B.grabbedBy === A.id, '面向目標、壓制');
    run(room, sec(ASLT.total + 0.3));
    B.in.bits = 0;
    assert(sum(hitsOn(A, B.id, (e) => e[2] === A.id)) === total && B.x < bx0 - 30, '打滿、往另一邊踢飛：' + (B.x - bx0).toFixed(1));
    tank(B);
    return '落在 x + ' + ASLT.behind + '，往回踢飛 ' + Math.round(bx0 - B.x) + ' px';
  });
  await test('準心附近沒有敵人：不發動、不進冷卻；兩個人裡選離準心最近的', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY - 40, 0); place(room, C, OX + 110, OY + 40, 0);
    A.in.d = 20;                                          // 準心離兩個人都超過 pick
    assert(Math.hypot(110 - A.in.d, 40) > ASLT.pick + PR, '設定：兩個人都不在準心附近');
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3); run(room, 2);
    const miss = ev(A, 'cs', (e) => e[1] === A.id);
    assert(miss.length === 1 && miss[0][2] === 6 && !A.fs && !A.air && A.snap.me.cds[2] === 0, '不發動：' + JSON.stringify(miss));
    assert(Math.abs(A.x - OX) < 1, '沒有移動');
    // 準心指著丙
    A.in.aim = Math.atan2(40, 110); A.in.d = Math.round(Math.hypot(110, 40));
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    assert(A.fs && A.fs.target === C.id, '選丙：' + (A.fs && A.fs.target));
    run(room, sec(ASLT.total + 0.3));
    return '沒目標不進冷卻；準心指著誰就打誰';
  });
  await test('連擊期間不會被選中：近戰、子彈都打不到；打完之後才打得到', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY, 0);
    const ax = OX + 110 - ASLT.behind;
    place(room, C, ax, OY - 16, Math.PI / 2);             // 丙：貼在落點旁邊拿球棍揮
    place(room, D, ax, OY + 70, -Math.PI / 2);            // 丁：遠一點拿步槍掃
    room.debug(D, { cmd: 'kit', w: ['rifle'] });
    room.debug(A, { cmd: 'cd0' });
    A.in.d = 110; C.in.aim = Math.PI / 2; D.in.aim = -Math.PI / 2;
    run(room, 12); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    assert(A.air && A.air.ghost, '狼進入黑影的狀態');
    C.in.bits = IN.FIRE; D.in.bits = IN.FIRE;
    run(room, sec(ASLT.total) - 2);
    const during = ev(A, 'hit', (e) => e[1] === A.id);
    assert(A.air && during.length === 0 && A.hp === A.maxHp, '連擊中沒有被打到：' + during.length);
    assert(ev(C, 'sw', (e) => e[1] === C.id).length >= 1 && ev(D, 'shot', (e) => e[1] === D.id).length >= 3, '丙、丁真的有出手');
    run(room, sec(1.2));
    C.in.bits = 0; D.in.bits = 0;
    const after = hitsOn(A, A.id);
    assert(!A.air && after.length >= 1 && A.hp < A.maxHp, '打完之後打得到：' + after.length);
    tank(D);
    return '連擊中 0 下；打完之後 ' + after.length + ' 下';
  });
  await test('中間隔著牆不能發動；無敵中的人不能當目標；目標中途死了就結束', () => {
    farAway(C, D);
    place(room, A, tw.r.x - 30, tw.cy, 0); place(room, B, tw.r.x + tw.r.w + 30, tw.cy, 0);
    room.debug(A, { cmd: 'cd0' });
    A.in.d = Math.round(B.x - A.x);
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3); run(room, 2);
    assert(!A.fs && ev(A, 'cs', (e) => e[1] === A.id && e[2] === 6).length === 1, '隔著牆：不發動');
    place(room, A, OX, OY, 0); place(room, B, OX + 110, OY, 0);
    A.in.d = 110; B.invulnUntil = room.time + 5;
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3); run(room, 2);
    assert(!A.fs && ev(A, 'cs', (e) => e[1] === A.id && e[2] === 6).length === 1, '無敵中：不發動');
    B.invulnUntil = 0; room.debug(B, { cmd: 'hp', hp: ASLT.damage + 4 });
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL3, 1);
    assert(A.fs, '發動了');
    run(room, sec(ASLT.first + ASLT.interval + 0.15));
    const end = ev(A, 'cs', (e) => e[1] === A.id && e[2] === 2)[0];
    assert(!B.alive && !A.fs && !A.air && end && end[3] === 2 && end[7] === 1, '目標第二下就死了：' + JSON.stringify(end));
    assert(ev(A, 'die', (e) => e[1] === B.id && e[2] === A.id && e[3] === W.weaponConfig.charSkillWs[2]).length === 1, '擊殺算狼的 C');
    return '牆、無敵都擋得住；目標死了就結束';
  });

  // ================================================================== 48×48 的角色圖
  group('48×48 的角色圖（public/js/tall.js）');
  await test('圖集：48×48 的格子、8 個方向 × ' + Tall.POSES + ' 個姿勢，每一格都有畫、沒有被格子切到；從正上方看（俯視），玩家的位置在身體正中間', () => {
    const S = Tall.build(WF.look), C = S.cell;
    assert(C === 48 && S.dirs === 8 && S.poses === Tall.POSES && S.w === 48 * Tall.POSES && S.h === 48 * 8 && S.data.length === S.w * S.h * 4, '大小：' + [C, S.dirs, S.poses, S.w, S.h]);
    assert(S.ax === C / 2 && S.ay === C / 2 && Tall.UP === 0 && S.up === 0, '玩家的位置在格子正中間、身上的特效不用往上移：' + [S.ax, S.ay, Tall.UP]);
    assert(Tall.LIFT >= 4 && Tall.LIFT <= 12 && Tall.RING >= 12 && Tall.RING <= 20, '血條抬高和身邊的圈：' + [Tall.LIFT, Tall.RING]);
    const box = (d, p) => { const a = { x0: 99, x1: -1, y0: 99, y1: -1, n: 0 }; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (S.solid[(d * C + y) * S.w + p * C + x]) { a.n++; if (x < a.x0) a.x0 = x; if (x > a.x1) a.x1 = x; if (y < a.y0) a.y0 = y; if (y > a.y1) a.y1 = y; if (x === 0 || y === 0 || x === C - 1 || y === C - 1) a.clip = true; } return a; };
    let minN = 1e9, clipped = 0;
    for (let d = 0; d < 8; d++) for (let p = 0; p < S.poses; p++) { const b = box(d, p); if (b.n < minN) minN = b.n; if (b.clip) clipped++; }
    assert(minN > 250, '每一格至少畫了 ' + minN + ' 個像素');
    assert(clipped === 0, '有 ' + clipped + ' 格的像素貼在格子邊上（被切到了）');
    // 俯視：同一個姿勢轉 90 度，輪廓就是原本的轉 90 度——朝右那一格的寬 = 朝下那一格的高，像素也差不多一樣多（斜上方看的全身圖正面和側面差很多，過不了）
    const E = box(0, 0), So = box(2, 0), N = box(6, 0), Wd = box(4, 0);
    const wE = E.x1 - E.x0 + 1, hE = E.y1 - E.y0 + 1, wS = So.x1 - So.x0 + 1, hS = So.y1 - So.y0 + 1;
    assert(Math.abs(wE - hS) <= 2 && Math.abs(hE - wS) <= 2, '朝右 ' + wE + '×' + hE + '、朝下 ' + wS + '×' + hS + '：應該是同一個輪廓轉 90 度');
    assert(Math.abs(E.n - So.n) < E.n * 0.1 && Math.abs(E.n - N.n) < E.n * 0.1 && Math.abs(E.n - Wd.n) < E.n * 0.1, '四個方向的像素數差不多：' + [E.n, So.n, Wd.n, N.n]);
    // 肩膀左右對稱地跨在位置兩邊；鬃毛拖在身後（朝右時左邊伸得比右邊遠）
    assert(Math.abs((S.ay - E.y0) - (E.y1 - S.ay)) <= 3 && S.ay - E.y0 >= 7, '朝右：肩膀跨在位置上下 ' + [S.ay - E.y0, E.y1 - S.ay]);
    assert(S.ax - E.x0 > E.x1 - S.ax && S.ay - So.y0 > So.y1 - S.ay, '鬃毛拖在身後：' + [S.ax - E.x0, E.x1 - S.ax, S.ay - So.y0, So.y1 - S.ay]);
    return '每一格 ≥ ' + minN + ' px；站姿朝右 ' + wE + '×' + hE + '、朝下 ' + wS + '×' + hS;
  });
  await test('外觀的細節畫得出來：紫色的背心、金色的鍊子、菸頭的火光每個方向都看得到，踢腿時露出棕色的褲子；每個方向、姿勢都不一樣', () => {
    const S = Tall.build(WF.look), C = S.cell;
    const frame = (d, p) => { const out = []; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) { const o = ((d * C + y) * S.w + p * C + x) * 4; out.push(S.data[o + 3] ? (S.data[o] << 16 | S.data[o + 1] << 8 | S.data[o + 2]) : -1); } return out; };
    const count = (f, fn) => f.filter((c) => c >= 0 && fn(c >> 16, (c >> 8) & 255, c & 255)).length;
    const purple = (r, g, b) => b > 140 && r > 80 && g < r && b > r, gold = (r, g, b) => r > 180 && g > 130 && b < 175 && r > b + 60, brown = (r, g, b) => r > g && g > b && r < 120 && r - b > 12, ember = (r, g, b) => r > 230 && g > 100 && g < 180 && b < 100, eye = (r, g, b) => r > 240 && g > 230 && b > 170 && b < 210;
    let minPurple = 99, minGold = 99;
    for (let d = 0; d < 8; d++) {
      const f = frame(d, 0), np = count(f, purple), ng = count(f, gold);
      if (np < minPurple) minPurple = np; if (ng < minGold) minGold = ng;
      assert(count(f, ember) >= 1 && S.cig[d][0], '方向 ' + d + '：菸頭的火光和位置 ' + JSON.stringify(S.cig[d][0]));
      assert(count(f, eye) === 2, '方向 ' + d + '：從上面看得到兩隻眼睛 ' + count(f, eye));
      assert(S.head[d][0] && Math.abs(S.head[d][0][0] - S.ax) <= 4 && Math.abs(S.head[d][0][1] - S.ay) <= 4, '方向 ' + d + '：頭在位置附近 ' + JSON.stringify(S.head[d][0]));
    }
    assert(minPurple >= 5, '每個方向都看得到紫色的背心：最少 ' + minPurple);
    assert(minGold >= 5, '每個方向都看得到金色的鍊子：最少 ' + minGold);
    assert(count(frame(0, 0), brown) < 12 && count(frame(0, Tall.POSE.KICK), brown) >= 20, '站著時腿藏在身體下面，踢腿時露出棕色的長褲：' + [count(frame(0, 0), brown), count(frame(0, Tall.POSE.KICK), brown)]);
    assert(S.cig[2][Tall.POSE.ROAR] === null, '吼的時候沒有叼菸');
    const keys = new Set();
    for (let d = 0; d < 8; d++) for (let p = 0; p < S.poses; p++) keys.add(frame(d, p).join(','));
    assert(keys.size === 8 * S.poses, '不重複的格子：' + keys.size + ' / ' + 8 * S.poses);
    // 出拳、踢腿的那一格，手腳伸得比站姿遠（朝右）
    const reach = (p) => { let mx = 0; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (S.solid[(0 * C + y) * S.w + p * C + x] && x > mx) mx = x; return mx - S.ax; };
    assert(reach(Tall.POSE.KICK) > reach(Tall.POSE.IDLE) + 4 && reach(Tall.POSE.PUNCH_R) > reach(Tall.POSE.IDLE) + 4 && reach(Tall.POSE.PUNCH_L) > reach(Tall.POSE.IDLE) + 4, '踢、拳伸出去：' + [reach(Tall.POSE.IDLE), reach(Tall.POSE.PUNCH_L), reach(Tall.POSE.PUNCH_R), reach(Tall.POSE.KICK)]);
    return '背心 ≥ ' + minPurple + '、金飾 ≥ ' + minGold + ' 個像素；站姿伸到 ' + reach(Tall.POSE.IDLE) + '、出拳 ' + reach(Tall.POSE.PUNCH_R) + '、踢腿 ' + reach(Tall.POSE.KICK) + ' px';
  });

  // ================================================================== 喪屍模式與電腦對手
  group('喪屍模式與電腦對手');
  await test('喪屍模式：恐嚇不會震懾隊友、暗黑強襲不會打隊友，喪屍照樣中', () => {
    const zr = new Room('z', { mode: 'zombie', map: 'base', testHooks: true, critMode: 'off', maxPlayers: 8 });
    const P = join(zr, '狼'), Q = join(zr, '隊友');
    zr.debug(P, { cmd: 'char', id: 'wolf' }); zr.debug(P, { cmd: 'kit', w: null });
    run(zr, 2); zr.debug(P, { cmd: 'zfreeze', on: true });
    zr.debug(P, { cmd: 'tp', x: OX, y: OY, aim: 0 }); zr.debug(Q, { cmd: 'tp', x: OX + 60, y: OY - 30, aim: 0 });
    const zz = zr.debug(P, { cmd: 'zspawn', x: OX + 100, y: OY + 60, kind: 'zombie' }), zm = zr.byId.get(zz.id);
    zr.debug(P, { cmd: 'noinvuln' }); zr.debug(Q, { cmd: 'noinvuln' });
    P.in.aim = Math.atan2(-30, 60); P.in.d = Math.round(Math.hypot(60, 30));      // 準心指著隊友
    run(zr, 2); P.evs.length = 0;
    tap(zr, P, IN.SKILL2); run(zr, 2);
    assert(!Q.mute && zm.mute, '恐嚇：隊友 ' + !!Q.mute + '、喪屍 ' + !!zm.mute);
    tap(zr, P, IN.SKILL3); run(zr, 2);
    assert(!P.fs && ev(P, 'cs', (e) => e[1] === P.id && e[2] === 6).length === 1, '準心指著隊友：不發動');
    P.in.aim = Math.atan2(60, 100); P.in.d = Math.round(Math.hypot(100, 60));     // 準心指著喪屍
    run(zr, 2);
    tap(zr, P, IN.SKILL3, 1);
    assert(P.fs && P.fs.target === zm.id, '準心指著喪屍：發動');
    return '隊友不受影響，喪屍被震懾、被強襲';
  });
  await test('電腦對手拿狼之時刻：三個技能都會用', () => {
    const r = mkRoom({ legacy: false });
    const t = join(r, '靶', { loadout: Loadout.normalize({ c: 'wendigo' }) });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'wolf' }, { testChars: true }) });
    bp.socket = null; bp.bot = true;
    assert(bp.chr.id === 'wolf', '電腦的角色：' + bp.chr.id);
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const evs = [];
    const ln = H.finder(r.map).lane(330);
    const step = (n, each) => { for (let i = 0; i < n; i++) { brain.tick(); r.onInput(t, [++t.in.seq, 0, 0, 0]); r.step(); for (const e of r.events) if (e[1] === bp.id) evs.push(e); r.broadcast(); if (each) each(); } };
    r.debug(bp, { cmd: 'reset' }); r.debug(t, { cmd: 'reset' });
    r.debug(bp, { cmd: 'tp', x: ln.x + 40, y: ln.y }); r.debug(t, { cmd: 'tp', x: ln.x + 160, y: ln.y });
    step(sec(25), () => { t.hp = t.maxHp; bp.hp = bp.maxHp; t.invulnUntil = 0; t.grabImmuneUntil = 0; if (!t.grabbedBy && (t.x < ln.x + 20 || t.x > ln.x + 310 || Math.abs(t.y - ln.y) > 10)) { t.x = ln.x + 160; t.y = ln.y; t.kvx = 0; t.kvy = 0; } });
    const used = new Set(evs.filter((e) => e[0] === 'cs' && e[2] === 1).map((e) => e[5]));
    assert(used.has(DASH.uid) && used.has(ROAR.uid) && used.has(ASLT.uid), '用過的技能：' + JSON.stringify(Array.from(used)));
    const redash = evs.filter((e) => e[0] === 'cs' && e[2] === 1 && e[5] === DASH.uid && e[3] === 1).length;
    return '超速（再衝 ' + redash + ' 次）、恐嚇、暗黑強襲都用了';
  });

  finish();
})();
