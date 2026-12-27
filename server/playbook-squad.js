'use strict';
/*
 * PIXEL ARENA V0.49 - 夢魘的戰術資料（二）：看定位就能用的八套、依模式的三套
 *
 * 欄位和 server/playbook-plays.js 一樣（說明在那個檔案開頭；這裡由它載入，接在十八套後面）。這幾套多用到的：
 *   squad: true   要有分工（mind-role.js）才會用
 *   steps         有幾步。好處差不多的時候選步驟少的
 *   mode          只在這個模式用（shared/modes.js 的模式 id）
 *   loose         這幾個位置不用去打 p.who（例如在正面拖住別人），回答的時候不檢查離他多遠
 *   pick(M, p, role, g, now)   挑目標要加幾分（沒寫 = 大家都打 p.who）
 *   hold(M, p, role, k, now)   這一招現在先不要放
 *   crowd         打的是一群，不是某一個人：p.who 是 0，move 拿到的是自己現在的對手
 *   starts(k)     我正要自己放這一招的時候，先看看能不能用這一套（我站 a）
 *   extra         這幾個位置有人說做不到的話，少他一個照做（其他位置有人做不到就取消）
 *   off: true     關掉（量過會變差的）：電腦不用、隊長的輪盤也不出現
 *   back          第一步沒中的退路：'step' = 大家先退一步，'' = 照平常打就好
 * plan 回傳的多一欄 who（要打誰；沒寫 = 我現在的對手）、odds = [成功的機會, 好處, 失敗會賠多少]。v 都用 bet() 算：這場成功或失敗過，機會跟著調。
 */
const CH = require('../shared/characters.js');
const { ACT } = require('../shared/weapons.js');
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');

