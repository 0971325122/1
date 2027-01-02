'use strict';
/*
 * PIXEL ARENA V0.73 - 戰壕這張地圖才有的規則（伺服器權威，連線版和單機模式都用這一份）：迫擊炮、重機槍、鐵絲網、彈坑
 *
 * 只看地圖資料的 trench（shared/trench.js，數字都在那裡），不看地圖 id。這個檔案是 server/room.js 的延伸：install(Room, 工具)。
 * room.js 在固定的地方呼叫它們（找「V0.73」）。別的地圖 this.tw 是 null，全部跳過。
 *
 * ── 地形 ────────────────────────────────────────────────
 *   map.war（shared/trench.js 的 makeWar）：彈坑的清單、鐵絲網。走得慢的部分寫在 map.stepPlayer 裡（伺服器和移動預測用同一份），這裡只管受傷。
 *   離地漂浮的人（phase）、車輛、在空中的人不受鐵絲網和坑緣影響；Boss 也不會被鐵絲網傷到。
 *   蹲在彈坑裡的人，坑外的人射來的子彈（kind 'bullet'）傷害打折（twCover）；同一個坑裡、貼在坑邊以外的近戰、爆炸照常。
 * ── 迫擊炮 ──────────────────────────────────────────────
 *   開打後 first 秒第一發落地，之後每 every 秒一次；每一次 shells 發、last 秒內落完，其中 inTrench 發落在第一、二道戰壕裡，其餘在無人區。
 *   每一發落地前 warn 秒送出紅圈（tww）。落點不會在第三道戰壕（出生點）附近，也不會在牆、坦克裡面。
 *   傷害算「爆炸」（kind 'explosion'），攻擊者是空的；牆和坦克擋得住（和手榴彈一樣看得到才炸得到）。擊殺算 credit 秒內最後打中他的人（p.lhit，和東京共用）。
 * ── 重機槍 this.tw.guns ─────────────────────────────────────
 *   g = { K 位置, by 誰（0 = 沒有人）, sid, heat 0～1, hot 過熱到什麼時候（0 = 沒有）, next 下一發, aim 槍口朝哪, fire 這一刻有沒有在打 }；玩家身上 p.mg = 第幾挺 + 1（0 = 沒有）、p.mgF = 按著開火
 *   上槍的人：按鍵全部收掉（twGate，只留開火），所以不能走、不能放技能、不能丟東西；準心夾在射界裡（twAim）。
 *   下槍：再按 F；被暈眩、抓住、釘住、魅惑、掀到空中；被推離位置 push px 以上；倒下、離開。
 *   子彈走一般的子彈（WEAPONS 的 heavymg），但是不吃「每次攻擊多幾點」、不暴擊、不疊層數（twShot）——一秒二十發，每一發都疊就失控了。
 *   防盾：正面 shield 度以內射來的子彈完全擋下（twShield）；近戰、爆炸、法術範圍擋不住，無視盾牌的攻擊也擋不住。
 *   「不能用槍」的模式（近戰競技）機槍封起來。喪屍、Boss、召喚物、騎著馬或開著車的人不能用。
 * ── 事件（tw 開頭的全場都收到）──────────────────────────────────
 *   ['twb', 幾秒後第一發落地]     炮擊要來了（落地前 5 秒）      ['tww', x, y, 幾秒後落地, 第幾發]     紅圈      ['twx', x, y, 打到幾人, 新彈坑的半徑（0 = 沒有）]     落地
 *   ['twg', 玩家, 第幾挺, 1 上槍／0 下槍]                  ['twh', 第幾挺, 1 過熱／0 冷卻好了]
 * 快照：
 *   msg.tw  [還有幾秒下一次炮擊（-1 = 沒有在計時）, [誰, 熱度 0～100, 過熱還剩幾秒, 槍口的角度], …]     每一次都送
 *   msg.tc  [從第幾個開始, x, y, 半徑, x, y, 半徑…]     這一局炸出來的彈坑：有新的才送（中途加入的人一次收到全部）
 * 測試指令（PA_TEST_HOOKS）：trench { next: 幾秒後落第一發, shell: { x, y, at }, mount: 第幾挺（馬上上槍）, off, heat: 0～1, hot: 幾秒, crater: { x, y, r }, credit: 誰 }
 */
