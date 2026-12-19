'use strict';
/*
 * PIXEL ARENA - 自動化實測
 *
 * 這支程式會真的把伺服器跑起來，再用多個「真正的 Socket.IO 連線」當玩家，
 * 一項一項測多人連線、移動、碰撞、九種武器、盾牌、蓄力技能（V0.3 起是炎龍貫拳）、死亡重生、防作弊與房間上限。
 * 沒有任何本地模擬玩家：每個機器人都和瀏覽器走同一條網路協定。
 *
 *   執行： npm test
 *   （可用 TEST_PORT 換連接埠，預設 3977）
 */
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const { io } = require('socket.io-client');
const { performance } = require('perf_hooks');
const CFG = require('../shared/config.js');
const { WEAPONS: W, SKILL, SKILLS } = require('../shared/weapons.js');
const MAP = require('../shared/map.js');

const IN = CFG.IN, FL = CFG.FL;
const PORT = parseInt(process.env.TEST_PORT, 10) || 3977;
const ROOT = path.join(__dirname, '..');
const STEP = 1000 / CFG.TICK_RATE;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0, failed = 0;
const failures = [];

function assert(cond, msg) { if (!cond) throw new Error(msg); }
function near(v, target, tol, what) { assert(Math.abs(v - target) <= tol, `${what}：預期約 ${target}（±${tol}），實際 ${Math.round(v * 100) / 100}`); }

async function test(name, fn) {
  const t0 = Date.now();
  try {
    const note = await fn();
    passed++;
    console.log(`  ✓ ${name}${note ? '　→ ' + note : ''}  (${Date.now() - t0} ms)`);
  } catch (e) {
    failed++; failures.push(name + '：' + e.message);
    console.log(`  ✗ ${name}\n      ${e.message}`);
  }
}
function group(title) { console.log('\n■ ' + title); }

// ---------------------------------------------------------------- 伺服器子行程
function startServer(port, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['server/index.js'], {
      cwd: ROOT, env: Object.assign({}, process.env, { PORT: String(port), LOG_LEVEL: 'silent', PA_TEST_CRIT: 'off', PA_DB: path.join(ROOT, 'test-output', 'v01-suite-' + port + '.db') }, env || {}), stdio: ['ignore', 'pipe', 'pipe']
    });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('exit', (code) => { if (code) reject(new Error('伺服器結束，代碼 ' + code + '\n' + err)); });
    const t0 = Date.now();
    (function poll() {
      getJson(port, '/healthz').then((j) => resolve({ child, port, stderr: () => err }), () => {
        if (Date.now() - t0 > 8000) reject(new Error('伺服器 8 秒內沒有啟動\n' + err)); else setTimeout(poll, 100);
      });
    })();
  });
}
function getJson(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
    }).on('error', reject);
  });
}
function getRaw(port, p) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port, path: p }, (res) => {
      let b = ''; res.on('data', (d) => { b += d; }); res.on('end', () => resolve({ status: res.statusCode, type: res.headers['content-type'] || '', body: b }));
    }).on('error', reject);
  });
}

// ---------------------------------------------------------------- 機器人玩家（真實連線）
class Bot {
  constructor(name, port) {
    this.name = name; this.port = port || PORT;
    this.bits = 0; this.once = 0; this.aim = 0; this.seq = 0;
    this.events = []; this.snap = null; this.me = null; this.roster = null; this.id = 0; this.room = '';
    this.snapCount = 0; this.bytes = 0; this.timer = null; this.sending = true;
  }
  connect() {
    return new Promise((resolve, reject) => {
      this.socket = io('http://127.0.0.1:' + this.port, { transports: ['websocket'], forceNew: true, reconnection: false });
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', reject);
      this.socket.on('s', (s) => {
        this.snap = s; this.me = s.me; this.snapCount++;
        if (this.measure) this.bytes += JSON.stringify(s).length;
        if (s.ro) this.roster = s.ro;
        if (s.e) for (const e of s.e) this.events.push(e);
      });
    });
  }
  async join() {
    if (!this.socket) await this.connect();
    const res = await new Promise((r) => this.socket.emit('join', { name: this.name }, r));
    if (res.ok) {
      this.id = res.id; this.room = res.room; this.joinName = res.name;
      // 和瀏覽器端一樣：依照時鐘固定每秒送 30 筆輸入（不靠 setInterval 的精度）
      const t0 = performance.now(); let sent = 0;
      this.timer = setInterval(() => {
        const due = Math.floor((performance.now() - t0) / STEP);
        if (due - sent > 3) sent = due - 3;
        while (sent < due) {
          sent++;
          if (!this.sending) continue;
          this.socket.emit('i', [++this.seq, this.bits | this.once, this.aim]);
          this.once = 0;
        }
      }, 5);
    }
    return res;
  }
  leave() { if (this.timer) clearInterval(this.timer); if (this.socket) this.socket.disconnect(); }
  dbg(d) { return new Promise((r) => this.socket.emit('dbg', d, r)); }
  async tp(x, y, aim) { this.aim = aim === undefined ? this.aim : aim; return this.dbg({ cmd: 'tp', x, y, aim: this.aim }); }
  state() { return this.dbg({ cmd: 'state' }); }
  reset() { return this.dbg({ cmd: 'reset' }); }
  async weapon(i) { this.socket.emit('w', i); await sleep(380); }      // 換武器後 0.3 秒才能攻擊
  async tap(bit) { this.once |= bit; await sleep(STEP * 2.5); }
  async hold(bits, ms) { this.bits |= bits; await sleep(ms); this.bits &= ~bits; }
  clear() { this.events.length = 0; }
  ev(type, f) { return this.events.filter((e) => e[0] === type && (!f || f(e))); }
  row(id) { return this.snap ? this.snap.p.find((r) => r[0] === (id || this.id)) : null; }
  flags(id) { const r = this.row(id); return r ? r[6] : 0; }
  async waitFor(pred, ms, what) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (pred()) return Date.now() - t0; await sleep(15); }
    throw new Error('等不到：' + what + '（' + ms + ' ms）');
  }
}

// ---------------------------------------------------------------- 在地圖上找測試用的位置
function boxFree(x0, y0, x1, y1) {
  for (const r of MAP.rects) if (r.x < x1 && r.x + r.w > x0 && r.y < y1 && r.y + r.h > y0) return false;
  return x0 > 8 && y0 > 8 && x1 < MAP.PW - 8 && y1 < MAP.PH - 8;
}
function findLane(len) {
  for (let y = 40; y < MAP.PH - 40; y += 8) for (let x = 40; x < MAP.PW - len - 40; x += 8) {
    if (boxFree(x - 16, y - 16, x + len + 16, y + 16)) return { x, y };
  }
  throw new Error('找不到夠長的空地');
}
function findThinWall() {       // 找一個左右兩邊都有空地的直立路障（會擋人也會擋子彈）
  for (let i = MAP.objStart; i < MAP.rects.length; i++) {
    const r = MAP.rects[i];
    if (r.w > 8 || r.h < 14) continue;
    const cy = r.y + r.h / 2;
    if (boxFree(r.x - 60, cy - 7, r.x, cy + 7) && boxFree(r.x + r.w, cy - 7, r.x + r.w + 60, cy + 7)) return { r, cy };
  }
  throw new Error('找不到可用的路障');
}
function supplySpot(i) {
  const s = MAP.supplies[i];
  for (const o of [[-13, 0], [13, 0], [0, -13], [0, 13]]) if (!MAP.circleBlocked(s.x + o[0], s.y + o[1], 5.5)) return { x: s.x + o[0], y: s.y + o[1] };
  throw new Error('補給箱旁邊沒有可站的位置');
}

