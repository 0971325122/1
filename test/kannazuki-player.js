'use strict';
/*
 * PIXEL ARENA - 劇本《神無月》測試用的假玩家（test/v70-kannazuki.js 用）：在 test/story-player.js 的 View 上面多一層，照畫面上的提示去做。
 * 看的是伺服器送給自己的那一份 sy（和畫面上看得到的一樣）；選項照字去對話裡找是哪一種姿態。
 *   play(at, o) → g（g.a 是玩家）。o: { pick: 姿態的先後（預設 own、even）, lot: 第幾支或 'right', idle 什麼都不做, deaf 該回應的都不回應, meek 不出手, docs 帶著哪些文件, roam: [[x, y, 按幾下 F]…] 自由的時候去哪裡, meat／leave 兩個岔路 }
 */
const CFG = require('../shared/config.js');
const SH = require('../shared/shrine.js');
const TX = require('../server/story-kannazuki-text.js');
const P = require('./story-player.js');
const IN = CFG.IN, T = CFG.TILE, S = SH.SPOT;

const STANCE = {};
for (const k in TX.D) for (const q of TX.D[k]) for (const a of q.a) STANCE[a[1]] = a[0];
for (const q of TX.DEER) for (const a of q.a) STANCE[a[1]] = a[0];
const bare = t => t.replace(/^〔[^〕]+〕/, '');

