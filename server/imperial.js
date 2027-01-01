'use strict';
/*
 * PIXEL ARENA V0.67 - 角色「禁軍」這一類角色的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.67」就看得到每一個接點）。
 * **要排在月面騎士後面**：它包了 steadfast、silence、interrupt、lureMove。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.blw   「牢不可破」中 { until, k, slot, uid, run: null 或 { q, qsid 隊友, x0, y0, t0, ux, uy } 正衝到隊友面前 }      room.js 的 blocking、tryBash 看它
 *   p.jug   「長驅直入」中 { ph: 0 蓄力 / 1 蓄滿、還按著 / 2 衝鋒 / 3 砸完地的收勢, t0 這一段開始的時間, k, slot, uid,
 *             衝鋒：ang, ux, uy, x0, y0, len 實際衝多遠（撞到牆會短一點）, dur, hit: Set, wall 前面是牆 }
 *   p.rag   「暴怒」中 { until, k, slot, uid }
 *   p.cpAt  下一次什麼時候可以再送「甲片彈出火花」的事件
 * 房間：this.anyImp 房間裡有沒有這一類角色；子彈 b.lure = { q, qsid, x0, y0, cx, cy, t0, dur } 正被盾拉過去、b.drawn = 已經貼上盾面
 *
 * ── 規則 ────────────────────────────────────────────────────
 *   禁軍重甲（warplate）：damage() 把這一下的傷害都算完（倍率、暴擊、混亂的加成……）之後壓到最多 cap，再讓護甲吸收。持續傷害每一跳各算一次。
 *     不壓的：真實傷害（o.raw：貫穿、水晶燈、趨同性消耗）、直接擊殺（o.slay、slay()、kill()：處決、即死年、摔死、電車）。
 *     暴怒：壓完再 × taken，四捨五入（15 → 11）。
 *   牽引（warplate.pull）：舉著盾的時候，飛進 pull px 內、中間沒有牆的敵方投射物轉彎打在盾上，完全擋下（不管從哪一邊來、本來要打誰）。
 *     子彈一類（this.bullets，貫穿的血矛也停在盾上）、擲出去的長戟（落在盾前；落地的衝擊照算）、血團和飛彈（在盾上炸開；爆炸擋不住，照樣壓到 15）。
 *     不拉的：真實傷害（長槍）、本來就無視盾牌的（魔彈）、盟約的線、手榴彈、飛回主人手上的長戟。轉彎的途中盾放下了，就照當下的方向繼續飛。
 *   盾：武器資料的 guards（子彈、近戰普攻、投射物 proj）。法術範圍、爆炸、抓取擋不住。鐧的 sunder：無視盾牌，打到正舉著盾的人讓他幾秒舉不起來。
 *   牢不可破（bastion）：先清掉自己身上所有負面狀態（shared/status.js 的 BAD），盾自動舉著 duration 秒（arc 度、不減速），左鍵是盾擊（room.js 的 tryBash，bash*）。
 *     混亂、沉默、恐懼（逃跑）、被金釘釘住時也放得出來；暈眩、魅惑、被抓住、被固定在半空、被赤紅絲線束縛不行。
 *     準心 pick px 內有隊友（離自己 range px 內、走過去沒有牆）：dashTime 秒衝到他朝準心方向的前面 front px。途中打不打得到照平常（盾舉著）。
 *   長驅直入（onrush）：按住蓄力 charge 秒（打不斷：steadfast），蓄滿之後可以一直按著（這一段打得斷，冷卻 breakCooldown）；放開就衝。沒蓄滿放開、或按右鍵 = 取消（cancelCooldown）。
 *     衝 range px（牆前停下），一開始慢、越來越快；reach px、前方 arc 度內掃到的人各一次：damage、無視格檔、擊退 knockback、暈眩 stun；每次掃中停頓 hang 秒。
 *     被掃飛的人 0.7 秒內撞到牆（server/serpent.js 的 checkSlam）：再 wallDamage，暈眩再加 wallStun 秒。衝到底砸地：blastRadius 內、牆擋得住，blastDamage。
 *   暴怒（rage）：移速固定 speed px/秒（不看自己和裝備的移速；被緩速、舉盾、揮鐧照算）、受到的傷害 × taken、每次攻擊 +damageAdd、攻速 × attackSpeed、
 *     造成的擊退和暈眩 × force；有 sunder 的普攻再附加 hitStun 秒暈眩（這 0.3 秒不再乘）。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['Ibd', 子彈編號, 禁軍, x, y, 秒數]                  這顆子彈開始轉彎，幾秒後打在盾上
 *   ['Ibk', 禁軍, x, y, 方向]                            盾擋下了一個投射物或一下近戰（龍紋亮一下）
 *   ['Icp', 禁軍, x, y, 方向]                            傷害被壓到上限（甲片彈火花、悶響；同一個人 0.12 秒最多一次）
 *   ['cs', 禁軍, 階段, 數字, 格, uid, …]
 *     bastion  1 發動（數字 = 清掉幾個負面狀態；第 7 ~ 12 個：隊友（0 = 原地）, x, y, 終點 x, y, 幾秒）、2 結束
 *     onrush   3 開始蓄力、9 蓄滿了、4 取消或被打斷（數字 1 = 自己取消、0 = 被打斷）、1 衝出去（第 7 ~ 12 個：起點 x, y, 方向, 衝多遠, 幾秒, 1 = 前面是牆）、
 *              7 掃中（數字 = 這一刻掃到幾人；第 7、8 個：x, y）、8 砸地（數字 = 震到幾人；第 7 ~ 9 個：x, y, 半徑）、2 收勢結束
 *     rage     1 發動、2 結束
 * 快照：
 *   msg.ig [[禁軍, 牢不可破還剩幾秒, 暴怒還剩幾秒, 蓄力了幾秒（沒有在蓄力 = 0）], …]      看得到的人和自己，三個都是 0 就不送
 *   me.ig  [牢不可破還剩, 一共, 暴怒還剩, 一共, 蓄力了幾秒, 要蓄幾秒]                       有任何一個在作用才送
 *
 * 測試指令（PA_TEST_HOOKS）：imperial { ward: 秒, rage: 秒, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');

const PR = CFG.PLAYER_R, DT = CFG.DT, D2R = Math.PI / 180, IN = CFG.IN;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const IMP_KINDS = { bastion: 1, onrush: 1, rage: 1 };
const SHIELD_AT = 11;                                                 // 盾面在身體前面幾 px（投射物打在這裡）
const COV_W = weaponConfig.index.covenant;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW, angDiff } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.impInit = function (p) { Object.assign(p, { blw: null, jug: null, rag: null, cpAt: 0 }); };
  P.impClear = function (p) { p.blw = null; p.jug = null; p.rag = null; };
  P.impSpawn = function (p) { this.impClear(p); if (p.chr.warplate) this.anyImp = true; };
  P.impOn = function (p) { return !!(p.blw || p.jug || p.rag); };
  // 位置由伺服器決定的時候（衝到隊友面前、衝鋒、砸地）：這個 tick 不做別的事
  P.impMoving = function (p) { return !!((p.blw && p.blw.run) || (p.jug && p.jug.ph >= 2)); };
  P.impAct = function (p) {
    if (p.jug) return p.jug.ph === 0 ? ACT.RWIND : p.jug.ph === 1 ? ACT.RHOLD : p.jug.ph === 2 ? ACT.ONRUSH : ACT.RSLAM;
    return p.blw && p.blw.run ? ACT.WARD : 0;
  };

  // ------------------------------------------------------------------ 禁軍重甲
  // 這一下最後造成多少（room.js 的 damage() 在倍率都乘完之後問）
  P.plateCap = function (v, dmg, o, now) {
    if (o.raw || o.slay) return dmg;
    const cap = v.chr.warplate.cap; let n = Math.min(dmg, cap);
    if (dmg > cap && now >= v.cpAt) { v.cpAt = now + 0.12; this.events.push(['Icp', v.id, Math.round(o.x), Math.round(o.y), r2(o.dir || 0)]); }
    if (v.rag) n = Math.round(n * v.rag.k.taken);
    return n;
  };
  P.shieldRang = function (v, o) { this.events.push(['Ibk', v.id, Math.round(o.x), Math.round(o.y), r2(o.dir || 0)]); };

  // ------------------------------------------------------------------ 牽引投射物
  P.drawing = function (q) { return !!q.chr.warplate && q.chr.warplate.pull > 0 && q.blocking && q.alive && !q.gone && !q.air && !q.grabbedBy && this.time >= q.stunUntil; };
  P.shieldPoint = function (q) { return { x: q.x + Math.cos(q.aim) * SHIELD_AT, y: q.y + Math.sin(q.aim) * SHIELD_AT }; };
  /*
   * (x, y) 往 (ux, uy) 飛 len px 的投射物，會被誰的盾拉過去：回傳 { q, t 飛到這一步的幾成才進到範圍裡 }，沒有 = null。owner、osid = 誰射的
   */
  P.drawnBy = function (oid, osid, x, y, ux, uy, len) {
    let best = null, bt = 2;
    for (const q of this.players.values()) {
      if (q.id === oid || !this.drawing(q) || this.allyOwner(oid, osid, q) || (this.casino && this.casino.apart(q.x, q.y, x, y))) continue;
      const R = q.chr.warplate.pull, fx = x - q.x, fy = y - q.y, c = fx * fx + fy * fy - R * R; let t = 0;
      if (c > 0) { const b = fx * ux + fy * uy, d = b * b - c; if (b >= 0 || d < 0) continue; t = (-b - Math.sqrt(d)) / (len || 1e-6); if (t > 1) continue; }
      if (t >= bt || !this.map.lineOfSight(x + ux * len * t, y + uy * len * t, q.x, q.y)) continue;
      bt = t; best = q;
    }
    return best ? { q: best, t: bt } : null;
  };
  // 這顆子彈拉不拉得動
  P.pullable = function (b) { if (b.w === COV_W || b.lure || b.drawn || b.freed) return false; const o = who(this, b.o, b.osid); return !!o && !(o.chr.pierce && o.chr.pierce.shield); };
  // 子彈開始轉彎：沿著一條弧線（一開始照原本的方向）飛到盾面
  P.lureBullet = function (b, q, sp, now) {
    const s = this.shieldPoint(q), d = Math.hypot(s.x - b.x, s.y - b.y), dur = Math.max(0.1, Math.min(0.4, d * 1.25 / sp)), a = Math.atan2(b.vy, b.vx), m = Math.max(10, d * 0.55);
    b.lure = { q: q.id, qsid: q.sid, x0: b.x, y0: b.y, cx: b.x + Math.cos(a) * m, cy: b.y + Math.sin(a) * m, t0: now, dur };
    this.events.push(['Ibd', b.id, q.id, r1(b.x), r1(b.y), r2(dur)]);
  };
  // 轉彎中的子彈走一步：0 還在飛、1 打在盾上（回傳那個人）、2 盾放下了，照現在的方向繼續飛
  P.lureStep = function (b, sp, now) {
    const L = b.lure, q = who(this, L.q, L.qsid);
    if (!q || !this.drawing(q)) { b.lure = null; b.freed = true; b.vx = Math.cos(b.ang) * sp; b.vy = Math.sin(b.ang) * sp; b.max = Math.max(b.max, b.dist + 60); return null; }
    const s = this.shieldPoint(q), k = Math.min(1, (now - L.t0 + DT) / L.dur), i = 1 - k, x = i * i * L.x0 + 2 * i * k * L.cx + k * k * s.x, y = i * i * L.y0 + 2 * i * k * L.cy + k * k * s.y;
    if (x !== b.x || y !== b.y) b.ang = Math.atan2(y - b.y, x - b.x);
    b.x = x; b.y = y;
    if (k >= 1) { b.drawn = q; b.vx = Math.cos(b.ang) * sp; b.vy = Math.sin(b.ang) * sp; }
    return q;
  };
  // 別的投射物（長戟、血團、飛彈）：在不在誰的牽引範圍裡。回傳那個人和盾面的位置、方向
  P.pullAt = function (oid, osid, x, y) {
    if (!this.anyImp) return null; const o = who(this, oid, osid); if (!o || (o.chr.pierce && o.chr.pierce.shield)) return null;
    const h = this.drawnBy(oid, osid, x, y, 0, 0, 0); if (!h) return null;
    const s = this.shieldPoint(h.q), dx = s.x - x, dy = s.y - y; return { q: h.q, x: s.x, y: s.y, d: Math.hypot(dx, dy), ang: Math.atan2(dy, dx) };
  };

  // ------------------------------------------------------------------ 每個 tick
  P.tickImp = function (p, now) {
    if (p.rag && now >= p.rag.until - EPS) { const s = p.rag; p.rag = null; this.events.push(['cs', p.id, 2, 0, s.slot, s.uid]); }
    if (p.blw) {
      const s = p.blw;
      if (s.run) this.tickWard(p, s, now);
      if (now >= s.until - EPS || this.cOf(p)[s.slot] !== s.k) { p.blw = null; this.events.push(['cs', p.id, 2, 0, s.slot, s.uid]); }
    }
    if (p.jug) this.tickRush(p, now);
  };

  // ------------------------------------------------------------------ Q / E / C
  // 混亂、沉默、恐懼、被釘住的時候也放得出「牢不可破」（room.js 的 updateSkills 在擋技能之前先問）
  P.tryBastion = function (p, now) {
    const cs = this.cOf(p);
    for (let i = 0; i < 3; i++) {
      const k = cs[i];
      if (!k || k.kind !== 'bastion' || p.kPressT[i] < 0 || now - p.kPressT[i] > CFG.SKILL_BUFFER) continue;
      if (now < p.stunUntil || (p.charm && !p.charm.flee) || p.grabbedBy || p.pin || p.xh || p.air || p.jug || p.swing || this.disarmed(p) || now < p.lockUntil || now < p.ccd[cdKey(k, i)]) return false;
      if (p.xc && this.closedKey(p, i, now)) return false;
      return this.startCharSkill(p, i, k, now);
    }
    return false;
  };
  // 準心指著的隊友（離準心 pick 以內、離自己 range 以內）裡離準心最近的；中間有牆就不算
  P.wardMate = function (p, k) {
    const d = Math.max(0, p.aimD > 0 ? p.aimD : k.range), cx = p.x + Math.cos(p.aim) * d, cy = p.y + Math.sin(p.aim) * d; let best = null, bd = k.pick;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || q.zb === 2 || !this.ally(p, q)) continue;
      const e = Math.hypot(q.x - cx, q.y - cy); if (e > bd || Math.hypot(q.x - p.x, q.y - p.y) > k.range || !this.walkable(p, q.x, q.y)) continue;
      bd = e; best = q;
    }
    return best;
  };
  P.walkable = function (p, x, y) {
    const map = this.map, R = Math.max(2, this.walkR(p) - 1), d = Math.hypot(x - p.x, y - p.y), n = Math.ceil(d / 4);
    if (this.tk && map.floorOf(x, y) !== map.floorOf(p.x, p.y)) return false;
    for (let i = 1; i < n; i++) if (map.circleBlocked(p.x + (x - p.x) * i / n, p.y + (y - p.y) * i / n, R)) return false;
    return true;
  };
  // 站到隊友面前的哪裡：朝準心方向 front px；那裡是牆就往隊友身上退
  P.wardSpot = function (p, q, ux, uy, k) {
    const map = this.map, R = this.walkR(p);
    for (let d = k.front; d > 0; d -= 3) { const x = q.x + ux * d, y = q.y + uy * d; if (!map.circleBlocked(x, y, R) && map.lineOfSight(q.x, q.y, x, y) && (!this.tk || map.floorOf(x, y) === map.floorOf(q.x, q.y))) return { x, y }; }
    return { x: q.x, y: q.y };
  };
  P.startImp = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.swing = null;
    if (k.kind === 'onrush') {                             // 放開才衝、才進冷卻
      p.blocking = false; p.altPressT = -1; p.jug = { ph: 0, t0: now, k, slot, uid: u };
      ev(3, 0); return true;
    }
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'rage') { p.rag = { until: now + k.duration, k, slot, uid: u }; ev(1, 0); return true; }
    const n = this.cleanse(p, now), q = this.wardMate(p, k), ux = Math.cos(p.aim), uy = Math.sin(p.aim), s = p.blw = { until: now + k.duration, k, slot, uid: u, run: null };
    p.bashAt = now; p.firePressT = -1; p.blocking = !!WEAPONS[p.w].shield;
    let to = { x: p.x, y: p.y };
    if (q) { to = this.wardSpot(p, q, ux, uy, k); s.run = { q: q.id, qsid: q.sid, x0: p.x, y0: p.y, t0: now, ux, uy }; p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false; }
    ev(1, n).push(q ? q.id : 0, r1(p.x), r1(p.y), r1(to.x), r1(to.y), q ? r2(k.dashTime) : 0);
    return true;
  };
  // 衝到隊友面前（他在走就跟著他現在的位置）
  P.tickWard = function (p, s, now) {
    const R = s.run, q = who(this, R.q, R.qsid), k = Math.min(1, (now - R.t0) / s.k.dashTime);
    if (!q || !q.alive || q.air || now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.air || p.nl || p.xh) { s.run = null; return; }
    const to = this.wardSpot(p, q, R.ux, R.uy, s.k), x = R.x0 + (to.x - R.x0) * k, y = R.y0 + (to.y - R.y0) * k;
    if (!this.map.circleBlocked(x, y, this.walkR(p))) { p.x = x; p.y = y; }
    p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false;
    if (k >= 1) { s.run = null; p.hFrom = this.tick; p.moving = false; }
  };

  // ------------------------------------------------------------------ E：蓄力、衝鋒、砸地
  P.tickRush = function (p, now) {
    const s = p.jug, k = s.k, t = now - s.t0;
    if (s.ph <= 1) {
      if (this.cOf(p)[s.slot] !== k) { p.jug = null; return; }      // 技能不見了（換角色、模式不能用技能）
      if (p.air || p.grabbedBy || p.pin || p.xh || (s.ph === 1 && (now < p.stunUntil || p.charm || p.nl))) { this.rushEnd(p, now, 0); return; }
      if (p.altPressT >= s.t0) { p.altPressT = -1; this.rushEnd(p, now, 1); return; }
      const held = !!(p.bits & SLOT_BITS[s.slot]), full = s.ph === 1 || t >= k.charge - EPS;
      if (!held) { if (full) this.startRush(p, now); else this.rushEnd(p, now, 1); return; }
      if (s.ph === 0 && full) { s.ph = 1; this.events.push(['cs', p.id, 9, 0, s.slot, s.uid]); }
      return;
    }
    p.kvx = 0; p.kvy = 0; p.sprinting = false;
    if (s.ph === 3) { p.moving = false; if (now >= s.t0 + k.recover - EPS) { p.jug = null; this.events.push(['cs', p.id, 2, 0, s.slot, s.uid]); } return; }
    s.el = Math.max(s.el, t);                              // 掃中的停頓：t0 往後推，這段時間停在原地（不會往回走）
    const f = Math.min(1, s.el / s.dur), d = s.len * Math.pow(f, 1.35);      // 起步慢、越衝越快：拖得動千斤重的感覺
    p.x = s.x0 + s.ux * d; p.y = s.y0 + s.uy * d; p.aim = s.ang; p.moving = true;
    this.rushSweep(p, s, now);
    if (f >= 1 && p.alive && p.jug === s) this.rushSlam(p, s, now);
  };
  // why：1 自己取消、0 被打斷
  P.rushEnd = function (p, now, why) {
    const s = p.jug; if (!s) return; p.jug = null; p.kPressT[s.slot] = -1;
    const key = cdKey(s.k, s.slot); p.ccd[key] = Math.max(p.ccd[key], now + (why ? s.k.cancelCooldown : s.k.breakCooldown));
    this.events.push(['cs', p.id, 4, why ? 1 : 0, s.slot, s.uid]);
  };
  P.startRush = function (p, now) {
    const s = p.jug, k = s.k, map = this.map, R = this.walkR(p), ang = p.aim, ux = Math.cos(ang), uy = Math.sin(ang);
    let len = 0; const fl = this.tk ? map.floorOf(p.x, p.y) : 0;
    while (len < k.range) { const d = Math.min(k.range, len + 2), x = p.x + ux * d, y = p.y + uy * d; if (map.circleBlocked(x, y, R) || (this.tk && map.floorOf(x, y) !== fl)) break; len = d; }
    Object.assign(s, { ph: 2, t0: now, el: 0, ang, ux, uy, x0: p.x, y0: p.y, len, dur: Math.max(0.2, k.rushTime * Math.pow(len / k.range, 1 / 1.35)), hit: new Set(), wall: len < k.range - 1 });
    p.kPressT[s.slot] = -1; p.ccd[cdKey(k, s.slot)] = now + k.cooldown; p.blocking = false; p.swing = null; p.kvx = 0; p.kvy = 0;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.events.push(['cs', p.id, 1, 0, s.slot, s.uid, r1(p.x), r1(p.y), r2(ang), Math.round(len), r2(s.dur), s.wall ? 1 : 0]);
  };
  P.rushSweep = function (p, s, now) {
    const k = s.k, w = skillW(k, s.slot), boost = p.rag ? p.rag.k.force : 1, at = s.hit.size; let hx = p.x, hy = p.y, n = 0;
    this.meleeArc(p, s.ang, k.reach, k.arc, s.hit, 0, (q, dir) => {
      const side = angDiff(dir, s.ang), to = s.ang + Math.max(-0.5, Math.min(0.5, side * 0.45)), stuck = this.unmovable(q);      // 往前掃飛，稍微往他在的那一邊
      const res = this.damage(q, p, k.damage, { kind: 'skill', w, dir: to, kb: stuck ? 0 : k.knockback, stun: k.stun, x: q.x, y: q.y, nocrit: true, pierce: true, fin: true });
      if (res === 3) return;
      n++; hx = q.x; hy = q.y;
      if (!q.alive) return;
      if (WEAPONS[q.w].shield && q.blocking) this.guardBreak(q, p, WEAPONS[p.w].sunder || 1, now);
      if (!stuck && !this.steadfast(q) && !q.grabbedBy && !q.pin && !q.nl && !(q.chr.resist && !q.chr.resist.knockback)) {
        q.slam = { o: p.id, osid: p.sid, w, k: { damage: k.wallDamage, stun: 0, more: k.wallStun * boost }, until: now + 0.7 };
        this.events.push(['la', q.id, r2(k.stun * boost), r2(to), p.id]);
      }
    }, k.damage);
    if (n && s.hit.size > at) { s.t0 += k.hang; this.events.push(['cs', p.id, 7, n, s.slot, s.uid, Math.round(hx), Math.round(hy)]); }      // 掃中的那一刻整個人頓一下
  };
  P.rushSlam = function (p, s, now) {
    const k = s.k, w = skillW(k, s.slot), x = p.x + s.ux * 10, y = p.y + s.uy * 10, cx = this.map.circleBlocked(x, y, 1) ? p.x : x, cy = this.map.circleBlocked(x, y, 1) ? p.y : y; let n = 0;
    s.ph = 3; s.t0 = now; p.hFrom = this.tick; p.lockUntil = Math.max(p.lockUntil, now + k.recover); p.moving = false;
    const e = ['cs', p.id, 8, 0, s.slot, s.uid, Math.round(cx), Math.round(cy), Math.round(k.blastRadius)]; this.events.push(e);
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q)) continue;
      const qn = this.closest(q, cx, cy), dx = qn.x - cx, dy = qn.y - cy, d = Math.hypot(dx, dy);
      if (d > k.blastRadius + PR || !this.losTo(p.x, p.y, q)) continue;
      n++; this.damage(q, p, k.blastDamage, { kind: 'skill', w, dir: d > 0.5 ? Math.atan2(dy, dx) : s.ang, kb: this.unmovable(q) ? 0 : k.blastKnockback, stun: 0, x: q.x, y: q.y, nocrit: true, fin: true });
      if (!p.alive) break;
    }
    this.aoeShades(p, cx, cy, k.blastRadius, k.blastDamage, true); e[3] = n;
  };

  // ------------------------------------------------------------------ 暴怒
  // 移速固定：自己和裝備的移速倍率換掉（room.js 的 modsOf 已經乘過裝備；stats.speed 是走路的基礎速度）
  P.rageMove = function (p) { return p.rag ? p.rag.k.speed / (CFG.BASE_SPEED * p.eq.moveMult) : 1; };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.impSnap = function (p, msg, now) {
    const left = (s) => (s ? r1(Math.max(0.1, s.until - now)) : 0), wind = (q) => (q.jug && q.jug.ph <= 1 ? r2(Math.max(0.01, now - q.jug.t0)) : 0); let l = null;
    for (const r of msg.p) { const q = this.byId.get(r[0]); if (q && q.alive && q.chr.warplate && (q.blw || q.rag || (q.jug && q.jug.ph <= 1))) (l || (l = [])).push([q.id, left(q.blw), left(q.rag), wind(q)]); }
    if (l) msg.ig = l;
    if (p.blw || p.rag || p.jug) msg.me.ig = [p.blw ? r2(Math.max(0, p.blw.until - now)) : 0, p.blw ? p.blw.k.duration : 0, p.rag ? r2(Math.max(0, p.rag.until - now)) : 0, p.rag ? p.rag.k.duration : 0, wind(p), p.jug ? p.jug.k.charge : 0];
  };
  P.impSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'Ibd': return e[2] === p.id || this.near(p, e[3], e[4], R);
      case 'Ibk': case 'Icp': return e[1] === p.id || this.near(p, e[2], e[3], R);
      default: return undefined;
    }
  };
  P.debugImp = function (p, d) {
    const now = this.time, of = (kind) => this.cOf(p).findIndex((k) => k && k.kind === kind);
    if (d.clear) this.impClear(p);
    const a = of('bastion'), c = of('rage'), cs = this.cOf(p);
    if (Number.isFinite(d.ward) && a >= 0) p.blw = d.ward > 0 ? { until: now + d.ward, k: cs[a], slot: a, uid: uidOf(cs[a], a), run: null } : null;
    if (Number.isFinite(d.rage) && c >= 0) p.rag = d.rage > 0 ? { until: now + d.rage, k: cs[c], slot: c, uid: uidOf(cs[c], c) } : null;
  };
  P.debugImpState = function (p) {
    const now = this.time;
    return { ward: p.blw ? p.blw.until - now : 0, wardRun: !!(p.blw && p.blw.run), rush: p.jug ? p.jug.ph : -1, rage: p.rag ? p.rag.until - now : 0 };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  const steadfast = P.steadfast, silence = P.silence, interrupt = P.interrupt, lureMove = P.lureMove;
  // 暴怒的移速接在 lureMove 裡：伺服器和瀏覽器的移動預測都看 me.cm
  P.lureMove = function (p) { return lureMove.call(this, p) * this.rageMove(p); };
  // 蓄力的那段時間、整段衝刺：打不斷（不會被擊退、暈眩、抓住、魅惑、釘住）
  P.steadfast = function (p) { return (!!p.jug && (p.jug.ph === 0 || p.jug.ph === 2)) || steadfast.call(this, p); };
  // 蓄滿之後還按著的時候被混亂、沉默、恐懼：中斷
  P.silence = function (p, now) { if (p.jug && p.jug.ph === 1) this.rushEnd(p, now, 0); return silence.call(this, p, now); };
  P.interrupt = function (q, now) { if (q.jug && q.jug.ph <= 1) this.rushEnd(q, now, 0); if (q.blw) q.blw.run = null; return interrupt.call(this, q, now); };
}

module.exports = { install, IMP_KINDS };
