'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：手上的武器是「瞄準 → 畫法陣 → 射擊」的時候（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 和真人一樣：左鍵進入瞄準，本體站定，視線（z.x、z.y）用飛的去找人，飛過去才看得到那裡有誰（senses.js 的鏡頭跟著視線走）。
 *   找誰    被詛咒的時候只打「愛人」：畫面邊緣有箭頭指著他（look.lover），沒有就照聽到的聲音、最後看到人的地方找
 *   畫哪裡  放開之後還要一秒才射出去。把「他那時候可能在的地方」列出來、各有多少機率，挑一條穿過最多機率的線；機會太小就再等一下
 *   保命    聽到腳步聲、被打、或有別人的法陣對著自己的身體：過一段反應時間就離開瞄準
 *   對射    對面也是魔彈射手：兩個人一起站定對射只是比運氣。沒在瞄準的時候他的法陣看得到、走開就好，所以先等他射完，
 *           趁他站著等下一發的兩秒再進去射他，自己射完馬上離開（nextShot）
 *   第七發  六發用完還沒殺死愛人：先用手榴彈，真的沒辦法了，趕在被人殺死之前自己開第七槍（不讓對方拿到擊殺）
 */
const CFG = require('../shared/config.js');
const { ACT, WEAPONS } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, STEP, clamp } = require('./mind.js');

const IN = CFG.IN, FL = CFG.FL, PR = CFG.PLAYER_R, HR = CFG.HIT_R, HW = CFG.VIEW_W / 2, HH = CFG.VIEW_H / 2;
const about = Book.about, P = Mind.prototype;
const FLY = 680;                 // 視線最快飛多快（px／秒；真人的滑鼠推到底是 720）
const HOLD = 0.13;               // 按下去到放開（把準心拖向要射的方向）
const REACT = 0.18;              // 自己身邊的事（腳步聲、被打）多久之後才反應
const WAYS = 12;

