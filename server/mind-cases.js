'use strict';
/*
 * PIXEL ARENA - 夢魘的推理模式：七個共通題目（第 1 批；每個角色都會。步驟和怎麼用結論在 server/mind-reason.js）
 *
 *   where 他在哪　kit 他還有什麼招　intent 他想做什麼　trap 是不是陷阱　who 他是誰　team 敵隊的計畫　aware 他怎麼看我
 *
 * 每一題是一份資料（CASES[題目]），mind-reason.js 照步驟叫：
 *   ok(M, c, f, now)             這一題現在問得成嗎（對象還在、條件還成立）
 *   clues(M, c, f, now)          找線索：clue(c, 代號, 來源, 幾秒前的事, [給畫面看的數字], { 假設: 幾倍 })。回傳 false = 還沒做完，下一小段再叫
 *   hyps(M, c, f, now)           列假設：hypo(c, 代號, 一開始的機率, x, y)；最多留四個，另外一定有 other
 *   deny(M, c, f, now, top)      專門找能推翻 top 的線索。true = 找到了、false = 檢查過沒找到、null = 沒有東西可以檢查
 *   acts(M, c, f, now)           有哪幾種做法
 *   play(M, c, f, 做法, 假設)     我這樣做 → 他怎麼回應 r → 我再怎麼接 n，值多少 v（一條命的幾成）；v0 = 只推到「他怎麼回應」的時候值多少
 *   test(M, c, f, now)           先說好看到什麼代表猜錯：c.test = [代號, …]、c.until = 驗證到什麼時候
 *   check(M, c, f, now, v)       驗證：'right'／'wrong'／''（還看不出來）；看得出真正是哪一個就寫 c.truth
 *   over(M, c, f, now, v)        驗證的時間到了還沒結果：算什麼（沒寫 = unknown）
 *   done(M, c, f, now)           結論一出來馬上要做的事（沒有就不用寫）；life 結論算數幾秒
 * 線索的「幾倍」：這條線索出現的時候，那個假設比原本可信幾倍（小於 1 = 不利）；沒寫到的假設 = 1。來源 0 親眼看到、1 聽到聲音、2 隊友回報、3 過去的習慣、4 該出現卻沒出現。
 *
 * 知道的事都來自大腦本來就有的資料（look、foes、tm、自己的 HUD）；對手真正的位置、冷卻、身分這裡拿不到。
 * ---- 第 2 批（角色特色）的接點 ----  打法資料的 reason：{ first 先想哪一題, heed { 線索代號: 幾倍重視 }, blind { 線索代號: 打幾折 }, deep 自己擅長的題目多推一步, when 特別時機 }
 *                                    clue() 的最後一個參數、hypo() 的 own = 這一筆來自角色特色（推理板會標出來）。這一批還沒有任何角色填。
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { Nav } = require('./bots.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff, gapsOf, clearLine, drift } = require('./mind.js');

const about = Book.about, HW = CFG.VIEW_W / 2, HH = CFG.VIEW_H / 2;
const SRC_W = [1, 0.7, 0.55, 0.35, 0.6];      // 來源的可信度：親眼看到、聽到聲音、隊友回報、過去的習慣、該出現卻沒出現
const SRC_T = [6, 4, 4, 0, 5];                // 每過幾秒可信度剩大約三成七（0 = 不會變舊）
const HUSH = 45;                              // 在身邊走了幾 px 一步聲音都沒有，就值得懷疑（一步 25 ~ 32 px；mind-call.js 是 90 px 直接認定）
const TEMPER = { where: 0.5, kit: 1, intent: 1.2, trap: 1.4, who: 1, team: 1.2, aware: 1.3 };      // 每一題線索的力道（量出來調的：說七成的事要真的大約七成）
const MAXCLUE = 9;
const pct = (v) => Math.round(v * 100), r1 = (v) => Math.round(v * 10) / 10;
const net = (r) => (r - 1) / (r + 1);

// 一條線索。age = 幾秒前的事（越舊越不可信）；cw = 直接指定可信度（0 ~ 1）；own = 來自角色特色
function clue(c, code, src, age, a, L, cw, own) {
  if (c.clues.length >= MAXCLUE) return null; const w = cw !== undefined ? cw : SRC_W[src] * (SRC_T[src] ? Math.exp(-Math.max(0, age) / SRC_T[src]) : 1);
  const q = { c: code, s: src, w: pct(clamp(w, 0, 1)), a: a || [], L: L || null, up: '', dn: '', own: !!own }; c.clues.push(q); return q;
}
// 這條線索最支持誰、最不利誰（給推理板看的）
function lean(q) { q.up = ''; q.dn = ''; if (!q.L) return; let hi = 1.12, lo = 0.9; for (const k in q.L) { const v = q.L[k]; if (v > hi) { hi = v; q.up = k; } if (v < lo) { lo = v; q.dn = k; } } }
function hypo(c, id, p0, x, y, own) { const h = { id, p0, p: p0, path: [], x, y, own: !!own }; c.hyps.push(h); return h; }
// 最多留 n 個（照「一開始的機率 × 線索」粗估，小的併進「我沒想到的情況」），再把機率加總調成 1
function trim(c, n) {
  const H = c.hyps, o = H.find((h) => h.id === 'other'), L = H.filter((h) => h !== o);
  if (L.length > n) { for (const h of L) { let v = h.p0; for (const q of c.clues) if (q.L && q.L[h.id] !== undefined) v *= Math.pow(clamp(q.L[h.id], 0.02, 50), q.w / 100); h.est = v; } L.sort((a, b) => b.est - a.est); for (const h of L.splice(n)) { o.p0 += h.p0 * 0.5; H.splice(H.indexOf(h), 1); } }
  let s = 0; for (const h of H) s += h.p0; for (const h of H) { h.p0 /= s; h.p = h.p0; delete h.est; }
}
const inView = (M, x, y, pad) => { const L = M.look; return Math.abs(x - L.cx) <= HW - pad && Math.abs(y - L.cy) <= HH - pad && !(L.hud.fb > 0.25); };
// 我對他的優劣（我每掉一成命他掉幾成）：正在打的人用利害分析算好的，其他人照雙方的武器粗估
function edge(M, f) {
  const C = M.ch; if (M.T === f && C.at.who === f.id) return clamp(C.r1, 0.1, 10);
  const m = M.look.me, b = f.arm || {}, mine = (M.arm.dps || 20) / Math.max(30, f.val || f.t.hp || 100), his = (b.dps || 20) / Math.max(30, m.hp); return clamp(mine / his * M.fixOf(f.id), 0.15, 6);
}
/*
 * 他身上最要緊的那一招（都是這個角色公開的資料）。esc = true：保命的招（瞬移、衝刺、飛起來的；用來躲我的大招）；false：最痛或控最久的招。
 * 另一把武器、另一套技能組、等級不夠的不算。沒有就回傳 null
 */
