'use strict';
/*
 * PIXEL ARENA - 正式角色「福爾圖娜」（V0.33）的測試
 *
 * 和 test/v27-miko.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 「有沒有洩漏」是看伺服器真的送給每一位玩家的封包；角色圖直接載入 public/js/fortuna.js 檢查。
 *
 *   執行： npm run test:fortuna
 */
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const ST = require('../shared/status.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const Fate = require('../server/fortuna.js');
const { Room } = require('../server/room.js');
const { WEAPONS } = W;
const WI = W.weaponConfig.index;
const FT = CH.get('fortuna'), TH = WEAPONS[WI.goldthread], K = FT.ties, COV = FT.covenant;
const [GUI, UTT, AMD] = FT.skills;
const Q = IN.SKILL, E = IN.SKILL2, C = IN.SKILL3;
const GOLD = 1, SILVER = 2;

CH.define({ id: 't_tank33', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
CH.define({ id: 't_gun33', name: '測試槍', stats: { hp: 900 }, weapons: ['rifle'] });
const OPEN = require('../shared/map.js').create({ id: 't_open33', name: '空地', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });
require('../shared/maps.js').byId.t_open33 = OPEN;      // 電腦照地圖代號找地圖
const FORMAL = CH.list.filter((c) => !c.npc && !c.retired && !c.test && !/^t_/.test(c.id)).map((c) => c.id);
const ALL = CH.list.filter((c) => !c.npc && !c.retired && !/^t_/.test(c.id)).map((c) => c.id);

function mkRoom(opts) {
  const r = new Room('t', Object.assign({ testHooks: true, critMode: 'off', maxPlayers: 8, map: 'base', mode: 'ffa' }, opts || {}));
  r.map = OPEN; r.setupMap();
  return r;
}
function join(room, name, id) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (m.as) p.as = m.as; if (p.log) p.log(m); if (m.e) for (const e of m.e) p.evs.push(e); }, disconnect() {} };
  const p = room.addPlayer(sock, name, { loadout: null, rk: 'k' + name });
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 };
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
const as = (room, p, id) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: null }); };
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp; p.armor = 0;
}
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const fate = (room, p, d) => room.debug(p, Object.assign({ cmd: 'fate' }, d));
const S = (room, p) => room.debug(p, { cmd: 'state' });
const OX = 400, OY = 320;
const clearEv = (room) => { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; };
const aimAt = (a, q) => { a.in.aim = Math.atan2(q.y - a.y, q.x - a.x); a.in.d = Math.hypot(q.x - a.x, q.y - a.y); };