// ================================================================= 主流程
(async function main() {
  console.log('PIXEL ARENA 實測（真實 Socket.IO 連線）');
  const lane = findLane(320), wall = findThinWall();
  const LX = lane.x, LY = lane.y;
  const srv = await startServer(PORT, { PA_TEST_HOOKS: '1' });
  const bots = [];
  const mk = (n, port) => { const b = new Bot(n, port); bots.push(b); return b; };
  const A = mk('阿爾法'), B = mk('貝塔'), C = mk('伽瑪');

  // 把 A 放在跑道左端面向右，B 放在右邊 d 像素處面向左；兩人狀態都重設
  async function duel(d, opts) {
    opts = opts || {};
    await A.reset(); await B.reset();
    A.bits = 0; B.bits = 0;
    await A.tp(LX + 20, LY, 0); await B.tp(LX + 20 + d, LY, opts.bAim === undefined ? Math.PI : opts.bAim);
    if (opts.bHp) await B.dbg({ cmd: 'hp', hp: opts.bHp });
    await C.reset(); await C.tp(LX + 20, LY + 200 > MAP.PH - 30 ? LY - 200 : LY + 200, 0).catch(() => {});
    await sleep(90);
    A.clear(); B.clear();
  }
  const hitsOn = (bot, id, w) => bot.ev('hit', (e) => e[1] === id && (w === undefined || e[7] === w));
  const sum = (arr) => arr.reduce((n, e) => n + e[3], 0);

  try {
    // ------------------------------------------------------------ 1
    group('第一階段：連線、移動、碰撞');
    await test('靜態檔案與健康檢查', async () => {
      const idx = await getRaw(PORT, '/'); assert(idx.status === 200 && /PIXEL ARENA/.test(idx.body), '首頁沒有回 200');
      for (const f of ['/js/game.js', '/js/net.js', '/js/render.js', '/js/effects.js', '/js/audio.js', '/js/input.js', '/js/hud.js', '/js/sprites.js', '/js/settings.js', '/css/style.css', '/shared/config.js', '/shared/weapons.js', '/shared/map.js', '/socket.io/socket.io.js']) {
        const r = await getRaw(PORT, f); assert(r.status === 200, f + ' 回應 ' + r.status);
      }
      const t = await getRaw(PORT, '/..%2f..%2fpackage.json'); assert(t.status === 403 || t.status === 404, '路徑穿越沒有被擋下');
      const s = await getRaw(PORT, '/../server/index.js'); assert(s.status !== 200 || !/require\(/.test(s.body), '伺服器原始碼被讀出來了');
      const h = await getJson(PORT, '/healthz'); assert(h.ok === true, 'healthz 不正常');
    });
    await test('三個客戶端加入同一個房間、互相看得到', async () => {
      const ra = await A.join(), rb = await B.join(), rc = await C.join();
      assert(ra.ok && rb.ok && rc.ok, '加入失敗');
      assert(ra.room === rb.room && rb.room === rc.room, '沒有進到同一個房間');
      assert(new Set([ra.id, rb.id, rc.id]).size === 3, '玩家編號重複');
      await A.waitFor(() => A.snap && A.snap.p.length === 3 && A.roster && A.roster.length === 3, 1500, 'A 收到三個人的快照');
      await C.waitFor(() => C.snap && C.snap.p.length === 3, 1500, 'C 收到三個人的快照');
      assert(A.roster.some((r) => r[1] === '貝塔'), '名單裡沒有貝塔');
      return `房間 ${ra.room}，編號 ${ra.id}/${rb.id}/${rc.id}`;
    });
    await test('暱稱會被清理（去掉 HTML 符號、限制 14 字）', async () => {
      const x = mk('<img src=x onerror=1>&"超長的名字一二三四五六七八九十');
      const r = await x.join();
      assert(r.ok, '加入失敗'); assert(!/[<>&"']/.test(r.name), '名字裡還有危險符號：' + r.name); assert(Array.from(r.name).length <= 14, '名字超過 14 字');
      const y = mk('   '); const r2 = await y.join(); assert(r2.ok && r2.name.length > 0, '空白名字沒有給預設名');
      x.leave(); y.leave(); await sleep(150);
      return `「${r.name}」「${r2.name}」`;
    });
    await test('走路速度 = 80 px/秒（伺服器算的位置）', async () => {
      await duel(250);
      const s0 = await A.state(); await A.hold(IN.RIGHT, 1000); await sleep(120); const s1 = await A.state();
      near(s1.x - s0.x, 80, 7, '1 秒位移');
      return `1 秒走了 ${(s1.x - s0.x).toFixed(1)} px`;
    });
    await test('Shift 衝刺 = 124 px/秒，會消耗體力', async () => {
      await duel(250);
      const s0 = await A.state(); await A.hold(IN.RIGHT | IN.SPRINT, 1000); await sleep(120); const s1 = await A.state();
      near(s1.x - s0.x, 124, 10, '1 秒位移'); assert(A.me.st < 80, '體力沒有下降：' + A.me.st);
      return `1 秒跑了 ${(s1.x - s0.x).toFixed(1)} px，體力剩 ${Math.round(A.me.st)}`;
    });
    await test('體力耗盡後不能再衝刺', async () => {
      await duel(300);
      await A.hold(IN.RIGHT | IN.SPRINT, 3200); const s0 = await A.state(); assert(A.me.ex === 1, '沒有進入力竭狀態');
      await A.tp(LX + 20, LY, 0); const p0 = await A.state();
      await A.hold(IN.RIGHT | IN.SPRINT, 500); await sleep(100); const p1 = await A.state();
      assert(p1.x - p0.x < 55, '力竭時還是跑得很快：' + (p1.x - p0.x));
      return `力竭時 0.5 秒只走 ${(p1.x - p0.x).toFixed(1)} px`;
    });
    await test('撞牆會被擋住（不能穿過障礙物）', async () => {
      await A.reset(); const r = wall.r;
      await A.tp(r.x - 30, wall.cy, 0); await A.hold(IN.RIGHT, 1000); await sleep(100);
      const s = await A.state();
      assert(s.x <= r.x - CFG.PLAYER_R + 0.05, '穿進障礙物了：x=' + s.x + '，障礙左緣=' + r.x);
      assert(s.x > r.x - CFG.PLAYER_R - 1.5, '沒有貼到障礙物：x=' + s.x);
      assert(!MAP.circleBlocked(s.x, s.y, CFG.PLAYER_R - 0.1), '玩家卡在障礙物裡');
      return `停在 x=${s.x.toFixed(2)}（障礙左緣 ${r.x}，玩家半徑 ${CFG.PLAYER_R}）`;
    });
    await test('走不出地圖邊界', async () => {
      await A.reset(); await A.tp(30, 30, 0); await A.hold(IN.LEFT | IN.UP | IN.SPRINT, 1200); await sleep(100);
      const s = await A.state(); assert(s.x >= CFG.PLAYER_R && s.y >= CFG.PLAYER_R, '跑出地圖了'); assert(!MAP.circleBlocked(s.x, s.y, CFG.PLAYER_R - 0.1), '卡進牆裡');
      return `停在 (${s.x.toFixed(1)}, ${s.y.toFixed(1)})`;
    });
    await test('防加速外掛：1 秒內灌 80 筆「往右走」，位移不會超過正常上限', async () => {
      await duel(300); A.sending = false; await sleep(80);
      const s0 = await A.state();
      for (let i = 0; i < 80; i++) A.socket.emit('i', [++A.seq, IN.RIGHT, 0]);
      await sleep(1000); const s1 = await A.state();
      A.sending = true;
      const d = s1.x - s0.x;
      assert(d < 36, '灌輸入可以走得比較快：' + d + ' px');      // 佇列上限 8 筆 + 額度 4 → 最多約 12 步 = 32 px
      return `80 筆輸入只生效 ${(d / (80 / 30)).toFixed(0)} 步（${d.toFixed(1)} px）`;
    });
    await test('防加速外掛：每秒送 90 筆輸入，1 秒還是只能走約 80 px', async () => {
      await duel(300); A.sending = false; await sleep(80);
      const s0 = await A.state();
      const t = setInterval(() => { for (let i = 0; i < 3; i++) A.socket.emit('i', [++A.seq, IN.RIGHT, 0]); }, STEP);
      await sleep(1000); clearInterval(t); const s1 = await A.state(); A.sending = true;
      assert(s1.x - s0.x < 96, '三倍輸入頻率可以加速：' + (s1.x - s0.x));
      return `三倍頻率 1 秒走了 ${(s1.x - s0.x).toFixed(1)} px`;
    });
    await test('亂送資料、假造傷害事件都沒有效果', async () => {
      await duel(100);
      const b0 = await B.state(), a0 = await A.state();
      const junk = [null, 'x', 123, {}, [], [1, 2], ['a', 'b', 'c'], [A.seq + 5, 99999, 0], [A.seq + 6, 1, NaN], [A.seq + 7, 1, 'aim'], [1.5, 1, 0], [-1, 1, 0], new Array(500).fill(1)];
      for (const j of junk) A.socket.emit('i', j);
      for (const j of [-1, 99, 'x', null, 2.5, {}]) A.socket.emit('w', j);
      A.socket.emit('hit', [B.id, 9999]); A.socket.emit('damage', { target: B.id, amount: 9999 }); A.socket.emit('die', B.id);
      A.socket.emit('s', { p: [[B.id, 0, 0, 0, 0, 0, 0]] }); A.socket.emit('hp', 99999); A.socket.emit('join', { name: '第二次加入' }, () => {});
      await sleep(300);
      const b1 = await B.state(), a1 = await A.state();
      assert(b1.hp === b0.hp && b1.alive, 'B 的生命被改了'); assert(a1.hp === a0.hp && a1.w === a0.w, 'A 的狀態被改了');
      assert(A.socket.connected, '伺服器把正常玩家斷線了');
      const h = await getJson(PORT, '/healthz'); assert(h.ok, '伺服器不正常');
    });

    // ------------------------------------------------------------ 2
    group('第二階段：遠程武器、傷害、死亡、重生');
    await test('手槍：半自動，一發 20，彈匣 12', async () => {
      await duel(100); await A.weapon(5); A.clear();
      await A.tap(IN.FIRE); await sleep(400);
      assert(A.ev('shot', (e) => e[1] === A.id).length === 1, '按一下應該只開一槍，實際 ' + A.ev('shot').length);
      const h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 20, '傷害不是 20：' + JSON.stringify(h));
      assert((await B.state()).hp === 80, 'B 的生命不是 80'); assert(A.me.m === 11, '彈匣不是 11：' + A.me.m);
      A.clear(); await A.hold(IN.FIRE, 900); await sleep(200);
      assert(A.ev('shot').length === 1, '半自動按住不放卻連發：' + A.ev('shot').length);
      return 'B 100 → 80，按住不放只會開一槍';
    });
    await test('手槍射速上限：連點 2 秒最多 10 發（冷卻 0.22 秒）', async () => {
      await duel(100, { bHp: 100000 }); A.clear();
      const t = setInterval(() => { A.once |= IN.FIRE; }, STEP * 2);        // 每秒點 15 下
      await sleep(2000); clearInterval(t); await sleep(300);
      const n = A.ev('shot').length; assert(n >= 7 && n <= 10, '2 秒內開了 ' + n + ' 槍');
      return `每秒點 15 下，2 秒只開了 ${n} 槍`;
    });
    await test('打光彈匣會自動裝填，備彈正確扣除', async () => {
      await duel(100, { bHp: 100000 }); await A.dbg({ cmd: 'ammo', mag: 3, res: 48 }); A.clear();
      const t = setInterval(() => { A.once |= IN.FIRE; }, STEP * 2);
      await A.waitFor(() => A.ev('rl').length === 1, 3000, '自動裝填');
      const shots = A.ev('shot').length; assert(shots === 3, '應該剛好開 3 槍，實際 ' + shots);
      await sleep(500); assert(A.ev('shot').length === 3, '裝填中還能開槍'); assert(A.flags() & FL.RELOAD, '沒有裝填中的狀態');
      clearInterval(t);
      await A.waitFor(() => A.me.m === 12, 1500, '裝填完成'); assert(A.me.r === 36, '備彈應為 36，實際 ' + A.me.r);
      return '3 發打完 → 裝填 1.1 秒 → 12 / 36';
    });
    await test('彈藥用完就不能再開火（防無限開火）', async () => {
      await duel(100, { bHp: 100000 }); await A.dbg({ cmd: 'ammo', mag: 2, res: 0 }); A.clear();
      const t = setInterval(() => { A.once |= IN.FIRE; }, STEP * 2);
      await sleep(2000); clearInterval(t);
      assert(A.ev('shot').length === 2, '沒子彈還開了 ' + A.ev('shot').length + ' 槍'); assert(A.ev('dry').length >= 1, '沒有空槍事件'); assert(A.me.m === 0 && A.me.r === 0, '彈藥數不對');
      return '2 發之後只剩空槍聲';
    });
    await test('按 R 手動裝填', async () => {
      await duel(100, { bHp: 100000 }); await A.dbg({ cmd: 'ammo', mag: 5, res: 20 }); A.clear();
      A.socket.emit('r'); await A.waitFor(() => A.ev('rl').length === 1, 500, '裝填事件');
      await A.waitFor(() => A.me.m === 12, 1600, '裝填完成'); assert(A.me.r === 13, '備彈應為 13，實際 ' + A.me.r);
      A.clear(); A.socket.emit('r'); await sleep(200); assert(A.ev('rl').length === 0, '彈匣滿了還能裝填');
    });
    await test('步槍：全自動，一發 15，每秒約 10 發，彈匣 30', async () => {
      await duel(100, { bHp: 100000 }); await A.weapon(6); A.clear();
      assert(A.me.m === 30, '彈匣不是 30');
      await A.hold(IN.FIRE, 1000); await sleep(300);
      const n = A.ev('shot').length, h = hitsOn(A, B.id, 6);
      assert(n >= 9 && n <= 11, '1 秒開了 ' + n + ' 槍'); assert(h.length >= n - 1 && h.every((e) => e[3] === 15), '傷害不是每發 15');
      assert(A.me.m === 30 - n, '彈匣沒有正確扣除');
      return `按住 1 秒開了 ${n} 槍，命中 ${h.length} 發`;
    });
    await test('狙擊步槍：一發 85，射速低（1.4 秒），彈匣 5', async () => {
      await duel(200, { bHp: 100 }); await A.weapon(7); A.clear();
      assert(A.me.m === 5, '彈匣不是 5');
      const t = setInterval(() => { A.once |= IN.FIRE; }, STEP * 2);
      await sleep(1250); const n1 = A.ev('shot').length; await sleep(500); clearInterval(t); const n2 = A.ev('shot').length;
      assert(n1 === 1, '1.25 秒內應該只有 1 發，實際 ' + n1); assert(n2 === 2, '1.75 秒內應該 2 發，實際 ' + n2);
      await A.waitFor(() => A.ev('die', (e) => e[1] === B.id).length === 1, 800, '兩發狙擊（170）擊倒 100 血的 B');
      const h = hitsOn(A, B.id, 7); assert(h[0][3] === 85, '傷害不是 85');
      return '第一發 85，第二發擊倒';
    });
    await B.waitFor(() => B.flags() & FL.ALIVE, 4000, 'B 重生');
    await test('霰彈槍：一次 8 顆彈丸，近距離高傷害，遠距離衰減，彈匣 6', async () => {
      await duel(28, { bHp: 100000 }); await A.weapon(8); A.clear();
      assert(A.me.m === 6, '彈匣不是 6');
      await A.tap(IN.FIRE); await sleep(400);
      const s = A.ev('shot'); assert(s.length === 1 && s[0][5].length === 16, '不是 8 顆彈丸');
      const close = sum(hitsOn(A, B.id, 8)), nClose = hitsOn(A, B.id, 8).length;
      assert(close >= 12 * 6, '近距離總傷害太低：' + close);
      await duel(140, { bHp: 100000 }); await sleep(600); A.clear();
      await A.tap(IN.FIRE); await sleep(600);
      const far = hitsOn(A, B.id, 8), farSum = sum(far);
      assert(far.every((e) => e[3] <= 5), '遠距離單顆傷害沒有衰減：' + JSON.stringify(far.map((e) => e[3])));
      assert(farSum < close / 3, '遠距離總傷害沒有明顯降低：' + farSum);
      await duel(190, { bHp: 100000 }); await sleep(600); A.clear();
      await A.tap(IN.FIRE); await sleep(700);
      assert(hitsOn(A, B.id, 8).length === 0, '超出射程 170 還打得到');
      return `28 px：${nClose} 顆共 ${close}；140 px：${far.length} 顆共 ${farSum}；190 px：打不到`;
    });
    await test('掩體會擋子彈', async () => {
      await A.reset(); await B.reset(); const r = wall.r;
      await A.tp(r.x - 20, wall.cy, 0); await B.tp(r.x + r.w + 20, wall.cy, Math.PI); await A.weapon(6); await sleep(80); A.clear();
      await A.hold(IN.FIRE, 600); await sleep(300);
      assert(A.ev('shot').length >= 5, '沒有開槍'); assert(hitsOn(A, B.id).length === 0, '子彈穿過掩體了');
      assert(A.ev('be', (e) => e[4] === 0).length >= 5, '沒有子彈撞牆事件'); assert((await B.state()).hp === 100, 'B 受傷了');
      return `${A.ev('shot').length} 發全部打在掩體上`;
    });
    await test('擊倒、擊殺 +1、排行榜即時更新', async () => {
      await duel(100); await A.weapon(5); A.clear();
      const k0 = A.roster.find((r) => r[0] === A.id)[2], d0 = A.roster.find((r) => r[0] === B.id)[3];
      const t = setInterval(() => { A.once |= IN.FIRE; }, STEP * 2);
      await A.waitFor(() => A.ev('die', (e) => e[1] === B.id).length === 1, 3000, 'B 被擊倒'); clearInterval(t);
      const die = A.ev('die')[0]; assert(die[2] === A.id && die[3] === 5, '擊殺者或武器不對');
      assert(hitsOn(A, B.id, 5).length === 5, '應該 5 發手槍（110）擊倒，實際 ' + hitsOn(A, B.id, 5).length);
      await A.waitFor(() => A.roster.find((r) => r[0] === A.id)[2] === k0 + 1, 500, '擊殺數 +1');
      // 第三人是另一條連線，同一份名單可能晚幾毫秒才到，所以也等一下再比（原本直接比，偶爾會搶在它收到之前）
      await C.waitFor(() => C.roster.find((r) => r[0] === B.id)[3] === d0 + 1, 500, '第三人看到的死亡數更新');
      assert(!(A.flags(B.id) & FL.ALIVE), 'B 還活著');
      return '5 發手槍擊倒，三個客戶端的名單都更新了';
    });
    await test('死亡時不能移動也不能開火，3 秒後重生、滿血、有無敵', async () => {
      const died = Date.now(); B.clear();
      const p0 = await B.state();
      B.bits = IN.RIGHT | IN.FIRE; await sleep(800); B.bits = 0;
      const p1 = await B.state(); assert(!p1.alive && p1.x === p0.x, '死亡時還能移動'); assert(B.ev('shot', (e) => e[1] === B.id).length === 0, '死亡時還能開槍');
      await B.waitFor(() => B.ev('spawn', (e) => e[1] === B.id).length === 1, 3500, '重生事件');
      const dt = (Date.now() - died) / 1000;
      assert(dt > 2.5 && dt < 3.5, '重生時間不是約 3 秒：' + dt.toFixed(2));
      await sleep(80); const s = await B.state();
      assert(s.alive && s.hp === 100 && s.invuln, '重生後狀態不對：' + JSON.stringify(s)); assert(B.flags() & FL.INVULN, '快照沒有無敵旗標');
      return `約 ${dt.toFixed(1)} 秒後重生`;
    });
    await test('重生無敵 2 秒內打不掉血，之後恢復正常', async () => {
      // 接續上一項：B 剛重生
      await A.tp(LX + 20, LY, 0); await B.tp(LX + 120, LY, Math.PI); await sleep(80); A.clear();
      await A.tap(IN.FIRE); await sleep(350);
      const h = hitsOn(A, B.id); assert(h.length === 1 && h[0][3] === 0 && h[0][8] === 3, '無敵時還是受傷了：' + JSON.stringify(h));
      assert((await B.state()).hp === 100, 'B 掉血了');
      await B.waitFor(() => !(B.flags() & FL.INVULN), 2500, '無敵結束'); A.clear();
      await A.tap(IN.FIRE); await sleep(350);
      assert((await B.state()).hp === 80, '無敵結束後打不到');
    });
    await test('重生後自己一開火，無敵立刻結束', async () => {
      await B.dbg({ cmd: 'hp', hp: 1 }); await A.reset(); await A.tp(LX + 20, LY, 0); await B.tp(LX + 120, LY, Math.PI); await sleep(60); B.clear();
      await A.tap(IN.FIRE);
      await B.waitFor(() => B.ev('spawn', (e) => e[1] === B.id).length === 1, 4000, 'B 重生'); await sleep(80);
      assert(B.flags() & FL.INVULN, '重生沒有無敵');
      await B.tap(IN.FIRE); await sleep(150);
      assert(!(B.flags() & FL.INVULN), '開火後還是無敵');
    });
    await test('重生點會避開敵人的直接視線', async () => {
      let n = 0;
      for (let i = 0; i < 3; i++) {
        await A.reset(); await B.reset(); await A.tp(LX + 20, LY, 0); await B.tp(LX + 120, LY, Math.PI); await B.dbg({ cmd: 'hp', hp: 1 }); await sleep(60); B.clear();
        await A.tap(IN.FIRE);
        await B.waitFor(() => B.ev('spawn', (e) => e[1] === B.id).length === 1, 4000, 'B 重生');
        const sp = B.ev('spawn', (e) => e[1] === B.id)[0], a = await A.state(), c = await C.state();
        for (const o of [a, c]) {
          const d = Math.hypot(o.x - sp[2], o.y - sp[3]);
          assert(d > 60, '重生在敵人旁邊（' + d.toFixed(0) + ' px）');
          assert(d >= 420 || !MAP.lineOfSight(sp[2], sp[3], o.x, o.y), '重生點直接暴露在敵人視線內');
        }
        n++;
      }
      return `連續 ${n} 次重生都不在敵人視線內`;
    });

    // ------------------------------------------------------------ 3
    group('第三階段：近戰武器');
    await test('球棍：30 傷害、明顯擊退', async () => {
      await duel(16, { bHp: 100000 }); await A.weapon(0); A.clear();
      const b0 = await B.state();
      await A.tap(IN.FIRE); await sleep(600);
      assert(A.ev('sw', (e) => e[1] === A.id && e[2] === 0).length === 1, '沒有揮擊事件');
      const h = hitsOn(A, B.id, 0); assert(h.length === 1 && h[0][3] === 30, '應該剛好命中一次 30：' + JSON.stringify(h));
      const b1 = await B.state(); assert(b1.x - b0.x > 18, '擊退距離太短：' + (b1.x - b0.x));
      return `擊退 ${(b1.x - b0.x).toFixed(1)} px`;
    });
    await test('武士刀：35 傷害、攻擊距離比球棍和匕首長', async () => {
      await duel(30, { bHp: 100000 }); await A.weapon(1); A.clear();
      await A.tap(IN.FIRE); await sleep(400);
      const h = hitsOn(A, B.id, 1); assert(h.length === 1 && h[0][3] === 35, '武士刀在 30 px 應該命中 35：' + JSON.stringify(h));
      await duel(30, { bHp: 100000 }); await A.weapon(0); A.clear(); await A.tap(IN.FIRE); await sleep(500);
      assert(hitsOn(A, B.id).length === 0, '球棍在 30 px 不應該打得到');
      await duel(30, { bHp: 100000 }); await A.weapon(2); A.clear(); await A.tap(IN.FIRE); await sleep(300);
      assert(hitsOn(A, B.id).length === 0, '匕首在 30 px 不應該打得到');
      return '30 px：武士刀打得到，球棍和匕首打不到';
    });
    await test('匕首：20 傷害、攻速極快、拿著不影響移動速度', async () => {
      await duel(12, { bHp: 100000 }); await A.weapon(2); A.clear();
      await A.hold(IN.FIRE, 1000); await sleep(200);
      const n = A.ev('sw', (e) => e[1] === A.id).length, h = hitsOn(A, B.id, 2);
      assert(n >= 6 && n <= 8, '1 秒揮了 ' + n + ' 次'); assert(h.length >= 3 && h.every((e) => e[3] === 20), '傷害不是 20');
      await duel(280); const s0 = await A.state(); await A.hold(IN.RIGHT | IN.FIRE, 1000); await sleep(120); const s1 = await A.state();
      near(s1.x - s0.x, 80, 7, '邊揮匕首邊走的位移');
      return `1 秒 ${n} 刀；邊揮邊走仍是 ${(s1.x - s0.x).toFixed(0)} px/秒`;
    });
    await test('砍刀：45 傷害、攻速慢', async () => {
      await duel(16, { bHp: 100000 }); await A.weapon(3); A.clear();
      await A.tap(IN.FIRE); await sleep(500);
      const h = hitsOn(A, B.id, 3); assert(h.length === 1 && h[0][3] === 45, '傷害不是 45：' + JSON.stringify(h));
      await duel(16, { bHp: 100000 }); A.clear(); await A.hold(IN.FIRE, 2000); await sleep(200);
      const n = A.ev('sw', (e) => e[1] === A.id).length; assert(n >= 2 && n <= 3, '2 秒揮了 ' + n + ' 次（冷卻 0.8 秒）');
      return `一刀 45；按住 2 秒只揮 ${n} 次`;
    });
    await test('一次揮擊對同一個目標只算一次傷害，可同時打到多人', async () => {
      await duel(16, { bHp: 100000 }); await C.reset(); await C.dbg({ cmd: 'hp', hp: 100000 }); await C.tp(LX + 20 + 14, LY + 9, Math.PI);
      await A.weapon(1); A.clear(); await A.tap(IN.FIRE); await sleep(500);
      const hb = hitsOn(A, B.id, 1), hc = hitsOn(A, C.id, 1);
      assert(hb.length === 1 && hc.length === 1, `一刀應該各命中一次，實際 B ${hb.length} 次、C ${hc.length} 次`);
      await C.reset();
      return '一刀同時砍到兩人，各 35';
    });
    await test('背對目標打不到', async () => {
      await duel(16, { bHp: 100000 }); await A.weapon(0); await A.tp(LX + 20, LY, Math.PI); await sleep(80); A.clear();
      await A.tap(IN.FIRE); await sleep(500);
      assert(A.ev('sw').length === 1 && hitsOn(A, B.id).length === 0, '背對也打得到');
    });
    await test('隔著掩體近戰打不到', async () => {
      await A.reset(); await B.reset(); await B.dbg({ cmd: 'hp', hp: 100000 }); const r = wall.r;
      await A.tp(r.x - 6, wall.cy, 0); await B.tp(r.x + r.w + 6, wall.cy, Math.PI); await A.weapon(1); await sleep(80); A.clear();
      const d = (r.x + r.w + 6) - (r.x - 6);
      await A.tap(IN.FIRE); await sleep(400);
      assert(A.ev('sw').length === 1 && hitsOn(A, B.id).length === 0, '隔著掩體還是砍得到');
      return `兩人相距 ${d} px（在武士刀範圍內），中間有路障`;
    });

    group('第三階段：防暴盾');
    await test('拿著盾走得比較慢，舉盾更慢', async () => {
      await duel(280); await A.weapon(4);
      let s0 = await A.state(); await A.hold(IN.RIGHT, 1000); await sleep(120); let s1 = await A.state();
      const v1 = s1.x - s0.x; near(v1, 80 * W[4].moveMult, 6, '持盾速度');
      await duel(280); s0 = await A.state(); await A.hold(IN.RIGHT | IN.ALT, 1000); await sleep(120); s1 = await A.state();
      const v2 = s1.x - s0.x; near(v2, 80 * W[4].braceMoveMult, 6, '舉盾速度');
      return `持盾 ${v1.toFixed(0)} px/秒，舉盾 ${v2.toFixed(0)} px/秒（徒手 80）`;
    });
    await test('正面被動防護：手槍 20 → 7', async () => {
      await duel(100, { bHp: 100 }); await B.weapon(4); await A.weapon(5); A.clear();
      await A.tap(IN.FIRE); await sleep(350);
      const h = hitsOn(A, B.id, 5), exp = Math.round(20 * W[4].passiveBullet);
      assert(h.length === 1 && h[0][3] === exp && h[0][8] === 2, `應為 ${exp} 且標記為被盾擋下：` + JSON.stringify(h));
      return `傷害 ${h[0][3]}`;
    });
    await test('右鍵舉盾：正面手槍完全擋下，狙擊只吃三成', async () => {
      await duel(100, { bHp: 100 }); B.bits = IN.ALT; await sleep(150); A.clear();
      assert(B.flags() & FL.BLOCK, '沒有舉盾狀態');
      await A.tap(IN.FIRE); await sleep(350);
      let h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 0 && h[0][8] === 2, '舉盾沒有擋下手槍：' + JSON.stringify(h));
      await A.weapon(7); A.clear(); await A.tap(IN.FIRE); await sleep(400);
      h = hitsOn(A, B.id, 7); const exp = Math.round(85 * W[4].braceSniper);
      assert(h.length === 1 && h[0][3] === exp, `狙擊應為 ${exp}：` + JSON.stringify(h));
      B.bits = 0;
      return `手槍 0、狙擊 ${exp}`;
    });
    await test('盾只保護正面：側面和背後照樣吃全額傷害', async () => {
      await duel(100, { bHp: 100, bAim: 0 }); B.bits = IN.ALT; await A.weapon(5); await sleep(100); A.clear();      // B 背對 A
      await A.tap(IN.FIRE); await sleep(350);
      let h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 20 && h[0][8] === 1, '背後應該全額 20：' + JSON.stringify(h));
      await B.tp(LX + 120, LY, Math.PI / 2); await sleep(100); A.clear();                                             // B 側對 A
      await A.tap(IN.FIRE); await sleep(350);
      h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 20, '側面應該全額 20：' + JSON.stringify(h));
      await B.tp(LX + 120, LY, Math.PI - 0.8); await sleep(100); A.clear();                                           // 斜 46 度：還在舉盾的 140 度扇形內
      await A.tap(IN.FIRE); await sleep(350);
      h = hitsOn(A, B.id, 5); assert(h.length === 1 && h[0][3] === 0, '46 度斜角應該還擋得住：' + JSON.stringify(h));
      B.bits = 0;
      return '背後 20、側面 20、正面斜 46 度擋下';
    });
    await test('舉盾擋近戰：武士刀 35 → 11', async () => {
      await duel(18, { bHp: 100 }); B.bits = IN.ALT; await A.weapon(1); A.clear();
      await A.tap(IN.FIRE); await sleep(400);
      const h = hitsOn(A, B.id, 1), exp = Math.round(35 * W[4].braceMelee); B.bits = 0;
      assert(h.length === 1 && h[0][3] === exp, `應為 ${exp}：` + JSON.stringify(h));
      return `傷害 ${exp}`;
    });
    await test('盾擊：15 傷害、擊退、短暫暈眩', async () => {
      await duel(16, { bHp: 100 }); await A.weapon(4); A.clear();
      const b0 = await B.state();
      await A.tap(IN.FIRE); await sleep(630);
      const h = hitsOn(A, B.id, 4); assert(h.length === 1, '盾擊沒有命中：' + JSON.stringify(h));
      const exp = Math.round(15 * W[4].passiveMelee);      // B 也拿著盾面向 A，所以被動減傷
      assert(h[0][3] === exp, `應為 ${exp}：` + h[0][3]);
      await B.weapon(5); await duel(16, { bHp: 100 }); A.clear(); const c0 = await B.state();
      await A.tap(IN.FIRE);
      let st2 = true; await A.waitFor(() => A.flags(B.id) & FL.STUN, 500, '盾擊暈眩旗標').catch(() => { st2 = false; });
      await sleep(450);
      const h2 = hitsOn(A, B.id, 4); assert(h2.length === 1 && h2[0][3] === 15, '對沒拿盾的人應為 15：' + JSON.stringify(h2));
      const c1 = await B.state(); assert(c1.x - c0.x > 12, '盾擊沒有擊退'); assert(st2, '盾擊沒有造成暈眩');
      return `對一般目標 15、擊退 ${(c1.x - c0.x).toFixed(0)} px、暈眩；對持盾目標 ${exp}`;
    });

    // ------------------------------------------------------------ 3b
    group('第三階段：蓄力技能（V0.3 拿掉碎顱猛擊，改測拳頭的炎龍貫拳）');
    const DR = SKILLS.dragon;
    await A.dbg({ cmd: 'skills', k: null });                             // V0.7：技能放在角色的格子；測試相容房的基礎體格三格都是空的
    await test('碎顱猛擊已經拿掉；技能格是空的時按技能鍵沒有反應（V0.7 起技能不跟著武器）', async () => {
      assert(SKILL === null && W[9].type === 'retired', '碎顱猛擊的設定還在');
      await duel(18, { bHp: 100 }); await A.weapon(5); A.clear();
      await A.hold(IN.SKILL, 1000); await sleep(700);
      assert(A.ev('sk', (e) => e[1] === A.id).length === 0 && hitsOn(A, B.id).length === 0, '空的技能格不該有技能');
      assert(A.me.ks.every((k) => !k), '技能列應該是空的：' + JSON.stringify(A.me.ks));
      await A.dbg({ cmd: 'skills', k: ['dragon', 'barrage', 'rush'] });   // 把保留下來的炎龍貫拳放進 Q
      await A.weapon(10); await sleep(100);
      assert(A.me.ks[0] === 'dragon', 'Q 應該是炎龍貫拳：' + JSON.stringify(A.me.ks));
    });
    await test('沒蓄夠就放開：不會發動，只有短冷卻', async () => {
      await duel(40, { bHp: 100 }); A.clear();
      await A.hold(IN.SKILL, 130); await sleep(300);
      const ph = A.ev('sk', (e) => e[1] === A.id).map((e) => e[2]);
      assert(ph.join() === '1,0', '事件順序應為 開始蓄力→取消：' + ph.join()); assert(hitsOn(A, B.id).length === 0, '沒蓄夠卻造成傷害');
      assert(A.me.cds[0] > 0.3 && A.me.cds[0] <= DR.cancelCooldown, '取消後的冷卻不對：' + A.me.cds[0]);
      return `取消後冷卻 ${A.me.cds[0].toFixed(1)} 秒`;
    });
    await test('蓄滿放開：往前直衝一拳，傷害 80、擊退', async () => {
      await duel(40, { bHp: 100 }); A.clear();
      const b0 = await B.state();
      A.bits = IN.SKILL;
      await A.waitFor(() => A.flags() & FL.CHARGED, 2000, '蓄力完成旗標'); assert(A.me.ch === 1, '蓄力進度不是 100%');
      A.bits = 0;
      await A.waitFor(() => hitsOn(A, B.id, DR.w).length === 1, 900, '炎龍貫拳命中');
      await sleep(700);
      const ph = A.ev('sk', (e) => e[1] === A.id).map((e) => e[2]);
      assert(ph.join() === '1,2', '事件順序應為 蓄力→出拳：' + ph.join());
      const h = hitsOn(A, B.id, DR.w); assert(h.length === 1 && h[0][3] === DR.damageMax && DR.damageMax === 80, '應該剛好命中一次 80：' + JSON.stringify(h));
      const b1 = await B.state(); assert(b1.hp === 20, 'B 的生命應為 20，實際 ' + b1.hp);
      assert(b1.x - b0.x > 20, '擊退太短：' + (b1.x - b0.x));
      return `B 100 → 20，擊退 ${(b1.x - b0.x).toFixed(0)} px`;
    });
    await test('冷卻 9 秒內不能再用（防無限技能），冷卻結束後可以', async () => {
      // 接續上一項：A 剛用過技能
      assert(A.me.cds[0] > 7 && A.me.cds[0] <= DR.cooldown, '冷卻應約 9 秒，實際 ' + A.me.cds[0]);
      A.clear(); await A.hold(IN.SKILL, 1100); await sleep(300);
      assert(A.ev('sk', (e) => e[1] === A.id).length === 0, '冷卻中還能發動技能');
      const t = setInterval(() => { A.once |= IN.SKILL; }, 100);             // 一直狂按也沒用
      await sleep(1500); clearInterval(t);
      assert(A.ev('sk', (e) => e[1] === A.id).length === 0, '狂按可以繞過冷卻');
      await A.waitFor(() => A.me.cds[0] === 0, 9000, '冷卻結束'); await sleep(100); A.clear();
      await A.hold(IN.SKILL, 200); await sleep(200);
      assert(A.ev('sk', (e) => e[1] === A.id && e[2] === 1).length === 1, '冷卻結束後不能用');
      return '冷卻中按住或連按都沒有反應；9 秒後可再次蓄力';
    });
    await test('換武器不會重置冷卻（冷卻跟著玩家走）', async () => {
      await duel(200); A.clear();
      await A.hold(IN.SKILL, 600); await sleep(600);
      const c0 = A.me.cds[0]; assert(c0 > 7, '炎龍貫拳應該在冷卻：' + c0);
      await A.weapon(5); await A.weapon(10); await sleep(100);
      const c1 = A.me.cds[0]; assert(c1 > 5.5 && c1 < c0, '換武器再換回來，冷卻應該照常倒數：' + c0 + ' → ' + c1);
      return `換手槍再換回拳頭：冷卻 ${c0.toFixed(1)} → ${c1.toFixed(1)} 秒`;
    });
    await test('蓄力時移動變慢、不能換武器', async () => {
      await duel(280); const w0 = await A.state();
      A.bits = IN.RIGHT; await sleep(1000); A.bits = 0; await sleep(120);
      const w1 = await A.state();
      await duel(280); const s0 = await A.state();
      A.bits = IN.SKILL | IN.RIGHT; await sleep(500);
      A.socket.emit('w', 5); await sleep(500);
      const s1 = await A.state(); A.bits = 0; await sleep(900);
      near((s1.x - s0.x) / (w1.x - w0.x), DR.chargeMoveMult, 0.12, '蓄力時的移動速度比例'); assert(s1.w === 10, '蓄力中換了武器');
      return `平常 ${(w1.x - w0.x).toFixed(0)} px/秒，蓄力中 ${(s1.x - s0.x).toFixed(0)} px/秒`;
    });
    await test('蓄力中被打暈會中斷', async () => {
      await duel(16); await B.weapon(0); await A.reset(); A.clear();
      A.bits = IN.SKILL; await sleep(250);
      await B.tap(IN.FIRE); await sleep(500); A.bits = 0;
      const ph = A.ev('sk', (e) => e[1] === A.id).map((e) => e[2]);
      assert(ph.join() === '1,0', '被球棍打中後蓄力應該中斷：' + ph.join());
      await B.weapon(5);
    });
    await test('按住不放最多蓄 3.2 秒就會自動出拳', async () => {
      await duel(200); A.clear(); const t0 = Date.now();
      A.bits = IN.SKILL;
      await A.waitFor(() => A.ev('sk', (e) => e[1] === A.id && e[2] === 2).length === 1, 5000, '自動發動'); A.bits = 0;
      const dt = (Date.now() - t0) / 1000; near(dt, DR.chargeTime + DR.maxHold, 0.35, '自動發動時間');
      await sleep(700);
      return `按住 ${dt.toFixed(1)} 秒後自動發動`;
    });
    await test('技能打盾牌：舉盾只能擋四成', async () => {
      await duel(40, { bHp: 100 }); await B.weapon(4); await A.reset(); B.bits = IN.ALT; await sleep(120); A.clear();
      await A.hold(IN.SKILL, 1400);
      await sleep(900); B.bits = 0; await B.weapon(5);
      const h = hitsOn(A, B.id, DR.w), exp = Math.round(DR.damageMax * W[4].braceSkill);
      assert(h.length === 1 && h[0][3] === exp, `應為 ${exp}：` + JSON.stringify(h));
      return `舉盾吃 ${exp}`;
    });
    await test('技能擊倒算擊殺', async () => {
      await duel(40, { bHp: 60 }); await A.reset(); A.clear();
      const k0 = A.roster.find((r) => r[0] === A.id)[2];
      await A.hold(IN.SKILL, 1400);
      await A.waitFor(() => A.ev('die', (e) => e[1] === B.id && e[2] === A.id && e[3] === DR.w).length === 1, 1500, '擊倒事件');
      await A.waitFor(() => A.roster.find((r) => r[0] === A.id)[2] === k0 + 1, 500, '擊殺數 +1');
      await B.waitFor(() => B.flags() & FL.ALIVE, 4000, 'B 重生');
    });
    await A.weapon(5);

    // ------------------------------------------------------------ 補給
    group('互動：補給箱（E）');
    await test('按 F（互動）補血 40、補滿備彈，同一箱要等一段時間才能再用', async () => {
      const sp = supplySpot(0);
      await A.reset(); await A.dbg({ cmd: 'supplies' }); await A.weapon(5); await A.dbg({ cmd: 'ammo', mag: 12, res: 3 }); await A.dbg({ cmd: 'hp', hp: 50 });
      await A.tp(sp.x, sp.y, 0); await sleep(100); A.clear();
      assert(A.snap.sp & 1, '補給箱一開始應該可用');
      A.socket.emit('u'); await A.waitFor(() => A.ev('pick', (e) => e[1] === A.id).length === 1, 500, '補給事件');
      await sleep(100); const s = await A.state();
      assert(s.hp === 90, '生命應為 90，實際 ' + s.hp); assert(A.me.r === 48, '備彈沒有補滿：' + A.me.r); assert(!(A.snap.sp & 1), '補給箱沒有進入冷卻');
      A.clear(); await A.dbg({ cmd: 'hp', hp: 50 }); A.socket.emit('u'); await sleep(200);
      assert(A.ev('pick').length === 0 && (await A.state()).hp === 50, '冷卻中的補給箱還能用');
      await A.tp(LX + 20, LY, 0); await A.dbg({ cmd: 'supplies' }); await sleep(60); A.clear(); A.socket.emit('u'); await sleep(200);
      assert(A.ev('pick').length === 0, '離補給箱很遠也能用');
      return '50 → 90，備彈 3 → 48';
    });

    // ------------------------------------------------------------ 5
    group('第五階段：房間、上限、斷線、負載');
    const crowd = [];
    await test('公開房間最多 16 人，第 17 人會進到新房間', async () => {
      for (let i = 0; i < 13; i++) { const b = mk('路人' + (i + 1)); const r = await b.join(); assert(r.ok && r.room === A.room, `第 ${i + 4} 人沒有進到同一房`); crowd.push(b); }
      await A.waitFor(() => A.snap.p.length === 16 && A.roster.length === 16, 1500, '16 人的快照');
      const x = mk('第十七人'); const r = await x.join();
      assert(r.ok && r.room !== A.room, '第 17 人擠進了已滿的房間');
      const h = await getJson(PORT, '/api/status');
      assert(h.rooms.length === 2 && h.rooms[0].players === 16 && h.rooms[1].players === 1, '房間人數不對：' + JSON.stringify(h.rooms));
      await sleep(200); assert(x.snap.p.length === 1, '新房間看到了別的房間的玩家');
      x.leave(); await sleep(200);
      const h2 = await getJson(PORT, '/api/status'); assert(h2.rooms.length === 1, '空房間沒有關閉');
      return `${A.room} 16/16，第 17 人進 ${r.room}；離開後空房自動關閉`;
    });
    await test('16 人同時移動開火 6 秒：伺服器維持每秒 30 次同步', async () => {
      const all = [A, B, C].concat(crowd);
      for (const b of all) await b.reset();
      // 16 個人排在同一條街上互打：每個人輪流拿九種武器，朝最近的活人瞄準、移動、開火或揮擊
      for (let i = 0; i < all.length; i++) { await all[i].tp(LX + 20 + i * 19, LY + (i % 2 ? 7 : -7), i % 2 ? Math.PI : 0); all[i].socket.emit('w', i % 9); }
      const dirs = [IN.UP, IN.DOWN, IN.LEFT, IN.RIGHT, IN.UP | IN.LEFT, IN.DOWN | IN.RIGHT, 0];
      const t = setInterval(() => {
        const rows = A.snap.p;
        for (const b of all) {
          const me = rows.find((r) => r[0] === b.id); if (!me) continue;
          let best = null, bd = 1e9;
          for (const r of rows) { if (r[0] === b.id || !(r[6] & FL.ALIVE)) continue; const d = Math.hypot(r[1] - me[1], r[2] - me[2]); if (d < bd) { bd = d; best = r; } }
          if (best) b.aim = Math.atan2(best[2] - me[2], best[1] - me[1]) + (Math.random() - 0.5) * 0.1;
          b.bits = dirs[Math.random() * dirs.length | 0] | (Math.random() < 0.8 ? IN.FIRE : 0) | (Math.random() < 0.3 ? IN.SPRINT : 0);
          if (Math.random() < 0.05) b.socket.emit('r');
        }
      }, 200);
      A.snapCount = 0; A.bytes = 0; A.measure = true; const t0 = Date.now(); A.clear();
      await sleep(6000);
      const sec = (Date.now() - t0) / 1000, rate = A.snapCount / sec, kb = A.bytes / sec / 1024; A.measure = false;
      clearInterval(t); for (const b of all) b.bits = 0;
      assert(rate > 28.5 && rate < 31.5, '同步頻率不是約 30 Hz：' + rate.toFixed(1));
      // V0.2：門檻從 50 改成 30。這項只是確認「混戰中看得到別人開火」，原本的 50 在 V0.1 上就很貼近實測值（約 62）；
      // V0.2 照規格調高了傷害，16 人亂戰死得比較快、能開的槍變少（實測 50～56），所以放寬門檻，檢查的內容不變。
      const shots = A.ev('shot').length; assert(shots > 30, '混戰中幾乎沒有開火事件');
      assert(A.ev('hit').length > 30 && A.ev('die').length >= 3 && A.ev('spawn').length >= 1, '混戰中沒有足夠的命中、擊倒或重生：' + shots + ' 次開火、' + A.ev('hit').length + ' 次命中、' + A.ev('die').length + ' 次擊倒、' + A.ev('spawn').length + ' 次重生');
      const ks = A.roster.reduce((n, r) => n + r[2], 0), ds = A.roster.reduce((n, r) => n + r[3], 0);
      assert(ks <= ds, '擊殺總數比死亡總數還多');
      for (const b of all) { const s = await b.state(); assert(!s.alive || !MAP.circleBlocked(s.x, s.y, CFG.PLAYER_R - 0.2), b.name + ' 卡進障礙物'); }
      return `每秒 ${rate.toFixed(1)} 次快照、每位玩家約 ${kb.toFixed(1)} KB/秒下行，6 秒內 ${shots} 次開火、${A.ev('hit').length} 次命中、${A.ev('die').length} 次擊倒`;
    });
    await test('玩家斷線：其他人會收到離開通知，名單和房間人數更新', async () => {
      const gone = crowd.pop(); A.clear(); const id = gone.id;
      gone.leave();
      await A.waitFor(() => A.ev('left', (e) => e[1] === id).length === 1, 1000, '離開事件');
      await A.waitFor(() => A.roster.length === 15 && A.snap.p.length === 15, 1000, '名單更新');
      const nb = mk('替補'); const r = await nb.join(); assert(r.ok && r.room === A.room, '空位沒有被補上'); crowd.push(nb);
      return '15 人 → 新玩家補上 → 16 人';
    });
    await test('灌爆訊息的連線會被伺服器踢掉，其他人不受影響', async () => {
      const bad = crowd.pop();
      let dropped = false; bad.socket.on('disconnect', () => { dropped = true; });
      for (let i = 0; i < 1500; i++) bad.socket.emit('r');
      await sleep(600); assert(dropped, '灌 1500 筆訊息沒有被斷線'); bad.leave();
      assert(A.socket.connected && (await getJson(PORT, '/healthz')).ok, '伺服器受影響了');
    });
    for (const b of crowd) b.leave();
    await sleep(200);

    group('設定與防護（另外啟動兩個伺服器實例）');
    await test('環境變數生效；伺服器滿了會拒絕加入；預設沒有測試後門', async () => {
      const s2 = await startServer(PORT + 1, { MAX_PLAYERS_PER_ROOM: '2', MAX_ROOMS: '1', PA_TEST_HOOKS: '' });
      try {
        const x = mk('甲', PORT + 1), y = mk('乙', PORT + 1), z = mk('丙', PORT + 1);
        const rx = await x.join(), ry = await y.join(), rz = await z.join();
        assert(rx.ok && ry.ok && rx.max === 2, 'MAX_PLAYERS_PER_ROOM 沒有生效'); assert(!rz.ok && /滿/.test(rz.error), '第三人應該被拒絕：' + JSON.stringify(rz));
        let answered = false; x.socket.emit('dbg', { cmd: 'hp', hp: 99999 }, () => { answered = true; });
        await sleep(400); assert(!answered, '正式模式下測試後門居然有回應');
        await x.waitFor(() => x.row() !== null, 1000, '快照'); assert(x.row()[4] === 100, '生命被改了');
        x.leave(); y.leave(); z.leave();
        return `每房 2 人、1 房：第三人收到「${rz.error}」`;
      } finally { s2.child.kill('SIGTERM'); }
    });
    await test('收到 SIGTERM 會通知玩家並正常關閉', async () => {
      const s3 = await startServer(PORT + 2, {});
      const x = mk('丁', PORT + 2); await x.join();
      let kicked = '', closed = false; x.socket.on('kick', (m) => { kicked = m; }); x.socket.on('disconnect', () => { closed = true; });
      const exited = new Promise((r) => s3.child.on('exit', (code) => r(code)));
      s3.child.kill('SIGTERM');
      const code = await Promise.race([exited, sleep(3000).then(() => 'timeout')]);
      assert(code === 0, '伺服器沒有正常結束：' + code); assert(kicked && closed, '玩家沒有收到關閉通知');
      x.leave();
    });
  } catch (e) {
    failed++; failures.push('測試流程中斷：' + e.message);
    console.log('\n測試流程中斷：' + (e.stack || e.message));
  } finally {
    for (const b of bots) b.leave();
    srv.child.kill('SIGTERM');
  }

  console.log(`\n結果：${passed} 項通過，${failed} 項失敗`);
  if (failures.length) { console.log('失敗項目：'); failures.forEach((f) => console.log('  - ' + f)); }
  if (srv.stderr()) console.log('伺服器錯誤輸出：\n' + srv.stderr());
  setTimeout(() => process.exit(failed ? 1 : 0), 300);
})().catch((e) => { console.error(e); process.exit(1); });
