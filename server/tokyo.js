'use strict';
/*
 * PIXEL ARENA V0.60 - 東京這張地圖才有的規則（伺服器權威，連線版和單機模式都用這一份）：樓層連接、東京塔掉下去、末班電車
 *
 * 只看地圖資料的 tokyo（shared/tokyo.js，數字都在那裡），不看地圖 id。這個檔案是 server/room.js 的延伸：install(Room, 工具)。
 * room.js 和其他檔案在固定的地方呼叫它們（找「V0.60」）。別的地圖 this.tk 是 null，全部跳過。
 *
 * ── 半空（地磚 'V'）────────────────────────────────────────
 *   shared/map.js：平常半空和牆一樣擋人（尋路、走路、放東西、電腦想走位都不會出去）；map.loose = true 的時候當作不存在。
 *   step() 從移動玩家開始到所有會推人的東西都算完為止是 loose，所以擊退、拉扯、衝刺、撲擊、瞬移、飛行的落點**自動**出得去——之後加新的位移不用另外接。
 *   走路（stepPlayer）自己處理：不把人推回去（不然會抵消擊退），但是不會往外走。
 *   不是自己選的落點（壓制的人放在面前、閃到目標背後、復活、放回地面…）用 firm() 包起來：一定站在踩得到的地方。
 *   tkTick 在所有位移都算完之後才看一次：身體中心超出邊緣 lip 以上 → 掉下去。只看伺服器的位置；斷線的人不看、走路的人不會超出去，所以延遲不會讓人平白掉下去。
 *   掉下去 = kill()，不經過 damage()：生命、護甲、減傷、保命的被動、重生無敵都不算。例外：金線（福爾圖娜）把人拉回邊緣、剩 1 點生命；Boss 和開了 god 的人拉回邊緣。
 *   算誰的：p.lhit = 最後打中他的人（damage() 記的；沒有傷害的拉扯、推開用 tkMark 記），5 秒內才算。
 * ── 電車 this.tk ──────────────────────────────────────────
 *   ph 0 沒有車、1 響鈴（再 warn 秒進站）、2 停好了（門還關著）、3 門開著、4 門關上、5 開走中；at = 下一個階段什麼時候
 *   1 → 2 的那一刻還在軌道上的人直接撞死。2 之後軌道的位置就是車廂：在裡面的人（tkSafe）不能攻擊也不會受傷。
 *   4 → 5：車上的人搬到「電車裡」那一塊（p.tkr = { until, to }），ride 秒後送到隨機一個街道出口（每個人各抽各的）。
 * ── 事件 ──────────────────────────────────────────────
 *   ['tkd', 誰, x, y, 落地 x, y, 幾秒後落地, 算誰的]  掉下去      ['tkl', 誰, x, y, 砸到幾人]  落地      ['tkb', 誰, x, y]  被拉回邊緣（這三個全場都收到）
 *   ['tkh', 誰, 從 x, y, 到 x, y, 第幾個連接（-1 = 上了電車開走、-2 = 下車）]  到了另一層
 * 快照 msg.tk = [階段, 這個階段還剩幾秒, 還有幾秒進站]（每一次都送）；自己在車上：msg.me.tr = 還要坐幾秒
 * 測試指令（PA_TEST_HOOKS）：tokyo { ph, at: 幾秒後進下一個階段, next: 幾秒後進站, link: 從第幾個連接走過去, credit: 誰（剛剛打中我） }
 */
const CFG = require('../shared/config.js');
const { weaponConfig } = require('../shared/weapons.js');

const IN = CFG.IN, DT = CFG.DT, FALL_W = weaponConfig.index.towerfall, BODY_W = weaponConfig.index.fallenbody, TRAIN_W = weaponConfig.index.lasttrain;
const MOVE = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT, WALK = MOVE | IN.SPRINT, TILE = 16;
const PH = { AWAY: 0, WARN: 1, STOP: 2, OPEN: 3, SHUT: 4, GO: 5 };

