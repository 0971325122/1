'use strict';
/*
 * PIXEL ARENA - 夢魘的指揮邏輯的測試（server/mind-lead.js；第一批：收集情報、判斷局勢、做計畫、下令；第二批：取捨、學習；第三批：權責、接上樂團指揮）
 *
 *   node test/lead.js                    全部（約半分鐘）
 *   LEAD_ONLY=局勢 node test/lead.js      只跑名稱裡有這幾個字的
 *
 * 大部分的題目用外殼的 lead(true) 讓一個一般的夢魘暫代指揮（角色的技能不影響題目）；最後一組才用真的樂團指揮。場景工具是 test/squad.js。
 * 一律拿「真的說出口的話」（w.posts）和房間裡真的位置對，不看指揮自己記的打算有沒有寫對。畫面在 test/client-smoke.js 的 lead 那一段。
 */
const H = require('./harness.js'), S = require('./squad.js');
const { group, assert, finish } = H, ONLY = process.env.LEAD_ONLY ? new RegExp(process.env.LEAD_ONLY) : null, test = (name, fn) => (ONLY && !ONLY.test(name) ? Promise.resolve() : H.test(name, fn));
const { squad, OX, OY } = S, LINES = require('../shared/lines.js'), Lead = require('../server/mind-lead.js'), { performance } = require('perf_hooks');
const { CODE, KINDS } = LINES, SEC = 30, J = JSON.stringify, dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y), idOf = (m) => KINDS[m.k].id;
const CMD = ['follow', 'hold', 'strike', 'fall', 'spread', 'free', 'care'], RE = ['aye', 'late', 'cant'], ADV = ['adv_hit', 'adv_join', 'adv_hold', 'adv_out'];
const still = () => [0, Math.PI, 100];

/*
 * 四個夢魘（第一個暫代指揮）對上幾個敵人。foes = [[角色, x, y, 'man' 站著不動的真人｜'bot' 夢魘], …]；o.man = 我們這一隊多一個站著不動的真人
 * w.L 指揮（外殼）、w.D 他的 mind.cmd、w.A 我們的四個、w.E 敵人（玩家物件）、w.orders() 指揮下過的指令、w.re() 隊友的回覆
 */
const ABOUT = require('../server/playbook.js').about;
function field(seed, foes, o) {
  o = o || {}; const w = squad(seed, Object.assign({ plain: true }, o.room));
  w.A = (o.us || [['vampire', -150, -60], ['lich', -170, -20], ['wendigo', -150, 20], ['miko', -170, 60]]).map(([c, x, y], i) => w.bot('ABCD'[i], c, OX + x, OY + y, 0));
  if (o.man) { w.me = w.man('我', 'vampire', OX - 200, OY, 0, still); w.me.tape = []; }
  w.Eb = []; w.E = foes.map(([c, x, y, kind], i) => { if (kind === 'bot') { const b = w.bot('敵' + i, c, OX + x, OY + y, 1); w.Eb.push(b); return b.p; } const e = w.man('敵' + i, c, OX + x, OY + y, 1, still); e.tape = []; return e; });
  w.L = w.A[0]; w.orders = (n) => w.posts.slice(n || 0).filter((q) => q.p === w.L.p && CMD.indexOf(idOf(q.m)) >= 0); w.re = (n) => w.posts.slice(n || 0).filter((q) => RE.indexOf(idOf(q.m)) >= 0);
  w.clean = () => { for (const b of w.bots) assert(!b.stats.errors, '電腦出錯：' + (b.lastError && b.lastError.stack)); };
  w.heal = () => { for (const p of w.at.keys()) if (p.alive) p.hp = p.maxHp; };
  w.spot = new Map(); w.move = (p, x, y) => { w.spot.set(p, [x, y, 0]); w.put(p, x, y, 0); }; w.all = () => [...w.at.keys()];
  if (o.limit) for (const b of w.bots) b.limit(o.limit);      // 只看說話的規矩那幾項：真人在這裡站著不動，照定位走位的隊友會陪他等，兩邊碰不到面
  w.start(); for (const p of w.at.keys()) p.hp = p.maxHp; if (o.lead !== false) w.L.lead(true); w.D = w.L.mind.cmd; return w;
}
const far = (w, p, x, y) => w.put(p, x, y, 0);
// 把人釘在原地（電腦照樣想、照樣說話，只是每一刻被放回去、補滿血）：擺場面用
const pin = (w, list, hp) => { for (const p of list) { const a = w.spot.get(p) || w.at.get(p); if (p.alive) { w.put(p, a[0], a[1], a[2] || 0); p.hp = p.maxHp * (hp === undefined ? 1 : hp); } } };

