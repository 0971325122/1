'use strict';
/*
 * PIXEL ARENA V0.63 - 夢魘的大腦：林德蠕龍（方法裝到 Mind.prototype 上，總說明在 server/mind.js；打法資料在 server/playbook-wyrm.js）
 *
 * 只看角色資料的 wyrm、dragonkin、dragonscale 和武器的 breath、連段的 back，不看角色 id。
 * 看得到的東西（server/senses.js，封包的 wm、vp）：血條旁邊的龍鱗 t.sc、拖在後面的身體 t.body、地上的毒液（haz 的 venom）；自己的在 me.sc、me.body，
 * 往身體上擠了幾秒、翻過去還剩幾秒在自己的 HUD（hud.vn）。
 *
 * ---- 對手是林德蠕龍 ----
 *   wyrmPart    每一節都打得到：目標換成離我最近、看得到的那一節（頭留在 f.wx、f.wy）
 *   wyrmHpe     他有多耐打：少受三成，龍鱗還在少受六成、而且龍鱗先扣
 *   wyrmArms    下一下輪到尾掃：搆得到 120 px、掃兩側和背後
 *   wyrmRate    不吃控制：純控制的招不丟在他身上，帶控制的招只算傷害的部分；會擊退的招多一點分（把他推開）
 *   wyrmPick    很硬：有別人就先打別人。龍鱗碎了就趁現在打；連續 10 秒沒受傷會全部長回來，快到的時候補一下
 *   wyrmPass    走路被他的身體擋住：尾巴那一頭繞得過去就繞，繞不過去就朝身體一直走，擠滿 1.5 秒翻過去（走位的預演 lay 也把身體當成牆）
 * ---- 隊友是林德蠕龍 ----
 *   wyrmBehind  手上是槍的人站在他的身體後面（自己人的子彈穿得過去，敵人過不來，敵人的子彈打在他身上）
 * ---- 自己是林德蠕龍 ----
 *   wyrmSwing   前爪照一般的近戰揮（搆不到不空揮）；輪到第三下（尾掃，朝背後 270°）：120 px 內有人就出手，出手之後把頭轉開
 *   wyrmArm     換武器：前爪還要等一下才出得了手（冷卻、被推開）就換吐息噴一口；兩把的冷卻各算各的（wyrmAtkAt）
 *   走位        前爪搆得到人就站穩了打，不繞著他走（wyrmPass 裡）；手榴彈不丟在會炸到自己身體的地方（wyrmTossOk）
 *   wyrmPlan    龍鱗碎了、沒有被近戰纏住：退到掩體後等它長回來；不追跑遠的人；太相信自己的硬度——龍鱗在就照打，血被磨到 WORN 以下才發現
 *   wyrmBar     有要保護的隊友：橫著走過他前面的走道（最窄的地方），身體留在走過的路上，再回頭面對敵人
 *   wyrmOwn*    推理特色（playbook-wyrm.js 的 reason 叫）：他們一定要經過哪裡、我擋住這條路誰最著急
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const { segClear } = require('./bots.js');
const { Mind, hyp, adiff, gapsOf, clearLine, spacious, STEP, DB } = require('./mind.js');

const P = Mind.prototype, IN = CFG.IN, FL = CFG.FL, DT = CFG.DT, PR = CFG.PLAYER_R, HR = CFG.HIT_R, TAU = Math.PI * 2;
const SOFT = { support: 3, chief: 3, carry: 2, control: 1 };      // 要擋在誰前面：後排
const WORN = 0.4;               // 血剩幾成才發現自己被磨掉了
const FAR = 190;                // 幾 px 以外、正在走遠的人不追
const WEAVE = 0.75;      // 前爪還要等幾秒以上才值得換吐息噴一口（換過去 0.3 秒、前搖 0.4 秒）
const HOLD = 6;                 // 走遠的人不見之後，原地等幾秒才照平常的到處找
const BAR = 40;                 // 橫在路上：從中間往兩邊各走多遠（身體一共 84 px）
const dirOf = (x, y) => { let i = Math.round(Math.atan2(y, x) / (Math.PI / 4)); if (i < 0) i += 8; return (i % 8) + 1; };
/*
 * 每一種技能裡「控制」占幾成（對類龍種沒有用的部分）；1 = 純控制，不丟在他身上。沒寫的照打法資料的 cc、slow 估。
 * 抓取、拉扯、擊退照樣有效（開幕、啃食、暗黑強襲、撲倒…不在這裡）；疊層數的招（蝴蝶、咒印、快感）照樣疊得上去，也不在這裡。
 */
