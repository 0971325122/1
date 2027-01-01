'use strict';
/*
 * PIXEL ARENA V0.54 - 歌劇院這張地圖才有的規則（伺服器權威，連線版和單機模式都用這一份）：大水晶燈、半邊面具
 *
 * 只看地圖資料的 opera（shared/opera.js，數字都在那裡），不看地圖 id。這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到
 * Room.prototype 上，room.js 和幾個會飛的技能在固定的地方呼叫它們（找「V0.54」）。別的地圖 this.lamp 是 null，全部跳過。
 *
 * ── 大水晶燈 ───────────────────────────────────────────────
 *   this.lamp = { K 地圖的 lamp, ph 階段, hp, at 下一個階段什麼時候, by 最後打中它的人 { o, osid }, wreck 殘骸留到什麼時候（0 = 沒有）, falls 掉過幾次, crushed 砸死幾人 }
 *   ph   0 掛著、1 正在掉、2 掉下來了（等新的）、3 新的正在降下來
 *   打得到它的只有遠程攻擊：子彈和各種會飛的法術每一發只算一次（飛過去照樣往前飛）、丟出去的投擲物飛過去算一次、爆炸和範圍法術蓋到它的中心就算。
 *   近戰（揮擊、衝刺、自己跳下來砸地、從地底砸上來的巨尾）打不到。
 *   砸下來的傷害用 o.raw（真實傷害：誰的減傷、護甲、面具、護盾、指揮台都不算，重生無敵照樣擋得住），擊殺用 o.by 記給最後打中它的人——
 *   攻擊者那一格是空的，所以不會觸發任何人「造成傷害」的被動（血宴、吸血…），但打死人照樣算他的擊殺。砸死自己或隊友：不算任何人的。
 *   殘骸是地圖裡平常不在的「門」（wreck0、wreck1）：掉下來關上就擋人擋子彈。所以每個房間要有自己的一份地圖（MAPS.room）。
 * ── 半邊面具（p.lar = 特殊護甲還剩多少；任何角色）──────────────────────
 *   地上的面具是一般的地面物品（this.items，kind 6），什麼時候出現記在 this.lars { at: [下一個什麼時候…], last 上一次在哪 }。
 *   受傷先扣它、全額吸收，扣完才輪到魅影自己的面具、護甲、生命。固定傷害（pure）、無視護甲的攻擊、直接處決不會消耗它，直接扣生命。
 *   還有剩的時候敵人看不到他的狀態：larVeil(觀看者, 封包) 在 broadcast() 送出去之前最後一步把那些資料換掉或拿掉。
 *   之後加新的狀態、事件、清單，只要看得出某個人的生命、護甲、增益、減益、層數、標記，就要看一下 HUSH 和 larVeil（test/v54-opera.js 有一項會抓漏）。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['lmh', 誰打的, 還剩多少]     打到水晶燈        ['lmf', 誰打的]     鏈條斷了，開始掉
 *   ['lmc', 算誰的, x, y, [直接砸中的人…], 濺射打到幾人]     落地        ['lmw']  殘骸清掉        ['lmn']  新的開始降下來        （lm 開頭的全場都收到）
 *   ['hfg', 玩家, 1 = 是有自己面具的角色（合成一整張）]     戴上        ['hfh', 玩家, x, y]     面具擋下一次攻擊        ['hfb', 玩家, x, y]     碎了
 * 快照：
 *   msg.lm   [階段, 耐久, 這個階段還剩幾秒, 殘骸還剩幾秒]     有水晶燈的地圖每一次都送
 *   msg.lar  [[玩家, 1 = 你看不到他的狀態, 還剩多少（看不到的時候是 -1）], …]     有人戴著才送
 * 測試指令（PA_TEST_HOOKS）：opera { lamp: 耐久, drop: 1 馬上掉（by: 算誰的）, at: 幾秒後進下一個階段, mask: 自己戴上（幾點）, put: { x, y } 在那裡放一個面具, next: 幾秒後出現下一個 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const FL = CFG.FL, DT = CFG.DT, LAMP_W = weaponConfig.index.chandelier;
const PH = { UP: 0, FALL: 1, GONE: 2, LOWER: 3 };
const GRAZE = 12;                // 投擲物飛過去扣多少（爆炸另外算）
const MASK_KIND = 6;             // 地面物品的種類（server/room.js 的 KIND.mask）
// 看得到的動作：還戴著面具的時候照樣送（人在做什麼看得見）；其餘的旗標是狀態，不送
const SHOWN = FL.ALIVE | FL.BLOCK | FL.RELOAD | FL.CHARGE | FL.CHARGED | FL.MOVING | FL.SPRINT | FL.SWING | FL.SKILL_WINDUP | FL.SKILL_STRIKE | FL.GRAB | FL.DOWN | FL.DASH;
const LX_SHOWN = CHARS.lure.TOPPLE;      // 倒在地上看得到
/*
 * 會洩漏狀態的事件：哪幾格是「狀態被看出來的那個人」。[1] = 第 1 格的人。敵人戴著面具就整個不送
 * （兩個人都寫的：另一個人是我自己放出去的線、標記，也一樣看不到結果）
 */