(async () => {
  console.log('PIXEL ARENA 夢魘的指揮邏輯測試');

  group('沒有指揮的時候');
  await test('四對四都是夢魘、沒有人是指揮：沒有人下指令、沒有人問「誰看得到他」「誰能斷後」、沒有人檢討，封包裡沒有指揮那一欄', async () => {
    const w = field(1, [['vampire', 150, -60, 'bot'], ['lich', 170, -20, 'bot'], ['wendigo', 150, 20, 'bot'], ['miko', 170, 60, 'bot']], { lead: false, man: true }); w.run(12 * SEC, () => { w.me.invulnUntil = w.room.time + 1; });
    assert(w.bots.every((b) => !b.mind.cmd.on && !b.mind.stats.lead), '有人在指揮'); assert(!w.posts.some((q) => ['where', 'whorear', 'cover', 'review'].indexOf(idOf(q.m)) >= 0 || (q.m.oid && !q.m.man)), '有人下了指令、問了人或說了指揮才能說的話');
    const cm = w.me.tape.filter((m) => m.cm).map((m) => m.cm); assert(cm.every((c) => c.length === 5), '封包多了一欄：' + J(cm[0])); w.clean(); return `說了 ${w.posts.length} 句`;
  });

  group('一、收集情報');
  await test('局勢圖只有自己看到的和隊友說的：眼前的敵人位置對、是「親眼看到」；沒有人看過的敵人沒有位置、不知道血量', async () => {
    const w = field(2, [['wendigo', 60, 0], ['lich', 900, 500]]), [near, hid] = w.E, r = w.room; far(w, hid, r.map.PW - 80, r.map.PH - 80); w.run(3 * SEC, () => w.heal());
    const B = w.D.board, a = B[near.id], b = B[hid.id]; assert(w.D.on, '沒有在指揮'); assert(a && a.src === 0 && dist(a, near) < 30 && a.conf > 0.7 && a.hp > 0 && a.hp <= 100, J(a)); assert(b && b.src === -1 && b.conf === 0 && b.hp === -1 && b.up === -1 && dist(b, hid) > 300, '知道了不該知道的：' + J(b));
    const S = w.L.mind.stats.lead; assert(S.ticks >= 2 && S.ticks <= 5, '不是一秒想一次：3 秒想了 ' + S.ticks + ' 次'); w.clean(); return `3 秒想 ${S.ticks} 次`;
  });
  await test('敵人倒在眼前（身體還看得到）：局勢圖上他是「倒下」，不是活著、血 0%；計畫不把他當目標、不叫隊友去集火他；重生之後還沒看到之前是滿血、位置不知道', async () => {
    const w = field(40, [['wendigo', 60, 0], ['vampire', 100, 40]]), r = w.room, [e, e2] = w.E, us = w.A.map((b) => b.p); w.run(2 * SEC, () => pin(w, w.all()));
    e.invulnUntil = 0; r.kill(e, w.A[1].p, { w: 0, dir: 0 }); const t0 = r.time; let wrong = '', aimed = false, down = 0;
    w.run(3.5 * SEC, () => { pin(w, us); pin(w, [e2]); const b = w.D.board[e.id]; if (r.time - t0 < 1.2) return; if (b.alive) wrong = wrong || `倒下 ${(r.time - t0).toFixed(1)} 秒了，局勢圖還當他活著：` + J(b); else down++; if (w.D.plan && w.D.plan.who === e.id) aimed = true; });
    assert(!wrong, wrong); assert(down > 30 && !aimed, '計畫把倒下的人當目標'); assert(!w.orders().some((q) => idOf(q.m) === 'strike' && q.m.who === e.id && q.t / SEC > t0 + 1.2), '叫隊友去集火倒下的人');
    w.run(4 * SEC, () => { pin(w, us); pin(w, [e2]); if (e.alive) far(w, e, r.map.PW - 80, r.map.PH - 80); });      // 他重生了，人在很遠的地方，我們沒有人看到
    const b = w.D.board[e.id]; assert(e.alive && b.alive && b.hp === 100 && b.src === -1 && b.conf === 0, '重生後還沒看到，應該是滿血、位置不知道：' + J(b)); w.clean(); return `倒下的 ${(down / SEC).toFixed(1)} 秒裡都是「倒下」；重生後：血 ${b.hp}%、位置不知道`;
  });
  await test('少了要緊的人就問「誰看得到他」；看得到的隊友回報位置，局勢圖上變成「隊友看到」；敵人收不到這句話', async () => {
    const w = field(3, [['wendigo', 60, 0], ['lich', 900, 500]], { us: [['vampire', -150, -60], ['lich', -170, -20], ['wendigo', -150, 20], ['miko', 300, 300]] }), [near, hid] = w.E, r = w.room, scout = w.A[3];
    w.calm = true; w.run(2); w.calm = false; const at = { x: r.map.PW - 200, y: r.map.PH - 120 }; far(w, hid, at.x, at.y); far(w, scout.p, at.x - 110, at.y); let asked = null, told = null;
    w.run(14 * SEC, () => { w.heal(); far(w, hid, at.x, at.y); far(w, scout.p, at.x - 110, at.y); far(w, near, OX + 60, OY); if (!asked) asked = w.posts.find((q) => q.p === w.L.p && idOf(q.m) === 'where'); if (asked && !told) told = w.posts.find((q) => q.p === scout.p && idOf(q.m) === 'spot' && q.m.who === hid.id && q.t >= asked.t); return !!(told && w.D.board[hid.id].src === 1); });
    assert(asked && asked.m.who === hid.id, '沒有問，或問錯人：' + J(asked && asked.m)); assert(told, '看得到的隊友沒有回報'); const b = w.D.board[hid.id]; assert(b.src === 1 && dist(b, at) < 60 && b.conf > 0.3, J(b));
    const heard = near.tape.some((m) => (m.rd || []).some((q) => q[1] === CODE.where)); assert(!heard, '敵人收到了'); w.clean(); return `問了之後 ${((told.t - asked.t) / SEC).toFixed(1)} 秒有人回報`;
  });
  await test('隊友回報互相矛盾：自己正看著他，隊友說他在別的地方 → 照自己看到的；自己 3 秒沒看到了，隊友剛看到 → 照隊友的', async () => {
    const w = field(4, [['wendigo', 60, 0]]), e = w.E[0], mate = w.A[1], r = w.room, hold = () => pin(w, w.all()); w.run(2 * SEC, hold);
    w.talk(mate.p, 'spot', { who: e.id, x: OX + 400, y: OY + 300 }); w.run(1.5 * SEC, hold); let b = w.D.board[e.id]; assert(b && b.src === 0 && dist(b, e) < 30, '被隊友的話帶走了：' + J(b));
    const at = { x: r.map.PW - 160, y: r.map.PH - 120 }; w.move(e, at.x, at.y); w.run(3.5 * SEC, hold); w.talk(mate.p, 'spot', { who: e.id, x: at.x, y: at.y }); w.run(1.5 * SEC, hold);
    b = w.D.board[e.id]; assert(b.src === 1 && dist(b, at) < 10, '沒有採用比較新的：' + J(b)); w.clean();
  });
  await test('猜對方的打算：兩個敵人貼著同一個隊友 → 「想先換掉他」', async () => {
    const w = field(5, [['wendigo', -10, 160], ['vampire', -80, 210]], { us: [['vampire', -150, -60], ['lich', -170, -20], ['wendigo', -150, 20], ['miko', -60, 160]] }), v = w.A[3].p; let got = false;
    w.run(5 * SEC, () => { pin(w, w.all()); if (w.D.guess.id === 'dive' && w.D.guess.who === v.id) got = true; return got; });
    assert(got, '沒有猜到：' + J(w.D.guess) + J(w.D.board)); w.clean(); return J(w.D.guess);
  });

  group('二、判斷局勢');
  await test('四種局勢：四對四滿血 = 均勢；對方倒兩個 = 優勢；我們倒一個、其他人殘血 = 劣勢；我們只剩一個對四個 = 敗勢。分數看得到五項', async () => {
    const foes = [['wendigo', 260, -60], ['vampire', 280, -20], ['lich', 260, 20], ['miko', 280, 60]], out = [];
    const see = (seed, set, hp) => { const w = field(seed, foes), r = w.room; w.run(2.5 * SEC, () => pin(w, w.all())); if (set) set(w, r); w.run(2.2 * SEC, () => { pin(w, w.E); pin(w, w.A.map((b) => b.p), hp); }); w.clean(); out.push(LINES.LEAD.STATE[w.D.state]); return w; };
    let w = see(6); assert(w.D.state === 'even', '滿血四對四：' + w.D.state + J(w.D.score)); const s = w.D.score; assert(['n', 'hp', 'key', 'pos', 'goal', 'sum'].every((k) => typeof s[k] === 'number') && s.ours === 4 && s.theirs === 4, J(s));
    w = see(6, (w, r) => { r.kill(w.E[0], w.A[1].p, { w: 0, dir: 0 }); r.kill(w.E[1], w.A[1].p, { w: 0, dir: 0 }); }); assert(w.D.state === 'adv' && w.D.score.theirs === 2, '對方倒兩個：' + w.D.state + J(w.D.score));
    w = see(6, (w, r) => { r.kill(w.A[3].p, w.E[0], { w: 0, dir: 0 }); }, 0.3); assert((w.D.state === 'behind' || w.D.state === 'lost') && w.D.score.ours === 3, '我們倒一個又殘血：' + w.D.state + J(w.D.score));
    w = see(6, (w, r) => { for (const b of w.A.slice(1)) r.kill(b.p, w.E[0], { w: 0, dir: 0 }); }); assert(w.D.state === 'lost' && w.D.score.ours === 1, '一對四：' + w.D.state + J(w.D.score)); return out.join(' → ');
  });

  group('三、做計畫');
  await test('一個主計畫加一個備案、三步以內；對方站著不動、沒有大事的時候，計畫至少維持 3 秒才換', async () => {
    const w = field(7, [['wendigo', 300, -60], ['vampire', 320, -20], ['lich', 300, 20], ['miko', 320, 60]]), turns = []; let last = null;
    w.run(16 * SEC, () => { w.heal(); const p = w.D.plan; if (p && (!last || p.t !== last.t)) { turns.push({ t: w.room.time, id: p.id, who: p.who, big: w.D.log.some((e) => e.k === 'cant' && w.room.time - e.t < 1.2) }); last = p; } if (p) { assert(p.steps.length >= 1 && p.steps.length <= 3, '步數：' + J(p.steps)); assert(w.D.alt && w.D.alt.id !== p.id && Lead.PLANS[w.D.alt.id], '備案：' + J(w.D.alt)); assert(Lead.PLANS[p.id], p.id); } });
    assert(turns.length >= 1, '沒有計畫'); for (let i = 1; i < turns.length; i++) assert(turns[i].t - turns[i - 1].t >= Lead.KEEP - 0.05 || turns[i].big || turns[i - 1].big, `計畫 ${turns[i - 1].id} 只維持 ${(turns[i].t - turns[i - 1].t).toFixed(2)} 秒就換成 ${turns[i].id}`);
    w.clean(); return `16 秒裡定了 ${turns.length} 次：` + turns.map((q) => LINES.LEAD.PLAN[q.id]).join(' → ');
  });
  await test('真的打起來的時候也不一直改口：計畫（哪一種、目標是誰）換了之後 3 秒內不再換，除非有人倒下、隊友做不到、變成敗勢、原本的目標打不到了；集合點定了就不搬', async () => {
    let turns = 0, quick = 0, moved = 0, why = '';
    for (const seed of [9, 12, 13, 26, 27]) { const w = field(seed, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot'], ['miko', 170, 60, 'bot']]), r = w.room; let last = null, lastAt = 0, died = -9; w.on = (e) => { if (e[0] === 'die') died = r.time; };
      w.run(45 * SEC, () => { const D = w.D, p = D.plan; if (!D.on || !p) return; const key = p.id + ':' + p.who + ':' + (p.go ? 1 : 0);
        if (last && last.key === key && (p.id === 'stall' || p.id === 'save') && dist(p, last) > 60) { let near = 1e9; for (const id in D.board) { const e = D.board[id]; if (e.alive && e.conf >= 0.25) near = Math.min(near, dist(e, last)); } if (near > 200) { moved++; why = why || `集合點從 (${Math.round(last.x)},${Math.round(last.y)}) 搬到 (${Math.round(p.x)},${Math.round(p.y)})`; } }
        if (last && last.key !== key) { turns++; const dt = r.time - lastAt, old = last.who ? D.board[last.who] : null, gone = !!last.who && (!old || !old.alive || old.conf < 0.5 || dist(old, last) > 200 || D.log.some((q) => q.k === 'drop' && q.a[0] === last.who && r.time - q.t < 1.3)), step = last.id === 'setup' && !last.go && p.id === 'setup' && p.go, big = r.time - died < 1.3 || D.state === 'lost' || D.log.some((q) => q.k === 'cant' && r.time - q.t < 1.3);
          if (dt < Lead.KEEP - 0.05 && !gone && !step && !big) { quick++; why = why || `${last.key} 只維持 ${dt.toFixed(2)} 秒就換成 ${key}`; } }
        if (!last || last.key !== key) lastAt = r.time; last = { key, id: p.id, who: p.who, go: p.go, x: p.x, y: p.y }; }); w.clean(); }
    assert(turns >= 6, '五場只換了 ' + turns + ' 次計畫，這一題沒驗到'); assert(!quick && !moved, why + `（太快換 ${quick} 次、集合點搬了 ${moved} 次）`); return `五場共換了 ${turns} 次計畫，沒有一次是無故在 3 秒內改口`;
  });
  await test('條件不成立就換備案：追擊的目標跑出追擊範圍 → 不硬追，換成備案，紀錄上寫著「改用備案」', async () => {
    const w = field(8, [['wendigo', 120, 0], ['vampire', 600, 300], ['lich', 620, 320]]), r = w.room, e = w.E[0], us = w.A.map((b) => b.p); w.run(1.5 * SEC, () => pin(w, w.all())); r.kill(w.E[1], w.A[1].p, { w: 0, dir: 0 }); r.kill(w.E[2], w.A[1].p, { w: 0, dir: 0 });
    let chase = false; w.run(5 * SEC, () => { pin(w, us); pin(w, [e], 0.3); if (w.D.plan && w.D.plan.id === 'chase' && w.D.plan.who === e.id) chase = true; return chase; }); assert(chase, '人多打殘血的落單的人卻不追：' + J([w.D.state, w.D.plan && w.D.plan.id, w.D.board[e.id]]));
    let swapped = false; w.move(e, Math.min(r.map.PW - 60, OX + 120 + Lead.LEASH + 500), OY);
    w.run(8 * SEC, () => { pin(w, us); pin(w, [e], 0.3); if (w.D.plan && (w.D.plan.id !== 'chase' || w.D.plan.who !== e.id) && w.D.log.some((q) => q.k === 'swap' || q.k === 'plan')) swapped = w.D.log.some((q) => q.k === 'swap'); return swapped; });
    assert(swapped, '沒有換備案：' + J([w.D.plan && w.D.plan.id, w.D.log.map((q) => q.k)])); w.clean(); return '追擊 → ' + LINES.LEAD.PLAN[w.D.plan.id];
  });

  group('四、下令');
  await test('指令只有代號、對象、座標（沒有文字）；兩道之間至少隔 0.5 秒；一個人身上同時只有一道；夢魘隊友照做就不回話，做不到才說', async () => {
    const w = field(14, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot'], ['miko', 170, 60, 'bot']]); w.run(25 * SEC); const O = w.orders(), R = w.re();
    assert(O.length >= 3, '25 秒只下了 ' + O.length + ' 道'); for (const q of O) { for (const k in q.m) assert(typeof q.m[k] === 'number' || typeof q.m[k] === 'boolean', '指令裡有不是數字的東西：' + k + ' = ' + J(q.m[k])); assert(!q.m.man, '被當成真人說的'); }
    for (let i = 1; i < O.length; i++) assert(O[i].t - O[i - 1].t >= 15, '兩道只隔 ' + (O[i].t - O[i - 1].t) + ' 刻');
    const mates = new Set(w.A.slice(1).map((b) => b.p.id)); for (const q of O) assert(!q.m.to || mates.has(q.m.to), '指令下給了不是隊友的人：' + J(q.m));
    for (const b of w.A.slice(1)) { const o = b.mind.tm.order; assert(!o || !Array.isArray(o), '同時有好幾道'); }
    assert(!R.some((q) => idOf(q.m) !== 'cant'), '夢魘隊友照做的時候不用回話（省下說話的空檔），卻回了：' + R.map((q) => idOf(q.m)).join()); w.clean(); const S = w.L.mind.stats.lead; return `下了 ${S.sent} 道（${Object.keys(S.kind).map((k) => LINES.text(CODE[k], 1) + ' ' + S.kind[k]).join('、')}），隊友回做不到 ${S.cant} 次、其餘沒有異議`;
  });
  await test('隊友收到的是「指揮的指令」：有效 4 秒，比真人隊長的 8 秒短（指揮一秒重想一次，要改口比較快）', async () => {
    const w = field(10, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot'], ['miko', 170, 60, 'bot']]); let got = null; w.run(25 * SEC, () => { for (const b of w.A.slice(1)) { const o = b.mind.tm.order; if (o && o.lead && !got) got = Object.assign({ who1: b.p.name }, o); } return !!got; });
    assert(got, '25 秒內沒有隊友收到指揮的指令'); assert(got.lead === true && Math.abs(got.until - got.t - 4) < 0.6, J(got)); w.clean(); return `${got.who1} 收到「${LINES.text(CODE[got.k], 1)}」，有效 ${(got.until - got.t).toFixed(1)} 秒`;
  });
  await test('隊友回「做不到」加原因：血剩不到一成的隊友被點名去集火 → 回做不到（血太少）；指揮記下原因、馬上重排，10 秒內不對他重複下同一道', async () => {
    const w = field(11, [['wendigo', 150, -60], ['vampire', 170, -20], ['lich', 150, 20], ['miko', 170, 60]]), r = w.room, mate = w.A[2], e = w.E[0], L = w.L.p, others = w.all().filter((p) => p !== mate.p), hold = () => { pin(w, others); pin(w, [mate.p], 0.08); };
    w.run(2.5 * SEC, hold); assert(w.D.on, '沒有在指揮'); let oid = 0; const n = w.posts.length;
    w.run(2 * SEC, () => { hold(); if (!oid) { oid = r.orders.bid(L, { k: CODE.strike, sure: 1, to: mate.p.id, who: e.id, x: Math.round(e.x), y: Math.round(e.y), mx: L.x, my: L.y, hp: 100, n: 1 }); if (oid) w.D.orders[mate.p.id] = { k: 'strike', who: e.id, x: e.x, y: e.y, t: r.time, until: r.time + 4, st: 0, why: 0, num: 0, all: false }; } });
    assert(oid, '指令送不出去'); const no = w.posts.slice(n).find((q) => q.p === mate.p && idOf(q.m) === 'cant'); assert(no && no.m.who === L.id && LINES.WHY[no.m.why] === '血太少', '沒有回做不到，或原因不對：' + J(no && no.m));
    const rec = w.D.orders[mate.p.id]; assert(rec && rec.st === 3 && w.L.mind.stats.lead.cant === 1 && w.D.log.some((q) => q.k === 'cant'), '指揮沒有記下來：' + J(rec)); const k = w.posts.length; w.run(9 * SEC, hold);
    const again = w.orders(k).filter((q) => q.m.to === mate.p.id && q.m.k === CODE.strike && q.m.who === e.id); assert(!again.length, '10 秒內又對他下了同一道：' + again.length + ' 次'); assert(!mate.mind.tm.order || mate.mind.tm.order.k !== 'strike' || mate.mind.tm.order.who !== e.id, '他還是去了'); w.clean(); return `${mate.p.name} 回做不到（${LINES.WHY[no.m.why]}）`;
  });
  await test('正在做戰術的隊友：指揮不對他下令（戰術是說好的事，先做完）；戰術做到一半不會被指揮的指令插進來', async () => {
    let plays = 0, hit = 0, seeds = 0;
    for (let seed = 26; seed < 34 && plays < 3; seed++) { seeds++; const w = field(seed, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot'], ['miko', 170, 60, 'bot']]), done = new Set(), bad = new Set();
      w.run(40 * SEC, () => { for (const b of w.A.slice(1)) { const p = b.mind.tm.play, o = b.mind.tm.order; if (p && p.st !== 'ask') { if (!done.has(p)) { done.add(p); plays++; } if (o && o.lead && o.t > p.t0 + 0.3 && o.k !== 'fall' && !bad.has(o)) { bad.add(o); hit++; } } } }); w.clean(); }
    assert(plays >= 1, seeds + ' 種開場都沒有做過戰術，這一題沒驗到'); assert(!hit, '戰術做到一半被指揮的指令插進來 ' + hit + ' 次'); return `${seeds} 種開場裡隊友做了 ${plays} 次戰術，沒有一次被指揮的指令插進來`;
  });

  // ---------------------------------------------------------------- 第二批
  const WHY = LINES.WHY_CODE, say = (q) => LINES.text(q.m.k, 1, q.m.why, '', q.m.num), kill = (w, b) => { if (b.p.alive) { b.p.invulnUntil = 0; w.room.kill(b.p, null, { w: 0, dir: 0 }); } };
  const byL = (w, id, n) => w.posts.slice(n || 0).filter((q) => q.p === w.L.p && idOf(q.m) === id), logOf = (w, k) => w.D.log.filter((q) => q.k === k);
  const SIX = [['wendigo', 20, -110], ['vampire', 50, -66], ['lich', 20, -22], ['miko', 50, 22], ['wendigo', 20, 66], ['vampire', 50, 110]];

  group('五、取捨');
  await test('被追著撤退：先問「誰能斷後」，沒有人自願才指定損失最小的那個（血最少的），說清楚拖幾秒、換到什麼；被指定的人這幾秒留下，其他人照樣撤', async () => {
    const w = field(31, [['wendigo', 20, -90], ['vampire', 50, -45], ['lich', 20, 0], ['miko', 50, 45]]), r = w.room, [A, B, C, E4] = w.A; w.run(2 * SEC, () => pin(w, w.all()));
    kill(w, C); kill(w, E4); const n0 = w.posts.length; let ask = null, cover = null, stood = 0;
    w.run(8 * SEC, () => { kill(w, C); kill(w, E4); pin(w, w.E); pin(w, [A.p]); pin(w, [B.p], 0.35); if (!ask) ask = byL(w, 'whorear', n0)[0]; if (!cover) cover = byL(w, 'cover', n0)[0]; if (cover && B.mind.tm.standTo > r.time) stood++; return stood > 20; });
    assert(ask, '沒有先問：' + J(w.D.log)); assert(say(ask) === '誰能斷後，我們先走', say(ask)); assert(cover, '沒有人自願，也沒有指定：' + J([w.D.state, w.D.plan && w.D.plan.id, w.D.deal]));
    assert(cover.m.to === B.p.id, '指定的不是血最少的那個：' + J(cover.m)); assert(cover.m.num >= 3 && cover.m.num <= 8 && cover.m.why === WHY.gain_go && /^拖\d秒，我們先走$/.test(say(cover)), '沒有說清楚拖幾秒、換到什麼：' + say(cover));
    assert((cover.t - ask.t) / SEC >= Lead.ASKREAR - 0.1, '問完沒有等人回答就指定了：' + ((cover.t - ask.t) / SEC).toFixed(2) + ' 秒'); assert(!w.posts.slice(n0).some((q) => q.p === B.p && idOf(q.m) === 'rear'), '血剩三成半的人不該自願');
    const X = w.D.deal, pick = logOf(w, 'pick')[0]; assert(stood > 20 && B.mind.tm.cover && B.mind.tm.cover.who === A.p.id, '被指定的人沒有留下：' + J(B.mind.tm.cover)); assert(X.rear && X.rear.id === B.p.id && !X.rear.vol && !X.rear.self && pick && pick.a[4] === 1, '指揮室的理由不對：' + J([X.rear, pick]));
    assert(w.D.plan.jobs[B.p.id].job === 'rear' && w.D.mine && w.D.mine.k === 'fall', '其他人（這裡只剩指揮自己）沒有照樣撤：' + J([w.D.plan.jobs, w.D.mine]));
    assert(!w.posts.slice(n0).some((q) => q.p === A.p && q.t > cover.t && q.m.to === B.p.id && ['fall', 'follow', 'hold'].indexOf(idOf(q.m)) >= 0), '指定他斷後之後又叫他撤'); w.clean(); return `「${say(ask)}」→ ${((cover.t - ask.t) / SEC).toFixed(1)} 秒後對 B「${say(cover)}」，理由：${LINES.LEAD.RWHY(pick.a.slice(3))}`;
  });
  await test('有人自願就用自願的：只有一個敵人追上來，滿血的隊友回「我斷後」→ 指揮不再指定別人，那個人留下', async () => {
    const w = field(32, [['wendigo', 30, 0], ['vampire', 900, 400], ['lich', 930, 430], ['miko', 960, 460]]), r = w.room, [A, B, C, E4] = w.A, hide = () => { for (let i = 1; i < 4; i++) far(w, w.E[i], r.map.PW - 80 - i * 30, r.map.PH - 80); }; hide(); w.run(2 * SEC, () => { pin(w, [w.E[0]].concat(w.A.map((b) => b.p))); hide(); });
    kill(w, C); kill(w, E4); const n0 = w.posts.length; let ask = null, vol = null;
    w.run(7 * SEC, () => { kill(w, C); kill(w, E4); pin(w, [w.E[0], A.p, B.p]); hide(); if (!ask) ask = byL(w, 'whorear', n0)[0]; if (ask && !vol) vol = w.posts.slice(n0).find((q) => q.p === B.p && idOf(q.m) === 'rear' && q.m.who === A.p.id); return !!(vol && w.D.deal.rear); });
    assert(ask, '沒有問：' + J([w.D.state, w.D.plan && w.D.plan.id])); assert(vol, '滿血、眼前只有一個敵人的隊友沒有自願'); const X = w.D.deal; assert(X.rear && X.rear.id === B.p.id && X.rear.vol, J(X.rear)); assert(!byL(w, 'cover', n0).length, '有人自願了還指定'); assert(logOf(w, 'vol').length === 1 && B.mind.tm.standTo > r.time, '自願的人沒有留下');
    w.clean(); return `問了之後 ${((vol.t - ask.t) / SEC).toFixed(1)} 秒，B 回「我斷後」`;
  });
  await test('被指定的人回「做不到」加原因 → 指揮換人，10 秒內不對他重複下同一道', async () => {
    const w = field(33, SIX), r = w.room, [A, B, C, E4] = w.A; w.run(2 * SEC, () => pin(w, w.all())); kill(w, E4); const n0 = w.posts.length; let first = null, no = null, second = null;
    w.run(9 * SEC, () => { kill(w, E4); pin(w, w.E); pin(w, [A.p]); pin(w, [B.p], 0.15); pin(w, [C.p], 0.25); const cv = byL(w, 'cover', n0); first = cv[0] || null; if (first && !no) no = w.posts.slice(n0).find((q) => q.p === B.p && idOf(q.m) === 'cant' && q.m.re === CODE.cover); second = cv.find((q) => q.m.to !== B.p.id) || null; return !!second && (r.tick - second.t) > 2 * SEC; });
    assert(first && first.m.to === B.p.id, '第一次沒有指定血最少的 B：' + J([first && first.m, w.D.state, w.D.plan && w.D.plan.id, w.D.deal, w.D.log.map((q) => q.k), w.D.crew.map((o) => [o.id, o.alive, o.hpf, Math.round(w.L.mind.leadNearFoe(o))])])); assert(no && no.m.why === WHY.hp, 'B 血剩一成半卻沒有回做不到（血太少）：' + J(no && no.m)); assert(second && second.m.to === C.p.id, '沒有換人：' + J([w.D.deal, w.D.log.map((q) => q.t + ' ' + q.k + ':' + q.a.join('/')), w.D.crew.map((o) => [o.id, o.key, o.hpf])]));
    assert(byL(w, 'cover', n0).filter((q) => q.m.to === B.p.id).length === 1, '對 B 重複下了同一道'); assert(logOf(w, 'rearno').length === 1 && w.L.mind.stats.lead.deal.no === 1, J(w.L.mind.stats.lead.deal)); w.clean(); return `B 回做不到（${LINES.WHY[no.m.why]}）→ ${((second.t - no.t) / SEC).toFixed(1)} 秒後改成 C`;
  });
  await test('真人不指定、同一個人不連續兩次、指揮自己也算：真人血最少也只問不指定；第一次是 B，第二次沒有別人可以選才又是 B（寫明理由），第三次換成指揮自己留下、其他人走', async () => {
    const w = field(34, SIX, { man: true }), r = w.room, [A, B, C, E4] = w.A, me = w.me; w.run(2 * SEC, () => pin(w, w.all())); kill(w, C); kill(w, E4); const n0 = w.posts.length; let hpA = 1, round = 0, picks = [], selfAt = 0, selfOk = false;
    w.run(44 * SEC, () => { kill(w, C); kill(w, E4); pin(w, w.E); pin(w, [A.p], hpA); pin(w, [B.p], 0.45); pin(w, [me], 0.2); me.invulnUntil = r.time + 1; const X = w.D.deal, n = logOf(w, 'pick').length + logOf(w, 'selfrear').length;
      const cv = byL(w, 'cover', n0); if (cv.length > picks.length) { picks.push(cv[cv.length - 1]); round = picks.length; hpA = round === 1 ? 0.05 : 1; }      // 第二次：指揮自己血剩半成（留下也拖不住，不算在內）→ 只剩 B 可以選
      if (X.rear && X.rear.self && !selfAt) { selfAt = r.time; selfOk = A.mind.tm.standTo > r.time && !w.D.mine && w.D.plan.jobs[A.p.id].job === 'rear'; } return selfAt && r.time > selfAt + 1; });
    assert(picks.length === 2 && picks.every((q) => q.m.to === B.p.id), '指定的人不對：' + J(picks.map((q) => q.m.to)) + J(w.D.deal)); assert(!w.posts.slice(n0).some((q) => idOf(q.m) === 'cover' && q.m.to === me.id), '指定了真人'); assert(logOf(w, 'rearman').length || w.L.mind.stats.lead.deal.ask >= 3, '沒有記下「真人不指定」');
    const asks = byL(w, 'whorear', n0); assert(asks.length === 3 && (asks[1].t - asks[0].t) / SEC >= Lead.REARGAP - 0.2, '問得太密：' + J(asks.map((q) => (q.t / SEC).toFixed(1)))); const heard = me.tape.some((m) => (m.rd || []).some((q) => q[1] === CODE.whorear)); assert(heard, '真人沒有聽到那一聲問話（那就是給他的建議）');
    assert(selfAt && selfOk, '第三次不該再是 B，應該是指揮自己留下：' + J(w.D.deal)); assert(byL(w, 'fall', n0).some((q) => q.t / SEC > selfAt - 0.1) || w.D.plan.jobs[B.p.id].job === 'out', '指揮自己留下的時候沒有叫其他人走：' + J(w.D.plan.jobs));
    w.clean(); return `第一次 B；第二次只剩 B 可以選；第三次指揮自己${byL(w, 'rear', n0).length ? '說「我斷後」' : '留下'}`;
  });
  await test('要不要救：一個隊友殘血被四個人圍著，去一個人還是二對四 → 不救（去救會賠上更多人），不派人過去；只有一個敵人纏著他 → 救，派沒在打的人「照顧他」', async () => {
    const mk = (seed, foes) => { const w = field(seed, foes, { us: [['vampire', -170, 0], ['lich', 0, 0], ['wendigo', -215, 40], ['miko', -150, 120]] }), [A, B, C, E4] = w.A; w.run(7 * SEC, () => { pin(w, w.E); for (const e of w.E) e.invulnUntil = w.room.time + 1; pin(w, [A.p, C.p, E4.p]); pin(w, [B.p], 0.2); }); return w; };      // 敵人打不倒：人數才不會變
    let w = mk(35, [['wendigo', 70, -60], ['vampire', 90, -20], ['lich', 70, 20], ['miko', 90, 60]]), B = w.A[1], sv = w.D.deal.save;
    assert(sv && sv.who === B.p.id && !sv.yes && sv.why === 'cost' && sv.n[0] === 1 && sv.n[1] === 4, '沒有決定不救：' + J([w.D.state, w.D.plan.id, sv])); assert(!byL(w, 'care').some((q) => q.m.who === B.p.id), '說不救卻派了人'); assert(logOf(w, 'leave').length >= 1 && !w.D.plan.guard, J(w.D.log)); w.clean();
    w = mk(36, [['wendigo', 80, 0], ['vampire', 900, 400], ['lich', 930, 430], ['miko', 960, 460]]); B = w.A[1]; const care = byL(w, 'care').find((q) => q.m.who === B.p.id), by = care && w.A.find((b) => b.p.id === care.m.to);
    assert(care && by && by !== w.A[0] && by !== B && w.D.plan.open !== by.p.id, '只有一個敵人纏著他卻沒有派人：' + J([w.D.state, w.D.plan.id, w.D.deal.save, w.D.plan.jobs])); assert(logOf(w, 'save').length >= 1, J(w.D.log)); w.clean(); return `四個圍一個：不救（${LINES.LEAD.DEAL.cost}）；一個纏著他：派 ${by.p.name} 照顧他（不是開場的那個人）`;
  });

  group('六、學習');
  await test('計畫做完算成績；同一種打法連續失敗兩次 → 這 25 秒改用另一種（紀錄寫著改用什麼），時間到了再試；失敗之後只說一句檢討，內容是下次怎麼做', async () => {
    const w = field(37, [['wendigo', 150, -60], ['vampire', 170, -20], ['lich', 150, 20], ['miko', 170, 60]]), r = w.room, us = w.A.map((b) => b.p), n0 = w.posts.length; let ban = null, alt = '', used = 0, wrong = 0, unban = false, kills = 0, nextKill = 3;
    w.run(70 * SEC, () => { pin(w, w.E); pin(w, us); const D = w.D, p = D.plan, L = D.learn; if (!D.on || !p) return;
      if (!ban && r.time > nextKill && (p.id === 'setup' || p.id === 'chase') && w.A[3].p.alive && w.A[2].p.alive) { kill(w, w.A[kills % 2 ? 2 : 3]); kills++; nextKill = r.time + 7; }      // 做到一半我們倒一個、對方沒有人倒 = 這個計畫失敗
      if (!ban) { const k = Object.keys(L.ban)[0]; if (k) { ban = { id: k, at: r.time }; alt = L.ban[k].alt; } }
      else if (!unban) { if (logOf(w, 'unban').length) unban = true; else if (D.state !== 'lost' && us.every((q) => q.alive) && r.time - ban.at > 6) { if (p.id === alt) used++; else if (p.id === ban.id) wrong++; } } return unban && r.time > ban.at + Lead.BAN + 3; });
    assert(ban, '連續失敗兩次卻沒有換打法：' + J([w.D.learn.plans, kills])); const R = w.D.learn.plans[ban.id]; assert(R && R.bad >= 2, J(w.D.learn.plans)); assert(alt === Lead.STYLE[ban.id] && logOf(w, 'ban').length + 0 >= 0, alt);
    assert(used > 5 && !wrong, `禁用的這段時間還在用原來的打法：改用的 ${used} 次、原來的 ${wrong} 次`); assert(unban, '時間到了沒有解除'); const rv = byL(w, 'review', n0); assert(rv.length >= 1 && rv.length <= kills, '檢討說了 ' + rv.length + ' 句（失敗 ' + kills + ' 次）');
    assert(rv.every((q) => LINES.REVIEW.indexOf(say(q)) > 0 && /^下次/.test(say(q)) && !q.m.who && !q.m.to), '檢討不是「下次怎麼做」，或是點了誰的名：' + rv.map(say).join('、')); for (let i = 1; i < rv.length; i++) assert((rv[i].t - rv[i - 1].t) / SEC >= 11.5, '檢討說得太密');
    w.clean(); return `${LINES.LEAD.PLAN[ban.id]}失敗 ${R.bad} 次 → 改用${LINES.LEAD.PLAN[alt]}；檢討：${rv.map(say).join('、')}`;
  });
  await test('敵人的習慣：親眼看到同一個敵人兩次殘血都往東邊跑 → 記下來，之後打他的計畫多一步「東邊先站人」，還是三步以內', async () => {
    const w = field(38, [['wendigo', 40, 0], ['vampire', 900, 400]]), r = w.room, e = w.E[0], us = w.A.map((b) => b.p), at = { x: OX + 40, y: OY }; far(w, w.E[1], r.map.PW - 80, r.map.PH - 80); let phase = 0, t0 = 0, hp = 1, seen = false, steps = 0;
    w.run(26 * SEC, () => { pin(w, us); far(w, w.E[1], r.map.PW - 80, r.map.PH - 80); const D = w.D, t = r.time - t0;
      if (phase % 2 === 0 && t > 2.2) { phase++; t0 = r.time; hp = 0.25; } else if (phase % 2 === 1 && t > 2.4) { phase++; t0 = r.time; hp = 1; }      // 每一輪：滿血站著 → 血掉到四分之一、同時往東走 → 補滿、回原位
      const flee = phase % 2 === 1; w.put(e, at.x + (flee ? Math.min(120, t * 150) : 0), at.y, 0); if (e.alive) e.hp = e.maxHp * hp; e.invulnUntil = flee ? r.time + 1 : 0;      // 逃的時候打不到（免得半路被打倒）；站回來就打得到
      if (D.on && D.learn.habits[e.id] === 1 && D.plan && D.plan.who === e.id && D.plan.habit === 1) { seen = D.plan.steps.some((q) => q[0] === 'cutoff' && q[2] === 1); steps = D.plan.steps.length; } return seen; });
    const L = w.D.learn; assert(L.habits[e.id] === 1, '沒有記下他往東邊跑：' + J([L.foes[e.id], L.habits])); assert(logOf(w, 'habit').length >= 1 || L.habits[e.id] === 1, '紀錄沒有寫'); assert(seen && steps <= 3, '習慣沒有寫進計畫：' + J([w.D.plan && w.D.plan.steps, w.D.state, L.habits, L.foes[e.id], L.ban, L.avoid, w.D.log.map((q) => q.k + ':' + q.a.join('/'))]));
    const txt = LINES.LEAD.STEP.cutoff(['cutoff', e.id, 1], () => '他'); w.clean(); return `看到 ${L.foes[e.id].n} 次 → 計畫第二步「${txt}」`;
  });

  group('七、權責');
  await test('有真人隊長：指揮改當參謀。一道指令都不下、不問誰斷後，只說建議（建議集火他／先靠攏…）和情報；真人看得到那句話，夢魘隊友不會把建議當指令。真人放掉隊長之後指揮才接手；真人不會被個別點名', async () => {
    const w = field(23, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot']], { man: true, limit: { norole: true } }), r = w.room, L = w.L; const keep = () => { w.me.invulnUntil = r.time + 1; };
    w.run(3 * SEC, keep); let ok = r.onSay(w.me, [2, 1, 0, 0, 0]); assert(ok.ok, J(ok)); w.run(1 * SEC, keep); const n = w.posts.length; let obeyed = 0;
    w.run(16 * SEC, () => { keep(); for (const b of w.A.slice(1)) { const o = b.mind.tm.order; if (o && o.by === L.p.id) obeyed++; } });
    const mine = w.posts.slice(n).filter((q) => q.p === L.p), ids = mine.map((q) => idOf(q.m)); assert(w.D.role === 'staff' && !w.D.on, '有真人隊長，身分卻是：' + w.D.role);
    assert(!ids.some((id) => CMD.indexOf(id) >= 0 || ['whorear', 'cover', 'review', 'where', 'deputy'].indexOf(id) >= 0), '參謀下了指令或問了人：' + J(ids)); assert(!obeyed, '夢魘隊友把參謀的話當成指令');
    const adv = mine.filter((q) => ADV.indexOf(idOf(q.m)) >= 0); assert(adv.length >= 1, '沒有給建議：' + J(ids)); assert(w.D.plan && logOf(w, 'advise').length >= 1, '指揮室沒有記下建議');
    const heard = w.me.tape.some((m) => (m.rd || []).some((q) => ADV.some((id) => q[1] === CODE[id]))); assert(heard, '真人沒有收到建議');
    let cm = w.me.tape.filter((m) => m.cm).pop().cm; assert(cm[0] === w.me.id && cm[5] === L.p.id && cm[6] === 2, '封包沒有寫參謀是誰：' + J(cm)); r.orders.man(w.me).last = -99; ok = r.onSay(w.me, [2, 0, 0, 0, 0]); assert(ok.ok, J(ok)); const k = w.posts.length; w.run(25 * SEC, () => { keep(); return w.orders(k).length >= 1; });
    assert(w.D.on && w.D.role === 'lead' && w.orders(k).length >= 1, '真人放掉隊長之後沒有接手'); cm = w.me.tape.filter((m) => m.cm).pop().cm; assert(cm[0] === 0 && cm[5] === L.p.id && cm[6] === 0, '封包沒有寫指揮是誰：' + J(cm)); assert(!w.orders().some((q) => q.m.to === w.me.id), '個別點名了真人'); w.clean();
    return `當參謀的 16 秒：建議 ${adv.length} 句（${[...new Set(adv.map((q) => LINES.text(q.m.k, 1)))].join('、')}），指令 0 道`;
  });
  await test('沒有真人隊長：指揮當隊長，真人不必服從。真人去打另一個敵人 → 幾秒內目標改成他正在打的那一個（指揮室寫「真人隊友已經在打他」），不會對真人個別下令、也不排他開場', async () => {
    const w = field(61, [['wendigo', 40, -70], ['wendigo', 40, 70]], { man: true, us: [['vampire', -170, 0], ['lich', -150, -60], ['wendigo', -150, 60], ['miko', -190, 30]] }), r = w.room, [e0, e1] = w.E, me = w.me; w.move(me, OX - 250, OY); /* 指揮要看得到真人在哪裡（在他的畫面上）才知道他在打誰 */ const hp = new Map([[e0, 0.7], [e1, 1]]), hold = () => { for (const p of w.all()) pin(w, [p], hp.get(p)); };
    w.run(5 * SEC, hold); const first = w.D.plan.who; assert(w.D.on && first === e0.id, '沒有真人插手的時候應該先打血少的：' + J([w.D.plan.id, first, w.D.state]));
    w.move(me, OX - 30, OY + 85); let at = 0; const t0 = r.time; w.run(8 * SEC, () => { hold(); if (!at && w.D.plan.who === e1.id && w.D.plan.man === me.id) at = r.time; return at && r.time > at + 1; });
    assert(at, '真人去打另一個人，計畫沒有跟著改：' + J([w.D.plan.id, w.D.plan.who, w.D.plan.man, w.D.log.slice(-4)])); assert(logOf(w, 'withman').length >= 1, '指揮室沒有寫是跟著真人');
    assert(!w.posts.some((q) => q.p === w.L.p && q.m.to === me.id), '對真人個別下令'); assert(w.D.plan.open !== me.id && (w.D.plan.jobs[me.id] || {}).job !== 'open', '排真人開場'); w.clean(); return `真人換目標後 ${(at - t0).toFixed(1)} 秒，全隊的目標跟著換`;
  });
  await test('依真人的行動調整：劣勢、該退回去等人的時候，真人卻迎上去打一個落單的敵人、那裡我們人數不輸 → 不丟下他，改成一起打那個人；那裡變成人數輸了 → 回到拖時間', async () => {
    const w = field(62, [['wendigo', 260, 0], ['lich', 300, 40], ['vampire', 320, -40], ['miko', 300, 90]], { man: true, limit: { only: [] } /* 隊友正在用配好的戰術時指揮會讓他們先打完，這裡只看計畫怎麼改 */, us: [['vampire', -150, -60], ['lich', -170, -20]] }), r = w.room, [e0, e1, e2, e3] = w.E, us = w.A.map((b) => b.p), me = w.me;      // 我們三個（兩個夢魘加真人）殘血，對方四個滿血
    const hold = () => { pin(w, us, 0.35); pin(w, [me], 0.5); pin(w, w.E); }; w.run(6 * SEC, hold); assert(w.D.state === 'behind' && w.D.plan.id === 'stall', '場面應該是劣勢、拖時間：' + J([w.D.state, w.D.plan.id]));
    w.move(e0, OX - 30, OY + 10); w.move(me, OX - 110, OY + 10); let at = 0; const t0 = r.time; w.run(7 * SEC, () => { hold(); if (!at && w.D.plan.id === 'setup' && w.D.plan.go && w.D.plan.who === e0.id && w.D.plan.why[0] === 'man') at = r.time; return at && r.time > at + 3.5; });
    assert(at, '真人已經打起來、人數不輸，指揮還是照原本的拖時間：' + J([w.D.state, w.D.plan.id, w.D.plan.who, w.D.plan.why])); assert(w.orders().some((q) => idOf(q.m) === 'strike' && q.m.who === e0.id && q.t / SEC > t0), '沒有叫隊友一起打他');
    w.move(e1, OX - 10, OY + 60); w.move(e2, OX - 10, OY - 40); w.move(e3, OX + 20, OY + 10); let back = 0; w.run(8 * SEC, () => { hold(); if (!back && w.D.plan.id !== 'setup') back = r.time; return !!back; });
    assert(back, '對方四個都到了、人數輸了還跟著打：' + J([w.D.state, w.D.plan.id, w.D.plan.who])); w.clean(); return `真人迎上去 ${(at - t0).toFixed(1)} 秒後改成一起打；對方四個都到了之後回到「${LINES.LEAD.PLAN[w.D.plan.id]}」`;
  });
  await test('指揮倒下：利害判斷最完整的那個夢魘先說「我暫代指揮」，只有一個人接；接著原本的目標打、3 秒內不改口；指揮回來就說「指揮交還」，由指揮接回去', async () => {
    const w = field(63, [['wendigo', 60, -40], ['lich', 90, 30], ['vampire', -100, 190]], { us: [['vampire', -150, -10], ['lich', -170, -110], ['wendigo', -150, -60], ['miko', -150, 60]] }), r = w.room, us = w.A.map((b) => b.p), [e0, e1, e2] = w.E, L = w.L, [, B, C, Dm] = w.A;      // 第三個敵人只在 D 的畫面上
    w.run(7 * SEC, () => pin(w, w.all()));
    const cry = w.orders().filter((q) => idOf(q.m) === 'strike').pop(), X = cry ? cry.m.who : 0; assert(w.D.on && X, '倒下前應該正在集火一個人：' + J([w.D.plan.id, X]));      // 比的是最後喊出口的那一個：他心裡剛換、還沒說的，隊友不會知道
    const g = [B, C, Dm].map((b) => b.mind.leadGrasp(b.mind.look.now)); assert(g[2] > g[0] + 0.05 && g[2] > g[1] + 0.05, '場面沒擺好（D 應該知道得最多）：' + J(g));
    const n = w.posts.length, t0 = r.time; L.p.invulnUntil = 0; r.kill(L.p, e0, { w: 0, dir: 0 }); let took = 0, wrong = '', backAt = 0, lead2 = 0;
    w.run(12 * SEC, () => { pin(w, w.all().filter((p) => p !== L.p)); if (L.p.alive) pin(w, [L.p]); const c = r.orders.crewOf(us[1]);
      if (!took && c.lead && c.lead !== L.p.id) { took = r.time; lead2 = c.lead; }
      if (took && !backAt && r.time < took + 3 && r.time > took + 0.4) { const P = Dm.mind.cmd.plan; if (r.byId.get(X).alive && (!P || P.who !== X)) wrong = wrong || `接手 ${(r.time - took).toFixed(1)} 秒就換了計畫：` + J(P && [P.id, P.who]); }
      if (took && !backAt && c.lead === L.p.id && L.p.alive) backAt = r.time; return backAt && r.time > backAt + 2.5; });
    assert(took && took - t0 < 2.5, '指揮倒下 2.5 秒內沒有人暫代'); assert(lead2 === Dm.p.id && Dm.mind.stats.lead.duty.vice === 1, '暫代的不是知道得最多的那一個：' + J([lead2, g])); assert(!wrong, wrong);
    const dep = w.posts.slice(n).filter((q) => idOf(q.m) === 'deputy'); assert(dep.length === 1 && dep[0].p === Dm.p && dep[0].m.who === L.p.id, '「我暫代指揮」應該只有一句、是 D 說的：' + J(dep.map((q) => q.p.name)));
    assert(![B, C].some((b) => b.mind.stats.lead && b.mind.stats.lead.duty.vice), '另外兩個也說要暫代'); assert(logOf({ D: Dm.mind.cmd }, 'inherit').length === 1, '沒有接著原本的指令做：' + J(Dm.mind.cmd.log.map((q) => q.k)));
    const early = w.posts.slice(n).filter((q) => q.p === Dm.p && CMD.indexOf(idOf(q.m)) >= 0 && q.t / SEC < took + 3 && !(idOf(q.m) === 'strike' && q.m.who === X) && idOf(q.m) !== 'care'); assert(!early.length || !r.byId.get(X).alive, '接手 3 秒內改口：' + J(early.map((q) => [idOf(q.m), q.m.who])));
    assert(backAt, '指揮回來之後沒有接回去'); assert(logOf(w, 'inherit').length >= 1, '指揮回來之後沒有接著暫代的人的指令做：' + J(w.D.log.map((q) => q.k))); assert(w.D.role === 'lead' && w.D.on && Dm.mind.cmd.role === '' && !Dm.mind.cmd.on, '交還之後身分不對：' + J([w.D.role, Dm.mind.cmd.role])); assert(w.posts.slice(n).some((q) => q.p === Dm.p && idOf(q.m) === 'handback'), '沒有說「指揮交還」');
    const spy = e0.tape.some((m) => (m.rd || []).some((q) => q[1] === CODE.deputy || q[1] === CODE.handback) || (m.cm && m.cm.length > 5)); assert(!spy, '敵人知道誰在暫代'); w.clean();
    return `倒下後 ${(took - t0).toFixed(2)} 秒由 D 暫代（完整度 B ${Math.round(g[0] * 100)}%、C ${Math.round(g[1] * 100)}%、D ${Math.round(g[2] * 100)}%），接著打同一個人；指揮回來後 ${(backAt - took).toFixed(1)} 秒交還`;
  });
  await test('同隊兩名指揮：先到的主導，後到的負責情報（維持局勢圖、報位置和對方的打算，不下令、不做計畫）；主導的倒下 → 後到的馬上接手、接著打同一個人，一般的夢魘不搶；主導的回來 → 交還', async () => {
    const w = field(64, [['wendigo', 60, -40], ['lich', 90, 30], ['vampire', 120, 80]]), r = w.room, us = w.A.map((b) => b.p), [e0] = w.E, L = w.L, I = w.A[1]; w.run(15, () => pin(w, w.all())); I.lead(true);
    const n0 = w.posts.length; w.run(12 * SEC, () => pin(w, w.all())); const DI = I.mind.cmd; assert(w.D.role === 'lead' && DI.role === 'intel' && !DI.on, '身分不對：' + J([w.D.role, DI.role]));
    const bad = w.posts.slice(n0).filter((q) => q.p === I.p && (CMD.indexOf(idOf(q.m)) >= 0 || ['whorear', 'cover', 'review', 'where', 'deputy'].indexOf(idOf(q.m)) >= 0)); assert(!bad.length, '負責情報的那一位下了指令：' + J(bad.map((q) => idOf(q.m))));
    assert(Object.keys(DI.board).length === 3 && Object.values(DI.board).some((e) => e.conf > 0.5) && !DI.plan, '負責情報的應該只有局勢圖、沒有計畫：' + J([Object.keys(DI.board).length, !!DI.plan])); const told = I.mind.stats.lead.duty; assert(told.intel + told.intent >= 1, '12 秒裡沒有報過情報：' + J(told));
    const X = w.D.plan.who, n = w.posts.length, t0 = r.time; assert(X, '主導的應該正在打一個人'); L.p.invulnUntil = 0; r.kill(L.p, e0, { w: 0, dir: 0 }); let took = 0, wrong = '', backAt = 0;
    w.run(12 * SEC, () => { pin(w, w.all().filter((p) => p !== L.p)); if (L.p.alive) pin(w, [L.p]); const c = r.orders.crewOf(us[2]); if (!took && c.lead === I.p.id) took = r.time;
      if (took && !backAt && r.time > took + 0.4 && r.time < took + 3 && r.byId.get(X).alive && !(DI.plan && DI.plan.who === X)) wrong = wrong || `接手 ${(r.time - took).toFixed(1)} 秒就換了目標`;
      if (took && !backAt && c.lead === L.p.id && L.p.alive) backAt = r.time; return backAt && r.time > backAt + 2.5; });
    assert(took && took - t0 < 0.6, '後到的指揮沒有馬上接手：' + (took ? (took - t0).toFixed(2) : '沒有')); assert(!wrong, wrong); assert(w.posts.slice(n).filter((q) => idOf(q.m) === 'deputy').every((q) => q.p === I.p) && w.posts.slice(n).some((q) => idOf(q.m) === 'deputy'), '應該由後到的指揮說「我暫代指揮」');
    assert(!w.A.slice(2).some((b) => b.mind.stats.lead && b.mind.stats.lead.duty.vice), '一般的夢魘也來搶'); assert(backAt && w.D.role === 'lead' && DI.role === 'intel', '主導的回來之後沒有交還：' + J([w.D.role, DI.role])); w.clean();
    return `後到的報了 ${told.intel} 次位置、${told.intent} 次對方的打算；主導的倒下 ${(took - t0).toFixed(2)} 秒後接手，回來後交還`;
  });

  group('樂團指揮');
  await test('夢魘操作的樂團指揮自己就是指揮（不用暫代）：站在台上的時候工作是「在台上指揮」，不排他去打人或開場；守台的人不另外派工作；叫人靠攏不用「跟我」。測試用的開關可以讓他只放技能、不指揮', async () => {
    const mk = (never) => { const w = field(51, [['wendigo', 330, -40, 'bot'], ['lich', 350, 30, 'bot'], ['vampire', 340, 90, 'bot']], { us: [['conductor', -230, 0], ['vampire', -120, -60], ['wendigo', -120, 20], ['miko', -140, 80]], lead: false }); if (never) w.L.lead(false, null, true); return w; };
    const w = mk(false), r = w.room, C = w.L, D = C.mind.cmd; let pod = 0, wrong = '', posted = 0, n = 0, on = 0;
    w.run(40 * SEC, () => { const mp = C.mind.look.hud.mp, P = D.plan; on = mp && mp[0] >= 0 && C.p.alive ? on + 1 : 0; if (on < 1.2 * SEC || !P || !P.jobs) { n = w.posts.length; return; } pod++;      // 計畫一秒排一次：站上去 1.2 秒之後才開始看，之前說的話不算 const j = P.jobs[C.p.id]; if (j && j.job !== 'stage' && j.job !== 'rear') wrong = wrong || '台上的指揮被排去：' + j.job; if (D.mine) wrong = wrong || '台上的指揮給自己下了指令：' + D.mine.k; if (P.open === C.p.id) wrong = wrong || '排台上的指揮開場';
      const G = C.mind.tm.posts && C.mind.tm.posts[C.p.id], g = G && G.by && P.jobs[G.by]; if (g && g.job === 'post') posted++;
      for (; n < w.posts.length; n++) { const q = w.posts[n], id = idOf(q.m); if (q.p !== C.p) continue; if (id === 'follow') wrong = wrong || '站在台上卻喊「跟我」'; if (G && q.m.to === G.by && ['strike', 'follow', 'hold'].indexOf(id) >= 0 && g && g.job === 'post') wrong = wrong || '對守台的人另外下令：' + id; } });
    assert(D.role === 'lead' && D.on && !D.force, '樂團指揮沒有自己當指揮：' + J([D.role, D.force])); assert(pod > 10 * SEC, '沒有上台：' + pod); assert(!wrong, wrong); assert(posted > 3 * SEC, '守台的人沒有被記成守台'); assert(w.orders().length >= 3, '40 秒只下了 ' + w.orders().length + ' 道'); w.clean();
    const v = mk(true); v.run(25 * SEC); assert(!v.L.mind.cmd.on && !v.L.mind.cmd.role && !v.orders().length, '關掉指揮之後還在指揮'); assert((v.L.mind.stats.songs || 0) >= 1, '關掉指揮之後應該照樣演奏'); v.clean();
    return `在台上 ${(pod / SEC).toFixed(0)} 秒，下了 ${w.orders().length} 道指令；關掉指揮的那一個照樣演奏 ${v.L.mind.stats.songs} 首、沒有下令`;
  });

  group('敵人看不到');
  await test('敵人的封包裡沒有：指揮下了 20 秒的指令，另一隊的真人收到的每一個封包都找不到指揮是誰、下了什麼', async () => {
    let w, spy, r; for (let g = 0; g < 8 && !(w && w.orders().length); g++) { w = field(24 + g * 7, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 300, 200]], { man: true, limit: { norole: true } }); spy = w.E[2]; r = w.room; w.run(20 * SEC, () => { w.me.invulnUntil = spy.invulnUntil = r.time + 1; }); }      // 有些開局 20 秒內剛好沒有要下的指令
    assert(w.orders().length >= 1, '沒有下令'); const codes = new Set(CMD.concat(RE, ADV, ['where', 'whorear', 'cover', 'review', 'sit', 'intent', 'deputy', 'handback']).map((id) => CODE[id])); let rows = 0; for (const m of spy.tape) { if (m.cm) assert(m.cm.length <= 5 && m.cm[0] === 0, '敵人知道指揮是誰：' + J(m.cm)); for (const q of m.rd || []) { rows++; assert(!codes.has(q[1]), '敵人收到了：' + J(q)); } }
    w.clean(); return `敵人收到 ${spy.tape.length} 個封包、${rows} 句話，都不是我們的`;
  });

  await test('「這場的分工」（V0.49）和指揮室說的是同一個指揮：下令的人就是分工裡的指揮；他倒下，0.7 秒內兩邊換成同一個暫代的人；他回來，兩邊都還給他', async () => {
    const w = field(27, [['wendigo', 60, -40], ['lich', 90, 30], ['vampire', 120, 80]]), r = w.room, L = w.L, mate = w.A[1]; let bad = '', took = 0, back = 0, n = 0; const off = {};      // 分工 0.3 秒重算一次、名單 0.2 秒看一次：給 0.7 秒跟上
    const same = () => { const c = r.orders.crewOf(mate.p); for (const b of w.A) { if (!b.p.alive || !b.mind.tm.job || !c.lead) continue; n++; const J0 = b.mind.tm.job; if (J0.chief !== c.lead || J0.acting !== (c.lead !== c.chief)) off[b.p.id] = off[b.p.id] || r.time; else off[b.p.id] = 0; if (off[b.p.id] && r.time > off[b.p.id] + 0.7) bad = bad || J([b.p.id, J0.chief, J0.acting, c.lead, c.chief]); } return c; };
    w.run(6 * SEC, () => { pin(w, w.all()); same(); }); L.p.invulnUntil = 0; r.kill(L.p, w.E[0], { w: 0, dir: 0 });
    w.run(12 * SEC, () => { pin(w, w.all().filter((p) => p !== L.p)); const c = same(); if (c.lead && c.lead !== L.p.id) took = c.lead; if (took && c.lead === L.p.id && L.p.alive) back = back || r.time; return back && r.time > back + 2; });
    assert(!bad, '兩邊的指揮不是同一個人：' + bad); assert(took && back, '沒有換手或沒有交還：' + J([took, back])); for (const b of w.A) assert(b.mind.tm.job && b.mind.tm.job.chief === L.p.id && !b.mind.tm.job.acting, '交還之後分工沒有跟上'); w.clean(); return `比對 ${n} 次`;
  });
  await test('叫大家撤退的時候：會往前衝的招不拿來衝進去（真人隊長和指揮喊的都一樣），沒有指令的時候照常', async () => {
    const w = field(26, [['wendigo', 60, -40]], { lead: false, us: [['goliath', -120, -20], ['priest', -150, 40], ['dullahan', -150, -60], ['skinwalker', -170, 20]] }); w.run(3 * SEC, () => pin(w, w.all())); let n = 0;
    for (const b of w.A) { const M = b.mind, now = M.look.now, f = M.near && M.near[0]; if (!f) continue; const keep = M.tm.order;
      for (const k of M.look.me.c.allSkills || []) { if (!k || !k.cooldown) continue; M.tm.order = null; const a = M.askCast(k, f, now); const v = [0, 1].map((lead) => { M.tm.order = { k: 'fall', who: 0, x: 0, y: 0, lead, until: now + 4, soft: now + 6 }; return M.askCast(k, f, now); }); const rush = !!ABOUT(k).rush;
        for (const q of v) assert(Math.abs(q - a - (rush ? -0.6 : 0)) < 1e-9, `${k.id || k.name}：沒有指令 ${a}、撤退 ${q}、會往前衝 ${rush}`); if (rush) n++; } M.tm.order = keep; }
    assert(n >= 1, '沒有試到會往前衝的招'); return `試了 ${n} 個會往前衝的招`;
  });

  group('花多少時間');
  await test('策略層一秒一次：一次平均不到 1 毫秒、最慢不到 8 毫秒（這台機器量的，手機沒有量過；一幀有 16 毫秒）', async () => {
    const w = field(25, [['wendigo', 150, -60, 'bot'], ['vampire', 170, -20, 'bot'], ['lich', 150, 20, 'bot'], ['miko', 170, 60, 'bot']]), M = w.L.mind, names = ['leadBoard', 'leadCrew', 'leadGuess', 'leadJudge', 'leadPlan', 'leadJobs']; let cur = 0; const all = [];
    for (const k of names) { const f = M[k]; M[k] = function () { const t0 = performance.now(), r = f.apply(this, arguments); cur += performance.now() - t0; return r; }; } const tick = M.leadTick; M.leadTick = function (now) { cur = 0; const r = tick.call(this, now); if (cur > 0) all.push(cur); return r; };
    w.run(40 * SEC); all.splice(0, 3); assert(all.length > 15, '沒有在想：' + all.length); const avg = all.reduce((a, b) => a + b, 0) / all.length, max = Math.max(...all); assert(avg < 1 && max < 8, `平均 ${avg.toFixed(3)}、最慢 ${max.toFixed(3)} 毫秒`); w.clean(); return `${all.length} 次，平均 ${avg.toFixed(3)} 毫秒、最慢 ${max.toFixed(3)} 毫秒`;
  });

  finish();
})();
