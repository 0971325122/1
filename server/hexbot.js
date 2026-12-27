'use strict';
/*
 * PIXEL ARENA V0.16 - 電腦對手怎麼用「瞄準 → 畫法陣 → 射擊」的武器（魔彈射手的魔彈；手上的武器有 circle 就走這裡，不看角色 id）
 *
 * 和真人用同一套規則、同一種輸入（按鍵＋準心離身體的角度和距離），也有一樣的限制：
 *   - 身體站定不動，只有「視線」（eye）會飛；飛得多快照難度，飛到目標進了畫面才打得到。
 *   - 瞄準的時候看不到身邊：有人走近只會「聽到腳步聲」（C.near 以內），過一段反應時間才知道要離開。
 *   - 被契約詛咒時只打「愛人」；六發用完還沒殺死，拖一陣子之後開第七槍、重新來過。
 *
 * think(bot, now) 回傳 { bits, move, sprint, aim, aimD, turn }：
 *   move／sprint 和 bots.js 的 fight() 一樣；turn = true 時準心照難度慢慢轉過去（看得到身邊的人時），否則直接就是那一點（視線在遠處，準心就是視線）。
 * 這個檔案只有電腦對手用，伺服器本身的規則在 marksman.js。
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');

const IN = CFG.IN, DT = CFG.DT, PR = CFG.PLAYER_R;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const D2R = Math.PI / 180;
// 照難度：視線飛多快（px/秒）、下一發好了之後再等多久才畫（秒，上限）、按著法陣多久才放開、聽到腳步聲多久才反應
const SKILL = {
  easy: { fly: 260, wait: 1.6, hold: 0.45, hear: 1.1 },
  normal: { fly: 420, wait: 0.8, hold: 0.28, hear: 0.6 },
  hard: { fly: 640, wait: 0.3, hold: 0.16, hear: 0.3 }
};

function fresh() { return { z: null, ex: 0, ey: 0, id: 0, qx: 0, qy: 0, vx: 0, vy: 0, plan: null, next: 0, heard: 0, fled: 0, moveUntil: 0, last: 0, pickAt: 0, enterAt: 0, n: -1 }; }
function gauss(rnd) { return Math.sqrt(-2 * Math.log(1 - rnd() * 0.999)) * Math.cos(rnd() * Math.PI * 2); }
function foe(room, p, q) { return q !== p && q.alive && !q.gone && !room.ally(p, q); }

// 打誰：詛咒中 = 愛人（他倒下了就等他回來）；不然挑近的、血少的
function pick(bot, now) {
  const p = bot.p, room = bot.room, t = p.pt;
  if (t && t.st === 1) { const q = room.byId.get(t.id); return q && q.sid === t.sid && foe(room, p, q) ? q : null; }
  let best = null, bs = Infinity;
  for (const q of room.players.values()) {
    if (!foe(room, p, q) || q.air) continue;
    const s = Math.hypot(q.x - p.x, q.y - p.y) * 0.5 + room.hpSeen(p, q) + (now < q.invulnUntil ? 400 : 0) - (q.id === bot.hx.id ? 60 : 0);
    if (s < bs) { bs = s; best = q; }
  }
  return best;
}
function nearest(bot) {
  const p = bot.p, room = bot.room;
  let best = null, bd = Infinity;
  for (const q of room.players.values()) { if (!foe(room, p, q) || q.air) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
  return best ? { q: best, d: bd } : null;
}
// 目標過 t 秒大概走到哪裡（撞牆就停在牆前）
function ahead(bot, q, vx, vy, t) {
  const map = bot.room.map, sp = Math.hypot(vx, vy), k = bot.L.lead;
  let x = q.x, y = q.y;
  if (sp < 12) return { x, y };
  for (let left = sp * t * k; left > 0; left -= 8) {
    const s = Math.min(8, left), nx = x + vx / sp * s, ny = y + vy / sp * s;
    if (map.circleBlocked(nx, ny, PR)) break;
    x = nx; y = ny;
  }
  return { x, y };
}
// 法陣畫在哪裡、朝哪個方向：沿著目標走路的方向射（他繼續走也打得到）最好；要離目標幾十 px、中間沒有牆；路上多一個敵人加分
function plan(bot, q, vx, vy) {
  const p = bot.p, room = bot.room, map = room.map, C = WEAPONS[p.w].circle, S = SKILL[bot.L.id] || SKILL.normal;
  const at = ahead(bot, q, vx, vy, C.windup + S.hold), go = Math.hypot(vx, vy) > 20 ? Math.atan2(vy, vx) : null, off = bot.rnd() * Math.PI;
  let best = null, bs = -1e9;
  const tryOne = (a, bonus) => {
    const ux = Math.cos(a), uy = Math.sin(a);
    for (const d of [64, 46, 90, 30]) {
      const x = at.x - ux * d, y = at.y - uy * d;
      if (map.circleBlocked(x, y, C.hitRadius + 1) || !map.lineOfSight(x, y, at.x, at.y)) continue;
      let s = bonus + bot.rnd() * 0.5;
      for (const o of room.players.values()) {
        if (o === q || !foe(room, p, o)) continue;
        const dx = o.x - x, dy = o.y - y, f = dx * ux + dy * uy;
        if (f > 0 && f < 260 && Math.abs(dx * uy - dy * ux) < 10) s += 0.6;
      }
      if (s > bs) { bs = s; best = { x, y, ang: a }; }
      break;
    }
  };
  if (go !== null) { tryOne(go, 1.6); tryOne(go + Math.PI, 1.4); }
  for (let i = 0; i < 8; i++) tryOne(off + i * Math.PI / 4, 0);
  if (!best) return null;
  best.ang += gauss(bot.rnd) * bot.L.aimErr * 0.4 * D2R;
  return best;
}
function polar(p, x, y) { return { aim: Math.atan2(y - p.y, x - p.x), aimD: Math.hypot(x - p.x, y - p.y) }; }

function think(bot, now) {
  const p = bot.p, room = bot.room, L = bot.L, S = SKILL[L.id] || SKILL.normal, C = WEAPONS[p.w].circle, map = room.map;
  const h = bot.hx || (bot.hx = fresh()), z = p.mz, still = { bits: 0, move: null, sprint: false, aim: bot.aim, aimD: bot.aimD };
  if (p.mc || p.md || p.grabbedBy || p.fs || p.air || p.dash || p.pin || p.charm || now < p.stunUntil) { h.plan = null; return still; }

  // ---- 目標與他走的速度
  if (now >= h.pickAt) {
    h.pickAt = now + 0.4;
    const q = pick(bot, now), id = q ? q.id : 0;
    if (id !== h.id) { h.id = id; h.vx = h.vy = 0; if (q) { h.qx = q.x; h.qy = q.y; } }
  }
  let q = h.id ? room.byId.get(h.id) : null;
  if (q && !foe(room, p, q)) q = null;
  if (q) {
    const vx = (q.x - h.qx) / DT, vy = (q.y - h.qy) / DT;
    if (Math.hypot(vx, vy) < 400) { h.vx += (vx - h.vx) * 0.3; h.vy += (vy - h.vy) * 0.3; }      // 瞬移、復活的那一下不算
    h.qx = q.x; h.qy = q.y;
  }
  const open = room.mode.skills !== false && room.pactOpen(p) && !p.fear && !p.mute && !p.nl;
  const ready = (i) => { const k = room.cOf(p)[i]; return open && k && now >= p.ccd[k.cdUid !== undefined ? k.cdUid : k.uid] && now >= p.lockUntil && !(bot.prevBits & SLOT_BITS[i]) ? k : null; };
  const cursed = !!p.pt && p.pt.st === 1, spent = cursed && p.pt.n >= p.chr.pact.shots;
  if (!spent) h.last = 0; else if (!h.last) h.last = now + 3 + bot.rnd() * 5;                         // 六發用完：拖一陣子才開第七槍

  // ================================================================ 瞄準中
  if (z) {
    if (h.z !== z) { h.z = z; h.ex = p.x; h.ey = p.y; h.plan = null; h.heard = 0; h.n = p.pt ? p.pt.n : 0; h.next = now + bot.rnd() * S.wait; }
    const hit = now < bot.alertUntil, near = nearest(bot);
    // 有人走到身邊（腳步聲）、或被打了：過一下才反應
    const close = near && (near.d <= C.near || (hit && near.d < 240));
    if (!close) h.heard = 0; else if (!h.heard) h.heard = now + S.hear * (0.6 + bot.rnd() * 0.8);
    const danger = close && now >= h.heard;
    if (danger && z.ph !== 3) {
      // 還有一點距離、下一發好了：直接在自己前面畫一個，對著衝過來的人打；來不及就離開瞄準逃跑
      if (z.ph === 1 && !(near.d > 80 && now >= p.nextFire[p.w] && !spent)) { h.fled = 0; return { bits: bot.prevBits & IN.ALT ? 0 : IN.ALT, move: null, sprint: false, aim: bot.aim, aimD: bot.aimD }; }
      if (z.ph === 1) { q = near.q; h.id = q.id; h.pickAt = now + 1; h.vx = h.vy = 0; h.qx = q.x; h.qy = q.y; h.next = 0; }
    }
    if (z.ph === 2) {                                      // 按著、把準心拖向要射的方向，過一下放開
      const o = h.plan || { x: z.x, y: z.y, ang: z.ang, t: now }, k = polar(p, o.x + Math.cos(o.ang) * 44, o.y + Math.sin(o.ang) * 44);
      return { bits: now - o.t >= S.hold ? 0 : IN.FIRE, move: null, sprint: false, aim: k.aim, aimD: k.aimD };
    }
    // 視線飛向目標（前搖時也可以先看下一個地方）
    if (q) {
      const dx = q.x - h.ex, dy = q.y - h.ey, d = Math.hypot(dx, dy), s = Math.min(d, S.fly * DT);
      if (d > 0.01) { h.ex += dx / d * s; h.ey += dy / d * s; }
    }
    const eye = polar(p, h.ex, h.ey), out = { bits: 0, move: null, sprint: false, aim: eye.aim, aimD: eye.aimD };
    if (z.ph === 3) return out;
    const sees = q && Math.abs(q.x - h.ex) < CFG.VIEW_W / 2 - 20 && Math.abs(q.y - h.ey) < CFG.VIEW_H / 2 - 10;
    if (sees && now >= q.invulnUntil && Math.hypot(q.x - h.ex, q.y - h.ey) < 70) {
      const r = bot.skillOk ? skillAt(bot, q, h, ready, now) : null;
      if (r) return r;
      if (z.arm && now >= p.nextFire[p.w] && now >= h.next && !(bot.prevBits & IN.FIRE) && (!spent || now >= h.last)) {
        const o = plan(bot, q, h.vx, h.vy);
        if (o) {
          h.plan = o; o.t = now; h.next = now + C.windup + S.hold + WEAPONS[p.w].cooldown + bot.rnd() * S.wait;
          bot.stats.shots++;
          if (bot.rnd() < 0.3) h.relocate = true;
          const k = polar(p, o.x, o.y);
          out.bits = IN.FIRE; out.aim = k.aim; out.aimD = k.aimD;
        } else h.next = now + 0.3;
      }
    } else if (h.relocate && z.arm && now > h.next - 1 - WEAPONS[p.w].cooldown) { h.relocate = false; }
    // 打過幾發就換個地方（一直站在同一個位置會被找到）；血少了也先離開去找補給
    if (h.relocate && now < p.nextFire[p.w] && !(bot.prevBits & IN.ALT) && z.ph === 1 && p.nextFire[p.w] - now < 1.6) { h.relocate = false; h.moveUntil = now + 1.2 + bot.rnd() * 1.6; out.bits = IN.ALT; }
    else if (p.hp < p.maxHp * 0.5 && now >= h.enterAt + 4 && bot.findSupply(now, true, false, false) && !(bot.prevBits & IN.ALT)) { h.moveUntil = now + 5; out.bits = IN.ALT; }
    return out;
  }

  // ================================================================ 沒在瞄準
  h.z = null; h.plan = null;
  const t = bot.target && bot.target.alive ? bot.target : null;
  if (t && now >= bot.firstSeen) {                         // 看得到身邊有人
    const dx = t.x - p.x, dy = t.y - p.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), out = { bits: 0, move: null, sprint: false, aim: a + bot.err, aimD: d, turn: true };
    if (bot.skillOk && now >= t.invulnUntil) for (let i = 0; i < 3; i++) {
      const k = ready(i), mv = k ? bot.charSkillMove(k, t, d, Math.abs(Math.atan2(Math.sin(a - bot.aim), Math.cos(a - bot.aim))), () => true, now) : null;
      if (mv) { bot.skillOk = false; bot.stats.skills++; out.bits = SLOT_BITS[i]; return out; }
    }
    if (d < 170) {
      if (!h.fled) h.fled = now;
      const tired = p.ex || p.st < 15 || now - h.fled > 1.6;      // 跑不掉了：停下來對著他畫一發
      if (bot.throwOk && room.mode.throwables !== false && p.thr.id === 'frag' && p.thr.n > 0 && now >= p.thrNext && d >= 70 && d <= 140) { bot.throwOk = false; bot.stats.throws++; out.bits = IN.THROW; out.move = { dir: bot.awayDir(a) }; out.sprint = true; return out; }
      if (!(tired && d > 60 && now >= p.nextFire[p.w] && !spent)) { out.move = { dir: bot.awayDir(a) }; out.sprint = true; return out; }
    }
  } else h.fled = 0;
  // 去找補給、換位置
  const need = p.hp < p.maxHp * 0.6 ? bot.findSupply(now, true, false, false) : null;
  if (need || now < h.moveUntil) {
    const goal = need || bot.pickGoal(now);
    if (goal) { if (need) bot.tryUse(now); return { bits: 0, move: goal, sprint: true, aim: Math.atan2(goal.y - p.y, goal.x - p.x), aimD: 60, turn: true }; }
  }
  // 沒事：站定、進入瞄準（下一發快好了才進去）
  if (now >= h.enterAt && now >= p.nextFire[p.w] - 0.6 && now >= p.lockUntil && !(bot.prevBits & IN.FIRE) && !map.circleBlocked(p.x, p.y, PR - 1)) { h.enterAt = now + 0.35; h.fled = 0; still.bits = IN.FIRE; }
  return still;
}
// 瞄準中放技能：準心直接放在目標身上（第七發魔彈算好他會走到哪裡；傾洩魔彈挑走得慢的人）
function skillAt(bot, q, h, ready, now) {
  const p = bot.p;
  for (const i of [2, 1, 0]) {
    const k = ready(i);
    if (!k) continue;
    let o = null;
    if (k.kind === 'seventh') { o = ahead(bot, q, h.vx, h.vy, k.cast + Math.hypot(q.x - p.x, q.y - p.y) / k.speed); if (Math.hypot(o.x - p.x, o.y - p.y) < 20) o = null; }
    else if (k.kind === 'downpour') o = Math.hypot(h.vx, h.vy) < 45 || bot.rnd() < 0.25 ? ahead(bot, q, h.vx, h.vy, 1.2) : null;
    else if (k.kind === 'seeker') o = !q.air && now >= (q.wuUntil || 0) ? { x: q.x, y: q.y } : null;
    if (!o) continue;
    const a = polar(p, o.x, o.y);
    bot.skillOk = false; bot.stats.skills++;
    return { bits: SLOT_BITS[i], move: null, sprint: false, aim: a.aim, aimD: a.aimD };
  }
  return null;
}

module.exports = { think, fresh, plan };
