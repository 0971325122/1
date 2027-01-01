'use strict';
/*
 * PIXEL ARENA - 角色「皮行者」（V0.17；V0.18 起是正式角色）的測試
 *
 * 和 test/v16-marksman.js 同一套做法：直接在這個行程裡開房間（server/room.js），玩家只送 [序號, 按鍵, 瞄準角度, 準心距離]，不開網路連線。
 * 「有沒有洩漏身分」是看伺服器真的送給另一位玩家的封包：把皮行者的編號改成一個不會跟別的數字撞到的大數字，再到封包裡找它。
 *
 *   執行： npm run test:skinwalker
 */
const fs = require('fs');
const path = require('path');
const H = require('./harness.js');
const { test, group, assert, near, finish, CFG, IN } = H;
const CH = require('../shared/characters.js');
const W = require('../shared/weapons.js');
const Bots = require('../server/bots.js');
const { Room } = require('../server/room.js');
const Skin = require('../server/skinwalker.js');
const { LocalServer } = require('../server/local.js');
const { WEAPONS, Loadout, ACT } = W;
const WI = W.weaponConfig.index, FL = CFG.FL;
const TICK = CFG.TICK_RATE;
const SW = CH.get('skinwalker'), CLAW = WEAPONS[WI.boneclaw], G = SW.guise;
const [MIMIC, RUN, SHED] = SW.skills;

CH.define({ id: 't_tank17', name: '測試厚血', stats: { hp: 900 }, weapons: ['shield'] });

function mkRoom(opts) { return new Room('t', Object.assign({ testHooks: true, legacy: true, critMode: 'off', maxPlayers: 8 }, opts || {})); }
function join(room, name, o) {
  const sock = { id: 's-' + name + '-' + Math.random(), emit(n, m) { if (n !== 's') return; m = JSON.parse(JSON.stringify(m)); p.snap = m; if (m.ro) p.ro = m.ro; if (p.log) p.log(m); if (m.e) for (const e of m.e) p.evs.push(e); } };
  const p = room.addPlayer(sock, name, o);
  p.evs = []; p.snap = null; p.in = { bits: 0, aim: 0, d: 0, seq: 0 }; p.room = room;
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
const sec = (s) => Math.round(s * TICK);
function place(room, p, x, y, aim) {
  if (!p.alive) { p.respawnAt = 0; run(room, 1); }
  room.debug(p, { cmd: 'reset' }); room.debug(p, { cmd: 'cd0' }); room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); room.debug(p, { cmd: 'noinvuln' });
  p.in.aim = aim || 0; p.in.bits = 0; p.in.d = 0; p.bits = 0; p.hp = p.maxHp;
}
const point = (p, x, y) => { p.in.aim = Math.atan2(y - p.y, x - p.x); p.in.d = Math.hypot(x - p.x, y - p.y); };
const ev = (p, type, f) => p.evs.filter((e) => e[0] === type && (!f || f(e)));
function clearAll(room) { for (const p of room.players.values()) if (p.evs) p.evs.length = 0; }
function tap(room, p, bit, n) { p.in.bits |= bit; run(room, n || 2); p.in.bits &= ~bit; run(room, 1); }
const rowOf = (p, id) => (p.snap ? p.snap.p.find((r) => r[0] === id) : null);
const sxOf = (p, id) => { const r = p.snap && p.snap.sx ? p.snap.sx.find((x) => x[0] === id) : null; return CH.lureOf(r ? r[1] : 0); };
const as = (room, p, id, w) => { p.testW = null; p.testK = null; room.debug(p, { cmd: 'char', id }); room.debug(p, { cmd: 'kit', w: w || null }); };
// 一個物件裡所有等於 v 的數字在哪裡（回傳路徑）
function hunt(o, v, at, out) {
  if (o === v) out.push(at);
  else if (o && typeof o === 'object') for (const k of Object.keys(o)) hunt(o[k], v, at + '.' + k, out);
  return out;
}

