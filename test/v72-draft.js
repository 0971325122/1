'use strict';
/*
 * PIXEL ARENA V0.72 - 選角階段（server/draft.js）的測試：流程、隊伍欄、預設詞、夢魘的協調、評估、中途加入
 * 大部分直接在這個行程裡開房間、自己推進時間；最後一組才真的開伺服器連線。畫面在前端煙霧測試的 pick 段。
 *
 *   執行： npm run test:draft
 */
const H = require('./harness.js');
const { group, test, assert, finish } = H;
const CH = require('../shared/characters.js'), Roles = require('../shared/roles.js'), LINES = require('../shared/picklines.js'), MODES = require('../shared/modes.js'), { Loadout } = require('../shared/weapons.js');
const Draft = require('../server/draft.js'), Eval = require('../server/draft-eval.js'), { LocalServer } = require('../server/local.js'), { Room } = require('../server/room.js');
const J = JSON.stringify, C = LINES.CODE, kit = (c) => Loadout.normalize({ c, t: 'frag', e: {} }, { testChars: true }), main = (c) => Roles.of(CH.get(c)).main, PORT = parseInt(process.env.TEST_PORT, 10) || 3972;
function seeded(s) { return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// 單機：按「開始」進選角。k.v = 最新的畫面、k.go = 進場的回應
function solo(o) {
  const s = new LocalServer(Object.assign({ bots: 5, level: 'nightmare', defer: (f) => f(), rnd: seeded(o.seed || 1), onError: (e) => { throw e; } }, o)), k = s.socket(); k.srv = s; k.says = []; k.sn = {};
  const took = (v) => { k.v = v; for (const m of v.mates) if (m[5] && k.sn[m[0]] !== m[6]) { k.sn[m[0]] = m[6]; k.says.push(m[5]); } };
  k.on('pk', took); k.on('pkgo', (r) => { k.go = r; }); k.on('connect', () => k.emit('join', { name: '我', mode: o.mode || 'clash', map: 'base', loadout: kit(o.c || 'vampire'), pick: 1, tk: '1' }, (r) => { k.res = r; if (r.pick) took(r.pick); })); k.connect();
  k.run = (sec, each) => { for (let i = 0; i < sec * 30; i++) { s.step(); if (each && each()) return; } }; k.say = (d) => k.emit('pk', d); k.pals = () => k.v.mates.filter((m) => m[0] !== k.v.me); k.seat = (i) => k.v.mates.find((m) => m[0] === i);
  return k;
}
const mainsOf = (k) => k.v.mates.filter((m) => m[3]).map((m) => main(m[3])), dups = (l) => l.filter((x, i) => l.indexOf(x) !== i);
// 連線：直接對一間房開選角（不經過 socket）
function man(room, name, c) { const m = { name, loadout: kit(c || 'vampire'), got: [], sock: { emit(n, d) { m.got.push([n, d]); if (n === 'pk') m.v = d; else m.go = d; } }, enter: (q) => { m.player = q.player = room.addPlayer({ id: 's-' + name, emit() {} }, name, { loadout: q.loadout, team: q.team }); return m.player ? { ok: true, id: m.player.id } : null; } }; m.v = Draft.open(room, m, { level: 'normal', rnd: seeded(name.length + 3) }); return m; }
const room = (mode) => new Room('t', { mode, map: 'base', maxPlayers: 16 }), beat = (r, sec) => { for (let i = 0; i < sec * 30; i++) { Draft.tick(r, 1 / 30); if (!r.draft) { r.step(); r.broadcast(); } } }, take = (m, d) => m.draft.take(m, d);

(async () => {
  console.log('PIXEL ARENA V0.72 選角階段測試');

  group('流程');
  await test('單機：按開始先選角，還沒進場；確認之後評估最多 4 秒才進場，用的是選好的角色', () => {
    const k = solo({ mode: 'clash' }); assert(k.res.ok && k.res.pick && !k.srv.room && k.v.st === 'pick' && k.v.left === 60, J(k.res).slice(0, 200));
    k.run(5); k.say(['c', kit('lich')]); k.say(['l', 1, -1]); k.run(0.1); assert(k.v.st === 'out' && k.v.ev && !k.go, '沒有評估：' + J(k.v).slice(0, 200)); k.run(3.5); assert(!k.go, '太早進場'); k.run(1); assert(k.go && k.go.ok && k.go.ch === 'lich' && k.srv.room && k.srv.human.chr.id === 'lich', J(k.go));
  });
  await test('評估可以跳過；沒有分隊的模式沒有隊友欄、沒有評估，播完就進場', () => {
    const k = solo({ mode: 'clash' }); k.run(1); k.say(['l', 1, -1]); k.run(0.1); k.say(['s']); k.run(0.1); assert(k.go, '沒有跳過');
    const f = solo({ mode: 'ffa' }); f.run(1); assert(f.v.team === -1 && !f.v.mates.length, J(f.v)); f.say(['l', 1, -1]); f.run(0.1); assert(f.v.st === 'out' && !f.v.ev); f.say(['s']); f.run(0.1); assert(f.go && f.srv.bots === 5, '電腦對手少了');
  });
  await test('60 秒到了沒有確認：用畫面上的（上次的）角色進場；確認了可以取消，取消的時候不能換角色', () => {
    const k = solo({ mode: 'clash', c: 'miko' }); k.say(['l', 1, -1]); k.say(['c', kit('lich')]); k.say(['l', 0]); k.run(0.1); assert(k.v.lock === 0 && k.seat(k.v.me)[3] === 'miko', '鎖定之後還換得掉'); k.run(59); assert(k.v.st === 'pick'); k.run(1.2); assert(k.v.st === 'out'); k.run(4.2); assert(k.go && k.go.ch === 'miko', J(k.go && k.go.ch));
  });
  await test('合作模式（喪屍、Boss）：電腦隊友就是選角時那幾個，名字和角色都一樣；劇本跳過選角', () => {
    for (const mode of ['zombie', 'boss', 'clash', 'ctf']) { const k = solo({ mode, bots: 3, seed: 4 }); k.run(9); k.say(['l', 1, -1]); k.run(4.3); const me = k.srv.human, want = k.pals().map((m) => m[1] + m[3]).sort(), got = [...k.srv.room.players.values()].filter((p) => p !== me && !p.zb && (!k.srv.room.sides || p.team === me.team)).map((p) => p.name + p.chr.id).sort(); assert(want.length && J(want) === J(got), mode + J([want, got])); if (k.srv.room.sides) assert(me.team === k.v.team, '隊伍換掉了'); }
    const s = solo({ mode: 'story' }); assert(s.res.ok && !s.res.pick, J(s.res).slice(0, 100));
  });
  await test('選角中離開：不留房間，馬上可以再開一場', () => { const k = solo({ mode: 'clash' }); k.run(1); k.emit('leave', () => {}); assert(!k.srv.pick && !k.srv.room); k.emit('join', { name: '我', mode: 'ffa', loadout: kit('lich') }, (r) => { k.res = r; }); assert(k.res.ok && !k.res.pick && k.srv.room.size === 6); });

  group('看得到隊友、看不到對方');
  await test('隊伍欄只有自己這一隊；名字、角色、確認、真人／夢魘／一般電腦；對方的名字和角色都不在封包裡', () => {
    for (const [mate, kind] of [['nightmare', 1], ['hard', 2]]) { const k = solo({ mode: 'clash', level: 'hard', mate, bots: 7, seed: 9 }); k.run(8); const foes = k.srv.pick.draft.bots.filter((b) => b.team !== k.v.team); assert(k.v.mates.length === 4 && k.seat(k.v.me)[2] === 0 && k.pals().every((m) => m[2] === kind && m[3] && m[4]), J(k.v.mates)); assert(foes.length === 4 && foes.every((b) => J(k.v).indexOf(b.name) < 0), '對方的名字送出去了'); }
  });
  await test('還缺哪些定位照人數算', () => { assert(J(Roles.need(['carry'], 2)) === '["tank"]' && J(Roles.need(['carry', 'raid'], 3)) === '["tank","control"]' && !Roles.need(['tank', 'carry', 'control', 'support'], 4).length && !Roles.need(['raid'], 1).length, J(Roles.need(['carry', 'raid'], 3))); });

  group('夢魘自己協調');
  await test('一個一個選、會說出來；選完該有的定位都有、沒有重複的角色（40 場，3 到 5 人一隊）', () => {
    // 三個人、真人玩輔助的時候補不滿：先補坦克和主攻手
    for (let s = 1; s <= 40; s++) { const k = solo({ mode: 'clash', bots: [5, 7, 9][s % 3], seed: s, c: ['vampire', 'goliath', 'fortuna', 'lich'][s % 4] }); k.run(8); const l = mainsOf(k); const miss = Roles.need(l, k.v.n); assert(l.length === k.v.n && (!miss.length || (k.v.n === 3 && main(k.seat(k.v.me)[3]) === 'support' && J(miss) === '["control"]')), s + ' 缺：' + J(l)); assert(!dups(k.v.mates.map((m) => m[3])).length, '角色重複'); assert(k.says.some((t) => /我來|我走|我當/.test(t)), J(k.says)); }
  });
  await test('真人換角色：夢魘讓開、補上空出來的定位，說「已經有兩個…了，我改…」；不會換個沒完', () => {
    let moved = 0; for (let s = 1; s <= 30; s++) { const k = solo({ mode: 'clash', bots: 5, seed: s, c: 'vampire' }); k.run(7); const n0 = k.says.length; k.say(['c', kit('goliath')]); k.run(6); const l = mainsOf(k); assert(!Roles.need(l, 3).length, J([s, l, k.says])); if (k.says.slice(n0).some((t) => /^已經有兩個坦克了，我改主攻手。$/.test(t))) moved++; const a = J(k.v.mates); k.run(8); assert(J(k.v.mates) === a, '一直在換'); } assert(moved > 20, moved + ' 場');
  });
  await test('真人拿走夢魘正在用的角色：那個夢魘換一個；真人一路捲過去的時候不會跟著亂換', () => {
    const k = solo({ mode: 'clash', bots: 5, seed: 3 }); k.run(7); const p = k.pals()[0]; k.say(['c', kit(p[3])]); k.run(3); assert(k.seat(p[0])[3] !== p[3] && k.says.some((t) => t.indexOf('給你，我換') > 0), J(k.says));
    const n = k.says.length; for (const c of ['goliath', 'wendigo', 'imperial', 'lich', 'miko', 'fortuna', 'ruyi']) { k.say(['c', kit(c)]); k.run(0.5); } assert(k.says.length === n, J(k.says.slice(n)));
  });
  await test('真人很快就確認：還沒選的夢魘馬上決定，不會有人沒有角色', () => { const k = solo({ mode: 'clash', bots: 9, seed: 5 }); k.say(['l', 1, -1]); k.run(0.1); assert(k.v.st === 'out' && k.v.mates.length === 5 && k.v.mates.every((m) => m[3]) && !Roles.need(mainsOf(k), 5).length, J(k.v.mates)); });

  group('預設詞');
  // 找一個「換過去會重複」的定位
  const setup = (o) => { const k = solo(Object.assign({ mode: 'clash', bots: 5, seed: 2, c: 'goliath' }, o)); k.run(7); const b = k.pals().find((m) => main(m[3]) === 'carry') || k.pals()[0]; k.b = b[0]; k.ask = (c, a) => { k.say(['a', k.b, C[c], a || '']); k.run(0.7); return k.seat(k.b); }; return k; };
  await test('夢魘：會變成兩個同定位的要求，第一次拒絕並說理由；同一個要求第二次照做並補一句風險', () => {
    const k = setup(), was = k.seat(k.b)[3], r = k.ask('char', 'wendigo'); assert(r[3] === was && r[5] === '隊上已經有一個坦克了，我再換就沒人打輸出。', J(r)); const other = k.ask('char', 'lindworm'); assert(other[3] === was && /已經有/.test(other[5]), '不同的要求要重新算：' + J(other)); const q = k.ask('char', 'wendigo'); assert(q[3] === 'wendigo' && /^好，聽你的。不過這樣沒人打輸出/.test(q[5]), J(q)); k.run(5); assert(k.seat(k.b)[3] === 'wendigo', '自己又換掉了');
    const z = setup(), y = z.seat(z.b)[3]; assert(z.ask('role', 'tank')[3] === y && main(z.ask('role', 'tank')[3]) === 'tank', '定位的要求也一樣'); const w = setup(), v = w.seat(w.b)[3]; assert(w.ask('lack', 'tank')[3] === v && main(w.ask('lack', 'tank')[3]) === 'tank', '「我們缺」也一樣');
  });
  await test('夢魘：不會重複的要求第一次就同意；已經是了就說已經是', () => { const k = setup(), r = k.ask('role', 'raid'); assert(main(r[3]) === 'raid' && /^好，我換/.test(r[5]), J(r)); assert(/我已經是突擊了/.test(k.ask('role', 'raid')[5])); const w = setup(), q = w.ask('char', 'marksman'); assert(q[3] === 'marksman', J(q)); });
  await test('「我要玩…，你換一個」：讓出來，而且不會又撞在一起；「就這樣，確認」之後不再自己換', () => {
    const k = setup(), was = k.seat(k.b)[3]; k.say(['c', kit(was)]); const r = k.ask('mine', was); assert(r[3] !== was && r[5].indexOf('好，' + CH.get(was).name + '給你，我玩') === 0, J(r)); k.run(3); assert(!Roles.need(mainsOf(k), 3).length, J(mainsOf(k)));
    const w = setup(), id = w.seat(w.b)[3]; assert(w.ask('done')[5] === '好，就這樣。'); w.say(['c', kit('vampire')]); w.run(6); assert(w.seat(w.b)[3] === id, '說好了還換');
  });
  await test('一般電腦：叫他換就換，不會拒絕', () => { const k = setup({ mate: 'normal' }); k.b = k.pals()[0][0]; for (const c of ['wendigo', 'goliath', 'ruyi', 'hound']) { const r = k.ask('char', c); assert(r[3] === c && /^好，我換|已經是/.test(r[5]), J(r)); } assert(main(k.ask('role', 'tank')[3]) === 'tank'); const was = k.seat(k.b)[3]; assert(k.ask('mine', was)[3] !== was); });
  await test('亂送的訊息：格式不對的退回；不能指定對方的人、自己、不存在的角色和測試用角色', () => {
    const r = room('clash'), a = man(r, '甲'), D = r.draft; for (const d of [null, 5, [], ['x'], ['c'], ['c', 3], ['l', 2], ['a', 1], ['a', 'x', 1, ''], ['a', 1, 1, 5], ['a', 1, 1, 'x'.repeat(40)], ['cap', 'a'], [1, 2, 3, 4, 5]]) assert(take(a, d) === false, '收下了 ' + J(d));
    const foe = D.bots.find((b) => b.team !== a.team), pal = D.bots.find((b) => b.team === a.team), was = pal.c, fw = foe.c; for (const d of [['a', foe.id, 1, 'goliath'], ['a', a.id, 1, 'goliath'], ['a', pal.id, 1, 'blade'], ['a', pal.id, 1, '__proto__'], ['a', pal.id, 2, 'man'], ['a', pal.id, 2, 'constructor'], ['a', pal.id, 99, ''], ['a', pal.id, C.aye, '']]) { D.t += 1; assert(take(a, d) === true); beat(r, 0.6); } assert(pal.c === was && foe.c === fw && !a.say, J([pal, foe, a.say]));
  });

  group('進場前的評估');
  await test('誰來說：指揮定位 → 隊長 → 夢魘代替；全部是真人就由系統說；每個正式角色都有自己的語氣', () => {
    const who = (k) => { k.say(['l', 1, -1]); k.run(0.1); return k.v.ev; }; let k = solo({ mode: 'clash', bots: 5, seed: 2 }); k.run(6); k.say(['a', k.pals()[0][0], C.char, 'conductor']); k.run(1); let e = who(k); assert(e[1] === 'conductor' && e[0] === k.pals()[0][0] && /各就各位/.test(e[3][2]), J(e));
    k = solo({ mode: 'clash', bots: 5, seed: 2, c: 'hound' }); k.run(6); k.say(['cap', 1]); e = who(k); assert(e[1] === 'hound' && /^報告/.test(e[3][0]), J(e)); k.run(4.2); assert(k.srv.room.orders.of(k.srv.human).cap === k.srv.human, '隊長沒有帶進場');
    k = solo({ mode: 'clash', bots: 5, seed: 2 }); k.run(6); e = who(k); assert(k.seat(e[0])[2] === 1, J(e));
    const r = room('zombie'), a = man(r, '甲', 'goliath'), b = man(r, '乙', 'miko'); take(a, ['l', 1]); take(b, ['l', 1]); beat(r, 0.1); assert(a.v.ev[2] === '系統' && a.v.ev[0] === 0 && /^優點/.test(a.v.ev[3][0]), J(a.v.ev));
    for (const c of CH.visible(false)) assert(Eval.VOICE[c.id], '沒有語氣：' + c.id);
  });
  await test('打法都在 playbook 裡、沒有推薦關掉的或這個模式不能用的；每一種陣容都說得出三句，4 秒看得完', () => {
    for (const p of Eval.PLANS) assert(Eval.BY_ID[p[0]] && !Eval.BY_ID[p[0]].off, p[0]); const all = CH.visible(false), rnd = seeded(8); let long = 0;
    for (let i = 0; i < 3000; i++) { const t = []; for (let n = 1 + Math.floor(rnd() * 8); n > 0; n--) t.push(all[Math.floor(rnd() * all.length)]); const mode = MODES.get(['clash', 'ctf', 'zombie', 'boss'][i % 4]), j = Eval.judge(t, mode), s = Eval.speak(t[0].id, j); assert(Eval.fits(j.play, mode) && s.length === 3 && s.every((x) => x.length > 2 && !/undefined/.test(x)), J([j, s])); long = Math.max(long, s.join('').length); } assert(long <= 75, '最長 ' + long + ' 字');
    const j = Eval.judge(['fortuna', 'goliath', 'lich'].map(CH.get), MODES.get('clash')); assert(j.play === 'verdict' && /沒有主攻手/.test(j.bad), J(j)); return '最長 ' + long + ' 字';
  });

  group('連線：等房間裡的人、中途加入、快速加入');
  await test('兩個人一起選：兩個都確認才進場，人數看得到、對方選什麼看不到；隊伍照選角時分的', () => {
    const r = room('clash'), a = man(r, '甲', 'miko'), b = man(r, '乙乙', 'phantom'); assert(a.team !== b.team && r.size === 2 && r.picking === 2 && a.v.wait[1] === 2, J([a.team, b.team, a.v.wait])); beat(r, 1); take(a, ['l', 1]); beat(r, 5); assert(r.draft && a.v.st === 'pick' && J(a.v.wait) === '[1,2]' && J(a.v).indexOf('乙乙') < 0 && J(a.v.mates).indexOf('phantom') < 0, J(a.v)); take(b, ['l', 1]); beat(r, 4.2); assert(a.go && b.go && a.player.team === a.team && b.player.team === b.team && r.size === 2 && !r.picking && r.sides.bots.length === 4, J([r.size, r.picking])); beat(r, 1); assert(r.match.state === 1);
  });
  await test('同一隊的真人互相看得到選什麼、說了什麼；同一隊只能有一個隊長', () => { const r = room('zombie'), a = man(r, '甲', 'goliath'), b = man(r, '乙乙', 'miko'); take(a, ['a', b.id, C.char, 'fortuna']); take(a, ['cap', 1]); take(b, ['cap', 1]); beat(r, 0.1); assert(b.v.mates.find((m) => m[0] === a.id)[5] === '乙乙，你換成福爾圖娜' && b.v.mates.filter((m) => m[7]).length === 1, J(b.v.mates)); beat(r, 1); take(b, ['a', a.id, C.aye, '']); beat(r, 0.1); assert(a.v.mates.find((m) => m[0] === b.id)[5] === '收到'); });
  await test('已經在打的房間：中途加入的人也先選角，自己確認就進場、不用等別人；看得到場上的隊友', () => { const r = room('clash'), a = man(r, '甲'); take(a, ['l', 1]); beat(r, 5); const t0 = r.tick, b = man(r, '乙乙', 'miko'), c = man(r, '丙丙丙', 'lich'); assert(b.v.late && b.v.mates.some((m) => m[8]) && !r.draft && r.size === 3, J(b.v)); beat(r, 2); assert(r.tick > t0 + 50, '戰場停下來了'); take(b, ['l', 1]); beat(r, 0.1); assert(b.v.st === 'out' && !b.v.ev); take(b, ['s']); beat(r, 0.1); assert(b.go && b.player.team === b.team && !c.go && r.lates.length === 1); beat(r, 65); assert(c.go && !r.lates.length && r.size === 3 && !r.picking, J([r.size, r.picking])); });
  await test('快速加入進了正在選角的房間：馬上開打，還在選的人繼續選；選角中離開位子讓出來', () => { const r = room('ffa'), a = man(r, '甲'), b = man(r, '乙乙'); beat(r, 20); Draft.live(r); const q = r.addPlayer({ id: 'q', emit() {} }, '快', { loadout: kit('lich') }); assert(q && !r.draft && r.lates.length === 2 && r.size === 3); beat(r, 0.2); assert(a.v.late && a.v.left > 39 && a.v.left <= 40, '時間重算了：' + a.v.left); take(a, ['l', 1]); take(a, ['c', kit('miko')]); beat(r, 4.3); assert(a.go); b.draft.drop(b); assert(r.size === 2 && !r.picking && !r.lates.length); });
  await test('快結束才進來的人有自己的 60 秒：大家先進場，他接著選', () => { const r = room('ffa'), a = man(r, '甲'); beat(r, 45); const b = man(r, '乙乙'); beat(r, 15.2); assert(a.v.st === 'out' && b.v.late && b.v.left > 40, J([a.v.st, b.v.left])); beat(r, 4.5); assert(a.go && !b.go && r.size === 2); });
  await test('房間滿了：還在選的人也算，不會超收；沒有隊友的模式不能確認需要隊友的角色', () => { const r = new Room('t', { mode: 'ffa', map: 'base', maxPlayers: 2 }), a = man(r, '甲'); man(r, '乙乙'); assert(r.full); take(a, ['c', kit('ruyi')]); assert(a.loadout.c === 'vampire'); });
  await test('真的連線：選角 → 預設詞 → 確認 → 進場收得到畫面；斷線位子讓出來；快速加入不用選角', async () => {
    const srv = await H.startServer(PORT, {}), a = new H.Bot('甲', PORT), b = new H.Bot('乙', PORT);
    try {
      await a.connect(); const got = []; a.socket.on('pk', (v) => { a.v = v; }); a.socket.on('pkgo', (v) => got.push(v)); const j = await a.call('join', { name: '甲', mode: 'clash', loadout: kit('miko'), pick: 1 }); a.v = j.pick; assert(j.ok && j.pick && !j.id && j.pick.mates.length === 3, J(j).slice(0, 200));
      const pal = a.v.mates.find((m) => m[2])[0]; a.socket.emit('pk', ['a', pal, C.char, 'goliath']); await a.waitFor(() => a.v.mates.find((m) => m[0] === pal)[3] === 'goliath', 2500, '電腦換角色');
      let st = await H.getJson(PORT, '/healthz'); assert(st.rooms.length === 1 && !a.snapCount, J(st.rooms)); a.socket.emit('pk', ['l', 1, -1]); await a.waitFor(() => a.v.st === 'out', 1500, '評估'); a.socket.emit('pk', ['s']); await a.waitFor(() => got.length && a.snapCount > 3, 2500, '進場'); assert(got[0].ok && got[0].ch === 'miko' && got[0].mode === 'clash', J(got[0])); await a.waitFor(() => (a.roster || []).some((e) => e[1]), 1500, '名單');
      const q = await b.join({ mode: 'clash', loadout: kit('lich') }); assert(q.ok && q.id && !q.pick && q.room === got[0].room, J(q).slice(0, 160)); b.leave();
      const c = new H.Bot('丙', PORT); await c.connect(); const k = await c.call('join', { name: '丙', mode: 'ffa', pick: 1 }); assert(k.pick); st = await H.getJson(PORT, '/healthz'); assert(st.rooms.length === 2); c.leave(); await H.sleep(400); st = await H.getJson(PORT, '/healthz'); assert(st.rooms.length === 1, '空房沒有關：' + J(st.rooms)); assert(!srv.stderr(), srv.stderr());
    } finally { a.leave(); b.leave(); await srv.stop(); }
  });
  finish();
})();
