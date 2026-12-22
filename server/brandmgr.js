'use strict';
/*
 * PIXEL ARENA V0.9.5 - 測試用角色「品牌經理」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 之後同一筆資料要做成 Boss 模式的 Boss、最後削數值轉成正式角色，所以這裡的每一段都只看「角色資料的欄位」「技能的 kind」「武器資料的欄位」，
 * 不看角色 id：任何角色在 shared/characters.js 寫了這些欄位就會有同樣的效果，數字全部從資料來。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們
 * （找「V0.9.5」就看得到每一個接點）。
 *
 * ── 被動（角色資料的欄位）─────────────────────────────────────
 *   domain   保存的使命：p.gd = 現在幾層「保存神域」。出生時 start 層（brandSpawn）、擊殺 +kill 層（brandGain，room.js 的 kill()）。
 *            每一層的倍率（CHARS.domainMods）：造成的傷害（damage()）、攻擊速度（attackCd()）、移動速度（modsOf()）、
 *            生命上限（brandHp()）、攻擊範圍（近戰揮擊的距離、砸地衝擊波的長度、衝鋒每一錘的距離）。
 *            層數到了技能的 evolveAt，那一格換成強化版（room.js 的 syncSkills()）
 *   oath     黑之誓約：p.ob = 現在幾層「漆黑之神的加護」。每 per 層，每一次攻擊追加一次釘子追擊（oathChase()）：
 *            釘子一根一根排進 this.nailQ，時間到就釘下去（updateNails()）。「一次攻擊」用一個記號物件分辨（傷害的 o.chase）：
 *            普攻是那一次揮擊（連同它砸地的衝擊波），技能是那一次施放——同一個記號只觸發一次
 * ── 武器（武器資料的欄位）─────────────────────────────────────
 *   slam     揮擊沒打中人就砸在地上：groundSlam() 放出一道沿著揮擊方向往前跑的衝擊波（this.rifts，updateRifts()）
 * ── 主動技能（kind）──────────────────────────────────────────
 *   施放中的狀態都在 p.seq：{ kind, k 技能資料, slot, uid, w 傷害用的武器代號, ph 現在是哪一段, at 這一段到什麼時候, ang 施放方向, tok 釘子追擊的記號, … }
 *   施放中不能自己移動、不能攻擊、方向鎖住、不會被擊退；被暈眩、被抓住就中斷（brandEnd）。躍在空中的那一段用滯空的狀態（p.air.vault），打不到也抓不到。
 *   verdict  審判！：ph 'cast'（伸手）。釘雨自己留在場上（this.hails，updateHails()），人可以先走
 *   impale   釘啊，伸長吧：ph 'mark'（伸手、預警跟著目標）→ 釘子刺出來、釘住（nailDown()）→ 'vault'（躍起）→ 落地衝擊（brandLand()）→ 'recover'
 *   crusade  神之旨意及價值與吾等同在：ph 'windup'（舉錘）→ 'charge'（衝鋒，每隔一段時間 brandStrike() 一錘）→ 'recover'
 *   sever    幾度揮落，吾將斷絕汝之誕生：ph 'pin'（伸手、一排釘子）→ 'windup' → 'charge' → 'wait' → 'vault' → 落地衝擊 → 'recover'
 * ── 被釘住（任何角色都可能）────────────────────────────────────
 *   q.nl = { until, x, y, o 誰釘的 }：位置固定、不會被擊退、不能放技能（Q / E / C、V、R、空白鍵），可以轉向、普攻、舉盾、丟東西。
 *   被抓取技能抓走、被釘他的人的落地衝擊打中，釘子就碎了。被動「不屈」照暈眩的倍率縮短
 *
 * ── 預警（Boss 版直接沿用）─────────────────────────────────────
 *   telegraph(施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰) 只送事件、不做判定：瀏覽器在地上畫金色的預警，時間到剛好填滿。
 *   形狀 1 圓（a = 半徑）、2 扇形（x, y = 頂點，a = 距離、b = 角度）、3 長條（x, y = 起點，a = 長度、b = 半寬）；跟著誰 = 玩家編號（圓心跟著他走）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['tg', 施放者, 形狀, x, y, a, b, 方向, 幾秒, 跟著誰]                       預警
 *   ['gd', 玩家, 現在幾層, 原本幾層, 原因（1 出生、2 擊殺、3 測試指令）]         保存神域的層數變了（出生的那一次不送，看快照）
 *   ['ob', 玩家, 現在幾層, 原本幾層, 原因（2 強化版的技能、3 測試指令）]         漆黑之神的加護的層數變了
 *   ['nl', 主人, 目標, 幾根, 第一根幾秒後, 每一根隔幾秒]                         釘子追擊（每一根釘下去是一個 'hit' 事件，武器代號 nail_pursuit）
 *   ['np', 被釘住的人, 幾秒, 誰釘的, x, y]                                      被釘住
 *   ['sq', 主人, x, y, 方向, 長度, 速度, 寬度]                                  砸地的衝擊波（打中的人是 'hit' 事件，武器代號就是那把武器）
 *   ['cs', 施放者, 階段, 數字, 格, uid, …]  照 room.js 的格式；這幾種技能用到的階段：
 *     1  發動。verdict：後面是圓心 x、y、半徑、預警秒數、幾波、每波隔幾秒
 *              impale：數字 = 目標，後面是目標的 x、y、預警秒數
 *              crusade / sever：後面是方向、自己的 x、y
 *     6  impale：準心附近沒有目標（不進冷卻）
 *     10 impale：釘子刺出來了（數字 = 釘到誰，0 = 落空；後面是 x、y）
 *     11 躍起（後面是起點 x、y、落點 x、y、滯空秒數、落地衝擊的半徑）
 *     12 落地（數字 = 打中幾人；後面是 x、y、半徑）
 *     13 sever：一排釘子落下（數字 = 釘住幾人；後面是方向、距離、角度、[每個人的編號, x, y, …]）
 *     14 開始衝鋒（後面是方向、x、y）       15 一錘（數字 = 打中幾人；後面是 x、y、第幾錘）       16 衝完（後面是 x、y）
 *     2  結束（數字 0 = 正常、1 = 死亡、2 = 被打斷、3 = 技能不見了）
 * 快照給自己的：me.gd 保存神域幾層、me.ob 漆黑之神的加護幾層、me.nd 自己被釘住還剩幾秒、me.mh 現在的生命上限。
 * 別人的層數和有沒有被釘住在快照那一列的第 9 欄（CHARS.brandBits）。
 */