const CFG = require('../shared/config.js');
const { weaponConfig, WEAPONS } = require('../shared/weapons.js');

const IN = CFG.IN, DT = CFG.DT, T = 16, D2R = Math.PI / 180;
const GUN_W = weaponConfig.index.heavymg, SHELL_W = weaponConfig.index.mortar, WIRE_W = weaponConfig.index.barbwire;
const ALARM = 5;                         // 落地前幾秒發警報
const WIRE_TICK = 1 / 3;                 // 鐵絲網每隔幾秒傷一次
// 機槍的子彈打中人的時候多帶的規則（server/room.js 的 updateBullets 併進 damage 的 o）
const SHOT = { nobonus: true, nocrit: true, nocombo: true, noburn: true, nodoom: true, notoy: true, wither: 0, nails: 0 };

function install(Room, tools) {
  const P = Room.prototype, { EPS, r1, r2, angDiff } = tools;

  // ------------------------------------------------------------------ 開場、換地圖
  P.twSetup = function () {
    const K = this.legacy ? null : this.map.trench || null; this.tw = null;
    for (const p of this.players.values()) { p.mg = 0; p.twN = 0; }
    if (!K) return;
    this.map.war.cut(this.map.war.base);
    this.tw = { K, next: Infinity, told: false, shells: [], seq: 0, fired: 0, killed: 0,
      guns: K.guns.map((g) => ({ K: g, by: 0, sid: '', heat: 0, hot: 0, next: 0, aim: g.face, fire: false, shots: 0 })) };
  };
  P.twStart = function (now) { const S = this.tw; if (!S) return; S.next = now + S.K.mortar.first; S.told = false; S.shells = []; };

  // ------------------------------------------------------------------ 每個 tick 的最後（所有位移都算完了）
  P.twTick = function (now) {
    const S = this.tw; if (!S) return; const M = S.K.mortar;
    if (this.match.state === 1) {
      if (!S.told && now >= S.next - ALARM - EPS) { S.told = true; this.events.push(['twb', r1(Math.max(0, S.next - now))]); }
      if (now >= S.next - M.warn - EPS) { this.twBarrage(S.next); S.next += M.every; S.told = false; }
    }
    for (let i = S.shells.length - 1; i >= 0; i--) {
      const s = S.shells[i];
      if (!s.told && now >= s.at - M.warn - EPS) { s.told = true; this.events.push(['tww', s.x, s.y, r2(Math.max(0, s.at - now)), s.id]); }
      if (now >= s.at - EPS) { S.shells.splice(i, 1); this.twLand(s, now); }
    }
    for (let i = 0; i < S.guns.length; i++) this.twGun(S.guns[i], i, now);
    const W = this.map.war;
    for (const p of [...this.players.values()]) {                                  // 鐵絲網
      if (!p.alive || p.gone || p.air || p.bo || p.car || (p.eq && p.eq.phase) || !W.wired(p.x, p.y)) continue;
      if (now < p.invulnUntil || now < p.wuUntil) continue;
      if (!(p.wirT > now - WIRE_TICK * 2)) { p.wirT = now + WIRE_TICK; continue; }      // 剛踩進來：過一小段才開始扎
      if (now < p.wirT - EPS) continue;
      p.wirT += WIRE_TICK;
      this.damage(p, null, S.K.wire.dps * WIRE_TICK, { kind: 'skill', w: WIRE_W, dir: p.aim + Math.PI, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true, nobonus: true, pure: true, noflinch: true, nocombo: true, by: this.twCredit(p, now) });
    }
  };

  // ------------------------------------------------------------------ 迫擊炮
  // 排好這一次的每一發：at = 第一發什麼時候落地
  P.twBarrage = function (at) {
    const S = this.tw, M = S.K.mortar, n = M.shells, step = M.last / n, spots = [];
    for (let i = 0; i < n; i++) { const s = this.twSpot(i < M.inTrench, spots); if (s) spots.push(s); }
    for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), q = spots[i]; spots[i] = spots[j]; spots[j] = q; }      // 落的先後打散
    spots.forEach((s, i) => { s.at = at + (i ? i * step + Math.random() * step * 0.9 : 0); s.id = ++S.seq; s.told = false; S.shells.push(s); });
  };
  P.twSpot = function (inside, had) {
    const S = this.tw, M = S.K.mortar, map = this.map, W = map.war, N = S.K.nml; let best = null, bs = -1;
    for (let i = 0; i < 60; i++) {
      let x, y;
      if (inside) { const L = S.K.lines[Math.random() < 0.6 ? 0 : 1]; x = (L.x0 + Math.random() * (L.x1 - L.x0 + 1)) * T; if (Math.random() < 0.5) x = map.PW - x; }
      else x = (N.x0 + 0.6 + Math.random() * (N.x1 - N.x0 - 0.2)) * T;
      y = (2 + Math.random() * (map.H - 4)) * T;
      const b = W.band(x, y); if (inside ? b !== 0 && b !== 1 : b >= 0) continue;
      if (map.circleBlocked(x, y, 7) || map.spawns.some((s) => Math.hypot(s.x - x, s.y - y) < M.near)) continue;
      let d = 90; for (const o of had) d = Math.min(d, Math.hypot(o.x - x, o.y - y));      // 散開：離這一次的其他落點越遠越好，夠遠就用
      if (d > bs) { bs = d; best = { x: Math.round(x), y: Math.round(y) }; } if (d >= 70) break;
    }
    return best;
  };
  P.twCredit = function (v, now) {
    const h = v.lhit; if (!h || now - h.t > this.tw.K.mortar.credit + EPS) return null;
    const a = this.byId.get(h.o); return a && a.sid === h.osid && !a.gone && a !== v && !this.ally(a, v) ? a : null;
  };
  P.twLand = function (s, now) {
    const S = this.tw, M = S.K.mortar, W = this.map.war; let n = 0; S.fired++;
    const ev = ['twx', s.x, s.y, 0, 0]; this.events.push(ev);
    for (const q of [...this.players.values()]) {
      if (!q.alive || q.gone || q.air) continue;                                  // 滯空中的人炸不到（和手榴彈一樣）
      const d = this.distTo(q, s.x, s.y); if (d > M.r || !this.losTo(s.x, s.y, q)) continue;
      const k = d / M.r, dir = d > 0.5 ? Math.atan2(q.y - s.y, q.x - s.x) : Math.random() * Math.PI * 2;
      const res = this.damage(q, null, M.max + (M.min - M.max) * k, { kind: 'explosion', w: SHELL_W, dir, kb: M.knock * (1 - 0.6 * k), stun: 0, x: q.x, y: q.y, nocrit: true, nobonus: true, by: this.twCredit(q, now) });
      if (res !== 3) n++; if (!q.alive) S.killed++;
    }
    this.aoeShades(null, s.x, s.y, M.r, (M.max + M.min) / 2, true);                // 陰影、煙囪這些打得碎的東西
    // 新的彈坑：幾乎落在原本的坑中間就不再多一個
    let near = 1e9; for (const o of W.list) near = Math.min(near, Math.hypot(o[0] - s.x, o[1] - s.y));
    if (near >= 14) { const r = Math.round(M.pit[0] + Math.random() * (M.pit[1] - M.pit[0]) - (W.band(s.x, s.y) >= 0 ? 4 : 0)); W.add(s.x, s.y, r); ev[4] = r; }
    ev[3] = n;
  };

  // ------------------------------------------------------------------ 彈坑：damage() 問的
  P.twCover = function (v, a) {
    const W = this.map.war, n = W.pitAt(v.x, v.y); if (n < 0) return 1;
    const o = W.list[n]; return Math.hypot(a.x - o[0], a.y - o[1]) < o[2] + 8 ? 1 : this.tw.K.crater.cover;
  };

  // ------------------------------------------------------------------ 重機槍
  P.twAllowed = function (p) { return this.mode.guns !== false && !p.zb && !p.bo && !p.car && !p.ride && !p.od && !p.blw && !p.bag.length && !(this.sides && this.sides.laden(p)); };
  // F 鍵。回傳 true = 處理掉了
  P.twUse = function (p) {
    if (!this.twAllowed(p)) return false; const S = this.tw, R = S.K.gun.reach;
    let b = -1, bd = R; S.guns.forEach((g, i) => { const d = Math.hypot(g.K.sx - p.x, g.K.sy - p.y); if (!g.by && d <= bd && this.map.lineOfSight(p.x, p.y, g.K.sx, g.K.sy)) { bd = d; b = i; } });
    if (b < 0) return false;
    this.twOn(p, b); return true;
  };
  P.twOn = function (p, i) {
    const g = this.tw.guns[i]; if (g.by) return;
    this.exposeSkin(p, 1);                               // 偽裝的人一上槍就露餡
    if (p.focus) this.endFocus(p, 0);
    g.by = p.id; g.sid = p.sid; g.fire = false; p.mg = i + 1; p.mgF = false; p.swing = null; p.reloadEnd = 0; p.blocking = false; p.bits = 0; p.kvx = 0; p.kvy = 0; p.firePressT = -1;
    p.x = g.K.sx; p.y = g.K.sy; p.hFrom = this.tick; this.twAim(p);
    this.events.push(['twg', p.id, i, 1]);
  };
  P.twOff = function (p) {
    const i = p.mg - 1; p.mg = 0; p.mgF = false; if (i < 0 || !this.tw) return; const g = this.tw.guns[i];
    if (g && g.by === p.id) { g.by = 0; g.sid = ''; g.fire = false; this.events.push(['twg', p.id, i, 0]); }
  };
  // 輸入：只留開火（其他的鍵通通沒有作用）
  P.twGate = function (p, bits) { if (!p.mg) return bits; p.mgF = (bits & IN.FIRE) !== 0; return 0; };
  P.twAim = function (p) { const g = this.tw.guns[p.mg - 1], h = this.tw.K.gun.arc * D2R / 2, d = Math.max(-h, Math.min(h, angDiff(p.aim, g.K.face))); p.aim = angDiff(g.K.face + d, 0); g.aim = p.aim; };
  P.twHeld = function (p, now) { return now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.nl || p.air || p.dash || p.fs || p.skid || p.lft || p.pn || p.orb || p.xh; };
  P.twGun = function (g, i, now) {
    const K = this.tw.K.gun, p = g.by ? this.byId.get(g.by) : null; let fire = false;
    if (g.hot && now >= g.hot - EPS) { g.hot = 0; g.heat = 0; this.events.push(['twh', i, 0]); }
    if (g.by && (!p || p.sid !== g.sid || p.gone || !p.alive || p.mg !== i + 1)) { if (p && p.mg === i + 1) this.twOff(p); g.by = 0; g.sid = ''; }
    else if (p) {
      if (this.twHeld(p, now) || Math.hypot(p.x - g.K.sx, p.y - g.K.sy) > K.push) this.twOff(p);
      else {
        // 小小的推力（子彈）推不動：站回位置上；大的擊退照算，推遠了上面那一行就下槍
        if (Math.hypot(p.kvx, p.kvy) < 90) { p.kvx = 0; p.kvy = 0; p.x = g.K.sx; p.y = g.K.sy; }
        fire = p.mgF && !g.hot && this.match.state !== 2;
      }
    }
    if (fire) {
      if (g.next < now - DT) g.next = now;
      for (let n = 0; n < 2 && now >= g.next - EPS; n++) { this.twShot(p, g); g.next += 1 / K.rate; }
      g.heat = Math.min(1, g.heat + DT / K.heat);
      if (p.invulnUntil > now) p.invulnUntil = now;
      if (g.heat >= 1 - EPS) { g.heat = 1; g.hot = now + K.cool; fire = false; this.events.push(['twh', i, 1]); }
    } else if (!g.hot) g.heat = Math.max(0, g.heat - DT / K.rest);
    g.fire = fire;
  };
  P.twShot = function (p, g) {
    const K = this.tw.K.gun, w = WEAPONS[GUN_W], ang = g.aim + (Math.random() - 0.5) * K.spread * D2R, id = this.nextBulletId++; if (this.nextBulletId > 60000) this.nextBulletId = 1;
    const x = g.K.mx, y = g.K.y; g.shots++;
    this.bullets.push({ id, o: p.id, osid: p.sid, w: GUN_W, x, y, vx: Math.cos(ang) * w.bulletSpeed, vy: Math.sin(ang) * w.bulletSpeed, ang, dist: 0, max: w.range, shot: ++p.shotSeq, rw: this.rewindTicks(p), mt: 0, crit: false, more: SHOT });
    this.events.push(['shot', p.id, GUN_W, r1(x), r1(y), [id, Math.round(ang * 1000) / 1000], 0]);
  };
  // damage()：防盾擋不擋得住這一發
  P.twShield = function (v, a, o) {
    if (o.kind !== 'bullet' || o.pierce || (a && a.chr.pierce && a.chr.pierce.shield)) return false;
    const g = this.tw.guns[v.mg - 1]; if (!g || Math.abs(angDiff(o.dir + Math.PI, g.aim)) > this.tw.K.gun.shield * D2R / 2) return false;
    this.events.push(['hit', v.id, a ? a.id : 0, 0, Math.round(o.x), Math.round(o.y), r2(o.dir), o.w, 2, v.hp, 0, a ? a.combo : 0, 0, 0]);
    return true;
  };

  // ------------------------------------------------------------------ 補給、送給畫面的
  P.twRich = function (p, i) {
    const R = this.tw.K.rich; if (i !== R.i) return null;
    if (!p.chr.noArmor && !(p.pm && p.pm.noArmor)) { const cap = Math.round(this.scaleCap(p) * (p.pm ? p.pm.armorMult : 1)); if (p.armor < cap) p.armor = Math.min(cap, p.armor + this.scaleGain(p, R.armor)); }
    return R;
  };
  P.twSnap = function (p, msg, now) {
    const S = this.tw, W = this.map.war;
    msg.tw = S.msg && S.msgT === this.tick ? S.msg : (S.msgT = this.tick, S.msg = [S.next === Infinity ? -1 : r1(Math.max(0, S.next - now))].concat(S.guns.map((g) => [g.by, Math.round(g.heat * 100), g.hot ? r1(Math.max(0, g.hot - now)) : 0, r2(g.aim)])));
    const from = Math.max(W.base, p.twN || 0);
    if (W.list.length > from) { msg.tc = [from]; for (let i = from; i < W.list.length; i++) msg.tc.push(W.list[i][0], W.list[i][1], W.list[i][2]); }
    p.twN = W.list.length;
  };

  P.debugTrench = function (p, d) {
    const S = this.tw, now = this.time; if (!S) return;
    if (Number.isFinite(d.next)) { S.next = now + d.next; S.told = false; S.shells = []; }
    if (d.shell) S.shells.push({ x: d.shell.x, y: d.shell.y, at: now + (d.shell.at || 0), id: ++S.seq, told: false });
    if (Number.isInteger(d.mount) && S.guns[d.mount]) { p.x = S.guns[d.mount].K.sx; p.y = S.guns[d.mount].K.sy; this.twOn(p, d.mount); }
    if (d.off) this.twOff(p);
    const g = S.guns[Number.isInteger(d.gun) ? d.gun : Math.max(0, p.mg - 1)];
    if (Number.isFinite(d.heat)) g.heat = d.heat; if (Number.isFinite(d.hot)) g.hot = now + d.hot;
    if (d.crater) this.map.war.add(d.crater.x, d.crater.y, d.crater.r || 20);
    if (d.credit !== undefined) { const a = this.byId.get(d.credit); if (a) p.lhit = { o: a.id, osid: a.sid, t: now - (d.ago || 0) }; }
  };
  P.debugTrenchState = function (p) {
    const S = this.tw; if (!S) return {}; const W = this.map.war;
    return { mg: p.mg, tw: { next: S.next - this.time, shells: S.shells.map((s) => [s.x, s.y, s.at - this.time]), fired: S.fired, killed: S.killed, craters: W.list.length, pit: W.pitAt(p.x, p.y), wired: W.wired(p.x, p.y), band: W.band(p.x, p.y),
      guns: S.guns.map((g) => ({ by: g.by, heat: g.heat, hot: g.hot ? g.hot - this.time : 0, aim: g.aim, shots: g.shots })) } };
  };
}

module.exports = { install, GUN_W, SHELL_W, WIRE_W, ALARM };