const CTRL = {
  whisper: 1, dread: 1, intimidate: 1, haze: 1, resound: 1, utter: 1, shed: 1, stillsong: 0.8, kiss: 0.6, envy: 0.5, abyss: 0.5,
  gravearms: 0.3, sanzen: 0.3, orbit: 0.2, wrath: 0.2, diffuse: 0.15, hurl: 0.15, dash: 0.2, furioso: 0.1
};

P.wyrmStart = function () {
  const now = this.look.now;
  this.wy = { peek: null, fled: null, puffAt: -1e9, clawAt: -1e9, walls: null, back: null, sq: null, go: null, tried: null, bar: null, barAt: -1e9, said: -1e9, worn: false, wornAt: -1e9, upAt: now, brokeAt: -1e9, gate: null, asked: -1e9 };
  this.swStep = -1; this.swW = -1;
};

// 皮行者：附近有龍鱗碎了掉在地上，多看一眼（伺服器送給他自己的 lwk；穿不起來，只是看）
P.wyrmPeek = function (e, now) { this.wy.peek = { x: e[2], y: e[3], until: now + 0.9 }; };

// ================================================================== 對手是林德蠕龍
P.wyrmPart = function (f, t, m, map, G) {
  f.wx = f.x; f.wy = f.y; const s = t.body; let bd = hyp(f.x - m.x, f.y - m.y), bi = -1;
  if (!clearLine(map, G, m.x, m.y, f.x, f.y)) bd = 1e9;
  for (let i = 0; i < s.length; i += 2) { const d = hyp(s[i] - m.x, s[i + 1] - m.y); if (d < bd - 4 && clearLine(map, G, m.x, m.y, s[i], s[i + 1])) { bd = d; bi = i; } }
  if (bi >= 0) { f.x = s[bi]; f.y = s[bi + 1]; f.part = bi / 2 + 1; f.vx = 0; f.vy = 0; f.rush = null; }      // 身體是跟著頭走過的路在動，不是照頭的方向：不拿頭的速度去預判這一節
};
P.wyrmHpe = function (f, t) {
  const K = t.c.dragonkin, S = t.c.dragonscale;
  return f.hpe / (1 - K.taken) + (S && t.sc > 0 ? t.sc / (1 - S.taken) : 0);
};
// 他下一下是不是尾掃（看他上一下揮的是第幾段：揮擊的動作大家都看得到）
P.wyrmArms = function (f, a, now) {
  const t = f.t, w = a.w, n = f.near[0], c = w.chain; if (!c || !n || !n.guard) return;
  const next = t.chainW === t.w && t.chain >= 0 && now - t.swT <= a.cd + (w.chainKeep || CFG.CHAIN_WINDOW) ? (t.chain + 1) % c.length : 0, st = c[next];
  if (st.back) { n.R = w.range + (st.range || 0) + HR; n.dmg = a.dmg * (st.dmg || 1); }
};
P.wyrmRate = function (k, s, f, r) {
  if (k.stacks || s.shape === 'buff' || s.shape === 'heal' || s.shape === 'move' || s.shape === 'util' || s.shape === 'set') return r;      // 層數照樣疊得上去；不是打在他身上的招
  let soft = CTRL[k.kind]; if (soft === undefined) { const c = (s.cc || 0) * 50 + (s.slow || 0) * 25; soft = c ? c / (c + Math.max(1, s.dmg || 0)) : 0; }
  if (soft > 0 && (s.shape === 'self' || s.shape === 'spot') && this.crowd(f, Math.max(40, s.r || 0)) > 1) soft *= 0.4;      // 罩得到別人就照放
  if (soft >= 0.95) { this.stats.wyNoCc = (this.stats.wyNoCc || 0) + 1; return null; }
  if (soft > 0) { r.v *= 1 - soft; if (r.v < 0.02) return null; }
  if ((k.knockback || 0) >= 250) r.v += 0.05;               // 推得開他：身體跟著頭走，路就讓出來了
  return r;
};
P.wyrmPick = function (f, now) {
  const t = f.t; let s = 0;
  if (this.near.length > 1 && f.hp / t.max > 0.3) s -= 0.3;
  if (t.scMax > 0 && t.sc === 0) { const idle = now - t.scT; s += 0.12; if (idle > 4 && f.d < 320) { s += 0.3; this.stats.wyNag = (this.stats.wyNag || 0) + 1; } }
  return s;
};

