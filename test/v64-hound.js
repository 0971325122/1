'use strict';
/*
 * PIXEL ARENA - 正式角色「獵犬」（V0.64，正子腦步兵戰車 A-01）的測試
 *
 * 和 test/v62-rose.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 有隊友的那幾組用團隊擊倒賽的房間（clash）。
 *
 *   執行： npm run test:hound        HD_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), ST = require('../shared/status.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js'), LINES = require('../shared/lines.js');
const { Room } = require('../server/room.js');
const J = JSON.stringify;
const test = (n, f) => (process.env.HD_ONLY && n.indexOf(process.env.HD_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS, ACT } = W, WI = W.weaponConfig.index;
const HD = CH.get('hound'), V = HD.vehicle, GUN = WEAPONS[WI.autocannon], MSL = WEAPONS[WI.lightmissile], [SMK, RAMP, TAG] = HD.skills;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3, UP = IN.UP, DOWN = IN.DOWN, LEFT = IN.LEFT, RIGHT = IN.RIGHT;

CH.define({ id: 't_tank64', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun64', name: '測試槍手', stats: { hp: 900 }, weapons: ['pistol'] });
// 空地：中間一道直的牆（x = 36 ~ 37 格），留一個兩格寬（32 px）的門在 y = 18 ~ 19 格、一個一格寬的縫在 y = 26 格
const T = 16, DOOR_Y = 19 * T, GAP_Y = 26.5 * T, WALL_X = 36 * T;
const OPEN = require('../shared/map.js').create({ id: 't_open64', name: '空地', theme: 'ruins', W: 70, H: 40, base: '.', build(h) { h.hollow(0, 0, 69, 39, '.'); h.fill(36, 4, 37, 17, '#'); h.fill(36, 20, 37, 25, '#'); h.fill(36, 27, 37, 35, '#'); h.fill(55, 10, 55, 10, '#'); /* 一格大的柱子（V0.64.3：小障礙物） */ for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open64 = OPEN;

