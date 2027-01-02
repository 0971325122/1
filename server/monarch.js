'use strict';
/*
 * PIXEL ARENA V0.9.4 - 測試用角色「血宴君王」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 之後要拿血宴君王當模板做 Boss，所以這裡的每一段都只看「角色資料的欄位」和「技能的 kind」，不看角色 id：
 * 任何角色在 shared/characters.js 寫了這些欄位就會有同樣的效果，數字全部從資料來。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們
 * （找「V0.9.4」就看得到每一個接點）。
 *
 * ── 被動（角色資料的欄位）─────────────────────────────────────
 *   overflow     滿斟：heal() 把超過生命上限的回復變成溢血護盾（p.ov）；護盾在 damage() 裡比生命先扣；有護盾時普攻讓人流血
 *   undying      不墜王座：damage() 裡生命掉到門檻以下就 startUndying()（p.ud、冷卻 p.udAt），期間生命最少剩 1，tickUndying() 抽血
 *   harvest      血稅：敵人受傷留下血跡（this.stains，leaveStain()），走近收割（collectStains()），層數 p.hv 讓傷害提高（dealtMult()）
 *   fury         暴君的脈搏：dealtMult() 的固定加成；命中疊攻擊速度（p.fu，在 room.js 的 attackCd() 用）
 *   investiture  血之冊封：血稅疊滿時 tryInvest() 把最近的敵方玩家釘住（q.pin；別人從快照的角色狀態那一欄看：CHARS.pinBit），演出結束 tickPin() 處決；
 *                被處決的玩家復活時變成眷屬（p.thrall：換角色、跟君王同一隊，見 room.js 的 teamOf() / equip() / spawn()），再死一次才解除
 *   flight.burst*  落地血爆：flightBurst()
 * ── 主動技能（kind）──────────────────────────────────────────
 *   feed     御膳：撲過去（p.pn，updatePounce()）→ 咬住（重用抓取：p.fs.id = 'feed'，cfg.leech = 傷害變回復、cfg.gain = 咬完得幾層血稅）
 *   cocoon   繭中謁見：lineTarget() 找路徑上第一個人 → 重用抓取（p.fs.id = 'cocoon'，cfg.shell = 兩個人都不會被別人打到、cfg.slay = 最後直接處決）
 *   torrent / lash / pikes   先蓄力（和毀滅之戟共用 p.hw），時間到 releaseWind() 進入持續施放（p.chan，tickChan()）：
 *            torrent 噴血流（方向慢慢轉、推人、持續傷害）、lash 升空抽鞭（lashVolley()）、pikes 升空射一圈長槍（pikeVolley()，貫穿的子彈）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['ov', 玩家, 這一次多了多少護盾, 現在的護盾]                                  回復溢出來變成溢血護盾
 *   ['ud', 玩家, 1 進入 / 2 結束, 進入：持續秒數、半徑；結束：一共回復多少]         不墜王座
 *   ['hv', 玩家, 1 收割血跡 / 2 擊殺 / 3 技能給的, x, y, 現在幾層, 這一次幾層]     血稅
 *   ['iv', 君王, 1 釘住 / 2 處決 / 3 沒死成（對方不會死）, 目標, x, y, 1：演出秒數；2：會不會倒戈]   血之冊封
 *   ['tl', 玩家, 1 變成眷屬 / 0 解除, 君王]                                       眷屬
 *   ['ws', 施放者, 技能 uid, [x, y, 有沒有打到人, …]]                             長鞭的一輪
 *   ['cs', …] 照 room.js 的格式；這幾種技能另外用到的階段：
 *     feed    1 撲出去（數字 = 目標，後面是出發的 x、y）、8 咬住了（數字 = 目標）、7 咬一口的回復（數字 = 回了多少生命，第 7 個 = 多了多少護盾）、
 *             2 結束（照抓取的格式）、6 沒有發動或沒撲到（數字 0 = 範圍內沒有人、不進冷卻；1 = 沒撲到；2 = 被擋下）
 *     cocoon  1 纏住了（數字 = 目標，後面是目標原本的 x、y）、2 結束、6 路上沒有人（數字 = 被誰的盾擋下，後面是血絲的終點 x、y）
 *     torrent / lash / pikes   5 開始蓄力、4 取消、1 放出去（數字 = 持續秒數）、2 結束（數字 = 打中幾次）
 * 血跡在快照的 bs 清單（有變才送）：[編號, x, y, 還剩幾秒, 主人]
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const IN = CFG.IN, DT = CFG.DT, PR = CFG.PLAYER_R;
const D2R = Math.PI / 180;
const PIKES_W = weaponConfig.pikesW, UNDYING_W = weaponConfig.undyingW, BURST_W = weaponConfig.flightBurstW, INVEST_W = weaponConfig.investitureW;
const MONARCH_KINDS = { feed: 1, cocoon: 1, torrent: 1, lash: 1, pikes: 1 };
const WIND = CHARS.windKinds;                    // 先蓄力的三種
const STAIN_PER_HIT = 2;                         // 一下傷害最多留下幾灘血跡
const INVEST_CHECK = 0.2;                        // 血稅滿了之後，每隔幾秒找一次目標

function install(Room, T) {
  const { EPS, DASH_STEP, angDiff, normAngle, r1, r2, uidOf, cdKey, skillW } = T;
  const P = Room.prototype;

  // ------------------------------------------------------------------ 共用的小工具
  // 受擊半徑（子彈）與身體半徑（近戰、抓取的距離多算這麼多）：角色資料的 stats.hitR，沒寫就是一般人的大小
  // V0.17：偽裝中的人受擊的大小照那張皮（不然子彈會從畫面上的大塊頭身上穿過去）
  P.hitROf = function (q) { return q.wr ? q.wr.skin.hitR : q.chr.stats.hitR || CFG.HIT_R; };
  P.bodyR = function (q) { return Math.max(PR, this.hitROf(q) - 1); };
  // 升空中（lash / pikes）：不會被擊退、暈眩、抓取、釘住
  P.aloft = function (q) { return !!q.chan && q.chan.kind !== 'torrent'; };
  // 在血繭裡（cocoon）：施放的人和被纏住的人都只有對方打得到
  P.shellOf = function (q) {
    if (q.fs && q.fs.cfg.shell) return q;
    if (q.grabbedBy) { const g = this.byId.get(q.grabbedBy); if (g && g.fs && g.fs.cfg.shell && g.fs.target === q.id) return g; }
    return null;
  };
  // 現在抓不抓得到、釘不釘得住這個人（各種「選一個人」的技能共用）
  P.seizable = function (p, q, now) {
    return q !== p && q.alive && !q.gone && !q.air && !q.grabbedBy && !q.pin && !this.aloft(q) && !this.shellOf(q) && !this.steadfast(q) &&
      now >= q.invulnUntil && now >= q.wuUntil && !this.ally(p, q);      // wuUntil：「熱身完畢」的無敵（V0.9.2 的 rally）
  };
  // 造成的傷害倍率：暴君的脈搏的固定加成 × 血稅的層數（固定傷害不吃）
  P.dealtMult = function (a) {
    const c = a.chr;
    let m = 1;
    if (c.fury) m *= c.fury.dealt;
    if (c.harvest && a.hv > 0) m *= 1 + c.harvest.per * a.hv;
    return m;
  };
  // 還有沒有地方可以回復：生命沒滿，或溢血護盾沒滿
  P.canHeal = function (p) { return p.hp < p.maxHp || (!!p.chr.overflow && p.ov < p.chr.overflow.max); };
  /*
   * 回復生命：超過上限的部分，有被動 overflow 的角色變成溢血護盾（到上限為止）。回傳 { hp: 生命多了多少, ov: 護盾多了多少 }
   */
  P.heal = function (p, n) {
    n = Math.max(0, Math.round(n));
    const out = { hp: 0, ov: 0 };
    if (!p.alive || n <= 0) return out;
    out.hp = Math.max(0, Math.min(p.maxHp - p.hp, n));
    p.hp += out.hp;
    const O = p.chr.overflow;
    if (O && n > out.hp) {
      out.ov = Math.max(0, Math.min(O.max - p.ov, n - out.hp));
      if (out.ov > 0) { p.ov += out.ov; this.events.push(['ov', p.id, out.ov, p.ov]); }
    }
    return out;
  };
  // 角色狀態（快照那一列的第 9 欄）裡這幾種被動用的位元
  P.monarchBits = function (p) {
    if (!p.ov && !p.ud && !p.fu && !p.hv) return 0;
    return CHARS.monarchBits(p.ov > 0, !!p.ud, p.fu ? p.fu.n : 0, p.hv);
  };
  // 這個人身上跟這個檔案有關的狀態全部清掉（重生、死亡、斷線、測試指令）。keep = true：冷卻留著
  P.clearMonarch = function (p, keep) {
    p.ov = 0; p.ud = null; p.hv = 0; p.fu = null; p.pn = null; p.chan = null; p.pin = null; p.stAcc = 0; p.ivAt = 0;
    if (!keep) p.udAt = 0;
  };

  // ------------------------------------------------------------------ 每個 tick（room.js 的 updatePlayer 裡，不管正在做什麼都照算）
  P.tickMonarch = function (p, now) {
    const c = p.chr;
    if (p.fu && now >= p.fu.until - EPS) p.fu = null;
    if (p.ud) { this.tickUndying(p, now); if (!p.alive) return; }
    if (c.harvest && this.stains.length) this.collectStains(p, now);
    if (c.investiture && p.hv >= c.harvest.max && now >= p.ivAt && !p.pn) { p.ivAt = now + INVEST_CHECK; this.tryInvest(p, now); }      // 撲出去的途中先不冊封：不然會把正要咬的人釘住，御膳就落空了
    if (p.chan) this.tickChan(p, now);
  };

  // ------------------------------------------------------------------ 被動「不墜王座」
  // damage() 扣完血之後呼叫：正在狀態中 → 生命最少剩 1；生命掉到門檻以下、冷卻好了 → 進入狀態（這一下本來會打死也救得回來）
  P.undyingGuard = function (v, now) {
    if (v.ud) { if (v.hp < 1) v.hp = 1; return; }
    const U = v.chr.undying;
    if (!U || now < v.udAt - EPS || v.hp > v.maxHp * U.at) return;
    if (v.hp < 1) v.hp = 1;
    this.startUndying(v, now);
  };
  P.startUndying = function (p, now) {
    const U = p.chr.undying;
    p.ud = { until: now + U.time, next: now + U.tick, acc: 0, got: 0 };
    p.udAt = now + U.cooldown;
    this.events.push(['ud', p.id, 1, r2(U.time), Math.round(U.radius)]);
  };
  P.tickUndying = function (p, now) {
    const s = p.ud, U = p.chr.undying;
    if (!U) { p.ud = null; return; }
    if (now >= s.next - EPS) {
      s.next += U.tick; s.acc += U.dps * U.tick;
      const dmg = Math.floor(s.acc + EPS);
      s.acc -= dmg;
      if (dmg > 0) {
        let got = 0;
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
          const qn = this.closest(q, p.x, p.y), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
          if (d > U.radius + PR) continue;
          if (U.walls && !this.losTo(p.x, p.y, q)) continue;
          this.damage(q, p, dmg, {
            kind: 'skill', w: UNDYING_W, dir: d > 0.5 ? Math.atan2(-dy, -dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y,
            nocrit: true, noflinch: true, nocombo: true, nobonus: true, pierce: true, pure: !!U.pure
          });
          got += this.lastDealt;
          if (!p.alive || p.ud !== s) return;
        }
        if (got > 0) { s.got += got; this.heal(p, got); }
      }
    }
    if (now >= s.until - EPS) { p.ud = null; this.events.push(['ud', p.id, 2, Math.round(s.got)]); }
  };

  // ------------------------------------------------------------------ 被動「血稅」：血跡與層數
  // v 受到了 dealt 點傷害：對每一個跟他敵對、有 harvest 的人各留下一灘血跡（每 stainEvery 點傷害一灘）
  P.leaveStain = function (v, dealt, now) {
    let hs = null, every = 1e9;
    for (const h of this.players.values()) {
      const H = h.chr.harvest;
      if (!H || h === v || !h.alive || h.gone || this.ally(h, v)) continue;
      (hs || (hs = [])).push(h);
      if (H.stainEvery < every) every = H.stainEvery;
    }
    if (!hs) return;
    v.stAcc += dealt;
    let n = 0;
    while (v.stAcc >= every && n < STAIN_PER_HIT) {
      v.stAcc -= every; n++;
      const an = Math.random() * Math.PI * 2, o = this.map.moveCircle(v.x, v.y, Math.cos(an) * (4 + n * 5), Math.sin(an) * (4 + n * 5), 3);
      for (const h of hs) {
        const H = h.chr.harvest;
        let mine = 0, oldest = -1;
        for (let i = 0; i < this.stains.length; i++) { const s = this.stains[i]; if (s.o === h.id && s.osid === h.sid) { mine++; if (oldest < 0) oldest = i; } }
        if (mine >= H.stainMax && oldest >= 0) this.stains.splice(oldest, 1);
        const id = this.nextStain++;
        if (this.nextStain > 60000) this.nextStain = 1;
        this.stains.push({ id, x: Math.round(o.x), y: Math.round(o.y), until: now + H.stainLife, o: h.id, osid: h.sid });
      }
    }
    if (v.stAcc > every) v.stAcc = every;                // 一下打很痛也不會存一大堆
    if (n) this.stVer++;
  };
  // 走近自己的血跡：收割成層數（已經滿了就先留在地上）
  P.collectStains = function (p, now) {
    const H = p.chr.harvest, ss = this.stains;
    if (p.hv >= H.max) return;
    const r2x = H.reach * H.reach;
    for (let i = ss.length - 1; i >= 0 && p.hv < H.max; i--) {
      const s = ss[i];
      if (s.o !== p.id || s.osid !== p.sid) continue;
      const dx = s.x - p.x, dy = s.y - p.y;
      if (dx * dx + dy * dy > r2x) continue;
      ss.splice(i, 1); this.stVer++;
      this.addHarvest(p, 1, 1, s.x, s.y);
    }
  };
  // 每個 tick：過期的血跡拿掉
  P.updateStains = function (now) {
    const ss = this.stains;
    if (!ss.length) return;
    let keep = 0;
    for (let i = 0; i < ss.length; i++) if (now < ss[i].until - EPS) ss[keep++] = ss[i];
    if (keep !== ss.length) { ss.length = keep; this.stVer++; }
  };
  // 多得 n 層（why：1 收割血跡、2 擊殺、3 技能給的）
  P.addHarvest = function (p, n, why, x, y) {
    const H = p.chr.harvest;
    if (!H || !p.alive || n <= 0) return 0;
    const got = Math.max(0, Math.min(H.max - p.hv, Math.round(n)));
    p.hv += got;
    this.events.push(['hv', p.id, why, Math.round(x), Math.round(y), p.hv, got]);
    return got;
  };

  // ------------------------------------------------------------------ 被動「血之冊封」：釘住、處決、眷屬
  // 血稅疊滿了：找範圍內最近的一名敵方玩家（合作模式沒有敵方玩家，改找最近的敵人），消耗全部層數把他釘住
  P.tryInvest = function (p, now) {
    const I = p.chr.investiture;
    if (p.bo && this.boss && (this.boss.state !== 3 || this.boss.heroes(true).length < 2)) return false;      // Boss（V0.10）：只剩一個人站著的時候不用（沒有人能救）
    let best = null, bd = I.radius + PR;
    for (const q of this.players.values()) {
      if (!this.seizable(p, q, now) || (q.zb && !this.coop) || q.bo) continue;      // V0.10：Boss 不能被處決
      const d = this.distTo(q, p.x, p.y);
      if (d >= bd) continue;
      if (I.walls && !this.losTo(p.x, p.y, q)) continue;
      bd = d; best = q;
    }
    if (!best) return false;
    const q = best;
    p.hv = 0;
    if (q.fs) this.endGrab(q, 2);                        // 他正壓著別人：那個人先被放開
    q.swing = null; q.blocking = false; q.reloadEnd = 0; q.firePressT = -1;
    this.interrupt(q, now);
    q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    this.breakCombo(q);
    q.pin = { until: now + I.time, o: p.id, osid: p.sid, w: INVEST_W, x: q.x, y: q.y, c: !q.zb && !this.coop && !this.sides ? I.char : null };
    this.events.push(['iv', p.id, 1, q.id, r1(q.x), r1(q.y), r2(I.time)]);
    return true;
  };
  // 被釘住的人：位置固定、什麼都不能做；時間到就處決
  P.tickPin = function (q, now) {
    const pin = q.pin;
    q.kvx = 0; q.kvy = 0; q.x = pin.x; q.y = pin.y; q.moving = false;
    if (now < pin.until - EPS) return;
    q.pin = null;
    q.lockUntil = Math.max(q.lockUntil, now + CFG.ACT_LOCK);
    const o = this.byId.get(pin.o), a = o && o.sid === pin.osid && !o.gone ? o : null;      // 君王離開了：照樣處決，但不算任何人的、也不會倒戈
    const dir = a ? Math.atan2(q.y - a.y, q.x - a.x) || 0 : 0;
    if (!this.slay(q, a, { w: pin.w, dir }, () => {
      if (pin.c && a) q.thrallNext = { lord: a.id, sid: a.sid, c: pin.c };
      this.events.push(['iv', pin.o, 2, q.id, r1(q.x), r1(q.y), q.thrallNext ? 1 : 0]);
    })) this.events.push(['iv', pin.o, 3, q.id, r1(q.x), r1(q.y)]);
  };
  /*
   * 處決：無視護盾和護甲直接死亡。只有「不會死」的被動擋得住：undying（正在狀態中，或冷卻好了這一下就觸發）、
   * rally（V0.9.2 的「熱身完畢」這一類：這一條命還有次數就算用掉一次，照它的規則回血、無敵）。
   * before：確定會死的時候，在 kill() 之前先呼叫（送事件、記下要不要倒戈）。回傳有沒有死
   */
  P.slay = function (v, a, o, before) {
    if (!v.alive || this.ally(a, v)) return false;
    const now = this.time, U = v.chr.undying;
    if (v.bo && this.boss) {                             // V0.10：Boss 處決不了，改成一次的傷害上限
      this.damage(v, a, this.boss.cfg.hitCap, { kind: 'grab', w: o.w, dir: o.dir || 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, fin: true, pure: true, nobonus: true });
      return !v.alive;
    }
    if (v.ud) return false;
    if (U && now >= v.udAt - EPS) { v.hp = Math.max(1, Math.min(v.hp, 1)); this.startUndying(v, now); return false; }
    const RL = v.chr.rally;
    if (now < v.wuUntil) return false;
    if (now >= v.lsUntil && this.fateSave(v, now)) return false;      // V0.33：金線擋得住處決，排在下面兩個保命被動前面
    if ((v.chr.laststand || now < v.lsUntil) && this.lastStandTry(v, now)) return false;      // V0.10.1：被動「保存神域的宣告」——處決算一次致命傷害（server/brandmgr.js）
    if (RL && v.ry < RL.uses) {
      v.ry++; v.hp = Math.max(1, Math.round(v.maxHp * RL.heal)); v.wuUntil = now + RL.invuln;
      this.events.push(['ry', v.id, v.hp, r2(RL.invuln), a ? a.id : 0]);
      return false;
    }
    if (before) before();
    v.hp = 0; v.ov = 0;
    this.kill(v, a, { w: o.w, dir: o.dir || 0 });
    return true;
  };
  // 重生的那一刻（room.js 的 spawn 一開始）：被處決過的人變成眷屬。回傳角色有沒有變
  P.thrallSpawn = function (p) {
    const t = p.thrallNext;
    if (!t) return false;
    p.thrallNext = null;
    const L = this.byId.get(t.lord);
    if (!L || L.sid !== t.sid || !CHARS.has(t.c)) return false;      // 君王已經離開房間：不倒戈
    p.thrall = { lord: t.lord, sid: t.sid, c: t.c };
    this.rosterDirty = true;
    this.events.push(['tl', p.id, 1, t.lord]);
    return true;
  };
  // 眷屬死了、君王離開了：解除（下一次重生變回原本的角色）
  P.thrallEnd = function (p) {
    const t = p.thrall;
    if (!t) return;
    p.thrall = null;
    this.rosterDirty = true;
    this.events.push(['tl', p.id, 0, t.lord]);
  };

  // ------------------------------------------------------------------ 飛行的落地血爆（flight.burst*）
  P.flightBurst = function (p, f, now) {
    const map = this.map;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const qn = this.closest(q, p.x, p.y), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
      if (d > f.burstRadius + PR || !this.losTo(p.x, p.y, q)) continue;
      n++;
      this.damage(q, p, f.burstDamage, {
        kind: 'skill', w: BURST_W, dir: d > 0.5 ? Math.atan2(dy, dx) : p.aim, kb: f.burstKnockback, stun: f.burstStun, x: q.x, y: q.y, nocrit: true, fin: true
      });
      if (!p.alive) break;
    }
    this.aoeShades(p, p.x, p.y, f.burstRadius, f.burstDamage, true);
    return n;
  };

  // ------------------------------------------------------------------ 主動技能
  // 第 slot 格剛按下、冷卻好了（room.js 的 startCharSkill 交過來的）。回傳 true = 這次按鍵處理掉了
  P.startMonarch = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot);
    if (WIND[k.kind]) {                                  // 先蓄力：時間到自動放出去、那時候才進冷卻（room.js 的 updateHurlWind → releaseWind）
      p.hw = { t0: now, slot, k }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      if (p.invulnUntil > now) p.invulnUntil = now;
      ev(5, r2(k.charge));
      return true;
    }
    if (k.kind === 'feed') {
      const q = this.nearestFoe(p, k.range, now);
      if (!q) { ev(6, 0); return true; }                 // 範圍內沒有人：不發動、不進冷卻
      p.ccd[cdKey(k, slot)] = now + k.cooldown;
      this.castStart(p, now);
      p.pn = { target: q.id, until: now + k.leapTime, k, slot, uid: u };
      p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false;
      p.aim = Math.atan2(q.y - p.y, q.x - p.x) || p.aim;
      ev(1, q.id).push(r1(p.x), r1(p.y));
      return true;
    }
    if (k.kind === 'cocoon') {
      const f = this.lineTarget(p, k, now), q = f.target;
      if (!q) {
        p.ccd[cdKey(k, slot)] = now + k.whiffCooldown;
        p.lockUntil = now + CFG.ACT_LOCK;
        if (p.invulnUntil > now) p.invulnUntil = now;
        ev(6, f.blocked ? f.blocked.id : 0).push(r1(f.ex), r1(f.ey));
        return true;
      }
      p.ccd[cdKey(k, slot)] = now + k.cooldown;
      this.castStart(p, now);
      const x0 = q.x, y0 = q.y;
      const cfg = { hitTimes: [k.duration], damages: [k.damage], heals: null, duration: k.duration + 0.05, holdDist: k.holdDist, w: skillW(k, slot),
        pure: true, nobonus: true, shell: k.shell, slay: k.slay, endOnLast: true, recover: k.recover };
      p.fs = { id: 'cocoon', cfg, code: 0, ck: k, slot, uid: u, target: q.id, t0: now, n: 0, aim: p.aim };
      this.seize(p, q, now);
      ev(1, q.id).push(r1(x0), r1(y0));
      return true;
    }
    return true;
  };
  // 出招的那一刻共通的收尾：失去重生無敵、放下盾、停止裝填與揮擊、關掉瞄準眉心
  P.castStart = function (p, now) {
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.dash = null;
    if (p.focus) this.endFocus(p, 0);
  };
  // 多遠以內、看得到、抓得到的最近一名敵人
  P.nearestFoe = function (p, range, now) {
    let best = null, bd = range + PR;
    for (const q of this.players.values()) {
      if (!this.seizable(p, q, now) || now < q.grabImmuneUntil) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d >= bd || !this.losTo(p.x, p.y, q)) continue;
      bd = d; best = q;
    }
    return best;
  };
  // 這個人正面舉著擋得住抓取的盾嗎（dir = 從攻擊的人看過去的方向）
  P.grabGuarded = function (q, dir) {
    const qw = WEAPONS[q.w];
    return !!qw.shield && q.blocking && (!qw.guards || qw.guards.indexOf('grab') >= 0) && Math.abs(angDiff(dir + Math.PI, q.aim)) <= qw.braceArc * D2R / 2;
  };
  /*
   * 準心方向那一條路（長 k.range、寬 k.width，牆會擋下來）上的第一名敵人。
   * 回傳 { target, blocked 被誰的盾擋下, ex, ey 血絲伸到哪裡 }
   */
  P.lineTarget = function (p, k, now) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    let len = k.range;
    const wall = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
    if (wall) len = Math.max(0, Math.hypot(wall.x - p.x, wall.y - p.y));
    let best = null, ba = 1e9, blocked = null;
    for (const q of this.players.values()) {
      if (!this.seizable(p, q, now) || now < q.grabImmuneUntil) continue;
      const qn = this.nearLine(q, p.x, p.y, ux, uy, len), dx = qn.x - p.x, dy = qn.y - p.y, along = dx * ux + dy * uy, br = this.bodyR(q);
      if (along < -br || along > len + br || along >= ba) continue;
      if (Math.abs(dx * uy - dy * ux) > k.width + br) continue;
      if (!this.losTo(p.x, p.y, q)) continue;
      if (this.grabGuarded(q, Math.atan2(dy, dx))) { blocked = q; continue; }
      ba = along; best = q;
    }
    const end = best ? Math.max(0, ba) : len;
    return { target: best, blocked: best ? null : blocked, ex: p.x + ux * end, ey: p.y + uy * end };
  };

  // ---- 御膳：撲過去 → 咬住
  P.updatePounce = function (p, now, stunned) {
    const s = p.pn, k = s.k, q = this.byId.get(s.target), map = this.map;
    if (stunned || !q || !this.seizable(p, q, now) || now >= s.until - EPS) { this.endPounce(p, now, 1); return; }
    const reach = k.holdDist + 3;
    let move = k.speed * DT;
    while (move > 0.001) {
      const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
      if (d <= reach) break;
      const st = Math.min(DASH_STEP, move, d - reach + 0.01);
      const o = map.moveCircle(p.x, p.y, dx / d * st, dy / d * st, PR);
      const adv = Math.hypot(o.x - p.x, o.y - p.y);
      p.x = o.x; p.y = o.y; p.aim = Math.atan2(dy, dx);
      move -= st;
      if (adv < st * 0.3) break;                         // 被東西擋住：等下一個 tick（目標會動；時間到就算沒撲到）
    }
    p.kvx = 0; p.kvy = 0;
    const dx = q.x - p.x, dy = q.y - p.y;
    if (Math.hypot(dx, dy) > reach + 0.5) return;
    if (now < q.grabImmuneUntil || this.grabGuarded(q, Math.atan2(dy, dx)) || !this.losTo(p.x, p.y, q)) { this.endPounce(p, now, 2); return; }
    // 咬住：和啃食同一套抓取。分 bites 口、一共 damage，每一口造成多少就回復多少（cfg.leech），咬完得到血稅（cfg.gain）
    p.pn = null;
    p.aim = Math.atan2(dy, dx) || p.aim;
    const n = k.bites, total = Math.round(k.damage);
    const cfg = { hitTimes: [], damages: [], heals: null, leech: 1, gain: k.harvest, duration: k.duration, holdDist: k.holdDist, w: skillW(k, s.slot), pure: false, nobonus: false };
    for (let i = 0; i < n; i++) { const each = Math.floor(total / n); cfg.hitTimes.push(k.duration * (i + 0.8) / n); cfg.damages.push(i === n - 1 ? total - each * (n - 1) : each); }
    p.fs = { id: 'feed', cfg, code: 0, ck: k, slot: s.slot, uid: s.uid, target: q.id, t0: now, n: 0, aim: p.aim };
    this.seize(p, q, now);
    this.events.push(['cs', p.id, 8, q.id, s.slot, s.uid]);
  };
  // why：1 沒撲到（目標不見了、時間到、被打暈）、2 撲到了但被擋下（盾、剛被放開）。改成短冷卻
  P.endPounce = function (p, now, why) {
    const s = p.pn;
    if (!s) return;
    p.pn = null; p.moving = false;
    p.ccd[cdKey(s.k, s.slot)] = now + s.k.whiffCooldown;
    p.lockUntil = Math.max(p.lockUntil, now + CFG.ACT_LOCK);
    this.events.push(['cs', p.id, 6, why || 1, s.slot, s.uid]);
  };

  // ---- 傾杯成河、苛政／暴政、環列儀仗：蓄力完成（room.js 的 updateHurlWind 已經算好冷卻）→ 開始持續施放
  P.releaseWind = function (p, h, now) {
    const k = h.k, u = uidOf(k, h.slot);
    p.swing = null; p.blocking = false; p.reloadEnd = 0;
    if (p.focus) this.endFocus(p, 0);
    if (this.sides && k.kind !== 'torrent') this.sides.spill(p, 1);      // V0.22：升空，背著的禮物留在原地
    p.lockUntil = now;                                   // 收招的硬直改到結束的時候才算（endChan）
    const first = k.kind === 'torrent' ? k.tick : 0.3;   // 升空的那一小段先不打
    p.chan = { kind: k.kind, k, slot: h.slot, uid: u, t0: now, until: now + k.duration, next: now + first, acc: 0, ang: p.aim, want: p.aim, len: 0, n: 0, vol: 0, w: skillW(k, h.slot) };
    this.events.push(['cs', p.id, 1, r2(k.duration), h.slot, u]);
  };
  // reason：0 時間到、1 死亡、2 被打斷（被抓住）、3 技能不見了
  P.endChan = function (p, now, reason) {
    const s = p.chan;
    if (!s) return;
    p.chan = null;
    p.lockUntil = Math.max(p.lockUntil, now + (s.k.recover || 0));
    this.events.push(['cs', p.id, 2, s.n, s.slot, s.uid, reason || 0]);
  };
  P.tickChan = function (p, now) {
    const s = p.chan, k = s.k;
    if (s.kind === 'torrent') this.tickTorrent(p, s, k, now);
    else if (now >= s.next - EPS && now < s.until - EPS) {
      s.next += k.interval;
      if (s.kind === 'lash') this.lashVolley(p, s, k, now); else this.pikeVolley(p, s, k, now);
    }
    if (p.alive && p.chan === s && now >= s.until - EPS) this.endChan(p, now, 0);
  };
  // 噴出血流：方向照 turn 慢慢轉向準心；那一條路（牆會擋下來）上的敵人每個 tick 被往外推，每 tick 秒受一次傷害
  P.tickTorrent = function (p, s, k, now) {
    const map = this.map, maxTurn = k.turn * D2R * DT;
    const d0 = angDiff(s.want, s.ang);
    s.ang = normAngle(s.ang + Math.max(-maxTurn, Math.min(maxTurn, d0)));
    p.aim = s.ang;
    const ux = Math.cos(s.ang), uy = Math.sin(s.ang);
    let len = k.range;
    const wall = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
    if (wall) len = Math.max(0, Math.hypot(wall.x - p.x, wall.y - p.y));
    s.len = len;
    let dmg = 0;
    if (now >= s.next - EPS) { s.next += k.tick; s.acc += k.dps * k.tick; dmg = Math.floor(s.acc + EPS); s.acc -= dmg; }
    const half = k.width / 2;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const qn = this.nearLine(q, p.x, p.y, ux, uy, len), dx = qn.x - p.x, dy = qn.y - p.y, along = dx * ux + dy * uy, br = this.bodyR(q);
      if (along < -br || along > len + br || Math.abs(dx * uy - dy * ux) > half + br) continue;
      if (!this.losTo(p.x, p.y, q)) continue;
      const step = k.push * DT * (q.chr.resist ? q.chr.resist.knockback : 1);
      if (step > 0.01 && !q.grabbedBy && !q.fs && !q.pin && !this.aloft(q) && !this.serene(q)) { this.tkMark(q, p); const m = map.moveCircle(q.x, q.y, ux * step, uy * step, this.walkR(q)); q.x = m.x; q.y = m.y; }
      if (dmg > 0) {
        s.n++;
        this.damage(q, p, dmg, { kind: 'skill', w: s.w, dir: s.ang, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true });
        if (!p.alive || p.chan !== s) return;
      }
    }
    if (dmg > 0 && this.lamp && this.lampPass(p.x, p.y, p.x + ux * len, p.y + uy * len)) this.lampHit(p.id, p.sid, dmg);      // V0.54：血流噴到水晶燈
    if (dmg > 0) for (const q of this.players.values()) {            // 路上別人的陰影（V0.8）
      const sh = q.sh;
      if (!sh || !sh.up || q === p || !q.alive || this.ally(p, q)) continue;
      const dx = sh.x - p.x, dy = sh.y - p.y, along = dx * ux + dy * uy;
      if (along < 0 || along > len || Math.abs(dx * uy - dy * ux) > half + CFG.HIT_R) continue;
      this.hitShade(q, p, dmg);
    }
  };
  // 長鞭的一輪：從半徑內隨機挑 whips 個敵人各抽一鞭；人不夠就抽在地上（只有畫面）
  P.lashVolley = function (p, s, k, now) {
    const cand = [];
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      if (this.distTo(q, p.x, p.y) <= k.radius + PR) cand.push(q);
    }
    for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = cand[i]; cand[i] = cand[j]; cand[j] = t; }
    const pts = [];
    for (let i = 0; i < k.whips; i++) {
      const q = cand[i];
      if (q && q.alive) {
        pts.push(Math.round(q.x), Math.round(q.y), 1);
        s.n++;
        this.damage(q, p, k.damage, { kind: 'skill', w: s.w, dir: Math.atan2(q.y - p.y, q.x - p.x) || 0, kb: 0, stun: k.stun, x: q.x, y: q.y, nocrit: true });      // 不擊退：鞭子是往下抽的，人不會被抽出範圍
        if (!p.alive || p.chan !== s) break;
      } else {
        const an = Math.random() * Math.PI * 2, d = (0.35 + 0.65 * Math.random()) * k.radius;
        pts.push(Math.round(p.x + Math.cos(an) * d), Math.round(p.y + Math.sin(an) * d), 0);
      }
    }
    this.aoeShades(p, p.x, p.y, k.radius, k.damage, false);
    this.events.push(['ws', p.id, s.uid, pts]);
  };
  // 長槍的一輪：以自己為圓心往外射 count 支（每一輪整圈多轉 spin 度）。每一支是一發會貫穿的子彈，速度、射程、傷害記在子彈上
  P.pikeVolley = function (p, s, k, now) {
    const base = s.ang + s.vol * k.spin * D2R, shot = ++p.shotSeq, list = [];
    s.vol++;
    for (let i = 0; i < k.count; i++) {
      const ang = normAngle(base + i * Math.PI * 2 / k.count);
      const id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({
        id, o: p.id, osid: p.sid, w: PIKES_W, x: p.x, y: p.y, vx: Math.cos(ang) * k.speed, vy: Math.sin(ang) * k.speed,
        ang, dist: 0, max: k.range, shot, rw: 0, crit: false, sp: k.speed, dmg: k.damage, kb: k.knockback, nocrit: true
      });
      list.push(id, Math.round(ang * 1000) / 1000);
    }
    s.n++;
    // 第 7 個 = 3：技能射出去的投射物，第 8 個是那個技能的 uid（瀏覽器照它找速度和射程）
    this.events.push(['shot', p.id, PIKES_W, r1(p.x), r1(p.y), list, 3, s.uid]);
  };

  // ------------------------------------------------------------------ 測試指令（room.js 的 debug 交過來的；回傳 true = 處理掉了）
  //   monarch：{ ov 溢血護盾, hv 血稅幾層, fury 脈搏幾層, ud true 立刻進入不墜王座 / false 結束, udcd 不墜王座的冷卻還剩幾秒 }
  //   stain：{ x, y, n } 在那裡放 n 灘自己的血跡；thrall：{ lord 君王的編號（0 = 解除）, c 變成哪個角色 } 立刻變成眷屬（下一次重生才換角色）
  P.debugMonarch = function (p, d) {
    const now = this.time;
    if (d.cmd === 'monarch') {
      const O = p.chr.overflow, H = p.chr.harvest, F = p.chr.fury;
      if (Number.isFinite(d.ov)) p.ov = O ? Math.max(0, Math.min(O.max, Math.round(d.ov))) : 0;
      if (Number.isInteger(d.hv)) p.hv = H ? Math.max(0, Math.min(H.max, d.hv)) : 0;
      if (Number.isInteger(d.fury)) p.fu = F && d.fury > 0 ? { n: Math.min(F.max, d.fury), until: now + F.time } : null;
      if (Number.isFinite(d.udcd)) p.udAt = now + d.udcd;
      if (d.ud === true && p.chr.undying && !p.ud) this.startUndying(p, now);
      else if (d.ud === false) p.ud = null;
      return true;
    }
    if (d.cmd === 'stain') {
      const H = p.chr.harvest;
      if (H && Number.isFinite(d.x) && Number.isFinite(d.y)) {
        for (let i = 0; i < (Number.isInteger(d.n) ? d.n : 1); i++) {
          this.stains.push({ id: this.nextStain++, x: Math.round(d.x), y: Math.round(d.y), until: now + (Number.isFinite(d.life) ? d.life : H.stainLife), o: p.id, osid: p.sid });
        }
        this.stVer++;
      }
      return true;
    }
    if (d.cmd === 'thrall') {
      const L = this.byId.get(d.lord);
      if (L && L !== p) { p.thrallNext = { lord: L.id, sid: L.sid, c: CHARS.has(d.c) ? d.c : ((L.chr.investiture && L.chr.investiture.char) || CHARS.defaultId) }; }
      else if (d.lord === 0) { p.thrallNext = null; this.thrallEnd(p); }
      return true;
    }
    return false;
  };
  // 測試指令回傳的狀態裡，這個檔案的部分
  P.debugMonarchState = function (p) {
    const now = this.time;
    return {
      ov: p.ov, hv: p.hv, fu: p.fu ? { n: p.fu.n, left: p.fu.until - now } : null, ud: p.ud ? p.ud.until - now : 0, udcd: Math.max(0, p.udAt - now),
      pn: p.pn ? p.pn.target : 0, chan: p.chan ? { kind: p.chan.kind, left: p.chan.until - now, ang: p.chan.ang, len: p.chan.len, n: p.chan.n } : null,
      pin: p.pin ? p.pin.until - now : 0, thrall: p.thrall ? p.thrall.lord : 0, thrallNext: p.thrallNext ? p.thrallNext.lord : 0,
      stains: this.stains.map(s => ({ id: s.id, x: s.x, y: s.y, o: s.o, left: s.until - now }))
    };
  };
}

module.exports = { install, MONARCH_KINDS, IN, ACT };