// ------------------------------------------------------------------ 走位：敵方的身體是牆；被擋住就繞或擠
// 每次走位先叫（mind-move.js 的 walk）：整理身體的位置。回傳要按的方向鍵（-1 = 照平常的走位）
P.wyrmPass = function (now, wp) {
  const Y = this.wy, L = this.look, m = L.me; Y.walls = null; Y.back = null; let any = false;
  for (const t of L.tracks.values()) if (t.body && t.alive && t.seen) { any = true; break; }
  if (!any) { Y.sq = null; Y.go = null; return -1; }
  const vn = L.hud.vn, over = !!vn && vn[4] > 0, R0 = PR; let hit = null, hd = 1e9, hi = 0;
  // 想往哪裡走：有目的地就照目的地；近戰搆不到目標就朝目標
  let ux = 0, uy = 0; const T = this.T, pl = this.plan;
  if (pl.free && wp) { ux = wp.x - m.x; uy = wp.y - m.y; } else if (T && T.on && !T.t.body && !this.arm.gun && T.d > this.arm.R && pl.id !== 'retreat' && pl.id !== 'kite') { ux = T.x - m.x; uy = T.y - m.y; }
  const ul = hyp(ux, uy); if (ul > 1) { ux /= ul; uy /= ul; } else { ux = 0; uy = 0; }
  for (const t of L.tracks.values()) {
    if (!t.body || !t.alive || !t.seen || hyp(t.x - m.x, t.y - m.y) > 230) continue;
    if (!this.hostile(t)) {                                 // 隊友的身體：手上是槍就站到它後面
      if (this.arm.gun && T && T.on && !Y.back) Y.back = { s: t.body, x: t.x, y: t.y, fx: T.part ? T.wx : T.x, fy: T.part ? T.wy : T.y };
      continue;
    }
    if (over || !t.c.wyrm) continue;
    const s = t.body, R = t.c.wyrm.r + R0, W = Y.walls || (Y.walls = []);
    for (let i = 0; i < s.length; i += 2) {
      W.push(s[i], s[i + 1], R);
      const ex = s[i] - m.x, ey = s[i + 1] - m.y, d = hyp(ex, ey); if (d < R + 2.5 && d < hd && ex * ux + ey * uy > 0.2 * d) { hd = d; hit = t; hi = i; }
    }
  }
  // 自己是林德蠕龍、前爪搆得到人：站穩了打，不繞著他走——身體留在走過的路上，繞到他旁邊等於把身體送到他爪子底下（腳下有東西要炸才走開）
  if (m.c.wyrm && T && T.on && T.seen && T.los && this.arm.w.chain && !this.arm.gun && (pl.id === 'press' || pl.id === 'poke' || pl.id === 'jump' || pl.id === 'guard') && !pl.free && T.d <= this.arm.R - 5 && !L.nades.length) {
    let hot = false; for (const z of this.zonesNow(now)) if ((z.burst || z.touch || z.dps >= 20) && hyp(z.x - m.x, z.y - m.y) < (z.r || 0) + 24) { hot = true; break; }
    if (!hot) { if (this.di) this.diAt = now; this.di = 0; this.run = 0; this.stats.wyPlant = (this.stats.wyPlant || 0) + 1; return 0; }
  }
  if (Y.go) { const g = Y.go; if (now >= g.until || hyp(g.x - m.x, g.y - m.y) < 6 || over) Y.go = null; else return this.wyrmStep(g.x - m.x, g.y - m.y, now); }
  if (!hit) { if (Y.sq && now > Y.sq.until) Y.sq = null; return -1; }
  const s = hit.body, W = hit.c.wyrm, sq = Y.sq && Y.sq.id === hit.id && now < Y.sq.until ? Y.sq : null;
  if (!sq) {
    const n = s.length, tx = s[n - 2], ty = s[n - 1]; let ex = tx - (n >= 4 ? s[n - 4] : hit.x), ey = ty - (n >= 4 ? s[n - 3] : hit.y), el = hyp(ex, ey);
    if (el < 0.5) { ex = tx - hit.x; ey = ty - hit.y; el = hyp(ex, ey); }
    const R = W.r + PR + 6, gx = el > 0.5 ? tx + ex / el * R : tx, gy = el > 0.5 ? ty + ey / el * R : ty, tried = Y.tried && Y.tried.id === hit.id && now - Y.tried.t < 3;
    if (!tried && el > 0.5 && hyp(gx - m.x, gy - m.y) < 64 && hyp(tx - hit.x, ty - hit.y) > 30 && gapsOf(L.map).free(gx, gy) && segClear(L.map, m.x, m.y, gx, gy, PR)) {
      Y.go = { x: gx, y: gy, until: now + 1.2 }; Y.tried = { id: hit.id, t: now }; this.stats.wyAround = (this.stats.wyAround || 0) + 1;
      return this.wyrmStep(gx - m.x, gy - m.y, now);
    }
    Y.sq = { id: hit.id, until: now + W.squeeze + 0.8 }; this.stats.wySqueeze = (this.stats.wySqueeze || 0) + 1;
  }
  return this.wyrmStep(s[hi] - m.x, s[hi + 1] - m.y, now);
};
P.wyrmStep = function (dx, dy, now) { const di = dirOf(dx, dy); if (di !== this.di) this.diAt = now; this.di = di; this.run = 0; this.stuckAt = now; this.stuckX = this.look.me.x; this.stuckY = this.look.me.y; return DB[di]; };
// 這個位置是不是在隊友的身體後面（走位的時候 judge 叫）：我到目標的那條線被身體擋著，而且離身體不遠
P.wyrmBehind = function (x, y) {
  const B = this.wy.back, s = B.s, dx = B.fx - x, dy = B.fy - y, L2 = dx * dx + dy * dy || 1; let best = 1e9, near = 1e9;
  for (let i = -2; i < s.length; i += 2) {
    const sx = i < 0 ? B.x : s[i], sy = i < 0 ? B.y : s[i + 1], q = ((sx - x) * dx + (sy - y) * dy) / L2; if (q <= 0.05 || q >= 0.95) continue;
    const off = Math.abs((sx - x) * dy - (sy - y) * dx) / Math.sqrt(L2); if (off < best) { best = off; near = hyp(sx - x, sy - y); }
  }
  return best < 11 && near > 13 && near < 80 ? 0.07 : 0;
};

