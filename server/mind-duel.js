'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：近戰對近戰的節奏（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 兩個人都拿近戰武器的時候，勝負在節奏：誰先打到、打到之後把人推出去多遠、自己還沒好的時候退不退得開。
 * 這裡把接下來 1.5 秒推演一遍：我有九種打法（還沒好的時候 進／等／退 × 好了的時候 進／等／退），他有兩種（一直追上來、站在原地等），
 * 只看兩個人之間的距離，把揮擊的前搖、判定、冷卻、擊退、硬直、走路和衝刺的速度都算進去，得到「現在靠近、站住、退開」各值多少。
 * 走位（mind-move.js）拿這三個數字去比每一種走法。
 */
const CFG = require('../shared/config.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, DX, DY } = require('./mind.js');

const FL = CFG.FL, PR = CFG.PLAYER_R, P = Mind.prototype;
const H = 1 / 30, N = 45, DECAY = Math.exp(-CFG.KNOCKBACK_DECAY * H), FLINCH = CFG.FLINCH_TIME || 0.14, FM = CFG.FLINCH_MULT || 0.55, RUN = CFG.SPRINT_MULT;

/*
 * 推演一次。q = 開始的樣子（下面 spar() 填的）；cool、rdy = 我還沒好／好了的時候往哪裡走（1 靠近、0 站住、−1 退開）；chaser = 他會不會一直追。
 * 回傳我打掉他幾成 × wG − 他打掉我幾成 × wR
 */
function bout(q, cool, rdy, chaser) {
  let d = q.d, ra = q.ra, rh = q.rh, sa = q.sa, sh = q.sh, ha = q.ha, hh = q.hh, ka = 0, kh = 0, fa = q.fa, fh = q.fh, rear = q.rear, st = q.st, mine = q.hpe, his = q.hp, v = 0, t = 0;
  for (let i = 0; i < N; i++, t += H) {
    const still = t < q.still, go = ra > 0.03 ? cool : rdy, run = q.run && st > 6 && sa < 0 && (go < 0 ? d < q.RH + 40 : d > q.RA + 24);
    let va = go * q.spA * (run && go ? RUN : 1) * (sa >= 0 ? q.smA : 1) * (t < fa ? FM : 1), vh = 0; if (t < q.lockA) va = 0; if (run && go) st -= 1.2;
    if (va < 0 && rear <= 0) va = 0;
    if (chaser && !still && d > q.RH * 0.7) vh = q.spH * (d > 50 && sh < 0 ? RUN : 1) * (sh >= 0 ? q.smH : 1) * (t < fh ? FM : 1);
    d += (ka + kh - va - vh) * H; rear += (va - ka) * H; ka *= DECAY; kh *= DECAY; if (d < 9) d = 9;
    // 出手：揮下去到打到要一點時間，看的是「那時候」的距離
    if (sa < 0 && ra <= 0 && t >= q.lockA && !q.wall && d - (go * q.spA * q.smA + vh) * (q.wuA + q.acA * 0.3) <= q.RA - 2) { sa = 0; ra = q.cdA; ha = 0; }
    if (sh < 0 && rh <= 0 && !still && q.dmH && d <= q.RH) { sh = 0; rh = q.cdH; hh = 0; }
    if (sa >= 0) { sa += H; if (!ha && sa >= q.wuA && sa <= q.wuA + q.acA + 0.02 && d <= q.RA) { ha = 1; v += q.wG * Math.min(1, q.dmA / q.val) * (1 - t * 0.12); mine -= q.dmA; if (mine <= 0) return v + 0.4 * q.wG; kh += q.kbA; fh = t + FLINCH; } if (sa > q.wuA + q.acA + 0.03) sa = -1; }
    if (sh >= 0) { if (still) sh = -1; else { sh += H; if (!hh && sh >= q.wuH && sh <= q.wuH + q.acH + 0.02 && d <= q.RH) { hh = 1; v -= q.wR * Math.min(1, q.dmH / q.hp) * (1 - t * 0.12); his -= q.dmH; if (his <= 0) return v - 0.4 * q.wR; ka += q.kbH; fa = t + FLINCH; } if (sh > q.wuH + q.acH + 0.03) sh = -1; } }
    ra -= H; rh -= H;
  }
  return v;
}

const Q = {}, V3 = [0, 0, 0];
// 現在靠近、站住、退開各值多少：回傳 [退開, 站住, 靠近]（不是近戰對近戰就回傳 null）
P.spar = function (now, f) {
  const a = this.arm, b = f.arm, m = this.look.me, pl = this.plan, t = f.t;
  if (a.w.heft || b.w.heft) return null;                                 // V0.45：大劍要舉 0.9 秒，不是一來一往的節奏，照走位那一套算
  if (a.gun || b.gun || this.unarmed || this.mounted || a.circle || f.d > 130 || !f.los) return null;
  const q = Q, wall = this.walled(f, now), armless = t.armless && !b.bash, beats = f.near.some((n) => n.beats);
  q.d = f.d; q.RA = a.R; q.wuA = a.wu; q.acA = a.act || 0.06; q.cdA = a.cd; q.dmA = a.dmg; q.spA = this.spd; q.smA = a.bash ? 1 : (a.w.swingMoveMult || 1); q.kbA = heavy(t) ? 0 : a.kb * CFG.KNOCKBACK_DECAY;
  q.RH = b.R; q.wuH = b.wu; q.acH = b.act || 0.06; q.cdH = b.cd; q.dmH = armless || beats ? 0 : b.dmg; q.spH = f.sp; q.smH = b.bash ? 1 : (b.w.swingMoveMult || 1); q.kbH = m.c.resist && m.c.resist.knockback === 0 ? 0 : b.kb * CFG.KNOCKBACK_DECAY;
  q.ra = Math.max(0, this.atkAt - now); q.rh = f.ready; q.wall = wall; q.still = f.still;
  const s0 = now - this.swAt, s1 = now - t.swT;
  q.sa = s0 < a.wu + q.acA + 0.03 ? s0 : -1; q.ha = this.lastHit[f.id] && this.lastHit[f.id].t >= this.swAt ? 1 : 0; q.sh = s1 < b.wu + q.acH + 0.03 ? s1 : -1; q.hh = this.hurtBy === f.id && this.hurtAt >= t.swT ? 1 : 0;
  q.fa = (m.fl & FL.FLINCH) ? 0.07 : 0; q.fh = (t.fl & FL.FLINCH) ? 0.05 : 0; q.lockA = Math.max(0, this.lockTo - now);
  q.hp = m.hp + Math.min(m.hp, this.look.hud.ar || 0) * 0.8; if (m.c.plating && !Book.magicArm(t)) q.hp /= 1 - m.c.plating.taken; q.hpe = f.hpe; q.val = f.val; q.run = this.canRun && !this.look.hud.ex; q.st = this.st; q.wG = Math.max(0.1, pl.wG); q.wR = pl.wR;
  // 後面還有多少地方可以退：退開的三個方向裡最空的那一個
  const map = this.look.map, back = Math.round(Math.atan2(m.y - f.y, m.x - f.x) / (Math.PI / 4)); let rear = 0;
  for (let k = -1; k <= 1; k++) { const i = ((back + k) % 8 + 8) % 8 + 1; let x = m.x, y = m.y, go = 0; for (let j = 0; j < 6; j++) { const r = map.moveCircle(x, y, DX[i] * 16, DY[i] * 16, PR), g = hyp(r.x - x, r.y - y); x = r.x; y = r.y; if (g < 6) break; go += g * (k ? 0.75 : 1); } if (go > rear) rear = go; }
  q.rear = rear;
  // 打一下就退、好了再進（打法資料的 dart）：退到他剛好搆不到的地方等下一次好，他追進來的那一刻先打到他、把他推開，他那一下就落空。
  // 只在武器搆得到的距離和他差不多的時候划算：他比我長的話，退開只會被他白打
  if (Book.of(m.c).dart && a.R >= b.R - 3 && !heavy(t) && !wall) {
    const g = q.still > q.ra + 0.1 ? 2 : q.ra > 0.05 ? (rear > 0 ? 0 : 1) : f.chase && f.d > a.R + 14 ? 1 : 2; V3[0] = V3[1] = V3[2] = 0; V3[g] = 0.5; return V3;
  }
  const follow = f.chase || f.wake ? 0.85 : f.away ? 0.25 : 0.15 + 0.75 * f.push;
  V3[0] = V3[1] = V3[2] = -9;
  for (let c = -1; c <= 1; c++) for (let r = -1; r <= 1; r++) {
    const v = bout(q, c, r, true) * follow + bout(q, c, r, false) * (1 - follow), now0 = q.ra > 0.03 ? c : r; if (v > V3[now0 + 1]) V3[now0 + 1] = v;
  }
  return V3;
};
const heavy = (t) => !!(t.c.resist && t.c.resist.knockback === 0);
// 走這條路算靠近多少、退開多少（−1 ~ 1），照推演的三個數字內插
P.sparAt = function (f, x, y, sp, t) {
  const m = this.look.me, r = clamp((f.d - hyp(x - f.x, y - f.y)) / Math.max(4, sp * t), -1, 1), V = this.sparV; return r >= 0 ? V[1] + (V[2] - V[1]) * r : V[1] + (V[0] - V[1]) * -r;
};
