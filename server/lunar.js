'use strict';
/*
 * PIXEL ARENA V0.66 - 角色「月面騎士」這一類角色的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.66」就看得到每一個接點）。
 * **要排在獵犬、女妖、快樂玫瑰、林德蠕龍後面**：它包了 applyFear、applyCharm、applyFlee、panic、mothDaze、silence、interrupt。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.lus   光澤 { n 現在多少（有小數）, murk 混濁到什麼時候（0 = 沒有）}      角色有 luster 才有；進場、重生都是滿的
 *   p.lcb   「武力升級程序」落地後的連擊 { q, qsid 目標, t0 落地的時間, i 下一下是第幾下, n 打到幾下, k, slot, uid }
 *   p.lan   「貫穿」舉槍瞄準中 { t0, k, slot, uid, rel 鍵已經放開（等槍展開完就擲出）, on 上一刻瞄準線掃到的人, hum Map(玩家 → 什麼時候以前不再響) }
 *   p.air = { …, lunar: { k, slot, uid } }   躍起中（滯空的狀態：所有找目標的地方本來就跳過 q.air，所以打不到、抓不到）
 *   p.cfAt  精神穩定場下一次什麼時候傷害召喚物；p.imAt 下一次什麼時候可以再送「月長石擋下了」的提示
 * 房間：this.lances = [{ id, o, osid, x, y, ang, ux, uy, left, k, w, hit: Set, fl 哪一層 }]   飛行中的長槍；this.anyLunar 房間裡有沒有這一類角色
 *
 * ── 規則 ────────────────────────────────────────────────────
 *   光澤：沒舉盾時每秒回 regen；武器的 luster = 劍（普攻）真的砍到一個人回多少。混濁的時候不回復、也不會因為砍到人回復。
 *     歸零（吸收法術、Q 用到剩不到 1 點）→ 混濁 murky 秒，結束後回到 back。
 *   月長石盾（武器的 shield + guards）：舉盾時正面 braceArc 度內的子彈和近戰普攻完全擋下（room.js 原本的盾，混濁時照樣擋）。
 *     法術（shared/status.js 的 MAGIC；room.magical）而且不是普攻、爆炸、抓取的傷害：正面來的由光澤吸收，每 1 點傷害耗 1 點光澤，不夠的部分照樣受傷；
 *     全部吸收 = 當作被盾擋下（不擊退、不暈眩，對方「真的打到才算」的附加效果都不會附上）。
 *     擋不住：背後來的、抓取、不是法術的技能、爆炸、本來就無視盾牌的（o.pierce、固定傷害 o.pure、真實傷害 o.raw、直接處決 o.slay、攻擊者的被動無視盾牌）。混濁時不能吸收。
 *   月長石（moonstone）：混亂（applyFear）、魅惑（applyCharm）、恐懼（applyFlee）、驚惶（panic）擋在進來的地方。暈眩、定身、緩速、震懾、致盲照常。
 *     快感、蝴蝶照樣疊，引爆照樣受傷；狂喜與戒斷（走 applyFear，自然擋掉）、生蝶滿層的混亂和暈眩（mothDaze）無效。
 *     快樂玫瑰的「小腦袋瓜要爆炸嘍」不能選他（server/rose.js 的 popTarget）。混濁時失效。
 *   精神穩定場（calmfield）：radius 內的隊友（不含自己）受到的那四種效果時間 × cut；好幾個月面騎士只算一份。混濁時失效。
 *     敵方小型召喚物（shared/status.js 的 SUMMON、巫妖的陰影）每 tick 秒受 summon × tick 傷害。
 *   有害物清除程序（decon）：前方 arc 度、range 內、中間沒有牆的敵人——致盲 blind 秒（沿用閃光彈的 flashUntil）、震懾 mute 秒（沿用 applyMute，蓄力和瞄準中的技能跟著中斷）、
 *     恐慌 panic 秒（沿用聖誕魔人的驚惶 q.pan，多記一個 moon；月長石、正子腦擋得住，精神穩定場減半；已經在更久的驚惶裡就留長的），
 *     持續施放的法術中斷（lunarPurge：永恆血夜、噴血流、升空、哭聲、蓄力的頭、法陣、無我、品牌經理施放中的法術）。已經放出去的東西不受影響。
 *     Boss、重生無敵中的人不受影響；完全免疫負面狀態的（dragonkin、unshaken）不受影響；「誓約」、荒魂施放中只會被致盲。
 *   武力升級程序（escalate）：躍向準心（landSpot：落點在牆裡就往回找），騰空 leapTime 秒。落地後鎖定 lock 內、看得到的最近的敵人，照 hits 的時間打六下：
 *     每一下 10（最後一下 20、擊退 knockback），前五下各有 stagger 秒的硬直；自己貼著對方（holdDist），方向鎖在對方身上，不能自己走、不能舉盾。
 *     中斷：自己被暈眩、抓住、釘住、魅惑；對方倒下、離開 reach。冷卻從按下去算；落點沒有人冷卻改成 emptyCooldown。
 *   貫穿（transfix）：按住瞄準（沒有時間限制；draw 秒以前放開會等槍展開完才擲出）。右鍵取消（cancelCooldown）；被暈眩、抓住、釘住、魅惑、震懾、混亂打斷（breakCooldown）。
 *     擲出：長槍每秒飛 speed，一共 range，穿過所有牆；路徑上每個敵人（同一層樓）受 damage 真實傷害（pure + pierce + raw：不看盾、護甲、護盾、減傷；Boss 照一次的傷害上限）。
 *     瞄準線（只有自己看得到）掃到的敵人會收到一聲低鳴（Khm，只送給他本人，同一個人 hum 秒一次）。
 *     瞄準時伺服器不多送人：只送平常畫面範圍內的敵人（隊友照送），所以視野放大也不會多看到人。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['Kab', 月面騎士, 吸收了多少, x, y, 方向]                     盾吸收了法術
 *   ['Kmk', 月面騎士, 1 進入混濁 / 0 混濁結束]
 *   ['Kim', 月面騎士, x, y, 種類（1 混亂、2 魅惑、3 恐懼、4 驚惶、5 蝴蝶的效果、6 不能當目標）]      月長石擋下了（同一個人最快 1 秒一次）
 *   ['Kdz', 被照到的人, 月面騎士, 打斷了施法 1 / 0]               強光照到
 *   ['Khm', 被掃到的人, 月面騎士]                                 瞄準線的低鳴（只送給被掃到的人）
 *   ['Klt', 長槍編號, 月面騎士, x, y, 方向, 射程, 速度, [穿牆的地方離出手點多遠…]]      長槍擲出（路徑附近的人都收得到）
 *   ['Klh', 長槍編號, 被貫穿的人, 月面騎士, x, y]                 貫穿了一個人
 *   ['cs', 月面騎士, 階段, 數字, 格, uid, …]
 *     decon    1 放出強光（數字 = 照到幾人；第 7 ~ 11 個：x, y, 方向, 距離, 角度）、0 光澤不夠（數字 = 還差多少）
 *     escalate 30 躍起（數字 0；第 7 ~ 11 個：起點 x, y, 落點 x, y, 騰空秒數）、1 落地鎖定（數字 = 目標；第 7、8 個：x, y）、6 落地沒有人（數字 0；第 7、8 個：x, y）、
 *              7 打了一下（數字 = 第幾下 0 ~ 5；第 7 個：目標、第 8 個：1 = 真的打到）、2 結束（數字 = 打到幾下；第 7 個：目標、第 8 個：0 打完 / 1 自己被打斷 / 2 對方不在了）
 *     transfix 3 開始瞄準、4 不擲了（數字 1 = 自己按右鍵、0 = 被打斷）、1 擲出（數字 = 長槍編號）
 * 快照：
 *   msg.mst [[月面騎士, 光澤（整數）, 混濁還剩幾秒（0 = 沒有）], …]      看得到的人和自己（月長石的亮度、地上的月光）
 *   me.lu   [光澤, 上限, 混濁還剩幾秒, 混濁一共幾秒]
 *   me.lnc  [瞄準了幾秒, 槍展開要幾秒, 1 = 已經放開]                   瞄準中才送
 *   me.lcb  [連擊的目標, 下一下是第幾下]                               連擊中才送
 *
 * 測試指令（PA_TEST_HOOKS）：lunar { lus: 光澤, murk: 混濁幾秒（0 = 解除）, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');

const PR = CFG.PLAYER_R, DT = CFG.DT, D2R = Math.PI / 180, IN = CFG.IN;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const MOONFIELD_W = weaponConfig.moonfieldW;
const LUNAR_KINDS = { decon: 1, escalate: 1, transfix: 1 };
const VIEW_X = CFG.VIEW_W / 2 + 28, VIEW_Y = CFG.VIEW_H / 2 + 28;      // 平常畫面看得到多遠（瞄準時不多送人）
const WALL_STEP = 3, WALL_MAX = 16;                                   // 長槍穿牆的地方：每幾個像素看一次、最多記幾處

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW, angDiff } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.lunarInit = function (p) { Object.assign(p, { lus: null, lcb: null, lan: null, cfAt: 0, imAt: 0 }); };
  // 死亡、離開、斷線：做到一半的事清掉（光澤留到重生再補滿）
  P.lunarClear = function (p) { p.lcb = null; p.lan = null; if (p.air && p.air.lunar) p.air = null; };
  // 重生、換角色之後：光澤補滿
  P.lunarSpawn = function (p) { this.lunarClear(p); const L = p.chr.luster; p.lus = L ? { n: L.max, murk: 0 } : null; if (L) this.anyLunar = true; };
  // 離開房間（給人）、換地圖和新的一局（不給人）：飛行中的長槍收掉
  P.lunarSweep = function (p) { this.lances = p ? this.lances.filter(l => l.o !== p.id) : []; };
  P.lunarOn = function (p) { return !!(p.lus || p.lcb || p.lan); };
  P.lunarBusy = function (p) { return !!(p.lcb || p.lan); };
  P.lunarDeath = function (v) { if (v.lan) this.lanceEnd(v, this.time, 0, true); if (v.lcb) this.comboEnd(v, this.time, 1); this.lunarClear(v); };

  // ------------------------------------------------------------------ 光澤
  P.murky = function (p) { return !!p.lus && p.lus.murk > 0; };
  P.lusterAdd = function (p, n) { const s = p.lus; if (!s || s.murk || !p.alive || !(n > 0)) return; s.n = Math.min(p.chr.luster.max, s.n + n); };
  P.lusterSpend = function (p, n, now) {
    const s = p.lus; if (!s || s.murk || !(n > 0)) return;
    s.n = Math.max(0, s.n - n);
    if (s.n < 1 - EPS) { s.n = 0; s.murk = now + p.chr.luster.murky; this.events.push(['Kmk', p.id, 1]); }      // 不到 1 點就算用完了（畫面上顯示的是整數）
  };
  // 月長石現在有沒有作用
  P.moonProof = function (v) { return !!v.chr.moonstone && !!v.lus && !v.lus.murk; };
  P.moonNote = function (v, why, now) { if (now < v.imAt) return; v.imAt = now + 1; this.events.push(['Kim', v.id, Math.round(v.x), Math.round(v.y), why]); };
  // v 身邊有沒有隊友的精神穩定場：回傳時間要乘多少（1 = 沒有）
  P.calmCut = function (v) {
    if (!this.anyLunar) return 1;
    let cut = 1;
    for (const a of this.players.values()) {
      const F = a.chr.calmfield;
      if (!F || a === v || !a.alive || a.gone || a.air || this.murky(a) || !this.ally(a, v)) continue;
      if (this.distTo(v, a.x, a.y) <= F.radius + PR && !(this.casino && this.casino.apart(a.x, a.y, v.x, v.y))) cut = Math.min(cut, F.cut);
    }
    return cut;
  };
  /*
   * 舉盾吸收法術：回傳吸收了多少（room.js 的 damage() 在算出這一下的傷害之後問；pc = 攻擊者無視防禦的被動）
   */
  P.lusterGuard = function (v, a, dmg, o, pc, now) {
    const s = v.lus; if (!s || s.murk || !v.blocking || now < v.stunUntil || v.grabbedBy || !a || a === v) return 0;
    if (o.kind === 'bullet' || o.kind === 'melee' || o.kind === 'explosion' || o.kind === 'grab') return 0;      // 普攻由盾直接擋；爆炸、抓取擋不住
    if (o.pierce || o.pure || o.raw || o.slay || (pc && pc.shield)) return 0;                                   // 本來就無視盾牌的
    const w = WEAPONS[v.w]; if (!w.shield || !(w.braceArc > 0) || !this.magical(a, o)) return 0;
    if (Math.abs(angDiff((o.dir || 0) + Math.PI, v.aim)) > w.braceArc * D2R / 2) return 0;                        // 背後、側面來的
    const n = Math.min(dmg, Math.floor(s.n + EPS)); if (n <= 0) return 0;
    this.events.push(['Kab', v.id, n, Math.round(o.x), Math.round(o.y), r2(o.dir || 0)]);
    this.lusterSpend(v, n, now);
    return n;
  };
  // 劍（普攻）真的砍到一個人（room.js 的近戰揮擊）
  P.lusterHit = function (p, w) { if (p.lus && w.luster > 0) this.lusterAdd(p, w.luster); };

  // ------------------------------------------------------------------ 每個 tick
  P.tickLunar = function (p, now) {
    const s = p.lus, L = p.chr.luster;
    if (s && L) {
      if (s.murk) { if (now >= s.murk - EPS) { s.murk = 0; s.n = L.back; this.events.push(['Kmk', p.id, 0]); } }
      else if (!p.blocking && p.alive && s.n < L.max) s.n = Math.min(L.max, s.n + L.regen * DT);
    } else if (s && !L) p.lus = null;                       // 換成別的角色了
    if (p.chr.calmfield && p.alive && !this.murky(p) && now >= p.cfAt) this.calmBurn(p, now);
    if (p.lcb) this.tickCombo(p, now);
    if (p.lan && p.alive) this.tickLance(p, now);
  };
  // 精神穩定場：範圍內敵方的小型召喚物
  P.calmBurn = function (p, now) {
    const F = p.chr.calmfield; p.cfAt = now + F.tick;
    const dmg = F.summon * F.tick; if (!(dmg > 0)) return;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || this.ally(p, q)) continue;
      const sum = STATUS.summonOf(q.chr);
      if (sum && sum.size === 'small' && !q.air && this.distTo(q, p.x, p.y) <= F.radius + PR) {
        this.damage(q, p, dmg, { kind: 'skill', w: MOONFIELD_W, dir: Math.atan2(q.y - p.y, q.x - p.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true, nobonus: true, magic: true });
        if (!p.alive) return;
      }
      const sh = q.sh;                                    // 巫妖的陰影（不是角色，另外算）
      if (sh && sh.up && Math.hypot(sh.x - p.x, sh.y - p.y) <= F.radius + CFG.HIT_R) this.hitShade(q, p, dmg);
    }
  };

  // ------------------------------------------------------------------ Q / E / C
  P.startLunar = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot);
    if (k.kind === 'decon') {
      const s = p.lus;
      if (!s || s.murk || s.n < k.cost - EPS) { ev(0, s && !s.murk ? Math.ceil(k.cost - s.n) : k.cost); return true; }      // 光澤不夠：不發動、不進冷卻
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.reloadEnd = 0; p.blocking = false;
      p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      const e = ev(1, 0), half = k.arc * D2R / 2; let n = 0;
      e.push(Math.round(p.x), Math.round(p.y), r2(p.aim), Math.round(k.range), Math.round(k.arc));
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.gone || q.air || q.bo || this.ally(p, q) || now < q.invulnUntil || (this.story && !this.story.canHurt(q, p)) || (this.tk && this.tkSafe(q))) continue;
        if (q.chr.dragonkin || q.chr.unshaken) continue;   // 完全免疫負面狀態的
        const br = this.bodyR(q), qn = this.nearArc(q, p.x, p.y, p.aim, half, k.range + br), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
        if (d > k.range + br || (d > br + PR && Math.abs(angDiff(Math.atan2(dy, dx), p.aim)) > half) || !this.losTo(p.x, p.y, q)) continue;
        n++;
        if (k.blind > 0) { q.flashUntil = Math.max(q.flashUntil, now + k.blind); this.events.push(['fl', q.id, r2(k.blind)]); }
        const firm = !!q.vow || this.steadfast(q);          // 「誓約」、荒魂施放中：只會被致盲
        let cut = 0;
        if (!firm) { cut = this.lunarPurge(q, now); if (k.mute > 0) this.applyMute(q, p, k.mute, now); if (k.panic > 0) this.moonPanic(q, p, k, now); }
        this.events.push(['Kdz', q.id, p.id, cut ? 1 : 0]);
      }
      e[3] = n;
      this.lusterSpend(p, k.cost, now);
      return true;
    }
    if (k.kind === 'escalate') {
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.reloadEnd = 0; p.blocking = false; p.swing = null;
      p.ccd[key] = now + k.cooldown;
      const spot = this.landSpot(p, p.aim, p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range);
      if (this.heist) this.heist.spill(p, 1);              // V0.22：背著的禮物掉一個（和其他躍起的招式一樣）
      p.air = { x0: p.x, y0: p.y, x1: spot.x, y1: spot.y, t0: now, dur: k.leapTime, lunar: { k, slot, uid: u, key } };
      p.kvx = 0; p.kvy = 0; p.dash = null; p.moving = true; p.sprinting = false;
      ev(30, 0).push(r1(p.x), r1(p.y), r1(spot.x), r1(spot.y), r2(k.leapTime));
      return true;
    }
    // transfix：先進瞄準，放開才擲出、才進冷卻
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.altPressT = -1;
    p.lan = { t0: now, k, slot, uid: u, rel: false, on: new Set(), hum: new Map() };
    ev(3, 0);
    return true;
  };

  // 恐慌（V0.66.3）：和聖誕魔人的驚惶是同一個狀態（玩家欄位 pan）
  P.moonPanic = function (q, a, k, now) {
    if (this.moonProof(q)) { this.moonNote(q, 4, now); return false; }
    if (q.chr.positronic || q.absn || !q.alive) return false;
    const until = now + k.panic * this.calmCut(q); if (q.pan && q.pan.until >= until) return false;
    q.pan = { until, by: a.id, bysid: a.sid, slow: k.panicSlow, taken: k.panicTaken, dealt: k.panicDealt, moon: 1 };
    return true;
  };

  /*
   * 強光打斷「持續施放中的法術」（蓄力、瞄準中的由 applyMute → silence 中斷）。只動是法術的（shared/status.js 的 MAGIC.skill）。回傳有沒有打斷東西
   */
  P.lunarPurge = function (q, now) {
    const M = STATUS.MAGIC.skill; let n = 0;
    if (q.sk === 1 || q.chold || q.hw || q.mc || (q.kn && !q.kn.ph)) n++;      // 這幾種接下來會被 silence 中斷
    if (q.bn && M.bloodnight) { const s = q.bn; q.bn = null; this.events.push(['cs', q.id, 2, s.n || 0, s.slot, uidOf(s.k, s.slot)]); n++; }      // 永恆血夜
    if (q.chan && M[q.chan.kind]) { this.endChan(q, now, 2); n++; }              // 噴血流、升空
    if (q.seq && M[q.seq.kind]) { this.brandEnd(q, 2); n++; }                    // 品牌經理施放中的法術
    if (q.kn) { this.keenEnd(q, now, 2); n++; }                                  // 哭聲、噪音
    if (q.swl) { this.swellEnd(q, now, 1); n++; }                                // 越脹越大的頭
    if (q.mz && q.mz.ph > 1) { this.hexBreak(q, now); n++; }                     // 畫到一半的法陣
    if (q.muga) { this.endMuga(q, 2); n++; }                                     // 無我
    if (q.lan && M.transfix) { this.lanceEnd(q, now, 0); n++; }
    return n;
  };

  // ------------------------------------------------------------------ E：落地、連擊
  P.lunarLand = function (p, a, now) {
    const L = a.lunar, k = L.k;
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    let best = null, bd = 1e9;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || now < q.invulnUntil || now < (q.wuUntil || 0) || (this.story && !this.story.canHurt(q, p)) || (this.tk && this.tkSafe(q)) || (this.casino && this.casino.safe(q, p))) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d > k.lock + PR || d >= bd || !this.losTo(p.x, p.y, q)) continue;
      bd = d; best = q;
    }
    if (!best) {
      p.ccd[L.key] = Math.min(p.ccd[L.key], a.t0 + k.emptyCooldown);
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      this.events.push(['cs', p.id, 6, 0, L.slot, L.uid, Math.round(p.x), Math.round(p.y)]);
      return;
    }
    // 落在他正上方（準心就指著他）：面向照躍過來的方向，接下來的連擊會退到 holdDist 的地方站——不然兩個人疊在一起，看不到動作
    p.aim = Math.hypot(best.x - p.x, best.y - p.y) > 6 ? Math.atan2(best.y - p.y, best.x - p.x) : Math.hypot(a.x1 - a.x0, a.y1 - a.y0) > 1 ? Math.atan2(a.y1 - a.y0, a.x1 - a.x0) : p.aim;
    p.lcb = { q: best.id, qsid: best.sid, t0: now, i: 0, n: 0, k, slot: L.slot, uid: L.uid };
    p.swing = null; p.blocking = false;
    this.events.push(['cs', p.id, 1, best.id, L.slot, L.uid, Math.round(p.x), Math.round(p.y)]);
  };
  P.tickCombo = function (p, now) {
    const s = p.lcb, k = s.k, q = who(this, s.q, s.qsid);
    if (!p.alive) { this.comboEnd(p, now, 1); return; }
    if (now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.air || p.xh || p.nl) { this.comboEnd(p, now, 1); return; }
    if (!q || !q.alive || (q.air && !q.air.lunar) || this.distTo(q, p.x, p.y) > k.reach + PR) { this.comboEnd(p, now, 2); return; }
    // 貼著對方：方向鎖在他身上，離太遠就跟上去（走得過去才走）
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
    if (d > 6) p.aim = Math.atan2(dy, dx);
    if (Math.abs(d - k.holdDist) > 1) {                     // 太遠就跟上去、太近（疊在一起）就退開
      const st = Math.max(-260 * DT, Math.min(d - k.holdDist, 260 * DT)), ux = d > 6 ? dx / d : Math.cos(p.aim), uy = d > 6 ? dy / d : Math.sin(p.aim), nx = p.x + ux * st, ny = p.y + uy * st;
      if (!this.map.circleBlocked(nx, ny, this.walkR(p))) { p.x = nx; p.y = ny; }
    }
    p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
    while (p.lcb === s && s.i < k.hits.length && now - s.t0 >= k.hits[s.i] - EPS) {
      const i = s.i++, last = i === k.hits.length - 1;
      const e = ['cs', p.id, 7, i, s.slot, s.uid, q.id, 0];
      this.events.push(e);
      this.damage(q, p, last ? k.lastDamage : k.damage, {
        kind: 'skill', w: skillW(k, s.slot), dir: p.aim, kb: last ? k.knockback : 0, stun: 0, stagger: last ? 0 : k.stagger,
        x: q.x, y: q.y, nocrit: true, fin: last
      });
      if (this.lastDealt > 0) { s.n++; e[7] = 1; }
      if (!p.alive) return;
      if (!q.alive && !last) { this.comboEnd(p, now, 2); return; }
    }
    if (p.lcb === s && s.i >= k.hits.length) this.comboEnd(p, now, 0);
  };
  // why：0 打完、1 自己被打斷（暈眩、抓住、倒下）、2 對方不在了
  P.comboEnd = function (p, now, why) {
    const s = p.lcb; if (!s) return; p.lcb = null;
    if (p.alive) p.lockUntil = Math.max(p.lockUntil, now + s.k.recover);
    this.events.push(['cs', p.id, 2, s.n, s.slot, s.uid, s.q, why]);
  };

  // ------------------------------------------------------------------ C：瞄準、擲出
  P.tickLance = function (p, now) {
    const s = p.lan, k = s.k;
    if (this.cOf(p)[s.slot] !== k) { this.lanceEnd(p, now, 0, true); return; }      // 技能不見了（換角色、模式不能用技能）
    if (now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.xh || p.nl || p.air || p.mute || (p.fear && !p.bo)) { this.lanceEnd(p, now, 0); return; }
    if (p.altPressT >= s.t0) { p.altPressT = -1; this.lanceEnd(p, now, 1); return; }
    if (!(p.bits & SLOT_BITS[s.slot])) s.rel = true;
    if (s.rel && now - s.t0 >= k.draw - EPS) { this.throwLance(p, now); return; }
    // 瞄準線掃到誰：剛掃到的那一下響一聲（同一個人 hum 秒一次）
    const ux = Math.cos(p.aim), uy = Math.sin(p.aim), fl = this.levelOf(p.x, p.y), on = new Set();
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || this.levelOf(q.x, q.y) !== fl || (this.casino && this.casino.apart(p.x, p.y, q.x, q.y))) continue;
      const br = this.bodyR(q), qn = this.nearLine(q, p.x, p.y, ux, uy, k.range), dx = qn.x - p.x, dy = qn.y - p.y, along = dx * ux + dy * uy;
      if (along < 0 || along > k.range + br || Math.abs(dx * uy - dy * ux) > k.width + br + 2) continue;
      on.add(q.id);
      if (!s.on.has(q.id) && now >= (s.hum.get(q.id) || 0)) { s.hum.set(q.id, now + k.hum); this.events.push(['Khm', q.id, p.id]); }
    }
    s.on = on;
  };
  // why：1 自己按右鍵、0 被打斷；quiet = 不進冷卻、不送事件（倒下、技能不見了）
  P.lanceEnd = function (p, now, why, quiet) {
    const s = p.lan; if (!s) return; p.lan = null; p.kPressT[s.slot] = -1;
    if (quiet) return;
    const key = cdKey(s.k, s.slot); p.ccd[key] = Math.max(p.ccd[key], now + (why ? s.k.cancelCooldown : s.k.breakCooldown));
    this.events.push(['cs', p.id, 4, why ? 1 : 0, s.slot, s.uid]);
  };
  P.nextLanceId = function () { this.nextLance = (this.nextLance || 0) % 60000 + 1; return this.nextLance; };
  P.throwLance = function (p, now) {
    const s = p.lan, k = s.k, map = this.map, ang = p.aim, ux = Math.cos(ang), uy = Math.sin(ang);
    p.lan = null; p.kPressT[s.slot] = -1;
    p.ccd[cdKey(k, s.slot)] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    // 穿牆的地方（只給畫面用：牆面炸開一圈裂光）：沿著路徑看哪裡從空地進到牆裡
    const walls = []; let inside = map.circleBlocked(p.x, p.y, 0.5);
    for (let d = WALL_STEP; d <= k.range && walls.length < WALL_MAX; d += WALL_STEP) {
      const x = p.x + ux * d, y = p.y + uy * d;
      if (x < 0 || y < 0 || x > map.PW || y > map.PH) break;
      const b = map.circleBlocked(x, y, 0.5);
      if (b && !inside) walls.push(Math.round(d));
      inside = b;
    }
    const L = { id: this.nextLanceId(), o: p.id, osid: p.sid, x: p.x, y: p.y, ang, ux, uy, left: k.range, k, w: skillW(k, s.slot), hit: new Set(), fl: this.levelOf(p.x, p.y) };
    this.lances.push(L);
    this.events.push(['cs', p.id, 1, L.id, s.slot, s.uid]);
    this.events.push(['Klt', L.id, p.id, r1(p.x), r1(p.y), r2(ang), Math.round(k.range), Math.round(k.speed), walls]);
  };
  // 飛行中的長槍（每個 tick 一次；穿牆）
  P.updateLances = function (now) {
    const list = this.lances; if (!list.length) return;
    for (let i = list.length - 1; i >= 0; i--) {
      const L = list[i], k = L.k, own = who(this, L.o, L.osid), step = Math.min(L.left, k.speed * DT);
      if (!own) { list.splice(i, 1); continue; }           // 擲的人離開房間了
      for (const q of this.players.values()) {
        if (q === own || !q.alive || q.gone || q.air || L.hit.has(q.id) || this.ally(own, q) || this.levelOf(q.x, q.y) !== L.fl || (this.story && !this.story.canHurt(q, own))) continue;
        const br = this.bodyR(q), qn = this.nearLine(q, L.x, L.y, L.ux, L.uy, step), dx = qn.x - L.x, dy = qn.y - L.y, along = dx * L.ux + dy * L.uy;
        if (along < -br || along > step + br || Math.abs(dx * L.uy - dy * L.ux) > k.width + br) continue;
        L.hit.add(q.id);
        const hx = L.x + L.ux * Math.max(0, Math.min(step, along)), hy = L.y + L.uy * Math.max(0, Math.min(step, along));
        this.damage(q, own, k.damage, { kind: 'skill', w: L.w, dir: L.ang, kb: 0, stun: 0, x: hx, y: hy, nocrit: true, noflinch: false, pierce: true, pure: true, raw: true, nobonus: true, fin: true });
        if (this.lastDealt > 0 || !q.alive) this.events.push(['Klh', L.id, q.id, own.id, Math.round(hx), Math.round(hy)]);
      }
      L.x += L.ux * step; L.y += L.uy * step; L.left -= step;
      if (L.left <= EPS || L.x < -8 || L.y < -8 || L.x > this.map.PW + 8 || L.y > this.map.PH + 8) list.splice(i, 1);
    }
  };
  // 瞄準時不多送人：只留自己、隊友、平常畫面範圍內的人（room.js 的 broadcast）
  P.lanceRows = function (p, rows) {
    const out = [];
    for (const r of rows) {
      if (r[0] === p.id || (Math.abs(r[1] - p.x) <= VIEW_X && Math.abs(r[2] - p.y) <= VIEW_Y)) { out.push(r); continue; }
      const q = this.byId.get(r[0]); if (q && this.ally(p, q)) out.push(r);
    }
    return out;
  };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.lunarSnap = function (p, msg, now) {
    let l = null;
    for (const r of msg.p) { const q = this.byId.get(r[0]); if (q && q.lus && q.alive) (l || (l = [])).push([q.id, Math.floor(q.lus.n + EPS), q.lus.murk ? r1(Math.max(0.1, q.lus.murk - now)) : 0]); }
    if (l) msg.mst = l;
    const s = p.lus;
    if (s && p.chr.luster) msg.me.lu = [Math.floor(s.n + EPS), p.chr.luster.max, s.murk ? r2(Math.max(0, s.murk - now)) : 0, p.chr.luster.murky];
    if (p.lan) msg.me.lnc = [r2(now - p.lan.t0), p.lan.k.draw, p.lan.rel ? 1 : 0];
    if (p.lcb) msg.me.lcb = [p.lcb.q, p.lcb.i];
  };
  P.lunarSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'Kab': return e[1] === p.id || this.near(p, e[3], e[4], R);
      case 'Kmk': { if (e[1] === p.id) return true; const q = this.byId.get(e[1]); return !q || this.near(p, q.x, q.y, R); }
      case 'Kim': return e[1] === p.id || this.near(p, e[2], e[3], R);
      case 'Kdz': { if (e[1] === p.id || e[2] === p.id) return true; const q = this.byId.get(e[1]); return !q || this.near(p, q.x, q.y, R); }
      case 'Khm': return e[1] === p.id;
      case 'Klt': {                                          // 路徑附近的人都要收到（長槍會飛過他的畫面）
        if (e[2] === p.id) return true;
        const ux = Math.cos(e[5]), uy = Math.sin(e[5]), t = Math.max(0, Math.min(e[6], (p.x - e[3]) * ux + (p.y - e[4]) * uy));
        return this.near(p, e[3] + ux * t, e[4] + uy * t, R);
      }
      case 'Klh': return e[2] === p.id || e[3] === p.id || this.near(p, e[4], e[5], R + 200);
      default: return undefined;
    }
  };
  P.debugLunar = function (p, d) {
    const now = this.time, L = p.chr.luster;
    if (d.clear) { this.lunarClear(p); if (p.lus && L) { p.lus.n = L.max; p.lus.murk = 0; } }
    if (!p.lus && L) p.lus = { n: L.max, murk: 0 };
    if (!p.lus) return;
    if (Number.isFinite(d.lus)) { p.lus.n = Math.max(0, Math.min(L ? L.max : 100, d.lus)); p.lus.murk = 0; }
    if (Number.isFinite(d.murk)) { if (d.murk > 0) { p.lus.n = 0; p.lus.murk = now + d.murk; } else p.lus.murk = 0; }
  };
  P.debugLunarState = function (p) {
    const now = this.time;
    return {
      luster: p.lus ? p.lus.n : -1, murky: p.lus && p.lus.murk ? p.lus.murk - now : 0,
      combo: p.lcb ? { q: p.lcb.q, i: p.lcb.i, n: p.lcb.n } : null, lance: p.lan ? { t: now - p.lan.t0, rel: p.lan.rel } : null,
      leap: !!(p.air && p.air.lunar), lances: this.lances.length
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  // 月長石：混亂、魅惑、恐懼、驚惶擋在進來的地方；精神穩定場：隊友身上的時間打折
  const applyFear = P.applyFear, applyCharm = P.applyCharm, applyFlee = P.applyFlee, panic = P.panic, mothDaze = P.mothDaze, silence = P.silence, interrupt = P.interrupt;
  P.applyFear = function (v, a, k, pw, now) {
    if (this.moonProof(v)) { this.moonNote(v, 1, now); return false; }
    const c = this.calmCut(v); if (c < 1) k = Object.assign({}, k, { duration: k.duration * c });
    return applyFear.call(this, v, a, k, pw, now);
  };
  if (applyCharm) P.applyCharm = function (v, a, t, now, src, leech) {
    if (this.moonProof(v)) { if (a && a !== v && a.chr.charm && t > 0) this.moonNote(v, 2, now); return false; }
    return applyCharm.call(this, v, a, t * this.calmCut(v), now, src, leech);
  };
  if (applyFlee) P.applyFlee = function (v, a, t, speed, now) {
    if (this.moonProof(v)) { if (a !== v && t > 0) this.moonNote(v, 3, now); return false; }
    return applyFlee.call(this, v, a, t * this.calmCut(v), speed, now);
  };
  // 驚惶是站在他旁邊就一直續的：在精神穩定場裡，離開之後留下來的時間打折
  if (panic) P.panic = function (q, a, now) {
    if (this.moonProof(q)) { if (a && a.chr.terror) this.moonNote(q, 4, now); return false; }
    const old = q.pan, r = panic.call(this, q, a, now), c = this.calmCut(q);
    if (c < 1 && q.pan && a && a.chr.terror) q.pan.until = now + a.chr.terror.linger * c;
    if (old && old.moon && q.pan !== old && old.until > q.pan.until) q.pan = old;      // V0.66.3：強光的恐慌還比較久，不要被蓋短
    return r;
  };
  // 生蝶滿層：混亂、暈眩、哀傷都沒有（蝴蝶照樣停、照樣清空）
  if (mothDaze) P.mothDaze = function (v, a, t, stun, grief, now) {
    if (this.moonProof(v)) { this.moonNote(v, 5, now); return; }
    return mothDaze.call(this, v, a, t, stun, grief, now);
  };
  // 被震懾、混亂：瞄準中的長槍放下（比較長的冷卻）
  P.silence = function (p, now) { if (p.lan) this.lanceEnd(p, now, 0); return silence.call(this, p, now); };
  // 被抓住：瞄準、連擊都中斷
  P.interrupt = function (q, now) { if (q.lan) this.lanceEnd(q, now, 0); if (q.lcb) this.comboEnd(q, now, 1); return interrupt.call(this, q, now); };
}

module.exports = { install, LUNAR_KINDS };