// ================================================================== 自己是林德蠕龍
// 下一下前爪是不是輪到尾掃（自己的揮擊事件是即時的）
P.wyrmNextTail = function (now, wi) {
  const m = this.look.me, i = wi === undefined ? m.w : wi, w = WEAPONS[i], c = w && w.chain; if (!c) return false;
  return this.swW === i && this.swStep >= 0 && now - this.swAt <= w.cooldown + (w.chainKeep || CFG.CHAIN_WINDOW) - 0.1 && !!c[(this.swStep + 1) % c.length].back;
};
// 自己上一次揮前爪、噴吐息是什麼時候（兩把的冷卻各算各的；伺服器也是）
P.wyrmAtkAt = function (a) {
  const Y = this.wy, w = WEAPONS[this.swW]; if (w && this.swAt > -1e8) { if (w.breath) { if (this.swAt > Y.puffAt) Y.puffAt = this.swAt; } else if (this.swAt > Y.clawAt) Y.clawAt = this.swAt; }
  return (a.w.breath ? Y.puffAt : Y.clawAt) + a.cd;
};
/*
 * 換武器（mind-act.js 的 changeWeapon 先問這裡）。true = 這裡決定了
 *   前爪搆得到、或很快就搆得到（輪到尾掃多 40 px）：用前爪。
 *   前爪這一下還要等 WEAVE 秒以上（還在冷卻、或剛被推開要走回去）、吐息好了、他在 160 px 內看得到：換吐息噴一口，噴完換回來——兩把的冷卻各算各的，這一口是多出來的。
 *   輪到尾掃、而且他就在尾掃搆得到的地方：不換（吐息一揮，三段就要從頭算）
 */
