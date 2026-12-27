'use strict';
/*
 * PIXEL ARENA - 夢魘的角色組合戰術（V0.49）的測試：十套，每一套擺一個適合的場面，從喊到做完；加上每一套自己的重點（落在拍子上、丟到背後、關在結界裡…）
 * 場景工具在 test/squad.js。有沒有比較會贏用 node tools/bots.js team nightmare+coin … 量，這裡只看有沒有照規則做。
 *   執行： npm run test:combo      COMBO_ONLY=文字 只跑名字符合的幾項
 */
const H = require('./harness.js'), { squad } = require('./squad.js');
const { group, assert, finish, CFG } = H, IN = CFG.IN, ONLY = process.env.COMBO_ONLY;
const test = (name, fn) => (ONLY && !name.includes(ONLY) ? Promise.resolve() : H.test(name, fn));
const CH = require('../shared/characters.js'), LINES = require('../shared/lines.js'), BEATS = require('../shared/beats.js'), W = require('../shared/weapons.js'), { ACT } = W;
const { PLAYS, BY } = require('../server/playbook-plays.js');
const SEC = CFG.TICK_RATE, CODE = LINES.CODE, J = JSON.stringify, NEW = PLAYS.filter((D) => D.combo), X = 480, Y = 320;
const full = (p, k) => { p.hp = p.maxHp * (k || 1); }, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const slow = (t) => (t % 60 < 6 ? IN.DOWN : t % 60 > 30 && t % 60 < 36 ? IN.UP : 0), still = () => [0, Math.PI, 60];

// us、them：[角色, x, y, 劇本, 幾成血]；o.only 只開某幾套戰術。空曠的地圖，一般的團隊擊倒賽
function team(seed, us, them, o) {
  o = o || {}; const w = squad(seed, Object.assign({ mode: 'clash', map: 't_open35' }, o.room));
  w.B = us.map(([c, x, y], i) => w.bot('電腦·A' + i, c, X + x, Y + y, 0)); w.E = them.map(([c, x, y, s], i) => w.man('敵' + i, c, X + x, Y + y, 1, s)); for (const b of w.B) b.limit({ only: o.only || [] }); w.calm = true; w.start(); w.room.debug(w.B[0].p, { cmd: 'clash', goal: 999 });
  us.forEach(([, , , , h], i) => { if (h) full(w.B[i].p, h); }); for (const e of w.E) w.tough(e, o.tough); if (o.set) o.set(w); w.run(6); w.calm = false; return w;
}
const sum = (w, id) => { const o = { ask: 0, go: 0, done: 0, win: 0, miss: 0 }; for (const b of w.B) { const q = (b.stats.play || {})[id]; if (q) for (const k in o) o[k] += q[k]; } return o; };
const clean = (w) => { const b = w.B.find((q) => q.stats.errors); assert(!b, b && b.lastError && b.lastError.stack); };
// 指揮已經在台上、正在演奏第幾首
const stage = (i, song) => (w) => { w.room.debug(w.B[i].p, { cmd: 'maestro', up: 1, song }); w.at.delete(w.B[i].p); };

