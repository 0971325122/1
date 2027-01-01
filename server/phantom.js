'use strict';
/*
 * PIXEL ARENA V0.43 - 角色「魅影」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.43」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.fan   變幻莫測 { next 下一把（武器代號）, last 上一把, got 命中過哪幾種（位元，第 form.no 位）, at 下次可以滑步的時間 }；沒有被動 fickle 的角色是 null
 *   p.msk   面具還剩多少（被動 mask；0 = 沒有）      p.scar  面具碎了（苦痛的傷痕），保留到死亡
 *   p.bless 加護-赫爾墨斯幾層（被動 grace；死亡失去一半，新的一局歸零）
 *   p.prey  { id, sid, born } 神明指定的敵人、p.preyAt 什麼時候再找一次。只有本人的封包裡有（me.vf）
 *   p.unb   斬斷思維中 { until, k, slot, uid }
 *   p.orb   環繞中 { q, qsid, k, slot, uid, t0, n 打了幾下, x, y 上一刻在哪 }——人就在目標的位置上，殘影是畫面畫的；結束時從準心那一側出來
 *   p.fur   Furioso { ph 0 衝出去 1 連擊中, q, qsid, k, slot, uid, t0, ang, left, n 打了幾下, off 站在目標的哪個方向 [dx, dy], seq 出招順序 }
 *   p.rgUntil 踩在自己的凝固的血上：加速到什麼時候
 *   p.vex   被鞭子、凝固的血緩速 { until, slow }（任何角色；取比較重的）
 * ── 場上 ────────────────────────────────────────────────────
 *   this.rings  凝固的血 { id, o, osid, x, y, r, until, k }
 * ── 規則 ────────────────────────────────────────────────────
 *   下一把在上一次出手的那一刻就抽好（所以準心旁看得到），不會和剛出手的一樣。近戰競技不抽槍，那一格直接算命中過。
 *   揮擊途中按滑步：等這一下判定完才滑出去；滑步會把剩下的收尾和間隔取消。
 *   控制：環繞中被暈眩、被抓住就結束；Furioso 期間（衝出去也算）和巫女荒魂放招時一樣走 steadfast()，不會被任何控制打斷。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['sw', 玩家, 抽到的武器代號, 0, 0]、['shot', 玩家, 槍的代號, …]     出手（和一般武器一樣；拿在手上的那一把是短杖）
 *   ['qsl', 玩家, 角度, x, y, 1 = 取消了收尾]        滑步
 *   ['qmb', 玩家, x, y]                          面具碎了
 *   ['qbl', 玩家, 幾層, x, y]                      得到一層加護（只送給本人）
 *   ['qfs', 玩家, 目標, 第幾下（1 起）, 武器代號, x, y, 角度, 1 = 最後一下]      Furioso 的每一下（x, y 是他出現的位置）
 *   ['cs', 玩家, 階段, 數字, 格, uid, …]
 *     unbind   1 開始（數字 = 幾秒）、2 結束
 *     orbit    1 開始（數字 = 目標；第 7 ~ 9 個：目標的 x, y, 半徑）、2 結束（數字 = 打了幾下；第 7 ~ 9 個：出來的位置 x, y, 圈的中心離他多遠）、6 準心附近沒有人
 *     furioso  0 還差幾種武器沒命中、1 衝出去（數字 = 目標；第 7、8 個：起點）、8 第一下命中（數字 = 目標）、6 準心附近沒有人、5 衝過去沒打中、2 結束（數字 = 打了幾下）
 * 快照：
 *   sx 的位元 LURE.SCAR（傷痕）、LURE.UNBIND（斬斷思維中）、LURE.VEX（被緩速，任何角色）
 *   msg.rg  [[編號, x, y, 半徑, 還剩幾秒, 1 = 自己人的], …]
 *   me.vf   [下一把的格子（-1 = 看不到）, 命中過哪幾種（位元）, 面具剩多少, 幾層加護, 目標編號（0 沒有、-1 有但現在認不出來）, 滑步還要幾秒, 斬斷思維還剩幾秒, 傷痕]     只有本人
 *   me.vx   [自己被緩速還剩幾秒, 幾 %]
 *
 * 測試指令（PA_TEST_HOOKS）：phantom { next: 武器 id, got: 位元 | 'all', bless, prey: 編號, msk, scar: 1 | 0, unb: 幾秒, ring: { x, y }, vex: { slow, t }, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const DT = CFG.DT, IN = CFG.IN, PR = CFG.PLAYER_R, HR = CFG.HIT_R;
const WIDX = weaponConfig.index;
const PH_KINDS = { unbind: 1, orbit: 1, furioso: 1 };
const SLIDE_BUFFER = 0.4;        // 揮擊途中按的滑步最多等多久（大劍的前搖 0.24 秒）
const PREY_AGAIN = 0.5;          // 沒有人可以指定的時候，隔幾秒再找一次
const NO_EQ = 1e-9;

// 一種武器的攻擊有多強（指定小怪用）：每秒傷害 × 生命 × 移速
function menace(q) { const w = WEAPONS[q.w] || {}, d = (w.damage || 1) / Math.max(0.1, w.cooldown || 1); return q.maxHp * q.chr.stats.speed * d * (q.zdm || 1); }
// Furioso 的節奏：第 1 下在 0 秒，之後每一段是前一段的 0.8 倍，最後一下剛好落在 duration − 0.2 秒
function beatsOf(n, total) {
  const R = 0.8, out = [0]; let sum = 0;
  for (let i = 1; i < n; i++) sum += Math.pow(R, i - 1);
  for (let i = 1, t = 0; i < n; i++) { t += Math.pow(R, i - 1) / sum * total; out.push(t); }
  return out;
}
const TURN = [0, 2.5, -1.3, 1.9, -2.4, 0.9, -1.7, 2.8, 0.2];      // 每一下從第一下的哪個方向再轉多少出現（弧度）
const REACH = [18, 15, 22, 52, 18, 40, 44, 24, 24];               // 各種武器出招時站多遠（照出招順序的格子 form.no；大劍是 no 5）

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, charW, nextAttackAt, angDiff } = T;

  // ------------------------------------------------------------------ 身上的狀態
  P.phInit = function (p) { Object.assign(p, { fan: null, msk: 0, scar: false, bless: 0, prey: null, preyAt: 0, unb: null, orb: null, fur: null, rgUntil: 0, vex: null }); };
  P.formsOf = function (p) { const w = WEAPONS[WIDX[p.chr.weapons[0]]]; return w && w.fickle ? w.fickle.map(id => WIDX[id]) : []; };
  // 一開始就算命中過的（不能帶槍的模式抽不到槍）
  P.gotBase = function (p) { let b = 0; if (this.mode.guns === false) for (const i of this.formsOf(p)) if (WEAPONS[i].type === 'gun') b |= 1 << WEAPONS[i].form.no; return b; };
  P.gotAll = function (p) { return (1 << this.formsOf(p).length) - 1; };
  P.drawForm = function (p) {
    const f = p.fan, list = this.formsOf(p).filter(i => i !== f.last && (this.mode.guns !== false || WEAPONS[i].type !== 'gun'));
    f.next = list[Math.floor(Math.random() * list.length)];
  };
  // equip()：換成這一類角色就開一份、換走就清掉
  P.phSetup = function (p) {
    if (p.chr.fickle) { if (!p.fan) { p.fan = { next: 0, last: -1, got: this.gotBase(p), at: 0 }; this.drawForm(p); if (p.chr.mask) p.msk = p.chr.mask.armor; } } else { p.fan = null; p.orb = null; p.fur = null; p.unb = null; }
    if (!p.chr.mask) { p.msk = 0; p.scar = false; }
    if (!p.chr.grace) { p.bless = 0; p.prey = null; }
  };
  // 出生：戴上面具；正在做的事清掉（九格、加護的層數、目標留著）
  P.phSpawn = function (p) {
    this.phDrop(p); p.vex = null; p.rgUntil = 0; p.scar = false; p.msk = p.chr.mask ? p.chr.mask.armor : 0;
    if (p.fan) p.fan.at = 0;
  };
  P.phDrop = function (p) { p.unb = null; p.orb = null; p.fur = null; };
  P.phDeath = function (v) {
    this.phDrop(v); v.vex = null; v.rgUntil = 0; v.msk = 0; v.scar = false;
    if (v.chr.grace && v.bless > 0) v.bless -= Math.floor(v.bless * v.chr.grace.lose + EPS);
  };
  // 新的一局：全部從頭來
  P.phRound = function (p) { p.bless = 0; p.prey = null; p.preyAt = 0; if (p.fan) p.fan.got = this.gotBase(p); };
  P.phSweep = function (p) { if (!this.rings.length) return; this.rings = p ? this.rings.filter(r => r.o !== p.id) : []; };

  // ------------------------------------------------------------------ 加成
  P.phHaste = function (p) { return (1 + (p.chr.grace ? p.bless * p.chr.grace.haste : 0)) * (p.scar && p.chr.mask ? 1 + p.chr.mask.haste : 1) * (p.unb ? 1 + p.unb.k.haste : 1); };
  P.phReach = function (p) { return p.chr.grace ? 1 + p.bless * p.chr.grace.range : 1; };
  P.phDrain = function (p) { return p.chr.grace && p.bless > 0 ? Math.pow(1 - p.chr.grace.stamina, p.bless) : 1; };      // 連乘，永遠大於 0
  P.phMove = function (p) { return (p.scar && p.chr.mask ? 1 + p.chr.mask.move : 1) * (p.unb ? 1 + p.unb.k.move : 1) * (this.time < p.rgUntil && p.rgBy ? 1 + p.rgBy.ringMove : 1); };
  P.vexOf = function (p) { return p.vex && this.time < p.vex.until ? 1 - p.vex.slow : 1; };
  P.applyVex = function (q, slow, t, now) {
    if (!q.alive || q.vow || this.steadfast(q) || !(slow > 0)) return;
    const c = q.vex && now < q.vex.until ? q.vex : null;
    if (c && c.slow > slow + EPS) return;                  // 身上的比較重：留著那一個
    if (c && c.slow >= slow - EPS) c.until = Math.max(c.until, now + t); else q.vex = { until: now + t, slow };
  };
  // 這一次命中讓他流血：身上已經有自己放的、比較痛的流血時，不會被比較輕的蓋掉
  P.phBleed = function (q, p, total, time, now) {
    const b = q.bleeds && q.bleeds.find(x => x.a === p.id && x.sid === p.sid), dps = total / time;
    if (b && now < b.until && b.dps > dps) return;
    this.applyBleed(q, p, { bleedDps: dps, bleedTime: time, bleedTick: 1 }, now);
  };

  // ------------------------------------------------------------------ 變幻莫測：出手
  P.fickleAttack = function (p, w, now, want) {
    if (!want || p.swing || !p.fan || now < p.nextFire[p.w]) return;
    const F = p.fan, idx = F.next, f = WEAPONS[idx];
    p.firePressT = -1;
    const cd = Math.max(p.chr.fickle.minGap, this.attackCd(p, f)), rate = f.cooldown / cd;
    p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, cd);
    F.last = idx; this.drawForm(p);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu[f.id] = (p.acc.wu[f.id] || 0) + 1;
    p.blocking = false;
    if (p.unb) this.stepIn(p, f);
    if (f.type === 'gun') {
      const reach = f.range * this.phReach(p), id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({ id, o: p.id, osid: p.sid, w: idx, x: p.x, y: p.y, vx: Math.cos(p.aim) * f.bulletSpeed, vy: Math.sin(p.aim) * f.bulletSpeed, ang: p.aim, dist: 0, max: reach, shot: ++p.shotSeq, rw: this.rewindTicks(p), crit: false });
      const ev = ['shot', p.id, idx, r1(p.x), r1(p.y), [id, Math.round(p.aim * 1000) / 1000]];
      if (reach > f.range + NO_EQ) ev.push(0, Math.round(reach));
      this.events.push(ev);
      return;
    }
    const up = f.windup / rate, on = f.active / rate;
    p.swing = { w: idx, fk: true, hitFrom: now + up, hitTo: now + up + on, end: now + up + on + 0.03, hit: new Set(), evaluated: false, st: {}, rw: this.rewindTicks(p), emp: null };
    this.events.push(['sw', p.id, idx, 0, 0]);
  };
  // 斬斷思維：每次攻擊往目標踏近一步（武器搆得到的距離再多一點以內、前方一百五十度裡最近的人；不會踏過頭）
  P.stepIn = function (p, f) {
    const K = p.unb.k, far = f.range * this.phReach(p) + K.seek; let best = null, bd = far;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q)) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d >= bd || Math.abs(angDiff(Math.atan2(q.y - p.y, q.x - p.x), p.aim)) > 1.31 || !this.losTo(p.x, p.y, q)) continue;
      bd = d; best = q;
    }
    if (!best) return;
    const go = Math.min(K.step, Math.max(0, bd - 13)); if (go < 1) return;
    const a = Math.atan2(best.y - p.y, best.x - p.x);
    p.kvx += Math.cos(a) * go * CFG.KNOCKBACK_DECAY; p.kvy += Math.sin(a) * go * CFG.KNOCKBACK_DECAY;
  };
  // 揮擊中：判定（room.js 的近戰揮擊那一段叫它，和一般的揮擊用同一條時間線）
  P.fickleStrike = function (p, s, now) {
    if (now >= s.hitFrom && (now < s.hitTo || !s.evaluated)) {
      s.evaluated = true;
      const f = WEAPONS[s.w], F = f.form;
      this.meleeArc(p, p.aim, f.range * this.phReach(p), f.arc, s.hit, s.rw, (q, dir) => {
        const back = !!F.back && Math.abs(angDiff(dir, q.aim)) < Math.PI / 2;      // 刀子往前走的方向和他面對的方向一樣 = 從背後
        let kb = f.knockback;
        if (F.pull) kb = -Math.min(F.pull, Math.max(0, this.distTo(q, p.x, p.y) - 14)) * CFG.KNOCKBACK_DECAY;      // 往自己這邊拉，不會拉過頭
        this.damage(q, p, f.damage * (back ? F.back : 1), { kind: 'melee', w: s.w, dir, kb, stun: f.stun, x: q.x, y: q.y, fin: back, pc: F.armor ? { armor: true } : undefined });
        if (!q.alive || !(this.lastDealt > 0)) return;
        if (f.bleed) this.phBleed(q, p, f.bleed.damage, f.bleed.time, now);
        if (F.slow) this.applyVex(q, F.slow, F.slowTime, now);
      }, f.damage);
    }
    if (now >= s.end) p.swing = null;
  };

  // ------------------------------------------------------------------ 滑步（空白鍵）
  P.trySlide = function (p, now, stunned) {
    const S = p.chr.slide, s = p.swing;
    if (p.fPressT < 0) return false;
    if (now - p.fPressT > (s ? SLIDE_BUFFER : CFG.SKILL_BUFFER)) { p.fPressT = -1; return false; }
    if (this.boundMove(p, 'slide')) { p.fPressT = -1; return false; }      // 被絲線束縛
    if (stunned || !p.fan || p.sk !== 0 || p.chold || now < p.lockUntil || now < p.fan.at || (s && !(s.evaluated && now >= s.hitTo - EPS))) return false;
    if (this.modsOf(p, now).mult <= 0) return false;      // 被釘住、被彩燈纏住這些走不動的時候也滑不動
    const cost = p.unb ? 0 : S.cost * p.eq.drainMult * this.phDrain(p);
    if (cost > 0 && (p.ex || p.st < cost)) { p.fPressT = -1; this.events.push(['dry', p.id]); return false; }
    p.fPressT = -1; p.fan.at = now + S.gap;
    p.st = Math.max(0, p.st - cost); if (cost > 0 && p.st <= 0) p.ex = 1;
    const mx = ((p.bits & IN.RIGHT) ? 1 : 0) - ((p.bits & IN.LEFT) ? 1 : 0), my = ((p.bits & IN.DOWN) ? 1 : 0) - ((p.bits & IN.UP) ? 1 : 0);
    const ang = mx || my ? Math.atan2(my, mx) : p.aim;
    const cancel = !!s || now < p.nextFire[p.w];
    p.swing = null; p.nextFire[p.w] = Math.min(p.nextFire[p.w], now);      // 收尾取消：滑完馬上能再出手
    const heavy = Math.min(1, this.slowOf(p) * (this.sides ? this.sides.slow(p) : 1));      // 被緩速的時候滑得比較短
    p.dash = { id: 'slide', cfg: S, slide: true, ang, left: S.distance * heavy };
    p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false;
    p.acc.wu.slide = (p.acc.wu.slide || 0) + 1;
    this.events.push(['qsl', p.id, r2(ang), Math.round(p.x), Math.round(p.y), cancel ? 1 : 0]);
    return true;
  };
  P.updateSlide = function (p, now, stunned) {
    const d = p.dash; if (stunned) { p.dash = null; return; }
    let move = Math.min(d.cfg.speed * DT, d.left);
    const ux = Math.cos(d.ang), uy = Math.sin(d.ang), R = this.walkR(p);
    while (move > 0.001) {
      const s = Math.min(4, move), o = this.map.moveCircle(p.x, p.y, ux * s, uy * s, R), adv = (o.x - p.x) * ux + (o.y - p.y) * uy;
      p.x = o.x; p.y = o.y; move -= s; d.left -= s;
      if (adv < s * 0.3) { p.dash = null; return; }
    }
    if (d.left <= 0.001) p.dash = null;
  };

  // ------------------------------------------------------------------ 神明的加護
  // 可以指定誰：有敵方玩家的模式 = 真人和電腦玩家；喪屍、Boss 模式 = 一隻比較強的喪屍、Boss 的小怪（Boss 本身不算）
  P.preyPool = function (p) {
    const out = [];
    for (const q of this.players.values()) {
      if (q === p || q.gone || q.zb === 2 || q.bo || this.ally(p, q)) continue;
      if (this.coop ? q.zb === 1 && q.alive : !q.zb) out.push(q);
    }
    return out;
  };
  P.pickPrey = function (p, not) {
    let l = this.preyPool(p); if (!l.length) return null;
    if (l.length > 1 && not) l = l.filter(q => q.id !== not);
    if (!this.coop) return l[Math.floor(Math.random() * l.length)];
    let best = null, bs = -1;
    for (const q of l) { const s = menace(q) / (1 + Math.hypot(q.x - p.x, q.y - p.y) / 900); if (s > bs) { bs = s; best = q; } }
    return best;
  };
  P.tickPrey = function (p, now) {
    if (p.prey) {
      const q = this.byId.get(p.prey.id);
      if (q && q.sid === p.prey.sid && !q.gone && (!q.zb || (q.alive && q.bornAt === p.prey.born)) && (!this.ally(p, q) || this.inCov(p, q))) return;
      p.prey = null; p.preyAt = now;
    }
    if (now < p.preyAt) return;
    const q = this.pickPrey(p, p.preyNot); p.preyNot = 0;
    if (q) p.prey = { id: q.id, sid: q.sid, born: q.bornAt }; else p.preyAt = now + PREY_AGAIN;
  };
  P.graceKill = function (a, v, now) {
    if (!a.chr.grace || !a.prey || a.prey.id !== v.id || a.prey.sid !== v.sid) return;
    a.bless++; a.prey = null; a.preyAt = now; a.preyNot = v.id;
    this.events.push(['qbl', a.id, a.bless, Math.round(v.x), Math.round(v.y)]);
  };

  // ------------------------------------------------------------------ 傷害（room.js 的 damage()）
  // 每次攻擊多幾點、暴擊率：不算持續傷害（nobonus）
  P.phCrit = function (a) { return a.chr.grace ? a.bless * a.chr.grace.crit : 0; };
  // 面具：排在所有護甲前面，全額承受；無視護甲的攻擊直接穿過去
  P.maskTake = function (v, dmg) {
    const n = Math.min(v.msk, dmg); v.msk -= n;
    if (v.msk <= 0) { v.msk = 0; v.scar = true; this.events.push(['qmb', v.id, Math.round(v.x), Math.round(v.y)]); }
    return n;
  };
  P.phDealt = function (a, o) {                            // 真的打到人：九格記一筆
    const w = WEAPONS[o.w];
    if (a.fan && w && w.form && (o.kind === 'melee' || o.kind === 'bullet')) a.fan.got |= 1 << w.form.no;
  };

  // ------------------------------------------------------------------ 每個 tick（updatePlayer 最前面，不管正在做什麼都照算）
  P.tickPhantom = function (p, now) {
    if (p.vex && now >= p.vex.until - EPS) p.vex = null;
    if (p.unb && now >= p.unb.until - EPS) { this.events.push(['cs', p.id, 2, 0, p.unb.slot, p.unb.uid]); p.unb = null; }
    if (p.chr.grace) this.tickPrey(p, now);
  };
  P.updateRings = function (now) {
    if (!this.rings.length) return;
    const past = this.tick - 1;
    this.rings = this.rings.filter(r => now < r.until - EPS);
    for (const r of this.rings) for (const q of this.players.values()) {
      if (!q.alive || q.gone || q.air || q.orb) continue;
      const own = q.id === r.o && q.sid === r.osid;
      if (!own && (this.allyOwner(r.o, r.osid, q) || now < q.invulnUntil || now < q.wuUntil)) continue;
      const d = Math.hypot(q.x - r.x, q.y - r.y) - r.r, w = r.k.ringWidth / 2 + PR; let on = Math.abs(d) <= w;
      if (!on && q.hFrom <= past) { const b = this.posAt(q, past), e = Math.hypot(b.x - r.x, b.y - r.y) - r.r; on = d * e < 0 && Math.hypot(b.x - q.x, b.y - q.y) < 60; }      // 衝刺一步就跨過去的也算
      if (!on) continue;
      if (own) { q.rgUntil = now + r.k.ringMoveTime; q.rgBy = r.k; } else this.applyVex(q, r.k.ringSlow, r.k.ringSlowTime, now);
    }
  };

  // ------------------------------------------------------------------ 三個技能
  const alive = (room, o) => { const q = room.byId.get(o.q); return q && q.sid === o.qsid && q.alive && !q.gone && !(q.air && !q.bo) && !room.ally(room.byId.get(o.me), q) ? q : null; };
  P.phTarget = function (p, k, now) {
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range * 0.6, ax = p.x + Math.cos(p.aim) * ad, ay = p.y + Math.sin(p.aim) * ad;
    let best = null, bs = k.pick + PR;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || (q.air && !q.bo) || q.pin || this.ally(p, q) || now < q.invulnUntil || now < q.wuUntil || this.shellOf(q)) continue;
      const far = this.distTo(q, p.x, p.y), sg = this.sightOf(p);
      if (far > k.range + PR || (sg && far > sg)) continue;
      const d = this.distTo(q, ax, ay);
      if (d < bs && this.losTo(p.x, p.y, q)) { bs = d; best = q; }
    }
    return best;
  };
  // 被恐懼、混亂、魅惑的時候也按得出來的那一招（updateSkills 在「不能放技能」之前先問）
  P.tryUnbind = function (p, now) {
    if (!(p.fear || p.charm) || p.mute || p.nl || this.disarmed(p) || now < p.stunUntil || p.swing) return false;
    const cs = this.cOf(p);
    for (let i = 0; i < 3; i++) {
      const k = cs[i];
      if (!k || k.kind !== 'unbind' || p.kPressT[i] < 0 || now - p.kPressT[i] > CFG.SKILL_BUFFER || now < p.ccd[cdKey(k, i)]) continue;
      if (p.xc && this.closedKey(p, i, now)) return false;
      return this.startCharSkill(p, i, k, now);
    }
    return false;
  };
  P.startPhantom = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot);
    if (k.kind === 'unbind') {
      p.ccd[key] = now + k.cooldown; p.unb = { until: now + k.duration, k, slot, uid: u };
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      this.freeMind(p, now); ev(1, r2(k.duration));
      return true;
    }
    if (k.kind === 'furioso') { let miss = 0; for (const i of this.formsOf(p)) if (!(p.fan.got & (1 << WEAPONS[i].form.no))) miss++; if (miss) { ev(0, miss); return true; } }
    const q = this.phTarget(p, k, now);
    if (!q) { ev(6, 0); return true; }                   // 準心附近沒有人：不發動、不進冷卻
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.kvx = 0; p.kvy = 0; p.swing = null; p.reloadEnd = 0; p.moving = true; p.sprinting = false;
    if (k.kind === 'orbit') {
      p.ccd[key] = now + k.cooldown;
      if (this.ctf) this.ctf.spill(p, 1);                 // V0.69：一瞬間繞到目標身邊、打不到——旗子掉在原地
      p.orb = { me: p.id, q: q.id, qsid: q.sid, k, slot, uid: u, t0: now, n: 0, x: q.x, y: q.y };
      ev(1, q.id).push(Math.round(q.x), Math.round(q.y), k.radius);
      p.x = q.x; p.y = q.y; p.hFrom = this.tick;
      return true;
    }
    p.ccd[key] = now + k.missCooldown;                     // 第一下打中才換成完整的冷卻
    const forms = this.formsOf(p), last = WIDX.phgreat, seq = forms.filter(i => i !== last).concat(last);
    p.aim = Math.atan2(q.y - p.y, q.x - p.x);
    p.fur = { me: p.id, ph: 0, q: q.id, qsid: q.sid, k, slot, uid: u, t0: now, ang: p.aim, left: k.range + 8, n: 0, seq, beats: beatsOf(seq.length, k.duration - 0.2), off: [0, 0] };
    ev(1, q.id).push(Math.round(p.x), Math.round(p.y));
    return true;
  };
  P.freeMind = function (p, now) {
    if (p.fear) p.fear = null;
    if (p.charm) this.endCharm(p, now);
  };
  // 環繞、Furioso 進行中（room.js 的 updatePlayer：位置由伺服器決定，其他事都不做）
  P.updatePhantom = function (p, now, stunned) { if (p.orb) this.updateOrbit(p, now, stunned); else this.updateFurioso(p, now); };

  P.updateOrbit = function (p, now, stunned) {
    const o = p.orb, k = o.k, q = alive(this, o);
    p.kvx = 0; p.kvy = 0;
    if (Math.hypot(p.x - o.x, p.y - o.y) > 24) { this.endOrbit(p, now, 1); return; }      // 被結界擋出去、被搬走
    if (!q || Math.hypot(q.x - p.x, q.y - p.y) > 200 || stunned) { this.endOrbit(p, now, 1); return; }      // 目標倒了、飛走了、瞬移到很遠；自己被暈眩
    p.x = o.x = q.x; p.y = o.y = q.y; p.moving = true;
    const t = now - o.t0;
    while (o.n < k.hits && t >= k.duration * (o.n + 0.5) / k.hits - EPS) {
      o.n++;
      const a = o.n * 2.399 + o.t0;
      this.damage(q, p, k.damage, { kind: 'skill', w: charW(o.slot), dir: a, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nobonus: true, fin: false });
      if (o.n === 1 && q.alive && this.lastDealt > 0) this.phBleed(q, p, k.bleed, k.bleedTime, now);
      if (p.orb !== o) return;
      if (!q.alive) { this.endOrbit(p, now, 0); return; }
    }
    if (t >= k.duration - EPS) this.endOrbit(p, now, 0);
  };
  P.endOrbit = function (p, now, why) {
    const o = p.orb; if (!o) return;
    p.orb = null;
    const k = o.k, cx = o.x, cy = o.y, R = this.walkR(p);
    const c = this.map.circleBlocked(cx, cy, R) ? this.freeSpot(cx, cy, R) : { x: cx, y: cy };      // 目標站在牆裡（會穿牆的角色）
    const at = this.firm(() => this.map.moveCircle(c.x, c.y, Math.cos(p.aim) * k.radius, Math.sin(p.aim) * k.radius, R));      // firm：V0.60，環繞完站的地方一定在塔上
    if (p.alive && Math.hypot(p.x - cx, p.y - cy) <= 24) { p.x = at.x; p.y = at.y; p.hFrom = this.tick; }
    p.moving = false; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (o.n > 0) this.addRing(p, cx, cy, k, now);
    this.events.push(['cs', p.id, 2, o.n, o.slot, o.uid, Math.round(p.x), Math.round(p.y), why]);
  };
  P.addRing = function (p, x, y, k, now) {
    this.ringN = (this.ringN || 0) % 60000 + 1;
    this.rings.push({ id: this.ringN, o: p.id, osid: p.sid, x: Math.round(x), y: Math.round(y), r: k.radius, until: now + k.ringTime, k });
    if (this.rings.length > 24) this.rings.shift();
  };

  P.updateFurioso = function (p, now) {
    const f = p.fur, k = f.k, q = alive(this, f); let i;
    p.kvx = 0; p.kvy = 0; p.stunUntil = Math.min(p.stunUntil, now);
    if (f.ph === 0) {                                      // 衝向目標（方向在按下的那一刻就定了，閃得開）
      if (!q) { this.furMiss(p, now); return; }
      let move = Math.min(k.speed * DT, f.left);
      const ux = Math.cos(f.ang), uy = Math.sin(f.ang), R = this.walkR(p);
      while (move > 0.001) {
        if (this.distTo(q, p.x, p.y) <= k.hitRadius && this.losTo(p.x, p.y, q)) {
          f.off = [p.x - q.x, p.y - q.y];
          this.furStrike(p, q, f, now);
          if (p.fur !== f) return;
          if (!(this.lastDealt > 0)) { this.furMiss(p, now); return; }      // 被盾完全擋下、無敵：不算命中
          f.ph = 1; f.t0 = now; p.ccd[cdKey(k, f.slot)] = now + k.cooldown; p.fan.got = this.gotBase(p);
          this.events.push(['cs', p.id, 8, q.id, f.slot, f.uid, Math.round(p.x), Math.round(p.y)]);
          if (!q.alive) this.endFurioso(p, now);
          return;
        }
        const s = Math.min(4, move), o = this.map.moveCircle(p.x, p.y, ux * s, uy * s, R), adv = (o.x - p.x) * ux + (o.y - p.y) * uy;
        p.x = o.x; p.y = o.y; move -= s; f.left -= s;
        if (adv < s * 0.4) { this.furMiss(p, now); return; }
      }
      if (f.left <= 0.001) this.furMiss(p, now);
      return;
    }
    const t = now - f.t0;
    if (!q || Math.hypot(q.x - p.x, q.y - p.y) > k.leash) { this.endFurioso(p, now); return; }
    this.furStand(p, q, f);                                // 目標走到哪，他就在同一側跟到哪
    while (f.n < f.seq.length && t >= f.beats[f.n] - EPS) {
      this.furStrike(p, q, f, now);
      if (p.fur !== f) return;
      if (!q.alive) { this.endFurioso(p, now); return; }
    }
    if (t >= k.duration - EPS) this.endFurioso(p, now);
  };
  // 站在目標的某個方向（隔著牆就貼在牆邊）
  P.furStand = function (p, q, f) {
    const R = this.walkR(p), c = this.map.circleBlocked(q.x, q.y, R) ? this.freeSpot(q.x, q.y, R) : q;
    const o = this.firm(() => this.map.moveCircle(c.x, c.y, f.off[0], f.off[1], R));      // firm：V0.60
    p.x = o.x; p.y = o.y; p.moving = true;
    if (Math.hypot(q.x - p.x, q.y - p.y) > 0.5) p.aim = Math.atan2(q.y - p.y, q.x - p.x);
  };
  P.furStrike = function (p, q, f, now) {
    const k = f.k, w = f.seq[f.n], last = f.n === f.seq.length - 1, no = WEAPONS[w].form.no;
    if (f.n > 0) {
      const a = f.ang + Math.PI + TURN[f.n % TURN.length], d = REACH[no];
      f.off = [Math.cos(a) * d, Math.sin(a) * d]; p.hFrom = this.tick;
      this.furStand(p, q, f);
    }
    f.n++;
    const dir = Math.hypot(q.x - p.x, q.y - p.y) > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim, free = !this.unmovable(q);
    this.events.push(['qfs', p.id, q.id, f.n, w, Math.round(p.x), Math.round(p.y), r2(dir), last ? 1 : 0]);
    this.damage(q, p, last ? k.finish : k.damage, { kind: 'skill', w: charW(f.slot), dir, kb: last && free ? k.knockback : 0, stun: last && (free || this.openStun(q)) ? k.stun : 0, x: q.x, y: q.y, nocrit: true, fin: last });
  };
  P.furMiss = function (p, now) {
    const f = p.fur; p.fur = null; p.moving = false; p.lockUntil = Math.max(p.lockUntil, now + 0.2);
    this.events.push(['cs', p.id, 5, 0, f.slot, f.uid]);
  };
  P.endFurioso = function (p, now) {
    const f = p.fur; if (!f) return;
    p.fur = null; p.moving = false; p.lockUntil = Math.max(p.lockUntil, now + f.k.recover); p.hFrom = this.tick;
    this.events.push(['cs', p.id, 2, f.n, f.slot, f.uid]);
  };
  // 被抓住、被吞、離開：中斷
  P.phBreak = function (p, now) { if (p.orb) this.endOrbit(p, now, 1); if (p.fur) this.endFurioso(p, now); };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.phAct = function (p) { return p.orb ? ACT.ORBIT : (p.fur ? ACT.FURIOSO : (p.dash && p.dash.slide ? ACT.SLIDE : 0)); };
  P.phBits = function (p) { return { scar: !!p.scar, unbind: !!p.unb, vex: !!p.vex && this.time < p.vex.until }; };
  P.phSnap = function (p, msg, now) {
    const dim = p.alive ? this.sightOf(p) : 0;
    if (this.rings.length) {
      const l = this.rings.filter(r => !dim || r.o === p.id || Math.hypot(r.x - p.x, r.y - p.y) < dim + r.r).map(r => [r.id, r.x, r.y, r.r, r2(Math.max(0, r.until - now)), r.o === p.id || this.allyOwner(r.o, r.osid, p) ? 1 : 0]);
      if (l.length) msg.rg = l;
    }
    if (p.vex && now < p.vex.until) msg.me.vx = [r2(p.vex.until - now), Math.round(p.vex.slow * 100)];
    if (!p.fan) return;
    let prey = 0;
    if (p.prey) { const q = this.byId.get(p.prey.id); prey = q && q.wr && !this.ally(p, q) ? -1 : p.prey.id; }      // 偽裝中的皮行者：連編號都不送（server/skinwalker.js 的規矩）
    msg.me.vf = [p.unb ? -1 : WEAPONS[p.fan.next].form.no, p.fan.got, p.msk, p.bless, prey, r2(Math.max(0, p.fan.at - now)), p.unb ? r2(Math.max(0, p.unb.until - now)) : 0, p.scar ? 1 : 0];
  };
  P.phSees = function (p, e) { return e[0] === 'qbl' ? e[1] === p.id : undefined; };
  P.debugPhantom = function (p, d) {
    const now = this.time;
    if (d.clear) { this.phDrop(p); this.phSweep(p); p.vex = null; p.bless = 0; p.prey = null; if (p.fan) { p.fan.got = this.gotBase(p); p.fan.at = 0; } this.phSpawn(p); }
    if (p.fan && WIDX[d.next] !== undefined && WEAPONS[WIDX[d.next]].form) p.fan.next = WIDX[d.next];
    if (p.fan && d.got !== undefined) p.fan.got = d.got === 'all' ? this.gotAll(p) : d.got | 0;
    if (Number.isInteger(d.bless)) p.bless = Math.max(0, d.bless);
    if (Number.isInteger(d.prey)) { const q = this.byId.get(d.prey); p.prey = q ? { id: q.id, sid: q.sid, born: q.bornAt } : null; }
    if (Number.isFinite(d.msk)) p.msk = d.msk;
    if (d.scar !== undefined) { p.scar = !!d.scar; if (p.scar) p.msk = 0; }
    if (Number.isFinite(d.unb)) { const k = CHARS.skillOfKind(p.chr, 'unbind'); p.unb = k && d.unb > 0 ? { until: now + d.unb, k, slot: k.slot === undefined ? 0 : k.slot, uid: k.uid } : null; }
    if (d.ring) { const k = CHARS.skillOfKind(p.chr, 'orbit') || CHARS.skillOfKind(CHARS.get('phantom'), 'orbit'); this.addRing(p, d.ring.x, d.ring.y, k, now); }
    if (d.vex) this.applyVex(p, d.vex.slow, d.vex.t, now);
  };
  P.debugPhantomState = function (p) {
    return {
      fan: p.fan ? { next: WEAPONS[p.fan.next].id, last: p.fan.last >= 0 ? WEAPONS[p.fan.last].id : null, got: p.fan.got, slide: Math.max(0, p.fan.at - this.time) } : null,
      msk: p.msk, scar: p.scar, bless: p.bless, prey: p.prey ? p.prey.id : 0, unb: p.unb ? p.unb.until - this.time : 0, orb: p.orb ? { q: p.orb.q, n: p.orb.n } : null,
      fur: p.fur ? { ph: p.fur.ph, n: p.fur.n, q: p.fur.q } : null, vex: p.vex && this.time < p.vex.until ? { slow: p.vex.slow, left: p.vex.until - this.time } : null, rings: this.rings.map(r => ({ x: r.x, y: r.y, r: r.r, o: r.o, left: r.until - this.time }))
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  const steadfast = P.steadfast, lureMove = P.lureMove, stepEq = P.stepEq, applyFear = P.applyFear, applyCharm = P.applyCharm, applyFlee = P.applyFlee;
  P.steadfast = function (p) { return !!p.fur || steadfast.call(this, p); };
  P.lureMove = function (p) { return lureMove.call(this, p) * (p.scar || p.unb || p.rgUntil ? this.phMove(p) : 1); };
  P.stepEq = function (p) { const e = stepEq.call(this, p); return p.bless > 0 && p.chr.grace ? Object.assign({}, e, { drainMult: e.drainMult * this.phDrain(p) }) : e; };
  P.applyFear = function (v) { if (v.unb) return; return applyFear.apply(this, arguments); };
  if (applyCharm) P.applyCharm = function (v) { if (v.unb) return false; return applyCharm.apply(this, arguments); };
  if (applyFlee) P.applyFlee = function (v) { if (v.unb) return false; return applyFlee.apply(this, arguments); };
}

module.exports = { install, PH_KINDS, beatsOf };