P.wyrmArm = function (now, f) {
  const L = this.look, m = L.me, sl = L.hud.sl, Y = this.wy; if (!sl || sl.length < 2) return false; let claw = -1, puff = -1;
  for (const i of sl) { const w = WEAPONS[i]; if (w.breath) puff = i; else if (w.type === 'melee' && w.chain) claw = i; }
  if (claw < 0 || puff < 0) return false;
  if (this.busy || now < this.swapAt + 0.32 || (m.fl & FL.SWING)) return true;
  const C = WEAPONS[claw], B = WEAPONS[puff], st = C.chain.find((q) => q.back), tail = !!st && this.wyrmNextTail(now, claw);
  const near = C.range + HR - 2 + (tail ? (st.range || 0) - 4 : 0), d = f.d, close = this.spd * 0.7 + (f.chase ? f.v : f.away ? -f.v : 0);
  const walk = d <= near ? 0 : close > 10 ? (d - near) / close : 9;                      // 前爪還要走幾秒才搆得到
  const clawIn = Math.max(walk, Y.clawAt + C.cooldown - now), puffIn = Math.max(0, Y.puffAt + B.cooldown - now), can = f.los && d <= B.range + HR - 4;
  let want = m.w;
  if (m.w === claw) { if (can && puffIn < 0.3 && clawIn > WEAVE && !tail) want = puff; }      // 輪到尾掃就不噴：吐息一揮，三段要從頭算
  else if (!can || clawIn < 0.4 || puffIn > Math.max(0.6, clawIn)) want = claw;
  if (want !== m.w) { this.hand.weapon(want); this.swapAt = now; this.stats.swaps++; }
  return true;
};
// 前爪搆得到多遠（手上拿的是吐息的時候也照前爪算：站位以前爪為準）
P.wyrmReach = function () { const sl = this.look.hud.sl; if (sl) for (const i of sl) { const w = WEAPONS[i]; if (w.type === 'melee' && w.chain && !w.breath) return w.range + HR; } return this.arm.R; };
// 尾掃的時候頭朝哪裡：正前方 90° 掃不到，挑沒有人的那一邊
P.wyrmAway = function (R) {
  let b = this.aim, bn = 1e9;
  for (let i = 0; i < 16; i++) {
    const a = this.aim + i * TAU / 16; let n = Math.min(Math.abs(adiff(a, this.aim)), 2) * 0.05;
    for (const g of this.near) if (g.on && g.seen && g.d <= R && Math.abs(adiff(g.ang, a)) < 1.05) n += g === this.T ? 2 : 1;
    if (n < bn) { bn = n; b = a; }
  }
  return b;
};
// 打法資料的 hold：true = 這一下由這裡決定（尾掃）
P.wyrmSwing = function (f, now) {
  const m = this.look.me, a = this.arm, w = a.w, c = w.chain; if (!c || a.gun) return false;
  const st = c.find((q) => q.back); if (!st) return false; const R = w.range + (st.range || 0) + HR - 4;
  if ((m.fl & FL.SWING) && this.swW === m.w && now < this.swAt + a.wu + a.act + 0.06) {      // 還在揮：是尾掃的話頭繼續朝著沒有人的那一邊
    if (c[this.swStep] && c[this.swStep].back) { this.look2(this.wyrmAway(R), 60, 7); return true; } return false;
  }
  if (!this.wyrmNextTail(now)) {
    // 前爪：走得慢，不賭他會自己走進來——現在就差不多搆得到才揮；他的尾掃正要掃到我（會被推出去 48 px），這一下先不出
    const t = f.t, ext = Math.max(0, (f.part ? t.c.wyrm.r : t.c.stats.hitR || HR) - HR);      // 目標的受擊半徑比一般人大（另一隻林德蠕龍）：多搆得到幾 px
    if (f.d > a.R + ext + 3 && !(f.chase && f.v > 45 && f.d < a.R + ext + 12)) return true;
    const hw = WEAPONS[t.w], hc = hw && hw.chain; if (hc && t.chainW === t.w && hc[t.chain] && hc[t.chain].back && now - t.swT < (hw.windup || 0) + 0.08 && f.d > a.R - 46) return true;
    if (ext > 0 && now >= this.atkAt - STEP - DT * 0.5 && this.hittable(f) && f.los && f.d <= a.R + ext - 1.5 && Math.abs(adiff(f.ang, this.aim)) < a.arc * Math.PI / 360 + 0.35) { this.look2(f.ang, f.d, 3); this.bits |= IN.FIRE; return true; }
    return false;
  }
  let any = false; for (const g of this.near) if (g.on && g.seen && g.los && g.d <= R && this.hittable(g)) { any = true; break; }
  if (!any || now < this.atkAt - STEP - DT * 0.5) return false;
  this.bits |= IN.FIRE; this.look2(this.wyrmAway(R), 60, 7); this.stats.wyTail = (this.stats.wyTail || 0) + 1; return true;
};
// 破片手榴彈丟出去會停在 far px 外：離頭和每一節都要比爆炸的範圍遠
P.wyrmTossOk = function (T, u, far) {
  const m = this.look.me, s = m.body, x = m.x + Math.cos(u.a) * far, y = m.y + Math.sin(u.a) * far, R = T.radius + 12; if (hyp(x - m.x, y - m.y) < R) return false;
  for (let i = 0; i < s.length; i += 2) if (hyp(x - s[i], y - s[i + 1]) < R) return false;
  return true;
};
// 挑目標：貼著我身體的人（想擠過去）、尾掃搆得到的人優先；走遠的人不追
P.wyrmPrefer = function (f) {
  const m = this.look.me, s = m.body; let v = 0;
  if (s) { const x = f.part ? f.wx : f.x, y = f.part ? f.wy : f.y; let bd = 1e9; for (let i = 0; i < s.length; i += 2) bd = Math.min(bd, hyp(s[i] - x, s[i + 1] - y)); if (bd < 30) v += 0.3; }
  if (f.d < 126) v += 0.1; else if (f.away && f.d > FAR) v -= 0.4;
  return v;
};
/*
 * 排計畫的時候（打法資料的 plan 叫）。回傳 true = 這裡決定了。
 * 盲點（使用者寫的）：太相信自己的硬度，被慢慢磨掉才發現——龍鱗在的時候不看自己還剩多少血，照樣頂在前面；
 * 血掉到 WORN 以下、龍鱗又碎著，才「發現」（Y.worn）：從那之後龍鱗長回來也先顧血，站在掩體邊打。
 */
