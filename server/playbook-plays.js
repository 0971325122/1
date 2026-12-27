'use strict';
/*
 * PIXEL ARENA V0.38 - 夢魘的戰術資料：十八套，每一套一筆（V0.49 看定位、看模式的十一套在 server/playbook-squad.js，角色組合的十套在 server/playbook-combo.js，由這裡載入接在後面）
 *
 * 這個檔案只有「怎麼打」：什麼情形可以用、誰站哪個位置、每個位置做什麼、怎樣算打中第一招、怎樣算做完、怎樣算成功。
 * 流程（提議 → 可以／差幾秒 → 倒數 → 執行 → 停、兩人同時喊、失敗兩次就少用、統計）在 server/mind-play.js，名稱在 shared/lines.js 的 PLAYS。
 * 每一個函式拿到的 M 是那個夢魘自己的大腦（server/mind.js）：只有他看到、聽到、收到的東西。
 *
 * ---- 每一筆的欄位 ----
 *   id      和 shared/lines.js 的 PLAYS 一樣
 *   how     一句話說明（給人看）
 *   boss    對 Boss 也能用；horde 對一群喪屍也能用
 *   quick   不用倒數：對方說「可以」就馬上開始（換班、賣我、開飯本來就不是同時出手的）
 *   first   誰出第一招（'a'）：由他判斷有沒有中，沒中就喊「停」。沒寫 = 喊的人判斷
 *   need    每個位置要好的招 { a: [kind], b: [kind] }：回答「可以」之前先看自己的冷卻，還要等就回「差幾秒」；開始之前先留著不放
 *   reach   每個位置要離他多近才做得到（px）：太遠就回「差幾秒」或「太遠了」
 *   quiet   這幾個位置的人在開始之前不出手（還在偽裝、還在埋伏）
 *   span    開始之後最多幾秒要做完；after 做完之後再看幾秒算不算成功；cut 他掉了幾成血算成功（沒寫 = 0.4；倒下一定算）
 *   leave   （可省略）沒分到 a 的人在他剩幾點血以下的時候停手，留給 a 收（V0.43）
 *   own      第一招是我的招：等我自己覺得現在該放它的時候才喊（mind-play.js 的 playFirst），不為了湊戰術硬放
 *   cold    還沒打起來的時候才適合（要先站位置、要等他的）：我這兩秒沒有打到人、也沒有被打，才考慮
 *   plan(M, f, near, now)      要不要喊：回傳 { v 估計的好處 0 ~ 1, a, b, c 各個位置由誰來（編號）, x, y 要去的地方 }，null = 現在不適合。near = 旁邊會說話的隊友
 *   can(M, p, role, f, now)    （可省略）除了 need、reach 之外，我這個位置還要幾秒；回傳字串 = 做不到的原因（shared/lines.js 的 WHY_ID）
 *   set(M, p, f, now)          （可省略）大家到位了沒有：到位才開始倒數
 *   move(M, p, role, f, pl, now)   走位。回傳 true = 往哪裡走已經決定了。role 是 '' 的人（沒分到位置）也會叫；f 可能是 null（看不到他）
 *   shot(M, p, role, f, now)   我這個位置現在該放哪一招：{ kind, a, d, tol } = 現在放；{ kind, prep: true } = 先換到那一套技能組；null = 沒有
 *   key(M, p, f, now)          第一招：1 中了、−1 沒中、0 還不知道
 *   done(M, p, f, now)         做完了沒有
 *   won(M, p, f, now)          （可省略）算不算成功；沒寫就看他倒下了、或掉了 cut 成的血
 *
 * ---- 新增一套戰術要補什麼 ----
 *   shared/lines.js 的 PLAYS 最後加名字（只能往後加）→ 這裡加一筆 → node tools/bots.js team nightmare+coin nightmare+talk 800 kills：表上看使用次數、完成率、成功率（完成率低於三成要回來看原因），最下面「丟銅板」看做了比不做好還是差。
 * ---- 新增一個角色要補什麼 ----
 *   通用的七套不用補。他的招適合跟別人搭配的話，在這裡加一筆，或在既有的那一筆的 need、plan 加上他的技能 kind。
 */
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const LINES = require('../shared/lines.js');
const Book = require('./playbook.js');

const about = Book.about, hyp = (x, y) => Math.sqrt(x * x + y * y), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const adiff = (a, b) => { let d = (a - b) % 6.283185307; if (d > 3.141592654) d -= 6.283185307; else if (d < -3.141592654) d += 6.283185307; return d; };
const has = (c, kind) => !!(c && CH.skillOfKind(c, kind));
const pick = (list, score) => { let b = null, bs = 0; for (const o of list) { const s = score(o); if (s > bs) { bs = s; b = o; } } return b; };
const from = (o, f) => hyp(o.x - f.x, o.y - f.y);
const anchored = (f) => !!f.t.c.boss || CH.anchored(f.t.c, CH.hungerOfBits(f.t.c, f.t.bits));      // 撞不動、關不住的
const lone = (M, f, r) => { let n = 0; for (const g of M.foes.values()) if (g !== f && g.on && !g.t.npc && hyp(g.x - f.x, g.y - f.y) < r) n++; return n; };      // 他旁邊還有幾個
const fit = (o) => o.hpf > 0.35;
// 照戰術一起上：積極一點，不要再等。只管一開始的那一下（PUSH 秒），接下來照自己角色的打法；快不行了、他正強要避開的人也照原本的判斷，不要為了戰術送死
const PUSH = 1.5, BAIL = new Set(['retreat', 'wait', 'evade', 'last', 'deny', 'cut']);
const strike = (M, f, pl, p) => { if (!f || M.look.now - (p.keyAt || p.go) > PUSH || (f.still < 0.2 && (BAIL.has(pl.id) || M.hpf < 0.3))) return false; pl.id = 'strike'; pl.wG *= 1.35; pl.wR *= 0.85; pl.sprint = 1; pl.cover = 0; if (!M.arm.gun && !(pl.band && pl.band[1] <= M.arm.R + 2)) pl.band = [M.arm.R * 0.35, M.arm.R - 5]; return false; };
// 已經打起來了：這時候停下來等只會白白挨打，照原本的打
const hot = (M, f, now) => f.d < (M.arm.gun ? 60 : M.arm.R + 22) || !M.quiet(1.2);
// 在原地附近等：不靠近、也不走遠
const wait = (M, f, pl, lo, hi) => { if (hot(M, f, M.look.now)) return false; pl.id = 'hold'; pl.band = [lo, hi]; pl.wB = 0.45; pl.wG *= 0.6; pl.sprint = Math.max(pl.sprint, 0.6); pl.cover = 0; return false; };
const go = (M, pl, id, x, y, now) => { pl.id = id; pl.band = null; pl.free = 1; pl.sprint = 1; pl.cover = 0; pl.wG *= 0.7; M.goTo(clamp(x, 14, M.look.map.PW - 14), clamp(y, 14, M.look.map.PH - 14), now); return true; };
const spot = (M, x, y, r) => { const m = M.look.me, d = hyp(x - m.x, y - m.y); return { a: Math.atan2(y - m.y, x - m.x), d, tol: Math.max(0.08, Math.atan2(r || 14, Math.max(20, d))) }; };
const lx = (t) => CH.lureOf(t.lx);
const caught = (f) => f.still > 0.22 || f.t.act === ACT.LURE || f.t.act === ACT.GULP;