function install(Room, T) {
  const P = Room.prototype, { EPS, r1, r2 } = T;

  // ------------------------------------------------------------------ 開場、換地圖
  P.tkSetup = function () {
    const K = this.legacy ? null : this.map.tokyo || null;
    this.map.loose = false; this.tk = null; if (!K) return;
    this.tk = { K, ph: PH.AWAY, at: Infinity, arrive: Infinity, bodies: [], falls: 0, crushed: 0, rides: 0 };
    K.setTrain(this.map, 0);
  };
  P.tkStart = function (now) { const S = this.tk; if (!S) return; S.bodies = []; this.tkPhase(PH.AWAY); S.arrive = now + S.K.train.every; S.at = S.arrive - S.K.train.warn; };
  P.tkPhase = function (ph) { this.tk.ph = ph; this.tk.K.setTrain(this.map, ph); };
  // 一定站在踩得到的地方：f 裡面把半空當成牆
  P.firm = function (f) { const m = this.map, was = m.loose; if (!was) return f(); m.loose = false; try { return f(); } finally { m.loose = was; } };
  // 沒有造成傷害的拉扯、推開也算「打中他」
  P.tkMark = function (v, a) { if (this.tk && a && a !== v && !this.ally(a, v)) v.lhit = { o: a.id, osid: a.sid, t: this.time }; };
  P.tkCredit = function (v, now) {
    const h = v.lhit; if (!h || now - h.t > this.tk.K.fall.credit + EPS) return null;
    const a = this.byId.get(h.o); return a && a.sid === h.osid && !a.gone && a !== v && !this.ally(a, v) ? a : null;
  };
  // 移動輸入：在車上只能走路
  P.tkGate = function (p, bits) { return this.tkSafe(p) ? bits & WALK : bits; };
  // 軌道上的碎石走不快
  P.tkMove = function (p) { return this.tk.ph <= PH.WARN && this.tk.K.onTrack(p.x, p.y) ? this.tk.K.train.slow : 1; };
  P.tkSafe = function (p) { return !!p.tkr || (this.tk.ph >= PH.STOP && this.tk.K.onTrack(p.x, p.y)); };

  // ------------------------------------------------------------------ 每個 tick 的最後（所有位移都算完了）
  P.tkTick = function (now) {
    const S = this.tk; this.map.loose = false; if (!S) return;
    this.tkTrain(now);
    for (const p of [...this.players.values()]) {
      if (!p.alive || p.gone) continue;
      if (p.tkr) { p.wuUntil = Math.max(p.wuUntil, now + 0.1); if (now >= p.tkr.until - EPS) this.tkLeave(p, now); continue; }
      if (this.tkSafe(p)) { this.tkBoard(p, now); continue; }
      p.tkb = 0;
      if (p.air || p.grabbedBy || p.pin || p.orb || p.fur) continue;      // 在空中、位置由別人決定：等結束那一刻再看
      if (this.map.sunk(p.x, p.y) > (p.lw ? this.wyrmLip(p, S.K.fall.lip) : S.K.fall.lip)) { this.tkFall(p, now); continue; }      // V0.63：拖著長身體的離邊緣很近就滑下去
      this.tkHop(p, now);
    }
    for (let i = S.bodies.length - 1; i >= 0; i--) if (now >= S.bodies[i].at - EPS) this.tkLand(S.bodies.splice(i, 1)[0], now);
  };

  // ------------------------------------------------------------------ 掉下去
  P.tkBack = function (p, x, y) { const s = this.freeSpot(x, y, this.walkR(p) + 0.5); p.x = s.x; p.y = s.y; p.kvx = 0; p.kvy = 0; p.dash = null; p.skid = null; p.hFrom = this.tick; this.events.push(['tkb', p.id, r1(p.x), r1(p.y)]); };
  // 有沒有東西救得了他：Boss、god、金線。救得了就放回 (x, y) 附近
  P.tkSaved = function (p, now, x, y) {
    if (!p.bo && !p.god) { if (!p.tied || !this.fateSave(p, now)) return false; p.hp = 1; }
    if (p.fs) this.endGrab(p, 2);
    this.tkBack(p, x, y); return true;
  };
  P.tkFall = function (p, now) {
    const S = this.tk, F = S.K.fall, x = p.x, y = p.y;
    if (this.tkSaved(p, now, x, y)) return;
    const a = this.tkCredit(p, now), g = this.freeSpot(F.gx + (x - F.tx) * F.k, F.gy + (y - F.ty) * F.k, 10), npc = !!p.zb;
    S.falls++;
    this.events.push(['tkd', p.id, r1(x), r1(y), r1(g.x), r1(g.y), F.land, a ? a.id : 0]);
    S.bodies.push({ id: p.id, x: g.x, y: g.y, at: now + F.land, npc, o: a ? a.id : 0, osid: a ? a.sid : '' });
    this.kill(p, a, { w: FALL_W, dir: Math.atan2(y - F.ty, x - F.tx), sure: true, fell: true });
  };
  P.tkLand = function (b, now) {
    const F = this.tk.K.fall, by = this.byId.get(b.o), a = by && by.sid === b.osid ? by : null; let n = 0;
    const ev = ['tkl', b.id, r1(b.x), r1(b.y), 0]; this.events.push(ev);
    for (const q of [...this.players.values()]) {
      if (!q.alive || q.gone || q.air || q.id === b.id) continue; const dx = q.x - b.x, dy = q.y - b.y, d = Math.hypot(dx, dy); if (d > F.bodyR + CFG.HIT_R) continue;
      const res = this.damage(q, null, F.bodyDamage, { w: BODY_W, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, x: q.x, y: q.y, nocrit: true, nobonus: true, by: a && a !== q && !this.ally(a, q) ? a : null, kind: 'explosion', kb: 90, stun: 0 });
      if (res !== 3) n++;
    }
    ev[4] = n;
    if (!b.npc) { this.corpses.push({ id: b.id, x: Math.round(b.x), y: Math.round(b.y), t: now }); this.tkDrop(b.x, b.y); }
  };

  // ------------------------------------------------------------------ 樓層連接
  // 剛過來的人，要「換過按鍵（或過了 3 秒）而且離開踏板」才會再觸發——一直按著同一個方向不會來來回回
  P.tkHop = function (p, now) {
    const K = this.tk.K, h = p.tkh || (p.tkh = { lock: false, t: 0, b: 0, turn: false, i: -1, at: 0 }), l = K.linkAt(p.x, p.y), mv = p.bits & MOVE;
    if (h.lock) { if (!h.turn && (mv !== h.b || now - h.t > 3)) h.turn = true; if (h.turn && !l) h.lock = false; else return; }
    if (!l) { h.i = -1; return; }
    if (p.fs || p.dash || p.seq || p.lf || now < p.stunUntil) return;
    if (l.wait) { if (h.i !== l.i) { h.i = l.i; h.at = now + l.wait; } if (now < h.at - EPS) return; }
    const o = K.links[l.to]; h.lock = true; h.turn = false; h.t = now; h.b = mv; h.i = -1;
    this.tkMoveTo(p, o.land.x, o.land.y, l.i);
  };
  P.tkMoveTo = function (p, x, y, why) {
    const x0 = p.x, y0 = p.y; let s = null;
    for (let i = 0; i < 9 && !s; i++) {                        // 同時過來的人不要疊在一起
      const a = i * 2.4 + p.id, d = i ? 6 + i : 0, q = this.freeSpot(x + Math.cos(a) * d, y + Math.sin(a) * d, this.walkR(p) + 1); let ok = !this.tk.K.linkAt(q.x, q.y);
      for (const o of this.players.values()) if (o !== p && o.alive && Math.hypot(o.x - q.x, o.y - q.y) < 9) ok = false;
      if (ok) s = q;
    }
    s = s || this.freeSpot(x, y, this.walkR(p) + 1);
    if (p.focus) this.endFocus(p, 0); if (p.link) this.unlink(p); if (p.mz || p.mc) this.hexBreak(p, this.time);
    p.x = s.x; p.y = s.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.tick; p.hopN = (p.hopN || 0) + 1;
    if (p.sh && p.sh.up) { p.sh.x = p.x; p.sh.y = p.y; p.sh.hold = 0; }
    this.events.push(['tkh', p.id, r1(x0), r1(y0), r1(p.x), r1(p.y), why]);
  };

  // ------------------------------------------------------------------ 末班電車
  P.tkTrain = function (now) {
    const S = this.tk, C = S.K.train; if (this.match.state !== 1 || now < S.at - EPS) return;
    if (S.ph === PH.AWAY) { this.tkPhase(PH.WARN); S.at = S.arrive; }
    else if (S.ph === PH.WARN) { this.tkArrive(now); S.at = now + C.gap; }
    else if (S.ph === PH.STOP) { this.tkPhase(PH.OPEN); S.at = now + C.open; }
    else if (S.ph === PH.OPEN) { this.tkPhase(PH.SHUT); S.at = now + C.shut; }
    else if (S.ph === PH.SHUT) { this.tkDepart(now); this.tkPhase(PH.GO); S.at = now + C.clear; }
    else { this.tkPhase(PH.AWAY); S.arrive += C.every; if (S.arrive < now + C.warn) S.arrive = now + C.every; S.at = S.arrive - C.warn; }
  };
  const side = (K, y) => (y < (K.train.y0 + K.train.y1 + 1) * TILE / 2 ? K.train.y0 * TILE - 11 : (K.train.y1 + 1) * TILE + 11);
  P.tkArrive = function (now) {
    const S = this.tk, K = S.K, hit = [];
    for (const p of this.players.values()) if (p.alive && !p.gone && !p.air && !p.tkr && (K.onTrack(p.x, p.y) || (p.lw && this.wyrmOnTrack(p, K)))) hit.push(p);      // V0.63：身體的任何一節還在軌道上也算
    for (const p of hit) {
      if (!p.alive || this.tkSaved(p, now, p.x, side(K, p.y))) continue;
      S.crushed++; this.kill(p, this.tkCredit(p, now), { w: TRAIN_W, dir: 0, sure: true });
    }
    this.tkPhase(PH.STOP);
    // 站在月台邊、身體碰到車身的人：推回月台上
    for (const q of this.players.values()) if (q.alive && !q.gone && !q.air && !(q.eq && q.eq.phase) && this.map.circleBlocked(q.x, q.y, this.walkR(q))) { const s = this.map.resolveCircle(q.x, q.y, this.walkR(q), { x: 0, y: 0 }); q.x = s.x; q.y = s.y; q.hFrom = this.tick; }
  };
  // 踏進車廂：手上的事全部放下
  P.tkBoard = function (p, now) {
    p.wuUntil = Math.max(p.wuUntil, now + 0.1); p.kvx = 0; p.kvy = 0; if (p.tkb) return; p.tkb = 1;
    if (p.air || p.grabbedBy || p.pin) { p.tkb = 0; return; }
    if (p.fs) this.endGrab(p, 2); this.interrupt(p, now); if (p.bn) p.bn.until = now; p.swing = null; p.reloadEnd = 0; p.blocking = false; p.bits &= WALK;
  };
  P.tkDepart = function (now) {
    const S = this.tk, K = S.K, C = K.train, ex = K.links.filter(l => l.f === 0 && K.links[l.to].f === 1);
    for (const p of [...this.players.values()]) {
      if (!p.alive || p.gone || p.tkr || !K.onTrack(p.x, p.y)) continue;
      if (p.air) p.air = null; if (p.grabbedBy) { const a = this.byId.get(p.grabbedBy); if (a && a.fs) this.endGrab(a, 1); p.grabbedBy = 0; }
      this.tkBoard(p, now); S.rides++;
      p.tkr = { until: now + C.ride, to: ex[Math.floor(Math.random() * ex.length)] };
      const x0 = p.x, y0 = p.y; p.x += C.dx; p.hFrom = this.tick; p.hopN = (p.hopN || 0) + 1; if (p.sh && p.sh.up) { p.sh.x = p.x; p.sh.y = p.y; }
      this.events.push(['tkh', p.id, r1(x0), r1(y0), r1(p.x), r1(p.y), -1]);
    }
  };
  P.tkLeave = function (p, now) { const l = p.tkr.to; p.tkr = null; p.wuUntil = now; p.tkh = { lock: true, t: now, b: p.bits & MOVE, turn: false, i: -1, at: 0 }; this.tkMoveTo(p, l.land.x, l.land.y, -2); };

  // ------------------------------------------------------------------ 補給、送給畫面的
  P.tkRich = function (p, i) {
    const s = this.map.supplies[i], R = this.tk.K.rich; if (this.tk.K.floorAt(s.x, s.y) !== 2) return null;
    if (!(p.pm && p.pm.noArmor)) { const cap = Math.round(this.scaleCap(p) * (p.pm ? p.pm.armorMult : 1)); if (p.armor < cap) p.armor = Math.min(cap, p.armor + this.scaleGain(p, R.armor)); }
    return R;
  };
  P.tkClear = function (p) { p.tkr = null; p.tkh = null; p.tkb = 0; p.lhit = null; };
  P.tkSnap = function (p, msg, now) { const S = this.tk; msg.tk = [S.ph, S.at === Infinity ? 99 : r2(Math.max(0, S.at - now)), S.arrive === Infinity ? 99 : r1(Math.max(0, S.arrive - now))]; if (p.tkr) msg.me.tr = r2(Math.max(0, p.tkr.until - now)); };
  P.tkSees = function (p, e) { return e[0] !== 'tkh' || e[1] === p.id || this.near(p, e[2], e[3], CFG.EVENT_RANGE) || this.near(p, e[4], e[5], CFG.EVENT_RANGE); };

  P.debugTokyo = function (p, d) {
    const S = this.tk, now = this.time; if (!S) return;
    if (Number.isInteger(d.ph)) this.tkPhase(d.ph); if (Number.isFinite(d.at)) S.at = now + d.at;
    if (Number.isFinite(d.next)) { this.tkPhase(PH.AWAY); S.arrive = now + d.next; S.at = S.arrive - S.K.train.warn; }
    if (Number.isInteger(d.link) && S.K.links[d.link]) { const l = S.K.links[d.link]; p.x = l.cx; p.y = l.cy; p.hFrom = this.tick; p.tkh = null; }
    if (d.credit !== undefined) { const a = this.byId.get(d.credit); if (a) p.lhit = { o: a.id, osid: a.sid, t: now - (d.ago || 0) }; }
  };
  P.debugTokyoState = function (p) { const S = this.tk; return S ? { tk: { ph: S.ph, left: S.at - this.time, next: S.arrive - this.time, falls: S.falls, crushed: S.crushed, rides: S.rides, bodies: S.bodies.length, floor: S.K.floorAt(p.x, p.y), ride: p.tkr ? p.tkr.until - this.time : 0, safe: this.tkSafe(p), sunk: this.map.sunk(p.x, p.y) } } : {}; };
}

module.exports = { install, PH };