const S = {
  cannon: { us: [['goliath', -120, 0], ['dullahan', -140, 24], ['vampire', -110, -30]], them: [['fortuna', 60, 0, slow]] },
  cell: { us: [['miko', -120, 0], ['goliath', -70, 10], ['vampire', -100, -30]], them: [['vampire', 20, 0, slow]] },
  verdict: { us: [['fortuna', -110, 0], ['goliath', -50, 0], ['vampire', -100, 40]], them: [['wendigo', 20, 0, still]] },
  rouse: { us: [['goliath', -50, 0], ['fortuna', -110, 0]], them: [['wendigo', 20, 0, still], ['vampire', 30, 40, still]] },
  domino: { us: [['lich', -120, 0], ['vampire', -60, 20], ['dullahan', -70, -30]], them: [['wendigo', 0, 0, slow], ['vampire', 40, 20, slow]] },
  courier: { us: [['goliath', -120, 0], ['yulefiend', -140, 26], ['vampire', -100, -30]], them: [['lich', 40, 0, slow]] },
  herd: { us: [['skinwalker', 34, 0], ['goliath', -120, 0]], them: [['vampire', 0, 0, still]], set: (w) => w.room.debug(w.B[0].p, { cmd: 'skin', c: 'lich', name: '某人' }) },
  bath: { us: [['lich', -120, 0], ['vampire', -60, 20]], them: [['dullahan', 0, 0, slow], ['fortuna', 40, 20, slow]], keep: (w) => { if (w.B[1].p.bf && w.B[1].p.bf.n < 80) w.room.debug(w.B[1].p, { cmd: 'blood', n: 88 }); } },
  tempo: { us: [['conductor', -160, 60], ['goliath', -90, 0], ['dullahan', -40, 24], ['wendigo', -44, -20], ['vampire', -60, 40]], them: [['wendigo', 10, 0, still]], set: stage(0, 2) },
  encore: { us: [['conductor', -190, 60], ['vampire', -40, 0], ['dullahan', -40, 30]], them: [['wendigo', 10, 0, still], ['vampire', 20, 40, still]], set: stage(0, 3), hurt: 0.45 }
};
async function main() {
  console.log('PIXEL ARENA 夢魘的角色組合戰術測試');
  group('資料');
  await test('十套角色組合：名稱照原文，每一套都有步驟數、退路、一句話說明；給真人的位置寫了要做什麼；重來喊的是「放手打，我拉你們」', async () => {
    assert(NEW.map((D) => LINES.PLAYS[D.code].name).join() === '砲彈,死牢,重判,甦醒,骨牌,快遞,趕羊,血池,聽拍子,重來', NEW.map((D) => D.id).join());
    for (const D of NEW) { assert(D.how && D.steps >= 1 && D.back !== undefined && D.span > 0, D.id); for (const s of ['a', 'b', 'c']) { const u = LINES.JOB[D.id]; if (u && u[s]) assert([...u[s]].length <= 10, u[s]); if (s !== 'c' && !(D.need && D.need[s]) && D.first !== s) assert(u && u[s], D.id + ' ' + s); } assert([...LINES.text(CODE.play, 1, 0, '', D.code)].length <= LINES.MAX, D.id); }
    assert(LINES.text(CODE.play, 1, 0, '', BY.encore.code) === '放手打，我拉你們' && LINES.text(CODE.play, 1, 0, '', BY.cannon.code) === '戰術：砲彈'); return NEW.length + ' 套';
  });

  group('擺一個適合的場面，從喊到做完');
  for (const D of NEW) await test(`「${LINES.PLAYS[D.code].name}」：${D.how}`, async () => {
    const s = S[D.id], tot = { ask: 0, go: 0, done: 0, win: 0, miss: 0 };
    for (let g = 0; g < 14 && !tot.done; g++) {      // 開局擺不擺得出來要看運氣（「重來」48 個開局大約一半喊得出來），多試幾個
      const w = team((s.seed || 1600) + g * 7, s.us, s.them, { only: [D.id], set: s.set });
      w.run((s.sec || 45) * SEC, () => { if (s.keep) s.keep(w); for (const e of w.E) if (e.alive) full(e); for (const b of w.B) if (b.p.alive) full(b.p, s.hurt && b.mind.tm.play && b.mind.tm.play.st === 'go' ? s.hurt : 1); return sum(w, D.id).done > 0; }); clean(w); const o = sum(w, D.id); for (const k in tot) tot[k] += o[k];
    }
    assert(tot.go > 0, '沒有開始過：' + J(tot)); assert(tot.done > 0, '沒有做完過：' + J(tot)); return `喊 ${tot.ask}、開始 ${tot.go}、做完 ${tot.done}`;
  });
  group('每一套自己的重點');
  const watch = (w, f) => { const o = w.on; w.on = (e) => { if (o) o(e); f(e); }; };
  // 照場面跑到這一套開始，再跑 sec 秒；each(現在這一套) 每一刻看
  const play = (id, seed, sec, each, o) => { for (let g = 0; g < 8; g++) { const r = once(id, seed + g * 37, sec, each, o); if (r.p) return r; } return {}; };      // 有些開局擺不出來（招先用掉了）：換一局
  const once = (id, seed, sec, each, o) => {
    const s = S[id], w = team(seed, s.us, s.them, Object.assign({ only: [id], set: s.set }, o)); let p = null, end = 0;
    w.run(60 * SEC, (i) => { for (const e of w.E) if (e.alive) full(e); for (const b of w.B) if (b.p.alive) full(b.p); const q = w.B.map((b) => b.mind.tm.play).find((x) => x && x.id === id && x.st === 'go'); if (q && !p) { p = q; end = i + sec * SEC; } if (p) { if (each) each(w, p, i); return i >= end; } }); clean(w); return { w, p };
  };
  await test('砲彈：講好了歌利亞就先不舉劍，被丟的人馬上答應；落在他旁邊、砸得到人；落地之後大家才放招', async () => {
    let hit = 0, n = 0; for (let g = 0; g < 4; g++) { let land = null, heft = 0, early = 0; const r = play('cannon', 1700 + g, 3.6, (w, p) => { if (!land && w.B[0].p.gs) heft++; if (!w._w) { w._w = true; watch(w, (e) => { if (e[0] === 'gld' && !land) land = e; if (e[0] === 'cs' && e[1] === w.B[1].p.id && e[2] === 1 && !land) early++; }); } }); assert(r.p, '沒有開始'); if (!land) continue; n++; assert(heft === 0, '講好了還舉劍'); assert(early === 0, '還沒落地就先放招'); assert(Math.hypot(land[3] - r.w.E[0].x, land[4] - r.w.E[0].y) < 220); if (land[6] > 0) hit++; }
    assert(n >= 3, `四次丟出去 ${n} 次`); assert(hit >= 2, `丟了 ${n} 次、砸到 ${hit} 次`); return `四次丟出去 ${n} 次、砸到 ${hit} 次`;
  });
  await test('快遞：落在他背後，煙囪放在落點，人先躲開；之後從那座煙囪鑽出來', async () => {
    let back = 0, set = 0, away = 0, pop = 0; for (let g = 0; g < 4; g++) { let land = null, far = 0, st = null, on = false; const r = play('courier', 1750 + g, 11, (w) => { if (!on) { on = true; watch(w, (e) => { if (e[0] === 'gld' && !land) { land = { x: e[3], y: e[4], gx: w.B[0].p.x, gy: w.B[0].p.y, fx: w.E[0].x, fy: w.E[0].y }; } if (e[0] === 'yfl' && land && st && Math.hypot(st.x - w.B[1].p.x, st.y - w.B[1].p.y) > 60) far = Math.max(far, 95); }); } if (land) { for (const s of w.room.stacks) if (!st && s.o === w.B[1].p.id && Math.hypot(s.x - land.x, s.y - land.y) < 50) st = s; if (st) far = Math.max(far, Math.hypot(w.B[1].p.x - st.x, w.B[1].p.y - st.y)); } }); if (!land) continue; if (Math.hypot(land.x - land.gx, land.y - land.gy) > Math.hypot(land.fx - land.gx, land.fy - land.gy) - 12) back++; if (st) set++; if (far > 90) away++; if ((r.w.B[1].stats.pops || 0) > 0) pop++; }
    assert(back >= 3 && set >= 3 && away >= 3, J([back, set, away, pop])); assert(pop >= 1, '沒有鑽出來過'); return `四次：背後 ${back}、放好煙囪 ${set}、躲開 ${away}、鑽出來 ${pop}`;
  });
  await test('死牢、重判、甦醒：手上有關鍵招的人自己喊（隊友不知道他好了沒有），歌利亞不會先喊', async () => {
    for (const id of ['cell', 'verdict', 'rouse']) { const D = BY[id], key = { cell: 'miko', verdict: 'fortuna', rouse: 'fortuna' }[id]; for (let g = 0; g < 2; g++) { const r = play(id, 1740 + g, 0.2); assert(r.p, id + ' 沒有開始'); const by = r.w.B.find((b) => b.p.id === r.p.by); assert(by.p.chr.id === key, id + ' 是 ' + by.p.chr.id + ' 喊的'); assert(r.w.B.find((b) => b.p.id === r.p[D.first === 'a' ? 'b' : 'a']).p.chr.id === 'goliath'); } }
  });
  await test('死牢：關住了歌利亞才開勇士歌利亞、走進去砍到他；重判：歌利亞舉起來了才道破，劍落下的時候他還在混亂', async () => {
    let champ = 0, cut = 0, late = 0, n = 0; for (let g = 0; g < 4; g++) { let on = false, cage = 0, c = 0, k = 0; play('cell', 1760 + g, 6, (w, p, i) => { const gol = w.B[1].p; if (!on) { on = true; watch(w, (e) => { if (e[0] === 'hit' && e[2] === gol.id && cage) k++; }); } if (!cage && w.room.wards.some((z) => z.up || z.st > 0 || w.room.time >= (z.at || z.t0 || 0))) cage = i; if (gol.gol && !c) c = i; }); if (c) { champ++; assert(cage && c >= cage, '還沒關住就先開了'); } if (k) cut++; }
    for (let g = 0; g < 4; g++) { let up = 0, say = 0, on = false, x = null; play('verdict', 1780 + g, 4, (w, p, i) => { const gol = w.B[1].p; if (gol.gs && !up) up = w.room.tick; if (!on) { on = true; watch(w, (e) => { if (e[0] === 'utr' || (e[0] === 'cs' && e[1] === w.B[0].p.id && e[2] === 1 && (CH.skillByUid(w.B[0].p.chr, e[5]) || {}).kind === 'utter')) say = say || w.room.tick; if (e[0] === 'hit' && e[1] === w.E[0].id && e[2] === gol.id && !x) x = { fear: w.E[0].fear ? 1 : 0, dmg: e[3] }; }); } }); if (say) { n++; assert(up && say >= up, '還沒舉劍就先道破了'); } if (x && x.fear) late++; }
    assert(champ >= 2 && cut >= 3, J([champ, cut])); assert(n >= 3 && late >= 3, J([n, late])); return `死牢砍到 ${cut}/4；重判在混亂中砍到 ${late}/4`;
  });
  await test('甦醒：線沒連著就不喊；修正之後馬上再開一次勇士歌利亞', async () => {
    let two = 0; for (let g = 0; g < 3; g++) { let n = 0, was = false; const r = play('rouse', 1800 + g, 9, (w) => { const o = !!w.B[0].p.gol; if (o && !was) n++; was = o; }); assert(r.p, '沒有開始'); if (n >= 2 || (n >= 1 && was)) two++; }
    assert(two >= 2, `三次裡再開了 ${two} 次`); const s = S.rouse, w = team(1810, s.us, s.them, { only: ['rouse'] }); w.room.debug(w.B[0].p, { cmd: 'goliath', champ: 5 }); w.run(12, () => { for (const e of w.E) full(e); }); const M = w.B[1].mind, near = M.knownMates(M.look.now), f = M.T || M.near[0]; const t = M.look.ties; M.look.ties = []; assert(!BY.rouse.plan(M, f, near, M.look.now), '線沒連著還是喊了'); M.look.ties = t; return `${two}/3`;
  });
  await test('骨牌：真的串住兩個人才喊，全隊打同一個；趕羊：從另一邊撕皮，他往歌利亞那邊跑', async () => {
    let same = 0; for (let g = 0; g < 3; g++) { const r = play('domino', 1820 + g, 0.3); assert(r.p, '沒有開始'); assert(r.w.E.filter((e) => e.link).length >= 2 || r.w.room.links.length, '沒有串住就喊了'); if (r.w.B.slice(1).filter((b) => b.mind.T && b.mind.T.id === r.p.who).length >= 1) same++; } assert(same >= 2, '沒有打同一個：' + same);
    let closer = 0; for (let g = 0; g < 3; g++) { let d0 = 0, d1 = 1e9; play('herd', 1840 + g, 2.5, (w) => { const d = dist(w.E[0], w.B[1].p); if (!d0) d0 = d; d1 = Math.min(d1, d); }); if (d1 < d0 - 25) closer++; } assert(closer >= 2, '沒有往歌利亞那邊跑：' + closer); return `同一個 ${same}/3、往劍下跑 ${closer}/3`;
  });
  await test('聽拍子：會暴擊、揮得不快的普攻多半落在拍子上（前後 0.12 秒）；歌利亞的大劍不用等；沒有在演奏中板就不喊', async () => {
    const hit = { beat: 0, off: 0 }; for (let g = 0; g < 10; g++) { let on = false; play('tempo', 1860 + g, 4, (w, p) => { if (on) return; on = true; watch(w, (e) => { if (e[0] !== 'hit' || e[1] !== p.who) return; const b = w.B.find((v) => v.p.id === e[2]), q = b && b.p; if (!q || !q.sgF || e[7] !== q.w || !(W.WEAPONS[q.w].cooldown >= 0.5) || W.WEAPONS[q.w].heft) return; if (Math.abs(BEATS.off(w.room.time - q.sgF.play.t0)) < 0.14) hit.beat++; else hit.off++; }); }); }
    assert(hit.beat >= 4 && hit.beat >= hit.off, J(hit));      // 隨便打的話大約三成落在這個範圍裡
    const s = S.tempo, w = team(1870, s.us, s.them, { only: ['tempo'], set: stage(0, 1) }); w.run(12 * SEC, () => { for (const e of w.E) full(e); for (const b of w.B) full(b.p); }); assert(sum(w, 'tempo').ask === 0, '慢板的時候也喊了'); assert(!BY.tempo.sharp(w.B[1].mind, { me: true, c: w.B[1].p.chr }) && BY.tempo.sharp(w.B[2].mind, { me: true, c: w.B[2].p.chr }), '誰要對拍子'); return `拍子上 ${hit.beat} 下、不在 ${hit.off} 下`;
  });
  await test('重來：喊「放手打，我拉你們」之後大家往前壓；從頭再奏讓大家回到開打以前的生命；沒有人在打就不喊', async () => {
    const s = S.encore, open = (g) => team(1880 + g * 11, s.us, s.them, { only: ['encore'], set: s.set }); let w = open(0), p = null, low = 0, wg = 0, back = 0, said = null; for (let g = 0; g < 8 && !p; g++) { w = open(g); w.run(45 * SEC, () => { for (const e of w.E) if (e.alive) full(e); const q = w.B[0].mind.tm.play; if (q && q.id === 'encore' && !p && q.st === 'go') p = q; for (const b of w.B.slice(1)) if (b.p.alive) full(b.p, p && !p.done1 ? 0.5 : 1); if (p) { if (w.B[1].mind.plan.id === 'strike') wg++; if (w.B[0].p.dc) p.done1 = true; if (p.done1 && !w.B[0].p.dc) { back++; return true; } } }); clean(w); } assert(p, '沒有喊'); assert(wg > 10, '沒有往前壓：' + wg); assert(back, '沒有從頭再奏');
    said = w.posts.find((q) => q.m.k === CODE.play); assert(said && LINES.text(CODE.play, 1, 0, '', said.m.num) === '放手打，我拉你們'); low = Math.min(...w.B.slice(1).map((b) => b.p.hp / b.p.maxHp)); w.run(3); assert(w.B.slice(1).every((b) => b.p.hp / b.p.maxHp > 0.9), '沒有回到開打以前的生命：' + low);
    const v = team(1881, s.us, [['wendigo', 420, 200, still]], { only: ['encore'], set: s.set }); v.run(25 * SEC, () => { for (const b of v.B) full(b.p); full(v.E[0]); v.put(v.E[0], 950, 600); }); assert(sum(v, 'encore').ask === 0, '沒有人在打也喊了'); return 'ok';
  });
  await test('真人先放了結界、指引：拿大劍的夢魘不用問，自己接上死牢、重判', async () => {
    let on = {}; for (const [id, c, key] of [['cell', 'miko', IN.SKILL2], ['verdict', 'fortuna', IN.SKILL]]) for (let g = 0; g < 3; g++) { const w = squad(1900 + g, { mode: 'clash', map: 't_open35' }), me = w.man('我', c, X - 110, Y, 0, (t, m) => [m.on && m.on++ < 5 ? key : 0, 0, 110]), a = w.bot('電腦·A', 'goliath', X - 60, Y + 20, 0), e = w.man('敵', 'vampire', X, Y, 1, still); a.limit({ only: [id, 'lock'] }); w.start(); w.tough(e); w.run(20); w.men[0].on = 1; let saw = 0; w.run(SEC * 3, () => { full(me); full(a.p); const p = a.mind.tm.play; if (p && p.man && p.id === id && p.role === 'b') saw = 1; }); on[id] = (on[id] || 0) + saw; assert(!w.posts.some((q) => q.m.k === CODE.play), '還是去問了'); }
    assert(on.cell >= 2 && on.verdict >= 2, J(on)); return J(on);
  });
  finish();
}
main();
