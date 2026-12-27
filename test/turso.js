'use strict';
/*
 * PIXEL ARENA - 玩家資料存在 Turso（server/turso.js）
 *
 * 用 test/fake-turso.js（照公開規格寫的假 Turso），不會連到真的 Turso。真的那一邊用 npm run check:turso 檢查。
 *   執行： npm run test:turso
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const H = require('./harness.js');
const Fake = require('./fake-turso.js');
const { Store, METHODS } = require('../server/store.js');
const { TursoStore, fromEnv, splitSql, cleanUrl } = require('../server/turso.js');
const { assert, group, finish, sleep } = H;
// 一項最多 25 秒：卡住要當成失敗，不能一直等
const test = (name, fn) => H.test(name, () => { let t; return Promise.race([Promise.resolve().then(fn), new Promise((r, j) => { t = setTimeout(() => j(new Error('卡住了（超過 25 秒）')), 25000); })]).finally(() => clearTimeout(t)); });
const J = JSON.stringify, eq = (a, b) => J(a) === J(b);
const PORT = Number(process.env.TEST_PORT) || 4710;
const RETRY = [30, 60, 100];
const mk = (F, o) => new TursoStore(Object.assign({ url: F.url, token: F.token, retry: RETRY, timeout: 700 }, o));
const D = (pid, o) => Object.assign({ pid, mode: 'ffa', kills: 2, deaths: 1, bestStreak: 2, seconds: 30, match: 1, win: 0, weaponKills: { fists: 2 }, weaponUses: { fists: 5 } }, o);
const rejects = async (p, re, what) => { let e = null; try { await p; } catch (x) { e = x; } assert(e && re.test(e.message), what + '：' + (e ? e.message : '沒有出錯')); return e; };

(async () => {
  console.log('PIXEL ARENA 玩家資料存在 Turso 的測試（假的 Turso）');

  group('設定');
  await test('網址和權杖的檢查；PA_DB 有設就不連 Turso；錯誤訊息裡沒有權杖', async () => {
    assert(cleanUrl(' libsql://pa-me.turso.io ') === 'https://pa-me.turso.io' && cleanUrl('turso://a.turso.io/x') === 'https://a.turso.io', '網址轉換');
    for (const bad of ['http://a.turso.io', 'pa-me', 'ftp://a']) { let ok = false; try { cleanUrl(bad); } catch (e) { ok = true; } assert(ok, '應該拒絕：' + bad); }
    const env = { TURSO_DATABASE_URL: 'libsql://a.turso.io', TURSO_AUTH_TOKEN: 'secret-token' };
    assert(fromEnv(env, () => {}) instanceof TursoStore && fromEnv({}, () => {}) === null && fromEnv(Object.assign({ PA_DB: 'off' }, env), () => {}) === null, '該不該用 Turso');
    let msg = ''; try { fromEnv({ TURSO_DATABASE_URL: 'libsql://a.turso.io' }, () => {}); } catch (e) { msg = e.message; }
    assert(/TURSO_AUTH_TOKEN/.test(msg), '沒有權杖要說清楚：' + msg);
    const F = await Fake.start({ token: 'right' }), logs = [], s = mk(F, { token: 'wrong-secret', log: (m) => logs.push(m) });
    try {
      assert(await s.start() === false && s.enabled === false && /權杖/.test(s.reason), '權杖不對：' + s.reason);
      assert(!/wrong-secret/.test(J(logs) + s.reason), '紀錄裡有權杖');
    } finally { s.close(); await F.stop(); }
  });
  await test('Migration 檔拆成一句一句：註解拿掉、引號裡的分號不算', () => {
    assert(eq(splitSql("-- a; b\nCREATE TABLE t (x TEXT DEFAULT ';--'); -- 尾巴\nSELECT 1"), ["CREATE TABLE t (x TEXT DEFAULT ';--')", 'SELECT 1']), J(splitSql("-- a; b\nCREATE TABLE t (x TEXT DEFAULT ';--'); -- 尾巴\nSELECT 1")));
  });

  group('和本機檔案的結果一樣');
  await test('資料表的結構和本機的 SQLite 完全一樣；第二次連線不重跑；從舊版接著升級', async () => {
    const F = await Fake.start(), L = new Store({ file: ':memory:' });
    try {
      const a = mk(F, { upTo: 3 }); await a.connect();
      assert(a.version === 3 && a.applied.length === 3, '先到第 3 版：' + a.version);
      const b = mk(F); await b.connect();
      assert(b.version === L.version && b.applied.length === L.version - 3, '接著升級：' + J(b.applied));
      const c = mk(F); await c.connect();
      assert(c.applied.length === 0 && c.version === L.version, '不該重跑');
      const names = L.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((r) => r.name);
      for (const n of names) {
        const q = 'PRAGMA table_info(' + n + ')';
        assert(eq(L.db.prepare(q).all(), F.db.prepare(q).all()), n + ' 的欄位不一樣');
      }
      return names.length + ' 張表、第 ' + b.version + ' 版';
    } finally { L.close(); await F.stop(); }
  });
  await test('兩台伺服器同時啟動（部署的時候新舊會重疊）：都連得上，Migration 只做一次', async () => {
    const F = await Fake.start();
    try {
      const a = mk(F), b = mk(F);
      await Promise.all([a.connect(), b.connect()]);
      assert(a.enabled && b.enabled && a.version === b.version && a.applied.length + b.applied.length === a.version, J([a.applied, b.applied]));
    } finally { await F.stop(); }
  });
  await test('同一串操作在兩邊各做一次：玩家資料、配置、戰績、解鎖、排行榜、比賽紀錄都一樣', async () => {
    const F = await Fake.start(), L = new Store({ file: ':memory:' }), T = mk(F);
    try {
      await T.connect();
      const play = async (s) => {
        const out = [], a = await s.hello(null, null, "甲'; DROP TABLE players;--"), b = await s.hello('zz', 'zz', '乙');
        out.push(a.id, b.id, a.created);
        out.push(await s.addStats(D(a.id, { kills: 12, bestStreak: 6, win: 1 })));
        out.push(await s.addStats(D(b.id, { mode: 'zombie', kills: 40, wave: 7 })));
        out.push(await s.addStats(D(9999)));
        out.push((await s.saveLoadouts(a.id, [{ name: '一', data: { c: 'wendigo' } }, { name: '二', data: null }], 1)).loadouts);
        await s.useLoadout(a.id, 0); await s.useLoadout(a.id, 5); await s.touchName(b.id, '乙二');
        out.push(await s.loadoutAt(a.id, 0), await s.loadoutAt(a.id, 9));
        out.push(await s.setTitle(a.id, 'legend'), (await s.setTitle(a.id, 'streak5')).title);
        const again = await s.hello(a.pid, a.token, '甲二'), thief = await s.hello(a.pid, '0'.repeat(32), '小偷');
        out.push(again.id === a.id, again.created, thief.created);
        await s.recordMatch({ room: 'R1', mode: 'ffa', map: 'city', reason: 'score', duration: 60, winner: { pid: a.id, name: '甲' }, players: [{ name: '甲', kills: 12, deaths: 1 }], wave: 0 });
        await s.recordMatch({ room: 'R1', mode: 'zombie', map: 'city', reason: 'wiped', duration: 61, winner: null, players: [], wave: 7 });
        for (const id of [a.id, b.id]) out.push(Object.assign(await s.profile(id), { pid: '', createdAt: 0 }));
        for (const k of ['kills', 'kd', 'streak', 'wins', 'xp', 'wave', 'nope']) out.push(await s.leaderboard(k, 20));
        out.push((await s.recentMatches(8)).map((m) => Object.assign(m, { endedAt: 0 })), await s.profile(777));
        return out;
      };
      const l = await play(L), t = await play(T);
      l.forEach((x, i) => assert(eq(x, t[i]), '第 ' + i + ' 項不一樣：\n本機 ' + J(x) + '\nTurso ' + J(t[i])));
      return l.length + ' 個結果逐項相同';
    } finally { T.close(); L.close(); await F.stop(); }
  });

  await test('本機檔案有的方法 Turso 都要有（V0.56.0 漏了賭場的兩個，一進賭場整台伺服器就結束）', () => {
    const miss = METHODS.filter((m) => typeof TursoStore.prototype[m] !== 'function');
    assert(!miss.length, 'server/turso.js 少了：' + miss.join('、'));
    return METHODS.length + ' 個方法';
  });
  await test('賭場的會員資料：和本機檔案一樣；寫入時斷線、500、沒收到回應，最後都寫得進去', async () => {
    const F = await Fake.start(), L = new Store({ file: ':memory:' }), T = mk(F);
    try {
      await T.connect();
      const play = async (s) => {
        const id = (await s.hello(null, null, '甲')).id, out = [await s.casinoOf(id)];
        for (const d of [{ level: 3, credit: 1600, best: 230, total: 230 }, { level: 2, credit: 10, debt: 5, best: 1, total: -9, grudge: 1 }]) { await s.casinoSave(id, d); out.push(await s.casinoOf(id)); }
        return { id, out };
      };
      const l = await play(L), t = await play(T);
      assert(eq(l.out, t.out) && t.out[1].level === 3 && t.out[2].best === 230, '不一樣：\n本機 ' + J(l.out) + '\nTurso ' + J(t.out));
      F.faults.push('refuse', '500', 'lost'); await T.casinoSave(t.id, { level: 4, credit: 7 });
      const c = await T.casinoOf(t.id); assert(c.level === 4 && c.credit === 7, '故障之後：' + J(c));
    } finally { T.close(); L.close(); await F.stop(); }
  });

  group('網路出問題');
  await test('寫入時斷線、500、寫完了但沒收到回應：最後都剛好算一次', async () => {
    const F = await Fake.start(), T = mk(F);
    try {
      await T.connect(); const a = await T.hello(null, null, '甲');
      for (const f of [['refuse'], ['500'], ['lost'], ['refuse', 'refuse', 'refuse'], ['lost', 'lost', 'lost']]) {
        // addStats 的第一個請求是查玩家，第二個才是交易：故障分別放在兩個位置
        F.faults.push(...f); await T.addStats(D(a.id));
        const n = F.requests; const p = T.addStats(D(a.id)); while (F.requests === n) await sleep(1); F.faults.push(...f); await p;
      }
      const p = await T.profile(a.id);
      assert(p.kills === 20 && p.deaths === 10 && p.matches === 10 && p.weapons[0].uses === 50, '10 筆應該剛好算 10 次：' + J([p.kills, p.deaths, p.matches, p.weapons]));
      F.faults.push('lost'); await T.recordMatch({ room: 'R', mode: 'ffa', map: 'city', reason: 'time', duration: 1, winner: null, players: [] });
      assert((await T.recentMatches(8)).length === 1, '比賽紀錄重複了');
      F.faults.push('lost', 'lost'); const h = await T.hello(null, null, '乙').catch(() => null);
      const b = h || await T.hello(null, null, '乙'); assert(b.created && (await T.profile(b.id)).loadouts.length === 1, '建立玩家');
      return '10 筆戰績、1 筆比賽紀錄都剛好一次';
    } finally { T.close(); await F.stop(); }
  });
  await test('Turso 停了一陣子：寫入排隊、讀取回報失敗，恢復後依序補寫，一筆不少', async () => {
    const F = await Fake.start(), logs = [], T = mk(F, { log: (m) => logs.push(m) });
    try {
      await T.connect(); const a = await T.hello(null, null, '甲');
      logs.length = 0; F.down = true;
      const ps = []; for (let i = 0; i < 30; i++) ps.push(T.addStats(D(a.id, { kills: 1 })));
      await rejects(T.profile(a.id), /連不上/, '停機時讀取');
      await sleep(250); assert(T.queue.length === 30, '應該都還排著：' + T.queue.length);
      F.down = false; await Promise.all(ps);
      assert((await T.profile(a.id)).kills === 30, '補寫的數字不對');
      assert(logs.some((m) => /稍後重試/.test(m)) && logs.some((m) => /恢復/.test(m)) && logs.length < 6, '紀錄：' + J(logs));
      return '30 筆全部補上';
    } finally { T.close(); await F.stop(); }
  });
  await test('一筆寫不進去的資料（不是網路問題）只丟那一筆，不會卡住後面的；交易失敗什麼都沒留下', async () => {
    const F = await Fake.start(), T = mk(F);
    try {
      await T.connect(); const a = await T.hello(null, null, '甲');
      F.db.exec("CREATE TRIGGER no_bad BEFORE INSERT ON weapon_stats WHEN NEW.weapon = 'bad' BEGIN SELECT RAISE(ABORT, 'nope'); END");
      const bad = T.addStats(D(a.id, { weaponKills: { bad: 1 } })), good = T.addStats(D(a.id));
      await rejects(bad, /nope/, '壞掉的那一筆'); await good;
      const p = await T.profile(a.id); assert(p.kills === 2 && p.matches === 1, '壞掉的那一筆寫了一半：' + J([p.kills, p.matches]));
    } finally { T.close(); await F.stop(); }
  });
  await test('開機時連不上：先不保存，恢復後自己連上；不會建立本機的替代資料', async () => {
    const F = await Fake.start(), T = mk(F); F.down = true;
    try {
      assert(await T.start() === false && T.enabled === false, '應該是停用');
      F.down = false; for (let i = 0; i < 300 && !T.enabled; i++) await sleep(10);
      assert(T.enabled && T.version === 11, '沒有自己連上');
    } finally { T.close(); await F.stop(); }
  });
  await test('排行榜短時間內重複問只查一次（亂填排序也一樣）；有新戰績就重新查', async () => {
    const F = await Fake.start(), T = mk(F);
    try {
      await T.connect(); const a = await T.hello(null, null, '甲'); await T.addStats(D(a.id));
      const n = F.requests; for (let i = 0; i < 40; i++) await T.leaderboard('x' + i, 20);
      assert(F.requests - n === 1, '查了 ' + (F.requests - n) + ' 次');
      await T.addStats(D(a.id)); assert((await T.leaderboard('kills', 20))[0].kills === 4, '新的戰績沒有出現');
      const m = F.requests; await T.addStats(D(a.id, { kills: 0, deaths: 0, bestStreak: 0, seconds: 0, match: 0, weaponKills: {}, weaponUses: {} }));
      assert(F.requests === m, '沒有內容的統計不用送');
    } finally { T.close(); await F.stop(); }
  });

  group('真的把伺服器跑起來');
  const env = (F, o) => Object.assign({ PA_DB: undefined, TURSO_DATABASE_URL: F.url, TURSO_AUTH_TOKEN: F.token, PA_TEST_HOOKS: '1' }, o);
  await test('連線、存配置、加入、離開，換一台全新的伺服器（磁碟清空）之後資料還在', async () => {
    const F = await Fake.start(); F.delay = 40;
    const local = path.join(H.ROOT, 'data', 'pixel-arena.db'), had = fs.existsSync(local);
    let S = await H.startServer(PORT, env(F));
    try {
      const hz = await H.getJson(PORT, '/healthz'); assert(hz.db === true && hz.dbKind === 'turso' && hz.schema === 11, J(hz));
      const A = new H.Bot('甲', PORT); await A.connect();
      // hello 還沒回來就送 join：要等登入完成，這一場才有主人
      const ph = A.call('hello', { name: '甲' }), pj = A.call('join', { name: '甲', mode: 'ffa', map: 'city', loadout: { c: 'wendigo' }, slot: 0 });
      const h = await ph, j = await pj;
      assert(h.ok && h.created && j.ok, J([h.ok, j]));
      assert(j.loadout.c === h.profile.loadouts[0].data.c, '應該用資料庫裡第 1 組：' + J(j.loadout));
      const sv = await A.call('saveLoadouts', { list: [{ name: '我的', data: { c: 'wendigo' } }], active: 0 }); assert(sv.ok && sv.profile.loadouts[0].name === '我的', J(sv));
      await sleep(1200);
      const pr = await A.call('profile'); assert(pr.ok && pr.profile.playSeconds >= 1, '剛交出去的統計要讀得到：' + J(pr.profile && pr.profile.playSeconds));
      // 加入的途中就離開：不能留下沒有人的角色
      const B = new H.Bot('乙', PORT); await B.connect(); await B.call('hello', { name: '乙' });
      const bj = B.call('join', { name: '乙', mode: 'ffa', map: 'city', slot: 0 }), bl = B.call('leave');
      assert((await bj).ok === false && (await bl).ok, '離開了就不該加入成功');
      await sleep(150); assert((await H.getJson(PORT, '/healthz')).players === 1, '多了一個沒有人的角色');
      B.leave(); A.leave(); await sleep(400); await S.stop();
      S = await H.startServer(PORT, env(F));
      const C = new H.Bot('甲', PORT); await C.connect(); const r = await C.call('hello', { name: '甲', pid: h.pid, token: h.token });
      assert(r.ok && !r.created && r.profile.loadouts[0].name === '我的' && r.profile.playSeconds >= pr.profile.playSeconds, '重啟後資料不見了：' + J(r.created));
      C.leave();
      assert(fs.existsSync(local) === had, '不該建立本機的資料庫檔');
    } finally { await S.stop(); await F.stop(); }
  });
  await test('遊戲中 Turso 斷線：對戰照常、讀資料回報失敗、不會發新身分', async () => {
    const F = await Fake.start(), S = await H.startServer(PORT + 1, env(F));
    try {
      const A = new H.Bot('甲', PORT + 1); await A.connect(); const h = await A.call('hello', { name: '甲' });
      F.down = true;
      const again = await A.call('hello', { name: '甲', pid: h.pid, token: h.token }); assert(again.ok === false && !again.token, '斷線時不能發新身分：' + J(again));
      const j = await A.call('join', { name: '甲', mode: 'ffa', map: 'city', loadout: { c: 'wendigo' }, slot: 0 }); assert(j.ok && j.loadout.c === 'wendigo', '讀不到配置時用瀏覽器送來的：' + J(j));
      const b = await A.call('board', {}); assert(b.ok === false && b.db === true, J(b));
      const w = await H.getJson(PORT + 1, '/api/leaderboard'); assert(w.ok === false && w.db === true, J(w));
      const n = A.snapCount; await sleep(500); assert(A.snapCount > n + 5, '對戰停住了');
      A.leave();
    } finally { await S.stop(); await F.stop(); }
  });
  await test('登入之後進賭場、離開：伺服器還活著，別的房間的人沒有斷線', async () => {
    const F = await Fake.start(), S = await H.startServer(PORT + 3, env(F, { PA_TEST_CHARS: '1' }));
    try {
      const A = new H.Bot('甲', PORT + 3), B = new H.Bot('乙', PORT + 3);
      await A.connect(); await B.connect(); await A.call('hello', { name: '甲' }); await B.call('hello', { name: '乙' });
      assert((await A.call('join', { name: '甲', mode: 'ffa', map: 'city', slot: 0 })).ok, '甲加入自由混戰');
      const j = await B.call('join', { name: '乙', mode: 'casino', slot: 0 }); assert(j.ok, '乙進賭場：' + J(j.error));
      await sleep(600); assert((await B.call('leave')).ok, '乙離開賭場');
      const n = A.snapCount; await sleep(500); assert(A.snapCount > n + 5, '甲的對戰停住了');
      assert((await H.getJson(PORT + 3, '/healthz')).players === 1, '人數不對');
      A.leave(); B.leave();
    } finally { await S.stop(); await F.stop(); }
  });
  await test('關閉伺服器：還沒寫完的戰績寫完才結束', async () => {
    const F = await Fake.start();
    const e = Object.assign({}, process.env, env(F, { PORT: String(PORT + 2), LOG_LEVEL: 'silent' })); delete e.PA_DB;
    // Windows 沒有真的 SIGTERM，所以在伺服器自己的行程裡觸發
    const child = spawn(process.execPath, ['-e', "require('./server/index.js'); process.on('message', () => process.emit('SIGTERM'))"], { cwd: H.ROOT, env: e, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
    const exit = new Promise((r) => child.on('exit', r));
    try {
      for (let i = 0; i < 80; i++) { try { await H.getJson(PORT + 2, '/healthz'); break; } catch (x) { await sleep(100); } }
      const A = new H.Bot('甲', PORT + 2); await A.connect(); await A.call('hello', { name: '甲' });
      assert((await A.call('join', { name: '甲', mode: 'ffa', map: 'city', loadout: { c: 'wendigo' } })).ok, '加入'); await sleep(2200);
      F.down = true; child.send('stop'); await sleep(900); F.down = false;       // 關閉的當下 Turso 剛好斷線
      const code = await Promise.race([exit, sleep(9000).then(() => 'timeout')]); assert(code === 0, '結束代碼 ' + code);
      const s = F.db.prepare('SELECT play_seconds AS n FROM player_stats').get(); assert(s.n >= 2, '最後的統計沒有寫進去：' + s.n);
      A.leave(); return '遊玩 ' + s.n + ' 秒有存到';
    } finally { child.kill(); await F.stop(); }
  });
  await test('npm run check:turso：連得上會說可以用、測試玩家刪乾淨；權杖不對會說明白', async () => {
    const F = await Fake.start();
    const go = (token) => new Promise((r) => {
      const c = spawn(process.execPath, ['tools/check-turso.js'], { cwd: H.ROOT, env: Object.assign({}, process.env, { TURSO_DATABASE_URL: F.url, TURSO_AUTH_TOKEN: token }) });
      let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('exit', (code) => r({ code, out }));
    });
    try {
      const a = await go(F.token); assert(a.code === 0 && /可以用/.test(a.out), a.out);
      for (const t of ['players', 'player_stats', 'loadouts', 'unlocks', 'mode_stats', 'weapon_stats']) assert(F.db.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n === 0, t + ' 沒刪乾淨');
      const b = await go('bad-secret'); assert(b.code === 1 && /權杖/.test(b.out) && !/bad-secret/.test(b.out), b.out);
    } finally { await F.stop(); }
  });

  finish();
})();