P.wyrmPlan = function (f, pl, now) {
  const m = this.look.me, Y = this.wy, S = m.c.dragonscale, kill = this.ch.kill; if (!S || pl.id === 'last') return false;
  if (m.sc > 0) Y.upAt = now; else if (Y.brokeAt < Y.upAt) Y.brokeAt = now;
  if (!Y.worn && this.hpf < WORN && m.sc === 0) { Y.worn = true; Y.wornAt = now; this.stats.wyWorn = (this.stats.wyWorn || 0) + 1; }
  if (Y.worn && this.hpf > 0.7) Y.worn = false;
  const gun = f.arm.gun || f.arm.circle, stuck = !gun && !f.away && f.still < 0.3 && (f.d < f.arm.R + 34 || (f.chase && f.d < f.arm.R + 84));      // 被近戰纏住：走得比他慢，轉身只會白挨打
  const far = gun ? f.d > this.wyrmReach() + 84 : true;      // 他拿槍：我還搆得到他（吐息 160）就照打，搆不到才躲
  if (m.sc === 0 && !kill && !stuck && far && f.still < 0.4) {
    // 龍鱗碎了：退到掩體後，等它長回來再上（他貼在身上就照打）
    pl.id = 'retreat'; pl.band = [170, 400]; pl.wB = 0.25; pl.cover = 0.7; pl.wG = 0.45; pl.wR = 1.3; pl.sprint = 1; this.job = null;
    if (!this.seekHelp(now) && (f.los || f.d < 150)) this.flee(f, now, 0.5);
    this.note1('rsn_scale'); this.stats.wyBack = (this.stats.wyBack || 0) + 1; return true;
  }
  if (Y.worn && !kill && !stuck) { pl.wR *= 1.35; pl.wG *= 0.8; pl.cover = Math.max(pl.cover, 0.35); this.note1('rsn_worn'); }
  else if (m.sc > 0 && !Y.worn && pl.id === 'retreat') { pl.id = 'press'; pl.band = [this.arm.R * 0.35, this.arm.R - 5]; pl.wB = 0.22; pl.cover = 0; pl.wG = 1; pl.wR = 1; pl.sprint = 0.5; this.job = null; this.path = null; }      // 龍鱗還在：不覺得自己會死
  if (pl.id === 'press' || pl.id === 'poke') { pl.wR *= 0.5; pl.wB = Math.max(pl.wB, 0.35); }      // 閃不掉、也退不開：站穩了換
  if (this.wyrmBar(f, pl, now)) return true;
  // 不追跑遠的人：他拿槍就靠著掩體等，不站在空地上當靶
  if (!kill && f.d > FAR && (f.away || (gun && this.spd < f.sp * 0.9)) && pl.id !== 'retreat') {
    pl.id = 'stay'; pl.band = null; pl.wB = 0; pl.wG *= 0.6; pl.free = 0; pl.sprint = 0; Y.fled = { id: f.id, t: now }; if (gun) pl.cover = Math.max(pl.cover, 0.6); this.job = null; this.path = null;
    this.note1('rsn_far'); this.stats.wyStay = (this.stats.wyStay || 0) + 1; return true;
  }
  return false;
};
// 沒有對手的時候（mind-act.js 的 roam 先問這裡）：剛剛走遠的那個人不去找，原地等 HOLD 秒；他不回來才照平常的到處找。true = 這裡決定了
P.wyrmHold = function (now, pl) {
  const Y = this.wy, q = Y.fled; if (!q || !this.look.me.c.wyrm) return false; const f = this.foes.get(q.id);
  if (!f || !f.t.alive || now - q.t > HOLD || this.hpf < 0.5 && this.gainOf(3) > 20) { if (now - q.t > HOLD) Y.fled = null; return false; }
  pl.id = 'stay'; pl.sprint = 0; pl.free = 0; this.path = null; this.job = null; this.look2(Math.atan2(f.t.y - this.look.me.y, f.t.x - this.look.me.x), 170, 0.4); this.way('stay', 0.2, 0.1, 'rsn_far'); return true;
};
/*
 * 把身體橫在要保護的人前面：從他往敵人的方向看，挑最窄的地方（走道、門口），垂直那個方向走過去——先到一頭，再橫著走到另一頭，身體就留在走過的路上。
 * Y.bar = { vip, gx, gy 中間, ux, uy 敵人在哪一邊, x0, y0, x1, y1 兩頭, st 0 走向第一頭／1 橫著走／2 擺好了, check, doneAt }
 */