(async () => {
  console.log('PIXEL ARENA 正式角色「皮行者」測試');

  const room = mkRoom({ map: 'base' });
  const A = join(room, '皮行者本人'), B = join(room, '乙'), D = join(room, '旁觀者');
  const map = room.map, Fd = H.finder(map), open = Fd.area(320, 100);
  assert(open, '找不到夠大的空地');
  const OX = open.x + 20, OY = open.y + 50;
  as(room, A, 'skinwalker'); as(room, B, 'vampire'); as(room, D, 't_tank17');
  function setup(o) {
    o = o || {};
    place(room, A, OX + 60, OY, 0); place(room, B, OX + (o.b || 82), OY, Math.PI); place(room, D, OX + (o.d || 260), OY, Math.PI);
    run(room, 1); clearAll(room);
  }
  const kill = (v, a) => { v.hp = 1; v.armor = 0; room.damage(v, a, 50, { kind: 'melee', w: WI.boneclaw, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }); };
  const st = (p) => room.debug(p, {});
  // 剝一張乙的皮穿起來
  function dressed(o) { setup(o); kill(B, A); B.respawnAt = 1e9; run(room, 1); tap(room, A, IN.SWAP); run(room, sec(G.don) + 1); assert(A.wr, '沒穿上'); clearAll(room); return A.wr.alias; }

  group('設定檔');
  await test('正式角色（V0.18）：編號 35、武器代號 66、動作代號 46；不用開關就選得到、帶得進場', () => {
    assert(SW.idx === 35 && CH.at(34).id === 'marksman' && WI.boneclaw === 66 && ACT.DON === 46, '編號：' + [SW.idx, WI.boneclaw, ACT.DON]);
    assert(!SW.test && !SW.npc && CH.allowed('skinwalker', false) && CH.visible(false).some((c) => c.id === 'skinwalker') && !/測試/.test(SW.desc), '不用開關');
    assert(Loadout.normalize({ c: 'skinwalker' }, { testChars: false }).c === 'skinwalker', '配置');
  });
  await test('數值照需求：生命 110、移速 +10%；骨爪 18／0.45 秒；最多穿 20 秒；撲倒 0.5 秒；恐懼 1.5 秒、回復 30', () => {
    assert(SW.stats.hp === 110 && Math.abs(SW.stats.speed / 80 - 1.1) < 1e-9 && CLAW.damage === 18 && CLAW.cooldown === 0.45, '數值');
    assert(G.duration === 20 && G.key === 'X' && RUN.stun === 0.5 && RUN.topple && SHED.fear === 1.5 && SHED.heal === 30, '技能');
    assert([MIMIC, RUN, SHED].map((k) => k.kind + k.key).join() === 'mimicQ,dashE,shedC', '按鍵');
  });

  group('剝皮與穿上');
  await test('擊殺得到對方的皮，只存一張（新的蓋掉舊的）；自己死亡就沒了；沒有皮按 X 只有提示', () => {
    setup(); tap(room, A, IN.SWAP);
    assert(!A.wr && !A.don && ev(A, 'wr', (e) => e[2] === 0 && e[5] === 1).length === 1 && !ev(D, 'wr').length, '沒有皮');
    kill(B, A); run(room, 1);
    assert(A.skin && A.skin.name === '乙' && A.skin.ch === CH.get('vampire').idx && A.snap.me.wr[0] === 1 && ev(A, 'wr', (e) => e[2] === 5).length === 1, '得到皮');
    assert(!ev(D, 'wr').length, '別人不知道他有沒有皮');
    place(room, D, OX + 90, OY); kill(D, A); run(room, 1); assert(A.skin.name === '旁觀者', '新的蓋掉舊的');
    kill(A, B); assert(!A.skin, '死亡就沒了');
    A.respawnAt = 0; run(room, 1);
  });
  await test('穿上要 0.5 秒；敵人看到的是一個新的編號，名字、角色、武器、生命比例都是皮的主人；自己和名單上的本人照舊', () => {
    setup(); kill(B, A); B.respawnAt = 1e9; run(room, 1); A.hp = 55;
    tap(room, A, IN.SWAP); assert(A.don && !A.wr && rowOf(D, A.id)[7] === ACT.DON, '正在穿');
    run(room, sec(G.don) + 1);
    const al = A.wr.alias, r = rowOf(D, al), ro = D.ro.find((e) => e[0] === al);
    assert(al % 65536 === B.id && r && !rowOf(D, A.id), '換成化名');
    assert(ro && ro[1] === '乙' && ro[6] === B.chr.idx && ro[10] === 1 && r[5] === WI.claws && r[4] === B.maxHp / 2, '名字、角色、武器、生命：' + JSON.stringify([ro, r]));
    assert(rowOf(A, A.id) && !rowOf(A, al) && A.snap.wr[0][1] === B.chr.idx && A.snap.me.wr[0] === 2 && !D.snap.wr, '自己看到的');
    assert(!ev(D, 'wr', (e) => e[2] === 2).length && D.ro.find((e) => e[0] === A.id)[1] === '皮行者本人', '敵人不會收到「穿好了」');
  });
  await test('最多 20 秒；自己按 X 脫下會留著剩下的秒數，再穿就接著算', () => {
    dressed(); run(room, sec(5)); tap(room, A, IN.SWAP);
    assert(!A.wr && A.skin && A.skin.left < 15.2 && A.skin.left > 14.2, '剩下：' + (A.skin && A.skin.left));
    run(room, sec(1.1)); tap(room, A, IN.SWAP); run(room, sec(G.don)); assert(A.wr, '再穿');
    const n = run(room, sec(16), () => !A.wr); near(n / TICK, 14.5, 0.8, '再穿幾秒');
    assert(!A.skin && ev(D, 'wr', (e) => e[2] === 4 && e[6] === 0).length === 1, '時間到');
  });
  await test('攻擊、丟投擲物、受傷、被暈眩、四足奔行都會露餡；學舌、走路不會', () => {
    const by = (f, why) => { const al = dressed({ d: 200 }); f(); assert(!A.wr && !A.skin, '沒露餡：' + why); const e = ev(D, 'wr', (x) => x[2] === 4)[0]; assert(e && e[1] === A.id && e[5] === al && e[6] === why, '原因：' + JSON.stringify(e)); assert(rowOf(D, A.id) && !rowOf(D, al), '換回本人'); };
    by(() => tap(room, A, IN.FIRE), 1);
    by(() => { A.thr = { id: 'frag', n: 1 }; A.thrNext = 0; tap(room, A, IN.THROW); }, 1);
    by(() => { room.damage(A, D, 3, { kind: 'bullet', w: 5, dir: 0, x: A.x, y: A.y, nocrit: true }); run(room, 1); }, 2);
    by(() => { A.stunUntil = room.time + 0.3; run(room, 2); }, 3);
    by(() => tap(room, A, IN.SKILL2), 1);
    dressed(); A.in.bits = IN.RIGHT; run(room, 10); A.in.bits = 0; point(A, A.x + 100, A.y); tap(room, A, IN.SKILL); assert(A.wr && ev(D, 'mi').length === 1, '走路、學舌');
  });
  await test('穿到一半被打：中斷，皮還在；穿著時用皮的主人的速度走（自己的畫面也預測得到）', () => {
    setup(); kill(B, A); run(room, 1); tap(room, A, IN.SWAP); room.damage(A, D, 3, { kind: 'bullet', w: 5, dir: 0, x: A.x, y: A.y, nocrit: true });
    assert(!A.don && A.skin, '中斷');
    dressed(); near(A.snap.me.cm, B.chr.stats.speed / SW.stats.speed, 0.01, '速度倍率');
    const x0 = A.x; A.in.bits = IN.RIGHT; run(room, 30); A.in.bits = 0; near(A.x - x0, B.chr.stats.speed, 3, '一秒走多遠');
  });

  group('技能');
  await test('學舌：腳步和槍聲在準心那裡、附近的人都聽得到、不帶是誰放的；槍是場上真的有的', () => {
    setup({ d: 200 }); as(room, B, 'vampire'); point(A, A.x + 150, A.y); tap(room, A, IN.SKILL);
    const e = ev(D, 'mi')[0];
    assert(e && e[1] === 0 && Math.hypot(e[2] - (OX + 210), e[3] - OY) < 12 && WEAPONS[e[7]].id === 'nightfeast' && e[8] > 0, JSON.stringify(e));
    assert(!hunt(e.slice(0, 2), A.id, '', []).length && !ev(D, 'cs').length && !ev(D, 'wr').length && ev(A, 'wr', (x) => x[2] === 7).length === 1, '不帶是誰');
    assert(A.ccd[0] > room.time + 7, '冷卻');
  });
  await test('四足奔行：撞到第一個人停下，他倒地 0.5 秒', () => {
    setup({ b: 130 }); as(room, B, 't_tank17'); clearAll(room); tap(room, A, IN.SKILL2, 6); run(room, 4);
    assert(sxOf(D, B.id).topple && B.stunUntil > room.time && A.x < B.x, '撲倒：' + JSON.stringify(st(B).top));
    run(room, sec(0.5)); assert(!sxOf(D, B.id).topple && !B.topUntil, '站起來'); as(room, B, 'vampire');
  });
  await test('撕皮：沒有皮放不出來；附近的敵人往外逃 1.5 秒、不能操作，自己回復 30；穿著、收著都可以', () => {
    setup({ d: 120 }); tap(room, A, IN.SKILL3); assert(ev(A, 'cs', (e) => e[2] === 0).length === 1 && !A.ccd.some((t) => t > room.time), '沒有皮');
    dressed({ d: 120 }); A.hp = 50; const d0 = D.x - A.x; D.in.bits = IN.LEFT; tap(room, A, IN.SKILL3);
    assert(!A.wr && !A.skin && A.hp === 80 && D.charm && D.charm.flee && sxOf(A, D.id).flee && !sxOf(A, D.id).charm, '恐懼');
    assert(D.snap.me.fl > 1 && !D.snap.me.cz, '自己看得到還剩幾秒');
    const n = run(room, 60, () => !D.charm); near(n / TICK, 1.5, 0.15, '幾秒'); D.in.bits = 0;
    assert(D.x - A.x > d0 + 60, '往外逃：' + (D.x - A.x - d0));
  });
  await test('溫迪戈的「不屈」恐懼時間減半；Boss 不怕', () => {
    setup({ b: 90 }); as(room, B, 'wendigo'); room.applyFlee(B, A, 1.5, 0.9, room.time); near(B.charm.until - room.time, 0.75, 0.02, '不屈'); B.charm = null;
    B.bo = true; assert(!room.applyFlee(B, A, 1.5, 0.9, room.time), 'Boss'); B.bo = false; as(room, B, 'vampire');
  });

  group('偽裝有沒有洩漏');
  // 把 p 的編號換成 id（封包裡不會有別的數字剛好一樣）
  const renumber = (r, p, id) => { r.byId.delete(p.id); p.id = id; r.byId.set(id, p); r.rosterDirty = true; };
  await test('每一種事件：偽裝中的人的編號都換成化名（倒下、離開這一類除外）', () => {
    const r = mkRoom({ map: 'base' }), a = join(r, 'W'), b = join(r, 'V'); as(r, a, 'skinwalker'); renumber(r, a, 77777); run(r, 2);
    r.debug(a, { cmd: 'skin', c: 'lich', name: '假名', wear: 1 });
    // server/ 裡每一個送出去的事件名稱
    const names = new Set();
    for (const f of fs.readdirSync(path.join(__dirname, '../server')).filter((x) => x.endsWith('.js'))) for (const m of fs.readFileSync(path.join(__dirname, '../server', f), 'utf8').matchAll(/events\.push\(\[?'?\[?'([a-z0-9]{2,5})',/g)) names.add(m[1]);
    assert(names.size > 60, '找到幾種：' + names.size);
    const m = r.masked(b); let n = 0;
    for (const t of names) {
      if (Skin.EV[t] === null) continue;
      const at = Skin.EV[t] || [1], e = [t, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
      for (const i of at) e[i] = 77777;
      if (t === 'sd') e[2] = 0;
      const o = r.maskEvent(e, m); n++;
      assert(!hunt(o, 77777, '', []).length && hunt(e, 77777, '', []).length === at.length, t + '：' + JSON.stringify(o));
    }
    return n + ' 種事件';
  });
  await test('實戰：每一種角色的電腦圍著偽裝的人打，送給別人的封包裡找不到他的編號', () => {
    let packs = 0, worn = 0, found = {};
    const ids = CH.list.filter((c) => !c.npc && !c.retired && c.id.indexOf('t_') !== 0).map((c) => c.id);
    for (let g = 0; g < ids.length; g += 4) {
      const r = new Room('leak', { maxPlayers: 8, mode: 'ffa', map: 'base', hooks: {}, testHooks: true });
      const w = join(r, 'W', { loadout: Loadout.normalize({ c: 'skinwalker' }, { testChars: true }) }); renumber(r, w, 77777);
      const brains = [];
      for (let i = 0; i < 5; i++) { const q = join(r, '電腦' + i, { loadout: Loadout.normalize({ c: ids[(g + i) % ids.length] }, { testChars: true }) }); q.in = null; brains.push(new Bots.Bot(r, q, 'hard', Math.random)); }
      for (const b of brains) b.p.log = (m) => {
        if (!w.wr || (b.p.seen && b.p.seen.has(w.id))) return;               // V0.27：巫女的「森羅」看穿了他，收到真的編號是需求要的（別人有沒有外漏照查）
        if (r.ally(b.p, w)) return;      // 福爾圖娜和他結盟的那幾秒算隊友，隊友看得到真的是誰（V0.33）
        packs++;
        for (const at of hunt(m, 77777, '', [])) {
          if (/^\.ro\.\d+\.0$/.test(at)) continue;                         // 名單上他本人那一列（名單每個人都在）
          if (/^\.me\.pt\./.test(at)) continue;                             // 魔彈射手的契約記著愛人是誰（名單上的本人，沒有說他現在扮成誰）
          if (/^\.wr\.\d+\.7$/.test(at)) continue;                         // 別人穿著從他身上剝來的皮（第 7 欄 = 顏色照誰），和他現在扮成誰無關
          const x = /^\.e\.(\d+)\.(\d+)$/.exec(at), e = x ? m.e[+x[1]] : null;
          if (e && (Skin.EV[e[0]] === null || (e[0] === 'hit' && x[2] === '2') || e[0] === 'rc' || (e[0] === 'pct' && x[2] === '4'))) continue;      // 他先前丟出去的東西打到人（擊殺訊息本來就寫真名）、他上一條命留下的屍體被吸收
          found[at.replace(/\.\d+\./, '.*.') + (e ? ' ' + e[0] : '')] = 1;
        }
      };
      for (let i = 0; i < 900; i++) {
        for (const b of brains) b.tick();
        if (!w.alive) w.respawnAt = 0;
        else if (!w.wr && i % 3 === 0) { const v = brains[(i / 3) % 5].p; w.ccd[3] = 0; r.debug(w, { cmd: 'skin', of: v.id, wear: 1 }); }
        if (i % 40 === 0) { const v = brains[i / 40 % 5].p; if (v.alive) { w.x = v.x + 20; w.y = v.y; const s = map.circleBlocked(w.x, w.y, 5) ? r.freeSpot(w.x, w.y) : w; w.x = s.x; w.y = s.y; } }
        run(r, 1); if (w.wr) worn++;
      }
    }
    assert(!Object.keys(found).length, '洩漏在：' + Object.keys(found).join('、'));
    assert(worn > 1500 && packs > 5000, '要真的有在偽裝：' + worn + '、' + packs);
    return packs + ' 個封包、偽裝中 ' + worn + ' 個 tick';
  });

  finish();
})();
