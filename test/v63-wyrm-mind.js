'use strict';
/*
 * PIXEL ARENA - 正式角色「林德蠕龍」（V0.63）：電腦對手與夢魘的測試（機制的測試在 test/v63-lindworm.js）
 *
 * 和 test/v62-rose.js 的「電腦與夢魘」同一套做法：test/squad.js 直接在這個行程裡開房間，不開網路連線。
 *
 *   執行： node test/v63-wyrm-mind.js        WM_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js');
const { group, assert, finish, CFG, IN } = H;
const CH = require('../shared/characters.js'), W = require('../shared/weapons.js'), ROLES = require('../shared/roles.js'), LINES = require('../shared/lines.js');
const { squad, OX: SX, OY: SY } = require('./squad.js');
const Bots = require('../server/bots.js'), Book = require('../server/playbook.js'), Rivals = require('../server/playbook-rivals.js'), Lineup = require('../server/lineup.js');
const test = (n, f) => (process.env.WM_ONLY && n.indexOf(process.env.WM_ONLY) < 0 ? null : H.test(n, f));
const { WEAPONS } = W, WI = W.weaponConfig.index, LW = CH.get('lindworm'), CLAW = WEAPONS[WI.wyrmclaw], PUFF = WEAPONS[WI.venombreath];
const sec = (s) => Math.round(s * CFG.TICK_RATE), dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), J = JSON.stringify;
CH.define({ id: 't_tank63m', name: '測試厚血', stats: { hp: 900 }, weapons: ['dagger'] });
const says = (w, id) => w.posts.filter((p) => LINES.KINDS[p.m.k].id === id);
// 把林德蠕龍的身體朝 aim 的反方向鋪直
const lay = (w, p, x, y, aim) => { w.put(p, x, y, aim); w.room.debug(p, { cmd: 'wyrm', lay: 1 }); };
// 揮了哪幾段、哪幾種打中了誰
const tally = (w, p) => { const o = { claw: [0, 0, 0], puff: 0, tail: {}, hit: 0 }; w.on = (e) => { if (e[0] === 'sw' && e[1] === p.id) { if (e[2] === WI.wyrmclaw) o.claw[e[3]]++; else if (e[2] === WI.venombreath) o.puff++; } if (e[0] === 'hit' && e[2] === p.id && e[3] > 0) { o.hit++; if (e[7] === WI.wyrmclaw && e[13]) o.tail[e[1]] = (o.tail[e[1]] || 0) + 1; } }; return o; };

(async () => {
  group('資料');
  await test('打法資料寫齊（自己對每個正式角色、每個正式角色對牠、測試用角色）；理由、線索、短句都有字', () => {
    const all = CH.visible(false).map((c) => c.id).filter((id) => !/^t_/.test(id)), B = Book.BOOK.lindworm; assert(B && B.style && B.reason && typeof B.hold === 'function', '沒有打法'); assert(all.includes('lindworm'), '不是正式角色');
    for (const id of all) { assert(B.vs[id] && B.vs[id].note && Math.abs(B.vs[id].edge) <= 1, '少了對 ' + id); assert(Book.BOOK[id].vs.lindworm && Book.BOOK[id].vs.lindworm.note, id + ' 少了對林德蠕龍'); }
    for (const k in Rivals.RIVALS) assert(Array.isArray(Rivals.RIVALS[k].vs.lindworm), k + ' 少了對林德蠕龍');
    for (const k of ['rsn_gate', 'rsn_scale', 'rsn_far', 'rsn_worn']) assert(LINES.FOR[k], '理由沒有字：' + k);
    for (const k of ['gate', 'anxious', 'worn']) assert(typeof LINES.REASON.CLUE[k] === 'function' && LINES.REASON.CLUE[k]([1, 2], () => '某人'), '線索沒有字：' + k);
    const K = LINES.KINDS, last = K[LINES.CODE.bar]; assert(last && last.id === 'bar' && LINES.CODE.bar === 117 && last.saw.length <= LINES.MAX, '短句'); return '短句第 ' + LINES.CODE.bar + ' 句「' + last.saw + '」';      // V0.64：後面多了獵犬的四句，不再是最後一句（代號不能變）
  });
  await test('定位：坦克；隊上另外有坦克、又沒有控場就當控場（挑角色、分工都照這個算）', () => {
    const r = ROLES.of(LW, 0, 0); assert(r.main === 'tank' && r.flex === 'control' && r.is.awe, J(r));
    const A = Bots.ARCHETYPES, i = A.findIndex((a) => a.c === 'lindworm'), order = [i].concat(A.map((a, k) => k).filter((k) => A[k].c === 'lich' || A[k].c === 'vampire'));
    assert(Lineup.pick(order, [{ c: 'vampire' }], 3) === i && Lineup.mainOf('lindworm') === 'tank', '挑角色的時候照坦克算'); assert(A[Lineup.pick(order, [{ c: 'wendigo' }, { c: 'vampire' }], 3)].c !== 'lindworm', '隊上有坦克了就先挑別的定位');
    const main = (mates) => { const w = squad(6301, { plain: true }), a = w.bot('A', 'lindworm', SX - 60, SY, 0); mates.forEach((c, k) => w.bot('M' + k, c, SX - 100, SY - 30 + k * 60, 0)); w.man('敵', 'wendigo', SX + 150, SY, 1); w.start(); w.run(sec(2)); const me = a.mind.tm.crewL.find((o) => o.me); assert(me, '沒有分工'); return me.main; };
    assert(main(['vampire', 'banshee']) === 'tank', '沒有別的坦克：' + main(['vampire', 'banshee'])); assert(main(['wendigo', 'vampire']) === 'control', '有溫迪戈、沒控場'); assert(main(['wendigo', 'lich']) === 'tank', '坦克、控場都有'); return '坦克／控場';
  });

  group('一般電腦');
  await test('會選到林德蠕龍（Boss 模式不會）；前爪、尾掃、吐息都會用，尾掃打得到背後的人', () => {
    const l = Bots.ARCHETYPES.filter((a) => a.c === 'lindworm'); assert(l.length >= 1 && l.every((a) => a.boss === false), '清單'); let claw = [0, 0, 0], puff = 0, back = 0;
    for (const lv of ['hard', 'normal']) {
      const w = squad(6310, { plain: true }), a = w.bot('A', 'lindworm', SX - 40, SY, 0, lv), e = w.man('甲', 't_tank63m', SX + 20, SY, 1), f = w.man('乙', 't_tank63m', SX - 120, SY, 1); w.start(); w.tough(e); w.tough(f); w.tough(a.p); const o = tally(w, a.p);
      w.run(sec(14)); claw = claw.map((v, k) => v + o.claw[k]); back += (o.tail[e.id] || 0) + (o.tail[f.id] || 0);
      const v = squad(6311, { plain: true }), b = v.bot('A', 'lindworm', SX - 150, SY, 0, lv), g = v.man('丙', 't_tank63m', SX, SY, 1, (t, m) => (dist(m.p, b.p) < 125 ? IN.RIGHT : 0)); v.start(); v.tough(g); const q = tally(v, b.p); v.run(sec(10)); puff += q.puff;
    }
    assert(claw[0] >= 4 && claw[1] >= 3 && claw[2] >= 3, '前爪三段 ' + claw); assert(back >= 3, '尾掃沒有打到人 ' + back); assert(puff >= 3, '沒有噴毒 ' + puff); return '前爪 ' + claw + '、尾掃命中 ' + back + '、吐息 ' + puff;
  });
  await test('被敵方的身體擋住：不卡在原地——繞過尾巴或一直擠到翻過去（困難、普通）；夢魘的走位把身體當成牆，擋住了就繞或擠', () => {
    const out = [];
    for (const lv of ['hard', 'normal']) {
      const w = squad(6320, { plain: true }), a = w.bot('A', 'wendigo', SX - 70, SY, 0, lv), wy = w.man('龍', 'lindworm', SX, SY - 40, 1), e = w.man('敵', 'lich', SX + 80, SY, 1); w.start(); w.tough(e); w.tough(a.p); lay(w, wy, SX, SY - 40, -Math.PI / 2); let over = 0, best = 1e9;
      w.on = (v) => { if (v[0] === 'lwo' && v[1] === a.p.id) over++; };
      w.run(sec(9), () => { wy.invulnUntil = w.room.time + 1; wy.hp = wy.maxHp; best = Math.min(best, dist(a.p, e)); });      // 龍剛重生還在無敵：電腦不會去打牠，要過去打後面那個
      assert(best < 70, lv + ' 沒有過去：最近 ' + Math.round(best) + ' px'); out.push(lv + (over ? ' 擠過去' : ' 繞過去'));
    }
    // 夢魘：直接擺在身體旁邊，問走位。身體橫著 84 px（y = SY − 24，頭在右邊、尾巴在左邊）；目的地在下面
    const { PX, PY, S, DB } = require('../server/mind.js'), BY = SY - 24;
    const ask = (x) => { const w = squad(6321, { plain: true }), a = w.bot('A', 'wendigo', x, BY - 13.5, 0), wy = w.man('龍', 'lindworm', SX + 40, BY, 1); w.start(); w.tough(a.p); lay(w, wy, SX + 40, BY, 0); w.calm = true; w.put(a.p, x, BY - 13.5, 0); w.run(10, () => { wy.invulnUntil = w.room.time + 1; }); const M = a.mind, now = M.look.now; M.self(now); M.scan(now); M.plan.free = 1; M.T = null; const mv = M.wyrmPass(now, { x, y: BY + 70, nx: x, ny: BY + 70, last: true }); return { M, mv, w, a, wy }; };
    const A = ask(SX + 16); assert(A.M.wy.walls && A.M.wy.walls.length === 21, '沒有把身體當成牆'); assert(A.mv === DB[3] && A.M.wy.sq && A.M.stats.wySqueeze === 1, '中間：應該朝身體擠 ' + J([A.mv, A.M.wy.sq, A.M.wy.go])); A.M.lay(3, 0, 0); assert(PY[S] < BY - 11 && PX[S] === PX[0], '預演的時候穿過身體了 ' + PY[S]);
    const B = ask(SX - 32); assert(B.M.wy.go && B.M.stats.wyAround === 1 && B.M.wy.go.x < SX - 44, '靠近尾巴：應該繞過去 ' + J([B.mv, B.M.wy.go, B.M.wy.sq]));
    // 真的擠：一直按著那個方向，1.5 秒多一點就翻過去
    A.w.men.push({ p: A.a.p, aim: 0, seq: A.a.p.lastSeq, script: () => [IN.DOWN, 0, 60] }); let over = 0; A.w.on = (v) => { if (v[0] === 'lwo' && v[1] === A.a.p.id) over++; }; A.w.run(sec(2.2), () => { A.wy.invulnUntil = A.w.room.time + 1; }); assert(over === 1 && A.a.p.y > BY - 6, '沒有翻過去 ' + J([over, A.a.p.y - BY]));
    return out.join('、') + '；夢魘：中間用擠的、尾巴旁邊用繞的';
  });
  await test('遠程的電腦知道打身體也算：頭在牆後、看得到尾巴就開槍', () => {
    const w = squad(6330, { plain: true }), a = w.bot('A', 'lich', SX - 150, SY, 0, 'hard'), wy = w.man('龍', 'lindworm', SX + 60, SY, 1); w.start(); w.tough(a.p); lay(w, wy, SX + 60, SY, 0); let hit = 0; const h0 = wy.hp + wy.dsc;
    // 把頭的那一點當成看不到（只擋這一條視線）
    const los = w.room.map.lineOfSight.bind(w.room.map); w.room.map.lineOfSight = (x0, y0, x1, y1) => (Math.hypot(x1 - wy.x, y1 - wy.y) < 3 || Math.hypot(x0 - wy.x, y0 - wy.y) < 3 ? false : los(x0, y0, x1, y1));
    w.on = (v) => { if (v[0] === 'hit' && v[1] === wy.id && v[2] === a.p.id) hit++; if (v[0] === 'lws' && v[1] === wy.id) hit++; }; w.run(sec(6)); w.room.map.lineOfSight = los;
    assert(hit >= 2 && wy.hp + wy.dsc < h0, '沒有打身體 ' + hit); return hit + ' 發';
  });

  group('夢魘：眼睛');
  await test('龍鱗、身體、地上的毒液都只從封包來：看得到的才有，自己的也有', () => {
    const w = squad(6340, { plain: true }), a = w.bot('A', 'lich', SX - 120, SY, 0), b = w.bot('B', 'lindworm', SX - 160, SY + 60, 0), wy = w.man('龍', 'lindworm', SX + 40, SY, 1); w.calm = true; w.start(); lay(w, wy, SX + 40, SY, Math.PI); w.room.debug(wy, { cmd: 'wyrm', sc: 12, hurt: 0 }); w.room.debug(wy, { cmd: 'wyrm', pool: { x: wy.x, y: wy.y, dir: Math.PI, t: 3 } }); w.calm = false; w.run(12);
    const t = a.mind.look.tracks.get(wy.id); assert(t && t.sc === 12 && t.scMax === LW.dragonscale.max && t.body && t.body.length === LW.wyrm.segs * 2, '敵人的：' + J(t && [t.sc, t.scMax, t.body && t.body.length]));
    assert(Math.abs(t.body[0] - wy.lw.seg[0]) < 3 && Math.abs(t.body[13] - wy.lw.seg[13]) < 3, '身體的位置'); const z = a.mind.look.haz.find((h) => h.k === 'venom'); assert(z && !z.mine && z.r === 160 && Math.abs(z.arc - 45) <= 1, '毒液 ' + J(z));
    const m = b.mind.look.me; assert(m.sc === LW.dragonscale.max && m.body && m.body.length === 14, '自己的 ' + J([m.sc, m.body && m.body.length]));
    const f = a.mind.foes.get(wy.id); assert(f && f.hpe > wy.hp * 1.3, '沒有把減傷算進去'); return '龍鱗 ' + t.sc + '／' + t.scMax + '、' + t.body.length / 2 + ' 節';
  });

  group('夢魘自己用');
  await test('前爪、尾掃都會出，尾掃掃得到背後的人；搆不到就換吐息', () => {
    let claw = [0, 0, 0], back = 0, puff = 0, errs = 0;
    for (let g = 0; g < 2; g++) {
      const w = squad(6350 + g, { plain: true }), a = w.bot('A', 'lindworm', SX - 40, SY, 0), e = w.man('甲', 't_tank63m', SX + 20, SY, 1), f = w.man('乙', 't_tank63m', SX - 125, SY + 10, 1); w.start(); w.tough(e); w.tough(f); w.tough(a.p); const o = tally(w, a.p);
      w.run(sec(14)); claw = claw.map((v, k) => v + o.claw[k]); back += (o.tail[e.id] || 0) + (o.tail[f.id] || 0); errs += a.mind.stats.errors || 0;
      const v = squad(6352 + g, { plain: true }), b = v.bot('A', 'lindworm', SX - 150, SY, 0), q = v.man('丙', 't_tank63m', SX, SY, 1, (t, m) => (dist(m.p, b.p) < 125 ? IN.RIGHT : 0)); v.start(); v.tough(q); const u = tally(v, b.p); v.run(sec(10)); puff += u.puff; errs += b.mind.stats.errors || 0;
    }
    assert(!errs, '出錯 ' + errs); assert(claw[0] >= 4 && claw[2] >= 3, '前爪 ' + claw); assert(back >= 3, '尾掃沒有打到人 ' + back); assert(puff >= 3, '沒有噴毒 ' + puff); return '前爪 ' + claw + '、尾掃命中 ' + back + '、吐息 ' + puff;
  });
  await test('龍鱗碎了、沒被近戰纏住就退（理由寫的是龍鱗）；被纏住就照打；長回來不再退', () => {
    const w = squad(6360, { plain: true }), a = w.bot('A', 'lindworm', SX - 60, SY, 0), e = w.man('敵', 'lich', SX + 170, SY, 1); w.start(); w.tough(e); w.tough(a.p); let why = 0;
    w.run(sec(3), () => { w.room.debug(a.p, { cmd: 'wyrm', sc: 0, hurt: 0 }); if (a.mind.ch.said && a.mind.ch.said.why === 'rsn_scale') why++; }); const n = a.mind.stats.wyBack || 0, d = dist(a.p, e);
    assert(n > 3 && why > 0 && a.mind.plan.id === 'retreat', '沒有退 ' + J([n, why, a.mind.plan.id])); assert(d > 225, '沒有拉開：' + Math.round(d));
    w.room.debug(a.p, { cmd: 'wyrm', clear: 1 }); w.run(sec(2)); const n2 = a.mind.stats.wyBack || 0; w.run(sec(2)); assert((a.mind.stats.wyBack || 0) === n2 && a.mind.plan.id !== 'retreat', '龍鱗長回來了還在退');
    const v = squad(6361, { plain: true }), b = v.bot('A', 'lindworm', SX - 30, SY, 0), g = v.man('敵', 't_tank63m', SX + 10, SY, 1, (t, m) => { const d = dist(m.p, b.p), a = Math.atan2(b.p.y - m.p.y, b.p.x - m.p.x); return [IN.FIRE | (d > 22 ? (Math.abs(Math.cos(a)) > 0.4 ? (Math.cos(a) > 0 ? IN.RIGHT : IN.LEFT) : 0) | (Math.abs(Math.sin(a)) > 0.4 ? (Math.sin(a) > 0 ? IN.DOWN : IN.UP) : 0) | IN.SPRINT : 0), a, 30]; }); v.start(); v.tough(g); v.tough(b.p); const o = tally(v, b.p);
    v.run(sec(5), () => { v.room.debug(b.p, { cmd: 'wyrm', sc: 0, hurt: 0 }); }); assert((b.mind.stats.wyBack || 0) < 12 && o.claw[0] + o.claw[1] + o.claw[2] >= 3, '被貼著還轉身：' + J([b.mind.stats.wyBack, o.claw])); return '退到 ' + Math.round(d) + ' px';
  });
  await test('不追跑遠的人', () => {
    const w = squad(6365, { plain: true }), a = w.bot('A', 'lindworm', SX - 150, SY, 0), e = w.man('敵', 'lich', SX + 50, SY, 1, () => IN.RIGHT); w.start(); w.tough(e); const x0 = a.p.x; w.run(sec(5));
    assert((a.mind.stats.wyStay || 0) > 0, '沒有停下來'); assert(a.p.x - x0 < 60, '追了 ' + Math.round(a.p.x - x0) + ' px'); return '5 秒只走了 ' + Math.round(a.p.x - x0) + ' px（他走了 ' + Math.round(e.x - SX - 50) + ' px）';
  });
  await test('有要保護的隊友：橫著走過他前面，身體留在敵人和他中間，說「這條路我擋」；之後開一題推理（角色自己的時機）', () => {
    const w = squad(6370, { plain: true }), a = w.bot('A', 'lindworm', SX - 70, SY + 50, 0), m = w.bot('M', 'banshee', SX - 120, SY, 0), e = w.man('敵', 't_tank63m', SX + 150, SY, 1); w.start(); w.tough(e); w.tough(a.p); w.tough(m.p); let done = 0;
    const hold = m.tick.bind(m); m.tick = () => { m.p.x = SX - 120; m.p.y = SY; hold(); };      // 隊友留在原地
    let lo = 1e9, hi = -1e9, mid = 0;
    w.run(sec(12), () => { m.p.x = SX - 120; m.p.y = SY; if (!done && a.mind.stats.wyBar) { done = w.room.tick; const s = a.p.lw.seg; for (let i = 0; i < s.length; i += 2) { lo = Math.min(lo, s[i + 1]); hi = Math.max(hi, s[i + 1]); mid += s[i] / 7; } } });
    assert(a.mind.stats.wyBar >= 1, '沒有擺好：' + J(a.mind.wy.bar)); assert(hi - lo > 50 && mid > m.p.x + 20 && mid < e.x, '身體沒有橫在中間 ' + J([lo, hi, mid].map(Math.round)));
    assert(says(w, 'bar').length >= 1, '沒有說'); const R = a.mind.rs.stats; assert(R.trig.own >= 1, '沒有開題 ' + J(R.trig)); const rec = a.mind.rs.log.find((c) => c.trig === 'own'); assert(rec && rec.clues.some((q) => q.c === 'gate' && q.own), '沒有角色自己的線索 ' + J(rec && rec.clues.map((q) => q.c)));
    return '擺好之後身體上下跨 ' + Math.round(hi - lo) + ' px、在隊友前面 ' + Math.round(mid - m.p.x) + ' px';
  });
  await test('盲點：龍鱗在的時候不看自己的血；血掉到四成以下、龍鱗又碎著才發現（之後的線索不再打折）', () => {
    const w = squad(6375, { plain: true }), a = w.bot('A', 'lindworm', SX - 30, SY, 0), e = w.man('敵', 't_tank63m', SX + 12, SY, 1); w.start(); w.tough(e); const M = a.mind;
    w.run(sec(2), () => { a.p.hp = a.p.maxHp * 0.3; w.room.debug(a.p, { cmd: 'wyrm', clear: 1 }); }); assert(!M.wy.worn && M.wyrmOwnBlind().glance < 1, '龍鱗還在就發現了');
    w.run(sec(2), () => { a.p.hp = a.p.maxHp * 0.3; w.room.debug(a.p, { cmd: 'wyrm', sc: 0, hurt: 0 }); }); assert(M.wy.worn && M.wyrmOwnBlind() === null && M.stats.wyWorn === 1, '沒有發現 ' + J(M.wy.worn)); return '';
  });

  group('夢魘：隊友與對手');
  await test('隊友：手上是槍的人知道哪裡是牠的身體後面', () => {
    const w = squad(6380, { plain: true }), a = w.bot('A', 'lich', SX - 120, SY, 0), b = w.man('龍', 'lindworm', SX - 40, SY - 40, 0), e = w.man('敵', 't_tank63m', SX + 80, SY, 1); w.start(); w.tough(e); w.tough(a.p); lay(w, b, SX - 40, SY - 40, -Math.PI / 2); w.run(sec(1));
    const M = a.mind; assert(M.wy.back && M.wy.back.s.length === 14, '沒有認出隊友的身體'); assert(M.wyrmBehind(SX - 75, SY) > 0, '身體後面'); assert(M.wyrmBehind(SX + 10, SY) === 0 && M.wyrmBehind(SX - 75, SY + 120) === 0, '前面、旁邊不算'); return '';
  });
  await test('對手：純控制的招不丟在牠身上（巫妖的窸窣、恐懼），傷害的招和咒言照打；打的是最近的那一節', () => {
    const cast = {}; let noCc = 0, part = 0, hurt = 0, asked = 0;
    for (let g = 0; g < 3; g++) {
      const w = squad(6390 + g, { plain: true }), a = w.bot('A', 'lich', SX - 110, SY, 0), wy = w.man('龍', 'lindworm', SX + 10, SY, 1); w.start(); w.tough(a.p); lay(w, wy, SX + 60, SY, 0); const h0 = 5000; wy.maxHp = wy.hp = h0;
      w.on = (v) => { if (v[0] === 'cs' && v[1] === a.p.id && v[2] === 1) { const k = CH.skillByUid(a.p.chr, v[5]); if (k) cast[k.kind] = (cast[k.kind] || 0) + 1; } };
      const real = a.mind.wyrmRate; a.mind.wyrmRate = function (k, s, f, r) { asked++; return real.call(this, k, s, f, r); };      // 對牠估每一招的時候都要先過這一關
      w.run(sec(16), () => { if (a.mind.T && a.mind.T.part) part++; }); hurt += h0 - wy.hp;
      if (!g) {      // 直接問：同樣值 0.5 分的一招，打在牠身上還剩多少
        const M = a.mind, f = M.foes.get(wy.id), left = (c, kind) => { const k = CH.skillOfKind(CH.get(c), kind), u = M.wyrmRate(k, Book.about(k), f, { v: 0.5 }); return u ? u.v : 0; }; assert(f, '沒看到牠');
        assert(left('lich', 'whisper') === 0 && left('lich', 'dread') === 0 && left('banshee', 'resound') === 0 && left('skinwalker', 'shed') === 0, '純控制還是想放'); assert(left('lich', 'firewave') === 0.5 && left('happyrose', 'pop') === 0.5 && left('happyrose', 'giggle') === 0.5, '傷害、處決、疊層數的招被擋掉了');
        const kiss = left('succubus', 'kiss'), ram = left('dullahan', 'dash'); assert(kiss > 0.1 && kiss < 0.3, '帶魅惑的只算傷害的部分 ' + kiss); assert(ram > 0.4, '撞得開牠的招 ' + ram); noCc = M.stats.wyNoCc || 0;
      }
    }
    assert(!cast.whisper && !cast.dread, '放了純控制 ' + J(cast)); assert(noCc >= 4 && asked > 0, '沒有判斷過 ' + J([noCc, asked])); assert((cast.firewave || 0) + (cast.gravearms || 0) + (cast.vortex || 0) >= 3 && hurt > 60, '傷害的招沒有放 ' + J(cast) + ' ' + hurt); assert(part > 10, '沒有打身體 ' + part); return J(cast);
  });
  await test('對手：龍鱗碎了、快長回來的時候會回頭補一下；有別的人就先打別人', () => {
    const w = squad(6395, { plain: true }), a = w.bot('A', 'vampire', SX - 60, SY, 0), wy = w.man('龍', 'lindworm', SX + 30, SY, 1), e = w.man('敵', 'lich', SX + 30, SY + 90, 1); w.start(); w.tough(a.p); w.tough(e); w.tough(wy); w.run(sec(1)); const M = a.mind, f = M.foes.get(wy.id), now = M.look.now;
    assert(f && M.wyrmPick(f, now) < 0, '滿血、有別人在：' + M.wyrmPick(f, now)); f.t.sc = 0; f.t.scMax = 30; f.t.scT = now - 6; assert(M.wyrmPick(f, now) > 0.1, '龍鱗碎了 6 秒沒人打：' + M.wyrmPick(f, now)); return '';
  });
  await test('皮行者（困難、夢魘）：附近的龍鱗碎了，沒有對手的時候把準心轉過去看一眼', () => {
    for (const lv of ['hard', 'nightmare']) {
      const w = squad(6397, { plain: true }), a = w.bot('A', 'skinwalker', SX - 30, SY, 0, lv), wy = w.man('龍', 'lindworm', SX + 40, SY - 24, 0), e = w.man('敵', 't_tank63m', SX + 400, SY + 300, 1); w.start(); w.tough(wy);
      w.run(sec(1)); let peek = 0, best = 9; w.put(a.p, SX - 30, SY, Math.PI); w.run(2); const want = Math.atan2(wy.y - a.p.y, wy.x - a.p.x); w.room.debug(wy, { cmd: 'wyrm', sc: 1, hurt: 0 }); w.room.damage(wy, e, 30, { kind: 'bullet', w: 0, dir: 0, kb: 0, stun: 0, x: wy.x, y: wy.y });
      w.run(sec(0.8), () => { if (a.p.lwPeek) peek++; const d = Math.abs(Math.atan2(Math.sin(a.p.aim - want), Math.cos(a.p.aim - want))); best = Math.min(best, d); });
      assert(peek > 0, lv + ' 伺服器沒有叫他看'); assert(best < 0.35, lv + ' 沒有轉過去：差 ' + best.toFixed(2));
    }
    return '';
  });
  await test('同場兩隻林德蠕龍加四名夢魘打 20 秒：大腦沒有出錯；每一刻花的時間和六名別的角色差不多（同一台機器接著量，不超過 1.8 倍）', () => {
    const go = (cs) => { const w = squad(6399, { plain: true }); cs.forEach((c, i) => w.bot('N' + i, c, SX + (i < 3 ? -120 : 120), SY - 60 + (i % 3) * 60, i < 3 ? 0 : 1)); w.start(); for (const b of w.bots) w.tough(b.p, 0.6); const t0 = process.hrtime.bigint(), n = sec(20); w.run(n); const ms = Number(process.hrtime.bigint() - t0) / 1e6 / n; let errs = 0; for (const b of w.bots) errs += b.mind.stats.errors || 0; assert(!errs, '出錯 ' + errs + '：' + (w.bots.find((b) => b.lastError) || {}).lastError); return ms; };
    go(['vampire', 'lich', 'dullahan', 'phantom', 'wendigo', 'banshee']);      // 先跑一次暖機
    const base = Math.min(go(['vampire', 'lich', 'dullahan', 'phantom', 'wendigo', 'banshee']), go(['vampire', 'lich', 'dullahan', 'phantom', 'wendigo', 'banshee'])), wy = Math.min(go(['lindworm', 'lich', 'vampire', 'lindworm', 'wendigo', 'banshee']), go(['lindworm', 'lich', 'vampire', 'lindworm', 'wendigo', 'banshee']));
    assert(wy < base * 1.8 + 0.3, '兩隻林德蠕龍 ' + wy.toFixed(2) + ' 毫秒、沒有的時候 ' + base.toFixed(2)); return '每一刻 ' + wy.toFixed(2) + ' 毫秒（沒有林德蠕龍的六名夢魘 ' + base.toFixed(2) + '；含房間）';
  });

  finish();
})();
