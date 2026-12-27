'use strict';
/*
 * PIXEL ARENA V0.36 - 測試用角色「神父」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料、武器資料的欄位」，不看角色 id；數字全部在 shared/characters.js（unshaken、close、三個技能）和 shared/weapons.js（lighthammer 的 hammer）。
 * 之後做成 Boss：Boss 版的角色資料寫同樣的欄位就沿用得到這一份。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.36」就看得到每一個接點）。
 *
 * 第一批：不受動搖、光之巨錘、Close、審判、受刑吧、Shift+Delete。第二批：第二階段（「依保存之規律所示」「震怒之日」）；音樂在 public/js/diesirae.js。
 * 擁有者專屬被動還沒做。
 *
 * ── 固有能力「不受動搖」（角色資料的 unshaken）─────────────────────────
 *   沿用 V0.27 的 steadfast()：傷害照算，但擊退、暈眩、受擊硬直、撕咬都不算；抓取、釘住、魅惑、吞進盒子、冊封、束縛的招式在找目標時就跳過他。
 *   每個 tick 的開頭（tickPriest）和結尾（priestAfter）把 shared/status.js 的 BAD 全部清掉（calm），外來的位移（p.kvx / p.kvy）歸零。
 *   這個檔案另外包了幾個別的檔案的函式（都在 install() 的最後面）：
 *     steadfast   有 unshaken 的人永遠算
 *     sealable    道破、強制進入冷卻封不到他
 *     covHit      盟約連不到他
 *     sightOf     聖誕驚魂夜、變暗不縮小他的視野
 *     lureMove    被「受刑吧」固定在半空的人（任何角色）移動速度 0（瀏覽器的移動預測看得到這個倍率）
 *     modsOf      被 Close 關掉衝刺的人（任何角色）不能衝刺
 *   真的擋下了什麼：事件 ['xi', 他]（光輪閃一下，看得到他的人都看到「無效」），同一種效果連續中只顯示一次。
 *   抓取這一類「找目標時就跳過」的招式不會進到這裡，所以不會跳「無效」，只是抓不到。
 *
 * ── 光之巨錘（武器的 hammer）──────────────────────────────────
 *   hammerSwing(p)  按攻擊鍵：p.hm = { step, st, at, w }，at = 打下去的時間（前搖 st.windup 秒）；事件 'xw'
 *   hammerHit(p)    時間到：橫掃看距離和角度、砸下看落點的半徑，都不看牆、掩體、盾牌、結界；事件 'xh'
 *   p.hmStep / p.hmAt  上一段是第幾段、幾秒以前要接下一段（過了就從第一段重來）
 *
 * ── 被動「漆黑之神的權能／系統維護工具」（角色資料的 close）──────────────────
 *   damage() 的最後呼叫 priestDamage()：有這個被動的人真的打到人（護甲吸收也算），就 addNails()。
 *   傷害的 o.nails = 這一下附加幾根（沒寫 = 1；0 = 不附加，「受刑吧」敲進去的那幾下）；o.pierce = 無視盾牌（這個檔案的每一下都帶）。
 *   q.xn = { n, until, by, bysid }  身上的釘：幾根、什麼時候消失（再命中重新計時）
 *   q.xc = [{ f, until }]           被關閉的功能：f = 0 / 1 / 2 Q、E、C 那一格、3 衝刺、4 換武器、5 小地圖與隊友標示
 *   滿 need 根：釘子用掉（多出來的留著），closeOne() 從這個人「現在有的功能」裡隨機關一項；已經關著的不重複選。
 *   有 unshaken 的人不會被釘；Boss 會被釘、但不會被 Close（釘子最多疊到 need 根）。
 *
 * ── 主動技能（startPriest）───────────────────────────────────
 *   judgment 審判      this.judgs = [{ id, o, osid, x, y, k, at, i, w }]；updateJudgs() 時間到一根一根落下
 *   torment  受刑吧    p.xt = { q, qsid, n, i, next, gap, until, k, w, held }；目標 q.xh = { until, x, y, by }（固定在半空）
 *   erase    Shift+Delete  p.xe = { q, qsid, t0, until, k, slot, w, hurt }；跑滿 → eraseKill()：直接 kill()，不經過 damage()，所以保命的被動都不會觸發
 *
 * ── 第二階段（角色資料的 diesirae、duty；V0.36 第二批）────────────────────────
 *   damage() 扣完血、其他保命被動之前：生命掉到 0、有 diesirae、還沒進過第二階段 → wrathRise()：生命鎖在 1，
 *     p.xph = { t0, hold, x, y, sh, max, reach, took }：hold 以前是轉場（全場安靜；他不會受傷、不能動、不能出手），
 *     sh / max = 特殊護盾「保存」（duty.shield；不會回復）、reach = 攻擊與技能的範圍倍率（duty.reach）。
 *   第二階段受到的傷害：damage() 在護甲之後呼叫 wrathShield()——護盾還在：全部由護盾承受，生命不動（一下打穿也一樣，多的不算）；
 *     護盾沒了：照原本的傷害扣，生命只有 1，所以任何傷害都會死。生命鎖住，不能回復（heal、canHeal）。
 *   處決和即死（monarch.js 的 slay、即死年的結算、別的神父的 Shift+Delete）：第一階段 → 進入第二階段；第二階段 → 算 slayAs 點傷害（傷害的 o.slay）。
 *   範圍：巨錘的每一段（距離、落點、半徑、震開的那一圈）和三個技能（距離、半徑、Shift+Delete 中斷的距離）× reach；準心離目標多近算指到（pick）不變。
 *   巨錘第三段多一道光柱（diesirae.pillar）：this.pillars = [{ o, osid, x, y, r, at, k, w }]，砸下之後 delay 秒落在同一個位置。
 *   第二階段到他死亡為止；重生、換角色從第一階段重新開始。
 *
 * ── 事件（都只給畫面用；第 2 欄一律是神父，所以照 room.js 的預設規則送給他附近的人；xn / xc / xb / xi 的第 2 欄是當事人）──
 *   ['xw', 神父, 第幾段, 前搖秒數, 這一段的間隔]                 出手：光輪亮、錘影出現、光線拼成巨錘
 *   ['xh', 神父, 第幾段, x, y, 方向, 打到幾人]                   打下去（x, y：橫掃是他的位置、砸下是落點）
 *   ['xi', 當事人]                                           免疫了一次
 *   ['xn', 當事人, 幾根, 持續秒數, 誰釘的]                       釘的數量變了（0 = 用掉或消失）
 *   ['xc', 當事人, 功能, 秒數, 誰關的]                           Close
 *   ['xb', 當事人, 功能]                                      按了被關掉的功能
 *   ['xj', 神父, 1, 編號, x, y, 半徑, 預兆秒數, 幾根, 間隔]         審判：預兆
 *   ['xj', 神父, 2, 編號, x, y, 半徑, 第幾根, 打到幾人]            審判：一根釘落下
 *   ['xt', 神父, 1, 目標, 幾根, 有沒有固定, 秒數] / [.., 2, 目標, 第幾下, 幾根] / [.., 3, 目標]    受刑吧：開始、敲一下、結束
 *   ['xd', 神父, 1, 目標, 秒數] / [.., 2, 目標, x, y] / [.., 3, 目標, 原因] / [.., 4, 目標]    Shift+Delete：開始、刪除完成、刪除失敗、對 Boss 的傷害
 *                                                            失敗的原因：1 目標不在了、2 距離太遠、3 自己受傷太多、4 自己倒下
 *   ['xp', 神父, 1, x, y, 安靜幾秒, 護盾] / [.., 2, 護盾還剩, 護盾上限, 這一下吸收] / [.., 3, 0, 護盾上限, 這一下吸收]    進入第二階段（全場都收得到）、護盾受擊、護盾破了
 *   ['xr', 神父, 1, x, y, 半徑, 幾秒後落下] / [.., 2, x, y, 半徑, 打到幾人]    巨錘第三段的光柱：預告、落下
 * 快照的 xs 另外有 p: [[神父, 1 轉場 / 2 第二階段, 護盾, 護盾上限, 樂曲播了幾秒（轉場中是負的）]]——全場同步播放的樂曲照這個時間對。
 * 快照：msg.xs = { n: [[誰, 幾根, 還剩幾秒]], c: [[誰, 功能, 還剩幾秒]], h: [[誰, 還剩幾秒]], e: [[目標, 神父, 還剩幾秒, 一共幾秒]] }（場上都沒有就不送）
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');
const { WEAPONS } = require('../shared/weapons.js');

const PR = CFG.PLAYER_R, D2R = Math.PI / 180;
const PRIEST_KINDS = { judgment: true, torment: true, erase: true };
const FN = { Q: 0, E: 1, C: 2, SPRINT: 3, SWITCH: 4, MAP: 5 };
const FN_MAX = 5;
const NOTE_GAP = 1.5;            // 同一種效果隔多久沒中，再中才算「新的一次」（站在減速區裡不會一直跳「無效」）

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, charW, nextAttackAt, angDiff } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 進場、重生、死亡、離開
  // 重生、換角色、測試的 reset：身上的東西全部從頭來
  P.priestClear = function (p) {
    if (p.xt) this.endTorment(p, false);
    if (p.xe) this.endErase(p, 0);
    p.hm = null; p.hmStep = -1; p.hmAt = 0; p.xt = null; p.xe = null;
    p.xn = null; p.xc = null; p.xh = null; p.xiAt = -9; p.xik = null; p.xbAt = -9;
    p.xph = null;                                        // 第二階段：重生、換角色從第一階段重新開始
  };
  // 死亡的那一刻（room.js 的 kill()；任何角色）
  P.priestDeath = function (v) {
    if (v.xt) this.endTorment(v, true);
    if (v.xe) this.endErase(v, 4);
    v.hm = null; v.hmStep = -1;
    if (v.xn) { v.xn = null; this.events.push(['xn', v.id, 0, 0, 0]); }
    v.xc = null; v.xh = null;
    v.xph = null;                                        // 第二階段到這裡為止（樂曲照快照的 xs.p 停下來）
  };
  // 離開房間、換角色（給人）或換地圖、新的一局（不給人）：還沒落下的釘收掉
  P.priestSweep = function (p) {
    if (this.pillars) this.pillars = p ? this.pillars.filter(j => j.o !== p.id) : [];
    if (!p) for (const q of this.players.values()) q.xph = null;      // 對戰結束、換地圖：第二階段到這裡為止（樂曲跟著停）
    if (!this.judgs) return;
    this.judgs = p ? this.judgs.filter(j => j.o !== p.id) : [];
  };

  // ------------------------------------------------------------------ 固有能力「不受動搖」
  P.unshakenNote = function (p, now) {
    const U = p.chr.unshaken;
    if (!U || now < p.xiAt + U.flash - EPS) return;
    p.xiAt = now;
    this.events.push(['xi', p.id]);
  };
  // 清掉身上所有負面狀態、外來的位移；有新中的才提示
  P.calm = function (p, now) {
    let fresh = false;
    if (p.kvx || p.kvy) { p.kvx = 0; p.kvy = 0; }
    for (const d of STATUS.BAD) {
      if (d.firm || !this.wipeBad(p, d, now)) continue;    // firm：V0.51，女妖的蝴蝶照樣停得住
      const seen = p.xik || (p.xik = {});
      if (!(now - seen[d.key] < NOTE_GAP)) fresh = true;
      seen[d.key] = now;
    }
    if (fresh) this.unshakenNote(p, now);
  };
  // 每個 tick 的開頭（room.js 的 updatePlayer；有 unshaken 的人，或身上有釘、被 Close、被固定、正在出手或施放的人才會到這裡）
  P.tickPriest = function (p, now) {
    if (p.chr.unshaken) this.calm(p, now);
    if (p.xph && p.hp > 1) p.hp = 1;                     // 第二階段：生命鎖在 1（不經過 heal() 的回復也一樣）
    if (p.xn && now >= p.xn.until - EPS) { p.xn = null; this.events.push(['xn', p.id, 0, 0, 0]); }
    if (p.xc) { p.xc = p.xc.filter(c => now < c.until - EPS); if (!p.xc.length) p.xc = null; }
    if (p.xh && now >= p.xh.until - EPS) p.xh = null;
    if (p.hm && now >= p.hm.at - EPS) this.hammerHit(p, now);
    if (p.xt) this.tickTorment(p, now);
    if (p.xe) this.tickErase(p, now);
  };
  // step() 裡所有位移都算完之後：這個 tick 新中的負面狀態清掉；被固定在半空的人拉回原地；還沒落下的釘
  P.priestAfter = function (now) {
    if (this.judgs && this.judgs.length) this.updateJudgs(now);
    if (this.pillars && this.pillars.length) this.updatePillars(now);
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      if (p.chr.unshaken) this.calm(p, now);
      const h = p.xh;
      if (h && !p.grabbedBy && !p.air && !p.pin) { p.x = h.x; p.y = h.y; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false; }
      const ph = p.xph;
      if (ph && now < ph.hold - EPS) { p.x = ph.x; p.y = ph.y; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false; }      // 進入第二階段的轉場：停在原地
    }
  };

  // ------------------------------------------------------------------ 光之巨錘
  P.hammerSwing = function (p, w, now, want) {
    const H = w.hammer;
    if (!want || p.hm || p.xt || p.xe || now < p.nextFire[p.w] || (p.xph && now < p.xph.hold - EPS)) return;
    const step = p.hmStep >= 0 && now <= p.hmAt + EPS ? (p.hmStep + 1) % H.steps.length : 0, st = this.reachStep(p, H.steps[step]);
    const cd = st.time * this.attackCd(p, w) / w.cooldown;      // 攻擊速度的增減照比例算在每一段的間隔上
    p.firePressT = -1; p.chainStep = -1;
    p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, cd);
    p.hmStep = step; p.hmAt = p.nextFire[p.w] + H.window;
    p.hm = { step, st, at: now + st.windup, w: p.w };
    if (p.wr) this.exposeSkin(p, 1);
    if (p.invulnUntil > now) p.invulnUntil = now;        // 一出手就失去重生無敵
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    this.events.push(['xw', p.id, step, r2(st.windup), r2(cd)]);
  };
  P.hammerHit = function (p, now) {
    const s = p.hm, st = s.st, aim = p.aim, at = this.events.length;
    p.hm = null;
    let n = 0, cx = p.x, cy = p.y;
    if (st.smash) {
      cx = p.x + Math.cos(aim) * st.ahead; cy = p.y + Math.sin(aim) * st.ahead;
      this.aoeShades(p, cx, cy, st.radius, st.dmg, false);
      for (const q of [...this.players.values()]) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const qn = this.closest(q, cx, cy), dx = qn.x - cx, dy = qn.y - cy, d = Math.hypot(dx, dy);
        if (d > (st.push || st.radius)) continue;
        const dir = d > 1 ? Math.atan2(dy, dx) : aim;
        if (d <= st.radius) {
          if (this.damage(q, p, st.dmg, { kind: 'melee', w: s.w, dir, kb: st.kb, stun: 0, x: q.x, y: q.y, pierce: true, nails: st.nails, fin: true }) !== 3) n++;
        } else this.shove(q, dir, st.pushKb);           // 傷害範圍外面的那一圈：只震開，不受傷
      }
      const PL = p.xph && p.chr.diesirae ? p.chr.diesirae.pillar : null;      // 第二階段：第三段多一道光柱
      if (PL) {
        (this.pillars || (this.pillars = [])).push({ o: p.id, osid: p.sid, x: cx, y: cy, r: st.radius, at: now + PL.delay, k: PL, w: s.w });
        this.events.push(['xr', p.id, 1, r1(cx), r1(cy), Math.round(st.radius), r2(PL.delay)]);
      }
    } else {
      const half = st.arc * D2R / 2, hit = new Set();
      this.arcProps(p, aim, st.range, half, hit, st.dmg);         // 煙囪、咬著人的盒子
      for (const q of this.players.values()) {                     // 巫妖的陰影
        const sh = q.sh;
        if (!sh || !sh.up || q === p || !q.alive || this.ally(p, q)) continue;
        const sx = sh.x - p.x, sy = sh.y - p.y, sd = Math.hypot(sx, sy);
        if (sd > st.range + CFG.HIT_R || (sd > PR && Math.abs(angDiff(Math.atan2(sy, sx), aim)) > half)) continue;
        this.hitShade(q, p, st.dmg);
      }
      for (const q of [...this.players.values()]) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const reach = st.range + this.bodyR(q), qn = this.nearArc(q, p.x, p.y, aim, half, reach), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
        if (d > reach) continue;
        const dir = Math.atan2(dy, dx);
        if (d > PR && Math.abs(angDiff(dir, aim)) > half) continue;
        if (this.damage(q, p, st.dmg, { kind: 'melee', w: s.w, dir: d > 0.01 ? dir : aim, kb: st.kb, stun: 0, x: q.x, y: q.y, pierce: true, nails: st.nails }) !== 3) n++;
      }
    }
    this.events.splice(at, 0, ['xh', p.id, s.step, r1(cx), r1(cy), r2(aim), n]);      // 排在它造成的傷害前面：畫面先打下去、再跳數字
  };
  // 只推開、不受傷（推不動的、正被抓著或釘著的不動）
  P.shove = function (q, dir, kb) {
    if (!(kb > 0) || this.unmovable(q) || this.steadfast(q) || q.grabbedBy || q.pin || q.nl || q.xh || q.vow || this.aloft(q)) return;
    const k = kb * (q.chr.resist ? q.chr.resist.knockback : 1);
    q.kvx += Math.cos(dir) * k; q.kvy += Math.sin(dir) * k;
  };

  // ------------------------------------------------------------------ 釘與 Close
  // damage() 的最後（每一次真的結算的傷害都會到這裡；dealt = 扣掉的生命 + 護甲和護盾吸收的）
  P.priestDamage = function (v, a, dealt, o, now) {
    if (v.chr.unshaken && a !== v && (o.kb > 0 || o.stun > 0)) this.unshakenNote(v, now);
    if (!(dealt > 0)) return;
    if (v.xe) v.xe.hurt += dealt;                        // Shift+Delete 途中受了多少傷
    if (a && a !== v && a.chr.close && v.hp > 0 && o.nails !== 0) this.addNails(v, a, o.nails || 1, now);
  };
  P.nailsOf = function (q, now) { return q.xn && now < q.xn.until ? q.xn.n : 0; };
  P.closedOf = function (q, f, now) { return !!q.xc && q.xc.some(c => c.f === f && now < c.until); };
  P.addNails = function (v, a, n, now) {
    const K = a.chr.close;
    if (!K || !v.alive || v.chr.unshaken) return;
    let cur = this.nailsOf(v, now) + n;
    if (cur >= K.need && !v.bo) { cur -= K.need; this.closeOne(v, a, K, now); }
    cur = Math.min(cur, K.need);
    v.xn = cur > 0 ? { n: cur, until: now + K.nailTime, by: a.id, bysid: a.sid } : null;
    this.events.push(['xn', v.id, cur, cur > 0 ? r2(K.nailTime) : 0, a.id]);
  };
  // 這個人現在有哪些功能可以關
  P.closable = function (q) {
    const out = [];
    if (this.mode.skills !== false) { const ks = this.kOf(q), cs = this.cOf(q); for (let i = 0; i < 3; i++) if (ks[i] || cs[i]) out.push(i); }
    if (!q.zb) out.push(FN.SPRINT);
    if (!q.zb && q.slots && q.slots.length > 1) out.push(FN.SWITCH);
    if (!q.zb && !q.bot) out.push(FN.MAP);
    return out;
  };
  // 關掉一項功能（f 沒給 = 隨機）。回傳關的是哪一項
  P.closeOne = function (v, a, K, now, f) {
    if (!(f >= 0 && f <= FN_MAX)) {
      const all = this.closable(v), open = all.filter(x => !this.closedOf(v, x, now)), pool = open.length ? open : all;
      f = pool.length ? pool[Math.floor(Math.random() * pool.length)] : FN.SPRINT;
    }
    v.xc = (v.xc || []).filter(c => c.f !== f);
    v.xc.push({ f, until: now + K.time });
    if (f === FN.SPRINT) v.sprinting = false;
    this.events.push(['xc', v.id, f, r2(K.time), a ? a.id : 0]);
    return f;
  };
  P.closeNote = function (p, f, now) {
    if (now < p.xbAt + 0.6) return;
    p.xbAt = now;
    this.events.push(['xb', p.id, f]);
  };
  // 按了 Q / E / C（room.js 的 updateSkills）：那一格被關掉了就不發動。回傳 true = 擋下了
  P.closedKey = function (p, i, now) {
    if (!this.closedOf(p, i, now)) return false;
    p.kPressT[i] = -1;
    this.closeNote(p, i, now);
    return true;
  };
  // 換武器（room.js 的 onSwitch）。回傳 true = 擋下了
  P.closedSwitch = function (p) {
    if (!this.closedOf(p, FN.SWITCH, this.time)) return false;
    this.closeNote(p, FN.SWITCH, this.time);
    return true;
  };

  // ------------------------------------------------------------------ 主動技能
  // 指定一名敵人：離自己 range 以內、離準心 pick 以內的敵人裡離準心最近的；沒送準心距離（電腦對手）就看瞄準的那條線。不看牆
  P.priestTarget = function (p, k, now, ok) {
    const ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : 0, cx = p.x + ux * ad, cy = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.gone || q.air || this.ally(p, q) || (this.story && !this.story.canHurt(q, p)) || !ok(q)) continue;
      const qn = ad > 0 ? this.closest(q, cx, cy) : this.nearLine(q, p.x, p.y, ux, uy, k.range), dx = qn.x - p.x, dy = qn.y - p.y;
      if (Math.hypot(dx, dy) > k.range + PR) continue;
      let sc;
      if (ad > 0) sc = Math.hypot(qn.x - cx, qn.y - cy);
      else { const along = Math.max(0, Math.min(k.range, dx * ux + dy * uy)); sc = Math.hypot(dx - ux * along, dy - uy * along); }
      if (sc > k.pick + PR || sc >= bestS) continue;
      best = q; bestS = sc;
    }
    return best;
  };
  P.startPriest = function (p, slot, k, now, ev) {
    if (p.xt || p.xe || p.hm) return true;               // 正在敲釘、刪除、揮錘：不發動、不進冷卻
    if (p.xph) { if (now < p.xph.hold - EPS) return true; k = this.reachKind(p, k); }      // 進入第二階段的轉場中不能施放；第二階段的範圍變大
    const go = () => {
      p.ccd[cdKey(k, slot)] = now + k.cooldown;
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    };
    if (k.kind === 'judgment') {
      const map = this.map, d = Math.max(0, Math.min(k.range, p.aimD > 0 ? p.aimD : k.range * 0.5));
      const x = Math.max(8, Math.min(map.PW - 8, p.x + Math.cos(p.aim) * d)), y = Math.max(8, Math.min(map.PH - 8, p.y + Math.sin(p.aim) * d));
      go(); ev(1, 0);
      const n = Math.max(1, Math.round(k.nails));
      this.judgN = (this.judgN || 0) % 60000 + 1;
      (this.judgs || (this.judgs = [])).push({ id: this.judgN, o: p.id, osid: p.sid, x, y, k, at: now + k.warn, i: 0, n, w: charW(slot) });
      this.events.push(['xj', p.id, 1, this.judgN, r1(x), r1(y), Math.round(k.radius), r2(k.warn), n, r2(k.gap)]);
      return true;
    }
    if (k.kind === 'torment') {
      const q = this.priestTarget(p, k, now, (t) => this.nailsOf(t, now) > 0 || (!!t.xc && t.xc.some(c => now < c.until)));
      if (!q) { ev(6, 0); return true; }                 // 沒指到帶釘的人：不發動、不進冷卻
      go();
      const closed = !!q.xc && q.xc.some(c => now < c.until);
      const n = Math.max(1, Math.round(Math.max(this.nailsOf(q, now), closed ? k.closedAs : 0)));
      if (q.xn) { q.xn = null; this.events.push(['xn', q.id, 0, 0, p.id]); }      // 釘子用掉
      const held = !this.unmovable(q) && !this.steadfast(q) && !q.vow && !q.grabbedBy && !q.pin;
      if (held) {
        this.haltMove(q, now); this.interrupt(q, now);
        q.swing = null; q.blocking = false; q.kvx = 0; q.kvy = 0;
        q.xh = { until: now + k.hold, x: q.x, y: q.y, by: p.id };
        q.stunUntil = Math.max(q.stunUntil, now + k.hold);
        this.breakCombo(q);
      }
      p.xt = { q: q.id, qsid: q.sid, n, i: 0, next: now + k.first, gap: Math.max(0.05, (k.hold - k.first) / n), until: now + k.hold, k, w: charW(slot), held };
      ev(1, n);
      this.events.push(['xt', p.id, 1, q.id, n, held ? 1 : 0, r2(k.hold)]);
      return true;
    }
    // erase
    const q = this.priestTarget(p, k, now, (t) => now >= t.invulnUntil);
    if (!q) { ev(6, 0); return true; }
    go(); ev(1, 0);
    p.xe = { q: q.id, qsid: q.sid, t0: now, until: now + k.time, k, slot, w: charW(slot), hurt: 0 };
    this.events.push(['xd', p.id, 1, q.id, r2(k.time)]);
    return true;
  };

  // ---- 審判：三根釘依序落下
  P.updateJudgs = function (now) {
    for (const j of this.judgs) {
      while (j.i < j.n && now >= j.at + j.i * j.k.gap - EPS) {
        const own = who(this, j.o, j.osid), k = j.k, at = this.events.length;
        let n = 0;
        if (own) {
          this.aoeShades(own, j.x, j.y, k.radius, k.damage, false);
          for (const q of [...this.players.values()]) {
            if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
            const qn = this.closest(q, j.x, j.y), dx = qn.x - j.x, dy = qn.y - j.y;
            if (dx * dx + dy * dy > k.radius * k.radius) continue;
            const dir = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : q.aim + Math.PI;
            if (this.damage(q, own, k.damage, { kind: 'skill', w: j.w, dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nails: k.add, act: true }) !== 3) n++;
          }
        }
        this.events.splice(at, 0, ['xj', j.o, 2, j.id, r1(j.x), r1(j.y), Math.round(k.radius), j.i, n]);
        j.i++;
      }
    }
    this.judgs = this.judgs.filter(j => j.i < j.n);
  };

  // ---- 受刑吧：把釘子一根一根敲進去
  P.tickTorment = function (p, now) {
    const s = p.xt, q = who(this, s.q, s.qsid);
    if (!q || !q.alive) { this.endTorment(p, true); return; }
    while (p.xt === s && s.i < s.n && now >= s.next - EPS) {
      s.i++; s.next += s.gap;
      this.events.push(['xt', p.id, 2, q.id, s.i, s.n]);
      this.damage(q, p, s.k.damage, { kind: 'skill', w: s.w, dir: Math.atan2(q.y - p.y, q.x - p.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nails: 0, act: true, fin: s.i === s.n });
      if (!q.alive) { if (p.xt === s) this.endTorment(p, true); return; }
    }
    if (p.xt === s && (s.i >= s.n || now >= s.until - EPS)) this.endTorment(p, true);
  };
  P.endTorment = function (p, tell) {
    const s = p.xt;
    if (!s) return;
    p.xt = null;
    const q = who(this, s.q, s.qsid);
    if (q && q.xh && q.xh.by === p.id) { q.xh = null; if (q.alive) q.stunUntil = Math.min(q.stunUntil, this.time); }
    if (tell) this.events.push(['xt', p.id, 3, s.q]);
  };

  // ---- Shift+Delete
  P.tickErase = function (p, now) {
    const s = p.xe, q = who(this, s.q, s.qsid), k = s.k;
    if (!q || !q.alive) { this.endErase(p, 1); return; }
    if (this.distTo(q, p.x, p.y) > k.leash) { this.endErase(p, 2); return; }
    if (s.hurt >= k.breakDamage) { this.endErase(p, 3); return; }
    if (now < s.until - EPS) return;
    p.xe = null;
    if (q.pod && !q.bo) { this.events.push(['xd', p.id, 4, q.id]); this.podSave(q); return; }      // V0.47：站在指揮台上——刪掉的是台子
    if (q.chr.diesirae && !q.bo) {                       // 有「震怒之日」的人：刪除算一次即死（第一階段 → 進入第二階段；第二階段 → slayAs 點傷害）
      this.events.push(['xd', p.id, 4, q.id]);
      this.wrathSlay(q, p, { w: s.w, dir: Math.atan2(q.y - p.y, q.x - p.x) });
      return;
    }
    if (q.bo) {                                          // Boss：改成一下傷害
      this.events.push(['xd', p.id, 4, q.id]);
      this.damage(q, p, k.bossDamage, { kind: 'skill', w: s.w, dir: Math.atan2(q.y - p.y, q.x - p.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nails: 0, act: true, fin: true });
      return;
    }
    this.events.push(['xd', p.id, 2, q.id, r1(q.x), r1(q.y)]);
    this.eraseKill(q, p, s.w);
  };
  // why：0 不提示（重生、換角色）、1 目標不在了、2 距離太遠、3 自己受傷太多、4 自己倒下
  P.endErase = function (p, why) {
    const s = p.xe;
    if (!s) return;
    p.xe = null;
    if (!why) return;
    const c = cdKey(s.k, s.slot);
    p.ccd[c] = Math.min(p.ccd[c], this.time + s.k.failCooldown);      // 刪除失敗：冷卻縮短
    this.events.push(['xd', p.id, 3, s.q, why]);
  };
  // 永久刪除：不經過 damage()，所以不墜王座、金線、保存神域的宣告、熱身完畢都不會觸發；kill() 裡看 o.erase 不留屍體
  P.eraseKill = function (q, a, w) {
    if (!q.alive) return;
    q.ud = null; q.lsUntil = 0; q.wuUntil = 0; q.invulnUntil = 0;
    this.kill(q, a, { w, dir: Math.atan2(q.y - a.y, q.x - a.x), erase: true, act: true });
  };

  // ------------------------------------------------------------------ 第二階段（V0.36 第二批；說明在最上面）
  // 範圍變大之後的那一段巨錘、那一種技能（原本的資料不動，另外算一份、存起來重複用）
  const reachMemo = new Map();
  const scaled = (src, m, keys) => {
    const key = m.toFixed(3);
    let byM = reachMemo.get(src);
    if (!byM) reachMemo.set(src, byM = {});
    if (byM[key]) return byM[key];
    const out = Object.assign({}, src);
    for (const f of keys) if (typeof src[f] === 'number') out[f] = src[f] * m;
    return (byM[key] = out);
  };
  P.reachOf = function (p) { return p.xph ? p.xph.reach : 1; };
  P.reachStep = function (p, st) { const m = this.reachOf(p); return m === 1 ? st : scaled(st, m, ['range', 'ahead', 'radius', 'push']); };
  P.reachKind = function (p, k) { const m = this.reachOf(p); return m === 1 ? k : scaled(k, m, ['range', 'radius', 'leash']); };
  // 第一次受到致命傷害：生命鎖在 1，進入第二階段（先是 silence 秒的轉場）
  P.wrathRise = function (v, a, now) {
    const W = v.chr.diesirae, D = v.chr.duty;
    if (!W || v.xph || !v.alive) return false;
    v.hp = 1;
    v.xph = { t0: now, hold: now + W.silence, x: v.x, y: v.y, sh: D ? D.shield : 0, max: D ? D.shield : 0, reach: D ? D.reach : 1, took: 0 };
    v.hm = null; v.hmStep = -1; v.kvx = 0; v.kvy = 0;    // 揮到一半的巨錘放下（敲釘、刪除照樣進行）
    this.events.push(['xp', v.id, 1, r1(v.x), r1(v.y), r2(W.silence), v.xph.max]);
    return true;
  };
  // 第二階段受到的傷害（damage() 在護甲之後呼叫；rest = 護甲吸收之後剩下的）。回傳「不扣生命的部分」
  P.wrathShield = function (v, rest, o, now) {
    const s = v.xph;
    s.took = 0;
    if (!(rest > 0)) return 0;
    if (now < s.hold - EPS) return rest;                 // 轉場中：不會受傷
    if (o && o.slay) rest = Math.max(1, v.chr.diesirae ? v.chr.diesirae.slayAs : rest);      // 處決、即死：算固定的傷害
    if (!(s.sh > 0)) return 0;                           // 護盾沒了：照扣（生命只有 1）
    const ab = Math.min(s.sh, rest);
    s.sh -= ab; s.took = ab;
    this.events.push(['xp', v.id, s.sh > 0 ? 2 : 3, Math.round(s.sh), s.max, Math.round(ab)]);
    return 1e9;                                          // 護盾還在的這一下：生命不動（打穿了多的也不算）
  };
  // 處決、即死打在有「震怒之日」的人身上。before：確定會死的時候先呼叫。回傳有沒有死
  P.wrathSlay = function (v, a, o, before) {
    const now = this.time, W = v.chr.diesirae;
    if (!v.alive) return false;
    if (!v.xph) { this.wrathRise(v, a, now); return false; }
    if (now >= v.xph.hold - EPS && !(v.xph.sh > 0) && now >= v.invulnUntil && before) before();
    this.damage(v, a, W.slayAs, { kind: 'skill', w: o.w, dir: o.dir || 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, fin: true, pure: true, nobonus: true, nails: 0, slay: true });
    return !v.alive;
  };
  // 巨錘第三段的光柱：時間到落下
  P.updatePillars = function (now) {
    for (const j of this.pillars) {
      if (now < j.at - EPS) continue;
      j.done = true;
      const own = who(this, j.o, j.osid), at = this.events.length;
      let n = 0;
      if (own && own.alive) {
        this.aoeShades(own, j.x, j.y, j.r, j.k.damage, false);
        for (const q of [...this.players.values()]) {
          if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
          const qn = this.closest(q, j.x, j.y), dx = qn.x - j.x, dy = qn.y - j.y;
          if (dx * dx + dy * dy > j.r * j.r) continue;
          const dir = Math.hypot(dx, dy) > 1 ? Math.atan2(dy, dx) : q.aim + Math.PI;
          if (this.damage(q, own, j.k.damage, { kind: 'melee', w: j.w, dir, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nails: j.k.nails, fin: true }) !== 3) n++;
        }
      }
      this.events.splice(at, 0, ['xr', j.o, 2, r1(j.x), r1(j.y), Math.round(j.r), n]);
    }
    this.pillars = this.pillars.filter(j => !j.done);
  };

  // ------------------------------------------------------------------ 送給畫面的
  P.priestSnap = function (now) {
    let n = null, c = null, h = null, e = null, ph = null;
    for (const p of this.players.values()) {
      if (p.gone || !p.alive) continue;
      if (p.xn && now < p.xn.until) (n || (n = [])).push([p.id, p.xn.n, r1(p.xn.until - now)]);
      if (p.xc) for (const x of p.xc) if (now < x.until) (c || (c = [])).push([p.id, x.f, r1(x.until - now)]);
      if (p.xh && now < p.xh.until) (h || (h = [])).push([p.id, r1(p.xh.until - now)]);
      if (p.xe) (e || (e = [])).push([p.xe.q, p.id, r2(Math.max(0, p.xe.until - now)), r2(p.xe.k.time)]);
      if (p.xph) (ph || (ph = [])).push([p.id, now < p.xph.hold - EPS ? 1 : 2, Math.round(p.xph.sh), p.xph.max, r2(now - p.xph.hold)]);
    }
    if (!n && !c && !h && !e && !ph) return null;
    const out = {};
    if (n) out.n = n; if (c) out.c = c; if (h) out.h = h; if (e) out.e = e; if (ph) out.p = ph;
    return out;
  };

  // ------------------------------------------------------------------ 測試指令（只有 testHooks 的房間）
  //   { cmd: 'xnail', n, by }    自己身上多 n 根釘（by = 誰釘的；沒給就找場上第一個有 close 被動的人，再沒有就用神父的資料）
  //   { cmd: 'xclose', f }       自己被關掉一項功能（f：0 ~ 5；沒給 = 隨機）
  //   { cmd: 'xclear' }          身上的釘、Close、固定全部清掉
  //   { cmd: 'xphase', sh }      自己（要有「震怒之日」）直接進入第二階段；sh = 護盾改成幾點（沒給就照資料）
  P.debugPriest = function (p, d) {
    const now = this.time;
    if (d.cmd === 'xclear') { p.xn = null; p.xc = null; p.xh = null; return; }
    if (d.cmd === 'xphase') { if (!p.xph) this.wrathRise(p, null, now); if (p.xph && Number.isFinite(d.sh)) p.xph.sh = Math.max(0, Math.min(p.xph.max, d.sh)); return; }
    let a = Number.isInteger(d.by) ? this.byId.get(d.by) : null;
    if (!a) for (const q of this.players.values()) if (q !== p && q.chr.close) { a = q; break; }
    const K = a && a.chr.close ? a.chr.close : CHARS.get('priest').close;
    if (d.cmd === 'xnail') {
      if (a && a.chr.close) this.addNails(p, a, Math.max(1, Math.round(d.n) || 1), now);
      else { const n = Math.max(0, Math.min(K.need - 1, Math.round(d.n) || 1)); p.xn = n ? { n, until: now + K.nailTime, by: 0, bysid: 0 } : null; }
    } else this.closeOne(p, a, K, now, Number.isInteger(d.f) ? d.f : undefined);
  };
  P.debugPriestState = function (p) {
    const now = this.time;
    return {
      xn: this.nailsOf(p, now), xc: p.xc ? p.xc.filter(c => now < c.until).map(c => c.f) : [], xh: p.xh ? r2(p.xh.until - now) : 0,
      xph: p.xph ? [now < p.xph.hold ? 1 : 2, p.xph.sh, p.xph.max, p.xph.reach] : null,
      hm: p.hm ? p.hm.step : -1, hmStep: p.hmStep, xt: p.xt ? [p.xt.q, p.xt.i, p.xt.n] : null, xe: p.xe ? [p.xe.q, r2(p.xe.until - now), p.xe.hurt] : null
    };
  };

  // ------------------------------------------------------------------ 包在別的檔案的函式外面（說明在最上面）。要排在那些檔案的 install() 之後
  const steadfast = P.steadfast, sealable = P.sealable, covHit = P.covHit, sightOf = P.sightOf, lureMove = P.lureMove, modsOf = P.modsOf;
  P.steadfast = function (p) { return !!p.chr.unshaken || steadfast.call(this, p); };
  P.sealable = function (q, now) { if (q.chr.unshaken) { this.unshakenNote(q, now); return []; } return sealable.call(this, q, now); };
  P.covHit = function (p, q, now) { if (q.chr.unshaken) { this.unshakenNote(q, now); this.covMiss(p, q.id, 1, now); return 7; } return covHit.call(this, p, q, now); };
  P.sightOf = function (p) { return p.chr.unshaken ? 0 : sightOf.call(this, p); };
  P.lureMove = function (p) { return p.xh ? 0 : lureMove.call(this, p); };
  // 巫女的結界不擋他（無視所有障礙物）：越過邊界時只記下他現在在哪一邊，不擋回去、不受傷、結界也不會碎
  const crossWard = P.crossWard;
  P.crossWard = function (w, s2, q, now) { if (q.chr.unshaken) { s2.in = !s2.in; s2.x = q.x; s2.y = q.y; return false; } return crossWard.call(this, w, s2, q, now); };
  // 第二階段：處決算一次即死；生命鎖住、不能回復
  const slay = P.slay, heal = P.heal, canHeal = P.canHeal;
  P.slay = function (v, a, o, before) { if (v.chr.diesirae && !v.bo && v.alive && !this.ally(a, v)) return this.wrathSlay(v, a, o, before); return slay.call(this, v, a, o, before); };
  P.heal = function (p, n) { return p.xph ? { hp: 0, ov: 0 } : heal.call(this, p, n); };
  P.canHeal = function (p) { return p.xph ? false : canHeal.call(this, p); };
  P.modsOf = function (p, now) { const m = modsOf.call(this, p, now); if (p.xc && m.canSprint && this.closedOf(p, FN.SPRINT, now)) m.canSprint = false; return m; };
}

module.exports = { install, PRIEST_KINDS, FN };