P.scope = function (now) {
  const L = this.look, m = L.me, hud = L.hud, C = this.arm.w.circle, act = m.act; if (!C) return false;
  const z = this.sc || (this.sc = { on: false, x: m.x, y: m.y, v: 0, draw: null, heard: 0, away: 0, spent: 0, loot: 0, tryAt: 0, since: 0, id: 0 });
  const pt = hud.pt || [2, 0, 0], cursed = pt[0] === 1, spent = cursed && pt[1] >= (m.c.pact ? m.c.pact.shots : 6), ready = (hud.hr || 0) <= 0.01, on = act === ACT.HEXAIM || act === ACT.HEXCAST || (act === ACT.HEXSKILL && z.on);
  if (!spent) z.spent = 0; else if (!z.spent) z.spent = now;
  // 六發打不死他：愛人是特別強的角色時不急著自己了斷，先躲著、丟手榴彈，過很久還是沒辦法才重來（V0.34.1）
  const lt = spent && L.tracks.get(pt[2]), give = lt && this.rivalOf(lt) ? 25 : 5;
  if (act === ACT.HEXDOOM) return true;
  // 身邊看得到的人
  let near = null; for (const f of this.near) if (f.on && f.seen && f.d < 230 && (!near || f.d < near.d)) near = f;
  // 特別強的角色在附近：站著瞄準來不及走，先躲（V0.34.1）。離得夠遠才架起來打
  const big = this.hunted(now, on ? 0.3 : 0.5);
  if (!on) {
    z.on = false; z.draw = null; if (act === ACT.HEXSKILL || this.busy || this.mounted || big) return false;
    if (near && near.los && near.d < 190) {
      // 有人貼過來：他正直直衝過來、還有一小段距離，就在自己面前畫一個等他撞上來；不然先跑（走一般的打法）
      const good = !cursed || near.id === pt[2];
      if (ready && !spent && good && near.d > 84 && (near.chase || near.still > 0.7) && !(near.t.fl & FL.INVULN) && now > z.tryAt) { z.tryAt = now + 1; z.id = near.id; return this.enterScope(now, z); }
      return false;
    }
    if (now < z.away || (this.near.length && this.near[0].d < 150)) return false;
    if (this.hpf < 0.6 && this.loot(520, 15)) return false;                                    // 血少了：先去撿急救包
    if (spent && !(now - z.spent > give && !(hud.th && hud.th[1]))) return false;
    // 站著瞄準就是活靶：下一發快好了（扣掉視線飛過去的時間）才進去，平常走動、撿東西、看看身邊
    const f = this.scopeTarget(z, now, cursed, pt[2]), fly = f ? clamp(f.d / FLY, 0.05, 1.3) : 0.6; if ((hud.hr || 0) > fly) return false;
    // 對面的射手還沒射：先在外面走動，等他那一發出來。他一直不射的話（可能找不到我）就不等了
    if (this.nextShot(now, f, cursed ? pt[2] : 0) < now + Math.max(fly, f ? 0 : 1) + HOLD + C.windup + 0.25) { if (!z.hold) z.hold = now; if (now - z.hold < PATIENT) return false; z.brave = now; } else z.brave = 0;
    z.hold = 0;
    if ((this.beams.length && this.beamed(now + 0.3)) || this.zones && this.zones.some((q) => q.burst && hyp(q.x - m.x, q.y - m.y) < q.r + 10)) return false;
    return this.enterScope(now, z);
  }

  // ================================================================ 瞄準中
  if (!z.on) { z.on = true; z.x = m.x; z.y = m.y; z.v = 0; z.draw = null; z.since = now; z.heard = 0; z.fired = 0; z.ready = 0; }
  if (act === ACT.HEXCAST || act === ACT.HEXSKILL) { z.draw = null; this.fly2(z, now, this.scopeTarget(z, now, cursed, pt[2]), cursed); return true; }
  // 有人靠近本體、被打、別人的法陣對著我：離開瞄準
  const hurt = now - this.hurtAt, step = z.heard && now - z.heard, beam = this.beamed(now), q = z.draw;
  if ((step > REACT && step < 1.5) || (hurt > REACT && hurt < 0.8) || beam) {
    const f = this.foes.get(z.id), snap = !beam && ready && !spent && f && f.on && f.seen && f.d < 200 && f.d > 84 && !q;      // 就是我正要打的那一個衝過來了：趁現在畫
    if (!snap && !(q && now - q.t < 0.3)) { if (this.press(IN.ALT)) { z.away = now + (beam ? 0.5 : 1.3); z.heard = 0; this.stats.unscope = (this.stats.unscope || 0) + 1; } this.keepEye(z); return true; }
  }
  if (q) {                                                     // 按著：準心往要射的方向拖，過一下放開
    const x = q.x + Math.cos(q.a) * 46, y = q.y + Math.sin(q.a) * 46; this.eyeTo(x, y);
    if (now - q.t < HOLD) this.bits |= IN.FIRE; else if (now - q.t > 0.5) z.draw = null;
    return true;
  }
  if (spent) {                                                 // 第七槍：被逼到了、或等夠久了
    if (now - z.spent > give && ready && !(this.prev & IN.FIRE)) { this.bits |= IN.FIRE; z.draw = { x: z.x, y: z.y, a: this.rnd() * 6.28, t: now }; }
    this.keepEye(z); return true;
  }
  if (big) { if (this.press(IN.ALT)) { z.away = now + 0.6; this.stats.unscope = (this.stats.unscope || 0) + 1; } this.keepEye(z); return true; }
  const f = this.scopeTarget(z, now, cursed, pt[2]); if (f) z.id = f.id;
  // 找到人了才發現他也是射手、而且他那一發會比我先到：先出去，等他射完再回來
  if (f && f.seen && ready && !z.brave && circleOf(f.t) && this.nextShot(now, f, 0) < now + HOLD + C.windup + 0.1) { if (this.press(IN.ALT)) { z.away = now + 0.25; this.stats.unscope = (this.stats.unscope || 0) + 1; } this.keepEye(z); return true; }
  // 射完了：技能好了就順手放，不然離開瞄準
  if (z.fired) { if (f && f.seen && !cursed && this.hittable(f) && this.scopeSkill(z, f, now)) return true; if ((hud.hr || 0) > 0.7 && this.press(IN.ALT)) z.fired = 0; this.keepEye(z); return true; }
  this.fly2(z, now, f, cursed);
  if (!f || !f.seen || !this.hittable(f) || Math.abs(f.x - z.x) > HW - 16 || Math.abs(f.y - z.y) > HH - 10) { if (!ready && this.hpf < 0.5 && this.loot(520, 15) && now - z.since > 2 && this.press(IN.ALT)) z.away = now + 3; return true; }
  if (!cursed && this.scopeSkill(z, f, now)) return true;
  if (ready && !(this.prev & IN.FIRE) && now >= (z.look || 0)) {
    z.look = now + 0.1; if (!z.ready) z.ready = now;
    const o = this.bestLine(f, HOLD + C.windup + 0.03, C, cursed), wait = now - z.ready, need = (cursed ? 0.5 : 0.36) - Math.min(0.24, wait * 0.09);
    if (o && o.p >= need) { z.draw = { x: o.x, y: o.y, a: o.a, t: now }; z.ready = 0; z.x = o.x; z.y = o.y; this.eyeTo(o.x, o.y); this.bits |= IN.FIRE; this.stats.shots = (this.stats.shots || 0) + 1; }
  }
  return true;
};
const PATIENT = 5;               // 對面的射手一直不射：最多等幾秒
const CIRCLES = {}; let RIFLE = null; for (const w of WEAPONS) if (w.circle) RIFLE = CIRCLES[w.id] = w;      // 瞄準、畫法陣才射得出去的武器
const circleOf = (t) => (t.c && CIRCLES[t.c.weapons[0]]) || null;
/*
 * 對面的射手最快什麼時候會有一發射到我身上（沒有這種人 = 無限大）。只知道親眼看過本人、或看過他的法陣的射手（記分板上沒有寫角色），
 * 而且只算可能正在打我的：我要打的那一個、我的愛人、最近法陣對過我的、或場上就剩一兩個對手。他上一發什麼時候射的看得到，之後要重新裝填再畫、再等前搖
 */
