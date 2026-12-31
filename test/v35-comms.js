'use strict';
/*
 * PIXEL ARENA - 夢魘的思維鏈、利害分析、隊友交流（V0.35）的測試
 *
 * 和 test/v32-bots.js 同一套做法：直接在這個行程裡開房間，亂數有種子，每次結果一樣。
 *   - 「內容只能是自己看到或推測的」：每一句話說出口的時候，拿說話的人自己的眼睛（look）逐欄核對；另外用「兩個世界」檢查——
 *     只有真人看不到的東西不同（對方真正的冷卻、血量、體力…），說出來的話要一字不差。
 *   - 「敵人看不到」：看伺服器真的送給每一位玩家的封包。
 *   - 勝率的正式數字用 node tools/bots.js team；這裡只跑少少的場數，看有沒有壞掉。
 *
 *   執行： npm run test:comms（COMMS_ONLY=名稱的一部分，可以用 | 隔開：只跑那幾項，拆開同時跑的時候用）
 */
const fs = require('fs'), path = require('path');
const { spawnSync } = require('child_process');
const H = require('./harness.js');
const { group, assert, near, finish, CFG, IN, ROOT } = H, ONLY = process.env.COMMS_ONLY ? new RegExp(process.env.COMMS_ONLY) : null, test = (name, fn) => (ONLY && !ONLY.test(name) ? Promise.resolve() : H.test(name, fn));
const CH = require('../shared/characters.js'), MODES = require('../shared/modes.js'), MAPS = require('../shared/maps.js'), W = require('../shared/weapons.js'), LINES = require('../shared/lines.js');
const Bots = require('../server/bots.js'), Levels = require('../server/botlevels.js'), { Radio, DELAY, GAP, QUIET, LATE, KEEP } = require('../server/radio.js');
const { Room } = require('../server/room.js'), { LocalServer } = require('../server/local.js'), { big } = require('../server/mind-chain.js');
const { Loadout } = W, SEC = CFG.TICK_RATE, J = JSON.stringify, CODE = LINES.CODE, KINDS = LINES.KINDS, WHY = LINES.WHY_CODE;
const src = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8'), bare = (f) => src(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
const official = CH.list.filter((c) => !c.test && !c.npc && !c.retired).map((c) => c.id), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const realRandom = Math.random;
const seeded = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
MAPS.byId.t_open35 = require('../shared/map.js').create({ id: 't_open35', name: '測試', theme: 'ruins', W: 60, H: 40, base: '.', build(h) { h.hollow(0, 0, 59, 39, '.'); for (let i = 0; i < 4; i++) h.spawn(4 + i * 3, 4); } });

/*
 * 一個世界。預設是偷禮物模式的房間（兩隊、不補位、地上沒有禮物），站在北街中央的空地 (OX, OY)；o.mode 可以換別的模式。
 * posts 記下每一句說出口的話 { t, p, m }；man = 照劇本走的真人，bot = 電腦。start() = 等開賽、把人放回原位
 */
const OX = 444, OY = 240;
function squad(seed, o) {
  const R = seeded(seed), w = { bots: [], men: [], log: {}, posts: [], hits: [], at: new Map(), on: null }; Math.random = R;
  const room = w.room = new Room('t', Object.assign({ testHooks: true, maxPlayers: 12, mode: 'heist', team: 0, critMode: 'off', hooks: {}, eventOpen: () => true }, o)); if (room.heist) room.heist.sync = () => {};
  const onInput = room.onInput.bind(room); room.onInput = (p, d) => { (w.log[p.name] || (w.log[p.name] = [])).push(d.slice(1).join()); return onInput(p, d); };
  const add = (name, c, x, y, aim, team) => {
    const p = room.addPlayer({ id: 's-' + name, emit(n, m) { if (n === 's' && p.tape) p.tape.push(JSON.parse(J(m))); } }, name, { loadout: Loadout.normalize({ c, t: 'frag', e: {} }, { testChars: true }), team: team || 0, fill: !!room.heist });
    if (room.heist) { p.fill = false; room.nb--; } w.at.set(p, [x, y, aim || 0]); return p;
  };
  const wire = () => { const r = room.radio; if (!r || r.taped) return; r.taped = true; const post = r.post.bind(r); r.post = (p, m) => { const id = post(p, m); if (id) { const q = { t: room.tick, p, m: Object.assign({}, m), id }; w.posts.push(q); if (w.said) w.said(q); } return id; }; };
  w.man = (name, c, x, y, team, script) => { const p = add(name, c, x, y, 0, team); w.men.push({ p, aim: 0, seq: 0, script: script || (() => 0) }); return p; };
  w.bot = (name, c, x, y, team, level) => { const p = add(name, c, x, y, 0, team), b = Levels.make(room, p, level || 'nightmare', R); w.bots.push(b); wire(); return b; };
  w.run = (n, each) => {
    Math.random = R;
    for (let i = 0; i < n; i++) {
      for (const b of w.bots) b.tick();
      for (const m of w.men) { const s = m.script(room.tick, m), a = Array.isArray(s) ? s : [s, m.aim, 100]; room.onInput(m.p, [++m.seq, a[0], a[1], a[2] === undefined ? 100 : a[2]]); }
      if (each && each(i) === true) return i;
      room.step(); wire();
      for (const e of room.events) { if (w.on) w.on(e); if (e[0] === 'hit') { w.hits.push([room.tick].concat(e)); const b = w.bots.find((q) => q.p.id === e[1]); if (b) b.hurt(e[2]); } }
      room.broadcast(); if (w.after) w.after(i);
    }
    return n;
  };
  w.put = (p, x, y, aim) => { room.debug(p, { cmd: 'tp', x, y, aim: aim || 0 }); };
  w.start = () => {
    for (let i = 0; i < 400 && room.match.state !== 1; i++) w.run(1); assert(room.match.state === 1, '沒有開賽'); if (room.heist) room.debug([...w.at.keys()][0], { cmd: 'heist', clear: 1, hold: 1 });
    for (const [p, [x, y, aim]] of w.at) { room.debug(p, { cmd: 'reset' }); w.put(p, x, y, aim); p.armor = 0; p.invulnUntil = 0; } w.run(8); w.posts.length = 0; w.hits.length = 0; return w;
  };
  // 真人（或任何人）說一句話：現在自己在哪裡、血多少照實填
  w.talk = (p, id, m) => room.radio.post(p, Object.assign({ k: CODE[id], sure: 1, mx: p.x, my: p.y, hp: Math.round(100 * p.hp / p.maxHp), n: 1 }, m));
  w.said1 = (b, id) => w.posts.filter((q) => q.p === b.p && (!id || q.m.k === CODE[id]));
  return w;
}
const firstDiff = (a, b) => { for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return i; return a.length === b.length ? -1 : Math.min(a.length, b.length); };
const solo = (seed, o, join) => {
  const R = seeded(seed); Math.random = R; const srv = new LocalServer(Object.assign({ defer: (f) => f(), rnd: R, event: 'on', bots: 5 }, o)), sock = srv.socket(); let res = null;
  sock.on('connect', () => sock.emit('join', Object.assign({ name: '真人', loadout: { c: 'vampire', t: 'frag', e: {} } }, join), (r) => { res = r; })); sock.connect(); srv.res = res; return srv;
};
// 三對三：兩隊都是夢魘，各站一邊；humans = 兩隊各多一個站著不動的真人（看他收到什麼）
function match(seed, casts, humans, o) {
  const w = squad(seed, o); for (const t of [0, 1]) casts[t].forEach((c, i) => w.bot('AB'[t] + i, c, OX + (t ? 150 : -150), OY - 40 + i * 40, t));
  if (humans) { w.h = [0, 1].map((t) => { const p = w.man('真人' + t, 'vampire', OX + (t ? 210 : -210), OY, t); p.tape = []; return p; }); } return w.start();
}

