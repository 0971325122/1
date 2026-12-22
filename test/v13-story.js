'use strict';
/*
 * PIXEL ARENA - 劇本模式（V0.13）的測試
 *
 * 大部分直接在這個行程裡開房間（server/room.js），用「會自己照著任務走的假玩家」把整段劇本從頭玩到尾；
 * 分房間、暗號、斷線重連那幾項另外開真的伺服器、用真的連線。
 *
 * 需求原文、演到某一刻每個人該看到什麼的對照表，都只留在本機的 docs/private/（不進 git；tools/story-text.js 的 local() 負責找）。
 * 這個檔案不寫劇情（它在公開的 repo 裡），對不上的時候請去看那兩個檔案。這台電腦沒有那些資料的話，要拿來比對的幾項會略過，其他照跑。
 *
 *   執行： npm run test:story
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const H = require('./harness.js');
const { test, skip, group, assert, near, finish, sleep, CFG, IN, ROOT } = H;
const CH = require('../shared/characters.js');
const MODES = require('../shared/modes.js');
const MAPS = require('../shared/maps.js');
const DATA = require('../shared/story.js');
const { Loadout } = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const { Nav } = require('../server/bots.js');
const { cleanOptions, SCRIPTS } = require('../server/story.js');
const TX = require('../server/story-winter-text.js');
const TEXT = require('../tools/story-text.js');

const PORT = +(process.env.TEST_PORT || 3977);
const T = CFG.TILE, R = CFG.PLAYER_R, TICK = CFG.TICK_RATE;
const J = JSON.stringify;
const wantFile = TEXT.local('劇本-長冬-測試對照表.json'), WANT = wantFile && JSON.parse(fs.readFileSync(wantFile, 'utf8'));
const testIf = (has, name, fn) => (has ? test(name, fn) : skip(name, '這台電腦沒有 docs/private/ 的資料'));      // 要拿本機資料比對的項目
const DEF = SCRIPTS.winter;
const panelIs = (sy, w) => !!sy && !!sy.pn && J(sy.pn.slice(0, 4)) === J(w);
const EMPTY = { c: 'vampire' };

// ---------------------------------------------------------------- 假玩家：看著自己那一份 sy，照任務、箭頭、提示去做
class View {
  constructor(room, name, o) {
    this.room = room; this.name = name; this.sy = null; this.seq = 0;
    this.lines = []; this.panels = []; this.tasks = []; this.scenes = []; this.ev = []; this.other = []; this.fulls = 0; this.ro = null; this.docs = [];
    this.blacks = []; this.done = {}; this.path = null; this.pi = 0; this.tx = 0; this.ty = 0; this.idle = false; this.skip = true;
    const me = this;
    this.sock = { id: 'sock-' + name + (o && o.tag || ''), emit(k, m) { if (k === 's') me.got(m); } };
    this.p = room.addPlayer(this.sock, name, Object.assign({ rk: 'rk-' + name, loadout: EMPTY }, o || {}));
  }
  got(m) {
    if (m.ro) this.ro = m.ro;
    if (m.sy) {
      const o = this.sy || {}, s = this.sy = m.sy; this.fulls++;
      if (s.sc !== o.sc) this.scenes.push(s.sc);
      if (s.ln && (!o.ln || o.ln[0] !== s.ln[0])) this.lines.push(s.ln);
      if (s.pn && J(s.pn) !== J(o.pn)) this.panels.push({ pn: s.pn, sy: s, t: this.room.story.clock });
      if (s.tk && J(s.tk) !== J(o.tk)) this.tasks.push(s.tk);
      if (s.dc && J(s.dc) !== J(o.dc)) this.docs.push(s.dc);
      if (s.bg && J(s.bg) !== J(o.bg)) this.blacks.push({ bg: s.bg, t: this.room.story.clock });
    }
    if (m.e) for (const e of m.e) (e[0] === 'sy' ? this.ev : this.other).push(e[0] === 'sy' ? Object.assign(e.slice(), { t: this.room.story.clock, hu: this.sy && this.sy.hu }) : e);
  }
  input(bits, aim) { this.room.onInput(this.p, [++this.seq, bits, aim === undefined ? this.p.aim : aim, 60]); }
  dirBits(a) { let b = 0; if (Math.cos(a) > 0.38) b |= IN.RIGHT; if (Math.cos(a) < -0.38) b |= IN.LEFT; if (Math.sin(a) > 0.38) b |= IN.DOWN; if (Math.sin(a) < -0.38) b |= IN.UP; return b; }
  go(x, y) {
    const p = this.p;
    if (!this.path || this.tx !== x || this.ty !== y || this.pi >= this.path.length || this.room.tick % 60 === 0) { this.path = new Nav(this.room.map).find(p.x, p.y, x, y, 12000) || [x, y]; this.pi = 0; this.tx = x; this.ty = y; }
    while (this.pi < this.path.length - 2 && Math.hypot(this.path[this.pi] - p.x, this.path[this.pi + 1] - p.y) < 6) this.pi += 2;
    const a = Math.atan2(this.path[this.pi + 1] - p.y, this.path[this.pi] - p.x);
    this.input(this.dirBits(a) | IN.SPRINT, a);
  }
  // 這一刻要做什麼
  act() {
    const s = this.sy, room = this.room, tick = room.tick, p = this.p;
    if (!s || this.idle) { this.input(0); return; }
    if (this.skip && s.ln && s.lk) { if (tick % 20 === 0) room.onUse(p); this.input(0); return; }
    if (s.dc) { if (tick % 20 === 0) room.onUse(p); this.input(0); return; }
    if (s.as) { if (tick % 20 === 0) room.onUse(p); this.input(0); return; }
    if (s.lk || s.wk) { this.input(0); return; }
    const again = q => q[4] === '添柴' || q[4] === '搬柴';
    const pr = (s.pr || []).filter(q => q[2] !== null && q[0] !== 'ledger' && q[0] !== 'carving' && (again(q) || !this.done[q[0]]));
    const hit = pr.find(q => Math.hypot(q[1] - p.x, q[2] - p.y) <= q[3] - 2);
    if (hit) { if (tick % 10 === 0) { room.onUse(p); this.done[hit[0]] = 1; } this.input(0); return; }
    if (s.al) {
      const foe = room.story.body('foe');
      if (foe && foe.alive) {
        const a = Math.atan2(foe.y - p.y, foe.x - p.x), d = Math.hypot(foe.x - p.x, foe.y - p.y);
        this.input((s.al & IN.FIRE ? IN.FIRE : IN.ALT) | (d > 30 ? this.dirBits(a) : 0), a); return;
      }
    }
    let to = null, bd = Infinity;
    for (const q of pr) { const d = Math.hypot(q[1] - p.x, q[2] - p.y); if (d < bd) { bd = d; to = [q[1], q[2]]; } }
    if (!to && s.go && s.go.length) { const q = s.go[0], e = q.length === 1 ? room.byId.get(q[0]) : null; to = e ? [e.x, e.y] : q; if (Math.hypot(to[0] - p.x, to[1] - p.y) < 26) to = null; }
    if (to) this.go(to[0], to[1]); else this.input(0);
  }
}
function mk(seats, at, o) { return new Room('t', Object.assign({ mode: 'story', story: Object.assign({ script: 'winter', seats, at }, (o && o.story) || {}), maxPlayers: seats, testHooks: true, hooks: {} }, (o && o.room) || {})); }
function start(seats, at, o) {
  const room = mk(seats, at, o), v = [new View(room, '甲')];
  if (seats > 1) v.push(new View(room, '乙'));
  room.step(); room.broadcast();
  return { room, v, a: v[0], b: v[1], st: room.story };
}
function tick(g, each) {
  for (const v of g.v) if (!v.p.gone && g.room.players.get(v.sock.id) === v.p) v.act();
  if (each) each();
  g.room.step(); g.room.broadcast();
  const bad = g.st.cos.find(h => h.failed); if (bad) throw bad.failed;
}
// 一直玩到條件成立；回傳花了幾秒（遊戲時間），超過就算失敗
function until(g, f, sec, what, each) {
  for (let i = 0; i < sec * TICK; i++) { if (f()) return i / TICK; tick(g, each); }
  throw new Error('等不到：' + what + '（' + sec + ' 秒；現在 ' + g.a.sy.sc + ' ' + J(g.a.sy.tk || null) + '）');
}
const wait = (g, sec, each) => { for (let i = 0; i < sec * TICK; i++) tick(g, each); };
const ended = v => v.sy && v.sy.nd;
let simSrc = null; const SIM = () => { if (!simSrc) { const b = require('../tools/solo-bundle.js').bundle(ROOT); simSrc = typeof b === 'string' ? b : b.code || b.source || b.js; } return simSrc; };
const near2 = (p, x, y, d) => Math.hypot(p.x - x, p.y - y) <= d;

// 把「可以走到的地方」全部淹一遍（半徑 = 玩家的大小），每 4 px 一格
function flood(map, x0, y0) {
  const S = 4, W = Math.floor(map.PW / S), HH = Math.floor(map.PH / S), seen = new Uint8Array(W * HH), q = [[Math.round(x0 / S), Math.round(y0 / S)]];
  seen[q[0][1] * W + q[0][0]] = 1;
  while (q.length) {
    const [x, y] = q.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy; if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= HH - 1 || seen[ny * W + nx]) continue;
      if (map.circleBlocked(nx * S, ny * S, R)) continue;
      seen[ny * W + nx] = 1; q.push([nx, ny]);
    }
  }
  return { near: (x, y, d) => { const n = Math.ceil((d || 0) / S), cx = Math.round(x / S), cy = Math.round(y / S); for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) if (Math.hypot(i, j) <= n + 0.01 && seen[(cy + j) * W + cx + i]) return true; return false; } };
}

(async () => {
  console.log('PIXEL ARENA 劇本模式測試');

  // ================================================================== 設定檔與地圖
  group('設定檔與地圖');
  await test('模式清單最後多一個「劇本」，其他模式的順序沒動；有自己的地圖和角色、沒有勝負、地上沒有東西', () => {
    const M = MODES.get('story'), v = CFG.VERSION.split('.').map(Number);
    assert(v[0] > 0 || v[1] >= 13, '版本：' + CFG.VERSION);
    assert(MODES.order.join() === 'ffa,timed,melee,highdmg,zombie,boss,story', '模式清單：' + MODES.order);
    assert(M.name === '劇本' && M.story && M.coop && !M.pickups && !M.timeLimit && !M.scoreLimit && !M.rotateMap, J(M));
    const s = DATA.get('winter');
    assert(s && s.name === '長冬' && s.map === 'pass' && DATA.ORDER.join() === 'winter', '劇本清單');
    assert(s.scenes.map(x => x.id).join() === 'morning,patrol,supper,night,wake' && DEF.scenes.join() === s.scenes.map(x => x.id).join(), '場景：' + J(s.scenes));
    return s.scenes.map(x => x.name).join('、');
  });
  await test('劇本的角色加在清單最後（編號 18 ~ 27），選單、圖鑑、配置都選不到；前面的編號沒動', () => {
    const ids = CH.list.slice(18, 28).map(c => c.id);
    assert(ids.join() === 'st_shield,st_recruit,st_commander,st_veteran,st_cook,st_medic,st_guard1,st_guard2,st_guard3,st_foe', ids.join());
    assert(CH.at(17).id === 'succubus' && CH.at(16).id === 'dullahan' && CH.at(3).id === 'wendigo', '前面的編號');
    for (const id of ids) { const c = CH.get(id); assert(c.npc && !CH.allowed(id) && !CH.allowed(id, true) && !CH.visible(true).includes(c), id + ' 不應該選得到'); assert(Loadout.normalize({ c: id }, { testChars: true }).c !== id, id + ' 配置裡拿得到'); assert(!c.skills || c.skills.every(k => !k), id + ' 有技能'); }
    const a = CH.get('st_shield'), w = CH.get('wendigo');
    assert(a.stats.hp === w.stats.hp && a.stats.speed === w.stats.speed && a.weapons.join() === w.weapons.join(), '主角的數值和武器沿用既有的角色');
    return ids.length + ' 個';
  });
  await test('劇本的地圖約 70 × 46 格，不在對戰地圖的清單裡（不輪替、選不到），沒有重生點、補給、物品；每次拿到的都是各自一份', () => {
    assert(MAPS.list.length === 5 && MAPS.order.indexOf('pass') < 0 && !MAPS.byId.pass, '不能混進對戰地圖');
    const m = MAPS.get('pass'), a = MAPS.fresh('pass'), b = MAPS.fresh('pass');
    assert(m.id === 'pass' && m.W === 70 && m.H === 46 && !m.supplies.length && !m.items.length, [m.W, m.H].join('×'));
    a.setDoor('mess', true);
    assert(a.door('mess').open && !b.door('mess').open && a !== b, '門的狀態各自獨立');
    assert(MAPS.list.every(x => x.doors.length === 0 && x.doorBits() === 0), '對戰地圖沒有門');
    assert(MAPS.fresh('nope') === null && MAPS.get('nope') === MAPS.list[0], '查不到的地圖照舊');
    const z = m.zones.map(q => q.id); for (const id of ['cmd', 'mess', 'kitchen', 'store', 'dorm', 'med', 'stable', 'square', 'west']) assert(z.indexOf(id) >= 0, '少了 ' + id);
    return a.doors.length + ' 個可以開關的東西、' + z.length + ' 個區域';
  });
  await test('所有區域走得通：門全開的時候，從廣場走得到每一個房間、西牆、兩道大門外面；第一天馬廄被雪堵住', () => {
    const m = MAPS.fresh('pass'), sq = [34 * T, 20 * T];
    for (const d of m.doors) m.setDoor(d.id, true);
    let f = flood(m, sq[0], sq[1]);
    for (const z of m.zones) { let ok = 0; for (let y = z.y + 8; y < z.y + z.h; y += 8) for (let x = z.x + 8; x < z.x + z.w; x += 8) if (f.near(x, y, 0)) ok++; assert(ok >= 6, z.id + ' 走不進去（' + ok + '）'); }
    for (const d of m.doors) assert(f.near(d.x + d.w / 2, d.y + d.h / 2, 4), d.id + ' 開了也過不去');
    // 沒有被圍死的地板：每一格走得到的地磚都和廣場連在一起
    const open = '.:_,+c=gsht w'; let lost = [];
    for (let y = 1; y < m.H - 1; y++) for (let x = 1; x < m.W - 1; x++) { const c = m.tiles[y][x]; if (open.indexOf(c) < 0 || c === ' ') continue; const px = x * T + 8, py = y * T + 8; if (!m.circleBlocked(px, py, R) && !f.near(px, py, 4)) lost.push(x + ',' + y); }
    assert(lost.length === 0, '走不到的地板：' + lost.slice(0, 12).join(' '));
    for (const id of ['drift', 'stable']) m.setDoor(id, false);
    f = flood(m, sq[0], sq[1]);
    const st = m.zones.find(z => z.id === 'stable');
    for (let y = st.y + 24; y < st.y + st.h - 24; y += 8) for (let x = st.x + 24; x < st.x + st.w - 24; x += 8) assert(!f.near(x, y, 0), '雪堵著的時候不應該進得去');
    return '門全開時沒有走不到的地板';
  });

  // ================================================================== 文字
  group('對白與文件');
  await testIf(TEXT.SRC, '要用的句子都是從需求原文取出來的，和原文一字不差；沒有把給製作端看的標記帶出來', () => {
    const src = fs.readFileSync(TEXT.SRC, 'utf8'), now = fs.readFileSync(TEXT.OUT, 'utf8').replace(/\r\n/g, '\n');
    assert(TEXT.render(TEXT.build()) === now, 'server/story-winter-text.js 和原文不一致，請跑 node tools/story-text.js');
    const r = spawnSync(process.execPath, [path.join(ROOT, 'tools', 'story-text.js'), '--check'], { encoding: 'utf8' });
    assert(r.status === 0, r.stderr);
    let n = 0;
    for (const k of Object.keys(TX)) { const t = typeof TX[k] === 'string' ? TX[k] : TX[k].text; assert(t.length > 1 && src.indexOf(t) >= 0, k + ' 不在原文裡'); assert(!/[[\]]/.test(t), k + ' 有方括號'); n++; }
    // 演出那個檔案裡沒有重打一份（每一句只出現在產生出來的檔案）
    const play = fs.readFileSync(path.join(ROOT, 'server', 'story-winter.js'), 'utf8');
    for (const k of Object.keys(TX)) { const t = typeof TX[k] === 'string' ? TX[k] : TX[k].text; assert(t.length < 5 || play.indexOf(t) < 0, k + ' 在演出的檔案裡重打了一次'); }
    return n + ' 句';
  });
  await test('製作用的資料只留在本機：git 沒有收進去，忽略規則也擋著', () => {
    const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' }), r = git('ls-files', '--', 'docs/private', 'docs/story');
    if (r.error || r.status !== 0) return '這裡不是 git 的資料夾，沒有檢查';
    assert(!r.stdout.trim(), '進了 git：' + r.stdout.trim().split('\n').join('、'));
    assert(git('check-ignore', '-q', 'docs/private/x.md').status === 0, 'docs/private/ 沒有被忽略');
    return '';
  });
  await testIf(TEXT.SRC, '保密：只給製作端看的段落、還沒做到的部分，沒有出現在公開的檔案（shared／public／server／tools／test／docs、打包檔、README 等文件）', () => {
    const src = fs.readFileSync(TEXT.SRC, 'utf8').replace(/\r\n/g, '\n');
    const sec = {}; let cur = null;
    for (const l of src.split('\n')) { const m = /^【([^】]+)】/.exec(l); if (m) { cur = m[1]; sec[cur] = l.slice(m[0].length) + '\n'; } else if (/^━+$/.test(l)) cur = null; else if (cur) sec[cur] += l + '\n'; }
    const hidden = Object.keys(sec).filter(k => !/^(地圖|第一天|醒來)/.test(k)); let fine = Object.keys(sec).filter(k => /^(第一天|醒來)/.test(k)).map(k => sec[k]).join('\n') + Object.keys(TX).map(k => typeof TX[k] === 'string' ? TX[k] : TX[k].text).join('\n');
    fine += src.trim().split('\n').pop();                      // 原文最後那一句是交代怎麼交件的，不是劇情
    const bits = new Set();
    for (const k of hidden) for (const s of sec[k].split(/[\s，。：；、｜「」『』（）()[\]…？！,.:=＝~～—\-／/]+/)) if (s.length >= 7 && fine.indexOf(s) < 0) bits.add(s);
    for (const m of src.match(/\[[^\]\s]\]/g) || []) bits.add(m);
    assert(bits.size > 110, '抓到的片段太少：' + bits.size);
    const files = [];
    (function walk(d) { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = d ? d + '/' + f.name : f.name; if (f.isDirectory()) { if (p !== 'docs/private' && !/^(node_modules|dist|test-output|data|\..*)$/.test(f.name)) walk(p); } else if (/\.(js|json|css|html|md|yaml|sql|txt|svg)$/.test(f.name)) files.push(p); } })('');
    const bad = [];
    const look = (name, t) => { for (const b of bits) if (t.indexOf(b) >= 0) bad.push(name + '：' + b); };
    for (const f of files) look(f, fs.readFileSync(path.join(ROOT, f), 'utf8'));
    look('/solo/sim.js', SIM());
    assert(SIM().indexOf('story-winter.js') > 0 && !/story-winter-two\.js['"]\] = /.test(SIM()), '兩個人玩才用得到的那一段不要打包進單機版');
    assert(!bad.length, bad.slice(0, 12).join('；'));
    return bits.size + ' 個片段、' + files.length + ' 個檔案';
  });

  // ================================================================== 一個人從頭玩到尾
  group('一個人玩');
  const solo = start(1, 'morning');
  let soloSec = 0;
  await test('一開始：不用等人就開演；身分是劇本給的，不是自己的配置；鎖住不能走，鏡頭固定在廣場', () => {
    tick(solo); tick(solo);
    const s = solo.a.sy;
    assert(solo.st.started && s.sc === 'morning' && s.ro === 'lead' && s.lk === 1 && s.cm, J(s));
    assert(solo.a.p.chr.id === 'st_shield' && solo.a.p.kills === 0, solo.a.p.chr.id);
    const x = solo.a.p.x, y = solo.a.p.y; solo.a.idle = true;
    for (let i = 0; i < 20; i++) { solo.a.input(IN.RIGHT | IN.FIRE | IN.SPRINT, 0); solo.room.step(); solo.room.broadcast(); }
    assert(solo.a.p.x === x && solo.a.p.y === y && !solo.a.p.swing, '鎖住的時候不能動');
    solo.a.idle = false;
    assert(solo.room.info(solo.a.p).story.script === 'winter' && solo.room.info(solo.a.p).map === 'pass', '加入時的回覆');
    return '';
  });
  await test('白天：全程沒有開放攻擊和舉盾，按了沒有反應；離開鎖定之後可以自由走動', () => {
    until(solo, () => solo.a.sy.sc === 'chores' && !solo.a.sy.lk, 60, '白天開始');
    assert(!solo.a.sy.al, '開放的按鍵：' + solo.a.sy.al);
    solo.a.idle = true; solo.a.other.length = 0;
    const x = solo.a.p.x;
    for (let i = 0; i < 45; i++) { solo.a.input(IN.FIRE | IN.ALT | IN.RIGHT | IN.THROW | IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.CSKILL | IN.FLY | IN.SWAP | IN.ULT, 0); solo.room.step(); solo.room.broadcast(); }
    assert(solo.a.p.x > x + 20, '走得動'); assert(!solo.a.p.blocking && !solo.a.p.swing, '舉盾、攻擊沒有反應');
    solo.room.onSwitch(solo.a.p, 0); solo.room.onReload(solo.a.p);
    assert(!solo.a.other.some(e => e[0] === 'sw' || e[0] === 'hit' || e[0] === 'shot'), J(solo.a.other.slice(0, 5)));
    solo.a.idle = false;
    return '';
  });
  await test('閒聊：走近按 F，對方停下來面向自己一句一句講；走遠了就停；再問一次只說最後一句', () => {
    const g = start(1, 'morning'); until(g, () => g.a.sy.sc === 'chores' && !g.a.sy.lk, 60, '白天');
    g.a.idle = true; wait(g, 9);
    const key = 'g2', q = g.st.body(key), L0 = g.a.lines.length;
    g.st.debug(g.a.p, { put: [q.x / T, q.y / T + 1.1] }); wait(g, 0.2);
    assert((g.a.sy.pr || []).some(r => r[0] === 'talk:' + key), '看得到「說話」：' + J(g.a.sy.pr));
    g.room.onUse(g.a.p); wait(g, 0.6);
    assert(g.a.sy.ln && g.a.sy.ln[3] === q.id && !g.a.sy.lk, '講話：' + J(g.a.sy.ln));
    assert(Math.abs(Math.sin((q.aim - Math.atan2(g.a.p.y - q.y, g.a.p.x - q.x)) / 2)) < 0.2, '面向自己');
    g.room.onUse(g.a.p); wait(g, 0.4);
    const two = g.a.lines.slice(L0).map(l => l[4]); assert(two.length === 2 && two[0] !== two[1], J(two));
    g.st.debug(g.a.p, { put: [34, 20] }); wait(g, 0.4);
    assert(!g.a.sy.ln, '走遠了還在講：' + J(g.a.sy.ln));
    g.st.debug(g.a.p, { put: [q.x / T, q.y / T + 1.1] }); wait(g, 0.4); g.room.onUse(g.a.p); wait(g, 0.4);
    assert(g.a.sy.ln && g.a.sy.ln[4] === two[1], '第二次：' + J(g.a.sy.ln));
    g.room.onUse(g.a.p); wait(g, 0.4); assert(!g.a.sy.ln, '講完了');
    return two.join('／');
  });
  await test('文件：翻帳本、夾著的紙條、牆上的字；字和原文一樣；看的時候不能走；再翻一次不會重複收', () => {
    const g = start(1, 'morning'); until(g, () => g.a.sy.sc === 'chores' && !g.a.sy.lk, 60, '白天'); g.a.idle = true;
    const at = id => { const o = g.st.props.get(id); g.st.debug(g.a.p, { put: [o.x, o.y + 0.9] }); wait(g, 0.2); g.room.onUse(g.a.p); wait(g, 0.15); };
    at('ledger');
    assert(g.a.sy.dc && g.a.sy.dc[0] === 'ledger' && g.a.sy.dc[3].length === 1 && g.a.sy.dc[3][0] === TX.ledger, J(g.a.sy.dc));
    const x = g.a.p.x; for (let i = 0; i < 10; i++) { g.a.input(IN.LEFT, 0); g.room.step(); g.room.broadcast(); } assert(g.a.p.x === x, '看文件的時候走動了');
    g.st.onMessage(g.a.p, ['close']); wait(g, 0.15);
    assert(g.a.sy.dc && g.a.sy.dc[0] === 'slip' && g.a.sy.dc[3][0] === TX.ledgerNote, '接著看到紙條：' + J(g.a.sy.dc));
    g.room.onUse(g.a.p); wait(g, 0.15); assert(!g.a.sy.dc && g.a.sy.dl.length === 2, '放下之後：' + J(g.a.sy.dl));
    at('ledger'); g.room.onUse(g.a.p); g.room.onUse(g.a.p); wait(g, 0.15); assert(g.a.sy.dl.length === 2, '重複收了');
    at('carving'); assert(g.a.sy.dc[3][0] === TX.carving && g.a.sy.dl.length === 3, J(g.a.sy.dc));
    assert(g.a.ev.filter(e => e[2] === 'got').map(e => e[3]).join() === 'ledger,slip,carving', '撿到的提示：' + J(g.a.ev.filter(e => e[2] === 'got')));
    return g.a.sy.dl.map(d => d[1]).join('、');
  });
  await test('雜事：鏟開六堆雪（擋路的矩形跟著消失）、搬三趟柴；搬著東西走得慢、不能跑；新兵會幫忙鏟', () => {
    const sp = { free: 0, carry: 0 }; let last = null, carried = 0;
    until(solo, () => solo.a.sy.sc === 'patrol', 200, '雜事做完', () => {
      const p = solo.a.p, s = solo.a.sy;
      if (last && !s.wk && !s.lk) { const v = Math.hypot(p.x - last[0], p.y - last[1]) * TICK; if (v < 200) { if (s.mv) { sp.carry = Math.max(sp.carry, v); carried++; } else sp.free = Math.max(sp.free, v); } }
      last = [p.x, p.y];
    });
    const m = solo.st.map; for (let i = 0; i < 6; i++) assert(m.door('pile' + i).open, '第 ' + i + ' 堆');
    assert(solo.st.mem.swept === 6 && solo.st.mem.fed === 3, J(solo.st.mem));
    assert(carried > 60 && sp.carry < sp.free * 0.75 && sp.carry > 30, '速度：' + J(sp));
    assert(solo.a.tasks.length >= 9, '任務紙條跟著更新：' + solo.a.tasks.length);
    return '走路加跑步最快 ' + sp.free.toFixed(0) + '、搬柴 ' + sp.carry.toFixed(0) + ' 像素／秒';
  });
  await test('巡牆：老兵走在前面，沒跟上會停下來等；晚飯、深夜接著演到最後，中途不用等、也不會卡住', () => {
    const g = start(1, 'patrol'); wait(g, 0.5);
    until(g, () => g.a.sy.tk && g.a.sy.tk[0][0] !== '去西牆找老兵', 40, '找到老兵');
    wait(g, 0.8); g.a.idle = true;                       // 站著不動
    const v = g.st.body('veteran'); wait(g, 9); const y0 = v.y, gap = Math.hypot(v.x - g.a.p.x, v.y - g.a.p.y); wait(g, 4);
    assert(Math.abs(v.y - y0) < 1 && gap < 120, '老兵沒有停下來等：' + (v.y - y0) + '、' + gap);
    g.a.idle = false;
    soloSec = until(solo, () => ended(solo.a), 200, '演到最後');
    assert(solo.a.scenes.filter((s, i, a) => a.indexOf(s) === i).join() === 'morning,chores,patrol,supper,night,wake', solo.a.scenes.join());
    assert(solo.a.fulls < solo.st.clock * 2, '狀態內容沒變不應該一直重送：' + solo.a.fulls + ' 次');
    return '整段 ' + solo.st.clock.toFixed(0) + ' 秒（台詞都按掉），狀態送了 ' + solo.a.fulls + ' 次';
  });
  await test('對白：說話的人、順序、字，和原文完全一樣', () => {
    const want = ['morning0', 'morning1', 'patrol0', 'patrol1', 'patrol2', 'patrol3', 'supper0', 'supper1', 'supper2', 'supper3', 'night0', 'night1'];
    const got = solo.a.lines;
    assert(got.length === want.length, '一共 ' + got.length + ' 句');
    want.forEach((k, i) => { const w = TX[k], l = got[i]; assert(l[4] === w.text && l[1] === (w.who ? DEF.cast[w.who].name : '') && l[5] === (w.who ? 0 : 1), k + '：' + J(l)); });
    const doc = solo.a.docs.find(d => d[0] === 'records'), pg = doc[3].map(x => (typeof x === 'string' ? x : x[1]));
    assert(J(pg) === J([TX.record0, TX.record1, TX.record2, TX.record3, TX.recordBack]), '病歷：' + J(pg));
    const let1 = solo.a.docs.find(d => /^letter/.test(d[0])); assert(let1[3].length === 1 && let1[3][0] === TX.letterA, J(let1));
    return want.length + ' 句、病歷 ' + pg.length + ' 頁';
  });
  await testIf(WANT, '角色面板：從頭到尾只有對照表上的那幾種，順序也一樣；第一天只有身分、天數、生命', () => {
    const seen = solo.a.panels.map(x => J(x.pn.slice(0, 4))).filter((x, i, a) => i === 0 || a[i - 1] !== x);
    assert(J(seen) === J(WANT.panel.lead.map(x => J(x))), J(seen));
    const ver = solo.a.panels.map(x => x.pn[4]); assert(ver[0] === 1 && ver[ver.length - 1] === 2 && ver.every((v, i) => !i || v >= ver[i - 1]), '換面板只發生一次：' + ver);
    for (const x of solo.a.panels) if (x.pn[1] === 1) assert(x.pn[2] === null && x.pn[3] === null, J(x.pn));
    return '';
  });
  await test('從大廳接著玩：每一場都能直接開始並演到最後；亂填的選項會被整理成合法的', () => {
    const t = [];
    for (const at of DEF.scenes) { const g = start(1, at); until(g, () => ended(g.a), 260, at + ' 演到最後'); assert(J(g.a.sy.nd.slice(0, 1)) === J(['done']), J(g.a.sy.nd)); assert(g.a.scenes[g.a.scenes.length - 1] === 'wake', at); t.push(at + ' ' + g.st.clock.toFixed(0)); }
    const c = cleanOptions({ script: '__proto__', seats: 9, at: 'x', code: '  a b\tcdefghijklmnopq', docs: ['ledger', 'ledger', 'nope', 3, 'letter'] });
    assert(J(c) === J({ script: 'winter', seats: 1, code: 'abcdefghijkl', at: 'morning', docs: ['ledger', 'letter'] }), J(c));
    for (const bad of [null, 3, 'x', [], { docs: {} }, { code: 5, seats: '2' }]) assert(cleanOptions(bad).seats === 1, J(bad));
    const g = start(1, 'night', { story: { docs: ['slip', 'carving'] } }); wait(g, 0.2); assert(g.a.sy.dl.map(d => d[0]).join() === 'slip,carving', '帶著之前找到的文件');
    return t.join('、') + ' 秒';
  });
  await test('都不按：台詞、喝湯、喝藥都會自己往下；在醫務室什麼都不翻也會等到人回來', () => {
    const g = start(1, 'supper'); g.a.idle = true;
    const sec = until(g, () => g.a.sy.sc === 'wake', 320, '自己演到下一場');
    assert(!g.a.docs.length && g.a.lines.length === 6, '台詞 ' + g.a.lines.length);
    return sec.toFixed(0) + ' 秒';
  });

  // ================================================================== 最後那一場
  group('最後一場（和本機的對照表比對）');
  await testIf(WANT, '一步一步的指示：順序和對照表一樣，做到了才出現下一條；對手不還手、只會後退、不會離開房間', () => {
    const g = start(1, 'wake'); until(g, () => g.a.sy.sc === 'wake' && g.st.body('foe'), 30, '最後一場');
    const foe = g.st.body('foe'), f0 = [foe.x, foe.y]; until(g, () => !g.a.sy.lk, 30, '起身');
    const z = g.st.map.zones.find(q => q.id === 'room'), hp0 = g.a.p.hp, seen = [];
    assert(foe.alive && g.a.sy.al === IN.ALT && g.a.sy.ar === 1, J(g.a.sy));
    g.a.idle = true;
    // 還沒教到的不能用
    for (let i = 0; i < 40; i++) { g.a.input(IN.FIRE, 0); g.room.step(); g.room.broadcast(); } assert(foe.hp === foe.maxHp && !g.a.p.swing, '還沒教就能攻擊');
    wait(g, 8); assert(g.a.sy.tk.length === 1, '沒照做不應該往下：' + J(g.a.sy.tk));
    // 走近：他會後退，一直待在房間裡
    let far = Math.hypot(foe.x - f0[0], foe.y - f0[1]), inside = true;
    for (let i = 0; i < 6 * TICK; i++) { const a = Math.atan2(foe.y - g.a.p.y, foe.x - g.a.p.x); g.a.input(g.a.dirBits(a), a); g.room.step(); g.room.broadcast(); far = Math.max(far, Math.hypot(foe.x - f0[0], foe.y - f0[1])); if (foe.x < z.x + 12 || foe.x > z.x + z.w - 12 || foe.y < z.y + 12 || foe.y > z.y + z.h - 8) inside = false; }
    assert(far > 20 && inside, '後退 ' + far.toFixed(0) + '、' + inside);
    g.a.idle = false;
    until(g, () => { const k = g.a.sy.tk ? g.a.sy.tk[g.a.sy.tk.length - 1][0] : null; if (k && seen[seen.length - 1] !== k) seen.push(k); return g.a.sy.kn || ended(g.a); }, 90, '演完');
    assert(J(seen) === J(WANT.steps), J(seen));
    assert(g.a.p.hp / g.a.p.maxHp === hp0 / 150 || g.a.p.hp === g.a.p.maxHp, '自己沒有受傷：' + g.a.p.hp);
    assert(!g.a.other.some(e => e[0] === 'hit' && e[1] === g.a.p.id), '被打到了');
    return seen.join(' → ');
  });
  await testIf(WANT, '倒下之後：聲音全部收掉、面板照對照表換、換角色、按 F 之後數字變；不算擊殺、不記戰績', () => {
    const g = start(1, 'wake'), foe = () => g.st.actors.get('foe');
    until(g, () => foe() && foe().p.alive && g.a.sy.al, 40, '開始');
    until(g, () => g.a.sy.hu, 90, '安靜下來');
    const t0 = g.st.clock; assert(!foe().p.alive, '倒下了');
    assert(panelIs(g.a.sy, WANT.panel.lead[0]), '這時候還是舊的面板：' + J(g.a.sy.pn));
    assert(g.a.sy.bd && g.a.sy.bd.length === 1 && CH.at(g.a.sy.bd[0][2]).id === WANT.body.lead, J(g.a.sy.bd));
    until(g, () => panelIs(g.a.sy, WANT.panel.lead[1]), 5, '換面板'); const t1 = g.st.clock - t0;
    assert(g.a.p.chr.id === WANT.turnedInto && g.a.ro.find(r => r[0] === g.a.p.id)[6] === CH.get(WANT.turnedInto).idx, '角色：' + g.a.p.chr.id);
    g.a.idle = true; wait(g, 8); assert(panelIs(g.a.sy, WANT.panel.lead[1]), '沒有按 F 不會往下：' + J(g.a.sy.pn));
    assert(g.a.sy.tk[0][0] === WANT.steps[3] && g.a.sy.pr && g.a.sy.pr.length === 1, J(g.a.sy.tk));
    g.a.idle = false; until(g, () => panelIs(g.a.sy, WANT.panel.lead[2]), 20, '按 F 之後');
    until(g, () => ended(g.a), 20, '結束');
    assert(!g.a.ev.some(e => e.hu && e[2] === 'sfx'), '安靜之後還有聲音：' + J(g.a.ev.filter(e => e.hu && e[2] === 'sfx')));
    assert(g.a.p.kills === 0 && g.a.p.deaths === 0 && g.room.flushStats(g.a.p, true, true) === null, '不記戰績');
    assert(!g.a.other.some(e => e[0] === 'die' || e[0] === 'combo' || e[0] === 'end'), '擊殺訊息');
    assert(g.a.sy.nd[0] === 'done' && g.a.sy.nd[1] === '長冬' && !g.a.sy.pn, J(g.a.sy.nd));
    return '倒下 ' + t1.toFixed(1) + ' 秒後換面板';
  });
  await testIf(WANT, '不管在房間的哪裡倒下（牆角、牆邊、正中間），站著的人都不會蓋在上面，也不會卡進牆裡；按 F 之後也一樣', () => {
    const out = [];
    for (const [i, j] of [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]) {
      const g = start(1, 'wake'), p = g.a.p; until(g, () => g.st.body('foe') && g.a.sy.al & IN.FIRE, 60, '可以動手了');
      const foe = g.st.body('foe'), z = g.st.map.zones.find(q => q.id === 'room'), free = (x, y) => !g.st.map.circleBlocked(x, y, R), cx = z.x + z.w / 2, cy = z.y + z.h / 2;
      foe.flee = null; const bx = z.x + 8 + (z.w - 16) * i / 2, by = z.y + 8 + (z.h - 16) * j / 2, a0 = Math.atan2(cy - by, cx - bx);
      let q = null; for (let d = 0; d < 60 && !q; d += 1) if (free(bx + Math.cos(a0) * d, by + Math.sin(a0) * d)) q = [bx + Math.cos(a0) * d, by + Math.sin(a0) * d];
      foe.x = q[0]; foe.y = q[1]; p.x = q[0] + Math.cos(a0) * 10; p.y = q[1] + Math.sin(a0) * 10; if (!free(p.x, p.y)) { p.x = q[0]; p.y = q[1]; }
      g.room.damage(foe, p, 999, { kind: 'melee', w: 0, dir: a0 + Math.PI, kb: 0, stun: 0, x: foe.x, y: foe.y });
      until(g, () => panelIs(g.a.sy, WANT.panel.lead[1]), 6, '換面板');
      const b = g.a.sy.bd[0], d1 = Math.hypot(p.x - b[0], p.y - b[1]); assert(d1 >= 19 && d1 <= 30 && free(p.x, p.y), i + ',' + j + ' 站的地方：離 ' + d1.toFixed(1) + '、' + free(p.x, p.y));
      until(g, () => panelIs(g.a.sy, WANT.panel.lead[2]), 20, '按 F 之後');
      const d2 = Math.hypot(p.x - b[0], p.y - b[1]); assert(d2 >= 8 && free(p.x, p.y), i + ',' + j + ' 蹲的地方：離 ' + d2.toFixed(1) + '、' + free(p.x, p.y));
      out.push(d1.toFixed(0));
    }
    return '相距 ' + out.join('、') + ' px';
  });
  await test('對手說的話不會送出文字（只送節奏）；整場沒有任何台詞', () => {
    const g = start(1, 'wake'); until(g, () => ended(g.a), 90, '結束');
    const gl = g.a.ev.filter(e => e[2] === 'glyph');
    assert(gl.length >= 1 && gl.every(e => Array.isArray(e[4]) && e[4].every(n => typeof n === 'number')), J(gl.slice(0, 2)));
    assert(!g.a.lines.length && !g.a.ev.some(e => e[2] === 'bub'), '有台詞：' + J(g.a.lines));
    return gl.length + ' 次';
  });

  // ================================================================== 兩個人
  group('兩個人玩');
  const duo = start(2, 'morning');
  await test('先進來的和後進來的各演一個角色；人到齊才開演；白天兩個人看到、聽到的一樣', () => {
    const one = mk(2, 'morning'), a = new View(one, '甲'); for (let i = 0; i < 40; i++) { one.step(); one.broadcast(); }
    assert(!one.story.started && a.sy.wt && a.sy.sc === 'wait', J(a.sy));
    const b = new View(one, '乙'); one.step(); one.broadcast(); assert(one.story.started && b.sy.ro === 'mate' && !b.sy.wt, J(b.sy));
    until(duo, () => duo.a.sy.sc === 'chores' && !duo.a.sy.lk, 60, '白天');
    assert(duo.a.p.chr.id === 'st_shield' && duo.b.p.chr.id === 'st_recruit' && !duo.st.actors.has('recruit'), '角色');
    until(duo, () => duo.a.sy.sc === 'wake', 320, '兩個人一起玩到最後一場');
    assert(J(duo.a.lines.map(l => l.slice(1))) === J(duo.b.lines.map(l => l.slice(1))) && duo.a.lines.length === 12, '台詞不一樣：' + duo.a.lines.length + '、' + duo.b.lines.length);
    assert(duo.b.docs.some(d => d[0] === 'records'), '第二個人也翻得到文件');
    assert(J(duo.a.tasks.filter(t => duo.b.tasks.some(q => J(q) === J(t))).length) >= 8, '任務一樣');
    return duo.st.clock.toFixed(0) + ' 秒';
  });
  await test('兩個人互相打不到；第二個人也打不到任何人', () => {
    const { st, room, a, b } = duo;
    assert(!st.canHurt(a.p, b.p) && !st.canHurt(b.p, a.p), '互相');
    assert(room.damage(a.p, b.p, 50, { kind: 'melee', w: 0, dir: 0, kb: 100, stun: 1, x: a.p.x, y: a.p.y }) === 3 && a.p.hp === a.p.maxHp, '傷害沒有擋下');
    for (const x of st.actors.values()) assert(!st.canHurt(x.p, b.p), x.key);
    return '';
  });
  await testIf(WANT, '最後一場兩個人各演各的：第二個人在輪到他之前是黑的、收不到另一邊的聲音和動靜；輪到他時照對照表', () => {
    const { st, a, b } = duo;
    until(duo, () => a.sy.hu, 90, '第一個人那一段');
    const cut = b.ev.length, oth = b.other.length;
    const mine = b.ev.filter(e => e.t > st.clock - 40 && (e[2] === 'glyph' || (e[2] === 'sfx' && e[3] === 'voice')));
    assert(!mine.length, '第二個人收到了：' + J(mine[0]));
    assert(!b.other.some(e => e[0] === 'hit' || e[0] === 'sw'), '第二個人看得到動手：' + J(b.other.find(e => e[0] === 'hit' || e[0] === 'sw')));
    until(duo, () => b.sy.bg && b.sy.bg[0] === 0, 12, '第二個人睜開眼睛');
    assert(panelIs(b.sy, WANT.panel.mate[1]), J(b.sy.pn));
    until(duo, () => !b.sy.lk && b.sy.tk, 10, '第二個人可以走動');
    assert(!(b.sy.pr || []).length || panelIs(a.sy, WANT.panel.lead[2]), '太早能推門：' + J(b.sy.pr));
    until(duo, () => (b.sy.pr || []).some(r => r[0] === 'push') || ended(b), 60, '門前的提示');
    assert(panelIs(a.sy, WANT.panel.lead[2]), '要等第一個人做完：' + J(a.sy.pn));
    until(duo, () => st.map.door('room').open, 30, '推開門');
    assert(b.sy.bd && b.sy.bd.length === 1 && CH.at(b.sy.bd[0][2]).id === WANT.body.mate && b.sy.bd[0][0] === a.sy.bd[0][0], J(b.sy.bd));
    assert(a.sy.bg[0] === 1, '第一個人的畫面這時候已經暗下來');
    assert((b.sy.nm || []).some(n => n[0] === a.p.id && n[1] === WANT.nameOfLead), '稱呼：' + J(b.sy.nm));
    until(duo, () => ended(a) && ended(b), 30, '兩個人都結束');
    const seen = b.panels.map(x => J(x.pn.slice(0, 4))).filter((x, i, l) => i === 0 || l[i - 1] !== x);
    assert(J(seen) === J(WANT.panel.mate.map(x => J(x))), J(seen));
    assert(cut >= 0 && oth >= 0 && a.sy.nd[0] === 'done' && b.sy.nd[0] === 'done', J([a.sy.nd, b.sy.nd]));
    // 面板換了之後，畫面要亮著夠久，看得清楚才暗下來
    const lit = (v, w) => { const p = v.panels.find(x => J(x.pn.slice(0, 4)) === J(w)), d = v.blacks.find(x => x.bg[0] === 1 && x.t > p.t); return d.t - p.t; }, la = lit(a, WANT.panel.lead[2]), lb = lit(b, WANT.panel.mate[2]);
    assert(la >= 2.5 && lb >= 2.5, '面板換好之後太快就黑了：' + J([la, lb]));
    return '最後一次換面板之後還亮著 ' + la.toFixed(1) + '、' + lb.toFixed(1) + ' 秒';
  });
  await testIf(WANT, '第二個人醒來的地方：該在的人都睡著，空著的床數量和對照表一樣', () => {
    const g = start(2, 'wake'); until(g, () => g.b.sy.sc === 'wake', 10, '最後一場'); wait(g, 0.4);
    const down = Array.from(g.st.actors.values()).filter(a => a.p.alive && a.pose === DATA.POSE.LIE).map(a => a.key).sort();
    assert(J(down) === J(WANT.asleep.slice().sort()), J(down));
    const beds = g.st.map.objects.filter(o => /bed/.test(o.type)).filter(o => o.x > 17 * T && o.x < 31 * T && o.y > 31 * T).length;
    assert(beds - down.length - 1 === WANT.missingBeds, '大間 ' + beds + ' 張、睡了 ' + (down.length + 1) + ' 個');
    return '大間 ' + beds + ' 張床';
  });
  await testIf(WANT, '第二個人一直不推門：過一陣子會自己接著演完，兩個人都不會卡在黑畫面', () => {
    const g = start(2, 'wake'); g.b.idle = true;
    const sec = until(g, () => ended(g.a) && ended(g.b), 180, '結束');
    assert(g.b.sy.nd[0] === 'done' && J(g.b.panels[g.b.panels.length - 1].pn.slice(0, 4)) === J(WANT.panel.mate[2]), J(g.b.panels.map(x => x.pn)));
    return sec.toFixed(0) + ' 秒';
  });
  await test('第二個人中途離開：由演員從他站的地方接著演，第一個人照樣玩得完；第一個人離開：另一個人收到結束', () => {
    const out = [];
    for (const at of ['morning', 'patrol', 'supper', 'night', 'wake']) {
      const g = start(2, at); until(g, () => !g.a.sy.lk || g.a.sy.as || at === 'wake', 60, at); wait(g, 1);
      const x = g.b.p.x, y = g.b.p.y; g.room.removePlayer(g.b.sock.id); g.v.pop(); wait(g, 0.1);
      const n = g.st.actors.get('recruit');
      if (at !== 'wake' && at !== 'night') assert(n && n.p.alive && near2(n.p, x, y, 40), at + ' 沒有人接手：' + (n && [n.p.x - x, n.p.y - y]));
      until(g, () => ended(g.a), 260, at + ' 一個人演完'); assert(g.a.sy.nd[0] === 'done', at + J(g.a.sy.nd)); out.push(at);
    }
    const g = start(2, 'patrol'); wait(g, 2); g.room.removePlayer(g.a.sock.id); g.v.shift(); wait({ room: g.room, v: g.v, st: g.st }, 0.2);
    assert(g.b.sy.nd && g.b.sy.nd[0] === 'left' && g.b.sy.lk, J(g.b.sy.nd));
    return out.length + ' 場都試過';
  });
  await test('等人的時候：先來的走了，留下的變成先來的；不想等可以改成一個人玩', () => {
    const room = mk(2, 'morning'), a = new View(room, '甲'); room.step(); room.broadcast(); room.removePlayer(a.sock.id);
    const b = new View(room, '乙'); room.step(); room.broadcast(); assert(b.sy.ro === 'lead' && !room.story.started, J(b.sy));
    assert(room.story.onMessage(b.p, ['alone']) === true, 'alone'); room.step(); room.broadcast();
    assert(room.story.started && b.sy.sc === 'morning' && room.story.actors.has('recruit'), '一個人開始');
    return '';
  });

  // ================================================================== 斷線
  group('斷線與重連');
  await test('有人斷線：演出停住、另一個人看得到；接回來之後整份狀態重送、站在原地、從同一刻繼續', () => {
    const g = start(2, 'patrol'); until(g, () => !g.a.sy.lk && g.a.sy.tk, 30, '巡牆'); wait(g, 3);
    const c0 = g.st.clock, x = g.a.p.x, y = g.a.p.y, n0 = g.a.fulls;
    g.room.detachPlayer(g.a.sock.id); wait(g, 4);
    assert(near2({ x: g.st.clock, y: 0 }, c0, 0, 0.1) && g.b.sy.ps === 1, '沒有停住：' + (g.st.clock - c0) + J(g.b.sy.ps));
    const old = J(g.a.sy); g.a.sy = null;
    const sock2 = { id: 'sock-again', emit: g.a.sock.emit }; g.a.sock = sock2;
    const p = g.room.resumePlayer('rk-甲', sock2); assert(p === g.a.p, '接不回來');
    g.room.step(); g.room.broadcast();
    assert(g.a.fulls === n0 + 1 && g.a.sy && g.a.sy.sc === 'patrol' && g.a.sy.pn && g.a.sy.tk, '整份狀態：' + J(g.a.sy));
    assert(J(Object.assign({}, g.a.sy, { hd: 0 })) === J(Object.assign({}, JSON.parse(old), { hd: 0 })), '和斷線前不一樣：' + old + ' → ' + J(g.a.sy));
    assert(near2(g.a.p, x, y, 1) && g.a.p.alive, '位置'); g.a.seq = 0; g.a.path = null;
    until(g, () => ended(g.a) && ended(g.b), 320, '接著演完'); assert(!g.b.sy.ps, '');
    return '';
  });
  await test('斷線太久：第二個人就當他離開，由演員接手；只剩斷線的人時房間不會空轉', () => {
    const g = start(2, 'patrol', { room: { resumeWindow: 3 } }); wait(g, 3);
    g.room.detachPlayer(g.b.sock.id); wait(g, 4);
    assert(!g.st.mate && g.st.people().length === 1 && g.st.actors.has('recruit') && !g.a.sy.ps, '沒有接手'); const c = g.st.clock; wait(g, 1); assert(g.st.clock > c + 0.5, '沒有繼續');
    return '';
  });

  // ================================================================== 真的連線
  group('連線：分房間、暗號、訊息');
  const srv = await H.startServer(PORT, { PA_TEST_HOOKS: '1', RESUME_WINDOW: '5' });
  const bots = [], bot = async (name, story, extra) => { const b = new H.Bot(name, PORT); const f0 = b.connect.bind(b); await f0(); b.sy = null; b.socket.on('s', (m) => { if (m.sy) { b.sy = m.sy; b.full = (b.full || 0) + 1; } }); bots.push(b); b.res = await b.join(Object.assign({ mode: 'story', story }, extra || {})); return b; };
  await test('一個人玩各自一間；兩個人玩照暗號配對，滿了就開新的；不等人了可以直接開始', async () => {
    const a = await bot('甲', { seats: 1 }), b = await bot('乙', { seats: 1 });
    assert(a.res.ok && b.res.ok && a.room !== b.room && a.res.map === 'pass' && a.res.max === 1, J([a.res, b.res]));
    const c = await bot('丙', { seats: 2, code: 'x1' }), d = await bot('丁', { seats: 2, code: 'x2' }), e = await bot('戊', { seats: 2, code: ' x1 ' }), f = await bot('己', { seats: 2, code: 'x1' });
    assert(c.room === e.room && c.room !== d.room && f.room !== c.room && f.room !== d.room, '配對：' + [c.room, d.room, e.room, f.room]);
    await c.waitFor(() => c.sy && c.sy.sc === 'morning' && e.sy && e.sy.ro === 'mate', 3000, '人到齊開演');
    assert(d.sy && d.sy.wt && d.sy.wt[0] === 'x2', '還在等：' + J(d.sy)); d.socket.emit('y', ['alone']);
    await d.waitFor(() => d.sy.sc === 'morning', 3000, '改成一個人開始');
    const g = await bot('庚', { seats: 1 }, { map: 'pass', mode: 'ffa' }); assert(g.res.ok && g.res.map !== 'pass' && g.res.mode === 'ffa', '其他模式選不到這張地圖：' + J(g.res.map));
    return '';
  });
  await test('亂送的訊息不會出事；斷線之後用金鑰接回同一間、整份狀態重送', async () => {
    const a = bots[0]; for (const m of [null, 5, 'x', [], ['next'], ['next', {}], ['close', 1], ['zzz'], [['next']], { 0: 'next' }]) a.socket.emit('y', m);
    await sleep(200); assert(a.socket.connected && a.sy, '被踢掉了');
    const st = await a.dbg({ cmd: 'story' }); assert(st && st.started && st.role === 'lead', J(st && st.role));
    const id = a.id, room = a.room, rk = a.rk; a.drop(); await sleep(400);
    const b = new H.Bot('甲', PORT); await b.connect(); let first = null; b.socket.on('s', (m) => { if (m.sy && !first) first = m.sy; });
    const r = await b.join({ mode: 'story', story: { seats: 1 }, resume: { room, rk } }); bots.push(b);
    assert(r.ok && r.resumed && r.id === id && r.room === room && r.story && r.map === 'pass', J(r));
    await b.waitFor(() => first, 2000, '整份狀態'); assert(first.sc && first.pn && first.ro === 'lead', J(first));
    return '';
  });
  await test('伺服器全程沒有錯誤；健康檢查照常', async () => {
    const h = await H.getJson(PORT, '/healthz'); assert(h.ok && h.version === CFG.VERSION, J(h));
    for (const b of bots) b.leave(); await sleep(300);
    assert(!/出錯|Error/.test(srv.stderr()), srv.stderr().slice(0, 400)); return '';
  });
  await srv.stop();

  // ================================================================== 單機的打包檔、角色圖
  group('單機與角色圖');
  await test('單機：打包檔裡有劇本；加入後只有自己、沒有電腦對手，選兩個人也當成一個人', () => {
    const { LocalServer } = require('../server/local.js');
    const s = new LocalServer({ defer: f => f(), bots: 5 }), c = s.socket(); let res = null, sy = null;
    c.on('s', m => { if (m.sy) sy = m.sy; });
    c.on('connect', () => c.emit('join', { name: '我', mode: 'story', story: { seats: 2, at: 'supper' }, solo: { bots: 5 } }, r => { res = r; }));
    c.connect(); for (let i = 0; i < 60; i++) s.step();
    assert(res && res.ok && res.story.seats === 1 && res.story.script === 'winter' && res.max === 1 && res.solo.bots === 0 && res.map === 'pass', J(res));
    assert(sy && sy.sc === 'supper' && sy.ro === 'lead' && !sy.wt && !s.errors, J(sy));
    c.emit('y', ['next', 1]); c.emit('y', null); assert(!s.errors, '訊息');
    c.emit('leave'); for (let i = 0; i < 40; i++) s.step(); assert(!s.room || !s.errors, '離開');
    const code = SIM(); assert(code.indexOf('server/story-winter.js') >= 0 && code.indexOf('shared/pass.js') >= 0, '打包檔裡沒有劇本');
    return '打包檔 ' + (code.length / 1024 / 1024).toFixed(2) + ' MB';
  });
  await test('角色圖：從正上方看，每個角色 8 個方向 × 每個姿勢都畫得出來，不會碰到格子的邊，姿勢之間都不一樣', () => {
    const G = require('../public/js/garrison.js');
    let n = 0;
    for (const id of ['st_shield', 'st_recruit', 'st_commander', 'st_veteran', 'st_cook', 'st_medic', 'st_guard1', 'st_guard2', 'st_guard3', 'st_foe']) {
      const look = CH.get(id).look, seen = new Set();
      for (let d = 0; d < 8; d++) for (let f = 0; f < G.COLS; f++) {
        const px = G.frame(look, f, d, false).data, C = G.CELL; assert(px.length === C * C * 4, id + ' 圖的大小');
        let on = 0, edge = 0; for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) if (px[(y * C + x) * 4 + 3]) { on++; if (!x || !y || x === C - 1 || y === C - 1) edge++; }
        assert(on > 40, id + ' 方向 ' + d + ' 第 ' + f + ' 格幾乎是空的：' + on); assert(!edge, id + ' 方向 ' + d + ' 第 ' + f + ' 格碰到邊');
        if (d === 2) seen.add(Buffer.from(px).toString('base64')); n++;
      }
      assert(seen.size >= G.COLS * 0.7, id + ' 太多姿勢一樣：' + seen.size + '／' + G.COLS);
    }
    return n + ' 格';
  });

  finish();
})().catch((e) => { console.error(e); process.exit(1); });