P.nextShot = function (now, aim, lover) {
  const L = this.look; let at = 1e9, n = 0; for (const k in L.roster) if (+k !== L.id && !this.ally(+k)) n++;
  for (const k in L.roster) {
    const id = +k, t = L.tracks.get(id); if (id === L.id || L.roster[k].npc || this.ally(id) || (t && !t.alive)) continue;
    const w = t && t.c ? circleOf(t) : L.hexed[id] !== undefined || this.aimed[id] !== undefined ? RIFLE : null; if (!w) continue;
    if (!(n <= 2 || id === lover || (aim && aim.id === id) || now - (this.aimed[id] || -1e9) < 8)) continue;
    at = Math.min(at, Math.max(now, (L.hexed[id] || -1e9) + w.cooldown) + w.circle.windup + 0.12);
  }
  return at;
};
P.enterScope = function (now, z) { if (this.look.map.circleBlocked(this.look.me.x, this.look.me.y, PR - 1)) return false; this.di = 0; this.press(IN.FIRE); return true; };

// 準心直接放在世界的這一點
P.eyeTo = function (x, y) { const m = this.look.me; this.aim = Math.atan2(y - m.y, x - m.x); this.aimD = hyp(x - m.x, y - m.y); this.want = null; };
P.keepEye = function (z) { this.eyeTo(z.x, z.y); };

// 打誰：被詛咒只打愛人；不然挑看得到的、血少的、不會動的
P.scopeTarget = function (z, now, cursed, lover) {
  let b = null, bv = -1e9;
  for (const f of this.foes.values()) {
    if (!f.on || (cursed && f.id !== lover)) continue; const age = now - f.t.t; if (age > 4) continue;
    const v = 1 - age * 0.35 - hyp(f.x - z.x, f.y - z.y) / 700 + (1 - f.hp / 150) * 0.5 + (f.still > 0.3 ? 0.35 : 0) - ((f.t.fl & FL.INVULN) ? 0.7 : 0) + (f.id === z.id ? 0.25 : 0);
    if (v > bv) { bv = v; b = f; }
  }
  return b;
};
// 視線飛過去：看得到人就停在他旁邊，看不到就去找
P.fly2 = function (z, now, f, cursed) {
  const L = this.look, map = L.map; let gx = null, gy = null;
  if (f && now - f.t.t < 1.6) { const o = this.where(f, 0.35, { x: 0, y: 0 }); gx = o.x; gy = o.y; }
  else if (cursed && L.lover) { gx = z.x + Math.cos(L.lover.a) * 300; gy = z.y + Math.sin(L.lover.a) * 300; }
  else {
    let bt = now - 4; for (const h of L.heard) if (h.t > bt && hyp(h.x - z.x, h.y - z.y) > 60) { bt = h.t; gx = h.x; gy = h.y; }
    if (gx === null) for (const g of this.foes.values()) if (g.t.alive && now - g.t.t < 9 && hyp(g.t.x - z.x, g.t.y - z.y) > 120) { gx = g.t.x; gy = g.t.y; break; }
    if (gx === null) {
      if (!z.tour || hyp(z.tour.x - z.x, z.tour.y - z.y) < 60 || now > z.tour.until) { const c = map.supplies.concat(map.spawns), s = c[Math.floor(this.rnd() * c.length)]; z.tour = { x: s.x, y: s.y, until: now + 3 }; }
      gx = z.tour.x; gy = z.tour.y;
    }
  }
  const dx = clamp(gx, 60, map.PW - 60) - z.x, dy = clamp(gy, 40, map.PH - 40) - z.y, d = hyp(dx, dy);
  z.v = Math.min(FLY, z.v + 2600 * STEP, d * 9 + 20); if (d > 2) { const s = Math.min(d, z.v * STEP); z.x += dx / d * s; z.y += dy / d * s; }
  this.eyeTo(z.x, z.y);
};

/*
 * T 秒之後射出去的話，從哪裡、朝哪個方向最可能打中他：先列出他那時候可能在的地方（照原來的方向走、停下來、轉向另外七邊），
 * 再試十二個方向的線，加起來機率最高的那一條。線要穿得過去（牆擋得住），法陣要畫在空地上。
 */
