'use strict';
/*
 * PIXEL ARENA - 正式角色「杜拉罕」（V0.11）的測試
 *
 * 和 test/v092-wolf.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送
 * [序號, 按鍵, 瞄準角度, 準心距離]，跟瀏覽器走同一個 room.onInput()。不開網路連線。
 * 數值一律讀設定檔（shared/characters.js 的 dullahan、shared/weapons.js 的 thornblade），改了數字這裡不用跟著改。
 *
 *   執行： npm run test:dullahan
 */
const path = require('path');
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const Rider = require('../public/js/rider.js');
const { Room } = require('../server/room.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE, FL = CFG.FL, PR = CFG.PLAYER_R;
const DU = CH.get('dullahan');
const SWORD = WEAPONS[WI.thornblade];
const HUNT = DU.skills[0], BEHEAD = DU.skills[1], MOUNT = DU.mount;
const WEN = CH.get('wendigo');

CH.define({ id: 't_tank11', name: '測試厚血', stats: { hp: 300 }, weapons: ['bat'] });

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
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
const hitsOn = (p, vid, f) => ev(p, 'hit', (e) => e[1] === vid && e[8] !== 3 && (!f || f(e)));
const sum = (a) => a.reduce((s, e) => s + e[3], 0);
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === (id || p.id)) : null);
const st = (room, p) => room.debug(p, {});

