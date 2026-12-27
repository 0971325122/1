'use strict';
/*
 * PIXEL ARENA - 夢魘的定位與分工（V0.49）的測試：定位表、型態改變、七件事怎麼分、缺人、換人頂前面、有人繞到後面、照定位站
 * 場景工具在 test/squad.js。勝率（有分工對沒有分工）用 node tools/bots.js team nightmare nightmare+norole 量，這裡只看有沒有照規則做。
 *   執行： npm run test:roles
 */
const H = require('./harness.js'), { squad, OX, OY } = require('./squad.js');
const { group, assert, finish, CFG, test } = H;
const CH = require('../shared/characters.js'), Roles = require('../shared/roles.js'), LINES = require('../shared/lines.js');
const SEC = CFG.TICK_RATE, CODE = LINES.CODE, J = JSON.stringify, L = CH.lure;
const full = (p, k) => { p.hp = p.maxHp * (k || 1); }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 我方幾個夢魘、敵方幾個站著的真人；hp = { 名字: 幾成 }（每一刻補回去）
function scene(us, them, o) {
  o = o || {}; const w = squad(o.seed || 460), B = {}, E = []; us.forEach((c, i) => { B['ABCD'[i]] = w.bot('ABCD'[i], c, OX - 90 - (i % 2) * 24, OY - 40 + i * 30, 0); });
  them.forEach((c, i) => E.push(w.man('敵' + i, c, OX + (o.d || 90) + i * 14, OY - 30 + i * 40, 1, o.script))); w.start(); const hp = o.hp || {};
  w.go = (sec, each) => w.run(Math.round(sec * SEC), (i) => { for (const k in B) if (B[k].p.alive && hp[k] !== null) full(B[k].p, hp[k]); for (const e of E) if (e.alive) full(e); return each && each(i); });
  w.B = B; w.E = E; w.hp = hp; w.job = (k) => { const T = B[k].mind.tm, n = {}; for (const q in B) n[B[q].p.id] = q; const t = (v) => n[v] || ''; return T.job && { open: t(T.job.open), front: t(T.job.front), lead: t(T.job.lead), cc: T.job.cc.map(t).join(''), back: t(T.job.back), rear: t(T.job.rear), last: t(T.job.last), fill: T.job.fill, style: T.job.style }; }; return w;
}