const HUSH = {
  bf: [1], kh: [1], ov: [1], hv: [1], ud: [1], gd: [1], ob: [1], pv: [1], vw: [1], ry: [1], crv: [1], qbl: [1], vtr: [1], gwr: [1], mcl: [1], ohs: [1], ygs: [1], yts: [1], eat: [1], rc: [1], got: [1],
  mk: [1], mkx: [1], nm: [1], nmx: [1], sl: [1], gk: [1], mu: [1], fr: [1], dm: [1], abj: [1], chm: [1], chx: [1], fle: [1], bow: [1], dsr: [1], dsx: [1], env: [1, 2], lch: [1], la: [1], np: [1], fl: [1],
  jba: [1], jbx: [1], lws: [1], lwb: [1], lwg: [1], lwi: [1], lwv: [1], xn: [1], xc: [1], xi: [1], vma: [1], vml: [1], vmi: [1], vhy: [1], fbn: [1], fsv: [1], fmk: [2], tie: [2], tix: [2], utr: [2], utk: [2], obt: [2], qmb: [1], ygf: [1],
  Zq: [1],                                         // V0.65（利刃）：多了一行算式
  Atg: [1], Abo: [1]                             // V0.64（獵犬）：被標定、全速
};

function install(Room, T) {
  const P = Room.prototype;
  const { r1, r2 } = T;
  const who = (room, o) => { const p = o && room.byId.get(o.o); return p && p.sid === o.osid && !p.gone ? p : null; };

  // ------------------------------------------------------------------ 開場、換地圖
  // setupMap()：換到一張地圖（每一局都會叫）
  P.operaSetup = function () {
    const O = this.map.opera || null;
    this.lamp = null; this.lars = null;
    if (!O || this.legacy) return;
    this.lamp = { K: O.lamp, ph: PH.UP, hp: O.lamp.hp, at: 0, by: null, wreck: 0, falls: 0, crushed: 0 };
    this.wreckage(false);
    this.lars = { K: O.mask, at: [], last: -1 };
  };
  // startMatch()：開打了，面具從這一刻開始算
  P.operaStart = function (now) {
    const L = this.lars; if (!L) return;
    L.at = []; let t = now + L.K.first;
    for (let i = 0; i < L.K.max; i++) { L.at.push(t); t += this.larWait(); }
  };
  P.larWait = function () { const a = this.lars.K.again; return a[0] + Math.random() * (a[1] - a[0]); };
  P.wreckage = function (on) { for (const d of this.map.doors) if (d.type === 'wreck') this.map.setDoor(d.id, !on); };

  // ------------------------------------------------------------------ 每個 tick（結算畫面不跑）
  P.operaTick = function (now) {
    const L = this.lamp; if (!L) return; const K = L.K;
    if (L.wreck && now >= L.wreck) { L.wreck = 0; this.wreckage(false); this.events.push(['lmw']); }
    if (L.ph !== PH.UP && now >= L.at - T.EPS) {
      if (L.ph === PH.FALL) this.lampLand(now);
      else if (L.ph === PH.GONE) { L.ph = PH.LOWER; L.at = now + K.lower; this.events.push(['lmn']); }
      else { L.ph = PH.UP; L.hp = K.hp; L.by = null; }
    }
    const M = this.lars;
    if (M.at.length && this.match.state === 1) for (let i = M.at.length - 1; i >= 0; i--) if (now >= M.at[i] && this.larPlace()) M.at.splice(i, 1);
  };

  // ------------------------------------------------------------------ 打水晶燈
  P.lampHit = function (o, osid, dmg) {
    const L = this.lamp;
    if (!L || L.ph !== PH.UP || !(dmg > 0) || this.match.state === 2) return;
    L.hp = Math.max(0, L.hp - dmg); L.by = { o, osid };
    this.events.push(['lmh', o, Math.ceil(L.hp)]);
    if (L.hp > 0) return;
    L.ph = PH.FALL; L.at = this.time + L.K.fall;
    this.events.push(['lmf', o]);
  };
  // 從 (x0, y0) 飛到 (x1, y1) 的這一小段有沒有飛過它
  P.lampPass = function (x0, y0, x1, y1) {
    const L = this.lamp; if (!L || L.ph !== PH.UP) return false;
    const K = L.K, dx = x1 - x0, dy = y1 - y0, d2 = dx * dx + dy * dy, t = d2 > 0 ? Math.max(0, Math.min(1, ((K.x - x0) * dx + (K.y - y0) * dy) / d2)) : 0;
    return Math.hypot(x0 + dx * t - K.x, y0 + dy * t - K.y) <= K.r;
  };
  // 會飛的東西（子彈、血團、飛吻、飛戟、魔彈、投擲物）：b 上記著有沒有算過，一發只算一次
  P.lampFly = function (b, x0, y0, x1, y1, dmg) {
    if (b.lmp || !this.lampPass(x0, y0, x1, y1)) return;
    b.lmp = 1; this.lampHit(b.o, b.osid, dmg);
  };
  P.lampNade = function (g, x0, y0) { this.lampFly(g, x0, y0, g.x, g.y, GRAZE); };
  // 範圍法術、爆炸（aoeShades 叫的）：蓋到它的中心就算。walls = 牆擋得住
  P.lampBlast = function (a, x, y, r, dmg, walls) {
    const L = this.lamp; if (!L || L.ph !== PH.UP || !a) return;
    if (Math.hypot(L.K.x - x, L.K.y - y) > r + 4 || (walls && !this.map.lineOfSight(x, y, L.K.x, L.K.y))) return;
    this.lampHit(a.id, a.sid, dmg);
  };

  // 扇形的火（燎原烈火、烈焰）：燒到它的中心就算
  P.lampFan = function (a, x, y, ang, arc, range, dmg, walls) {
    const L = this.lamp; if (!L || L.ph !== PH.UP || !a) return false;
    const dx = L.K.x - x, dy = L.K.y - y, d = Math.hypot(dx, dy); let k = Math.abs(Math.atan2(dy, dx) - ang) % (Math.PI * 2); if (k > Math.PI) k = Math.PI * 2 - k;
    if (d > range + 4 || (d > L.K.r && k > arc * Math.PI / 360) || (walls && !this.map.lineOfSight(x, y, L.K.x, L.K.y))) return false;
    this.lampHit(a.id, a.sid, dmg); return true;
  };

  // ------------------------------------------------------------------ 落地
  // 牆擋得住碎玻璃（椅子這種矮的擋不住）
  P.wallBetween = function (x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4), g = this.map.tiles;
    for (let i = 1; i < n; i++) { const row = g[Math.floor((y0 + (y1 - y0) * i / n) / 16)], c = row && row[Math.floor((x0 + (x1 - x0) * i / n) / 16)]; if (c === undefined || c === '#' || c === 'X') return true; }
    return false;
  };
  P.lampLand = function (now) {
    const L = this.lamp, K = L.K, by = who(this, L.by), under = []; let n = 0;
    L.ph = PH.GONE; L.at = now + K.back; L.wreck = now + K.wreck; L.falls++;
    const ev = ['lmc', by ? by.id : 0, K.x, K.y, under, 0];
    this.events.push(ev);
    for (const q of [...this.players.values()]) {
      if (!q.alive || q.gone || q.air) continue;                 // 滯空中的人砸不到（和其他範圍傷害一樣）
      const c = this.closest(q, K.x, K.y), dx = c.x - K.x, dy = c.y - K.y, d = Math.hypot(dx, dy), dir = d > 0.5 ? Math.atan2(dy, dx) : 0;
      const o = { w: LAMP_W, dir, x: q.x, y: q.y, nocrit: true, nobonus: true, by: by && by !== q && !this.ally(by, q) ? by : null, kind: 'explosion', kb: 0, stun: 0 };
      if (d <= K.hitR) { under.push(q.id); this.damage(q, null, K.hitDamage, Object.assign(o, { raw: true, pure: true, pierce: true })); }
      else if (d <= K.splashR && !this.wallBetween(K.x, K.y, q.x, q.y)) { n++; o.kb = K.knock * (1 - 0.6 * d / K.splashR); this.damage(q, null, K.splashDamage, o); }
      else continue;
      if (!q.alive) L.crushed++;
    }
    ev[5] = n;
    if (by) this.lampBlastShades(by, K);
    this.wreckage(true);
    // 還站著的人不能卡在殘骸裡：推到旁邊
    for (const q of this.players.values()) if (q.alive && !q.gone && !(q.eq && q.eq.phase) && this.map.circleBlocked(q.x, q.y, this.walkR(q))) {
      const s = this.map.resolveCircle(q.x, q.y, this.walkR(q), { x: 0, y: 0 }); if (!this.map.circleBlocked(s.x, s.y, this.walkR(q) - 0.5)) { q.x = s.x; q.y = s.y; q.hFrom = this.tick; }
    }
  };
  // 陰影、煙囪這些打得碎的東西也會被砸到
  P.lampBlastShades = function (by, K) { this.aoeShades(by, K.x, K.y, K.splashR * 0.5, K.splashDamage, false); };

  // ------------------------------------------------------------------ 半邊面具
  P.larPlace = function () {
    const M = this.lars, S = M.K.spots, free = [];
    let on = 0; for (const it of this.items.values()) if (it.kind === MASK_KIND) on++;
    if (on >= M.K.max) return false;
    for (let i = 0; i < S.length; i++) {
      if (i === M.last) continue; const s = S[i]; let ok = true;
      for (const it of this.items.values()) if (it.kind === MASK_KIND && Math.hypot(it.x - s.x, it.y - s.y) < 200) ok = false;      // 兩個不會擠在同一區
      for (const q of this.players.values()) if (q.alive && !q.zb && Math.hypot(q.x - s.x, q.y - s.y) < 24) ok = false;              // 不會直接出現在人的腳下
      if (ok) free.push(i);
    }
    if (!free.length) return false;
    const i = free[Math.floor(Math.random() * free.length)]; M.last = i;
    this.larDrop(S[i].x, S[i].y);
    return true;
  };
  P.larDrop = function (x, y) {
    const id = this.nextItemId++; if (this.nextItemId > 60000) this.nextItemId = 100;
    this.items.set(id, { id, x, y, kind: MASK_KIND, sub: 0, mag: 0, res: 0, pt: null, until: Infinity });
    this.itVer++; return id;
  };
  // takeItem()：已經是滿的就不撿（留給別人）
  P.larTakeItem = function (p) {
    const M = this.lars; if (!M || p.zb || p.lar >= M.K.armor) return false;
    p.lar = M.K.armor;
    if (this.match.state === 1) M.at.push(this.time + this.larWait());
    this.events.push(['hfg', p.id, p.chr.mask ? 1 : 0]);
    return true;
  };
  // damage()：先扣它，全額吸收
  P.larTake = function (v, dmg) {
    const n = Math.min(v.lar, dmg); v.lar -= n;
    if (v.lar > 0) this.events.push(['hfh', v.id, Math.round(v.x), Math.round(v.y)]);
    else { v.lar = 0; this.events.push(['hfb', v.id, Math.round(v.x), Math.round(v.y)]); }
    return n;
  };
  // 這位觀看者看不看得到 q 的狀態
  P.larHides = function (viewer, q) { return q.lar > 0 && q !== viewer && !this.ally(viewer, q); };
  // 電腦（簡單到困難，直接看房間的那幾級）眼裡的生命：戴著面具的敵人一律當作滿的
  P.hpSeen = function (viewer, q) { return this.larHides(viewer, q) ? q.maxHp : q.hp; };

  // ------------------------------------------------------------------ 送給畫面的
  P.operaSnap = function (p, msg, now) {
    const L = this.lamp; if (!L) return;
    msg.lm = [L.ph, Math.ceil(L.hp), L.ph === PH.UP ? 0 : r2(Math.max(0, L.at - now)), L.wreck ? r1(Math.max(0, L.wreck - now)) : 0];
  };
  /*
   * 送出去之前的最後一步（排在皮行者的化名後面）：戴著面具的敵人，狀態全部拿掉。
   *   位置那一列：生命換成那個角色的基本值（固定的數字，看不出現在剩多少）、旗標只留看得到的動作、角色狀態只留「武器擲出去了、進食、第幾套技能組、陰影在不在、騎著馬」
   *   狀態清單（sx、蝴蝶、釘子、命運標記、線、慢板和急板的情報…）裡他的那一筆拿掉；「剩餘生命」「護甲吸收多少」從 hit 事件拿掉；HUSH 裡的事件不送
   * 清單都是大家共用的陣列，所以一律換成新的，不能直接改。
   */
  P.larVeil = function (p, msg) {
    if (!this.lamp) return;
    let ids = null, list = null;
    const masked = this.masked(p);                         // 偽裝中的人在這一份封包裡已經是化名了
    for (const q of this.players.values()) {
      if (!(q.lar > 0) || q.gone) continue;
      const id = masked && masked.has(q.id) ? q.wr.alias : q.id, hide = this.larHides(p, q);
      if (hide) (ids || (ids = new Map())).set(id, q);
      (list || (list = [])).push([id, hide ? 1 : 0, hide ? -1 : q.lar]);
    }
    if (list) msg.lar = list;
    if (!ids) return;
    const no = (l, at) => { const o = l.filter(r => !ids.has(r[at || 0])); return o.length ? o : undefined; };
    msg.p = msg.p.map(r => {
      if (!ids.has(r[0])) return r;
      const q = ids.get(r[0]), c = q.wr && r[0] === q.wr.alias ? CHARS.at(q.wr.skin.ch) : q.chr;
      const act = r[7] || 0, bits = CHARS.plainBits(c, r[8] || 0), o = [r[0], r[1], r[2], r[3], c.stats.hp || CFG.MAX_HP, r[5], r[6] & SHOWN];
      if (act || bits) o.push(act); if (bits) o.push(bits); if (r.length > 9 && CHARS.shadeOfBits(c, bits)) o.push(r[9], r[10]);
      return o;
    });
    if (msg.sx) { msg.sx = msg.sx.map(r => (ids.has(r[0]) ? [r[0], r[1] & LX_SHOWN] : r)).filter(r => r[1]); if (!msg.sx.length) delete msg.sx; }
    if (msg.mo) msg.mo = no(msg.mo);
    if (msg.bl) { msg.bl = no(msg.bl); if (!msg.bl) delete msg.bl; }      // V0.62：快感幾層
    if (msg.wm) msg.wm = msg.wm.map(r => (ids.has(r[0]) ? [r[0], r[2], r[2]].concat(r.slice(3)) : r));      // V0.63：龍鱗看起來是滿的（身體照樣看得到）
    if (msg.hdt) { msg.hdt = no(msg.hdt); if (!msg.hdt) delete msg.hdt; }      // V0.64：被標定（標定照樣有效，只是看不到那個框）
    if (msg.hdc) msg.hdc = msg.hdc.map(r => (ids.has(r[0]) ? [r[0], r[1], r[2], r[3], r[4], 0, r[6]] : r));      // V0.64：車的狀態位元（全速、維修、鎖定）不送；車頭方向、後門、發射管是外觀，照送
    if (msg.eq) { msg.eq = no(msg.eq); if (!msg.eq) delete msg.eq; }      // V0.65：身上寫了幾行算式
    if (msg.cq) { msg.cq = msg.cq.filter(r => !ids.has(r[0])).map(r => r.filter((v, i) => !i || !ids.has(v) || r[0] === p.id)).filter(r => r.length > 1); if (!msg.cq.length) delete msg.cq; }      //        趨同性消耗（自己造成的照樣看得到）
    if (msg.fd) msg.fd = no(msg.fd);
    if (msg.fb) msg.fb = no(msg.fb);
    if (msg.ft) { const o = msg.ft.filter(r => !ids.has(r[1]) && !ids.has(r[0]) || r[0] === p.id || r[1] === p.id); msg.ft = o.length ? o : undefined; }      // 自己和他之間的線照樣看得到（自己放的、自己身上的）
    if (msg.vi) msg.vi = msg.vi.filter(r => !ids.has(r[0]));      // 慢板：看不穿
    if (msg.lo) { msg.lo = no(msg.lo); if (!msg.lo) delete msg.lo; }      // 急板：不會標出來
    if (msg.lk) msg.lk = msg.lk.map(r => r.filter((v, i) => i < 3 || !ids.has(v)));
    if (msg.xs) { const x = msg.xs, o = msg.xs = Object.assign({}, x); for (const k of ['n', 'c', 'h', 'p']) if (o[k]) { o[k] = no(o[k]); if (!o[k]) delete o[k]; } if (!Object.keys(o).length) delete msg.xs; }
    if (msg.e) {
      msg.e = msg.e.filter(e => { const at = HUSH[e[0]]; return !at || !at.some(i => ids.has(e[i])); }).map(e => {
        if (e[0] !== 'hit' || !ids.has(e[1])) return e;
        const o = e.slice(0, 14); o[9] = -1; o[12] = 0; return o;
      });
      if (!msg.e.length) delete msg.e;
    }
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugOpera = function (p, d) {
    const L = this.lamp, now = this.time; if (!L) return;
    if (Number.isFinite(d.lamp)) { L.ph = PH.UP; L.hp = d.lamp; }
    if (d.drop) { const b = this.byId.get(d.by); L.ph = PH.UP; L.hp = 1; this.lampHit(b ? b.id : 0, b ? b.sid : '', 1); }
    if (Number.isFinite(d.at)) L.at = now + d.at;
    if (Number.isFinite(d.wreck)) L.wreck = now + d.wreck;
    if (Number.isFinite(d.mask)) p.lar = d.mask;
    if (d.put) this.larDrop(d.put.x, d.put.y);
    if (Number.isFinite(d.next)) this.lars.at = [now + d.next];
  };
  P.debugOperaState = function (p) {
    const L = this.lamp;
    return { lar: p.lar, lamp: L ? { ph: L.ph, hp: L.hp, left: L.at - this.time, wreck: L.wreck ? L.wreck - this.time : 0, falls: L.falls, crushed: L.crushed, by: L.by } : null, lars: this.lars ? this.lars.at.map(t => t - this.time) : null,
      masks: [...this.items.values()].filter(i => i.kind === MASK_KIND).map(i => ({ id: i.id, x: i.x, y: i.y })) };
  };
}

module.exports = { install, PH, HUSH, SHOWN, MASK_KIND, GRAZE };