const kits = new WeakMap();
function kitOf(c) {
  let o = kits.get(c); if (o) return o; o = { esc: [], key: [], sneak: 0, set: false };
  for (const k of c.allSkills || []) {
    if (!k || k.evolved) continue; const s = about(k);
    if (!k.ult && (s.shape === 'move' || s.rush || k.kind === 'flue' || k.kind === 'mount')) { o.esc.push(k); o.sneak += s.rush || s.shape === 'move' ? 0.25 : 0.1; }
    if ((s.cc >= 0.45 || s.dmg >= 40) && k.cooldown >= 5) o.key.push(k);
    if (s.shape === 'set' || k.kind === 'kekkai') o.set = true;
  }
  o.key.sort((a, b) => (about(b).dmg + about(b).cc * 60) - (about(a).dmg + about(a).cc * 60)); o.esc.sort((a, b) => a.cooldown - b.cooldown);
  if (c.guise || c.slide) o.sneak += 0.3; kits.set(c, o); return o;
}
function keyOf(M, f, esc) {
  const t = f.t, c = t.c; if (!c) return null; const L = esc ? kitOf(c).esc : kitOf(c).key, w = f.arm && f.arm.w ? f.arm.w.id : null;
  for (const k of L) { if (!Mind.usable(c, k, t.bits, t.lx, t.skin)) continue; if (k.weapon && w && k.weapon !== w) continue; if (c.sets && k.set !== undefined && k.set >= 0 && k.set !== CH.setOfBits(c, t.bits)) continue; return k; }
  return null;
}
// 這個人不見了有多要緊（0 ~ 1.5）：爆發高、會衝會瞬移的、剛跟我交過手的
function weight(M, f) {
  const K = kitOf(f.t.c), C = M.ch, met = (M.hurtBy === f.id && M.look.now - M.hurtAt < 12) || (C.gave[f.id] || 0) + (C.took[f.id] || 0) > 20;
  if (!met && !(M.tm.on && K.sneak >= 0.3)) return 0;                          // 沒交過手的人不見了不算「重要」；有隊友的時候，會繞後的角色不見了也算
  return Math.min(0.6, (f.burst || 0) / 160) + Math.min(0.5, K.sneak) + Math.min(0.3, ((f.arm && f.arm.dps) || 0) / 120) + (met ? 0.3 : 0);
}
// 沿著一條路走了 go px 之後在哪裡。path = Nav.find 的結果（[x0, y0, x1, y1…]，不含起點）；沒有路就當作直線的 1.25 倍長
function along(path, x0, y0, go, tx, ty) {
  if (!path || path.length < 2) { const d = hyp(tx - x0, ty - y0), len = d * 1.25, k = clamp(go / Math.max(1, len), 0, 1); return { x: x0 + (tx - x0) * k, y: y0 + (ty - y0) * k, len }; }
  let x = x0, y = y0, len = 0, left = go, ox = x0, oy = y0, hit = false;
  for (let i = 0; i + 1 < path.length; i += 2) { const d = hyp(path[i] - x, path[i + 1] - y); if (!hit) { if (left <= d) { const k = d > 0 ? left / d : 0; ox = x + (path[i] - x) * k; oy = y + (path[i + 1] - y) * k; hit = true; } else { left -= d; ox = path[i]; oy = path[i + 1]; } } len += d; x = path[i]; y = path[i + 1]; }
  return { x: ox, y: oy, len };
}
/*
 * 他有幫手的時候我對他的優劣剩幾成。有隊友的模式：他們是一起的，我一打二（0.31）；我身邊每多一個隊友就沒那麼糟。
 * 混戰：多出來的那個人跟他不是一夥的，不一定打我（0.6）。量出來的：一律當成一打二的話，夢魘會太保守、擊倒變少
 */
const gang = (M, f) => { if (!M.tm.on) return 0.85; const S = M.ch.s, mine = M.T === f && S ? Math.max(0, (S.ours || 1) - 1) : 0; return Math.min(0.9, 0.31 * (1 + mine)); };
// 隊友正在跟我一起打他的時候，我自己停下來不打的代價（丟下隊友少一個人）。量出來的：沒有這一項的話三對三的勝率會掉到四成五
const leave = (M, f) => (M.tm.on && M.T === f && M.ch.s && M.ch.s.near > 0 ? 0.3 : 0);
// 聽到的聲音離 (x, y) 多近（聲音分不出上下，所以上面、下面都算）
const heardNear = (M, h, x, y) => { const my = 2 * M.look.me.y - h.y; return Math.min(hyp(h.x - x, h.y - y), hyp(h.x - x, my - y)); };
const cdLeft = (M, f, K, now) => { const q = f.t.casts[K.cdUid]; return q === undefined ? null : q + K.cooldown - now; };
const R = (r, n, v, v0) => ({ r, n, v, v0: v0 === undefined ? v : v0 });
const live = (f, now, sec) => !!f && !f.lone && f.t.alive && !f.t.npc && !!f.t.c && now - f.t.t < sec;
// 結論出來之後才出現在我身邊的另一個敵人
function second(M, c, f, now) { for (const g of M.near) if (g !== f && g.seen && g.d < 230 && !g.t.npc && c.seen0.indexOf(g.id) < 0) return g; return null; }
const seenNow = (M, f) => { const a = []; for (const g of M.near) if (g !== f && g.seen) a.push(g.id); return a; };

