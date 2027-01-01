'use strict';
/*
 * PIXEL ARENA V0.12 - 角色「魅魔」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 這裡的每一段都只看「角色資料的欄位」「技能的 kind」「武器資料的欄位」，不看角色 id：任何角色在 shared/characters.js 寫了這些欄位就會有同樣的效果，
 * 數字全部從資料來。這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們
 * （找「V0.12」就看得到每一個接點）。
 *
 * ── 被動（角色資料的欄位）─────────────────────────────────────
 *   craving  貪求：p.cvK = 這一條命用主動技能擊殺幾人、p.cvS = 現在第幾階（沒有這個被動 = 0）。出生就是第 1 階（room.js 的 equip → lureEquip），
 *            擊殺時 lureKill（room.js 的 kill()；傷害的 o.act = 這一下是主動技能造成的；喪屍、召喚物、Boss 的小怪不算）。
 *            每一階累加的效果（CHARS.cravingMods）：生命上限（lureEquip／lureStageUp）、普攻速度（attackCd）、移動速度（lureMove）、
 *            技能冷卻（lureCd）、攻擊範圍（近戰的距離、槍的射程）、造成的傷害（lureDealt）、abject 的機率、解鎖武器（weaponOpen）、解鎖第二套技能組（trySwap）
 *   noble    升到 at 階時獲得的狀態：技能的範圍與施放距離 × skillRange（lureRange），持續到死亡
 *   abject   自我卑賤化：造成傷害的那一下（持續傷害的每一跳不算）有機率讓對方流血（走既有的 applyBleed）並減速 q.abj，同一個人 lock 秒內最多一次（q.abjAt）
 * ── 共通狀態「魅惑」（任何角色都可能）────────────────────────────
 *   q.charm = { until, by, bysid, leech 這段時間他受到的傷害有多少轉成對方的生命, acc, speed, stop, immune }
 *   不能操作（updatePlayer 當成被暈眩處理：揮擊、蓄力、抓取全部中斷；動作代號 ACT.LURE，自己的輸入不會讓他移動），
 *   每個 tick 由伺服器帶著走向魅惑他的人（tickCharm）。結束後 immune 秒內不會再被魅惑（q.charmFree）。「不屈」照暈眩的倍率縮短。
 *   魅惑不了的人：Boss、無敵中、滯空中、被抓住、被釘住（血之冊封）、升空中、在血繭裡、「誓約」生效中、已經被魅惑、還在免疫時間裡
 * ── 主動技能（kind）──────────────────────────────────────────
 *   kiss   飛吻：this.kisses 的一筆（updateKisses 每個 tick 往前飛，撞到第一個敵人：傷害 + 魅惑）
 *   abyss  深淵：this.pits 的一筆（updatePits：減速 q.pitS、往中心拉、每 tick 秒一次傷害、待滿 stay 秒魅惑）
 *   haze   香霧：先蓄力（共用 p.hw，room.js 的 updateHurlWind 時間到交給 lureRelease）→ p.hz 跟著自己走（tickHaze：每 every 秒一層慾望，滿了就魅惑 + 抽血）
 *   pride  烙印：q.bow = { until, by, bysid, bonus }（lureDealt：烙印的人對他的傷害提高）
 *   wrath  躍起砸地：用滯空的狀態 p.air = { wrath: {…} }（room.js 的 updateAir 落地時呼叫 wrathLand）
 *   envy   奪取：q.envd = { until, weaken, by }（對方傷害與移速降低）、p.envy = { until, boost }（自己提高）、震懾（既有的 applyMute）、搶走限時增益（stealBuffs）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['crv', 玩家, 現在第幾階, 用主動技能擊殺幾人, 原因（1 升階、3 測試指令）, 1 = 這一次獲得了 noble 的狀態]      升階
 *   ['stl', 玩家, 要第幾階]                                              按了 X 但第二套技能組還鎖著（只送給自己）
 *   ['chm', 被魅惑的人, 幾秒, 誰, 來源（1 飛吻、2 深淵、3 香霧、0 測試指令）]    被魅惑
 *   ['chx', 被魅惑的人]                                                  魅惑結束
 *   ['lch', 回復的人, 回復多少, 從誰身上, 來源（0 魅惑期間的傷害、1 武器的 hitHeal）]   回復生命
 *   ['abj', 被施加的人, 幾秒, 誰]                                         卑賤之物（流血的每一跳是 'hit' 事件，武器代號是流血）
 *   ['bow', 被烙印的人, 幾秒, 誰]                                         俯首
 *   ['env', 施放者, 目標, 幾秒, 搶到幾個限時增益, 自己的加成 %]            嫉妒的奪取生效
 *   ['dsr', 目標, 現在幾層慾望, 誰]                                       慾望層數變了（0 = 清掉）
 *   ['dsx', 目標, 誰, 抽走多少, 回復多少]                                 慾望滿了：抽走生命
 *   ['kis', 主人, 階段（2 打中、0 消失）, x, y, 飛吻的編號, 打中誰]         飛吻結束（飛出去的那一刻看 'cs' 階段 1）
 *   ['pit', 主人, 0, x, y, 深淵的編號]                                    深淵消失（打開的那一刻看 'cs' 階段 1）
 *   ['cs', 施放者, 階段, 數字, 格, uid, …]  照 room.js 的格式；這幾種技能用到的階段：
 *     1  發動。kiss：後面是方向、x、y、最遠飛多遠、速度、飛吻的編號
 *              abyss：後面是圓心 x、y、半徑、幾秒後成形、持續幾秒、深淵的編號
 *              pride / envy：數字 = 目標，後面是目標的 x、y（envy 再多一個：搶到幾個）
 *     5  haze：開始蓄力（數字 = 蓄力秒數）       4  haze：蓄力取消或被打斷
 *     6  pride / envy：準心附近沒有目標（不進冷卻）
 *     30 wrath：躍起（數字 = 砸向哪個被烙印的人，0 = 沒有；後面是起點 x、y、落點 x、y、滯空秒數、半徑）
 *     31 wrath：落地（數字 = 打中幾人；後面是 x、y、半徑、生命越低多出來的傷害 %）
 *     32 haze：香霧散出來（數字 = 持續秒數；後面是半徑）      33 haze：香霧結束（數字 = 原因：0 時間到、1 死亡、3 技能不見了）
 * 快照：
 *   sx  [[玩家, 狀態位元], …]（只列位元不是 0 的人；位元見 shared/characters.js 的 LURE／lureOf）：
 *       被魅惑、卑賤之物、俯首、被奪取、慾望幾層、craving 第幾階、noble 生效中、奪取的加成中、香霧展開中
 *   ab  場上的深淵 [[編號, 主人, x, y, 半徑, 還剩幾秒, 還要幾秒才成形], …]（有才送，每一次都送）
 *   給自己的：me.cv [第幾階, 用主動技能擊殺幾人, 離下一階還差幾人（0 = 最高階）]、me.cz [被魅惑還剩幾秒, 誰]、me.aj 卑賤之物還剩幾秒、
 *             me.bw 俯首還剩幾秒、me.ed 被奪取還剩幾秒、me.eb [奪取的加成還剩幾秒, 加成 %]、me.hz 香霧還剩幾秒、me.ds 自己身上的慾望幾層、
 *             me.cm 移動速度倍率（原本只有減速，V0.12 起連加速也算在裡面，不是 1 就送）
 *   'shot' 事件第 8 個數字（有才送，這時第 7 個補 0）：這一發的射程（craving 的攻擊範圍讓它比武器資料寫的遠）
 *
 * 測試指令（PA_TEST_HOOKS）：lure { kills, charm: 幾秒（by: 誰；0 = 解除）, free: 1（清掉魅惑免疫）, abject: 幾秒, bow: 幾秒, envied: 幾秒, envy: 幾秒,
 *                                  roll: 'always' | 'off' | 'normal'（整個房間：卑賤之物的機率）}
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const DT = CFG.DT, PR = CFG.PLAYER_R;
const LURE_KINDS = { kiss: 1, abyss: 1, haze: 1, pride: 1, wrath: 1, envy: 1 };
const KISS_STEP = 4;             // 飛吻的碰撞檢查間距（像素）
const PIT_HOLD = 0.15;           // 深淵的減速每個 tick 重新給，離開之後留這麼久
const SRC = { TEST: 0, KISS: 1, ABYSS: 2, HAZE: 3 };

function install(Room, T) {
  const { EPS, r1, r2, uidOf, cdKey, skillW } = T;
  const P = Room.prototype;

  // ------------------------------------------------------------------ 共用的小工具
  // 這個人現在的 craving 效果（沒有這個被動 = 全部沒有）
  P.lureMods = function (p) { return CHARS.cravingMods(p.chr.craving, p.cvS); };
  // 技能的範圍與施放距離倍率（被動 noble 生效之後）
  P.lureRange = function (p) { return CHARS.skillRangeMult(p.chr, p.cvS); };
  // 這一招現在的冷卻（craving 升階之後打折）
  P.lureCd = function (p, k) { return k.cooldown * (p.cvS ? this.lureMods(p).cooldown : 1); };
  // 這把武器照 craving 的階段能不能用（room.js 的 weaponOpen）
  P.lureWeaponOpen = function (p, idx) { return !p.chr.stageLocks || CHARS.stageWeaponOpen(p.chr, WEAPONS[idx].id, p.cvS); };
  // 攻擊範圍的倍率（近戰的距離、槍的射程）
  P.lureReach = function (p) { return p.cvS ? this.lureMods(p).range : 1; };
  // 這個物件記的主人還在不在（編號會重複用，所以連線編號也要對）
  function ownerOf(room, id, sid) { const o = room.byId.get(id); return o && o.sid === sid ? o : null; }

  // 快照 sx 清單裡這個人的狀態位元（0 = 不用列）
  P.lureBits = function (p) {
    if (!(p.cvS || p.charm || p.abj || p.bow || p.envd || p.des || p.envy || p.hz || p.hxf || p.topUntil || p.pan || p.ember || p.sear || p.tangle || p.sled || p.toy || p.empt || p.huh || p.scar || p.unb || p.vex || p.gol || this.mikoOn(p))) return 0;
    return CHARS.lureBits({
      ...this.mikoBits(p),                                // V0.27（server/miko.js）
      ...this.yuleBits(p),                                // V0.21（server/yulefiend.js）
      ...this.phBits(p),                                  // V0.43（server/phantom.js）
      ...this.goBits(p),                                  // V0.45（server/goliath.js）
      huh: this.time < p.huh,                             // V0.32（server/maggot.js）
      topple: this.time < p.topUntil, flee: !!p.charm && !!p.charm.flee,      // V0.17（server/skinwalker.js）
      charm: !!p.charm && !p.charm.flee, abject: !!p.abj, bow: !!p.bow, envied: !!p.envd, desire: p.des ? p.des.n : 0,
      stage: p.cvS, noble: CHARS.nobleOn(p.chr, p.cvS), envy: !!p.envy, haze: !!p.hz, hexfire: !!p.hxf      // hexfire：V0.16 魔彈的火（server/marksman.js）
    });
  };

  // 移動速度：加速的部分（craving 的階段、奪取的加成）；減速的部分接在 room.js 的 slowOf
  P.lureMove = function (p) { return (p.cvS ? this.lureMods(p).moveMult : 1) * (p.envy ? 1 + p.envy.boost : 1) * this.skinMove(p) * this.yuleMove(p) * this.mikoMove(p) * this.fateMove(p) * (this.heist ? this.heist.slow(p) : 1); };      // skinMove：V0.17 穿著別人的皮就用他的速度走
  P.lureSlow = function (p, now) {
    return (p.abj && now < p.abj.until ? 1 - p.abj.slow : 1) * (p.pitS && now < p.pitS.until ? 1 - p.pitS.slow : 1) * (p.envd && now < p.envd.until ? 1 - p.envd.weaken : 1);
  };
  // 造成的傷害倍率：craving 的階段、奪取的加成、自己被奪取、對方身上有自己烙的「俯首」
  P.lureDealt = function (a, v, now) {
    let m = a.cvS ? this.lureMods(a).damage : 1;
    if (a.envy) m *= 1 + a.envy.boost;
    if (a.envd && now < a.envd.until) m *= 1 - a.envd.weaken;
    if (v.bow && v.bow.by === a.id && v.bow.bysid === a.sid && now < v.bow.until) m *= 1 + v.bow.bonus;
    return m;
  };

  // ------------------------------------------------------------------ 被動 craving（貪求）
  // equip() 裡算生命上限之前呼叫：階段跟著這一條命的擊殺數走；鎖著的技能組換回第一套
  P.lureEquip = function (p) {
    const C = p.chr.craving;
    if (!C) { p.cvS = 0; p.cvK = 0; if (p.hz && !p.chr.allSkills.some(k => k === p.hz.k)) this.endHaze(p, 3); return; }
    p.cvS = CHARS.cravingStage(C, p.cvK);
    p.maxHp += this.lureMods(p).hpAdd;
    if (p.gi && !CHARS.setOpen(p.chr, p.cvS, p.tr)) p.gi = 0;
    if (p.hz && !p.chr.allSkills.some(k => k === p.hz.k)) this.endHaze(p, 3);
  };
  // 重生、死亡：這一條命累積的東西清掉
  P.lureClear = function (p) {
    if (p.hz) this.endHaze(p, 1);
    p.cvK = 0; if (p.cvS > 1) p.cvS = 1;                 // 階段馬上回到第一階（倒下的那幾秒快照也是第一階；生命上限等重生時 equip 重算）
    p.charm = null; p.abj = null; p.bow = null; p.envd = null; p.envy = null; p.des = null; p.pitS = null;
  };
  // 測試指令 reset：自己放在場上的東西收掉，階段回到剛出生的樣子
  P.lureReset = function (p) {
    this.kisses = this.kisses.filter(b => b.o !== p.id); this.pits = this.pits.filter(z => z.o !== p.id);
    const was = this.lureMods(p).hpAdd;
    this.lureClear(p); p.charmFree = 0; p.abjAt = 0;
    if (!p.chr.craving) return;
    p.cvS = 1; p.maxHp = Math.max(1, p.maxHp - was + this.lureMods(p).hpAdd);
    if (p.slots && !this.weaponOpen(p, p.w)) p.w = p.slots[0];
  };
  // 升到第 st 階：效果先套上（生命上限多出來的，現有生命也加上同樣的量）
  P.lureStageUp = function (p, st, why) {
    const C = p.chr.craving, before = this.lureMods(p), was = p.cvS, nobleWas = CHARS.nobleOn(p.chr, was);
    p.cvS = Math.max(1, Math.min(C.tiers.length, st));
    const add = this.lureMods(p).hpAdd - before.hpAdd;
    if (add) { p.maxHp = Math.max(1, p.maxHp + add); p.hp = Math.max(1, Math.min(p.maxHp, p.hp + Math.max(0, add))); }
    if (p.gi && !CHARS.setOpen(p.chr, p.cvS, p.tr)) { p.gi = 0; this.syncSkills(p); }
    if (!this.weaponOpen(p, p.w) && p.slots) { const w0 = p.slots.find(i => this.weaponOpen(p, i)); if (w0 !== undefined && w0 !== p.w) this.setWeapon(p, w0); }
    this.events.push(['crv', p.id, p.cvS, p.cvK, why || 1, !nobleWas && CHARS.nobleOn(p.chr, p.cvS) ? 1 : 0]);
  };
  // 用主動技能擊殺了一個人（room.js 的 kill()）
  P.lureKill = function (a) {
    const C = a.chr.craving;
    if (!C || !a.alive) return;
    a.cvK++;
    const st = CHARS.cravingStage(C, a.cvK);
    if (st > a.cvS) this.lureStageUp(a, st, 1);
  };

  // ------------------------------------------------------------------ 共通狀態「魅惑」
  P.charmable = function (v, now) {
    if (!v.alive || v.bo || v.charm || now < v.charmFree) return false;
    if (now < v.invulnUntil || now < v.wuUntil || v.air || v.grabbedBy || v.pin || v.vow) return false;
    return !this.aloft(v) && !this.shellOf(v) && !this.steadfast(v);
  };
  /*
   * 讓 v 被 a 魅惑 t 秒（a 的角色資料要有 charm）。回傳 true = 真的魅惑到了。
   * leech：這段時間 v 受到的傷害有多少轉成 a 的生命（誰打的都算）
   */
  P.applyCharm = function (v, a, t, now, src, leech) {
    const C = a && a.chr.charm;
    if (!C || !(t > 0) || !a.alive || a === v || !this.charmable(v, now)) return false;
    const rs = v.chr.resist;
    t *= rs ? rs.stun : 1;                                // 「不屈」這一類：照暈眩的倍率縮短（溫迪戈減半）
    if (!(t > 0)) return false;
    v.charm = { until: now + t, by: a.id, bysid: a.sid, leech: leech || 0, acc: 0, speed: C.speed, stop: C.stop, immune: C.immune };
    this.interrupt(v, now);                              // 蓄力、瞄準、施放到一半的技能中斷
    if (v.ride) this.dismount(v, now, 3);                // 騎在馬上的摔下來（V0.11）
    v.swing = null; v.blocking = false; v.kPressT[0] = v.kPressT[1] = v.kPressT[2] = -1; v.firePressT = -1;
    this.events.push(['chm', v.id, r2(t), a.id, src || 0]);
    return true;
  };
  // immune：要不要給結束後的免疫時間（死亡、重生時清掉的不用）
  P.endCharm = function (p, now) {
    const c = p.charm;
    if (!c) return;
    p.charm = null; p.charmFree = Math.max(p.charmFree, now + c.immune); p.moving = false;
    this.events.push(['chx', p.id]);
  };
  // 每個 tick：時間到、魅惑他的人不在了就結束；不然往那個人走過去
  P.tickCharm = function (p, now) {
    const c = p.charm, o = c.flee ? { x: c.fx, y: c.fy, alive: true } : ownerOf(this, c.by, c.bysid);      // V0.17：恐懼（flee）——從撕皮的那個位置往外逃
    if (now >= c.until - EPS || !o || !o.alive) { this.endCharm(p, now); return; }
    let dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
    if (c.flee && !c.inward) { if (d > 0.5) { dx = -dx; dy = -dy; } else { dx = -Math.cos(p.aim); dy = -Math.sin(p.aim); d = 1; } }
    if (d > 0.5) p.aim = Math.atan2(dy, dx);
    p.moving = false; p.sprinting = false;
    if (p.grabbedBy || p.nl || now < p.stunUntil || (d <= c.stop && (!c.flee || c.inward))) return;      // V0.65：inward——國度的恐懼，往中心跑
    const sp = Math.min(c.flee && !c.inward ? 1e9 : d - c.stop, CFG.BASE_SPEED * p.eq.moveMult * c.speed * this.slowOf(p) * DT);
    if (sp <= 0) return;
    const mx = dx / d * sp, my = dy / d * sp;
    const s = p.eq.phase ? this.map.movePhase(p.x, p.y, mx, my, this.walkR(p)) : this.map.moveCircle(p.x, p.y, mx, my, this.walkR(p));
    p.x = s.x; p.y = s.y; p.moving = true;
  };
  // 被魅惑的人受到傷害（room.js 的 damage()）：一部分轉成魅惑他的人的生命
  P.charmLeech = function (v, took, now) {
    const c = v.charm, o = ownerOf(this, c.by, c.bysid);
    if (!o || !o.alive || !this.canHeal(o)) { c.acc = 0; return; }
    c.acc += took * c.leech;
    const h = Math.floor(c.acc + EPS);
    if (h <= 0) return;
    c.acc -= h;
    const got = this.heal(o, h);
    if (got.hp + got.ov > 0) this.events.push(['lch', o.id, got.hp + got.ov, v.id, 0]);
  };
  // 武器的 hitHeal（暴食的渴望）：真的打到人就回復生命（room.js 的 damage()）
  P.hitHeal = function (a, v, n) {
    if (!this.canHeal(a)) return;
    const got = this.heal(a, n);
    if (got.hp + got.ov > 0) this.events.push(['lch', a.id, got.hp + got.ov, v.id, 1]);
  };

  // ------------------------------------------------------------------ 被動 abject（自我卑賤化）
  // a 的這一下真的打到 v（room.js 的 damage()）：有機率施加「卑賤之物」
  P.tryAbject = function (v, a, now) {
    const A = a.chr.abject;
    if (now < v.abjAt - EPS || !v.alive) return false;
    const chance = Math.min(1, A.chance * (a.cvS ? this.lureMods(a).abject : 1));
    const roll = this.abjRoll === 'always' ? 0 : (this.abjRoll === 'off' ? 1 : Math.random());
    if (roll >= chance) return false;
    v.abjAt = now + A.lock;
    v.abj = { until: now + A.time, slow: A.slow, by: a.id };
    if (A.bleedDps > 0) this.applyBleed(v, a, A, now);
    this.events.push(['abj', v.id, r2(A.time), a.id]);
    return true;
  };

  // ------------------------------------------------------------------ 每個 tick（room.js 的 updatePlayer 前段）：身上的狀態到期、香霧、被魅惑的人往前走
  P.tickLure = function (p, now) {
    if (p.abj && now >= p.abj.until - EPS) p.abj = null;
    if (p.bow && now >= p.bow.until - EPS) p.bow = null;
    if (p.envd && now >= p.envd.until - EPS) p.envd = null;
    if (p.envy && now >= p.envy.until - EPS) p.envy = null;
    if (p.pitS && now >= p.pitS.until - EPS) p.pitS = null;
    if (p.des && now >= p.des.until - EPS) p.des = null;
    if (p.hz) this.tickHaze(p, now);
    if (p.charm && p.alive) this.tickCharm(p, now);
  };

  // ------------------------------------------------------------------ 主動技能
  /*
   * 準心附近的一名敵人（pride、envy）：離自己 range 以內、離準心 pick 以內，離準心最近的那一個；walls = 中間不能隔著牆。
   * 客戶端沒送準心距離（電腦對手）就改看瞄準的那條線。無敵、滯空、升空、在血繭裡的人指定不到
   */
  P.lureTarget = function (p, range, pick, walls, now) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const ad = p.aimD > 0 ? Math.min(p.aimD, range) : 0, cx = p.x + ux * ad, cy = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || !q.alive || q.air || q.gone) continue;
      if (now < q.invulnUntil || now < q.wuUntil || this.aloft(q) || this.shellOf(q)) continue;
      const qn = ad > 0 ? this.closest(q, cx, cy) : this.nearLine(q, p.x, p.y, ux, uy, range), dx = qn.x - p.x, dy = qn.y - p.y;
      if (Math.hypot(dx, dy) > range + PR) continue;
      let sc;
      if (ad > 0) sc = Math.hypot(qn.x - cx, qn.y - cy);
      else { const along = Math.max(0, Math.min(range, dx * ux + dy * uy)); sc = Math.hypot(dx - ux * along, dy - uy * along); }
      if (sc > pick + PR || sc >= bestS) continue;
      if (walls && !this.losTo(p.x, p.y, q)) continue;
      best = q; bestS = sc;
    }
    return best;
  };

  // startCharSkill 交過來（冷卻已經檢查過）。回傳 true = 這次按鍵處理掉了
  P.startLure = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), ck = cdKey(k, slot), w = skillW(k, slot), rm = this.lureRange(p);
    const begin = () => {
      p.ccd[ck] = now + this.lureCd(p, k);
      if (p.invulnUntil > now) p.invulnUntil = now;
      if (p.focus) this.endFocus(p, 0);
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      p.reloadEnd = 0; p.blocking = false;
      if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    };
    if (k.kind === 'haze') {                             // 粉紅慾望：先蓄力，時間到自動散出來、那時候才進冷卻
      if (p.hz) return true;
      p.hw = { t0: now, slot, k }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      if (p.invulnUntil > now) p.invulnUntil = now;
      ev(5, r2(k.charge));
      return true;
    }
    if (k.kind === 'kiss') {
      begin();
      const id = this.nextKiss++; if (this.nextKiss > 60000) this.nextKiss = 1;
      const range = k.range * rm;
      this.kisses.push({ id, o: p.id, osid: p.sid, x: p.x, y: p.y, ang: p.aim, left: range, k, w });
      ev(1, 0).push(r2(p.aim), r1(p.x), r1(p.y), Math.round(range), Math.round(k.speed), id);
      return true;
    }
    if (k.kind === 'abyss') {
      begin();
      const map = this.map, reach = k.range * rm, d = p.aimD > 0 ? Math.min(p.aimD, reach) : reach * 0.6;
      const x = Math.max(PR + 1, Math.min(map.PW - PR - 1, p.x + Math.cos(p.aim) * d)), y = Math.max(PR + 1, Math.min(map.PH - PR - 1, p.y + Math.sin(p.aim) * d));
      const id = this.nextPit++; if (this.nextPit > 60000) this.nextPit = 1;
      const r = Math.round(k.radius * rm), from = now + k.delay;
      this.pits.push({ id, o: p.id, osid: p.sid, x, y, r, from, until: from + k.duration, next: from, k, w, stay: new Map() });      // 成形的那一刻就結算第一次（4 秒一共 8 次）
      ev(1, 0).push(r1(x), r1(y), r, r2(k.delay), r2(k.duration), id);
      return true;
    }
    if (k.kind === 'pride' || k.kind === 'envy') {
      const q = this.lureTarget(p, k.range * rm, k.pick, k.walls, now);
      if (!q) { ev(6, 0); return true; }                 // 沒有目標：不發動、不進冷卻
      begin();
      p.aim = Math.atan2(q.y - p.y, q.x - p.x);
      const dir = p.aim, e = ev(1, q.id);
      e.push(r1(q.x), r1(q.y));
      const res = this.damage(q, p, k.damage, { kind: 'skill', w, dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, act: true });
      if (k.kind === 'pride') {
        if (res !== 3 && q.alive) {
          q.bow = { until: now + k.mark, by: p.id, bysid: p.sid, bonus: k.bonus };
          this.events.push(['bow', q.id, r2(k.mark), p.id]);
        }
        return true;
      }
      let n = 0;
      if (res !== 3 && q.alive) {
        q.envd = { until: now + k.duration, weaken: k.weaken, by: p.id };
        if (k.mute > 0) this.applyMute(q, p, k.mute, now);
        n = Math.min(k.stealMax, this.stealBuffs(q, now));
      }
      const boost = k.boost + k.stealBonus * n;
      p.envy = { until: now + k.duration, boost, k, uid: u, slot };
      e.push(n);
      this.events.push(['env', p.id, q.id, r2(k.duration), n, Math.round(boost * 100)]);
      return true;
    }
    if (k.kind === 'wrath') {
      // 有自己烙的「俯首」目標（markRange 以內）：直接砸向他；不然朝準心跳（最遠 range）
      let tgt = null, td = 1e9;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || !q.bow || q.bow.by !== p.id || q.bow.bysid !== p.sid || now >= q.bow.until || this.ally(p, q)) continue;
        const d = this.distTo(q, p.x, p.y);
        if (d <= k.markRange * rm + PR && d < td) { tgt = q; td = d; }
      }
      begin();
      let spot;
      if (tgt) { const a = Math.atan2(tgt.y - p.y, tgt.x - p.x); if (td > 0.5) p.aim = a; spot = this.landSpot(p, p.aim, Math.max(0, td - k.landDist)); }
      else { const reach = k.range * rm; spot = this.landSpot(p, p.aim, p.aimD > 0 ? Math.min(p.aimD, reach) : reach); }
      const r = Math.round(k.radius * rm);
      if (this.heist) this.heist.spill(p, 1);            // V0.22
      p.air = { x0: p.x, y0: p.y, x1: spot.x, y1: spot.y, t0: now, dur: k.leapTime, wrath: { k, slot, uid: u, w, r } };
      p.kvx = 0; p.kvy = 0; p.swing = null; p.dash = null; p.moving = true; p.sprinting = false;
      ev(30, tgt ? tgt.id : 0).push(r1(p.x), r1(p.y), r1(spot.x), r1(spot.y), r2(k.leapTime), r);
      return true;
    }
    return true;
  };

  // 搶走 q 身上的限時增益（讓它們馬上結束）：回傳搶到幾個。角色被動累積的層數和階段不算
  P.stealBuffs = function (q, now) {
    let n = 0;
    if (q.buff) { q.buff.until = now; n++; }             // 一般的強化（下一個 tick 由 tickChar 收掉、送結束的事件）
    if (q.emp) { q.emp.until = now; n++; }               // 強化武器（猩紅之爪）
    if (q.frz) { q.frz.until = now; n++; }               // 飢餓狂暴
    if (q.od) { q.od.until = now; n++; }                 // 超速進擊
    if (q.vow) { q.vow.until = now; n++; }               // 誓約
    if (q.ride) { this.dismount(q, now, 3); n++; }       // 騎乘（V0.11）
    if (q.envy) { q.envy = null; n++; }                  // 別的魅魔的奪取加成
    return n;
  };

  // 香霧蓄力完成（room.js 的 updateHurlWind）：散出來，跟著自己走
  P.lureRelease = function (p, h, now) {
    const k = h.k, u = uidOf(k, h.slot), r = Math.round(k.radius * this.lureRange(p));
    p.ccd[cdKey(k, h.slot)] = now + this.lureCd(p, k);
    p.hz = { until: now + k.duration, k, slot: h.slot, uid: u, w: skillW(k, h.slot), r, t: new Map(), n: new Map(), done: new Set() };
    this.events.push(['cs', p.id, 32, r2(k.duration), h.slot, u, r]);
  };
  P.endHaze = function (p, why) {
    const z = p.hz;
    if (!z) return;
    p.hz = null;
    for (const id of z.n.keys()) { const q = this.byId.get(id); if (q && q.des && q.des.by === p.id) { q.des = null; this.events.push(['dsr', q.id, 0, p.id]); } }
    this.events.push(['cs', p.id, 33, why || 0, z.slot, z.uid]);
  };
  P.tickHaze = function (p, now) {
    const z = p.hz, k = z.k;
    if (now >= z.until - EPS) { this.endHaze(p, 0); return; }
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || q.gone || this.ally(p, q) || z.done.has(q.id)) continue;
      if (this.distTo(q, p.x, p.y) > z.r + PR) continue;
      let t = (z.t.get(q.id) || 0) + DT, n = z.n.get(q.id) || 0, up = false;
      while (t >= k.every - EPS && n < k.stacks) { t -= k.every; n++; up = true; }
      z.t.set(q.id, t);
      if (!up) continue;
      z.n.set(q.id, n);
      if (n < k.stacks) { q.des = { n, by: p.id, until: z.until + 0.1 }; this.events.push(['dsr', q.id, n, p.id]); continue; }
      // 慾望滿了：魅惑，並抽走生命（固定傷害），自己回復其中一部分。每人每次施放只有一次
      z.done.add(q.id); q.des = null;
      this.events.push(['dsr', q.id, 0, p.id]);
      if (k.charm > 0) this.applyCharm(q, p, k.charm, now, SRC.HAZE, 0);
      if (k.drain > 0) {
        this.damage(q, p, k.drain, { kind: 'skill', w: z.w, dir: Math.atan2(p.y - q.y, p.x - q.x), kb: 0, stun: 0, x: q.x, y: q.y, pure: true, nocrit: true, nocombo: true, nobonus: true, act: true });
        const took = this.lastDealt, got = p.alive && took > 0 ? this.heal(p, Math.round(took * k.heal)) : { hp: 0, ov: 0 };
        this.events.push(['dsx', q.id, p.id, took, got.hp + got.ov]);
      }
      if (!p.alive || !p.hz) return;
    }
  };

  // 躍起俯衝的落地（room.js 的 updateAir）：圓圈內的敵人受到傷害並被擊飛，牆與掩體擋得住。自己生命越低傷害越高
  P.wrathLand = function (p, a, now) {
    const m = a.wrath, k = m.k, map = this.map;
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    const bonus = k.lowHp * Math.max(0, Math.min(1, 1 - p.hp / p.maxHp)), dmg = k.damage * (1 + bonus);
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d > m.r + PR || !this.losTo(p.x, p.y, q)) continue;
      const dir = d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim;
      const free = !q.grabbedBy && !q.pin && !q.nl && !q.vow && !this.steadfast(q) && !this.aloft(q) && !this.unmovable(q);
      const res = this.damage(q, p, dmg, { kind: 'skill', w: m.w, dir, kb: k.knockback, stun: k.stun, x: q.x, y: q.y, nocrit: true, fin: true, act: true });
      if (res === 3) continue;
      n++;
      if (q.alive && free && now < q.stunUntil) this.events.push(['la', q.id, r2(q.stunUntil - now), r2(dir), p.id]);      // 擊飛（畫面上整個人彈起來；V0.11 的事件）
      if (!p.alive) return;
    }
    this.aoeShades(p, p.x, p.y, m.r, dmg, true);
    this.events.push(['cs', p.id, 31, n, m.slot, m.uid, r1(p.x), r1(p.y), m.r, Math.round(bonus * 100)]);
  };

  // ------------------------------------------------------------------ 留在場上的東西：飛吻、深淵
  P.updateKisses = function (now) {
    const ks = this.kisses;
    if (!ks.length) return;
    const map = this.map;
    let keep = 0;
    for (let i = 0; i < ks.length; i++) {
      const b = ks[i], k = b.k, ux = Math.cos(b.ang), uy = Math.sin(b.ang);
      let go = Math.min(b.left, k.speed * DT), end = 0, hit = null;
      while (go > 0 && !end) {
        const st = Math.min(KISS_STEP, go), nx = b.x + ux * st, ny = b.y + uy * st;
        if (k.walls && map.raycast(b.x, b.y, nx, ny)) { end = 1; break; }
        if (this.wards.length && this.wardBlock(b.o, b.osid, b.x, b.y, nx, ny)) { end = 1; break; }      // V0.27：敵方的結界
        b.x = nx; b.y = ny; b.left -= st; go -= st;
        if (this.lamp) this.lampFly(b, nx, ny, nx, ny, k.damage);      // V0.54：飛過水晶燈
        for (const q of this.players.values()) {
          if (!q.alive || q.air || q.gone || q.id === b.o || this.allyOwner(b.o, b.osid, q)) continue;
          if (this.distTo(q, b.x, b.y) <= k.hitRadius + this.hitROf(q)) { hit = q; break; }
        }
        if (hit) end = 2;
      }
      if (!end && b.left <= EPS) end = 1;
      if (!end) { ks[keep++] = b; continue; }
      if (end === 2) {
        const o = ownerOf(this, b.o, b.osid);
        if (o) {
          const res = this.damage(hit, o, k.damage, { kind: 'skill', w: b.w, dir: b.ang, kb: 0, stun: 0, x: b.x, y: b.y, nocrit: true, act: true });
          // 無敵、被盾完全擋下的不魅惑
          if (res !== 3 && (res !== 2 || this.lastDealt > 0) && hit.alive && k.charm > 0) this.applyCharm(hit, o, k.charm, now, SRC.KISS, k.leech);
        }
        this.events.push(['kis', b.o, 2, r1(b.x), r1(b.y), b.id, hit.id]);
      } else this.events.push(['kis', b.o, 0, r1(b.x), r1(b.y), b.id, 0]);
    }
    ks.length = keep;
  };

  P.updatePits = function (now) {
    const ps = this.pits;
    if (!ps.length) return;
    const map = this.map;
    let keep = 0;
    for (let i = 0; i < ps.length; i++) {
      const z = ps[i], k = z.k;
      if (now >= z.until - EPS) { this.events.push(['pit', z.o, 0, r1(z.x), r1(z.y), z.id]); continue; }
      ps[keep++] = z;
      if (now < z.from - EPS) continue;
      const o = ownerOf(this, z.o, z.osid), tick = now >= z.next - EPS;
      if (tick) z.next += k.tick;
      for (const q of this.players.values()) {
        if (!q.alive || q.air || q.gone || q.id === z.o || this.allyOwner(z.o, z.osid, q)) continue;
        const dx = z.x - q.x, dy = z.y - q.y, d = Math.hypot(dx, dy);
        if (this.distTo(q, z.x, z.y) > z.r + PR) continue;
        if (k.slow > 0 && !this.serene(q)) q.pitS = { until: now + PIT_HOLD, slow: k.slow };
        // 緩緩拉向中心（「不屈」這一類照擊退的倍率；被抓住、被釘住、Boss 拉不動）
        const rs = q.chr.resist, pull = k.pull * (rs ? rs.knockback : 1) * DT;
        if (pull > 0 && d > 1.5 && !this.serene(q) && !q.grabbedBy && !q.pin && !q.nl && !q.bo && !q.seq) {
          if (o) this.tkMark(q, o);                          // V0.60
          const st = Math.min(pull, d - 1), s = q.eq.phase ? map.movePhase(q.x, q.y, dx / d * st, dy / d * st, this.walkR(q)) : map.moveCircle(q.x, q.y, dx / d * st, dy / d * st, this.walkR(q));
          q.x = s.x; q.y = s.y;
        }
        // 待滿 stay 秒：魅惑（魅惑不了就留著，等免疫過了再算）
        if (k.charm > 0 && o) {
          const t = (z.stay.get(q.id) || 0) + DT;
          if (t >= k.stay - EPS && this.applyCharm(q, o, k.charm, now, SRC.ABYSS, 0)) z.stay.set(q.id, 0);
          else z.stay.set(q.id, Math.min(t, k.stay));
        }
        if (tick && k.dps > 0) {
          this.damage(q, o, k.dps * k.tick, { kind: 'skill', w: z.w, dir: Math.atan2(-dy, -dx), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true, nobonus: true, act: true });
        }
      }
    }
    ps.length = keep;
  };
  // 快照的 ab 清單
  P.pitList = function (now) {
    return this.pits.map(z => [z.id, z.o, r1(z.x), r1(z.y), z.r, r2(z.until - now), Math.max(0, r2(z.from - now))]);
  };

  // 快照給自己的那幾個欄位
  P.lureMe = function (p, me, now) {
    const C = p.chr.craving;
    if (C) me.cv = [p.cvS, p.cvK, CHARS.cravingNext(C, p.cvK)];
    if (p.charm && !p.charm.flee) me.cz = [Math.max(0, r2(p.charm.until - now)), p.charm.by];
    if (p.abj) me.aj = Math.max(0, r2(p.abj.until - now));
    if (p.bow) me.bw = Math.max(0, r2(p.bow.until - now));
    if (p.envd) me.ed = Math.max(0, r2(p.envd.until - now));
    if (p.envy) me.eb = [Math.max(0, r2(p.envy.until - now)), Math.round(p.envy.boost * 100)];
    if (p.hz) me.hz = Math.max(0, r2(p.hz.until - now));
    if (p.des) me.ds = p.des.n;
    if (C) me.mh = p.maxHp;
  };

  // ------------------------------------------------------------------ 測試指令（PA_TEST_HOOKS）
  P.debugLure = function (p, d) {
    const now = this.time;
    if (d.roll === 'always' || d.roll === 'off' || d.roll === 'normal') this.abjRoll = d.roll === 'normal' ? null : d.roll;
    if (Number.isInteger(d.kills) && d.kills >= 0 && p.chr.craving) {
      const C = p.chr.craving, was = p.cvS;
      p.cvK = d.kills;
      const st = CHARS.cravingStage(C, p.cvK);
      if (st !== was) this.lureStageUp(p, st, 3);      // 往下調也走同一條路（生命上限、鎖住的武器和技能組跟著改）
    }
    if (d.free) p.charmFree = 0;
    if (Number.isFinite(d.charm)) {
      const a = this.byId.get(d.by);
      if (d.charm > 0 && a) this.applyCharm(p, a, d.charm, now, SRC.TEST, Number.isFinite(d.leech) ? d.leech : 0);
      else if (p.charm) this.endCharm(p, now);
    }
    if (Number.isFinite(d.abject)) { const a = this.byId.get(d.by); p.abj = d.abject > 0 ? { until: now + d.abject, slow: a && a.chr.abject ? a.chr.abject.slow : 0.25, by: a ? a.id : 0 } : null; }
    if (Number.isFinite(d.bow)) { const a = this.byId.get(d.by); p.bow = d.bow > 0 && a ? { until: now + d.bow, by: a.id, bysid: a.sid, bonus: Number.isFinite(d.bonus) ? d.bonus : 0.2 } : null; }
    if (Number.isFinite(d.envied)) p.envd = d.envied > 0 ? { until: now + d.envied, weaken: Number.isFinite(d.m) ? d.m : 0.2, by: d.by || 0 } : null;
    if (Number.isFinite(d.envy)) p.envy = d.envy > 0 ? { until: now + d.envy, boost: Number.isFinite(d.m) ? d.m : 0.2 } : null;
  };
  P.debugLureState = function (p) {
    const now = this.time;
    return {
      cvK: p.cvK, cvS: p.cvS, charm: p.charm ? { left: p.charm.until - now, by: p.charm.by, leech: p.charm.leech } : null, charmFree: Math.max(0, p.charmFree - now),
      abj: p.abj ? p.abj.until - now : 0, abjAt: Math.max(0, p.abjAt - now), bow: p.bow ? { left: p.bow.until - now, by: p.bow.by } : null,
      envd: p.envd ? p.envd.until - now : 0, envy: p.envy ? { left: p.envy.until - now, boost: p.envy.boost } : null,
      hz: p.hz ? { left: p.hz.until - now, r: p.hz.r, done: [...p.hz.done] } : null, des: p.des ? p.des.n : 0, pitS: p.pitS ? p.pitS.slow : 0,
      wrath: !!(p.air && p.air.wrath), lureBits: this.lureBits(p),
      kisses: this.kisses.map(b => ({ id: b.id, o: b.o, x: b.x, y: b.y, left: b.left })),
      pits: this.pits.map(z => ({ id: z.id, o: z.o, x: z.x, y: z.y, r: z.r, left: z.until - now, wait: Math.max(0, z.from - now) }))
    };
  };
}

module.exports = { install, LURE_KINDS };