module.exports = function (U) {
  const { hyp, clamp, adiff, pick, from, lone, fit, strike, go, wait, spot, caught, hot } = U, about = Book.about, ang = (o, f) => Math.atan2(o.y - f.y, o.x - f.x);
  // 帳：0.25 是「照平常打」，加上成功的好處、扣掉失敗賠的
  const bet = (M, id, p, gain, loss, r) => { const h = M.tm.rec && M.tm.rec[id]; if (h) p = (p * 4 + h.w) / (4 + h.w + h.l); p = clamp(p, 0.05, 0.95); r.v = 0.25 + p * gain - (1 - p) * loss; r.odds = [Math.round(p * 100), Math.round(gain * 100), Math.round(loss * 100)]; return r; };
  const crew = (M, id) => M.crewOf(id) || { main: '', is: {} };
  const self = (M) => { const m = M.look.me; return { id: m.id, me: true, x: m.x, y: m.y, hpf: M.hpf, c: m.c, seen: true }; };
  const foes = (M) => M.near.filter((g) => g.on && g.seen && !g.t.npc);
  const hitBy = (M, vic, id, since) => { if (id === M.look.me.id) { const h = M.lastHit[vic]; return !!h && h.t > since; } const q = M.tm.hot[vic]; return !!(q && q.of && q.of[id] > since); };
  const reachOf = (M, o) => (M.shooter(o.c) ? 200 : 70);
  const ok = (M, x, y) => { const map = M.look.map; return x > 14 && y > 14 && x < map.PW - 14 && y < map.PH - 14 && !map.circleBlocked(x, y, 9); };
  // 繞到他的側面：以我們站的方向為準，左右各一個
  const side = (M, p, role, f, r) => { const m = M.look.me, a = p.ux === undefined ? (p.ux = Math.atan2(p.y - f.y, p.x - f.x)) : p.ux, s = role === 'c' ? -1 : 1; for (const w of [1.7, 1.3, 2.1, 0.9]) { const x = f.x + Math.cos(a + s * w) * r, y = f.y + Math.sin(a + s * w) * r; if (ok(M, x, y)) return { x, y, d: hyp(x - m.x, y - m.y) }; } return null; };
  const secs = (M, d) => Math.max(0, d) / Math.max(60, M.spd * 1.25);
  // 他剛剛交了保命的招（或正打不到）
  const SAVE = new Set(['blink', 'orbit', 'unbind', 'vow', 'covenant', 'beastrun', 'transfuse', 'kagura', 'laststand', 'proclaim', 'flue', 'mimic', 'shed', 'champion']);
  const saved = (M, f, now) => { if ((f.t.fl & CFG.FL.INVULN) || f.t.act === ACT.BAT || f.t.act === ACT.AIR) return true; for (const k of f.t.c.allSkills || []) if (k && !k.evolved && (SAVE.has(k.kind) || (k.kind === 'dash' && f.away))) { const at = f.t.casts[k.cdUid]; if (at !== undefined && now - at < 1.1 && now - at > -0.1) return true; } return false; };
  const saveUp = (M, f, now) => { if (f.t.c.flight) return true; for (const k of f.t.c.allSkills || []) if (k && !k.evolved && SAVE.has(k.kind) && M.foeCd(f, k, now) < 0.5) return true; return false; };

  // 梭哈：每個人自己挑這一類最好的一招
  const AMP = new Set(['guide', 'utter', 'dread', 'pride', 'envy', 'tether', 'vortex', 'yulenight', 'whisper']);
  const best = (M, cls) => { let b = null, bs = 0; for (const k of M.ready) { const s = about(k); if (s.shape === 'set') continue; const v = cls === 'cc' ? (s.cc >= 0.45 ? s.cc * 100 : 0) : cls === 'amp' ? (AMP.has(k.kind) ? 50 + k.cooldown : 0) : s.dmg > 25 ? s.dmg + (k.ult ? 60 : 0) : 0; if (v > bs) { bs = v; b = k; } } return b; };
  const heavy = (M) => M.ready.some((k) => M.isBig(k) && (k.cooldown >= 14 || k.ult));
  const mateBig = (M, o, now) => { for (const k of (o.c && o.c.allSkills) || []) if (k && !k.evolved && M.isBig(k) && k.cooldown >= 14 && M.mateCd(o, k.kind, now) < 0.6) return true; return false; };
  const CLS = { a: 'cc', b: 'amp', c: 'dmg' }, WHEN = { a: 0, b: 0.35, c: 0.75 };

  // 封路：他身後（離我們遠的那一邊）只剩一個方向走得出去，出口在哪裡
  const exitOf = (M, f, us) => {
    const map = M.look.map, back = Math.atan2(f.y - us.y, f.x - us.x), open = []; for (let i = 0; i < 12; i++) { const a = back - 1.75 + i * 3.5 / 11, x = f.x + Math.cos(a) * 84, y = f.y + Math.sin(a) * 84; if (ok(M, x, y) && !map.raycast(f.x, f.y, x, y)) open.push(i); }
    if (!open.length || open.length > 6 || open[open.length - 1] - open[0] !== open.length - 1) return null; const a = back - 1.75 + (open[0] + open[open.length - 1]) / 2 * 3.5 / 11; return { x: f.x + Math.cos(a) * 58, y: f.y + Math.sin(a) * 58 };
  };
  // 會留在地上、擋得住一條路的招
  const WALL = { kekkai: 1, abyss: 0.95, gravearms: 0.85, vortex: 0.8, hurl: 0.75, downpour: 0.7, firewave: 0.6, homura: 0.5 }, wallSkill = (M) => { let b = null, bs = 0; for (const k of M.ready) if (WALL[k.kind] > bs) { bs = WALL[k.kind]; b = k; } return b; }, wallFar = (k) => (k.kind === 'hurl' ? 240 : about(k).max);

  Object.assign(U, { bet, crew, self, foes, hitBy, reachOf, ok, best, mateBig });      // 角色組合（playbook-combo.js）也用得到
  return [
    {
      id: 'dig', how: '坦克在正面拖住，突擊從兩側同時打對方沒人保護的輔助或主攻手，控場擋住來救的人', squad: true, quick: true, extra: ['a', 'c'], steps: 3, back: 'step', loose: ['a'], first: 'b', span: 4.5, after: 2.2, cut: 0.45,
      plan(M, f, near, now) {
        const T = M.tm, J = T.job, L = foes(M); if (!J || L.length < 2) return null; let S = null, bs = 0;
        for (const g of L) {
          const k = M.kindOf(g.t), w = (k.main === 'support' || k.main === 'chief' ? 1 : k.main === 'carry' ? 0.85 : k.main === 'control' ? 0.6 : 0) + (k.is.vip ? 0.2 : 0); if (!w || g.d > 290) continue; let e = 1e9; for (const h of L) if (h !== g) e = Math.min(e, hyp(h.x - g.x, h.y - g.y));
          if (e < 72) continue; const s = w + Math.min(0.4, (e - 72) / 250) - g.hpe / 420; if (s > bs) { bs = s; S = g; }
        }
        if (!S || M.lonely(S, now)) return null; const us = [self(M)].concat(M.partners(M.knownMates(now), S, now)).filter(fit), busy = (o) => L.some((g) => g !== S && hyp(g.x - o.x, g.y - o.y) < 125);      // 沒有人保護、又一個人站在那裡不動的：可能是誘餌
        // 誰在正面拖住：坦克（真人的也算，但是不派給他），或現在頂在前面的人
        const all = [self(M)].concat(M.knownMates(now)), rank = (o) => (o.id === J.front || crew(M, o.id).main === 'tank' ? 0 : crew(M, o.id).main === 'support' || crew(M, o.id).main === 'chief' ? 9 : 1), held = all.filter((o) => busy(o) && rank(o) < 2 && from(o, S) > 75).sort((p, q) => rank(p) - rank(q)).slice(0, 1); if (!held.length) return null; const a = crew(M, held[0].id).man || !(held[0].me || M.talks(held[0].id)) ? null : held[0];
        const free = us.filter((o) => o.id !== held[0].id && from(o, S) < 215 && !L.some((g) => g !== S && from(o, g) < 60) && !M.look.map.raycast(o.x, o.y, S.x, S.y)); if (!free.length || L.length > all.filter((o) => from(o, S) < 330).length) return null;      // 要直直走得到；他們人比較多的時候分兩邊打只會被各個擊破
        const w = (o) => { const r = crew(M, o.id).main; return (r === 'raid' || r === 'scout' ? 1 : r === 'carry' ? 0.6 : r === 'control' ? 0.45 : 0.1) - from(o, S) / 400 + 0.6 + clamp((o.c.stats.speed - S.t.c.stats.speed) / 120, -0.25, 0.25) + (S.still > 0.4 ? 0.2 : S.v < 30 ? 0.08 : 0); }; const b = pick(free, w); if (!b || w(b) < 0.85) return null; const c = pick(free.filter((o) => o !== b && crew(M, o.id).main !== 'support' && crew(M, o.id).main !== 'chief'), w);
        const r = crew(M, b.id).main; return bet(M, 'dig', 0.42 - rank(held[0]) * 0.06 + (r === 'raid' || r === 'scout' ? 0.1 : 0) + (c ? 0.12 : 0) + (S.hpe < 80 ? 0.08 : 0) - (saveUp(M, S, now) ? 0.08 : 0), 0.62 + (M.losing() ? 0.12 : 0), 0.28, { who: S.id, a: a ? a.id : 0, b: b.id, c: c ? c.id : 0, x: b.x, y: b.y });
      },
      can(M, p, role, f) { return role === 'a' || !f ? 0 : f.d > 250 ? 'far' : 0; },
      pick(M, p, role, g, now) { if (role === 'a') return g.id === p.who ? -0.2 : 0.1; if (!role) return 0; if (g.id === p.who) return p.st === 'go' ? 0.9 : 0.4; const S = M.foes.get(p.who); return role === 'c' && p.st === 'go' && crew(M, M.look.me.id).main === 'control' && S && hyp(g.x - S.x, g.y - S.y) < 130 ? 0.6 : 0; },
      move(M, p, role, f, pl, now) {
        // 邊跑邊繞到他的兩側，不先站好位置等倒數：量過，等的那三秒少打的比繞到的好處多
        if (!f || !role || role === 'a' || p.st !== 'go') return false; if (f.d > 95) { const q = side(M, p, role, f, 62); if (q && q.d > 30) return go(M, pl, 'flank', q.x, q.y, now); } return strike(M, f, pl, p);
      },
      key(M, p, f, now) { if (hitBy(M, p.who, p.b, p.go - 0.1) || (p.c && hitBy(M, p.who, p.c, p.go - 0.1))) return 1; return now - p.go > 2.6 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.4
    },
    {
      id: 'turn', how: '全隊打一個人，逼他交出保命的招，馬上一起改打旁邊的另一個', squad: true, quick: true, extra: ['b', 'c'], steps: 2, back: '', span: 3.2, after: 1.6, cut: 0.35,
      plan(M, f, near, now) {
        const L = foes(M); if (L.length < 2) return null; const T = M.tm, on = (g) => { const h = M.lastHit[g.id], q = T.hot[g.id]; return (h && now - h.t < 2.6) || (q && now - q.t < 2.6); }, A = L.find((g) => on(g) && saved(M, g, now)); if (!A) return null;
        let B = null, bs = -9; for (const g of L) { if (g === A || !M.hittable(g) || hyp(g.x - A.x, g.y - A.y) > 140) continue; const s = -g.hpe / 150 - g.d / 200 + (saveUp(M, g, now) ? 0 : 0.3) + (g.still > 0.3 ? 0.4 : 0); if (s > bs) { bs = s; B = g; } } if (!B) return null;
        const us = [self(M)].concat(near).filter((o) => fit(o) && from(o, B) < reachOf(M, o) + 60); if (us.length < 2) return null; us.sort((p, q) => (q.id === M.look.me.id) - (p.id === M.look.me.id) || from(p, B) - from(q, B));
        return bet(M, 'turn', 0.55 + (saveUp(M, B, now) ? -0.08 : 0.08) + (us.length > 2 ? 0.08 : 0), 0.42 + (B.hpe < 80 ? 0.15 : 0), 0.1, { who: B.id, a: us[0].id, b: us[1].id, c: us[2] ? us[2].id : 0, x: B.x, y: B.y });
      },
      pick: (M, p, role, g) => (g.id === p.who ? 0.9 * M.handy(g) + 0.1 : 0),
      move: (M, p, role, f, pl) => (p.st === 'go' && f ? strike(M, f, pl, p) : false),
      key: (M, p, f, now) => (now - p.go > 0.25 ? 1 : 0),
      done: (M, p, f, now) => (hitBy(M, p.who, p.a, p.go) ? 1 : 0) + (hitBy(M, p.who, p.b, p.go) ? 1 : 0) + (p.c && hitBy(M, p.who, p.c, p.go) ? 1 : 0) >= 2
    },
    {
      id: 'cross', how: '兩個遠程站成直角一起打，盾和掩體只擋得住一邊', squad: true, quick: true, steps: 2, back: '', boss: true, span: 4, after: 1.5, cut: 0.3,
      plan(M, f, near, now) {
        if (f.t.npc && !f.t.c.boss || f.d > 230) return null; const us = [self(M)].concat(near).filter((o) => M.shooter(o.c) && !(o.c.pact) && from(o, f) < 220 && o.hpf > 0.3); if (us.length < 2) return null;
        us.sort((p, q) => from(p, f) - from(q, f)); const a = us[0], b = us[1], d = Math.abs(adiff(ang(a, f), ang(b, f))); if (d > 0.95 || lone(M, f, 150) > near.length) return null; const cover = !f.clear || !f.los; if (!(f.arm.shield || cover || f.t.c.boss)) return null;
        return bet(M, 'cross', 0.55 + (f.arm.shield ? 0.1 : 0), 0.34 + (f.arm.shield ? 0.12 : 0) + (cover ? 0.08 : 0), 0.12, { a: a.id, b: b.id, x: a.x, y: a.y });
      },
      can(M, p, role, f) { if (role !== 'b' || !f) return 0; const q = this.at(M, p, f); return !q || q.d > 195 ? 'far' : 0; },
      at(M, p, f) { const a = M.whereIs(p.a), b = M.whereIs(p.b), m = M.look.me; if (!a || !b) return null; const a0 = ang(a, f), s = Math.sign(adiff(ang(b, f), a0)) || (p.b % 2 ? 1 : -1), r = clamp(from(b, f), 95, 140); let c = null, cd = 1e9; for (const [k, w] of [[s, 1.55], [-s, 1.55], [s, 1.25], [-s, 1.25]]) { const x = f.x + Math.cos(a0 + k * w) * r, y = f.y + Math.sin(a0 + k * w) * r; if (!ok(M, x, y) || M.look.map.raycast(f.x, f.y, x, y)) continue; const d = hyp(x - m.x, y - m.y) + (k === s ? 0 : 40); if (d < cd) { cd = d; c = { x, y, d: hyp(x - m.x, y - m.y) }; } } return c; },
      angle(M, p, f) { const a = M.whereIs(p.a), b = M.whereIs(p.b); return a && b && f ? Math.abs(adiff(ang(a, f), ang(b, f))) : 0; },
      move(M, p, role, f, pl, now) {
        if (!f || !role) return false; if (role === 'b') { const d = this.angle(M, p, f); if (p.st !== 'go' || d < 0.95) { const q = this.at(M, p, f); if (q && q.d > 24) return go(M, pl, 'flank', q.x, q.y, now); } }
        if (p.st === 'go') { pl.id = 'strike'; pl.wG *= 1.25; pl.band = [100, Math.min(190, M.arm.R - 12)]; pl.wB = 0.35; pl.sprint = Math.max(pl.sprint, 0.6); pl.cover = 0; } return false;
      },
      key: (M, p, f, now) => (now - p.go > 0.3 ? 1 : 0),
      done(M, p, f, now) { const d = this.angle(M, p, f); if (d > 0.9 && d < 2.4) p.near = (p.near || 0) + 1; return now - p.go > 1.2 && (p.near || 0) >= 12; }      // 一秒看 15 次：直角站住 0.8 秒以上
    },
    {
      id: 'block', how: '控場先用範圍技能封住唯一的退路，其他人從正面壓上', squad: true, starts: (k) => !!WALL[k.kind], steps: 2, back: '', first: 'a', extra: ['c'], span: 3.6, after: 1.6, cut: 0.4,
      plan(M, f, near, now) {
        if (f.t.npc || f.d > 220 || f.ring || !f.los) return null; const k = wallSkill(M); if (!k) return null; const us = near.filter((o) => fit(o) && from(o, f) < reachOf(M, o) + 70); if (!us.length || 1 + lone(M, f, 130) > us.length + 1) return null;
        const m = M.look.me; let x = m.x, y = m.y; for (const o of us) { x += o.x; y += o.y; } const E = exitOf(M, f, { x: x / (us.length + 1), y: y / (us.length + 1) }); if (!E || hyp(E.x - m.x, E.y - m.y) > wallFar(k) + 6) return null; us.sort((p, q) => from(p, f) - from(q, f));
        return bet(M, 'block', 0.55 + 0.06 * us.length + (f.t.c.flight || (f.t.c.aux && f.t.c.aux.kind === 'blink') ? -0.12 : 0), 0.48 + (f.hpe < 90 ? 0.1 : 0), 0.18, { a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: E.x, y: E.y });
      },
      hold: (M, p, role, k, now) => role === 'a' && p.st !== 'go' && k === (p.k || (p.k = wallSkill(M))),
      shot(M, p, role, f, now) { if (role !== 'a') return null; const k = p.k || (p.k = wallSkill(M)); if (!k) return null; if (p.st !== 'go') return { kind: k.kind, prep: true }; if (p.shots[k.kind] || !f) return null; const E = exitOf(M, f, M.look.me) || p, q = spot(M, E.x, E.y, 24); q.d = Math.min(q.d, wallFar(k)); q.kind = k.kind; return q; },
      move: (M, p, role, f, pl) => (p.st === 'go' && f && (role !== 'a' || p.key === 1) ? strike(M, f, pl, p) : false),
      key(M, p, f, now) { if (M.look.me.id !== p.a) return now - p.go > 0.6 ? 1 : 0; const at = p.k && p.shots[p.k.kind]; return at ? 1 : now - p.go > 1.3 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.5
    },
    {
      // 已經貼著打的時候直接打就好；他們想走、或在遠處對射才排開來推
      id: 'net', how: '排成弧形往前推，把他們逼到牆角，不追單一目標', squad: true, quick: true, extra: ['c'], steps: 1, back: '', span: 5, after: 1.2, cut: 0.4,
      plan(M, f, near, now) {
        const L = foes(M), J = M.tm.job; if (!J || J.more < 1 || f.t.npc || L.length > 2 || f.d > 260 || f.d < 95 || L.some((g) => g.d < 80) || M.hpf < 0.35 || !(f.away || f.arm.gun || M.quiet(1.2))) return null; const us = [self(M)].concat(near).filter((o) => fit(o) && from(o, f) < 260); if (us.length < Math.max(2, L.length + 1)) return null;
        const a0 = us.reduce((s, o) => ({ x: s.x + o.x / us.length, y: s.y + o.y / us.length }), { x: 0, y: 0 }), t = Math.atan2(a0.y - f.y, a0.x - f.x); us.sort((p, q) => adiff(ang(p, f), t) - adiff(ang(q, f), t));
        return bet(M, 'net', 0.6 + 0.08 * (us.length - L.length - 1), 0.36, 0.1, { a: us[0].id, b: us[1].id, c: us[2] ? us[2].id : 0, x: a0.x, y: a0.y });
      },
      pick: (M, p, role, g) => (g.d < M.arm.R + 40 ? 0.15 : g.d > 210 ? -0.2 : 0),
      move(M, p, role, f, pl, now) {
        if (p.st !== 'go' || !f || !role) return false; if (f.d < M.arm.R + (M.arm.gun ? -30 : 14)) return strike(M, f, pl, { keyAt: now }); const n = p.c ? 3 : 2, i = role === 'a' ? 0 : role === 'b' ? 1 : 2, a = Math.atan2(p.y - f.y, p.x - f.x) + (i - (n - 1) / 2) * 0.62, r = Math.max(M.arm.gun ? 95 : 34, 130 - (now - p.go) * 42), x = f.x + Math.cos(a) * r, y = f.y + Math.sin(a) * r;
        if (!ok(M, x, y)) return false; pl.id = 'push'; pl.band = null; pl.free = 0.6; pl.sprint = 1; pl.cover = 0; pl.wG *= 1.1; M.goTo(x, y, now); return true;
      },
      key: (M, p, f, now) => (now - p.go > 0.3 ? 1 : 0),
      done: (M, p, f, now) => !!f && now - p.go > 1.2 && [p.a, p.b, p.c].every((id) => { const o = id && M.whereIs(id); return !id || (!!o && from(o, f) < 125 + (M.shooter(o.c) ? 60 : 0)); })
    },
    {
      id: 'decoy', how: '一個人把對方的坦克引走，其他人打他身後的人', squad: true, quick: true, steps: 2, back: '', loose: ['a'], extra: ['c'], first: 'a', span: 5, after: 2, cut: 0.35,
      plan(M, f, near, now) {
        const L = foes(M); if (L.length < 2) return null; const m = M.look.me, F = L.find((g) => M.roleOf(g.t) === 'tank' && g.chase && g.d > 34 && g.d < 130); if (!F || M.hpf < 0.4 || M.hpf < 0.55 || F.sp > M.spd * 1.05 || M.habitOf(F.id) < 0.4) return null;      // 追著我的坦克：我跑得贏他才引得走
        let G = null, bs = -9; for (const g of L) { if (g === F || hyp(g.x - F.x, g.y - F.y) > 230) continue; const s = -g.hpe / 150 + (M.roleOf(g.t) === 'tank' ? -0.4 : 0.2); if (s > bs) { bs = s; G = g; } } if (!G) return null;
        const us = near.filter((o) => fit(o) && from(o, G) < reachOf(M, o) + 90 && from(o, F) > 55); if (!us.length) return null; const T = this.to(M, F, G); if (!T) return null;
        return bet(M, 'decoy', 0.3 + 0.35 * M.habitOf(F.id) + (us.length > 1 ? 0.08 : 0), 0.45, 0.1, { who: G.id, a: m.id, b: us[0].id, c: us[1] ? us[1].id : 0, x: T.x, y: T.y, tx: F.id });
      },
      to(M, F, G) { const m = M.look.me; let b = null, bv = -1e9; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, x = m.x + Math.cos(a) * 170, y = m.y + Math.sin(a) * 170; if (!ok(M, x, y) || Math.cos(a - ang(F, m)) > 0.2 || M.look.map.raycast(m.x, m.y, x, y)) continue; const v = hyp(x - G.x, y - G.y) + hyp(x - F.x, y - F.y) * 0.4; if (v > bv) { bv = v; b = { x, y }; } } return b; },
      pick(M, p, role, g) { if (role === 'a') return g.id === p.tx ? 1.2 : -0.2; return g.id === p.tx ? -0.5 : g.id === p.who && p.key === 1 ? 0.8 : 0; },
      move(M, p, role, f, pl, now) {
        if (p.st !== 'go') return false; if (role !== 'a') { if (p.key === 1 && f) return strike(M, f, pl, p); return false; }
        const F = M.foes.get(p.tx), m = M.look.me; if (!F || !F.on || M.hpf < 0.28) return false; if (F.d > 95) { pl.id = 'lead'; pl.band = [F.arm.R + 14, F.arm.R + 58]; pl.wB = 0.45; pl.wG *= 0.7; pl.sprint = 0.6; return false; }      // 走太快他就不追了：等他一下
        if (hyp(p.x - m.x, p.y - m.y) < 30) return false; return go(M, pl, 'lead', p.x, p.y, now);
      },
      key(M, p, f, now) { const F = M.foes.get(p.tx), a = M.whereIs(p.a); if (F && F.on && f && a && hyp(F.x - f.x, F.y - f.y) > 165 && from(a, F) < 160) return 1; return now - p.go > 3 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.3
    },
    {
      id: 'starve', how: '對方有靠擊殺成長的人，殘血的先退，不讓他收到人頭', squad: true, quick: true, steps: 1, back: '', loose: ['a'], span: 3.5, after: 1.5,
      plan(M, f, near, now) {
        if (M.hpf > 0.36 || M.ch.kill || !(near.length > 1 || M.loot(300, 15))) return null; const m = M.look.me, G = foes(M).find((g) => M.grower(g.t.c, g.t.bits, g.t.lx) && g.d < 185); if (!G || G.hpe < 45 || (G.d < G.arm.R + 6 && G.sp > M.spd)) return null;
        const b = pick(near.filter((o) => o.hpf > M.hpf + 0.2 && from(o, G) < reachOf(M, o) + 90), (o) => o.hpf + 0.5 - from(o, G) / 300); if (!b) return null; const to = M.rally(near, G);
        return bet(M, 'starve', 0.6 + (G.sp < M.spd ? 0.1 : -0.05), 0.42 + (0.42 - M.hpf) * 0.6, 0.06, { who: G.id, a: m.id, b: b.id, x: to.x, y: to.y });
      },
      pick: (M, p, role, g) => (role === 'b' && g.id === p.who ? 0.7 : 0),
      move(M, p, role, f, pl, now) { if (p.st !== 'go' || !f) return false; if (role === 'b') return strike(M, f, pl, p); if (role !== 'a' || p.ok) return false; const s = M.loot(300, 15); if (s && hyp(s.x - f.x, s.y - f.y) > 60 && !M.badWay(s.x, s.y, f)) return go(M, pl, 'loot', s.x, s.y, now); if (M.badWay(p.x, p.y, f)) { pl.id = 'retreat'; pl.band = [200, 340]; pl.wB = 0.45; pl.wG *= 0.5; pl.sprint = 1; return false; } return go(M, pl, 'retreat', p.x, p.y, now); },
      done(M, p, f, now) { const a = M.whereIs(p.a); return !f || (!!a && now - p.go > 0.5 && from(a, f) > 185); },
      won: (M, p) => !(M.tm.fell[p.a] > p.go)
    },
    {
      id: 'allin', how: '大招一次全交，順序是控制、增傷、最大傷害、收尾', squad: true, quick: true, steps: 3, back: 'step', boss: true, first: 'a', extra: ['b', 'c'], span: 4.2, after: 2, cut: 0.55,
      plan(M, f, near, now) {
        if ((f.t.npc && !f.t.c.boss) || f.d > 230 || !f.los || !M.hittable(f) || !heavy(M)) return null; const L = M.look, C = M.ch, md = L.mode, left = L.match[1] < 0 ? 999 : L.match[1], boss = !!f.t.c.boss; let why = 0;
        if (boss) { if (f.hp / f.t.max < 0.22 || (L.boss && L.boss[7] <= 0 && f.hp / f.t.max < 0.5)) why = 1; } else if (md.teams && left < 25 && M.lead() < 0) why = 2; else if (C.r < 0.95 && C.r > 0.45 && C.s.near) why = 2; else if ((md.respawn || CFG.RESPAWN_TIME) > 20 && M.tm.job && M.tm.job.more === 0 && f.hpe > 90) why = 1; if (!why) return null;      // 決勝的時候，或快輸了只能賭一波
        const us = [self(M)].concat(near.filter((o) => from(o, f) < reachOf(M, o) + 90 && o.hpf > 0.2 && mateBig(M, o, now))); if (us.length < 2) return null; const cc = (o) => { if (!(M.ccOf(o, now) > 0)) return 0; let r = 0; for (const k of o.c.allSkills || []) if (k && !k.evolved && about(k).cc >= 0.45 && (o.me ? M.upIn(k.kind) < 0.3 : M.mateCd(o, k.kind, now) < 0.3)) { const s = about(k), R = s.shape === 'self' ? s.r - 14 : s.max; if (from(o, f) < R) r = Math.max(r, s.cc * (s.shape === 'line' ? 0.7 : 1)); } return r; }, amp = (o) => ((o.c.allSkills || []).some((k) => k && AMP.has(k.kind) && (o.me ? M.upIn(k.kind) < 0.5 : M.mateCd(o, k.kind, now) < 0.5)) ? 1 : 0), rest = us.slice(), take = (s) => { const o = pick(rest, s); if (o) rest.splice(rest.indexOf(o), 1); return o; };
        const a = take(cc); if (!a) return null; const b = take((o) => amp(o) + 0.01), c = take(() => 1); return bet(M, 'allin', 0.45 + 0.06 * us.length, 0.6 + (f.hpe < 130 ? 0.12 : 0), why === 2 ? 0.2 : 0.32, { a: a.id, b: b ? b.id : 0, c: c ? c.id : 0, x: f.x, y: f.y });
      },
      hold(M, p, role, k, now) { return M.isBig(k) && (p.st !== 'go' || (now - p.go < WHEN[role] && !(p.key === 1 && role === 'c'))); },
      shot(M, p, role, f, now) {
        if (!f || !f.los || !M.hittable(f)) return null; const cls = CLS[role]; if (p.st !== 'go' || now - p.go < WHEN[role]) { const k = best(M, cls); return k ? { kind: k.kind, prep: true } : null; } if (p.shot1) return null; const k = best(M, cls) || best(M, 'dmg'); if (!k) return null;
        const u = M.rateShape(k, about(k), f, now) || M.rate(k, f, now); if (!u) return null; if (p.shots[k.kind]) { p.shot1 = now; return null; } return { kind: k.kind, a: u.a === undefined ? f.ang : u.a, d: u.d || f.d, tol: u.tol || 0.3 };
      },
      move: (M, p, role, f, pl, now) => (!f ? false : p.st === 'go' ? strike(M, f, pl, p) : hot(M, f, now) ? false : wait(M, f, pl, Math.max(50, f.arm.R + 14), 150)),
      key(M, p, f, now) { if ((f && caught(f)) || hitBy(M, p.who, p.a, p.go)) return 1; return now - p.go > 1.5 ? -1 : 0; },
      done: (M, p, f, now) => p.key === 1 && now - p.keyAt > 1.8
    },

    // ================================================================== 依模式
    // 搬空先關著（off）：用了反而少拿分（16 秒內 −0.21 ±0.18；改成只叫本來就被纏住的人拖，還是 −0.16 ±0.26）。需求說的是「去偷」，等偷禮物模式做了從對方煙囪偷禮物再打開重量
    {
      id: 'empty', how: '多數人在正面拖住對方，跑最快的人去搬禮物，得手就全員撤', off: true, squad: true, quick: true, steps: 2, back: '', mode: 'heist', loose: ['a'], span: 6, after: 0.5,
      plan(M, f, near, now) {
        const H = M.heist(); if (!H || f.t.npc || f.d > 230) return null; const L = foes(M), up = [...M.look.gifts.values()].filter((g) => !g.own && !L.some((q) => hyp(q.x - g.x, q.y - g.y) < 90)); if (!up.length) return null;
        const us = [self(M)].concat(near).filter((o) => fit(o)); if (us.length < 2 || L.length > us.length) return null; const load = (o) => (o.me ? M.load().n : M.bagOf(o.id)), gap = (o) => Math.min(...L.map((g) => from(o, g)));
        // 拖住的人自己就沒撿禮物，分數反而少（量過，16 秒少 0.2 分）：只有本來就被纏住、旁邊也沒有別的可撿的人才負責拖，其他人照樣去撿
        const a = pick(us, (o) => (load(o) > 1 || gap(o) < 80 ? 0 : o.c.stats.speed / 90 + gap(o) / 300 - Math.min(...up.map((g) => from(o, g))) / 260 + 0.6)); if (!a || Math.min(...up.map((g) => from(a, g))) > 230) return null;
        const rest = us.filter((o) => o !== a && load(o) < 1 && gap(o) < 85 && !up.some((g) => from(o, g) < 120)); if (!rest.length || up.length > us.length) return null;
        return bet(M, 'empty', 0.5 + 0.05 * Math.min(3, up.length), 0.36, 0.08, { a: a.id, b: rest[0].id, x: f.x, y: f.y });
      },
      pick: (M, p, role, g) => (role === 'a' ? -0.3 : role === 'b' && g.d < 150 ? 0.15 : 0),
      move(M, p, role, f, pl, now) {
        if (p.st !== 'go' || !role) return false; if (role === 'a') { const o = M.objective(now); if (!o || (f && f.d < 50)) return false; return go(M, pl, o.id, o.x, o.y, now); }
        if (p.ok && f) { pl.id = 'retreat'; pl.band = [170, 320]; pl.wB = 0.35; pl.sprint = 1; return false; } if (!f || M.load().n) return false; const R = f.arm.gun ? 100 : f.arm.R; pl.id = 'hold'; pl.band = M.arm.gun ? [110, M.arm.R - 15] : [R + 10, R + 62]; pl.wB = 0.35; pl.sprint = 0.8; pl.free = 0; return true;      // 吵鬧就好，不用拚命
      },
      key: (M, p, f, now) => (now - p.go > 0.3 ? 1 : 0),
      done(M, p) { const n = p.a === M.look.me.id ? M.load().n : Math.max(M.bagOf(p.a), (M.tm.heard[p.a] || {}).pts || 0), was = p.peak || 0; p.peak = Math.max(was, n); return n >= 2 || n < was; },      // 背了兩個、或已經送進去了
      won: (M, p) => !(M.tm.fell[p.a] > p.go)
    },
    {
      id: 'grind', how: '坦克堵住窄口，控場把喪屍聚在前面，範圍傷害打同一個位置', squad: true, quick: true, horde: true, crowd: true, steps: 2, back: '', mode: 'zombie', loose: ['a', 'b', 'c'], extra: ['c'], span: 7, after: 0.3,
      plan(M, f, near, now) {
        const J = M.tm.job, Z = M.near.filter((g) => g.seen && g.t.npc && g.d < 260); if (!J || !J.front || Z.length < 5) return null; const a = [self(M)].concat(near).find((o) => o.id === J.front); if (!a || a.hpf < 0.45) return null;
        let zx = 0, zy = 0; for (const z of Z) { zx += z.x; zy += z.y; } zx /= Z.length; zy /= Z.length; const c = this.choke(M, a, { x: zx, y: zy }); if (!c) return null; const us = [self(M)].concat(near).filter((o) => o !== a && o.id !== a.id && hyp(o.x - c.x, o.y - c.y) < 190), w = (o) => { const r = crew(M, o.id).main; return r === 'control' || r === 'special' ? 2 : r === 'carry' ? 1.2 : 1; }; if (!us.length) return null; const b = pick(us, w), d = pick(us.filter((o) => o !== b), () => 1);
        return bet(M, 'grind', 0.6, 0.38 + Math.min(0.12, (Z.length - 5) * 0.02), 0.1, { a: a.id, b: b.id, c: d ? d.id : 0, x: c.x, y: c.y });
      },
      // 坦克附近、朝喪屍那邊最窄的地方（左右加起來不到 90 px 才算窄口）
      choke(M, a, z) { const map = M.look.map, t = Math.atan2(z.y - a.y, z.x - a.x), nx = -Math.sin(t), ny = Math.cos(t); let b = null, bw = 90; for (let d = -20; d <= 80; d += 12) { const x = a.x + Math.cos(t) * d, y = a.y + Math.sin(t) * d; if (!ok(M, x, y)) continue; let w = 0; for (const s of [1, -1]) { let k = 8; while (k < 62 && !map.circleBlocked(x + nx * s * k, y + ny * s * k, 4)) k += 6; w += k; } if (w < bw) { bw = w; b = { x, y }; } } return b; },
      pick: () => 0,
      move(M, p, role, f, pl, now) {
        if (p.st !== 'go' || !role || !f) return false; const m = M.look.me; if (role === 'a') { const d = hyp(p.x - m.x, p.y - m.y); if (d > 26) return go(M, pl, 'guard', p.x, p.y, now); pl.id = 'guard'; pl.band = [10, M.arm.R + 6]; pl.wB = 0.25; pl.free = 0; pl.sprint = 0; if (M.arm.shield) M.brace = now + 0.3; return true; }
        const a = Math.atan2(p.y - f.y, p.x - f.x), r = M.arm.gun ? 74 : 40, s = role === 'b' ? 20 : -20, x = p.x + Math.cos(a) * r - Math.sin(a) * s, y = p.y + Math.sin(a) * r + Math.cos(a) * s; if (f.d < 46 || !ok(M, x, y)) return false; if (hyp(x - m.x, y - m.y) < 40) return false; return go(M, pl, 'behind', x, y, now);
      },
      key: (M, p, f, now) => (now - p.go > 0.5 ? 1 : 0),
      done: (M, p, f, now) => now - p.go > 6 || (!f && now - p.go > 2),
      won(M, p) { let n = 0; for (const id in M.tm.fell) if (M.tm.fell[id] > p.go) { const r = M.look.roster[id]; if (r && r.npc) n++; } return n >= 4 && !(M.tm.fell[p.a] > p.go); }
    },
    {
      id: 'shift', how: '兩個耐打的人輪流吸引 Boss，另一個退下去等招和回血', squad: true, quick: true, boss: true, steps: 1, back: '', mode: 'boss', span: 5, after: 1.5,
      plan(M, f, near, now) {
        if (!f.t.c.boss || !f.chase && f.d > 90 || f.d > 150 || now - M.hurtAt > 2 || (M.hpf > 0.6 && !(M.hpf < 0.8 && !M.ready.some(M.isBig)))) return null; const m = M.look.me, tough = (o) => { const k = M.look.tracks.get(o.id); return (k ? k.max : o.c.stats.hp) * o.hpf + (o.c.resist ? 40 : 0); };
        const b = pick(near.filter((o) => o.hpf > M.hpf + 0.2 && o.hpf > 0.6 && from(o, f) < 260 && crew(M, o.id).main !== 'support' && crew(M, o.id).main !== 'chief'), tough); if (!b || tough(b) < 60) return null; return bet(M, 'shift', 0.62, 0.36 + (0.6 - M.hpf) * 0.4, 0.06, { a: m.id, b: b.id, x: m.x, y: m.y });
      },
      move(M, p, role, f, pl, now) {
        if (p.st !== 'go' || !f) return false; if (role === 'b') { pl.id = 'cover'; pl.wG *= 1.25; pl.sprint = 1; pl.band = M.arm.gun ? [50, 120] : [M.arm.R * 0.35, M.arm.R - 5]; return false; }
        if (role !== 'a') return false; const s = M.loot(420, 15); if (s && hyp(s.x - f.x, s.y - f.y) > 90) return go(M, pl, 'loot', s.x, s.y, now); pl.id = 'relief'; pl.band = [170, 290]; pl.wB = 0.45; pl.wR *= 1.4; pl.wG *= 0.6; pl.sprint = 1; return false;
      },
      key: (M, p, f, now) => (now - p.go > 0.3 ? 1 : 0),
      done(M, p, f, now) { const a = M.whereIs(p.a), b = M.whereIs(p.b); return !!f && !!a && !!b && now - p.go > 1 && from(a, f) > 140 && from(b, f) < from(a, f) - 30; },
      won: (M, p) => !(M.tm.fell[p.a] > p.go)
    }
  ];
};
