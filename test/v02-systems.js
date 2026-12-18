'use strict';
/*
 * PIXEL ARENA V0.2 - 系統測試（Loadout、裝備、地面物品、遊戲模式、地圖、玩家資料、Migration、網路、安全、負載）
 *
 * 和 v02-combat.js 同一套做法：真的啟動 server/index.js，用真正的 Socket.IO 連線當玩家，
 * 機器人只送「按了哪些鍵、瞄準哪裡」，和瀏覽器走同一條協定，沒有任何模擬玩家或假資料。
 * 這個檔案用的都是「正式房間」（加入時一定帶 mode），不是 v02-combat.js 那種自由軍火的測試房。
 * 需要「把人擺到指定位置」「把血量設成多少」的地方用 PA_TEST_HOOKS=1 才有的測試指令；
 * 第九組的防作弊測試另外開一台「沒有」測試掛鉤的伺服器。
 * 只有第七組（Migration）是直接呼叫 server/store.js，測試名稱裡有寫明。
 *
 * 用法：
 *   node test/v02-systems.js            全部跑
 *   node test/v02-systems.js 3 8        只跑第 3、8 組（開發時用）
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./harness.js');
const { Bot, sleep, assert, near, test, group, IN, FL, STEP, R } = H;
const W = require('../shared/weapons.js');
const MAPS = require('../shared/maps.js');
const MODES = require('../shared/modes.js');
const PROGRESS = require('../shared/progress.js');
const CFG = H.CFG;
const { WEAPONS, SKILLS, THROWABLES, EQUIPMENT, Loadout } = W;
const WI = W.weaponConfig.index;
const IT = CFG.ITEMS;
const R_P = CFG.PLAYER_R;
const KIND = { weapon: 1, ammo: 2, med: 3, armor: 4, 'throw': 5 };       // 快照與事件裡的物品種類代號
const STEP_LEN = CFG.BASE_SPEED / CFG.TICK_RATE;                          // 走一步的距離（px）

const want = process.argv.slice(2).filter((a) => /^\d+$/.test(a)).map(Number);
const on = (n) => !want.length || want.indexOf(n) >= 0;
const BASE_PORT = 4400 + Math.floor(Math.random() * 86);                 // 這次用 BASE_PORT 起的連續幾個埠（都在 4400–4499 內）
let portSeq = 0;

const J = JSON.stringify;
const eq = (a, b) => J(a) === J(b);
const sum = (l, f) => l.reduce((n, e) => n + f(e), 0);
const NOEQ = { h: null, b: null, x: null };
const lo = (o) => Object.assign({ p: 'pistol', s: 'fists', k: ['barrage', 'rush', 'dragon'], t: 'frag', e: NOEQ, c: 'default' }, o || {});   // 沒有裝備的基本配置（V0.3：k 是為拳頭選的三個技能，一定填滿）

// ---------------------------------------------------------------- 伺服器與機器人的管理（不管成功失敗，最後一律關掉）
const servers = [];
async function startServer(label, env) {
  const srv = await H.startServer(BASE_PORT + (portSeq++), env);
  const rec = { label, srv, port: srv.port, stopped: false, stderr: '' };
  rec.stop = async () => { if (rec.stopped) return; rec.stopped = true; const code = await srv.stop(); rec.stderr = srv.stderr(); rec.code = code; return code; };
  servers.push(rec);
  return rec;
}
let mainSrv = null;
// 共用的主伺服器：測試掛鉤開啟、暴擊關閉（傷害才是固定值）、不開資料庫
async function main() {
  if (!mainSrv) mainSrv = await startServer('主伺服器', { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off' });
  return mainSrv;
}
const bots = [];
function mk(name, port, opts) { const b = new Bot(name, port, opts); bots.push(b); return b; }
process.on('exit', () => { for (const s of servers) { try { s.srv.child.kill('SIGKILL'); } catch (e) { /* 已經關了 */ } } });

async function section(n, title, fn) {
  if (!on(n)) return;
  group(title);
  const mark = bots.length;
  try { await fn(); }
  catch (e) {
    R.failed++; R.failures.push(title + '（流程中斷）：' + e.message);
    console.log('  ✗ 這一組的流程中斷\n      ' + (e.stack || e.message));
  } finally {
    for (const b of bots.slice(mark)) { try { b.leave(); } catch (e) { /* 忽略 */ } }
    await sleep(200);
  }
}

// ---------------------------------------------------------------- 共用小工具
// 離測試走道遠一點、彼此分開、附近沒有物品的 n 個空位（沒輪到的人待在這裡）
function parking(MAP, lane, n) {
  const F = H.finder(MAP), out = [];
  for (let y = 40; y < MAP.PH - 40 && out.length < n; y += 8) for (let x = 40; x < MAP.PW - 40 && out.length < n; x += 8) {
    if (Math.abs(y - lane.y) < 110) continue;
    if (!F.boxFree(x - 14, y - 14, x + 14, y + 14, true)) continue;
    if (out.some((o) => Math.hypot(o.x - x, o.y - y) < 40)) continue;
    if (MAP.spawns.some((s) => Math.hypot(s.x - x, s.y - y) < 30)) continue;
    out.push({ x, y });
  }
  assert(out.length === n, '找不到 ' + n + ' 個停放位置');
  return out;
}
const rowOf = (s, id) => s.p.find((r) => r[0] === id);
const ownEv = (bot, type, m) => bot.events.slice(m || 0).filter((e) => e[0] === type && e[1] === bot.id);
const hitsOn = (bot, vid, m) => bot.events.slice(m || 0).filter((e) => e[0] === 'hit' && e[1] === vid && e[8] !== 3);
const findItem = (bot, x, y, kind) => bot.items.find((it) => it[3] === kind && Math.hypot(it[1] - x, it[2] - y) < 0.6);
async function mkItem(bot, kind, sub, x, y, life) {
  await bot.dbg({ cmd: 'item', kind, sub, x, y, life: life || 20 });
  await bot.waitFor(() => findItem(bot, x, y, KIND[kind]), 600, '測試物品出現在快照');
  return findItem(bot, x, y, KIND[kind])[0];
}
// a 在 P 往右打 d px 外的 v（v 先設成 1 滴血），等到擊倒事件。不清事件，回傳擊倒事件。
async function kill(a, v, P, d) {
  await a.ready(); await v.ready();
  for (let i = 0; i < 60 && (await a.state()).bullets > 0; i++) await sleep(20);   // 上一槍還在飛的子彈（例如霰彈槍其餘的彈丸）先飛完，才不會打到剛擺上去的人
  await a.tp(P.x, P.y, 0); await v.tp(P.x + (d || 28), P.y, Math.PI);
  await v.dbg({ cmd: 'hp', hp: 1 }); await sleep(80);
  const m = a.events.length;
  await a.tap(IN.FIRE);
  await a.waitFor(() => a.events.slice(m).some((e) => e[0] === 'die' && e[1] === v.id), 1800, a.name + ' 擊倒 ' + v.name);
  return a.events.slice(m).find((e) => e[0] === 'die' && e[1] === v.id);
}
// 在兩張快照之間量「每一步」的位移與體力變化（用伺服器回報的已處理輸入序號當步數，不受網路抖動影響）
async function measure(bot, bits, warm, ms) {
  bot.bits = bits; await sleep(warm);
  const s0 = bot.snap; await sleep(ms); const s1 = bot.snap;
  bot.bits = 0;
  const r0 = rowOf(s0, bot.id), r1 = rowOf(s1, bot.id), steps = s1.me.a - s0.me.a;
  return { steps, dist: Math.hypot(r1[1] - r0[1], r1[2] - r0[2]), st: s0.me.st - s1.me.st, ticks: s1.t - s0.t };
}
// 同一瞬間把一筆輸入直接送出去（幾個人要「同一個 tick」動作時用；內容和平常的輸入封包一模一樣）
function pressNow(list) { for (const [b, bit] of list) b.socket.emit('i', [++b.seq, b.bits | bit, b.aim]); }
// 記錄某個機器人看到的物品清單變化：每個物品編號什麼時候出現、什麼時候消失
function trackItems(bot) {
  const tr = { hist: {}, cur: new Set() };
  const feed = (list) => {
    const t = Date.now(), now = new Set(list.map((it) => it[0]));
    for (const id of now) if (!tr.cur.has(id)) (tr.hist[id] || (tr.hist[id] = [])).push({ from: t, to: 0 });
    for (const id of tr.cur) if (!now.has(id)) { const h = tr.hist[id]; h[h.length - 1].to = t; }
    tr.cur = now;
  };
  feed(bot.items);
  const prev = bot.onSnap;
  bot.onSnap = (s) => { if (prev) prev(s); if (s.it) feed(s.it); };
  return tr;
}

