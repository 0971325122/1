'use strict';
/*
 * PIXEL ARENA - V0.73.1 兩套技能組共用冷卻的測試
 *
 *   使用者：「所有有第二技能組的角色冷卻都需要與第一技能組共用，不能不一致」
 *   = 有 sets 的角色，同一格（Q／E／C）的兩招記在同一個冷卻上：放了其中一招，換到另一套那一格也在冷卻。
 *
 *   1. 設定檔：每個有兩套技能組的角色（含測試用、Boss 版）同一格的兩招 cdUid 相同（強化版也一樣）；寫 shared: false 會報錯。
 *   2. 伺服器：每個這樣的角色、每一格、兩套各放一次（前面站一個靶），
 *      技能進冷卻之後換到另一套，那一格一樣在冷卻；冷卻從頭到尾都不會寫到「另一格」（技能自己的 uid）上。
 *
 * 和 test/v08-lich.js 同一套做法：直接在這個行程裡開房間（server/room.js），不開網路連線。
 *
 *   執行： npm run test:setcd
 */
const H = require('./harness.js');
const { test, group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const TICK = CFG.TICK_RATE;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];

CH.define({ id: 't_tank7', name: '測試厚血', stats: { hp: 5000 } });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name, emit(n, m) { if (n !== 's') return; p.snap = m; } };
  const p = room.addPlayer(sock, name, o);
  p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, p.in.d]);
    room.step(); room.broadcast();
    if (each && each(i)) return;
  }
}
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) { room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; }

const SET_CHARS = CH.list.filter((c) => c.sets);

(async () => {
  group('設定檔');
  await test('每個有兩套技能組的角色：同一格的兩招共用冷卻（強化版也記在同一格）', () => {
    const bad = [];
    for (const c of SET_CHARS) {
      if (!c.sets.shared) bad.push(c.id + ' shared=false');
      for (let s = 0; s < 3; s++) {
        const a = c.sets.list[0].own[s], b = c.sets.list[1].own[s];
        if (a && b && a.cdUid !== b.cdUid) bad.push(c.id + ' 第 ' + (s + 1) + ' 格：' + a.name + '/' + b.name);
        for (const k of [a, b]) if (k && k.evolve && k.evolve.cdUid !== k.cdUid) bad.push(c.id + ' ' + k.name + ' 的強化版');
      }
    }
    assert(SET_CHARS.length >= 9, '有兩套技能組的角色：' + SET_CHARS.map((c) => c.id));
    assert(!bad.length, bad.join('；'));
    return SET_CHARS.map((c) => c.name + (c.npc ? '（Boss）' : '')).join('、');
  });
  await test('兩套技能組寫 shared: false 會報錯（之後的新角色也不會不一致）', () => {
    const err = (o) => { try { CH.define(Object.assign({ id: 't_set' + Math.random().toString(36).slice(2, 7), name: '測' }, o)); return ''; } catch (e) { return e.message; } };
    const two = (x) => Object.assign({ list: [{ skills: [{ kind: 'dread' }] }, { skills: [{ kind: 'whisper' }] }] }, x);
    assert(/shared/.test(err({ sets: two({ shared: false }) })), '寫 shared: false 沒有報錯');
    const e2 = err({ sets: two() }), e3 = err({ sets: two({ shared: true }) });
    assert(!e2 && !e3, '不寫 shared、寫 shared: true 都要過：' + e2 + e3);
  });

  group('伺服器');
  const room = mkRoom();
  const A = join(room, 'A'), B = join(room, 'B');
  room.debug(B, { cmd: 'char', id: 't_tank7' });
  const X = room.map.spawns ? room.map.spawns[0] : { x: 400, y: 400 };
  run(room, 3);
  // 找一塊空地：A 面向右，B 站在右邊 50 px
  let OX = 0, OY = 0;
  const Fd = room.map;
  for (let y = 200; y < (Fd.h || 2000) - 200 && !OX; y += 20) for (let x = 200; x < (Fd.w || 2000) - 300; x += 20) {
    if (Fd.boxFree && Fd.boxFree(x - 40, y - 60, x + 260, y + 60)) { OX = x; OY = y; break; }
  }
  if (!OX) { OX = X.x; OY = X.y; }

  const swapped = [];
  for (const c of SET_CHARS) {
    if (c.npc) continue;                               // Boss 版和玩家版同一份技能組（上面的設定檔檢查已經涵蓋）；房間裡換不成 NPC 角色
    await test(c.name + '：放了一套的某一格，換到另一套那一格也在冷卻；冷卻不會記到別格', () => {
      const out = [], miss = [];
      for (let s = 0; s < 3; s++) for (let gi = 0; gi < 2; gi++) {
        const k = c.sets.list[gi].own[s], o = c.sets.list[1 - gi].own[s];
        if (!k || !o || !(k.cooldown > 0)) continue;
        room.debug(A, { cmd: 'char', id: c.id });
        for (let i = 0; i < sec(2) && (!A.alive || !B.alive); i++) run(room, 1);
        place(room, A, OX, OY, 0); place(room, B, OX + 50, OY, Math.PI);
        room.debug(A, { cmd: 'cd0' }); room.debug(A, { cmd: 'set', i: gi });
        A.in.d = 50; A.in.aim = 0;
        run(room, 2);
        const key = k.cdUid, orphan = [k.uid, o.uid].filter((u) => u !== key);
        let started = false, leak = false;
        A.in.bits = SLOT_BITS[s]; run(room, 2); A.in.bits = 0;
        run(room, sec(6), () => {
          const now = room.time;
          if (orphan.some((u) => A.ccd[u] > now + 1e-6)) leak = true;
          if (A.ccd[key] > now + 0.05) { started = true; return true; }
          return false;
        });
        if (leak) { miss.push(k.name + ' 的冷卻寫到別格'); continue; }
        if (!started) { out.push(k.name + '（沒放出來，跳過）'); continue; }
        // 換到另一套：伺服器看的那一格（cdOf）一樣在冷卻，按下去不會發動
        room.debug(A, { cmd: 'set', i: 1 - gi }); run(room, 2);
        const cds = A.snap && A.snap.me && A.snap.me.cds;
        const left = room.cdOf(A, A.ks, room.cOf(A), s, room.time);
        if (!(left > 0)) miss.push('放了「' + k.name + '」之後換到另一套，「' + o.name + '」沒在冷卻（' + left + '）');
        else if (cds && !(cds[s] > 0)) miss.push('「' + o.name + '」的 HUD 冷卻是 ' + cds[s]);
        else out.push(k.name + '→' + o.name + ' ' + left + ' 秒');
        room.debug(A, { cmd: 'cd0' });
        run(room, sec(1));
      }
      assert(!miss.length, miss.join('；'));
      const fired = out.filter((t) => !/跳過/.test(t)).length;
      assert(fired >= 3, '至少要有三招真的放出來檢查過：' + out.join('、'));
      swapped.push(c.id);
      return out.join('、');
    });
  }
  await test('檢查過的角色', () => {
    assert(swapped.length === SET_CHARS.filter((c) => !c.npc).length, swapped.join());
    return swapped.join('、');
  });

  finish();
})();
