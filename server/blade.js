'use strict';
/*
 * PIXEL ARENA V0.65 - 測試用角色「利刃」這一類角色的機制（install 到 Room.prototype；room.js 裡只有接點，找「V0.65」）
 *
 * 只看角色資料的欄位，不看角色 id；數字全部在 shared/characters.js：
 *   death: { kind: 'realm' }  被動「國度」
 *   nonlinear                 被動「非線性移動」（空白鍵）
 *   paradigm                  被動「坍縮範式」
 *   converge                  被動「趨同性消耗」
 *
 * ── 國度 ────────────────────────────────────────────────────
 *   this.realms = [{ id, x, y, t0, D(角色資料的 death), o, osid, fl(哪一層樓), holes: [{ x, y, r }] }]
 *   半徑照時間算（realmR）：grow 秒內擴散到 radius，duration 秒時刀倒下，再花 fade 秒從邊緣往內退。不看牆。
 *   清淨事祓清掉的是「範圍內的部分」：在 holes 加一個洞（realmCut），洞裡沒有效果；整片都在範圍裡才整個收掉。
 *   站在裡面的敵人每一刻都重新給一次狀態，期限一律是「現在 + linger」，所以離開之後再持續 linger 秒。
 *   每一種狀態各有自己的欄位（shared/status.js 的 BAD），清除和免疫照原本的規矩一種一種算：
 *     fear 混亂（applyFear）、wt 凋零（applyWither）、bleeds 流血（applyBleed）、charm 恐懼（applyFlee，inward = 往中心跑）
 *     cin  燃燒 { a, sid, until, next, dps, tick, acc }
 *     ruin 破滅 { until, dps, acc }：護甲類（面具、硬血甲冑、護甲…）和護盾（溢血護盾）各自每秒崩解 dps
 *     rot  腐敗 { a, sid, until, hp(上一次對帳時的生命), debt(還沒扣的) }：回復一律退回去、換成一樣多的傷害
 *     mire 強力緩速 { until, slow }
 *   完全免疫負面狀態的角色（dragonkin、unshaken）整組都不給；positronic 照它自己的清單（混亂、恐懼、流血無效，其他有效）。
 *   好幾片國度疊在一起：效果只算一份，恐懼往最近的那一片的中心跑。主人重生後照樣有效，自己走進去不受影響；主人離開房間就收掉。
 * ── 非線性移動 ──────────────────────────────────────────────
 *   p.hop  = { n 剩幾次, at 下一次什麼時候補 }；p.sureT = 到這個時間以前揮出去的第一刀必定暴擊
 *   p.echo = { x, y, until } 原地的那一個。受擊的判定（closest、nearArc、nearLine、sweep、losTo）對一個人只回傳「最近的那一個」，
 *            所以範圍攻擊同時蓋到兩個也只算一次；揮刀的時候兩個位置各掃一次，共用同一份「這一刀打過誰」。
 * ── 坍縮範式 ────────────────────────────────────────────────
 *   q.eqn = { o, osid, n 寫了幾行, until }；this.voids = [{ id, x, y, r, until, o }] 空洞：子彈、飛彈、普通的魔彈飛進去就消失（不分敵我）
 * ── 趨同性消耗 ──────────────────────────────────────────────
 *   p.cvg = { next, ids: [正在流失的人], acc: Map(玩家 → 零頭), heal 零頭 }。流失的是真實傷害（o.raw）：不看護甲、護盾、減傷，最少留 1 點
 *
 * 事件：
 *   ['Zr', 主人, 國度編號, x, y]                     國度打開（身體裂開）
 *   ['Zf', 主人, 國度編號, x, y]                     刀倒下，開始消退
 *   ['Zc', 主人, 國度編號, x, y, r]                  被清掉一塊
 *   ['Zh', 玩家, x0, y0, x1, y1]                     非線性移動：原地 → 新位置
 *   ['Zq', 被寫的人, 寫的人, 第幾行]                 多了一行算式
 *   ['Zp', 寫的人, x, y, r, 空洞編號]                寫滿了：坍縮
 *   ['Zv', 子彈的種類（0 子彈、1 飛彈、2 魔彈）, 編號, x, y]   飛進空洞消失
 * 快照：
 *   msg.rq [[編號, x, y, 最大半徑, 過了幾秒, grow, duration, fade, 主人, 洞 x, y, r, …], …]
 *   msg.vq [[編號, x, y, r, 還剩幾秒], …]
 *   msg.eq [[被寫的人, 幾行, 還剩幾秒], …]
 *   msg.ec [[誰, x, y, 還剩幾秒], …]                 原地的那一個
 *   msg.cq [[利刃, 正在流失的人…], …]
 *   me.hop [剩幾次, 最多幾次, 下一次還要幾秒, 必定暴擊還剩幾秒]
 *   me.rs  [燃燒, 破滅, 腐敗, 強力緩速]              還剩幾秒（其他四種用原本的欄位）
 *
 * 測試指令（PA_TEST_HOOKS）：blade { realm: { x, y, age } 放一片國度, hop: 幾次, rows: 幾行（by: 誰寫的）, void: { x, y, r, t },
 *   cin / ruin / rot / mire: 幾秒（by: 誰）, ov 溢血護盾, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');

const PR = CFG.PLAYER_R, DT = CFG.DT, D2R = Math.PI / 180;
const REALM_W = weaponConfig.realmW, PARADIGM_W = weaponConfig.paradigmW, CONVERGE_W = weaponConfig.convergeW;
const REALM_MAX = 4;             // 一個人最多同時留著幾片國度（再多就收掉最舊的）

function install(Room, T) {
  const { EPS, r1, r2, angDiff } = T;
  const P = Room.prototype;
  const who = (room, id, sid) => { const o = room.byId.get(id); return o && o.sid === sid ? o : null; };
  const dot = { kind: 'skill', kb: 0, stun: 0, nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true };
  const at = (q, w, dir) => Object.assign({ w, dir: dir || 0, x: q.x, y: q.y }, dot);

  // ------------------------------------------------------------------ 生命週期
  P.bladeInit = function (p) { Object.assign(p, { cin: null, ruin: null, rot: null, mire: null, eqn: null, echo: null, hop: null, sureT: 0, cvg: null }); };
  // 死亡、重生、離開、斷線：身上的東西清掉
  P.bladeClear = function (p) { p.cin = p.ruin = p.rot = p.mire = p.eqn = p.echo = p.cvg = null; p.sureT = 0; };
  P.bladeSpawn = function (p) { this.bladeClear(p); const N = p.chr.nonlinear; p.hop = N ? { n: N.charges, at: 0 } : null; };
  // 離開房間、測試的 reset（給人）；換地圖、新的一局（不給人）：場上的東西收掉
  P.bladeSweep = function (p) {
    this.realms = p ? this.realms.filter((z) => z.o !== p.id) : [];
    this.voids = p ? this.voids.filter((z) => z.o !== p.id) : [];
  };
  P.nextVoidId = function () { this.nextBlade = (this.nextBlade || 0) % 60000 + 1; return this.nextBlade; };

  // ------------------------------------------------------------------ 誰可以被碰到
  const immune = (q) => !!q.chr.dragonkin || !!q.chr.unshaken || !!q.chr.serene || !!q.srn;      // 免疫所有負面狀態
  P.bladeReach = function (q, a, now) {
    if (!q.alive || q.gone || q.air || now < q.invulnUntil || now < q.wuUntil || now < (q.absn || 0)) return false;
    if (this.tk && this.tkSafe(q)) return false;
    if (this.casino && this.casino.safe(q, a)) return false;
    return !this.story || this.story.canHurt(q, a);
  };
  // 東京的樓層在同一張平面上排開：範圍不會蓋到別的樓層
  P.levelOf = function (x, y) { return this.tk ? this.map.floorOf(x, y) : 0; };

  // ------------------------------------------------------------------ 國度
  P.openRealm = function (v, D, now) {
    const mine = this.realms.filter((z) => z.o === v.id && z.osid === v.sid);
    if (mine.length >= REALM_MAX) this.realms.splice(this.realms.indexOf(mine[0]), 1);
    const z = { id: this.nextVoidId(), x: Math.round(v.x), y: Math.round(v.y), t0: now, D, o: v.id, osid: v.sid, fl: this.levelOf(v.x, v.y), holes: [], fell: false };
    this.realms.push(z);
    this.events.push(['Zr', v.id, z.id, z.x, z.y]);
    return z;
  };
  P.realmR = function (z, now) {
    const D = z.D, t = now - z.t0;
    if (t < D.grow) { const k = 1 - t / D.grow; return D.radius * (1 - k * k); }
    return t < D.duration ? D.radius : D.radius * Math.max(0, 1 - (t - D.duration) / D.fade);
  };
  P.inRealm = function (z, q, now) {
    if (this.levelOf(q.x, q.y) !== z.fl) return false;
    const c = this.closest(q, z.x, z.y); if (Math.hypot(c.x - z.x, c.y - z.y) > this.realmR(z, now)) return false;
    for (const h of z.holes) if (Math.hypot(q.x - h.x, q.y - h.y) < h.r) return false;
    return true;
  };
  P.updateRealms = function (now) {
    for (const z of this.realms) if (!z.fell && now >= z.t0 + z.D.duration - EPS) { z.fell = true; this.events.push(['Zf', z.o, z.id, z.x, z.y]); }
    this.realms = this.realms.filter((z) => now < z.t0 + z.D.duration + z.D.fade - EPS);
    if (!this.realms.length) return;
    for (const q of this.players.values()) {
      let best = null, bd = 1e9, a = null;
      for (const z of this.realms) {
        const own = who(this, z.o, z.osid);
        if (!own || q === own || this.allyOwner(z.o, z.osid, q) || !this.bladeReach(q, own, now) || !this.inRealm(z, q, now)) continue;
        const d = Math.hypot(q.x - z.x, q.y - z.y); if (d < bd) { bd = d; best = z; a = own; }
      }
      if (best) this.realmTouch(q, a, best, now);
    }
  };
  // 站在裡面的這一刻：八種狀態各自重新計時
  P.realmTouch = function (q, a, z, now) {
    const D = z.D, until = now + D.linger;
    if (q.dn) return;                                    // 神樂舞動中：負面狀態一碰就清掉，不用給
    if (immune(q)) { if (q.chr.dragonkin) this.wyrmNote(q, now); else if (q.chr.unshaken) this.unshakenNote(q, now); else this.sereneNote(q); return; }
    // 混亂：已經在混亂中就只延長，不重送事件
    if (q.fear) { q.fear.until = Math.max(q.fear.until, until); q.fear.taken = Math.max(q.fear.taken, D.taken); }
    else this.applyFear(q, a, { duration: D.linger, taken: D.taken }, 1, now);
    // 凋零：疊滿
    this.applyWither(q, { id: a.id, chr: { wither: { max: D.wither, time: D.linger, dealt: D.witherDealt, slow: D.witherSlow } } }, D.wither, now);
    // 流血（同一個來源只重新計時，不疊加）、燃燒
    this.applyBleed(q, a, { bleedDps: D.bleed, bleedTime: D.linger, bleedTick: D.tick }, now);
    if (q.cin) { q.cin.until = until; q.cin.a = a.id; q.cin.sid = a.sid; }
    else q.cin = { a: a.id, sid: a.sid, until, next: now + D.tick, dps: D.burn, tick: D.tick, acc: 0 };
    // 恐懼：往中心跑
    if (q.charm) { if (q.charm.inward) { q.charm.until = Math.max(q.charm.until, until); q.charm.fx = z.x; q.charm.fy = z.y; } }
    else if (this.applyFlee(q, a, D.linger, D.flee, now) && q.charm) { Object.assign(q.charm, { inward: true, stop: 8, fx: z.x, fy: z.y, until }); }
    if (q.ruin) q.ruin.until = until; else q.ruin = { until, dps: D.ruin, acc: 0 };
    if (q.rot) { q.rot.until = until; q.rot.a = a.id; q.rot.sid = a.sid; } else q.rot = { a: a.id, sid: a.sid, until, hp: q.hp, debt: 0 };
    if (q.mire) { q.mire.until = until; q.mire.slow = Math.max(q.mire.slow, D.slow); } else q.mire = { until, slow: D.slow };
  };
  // 清淨事祓（server/miko.js 的 clearGround）：清掉 (x, y) 半徑 r 裡面的部分。回傳清到幾片
  P.realmCut = function (p, x, y, r, now) {
    let n = 0;
    for (const z of this.realms.slice()) {
      if ((z.o === p.id && z.osid === p.sid) || this.allyOwner(z.o, z.osid, p) || this.levelOf(x, y) !== z.fl) continue;
      const d = Math.hypot(x - z.x, y - z.y), R = this.realmR(z, now);
      if (d >= R + r) continue;
      n++;
      if (d + z.D.radius <= r) { this.realms.splice(this.realms.indexOf(z), 1); this.events.push(['Zc', z.o, z.id, Math.round(x), Math.round(y), Math.round(r)]); continue; }
      z.holes.push({ x: Math.round(x), y: Math.round(y), r: Math.round(r) }); if (z.holes.length > 8) z.holes.shift();
      this.events.push(['Zc', z.o, z.id, Math.round(x), Math.round(y), Math.round(r)]);
    }
    return n;
  };

  // ------------------------------------------------------------------ 每個 tick（updatePlayer 前段：排在完全免疫的角色清掉負面狀態後面）
  P.bladeOn = function (p) { return !!(p.cin || p.ruin || p.rot || p.mire || p.eqn || p.echo || p.hop || p.chr.converge); };
  P.tickBlade = function (p, now) {
    if (p.mire && now >= p.mire.until - EPS) p.mire = null;
    if (p.eqn && now >= p.eqn.until - EPS) p.eqn = null;
    if (p.echo && now >= p.echo.until - EPS) p.echo = null;
    if (p.ruin) this.tickRuin(p, now);
    if (p.cin) { this.tickCinder(p, now); if (!p.alive) return; }
    const N = p.chr.nonlinear, h = p.hop;
    if (h && N && h.n < N.charges && now >= h.at - EPS) { h.n++; h.at = h.n < N.charges ? h.at + N.regen : 0; }
    if (p.chr.converge) this.tickConverge(p, now);
  };
  P.tickCinder = function (p, now) {
    const c = p.cin, a = who(this, c.a, c.sid);
    if (!a) { p.cin = null; return; }
    if (now >= c.next - EPS) {
      c.next += c.tick; c.acc += c.dps * c.tick; const n = Math.floor(c.acc + EPS); c.acc -= n;
      if (n > 0) { this.damage(p, a, n, at(p, REALM_W, Math.atan2(p.y - a.y, p.x - a.x))); if (!p.alive) return; }
    }
    if (now >= c.until - EPS) p.cin = null;
  };
  // 破滅：護甲類一共掉 n 點（由外往內）、護盾掉 n 點
  P.tickRuin = function (p, now) {
    const c = p.ruin;
    c.acc += c.dps * DT; const n = Math.floor(c.acc + EPS); c.acc -= n;
    if (n > 0) {
      let left = n;
      if (p.lar > 0) left -= this.larTake(p, left);
      if (left > 0 && p.msk > 0) left -= this.maskTake(p, left);
      if (left > 0 && p.hb > 0) { const k = Math.min(p.hb, left); p.hb -= k; left -= k; }
      if (left > 0 && p.armor > 0) p.armor = Math.max(0, p.armor - left);
      if (p.ov > 0) p.ov = Math.max(0, p.ov - n);
    }
    if (now >= c.until - EPS) p.ruin = null;
  };
  // 腐敗的對帳：生命比上一次多出來的就是回復——退回去，記成還沒扣的傷害。受傷之前、每個 tick 的最後各對一次
  P.rotNote = function (v) { const c = v.rot, up = v.hp - c.hp; if (up > 0) { v.hp = c.hp; c.debt += up; } else c.hp = v.hp; };
  // step() 的最後：回復換成傷害
  P.bladeAfter = function (now) {
    for (const p of this.players.values()) {
      if (!p.rot) continue;
      if (!p.alive) { p.rot = null; continue; }
      const c = p.rot; this.rotNote(p);
      const n = Math.floor(c.debt + EPS);
      if (n > 0) { c.debt -= n; const a = who(this, c.a, c.sid); this.damage(p, a, n, at(p, REALM_W, p.aim)); }
      if (p.rot === c && now >= c.until - EPS) p.rot = null;
    }
    if (this.voids.length) this.voids = this.voids.filter((z) => now < z.until - EPS);
  };

  // ------------------------------------------------------------------ 非線性移動
  // 離 (x, y) 最近、站得下的地方：準心的位置站得下就是那裡，不然一圈一圈往外找
  P.nearSpot = function (p, x, y, range) {
    const map = this.map, R = this.walkR(p), fl = this.levelOf(p.x, p.y), was = map.loose;
    const ok = (u, v) => u > R + 1 && v > R + 1 && u < map.PW - R - 1 && v < map.PH - R - 1 && Math.hypot(u - p.x, v - p.y) <= range + 0.5 && !map.circleBlocked(u, v, R) && this.levelOf(u, v) === fl;
    map.loose = false;                                   // 半空當成牆：不會出現在塔外面
    let out = null;
    if (ok(x, y)) out = { x, y };
    for (let r = 2; r <= range && !out; r += 2) {
      const n = Math.max(12, Math.ceil(r * 1.6)), a0 = Math.atan2(p.y - y, p.x - x);      // 同樣近的先看靠自己這一側
      for (let i = 0; i < n && !out; i++) { const a = a0 + (i & 1 ? -1 : 1) * Math.ceil(i / 2) * 2 * Math.PI / n, u = x + Math.cos(a) * r, v = y + Math.sin(a) * r; if (ok(u, v)) out = { x: u, y: v }; }
    }
    map.loose = was;
    return out || { x: p.x, y: p.y };
  };
  P.tryHop = function (p, now, stunned) {
    const N = p.chr.nonlinear, h = p.hop;
    if (p.fPressT < 0) return;
    if (!h || p.fear || p.mute || p.nl || now - p.fPressT > CFG.SKILL_BUFFER) { p.fPressT = -1; return; }      // 混亂、震懾、被釘住：和飛行一樣不能用
    if (this.boundMove(p, 'nonlinear')) { p.fPressT = -1; return; }      // 被赤紅絲線束縛
    if (stunned || p.chold || now < p.lockUntil || h.n <= 0) return;
    p.fPressT = -1;
    const d = Math.min(N.range, p.aimD > 0 ? p.aimD : N.range), x0 = p.x, y0 = p.y, s = this.nearSpot(p, x0 + Math.cos(p.aim) * d, y0 + Math.sin(p.aim) * d, N.range);
    if (h.n === N.charges) h.at = now + N.regen;
    h.n--;
    if (this.sides) this.sides.spill(p, 1);
    p.echo = { x: x0, y: y0, until: now + N.echo };
    p.x = s.x; p.y = s.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.tick;
    p.sureT = now + N.sure;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.flight = (p.acc.wu.flight || 0) + 1;
    this.events.push(['Zh', p.id, r1(x0), r1(y0), r1(p.x), r1(p.y)]);
  };
  // 揮刀的那一刻（room.js）：這一刀是不是必定暴擊
  P.sureStrike = function (p, now) { if (!(now < p.sureT - EPS)) return false; p.sureT = 0; return true; };

  // ------------------------------------------------------------------ 兩個自己：受擊的判定一律只回傳其中一個
  const closest = P.closest, nearArc = P.nearArc, nearLine = P.nearLine, sweep = P.sweep, losTo = P.losTo, meleeArc = P.meleeArc;
  P.closest = function (q, x, y, t) {
    const h = closest.call(this, q, x, y, t), e = q.echo; if (!e) return h;
    return Math.hypot(e.x - x, e.y - y) < Math.hypot(h.x - x, h.y - y) ? { x: e.x, y: e.y } : h;
  };
  P.nearArc = function (q, x, y, ang, half, reach, t) {
    const h = nearArc.call(this, q, x, y, ang, half, reach, t), e = q.echo; if (!e) return h;
    const inside = (o) => { const d = Math.hypot(o.x - x, o.y - y); return d <= PR || (d <= reach && Math.abs(angDiff(Math.atan2(o.y - y, o.x - x), ang)) <= half); };
    return !inside(h) && inside(e) ? { x: e.x, y: e.y } : h;
  };
  P.nearLine = function (q, x, y, ux, uy, len, t) {
    const h = nearLine.call(this, q, x, y, ux, uy, len, t), e = q.echo; if (!e) return h;
    const off = (o) => { const a = Math.max(0, Math.min(len, (o.x - x) * ux + (o.y - y) * uy)); return Math.hypot(o.x - x - ux * a, o.y - y - uy * a); };
    return off(e) < off(h) ? { x: e.x, y: e.y } : h;
  };
  P.sweep = function (q, r, segT, t) {
    const a = sweep.call(this, q, r, segT, t), e = q.echo; if (!e) return a;
    const b = segT(e.x, e.y, r); return b >= 0 && (a < 0 || b < a) ? b : a;
  };
  P.losTo = function (x, y, q, t) { return losTo.call(this, x, y, q, t) || (!!q.echo && this.map.lineOfSight(x, y, q.echo.x, q.echo.y)); };
  // 揮刀：原地的那一個也從自己的位置掃一次，同一刀對同一個人只算一次（共用 hitSet）
  P.meleeArc = function (p, aim, range, arc, hitSet) {
    meleeArc.apply(this, arguments);
    const e = p.echo; if (!e || !p.alive || !p.swing || p.swing.hit !== hitSet) return;
    const x = p.x, y = p.y; p.x = e.x; p.y = e.y;
    try { meleeArc.apply(this, arguments); } finally { p.x = x; p.y = y; }
  };

  // ------------------------------------------------------------------ 坍縮範式
  // 長刀真的打到 q（room.js 的近戰判定）。before = 打之前寫了幾行（這一刀把人打死了，寫滿的那一下照樣成立）
  P.rowsOn = function (p, q, now) { const c = q.eqn; return c && c.o === p.id && c.osid === p.sid && now < c.until ? c.n : 0; };
  P.writeRow = function (p, q, before, now) {
    const K = p.chr.paradigm, n = before + 1;
    if (!q.alive && n < K.need) return;
    this.events.push(['Zq', q.id, p.id, n]);
    if (n < K.need) { q.eqn = { o: p.id, osid: p.sid, n, until: now + K.time }; return; }
    q.eqn = null; this.paradigmHit(p, q.x, q.y, now);
  };
  P.paradigmHit = function (p, x, y, now) {
    const K = p.chr.paradigm, fl = this.levelOf(x, y), id = this.nextVoidId();
    this.events.push(['Zp', p.id, Math.round(x), Math.round(y), K.radius, id]);
    this.voids.push({ id, x: Math.round(x), y: Math.round(y), r: K.hole, until: now + K.holeTime, o: p.id });
    for (const q of Array.from(this.players.values())) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || this.levelOf(q.x, q.y) !== fl) continue;
      const c = this.closest(q, x, y), d = Math.hypot(c.x - x, c.y - y); if (d > K.radius + PR) continue;
      this.damage(q, p, q.maxHp * K.hpFrac, { kind: 'skill', w: PARADIGM_W, dir: d > 0.5 ? Math.atan2(y - q.y, x - q.x) : 0, kb: Math.hypot(q.x - x, q.y - y) * CFG.KNOCKBACK_DECAY, stun: 0, x: q.x, y: q.y, nocrit: true, pure: true, pierce: true, nobonus: true });
    }
    this.aoeShades(p, x, y, K.radius, 9999, false);
  };
  // 空洞：從 (x, y) 沿 (ux, uy) 飛 len，碰到空洞的位置（0 ~ 1），沒碰到 = -1
  P.voidAt = function (x, y, ux, uy, len) {
    let best = -1;
    for (const z of this.voids) {
      const a = Math.max(0, Math.min(len, (z.x - x) * ux + (z.y - y) * uy)), d = Math.hypot(x + ux * a - z.x, y + uy * a - z.y); if (d > z.r) continue;
      const k = len > 0 ? Math.max(0, a - Math.sqrt(z.r * z.r - d * d)) / len : 0; if (best < 0 || k < best) best = k;
    }
    return best;
  };

  // ------------------------------------------------------------------ 趨同性消耗
  P.tickConverge = function (p, now) {
    const K = p.chr.converge, c = p.cvg || (p.cvg = { next: now, ids: [], acc: new Map(), heal: 0 });
    if (now < c.next - EPS) return;
    c.next = now + K.tick; c.ids = [];
    if (p.hp >= p.maxHp || p.air || p.grabbedBy) { c.acc.clear(); return; }
    const fl = this.levelOf(p.x, p.y); let took = 0;
    for (const q of Array.from(this.players.values())) {
      if (q === p || this.ally(p, q) || !this.bladeReach(q, p, now) || this.levelOf(q.x, q.y) !== fl) continue;
      const gap = q.hp / q.maxHp - p.hp / p.maxHp;
      if (gap <= EPS || this.distTo(q, p.x, p.y) > K.radius) { c.acc.delete(q); continue; }
      const sum = Math.min(K.drain * K.tick * q.maxHp, gap * q.maxHp) + (c.acc.get(q) || 0), n = Math.min(Math.floor(sum + EPS), Math.ceil(q.hp) - 1);
      c.ids.push(q.id);
      if (n <= 0) { c.acc.set(q, Math.min(1, sum)); continue; }
      c.acc.set(q, sum - n); const h0 = q.hp;
      this.damage(q, p, n, Object.assign(at(q, CONVERGE_W, Math.atan2(q.y - p.y, q.x - p.x)), { raw: true }));
      took += Math.max(0, h0 - q.hp);
    }
    for (const q of c.acc.keys()) if (!q.alive || q.gone) c.acc.delete(q);
    c.heal += took * K.heal; const h = Math.floor(c.heal + EPS);
    if (h > 0) { c.heal -= h; if (this.canHeal(p)) this.heal(p, h); }
  };

  // ------------------------------------------------------------------ 看得到、聽得到
  P.bladeSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'Zr': case 'Zf': case 'Zc': return this.near(p, e[3], e[4], R + 260);
      case 'Zh': return e[1] === p.id || this.near(p, e[2], e[3], R) || this.near(p, e[4], e[5], R);
      case 'Zp': return this.near(p, e[2], e[3], R);
      case 'Zv': return this.near(p, e[3], e[4], R);
    }
    return undefined;
  };
  P.bladeSnap = function (p, msg, rows, now) {
    const left = (t) => Math.max(0, r2(t - now)), seen = (id) => rows.some((r) => r[0] === id);
    if (this.realms.length) msg.rq = this.realms.map((z) => { const o = [z.id, z.x, z.y, z.D.radius, r2(now - z.t0), z.D.grow, z.D.duration, z.D.fade, z.o]; for (const h of z.holes) o.push(h.x, h.y, h.r); return o; });
    if (this.voids.length) msg.vq = this.voids.map((z) => [z.id, z.x, z.y, z.r, left(z.until)]);
    let eq = null, ec = null, cq = null;
    for (const q of this.players.values()) {
      if (!q.alive || !(q.eqn || q.echo || (q.cvg && q.cvg.ids.length)) || !seen(q.id)) continue;
      if (q.eqn) (eq || (eq = [])).push([q.id, q.eqn.n, left(q.eqn.until)]);
      if (q.echo) (ec || (ec = [])).push([q.id, r1(q.echo.x), r1(q.echo.y), left(q.echo.until)]);
      if (q.cvg && q.cvg.ids.length) { const l = q.cvg.ids.filter(seen); if (l.length) (cq || (cq = [])).push([q.id].concat(l)); }
    }
    if (eq) msg.eq = eq; if (ec) msg.ec = ec; if (cq) msg.cq = cq;
    if (p.hop && p.chr.nonlinear && this.mode.skills !== false) msg.me.hop = [p.hop.n, p.chr.nonlinear.charges, p.hop.n < p.chr.nonlinear.charges ? left(p.hop.at) : 0, left(p.sureT)];
    if (p.cin || p.ruin || p.rot || p.mire) msg.me.rs = [p.cin, p.ruin, p.rot, p.mire].map((c) => (c ? left(c.until) : 0));
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugBlade = function (p, d) {
    const now = this.time, by = this.byId.get(d.by) || p;
    if (d.clear) { this.bladeClear(p); if (p.chr.nonlinear) p.hop = { n: p.chr.nonlinear.charges, at: 0 }; }
    if (d.realm && p.chr.death && p.chr.death.kind === 'realm') { const z = this.openRealm({ id: p.id, sid: p.sid, x: d.realm.x, y: d.realm.y }, p.chr.death, now - (d.realm.age || 0)); return { id: z.id }; }
    if (Number.isInteger(d.hop) && p.hop) { p.hop.n = d.hop; p.hop.at = now + p.chr.nonlinear.regen; }
    if (Number.isInteger(d.rows)) p.eqn = d.rows > 0 ? { o: by.id, osid: by.sid, n: d.rows, until: now + 5 } : null;
    if (d.void) this.voids.push({ id: this.nextVoidId(), x: d.void.x, y: d.void.y, r: d.void.r || 20, until: now + (d.void.t || 2), o: p.id });
    if (Number.isFinite(d.cin)) p.cin = d.cin > 0 ? { a: by.id, sid: by.sid, until: now + d.cin, next: now + 0.5, dps: 10, tick: 0.5, acc: 0 } : null;
    if (Number.isFinite(d.ruin)) p.ruin = d.ruin > 0 ? { until: now + d.ruin, dps: 20, acc: 0 } : null;
    if (Number.isFinite(d.rot)) p.rot = d.rot > 0 ? { a: by.id, sid: by.sid, until: now + d.rot, hp: p.hp, debt: 0 } : null;
    if (Number.isFinite(d.mire)) p.mire = d.mire > 0 ? { until: now + d.mire, slow: 0.8 } : null;
    if (Number.isFinite(d.ov)) p.ov = d.ov;
  };

  // ------------------------------------------------------------------ 包住原本的函式
  const slowOf = P.slowOf, heal = P.heal;
  P.slowOf = function (p) {
    const s = slowOf.call(this, p); if (!p.mire || this.time >= p.mire.until) return s;
    const m = s * (1 - p.mire.slow); return p.bo && this.boss ? Math.max(1 - this.boss.cfg.slowMax, m) : m;
  };
  // 腐敗：治療不會補血，直接記成傷害（滿血的時候補的也算）
  P.heal = function (p, n) { if (!p.rot || !p.alive) return heal.call(this, p, n); p.rot.debt += Math.max(0, Math.round(n)); return { hp: 0, ov: 0 }; };
}

module.exports = { install };
