'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的戰術資料（三）：角色組合的十套
 *
 * 欄位和 server/playbook-plays.js、server/playbook-squad.js 一樣（說明在那兩個檔案開頭；這裡由前者載入，接在最後）。多用到的：
 *   combo: true   角色組合：要有分工（mind-role.js）才會用
 *   toss          第一招是「出擊」：a 是歌利亞、b 是被丟的人。落點由 aim(M, p, k, now) 決定（沒寫 = 丟到 p.who 身上），b 不用另外考慮就答應（mind-heft.js）
 *   tie           福爾圖娜先把線連給這個位置的人
 *   join(M, his, f, now)     真人隊友放了 his 那個位置的招：我適不適合接剩下的位置（沒寫 = 不接）
 *   swing(M, p, role, now)   普攻現在可不可以出手：1 = 先不要、2 = 現在就出、0 = 照平常（歌利亞的大劍要提早舉，所以要跟別人的招對好）
 *
 * 誰看得出來可以用：手上有其中一招的人（自己的冷卻看得到，隊友的冷卻是看他放過推算的）。
 */
const CH = require('../shared/characters.js');
const CFG = require('../shared/config.js');
const { ACT, WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');

module.exports = function (U) {
  const { hyp, clamp, adiff, pick, from, lone, fit, strike, go, spot, caught, has, anchored, lx, bet, crew, self, foes, hitBy, reachOf, ok, best, mateBig } = U, about = Book.about, IN = CFG.IN;
  const hefty = (c) => { const w = c && WEAPONS.find((q) => q.id === c.weapons[0]); return !!(w && w.heft); };
  const SWORD = WEAPONS.find((w) => w.heft).range;
  const cdOf = (M, o, kind, now) => (o.me ? M.upIn(kind) : M.mateCd(o, kind, now));
  // 他（me = 我）剛剛放了這一招嗎：自己的看有沒有按過，隊友的看他的動作
  const cast = (M, p, l, kind) => { const id = p[l]; if (id === M.look.me.id) return p.shots[kind] || 0; const t = M.look.tracks.get(id), k = t && CH.skillOfKind(t.c, kind), at = k && t.casts[k.cdUid]; return at > p.go - 0.1 ? at : 0; };
  const act = (M, id) => { if (id === M.look.me.id) return M.look.me.act; const t = M.look.tracks.get(id); return t ? t.act : 0; };
  const champ = (M, id) => { const o = id === M.look.me.id ? M.look.me : M.look.tracks.get(id); return !!o && lx(o).champ; };
  const saw = (M, name, fn) => { for (const L of [M.look.events, M.look.own || []]) for (const e of L) if (e[0] === name && fn(e)) return e; return null; };
  const hpAll = (M, ids) => { let s = 0; for (const id of ids) { const g = M.foes.get(id); if (g && !(M.tm.fell[id] > M.look.now - 20)) s += g.hp / g.t.max; } return s; };
  // 照這一招的打法資料找準心
  const aimed = (M, k, f, now) => { const u = M.rateShape(k, about(k), f, now) || M.rate(k, f, now); return u ? { kind: k.kind, a: u.a === undefined ? f.ang : u.a, d: u.d || f.d, tol: u.tol || 0.3 } : null; };
  // 開始之後 sec 秒內，找一招最痛的放（一套只放一次）
  const burst = (M, p, f, now, t0, sec, cls) => { if (!f || !f.los || p.one || now - t0 > sec || !M.hittable(f)) return null; const k = (cls && best(M, cls)) || best(M, 'dmg'); if (!k) return null; if (p.shots[k.kind]) { p.one = now; return null; } return aimed(M, k, f, now); };

  // ---------------------------------------------------------------- 砲彈、快遞共用：被丟的人走過來、歌利亞按下去、落地了沒有
  const RIDER = { raid: 1, scout: 0.55, tank: 0.6 }, SOFT = { support: 0.3, chief: 0.3, carry: 0.25, control: 0.2 };
  const sortie = (M) => { const m = M.look.me, h = M.look.hud.gl, k = has(m.c, 'sortie') ? CH.skillOfKind(m.c, 'sortie') : null; return !k || !h || !h[3] || h[0] || M.upIn('sortie') > 0.3 || m.act === ACT.HEFT || lx(m).champ ? null : k; };      // 勇士歌利亞的那幾秒拿來揮劍
  const rider = (M, o) => { const m = M.look.me; if (o.hpf < 0.5 || hyp(o.x - m.x, o.y - m.y) > 72 || M.bagOf(o.id) || M.podHp(o.id) > 0 || (o.k && o.k.fl & CFG.FL.DOWN)) return 0; let e = 1e9; for (const g of M.near) e = Math.min(e, hyp(g.x - o.x, g.y - o.y)); return e < 48 ? 0 : o.hpf * 0.3 + 0.4 - hyp(o.x - m.x, o.y - m.y) / 300; };      // 正貼著打的人不要叫走
  const meet = (M, p, role, f, pl, now) => {
    if (role !== 'a' && role !== 'b') return false; const q = M.whereIs(role === 'a' ? p.b : p.a), m = M.look.me; if (!q) return false; const d = hyp(q.x - m.x, q.y - m.y);
    if (role === 'b') { if (d < 28) { pl.id = 'gather'; pl.band = null; pl.free = 0; pl.sprint = 0; return true; } return go(M, pl, 'gather', q.x, q.y, now); }
    if (d > 60) return go(M, pl, 'gather', q.x, q.y, now); pl.id = 'gather'; pl.band = null; pl.free = 0; pl.sprint = 0; return true;
  };
  const throwIt = (M, p) => { const h = M.look.hud.gl, q = M.whereIs(p.b), m = M.look.me; if (!h) return null; if (h[0]) { p.shots.sortie = h[0] === p.b ? p.shots.sortie || M.look.now : 0; return null; }      // 問到別人去了：等他回答完再問一次
    if (p.shots.sortie && M.look.now - p.shots.sortie > 0.5 && M.look.me.act !== ACT.HOIST && act(M, p.b) !== ACT.TOSSED && !p.land && M.upIn('sortie') < 0.1) p.shots.sortie = 0; if (p.shots.sortie || !q) return null; const d = hyp(q.x - m.x, q.y - m.y); return d <= 39 && M.tossSure(q, M.look.now) ? { kind: 'sortie', a: Math.atan2(q.y - m.y, q.x - m.x), d: Math.max(20, d), tol: -0.2 } : null; };
  const landed = (M, p, now) => { if (p.land) return p.land; const e = saw(M, 'gld', (q) => q[1] === p.b); if (e) { p.land = now; p.lx = e[3]; p.ly = e[4]; p.n = e[6]; } return p.land || 0; };
  const walkTo = (M, p, role) => { if (role !== 'b') return 0; if (M.hpf < 0.45) return 'hp'; if (M.load().n) return 'gift'; const a = M.whereIs(p.a), m = M.look.me; if (!a) return 'blind'; const s = (hyp(a.x - m.x, a.y - m.y) - 34) / Math.max(60, M.spd * 1.25); return s > 0.9 ? 'far' : 0; };      // 走過去的時候就可以開始了，不用等他到

  // 要丟的人走遠了（被打跑、自己鑽走）：不要在原地等他
  const gone = (M, p, f, now) => { if (p.land || p.shots.sortie || now - p.go < 0.7 || M.look.hud.gq || act(M, p.b) === ACT.TOSSED || act(M, p.a) === ACT.HOIST) return false; const a = M.whereIs(p.a), b = M.whereIs(p.b); return !a || !b || hyp(a.x - b.x, a.y - b.y) > 75; }, close = (M, p) => { const a = M.whereIs(p.a), b = M.whereIs(p.b); return !!a && !!b && hyp(a.x - b.x, a.y - b.y) < 95; };
  // 講好要丟了：在丟出去以前不要舉劍（舉起來就抓不了人）
  const spare = (M, p, role) => (role === 'a' && !p.land && (p.st !== 'go' || M.look.now - p.go < 2.6) ? 1 : 0);

  // 歌利亞走得慢：直直走到劍下，不要在外面找角度（量過，繞一秒還在同樣遠的地方）
  const walkIn = (M, f, pl, now) => { if (f.d > M.arm.R - 14) return go(M, pl, 'strike', f.x, f.y, now); pl.id = 'strike'; pl.band = [M.arm.R * 0.25, M.arm.R - 14]; pl.wB = 0.75; pl.wG = 1.3; pl.wR *= 0.8; pl.sprint = 1; pl.cover = 0; return false; };

  // 守著指揮台的人：不要叫他離開
  const posted = (M, o) => { if (o.me) return !!M.tm.gard; const S = M.tm.posts || {}; for (const id in S) if (S[id].by === o.id) return true; return false; };

  // 樂團的拍子：我方正在演奏中板的話，現在是第幾秒（沒有 = −1）
  const song = (M) => { const g = M.look.hud.sog; return g && g[0] === 2 ? g[3] : -1; };

  return [
    {
      id: 'cannon', how: '歌利亞把突擊丟進對方後排，落地暈眩的瞬間接技能，其他人同時從正面上', combo: true, quick: true, toss: true, steps: 3, back: 'step', first: 'a', extra: ['c'], loose: ['b'], need: { a: ['sortie'] }, span: 4.8, after: 2, cut: 0.45,
      plan(M, f, near, now) {
        const k = sortie(M); if (!k || M.hpf < 0.3) return null; const b = pick(near, (o) => (RIDER[crew(M, o.id).main] && !crew(M, o.id).man && !hefty(o.c) ? rider(M, o) + RIDER[crew(M, o.id).main] * 0.5 : 0)); if (!b) return null;
        const S = M.tossSpotFor(k, now, 0, (g) => SOFT[M.kindOf(g.t).main] || 0); if (!S || S.v < 0.55 || S.f.t.npc || M.lonely(S.f, now) || lone(M, S.f, 130) > 1) return null; const c = pick(near.filter((o) => o !== b && fit(o) && from(o, S.f) < 230), (o) => 1.5 - from(o, S.f) / 250), soft = SOFT[M.kindOf(S.f.t).main] || 0;
        const hit = S.f.still > 0.5 ? 0.9 : M.pSpot(S.f, k.radius - 6, k.lift + S.d / k.speed + 0.6); if (hit < 0.35) return null;      // 從喊到落地大約一秒半：跑來跑去的人砸不中
        return bet(M, 'cannon', 0.2 + 0.45 * hit + (c ? 0.08 : 0), 0.5 + soft * 0.4 + (S.f.hpe < 90 ? 0.12 : 0), 0.24, { who: S.f.id, a: M.look.me.id, b: b.id, c: c ? c.id : 0, x: S.x, y: S.y });
      },
      can: walkTo,
      pick: (M, p, role, g) => (g.id === p.who ? 0.8 : 0),
      shot(M, p, role, f, now) { if (p.st !== 'go') return null; const t = landed(M, p, now); if (role === 'a') return t ? null : throwIt(M, p); if (!t) return null; return burst(M, p, f, now, t, 1.4, role === 'b' && f && f.still < 0.3 ? 'cc' : 'dmg'); },
      hold: (M, p, role, k, now) => role !== 'a' && !p.land && now - p.go < 3.5 && M.isBig(k), swing: spare, set: close, broke: gone,
      move(M, p, role, f, pl, now) { if (landed(M, p, now)) return f ? strike(M, f, pl, p) : false; if (role === 'c') { if (p.st !== 'go' || !f) return false; pl.id = 'push'; pl.band = M.arm.gun ? [90, 170] : [Math.max(40, f.arm.R + 10), 95]; pl.wB = 0.4; pl.sprint = 1; return false; } if (M.look.me.act === ACT.HOIST) return false; return meet(M, p, role, f, pl, now); },
      key(M, p, f, now) { const t = landed(M, p, now); return t ? (p.n > 0 ? 1 : -1) : now - p.go > 3.8 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.1
    },
    {
      id: 'cell', how: '巫女用結界關住他，歌利亞走進去揮劍；勇士歌利亞好了就一起開', combo: true, quick: true, steps: 2, back: '', first: 'a', extra: ['c'], need: { a: ['kekkai'] }, reach: { a: 225 }, span: 6, after: 1.2, cut: 0.5,
      plan(M, f, near, now) {
        const m = M.look.me; if (!has(m.c, 'kekkai') || f.t.npc || anchored(f) || f.ring || f.cage || M.rings.length || M.hpf < 0.25) return null; const B = near.find((q) => hefty(q.c) && fit(q)); if (!B || M.upIn('kekkai') > 0.4 || f.d > 212 || !f.los) return null;      // 巫女自己喊：結界好了沒有只有她知道
        const hit = f.d < 48 || f.still > 0.6 ? 0.9 : M.pSpot(f, 88, 1.1); if (hit < 0.55) return null; const up = cdOf(M, B, 'champion', now) < 0.4, d = from(B, f); if (d > (up ? 165 : 108)) return null;      // 結界只有四秒：要走得到
        const c = pick(near.filter((q) => q !== B && fit(q)), (q) => (from(q, f) < reachOf(M, q) + 60 ? 1 : 0)), n = lone(M, f, 90); return bet(M, 'cell', 0.12 + 0.55 * hit + (d < 75 ? 0.14 : 0) + (up ? 0.08 : 0), 0.62 + (f.hpe < 130 ? 0.1 : 0) + n * 0.05, 0.2, { a: m.id, b: B.id, c: c ? c.id : 0, x: f.x, y: f.y });
      },
      join: (M, his, f) => his === 'a' && !!M.arm.w.heft && f.d < 165,
      hold: (M, p, role, k) => role === 'b' && k.kind === 'champion' && !p.key,
      shot(M, p, role, f, now) {
        if (!f) return null; if (role === 'a') { if (p.st !== 'go') return { kind: 'kekkai', prep: true }; return !p.shots.kekkai && now - p.go < 1.2 && f.d < 228 ? Object.assign({ kind: 'kekkai' }, M.sealAt(f)) : null; }
        return role === 'b' && p.key === 1 && f.cage && !p.shots.champion && M.look.me.act !== ACT.HEFT && f.d < M.arm.R + 75 && f.hpe > 60 && f.cage.until - now > 0.8 ? { kind: 'champion', a: f.ang, d: f.d, tol: 9 } : null;
      },
      move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role === 'b') return walkIn(M, f, pl, now); return p.key === 1 ? strike(M, f, pl, p) : false; },
      key(M, p, f, now) { if (f && f.cage) return 1; const at = cast(M, p, 'a', 'kekkai'); return at ? (now - at > 1.45 ? -1 : 0) : now - p.go > 1.6 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && (hitBy(M, p.who, p.b, p.go) || now - p.keyAt > 3.4)
    },
    {
      id: 'verdict', how: '福爾圖娜連結歌利亞、指引目標，再用道破讓他混亂，歌利亞砍下去', combo: true, quick: true, tie: 'b', steps: 3, back: '', first: 'a', extra: ['c'], need: { a: ['guide', 'utter'] }, reach: { a: 235 }, span: 5, after: 1.2, cut: 0.6,
      plan(M, f, near, now) {
        const m = M.look.me; if (!has(m.c, 'utter') || f.t.npc) return null; const B = near.find((q) => hefty(q.c) && q.hpf > 0.25); if (!B) return null;
        if (M.upIn('guide') > 0.5 || M.upIn('utter') > 0.5 || f.d > 225 || from(B, f) > SWORD + 58 || !f.los || f.ring) return null; if (B.k && now - B.k.swT < 2.6 && !champ(M, B.id)) return null;      // 劍剛揮完：等他
        const c = pick(near.filter((q) => q !== B && fit(q)), (q) => (from(q, f) < reachOf(M, q) + 60 ? 1 : 0)); return bet(M, 'verdict', 0.42 + (from(B, f) < SWORD - 12 ? 0.12 : 0) + (f.still > 0.4 ? 0.2 : f.chase ? 0.06 : 0), 0.66 + (f.hpe > 130 && f.hpe < 205 ? 0.12 : 0), 0.16, { a: m.id, b: B.id, c: c ? c.id : 0, x: f.x, y: f.y });
      },
      join: (M, his, f) => his === 'a' && !!M.arm.w.heft && f.d < SWORD + 58,
      shot(M, p, role, f, now) {
        if (role !== 'a' || p.st !== 'go' || !f || !f.los || !M.hittable(f)) return null; if (!p.shots.guide) return f.d < 272 && (now - p.go > 0.7 || M.look.ties.some((t) => t.id === p.b)) ? { kind: 'guide', a: f.ang, d: f.d, tol: 0.18 } : null;
        return !p.shots.utter && f.d < 234 && act(M, p.b) === ACT.HEFT ? { kind: 'utter', a: f.ang, d: f.d, tol: 0.18 } : null;      // 他舉起來了才道破：混亂兩秒，劍 0.9 秒後落下
      },
      swing: (M, p, role, now) => (role !== 'b' || p.st !== 'go' ? 0 : cast(M, p, 'a', 'guide') || now - p.go > 1.6 ? (M.T && M.T.id === p.who && M.heftOdds(M.T, now, M.arm.wu + 0.05) > 0.18 ? 2 : 0) : 1),
      move: (M, p, role, f, pl, now) => (p.st === 'go' && f && role === 'b' ? walkIn(M, f, pl, now) : false),
      key(M, p, f, now) { return cast(M, p, 'a', 'utter') ? 1 : now - p.go > 3.4 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && (hitBy(M, p.who, p.b, p.keyAt - 0.1) || now - p.keyAt > 1.4)
    },
    {
      id: 'rouse', how: '勇士歌利亞一結束，福爾圖娜馬上用修正，讓他立刻再開一次', combo: true, quick: true, tie: 'a', steps: 2, back: '', first: 'b', boss: true, horde: true, need: { b: ['amend'] }, loose: ['a', 'b'], span: 9.5, after: 5, cut: 0.4,
      plan(M, f, near, now) {
        const m = M.look.me; if (!has(m.c, 'amend') || M.upIn('amend') > 0.3) return null; const A = near.find((q) => hefty(q.c) && champ(M, q.id)); if (!A || A.hpf < 0.3 || hyp(A.x - m.x, A.y - m.y) > 230 || !M.look.ties.some((t) => t.id === A.id)) return null;      // 福爾圖娜自己喊：修正好了沒有只有她知道，線也要連著
        let n = 0; for (const g of M.foes.values()) if (g.on && hyp(g.x - A.x, g.y - A.y) < 210) n += g.t.npc && !g.t.c.boss ? 0.25 : 1; if (n < 1 || (n < 2 && f.hpe < 120 && !f.t.c.boss)) return null;      // 修正九十秒一次：對方還夠多才值得
        return bet(M, 'rouse', 0.66, 0.5 + Math.min(0.24, 0.12 * (n - 1)), 0.2, { a: A.id, b: m.id, x: A.x, y: A.y });
      },
      join: (M, his) => his === 'b' && has(M.look.me.c, 'champion') && !champ(M, M.look.me.id) && M.upIn('champion') < 0.3,
      shot(M, p, role, f, now) {
        if (p.st !== 'go') return null; const on = champ(M, p.a); if (on) p.saw = now; const off = p.saw && !on && now - p.saw > 0.05;
        if (role === 'b') return off && now - p.saw < 3 && !p.shots.amend && M.look.ties.some((t) => t.id === p.a) ? { kind: 'amend', a: 0, d: 60, tol: 9 } : null;
        return role === 'a' && off && !p.two && M.upIn('champion') < 0.1 && f && f.on && f.d < M.arm.R + 110 && M.look.me.act !== ACT.HEFT ? (p.two = now, { kind: 'champion', a: f.ang, d: f.d, tol: 9, more: true }) : null;
      },
      move(M, p, role, f, pl, now) { if (p.st !== 'go') return false; if (role === 'b') { const a = M.whereIs(p.a), m = M.look.me; if (a && hyp(a.x - m.x, a.y - m.y) > 165) return go(M, pl, 'escort', a.x, a.y, now); return false; } if (role === 'a' && f && p.saw && !champ(M, p.a)) { pl.id = 'press'; pl.band = [M.arm.R * 0.3, M.arm.R - 10]; pl.wB = 0.5; pl.sprint = 1; } return false; },
      key(M, p, f, now) { if (champ(M, p.a)) p.saw = now; if (cast(M, p, 'b', 'amend') || saw(M, 'amd', (e) => e[1] === p.b)) return 1; return p.saw && now - p.saw > 2.2 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 0.15 && champ(M, p.a)
    },
    {
      id: 'domino', how: '巫妖用融合之線串住一群人，全隊打其中最好打的一個；大劍、第七發魔彈留到這時候', combo: true, quick: true, steps: 2, back: '', extra: ['c'], loose: ['b', 'c'], span: 4.2, after: 1.2,
      plan(M, f, near, now) {
        // 線一串上就喊：先問再放的話，等大家答完他們早就散開了（量過，三次有一次串不到）。放線的時機照巫妖自己的判斷（mind-role.js 的 TEAM_USE）
        const m = M.look.me, by = [self(M)].concat(M.tm.crewL.filter((o) => o.man && o.alive)).find((o) => { const c = o.me ? m.c : CH.get(o.c && o.c.id), k = has(c, 'tether') && CH.skillOfKind(c, 'tether'), t = !o.me && M.look.tracks.get(o.id), at = !k ? undefined : o.me ? M.castAt[k.uid] : t && t.casts[k.cdUid]; return at !== undefined && now - at < 1.6; }); if (!by) return null; const G = foes(M).filter((g) => g.t.fl & CFG.FL.LINK), n = G.length; if (n < 2) return null;
        const us = near.filter((o) => fit(o)), S = pick(G, (g) => 1 + us.reduce((s, o) => s + (from(o, g) < reachOf(M, o) + 25 ? 0.5 : 0), 0) + Math.min(0.5, g.still) + (80 - g.t.c.stats.speed) / 160 + (g.arm.shield ? -0.5 : 0) + Math.min(0.3, g.hpe / 500)); if (!S) return null;      // 他要撐得久一點：他倒了，線就少一個人
        const on = us.filter((o) => from(o, S) < reachOf(M, o) + 60).sort((p, q) => from(p, S) - from(q, S)); if (!on.length) return null; const big = on.some((o) => hefty(o.c) || mateBig(M, o, now));
        return bet(M, 'domino', 0.55 + 0.06 * on.length, 0.38 + 0.12 * (n - 1) + (big ? 0.1 : 0), 0.12, { who: S.id, a: m.id, b: on[0].id, c: on[1] ? on[1].id : 0, x: S.x, y: S.y });      // a 是喊的人：巫妖自己，或看到真人巫妖串住了他們的隊友
      },
      pick: (M, p, role, g) => (g.id === p.who ? 0.8 * M.handy(g) + 0.15 : 0),
      shot(M, p, role, f, now) {
        return p.key === 1 ? burst(M, p, f, now, p.keyAt, 1.8) : null;      // 最痛的一招打在同一個人身上
      },
      move: (M, p, role, f, pl) => (p.st === 'go' && f && role ? strike(M, f, pl, p) : false),
      key(M, p, f, now) { const L = []; for (const g of M.foes.values()) if (g.on && (g.t.fl & CFG.FL.LINK)) L.push(g.id); if (L.length >= 2) { if (!p.ids) { p.ids = L; p.hp1 = hpAll(M, L); } return 1; } return now - p.go > 0.4 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && (now - p.keyAt > 2.2 || ((!p.b || hitBy(M, p.who, p.b, p.keyAt)) && now - p.keyAt > 1)),
      won(M, p) { return !!p.ids && (p.ids.some((id) => M.tm.fell[id] > p.go) || p.hp1 - hpAll(M, p.ids) >= 0.55); }
    },
    {
      id: 'courier', how: '歌利亞把聖誕魔人丟到對方後面，他放下煙囪就躲開，之後從那裡鑽出來偷襲', combo: true, quick: true, toss: true, steps: 3, back: '', first: 'a', extra: ['c'], loose: ['b'], need: { a: ['sortie'], b: ['chimney'] }, span: 5.5, after: 9, cut: 0.4,
      plan(M, f, near, now) {
        const k = sortie(M); if (!k || f.t.npc || M.hpf < 0.3) return null; const b = pick(near, (o) => (has(o.c, 'chimney') && !crew(M, o.id).man && M.mateCd(o, 'chimney', now) < 0.6 ? rider(M, o) + 0.3 : 0)); if (!b) return null; if (M.look.haz.some((h) => h.k === 'stack' && h.o === b.id && hyp(h.x - f.x, h.y - f.y) < 120)) return null; const S = this.aim(M, { who: f.id }, k, now); if (!S) return null;
        const c = pick(near.filter((o) => o !== b && fit(o)), (o) => (from(o, f) < 230 ? 1 : 0)), n = lone(M, f, 130); return bet(M, 'courier', 0.5 + (c ? 0.08 : 0) - n * 0.1, 0.5, 0.16, { a: M.look.me.id, b: b.id, c: c ? c.id : 0, x: S.x, y: S.y });
      },
      // 他背後、砸得到他的地方：暈的那一下剛好讓聖誕魔人放好煙囪離開
      aim(M, p, k, now) { const f = M.foes.get(p.who), m = M.look.me; if (!f || !f.on) return null; const a = Math.atan2(f.y - m.y, f.x - m.x); let b = null, bv = 0; for (const s of [0, 0.5, -0.5, 1, -1]) for (const r of [46, 34]) { const x = f.x + Math.cos(a + s) * r, y = f.y + Math.sin(a + s) * r, d = hyp(x - m.x, y - m.y); if (d > k.throwRange || d < 62 || !ok(M, x, y) || !M.tossClear(m.x, m.y, x, y)) continue; let v = 1 - Math.abs(s) * 0.2 + r / 200; for (const g of M.foes.values()) if (g !== f && g.on && hyp(g.x - x, g.y - y) < 90) v -= 0.4; if (v > bv) { bv = v; b = { f, x, y, d, v }; } } return b; },
      can: (M, p, role) => (role === 'b' && M.look.hud.vc > 12 ? 'cd' : walkTo(M, p, role)), swing: spare, set: close, broke: gone,
      shot(M, p, role, f, now) { if (p.st !== 'go') return null; const t = landed(M, p, now); if (role === 'a') return t ? null : throwIt(M, p); return role === 'b' && t && !p.shots.chimney && now - t < 1.5 ? { kind: 'chimney', a: M.aim, d: 60, tol: 9 } : null; },
      move(M, p, role, f, pl, now) {
        const t = landed(M, p, now), m = M.look.me; if (!t) return role === 'c' || m.act === ACT.HOIST ? false : meet(M, p, role, f, pl, now); if (role !== 'b') return f && now - t < 1.2 ? strike(M, f, pl, p) : false; if (!p.shots.chimney) return false;
        const e = hyp(p.lx - m.x, p.ly - m.y); if (p.pop) return f ? strike(M, f, pl, { keyAt: p.pop }) : false;
        if (now - t > 2 && e > 95 && M.look.hud.vc === 0) { for (const g of M.near) if (g.seen && g.d > 80 && hyp(g.x - p.lx, g.y - p.ly) < 85 && M.flueTo(p.lx, p.ly, 40, now)) { p.pop = now; return false; } }
        if (!f || f.d > 190) return false; pl.id = 'kite'; pl.band = [150, 260]; pl.wB = 0.45; pl.wG *= 0.4; pl.sprint = 1; return false;      // 放好就先躲開
      },
      key(M, p, f, now) { return landed(M, p, now) ? 1 : now - p.go > 3.8 ? -1 : 0; },
      done(M, p, f, now) { if (!p.land) return false; if (!p.set) p.set = M.look.haz.some((h) => h.k === 'stack' && h.o === p.b && hyp(h.x - p.lx, h.y - p.ly) < 45) || !!p.shots.chimney; return p.set && now - p.land > 0.6; },
      won(M, p, f, now) { const b = M.whereIs(p.b), g = M.foes.get(p.who); return M.tm.fell[p.who] > p.go || !!p.pop || (!!b && !!g && p.hp0 - g.hp / g.t.max >= 0.4); }
    },
    {
      id: 'herd', how: '皮行者繞到他背後撕皮，讓他往隊友的陷阱、結界或歌利亞的劍下逃', combo: true, quick: true, steps: 2, back: '', first: 'a', quiet: ['a'], loose: ['b'], need: { a: ['shed'] }, reach: { a: 150 }, span: 3.6, after: 1.6, cut: 0.45,
      // 他會逃到哪裡：陷阱、大劍、好了的結界。回傳 { x, y, id 是誰（0 = 陷阱） }
      goal(M, f, near, now) {
        let b = null, bv = 0; for (const t of M.look.myTraps) { const d = hyp(t.x - f.x, t.y - f.y); if (t.on && d > 34 && d < 125 && 1 - d / 400 > bv) { bv = 1 - d / 400; b = { x: t.x, y: t.y, id: 0 }; } }
        for (const o of near) { const d = from(o, f), w = hefty(o.c) ? (o.k && now - o.k.swT < 2.4 && !champ(M, o.id) ? 0 : 1.1) : has(o.c, 'kekkai') && M.mateCd(o, 'kekkai', now) < 0.5 ? 0.7 : 0; if (w && d > 45 && d < 185 && w - d / 500 > bv) { bv = w - d / 500; b = { x: o.x, y: o.y, id: o.id }; } } return b;
      },
      line: (M, p, f) => Math.abs(adiff(Math.atan2(f.y - M.look.me.y, f.x - M.look.me.x), Math.atan2(p.y - f.y, p.x - f.x))),
      plan(M, f, near, now) {
        const m = M.look.me; if (!has(m.c, 'shed') || !M.ready.some((k) => k.kind === 'shed') || f.t.npc || anchored(f) || f.d > 135 || !f.los || M.hpf < 0.25) return null; const R = this.goal(M, f, near, now); if (!R) return null;
        const w = this.line(M, R, f), hid = M.look.hud.wr && M.look.hud.wr[0] === 2; if (w > (hid ? 2.7 : 1.5) || (w > 0.6 && !hid && !M.quiet(0.8))) return null; const b = R.id || near[0].id;      // 還穿著皮：慢慢繞過去也不會被發現
        return bet(M, 'herd', 0.52 - w * (hid ? 0.05 : 0.12) + (R.id ? 0 : 0.08) - lone(M, f, 90) * 0.04, 0.55, 0.18, { a: m.id, b, x: R.x, y: R.y, tx: R.id ? 0 : 1 });
      },
      join: (M, his, f) => his === 'a' && !!M.arm.w.heft && f.d < 185,
      at(p, f) { const e = Math.max(1, hyp(p.x - f.x, p.y - f.y)); return { x: f.x - (p.x - f.x) / e * 46, y: f.y - (p.y - f.y) / e * 46 }; },
      set(M, p, f) { if (!f) return false; if (!p.tx) { const o = M.whereIs(p.b); if (o) { p.x = o.x; p.y = o.y; } } return f.d < 82 && this.line(M, p, f) < 0.62; },
      shot(M, p, role, f, now) { if (!f) return null; if (role === 'a') return p.st === 'go' && !p.shots.shed && f.d < 86 ? { kind: 'shed', a: f.ang, d: f.d, tol: 9 } : null; return role === 'b' && p.key === 1 && !p.tx && has(M.look.me.c, 'kekkai') && !p.shots.kekkai && f.d < 175 ? Object.assign({ kind: 'kekkai' }, M.sealAt(f)) : null; },
      swing(M, p, role, now) { if (role !== 'b' || !M.arm.w.heft || p.tx) return 0; const f = M.foes.get(p.who); if (!f) return 0; if (!p.key) return p.st === 'go' && now - p.go < 0.8 ? 1 : 0; return f.d - 70 * M.arm.wu < M.arm.R - 6 ? 2 : 0; },
      move(M, p, role, f, pl, now) { if (!f) return false; if (role === 'a' && !p.shots.shed) { const q = this.at(p, f), m = M.look.me; if (this.line(M, p, f) < 0.45 && f.d < 74) { pl.id = 'lurk'; pl.band = [22, 62]; pl.wB = 0.4; pl.sprint = 1; return false; } return ok(M, q.x, q.y) && hyp(q.x - m.x, q.y - m.y) > 12 ? go(M, pl, 'flank', q.x, q.y, now) : false; } return p.key === 1 ? strike(M, f, pl, p) : false; },
      key(M, p, f, now) { if (f && lx(f.t).flee) return 1; const at = cast(M, p, 'a', 'shed'); return at ? (now - at > 0.8 ? -1 : 0) : now - p.go > 1.6 ? -1 : 0; },
      done(M, p, f, now) { if (p.key !== 1) return false; if (f && (f.t.act === ACT.GULP || f.cage)) return true; const b = p.tx ? p : M.whereIs(p.b); return hitBy(M, p.who, p.b, p.keyAt) || (!!f && !!b && now - p.keyAt > 0.8 && from(b, f) < 80); }
    },
    {
      id: 'bath', how: '巫妖用扭曲之火把人吸在一起，吸血鬼站進去放永恆血夜', combo: true, quick: true, horde: true, steps: 2, back: '', first: 'a', need: { a: ['vortex'], b: ['bloodnight'] }, reach: { a: 235, b: 165 }, span: 5, after: 2.4,
      plan(M, f, near, now) {
        // 兩個人都可以喊：吸血鬼知道血宴夠不夠八十層，巫妖知道漩渦好了沒有；另一半用看得到的猜，不對的話他會說「招還沒好」
        const m = M.look.me, vamp = has(m.c, 'bloodnight'), lich = has(m.c, 'vortex'); if (!vamp && !lich || f.t.c.boss || anchored(f) || M.upIn(vamp ? 'bloodnight' : 'vortex') > 0.4 || (vamp && !(M.look.hud.bl >= 80))) return null;
        const o = near.find((q) => has(q.c, vamp ? 'vortex' : 'bloodnight') && q.hpf > 0.2 && M.mateCd(q, vamp ? 'vortex' : 'bloodnight', now) < 0.6 && (vamp || (q.k && q.k.bits & 4))); if (!o) return null; const A = vamp ? o : self(M), B = vamp ? self(M) : o; if (from(A, f) > 215 || from(B, f) > 130) return null; const n = M.crowd(f, 78); if (n < 2 && (f.t.npc || f.hpe < 60)) return null;
        return bet(M, 'bath', 0.48 + 0.08 * Math.min(3, n - 1) + (from(B, f) < 80 ? 0.08 : 0), 0.46 + 0.1 * Math.min(3, n - 1), 0.2, { a: A.id, b: B.id, x: f.x, y: f.y });
      },
      join: (M, his, f) => his === 'a' && f.d < 150,
      can: (M, p, role) => (role === 'b' && !(M.look.hud.bl >= 80) ? 'cd' : 0),
      shot(M, p, role, f, now) {
        if (!f) return null; if (role === 'a') { if (p.st !== 'go') return { kind: 'vortex', prep: true }; if (p.shots.vortex || f.d > 262) return null; let x = f.x, y = f.y, n = 1; for (const g of M.near) if (g !== f && hyp(g.x - f.x, g.y - f.y) < 78) { x += g.x; y += g.y; n++; } M.leadTo(f, 0.3); if (n > 1) return Object.assign(spot(M, x / n, y / n, 24), { kind: 'vortex' }); const q = spot(M, M.look.me.x + Math.cos(M.la) * Math.min(200, M.ld), M.look.me.y + Math.sin(M.la) * Math.min(200, M.ld), 24); q.kind = 'vortex'; return q; }
        return role === 'b' && p.key === 1 && !p.shots.bloodnight && f.d < 58 ? { kind: 'bloodnight', a: f.ang, d: f.d, tol: 9 } : null;
      },
      move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role !== 'b') return p.key === 1 ? strike(M, f, pl, p) : false; const z = this.pool(M, p, f), m = M.look.me; if (z && hyp(z.x - m.x, z.y - m.y) > 16) return go(M, pl, 'strike', z.x, z.y, now); pl.id = 'strike'; pl.band = [4, 40]; pl.wB = 0.6; pl.wG *= 1.3; pl.sprint = 1; return false; },
      pool: (M, p, f) => M.look.haz.find((h) => h.k === 'zone' && h.kind === 2 && !M.hostileTo(h.o) && (!f || hyp(h.x - f.x, h.y - f.y) < h.r + 6)) || null,
      key(M, p, f, now) { if (f && this.pool(M, p, f)) { if (!p.ids) { p.ids = M.near.filter((g) => hyp(g.x - f.x, g.y - f.y) < 90).map((g) => g.id); p.hp1 = hpAll(M, p.ids); } return 1; } const at = cast(M, p, 'a', 'vortex'); return at ? (now - at > 1.1 ? -1 : 0) : now - p.go > 2 ? -1 : 0; },
      done: (M, p) => p.key === 1 && !!(p.shots.bloodnight || cast(M, p, 'b', 'bloodnight') || act(M, p.b) === ACT.CHAR_CAST),
      won(M, p) { return !!p.ids && (p.ids.some((id) => M.tm.fell[id] > p.go) || p.hp1 - hpAll(M, p.ids) >= 0.5); }
    },
    {
      // V0.48.2 起拍子上的好處是暴擊率 +50%，技能、歌利亞的大劍本來就不會暴擊，所以只有普攻要對；不事先講定哪一拍，誰有機會誰就打
      id: 'tempo', how: '我方演奏中板的時候，大家一起打同一個人，普攻都落在拍子上（技能、歌利亞的大劍不會暴擊，不用等）', combo: true, quick: true, steps: 1, back: '', boss: true, extra: ['c'], loose: ['b', 'c'], span: 4.2, after: 1, cut: 0.4,
      // 這個人的普攻對拍子有沒有用：會暴擊、又不是本來就一定暴擊
      sharp: (M, o) => { const w = o.me ? M.arm.w : o.k && WEAPONS[o.k.w]; return !!w && w.crit !== 0 && !w.heft && !o.c.luck; },
      plan(M, f, near, now) {
        const t = song(M); if (t < 0 || f.t.npc && !f.t.c.boss || !f.los || M.isLead() || M.look.hud.sog[1] < 3) return null;
        const us = [self(M)].concat(near).filter((o) => fit(o) && !(o.c.aux && o.c.aux.kind === 'podium') && (!posted(M, o) || from(o, f) < 50) && from(o, f) < reachOf(M, o) + 60 && this.sharp(M, o)); if (us.length < 2 || !us[0].me) return null; const c = us[2] || near.find((o) => !us.includes(o) && fit(o) && !posted(M, o) && !(o.c.aux && o.c.aux.kind === 'podium') && from(o, f) < reachOf(M, o) + 40);
        return bet(M, 'tempo', 0.46 + (f.still > 0.3 ? 0.12 : 0) + (c ? 0.1 : 0), 0.4 + (f.hpe < 130 ? 0.1 : 0), 0.1, { a: us[0].id, b: us[1].id, c: c ? c.id : 0, x: f.x, y: f.y });
      },
      pick: (M, p, role, g) => (g.id === p.who ? 0.7 * M.handy(g) + 0.1 : 0),
      // 等拍子的時間照平常的就好（mind-band.js 的 offBeat，最多 0.35 秒）：量過，等更久的話少打的比多暴擊的多
      move: (M, p, role, f, pl) => { if (!f || !role) return false; if (p.st === 'go') { pl.id = 'strike'; pl.wG *= 1.2; pl.sprint = 1; pl.band = M.arm.gun ? [60, M.arm.R - 14] : [M.arm.R * 0.3, M.arm.R - 10]; pl.wB = 0.5; } return false; },
      key(M, p, f, now) { const h = p.beats || (p.beats = {}); for (const L of [M.look.events, M.look.own || []]) for (const e of L) if (e[0] === 'obt' && e[2] === p.who) h[e[1]] = now; return Object.keys(h).length >= 2 || now - p.go > 3.6 ? 1 : 0; },
      done: (M, p) => p.key === 1 && Object.keys(p.beats || {}).length >= 2
    },
    {
      // 指揮自己喊（mind-band.js 的 bandEncore），不從一般的流程出來
      id: 'encore', how: '樂團指揮喊「放手打，我拉你們」，全隊不顧生命換掉對方，再用從頭再奏把人拉回來', combo: true, quick: true, crowd: true, steps: 1, back: '', first: 'a', extra: ['b', 'c'], loose: ['a', 'b', 'c'], need: { a: ['dacapo'] }, span: 7.6, after: 0.6,
      plan(M, f, near, now) { const e = M.isLead() ? M.encoreFor(now) : null; return e ? bet(M, 'encore', 0.6 + Math.min(0.1, 0.05 * (e.n - 1)), 0.42 + (e.adv < 0.5 ? 0.1 : 0), 0.14, { a: M.look.id, b: e.b, c: e.c, x: e.x, y: e.y }) : null; },
      pick: (M, p, role, g) => (role === 'a' ? 0 : (1 - g.hpe / 160) * 0.35),
      shot(M, p, role, f, now) {
        if (role !== 'a' || p.st !== 'go' || p.shots.dacapo) return null; const v = M.viewV, t = now - p.go; if (!v || v.rIn > 0) return null; const n = Math.max(1, v.mates);
        if (!(t > 5.7 ? v.regain > 0.45 || v.dead > 0 : v.dead >= Math.max(1, n * 0.5) && t > 0.8 || v.hurt > 0.62 && t > 1.5 || v.ttb < 2.3 && v.regain > 0.3)) return null;      // 回到八秒前：最晚在喊完六秒的時候舉棒，大家才回得到開打以前
        if (M.press(IN.ULT)) { p.shots.dacapo = now; M.say('capo', { x: M.look.me.x, y: M.look.me.y }, now, 5); M.stats.capo = (M.stats.capo || 0) + 1; } return null;
      },
      move(M, p, role, f, pl, now) { if (p.st !== 'go' || role === 'a' || p.back || !f || f.d > 260) return false; if (saw(M, 'odc', (e) => e[1] === p.a && e[2] === 2)) { p.back = now; return false; } M.tm.bold = now + 0.5; pl.id = 'strike'; pl.wG *= 1.45; pl.wR *= 0.45; pl.sprint = 1; pl.cover = 0; pl.free = 0; pl.band = M.arm.gun ? [40, Math.min(150, M.arm.R - 14)] : [M.arm.R * 0.35, M.arm.R - 5]; return false; },
      key: (M, p, f, now) => (now - p.go > 0.4 ? 1 : 0),
      done(M, p, f, now) { if (!p.ct && (p.shots.dacapo || saw(M, 'odc', (e) => e[1] === p.a && e[2] === 2))) p.ct = now; return !!p.ct && now - p.ct > 1.6; },
      won(M, p) { for (const id in M.tm.fell) if (M.tm.fell[id] > p.go && !M.ally(+id)) return true; return false; }
    }
  ];
};
