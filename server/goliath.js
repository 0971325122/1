'use strict';
/*
 * PIXEL ARENA V0.45 - 角色「歌利亞」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」「武器的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.45」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.gs    正在揮大劍 { w, t0, hitAt, endAt, ang（null = 還在舉劍，方向跟著準心；揮出去的瞬間鎖定）, hit 打過誰, rw, stun 這段時間欠下的暈眩, todo 欠下的其他控制, lift 揮劍中被抓住 }
 *   p.spent 大劍揮完的後搖到什麼時候（V0.49.1；不能攻擊、放技能、丟東西走共用的 p.lockUntil，這一欄只管不能走、方向鎖住）
 *   p.bury  劍砍進地裡、正在拔 { t0, until, time, w }（V0.50，武器的 heft.bury）：不能攻擊、轉向、放技能、丟東西，走得很慢；不會被暈眩的人（resist.noStun）只有這時候暈得到
 *   p.war   越戰越勇（V0.50，角色的 war）{ n 幾層, until 什麼時候掉一層 }        p.warZ  打死了幾隻喪屍（還沒湊滿一次）
 *   p.gsAt  上一刀是什麼時候開始舉的（開勇士歌利亞的時候用來重算下一刀）
 *   p.ask   對隊友的請求 { q, qsid, until, k, slot, uid, ok 他什麼時候同意的（0 = 還沒） }
 *   p.lf    單手抓著隊友 { q, qsid, at 幾秒擲出去, k, slot, uid }
 *   p.gol   勇士歌利亞 { until, k, slot, uid }
 *   q.air   { toss: 1, held: 歌利亞的編號 }（抓在手上）或 { toss: 1, x0, y0, x1, y1, t0, dur, o, osid, k, slot }（飛行中）——任何角色；滯空的狀態，誰都選不到他
 *   q.bst   落地後的移速 { until, move }（任何角色）
 *   q.skid  舉著盾被推著滑 { ux, uy, t0, time, dist, gone 已經滑了多遠, o, osid, dmg }（任何拿盾的角色）
 * ── 規則 ────────────────────────────────────────────────────
 *   重甲（V0.47.1，角色的 plating）：damage() 裡問 magical()，不是法術的傷害打折。哪些算法術在 shared/status.js 的 MAGIC；「角色技能」共用的代號照攻擊者的角色找是哪一招。
 *   打不斷：舉劍到揮完，暈眩先記在 gs.stun、魅惑、恐懼、混亂、震懾先記在 gs.todo，揮完那一刻才開始算（時間是完整的）。被抓住、被釘住的話對方照樣貼上來，
 *           但這一刀照樣揮出去，揮完才真的動不了；踩到禮物陷阱要等揮完才會被吞。死亡才會讓這一刀消失。
 *   無視護甲、硬直（V0.48.1，武器的 heft.armor、heft.stagger）：護甲、硬血甲冑、鱗片、面具都不吸收，溢血護盾、指揮台照樣擋；硬直 = 很短的暈眩，舉盾擋下就沒有，照「受擊硬直」的減免算。
 *   體力、後搖（V0.49.1，武器的 heft.stamina、heft.recover）：開始舉的那一刻扣體力，不夠就舉不起來；揮完站著 recover 秒，攻擊間隔照樣在算。後搖不是「打不斷」：控制在揮完那一刻就生效。
 *           勇士歌利亞作用中開始舉的那一刀兩樣都沒有。其他來源的攻速照比例縮短後搖（和舉劍、揮出一樣）
 *   格擋：對方正舉著盾、而且真的擋到這一刀（damage() 回傳 2）就被推走。只看「正在舉盾」，所以之後新增的盾一樣適用。Boss、有「不受動搖」的人推不動；被抓住、被釘住的不推。
 *   撞牆：滑行的每一步都看有沒有走到該走的距離；被擋住就停下來，擋住他的是牆或掩體（擋子彈的東西）才受傷，水坑只是停下來。
 *   擲出：一格一格往前看，碰到建築牆、實心廢墟、門就停在前面；掩體、水坑飛得過去。落點站不下人就往回退。
 *
 * ── 事件（都只給畫面用；沒寫的都是附近的人看得到）─────────────────────
 *   ['gsw', 玩家, 武器代號, 舉劍幾秒, 揮出幾秒(, 拔劍幾秒)]      開始舉劍（V0.50：有 heft.bury 的武器多第 6 個）
 *   ['gwr', 玩家, 幾層, 0 掉一層 1 多一層 2 已經滿了、重新計時]     越戰越勇（V0.50）
 *   ['gsl', 玩家, 武器代號, 角度, x, y]                      揮出去（排在這一刀的 hit 前面）
 *   ['gsh', 被推的人, 玩家, 角度, x, y, 滑幾 px, 幾秒]           盾擋下大劍、被推著滑
 *   ['gwl', 被推的人, 玩家, x, y, 角度]                       滑到牆邊撞上去（x, y 是人的位置，角度是往牆裡的方向）
 *   ['gtx', 被擲的人, 玩家, 落點 x, y, 飛幾秒, 起點 x, y, 半徑]     擲出去
 *   ['gld', 被擲的人, 玩家, x, y, 半徑, 打到幾人]               落地
 *   ['cs', 玩家, 階段, 數字, 格, uid]
 *     sortie    0 不能用（數字 1 = 這個模式沒有隊友）、6 身邊沒有隊友、3 發出請求（數字 = 隊友）、4 請求取消（數字 = 隊友）、1 抓起來了（數字 = 隊友）、2 結束（數字 1 = 擲出去了、0 = 中途鬆手）
 *     champion  1 開始（數字 = 幾秒）、2 結束
 * 快照：
 *   sx 的位元 LURE.CHAMP（勇士歌利亞作用中，任何人都看得到）
 *   me.gq   有隊友要把我擲出去 [歌利亞的編號, 還剩幾秒]        只有本人
 *   me.gl   [請求中的隊友編號（0 = 沒有）, 請求還剩幾秒, 勇士歌利亞還剩幾秒, 1 = 這個模式有隊友]     只有歌利亞本人
 *   me.bs2  落地後的移速還剩幾秒
 *   me.wa   [越戰越勇幾層, 還剩幾秒掉一層, 打死了幾隻喪屍]（V0.50；別人看角色狀態 warOfBits）
 *
 * 測試指令（PA_TEST_HOOKS）：goliath { ask: 編號, accept: 1, champ: 幾秒, skid: { ang, by }, boost: 幾秒, war: 幾層, warT: 還剩幾秒, bury: 幾秒, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');

const DT = CFG.DT, PR = CFG.PLAYER_R;
const GO_KINDS = { sortie: 1, champion: 1 };
const CRASH_W = weaponConfig.crashW;
const REACH_SLACK = 24;          // 同意的那一刻隊友可以比請求時再遠一點（兩邊都在走路）
const LIFT_WAIT = 2.4;           // 同意之後最多等幾秒（歌利亞剛好在揮劍、在後搖）
const SOLID = { wall: 1, door: 1 };

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, charW, skillW, nextAttackAt } = T;
  // 這個角色的「角色技能」代號各是不是法術（同一個代號只要有一招是法術就算）
  const magicCodes = (c) => {
    if (!c._magic) { const m = {}; for (const k of c.allSkills || []) if (k && STATUS.MAGIC.skill[k.kind] !== undefined) { const w = skillW(k, k.slot === undefined ? 0 : k.slot); m[w] = Math.max(m[w] || 0, STATUS.MAGIC.skill[k.kind]); } Object.defineProperty(c, '_magic', { value: m }); }
    return c._magic;
  };
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.goInit = function (p) { Object.assign(p, { gs: null, spent: 0, gsAt: -99, ask: null, lf: null, gol: null, bst: null, skid: null, bury: null, war: null, warZ: 0 }); };
  // 正在做的事全部放掉（死亡、離開、重生、換場、換角色）。勇士歌利亞提早結束也照樣進冷卻
  P.goDrop = function (p, now) {
    p.gs = null; p.spent = 0; p.skid = null; p.bst = null; p.bury = null;
    if (p.ask) this.endAsk(p, now);
    if (p.lf) this.dropMate(p, now);
    if (p.gol) this.endChampion(p, now);
    if (p.air && p.air.toss) p.air = null;
  };
  P.goBits = function (p) { return { champ: !!p.gol }; };
  P.goAct = function (p) {
    if (p.gs) return p.gs.ang === null ? ACT.HEFT : ACT.CLEAVE;
    if (p.bury && p.alive && !p.charm && !p.grabbedBy && !p.air && !p.pin) return ACT.BURY;
    if (p.lf) return ACT.HOIST;
    if (p.skid) return ACT.SKID;
    if (this.time < p.spent - EPS) return ACT.SPENT;
    return 0;
  };
  // 這個模式有沒有隊友（出擊用得上嗎）
  P.hasMates = function () { return !!this.sides || !!this.coop; };

  // ------------------------------------------------------------------ 重甲：這一下是不是法術
  P.magical = function (a, o) {
    if (o.magic !== undefined) return o.magic;
    const w = WEAPONS[o.w]; if (!w) return false;
    if (w.skill !== 'charskill') return STATUS.MAGIC.weapon[w.id] === 1;
    if (w.ofKind) return STATUS.MAGIC.skill[w.ofKind] === 1;
    return !!a && magicCodes(a.chr)[o.w] === 1;
  };

  // ------------------------------------------------------------------ 大劍
  P.heftSwing = function (p, w, now, want) {
    if (!want || p.gs || p.bury || p.lf || now < p.nextFire[p.w]) return;
    const cost = this.heftCost(p, w);
    if (cost > 0 && p.st < cost - EPS) {                // 體力不夠：舉不起來（按著不放的話，回復夠了就會舉）
      if (now - p.lastDry > 0.8) { p.lastDry = now; this.events.push(['dry', p.id]); }
      p.firePressT = -1; return;
    }
    const rate = this.attackCd(p, w) / w.cooldown, h = CHARS.heftOf(p.chr, w, p.war ? p.war.n : 0, p.gol && p.gol.k);      // 其他來源的攻速照比例算在整個動作上
    const cd = h.cd * rate, up = h.up * rate, on = h.on * rate, bury = h.bury * rate;
    p.firePressT = -1; p.chainStep = -1; p.gsAt = now;
    if (cost > 0) { p.st = Math.max(0, p.st - cost); if (p.st <= EPS) p.ex = 1; }
    p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, cd);
    p.gs = { w: p.w, t0: now, hitAt: now + up, endAt: now + up + on, ang: null, hit: new Set(), rw: this.rewindTicks(p), rest: p.gol ? 0 : (w.heft.recover || 0) * rate, stun: 0, todo: [], bury, dmg: 0 };
    if (p.wr) this.exposeSkin(p, 1);
    if (p.invulnUntil > now) p.invulnUntil = now;        // 一出手就失去重生無敵
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    this.events.push(bury > 0 ? ['gsw', p.id, p.w, r2(up), r2(on), r2(bury)] : ['gsw', p.id, p.w, r2(up), r2(on)]);
  };
  // 這一刀要幾點體力（勇士歌利亞作用中不用）
  P.heftCost = function (p, w) { return p.gol || p.eq.free ? 0 : (w.heft.stamina || 0) * p.eq.stMax; };
  P.tickHeft = function (p, now) {
    const s = p.gs, w = WEAPONS[s.w];
    if (now >= s.hitAt - EPS) {
      if (s.ang === null) { s.ang = p.aim; s.dmg = CHARS.heftOf(p.chr, w, p.war ? p.war.n : 0).dmg; this.events.push(['gsl', p.id, s.w, r2(s.ang), Math.round(p.x), Math.round(p.y)]); }
      this.meleeArc(p, s.ang, w.range, w.arc, s.hit, s.rw, (q, dir) => {
        const up = q.blocking, res = this.damage(q, p, s.dmg, { kind: 'melee', w: s.w, dir, kb: w.knockback, stun: w.stun, x: q.x, y: q.y, nocrit: true, fin: true, pc: w.heft.armor ? { armor: true } : undefined, stagger: w.heft.stagger });
        if (up && res === 2 && q.alive) this.shoveGuard(q, p, dir, w.heft, now);
      }, s.dmg);
      if (p.gs !== s) return;                            // 被反傷之類的打死了
    }
    if (now < s.endAt - EPS) return;
    p.gs = null;                                         // 揮完了：這段時間欠下的控制現在才開始算
    if (s.rest > 0) { p.spent = s.endAt + s.rest; p.lockUntil = Math.max(p.lockUntil, p.spent); }      // 後搖
    if (s.bury > 0) { p.bury = { t0: now, until: now + s.bury, time: s.bury, w: s.w }; p.nextFire[s.w] = Math.max(p.nextFire[s.w], now + s.bury); }      // V0.50：劍砍進地裡，拔出來才能再揮
    if (s.stun > 0) { p.stunUntil = Math.max(p.stunUntil, now + s.stun); this.breakCombo(p); }
    for (const fn of s.todo) if (p.alive) fn(now);
  };
  // damage() 裡：這個人正在揮大劍 → 暈眩先記著。回傳 true = 記下來了
  // V0.50：完全不會被暈眩的人（resist.noStun）——只有拔劍的時候暈得到。openStun：不動的目標平常撞不暈，這時候可以
  P.stunProof = function (v) { return !!(v.chr.resist && v.chr.resist.noStun) && !v.bury; };
  P.openStun = function (v) { return !!v.bury && !!(v.chr.resist && v.chr.resist.noStun); };
  P.holdStun = function (v, t) { if (!v.gs) return false; v.gs.stun = Math.max(v.gs.stun, t); return true; };

  // ------------------------------------------------------------------ 大劍命中格擋：推著走
  P.shoveGuard = function (q, by, dir, k, now) {
    if (!(k.shove > 0) || q.bo || q.chr.unshaken || q.air || q.grabbedBy || q.pin || q.nl || q.xh || q.skid) return false;
    q.kvx = 0; q.kvy = 0; q.swing = null; this.tkMark(q, by);
    q.skid = { ux: Math.cos(dir), uy: Math.sin(dir), t0: now, time: k.slide, dist: k.shove, gone: 0, o: by.id, osid: by.sid, dmg: k.crash };
    this.events.push(['gsh', q.id, by.id, r2(dir), Math.round(q.x), Math.round(q.y), Math.round(k.shove), r2(k.slide)]);
    return true;
  };
  // 一步一步滑（越來越慢，總長就是 dist）。回傳 true = 還在滑
  P.tickSkid = function (q, now) {
    const s = q.skid;
    if (q.grabbedBy || q.pin || q.air) { q.skid = null; return false; }
    const t = Math.min(1, (now - s.t0) / s.time), want = s.dist * (1 - (1 - t) * (1 - t));
    q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    q.blocking = !!WEAPONS[q.w].shield && now >= q.stunUntil && !q.charm && now >= q.gbUntil;      // 盾仍然舉著
    let left = want - s.gone; const R = this.walkR(q);
    while (left > 0.01) {
      const step = Math.min(3, left), o = this.map.moveCircle(q.x, q.y, s.ux * step, s.uy * step, R), adv = (o.x - q.x) * s.ux + (o.y - q.y) * s.uy;
      if (adv < step * 0.6) {                            // 走不到該走的距離：撞上了（擦著牆走的角度很小不算）
        q.skid = null;
        if (!this.solidAhead(q, s, R)) return false;
        const own = who(this, s.o, s.osid), dir = Math.atan2(s.uy, s.ux);
        this.events.push(['gwl', q.id, s.o, Math.round(q.x), Math.round(q.y), r2(dir)]);
        this.damage(q, own, s.dmg, { kind: 'skill', w: CRASH_W, dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nobonus: true, fin: true });
        return false;
      }
      q.x = o.x; q.y = o.y; s.gone += step; left -= step;
    }
    if (t >= 1 - EPS) { q.skid = null; return false; }
    return true;
  };
  // 前面擋住他的是不是牆或掩體（水坑擋人但撞上去不會痛）
  P.solidAhead = function (q, s, R) {
    const far = R + 5;
    for (const side of [0, -R * 0.8, R * 0.8]) {
      const x = q.x - s.uy * side, y = q.y + s.ux * side;
      if (this.map.raycast(x, y, x + s.ux * far, y + s.uy * far)) return true;
    }
    return false;
  };

  // ------------------------------------------------------------------ 出擊：把隊友擲出去
  P.tossable = function (p, q, far) {
    return q !== p && q.alive && !q.gone && !q.zb && !q.bo && !q.car && this.ally(p, q) && !q.air && !q.grabbedBy && !q.fs && !q.pin && !q.nl && !q.xh && !q.bind && !q.gs && !q.bury && !q.lf && !q.pod && !q.chr.wyrm && Math.hypot(q.x - p.x, q.y - p.y) <= far;      // V0.63：拖著長身體的丟不出去
  };
  P.startGoliath = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot);
    if (k.kind === 'champion') {
      p.ccd[key] = now + k.duration + k.cooldown;        // 先記最晚的時間；結束的那一刻改成「現在 + 冷卻」
      p.gol = { until: now + k.duration, k, slot, uid: u, key };
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      const w = WEAPONS[p.w];
      if (w.heft) p.nextFire[p.w] = Math.min(p.nextFire[p.w], Math.max(now, p.gsAt + k.swing * this.attackCd(p, w) / w.cooldown));      // 正在收劍：照新的節奏收
      ev(1, r2(k.duration));
      return true;
    }
    if (!this.hasMates()) { ev(0, 1); return true; }
    if (p.ask || p.lf) return true;
    let best = null, bd = 1e9;                           // 40 px 內最近的隊友；差不多近的挑準心那一邊的
    for (const q of this.players.values()) {
      if (!this.tossable(p, q, k.range + PR)) continue;
      const a = Math.atan2(q.y - p.y, q.x - p.x), d = Math.hypot(q.x - p.x, q.y - p.y) + Math.abs(T.angDiff(a, p.aim)) * 8;
      if (d < bd) { bd = d; best = q; }
    }
    if (!best) {                                         // 身邊沒有隊友：不發動、不進冷卻
      for (const q of this.players.values()) if (q !== p && q.alive && !q.gone && q.chr.wyrm && this.ally(p, q) && Math.hypot(q.x - p.x, q.y - p.y) <= k.range + PR + q.chr.wyrm.r) { this.events.push(['lwx', p.id, q.id]); break; }      // V0.63：身邊只有林德蠕龍——「太長了」
      ev(6, 0); return true;
    }
    p.ask = { q: best.id, qsid: best.sid, until: now + k.ask, k, slot, uid: u, key, ok: 0 };
    ev(3, best.id);
    return true;
  };
  // 請求沒有成：只冷卻一下下
  P.endAsk = function (p, now) {
    const a = p.ask; p.ask = null;
    p.ccd[a.key] = Math.max(p.ccd[a.key], now + a.k.denyCooldown);
    this.events.push(['cs', p.id, 4, a.q, a.slot, a.uid]);
  };
  // 正在請求這個人的歌利亞（最早要到期的那一個）
  P.askOf = function (q) {
    let best = null;
    for (const p of this.players.values()) if (p.ask && p.ask.q === q.id && p.ask.qsid === q.sid && !p.ask.ok && (!best || p.ask.until < best.ask.until)) best = p;
    return best;
  };
  // F：同意。回傳 true = 這一下 F 用掉了
  P.acceptToss = function (q) {
    const p = this.askOf(q); if (!p || !q.alive || q.air || q.grabbedBy) return false;
    p.ask.ok = this.time; p.ask.until = this.time + LIFT_WAIT;
    return true;
  };
  P.tickAsk = function (p, now) {
    const a = p.ask, q = who(this, a.q, a.qsid);
    if (!q || !q.alive || !this.ally(p, q) || Math.hypot(q.x - p.x, q.y - p.y) > a.k.range + (a.ok ? REACH_SLACK * 2 : REACH_SLACK) || now >= a.until - EPS) { this.endAsk(p, now); return; }
    if (!a.ok || p.gs || p.bury || p.grabbedBy || p.pin || now < p.stunUntil || p.charm || p.fear || p.mute || now < p.lockUntil) return;
    if (!this.tossable(p, q, 1e9)) return;               // 他還在做別的事（在空中、正壓著別人）：等一下
    p.ask = null; p.ccd[a.key] = now + a.k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.interrupt(q, now);                              // 他正在做的事放掉
    if (q.ride) this.dismount(q, now, 2);
    if (q.bn) { this.events.push(['cs', q.id, 2, q.bn.n, q.bn.slot, uidOf(q.bn.k, q.bn.slot)]); q.bn = null; }
    q.swing = null; q.blocking = false; q.reloadEnd = 0; q.firePressT = -1; q.slam = null; q.skid = null;
    q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    q.air = { toss: 1, held: p.id, hsid: p.sid }; q.x = p.x; q.y = p.y; q.hFrom = this.tick;
    p.lf = { q: q.id, qsid: q.sid, at: now + a.k.lift, k: a.k, slot: a.slot, uid: a.uid };
    this.events.push(['cs', p.id, 1, q.id, a.slot, a.uid]);
  };
  // 中途鬆手（歌利亞被控制、倒下、離開）：隊友就地站好
  P.dropMate = function (p, now) {
    const f = p.lf; p.lf = null;
    const q = who(this, f.q, f.qsid);
    if (q && q.air && q.air.held === p.id) { q.air = null; q.hFrom = this.tick; const s = this.freeSpot(q.x, q.y, this.walkR(q)); q.x = s.x; q.y = s.y; }
    this.events.push(['cs', p.id, 2, 0, f.slot, f.uid]);
  };
  // 落點：掩體、水坑飛得過，建築牆和實心廢墟飛不過
  P.tossSpot = function (p, ang, dist, R) {
    const map = this.map, ux = Math.cos(ang), uy = Math.sin(ang);
    const hard = map._hard || (map._hard = map.rects.filter(r => SOLID[r.type]));
    const walled = (x, y) => {
      if (x < R + 1 || y < R + 1 || x > map.PW - R - 1 || y > map.PH - R - 1) return true;
      for (const r of hard) { if (r.off) continue; const dx = x - Math.max(r.x, Math.min(r.x + r.w, x)), dy = y - Math.max(r.y, Math.min(r.y + r.h, y)); if (dx * dx + dy * dy < R * R - 1e-6) return true; }
      return false;
    };
    let far = 0, wall = false;
    for (let d = 3; d <= dist + 0.01; d += 3) { if (walled(p.x + ux * d, p.y + uy * d)) { wall = true; break; } far = d; }
    if (!wall) far = dist;
    for (let d = far; d > 0; d -= 3) { const x = p.x + ux * d, y = p.y + uy * d; if (!map.circleBlocked(x, y, R)) return { x, y, wall }; }
    const s = this.freeSpot(p.x, p.y, R); return { x: s.x, y: s.y, wall };
  };
  P.tickLift = function (p, now) {
    const f = p.lf, q = who(this, f.q, f.qsid);
    if (!q || !q.alive || !q.air || q.air.held !== p.id) { p.lf = null; this.events.push(['cs', p.id, 2, 0, f.slot, f.uid]); return; }
    if (now < p.stunUntil || p.charm || p.grabbedBy || p.pin || p.air) { this.dropMate(p, now); return; }
    q.x = p.x; q.y = p.y; q.aim = p.aim; q.kvx = 0; q.kvy = 0;
    if (now < f.at - EPS) return;
    p.lf = null;
    const k = f.k, want = Math.max(k.throwMin, Math.min(k.throwRange, p.aimD > 0 ? p.aimD : k.throwRange * 0.6)), s = this.firm(() => this.tossSpot(p, p.aim, want, this.walkR(q)));      // firm（V0.60）：不能把隊友丟到塔外
    const dur = Math.max(0.12, Math.hypot(s.x - p.x, s.y - p.y) / k.speed);
    if (this.sides) this.sides.spill(q, 1);              // 會飛起來的招式：背著的禮物留在原地
    q.air = { toss: 1, x0: p.x, y0: p.y, x1: s.x, y1: s.y, t0: now, dur, o: p.id, osid: p.sid, k, slot: f.slot };
    this.events.push(['gtx', q.id, p.id, Math.round(s.x), Math.round(s.y), r2(dur), Math.round(p.x), Math.round(p.y), Math.round(k.radius)]);
    this.events.push(['cs', p.id, 2, 1, f.slot, f.uid]);
  };
  // 飛行中（room.js 的 updateAir；抓在手上的時候位置由 tickLift 帶著走）
  P.tickToss = function (q, now) {
    const a = q.air; q.kvx = 0; q.kvy = 0; q.moving = false;
    if (a.held) { const p = who(this, a.held, a.hsid); if (!p || !p.lf || p.lf.q !== q.id) { q.air = null; q.hFrom = this.tick; } return; }
    const t = Math.min(1, (now - a.t0) / a.dur);
    q.x = a.x0 + (a.x1 - a.x0) * t; q.y = a.y0 + (a.y1 - a.y0) * t;
    if (t < 1) return;
    q.air = null; q.x = a.x1; q.y = a.y1; q.hFrom = this.tick;
    q.bst = { until: now + a.k.boostTime, move: a.k.boost };
    this.tossLand(q, a, now);
  };
  P.tossLand = function (q, a, now) {
    const k = a.k, own = who(this, a.o, a.osid), at = this.events.length; let n = 0;
    if (own) this.aoeShades(own, q.x, q.y, k.radius, k.damage, true, true);
    for (const v of [...this.players.values()]) {
      if (v === q || v === own || !v.alive || v.gone || v.air || this.ally(q, v) || (own && this.ally(own, v))) continue;
      const d = this.distTo(v, q.x, q.y);
      if (d > k.radius + PR || !this.losTo(q.x, q.y, v)) continue;
      const dir = d > 0.5 ? Math.atan2(v.y - q.y, v.x - q.x) : a.k.dir || 0;
      const res = this.damage(v, own, k.damage, { kind: 'skill', w: charW(a.slot), dir, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, fin: true, toss: q.id });
      if (res === 3) continue;
      n++;
      if (v.alive) this.hardStun(v, k.stun, now);
    }
    this.events.splice(at, 0, ['gld', q.id, a.o, Math.round(q.x), Math.round(q.y), Math.round(k.radius), n]);      // 排在它造成的傷害前面
  };
  // 強制暈眩：不看減半類抗性、不看盾。Boss、不受動搖、不動的目標、完全不會被暈眩的人不受影響
  P.hardStun = function (v, t, now) {
    if (!(t > 0) || (this.unmovable(v) && !this.openStun(v)) || this.steadfast(v) || this.aloft(v) || v.vow || v.grabbedBy || v.pin || (v.chr.pierce && v.chr.pierce.noStun)) return false;
    if (this.holdStun(v, t)) return true;
    v.stunUntil = Math.max(v.stunUntil, now + t); this.breakCombo(v);
    return true;
  };
  // 用落地打死的：算歌利亞的，被擲出去的隊友算助攻（room.js 的 kill()）
  P.tossAssist = function (a, v, o) {
    const q = this.byId.get(o.toss);
    if (!q || q === a || q === v || q.gone) return;
    q.asn++; this.rosterDirty = true; this.events.push(['ast', q.id, v.id, a ? a.id : 0]);
  };

  // ------------------------------------------------------------------ 勇士歌利亞
  P.endChampion = function (p, now) {
    const g = p.gol; if (!g) return;
    p.gol = null; p.ccd[g.key] = now + g.k.cooldown;
    this.events.push(['cs', p.id, 2, 0, g.slot, g.uid]);
  };

  // ------------------------------------------------------------------ 越戰越勇（V0.50，角色的 war）
  // kill() 裡：a 打死了 v。召喚物走不到這裡（kill 一開始就擋掉了）；喪屍、Boss 的小怪湊滿 horde 隻才算一次
  P.warKill = function (a, v, now) {
    const W = a.chr.war; if (!W || !a.alive) return;
    if (v.zb && ++a.warZ < W.horde) return;
    if (v.zb) a.warZ = 0;
    const n = a.war ? a.war.n : 0, up = Math.min(W.max, n + 1);
    a.war = { n: up, until: now + W.time };
    this.events.push(['gwr', a.id, up, up > n ? 1 : 2]);
  };
  P.warClear = function (p) { p.war = null; p.warZ = 0; };
  P.tickWar = function (p, now) {
    if (!p.chr.war) { this.warClear(p); return; }
    if (now < p.war.until - EPS) return;
    p.war.n--; p.war.until = now + p.chr.war.time;       // 一次掉一層，下一層再算一次
    this.events.push(['gwr', p.id, p.war.n, 0]);
    if (p.war.n <= 0) p.war = null;
  };

  // ------------------------------------------------------------------ 每個 tick（updatePlayer 最前面，不管正在做什麼都照算）
  P.goOn = function (p) { return !!(p.gs || p.ask || p.lf || p.gol || p.bst || p.bury || p.war); };
  P.tickGoliath = function (p, now) {
    if (p.bst && now >= p.bst.until - EPS) p.bst = null;
    if (p.gol && now >= p.gol.until - EPS) this.endChampion(p, now);
    if (p.war) this.tickWar(p, now);
    if (p.bury && now >= p.bury.until - EPS) p.bury = null;
    if (p.gs) this.tickHeft(p, now);
    if (!p.alive) return;
    if (p.ask) this.tickAsk(p, now);
    if (p.lf) this.tickLift(p, now);
  };

  P.goSnap = function (p, me, now) {
    if (p.bst) me.bs2 = r2(Math.max(0, p.bst.until - now));
    if (p.chr.weapons.length && this.hasGo(p.chr)) me.gl = [p.ask ? p.ask.q : 0, p.ask ? r2(Math.max(0, p.ask.until - now)) : 0, p.gol ? r2(Math.max(0, p.gol.until - now)) : 0, this.hasMates() ? 1 : 0];
    if (p.chr.war) me.wa = [p.war ? p.war.n : 0, p.war ? r2(Math.max(0, p.war.until - now)) : 0, p.warZ];
    const a = this.askOf(p); if (a) me.gq = [a.id, r2(Math.max(0, a.ask.until - now))];
  };
  P.hasGo = function (c) { return c._go !== undefined ? c._go : (c._go = !!CHARS.skillOfKind(c, 'sortie') || !!CHARS.skillOfKind(c, 'champion')); };

  P.debugGoliath = function (p, d) {
    const now = this.time;
    if (d.clear) { this.goDrop(p, now); this.warClear(p); p.nextFire[p.w] = 0; for (let i = 0; i < p.ccd.length; i++) p.ccd[i] = 0; }
    if (Number.isInteger(d.ask)) { const k = CHARS.skillOfKind(p.chr, 'sortie'), q = this.byId.get(d.ask); if (k && q) p.ask = { q: q.id, qsid: q.sid, until: now + k.ask, k, slot: k.slot || 0, uid: k.uid, key: cdKey(k, k.slot || 0), ok: 0 }; }
    if (Number.isInteger(d.war) && p.chr.war) p.war = d.war > 0 ? { n: Math.min(p.chr.war.max, d.war), until: now + (d.warT > 0 ? d.warT : p.chr.war.time) } : null;
    if (Number.isFinite(d.bury)) p.bury = d.bury > 0 ? { t0: now, until: now + d.bury, time: d.bury, w: p.w } : null;
    if (d.accept) this.acceptToss(p);
    if (Number.isFinite(d.champ)) { const k = CHARS.skillOfKind(p.chr, 'champion'); if (k && d.champ > 0) p.gol = { until: now + d.champ, k, slot: k.slot === undefined ? 1 : k.slot, uid: k.uid, key: cdKey(k, k.slot === undefined ? 1 : k.slot) }; else if (p.gol) this.endChampion(p, now); }
    if (d.skid) { const o = this.byId.get(d.skid.by) || p, w = WEAPONS.find(x => x.heft); this.shoveGuard(p, o, d.skid.ang, w.heft, now); }
    if (Number.isFinite(d.boost)) p.bst = d.boost > 0 ? { until: now + d.boost, move: 0.25 } : null;
  };
  P.debugGoliathState = function (p) {
    const now = this.time;
    return {
      gs: p.gs ? { ang: p.gs.ang, stun: p.gs.stun, todo: p.gs.todo.length, up: p.gs.hitAt - p.gs.t0, left: p.gs.endAt - now } : null, ask: p.ask ? { q: p.ask.q, ok: !!p.ask.ok, left: p.ask.until - now } : null,
      spent: Math.max(0, p.spent - now), lift: p.lf ? p.lf.q : 0, champ: p.gol ? p.gol.until - now : 0, boost: p.bst ? p.bst.until - now : 0, skid: p.skid ? p.skid.gone : -1, toss: !!(p.air && p.air.toss),
      bury: p.bury ? p.bury.until - now : 0, war: p.war ? { n: p.war.n, left: p.war.until - now } : null, warZ: p.warZ
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  const lureMove = P.lureMove, slowOf = P.slowOf, yuleMove = P.yuleMove, mikoMove = P.mikoMove, applyVex = P.applyVex, boxReach = P.boxReach, interrupt = P.interrupt;
  const free = (p) => !!p.chr.resist && p.chr.resist.noSlow;
  P.lureMove = function (p) { return lureMove.call(this, p) * (p.gol ? p.gol.k.speed / p.chr.stats.speed : 1) * (p.bst ? 1 + p.bst.move : 1); };
  // 不會被緩速：外來的減速一律當作沒有。定身（彩燈、絲線把人綁住）照樣有效
  P.slowOf = function (p) { return free(p) ? 1 : slowOf.call(this, p); };
  P.yuleMove = function (p) { const m = yuleMove.call(this, p); return free(p) && m > 0 ? Math.max(1, m) : m; };
  P.mikoMove = function (p) { const m = mikoMove.call(this, p); return free(p) && m > 0 ? Math.max(1, m) : m; };
  P.applyVex = function (q) { if (free(q)) return; return applyVex.apply(this, arguments); };
  P.boxReach = function (b, q, now, grab) { return !(grab && q.gs) && boxReach.call(this, b, q, now, grab); };      // 揮劍中踩到陷阱：揮完才會被吞
  P.interrupt = function (q, now) { if (q.lf) this.dropMate(q, now); return interrupt.call(this, q, now); };
  // 揮劍中的魅惑、恐懼、混亂、震懾：先記著，揮完那一刻才開始算。at = 參數裡「現在」是第幾個
  const later = (name, at, ok) => {
    const fn = P[name]; if (!fn) return;
    P[name] = function (v) {
      if (!v.gs) return fn.apply(this, arguments);
      const args = Array.prototype.slice.call(arguments);
      if (ok && !ok.call(this, v, args[at])) return false;
      v.gs.todo.push((now) => { args[at] = now; fn.apply(this, args); });
      return true;
    };
  };
  later('applyCharm', 3, P.charmable); later('applyFlee', 4); later('applyFear', 4); later('applyMute', 3);
}

module.exports = { install, GO_KINDS };