(async () => {
  console.log('PIXEL ARENA 正式角色「杜拉罕」測試');

  const room = mkRoom({ map: 'base' });           // 基地：有一塊 320 × 100 的空地
  const A = join(room, '杜'), B = join(room, '乙'), C = join(room, '丙'), D = join(room, '丁');
  const Fd = H.finder(room.map), map = room.map;
  const open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  let far = null;
  for (let y = 40; y < map.PH - 40 && !far; y += 8) for (let x = 40; x < map.PW - 40; x += 8) {
    if ((Math.abs(y - OY) > 300 || Math.abs(x - OX) > 600) && Fd.boxFree(x - 14, y - 14, x + 14, y + 14)) { far = { x, y }; break; }
  }
  assert(far, '找不到放旁觀者的位置');
  const farAway = (...ps) => ps.forEach((p, i) => place(room, p, far.x + i * 3, far.y, 0));
  const as = (p, id, w) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: w || null }); };
  const tank = (...ps) => ps.forEach((p) => as(p, 't_tank11'));
  as(A, 'dullahan');
  tank(B, C, D);
  run(room, 2);

  // ================================================================== 設定檔
  group('設定檔');
  await test('杜拉罕是正式角色：編號 16（後面是 V0.12 的魅魔），不用開關就選得到、可以放進配置；前面的編號都沒動', () => {
    assert(DU.idx === 16 && CH.at(16) === DU && CH.list.filter((c) => !/^t_/.test(c.id) && !/^st_/.test(c.id)).length === 38 && CH.at(17).id === 'succubus', '編號：' + DU.idx + '／' + CH.list.length);
    assert(!DU.test && !DU.npc && !DU.retired && DU.name === '杜拉罕', '正式角色');
    assert(CH.testEnabled === false && CH.allowed('dullahan') && CH.visible().some((c) => c.id === 'dullahan'), '不用開關');
    assert(CH.visible().map((c) => c.id).filter((id) => !/^t_/.test(id)).join() === 'vampire,wendigo,lich,dullahan,succubus,marksman,skinwalker,yulefiend,miko,fortuna,phantom,goliath,conductor,banshee,happyrose,lindworm,hound,lunarknight,imperial,ruyi,damagecontrol', '選單：' + CH.visible().map((c) => c.id));
    assert(Loadout.normalize({ c: 'dullahan' }).c === 'dullahan' && Loadout.normalize({ c: 'dullahan' }, { testChars: false }).c === 'dullahan', '配置');
    const order = CH.list.slice(0, 16).map((c) => c.id).join();
    assert(order === 'default,blade,vampire,wendigo,lich,zombie,infected,carrion,scavenger,wolf,sovereign,brandmgr,boss_sovereign,boss_brandmgr,bloodling,nailsworn', '前面的編號不能動：' + order);
    assert(WI.thornblade === 59 && WI.char_skill_mount === 60 && W.weaponConfig.mountW === 60 && WI.maul === 56, '武器代號：' + [WI.thornblade, WI.char_skill_mount]);
    assert(W.LOADOUT.examples.some((x) => x.loadout.c === 'dullahan'), '範例配置');
    return '編號 16；武器代號 59、60';
  });
  await test('數值：生命 110、移速 +25%；荊棘大劍 30 傷害／34 px／0.6 秒；Q 狂野狩獵、E 斬首、X 奔馳吧；被動「夢魘騎士」「無頭騎士」', () => {
    assert(A.chr.id === 'dullahan' && A.maxHp === 110 && DU.stats.hp === 110, '生命：' + A.maxHp);
    near(DU.stats.speed / CH.get(CH.baseId).stats.speed, 1.25, 0.001, '移速倍率');
    assert(A.slots.length === 1 && A.slots[0] === WI.thornblade && A.w === WI.thornblade, '武器：' + A.slots);
    assert(SWORD.type === 'melee' && SWORD.charOnly === 'dullahan' && SWORD.damage === 30 && SWORD.range === 34 && SWORD.cooldown === 0.6 && SWORD.body, '荊棘大劍：' + JSON.stringify([SWORD.damage, SWORD.range, SWORD.cooldown]));
    assert(HUNT.kind === 'dash' && HUNT.name === '狂野狩獵' && HUNT.distance === 180 && HUNT.damage === 35 && HUNT.stun === 0.8 && HUNT.cooldown === 10 && HUNT.mounted && HUNT.force && HUNT.pierce && HUNT.key === 'Q', 'Q：' + JSON.stringify(HUNT));
    assert(BEHEAD.kind === 'behead' && BEHEAD.name === '斬首' && BEHEAD.hits === 5 && BEHEAD.damage === 10 && BEHEAD.finishDamage === 20 && BEHEAD.cooldown === 8 && BEHEAD.key === 'E', 'E：' + JSON.stringify(BEHEAD));
    assert(DU.skills[2] === null, 'C 是空的');
    assert(MOUNT && MOUNT.kind === 'mount' && MOUNT.name === '奔馳吧' && MOUNT.key === 'X' && MOUNT.duration === 5 && MOUNT.moveMult === 1.6 && MOUNT.ramDamage === 10 && MOUNT.guardBreak === 1.5 && MOUNT.ramEvery === 1.5 && MOUNT.cooldown === 14, 'X：' + JSON.stringify(MOUNT));
    assert(MOUNT.uid === 3 && MOUNT.slot === 5 && CH.skillByUid(DU, 3) === MOUNT && CH.skillOfKind(DU, 'mount') === MOUNT && !DU.sets, 'X 的 uid');
    assert(DU.rider && DU.rider.name === '夢魘騎士' && DU.rider.armor && DU.rider.shield && DU.headless && DU.headless.name === '無頭騎士', '被動');
    assert(DU.look.tall && DU.look.head === 'headless', '外觀');
    // 角色狀態的位元：第 29、30 位，不和別的撞
    const bits = CH.riderBits(true, true);
    assert(bits === ((1 << 29) | (1 << 30)) && bits > 0 && CH.mountedOfBits(bits) && CH.brokenOfBits(bits) && !CH.mountedOfBits(1 << 30) && !CH.brokenOfBits(1 << 29), '位元：' + bits);
    const others = CH.brandBits(true, 3, 15) | CH.brandBits2(true, true, 3) | CH.pinBit | CH.monarchBits(true, true, 7, 31) | 255;
    assert((others & bits) === 0 && CH.hungerOfBits(WEN, bits | (2 << CH.hungerShift)) === 2 && CH.domainOfBits(CH.get('brandmgr'), bits) === 0, '不和別的位元撞');
    assert(ACT.BEHEAD === 33 && Object.keys(ACT).filter((k) => ACT[k] === 33).length === 1, '動作代號');
    assert(WEN.hunger.anchor === 2 && CH.anchored(WEN, 2) && !CH.anchored(WEN, 1) && !CH.anchored(DU, 5), '不動的目標：溫迪戈第 2 級起');
    return SWORD.damage + ' 傷害／' + SWORD.range + ' px／' + SWORD.cooldown + ' 秒';
  });
  await test('移動速度比基礎體格快 25%（一秒走 100 px）', () => {
    const ln = Fd.lane(200);
    farAway(B, C, D);
    place(room, A, ln.x + 10, ln.y, 0);
    A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    const dx = A.x - (ln.x + 10);
    near(dx, DU.stats.speed * SWORD.moveMult, 4, '一秒走的距離');
    return Math.round(dx) + ' px／秒';
  });

  // ================================================================== 荊棘大劍
  group('荊棘大劍');
  await test('普攻：一下 30；34 px 內打得到、超過打不到；兩下的間隔 0.6 秒', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + SWORD.range + PR - 2, OY, Math.PI);
    run(room, 2); clearAll(room);
    const hits = [];
    A.in.bits = IN.FIRE;
    const bx = B.x;
    run(room, sec(1.5), () => { for (const e of hitsOn(A, B.id)) if (hits.indexOf(e) < 0) { hits.push(e); e.at = room.time; } room.debug(B, { cmd: 'tp', x: bx, y: OY }); return hits.length >= 2; });      // 把靶拉回原地（不然第一下就被打退到距離外）
    A.in.bits = 0;
    assert(hits.length >= 2 && hits[0][3] === SWORD.damage && hits[0][7] === WI.thornblade, '打到：' + JSON.stringify(hits.map((h) => h[3])));
    near(hits[1].at - hits[0].at, SWORD.cooldown, 0.07, '兩下的間隔');
    place(room, A, OX, OY, 0); place(room, B, OX + SWORD.range + PR + 12, OY, Math.PI);
    run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(0.5)); A.in.bits = 0;
    assert(hitsOn(A, B.id).length === 0, '超出距離不該打到');
    return '間隔 ' + (hits[1].at - hits[0].at).toFixed(2) + ' 秒';
  });

  // ================================================================== 被動：無頭騎士
  group('被動：無頭騎士');
  await test('不會被暴擊：房間設成「一定暴擊」，打杜拉罕照樣是一般傷害；打別人才是 1.5 倍', () => {
    farAway(D);
    room.debug(A, { cmd: 'crit', mode: 'always' });
    place(room, A, OX + 40, OY, Math.PI); place(room, B, OX + 40 - 18, OY, 0); place(room, C, OX + 40 - 18 - 18, OY, 0);      // B 打 A；另外讓 A 打 C 當對照
    A.eq.armor = 0; room.debug(A, { cmd: 'armor', v: 0 });
    run(room, 2); clearAll(room);
    const BAT = WEAPONS[WI.bat], hp0 = A.hp;
    B.in.bits = IN.FIRE; run(room, sec(0.5), () => hitsOn(B, A.id).length >= 1); B.in.bits = 0;
    const h = hitsOn(B, A.id)[0];
    assert(h && h[3] === BAT.damage && h[10] === 0 && hp0 - A.hp === BAT.damage, '打杜拉罕：' + JSON.stringify(h && [h[3], h[10]]));
    // 對照：同一個房間裡，杜拉罕打別人會暴擊（先等乙那一下揮完，再把人擺過來）
    run(room, sec(0.3)); farAway(B);
    place(room, A, OX, OY, 0); place(room, C, OX + 20, OY, Math.PI); run(room, 2); clearAll(room);
    A.in.bits = IN.FIRE; run(room, sec(0.5), () => hitsOn(A, C.id).length >= 1); A.in.bits = 0;
    const hc = hitsOn(A, C.id)[0];
    assert(hc && hc[10] === 1 && hc[3] === Math.round(SWORD.damage * CFG.CRIT_MULT), '對照（打別人暴擊）：' + JSON.stringify(hc && [hc[3], hc[10]]));
    room.debug(A, { cmd: 'crit', mode: 'off' });
    return '球棍打杜拉罕 ' + h[3] + '（沒暴擊）；杜拉罕打別人 ' + hc[3] + '（暴擊）';
  });
  await test('必定暴擊（瞄準眉心那一種）也不算', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 60, OY, Math.PI); room.debug(A, { cmd: 'armor', v: 0 });
    run(room, 1); clearAll(room);
    const hp0 = A.hp;
    room.damage(A, B, 40, { kind: 'bullet', w: WI.sniper, dir: Math.PI, kb: 0, stun: 0, x: A.x, y: A.y, sniper: true, forceCrit: true });
    run(room, 1);
    const h = hitsOn(A, A.id)[0];
    assert(h && h[3] === 40 && h[10] === 0 && hp0 - A.hp === 40, '必定暴擊打杜拉罕：' + JSON.stringify(h && [h[3], h[10]]));
    const hpB = B.hp;
    room.damage(B, A, 40, { kind: 'bullet', w: WI.sniper, dir: 0, kb: 0, stun: 0, x: B.x, y: B.y, sniper: true, forceCrit: true });
    assert(hpB - B.hp === Math.round(40 * CFG.CRIT_MULT), '對照：打別人 ×1.5');
    return '40 → 40';
  });

  // ================================================================== Q 狂野狩獵
  group('Q 狂野狩獵');
  await test('向前衝撞 180 px；衝刺中快照上是「騎在馬上」，衝完就不是；冷卻 10 秒', () => {
    farAway(B, C, D);
    place(room, A, OX, OY, 0); run(room, 2); clearAll(room);
    let mounted = 0, dashT = 0;
    tap(room, A, IN.SKILL, 2);
    run(room, sec(1), () => { const r = rowOf(A); if (r && (r[6] & FL.DASH)) { dashT++; if (CH.mountedOfBits(r[8] || 0)) mounted++; } return false; });
    near(A.x - OX, HUNT.distance, 3, '衝了多遠');
    assert(dashT > 5 && mounted >= dashT - 1, '衝刺中是騎在馬上：' + mounted + '／' + dashT);
    assert(!CH.mountedOfBits((rowOf(A)[8]) || 0), '衝完就下馬');
    near(st(room, A).ccd[HUNT.uid], HUNT.cooldown - 1 - 2 / TICK, 0.15, '冷卻');
    assert(ev(A, 'cs', (e) => e[2] === 1 && e[5] === HUNT.uid).length === 1 && ev(A, 'cs', (e) => e[2] === 2 && e[5] === HUNT.uid).length === 1, '事件');
    return Math.round(A.x - OX) + ' px';
  });
  await test('沿路每個敵人：35 傷害、被撞開、暈眩 0.8 秒、破防 1.5 秒；每人只撞一次', () => {
    place(room, A, OX, OY, 0); place(room, B, OX + 50, OY - 3, Math.PI); place(room, C, OX + 100, OY + 4, Math.PI); place(room, D, OX + 150, OY - 2, Math.PI);
    run(room, 2); clearAll(room);
    const pos0 = [B, C, D].map((p) => ({ x: p.x, y: p.y })), stun = {};
    tap(room, A, IN.SKILL, 2);
    run(room, sec(0.6), () => { for (const p of [B, C, D]) if (stun[p.id] === undefined && room.time < p.stunUntil) stun[p.id] = p.stunUntil - room.time; return false; });
    for (const [i, p] of [B, C, D].entries()) {
      const hs = hitsOn(A, p.id);
      assert(hs.length === 1 && hs[0][3] === HUNT.damage && hs[0][7] === W.weaponConfig.charSkillW, p.name + ' 被撞：' + JSON.stringify(hs.map((h) => [h[3], h[7]])));
      assert(Math.hypot(p.x - pos0[i].x, p.y - pos0[i].y) > 25 && Math.abs(p.y - pos0[i].y) > 8, p.name + ' 被撞開：' + JSON.stringify([p.x - pos0[i].x, p.y - pos0[i].y].map(Math.round)));
      near(stun[p.id], HUNT.stun, 0.06, p.name + ' 暈眩');
      assert(ev(A, 'la', (e) => e[1] === p.id && e[4] === A.id).length === 1 && ev(A, 'gk', (e) => e[1] === p.id).length === 1, p.name + ' 的撞飛、破防事件');
    }
    near(A.x - OX, HUNT.distance, 3, '撞到人不會停');
    return '三個人各 ' + HUNT.damage;
  });
  await test('夢魘騎士：衝撞無視護甲和盾牌——有護甲的人護甲不吸收；正面舉著防暴盾的人照吃全額', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 60, OY, Math.PI); place(room, C, OX + 120, OY, Math.PI);
    room.debug(B, { cmd: 'armor', v: 60 });
    room.debug(C, { cmd: 'kit', w: ['shield'] }); C.in.bits = IN.ALT; C.in.aim = Math.PI;
    run(room, 3); clearAll(room);
    assert(C.blocking, '丙要舉著盾');
    const hb = B.hp, hc = C.hp;
    tap(room, A, IN.SKILL, 2); run(room, sec(0.6));
    const h1 = hitsOn(A, B.id)[0], h2 = hitsOn(A, C.id)[0];
    assert(h1 && h1[3] === HUNT.damage && h1[12] === 0 && B.armor === 60 && hb - B.hp === HUNT.damage, '護甲：' + JSON.stringify([h1 && h1[3], h1 && h1[12], B.armor]));
    assert(h2 && h2[3] === HUNT.damage && h2[8] === 1 && hc - C.hp === HUNT.damage, '盾：' + JSON.stringify(h2 && [h2[3], h2[8]]));
    C.in.bits = 0; tank(C);
    return '護甲 60 沒動；舉盾的人 −' + (hc - C.hp);
  });
  await test('強制擊飛：第 0 級的溫迪戈（不屈：不會被擊退、暈眩減半）照樣被撞開、暈眩 0.8 秒', () => {
    farAway(C, D);
    as(B, 'wendigo');
    place(room, A, OX, OY, 0); place(room, B, OX + 70, OY - 3, Math.PI);
    run(room, 2); clearAll(room);
    assert(B.chr.resist.knockback === 0 && B.hl === 0, '溫迪戈第 0 級');
    const x0 = B.x, y0 = B.y; let stun = 0;
    tap(room, A, IN.SKILL, 2);
    run(room, sec(0.6), () => { if (!stun && room.time < B.stunUntil) stun = B.stunUntil - room.time; return false; });
    assert(Math.hypot(B.x - x0, B.y - y0) > 25, '被撞開：' + Math.round(Math.hypot(B.x - x0, B.y - y0)));
    near(stun, HUNT.stun, 0.06, '暈眩（不減半）');
    near(A.x - OX, HUNT.distance, 3, '衝完整段');
    return '撞開 ' + Math.round(Math.hypot(B.x - x0, B.y - y0)) + ' px、暈眩 ' + stun.toFixed(2) + ' 秒';
  });
  await test('第 2 級以上的溫迪戈撞不動：只受到傷害和破防，不擊飛、不暈眩；衝撞在他面前停下，後面的人沒被撞到', () => {
    farAway(D);
    place(room, A, OX, OY, 0); place(room, B, OX + 70, OY, Math.PI); place(room, C, OX + 110, OY, Math.PI);
    room.debug(B, { cmd: 'hunger', n: WEN.hunger.tiers[1].at, full: true });
    run(room, 2); clearAll(room);
    assert(B.hl === 2 && room.unmovable(B) && !room.unmovable(C), '溫迪戈第 2 級');
    const x0 = B.x, y0 = B.y, hp0 = B.hp;
    tap(room, A, IN.SKILL, 2); run(room, sec(0.6));
    assert(hp0 - B.hp === HUNT.damage && hitsOn(A, B.id).length === 1, '受到傷害：' + (hp0 - B.hp));
    assert(Math.hypot(B.x - x0, B.y - y0) < 0.5 && room.time >= B.stunUntil && B.stunUntil === 0, '沒被撞開、沒暈眩');
    assert(room.time < B.gbUntil && ev(A, 'gk', (e) => e[1] === B.id).length === 1 && ev(A, 'la', (e) => e[1] === B.id).length === 0, '破防了、沒有撞飛');
    assert(A.x < B.x - PR * 2 && A.x > B.x - 30 && !A.dash, '停在他面前：' + Math.round(B.x - A.x));
    assert(ev(A, 'cs', (e) => e[2] === 21 && e[3] === B.id && e[5] === HUNT.uid).length === 1, '被擋下的事件');
    assert(hitsOn(A, C.id).length === 0, '後面的人沒被撞到');
    // Boss 也是不動的目標（這裡只看判斷，真正的 Boss 房在 test/v10-boss.js）
    C.bo = true; const boss = room.unmovable(C); C.bo = false;
    assert(boss, 'Boss 是不動的目標');
    tank(B);
    return '停在他前面 ' + Math.round(B.x - A.x) + ' px';
  });

  // ================================================================== E 斬首
  group('E 斬首');
  await test('連斬 5 下：前 4 下各 10、最後一下 20（共 60），約 0.6 秒砍完；冷卻 8 秒；最後一下把人劈退', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 26, OY, Math.PI);
    run(room, 2); clearAll(room);
    const x0 = B.x; let t0 = room.time, tEnd = 0, acts = 0;
    tap(room, A, IN.SKILL2, 2);
    run(room, sec(1.2), () => { if (rowOf(A)[7] === ACT.BEHEAD) acts++; if (!tEnd && ev(A, 'cs', (e) => e[2] === 2 && e[5] === BEHEAD.uid).length) tEnd = room.time; return false; });
    const hs = hitsOn(A, B.id), cuts = ev(A, 'cs', (e) => e[2] === 20 && e[5] === BEHEAD.uid);
    assert(hs.length === 5 && hs.slice(0, 4).every((h) => h[3] === BEHEAD.damage) && hs[4][3] === BEHEAD.finishDamage && sum(hs) === 60, '傷害：' + JSON.stringify(hs.map((h) => h[3])));
    assert(hs[4][13] === 1 && hs.slice(0, 4).every((h) => h[13] === 0) && hs.every((h) => h[7] === W.weaponConfig.charSkillWs[1] && h[10] === 0), '最後一下是重擊；武器代號是 E 那一格；不暴擊');
    assert(cuts.length === 5 && cuts.map((e) => e[3]).join() === '1,2,3,4,5' && cuts[4][10] === 1 && cuts.every((e) => e[6] === 1), '每一下的事件：' + JSON.stringify(cuts.map((e) => [e[3], e[6], e[10]])));
    near(tEnd - t0, BEHEAD.total + 2 / TICK, 0.08, '砍完的時間');
    assert(acts >= sec(BEHEAD.total) - 3, '動作代號 BEHEAD：' + acts + ' 個 tick');
    assert(B.x - x0 > 15, '最後一下劈退：' + Math.round(B.x - x0));
    near(st(room, A).ccd[BEHEAD.uid], BEHEAD.cooldown - 1.2 - 2 / TICK, 0.15, '冷卻（從按下去開始算）');
    return hs.map((h) => h[3]).join('、') + '，' + (tEnd - t0).toFixed(2) + ' 秒';
  });
  await test('施放中方向鎖住、不能自己走（每一下只往前踏一小步）；只砍得到扇形裡的人', () => {
    place(room, A, OX + 40, OY, 0); place(room, B, OX + 40 + 26, OY, Math.PI); place(room, C, OX + 40 - 26, OY, 0); place(room, D, OX + 40, OY + 30, 0);      // C 在背後、D 在正側面
    run(room, 2); clearAll(room);
    const x0 = A.x, y0 = A.y;
    tap(room, A, IN.SKILL2, 2);
    A.in.bits = IN.UP | IN.FIRE; A.in.aim = Math.PI / 2;        // 一邊想往上走、把準心轉到下面、按著攻擊
    let aimOk = true, swung = false;
    run(room, sec(BEHEAD.total) - 2, () => { if (A.bh && Math.abs(A.aim) > 0.01) aimOk = false; if (A.swing) swung = true; return false; });
    A.in.bits = 0; A.in.aim = 0;
    assert(aimOk && !swung, '方向鎖住、不能普攻');
    near(A.y, y0, 0.5, '不能自己走');
    near(A.x - x0, BEHEAD.step * (BEHEAD.hits - 1), BEHEAD.step + 0.5, '往前踏的距離');
    run(room, sec(0.4));
    assert(hitsOn(A, B.id).length === 5 && hitsOn(A, C.id).length === 0 && hitsOn(A, D.id).length === 0, '只砍到前面的人：' + [B, C, D].map((p) => hitsOn(A, p.id).length));
    return '往前 ' + (A.x - x0).toFixed(0) + ' px；背後、側面的人沒事';
  });
  await test('被暈眩就中斷（冷卻照算）；護甲照樣吸收（無視防禦只限騎馬衝撞）', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 26, OY, Math.PI); room.debug(B, { cmd: 'armor', v: 60 });
    run(room, 2); clearAll(room);
    tap(room, A, IN.SKILL2, 2); run(room, sec(0.15));
    assert(A.bh && A.bh.n >= 1 && A.bh.n < 5, '砍到一半：' + (A.bh && A.bh.n));
    A.stunUntil = room.time + 0.5; run(room, 2);
    assert(!A.bh && ev(A, 'cs', (e) => e[2] === 2 && e[5] === BEHEAD.uid && e[6] === 2).length === 1, '中斷');
    run(room, sec(0.8));
    const hs = hitsOn(A, B.id);
    assert(hs.length < 5 && hs.length >= 1 && hs[0][12] > 0 && B.armor < 60, '只砍了前幾下；護甲有吸收：' + JSON.stringify(hs.map((h) => [h[3], h[12]])));
    assert(st(room, A).ccd[BEHEAD.uid] > BEHEAD.cooldown - 2, '冷卻照算');
    return '砍了 ' + hs.length + ' 下就被打斷';
  });

  // ================================================================== X 奔馳吧
  group('X 奔馳吧');
  await test('騎上馬：移速再 +60%（一秒 160 px），最多 5 秒；時間到自動下馬，冷卻 14 秒從下馬開始算', () => {
    const ln = Fd.lane(220);
    farAway(B, C, D);
    place(room, A, ln.x + 10, ln.y, 0); run(room, 2); clearAll(room);
    tap(room, A, IN.SWAP, 2);
    assert(A.ride && CH.mountedOfBits(rowOf(A)[8] || 0) && A.snap.me.mt[0] > MOUNT.duration - 0.2 && A.snap.me.mt[1] === 0, '騎上去了：' + JSON.stringify(A.snap.me.mt));
    const x0 = A.x;
    A.in.bits = IN.RIGHT; run(room, sec(1)); A.in.bits = 0;
    near(A.x - x0, DU.stats.speed * MOUNT.moveMult, 5, '一秒走的距離');
    let offAt = 0; const t0 = room.time - 1 - 2 / TICK;
    run(room, sec(5), () => { if (!A.ride) { offAt = room.time; return true; } return false; });
    near(offAt - t0, MOUNT.duration, 0.1, '騎了幾秒');
    assert(ev(A, 'cs', (e) => e[2] === 1 && e[5] === MOUNT.uid).length === 1 && ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid && e[3] === 0).length === 1, '上馬、下馬的事件');
    near(st(room, A).ccd[MOUNT.uid], MOUNT.cooldown, 0.1, '冷卻從下馬開始算');
    run(room, 1);
    assert(!CH.mountedOfBits(rowOf(A)[8] || 0) && A.snap.me.mt[0] === 0 && A.snap.me.mt[1] > MOUNT.cooldown - 0.2, '快照：' + JSON.stringify(A.snap.me.mt));
    tap(room, A, IN.SWAP, 2); run(room, 3);
    assert(!A.ride, '冷卻中騎不上去');
    return Math.round(DU.stats.speed * MOUNT.moveMult) + ' px／秒，騎了 ' + (offAt - t0).toFixed(2) + ' 秒';
  });
  await test('騎乘中不能普攻；再按一次 X 提前下馬（冷卻從那一刻算），下馬後才揮得出去', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, Math.PI); run(room, 2); clearAll(room);
    tap(room, A, IN.SWAP, 2);
    let swung = false;
    A.in.bits = IN.FIRE; run(room, sec(0.8), () => { if (A.swing) swung = true; return false; }); A.in.bits = 0;
    assert(A.ride && !swung && ev(A, 'sw').length === 0, '騎乘中不能普攻');
    run(room, 2);
    tap(room, A, IN.SWAP, 2);
    assert(!A.ride && ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid && e[3] === 1).length === 1, '提前下馬');
    near(st(room, A).ccd[MOUNT.uid], MOUNT.cooldown - 2 / TICK, 0.1, '冷卻從下馬那一刻算');
    A.in.bits = IN.FIRE; run(room, sec(0.4)); A.in.bits = 0;
    assert(ev(A, 'sw').length >= 1, '下馬後可以普攻');
    return '提前下馬後冷卻 ' + st(room, A).ccd[MOUNT.uid].toFixed(1) + ' 秒';
  });
  await test('撞到敵人：10 傷害並破防 1.5 秒，無視護甲；同一個人 1.5 秒內只算一次', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 50, OY, Math.PI); room.debug(B, { cmd: 'armor', v: 60 });
    run(room, 2); clearAll(room);
    room.debug(A, { cmd: 'ride', t: 6 });
    const times = [];
    let dirR = true;
    run(room, sec(4.5), () => {
      A.in.bits = dirR ? IN.RIGHT : IN.LEFT;
      if (dirR && A.x > B.x + 34) dirR = false; else if (!dirR && A.x < B.x - 34) dirR = true;
      const n = hitsOn(A, B.id).length; if (n > times.length) times.push(room.time);
      if (B.kvx || B.kvy) { B.kvx = 0; B.kvy = 0; }        // 把他留在原地，才踩得到同一個人
      room.debug(B, { cmd: 'tp', x: OX + 50, y: OY });
      return false;
    });
    A.in.bits = 0;
    const hs = hitsOn(A, B.id);
    assert(hs.length >= 2 && hs.every((h) => h[3] === MOUNT.ramDamage && h[12] === 0 && h[7] === W.weaponConfig.mountW) && B.armor === 60, '每次 10、護甲沒吸收：' + JSON.stringify(hs.map((h) => [h[3], h[12]])));
    for (let i = 1; i < times.length; i++) assert(times[i] - times[i - 1] >= MOUNT.ramEvery - 0.001, '兩次間隔 ' + (times[i] - times[i - 1]).toFixed(2));
    assert(hs.length <= 4, '4.5 秒最多 4 次：' + hs.length);
    assert(ev(A, 'gk', (e) => e[1] === B.id && e[2] === MOUNT.guardBreak).length === hs.length, '破防事件');
    return hs.length + ' 次，間隔 ' + times.slice(1).map((t, i) => (t - times[i]).toFixed(2)).join('、') + ' 秒';
  });
  await test('破防：被撞到的人 1.5 秒內舉不起盾（防暴盾、戟與盾都是），時間到又舉得起來', () => {
    farAway(D);
    room.debug(B, { cmd: 'kit', w: ['shield'] }); as(C, 'wendigo');
    place(room, A, OX, OY, 0); place(room, B, OX + 40, OY, Math.PI); place(room, C, OX + 80, OY, Math.PI);
    B.in.bits = IN.ALT; C.in.bits = IN.ALT; B.in.aim = Math.PI; C.in.aim = Math.PI;
    run(room, 3); clearAll(room);
    assert(B.blocking && C.blocking, '兩個人都舉著盾');
    room.debug(A, { cmd: 'ride', t: 4 });
    A.in.bits = IN.RIGHT;
    let t1 = 0;
    run(room, sec(1.2), () => { if (!t1 && hitsOn(A, C.id).length) t1 = room.time; return !!t1; });
    A.in.bits = 0; room.debug(A, { cmd: 'ride', t: 0 }); place(room, A, far.x, far.y, 0);
    assert(hitsOn(A, B.id).length === 1 && hitsOn(A, C.id).length === 1 && hitsOn(A, B.id)[0][8] === 1 && hitsOn(A, C.id)[0][3] === MOUNT.ramDamage, '兩個人都被撞到（盾擋不住）');
    run(room, 2);
    assert(!B.blocking && !C.blocking && (B.bits & IN.ALT) && CH.brokenOfBits(rowOf(A, B.id) ? rowOf(A, B.id)[8] : rowOf(B)[8]), '被破防：按著右鍵也舉不起來');
    assert(C.snap.me.gk > 1 && C.snap.me.gk <= MOUNT.guardBreak, '自己看得到還剩幾秒：' + C.snap.me.gk);
    let upAt = 0;
    run(room, sec(2), () => { if (!upAt && C.blocking) upAt = room.time; return !!upAt; });
    near(upAt - t1, MOUNT.guardBreak, 0.08, '破防的時間');
    run(room, sec(0.5));
    assert(B.blocking && !CH.brokenOfBits(rowOf(B)[8] || 0), '時間到又舉得起來');
    B.in.bits = 0; C.in.bits = 0; tank(B, C);
    return (upAt - t1).toFixed(2) + ' 秒後才舉得起來';
  });
  await test('騎乘中可以直接放 Q（放完還在馬上）；放 E 會先下馬再砍', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 100, OY, Math.PI); run(room, 2); clearAll(room);
    tap(room, A, IN.SWAP, 2); run(room, 4);
    tap(room, A, IN.SKILL, 2); run(room, sec(0.7));
    assert(A.ride && !A.dash && A.x - OX > HUNT.distance - 5 && hitsOn(A, B.id).some((h) => h[3] === HUNT.damage), 'Q 放完還在馬上：' + JSON.stringify([!!A.ride, Math.round(A.x - OX)]));
    assert(ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid).length === 0, '沒有下馬');
    place(room, B, A.x + 26, OY, Math.PI); A.in.aim = 0; run(room, 2); clearAll(room);
    assert(A.ride, '還在馬上');
    tap(room, A, IN.SKILL2, 2);
    assert(!A.ride && A.bh && ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid && e[3] === 2).length === 1, '放 E：先下馬（原因 2）');
    run(room, sec(0.9));
    assert(hitsOn(A, B.id, (h) => h[7] === W.weaponConfig.charSkillWs[1]).length === 5, 'E 照樣砍完 5 下');
    near(st(room, A).ccd[MOUNT.uid], MOUNT.cooldown - 0.9 - 2 / TICK, 0.15, '騎乘的冷卻從下馬開始算');
    return 'Q 之後還在馬上；E 先下馬';
  });
  await test('被暈眩就摔下馬；被震懾的時候騎不上去；撞上第 2 級的溫迪戈推不動、自己被彈開', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 150, OY, Math.PI); run(room, 2); clearAll(room);
    tap(room, A, IN.SWAP, 2);
    A.stunUntil = room.time + 0.3; run(room, 2);
    assert(!A.ride && ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid && e[3] === 3).length === 1, '被暈眩：摔下馬');
    place(room, A, OX, OY, 0); run(room, 1); clearAll(room);
    room.debug(A, { cmd: 'mute', t: 2 });
    tap(room, A, IN.SWAP, 2); run(room, 2);
    assert(!A.ride && ev(A, 'cs', (e) => e[2] === 0 && e[5] === MOUNT.uid).length >= 1, '被震懾：騎不上去');
    // 撞上不動的目標
    as(B, 'wendigo');
    place(room, A, OX, OY, 0); place(room, B, OX + 50, OY, Math.PI); room.debug(B, { cmd: 'hunger', n: WEN.hunger.tiers[1].at, full: true });
    run(room, 2); clearAll(room);
    room.debug(A, { cmd: 'ride', t: 4 });
    const bx = B.x, hp0 = B.hp; let minGap = 1e9, bounced = false;
    A.in.bits = IN.RIGHT;
    run(room, sec(0.6), () => { minGap = Math.min(minGap, B.x - A.x); if (A.kvx < -20) bounced = true; return false; });
    A.in.bits = 0;
    assert(hp0 - B.hp === MOUNT.ramDamage && Math.abs(B.x - bx) < 0.5 && room.time < B.gbUntil + 1, '受傷、破防、推不動：' + JSON.stringify([hp0 - B.hp, B.x - bx]));
    assert(bounced && ev(A, 'cs', (e) => e[2] === 21 && e[5] === MOUNT.uid && e[3] === B.id).length === 1, '自己被彈開');
    room.debug(A, { cmd: 'ride', t: 0 }); tank(B);
    return '最近只到 ' + minGap.toFixed(0) + ' px';
  });
  await test('死在馬上：騎乘結束；重生後是走路的樣子、可以照常行動', () => {
    farAway(C, D);
    place(room, A, OX, OY, 0); place(room, B, OX + 100, OY, Math.PI); run(room, 2); clearAll(room);
    tap(room, A, IN.SWAP, 2);
    assert(A.ride, '騎上去');
    room.damage(A, B, 999, { kind: 'skill', w: WI.bat, dir: 0, kb: 0, stun: 0, x: A.x, y: A.y, pure: true });
    run(room, 2);
    assert(!A.alive && !A.ride && !A.bh && ev(A, 'cs', (e) => e[2] === 2 && e[5] === MOUNT.uid && e[3] === 4).length === 1, '死亡：下馬');
    A.respawnAt = 0; run(room, 2);
    assert(A.alive && !A.ride && A.chr.id === 'dullahan' && A.hp === 110 && !CH.mountedOfBits(rowOf(A)[8] || 0), '重生');
    return '下馬、重生正常';
  });

  // ================================================================== 模式、電腦對手、打包
  group('模式、電腦對手、單機打包');
  await test('用配置進場（一般房、近戰競技）：角色是杜拉罕、武器是荊棘大劍、生命 110', () => {
    for (const mode of ['ffa', 'melee']) {
      const r = mkRoom({ legacy: false, mode });
      const X = join(r, '甲', { loadout: Loadout.normalize({ c: 'dullahan' }) });
      assert(X.chr.id === 'dullahan' && X.maxHp === 110 && X.slots.join() === String(WI.thornblade) && r.info(X).ch === 'dullahan', mode + '：' + JSON.stringify([X.chr.id, X.maxHp, X.slots]));
    }
    return 'ffa、melee';
  });
  await test('電腦對手會選杜拉罕，也會用：一場打下來騎過馬、放過狂野狩獵和斬首，並造成傷害', () => {
    assert(Bots.ARCHETYPES.filter((a) => a.c === 'dullahan').length >= 1, '電腦對手的角色清單有杜拉罕');
    let seed = 12345; const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const r = mkRoom({ legacy: false, map: 'base' });
    const bp = r.addPlayer({ id: 'bot-1', emit() {} }, '電腦', { loadout: Loadout.normalize({ c: 'dullahan' }) });
    const t1 = join(r, '靶一', { loadout: Loadout.normalize({ c: 'wendigo' }) }), t2 = join(r, '靶二', { loadout: Loadout.normalize({ c: 'vampire' }) });
    const brain = new Bots.Bot(r, bp, 'hard', rnd);
    const used = { mount: 0, dash: 0, behead: 0 }; let dealt = 0;
    const o2 = H.finder(r.map).area(320, 100);
    r.debug(bp, { cmd: 'tp', x: o2.x + 20, y: o2.y + 50 }); r.debug(t1, { cmd: 'tp', x: o2.x + 240, y: o2.y + 40 }); r.debug(t2, { cmd: 'tp', x: o2.x + 280, y: o2.y + 70 });
    for (let i = 0; i < sec(40); i++) {
      brain.tick();
      for (const p of [t1, t2]) { r.onInput(p, [++p.in.seq, 0, Math.PI, 0]); if (p.alive && p.hp < p.maxHp * 0.4) p.hp = p.maxHp; if (!p.alive) p.respawnAt = 0; }
      if (bp.alive && bp.hp < 60) bp.hp = bp.maxHp;
      r.step();
      for (const e of r.events) {
        if (e[0] === 'cs' && e[1] === bp.id && e[2] === 1) { const k = CH.skillByUid(DU, e[5]); if (k) used[k.kind]++; }
        if (e[0] === 'hit' && e[2] === bp.id) { dealt += e[3]; brain.hurt && 0; }
      }
      r.broadcast();
    }
    assert(used.mount >= 1 && used.dash >= 1 && used.behead >= 1 && dealt > 150, '用過的技能：' + JSON.stringify(used) + '，傷害 ' + dealt);
    return '騎馬 ' + used.mount + ' 次、狂野狩獵 ' + used.dash + ' 次、斬首 ' + used.behead + ' 次，造成 ' + dealt + ' 傷害';
  });
  await test('單機模式的對戰程式有打包 server/dullahan.js', () => {
    const src = require('../tools/solo-bundle.js').bundle(path.join(__dirname, '..'));
    assert(/server\/dullahan\.js/.test(src) && /tryMount/.test(src) && /thornblade/.test(src), '打包內容');
    return (src.length / 1024).toFixed(0) + ' KB';
  });

  // ================================================================== 角色圖
  group('角色圖（public/js/rider.js）');
  await test('48×48、俯視：位置在格子正中間；24 個姿勢（V0.30 多三格受擊） × 8 個方向都有畫、沒有碰到格子的邊；朝右和朝下是同一個輪廓轉 90 度', () => {
    const T = Rider.build(DU.look), n = T.cell;
    assert(n === 48 && T.ax === 24 && T.ay === 24 && T.poses === Rider.POSES && T.poses === 24 && T.dirs === 8 && T.w === 24 * 48 && T.h === 8 * 48, '格式：' + JSON.stringify([n, T.ax, T.ay, T.poses]));
    const count = (d, p) => { let c = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[(d * n + y) * T.w + p * n + x]) c++; return c; };
    const sig = (d, p) => { let s = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = ((d * n + y) * T.w + p * n + x) * 4; s += T.data[i] + ',' + T.data[i + 1] + ',' + T.data[i + 3] + ';'; } return s; };
    const seen = new Set(); let edge = 0, min = 1e9;
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      const c = count(d, p); min = Math.min(min, c); seen.add(sig(d, p));
      for (let k = 0; k < n; k++) if (T.solid[(d * n) * T.w + p * n + k] || T.solid[(d * n + n - 1) * T.w + p * n + k] || T.solid[(d * n + k) * T.w + p * n] || T.solid[(d * n + k) * T.w + p * n + n - 1]) edge++;
    }
    assert(min > 250 && edge === 0, '每一格都有畫（最少 ' + min + ' 像素）、沒碰到邊（' + edge + '）');
    assert(seen.size === 8 * T.poses, '每一格都不一樣：' + seen.size + '／' + 8 * T.poses);
    // 朝右（0）的寬高 ≈ 朝下（2）的高寬：真的是從正上方看的
    const box = (d, p) => { let x0 = n, x1 = 0, y0 = n, y1 = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[(d * n + y) * T.w + p * n + x]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x1 - x0 + 1, y1 - y0 + 1]; };
    for (const p of [Rider.POSE.IDLE, Rider.POSE.RIDE, Rider.POSE.CHARGE]) { const a = box(0, p), b = box(2, p); assert(Math.abs(a[0] - b[1]) <= 2 && Math.abs(a[1] - b[0]) <= 2, '姿勢 ' + p + '：朝右 ' + a + '、朝下 ' + b); }
    return '最少 ' + min + ' 像素；' + seen.size + ' 格都不一樣';
  });
  await test('沒有頭：頸部的斷口有藍火；騎馬的格子比走路的大很多，有鬃毛、尾巴、眼睛的位置；劍尖伸到身體外面', () => {
    const T = Rider.build(DU.look), n = T.cell, P = Rider.POSE;
    const blue = (x, y, d, p) => { let c = 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const i = ((d * n + y + dy) * T.w + p * n + x + dx) * 4; if (T.data[i + 2] > 200 && T.data[i + 2] > T.data[i] + 60) c++; } return c; };
    const count = (d, p) => { let c = 0; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (T.solid[(d * n + y) * T.w + p * n + x]) c++; return c; };
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      const I = T.info[d][p];
      assert(I && I.neck && T.head[d][p] === I.neck && blue(I.neck[0], I.neck[1], d, p) >= 2, '方向 ' + d + ' 姿勢 ' + p + '：頸部要有藍火');
      assert(I.tip && Math.hypot(I.tip[0] - 24, I.tip[1] - 24) > 9 && I.tip[0] >= 0 && I.tip[0] < n && I.tip[1] >= 0 && I.tip[1] < n, '劍尖：' + I.tip);
      if (p >= P.RIDE && p !== P.HURT && p !== P.HURT_FWD) assert(I.mane && I.mane.length >= 2 && I.tail && I.eyes && I.eyes.length === 2, '騎馬的格子要有鬃毛、尾巴、眼睛');
      else assert(!I.mane && !I.tail, '走路的格子沒有馬');
    }
    const foot = count(0, P.IDLE), ride = count(0, P.RIDE);
    assert(ride > foot * 1.25, '騎馬的比走路的大：' + ride + ' vs ' + foot);
    // 重劈的劍尖在正前方最遠的地方
    const chop = T.info[0][P.CHOP].tip, wind = T.info[0][P.CHOP_WIND].tip;
    assert(chop[0] > 40 && wind[0] < 16, '重劈：劍從背後（' + wind + '）劈到身前（' + chop + '）');
    return '走路 ' + foot + ' 像素、騎馬 ' + ride + ' 像素';
  });

  finish();
})();