(async () => {
  console.log('PIXEL ARENA 正式角色「福爾圖娜」測試');

  // ---------------------------------------------------------------- 合作房（喪屍模式，喪屍停住）：A 福爾圖娜，B、D、G 隊友
  const co = mkRoom({ mode: 'zombie' });
  const A = join(co, '女神', 'fortuna'), B = join(co, '乙', 't_gun33'), D = join(co, '丙', 't_tank33'), G = join(co, '丁', 't_tank33');
  co.horde.frozen = true;
  const noWave = () => { co.horde.clear(); co.horde.nextAt = Infinity; co.horde.toSpawn = 0; co.horde.phase = 0; };
  function setCo(b, d, g) {
    noWave(); fate(co, A, { clear: 1 });
    place(co, A, OX, OY, 0); place(co, B, OX + (b === undefined ? 100 : b), OY, Math.PI); place(co, D, OX, OY + (d === undefined ? 100 : d), 0); place(co, G, OX, OY - (g === undefined ? 100 : g), 0);
    co.bullets.length = 0; run(co, 1); clearEv(co);
  }
  const zomb = (x, y, hp) => { const z = co.byId.get(co.debug(A, { cmd: 'zspawn', x, y }).id); z.maxHp = z.hp = hp || 500; z.invulnUntil = 0; return z; };

  // ---------------------------------------------------------------- 自由混戰：F 福爾圖娜，X、Y 敵人
  const fa = mkRoom();
  const F = join(fa, '命運', 'fortuna'), X = join(fa, '甲', 't_tank33'), Y = join(fa, '第三人', 't_tank33');
  function setFa(x, y) {
    fate(fa, F, { clear: 1 }); fa.zones.length = 0; fa.grenades.length = 0; fa.bullets.length = 0;
    place(fa, F, OX, OY, 0); place(fa, X, OX + (x === undefined ? 100 : x), OY, Math.PI); place(fa, Y, OX, OY + (y === undefined ? 200 : y), 0);
    run(fa, 1); clearEv(fa);
  }
  run(fa, 2); run(co, 2);

  group('設定檔');
  await test('數值照需求：生命 120、移速 +10%、絲線、連結、金線與銀線、獎勵、盟約、三個技能', async () => {
    assert(!FT.test && !FT.npc && CH.allowed('fortuna', false), '不是正式角色');
    assert(FT.stats.hp === 120 && Math.abs(FT.stats.speed - 88) < 1e-9, '生命或移速');
    assert(TH.damage === 8 && TH.cooldown === 1.1 && TH.range === 260 && TH.noAmmo, '絲線');
    assert(K.max === 2 && K.duration === 12 && K.reach === 300 && K.crit === 0.25 && K.heal === 2 && K.saveHp === 1 && K.saveInvuln === 0.5 && K.saveLock === 60 && K.move === 0.1 && K.haste === 0.15, '連結');
    const R = FT.foresee; assert(R.heal === 40 && R.armor === 30 && R.time === 8 && R.move === 0.25 && R.dealt === 0.15, '獎勵');
    assert(COV.duration === 15 && COV.cooldown === 20 && COV.cutAfter === 3 && COV.warn === 3 && COV.lock === 40, '盟約');
    assert(GUI.kind === 'guide' && GUI.cooldown === 16 && GUI.range === 280 && GUI.duration === 8 && GUI.bonus === 0.2, '指引');
    assert(UTT.kind === 'utter' && UTT.cooldown === 20 && UTT.range === 240 && UTT.duration === 2 && UTT.sealMax === 20 && UTT.bossDelay === 3 && AMD.kind === 'amend' && AMD.cooldown === 90, '道破、修正');
  });
  await test('狀態分類表：命運目標算負面狀態，線、獎勵算暫時增益；欄位都真的存在', async () => {
    for (const k of ['dst']) assert(ST.BAD.some((d) => d.key === k), k);
    for (const k of ['tied', 'blm', 'bld']) assert(ST.BUFF.some((d) => d.key === k), k);
    for (const d of ST.BAD.concat(ST.BUFF)) assert(d.key in A, '沒有欄位 ' + d.key);
  });

  group('絲線與好運');
  await test('打中敵人必定暴擊（8 × 1.5 = 12），間隔 1.1 秒；頭盔減少、無頭騎士不暴擊', async () => {
    setFa(120); X.eq = { ...X.eq, critTaken: 1 }; F.in.bits = IN.FIRE; const at = []; run(fa, sec(2.6), () => { for (const e of F.evs.splice(0)) if (e[0] === 'hit') { at.push(fa.time); assert(e[3] === 12 && e[10] === 1, '傷害 ' + JSON.stringify(e)); } X.kvx = 0; }); F.in.bits = 0;
    assert(at.length === 3, '打中 ' + at.length); near(at[1] - at[0], 1.1, 0.05, '間隔');
    setFa(120); X.eq = { ...X.eq, critTaken: 0.5 }; tap(fa, F, IN.FIRE); run(fa, 12); assert(ev(F, 'hit')[0][3] === 10, '頭盔 ' + ev(F, 'hit')[0][3]);
    as(fa, X, 'dullahan'); setFa(120); X.eq = { ...X.eq, critTaken: 1 }; tap(fa, F, IN.FIRE); run(fa, 12); assert(ev(F, 'hit')[0][3] === 8 && ev(F, 'hit')[0][10] === 0, '無頭'); as(fa, X, 't_tank33');
  });
  await test('射程 260，牆擋得住；近戰競技也帶得了', async () => {
    setFa(280); tap(fa, F, IN.FIRE); run(fa, 24); assert(!ev(F, 'hit').length, '打太遠'); setFa(255); tap(fa, F, IN.FIRE); run(fa, 24); assert(ev(F, 'hit').length === 1, '打不到');
    const r = mkRoom(); r.map = require('../shared/maps.js').get('base'); r.setupMap(); const a = join(r, 'a', 'fortuna'), b = join(r, 'b', 't_tank33'); run(r, 1);
    let found = false; const m = r.map;
    for (let ty = 2; ty < m.H - 2 && !found; ty++) for (let tx = 2; tx < m.W - 6 && !found; tx++) {
      const x = tx * 16 + 8, y = ty * 16 + 8; if (m.circleBlocked(x, y, 7) || m.circleBlocked(x + 64, y, 7) || m.lineOfSight(x, y, x + 64, y)) continue;
      found = true; place(r, a, x, y, 0); place(r, b, x + 64, y, 0); clearEv(r); tap(r, a, IN.FIRE); run(r, 12); assert(!ev(a, 'hit').length, '穿牆');
    }
    assert(found, '找不到牆'); const ml = mkRoom({ mode: 'melee' }), p = join(ml, 'm', 'fortuna'); run(ml, 1); assert(p.w === WI.goldthread, '近戰競技沒有絲線');
  });

  group('連結');
  await test('碰到隊友不傷人、改成連結 12 秒；線用掉預見的那一條；每秒回復 2；其他人看得到線', async () => {
    setCo(); fate(co, A, { line: GOLD }); B.hp = 500; tap(co, A, IN.FIRE); run(co, 8);
    assert(!ev(A, 'hit').length && ev(D, 'tie').length === 1 && ev(A, 'tie')[0][3] === GOLD, '沒有連上 ' + JSON.stringify(ev(A, 'tie')));
    assert(D.snap.ft && D.snap.ft[0][0] === A.id && D.snap.ft[0][1] === B.id && D.snap.ft[0][2] === GOLD, '別人看不到線'); const h0 = B.hp; run(co, sec(5)); near(B.hp - h0, 10, 1, '回復');
    run(co, sec(7.2)); assert(!co.ties.length && ev(A, 'tix')[0][3] === 0, '12 秒沒有斷');
  });
  await test('最多兩名：第三條換掉最快到期的；再射一次重新計時；超過 300 px 就斷；倒下就斷', async () => {
    setCo(); fate(co, A, { tie: B.id, line: SILVER }); run(co, 5); fate(co, A, { tie: D.id }); run(co, 5); fate(co, A, { tie: G.id }); run(co, 1);
    assert(co.ties.length === 2 && !co.ties.some((t) => t.q === B.id) && ev(A, 'tix')[0][3] === 3, '沒有換掉最舊的');
    run(co, sec(4)); aimAt(A, D); tap(co, A, IN.FIRE); run(co, 6); const t = co.ties.find((x) => x.q === D.id); assert(t.until - co.time > 11.5 && co.ties.length === 2, '沒有重新計時'); assert(ev(A, 'tie').pop()[5] === 1, '事件');
    D.y = OY + 301; D.hFrom = co.tick; run(co, 1); assert(!co.ties.some((x) => x.q === D.id) && ev(A, 'tix').pop()[3] === 1, '太遠沒有斷'); co.kill(G, null, { w: 0, dir: 0 }); run(co, 1); assert(!co.ties.length, '倒下沒有斷');
  });
  await test('暴擊率 +25%（原本不暴擊的武器也算）；隊友沒被連結就沒有', async () => {
    setCo(); co.critMode = 'on'; const rnd = Math.random; let crit = 0; Math.random = () => 0.2; const z = zomb(OX + 200, OY, 5000);
    const hit = () => { clearEv(co); co.damage(z, B, 10, { kind: 'bullet', w: WI.nightfeast, dir: 0, x: 0, y: 0 }); co.broadcast(); return ev(B, 'hit')[0][10]; };
    assert(hit() === 0, '沒連結就暴擊'); fate(co, A, { tie: B.id }); run(co, 1); crit = hit(); Math.random = rnd; co.critMode = 'off'; assert(crit === 1, '沒有加暴擊率');
  });
  await test('銀線：移速 +10%、冷卻快 15%；金線沒有', async () => {
    setCo(); as(co, B, 'vampire'); B.ccd[B.chr.allSkills.findIndex((k) => k && k.kind === 'empower')] = co.time + 10; const i = B.chr.allSkills.findIndex((k) => k && k.kind === 'empower');
    fate(co, A, { line: SILVER, tie: B.id }); run(co, 1); near(B.snap.me.cm, 1.1, 0.001, '移速'); const c0 = B.ccd[i] - co.time; run(co, sec(4)); near(c0 - (B.ccd[i] - co.time), 4.6, 0.05, '冷卻');
    fate(co, A, { clear: 1 }); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); assert(!B.snap.me.cm && B.tied.haste === 0, '金線也加速'); as(co, B, 't_gun33');
  });

  group('金線救命');
  const lethal = (r, v, a, o) => r.damage(v, a, 9999, Object.assign({ kind: 'melee', w: 0, dir: 0, x: v.x, y: v.y, nocrit: true }, o || {}));
  await test('致命傷留下 1 生命、無敵 0.5 秒；同一個人 60 秒一次（死了也不重算）', async () => {
    setCo(); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); const z = zomb(OX + 200, OY); lethal(co, B, z); assert(B.alive && B.hp === 1, '沒有救下來'); assert(lethal(co, B, z) === 3, '沒有無敵');
    run(co, 1); assert(ev(A, 'fsv').length === 1 && B.snap.me.fg === 60, '事件或冷卻 ' + B.snap.me.fg); run(co, sec(0.6)); lethal(co, B, z); assert(!B.alive, '一直救'); run(co, 1);
    place(co, B, OX + 100, OY, 0); assert(B.goldAt > co.time + 50, '重生就重算了'); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); lethal(co, B, zomb(OX + 200, OY)); assert(!B.alive, '60 秒內又救');
  });
  await test('排在狼之時刻、品牌經理自己的保命被動前面（那幾次留著）；不墜王座先觸發、鎖血中不會用掉', async () => {
    as(co, B, 'wolf'); setCo(); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); lethal(co, B, zomb(OX + 200, OY)); assert(B.hp === 1 && B.ry === 0, '用掉熱身完畢');
    run(co, sec(0.6)); lethal(co, B, zomb(OX + 200, OY)); assert(B.alive && B.ry === 1, '第二次沒有輪到熱身完畢');
    as(co, B, 'brandmgr'); setCo(); co.debug(B, { cmd: 'domain', n: 3, full: true }); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); lethal(co, B, zomb(OX + 200, OY)); assert(B.hp === 1 && !B.lsN, '用掉保存神域的宣告');
    run(co, sec(0.6)); lethal(co, B, zomb(OX + 200, OY)); assert(B.alive && B.lsN === 1, '沒有輪到'); const g = B.goldAt = 0; run(co, 2); B.wuUntil = 0; lethal(co, B, zomb(OX + 200, OY)); assert(B.alive && B.goldAt === g, '鎖血中用掉金線');
    as(co, B, 'sovereign'); setCo(); fate(co, A, { line: GOLD, tie: B.id }); run(co, 1); lethal(co, B, zomb(OX + 200, OY)); assert(B.alive && B.ud && B.goldAt === 0, '不墜王座'); as(co, B, 't_gun33');
  });
  await test('斬首、咬死（抓取的傷害）、處決都擋得下來；魔彈射手的第七發擋不住', async () => {
    setFa(26); as(fa, Y, 'fortuna'); place(fa, Y, OX + 26, OY + 90, 0); const tie = () => { fate(fa, Y, { clear: 1 }); fa.addTie(Y, X, GOLD, 12, fa.time, { pact: true, cut: 1e9 }); Y.cov = { id: X.id, sid: X.sid, side: 0 }; X.cov = { id: Y.id, sid: Y.sid, side: 1 }; fa.fateTick(fa.time); X.hp = 30; };
    as(fa, F, 'dullahan'); place(fa, F, OX, OY, 0); X.armor = 0; tie(); aimAt(F, X); tap(fa, F, E); let min = 99, n = 0; run(fa, sec(1.4), () => { if (X.alive) min = Math.min(min, X.hp); n = ev(X, 'fsv').length; }); assert(n === 1, '斬首 ' + n + JSON.stringify([X.hp, X.alive, ev(X, 'hit'), fa.ties, fa.time]));
    as(fa, F, 'sovereign'); place(fa, F, OX, OY, 0); if (!X.alive) place(fa, X, OX + 60, OY, 0); X.wuUntil = 0; tie(); assert(fa.slay(X, F, { w: 0, dir: 0 }) === false && X.alive && X.hp === 1, '處決');
    as(fa, X, 'marksman'); place(fa, X, OX + 60, OY, 0); tie(); fa.recoilHit(X, 0); assert(!X.alive, '第七發被擋下'); as(fa, F, 'fortuna'); as(fa, X, 't_tank33'); as(fa, Y, 't_tank33');
  });

  group('指引、道破、修正');
  await test('指引：8 秒，本人和被連結的人傷害 +20%，別人沒有；大家看得到標記', async () => {
    setCo(); const z = zomb(OX + 200, OY + 20, 5000); fate(co, A, { tie: B.id }); aimAt(A, z); tap(co, A, Q); assert(D.snap.fd && D.snap.fd[0][0] === z.id && ev(D, 'fmk').length === 1, '標記');
    const d = (p) => { co.damage(z, p, 100, { kind: 'melee', w: 0, dir: 0, x: 0, y: 0, nocrit: true }); return co.lastDealt; }; assert(d(A) === 120 && d(B) === 120 && d(D) === 100, '傷害 ' + [d(A), d(B), d(D)]);
    run(co, sec(8.1)); assert(!co.byId.get(z.id).dst && d(A) === 100, '沒有結束'); near(A.ccd[0] - co.time, 16 - 8.2, 0.2, '冷卻');
  });
  await test('範圍 280、牆擋得住、沒指到人不進冷卻', async () => {
    setCo(); aimAt(A, B); tap(co, A, Q); assert(ev(A, 'cs', (e) => e[2] === 6).length === 1 && !(A.ccd[0] > co.time), '指到隊友或進冷卻'); const z = zomb(OX + 300, OY + 5); aimAt(A, z); tap(co, A, Q); assert(!z.dst, '太遠也指得到'); z.x = OX + 270; tap(co, A, Q); assert(z.dst, '範圍內指不到');
  });
  await test('擊殺命運目標：本人和被連結的人都得到預見的獎勵（四種），沒連結的沒有；記一次助攻', async () => {
    for (const boon of [1, 2, 3, 4]) {
      setCo(); fate(co, A, { tie: B.id, boon }); A.hp = 50; B.hp = 500; const z = zomb(OX + 60, OY + 60, 10); z.dst = { by: A.id, bysid: A.sid, until: co.time + 8 }; run(co, 1); z.hp = 1; lethal(co, z, B); run(co, 1);
      const e = ev(B, 'fbn')[0]; assert(e && e[3] === boon && e[6].length === 2, '獎勵 ' + JSON.stringify(e)); assert(ev(A, 'ast').length === 1 && !ev(B, 'ast').length && A.asn === 1 && A.as && A.as[0][1] === 1, '助攻');
      if (boon === 1) assert(A.hp >= 90 && B.hp >= 540 && D.hp === D.maxHp, '回復'); if (boon === 2) assert(A.armor === 30 && B.armor === 30 && D.armor === 0, '護甲');
      if (boon === 3) { near(co.fateMove(B) / (1 + B.tied.move), 1.25, 1e-6, '移速'); assert(co.fateMove(D) === 1, '丙也有'); run(co, sec(8.1)); assert(!(co.time < B.blm), '沒有結束'); }
      if (boon === 4) { const y = zomb(OX + 60, OY + 60, 5000); co.damage(y, B, 100, { kind: 'melee', w: 0, dir: 0, x: 0, y: 0, nocrit: true }); assert(co.lastDealt === 115, '傷害 ' + co.lastDealt); }
    }
    setCo(); fate(co, A, { tie: B.id }); const z = zomb(OX + 60, OY + 60, 10); z.dst = { by: A.id, bysid: A.sid, until: co.time + 8 }; run(co, 1); lethal(co, z, D); run(co, 1); assert(!ev(A, 'fbn').length && !ev(A, 'ast').length, '沒連結的人殺的也算');
  });
  await test('道破：封住預見的那一格（最多 20 秒）、混亂 2 秒；那一格在冷卻就找別的準備好的；都在冷卻就延長最快的', async () => {
    as(fa, X, 'dullahan'); setFa(150); fate(fa, F, { seal: 1 }); aimAt(F, X); tap(fa, F, E); near(X.ccd[1] - fa.time, 8, 0.15, '封 E'); assert(X.fear && X.fear.taken === 1.3 && !(X.ccd[0] > fa.time), '混亂'); near(X.fear.until - fa.time, 2, 0.15, '混亂時間');
    assert(ev(X, 'utk')[0][3] === 1 && ev(F, 'uts').length === 1 && !ev(Y, 'utk').length && !ev(Y, 'uts').length && ev(Y, 'utr').length === 1, '事件');
    setFa(150); fate(fa, F, { seal: 1 }); X.ccd[1] = fa.time + 3; aimAt(F, X); tap(fa, F, E); near(X.ccd[0] - fa.time, 10, 0.15, '沒有改封 Q'); near(X.ccd[1] - fa.time, 2.9, 0.15, 'E 被改到');
    setFa(150); fate(fa, F, { seal: 0 }); X.ccd = X.ccd.map((_, i) => fa.time + 5 + i); aimAt(F, X); tap(fa, F, E); near(X.ccd[0] - fa.time, 10, 0.2, '最快好的那一個');
    as(fa, X, 'miko'); setFa(150); fate(fa, F, { seal: 2 }); aimAt(F, X); tap(fa, F, E); near(X.ccd[X.chr.sets.list[0].skills[2].cdUid] - fa.time, 20, 0.15, '最多 20 秒'); as(fa, X, 't_tank33');
  });
  await test('修正：被連結的人每一種冷卻都歸零（武器技能、飛行、終結技、附屬技能也算），「修正」除外；沒人被連結不發動', async () => {
    const bad = [];
    for (const id of ALL) {
      as(co, B, id); setCo(); if (B.chr.ties) { B.fate.line = 1; } fate(co, A, { tie: B.id }); run(co, 1); B.ccd = B.ccd.map(() => co.time + 50); B.fcd = co.time + 50; for (const s in B.cd) B.cd[s] = co.time + 50; A.ccd[0] = co.time + 50; tap(co, A, C);
      B.chr.allSkills.forEach((k, i) => { const left = B.ccd[i] - co.time; if (k && (k.kind === 'amend' ? left < 40 : left > 0)) bad.push(id + ' ' + k.kind); }); if (B.fcd > co.time) bad.push(id + ' 飛行'); assert(A.ccd[0] > co.time + 40, '重置到自己');
    }
    assert(!bad.length, bad.join('；')); as(co, B, 't_gun33'); near(A.ccd[2] - co.time, 90, 0.2, '冷卻'); setCo(); tap(co, A, C); assert(ev(A, 'cs', (e) => e[2] === 0).length === 1 && !(A.ccd[2] > co.time), '沒人連結也放得出來'); return ALL.length + ' 個角色';
  });
  await test('修正之後每個角色的每一招馬上再放一次：沒有例外、數字正常', async () => {
    const r = mkRoom({ mode: 'zombie' }), a = join(r, 'a', 'fortuna'), b = join(r, 'b'); r.horde.frozen = true;
    for (const id of ALL) {
      as(r, b, id); place(r, a, OX, OY, 0); place(r, b, OX + 60, OY, 0); r.debug(b, { cmd: 'blood', n: 100, keep: 8 }); r.debug(b, { cmd: 'hunger', n: 15, full: true }); r.debug(b, { cmd: 'lure', kills: 4 }); r.debug(b, { cmd: 'domain', n: 3 }); r.debug(b, { cmd: 'oath', n: 50 }); r.debug(b, { cmd: 'pact', free: 1 }); r.debug(b, { cmd: 'skin', c: 'lich', name: 'q' });
      const z = r.byId.get(r.debug(a, { cmd: 'zspawn', x: OX + 110, y: OY }).id); z.maxHp = z.hp = 90000; b.in.d = 50;
      for (let g = 0; g < 2; g++) { for (const k of [Q, E, C, IN.ULT, IN.CSKILL, IN.SWAP, IN.FLY]) for (let n = 0; n < 2; n++) { b.maxHp = b.hp = 900; tap(r, b, k, 2); run(r, n ? 20 : 6); r.amend(b, r.time); for (const v of [b.x, b.y, b.hp, ...b.ccd]) assert(Number.isFinite(v), id + ' 數字壞掉'); } }
      run(r, 30); r.debug(a, { cmd: 'zclear' }); if (!b.alive) { b.respawnAt = 0; run(r, 1); }
    }
  });

  group('盟約');
  const pact = (t) => { fate(fa, F, { cov: X.id, line: t || GOLD }); run(fa, 1); };
  await test('右鍵射出、碰到敵人就結盟 15 秒；冷卻 20 秒；沒連到人冷卻縮短', async () => {
    setFa(150); tap(fa, F, IN.ALT); run(fa, 10); assert(F.cov && X.cov && ev(Y, 'cvn').length === 1, '沒有結盟'); near(F.ccd[COV.cdUid] - fa.time, 19.6, 0.3, '冷卻'); assert(Y.snap.ft[0][4] === 1, '線的種類'); let n = run(fa, sec(16), () => !F.cov); near(n / 30, 14.7, 0.4, '時間');
    setFa(150); F.in.aim = -1.5; tap(fa, F, IN.ALT); run(fa, 20); assert(!F.cov && ev(F, 'cvx', (e) => e[3] === 0).length === 1 && F.ccd[COV.cdUid] - fa.time < 4, '沒中的冷卻');
  });
  await test('結盟中互相打不到（普攻、範圍、直接傷害），兩人各自和第三人照舊；結束後馬上打得到', async () => {
    setFa(40, 40); pact(); const o = (v) => ({ kind: 'melee', w: 0, dir: 0, x: v.x, y: v.y, nocrit: true });
    assert(fa.damage(X, F, 10, o(X)) === 3 && fa.damage(F, X, 10, o(F)) === 3, '打得到'); assert(fa.damage(Y, F, 10, o(Y)) === 1 && fa.damage(Y, X, 10, o(Y)) === 1 && fa.damage(X, Y, 10, o(X)) === 1 && fa.damage(F, Y, 10, o(F)) === 1, '第三人的關係被改了');
    clearEv(fa); aimAt(X, F); X.in.bits = IN.FIRE; run(fa, sec(1)); X.in.bits = 0; assert(!ev(F, 'hit', (e) => e[1] === F.id && e[2] === X.id).length, '普攻打得到'); assert(F.tied === null && X.tied, '加護給錯人');
    fate(fa, F, { left: 0 }); run(fa, 1); assert(!F.cov && fa.damage(X, F, 10, o(X)) === 1, '結束後打不到');
  });
  await test('飛行中的子彈照「碰到的那一刻」算：結盟前射的穿過去，結盟中射的結束後打得到', async () => {
    as(fa, X, 't_gun33'); setFa(110); aimAt(X, F); tap(fa, X, IN.FIRE, 1); assert(fa.bullets.length, '沒有子彈'); pact(); run(fa, 20); assert(!ev(F, 'hit', (e) => e[1] === F.id).length && F.hp === F.maxHp, '結盟後還是打到');
    aimAt(X, F); X.in.bits = IN.FIRE; run(fa, 2); X.in.bits = 0; assert(fa.bullets.length, '沒有子彈'); fa.cutTie(fa.ties[0], 0); run(fa, 20); assert(ev(F, 'hit', (e) => e[1] === F.id).length >= 1, '結束後打不到'); as(fa, X, 't_tank33');
  });
  await test('正在進行的抓取、處決在結盟的那一刻放開；身上的流血、魅惑、命運目標清掉，第三人加的留著', async () => {
    as(fa, X, 'wendigo'); setFa(16); fa.debug(X, { cmd: 'hunger', n: 15, full: true }); aimAt(X, F); tap(fa, X, E); assert(X.fs && F.grabbedBy === X.id, '沒抓到'); fa.covHit(F, X, fa.time); run(fa, 2); assert(!X.fs && !F.grabbedBy && F.alive, '沒有放開');
    as(fa, X, 't_tank33'); setFa(60); F.pin = { until: fa.time + 2, o: X.id, osid: X.sid, w: 0, x: F.x, y: F.y, c: null }; F.bleeds = [{ a: X.id, until: fa.time + 9 }, { a: Y.id, until: fa.time + 9, dps: 0, tick: 1, acc: 0, next: fa.time + 1 }]; X.dst = { by: F.id, bysid: F.sid, until: fa.time + 5 }; fa.covHit(F, X, fa.time); assert(!F.pin && F.bleeds.length === 1 && F.bleeds[0].a === Y.id && !X.dst, '沒清掉'); F.bleeds = null;
  });
  await test('召喚物照主人；君王的眷屬是第三個人', async () => {
    as(fa, X, 'carrion'); setFa(100); const s = fa.debug(X, { cmd: 'summon', x: OX + 30, y: OY, n: 1 }), z = fa.byId.get(s.ids[0]); assert(!fa.ally(F, z), '結盟前'); pact(); assert(fa.ally(F, z) && fa.ally(z, F) && !fa.ally(Y, z), '召喚物'); fa.debug(X, { cmd: 'bclear' });
    Y.thrall = { lord: X.id, sid: X.sid, c: 'vampire' }; assert(fa.ally(X, Y) && !fa.ally(F, Y), '眷屬'); Y.thrall = null; as(fa, X, 't_tank33');
  });
  await test('3 秒後按 F 剪斷，之前不行、她自己不行；剪斷後 40 秒不能再結盟；補給箱優先', async () => {
    setFa(100); pact(); run(fa, sec(2)); fa.onUse(X); assert(X.cov, '太早就剪得斷'); run(fa, sec(1.1)); fa.onUse(F); assert(X.cov, '她自己剪得斷'); assert(X.snap.ft[0][5] === 0, '畫面不知道可以剪了');
    fa.map.supplies.push({ x: X.x, y: X.y }); fa.supplyAt.push(0); X.hp = 100; fa.onUse(X); assert(X.cov && X.hp > 100, '沒有先用補給箱'); fa.onUse(X); assert(!X.cov && !F.cov, '剪不斷'); run(fa, 1); assert(ev(F, 'cve')[0][3] === 1, '原因'); fa.map.supplies.pop(); fa.supplyAt.pop();
    F.ccd[COV.cdUid] = 0; F.altPressT = -1; clearEv(fa); aimAt(F, X); tap(fa, F, IN.ALT); run(fa, 10); assert(!F.cov && ev(F, 'cvx', (e) => e[3] === 1).length === 1, '40 秒內又結盟'); X.covAt = 0; F.ccd[COV.cdUid] = 0; tap(fa, F, IN.ALT); run(fa, 10); assert(F.cov, '時間過了還不行');
  });
  await test('離太遠不會斷、但是加護暫停；一方倒下就結束；技能和加護對他有效', async () => {
    setFa(100); pact(SILVER); assert(X.tied && X.tied.move === 0.1, '沒有加護'); X.x = OX + 350; X.hFrom = fa.tick; run(fa, 1); assert(F.cov && !X.tied && F.snap.ft[0][6] === 0, '離太遠'); X.x = OX + 100; X.hFrom = fa.tick; run(fa, 1);
    X.ccd = [fa.time + 30]; tap(fa, F, C); assert(!(X.ccd[0] > fa.time), '修正'); Y.dst = { by: F.id, bysid: F.sid, until: fa.time + 5 }; assert(fa.fateDealt(X, Y, fa.time) > 1.19, '指引'); fa.kill(X, Y, { w: 0, dir: 0 }); run(fa, 1); assert(!F.cov && ev(F, 'cve')[0][3] === 2, '倒下');
  });
  await test('合作房只剩自己一個人：右鍵把線繞在自己身上；有隊友的時候不能用', async () => {
    const r = mkRoom({ mode: 'zombie' }), a = join(r, 'a', 'fortuna'); r.horde.frozen = true; run(r, 2); place(r, a, OX, OY, 0); clearEv(r); run(r, 1); assert(a.snap.me.fn[4] === 2, '模式'); tap(r, a, IN.ALT); assert(r.ties.length === 1 && r.ties[0].self && a.tied, '沒有繞在自己身上');
    setCo(); run(co, 1); assert(A.snap.me.fn[4] === 0, '有隊友還能用'); tap(co, A, IN.ALT); assert(ev(A, 'cvx')[0][3] === 2 && !co.ties.length, '不能用的提示');
  });

  group('只有她看得到');
  await test('預見只在本人的封包裡：逐個翻別人（隊友、敵人、倒下的人）收到的每一筆', async () => {
    for (const [r, me, other] of [[co, A, [B, D, G]], [fa, F, [X, Y]]]) {
      r === co ? setCo() : setFa(); let mine = 0, leak = null; const look = (p) => (m) => { if (p === me) { if (m.me.fn) mine++; return; } if ('fn' in m.me) leak = 'me.fn'; const s = JSON.stringify(m); if (/"(line|boon|seal|fate)"/.test(s)) leak = s.slice(0, 80); if (m.e && m.e.some((e) => e[0] === 'cvx' || e[0] === 'ast' || e[0] === 'uts' || (e[0] === 'utk' && e[2] !== p.id))) leak = '事件'; };
      for (const p of [me, ...other]) p.log = look(p);
      if (r === co) fate(r, me, { tie: B.id }); other[1].alive && r.kill(other[1], null, { w: 0, dir: 0 }); aimAt(me, other[0]); tap(r, me, Q); tap(r, me, E); tap(r, me, IN.FIRE); run(r, 40); for (const p of [me, ...other]) p.log = null;
      assert(mine > 30 && !leak, '外漏 ' + leak);
    }
  });
  await test('預見說什麼就是什麼：線、獎勵、道破的格子都對得上，用掉才換', async () => {
    setCo(); for (let i = 0; i < 6; i++) { co.ties.length = 0; const l = A.snap.me.fn[0]; A.nextFire[A.w] = 0; aimAt(A, B); tap(co, A, IN.FIRE); run(co, 10); assert(ev(A, 'tie').pop()[3] === l, '線不一樣'); run(co, 25); }
    as(fa, X, 'vampire'); for (let i = 0; i < 6; i++) { setFa(150); run(fa, 1); const s = F.snap.me.fn[2]; aimAt(F, X); tap(fa, F, E); assert(ev(F, 'uts')[0][3] === s, '格子不一樣'); } as(fa, X, 't_tank33');
  });
  await test('穿著皮的皮行者：對他用指引、道破，封包裡只有化名，封住哪一格也不說幾秒', async () => {
    as(fa, X, 'skinwalker'); setFa(150); fa.debug(X, { cmd: 'skin', c: 'vampire', name: '假的', id: 77, wear: 1 }); run(fa, 1); const al = X.wr.alias; let leak = null; F.log = (m) => { for (const k of ['ft', 'fd', 'fb']) for (const r of m[k] || []) if (r[0] === X.id || r[1] === X.id) leak = k; for (const e of m.e || []) if (['fmk', 'utr', 'utk', 'uts', 'fr'].includes(e[0]) && e.slice(1, 3).includes(X.id)) leak = e; };
    aimAt(F, X); tap(fa, F, Q); tap(fa, F, E); run(fa, 5); F.log = null; assert(!leak, '外漏 ' + JSON.stringify(leak)); assert(X.wr && F.snap.fd[0][0] === al, '標記'); assert(ev(F, 'uts')[0].length === 4 && !ev(F, 'utk').length && ev(X, 'utk')[0][4] > 0, '秒數'); as(fa, X, 't_tank33');
  });

  group('對照表：每個正式角色');
  await test('道破封得到、銀線會加快、修正會歸零', async () => {
    const rows = [];
    for (const id of FORMAL) {
      if (CH.get(id).dragonkin || CH.get(id).serene) { as(fa, X, id); setFa(150); assert(!fa.sealable(X, fa.time).length, id + ' 不該封得到'); rows.push(id + ':免疫'); continue; }      // V0.63：類龍種免疫（也沒有技能可以封）
      as(fa, X, id); setFa(150); fa.debug(X, { cmd: 'pact', free: 1 }); const s = fa.sealable(X, fa.time); assert(s.length >= 2, id + ' 沒有可以封的'); const r = fa.seal(X, 0, 20, fa.time); assert(r.t > 0 && fa.sealable(X, fa.time).find((e) => e.slot === r.slot).left > 0, id + ' 封不住'); rows.push(id + ':' + s.map((e) => e.slot).join(''));
    }
    as(fa, X, 't_tank33'); return rows.join(' ');
  });

  group('角色圖：白襪永遠在她的右腳');
  const MD = require('../public/js/fortuna.js'), T = MD.build(FT.look), PX = (k) => [T.data[k * 4], T.data[k * 4 + 1], T.data[k * 4 + 2]], lum = (c) => (c[0] * 3 + c[1] * 6 + c[2]) / 10;
  await test('八個方向 × 每一個姿勢：白襪在右腳、黑襪在左腳，沒有左右翻轉的圖', () => {
    let both = 0, seen = [0, 0], bad = [];
    for (let d = 0; d < 8; d++) for (let p = 0; p < T.poses; p++) {
      const a = d * Math.PI / 4, rx = -Math.sin(a), ry = Math.cos(a), c = [null, [0, 0, 0, 0], [0, 0, 0, 0]], f = T.info[d][p].feet;
      for (let y = 0; y < T.cell; y++) for (let x = 0; x < T.cell; x++) { const k = (d * T.cell + y) * T.w + p * T.cell + x, s = T.sock[k]; if (s) { c[s][0] += x; c[s][1] += y; c[s][2]++; c[s][3] += lum(PX(k)); } }
      const side = (o) => (o[0] - T.ax) * rx + (o[1] - T.ay) * ry, at = (o) => [o[0] / o[2], o[1] / o[2]];
      if (!(side(f[0]) > side(f[1]))) bad.push(d + '/' + p + ' 腳的位置');
      for (const s of [1, 2]) if (c[s][2]) { seen[s - 1]++; const l = c[s][3] / c[s][2]; if (s === 1 ? l < 130 : l > 110) bad.push(d + '/' + p + ' 顏色 ' + s + ' ' + l.toFixed(0)); }
      if (c[1][2] && c[2][2]) { both++; if (!(side(at(c[1])) > side(at(c[2])))) bad.push(d + '/' + p + ' 左右反了'); }
    }
    assert(!bad.length, bad.slice(0, 6).join('；')); assert(both >= 60, '同時看得到兩隻襪子的只有 ' + both + ' 格'); return both + ' 格同時看得到兩隻，白 ' + seen[0] + '、黑 ' + seen[1];
  });
  await test('走路：八個方向都看得到一白一黑；沒有碰到格子的邊、每一格都不一樣', () => {
    const uniq = new Set(); for (let d = 0; d < 8; d++) { let w = 0, b = 0; for (let p = 0; p < T.poses; p++) { let key = ''; for (let y = 0; y < T.cell; y++) for (let x = 0; x < T.cell; x++) { const k = (d * T.cell + y) * T.w + p * T.cell + x; if (T.solid[k]) { if (!x || !y || x === T.cell - 1 || y === T.cell - 1) throw new Error('碰到邊 ' + d + '/' + p); key += k % 7919 % 97 + PX(k).join(); } if (p >= MD.POSE.WALK && p < MD.POSE.WALK + 6) { if (T.sock[k] === 1) w++; if (T.sock[k] === 2) b++; } } uniq.add(key); } assert(w > 6 && b > 6, '方向 ' + d + ' 看不到兩隻襪子 ' + w + '/' + b); }
    assert(uniq.size === 8 * T.poses, '有重複的格子 ' + uniq.size);
  });
  await test('攻擊單手伸出：射線的指尖在身體前方；盟約換另一隻手；修正有輪盤中心在背後', () => {
    for (let d = 0; d < 8; d++) { const a = d * Math.PI / 4, f = (o) => (o[0] - T.ax) * Math.cos(a) + (o[1] - T.ay) * Math.sin(a), r = (o) => -(o[0] - T.ax) * Math.sin(a) + (o[1] - T.ay) * Math.cos(a); const s = T.info[d][MD.POSE.SHOOT + 1].hand, p = T.info[d][MD.POSE.PACT + 1].hand; assert(f(s) > 9 && f(p) > 9, '手沒伸出去 ' + d); assert(r(s) > r(p), '兩招的手反了 ' + d); assert(f(T.info[d][MD.POSE.AMEND + 3].back) < 0, '輪盤不在背後 ' + d); }
  });
  await test('半身像是一張完整的向量圖（V0.33.1）：正方形、沒有算壞的數字、引用的漸層和裁切都在、不連外部的東西；全身像（V0.33.2）白襪在她的右腳、黑襪在左腳；俯視圖和半身像都是自己畫的（repo 裡沒有圖檔）', () => {
    const F = require('../public/js/fortunabust.js'); for (const full of [false, true]) { const s = F.svg(full), ids = new Set([...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])), uses = [...s.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]);
    assert(F.VIEW[2] === F.VIEW[3] && F.FULL[3] > F.FULL[2] && s.startsWith('<svg ') && s.endsWith('</svg>'), '不是正方形的 SVG'); assert(!/NaN|undefined|Infinity/.test(s), '有算壞的數字'); assert(uses.length > 50 && uses.every((u) => ids.has(u)), '引用了不存在的東西');
    assert((s.match(/<g[ >]/g) || []).length === (s.match(/<\/g>/g) || []).length, '群組沒有關好'); assert(!/<image|href=|<script/.test(s), '不能連外部的東西'); assert((s.match(/<path /g) || []).length > 400, '東西太少'); assert(F.svg(full) === s && decodeURIComponent(F.url(full).split(',').slice(1).join(',')) === s, '每次要一樣'); assert(s.includes('viewBox="' + (full ? F.FULL : F.VIEW).join(' ') + '"'), '框不對'); }
    // 腳踝以上那一段：畫面左邊（她的右腳）是亮的、右邊是暗的
    const s = F.svg(true), at = (x0, x1) => { const m = [...s.matchAll(/<path d="M([\d.]+) ([\d.]+)C[^"]*" fill="(#[0-9a-f]{6}|url\(#(g\d+)\))"\/>/g)].filter((p) => +p[1] >= x0 && +p[1] <= x1 && +p[2] > 820 && +p[2] < 836); const p = m[0]; if (!p) return -1; const c = p[4] ? s.split('id="' + p[4] + '"')[1].match(/stop-color="(#[0-9a-f]{6})"/)[1] : p[3]; return parseInt(c.slice(1, 3), 16); };
    assert(at(398, 404) > 240, '她的右腳不是白襪 ' + at(398, 404)); assert(at(586, 592) >= 0 && at(586, 592) < 60, '她的左腳不是黑襪 ' + at(586, 592));
  });

  // ---------------------------------------------------------------- 電腦的極端難度（V0.32 的蛆蛆、夢魘）操作她、對上她
  group('夢魘和蛆蛆');
  const Levels = require('../server/botlevels.js'), Book = require('../server/playbook.js'), RND = Math.random;
  const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  // 一個小世界：電腦用 Levels.make 接上，其他人是站著的真人。evs 記下每一個事件，ops 記下電腦送出去的操作
  function stage(seed, mode) {
    const R = seeded(seed); Math.random = R; const r = mkRoom({ mode, map: 't_open33' }), w = { r, bots: [], evs: [], ops: [] };
    if (r.horde) { r.horde.frozen = true; r.horde.clear(); r.horde.nextAt = Infinity; r.horde.toSpawn = 0; r.horde.phase = 0; }
    w.man = (name, id, x, y, aim) => { const p = join(r, name, id); place(r, p, x, y, aim || 0); return p; };
    w.bot = (level, name, id, x, y, aim) => { const p = w.man(name, id, x, y, aim); p.in = null; const b = Levels.make(r, p, level, R); w.bots.push(b); return b; };
    const input = r.onInput.bind(r); r.onInput = (p, d) => { if (w.bots.some((b) => b.p === p)) w.ops.push(d.join()); return input(p, d); };
    w.run = (s, each) => { Math.random = R; for (let i = 0; i < sec(s); i++) { for (const b of w.bots) b.tick(); if (each && each(i) === true) return i; run(r, 1); } return -1; };
    const step = r.step.bind(r); r.step = () => { step(); for (const e of r.events) { w.evs.push([r.time].concat(e)); if (e[0] === 'hit') { const b = w.bots.find((q) => q.p.id === e[1]); if (b) b.hurt(e[2]); } } };
    w.of = (type) => w.evs.filter((e) => e[1] === type); w.ok = () => { for (const b of w.bots) assert(!b.stats.errors, b.lastError && b.lastError.stack); };
    return w;
  }
  await test('夢魘操作她：金線先留著，隊友殘血才給他；銀線馬上連', () => {
    const go = (line) => { const w = stage(5, 'zombie'), n = w.bot('nightmare', 'N', 'fortuna', OX, OY, 0), a = w.man('甲', 't_tank33', OX + 90, OY - 40), b = w.man('乙', 't_tank33', OX + 90, OY + 50); fate(w.r, n.p, { line }); return { w, n, a, b }; };
    let o = go(SILVER); o.w.run(4); o.w.ok(); assert(o.w.of('tie').length >= 1 && o.w.of('tie')[0][4] === SILVER, '銀線沒有連');
    o = go(GOLD); o.w.run(5); assert(!o.w.of('tie').length, '大家都健康就把金線用掉了'); o.b.hp = o.b.maxHp * 0.2; const at = o.w.r.time; o.w.run(2.5); o.w.ok();
    const t = o.w.of('tie')[0]; assert(t && t[3] === o.b.id && t[4] === GOLD, '金線沒有給殘血的：' + JSON.stringify(t)); return '殘血後 ' + (t[0] - at).toFixed(2) + ' 秒連上';
  });
  await test('夢魘操作她：看到隊友放了大招才用修正；沒看到他放（只有伺服器知道他在冷卻）就不會用', () => {
    const go = (see) => { const w = stage(6, 'zombie'), n = w.bot('nightmare', 'N', 'fortuna', OX, OY, 0), a = w.man('甲', 'vampire', OX + 90, OY), z = w.r.byId.get(w.r.debug(a, { cmd: 'zspawn', x: OX + 190, y: OY }).id); z.maxHp = z.hp = 5000; z.invulnUntil = 0;
      fate(w.r, n.p, { tie: a.id, line: SILVER }); w.run(0.6); if (see) { w.r.debug(a, { cmd: 'blood', n: 100 }); a.in.bits = IN.SKILL3; w.run(0.2); a.in.bits = 0; } else for (let i = 0; i < a.ccd.length; i++) a.ccd[i] = w.r.time + 20; const cd = a.ccd.slice(); w.run(4, () => { z.hp = 5000; z.x = OX + 170; z.y = OY; a.hp = a.maxHp; }); w.ok(); return { n: w.of('amd').length, cd, w }; };
    const x = go(true), y = go(false); assert(Math.max(...x.cd) > 5, '大招沒有放出來'); assert(x.n === 1, '看到了卻沒有用修正'); assert(y.n === 0, '沒看到他放招卻知道他在冷卻');
  });
  await test('夢魘操作她：兩個敵人圍上來會結盟，之後不打他、改打另一個；線斷了又是敵人', () => {
    const w = stage(7, 'ffa'), n = w.bot('nightmare', 'N', 'fortuna', OX, OY, 0), a = w.man('甲', 't_tank33', OX + 90, OY - 30, Math.PI), b = w.man('乙', 't_tank33', OX + 110, OY + 40, Math.PI); w.run(12, () => !!n.p.cov); assert(n.p.cov, '沒有結盟');
    const q = n.p.cov.id, other = q === a.id ? b : a, M = n.mind; w.run(0.4); assert(M.look.pact && M.look.pact.id === q && M.look.pact.mine && !M.foes.has(q) && M.foes.has(other.id) && M.T && M.T.id === other.id, '還當他是對手');
    const t0 = w.r.time; w.run(8, () => !n.p.cov); const hit = w.evs.filter((e) => e[0] > t0 && e[1] === 'hit' && e[3] === n.p.id); assert(hit.length && hit.every((e) => e[2] === other.id), '打的是 ' + hit.map((e) => e[2])); if (n.p.cov) { fate(w.r, n.p, { left: 0.1 }); } w.run(1); assert(M.foes.has(q) && !M.look.pact, '結束之後沒有變回對手'); w.ok();
  });
  await test('夢魘被她結盟：只剩他們兩個就在三秒後靠過去剪斷；旁邊還有別的敵人就先合作', () => {
    const go = (more) => { const w = stage(8, 'ffa'), n = w.bot('nightmare', 'N', 'wendigo', OX + 110, OY, Math.PI), f = w.man('她', 'fortuna', OX, OY); if (more) { const o = w.man('第三人', 't_tank33', OX + 200, OY + 40, Math.PI); w.o = o; } w.run(0.3); f.hp = f.maxHp; w.r.covHit(f, n.p, w.r.time); const t0 = w.r.time; w.run(12, () => { f.hp = f.maxHp; n.p.hp = n.p.maxHp; if (w.o) w.o.hp = w.o.maxHp; return !n.p.cov; }); const t = w.r.time - t0; w.run(0.1); w.ok(); return { t, cov: n.p.cov, w, f, hits: w.evs.filter((e) => e[1] === 'hit' && e[2] === f.id && e[0] > t0 && e[0] < t0 + 3).length }; };
    const a = go(false), b = go(true); assert(!a.cov && a.t >= 2.9 && a.t < 6 && a.w.of('cve')[0][4] === 1, '單獨兩個人：' + a.t.toFixed(1) + ' 秒'); assert(!a.hits, '盟約中打她'); assert(b.cov, '旁邊有敵人卻剪斷了：' + b.t.toFixed(1)); return '單獨時 ' + a.t.toFixed(1) + ' 秒剪斷';
  });
  await test('夢魘對上她：預見不同，操作一筆都不差（被結盟也一樣）；從它的大腦摸不到預見', () => {
    for (const pact of [false, true]) {
      const go = (f0) => { const w = stage(9, 'ffa'), n = w.bot('nightmare', 'N', 'vampire', OX + 120, OY, Math.PI), f = w.man('她', 'fortuna', OX, OY); w.man('第三人', 't_tank33', OX + 160, OY + 60, Math.PI); w.run(0.2); if (pact) { fate(w.r, f, { line: SILVER }); w.r.covHit(f, n.p, w.r.time); } fate(w.r, f, f0); w.run(5, () => { f.hp = f.maxHp; }); w.ok(); assert(!n.mind.look.hud.fn, '拿得到預見'); return w.ops; };
      const a = go({ line: GOLD, boon: 1, seal: 0 }), b = go({ line: SILVER, boon: 4, seal: 2 }); assert(a.length > 100 && a.join('|') === b.join('|'), (pact ? '結盟中' : '平常') + '不一樣');
    }
  });
  await test('夢魘被道破：封掉的那一招馬上算進自己的冷卻（另一套技能組的也記得）；她只知道封了哪一格', () => {
    const w = stage(10, 'ffa'), n = w.bot('nightmare', 'N', 'fortuna', OX, OY, 0), l = w.bot('nightmare', 'L', 'lich', OX + 150, OY, Math.PI); w.r.updateBullets = () => {}; w.run(8, () => { l.p.hp = l.p.maxHp; n.p.hp = n.p.maxHp; return w.of('utk').length > 0; }); const e = w.of('utk')[0]; assert(e, '沒有用道破');
    const k = CH.skillsFor(l.p.chr, null, l.p.gi)[e[4]] || null; w.run(0.4, () => { l.p.hp = l.p.maxHp; n.p.hp = n.p.maxHp; }); assert(k && l.mind.myCd[k.cdUid] - w.r.time > 5, '自己不知道被封了'); const t = n.mind.look.tracks.get(l.p.id); assert(t.casts[k.cdUid] !== undefined && t.casts[k.cdUid] + k.cooldown - w.r.time > 5, '她不知道封了哪一招'); w.ok();
  });
  await test('同角色單挑：夢魘對困難 40 場贏八成以上，困難對蛆蛆 20 場幾乎全贏', () => {
    Math.random = RND; const { spawnSync } = require('child_process'), duel = (a, b, n) => { const r = spawnSync(process.execPath, ['tools/bots.js', 'duel', a, b, 'fortuna', String(n), '77'], { cwd: H.ROOT, encoding: 'utf8' }), m = /fortuna\s+(\d+) \/ (\d+)/.exec(r.stdout); assert(m && !/出錯/.test(r.stdout), r.stdout + r.stderr); return m[1] / m[2]; };
    const a = duel('nightmare', 'hard', 40), b = duel('hard', 'maggot', 20); assert(a >= 0.8 && b >= 0.9, a + ' / ' + b); return (a * 100).toFixed(0) + '%、' + (b * 100).toFixed(0) + '%';
  });
  await test('蛆蛆操作她：每個模式各一分鐘不會壞，線、盟約、技能都亂放得出來', () => {
    const seen = {}; for (const mode of ['ffa', 'zombie', 'heist', 'melee', 'boss']) {
      const R = seeded(30); Math.random = R; const r = new Room('m', { maxPlayers: 8, mode, map: 'city', boss: 'boss_sovereign', hooks: {}, eventOpen: () => true }), B = [];
      for (let i = 0; i < 4; i++) { const p = r.addPlayer({ id: 'm' + i, emit() {} }, 'm' + i, { loadout: W.Loadout.normalize({ c: i < 2 ? 'fortuna' : 'vampire', t: 'frag', e: {} }) }); B.push(Levels.make(r, p, 'maggot', R)); }
      for (let i = 0; i < sec(60); i++) { for (const b of B) b.tick(); r.step(); for (const e of r.events) seen[e[0]] = (seen[e[0]] || 0) + 1; r.broadcast(); }
    }
    assert(seen.tie > 0 && seen.utr > 0 && seen.fmk > 0 && seen.cvx > 0, JSON.stringify(seen)); return `連線 ${seen.tie}、盟約 ${seen.cvn || 0}（落空 ${seen.cvx}）、道破 ${seen.utr}、指引 ${seen.fmk}`;
  });
  Math.random = RND;

  finish();
})();
