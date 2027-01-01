'use strict';
/*
 * PIXEL ARENA V0.16 - 角色「魔彈射手」的伺服器邏輯（從 room.js 拆出來；最後由 room.js 呼叫 install() 加到 Room.prototype 上）
 *
 * 和其他角色一樣不看角色 id，只看角色、武器、技能資料裡有沒有那個欄位、是哪一種 kind，數字都在 shared/characters.js 和 shared/weapons.js：
 *   武器 circle  「瞄準 → 畫法陣 → 射擊」：左鍵進入瞄準（本體站定不動、視角離開身體），在目標處按住左鍵畫法陣、拖曳決定方向、放開之後前搖 windup 秒射出
 *   被動 pierce 的 burn*  魔彈的藍黑色火焰：真的打到人就點著他（重複命中只重新計時，不疊加）
 *   被動 pact    契約漏洞：抽一名敵方玩家當「愛人」，shots 發以內親手殺死他就解鎖主動技能；再下一發會掉頭射死自己
 *   技能 kind 'seeker' 貫穿魔彈、'downpour' 傾洩魔彈、'seventh' 第七發魔彈
 *
 * 瞄準不用新的輸入：視角在哪裡是瀏覽器的事，它照樣每一步送「準心相對於身體的角度和距離」，本體又不會動，所以伺服器還原得出準心在世界的哪裡（hexPoint）。
 *   剛按下、放開左鍵的那一筆輸入直接在 applyInput 裡處理（hexInput），法陣的位置和方向才會剛好是玩家畫面上的那一點，不受封包擠在一起影響。
 *   滾輪轉方向（V0.27.1）：瀏覽器把「法陣現在指向哪個角度」放在輸入的第 5 個數字，跟按鍵同一筆，放開的那一刻就不會差一點；沒滾過就不送，照原本的拖曳規則。
 *   滾輪和拖曳誰算數是瀏覽器決定的（最後動的那個，規則在 devilshot.js 的 aim），伺服器只檢查它是不是一個角度；前搖開始之後不看。
 *
 * 玩家欄位：mz 瞄準中 { ph: 1 瞄準 / 2 按住畫法陣 / 3 前搖, arm 左鍵放開過了（可以開始畫）, x, y, ang, set 拖曳決定過方向, at 射出的時間, near 已經給過腳步聲的人 }、
 *           mc 凝聚技能的法陣中 { k, slot, u, t0, at, ang, tid, tsid, lx, ly }、md 第七發掉頭、等著被射死 { until }、
 *           pt 契約 { st: 0 沒有對象可抽 / 1 詛咒中 / 2 解除 / 3 不觸發（沒有敵方玩家的模式）, n 射了幾發, id, sid 愛人 }、
 *           hxf 身上的火 { until, next, left, by, bysid, k }
 * 場上的東西：this.bolts 飛行中的魔彈 { id, kind: 1 魔彈 / 2 貫穿魔彈 / 3 掉頭射自己 / 4 第七發魔彈, … }、this.pours 傾洩魔彈、this.trails 第七發魔彈留下的火
 *
 * 事件（瀏覽器：public/js/game.js 與 devilshot.js）：
 *   ['hxa', 玩家, 階段]                                      瞄準：1 進入、0 自己離開、2 被打斷、3 開始畫法陣、4 放開（前搖開始）、5 取消這個法陣
 *   ['hxn', 玩家]                                            瞄準時有敵人靠近本體（只通知本人：一聲腳步聲，不說是誰、在哪邊）
 *   ['hxf', 玩家, x, y, 角度, 飛多遠, 編號]                  魔彈從法陣射出去（直線，飛多遠已經算好牆）
 *   ['hxr', 玩家, x, y, 角度, 編號]                          第七發：從法陣射出去，掉頭（位置看快照的 hb）
 *   ['hxe', 編號, x, y, 結果]                                魔彈消失：0 打到牆、1 散掉、2 射死了契約的主人
 *   ['hx7', 玩家, x0, y0, x1, y1, 火留幾秒]                  第七發魔彈（C）：從 (x0, y0) 貫穿到 (x1, y1)
 *   ['pct', 玩家, 階段, 數字, 對象]                          契約：0 技能還鎖著、1 抽到愛人（數字 0 開場／重生、1 原本的離開了；只通知本人）、2 詛咒結束（技能解鎖）、
 *                                                              3 又射了一發（數字 = 第幾發；只通知本人）、4 第七發，契約反噬
 *   技能照其他角色走 ['cs', 玩家, 階段, 數字, 哪一格, uid, …]：
 *     'seeker'   階段 5 開始凝聚（後面多 目標）、1 射出（後面多 目標）、4 中斷、6 準心附近沒有目標（不發動、不進冷卻）
 *     'seventh'  階段 5 開始前搖（後面多 角度）、1 射出、4 中斷
 *     'downpour' 階段 1 法陣浮現（後面多 x, y, 半徑, 延遲, 掃射幾秒, 編號）
 *   打中的 'hit' 事件：魔彈 = 武器代號、技能 = 那一格的代號（27、33、34）、火 = hexfireW、第七發射死自己 = recoilW
 * 快照：hc（場上的法陣，全部的人都看得到）[[玩家, 種類（2 畫的時候、3 前搖、4 第七發魔彈的前搖、5 貫穿魔彈凝聚中）, x, y, 角度, 還剩幾秒, 目標（種類 5）], …]、
 *       hb（位置不能照直線推算的魔彈）[[編號, kind, x, y, 角度, 主人, 目標], …]、
 *       hp（傾洩魔彈）[[編號, x, y, 半徑, 浮現幾秒了, 延遲, 掃射幾秒, 主人], …]、sx 的 HEXFIRE（身上燒著魔彈的火）
 *   me.pt 自己的契約 [狀態, 射了幾發, 愛人的編號]、me.hr 下一發魔彈還要幾秒、me.lf 自己是別人的愛人 [射了幾發, 一共幾發]、me.hf 自己身上的火還剩幾秒
 * 測試指令（PA_TEST_HOOKS）：pact { n: 射了幾發, lover: 編號, free: 1 解鎖, redraw: 1 重抽 }、hexfire { t: 幾秒（0 = 熄滅）, by }、hexload（下一發馬上好）
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');

const DT = CFG.DT, IN = CFG.IN, PR = CFG.PLAYER_R;
const HEX_KINDS = { seeker: 1, downpour: 1, seventh: 1 };
const FIRE_W = weaponConfig.hexfireW, RECOIL_W = weaponConfig.recoilW;
const AIM_MAX = 2000;            // 準心最遠離自己多遠（和 room.js 的 AIM_D_MAX 一樣）
const BOLT = { SHOT: 1, SEEK: 2, RECOIL: 3, SEVENTH: 4 };
const PT = { NONE: 0, CURSED: 1, FREE: 2, EXEMPT: 3 };
const D2R = Math.PI / 180;

function install(Room, T) {
  const { EPS, r1, r2, uidOf, cdKey, skillW, normAngle, angDiff } = T;
  const P = Room.prototype;
  function ownerOf(room, id, sid) { const o = room.byId.get(id); return o && o.sid === sid ? o : null; }
  function clampTo(map, x, y, at) { if (map.tokyo && at) { const b = map.tokyo.floors[map.floorOf(at.x, at.y)]; if (b) return { x: Math.max(b.x + 1, Math.min(b.x + b.w - 1, x)), y: Math.max(b.y + 1, Math.min(b.y + b.h - 1, y)) }; } return { x: Math.max(1, Math.min(map.PW - 1, x)), y: Math.max(1, Math.min(map.PH - 1, y)) }; }
  // 線段 (x0, y0) → 方向 (ux, uy) 長 len，和圓心 (cx, cy) 半徑 r 的圓：回傳打到的位置（0 ~ 1），沒打到 = -1
  function segT(x0, y0, ux, uy, len, cx, cy, r) {
    const fx = x0 - cx, fy = y0 - cy, c = fx * fx + fy * fy - r * r;
    if (c <= 0) return 0;
    const b = fx * ux + fy * uy;
    if (b >= 0) return -1;
    const disc = b * b - c;
    if (disc < 0) return -1;
    const t = (-b - Math.sqrt(disc)) / (len || 1e-6);
    return t > 1 ? -1 : t;
  }

  // ------------------------------------------------------------------ 瞄準與法陣
  // 準心在世界的哪裡（ang、d：輸入送來的角度與距離；不給 = 目前的）
  P.hexPoint = function (p, ang, d) {
    if (ang === undefined) { ang = p.aim; d = p.aimD; }
    d = Math.max(0, Math.min(AIM_MAX, d || 0));
    return clampTo(this.map, p.x + Math.cos(ang) * d, p.y + Math.sin(ang) * d, p);
  };
  // 瞄準中視線在準心那裡：看得到什麼事件、哪些人被煙擋住，都照那個位置算
  P.hexEye = function (p) { const o = this.hexPoint(p); return { id: p.id, x: o.x, y: o.y, chr: p.chr, zb: p.zb }; };

  P.hexAct = function (p) { return p.md ? ACT.HEXDOOM : (p.mc ? ACT.HEXSKILL : (p.mz.ph === 3 ? ACT.HEXCAST : ACT.HEXAIM)); };

  // 左鍵：進入瞄準（room.js 的 updatePlayer 攻擊那一段，手上的武器有 circle）
  P.hexEnter = function (p, now) {
    if (p.mz || p.mc || p.md || p.firePressT < 0 || now - p.firePressT > 0.15) return;
    p.firePressT = -1;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.blocking = false; p.moving = false; p.sprinting = false; p.altPressT = -1;
    p.mz = { ph: 1, t0: now, arm: (p.bits & IN.FIRE) === 0, x: 0, y: 0, ang: p.aim, set: false, at: 0, near: null };
    this.events.push(['hxa', p.id, 1]);
  };
  // 離開瞄準。why：0 自己按右鍵、2 被打斷（被暈眩、抓住、魅惑…）；畫到一半、前搖到一半的法陣一起散掉（這一發不算射出去）
  P.hexExit = function (p, now, why) {
    const z = p.mz;
    if (!z) return;
    p.mz = null; p.firePressT = -1;
    if (z.ph === 3) { const w = WEAPONS[p.w]; if (w && w.circle) p.nextFire[p.w] = Math.max(p.nextFire[p.w], now + w.circle.cancel); }
    this.events.push(['hxa', p.id, why]);
  };
  // 被暈眩、抓住、釘住…：瞄準、凝聚到一半的技能都中斷（room.js 的 interrupt() 也會呼叫）
  P.hexBreak = function (p, now) {
    if (p.mz) this.hexExit(p, now, 2);
    if (p.mc) this.hexSkillEnd(p, now);
  };
  // 不看狀況直接清掉（死亡、離開、換角色、重生）；pact = 契約也清掉
  P.hexClear = function (p, pact) {
    p.mz = null; p.mc = null;
    if (p.md) { p.md = null; this.bolts = this.bolts.filter(b => !(b.kind === BOLT.RECOIL && b.o === p.id && b.osid === p.sid)); }
    p.hxf = null;
    if (pact) p.pt = null;
  };

  // 瞄準中的每一筆輸入（room.js 的 applyInput / skipInput）：按下 = 法陣的位置、拖曳或滾輪 = 方向、放開 = 前搖開始、右鍵 = 取消
  P.hexInput = function (p, prev, bits, inp) {
    const z = p.mz, now = this.time, C = WEAPONS[p.w].circle, way = inp[4];      // way：滾輪轉到的方向（沒滾過 = undefined）
    if (!C || z.ph === 3) return;
    const fire = (bits & IN.FIRE) !== 0, alt = (bits & IN.ALT) !== 0 && (prev & IN.ALT) === 0;
    if (z.ph === 1) {
      if (alt) { this.hexExit(p, now, 0); return; }
      if (!z.arm) { if (!fire) z.arm = true; return; }      // 進入瞄準的那一下還沒放開
      if (!fire || p.mc || now < p.nextFire[p.w] - EPS) return;      // 下一發還沒好：按著等，好了就從那一刻的準心開始畫
      const o = this.hexPoint(p, inp[2], inp[3]), s = this.map.circleBlocked(o.x, o.y, C.hitRadius) ? this.freeSpot(o.x, o.y) : o;      // 不能畫在牆裡面：挪到最近的空地
      z.ph = 2; z.x = s.x; z.y = s.y; z.px = o.x; z.py = o.y; z.set = false;
      z.ang = Math.hypot(s.x - p.x, s.y - p.y) > 1 ? Math.atan2(s.y - p.y, s.x - p.x) : p.aim;      // 沒拖曳就照「本體 → 法陣」的方向
      if (way !== undefined) z.ang = way;                    // 按下之前就用滾輪轉好了
      this.events.push(['hxa', p.id, 3]);
      return;
    }
    if (alt) { z.ph = 1; z.arm = !fire; this.events.push(['hxa', p.id, 5]); return; }
    const o = this.hexPoint(p, inp[2], inp[3]), dx = o.x - z.px, dy = o.y - z.py;      // 方向從按下的那一點算（法陣可能被挪開過）
    if (way !== undefined) { z.ang = way; z.set = true; }
    else if (dx * dx + dy * dy >= C.drag * C.drag) { z.ang = Math.atan2(dy, dx); z.set = true; }
    if (!fire) { z.ph = 3; z.at = now + C.windup; this.events.push(['hxa', p.id, 4]); }
  };

  // 每個 tick（room.js 的 updatePlayer 前段）：契約、瞄準、凝聚中的技能、身上的火
  P.tickHex = function (p, now, stunned) {
    if (p.hxf) { this.tickHexfire(p, now); if (!p.alive) return; }
    if (p.chr.pact) this.tickPact(p, now);
    if (p.md) {
      if (now >= p.md.until) this.recoilHit(p, p.aim);      // 保險：不管怎樣都逃不掉
      return;
    }
    if (!p.mz && !p.mc) return;
    if (stunned || p.grabbedBy || p.pin || p.air || p.seq || p.idleTicks > 10) { this.hexBreak(p, now); return; }
    if (p.mc && now >= p.mc.at - EPS) this.hexRelease(p, now);
    const z = p.mz;
    if (!z) return;
    const C = WEAPONS[p.w].circle;
    if (!C) { this.hexExit(p, now, 2); return; }
    this.hexSteps(p, z, C);
    if (z.ph === 3 && now >= z.at - EPS) this.hexFire(p, z, now);
  };
  // 有敵人靠到本體旁邊：一聲腳步聲（離開夠遠才會再響一次）
  P.hexSteps = function (p, z, C) {
    let heard = false;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q)) continue;
      const d = q.alive && !q.gone ? Math.hypot(q.x - p.x, q.y - p.y) : 1e9;
      if (z.near && z.near.has(q.id)) { if (d > C.far) z.near.delete(q.id); }
      else if (d <= C.near) { (z.near || (z.near = new Set())).add(q.id); heard = true; }
    }
    if (heard) this.events.push(['hxn', p.id]);
  };

  P.newBolt = function (o) {
    o.id = this.nextBolt++; if (this.nextBolt > 60000) this.nextBolt = 1;
    o.hit = new Set();
    this.bolts.push(o);
    return o;
  };
  // 前搖結束：魔彈從法陣射出去；契約還在的話多算一發，超過安全的發數就掉頭
  P.hexFire = function (p, z, now) {
    const w = WEAPONS[p.w], C = w.circle, pt = p.pt, K = p.chr.pact;
    p.nextFire[p.w] = now + this.attackCd(p, w);
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    z.ph = 1; z.arm = (p.bits & IN.FIRE) === 0;
    const ux = Math.cos(z.ang), uy = Math.sin(z.ang);
    if (K && pt && pt.st === PT.CURSED) {
      pt.n++;
      if (pt.n > K.shots) {
        this.events.push(['pct', p.id, 4, pt.n, 0]);
        p.mz = null; p.mc = null;
        p.md = { until: now + 6 };
        const b = this.newBolt({ kind: BOLT.RECOIL, o: p.id, osid: p.sid, x: z.x, y: z.y, ang: z.ang, sp: w.bulletSpeed * 0.35, turnAt: now + K.turn, until: now + 8 });
        this.events.push(['hxr', p.id, r1(z.x), r1(z.y), Math.round(z.ang * 1000) / 1000, b.id]);
        return;
      }
      this.events.push(['pct', p.id, 3, pt.n, 0]);
    }
    const reach = w.range * this.lureReach(p), wall = this.map.raycast(z.x, z.y, z.x + ux * reach, z.y + uy * reach);
    const len = wall ? Math.hypot(wall.x - z.x, wall.y - z.y) : reach;
    const b = this.newBolt({ kind: BOLT.SHOT, o: p.id, osid: p.sid, x: z.x, y: z.y, ang: z.ang, sp: w.bulletSpeed, left: len, wall: !!wall, r: C.hitRadius, w: p.w, dmg: w.damage, kb: w.knockback, dk: 'bullet' });
    this.events.push(['hxf', p.id, r1(z.x), r1(z.y), Math.round(z.ang * 1000) / 1000, Math.round(len), b.id]);
  };

  // ------------------------------------------------------------------ 飛行中的魔彈
  // 這一步走 len：沿路每個敵人各打一次（貫穿）。回傳打到了鎖定的目標沒有
  P.boltSweep = function (b, own, len, now) {
    const ux = Math.cos(b.ang), uy = Math.sin(b.ang);
    let got = false;
    for (const q of Array.from(this.players.values())) {
      if (!q.alive || q.id === b.o || this.allyOwner(b.o, b.osid, q)) continue;
      if (q.sh && q.sh.up && !b.hit.has('s' + q.id) && segT(b.x, b.y, ux, uy, len, q.sh.x, q.sh.y, CFG.HIT_R + b.r) >= 0) { b.hit.add('s' + q.id); this.hitShade(q, own, b.dmg); }      // 別人的陰影（巫妖）
      if (q.air || b.hit.has(q.id)) continue;
      const t = this.sweep(q, this.hitROf(q) + b.r, (cx, cy, r) => segT(b.x, b.y, ux, uy, len, cx, cy, r));
      if (t < 0) continue;
      b.hit.add(q.id);
      if (b.tid === q.id && b.tsid === q.sid) got = true;
      if (own) this.damage(q, own, b.dmg, { kind: b.dk, w: b.w, dir: b.ang, kb: b.kb, stun: 0, x: b.x + ux * len * t, y: b.y + uy * len * t, nocrit: true, act: b.dk === 'skill' });
    }
    return got;
  };
  P.updateBolts = function (now) {
    const bs = this.bolts;
    if (!bs.length) return;
    this.bolts = [];                                       // 結算的時候可能又射出新的（或死亡清掉自己的）：先換一份空的
    const keep = [];
    for (const b of bs) {
      const own = ownerOf(this, b.o, b.osid);
      if (b.kind === BOLT.RECOIL) {
        if (!own || !own.alive || !own.md) continue;
        const dx = own.x - b.x, dy = own.y - b.y, d = Math.hypot(dx, dy);
        if (now >= b.turnAt) {
          const want = Math.atan2(dy, dx), df = angDiff(want, b.ang), mx = 900 * D2R * DT;      // 掉頭：轉一個很小的彎，之後直直飛回來
          b.ang = normAngle(b.ang + Math.max(-mx, Math.min(mx, df)));
          b.sp = Math.min(own.chr.pact ? own.chr.pact.turnSpeed : 560, b.sp + 900 * DT);
          if (Math.abs(df) > 0.6) b.sp = Math.min(b.sp, 260);
        }
        const len = b.sp * DT;
        if (now >= b.turnAt && d <= len + CFG.HIT_R) { this.events.push(['hxe', b.id, r1(own.x), r1(own.y), 2]); this.recoilHit(own, b.ang); continue; }
        b.x += Math.cos(b.ang) * len; b.y += Math.sin(b.ang) * len;
        keep.push(b);
        continue;
      }
      let len = b.sp * DT, done = false;
      if (b.kind === BOLT.SEEK) {
        const q = b.tid ? ownerOf(this, b.tid, b.tsid) : null;
        if (!b.free && (!q || !q.alive || this.allyOwner(b.o, b.osid, q))) b.free = now + b.k.through;      // 目標不在了：往前飛一小段就散掉
        if (!b.free) {
          const want = Math.atan2(q.y - b.y, q.x - b.x), mx = b.k.turn * D2R * DT;
          b.ang = normAngle(b.ang + Math.max(-mx, Math.min(mx, angDiff(want, b.ang))));
        }
        if (this.lamp) this.lampFly(b, b.x, b.y, b.x + Math.cos(b.ang) * len, b.y + Math.sin(b.ang) * len, b.dmg);      // V0.54
        if (this.boltSweep(b, own, len, now) && !b.free) b.free = now + b.k.through;      // 打中鎖定的目標：貫穿過去
        if (now >= b.until - EPS || (b.free && now >= b.free - EPS)) done = true;
      } else {
        if (len >= b.left) { len = b.left; done = true; }
        if (this.tk && this.map.floorOf(b.x, b.y) !== this.map.floorOf(b.x + Math.cos(b.ang) * len, b.y + Math.sin(b.ang) * len)) done = true;      // V0.60：不會飛到別的樓層
        if (b.kind === BOLT.SHOT && this.wards.length) {      // V0.27：普通的魔彈會被敵方的結界擋下（貫穿魔彈、第七發魔彈無視所有障礙物，照樣穿過去）
          const wb = this.wardBlock(b.o, b.osid, b.x, b.y, b.x + Math.cos(b.ang) * len, b.y + Math.sin(b.ang) * len);
          if (wb) { len = Math.max(0.01, len * wb.t); done = true; b.wall = true; this.hitWard(wb.w, b.dmg, wb.x, wb.y); }
        }
        if (b.kind === BOLT.SHOT && this.voids.length) { const k = this.voidAt(b.x, b.y, Math.cos(b.ang), Math.sin(b.ang), len); if (k >= 0) { len = Math.max(0.01, len * k); done = true; b.wall = true; this.events.push(['Zv', 2, b.id, r1(b.x + Math.cos(b.ang) * len), r1(b.y + Math.sin(b.ang) * len)]); } }      // V0.65：空洞
        this.boltSweep(b, own, len, now);
        if (this.lamp) this.lampFly(b, b.x, b.y, b.x + Math.cos(b.ang) * len, b.y + Math.sin(b.ang) * len, b.dmg);      // V0.54：飛過水晶燈
        b.left -= len;
      }
      b.x += Math.cos(b.ang) * len; b.y += Math.sin(b.ang) * len;
      if (done) { if (b.kind !== BOLT.SEVENTH) this.events.push(['hxe', b.id, r1(b.x), r1(b.y), b.wall ? 0 : 1]); }
      else keep.push(b);
    }
    this.bolts = keep.concat(this.bolts);
  };

  // ------------------------------------------------------------------ 魔彈的藍黑色火焰
  // 點著 v：同一時間只有一份，重複命中只重新計時（換人打就算後來的那個人的）
  P.applyHexfire = function (v, a, now) {
    const k = a.chr.pierce, f = v.hxf;
    v.hxf = { until: now + k.burnTime, next: f ? f.next : now + k.burnTick, dps: k.burnDamage / k.burnTime, tick: k.burnTick, acc: f ? f.acc : 0, by: a.id, bysid: a.sid };
  };
  P.tickHexfire = function (p, now) {
    const f = p.hxf, a = ownerOf(this, f.by, f.bysid);
    if (!a) { p.hxf = null; return; }                      // 點火的人離開房間了
    if (now >= f.next - EPS) {
      f.next += f.tick; f.acc += f.dps * f.tick;
      const dmg = Math.floor(f.acc + EPS);
      f.acc -= dmg;
      if (dmg > 0) {
        this.damage(p, a, dmg, {
          kind: 'skill', w: FIRE_W, dir: Math.atan2(p.y - a.y, p.x - a.x), kb: 0, stun: 0, x: p.x, y: p.y,
          nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true, noburn: true
        });
        if (!p.alive) return;
      }
    }
    if (p.hxf && now >= p.hxf.until - EPS) p.hxf = null;
  };

  // ------------------------------------------------------------------ 被動 pact（契約漏洞）
  // 可以當「愛人」的人：敵方玩家（真人或電腦對手），還在場上或等一下會復活的；喪屍、召喚物、Boss 不算
  P.pactable = function (p, q) { return q !== p && !q.zb && !q.bo && !q.gone && !this.ally(p, q) && (q.alive || q.respawnAt < Infinity); };
  P.pactDraw = function (p, why) {
    const list = [];
    for (const q of this.players.values()) if (this.pactable(p, q)) list.push(q);
    if (!list.length) { p.pt = { st: PT.NONE, n: 0, id: 0, sid: null }; return; }
    const q = list[Math.floor(Math.random() * list.length)];
    p.pt = { st: PT.CURSED, n: 0, id: q.id, sid: q.sid };
    this.events.push(['pct', p.id, 1, why, q.id]);
  };
  P.tickPact = function (p, now) {
    const t = p.pt;
    if (!t) {
      if (this.coop || this.story || this.casino || !p.chr.pact.unlock) p.pt = { st: PT.EXEMPT, n: 0, id: 0, sid: null };      // 沒有敵方玩家的模式：不觸發詛咒，技能直接解鎖
      else this.pactDraw(p, 0);
      return;
    }
    if (t.st === PT.NONE) { this.pactDraw(p, 0); return; }                   // 房間裡還沒有敵人：有人進來就抽
    if (t.st !== PT.CURSED || p.md) return;
    const q = ownerOf(this, t.id, t.sid);
    if (!q || !this.pactable(p, q)) this.pactDraw(p, 1);                      // 愛人離開了、被永久淘汰、變成同一隊：重新抽，發數歸零
  };
  P.pactOpen = function (p) { return !p.chr.pact || !p.chr.pact.unlock || (!!p.pt && p.pt.st >= PT.FREE); };
  // a 親手殺了 v（room.js 的 kill()）
  P.pactKill = function (a, v) {
    const t = a.pt;
    if (!t || t.st !== PT.CURSED || t.id !== v.id || t.sid !== v.sid || t.n > a.chr.pact.shots || a.md) return;
    t.st = PT.FREE; t.id = 0; t.sid = null;
    this.events.push(['pct', a.id, 2, t.n, 0]);
  };
  // 現在是別人的「愛人」的那些人 → [射了幾發, 一共幾發]（好幾個射手都挑中他就看最旺的那一個）；沒有 = null
  P.pactLovers = function () {
    let m = null;
    for (const p of this.players.values()) {
      const t = p.pt;
      if (!t || t.st !== PT.CURSED || !p.alive || p.gone) continue;
      const K = p.chr.pact, n = Math.min(t.n, K.shots), was = m && m.get(t.id);
      if (!was || n / K.shots > was[0] / was[1]) (m || (m = new Map())).set(t.id, [n, K.shots]);
    }
    return m;
  };
  // 第七發飛回來了：射死自己（不算任何人的擊殺；不看護甲、無敵，也沒有例外）
  P.recoilHit = function (p, dir) {
    if (!p.alive) return;
    const dmg = p.hp;
    p.md = null; p.hp = 0;
    this.events.push(['hit', p.id, p.id, dmg, Math.round(p.x), Math.round(p.y), r2(dir), RECOIL_W, 1, 0, 0, 0, 0, 1]);
    this.kill(p, null, { w: RECOIL_W, dir });
  };

  // ------------------------------------------------------------------ 主動技能
  /*
   * 貫穿魔彈的目標：離準心最近的一名敵人（pick 以內；不看牆、不看離自己多遠——準心在畫面裡，所以目標一定是畫面裡的人）。
   * 無敵、滯空、升空、在血繭裡的人指定不到；自己視野變暗（古老的窸窣）時看不到的人也指定不到
   */
  P.hexTarget = function (p, k, now) {
    const o = this.hexPoint(p);
    let best = null, bs = k.pick + PR;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || !q.alive || q.air || q.gone) continue;
      if (now < q.invulnUntil || now < q.wuUntil || this.aloft(q) || this.shellOf(q)) continue;
      { const sg = this.sightOf(p); if (sg && Math.hypot(q.x - p.x, q.y - p.y) > sg) continue; }
      const d = this.distTo(q, o.x, o.y);
      if (d <= bs) { bs = d; best = q; }
    }
    return best;
  };
  // startCharSkill 交過來（冷卻、上鎖已經檢查過）
  P.startHex = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), ck = cdKey(k, slot), cd = this.lureCd(p, k);
    let q = null;
    if (k.kind === 'seeker') { q = this.hexTarget(p, k, now); if (!q) { ev(6, 0); return true; } }
    p.ccd[ck] = now + cd;
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false;
    if (k.kind === 'downpour') {
      const o = this.hexPoint(p), id = this.nextPour++; if (this.nextPour > 60000) this.nextPour = 1;
      this.pours.push({ id, o: p.id, osid: p.sid, x: o.x, y: o.y, r: k.radius, t0: now, at: now + k.delay, n: 0, k, w: skillW(k, slot) });
      if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      ev(1, 0).push(r1(o.x), r1(o.y), Math.round(k.radius), r2(k.delay), r2(k.duration), id);
      return true;
    }
    p.moving = false; p.sprinting = false;
    p.mc = { k, slot, u, ck, t0: now, at: now + k.cast, ang: q ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim, tid: q ? q.id : 0, tsid: q ? q.sid : null };
    if (q && !p.mz) p.aim = p.mc.ang;                     // 面向目標（瞄準中不轉：視線要留在準心那裡）
    ev(5, r2(k.cast)).push(q ? q.id : r2(p.aim));
    return true;
  };
  // 凝聚到一半被打斷：冷卻改成短的
  P.hexSkillEnd = function (p, now) {
    const c = p.mc;
    if (!c) return;
    p.mc = null;
    p.ccd[c.ck] = now + c.k.cancelCooldown;
    this.events.push(['cs', p.id, 4, 0, c.slot, c.u]);
  };
  // 凝聚好了：射出去
  P.hexRelease = function (p, now) {
    const c = p.mc, k = c.k, w = skillW(k, c.slot);
    p.mc = null;
    if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'seeker') {
      let q = ownerOf(this, c.tid, c.tsid);
      if (!q || !q.alive || q.gone || this.ally(p, q)) q = this.hexTarget(p, k, now);      // 凝聚的時候目標沒了：改追準心附近的下一個
      const ang = q ? Math.atan2(q.y - p.y, q.x - p.x) : c.ang;
      this.newBolt({ kind: BOLT.SEEK, o: p.id, osid: p.sid, x: p.x + Math.cos(ang) * 8, y: p.y + Math.sin(ang) * 8, ang, sp: k.speed, until: now + k.life, free: q ? 0 : now + k.through, tid: q ? q.id : 0, tsid: q ? q.sid : null, r: k.hitRadius, w, dmg: k.damage, kb: k.knockback, dk: 'skill', k });
      this.events.push(['cs', p.id, 1, 0, c.slot, c.u, q ? q.id : 0]);
      return;
    }
    // 第七發魔彈：穿過自己的一條直線，兩端是地圖的邊
    const map = this.map, ux = Math.cos(c.ang), uy = Math.sin(c.ang);
    const reach = (sx, sy) => Math.min(sx > 1e-9 ? (map.PW - p.x) / sx : (sx < -1e-9 ? -p.x / sx : 1e9), sy > 1e-9 ? (map.PH - p.y) / sy : (sy < -1e-9 ? -p.y / sy : 1e9));
    const f = reach(ux, uy), g = reach(-ux, -uy);
    const x0 = p.x - ux * g, y0 = p.y - uy * g, x1 = p.x + ux * f, y1 = p.y + uy * f;
    this.newBolt({ kind: BOLT.SEVENTH, o: p.id, osid: p.sid, x: x0, y: y0, ang: c.ang, sp: k.speed, left: f + g, wall: false, r: k.hitRadius, w, dmg: k.damage, kb: k.knockback, dk: 'skill' });
    if (k.trailTime > 0) this.trails.push({ o: p.id, osid: p.sid, x: x0, y: y0, ux, uy, len: f + g, from: now + 0.1, until: now + (f + g) / k.speed + k.trailTime, r: k.trailWidth, next: new Map() });
    this.events.push(['hx7', p.id, r1(x0), r1(y0), r1(x1), r1(y1), r2(k.trailTime)]);
    this.events.push(['cs', p.id, 1, 0, c.slot, c.u, r2(c.ang)]);
  };
  // 傾洩魔彈：延遲過了之後每 tick 秒結算一次（第幾次打多少在 k.shares）
  P.updatePours = function (now) {
    if (!this.pours.length) return;
    let keep = 0;
    for (const z of this.pours) {
      const own = ownerOf(this, z.o, z.osid), k = z.k;
      while (own && z.n < k.shares.length && now >= z.at + z.n * k.tick - EPS) {
        const dmg = k.shares[z.n++];
        for (const q of Array.from(this.players.values())) {
          if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
          const qn = this.closest(q, z.x, z.y), dx = qn.x - z.x, dy = qn.y - z.y;
          if (dx * dx + dy * dy > z.r * z.r) continue;
          this.damage(q, own, dmg, { kind: 'skill', w: z.w, dir: Math.PI / 2, kb: k.knockback, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, act: true });
        }
        this.aoeShades(own, z.x, z.y, z.r, dmg, false);
      }
      if (own && z.n < k.shares.length) this.pours[keep++] = z;      // 施放的人離開房間就散掉；死了照樣掃完
    }
    this.pours.length = keep;
  };
  // 第七發魔彈留在彈道上的火：碰到就被點著（每 0.5 秒重新計時一次）
  P.updateTrails = function (now) {
    if (!this.trails.length) return;
    this.trails = this.trails.filter(t => now < t.until - EPS && ownerOf(this, t.o, t.osid));
    for (const t of this.trails) {
      if (now < t.from) continue;
      const own = this.byId.get(t.o);
      if (!own.chr.pierce || !(own.chr.pierce.burnDamage > 0)) continue;
      for (const q of this.players.values()) {
        if (q === own || !q.alive || q.air || this.ally(own, q) || now < q.invulnUntil || now < q.wuUntil || this.aloft(q) || this.shellOf(q)) continue;
        if (now < (t.next.get(q.id) || 0)) continue;
        const qn = this.nearLine(q, t.x, t.y, t.ux, t.uy, t.len), dx = qn.x - t.x, dy = qn.y - t.y, a = Math.max(0, Math.min(t.len, dx * t.ux + dy * t.uy));
        if (Math.hypot(dx - t.ux * a, dy - t.uy * a) > t.r + PR) continue;
        t.next.set(q.id, now + 0.5);
        this.applyHexfire(q, own, now);
      }
    }
  };

  // 給電腦對手用：q 站在誰的法陣的路徑上、第七發魔彈的彈道上、或傾洩魔彈的範圍裡 → { ang 往哪邊走最快離開, key 是哪一個 }；沒有 = null
  P.hexDanger = function (q, now) {
    for (const z of this.pours) {
      const own = ownerOf(this, z.o, z.osid), dx = q.x - z.x, dy = q.y - z.y, d = Math.hypot(dx, dy);
      if (own && own !== q && !this.ally(own, q) && d < z.r + 6) return { ang: d > 1 ? Math.atan2(dy, dx) : 0, key: 'p' + z.id };
    }
    for (const a of this.players.values()) {
      const shot = a.mz && a.mz.ph === 3 ? a.mz : null, line = !shot && a.mc && a.mc.k.kind === 'seventh' ? a.mc : null;
      if (a === q || (!shot && !line) || this.ally(a, q)) continue;
      const ox = shot ? shot.x : a.x, oy = shot ? shot.y : a.y, ux = Math.cos((shot || line).ang), uy = Math.sin((shot || line).ang);
      const dx = q.x - ox, dy = q.y - oy, f = dx * ux + dy * uy, s = dy * ux - dx * uy;      // f：在前面多遠；s：偏右（+）還是偏左（-）
      if (Math.abs(s) > (shot ? WEAPONS[a.w].circle.hitRadius : line.k.hitRadius) + PR + 7 || (shot && (f < -4 || !this.map.lineOfSight(ox, oy, q.x, q.y)))) continue;
      return { ang: Math.atan2(uy, ux) + (s >= 0 ? Math.PI / 2 : -Math.PI / 2), key: (shot ? 'c' : 's') + a.id + ':' + Math.round((shot || line).at * 10) };
    }
    return null;
  };

  // 新的一局、結算：場上的魔彈、法陣、火全部收掉（who：只收這個人的，測試指令 reset 用）
  P.hexSweep = function (who) {
    const f = (x) => !!who && x.o !== who.id;
    this.bolts = this.bolts.filter(f); this.pours = this.pours.filter(f); this.trails = this.trails.filter(f);
  };

  // ------------------------------------------------------------------ 快照
  P.hexLists = function (msg, now) {
    let hc = null;
    for (const p of this.players.values()) {
      const z = p.mz, c = p.mc;
      if (!p.alive || p.gone) continue;
      if (z && z.ph > 1) (hc || (hc = [])).push([p.id, z.ph, r1(z.x), r1(z.y), Math.round(z.ang * 1000) / 1000, z.ph === 3 ? Math.max(0, r2(z.at - now)) : 0]);
      if (c) (hc || (hc = [])).push(c.k.kind === 'seeker' ? [p.id, 5, r1(p.x), r1(p.y), r2(c.ang), Math.max(0, r2(c.at - now)), c.tid] : [p.id, 4, r1(p.x), r1(p.y), r2(c.ang), Math.max(0, r2(c.at - now))]);
    }
    let hb = null;
    for (const b of this.bolts) if (b.kind === BOLT.SEEK || b.kind === BOLT.RECOIL) (hb || (hb = [])).push([b.id, b.kind, r1(b.x), r1(b.y), r2(b.ang), b.o, b.kind === BOLT.RECOIL ? b.o : (b.free ? 0 : b.tid)]);
    if (hc) msg.hc = hc;
    if (hb) msg.hb = hb;
    if (this.pours.length) msg.hp = this.pours.map(z => [z.id, r1(z.x), r1(z.y), Math.round(z.r), r2(now - z.t0), r2(z.k.delay), r2(z.k.duration), z.o]);
  };
  P.hexMe = function (p, me, now, lovers) {
    if (p.chr.pact) { const t = p.pt; me.pt = t ? [t.st, t.n, t.st === PT.CURSED ? t.id : 0] : [PT.NONE, 0, 0]; }
    if (WEAPONS[p.w].circle) me.hr = Math.max(0, r2(p.nextFire[p.w] - now));
    if (p.hxf) me.hf = Math.max(0, r2(p.hxf.until - now));
    const lf = lovers && p.alive ? lovers.get(p.id) : null;
    if (lf) me.lf = lf;
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugHex = function (p, d) {
    const now = this.time;
    if (d.cmd === 'hexload') { p.nextFire[p.w] = 0; return; }
    if (d.cmd === 'hexfire') {
      const a = this.byId.get(d.by) || p;
      if (Number.isFinite(d.t) && d.t <= 0) p.hxf = null;
      else if (a.chr.pierce && a.chr.pierce.burnDamage > 0) { this.applyHexfire(p, a, now); if (Number.isFinite(d.t)) p.hxf.until = now + d.t; }
      return;
    }
    if (!p.chr.pact) return;
    if (d.redraw || !p.pt) { p.pt = null; this.tickPact(p, now); }
    const q = this.byId.get(d.lover);
    if (q) p.pt = { st: PT.CURSED, n: p.pt.n, id: q.id, sid: q.sid };
    if (Number.isInteger(d.n)) p.pt.n = d.n;
    if (d.free !== undefined) { p.pt.st = d.free ? PT.FREE : PT.CURSED; if (d.free) { p.pt.id = 0; p.pt.sid = null; } }
  };
  P.debugHexState = function (p) {
    const now = this.time;
    return {
      mz: p.mz ? { ph: p.mz.ph, x: p.mz.x, y: p.mz.y, ang: p.mz.ang, left: p.mz.at - now, arm: p.mz.arm } : null,
      mc: p.mc ? { kind: p.mc.k.kind, left: p.mc.at - now, tid: p.mc.tid, ang: p.mc.ang } : null, md: !!p.md,
      pt: p.pt ? { st: p.pt.st, n: p.pt.n, id: p.pt.id } : null, hxf: p.hxf ? { left: p.hxf.until - now, by: p.hxf.by } : null,
      reload: Math.max(0, p.nextFire[p.w] - now),
      bolts: this.bolts.map(b => ({ id: b.id, kind: b.kind, o: b.o, x: b.x, y: b.y, ang: b.ang, tid: b.tid || 0 })),
      pours: this.pours.map(z => ({ id: z.id, o: z.o, x: z.x, y: z.y, r: z.r, n: z.n, t: now - z.t0 })), trails: this.trails.length
    };
  };
}

module.exports = { install, HEX_KINDS, BOLT, PT };