const CAN = [];
P.bestLine = function (f, T, C, cursed) {
  const map = this.look.map, free = Math.max(0, T - f.still), sp = Math.max(f.v, f.sp * 0.85), keep = f.v < 15 && f.still < 0.2 ? Math.exp(-0.45 * free) : Math.exp(-f.turn * free * 0.75), r = C.hitRadius + HR;
  CAN.length = 0; const s0 = this.where(f, T, { x: 0, y: 0 }); CAN.push(s0.x, s0.y, keep);
  if (free > 0.05) { CAN.push(f.x, f.y, (1 - keep) * 0.22); for (let i = 0; i < 8; i++) { let x = f.x, y = f.y; const ux = Math.cos(i * Math.PI / 4), uy = Math.sin(i * Math.PI / 4), n = Math.ceil(sp * free * 0.8 / 10); for (let j = 0; j < n; j++) { const q = map.moveCircle(x, y, ux * sp * free * 0.8 / n, uy * sp * free * 0.8 / n, PR); x = q.x; y = q.y; } CAN.push(x, y, (1 - keep) * 0.78 / 8); } }
  const others = []; if (!cursed) for (const g of this.foes.values()) if (g !== f && g.on && g.seen && this.hittable(g)) { const o = this.where(g, T, { x: 0, y: 0 }); others.push(o.x, o.y, Math.exp(-g.turn * T * 0.75) * 0.5); }
  let best = null, bp = 0; const an = [s0.x, s0.y, f.x, f.y], go = Math.atan2(f.vy, f.vx);
  for (let i = 0; i < WAYS; i++) {
    const a = (f.v > 25 ? go : 0) + i * Math.PI * 2 / WAYS, ux = Math.cos(a), uy = Math.sin(a);
    for (let k = 0; k < 4; k += 2) for (const back of [120, 80, 48, 26]) {
      const x = an[k] - ux * back, y = an[k + 1] - uy * back; if (x < 8 || y < 8 || x > map.PW - 8 || y > map.PH - 8 || map.circleBlocked(x, y, C.hitRadius + 1) || !map.lineOfSight(x, y, an[k], an[k + 1])) continue;
      const w = map.raycast(x, y, x + ux * 460, y + uy * 460), len = w ? hyp(w.x - x, w.y - y) : 460; let p = 0;
      const sum = (A, scale) => { for (let j = 0; j < A.length; j += 3) { const dx = A[j] - x, dy = A[j + 1] - y, al = dx * ux + dy * uy, of = Math.abs(dx * uy - dy * ux); if (al > -r && al < len + HR && of < r + 5) p += A[j + 2] * scale * clamp((r + 5 - of) / 7, 0, 1); } };
      sum(CAN, 1); sum(others, 1); p += this.rnd() * 0.01;
      if (p > bp) { bp = p; best = { x, y, a, p }; }
      break;
    }
  }
  return best;
};

// 瞄準中放技能（準心指在目標身上）
P.scopeSkill = function (z, f, now) {
  if (this.muted || now < (this.castNext || 0) || now < this.lockTo) return false;
  for (const k of this.ready) {
    const s = about(k); let o = null;
    if (k.kind === 'seventh') { const t = k.cast + 0.07 + f.d / k.speed, p = this.pLine(f, k.speed, k.hitRadius + HR, k.cast + 0.07); if (p > 0.5 && f.d > 24) { this.leadTo(f, t); o = { x: this.look.me.x + Math.cos(this.la) * this.ld, y: this.look.me.y + Math.sin(this.la) * this.ld }; } }
    else if (k.kind === 'seeker') o = { x: f.x, y: f.y };
    else if (k.kind === 'downpour' && (f.still > 0.5 || f.v < 45 || this.crowd(f, k.radius) > 1 || f.hpe < 45)) o = this.where(f, 1.3, { x: 0, y: 0 });
    if (!o || !s) continue;
    if (this.press([IN.SKILL, IN.SKILL2, IN.SKILL3][k.slot])) { this.eyeTo(o.x, o.y); z.x = o.x; z.y = o.y; this.castNext = now + 0.3; return true; }
  }
  return false;
};

// 有沒有別人的法陣正對著我的身體、快射出來了
P.beamed = function (now) {
  const m = this.look.me;
  for (const b of this.beams || []) { if (b.at - now > 0.75 || b.at - now < 0.1) continue; const dx = m.x - b.x, dy = m.y - b.y, al = dx * b.ux + dy * b.uy, of = Math.abs(dx * b.uy - dy * b.ux); if (of < b.r + 3 && (b.both || (al > 0 && al < b.len))) return true; }
  return false;
};
