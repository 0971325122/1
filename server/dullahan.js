'use strict';
/*
 * PIXEL ARENA V0.11 - 角色「杜拉罕」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 這裡的每一段都只看「角色資料的欄位」「技能的 kind」，不看角色 id：任何角色在 shared/characters.js 寫了這些欄位就會有同樣的效果，數字全部從資料來。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們
 * （找「V0.11」就看得到每一個接點）。
 *
 * ── 騎乘（角色資料的 mount，按 X）──────────────────────────────
 *   p.ride = { until 最多騎到什麼時候, k 騎乘的資料, hit: Map(玩家編號 → 下一次可以再撞他的時間) }
 *   tryMount()   X 剛按下：沒騎就騎上去（冷卻好了才行），騎著就提前下馬。room.js 的 trySwap() 交過來
 *   tickRide()   每個 tick：時間到、被暈眩、被抓住、被釘住就下馬；走動中撞到敵人 → ramHit()
 *   dismount()   下馬，冷卻從這一刻開始算
 *   騎乘中：移動速度 × moveMult（room.js 的 modsOf）、不能普攻（updatePlayer 的攻擊那一段）、
 *           可以直接放 mounted 的技能（放完還在馬上），放其他技能先下馬（startCharSkill）
 * ── 衝撞（mounted 的 'dash'、騎乘中的撞擊）─────────────────────────
 *   ramHit(p, q, o)  撞到一個人：傷害（被動 rider：無視護甲和盾牌）、強制擊飛（o.force：「不屈」這一類的減免不算）、破防。
 *                    回傳 true = 撞上了不動的目標（unmovable()：Boss、成長到 hunger.anchor 級以上的角色）——只受到傷害和破防，衝撞在他面前停下
 *   guardBreak(q)    q.gbUntil 以前不能舉盾（room.js 算 p.blocking 的那一行看它）
 * ── 連斬（技能 kind 'behead'）────────────────────────────────
 *   p.bh = { k, slot, uid, w 傷害用的武器代號, n 已經砍了幾下, next 下一下的時間, ang 方向, hits 一共打中幾下 }
 *   施放中：方向鎖住、不能自己走（每一下伺服器往前踏 step px）、不能做別的事；被暈眩、被抓住就中斷
 * ── 被動 ────────────────────────────────────────────────
 *   rider     夢魘騎士：ramHit() 把它當成傷害的 o.pc（room.js 的 damage()：盾牌、護甲都跳過）
 *   headless  無頭騎士：不會被暴擊（damage() 擲暴擊的地方）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['cs', 玩家, 階段, 數字, 格, uid, …]  照 room.js 的格式。這個檔案用到的階段：
 *     mount（格 5）：1 騎上去（數字 = 最多幾秒；後面是 x、y）、2 下馬（數字 = 原因：0 時間到、1 自己再按一次、2 放了別的技能、3 被暈眩／抓住／釘住、4 死亡；後面是 x、y）、
 *                    0 現在不能騎（只送給自己；數字 1 = 被震懾或混亂）
 *     behead：1 開始（後面是方向、x、y）、20 砍一下（數字 = 第幾下，從 1 起算；後面是這一下打中幾人、x、y、方向、是不是最後一下）、
 *             2 結束（數字 = 一共打中幾下；第 7 個是原因：0 砍完、2 被打斷）
 *     dash（mounted）：1 / 2 照原本的；21 撞上不動的目標停下（數字 = 那個人；後面是 x、y）
 *     mount 也送 21（騎乘中撞上不動的目標，自己被彈開）
 *   ['la', 被撞飛的人, 暈眩幾秒, 方向, 誰撞的]          強制擊飛（畫面上整個人彈起來）
 *   ['gk', 被破防的人, 幾秒, 誰撞的]                    破防：這段時間不能舉盾
 * 快照：騎在馬上、被破防在每位玩家那一列第 9 欄的第 29、30 位（CHARS.riderBits）；
 *       給自己的 me.mt = [騎乘還剩幾秒（0 = 沒騎）, 冷卻還剩幾秒]、me.gk = 自己被破防還剩幾秒
 *
 * 測試指令（PA_TEST_HOOKS）：ride { t: 幾秒 }（0 = 下馬；不看冷卻）、gbreak { t: 幾秒 }（0 = 清掉）
 */
