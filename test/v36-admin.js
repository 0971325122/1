'use strict';
/*
 * PIXEL ARENA V0.36.2 - 神父的擁有者專屬被動（第三批）：管理員代碼、伺服器檢查、指令清單、測試場、指令紀錄、16 個指令
 *
 * 跟 test/v36-priest.js 同一套做法：直接在這個行程裡開房間，不開網路連線。
 * 房間一律 testHooks: false（線上的樣子）——管理員指令不靠 PA_TEST_HOOKS。
 * 測試裡用到的「管理員代碼」是每次執行當場隨機產生的，跟主機上的 PA_ADMIN_CODE 無關；這個檔案裡沒有任何代碼。
 *
 *   執行： npm run test:admin
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const H = require('./harness.js');
const { test, group, assert, finish, CFG } = H;
const CH = require('../shared/characters.js');
const ADMIN = require('../shared/admin.js');
const MAPS = require('../shared/maps.js');
const { Loadout } = require('../shared/weapons.js');
const { Room } = require('../server/room.js');
const Gate = require('../server/admin-gate.js');
const AdminSrv = require('../server/admin.js');
const { LocalServer } = require('../server/local.js');
const TICK = CFG.TICK_RATE;
const sec = (s) => Math.round(s * TICK);
const ROOT = path.join(__dirname, '..');

CH.enableTest(true);
CH.define({ id: 't_tank36a', name: '測試厚血', stats: { hp: 3000 }, weapons: ['dagger'] });
// 「Boss 版神父」：照 Boss 的做法從神父衍生出來（base + npc），資料裡故意把 admin 也抄過去——build() 要把它拿掉
const PRAW = CH.get('priest');
CH.define({ id: 't_priest_boss', name: '神父（Boss 版）', base: 'priest', npc: true, stats: { hp: 5000 }, weapons: ['lighthammer'],
  admin: JSON.parse(JSON.stringify(PRAW.admin)), close: JSON.parse(JSON.stringify(PRAW.close)) });

function mkRoom(opts) {
  const stats = [], ends = [], adm = [];
  const room = new Room('t', Object.assign({ testHooks: false, legacy: true, critMode: 'off', maxPlayers: 8, map: 'base',
    hooks: { onStats(d) { stats.push(d); }, onMatchEnd(s) { ends.push(s); }, onAdmin(e) { adm.push(e); } } }, opts || {}));
  room.t = { stats, ends, adm };
  return room;
}
function join(room, name, c, o) {
  const p = room.addPlayer({ id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.e) for (const e of m.e) p.evs.push(e); } },
    name, Object.assign({ loadout: Loadout.normalize({ c: c || 'vampire' }, { testChars: true }), pid: 'pid-' + name }, o || {}));
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, seq: 0 };
  return p;
}
function run(room, n) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, p.in.aim, 0]);
    room.step(); room.broadcast();
  }
}
const ADM = { admin: true, ip: '203.0.113.7' }, NOT = { admin: false, ip: '203.0.113.8' };
const cmd = (room, p, line, ctx) => room.adminRun(p, line, ctx || ADM);
// 有其他真人的時候：送兩次（第二次 = 再按一次 Enter）
const twice = (room, p, line) => { const a = cmd(room, p, line); return a.confirm ? cmd(room, p, line) : a; };
const bots = (room) => [...room.players.values()].filter((q) => q.bot && !q.zb);

(async () => {
  console.log('PIXEL ARENA V0.36.2 神父的擁有者專屬被動（第三批）測試');

  // ================================================================ 指令清單
  group('允許的指令清單與參數範圍（shared/admin.js）');
  const WANT = ['help', 'god', 'hp', 'cd', 'tp', 'char', 'bot', 'freeze', 'kill', 'clear', 'wave', 'boss', 'map', 'end', 'phase2', 'close'];

  await test('規格的 16 個指令都在清單上，每一條有說明、參數、範例，範例都解得開', () => {
    const ids = ADMIN.COMMANDS.map((c) => c.id);
    for (const id of WANT) assert(ids.indexOf(id) >= 0, '少了 ' + id);
    assert(ids.length === WANT.length, '清單多了別的：' + ids.join(','));
    const L = AdminSrv.lists(null);
    for (const c of ADMIN.COMMANDS) {
      assert(c.zh && c.desc && Array.isArray(c.args) && c.ex.length && Array.isArray(c.keys), c.id + ' 的資料不完整');
      assert(typeof c.affects === 'boolean' && ['no', 'room', 'target'].indexOf(c.others) >= 0, c.id + ' 沒有標會不會影響別人');
      for (const e of c.ex) { const r = ADMIN.parse(e, { chars: L.chars, maps: L.maps }); assert(r.ok && r.id === c.id, c.id + ' 的範例「' + e + '」解不開：' + r.error); }
      const z = ADMIN.parse(c.zh.replace(/\s+/g, '') + (c.ex[0].indexOf(' ') > 0 ? c.ex[0].slice(c.ex[0].indexOf(' ')) : ''), { chars: L.chars, maps: L.maps });
      assert(z.ok && z.id === c.id, c.id + ' 用中文名字「' + c.zh + '」打不出來');
    }
    assert(ADMIN.byId.help.affects === false, 'help 不該算影響對戰');
    return ids.length + ' 個指令，中文、英文都能打';
  });

  await test('清單以外的字、超出範圍的參數、奇怪的字元一律拒絕', () => {
    const L = AdminSrv.lists(null), ctx = { chars: L.chars, maps: L.maps };
    const bad = ['', '   ', 'eval', 'eval(1)', 'process.exit', 'hp', 'hp abc', 'hp 0', 'hp 100000', 'hp 1.5', 'hp -5', 'hp 50 0', 'hp 50 65', 'hp 50 1 2',
      'tp 1', 'tp -1 5', 'tp 5 20001', 'bot vampire 0', 'bot vampire 9', 'bot vampire 2 godlike', 'kill', 'kill everyone', 'wave 0', 'wave 1000',
      'boss phase 0', 'boss hp 101', 'boss kill 5', 'map', 'map nowhere', 'char nobody', 'char zombie', 'close', 'close 3 fly', 'god maybe', 'freeze 1',
      '__proto__', 'constructor', 'toString', 'help __proto__', 'char __proto__', 'map constructor', 'hp 1;rm', 'god && end', 'tp 1 2 | end', 'hp $(id)', 'hp `id`', 'god\nend\nkill all',
      'a b c d e f g', 'x'.repeat(ADMIN.MAX_LINE + 1), 'hp ' + '9'.repeat(30)];
    for (const b of bad) { const r = ADMIN.parse(b, ctx); assert(!r.ok && typeof r.error === 'string', '「' + b.slice(0, 30) + '」沒有被拒絕'); }
    for (const x of [null, undefined, 5, {}, [], ['god'], { toString() { return 'god'; } }]) assert(!ADMIN.parse(x, ctx).ok, '不是字串的東西沒有被拒絕');
    assert(!L.chars.zombie && !L.chars.t_priest_boss && L.chars.priest && L.chars.vampire, '可以換的角色清單不對（npc 不該在裡面）');
    return bad.length + ' 種寫法都被拒絕';
  });

  await test('沒有任何一條路會執行任意程式碼：程式裡沒有 eval、new Function，執行的函式是寫死的一張表', () => {
    for (const f of ['shared/admin.js', 'server/admin.js', 'server/admin-gate.js', 'public/js/console.js']) {
      const file = path.join(ROOT, f);
      if (!fs.existsSync(file)) continue;
      const src = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      assert(!/\beval\s*\(/.test(src) && !/new\s+Function\b/.test(src) && !/\bFunction\s*\(/.test(src), f + ' 裡有 eval 或 new Function');
      assert(!/child_process|execSync|spawn\(|require\(\s*[a-zA-Z_]/.test(src), f + ' 裡有執行外部程式或動態 require');
      assert(!/innerHTML\s*=/.test(src), f + ' 用了 innerHTML（伺服器回的字要當成純文字顯示）');
    }
    return '檢查了指令清單、伺服器、代碼比對和控制台';
  });

  await test('參考書的搜尋：中文、英文、關鍵字都找得到；Tab 補完', () => {
    const ids = (q) => ADMIN.search(q).map((c) => c.id);
    assert(ids('無敵').indexOf('god') >= 0 && ids('god')[0] === 'god', '搜「無敵」「god」找不到');
    assert(ids('teleport').indexOf('tp') >= 0 && ids('傳送').indexOf('tp') >= 0, '搜 teleport／傳送找不到 tp');
    assert(ids('喪屍').indexOf('wave') >= 0 && ids('第二階段').indexOf('phase2') >= 0 && ids('Close').indexOf('close') >= 0, '關鍵字找不到');
    assert(ids('').length === 16 && ids('zzzz').length === 0, '空白應該列全部，亂打應該沒有');
    assert(ADMIN.complete('b').join() === 'boss,bot' && ADMIN.complete('bot random 2 n').join() === 'nightmare,normal', 'Tab 補完不對');
    assert(ADMIN.complete('close 3 s').join() === 'sprint,switch' && ADMIN.complete('zz').length === 0, 'Tab 補完不對');
    return '搜尋和補完正常';
  });

  // ================================================================ 管理員代碼
  group('管理員代碼（PA_ADMIN_CODE，server/admin-gate.js）');
  const CODE = crypto.randomBytes(12).toString('hex'), OWNER = crypto.randomBytes(6).toString('hex');      // 當場產生，不是主機上的那一組

  await test('沒設、太短、跟擁有者代碼一樣：管理員功能不開', () => {
    assert(!Gate.createGate({}).enabled && Gate.createGate({}).why === 'unset', '沒設應該不開');
    assert(!Gate.createGate({ code: 'x'.repeat(Gate.MIN_LEN - 1) }).enabled, '太短應該不開');
    const same = Gate.createGate({ code: CODE, ownerCode: CODE });
    assert(!same.enabled && same.why === 'same', '跟擁有者代碼一樣應該不開');
    assert(same.check('1.1.1.1', CODE).ok === false, '沒開的時候輸入什麼都不行');
    assert(Gate.createGate({ code: CODE, ownerCode: OWNER }).enabled, '正常設定應該要開');
    return '至少 ' + Gate.MIN_LEN + ' 個字，而且要跟擁有者代碼不同';
  });

  await test('對的代碼通過；擁有者代碼、空白、別的字都不通過', () => {
    const g = Gate.createGate({ code: CODE, ownerCode: OWNER });
    assert(g.check('1.1.1.1', CODE).ok === true, '對的代碼沒有通過');
    for (const x of [OWNER, '', ' ', CODE + 'x', CODE.slice(1), CODE.toUpperCase(), null, undefined, 123, {}, [CODE]]) {
      const g2 = Gate.createGate({ code: CODE, ownerCode: OWNER });
      assert(g2.check('2.2.2.2', x).ok === false, '不對的輸入通過了');
    }
    return '只有完全一樣才通過';
  });

  await test('連續輸入錯誤會暫時鎖住：鎖住的時候連對的代碼也不收，時間到才解開；不同 IP 各算各的', () => {
    let t = 1e6, locked = [];
    const g = Gate.createGate({ code: CODE, ownerCode: OWNER, now: () => t, onLock: (ip) => locked.push(ip) });
    for (let i = 1; i < Gate.TRIES; i++) { const r = g.check('9.9.9.9', 'wrong-' + i); assert(r.reason === 'wrong' && r.left === Gate.TRIES - i, '第 ' + i + ' 次：' + JSON.stringify(r)); }
    const last = g.check('9.9.9.9', 'wrong-last');
    assert(last.reason === 'locked' && g.locked('9.9.9.9') && locked.join() === '9.9.9.9', '錯 ' + Gate.TRIES + ' 次沒有鎖住');
    assert(g.check('9.9.9.9', CODE).ok === false && g.check('9.9.9.9', CODE).reason === 'locked', '鎖住的時候不該收對的代碼');
    assert(g.check('8.8.8.8', CODE).ok === true, '別的 IP 不該被連累');
    t += Gate.LOCK_MS - 1000; assert(g.check('9.9.9.9', CODE).ok === false, '時間還沒到就解開了');
    t += 2000; assert(g.check('9.9.9.9', CODE).ok === true, '時間到了沒有解開');
    // 輸入對了：之前的錯誤次數歸零
    for (let i = 0; i < Gate.TRIES - 1; i++) g.check('7.7.7.7', 'no');
    assert(g.check('7.7.7.7', CODE).ok === true, '還沒到上限應該可以通過');
    for (let i = 0; i < Gate.TRIES - 1; i++) assert(g.check('7.7.7.7', 'no').reason === 'wrong', '通過之後錯誤次數沒有歸零');
    return '10 分鐘內錯 ' + Gate.TRIES + ' 次 → 鎖 ' + (Gate.LOCK_MS / 60000) + ' 分鐘';
  });

  await test('記住這台裝置（V0.40.1）：通行證 30 天有效、伺服器重開照樣認得；過期、改過、別人的、換掉任何一組代碼都失效；裡面沒有代碼', () => {
    let t = Date.now(); const mk = (o) => Gate.createGate(Object.assign({ code: CODE, ownerCode: OWNER, now: () => t }, o)), g = mk(), p = g.issue();
    assert(p.length < 200 && g.checkPass(p).ok && mk().checkPass(p).ok, '剛發的、伺服器重開之後都要認得'); assert(g.issue() !== p, '每一張都不一樣');
    assert(p.indexOf(CODE) < 0 && p.indexOf(OWNER) < 0 && p.indexOf(require('crypto').createHash('sha256').update(CODE).digest('hex')) < 0, '通行證裡有代碼或它的雜湊');
    const part = p.split('.'), later = [part[0], +part[1] + 1000, part[2], part[3]].join('.'), flip = p.slice(0, -1) + (p.slice(-1) === '0' ? '1' : '0');
    for (const bad of [later, flip, '', null, undefined, 5, {}, [p], p + '0', ' ' + p, '1.2.3', 'x'.repeat(5000)]) { const r = g.checkPass(bad); assert(!r.ok && r.reason === 'pass', '應該不收：' + String(bad).slice(0, 40)); }
    assert(!mk({ code: CODE + 'x' }).checkPass(p).ok && !mk({ ownerCode: OWNER + 'x' }).checkPass(p).ok, '換掉代碼之後還認得'); assert(mk({ code: '' }).checkPass(p).reason === 'off' && mk({ code: '' }).issue() === '', '沒設代碼的時候不開');
    for (let i = 0; i < 50; i++) g.checkPass(flip); assert(g.check('4.4.4.4', CODE).ok, '通行證不對不該算進錯誤次數');
    for (let i = 0; i < Gate.TRIES; i++) g.check('4.4.4.4', 'no'); assert(g.locked('4.4.4.4') && g.checkPass(p).ok, '鎖住的時候，記住的裝置照樣進得來');
    t += Gate.KEEP_MS - 1000; assert(g.checkPass(p).ok, '還沒到 30 天就失效'); t += 2000; assert(!g.checkPass(p).ok, '過了 30 天還有效'); return Gate.KEEP_MS / 86400000 + ' 天';
  });

  await test('代碼不會被留下來：比對的東西裡只有雜湊，過程中沒有印出任何輸入', () => {
    const out = [], keep = console.log, keepE = console.error;
    console.log = (...a) => out.push(a.join(' ')); console.error = console.log;
    let dump;
    try {
      const g = Gate.createGate({ code: CODE, ownerCode: OWNER, onLock: (ip) => console.log('鎖定', ip) });
      g.check('5.5.5.5', CODE); for (let i = 0; i < Gate.TRIES + 1; i++) g.check('6.6.6.6', 'guess-' + CODE.slice(0, 6) + i);
      dump = JSON.stringify(g) + String(g.check) + Object.keys(g).join();
    } finally { console.log = keep; console.error = keepE; }
    assert(dump.indexOf(CODE) < 0, '回傳的東西裡有代碼');
    assert(out.join('\n').indexOf(CODE) < 0 && out.join('\n').indexOf('guess-') < 0, '印出了輸入的字');
    return '只留雜湊';
  });

  await test('程式、文件裡沒有寫任何代碼：PA_ADMIN_CODE 只從主機的環境變數讀', () => {
    const idx = fs.readFileSync(path.join(ROOT, 'server/index.js'), 'utf8');
    assert(/code:\s*process\.env\.PA_ADMIN_CODE/.test(idx), 'server/index.js 沒有從環境變數讀 PA_ADMIN_CODE');
    const hits = [];
    const walk = (dir) => { for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      if (d.name === 'node_modules' || d.name === '.git' || d.name === 'dist' || d.name === 'data') continue;
      const f = path.join(dir, d.name);
      if (d.isDirectory()) walk(f);
      else if (/\.(js|json|md|html|css|yaml|yml|txt|env|example)$/.test(d.name) || d.name[0] === '.') {
        const s = fs.readFileSync(f, 'utf8');
        // 程式檔：後面接的是引號裡的字才算寫死（接變數名稱的是「從別的地方拿來」）；其他檔案：後面有任何英數字就算
        const re = /\.js$/.test(d.name) ? /PA_ADMIN_CODE[ \t]*[=:][ \t]*["'`][A-Za-z0-9]/ : /PA_ADMIN_CODE[ \t]*[=:][ \t]*["']?[A-Za-z0-9]/;
        if (re.test(s.replace(/PA_ADMIN_CODE=<[^>]*>/g, ''))) hits.push(path.relative(ROOT, f));
      }
    } };
    walk(ROOT);
    assert(!hits.length, '這些檔案裡像是寫了代碼：' + hits.join('、'));
    assert(idx.indexOf("process.env.PA_TEST_HOOKS === '1'") >= 0 && !/adm[\s\S]{0,400}TEST_HOOKS\s*=\s*true/.test(idx), '管理員指令不該打開 PA_TEST_HOOKS');
    return '所有檔案都只出現變數名稱';
  });

  // ================================================================ 三種必須被拒絕的情況
  group('伺服器每一條指令都檢查：是管理員、正在使用神父（規格指定的三種拒絕）');
  const room = mkRoom();
  const A = join(room, '神父', 'priest'), B = join(room, '乙', 'vampire'), C = join(room, '丙', 'priest');
  run(room, sec(1));
  const every = WANT.map((id) => ADMIN.byId[id].ex[0]);

  await test('非管理員送出指令：全部被拒絕，什麼都沒有改變', () => {
    const hp0 = C.hp, x0 = C.x, n0 = room.players.size;
    for (const line of every) {
      const r = cmd(room, C, line, NOT);
      assert(r.ok === false && r.denied === true && !r.confirm, '「' + line + '」沒有被拒絕：' + JSON.stringify(r));
      assert(cmd(room, C, line, NOT).ok === false, '「' + line + '」再按一次就過了');
    }
    for (const ctx of [undefined, null, {}, { admin: 1 }, { admin: 'true' }, { admin: [true] }]) assert(room.adminRun(C, 'god', ctx).ok === false, 'admin 不是 true 也過了：' + JSON.stringify(ctx));
    run(room, 5);
    assert(C.hp === hp0 && C.x === x0 && !C.god && !C.xph && room.players.size === n0 && !room.testMatch && room.match.state === 1, '被拒絕的指令還是生效了');
    return every.length + ' 條都被拒絕（神父本人，但這條連線不是管理員）';
  });

  await test('沒有使用神父的管理員送出指令：全部被拒絕', () => {
    const hp0 = B.hp;
    for (const line of every) {
      const r = cmd(room, B, line, ADM);
      assert(r.ok === false && r.denied === true, '「' + line + '」沒有被拒絕：' + JSON.stringify(r));
    }
    run(room, 5);
    assert(B.hp === hp0 && !B.god && !room.testMatch && bots(room).length === 0, '被拒絕的指令還是生效了');
    return every.length + ' 條都被拒絕（是管理員，但用的是吸血鬼）';
  });

  await test('Boss 版神父送出指令：全部被拒絕（Boss 版的資料沒有這個被動；Boss 本身也不行）', () => {
    assert(CH.get('priest').admin && CH.get('priest').admin.console.key === 'Backquote' && CH.get('priest').admin.book.key === 'KeyP', '神父應該有擁有者專屬被動');
    assert(!CH.get('t_priest_boss').admin, 'Boss 版的角色資料不該有擁有者專屬被動（資料裡寫了也要拿掉）');
    const r2 = mkRoom();
    const X = join(r2, 'Boss版', 'vampire'), Y = join(r2, '真神父', 'priest');
    run(r2, sec(1));
    r2.viaDebug(X, { cmd: 'char', id: 't_priest_boss' });
    assert(X.chr.id === 't_priest_boss' && X.chr.base === 'priest', '沒有換成 Boss 版神父');
    for (const line of every) assert(cmd(r2, X, line, ADM).denied === true, 'Boss 版神父的「' + line + '」沒有被拒絕');
    // 真的神父，但這個人是 Boss（Boss 模式裡由伺服器操作的那一個有 bo 標記）
    Y.bo = true;
    for (const line of every) assert(cmd(r2, Y, line, ADM).denied === true, '身為 Boss 的神父「' + line + '」沒有被拒絕');
    Y.bo = false;
    assert(cmd(r2, Y, 'cd', ADM).ok === true, '正常的神父應該可以');
    assert(!X.god && !r2.adminInfo().bots, '被拒絕的指令還是生效了');
    // 喪屍、召喚物、電腦也不行
    Y.zb = 1; assert(cmd(r2, Y, 'cd').denied === true, '喪屍不該能下指令'); Y.zb = 0;
    Y.bot = true; assert(cmd(r2, Y, 'cd').denied === true, '電腦不該能下指令'); Y.bot = false;
    return every.length + ' 條都被拒絕';
  });

  await test('不在房間裡的人、別的房間的人：拒絕', () => {
    const r2 = mkRoom(), Z = join(r2, '外人', 'priest');
    assert(room.adminRun(Z, 'god', ADM).ok === false && room.adminRun(null, 'god', ADM).ok === false, '不在這個房間的人不該能下指令');
    r2.removePlayer(Z.sid);
    assert(r2.adminRun(Z, 'god', ADM).ok === false, '離開房間之後不該能下指令');
    return '只有房間裡的人';
  });

  await test('每一條都重新檢查：換掉神父之後馬上被拒絕；確認到一半失去管理員身分也被拒絕', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '別人', 'vampire');
    run(r2, sec(1));
    assert(cmd(r2, X, 'cd').ok, '一開始應該可以');
    const a = cmd(r2, X, 'end'); assert(a.confirm === true, '有別的真人，end 應該要確認');
    assert(cmd(r2, X, 'end', NOT).denied === true && r2.match.state === 1, '確認到一半不是管理員了，還是執行了');
    const c1 = cmd(r2, X, 'char vampire'); assert(c1.ok && X.chr.id === 'vampire' && /不是神父/.test(c1.msg), '換角色失敗：' + JSON.stringify(c1));
    assert(cmd(r2, X, 'cd').denied === true && cmd(r2, X, 'char priest').denied === true, '換掉神父之後還能下指令');
    return '身分和角色每一次都看當下的';
  });

  await test('線上不用打開 PA_TEST_HOOKS：用過指令之後，原本的測試指令還是關著的', () => {
    assert(room.testHooks === false, '房間的 testHooks 應該是關的');
    assert(cmd(room, A, 'hp 77').ok && A.hp === 77, 'hp 指令沒有生效');
    assert(room.testHooks === false && room.debug(A, { cmd: 'hp', hp: 1 }) === null && A.hp === 77, 'debug() 被打開了');
    A.hp = A.maxHp;
    return '管理員指令走自己的檢查，debug() 沒有因此打開';
  });

  // ================================================================ 指令
  group('16 個指令');
  const solo = mkRoom();                     // 只有自己一個真人：不需要再按一次 Enter
  const P = join(solo, '神父', 'priest');
  run(solo, sec(1));

  await test('help：列出全部；help <指令> 看用法；不算影響對戰', () => {
    const h = cmd(solo, P, 'help');
    assert(h.ok && h.lines.length === 16 && !solo.testMatch, 'help 不對');
    const t = cmd(solo, P, 'help tp'), z = cmd(solo, P, '說明 傳送');
    assert(t.ok && /tp <x> <y>/.test(t.lines.join('\n')) && z.ok && z.msg === t.msg, 'help tp 不對');
    assert(!solo.testMatch && h.tm === false, 'help 不該把這一場標成測試場');
    return '16 條';
  });

  await test('god：不會受傷，處決和即死也不會死；關掉之後恢復；重生之後還在', () => {
    P.hp = P.maxHp; P.invulnUntil = 0;
    assert(cmd(solo, P, 'god').ok && P.god === true, '沒有打開');
    run(solo, 2);
    const hp0 = P.hp;
    solo.damage(P, null, 500, { x: P.x, y: P.y, dir: 0, w: 0 }); solo.kill(P, null, {});
    run(solo, 5);
    assert(P.alive && P.hp === hp0, '無敵的時候受傷或死了：' + P.hp);
    solo.spawn(P); run(solo, 3);
    P.invulnUntil = 0; solo.damage(P, null, 50, { x: P.x, y: P.y, dir: 0, w: 0 });
    assert(P.hp === P.maxHp, '重生之後無敵不見了');
    assert(cmd(solo, P, 'god off').ok && !P.god, '沒有關掉');
    run(solo, 2); P.invulnUntil = 0;
    solo.damage(P, null, 50, { x: P.x, y: P.y, dir: 0, w: 0 });
    assert(P.hp < P.maxHp, '關掉之後還是不會受傷');
    assert(cmd(solo, P, 'god on').ok && cmd(solo, P, 'god on').ok && P.god && cmd(solo, P, 'god').ok && !P.god, 'on / 切換不對');
    P.hp = P.maxHp;
    return '開、關、切換都正常';
  });

  await test('hp、cd、tp：生命不會超過上限，冷卻歸零，傳送不會出地圖也不會卡牆', () => {
    assert(cmd(solo, P, 'hp 99999').ok && P.hp === P.maxHp, '生命超過上限了');
    assert(cmd(solo, P, 'hp 1').ok && P.hp === 1 && cmd(solo, P, 'hp 120').ok && P.hp === 120, 'hp 不對');
    assert(cmd(solo, P, 'hp 50 9').ok === false, '不存在的目標應該失敗');
    for (const k in P.cd) P.cd[k] = solo.time + 30;
    P.ccd = P.ccd.map(() => solo.time + 30);
    assert(cmd(solo, P, 'cd').ok && Object.keys(P.cd).every((k) => P.cd[k] === 0) && P.ccd.every((v) => v === 0), '冷卻沒有歸零');
    const m = solo.map;
    for (const [x, y] of [[0, 0], [20000, 20000], [m.PW / 2, m.PH / 2], [5, m.PH - 3], [333, 777]]) {
      const r = cmd(solo, P, 'tp ' + Math.round(x) + ' ' + Math.round(y));
      assert(r.ok && P.x > 0 && P.y > 0 && P.x < m.PW && P.y < m.PH && !m.circleBlocked(P.x, P.y, CFG.PLAYER_R), '傳送到 ' + x + ',' + y + ' 之後的位置不對：' + P.x + ',' + P.y);
    }
    P.hp = P.maxHp;
    return '都在範圍裡';
  });

  await test('bot：指定角色、數量、難度；不佔真人的位子；超過上限就不加', () => {
    const r = cmd(solo, P, 'bot vampire 3 hard');
    assert(r.ok && bots(solo).length === 3 && bots(solo).every((q) => q.chr.id === 'vampire' && q.fill && q.admBot), '沒有放 3 個吸血鬼：' + JSON.stringify(r));
    assert(cmd(solo, P, 'bot').ok && bots(solo).length === 4, '不寫參數應該放 1 個');
    assert(cmd(solo, P, 'bot random 2 nightmare').ok && cmd(solo, P, 'bot wendigo 1 maggot').ok && bots(solo).length === 7, '夢魘或蛆蛆放不進去');
    assert(cmd(solo, P, 'bot priest 1 easy').ok === false, '電腦不會用的角色應該拒絕');
    assert(solo.size === 1, '電腦佔了真人的位子：' + solo.size);
    cmd(solo, P, 'bot random 8 easy');
    assert(bots(solo).length <= AdminSrv.BOT_ROOM_MAX && bots(solo).length <= solo.maxPlayers - 1 + 0, '超過上限了：' + bots(solo).length);
    const before = bots(solo).map((q) => [q.x, q.y]);
    run(solo, sec(3));
    assert(bots(solo).some((q, i) => Math.hypot(q.x - before[i][0], q.y - before[i][1]) > 20), '電腦沒有在動');
    return '場上 ' + bots(solo).length + ' 個電腦，會自己行動';
  });

  await test('freeze：所有電腦停在原地、不出手；解除之後繼續行動', () => {
    assert(cmd(solo, P, 'freeze').ok && solo.adminInfo().frozen, '沒有停住');
    P.god = true; solo.adminState().gods = 1;
    run(solo, sec(2.5));                                   // 停住之前丟出去的手榴彈、還在飛的子彈先落地
    const at = bots(solo).filter((q) => q.alive).map((q) => [q, q.x, q.y]);
    run(solo, sec(3));
    for (const [q, x, y] of at) assert(!q.alive || Math.hypot(q.x - x, q.y - y) < 6, '停住的電腦動了：' + q.name + ' ' + Math.hypot(q.x - x, q.y - y).toFixed(1));
    assert(cmd(solo, P, 'freeze off').ok && !solo.adminInfo().frozen, '沒有解除');
    run(solo, sec(4));
    assert(at.some(([q, x, y]) => q.alive && Math.hypot(q.x - x, q.y - y) > 20), '解除之後電腦沒有恢復行動');
    assert(cmd(solo, P, 'freeze on').ok && cmd(solo, P, 'freeze').ok && !solo.adminInfo().frozen, 'on / 切換不對');
    P.god = false;
    return at.length + ' 個電腦都停住，解除後繼續';
  });

  await test('kill：指定編號、bots、all；clear：電腦全部收掉', () => {
    for (const q of bots(solo)) if (!q.alive) solo.spawn(q);
    const one = bots(solo)[0];
    assert(cmd(solo, P, 'kill ' + one.id).ok && !one.alive, '指定編號沒有死');
    assert(cmd(solo, P, 'kill ' + one.id).ok === false, '已經倒下的應該失敗');
    assert(cmd(solo, P, 'kill bots').ok && bots(solo).every((q) => !q.alive) && P.alive, 'kill bots 不對');
    for (const q of bots(solo)) solo.spawn(q);
    assert(cmd(solo, P, 'kill all').ok && bots(solo).every((q) => !q.alive) && P.alive, 'kill all 不該殺到自己');
    const n = bots(solo).length;
    const r = cmd(solo, P, 'clear');
    assert(r.ok && bots(solo).length === 0 && solo.adminInfo().bots === 0 && solo.players.size === 1, 'clear 之後還有電腦：' + JSON.stringify(r));
    run(solo, sec(1));
    return '擊殺和清場正常（清掉 ' + n + ' 個）';
  });

  await test('char：換自己或別人的角色；npc 和不存在的角色不行', () => {
    cmd(solo, P, 'bot vampire 1 easy');
    const q = bots(solo)[0];
    assert(cmd(solo, P, 'char wendigo ' + q.id).ok && q.chr.id === 'wendigo' && q.admChar, '沒有換掉別人的角色');
    assert(cmd(solo, P, 'char zombie ' + q.id).ok === false && cmd(solo, P, 'char t_priest_boss').ok === false && P.chr.id === 'priest', 'npc 的角色應該拒絕');
    cmd(solo, P, 'clear');
    return '換角色正常';
  });

  await test('phase2、close：自己進第二階段；指定關閉某人的某項功能', () => {
    cmd(solo, P, 'bot vampire 1 easy'); cmd(solo, P, 'freeze on');
    const q = bots(solo)[0];
    const c1 = cmd(solo, P, 'close ' + q.id + ' sprint');
    assert(c1.ok && q.xc && q.xc.some((c) => c.f === 3 && c.until > solo.time), 'sprint 沒有被關閉：' + JSON.stringify(c1));
    assert(cmd(solo, P, 'close ' + q.id + ' q').ok && q.xc.some((c) => c.f === 0), 'q 沒有被關閉');
    assert(cmd(solo, P, 'close ' + q.id).ok && q.xc.length >= 3, '不寫功能應該隨機關一項');
    assert(cmd(solo, P, 'close ' + q.id + ' map').ok === false, '電腦沒有小地圖，應該拒絕');
    assert(cmd(solo, P, 'close 9').ok === false, '不存在的目標應該失敗');
    assert(cmd(solo, P, 'phase2').ok && P.xph && P.hp === 1, '沒有進第二階段');
    assert(cmd(solo, P, 'phase2').ok === false, '已經在第二階段應該說一聲');
    solo.priestSweep(); P.xph = null; P.hp = P.maxHp;
    cmd(solo, P, 'clear'); cmd(solo, P, 'freeze off');
    return '正常';
  });

  await test('map、end：換地圖重新開始；結束這一局', () => {
    const other = MAPS.order.find((id) => id !== solo.map.id), round = solo.match.round;
    P.kills = 5;
    const r = cmd(solo, P, 'map ' + other);
    assert(r.ok && solo.map.id === other && solo.match.round === round + 1 && P.kills === 0 && P.alive, '沒有換地圖：' + JSON.stringify(r));
    assert(P.evs.some((e) => e[0] === 'map' && e[1] === other) || (run(solo, 1), P.evs.some((e) => e[0] === 'map' && e[1] === other)), '沒有通知換地圖');
    assert(cmd(solo, P, 'map nowhere').ok === false, '不存在的地圖應該失敗');
    assert(solo.match.state === 0 && cmd(solo, P, 'end').ok === false, '人數不夠、對戰還沒開始的時候 end 應該失敗');
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    assert(r2.match.state === 1 && twice(r2, X, 'end').ok && r2.match.state === 2, '沒有結束');
    run(r2, 2);
    assert(X.evs.some((e) => e[0] === 'end' && e[2] === 'admin') && Y.evs.some((e) => e[0] === 'end' && e[2] === 'admin'), '結算的原因不對');
    assert(cmd(r2, X, 'end').ok === false, '已經結束了應該失敗');
    return '換到 ' + other + '、結束都正常';
  });

  await test('wave：喪屍模式跳波次；別的模式不能用', () => {
    assert(cmd(solo, P, 'wave 5').ok === false, '不是喪屍模式應該失敗');
    const z = mkRoom({ mode: 'zombie', legacy: false }), Q = join(z, '神父', 'priest');
    run(z, sec(1));
    assert(z.horde, '沒有開成喪屍模式');
    const r = cmd(z, Q, 'wave 7');
    run(z, sec(1));
    assert(r.ok && z.horde.wave === 7, '沒有跳到第 7 波：' + z.horde.wave);
    assert(cmd(z, Q, 'freeze on').ok && z.horde.frozen === true && cmd(z, Q, 'clear').ok && z.horde.aliveCount === 0, '喪屍沒有停住或清掉');
    return '第 ' + z.horde.wave + ' 波';
  });

  await test('boss：Boss 模式改階段和生命；別的模式不能用', () => {
    assert(cmd(solo, P, 'boss hp 50').ok === false, '不是 Boss 模式應該失敗');
    const b = mkRoom({ mode: 'boss', map: 'ruins', boss: 'boss_brandmgr', legacy: false, maxPlayers: 16 }), Q = join(b, '神父', 'priest');
    run(b, sec(1));
    assert(b.boss, '沒有開成 Boss 模式');
    assert(cmd(b, Q, 'boss hp 50').ok === false, 'Boss 還沒出現應該失敗');
    b.boss.debug({ now: true }); run(b, 3); b.boss.debug({ now: true }); run(b, sec(1));
    const bp = b.boss.p;
    assert(bp && bp.alive, 'Boss 沒有出現');
    assert(cmd(b, Q, 'boss hp 50').ok && Math.abs(bp.hp - bp.maxHp * 0.5) <= 1, 'Boss 的生命不對：' + bp.hp + '/' + bp.maxHp);
    const max = b.boss.chr.boss.phases.length;
    assert(cmd(b, Q, 'boss phase ' + max).ok && b.boss.phase === max - 1, '沒有進最後一個階段');
    assert(cmd(b, Q, 'boss phase ' + (max + 1)).ok === false, '超過階段數應該失敗');
    assert(cmd(b, Q, 'kill ' + bp.id).ok === false && bp.alive, 'kill 不該直接殺 Boss');
    assert(cmd(b, Q, 'kill all').ok && bp.alive, 'kill all 不該殺到 Boss');
    assert(room.adminRun(bp, 'god', ADM).ok === false && b.adminRun(bp, 'god', ADM).denied === true, 'Boss 自己不該能下指令');
    return 'Boss 有 ' + max + ' 個階段';
  });

  await test('劇本模式：除了 help 以外都不能用', () => {
    const s = mkRoom({ mode: 'story', legacy: false, story: { script: 'winter', seats: 1 }, maxPlayers: 1 });
    const Q = s.addPlayer({ id: 'st', emit() {} }, '神父', { loadout: Loadout.normalize({ c: 'priest' }, { testChars: true }) });
    if (!Q || !s.story) return '這個版本的劇本房開不起來，略過';
    Q.chr = CH.get('priest');
    assert(s.adminRun(Q, 'help', ADM).ok === true, 'help 應該可以');
    for (const line of ['god', 'end', 'kill all', 'hp 5']) assert(s.adminRun(Q, line, ADM).ok === false, '劇本裡「' + line + '」應該被拒絕');
    return '劇本不受影響';
  });

  // ================================================================ 再按一次 Enter
  group('會影響其他真人的指令要再按一次 Enter 確認');

  await test('第一次只問、不執行；10 秒內送出一模一樣的才執行；中間換別的指令就要重來', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    const a = cmd(r2, X, 'kill ' + Y.id);
    assert(a.ok && a.confirm === true && Y.alive && /再按一次 Enter/.test(a.msg) && a.msg.indexOf(Y.name) >= 0, '第一次就執行了，或沒有說會影響誰：' + JSON.stringify(a));
    assert(!r2.testMatch, '還沒執行就標成測試場了');
    cmd(r2, X, 'cd');                                       // 中間插了別的
    const b = cmd(r2, X, 'kill ' + Y.id);
    assert(b.confirm === true && Y.alive, '中間換過指令，應該重新確認');
    const c = cmd(r2, X, 'kill  ' + Y.id + ' ');            // 空白不一樣，內容一樣
    assert(c.ok && !c.confirm && !Y.alive, '第二次沒有執行：' + JSON.stringify(c));
    return '兩次才執行';
  });

  await test('超過 10 秒要重新確認；參數不一樣也要重新確認', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    assert(cmd(r2, X, 'hp 10 ' + Y.id).confirm, '應該要確認');
    run(r2, sec(AdminSrv.CONFIRM_S + 1));
    assert(cmd(r2, X, 'hp 10 ' + Y.id).confirm === true && Y.hp !== 10, '過了 10 秒還是執行了');
    assert(cmd(r2, X, 'hp 11 ' + Y.id).confirm === true && Y.hp !== 11, '參數不一樣應該重新確認');
    assert(!cmd(r2, X, 'hp 11 ' + Y.id).confirm && Y.hp === 11, '確認之後沒有執行');
    return '有效 ' + AdminSrv.CONFIRM_S + ' 秒';
  });

  await test('只影響自己的不用確認；影響整個房間的（bot、freeze、clear、map、end）有其他真人才要；對象是電腦不用', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest');
    run(r2, sec(1));
    for (const line of ['bot vampire 1 easy', 'freeze on', 'freeze off', 'kill all', 'clear']) assert(!cmd(r2, X, line).confirm, '沒有其他真人，「' + line + '」不該要確認');
    const Y = join(r2, '真人', 'vampire');
    run(r2, 5);
    for (const line of ['god', 'god off', 'hp 100', 'cd', 'tp 300 300', 'help', 'phase2']) { const r = cmd(r2, X, line); assert(r.ok && !r.confirm, '只影響自己的「' + line + '」不該要確認'); }
    r2.priestSweep(); X.xph = null; X.hp = X.maxHp;
    for (const line of ['bot vampire 1 easy', 'freeze on', 'clear', 'end', 'map ' + MAPS.order.find((id) => id !== r2.map.id), 'kill all', 'char wendigo ' + Y.id, 'close ' + Y.id + ' q', 'hp 5 ' + Y.id]) {
      const r = cmd(r2, X, line); assert(r.confirm === true, '有其他真人，「' + line + '」應該要確認：' + JSON.stringify(r));
    }
    assert(twice(r2, X, 'bot vampire 1 easy').ok && bots(r2).length === 1, '確認之後沒有放電腦');
    const q = bots(r2)[0];
    for (const line of ['kill ' + q.id, 'kill bots']) assert(!cmd(r2, X, line).confirm, '對象是電腦，「' + line + '」不該要確認');
    assert(!cmd(r2, X, 'hp 50 ' + X.id).confirm, '對象是自己不該要確認');
    return '照影響的對象決定';
  });

  // ================================================================ 測試場
  group('測試場：用過影響對戰的指令，這一場所有人不計戰績和排行榜');

  await test('對照組：沒用過指令的一場，戰績和比賽紀錄照常送出', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    X.acc.kills = 3; Y.acc.deaths = 3;
    r2.endMatch(r2.time, null, 'time');
    assert(r2.t.stats.length === 2 && r2.t.ends.length === 1 && r2.t.stats.some((d) => d.pid === X.pid && d.kills === 3 && d.match === 1), '正常的一場沒有記戰績：' + JSON.stringify(r2.t.stats));
    return '2 個人的戰績、1 筆比賽紀錄';
  });

  await test('用過指令：全場通知「測試場」，結束時所有人都不記戰績、不進比賽紀錄；中途離開的人也不記', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire'), Z = join(r2, '路人', 'vampire');
    run(r2, sec(1));
    for (const line of ['help', 'help god', 'nonsense', 'hp 0', 'wave 3', 'boss hp 5']) cmd(r2, X, line);
    cmd(r2, X, 'kill ' + Y.id);                            // 只按一次，還沒確認
    cmd(r2, Y, 'god', ADM); cmd(r2, X, 'god', NOT);         // 被拒絕的
    run(r2, 2);
    assert(!r2.testMatch && !X.snap.tm, 'help、打錯的、被拒絕的、還沒確認的不該標成測試場');
    const r = cmd(r2, X, 'cd');
    run(r2, 2);
    assert(r.tm === true && r2.testMatch && r2.testMatch.by === X.id, '沒有標成測試場');
    for (const q of [X, Y, Z]) assert(q.snap.tm === 1 && q.evs.some((e) => e[0] === 'adm' && e[1] === 1), q.name + ' 沒有收到測試場的通知');
    X.acc.kills = 9; Y.acc.kills = 4; Z.acc.deaths = 2;
    r2.removePlayer(Z.sid);
    r2.endMatch(r2.time, null, 'time');
    assert(r2.t.stats.length === 0 && r2.t.ends.length === 0, '測試場還是記了戰績：' + JSON.stringify(r2.t.stats) + JSON.stringify(r2.t.ends));
    assert(X.acc.kills === 0 && Y.acc.kills === 0, '測試場的數字沒有丟掉，會被算進下一場');
    return '3 個人都沒有記';
  });

  await test('下一場：沒有留下效果就恢復正常計分；無敵、停住、指令放的電腦還在的話繼續是測試場', () => {
    const r2 = mkRoom({ intermission: 1 }), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    cmd(r2, X, 'cd'); assert(r2.testMatch, '沒有標成測試場');
    r2.endMatch(r2.time, null, 'time'); r2.nextRound(r2.time); run(r2, 3);
    assert(!r2.testMatch && r2.match.state === 1 && !X.snap.tm && X.evs.some((e) => e[0] === 'adm' && e[1] === 0), '下一場應該恢復正常');
    X.acc.kills = 2; r2.endMatch(r2.time, null, 'time');
    assert(r2.t.stats.some((d) => d.pid === X.pid && d.kills === 2) && r2.t.ends.length === 1, '恢復正常之後沒有記戰績');
    r2.nextRound(r2.time); run(r2, 3);
    cmd(r2, X, 'god on');
    r2.endMatch(r2.time, null, 'time'); r2.nextRound(r2.time); run(r2, 3);
    assert(r2.testMatch && X.snap.tm === 1, '無敵還開著，下一場應該還是測試場');
    cmd(r2, X, 'god off'); twice(r2, X, 'bot vampire 1 easy');
    r2.endMatch(r2.time, null, 'time'); r2.nextRound(r2.time); run(r2, 3);
    assert(r2.testMatch, '指令放的電腦還在，下一場應該還是測試場');
    twice(r2, X, 'clear');
    r2.endMatch(r2.time, null, 'time'); r2.nextRound(r2.time); run(r2, 3);
    assert(!r2.testMatch, '效果都收掉了，下一場應該恢復正常');
    const n = r2.t.stats.length;
    twice(r2, X, 'map ' + MAPS.order.find((id) => id !== r2.map.id)); run(r2, 3);
    assert(r2.testMatch && r2.match.state === 1, 'map 指令開的那一場應該是測試場');
    r2.endMatch(r2.time, null, 'time');
    assert(r2.t.stats.length === n, 'map 指令開的那一場不該記戰績');
    return '照留下來的效果決定';
  });

  // ================================================================ 紀錄
  group('伺服器記錄誰在什麼時候用了什麼指令');

  await test('執行的、被拒絕的、等確認的都有一筆：時間、房間、玩家、指令、結果', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest'), Y = join(r2, '真人', 'vampire');
    run(r2, sec(1));
    const t0 = Date.now();
    cmd(r2, X, 'hp 50'); cmd(r2, Y, 'god'); cmd(r2, X, 'god', NOT); cmd(r2, X, 'kill ' + Y.id); cmd(r2, X, 'kill ' + Y.id); cmd(r2, X, 'wave 3');
    const log = r2.adminInfo().log;
    assert(log.length === 6 && r2.t.adm.length === 6, '筆數不對：' + log.length + ' / ' + r2.t.adm.length);
    for (const e of log) {
      assert(typeof e.at === 'string' && Math.abs(Date.parse(e.at) - t0) < 5000, '沒有時間');
      assert(e.room === r2.id && e.mode === r2.mode.id && (e.id === X.id || e.id === Y.id) && e.name && typeof e.ok === 'boolean' && typeof e.cmd === 'string', '欄位不完整：' + JSON.stringify(e));
    }
    assert(log[0].ok && log[0].cmd === 'hp 50 ' && log[0].name === '神父' && log[0].pid === X.pid && log[0].ip === ADM.ip, '第一筆不對：' + JSON.stringify(log[0]));
    assert(!log[1].ok && log[1].id === Y.id && /神父/.test(log[1].note), '沒有記下「不是神父」的拒絕');
    assert(!log[2].ok && /管理員/.test(log[2].note) && log[2].ip === NOT.ip, '沒有記下「不是管理員」的拒絕');
    assert(!log[3].ok && log[3].note === '等待確認' && log[4].ok && log[4].cmd === 'kill ' + Y.id, '確認的兩筆不對');
    assert(!log[5].ok && /喪屍/.test(log[5].note), '用不了的指令沒有記原因');
    return '6 筆都有';
  });

  await test('認不得的字不抄進紀錄（有人把代碼誤打進控制台，也不會留在紀錄裡）；紀錄最多留 200 筆', () => {
    const r2 = mkRoom(), X = join(r2, '神父', 'priest');
    run(r2, sec(1));
    const secret = crypto.randomBytes(10).toString('hex');
    cmd(r2, X, secret); cmd(r2, X, 'hp ' + secret); cmd(r2, X, secret, NOT); cmd(r2, X, 'x'.repeat(500) + secret);
    const all = JSON.stringify(r2.adminInfo().log) + JSON.stringify(r2.t.adm);
    assert(r2.adminInfo().log.length === 4 && all.indexOf(secret) < 0, '紀錄裡有打錯的原文');
    for (let i = 0; i < AdminSrv.LOG_MAX + 30; i++) cmd(r2, X, 'cd');
    assert(r2.adminInfo().log.length === AdminSrv.LOG_MAX && r2.t.adm.length === AdminSrv.LOG_MAX + 34, '房間裡應該只留最近 ' + AdminSrv.LOG_MAX + ' 筆，交給主機的不能少');
    return '只記「無法辨識」';
  });

  await test('紀錄寫不進去不影響對戰', () => {
    const r2 = mkRoom({ hooks: { onAdmin() { throw new Error('壞掉了'); } } }), X = join(r2, '神父', 'priest');
    run(r2, sec(1));
    assert(cmd(r2, X, 'hp 50').ok && X.hp === 50, '紀錄出錯就不能下指令了');
    return '照常執行';
  });

  // ================================================================ 單機
  group('單機版要加 &test 才開放');

  const openSolo = (tu) => {
    const srv = new LocalServer({ defer: (f) => f(), rnd: Math.random, bots: 2, level: 'easy' });
    const sock = srv.socket(), o = { srv, sock, res: null };
    sock.on('connect', () => sock.emit('join', { name: '我', mode: 'ffa', loadout: { c: 'priest' }, tk: '1' }, (r) => { o.res = r; }));
    sock.connect();
    const ask = (d) => { let out = null; sock.emit('adm', d, (r) => { out = r; }); return out; };
    o.auth = () => ask(tu === undefined ? { a: 'auth' } : { a: 'auth', tu });
    o.run = (line) => ask({ a: 'run', line });
    return o;
  };

  await test('網址沒有 &test：不開放，指令全部被拒絕', () => {
    const o = openSolo(undefined);
    assert(o.res && o.res.ok && o.res.ch === 'priest', '單機沒有用神父進場：' + JSON.stringify(o.res));
    for (let i = 0; i < 30; i++) o.srv.step();
    const a = o.auth();
    assert(a.ok === false, '沒有 &test 卻開放了');
    for (const line of ['god', 'cd', 'end', 'kill all']) { const r = o.run(line); assert(r.ok === false && r.denied === true, '沒有 &test，「' + line + '」沒有被拒絕'); }
    assert(openSolo(0).auth().ok === false && openSolo('1').auth().ok === false && openSolo(true).auth().ok === false, 'tu 不是 1 也開放了');
    return '被拒絕';
  });

  await test('網址有 &test：不用代碼就能用；清場、停住對單機的電腦對手也有效', () => {
    const o = openSolo(1);
    for (let i = 0; i < 30; i++) o.srv.step();
    assert(o.auth().ok === true, '有 &test 卻不能用');
    assert(o.run('god').ok && o.run('hp 50').ok, '指令沒有生效');
    const room = o.srv.room, me = [...room.players.values()].find((q) => !q.bot);
    assert(me.god && me.hp === 50 && room.testMatch, '指令沒有作用在自己身上');
    assert(o.srv.brains.length === 2 && o.run('freeze on').ok, '單機的電腦對手不見了');
    for (let i = 0; i < 15; i++) o.srv.step();
    const at = o.srv.brains.map((b) => [b.p, b.p.x, b.p.y]);
    for (let i = 0; i < 90; i++) o.srv.step();
    for (const [q, x, y] of at) assert(!q.alive || Math.hypot(q.x - x, q.y - y) < 6, '單機的電腦沒有停住');
    assert(o.run('freeze off').ok && o.run('clear').ok, 'clear 失敗');
    o.srv.step();
    assert(o.srv.brains.length === 0 && room.players.size === 1 && o.srv.errors === 0, '清場之後還有電腦，或出了錯：' + o.srv.brains.length + ' / ' + o.srv.errors);
    assert(o.run('bot vampire 2 normal').ok, '放不了電腦');
    for (let i = 0; i < 60; i++) o.srv.step();
    assert(room.players.size === 3 && o.srv.errors === 0, '放電腦之後出錯了');
    // 換成別的角色進場：一樣被拒絕
    const srv2 = new LocalServer({ defer: (f) => f(), rnd: Math.random, bots: 1, level: 'easy' }), s2 = srv2.socket();
    s2.on('connect', () => s2.emit('join', { name: '我', mode: 'ffa', loadout: { c: 'vampire' }, tk: '1' }, () => {}));
    s2.connect();
    let r1 = null, r2 = null; s2.emit('adm', { a: 'auth', tu: 1 }, (r) => { r1 = r; }); s2.emit('adm', { a: 'run', line: 'god' }, (r) => { r2 = r; });
    assert(r1.ok && r2.ok === false && r2.denied, '單機沒有用神父也能下指令');
    return '單機可以用，而且還是要用神父';
  });

  await finish();
})();