function mkRoom(opts) { const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 12, map: 'base', mode: 'ffa' }, opts || {})); if (r.sides) r.sides.sync = () => {}; r.map = OPEN; r.setupMap(); return r; }
function join(room, name, id, team) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(J(m)); p.snap = m; if (m.sm) p.sm = m.sm; if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
  if (team !== undefined && room.sides) room.debug(p, { cmd: 'clash', team });
  if (id) as(room, p, id);
  return p;
}
function run(room, n, each) {
  for (let i = 0; i < n; i++) {
    for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]);
    room.step(); room.broadcast();
    if (each && each(i)) return i;
  }
  return n;
}
const sec = (s) => Math.round(s * CFG.TICK_RATE);
function as(room, p, id) { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); p.hp = p.maxHp; }
function place(room, p, x, y, aim, ch) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0; p.queue.length = 0;
  if (p.car) { hd(room, p, { ch: ch === undefined ? (aim || 0) : ch, v: 0 }); p.nextFire.fill(0); }
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const hd = (room, p, d) => room.debug(p, Object.assign({ cmd: 'hound' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const car = (room, p) => S(room, p).car;
const hit = (room, v, a, n, dir, o) => { const h0 = v.hp + v.armor; room.damage(v, a, n, Object.assign({ kind: 'bullet', w: WI.pistol, dir, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o || {})); return h0 - v.hp - v.armor; };
const OX = 200, OY = 480;        // 牆的左邊、下面一大片空地

(async () => {
  console.log('PIXEL ARENA 正式角色「獵犬」測試');

  // ================================================================== 沒有隊友的房間（自由混戰）
  {
    const room = mkRoom(), A = join(room, '獵犬', 'hound'), X = join(room, '甲', 't_tank64'), Y = join(room, '乙', 't_tank64'), Z = join(room, '丙', 't_tank64');
    const ALL = [A, X, Y, Z];
    function set(pos, ch) {
      room.bullets.length = 0; room.missiles.length = 0; room.cans.length = 0; room.smokes.length = 0; room.fxVer++;
      const far = [[OX + 300, OY + 100], [OX - 150, OY + 100], [OX + 300, OY - 180]];
      [X, Y, Z].forEach((p, i) => { const q = (pos && pos[i]) || far[i]; as(room, p, 't_tank64'); place(room, p, q[0], q[1], Math.PI); });
      place(room, A, OX, OY, 0, ch || 0); A.in.d = 100; run(room, 1);
      for (const p of ALL) p.evs.length = 0;
    }
    run(room, 2);

    group('設定檔');
    await test('數值照需求：生命 50、最高移速 120、車身 52×26、兩個被動、兩把武器、三個技能', () => {
      assert(!HD.test && !HD.npc && CH.allowed('hound', false) && CH.visible(false).some((c) => c.id === 'hound'), '不是正式角色');
      assert(HD.stats.hp === 50 && HD.stats.speed === 120 && HD.look.head === 'hound', '生命、移速、外觀');
      assert(V.len === 52 && V.wid === 26 && V.accelTime === 3 && Math.abs(V.reverse * 120 - 50) < 0.01 && V.sight === 1.3, '車輛 ' + J(V).slice(0, 200));
      assert(V.boost.speed === 160 && V.boost.time === 2 && V.boost.cooldown === 10, '全速');
      assert(HD.stats.body.car && HD.stats.body.walk === 13 && HD.stats.body.r === 13 && HD.stats.body.half === 13, '撞牆直徑 26 的圓、受擊的長條');
      assert(HD.frontArmor.arc === 120 && HD.frontArmor.taken === 0.5 && HD.positronic, '被動');
      assert(GUN.damage === 12 && GUN.range === 520 && GUN.sight === 1.2 && GUN.guide && GUN.cooldown === 0.4 && GUN.shell.blast === 36 && GUN.shell.burn.damage === 9 && GUN.shell.burn.time === 3 && GUN.spool.after === 1.5 && GUN.spool.cooldown === 0.2 && GUN.spool.heat === 4 && GUN.spool.lock === 1.5 && GUN.noAmmo && GUN.charOnly === 'hound', '自動砲');
      assert(MSL.mag === 4 && MSL.damage === 50 && MSL.range === 650 && MSL.reload === 6 && MSL.missile.lock === 0.35 && MSL.missile.blast === 60 && MSL.sight === 1.2 && MSL.missile.minLock === 80, '飛彈');
      assert(SMK.kind === 'smokeshot' && SMK.charges === 6 && SMK.gap === 0.3 && SMK.range === 250 && SMK.radius === 55 && SMK.duration === 6 && SMK.cooldown === 20, 'Q');
      assert(RAMP.kind === 'ramp' && RAMP.openTime === 0.5 && RAMP.seats === 2 && RAMP.openSpeed === 60 && RAMP.armor === 20 && RAMP.haste === 0.2 && RAMP.hasteTime === 3 && RAMP.hasteLock === 12 && RAMP.eject === 30 && RAMP.cooldown === 0, 'E');
      assert(RAMP.repairTime === 3 && RAMP.repairHeal === 20 && RAMP.repairCooldown === 20, '自動維修');
      assert(TAG.kind === 'designate', 'C');
      assert(CH.at(HD.idx) === HD && HD.idx > CH.get('happyrose').idx && !CH.list.slice(HD.idx + 1).some((c) => !/^t_/.test(c.id)), '新角色要接在清單最後 ' + HD.idx);
    });
    await test('分類表有補：定位、法術的分類、被標定清得掉；台詞不超過字數', () => {
      assert(ROLES.of(HD, 0).main === 'support' && ROLES.of(HD, 0).tags.indexOf('狙擊') >= 0 && ROLES.of(HD, 0).tags.indexOf('保護單位') >= 0, '定位');
      for (const k of ['autocannon', 'lightmissile', 'hound_wreck', 'shellfire']) assert(ST.MAGIC.weapon[k] === 0, k); for (const k of ['smokeshot', 'ramp', 'designate']) assert(ST.MAGIC.skill[k] === 0, k);
      assert(ST.BAD.some((d) => d.key === 'tgt') && ST.BUFF.some((d) => d.key === 'esc'), '狀態');
      for (const id of ['aboard', 'arrived', 'tagged', 'onedown']) { const s = LINES.text(LINES.CODE[id], 1, 0, 'hound'); assert(s && s.length <= LINES.MAX, id + '「' + s + '」'); }
      assert(LINES.text(LINES.CODE.aboard, 1) === '請上車。' && LINES.text(LINES.CODE.arrived, 1) === '已抵達，注意腳下。' && LINES.text(LINES.CODE.tagged, 1) === '目標已標定。' && LINES.text(LINES.CODE.onedown, 1) === '……少一名。' && LINES.text(LINES.CODE.ok, 1, 0, 'hound') === '收到。', '句子');
    });

    group('駕駛');
    await test('W 前進：靜止到全速約 3 秒（1.5 秒時大約一半），最高 120 px/s；放開油門慢慢停下來', () => {
      set(); place(room, A, 60, OY, 0, 0); A.in.bits = UP; run(room, sec(1.5)); const half = car(room, A).speed; near(half, 60, 5, '1.5 秒');
      run(room, sec(1.5)); near(car(room, A).speed, 120, 3, '3 秒'); run(room, sec(0.5)); near(car(room, A).speed, 120, 0.5, '最高');
      assert(Math.abs(A.y - OY) < 0.5 && A.x > 60 + 200, '沒有直直往前 ' + A.x + ',' + A.y);
      A.in.bits = 0; run(room, sec(1)); const c1 = car(room, A).speed; assert(c1 < 120 && c1 > 40, '放開一秒 ' + c1); run(room, sec(2)); assert(car(room, A).speed === 0, '沒有停下來'); assert(A.x < WALL_X - 20, '測試場地不夠長');
      return '1.5 秒 ' + half.toFixed(1) + ' px/s';
    });
    await test('S 倒車：最高 50 px/s；前進中按 S 是煞車', () => {
      set(); A.in.bits = DOWN; run(room, sec(3)); const c = car(room, A); near(c.fwd, -50, 1, '倒車'); assert(A.x < OX - 40, '沒有往後 ' + A.x);
      set(); hd(room, A, { v: 120 }); A.in.bits = DOWN; run(room, sec(0.4)); const f = car(room, A).fwd; assert(f > 0 && f < 80, '煞車 ' + f); run(room, sec(1)); assert(car(room, A).fwd <= 0, '沒有煞住');
    });
    await test('A／D 轉向：原地每秒 150°，全速時比較慢；不按油門只會原地轉；砲塔跟著準心，和車身無關', () => {
      set(); A.in.bits = RIGHT; A.in.aim = 2; run(room, sec(1)); near(car(room, A).ch, 150 * Math.PI / 180, 0.06, '原地右轉一秒'); assert(Math.hypot(A.x - OX, A.y - OY) < 0.5, '原地轉卻移動了');
      near(A.aim, 2, 0.01, '砲塔');
      set(); A.in.bits = LEFT; run(room, sec(0.5)); near(car(room, A).ch, -75 * Math.PI / 180, 0.06, '左轉半秒');
      set(); hd(room, A, { v: 120 }); A.in.bits = UP | RIGHT; run(room, sec(1)); const t = car(room, A).ch * 180 / Math.PI; assert(t > 70 && t < 100, '全速轉一秒 ' + t.toFixed(1) + '°'); return '全速 ' + t.toFixed(0) + '°／秒';
    });
    await test('高速轉彎會側滑：車頭轉過去了，車還在往原本的方向滑；慢的時候幾乎不滑', () => {
      const slip = (v0) => { set(); hd(room, A, { v: v0 }); A.in.bits = UP | RIGHT; run(room, sec(0.6)); const c = car(room, A); return Math.abs(Math.atan2(c.vy, c.vx) - c.ch) * 180 / Math.PI; };
      const fast = slip(120), slow = slip(25); assert(fast > 12, '全速側滑只有 ' + fast.toFixed(1) + '°'); assert(slow < fast * 0.6, '慢速 ' + slow.toFixed(1) + '° 全速 ' + fast.toFixed(1) + '°'); return '全速 ' + fast.toFixed(0) + '°、慢速 ' + slow.toFixed(0) + '°';
    });
    await test('撞牆速度歸零；擦到牆只損失撞進去的那一部分', () => {
      set(); place(room, A, WALL_X - 60, 8 * T, 0, 0); hd(room, A, { v: 120 }); A.in.bits = UP; A.evs.length = 0; run(room, sec(0.5)); A.in.bits = 0;
      assert(car(room, A).speed < 1, '撞牆之後還有速度 ' + car(room, A).speed); near(A.x, WALL_X - 13, 0.6, '停在牆前面（半徑 13）'); assert(ev(A, 'Abp').length >= 1, '沒有撞牆的事件');
      const sl = Math.PI / 2 - 0.15; set(); place(room, A, WALL_X - 20, 6 * T, 0, sl); hd(room, A, { ch: sl, v: 120 }); A.in.bits = UP; run(room, sec(1)); const c = car(room, A); assert(c.speed > 60, '擦牆也整個停了 ' + c.speed); assert(A.y > 6 * T + 60 && Math.abs(A.x - (WALL_X - 13)) < 1, '應該貼著牆往下滑 ' + A.x.toFixed(1) + ',' + A.y.toFixed(1));
    });
    await test('正對著小障礙物（一格大的柱子）：踩著油門會自己滑過去接著開，不會整輛停住；撞擊聲不會連著響', () => {
      const PX = 55.5 * T, PY = 10.5 * T;
      for (const off of [0, 5, -5, 9]) { set(); place(room, A, PX - 80, PY + off, 0, 0); hd(room, A, { v: 110 }); A.in.bits = UP; A.evs.length = 0; let slow = 0; const n = run(room, sec(2.5), () => { if (car(room, A).speed < 20) slow++; return A.x > PX + 50; }); A.in.bits = 0;
        assert(A.x > PX + 50 && n < sec(1.9), '沒有繞過去（偏 ' + off + '）：x = ' + (A.x - PX).toFixed(1) + '、' + (n / CFG.TICK_RATE).toFixed(2) + ' 秒'); assert(slow <= 3, '中間停住了 ' + slow + ' 刻（偏 ' + off + '）'); assert(ev(A, 'Abp').length <= 2, '撞擊聲太多 ' + ev(A, 'Abp').length); }
      set(); place(room, A, PX - 80, PY, 0, 0); hd(room, A, { v: 110 }); run(room, sec(1.5)); assert(A.x < PX - 8 - 12, '沒踩油門不會自己繞：' + (A.x - PX).toFixed(1));
    });
    await test('斜 45° 擦著牆開：不會整個停住，順著牆走；正對著牆還是歸零（上面那一項）', () => {
      const a = Math.PI / 4; set(); place(room, A, WALL_X - 40, 6 * T, 0, a); hd(room, A, { ch: a, v: 110 }); A.in.bits = UP; A.evs.length = 0; const y0 = A.y; let stop = 0; run(room, sec(2), (i) => { if (i > 15 && Math.hypot(A.cvx, A.cvy) < 5) stop++; }); A.in.bits = 0;
      assert(A.y - y0 > 70 && stop === 0 && Math.abs(A.x - (WALL_X - 13)) < 1.5, '順著牆走了 ' + (A.y - y0).toFixed(0) + ' px、停了 ' + stop + ' 刻、x ' + A.x.toFixed(1)); assert(ev(A, 'Abp').length <= 6, '撞擊聲太多 ' + ev(A, 'Abp').length);
    });
    await test('兩格寬的門過得去、轉進去不卡牆；一格寬的縫過不去', () => {
      const AWAY = [[60, 60], [60, 110], [60, 160]];      // 其他人站遠一點，不要擋在門口
      for (const off of [0, 2.5, -2.5]) { set(AWAY); place(room, A, WALL_X - 70, DOOR_Y + off, 0, 0); A.in.bits = UP; run(room, sec(3)); assert(A.x > WALL_X + 60, '門沒過去（偏 ' + off + '）：x = ' + A.x.toFixed(1)); }
      // 斜著開過去：從門的斜前方出發，一路轉向門的另一邊
      set(AWAY); place(room, A, WALL_X - 90, DOOR_Y - 60, 0, 0.7); A.in.bits = UP;
      let lined = false;      // 先開到門的正前方對齊，再直直穿過去
      run(room, sec(7), () => { if (!lined && Math.hypot(WALL_X - 60 - A.x, DOOR_Y - A.y) < 6) lined = true; const gx = lined ? WALL_X + 140 : WALL_X - 60; A.in.bits = OPEN.carSteer(A.ch, Math.atan2(DOOR_Y - A.y, gx - A.x), Math.max(0, car(room, A).fwd)); return A.x > WALL_X + 80; });
      assert(A.x > WALL_X + 80, '轉彎進門卡住了：' + A.x.toFixed(1) + ',' + A.y.toFixed(1));
      set(); place(room, A, WALL_X - 70, GAP_Y, 0, 0); A.in.bits = UP; run(room, sec(3)); assert(A.x < WALL_X, '一格寬的縫居然過去了');
    });
    await test('撞到人不造成傷害，只會把人擠開；歌利亞這種不動的目標反過來把車擋住', () => {
      set([[OX + 60, OY]]); const x0 = X.x; A.in.bits = UP; run(room, sec(2.5)); assert(X.hp === X.maxHp, '撞到人扣血了'); assert(Math.hypot(X.x - A.x, X.y - A.y) >= 13 + 5 - 0.6, '人還在車裡 ' + Math.hypot(X.x - A.x, X.y - A.y)); assert(X.x > x0 + 20 || Math.abs(X.y - OY) > 10, '沒有被擠開 ' + X.x + ',' + X.y);
      set([[OX + 70, OY]]); as(room, X, 'goliath'); place(room, X, OX + 70, OY, Math.PI); const gx = X.x; A.in.bits = UP; run(room, sec(2.5)); near(X.x, gx, 0.5, '歌利亞被推動了'); assert(A.x < gx - 13 - 6, '車開進歌利亞裡了 ' + A.x);
    });
    await test('不會被擊退；暈眩、緩速照樣有效（暈眩的時候車停住）', () => {
      set(); room.damage(A, X, 5, { kind: 'melee', w: WI.dagger, dir: 0, kb: 400, stun: 0, x: A.x, y: A.y }); run(room, 5); near(A.x, OX, 0.5, '被擊退了');
      set(); hd(room, A, { v: 120 }); A.in.bits = UP; A.stunUntil = room.time + 1; run(room, 3); assert(car(room, A).speed === 0, '暈眩還在動');
      set(); A.chill = 0.5; A.in.bits = UP; run(room, sec(4), () => { A.chill = 0.5; }); near(car(room, A).speed, 60, 3, '緩速 50%');
    });
    await test('沒有一般的衝刺；空白鍵「全速」：2 秒內最高 160 px/s，冷卻 10 秒', () => {
      set(); hd(room, A, { v: 120 }); A.in.bits = UP | IN.SPRINT; run(room, sec(1)); near(car(room, A).speed, 120, 0.5, '按 Shift');
      A.in.bits = UP | IN.FLY; run(room, 2); A.in.bits = UP; assert(ev(A, 'Abo', (e) => e[2] === 1).length === 1, '沒有開始'); let top = 0; run(room, sec(1.9), () => { top = Math.max(top, car(room, A).speed); }); near(top, 160, 2, '全速');
      run(room, sec(1)); assert(car(room, A).speed < 150, '2 秒後還是 160'); assert(car(room, A).boostCd > 6.5 && car(room, A).boostCd < 7.2, '冷卻 ' + car(room, A).boostCd);
      A.in.bits = UP | IN.FLY; run(room, 2); A.in.bits = UP; run(room, 5); assert(ev(A, 'Abo', (e) => e[2] === 1).length === 1, '冷卻中又開了一次');
      assert(A.snap.me.car && A.snap.me.car.length >= 16 && Math.abs(A.snap.me.car[0] - A.ch) < 0.01, '快照的 me.car');
    });

    group('正面裝甲與正子腦');
    await test('車頭方向 120° 內 −50%：正面 20 → 10，側面、車尾 20；看車身不看砲塔', () => {
      set(); A.maxHp = A.hp = 500;
      assert(hit(room, A, X, 20, Math.PI) === 10, '正面'); assert(hit(room, A, X, 20, Math.PI + 55 * Math.PI / 180) === 10, '偏 55°'); assert(hit(room, A, X, 20, Math.PI + 65 * Math.PI / 180) === 20, '偏 65°');
      assert(hit(room, A, X, 20, Math.PI / 2) === 20, '側面'); assert(hit(room, A, X, 20, 0) === 20, '車尾');
      A.in.aim = Math.PI; run(room, 2); assert(hit(room, A, X, 20, Math.PI) === 10 && hit(room, A, X, 20, 0) === 20, '砲塔轉了之後變了');
      hd(room, A, { ch: Math.PI / 2 }); assert(hit(room, A, X, 20, -Math.PI / 2) === 10 && hit(room, A, X, 20, Math.PI) === 20, '車身轉了之後沒跟著變');
      run(room, 1); A.evs.length = 0; hd(room, A, { ch: 0 }); hit(room, A, X, 20, Math.PI); hit(room, A, X, 20, 0); run(room, 1); const es = ev(A, 'Aar'); assert(es.length === 2 && es[0][5] === 1 && es[1][5] === 0, '火花的事件 ' + J(es));
      assert(hit(room, A, X, 20, Math.PI, { kind: 'explosion' }) === 10 && hit(room, A, X, 20, Math.PI, { kind: 'skill' }) === 10 && hit(room, A, X, 20, Math.PI, { kind: 'melee' }) === 10, '爆炸、技能、近戰也算');
      assert(hit(room, A, X, 20, Math.PI, { pure: true, nocombo: true }) === 20, '持續傷害不算正面');
    });
    await test('真的開槍：站在正前方的人打它只有一半，繞到車尾才是全額；受擊的形狀跟著車身（車頭車尾長、兩側窄）', () => {
      const shots = (x, y, aim) => { set([[x, y]]); as(room, X, 't_gun64'); place(room, X, x, y, aim); A.maxHp = A.hp = 500; A.hp = 500; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, sec(0.6)); return 500 - A.hp; };
      const front = shots(OX + 120, OY, Math.PI), rear = shots(OX - 120, OY, 0); assert(front > 0 && rear === front * 2, '正面 ' + front + '、車尾 ' + rear);
      // 車頭前面 22 px 的地方打得到（長條），側面 22 px 打不到
      const graze = (dx, dy, aim) => { set([[OX + dx, OY + dy]]); as(room, X, 't_gun64'); place(room, X, OX + dx, OY + dy, aim); A.maxHp = A.hp = 500; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, sec(0.5)); return 500 - A.hp; };
      assert(graze(22, -100, Math.PI / 2) > 0, '車頭前段沒打到'); assert(graze(-22, -100, Math.PI / 2) > 0, '車尾後段沒打到'); assert(graze(0, -100, Math.PI / 2) > 0, '車身中間沒打到');
      assert(graze(34, -100, Math.PI / 2) === 0, '車頭前面 34 px 不該打到');
      set(); place(room, A, OX, OY, 0, Math.PI / 2); as(room, X, 't_gun64'); place(room, X, OX + 22, OY - 100, Math.PI / 2); A.maxHp = A.hp = 500; X.in.bits = IN.FIRE; run(room, 2); X.in.bits = 0; run(room, sec(0.5)); assert(A.hp === 500, '車身轉 90° 之後，旁邊 22 px 不該打到');
    });
    await test('正子腦：免疫混亂、魅惑、恐懼、流血；暈眩、震懾、緩速照常', () => {
      set(); room.applyFear(A, X, { duration: 5, taken: 1.3 }, 1, room.time); assert(!A.fear, '混亂');
      if (room.applyCharm) { room.applyCharm(A, X, 3, room.time); assert(!A.charm, '魅惑'); }
      if (room.applyFlee) { room.applyFlee(A, X, 3, 100, room.time); run(room, 2); assert(!A.charm && !A.flee, '恐懼'); }
      room.applyBleed(A, X, { bleedDps: 10, bleedTime: 3, bleedTick: 0.5 }, room.time); run(room, sec(1)); assert(!A.bleeds && A.hp === A.maxHp, '流血 ' + A.hp);
      A.fear = { until: room.time + 5, taken: 1.3 }; A.bleeds = { x: 1 }; run(room, 2); assert(!A.fear && !A.bleeds, '直接塞進去的也要清掉');
      room.applyFear(X, A, { duration: 2, taken: 1.3 }, 1, room.time); assert(!!X.fear, '別人照樣會混亂'); X.fear = null;
      room.applyMute(A, X, { duration: 2 }, room.time); assert(!!A.mute, '震懾應該有效'); A.mute = null;
      room.damage(A, X, 1, { kind: 'skill', w: 0, dir: 0, kb: 0, stun: 1, x: A.x, y: A.y }); assert(A.stunUntil > room.time + 0.5, '暈眩應該有效'); A.stunUntil = 0;
    });

    await test('遇到林德蠕龍（V0.63）：毒液吐息的中毒不會留在車上（正子腦）；類龍種的林德蠕龍標定不了（被標定算負面狀態）', () => {
      set([[OX + 200, OY]]); const B = WEAPONS[WI.venombreath].breath, h0 = A.hp; room.applyVenom(A, X, B, room.time); run(room, sec(B.poisonTime + 0.6)); assert(A.hp === h0 && !A.vnm, '車中毒了 ' + J([A.hp, h0, !!A.vnm]));
      as(room, X, 'lindworm'); place(room, X, OX + 200, OY, Math.PI); run(room, 3); hd(room, X, { tag: A.id, t: 6 }); run(room, 3); assert(!X.tgt, '林德蠕龍被標定了'); as(room, X, 't_tank64'); run(room, 2);
    });

    group('35mm 自動砲');
    await test('每秒 2.5 發、每發 12、射程 520；連射 1.5 秒後升到每秒 5 發', () => {
      set([[OX + 150, OY]]); A.in.bits = IN.FIRE; A.evs.length = 0; run(room, sec(1)); const n1 = ev(A, 'shot').length; const shell = () => ev(A, 'hit').filter((e) => e[1] === X.id && e[7] === WI.autocannon); assert(n1 >= 2 && n1 <= 3, '第一秒 ' + n1 + ' 發');
      run(room, sec(0.6)); A.evs.length = 0; run(room, sec(1)); const n2 = ev(A, 'shot').length; assert(n2 >= 4 && n2 <= 6, '加速後一秒 ' + n2 + ' 發'); A.in.bits = 0; run(room, sec(0.5));
      assert(shell().length >= 4 && shell().every((e) => e[3] === 12), '每發 12：' + J(shell().map((e) => e[3])));
      const LY = 37.5 * T;      // 牆的下面，整排沒有東西擋著
      set([[OX + 515, LY]]); place(room, A, OX, LY, 0, 0); run(room, 2); A.evs.length = 0; A.in.bits = IN.FIRE; run(room, 3); A.in.bits = 0; run(room, sec(1)); assert(shell().length === 1, '515 px 沒打到');
      set([[OX + 545, LY]]); place(room, A, OX, LY, 0, 0); run(room, 2); A.in.bits = IN.FIRE; run(room, 3); A.in.bits = 0; run(room, sec(1)); assert(X.hp === X.maxHp, '545 px 打到了');
      return n1 + ' → ' + n2 + ' 發／秒';
    });
    await test('砲彈會爆炸（半徑 36 px）：旁邊的人也受 12 傷害；3 秒一共燒 9，不疊加', () => {
      set([[OX + 150, OY], [OX + 150, OY + 18], [OX + 150, OY + 60]]); A.in.aim = 0; run(room, 2); A.evs.length = 0; A.in.bits = IN.FIRE; run(room, 2); A.in.bits = 0; run(room, sec(0.4));
      const of = (p, w) => ev(A, 'hit').filter((e) => e[1] === p.id && e[7] === w).reduce((s, e) => s + e[3], 0);
      assert(of(X, WI.autocannon) === 12 && of(Y, WI.autocannon) === 12 && of(Z, WI.autocannon) === 0, '爆炸：' + [X, Y, Z].map((p) => of(p, WI.autocannon))); assert(X.snap.me.brn > 0, '快照沒有燃燒的秒數');
      run(room, sec(3.2)); assert(of(X, WI.shellfire) === 9 && of(Y, WI.shellfire) === 9, '燃燒：' + [X, Y].map((p) => of(p, WI.shellfire))); assert(!X.snap.me.brn, '火沒有熄');
    });
    await test('連射 4 秒過熱：停 1.5 秒才能再打；中途停火會散熱，連射也從頭算', () => {
      set(); A.in.bits = IN.FIRE; A.evs.length = 0; const t = run(room, sec(6), () => ev(A, 'Aoh').length > 0); near(t / CFG.TICK_RATE, 4, 0.15, '幾秒過熱');
      A.evs.length = 0; run(room, sec(1.3)); assert(ev(A, 'shot').length === 0, '過熱還打得出去'); assert(A.snap.me.car[8] > 0, '快照沒有過熱的秒數'); run(room, sec(0.5)); assert(ev(A, 'shot').length >= 1, '1.5 秒後沒有恢復'); A.in.bits = 0;
      set(); A.in.bits = IN.FIRE; run(room, sec(3)); A.in.bits = 0; run(room, sec(1)); const s = S(room, A).spool; near(s.heat, 1, 0.15, '放開一秒退掉 2 秒的熱'); assert(!s.fast, '停火之後還是快的');
      A.in.bits = IN.FIRE; A.evs.length = 0; run(room, sec(1)); assert(ev(A, 'shot').length <= 3, '停火再打應該從慢的開始'); A.in.bits = 0;
    });

    group('輕型飛彈');
    const arm = () => { room.onSwitch(A, WI.lightmissile); run(room, sec(0.3)); A.evs.length = 0; };
    await test('按 2 換飛彈；準心指著敵人 0.35 秒鎖定；80 px 內鎖不到；被鎖定的人看得到警告', () => {
      set([[OX + 220, OY]]); arm(); assert(A.w === WI.lightmissile, '沒換過去'); A.in.aim = 0; A.in.d = 220;
      run(room, sec(0.2)); assert(car(room, A).lock && !car(room, A).lock.got, '0.2 秒：應該正在鎖'); assert(X.snap.me.lkd && X.snap.me.lkd[0] === 1, '被鎖的人沒有警告');
      run(room, sec(0.25)); assert(car(room, A).lock.got && car(room, A).lock.q === X.id, '0.45 秒：應該鎖定了'); assert(X.snap.me.lkd[0] === 2 && A.snap.me.car[10] === X.id && A.snap.me.car[11] === 1, '快照');
      A.in.aim = Math.PI / 2; run(room, sec(0.8)); assert(!car(room, A).lock, '準心離開之後鎖定還在');
      set([[OX + 60, OY]]); arm(); A.in.d = 60; run(room, sec(0.8)); assert(!car(room, A).lock, '60 px 不該鎖得到');
    });
    await test('鎖定後發射：追著走開的人轉彎，50 傷害；沒鎖定就直直飛', () => {
      set([[OX + 220, OY]]); arm(); A.in.d = 220; run(room, sec(0.5)); X.in.bits = IN.UP | IN.SPRINT;      // 目標往上跑
      tap(room, A, IN.FIRE, 2); assert(ev(A, 'Aml').length === 1 && ev(A, 'Aml')[0][6] === X.id, '沒有帶目標發射'); A.in.aim = Math.PI;      // 發射之後準心移開也照追
      run(room, sec(3), () => ev(A, 'Amx').length > 0); X.in.bits = 0; assert(X.hp === X.maxHp - 50, '追蹤沒打到（' + (X.maxHp - X.hp) + '），他跑到 ' + X.x.toFixed(0) + ',' + X.y.toFixed(0));
      set([[OX + 220, OY - 90]]); arm(); A.in.aim = 0; A.in.d = 220; run(room, 3); tap(room, A, IN.FIRE, 2); assert(ev(A, 'Aml')[0][6] === 0, '不該有目標'); run(room, sec(3)); assert(X.hp === X.maxHp, '沒鎖定的打到旁邊的人了');
      const m = ev(A, 'Amx'); assert(m.length === 1 && Math.abs(m[0][4] - OY) < 3 && m[0][3] > OX + 300, '應該直直往前飛 ' + J(m));
    });
    await test('爆炸半徑 60 px：旁邊的人也受傷；牆擋得住飛彈', () => {
      set([[OX + 220, OY], [OX + 220, OY + 30], [OX + 220, OY + 70]]); arm(); A.in.d = 220; run(room, sec(0.5)); tap(room, A, IN.FIRE, 2); run(room, sec(3), () => ev(A, 'Amx').length > 0);
      assert(X.hp === X.maxHp - 50 && Y.hp === Y.maxHp - 50, '直接命中 ' + (X.maxHp - X.hp) + '、30 px 外 ' + (Y.maxHp - Y.hp)); assert(Z.hp === Z.maxHp, '70 px 外也受傷了');
      // 牆的另一邊：鎖得到，飛彈撞牆
      set(); place(room, A, WALL_X - 120, 10 * T, 0, 0); place(room, X, WALL_X + 150, 10 * T, Math.PI); arm(); A.in.d = 270; run(room, sec(0.6)); assert(car(room, A).lock && car(room, A).lock.got, '隔著牆應該鎖得到');
      tap(room, A, IN.FIRE, 2); run(room, sec(3), () => ev(A, 'Amx').length > 0); assert(X.hp === X.maxHp, '飛彈穿牆了'); assert(ev(A, 'Amx')[0][5] === 1, '應該是撞牆');
    });
    await test('4 發打完裝填 6 秒；換回自動砲照樣裝填', () => {
      set(); arm(); A.in.aim = -Math.PI / 2; A.in.bits = IN.FIRE; run(room, sec(2.4)); A.in.bits = 0; assert(ev(A, 'Aml').length === 4, '打了 ' + ev(A, 'Aml').length + ' 發'); assert(car(room, A).mag === 0 && car(room, A).reload > 5, '沒有開始裝填');
      tap(room, A, IN.FIRE, 2); assert(ev(A, 'Aml').length === 4, '空的還打得出去');
      room.onSwitch(A, WI.autocannon); run(room, sec(3)); assert(A.w === WI.autocannon && car(room, A).reload > 2 && car(room, A).reload < 3.2, '換武器之後裝填停了 ' + car(room, A).reload);
      run(room, sec(3.2)); assert(car(room, A).mag === 4 && car(room, A).reload === 0, '6 秒後沒裝滿');
    });

    group('Q 煙霧彈');
    await test('一次一顆、落在準心的距離（最遠 250）；每顆至少隔 0.3 秒；共 6 顆，射完才冷卻 20 秒，冷卻好一次補滿', () => {
      set(); A.in.aim = -Math.PI / 2; A.in.d = 120; tap(room, A, Q, 2); let c = ev(A, 'cs', (e) => e[2] === 1); assert(c.length === 1 && c[0][3] === 5, '第一顆 ' + J(c)); near(c[0][6], OX, 1, '落點 x'); near(c[0][7], OY - 120, 1, '落點 y');
      assert(A.snap.me.car[9] === 5 && A.snap.me.cds[0] === 0, '剩 5 顆、還沒冷卻');
      A.in.d = 900; tap(room, A, Q, 2); run(room, 1); c = ev(A, 'cs', (e) => e[2] === 1); assert(c.length === 1, '0.3 秒內不該射第二顆'); run(room, sec(0.3)); c = ev(A, 'cs', (e) => e[2] === 1); assert(c.length === 2, '按過的那一下時間到沒有補射'); near(c[1][7], OY - 250, 1, '最遠 250');
      run(room, sec(1)); assert(room.smokes.length === 2 && room.smokes[0].r === 55, '煙幕 ' + J(room.smokes)); assert(ev(A, 'Asm').length === 2, '落地的事件');
      for (let i = 0; i < 4; i++) { run(room, sec(0.35)); tap(room, A, Q, 2); } assert(car(room, A).smk === 0 && ev(A, 'cs', (e) => e[2] === 1).length === 6, '沒有射完 6 顆'); near(A.snap.me.cds[0], 20, 0.3, '冷卻');
      tap(room, A, Q, 2); assert(ev(A, 'cs', (e) => e[2] === 1).length === 6, '冷卻中還射得出去');
      run(room, sec(6.6)); assert(room.smokes.length === 0, '6 秒後煙還在 ' + room.smokes.length); run(room, sec(14)); assert(car(room, A).smk === 6, '冷卻完沒有補滿 ' + car(room, A).smk);
    });
    await test('敵人看不到煙裡面；獵犬自己看得穿；煙裡開火的砲口火光看得到', () => {
      set([[OX + 300, OY]]); A.in.aim = 0; A.in.d = 40; tap(room, A, Q, 2); run(room, sec(0.6));      // 煙落在自己腳邊前面一點
      const seen = (p, q) => p.snap.p.some((r) => r[0] === q.id);
      assert(!seen(X, A), '敵人看得到煙裡的車'); assert(seen(A, X), '獵犬看不到煙外面的人'); assert(A.sm && A.sm[0][4] === 1 && X.sm && !X.sm[0][4], '快照的自己人標記 ' + J(A.sm) + J(X.sm));
      X.evs.length = 0; A.in.bits = IN.FIRE; run(room, 4); A.in.bits = 0; run(room, 2); assert(ev(X, 'shot', (e) => e[1] === A.id).length >= 1, '煙裡開火，敵人沒收到那一槍');
    });
    await test('煙裡的人鎖不到；鎖著的人躲進煙裡，鎖定掉了，飛行中的飛彈也不再追', () => {
      set([[OX + 220, OY]]); as(room, Y, 'hound'); place(room, Y, OX + 220, OY + 130, 0, 0); arm();      // Y 是另一輛獵犬，替 X 放煙
      A.in.d = 220; run(room, sec(0.5)); assert(car(room, A).lock && car(room, A).lock.got, '先鎖定');
      Y.in.aim = -Math.PI / 2; Y.in.d = 130; tap(room, Y, Q, 2); run(room, sec(0.7)); assert(!car(room, A).lock, '他躲進煙裡，鎖定還在'); run(room, sec(0.6)); assert(!car(room, A).lock, '煙裡的人又被鎖到了');
      as(room, Y, 't_tank64');
    });

    group('C 標定');
    await test('標定準心指著的敵人 8 秒、冷卻 14 秒；沒指著人不進冷卻；被標定的人自己看得到', () => {
      set([[OX + 300, OY]]); A.in.aim = Math.PI / 2; A.in.d = 200; tap(room, A, C, 2); assert(ev(A, 'cs', (e) => e[2] === 0).length === 1 && A.snap.me.cds[2] === 0, '沒指著人卻進冷卻了');
      A.in.aim = 0; A.in.d = 300; tap(room, A, C, 2); const t = S(room, X).tag; assert(t && t.o === A.id && t.left > 7.5, '沒有標定 ' + J(t)); near(A.snap.me.cds[2], 14, 0.3, '冷卻');
      assert(X.snap.me.tg > 7 && A.snap.hdt && A.snap.hdt[0][0] === X.id && !(Y.snap.hdt), '快照：自己、被標定的人看得到，別人看不到');
      run(room, sec(8.2)); assert(!S(room, X).tag, '8 秒後還在');
    });
    await test('戴著半邊面具的敵人（歌劇院）：標定照樣有效，但標定他的人看不到那個框——清單和事件在送出前拿掉；被標定的人自己照樣看得到', () => {
      set([[OX + 300, OY]]); X.lar = 30; A.in.aim = 0; A.in.d = 300; tap(room, A, C, 2); const t = S(room, X).tag; assert(t && t.o === A.id, '沒有標定 ' + J(t));
      const veil = (p) => { const m = JSON.parse(J(p.snap)); m.e = [['Atg', X.id, A.id, 8], ['Abo', X.id, 1], ['Aoh', A.id]]; room.lamp = {}; try { room.larVeil(p, m); } finally { room.lamp = null; } return m; };      // 這個測試場不是歌劇院：直接叫送出前的那一步
      const a = veil(A), x = veil(X); assert(A.snap.hdt && !a.hdt && a.e.length === 1 && a.e[0][0] === 'Aoh', '標定他的人不該看得到 ' + J([a.hdt, a.e])); assert(x.me.tg > 7 && x.e.some((e) => e[0] === 'Atg'), '他自己應該看得到');
      X.lar = 0; X.tgt = null; run(room, 1);
    });
    await test('被標定的人：隔著煙也看得到、畫面外也鎖得到，鎖定只要一半的時間', () => {
      set([[OX + 100, OY - 350]]); as(room, Y, 'hound'); place(room, Y, OX + 240, OY - 350, Math.PI, 0); arm(); A.in.aim = Math.atan2(-350, 100); A.in.d = 364;      // V0.64.4：拿著砲、飛彈時視野更大，站到更遠的上面
      assert(!require('../server/sight.js').onScreen(room, A, X.x, X.y), '這個位置應該在畫面外');
      run(room, sec(0.8)); assert(!car(room, A).lock, '畫面外不該鎖得到'); hd(room, X, { tag: A.id, t: 8 }); run(room, sec(0.12)); assert(car(room, A).lock && !car(room, A).lock.got, '標定之後應該開始鎖'); run(room, sec(0.12)); assert(car(room, A).lock.got, '標定的人 0.175 秒就該鎖定');
      A.in.d = 100; Y.in.aim = Math.PI; Y.in.d = 140; tap(room, Y, Q, 2); run(room, sec(0.8)); assert(room.smokes.length === 1 && car(room, A).lock && car(room, A).lock.got, '被標定的人躲進煙裡（準心也沒放在他身上），鎖定不該掉'); assert(A.snap.p.some((r) => r[0] === X.id), '隔著煙看不到被標定的人');
      as(room, Y, 't_tank64');
    });

    group('E：沒有隊友的模式是自動維修');
    await test('停車 3 秒回復 20 生命，冷卻 20 秒；這段時間車動不了，砲塔照樣能打', () => {
      set([[OX + 150, OY]]); A.hp = 20; tap(room, A, E, 2); assert(car(room, A).fix > 2.5 && A.snap.me.car[15] === 1, '沒有開始維修'); assert(room.actOf(A, room.time) === ACT.REPAIR, '動作代號');
      A.in.bits = UP; run(room, sec(1.5)); near(A.hp, 30, 2, '一半的時候'); assert(Math.hypot(A.x - OX, A.y - OY) < 0.5, '維修中車動了'); A.in.bits = IN.FIRE; run(room, sec(1.6)); A.in.bits = 0;
      assert(A.hp === 40, '回了 ' + (A.hp - 20)); assert(X.hp < X.maxHp, '維修中砲塔打不出去'); assert(!car(room, A).fix, '沒有結束'); near(A.snap.me.cds[1], 17, 0.5, '冷卻');
      set(); tap(room, A, E, 2); assert(!car(room, A).fix && A.snap.me.cds[1] === 0, '滿血不該進冷卻');
    });
    await test('維修中受傷就中斷：已經回的留著，冷卻照算', () => {
      set(); A.hp = 20; tap(room, A, E, 2); run(room, sec(1.4)); const h = A.hp; assert(h > 26 && h < 32, '中途 ' + h); hit(room, A, X, 4, 0); run(room, 2); assert(!car(room, A).fix, '沒有中斷'); run(room, sec(2)); assert(A.hp === h - 4, '中斷之後還在回 ' + A.hp);
      assert(A.snap.me.cds[1] > 15, '冷卻'); assert(ev(A, 'cs', (e) => e[2] === 4).length === 1, '中斷的事件');
    });
  }

  // ================================================================== 有隊友的房間（團隊擊倒賽）
  {
    const room = mkRoom({ mode: 'clash', team: 0 }), A = join(room, '獵犬', 'hound', 0), M1 = join(room, '隊友一', 't_tank64', 0), M2 = join(room, '隊友二', 't_tank64', 0), M3 = join(room, '隊友三', 't_tank64', 0), F = join(room, '敵人', 't_gun64', 1);
    const ALL = [A, M1, M2, M3, F];
    function set() {
      room.bullets.length = 0; room.missiles.length = 0; room.cans.length = 0; room.smokes.length = 0; room.fxVer++;
      [M1, M2, M3].forEach((p, i) => { as(room, p, 't_tank64'); place(room, p, OX - 120, OY - 60 + i * 60, 0); });
      as(room, F, 't_gun64'); place(room, F, OX - 220, OY + 160, 0);
      place(room, A, OX, OY, 0, 0); A.in.d = 100; run(room, 1);
      for (const p of ALL) { p.evs.length = 0; p.escL = 0; }
    }
    const open = () => { tap(room, A, E, 2); run(room, sec(0.55)); };
    // 讓隊友從車尾走進去
    const walkIn = (p, pre) => { place(room, p, OX - 26 - 30, OY, 0); if (pre) pre(); p.in.bits = RIGHT; run(room, sec(1)); p.in.bits = 0; run(room, 1); };
    run(room, 2);

    group('E 開啟後門');
    await test('按一下開門、再按一下關門，開關各 0.5 秒、沒有冷卻；門開著最高速度 60', () => {
      set(); assert(room.hasMates(), '這個房間應該有隊友'); tap(room, A, E, 2); assert(car(room, A).door === 1, '應該正在開'); run(room, sec(0.3)); const o = car(room, A).open; assert(o > 0.5 && o < 0.9, '開了 ' + o); run(room, sec(0.25)); assert(car(room, A).door === 2, '0.5 秒後沒開好');
      assert(A.snap.me.cds[1] === 0 && A.snap.me.car[13] === 2 && A.snap.me.car[15] === 0, '快照'); assert(A.snap.hdc.find((r) => r[0] === A.id)[3] === 1, 'hdc 的門');
      hd(room, A, { v: 120 }); A.in.bits = UP; run(room, sec(1.5)); near(car(room, A).speed, 60, 2, '門開著的最高速度'); A.in.bits = 0; run(room, sec(2));
      tap(room, A, E, 2); assert(car(room, A).door === 3, '應該正在關'); run(room, sec(0.55)); assert(car(room, A).door === 0, '沒關好');
      A.in.bits = UP; run(room, sec(3.2)); near(car(room, A).speed, 120, 3, '關門之後恢復'); A.in.bits = 0;
    });
    await test('門開著：隊友從車尾走進來就上車，最多 2 人；敵人、站在門口不動的人不會上車', () => {
      set(); open(); place(room, M1, OX - 26 - 6, OY, 0); run(room, sec(0.5)); assert(!S(room, M1).cab, '站著不動就上車了');
      walkIn(M1); assert(S(room, M1).cab === A.id, '沒上車 ' + M1.x.toFixed(0) + ',' + M1.y.toFixed(0)); assert(room.actOf(M1, room.time) === ACT.ABOARD, '動作代號'); assert(ev(M1, 'Ain').length === 1 && M1.snap.me.cab[0] === A.id, '事件、快照');
      walkIn(M2); assert(S(room, M2).cab === A.id && car(room, A).riders.length === 2, '第二個'); walkIn(M3); assert(!S(room, M3).cab, '第三個不該上得去');
      place(room, F, OX - 26 - 30, OY, 0); F.in.bits = RIGHT; run(room, sec(1)); F.in.bits = 0; assert(!S(room, F).cab, '敵人上車了');
      assert(A.snap.hdc.find((r) => r[0] === A.id)[6] === 2 && J(A.snap.me.car[16].slice().sort()) === J([M1.id, M2.id].sort()), '快照的乘客');
    });
    await test('門關著不能上車；乘客跟著車走', () => {
      set(); walkIn(M1); assert(!S(room, M1).cab, '門關著卻上車了'); assert(Math.hypot(M1.x - A.x, M1.y - A.y) >= 17, '人擠進車裡了');
      open(); walkIn(M1); tap(room, A, E, 2); run(room, sec(0.55)); A.in.bits = UP; run(room, sec(2)); A.in.bits = 0; near(M1.x, A.x, 0.1, '乘客的位置'); assert(A.x > OX + 60, '車沒有開走');
    });
    await test('門關著：乘客不會受傷、不能攻擊；門開著：從車尾打進來的攻擊會打到乘客，正面和側面的不會', () => {
      set(); open(); walkIn(M1); tap(room, A, E, 2); run(room, sec(0.55)); A.maxHp = A.hp = 500;
      room.damage(M1, F, 50, { kind: 'bullet', w: WI.pistol, dir: 0, kb: 0, stun: 0, x: M1.x, y: M1.y }); room.applyBleed(M1, F, { bleedDps: 20, bleedTime: 2, bleedTick: 0.5 }, room.time); hit(room, A, F, 20, 0); run(room, sec(1));
      assert(M1.hp === M1.maxHp, '門關著，乘客受傷了 ' + M1.hp); M1.bleeds = null;
      const f0 = F.hp; M1.in.aim = Math.PI; M1.in.bits = IN.FIRE; run(room, sec(0.6)); M1.in.bits = 0; assert(F.hp === f0 && !M1.swing, '乘客在攻擊');
      open(); assert(car(room, A).door === 2, '門沒開'); hit(room, A, F, 20, Math.PI); hit(room, A, F, 20, Math.PI / 2); assert(M1.hp === M1.maxHp, '正面、側面打到乘客了');
      const a0 = A.hp; hit(room, A, F, 20, 0); assert(A.hp === a0 - 20 && M1.hp === M1.maxHp - 20, '車尾：車 ' + (a0 - A.hp) + '、乘客 ' + (M1.maxHp - M1.hp));
      hit(room, A, F, 20, 40 * Math.PI / 180); assert(M1.hp === M1.maxHp - 40, '偏 40° 也算車尾'); hit(room, A, F, 20, 60 * Math.PI / 180); assert(M1.hp === M1.maxHp - 40, '偏 60° 不算');
    });
    await test('往外走就下車：20 點護甲、移速 +20%，持續 3 秒；同一個人 12 秒內只有一次', () => {
      set(); open(); walkIn(M1); run(room, sec(0.3)); M1.in.bits = LEFT; run(room, 3); assert(!S(room, M1).cab, '沒下車'); assert(M1.x < A.x - 26, '沒有放在車尾外面 ' + (M1.x - A.x));
      const e = ev(M1, 'Aot'); assert(e.length === 1 && e[0][5] === 0 && e[0][6] === 1, '事件 ' + J(e)); assert(M1.armor === 20, '護甲 ' + M1.armor); const s = S(room, M1).esc; assert(s && s.left > 2.7 && s.add === 0.2, '效果 ' + J(s));
      const x0 = M1.x; run(room, sec(1)); near((x0 - M1.x), 80 * 1.2, 3, '一秒走多遠'); assert(M1.snap.me.esc && M1.snap.me.esc[0] > 1.5 && Math.abs(M1.snap.me.cm - 1.2) < 0.01, '快照'); M1.in.bits = 0;
      run(room, sec(2.2)); assert(M1.armor === 0 && !S(room, M1).esc, '3 秒後還在 ' + M1.armor);
      walkIn(M1, () => hd(room, M1, { escl: 8 })); assert(S(room, M1).cab === A.id, '再上車'); M1.in.bits = LEFT; run(room, 3); M1.in.bits = 0; assert(!S(room, M1).cab && M1.armor === 0 && !S(room, M1).esc, '12 秒內又拿到一次'); assert(ev(M1, 'Aot').pop()[6] === 0, '事件的最後一欄');
      hd(room, M1, { escl: 0 }); walkIn(M1); M1.in.bits = LEFT; run(room, 3); M1.in.bits = 0; assert(M1.armor === 20, '時間過了應該再拿得到');
      M1.armor = 5; run(room, sec(3.1)); assert(M1.armor === 0, '被打掉的護甲不該倒扣：' + M1.armor);
    });
    await test('乘客按 F：門開著直接下車；門關著先開門，門一開好就下車', () => {
      set(); open(); walkIn(M1); run(room, sec(0.2)); room.onUse(M1); run(room, 1); assert(!S(room, M1).cab && ev(M1, 'Aot')[0][5] === 1 && M1.armor === 20, '門開著按 F');
      set(); open(); walkIn(M1); tap(room, A, E, 2); run(room, sec(0.55)); assert(car(room, A).door === 0, '門先關好'); room.onUse(M1); run(room, 2); assert(car(room, A).door === 1 && S(room, M1).cab === A.id, '應該先開門');
      run(room, sec(0.55)); assert(car(room, A).door === 2 && !S(room, M1).cab, '門開好了沒下車');
      assert(room.radio && room.radio.said > 0, '獵犬沒有說話');
    });
    await test('車被打爆：乘客彈出來，各受 30 傷害，沒有下車的護甲', () => {
      set(); open(); walkIn(M1); walkIn(M2); tap(room, A, E, 2); run(room, sec(0.55)); assert(car(room, A).riders.length === 2, '兩個人都要在車上');
      hit(room, A, F, 999, 0); run(room, 1); assert(!A.alive, '車沒爆'); assert(!S(room, M1).cab && !S(room, M2).cab, '還在車上'); assert(M1.hp === M1.maxHp - 30 && M2.hp === M2.maxHp - 30, '彈出的傷害 ' + (M1.maxHp - M1.hp) + ' / ' + (M2.maxHp - M2.hp));
      assert(M1.armor === 0 && ev(M1, 'Aot')[0][5] === 2, '事件'); assert(ev(A, 'Awk').length === 1 && ev(A, 'Awk')[0][5] === 2 && ev(A, 'Asy').length === 1, '車毀的事件'); assert(Math.hypot(M1.x - M2.x, M1.y - M2.y) > 6, '兩個人疊在一起');
      assert(!OPEN.circleBlocked(M1.x, M1.y, 5) && !OPEN.circleBlocked(M2.x, M2.y, 5), '彈到牆裡了');
    });
    await test('太大的上不了車：歌利亞、第 3 級以上的溫迪戈；第 2 級的溫迪戈可以', () => {
      set(); open(); as(room, M1, 'goliath'); walkIn(M1); assert(!S(room, M1).cab, '歌利亞上車了');
      as(room, M2, 'wendigo'); const T3 = CH.get('wendigo').hunger.tiers[2].at;
      walkIn(M2, () => room.debug(M2, { cmd: 'hunger', n: T3 - 1 })); assert(M2.hl === 2, '等級 ' + M2.hl); assert(S(room, M2).cab === A.id, '第 2 級的溫迪戈應該上得去'); M2.in.bits = LEFT; run(room, 3); M2.in.bits = 0;
      walkIn(M2, () => room.debug(M2, { cmd: 'hunger', n: T3 })); assert(M2.hl === 3, '等級 ' + M2.hl); assert(!S(room, M2).cab, '第 3 級的溫迪戈上車了');
      as(room, M3, 'hound'); walkIn(M3); assert(!S(room, M3).cab, '另一輛車上車了'); as(room, M3, 't_tank64');
    });
    await test('斷線：乘客斷線就下車、位子空出來；開車的人斷線，乘客直接下車、不受傷', () => {
      set(); open(); walkIn(M1); walkIn(M2); assert(car(room, A).riders.length === 2, '先上兩個');
      room.detachPlayer(M1.sid); run(room, 2); assert(car(room, A).riders.length === 1 && !(M1.air && M1.air.cab), '乘客斷線還占著位子'); walkIn(M3); assert(S(room, M3).cab === A.id, '空出來的位子沒人能坐');
      const h2 = M2.hp, h3 = M3.hp; room.detachPlayer(A.sid); run(room, 2); assert(!S(room, M2).cab && !S(room, M3).cab, '開車的人斷線，乘客還在車上'); assert(M2.hp === h2 && M3.hp === h3, '受傷了');
      assert(ev(M2, 'Aot')[0][5] === 3, '事件'); assert(!OPEN.circleBlocked(M2.x, M2.y, 5) && Math.hypot(M2.x - M3.x, M2.y - M3.y) > 1, '位置');
    });
  }

  // ================================================================== 地圖、電腦對手、夢魘
  {
    const MAPS = require('../shared/maps.js'), Lv = require('../server/botlevels.js'), { Nav } = require('../server/bots.js');
    const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
    const kit = (c) => W.Loadout.normalize({ c, t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } }, { testChars: true });
    const addBot = (room, name, c, level, rnd, team) => { const p = room.addPlayer({ id: 'b-' + name + Math.random(), emit() {} }, name, { loadout: kit(c), team }); if (team !== undefined && room.sides) room.debug(p, { cmd: 'clash', team }); const b = Lv.make(room, p, level, rnd); return { p, b }; };
    const play = (room, bots, n, each) => { for (let i = 0; i < n; i++) { for (const o of bots) o.b.tick(); for (const p of room.players.values()) if (p.in && !p.gone) room.onInput(p, [++p.in.seq, p.in.bits, Math.round(p.in.aim * 1000) / 1000, Math.round(p.in.d)]); room.step(); const evs = room.events; room.broadcast(); if (each && each(i, evs)) return i; } return n; };

    group('地圖');
    await test('每一張地圖的每一個出生點：車出生之後都不在牆裡，也不在開不出去的小角落', () => {
      let moved = 0, n = 0;
      for (const id of MAPS.order) {
        const room = new Room('m', { testHooks: true, maxPlayers: 4, map: id, mode: 'ffa' }), p = room.addPlayer({ id: 'm' + id, emit() {} }, '車', { loadout: kit('hound') }), nav = Nav.of(room.map, 13);
        for (const s of room.map.spawns) {
          p.x = s.x; p.y = s.y; room.houndSpawn(p); n++; if (p.x !== s.x || p.y !== s.y) moved++;
          assert(!room.map.circleBlocked(p.x, p.y, 13), id + ' 的出生點 ' + s.x + ',' + s.y + ' 車卡在牆裡'); assert(nav.roomy(nav.nearest(p.x, p.y)), id + ' 的出生點 ' + s.x + ',' + s.y + ' 車開不出去'); assert(Math.hypot(p.x - s.x, p.y - s.y) < 170, id + ' 的出生點被挪太遠 ' + Math.round(Math.hypot(p.x - s.x, p.y - s.y)));
        }
      }
      return n + ' 個出生點，挪了 ' + moved + ' 個';
    });
    await test('電腦開車走路線：從地圖的一頭開到另一頭，中途不會卡住不動', () => {
      const out = [];
      for (const id of ['ruins', 'city', 'warehouse', 'base', 'underground']) {
        Math.random = seeded(7); const room = new Room('m', { testHooks: true, maxPlayers: 4, map: id, mode: 'ffa' }), map = room.map, o = addBot(room, '車', 'hound', 'hard', seeded(3)), p = o.p, nav = Nav.of(map, 13);
        let far = null, fd = 0; for (const s of map.spawns) { const q = nav.spotFor(s.x, s.y), d = Math.hypot(q.x - p.x, q.y - p.y); if (d > fd) { fd = d; far = q; } }
        const b = o.b; b.tick = function () { const now = room.time; this.carAng = null; const mb = this.follow(far.x, far.y, now); this.checkStuck(mb, now); this.send(now < this.unstickUntil ? this.steerDir(this.unstickDir) : mb, this.aim); };
        let still = 0, worst = 0, lx = p.x, ly = p.y; const t = play(room, [o], sec(60), (i) => { if (i % 30 === 29) { still = Math.hypot(p.x - lx, p.y - ly) < 4 ? still + 1 : 0; worst = Math.max(worst, still); lx = p.x; ly = p.y; } return Math.hypot(p.x - far.x, p.y - far.y) < 24; });
        assert(Math.hypot(p.x - far.x, p.y - far.y) < 24, id + '：60 秒開不到（還差 ' + Math.round(Math.hypot(p.x - far.x, p.y - far.y)) + ' px，停在 ' + Math.round(p.x) + ',' + Math.round(p.y) + '）'); assert(worst <= 3, id + '：中途停了 ' + worst + ' 秒');
        out.push(id + ' ' + Math.round(fd) + ' px／' + (t / 30).toFixed(0) + ' 秒');
      }
      Math.random = Math.random; return out.join('、');
    });

    group('電腦對手');
    await test('一般電腦的名單裡有獵犬；「困難」會開車打人：車頭對著對手、鎖定了才射飛彈、不會停在補給箱旁邊不走', () => {
      const Bots = require('../server/bots.js'); assert(Bots.ARCHETYPES.filter((a) => a.c === 'hound').length === 2, '名單');
      Math.random = seeded(11); const room = mkRoom(), rnd = seeded(5), A = addBot(room, '車', 'hound', 'hard', rnd), X = join(room, '靶', 't_tank64');
      room.debug(A.p, { cmd: 'tp', x: OX, y: OY, aim: 0 }); hd(room, A.p, { ch: 0, v: 0 }); room.debug(A.p, { cmd: 'noinvuln' }); place(room, X, OX + 260, OY - 200, 0); const p = A.p; let faced = 0, n = 0;
      const sock = { id: 'w', emit() {} }; let shots = 0, msl = 0;
      play(room, [A], sec(14), (i, evs) => { for (const e of evs) { if (e[0] === 'shot' && e[1] === p.id) shots++; if (e[0] === 'Aml') { msl++; assert(e[6] === X.id, '沒鎖定就射飛彈了'); } } if (X.hp < 300) X.hp = 900; if (i > 60) { n++; if (Math.abs(Math.atan2(Math.sin(Math.atan2(X.y - p.y, X.x - p.x) - p.ch), Math.cos(Math.atan2(X.y - p.y, X.x - p.x) - p.ch))) < 0.6) faced++; } });
      assert(X.hp < 900 || shots > 0 || A.b.stats.shots > 0, '沒有開火'); assert(faced / n > 0.7, '車頭對著對手的時間只有 ' + Math.round(faced / n * 100) + '%'); assert(Math.hypot(p.x - X.x, p.y - X.y) > 120, '開到對手臉上了 ' + Math.round(Math.hypot(p.x - X.x, p.y - X.y)));
      assert(shots + msl > 3, '只開了 ' + shots + ' 砲、' + msl + ' 發飛彈'); return '車頭對著他 ' + Math.round(faced / n * 100) + '% 的時間，自動砲 ' + shots + ' 發、飛彈 ' + msl + ' 發（都是鎖定之後射的）';
    });
    await test('carDrive：要去的方向在前面就踩油門、偏了就轉、在正後方就倒車；沒有要走就把車頭轉向準心', () => {
      const room = mkRoom(), A = join(room, '車', 'hound'); place(room, A, OX, OY, 0, 0);
      assert(room.carDrive(A, IN.RIGHT) === IN.UP, '正前方'); assert(room.carDrive(A, IN.LEFT) === IN.DOWN, '正後方'); assert(room.carDrive(A, IN.DOWN) === IN.RIGHT, '右邊（原地轉）');
      assert(room.carDrive(A, IN.RIGHT | IN.DOWN | IN.SPRINT | IN.FIRE) === (IN.RIGHT | IN.UP | IN.FIRE), '差 45°：邊轉邊慢慢走；衝刺拿掉、其他按鍵留著'); hd(room, A, { v: 100 }); assert(room.carDrive(A, IN.DOWN) === (IN.RIGHT | IN.DOWN), '差 90° 而且還很快：先煞車'); hd(room, A, { v: 0 });
      assert(room.carDrive(A, 0, undefined, 1.2) === IN.RIGHT && room.carDrive(A, 0, undefined, -1.2) === IN.LEFT && room.carDrive(A, 0, undefined, 0.02) === 0, '轉向準心'); assert(room.carDrive(A, IN.RIGHT, 0.3) === (IN.UP | IN.RIGHT), '確切的方向');
      const X = join(room, '人', 't_tank64'); assert(room.carDrive(X, IN.LEFT | IN.SPRINT) === (IN.LEFT | IN.SPRINT), '不是車的人不變');
    });

    group('夢魘');
    await test('夢魘開獵犬、夢魘打獵犬：打完一場沒有任何錯誤；獵犬有開火、有用飛彈', () => {
      let shots = 0, msl = 0, moved = 0;
      for (const [a, b, seed] of [['hound', 'vampire', 3], ['wendigo', 'hound', 4], ['hound', 'hound', 5], ['hound', 'conductor', 6]]) {
        Math.random = seeded(seed); const room = new Room('n', { testHooks: true, maxPlayers: 8, map: 'warehouse', mode: 'ffa', hooks: {} }), R = seeded(seed * 3 + 1), A = addBot(room, 'A', a, 'nightmare', R), B = addBot(room, 'B', b, 'nightmare', R), x0 = A.p.x, y0 = A.p.y;
        play(room, [A, B], sec(30), (i, evs) => { for (const e of evs) { if (e[0] === 'shot' && WEAPONS[e[2]].spool) shots++; if (e[0] === 'Aml') msl++; } return !A.p.alive || !B.p.alive; });
        for (const o of [A, B]) assert(!(o.b.stats.errors > 0), a + ' 對 ' + b + '：' + (o.b.lastError ? o.b.lastError.stack.split('\n').slice(0, 3).join(' | ') : '有錯誤'));
        moved += Math.hypot(A.p.x - x0, A.p.y - y0);
      }
      assert(shots > 5, '自動砲只開了 ' + shots + ' 砲'); assert(msl > 0, '沒有射過飛彈');
      return '自動砲 ' + shots + ' 發、飛彈 ' + msl + ' 發';
    });
    await test('夢魘隊友：聽到「請上車。」，血少的人走到車尾上車；車停下來開門，他自己下車。坐在車裡的人，對手的眼睛看不到', () => {
      Math.random = seeded(21); const room = mkRoom({ mode: 'clash', team: 0 }), R = seeded(9), A = join(room, '獵犬', 'hound', 0), M = addBot(room, '隊友', 'vampire', 'nightmare', R, 0), F = addBot(room, '敵人', 'lich', 'nightmare', R, 1);
      place(room, A, OX, OY, 0, 0); room.debug(M.p, { cmd: 'tp', x: OX - 90, y: OY + 30, aim: 0 }); room.debug(F.p, { cmd: 'tp', x: OX + 330, y: OY - 150, aim: 3 }); M.p.hp = Math.round(M.p.maxHp * 0.3); A.in.d = 100;
      play(room, [M], 4); tap(room, A, E, 2); const t = play(room, [M], sec(6), () => { M.p.hp = Math.min(M.p.hp, Math.round(M.p.maxHp * 0.3)); return !!(M.p.air && M.p.air.cab); });
      assert(M.p.air && M.p.air.cab === A.id, '隊友沒有上車（' + Math.round(M.p.x) + ',' + Math.round(M.p.y) + '，車在 ' + OX + ',' + OY + '）'); assert(!(M.b.stats.errors > 0), '大腦出錯');
      // 門還開著、車沒動：他剛上車，不會馬上又下去（要坐滿 1.2 秒）；關門開走
      tap(room, A, E, 2); play(room, [M, F], sec(0.6)); assert(car(room, A).door === 0 && M.p.air && M.p.air.cab === A.id, '關門之後人不見了');
      const seen = F.b.mind.look.tracks.get(M.p.id); play(room, [M, F], sec(1)); assert(!seen || !seen.seen || room.time - seen.t > 0.5, '對手的眼睛還看得到車裡的人');
      A.in.bits = UP; play(room, [M, F], sec(2)); A.in.bits = 0; play(room, [M, F], sec(1.6)); assert(M.p.air && M.p.air.cab === A.id, '門關著的時候自己下車了');
      tap(room, A, E, 2); play(room, [M, F], sec(2.5)); assert(!(M.p.air && M.p.air.cab), '門開了、車停著，他沒有下車'); assert(!(M.b.stats.errors > 0) && !(F.b.stats.errors > 0), '大腦出錯');
      return (t / 30).toFixed(1) + ' 秒上車';
    });
    await test('夢魘開獵犬（有隊友）：隊友血少、來得及，就開過去放下後門接他，載離敵人再放他下車', () => {
      Math.random = seeded(31); const room = mkRoom({ mode: 'clash', team: 0 }), R = seeded(13), H0 = addBot(room, '獵犬', 'hound', 'nightmare', R, 0), M = addBot(room, '隊友', 'vampire', 'nightmare', R, 0);
      room.debug(H0.p, { cmd: 'tp', x: OX, y: OY, aim: 0 }); hd(room, H0.p, { ch: Math.PI, v: 0 }); room.debug(M.p, { cmd: 'tp', x: OX - 150, y: OY + 10, aim: 0 }); room.debug(H0.p, { cmd: 'noinvuln' });
      let opened = false, rode = false; const t = play(room, [H0, M], sec(14), () => { M.p.hp = Math.min(M.p.hp, Math.round(M.p.maxHp * 0.3)); if (H0.p.car.door) opened = true; if (M.p.air && M.p.air.cab === H0.p.id) rode = true; return rode; });
      assert(!(H0.b.stats.errors > 0) && !(M.b.stats.errors > 0), '大腦出錯：' + (H0.b.lastError ? H0.b.lastError.stack.split('\n').slice(0, 3).join(' | ') : '')); assert(opened, '獵犬沒有開門'); assert(rode, '沒有接到人');
      M.p.hp = M.p.maxHp; play(room, [H0, M], sec(9), () => !(M.p.air && M.p.air.cab)); assert(!(M.p.air && M.p.air.cab), '一直沒有放他下車'); assert(H0.b.stats.pickups >= 1, '記錄');
      return (t / 30).toFixed(1) + ' 秒接到人';
    });
    await test('打法資料：獵犬有自己的一份，每個正式角色對它、它對每個正式角色都有寫；三招有形狀；定位有寫', () => {
      const Book = require('../server/playbook.js'), B0 = Book.BOOK.hound; assert(B0 && B0.style && B0.band && B0.use.smokeshot && B0.use.designate && B0.use.ramp && B0.hold, '缺');
      for (const c of CH.visible(false)) { if (/^t_/.test(c.id)) continue; assert(B0.vs[c.id], '獵犬對 ' + c.id); if (c.id !== 'hound') assert(Book.BOOK[c.id] && Book.BOOK[c.id].vs.hound, c.id + ' 對獵犬'); }
      for (const k of HD.skills) assert(Book.KINDS[k.kind], k.kind); const RV = require('../server/playbook-rivals.js').RIVALS; for (const id in RV) if (RV[id].vs) assert(RV[id].vs.hound, '測試用角色 ' + id);
    });
  }

  finish();
})();