(async () => {
  console.log('PIXEL ARENA V0.2 系統測試（真實連線，port ' + BASE_PORT + ' 起）');

  // ================================================================== 一、Loadout
  await section(1, '一、Loadout（規格 7）', async () => {
    const srv = await main(), port = srv.port;
    const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), LX = lane.x + 60, LY = lane.y, park = parking(MAP, lane, 4);
    const L1 = { p: 'rifle', s: 'katana', k: ['barrage', 'pound', 'rush'], t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: 'default' };
    const BAD = { p: 'katana', s: 'rifle', k: ['rush', 'rush', 'nope', 'skull'], t: 'nuke', e: { h: 'light_vest', b: 'helmet', x: 'jetpack' }, hax: 1 };
    const BAD_FIXED = { p: 'pistol', s: 'fists', k: ['rush', 'barrage', 'dragon'], t: null, e: NOEQ, c: 'default' };   // V0.3：k = 為拳頭選的三個技能，一定填滿
    const DUP = { p: 'sniper', s: 'pistol', k: ['skull', 'skull', 'skull'], t: 'flash', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'ammo_rig' } };
    const DUP_FIXED = { p: 'sniper', s: 'fists', k: ['barrage', 'rush', 'dragon'], t: 'flash', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'ammo_rig' }, c: 'default' };
    const A = mk('配置甲', port), B = mk('配置乙', port), C = mk('配置丙', port);
    const room = { mode: 'ffa', map: 'ruins' };

    await test('加入時帶配置：武器欄 = [主武器（槍）, 副武器（近戰）]，技能、投擲物、護甲都照配置發', async () => {
      const r = await A.join(Object.assign({ loadout: L1 }, room));
      assert(r.ok && r.legacy === false && r.free === false && r.mode === 'ffa' && r.map === 'ruins', '加入正式房間失敗：' + J(r));
      assert(eq(r.loadout, L1), '伺服器回覆的配置不一樣：' + J(r.loadout));
      assert(eq(r.slots, [WI.rifle, WI.katana]), '武器欄應為 [步槍, 武士刀]：' + J(r.slots));
      assert(eq(r.fk, L1.k), '為拳頭選的技能不對：' + J(r.fk));
      assert(eq(r.skills, [null, null, null]), '手上是步槍，步槍沒有技能，技能列應該是空的：' + J(r.skills));
      await A.waitFor(() => A.me && A.me.sl, 1000, '第一張快照');
      await A.dbg({ cmd: 'match', limits: false });
      const st = await A.state();
      assert(eq(A.me.sl, [WI.rifle, WI.katana]) && st.w === WI.rifle, '快照裡的武器欄或手上的武器不對：' + J(A.me.sl) + ' / ' + st.w);
      assert(eq(A.me.th, [THROWABLES.smoke.code, THROWABLES.smoke.count]), '投擲物應為 2 顆煙霧彈：' + J(A.me.th));
      assert(A.me.ar === 30 && A.me.m === 30 && A.me.r === 120, '護甲或彈藥不對：' + J([A.me.ar, A.me.m, A.me.r]));
      return `武器欄 ${J(r.slots)}（步槍、武士刀），拳頭技能 ${L1.k.join('/')}（沒帶拳頭用不到），煙霧彈 ×2，護甲 30`;
    });

    await test('不合法的配置由伺服器改成合法的，回覆的就是改過之後的內容', async () => {
      const rb = await B.join(Object.assign({ loadout: BAD }, room)), rc = await C.join(Object.assign({ loadout: DUP }, room));
      assert(rb.ok && rc.ok && rb.room === A.room && rc.room === A.room, '加入失敗');
      assert(eq(rb.loadout, BAD_FIXED), '槍放副武器欄／近戰放主武器欄／4 個技能含重複、不存在的和已經拿掉的碎顱猛擊／不存在的投擲物／裝備放錯欄位，應改成 ' + J(BAD_FIXED) + '，實際 ' + J(rb.loadout));
      assert(eq(rb.slots, [WI.pistol, WI.fists]), '乙的武器欄應為 [手槍, 拳頭]：' + J(rb.slots));
      assert(eq(rc.loadout, DUP_FIXED), '舊配置的碎顱猛擊自動換成拳頭技能、副武器的槍換成拳頭，應為 ' + J(DUP_FIXED) + '，實際 ' + J(rc.loadout));
      assert(eq(rc.slots, [WI.sniper, WI.fists]), '丙的武器欄應為 [狙擊步槍, 拳頭]：' + J(rc.slots));
      // 再用幾個一次性的連線送更離譜的東西
      const more = [
        ['整個配置是字串', 'rifle', W.LOADOUT.defaults],
        ['配置是空陣列', [], W.LOADOUT.defaults],
        ['技能欄不是陣列、裝備是字串、投擲物是數字', { p: 'smg', k: 'rush', e: 'helmet', t: 5 }, { p: 'smg', s: 'fists', k: W.LOADOUT.defaults.k, t: null, e: NOEQ, c: 'default' }],
        ['主副武器都是技能或投擲物的代號', { p: 'frag', s: 'overdrive_rush', k: [null, 'pound', 'pound'], t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
          { p: 'pistol', s: 'fists', k: ['barrage', 'pound', 'rush'], t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: 'default' }]
      ];
      for (const [what, send, fixed] of more) {
        const x = mk('亂填', port), r = await x.join(Object.assign({ loadout: send }, room));
        assert(r.ok && eq(r.loadout, fixed), what + '：應改成 ' + J(fixed) + '，實際 ' + J(r.loadout));
        assert(Loadout.valid(r.loadout) && WEAPONS[r.slots[0]].type === 'gun' && WEAPONS[r.slots[1]].type === 'melee', what + '：整理後還是不合法');
        x.leave();
      }
      await sleep(150);
      const sb = await B.state(), sc = await C.state();
      assert(eq(sb.lo, BAD_FIXED) && eq(sb.fk, ['rush', 'barrage', 'dragon']) && eq(sb.k, [null, null, null]) && sb.armor === 0 && eq(B.me.th, [0, 0]), '乙實際拿到的裝備和回覆不一致：' + J([sb.lo, sb.fk, sb.k, sb.armor, B.me.th]));
      assert(sc.armor === 60 && eq(C.me.th, [THROWABLES.flash.code, 3]) && C.me.r === Math.round(WEAPONS[WI.sniper].reserve * 1.5), '丙的裝備效果不對：' + J([sc.armor, C.me.th, C.me.r]));
      return `6 種亂填的配置都被改成合法的；例：${J(BAD.k)} → ${J(BAD_FIXED.k)}`;
    });

    await test('不能切換到配置以外的武器；配置裡的兩把可以互換', async () => {
      await A.ready(); A.clear();
      for (let i = 0; i < WEAPONS.length; i++) if (i !== WI.rifle && i !== WI.katana) A.socket.emit('w', i);
      await sleep(200);
      assert((await A.state()).w === WI.rifle && A.ev('w', (e) => e[1] === A.id).length === 0, '切到了配置以外的武器');
      A.socket.emit('w', WI.katana); await sleep(120); assert((await A.state()).w === WI.katana, '切不到副武器');
      A.socket.emit('w', WI.rifle); await sleep(120); assert((await A.state()).w === WI.rifle, '切不回主武器');
      assert(!A.kicked && A.socket.connected, '正常的切換被當成不合法封包');
      return `另外 ${WEAPONS.length - 2} 個武器代號都切不過去`;
    });

    await test('戰鬥中不能換配置：已經在房間裡再送一次 join 會被拒絕', async () => {
      const r = await A.call('join', { name: '配置甲', mode: 'melee', loadout: lo({ p: 'sniper', s: 'hammer' }) });
      assert(r && r.ok === false && /已經在房間/.test(r.error), '第二次 join 應該被拒絕：' + J(r));
      const st = await A.state();
      assert(eq(st.lo, L1) && eq(st.slots, [WI.rifle, WI.katana]) && st.match.mode === 'ffa' && st.id === A.id, '配置或房間被改了');
      return `伺服器回覆「${r.error}」，配置不變`;
    });

    await test('技能跟著手上的武器走：拿拳頭才有拳頭的三個技能，拿狙擊步槍只有瞄準眉心，手槍、步槍、武士刀沒有技能', async () => {
      const D = mk('配置丁', port);
      const rd = await D.join(Object.assign({ loadout: lo({ k: ['barrage', 'pound', 'rush'] }) }, room));
      assert(rd.ok && eq(rd.slots, [WI.pistol, WI.fists]) && eq(rd.fk, ['barrage', 'pound', 'rush']) && eq(rd.skills, [null, null, null]), '丁加入失敗：' + J(rd));
      const all = [A, B, C, D];
      async function solo(b) {                         // b 一個人站在走道上，其他人回停放位置
        for (const x of all) await x.ready();
        for (let i = 0; i < all.length; i++) { if (all[i] === b) await b.tp(LX, LY, 0); else await all[i].tp(park[i].x, park[i].y, 0); }
        await sleep(90); b.clear();
      }
      const three = async (b) => { await b.tap(IN.SKILL); await sleep(380); await b.tap(IN.SKILL2); await sleep(380); await b.tap(IN.SKILL3); await sleep(500); };
      // 丁：手槍 + 拳頭 [暴揍, 痛扁, 超速]。拿手槍時三個鍵都沒反應；換成拳頭才有
      await solo(D);
      assert(eq(D.me.cds, [-1, -1, -1]) && D.me.ks.every((k) => !k), '丁拿手槍時技能列應該是空的：' + J([D.me.ks, D.me.cds]));
      await three(D);
      assert(ownEv(D, 'fs').length === 0 && ownEv(D, 'sk').length === 0, '手槍沒有技能，按了卻有反應：' + J(D.events));
      await D.weapon(WI.fists); D.clear();
      assert(eq(D.me.ks, ['barrage', 'pound', 'rush']) && eq(D.me.cds, [0, 0, 0]), '丁換成拳頭後的技能列不對：' + J([D.me.ks, D.me.cds]));
      await three(D);
      const fd = ownEv(D, 'fs').filter((e) => e[3] !== 2).map((e) => e[2] + ':' + e[3]);
      assert(fd.join() === '1:0,2:0,3:1', '丁的三個技能鍵應該依序是 暴揍（揮空）、痛扁（揮空）、超速：' + fd.join());
      assert(ownEv(D, 'sk').length === 0, '丁沒有選蓄力技能卻進了蓄力');
      // 乙：手槍 + 拳頭 [超速, 暴揍, 炎龍貫拳]（亂填的配置被補滿）。拳頭的 Q 是超速
      await solo(B);
      await B.weapon(WI.fists); B.clear();
      assert(eq(B.me.ks, ['rush', 'barrage', 'dragon']), '乙的拳頭技能列不對：' + J(B.me.ks));
      await B.tap(IN.SKILL); await sleep(500);
      const fb = ownEv(B, 'fs').map((e) => e[2] + ':' + e[3]);
      assert(fb.join() === '3:1,3:2', '乙的第一個技能鍵應該是超速：' + fb.join());
      // 丙：狙擊步槍 + 拳頭。拿狙擊步槍時只有 Q 的瞄準眉心；換成拳頭就關掉，冷卻留著
      await solo(C);
      assert(eq(C.me.ks, ['headshot', null, null]) && eq(C.me.cds, [0, -1, -1]), '丙拿狙擊步槍時的技能列不對：' + J([C.me.ks, C.me.cds]));
      await C.tap(IN.SKILL2); await sleep(300); await C.tap(IN.SKILL3); await sleep(300);
      assert(ownEv(C, 'fs').length === 0 && ownEv(C, 'sk').length === 0, '丙沒有的技能按了有反應');
      await C.tap(IN.SKILL); await sleep(300);
      assert(ownEv(C, 'sk').map((e) => e[2] + ':' + e[3]).join() === '3:7' && C.me.fo > 3, '丙的瞄準眉心沒有開起來：' + J(ownEv(C, 'sk')));
      await C.weapon(WI.fists);
      assert(ownEv(C, 'sk').map((e) => e[2]).join() === '3,4' && C.me.fo === 0, '換武器後瞄準眉心應該關掉：' + J(ownEv(C, 'sk')));
      assert(eq(C.me.ks, ['barrage', 'rush', 'dragon']) && eq(C.me.cds, [0, 0, 0]), '丙換成拳頭後的技能列不對：' + J([C.me.ks, C.me.cds]));
      await C.weapon(WI.sniper);
      assert(C.me.cds[0] > 10 && C.me.cds[0] <= SKILLS.headshot.cooldown, '換回狙擊步槍，瞄準眉心的冷卻應該還在：' + J(C.me.cds));
      // 甲：步槍 + 武士刀，兩把都沒有技能 → 按了沒反應、也不進冷卻
      await solo(A);
      await three(A);
      const sa = await A.state();
      assert(ownEv(A, 'fs').length === 0 && ownEv(A, 'sk').length === 0 && sa.w === WI.rifle && eq(A.me.cds, [-1, -1, -1]), '甲沒有帶有技能的武器卻放出了技能：' + J(ownEv(A, 'fs')));
      await A.weapon(WI.katana); A.clear(); await three(A);
      assert(ownEv(A, 'fs').length === 0 && ownEv(A, 'sk').length === 0, '武士刀沒有技能，按了卻有反應');
      await A.weapon(WI.rifle);
      D.leave(); await sleep(120);
      return '丁、乙換成拳頭才有三個拳頭技能；丙拿狙擊步槍只有瞄準眉心，換武器就關掉、冷卻留著；甲的步槍和武士刀沒有技能';
    });

    await test('死亡重生後配置還在（武器欄、技能、裝備），彈藥、護甲、投擲物補滿', async () => {
      B.socket.emit('w', WI.pistol);                    // 乙剛才放過超速，手上是拳頭；換回手槍
      for (const b of [A, B, C]) await b.ready();
      await C.tp(park[1].x, park[1].y, 0); await B.tp(park[0].x, park[0].y, 0); await A.tp(LX, LY, 0); await sleep(90);
      // 甲先用掉一些東西：開幾槍、丟 1 顆煙霧彈、換成武士刀
      await A.hold(IN.FIRE, 280); await A.tap(IN.THROW); await sleep(200);
      const fired = 30 - A.me.m;
      await A.weapon(WI.katana);
      const used = [A.me.th[1], (await A.state()).w];
      assert(fired >= 2 && used[0] === 1 && used[1] === WI.katana, '事前準備不對：' + J([fired].concat(used)));
      await B.tp(LX + 40, LY, Math.PI);
      await A.dbg({ cmd: 'hp', hp: 5 }); await sleep(60); A.clear(); B.clear();
      await B.tap(IN.FIRE);
      try { await B.waitFor(() => B.ev('die', (e) => e[1] === A.id && e[2] === B.id).length === 1, 1500, '甲被乙打倒'); } catch (e) { throw new Error(e.message + ' 乙 ' + J(await B.state()) + ' 甲 ' + J(await A.state()) + ' 事件 ' + J(B.events)); }
      const died = Date.now();
      assert(A.me.ra > 2 && (await A.state()).alive === false, '甲應該在等重生');
      await A.waitFor(() => A.flags() & FL.ALIVE, 4000, '甲重生'); const wait = Date.now() - died;
      near(wait, CFG.RESPAWN_TIME * 1000, 300, '重生時間（毫秒）');
      await sleep(80);
      const st = await A.state();
      assert(eq(st.lo, L1) && eq(st.slots, [WI.rifle, WI.katana]) && eq(st.fk, L1.k), '重生後配置變了：' + J([st.lo, st.slots, st.fk]));
      assert(st.hp === 100 && st.armor === 30 && eq(st.thr, { id: 'smoke', n: 2 }), '重生後沒有補滿：' + J([st.hp, st.armor, st.thr]));
      A.socket.emit('w', WI.rifle); await sleep(120);
      assert(A.me.m === 30 && A.me.r === 120, '重生後彈藥沒有補滿：' + J([A.me.m, A.me.r]));
      assert((await B.state()).kills === 1 && st.deaths === 1, '擊殺／死亡數不對');
      return `${(wait / 1000).toFixed(2)} 秒後重生：配置相同，護甲 30、煙霧彈 2、彈匣 30/120`;
    });
  });

  // ================================================================== 二、裝備
  await section(2, '二、裝備（規格 8）', async () => {
    const srv = await main(), port = srv.port;
    const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), LX = lane.x + 60, LY = lane.y, park = parking(MAP, lane, 8);
    const room = { mode: 'ffa', map: 'ruins' };
    const defs = [
      ['射手', lo({ t: 'flash' })], ['無裝備', lo({ p: 'rifle' })], ['輕背心', lo({ e: { b: 'light_vest' } })], ['重背心', lo({ e: { b: 'heavy_vest' } })],
      ['頭盔', lo({ e: { h: 'helmet' } })], ['戰術頭盔', lo({ e: { h: 'tac_helmet' } })], ['彈藥帶', lo({ p: 'rifle', e: { x: 'ammo_rig' } })], ['移動輔助', lo({ e: { x: 'mobility' } })]
    ];
    const bs = [];
    for (const [name, l] of defs) { const b = mk(name, port); const r = await b.join(Object.assign({ loadout: l }, room)); assert(r.ok, name + ' 加入失敗'); bs.push(b); }
    const [S, N, Lv, Hv, Hm, T, Rg, Mo] = bs;
    assert(bs.every((b) => b.room === S.room), '八個人應該在同一個房間');
    await S.dbg({ cmd: 'match', limits: false });
    async function stage(list) {                       // list: [[bot, dx, aim]...]，其他人回停放位置
      for (const b of bs) { b.socket.emit('w', b.info.slots[0]); await b.ready(); }
      for (let i = 0; i < bs.length; i++) { const on2 = list.find((l) => l[0] === bs[i]); if (on2) await bs[i].tp(LX + on2[1], LY, on2[2]); else await bs[i].tp(park[i].x, park[i].y, 0); }
      await sleep(90); for (const b of bs) b.clear();
    }
    // 射手連開 n 槍（手槍 20 傷害），回傳打在 v 身上的命中事件
    async function shoot(v, n) {
      for (let i = 0; i < n; i++) { await S.tap(IN.FIRE); await sleep(230); }
      await sleep(200);
      return hitsOn(S, v.id);
    }

    await test('輕型防彈背心：護甲 30，受到的傷害一半由護甲吸收，吸完就全額扣血', async () => {
      assert(EQUIPMENT.light_vest.armor === 30 && EQUIPMENT.light_vest.absorb === 0.5, '設定值不符規格');
      await stage([[S, 0, 0], [Lv, 40, Math.PI]]);
      assert(Lv.me.ar === 30, '一開始護甲應為 30');
      const h = await shoot(Lv, 4);
      assert(h.length === 4 && h.every((e) => e[3] === 20), '應該命中 4 槍各 20：' + J(h.map((e) => e[3])));
      assert(h.map((e) => e[12]).join() === '10,10,10,0', '護甲吸收量應為 10,10,10,0：' + h.map((e) => e[12]).join());
      assert(h.map((e) => e[9]).join() === '90,80,70,50', '生命應為 90,80,70,50：' + h.map((e) => e[9]).join());
      const st = await Lv.state(); assert(st.armor === 0 && st.hp === 50 && Lv.me.ar === 0, '最後應該護甲 0、生命 50');
      return '4 槍各 20：生命 100→90→80→70→50，護甲 30→20→10→0';
    });

    await test('重型防彈背心：護甲 60，移動速度是基礎速度 × 0.92', async () => {
      assert(EQUIPMENT.heavy_vest.armor === 60 && EQUIPMENT.heavy_vest.moveMult === 0.92, '設定值不符規格');
      await stage([[S, 0, 0], [Hv, 40, Math.PI]]);
      assert(Hv.me.ar === 60, '一開始護甲應為 60');
      const h = await shoot(Hv, 7);
      assert(h.length === 7 && h.map((e) => e[12]).join() === '10,10,10,10,10,10,0', '護甲應該吸收前 6 槍各 10：' + h.map((e) => e[12]).join());
      assert(h[5][9] === 40 && h[6][9] === 20 && (await Hv.state()).armor === 0, '生命應為 6 槍後 40、第 7 槍後 20');
      // 速度：兩個人都拿拳頭（武器倍率 1.0），在同一條走道上各走一段
      await stage([[Hv, 0, 0], [N, 0, 0]]);
      Hv.socket.emit('w', WI.fists); N.socket.emit('w', WI.fists); await sleep(120);
      const mh = await measure(Hv, IN.RIGHT, 250, 1500), mn = await measure(N, IN.RIGHT, 250, 1500);
      const vh = mh.dist / mh.steps * CFG.TICK_RATE, vn = mn.dist / mn.steps * CFG.TICK_RATE;
      near(vn, CFG.BASE_SPEED, 2, '沒有裝備的移動速度（px/秒）');
      near(vh, CFG.BASE_SPEED * 0.92, 2, '穿重背心的移動速度（px/秒）');
      near(vh / vn, 0.92, 0.02, '速度比');
      return `護甲吸收 6 槍；移動 ${vh.toFixed(1)} px/秒（無裝備 ${vn.toFixed(1)}），比值 ${(vh / vn).toFixed(3)}`;
    });

    await test('普通頭盔：被暴擊時多出來的傷害減半（手槍暴擊 30 → 25）', async () => {
      assert(EQUIPMENT.helmet.critTaken === 0.5 && CFG.CRIT_MULT === 1.5, '設定值不符規格');
      await S.dbg({ cmd: 'crit', mode: 'always' });
      try {
        await stage([[S, 0, 0], [Hm, 40, Math.PI]]);
        const h1 = await shoot(Hm, 1);
        assert(h1.length === 1 && h1[0][3] === 25 && h1[0][10] === 1 && h1[0][9] === 75, '戴頭盔被暴擊應為 25：' + J(h1.map((e) => [e[3], e[10], e[9]])));
        await stage([[S, 0, 0], [N, 40, Math.PI]]);
        const h2 = await shoot(N, 1);
        assert(h2.length === 1 && h2[0][3] === 30 && h2[0][10] === 1 && h2[0][9] === 70, '沒戴頭盔被暴擊應為 30：' + J(h2.map((e) => [e[3], e[10], e[9]])));
      } finally { await S.dbg({ cmd: 'crit', mode: 'off' }); }
      await stage([[S, 0, 0], [Hm, 40, Math.PI]]);
      const h3 = await shoot(Hm, 1);
      assert(h3.length === 1 && h3[0][3] === 20 && h3[0][10] === 0, '沒有暴擊時頭盔不該減傷：' + J(h3.map((e) => e[3])));
      return '手槍暴擊：沒戴 30、戴頭盔 25；一般命中都是 20';
    });

    await test('戰術頭盔：閃光彈的致盲時間 × 0.45（同一顆閃光彈、站同一個位置比較）', async () => {
      assert(EQUIPMENT.tac_helmet.flashMult === 0.45, '設定值不符規格');
      const F = THROWABLES.flash;
      await stage([[S, 0, 0], [T, 60, 0], [N, 60, 0]]);
      assert(eq(S.me.th, [F.code, F.count]), '射手應該帶 2 顆閃光彈');
      await S.tap(IN.THROW);
      await S.waitFor(() => S.ev('ex').length === 1, 2500, '閃光彈引爆'); const tEx = Date.now();
      await sleep(120);
      const ex = S.ev('ex')[0], ft = T.ev('fl'), fn = N.ev('fl');
      assert(ex[1] === F.code && ft.length === 1 && fn.length === 1 && ft[0][1] === T.id && fn[0][1] === N.id, '兩個人應該各收到一次自己的致盲通知');
      const d = Math.hypot(ex[2] - (LX + 60), ex[3] - LY), base = F.blindMax + (F.blindMin - F.blindMax) * d / F.radius;
      near(fn[0][2], base, 0.04, '沒戴頭盔的致盲秒數');
      near(ft[0][2], base * 0.45, 0.04, '戴戰術頭盔的致盲秒數');
      assert(T.me.fb > 0 && N.me.fb > T.me.fb, '兩個人的致盲倒數不對：' + J([T.me.fb, N.me.fb]));
      await T.waitFor(() => T.me.fb === 0, 3000, '戰術頭盔的致盲結束'); const real = (Date.now() - tEx) / 1000;
      near(real, ft[0][2], 0.3, '戰術頭盔實際致盲秒數');
      assert(N.me.fb > 0.4, '沒戴頭盔的人這時應該還在致盲中');
      return `距離 ${d.toFixed(0)} px：沒戴 ${fn[0][2]} 秒、戰術頭盔 ${ft[0][2]} 秒（實測 ${real.toFixed(2)} 秒）`;
    });

    await test('彈藥攜行裝備：備彈 × 1.5，投擲物多帶 1 顆', async () => {
      assert(EQUIPMENT.ammo_rig.reserveMult === 1.5 && EQUIPMENT.ammo_rig.throwBonus === 1, '設定值不符規格');
      await stage([[Rg, 0, 0], [N, 200, 0]]);
      assert(Rg.me.m === 30 && Rg.me.r === 180, '彈藥帶的步槍應為 30/180：' + J([Rg.me.m, Rg.me.r]));
      assert(N.me.m === 30 && N.me.r === 120, '沒有裝備的步槍應為 30/120：' + J([N.me.m, N.me.r]));
      assert(eq(Rg.me.th, [THROWABLES.frag.code, 3]) && eq(N.me.th, [THROWABLES.frag.code, 2]), '手榴彈數量應為 3 與 2：' + J([Rg.me.th, N.me.th]));
      // 多出來的備彈真的能裝進槍裡：打空一個彈匣後重新裝填
      await Rg.dbg({ cmd: 'ammo', mag: 0, res: 180 }); await sleep(60); Rg.socket.emit('r');
      await Rg.waitFor(() => Rg.me.m === 30, 2600, '裝填'); assert(Rg.me.r === 150, '裝填後備彈應為 150：' + Rg.me.r);
      return '步槍備彈 120 → 180，手榴彈 2 → 3';
    });

    await test('移動輔助裝備：衝刺耗體力 × 0.7、體力回復 × 1.25', async () => {
      assert(EQUIPMENT.mobility.drainMult === 0.7 && EQUIPMENT.mobility.regenMult === 1.25, '設定值不符規格');
      const out = {};
      for (const [key, b] of [['mo', Mo], ['no', N]]) {
        await stage([[b, 0, 0]]);
        b.socket.emit('w', WI.fists); await sleep(120);
        const run = await measure(b, IN.RIGHT | IN.SPRINT, 200, 1200);
        await sleep(200);
        const rest = await measure(b, 0, 100, 900);
        out[key] = { drain: run.st / run.steps * CFG.TICK_RATE, regen: -rest.st / rest.steps * CFG.TICK_RATE, speed: run.dist / run.steps * CFG.TICK_RATE };
      }
      near(out.no.drain, CFG.STAMINA_DRAIN, 1.5, '沒有裝備的衝刺耗體力（每秒）'); near(out.no.regen, CFG.STAMINA_REGEN, 1.2, '沒有裝備的體力回復（每秒）');
      near(out.mo.drain, CFG.STAMINA_DRAIN * 0.7, 1.2, '移動輔助的衝刺耗體力（每秒）'); near(out.mo.regen, CFG.STAMINA_REGEN * 1.25, 1.5, '移動輔助的體力回復（每秒）');
      near(out.mo.speed, CFG.BASE_SPEED * CFG.SPRINT_MULT, 3, '衝刺速度不該因為裝備改變（px/秒）');
      return `衝刺耗體力 ${out.mo.drain.toFixed(1)}/秒（無裝備 ${out.no.drain.toFixed(1)}），回復 ${out.mo.regen.toFixed(1)}/秒（無裝備 ${out.no.regen.toFixed(1)}）`;
    });
  });

  // ================================================================== 三、地面物品
  await section(3, '三、地面物品與拾取（規格 10）', async () => {
    const srv = await main(), port = srv.port;
    const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), LX = lane.x + 60, LY = lane.y, park = parking(MAP, lane, 4);
    const room = { mode: 'ffa', map: 'ruins' };
    const LA = lo({ e: { b: 'light_vest' } }), LB = lo();
    const A = mk('拾取甲', port), B = mk('拾取乙', port), C = mk('拾取丙', port), all = [A, B, C], LOS = [LA, LB, LB];
    const got = (bot, id, m) => bot.events.slice(m || 0).filter((e) => e[0] === 'got' && e[4] === id);
    const has = (bot, id) => bot.items.some((it) => it[0] === id);
    // 全員換回原本的配置、回復滿狀態，甲站在走道起點，其他人回停放位置
    async function fresh() {
      for (let i = 0; i < all.length; i++) { await all[i].ready(); await all[i].dbg({ cmd: 'loadout', loadout: LOS[i] }); await all[i].ready(); }
      await A.tp(LX, LY, 0); await B.tp(park[1].x, park[1].y, 0); await C.tp(park[2].x, park[2].y, 0);
      await sleep(90); for (const b of all) b.clear();
    }
    let tr = null, ptAmmo = null, packB = 0;

    await test('地圖上有固定的物品刷新點（武器、彈藥、急救包、護甲、投擲物），每個人看到的清單相同', async () => {
      const ra = await A.join(Object.assign({ loadout: LA }, room)); assert(ra.ok, '加入失敗');
      await A.waitFor(() => A.items.length > 0, 1000, '物品清單');
      await A.dbg({ cmd: 'match', limits: false });
      const list = A.items.slice().sort((x, y) => x[0] - y[0]);
      assert(list.length === MAP.items.length, '物品數應等於地圖的刷新點數 ' + MAP.items.length + '，實際 ' + list.length);
      const n = { weapon: 0, ammo: 0, med: 0, armor: 0, 'throw': 0 };
      list.forEach((it, i) => {
        const d = MAP.items[i]; n[d.kind]++;
        assert(it[0] === i + 1 && it[1] === d.x && it[2] === d.y && it[3] === KIND[d.kind], '第 ' + (i + 1) + ' 個刷新點不對：' + J(it) + ' / ' + J(d));
        assert(!MAP.circleBlocked(it[1], it[2], R_P), '刷新點在障礙物裡：' + J(it));
        if (d.kind === 'weapon') assert(WEAPONS[it[4]] && (WEAPONS[it[4]].type === 'gun' || WEAPONS[it[4]].type === 'melee') && IT.weaponPool.indexOf(WEAPONS[it[4]].id) >= 0, '武器點出了不在清單裡的東西：' + J(it));
        else if (d.kind === 'throw') assert(it[4] >= 1 && it[4] <= 3, '投擲物代號不對：' + J(it));
        else assert(it[4] === 0, '不該有子代號：' + J(it));
      });
      for (const [b, l] of [[B, LB], [C, LB]]) { const r = await b.join(Object.assign({ loadout: l }, room)); assert(r.ok && r.room === A.room, '加入失敗'); await b.waitFor(() => b.items.length > 0, 1000, '物品清單'); }
      assert(eq(B.items, A.items) && eq(C.items, A.items), '三個人看到的物品清單不一樣');
      tr = trackItems(C);
      return `${list.length} 個刷新點：武器 ${n.weapon}、彈藥 ${n.ammo}、急救包 ${n.med}、護甲 ${n.armor}、投擲物 ${n['throw']}`;
    });

    await test('死亡掉落：沒有撿過武器的人只掉一個彈藥包（自己配置的武器不掉）', async () => {
      assert(IT.dropOnDeath.weapon === true && IT.dropOnDeath.ammo === true, '設定值不符規格');
      await fresh();
      const before = new Set(A.items.map((it) => it[0]));
      const P = { x: LX + 235, y: LY };
      const die = await kill(C, B, P, 28);
      await sleep(150);
      const fresh2 = A.items.filter((it) => !before.has(it[0]));
      assert(fresh2.length === 1 && fresh2[0][3] === KIND.ammo, '應該只多一個彈藥包：' + J(fresh2));
      assert(Math.hypot(fresh2[0][1] - die[4], fresh2[0][2] - die[5]) <= 9 && fresh2[0][0] >= 100, '彈藥包應該掉在倒下的位置旁邊：' + J([fresh2[0], die]));
      packB = fresh2[0][0];
      await C.tp(park[2].x, park[2].y, 0);
      return `乙倒下的位置多了 1 個彈藥包（編號 ${packB}）`;
    });

    await test('急救包：走過去自動撿，回 40 生命，物品從所有人的清單消失；滿血不會撿', async () => {
      assert(IT.med.heal === 40 && CFG.PICKUP_RADIUS === 13, '設定值不符規格');
      await fresh(); await B.tp(LX - 30, LY, 0);
      await A.dbg({ cmd: 'hp', hp: 50 });
      const id = await mkItem(A, 'med', null, LX + 40, LY);
      await B.waitFor(() => has(B, id) && has(C, id), 500, '其他人也看到這個急救包'); A.clear(); B.clear();
      const t0 = Date.now(); A.bits = IN.RIGHT;
      await A.waitFor(() => got(A, id).length === 1, 1500, '撿到急救包'); const dt = Date.now() - t0; A.bits = 0;
      await sleep(130);
      assert(eq(got(A, id)[0].slice(0, 5), ['got', A.id, KIND.med, 0, id]), '事件內容不對：' + J(got(A, id)[0]));
      const st = await A.state();
      assert(st.hp === 90, '生命應為 90，實際 ' + st.hp);
      assert(!has(A, id) && !has(B, id) && !has(C, id), '急救包沒有從清單消失');
      assert(got(B, id).length === 1, '旁邊的乙應該也收到拾取事件');
      near(dt, (40 - CFG.PICKUP_RADIUS) / CFG.BASE_SPEED * 1000, 220, '走到拾取範圍的時間（毫秒）');
      // 滿血：站在上面也不會撿；受傷後才撿，而且不會超過 100
      const id2 = await mkItem(A, 'med', null, LX + 140, LY);
      await A.dbg({ cmd: 'hp', hp: 100 }); A.clear(); await A.tp(LX + 140, LY, 0); await sleep(250);
      assert(got(A, id2).length === 0 && has(A, id2), '滿血不該撿急救包');
      await A.dbg({ cmd: 'hp', hp: 70 }); await A.waitFor(() => got(A, id2).length === 1, 600, '受傷後撿起');
      assert((await A.state()).hp === 100, '回復後不該超過 100');
      return `50 → 90（走了 ${dt} ms 進入 13 px 範圍）；滿血不撿；70 → 100`;
    });

    await test('彈藥包：每把槍補「備彈上限 × 0.5」，不會超過上限；固定刷新點的彈藥也撿得到', async () => {
      assert(IT.ammo.frac === 0.5 && IT.ammo.respawn === 15, '設定值不符規格');
      await fresh();
      await A.dbg({ cmd: 'ammo', mag: 12, res: 10 });
      const id = await mkItem(A, 'ammo', null, LX + 40, LY); A.clear();
      A.bits = IN.RIGHT; await A.waitFor(() => got(A, id).length === 1, 1500, '撿到彈藥包'); A.bits = 0; await sleep(100);
      assert(eq(got(A, id)[0].slice(0, 5), ['got', A.id, KIND.ammo, 0, id]) && A.me.m === 12 && A.me.r === 34, '備彈應為 10 + 24 = 34：' + J([A.me.m, A.me.r]));
      const id2 = await mkItem(A, 'ammo', null, LX + 140, LY);
      await A.dbg({ cmd: 'ammo', mag: 12, res: 40 }); await A.tp(LX + 140, LY, 0);
      await A.waitFor(() => got(A, id2).length === 1, 600, '撿到第二個'); await sleep(80); assert(A.me.r === 48, '不該超過上限 48：' + A.me.r);
      const id3 = await mkItem(A, 'ammo', null, LX + 200, LY, 2);
      A.clear(); await A.tp(LX + 200, LY, 0); await sleep(250);
      assert(got(A, id3).length === 0 && has(A, id3), '備彈全滿不該撿彈藥包');
      // 固定刷新點：乙把備彈用光後站上去
      const idx = MAP.items.findIndex((d) => d.kind === 'ammo'), pt = MAP.items[idx];
      await B.dbg({ cmd: 'ammo', mag: 12, res: 0 }); B.clear(); await B.tp(pt.x, pt.y, 0);
      await B.waitFor(() => got(B, idx + 1).length === 1, 600, '撿到固定點的彈藥'); await sleep(100);
      assert(B.me.r === 24 && !has(A, idx + 1) && !has(C, idx + 1), '固定點的彈藥沒有生效或沒有消失');
      ptAmmo = { id: idx + 1 };
      await B.tp(park[1].x, park[1].y, 0);
      return '備彈 10 → 34、40 → 48（上限）；全滿不撿；固定點 0 → 24';
    });

    await test('護甲片：+30 護甲，上限 60；沒穿背心的人也能撿，撿來的護甲一樣吸收一半傷害', async () => {
      assert(IT.armor.amount === 30 && IT.armor.max === 60, '設定值不符規格');
      await fresh();
      await A.dbg({ cmd: 'armor', v: 0 });
      const id = await mkItem(A, 'armor', null, LX + 40, LY); A.clear();
      A.bits = IN.RIGHT; await A.waitFor(() => got(A, id).length === 1, 1500, '撿到護甲片'); A.bits = 0; await sleep(100);
      assert(eq(got(A, id)[0].slice(0, 5), ['got', A.id, KIND.armor, 0, id]) && A.me.ar === 30, '護甲應為 30：' + A.me.ar);
      const id2 = await mkItem(A, 'armor', null, LX + 140, LY); await A.tp(LX + 140, LY, 0);
      await A.waitFor(() => got(A, id2).length === 1, 600, '撿到第二片'); await sleep(80); assert(A.me.ar === 60, '護甲應為 60：' + A.me.ar);
      const id3 = await mkItem(A, 'armor', null, LX + 190, LY, 2); A.clear(); await A.tp(LX + 190, LY, 0); await sleep(250);
      assert(got(A, id3).length === 0 && A.me.ar === 60, '護甲到上限 60 不該再撿');
      // 乙沒有背心
      await A.tp(LX, LY, 0);
      const id4 = await mkItem(B, 'armor', null, LX + 100, LY); B.clear(); await B.tp(LX + 100, LY, Math.PI);
      await B.waitFor(() => got(B, id4).length === 1, 600, '乙撿到護甲片'); await sleep(80); assert(B.me.ar === 30, '乙的護甲應為 30');
      await sleep(60); A.clear(); await A.tap(IN.FIRE); await sleep(400);
      const h = hitsOn(A, B.id);
      assert(h.length === 1 && h[0][3] === 20 && h[0][12] === 10 && h[0][9] === 90 && B.me.ar === 20, '撿來的護甲應該吸收一半：' + J(h.map((e) => [e[3], e[12], e[9]])));
      return '0 → 30 → 60（上限）；沒穿背心的人撿到 30，中一槍 20：護甲吸收 10、扣血 10';
    });

    await test('投擲物：補 1 顆同種類的，不超過攜帶上限；身上還有別種就不撿，丟完才能換種類', async () => {
      await fresh();
      await A.dbg({ cmd: 'thr', id: 'frag', n: 1 }); await A.waitFor(() => eq(A.me.th, [1, 1]), 500, '剩 1 顆手榴彈');
      const id = await mkItem(A, 'throw', 'frag', LX + 40, LY); A.clear();
      A.bits = IN.RIGHT; await A.waitFor(() => got(A, id).length === 1, 1500, '撿到手榴彈'); A.bits = 0; await sleep(100);
      assert(eq(got(A, id)[0].slice(0, 5), ['got', A.id, KIND['throw'], THROWABLES.frag.code, id]) && eq(A.me.th, [1, 2]), '應該變成 2 顆：' + J(A.me.th));
      const id2 = await mkItem(A, 'throw', 'frag', LX + 140, LY, 2); A.clear(); await A.tp(LX + 140, LY, 0); await sleep(250);
      assert(got(A, id2).length === 0 && eq(A.me.th, [1, 2]), '已經帶滿 2 顆不該再撿');
      const id3 = await mkItem(A, 'throw', 'flash', LX + 200, LY, 6); await A.tp(LX + 200, LY, 0); await sleep(250);
      assert(got(A, id3).length === 0 && has(A, id3), '身上還有手榴彈時不該撿閃光彈');
      await A.dbg({ cmd: 'thr', id: 'frag', n: 0 });
      await A.waitFor(() => got(A, id3).length === 1, 600, '手榴彈用完後撿起閃光彈'); await sleep(80);
      assert(eq(A.me.th, [THROWABLES.flash.code, 1]), '應該變成 1 顆閃光彈：' + J(A.me.th));
      return '手榴彈 1 → 2（上限）；帶著手榴彈不撿閃光彈；用完後撿到閃光彈 ×1';
    });

    await test('地面武器：走過去不會自動撿，要按使用鍵；換掉同類型的那一格，舊武器掉在地上', async () => {
      assert(CFG.WEAPON_PICK_RADIUS === 18, '設定值不符規格');
      await fresh(); await B.tp(LX - 30, LY, 0);
      const id = await mkItem(A, 'weapon', 'smg', LX + 30, LY); A.clear(); B.clear();
      await A.hold(IN.RIGHT, 380); await sleep(300);
      let st = await A.state();
      assert(Math.abs(st.x - (LX + 30)) < 12, '甲沒有走到武器上：' + st.x);
      assert(got(A, id).length === 0 && has(A, id) && eq(st.slots, [WI.pistol, WI.fists]), '站在武器上不該自動撿');
      const before = new Set(A.items.map((it) => it[0]));
      A.socket.emit('u'); await A.waitFor(() => got(A, id).length === 1, 600, '按使用鍵撿起衝鋒槍'); await sleep(130);
      st = await A.state();
      assert(eq(got(A, id)[0].slice(0, 5), ['got', A.id, KIND.weapon, WI.smg, id]) && got(B, id).length === 1, '事件內容不對或旁人沒收到');
      assert(eq(st.slots, [WI.smg, WI.fists]) && st.w === WI.smg && A.me.m === 32 && A.me.r === 128, '應該換成 [衝鋒槍, 拳頭] 並拿在手上：' + J([st.slots, st.w, A.me.m, A.me.r]));
      let drop = A.items.filter((it) => !before.has(it[0]));
      assert(drop.length === 1 && drop[0][3] === KIND.weapon && drop[0][4] === WI.pistol && Math.hypot(drop[0][1] - st.x, drop[0][2] - st.y) <= 9, '原本的手槍應該掉在腳邊：' + J(drop));
      assert(has(B, drop[0][0]) && !has(B, id), '其他人看到的地面物品不一致');
      // 打 5 發再把手槍換回來：衝鋒槍連同剩下的彈藥掉在地上
      await sleep(250); await A.hold(IN.FIRE, 330); await sleep(120); const left = A.me.m;
      assert(left < 32 && left >= 25, '衝鋒槍應該打掉幾發：' + left);
      const before2 = new Set(A.items.map((it) => it[0]));
      A.socket.emit('u'); await A.waitFor(() => got(A, drop[0][0]).length === 1, 600, '撿回手槍'); await sleep(130);
      st = await A.state();
      assert(eq(st.slots, [WI.pistol, WI.fists]) && st.w === WI.pistol && A.me.m === 12 && A.me.r === 48, '應該換回 [手槍, 拳頭]：' + J([st.slots, st.w, A.me.m, A.me.r]));
      const drop2 = A.items.filter((it) => !before2.has(it[0]));
      assert(drop2.length === 1 && drop2[0][4] === WI.smg, '衝鋒槍應該掉回地上：' + J(drop2));
      // 乙把那把衝鋒槍撿走：彈匣是剛才剩下的數量
      await A.tp(LX + 150, LY, 0); await B.tp(drop2[0][1], drop2[0][2], 0); await sleep(80);
      B.socket.emit('u'); await B.waitFor(() => got(B, drop2[0][0]).length === 1, 600, '乙撿起衝鋒槍'); await sleep(130);
      assert(B.me.m === left && B.me.r === 128, '撿到的衝鋒槍彈匣應該是剩下的 ' + left + ' 發：' + J([B.me.m, B.me.r]));
      // 近戰武器換掉副武器那一格；拳頭不會掉在地上
      const idK = await mkItem(A, 'weapon', 'katana', LX + 160, LY); const n0 = A.items.length;
      A.socket.emit('u'); await A.waitFor(() => got(A, idK).length === 1, 600, '撿起武士刀'); await sleep(130);
      st = await A.state();
      assert(eq(st.slots, [WI.pistol, WI.katana]) && st.w === WI.pistol, '武士刀應該換掉拳頭那一格，手上還是手槍：' + J([st.slots, st.w]));
      assert(A.items.length === n0 - 1, '拳頭不該變成地上的物品');
      return `按使用鍵才撿：[手槍, 拳頭] → [衝鋒槍, 拳頭]，手槍掉在腳邊；衝鋒槍剩 ${left} 發被乙撿走；武士刀換掉拳頭`;
    });

    await test('太遠撿不到：按使用鍵的距離是 18 px、自動撿是 13 px，由伺服器判定', async () => {
      await fresh();
      const idW = await mkItem(A, 'weapon', 'rifle', LX + 80, LY, 8); A.clear();
      for (let i = 0; i < 3; i++) A.socket.emit('u');
      await sleep(250);
      assert(got(A, idW).length === 0 && has(A, idW) && eq((await A.state()).slots, [WI.pistol, WI.fists]), '80 px 外按使用鍵居然撿到了');
      await A.tp(LX + 80 - 19.5, LY, 0); A.socket.emit('u'); await sleep(250);
      assert(got(A, idW).length === 0 && has(A, idW), '19.5 px 外不該撿得到');
      await A.tp(LX + 80 - 17.5, LY, 0); A.socket.emit('u');
      await A.waitFor(() => got(A, idW).length === 1, 600, '17.5 px 內撿起步槍');
      const idM = await mkItem(A, 'med', null, LX + 200, LY, 8);
      await A.dbg({ cmd: 'hp', hp: 50 }); await A.tp(LX + 200 - 14.5, LY, 0); A.socket.emit('u'); await sleep(250);
      assert(got(A, idM).length === 0 && (await A.state()).hp === 50, '14.5 px 外不該撿到急救包（按使用鍵也一樣）');
      await A.tp(LX + 200 - 12.5, LY, 0); await A.waitFor(() => got(A, idM).length === 1, 600, '12.5 px 內自動撿起');
      return '武器 80 px、19.5 px 撿不到，17.5 px 撿得到；急救包 14.5 px 撿不到，12.5 px 撿得到';
    });

    await test('死亡掉落：撿來的武器（連同剩餘彈藥）和一個彈藥包；重生後回到自己的配置', async () => {
      await fresh();
      const idS = await mkItem(A, 'weapon', 'smg', LX + 10, LY); A.socket.emit('u'); await A.waitFor(() => got(A, idS).length === 1, 600, '撿衝鋒槍');
      await A.tp(LX + 120, LY, 0);                    // 前面的測試在別的位置留了掉落的武器，這裡避開
      const idK = await mkItem(A, 'weapon', 'katana', LX + 126, LY); A.socket.emit('u'); await A.waitFor(() => got(A, idK).length === 1, 600, '撿武士刀');
      await sleep(350); await A.hold(IN.FIRE, 330); await sleep(150); const left = A.me.m;
      assert(eq((await A.state()).slots, [WI.smg, WI.katana]) && left < 32, '事前準備不對');
      // 丙把甲打倒（不用 ready：甲要保留撿來的武器）
      await A.tp(LX + 215, LY, Math.PI); await C.ready(); await C.tp(LX + 187, LY, 0);
      await A.dbg({ cmd: 'hp', hp: 1 }); await sleep(100);
      const before = new Set(A.items.map((it) => it[0])); C.clear();
      await C.tap(IN.FIRE); await C.waitFor(() => C.ev('die', (e) => e[1] === A.id).length === 1, 1500, '甲被打倒'); await sleep(150);
      const drops = C.items.filter((it) => !before.has(it[0]));
      const kinds = drops.map((it) => it[3] + ':' + it[4]).sort().join();
      assert(kinds === [KIND.weapon + ':' + WI.katana, KIND.weapon + ':' + WI.smg, KIND.ammo + ':0'].sort().join(), '應該掉 衝鋒槍、武士刀、彈藥包 各一：' + J(drops));
      assert(drops.every((it) => Math.hypot(it[1] - (LX + 215), it[2] - LY) <= 12), '掉落物應該在倒下的位置旁邊：' + J(drops));
      await A.waitFor(() => A.flags() & FL.ALIVE, 4000, '甲重生'); await sleep(80);
      const st = await A.state();
      assert(eq(st.slots, [WI.pistol, WI.fists]) && st.w === WI.pistol, '重生後應該回到自己的配置 [手槍, 拳頭]：' + J(st.slots));
      // 掉在地上的衝鋒槍還留著剛才的彈藥
      const smg = drops.find((it) => it[4] === WI.smg);
      await C.tp(smg[1], smg[2], 0); await sleep(80); C.clear(); C.socket.emit('u');
      await C.waitFor(() => got(C, smg[0]).length === 1, 600, '丙撿起掉落的衝鋒槍'); await sleep(130);
      assert(C.me.m === left, '掉落的衝鋒槍彈匣應該是 ' + left + ' 發，實際 ' + C.me.m);
      return `甲倒下後掉出衝鋒槍（剩 ${left} 發）、武士刀、彈藥包；重生後是 [手槍, 拳頭]`;
    });

    await test('兩個人同時搶同一個物品：只有一個人拿到（走過去搶 10 次＋同時按使用鍵搶武器 4 次）', async () => {
      await fresh();
      const P = { x: LX + 110, y: LY }; const win = { A: 0, B: 0 };
      for (let i = 0; i < 10; i++) {
        const walk = i % 2 === 1;
        for (const b of [A, B]) { await b.ready(); await b.dbg({ cmd: 'hp', hp: 50 }); }
        await A.tp(P.x - (walk ? 24 : 0), P.y, 0); await B.tp(P.x + (walk ? 24 : 0), P.y, Math.PI); await sleep(80);
        A.clear(); B.clear();
        await C.dbg({ cmd: 'item', kind: 'med', x: P.x, y: P.y, life: 5 });
        if (walk) { A.bits = IN.RIGHT; B.bits = IN.LEFT; }
        await A.waitFor(() => A.ev('got', (e) => e[2] === KIND.med).length >= 1, 1500, '第 ' + (i + 1) + ' 次：有人撿到');
        A.bits = 0; B.bits = 0; await sleep(160);
        const ga = A.ev('got', (e) => e[2] === KIND.med), gb = B.ev('got', (e) => e[2] === KIND.med);
        assert(ga.length === 1 && gb.length === 1 && ga[0][4] === gb[0][4], '第 ' + (i + 1) + ' 次：拾取事件應該剛好一筆：' + J([ga, gb]));
        const sa = await A.state(), sb = await B.state();
        assert(sa.hp + sb.hp === 140 && (sa.hp === 90 || sb.hp === 90), '第 ' + (i + 1) + ' 次：應該只有一個人回血：' + J([sa.hp, sb.hp]));
        assert((ga[0][1] === A.id) === (sa.hp === 90) && !has(A, ga[0][4]), '第 ' + (i + 1) + ' 次：事件和實際效果對不起來');
        win[sa.hp === 90 ? 'A' : 'B']++;
      }
      const winU = { A: 0, B: 0 };
      for (let i = 0; i < 4; i++) {
        for (let k = 0; k < 2; k++) { const b = [A, B][k]; await b.ready(); await b.dbg({ cmd: 'loadout', loadout: LOS[k] }); await b.ready(); }
        const Q = { x: LX + [98, 136, 174, 256][i], y: LY };   // 避開前面留在地上的武器
        await A.tp(Q.x - 8, Q.y, 0); await B.tp(Q.x + 8, Q.y, Math.PI);
        const id = await mkItem(A, 'weapon', 'revolver', Q.x, Q.y, 8); await sleep(60); A.clear(); B.clear();
        if (i % 2) { B.socket.emit('u'); A.socket.emit('u'); } else { A.socket.emit('u'); B.socket.emit('u'); }
        await A.waitFor(() => got(A, id).length >= 1, 800, '有人撿到左輪'); await sleep(160);
        const sa = await A.state(), sb = await B.state();
        const ha = sa.slots[0] === WI.revolver, hb = sb.slots[0] === WI.revolver;
        assert(got(A, id).length === 1 && got(B, id).length === 1 && ha !== hb, '左輪應該只有一個人拿到：' + J([sa.slots, sb.slots, got(A, id)]));
        assert((got(A, id)[0][1] === A.id) === ha, '事件和實際效果對不起來');
        winU[ha ? 'A' : 'B']++;
      }
      return `急救包 10 次：甲 ${win.A} 次、乙 ${win.B} 次；左輪 4 次：甲 ${winU.A} 次、乙 ${winU.B} 次；每次都只有一筆拾取`;
    });

    await test('物品會照設定的時間消失與重生：掉落物 25 秒後消失、固定點的彈藥 15 秒後重生（各驗證一個）', async () => {
      assert(CFG.DROP_LIFETIME === 25, '設定值不符規格');
      assert(tr && ptAmmo && packB, '前面的測試沒有留下可以觀察的物品');
      const hp = tr.hist[ptAmmo.id], hd = tr.hist[packB];
      assert(hp && hp[0].to && hd && hd.length === 1, '沒有觀察到彈藥點被撿走或彈藥包出現');
      await C.waitFor(() => hp.length === 2, Math.max(500, hp[0].to + 16000 - Date.now()), '固定點的彈藥重生');
      const respawn = (hp[1].from - hp[0].to) / 1000;
      near(respawn, IT.ammo.respawn, 0.4, '彈藥點重生時間（秒）');
      await C.waitFor(() => hd[0].to > 0, Math.max(500, hd[0].from + 26000 - Date.now()), '彈藥包消失');
      const life = (hd[0].to - hd[0].from) / 1000;
      near(life, CFG.DROP_LIFETIME, 0.4, '掉落物存在時間（秒）');
      assert(C.ev('got', (e) => e[4] === packB).length === 0, '彈藥包是被撿走的，不是自己消失的');
      return `彈藥點被撿走後 ${respawn.toFixed(2)} 秒重生；死亡掉落的彈藥包 ${life.toFixed(2)} 秒後消失`;
    });
  });

  // ================================================================== 四、遊戲模式
  await section(4, '四、遊戲模式（規格 11）', async () => {
    const srv = await main(), port = srv.port;
    const laneOf = (id) => { const l = H.finder(MAPS.byId[id]).lane(330, true); return { x: l.x + 60, y: l.y }; };
    const freeOn = (id, x, y) => !MAPS.byId[id].circleBlocked(x, y, R_P - 0.02);
    const evs = (bot, type, m) => bot.events.slice(m || 0).filter((e) => e[0] === type);
    const waitEv = async (bot, type, ms, what, m) => { await bot.waitFor(() => evs(bot, type, m).length > 0, ms, what); return evs(bot, type, m)[0]; };
    const rosterRow = (bot, id) => bot.roster.find((r) => r[0] === id);
    const FULL = { p: 'rifle', s: 'katana', k: ['barrage', 'pound', 'rush'], t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: 'default' };
    async function joinAll(list, opts) {
      let room = null;
      for (const b of list) { const r = await b.join(Object.assign({ loadout: lo() }, opts, b.lo ? { loadout: b.lo } : {})); assert(r.ok, b.name + ' 加入失敗：' + r.error); room = room || r.room; assert(r.room === room && r.mode === opts.mode, '沒有進到同一個 ' + opts.mode + ' 房間'); b.join0 = r; }
      return room;
    }
    const leaveAll = async (list) => { for (const b of list) b.leave(); await sleep(150); };

    await test('自由混戰：一個人不開賽，第二個人加入才開始；先到擊殺上限的人獲勝，結算後換下一張地圖重新開始', async () => {
      assert(MODES.list.ffa.timeLimit === 600 && MODES.list.ffa.scoreLimit === 30 && MODES.list.ffa.damageMult === 1, '設定值不符規格');
      const [A, B, C, D] = ['混戰甲', '混戰乙', '混戰丙', '混戰丁'].map((n) => mk(n, port)), all = [A, B, C, D];
      try {
        const ra = await A.join({ mode: 'ffa', loadout: lo() }); assert(ra.ok && ra.mode === 'ffa' && ra.map === MAPS.order[0] && ra.legacy === false, '加入資訊不對：' + J(ra));
        await sleep(450);
        assert(A.match[0] === 0 && evs(A, 'start').length === 0, '只有一個人不該開賽：' + J(A.match));
        const rb = await B.join({ mode: 'ffa', loadout: lo() }); assert(rb.room === ra.room, '第二個人沒有進同一房');
        const st = await waitEv(A, 'start', 600, '第二個人加入後開賽');
        await sleep(100);
        assert(st[1] === 1 && A.match[0] === 1 && A.match[2] === 1, '應該是第 1 場進行中：' + J([st, A.match]));
        near(A.match[1], 600, 2, '剩餘時間（秒）');
        await joinAll([C, D], { mode: 'ffa' });
        await A.dbg({ cmd: 'match', score: 2, inter: 1.5 });
        const P = laneOf(ra.map);
        await kill(A, B, P);
        await sleep(120);
        assert(A.match[0] === 1 && rosterRow(D, A.id)[2] === 1, '1 次擊殺還沒到上限，比賽應該繼續：' + J([A.match, rosterRow(D, A.id)]));
        await D.ready(); await D.tp(P.x + 120, P.y, Math.PI);
        for (const b of all) b.clear();
        await kill(A, C, P);
        const end = await waitEv(D, 'end', 600, '結算事件');
        await sleep(150);
        assert(end[1] === A.id && end[2] === 'score' && end[4] === 1.5, '應該是甲以擊殺上限獲勝：' + J(end));
        assert(eq(end[3].map((r) => [r[0], r[2], r[3]]), [[A.id, 2, 0], [D.id, 0, 0], [B.id, 0, 1], [C.id, 0, 1]]), '結算排名不對：' + J(end[3]));
        for (const b of all) assert(evs(b, 'end').length === 1 && b.match[0] === 2, b.name + ' 沒有收到結算或狀態不是結算中');
        // 結算中：不能開槍、不能移動、不會受傷
        await D.tp(P.x + 28, P.y, Math.PI); await sleep(80);
        const m = A.events.length, r0 = A.row(A.id).slice(1, 3);
        await A.hold(IN.FIRE, 350); await A.hold(IN.RIGHT | IN.SPRINT, 300); await sleep(120);
        const sd = await D.state(), r1 = A.row(A.id).slice(1, 3);
        assert(ownEv(A, 'shot', m).length === 0 && hitsOn(A, D.id, m).length === 0 && sd.hp === 100, '結算中還能開槍或造成傷害');
        assert(eq(r0, r1), '結算中還能移動：' + J([r0, r1]));
        assert(A.match[1] > 0 && A.match[1] <= 1.5, '結算倒數不對：' + J(A.match));
        // 下一場：換地圖、分數歸零、所有人在新地圖的空地重生
        const mp = await waitEv(B, 'map', 2500, '換地圖'); const st2 = await waitEv(B, 'start', 600, '下一場開始');
        await sleep(200);
        assert(mp[1] === MAPS.order[1] && st2[1] === 2 && B.match[0] === 1 && B.match[2] === 2, '應該換到第二張地圖並開始第 2 場：' + J([mp, st2, B.match]));
        assert(B.roster.length === 4 && B.roster.every((r) => r[2] === 0 && r[3] === 0), '分數沒有歸零：' + J(B.roster));
        const rows = all.map((b) => B.row(b.id));
        assert(rows.every((r) => r && (r[6] & FL.ALIVE) && freeOn(mp[1], r[1], r[2])), '有人沒有在新地圖的空地重生：' + J(rows));
        assert(eq(B.items.map((it) => [it[1], it[2]]), MAPS.byId[mp[1]].items.map((d) => [d.x, d.y])), '物品沒有換成新地圖的刷新點');
        near(B.match[1], 600, 2, '新一場的剩餘時間');
        return `1 人：等待中；2 人：開賽（剩 600 秒）；甲 2 殺達到上限獲勝，結算 1.5 秒內不能開槍、移動、受傷；之後換到 ${mp[1]} 開始第 2 場，分數歸零`;
      } finally { await leaveAll(all); }
    });

    await test('限時死鬥：時間到才結束（沒有擊殺上限）；同分比死亡數少，再同分比誰先達到；沒有人擊殺就沒有贏家', async () => {
      assert(MODES.list.timed.timeLimit === 300 && MODES.list.timed.scoreLimit === 0, '設定值不符規格');
      const [A, B, C, D] = ['限時甲', '限時乙', '限時丙', '限時丁'].map((n) => mk(n, port)), all = [A, B, C, D];
      try {
        await joinAll(all, { mode: 'timed' });
        await waitEv(A, 'start', 600, '開賽'); await sleep(100);
        near(A.match[1], 300, 2, '剩餘時間（秒）');
        await A.dbg({ cmd: 'match', inter: 1.2 });
        const next = async (round) => {
          const m = A.events.length;
          await A.dbg({ cmd: 'match', time: 300 });               // 下一場先給足夠的時間
          const mp = await waitEv(A, 'map', 2500, '換地圖', m); await waitEv(A, 'start', 600, '第 ' + round + ' 場開始', m);
          await sleep(80); for (const b of all) b.clear();
          return laneOf(mp[1]);
        };
        // 第 1 場：乙先拿 1 殺，甲再把乙打倒 → 甲、乙都是 1 殺，甲 0 死、乙 1 死 → 甲贏（雖然乙比較早拿到擊殺）
        let P = laneOf(A.join0.map);
        await kill(B, D, { x: P.x + 100, y: P.y }); await kill(A, B, P);
        await sleep(100); assert(A.match[0] === 1, '有擊殺也不該提早結束');
        await A.dbg({ cmd: 'match', time: 0.4 });
        let end = await waitEv(C, 'end', 1500, '時間到結算');
        assert(end[2] === 'time' && end[1] === A.id, '同分時應該是死亡數少的甲獲勝：' + J(end));
        assert(eq(end[3].map((r) => [r[0], r[2], r[3]]), [[A.id, 1, 0], [B.id, 1, 1], [C.id, 0, 0], [D.id, 0, 1]]), '排名不對：' + J(end[3]));
        // 第 2 場：丙先拿 1 殺，甲後拿 1 殺，兩人都沒死 → 先達到的丙贏（編號比較小的是甲）
        P = await next(2);
        await kill(C, D, { x: P.x + 100, y: P.y }); await kill(A, B, P); await sleep(100);
        await A.dbg({ cmd: 'match', time: 0.4 });
        end = await waitEv(C, 'end', 1500, '第 2 場結算');
        assert(end[2] === 'time' && end[1] === C.id && eq(end[3].slice(0, 2).map((r) => [r[0], r[2], r[3]]), [[C.id, 1, 0], [A.id, 1, 0]]), '擊殺、死亡都相同時應該是先達到的丙獲勝：' + J(end));
        // 第 3 場：甲的擊殺數遠超過其他模式的上限也不會結束
        P = await next(3);
        await A.dbg({ cmd: 'kills', n: 40 }); await kill(A, B, P); await sleep(350);
        assert(A.match[0] === 1 && rosterRow(C, A.id)[2] === 41 && evs(C, 'end').length === 0, '限時死鬥不該因為擊殺數結束：' + J([A.match, rosterRow(C, A.id)]));
        await A.dbg({ cmd: 'match', time: 0.3 });
        end = await waitEv(C, 'end', 1500, '第 3 場結算'); assert(end[1] === A.id && end[2] === 'time', '第 3 場應該是甲獲勝');
        // 第 4 場：沒有人擊殺
        await next(4);
        await A.dbg({ cmd: 'match', time: 0.3 });
        end = await waitEv(C, 'end', 1500, '第 4 場結算');
        assert(end[1] === 0 && end[2] === 'time' && end[3].every((r) => r[2] === 0 && r[3] === 0), '沒有人擊殺時不該有贏家：' + J(end));
        return '剩 300 秒開賽；1 殺 0 死 勝 1 殺 1 死；同為 1 殺 0 死時先達到的人勝；41 殺也不會提早結束；沒有擊殺 → 沒有贏家';
      } finally { await leaveAll(all); }
    });

    await test('武器輪替：每次擊殺換下一把，照順序用完 12 把武器的人獲勝；不能用技能、投擲物，地上只有急救包和彈藥', async () => {
      const SEQ = MODES.list.rotation.sequence;
      assert(eq(SEQ, ['pistol', 'smg', 'shotgun', 'rifle', 'revolver', 'lmg', 'sniper', 'katana', 'fireaxe', 'bat', 'dagger', 'fists']), '武器順序不符規格');
      const A = mk('輪替甲', port); A.lo = FULL;
      const V = [1, 2, 3, 4, 5, 6].map((i) => mk('輪替靶' + i, port)), all = [A].concat(V);
      try {
        await joinAll(all, { mode: 'rotation' });
        await waitEv(A, 'start', 600, '開賽');
        await A.dbg({ cmd: 'match', inter: 1.2 });
        const mapId = A.join0.map, P = laneOf(mapId), MAP = MAPS.byId[mapId];
        // 自己的配置在這個模式不生效
        assert(eq(A.join0.slots, [WI.pistol]) && eq(A.join0.skills, [null, null, null]), '開場應該只有手槍、沒有技能：' + J([A.join0.slots, A.join0.skills]));
        await A.ready(); await A.tp(P.x, P.y, 0); await V[0].ready(); await V[0].tp(P.x + 40, P.y, Math.PI); await sleep(100); A.clear();
        assert(eq(A.me.th, [0, 0]) && eq(A.me.cds, [-1, -1, -1]), '不該有投擲物和技能：' + J([A.me.th, A.me.cds]));
        for (const bit of [IN.SKILL, IN.SKILL2, IN.SKILL3, IN.THROW]) await A.tap(bit);
        A.socket.emit('w', WI.rifle); await sleep(450);
        const s0 = await A.state();
        assert(A.events.filter((e) => ['sk', 'fs', 'th'].indexOf(e[0]) >= 0).length === 0 && s0.w === WI.pistol && (await V[0].state()).hp === 100, '技能、投擲物或自選武器居然能用');
        const kinds = A.items.map((it) => it[3]);
        assert(kinds.length === MAP.items.filter((d) => d.kind === 'med' || d.kind === 'ammo').length && kinds.every((k) => k === KIND.med || k === KIND.ammo), '地上應該只有急救包和彈藥：' + J(kinds));
        const idW = await mkItem(A, 'weapon', 'lmg', P.x + 6, P.y, 3); A.socket.emit('u'); await sleep(250);
        assert(A.ev('got', (e) => e[4] === idW).length === 0 && eq((await A.state()).slots, [WI.pistol]), '這個模式不該撿得到武器');
        // 每個人的進度各自獨立
        await kill(V[0], V[1], { x: P.x + 120, y: P.y }); await sleep(120);
        assert(eq((await V[0].state()).slots, [WI.smg]) && eq((await A.state()).slots, [WI.pistol]) && rosterRow(A, V[0].id)[5] === 1 && rosterRow(A, A.id)[5] === 0, '進度應該各算各的');
        await V[0].tp(MAP.spawns[0].x, MAP.spawns[0].y, 0);
        // 甲照順序打完 12 把
        const used = []; const t0 = Date.now();
        for (let i = 0; i < SEQ.length; i++) {
          const v = V[(i + 2) % V.length], w = WEAPONS[WI[SEQ[i]]];
          const sa = await A.state(); assert(eq(sa.slots, [w.idx]) && sa.w === w.idx && sa.gg === i, '第 ' + (i + 1) + ' 把應該是 ' + w.name + '：' + J([sa.slots, sa.w, sa.gg]));
          if (w.type === 'gun') assert(A.me.m === w.mag, w.name + ' 應該是滿彈匣：' + A.me.m);
          const m = A.events.length;
          let die; try { die = await kill(A, v, P, w.type === 'gun' ? 28 : 14); } catch (e) { throw new Error(e.message + '　第 ' + (i + 1) + ' 把 ' + w.name + '：' + J([await A.state(), await v.state(), A.events.slice(m)])); }
          assert(die[2] === A.id && die[3] === w.idx, '第 ' + (i + 1) + ' 次擊殺應該是用 ' + w.name + '：' + J(die));
          await A.waitFor(() => evs(A, 'gg', m).some((e) => e[1] === A.id && e[2] === i + 1), 500, '進度事件 ' + (i + 1));
          used.push(w.name);
        }
        const end = await waitEv(V[5], 'end', 600, '結算');
        assert(end[1] === A.id && end[2] === 'sequence', '應該是甲用完整個序列獲勝：' + J(end.slice(0, 3)));
        assert(eq(end[3].slice(0, 2).map((r) => [r[0], r[2], r[4]]), [[A.id, 12, 12], [V[0].id, 1, 1]]) && end[3].slice(2).every((r) => r[4] === 0), '結算表的進度不對：' + J(end[3]));
        const secs = ((Date.now() - t0) / 1000).toFixed(1);
        const m2 = A.events.length; await waitEv(A, 'start', 2500, '下一場開始', m2 - 0); await sleep(150);
        const s2 = await A.state(); assert(eq(s2.slots, [WI.pistol]) && s2.gg === 0 && s2.kills === 0, '下一場應該從手槍重新開始：' + J([s2.slots, s2.gg, s2.kills]));
        return `${used.join(' → ')}（12 次真實擊殺，${secs} 秒）→ 甲獲勝；下一場從手槍重來`;
      } finally { await leaveAll(all); }
    });

    await test('近戰競技：沒有槍和投擲物，只有近戰武器與拳頭技能；先到擊殺上限獲勝；指定地圖的房間不會換地圖', async () => {
      assert(MODES.list.melee.scoreLimit === 25 && MODES.list.melee.guns === false && MODES.list.melee.throwables === false, '設定值不符規格');
      const A = mk('近戰甲', port), B = mk('近戰乙', port), C = mk('近戰丙', port), all = [A, B, C]; A.lo = FULL;
      try {
        await joinAll(all, { mode: 'melee', map: 'base' });
        await waitEv(A, 'start', 600, '開賽'); await sleep(100);
        assert(A.join0.map === 'base', '應該在指定的地圖'); near(A.match[1], 300, 2, '剩餘時間（秒）');
        await A.dbg({ cmd: 'match', score: 2, inter: 1.2 });
        const MAP = MAPS.byId.base, P = laneOf('base');
        assert(eq(A.join0.slots, [WI.katana, WI.fists]) && eq(B.join0.slots, [WI.fists]), '武器欄應該是 [武士刀, 拳頭] 和 [拳頭]：' + J([A.join0.slots, B.join0.slots]));
        for (const it of A.items) {
          assert([KIND.weapon, KIND.med, KIND.armor].indexOf(it[3]) >= 0, '近戰競技不該出現彈藥或投擲物：' + J(it));
          if (it[3] === KIND.weapon) assert(WEAPONS[it[4]].type === 'melee', '地上不該有槍：' + J(it));
        }
        const nW = A.items.filter((it) => it[3] === KIND.weapon).length;
        await A.ready(); await B.ready(); await A.tp(P.x, P.y, 0); await B.tp(P.x + 14, P.y, Math.PI); await sleep(100); A.clear();
        assert(eq(A.me.th, [0, 0]), '不該有投擲物');
        A.socket.emit('w', WI.rifle); await sleep(420); await A.tap(IN.THROW);
        assert((await A.state()).w === WI.katana, '不該能換成步槍');
        await A.tap(IN.FIRE); await sleep(350);
        const h = hitsOn(A, B.id);
        assert(ownEv(A, 'shot').length === 0 && ownEv(A, 'sw').length === 1 && A.ev('th').length === 0 && h.length === 1 && h[0][3] === WEAPONS[WI.katana].damage && h[0][7] === WI.katana, '攻擊鍵應該是揮刀 35：' + J([ownEv(A, 'shot').length, ownEv(A, 'sw').length, h]));
        // 地上的槍撿不起來，近戰武器可以
        await A.ready(); await B.tp(P.x + 200, P.y, Math.PI);
        const idG = await mkItem(A, 'weapon', 'smg', P.x + 5, P.y, 1); A.socket.emit('u'); await sleep(250);
        assert(A.ev('got', (e) => e[4] === idG).length === 0 && eq((await A.state()).slots, [WI.katana, WI.fists]), '近戰競技不該撿得到槍');
        await A.waitFor(() => !A.items.some((it) => it[0] === idG), 1500, '測試用的槍消失');   // 等那把槍消失，下面才撿得到球棒
        const idB = await mkItem(A, 'weapon', 'bat', P.x - 5, P.y, 6); A.socket.emit('u');
        await A.waitFor(() => A.ev('got', (e) => e[4] === idB).length === 1, 600, '撿起球棒'); await sleep(100);
        assert(eq((await A.state()).slots, [WI.bat, WI.fists]), '球棒應該換掉武士刀：' + J((await A.state()).slots));
        // 拳頭技能（超速）可以用，但要把拳頭拿在手上（V0.3：技能跟著武器走）：拿球棒按了沒反應
        await A.ready(); await B.ready(); await A.tp(P.x, P.y, 0); await B.tp(P.x + 60, P.y, Math.PI); await sleep(100); A.clear();
        await A.tap(IN.SKILL3); await sleep(400);
        assert(ownEv(A, 'fs').length === 0 && hitsOn(A, B.id).length === 0, '球棒沒有技能，按了卻有反應');
        await A.weapon(WI.fists); A.clear();
        await A.tap(IN.SKILL3); await sleep(500);
        const hr = hitsOn(A, B.id);
        assert(hr.length === 1 && hr[0][3] === 60 && hr[0][7] === SKILLS.rush.w, '超速應該造成 60：' + J(hr));
        // 兩次擊殺達到上限；倒下的人不掉彈藥包
        const n0 = A.items.length;
        await kill(A, B, P, 14); await sleep(150);
        assert(A.items.filter((it) => it[3] === KIND.ammo).length === 0, '近戰競技不該掉彈藥包');
        for (const b of all) b.clear();
        await kill(A, C, P, 14);
        const end = await waitEv(C, 'end', 600, '結算');
        assert(end[1] === A.id && end[2] === 'score' && end[3][0][2] === 2, '應該是甲達到擊殺上限獲勝：' + J(end));
        const mp = await waitEv(C, 'map', 2500, '下一場'); await waitEv(C, 'start', 600, '下一場開始'); await sleep(120);
        assert(mp[1] === 'base' && C.match[2] === 2 && all.every((b) => freeOn('base', C.row(b.id)[1], C.row(b.id)[2])), '指定地圖的房間應該留在同一張地圖：' + J(mp));
        return `武器欄 [武士刀, 拳頭]／[拳頭]，地上 ${nW} 把武器全是近戰；步槍切不過去、槍撿不起來、沒有投擲物；武士刀 35、超速 60；2 殺結算後仍在 base`;
      } finally { await leaveAll(all); }
    });

    await test('高傷害模式：所有傷害 2 倍，而且只影響這個模式的房間（同一台伺服器上的自由混戰房仍是原本的傷害）', async () => {
      assert(MODES.list.highdmg.damageMult === 2 && MODES.list.highdmg.timeLimit === 240 && MODES.list.highdmg.scoreLimit === 30, '設定值不符規格');
      const A = mk('高傷甲', port), B = mk('高傷乙', port), X = mk('對照甲', port), Y = mk('對照乙', port), all = [A, B, X, Y];
      try {
        const room = await joinAll([A, B], { mode: 'highdmg', map: 'ruins' });
        const room2 = await joinAll([X, Y], { mode: 'ffa', map: 'city' });
        assert(room !== room2, '兩個模式應該是不同房間');
        await waitEv(A, 'start', 600, '開賽'); await sleep(100); near(A.match[1], 240, 2, '剩餘時間（秒）');
        await A.dbg({ cmd: 'match', inter: 1.2 }); await X.dbg({ cmd: 'match', limits: false });
        const P = laneOf('ruins'), Q = laneOf('city');
        for (const [a, v, p] of [[A, B, P], [X, Y, Q]]) { await a.ready(); await v.ready(); await a.tp(p.x, p.y, 0); await v.tp(p.x + 28, p.y, Math.PI); }
        await sleep(100); A.clear(); X.clear();
        // 兩個房間同時開槍
        pressNow([[A, IN.FIRE], [X, IN.FIRE]]); await sleep(450);
        pressNow([[A, IN.FIRE], [X, IN.FIRE]]); await sleep(450);
        const ha = hitsOn(A, B.id), hx = hitsOn(X, Y.id);
        assert(eq(ha.map((e) => [e[3], e[9]]), [[40, 60], [40, 20]]), '高傷害房的手槍應該是 40、40：' + J(ha.map((e) => [e[3], e[9]])));
        assert(eq(hx.map((e) => [e[3], e[9]]), [[20, 80], [20, 60]]), '自由混戰房的手槍應該還是 20、20：' + J(hx.map((e) => [e[3], e[9]])));
        // 近戰也是 2 倍
        await A.ready(); await B.ready(); await B.tp(P.x + 14, P.y, Math.PI); A.socket.emit('w', WI.fists); await sleep(420); A.clear();
        await A.tap(IN.FIRE); await sleep(300);
        const hf = hitsOn(A, B.id); assert(hf.length === 1 && hf[0][3] === 20, '拳頭應該是 20（V0.3 的 10 × 2）：' + J(hf));
        // 3 槍擊倒（20 × 2 × 3 ≥ 100），時間到結算
        A.socket.emit('w', WI.pistol); await sleep(420); await B.ready(); await B.tp(P.x + 28, P.y, Math.PI); await sleep(80); A.clear();
        for (let i = 0; i < 3; i++) { await A.tap(IN.FIRE); await sleep(330); }
        assert(A.ev('die', (e) => e[1] === B.id && e[2] === A.id).length === 1 && hitsOn(A, B.id).length === 3, '手槍 3 發應該擊倒：' + J(hitsOn(A, B.id).map((e) => [e[3], e[9]])));
        await A.dbg({ cmd: 'match', time: 0.3 });
        const end = await waitEv(B, 'end', 1500, '結算');
        assert(end[1] === A.id && end[2] === 'time' && eq(end[3].map((r) => [r[0], r[2], r[3]]), [[A.id, 1, 0], [B.id, 0, 1]]), '應該是甲獲勝：' + J(end));
        assert(X.match[0] === 1 && evs(X, 'end').length === 0, '隔壁的自由混戰房不該跟著結算');
        return '同時開槍：高傷害房 40、40（拳頭 20，手槍 3 發擊倒），自由混戰房 20、20；時間到由 1 殺的甲獲勝';
      } finally { await leaveAll(all); }
    });
  });

  // ================================================================== 五、地圖
  await section(5, '五、地圖（規格 12）', async () => {
    const srv = await main(), port = srv.port;
    const crowd = [];
    for (let i = 1; i <= 17; i++) crowd.push(mk('地圖' + (i < 10 ? '0' : '') + i, port));
    await Promise.all(crowd.map((b) => b.connect()));
    const rejoin = async (b, opts) => { if (b.id) { const l = await b.call('leave'); assert(l && l.ok, '離開房間失敗'); } const n = b.snapCount; const r = await b.join(opts); b.mark = n; return r; };

    for (const id of MAPS.order) {
      const MAP = MAPS.byId[id];
      await test(`${MAP.name}（${id}）：16 個人同一房，各自在不同的出生點、不卡牆；第 17 個人進另一個房間`, async () => {
        const opts = { mode: 'ffa', map: id, loadout: lo() };
        const rs = [];
        for (const b of crowd) rs.push(await rejoin(b, opts));
        assert(rs.every((r) => r.ok && r.map === id && r.mode === 'ffa'), '有人加入失敗：' + J(rs.filter((r) => !r.ok || r.map !== id)));
        const room = rs[0].room;
        assert(rs.slice(0, 16).every((r) => r.room === room && r.max === 16), '前 16 個人應該在同一房');
        assert(rs[16].room !== room, '第 17 個人應該進另一個房間：' + J([room, rs[16].room]));
        assert(eq(rs.slice(0, 16).map((r) => r.id).sort((a, b) => a - b), Array.from({ length: 16 }, (_, i) => i + 1)), '房內編號應該是 1–16 各一個');
        for (const b of crowd) await b.waitFor(() => b.snapCount >= b.mark + 3 && b.row(b.id), 1500, b.name + ' 收到新房間的快照');
        const pos = crowd.slice(0, 16).map((b) => { const r = b.row(b.id); return { x: r[1], y: r[2], f: r[6] }; });
        let minD = 1e9;
        pos.forEach((p, i) => {
          assert(p.f & FL.ALIVE, '有人沒有重生');
          assert(MAP.spawns.some((s) => Math.abs(s.x - p.x) < 0.01 && Math.abs(s.y - p.y) < 0.01), '有人不在出生點上：' + J(p));
          assert(!MAP.circleBlocked(p.x, p.y, R_P - 0.02) && p.x > R_P && p.y > R_P && p.x < MAP.PW - R_P && p.y < MAP.PH - R_P, '有人卡在障礙物裡：' + J(p));
          for (let j = 0; j < i; j++) minD = Math.min(minD, Math.hypot(p.x - pos[j].x, p.y - pos[j].y));
        });
        assert(minD >= 40, '有兩個人的出生點太近：' + minD.toFixed(1));
        const o = crowd[15];
        assert(o.roster.length === 16 && o.snap.p.length === 16 && o.match[0] === 1, '第 16 個人應該看到 16 個人、比賽進行中：' + J([o.roster.length, o.snap.p.length, o.match]));
        // 地面物品 = 這張地圖的刷新點（出生點剛好在護甲片旁邊的人會直接撿走，那一個要扣掉）
        const taken = MAP.items.map((d, i) => ({ d, id: i + 1 })).filter((e) => e.d.kind === 'armor' && pos.some((p) => Math.hypot(p.x - e.d.x, p.y - e.d.y) <= CFG.PICKUP_RADIUS)).map((e) => e.id);
        const expect = MAP.items.map((d, i) => [i + 1, d.x, d.y, KIND[d.kind]]).filter((e) => taken.indexOf(e[0]) < 0);
        assert(eq(o.items.map((it) => it.slice(0, 4)).sort((a, b) => a[0] - b[0]), expect), '地面物品和地圖的刷新點對不起來：' + J([o.items.length, expect.length, taken]));
        const st = await H.getJson(port, '/api/status');
        const r16 = st.rooms.find((r) => r.id === room), r1 = st.rooms.find((r) => r.id === rs[16].room);
        assert(r16 && r16.players === 16 && r16.max === 16 && r16.map === id && r16.mode === 'ffa' && r1 && r1.players === 1 && r1.map === id, '/api/status 的房間資訊不對：' + J(st.rooms));
        return `${MAP.PW}×${MAP.PH}，${MAP.spawns.length} 個出生點，16 人最近相距 ${minD.toFixed(0)} px；物品 ${o.items.length}/${MAP.items.length}${taken.length ? '（出生點旁的護甲片被直接撿走 ' + taken.length + ' 個）' : ''}；第 17 人在 ${rs[16].room}`;
      });
    }
    for (const b of crowd) b.leave();

    await test('地圖資料檢查工具 tools/check-map.js：5 張地圖都沒有問題', async () => {
      assert(eq(MAPS.order, ['ruins', 'city', 'warehouse', 'base', 'underground']), '地圖清單不符規格：' + J(MAPS.order));
      const r = spawnSync(process.execPath, ['tools/check-map.js'], { cwd: H.ROOT, encoding: 'utf8', timeout: 20000 });
      const lines = r.stdout.split('\n').filter((l) => /problems \d+/.test(l));
      assert(r.status === 0, '結束代碼應該是 0，實際 ' + r.status + '：' + r.stderr);
      assert(lines.length === 5 && lines.every((l) => / problems 0$/.test(l.trim())), '應該有 5 行 problems 0：\n' + r.stdout);
      assert(MAPS.order.every((id, i) => lines[i].indexOf(id + ' ') === 0), '輸出的地圖順序不對');
      assert(r.stderr === '', '不該有錯誤輸出：' + r.stderr);
      return '結束代碼 0；' + lines.map((l) => l.split(' ')[0] + ' problems 0').join('、');
    });

    await test('房間數到上限（MAX_ROOMS）時，新玩家會被拒絕而不是塞進滿的房間；有人離開後就能加入', async () => {
      const small = await startServer('小伺服器', { MAX_PLAYERS_PER_ROOM: '2', MAX_ROOMS: '1' });
      try {
        const A = mk('滿房甲', small.port), B = mk('滿房乙', small.port), C = mk('滿房丙', small.port);
        const ra = await A.join({ mode: 'ffa' }), rb = await B.join({ mode: 'ffa' });
        assert(ra.ok && rb.ok && ra.room === rb.room && ra.max === 2, '前兩個人應該進同一房：' + J([ra, rb]));
        const rc = await C.join({ mode: 'ffa' });
        assert(rc.ok === false && /滿/.test(rc.error), '第三個人應該被拒絕：' + J(rc));
        const rc2 = await C.join({ mode: 'timed' });
        assert(rc2.ok === false && /滿/.test(rc2.error), '換模式也不該超過房間數上限：' + J(rc2));
        await sleep(200);
        const st = await H.getJson(small.port, '/api/status');
        assert(st.players === 2 && st.rooms.length === 1 && st.rooms[0].players === 2 && st.maxRooms === 1 && st.maxPlayersPerRoom === 2, '狀態不對：' + J(st));
        B.leave(); await sleep(200);
        const rc3 = await C.join({ mode: 'ffa' });
        assert(rc3.ok && rc3.room === ra.room, '有人離開後應該可以加入：' + J(rc3));
        A.leave(); C.leave();
        return `每房 2 人、最多 1 房：第 3 人被拒絕（「${rc.error}」），有人離開後加入成功`;
      } finally { await small.stop(); }
    });
  });

  // ================================================================== 六、玩家資料
  await section(6, '六、玩家資料、統計與排行榜（規格 13、17）', async () => {
    const file = H.dbFile('systems-' + BASE_PORT + '.db');
    const ENV = { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off', PA_DB: file };
    let srv = await startServer('資料庫伺服器', ENV), port = srv.port;
    const DEF = Loadout.normalize(null);
    const P1 = lo();                                                           // 第 1 組：手槍＋拳頭（下面的戰績測試用這一組）
    // V0.2 存下來的舊配置（技能欄有碎顱猛擊和空欄）→ V0.3 自動轉成「為拳頭選的三個技能」
    const P2_OLD = { p: 'sniper', s: 'katana', k: ['skull', 'rush', null], t: 'smoke', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'ammo_rig' } };
    const P2 = Object.assign({}, P2_OLD, { k: ['barrage', 'rush', 'dragon'], c: 'default' });   // V0.4：舊配置沒有角色欄，自動套用預設角色
    let X = mk('資料甲', port), creds = null, saved = null;
    const names = { X: '資料甲', W: '資料乙', Y: '資料丙', Z: '資料丁' };
    let boardRows = null, finalX = null;

    try {
      await test('第一次連線會建立玩家資料（等級 1、一組預設配置），憑證只發一次；新的資料庫沒有任何排行榜資料', async () => {
        const hz = await H.getJson(port, '/healthz');
        assert(hz.db === true && hz.schema === 7, '資料庫應該開啟、結構版本 7：' + J(hz));
        const b0 = await H.getJson(port, '/api/leaderboard');
        assert(b0.ok && b0.db === true && eq(b0.rows, []), '新資料庫的排行榜應該是空的：' + J(b0));
        const r = await X.hello();
        assert(r.ok && r.db === true && r.created === true && /^[a-f0-9]{12}$/.test(r.pid) && /^[a-f0-9]{32}$/.test(r.token), '應該建立新玩家並發下憑證：' + J(r));
        creds = { pid: r.pid, token: r.token };
        const p = r.profile;
        assert(p.pid === r.pid && p.name === names.X && p.level === 1 && p.xp === 0 && p.xpLevel === 0 && p.xpNext === 100 && p.title === '', '初始資料不對：' + J(p));
        assert(p.kills === 0 && p.deaths === 0 && p.kd === 0 && p.bestStreak === 0 && p.playSeconds === 0 && p.matches === 0 && p.wins === 0 && eq(p.weapons, []) && eq(p.modes, []), '初始戰績應該全是 0：' + J(p));
        assert(eq(p.loadouts, [{ slot: 0, name: '預設配置', data: DEF, uses: 0 }]) && p.active === 0 && p.favLoadout === null && eq(p.unlocks, ['rookie']), '應該有一組預設配置：' + J([p.loadouts, p.active, p.unlocks]));
        const r2 = await X.hello(creds);
        assert(r2.ok && r2.created === false && r2.pid === r.pid && r2.token === undefined, '再次登入不該重發憑證：' + J([r2.created, r2.pid, r2.token]));
        const pr = await X.call('profile');
        assert(pr.ok && eq(pr.profile, r2.profile), 'profile 應該回傳同一份資料');
        const bd = await X.call('board', { sort: 'kills' });
        assert(bd.ok && bd.db === true && eq(bd.rows, []) && eq(bd.matches, []), '還沒有人對戰，排行榜和比賽紀錄應該是空的：' + J(bd));
        return `pid ${r.pid.length} 碼、token ${r.token.length} 碼（只在建立時回傳）；等級 1、預設配置 1 組、稱號解鎖 ${J(p.unlocks)}；排行榜 0 列`;
      });

      await test('儲存預設配置：最多 6 組、名稱最多 12 字，內容一律由伺服器整理成合法配置', async () => {
        const list = [
          { name: '突擊', data: { p: 'rifle', s: 'machete', k: ['barrage', 'pound', 'rush'], t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, c: 'default' } },
          { name: '手槍拳頭', data: P1 },
          { name: '一二三四五六七八九十甲乙丙丁戊', data: P2_OLD },
          { name: '<b>壞  名字</b>', data: { p: 'katana', s: 'rifle', k: ['rush', 'rush', 'nuke', 'skull'], t: 'nuke', e: { h: 'heavy_vest', b: 'helmet', x: 'ammo_rig' } } },
          { name: '', data: null },
          { name: 123, data: 'x' },
          { name: '第七組', data: P1 }
        ];
        const r = await X.call('saveLoadouts', { list, active: 2 });
        assert(r.ok && r.profile, '儲存失敗：' + J(r));
        const L = r.profile.loadouts;
        assert(L.length === 6 && eq(L.map((l) => l.slot), [0, 1, 2, 3, 4, 5]), '最多只能存 6 組：' + L.length);
        assert(eq(L.map((l) => l.name), ['突擊', '手槍拳頭', '一二三四五六七八九十甲乙', 'b壞 名字/b', '配置 5', '配置 6']), '名稱整理不對：' + J(L.map((l) => l.name)));
        assert(L.every((l) => Array.from(l.name).length <= 12 && !/[<>&"'`\\]/.test(l.name)), '名稱超過 12 字或有危險字元');
        assert(eq(L[0].data, list[0].data) && eq(L[1].data, P1) && eq(L[2].data, P2), '合法的配置應該原樣存下來，舊配置的技能欄自動轉換：' + J(L.slice(0, 3).map((l) => l.data)));
        assert(eq(L[3].data, { p: 'pistol', s: 'fists', k: ['rush', 'barrage', 'dragon'], t: null, e: { h: null, b: null, x: 'ammo_rig' }, c: 'default' }), '不合法的配置應該被整理：' + J(L[3].data));
        assert(eq(L[4].data, DEF) && eq(L[5].data, DEF), '空的配置應該變成預設值');
        assert(L.every((l) => eq(l.data, Loadout.normalize(l.data))) && r.profile.active === 2, '存下來的每一組都應該是合法配置，選用第 3 組');
        // 格式不對或空的清單：原本存的不會被改掉
        const bad = await X.call('saveLoadouts', { list: 'x' });
        assert(bad.ok === false, '格式不對應該被拒絕：' + J(bad));
        const none = await X.call('saveLoadouts', { list: [] });
        const after = (await X.call('profile')).profile;
        assert(eq(after.loadouts, L) && after.active === 2, '空的清單不該把原本的配置清掉：' + J(none));
        saved = L;
        return `送 7 組 → 存 6 組；名稱 ${J(L.map((l) => l.name))}；非法內容整理成 ${J(L[3].data)}`;
      });

      await test('重新連線後資料還在；憑證不對（或沒有憑證）拿不到別人的資料，只會得到一份全新的', async () => {
        X.leave(); await sleep(150);
        X = mk(names.X, port);
        const r = await X.hello(creds);
        assert(r.ok && r.created === false && r.pid === creds.pid && r.token === undefined, '用原本的憑證應該接回同一位玩家：' + J([r.created, r.pid]));
        assert(eq(r.profile.loadouts, saved) && r.profile.active === 2, '配置沒有保存下來');
        const tries = [
          ['token 錯', { pid: creds.pid, token: '0'.repeat(32) }],
          ['token 格式不對', { pid: creds.pid, token: 'zz' }],
          ['沒有 token', { pid: creds.pid }],
          ['pid 被改過', { pid: 'ffffffffffff', token: creds.token }]
        ];
        for (const [what, c] of tries) {
          const s = mk('陌生人', port); await s.connect();
          const h = await s.call('hello', Object.assign({ name: '陌生人' }, c));
          assert(h.ok && h.created === true && h.pid !== creds.pid && /^[a-f0-9]{32}$/.test(h.token) && h.token !== creds.token, what + '：應該得到一份新的資料：' + J([h.created, h.pid]));
          assert(h.profile.loadouts.length === 1 && h.profile.loadouts[0].name === '預設配置' && h.profile.kills === 0, what + '：不該看得到別人的配置');
          const sv = await s.call('saveLoadouts', { list: [{ name: '亂改', data: P2 }], active: 0 });
          assert(sv.ok && sv.profile.pid === h.pid, what + '：只能改到自己的新資料');
          s.leave();
        }
        const again = (await X.call('profile')).profile;
        assert(eq(again.loadouts, saved) && again.active === 2 && again.name === names.X, '原本玩家的資料被別人動到了');
        return '正確憑證：6 組配置、選用第 3 組都還在；token 錯／格式不對／沒有 token／pid 不符 → 各得到一份全新資料，原玩家資料不受影響';
      });

      await test('用存好的配置加入對戰（join 帶 slot）：伺服器用資料庫裡那一組，使用次數 +1 並記為目前選用', async () => {
        const r = await X.join({ mode: 'ffa', map: 'city', slot: 1, loadout: P2 });
        assert(r.ok && eq(r.loadout, P1) && eq(r.slots, [WI.pistol, WI.fists]), '應該用資料庫裡第 2 組（手槍＋拳頭），不是封包裡夾帶的那組：' + J(r.loadout));
        const p = (await X.call('profile')).profile;
        assert(p.loadouts[1].uses === 1 && p.active === 1 && eq(p.favLoadout, { slot: 1, name: '手槍拳頭', uses: 1 }), '使用次數或目前選用沒有更新：' + J([p.loadouts[1], p.active, p.favLoadout]));
        assert(p.loadouts.filter((l) => l.uses > 0).length === 1, '其他組的使用次數不該變');
        // 不存在的格子：退回封包裡的配置（一樣會被整理）
        const s = mk('資料路人', port); await s.hello();
        const rs = await s.join({ mode: 'ffa', map: 'city', slot: 5, loadout: P2 });
        assert(rs.ok && rs.room === r.room && eq(rs.loadout, P2), '沒有那一組時應該用封包裡的配置：' + J(rs.loadout));
        assert((await s.call('profile')).profile.loadouts[0].uses === 0, '不存在的格子不該記使用次數');
        s.leave(); await sleep(150);
        return `slot 1 → ${J(r.loadout.p + '+' + r.loadout.s)}，使用次數 1、最常用配置「${p.favLoadout.name}」；不存在的 slot 5 → 用封包裡的配置`;
      });

      await test('擊殺、死亡、連殺、武器使用、遊玩時間、場數與勝場都會寫進資料庫；經驗值、等級、稱號解鎖正確', async () => {
        const Wb = mk(names.W, port), Y = mk(names.Y, port), Z = mk(names.Z, port);
        for (const b of [Wb, Y, Z]) { const h = await b.hello(); assert(h.ok && h.created, '建立玩家失敗'); const j = await b.join({ mode: 'ffa', map: 'city', loadout: lo() }); assert(j.ok && j.room === X.room, '加入失敗'); }
        const t0 = Date.now();
        await X.dbg({ cmd: 'match', score: 5, inter: 1.5 });
        const lane = H.finder(MAPS.byId.city).lane(330, true), P = { x: lane.x + 60, y: lane.y }, Q = { x: lane.x + 180, y: lane.y };
        await kill(Wb, X, Q);                                                   // 甲先被打倒一次
        X.clear();
        await kill(X, Y, P); await sleep(120);
        let p = (await X.call('profile')).profile;                              // 比賽中途查詢：到目前為止的統計已經寫入
        assert(p.kills === 1 && p.deaths === 1 && p.xp === 10 && p.matches === 0 && p.bestStreak === 1, '中途的戰績不對：' + J([p.kills, p.deaths, p.xp, p.matches, p.bestStreak]));
        assert(eq(p.weapons, [{ id: 'pistol', kills: 1, uses: 1 }]) && eq(p.modes, [{ mode: 'ffa', kills: 1, deaths: 1, matches: 0, wins: 0 }]), '武器或模式統計不對：' + J([p.weapons, p.modes]));
        await kill(X, Z, P);
        X.socket.emit('w', WI.fists); await sleep(420);
        await kill(X, Y, P, 14); await kill(X, Z, P, 14);
        X.socket.emit('w', WI.pistol); await sleep(420);
        await kill(X, Wb, P);
        await X.waitFor(() => X.ev('end').length === 1, 800, '結算');
        const end = X.ev('end')[0];
        assert(end[1] === X.id && end[2] === 'score', '應該是甲獲勝：' + J(end));
        await X.waitFor(() => X.unlocks.indexOf('streak5') >= 0, 800, '收到「連殺機器」解鎖通知');
        const shots = ownEv(X, 'shot').length, swings = ownEv(X, 'sw').length;
        const secs = (Date.now() - t0) / 1000;
        p = (await X.call('profile')).profile;
        assert(p.kills === 5 && p.deaths === 1 && p.kd === 5 && p.bestStreak === 5 && p.matches === 1 && p.wins === 1, '戰績不對：' + J([p.kills, p.deaths, p.kd, p.bestStreak, p.matches, p.wins]));
        assert(p.xp === 5 * PROGRESS.XP.kill + PROGRESS.XP.match + PROGRESS.XP.win && p.xp === 120 && p.level === 2 && p.xpLevel === 100 && p.xpNext === 300, '經驗值或等級不對：' + J([p.xp, p.level, p.xpLevel, p.xpNext]));
        assert(eq(p.weapons, [{ id: 'pistol', kills: 3, uses: shots }, { id: 'fists', kills: 2, uses: swings }]) && shots === 3 && swings === 2, '武器統計應該是 手槍 3 殺／拳頭 2 殺，使用次數 = 實際開槍、揮拳次數：' + J([p.weapons, shots, swings]));
        assert(eq(p.modes, [{ mode: 'ffa', kills: 5, deaths: 1, matches: 1, wins: 1 }]), '模式統計不對：' + J(p.modes));
        assert(eq(p.unlocks.slice().sort(), ['rookie', 'streak5']), '解鎖項目不對：' + J(p.unlocks));
        assert(Math.abs(p.playSeconds - secs) <= 2.5 && p.playSeconds >= 1, '遊玩時間應該接近 ' + secs.toFixed(1) + ' 秒：' + p.playSeconds);
        const pw = (await Wb.call('profile')).profile, py = (await Y.call('profile')).profile, pz = (await Z.call('profile')).profile;
        assert(eq([pw.kills, pw.deaths, pw.matches, pw.wins, pw.xp], [1, 1, 1, 0, 30]) && eq([py.kills, py.deaths, py.matches, py.wins, py.xp], [0, 2, 1, 0, 20]) && eq([pz.kills, pz.deaths, pz.matches, pz.wins, pz.xp], [0, 2, 1, 0, 20]), '其他三人的戰績不對：' + J([pw, py, pz].map((q) => [q.kills, q.deaths, q.matches, q.wins, q.xp])));
        // 稱號：解鎖了才能用
        const no = await X.call('title', 'legend'); assert(no.ok === false, '還沒解鎖的稱號不該能用：' + J(no));
        const yes = await X.call('title', 'streak5'); assert(yes.ok && yes.profile.title === '連殺機器', '已解鎖的稱號應該能用：' + J(yes));
        finalX = yes.profile;
        for (const b of [X, Wb, Y, Z]) b.leave();
        await sleep(200);
        return `甲 5 殺 1 死、最高連殺 5、1 場 1 勝、經驗 120（等級 2）、手槍 3 殺 ${shots} 發／拳頭 2 殺 ${swings} 拳、遊玩 ${p.playSeconds} 秒（實際 ${secs.toFixed(1)}）、解鎖 ${J(p.unlocks)}`;
      });

      await test('排行榜（Socket 的 board 與 HTTP 的 /api/leaderboard）只列出資料庫裡真的打過的人；比賽紀錄正確', async () => {
        const s = mk('看榜的人', port); await s.connect();
        const bd = await s.call('board', { sort: 'kills' });
        assert(bd.ok && bd.db === true && bd.sort === 'kills', '回應不對：' + J(bd));
        assert(eq(bd.rows.map((r) => r.name), [names.X, names.W, names.Y, names.Z]), '排行榜應該剛好是打過的 4 個人（擊殺多的在前、同分依建立順序）：' + J(bd.rows.map((r) => r.name)));
        assert(eq(bd.rows[0], { rank: 1, name: names.X, title: '連殺機器', kills: 5, deaths: 1, kd: 5, bestStreak: 5, matches: 1, wins: 1, level: 2 }), '第一名的資料不對：' + J(bd.rows[0]));
        assert(eq(bd.rows.slice(1).map((r) => [r.rank, r.kills, r.deaths, r.kd, r.matches, r.wins, r.level]), [[2, 1, 1, 1, 1, 0, 1], [3, 0, 2, 0, 1, 0, 1], [4, 0, 2, 0, 1, 0, 1]]), '其他名次不對：' + J(bd.rows.slice(1)));
        const http = await H.getJson(port, '/api/leaderboard?sort=kills');
        assert(http.ok && http.db === true && eq(http.rows, bd.rows), 'HTTP 排行榜應該和 Socket 的一樣');
        for (const sort of ['kd', 'streak', 'wins', 'xp']) {
          const h = await H.getJson(port, '/api/leaderboard?sort=' + sort);
          assert(h.sort === sort && h.rows.length === 4 && h.rows[0].name === names.X && eq(h.rows.map((r) => r.name).sort(), bd.rows.map((r) => r.name).sort()), sort + ' 排序的結果不對：' + J(h.rows.map((r) => r.name)));
        }
        assert(bd.matches.length === 1, '應該只有 1 筆比賽紀錄：' + bd.matches.length);
        const m = bd.matches[0];
        assert(m.mode === 'ffa' && m.map === 'city' && m.reason === 'score' && m.winner === names.X && Number.isInteger(m.duration) && m.duration >= 1 && m.duration < 30, '比賽紀錄不對：' + J(m));
        assert(eq(m.players, [{ name: names.X, kills: 5, deaths: 1 }, { name: names.W, kills: 1, deaths: 1 }, { name: names.Y, kills: 0, deaths: 2 }, { name: names.Z, kills: 0, deaths: 2 }]), '比賽紀錄的玩家列表不對：' + J(m.players));
        boardRows = bd.rows; s.leave();
        return `排行榜 4 列（另外 5 位建立過資料但沒打過的玩家不在榜上）：${bd.rows.map((r) => r.name + ' ' + r.kills + '/' + r.deaths).join('、')}；比賽紀錄 1 筆：ffa／city／score，${m.duration} 秒，勝者 ${m.winner}`;
      });

      await test('伺服器重新啟動後（同一個資料庫檔案），玩家資料、配置、戰績、排行榜都還在', async () => {
        const code = await srv.stop();
        assert(code === 0, '伺服器應該正常結束，代碼 ' + code);
        assert(fs.existsSync(file), '資料庫檔案不見了');
        srv = await startServer('資料庫伺服器（重啟後）', ENV); port = srv.port;
        const hz = await H.getJson(port, '/healthz'); assert(hz.db === true && hz.schema === 7 && hz.players === 0, '重啟後的狀態不對：' + J(hz));
        const b = mk(names.X, port);
        const r = await b.hello(creds);
        assert(r.ok && r.created === false && r.pid === creds.pid, '重啟後應該還認得原本的憑證');
        const strip = (p) => Object.assign({}, p, { playSeconds: 0 });
        assert(eq(strip(r.profile), strip(finalX)) && Math.abs(r.profile.playSeconds - finalX.playSeconds) <= 3, '重啟後的玩家資料和重啟前不一樣：' + J([r.profile, finalX]));
        const bd = await b.call('board', { sort: 'kills' });
        assert(eq(bd.rows, boardRows) && bd.matches.length === 1, '重啟後的排行榜或比賽紀錄不一樣');
        b.leave();
        return `重啟後：${r.profile.kills} 殺 ${r.profile.deaths} 死、等級 ${r.profile.level}、稱號「${r.profile.title}」、配置 ${r.profile.loadouts.length} 組、排行榜 ${bd.rows.length} 列，都和重啟前相同`;
      });
    } finally {
      await srv.stop();
      for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(file + suffix); } catch (e) { /* 沒有就算了 */ } }
    }

    await test('資料庫關閉（PA_DB=off）時伺服器照常對戰，只是不存資料：hello 回報 db:false、排行榜是空的', async () => {
      const m = await main();
      const hz = await H.getJson(m.port, '/healthz'); assert(hz.db === false && hz.schema === 0, '狀態應該顯示沒有資料庫：' + J(hz));
      const b = mk('沒資料庫', m.port); await b.connect();
      const h = await b.call('hello', { name: '沒資料庫', pid: creds ? creds.pid : 'abcdefabcdef', token: creds ? creds.token : '0'.repeat(32) });
      assert(h.ok === true && h.db === false && h.name === '沒資料庫' && h.pid === undefined && h.token === undefined && h.profile === undefined, 'hello 應該回報 db:false 而且不發憑證：' + J(h));
      const pr = await b.call('profile'); assert(pr.ok === false && pr.db === false, 'profile 應該失敗：' + J(pr));
      const sv = await b.call('saveLoadouts', { list: [{ name: 'x', data: P2 }] }); assert(sv.ok === false && sv.db === false, 'saveLoadouts 應該失敗：' + J(sv));
      const tt = await b.call('title', 'rookie'); assert(tt.ok === false, 'title 應該失敗');
      const bd = await b.call('board', {}); assert(bd.ok && bd.db === false && eq(bd.rows, []) && eq(bd.matches, []), '排行榜應該是空的：' + J(bd));
      const http = await H.getJson(m.port, '/api/leaderboard'); assert(http.ok && http.db === false && eq(http.rows, []), 'HTTP 排行榜應該是空的：' + J(http));
      const j = await b.join({ mode: 'ffa', map: 'underground', slot: 1, loadout: P2 });
      assert(j.ok && eq(j.loadout, P2), '沒有資料庫時應該用封包裡的配置加入：' + J(j));
      b.leave();
      return 'hello → db:false、沒有 pid/token；profile、saveLoadouts、title 都回 ok:false；排行榜 0 列；仍可帶配置加入對戰';
    });
  });

  // ================================================================== 七、Migration
  await section(7, '七、資料庫 Migration（規格 13）', async () => {
    const { Store } = require('../server/store.js');
    const crypto = require('crypto');
    const file = H.dbFile('systems-migrate-' + BASE_PORT + '.db');
    const baks = () => fs.readdirSync(path.dirname(file)).filter((f) => f.indexOf(path.basename(file) + '.before-migration-') === 0).sort();
    for (const f of baks()) fs.unlinkSync(path.join(path.dirname(file), f));
    const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
    const OLD = { pid: 'a1b2c3d4e5f6', token: '0123456789abcdef0123456789abcdef', name: '老玩家', created: 1700000000, seen: 1700000500 };
    const OLD2 = { pid: 'ffeeddccbbaa', token: 'fedcba9876543210fedcba9876543210', name: '更老的玩家', created: 1690000000, seen: 1690000100 };
    const open = [];
    const mkStore = (o) => { const s = new Store(Object.assign({ file }, o || {})); open.push(s); return s; };
    const versions = (s) => s.db.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version);
    const tables = (s) => s.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
    const peek = (f) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(f, { readOnly: true }); try { return { v: d.prepare('SELECT version FROM schema_migrations ORDER BY version').all().map((r) => r.version), players: d.prepare('SELECT pid FROM players ORDER BY id').all().map((r) => r.pid) }; } finally { d.close(); } };
    let oldRow = null;

    try {
      await test('直接呼叫資料庫模組：舊結構（只有 001）的玩家資料，升級到最新結構後原封不動，新欄位自動套用預設值', async () => {
        const all = fs.readdirSync(path.join(H.ROOT, 'server', 'migrations')).filter((f) => /^\d{3}_.+\.sql$/.test(f)).sort();
        assert(all.length === 7 && eq(all.map((f) => +f.slice(0, 3)), [1, 2, 3, 4, 5, 6, 7]), 'Migration 檔案應該是 001–007：' + J(all));
        // 最早的結構：只有玩家基本資料
        let s = mkStore({ upTo: 1 });
        assert(eq(s.applied, [all[0]]) && s.version === 1 && eq(tables(s), ['players', 'schema_migrations']), '只執行 001 時的結構不對：' + J([s.applied, s.version, tables(s)]));
        const ins = s.db.prepare('INSERT INTO players (pid, token_hash, name, created_at, last_seen) VALUES (?, ?, ?, ?, ?)');
        ins.run(OLD.pid, sha(OLD.token), OLD.name, OLD.created, OLD.seen);
        ins.run(OLD2.pid, sha(OLD2.token), OLD2.name, OLD2.created, OLD2.seen);
        oldRow = s.db.prepare('SELECT id, pid, token_hash, name, created_at, last_seen FROM players WHERE pid = ?').get(OLD.pid);
        s.close();
        assert(baks().length === 0, '全新的資料庫不需要備份');
        // 第二版結構：加上統計
        s = mkStore({ upTo: 2 });
        assert(eq(s.applied, [all[1]]) && s.version === 2, '只升到 002 的結果不對：' + J(s.applied));
        s.db.prepare('INSERT INTO player_stats (player_id, kills, deaths, best_streak, play_seconds, matches, wins) VALUES (?, 7, 3, 4, 600, 2, 1)').run(oldRow.id);
        s.close();
        // 升到最新
        s = mkStore();
        assert(eq(s.applied, all.slice(2)) && s.version === 7 && eq(versions(s), [1, 2, 3, 4, 5, 6, 7]), '應該補跑 003–007：' + J([s.applied, versions(s)]));
        assert(eq(tables(s), ['loadouts', 'matches', 'mode_stats', 'player_stats', 'players', 'schema_migrations', 'unlocks', 'weapon_stats']), '資料表不齊：' + J(tables(s)));
        const row = s.db.prepare('SELECT * FROM players WHERE pid = ?').get(OLD.pid);
        assert(eq([row.id, row.pid, row.token_hash, row.name, row.created_at, row.last_seen], [oldRow.id, oldRow.pid, oldRow.token_hash, oldRow.name, oldRow.created_at, oldRow.last_seen]), '舊欄位的內容被改掉了：' + J(row));
        assert(row.active_loadout === 0 && row.title === '', '新欄位應該是預設值：' + J([row.active_loadout, row.title]));
        const st = s.db.prepare('SELECT * FROM player_stats WHERE player_id = ?').get(oldRow.id);
        assert(eq([st.kills, st.deaths, st.best_streak, st.play_seconds, st.matches, st.wins, st.xp], [7, 3, 4, 600, 2, 1, 0]), '舊的統計被改掉了，或新欄位 xp 不是 0：' + J(st));
        assert(s.db.prepare('SELECT COUNT(*) AS n FROM players').get().n === 2 && s.db.prepare('SELECT COUNT(*) AS n FROM loadouts').get().n === 0, '升級不該自己新增或刪除資料');
        return `001 → 002 → 003–007：共 7 筆 Migration 紀錄、8 張資料表；舊玩家的 6 個舊欄位與 6 個統計數字不變，新欄位 active_loadout=0、title=''、xp=0`;
      });

      await test('直接呼叫資料庫模組：升級既有資料庫前會留備份檔（內容是升級前的結構）', async () => {
        const list = baks();
        assert(eq(list.map((f) => f.slice(-8)), ['-002.bak', '-003.bak']), '應該有兩次升級前的備份：' + J(list));
        const b2 = peek(path.join(path.dirname(file), list[0])), b3 = peek(path.join(path.dirname(file), list[1]));
        assert(eq(b2.v, [1]) && eq(b2.players, [OLD.pid, OLD2.pid]), '002 之前的備份內容不對：' + J(b2));
        assert(eq(b3.v, [1, 2]) && eq(b3.players, [OLD.pid, OLD2.pid]), '003 之前的備份內容不對：' + J(b3));
        return `備份檔 ${list.map((f) => f.slice(f.indexOf('.before'))).join('、')}，裡面分別是版本 1、版本 2 的資料`;
      });

      await test('直接呼叫資料庫模組：舊玩家用原本的憑證登入，缺的資料（統計、預設配置、稱號）自動補上，舊戰績還在', async () => {
        const s = open[open.length - 1];
        const h = s.hello(OLD.pid, OLD.token, OLD.name);
        assert(h.created === false && h.id === oldRow.id && h.token === undefined, '應該認得舊玩家：' + J(h));
        const p = s.profile(h.id);
        assert(eq([p.kills, p.deaths, p.kd, p.bestStreak, p.playSeconds, p.matches, p.wins, p.xp, p.level], [7, 3, 2.33, 4, 600, 2, 1, 0, 1]), '舊戰績不對：' + J(p));
        assert(eq(p.loadouts, [{ slot: 0, name: '預設配置', data: Loadout.normalize(null), uses: 0 }]) && p.active === 0 && p.title === '' && eq(p.unlocks, ['rookie']) && p.createdAt === OLD.created, '補上的預設資料不對：' + J(p));
        const h2 = s.hello(OLD2.pid, OLD2.token, OLD2.name);          // 這一位連統計資料列都沒有
        const p2 = s.profile(h2.id);
        assert(h2.created === false && eq([p2.kills, p2.deaths, p2.matches, p2.xp, p2.level, p2.loadouts.length], [0, 0, 0, 0, 1, 1]), '沒有統計的舊玩家應該補上全 0 的資料：' + J(p2));
        assert(s.hello(OLD.pid, OLD2.token, 'x').created === true, '別人的 token 不該登得進舊玩家');
        const lb = s.leaderboard('kills', 20);
        assert(lb.length === 1 && lb[0].name === OLD.name && lb[0].kills === 7 && lb[0].deaths === 3, '排行榜應該只有那位有戰績的舊玩家：' + J(lb));
        return `舊玩家：7 殺 3 死（K/D 2.33）、600 秒、2 場 1 勝都還在，補上預設配置 1 組與稱號 ${J(p.unlocks)}；排行榜 1 列`;
      });

      await test('直接呼叫資料庫模組：重複執行 Migration 不會出錯、不會重跑、不會再產生備份', async () => {
        const before = baks();
        open[open.length - 1].close();
        for (let i = 0; i < 2; i++) {
          const s = mkStore();
          assert(eq(s.applied, []) && s.version === 7 && eq(versions(s), [1, 2, 3, 4, 5, 6, 7]), '第 ' + (i + 2) + ' 次開啟不該再執行任何 Migration：' + J(s.applied));
          const p = s.profile(oldRow.id);
          assert(p.kills === 7 && p.loadouts.length === 1 && s.db.prepare('SELECT COUNT(*) AS n FROM players').get().n === 3, '資料變了：' + J([p.kills, p.loadouts.length]));
          s.close();
        }
        assert(eq(baks(), before), '沒有要升級時不該再留備份：' + J(baks()));
        return '再開啟 2 次：執行 0 筆、版本仍是 7、資料不變、備份檔沒有增加';
      });

      await test('真的伺服器開在這個升級過的資料庫上：舊玩家用原本的憑證連線，戰績還在', async () => {
        const srv = await startServer('升級後的資料庫', { PA_DB: file });
        try {
          const hz = await H.getJson(srv.port, '/healthz'); assert(hz.db === true && hz.schema === 7, '狀態不對：' + J(hz));
          const b = mk(OLD.name, srv.port);
          const r = await b.hello({ pid: OLD.pid, token: OLD.token });
          assert(r.ok && r.created === false && r.pid === OLD.pid && r.profile.kills === 7 && r.profile.deaths === 3 && r.profile.loadouts.length === 1, '舊玩家的資料不對：' + J(r));
          const j = await b.join({ mode: 'ffa', slot: 0 }); assert(j.ok && eq(j.loadout, Loadout.normalize(null)), '舊玩家應該能用補上的預設配置加入');
          const lb = await H.getJson(srv.port, '/api/leaderboard'); assert(lb.rows.length === 1 && lb.rows[0].name === OLD.name, '排行榜不對：' + J(lb.rows));
          b.leave(); await sleep(150);
          return `healthz：db true、schema 7；舊玩家 ${r.profile.kills} 殺 ${r.profile.deaths} 死，用預設配置加入對戰成功`;
        } finally { await srv.stop(); }
      });
    } finally {
      for (const s of open) { try { s.close(); } catch (e) { /* 已經關了 */ } }
      for (const suffix of ['', '-wal', '-shm']) { try { fs.unlinkSync(file + suffix); } catch (e) { /* 沒有就算了 */ } }
      for (const f of baks()) { try { fs.unlinkSync(path.join(path.dirname(file), f)); } catch (e) { /* 沒有就算了 */ } }
    }
  });

  // ================================================================== 八、網路
  await section(8, '八、網路：斷線重連、心跳、延遲補償（規格 15）', async () => {
    const WINDOW = 2;
    const srv = await startServer('網路伺服器', { PA_TEST_HOOKS: '1', PA_TEST_CRIT: 'off', RESUME_WINDOW: String(WINDOW) });
    const port = srv.port;
    try {
      const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), LX = lane.x + 60, LY = lane.y;
      const room = { mode: 'ffa', map: 'ruins' };
      const LA = { p: 'rifle', s: 'katana', k: ['barrage', 'dragon', 'rush'], t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: null }, c: 'default' };
      const evs = (bot, type, id, m) => bot.events.slice(m || 0).filter((e) => e[0] === type && e[1] === id);
      const ro = (bot, id) => bot.roster.find((r) => r[0] === id);
      // 心跳測試用的兩個人先連上（伺服器每 2 秒量一次延遲），等一下再看結果
      const HB = mk('有回心跳', port, { answerPing: true }), NB = mk('不回心跳', port);
      const rh = await HB.join(Object.assign({ loadout: lo() }, room)); const tJoin = Date.now();
      assert(rh.ok, '加入失敗'); await HB.dbg({ cmd: 'match', limits: false });
      assert((await NB.join(Object.assign({ loadout: lo() }, room))).ok, '加入失敗');
      let A = mk('斷線甲', port); const B = mk('斷線乙', port);
      let ja = null, P = { x: LX, y: LY };

      await test('連線突然中斷：其他人收到「離線」通知，角色離場但名額、戰績保留', async () => {
        assert(CFG.RESUME_WINDOW === 30, '預設的保留時間應該是 30 秒（這裡用 RESUME_WINDOW=2 縮短）');
        ja = await A.join(Object.assign({ loadout: LA }, room)); assert(ja.ok && typeof ja.rk === 'string' && ja.rk.length >= 16 && !ja.resumed, '加入失敗：' + J(ja));
        assert((await B.join(Object.assign({ loadout: lo() }, room))).ok, '加入失敗');
        await kill(A, B, P); await sleep(150);
        assert(ro(B, A.id)[2] === 1 && ro(B, A.id)[4] === 0, '斷線前甲應該有 1 次擊殺：' + J(ro(B, A.id)));
        B.clear(); const t0 = Date.now();
        A.drop();
        await B.waitFor(() => evs(B, 'gone', A.id).length === 1, 1500, '離線通知'); const dt = Date.now() - t0;
        await sleep(150);
        const r = ro(B, A.id), row = B.row(A.id);
        assert(r && r[2] === 1 && r[4] === 1, '名單上應該還有甲（1 殺、標示離線）：' + J(r));
        assert(!row || !(row[6] & FL.ALIVE), '離線的人不該還站在場上：' + J(row));
        assert(evs(B, 'left', A.id).length === 0, '保留期間不該被當成離開');
        const st = await H.getJson(port, '/api/status');
        assert(st.players === 3 && st.rooms[0].players === 3, '離線的人不算在線上人數裡：' + J(st));
        return `${dt} ms 後其他人收到離線通知；名單仍保留甲（1 殺，離線標記），線上人數 4 → 3`;
      });

      await test('在保留時間內重新連上：接回原本的角色（編號、擊殺數、配置都還在），其他人收到「回來了」通知', async () => {
        const old = A; A = mk('斷線甲', port); B.clear();
        const r = await A.join({ resume: { room: ja.room, rk: ja.rk } });
        assert(r.ok && r.resumed === true && r.id === ja.id && r.room === ja.room && r.rk === ja.rk, '應該接回原本的角色：' + J(r));
        assert(eq(r.loadout, LA) && eq(r.slots, [WI.rifle, WI.katana]) && eq(r.fk, LA.k) && r.mode === 'ffa' && r.map === 'ruins', '配置應該還在：' + J([r.loadout, r.slots, r.fk]));
        await B.waitFor(() => evs(B, 'back', A.id).length === 1, 800, '回來的通知');
        await A.waitFor(() => A.snap && A.row(A.id) && (A.flags() & FL.ALIVE), 1500, '重新上場'); await sleep(120);
        const st = await A.state(), rr = ro(B, A.id);
        assert(st.id === ja.id && st.kills === 1 && st.deaths === 0 && st.alive && eq(st.lo, LA), '戰績或配置不對：' + J([st.id, st.kills, st.deaths, st.lo]));
        assert(rr[2] === 1 && rr[4] === 0 && !MAP.circleBlocked(st.x, st.y, R_P - 0.02), '名單沒有更新，或重生位置不對：' + J(rr));
        assert(eq(A.me.th, [THROWABLES.flash.code, THROWABLES.flash.count]) && A.me.ar === 30, '裝備與投擲物應該照配置重新發：' + J([A.me.th, A.me.ar]));
        await kill(A, B, P); await sleep(120);
        assert((await A.state()).kills === 2 && ro(B, A.id)[2] === 2, '接回來之後應該可以繼續累積擊殺');
        assert(old.socket.connected === false, '舊的連線應該已經斷了');
        return `接回 #${r.id}：1 殺 0 死、配置 ${LA.p}+${LA.s}、護甲 30、閃光彈 ${A.me.th[1]}；之後再擊殺 1 次 → 2 殺`;
      });

      await test('不能用別人的金鑰接管角色：金鑰錯誤、或對方其實還在線上，都只會得到一個新角色', async () => {
        const X1 = mk('冒充一', port), X2 = mk('冒充二', port);
        const r1 = await X1.join(Object.assign({ resume: { room: ja.room, rk: ja.rk } }, room));   // 甲還在線上
        assert(r1.ok && !r1.resumed && r1.id !== A.id && r1.rk !== ja.rk, '對方在線上時不該接得走：' + J(r1));
        const r2 = await X2.join(Object.assign({ resume: { room: ja.room, rk: '0'.repeat(24) } }, room));
        assert(r2.ok && !r2.resumed && r2.id !== A.id && r2.id !== r1.id, '金鑰錯誤不該接到任何人的角色：' + J(r2));
        const s1 = await X1.state(), s2 = await X2.state(), sa = await A.state();
        assert(s1.kills === 0 && s2.kills === 0 && sa.kills === 2 && sa.id === ja.id, '戰績被動到了：' + J([s1.kills, s2.kills, sa.kills]));
        X1.leave(); X2.leave(); await sleep(150);
        return `甲還在線上時用甲的金鑰 → 新角色 #${r1.id}（0 殺）；亂猜的金鑰 → 新角色 #${r2.id}；甲仍是 #${sa.id}、2 殺`;
      });

      await test(`超過保留時間（這裡設 ${WINDOW} 秒）才回來：角色已經被移除，其他人收到「離開」通知，只能以新玩家加入`, async () => {
        B.clear(); const t0 = Date.now(); const oldId = A.id;
        A.drop();
        await B.waitFor(() => evs(B, 'gone', oldId).length === 1, 1000, '離線通知');
        await B.waitFor(() => evs(B, 'left', oldId).length === 1, WINDOW * 1000 + 1500, '保留時間到，離開通知');
        const dt = (Date.now() - t0) / 1000;
        near(dt, WINDOW, 0.4, '從斷線到被移除的秒數');
        await sleep(120); assert(!ro(B, oldId), '名單上不該還有甲');
        A = mk('斷線甲', port);
        const r = await A.join(Object.assign({ resume: { room: ja.room, rk: ja.rk }, loadout: LA }, room));
        assert(r.ok && !r.resumed && r.rk !== ja.rk, '過期之後不該再接回舊角色：' + J(r));
        const st = await A.state(); assert(st.kills === 0 && st.deaths === 0, '應該是全新的戰績：' + J([st.kills, st.deaths]));
        return `斷線 ${dt.toFixed(2)} 秒後被移除並通知其他人；之後用舊金鑰加入 → 新角色（0 殺 0 死）`;
      });

      await test('玩家自己離開（關閉連線或送出 leave）：立刻移除，不會保留，也不能用金鑰接回', async () => {
        const C = mk('離開丙', port), D = mk('離開丁', port);
        const rc = await C.join(Object.assign({ loadout: lo() }, room)), rd = await D.join(Object.assign({ loadout: lo() }, room));
        await sleep(150); B.clear();
        let t0 = Date.now(); C.leave();
        await B.waitFor(() => evs(B, 'left', rc.id).length === 1, 800, '離開通知'); const d1 = Date.now() - t0;
        t0 = Date.now(); const lv = await D.call('leave'); assert(lv.ok, 'leave 沒有回應');
        await B.waitFor(() => evs(B, 'left', rd.id).length === 1, 800, '離開通知'); const d2 = Date.now() - t0;
        await sleep(100);
        assert(evs(B, 'gone', rc.id).length === 0 && evs(B, 'gone', rd.id).length === 0 && !ro(B, rc.id) && !ro(B, rd.id), '自己離開的人不該進入保留狀態');
        const C2 = mk('離開丙', port);
        const r = await C2.join(Object.assign({ resume: { room: rc.room, rk: rc.rk } }, room));
        assert(r.ok && !r.resumed, '自己離開之後不該還能接回：' + J(r));
        const r2 = await D.join(Object.assign({ loadout: lo() }, room)); assert(r2.ok && !r2.resumed, '送出 leave 之後同一條連線應該可以重新加入');
        C2.leave(); D.leave(); await sleep(120);
        return `關閉連線 ${d1} ms、送出 leave ${d2} ms 後其他人收到離開通知；沒有保留、不能接回`;
      });

      await test('心跳：有回應心跳的玩家量得到延遲並啟用延遲補償；不回應的不做回溯；回溯量有上限', async () => {
        const wait = 2600 - (Date.now() - tJoin); if (wait > 0) await sleep(wait);
        const h = await HB.state(), n = await NB.state();
        const base = Math.round(CFG.INTERP_TICKS);                              // 本機延遲 ≈ 0，回溯量 ≈ 畫面內插的 2.5 個 tick
        assert(h.rw === base && n.rw === 0, '回溯 tick 數不對（有回應 / 不回應）：' + J([h.rw, n.rw]));
        const rwAt = async (bot, ms) => { await bot.dbg(ms === null ? { cmd: 'lag' } : { cmd: 'lag', ms }); return (await bot.state()).rw; };
        const r120 = await rwAt(NB, 120), r60 = await rwAt(NB, 60), r1000 = await rwAt(NB, 1000), r5000 = await rwAt(NB, 5000), back = await rwAt(NB, null);
        assert(r120 === Math.round((0.12 + CFG.INTERP_TICKS * CFG.DT) / CFG.DT) && r120 === 6 && r60 === 4, '延遲 120／60 ms 應該回溯 6／4 個 tick：' + J([r120, r60]));
        const cap = CFG.LAG_COMP_MAX / CFG.DT;
        assert(r1000 === r5000 && r1000 >= Math.floor(cap) && r1000 <= Math.ceil(cap), '回溯量應該被限制在 0.25 秒：' + J([r1000, r5000]));
        assert(back === 0, '取消模擬延遲後應該回到 0：' + back);
        return `有回應心跳：回溯 ${h.rw} tick；不回應：0；延遲 60／120 ms → ${r60}／${r120} tick；1000 與 5000 ms 都是 ${r1000} tick（上限 0.25 秒）`;
      });

      await test('延遲補償：命中判定用的是射手開槍當下「畫面上看到的」目標位置（延遲 120 ms = 回溯 6 個 tick），沒有延遲時用目前位置', async () => {
        // 靶橫向走過射手正前方；射手朝正下方連射。逐 tick 記下靶的位置，每一次命中都拿來對照。
        const S = NB, T = B, SX = LX + 150, SY = LY - 8, TY = LY + 10;
        const hist = new Map(), hits = [];
        const pT = T.onSnap, pS = S.onSnap;
        T.onSnap = (s) => { const r = rowOf(s, T.id); if (r) hist.set(s.t, r[1]); };
        S.onSnap = (s) => { if (s.e) for (const e of s.e) if (e[0] === 'hit' && e[1] === T.id && e[2] === S.id && e[8] === 1) hits.push({ t: s.t, pass: S.pass }); };
        const TOL = CFG.HIT_R + 1.8;                                            // 命中半徑＋子彈散布造成的橫向誤差
        const explained = (h, ks) => ks.some((k) => hist.has(h.t - k) && Math.abs(hist.get(h.t - k) - SX) <= TOL);
        try {
          await HB.tp(MAP.spawns[0].x, MAP.spawns[0].y, 0); await A.tp(MAP.spawns[1].x, MAP.spawns[1].y, 0);
          S.socket.emit('w', WI.pistol); await S.ready(); await S.dbg({ cmd: 'loadout', loadout: lo({ p: 'rifle' }) }); await S.ready();
          const run = async (lagMs, n) => {
            const out = [];
            for (let i = 0; i < n; i++) {
              await S.ready(); await T.ready();
              await S.dbg(lagMs === null ? { cmd: 'lag' } : { cmd: 'lag', ms: lagMs });
              const dir = i % 2 ? -1 : 1;
              await S.tp(SX, SY, Math.PI / 2); await T.tp(SX - dir * 48, TY, 0); await sleep(120);
              S.pass = (lagMs === null ? 'n' : 'l') + i; const m = hits.length;
              S.bits = IN.FIRE; T.bits = dir > 0 ? IN.RIGHT : IN.LEFT;
              await sleep(1250);
              S.bits = 0; T.bits = 0; await sleep(200);
              out.push(hits.slice(m));
            }
            return out;
          };
          const rw = 6;
          const lagged = await run(120, 2); assert((await S.state()).rw === rw, '回溯量應該是 6 個 tick');
          const plain = await run(null, 2); assert((await S.state()).rw === 0, '回溯量應該是 0');
          assert(lagged.every((l) => l.length >= 1) && plain.every((l) => l.length >= 1), '每一趟都應該至少命中一發：' + J([lagged.map((l) => l.length), plain.map((l) => l.length)]));
          const L = [].concat(...lagged), N = [].concat(...plain);
          const badL = L.filter((h) => !explained(h, [rw - 1, rw, rw + 1])), badN = N.filter((h) => !explained(h, [0, 1]));
          assert(badL.length === 0, '有延遲時，每一發命中都應該對應到「6 個 tick 前靶在槍口正前方」：' + J(badL.map((h) => [h.t, hist.get(h.t - rw), hist.get(h.t)])));
          assert(badN.length === 0, '沒有延遲時，每一發命中都應該是靶當下就在槍口正前方：' + J(badN.map((h) => [h.t, hist.get(h.t)])));
          const ahead = L.filter((h) => !explained(h, [0, 1]));
          assert(lagged.every((l) => l.some((h) => !explained(h, [0, 1]))), '有延遲時，每一趟都應該有「靶已經走過槍口、但仍然算命中」的子彈（否則就是沒有回溯）');
          const off = (list, k) => list.map((h) => Math.abs(hist.get(h.t - k) - SX));
          const maxNow = Math.max(...off(L, 0)), maxNowN = Math.max(...off(N, 0));
          return `延遲 120 ms：命中 ${L.length} 發，全部符合 6 tick 前的位置，其中 ${ahead.length} 發命中時靶已經離開槍口正前方（最遠 ${maxNow.toFixed(1)} px）；沒有延遲：命中 ${N.length} 發，靶都在槍口前 ${maxNowN.toFixed(1)} px 內`;
        } finally { T.onSnap = pT; S.onSnap = pS; S.bits = 0; T.bits = 0; }
      });
    } finally { await srv.stop(); }
  });

  // ================================================================== 九、安全與防作弊
  await section(9, '九、安全與防作弊（規格 15.1、16）', async () => {
    // 這一組的前六項用「沒有測試掛鉤」的伺服器（和正式上線時一樣），機器人只能做真正的玩家做得到的事
    const srv = await startServer('正式伺服器（沒有測試掛鉤）', {});
    const port = srv.port;
    const SPRINT_STEP = CFG.BASE_SPEED * CFG.SPRINT_MULT / CFG.TICK_RATE;
    // 把收到的事件標上伺服器 tick（事件本身不帶時間）
    const stamp = (bot) => { const log = []; const prev = bot.onSnap; bot.onSnap = (s) => { if (prev) prev(s); if (s.e) for (const e of s.e) log.push({ t: s.t, e }); }; log.stop = () => { bot.onSnap = prev; }; return log; };
    // 記下自己每個 tick 的位置
    const track = (bot) => { const log = []; const prev = bot.onSnap; bot.onSnap = (s) => { if (prev) prev(s); const r = rowOf(s, bot.id); if (r) log.push({ t: s.t, x: r[1], y: r[2] }); }; log.stop = () => { bot.onSnap = prev; }; return log; };
    // 不用機器人平常的 30 Hz 時鐘，改用指定的頻率直接送輸入封包（封包格式完全一樣）
    const drive = (bot, rate, ms, bitsFn) => new Promise((resolve) => {
      bot.sending = false; const t0 = performance.now(); let sent = 0;
      const tm = setInterval(() => {
        const el = performance.now() - t0, due = Math.floor(Math.min(el, ms) * rate / 1000);
        while (sent < due) { sent++; bot.socket.emit('i', [++bot.seq, bitsFn(sent), bot.aim]); }
        if (el >= ms) { clearInterval(tm); bot.sending = true; resolve(sent); }
      }, 3);
    });
    const noAck = (bot, ev, data, ms) => new Promise((resolve) => { let got = false; bot.socket.emit(ev, data, () => { got = true; }); setTimeout(() => resolve(!got), ms); });
    const gone = (bot, ms) => bot.waitFor(() => !bot.socket.connected, ms, bot.name + ' 被伺服器斷線');
    const hpOf = (bot) => bot.row(bot.id)[4];

    try {
      const room = { mode: 'ffa', map: 'ruins' };
      const A = mk('作弊甲', port), B = mk('路人乙', port);
      const ja = await A.join(Object.assign({ loadout: lo() }, room)), jb = await B.join(Object.assign({ loadout: lo() }, room));

      await test('正式伺服器沒有測試指令：dbg 完全沒有作用；不指定模式加入的也是正式的自由混戰房', async () => {
        assert(ja.ok && jb.ok && ja.room === jb.room && ja.legacy === false && eq(ja.slots, [WI.pistol, WI.fists]), '加入資訊不對：' + J(ja));
        const C = mk('沒指定模式', port); const jc = await C.join({});
        assert(jc.ok && jc.mode === 'ffa' && jc.legacy === false && jc.free === false && eq(jc.slots, [WI.pistol, WI.fists]), '不指定模式應該是正式的自由混戰房（不是自由軍火的測試房）：' + J(jc));
        C.leave();
        await A.waitFor(() => A.snap && A.row(A.id) && B.snap && B.row(A.id) && A.match[0] === 1, 1500, '快照');
        await A.waitFor(() => A.roster && A.roster.length === 2, 1500, '第三個人離開後名單更新');   // 等名單穩定再比對前後
        const before = { a: A.row(A.id).slice(1, 5), b: B.row(B.id).slice(1, 5), ro: J(A.roster), m: A.match[0] };
        const cmds = [{ cmd: 'hp', hp: 1 }, { cmd: 'tp', x: 100, y: 136 }, { cmd: 'kills', n: 29 }, { cmd: 'match', score: 1, time: 0.1 }, { cmd: 'loadout', loadout: { p: 'sniper' } }, { cmd: 'item', kind: 'weapon', sub: 'lmg', x: 100, y: 136 }, { cmd: 'crit', mode: 'always' }, { cmd: 'state' }];
        const n0 = A.items.length;
        for (const c of cmds) assert(await noAck(A, 'dbg', c, 120), 'dbg ' + c.cmd + ' 居然有回應');
        await sleep(250);
        const after = { a: A.row(A.id).slice(1, 5), b: B.row(B.id).slice(1, 5), ro: J(A.roster), m: A.match[0] };
        assert(eq(before, after) && A.items.length === n0 && A.row(A.id)[5] === WI.pistol && A.socket.connected, 'dbg 指令居然改變了什麼：' + J([before, after]));
        return `送出 ${cmds.length} 種 dbg 指令：都沒有回應，位置、生命、戰績、比賽、地面物品完全不變`;
      });

      await test('偽造的事件（命中、擊殺、分數、拾取…）伺服器一律不理：別人的生命、自己的戰績都不會變', async () => {
        const before = { a: A.row(A.id).slice(1, 5), b: B.row(B.id).slice(1, 5), ro: J(A.roster), m: A.match[0], items: J(A.items) };
        B.clear(); const n0 = B.snapCount;
        const forged = [
          ['hit', [B.id, A.id, 100]], ['hit', ['hit', B.id, A.id, 999, 0, 0, 0, WI.pistol, 1, 0, 1, 0, 0, 1]], ['die', [B.id, A.id, WI.pistol]], ['die', ['die', B.id, A.id, WI.pistol, 0, 0, 0, 5]],
          ['kill', { victim: B.id, attacker: A.id }], ['damage', { id: B.id, dmg: 100 }], ['score', 99], ['kills', 99], ['hp', 100000], ['sethp', { id: B.id, hp: 1 }],
          ['tp', { x: 100, y: 136 }], ['got', [A.id, KIND.armor, 0, 1]], ['pick', 1], ['end', [A.id, 'score']], ['start', 9], ['map', 'city'], ['gg', 11], ['e', [['die', B.id, A.id, WI.pistol]]],
          ['s', { t: 1, p: [[B.id, 0, 0, 0, 0, 0, 0]] }], ['admin', { cmd: 'kills', n: 99 }], ['stats', { kills: 99, wins: 99 }], ['addStats', { pid: 1, kills: 99 }], ['unlock', ['legend']], ['kick', B.id], ['left', B.id]
        ];
        for (const [ev, data] of forged) A.socket.emit(ev, data);
        A.socket.emit('i', [A.seq + 50000, 0, 0]); A.seq += 50000;               // 序號亂跳的輸入
        await sleep(400);
        const after = { a: A.row(A.id).slice(1, 5), b: B.row(B.id).slice(1, 5), ro: J(A.roster), m: A.match[0], items: J(A.items) };
        assert(eq(before, after), '偽造的事件居然有效果：' + J([before, after]));
        assert(hpOf(B) === 100 && (B.flags() & FL.ALIVE) && B.events.filter((e) => ['hit', 'die', 'end', 'left', 'gg', 'map', 'start'].indexOf(e[0]) >= 0).length === 0, '乙收到了不該有的事件：' + J(B.events));
        assert(A.roster.every((r) => r[2] === 0 && r[3] === 0), '戰績被改了：' + J(A.roster));
        assert(A.socket.connected && B.socket.connected && !A.kicked && B.snapCount - n0 >= 10, '連線狀態不對');
        // 切換到配置以外的武器也不行
        A.socket.emit('w', WI.sniper); A.socket.emit('w', WI.lmg); await sleep(450);
        assert(A.row(A.id)[5] === WI.pistol && B.row(A.id)[5] === WI.pistol, '居然切換到了配置以外的武器：' + A.row(A.id)[5]);
        return `送出 ${forged.length} 種偽造事件＋亂跳的輸入序號＋切換非法武器：乙生命 100、所有人 0 殺 0 死、位置與比賽狀態不變，沒有人被影響`;
      });

      await test('格式不合法的封包：少量直接忽略，累積超過 20 個就把這個人踢掉；其他玩家完全不受影響', async () => {
        const bads = (i) => [['i', 'x'], ['i', [1, 2]], ['i', [A.seq + 1.5, 0, 0]], ['i', [A.seq + 1, 99999, 0]], ['i', [A.seq + 1, 0, null]], ['i', { seq: 1 }], ['w', 999], ['w', 'sniper'], ['w', -1], ['i', [A.seq + 1, -1, 0]]][i % 10];
        const tr = track(A); B.clear();
        for (let i = 0; i < 20; i++) { const [ev, d] = bads(i); A.socket.emit(ev, d); }
        await sleep(300);
        assert(A.socket.connected && !A.kicked, '20 個壞封包還在容許範圍內，不該被踢');
        const p0 = tr[tr.length - 1]; await A.hold(IN.RIGHT, 300); await A.hold(IN.LEFT, 300); await sleep(100);
        const moved = Math.max(...tr.map((p) => Math.hypot(p.x - p0.x, p.y - p0.y)));
        tr.stop();
        assert(moved > 3 || MAPS.byId.ruins.circleBlocked(p0.x + 6, p0.y, R_P) && MAPS.byId.ruins.circleBlocked(p0.x - 6, p0.y, R_P), '壞封包之後應該還能正常操作：' + moved);
        const n0 = B.snapCount, t0 = Date.now(), hpB = hpOf(B);
        A.socket.emit('i', 'x');                                                // 第 21 個
        await gone(A, 1000);
        const dt = Date.now() - t0;
        assert(A.kicked === '收到太多不合法的封包', '應該收到被踢的原因：' + J(A.kicked));
        await B.waitFor(() => B.ev('left', (e) => e[1] === ja.id).length === 1, 800, '其他人收到離開通知');
        await sleep(1000 - (Date.now() - t0));
        const rate = (B.snapCount - n0) / ((Date.now() - t0) / 1000);
        assert(rate >= 28 && rate <= 32 && hpOf(B) === hpB && B.socket.connected && !B.roster.some((r) => r[0] === ja.id), '其他玩家受到影響：' + J([rate, hpOf(B)]));
        assert(B.ev('gone').length === 0, '被踢的人不該保留名額');
        return `20 個壞封包：忽略、還能操作；第 21 個：${dt} ms 內被踢（「${A.kicked}」），名額不保留；乙的快照頻率 ${rate.toFixed(1)} Hz 不受影響`;
      });

      await test('灌爆伺服器：一秒內送幾百個封包或超大的封包，送的人會被斷線，其他玩家照常', async () => {
        const X = mk('灌封包一', port), Y = mk('灌封包二', port), Z = mk('超大封包', port);
        const ids = [];
        for (const b of [X, Y, Z]) { const r = await b.join(Object.assign({ loadout: lo() }, room)); assert(r.ok, '加入失敗'); ids.push(r.id); }
        await sleep(200); B.clear(); const n0 = B.snapCount, t0 = Date.now();
        for (let i = 0; i < 700; i++) X.socket.emit('i', [++X.seq, IN.RIGHT | IN.SPRINT, 0]);      // 輸入封包：一秒最多收 90 個，超過 600 個斷線
        for (let i = 0; i < 260; i++) Y.socket.emit('u');                                         // 其他封包：一秒最多收 40 個，超過 200 個斷線
        Z.socket.emit('hello', { name: 'x'.repeat(20000) });                                      // 單一封包上限 8 KB
        await gone(X, 1500); await gone(Y, 1500); await gone(Z, 1500);
        await B.waitFor(() => [0, 1].every((i) => B.ev('left', (e) => e[1] === ids[i]).length === 1) && B.events.some((e) => (e[0] === 'left' || e[0] === 'gone') && e[1] === ids[2]), 1500, '其他人收到三個人離線的通知');
        const how = B.events.find((e) => (e[0] === 'left' || e[0] === 'gone') && e[1] === ids[2])[0];
        await sleep(Math.max(0, 1100 - (Date.now() - t0)));
        const rate = (B.snapCount - n0) / ((Date.now() - t0) / 1000);
        const hz = await H.getJson(port, '/healthz');
        assert(rate >= 28 && rate <= 32 && B.socket.connected && hpOf(B) === 100 && hz.ok, '其他玩家或伺服器受到影響：' + J([rate, hz]));
        return `700 個輸入封包、260 個其他封包、20 KB 的單一封包：三個人都被斷線（超大封包的那位被當成${how === 'gone' ? '連線中斷，名額暫時保留' : '離開'}）；乙的快照頻率 ${rate.toFixed(1)} Hz`;
      });

      await test('加速外掛沒有用：用 3 倍頻率（每秒 90 筆）灌輸入，2 秒內移動距離不會超過正常衝刺', async () => {
        const MAP = MAPS.byId.underground;
        const DIRS = [[1, 0, IN.RIGHT], [-1, 0, IN.LEFT], [0, 1, IN.DOWN], [0, -1, IN.UP]];
        const NEED = 290;
        const runway = (s) => {                                                   // 這個出生點哪個方向有夠長的直線空地
          for (const [dx, dy, bit] of DIRS) {
            let d = 0;
            while (d < NEED) { const x = s.x + dx * (d + 1), y = s.y + dy * (d + 1); if (x < R_P || y < R_P || x > MAP.PW - R_P || y > MAP.PH - R_P || MAP.circleBlocked(x, y, R_P + 0.6)) break; d++; }
            if (d >= NEED) return bit;
          }
          return 0;
        };
        const good = MAP.spawns.filter((s) => runway(s));
        assert(good.length >= 4, '這張地圖找不到夠多可以直線衝刺的出生點：' + good.length);
        const F = mk('加速外掛', port); await F.connect();
        // 沒有測試指令可以移動位置，所以用「離開再加入」的方式，直到剛好出生在有直線空地的出生點
        async function place() {
          for (let i = 0; i < 60; i++) {
            if (F.id) { const l = await F.call('leave'); assert(l.ok, '離開失敗'); F.id = 0; }
            const n = F.snapCount; const r = await F.join({ mode: 'timed', map: 'underground', loadout: lo() }); assert(r.ok, '加入失敗');
            await F.waitFor(() => F.snapCount >= n + 2 && F.row(F.id), 1000, '快照');
            const me = F.row(F.id), s = MAP.spawns.find((q) => Math.abs(q.x - me[1]) < 0.01 && Math.abs(q.y - me[2]) < 0.01);
            assert(s, '出生位置不在出生點上：' + J(me));
            const bit = runway(s); if (bit) return { bit, tries: i + 1 };
            await sleep(60);
          }
          throw new Error('60 次都沒有出生在適合的出生點');
        }
        async function sprint(rate) {
          const { bit, tries } = await place();
          await sleep(250);
          const tr = track(F);
          await sleep(80);
          const sent = await drive(F, rate, 2400, () => bit | IN.SPRINT);
          await sleep(150); tr.stop();
          const at = new Map(tr.map((p) => [p.t, p]));
          let d60 = 0, d1 = 0, d30 = 0;
          for (const p of tr) {
            const q = at.get(p.t + 60), q1 = at.get(p.t + 1), q30 = at.get(p.t + 30);
            if (q) d60 = Math.max(d60, Math.hypot(q.x - p.x, q.y - p.y));
            if (q30) d30 = Math.max(d30, Math.hypot(q30.x - p.x, q30.y - p.y));
            if (q1) d1 = Math.max(d1, Math.hypot(q1.x - p.x, q1.y - p.y));
          }
          return { d60, d30, d1, sent, tries, total: Math.hypot(tr[tr.length - 1].x - tr[0].x, tr[tr.length - 1].y - tr[0].y) };
        }
        const LIMIT = CFG.BASE_SPEED * CFG.SPRINT_MULT * 2;                       // 2 秒的正常衝刺距離 = 248 px
        const normal = await sprint(30), flood = await sprint(90);
        F.leave();
        assert(flood.sent >= 200 && normal.sent >= 68 && normal.sent <= 73, '送出的輸入數不對：' + J([normal.sent, flood.sent]));
        near(normal.d60, LIMIT, SPRINT_STEP * 1.5, '正常頻率 2 秒的距離');
        assert(flood.d60 <= LIMIT + SPRINT_STEP * (0.5 + 4), '灌輸入之後 2 秒內走了 ' + flood.d60.toFixed(1) + ' px，超過正常衝刺 ' + LIMIT + ' px 加上 4 步的抖動緩衝');
        assert(flood.d60 >= LIMIT - SPRINT_STEP * 6, '灌輸入的那一趟沒有真的在衝刺：' + flood.d60.toFixed(1));
        assert(flood.d1 <= SPRINT_STEP * 3 + 0.1 && flood.d30 <= SPRINT_STEP * (30 + 4.5), '短時間內的位移超過上限：' + J([flood.d1, flood.d30]));
        // 整趟（含停止送出後伺服器把佇列裡剩下的輸入走完）：最多只會多出「佇列 8 筆＋額度 4 筆」這一次性的量，不會隨時間累積
        assert(flood.total <= normal.total + SPRINT_STEP * (8 + 4), '整趟的總距離多出太多：' + J([normal.total, flood.total]));
        return `正常 30 筆/秒：2 秒 ${normal.d60.toFixed(1)} px；灌 90 筆/秒（共 ${flood.sent} 筆）：2 秒 ${flood.d60.toFixed(1)} px（上限 ${LIMIT} px ＋ 4 步緩衝 ${(SPRINT_STEP * 4).toFixed(1)} px）；任一 tick 最多 ${flood.d1.toFixed(1)} px；整趟 ${normal.total.toFixed(0)} vs ${flood.total.toFixed(0)} px`;
      });

      await test('冷卻時間由伺服器計時：狂按（每秒 90 筆輸入）也不能提早放技能或加快射速', async () => {
        const G = mk('狂按的人', port);
        const r = await G.join({ mode: 'timed', map: 'city', loadout: lo({ k: ['barrage', 'pound', 'rush'] }) }); assert(r.ok, '加入失敗');
        await G.waitFor(() => G.snap && G.row(G.id), 1000, '快照'); await sleep(300);
        const log = stamp(G);
        const mine = (type, f) => log.filter((x) => x.e[0] === type && x.e[1] === G.id && (!f || f(x.e)));
        // 射速：手槍冷卻 0.22 秒
        const cd = WEAPONS[WI.pistol].cooldown;
        const sentF = await drive(G, 90, 2000, (k) => (k % 2 ? IN.FIRE : 0));
        await sleep(200);
        const shots = mine('shot'), gapsF = shots.slice(1).map((x, i) => x.t - shots[i].t);
        assert(shots.length >= 7 && shots.length <= Math.floor(2 / cd) + 1, '2 秒內的開槍次數不對：' + shots.length);
        assert(Math.min(...gapsF) >= Math.floor(cd / CFG.DT), '兩槍的間隔比武器冷卻還短：' + J(gapsF));
        assert(G.me.m === WEAPONS[WI.pistol].mag - shots.length, '彈匣數量和開槍次數對不起來：' + J([G.me.m, shots.length]));
        // 技能：超速冷卻 8 秒、暴揍揮空冷卻 2 秒。2.4 秒內交替狂按兩個技能鍵（V0.3：拳頭技能要把拳頭拿在手上）
        await G.weapon(WI.fists);
        const t0 = Date.now();
        const sentK = await drive(G, 90, 2400, (k) => [IN.SKILL3, 0, IN.SKILL, 0][k % 4]);
        await sleep(150);
        const el = (Date.now() - t0) / 1000;
        const rush = mine('fs', (e) => e[2] === 3 && e[3] === 1), whiff = mine('fs', (e) => e[2] === 1 && e[3] === 0), gapsW = whiff.slice(1).map((x, i) => x.t - whiff[i].t);
        log.stop();
        assert(rush.length === 1, '超速在冷卻 8 秒內應該只放得出 1 次，實際 ' + rush.length);
        assert(whiff.length === 2 && Math.min(...gapsW) >= SKILLS.barrage.whiffCooldown / CFG.DT - 1, '暴揍揮空的間隔不該短於 2 秒冷卻：' + J(gapsW));
        const left = G.me.cds[2];
        assert(left > 0 && Math.abs(left - (SKILLS.rush.cooldown - el)) < 0.6, '超速剩餘冷卻應該接近 ' + (SKILLS.rush.cooldown - el).toFixed(1) + ' 秒：' + left);
        assert(G.socket.connected && !G.kicked, '正常範圍內的狂按不該被踢');
        G.leave();
        return `狂按開火 2 秒（${sentF} 筆輸入）：${shots.length} 槍，最短間隔 ${Math.min(...gapsF)} tick；狂按技能 2.4 秒（${sentK} 筆）：超速 ${rush.length} 次、暴揍揮空 ${whiff.length} 次（間隔 ${gapsW.join('、')} tick），超速冷卻還剩 ${left.toFixed(1)} 秒`;
      });
    } finally { await srv.stop(); }

    await test('四個人在同一個 tick 同時出招：每一下傷害只算一次，同一個人不會同時被兩個人抓住，擊殺只算一次', async () => {
      const m = await main(), mp = m.port;
      const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), X = lane.x + 200, LY = lane.y;
      const LK = lo({ k: ['barrage', 'pound', 'rush'] });
      const P = [1, 2, 3, 4].map((i) => mk('同時' + i, mp));
      for (const b of P) { const r = await b.join({ mode: 'ffa', map: 'ruins', loadout: LK }); assert(r.ok && r.room === P[0].room, '加入失敗'); }
      await P[0].dbg({ cmd: 'match', limits: false });
      const log = stamp(P[0]);
      const FIST = W.FIST_SKILL_BASE;                                           // 拳頭技能的基準傷害 20（V0.3 起普通拳頭是 10，技能不變）
      for (const b of P) await b.weapon(WI.fists);                               // 技能跟著武器走：四個人都把拳頭拿在手上
      // 擺好位置 → 四個人的輸入在同一瞬間送出 → 等動作結束，回傳這段期間的事件與每個人最後的狀態
      async function round(pos, bit, waitMs, prep) {
        for (let attempt = 1; attempt <= 4; attempt++) {
          for (const b of P) await b.ready();
          for (let i = 0; i < 4; i++) await P[i].tp(pos[i][0], pos[i][1], pos[i][2]);
          if (prep) await prep();
          await sleep(200);
          for (const b of P) b.sending = false;                                 // 先停掉平常的輸入，讓伺服器的輸入佇列清空
          await sleep(170);
          const m0 = log.length;
          // 用每個人快照裡「已處理的輸入序號」確認這四筆輸入是在同一個 tick 被處理的
          const want = P.map((b) => b.seq + 1), ackT = [0, 0, 0, 0];
          const prevs = P.map((b, i) => { const prev = b.onSnap; b.onSnap = (s) => { if (prev) prev(s); if (!ackT[i] && s.me && s.me.a >= want[i]) ackT[i] = s.t; }; return prev; });
          pressNow(P.map((b, i) => [b, Array.isArray(bit) ? bit[i] : bit]));
          for (const b of P) b.sending = true;
          await sleep(waitMs);
          P.forEach((b, i) => { b.onSnap = prevs[i]; });
          const ev = log.slice(m0);
          const states = []; for (const b of P) states.push(await b.state());
          if (ackT.every((t) => t && t === ackT[0])) return { ev, states, attempt, tick: ackT[0] };
        }
        throw new Error('試了 4 次，四個人的動作都沒有落在同一個 tick');
      }
      // 每個人的生命變化必須和命中事件一筆一筆對得起來（沒有重複計算、沒有憑空的傷害）
      function ledger(res, init) {
        const hp = {}; P.forEach((b) => { hp[b.id] = init && init[b.id] !== undefined ? init[b.id] : 100; }); let total = 0;
        for (const x of res.ev) if (x.e[0] === 'hit' && x.e[8] === 1) {
          const v = x.e[1], want = Math.max(0, hp[v] - x.e[3]);
          assert(x.e[9] === want, '命中事件的剩餘生命對不起來：' + J(x.e) + '（應該是 ' + want + '）');
          total += hp[v] - want; hp[v] = want;
        }
        res.states.forEach((s) => assert((s.alive ? s.hp : 0) === hp[s.id], '#' + s.id + ' 的生命（' + s.hp + '）和命中事件加總（' + hp[s.id] + '）不一致'));
        return { hp, total };
      }
      const fsOf = (res, phase) => res.ev.filter((x) => x.e[0] === 'fs' && x.e[3] === phase).map((x) => x.e);
      const hitsBy = (res, a) => res.ev.filter((x) => x.e[0] === 'hit' && x.e[2] === a && x.e[8] === 1).map((x) => x.e);
      try {
        // (1) 圍成一圈，每個人同時對下一個人用「痛扁在地」：1→2、2→3、3→4、4→1
        const ring = [[X, LY - 8, 0], [X + 16, LY - 8, Math.PI / 2], [X + 16, LY + 8, Math.PI], [X, LY + 8, -Math.PI / 2]];
        let res = await round(ring, IN.SKILL2, 2500);
        let lg = ledger(res), starts = fsOf(res, 1);
        const victims = starts.map((e) => e[4]);
        assert(starts.length === 2 && new Set(victims).size === 2 && starts.every((e) => victims.indexOf(e[1]) < 0), '四個人互抓，應該只有兩組成立，而且抓人的不會同時被抓：' + J(starts));
        for (const s of starts) {
          const h = hitsBy(res, s[1]);
          assert(h.length === SKILLS.pound.hitTimes.length && h.every((e) => e[1] === s[4] && e[3] === FIST && e[7] === SKILLS.pound.w), '每一組應該剛好 4 拳、每拳 20：' + J(h));
        }
        assert(lg.total === 2 * 4 * FIST && P.filter((b) => lg.hp[b.id] === 100).length === 2, '總傷害應該是 160（兩個人各 80）：' + J(lg));
        const note1 = `圍圈互抓：成立 ${starts.length} 組（${starts.map((e) => '#' + e[1] + '→#' + e[4]).join('、')}），共 ${res.ev.filter((x) => x.e[0] === 'hit').length} 拳 ${lg.total} 傷害`;
        // (2) 兩個人同時抓同一個人（第四個人在旁邊對空氣出招）
        const two = [[X - 14, LY, 0], [X, LY, 0], [X + 14, LY, Math.PI], [X + 90, LY, 0]];
        res = await round(two, IN.SKILL2, 2500);
        lg = ledger(res); starts = fsOf(res, 1);
        const onV = starts.filter((e) => e[4] === P[1].id);
        assert(onV.length === 1 && starts.length === 1, '同一個人只能被一個人抓住：' + J(starts));
        assert(eq(fsOf(res, 0).map((e) => e[1]).sort(), [P[2].id, P[3].id].sort()), '沒抓到的兩個人應該是揮空，被抓住的人出不了招：' + J(fsOf(res, 0)));
        assert(lg.hp[P[1].id] === 100 - 4 * FIST && lg.total === 4 * FIST, '被抓的人應該只受到一組 4 拳 80 傷害：' + J(lg));
        const note2 = `兩人同時抓同一人：只有 #${onV[0][1]} 抓到，目標受到 ${lg.total} 傷害（不是 ${lg.total * 2}）`;
        // (3) 三個人同時用「超速」衝向同一個只剩 50 生命的人（每撞一下 60），他自己同時對空氣出招：誰倒下都只能算一次
        const rush = [[X - 40, LY, 0], [X, LY, Math.PI / 2], [X + 40, LY, Math.PI], [X + 28, LY + 13, Math.atan2(-13, -28)]];
        res = await round(rush, [IN.SKILL3, IN.SKILL2, IN.SKILL3, IN.SKILL3], 900, () => P[1].dbg({ cmd: 'hp', hp: 50 }));
        lg = ledger(res, { [P[1].id]: 50 });
        const dies = res.ev.filter((x) => x.e[0] === 'die').map((x) => x.e);
        assert(fsOf(res, 1).filter((e) => e[2] === 3).length === 3 && fsOf(res, 0).length === 1, '應該有三個超速和一個揮空：' + J(res.ev.filter((x) => x.e[0] === 'fs').map((x) => x.e)));
        for (const b of P) { const h = hitsBy(res, b.id).filter((e) => e[7] === SKILLS.rush.w); assert(h.length <= 1 && h.every((e) => e[3] === FIST * SKILLS.rush.damageMult), '#' + b.id + ' 的超速最多只能撞到一個人一次：' + J(h)); }
        assert(dies.length >= 1 && new Set(dies.map((e) => e[1])).size === dies.length, '應該有人倒下，而且每個人最多倒下一次：' + J(dies));
        const kills = sum(res.states, (s) => s.kills), deaths = sum(res.states, (s) => s.deaths);
        assert(kills === dies.length && deaths === dies.length && res.states.filter((s) => !s.alive).length === dies.length, '擊殺、死亡、倒下的人數應該一致：' + J([kills, deaths, dies.length]));
        for (const d of dies) {
          const i = res.ev.findIndex((x) => x.e === d);
          assert(!res.ev.slice(i + 1).some((x) => x.e[0] === 'hit' && x.e[1] === d[1]), '倒下之後不該再被算傷害：' + J(res.ev.map((x) => x.e)));
          assert(res.states.find((s) => s.id === d[2]).kills === dies.filter((e) => e[2] === d[2]).length, '擊殺數和擊倒事件對不起來');
        }
        const note3 = `三人同時超速衝向同一個 50 生命的人：${res.ev.filter((x) => x.e[0] === 'hit').length} 次命中、${dies.length} 人倒下、擊殺合計 ${kills}（每次命中的剩餘生命都對得起來）`;
        return `${note1}；${note2}；${note3}`;
      } finally { log.stop(); for (const b of P) b.sending = true; }
    });
  });

  // ================================================================== 十、負載
  await section(10, '十、負載：16 人滿房混戰（規格 16）', async () => {
    const srv = await main(), port = srv.port;
    const MAP = MAPS.byId.ruins, lane = H.finder(MAP).lane(330, true), LY = lane.y;
    const SECS = 8;
    const E = (h, b, x) => ({ h: h || null, b: b || null, x: x || null });
    // 16 個人、各種配置：連發槍、單發槍、近戰、拳頭技能（skill 角色把拳頭拿在手上放）、三種投擲物、各種裝備
    const ROLES = [
      ['auto', { p: 'rifle', s: 'fists', k: ['dragon', 'barrage', 'rush'], t: 'frag', e: E('helmet', 'light_vest', 'mobility') }],
      ['semi', { p: 'sniper', s: 'dagger', k: ['barrage', 'rush', 'dragon'], t: 'smoke', e: E('tac_helmet', 'heavy_vest', 'ammo_rig') }],
      ['throw', { p: 'pistol', s: 'fists', k: ['execute', 'dragon', 'pound'], t: 'frag', e: E(null, null, 'ammo_rig') }],
      ['auto', { p: 'lmg', s: 'bat', k: ['barrage', 'rush', 'dragon'], t: 'flash', e: E('helmet', 'heavy_vest', null) }],
      ['semi', { p: 'shotgun', s: 'fists', k: ['rush', 'pound', 'barrage'], t: 'frag', e: E(null, 'light_vest', 'mobility') }],
      ['throw', { p: 'smg', s: 'fists', k: ['execute', 'dragon', 'pound'], t: 'smoke', e: E('tac_helmet', null, null) }],
      ['melee', { p: 'pistol', s: 'katana', k: ['barrage', 'rush', 'dragon'], t: null, e: E('helmet', 'light_vest', 'mobility') }],
      ['skill', { p: 'pistol', s: 'fists', k: ['barrage', 'pound', 'rush'], t: 'frag', e: E(null, 'heavy_vest', null) }],
      ['skill', { p: 'revolver', s: 'fists', k: ['pound', 'rush', 'dragon'], t: 'flash', e: E('helmet', null, 'mobility') }],
      ['melee', { p: 'pistol', s: 'fireaxe', k: ['barrage', 'rush', 'dragon'], t: null, e: E(null, 'light_vest', null) }],
      ['throw', { p: 'pistol', s: 'fists', k: ['execute', 'dragon', 'pound'], t: 'flash', e: E('tac_helmet', 'light_vest', 'ammo_rig') }],
      ['semi', { p: 'revolver', s: 'machete', k: ['barrage', 'rush', 'dragon'], t: 'frag', e: E('helmet', 'light_vest', null) }],
      ['auto', { p: 'smg', s: 'fists', k: ['rush', 'execute', 'dragon'], t: 'smoke', e: E(null, null, 'mobility') }],
      ['melee', { p: 'pistol', s: 'bat', k: ['barrage', 'rush', 'dragon'], t: null, e: E('helmet', 'heavy_vest', null) }],
      ['semi', { p: 'pistol', s: 'polearm', k: ['barrage', 'rush', 'dragon'], t: 'frag', e: E(null, 'light_vest', 'ammo_rig') }],
      ['auto', { p: 'rifle', s: 'hammer', k: ['barrage', 'rush', 'dragon'], t: 'flash', e: E('tac_helmet', 'heavy_vest', 'mobility') }]
    ];
    const crowd = ROLES.map((r, i) => { const b = mk('負載' + (i < 9 ? '0' : '') + (i + 1), port); b.role = r[0]; b.lo = Object.assign({}, r[1], { c: 'default' }); return b; });

    await test(`16 個人在同一個自由混戰房用槍、近戰、技能、投擲物混戰 ${SECS} 秒：快照頻率穩定、沒有人卡進牆裡、戰績合理`, async () => {
      for (const b of crowd) { const r = await b.join({ mode: 'ffa', map: 'ruins', loadout: b.lo }); assert(r.ok && r.room === crowd[0].room && eq(r.loadout, b.lo), '加入失敗：' + J(r)); }
      assert(new Set(crowd.map((b) => b.id)).size === 16 && crowd[15].info.max === 16, '應該是 16 人滿房');
      const st0 = await H.getJson(port, '/api/status');
      assert(st0.rooms.some((r) => r.id === crowd[0].room && r.players === 16 && r.mode === 'ffa'), '房間狀態不對：' + J(st0.rooms));
      // 用測試指令把大家集中到同一條走道上（只有這一步用到測試指令），左半邊朝右、右半邊朝左
      for (const b of crowd) await b.ready();
      for (let i = 0; i < 16; i++) { const b = crowd[i]; b.side = i < 8 ? 1 : -1; await b.tp(lane.x + 22 + i * 19, LY + (i % 2 ? 6 : -4), b.side > 0 ? 0 : Math.PI); if (b.role === 'melee' || b.role === 'skill') b.socket.emit('w', b.info.slots[1]); }
      await sleep(450);
      // 每 100 ms 決定一次每個人要按什麼鍵（就像 16 個真人各打各的）
      const bad = [], seen = {}; let dies = 0, credited = 0, step = 0;
      for (const b of crowd) {
        b.clear(); b.wire = 0; b.first = 0; b.last = 0; b.hpBad = 0; b.cnt = 0;
        b.onSnap = (s) => {
          const t = performance.now(); if (!b.first) b.first = t; b.last = t; b.cnt++;
          b.wire += Buffer.byteLength(JSON.stringify(s)) + 8;                   // 快照的 JSON 位元組數＋Socket.IO 的封包外框（42["s",…]）
          const r = rowOf(s, b.id);
          if (r && (r[6] & FL.ALIVE) && (MAP.circleBlocked(r[1], r[2], R_P - 0.1) || r[1] < R_P || r[2] < R_P || r[1] > MAP.PW - R_P || r[2] > MAP.PH - R_P)) bad.push([b.id, r[1], r[2]]);
          for (const q of s.p) if (q[4] < 0 || q[4] > CFG.MAX_HP) b.hpBad++;
          if (s.me && (s.me.m < -1 || s.me.r < -1 || s.me.st < 0 || s.me.st > CFG.STAMINA_MAX + 0.01)) b.hpBad++;
          if (s.e) for (const e of s.e) { seen[e[0]] = (seen[e[0]] || 0) + 1; if (b === crowd[0] && e[0] === 'die') { dies++; if (e[2] && e[2] !== e[1]) credited++; } }
        };
      }
      const brain = setInterval(() => {
        step++;
        for (const b of crowd) {
          const tog = step % 2 ? IN.FIRE : 0, strafe = Math.floor(step / 5) % 2 ? IN.UP : IN.DOWN, fwd = b.side > 0 ? IN.RIGHT : IN.LEFT;
          b.aim = (b.side > 0 ? 0 : Math.PI) + Math.sin(step / 3 + b.id) * 0.12;
          if (b.me && b.me.m === 0) b.socket.emit('r');
          if (b.role === 'auto') b.bits = IN.FIRE | strafe;
          else if (b.role === 'semi') b.bits = tog | (step % 20 < 6 ? fwd | IN.SPRINT : 0);
          else if (b.role === 'melee') b.bits = tog | fwd;
          else if (b.role === 'throw') { b.bits = tog | strafe; if (step % 9 === 1) b.once |= IN.THROW; }
          else if (b.role === 'skill') { b.bits = tog | fwd; if (step % 12 === 2) b.once |= IN.SKILL; if (step % 12 === 6) b.once |= IN.SKILL2; if (step % 12 === 10) b.once |= IN.SKILL3; }
        }
      }, 100);
      await sleep(SECS * 1000);
      clearInterval(brain);
      for (const b of crowd) { b.bits = 0; b.once = 0; }
      const rates = crowd.map((b) => (b.cnt - 1) / ((b.last - b.first) / 1000)), kbs = crowd.map((b) => b.wire / ((b.last - b.first) / 1000) / 1024);
      for (const b of crowd) b.onSnap = null;
      await sleep(300);
      const minR = Math.min(...rates), maxR = Math.max(...rates), avgKb = sum(kbs, (k) => k) / 16, maxKb = Math.max(...kbs);
      assert(minR >= 28.5 && maxR <= 31.5, '每個人收到的快照頻率應該在 28.5–31.5 Hz：' + J(rates.map((r) => +r.toFixed(1))));
      assert(bad.length === 0, '有人卡進牆裡或跑到地圖外：' + J(bad.slice(0, 5)));
      assert(sum(crowd, (b) => b.hpBad) === 0, '快照裡出現不合理的數值（生命超出 0–100、彈藥或體力是負的）');
      const ro = crowd[0].roster, kills = sum(ro, (r) => r[2]), deaths = sum(ro, (r) => r[3]);
      assert(ro.length === 16 && kills <= deaths && deaths === dies && kills === credited, '戰績對不起來（擊殺 ' + kills + '、死亡 ' + deaths + '、擊倒事件 ' + dies + '／有擊殺者的 ' + credited + '）');
      assert(dies >= 1, '8 秒的近距離混戰應該有人倒下');
      for (const type of ['shot', 'sw', 'hit', 'fs', 'th', 'ex', 'rl']) assert(seen[type] > 0, '混戰中應該出現 ' + type + ' 事件：' + J(seen));
      assert(crowd.every((b) => b.socket.connected && !b.kicked), '有人在混戰中被斷線');
      const hz = await H.getJson(port, '/healthz'); assert(hz.ok && hz.players === 16, '伺服器狀態不對：' + J(hz));
      const cnt = (t) => Math.round((seen[t] || 0) / 16);
      return `快照 ${minR.toFixed(1)}–${maxR.toFixed(1)} Hz；每人下行平均 ${avgKb.toFixed(1)} KB/s（最多 ${maxKb.toFixed(1)}，未壓縮的 JSON 位元組）；擊殺 ${kills}、死亡 ${deaths}；每人平均看到 開槍 ${cnt('shot')}、揮擊 ${cnt('sw')}、命中 ${cnt('hit')}、拳頭技能 ${cnt('fs')}、投擲 ${cnt('th')}、爆炸 ${cnt('ex')} 次；沒有人卡牆`;
    });
  });

  // ================================================================== 收尾
  if (!want.length || servers.length) {
    group('收尾');
    await test('這次啟動的每一台伺服器都正常關閉，錯誤輸出（stderr）是空的', async () => {
      for (const b of bots) { try { b.leave(); } catch (e) { /* 忽略 */ } }
      await sleep(200);
      for (const s of servers) await s.stop();
      const noisy = servers.filter((s) => s.stderr), crashed = servers.filter((s) => s.code !== 0);
      assert(noisy.length === 0, '有伺服器印出錯誤：\n' + noisy.map((s) => '[' + s.label + '] ' + s.stderr).join('\n'));
      assert(crashed.length === 0, '有伺服器不是正常結束：' + J(crashed.map((s) => [s.label, s.code])));
      const left = fs.existsSync(H.OUT) ? fs.readdirSync(H.OUT).filter((f) => f.indexOf('systems-') === 0) : [];
      assert(left.length === 0, '測試用的資料庫檔案沒有清乾淨：' + J(left));
      return `${servers.length} 台伺服器（${servers.map((s) => s.label).join('、')}）：stderr 全空、結束代碼 0`;
    });
  }
  for (const s of servers) await s.stop();
  const noisy = servers.filter((s) => s.stderr);
  H.finish(noisy.length ? '伺服器錯誤輸出：\n' + noisy.map((s) => '[' + s.label + ']\n' + s.stderr).join('\n') : '');
})().catch(async (e) => {
  console.error('測試程式本身出錯：', e);
  for (const s of servers) { try { await s.stop(); } catch (e2) { /* 忽略 */ } }
  process.exit(2);
});
