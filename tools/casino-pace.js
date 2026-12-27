'use strict';
/*
 * PIXEL ARENA - 模擬一般玩家升到每一級平均要多久（V0.56 第 6 批）：node tools/casino-pace.js [幾個人，預設 3000] [最多玩幾小時，預設 40]
 *
 * 一般玩家的假設（都寫在 PLAN，想換打法就改這裡）：
 *   從大門走到櫃檯註冊、再走到硬幣廳 40 秒。只玩自己那一級以內的、最近的玩法，一次玩 8～20 局，換桌走 15 秒。
 *   每次押身上的 12%（至少最低下注、最多等級上限），押在賭場優勢最小的那種格子上。賭桌一局的時間照伺服器的倒數，自己押好就按「不用等了」，所以比 15 秒短。
 *   輸光了就走回大門（60 秒）重新進場，拿新的一份籌碼；信用和等級都還在，所以不用再註冊。
 * 印三種身分：一般角色 200 籌碼、樂團指揮 500、巫妖 1,000。
 */
const G = require('../shared/gamble.js');
const N = +process.argv[2] || 3000, HOURS = +process.argv[3] || 40, rnd = Math.random;
// 玩法：[等級, 最低, 一局幾秒, 一局拿回幾倍（含本金）]
const even = (p, back0) => () => { const r = rnd(); return r < p ? 2 : back0 && r < p + back0 ? 0.5 : 0; };
const PLAN = [
  { id: '大小', lv: 1, min: 5, sec: 12, back: even(105 / 216) }, { id: '迷你輪盤', lv: 1, min: 5, sec: 9, back: even(6 / 13) }, { id: '老虎機', lv: 1, min: 5, sec: 2.6, max: 50, back: () => G.slotBack(G.slotSpin(rnd)) }, { id: '倍率轉盤', lv: 1, min: 5, sec: 15, back: even(24 / 54) },
  { id: '黑傑克', lv: 2, min: 10, sec: 22, back: () => { const r = rnd(); return r < 0.045 ? 2.5 : r < 0.425 ? 2 : r < 0.51 ? 1 : 0; } }, { id: '美式輪盤', lv: 2, min: 10, sec: 14, back: even(18 / 38) },
  { id: '賽馬', lv: 3, min: 20, sec: 180, back: () => (rnd() < 0.3 ? 3 : 0) }, { id: '法式輪盤', lv: 4, min: 50, sec: 15, back: even(18 / 37, 1 / 37) }
];
function person(start) {
  let t = 40, chips = start - 50, credit = 0, lv = 1, bust = 0, first = -1; const at = [0, 40]; let g = null, left = 0, streak = 0;
  while (t < HOURS * 3600 && lv < 10) {
    if (!g || left-- <= 0 || chips < g.min) { const l = PLAN.filter((q) => q.lv <= lv && q.min <= chips && (lv < 3 || q.lv > 1 || rnd() < 0.3)); if (!l.length) { bust++; if (first < 0) first = lv; t += 60; chips = start; g = null; continue; } g = l[Math.floor(rnd() * l.length)]; left = g.id === '老虎機' ? 25 + rnd() * 40 : g.id === '賽馬' ? 1 : 8 + rnd() * 12; t += 15; }
    let bet = Math.max(g.min, Math.min(G.cap(lv), chips, Math.floor(chips * 0.12))); if (g.max) bet = [50, 20, 5].find((q) => q <= Math.max(5, bet)); chips -= bet; chips += Math.floor(bet * g.back()); credit += bet; t += g.sec; void streak;
    while (lv < 10 && credit >= G.TIERS[lv + 1].credit) { lv++; at[lv] = t; }
  } return { at, bust, first };
}
const med = (l) => { l.sort((a, b) => a - b); return l.length ? l[Math.floor(l.length / 2)] : NaN; }, show = (s) => (Number.isNaN(s) ? '—' : s < 5400 ? (s / 60).toFixed(0) + ' 分' : (s / 3600).toFixed(1) + ' 小時');
function group(start, name) {
  const P = Array.from({ length: N }, () => person(start)), early = P.filter((p) => p.first === 1).length / N; console.log('\n' + name + '（進場 ' + start + ' 籌碼）　第一次進場就在生鐵輸光：' + (early * 100).toFixed(0) + '%　平均重新進場 ' + (P.reduce((a, p) => a + p.bust, 0) / N).toFixed(1) + ' 次');
  const out = []; for (let k = 2; k <= 10; k++) { const l = P.map((p) => p.at[k]).filter((v) => v !== undefined); if (!l.length) { out.push(G.tierName(k) + '：沒有人'); continue; } out.push(G.tierName(k) + '：平均 ' + show(l.reduce((a, b) => a + b, 0) / l.length) + '、一半的人 ' + show(med(l)) + ' 內' + (l.length < N ? '（' + (l.length / N * 100).toFixed(0) + '% 的人 ' + HOURS + ' 小時內到得了）' : '')); } console.log('  ' + out.join('\n  ')); return { early, P };
}
module.exports = { person, PLAN };
if (require.main === module) { console.log(N + ' 個模擬玩家，最多玩 ' + HOURS + ' 小時'); group(G.RULES.start.other, '一般角色'); group(G.RULES.start.conductor, '樂團指揮'); group(G.RULES.start.lich, '巫妖'); }
