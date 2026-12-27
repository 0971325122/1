'use strict';
/*
 * PIXEL ARENA - V0.9 喪屍模式的測試
 *
 *   合作 PvE：房間裡的玩家同一隊、互相打不到（近戰、子彈、爆炸、技能都一樣），一起對抗電腦控制的喪屍
 *   無盡波次：一波一波、每波更多更硬；兩種喪屍（普通喪屍：慢、貼身咬；特殊感染者：快、血少、直撲）
 *   倒下 15 秒復活；全員同時倒下 → 結算（波數、存活時間、每人擊殺）
 *   喪屍會繞過牆追最近的玩家；擊殺喪屍照樣觸發角色的擊殺類效果（溫迪戈的食人巫術、吸血鬼的血宴）
 *   排行榜多一欄最高波數（資料庫 008）
 *
 * 和 test/v081-balance.js 同一套做法：直接在這個行程裡開房間（server/room.js），不開網路連線。
 * 數值一律讀設定檔（shared/modes.js 的 zombie.horde、shared/characters.js 的 zombie／infected），
 * 只有使用者指定的（15 秒復活、慢／快、血較少、每波更多）是寫死的。
 *
 *   執行： npm run test:zombie
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./harness.js');
const { test, group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const MODES = require('../shared/modes.js');
const PROGRESS = require('../shared/progress.js');
const { Room } = require('../server/room.js');
const { Store } = require('../server/store.js');
const { LocalServer } = require('../server/local.js');
const { segClear } = require('../server/bots.js');
const { fieldOf } = require('../server/zombies.js');
const { WEAPONS } = W;
const WI = W.weaponConfig.index;
const TICK = CFG.TICK_RATE;
const ZM = MODES.get('zombie'), HZ = ZM.horde;
const ZW = CH.get('zombie'), ZI = CH.get('infected'), BITE = WEAPONS[WI.zbite], CLAW = WEAPONS[WI.zclaw];

function mkRoom(opts) { return new Room('z', Object.assign({ mode: 'zombie', map: 'ruins', testHooks: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, c) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: { c: c || 'vampire', t: null, e: {} } });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each && each(i)) return i + 1;
  }
  return n;
}
const sec = (s) => Math.round(s * TICK);
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
const zombies = (room) => room.horde.pool.filter((z) => z.alive);
// 把波次停住：不出下一波（測試自己用 zspawn 放喪屍）
function hold(room) { const h = room.horde; h.clear(); h.phase = 0; h.toSpawn = 0; h.nextAt = Infinity; }
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.invulnUntil = 0; }
const hitOf = (p, f) => ev(p, 'hit', f);

(async () => {
  console.log('PIXEL ARENA V0.9 喪屍模式測試');

  // ================================================================== 設定檔
  group('設定檔');
  await test('模式：喪屍模式（合作、15 秒復活、一個人就能開打、沒有時間和擊殺上限），數字都在 shared/modes.js', () => {
    assert(ZM && ZM.name === '喪屍模式' && MODES.order.includes('zombie'), '模式清單裡沒有喪屍模式：' + MODES.order);
    assert(ZM.coop === true && ZM.respawn === 15 && ZM.minPlayers === 1 && !ZM.timeLimit && !ZM.scoreLimit, '模式規則：' + JSON.stringify([ZM.coop, ZM.respawn, ZM.minPlayers, ZM.timeLimit, ZM.scoreLimit]));
    assert(ZM.guns && ZM.melee && ZM.skills && ZM.throwables && ZM.pickups, '角色、技能、裝備、地圖物品照一般模式');
    for (const k of ['first', 'breakTime', 'count', 'countAdd', 'perPlayer', 'maxAlive', 'spawnEvery', 'spawnBatch', 'hpGrowth', 'damageGrowth', 'speedGrowth', 'speedMax', 'minDist', 'edgeShare'])
      assert(Number.isFinite(HZ[k]), '設定檔少了 horde.' + k);
    assert(HZ.countAdd > 0 && HZ.hpGrowth > 0 && HZ.special && HZ.special.from >= 1, '每波更多、更硬、特殊感染者從第幾波開始：' + JSON.stringify(HZ.special));
    assert(/^0\.(9|\d\d)\.\d+$/.test(CFG.VERSION), '版本：' + CFG.VERSION);        // V0.9.1 起照 0.9.x 檢查；V0.10 起 0.10 以後也算
    return '第 1 波 ' + HZ.count + ' 隻、每波 +' + HZ.countAdd + '；生命每波 +' + HZ.hpGrowth * 100 + '%、傷害 +' + HZ.damageGrowth * 100 + '%；同時最多 ' + HZ.maxAlive + ' 隻';
  });
  await test('兩種喪屍：普通喪屍走得慢、貼身咬；特殊感染者跑得快、血較少、會直撲。玩家選不到牠們', () => {
    const VA = CH.get('vampire');
    assert(ZW && ZI && ZW.npc && ZI.npc, '角色資料裡要有 zombie、infected（npc）');
    assert(CH.list.slice(0, 5).map((c) => c.id).join() === 'default,blade,vampire,wendigo,lich', '原本的角色編號不能動：' + CH.list.map((c) => c.id));
    assert(ZW.stats.speed < VA.stats.speed && ZI.stats.speed > VA.stats.speed, '普通喪屍比玩家慢、特殊感染者比玩家快：' + JSON.stringify([ZW.stats.speed, VA.stats.speed, ZI.stats.speed]));
    assert(ZI.stats.hp < ZW.stats.hp, '特殊感染者血比較少：' + JSON.stringify([ZI.stats.hp, ZW.stats.hp]));
    assert(BITE.type === 'melee' && BITE.charOnly === 'zombie' && BITE.grip && CLAW.charOnly === 'infected' && CLAW.cooldown < BITE.cooldown, '撕咬、抓撓：' + JSON.stringify([BITE.grip, CLAW.cooldown]));
    assert(ZI.skills[0] && ZI.skills[0].kind === 'dash' && ZI.skills[0].name === '直撲', '特殊感染者的 Q 是直撲');
    assert(!CH.allowed('zombie') && !CH.allowed('infected') && !CH.visible().some((c) => c.npc), '玩家選不到喪屍');
    return '普通喪屍 ' + ZW.stats.hp + ' 血／移速 ' + ZW.stats.speed + '（咬 ' + BITE.damage + '）；特殊感染者 ' + ZI.stats.hp + ' 血／移速 ' + ZI.stats.speed + '（抓 ' + CLAW.damage + '、直撲 ' + ZI.skills[0].damage + '）';
  });

  // ================================================================== 波次
  group('波次');
  const room = mkRoom();
  const A = join(room, '甲', 'vampire');
  await test('一個人就開打：倒數 ' + HZ.first + ' 秒後出第 1 波；快照有波次資訊', () => {
    run(room, 3);
    assert(room.match.state === 1, '一個人應該就開打：' + room.match.state);
    const z0 = ev(A, 'zw', (e) => e[2] === 0)[0];
    assert(z0 && z0[3] === HZ.first, '開打的倒數事件：' + JSON.stringify(z0));
    run(room, sec(HZ.first) + 3);
    const z1 = ev(A, 'zw', (e) => e[2] === 1)[0];
    assert(z1 && z1[1] === 1 && z1[3] === room.horde.countOf(1), '第 1 波開始：' + JSON.stringify(z1));
    assert(Array.isArray(A.snap.zw) && A.snap.zw[0] === 1 && A.snap.zw[1] === 1 && A.snap.zw[2] > 0, '快照的波次：' + JSON.stringify(A.snap.zw));
    return '第 1 波 ' + z1[3] + ' 隻；快照 ' + JSON.stringify(A.snap.zw);
  });
  await test('喪屍從離玩家夠遠的地方冒出來，名單裡標成 npc、不佔玩家名額、不上排行', () => {
    A.invulnUntil = Infinity;
    run(room, sec(2));
    const zs = zombies(room);
    assert(zs.length > 0, '2 秒後場上應該有喪屍');
    for (const z of zs) assert(z.zb && z.id > room.maxPlayers, '喪屍的編號從 maxPlayers + 1 起：' + z.id);
    assert(room.size === 1 && !room.full, '喪屍不算人數：' + room.size);
    assert(room.ranking().every((p) => !p.zb), '名次表不含喪屍');
    const zr = (A.snap.p || []).filter((r) => r[0] > room.maxPlayers);
    assert(zr.length === zs.length || zr.length > 0, '快照看得到喪屍');
    return '場上 ' + zs.length + ' 隻（編號 ' + zs.map((z) => z.id).join('、') + '）';
  });
  await test('一波清完 → 休息 ' + HZ.breakTime + ' 秒 → 下一波更多；喪屍的生命跟著波數變多', () => {
    const counts = [];
    for (let wave = 1; wave <= 3; wave++) {
      // 把這一波的喪屍全部打倒（甲打的，算甲的擊殺）
      let guard = 0;
      while (room.horde.wave === wave && room.horde.phase === 1 && guard++ < sec(60)) {
        for (const z of zombies(room)) { z.invulnUntil = 0; room.damage(z, A, 9999, { kind: 'melee', w: WI.claws, dir: 0, kb: 0, stun: 0, x: z.x, y: z.y, nocrit: true }); }
        run(room, 1);
      }
      const done = ev(A, 'zw', (e) => e[2] === 2 && e[1] === wave)[0];
      assert(done && done[3] === HZ.breakTime, '第 ' + wave + ' 波清除事件：' + JSON.stringify(done));
      run(room, sec(HZ.breakTime) + 3);
      const st = ev(A, 'zw', (e) => e[2] === 1 && e[1] === wave + 1)[0];
      assert(st, '第 ' + (wave + 1) + ' 波沒有開始');
      counts.push(st[3]);
    }
    assert(counts[0] < counts[1] && counts[1] < counts[2], '每波更多：' + counts);
    run(room, sec(2));
    const z = zombies(room).find((q) => q.chr.id === 'zombie');
    const g = room.horde.growth(room.horde.wave);
    assert(z && z.maxHp === Math.round(ZW.stats.hp * g.hp) && z.zdm === g.dmg, '第 ' + room.horde.wave + ' 波的普通喪屍：' + JSON.stringify(z && [z.maxHp, z.zdm]));
    return '第 2～4 波：' + counts.join('、') + ' 隻；第 ' + room.horde.wave + ' 波普通喪屍 ' + z.maxHp + ' 血、傷害 ×' + z.zdm.toFixed(2);
  });
  await test('特殊感染者從第 ' + HZ.special.from + ' 波起混在裡面，比例逐波變高', () => {
    const s1 = room.horde.specialOf(1), s2 = room.horde.specialOf(HZ.special.from), s9 = room.horde.specialOf(9);
    assert(s1 === 0 || HZ.special.from === 1, '第 1 波沒有特殊感染者：' + s1);
    assert(s2 > 0 && s9 > s2 && s9 <= HZ.special.shareMax + 1e-9, '比例：' + JSON.stringify([s2, s9]));
    return '第 ' + HZ.special.from + ' 波 ' + Math.round(s2 * 100) + '%、第 9 波 ' + Math.round(s9 * 100) + '%';
  });

  // ================================================================== 合作
  group('合作：同一隊互相打不到');
  const R2 = mkRoom({ map: 'warehouse' });
  const P1 = join(R2, '一', 'wendigo'), P2 = join(R2, '二', 'vampire');
  run(R2, 3); hold(R2);
  const Fd = H.finder(R2.map), lane = Fd.lane(400), LX = lane.x + 40, LY = lane.y;
  await test('近戰、子彈、爆炸、技能打到隊友都沒有傷害；喪屍之間也不會互相傷害', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX + 30, LY, Math.PI); run(R2, 3);
    const h2 = P2.hp;
    P1.in.bits = IN.FIRE; run(R2, sec(1.2)); P1.in.bits = 0; run(R2, 3);
    assert(ev(P1, 'sw', (e) => e[1] === P1.id).length > 0, '甲有揮戟');
    assert(P2.hp === h2, '長戟打到隊友：' + h2 + ' → ' + P2.hp);
    const kinds = [['bullet', WI.pistol], ['explosion', 20], ['skill', W.weaponConfig.charSkillWs[0]], ['melee', WI.halberd]];
    for (const [kind, w] of kinds) {
      const r = R2.damage(P2, P1, 30, { kind, w, dir: 0, kb: 0, stun: 0, x: P2.x, y: P2.y, nocrit: true });
      assert(P2.hp === h2 && r === 3, kind + ' 打到隊友：' + JSON.stringify([r, P2.hp]));
    }
    const z1 = R2.debug(P1, { cmd: 'zspawn', x: LX, y: LY + 60 }).id, z2 = R2.debug(P1, { cmd: 'zspawn', x: LX + 20, y: LY + 60 }).id;
    const Z1 = R2.byId.get(z1), Z2 = R2.byId.get(z2), zh = Z2.hp;
    R2.damage(Z2, Z1, 30, { kind: 'melee', w: WI.zbite, dir: 0, kb: 0, stun: 0, x: Z2.x, y: Z2.y, nocrit: true });
    assert(Z2.hp === zh, '喪屍互咬：' + zh + ' → ' + Z2.hp);
    const r3 = R2.damage(Z2, P1, 30, { kind: 'melee', w: WI.halberd, dir: 0, kb: 0, stun: 0, x: Z2.x, y: Z2.y, nocrit: true });
    assert(Z2.hp < zh, '玩家打喪屍要有傷害：' + JSON.stringify([r3, Z2.hp]));
    hold(R2);
    return '隊友吃到 0 傷害（近戰、子彈、爆炸、技能）；喪屍互咬 0；玩家打喪屍 ' + (zh - Z2.hp);
  });
  await test('子彈穿過隊友，打到後面的喪屍', () => {
    const P3 = join(R2, '三', 'vampire');                // 拿槍的第三人（測完就離開）
    run(R2, 2);
    place(R2, P3, LX, LY, 0); place(R2, P1, LX + 30, LY, Math.PI); place(R2, P2, LX - 200, LY, 0);
    R2.debug(P3, { cmd: 'char', id: CH.baseId }); R2.debug(P3, { cmd: 'kit', w: ['pistol'] });
    const zid = R2.debug(P1, { cmd: 'zspawn', x: LX + 70, y: LY, aim: Math.PI }).id, Z = R2.byId.get(zid);
    R2.debug(P1, { cmd: 'zfreeze', on: true });
    run(R2, 3); clearAll(R2);
    const h1 = P1.hp, zh = Z.hp;
    P3.in.bits = IN.FIRE; run(R2, sec(0.5)); P3.in.bits = 0; run(R2, sec(0.3));
    assert(P3.w === WI.pistol && ev(P3, 'shot', (e) => e[1] === P3.id).length > 0, '丙沒開槍：' + WEAPONS[P3.w].id);
    assert(P1.hp === h1, '子彈打到隊友：' + h1 + ' → ' + P1.hp);
    assert(Z.hp < zh, '後面的喪屍沒被打到：' + zh + ' → ' + Z.hp);
    R2.debug(P1, { cmd: 'zfreeze', on: false }); hold(R2);
    R2.removePlayer(P3.sid); run(R2, 2);
    return '隊友 ' + h1 + ' → ' + P1.hp + '；喪屍 ' + zh + ' → ' + Z.hp;
  });
  await test('破片手榴彈炸到隊友沒傷害，炸到喪屍有', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX + 40, LY + 10, 0);
    const zid = R2.debug(P1, { cmd: 'zspawn', x: LX + 40, y: LY - 10 }).id, Z = R2.byId.get(zid);
    R2.debug(P1, { cmd: 'zfreeze', on: true }); run(R2, 2);
    const h2 = P2.hp, zh = Z.hp;
    R2.explode({ x: LX + 40, y: LY, o: P1.id, osid: P1.sid, id: 9999 }, W.THROWABLES.frag, R2.time);     // 甲丟的破片在甲身前 40 px 爆開
    run(R2, 3);
    assert(P2.hp === h2, '爆炸炸到隊友：' + h2 + ' → ' + P2.hp);
    assert(Z.hp < zh, '爆炸沒炸到喪屍：' + zh + ' → ' + Z.hp);
    assert(R2.allyOwner(P1.id, P1.sid, P2) === true && R2.allyOwner(P1.id, P1.sid, Z) === false, 'allyOwner：' + JSON.stringify([R2.allyOwner(P1.id, P1.sid, P2), R2.allyOwner(P1.id, P1.sid, Z)]));
    R2.debug(P1, { cmd: 'zfreeze', on: false }); hold(R2);
    return '隊友不扣血；喪屍 ' + zh + ' → ' + Z.hp;
  });

  // ================================================================== 喪屍的行為
  group('喪屍：尋路、攻擊');
  await test('普通喪屍會繞過牆追最近的玩家', () => {
    // 找一組：中間有牆（直線走不過去）、但繞得過去（距離場算得到）的兩個位置
    const map = R2.map, F = fieldOf(map), reach = F.reachable(map).all;
    let pair = null;
    const cols = F.nav.cols, CELL = map.PW / cols;
    for (let tries = 0; tries < 4000 && !pair; tries++) {
      const a = reach[(tries * 7919) % reach.length], b = reach[(tries * 104729 + 13) % reach.length];
      const ax = (a % cols + 0.5) * CELL, ay = (Math.floor(a / cols) + 0.5) * CELL, bx = (b % cols + 0.5) * CELL, by = (Math.floor(b / cols) + 0.5) * CELL;
      const d = Math.hypot(ax - bx, ay - by);
      if (d < 70 || d > 150 || segClear(map, ax, ay, bx, by, CFG.PLAYER_R)) continue;
      if (!Fd.boxFree(ax - 8, ay - 8, ax + 8, ay + 8) || !Fd.boxFree(bx - 8, by - 8, bx + 8, by + 8)) continue;
      F.build([{ x: ax, y: ay, i: 0 }]);
      const dd = F.dist[b] * CELL;                      // 距離場的單位是格子
      if (Number.isFinite(dd) && dd < d * 2.5) pair = { ax, ay, bx, by, d, dd };
    }
    assert(pair, '這張地圖找不到隔著牆的兩個位置');
    place(R2, P1, pair.ax, pair.ay, 0); place(R2, P2, Fd.lane(100).x, Fd.lane(100).y, 0);
    P2.alive = false; P2.respawnAt = Infinity;          // 只追甲
    P1.invulnUntil = Infinity;
    const zid = R2.debug(P1, { cmd: 'zspawn', x: pair.bx, y: pair.by }).id, Z = R2.byId.get(zid);
    let best = Infinity;
    const n = run(R2, sec(12), () => { best = Math.min(best, Math.hypot(Z.x - P1.x, Z.y - P1.y)); return best < CFG.PLAYER_R * 2 + BITE.range; });
    P2.alive = true; P2.respawnAt = 0; R2.spawn(P2);
    P1.invulnUntil = 0;
    assert(best < CFG.PLAYER_R * 2 + BITE.range, '12 秒內沒追到：最近 ' + Math.round(best) + ' px');
    hold(R2);
    return '直線 ' + Math.round(pair.d) + ' px 但隔著牆（繞路 ' + Math.round(pair.dd) + ' px），' + (n / TICK).toFixed(1) + ' 秒追到';
  });
  await test('普通喪屍貼身咬：造成傷害並短暫咬住（減速）', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX - 200, LY, 0);
    const zid = R2.debug(P1, { cmd: 'zspawn', x: LX + 16, y: LY, aim: Math.PI }).id, Z = R2.byId.get(zid);
    clearAll(R2);
    let slowAt = -1;
    run(R2, sec(3), () => { if (P1.grip && R2.time < P1.grip.until) { slowAt = R2.slowOf(P1); return true; } return false; });
    const h = hitOf(P1, (e) => e[1] === P1.id && e[2] === zid && e[7] === WI.zbite)[0];
    assert(h && h[3] > 0, '沒被咬到：' + JSON.stringify(ev(P1, 'hit').slice(0, 3)));
    assert(slowAt > 0 && slowAt < 1, '被咬住要減速：' + slowAt);
    hold(R2);
    return '咬 ' + h[3] + '（溫迪戈不屈：咬住時間減半）、移速 ×' + slowAt.toFixed(2);
  });
  await test('特殊感染者幾步遠就直撲過來', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX - 200, LY, 0);
    const zid = R2.debug(P1, { cmd: 'zspawn', x: LX + 60, y: LY, kind: 'infected', aim: Math.PI }).id, Z = R2.byId.get(zid);
    assert(Z.chr.id === 'infected', '放出來的不是特殊感染者：' + Z.chr.id);
    clearAll(R2);
    run(R2, sec(1.5), () => hitOf(P1, (e) => e[1] === P1.id && e[2] === zid).length > 0);
    const cs = ev(P1, 'cs', (e) => e[1] === zid);
    const h = hitOf(P1, (e) => e[1] === P1.id && e[2] === zid)[0];
    assert(cs.length > 0, '沒有放直撲');
    assert(h, '直撲沒撲到');
    hold(R2);
    return '放了直撲、打中 ' + h[3];
  });

  // ================================================================== 擊殺效果
  group('擊殺喪屍照樣觸發擊殺類效果');
  await test('吸血鬼打喪屍累積血宴，擊殺回血', () => {
    place(R2, P2, LX, LY, 0); place(R2, P1, LX - 200, LY, 0);
    R2.debug(P1, { cmd: 'zfreeze', on: true });
    const zid = R2.debug(P2, { cmd: 'zspawn', x: LX + 14, y: LY }).id, Z = R2.byId.get(zid);
    run(R2, 2);
    const n0 = P2.bf.n; P2.hp = 50;
    R2.damage(Z, P2, Z.hp + 5, { kind: 'melee', w: WI.claws, dir: 0, kb: 0, stun: 0, x: Z.x, y: Z.y, nocrit: true });
    run(R2, 2);
    assert(!Z.alive, '喪屍沒死');
    assert(P2.bf.n > n0, '血宴沒增加：' + n0 + ' → ' + P2.bf.n);
    assert(P2.hp > 50, '擊殺沒回血：' + P2.hp);
    R2.debug(P1, { cmd: 'zfreeze', on: false }); hold(R2);
    return '血宴 ' + n0 + ' → ' + P2.bf.n + '、生命 50 → ' + P2.hp;
  });
  await test('溫迪戈擊殺喪屍會食用（回血、無止境的飢餓 +1）', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX - 200, LY, 0);
    R2.debug(P1, { cmd: 'zfreeze', on: true });
    const zid = R2.debug(P1, { cmd: 'zspawn', x: LX + 14, y: LY }).id, Z = R2.byId.get(zid);
    run(R2, 2); clearAll(R2);
    const dk = P1.dk; P1.hp = 40;
    R2.damage(Z, P1, Z.hp + 5, { kind: 'melee', w: WI.halberd, dir: 0, kb: 0, stun: 0, x: Z.x, y: Z.y, nocrit: true });
    run(R2, sec(1.2));
    assert(P1.dk === dk + 1, '吃掉的人數沒增加：' + dk + ' → ' + P1.dk);
    assert(ev(P1, 'eat', (e) => e[1] === P1.id).length > 0, '沒有進食事件');
    assert(P1.hp > 40, '沒回血：' + P1.hp);
    R2.debug(P1, { cmd: 'zfreeze', on: false }); hold(R2);
    return '吃掉 ' + dk + ' → ' + P1.dk + ' 人、生命 40 → ' + P1.hp;
  });
  await test('喪屍的擊殺不算進玩家的擊殺榜統計（只看這一場的擊殺數）', () => {
    const r = R2.ranking().find((p) => p === P1);
    assert(r && P1.kills >= 1, '這一場的擊殺數要算：' + P1.kills);
    return '溫迪戈這一場 ' + P1.kills + ' 殺';
  });

  // ================================================================== 復活、全滅
  group('復活與結算');
  await test('倒下 15 秒後復活；還有人活著就繼續打', () => {
    place(R2, P1, LX, LY, 0); place(R2, P2, LX - 200, LY, 0);
    R2.debug(P2, { cmd: 'hp', hp: 1 }); P2.invulnUntil = 0;
    const zid = R2.debug(P1, { cmd: 'zspawn', x: P2.x + 14, y: P2.y }).id, Z = R2.byId.get(zid);
    R2.damage(P2, Z, 50, { kind: 'melee', w: WI.zbite, dir: 0, kb: 0, stun: 0, x: P2.x, y: P2.y, nocrit: true });
    run(R2, 2);
    assert(!P2.alive, '乙沒倒下');
    const left = P2.respawnAt - R2.time;
    assert(Math.abs(left - 15) < 0.2, '復活時間：' + left);
    run(R2, sec(14));
    assert(!P2.alive && R2.match.state === 1, '14 秒時還沒復活、比賽繼續');
    run(R2, sec(1.3));
    assert(P2.alive, '15 秒後沒復活');
    hold(R2);
    return '倒下 → ' + left.toFixed(1) + ' 秒後復活';
  });
  await test('全員同時倒下 → 結算：原因「全員倒下」、撐到第幾波、撐了多久、每人擊殺', () => {
    R2.debug(P1, { cmd: 'wave', n: 3 }); run(R2, 3);
    const wave = R2.horde.wave;
    clearAll(R2);
    for (const p of [P1, P2]) {
      R2.debug(p, { cmd: 'hp', hp: 1 }); p.invulnUntil = 0;
      const zid = R2.debug(P1, { cmd: 'zspawn', x: p.x + 14, y: p.y }).id;
      R2.damage(p, R2.byId.get(zid), 50, { kind: 'melee', w: WI.zbite, dir: 0, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true });
      run(R2, 1);
    }
    run(R2, 3);
    const end = ev(P1, 'end')[0];
    assert(end, '沒有結算事件');
    assert(end[1] === 0 && end[2] === 'wiped', '沒有贏家、原因 wiped：' + JSON.stringify(end.slice(0, 3)));
    assert(Array.isArray(end[5]) && end[5][0] === wave && end[5][1] > 0, '撐到第幾波、撐了幾秒：' + JSON.stringify(end[5]));
    const table = end[3];
    assert(table.length === 2 && table.every((r) => r[0] <= R2.maxPlayers), '結算表只有玩家：' + JSON.stringify(table));
    assert(table.find((r) => r[0] === P1.id)[2] === P1.kills, '每人擊殺數');
    assert(zombies(R2).length === 0, '結算時喪屍收掉');
    return '撐到第 ' + end[5][0] + ' 波、' + end[5][1] + ' 秒；' + table.map((r) => r[1] + ' ' + r[2] + ' 殺').join('、');
  });
  await test('下一回合重新從第 1 波開始', () => {
    run(R2, sec(ZM.intermission) + 5);
    assert(R2.match.state === 1 && R2.horde.wave === 0 && P1.alive && P2.alive, '下一回合：' + JSON.stringify([R2.match.state, R2.horde.wave, P1.alive, P2.alive]));
    run(R2, sec(HZ.first) + 3);
    assert(R2.horde.wave === 1, '第 1 波沒有開始：' + R2.horde.wave);
    return '第 ' + R2.match.round + ' 回合，第 1 波';
  });
  await test('房間裡沒人了就回到等待（波次歸零）', () => {
    R2.removePlayer(P1.sid); R2.removePlayer(P2.sid);
    run(R2, 3);
    assert(R2.match.state === 0 && R2.horde.wave === 0 && zombies(R2).length === 0, '沒人了：' + JSON.stringify([R2.match.state, R2.horde.wave, zombies(R2).length]));
    return '回到等待、場上沒有喪屍';
  });

  // ================================================================== 單機：電腦對手是隊友
  group('單機模式');
  await test('單機的喪屍模式：電腦對手是隊友，一起打喪屍，不會互相打', () => {
    const srv = new LocalServer({ bots: 3, level: 'normal', defer: (f) => f(), rnd: Math.random });
    const sock = srv.socket(), evs = [];
    let res = null;
    sock.on('s', (m) => { if (m.e) for (const e of m.e) evs.push(e); });
    sock.on('connect', () => sock.emit('join', { name: '我', mode: 'zombie', map: 'city' }, (r) => { res = r; }));
    sock.connect();
    assert(res && res.ok && res.mode === 'zombie', '開不起來：' + JSON.stringify(res));
    const room = srv.room, me = srv.human;
    for (let i = 0; i < sec(60); i++) { me.invulnUntil = Infinity; srv.step(); }
    const team = new Set([me.id].concat(srv.brains.map((b) => b.p.id)));
    const friendly = evs.filter((e) => e[0] === 'hit' && team.has(e[1]) && team.has(e[2]) && e[1] !== e[2] && e[3] > 0);      // 被自己的手榴彈炸到不算互打
    const zk = evs.filter((e) => e[0] === 'die' && e[1] > room.maxPlayers && team.has(e[2]));
    assert(friendly.length === 0, '隊友互打：' + JSON.stringify(friendly.slice(0, 3)));
    assert(zk.length > 0, '電腦隊友 60 秒沒打倒任何喪屍');
    return '60 秒：電腦隊友打倒 ' + zk.length + ' 隻、第 ' + room.horde.wave + ' 波';
  });

  // ================================================================== 排行榜
  group('排行榜：最高波數');
  await test('資料庫 008：最高波數；喪屍模式的經驗照波數算，擊殺不算進總擊殺；排行可以照最高波數排', () => {
    const file = path.join(os.tmpdir(), 'pa-v09-' + process.pid + '.db');
    for (const f of [file, file + '-wal', file + '-shm']) try { fs.unlinkSync(f); } catch (e) { /* 沒有就算了 */ }
    const s = new Store({ file });
    try {
      assert(s.version === 11, '結構版本：' + s.version);
      const cols = s.db.prepare('PRAGMA table_info(player_stats)').all().map((c) => c.name);
      const mcols = s.db.prepare('PRAGMA table_info(matches)').all().map((c) => c.name);
      assert(cols.includes('best_wave') && mcols.includes('wave'), '欄位：' + JSON.stringify([cols, mcols]));
      const a = s.hello(null, null, '甲'), b = s.hello(null, null, '乙');
      s.addStats({ pid: a.id, mode: 'ffa', kills: 5, deaths: 1, seconds: 60, match: true, win: true, bestStreak: 3 });
      s.addStats({ pid: a.id, mode: 'zombie', kills: 40, deaths: 2, seconds: 300, match: true, wave: 7, bestStreak: 20 });
      s.addStats({ pid: b.id, mode: 'zombie', kills: 10, deaths: 1, seconds: 100, match: true, wave: 9 });
      s.addStats({ pid: b.id, mode: 'zombie', kills: 1, deaths: 1, seconds: 30, match: true, wave: 4 });
      const pa = s.profile(a.id), pb = s.profile(b.id);
      assert(pa.kills === 5 && pa.deaths === 1 && pa.bestStreak === 3, '喪屍模式的擊殺不算進總擊殺：' + JSON.stringify([pa.kills, pa.deaths, pa.bestStreak]));
      assert(pa.bestWave === 7 && pb.bestWave === 9, '最高波數：' + JSON.stringify([pa.bestWave, pb.bestWave]));
      assert(pa.xp === 5 * PROGRESS.XP.kill + 2 * PROGRESS.XP.match + PROGRESS.XP.win + 7 * PROGRESS.XP.wave, '經驗：' + pa.xp);
      const lb = s.leaderboard('wave', 20);
      assert(lb[0].name === '乙' && lb[0].bestWave === 9 && lb[1].bestWave === 7, '照最高波數排：' + JSON.stringify(lb.map((r) => [r.name, r.bestWave])));
      s.recordMatch({ room: 'z', mode: 'zombie', map: 'ruins', reason: 'wiped', duration: 300, winner: null, players: [{ name: '甲', kills: 40, deaths: 2 }], wave: 7 });
      const m = s.recentMatches(5)[0];
      assert(m.wave === 7 && m.reason === 'wiped', '比賽紀錄：' + JSON.stringify(m));
      return '甲 最高 7 波（總擊殺仍是 5）、乙 最高 9 波；排行 ' + lb.map((r) => r.name + ' ' + r.bestWave).join('、');
    } finally {
      s.close();
      for (const f of [file, file + '-wal', file + '-shm']) try { fs.unlinkSync(f); } catch (e) { /* 沒有就算了 */ }
    }
  });
  await test('房間把這一場撐到的波數交給資料庫（flushStats 的 wave）', () => {
    const R3 = mkRoom();
    const Q = join(R3, '丙', 'lich');
    Q.invulnUntil = Infinity;
    run(R3, sec(HZ.first) + 5);
    const w = R3.horde.wave;
    const delta = R3.flushStats(Q, true, false);
    assert(w >= 1, '沒有開始第 1 波');
    assert(delta && delta.wave === w, 'wave：' + JSON.stringify(delta));
    return '交出 wave = ' + delta.wave;
  });

  finish();
})();
