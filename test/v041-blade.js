'use strict';
/*
 * PIXEL ARENA - 測試用角色「利刃」的測試
 *
 * 和 test/v04-characters.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 blade、shared/weapons.js 的「利刃」長刀），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:blade
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const { LocalServer } = require('../server/local.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, V = IN.CSKILL;
const CHAR_W = W.weaponConfig.charSkillW, FOG_W = W.weaponConfig.deathFogW;
const BL = CH.get('blade'), K = BL.skill, DE = BL.death, BW = WEAPONS[WI.blade];

CH.define({ id: 't_tank', name: '測試厚血', stats: { hp: 300 } });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.fg) p.fg = m.fg; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.fg = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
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
const hitsOn = (p, vid, w) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (w === undefined || e[7] === w));
const rowOf = (viewer, id) => (viewer.snap.p || []).find((r) => r[0] === id);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }

(async () => {
  console.log('PIXEL ARENA 測試用角色「利刃」測試');

  const room = mkRoom();
  const A = join(room, '利刃'), B = join(room, '乙'), C = join(room, '丙');
  const Fd = H.finder(room.map);
  const lane = Fd.lane(330), LX = lane.x + 50, LY = lane.y;
  let far = null;
  for (let y = 40; y < room.map.PH - 40 && !far; y += 8) for (let x = 40; x < room.map.PW - 40; x += 8) {
    if (Math.abs(y - LY) > 200 && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到第三人的位置');
  // 甲（利刃）在 LX，乙在右邊 d 像素，丙放到很遠的地方
  function duel(d, o) {
    o = o || {};
    place(room, A, LX, LY, 0); place(room, B, LX + d, LY, Math.PI); place(room, C, o.cx === undefined ? far.x : o.cx, o.cy === undefined ? far.y : o.cy, 0);
    run(room, 3); clearAll(room);
  }
  // 按住 V n 個 tick 後放開，再等 after 個 tick
  function cast(p, dist, holdTicks, after) {
    p.in.d = dist; p.in.bits |= V; run(room, holdTicks === undefined ? 4 : holdTicks);
    p.in.bits &= ~V; run(room, after === undefined ? sec(K.delay) + 4 : after);
  }

  // ================================================================== 設定檔與開關
  group('設定檔與開關');
  await test('利刃是測試用角色：在清單裡（編號固定），但預設不出現在角色選單、也不能放進配置', () => {
    assert(CH.list[0].id === 'default' && BL.id === 'blade' && BL.test === true && CH.at(BL.idx) === BL, '清單第一個要是預設角色，利刃要在清單裡：' + CH.list.map((c) => c.id));
    assert(CH.testEnabled === false && CH.visible().every((c) => !c.test) && !CH.allowed('blade'), '開關預設關閉時，選單不該有測試用角色');
    assert(Loadout.normalize({ c: 'blade' }).c === 'default', '沒開開關：配置裡的利刃要被換回預設角色');
    assert(Loadout.normalize({ c: 'blade' }, { testChars: false }).c === 'default' && Loadout.normalize({ c: 'blade' }, { testChars: true }).c === 'blade', '加入房間時明確指定有沒有權限');
    CH.enableTest(true);
    const on = CH.visible().some((c) => c.id === 'blade') && Loadout.normalize({ c: 'blade' }).c === 'blade';
    CH.enableTest(false);
    assert(on && !CH.allowed('blade'), '打開開關後選單才有利刃，關掉又沒有');
    return '清單 ' + CH.list.length + ' 個角色，選單（預設）' + CH.visible().length + ' 個';
  });
  await test('數值都在設定檔：生命 200、移速快 30%、專屬武器、坍縮恐懼、死亡黑霧', () => {
    assert(BL.stats.hp === 200, '生命應為 200：' + BL.stats.hp);
    near(BL.stats.speed / CH.base.speed, 1.3, 0.001, '移速倍率');
    assert(BL.weapon === 'blade' && BW && BW.type === 'melee' && BW.charOnly === 'blade', '專屬武器要是近戰的「利刃」');
    assert(K && K.kind === 'collapse' && K.hold === true && K.hpFrac === 1 && K.radius > 0 && K.range > 0 && K.cooldown > 0, '坍縮恐懼：' + JSON.stringify(K));
    assert(DE && DE.kind === 'fog' && DE.duration === 5 && DE.radius > 0 && DE.dps > 0, '死亡黑霧：' + JSON.stringify(DE));
    assert(!Loadout.isMelee('blade') && Loadout.normalize({ s: 'blade' }).s !== 'blade', '專屬武器不能被放進一般配置的副武器');
    assert(CFG.ITEMS.weaponPool.indexOf('blade') < 0, '專屬武器不該出現在地面武器的清單');
    return '生命 ' + BL.stats.hp + '、移速 ' + BL.stats.speed + '、普攻 ' + BW.damage + '、坍縮半徑 ' + K.radius + ' / 冷卻 ' + K.cooldown + ' 秒、黑霧 ' + DE.dps + '/秒';
  });
  await test('單機模式：網址沒有 test 就帶不進場，有才可以', async () => {
    async function soloChar(tk) {
      const srv = new LocalServer({ bots: 1, defer: (f) => f() }), sock = srv.socket();
      let res = null, caps = null;
      sock.connect();
      sock.emit('caps', tk ? { tk } : {}, (r) => { caps = r; });
      sock.emit('join', Object.assign({ mode: 'ffa', loadout: { c: 'blade' } }, tk ? { tk } : {}), (r) => { res = r; });
      return { ch: res && res.ch, caps: caps && caps.testChars, slots: res && res.slots };
    }
    const off = await soloChar(''), on = await soloChar('1');
    assert(off.ch === 'default' && off.caps === false, '沒有 test：' + JSON.stringify(off));
    assert(on.ch === 'blade' && on.caps === true && on.slots.length === 1 && on.slots[0] === WI.blade, '有 test：' + JSON.stringify(on));
    return '沒有 test → ' + off.ch + '；有 test → ' + on.ch + '，武器欄只有利刃';
  });

  // ================================================================== 數值與武器
  group('生命、移速、專屬武器');
  await test('生命 200、每秒走 ' + BL.stats.speed + ' px（預設角色的 1.3 倍）', () => {
    setChar(A, 'blade'); duel(250);
    assert(A.maxHp === 200 && A.hp === 200, '生命：' + JSON.stringify([A.maxHp, A.hp]));
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, CFG.BASE_SPEED * 1.3 * BW.moveMult, 2, '1 秒走的距離');
    return '走 1 秒 ' + (A.x - x0).toFixed(1) + ' px';
  });
  await test('只能用利刃：手上只有這一把，不能換槍、不能撿武器；別的角色拿不了利刃', () => {
    duel(250);
    assert(A.slots.length === 1 && A.slots[0] === WI.blade && A.w === WI.blade, '武器欄應該只有利刃：' + JSON.stringify([A.slots, A.w]));
    room.onSwitch(A, WI.pistol); room.onSwitch(A, WI.katana); run(room, 2);
    assert(A.w === WI.blade, '不該換得成別的武器：' + A.w);
    room.debug(A, { cmd: 'item', kind: 'weapon', sub: 'rifle', x: LX + 4, y: LY }); run(room, 1);
    const n0 = room.items.size; room.onUse(A); run(room, 2);
    assert(A.w === WI.blade && A.slots.length === 1 && room.items.size === n0 && ev(A, 'got').length === 0, '不該撿得起地上的武器');
    for (const it of Array.from(room.items.values())) if (!it.pt) room.items.delete(it.id);
    room.onSwitch(B, WI.blade); run(room, 2);
    assert(B.w !== WI.blade, '別的角色不該換得到利刃：' + B.w);
    return '換槍、撿槍都沒反應；乙換不到利刃';
  });
  await test('有配置的玩家、各種模式：武器欄一樣只有利刃', () => {
    const out = [];
    for (const mode of ['ffa', 'melee', 'rotation']) {
      const r = mkRoom({ legacy: false, mode });
      const p = join(r, '有配置', { loadout: Loadout.normalize({ p: 'sniper', s: 'katana', c: 'blade' }, { testChars: true }) });
      const q = join(r, '對手', { loadout: Loadout.normalize(null) });
      run(r, 3);
      assert(p.chr.id === 'blade' && p.slots.length === 1 && p.slots[0] === WI.blade && p.w === WI.blade && p.maxHp === 200, mode + '：' + JSON.stringify([p.chr.id, p.slots, p.w]));
      if (mode === 'rotation') {       // 武器輪替：擊殺後進度照算，但手上還是利刃
        r.debug(r.players.values().next().value, { cmd: 'match', start: true }); run(r, 2);
        q.invulnUntil = 0; r.damage(q, p, 999, { kind: 'melee', w: WI.blade, dir: 0, x: q.x, y: q.y }); run(r, 2);
        assert(p.gg === 1 && p.w === WI.blade && p.slots[0] === WI.blade, '輪替模式擊殺後：' + JSON.stringify([p.gg, p.w, p.slots]));
      }
      out.push(mode);
    }
    return out.join('、');
  });
  await test('普通攻擊：每刀 ' + BW.damage + ' 傷害，打得到 ' + BW.range + ' px 內的人', () => {
    duel(BW.range - 4);
    A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(BW.windup + BW.active) + 3);
    const h = hitsOn(A, B.id, WI.blade);
    assert(h.length === 1 && h[0][3] === BW.damage, '應該砍中一刀 ' + BW.damage + '：' + JSON.stringify(h));
    return '一刀 ' + h[0][3];
  });

  // ================================================================== 坍縮恐懼
  group('坍縮恐懼（按住 V 瞄準，放開施放）');
  await test('按住時進入瞄準狀態：別人看得到、走得比較慢、不能揮刀；放開才進冷卻', () => {
    duel(120);
    A.in.d = 120; A.in.bits = V; run(room, 3);
    assert(A.chold && room.actOf(A, room.time) === ACT.CHAR_HOLD && rowOf(B, A.id)[7] === ACT.CHAR_HOLD, '應該在瞄準狀態，快照要帶動作代號');
    assert(ev(A, 'cs', (e) => e[2] === 3).length === 1 && A.ccd <= room.time && room.collapses.length === 0, '按住時不該進冷卻、也還沒放出去');
    const x0 = A.x; A.in.bits = V | IN.LEFT; run(room, sec(1));
    near(x0 - A.x, CFG.BASE_SPEED * 1.3 * K.holdMoveMult, 2, '按住時 1 秒走的距離');
    A.in.bits = V | IN.FIRE; run(room, sec(0.4));
    assert(!A.swing && ev(A, 'sw').length === 0, '瞄準時不該能揮刀');
    A.in.bits = 0; run(room, 2);
    assert(!A.chold && A.ccd > room.time && room.collapses.length === 1, '放開後應該放出去並進冷卻');
    run(room, sec(K.delay) + 3);
    return '按住時每秒 ' + ((x0 - A.x)).toFixed(0) + ' px；放開才施放';
  });
  await test('放開後 ' + K.delay + ' 秒結算：圈內的敵人受到自己生命上限 100% 的傷害', () => {
    duel(120); setChar(B, 'default'); place(room, B, LX + 120, LY, Math.PI); run(room, 2); clearAll(room);
    cast(A, 120, 4, 2);
    const s = ev(B, 'cx', (e) => e[1] === 1)[0];
    assert(s && Math.abs(s[2] - (LX + 120)) <= 2 && Math.abs(s[3] - LY) <= 2 && s[4] === K.radius && s[6] === A.id, '坍縮的位置應該在準心：' + JSON.stringify(s));
    assert(B.alive && B.hp === 100, '還沒到結算時間不該受傷：' + B.hp);
    run(room, sec(K.delay) + 2);
    const h = hitsOn(B, B.id, CHAR_W), e2 = ev(B, 'cx', (e) => e[1] === 2)[0];
    assert(h.length === 1 && h[0][3] === 100 && !B.alive && e2 && e2[5] === 1, '乙（生命上限 100）應該受到 100 傷害：' + JSON.stringify([h, e2]));
    const die = ev(B, 'die', (e) => e[1] === B.id)[0];
    assert(die && die[2] === A.id && die[3] === CHAR_W && A.kills === 1, '擊殺要算利刃的，武器代號是角色技能：' + JSON.stringify(die));
    return '100 生命的人受到 ' + h[0][3] + ' 傷害';
  });
  await test('生命上限越高傷害越高（300 生命 → 300 傷害）；護甲、舉盾都擋不住', () => {
    run(room, sec(CFG.RESPAWN_TIME + 0.3));
    setChar(B, 't_tank'); room.debug(A, { cmd: 'cd0' }); duel(100);
    room.debug(B, { cmd: 'armor', v: 60 }); room.debug(B, { cmd: 'weapon', id: 'shield' }); B.in.bits = IN.ALT; run(room, 3);
    assert(B.maxHp === 300 && B.hp === 300 && B.blocking && B.armor === 60, '乙：300 生命、護甲 60、舉盾：' + JSON.stringify([B.hp, B.blocking, B.armor]));
    clearAll(room); cast(A, 100);
    const h = hitsOn(B, B.id, CHAR_W);
    assert(h.length === 1 && h[0][3] === 300 && h[0][12] === 0 && !B.alive, '應該受到 300 傷害、護甲沒有吸收：' + JSON.stringify(h));
    B.in.bits = 0; run(room, sec(CFG.RESPAWN_TIME + 0.3)); setChar(B, 'default');
    return '300 生命 + 護甲 60 + 舉盾 → 傷害 ' + h[0][3];
  });
  await test('圈外的人不受傷；自己站在圈裡不受傷；圓心最遠 ' + K.range + ' px；穿牆', () => {
    room.debug(A, { cmd: 'cd0' });
    duel(K.range + K.radius + CFG.PLAYER_R + 6, { cx: LX + 10, cy: LY });      // 乙剛好在最遠的圈外，丙貼在利刃旁邊
    clearAll(room); cast(A, 2000);
    const s = ev(A, 'cx', (e) => e[1] === 1)[0];
    near(s[2] - LX, K.range, 2, '準心拉到很遠時圓心的距離');
    assert(B.hp === 100 && C.hp === 100 && A.hp === 200, '圈外的乙、圈外的丙、利刃自己都不該受傷：' + JSON.stringify([B.hp, C.hp, A.hp]));
    room.debug(A, { cmd: 'cd0' }); clearAll(room); cast(A, 0);                // 放在自己腳下：丙在圈裡，自己不受傷
    assert(A.hp === 200 && !C.alive, '放在腳下：自己不受傷、旁邊的丙要倒：' + JSON.stringify([A.hp, C.alive]));
    run(room, sec(CFG.RESPAWN_TIME + 0.3));
    // 穿牆：找一個隔著牆的位置
    let spot = null;
    for (let a = 0; a < 6.28 && !spot; a += 0.2) for (let d = 60; d <= K.range; d += 10) {
      const x = LX + Math.cos(a) * d, y = LY + Math.sin(a) * d;
      if (Fd.boxFree(x - 8, y - 8, x + 8, y + 8) && !room.map.lineOfSight(LX, LY, x, y)) { spot = { x, y, a, d }; break; }
    }
    assert(spot, '找不到隔著牆的位置');
    room.debug(A, { cmd: 'cd0' }); place(room, A, LX, LY, spot.a); place(room, B, spot.x, spot.y, 0); run(room, 2); clearAll(room);
    cast(A, spot.d);
    assert(!B.alive, '隔著牆也要打得到（walls: false）');
    run(room, sec(CFG.RESPAWN_TIME + 0.3));
    return '最遠 ' + (s[2] - LX) + ' px；隔牆命中';
  });
  await test('按右鍵取消：不施放，只有短冷卻；輕點一下也放得出去；冷卻 ' + K.cooldown + ' 秒', () => {
    room.debug(A, { cmd: 'cd0' }); duel(100);
    A.in.d = 100; A.in.bits = V; run(room, 4);
    A.in.bits = V | IN.ALT; run(room, 2); A.in.bits = 0; run(room, sec(K.delay) + 4);
    assert(!A.chold && room.collapses.length === 0 && B.hp === 100 && ev(A, 'cs', (e) => e[2] === 4 && e[3] === 1).length === 1, '取消後不該有坍縮');
    assert(A.ccd - room.time <= K.cancelCooldown, '取消只有短冷卻：' + (A.ccd - room.time));
    run(room, sec(K.cancelCooldown) + 2); clearAll(room);
    A.in.bits = V; run(room, 1); A.in.bits = 0; run(room, sec(K.delay) + 4);           // 只按一個 tick
    assert(!B.alive, '輕點一下也要放得出去');
    near(A.ccd - room.time, K.cooldown - K.delay - 4 / TICK, 0.2, '放出去後的冷卻');
    run(room, sec(CFG.RESPAWN_TIME + 0.3)); room.debug(B, { cmd: 'noinvuln' }); clearAll(room);
    cast(A, 100);
    assert(B.alive && room.collapses.length === 0 && ev(A, 'cx').length === 0, '冷卻中按了不該有反應');
    return '取消冷卻 ' + K.cancelCooldown + ' 秒；施放冷卻 ' + K.cooldown + ' 秒';
  });
  await test('瞄準時被打暈會中斷；重生無敵的人不受傷', () => {
    room.debug(A, { cmd: 'cd0' }); duel(100);
    A.in.d = 100; A.in.bits = V; run(room, 3);
    A.stunUntil = room.time + 0.5; run(room, 2);
    assert(!A.chold && ev(A, 'cs', (e) => e[2] === 4 && e[3] === 0).length === 1, '被打暈應該中斷瞄準');
    A.in.bits = 0; run(room, sec(1)); room.debug(A, { cmd: 'cd0' });
    B.invulnUntil = room.time + 5; clearAll(room); cast(A, 100);
    assert(B.alive && B.hp === 100, '無敵中的人不該受傷');
    B.invulnUntil = 0;
    return '暈眩中斷；無敵不受傷';
  });

  // ================================================================== 死亡黑霧
  group('死亡效果：黑霧');
  await test('死亡時在原地留下黑霧 ' + DE.duration + ' 秒，快照會送給每個人', () => {
    duel(200);
    room.damage(A, B, 999, { kind: 'bullet', w: WI.pistol, dir: 0, x: A.x, y: A.y }); run(room, 1);
    assert(!A.alive && room.fogs.length === 1, '利刃死後應該有一片霧');
    const f = room.fogs[0];
    assert(Math.abs(f.x - LX) <= 1 && Math.abs(f.y - LY) <= 1 && f.r === DE.radius, '霧的位置和半徑：' + JSON.stringify(f));
    assert(B.fg && B.fg.length === 1 && B.fg[0][2] === DE.radius && B.fg[0][4] === BL.idx && Math.abs(B.fg[0][3] - DE.duration) < 0.2, '快照的霧：' + JSON.stringify(B.fg));
    run(room, sec(DE.duration) - 4);
    assert(room.fogs.length === 1, '還沒到時間不該消失');
    run(room, 8);
    assert(room.fogs.length === 0 && B.fg.length === 0, '時間到要消失，而且通知到客戶端');
    return '半徑 ' + f.r + '，' + DE.duration + ' 秒後消失';
  });
  await test('站在霧裡的敵人每秒受 ' + DE.dps + ' 傷害；走出去就停；留下霧的人自己不受傷', () => {
    run(room, sec(CFG.RESPAWN_TIME)); setChar(B, 't_tank'); duel(20);
    room.damage(A, null, 999, { kind: 'bullet', w: WI.pistol, dir: 0, x: A.x, y: A.y }); run(room, 1);
    clearAll(room);
    const hp0 = B.hp; run(room, sec(1));
    const took = hp0 - B.hp;
    near(took, DE.dps, DE.dps * DE.tick + 0.01, '霧裡 1 秒的傷害');
    assert(hitsOn(B, B.id, FOG_W).length >= 3 && room.time >= B.flinchUntil, '傷害要用黑霧的代號，而且不該造成硬直');
    room.debug(B, { cmd: 'tp', x: LX + DE.radius + 40, y: LY }); const hp1 = B.hp; run(room, sec(1));
    assert(B.hp === hp1, '走出霧就不該再受傷');
    run(room, sec(CFG.RESPAWN_TIME - 2) + 4);                                       // 利刃重生
    assert(A.alive && room.fogs.length === 1, '利刃重生時霧還在');
    room.debug(A, { cmd: 'noinvuln' }); room.debug(A, { cmd: 'tp', x: room.fogs[0].x, y: room.fogs[0].y }); run(room, sec(0.6));
    assert(A.hp === A.maxHp, '自己走進自己的霧不該受傷：' + A.hp);
    run(room, sec(DE.duration)); setChar(B, 'default');
    return '1 秒 ' + took + ' 傷害';
  });
  await test('被霧燻死算利刃的擊殺；下一回合開始時霧會清掉', () => {
    duel(20); room.debug(B, { cmd: 'hp', hp: 15 });
    const k0 = A.kills;
    room.damage(A, null, 999, { kind: 'bullet', w: WI.pistol, dir: 0, x: A.x, y: A.y }); run(room, sec(1));
    const die = ev(C, 'die', (e) => e[1] === B.id)[0];
    assert(!B.alive && die && die[2] === A.id && die[3] === FOG_W && A.kills === k0 + 1, '應該算利刃的擊殺（武器代號是黑霧）：' + JSON.stringify(die));
    assert(room.fogs.length === 1, '霧還在');
    room.nextRound(room.time); run(room, 2);
    assert(room.fogs.length === 0 && room.collapses.length === 0, '新回合要清掉霧和還沒結算的坍縮');
    return '擊殺訊息的武器是「' + WEAPONS[FOG_W].name + '」';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