P.wyrmBar = function (f, pl, now) {
  const Y = this.wy, T = this.tm, m = this.look.me, map = this.look.map; if (!T.on || !T.crewL || T.crewL.length < 2 || !m.c.wyrm || !T.rk || !T.rk.bar) { Y.bar = null; return false; }
  let b = Y.bar;
  if (!b || now >= b.check) {
    let v = null, vs = -1e9; for (const o of this.knownMates(now)) { const c = this.crewOf(o.id); if (!c || !SOFT[c.main] || !o.seen) continue; const d = hyp(o.x - m.x, o.y - m.y); if (d > 260) continue; const s = SOFT[c.main] * 30 + (this.shooter(o.c) ? 40 : 0) - d * 0.3 + (b && b.vip === o.id ? 50 : 0); if (s > vs) { vs = s; v = o; } }
    let ex = 0, ey = 0, n = 0; for (const g of this.near) if (g.seen && !g.t.npc) { ex += g.t.x; ey += g.t.y; n++; }
    if (!v || !n) { Y.bar = null; return false; }
    ex /= n; ey /= n; const D = hyp(ex - v.x, ey - v.y); if (D < 96) { Y.bar = null; return false; }      // 已經貼到他身上了：直接打
    const ux = (ex - v.x) / D, uy = (ey - v.y) / D, open = spacious(map), G = gapsOf(map); let bt = 44, bo = 0.62;
    for (let t = 36; t <= Math.min(D - 50, 150); t += 12) { const x = v.x + ux * t, y = v.y + uy * t; if (!G.free(x, y)) continue; const o = open(x, y) + t * 0.0008; if (o < bo) { bo = o; bt = t; } }
    const gx = v.x + ux * bt, gy = v.y + uy * bt;
    if (b && b.vip === v.id && hyp(gx - b.gx, gy - b.gy) < 56 && ux * b.ux + uy * b.uy > 0.5) b.check = now + 0.8;
    else if (b && b.st === 2 && now - b.doneAt < 3) b.check = now + 0.8;
    else {
      const end = (k) => { let L = BAR; for (; L > 8; L -= 6) { const x = gx - uy * L * k, y = gy + ux * L * k; if (G.free(x, y) && segClear(map, gx, gy, x, y, PR)) return { x, y }; } return { x: gx, y: gy }; };
      const A = end(1), B = end(-1); if (!G.free(gx, gy) || hyp(A.x - B.x, A.y - B.y) < 34) { Y.bar = null; return false; }
      const first = hyp(A.x - m.x, A.y - m.y) <= hyp(B.x - m.x, B.y - m.y) ? A : B, last = first === A ? B : A;
      b = Y.bar = { vip: v.id, gx, gy, ux, uy, x0: first.x, y0: first.y, x1: last.x, y1: last.y, st: 0, check: now + 0.8, doneAt: 0, gate: bo < 0.5 };
    }
  }
  if (b.st < 2) {
    for (const g of this.near) if (g.seen && g.d < 104 && !g.away) return false;      // 人已經到面前了：先打，不擺了
    if (hyp(b.gx - m.x, b.gy - m.y) > 300) { Y.bar = null; return false; }
    if (b.st === 0 && hyp(b.x0 - m.x, b.y0 - m.y) < 10) b.st = 1;
    if (b.st === 1 && hyp(b.x1 - m.x, b.y1 - m.y) < 10) { b.st = 2; b.doneAt = now; this.stats.wyBar = (this.stats.wyBar || 0) + 1; if (now - Y.said > 12 && this.say('bar', { who: 0, x: b.gx, y: b.gy }, now, 12)) Y.said = now; }
    if (b.st < 2) {
      const x = b.st ? b.x1 : b.x0, y = b.st ? b.y1 : b.y0;
      pl.id = 'ward'; pl.band = null; pl.free = 1; pl.sprint = b.st ? 0 : 0.6; pl.wG *= 0.6; pl.cover = 0; this.job = null; this.goTo(x, y, now); this.note1('rsn_gate'); return true;
    }
  }
  // 擺好了：守在這裡，不離開太遠；敵人過來再打
  if (f.d > 150 && !this.ch.kill) { pl.id = 'guard'; pl.band = [70, 150]; pl.wB = 0.05; pl.wG *= 0.7; pl.free = 0; pl.sprint = 0; this.job = null; this.path = null; this.note1('rsn_gate'); return true; }
  return false;
};