const CFG = require('../shared/config.js');
const { weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const PR = CFG.PLAYER_R;
const MOUNT_W = weaponConfig.mountW;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, skillW } = T;

  // ------------------------------------------------------------------ 共用的小東西
  // 不動的目標：Boss，或「無止境的飢餓」成長到 hunger.anchor 級以上的角色（溫迪戈第 2 級起）
  P.unmovable = function (q) { return !!q.bo || CHARS.anchored(q.chr, q.hl); };
  // 角色狀態（快照那一列的第 9 欄）裡這個檔案用的位元：騎在馬上（騎乘中、或正在騎著衝撞）、被破防
  P.riderBits = function (p) {
    const up = !!p.ride || (!!p.dash && !!p.dash.cfg.mounted), brk = this.time < p.gbUntil;
    return up || brk ? CHARS.riderBits(up, brk) : 0;
  };
  // 重生、死亡、換角色時清掉
  P.clearRider = function (p) { p.ride = null; p.bh = null; p.gbUntil = 0; };

  // 破防：t 秒內不能舉盾（已經舉著的馬上放下來）
  P.guardBreak = function (q, a, t, now) {
    if (!(t > 0) || !q.alive) return;
    q.gbUntil = Math.max(q.gbUntil, now + t);
    q.blocking = false;
    this.events.push(['gk', q.id, r2(t), a ? a.id : 0]);
  };

  /*
   * 騎著坐騎撞到一個人。o = { damage, kb, stun, dir 把人往哪裡撞, w 傷害的武器代號, force 強制擊飛, guardBreak 破防幾秒, fin 重擊（頓幀比較長）, launch 送不送「撞飛」的事件 }
   * 回傳 true = 撞上了不動的目標（呼叫的人要讓衝撞停下來）
   */
  P.ramHit = function (p, q, o, now) {
    const heavy = this.unmovable(q), R = p.chr.rider;
    const free = !q.grabbedBy && !q.pin && !q.nl && !q.vow && !this.steadfast(q) && !this.aloft(q);      // 這些狀態本來就撞不動（damage() 會把擊退、暈眩拿掉），只是不送「撞飛」的事件
    const res = this.damage(q, p, o.damage, {
      kind: 'skill', w: o.w, dir: o.dir, kb: heavy ? 0 : o.kb, stun: heavy && !this.openStun(q) ? 0 : o.stun, x: q.x, y: q.y, nocrit: true, fin: !!o.fin,
      pc: R || undefined,                    // 被動「夢魘騎士」：無視護甲和盾牌
      force: !heavy && !!o.force             // 強制擊飛：「不屈」這一類的減免不算
    });
    if (res === 3) return false;              // 無敵：當作沒撞到
    if (q.alive && o.guardBreak > 0) this.guardBreak(q, p, o.guardBreak, now);
    if (q.alive && !heavy && o.launch && free && (o.kb > 0 || o.stun > 0)) this.events.push(['la', q.id, r2(o.stun || 0), r2(o.dir), p.id]);
    return heavy && q.alive;
  };

  // mounted 的衝刺（room.js 的 updateDash 交過來）撞到 q：往衝撞路徑的兩旁撞開。回傳 true = 撞上不動的目標，衝撞要停下來
  P.dashRam = function (p, q, d, now) {
    const k = d.cfg, ux = Math.cos(d.ang), uy = Math.sin(d.ang);
    const cross = ux * (q.y - p.y) - uy * (q.x - p.x), side = cross > 0.5 ? 1 : (cross < -0.5 ? -1 : ((q.id + p.id) & 1 ? 1 : -1));
    return this.ramHit(p, q, {
      damage: k.damage, kb: k.knockback, stun: k.stun, dir: d.ang + side * 0.6, w: T.charW(d.slot),
      force: !!k.force, guardBreak: k.guardBreak, fin: true, launch: true
    }, now);
  };
  // 衝撞被不動的目標擋下：停在他面前（不重疊），多一點硬直
  P.dashBlocked = function (p, q, d, now) {
    const dx = p.x - q.x, dy = p.y - q.y, dist = Math.hypot(dx, dy), keep = PR * 2 + 3;
    if (dist < keep) {
      const ang = dist > 0.5 ? Math.atan2(dy, dx) : d.ang + Math.PI;
      const o = this.firm(() => this.map.moveCircle(p.x, p.y, Math.cos(ang) * (keep - dist), Math.sin(ang) * (keep - dist), PR));      // firm：V0.60
      p.x = o.x; p.y = o.y;
    }
    this.events.push(['cs', p.id, 21, q.id, d.slot, uidOf(d.cfg, d.slot), r1(p.x), r1(p.y)]);
    p.lockUntil = Math.max(p.lockUntil, now + Math.max(d.cfg.recover, 0.3));
  };

  // ------------------------------------------------------------------ 騎乘（X）
  P.mountUp = function (p, now, t) {
    const k = p.chr.mount;
    p.ride = { until: now + (t > 0 ? t : k.duration), k, hit: new Map() };
    p.ccd[k.cdUid] = now + k.duration + k.cooldown;      // 先記一個最晚的時間；下馬的時候改成「下馬 + 冷卻」
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.firePressT = -1; p.chainStep = -1;
    if (p.focus) this.endFocus(p, 0);
    if (p.invulnUntil > now) p.invulnUntil = now;
    this.events.push(['cs', p.id, 1, r2(p.ride.until - now), k.slot, k.uid, r1(p.x), r1(p.y)]);
  };
  // reason：0 時間到、1 自己再按一次、2 放了別的技能、3 被暈眩／抓住／釘住、4 死亡
  P.dismount = function (p, now, reason) {
    const r = p.ride;
    if (!r) return;
    p.ride = null;
    p.ccd[r.k.cdUid] = now + r.k.cooldown;
    p.firePressT = -1;
    this.events.push(['cs', p.id, 2, reason || 0, r.k.slot, r.k.uid, r1(p.x), r1(p.y)]);
  };
  // X 剛按下（room.js 的 trySwap 交過來；p.xPressT >= 0）
  P.tryMount = function (p, now, stunned) {
    const k = p.chr.mount;
    if (now - p.xPressT > CFG.SKILL_BUFFER) { p.xPressT = -1; return; }
    if (p.ride) { p.xPressT = -1; if (!p.dash) this.dismount(p, now, 1); return; }      // 再按一次：提前下馬
    if ((p.fear || p.mute || p.nl) && !p.bo && !p.vow) { p.xPressT = -1; this.events.push(['cs', p.id, 0, 1, k.slot, k.uid]); return; }      // 被震懾、混亂、被釘住：騎不上去
    if (stunned || p.swing || p.bn || p.od || p.bh || now < p.lockUntil || now < p.ccd[k.cdUid]) return;      // 冷卻由伺服器計時；揮擊中先留著，揮完就騎
    p.xPressT = -1;
    if (this.boundMove(p, 'mount')) return;              // V0.27：被絲線束縛
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.mountUp(p, now, 0);
  };
  // 每個 tick（room.js 的 updatePlayer，不管正在做什麼都照算）
  P.tickRide = function (p, now) {
    const r = p.ride, k = r.k;
    if (p.chr.mount !== k) { this.dismount(p, now, 3); return; }
    if (now >= r.until - EPS) { if (!p.dash) this.dismount(p, now, 0); return; }      // 衝撞到一半時間到了：衝完再下馬
    if (now < p.stunUntil || p.grabbedBy || p.nl || p.pin) { this.dismount(p, now, 3); return; }      // 被暈眩、被抓住、被釘住：摔下馬
    if (p.dash || p.air || p.fs || !p.moving) return;                                 // 衝撞中由 updateDash 判定；站著不動不算撞
    const map = this.map;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      if (now < q.invulnUntil || now < q.wuUntil || this.shellOf(q)) continue;
      const until = r.hit.get(q.id);
      if (until !== undefined && now < until - EPS) continue;                          // 同一個人 ramEvery 秒內只算一次
      const qn = this.closest(q, p.x, p.y), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
      if (d > k.ramRadius + this.bodyR(q) - PR || !this.losTo(p.x, p.y, q)) continue;
      r.hit.set(q.id, now + k.ramEvery);
      const dir = d > 0.5 ? Math.atan2(dy, dx) : p.aim;
      const blocked = this.ramHit(p, q, { damage: k.ramDamage, kb: k.ramKnockback, stun: 0, dir, w: MOUNT_W, force: true, guardBreak: k.guardBreak, fin: false, launch: false }, now);
      if (!p.alive || p.ride !== r) return;
      if (blocked) {                                                                  // 撞上不動的目標：自己被彈開、頓一下
        p.kvx = -Math.cos(dir) * 170; p.kvy = -Math.sin(dir) * 170;
        p.flinchUntil = Math.max(p.flinchUntil, now + k.recoil);
        this.events.push(['cs', p.id, 21, q.id, k.slot, k.uid, r1(p.x), r1(p.y)]);
        return;
      }
    }
  };

  // ------------------------------------------------------------------ 連斬（kind 'behead'）
  P.startBehead = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot);
    p.ccd[k.cdUid !== undefined ? k.cdUid : u] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.chainStep = -1; p.moving = false; p.sprinting = false;
    p.bh = { k, slot, uid: u, w: skillW(k, slot), n: 0, next: now + k.first, ang: p.aim, hits: 0 };
    ev(1, 0).push(r2(p.aim), r1(p.x), r1(p.y));
    return true;
  };
  // reason：0 砍完、1 死亡、2 被打斷、3 技能不見了
  P.endBehead = function (p, now, reason) {
    const b = p.bh;
    if (!b) return;
    p.bh = null;
    if (!reason) p.lockUntil = Math.max(p.lockUntil, now + b.k.recover);
    this.events.push(['cs', p.id, 2, b.hits, b.slot, b.uid, reason || 0]);
  };
  // 每個 tick（room.js 的 updatePlayer：p.bh 的時候其他事都不做）
  P.updateBehead = function (p, now, stunned) {
    const b = p.bh, k = b.k;
    if (stunned) { this.endBehead(p, now, 2); return; }
    if (this.cOf(p)[b.slot] !== k) { this.endBehead(p, now, 3); return; }
    p.aim = b.ang;
    while (p.bh === b && now >= b.next - EPS) {
      const last = b.n === k.hits - 1;
      if (k.step > 0) {                                  // 每一下往前踏一小步（撞牆就不動）
        const o = this.map.moveCircle(p.x, p.y, Math.cos(b.ang) * k.step, Math.sin(b.ang) * k.step, PR);
        p.x = o.x; p.y = o.y;
      }
      const dmg = last ? k.finishDamage : k.damage;
      let n = 0;
      this.meleeArc(p, b.ang, k.range, k.arc, new Set(), this.rewindTicks(p), (q, dir) => {
        const r = this.damage(q, p, dmg, { kind: 'skill', w: b.w, dir, kb: last ? k.finishKnockback : k.knockback, stun: 0, x: q.x, y: q.y, nocrit: true, fin: last });
        if (r !== 3) n++;
      }, dmg);
      if (!p.alive || p.bh !== b) return;
      b.n++; b.hits += n;
      this.events.push(['cs', p.id, 20, b.n, b.slot, b.uid, n, r1(p.x), r1(p.y), r2(b.ang), last ? 1 : 0]);
      if (b.n >= k.hits) { this.endBehead(p, now, 0); return; }
      b.next += k.interval + (b.n === k.hits - 1 ? k.finishDelay : 0);
    }
  };

  // ------------------------------------------------------------------ 測試指令、除錯資訊
  P.debugRider = function (p, d) {
    const now = this.time;
    if (d.cmd === 'ride') {
      if (!p.chr.mount) return;
      if (Number.isFinite(d.t) && d.t > 0) { if (p.ride) p.ride.until = now + d.t; else this.mountUp(p, now, d.t); }
      else if (p.ride) this.dismount(p, now, 1);
    } else if (d.cmd === 'gbreak') {
      if (Number.isFinite(d.t) && d.t > 0) this.guardBreak(p, this.byId.get(d.by) || null, d.t, now); else p.gbUntil = 0;
    }
  };
  P.debugRiderState = function (p) {
    const now = this.time;
    return { ride: p.ride ? p.ride.until - now : 0, gbreak: Math.max(0, p.gbUntil - now), bh: p.bh ? { n: p.bh.n, hits: p.bh.hits } : null, moving: p.moving };
  };
}

module.exports = { install };