const PLAYS = [
  // ================================================================== 通用
  {
    id: 'fake', how: '一起往轉角後面撤，他追過來、轉過角的那一刻同時回頭打', span: 4.5, after: 4,
    plan(M, f, near, now) {
      if (f.t.npc || f.arm.gun || !f.chase || f.d < 45 || f.d > 170 || M.hpf < 0.3 || (M.hpf > 0.7 && M.ch.r > 1)) return null;      // 他正追過來、而且我看起來真的該退：滿血又佔上風的人往後跑，沒有人會追
      const m = M.look.me, us = near.filter((o) => hyp(o.x - m.x, o.y - m.y) < 170 && fit(o)); if (!us.length) return null;
      const n = 1 + lone(M, f, 150); if (n > us.length + 1) return null; const c = M.corner(f, now); if (!c) return null;
      return { v: 0.3 + 0.08 * (us.length + 1 - n) + c.q * 0.12 + (M.ch.r < 1.2 ? 0.08 : -0.1), a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: c.x, y: c.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go' || !role) return false; const m = M.look.me, d = hyp(p.x - m.x, p.y - m.y);
      if (p.key === 1) return strike(M, f, pl, p);
      if (d > 26) return go(M, pl, 'fake', p.x, p.y, now);
      if (f) { const e = hyp(f.x - p.x, f.y - p.y); pl.id = 'fake'; pl.band = [Math.max(30, e - 30), e + 60]; pl.free = 0; } return true;
    },
    key(M, p, f, now) { if (!f) return now - p.go > 3.4 ? -1 : 0; const e = hyp(f.x - p.x, f.y - p.y); if (now - p.go > 0.7 && (e < 85 || f.d < M.arm.R + 20 && now - p.go > 1)) return 1; return now - p.go > 3.2 ? -1 : 0; },
    done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 0.5
  },
  {
    id: 'pinch', how: '一個人在正面拖住，其他人繞到兩側，到位之後同時開打', boss: true, span: 3, after: 4,
    plan(M, f, near, now) {
      if (f.t.npc && !f.t.c.boss || f.d > 210 || M.hpf < 0.35) return null; const m = M.look.me, us = near.filter((o) => from(o, f) < 210 && fit(o)); if (!us.length) return null;      // 大家都已經在附近：從遠處繞過去，走到的時候他早就不在原地了
      const n = 1 + lone(M, f, 170); if (n > us.length || !(f.arm.shield || f.arm.gun || f.t.c.boss)) return null;      // 人要比他們多才分得開；舉盾的、會一直退的遠程才值得繞
      const all = [{ id: m.id, x: m.x, y: m.y, hpf: M.hpf, c: m.c, k: null }].concat(us), front = pick(all, (o) => (from(o, f) < 125 ? (o.c.stats.hp / 100) * o.hpf + (o.c.resist ? 0.5 : 0) + 0.2 : 0)); if (!front) return null; const side = all.filter((o) => o !== front && from(o, f) > 45); if (!side.length) return null;      // 正面已經有人纏住他了，才輪得到繞過去；已經貼著他打的人不要叫走
      side.sort((p, q) => from(p, f) - from(q, f));
      const a0 = Math.atan2(front.y - f.y, front.x - f.x); if (side.some((o) => Math.abs(adiff(Math.atan2(o.y - f.y, o.x - f.x), a0)) > 1.6 && from(o, f) < 120)) return null;      // 本來就在兩側了
      const q = M.flankOf({ a: front.id, b: side[0].id }, 'b', f); if (!q || hyp(q.x - side[0].x, q.y - side[0].y) > 170) return null;      // 他繞得過去、而且兩秒內到得了，才問他
      return { v: 0.34 + 0.1 * (us.length + 1 - n) + (f.arm.shield ? 0.12 : 0) + (f.arm.gun ? 0.06 : 0), a: front.id, b: side[0].id, c: side[1] ? side[1].id : 0, x: f.x, y: f.y };
    },
    can(M, p, role, f) { if (role === 'a' || !f) return 0; const q = M.flankOf(p, role, f); if (!q) return 'far'; const m = M.look.me, s = Math.max(0, hyp(q.x - m.x, q.y - m.y) - 40) / Math.max(60, M.spd * 1.25); return s > 1.8 ? 'far' : s; },
    set(M, p, f, now) { if (!f || f.d > 320) return false; const a = M.whereIs(p.a), b = M.whereIs(p.b); return !!a && !!b && from(b, f) < 150 && Math.abs(adiff(Math.atan2(a.y - f.y, a.x - f.x), Math.atan2(b.y - f.y, b.x - f.x))) > 1.1; },
    move(M, p, role, f, pl, now) {
      if (!f || !role) return false; if (p.st === 'go') return strike(M, f, pl, p);
      if (role === 'a') return false;      // 正面的人照原本的打，把他纏住就好
      const q = M.flankOf(p, role, f), m = M.look.me; if (!q || hyp(q.x - m.x, q.y - m.y) < 34) return wait(M, f, pl, Math.max(50, f.arm.R + 14), 130); return go(M, pl, 'flank', q.x, q.y, now);
    },
    key: (M, p, f, now) => (now - p.go > 0.2 ? 1 : 0),
    done(M, p, f, now) { if (!f) return false; const a = M.whereIs(p.a), b = M.whereIs(p.b); return now - p.go > 0.4 && !!a && !!b && from(a, f) < 190 && from(b, f) < 190 && Math.abs(adiff(Math.atan2(a.y - f.y, a.x - f.x), Math.atan2(b.y - f.y, b.x - f.x))) > 1; }
  },
  {
    id: 'bait', how: '血最少的人露面，其他人躲在旁邊，他一靠近就一起打', cold: true, span: 7, after: 4,
    plan(M, f, near, now) {
      if (f.t.npc || f.d < 150 || f.d > 420 || (f.arm.gun && f.arm.R > 200) || !f.chase) return null;      // 他正往這邊來才釣得到
      const m = M.look.me, us = near.filter((o) => hyp(o.x - m.x, o.y - m.y) < 150); if (!us.length) return null;
      const n = 1 + lone(M, f, 170); if (n > us.length + 1) return null; const all = [{ id: m.id, x: m.x, y: m.y, hpf: M.hpf }].concat(us); let low = all[0]; for (const o of all) if (o.hpf < low.hpf) low = o; if (low.hpf > 0.8 || low.hpf < 0.2) return null;
      const c = M.corner(f, now); if (!c) return null; const hide = all.filter((o) => o !== low); if (hide.some((o) => !fit(o))) return null;
      return { v: 0.36 + 0.1 * (us.length + 1 - n) + c.q * 0.1, a: low.id, b: hide[0].id, c: hide[1] ? hide[1].id : 0, x: c.x, y: c.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go' || !role) return false; if (p.key === 1) return strike(M, f, pl, p); const m = M.look.me;
      if (role === 'a') { if (!f) return false; const e = hyp(p.x - m.x, p.y - m.y); pl.id = 'lead'; pl.wG *= 0.6; pl.sprint = 1; if (e > 70) { pl.band = null; pl.free = 0.7; M.goTo(p.x, p.y, now); return true; } pl.band = [Math.max(90, f.arm.R + 50), 260]; pl.wB = 0.35; return true; }
      if (hyp(p.x - m.x, p.y - m.y) > 30) return go(M, pl, 'lurk', p.x, p.y, now); pl.id = 'lurk'; pl.band = null; pl.free = 0.3; pl.sprint = 0; pl.wG *= 0.5; return true;
    },
    key(M, p, f, now) { if (f && f.seen && hyp(f.x - p.x, f.y - p.y) < 105) return 1; return now - p.go > 6 ? -1 : 0; },
    done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 0.4
  },
  {
    id: 'swap', how: '前面的人受了傷就退到他打不到的地方，已經貼上去的人接著打，不讓他喘息', boss: true, horde: true, quick: true, span: 2.6, after: 1.5,
    plan(M, f, near, now) {
      if (M.hpf > 0.5 || f.arm.gun && !f.t.c.boss || f.d > f.arm.R + 60 || f.hpe < 40 || M.look.now - M.hurtAt > 2) return null;
      if (f.d < f.arm.R + 12 && f.still < 0.2 && f.sp > M.spd * 0.95) return null;      // 他貼著我又跑得比我快：轉身只會白挨打，不如照打
      const m = M.look.me, b = pick(near.filter((o) => o.seen && o.hpf > M.hpf + 0.25 && from(o, f) < (M.shooter(o.c) ? 200 : 62)), (o) => o.hpf + 0.5 - from(o, f) / 300); if (!b) return null;      // 接手的人已經打得到他了才換：中間空一段沒有人打，他就喘過氣來了
      return { v: 0.42 + (0.5 - M.hpf) * 0.5 + (b.hpf - M.hpf) * 0.2, a: m.id, b: b.id, x: m.x, y: m.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go' || !f) return false; if (role === 'b') return strike(M, f, pl, p);
      if (role !== 'a' || p.ok) return false; const R = f.arm.gun ? 90 : f.arm.R; pl.id = 'relief'; pl.band = [R + 12, R + 62]; pl.wB = 0.4; pl.wR *= 1.3; pl.sprint = 1; return false;      // 退到他剛好搆不到的地方就好：面對著他退、打得到就照打，不要轉身跑
    },
    done(M, p, f, now) { const a = M.whereIs(p.a), b = M.whereIs(p.b); return !!f && !!a && !!b && now - p.go > 0.4 && from(a, f) > (f.arm.gun ? 80 : f.arm.R + 6) && from(b, f) < from(a, f) + 60; },
    won: (M, p) => !M.tm.fell[p.a] || M.tm.fell[p.a] < p.go
  },
  {
    id: 'draw', how: '一個人在他的大招剛好打不到的地方晃，逼他先交出來，交了大家再上', boss: true, cold: true, span: 5, after: 4,
    plan(M, f, near, now) {
      const k = M.bigOf(f, now); if (!k || f.d > (f.t.c.boss ? 260 : 180) || f.d < 60 || !(f.t.c.boss || (f.chase && f.t.casts[k.cdUid] !== undefined))) return null;      // 看過他放那一招、現在又好了，才值得騙
      const m = M.look.me, us = near.filter((o) => from(o, f) < 320 && fit(o)); if (!us.length || M.hpf < 0.5 || (!f.t.c.boss && M.failed('draw', now))) return null;      // 不上鉤的對手，隔一陣子再試
      const n = 1 + lone(M, f, 170); if (n > us.length + 1) return null; const nimble = (c, sp) => sp / 90 + (c.flight || (c.aux && c.aux.kind === 'blink') ? 0.7 : 0) + (has(c, 'dash') ? 0.3 : 0), all = [{ id: m.id, c: m.c, hpf: M.hpf }].concat(us), a = pick(all, (o) => nimble(o.c, o.c.stats.speed) * (o.hpf > 0.5 ? 1 : 0.3)); if (!a) return null; const rest = all.filter((o) => o !== a);
      return { v: 0.3 + Math.min(0.2, about(k).dmg / 500) + 0.05 * (us.length + 1 - n), a: a.id, b: rest[0].id, c: rest[1] ? rest[1].id : 0, x: f.x, y: f.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go' || !f || !role) return false; if (p.key === 1) return strike(M, f, pl, p); const k = M.bigOf(f, now) || p.big, s = k && about(k), R = s ? Math.min(165, s.shape === 'self' ? s.r : s.max) : f.arm.R + 60;      // 再遠就看不到他了
      p.big = k || p.big;
      if (role === 'a') { pl.id = 'lead'; pl.band = [Math.max(R - 30, f.arm.gun ? 60 : f.arm.R + 12), R + 10]; pl.wB = 0.5; pl.wG *= 0.7; pl.wR *= 1.2; pl.sprint = 1; return false; } return wait(M, f, pl, R + 10, R + 90);
    },
    key(M, p, f, now) { if (!f) return now - p.go > 3 ? -1 : 0; for (const k of f.t.c.allSkills || []) if (k && !k.evolved && M.isBig(k)) { const at = f.t.casts[k.cdUid]; if (at !== undefined && at > p.go - 0.15 && at < now + 0.05) return 1; } return now - p.go > (f.t.c.boss ? 4.6 : 3) ? -1 : 0; },
    done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 0.4
  },
  {
    id: 'stay', how: '一個人留下來把技能全部交出去，其他人先走', quick: true, span: 4, after: 2,
    plan(M, f, near, now) {
      if (f.t.npc || M.ch.r > 0.6 || f.d > 200 || !M.ready.length) return null; const m = M.look.me, us = near.filter((o) => from(o, f) < 260); if (!us.length) return null; const n = 1 + lone(M, f, 200); if (n < us.length + 1) return null;
      const w = M.load(), rich = us.some((o) => M.bagOf(o.id) >= 2 || (M.tm.heard[o.id] || {}).pts >= 2); if (w.pts >= 2) return null;
      const doomed = M.hpf < 0.4 && f.d < 120 && (f.arm.gun || f.sp > M.spd * 0.98); if (!doomed && !(rich && !us.some((o) => o.hpf > M.hpf + 0.1))) return null;      // 本來就走不掉的人留下來；隊友背著禮物的話，血最多的人留下來。沒有這些理由，拿一個走得掉的人去換不划算
      if (us.every((o) => o.hpf > 0.6) && !rich) return null; const to = M.rally(near, f); return { v: 0.4 + (rich ? 0.2 : 0) + (M.hpf < 0.3 ? 0.1 : 0) + Math.min(0.1, M.ready.length * 0.04), a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: to.x, y: to.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go') return false;
      if (role === 'a') { if (!f) return false; pl.id = 'last'; pl.wR = 0.45; pl.wG = 1.6; pl.sprint = 1; pl.free = 0; pl.cover = 0; if (!M.arm.gun) pl.band = [M.arm.R * 0.3, M.arm.R - 4]; return true; }
      if (f && M.badWay(p.x, p.y, f)) return false; return go(M, pl, 'retreat', p.x, p.y, now);
    },
    done(M, p, f, now) { if (!f) return now - p.go > 1; let ok = true; for (const id of [p.b, p.c]) { const o = id && M.whereIs(id); if (o && from(o, f) < 170) ok = false; } return ok && now - p.go > 0.6; },
    won(M, p) { return [p.b, p.c].every((id) => !id || !(M.tm.fell[id] > p.go)); }
  },
  { id: 'scatter', how: '範圍大招要來了：馬上各自往不同方向走開（看到就喊、聽到就走，不用問也不用倒數；做法在 mind-call.js 的 scatterTick）', boss: true, horde: true, plan: () => null, done: () => true },

  // ================================================================== 角色組合
  {
    id: 'lock', how: '巫女把他封在結界裡，隊友進去打，再接清淨事祓', first: 'a', need: { a: ['kekkai'] }, reach: { a: 225, b: 260, c: 260 }, span: 5, after: 1.5, cut: 0.5,
    plan(M, f, near, now) {
      const m = M.look.me; if (!has(m.c, 'kekkai') || M.upIn('kekkai') > 0.3 || (M.look.hud.of < 10 && (M.upIn('harae') > 1 || lone(M, f, 120) || !M.quiet(1)))      // 結界和無我共用冷卻：供奉滿了、或他落單又接得上清淨事祓，才值得用在這裡
        || f.t.npc || anchored(f) || f.ring || f.cage || f.d > 230 || !f.los || M.rings.length || M.hpf < 0.25) return null;
      const us = near.filter((o) => from(o, f) < 240 && fit(o)); if (!us.length) return null; const n = 1 + lone(M, f, 85); us.sort((p, q) => from(p, f) - from(q, f)); if (from(us[0], f) > (M.shooter(us[0].c) ? 165 : 105) || f.d > 165) return null;      // 封起來只有四到六秒：要有人馬上打得到他，還在遠處走過來就來不及
      return { v: 0.5 + 0.12 * (us.length + 1 - n) + (M.upIn('harae') < 3 ? 0.08 : 0) + (f.hpe < 70 ? 0.08 : 0), a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: f.x, y: f.y };
    },
    shot(M, p, role, f, now) {
      if (role !== 'a' || !f) return null; if (p.st !== 'go') return { kind: 'kekkai', prep: true };
      if (!p.shots.kekkai) return now - p.go < 1 && f.d < 230 ? Object.assign({ kind: 'kekkai' }, M.sealAt(f)) : null;
      if (p.key === 1 && f.cage && M.upIn('harae') < 0.2 && f.d < 118 && (f.cage.until - now < 2.6 || f.hpe < 50)) return { kind: 'harae', a: f.ang, d: f.d, tol: 9 }; return null;
    },
    move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role === 'a' && p.key === 1 && M.upIn('harae') < 1.5) { pl.id = 'combo'; pl.band = f.arm.gun ? [10, 70] : [f.arm.R + 6, 96]; pl.wB = 0.5; pl.sprint = 1; return false; } if (p.key !== 1) return false; return strike(M, f, pl, p); },
    key(M, p, f, now) { if (f && f.cage) return 1; const at = p.shots.kekkai || (M.look.me.id !== p.a ? p.go + 0.3 : 0); return at ? (now - at > 1.45 ? -1 : 0) : now - p.go > 1.1 ? -1 : 0; },      // 飛 0.6 秒，加上手和眼睛慢的那一點
    done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.2
  },
  {
    id: 'twice', how: '巫女三千大世界，福爾圖娜馬上修正，再來一次三千大世界', boss: true, horde: true, quick: true, first: 'a', need: { a: ['sanzen'], b: ['amend'] }, reach: { a: 105, b: 240 }, span: 16, after: 1,
    plan(M, f, near, now) {
      const m = M.look.me, miko = has(m.c, 'sanzen'), fate = has(m.c, 'amend'); if (!miko && !fate) return null; const o = near.find((q) => has(q.c, miko ? 'amend' : 'sanzen') && hyp(q.x - m.x, q.y - m.y) < 260); if (!o) return null;
      if (M.upIn(miko ? 'sanzen' : 'amend') > 0.5 || M.mateCd(o, miko ? 'amend' : 'sanzen', now) > 0.5) return null; const a = miko ? { x: m.x, y: m.y, hpf: M.hpf } : o, n = [...M.foes.values()].filter((g) => g.on && hyp(g.x - a.x, g.y - a.y) < 130).length; if (from(a, f) > (f.still > 0.3 ? 100 : 78) || a.hpf < 0.2) return null; const ripe = miko ? M.look.hud.of >= 10 : !!o.k && lx(o.k).torii; if (!ripe && n < 2) return null;      // 供奉滿了（身後有鳥居）、或圍上來兩個以上才值得
      if (n < 2 && f.hpe < 90) return null; return { v: 0.55 + 0.15 * (n - 1), a: miko ? m.id : o.id, b: miko ? o.id : m.id, x: a.x, y: a.y };
    },
    shot(M, p, role, f, now) {
      if (role === 'a') { if (p.st !== 'go') return { kind: 'sanzen', prep: true }; if (!p.shots.sanzen) return f && f.d < 100 && now - p.go < 1.2 ? { kind: 'sanzen', a: f.ang, d: f.d, tol: 9 } : null; if (p.again && M.upIn('sanzen') < 0.1 && !p.two && f && f.d < 100) { p.two = now; return { kind: 'sanzen', a: f.ang, d: f.d, tol: 9, more: true }; } return null; }
      if (role !== 'b' || p.st !== 'go') return null; const a = M.look.tracks.get(p.a); if (!a) return null; if (a.act === ACT.SANZEN) p.saw = now; else if (p.saw && now - p.saw > 0.1 && now - p.saw < 3 && !p.shots.amend && M.look.ties.some((t) => t.id === p.a)) return { kind: 'amend', a: 0, d: 60, tol: 9 }; return null;
    },
    move(M, p, role, f, pl, now) { if (role === 'b' && p.st === 'go') { const a = M.whereIs(p.a), m = M.look.me; if (a && hyp(a.x - m.x, a.y - m.y) > 230) return go(M, pl, 'escort', a.x, a.y, now); } if (role === 'a' && p.st === 'go' && p.again && f) { pl.id = 'strike'; pl.band = [10, 70]; pl.wB = 0.5; pl.sprint = 1; } return false; },
    key(M, p, f, now) { if (f && (lx(f.t).bound || CH.lureOf(f.t.lx).kneel)) return 1; if (f && f.t.c.boss && now - p.go > 1.2 && f.d < 130) return 1; const at = p.shots.sanzen; return at ? (now - at > 1.4 ? -1 : 0) : now - p.go > 1.4 ? -1 : 0; },
    done(M, p, f, now) { const a = M.look.me.id === p.a ? p.two : 0; if (M.look.me.id === p.a && p.shots.sanzen && !p.again && now - p.shots.sanzen > 5 && M.upIn('sanzen') < 0.5) p.again = true; if (a) return true; const t = M.look.tracks.get(p.a); if (t && t.act === ACT.SANZEN && p.fixed && now > p.fixed + 0.5) return true; for (const e of M.look.events) if (e[0] === 'amd') p.fixed = now; return false; }
  },
  {
    id: 'ram', how: '杜拉罕把他撞倒，結界馬上落在他身上；或把他撞進驚喜禮物', own: true, first: 'a', need: { a: ['dash'], b: ['kekkai'] }, reach: { a: 165, b: 235 }, span: 3.8, after: 2.5, cut: 0.5,
    plan(M, f, near, now) {
      const m = M.look.me, k = CH.skillOfKind(m.c, 'dash'); if (!k || !k.pierce || M.upIn('dash') > 0.25 || f.t.npc || anchored(f) || f.ring || !f.los || f.d < 36 || f.d > 165) return null;
      const t = M.trapFor(f), b = near.find((o) => has(o.c, 'kekkai') && M.mateCd(o, 'kekkai', now) < 0.6 && from(o, f) < 215); if (!b && !t) return null; const n = lone(M, f, 90), more = near.filter((o) => from(o, f) < 230).length;
      return { v: 0.5 + 0.08 * more - 0.06 * n + (t && b ? 0.08 : 0), a: m.id, b: b ? b.id : 0, x: t ? t.x : f.x, y: t ? t.y : f.y, tx: t ? 1 : 0 };
    },
    shot(M, p, role, f, now) {
      if (!f) return null; if (role === 'b') { if (p.st !== 'go') return { kind: 'kekkai', prep: true }; return !p.shots.kekkai && caught(f) && f.d < 235 ? Object.assign({ kind: 'kekkai' }, M.sealAt(f)) : null; }
      if (role !== 'a' || p.st !== 'go' || p.shots.dash || !f.los || !f.clear || f.d > 160) return null; if (p.tx && !p.b && !M.lined(f, p)) return null; if (f.d > 50 && M.pLine(f, 460, 13, 0) < (now - p.go < 1.2 ? 0.6 : 0.45)) return null; M.leadTo(f, f.d / 460);      // 他正橫著走：等一下，看準再衝
      return { kind: 'dash', a: M.la, d: M.ld, tol: 0.12 };
    },
    move(M, p, role, f, pl, now) {
      if (!f || !role) return false; if (p.key === 1) return strike(M, f, pl, p); if (role === 'b') return wait(M, f, pl, 90, 200);
      if (p.tx && !M.lined(f, p)) { const e = Math.max(1, hyp(p.x - f.x, p.y - f.y)), x = f.x - (p.x - f.x) / e * 88, y = f.y - (p.y - f.y) / e * 88; if (!M.look.map.circleBlocked(clamp(x, 8, M.look.map.PW - 8), clamp(y, 8, M.look.map.PH - 8), 8)) return go(M, pl, 'flank', x, y, now); } pl.band = [56, 130]; pl.wB = 0.4; pl.sprint = 1; return false;
    },
    key(M, p, f, now) { if (f && now - p.go > 0.1 && caught(f)) return 1; const at = p.shots.dash; return at ? (now - at > 0.95 ? -1 : 0) : now - p.go > 2.6 ? -1 : 0; },
    done: (M, p, f, now) => p.key === 1 && !!f && (!!f.cage || f.t.act === ACT.GULP || (!p.b && now - p.keyAt > 0.8))
  },
  {
    id: 'ceiling', how: '魔彈射手先放傾洩魔彈，巫妖等一下用漩渦把人吸在底下', boss: true, horde: true, first: 'a', need: { a: ['vortex'], b: ['downpour'] }, reach: { a: 235, b: 300 }, span: 5, after: 1.5, cut: 0.5,
    plan(M, f, near, now) {
      const m = M.look.me, lich = has(m.c, 'vortex'), gun = has(m.c, 'downpour'); if (!lich && !gun || f.d > 280) return null; if (gun && !M.pactFree()) return null; const o = near.find((q) => has(q.c, lich ? 'downpour' : 'vortex')); if (!o || from(o, f) > 320 || (lich && !M.tm.freed[o.id])) return null;      // 射手的契約解除了沒有：看過他放技能才知道；不知道就等他自己喊
     
      if (M.upIn(lich ? 'vortex' : 'downpour') > 1.2 || M.mateCd(o, lich ? 'downpour' : 'vortex', now) > 0.6) return null; const n = M.crowd(f, 90); return { v: 0.42 + 0.14 * (n - 1) + (f.t.c.boss ? 0.1 : 0), a: lich ? m.id : o.id, b: lich ? o.id : m.id, x: f.x, y: f.y };
    },
    can: (M, p, role) => (role === 'b' && !M.pactFree() ? 'cd' : 0),
    shot(M, p, role, f, now) {
      if (role === 'a') { if (p.st !== 'go' || now - p.go < 1.05) return { kind: 'vortex', prep: true }; if (p.shots.vortex || !f || f.d > 262) return null; M.leadTo(f, 0.3); const q = spot(M, M.look.me.x + Math.cos(M.la) * Math.min(200, M.ld), M.look.me.y + Math.sin(M.la) * Math.min(200, M.ld), 26); q.kind = 'vortex'; return q; }
      if (role !== 'b' || p.st !== 'go' || p.shots.downpour || !f || now - p.go > 1) return null; const o = M.where(f, 0.8, { x: 0, y: 0 }), q = spot(M, o.x, o.y, 30); q.kind = 'downpour'; return q;
    },
    move(M, p, role, f, pl, now) { if (!f || role !== 'a' || p.key === 1) return false; pl.band = [f.arm.gun ? 110 : Math.max(100, f.arm.R + 50), 205]; pl.wB = 0.5; pl.sprint = 1; return false; },
    key(M, p, f, now) { const at = p.shots.vortex; if (M.look.me.id !== p.a) { const z = f && M.look.haz.find((h) => h.k === 'zone' && h.kind === 2 && !M.hostileTo(h.o) && hyp(h.x - f.x, h.y - f.y) < h.r); return z ? 1 : 0; } if (!at) return now - p.go > 2.2 ? -1 : 0; if (now - at < 0.5) return 0; return f && M.look.haz.some((h) => h.k === 'zone' && h.o === p.a && hyp(h.x - f.x, h.y - f.y) < h.r) ? 1 : now - at > 0.8 ? -1 : 0; },
    done: (M, p, f, now) => p.key === 1 && now - p.go > 3.2
  },
  {
    id: 'wall', how: '溫迪戈舉盾走在前面，遠程的人躲在他後面打', cold: true, first: 'a', reach: { a: 210 }, span: 3.2, after: 1.5, cut: 0.3,
    plan(M, f, near, now) {
      const m = M.look.me, all = [{ id: m.id, c: m.c, x: m.x, y: m.y, hpf: M.hpf, me: true }].concat(near), a = all.find((o) => o.c.resist && o.c.devour && o.hpf > 0.45); if (!a || !f.arm.gun || f.t.npc || f.t.c.pierce || M.bigOf(f, now)) return null;      // 魔彈會穿過盾；盾也擋不住範圍技能，他的大招還在的時候不要排成一直線
      const e = from(a, f); if (e < 70 || e > 200) return null;      // 舉著盾走得很慢：太遠的話走到一半他早就換位置了
     
      const back = all.filter((o) => o !== a && M.shooter(o.c) && hyp(o.x - a.x, o.y - a.y) < 150); if (!back.length) return null; const n = 1 + lone(M, f, 190); if (n > back.length + 1) return null;
      return { v: 0.4 + 0.08 * back.length - 0.06 * (n - 1), a: a.id, b: back[0].id, c: back[1] ? back[1].id : 0, x: a.x, y: a.y };
    },
    move(M, p, role, f, pl, now) {
      if (p.st !== 'go' || !f) return false; if (role === 'a') { if (f.d < M.arm.R + 16) return strike(M, f, pl, { keyAt: now }); M.brace = now + 0.4; pl.id = 'shield'; pl.band = [Math.max(24, M.arm.R - 8), M.arm.R + 34]; pl.wB = 0.35; pl.sprint = 0; pl.wR *= 0.8; return false; }
      if (!role) return false; const a = M.whereIs(p.a), m = M.look.me; if (!a) return false; const e = Math.max(1, from(a, f)), ux = (a.x - f.x) / e, uy = (a.y - f.y) / e, s = role === 'b' ? 11 : -11, x = a.x + ux * 26 - uy * s, y = a.y + uy * 26 + ux * s;
      pl.id = 'behind'; pl.band = null; pl.sprint = hyp(x - m.x, y - m.y) > 40 ? 1 : 0; pl.free = 0.5; pl.cover = 0;      // 大致跟在後面就好，該閃的照閃
      M.goTo(x, y, now); return true;
    },
    key: (M, p, f, now) => (now - p.go > 0.6 ? 1 : 0),
    done(M, p, f, now) { const a = M.whereIs(p.a), b = M.whereIs(p.b); if (b && !p.hb) p.hb = b.id === M.look.me.id ? M.hpf : b.hpf; if (a && b && hyp(a.x - b.x, a.y - b.y) < 80) p.near = (p.near || 0) + 1; else p.off = (p.off || 0) + 1; return now - p.go > 1.8 && (p.near || 0) > (p.off || 0); },
    won(M, p, f) {      // 走到他面前了，而且後面的人幾乎沒有受傷；或打掉他三成血
      const g = M.foes.get(p.who), a = M.whereIs(p.a), b = M.whereIs(p.b), hb = b ? (b.id === M.look.me.id ? M.hpf : b.hpf) : 0; return !g || M.tm.fell[p.who] > p.go || p.hp0 - g.hp / g.t.max >= 0.3 || (!!f && !!a && !!b && from(a, f) < 75 && hb > (p.hb || 1) - 0.15);
    }
  },
  {
    id: 'feast', how: '殘血的敵人留給溫迪戈或魅魔（還在成長的）收', quick: true, reach: { a: 125 }, span: 3, after: 0.1,
    plan(M, f, near, now) {
      if (f.t.npc || f.hpe > 60 || f.d > 170 || M.grower(M.look.me.c, M.look.me.bits, M.look.me.lx) || M.hpf < 0.35) return null; const a = pick(near.filter((o) => o.k && o.hpf > 0.3 && M.grower(o.c, o.k.bits, o.k.lx) && M.takes(o, f, now)), (o) => 2 - from(o, f) / 100); if (!a) return null;
      if (lone(M, f, 110) > 1 || M.bagOf(f.id)) return null; return { v: 0.45 + (f.still > 0.3 ? 0.1 : 0) - (f.hpe > 30 ? 0.05 : 0), a: a.id, b: M.look.me.id, x: f.x, y: f.y };
    },
    move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role === 'a') return strike(M, f, pl, p); M.tm.spare = { who: p.who, by: p.a, until: Math.min(p.until, p.go + 1.6) }; pl.id = 'spare'; pl.wG *= 0.4; return false; },
    done: (M, p) => !!M.tm.fell[p.who] && M.tm.fell[p.who] > p.go,
    won: (M, p) => M.tm.slain[p.who] === p.a
  },
  {
    id: 'finale', how: '福爾圖娜先指引（受到的傷害 +20%），吸血鬼馬上開幕收尾', boss: true, first: 'a', need: { a: ['guide'], b: ['opening'] }, reach: { a: 265, b: 140 }, span: 3, after: 2, cut: 0.6,
    plan(M, f, near, now) {
      const m = M.look.me, fate = has(m.c, 'guide'), vamp = !!m.c.ult && has(m.c, 'opening'); if (!fate && !vamp || f.t.npc && !f.t.c.boss) return null; const o = near.find((q) => q.k && (fate ? has(q.c, 'opening') && CH.ultUnlocked(q.c, q.k.bits) : has(q.c, 'guide'))); if (!o) return null;
      if (vamp && (!M.full() || M.look.hud.uc > 0.8)) return null; if (M.upIn(fate ? 'guide' : 'opening') > 0.5 && fate || M.mateCd(o, fate ? 'opening' : 'guide', now) > 0.5) return null; const v = fate ? o : { x: m.x, y: m.y }, g = fate ? { x: m.x, y: m.y } : o; if (from(v, f) > 175 || from(g, f) > 275) return null; if (!f.t.c.boss && f.hpe > 96) return null;
      return { v: 0.58 + (f.hpe < 72 ? 0.12 : 0), a: fate ? m.id : o.id, b: fate ? o.id : m.id, x: f.x, y: f.y };
    },
    can: (M, p, role) => (role === 'b' && !M.full() ? 'cd' : 0),
    shot(M, p, role, f, now) {
      if (p.st !== 'go' || !f || !f.los || !M.hittable(f)) return null; if (role === 'a') return !p.shots.guide && f.d < 272 ? { kind: 'guide', a: f.ang, d: f.d, tol: 0.18 } : null;
      return role === 'b' && !p.shots.opening && f.d < 142 && now - p.go > 0.25 ? { kind: 'opening', a: f.ang, d: f.d, tol: 0.35 } : null;
    },
    move(M, p, role, f, pl, now) { if (!f || role !== 'b' || p.shots.opening) return false; pl.id = 'strike'; pl.band = [40, 128]; pl.wB = 0.6; pl.sprint = 1; return false; },
    key(M, p, f, now) { if (M.look.me.id === p.a) return p.shots.guide && now - p.shots.guide > 0.1 ? 1 : now - p.go > 1 ? -1 : 0; const t = M.look.tracks.get(p.a), k = t && CH.skillOfKind(t.c, 'guide'); return k && t.casts[k.cdUid] > p.go - 0.1 ? 1 : 0; },
    done(M, p, f, now) { if (M.look.me.id === p.b) return !!p.shots.opening && now - p.shots.opening > 0.3; const t = M.look.tracks.get(p.b); return !!t && t.act === ACT.OPENING; }
  },
  {
    id: 'inside', how: '皮行者穿著敵人的皮混到他背後，用學舌引開注意，隊友從反方向進攻', first: 'a', quiet: ['a'], need: { a: ['dash'] }, reach: { b: 280, c: 280 }, span: 4, after: 3,
    plan(M, f, near, now) {
      const w = M.look.hud.wr; if (M.upIn('dash') > 0.5 || !w || w[0] !== 2 || w[1] < 3.5 || f.t.npc || f.d > 130 || !f.los) return null; const us = near.filter((o) => from(o, f) < 280 && fit(o)); if (!us.length) return null; if (1 + lone(M, f, 130) > us.length + 1) return null;
      const m = M.look.me, a = Math.atan2(f.y - m.y, f.x - m.x); return { v: 0.6, a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: f.x + Math.cos(a) * 90, y: f.y + Math.sin(a) * 90 };
    },
    shot(M, p, role, f, now) {
      if (role !== 'a' || !f) return null; if (p.st !== 'go') return !p.shots.mimic && M.upIn('mimic') < 0.05 && now - p.t0 > 0.1 ? Object.assign({ kind: 'mimic' }, spot(M, p.x, p.y, 40)) : null;      // 假的腳步聲、槍聲放在他的另一邊
      return !p.shots.dash && M.upIn('dash') < 0.05 && f.d < 138 && f.d > 16 && f.los && f.clear ? (M.leadTo(f, f.d / 400), { kind: 'dash', a: M.la, d: M.ld, tol: 0.14 }) : null;
    },
    move(M, p, role, f, pl, now) { if (!f || !role) return false; if (p.st === 'go') return strike(M, f, pl, p); if (role === 'a') return false; const a = M.whereIs(p.a); if (!a) return false; const e = Math.max(1, from(a, f)), x = f.x - (a.x - f.x) / e * 130, y = f.y - (a.y - f.y) / e * 130; return M.look.map.circleBlocked(clamp(x, 8, M.look.map.PW - 8), clamp(y, 8, M.look.map.PH - 8), 8) ? false : go(M, pl, 'flank', x, y, now); },
    key(M, p, f, now) { const h = M.look.me.id === p.a && M.lastHit[p.who]; if (h && h.t > p.go || f && now - p.go > 0.1 && caught(f)) return 1; const at = p.shots.dash; return at ? (now - at > 0.95 ? -1 : 0) : now - p.go > 2.2 ? (f && f.d < M.arm.R + 20 ? 1 : -1) : 0; },
    done(M, p, f, now) { if (p.key !== 1 || !f) return false; const b = M.whereIs(p.b); return !!b && from(b, f) < 150 && now - p.keyAt > 0.3; }
  },
  {
    id: 'dark', how: '聖誕驚魂夜一開，大家馬上貼上去，聖誕魔人從後面的煙囪出來', own: true, quick: true, first: 'a', need: { a: ['yulenight'] }, reach: { a: 230, b: 280, c: 280 }, span: 5, after: 5,
    plan(M, f, near, now) {
      const m = M.look.me; if (!has(m.c, 'yulenight') || M.upIn('yulenight') > 0.3 || f.t.npc || f.d > 220 || M.hpf < 0.3) return null; const us = near.filter((o) => from(o, f) < 270 && fit(o)); if (!us.length) return null; const n = 1 + lone(M, f, 220); if (n > us.length + 1) return null;
      return { v: 0.5 + 0.07 * n + 0.06 * us.length + (M.look.flues.some((s) => hyp(s.x - f.x, s.y - f.y) < 90) ? 0.12 : 0), a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: f.x, y: f.y };
    },
    shot: (M, p, role, f, now) => (role === 'a' && p.st === 'go' && !p.shots.yulenight && now - p.go < 1.5 ? { kind: 'yulenight', a: f ? f.ang : 0, d: 80, tol: 9 } : null),
    move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role === 'a' && p.shots.yulenight && now - p.shots.yulenight > 0.35 && f.d > 70 && !p.pop && M.flueTo(f.x, f.y, 95, now)) p.pop = now; return strike(M, f, pl, p); },
    key(M, p, f, now) { if (M.look.me.id === p.a) return p.shots.yulenight && now - p.shots.yulenight > 0.2 ? 1 : now - p.go > 1.6 ? -1 : 0; const t = M.look.tracks.get(p.a), k = t && CH.skillOfKind(t.c, 'yulenight'); return k && t.casts[k.cdUid] > p.go - 0.1 ? 1 : 0; },
    done(M, p, f, now) { if (p.key !== 1 || !f) return false; let n = 0; for (const id of [p.a, p.b, p.c]) { const o = id && M.whereIs(id); if (o && from(o, f) < 110) n++; } return n >= 2; }
  },
  {
    id: 'look', how: '魅魔把深淵開在他腳下（隔著牆也可以）、趁他走不快再送飛吻，被魅惑的人會自己走向她，隊友一起打他', own: true, first: 'a', need: { a: ['abyss'] }, reach: { a: 225, b: 280, c: 280 }, span: 4.5, after: 3,
    plan(M, f, near, now) {
      const m = M.look.me; if (!has(m.c, 'abyss') || M.upIn('abyss') > 0.25 || f.t.npc || anchored(f) || f.d > 195 || f.ring) return null; const us = near.filter((o) => from(o, f) < 230 && fit(o)); if (!us.length) return null; if (1 + lone(M, f, 120) > us.length + 1) return null;
      return { v: 0.44 + 0.07 * us.length + (M.upIn('kiss') < 1.5 && f.t.lureFree < now + 1 ? 0.08 : 0) + (f.v < 30 ? 0.05 : 0) - (f.t.c.resist ? 0.12 : 0), a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: m.x, y: m.y };
    },
    shot(M, p, role, f, now) {
      if (role !== 'a' || !f) return null; if (p.st !== 'go') return { kind: 'abyss', prep: true };
      if (!p.shots.abyss) { if (now - p.go > 1.4 || f.d > 205) return null; const o = M.where(f, 0.5, { x: 0, y: 0 }); return Object.assign({ kind: 'abyss' }, spot(M, o.x, o.y, 22)); }
      if (p.key !== 1 || p.shots.kiss || M.upIn('kiss') > 0.1 || !f.los || !M.hittable(f) || f.d > 212 || f.t.lureFree > now) return null; M.leadTo(f, f.d / 340); return { kind: 'kiss', a: M.la, d: M.ld, tol: Math.max(0.05, Math.atan2(9, f.d)) };
    },
    move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (p.key === 1 && (role !== 'a' || f.t.act === ACT.LURE)) return strike(M, f, pl, p); if (role === 'a') { pl.band = [60, 170]; pl.wB = 0.3; pl.sprint = 1; return false; } return false; },
    key(M, p, f, now) { if (f && (f.t.act === ACT.LURE || lx(f.t).charm || M.look.haz.some((h) => h.k === 'pit' && h.o === p.a && now >= h.from && hyp(h.x - f.x, h.y - f.y) < h.r))) return 1; const at = p.shots.abyss; return at ? (now - at > 1.1 ? -1 : 0) : now - p.go > 1.8 ? -1 : 0; },
    done(M, p, f, now) { if (p.key !== 1 || !f || now - p.keyAt < 0.4) return false; const b = M.whereIs(p.b), c = p.c && M.whereIs(p.c); return (!!b && from(b, f) < (M.shooter(b.c) ? 190 : 80)) || (!!c && from(c, f) < (M.shooter(c.c) ? 190 : 80)); }
  },
  // ================================================================== V0.43 魅影
  {
    id: 'solo', how: '隊友控制住魅影的加護目標（只有他自己知道是誰），停手讓他親手收尾', first: 'b', reach: { a: 150, b: 210 }, leave: 55, span: 5.5, after: 1.2,
    plan(M, f, near, now) {
      const m = M.look.me, vf = M.look.hud.vf; if (!m.c.grace || !vf || vf[4] !== f.id || f.t.npc || f.d > 170 || M.hpf < 0.3) return null;
      const b = pick(near.filter((o) => from(o, f) < 230 && fit(o)), (o) => M.ccOf(o, now) + (from(o, f) < 150 ? 0.2 : 0)); if (!b || M.ccOf(b, now) <= 0 || lone(M, f, 130) > near.length) return null;
      return { v: 0.5 + (f.hpe < 80 ? 0.12 : 0) + Math.min(0.12, M.ccOf(b, now) * 0.05) - (anchored(f) ? 0.15 : 0), a: m.id, b: b.id, x: f.x, y: f.y };
    },
    can: (M, p, role) => { if (role !== 'b') return 0; const s = M.ccLeft(); return s > 3 ? 'cd' : s; },
    shot(M, p, role, f, now) {
      if (role !== 'b' || p.st !== 'go' || !f || p.key || Object.keys(p.shots).length || !f.los || !M.hittable(f)) return null; const m = M.look.me; let b = null;
      for (const k of m.c.allSkills) if (k && !k.evolved && about(k).cc >= 0.45 && M.upIn(k.kind) < 0.1 && (!b || about(k).cc > about(b).cc)) b = k;
      if (!b) return null; if (M.ready.indexOf(b) < 0) return { kind: b.kind, prep: true }; const u = M.rate(b, f, now) || M.rateShape(b, about(b), f, now); return u ? { kind: b.kind, a: u.a === undefined ? f.ang : u.a, d: u.d || f.d, tol: u.tol || 0.3 } : null;
    },
    move(M, p, role, f, pl, now) { if (!f || !role) return false; if (role === 'a') return p.key === 1 || f.hpe < 55 ? strike(M, f, pl, p) : p.st === 'go' ? wait(M, f, pl, 60, 120) : false; return false; },
    key(M, p, f, now) { return f && caught(f) ? 1 : now - p.go > 2.4 ? -1 : 0; },
    done: (M, p, f, now) => !!(M.tm.fell[p.who] && M.tm.fell[p.who] > p.go) || (p.key === 1 && now - p.keyAt > 2.2),
    won: (M, p) => M.tm.slain[p.who] === p.a
  }
];
const U = { hyp, clamp, adiff, pick, from, lone, fit, strike, go, wait, spot, caught, hot, has, anchored, lx };
PLAYS.push(...require('./playbook-squad.js')(U)); PLAYS.push(...require('./playbook-combo.js')(U));
const BY = {}; for (const D of PLAYS) { D.code = LINES.PLAY[D.id]; BY[D.id] = D; BY[D.code] = D; }

module.exports = { PLAYS, BY };
