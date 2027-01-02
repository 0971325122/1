'use strict';
/*
 * PIXEL ARENA V0.71 - 角色「傷害控制」這一類角色的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料、武器資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.71」就看得到每一個接點）。
 * **要排在最後面**（如意後面）：它包了 slowOf、interrupt 和所有會送事件的控制。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.zapT  「糾正」電擊的那一下到什麼時候（這段時間不能走、不能出手）
 *   p.med   「緊急醫療」施放中 { t0, k, q, qsid 隊友 }
 *   p.aid   「緊急醫療」的持續回復（任何人）{ by, bysid, left 還要回復多少, next 下一次, until, rate }
 *   p.dcAt  下一次什麼時候可以再送「無效」的事件
 *   處決用抓取那一套：p.fs.id = 'purge'（room.js 的 updateGrab），期間的無敵用 p.wuUntil
 *
 * ── 老大哥的意志（doctrine）────────────────────────────────────
 *   免疫的狀態（CALM，shared/status.js BAD 的一部分）：會送事件的在入口擋掉，其餘每個 tick 清兩次（輪到她之前、所有位移算完之後），所以沒有一刻會生效。
 *     暈眩（含撲倒、跪倒、掀到半空）、硬直、定身（金釘、彩燈、尾尖、固定在半空）、緩速（所有來源）、魅惑、恐懼、驚惶、混亂、沉默、束縛（赤紅絲線），以及身上的火。
 *   燃燒：damage() 的 o.burn（身上的火每一跳、站在燒著的地面上）→ 完全沒有作用。**之後加新的火，傷害那一行要寫 burn: true。**
 *   爆炸：damage() 的 kind 'explosion'（手榴彈、飛彈、砲彈的波及、整人玩具、車毀）→ 完全沒有作用。水晶燈、從塔上掉下來的人是被砸到，不算爆炸（CRUSH）。
 *   照常有效：擊退、拉扯、抓取（含喪屍的撕咬）、流血、中毒、致盲、視野變暗、凋零的減傷害、層數類（咒印、蝴蝶、快感）、封住技能（道破、Close）、直接擊殺。
 *
 * ── 傷害控制（triage）── damage() 裡：kind 'bullet' 或 o.proj（技能射出去的東西）的傷害 × (1 − ranged)；真實傷害、直接處決不算。體力消耗在 shared/characters.js 的 mods。
 *
 * ── 糾正（rectify）──
 *   準心 pick px 內、離自己 range px 內、中間沒有牆、同一層樓的敵人裡離準心最近的。沒有就不發動、不進冷卻（階段 6）。
 *   移動到他靠自己這一側 gap px 的地方（站不下就找旁邊的），面向他；暈眩照一般的規則（免疫暈眩的人只會被貼身）。沒有傷害。算位移招式（帶著的禮物、旗子會掉）。
 *
 * ── 處決（purge）──
 *   沿用抓取：findGrabTarget（k.force = 盾擋不住）、seize、updateGrab、endGrab。傷害是一般傷害（V0.71.1，使用者指定；V0.71 是固定的真實傷害）：護甲、減傷、模式倍率照算，不暴擊；被抓住的人舉不了盾。沒抓到人冷卻 whiffCooldown。
 *   抓住的那一刻起無敵（p.wuUntil），結束（時間到、對方倒下、對方不見了）就解除。
 *
 * ── 緊急醫療（aux 'medkit'）──
 *   準心 pick px 內、離自己 range px 內、中間沒有牆的隊友（不含自己、召喚物、坐在車裡的人）。沒有就不發動（階段 0）。
 *   施放中：對方倒下、離開 leash px、自己被擊退（被推的速度超過 SHOVE）或被抓住就中斷，冷卻改成 breakCooldown。施放完：立刻回復 heal，接著每秒 regen，共 time 秒；再用一次只重新計時。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['Mim', 她, 0 控制 / 1 爆炸 / 2 火, x, y]                     免疫了一次（同一個人 0.5 秒最多一次）
 *   ['Mhl', 隊友, 她, 立刻回復了多少, x, y]                       醫療包生效
 *   ['cs', 她, 階段, 數字, 格, uid, …]
 *     rectify  1 發動（數字 = 目標；第 7 ~ 11 個：起點 x, y, 終點 x, y, 1 = 真的暈到了）、6 沒有目標
 *     purge    1 抓到（數字 = 目標）、6 沒抓到、2 結束（endGrab 送的：劈了幾下、格、uid、目標、原因）
 *     medkit   0 沒有目標（只給自己）、3 開始施放（數字 = 隊友）、1 用完了（數字 = 隊友）、4 中斷（數字 1 = 被擊退或抓住、0 = 對方不見了）
 * 快照：
 *   msg.aid [[誰, 還剩幾秒], …]     身上有持續回復的人（看得到的人、自己、隊友）
 *   me.med  [施放了幾秒, 要幾秒, 隊友]     自己正在施放
 *
 * 測試指令（PA_TEST_HOOKS）：minilove { aid: 秒, zap: 1, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { ACT, weaponConfig } = require('../shared/weapons.js');
const STATUS = require('../shared/status.js');

const PR = CFG.PLAYER_R, DT = CFG.DT;
const DC_KINDS = { rectify: 1, purge: 1 };
// 免疫哪些狀態（shared/status.js 的 key）
const CALM = ['stunUntil', 'flinchUntil', 'topUntil', 'kneel', 'chill', 'charm', 'fear', 'mute', 'nl', 'bsl', 'fsl', 'pitS', 'hxf', 'pan', 'ember', 'tangle', 'empt', 'bind', 'scorch', 'xh', 'vex', 'sear', 'cin', 'rroot', 'mire', 'lft'];
const CALMED = STATUS.BAD.filter((d) => CALM.indexOf(d.key) >= 0);
const CRUSH = { [weaponConfig.index.chandelier]: 1, [weaponConfig.index.fallenbody]: 1 };      // 被砸到，不是爆炸
const SHOVE = 40, NOTE_GAP = 0.5;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, charW } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.dcInit = function (p) { Object.assign(p, { zapT: 0, med: null, aid: null, dcAt: 0 }); };
  P.dcClear = function (p) { p.zapT = 0; p.med = null; p.aid = null; };
  P.dcOn = function (p) { return !!(p.chr.doctrine || p.med || p.aid); };
  P.dcAct = function (p, now) { return p.med ? ACT.MEDIC : now < p.zapT ? ACT.ZAP : p.fs && p.fs.id === 'purge' ? ACT.PURGE : 0; };
  P.dcNote = function (p, why) { const now = this.time; if (now < p.dcAt) return; p.dcAt = now + NOTE_GAP; this.events.push(['Mim', p.id, why, Math.round(p.x), Math.round(p.y)]); };

  // ------------------------------------------------------------------ 老大哥的意志
  P.dcCalm = function (p, now) { let n = 0; for (const d of CALMED) n += this.wipeBad(p, d, now); if (n) this.dcNote(p, 0); };
  // damage() 最前面：這一下是不是完全沒有作用
  P.dcProof = function (v, o) {
    if (o.slay || o.raw) return false;
    const fire = !!o.burn, boom = o.kind === 'explosion' && !CRUSH[o.w];
    if (fire || boom) this.dcNote(v, fire ? 2 : 1);
    return fire || boom;
  };
  // 傷害控制：遠程攻擊的傷害倍率
  P.dcTaken = function (v, o) { return (o.kind === 'bullet' || o.proj) && !o.slay ? 1 - v.chr.triage.ranged : 1; };

  // ------------------------------------------------------------------ 每個 tick
  P.tickDc = function (p, now) {
    if (p.chr.doctrine) this.dcCalm(p, now);
    const a = p.aid;
    if (a) {
      if (now >= a.next - EPS) { a.next += 1; a.left--; if (this.canHeal(p)) this.heal(p, a.rate); }
      if (a.left <= 0) p.aid = null;
    }
    if (p.med) this.tickMedkit(p, now);
  };
  // step() 裡所有位移都算完之後：這一刻新中的控制清掉
  P.dcAfter = function (now) { for (const p of this.players.values()) if (p.alive && !p.gone && p.chr.doctrine) this.dcCalm(p, now); };

  // ------------------------------------------------------------------ Q 糾正
  P.rectifyTarget = function (p, k, now) {
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range * 0.5, cx = p.x + Math.cos(p.aim) * ad, cy = p.y + Math.sin(p.aim) * ad;
    let best = null, bd = 1e9;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || q.grabbedBy || q.pin) continue;
      if (now < q.invulnUntil || now < q.wuUntil || this.aloft(q) || this.shellOf(q) || (this.tk && (this.tkSafe(q) || this.map.floorOf(q.x, q.y) !== this.map.floorOf(p.x, p.y)))) continue;
      if (this.casino && this.casino.apart(p.x, p.y, q.x, q.y)) continue;
      const qn = this.closest(q, cx, cy), d = Math.hypot(qn.x - cx, qn.y - cy);
      if (d > k.pick + PR || d >= bd || this.distTo(q, p.x, p.y) > k.range + PR || !this.losTo(p.x, p.y, q)) continue;
      best = q; bd = d;
    }
    return best;
  };
  // 站到他身邊的哪裡：先試靠自己這一側，站不下就左右轉著找；都不行 = null
  P.rectifySpot = function (p, q, k) {
    const map = this.map, R = this.walkR(p), at = this.closest(q, p.x, p.y), gap = Math.max(k.gap, this.bodyR(q) + R - 1), a0 = Math.atan2(p.y - at.y, p.x - at.x);
    if (Math.hypot(p.x - at.x, p.y - at.y) <= gap) return { x: p.x, y: p.y };      // 本來就站在他身邊
    for (let i = 0; i < 12; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 6, x = at.x + Math.cos(a) * gap, y = at.y + Math.sin(a) * gap;
      if (!map.circleBlocked(x, y, R) && map.lineOfSight(at.x, at.y, x, y) && (!this.tk || map.floorOf(x, y) === map.floorOf(at.x, at.y))) return { x, y };
    }
    return null;
  };
  P.startDc = function (p, slot, k, now, ev) {
    const key = cdKey(k, slot);
    if (k.kind === 'purge') return this.startPurge(p, slot, k, now, ev, key);
    const q = this.rectifyTarget(p, k, now), to = q ? this.rectifySpot(p, q, k) : null;
    if (!to) { ev(6, 0); return true; }
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (this.sides) this.sides.spill(p, 1);
    p.reloadEnd = 0; p.swing = null; p.blocking = false; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover); p.zapT = now + k.recover;
    const x0 = p.x, y0 = p.y;
    p.x = to.x; p.y = to.y; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false; p.hFrom = this.tick;
    const at = this.closest(q, p.x, p.y); p.aim = Math.atan2(at.y - p.y, at.x - p.x);
    const n0 = this.events.length;
    this.damage(q, p, 0, { kind: 'skill', w: charW(slot), dir: p.aim, kb: 0, stun: k.stun, x: q.x, y: q.y, nocrit: true, pierce: true, nobonus: true, nocombo: true, noflinch: true, pure: true });
    { const l = this.events[this.events.length - 1]; if (this.events.length > n0 && l[0] === 'hit' && l[3] === 0) this.events.pop(); }      // 沒有傷害：不送命中（畫面看 cs）
    ev(1, q.id).push(r1(x0), r1(y0), r1(p.x), r1(p.y), q.stunUntil > now + 0.05 ? 1 : 0);
    return true;
  };

  // ------------------------------------------------------------------ E 處決看不見老大哥恩澤的人
  P.startPurge = function (p, slot, k, now, ev, key) {
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.blocking = false; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    const q = this.findGrabTarget(p, { range: k.range, arc: k.arc, nearAim: 1, force: true }, this.rewindTicks(p)).target;
    if (!q) { p.ccd[key] = now + k.whiffCooldown; p.lockUntil = now + CFG.ACT_LOCK; ev(6, 0); return true; }
    p.ccd[key] = now + k.cooldown;
    const n = k.hits, each = Math.floor(k.damage / n), cfg = { hitTimes: [], damages: [], duration: k.duration, holdDist: k.holdDist, recover: k.recover, w: charW(slot), pure: false, nobonus: false };
    for (let i = 0; i < n; i++) { cfg.hitTimes.push(0.14 + (k.duration - 0.22) * i / Math.max(1, n - 1)); cfg.damages.push(i === n - 1 ? k.damage - each * (n - 1) : each); }
    const at = this.closest(q, p.x, p.y), d = Math.hypot(at.x - p.x, at.y - p.y); if (d > 0.5) p.aim = Math.atan2(at.y - p.y, at.x - p.x);
    p.fs = { id: 'purge', cfg, code: 0, ck: k, slot, uid: uidOf(k, slot), target: q.id, t0: now, n: 0, aim: p.aim, from: { x: q.x - p.x, y: q.y - p.y, time: 0.1 } };
    p.wuUntil = Math.max(p.wuUntil, now + k.duration + 0.05);
    this.seize(p, q, now); ev(1, q.id);
    return true;
  };

  // ------------------------------------------------------------------ V 緊急醫療
  P.medkitMate = function (p, k) {
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range * 0.5, cx = p.x + Math.cos(p.aim) * ad, cy = p.y + Math.sin(p.aim) * ad; let best = null, bd = k.pick + PR;
    for (const q of this.players.values()) {
      if (q === p || !this.medkitOk(p, q) || this.distTo(q, p.x, p.y) > k.range + PR || !this.losTo(p.x, p.y, q)) continue;
      const d = Math.hypot(q.x - cx, q.y - cy); if (d <= bd) { bd = d; best = q; }
    }
    return best;
  };
  P.medkitOk = function (p, q) { return !!q && q.alive && !q.gone && !q.air && q.zb !== 2 && this.ally(p, q) && !(this.tk && this.map.floorOf(q.x, q.y) !== this.map.floorOf(p.x, p.y)); };
  P.tryMedkit = function (p, k, now, stunned) {
    if (stunned || p.swing || p.med || p.fs || now < p.lockUntil || now < p.ccd[k.cdUid]) return false;
    p.vPressT = -1;
    const q = this.hasMates() ? this.medkitMate(p, k) : null, ev = (ph, n) => this.events.push(['cs', p.id, ph, n, 3, k.cdUid]);
    if (!q) { ev(0, 0); return true; }
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.blocking = false; p.firePressT = -1; p.kvx = 0; p.kvy = 0;
    p.med = { t0: now, k, q: q.id, qsid: q.sid }; ev(3, q.id); return true;
  };
  P.tickMedkit = function (p, now) {
    const s = p.med, k = s.k, q = who(this, s.q, s.qsid);
    if (p.chr.aux !== k) { p.med = null; return; }
    if (p.grabbedBy || p.pin || p.air || now < p.stunUntil || p.kvx * p.kvx + p.kvy * p.kvy > SHOVE * SHOVE) { this.medkitEnd(p, now, 1); return; }
    if (!this.medkitOk(p, q) || this.distTo(q, p.x, p.y) > k.leash) { this.medkitEnd(p, now, 0); return; }
    if (now < s.t0 + k.cast - EPS) return;
    p.med = null; p.ccd[k.cdUid] = now + k.cooldown; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    const got = this.canHeal(q) ? this.heal(q, k.heal).hp : 0;
    if (k.regen > 0 && k.time > 0) q.aid = { by: p.id, bysid: p.sid, left: Math.round(k.time), next: now + 1, rate: k.regen };
    this.events.push(['cs', p.id, 1, q.id, 3, k.cdUid]); this.events.push(['Mhl', q.id, p.id, got, Math.round(q.x), Math.round(q.y)]);
  };
  P.medkitEnd = function (p, now, why) {
    const s = p.med; if (!s) return; p.med = null; p.ccd[s.k.cdUid] = Math.max(p.ccd[s.k.cdUid], now + s.k.breakCooldown);
    this.events.push(['cs', p.id, 4, why, 3, s.k.cdUid]);
  };

  // ------------------------------------------------------------------ 快照、事件、測試指令
  P.dcSnap = function (p, msg, now) {
    let l = null; const seen = new Set(), add = (q) => { if (!q || seen.has(q.id)) return; seen.add(q.id); if (q.alive && !q.gone && q.aid) (l || (l = [])).push([q.id, r1(Math.max(0.1, q.aid.left - 1 + q.aid.next - now))]); };
    add(p); for (const r of msg.p) add(this.byId.get(r[0]));
    if (this.hasMates()) for (const q of this.players.values()) if (q !== p && q.aid && this.ally(p, q)) add(q);
    if (l) msg.aid = l;
    if (p.med) msg.me.med = [r2(now - p.med.t0), p.med.k.cast, p.med.q];
  };
  P.debugDc = function (p, d) {
    const now = this.time;
    if (d.clear) this.dcClear(p);
    if (Number.isFinite(d.aid)) p.aid = d.aid > 0 ? { by: p.id, bysid: p.sid, left: Math.round(d.aid), next: now + 1, rate: 3 } : null;
    if (d.zap) p.zapT = now + 0.3;
  };
  P.debugDcState = function (p) { return { aid: p.aid ? p.aid.left : 0, med: p.med ? p.med.q : 0, bleed: p.bleeds ? p.bleeds.map((b) => b.n || 1) : [], sear: p.sear ? r2(p.sear.until - this.time) : 0 }; };

  // ------------------------------------------------------------------ 包在別人的函式外面（第一個參數都是受害者）
  const slowOf = P.slowOf, interrupt = P.interrupt, endGrab = P.endGrab;
  // 緩速：都不算；喪屍的撕咬是抓住，照算
  P.slowOf = function (p) { return p.chr.doctrine ? (this.casino ? this.casino.moveOf(p) : 1) * (p.grip && this.time < p.grip.until ? 1 - p.grip.slow : 1) : slowOf.call(this, p); };
  P.interrupt = function (q, now) { if (q.med) this.medkitEnd(q, now, 1); return interrupt.apply(this, arguments); };
  // 處決結束（時間到、對方倒下、對方離開、換角色）：無敵跟著結束
  P.endGrab = function (p) { const on = p.fs && p.fs.id === 'purge'; const r = endGrab.apply(this, arguments); if (on) p.wuUntil = Math.min(p.wuUntil, this.time); return r; };
  for (const [name, ret] of [['applyFear'], ['applyMute'], ['applyCharm', false], ['applyFlee', false], ['applyVex'], ['applyHexfire'], ['applyScorch'], ['applySear'], ['mothDaze'], ['panic'], ['nailDown', false]]) {
    const f = P[name]; if (typeof f !== 'function') throw new Error('server/minilove.js：找不到 ' + name);
    P[name] = function (v) { if (v && v.chr && v.chr.doctrine) { this.dcNote(v, name === 'applyHexfire' || name === 'applyScorch' || name === 'applySear' ? 2 : 0); return ret; } return f.apply(this, arguments); };
  }
}

module.exports = { install, DC_KINDS };