const CFG = require('../shared/config.js');
const { ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const DT = CFG.DT, PR = CFG.PLAYER_R;
const D2R = Math.PI / 180;
const NAIL_W = weaponConfig.nailW, SEVER_W = weaponConfig.severW;
const BRAND_KINDS = { verdict: 1, impale: 1, crusade: 1, sever: 1 };
const TG = { CIRCLE: 1, FAN: 2, LANE: 3 };
const NAIL_TRACK = 1.5;          // 預警跟著目標的技能（impale 的 track）：目標跑到 range × 這個倍數以外就釘不到
const DOWN = Math.PI / 2;        // 從天上釘下來的傷害用的方向（畫面往下）
const BODY_GAP = 12;             // 衝鋒時不穿過敵人：停在離他這麼遠的地方頂著打

function install(Room, T) {
  const { EPS, DASH_STEP, r1, r2, uidOf, cdKey, skillW } = T;
  const P = Room.prototype;

  // ------------------------------------------------------------------ 共用的小工具
  // 這個人現在的「保存神域」倍率（沒有這個被動、0 層 = 全部 1）
  P.brandMods = function (p) { return CHARS.domainMods(p.chr.domain, p.gd); };
  // 快照的角色狀態（第 9 欄）裡的那幾個位元：被釘住、保存神域幾層、釘子追擊幾次
  P.brandBits = function (p) { return p.nl || p.gd || p.ob ? CHARS.brandBits(!!p.nl, p.gd, CHARS.pursuits(p.chr.oath, p.ob)) : 0; };
  // 這個人現在正在做的動作（room.js 的 actOf；0 = 不是這個檔案管的）
  P.brandAct = function (p) {
    const s = p.seq;
    if (!s) return 0;
    return s.ph === 'cast' || s.ph === 'mark' || s.ph === 'pin' ? ACT.DECREE : ACT.CRUSADE;
  };
  // 預警：只送事件
  P.telegraph = function (p, shape, x, y, a, b, ang, dur, follow) {
    this.events.push(['tg', p ? p.id : 0, shape, r1(x), r1(y), Math.round(a), Math.round(b || 0), r2(ang || 0), r2(dur), follow || 0]);
    if (this.boss && p && p.bo) this.boss.onWarn(shape, x, y, a, b || 0, ang || 0, dur, follow || 0);      // V0.10：電腦隊友會躲 Boss 的預警
  };
  // 釘得到、指定得到這個人嗎
  // （合併 V0.9.4 時加的：被血之冊封釘住的、升空中的、在血繭裡的人也釘不到、指定不到——和 monarch.js 的 seizable() 同一套規則）
  P.nailable = function (p, q, now) {
    return q !== p && q.alive && !q.gone && !q.air && !q.grabbedBy && !this.nailProof(q) && now >= q.invulnUntil && now >= q.wuUntil && !this.ally(p, q);
  };
  P.nailProof = function (q) { return !!q.pin || this.aloft(q) || !!this.shellOf(q); };
  /*
   * 指定一名敵人（和暗黑強襲同一個挑法）：離自己 range 以內（walls：中間不能隔著牆）、離準心 pick 以內的敵人裡，離準心最近的那一個。
   * 客戶端沒送準心距離（電腦對手）就改看瞄準的那條線：離線最近的那一個。
   */
  P.brandTarget = function (p, k, now) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : 0, cx = p.x + ux * ad, cy = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (!this.nailable(p, q, now)) continue;
      const dx = q.x - p.x, dy = q.y - p.y;
      if (Math.hypot(dx, dy) > k.range + PR) continue;
      let sc;
      if (ad > 0) sc = Math.hypot(q.x - cx, q.y - cy);
      else { const along = Math.max(0, Math.min(k.range, dx * ux + dy * uy)); sc = Math.hypot(dx - ux * along, dy - uy * along); }
      if (sc > k.pick + PR || sc >= bestS) continue;
      if (k.walls && !map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
      best = q; bestS = sc;
    }
    return best;
  };

  // ------------------------------------------------------------------ 被動「保存的使命」（domain）、「黑之誓約」（oath）
  // 生命上限 = equip() 算的（角色 × 裝備 + 飢餓）× 神域的倍率。heal：上限提高的那一刻，現有的生命也加上同樣的量
  P.brandHp = function (p, heal) {
    const base = (p.eq.maxHp + p.hg.hpAdd) * (p.bo ? p.bhm : 1), mh = Math.max(1, Math.round(base * this.brandMods(p).hp)), d = mh - p.maxHp;
    p.maxHp = mh;
    if (heal && d > 0 && p.alive) p.hp += d;
    if (p.hp > p.maxHp) p.hp = p.maxHp;
  };
  // 重生的那一刻（room.js 的 spawn：equip 之後、補滿生命之前）：兩個被動從頭來
  P.brandSpawn = function (p) {
    const D = p.chr.domain, O = p.chr.oath;
    p.seq = null; p.nl = null;
    p.gd = D ? D.start : 0; p.ob = O ? O.start : 0;
    if (D) { this.brandHp(p, false); this.syncSkills(p); }
  };
  // 「保存神域」多 n 層（負的 = 少）。why：1 出生、2 擊殺、3 測試指令
  P.brandGain = function (p, n, why) {
    const D = p.chr.domain;
    if (!D) return 0;
    const old = p.gd;
    p.gd = Math.max(0, Math.min(D.max, p.gd + Math.round(n)));
    if (p.gd === old) return 0;
    this.brandHp(p, true);
    this.syncSkills(p);                                  // 到了門檻：那一格換成強化版
    this.events.push(['gd', p.id, p.gd, old, why || 0]);
    return p.gd - old;
  };
  // 「漆黑之神的加護」多 n 層。why：2 強化版的技能、3 測試指令
  P.oathGain = function (p, n, why) {
    const O = p.chr.oath;
    if (!O) return 0;
    const old = p.ob;
    p.ob = Math.max(0, Math.min(O.max, p.ob + Math.round(n)));
    if (p.ob !== old) this.events.push(['ob', p.id, p.ob, old, why || 0]);
    return p.ob - old;
  };
  /*
   * 釘子追擊：a 的這一次攻擊（記號 tok）第一次真的打到人（v）的時候，照層數排幾根釘子追著他釘下去。
   * 那一下就把 v 打死了：不觸發、記號留著（同一次攻擊還打到別人的話，換那個人被追）。
   */
  P.oathChase = function (a, v, tok, now) {
    const O = a.chr.oath;
    if (!O || tok.chased || !a.alive || v.hp <= 0) return;
    const n = CHARS.pursuits(O, a.ob);
    if (n <= 0) return;
    tok.chased = true;
    for (let i = 0; i < n; i++) this.nailQ.push({ at: now + O.delay + O.interval * i, o: a.id, osid: a.sid, t: v.id, tsid: v.sid, dmg: O.damage, leash: O.leash });
    this.events.push(['nl', a.id, v.id, n, r2(O.delay), r2(O.interval)]);
  };
  // 每個 tick：時間到的釘子釘下去。主人死了、離開了，剩下的釘子就散了；目標死了、打不到、跑太遠，那一根落空
  P.updateNails = function (now) {
    const q = this.nailQ;
    if (!q.length) return;
    let due = null, keep = 0;
    for (let i = 0; i < q.length; i++) { if (now >= q[i].at - EPS) (due || (due = [])).push(q[i]); else q[keep++] = q[i]; }
    q.length = keep;
    if (!due) return;
    for (const n of due) {
      const a = this.byId.get(n.o), v = this.byId.get(n.t);
      if (!a || a.sid !== n.osid || a.gone || !a.alive) continue;
      if (!v || v.sid !== n.tsid || !v.alive || v.air || this.ally(a, v)) continue;
      if (Math.hypot(v.x - a.x, v.y - a.y) > n.leash + PR) continue;
      this.damage(v, a, n.dmg, { kind: 'skill', w: NAIL_W, dir: DOWN, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, noflinch: true });
    }
  };

  // ------------------------------------------------------------------ 被釘住
  // 把 q 釘在原地 t 秒（a = 誰釘的）。回傳有沒有釘住
  P.nailDown = function (q, a, t, now) {
    const rs = q.chr.resist;
    t *= rs ? rs.stun : 1;                               // 被動「不屈」：照暈眩的倍率縮短
    if (!(t > 0) || !q.alive || q.air || q.grabbedBy || this.nailProof(q)) return false;
    if (q.fs) this.endGrab(q, 2);                        // 他正壓著別人：那個人先被放開
    this.interrupt(q, now);                              // 蓄力、瞄準、衝刺、施放到一半的技能都中斷
    q.kvx = 0; q.kvy = 0;
    q.nl = { until: Math.max(now + t, q.nl ? q.nl.until : 0), x: q.x, y: q.y, o: a ? a.id : 0 };
    this.events.push(['np', q.id, r2(q.nl.until - now), a ? a.id : 0, r1(q.x), r1(q.y)]);
    return true;
  };
  // 每個 tick（room.js 的 updatePlayer 一開始）：被釘住的人位置固定；時間到就鬆開
  P.tickNailed = function (p, now) {
    const n = p.nl;
    if (now >= n.until - EPS || p.pin) { p.nl = null; return; }      // 被血之冊封釘住（V0.9.4 的 p.pin）：金釘就碎了，位置交給那一邊管
    p.x = n.x; p.y = n.y; p.kvx = 0; p.kvy = 0;
  };

  // ------------------------------------------------------------------ 武器的 slam：沒打中人就砸在地上
  /*
   * room.js 的揮擊判定結束、這一下一個人都沒打到的時候呼叫。錘頭砸在身前（揮擊的距離，牆擋住就砸在牆前），
   * 衝擊波從那裡沿著揮擊方向往前跑（牆擋下來的地方就是終點——牆不會動，所以在砸下去的這一刻就定了）。
   */
  P.groundSlam = function (p, s, sw, now) {
    const S = sw.slam, m = this.brandMods(p), map = this.map, ang = p.aim, ux = Math.cos(ang), uy = Math.sin(ang);
    const reach = (sw.range + (s.st.range || 0)) * p.hg.rangeMult * m.range;
    const w0 = map.raycast(p.x, p.y, p.x + ux * reach, p.y + uy * reach);
    const d0 = w0 ? Math.max(0, Math.hypot(w0.x - p.x, w0.y - p.y) - 2) : reach, x0 = p.x + ux * d0, y0 = p.y + uy * d0;
    let len = S.range * m.range;
    const w1 = w0 ? w0 : map.raycast(x0, y0, x0 + ux * len, y0 + uy * len);
    if (w0) len = 0; else if (w1) len = Math.max(0, Math.hypot(w1.x - x0, w1.y - y0));
    this.rifts.push({ x: x0, y: y0, ux, uy, ang, d: 0, len, sp: Math.max(20, S.speed), hw: S.width / 2, dmg: S.damage, kb: S.knockback || 0, stun: S.stun || 0, o: p.id, osid: p.sid, w: s.w, hit: new Set(), tok: s, first: true });
    this.events.push(['sq', p.id, r1(x0), r1(y0), r2(ang), Math.round(len), Math.round(S.speed), Math.round(S.width)]);
  };
  // 每個 tick：衝擊波往前跑，這一段掃過的敵人各吃一次傷害
  P.updateRifts = function (now) {
    const rs = this.rifts;
    if (!rs.length) return;
    let keep = 0;
    for (let i = 0; i < rs.length; i++) {
      const r = rs[i], o = this.byId.get(r.o), own = o && o.sid === r.osid && !o.gone ? o : null;
      if (!own) continue;                                // 主人離開了：衝擊波消失
      const d0 = r.first ? -PR - 2 : r.d - PR - 2;       // 第一個 tick 連錘頭砸下去的那一點後面一點也算
      r.first = false;
      r.d = Math.min(r.len, r.d + r.sp * DT);
      for (const q of this.players.values()) {
        if (q === own || this.ally(own, q)) continue;
        if (q.alive && q.sh && q.sh.up && !r.hit.has('s' + q.id)) {      // 路上別人的陰影（V0.8）
          const sx = q.sh.x - r.x, sy = q.sh.y - r.y, sa = sx * r.ux + sy * r.uy;
          if (sa >= d0 && sa <= r.d + PR && Math.abs(sx * r.uy - sy * r.ux) <= r.hw + CFG.HIT_R) { r.hit.add('s' + q.id); this.hitShade(q, own, r.dmg); }
        }
        if (!q.alive || q.air || r.hit.has(q.id)) continue;
        const dx = q.x - r.x, dy = q.y - r.y, along = dx * r.ux + dy * r.uy;
        if (along < d0 || along > r.d + PR || Math.abs(dx * r.uy - dy * r.ux) > r.hw + PR) continue;
        if (!this.map.lineOfSight(r.x, r.y, q.x, q.y)) continue;
        r.hit.add(q.id);
        this.damage(q, own, r.dmg, { kind: 'melee', w: r.w, dir: r.ang, kb: r.kb, stun: r.stun, x: q.x, y: q.y, nocrit: true, chase: r.tok });
      }
      if (r.d < r.len - 0.001) rs[keep++] = r;
    }
    rs.length = keep;
  };

  // ------------------------------------------------------------------ 釘雨（verdict 留在場上的東西）
  P.updateHails = function (now) {
    const hs = this.hails;
    if (!hs.length) return;
    let keep = 0;
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i], o = this.byId.get(h.o), own = o && o.sid === h.osid && !o.gone ? o : null;
      if (!own) continue;                                // 主人離開了：釘雨停
      while (h.left > 0 && now >= h.next - EPS) {
        h.next += h.every; h.left--;
        for (const q of this.players.values()) {
          if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
          const dx = q.x - h.x, dy = q.y - h.y, d = Math.hypot(dx, dy);
          if (d > h.r + PR) continue;
          if (h.walls && !this.map.lineOfSight(h.x, h.y, q.x, q.y)) continue;
          this.damage(q, own, h.dmg, { kind: 'skill', w: h.w, dir: DOWN, kb: 0, stun: h.stun, x: q.x, y: q.y, nocrit: true, pierce: true, chase: h.tok });
        }
        this.aoeShades(own, h.x, h.y, h.r, h.dmg, false);
      }
      if (h.left > 0) hs[keep++] = h;
    }
    hs.length = keep;
  };

  // ------------------------------------------------------------------ 主動技能
  // 出招的那一刻共通的部分：進冷卻、失去重生無敵、放下手上的事，開一份施放中的狀態
  P.brandBegin = function (p, slot, k, now) {
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.dash = null; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
    const s = { kind: k.kind, k, slot, uid: uidOf(k, slot), w: k.kind === 'sever' ? SEVER_W : skillW(k, slot), ph: '', t0: now, at: now, ang: p.aim, tok: { chased: false }, n: 0 };
    p.seq = s;
    return s;
  };
  // 第 slot 格剛按下、冷卻好了（room.js 的 startCharSkill 交過來的）。回傳 true = 這次按鍵處理掉了
  P.startBrand = function (p, slot, k, now, ev) {
    if (p.seq) return true;
    if (k.kind === 'verdict') {
      let spot = this.aimSpot(p, k.range);
      if (k.walls) { const w = this.map.raycast(p.x, p.y, spot.x, spot.y); if (w) spot = { x: w.x, y: w.y }; }      // 牆擋得住的版本：落在牆前
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'cast'; s.at = now + k.cast;
      if (Math.hypot(spot.x - p.x, spot.y - p.y) > 1) { s.ang = Math.atan2(spot.y - p.y, spot.x - p.x); p.aim = s.ang; }
      this.hails.push({ x: spot.x, y: spot.y, r: k.radius, next: now + k.warn, left: k.nails, every: k.interval, dmg: k.damage, stun: k.stun, walls: !!k.walls, o: p.id, osid: p.sid, w: s.w, tok: s.tok });
      this.telegraph(p, TG.CIRCLE, spot.x, spot.y, k.radius, 0, 0, k.warn);
      ev(1, 0).push(r1(spot.x), r1(spot.y), Math.round(k.radius), r2(k.warn), k.nails, r2(k.interval));
      if (p.bo && this.boss) this.boss.volley(p, k, s, now);      // V0.10：Boss 的後兩個階段同時對準好幾個人
      return true;
    }
    if (k.kind === 'impale') {
      const q = this.brandTarget(p, k, now);
      if (!q) { ev(6, 0); return true; }                 // 準心附近沒有目標：不發動、不進冷卻
      const s = this.brandBegin(p, slot, k, now);
      s.ph = 'mark'; s.at = now + k.warn; s.target = q.id; s.tsid = q.sid; s.tx = q.x; s.ty = q.y;
      if (Math.hypot(q.x - p.x, q.y - p.y) > 1) { s.ang = Math.atan2(q.y - p.y, q.x - p.x); p.aim = s.ang; }
      this.telegraph(p, TG.CIRCLE, q.x, q.y, k.nailRadius, 0, 0, k.warn, k.track ? q.id : 0);
      ev(1, q.id).push(r1(q.x), r1(q.y), r2(k.warn));
      return true;
    }
    // crusade / sever
    const s = this.brandBegin(p, slot, k, now);
    ev(1, 0).push(r2(s.ang), r1(p.x), r1(p.y));
    if (k.oathGain > 0) this.oathGain(p, k.oathGain, 2);
    if (k.hasPin) {
      s.ph = 'pin'; s.at = now + k.pinWarn;
      this.telegraph(p, TG.FAN, p.x, p.y, k.pinRange, k.pinArc, s.ang, k.pinWarn);
    } else this.brandWindup(p, s, now);
    return true;
  };
  // 舉錘：這時候衝鋒的路徑就先顯示預警（長度 = 會衝多遠 + 一錘的距離；牆擋下來的地方就是終點）
  P.brandWindup = function (p, s, now) {
    const k = s.k, ux = Math.cos(s.ang), uy = Math.sin(s.ang), reach = k.strikeRange * this.brandMods(p).range;
    const w = this.map.raycast(p.x, p.y, p.x + ux * k.distance, p.y + uy * k.distance);
    const run = w ? Math.max(0, Math.hypot(w.x - p.x, w.y - p.y) - PR) : k.distance;
    s.ph = 'windup'; s.at = now + k.windup;
    this.telegraph(p, TG.LANE, p.x, p.y, run + reach, reach * Math.sin(Math.min(180, k.strikeArc) * D2R / 2), s.ang, k.windup + run / k.speed);
  };
  // 一錘：身前扇形內的敵人（和近戰揮擊同一套判定：牆擋得住、打得到別人的陰影）
  P.brandStrike = function (p, s, now) {
    const k = s.k;
    let n = 0;
    this.meleeArc(p, s.ang, k.strikeRange * this.brandMods(p).range, k.strikeArc, new Set(), 0, (q) => {
      n++;
      this.damage(q, p, k.strikeDamage, { kind: 'skill', w: s.w, dir: s.ang, kb: k.strikeKnockback, stun: k.strikeStun, x: q.x, y: q.y, nocrit: true, chase: s.tok });
    }, k.strikeDamage);
    s.n++;
    this.events.push(['cs', p.id, 15, n, s.slot, s.uid, r1(p.x), r1(p.y), s.n]);
  };
  // 躍起：用滯空的狀態（打不到、抓不到），位置由 room.js 的 updateAir 沿直線推進，落地時呼叫 brandLand
  P.brandVault = function (p, s, x1, y1, dur, slam, now) {
    s.ph = 'vault'; s.slam = slam;
    if (Math.hypot(x1 - p.x, y1 - p.y) > 1) { s.ang = Math.atan2(y1 - p.y, x1 - p.x); p.aim = s.ang; }
    p.air = { x0: p.x, y0: p.y, x1, y1, t0: now, dur, vault: true };
    p.kvx = 0; p.kvy = 0; p.swing = null; p.blocking = false; p.moving = true; p.sprinting = false;
    this.telegraph(p, TG.CIRCLE, x1, y1, slam.radius, 0, 0, dur);
    this.events.push(['cs', p.id, 11, 0, s.slot, s.uid, r1(p.x), r1(p.y), r1(x1), r1(y1), r2(dur), Math.round(slam.radius)]);
  };
  // 落地：圓圈內的敵人都吃傷害（越靠近中心越痛），牆與掩體擋得住。自己釘住的人被這一錘砸到，釘子就碎了（照樣被擊飛）
  P.brandLand = function (p, a, now) {
    const s = p.seq, map = this.map;
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    if (!s || !s.slam) return;
    const m = s.slam;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d > m.radius + PR || !map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
      let dmg = m.dmg;
      if (d > m.full) dmg = m.dmg + (m.dmgMin - m.dmg) * Math.min(1, (d - m.full) / Math.max(1, m.radius - m.full));
      n++;
      if (q.nl && q.nl.o === p.id) q.nl = null;
      this.damage(q, p, dmg, {
        kind: 'skill', w: s.w, dir: d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim, kb: m.kb * (1 - 0.5 * Math.min(1, d / m.radius)), stun: m.stun,
        x: q.x, y: q.y, nocrit: true, fin: true, chase: s.tok
      });
      if (!p.alive || p.seq !== s) return;
    }
    this.aoeShades(p, p.x, p.y, m.radius, m.dmg, true);
    this.events.push(['cs', p.id, 12, n, s.slot, s.uid, r1(p.x), r1(p.y), Math.round(m.radius)]);
    s.ph = 'recover'; s.at = now + m.recover;
  };
  // reason：0 正常結束、1 死亡、2 被打斷（暈眩、被抓住、離線）、3 技能不見了（測試指令換角色）
  P.brandEnd = function (p, reason) {
    const s = p.seq;
    if (!s) return;
    const now = this.time;
    p.seq = null; p.moving = false;
    if (p.air && p.air.vault) { p.air = null; p.hFrom = this.tick; }
    p.lockUntil = Math.max(p.lockUntil, now + (reason ? CFG.ACT_LOCK : (s.kind === 'verdict' ? s.k.recover : 0)));
    this.events.push(['cs', p.id, 2, reason || 0, s.slot, s.uid]);
  };
  // 每個 tick（room.js 的 updatePlayer：滯空的那一段不會到這裡）：照現在是哪一段往下走
  P.updateBrand = function (p, now, stunned) {
    const s = p.seq, k = s.k, map = this.map;
    if (stunned) { this.brandEnd(p, 2); return; }
    p.kvx = 0; p.kvy = 0;                                // 施放中不會被擊退
    p.aim = s.ang;
    if (s.ph === 'charge') {
      // 衝鋒：沿著發動當下的方向一小段一小段推進，撞牆就停；每隔 strikeEvery 秒一錘（第一錘在起跑的那一刻）。
      // 不會穿過敵人：前面有人擋著（被釘住的、被牆卡住的）就頂著他打，沒被釘住的人會被每一錘往前推、跟著追上去。
      // 衝鋒的時間固定（distance ÷ speed），所以被擋住也是揮滿那幾錘
      const ux = Math.cos(s.ang), uy = Math.sin(s.ang);
      let move = Math.min(k.speed * DT, s.left), blocked = false;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const dx = q.x - p.x, dy = q.y - p.y, along = dx * ux + dy * uy;
        if (along > 0 && along < move + BODY_GAP && Math.abs(dx * uy - dy * ux) < PR * 2 + 2) move = Math.max(0, Math.min(move, along - BODY_GAP));
      }
      while (move > 0.001) {
        const st = Math.min(DASH_STEP, move), o = map.moveCircle(p.x, p.y, ux * st, uy * st, PR), adv = (o.x - p.x) * ux + (o.y - p.y) * uy;
        p.x = o.x; p.y = o.y; move -= st; s.left -= st;
        if (adv < st * 0.5) { blocked = true; break; }
      }
      if (now >= s.next - EPS) { s.next += k.strikeEvery; this.brandStrike(p, s, now); if (!p.alive || p.seq !== s) return; }
      if (blocked || s.left <= 0.001 || now >= s.until - EPS) {
        p.moving = false;
        this.events.push(['cs', p.id, 16, s.n, s.slot, s.uid, r1(p.x), r1(p.y)]);
        if (k.hasLeap) { s.ph = 'wait'; s.at = now + k.leapWait; } else { s.ph = 'recover'; s.at = now + k.recover; }
      }
      return;
    }
    if (now < s.at - EPS) return;
    if (s.ph === 'cast' || s.ph === 'recover') { this.brandEnd(p, 0); return; }
    if (s.ph === 'mark') {
      // 釘子刺出來：track = 釘在目標現在的位置（目標不見了、打不到、跑太遠就落空）；不是 track = 釘在發動當下的位置，站在上面的人才會中
      let hit = null;
      if (k.track) {
        const q = this.byId.get(s.target);
        if (q && q.sid === s.tsid && this.nailable(p, q, now) && Math.hypot(q.x - p.x, q.y - p.y) <= k.range * NAIL_TRACK + PR) { hit = q; s.tx = q.x; s.ty = q.y; }
      } else {
        let bd = k.nailRadius + PR;
        for (const q of this.players.values()) {
          if (!this.nailable(p, q, now)) continue;
          const d = Math.hypot(q.x - s.tx, q.y - s.ty);
          if (d < bd) { bd = d; hit = q; }
        }
      }
      this.events.push(['cs', p.id, 10, hit ? hit.id : 0, s.slot, s.uid, r1(s.tx), r1(s.ty)]);
      if (hit) {
        this.damage(hit, p, k.nailDamage, { kind: 'skill', w: s.w, dir: -DOWN, kb: 0, stun: 0, x: hit.x, y: hit.y, nocrit: true, pierce: true, chase: s.tok });
        if (!p.alive || p.seq !== s) return;
        if (hit.alive) this.nailDown(hit, p, k.pin, now);
      }
      // 接著躍起，朝他（落空的話朝釘子的位置）砸下去：落在離目標 landDist 的地方
      const dx = s.tx - p.x, dy = s.ty - p.y, d = Math.hypot(dx, dy), ang = d > 0.5 ? Math.atan2(dy, dx) : s.ang;
      const spot = this.landSpot(p, ang, Math.max(0, d - k.landDist));
      this.brandVault(p, s, spot.x, spot.y, k.leapTime, { radius: k.slamRadius, full: k.slamFull, dmg: k.slamDamage, dmgMin: k.slamDamageMin, kb: k.slamKnockback, stun: k.slamStun, recover: k.recover }, now);
      return;
    }
    if (s.ph === 'pin') {
      // 一排釘子落下：前方扇形內的敵人各受一次傷害並被釘住（牆擋得住）
      const half = k.pinArc * D2R / 2, list = [];
      let n = 0;
      for (const q of this.players.values()) {
        if (!this.nailable(p, q, now)) continue;
        const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
        if (d > k.pinRange + PR) continue;
        if (d > PR && Math.abs(T.angDiff(Math.atan2(dy, dx), s.ang)) > half) continue;
        if (!map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
        this.damage(q, p, k.pinDamage, { kind: 'skill', w: s.w, dir: DOWN, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, chase: s.tok });
        if (!p.alive || p.seq !== s) return;
        if (q.alive && this.nailDown(q, p, k.pinTime, now)) n++;
        list.push(q.id, Math.round(q.x), Math.round(q.y));
      }
      this.events.push(['cs', p.id, 13, n, s.slot, s.uid, r2(s.ang), Math.round(k.pinRange), Math.round(k.pinArc), list]);
      this.brandWindup(p, s, now);
      return;
    }
    if (s.ph === 'windup') {
      s.ph = 'charge'; s.left = k.distance; s.until = now + k.distance / k.speed; s.next = now; s.n = 0; p.moving = true;
      this.events.push(['cs', p.id, 14, 0, s.slot, s.uid, r2(s.ang), r1(p.x), r1(p.y)]);
      return;
    }
    if (s.ph === 'wait') {
      const spot = this.landSpot(p, s.ang, k.leapDist);
      this.brandVault(p, s, spot.x, spot.y, k.leapTime, { radius: k.slamRadius, full: k.slamFull, dmg: k.slamDamage, dmgMin: k.slamDamageMin, kb: k.slamKnockback, stun: k.slamStun, recover: k.recover }, now);
    }
  };

  // ------------------------------------------------------------------ 清理
  // 這個人身上跟這個檔案有關的狀態（離線、結算、測試指令）：施放到一半的技能中斷、身上的釘子鬆開
  P.brandRelease = function (p) {
    if (p.seq) this.brandEnd(p, 2);
    p.nl = null;
  };
  // 場上這個人放的東西全部收掉（測試指令 reset）；不給人 = 全部收掉（換回合）
  P.brandClear = function (p) {
    if (!p) { this.hails.length = 0; this.rifts.length = 0; this.nailQ.length = 0; return; }
    this.hails = this.hails.filter(h => h.o !== p.id);
    this.rifts = this.rifts.filter(r => r.o !== p.id);
    this.nailQ = this.nailQ.filter(n => n.o !== p.id && n.t !== p.id);
  };

  // ------------------------------------------------------------------ 測試指令（room.js 的 debug 交過來的；回傳 true = 處理掉了）
  //   domain：{ n } 直接設定「保存神域」幾層（生命上限、強化版的技能跟著重算；full = 補滿血）
  //   oath：{ n } 直接設定「漆黑之神的加護」幾層
  //   nail：{ t, by } 自己被釘住 t 秒（0 = 鬆開；by = 誰釘的）
  P.debugBrand = function (p, d) {
    const now = this.time;
    if (d.cmd === 'domain') {
      if (Number.isInteger(d.n) && p.chr.domain) { this.brandGain(p, d.n - p.gd, 3); if (d.full) p.hp = p.maxHp; }
      return true;
    }
    if (d.cmd === 'oath') {
      if (Number.isInteger(d.n) && p.chr.oath) this.oathGain(p, d.n - p.ob, 3);
      return true;
    }
    if (d.cmd === 'nail') {
      if (Number.isFinite(d.t) && d.t > 0) this.nailDown(p, this.byId.get(d.by) || null, d.t, now); else p.nl = null;
      return true;
    }
    return false;
  };
  // 測試指令回傳的狀態裡，這個檔案的部分
  P.debugBrandState = function (p) {
    const now = this.time, s = p.seq;
    return {
      gd: p.gd, ob: p.ob, chase: CHARS.pursuits(p.chr.oath, p.ob), nl: p.nl ? p.nl.until - now : 0,
      seq: s ? { kind: s.kind, ph: s.ph, left: s.at - now, n: s.n, uid: s.uid } : null, vault: !!(p.air && p.air.vault),
      hails: this.hails.map(h => ({ o: h.o, x: h.x, y: h.y, r: h.r, left: h.left })), rifts: this.rifts.map(r => ({ o: r.o, x: r.x, y: r.y, d: r.d, len: r.len })),
      nails: this.nailQ.map(n => ({ o: n.o, t: n.t, left: n.at - now }))
    };
  };
}

module.exports = { install, BRAND_KINDS, TG };
