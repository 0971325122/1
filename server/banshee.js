'use strict';
/*
 * PIXEL ARENA V0.51 - 角色「女妖」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.51」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   別人加在身上的（任何角色）：
 *   p.mth   停在身上的蝴蝶 { l: { n, until } 生蝶, d: { n, until } 死蝶, by, sid 最後附上的人（引爆算他的） }
 *   p.mthL  生蝶剛滿過：到什麼時候以前不會再累積生蝶
 *   p.grf   哀傷：受到的傷害增加 { until, add }（不吃控制的人：Boss、「不受動搖」）
 *   p.tinn  耳鳴到什麼時候（V0.53，沉默的旋律）：只影響聽覺——畫面上其他聲音變模糊；電腦操作的人聽不到腳步聲
 *   p.hym   「你們會活著」的正面效果（V0.53）{ until, m 哪幾種（CHARS.boons 的位元）, k 那一招, acc 回復的零頭 }
 *   p.ebb   回復被壓住 { no 到什麼時候以前完全不能回復, half 到什麼時候以前只回復一部分, cut 少幾成, hp 上一次對帳時的生命, acc 零頭, until }
 *   女妖自己：
 *   p.tr    淚水幾層            p.trb  引爆了幾次（還沒湊滿一層）      p.trz / p.trq  殺了幾隻喪屍、引爆了幾隻喪屍（還沒湊滿一次）
 *   p.mtn   下一發咒言附哪一種（0 生蝶、1 死蝶；每次重生從生蝶開始）
 *   p.absn  「我不在此處」到什麼時候（V0.53）：無敵走 p.wuUntil，不受控制走 steadfast() 和下面包起來的那幾個
 *   p.kn    正在哭 { ph 0 吟唱（輓歌、沉默的旋律）1 無盡悲嘆, t0, until, k, slot, uid, n 哭了幾聲 }
 * ── 場上 ────────────────────────────────────────────────────
 *   this.mothPits  正要炸開的黑蝶（Q）{ x, y, r, at, k, slot, uid, o, osid }
 *   this.mothQ     死蝶引爆之後正要傳出去的 { at, x, y, from, o, osid, done 這一波已經引爆過的人, gen 第幾段 }
 * ── 規則 ────────────────────────────────────────────────────
 *   傷害真的打到人（扣到生命或護甲）才會附上蝴蝶；被盾完全擋下、重生無敵都不算。敵我分明：隊友身上不會有。
 *   死蝶引爆和傳播的傷害不看盾牌（蝴蝶已經停在身上），護甲照樣吸收；傳播要看得到（隔著牆傳不過去）。
 *   連鎖：一段一段往外傳（moths.chain 秒一段）。同一波裡每個人最多引爆一次，引爆過的人還是會被旁邊的炸到，但不會再沾上這一波的死蝶——不然三個人站在一起就停不下來。
 *   混亂沿用巫妖的那一種（受到的傷害 × taken、不能放技能）。「不屈」這種減半不算；完全免疫的照舊免疫（誓約、升空、狂亂、站在指揮台上、斬斷思維；不會被暈眩的人只會混亂）。
 *   回復被壓住：不管是哪一種來源的回復都算（在 ebbNote 對帳：生命比上一次多出來的就是回復），保命被動把生命拉回來不算。
 *   普攻在落點炸開（六層起，V0.53）：打中人、撞牆、飛到最遠都會炸。直接命中的人受完整傷害，旁邊的人受 splashDamage；炸到的每個人附 shotIlls 種不同的負面效果。蝴蝶只附在直接命中的人身上。
 *   第二組技能（sets，十層才換得過去）：淚水掉到 lockTears 以下就自動換回第一組（tearSet）。
 *   死亡失去一半淚水：失去的層數無條件捨去（5 層 → 剩 3 層），新的一局歸零。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['shot', 女妖, 武器, x, y, [子彈編號, 角度], 4 生蝶 / 5 死蝶, 射程]
 *   ['vma', 被附上的人, 女妖, 1 生蝶 / 2 死蝶, 現在幾層]
 *   ['vml', 被附上的人, 女妖, x, y, 1 = 不吃控制、改成哀傷]          生蝶滿了
 *   ['vmd', 被附上的人, 女妖, x, y, 第幾段連鎖, 引爆了幾層]          死蝶引爆
 *   ['vmi', 被附上的人, 女妖, 第幾種負面效果（ILLS）, 幾秒(, 第二種)]
 *   ['vtr', 女妖, 幾層, 1 多一層 / −1 死亡失去, 1 = 換了階段, x, y]
 *   ['vcd', 女妖, x, y, 半徑, 打中幾人, [亡者的 x, y, …]]           Q 炸開
 *   ['vkw', 女妖, x, y, 半徑, 0 輓歌 / 1 無盡悲嘆 / 2 無盡悲嘆的最後一聲, 第幾聲, 打中幾人]
 *   ['vsp', 女妖, x, y, 半徑, 炸到幾人, 4 生蝶 / 5 死蝶]              普攻在落點炸開
 *   ['vst', 女妖, x, y, 半徑, 打中幾人]                              沉默的旋律炸出噪音（V0.53）
 *   ['vhy', 得到的人, 女妖, 哪幾種（CHARS.boons 的位元）, 幾秒]       「你們會活著」（V0.53）
 *   ['cs', 女妖, 階段, 數字, 格, uid, …]
 *     condole 1 放出去（數字 = 幾秒後炸開；第 7 ~ 9 個：x, y, 半徑）      lament 1 放出去（數字 = 打中幾人；第 7 ~ 9 個：方向, 距離, 角度）
 *     resound 1 放出去（數字 = 控住幾人；第 7 ~ 9 個：x, y, 半徑）
 *     rewrite 1 放出去（數字 = 哪一行成真 0 ~ 2，CHARS.truths；第 7 個：0 = 歸零的是哪一格、1 = 幾秒、2 = 幾個人得到）
 *     stillsong 5 開始吟唱（數字 = 幾秒；第 7 個：半徑）、1 炸開（數字 = 打中幾人）、4 中斷（1 = 自己取消）
 *     keening 5 開始吟唱（數字 = 幾秒）、1 哭出來、4 中斷（1 = 自己取消）、8 無盡悲嘆開始（數字 = 幾秒）、2 無盡悲嘆結束（數字 = 哭了幾聲；第 7 個：1 = 被打斷）
 * 快照：
 *   角色狀態第 9 ~ 12 位 = 淚水幾層（CHARS.tearsOfBits），大家都看得到
 *   msg.mo  [[誰, 生蝶幾層, 死蝶幾層, 生蝶還剩幾秒, 死蝶還剩幾秒], …]    看得到的人和自己
 *   me.bn   [淚水, 引爆了幾次, 殺了幾隻喪屍, 下一發 0 生蝶 1 死蝶, 還要哭幾秒（沒有在哭 = 0）]     只有本人
 *   me.bx   [正面效果哪幾種, 還剩幾秒, 「我不在此處」還剩幾秒, 耳鳴還剩幾秒, 站在沉默裡：還有幾秒炸開]     有任何一項才送（V0.53）
 *   me.gv   [[x, y, 還剩幾秒], …]  最近的死亡地點（小白花）               只有本人
 *   me.eb   [還有幾秒不能回復, 還有幾秒治療減半]      me.gr  哀傷還剩幾秒
 *
 * 測試指令（PA_TEST_HOOKS）：banshee { tears, bursts, zombies, next, moth: { l, d, by }, grief: 幾秒, noheal: 幾秒, half: 幾秒, ill: 第幾種, illT, hymn: 位元, hymnT, absent: 幾秒, ring: 幾秒, truth: 下一次「扭曲現實」固定哪一行, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const PR = CFG.PLAYER_R, MOTH_W = weaponConfig.mothW;
const MOTH_KINDS = { condole: 1, lament: 1, keening: 1, resound: 1, rewrite: 1, stillsong: 1 };
const BOON = {}; CHARS.boons.forEach((b, i) => { BOON[b.id] = 1 << i; });      // 正面效果的位元
const ILLS = ['slow', 'dim', 'bleed', 'lag', 'heal', 'guard'];      // 隨機的負面效果：緩速、視野變暗、流血、攻速、治療減半、不能舉盾
const GRAVES = 16;                                       // 小白花最多送幾朵（喪屍多的時候）

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, skillW } = T;
  const owner = (room, o) => { const a = room.byId.get(o.o); return a && a.sid === o.osid && !a.gone ? a : null; };
  const numb = (v) => !!v.bo || !!v.chr.unshaken;        // 不受混亂與眩暈：Boss、「不受動搖」（神父）

  // ------------------------------------------------------------------ 身上的狀態
  P.mothInit = function (p) { Object.assign(p, { mth: null, mthL: 0, grf: null, ebb: null, tr: 0, trb: 0, trz: 0, trq: 0, mtn: 0, kn: null, tinn: 0, hym: null, absn: 0, truth: -1 }); };
  P.mothSetup = function (p) { if (!p.chr.tears) { p.tr = 0; p.trb = 0; p.trz = 0; p.trq = 0; } if (!p.chr.moths) { p.kn = null; p.absn = 0; } this.tearSet(p); };
  // 淚水不夠了：翻回第一組
  P.tearSet = function (p) { if (p.gi && p.chr.sets && p.chr.sets.lockTears && !CHARS.setOpen(p.chr, p.cvS, p.tr)) { p.gi = 0; this.syncSkills(p); } };
  P.mothClear = function (p) { p.mth = null; p.mthL = 0; p.grf = null; p.ebb = null; p.kn = null; p.mtn = 0; p.tinn = 0; p.hym = null; p.absn = 0; };
  P.mothDeath = function (v) {
    this.mothClear(v);
    const t = v.chr.tears, lose = t ? Math.floor(v.tr * t.lose + EPS) : 0;
    if (lose > 0) { const was = this.tearsOf(v).stage; v.tr -= lose; this.events.push(['vtr', v.id, v.tr, -1, this.tearsOf(v).stage !== was ? 1 : 0, Math.round(v.x), Math.round(v.y)]); this.tearSet(v); }
  };
  P.mothRound = function (p) { p.tr = 0; p.trb = 0; p.trz = 0; p.trq = 0; this.tearSet(p); };
  P.mothSweep = function (p) {
    if (this.mothPits.length) this.mothPits = p ? this.mothPits.filter(z => z.o !== p.id) : [];
    if (this.mothQ.length) this.mothQ = p ? this.mothQ.filter(z => z.o !== p.id) : [];
  };
  const NONE = CHARS.tearMods(CHARS.get('banshee'), 0);
  P.tearsOf = function (p) { return CHARS.tearMods(p.chr, p.tr) || NONE; };

  // ------------------------------------------------------------------ 蝴蝶
  // done / gen：這是連鎖傳過來的（同一波）
  P.addMoth = function (v, a, death, n, now, done, gen) {
    const M = a.chr.moths; if (!M || !v.alive || !(n > 0) || v.vow || this.ally(a, v)) return;
    if (!death && now < v.mthL - EPS) return;
    const m = v.mth || (v.mth = { l: { n: 0, until: 0 }, d: { n: 0, until: 0 }, by: 0, sid: 0 }), o = death ? m.d : m.l;
    o.n = Math.min(M.need, o.n + n); o.until = now + M.time; m.by = a.id; m.sid = a.sid;
    this.events.push(['vma', v.id, a.id, death ? 2 : 1, o.n]);
    if (o.n < M.need) return;
    if (death) this.mothBurst(v, a, M.damage, done || new Set(), gen || 0, now); else this.mothBloom(v, a, now);
  };
  // 生蝶滿了
  P.mothBloom = function (v, a, now) {
    const M = a.chr.moths; v.mth.l.n = 0; v.mthL = now + M.lock;
    this.events.push(['vml', v.id, a.id, Math.round(v.x), Math.round(v.y), numb(v) ? 1 : 0]);
    this.mothDaze(v, a, M.confuse, M.stun, M.griefTime, now);
  };
  // 混亂 t 秒、暈眩 stun 秒（不看「不屈」這種減半的抗性）；不吃控制的人改成受到的傷害增加 grief 秒
  P.mothDaze = function (v, a, t, stun, grief, now) {
    const M = a.chr.moths;
    if (numb(v)) { v.grf = { until: Math.max(now + grief, v.grf ? v.grf.until : 0), add: M.grief }; return; }
    if (v.vow || this.steadfast(v) || this.aloft(v)) return;
    if (t > 0) this.applyFear(v, a, { duration: t, taken: M.taken }, 1, now);
    if (!(stun > 0) || (v.chr.pierce && v.chr.pierce.noStun) || this.stunProof(v) || v.grabbedBy || v.pin || this.holdStun(v, stun)) return;
    v.stunUntil = Math.max(v.stunUntil, now + stun); this.breakCombo(v);
  };
  // 死蝶引爆。v 可能剛剛已經倒下了（輓歌的那一下打死的）：照樣傳出去
  P.mothBurst = function (v, a, dmg, done, gen, now) {
    const M = a.chr.moths, x = Math.round(v.x), y = Math.round(v.y), n = v.mth ? v.mth.d.n : 0;
    if (v.mth) v.mth.d.n = 0; done.add(v.id);
    this.events.push(['vmd', v.id, a.id, x, y, gen, n]);
    this.mothQ.push({ at: now + M.chain, x, y, from: v.id, o: a.id, osid: a.sid, done, gen: gen + 1 });
    this.burstCount(a, v);
    if (v.alive && dmg > 0) this.damage(v, a, dmg, { kind: 'skill', w: MOTH_W, dir: v.aim, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, fin: true });
  };
  P.updateMothQ = function (now) {
    if (!this.mothQ.length) return;
    const due = this.mothQ.filter(z => now >= z.at - EPS); if (!due.length) return;
    this.mothQ = this.mothQ.filter(z => now < z.at - EPS);
    for (const z of due) {
      const a = owner(this, z); if (!a || !a.chr.moths) continue; const M = a.chr.moths;
      this.aoeShades(a, z.x, z.y, M.spread, M.spreadDamage, true);
      for (const q of [...this.players.values()]) {
        if (q === a || q.id === z.from || !q.alive || q.gone || q.air || this.ally(a, q)) continue;
        const o = this.closest(q, z.x, z.y), d = Math.hypot(o.x - z.x, o.y - z.y); if (d > M.spread + PR || !this.losTo(z.x, z.y, q)) continue;
        this.damage(q, a, M.spreadDamage, { kind: 'skill', w: MOTH_W, dir: d > 0.5 ? Math.atan2(o.y - z.y, o.x - z.x) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, noflinch: true });
        if (this.lastDealt > 0 && q.alive && !z.done.has(q.id)) this.addMoth(q, a, true, M.spreadStacks, now, z.done, z.gen);
      }
    }
  };

  // ------------------------------------------------------------------ 隨機的負面效果
  // which 指定第幾種；num 一次附幾種（都不一樣）
  P.mothIll = function (v, a, t, now, which, num) {
    if (!(a.chr.tears && a.chr.tears.ills) || !v.alive || !(t > 0) || v.vow || this.steadfast(v)) return;
    const pool = which !== undefined ? [which] : ILLS.map((s, i) => i).slice(0, WEAPONS[v.w].shield ? ILLS.length : ILLS.length - 1), e = ['vmi', v.id, a.id];      // 沒有盾的人不會抽到「不能舉盾」
    for (let n = Math.min(num || 1, pool.length); n > 0; n--) { const i = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; this.oneIll(v, a, t, now, i); if (e.length === 3) e.push(i, r2(t)); else e.push(i); }
    this.events.push(e);
  };
  P.oneIll = function (v, a, t, now, i) {
    const I = a.chr.tears.ills;
    switch (ILLS[i]) {
      case 'slow': this.applyVex(v, I.slow, t, now); break;
      case 'dim': this.applyDim(v, a, { duration: t, slow: 0, sight: I.sight }, 1, now); break;
      case 'bleed': this.phBleed(v, a, I.bleed, t, now); break;
      case 'lag': if (!v.lag || now >= v.lag.until || v.lag.by <= I.lag + EPS) v.lag = { until: v.lag && now < v.lag.until && v.lag.by === I.lag ? Math.max(v.lag.until, now + t) : now + t, by: I.lag }; break;
      case 'heal': this.ebbOn(v, 0, t, I.heal, now); break;
      default: v.gbUntil = Math.max(v.gbUntil, now + t); v.blocking = false;
    }
  };
  // 回復被壓住：no 秒完全不能回復、half 秒只回復一部分
  P.ebbOn = function (v, no, half, cut, now) {
    if (!v.alive || v.vow || this.steadfast(v)) return;
    const e = v.ebb || (v.ebb = { no: 0, half: 0, cut: 0, hp: v.hp, acc: 0, until: 0 }); this.ebbNote(v);
    if (no > 0) e.no = Math.max(e.no, now + no);
    if (half > 0) { e.half = Math.max(e.half, now + half); e.cut = cut; }
    e.until = Math.max(e.no, e.half); v.ebb = e;
  };
  // 對帳：生命比上一次多出來的就是回復，照現在的倍率退回去。每個 tick 的最後、每次受傷之前各對一次
  P.ebbNote = function (v) {
    const e = v.ebb, now = this.time; if (!e) return; const up = v.hp - e.hp;
    if (up > 0) { e.acc += up * (now < e.no - EPS ? 0 : now < e.half - EPS ? 1 - e.cut : 1); const n = Math.min(up, Math.floor(e.acc + EPS)); e.acc -= n; v.hp = e.hp + n; }
    e.hp = v.hp; if (now >= e.until - EPS) v.ebb = null;
  };

  // ------------------------------------------------------------------ 淚水
  P.tearGain = function (a, x, y) {
    const t = a.chr.tears; if (!t || !a.alive || a.tr >= t.max) return;
    const was = this.tearsOf(a).stage; a.tr++;
    this.events.push(['vtr', a.id, a.tr, 1, this.tearsOf(a).stage !== was ? 1 : 0, Math.round(x), Math.round(y)]);
  };
  // kill() 裡：a 打死了 v（召喚物走不到這裡）
  P.tearKill = function (a, v) {
    const t = a.chr.tears; if (!t) return;
    if (v.zb && !v.bo && ++a.trz < t.horde) return; if (v.zb && !v.bo) a.trz = 0;
    this.tearGain(a, v.x, v.y);
  };
  P.burstCount = function (a, v) {
    const t = a.chr.tears; if (!t || v.zb === 2) return;
    if (v.zb && !v.bo && ++a.trq < t.horde) return; if (v.zb && !v.bo) a.trq = 0;      // 喪屍身上引爆的也是 10 隻算一次
    if (a.tr >= t.max) return;
    if (++a.trb < t.bursts) return; a.trb = 0; this.tearGain(a, v.x, v.y);
  };

  // ------------------------------------------------------------------ 普攻
  // 射程：淚水的加成（無條件捨去成整數 px）。回傳倍率
  P.mothReach = function (p, w) { const r = w.moth ? this.tearsOf(p).range : 0; return r > 0 ? Math.floor(w.range * (1 + r) + EPS) / w.range : 1; };
  P.mothShot = function (a, v, b, x, y, now) {
    const t = this.tearsOf(a), hit = this.lastDealt > 0;
    if (hit && v.alive) {
      this.addMoth(v, a, b.mt === 2, 1, now);
      if (v.alive && t.slow > 0) this.applyVex(v, t.slow, t.slowTime, now);
      if (v.alive && t.shotIll > 0) this.mothIll(v, a, t.shotIll, now, undefined, t.shotIlls);
    }
    this.mothPop(b, x, y, now, v, hit ? 1 : 0);
  };
  // 這一發在哪裡停下來就在哪裡炸開（六層起）。v = 直接命中的人（撞牆、飛到最遠、打在東西上 = 沒有）
  P.mothPop = function (b, x, y, now, v, n) {
    const a = this.byId.get(b.o); if (!a || a.sid !== b.osid || a.gone) return; const t = this.tearsOf(a); if (!(t.splash > 0)) return;
    if (!v) { x -= b.vx / WEAPONS[b.w].bulletSpeed * 3; y -= b.vy / WEAPONS[b.w].bulletSpeed * 3; }      // 退回來一點：貼著牆的那一點看不到旁邊的人
    const dmg = WEAPONS[b.w].damage * t.splashDamage, e = ['vsp', a.id, Math.round(x), Math.round(y), t.splash, 0, 3 + b.mt]; this.events.push(e); this.aoeShades(a, x, y, t.splash, dmg, true);
    for (const q of [...this.players.values()]) {
      if (q === a || q === v || !q.alive || q.gone || q.air || this.ally(a, q) || this.distTo(q, x, y) > t.splash + PR || !this.losTo(x, y, q)) continue;
      this.damage(q, a, dmg, { kind: 'skill', w: b.w, dir: Math.atan2(q.y - y, q.x - x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true });
      if (!(this.lastDealt > 0)) continue; n++; if (q.alive && t.shotIll > 0) this.mothIll(q, a, t.shotIll, now, undefined, t.shotIlls);      // 蝴蝶不會停到旁邊的人身上
    }
    e[5] = n;
  };

  // ------------------------------------------------------------------ 第一組的三個技能（第二組在 startVerso）
  P.startMoth = function (p, slot, k, now, ev) {
    const u = uidOf(k, slot), key = cdKey(k, slot), t = this.tearsOf(p), wide = 1 + t.wide;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1; p.reloadEnd = 0; p.blocking = false;
    if (k.kind === 'resound' || k.kind === 'rewrite' || k.kind === 'stillsong') return this.startVerso(p, slot, k, now, ev);
    if (k.kind === 'condole') {
      const d = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range * 0.6, x = Math.max(4, Math.min(this.map.PW - 4, p.x + Math.cos(p.aim) * d)), y = Math.max(4, Math.min(this.map.PH - 4, p.y + Math.sin(p.aim) * d)), r = k.radius * wide;
      p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      this.mothPits.push({ x, y, r, at: now + k.delay, k, slot, uid: u, o: p.id, osid: p.sid });
      ev(1, r2(k.delay)).push(Math.round(x), Math.round(y), Math.round(r));
      return true;
    }
    if (k.kind === 'lament') {
      const r = k.range * wide, hit = new Set(); let n = 0; const e = ev(1, 0);
      p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      this.meleeArc(p, p.aim, r, k.arc, hit, this.rewindTicks(p), (q, dir) => {
        this.damage(q, p, k.damage, { kind: 'skill', w: skillW(k, slot), dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true });
        if (!(this.lastDealt > 0)) return; n++; if (!q.alive) return;
        const low = q.hp < q.maxHp * k.low;              // 看這一下打完之後剩多少
        this.applyVex(q, k.slow, k.slowTime, now);
        if (low) this.ebbOn(q, k.noHeal, 0, 0, now);
        this.addMoth(q, p, false, low ? k.lowStacks : k.stacks, now);
        if (q.alive && t.ill > 0) this.mothIll(q, p, t.ill, now);
      }, k.damage);
      e[3] = n; e.push(r2(p.aim), Math.round(r), k.arc);
      return true;
    }
    const E = t.endless ? k.endless : null; p.altPressT = -1;
    if (E) { p.ccd[key] = now + E.cooldown; p.kn = { ph: 1, t0: now, until: now + E.duration, k, slot, uid: u, n: 0 }; ev(8, r2(E.duration)); }
    else { p.kn = { ph: 0, t0: now, until: now + k.charge, k, slot, uid: u, n: 0 }; ev(5, r2(k.charge)); }      // 哭出來才進冷卻
    return true;
  };
  // ------------------------------------------------------------------ 手稿背面：第二組技能（V0.53）。範圍都穿牆、就是設定檔寫的數字
  // 圈裡的敵人（滯空、重生無敵的不算）
  P.versoFoes = function (p, r) {
    const out = [], now = this.time;
    for (const q of this.players.values()) if (q !== p && q.alive && !q.gone && !q.air && !this.ally(p, q) && now >= q.invulnUntil && now >= q.wuUntil && this.distTo(q, p.x, p.y) <= r + PR && !(this.story && !this.story.canHurt(q, p))) out.push(q);
    return out;
  };
  P.startVerso = function (p, slot, k, now, ev) {
    const key = cdKey(k, slot), t = this.tearsOf(p);
    if (k.kind === 'stillsong') {
      p.altPressT = -1; p.kn = { ph: 0, t0: now, until: now + k.charge, k, slot, uid: uidOf(k, slot), n: 0 };
      ev(5, r2(k.charge)).push(Math.round(k.radius)); return true;                    // 炸出來才進冷卻
    }
    p.ccd[key] = now + k.cooldown;
    if (k.kind === 'resound') {
      const e = ev(1, 0); let n = 0; e.push(Math.round(p.x), Math.round(p.y), Math.round(k.radius));
      for (const q of this.versoFoes(p, k.radius)) { if (numb(q)) continue; this.mothDaze(q, p, k.confuse, k.stun, 0, now); if (q.fear || now < q.stunUntil) n++; if (t.ill > 0) this.mothIll(q, p, t.ill, now); }
      e[3] = n; return true;
    }
    // 扭曲現實的曲調：三種機率相同
    const which = p.truth >= 0 ? p.truth : Math.floor(Math.random() * 3), e = ev(1, which); p.truth = -1;
    if (which === 0) {                                    // 從未唱過：正在冷卻的（一定包括這一招）裡面抽一個歸零
      const wait = []; for (let i = 0; i < 3; i++) { const c = p.cs[i]; if (c && p.ccd[cdKey(c, i)] > now + EPS) wait.push(i); }
      const i = wait[Math.floor(Math.random() * wait.length)]; p.ccd[cdKey(p.cs[i], i)] = 0; e.push(i);
    } else if (which === 1) {                             // 我不在此處
      p.absn = now + k.absent; p.wuUntil = Math.max(p.wuUntil, p.absn); this.calmBad(p, now); e.push(r2(k.absent));
    } else {                                              // 你們會活著
      let n = 0;
      for (const q of this.players.values()) {
        if (!q.alive || q.gone || (q !== p && !this.ally(p, q)) || this.distTo(q, p.x, p.y) > k.radius + PR) continue;
        const pool = CHARS.boons.map((b, i) => i); let m = 0;
        for (let c = k.boonMin + Math.floor(Math.random() * (k.boonMax - k.boonMin + 1)); c > 0; c--) m |= 1 << pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        this.hymnOn(q, p, k, m, k.boonTime, now); n++;
      }
      e.push(n);
    }
    return true;
  };
  P.hymnOn = function (q, a, k, m, t, now) {
    if (m & BOON.clear) this.calmBad(q, now);
    q.hym = { until: now + t, m: m | (q.hym ? q.hym.m : 0), k, acc: q.hym ? q.hym.acc : 0 };
    this.events.push(['vhy', q.id, a.id, q.hym.m, r2(t)]);
  };
  // 正面效果的倍率：id = move / haste / dealt / taken
  P.hymnMult = function (p, id) { const h = p.hym; return h && (h.m & BOON[id]) ? (id === 'taken' ? 1 - h.k.taken : 1 + h.k[id]) : 1; };
  // 沉默的旋律炸開。固定傷害：不看護甲、盾牌和任何倍率
  P.stillBurst = function (p, k, slot, now) {
    const t = this.tearsOf(p), x = p.x, y = p.y, e = ['vst', p.id, Math.round(x), Math.round(y), Math.round(k.radius), 0]; this.events.push(e); let n = 0;
    this.aoeShades(p, x, y, k.radius, 40, false);
    for (const q of this.versoFoes(p, k.radius)) {
      const dmg = q.bo ? Math.min(k.bossMax, q.maxHp * k.percent) : q.maxHp * k.percent;
      this.damage(q, p, dmg, { kind: 'skill', w: skillW(k, slot), dir: Math.atan2(q.y - y, q.x - x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, pure: true, nobonus: true, fin: true });
      if (!(this.lastDealt > 0)) continue; n++; if (!q.alive) continue;
      q.tinn = Math.max(q.tinn, now + k.ring); if (t.ill > 0) this.mothIll(q, p, t.ill, now);
    }
    e[5] = n; return n;
  };
  // 站在誰的沉默裡：還有幾秒炸開（0 = 沒有）
  P.hushAt = function (p, now) { let b = 0; for (const q of this.players.values()) { const s = q.kn; if (s && !s.ph && s.k.kind === 'stillsong' && q.alive && Math.hypot(q.x - p.x, q.y - p.y) <= s.k.radius + PR) b = Math.max(b, s.until - now, 0.01); } return b; };

  // Q 的黑蝶炸開
  P.updateMothPits = function (now) {
    if (!this.mothPits.length) return;
    const due = this.mothPits.filter(z => now >= z.at - EPS); if (!due.length) return;
    this.mothPits = this.mothPits.filter(z => now < z.at - EPS);
    for (const z of due) {
      const p = owner(this, z), k = z.k; if (!p) continue;
      const dead = []; for (const c of this.corpses) if (now - c.t <= k.graveTime + EPS && Math.hypot(c.x - z.x, c.y - z.y) <= z.r) dead.push(c);
      const dmg = k.damage + (dead.length ? k.graveDamage : 0), stacks = k.stacks + (dead.length ? k.graveStacks : 0), t = this.tearsOf(p); let n = 0;
      const e = ['vcd', p.id, Math.round(z.x), Math.round(z.y), Math.round(z.r), 0, [].concat(...dead.slice(-6).map(c => [c.x, c.y]))]; this.events.push(e);
      this.aoeShades(p, z.x, z.y, z.r, dmg, true);
      for (const q of [...this.players.values()]) {
        if (q === p || !q.alive || q.gone || q.air || this.ally(p, q)) continue;
        const o = this.closest(q, z.x, z.y), d = Math.hypot(o.x - z.x, o.y - z.y); if (d > z.r + PR || !this.losTo(z.x, z.y, q)) continue;
        this.damage(q, p, dmg, { kind: 'skill', w: skillW(k, z.slot), dir: d > 0.5 ? Math.atan2(o.y - z.y, o.x - z.x) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true });
        if (!(this.lastDealt > 0)) continue; n++; if (!q.alive) continue;
        this.addMoth(q, p, true, stacks, now);
        if (q.alive && t.ill > 0) this.mothIll(q, p, t.ill, now);
      }
      e[5] = n;
    }
  };
  // 哭：吟唱、無盡悲嘆（room.js 的 updatePlayer 每個 tick 都叫）
  P.tickKeen = function (p, now) {
    const s = p.kn, k = s.k, E = k.endless;
    if (now < p.stunUntil || p.grabbedBy || p.pin || p.charm || p.air || p.xh) { this.keenEnd(p, now, 2); return; }
    if (!s.ph) {
      if (p.fear || p.mute || p.nl) { this.keenEnd(p, now, 2); return; }
      if (p.altPressT >= s.t0) { p.altPressT = -1; this.keenEnd(p, now, 1); return; }      // 右鍵取消
      if (now < s.until - EPS) return;
      p.kn = null; p.ccd[cdKey(k, s.slot)] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      if (k.kind === 'stillsong') { const e = ['cs', p.id, 1, 0, s.slot, s.uid]; this.events.push(e); e[3] = this.stillBurst(p, k, s.slot, now); return; }
      this.events.push(['cs', p.id, 1, 0, s.slot, s.uid]); this.keenWave(p, k, s.slot, k.damage, 0, 0, true, now);
      return;
    }
    while (p.kn === s && s.n < E.shouts && now >= s.t0 + (s.n + 1) * E.every - EPS) {
      s.n++; const last = s.n >= E.shouts;
      this.keenWave(p, k, s.slot, E.damage, last ? 2 : 1, s.n, last, now);
      if (last && p.kn === s) this.keenEnd(p, now, 0);
    }
  };
  // why：0 哭完了、1 自己取消、2 被打斷
  P.keenEnd = function (p, now, why) {
    const s = p.kn; if (!s) return; p.kn = null; const key = cdKey(s.k, s.slot);
    if (s.ph) this.events.push(['cs', p.id, 2, s.n, s.slot, s.uid, why ? 1 : 0]);
    else { p.ccd[key] = Math.max(p.ccd[key], now + s.k.cancelCooldown); this.events.push(['cs', p.id, 4, why === 1 ? 1 : 0, s.slot, s.uid]); }
  };
  // 一聲哭：穿牆。end = 引爆範圍內所有的蝴蝶
  P.keenWave = function (p, k, slot, dmg, type, n, end, now) {
    const t = this.tearsOf(p), r = k.radius * (1 + t.wide), x = p.x, y = p.y, M = p.chr.moths, hits = [], e = ['vkw', p.id, Math.round(x), Math.round(y), Math.round(r), type, n, 0]; this.events.push(e);
    this.aoeShades(p, x, y, r, dmg, false);
    for (const q of [...this.players.values()]) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q)) continue;
      const o = this.closest(q, x, y), d = Math.hypot(o.x - x, o.y - y); if (d > r + PR) continue;
      const had = q.mth ? q.mth.d.n : 0;
      this.damage(q, p, dmg, { kind: 'skill', w: skillW(k, slot), dir: d > 0.5 ? Math.atan2(o.y - y, o.x - x) : p.aim, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, fin: end });
      if (!(this.lastDealt > 0)) continue;
      hits.push({ q, had });
      if (type && q.alive) { this.addMoth(q, p, false, k.endless.stacks, now); if (q.alive) this.addMoth(q, p, true, k.endless.stacks, now); }
      if (q.alive && t.ill > 0) this.mothIll(q, p, t.ill, now);
      if (!p.alive) break;
    }
    e[7] = hits.length;
    if (!end) return;
    // 先記下每個人身上有幾層，再一起引爆：這一聲引爆的都算同一波
    const done = new Set(), pops = [];
    for (const h of hits) { const m = h.q.mth, d = h.q.alive ? (m ? m.d.n : 0) : h.had, l = h.q.alive && m ? m.l.n : 0; if (d > 0) done.add(h.q.id); if (d || l) pops.push({ q: h.q, d, l }); }
    for (const h of pops) {
      if (h.d > 0) this.mothBurst(h.q, p, k.perDeath * h.d, done, 0, now);      // 先引爆再混亂：不然混亂的受傷加成會算進這一下
      if (h.l > 0 && h.q.alive && h.q.mth) { h.q.mth.l.n = 0; this.events.push(['vml', h.q.id, p.id, Math.round(h.q.x), Math.round(h.q.y), numb(h.q) ? 1 : 0]); this.mothDaze(h.q, p, k.perLife * h.l, 0, M.griefTime, now); }
    }
  };

  // ------------------------------------------------------------------ 每個 tick
  P.mothOn = function (p) { return !!(p.mth || p.grf || p.kn || p.hym || p.absn); };
  P.tickMoth = function (p, now) {
    const m = p.mth;
    if (m) { if (m.l.n && now >= m.l.until - EPS) m.l.n = 0; if (m.d.n && now >= m.d.until - EPS) m.d.n = 0; if (!m.l.n && !m.d.n) p.mth = null; }
    if (p.grf && now >= p.grf.until - EPS) p.grf = null;
    if (p.absn && now >= p.absn - EPS) p.absn = 0;
    const h = p.hym;
    if (h) {
      if (now >= h.until - EPS) p.hym = null;
      else if (h.m & BOON.regen) { h.acc += h.k.regen * CFG.DT; const n = Math.floor(h.acc + EPS); if (n > 0) { h.acc -= n; if (this.canHeal(p)) this.heal(p, n); } }
    }
    if (p.kn) this.tickKeen(p, now);
  };
  // 所有人都動完之後：黑蝶炸開、連鎖往外傳、回復對帳
  P.mothAfter = function (now) {
    this.updateMothPits(now); this.updateMothQ(now);
    for (const p of this.players.values()) if (p.ebb) { if (p.alive) this.ebbNote(p); else p.ebb = null; }
  };
  P.mothAct = function (p) { return !p.kn ? 0 : p.kn.ph ? ACT.WAIL : ACT.KEEN; };
  P.mothHold = function (p) { return p.kn.ph ? p.kn.k.endless.moveMult : p.kn.k.chargeMoveMult; };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.mothSnap = function (p, msg, now) {
    let l = null; const me = msg.me, left = (o) => (o.n ? r1(Math.max(0, o.until - now)) : 0);
    for (const r of msg.p) { const q = this.byId.get(r[0]), m = q && q.mth; if (m && (m.l.n || m.d.n)) (l || (l = [])).push([q.id, m.l.n, m.d.n, left(m.l), left(m.d)]); }
    if (l) msg.mo = l;
    if (p.ebb) { const no = p.ebb.no - now, half = p.ebb.half - now; if (no > 0 || half > 0) me.eb = [r2(Math.max(0, no)), r2(Math.max(0, half))]; }
    if (p.grf && now < p.grf.until) me.gr = r2(p.grf.until - now);
    { const h = p.hym, ab = p.absn > now ? p.absn - now : 0, ri = p.tinn > now ? p.tinn - now : 0, hu = this.anyMoth ? this.hushAt(p, now) : 0; if (h || ab || ri || hu) me.bx = [h ? h.m : 0, h ? r2(Math.max(0, h.until - now)) : 0, r2(ab), r2(ri), r2(hu)]; }
    if (!p.chr.tears) return;
    me.bn = [p.tr, p.trb, p.trz, p.mtn, p.kn ? r2(Math.max(0, p.kn.until - now)) : 0];
    const k = CHARS.skillOfKind(p.chr, 'condole');
    if (k && this.corpses.length) { const g = []; for (let i = this.corpses.length - 1; i >= 0 && g.length < GRAVES; i--) { const c = this.corpses[i], s = k.graveTime - (now - c.t); if (s > 0) g.push([c.x, c.y, r1(s)]); } if (g.length) me.gv = g; }
  };
  P.mothSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'vma': case 'vmi': case 'vml': case 'vmd': case 'vhy': { if (e[1] === p.id || e[2] === p.id) return true; const q = this.byId.get(e[1]); return !q || this.near(p, q.x, q.y, R); }
      case 'vcd': case 'vsp': return e[1] === p.id || this.near(p, e[2], e[3], R + 100);
      case 'vkw': case 'vst': return e[1] === p.id || this.near(p, e[2], e[3], R + 200);      // 哭聲傳得比較遠
      default: return undefined;                          // vtr：以女妖為中心
    }
  };
  P.debugBanshee = function (p, d) {
    const now = this.time;
    if (d.clear) { this.mothClear(p); this.mothRound(p); this.mothSweep(p); }
    if (Number.isInteger(d.tears) && p.chr.tears) p.tr = Math.max(0, Math.min(p.chr.tears.max, d.tears)); this.tearSet(p);
    if (Number.isInteger(d.bursts)) p.trb = d.bursts;
    if (Number.isInteger(d.zombies)) p.trz = d.zombies;
    if (Number.isInteger(d.next)) p.mtn = d.next;
    if (d.moth) { const a = this.byId.get(d.moth.by) || p, t = now + (d.moth.t || 6); p.mth = { l: { n: d.moth.l | 0, until: t }, d: { n: d.moth.d | 0, until: t }, by: a.id, sid: a.sid }; }
    if (Number.isFinite(d.grief)) p.grf = d.grief > 0 ? { until: now + d.grief, add: 0.1 } : null;
    if (Number.isFinite(d.noheal)) this.ebbOn(p, d.noheal, 0, 0, now);
    if (Number.isFinite(d.half)) this.ebbOn(p, 0, d.half, 0.5, now);
    if (Number.isInteger(d.hymn)) { const a = this.byId.get(d.by) || p, k = CHARS.skillOfKind(CHARS.get('banshee'), 'rewrite'); p.hym = null; if (d.hymn) this.hymnOn(p, a, k, d.hymn, d.hymnT || k.boonTime, now); }
    if (Number.isFinite(d.absent)) { p.absn = d.absent > 0 ? now + d.absent : 0; p.wuUntil = p.absn; }
    if (Number.isFinite(d.ring)) p.tinn = d.ring > 0 ? now + d.ring : 0;
    if (Number.isInteger(d.truth)) p.truth = d.truth;
    if (Number.isInteger(d.ill)) { const a = this.byId.get(d.by); if (a) this.mothIll(p, a, d.illT || 2, now, d.ill); }
  };
  P.debugBansheeState = function (p) {
    const now = this.time, m = p.mth;
    return {
      tears: p.tr, bursts: p.trb, tearZ: p.trz, burstZ: p.trq, moth: m ? { l: m.l.n, d: m.d.n, by: m.by } : null, mothLock: Math.max(0, p.mthL - now), grief: p.grf ? p.grf.until - now : 0,
      noheal: p.ebb ? Math.max(0, p.ebb.no - now) : 0, halfheal: p.ebb ? Math.max(0, p.ebb.half - now) : 0, keen: p.kn ? { ph: p.kn.ph, n: p.kn.n, left: p.kn.until - now, kind: p.kn.k.kind } : null, set: p.gi, hymn: p.hym ? { m: p.hym.m, left: p.hym.until - now } : null, absent: Math.max(0, p.absn - now), ring: Math.max(0, p.tinn - now), guardOff: Math.max(0, p.gbUntil - now)
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  const canHeal = P.canHeal, silence = P.silence, lureMove = P.lureMove, slowOf = P.slowOf, unmovable = P.unmovable, attackCd = P.attackCd;
  // V0.53：「你們會活著」的移速、攻速，十層淚水的攻速；「我不在此處」的時候什麼控制都沾不上（傷害走 wuUntil）
  P.lureMove = function (p) { const m = lureMove.call(this, p); return p.hym ? m * this.hymnMult(p, 'move') : m; };
  P.attackCd = function (p, w) { const cd = attackCd.call(this, p, w), t = w.moth ? this.tearsOf(p).haste : 0; return p.hym || t ? cd / (this.hymnMult(p, 'haste') * (1 + t)) : cd; };
  P.slowOf = function (p) { return p.absn ? 1 : slowOf.call(this, p); };
  P.unmovable = function (p) { return !!p.absn || unmovable.call(this, p); };
  const steadfast = P.steadfast; P.steadfast = function (p) { return !!p.absn || steadfast.call(this, p); };
  for (const f of ['applyVex', 'applyFear', 'applyMute', 'applyCharm', 'applyFlee', 'applyDim']) { const old = P[f]; if (old) P[f] = function (v) { if (v && v.absn) return false; return old.apply(this, arguments); }; }
  P.canHeal = function (p) { return p.ebb && this.time < p.ebb.no - EPS ? false : canHeal.call(this, p); };
  P.silence = function (p, now) { if (p.kn && !p.kn.ph) this.keenEnd(p, now, 2); return silence.call(this, p, now); };
}

module.exports = { install, MOTH_KINDS, ILLS, BOON };