const CASES = {
  // ================================================================ 他在哪
  where: {
    life: 4,
    ok: (M, c, f, now) => live(f, now, 30) && !f.t.seen,
    clues(M, c, f, now) {
      const t = f.t, m = M.look.me, age = now - t.t, d0 = hyp(t.x - m.x, t.y - m.y), v = hyp(t.vx, t.vy), hf = t.hp / t.max;
      c.w = { age, sp: (f.sp || 80) * 0.9, pts: {}, step: 0, hf, flank: null, heal: null, told: null };
      clue(c, 'last', 0, age, [Math.round(age), Math.round(d0)], null);
      const to = v > 25 ? ((m.x - t.x) * t.vx + (m.y - t.y) * t.vy) / (v * (d0 || 1)) : 0;
      clue(c, 'heading', 0, age, [v <= 25 ? 0 : to > 0.4 ? 1 : -1], v <= 25 ? { hide: 1.6, on: 0.5 } : to > 0.4 ? { flank: 2, hide: 0.8 } : { on: 1.3, flank: 0.6 });
      if (hf < 0.6) clue(c, 'hurt', 0, age, [pct(hf)], { heal: 1 + (0.6 - hf) * 1.5, hide: 1.2, flank: hf < 0.35 ? 0.5 : 0.8 });
      const q = M.tm.on ? M.tm.intel[f.id] : null;
      if (q && q.t > t.t + 0.3 && now - q.t < 6) { c.w.told = [q.x, q.y]; clue(c, 'said', 2, now - q.t, [q.from, Math.round(hyp(q.x - m.x, q.y - m.y)), q.sure ? 1 : 0], { told: q.sure ? 6 : 2.5, hide: 0.6, on: 0.6, flank: 0.6, heal: 0.6 }); }
    },
    hyps(M, c, f, now) {
      const W = c.w, t = f.t, L = M.look, m = L.me, map = L.map, go = Math.min(W.sp * W.age, 420), v = hyp(t.vx, t.vy);
      if (W.step === 0) {
        // 照原本的方向走了：沿著最後的速度往前推（撞到東西就沿著它滑）
        let x = t.x, y = t.y; if (v > 25) { const G = gapsOf(map), n = Math.ceil(go / 16); for (let i = 0; i < n; i++) { const q = drift(G, x, y, t.vx / v * 16, t.vy / v * 16), d = hyp(q.x - x, q.y - y); x = q.x; y = q.y; if (d < 4) break; } }
        W.pts.on = [x, y]; W.pts.hide = [t.x, t.y]; if (W.told) W.pts.told = W.told;
        // 繞過來找我：從他最後的位置到我這裡的路上（找路一次只做一條；時間到了就當作直線）
        const o = along(c.rush ? null : Nav.of(map).find(t.x, t.y, m.x, m.y, 3000), t.x, t.y, go, m.x, m.y); W.flank = o; W.pts.flank = [o.x, o.y]; W.step = 1; if (!c.rush && W.hf < 0.6) return false;
      }
      if (W.step === 1) {
        W.step = 2;
        if (W.hf < 0.6) {                                                    // 去拿補給：離他最近、應該還在的那一個
          let b = null, bd = 520; const see = (x, y) => { const d = hyp(x - t.x, y - t.y); if (d < bd) { bd = d; b = { x, y }; } };
          for (const q of L.points) if (q.up && q.kind === 'med') see(q.x, q.y); for (const s of L.supply) if (s.up) see(s.x, s.y);
          if (b) { const o = along(c.rush ? null : Nav.of(map).find(t.x, t.y, b.x, b.y, 3000), t.x, t.y, go, b.x, b.y); W.heal = o; W.pts.heal = [o.x, o.y]; }
        }
      }
      const P = W.pts;
      // 一開始的機率是量出來的：5 ~ 14 秒沒看到的人，大約四成不在任何一個猜的位置附近；隊友剛說看到的位置最準
      const far = clamp(0.36 + 0.02 * W.age, 0.4, 0.55);
      hypo(c, 'on', v > 25 ? 0.2 : 0.1, P.on[0], P.on[1]); hypo(c, 'hide', 0.22, P.hide[0], P.hide[1]); hypo(c, 'flank', 0.1, P.flank[0], P.flank[1]);
      if (P.heal) hypo(c, 'heal', 0.05, P.heal[0], P.heal[1]); if (P.told) hypo(c, 'told', 0.45, P.told[0], P.told[1]); hypo(c, 'other', P.told ? far * 0.5 : far);
      // 聽到的聲音：離哪一個猜的位置近，就支持哪一個（最多看最近的三個聲音；隊友自己發出來的不算）
      const more = M.reasonHidden(now, f.id).n > 0; let n = 0;
      for (let i = L.heard.length - 1; i >= 0 && n < 3; i--) {
        const h = L.heard[i]; if (h.t < t.t + 0.2 || now - h.t > 6) break; if (M.mateNoise(h, now)) continue; const Lh = {}; let any = false;
        for (const id in P) { const d = heardNear(M, h, P[id][0], P[id][1]); if (d < 120) { Lh[id] = more ? 1.8 : 3; any = true; } else if (d > 260) Lh[id] = 0.7; }
        if (any) { clue(c, 'step', 1, now - h.t, [Math.round(now - h.t), h.kind === 'step' ? 0 : 1], Lh); n++; }
      }
      // 猜的位置就在我的畫面裡，卻沒有人
      for (const id in P) if (inView(M, P[id][0], P[id][1], 10)) { clue(c, 'empty', 4, 0, [], { [id]: 0.05 }); break; }
      trim(c, 4);
    },
    deny(M, c, f, now, top) {
      const W = c.w, P = W.pts;
      if (top === 'flank') { const late = W.age + (now - c.t) - (W.flank.len - 80) / W.sp; if (late > 1.2) { clue(c, 'noshow', 4, 0, [Math.round(late)], { flank: 0.25 }); return true; } return false; }
      const p = P[top]; if (!p) return null; if (!inView(M, p[0], p[1], 10)) return null;
      if (!c.clues.some((q) => q.c === 'empty' && q.L[top] !== undefined)) { clue(c, 'empty', 4, 0, [], { [top]: 0.05 }); return true; } return false;
    },
    acts: (M) => (M.hpf < 0.6 || (M.tm.on && M.teamSize(M.look.now)) ? ['hunt', 'watch', 'regroup'] : ['hunt', 'watch']),
    play(M, c, f, a, h) {
      const g = net(edge(M, f)), mates = M.tm.on && M.tm.mates > 0, top = c.hyps.reduce((b, q) => (q.id !== 'other' && (!b || q.p > b.p) ? q : b), null);
      if (a === 'hunt') return h === 'flank' ? R('arrive', 'turn', g * 0.5 - 0.18, g * 0.5 - 0.25) : top && h === top.id ? (g > 0 ? R('found', 'hit', g * 0.6 + 0.05) : R('found', 'out', g * 0.3 - 0.05)) : R('gone', 'search', -0.06);
      if (a === 'watch') return h === 'flank' ? R('arrive', 'hit', g * 0.6 + 0.15, g * 0.6 + 0.1) : R('none', 'wait', h === 'heal' ? -0.16 : -0.12);      // 白等也是代價
      return h === 'flank' ? R('arrive', mates ? 'group' : 'turn', mates ? 0.15 : 0.05) : R('none', 'wait', 0.02 + (M.hpf < 0.6 ? 0.08 : 0));
    },
    test(M, c, f, now) { const far = c.top === 'flank'; c.test = far ? ['arrive', 5] : ['seen', 150]; c.until = now + (far ? 5 : 7); },
    check(M, c, f, now) {
      const t = f && f.t; if (!t || !t.seen) return ''; const m = M.look.me, P = c.hyps; let b = 'other', bd = 150;
      if (hyp(t.x - m.x, t.y - m.y) < 210) b = 'flank';                       // 他出現在我身邊：就是過來找我了
      else for (const h of P) if (h.x !== undefined && h.id !== 'flank') { const d = hyp(h.x - t.x, h.y - t.y); if (d < bd) { bd = d; b = h.id; } }
      c.truth = b; return b === c.top ? 'right' : 'wrong';
    },
    over: (M, c) => (c.top === 'flank' ? 'wrong' : '')
  },

  // ================================================================ 他還有什麼招
  kit: {
    life: 3,
    ok: (M, c, f, now) => live(f, now, 1.5) && f.on && !!(c && c.uid !== undefined ? CH.skillByUid(f.t.c, c.uid) : keyOf(M, f, true) || keyOf(M, f, false)),
    clues(M, c, f, now) {
      const t = f.t, esc = (c.trig === 'ult' || c.trig === 'stuck') && !!keyOf(M, f, true), K = keyOf(M, f, esc) || keyOf(M, f, !esc), E = M.rs.eye[f.id];
      c.esc = esc && !!keyOf(M, f, true); c.uid = K.uid; c.b = M.rs.gate && now - M.rs.gate.t < 0.5 ? M.rs.gate.v || 0.35 : 0.35;
      const q = t.casts[K.cdUid], told = M.tm.told[f.id] ? M.tm.told[f.id][K.cdUid] : undefined, by = (left) => (left <= 0.3 ? { ready: 4, soon: 1.2, spent: 0.25 } : left <= 2.5 ? { ready: 0.4, soon: 8, spent: 0.6 } : { ready: 0.05, soon: 0.3, spent: 10 });
      if (q !== undefined) clue(c, 'cast', 0, 0, [f.id, K.uid, Math.max(0, Math.round(now - q)), K.cooldown], by(q + K.cooldown - now), clamp(1.15 - (now - q) / (K.cooldown * 2 + 6), 0.3, 1));      // 剛看到的很準；過了一兩輪冷卻，中間他可能又放過
      else if (told !== undefined) clue(c, 'heardcd', 2, now - told, [f.id, K.uid, 0, Math.max(0, Math.round(now - told))], by(told + K.cooldown - now));
      else {      // 沒看過他放。量出來的：剛遇到的人那一招多半還在；盯了很久都沒看到他放，反而多半是在我沒注意的時候放掉了
        const w = now - t.since, k = w / K.cooldown; if (w >= 2) clue(c, 'never', 0, 0, [f.id, K.uid, Math.round(w)], { ready: clamp(1.2 - 0.5 * k, 0.6, 1.2), spent: clamp(0.8 + 0.5 * k, 0.8, 1.5) }); else clue(c, 'gap', 4, 0, [r1(Math.max(0, w))], { ready: 1.3, spent: 0.8 });
      }
      const mine = M.arm.gun ? M.arm.R * 0.6 : M.arm.R + 30, hf = t.hp / t.max;
      if (f.push > 0.62 && f.d < mine + 20 && hf < 0.85) clue(c, 'bold', 0, 0, [], { ready: 1.1 });
      else if (!c.esc && f.push < 0.36 && f.d > (f.arm.R || 40) + 40) clue(c, 'shy', 0, 0, [], { ready: 0.9, spent: 1.1, soon: 1.1 });
      if (M.tm.fake[f.id] || (M.rs.hold.who && M.rs.hold.who.who === f.id && M.rs.hold.who.top === 'skin')) clue(c, 'blank', 0, 0, [], { ready: 0.3, soon: 0.5, spent: 0.5 });
      if (E) c.open = E.openT;
    },
    hyps(M, c) { hypo(c, 'ready', 0.55); hypo(c, 'soon', 0.06); hypo(c, 'spent', 0.27); hypo(c, 'other', 0.12); trim(c, 4); },
    deny(M, c, f, now, top) {
      const seen = c.clues.some((q) => q.c === 'cast');
      if (top === 'ready' && !c.esc && c.open >= 1) { clue(c, 'chance', 4, 0, [r1(c.open)], { ready: Math.max(0.5, 1 - 0.2 * c.open), spent: 1.2 }); return true; }
      return seen ? false : top === 'ready' && !c.esc && f.los ? false : null;
    },
    acts: () => ['commit', 'bait', 'hold'],
    play(M, c, f, a, h) {
      const B = c.b, g = net(edge(M, f)), K = CH.skillByUid(f.t.c, c.uid), s = K ? about(K) : { dmg: 0, cc: 0 }, m = M.look.me;
      if (c.esc) {                                                           // 他躲不躲得掉我的大招
        if (a === 'commit') return h === 'ready' ? R('dodge', 'wait', B * 0.35 - 0.06) : h === 'soon' ? R('eat', 'follow', B * 0.8) : R('eat', 'follow', B + 0.05);
        if (a === 'bait') return h === 'ready' ? R('burn', 'follow', B * 0.75 - 0.03, -0.03) : h === 'soon' ? R('none', 'wait', B * 0.5 - 0.03, -0.03) : R('none', 'wait', B * 0.6 - 0.05, -0.05);
        return R('none', 'wait', h === 'ready' ? -0.02 : -0.07);
      }
      const T = Math.min(0.5, s.dmg / Math.max(40, m.hp) + s.cc * 0.15);     // 他那一招打在我身上有多痛
      if (a === 'commit') return h === 'ready' ? R('snap', 'trade', g - T) : h === 'soon' ? R('snap', 'trade', g - T * 0.5) : R('fight', 'hit', g + 0.1);
      const lv = leave(M, f) * 0.5;
      if (a === 'bait') return h === 'ready' ? R('burn', 'hit', g + 0.02 - lv, -0.03 - lv) : h === 'soon' ? R('none', 'wait', g * 0.5 - lv) : R('none', 'wait', g * 0.6 - 0.05 - lv);
      return R('none', 'wait', (h === 'ready' ? 0 : h === 'soon' ? -0.05 : -0.1) - lv);
    },
    test(M, c, f, now) { c.test = [c.top === 'spent' ? 'used' : 'unused', f.id, c.uid]; c.until = now + 3.5; c.cast0 = f.t.casts[CH.skillByUid(f.t.c, c.uid).cdUid]; },
    check(M, c, f, now, v) {
      if (!f || !f.t.c) return ''; const K = CH.skillByUid(f.t.c, c.uid); if (!K) return ''; const q = f.t.casts[K.cdUid]; if (q === undefined || q === c.cast0 || q <= v.t - 0.2) return '';
      const dt = q - v.t; c.truth = dt < 0.9 ? 'ready' : dt < 3 ? 'soon' : 'spent'; return c.truth === c.top || (c.top === 'ready' && dt < 3.5) ? 'right' : 'wrong';
    }
  },

  // ================================================================ 他想做什麼
  intent: {
    life: 3,
    ok: (M, c, f, now) => live(f, now, 1.5) && f.on,
    clues(M, c, f, now) {
      const t = f.t, E = M.rs.eye[f.id] || {}, hf = t.hp / t.max, r = edge(M, f), L = M.look, m = L.me, team = M.tm.on;
      if (hf < 0.35) clue(c, 'low', 0, 0, [pct(hf)], { flee: 1.8, fight: 0.6, lure: 1.2 });
      if (E.lowT && now - E.lowT > 0.6) clue(c, 'stays', 0, 0, [r1(now - E.lowT)], { flee: 0.3, lure: 1.2, stall: 1.15, mates: 1.15, fight: 1.7 });
      if (E.backT && now - E.backT > 0.6) { if (r < 0.85) clue(c, 'strongback', 0, 0, [], { flee: 0.6, lure: 1.5, mates: 1.3, stall: 1.3, fight: 0.6 }); else clue(c, 'backs', 0, 0, [r1(now - E.backT)], { flee: 1.8, lure: 1.3, fight: 0.3, stall: 1.2 }); }
      if (f.chase) clue(c, 'comes', 0, 0, [], { fight: 2.4, flee: 0.15, lure: 0.4, stall: 0.5 });
      const K = keyOf(M, f, false), left = K ? cdLeft(M, f, K, now) : null;
      if (left !== null && left > 0.4 && left <= 4) clue(c, 'cdsoon', 0, 0, [f.id, K.uid, Math.ceil(left)], { stall: 1.6, fight: 0.85 }); else if (left !== null && left <= 0.4) clue(c, 'cdup', 0, 0, [f.id, K.uid], { stall: 0.4, fight: 1.3, lure: 1.2 });
      // 他的同伴
      const H = M.reasonHidden(now, f.id); let n = 0; for (const g of M.foes.values()) if (g !== f && g.on && !g.t.npc && now - g.t.t < 3 && hyp(g.x - f.x, g.y - f.y) < 330) n++;
      if (team && n) clue(c, 'friends', 0, 0, [n], { mates: 1.2 + 0.3 * n, lure: 1.2, flee: 0.9 }); else if (team && !H.n) clue(c, 'nofriends', 0, 0, [], { mates: 0.12, lure: 0.3 }); else if (H.n) clue(c, 'hidden', 0, 0, [H.n], team ? { mates: 1.15, lure: 1.15 } : { lure: 1.15 });
      // 他退的方向指著什麼
      if (E.backT && f.v > 30) {
        const a = Math.atan2(f.vy, f.vx), on = (x, y, far) => { const d = hyp(x - f.x, y - f.y); return d > 40 && d < far && Math.abs(adiff(Math.atan2(y - f.y, x - f.x), a)) < 0.45; }; let k = -1;
        for (const q of L.points) if (q.up && q.kind === 'med' && on(q.x, q.y, 400)) k = 0; for (const s of L.supply) if (s.up && on(s.x, s.y, 400)) k = 0;
        const st = L.mode.teams && L.map.heist && t.team >= 0 ? L.map.heist.stacks[t.team] : null; if (k < 0 && st && on(st.x, st.y, 600)) k = 1;
        if (k < 0) for (const g of M.foes.values()) if (g !== f && g.t.alive && !g.t.npc && now - g.t.t < 6 && on(g.t.x, g.t.y, 500)) k = 2;
        if (k < 0) { const x = f.x + Math.cos(a) * 160, y = f.y + Math.sin(a) * 160; if (!inView(M, x, y, 0) || !clearLine(L.map, gapsOf(L.map), m.x, m.y, x, y)) k = 3; }
        if (k >= 0) clue(c, 'tospot', 0, 0, [k], [{ flee: 1.7 }, { mates: 1.6, flee: 1.3 }, { mates: 2.2, lure: 1.5 }, { lure: 1.5, flee: 1.1 }][k]);
      }
      if (E.retreat && E.retreat[2] >= 2) clue(c, 'sameway', 0, 0, [E.retreat[2]], { lure: 1 + 0.5 * (E.retreat[2] - 1) });
      c.team = team; c.d0 = f.d; c.seen0 = seenNow(M, f);
    },
    hyps(M, c) { hypo(c, 'fight', 0.58); hypo(c, 'flee', 0.18); hypo(c, 'stall', 0.06); hypo(c, 'lure', 0.04); if (c.team) hypo(c, 'mates', 0.05); hypo(c, 'other', 0.09); trim(c, 4); },
    deny(M, c, f, now, top) {
      if (top === 'flee') { if (f.v < f.sp * 0.7 && !f.blind) { clue(c, 'glance', 0, 0, [], { flee: 0.55, lure: 1.6, stall: 1.3 }); return true; } return false; }
      if (top === 'fight') { if (f.push < 0.4 && !f.chase) { clue(c, 'shy', 0, 0, [], { fight: 0.8, stall: 1.2 }); return true; } return false; }
      if (top === 'lure' || top === 'mates') { if (!M.reasonHidden(now, f.id).n && !c.clues.some((q) => q.c === 'nofriends' || q.c === 'friends')) { clue(c, 'alldown', 0, 0, [], { lure: 0.25, mates: 0.12 }); return true; } return M.reasonHidden(now, f.id).n ? null : false; }
      return null;
    },
    acts: (M, c, f) => (!M.arm.gun && f.away ? ['press', 'cut', 'stay', 'back'] : ['press', 'stay', 'back']),
    play(M, c, f, a, h) {
      const r = edge(M, f), g = net(r), g2 = net(r * gang(M, f)), k = f.hp / f.t.max < 0.25 ? 0.2 : 0;
      if (a === 'press') return h === 'flee' ? R('run', 'chase', g * 0.5 + k * 0.5) : h === 'stall' ? R('fight', 'hit', g + 0.1) : h === 'mates' ? R('helped', 'out', g2 - 0.1, g2) : h === 'lure' ? R('spring', 'out', g2 - 0.15, g2 - 0.05) : R('fight', 'hit', g);
      if (a === 'cut') return h === 'flee' ? R('run', 'finish', g * 0.7 + k + 0.05) : h === 'stall' ? R('fight', 'hit', g * 0.8) : h === 'mates' ? R('helped', 'out', g2 - 0.15) : h === 'lure' ? R('spring', 'out', g2 - 0.2) : R('fight', 'hit', g - 0.05);
      const lv = leave(M, f);
      if (a === 'stay') return h === 'flee' ? R('back', 'wait', -0.05 - k * 0.6 - lv) : h === 'stall' ? R('wait', 'wait', -0.12 - lv) : h === 'mates' ? R('helped', 'flee', -0.05 - lv) : h === 'lure' ? R('wait', 'keep', 0.03 - lv) : R('fight', 'hit', g * 0.8 - lv);
      return h === 'flee' ? R('back', 'wait', -0.1 - k * 0.6 - lv) : h === 'stall' ? R('wait', 'wait', -0.05 - lv) : h === 'mates' ? R('helped', 'flee', 0.04 - lv) : h === 'lure' ? R('wait', 'keep', 0.02 - lv) : R('fight', 'flee', Math.min(0, g) * 0.5 - 0.05 - lv);
    },
    test(M, c, f, now) { const t = c.top; c.test = t === 'flee' ? ['stand'] : t === 'fight' || t === 'stall' ? ['leaves'] : ['nothing', 4]; c.until = now + 4; c.me0 = M.hurtAt; },
    check(M, c, f, now, v) {
      if (!f || now - v.t < 0.8) return ''; let tr = '';
      if (second(M, c, f, now)) tr = c.top === 'lure' ? 'lure' : c.team ? 'mates' : 'lure';
      else if ((M.hurtBy === f.id && M.hurtAt > v.t + 0.2) || (f.chase && f.d < c.d0 - 40)) tr = 'fight';
      else if (f.seen && f.away && f.d > c.d0 + 70) tr = 'flee';
      if (!tr) return ''; c.truth = tr; return tr === c.top || (tr === 'fight' && c.top === 'stall') ? 'right' : 'wrong';
    },
    over: (M, c, f, now, v) => ((c.top === 'lure' || c.top === 'mates') && (v.act === 'press' || v.act === 'cut') ? 'wrong' : '')
  },

  // ================================================================ 是不是陷阱
  trap: {
    life: 3,
    ok: (M, c, f, now) => live(f, now, 8),
    clues(M, c, f, now) {
      const t = f.t, L = M.look, m = L.me, hf = t.hp / t.max, E = M.rs.eye[f.id] || {}, H = M.reasonHidden(now, f.id), age = now - t.t, v = hyp(t.vx, t.vy);
      const dx = v > 25 ? t.vx / v : Math.cos(f.ang || 0), dy = v > 25 ? t.vy / v : Math.sin(f.ang || 0), X = (t.seen ? f.x : t.x) + dx * 140, Y = (t.seen ? f.y : t.y) + dy * 140;      // 他要帶我去的地方
      c.alone = H.all <= 1; c.seen0 = seenNow(M, f); c.hp0 = M.hpf;
      if (hf < 0.35) clue(c, 'easy', 0, age, [pct(hf)], { ambush: 1.5, snare: 1.3, real: 0.9 });
      if (H.n > 0) clue(c, 'one', 0, 0, [H.seen + 1, H.n], { ambush: Math.min(2.8, 1 + 0.6 * H.n), real: 0.85 }); else if (H.all > 1) clue(c, 'alldown', 0, 0, [], { ambush: 0.12 });
      let b = null, bd = 300; for (const g of H.list) { const d = hyp(g.t.x - X, g.t.y - Y); if (d < bd && now - g.t.t < 10) { bd = d; b = g; } }
      if (b) clue(c, 'lastat', 0, now - b.t.t, [b.id, Math.round(now - b.t.t)], { ambush: 2.5 });
      else if (M.tm.on) for (const id in M.tm.intel) { const q = M.tm.intel[id]; if (q.who && q.who !== f.id && now - q.t < 6 && hyp(q.x - X, q.y - Y) < 300 && !(M.foes.get(q.who) && M.foes.get(q.who).seen)) { clue(c, 'lastat', 2, now - q.t, [q.who, Math.round(now - q.t)], { ambush: 2.5 }); break; } }
      for (let i = L.heard.length - 1; i >= 0; i--) { const h = L.heard[i]; if (now - h.t > 4) break; if (M.mateNoise(h, now) || heardNear(M, h, X, Y) > 170 || (t.seen && heardNear(M, h, f.x, f.y) < 110)) continue; clue(c, 'sound', 1, now - h.t, [Math.round(now - h.t)], { ambush: 1.8 }); break; }
      const hid = !inView(M, X, Y, 6) || !clearLine(L.map, gapsOf(L.map), m.x, m.y, X, Y);
      if (hid) clue(c, 'corner', 0, 0, [], { ambush: 1.3, snare: 1.3 }); else if (Mind.spacious(L.map)(X, Y) > 0.75) clue(c, 'open', 0, 0, [], { ambush: 0.6, snare: 0.8 });
      let n = 0; const ux = X - m.x, uy = Y - m.y, ul = hyp(ux, uy) || 1; for (const q of L.boxes.values()) { if (q.own) continue; const al = ((q.x - m.x) * ux + (q.y - m.y) * uy) / ul, of = Math.abs((q.x - m.x) * uy - (q.y - m.y) * ux) / ul; if (al > -20 && al < ul + 60 && of < 110) n++; }
      if (n) clue(c, 'snares', 0, 0, [n], { snare: 1 + 0.8 * n }); if (kitOf(t.c).set) clue(c, 'setter', 3, 0, [], { snare: 1.6 });
      const K = keyOf(M, f, false), left = K ? cdLeft(M, f, K, now) : null; c.kuid = K ? K.uid : -1;
      if (K && left !== null && left < 0.4 && t.seen && !f.blind) clue(c, 'keyup', 0, 0, [f.id, K.uid], { snare: 1.6 }); else if (K && left !== null && left > 3) { clue(c, 'cast', 0, 0, [f.id, K.uid, Math.round(now - t.casts[K.cdUid]), K.cooldown], { snare: 0.4 }); }
      if (E.retreat && E.retreat[2] >= 2) clue(c, 'sameway', 0, 0, [E.retreat[2]], { ambush: 1 + 0.5 * (E.retreat[2] - 1), snare: 1.2 });
      c.X = Math.round(X); c.Y = Math.round(Y); c.hid = hid;
    },
    hyps(M, c) { hypo(c, 'real', 0.56); if (!c.alone) hypo(c, 'ambush', 0.2); hypo(c, 'snare', 0.12); hypo(c, 'other', 0.12); trim(c, 4); },
    deny(M, c, f, now, top) {
      if (top === 'ambush') { if (c.hid) return null; for (const g of M.near) if (g !== f && g.seen && hyp(g.x - c.X, g.y - c.Y) < 200) return false; clue(c, 'quiet', 4, 0, [], { ambush: 0.35 }); return true; }
      if (top === 'real') return c.hid ? null : false;
      return c.clues.some((q) => q.c === 'cast' || q.c === 'keyup') ? false : null;
    },
    acts: () => ['go', 'stay', 'probe'],
    play(M, c, f, a, h) {
      const r = edge(M, f), g = net(r), g2 = net(r * gang(M, f)), k = f.t.hp / f.t.max < 0.25 ? 0.25 : 0;
      if (a === 'go') return h === 'real' ? R('run', 'finish', g * 0.6 + k + 0.03) : h === 'ambush' ? R('spring', 'out', g2 - 0.15, g2 - 0.25) : R('snap', 'trade', g - 0.25);
      const lv = leave(M, f);
      if (a === 'stay') return h === 'real' ? R('run', 'wait', -0.04 - k * 0.7 - lv) : R('wait', 'keep', (h === 'ambush' ? 0.05 : 0.02) - lv);
      return h === 'real' ? R('run', 'chase', g * 0.4 + k * 0.6 - lv * 0.5) : h === 'ambush' ? R('expose', 'out', -0.04 - lv * 0.5) : R('burn', 'hit', g * 0.5 - lv * 0.5, -0.03 - lv * 0.5);
    },
    test(M, c, f, now) { c.test = c.top === 'real' ? ['second'] : ['nothing', 4]; c.until = now + 4.5; },
    check(M, c, f, now, v) {
      if (now - v.t < 0.5) return ''; let tr = '';
      if (second(M, c, f, now) || (M.hurtBy && M.hurtBy !== c.who && M.hurtAt > v.t + 0.1 && c.seen0.indexOf(M.hurtBy) < 0)) tr = 'ambush';
      else if (M.helpless && M.hurtBy === c.who && M.hurtAt > v.t) tr = 'snare';
      else if (f && !f.t.alive) tr = 'real';
      if (!tr) return ''; c.truth = tr; return tr === c.top ? 'right' : 'wrong';
    },
    over(M, c, f, now, v) { if (v.act !== 'go') return ''; c.truth = 'real'; return c.top === 'real' ? 'right' : 'wrong'; }      // 追進去了，什麼事都沒有
  },

  // ================================================================ 他是誰
  who: {
    life: 6,
    ok: (M, c, f, now) => !!f && f.t.alive && !f.t.npc && !!f.t.c && now - f.t.t < 2 && !f.t.c.guise,
    clues(M, c, f, now) {
      const t = f.t, L = M.look, E = M.rs.eye[t.id] || {}, me = L.roster[t.id], back = L.mode.respawn || CFG.RESPAWN_TIME;
      if (t.steps > 0) clue(c, 'steps', 1, 0, [], { skin: 0.04, real: 1.5 }, 0.95); else if (t.walked > 20 && !t.c.silent) clue(c, 'nostep', 4, 0, [Math.round(t.walked)], { skin: clamp(Math.pow(t.walked / 30, 3), 1, 50) }, 0.95);
      // 敵方有沒有皮行者、他手上有沒有皮
      let sk = 0, unknown = 0;
      for (const id in L.roster) { const r = L.roster[id]; if (+id === t.id || +id === L.me.id || r.npc) continue; if (!r.c) { unknown++; continue; } if (!r.c.guise) continue; const q = L.tracks.get(+id); if (q && q.seen && q.alive) { sk = Math.max(sk, 1); c.away = true; } else if (q && q.skin) sk = 3; else sk = Math.max(sk, 2); }
      if (c.away) clue(c, 'skinner', 0, 0, [0], { skin: 0.03 }); else if (sk === 3) clue(c, 'skinner', 0, 0, [1], { skin: 3 });
      c.ps = c.away ? 0.01 : sk === 3 ? 0.12 : sk === 2 ? 0.06 : unknown ? 0.04 : 0.004;
      // 同名的人：現在在別的地方，或剛倒下還沒到復活的時間
      if (me) for (const id in L.roster) { const r = L.roster[id]; if (+id === t.id || r.name !== me.name) continue; const q = L.tracks.get(+id), h = M.tm.heard[id]; if (q && q.seen && q.alive) clue(c, 'twin', 0, 0, [1], { skin: 30 }); else if (h && now - h.t < 2 && hyp(h.x - t.x, h.y - t.y) > 200) clue(c, 'twin', 2, now - h.t, [1], { skin: 8 }); else if (q && !q.alive && now - q.t < back) clue(c, 'twin', 0, 0, [0], { skin: 8 }); }
      if (E.idleT && now - E.idleT > 1.2) clue(c, 'idle', 4, 0, [r1(now - E.idleT)], { skin: Math.min(2, 1 + 0.3 * (now - E.idleT)) });
      const sw = Math.max(t.swT, t.shotT); if (sw > t.since) clue(c, 'struck', 0, now - sw, [], { skin: 0.03 });
      c.mate = !M.hostile(t); c.w0 = t.walked;
    },
    hyps(M, c) { hypo(c, 'real', 1 - c.ps - 0.08); hypo(c, 'skin', c.ps); hypo(c, 'other', 0.08); trim(c, 4); },
    deny(M, c, f, now, top) { const t = f.t; if (t.c.silent && !t.steps) return null; if (top === 'real') return t.walked > 20 ? false : null; return t.walked >= 30 || t.steps > 0 ? false : null; },
    acts: () => ['trust', 'test', 'strike'],
    play(M, c, f, a, h) {
      if (a === 'trust') return h === 'real' ? R('pass', 'keep', 0) : R('stab', 'trade', c.mate ? -0.45 : -0.15);
      if (a === 'test') return h === 'real' ? R('pass', 'keep', -0.02) : R('expose', 'hit', 0.08);
      return h === 'real' ? R('pass', 'wait', c.mate ? -0.12 : 0) : R('expose', 'hit', 0.25);
    },
    test(M, c, f, now) { c.test = c.top === 'skin' ? ['sound'] : ['reveal']; c.until = now + 6; },
    check(M, c, f, now, v) {
      if (!M.look.roster[c.who]) { c.truth = 'skin'; return c.top === 'skin' ? 'right' : 'wrong'; }      // 他露餡了：那個化名從名單上消失
      const t = f && f.t; if (!t) return ''; if (t.steps > 0 || Math.max(t.swT, t.shotT) > v.t) { c.truth = 'real'; return c.top === 'real' ? 'right' : 'wrong'; } return '';
    },
    done(M, c, f, now) {
      const T = M.tm, t = f.t; if (c.pick === 'strike' && c.top === 'skin') { if (T.on && c.conf >= 80) { T.fake[t.id] = true; T.at = -1; } return; }      // 八成以上的把握才把看起來像隊友的人當成敵人
      if (c.pick === 'test' && T.on && c.mate && !T.doubt[t.id] && !T.fake[t.id] && M.say('silent', { who: t.id, x: t.x, y: t.y }, now, 4)) T.doubt[t.id] = now;      // 看起來是自己人：問他一句（mind-call.js 原本的做法）
    }
  },

  // ================================================================ 敵隊的計畫
  team: {
    life: 5,
    ok: (M, c, f, now) => M.tm.on && !!M.look.mode.teams && M.reasonHidden(now, 0).all >= 2,
    clues(M, c, f, now) {
      const L = M.look, m = L.me, H = M.reasonHidden(now, 0), S = [], mates = M.knownMates(now); let cx = 0, cy = 0, kn = 0;
      for (const g of M.foes.values()) if (g.t.alive && !g.t.npc) { if (g.t.seen) S.push(g); if (now - g.t.t < 8) { cx += g.t.x; cy += g.t.y; kn++; } }
      if (S.length >= 2) { let sp = 0; for (const a of S) for (const b of S) sp = Math.max(sp, hyp(a.x - b.x, a.y - b.y)); if (sp < 230) clue(c, 'bunch', 0, 0, [S.length], { group: 2.2, pick: 1.2, flank: 0.6, turtle: 0.9 }); else if (sp > 400) clue(c, 'apart', 0, 0, [Math.round(sp)], { group: 0.45, flank: 1.4, pick: 1.1 }); }
      if (H.n) { clue(c, 'miss', 0, 0, [H.n], { flank: 1 + 0.15 * H.n, pick: 1 + 0.1 * H.n, turtle: 1 + 0.1 * H.n }); let n = 0; for (const g of H.list) if (kitOf(g.t.c).sneak >= 0.3) n++; if (n) clue(c, 'sneaky', 3, 0, [n], { flank: 1.25, pick: 1.15 }); }
      const st = L.map.heist && m.team >= 0 ? L.map.heist.stacks : null, his = st ? st[1 - m.team] : null, own = st ? st[m.team] : null;
      if (kn) { cx /= kn; cy /= kn; }
      if (his && kn && hyp(cx - his.x, cy - his.y) < 330 && hyp(cx - m.x, cy - m.y) > 330) clue(c, 'athome', 0, 2, [], { turtle: 2.2, group: 0.7, flank: 0.6 });
      for (const d of L.pods) { const o = L.roster[d[0]]; if (o && o.team !== m.team) { clue(c, 'stage', 0, 0, [], { turtle: 2, group: 0.8 }); break; } }
      if (L.score && m.team >= 0) { const a = L.score[m.team], b = L.score[1 - m.team]; if (b > a + 1) clue(c, 'score', 0, 0, [a, b], { turtle: 1.4, group: 0.9 }); else if (a > b + 1) clue(c, 'score', 0, 0, [a, b], { group: 1.4, pick: 1.2, turtle: 0.6 }); }
      // 有沒有兩個以上的敵人同時盯著一個落單的人
      const all = mates.concat([{ id: m.id, x: m.x, y: m.y }]);
      for (const o of all) { let n = 0; for (const g of S) if (hyp(g.x - o.x, g.y - o.y) < 200) n++; if (n >= 2 && !all.some((q) => q !== o && hyp(q.x - o.x, q.y - o.y) < 220)) { clue(c, 'onone', 0, 0, [n, o.id], { pick: 2.5, group: 1.2 }); break; } }
      // 後面（和敵人大致的方向相反的那一邊）有沒有動靜
      const fa = kn ? Math.atan2(cy - m.y, cx - m.x) : m.aim; c.fa = fa; c.rx = m.x - Math.cos(fa) * 150; c.ry = m.y - Math.sin(fa) * 150;
      for (let i = L.heard.length - 1; i >= 0; i--) { const h = L.heard[i]; if (now - h.t > 3) break; if (M.mateNoise(h, now)) continue; if (Math.abs(adiff(Math.atan2(h.y - m.y, h.x - m.x), fa)) > 1.9 && Math.abs(h.x - m.x) > 40) { clue(c, 'rear', 1, now - h.t, [Math.round(now - h.t)], { flank: 2.2 }); break; } }
      for (const id in M.tm.intel) { const q = M.tm.intel[id]; if (!q.who || now - q.t > 5 || (M.foes.get(q.who) && M.foes.get(q.who).seen)) continue; if (Math.abs(adiff(Math.atan2(q.y - m.y, q.x - m.x), fa)) > 1.9 && hyp(q.x - m.x, q.y - m.y) < 400) { clue(c, 'saidrear', 2, now - q.t, [q.from], { flank: 2.2 }); break; } }
      let def = 0, hunt = 0; for (const id in L.roster) { const r = L.roster[id]; if (!r.c || r.npc || r.team === m.team) continue; const K = kitOf(r.c); if (K.set || r.c.id === 'conductor') def++; else if (K.sneak >= 0.3) hunt++; }
      if (def > hunt) clue(c, 'comp', 3, 0, [1], { turtle: 1.3 }); else if (hunt > def) clue(c, 'comp', 3, 0, [0], { pick: 1.25, flank: 1.2 });
      let us = 1; for (const id in L.roster) { const r = L.roster[id]; if (r.team === m.team && +id !== m.id && !r.npc && !(M.tm.fell[id] && now - M.tm.fell[id] < 3)) us++; }
      c.adv = net(Math.pow(us / Math.max(1, H.seen + H.n), 1.7)); c.seen0 = S.map((g) => g.id); c.own = own ? [own.x, own.y] : null; c.near = false;
    },
    hyps(M, c) { hypo(c, 'group', 0.62); hypo(c, 'pick', 0.11); hypo(c, 'flank', 0.06); hypo(c, 'turtle', 0.12); hypo(c, 'other', 0.09); trim(c, 4); },
    deny(M, c, f, now, top) {
      if (top === 'flank') { if (!inView(M, c.rx, c.ry, 20)) return null; for (const g of M.near) if (g.seen && hyp(g.x - c.rx, g.y - c.ry) < 170) return false; clue(c, 'clearrear', 4, 0, [], { flank: 0.4 }); return true; }
      if (top === 'turtle') { for (const g of M.near) if (g.seen && g.chase && g.d < 300) { clue(c, 'comes', 0, 0, [], { turtle: 0.3, group: 1.3 }); return true; } return M.near.some((g) => g.seen) ? false : null; }
      return c.seen0.length >= 2 ? false : null;
    },
    acts: () => ['together', 'guard', 'push', 'split'],
    play(M, c, f, a, h) {
      const A = c.adv;
      if (a === 'together') return h === 'group' ? R('collapse', 'group', 0.02 + A * 0.15) : h === 'pick' ? R('pickoff', 'group', 0.15) : h === 'flank' ? R('behind', 'turn', 0.03) : R('sit', 'pull', 0);
      if (a === 'guard') return h === 'group' ? R('collapse', 'group', -0.05 + A * 0.1) : h === 'pick' ? R('pickoff', 'guard', 0.05) : h === 'flank' ? R('behind', 'guard', 0.18) : R('sit', 'wait', -0.04);
      if (a === 'push') return h === 'group' ? R('collapse', 'trade', 0.02 + A * 0.3) : h === 'pick' ? R('pickoff', 'trade', A * 0.3) : h === 'flank' ? R('behind', 'out', -0.22 + A * 0.2, -0.12 + A * 0.2) : R('sit', 'trade', -0.15 + A * 0.3);
      return h === 'group' ? R('collapse', 'flee', -0.28) : h === 'pick' ? R('pickoff', 'flee', -0.3) : h === 'flank' ? R('behind', 'turn', -0.1) : R('sit', 'search', 0.05);
    },
    test(M, c, f, now) { c.test = c.top === 'group' ? ['showrear'] : c.top === 'pick' ? ['stayhome'] : ['together']; c.until = now + 6; },
    check(M, c, f, now, v) {
      if (now - v.t < 0.6) return ''; const m = M.look.me, S = []; let tr = '';
      for (const g of M.near) if (g.seen && !g.t.npc) { S.push(g); if (g.d < 350) c.near = true; }
      for (const g of S) if (c.seen0.indexOf(g.id) < 0 && g.d < 260 && Math.abs(adiff(g.ang, c.fa)) > 1.75) tr = 'flank';
      if (!tr && S.length >= 2) { for (const a of S) for (const b of S) if (a !== b && a.d < 330 && hyp(a.x - b.x, a.y - b.y) < 230 && (a.chase || b.chase)) tr = 'group'; }
      if (!tr) return ''; c.truth = tr; return tr === c.top || (tr === 'group' && c.top === 'pick') ? 'right' : 'wrong';
    },
    over(M, c) { if (c.top !== 'turtle') return ''; if (c.near) return ''; c.truth = 'turtle'; return 'right'; }
  },

  // ================================================================ 他怎麼看我
  aware: {
    life: 3,
    ok: (M, c, f, now) => live(f, now, 1.5) && f.on,
    clues(M, c, f, now) {
      const E = M.rs.eye[f.id] || {}, t = f.t, h = M.lastHit[f.id], fought = (M.hurtBy === f.id && now - M.hurtAt < 4) || (!!h && now - h.t < 4), hf = t.hp / t.max;
      c.blind = !!E.blindT; c.hit0 = h ? h.t : -1; c.ult = E.ult || 0; c.d0 = f.d;
      if (fought) clue(c, 'hitme', 0, 0, [], { unaware: 0.03, knows: 2, wary: 1.2 });
      if (E.blindT && now - E.blindT >= 0.3) { const s = now - E.blindT; clue(c, 'turned', 0, 0, [r1(s)], { unaware: Math.min(1.6, 1.15 + 0.15 * s), knows: 0.9 }); if (now - Math.max(t.swT, t.shotT) < 1) clue(c, 'busy', 0, 0, [], { unaware: 1.3 }); }      // 這個遊戲從上面看：背對著我不等於看不到我
      if (E.faced) clue(c, 'faced', 0, 0, [], { unaware: 0.1, knows: 2.5 });
      if (E.inT) { const s = now - E.inT; clue(c, 'inview', 0, 0, [1, r1(s)], { unaware: Math.max(0.12, 0.6 - 0.8 * s), knows: 1.5 }); } else clue(c, 'inview', 0, 0, [0, 0], { unaware: 4, knows: 0.6, wary: 0.5 });
      if (now - M.shotAt < 3) clue(c, 'noise', 0, 0, [1], { unaware: 0.25 }); else if (f.d < 230 && M.moveBits) clue(c, 'noise', 0, 0, [0], { unaware: 0.7 });
      if (E.edgeT && now - E.edgeT > 1.2) clue(c, 'edge', 0, 0, [r1(now - E.edgeT)], { wary: 2.5, unaware: 0.5 });
      for (const k of M.look.me.c.allSkills || []) { if (!k || !(k.ult || k.cooldown >= 20)) continue; const at = M.castAt[k.uid]; if (at !== undefined && now - at < k.cooldown && E.inT && E.inT < at) { clue(c, 'sawult', 0, now - at, [], { wary: 0.2, knows: 1.3 }); break; } }
      if (hf < 0.5 && h && now - h.t < 2) { const K = keyOf(M, f, true); if (K && t.casts[K.cdUid] === undefined) clue(c, 'kept', 0, 0, [], { wary: 1.5 }); }
      c.big = M.ready.some((k) => k.ult || k.cooldown >= 20);
    },
    hyps(M, c) { hypo(c, 'unaware', c.blind ? 0.3 : 0.08); hypo(c, 'knows', c.blind ? 0.4 : 0.58); if (c.big) hypo(c, 'wary', 0.16); hypo(c, 'other', 0.12); trim(c, 4); },
    deny(M, c, f, now, top) { const E = M.rs.eye[f.id] || {}; if (top === 'unaware') return E.inT ? false : null; if (top === 'wary') return c.clues.some((q) => q.c === 'sawult' || q.c === 'edge') ? false : null; return f.d < 200 ? false : null; },
    acts: (M, c) => (c.big ? ['jump', 'normal', 'feint'] : ['jump', 'normal']),
    play(M, c, f, a, h) {
      const g = net(edge(M, f));
      if (a === 'jump') return h === 'unaware' ? R('none', 'hit', g + 0.2, g + 0.15) : h === 'knows' ? R('turn', 'trade', g - 0.05) : R('dodge', 'wait', g - 0.15);
      if (a === 'normal') return h === 'unaware' ? R('none', 'hit', g + 0.05) : h === 'knows' ? R('turn', 'hit', g) : R('back', 'wait', g - 0.03);
      return h === 'unaware' ? R('turn', 'hit', g - 0.08) : h === 'knows' ? R('turn', 'hit', g - 0.02) : R('burn', 'follow', g + 0.1, g);
    },
    test(M, c, f, now) { c.test = c.top === 'unaware' ? ['turns'] : c.top === 'wary' ? ['stand'] : ['stillback']; c.until = now + 3; },
    check(M, c, f, now, v) {
      if (!f || !f.seen || now - v.t < 0.3) return ''; const h = M.lastHit[f.id], hit = !!h && h.t > c.hit0 && h.t > v.t, E = M.rs.eye[f.id] || {}; let tr = '';
      if (hit && E.blindT && E.blindT < v.t) tr = 'unaware';                                      // 我打到他的時候他還背對著我
      else if ((M.hurtBy === f.id && M.hurtAt > v.t) || (c.blind && !f.blind && !hit && now - v.t > 0.5)) tr = 'knows';      // 他先轉過來、先打到我
      else if (c.top === 'wary' && c.ult && f.d < c.ult - 10 && now - v.t > 0.8) tr = 'knows';     // 我走進大招的距離，他沒有退
      else if (c.top === 'wary' && c.ult && f.away && f.d > c.d0 + 30) tr = 'wary';
      if (!tr) return ''; c.truth = tr; return tr === c.top ? 'right' : 'wrong';
    }
  }
};

Object.assign(module.exports, { CASES, TEMPER, SRC_W, SRC_T, HUSH, HW, HH, clue, lean, hypo, trim, edge, keyOf, kitOf, weight, net });      // 用 assign：mind.js、mind-reason.js 和這個檔案互相載入，誰先載入都拿得到