(async () => {
  console.log('PIXEL ARENA 夢魘的定位與分工測試');

  group('定位表（shared/roles.js）');
  await test('每個正式角色都有主標籤和副詞條，照需求的表；九種主標籤，沒有「遠程」；會改變打法的副詞條七種', async () => {
    const want = { wendigo: '坦克｜盾衛、成長、近身戰 → 坦克｜戰爭巨獸、破陣者、殲滅者', goliath: '坦克｜重甲、投擲者、威懾者 → 主攻手｜超級戰士、一擊必殺', vampire: '主攻手｜疊層成長、持續作戰、飛行脫身 → 主攻手｜超級戰士、威懾者', marksman: '主攻手｜狙擊、保護單位、無視防禦、先殺愛人', dullahan: '突擊｜破陣者、騎馬開戰、擊飛、快進快出', phantom: '突擊｜高機動、鎖定目標、滾雪球 → 突擊｜超級戰士', lich: '控場｜術士、聚人、禁用技能、瞬移保命', succubus: '控場｜魅惑拉人、需要收頭、階段成長 → 主攻手｜超級戰士', miko: '控場｜封路、淨化、剋召喚物 → 突擊｜術士、範圍壓制', fortuna: '輔助｜調度者、保護單位、免死、標記目標', conductor: '指揮｜調度者、保護單位、全圖情報、干擾', yulefiend: '特種｜陷阱、伏擊、煙囪轉移', banshee: '主攻手｜術士、階段成長、範圍壓制、戰術斬首目標 → 主攻手｜術士、階段成長、範圍壓制、戰術斬首目標、超級戰士', skinwalker: '滲透｜偽裝、假情報、背後偷襲、恐懼' };
    for (const id in want) { const r = Roles.DATA[id].map((f) => Roles.MAIN[f.main].name + '｜' + f.tags.join('、')).join(' → '); assert(r === want[id], id + ' ' + r); }
    for (const c of CH.list) if (!c.retired && !c.npc && !c.test) assert(Roles.has(c), c.id + ' 沒有定位'); assert(Roles.LIST.map((k) => Roles.MAIN[k].name).join('、') === '坦克、突擊、主攻手、控場、輔助、滲透、指揮、特種、玩家'); assert(Object.keys(Roles.TRAIT).map((k) => Roles.TRAIT[k].name).join('、') === '術士、超級戰士、調度者、保護單位、狙擊、破陣者、威懾者'); return Object.keys(want).length + ' 個';
  });
  await test('型態變了定位跟著變：溫迪戈第 2 級、魅魔第三階段、巫女換荒魂', async () => {
    const at = (id, bits, lx) => { const r = Roles.of(CH.get(id), bits, lx); return Roles.MAIN[r.main].name + (r.name ? '／' + r.name : ''); }, hung = (n) => { for (let b = 0; b < 64; b++) if (CH.hungerOfBits(CH.get('wendigo'), b) === n) return b; };
    let red = -1; for (let i = 0; i < 31 && red < 0; i++) if (CH.setOfBits(CH.get('miko'), 1 << i) === 1) red = 1 << i;
    assert(at('wendigo', hung(1), 0) === '坦克' && at('wendigo', hung(2), 0) === '坦克／第 2 級起' && Roles.of(CH.get('wendigo'), hung(2), 0).tags.join() === '戰爭巨獸,破陣者,殲滅者');
    assert(at('succubus', 0, 2 << L.STAGE_SHIFT) === '控場' && at('succubus', 0, 3 << L.STAGE_SHIFT) === '主攻手／第三階段'); assert(at('miko', 0, 0) === '控場／和魂' && at('miko', red, 0) === '突擊／荒魂');
  });
  await test('新的短句連標點最多 10 個字', async () => { for (const k of ['front', 'sneak']) for (const s of [0, 1]) assert([...LINES.text(CODE[k], s)].length <= LINES.MAX, k); assert(LINES.text(CODE.front, 1) === '我頂前面'); });

  group('分工');
  await test('四個人各有各的事，每人最多兩件；每個人自己算出來的一樣', async () => {
    const w = scene(['wendigo', 'vampire', 'lich', 'fortuna'], ['lich', 'vampire']); w.go(1.2); const a = w.job('A'); assert(a, '沒有分'); for (const k of ['B', 'C', 'D']) assert(J(w.job(k)) === J(a), k + ' 分得不一樣：' + J(w.job(k)) + ' ' + J(a));
    assert(a.front === 'A' && a.lead === 'B' && a.back === 'D' && !a.fill, J(a)); const n = {}; for (const k of ['front', 'lead', 'back', 'rear']) n[a[k]] = (n[a[k]] || 0) + 1; for (const k of a.cc) n[k] = (n[k] || 0) + 1; for (const k in n) assert(n[k] <= 2, k + ' 有 ' + n[k] + ' 件事'); return J(a);
  });
  await test('剛開場先各自分了一次，看到大家之後會分得一樣（同一種定位有兩個人也一樣）', async () => {
    const w = scene(['succubus', 'dullahan', 'phantom'], ['lich'], { seed: 466 }); w.go(1.5); const a = w.job('A'); for (const k of ['B', 'C']) assert(w.job(k).lead === a.lead && w.job(k).back === a.back && w.job(k).rear === a.rear, k + J(w.job(k)) + J(a)); return '集火聽 ' + a.lead + ' 的';
  });
  await test('坦克的血剩四成：有第二個坦克就換他；沒有就由耐打的近戰補位，說一聲「我頂前面」；血回來再換回去', async () => {
    const w = scene(['wendigo', 'wendigo', 'lich'], ['lich']); w.go(1); const first = w.job('C').front, other = first === 'A' ? 'B' : 'A'; w.hp[first] = 0.3; w.go(1); assert(w.job('C').front === other && !w.job('C').fill, first + J([w.job('C'), w.B.C.mind.tm.crewL.map((o) => [o.id, o.hpf, o.max])]));
    const v = scene(['wendigo', 'dullahan', 'lich'], ['lich'], { seed: 461 }); v.go(1); assert(v.job('B').front === 'A'); v.hp.A = 0.3; v.go(1.5); const j = v.job('B'); assert(j.front === 'B' && j.fill, J(j)); const s = v.posts.filter((q) => q.m.k === CODE.front); assert(s.length === 1 && s[0].p === v.B.B.p, '沒有說、或說了 ' + s.length + ' 次');
    v.hp.A = 1; v.go(1); assert(v.job('B').front === 'A' && !v.job('B').fill, '沒有換回去');
  });
  await test('缺人：沒坦克打帶跑、沒控場抓落單、沒輔助早一點撤、沒主攻手慢慢換', async () => {
    const f = (l) => { const w = scene(l, ['vampire']); w.go(0.8); const s = w.job('A').style; return Object.keys(s).filter((k) => s[k]).join(); };
    assert(f(['vampire', 'lich', 'fortuna']) === 'run', f(['vampire', 'lich', 'fortuna'])); assert(f(['wendigo', 'vampire', 'fortuna']) === 'pick'); assert(f(['wendigo', 'vampire', 'lich']) === 'early'); assert(f(['wendigo', 'lich', 'fortuna']) === 'trade');
  });
  await test('有人倒下、復活，不到半秒就重新分', async () => {
    const w = scene(['wendigo', 'vampire', 'lich'], ['lich'], { seed: 463 }); w.go(1); assert(w.job('C').lead === 'B'); w.hp.B = null; w.room.kill(w.B.B.p, null, { w: 0, dir: 0 }); w.go(0.7); assert(!w.B.B.p.alive, '沒有倒下'); assert(w.job('C').lead && w.job('C').lead !== 'B', J(w.job('C')));
    w.hp.B = 1; for (let i = 0; i < 12 * SEC && !w.B.B.p.alive; i++) w.go(1 / SEC); w.room.debug(w.B.B.p, { cmd: 'tp', x: w.B.C.p.x - 20, y: w.B.C.p.y }); w.go(0.8); assert(w.job('C').lead === 'B', '復活之後沒有重新分 ' + J(w.job('C')));
  });
  await test('只有自己一個人、或沒有隊友的模式：不分工', async () => {
    const w = scene(['vampire'], ['lich']); w.go(1); assert(!w.B.A.mind.tm.post && w.B.A.mind.tm.crewL.length <= 1); const m = scene(['wendigo', 'lich'], ['vampire']); m.B.A.limit({ norole: true }); m.B.A.mind.tm.job = null; m.go(1); assert(!m.B.A.mind.tm.job, '關掉了還在分');
  });
  await test('真人隊友不派工作；真人玩坦克的話算有坦克，後排照他站的地方站', async () => {
    const w = squad(470), me = w.man('我', 'wendigo', OX - 40, OY, 0), a = w.bot('A', 'vampire', OX - 90, OY + 30, 0), b = w.bot('B', 'lich', OX - 110, OY - 30, 0), e = w.man('敵', 'lich', OX + 90, OY, 1); w.start(); w.run(SEC * 2, () => { full(me); full(a.p); full(b.p); full(e); });
    for (const q of [a, b]) { const J1 = q.mind.tm.job, all = [J1.open, J1.front, J1.lead, J1.back, J1.rear, J1.last].concat(J1.cc); assert(!all.includes(me.id), '派了工作給真人：' + J(J1)); assert(J1.ref === me.id && !J1.style.run && J1.lead === a.p.id, J(J1)); }
  });

  group('照著做');
  const steady = (t) => [0, Math.PI, 60];
  await test('輪流退下去補血：受傷、隊友還在頂、補給在附近，就先去補再回來；血滿的人不走', async () => {
    const go = (k, seed) => { const w = squad(seed, { plain: true }), S = w.room.map.supplies[0], x = S.x + 120, y = S.y + 60, a = w.bot('A', 'vampire', x, y, 0), b = w.bot('B', 'wendigo', x + 30, y + 10, 0), e = w.man('敵', 'lich', x + 130, y + 10, 1, steady); w.start(); a.p.hp = a.p.maxHp * k; let heal = 0, why = 0; const h0 = a.p.hp; w.run(SEC * 5, () => { full(b.p); full(e); if (a.mind.plan.id === 'loot') heal++; }); why = a.mind.ch.log.filter((c) => c.opts.some((q) => q.why.includes('r_heal'))).length; return { heal, why, up: a.p.hp - h0 }; };
    const l = [471, 472, 473].map((s) => go(0.45, s)), n = [471, 472, 473].map((s) => go(1, s)); assert(l.filter((q) => q.up > 20 && q.why > 0).length >= 2, '沒有去補：' + J(l)); assert(n.every((q) => !q.why), '血滿也退下去補：' + J(n)); return `補了 ${l.map((q) => Math.round(q.up)).join('、')}`;
  });
  await test('有人繞到後面咬後排：被咬的人喊「後面有人」，附近的人改打他', async () => {
    let said = 0, turn = 0; const N = 4; for (let g = 0; g < N; g++) { const w = squad(480 + g, { plain: true }), t = w.bot('T', 'wendigo', OX + 30, OY, 0), c = w.bot('C', 'vampire', OX - 60, OY + 40, 0), f = w.bot('F', 'fortuna', OX - 130, OY, 0), e = w.man('正面', 'wendigo', OX + 90, OY, 1, steady), r = w.man('突擊', 'dullahan', OX - 175, OY, 1, (k) => [k % 20 < 3 ? CFG.IN.FIRE : 0, 0, 40]); w.start(); w.tough(e); w.tough(r); for (const b of [t, c, f]) { b.mind.tm.sneakAt = undefined; b.mind.tm.sneak = null; b.mind.tm.said = {}; } w.run(SEC * 4, () => { for (const b of [t, c, f]) full(b.p); if (dist(r, f.p) > 50) w.put(r, f.p.x - 34, f.p.y); if (c.mind.T && c.mind.T.id === r.id) turn++; }); const q = w.posts.filter((z) => z.m.k === CODE.sneak); if (q.length && q[0].m.who === r.id) said++; assert(q.length <= 3, '一直喊：' + q.length); }
    assert(said >= 3, `四次只喊了 ${said} 次`); assert(turn > 60, '附近的人沒有回防：' + turn); return `喊了 ${said}/${N} 次`;
  });
  await test('沒有敵人的時候坦克帶頭，輔助走在最後面', async () => {
    let ok = 0, all = 0; for (let g = 0; g < 3; g++) { const w = squad(490 + g, { plain: true }), f = w.bot('F', 'fortuna', OX - 20, OY + 20, 0), v = w.bot('V', 'vampire', OX, OY - 20, 0), t = w.bot('T', 'wendigo', OX + 20, OY, 0); w.man('遠', 'lich', 1040, 690, 1, steady); w.start(); let x = t.p.x, y = t.p.y; w.run(SEC * 9, (i) => { for (const b of w.bots) full(b.p); if (i % 15) return; const dx = t.p.x - x, dy = t.p.y - y, d = Math.hypot(dx, dy); x = t.p.x; y = t.p.y; if (d < 18 || i < 60) return; all++; if ((f.p.x - x) * dx + (f.p.y - y) * dy < 0) ok++; }); }
    assert(all > 8 && ok / all > 0.7, `輔助在坦克後面的時候只有 ${ok}/${all}`); return `${ok}/${all}`;
  });
  await test('整隊：有人傷得重就一起到補給旁邊，補好再出發；滿血不會整隊', async () => {
    const go = (k) => { const w = squad(495, { plain: true }), a = w.bot('A', 'wendigo', OX, OY, 0), b = w.bot('B', 'vampire', OX - 30, OY + 20, 0), c = w.bot('C', 'lich', OX - 30, OY - 20, 0); w.man('遠', 'lich', 1040, 690, 1, steady); w.start(); a.p.hp = a.p.maxHp; b.p.hp = b.p.maxHp; c.p.hp = c.p.maxHp * k; let camp = 0; w.run(SEC * 10, () => { if (a.mind.plan.id === 'camp') camp++; }); return { camp, hp: c.p.hp / c.p.maxHp }; };
    const l = go(0.4), n = go(1); assert(l.camp > 20 && l.hp > 0.7, '沒有整隊：' + J(l)); assert(!n.camp, '沒有人受傷也整隊：' + J(n)); return `血 40% → ${Math.round(l.hp * 100)}%`;
  });
  finish();
})();