(async () => {
  console.log('PIXEL ARENA 夢魘的思維鏈與隊友交流測試');

  group('文字');
  await test('十一種訊息都有，照需求的寫法；每一句（連同原因、猜的加「好像」）都不超過 10 個字', async () => {
    const want = '發現敵人／需要支援／集火他／我要開大／技能好了／他的招交掉了／撤退／我斷後／你先走／收到／做不到'.split('／');
    assert(KINDS.slice(1, 12).map((k) => k.saw).join('／') === want.join('／'), KINDS.slice(1, 12).map((k) => k.saw).join('／'));      // 第 12 種起是 V0.38 的呼叫和戰術（test/v38-tactics.js）
    let most = '';
    KINDS.forEach((K, k) => { if (!K) return; for (const sure of [0, 1]) for (let why = 0; why < LINES.WHY.length; why++) { if (why && K.id !== 'no') continue; const s = LINES.text(k, sure, why); assert(s && [...s].length <= LINES.MAX && !/undefined|null/.test(s), `「${s}」太長或是空的`); if (!sure) assert(s.includes('好像'), `猜的沒有加「好像」：${s}`); if ([...s].length > [...most].length) most = s; } assert(K.u >= 1 && K.u <= 5 && K.life > 0 && LINES.CODE[K.id] === k && (!K.mark || LINES.MARKS.includes(K.mark)), J(K)); });
    assert(LINES.WHY.length === LINES.WHY_ID.length && LINES.GAP === 3 && LINES.MAX === 10, '原因的代號'); return `最長的一句：「${most}」`;
  });
  await test('文字和邏輯分開：伺服器的程式裡沒有任何一句話的文字，送出去的只有代號和數字；角色自己的說法換得上去', async () => {
    const all = KINDS.slice(1).flatMap((k) => [k.saw, k.guess]).filter(Boolean).concat(LINES.WHY.filter(Boolean));
    for (const f of fs.readdirSync(path.join(ROOT, 'server'))) if (/\.js$/.test(f)) { const code = bare('server/' + f); for (const s of all) assert(!code.includes("'" + s + "'") && !code.includes('「' + s + '」'), `${f} 裡寫了「${s}」`); }
    assert(Object.keys(LINES.VOICE).sort().join() === 'conductor,hound', '有自己的說法的只有樂團指揮（V0.47）和獵犬（V0.64）'); for (const who in LINES.VOICE) for (const k in LINES.VOICE[who]) { assert(CODE[k], '沒有這一種話：' + k); for (const s of [LINES.text(CODE[k], 1, 0, who), LINES.text(CODE[k], 0, 0, who)]) assert(s && [...s].length <= LINES.MAX, who + ' 的「' + s + '」太長'); } LINES.VOICE.vampire = { spot: { saw: '測試甲', guess: '好像測試乙' } };
    try { assert(LINES.text(CODE.spot, 1, 0, 'vampire') === '測試甲' && LINES.text(CODE.spot, 0, 0, 'vampire') === '好像測試乙' && LINES.text(CODE.help, 1, 0, 'vampire') === '需要支援' && LINES.text(CODE.spot, 1, 0, 'lich') === '發現敵人', '套不上去'); } finally { delete LINES.VOICE.vampire; }
  });

  group('線路：延遲、過期、誰聽得到');
  await test('說出來大約 0.2 秒之後隊友才聽到；敵人從頭到尾沒有；倒下的人不能說、但是聽得到', async () => {
    const w = squad(1), a = w.bot('A', 'vampire', OX, OY, 0), b = w.bot('B', 'wendigo', OX + 60, OY + 40, 0), e = w.bot('E', 'lich', 900, 600, 1), m = w.man('隊友', 'lich', OX + 30, OY - 30, 0); w.start();
    const t0 = w.room.tick; assert(w.talk(m, 'spot', { who: e.p.id, x: 700, y: 300 }) > 0, '說不出去'); const got = {};
    w.after = () => { for (const q of [a, b, e]) if (q.mind.look.mail.some((s) => s.from === m.id) && !got[q.p.name]) got[q.p.name] = w.room.tick - t0; }; w.run(20); const s = (n) => n / SEC;
    assert(got.A >= DELAY && got.A <= DELAY + 2 && got.B >= DELAY && got.B <= DELAY + 2, '隊友幾刻後聽到：' + J(got)); assert(!got.E && !w.room.radio.ears.get(e.p).box.length, '敵人聽到了'); near(s(DELAY), 0.2, 0.01, '延遲');
    b.p.hp = 0; w.room.damage(b.p, e.p, 999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: b.p.x, y: b.p.y }); assert(!b.p.alive, '沒有倒下'); assert(w.room.radio.post(b.p, { k: CODE.help, sure: 1 }) === 0, '倒下還能說話');
    w.talk(m, 'spot', { who: e.p.id, x: 710, y: 300 }); w.run(12); assert(b.mind.tm.log.some((q) => q.dir === 'in' && q.from === m.id), '倒下的人聽不到'); return `隊友在 ${got.A}、${got.B} 刻後聽到`;
  });
  await test('一句話只帶得走規定的那幾個數字：文字、物件、多塞的欄位都送不出去；每個人拿到自己的一份', async () => {
    const w = squad(2), a = w.bot('A', 'vampire', OX, OY, 0), b = w.bot('B', 'vampire', OX + 50, OY, 0), m = w.man('隊友', 'lich', OX + 30, OY - 30, 0); w.start(); const box = (q) => w.room.radio.ears.get(q.p).box;
    box(a).length = box(b).length = 0; w.talk(m, 'spent', { who: 3, uid: 2, cd: 1.234567, name: '秘密', real: { hp: 3 }, ccd: [1, 2], x: NaN, y: Infinity, skin: 7 }); const q = box(a)[box(a).length - 1], r = box(b)[box(b).length - 1];
    assert(q && Object.keys(q).every((k) => ['id', 'from', 't', 'k', 'sure'].concat(KEEP).includes(k)) && Object.values(q).every((v) => typeof v === 'number' && Number.isFinite(v)), J(q)); assert(q.cd === 1.23 && q.x === undefined && q.skin === undefined, J(q)); assert(q !== r && J(q) === J(r), '兩個人拿到同一個物件');
    assert(w.room.radio.post(m, { k: 9999 }) === 0 && w.room.radio.post(m, null) === 0, '不認得的話也送出去了');
  });
  await test('畫面上每個人 3 秒最多一句，最急的先；急的最多等 1 秒（再晚就是過去的事了），不急的離上一句 6 秒以上才顯示；說的那個人已經倒下就不顯示', async () => {
    const w = squad(3); w.bot('A', 'vampire', 900, 600, 0); const m = w.man('隊友', 'lich', OX + 30, OY - 30, 0), v = w.man('看的人', 'lich', OX, OY, 0), x = w.man('倒下的', 'lich', 120, 600, 0); v.tape = []; w.start(); v.tape.length = 0;
    const t0 = w.room.tick, P = (id, o) => w.talk(m, id, Object.assign({ who: 0, x: 1, y: 1 }, o)); assert(GAP === 90 && QUIET === 180 && LATE === 30, [GAP, QUIET, LATE].join());
    for (let i = 0; i < 16 * SEC; i++) {
      if (i === 0) { P('ready', { uid: 1 }); P('spot'); P('help'); } if (i === 20) P('go'); if (i === 70) P('back'); if (i >= 100 && i < 300 && i % 20 === 0) P('spot', { x: i });
      if (i === 379) { x.armor = 0; x.invulnUntil = 0; w.room.damage(x, m, 999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: x.x, y: x.y, self: true }); if (x.alive) { x.alive = false; x.respawnAt = w.room.time + 5; } } if (i === 380) P('go', { who: x.id }); if (i === 420) P('go', { who: v.id }); w.run(1);
    }
    const rows = v.tape.flatMap((s) => (s.rd || []).filter((r) => r[0] === m.id).map((r) => [s.t - t0, KINDS[r[1]].id, r[4]])), at = rows.map((r) => r[0]), txt = J(rows);
    assert(rows.map((r) => r[1]).join() === 'help,back,spot,go' && at[0] <= 2, '應該是：急的先 → 等不到一秒的撤退 → 隔很久的發現敵人 → 你先走：' + txt);
    assert(at[1] - at[0] >= GAP && at[1] <= 100, '急的等超過 1 秒：' + txt); assert(at[2] - at[1] >= QUIET && at[2] - rows[2][2] <= 20, '不急的太密、或補說了很久以前的：' + txt); assert(at[3] >= 420, '對已經倒下的人說了：' + txt); return txt;
  });
  await test('敵人看不到：三對三打 60 秒，兩隊的真人收到的每一個封包，說話的都是自己隊友；同一隊沒有別人的時候連這一欄都沒有', async () => {
    const w = match(4, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'succubus']], true); for (const p of w.h) p.tape.length = 0; w.run(60 * SEC); let n = [0, 0];
    w.h.forEach((p, t) => { for (const s of p.tape) { assert(Array.isArray(s.rd), '隊上有夢魘卻沒有 rd'); for (const r of s.rd) { const q = w.room.byId.get(r[0]); assert(q && q.team === t && q !== p, `第 ${t} 隊收到 ${q && q.name} 說的話`); assert((r.length === 9 || r.length === 10) && r.every((v) => typeof v === 'number'), J(r)); n[t]++; } } });
    assert(n[0] > 5 && n[1] > 5, '說太少：' + n); const has = (o) => { const v = squad(5, o); if (o.lv) v.bot('A', 'vampire', 300, 300, 0, o.lv); const h = v.man('人', 'lich', 340, 300, 0); h.tape = []; v.man('敵', 'lich', 700, 300, 1); v.run(60); return h.tape.some((s) => 'rd' in s); };
    assert(has({ lv: 'hard' }), 'V0.42 起，隊友是別的電腦、真人也有這一欄（隊長的指令、標記要看得到）'); assert(!has({}), '同一隊沒有別人也送了 rd'); assert(!has({ mode: 'ffa', map: 't_open35', lv: 'nightmare' }), '自由混戰也送了 rd'); assert(has({ mode: 'zombie', map: 't_open35', lv: 'nightmare' }) && has({ mode: 'boss', map: 't_open35', lv: 'nightmare' }), '喪屍、Boss 模式應該要有'); return `兩隊各顯示 ${n.join('、')} 句`;
  });
  await test('沒有隊友的模式不能私下傳訊息：混戰裡夢魘不會自己開口（只有 V0.42 的公開短句說得出去）；簡單、普通、困難、蛆蛆不會說話', async () => {
    for (const mode of ['ffa', 'timed', 'melee', 'highdmg']) { const w = squad(6, { mode, map: 't_open35' }); for (let i = 0; i < 4; i++) w.bot('n' + i, official[i], 300 + i * 90, 300, 0); w.run(20 * SEC); assert(!w.posts.length && !w.room.radio.on && w.bots.every((b) => !b.mind.tm.on && !b.stats.errors), mode + ' 說了 ' + w.posts.length + ' 句'); }
    for (const lv of ['maggot', 'easy', 'normal', 'hard']) { const w = squad(7); for (let i = 0; i < 4; i++) w.bot('n' + i, official[i], OX - 60 + i * 60, OY, i % 2, lv); w.run(10 * SEC); assert(!w.posts.length && w.room.radio.ears.size === 0, lv + ' 說話了'); }
    const w = squad(8), a = w.bot('A', 'vampire', OX, OY, 0); w.bot('B', 'lich', OX + 60, OY, 0); w.man('敵', 'lich', 900, 600, 1); w.start(); assert(w.room.radio.ears.has(a.p), '沒有加入'); Levels.make(w.room, a.p, 'hard', seeded(1)); assert(!w.room.radio.ears.has(a.p), '換成困難之後還在線路上'); Levels.make(w.room, a.p, 'nightmare', seeded(1)); assert(w.room.radio.ears.has(a.p) && w.room.radio.mouths.has(a.p), '換回夢魘沒有接上'); Levels.make(w.room, a.p, 'maggot', seeded(1)); assert(!w.room.radio.ears.has(a.p) && !w.room.radio.mouths.has(a.p), '換成蛆蛆之後還在線路上');
  });

  group('內容：只能是自己看到或推測的，而且是真話');
  // 每一句話說出口的時候，拿說話的人自己的眼睛核對（這一刻或前幾刻的樣子）
  const honest = (w, q, past) => {
    const b = w.bots.find((x) => x.p === q.p), L = b.mind.look, m = q.m, id = KINDS[m.k].id, T = b.mind.tm, now = L.now, P0 = past.get(b.p), tr = L.tracks.get(m.who);
    if (!P0.some((s) => Math.hypot(s.x - m.mx, s.y - m.my) < 1.5 && s.hp === m.hp)) return '自己的位置或血量不對'; if (m.who && !L.roster[m.who] && id !== 'help') return '說了一個名單上看不到的編號 ' + m.who;
    if (['spot', 'focus', 'help', 'back', 'ult'].includes(id) && m.sure && m.who && id !== 'help' && id !== 'back' && (!tr || now - tr.t > 1.5 || Math.hypot(tr.x - m.x, tr.y - m.y) > 60 + 0.2 * Math.hypot(tr.vx || 0, tr.vy || 0) + (tr.fl & CFG.FL.DASH ? 50 : 0))) return `說看到 ${m.who} 在 ${Math.round(m.x)},${Math.round(m.y)}，自己的眼睛沒有看到`;
    if (id === 'spot' && !m.sure && !L.heard.some((h) => now - h.t < 2 && Math.hypot(h.x - m.x, h.y - m.y) < 2)) return '猜的位置沒有根據（沒有聽到聲音）';
    if (id === 'spent' && m.sure) { const k = CH.skillByUid(tr && tr.c, m.uid), at = k && tr.casts[k.cdUid]; if (at === undefined || Math.abs(now - at - m.cd) > 0.35) return '說他交了招，自己卻沒有看過'; }
    if (id === 'ready') { const k = CH.skillByUid(b.p.chr, m.uid); if (!k || b.p.ccd[k.cdUid] > w.room.time + 0.2) return '說技能好了，其實還沒好'; }
    if (id === 'no' && !m.why) return '做不到卻沒有說原因'; if (id === 'ok' && m.re === CODE.help && !(T.duty && T.duty.who === m.who) && !(T.cover && T.cover.who === m.who)) return '說了收到，卻沒有打算去'; return '';
  };
  await test('三對三的每一句話逐欄核對：對象、位置、交掉的招、自己的血量和冷卻，都和說話的人自己看到的一樣；猜的一定有聽到聲音', async () => {
    const teams = [[['vampire', 'lich', 'dullahan'], ['wendigo', 'succubus', 'marksman']], [['miko', 'fortuna', 'yulefiend'], ['skinwalker', 'vampire', 'lich']]], n = {}; let total = 0;
    for (let g = 0; g < 4; g++) {
      const w = match(20 + g, teams[g % 2]), past = new Map(); w.after = () => { for (const b of w.bots) { const l = past.get(b.p) || []; l.push({ x: b.p.x, y: b.p.y, hp: Math.round(100 * b.p.hp / b.p.maxHp) }); if (l.length > 12) l.shift(); past.set(b.p, l); } }; w.run(12); w.said = (q) => { const id = KINDS[q.m.k].id, bad = honest(w, q, past); assert(!bad, `${q.p.name} 說「${LINES.text(q.m.k, q.m.sure, q.m.why)}」：${bad} ${J(q.m)}`); n[id + (q.m.sure ? '' : '（猜）')] = (n[id + (q.m.sure ? '' : '（猜）')] || 0) + 1; total++; }; w.run(50 * SEC); assert(w.bots.every((b) => !b.stats.errors), String((w.bots.find((b) => b.lastError) || {}).lastError)); }
    for (const k of ['spot', 'help', 'focus', 'spent', 'ok', 'no', 'ready']) assert(n[k] > 0, '一次都沒有說：' + k); assert(total > 200, '太少：' + total); return `核對了 ${total} 句：` + Object.keys(n).map((k) => k + ' ' + n[k]).join('、');
  });
  await test('兩個世界：對方真正的冷卻、體力、護甲、投擲物、血條同一格裡的血量不同，說出來的話一字不差', async () => {
    const secrets = { 冷卻: (q) => { for (let i = 0; i < q.ccd.length; i++) q.ccd[i] = 9999; }, 體力: (q) => { q.st = 5; }, 護甲: (q) => { q.armor = 60; }, 投擲物: (q) => { q.thr.n = 0; }, 血量: (q) => { q.hp = q.maxHp * 0.97; } }; let n = 0;
    for (const [ca, cb, seed] of [['wendigo', 'vampire', 31], ['lich', 'dullahan', 32], ['miko', 'lich', 33]]) {
      const run = (hand) => { const w = squad(seed); w.a = w.bot('A', ca, OX - 90, OY, 0); w.a2 = w.bot('A2', 'vampire', OX - 330, OY + 150, 0); w.b = w.man('乙', cb, OX + 70, OY, 1, (t) => [IN.UP, IN.DOWN, IN.DOWN | IN.LEFT, IN.RIGHT][Math.floor(t / 17) % 4]); w.start(); if (hand) hand(w.b); w.run(10 * SEC, () => w.hits.length > 0); return w; }, a = run(null), A = a.posts.map((q) => q.p.name + J(q.m));
      for (const k in secrets) { const b = run(secrets[k]), B = b.posts.map((q) => q.p.name + J(q.m)), end = Math.min(a.room.tick, b.room.tick) - 1, cut = (w, l) => l.filter((_, i) => w.posts[i].t < end); const x = cut(a, A), y = cut(b, B); assert(firstDiff(x, y) < 0, `${ca} 對 ${cb}：只有對方的${k}不同，第 ${firstDiff(x, y)} 句就不一樣了`); n += x.length; }
    }
    assert(n > 20, '說太少，沒有比到：' + n); return '共比了 ' + n + ' 句';
  });
  await test('被騙的推測照樣傳出去：把穿著皮的皮行者當成那個人說給隊友聽，真的編號、真的角色從頭到尾沒有出現', async () => {
    const w = squad(42), a = w.bot('A', 'wendigo', OX - 100, OY, 0), a2 = w.bot('A2', 'vampire', 80, 600, 0), sk = w.man('真皮', 'skinwalker', OX + 60, OY, 1, (t) => [IN.UP, IN.DOWN][Math.floor(t / 30) % 2]), own = w.man('原主', 'lich', 1000, 640, 1); w.start();
    w.room.debug(sk, { cmd: 'skin', of: own.id, wear: 1, left: 60 }); w.run(6); assert(sk.wr, '沒有穿上'); const al = sk.wr.alias; w.posts.length = 0; w.run(6 * SEC, () => { sk.hp = sk.maxHp; return !sk.wr || w.posts.some((q) => q.p === a.p && q.m.who === al) && w.room.tick % 30 === 0; }); const said = w.posts.filter((q) => q.p === a.p && q.m.who === al), leak = w.posts.filter((q) => q.m.who === sk.id);
    assert(said.length > 0 && !leak.length, `說了化名 ${said.length} 次、真的編號 ${leak.length} 次`); assert(a.mind.look.roster[al].c.id === 'lich' && a.mind.look.roster[al].name === '原主', '說話的人看到的樣子'); const q = a2.mind.tm.intel[al] || a2.mind.tm.log.find((s) => s.who === al); assert(q, '隊友沒有收到這個（被騙的）消息'); return `「${LINES.text(said[0].m.k, said[0].m.sure)}」：${a.mind.look.roster[al].name}（${a.mind.look.roster[al].c.name}）`;
  });

  group('聽到之後：納入判斷、可以不同意、不重複做同一件事');
  await test('隊友需要支援：近的人說「收到」並且真的走過去；血太少、太遠、背著禮物、手上的事更划算的人說「做不到」和原因', async () => {
    const ask = (o) => { const w = squad(o.seed || 51), a = w.bot('A', 'vampire', o.x || OX - 20, o.y || OY, 0), m = w.man('隊友', 'lich', o.mx || OX + 120, o.my || OY, 0), e = w.man('敵', 'wendigo', (o.mx || OX + 120) + 50, (o.my || OY) + 10, 1); w.start(); if (o.hp) a.p.hp = a.p.maxHp * o.hp; if (o.bag) w.room.debug(a.p, { cmd: 'heist', bag: o.bag }); w.run(4); m.hp = m.maxHp * 0.5; const d0 = dist(a.p, m); w.talk(m, 'help', { who: e.id, x: m.x, y: m.y, n: 1, pts: o.pts === undefined ? 3 : o.pts }); w.run(o.t || 45, () => { m.hp = m.maxHp * 0.5; }); const r = w.posts.find((q) => q.p === a.p && (q.m.k === CODE.ok || q.m.k === CODE.no) && q.m.re === CODE.help); return { w, a, m, r, moved: d0 - dist(a.p, m) }; };
    const y = ask({}); assert(y.r && y.r.m.k === CODE.ok && y.moved > 40, `近的：${y.r && LINES.text(y.r.m.k, 1, y.r.m.why)}、靠近了 ${Math.round(y.moved)} px`); const log = y.a.mind.tm.log.find((q) => q.dir === 'in' && q.k === CODE.help); assert(log && log.yes === true, '沒有記下照做'); assert(y.a.mind.ch.log.some((c) => c.saw.some((s) => s[0] === 'told' && s[1] === y.m.id)), '沒有寫進思維鏈');
    const no = { hp: ask({ hp: 0.2 }), far: ask({ x: 1030, y: 640, mx: 90, my: 170, seed: 52 }), gift: ask({ bag: [1, 3] }), goal: ask({ pts: 0, x: OX - 60 }), late: ask({ x: OX - 310 }) }; for (const k in no) { const q = no[k]; assert(q.r && q.r.m.k === CODE.no && LINES.WHY_ID[q.r.m.why] === (k === 'late' ? 'far' : k), `${k}：${q.r ? LINES.text(q.r.m.k, 1, q.r.m.why) : '沒有回答'}`); assert(q.a.mind.tm.log.some((s) => s.dir === 'in' && s.yes === false && s.no === q.r.m.why), '原因沒有記下來'); }      // late：偷禮物模式走兩秒半以上就來不及了
    return Object.values(no).map((q) => LINES.text(q.r.m.k, 1, q.r.m.why)).join('、');
  });
  await test('兩個隊友都聽到同一聲求救、敵人只有一個：近的那個去，另一個說「有人去了」留在原本的事情上', async () => {
    // 遠的那個隨機分到「顧禮物」的時候會說「先顧禮物」（也是對的，大約一半）：換幾個種子，至少要有兩次說「有人去了」
    let took = 0; for (let g = 0; g < 8; g++) { const w = squad(87 + g), a = w.bot('A', 'vampire', OX + 70, OY, 0), b = w.bot('B', 'dullahan', OX - 60, OY + 20, 0), m = w.man('隊友', 'lich', OX + 190, OY, 0), e = w.man('敵', 'lich', OX + 330, OY + 10, 1); w.start(); m.hp = m.maxHp * 0.5; w.talk(m, 'help', { who: e.id, x: m.x, y: m.y, n: 1, pts: 6 }); w.run(40, () => { m.hp = m.maxHp * 0.5; });
    const r = (q) => w.posts.find((s) => s.p === q.p && s.m.re === CODE.help), x = r(a), y = r(b); assert(x && x.m.k === CODE.ok, 'A：' + J(x && x.m)); assert(y && y.m.k === CODE.no && (y.m.why === WHY.taken || y.m.why === 12), 'B：' + J(y && y.m)); assert(!b.mind.tm.duty, 'B 還是要去'); if (y.m.why === WHY.taken) took++; } assert(took >= 2, '說「有人去了」的只有 ' + took); return `八次裡「有人去了」${took}、「先顧禮物」${8 - took}`;
  });
  await test('求救的人還沒等到回答就倒下了：不回答、不過去、也不說要幫他斷後', async () => {
    const w = squad(54), a = w.bot('A', 'vampire', OX + 70, OY, 0); w.man('近的', 'wendigo', OX + 150, OY + 20, 0); const m = w.man('隊友', 'lich', OX + 190, OY, 0), e = w.man('敵', 'lich', OX + 330, OY + 10, 1); w.start(); m.hp = m.maxHp * 0.3; w.run(4, () => { m.hp = m.maxHp * 0.3; });
    w.talk(m, 'help', { who: e.id, x: m.x, y: m.y, n: 1, pts: 6 }); w.run(9); assert(a.mind.tm.later.length === 1, '應該在等近的那個先回答'); m.armor = 0; w.room.damage(m, e, 999, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: m.x, y: m.y }); assert(!m.alive, '沒有倒下'); w.run(40);
    assert(!w.posts.some((q) => q.p === a.p && (q.m.re === CODE.help || q.m.k === CODE.rear)), '對倒下的人說：' + J(w.posts.filter((q) => q.p === a.p).map((q) => KINDS[q.m.k].id))); assert(!a.mind.tm.duty && a.mind.plan.id !== 'aid', '還是要去');
  });
  await test('說出口的都還是真的：「我要開大」說的那一刻正要放；喊完集火又改照別人喊的，就不會再喊自己那一個', async () => {
    let n = 0, cast = 0, late = 0; for (let s = 0; s < 8; s++) { const w = match(90 + s, [['lich', 'yulefiend', 'succubus'], ['miko', 'vampire', 'fortuna']]), cs = []; w.on = (e) => { if (e[0] === 'cs') cs.push([w.room.tick, e[1], e[2], e[5]]); }; w.run(40 * SEC); for (const q of w.posts) if (q.m.k === CODE.ult && q.t < w.room.tick - 20) { n++; const c = cs.filter((r) => r[1] === q.p.id && r[3] === q.m.uid && Math.abs(r[0] - q.t) <= 16), out = c.find((r) => r[2] !== 5); if (c.length) cast++; if (out && out[0] < q.t - 6) late++; } }      // 5 = 開始蓄力，還沒放出來
    assert(n >= 6 && cast >= n * 0.9 && late === 0, `說了 ${n} 次，真的放了 ${cast} 次，放出來 0.2 秒以後才說 ${late} 次`);
    const w = match(99, [['lich', 'wendigo', 'vampire'], ['dullahan', 'miko', 'succubus']]), M = w.bots[0].mind, T = M.tm, [x, y] = w.bots.filter((b) => b.p.team === 1).map((b) => b.p.id); w.run(5); T.focus = { who: x, by: M.look.me.id }; assert(M.stillSo('focus', { who: x }) && !M.stillSo('focus', { who: y }), '自己喊的'); T.focus = { who: x, by: w.bots[1].p.id }; assert(!M.stillSo('focus', { who: x }), '已經照別人的了'); return `${n} 次「我要開大」，${cast} 次真的放出來（其他是中途被打斷），沒有一次放出來 0.2 秒以後才說`;
  });
  await test('聽來的「他的招交掉了」：敵方福爾圖娜放修正就不算數（哪一刻放都不會漏），自己這一隊的不影響；新的一回合全部重來', async () => {
    const w = squad(73), a = w.bot('A', 'vampire', OX, OY, 0), m = w.man('隊友', 'fortuna', OX - 40, OY, 0), e = w.man('敵', 'fortuna', OX + 90, OY, 1); let send = null; const bc = w.room.broadcast.bind(w.room); w.room.broadcast = () => { if (send) { w.room.events.push(send); send = null; } bc(); }; w.start(); const T = a.mind.tm, keep = () => { e.hp = e.maxHp; w.put(e, OX + 90, OY); };
    for (let i = 0; i < 12; i++) { T.told = { 9: { 1: 5 } }; send = ['amd', m.id, m.x, m.y]; w.run(12, keep); assert(T.told[9], '自己人的修正也清掉了'); send = ['amd', e.id, e.x, e.y]; w.run(12 + i, keep); assert(!T.told[9], `第 ${i + 1} 次漏掉了`); }
    T.told = { 9: { 1: 5 } }; T.intel = { 9: { t: 1 } }; a.mind.startTeam(); assert(T.told[9], '倒下的時候不用忘記'); a.mind.look.round++; a.mind.startTeam(); assert(!T.told[9] && !T.intel[9], '新的一回合還記得上一回合的');
  });
  await test('誰站前面：看實際剩多少血（杜拉罕九成比滿血的巫妖多），不是看血條剩幾成', async () => {
    const w = squad(74), a = w.bot('A', 'miko', OX, OY, 0), e = w.man('敵', 'lich', OX + 90, OY, 1); w.start(); const M = a.mind, now = M.look.now; a.p.hp = 40; w.run(4); const o = (id, c, hpf) => { M.tm.heard[id] = { x: OX, y: OY, hpf, t: M.look.now }; return { id, c: CH.get(c), x: OX + 20, y: OY, hpf, k: null, seen: true }; }, g = M.foes.get(e.id);
    const j = M.share(g, [o(71, 'lich', 1), o(72, 'dullahan', 0.9)], now), left = [71, 72, a.p.id].filter((id) => id !== j.cc); assert(j.tank === (left.includes(72) ? 72 : 71), J(j)); const v = M.share(g, [o(71, 'marksman', 1), o(72, 'wendigo', 0.8)], now); assert(v.tank === 72 || v.cc === 72, J(v)); return J(j);
  });
  await test('喊集火的時候同時分工：誰先控制、誰承受傷害、誰留著救人是三個不同的人，聽到的人照著自己的那一份做', async () => {
    let n = 0, roles = 0; for (let s = 0; s < 6; s++) { const w = match(60 + s, [['lich', 'wendigo', 'vampire'], ['dullahan', 'miko', 'succubus']]); w.run(25 * SEC, () => { for (const b of w.bots) { const T = b.mind.tm, F = T.focus; if (F) { const want = F.cc === b.p.id ? 'cc' : F.tank === b.p.id ? 'tank' : F.save === b.p.id ? 'save' : ''; assert(T.role === want, `${b.p.name} 的工作是「${T.role}」，講好的是「${want}」`); if (want) roles++; } } });
      for (const q of w.posts) if (q.m.k === CODE.focus) { const j = [q.m.cc, q.m.tank, q.m.save].filter(Boolean); assert(new Set(j).size === j.length, '同一個人做兩件事：' + J(q.m)); for (const id of j) assert(w.room.byId.get(id).team === q.p.team, '分工給敵人'); if (j.length === 3) n++; } } assert(n > 5 && roles > 100, `三個人都分到工作的有 ${n} 次`); return `${n} 次集火三個人都有各自的工作`;
  });
  await test('不同意撤退：打得贏的人回答「還能打」，不會跟著跑；打不贏的人跟著退', async () => {
    const run = (strong) => { const w = squad(70), a = w.bot('A', 'wendigo', OX - 40, OY, 0), m = w.man('隊友', 'lich', OX - 120, OY + 20, 0), e = w.man('敵', 'lich', OX + 60, OY, 1); if (!strong) { w.bot('E2', 'vampire', OX + 90, OY + 30, 1); w.bot('E3', 'dullahan', OX + 90, OY - 30, 1); } w.start(); e.hp = strong ? e.maxHp * 0.35 : e.maxHp; a.p.hp = a.p.maxHp * (strong ? 1 : 0.35); w.run(6); w.talk(m, 'back', { who: e.id, x: 100, y: 368 }); w.run(14, () => { e.hp = strong ? e.maxHp * 0.35 : e.maxHp; }); return { v: a.mind.tm.log.find((q) => q.dir === 'in' && q.k === CODE.back), a }; };
    const y = run(true), n = run(false); assert(y.v && y.v.yes === false && y.v.no === WHY.fine, '打得贏：' + J(y.v)); assert(n.v && n.v.yes === true, '打不贏：' + J(n.v));
    { const w = squad(75), a = w.bot('A', 'wendigo', OX - 10, OY, 0), m = w.man('隊友', 'lich', OX - 90, OY + 20, 0), e = w.man('敵', 'lich', OX + 30, OY, 1), keep = () => { e.hp = 6; e.invulnUntil = 0; }; w.start(); a.p.hp = a.p.maxHp * 0.5; keep(); let hit = 0; const M = a.mind; M.ch.kill = false; w.run(3, keep); M.ch.kill = true; M.look.mail.length = 0; const v = (() => { const T = M.tm; T.log.length = 0; M.look.mail.push({ id: 1, from: m.id, t: w.room.tick - 6, k: CODE.back, sure: 1, who: e.id, x: 100, y: 368, n: 1, hp: 50, mx: m.x, my: m.y }); M.hear(M.look.now); return T.log.find((q) => q.dir === 'in'); })(); assert(v && v.yes === false && v.no === WHY.better, '眼前這個馬上收得掉：' + J(v) + hit); }
  });
  await test('聽來的消息會過期：隊友看到的敵人幾秒後不再採用，隊友的位置也是；敵人交掉的招納入對他冷卻的推算', async () => {
    const w = squad(71), a = w.bot('A', 'vampire', OX - 160, OY, 0), m = w.man('隊友', 'lich', 900, 600, 0), e = w.man('敵', 'dullahan', OX - 10, OY, 1); w.start(); const M = a.mind, k = CH.skillOfKind(CH.get('dullahan'), 'dash'), f = () => M.foes.get(e.id); w.run(4); assert(f() && M.foeCd(f(), k) === 0, '還沒看過他出招');
    w.talk(m, 'spent', { who: e.id, uid: k.uid, cd: 1, x: e.x, y: e.y }); w.talk(m, 'spot', { who: 77, x: 700, y: 500 }); w.run(9); near(M.foeCd(f(), k), k.cooldown - 1.3, 0.35, '聽說之後的推算'); assert(M.tm.intel[77] && M.knownMates(M.look.now).some((o) => o.id === m.id), '沒有記下來');
    w.run(6 * SEC, () => { a.p.hp = a.p.maxHp; e.hp = e.maxHp; }); assert(!M.tm.intel[77] || M.look.now - M.tm.intel[77].t > 5, '過期的消息還在用'); assert(!M.knownMates(M.look.now).some((o) => o.id === m.id), '過期的位置還在用');
  });

  group('思維鏈：六個步驟、至少三個選擇、讀得懂');
  await test('每一次重要的決定都有六步的記錄：看到、推測、至少三個選擇、各自的利害、決定和改變主意的條件、事後檢查；全部換得成文字', async () => {
    let n = 0, done = 0; const picks = new Set(), trigs = new Set();
    for (const [mode, seed] of [['ffa', 80], ['heist', 81], ['zombie', 82], ['boss', 83]]) {
      const s = solo(seed, { level: 'nightmare', mate: 'nightmare', bots: 7 }, { mode, boss: 'boss_brandmgr' }), B = s.room.heist ? s.room.heist.bots : s.brains, seen = new Set(); for (let i = 0; i < 40 * SEC; i++) { s.step(); if (i % 30) continue;
        for (const b of B) { const M = b.mind, R = M.look.roster, N = (id) => (id === M.look.id ? '自己' : R[id] ? R[id].name : '某人'), K = (id, uid) => { const c = id === M.look.id ? M.look.me.c : R[id] && R[id].c, k = CH.skillByUid(c, uid); return k ? k.name : '那一招'; }, say = (T, a) => (typeof T[a[0]] === 'function' ? T[a[0]](a, N, K) : T[a[0]]);
          for (const r of M.ch.log) { const key = b.p.id + ':' + r.n, last = r === M.ch.log[M.ch.log.length - 1]; if (last || seen.has(key)) continue; seen.add(key); n++; const bad = (why) => { throw new Error(`${mode} ${b.p.chr.name}：${why} ${J(r)}`); };
            if (!r.saw.length || !r.guess.length || !r.flip.length) bad('少了看到、推測或改變主意的條件'); if (r.opts.length < 3 || new Set(r.opts.map((o) => o.id)).size !== r.opts.length) bad('選擇不到三個或重複'); if (!r.opts.some((o) => o.id === r.pick)) bad('決定的不在選擇裡'); if (!r.opts.every((o) => o.gain >= 0 && o.gain <= 100 && o.risk >= 0 && o.risk <= 100 && o.why.length && o.why.every((q) => LINES.FOR[q]))) bad('利害沒有寫原因');
            const words = [LINES.TRIG[r.trig], LINES.PLAN[r.pick]].concat(r.opts.map((o) => LINES.PLAN[o.id]), r.saw.map((a) => say(LINES.SEE, a)), r.guess.map((a) => say(LINES.THINK, a)), r.flip.map((a) => say(LINES.FLIP, a))); if (!words.every((q) => typeof q === 'string' && q && !/undefined|NaN|null|\[object/.test(q))) bad('換不成文字：' + J(words)); if (!r.after || !LINES.AFTER[r.after.how]) bad('沒有事後檢查');
            // 寫的要是真的：和模式、當時的情況對得起來
            const why = r.opts.flatMap((o) => o.why), hp = r.flip.find((q) => q[0] === 'hp'); if (why.includes('last') && mode !== 'boss' || (why.includes('ahead') || why.includes('behind')) && mode !== 'heist' || (why.includes('told') || why.includes('called')) && mode === 'ffa') bad('這個模式不會有這個原因');
            if (r.trig !== 'edge' && hp && r.hpf >= 0.3 && hp[1] < 30) bad('血掉到三成以下就會重想，寫的數字太低'); if (r.after.how === 'done' && !['loot', 'gift', 'carry', 'deliver'].includes(r.pick)) bad('沒有要拿東西卻寫做到了');
            const pk = r.opts.find((o) => o.id === r.pick), own = ['press', 'poke', 'retreat', 'gather'].includes(r.pick); if (!r.close && !r.keep && r.opts.some((o) => o.gain - o.risk > pk.gain - pk.risk + 2)) bad('決定的那個，好處減掉風險卻比別的選擇差'); if ((r.close || r.keep) && !own) bad('不是帳面上比出來的，不能寫「差不多」「照原本的」');
            const prev = M.ch.log[M.ch.log.indexOf(r) - 1]; if (r.trig === 'spawn' && prev && prev.after && prev.after.how === 'killed') bad('剛打倒人，不是剛出場'); done++; picks.add(r.pick); trigs.add(r.trig); } } }
      assert(!s.errors && B.every((b) => !b.stats.errors), mode + ' 出錯 ' + ((B.find((b) => b.lastError) || {}).lastError || '')); }
    assert(n > 400 && done === n && picks.size > 10 && trigs.size > 9, `${n} 筆、${picks.size} 種決定、${trigs.size} 種原因`); return `檢查了 ${n} 筆、${picks.size} 種決定、${trigs.size} 種重新想的原因`;
  });
  await test('記錄寫的是真正的原因：聖誕魔人守在自己的陷阱後面寫「引他踩陷阱」；對手沒有技能的時候不寫「還沒看過他出招」', async () => {
    const w = squad(95, { mode: 'ffa', map: 't_open35' }), a = w.bot('A', 'yulefiend', 400, 300, 0), e = w.man('敵', 'wendigo', 530, 300, 0), full = () => { a.p.hp = a.p.maxHp; e.hp = e.maxHp; }; w.start();
    w.room.debug(a.p, { cmd: 'yule', clear: 1 }); a.p.ccd.fill(w.room.time + 60); w.room.debug(a.p, { cmd: 'yule', box: { x: 275, y: 300, trap: 1 } }); const M = a.mind, got = []; w.run(4 * SEC, () => { full(); const r = M.ch.cur; if (r && r.plan === 'bait' && !got.includes(r)) got.push(r); });
    assert(got.length, '沒有守在陷阱後面'); for (const r of got) { const near = r.pick === 'lure'; assert(r.opts.some((o) => o.id === r.pick) && (near ? r.opts.find((o) => o.id === 'lure').why.includes('trap') : r.pick === 'bait'), J(r)); } assert(got.some((r) => r.pick === 'lure'), '沒有一筆寫引他踩陷阱：' + J(got.map((r) => r.pick)));
    const s = solo(96, { level: 'nightmare', mate: 'nightmare', bots: 4 }, { mode: 'zombie' }); let npc = 0, skilled = 0; for (let i = 0; i < 40 * SEC; i++) { s.step(); if (i % 15) continue; for (const b of s.brains) for (const r of b.mind.ch.log) { const c = b.mind.look.roster[r.who] && b.mind.look.roster[r.who].c; if (!c || !c.npc) continue; const can = (c.allSkills || []).some((k) => k && !k.evolved && big(k)); if (can) skilled++; else { npc++; assert(!r.guess.some((g) => g[0] === 'unseen'), c.name + ' 沒有會影響勝負的技能：' + J(r.guess)); } } }
    assert(npc > 50, `只看到 ${npc} 筆`); return `陷阱 ${got.length} 筆、喪屍 ${npc} 筆`;
  });
  // 直接問利害分析：同一個局面，改優劣、血量、人數
  const scene = (seed, o, extra) => { const w = squad(seed, o), a = w.bot('A', 'vampire', 400, 300, 0), e = w.man('敵', 'lich', 520, 300, 1); if (extra) extra(w); if (w.room.heist) w.start(); else w.run(12); const M = a.mind, f = M.foes.get(e.id); assert(f && f.on, '看不到對手'); return { w, M, f, ask: (adv, kill, hp) => { M.ch.core = 'poke'; M.ch.at.who = 0; M.hpf = hp === undefined ? 1 : hp; return M.weigh(f, M.look.now, adv, !!kill, M.hpf < 0.3); } }; };
  await test('單挑的門檻和以前的規則一模一樣：優劣 0.8 以上或殺得掉就開打，快死了又打不贏就退，其他邊拉邊打', async () => {
    const { ask, f, M } = scene(90, { mode: 'ffa', map: 't_open35' }); let n = 0; for (const d of [30, 60, 160]) for (const hp of [1, 0.5, 0.2]) for (const kill of [false, true]) for (let adv = 0.1; adv < 3; adv += 0.0499) { f.d = d; const dying = hp < 0.3; let want = adv > 0.8 || kill ? 'press' : 'poke'; if (dying && !kill && adv < 1.2 && d > 45) want = 'retreat'; const got = ask(adv, kill, hp); assert(got === want, `優劣 ${adv.toFixed(2)}、血 ${hp}、距離 ${d}${kill ? '、殺得掉' : ''}：以前 ${want}，現在 ${got}`); n++; } assert(M.ch.s.ours === 1 && M.ch.s.theirs === 1, '不是單挑'); return n + ' 種情況';
  });
  await test('人數、第三人、倒下的代價都算進去：他們人多就不硬打，隊友在旁邊就敢打，混戰裡旁邊有人等著撿便宜就保守，背著禮物比較惜命', async () => {
    const one = scene(91, {}), two = scene(91, {}, (w) => { w.man('敵2', 'vampire', 540, 340, 1); w.man('敵3', 'dullahan', 540, 260, 1); }), pal = scene(91, {}, (w) => { w.man('友', 'wendigo', 430, 340, 0); w.man('友2', 'lich', 430, 260, 0); }); const at = (s) => { let lo = 0.05, hi = 20; for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2; if (s.ask(q) === 'press') hi = q; else lo = q; } return hi; };
    const a = at(one), b = at(two), c = at(pal); assert(b > a * 1.8 && c < a * 0.6, `要多大的優勢才開打：一對一 ${a.toFixed(2)}、一打三 ${b.toFixed(2)}、三打一 ${c.toFixed(2)}`);
    const f0 = scene(92, { mode: 'ffa', map: 't_open35' }), f1 = scene(92, { mode: 'ffa', map: 't_open35' }, (w) => { w.man('旁人', 'vampire', 560, 340, 0); }), g = at(f1), h = at(f0); assert(g > h * 1.2, `旁邊有第三人：${h.toFixed(2)} → ${g.toFixed(2)}`);
    const w = one.w, bag = scene(91, {}); w.room.debug(bag.M.look && bag.w.bots[0].p, { cmd: 'heist' }); bag.w.room.debug(bag.w.bots[0].p, { cmd: 'heist', bag: [3, 3] }); bag.w.run(4); const d = at(bag); assert(d > a * 1.15, `背著禮物：${a.toFixed(2)} → ${d.toFixed(2)}`); return `開打需要的優勢：一對一 ${a.toFixed(2)}、一打三 ${b.toFixed(2)}、三打一 ${c.toFixed(2)}、有第三人 ${g.toFixed(2)}、背 6 分禮物 ${d.toFixed(2)}`;
  });
  await test('差距不大的時候選保留退路的做法；沒有新情況就延續原本的決定，不會來回換', async () => {
    const s = scene(93, {}, (w) => { w.man('敵2', 'vampire', 540, 340, 1); }); let lo = 0.05, hi = 20; for (let i = 0; i < 40; i++) { const q = (lo + hi) / 2; if (s.ask(q) === 'press') hi = q; else lo = q; } s.ask(lo * 0.995); assert(s.M.ch.close === true && s.M.ch.core !== 'press', '快要打平的時候應該選有退路的：' + J([s.M.ch.core, s.M.ch.close]));
    // 同一個局面重複想：第一次決定之後，差一點點的變化不會讓他換來換去
    s.ask(hi * 1.02); const first = s.M.ch.core; let flips = 0; for (let i = 0; i < 40; i++) { const q = s.M.weigh(s.f, s.M.look.now, hi * (i % 2 ? 1.02 : 0.95), false, false); if (q !== first) flips++; } assert(first === 'press' && flips === 0, `換了 ${flips} 次`);
    // 對手站著不動 12 秒：決定的次數
    const w = squad(94), a = w.bot('A', 'fortuna', OX, OY, 0); w.man('敵', 'wendigo', OX + 150, OY, 1); w.start(); const n0 = a.mind.ch.n; w.run(12 * SEC, () => { for (const p of w.room.players.values()) p.hp = p.maxHp; }); const per = (a.mind.ch.n - n0) / 12; assert(per < 1.6, `一秒重新決定 ${per.toFixed(2)} 次`); return `對峙時一秒重新決定 ${per.toFixed(2)} 次`;
  });
  await test('緊急閃避走反射：把思維鏈整個停住，對手衝過來的時候照樣 0.2 秒左右就閃，沒有多想一次', async () => {
    let n = 0, sum = 0; for (let s = 0; s < 14; s++) { const run = (go) => { const w = squad(200 + s, { mode: 'ffa', map: 't_open35' }), a = w.bot('A', ['vampire', 'wendigo', 'dullahan'][s % 3], 400, 300, 0), p = a.p; let fire = 0; const e = w.man('敵', 'dullahan', 540, 300, 0, (t, m) => { m.aim = Math.atan2(p.y - e.y, p.x - e.x); return [fire, m.aim, 150]; }); w.run(20 + s); a.mind.makePlan = () => {}; w.n0 = a.mind.ch.n; w.mark = w.log.A.length; if (go) fire = IN.SKILL; w.run(12); w.n1 = a.mind.ch.n; return w; };
      const a = run(false), b = run(true), d = firstDiff(a.log.A.slice(a.mark), b.log.A.slice(b.mark)); if (d < 0 || a.hits.length || (b.hits.length && b.hits[0][0] <= b.mark + d)) continue; assert(d <= 8, `過了 ${d} 刻才有反應`); assert(b.n1 === b.n0, '停住的思維鏈還多了記錄'); n++; sum += d; } assert(n >= 6, '有效的次數太少：' + n); return `${n} 次，平均 ${(sum / n / SEC).toFixed(2)} 秒開始閃`;
  });
  await test('事後檢查會修正對這個對手的判斷：一直吃虧就保守一點、一直佔便宜就大膽一點；倒下重來也記得', async () => {
    const { M, f, w } = scene(95, { mode: 'ffa', map: 't_open35' }), C = M.ch, feed = (gave, took) => { for (let i = 0; i < 40; i++) { C.gave[f.id] = (C.gave[f.id] || 0) + gave; C.took[f.id] = (C.took[f.id] || 0) + took; M.study(f, M.look.now, 1); } }; assert(M.fixOf(f.id) === 1, '一開始不該有修正');
    feed(0, 6); const low = M.fixOf(f.id); assert(low < 0.9 && low > 0.6, '一直吃虧：' + low); M.reset(); assert(M.fixOf(f.id) === low, '倒下之後忘記了'); feed(8, 0); feed(8, 0); const high = M.fixOf(f.id); assert(high > 1.05 && high < 1.4, '一直佔便宜：' + high); assert(w.bots[0].mind === M); return `×${low.toFixed(2)} → ×${high.toFixed(2)}`;
  });

  group('不影響別的');
  await test('提早想好（瀏覽器的空檔、沒有模擬的那一幀）：有隊友交流的模式裡，每一刻的操作和說的話也完全一樣', async () => {
    const run = (how) => { const s = solo(110, { level: 'nightmare', mate: 'nightmare', bots: 5 }, { mode: 'heist' }), log = [], f = s.room.onInput.bind(s.room), some = seeded(5); s.room.onInput = (p, d) => { log.push(p.id + ':' + d.join()); f(p, d); }; const post = s.room.radio.post.bind(s.room.radio); s.room.radio.post = (p, m) => { log.push(p.id + ' ' + J(m)); return post(p, m); }; for (let i = 0; i < 20 * SEC; i++) { if (how === 1) { s.early(2); s.early(1); } if (how === 2) for (let n = Math.floor(some() * 9); n > 0; n--) s.think(); s.step(); } assert(!s.errors, '出錯'); return log; };
    const a = run(0), talk = a.filter((x) => x.includes('{')).length; assert(talk > 10, '說太少：' + talk); for (const how of [1, 2]) { const b = run(how); assert(firstDiff(a, b) < 0, '第 ' + firstDiff(a, b) + ' 筆不一樣'); } return `${a.length} 筆操作、${talk} 句話`;
  });
  await test('關掉交流的夢魘（量勝率用）：不說、不聽，其他照常', async () => {
    const w = match(111, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'succubus']]); for (const b of w.bots) if (b.p.team) b.mute(true); w.run(10); w.posts.length = 0; for (const b of w.bots) if (b.p.team) b.mind.tm.log.length = 0; w.run(25 * SEC); assert(w.posts.length > 5 && w.posts.every((q) => q.p.team === 0), '關掉的也說了話'); assert(w.bots.filter((b) => b.p.team).every((b) => !b.mind.tm.log.some((q) => q.dir === 'in') && b.mind.ch.log.length > 2), '關掉的聽到了話，或是沒有在想');
  });
  await test('思維顯示只有單機加 &test 才有：連線版的封包裡沒有大腦的任何東西，面板先看是不是單機、有沒有開測試', async () => {
    const code = bare('public/js/thoughts.js'); assert(/PA\.SOLO/.test(code) && /testChars/.test(code) && !/Net\.emit|socket/.test(code), '條件不對'); const w = match(112, [['vampire', 'lich', 'wendigo'], ['dullahan', 'miko', 'succubus']], true); w.run(5 * SEC); const keys = new Set(w.h[0].tape.flatMap((s) => Object.keys(s).concat(Object.keys(s.me || {})))); for (const k of ['ch', 'tm', 'mind', 'log', 'chain']) assert(!keys.has(k) || k === 'ch', '封包裡有 ' + k); assert(!/mind|\.ch\.|\.tm\./.test(bare('server/radio.js')), '線路碰到了大腦');
  });

  Math.random = realRandom;
  finish();
})();
