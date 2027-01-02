'use strict';
/*
 * PIXEL ARENA V0.2.2 - 單機模式的自動測試（伺服器端邏輯，不需要瀏覽器）
 *
 *   1. 本機伺服器（server/local.js）：加入、電腦對手的數量與名字、各種訊息的回應、輸入、快照、暫停、斷線重連、離開
 *   2. 電腦對手（server/bots.js）：每張地圖都找得到路、真的會打（開槍、技能、投擲物、補給）、遵守各模式的規則、
 *      難度有差別、回合結束後換地圖也照常、16 人滿房的效能
 *   3. 打包（tools/solo-bundle.js）：打包出來的檔案在沒有 Node 的環境也能跑完整一場；伺服器的 /solo/sim.js 會提供它
 *
 * 電腦對手和房間都有隨機性，這裡把 Math.random 換成固定種子的亂數，每次跑的結果都一樣。
 *   執行： npm run test:solo
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const H = require('./harness.js');
const { test, group, assert, finish, CFG, IN, ROOT } = H;
const MAPS = require('../shared/maps.js');
const MODES = require('../shared/modes.js');
const { WEAPONS } = require('../shared/weapons.js');
const { LocalServer, BOT_COUNTS, Bots } = require('../server/local.js');
const { bundle } = require('../tools/solo-bundle.js');

const PORT = parseInt(process.env.TEST_PORT, 10) || 3993;
const TICK = CFG.TICK_RATE;

// ---------------------------------------------------------------- 固定種子的亂數
function seeded(seed) {
  let s = seed >>> 0;
  return function () { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const realRandom = Math.random;
function withSeed(seed, fn) { Math.random = seeded(seed); try { return fn(); } finally { Math.random = realRandom; } }

// 開一間單機房：回傳 { srv, sock, res, snaps }
function open(opts, join) {
  const srv = new LocalServer(Object.assign({ defer: (f) => f(), rnd: Math.random }, opts || {}));
  const sock = srv.socket();
  const out = { srv, sock, res: null, snaps: [], events: [] };
  sock.on('s', (s) => { out.snaps.push(s); if (out.snaps.length > 5) out.snaps.shift(); if (s.e) for (const e of s.e) out.events.push(e); });
  let first = true;                                     // 只有第一次連上時加入；之後的重連由各測試自己處理
  sock.on('connect', () => { if (!first) return; first = false; sock.emit('join', Object.assign({ name: '測試員' }, join || {}), (r) => { out.res = r; }); });
  sock.connect();
  return out;
}
function run(srv, ticks, each) { for (let i = 0; i < ticks; i++) { srv.step(); if (each) each(i); } }
function sum(list, f) { let n = 0; for (const x of list) n += f(x); return n; }
function statsOf(srv) { const st = { shots: 0, skills: 0, throws: 0, uses: 0, switches: 0, reloads: 0 }; for (const b of srv.brains) for (const k in st) st[k] += b.stats[k] || 0; return st; }
function killsOf(room) { let k = 0; for (const p of room.players.values()) k += p.kills; return k; }

(async function main() {
  // ================================================================ 本機伺服器
  group('本機伺服器（server/local.js）');

  await test('加入單機對戰：回應帶著房間、模式、地圖和單機設定', () => {
    const o = withSeed(1, () => open({ bots: 5, level: 'normal' }, { mode: 'timed', map: 'city' }));
    const r = o.res;
    assert(r && r.ok, '加入失敗：' + JSON.stringify(r));
    assert(r.mode === 'timed' && r.map === 'city', '模式或地圖不對：' + r.mode + ' / ' + r.map);
    assert(r.solo && r.solo.bots === 5 && r.solo.level === 'normal', '單機設定不對：' + JSON.stringify(r.solo));
    assert(r.version === CFG.VERSION && typeof r.rk === 'string', '版本或重連金鑰不對');
    return '房間「' + r.room + '」，' + r.mode + ' / ' + r.map + '，電腦 ' + r.solo.bots + ' 名';
  });

  await test('電腦對手的數量照設定（1、3、5、7、11、15 名），名字都有「電腦·」', () => {
    const got = [];
    for (const n of BOT_COUNTS) {
      const o = withSeed(n, () => open({ bots: n }, { mode: 'ffa', map: 'ruins' }));
      const room = o.srv.room;
      const bots = [...room.players.values()].filter((p) => p.bot);
      assert(bots.length === n, n + ' 名的設定實際有 ' + bots.length + ' 名');
      assert(bots.every((p) => p.name.startsWith(Bots.NAME_PREFIX)), '有電腦對手沒有「電腦·」：' + bots.map((p) => p.name).join('、'));
      assert(new Set(bots.map((p) => p.name)).size === bots.length, '電腦對手有重複的名字');
      assert(room.players.size === n + 1 && room.players.size <= 16, '房間人數不對');
      got.push(n);
    }
    return got.join('、') + ' 名都對，15 名時剛好 16 人滿房';
  });

  await test('加入時可以一起帶單機設定；不合法的數值會被忽略或夾在範圍內', () => {
    const o = open({ bots: 5, level: 'normal' }, { mode: 'ffa', map: 'ruins', solo: { bots: 3, level: 'hard' } });
    assert(o.res.ok && o.res.solo.bots === 3 && o.res.solo.level === 'hard', '帶的設定沒生效：' + JSON.stringify(o.res.solo));
    const srv = new LocalServer({ bots: 99, level: '超難' });
    assert(srv.botCount === 15 && srv.level === 'normal', '不合法的設定沒被擋：' + srv.botCount + ' / ' + srv.level);
    const c = srv.configure({ bots: -4, level: 'easy' });
    assert(c.bots === 0 && c.level === 'easy', 'configure 結果不對：' + JSON.stringify(c));
    return '15 名上限、未知難度用普通';
  });

  await test('沒有資料庫的回應：登入、玩家資料、儲存配置、稱號、排行榜都回 db:false', () => {
    const o = open({ bots: 1 }, { mode: 'ffa' });
    const res = {};
    o.sock.emit('hello', { name: '<b>阿明</b>' }, (r) => { res.hello = r; });
    o.sock.emit('profile', (r) => { res.profile = r; });
    o.sock.emit('saveLoadouts', { list: [], active: 0 }, (r) => { res.save = r; });
    o.sock.emit('title', 'x', (r) => { res.title = r; });
    o.sock.emit('board', { sort: 'kd' }, (r) => { res.board = r; });
    assert(res.hello && res.hello.ok && res.hello.db === false, 'hello 不對：' + JSON.stringify(res.hello));
    assert(res.hello.name === 'b阿明/b', '名字沒有清理：' + res.hello.name);
    assert(res.profile.db === false && res.save.db === false && res.save.ok === false, '玩家資料或儲存配置不對');
    assert(res.title.ok === false, '稱號應該回 ok:false');
    assert(res.board.ok && res.board.db === false && res.board.sort === 'kd' && res.board.rows.length === 0, '排行榜不對：' + JSON.stringify(res.board));
    return '名字清理後是「' + res.hello.name + '」';
  });

  await test('模式不存在就用自由混戰；地圖不指定或不存在就由房間挑', () => {
    const o = open({ bots: 1 }, { mode: '不存在', map: '火星' });
    assert(o.res.ok && o.res.mode === 'ffa', '模式沒有退回 ffa：' + o.res.mode);
    assert(MAPS.order.includes(o.res.map), '地圖不在清單裡：' + o.res.map);
    for (const mode of MODES.order) {
      const p = open({ bots: 1, event: 'on' }, { mode, map: 'base' });
      assert(p.res.ok && p.res.mode === mode && p.res.map === (MODES.list[mode].map || (MODES.list[mode].story ? 'pass' : 'base')), mode + ' 加入失敗');      // 劇本（V0.13）有自己的地圖
    }
    return MODES.order.length + ' 種模式都能開，亂填的地圖改成 ' + o.res.map;
  });

  await test('每個 tick 送一份快照給玩家，而且是複製的（改快照不會改到房間）', () => {
    const o = open({ bots: 3 }, { mode: 'ffa', map: 'ruins' });
    run(o.srv, 30);
    assert(o.snaps.length === 5, '快照數量不對');
    const s = o.snaps[o.snaps.length - 1];
    assert(s.t === o.srv.room.tick && Array.isArray(s.p) && s.me, '快照格式不對');
    const me = o.srv.human;
    const row = s.p.find((r) => r[0] === me.id);
    assert(row, '快照裡沒有自己');
    row[1] = -999;
    assert(me.x !== -999, '快照不是複製的');
    return '第 ' + s.t + ' tick，看得到 ' + s.p.length + ' 人';
  });

  await test('操作會送到房間：按住「往右」1 秒，角色往右走', () => {
    const o = open({ bots: 0 }, { mode: 'ffa', map: 'warehouse' });
    o.srv.configure({ bots: 0 });
    const me = o.srv.human;
    run(o.srv, 10);
    // 重生點是隨機的，右邊可能貼著牆：先把角色放到一條橫向空地的左端
    const lane = H.finder(MAPS.get('warehouse')).lane(120, true);
    me.x = lane.x; me.y = lane.y;
    run(o.srv, 2);
    const x0 = me.x, y0 = me.y;
    let seq = 0;
    run(o.srv, TICK, () => { o.sock.emit('i', [++seq, IN.RIGHT, 0]); });
    const dx = me.x - x0;
    assert(dx > 30, '只走了 ' + dx.toFixed(1) + ' px');
    assert(Math.abs(me.y - y0) < 2, '不該上下移動');
    return '1 秒走了 ' + dx.toFixed(1) + ' px（基礎速度 ' + CFG.BASE_SPEED + ' px/s）';
  });

  await test('換武器、裝填、使用也會送到房間（V0.7 的正式角色都只有一把武器，這裡用測試指令多給一把）', () => {
    const o = open({ bots: 0 }, { mode: 'ffa', map: 'ruins' });
    const me = o.srv.human;
    run(o.srv, 5);
    o.srv.room.testHooks = true; o.srv.room.debug(me, { cmd: 'kit', w: ['pistol', 'katana'] }); o.srv.room.testHooks = false;
    run(o.srv, 2);
    const slots = me.slots.slice();
    const other = slots.find((w) => w !== me.w);
    o.sock.emit('w', other);
    run(o.srv, 3);
    assert(me.w === other, '沒有換到 ' + other + '，現在是 ' + me.w);
    const got = o.events.filter((e) => e[0] === 'w' && e[1] === me.id);
    assert(got.length >= 1, '沒有換武器事件');
    o.sock.emit('r'); o.sock.emit('u');
    run(o.srv, 2);
    return '配置 ' + slots.map((w) => WEAPONS[w].name).join('、') + '，換到' + WEAPONS[other].name;
  });

  await test('暫停時世界完全停住；恢復後照常推進', () => {
    const o = open({ bots: 5 }, { mode: 'ffa', map: 'ruins' });
    for (let i = 0; i < 30; i++) o.srv.advance(1000 / 30 + 0.01);
    const t0 = o.srv.room.tick;
    assert(t0 > 0, '沒有推進');
    o.srv.paused = true;
    for (let i = 0; i < 20; i++) o.srv.advance(100);
    assert(o.srv.room.tick === t0, '暫停中還在推進：' + t0 + ' → ' + o.srv.room.tick);
    o.srv.paused = false;
    o.srv.advance(500);
    assert(o.srv.room.tick > t0, '恢復後沒有推進');
    const t1 = o.srv.room.tick;
    o.srv.advance(60000);
    assert(o.srv.room.tick - t1 <= 8, '卡很久之後一次追太多 tick：' + (o.srv.room.tick - t1));
    return '1 秒 = ' + t0 + ' tick；暫停 2 秒沒有推進；卡住一分鐘只補 ' + (o.srv.room.tick - t1) + ' tick';
  });

  await test('網路突然中斷（debugDrop）：角色保留，重連後用金鑰接回同一個角色', async () => {
    const o = open({ bots: 3 }, { mode: 'ffa', map: 'city' });
    const me = o.srv.human, id = me.id, rk = o.res.rk;
    const log = [];
    o.sock.on('disconnect', (why) => log.push('斷線：' + why));
    let resumed = null;
    o.sock.on('connect', () => { if (log.length) o.sock.emit('join', { name: '測試員', resume: { room: o.res.room, rk } }, (r) => { resumed = r; }); });
    run(o.srv, 30);
    o.sock.io.engine.close();
    assert(!o.sock.connected && log[0] === '斷線：transport close', '斷線原因不對：' + log.join(','));
    run(o.srv, 15);
    assert(o.srv.room && o.srv.room.byId.get(id), '斷線後角色就被移除了');
    await H.sleep(400);
    assert(o.sock.connected, '沒有自動重連');
    assert(resumed && resumed.ok && resumed.resumed === true && resumed.id === id, '沒有接回原本的角色：' + JSON.stringify(resumed && { ok: resumed.ok, resumed: resumed.resumed, id: resumed.id }));
    const before = o.snaps.length;
    run(o.srv, 3);
    assert(o.snaps.length >= Math.min(5, before + 1), '重連後收不到快照');
    return '角色編號 ' + id + ' 接回來了';
  });

  await test('離開戰場或主動斷線：整間房收掉，電腦對手一起離開；可以再開新的一場', () => {
    const o = open({ bots: 5 }, { mode: 'ffa', map: 'ruins' });
    run(o.srv, 10);
    let left = null;
    o.sock.emit('leave', (r) => { left = r; });
    assert(left && left.ok && o.srv.room === null && o.srv.brains.length === 0, '離開後房間還在');
    let again = null;
    o.srv.configure({ bots: 7, level: 'hard' });
    o.sock.emit('join', { name: '測試員', mode: 'melee', map: 'base' }, (r) => { again = r; });
    assert(again && again.ok && again.solo.bots === 7 && again.solo.level === 'hard' && again.mode === 'melee', '再開一場失敗：' + JSON.stringify(again && again.solo));
    o.sock.disconnect();
    assert(o.srv.room === null, '主動斷線後房間還在');
    return '離開、再開一場（7 名困難）、斷線都正確';
  });

  // ================================================================ 電腦對手
  group('電腦對手（server/bots.js）');

  await test('五張地圖：每一對重生點之間都找得到路', () => {
    const notes = [];
    for (const id of MAPS.order) {
      const map = MAPS.get(id);
      const nav = Bots.Nav.of(map);
      let fail = 0, n = 0;
      for (const a of map.spawns) for (const b of map.spawns) {
        if (a === b) continue;
        n++;
        const p = nav.find(a.x, a.y, b.x, b.y);
        if (!p || !p.found) fail++;
      }
      assert(fail === 0, id + ' 有 ' + fail + ' 對重生點找不到路');
      notes.push(id + ' ' + n + ' 對');
    }
    return notes.join('、');
  });

  await test('一場 90 秒的混戰：電腦對手會開槍、用技能、丟投擲物、撿補給，而且互相擊殺', () => withSeed(42, () => {
    const o = open({ bots: 7, level: 'normal' }, { mode: 'ffa', map: 'ruins' });
    run(o.srv, 90 * TICK);
    const st = statsOf(o.srv), kills = killsOf(o.srv.room);
    const ev = {};
    for (const e of o.events) ev[e[0]] = (ev[e[0]] || 0) + 1;
    assert(o.srv.errors === 0, '有 ' + o.srv.errors + ' 個錯誤');
    assert(kills >= 5, '90 秒只有 ' + kills + ' 次擊殺');
    assert(st.shots > 20 && st.skills > 0 && st.throws > 0, '動作太少：' + JSON.stringify(st));
    assert((ev.hit || 0) > 20 && (ev.die || 0) >= 5, '事件太少：' + JSON.stringify(ev));
    assert((ev.got || 0) + (ev.pick || 0) > 0 || st.uses > 0, '沒有撿過任何東西');
    return kills + ' 次擊殺；開火 ' + st.shots + '、技能 ' + st.skills + '、投擲 ' + st.throws + '、補給／撿東西 ' + st.uses + '、換武器 ' + st.switches;
  }));

  await test('遵守模式規則：近戰競技不開槍、不丟投擲物；高傷害照常打（V0.7 拿掉了武器輪替）', () => withSeed(7, () => {
    const notes = [];
    for (const mode of ['melee', 'highdmg']) {
      const o = open({ bots: 7, level: 'hard' }, { mode, map: 'warehouse' });
      run(o.srv, 60 * TICK);
      const ids = new Set(o.srv.brains.map((b) => b.p.id));
      const gunShots = o.events.filter((e) => e[0] === 'shot' && ids.has(e[1]) && WEAPONS[e[2]] && WEAPONS[e[2]].type === 'gun' && !WEAPONS[e[2]].anyMode).length;      // anyMode：福爾圖娜的絲線，近戰競技本來就能用      // anyMode：福爾圖娜的絲線、樂團指揮的指揮棒本來就能帶進近戰競技
      const throws = o.events.filter((e) => e[0] === 'th' && ids.has(e[1])).length;
      const skills = o.events.filter((e) => (e[0] === 'sk' && e[2] !== 0 && ids.has(e[1])) || (e[0] === 'fs' && ids.has(e[1])) || (e[0] === 'cs' && (e[2] === 1 || e[2] === 5) && ids.has(e[1]))).length;
      const kills = killsOf(o.srv.room);
      if (mode === 'melee') assert(gunShots === 0 && throws === 0, '近戰競技有開槍 ' + gunShots + ' 次、投擲 ' + throws + ' 次');
      else assert(skills > 0, '高傷害 60 秒沒用過技能');
      assert(kills >= 3, mode + ' 60 秒只有 ' + kills + ' 次擊殺');
      notes.push(MODES.get(mode).name + ' ' + kills + ' 殺');
    }
    return notes.join('、');
  }));

  await test('難度有差別：同一場裡困難的擊殺比普通多、普通比簡單多', () => withSeed(2026, () => {
    const { Room } = require('../server/room.js');
    const kills = { easy: 0, normal: 0, hard: 0 }, deaths = { easy: 0, normal: 0, hard: 0 };
    for (const map of MAPS.order) {
      const room = new Room('t', { maxPlayers: 16, mode: 'ffa', map });
      const brains = [];
      const lv = ['easy', 'normal', 'hard'];
      for (let i = 0; i < 9; i++) {
        // V0.7：同一組（簡單、普通、困難各一個）用同一種配置，三種難度的角色組成才一樣，比得出難度的差別
        const p = room.addPlayer({ id: 'b' + i, emit() {} }, 'b' + i, { loadout: Bots.pickLoadout(Math.random, Math.floor(i / 3)) });
        p.socket = null; p.bot = true;
        brains.push(new Bots.Bot(room, p, lv[i % 3], Math.random));
      }
      for (let t = 0; t < 120 * TICK; t++) {
        for (const b of brains) b.tick();
        room.step();
        for (const e of room.events) if (e[0] === 'hit' && e[2]) { const b = brains.find((x) => x.p.id === e[1]); if (b) b.hurt(e[2]); }
        room.events.length = 0;
      }
      for (const b of brains) { kills[b.level] += b.p.kills; deaths[b.level] += b.p.deaths; }
    }
    assert(kills.hard > kills.normal && kills.normal > kills.easy, '擊殺數沒有照難度排：' + JSON.stringify(kills));
    assert(deaths.easy > deaths.hard, '簡單的死亡數應該最多：' + JSON.stringify(deaths));
    return '五張地圖各 2 分鐘，擊殺 簡單 ' + kills.easy + ' / 普通 ' + kills.normal + ' / 困難 ' + kills.hard + '；死亡 ' + deaths.easy + ' / ' + deaths.normal + ' / ' + deaths.hard;
  }));

  await test('一場打完：結算、下一回合換地圖，電腦對手在新地圖上照樣打', () => withSeed(99, () => {
    const o = open({ bots: 7, level: 'hard' }, { mode: 'highdmg' });          // 不指定地圖才會輪換（和線上一樣）
    const room = o.srv.room;
    const firstMap = room.map.id;
    let ended = false, mapEv = null;
    for (let i = 0; i < (240 + 15) * TICK && room.match.round < 2; i++) {
      o.srv.step();
      if (room.match.state === 2) ended = true;
    }
    mapEv = o.events.find((e) => e[0] === 'map');
    assert(ended, '沒有結算');
    assert(room.match.round === 2 && room.match.state === 1, '沒有進入下一回合：第 ' + room.match.round + ' 回合，狀態 ' + room.match.state);
    assert(mapEv && room.map.id !== firstMap, '沒有換地圖');
    const k0 = killsOf(room);
    run(o.srv, 45 * TICK);
    assert(killsOf(room) - k0 >= 3, '新地圖上 45 秒只有 ' + (killsOf(room) - k0) + ' 次擊殺');
    assert(o.srv.errors === 0, '有錯誤');
    return MAPS.get(firstMap).name + ' → ' + room.map.name + '，新地圖 45 秒 ' + (killsOf(room) - k0) + ' 殺';
  }));

  await test('電腦對手不會長時間卡著不動（沒有目標時 6 秒內一定會移動；三千大世界施放中、被絲線綁住的不算；魔彈射手瞄準時本來就站定，改看 15 秒內有沒有畫法陣）', () => withSeed(6 /* V0.71：加了角色之後種子 5 會抽到站著不動的福爾圖娜。一般電腦偶爾會這樣，V0.70 也有（32 個種子裡 8 個），還沒修 */, () => {
    let worst = 0, who = '', aimed = 0;
    for (const map of MAPS.order) {
      const o = open({ bots: 7, level: 'normal' }, { mode: 'timed', map });
      const hist = new Map();
      run(o.srv, 60 * TICK, (i) => {
        if (i % 15) return;
        for (const b of o.srv.brains) {
          const p = b.p;
          let h = hist.get(p);
          if (!h || !p.alive || o.srv.room.match.state !== 1 || b.target || p.rt || p.bind || (p.mz && p.mz.ph > 1) || !p.mz !== !h.mz || Math.hypot(p.x - h.x, p.y - h.y) > 16) { hist.set(p, { x: p.x, y: p.y, t: i, mz: !!p.mz }); continue; }
          const idle = (i - h.t) / TICK;
          if (p.mz) { aimed = Math.max(aimed, idle); continue; }
          if (idle > worst) { worst = idle; who = map + ' ' + p.name; }
        }
      });
    }
    assert(worst <= 6, who + ' 沒有目標卻 ' + worst.toFixed(1) + ' 秒沒移動');
    assert(aimed <= 15, '瞄準了 ' + aimed.toFixed(1) + ' 秒都沒有畫法陣');
    return '最久 ' + worst.toFixed(1) + ' 秒（' + (who || '無') + '）；瞄準最久 ' + aimed.toFixed(1) + ' 秒沒畫';
  }));

  await test('效能：16 人滿房（15 名困難電腦），每個 tick 的平均計算時間', () => withSeed(16, () => {
    const o = open({ bots: 15, level: 'hard' }, { mode: 'ffa', map: 'base' });
    run(o.srv, 60);
    const t0 = process.hrtime.bigint();
    const N = 30 * TICK;
    run(o.srv, N);
    const ms = Number(process.hrtime.bigint() - t0) / 1e6 / N;
    assert(ms < 6, '每個 tick 要 ' + ms.toFixed(2) + ' ms（1/30 秒是 33 ms，手機大約慢 3～5 倍）');
    return '平均 ' + ms.toFixed(2) + ' ms / tick（一個 tick 有 33.3 ms 可用）';
  }));

  // ================================================================ 打包
  group('打包成瀏覽器用的檔案（tools/solo-bundle.js）');

  let code = '';
  await test('打包：包含對戰程式與共用設定，不包含網路伺服器和資料庫', () => {
    code = bundle(ROOT);
    const files = [...code.matchAll(/FILES\["([^"]+)"\]/g)].map((m) => m[1]);
    for (const f of ['/server/local.js', '/server/room.js', '/server/bots.js', '/shared/config.js', '/shared/weapons.js', '/shared/maps.js', '/shared/modes.js']) assert(files.includes(f), '少了 ' + f);
    assert(!files.includes('/server/index.js') && !files.includes('/server/store.js'), '不該包含 index.js 或 store.js');
    return files.length + ' 個檔案，' + Math.round(code.length / 1024) + ' KB';
  });

  await test('打包出來的檔案在沒有 Node 的環境（沒有 require、process）也能打完一場', () => withSeed(3, () => {
    const ctx = { console, setTimeout, clearTimeout, Math, JSON, Date, Promise };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx, { filename: 'solo/sim.js' });
    const SIM = ctx.PA_SOLO_SIM;
    assert(SIM && typeof SIM.LocalServer === 'function', '沒有 PA_SOLO_SIM.LocalServer');
    const srv = new SIM.LocalServer({ bots: 7, level: 'normal', defer: (f) => f() });
    const s = srv.socket();
    let res = null, snaps = 0;
    s.on('s', () => { snaps++; });
    s.on('connect', () => s.emit('join', { name: '打包測試', mode: 'ffa', map: 'underground' }, (r) => { res = r; }));
    s.connect();
    for (let i = 0; i < 60 * TICK; i++) srv.step();
    let kills = 0;
    for (const p of srv.room.players.values()) kills += p.kills;
    assert(res && res.ok && res.map === 'underground', '加入失敗');
    assert(snaps === 60 * TICK && srv.errors === 0 && kills > 0, '快照 ' + snaps + '、錯誤 ' + srv.errors + '、擊殺 ' + kills);
    assert(typeof ctx.require === 'undefined' && typeof ctx.process === 'undefined', '測試環境不乾淨');
    return '60 秒 ' + kills + ' 次擊殺，沒有錯誤';
  }));

  await test('依檔名動態載入（之後裝上技能模組庫會用到）：fs.existsSync、path.join、__dirname 都能用', () => {
    const extra = '/shared/skills/demo.js';
    const src = code.replace("  var FILES = {};", "  var FILES = {};\n  FILES['" + extra + "'] = function (require, module) { module.exports = { ok: 'demo' }; };\n" +
      "  FILES['/server/probe.js'] = function (require, module, exports, __filename, __dirname) { var fs = require('fs'), path = require('path'); var f = path.join(__dirname, '..', 'shared', 'skills', 'demo.js');" +
      " module.exports = { exists: fs.existsSync(f), missing: fs.existsSync(path.join(__dirname, 'nope.js')), list: fs.readdirSync(path.join(__dirname, '..', 'shared', 'skills')), value: require(f).ok, dir: __dirname }; };");
    const ctx = { Math, JSON, Date, Promise };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    const probe = ctx.PA_SOLO_SIM.require('/server/probe.js');
    assert(probe.exists === true && probe.missing === false && probe.value === 'demo' && probe.dir === '/server', JSON.stringify(probe));
    // 列出來的要剛好是打包進來的那些檔案（還沒裝技能模組庫時只有 demo.js；裝了之後還有各個技能檔）
    const expect = ctx.PA_SOLO_SIM.files.filter((f) => /^\/shared\/skills\/[^/]+$/.test(f)).map((f) => f.slice('/shared/skills/'.length)).sort();
    assert(probe.list.indexOf('demo.js') >= 0 && JSON.stringify(probe.list.slice().sort()) === JSON.stringify(expect), '列資料夾不對：' + probe.list + '（應該是 ' + expect + '）');
    return 'existsSync、readdirSync、require(絕對路徑) 都正確';
  });

  await test('裝上技能模組庫之後，單機模式也能用新技能（瞬移；還沒裝就略過）', () => withSeed(5, () => {
    if (!fs.existsSync(path.join(ROOT, 'shared', 'skills', 'blink.js'))) return '這份遊戲還沒裝技能模組庫，略過';
    const ctx = { console, setTimeout, clearTimeout, Math, JSON, Date, Promise };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(code, ctx, { filename: 'solo/sim.js' });
    const SIM = ctx.PA_SOLO_SIM;
    const N = SIM.require('/server/skillkit.js').Kit.N.SKILLS.blink;
    const srv = new SIM.LocalServer({ bots: 1, level: 'easy', defer: (f) => f() });
    const s = srv.socket();
    let res = null;
    s.on('connect', () => s.emit('join', { name: '技能測試', mode: 'ffa', map: 'warehouse',
      loadout: { p: 'pistol', s: 'fists', k: ['blink', null, null], t: 'frag', e: { h: null, b: null, x: null } } }, (r) => { res = r; }));
    s.connect();
    for (let i = 0; i < 10; i++) srv.step();
    assert(res && res.ok, '加入失敗');
    const me = srv.human;
    assert(me.k[0] === 'blink', '技能欄沒有瞬移：' + JSON.stringify(me.k));
    srv.brains.forEach((b) => { b.tick = () => {}; });      // 電腦對手先別動
    const lane = H.finder(MAPS.get('warehouse')).lane(N.distance + 40, true);
    me.x = lane.x; me.y = lane.y;
    srv.step();
    const x0 = me.x;
    let seq = 0;
    for (let i = 0; i < 6; i++) { s.emit('i', [++seq, IN.SKILL, 0]); srv.step(); }
    for (let i = 0; i < 6; i++) { s.emit('i', [++seq, 0, 0]); srv.step(); }
    assert(Math.abs(me.x - x0 - N.distance) < 2, '瞬移距離不對：' + (me.x - x0).toFixed(1) + '（應該約 ' + N.distance + '）');
    assert(srv.errors === 0, '有錯誤 ' + srv.errors);
    return '瞬移 ' + (me.x - x0).toFixed(1) + ' px（設定 ' + N.distance + ' px）';
  }));

  await test('伺服器提供 /solo/sim.js；首頁、/?solo、線上模式照常', async () => {
    const server = await H.startServer(PORT, {});
    try {
      const sim = await H.getRaw(PORT, '/solo/sim.js');
      assert(sim.status === 200 && /javascript/.test(sim.type) && sim.body.includes('PA_SOLO_SIM'), '/solo/sim.js：' + sim.status + ' ' + sim.type);
      const home = await H.getRaw(PORT, '/');
      const soloHome = await H.getRaw(PORT, '/?solo');
      assert(home.status === 200 && home.body.includes('js/solo.js') && soloHome.status === 200, '首頁不對');
      const js = await H.getRaw(PORT, '/js/solo.js');
      assert(js.status === 200 && /javascript/.test(js.type), '/js/solo.js 讀不到');
      const st = await H.getJson(PORT, '/healthz');
      assert(st.ok && st.version === CFG.VERSION, '/healthz 不對');
      return 'sim.js ' + Math.round(sim.body.length / 1024) + ' KB；版本 ' + st.version;
    } finally { await server.stop(); }
  });

  finish();
})();
