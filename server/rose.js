'use strict';
/*
 * PIXEL ARENA V0.62 - 角色「快樂玫瑰」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.62」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   別人加在身上的（任何角色）：
 *   p.bls    快感 { n 幾層, until, by, sid 最後附上的人 }
 *   p.blsL   被引爆過：到什麼時候以前不會再累積快感
 *   p.rapt   狂喜與戒斷 { t0, until, by }：混亂本身沿用巫妖的那一種（p.fear：受到的傷害 × taken、不能放技能），這裡只記哪一段是快樂玫瑰給的（畫面要分前半、後半）。
 *            混亂被清掉（淨化、時間到）它就跟著沒了；它被清掉，混亂也跟著結束
 *   p.rroot  被尾尖刺中、定身到什麼時候（走不動；照樣能轉身、攻擊）
 *   快樂玫瑰自己：
 *   p.glee   嬉皮笑臉的移速 { until, add }
 *   p.swl    正在蓄力「小腦袋瓜要爆炸嘍」{ q, qsid 目標, t0, until, k, slot, uid }
 * ── 規則 ────────────────────────────────────────────────────
 *   柔體（角色的 supple）：傷害種類是 'bullet' 的（槍、咒言、卷軸這種射出去的普攻）完全無效——不扣血、不扣護甲、不擊退，附加效果（蝴蝶、咒印、凋零、音波的攻速…）也都不會附上。
 *     技能（包括用技能射出去的東西）、爆炸、範圍效果、近戰照常。判斷在 room.js 的 damage() 最前面（softBody）。
 *   快感：傷害真的打到人（扣到生命或護甲）才會附上；被盾完全擋下、重生無敵都不算。敵我分明：隊友身上不會有。「誓約」生效中、被引爆後的 lock 秒內不會累積。
 *   每次施放命中回復一次（生命上限 × heal）；普攻附上的快感、引爆都不回復。
 *   引爆（R）：範圍內、滿 need 層的敵人，不看牆（快感已經在身上）。傷害不看盾牌，護甲照樣吸收。重生無敵、「熱身完畢」無敵中的人不會被引爆（層數留著）。
 *   狂喜與戒斷：confuse + (層數 − need) × extra 秒的混亂。Boss 只有 bossMult 成的時間；「誓約」、荒魂、站在指揮台上這種完全免疫控制的照舊免疫；「不屈」這種減半不算。
 *   小腦袋瓜要爆炸嘍（pop）：蓄力中可以慢慢走，不能攻擊、不能放別的技能。時間到：目標直接死亡（走 slay：不墜王座、熱身完畢、金線、保存神域的宣告、震怒之日照常生效；
 *     Boss 改成一次的傷害上限；站在指揮台上的人壞掉的是台子）。目標的快感在結算時清掉。
 *     中斷（冷卻改成 failCooldown）：自己被暈眩、抓住、釘住、魅惑、擲出去或擊殺；目標不在了、快感掉到 need 層以下、離開 leash。混亂和震懾不會中斷（使用者指定的只有暈眩、抓住、擊殺）。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['jba', 被附上的人, 快樂玫瑰, 現在幾層, 這次加了幾層]
 *   ['jbh', 快樂玫瑰, 回復了多少]
 *   ['jbx', 被引爆的人, 快樂玫瑰, x, y, 引爆了幾層, 狂喜與戒斷幾秒（0 = 免疫）]
 *   ['jrf', 快樂玫瑰, x, y, 方向]                                       柔體把遠程普攻彈開
 *   ['jpp', 目標, 快樂玫瑰, x, y, 1 死了 / 0 沒死, 1 = 沒有頭（不做頭的動畫）]
 *   ['cs', 快樂玫瑰, 階段, 數字, 格, uid, …]
 *     thrust 1 刺出去（數字 = 刺中誰，0 = 沒中；第 7、8 個：方向、刺了多遠）
 *     giggle 1 笑出來（數字 = 打中幾人；第 7 ~ 9 個：x, y, 半徑）
 *     pop    5 開始蓄力（數字 = 幾秒；第 7 個：目標）、1 炸開（數字 = 目標）、4 中斷（數字 = 原因：1 自己被控制、2 目標不在了、3 快感不夠了、4 太遠、5 自己倒下；第 7 個：目標）、
 *            0 沒有可以放的對象（數字 2 = 準心指著的人有「月長石」，不能當目標；V0.66）
 *     climax 1 引爆（數字 = 引爆了幾人；第 7 ~ 9 個：x, y, 半徑）、0 = 附近沒有滿層的人
 * 快照：
 *   msg.bl  [[誰, 快感幾層, 還剩幾秒, 狂喜與戒斷：0 沒有 / 1 前半 / 2 後半], …]      看得到的人和自己
 *   msg.sw  [[快樂玫瑰, 目標, 還剩幾秒, 一共幾秒], …]                                  正在脹大的頭（看得到目標或快樂玫瑰的人）
 *   me.rz   [狂喜與戒斷還剩幾秒, 一共幾秒, 定身還剩幾秒, 嬉皮笑臉的移速還剩幾秒, 蓄力還剩幾秒, 蓄力的目標, 幾秒內不會再累積快感]      有任何一項才送
 *
 * 測試指令（PA_TEST_HOOKS）：rose { bliss: 幾層, by: 誰附的, t: 幾秒, lock: 幾秒, rapt: 幾秒, root: 幾秒, glee: 幾秒, luck: 0 ~ 1（普攻附上快感的機率固定成這個數字，-1 = 照設定）, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const PR = CFG.PLAYER_R, BLISS_W = weaponConfig.blissW;
const ROSE_KINDS = { thrust: 1, giggle: 1, pop: 1 };

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.roseInit = function (p) { Object.assign(p, { bls: null, blsL: 0, rapt: null, rroot: 0, glee: null, swl: null, roseLuck: -1 }); };
  P.roseClear = function (p) { p.bls = null; p.blsL = 0; p.rapt = null; p.rroot = 0; p.glee = null; p.swl = null; };
  P.roseOn = function (p) { return !!(p.bls || p.rapt || p.rroot || p.glee || p.swl); };
  // kill() 裡：v 倒下了
  P.roseDeath = function (v) { if (v.swl) this.swellEnd(v, this.time, 5); this.roseClear(v); };
  // 柔體：這一下是不是完全無效
  P.softBody = function (v, a, o) {
    if (!v.chr.supple || o.kind !== 'bullet' || !a || a === v) return false;
    this.events.push(['jrf', v.id, Math.round(o.x), Math.round(o.y), r2(o.dir)]);
    return true;
  };

  // ------------------------------------------------------------------ 快感
  // 回傳有沒有附上
  P.addBliss = function (v, a, n, now) {
    const B = a.chr.thrill; if (!B || !v.alive || !(n > 0) || v.vow || this.ally(a, v) || now < v.blsL - EPS) return false;
    const b = v.bls || (v.bls = { n: 0, until: 0, by: 0, sid: 0 }), was = b.n;
    b.n = Math.min(B.max, b.n + n); b.until = now + B.time; b.by = a.id; b.sid = a.sid;
    this.events.push(['jba', v.id, a.id, b.n, b.n - was]);
    return true;
  };
  // 一次施放只回一次：呼叫的人自己記有沒有回過
  P.blissHeal = function (a) {
    const B = a.chr.thrill; if (!B || !a.alive || !(B.heal > 0) || !this.canHeal(a)) return;
    const h = this.heal(a, Math.max(1, Math.round(a.maxHp * B.heal))), got = (h ? h.hp + h.ov : 0);
    if (got > 0) this.events.push(['jbh', a.id, got]);
  };
  // 花尾真的打到人（room.js 的近戰揮擊）
  P.roseWhip = function (p, q, w, now) {
    if (!p.chr.thrill || !q.alive) return;
    if (Math.random() < (p.roseLuck >= 0 ? p.roseLuck : w.thrill)) this.addBliss(q, p, 1, now);
  };
  // 狂喜與戒斷：n = 引爆了幾層。回傳幾秒（0 = 免疫）
  P.rapture = function (v, a, n, now) {
    const B = a.chr.thrill; if (!v.alive || v.vow || this.steadfast(v) || this.aloft(v) || v.absn) return 0;
    const t = (B.confuse + Math.max(0, n - B.need) * B.extra) * (v.bo ? B.bossMult : 1); if (!(t > 0)) return 0;
    this.applyFear(v, a, { duration: t, taken: B.taken }, 1, now);
    if (!v.fear) return 0;
    v.rapt = { t0: now, until: now + t, by: a.id };
    return t;
  };
  // 圈裡的敵人（滯空的不算）。穿牆
  P.roseFoes = function (p, x, y, r) {
    const out = [];
    for (const q of this.players.values()) if (q !== p && q.alive && !q.gone && !q.air && !this.ally(p, q) && this.distTo(q, x, y) <= r + PR && !(this.story && !this.story.canHurt(q, p))) out.push(q);
    return out;
  };

  // ------------------------------------------------------------------ R：引爆
  P.startClimax = function (p, k, now, ev) {
    const B = p.chr.thrill, list = this.roseFoes(p, p.x, p.y, k.radius).filter(q => q.bls && q.bls.n >= B.need && now >= q.invulnUntil && now >= q.wuUntil);
    if (!list.length) { ev(0, 0); return; }
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.ccd[k.cdUid] = now + k.cooldown; p.reloadEnd = 0; p.blocking = false;
    ev(1, list.length).push(Math.round(p.x), Math.round(p.y), Math.round(k.radius));
    for (const q of list) {
      const n = q.bls.n, x = Math.round(q.x), y = Math.round(q.y), e = ['jbx', q.id, p.id, x, y, n, 0];
      q.bls = null; q.blsL = now + B.lock; this.events.push(e);
      this.damage(q, p, k.damage, { kind: 'skill', w: BLISS_W, dir: Math.atan2(q.y - p.y, q.x - p.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, fin: true });
      if (q.alive) e[6] = r2(this.rapture(q, p, n, now));
      if (!p.alive) break;
    }
  };

  // ------------------------------------------------------------------ Q / E / C
  P.startRose = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot), B = p.chr.thrill;
    if (k.kind === 'pop') {
      const q = this.popTarget(p, k, now);
      if (!q) { ev(0, this.popMoon ? 2 : 0); return true; }      // 沒有對象：不進冷卻（數字 2 = 準心指著的人有月長石，V0.66）
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.reloadEnd = 0; p.blocking = false; p.swing = null;
      p.ccd[key] = now + k.cooldown;
      p.swl = { q: q.id, qsid: q.sid, t0: now, until: now + k.charge, k, slot, uid: u };
      ev(5, r2(k.charge)).push(q.id);
      return true;
    }
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.reloadEnd = 0; p.blocking = false;
    p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'thrust') {
      const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
      let len = k.range; const wall = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
      if (wall) len = Math.max(0, Math.hypot(wall.x - p.x, wall.y - p.y));
      let best = null, ba = 1e9;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || (this.story && !this.story.canHurt(q, p))) continue;
        const qn = this.nearLine(q, p.x, p.y, ux, uy, len), dx = qn.x - p.x, dy = qn.y - p.y, along = dx * ux + dy * uy, br = this.bodyR(q);
        if (along < -br || along > len + br || along >= ba || Math.abs(dx * uy - dy * ux) > k.width + br || !this.losTo(p.x, p.y, q)) continue;
        ba = along; best = q;
      }
      const e = ev(1, 0); e.push(r2(p.aim), Math.round(best ? Math.max(0, Math.min(len, ba)) : len));
      if (!best) return true;
      const had = !!best.bls && best.bls.n > 0;
      this.damage(best, p, k.damage, { kind: 'skill', w: skillW(k, slot), dir: p.aim, kb: 0, stun: 0, x: best.x, y: best.y, nocrit: true });
      if (!(this.lastDealt > 0)) return true;
      e[3] = best.id; this.blissHeal(p);
      if (!best.alive) return true;
      this.addBliss(best, p, had ? k.stacksMore : k.stacks, now);
      if (k.root > 0 && !best.vow && !best.bo && !this.steadfast(best) && !best.absn) { best.rroot = Math.max(best.rroot, now + k.root); best.moving = false; }
      return true;
    }
    // giggle
    const e = ev(1, 0); let n = 0; e.push(Math.round(p.x), Math.round(p.y), Math.round(k.radius));
    p.glee = { until: now + k.speedTime, add: k.speed };
    for (const q of this.roseFoes(p, p.x, p.y, k.radius)) {
      this.damage(q, p, k.damage, { kind: 'skill', w: skillW(k, slot), dir: Math.atan2(q.y - p.y, q.x - p.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true });
      if (!(this.lastDealt > 0)) continue; n++;
      if (q.alive) { this.applyVex(q, k.slow, k.slowTime, now); this.addBliss(q, p, k.stacks, now); }
      if (!p.alive) break;
    }
    e[3] = n; if (n && p.alive) this.blissHeal(p);
    return true;
  };
  // 準心指著的、滿層的敵人：離「自己到準心那一段」不超過 pick，分數 = 離那一段多遠 + 離準心多遠 × 0.25（和開幕找目標一樣）。不看牆
  P.popTarget = function (p, k, now) {
    const B = p.chr.thrill, ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range, ux = Math.cos(p.aim), uy = Math.sin(p.aim), ax = p.x + ux * ad, ay = p.y + uy * ad;
    let best = null, bs = 1e9; this.popMoon = false;
    for (const q of this.roseFoes(p, p.x, p.y, k.range)) {
      if (this.moonProof && this.moonProof(q)) { const mn = this.nearLine(q, p.x, p.y, ux, uy, ad), ml = Math.max(0, Math.min(ad, (mn.x - p.x) * ux + (mn.y - p.y) * uy)); if (Math.hypot(mn.x - p.x - ux * ml, mn.y - p.y - uy * ml) <= k.pick + PR) { this.popMoon = true; this.moonNote(q, 6, now); } continue; }      // V0.66：月長石——不能當目標
      if (!q.bls || q.bls.n < B.need || now < q.invulnUntil || (this.tk && this.tkSafe(q)) || (this.casino && this.casino.safe(q, p))) continue;
      const qn = this.nearLine(q, p.x, p.y, ux, uy, ad), dx = qn.x - p.x, dy = qn.y - p.y, along = Math.max(0, Math.min(ad, dx * ux + dy * uy)), sd = Math.hypot(dx - ux * along, dy - uy * along);
      if (sd > k.pick + PR) continue;
      const sc = sd + this.distTo(q, ax, ay) * 0.25; if (sc < bs) { bs = sc; best = q; }
    }
    return best;
  };
  P.tickSwell = function (p, now) {
    const s = p.swl, k = s.k, q = who(this, s.q, s.qsid), B = p.chr.thrill;
    if (now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.air || p.xh) { this.swellEnd(p, now, 1); return; }
    if (!q || !q.alive || !B) { this.swellEnd(p, now, 2); return; }
    if (!q.bls || q.bls.n < B.need) { this.swellEnd(p, now, 3); return; }
    if (this.distTo(q, p.x, p.y) > k.leash + PR) { this.swellEnd(p, now, 4); return; }
    if (now < s.until - EPS) return;
    p.swl = null; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    const x = Math.round(q.x), y = Math.round(q.y), bare = q.chr.headless ? 1 : 0, w = skillW(k, s.slot), dir = Math.atan2(q.y - p.y, q.x - p.x), e = ['jpp', q.id, p.id, x, y, 0, bare];
    this.events.push(['cs', p.id, 1, q.id, s.slot, s.uid]); this.events.push(e);
    q.bls = null;
    if (q.pod && !q.bo) this.podSave(q);                  // 站在指揮台上：壞掉的是台子
    else if (now >= q.invulnUntil) this.slay(q, p, { w, dir });
    if (!q.alive) e[5] = 1;
    if (p.alive) this.blissHeal(p);
  };
  // why：1 自己被控制、2 目標不在了、3 快感不夠了、4 太遠、5 自己倒下、0 不提示（重生、換角色）
  P.swellEnd = function (p, now, why) {
    const s = p.swl; if (!s) return; p.swl = null; if (!why) return;
    const key = cdKey(s.k, s.slot); p.ccd[key] = Math.min(p.ccd[key], now + s.k.failCooldown);
    this.events.push(['cs', p.id, 4, why, s.slot, s.uid, s.q]);
  };

  // ------------------------------------------------------------------ 每個 tick
  P.tickRose = function (p, now) {
    if (p.bls && now >= p.bls.until - EPS) p.bls = null;
    if (p.rapt && (now >= p.rapt.until - EPS || !p.fear)) p.rapt = null;
    if (p.rroot && now >= p.rroot - EPS) p.rroot = 0;
    if (p.glee && now >= p.glee.until - EPS) p.glee = null;
    if (p.swl) this.tickSwell(p, now);
  };
  P.roseAct = function (p) { return p.swl ? ACT.SWELL : 0; };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.roseSnap = function (p, msg, now) {
    let l = null, s = null; const left = (t) => r1(Math.max(0, t - now)), seen = new Set();
    for (const r of msg.p) {
      const q = this.byId.get(r[0]); if (!q) continue; seen.add(q.id);
      if (q.bls || q.rapt) (l || (l = [])).push([q.id, q.bls ? q.bls.n : 0, q.bls ? left(q.bls.until) : 0, q.rapt ? (now - q.rapt.t0 < (q.rapt.until - q.rapt.t0) / 2 ? 1 : 2) : 0]);
    }
    if (l) msg.bl = l;
    for (const a of this.players.values()) { const w = a.swl; if (w && (seen.has(a.id) || seen.has(w.q) || a === p || w.q === p.id)) (s || (s = [])).push([a.id, w.q, r2(Math.max(0, w.until - now)), r2(w.until - w.t0)]); }
    if (s) msg.sw = s;
    const ra = p.rapt, sw = p.swl, lock = p.blsL > now ? p.blsL - now : 0;
    if (ra || p.rroot > now || p.glee || sw || lock) msg.me.rz = [ra ? r2(Math.max(0, ra.until - now)) : 0, ra ? r2(ra.until - ra.t0) : 0, p.rroot > now ? r2(p.rroot - now) : 0, p.glee ? r2(Math.max(0, p.glee.until - now)) : 0, sw ? r2(Math.max(0, sw.until - now)) : 0, sw ? sw.q : 0, r1(lock)];
  };
  P.roseSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'jba': case 'jbh': { if (e[1] === p.id || e[2] === p.id) return true; const q = this.byId.get(e[1]); return !q || this.near(p, q.x, q.y, R); }
      case 'jbx': case 'jpp': return e[1] === p.id || e[2] === p.id || this.near(p, e[3], e[4], R + 200);      // 頭炸開：遠一點也看得到
      case 'jrf': return e[1] === p.id || this.near(p, e[2], e[3], R);
      default: return undefined;
    }
  };
  P.debugRose = function (p, d) {
    const now = this.time;
    if (d.clear) { if (p.rapt) p.fear = null; this.roseClear(p); }
    if (Number.isInteger(d.bliss)) { const a = this.byId.get(d.by) || p; p.bls = d.bliss > 0 ? { n: d.bliss, until: now + (d.t || 8), by: a.id, sid: a.sid } : null; }
    if (Number.isFinite(d.lock)) p.blsL = d.lock > 0 ? now + d.lock : 0;
    if (Number.isFinite(d.rapt)) { const a = this.byId.get(d.by) || p; p.fear = null; p.rapt = null; if (d.rapt > 0) { this.applyFear(p, a, { duration: d.rapt, taken: 1.3 }, 1, now); p.rapt = { t0: now, until: now + d.rapt, by: a.id }; } }
    if (Number.isFinite(d.root)) p.rroot = d.root > 0 ? now + d.root : 0;
    if (Number.isFinite(d.glee)) p.glee = d.glee > 0 ? { until: now + d.glee, add: 0.3 } : null;
    if (Number.isFinite(d.luck)) p.roseLuck = d.luck;
  };
  P.debugRoseState = function (p) {
    const now = this.time;
    return { bliss: p.bls ? p.bls.n : 0, blissLeft: p.bls ? p.bls.until - now : 0, blissLock: Math.max(0, p.blsL - now), rapt: p.rapt ? p.rapt.until - now : 0, root: Math.max(0, p.rroot - now), glee: p.glee ? p.glee.until - now : 0, swell: p.swl ? { q: p.swl.q, left: p.swl.until - now } : null };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  // 定身 = 走不動；嬉皮笑臉的移速。伺服器和瀏覽器的移動預測都看 me.cm（接在 lureMove 裡）
  const lureMove = P.lureMove;
  P.lureMove = function (p) { if (p.rroot && this.time < p.rroot) return 0; const m = lureMove.call(this, p); return p.glee && this.time < p.glee.until ? m * (1 + p.glee.add) : m; };
}

module.exports = { install, ROSE_KINDS };