function brain(v, o) {
  v.o = o = Object.assign({ pick: ['own', 'even', 'ok', 'sway'], lot: 'right', read: false, meat: false, leave: true }, o); v.sus = []; v.chosen = []; v.rang = 0; v.beatSent = 0; v.room2 = 0; let roam = 0, lastOp = 0;
  const near = (x, y, r) => Math.hypot(v.p.x - x, v.p.y - y) < r, at = (q, r) => near(q[0] * T, q[1] * T, r), tap = (bit, x, y) => { const tick = v.room.tick; v.input(tick % 12 < 3 ? bit : 0, Math.atan2(y - v.p.y, x - v.p.x)); };
  const got = v.got.bind(v); v.got = m => { const was = v.sy && v.sy.kz; got(m); if (m.e) for (const e of m.e) if (e[0] === 'sy' && e[2] === 'kz') { if (e[3] === 'sus') v.sus.push([e[4], e[5], e[6], v.sy.sc]); if (e[3] === 'ring' && e[6] === 0) v.rang++; } const k = v.sy && v.sy.kz; if (k && k.rg && !(was && was.rg)) v.rang = 0; };
  v.act = () => {
    const s = v.sy, room = v.room, tick = room.tick, st = room.story; if (!s || o.idle) { v.input(0); return; }
    const k = s.kz || {}, seals0 = (k.ob || []).some(q => q[1] === 'seal');
    if (s.op) {
      if (s.op[0] !== lastOp && tick % 10 === 0) { const L = s.op[2].map(q => bare(q[0])), lot = Object.values(TX.LOTS).find(q => q.opts[0] === L[0] && q.opts.length === L.length && q.opts.every((t, i) => t === L[i])); let i = -1; if (lot) i = o.lot === 'right' ? lot.right : o.lot; else for (const w of o.pick) { i = L.findIndex(t => STANCE[t] === w); if (i >= 0) break; } if (i < 0) i = 0; v.chosen.push(lot ? 'lot' : STANCE[L[i]]); lastOp = s.op[0]; st.onMessage(v.p, ['pick', s.op[0], i]); }
      v.input(0); return;
    }
    if (k.film) { if (tick % 30 === 0) st.onMessage(v.p, ['skip']); v.input(0); return; }
    if (s.dc) { if (tick % 20 === 0) st.onMessage(v.p, ['close']); v.input(0); return; }
    if (s.ln && s.lk) { if (tick % 12 === 0) st.onMessage(v.p, ['next', s.ln[0]]); v.input(0); return; }
    if (s.lk || s.wk || (s.bg && s.bg[0] >= 1)) { v.input(0); return; }
    if (seals0 && s.ln) { const q = [30.6, 41.6]; if (!at(q, 12)) v.go(q[0] * T, q[1] * T); else v.input(0); return; }
    if (k.rg && !o.deaf) { if (v.rang >= 2) { v.input(0); return; } if (!at(S.suzu, 70)) v.go(S.suzu[0] * T, (S.suzu[1] - 2) * T); else if (tick - v.room2 > 50) { v.room2 = tick; v.input(IN.SKILL, Math.atan2(S.suzu[1] * T - v.p.y, S.suzu[0] * T - v.p.x)); } else v.input(0); return; }
    if (k.be && !o.deaf && v.beatSent !== k.be[0]) { v.beatSent = k.be[0]; st.onMessage(v.p, ['beat', k.be[0], 0]); }
    if (k.kg || /神樂殿/.test(s.nt || '') || (s.go && s.sc === 'kz4' && s.go.length)) { const q = [46.4, 51]; if (!at(q, 8)) v.go(q[0] * T, q[1] * T); else v.input(0); return; }
    const foes = []; for (const a of st.actors.values()) if (a.foe2 && a.p.alive && Math.hypot(a.p.x - v.p.x, a.p.y - v.p.y) < (k.hp ? 400 : 200)) foes.push(a.p);
    if (foes.length && !o.meek && (k.hp || s.sc === 'kz3b')) {
      foes.sort((a, b) => Math.hypot(a.x - v.p.x, a.y - v.p.y) - Math.hypot(b.x - v.p.x, b.y - v.p.y)); const q = foes[0], d = Math.hypot(q.x - v.p.x, q.y - v.p.y), a = Math.atan2(q.y - v.p.y, q.x - v.p.x), los = room.map.lineOfSight(v.p.x, v.p.y, q.x, q.y);
      const th = [S.throne[0] * T, (S.throne[1] + 3) * T]; if (!los || d > 135) { if (near(th[0], th[1], 120) && d > 60) { v.go(q.x, q.y, 0); } else v.go(q.x, q.y); return; }
      v.input((tick % 4 < 2 ? IN.FIRE : 0) | (d < 54 ? v.dirBits(a + Math.PI) : (d > 105 ? v.dirBits(a) : v.dirBits(a + (tick % 240 < 120 ? 1.5 : -1.5)))), a); return;
    }
    const mik = st.body('miko'), her = mik && mik.alive ? Math.hypot(mik.x - v.p.x, mik.y - v.p.y) : 999;
    const fix = (s.pr || []).filter(q => /^fix/.test(q[0])); if (fix.length || (s.cd && k.mu && !(k.ob || []).some(q => q[1] === 'seal'))) { const L = fix.map(q => [q[1], q[2], 0]).concat((k.mu || []).map(q => [q[0], q[1], 1])).sort((a, b) => Math.hypot(a[0] - v.p.x, a[1] - v.p.y) - Math.hypot(b[0] - v.p.x, b[1] - v.p.y)); const q = L.find(z => v.goal && z[0] === v.goal[0] && z[1] === v.goal[1]) || L[0]; v.goal = q; /* 挑定一個就做完再換，不然會在兩個一樣遠的中間來回走 */ if (near(q[0], q[1], q[2] ? 40 : 18)) { if (q[2]) tap(IN.SKILL3, q[0], q[1]); else if (tick % 10 === 0) room.onUse(v.p); } else v.go(q[0], q[1]); if (near(q[0], q[1], 18) && !q[2]) v.input(0); return; }
    if (k.mu && k.mu.length && her > 230) { const q = k.mu[0]; if (near(q[0], q[1], 40)) tap(IN.SKILL3, q[0], q[1]); else v.go(q[0], q[1]); return; }
    const seals = (k.ob || []).filter(q => q[1] === 'seal');
    if (seals.length && o.leave && v.leaving !== false) {
      const q = seals.find(z => !z[4]); if (q) { if (near(q[2], q[3], 40)) tap(IN.SKILL2, q[2], q[3]); else v.go(q[2], q[3]); } else v.go(33 * T, 69 * T); return;
    }
    if (o.help && o.help(v, k, s, { near, at, tap })) return;
    if (o.meat) { const q = (s.pr || []).find(z => z[4] === '吃掉'); if (q) { if (near(q[1], q[2], 14)) { if (tick % 10 === 0) room.onUse(v.p); v.input(0); } else v.go(q[1], q[2]); return; } }
    if (o.roam && roam < o.roam.length && k.k && !/走過來/.test(s.nt || '')) { const q = o.roam[roam]; if (at(q, 14)) { if (q[2]) { if (tick % 15 === 0) room.onUse(v.p); q[2]--; } else roam++; v.input(0); } else v.go(q[0] * T, q[1] * T); return; }
    const home = [S.throne[0] - 1.6, S.throne[1] + 1.6], wait = (s.pr || []).find(q => q[0] === 'throne'); if (!at(home, 12)) { v.go(home[0] * T, home[1] * T); return; }
    v.input(0); if (wait && tick % 20 === 0 && !o.stay) room.onUse(v.p);
  };
  return v;
}
function play(at, o) { const g = P.start(1, at, { story: { script: 'kannazuki', docs: (o && o.docs) || [] } }); brain(g.a, o || {}); return g; }
module.exports = { play, brain, STANCE, tick: P.tick, until: P.until, wait: P.wait };