// ------------------------------------------------------------------ 推理特色（打法資料的 reason 叫）
// 什麼時候停下來想：擺好了、有人朝這邊來——他們一定要經過哪裡、誰最著急；發現自己被磨掉的那一刻
P.wyrmOwnWhen = function (now) {
  const Y = this.wy, b = Y.bar; if (now - Y.asked < 6) return null;
  if (Y.worn && now - Y.wornAt < 1 && this.T && this.T.on) { Y.asked = now; return { q: 'intent', who: this.T.id }; }
  if (!b || b.st !== 2) return null; let who = null, ws = 0;
  for (const g of this.near) {
    if (!g.seen || g.t.npc || g.d > 300) continue;
    const s = (g.arm.gun ? 0.4 : 1) + (g.chase ? 0.4 : 0) + (1 - g.d / 300) * 0.5 + (this.roleOf(g.t) === 'raid' || this.roleOf(g.t) === 'scout' ? 0.3 : 0);      // 搆不到後面的人、又非過去不可的最著急
    if (s > ws) { ws = s; who = g; }
  }
  if (!who) return null; Y.asked = now; Y.gate = { who: who.id, t: now }; return { q: 'intent', who: who.id };
};
// 多看到的線索（clue = mind-cases.js 的 clue；最後一個參數 true = 來自角色特色）
P.wyrmOwnClues = function (c, f, now, clue) {
  const Y = this.wy, m = this.look.me, b = Y.bar; if (c.q !== 'intent' || !f) return;
  if (b && b.st === 2) {
    clue(c, 'gate', 0, 0, [b.gate ? 1 : 0], { flank: 1.5, fight: 1.3, flee: 0.7 }, undefined, true);
    if (Y.gate && Y.gate.who === f.id && !f.arm.gun) clue(c, 'anxious', 0, 0, [f.id], { fight: 1.4, flank: 1.3, stall: 0.7 }, undefined, true);
  }
  if (Y.worn) clue(c, 'worn', 0, 0, [Math.round(this.hpf * 100), Math.round(now - Y.brokeAt)], { stall: 2.4, lure: 1.3, fight: 0.6 }, 1, true);
  void m;
};
// 盲點：龍鱗還在、還沒發現自己被磨掉的時候，「他在拖時間」的線索不放在心上
P.wyrmOwnBlind = function () { return this.wy.worn ? null : { glance: 0.4, backs: 0.5, cdsoon: 0.6, shy: 0.5 }; };

module.exports = { CTRL, WORN, FAR };
