'use strict';
/*
 * PIXEL ARENA - 巫女（V0.27）這一類角色的機制：供奉與神明回應、看穿、神樂、結界、淨化、烈焰、無我、三千大世界
 *
 * install(Room, 工具) 把下面的函式加到 Room.prototype；server/room.js 只有接點（找「V0.27」）。看的都是角色資料的欄位和技能的 kind，不看角色 id。
 * 「負面狀態」「暫時增益」「層數」「召喚物」「地面效果」「位移招式」各包含哪些，全部寫在 shared/status.js 的分類表，這裡只負責執行。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   ofr   供奉幾層（被動 offering）；滿了之後下一個技能用 answer() 換成「神明回應」
 *   dn    正在跳神樂 { until, k, slot, uid, ans, heal 已經回復多少 }
 *   rt    正在施放 { kind: 'harae' | 'homura' | 'sanzen', k, slot, uid, t0, ang, x, y, ans, st 做到第幾步 }
 *   muga  無我 { until, next, n, k, slot, uid, ans, hit 白痕上次傷到每個人的時間 }
 *   turnUntil  切換技能組的 0.4 秒到什麼時候
 *   bind  被赤紅絲線束縛（任何角色）{ until, wid, x, y, slow }；slow > 0 = 撞不動的目標，只減速
 *   kneel 被重力壓得跪倒到什麼時候（控制本身就是暈眩）；scorch 荒魂的火 { until, next, acc, dps, tick, by, bysid }
 *   seen  看穿中的偽裝者（只有被動 sense 用）
 * ── 場上 ────────────────────────────────────────────────────
 *   wards  結界 { id, o, osid, x, y, r, k, w, hp, max, at 落地的時間, until, up, side: Map(玩家編號 → { in, x, y, at }) }
 *          side 記得每個敵人在裡面還是外面、上一個 tick 站在哪；所有位移都算完之後（mikoAfter）才看有沒有人換了邊，所以走路、衝刺、瞬移、飛行、
 *          被擊退、被拖著走都擋得到。擋回去的位置一定是他自己走過的那一段路上站得下人的地方，不會卡進牆裡；結界一定會到期，不會永遠出不來。
 *   flames 森羅炎象留下的火 { id, o, osid, x, y, ang, range, arc, until, next, k, w }
 *   scars  無我的白痕 { o, osid, x0, y0, x1, y1, until, k, w }
 *   worlds 三千大世界 { id, o, osid, x, y, r, t0, ans, ang, k }
 * ── 事件（都只給畫面用）───────────────────────────────────────
 *   ['cs', 玩家, 1, 1 = 神明回應, 格, uid, x, y]                     放出去了（神樂、尊神之名的 x, y 是結界的位置、森羅炎象、無我、三千大世界）
 *   ['cs', 玩家, 5, 幾秒, 格, uid] / ['cs', 玩家, 4, 0, 格, uid]     清淨事祓開始詠唱 / 被打斷或取消
 *   ['cs', 玩家, 2, 原因, 格, uid]                                   結束（神樂、無我；0 時間到、1 被中斷）
 *   ['mcl', 玩家, 清掉幾種]                                          神樂開始、被隊友淨化：身上的負面狀態清掉了
 *   ['mwd', 階段, x, y, 半徑, 編號, 數字]                            結界：1 落成、2 時間到、3 碎掉、4 有人撞在邊界上（x, y 是撞到的位置）、5 擋下攻擊（x, y 是位置，數字 = 還剩幾成）
 *   ['mhr', 玩家, x, y, 半徑, 神明回應, 淨化了幾個]                  清淨事祓揮下御幣
 *   ['mhm', 玩家, x, y, 角度, 距離, 角度範圍]                        森羅炎象的斬擊
 *   ['mms', 玩家, 角度, 第幾下, x0, y0, x1, y1]                      無我的一刀和它留下的白痕
 *   ['msz', 玩家, 第幾步, x, y, 半徑, 角度, 神明回應]                三千大世界：1 展開、2 絲線降下、3 第一斬、4 第二斬、5 拔刀、6 空間錯開、7 提早中止
 *   ['mth', 玩家, 原因]                                              只給本人的提示：1 被絲線束縛，不能攻擊、放技能、移動
 * ── 快照 ────────────────────────────────────────────────────
 *   kw 結界 [[編號, x, y, 半徑, 0 飛行中 / 1 立著, 還剩幾秒, 剩幾成, 1 = 自己人的]]、kf 火 [[編號, x, y, 角度, 距離, 角度範圍, 還剩幾秒, 1 = 自己人的]]、
 *   kz 三千大世界 [[編號, x, y, 半徑, 過了幾秒, 角度, 1 = 自己人的, 神明回應]]
 *   me.of 供奉幾層；me.mm [神樂, 無我, 被絲線束縛, 荒魂的火, 切換中] 還剩幾秒；me.sn 看不到但在感知範圍裡的敵人 [x, y, …]；me.sg 範圍內的陷阱、壞禮物的盒子編號
 *   別人身上的看 sx 的位元（CHARS.lure 的 BOUND、KNEEL、SCORCH、TORII）
 * 測試指令（PA_TEST_HOOKS）：miko { ofr, bind: 幾秒, scorch: 1, muga: 幾秒, ward: { x, y, t }, clear, cd: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');

const DT = CFG.DT, PR = CFG.PLAYER_R, D2R = Math.PI / 180;
const MIKO_KINDS = { kagura: 1, kekkai: 1, harae: 1, homura: 1, muga: 1, sanzen: 1 };
const SHIDE_W = weaponConfig.shideW, FIRE_W = weaponConfig.hellfireW;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW, angDiff } = T;
  function ownerOf(room, id, sid) { const o = room.byId.get(id); return o && o.sid === sid && !o.gone ? o : null; }
  const nextId = (room) => { const id = room.nextMiko; room.nextMiko = id >= 60000 ? 1 : id + 1; return id; };
  const half = (n) => Math.ceil(n / 2);

  // ------------------------------------------------------------------ 身上的狀態
  P.mikoInit = function (p) { Object.assign(p, { ofr: 0, dn: null, rt: null, muga: null, turnUntil: 0, bind: null, kneel: 0, scorch: null, seen: null }); };
  P.mikoOn = function (p) { return !!(p.chr.offering || p.dn || p.rt || p.muga || p.bind || p.scorch || p.kneel); };
  // 死亡、重生、離開：身上的東西清掉，自己的三千大世界中止；結界、火焰、白痕留著
  P.mikoClear = function (p) {
    for (const w of this.worlds.slice()) if (w.o === p.id) this.endWorld(w, 7);
    this.mikoInit(p);
  };
  // 離開房間、換角色、測試的 reset：連場上的一起收掉。沒給人 = 全部（換地圖、新的一局）
  P.mikoSweep = function (p) {
    const keep = p ? (x) => x.o !== p.id : () => false;
    for (const w of this.worlds.slice()) if (!keep(w)) this.endWorld(w, 7);
    this.wards = this.wards.filter(keep); this.flames = this.flames.filter(keep); this.scars = this.scars.filter(keep);
  };
  // 荒魂的「地獄變相」：使用技能的期間不會被暈眩、擊退、硬直、打斷，也不會被抓走
  P.steadfast = function (p) { return !!p.chr.hell && p.gi === p.chr.hell.set && (!!p.muga || (!!p.rt && p.rt.kind !== 'harae')); };
  // 移動速度的倍率（接在 lureMove 裡：伺服器和瀏覽器的移動預測都看 me.cm）
  P.mikoMove = function (p) {
    let m = 1;
    if (p.dn) m *= p.dn.k.moveMult;
    if (p.rt) m *= p.rt.kind === 'harae' ? p.rt.k.chargeMoveMult : 0;
    if (p.muga) m *= p.muga.k.moveMult;
    if (p.bind) m *= p.bind.slow > 0 ? 1 - p.bind.slow : 0;
    return m;
  };
  P.mikoAct = function (p, now) {
    if (p.dn) return ACT.KAGURA;
    if (p.rt) return p.rt.kind === 'harae' ? ACT.HARAE : (p.rt.kind === 'homura' ? ACT.HOMURA : ACT.SANZEN);
    if (now < p.turnUntil) return ACT.TURN;
    return p.muga ? ACT.MUGA : 0;
  };
  P.mikoBits = function (p) {
    const O = p.chr.offering;
    return { bound: !!p.bind, kneel: this.time < p.kneel, scorch: !!p.scorch, torii: !!O && p.ofr >= O.max };
  };

  // ------------------------------------------------------------------ 供奉、神明回應、地獄變相的火
  // 普攻真的打到人（s = 這一次揮擊的記號，一次最多一層）
  P.mikoHit = function (p, q, s, now) {
    if (!(this.lastDealt > 0)) return;
    const O = p.chr.offering, H = p.chr.hell;
    if (O && !s.ofd) { s.ofd = true; if (p.alive && p.ofr < O.max) p.ofr++; }
    if (H && s.hell && q.alive) this.applyScorch(q, p, H, now);
  };
  P.hellOn = function (p) { return !!p.chr.hell && p.gi === p.chr.hell.set; };
  P.answer = function (p) {
    const O = p.chr.offering;
    if (!O || p.ofr < O.max) return 0;
    p.ofr = 0;
    return 1;
  };
  P.applyScorch = function (q, a, H, now) {
    const f = q.scorch;
    q.scorch = { until: now + H.burnTime, next: f ? f.next : now + H.burnTick, dps: H.burnDamage / H.burnTime, tick: H.burnTick, acc: f ? f.acc : 0, by: a.id, bysid: a.sid };
  };
  P.tickScorch = function (p, now) {
    const f = p.scorch;
    if (now >= f.next - EPS) {
      f.next += f.tick; f.acc += f.dps * f.tick;
      const n = Math.floor(f.acc + EPS);
      f.acc -= n;
      if (n > 0) this.damage(p, ownerOf(this, f.by, f.bysid), n, { kind: 'skill', w: FIRE_W, dir: p.aim, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true, noburn: true });
    }
    if (p.scorch === f && now >= f.until - EPS) p.scorch = null;
  };
  // 連段第三下：往前散出紙垂（和普通子彈同一套飛行；b.sw = 那一次揮擊，命中才知道這一下算過供奉了沒）
  P.throwShide = function (p, s, w) {
    const C = w.shide, W = WEAPONS[SHIDE_W], angles = [], shot = ++p.shotSeq;
    for (let i = 0; i < C.count; i++) {
      const ang = p.aim + (C.count > 1 ? (i / (C.count - 1) - 0.5) * C.spread * D2R : 0), id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({ id, o: p.id, osid: p.sid, w: SHIDE_W, x: p.x, y: p.y, vx: Math.cos(ang) * W.bulletSpeed, vy: Math.sin(ang) * W.bulletSpeed, ang, dist: 0, max: W.range, shot, rw: s.rw, crit: false, nocrit: true, sw: s });
      angles.push(id, Math.round(ang * 1000) / 1000);
    }
    this.events.push(['shot', p.id, SHIDE_W, r1(p.x), r1(p.y), angles, 3]);
  };

  // ------------------------------------------------------------------ 森羅：看穿、對召喚物的傷害
  // 看得穿 q 的偽裝嗎：range 以內；看穿之後離開 range + keep 才又被騙
  P.sensed = function (p, q) {
    const S = p.chr.sense;
    if (!S || !p.alive) return false;
    const was = !!p.seen && p.seen.has(q.id), on = this.distTo(q, p.x, p.y) <= S.range + (was ? S.keep : 0);
    if (on !== was) { if (!p.seen) p.seen = new Set(); if (on) p.seen.add(q.id); else p.seen.delete(q.id); this.rosterDirty = true; }
    return on;
  };
  P.summonMult = function (a, v) { return a && a.chr.sense && STATUS.summonOf(v.chr) ? a.chr.sense.summon : 1; };
  P.propMult = function (a) { return a && a.chr.sense ? a.chr.sense.summon : 1; };      // 煙囪、巫妖的陰影

  // ------------------------------------------------------------------ 清除負面狀態、淨化
  const OFF = {
    moths: (room, p) => { p.mth = null; },                // V0.51：停在身上的蝴蝶（女妖的淚水不受影響）
    rapt: (room, p) => { p.rapt = null; p.fear = null; },      // V0.62：狂喜與戒斷——它帶來的混亂一起結束
    ties: (room, p) => room.purgeTies(p),                 // V0.33：被連結的線
    charm: (room, p, now) => room.endCharm(p, now),
    link: (room, p) => room.unlink(p),
    ride: (room, p, now) => room.dismount(p, now, 3),
    haze: (room, p) => room.endHaze(p, 1),
    skin: (room, p) => room.exposeSkin(p, 3),
    focus: (room, p) => room.endFocus(p, 2),
    muga: (room, p) => room.endMuga(p, 1)
  };
  const HALF = {
    feast: (room, p) => { if (p.bf.n < 2) return false; p.bf.n = half(p.bf.n); room.syncFeast(p); return true; },
    half: (room, p, k) => { if (p[k] < 2) return false; p[k] = half(p[k]); return true; },
    halfN: (room, p, k) => { if (p[k].n < 2) return false; p[k].n = half(p[k].n); return true; },
    domain: (room, p) => { if (p.gdb < 2) return false; room.brandGain(p, half(p.gdb) - p.gdb, 3); return true; },
    oath: (room, p) => { if (p.ob < 2) return false; room.oathGain(p, half(p.ob) - p.ob, 3); return true; },
    relic: (room, p) => { if (p.pv < 2) return false; room.relicGain(p, half(p.pv) - p.pv, 3); return true; },
    offering: (room, p) => { if (p.ofr < 2) return false; p.ofr = half(p.ofr); return true; }
  };
  // 清掉一種狀態；回傳 1 = 原本真的有
  function wipe(room, p, d, now) {
    const v = p[d.key];
    if (d.off === 'one') { if (v === 1) return 0; p[d.key] = 1; return 1; }
    if (!v) return 0;
    if (d.key === 'mth' && !v.l.n && !v.d.n) { p.mth = null; return 0; }
    const on = d.time ? v > now : !(typeof v === 'object' && Number.isFinite(v.until) && v.until <= now);
    if (d.off === 'zero') p[d.key] = 0;
    else if (d.off === 'null') p[d.key] = null;
    else if (d.off === 'now') { if (on) v.until = now; }
    else OFF[d.off](room, p, now);
    return on ? 1 : 0;
  }
  // 清掉身上所有負面狀態，回傳清掉幾種
  P.cleanse = function (p, now) { let n = 0; for (const d of STATUS.BAD) n += wipe(this, p, d, now); return n; };
  P.wipeBad = function (p, d, now) { return wipe(this, p, d, now); };      // V0.33：只清一種（結盟的那一刻，server/fortuna.js）
  // 清掉暫時的增益、層數減半，回傳一共幾種
  P.purge = function (p, now) {
    let n = 0;
    for (const d of STATUS.BUFF) n += wipe(this, p, d, now);
    for (const d of STATUS.STACK) if (p[d.key] && HALF[d.off](this, p, d.key)) n++;
    return n;
  };
  const GROUND_OFF = {
    zone: (room, z) => { if (z.kind === 5) room.events.push(['al', z.ctx.o, 2, z.x, z.y, z.r]); return true; },      // 祭壇：照「主人不在了」的樣子崩塌
    stain: (room) => { room.stVer++; return true; },
    pit: (room, z) => { room.events.push(['pit', z.o, 0, r1(z.x), r1(z.y), z.id]); return true; },
    field: (room, f, now) => { if (!f.auto) room.endField(f, now, 0); return false; },      // endField 自己會從清單拿掉
    box: (room, b, now) => {
      if (!b.trap && !(b.gift && b.gift.bad)) return false;                                 // 好孩子禮物留著
      const q = b.victim ? room.byId.get(b.victim) : null;
      if (q && q.air && q.air.gulp === b.id) room.spitOut(b, q, now, 4); else room.dropBox(b, b.victim ? 6 : 0);      // 盒子靜靜消失（不送事件：不洩漏它是什麼）
      return false;
    }
  };
  P.clearGround = function (p, x, y, r, now) {
    let n = this.realms.length ? this.realmCut(p, x, y, r, now) : 0;      // V0.65：國度只清掉範圍裡的部分
    for (const g of STATUS.GROUND) {
      const list = this[g.list];
      if (!list || !list.length) continue;
      const gone = new Set();
      for (const z of list.slice()) {
        const c = z.ctx || z, mine = c.o === p.id && c.osid === p.sid;
        if (!g.any && (mine || this.allyOwner(c.o, c.osid, p))) continue;
        let d;
        if (g.line) { const t = Math.max(0, Math.min(z.len, (x - z.x) * z.ux + (y - z.y) * z.uy)); d = Math.hypot(z.x + z.ux * t - x, z.y + z.uy * t - y); }
        else if (z.x0 !== undefined) d = Math.hypot((z.x0 + z.x1) / 2 - x, (z.y0 + z.y1) / 2 - y);
        else d = Math.hypot(z.x - x, z.y - y);
        if (d > r) continue;
        n++;
        if (!g.off || GROUND_OFF[g.off](this, z, now)) gone.add(z);
      }
      if (!gone.size) continue;
      this[g.list] = this[g.list].filter(z => !gone.has(z));
      if (g.fx) this.fxVer++;
    }
    return n;
  };

  // ------------------------------------------------------------------ 每個 tick
  // updatePlayer 最前面（不管正在做什麼都照算）
  P.tickMiko = function (p, now) {
    if (p.kneel && now >= p.kneel - EPS) p.kneel = 0;
    if (p.bind && now >= p.bind.until - EPS) p.bind = null;
    if (p.scorch) { this.tickScorch(p, now); if (!p.alive) return; }
    if (p.dn) {
      const d = p.dn;
      this.cleanse(p, now);
      if (d.ans && d.heal < d.k.ansHeal) {
        const want = Math.min(d.k.ansHeal, Math.floor(d.k.ansHeal * (1 - (d.until - now) / d.k.duration) + EPS));
        if (want > d.heal) { this.heal(p, want - d.heal); d.heal = want; }
      }
      if (p.grabbedBy || p.pin || p.air) this.endKagura(p, now, 1);      // 被抓住、被吞進盒子
      else if (now >= d.until - EPS) this.endKagura(p, now, 0);
    }
    if (p.muga && now >= p.muga.until - EPS) this.endMuga(p, 0);
    if (p.rt) this.tickRite(p, now);
  };
  P.endKagura = function (p, now, why) {
    const d = p.dn;
    if (!d) return;
    if (why === 0 && d.ans && d.heal < d.k.ansHeal) this.heal(p, d.k.ansHeal - d.heal);
    p.dn = null;
    p.lockUntil = Math.max(p.lockUntil, now + d.k.recover); p.firePressT = -1;
    this.events.push(['cs', p.id, 2, why, d.slot, d.uid]);
  };
  P.endMuga = function (p, why) {
    const g = p.muga;
    if (!g) return;
    p.muga = null; p.chainStep = -1;
    p.lockUntil = Math.max(p.lockUntil, this.time + g.k.recover);
    this.events.push(['cs', p.id, 2, why, g.slot, g.uid]);
  };
  P.dropRite = function (p, now) {                           // 只有清淨事祓的詠唱會被打斷：短短的冷卻，供奉還在
    const s = p.rt;
    p.rt = null;
    p.ccd[cdKey(s.k, s.slot)] = Math.max(p.ccd[cdKey(s.k, s.slot)], now + s.k.cancelCooldown);
    this.events.push(['cs', p.id, 4, 0, s.slot, s.uid]);
  };
  P.tickRite = function (p, now) {
    const s = p.rt, k = s.k, t = now - s.t0;
    if (s.kind === 'harae') {
      if (now < p.stunUntil || p.charm || p.grabbedBy || p.pin || p.air || p.nl || p.fear || p.mute || (p.altPressT >= s.t0 && t > 0.05)) { this.dropRite(p, now); return; }
      if (t >= k.charge - EPS) this.releaseHarae(p, s, now);
      return;
    }
    p.x = s.x; p.y = s.y; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
    if (s.kind === 'homura') {
      if (t < k.windup - EPS) return;
      p.rt = null;
      this.releaseHomura(p, s, now);
      return;
    }
    // 三千大世界
    const w = this.worlds.find(x => x.id === s.wid);
    if (!w) { this.riteDone(p, now); return; }
    if (s.st < 1 && t >= k.warn - EPS) { s.st = 1; this.bindAll(p, w, now); this.worldEvent(w, 2); }
    if (s.st < 2 && t >= k.t1 - EPS) { s.st = 2; this.worldEvent(w, 3); this.worldCut(p, w, k.slash1, 0, now); }
    if (s.st < 3 && t >= k.t2 - EPS) { s.st = 3; this.worldEvent(w, 4); this.worldCut(p, w, k.slash2, k.kneel, now); }
    if (s.st < 4 && t >= k.draw - EPS) { s.st = 4; this.worldEvent(w, 5); }
    if (s.st < 5 && t >= k.t3 - EPS) { s.st = 5; this.worldEvent(w, 6); this.worldCut(p, w, s.ans ? k.ansSlash3 : k.slash3, 0, now); if (p.rt === s) this.endWorld(w, 0); }
    if (p.rt === s && t >= k.total - EPS) this.riteDone(p, now);
  };
  P.riteDone = function (p, now) {                           // 三千大世界結束：無敵跟著結束
    if (p.rt.k.invuln) p.wuUntil = Math.min(p.wuUntil, now);
    p.rt = null;
  };

  // step() 裡所有位移都算完之後：被束縛的人拉回原地、結界擋人、跳神樂的人清掉這個 tick 新中的負面狀態
  P.mikoAfter = function (now) {
    if (this.scars.length) this.updateScars(now);
    if (this.flames.length) this.updateFlames(now);
    for (const q of this.players.values()) {
      const b = q.bind;
      if (!b || !q.alive || b.slow > 0) continue;
      if (q.grabbedBy || q.air || q.pin) { b.x = q.x; b.y = q.y; continue; }      // 被別人抓著走、被吞進盒子：綁在新的位置
      q.x = b.x; q.y = b.y; q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    }
    if (this.wards.length) this.updateWards(now);
    for (const p of this.players.values()) if (p.dn && p.alive) this.cleanse(p, now);
  };

  // ------------------------------------------------------------------ 主動技能
  // 被赤紅絲線束縛（撞不動的目標只是減速，不算）：普攻、投擲物、技能全部不能用，只剩舉盾、換技能組，和解得掉絲線的神樂（tryKagura 排在前面）
  P.disarmed = function (p) { return !!p.bind && !(p.bind.slow > 0); };
  P.boundTry = function (p, now) {                        // 束縛中按了攻擊或技能：提示一下（最多每 0.8 秒一次），按鍵不留著
    if (!this.disarmed(p)) return;
    if ((p.firePressT >= 0 || p.thrPressT >= 0 || p.vPressT >= 0 || p.rPressT >= 0 || p.kPressT.some(t => t >= 0)) && now >= (p.bind.told || 0)) { p.bind.told = now + 0.8; this.events.push(['mth', p.id, 1]); }
    p.firePressT = p.thrPressT = p.vPressT = p.rPressT = -1; p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1;
  };
  // 絲線落下的那一刻：揮到一半、蓄力、瞄準、持續施放中的招式全部停下來
  P.disarm = function (q, now) {
    this.haltMove(q, now);
    this.interrupt(q, now);
    if (q.rt && q.rt.kind === 'harae') this.dropRite(q, now);
    if (q.bn) { this.events.push(['cs', q.id, 2, q.bn.n, q.bn.slot, uidOf(q.bn.k, q.bn.slot)]); q.bn = null; }
    if (q.fs && !q.grabbedBy) this.endGrab(q, 2);
    if (q.sh && q.sh.q) q.sh.q.length = 0;                 // 巫妖的陰影還沒跟著放出來的那幾下
    q.swing = null;
  };
  // 位移的招式：被赤紅絲線束縛的時候按了不會發動（不進冷卻）。回傳 true = 擋下了
  P.boundMove = function (p, kind) {
    if (!p.bind || p.bind.slow > 0 || !STATUS.MOVES[kind]) return false;
    this.events.push(['mth', p.id, 1]);
    return true;
  };
  // 神樂在被恐懼、混亂、震懾、釘住的時候也能放（暈眩、魅惑、被抓住不行），所以排在 updateSkills 的最前面自己處理
  P.tryKagura = function (p, now) {
    const cs = this.cOf(p);
    for (let i = 0; i < 3; i++) {
      const k = cs[i];
      if (!k || k.kind !== 'kagura' || p.kPressT[i] < 0 || now - p.kPressT[i] > CFG.SKILL_BUFFER) continue;
      if (now < p.stunUntil || (p.charm && !p.charm.flee) || p.swing || p.dn || p.rt || p.muga || now < p.lockUntil || now < p.ccd[cdKey(k, i)]) return false;
      return this.startCharSkill(p, i, k, now);
    }
    return false;
  };
  P.startMiko = function (p, slot, k, now, ev) {
    if (p.rt || p.dn || p.muga) return true;
    const u = uidOf(k, slot);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.firePressT = -1;
    if (k.kind === 'harae') {                             // 詠唱完才進冷卻、才用掉供奉
      p.altPressT = -1;
      p.rt = { kind: 'harae', k, slot, uid: u, t0: now, st: 0 };
      ev(5, r2(k.charge));
      return true;
    }
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    const ans = this.answer(p), aim = p.aim;
    if (k.kind === 'kagura') {
      p.dn = { until: now + k.duration, k, slot, uid: u, ans, heal: 0 };
      const n = this.cleanse(p, now);
      ev(1, ans).push(r1(p.x), r1(p.y));
      if (n) this.events.push(['mcl', p.id, n]);
    } else if (k.kind === 'kekkai') {
      const at = this.aimSpot(p, k.range);
      this.addWard(p, k, slot, at.x, at.y, ans ? k.ansDuration : k.duration, now);
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      ev(1, ans).push(r1(at.x), r1(at.y));
    } else if (k.kind === 'homura') {
      p.rt = { kind: 'homura', k, slot, uid: u, t0: now, ang: aim, x: p.x, y: p.y, ans, st: 0 };
      p.kvx = 0; p.kvy = 0;
      ev(1, ans).push(r1(p.x), r1(p.y));
    } else if (k.kind === 'muga') {
      p.muga = { until: now + (ans ? k.ansDuration : k.duration), next: now, n: 0, k, slot, uid: u, ans, hit: new Map() };
      ev(1, ans).push(r1(p.x), r1(p.y));
    } else if (k.kind === 'sanzen') {
      const w = { id: nextId(this), o: p.id, osid: p.sid, x: r1(p.x), y: r1(p.y), r: k.radius, t0: now, ans, ang: aim, k, w: skillW(k, slot) };
      this.worlds.push(w);
      p.rt = { kind: 'sanzen', k, slot, uid: u, t0: now, ang: aim, x: p.x, y: p.y, ans, st: 0, wid: w.id };
      if (k.invuln) p.wuUntil = Math.max(p.wuUntil, now + k.total);      // 施放期間無敵（V0.28.1）：一結束就收回，見 riteDone
      p.kvx = 0; p.kvy = 0;
      ev(1, ans).push(r1(p.x), r1(p.y));
      this.worldEvent(w, 1);
    }
    return true;
  };

  // ---- 清淨事祓：揮下御幣
  P.releaseHarae = function (p, s, now) {
    const k = s.k, x = p.x, y = p.y, w = skillW(k, s.slot);
    p.rt = null;
    p.ccd[cdKey(k, s.slot)] = now + k.cooldown;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    const ans = this.answer(p), r = ans ? k.ansRadius : k.radius;
    let n = 0;
    this.events.push(['cs', p.id, 1, ans, s.slot, s.uid, r1(x), r1(y)]);
    this.clearGround(p, x, y, r, now);
    for (const q of Array.from(this.players.values())) {
      if (!q.alive || q.gone) continue;
      if (q !== p && this.distTo(q, x, y) > r + PR) continue;
      if (q === p || this.ally(p, q)) {
        const c = this.cleanse(q, now);
        if (c) { n++; this.events.push(['mcl', q.id, c]); }
        continue;
      }
      if (q.sh && q.sh.up && Math.hypot(q.sh.x - x, q.sh.y - y) <= r) { this.breakShade(q, p.id); n++; }
      if (q.air) continue;                                // 飛在空中的打不到
      n++;
      const dir = Math.atan2(q.y - y, q.x - x) || 0, sum = STATUS.summonOf(q.chr);
      const o = { kind: 'skill', w, dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true };
      if (sum && sum.size === 'small') { this.damage(q, p, Math.ceil(q.hp), Object.assign(o, { pure: true, nobonus: true })); continue; }
      if (sum) { this.damage(q, p, k.big, o); continue; }
      if (now < q.invulnUntil || now < q.wuUntil) { this.damage(q, p, k.damage, o); continue; }      // 無敵中：增益也不會被清掉
      const c = this.purge(q, now);
      this.damage(q, p, Math.min(k.damageMax, k.damage + k.per * c), o);
    }
    for (const q of this.players.values()) if (q.air && q.sh && q.sh.up && q !== p && !this.ally(p, q) && Math.hypot(q.sh.x - x, q.sh.y - y) <= r) this.breakShade(q, p.id);
    if (this.lamp) this.lampBlast(p, x, y, r, k.damage, false);      // V0.54：水晶燈
    this.eachProp(p, (o, R, kind) => { if (kind === 1 && Math.hypot(o.x - x, o.y - y) <= r + R) { n++; this.hitProp(o, kind, k.big); } });      // 大型的召喚物：煙囪
    this.events.push(['mhr', p.id, r1(x), r1(y), r, ans, n]);
  };

  // ---- 森羅炎象
  P.releaseHomura = function (p, s, now) {
    const k = s.k, w = skillW(k, s.slot);
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    this.events.push(['mhm', p.id, r1(p.x), r1(p.y), r2(s.ang), k.range, k.arc]);
    if (this.lamp) this.lampFan(p, p.x, p.y, s.ang, k.arc, k.range, k.damage, true);      // V0.54
    this.flames.push({ id: nextId(this), o: p.id, osid: p.sid, x: r1(p.x), y: r1(p.y), ang: s.ang, range: k.range, arc: k.arc, until: now + (s.ans ? k.ansBurnTime : k.burnTime), next: now + k.burnTick, k, w });
    this.meleeArc(p, s.ang, k.range, k.arc, new Set(), 0, (q, dir) => {
      this.damage(q, p, k.damage, { kind: 'skill', w, dir, kb: k.knockback, stun: 0, x: q.x, y: q.y, nocrit: true });
    }, k.damage);
  };
  P.updateFlames = function (now) {
    this.flames = this.flames.filter(f => now < f.until + EPS);
    for (const f of this.flames.slice()) {
      if (now < f.next - EPS) continue;
      f.next += f.k.burnTick;
      const a = ownerOf(this, f.o, f.osid), hw = f.arc * D2R / 2;
      for (const q of Array.from(this.players.values())) {
        if (!q.alive || q.air || q.id === f.o || this.allyOwner(f.o, f.osid, q)) continue;
        const qn = this.nearArc(q, f.x, f.y, f.ang, hw, f.range + PR, q), dx = qn.x - f.x, dy = qn.y - f.y, d = Math.hypot(dx, dy);
        if (d > f.range + PR || (d > PR && Math.abs(angDiff(Math.atan2(dy, dx), f.ang)) > hw) || !this.losTo(f.x, f.y, q)) continue;
        this.damage(q, a, f.k.burnDps * f.k.burnTick, { kind: 'skill', w: f.w, dir: d > 0.5 ? Math.atan2(dy, dx) : f.ang, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true, nobonus: true, noburn: true, burn: true });      // burn（V0.71）：燒著的地面
      }
    }
  };

  // ---- 天殺殺無我：按住左鍵就一直斬（room.js 的攻擊那一段交過來）
  P.mugaSlash = function (p, w, now, want) {
    const g = p.muga, k = g.k;
    if (!want || now < g.next - EPS) return;
    p.firePressT = -1;
    const every = k.every * this.attackCd(p, w) / w.cooldown;
    g.next = g.next > now - DT * 1.5 ? g.next + every : now + every;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    const reach = (w.range + k.rangeAdd) * this.lureReach(p), s = { hell: this.hellOn(p) };
    // 白痕：身前一段距離、斜斜的一道，左右交替；被牆擋住的部分不算
    const side = g.n++ % 2 ? 1 : -1, sa = p.aim + side * (62 + Math.random() * 26) * D2R, map = this.map;
    const stop = (x0, y0, x1, y1) => { const h = map.raycast(x0, y0, x1, y1); return h ? { x: h.x - (x1 - x0) * 0.02, y: h.y - (y1 - y0) * 0.02 } : { x: x1, y: y1 }; };
    const m = stop(p.x, p.y, p.x + Math.cos(p.aim) * reach * 0.7, p.y + Math.sin(p.aim) * reach * 0.7), L = k.scarLength / 2;
    const e0 = stop(m.x, m.y, m.x - Math.cos(sa) * L, m.y - Math.sin(sa) * L), e1 = stop(m.x, m.y, m.x + Math.cos(sa) * L, m.y + Math.sin(sa) * L);
    const c = { o: p.id, osid: p.sid, x0: r1(e0.x), y0: r1(e0.y), x1: r1(e1.x), y1: r1(e1.y), until: now + k.scarTime, k, w: skillW(k, g.slot), hit: g.hit };
    this.scars.push(c);
    this.events.push(['mms', p.id, r2(p.aim), g.n, c.x0, c.y0, c.x1, c.y1]);
    this.meleeArc(p, p.aim, reach, w.arc, new Set(), this.rewindTicks(p), (q, dir) => {
      this.damage(q, p, k.damage, { kind: 'melee', w: p.w, dir, kb: w.knockback * 0.15, stun: 0, x: q.x, y: q.y, noflinch: true });
      g.hit.set(q.id, Math.max(g.hit.get(q.id) || 0, now + 0.12 - k.scarEvery));      // 剛被斬到的那一刻不會同時被白痕割到
      this.mikoHit(p, q, s, now);
    }, k.damage);
  };
  P.updateScars = function (now) {
    this.scars = this.scars.filter(c => now < c.until - EPS);
    for (const c of this.scars) {
      const a = ownerOf(this, c.o, c.osid);
      for (const q of Array.from(this.players.values())) {
        if (!q.alive || q.air || q.id === c.o || this.allyOwner(c.o, c.osid, q) || now < (c.hit.has(q.id) ? c.hit.get(q.id) + c.k.scarEvery : 0) - EPS) continue;
        const dx = c.x1 - c.x0, dy = c.y1 - c.y0, L = Math.hypot(dx, dy) || 1, qn = this.nearLine ? this.nearestOnBody(q, c) : q;
        const t = Math.max(0, Math.min(1, ((qn.x - c.x0) * dx + (qn.y - c.y0) * dy) / (L * L))), d = Math.hypot(c.x0 + dx * t - qn.x, c.y0 + dy * t - qn.y);
        if (d > this.hitROf(q) + c.k.scarWidth) continue;
        c.hit.set(q.id, now);
        this.damage(q, a, c.k.scarDamage, { kind: 'skill', w: c.w, dir: Math.atan2(dy, dx), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true, nobonus: true });
      }
    }
  };
  // 白痕離這個人最近的地方（受擊範圍不是小圓的角色要用身體上的點）
  P.nearestOnBody = function (q, c) { const mx = (c.x0 + c.x1) / 2, my = (c.y0 + c.y1) / 2; return this.closest(q, mx, my); };

  // ---- 三千大世界
  P.worldEvent = function (w, st) { this.events.push(['msz', w.o, st, w.x, w.y, w.r, r2(w.ang), w.ans]); };
  P.endWorld = function (w, why) {
    const i = this.worlds.indexOf(w);
    if (i < 0) return;
    this.worlds.splice(i, 1);
    for (const q of this.players.values()) if (q.bind && q.bind.wid === w.id) q.bind = null;
    if (why) this.worldEvent(w, why);
  };
  P.bindAll = function (p, w, now) {
    const k = w.k;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || this.distTo(q, w.x, w.y) > w.r + PR) continue;
      if (now < q.invulnUntil || now < q.wuUntil || q.vow || this.aloft(q) || this.steadfast(q) || (this.story && !this.story.canHurt(q, p))) continue;
      const until = w.t0 + k.t3 + 0.1;
      if (this.unmovable(q)) { q.bind = { until, wid: w.id, x: q.x, y: q.y, slow: k.heavySlow }; continue; }
      this.disarm(q, now);
      q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
      q.bind = { until, wid: w.id, x: q.x, y: q.y, slow: 0 };
    }
  };
  // 正在進行的位移招式停下來（結界擋下、絲線束縛）
  P.haltMove = function (q, now) {
    if (q.dash) this.endDash(q, 0);
    if (q.pn) this.endPounce(q, now, 1);
    if (q.seq) this.brandEnd(q, 2);
  };
  P.worldCut = function (p, w, dmg, kneel, now) {
    for (const q of Array.from(this.players.values())) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q)) continue;
      const qn = this.closest(q, w.x, w.y), d = Math.hypot(qn.x - w.x, qn.y - w.y);
      if (d > w.r + PR) continue;
      this.damage(q, p, dmg, { kind: 'skill', w: w.w, dir: d > 0.5 ? Math.atan2(qn.y - w.y, qn.x - w.x) : w.ang, kb: 0, stun: kneel && (!this.unmovable(q) || this.openStun(q)) ? kneel : 0, x: q.x, y: q.y, nocrit: true, pierce: true, fin: kneel > 0 || dmg >= w.k.slash3 });
      if (kneel && q.alive && q.stunUntil > now) q.kneel = q.stunUntil;
    }
    this.aoeShades(p, w.x, w.y, w.r, dmg, false);
  };
  // 給電腦對手看的：q 站在還沒收網的三千大世界裡、或別人的火焰裡 → 往哪裡跑；沒有危險回 null
  P.mikoDanger = function (q, now) {
    for (const w of this.worlds) {
      if (now - w.t0 >= w.k.warn || w.o === q.id || this.allyOwner(w.o, w.osid, q)) continue;
      const d = Math.hypot(q.x - w.x, q.y - w.y);
      if (d < w.r + PR + 6) return { ang: d > 1 ? Math.atan2(q.y - w.y, q.x - w.x) : q.aim, d: w.r + PR + 6 - d };
    }
    for (const f of this.flames) {
      if (f.o === q.id || this.allyOwner(f.o, f.osid, q)) continue;
      const dx = q.x - f.x, dy = q.y - f.y, d = Math.hypot(dx, dy), da = angDiff(Math.atan2(dy, dx), f.ang);
      if (d > f.range + PR + 4 || Math.abs(da) > f.arc * D2R / 2 + 0.1) continue;
      return { ang: f.range - d < 40 ? f.ang + da : f.ang + (da >= 0 ? 1 : -1) * (Math.PI / 2), d: 40 };
    }
    return null;
  };

  // ------------------------------------------------------------------ 尊神之名：結界
  P.addWard = function (p, k, slot, x, y, t, now) {
    const w = { id: nextId(this), o: p.id, osid: p.sid, x: r1(x), y: r1(y), r: k.radius, k, w: skillW(k, slot), hp: k.hp, max: k.hp, at: now + k.fly, until: now + k.fly + t, up: false, side: new Map() };
    this.wards.push(w);
    return w;
  };
  P.wardFoe = function (w, q) { return q.id !== w.o && !this.allyOwner(w.o, w.osid, q); };
  P.dropWard = function (w, why) {
    const i = this.wards.indexOf(w);
    if (i < 0) return;
    this.wards.splice(i, 1);
    this.events.push(['mwd', why, w.x, w.y, w.r, w.id, 0]);
  };
  P.hitWard = function (w, dmg, x, y) {
    if (!(dmg > 0) || !w.up || w.hp <= 0) return;
    w.hp -= dmg;
    if (w.hp <= 0) { this.dropWard(w, 3); return; }
    this.events.push(['mwd', 5, r1(x), r1(y), w.r, w.id, r2(w.hp / w.max)]);
  };
  P.updateWards = function (now) {
    for (const w of this.wards.slice()) {
      if (!w.up) {
        if (now < w.at - EPS) continue;
        w.up = true;
        this.events.push(['mwd', 1, w.x, w.y, w.r, w.id, r2(w.until - now)]);
      }
      if (now >= w.until - EPS) { this.dropWard(w, 2); continue; }
      for (const q of Array.from(this.players.values())) {
        if (!q.alive || q.gone || !this.wardFoe(w, q)) { w.side.delete(q.id); continue; }
        const inside = Math.hypot(q.x - w.x, q.y - w.y) < w.r, s = w.side.get(q.id);
        if (!s || s.sid !== q.sid) { w.side.set(q.id, { in: inside, x: q.x, y: q.y, at: -9, sid: q.sid }); continue; }      // 落成、重生、剛加入：照現在站在哪一邊
        if (inside === s.in) { s.x = q.x; s.y = q.y; continue; }
        if (this.crossWard(w, s, q, now)) break;          // 撞碎了
        if (!q.alive) w.side.delete(q.id);
      }
    }
  };
  // q 這個 tick 換了邊：擋回去。回傳 true = 結界被撞碎了
  P.crossWard = function (w, s, q, now) {
    const own = ownerOf(this, w.o, w.osid);
    if (this.unmovable(q)) {                              // 第 2 級以上的溫迪戈、Boss：硬闖
      this.dropWard(w, 3);
      this.damage(q, own, w.k.smash, { kind: 'skill', w: w.w, dir: Math.atan2(q.y - w.y, q.x - w.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nobonus: true });
      return true;
    }
    // 沿著他走過來的這一段找最後一個還在自己那一側、站得下人、也沒有越過別的結界的位置；都不行就退回上一個 tick 的位置（一定站得下）
    const dx = q.x - s.x, dy = q.y - s.y, L = Math.hypot(dx, dy), R = this.walkR(q), phase = !!q.eq.phase;
    const others = this.wards.filter(o => o !== w && o.up && o.side.has(q.id) && this.wardFoe(o, q));
    let to = { x: s.x, y: s.y };
    const hit = { x: q.x, y: q.y };
    for (let d = Math.min(L, 2 * w.r + 8000); d >= 0; d -= 2) {
      const x = s.x + (L > 0 ? dx / L * d : 0), y = s.y + (L > 0 ? dy / L * d : 0);
      if ((Math.hypot(x - w.x, y - w.y) < w.r) !== s.in) { hit.x = x; hit.y = y; continue; }
      if (!phase && this.map.circleBlocked(x, y, R)) continue;
      if (others.some(o => (Math.hypot(x - o.x, y - o.y) < o.r) !== o.side.get(q.id).in)) continue;
      to = { x, y };
      break;
    }
    // 正在進行的位移全部停下來；被抓著越過邊界的兩個人分開
    if (q.grabbedBy) { const a = this.byId.get(q.grabbedBy); if (a && a.fs) this.endGrab(a, 2); }
    if (q.fs) this.endGrab(q, 2);
    this.haltMove(q, now);
    if (q.air && q.air.x1 !== undefined) { q.air.x0 = q.air.x1 = to.x; q.air.y0 = q.air.y1 = to.y; q.air.t0 = now - q.air.dur; }      // 飛到一半：在邊界落地（下一個 tick 照正常的落地結算）
    q.x = to.x; q.y = to.y; s.x = to.x; s.y = to.y; q.kvx = 0; q.kvy = 0; q.hFrom = this.tick;
    if (now < s.at + w.k.every - EPS) return false;
    s.at = now;
    const out = Math.atan2(hit.y - w.y, hit.x - w.x), dir = s.in ? out + Math.PI : out, free = !q.air && !(q.bind && !(q.bind.slow > 0));
    this.events.push(['mwd', 4, r1(w.x + Math.cos(out) * w.r), r1(w.y + Math.sin(out) * w.r), w.r, w.id, 0]);
    this.damage(q, own, w.k.damage, { kind: 'skill', w: w.w, dir, kb: free ? w.k.bounce : 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nobonus: true, nocombo: true });
    return false;
  };
  /*
   * 飛行的東西這一步（x0,y0 → x1,y1）會不會撞在敵方的結界上：回傳最先撞到的 { w, t（0 ~ 1）, x, y }，沒有回 null。
   * o / osid = 誰射的（主人不在了照樣擋）。從裡面往外、從外面往裡都擋
   */
  P.wardBlock = function (o, osid, x0, y0, x1, y1) {
    let best = null;
    for (const w of this.wards) {
      if (!w.up || (w.o === o && w.osid === osid)) continue;
      const a = this.byId.get(o);
      if (a && a.sid === osid && !this.wardFoe(w, a)) continue;
      const dx = x1 - x0, dy = y1 - y0, fx = x0 - w.x, fy = y0 - w.y, A = dx * dx + dy * dy, B = fx * dx + fy * dy, C = fx * fx + fy * fy - w.r * w.r, D = B * B - A * C;
      if (A < 1e-9 || D <= 0) continue;
      const t = (-B + (C < 0 ? 1 : -1) * Math.sqrt(D)) / A;
      if (t < 0 || t > 1 || (best && t >= best.t)) continue;
      best = { w, t, x: x0 + dx * t, y: y0 + dy * t };
    }
    return best;
  };
  // 手榴彈：撞在敵方的結界上彈回去。回傳 true = 彈過了
  P.wardBounce = function (g, x0, y0) {
    const b = this.wards.length ? this.wardBlock(g.o, g.osid, x0, y0, g.x, g.y) : null;
    if (!b) return false;
    const nx = (b.x - b.w.x) / b.w.r, ny = (b.y - b.w.y) / b.w.r, dot = g.vx * nx + g.vy * ny;
    g.x = x0; g.y = y0;
    g.vx = (g.vx - 2 * dot * nx) * CFG.GRENADE_BOUNCE; g.vy = (g.vy - 2 * dot * ny) * CFG.GRENADE_BOUNCE;
    return true;
  };
  // 範圍攻擊、近戰掃到結界的那一圈（和陰影、煙囪同一批地方呼叫：aoeProps、arcProps）
  P.aoeWards = function (a, x, y, r, dmg) {
    if (!a) return;
    for (const w of this.wards.slice()) {
      if (!w.up || !this.wardFoe(w, a)) continue;
      const d = Math.hypot(x - w.x, y - w.y);
      if (Math.abs(d - w.r) > r) continue;
      const an = Math.atan2(y - w.y, x - w.x);
      this.hitWard(w, dmg, w.x + Math.cos(an) * w.r, w.y + Math.sin(an) * w.r);
    }
  };
  P.arcWards = function (p, aim, range, hw, hitSet, dmg) {
    for (const w of this.wards.slice()) {
      if (!w.up || hitSet.has('w' + w.id) || !this.wardFoe(w, p)) continue;
      for (const an of [aim, aim - hw * 0.8, aim + hw * 0.8]) {
        const b = this.wardBlock(p.id, p.sid, p.x, p.y, p.x + Math.cos(an) * range, p.y + Math.sin(an) * range);
        if (!b || b.w !== w || !this.map.lineOfSight(p.x, p.y, b.x, b.y)) continue;
        hitSet.add('w' + w.id);
        this.hitWard(w, dmg, b.x, b.y);
        break;
      }
    }
  };

  // ------------------------------------------------------------------ 送給畫面的
  // rows = 這個人收得到的玩家列（被煙、變暗擋住的不在裡面）；sight = 看得到多遠（0 = 沒有限制）
  P.mikoSnap = function (p, msg, rows, sight, now) {
    const me = msg.me, left = (t) => Math.max(0, r2(t - now)), see = (o, r) => !sight || !p.alive || this.near(p, o.x, o.y, sight + r), mine = (o) => (o.o === p.id && o.osid === p.sid) || this.allyOwner(o.o, o.osid, p) ? 1 : 0;
    if (this.wards.length) { const l = this.wards.filter(w => see(w, w.r)).map(w => [w.id, w.x, w.y, w.r, w.up ? 1 : 0, left(w.up ? w.until : w.at), r2(w.hp / w.max), mine(w)]); if (l.length) msg.kw = l; }
    if (this.flames.length) { const l = this.flames.filter(f => see(f, f.range)).map(f => [f.id, f.x, f.y, r2(f.ang), f.range, f.arc, left(f.until), mine(f)]); if (l.length) msg.kf = l; }
    if (this.worlds.length) msg.kz = this.worlds.map(w => [w.id, w.x, w.y, w.r, r2(now - w.t0), r2(w.ang), mine(w), w.ans]);
    if (p.chr.offering) me.of = p.ofr;
    if (p.dn || p.muga || p.bind || p.scorch || now < p.turnUntil) me.mm = [p.dn ? left(p.dn.until) : 0, p.muga ? left(p.muga.until) : 0, p.bind ? left(p.bind.until) : 0, p.scorch ? left(p.scorch.until) : 0, left(p.turnUntil)];
    const S = p.chr.sense;
    if (!S || !p.alive) return;
    const dots = [], got = new Set(rows.map(r => r[0]));
    for (const q of this.players.values()) if (q !== p && q.alive && !q.gone && !this.ally(p, q) && this.distTo(q, p.x, p.y) <= S.range && (!got.has(q.id) || !this.map.lineOfSight(p.x, p.y, q.x, q.y))) dots.push(Math.round(q.x), Math.round(q.y));
    if (dots.length) me.sn = dots;
    const traps = [];
    for (const b of this.boxes) if (!b.victim && (b.trap || (b.gift && b.gift.bad)) && this.near(p, b.x, b.y, S.range) && !(b.o === p.id && b.osid === p.sid) && !this.allyOwner(b.o, b.osid, p)) traps.push(b.id);
    if (traps.length) me.sg = traps;
  };
  P.mikoSees = function (p, e) {
    switch (e[0]) {
      case 'mth': return e[1] === p.id;
      case 'mwd': return this.near(p, e[2], e[3], CFG.EVENT_RANGE + 160);
      case 'mhr': case 'mhm': return e[1] === p.id || this.near(p, e[2], e[3], CFG.EVENT_RANGE + 100);
      case 'msz': return e[1] === p.id || this.near(p, e[3], e[4], CFG.EVENT_RANGE + 160);
    }
    return undefined;
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugMiko = function (p, d) {
    const now = this.time, of = (kind) => (p.chr.allSkills || []).find(x => x && x.kind === kind);
    if (d.clear) { this.mikoClear(p); this.mikoSweep(p); }
    if (Number.isFinite(d.ofr)) p.ofr = d.ofr;
    if (Number.isFinite(d.bind)) p.bind = d.bind > 0 ? { until: now + d.bind, wid: 0, x: p.x, y: p.y, slow: 0 } : null;
    if (Number.isFinite(d.scorch)) { const a = this.byId.get(d.by) || p; p.scorch = null; if (d.scorch) this.applyScorch(p, a, { burnDamage: 9, burnTime: 3, burnTick: 0.5 }, now); }
    if (Number.isFinite(d.muga) && of('muga')) p.muga = d.muga > 0 ? { until: now + d.muga, next: now, n: 0, k: of('muga'), slot: 1, uid: uidOf(of('muga'), 1), ans: 0, hit: new Map() } : null;
    if (d.cd) p.ccd.fill(0);
    if (d.ward && of('kekkai')) { const w = this.addWard(p, of('kekkai'), 1, d.ward.x, d.ward.y, d.ward.t || 4, now); w.at = now; w.until = now + (d.ward.t || 4); return { id: w.id }; }
    return undefined;
  };
  P.debugMikoState = function (p) {
    const now = this.time, left = (o) => (o ? Math.max(0, o.until - now) : 0);
    return {
      miko: {
        ofr: p.ofr, dn: left(p.dn), rt: p.rt ? p.rt.kind : '', muga: left(p.muga), bind: left(p.bind), slow: p.bind ? p.bind.slow : 0, kneel: Math.max(0, p.kneel - now), scorch: left(p.scorch),
        wards: this.wards.map(w => ({ id: w.id, x: w.x, y: w.y, r: w.r, up: w.up, hp: w.hp, left: w.until - now })), flames: this.flames.map(f => ({ left: f.until - now })), scars: this.scars.length, worlds: this.worlds.length
      }
    };
  };
}

module.exports = { install, MIKO_KINDS };
