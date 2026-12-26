'use strict';
/*
 * PIXEL ARENA V0.33 - 角色「福爾圖娜」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.33」就看得到每一個接點）。
 *
 * ── 線（this.ties）────────────────────────────────────────────
 *   { id, o, osid, q, qsid, line（1 金、2 銀）, until, t0, pact 盟約, self 繞在自己身上, on 這一刻有沒有作用 }
 *   連結：絲線（武器的 thread）碰到隊友 → threadHit()。最多 ties.max 條，多的把最快到期的換掉；超過 ties.reach 就斷
 *   盟約（covenant，右鍵）：碰到敵人 → 兩個人的 p.cov 互相指著對方。離太遠不會斷，但是加護暫停（on = false）
 *   fateTick() 每個 tick 最前面跑一次：到期、斷線、把這一刻的效果記在 q.tied（damage()、移動速度、冷卻都看它），所以同一個 tick 裡大家看到的關係都一樣
 * ── 盟約 = 兩個人互相是隊友 ──────────────────────────────────────
 *   room.js 的 ally() 最前面問 inCov(a, b)：召喚物換成主人之後，兩個人的 p.cov 互相指著才算。眷屬是第三個人，照舊是敵人。
 *   傷害照「打到的那一刻」算：結盟前飛出去的子彈、丟出去的手榴彈，結盟之後才碰到就沒事；盟約裡放出去的，結束之後才碰到就照算。
 *   結盟的那一刻（truce）：兩人之間正在進行的抓取、處決放開，對方加在自己身上的負面狀態清掉。
 * ── 預見（p.fate = { line, boon, seal }）─────────────────────────────
 *   只放進本人的 me.fn。別人的封包、事件裡都沒有（test/v33-fortuna.js 有一項翻每個人的封包）。
 *   line 連上一條線就用掉、重抽；boon 發出獎勵就重抽；seal 道破放出去就重抽
 * ── 其他玩家欄位（任何角色）──────────────────────────────────────
 *   p.tied  { crit, heal, save: 金線那一條, haste, move }   這一刻身上的線給的效果（沒有就是 null；很多條也不會疊加）
 *   p.dst   { by, bysid, until }    命運目標        p.goldAt  金線什麼時候可以再救一次        p.covAt  什麼時候可以再跟人結盟
 *   p.blm / p.bld   獎勵的移速、傷害到什麼時候        p.asn   助攻（整局累積，只有這一類角色會有）
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['tie', 誰連的, 連到誰, 1 金 / 2 銀, 幾秒, 0 新的 / 1 重新計時 / 2 繞在自己身上]
 *   ['tix', 誰連的, 連到誰, 原因 0 時間到、1 離太遠、2 倒下或離開、3 被換掉、4 被淨化]
 *   ['cvn', 她, 對方, 1 金 / 2 銀, 幾秒]                結盟
 *   ['cve', 她, 對方, 原因 0 時間到、1 對方剪斷、2 倒下或離開]      盟約結束
 *   ['cvx', 她, 對方, 原因]                          沒有結成（只送給本人）：0 沒連到人、1 這個人還不能結盟、2 這個模式不能用、3 已經有盟約了
 *   ['fmk', 她, 目標, 幾秒]                          指引
 *   ['fbn', 她, 目標, 第幾種獎勵, x, y, [得到的人…]]        擊殺命運目標
 *   ['utr', 她, 目標, 是不是 Boss]                    道破（附近的人都看得到）
 *   ['utk', 她, 目標, 哪一格（-1 沒有可以封的）, 幾秒]         封住哪一格：只送給被封的人
 *   ['uts', 她, 目標, 哪一格]                        同一件事，只送給她：不含秒數（不然從秒數看得出偽裝中的人其實是哪個角色）
 *   ['amd', 她, x, y]                              修正
 *   ['fsv', 被救的人, 誰連的, x, y]                    金線救了一命
 *   ['ast', 她, 被打倒的人, 打倒的人]                    助攻（只送給本人）
 *   'be' 的結果 5 = 碰到隊友（連結）、6 = 結盟、7 = 盟約彈開
 * 快照：
 *   msg.ft  [[她, 對方, 1 金 / 2 銀, 還剩幾秒, 1 盟約 / 0 連結 / 2 繞在自己身上, 還要幾秒才能剪, 這一刻有沒有作用], …]     大家都看得到
 *   msg.fd  [[命運目標, 她, 還剩幾秒], …]            msg.fb  [[玩家, 1 移速 | 2 傷害], …]
 *   me.fn   [下一條線, 下一個獎勵, 道破封哪一格, 右鍵的冷卻, 右鍵做什麼（0 不能用、1 盟約、2 繞在自己身上）, 助攻]     只有本人
 *   me.fv   [移速還剩幾秒, 傷害還剩幾秒]                me.fg   自己的金線還要幾秒才能再救一次
 *   msg.as  [[玩家, 助攻], …]                      跟著名單一起送
 *
 * 測試指令（PA_TEST_HOOKS）：fate { line, boon, seal, tie: 對象編號（t: 幾秒）, cov: 對象編號, left: 幾秒, dst: 對象編號, give: 第幾種獎勵, cd: 1, gold: 1 金線馬上可以再救, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, SKILLS, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');

const DT = CFG.DT, PR = CFG.PLAYER_R;
const F = CHARS.fate;
const FATE_KINDS = { guide: 1, utter: 1, amend: 1 };
const COV_W = weaponConfig.covenantW;
// 道破封得到的格子：0 ~ 2 = Q / E / C，後面照這個順序找
const SEAL = { ULT: 4, AUX: 3, X: 5, FLY: 7, COV: 6 };

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey } = T;
  const roll = n => 1 + Math.floor(Math.random() * n);

  P.fateInit = function (p) {
    p.fate = null; p.tied = null; p.dst = null; p.cov = null; p.goldAt = 0; p.covAt = 0; p.blm = 0; p.bld = 0; p.asn = 0; p.tieH = 0; p.covShot = 0;
  };
  P.fateSetup = function (p) {
    if (p.chr.ties) { if (!p.fate) p.fate = { line: roll(F.LINES), boon: roll(F.BOONS), seal: roll(3) - 1 }; } else p.fate = null;
  };
  // 右鍵做什麼：1 盟約（沒有隊友的模式）、2 繞在自己身上（合作模式只剩自己一個人）、0 不能用
  P.covMode = function (p) {
    if (!p.chr.covenant || this.story || this.mode.skills === false) return 0;
    if (!this.coop && !this.sides) return 1;
    for (const q of this.players.values()) if (q !== p && !q.zb && !q.gone && this.ally(p, q)) return 0;
    return 2;
  };
  // 兩個人（召喚物換成主人）正在盟約裡
  P.inCov = function (a, b) {
    if (a.zb === 2) { const o = this.byId.get(a.mo); a = o && o.sid === a.mos ? o : a; }
    if (b.zb === 2) { const o = this.byId.get(b.mo); b = o && o.sid === b.mos ? o : b; }
    return !!a.cov && !!b.cov && a.cov.id === b.id && a.cov.sid === b.sid && b.cov.id === a.id;
  };
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid ? q : null; };

  // ------------------------------------------------------------------ 每個 tick 最前面
  P.fateTick = function (now) {
    for (const p of this.players.values()) {
      if (p.tied) p.tied = null;
      if (p.dst && (now >= p.dst.until - EPS || !who(this, p.dst.by, p.dst.bysid))) p.dst = null;
      if (p.covShot && !this.bullets.some(b => b.id === p.covShot)) this.covMiss(p, 0, 0, now);
    }
    if (!this.ties.length) return;
    for (const t of this.ties.slice()) {
      const o = who(this, t.o, t.osid), q = who(this, t.q, t.qsid);
      if (!o || !q || !o.alive || !q.alive || o.gone || q.gone || (!t.self && !this.ally(o, q))) { this.cutTie(t, 2); continue; }
      if (now >= t.until - EPS) { this.cutTie(t, 0); continue; }
      const K = o.chr.ties;
      if (!K) { this.cutTie(t, 2); continue; }
      const far = Math.hypot(q.x - o.x, q.y - o.y) > K.reach;
      if (far && !t.pact) { this.cutTie(t, 1); continue; }
      t.on = !far;
      if (far) continue;
      const e = q.tied || (q.tied = { crit: 0, heal: 0, save: null, haste: 0, move: 0 });
      e.crit = Math.max(e.crit, K.crit); e.heal = Math.max(e.heal, K.heal);
      if (t.line === F.GOLD) { if (!e.save) e.save = t; } else { e.haste = Math.max(e.haste, K.haste); e.move = Math.max(e.move, K.move); }
    }
    for (const p of this.players.values()) {
      const e = p.tied;
      if (!e) { p.tieH = 0; continue; }
      p.tieH += e.heal * DT;
      if (p.tieH >= 1 - EPS) { p.tieH -= 1; if (this.canHeal(p)) this.heal(p, 1); }
      if (e.haste > 0) this.hurry(p, e.haste * DT, now);
    }
  };
  // 冷卻一律存「什麼時候好」：還沒好的往前推 dt 秒
  P.hurry = function (p, dt, now) {
    for (let i = 0; i < p.ccd.length; i++) if (p.ccd[i] > now) p.ccd[i] -= dt;
    for (const id in p.cd) if (p.cd[id] > now) p.cd[id] -= dt;
    if (p.fcd > now) p.fcd -= dt;
  };

  // ------------------------------------------------------------------ 連結、斷線
  // 用掉預見的線，換下一條
  function takeLine(p) { const l = p.fate ? p.fate.line : roll(F.LINES); if (p.fate) p.fate.line = roll(F.LINES); return l; }
  P.addTie = function (o, q, line, secs, now, more) {
    const t = { id: this.tieN = (this.tieN || 0) + 1, o: o.id, osid: o.sid, q: q.id, qsid: q.sid, line, until: now + secs, t0: now, pact: false, self: false, on: true, ...more };
    this.ties.push(t);
    return t;
  };
  // 絲線碰到的人是隊友：連結（已經連著就重新計時，線換成這一次預見的那一種）
  P.threadLink = function (p, q, now) {
    const K = p.chr.ties;
    if (!K || !p.alive || !q.alive || q.zb) return false;
    const line = takeLine(p), mine = this.ties.filter(t => t.o === p.id && t.osid === p.sid);
    const old = mine.find(t => t.q === q.id);
    if (old) { old.line = line; old.until = now + K.duration; old.t0 = now; } else {
      if (mine.length >= K.max) this.cutTie(mine.reduce((a, b) => (b.until < a.until ? b : a)), 3);
      this.addTie(p, q, line, K.duration, now);
    }
    this.events.push(['tie', p.id, q.id, line, r2(K.duration), old ? 1 : 0]);
    return true;
  };
  P.cutTie = function (t, why) {
    const i = this.ties.indexOf(t);
    if (i < 0) return;
    this.ties.splice(i, 1);
    if (!t.pact) { this.events.push(['tix', t.o, t.q, why]); return; }
    const o = who(this, t.o, t.osid), q = who(this, t.q, t.qsid), K = o && o.chr.covenant;
    if (o) o.cov = null;
    if (q) { q.cov = null; q.covAt = this.time + (K ? K.lock : 40); q.tied = null; }
    this.events.push(['cve', t.o, t.q, why === 4 || why === 5 ? 1 : why === 0 ? 0 : 2]);
  };
  // 清淨事祓打到被連結的敵人（shared/status.js 的 BUFF）：線斷掉。盟約是兩個人的約定，不算增益
  P.purgeTies = function (q) {
    let n = 0;
    for (const t of this.ties.slice()) if (t.q === q.id && !t.pact) { this.cutTie(t, 4); n = 1; }
    return n;
  };

  // ------------------------------------------------------------------ 盟約（右鍵）
  P.tryCovenant = function (p, now) {
    const k = p.chr.covenant;
    if (now - p.altPressT > CFG.SKILL_BUFFER) { p.altPressT = -1; return; }
    if (now < p.ccd[k.cdUid]) { p.altPressT = -1; return; }
    if ((p.fear || p.mute || p.nl) && !p.vow) return;
    const m = this.covMode(p);
    p.altPressT = -1;
    if (!m) { this.events.push(['cvx', p.id, 0, 2]); return; }
    if (m === 1 && p.cov) { this.events.push(['cvx', p.id, 0, 3]); return; }
    p.ccd[k.cdUid] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.covenant = (p.acc.wu.covenant || 0) + 1;
    if (m === 2) {
      const line = takeLine(p);
      for (const t of this.ties.slice()) if (t.self && t.o === p.id) this.cutTie(t, 3);
      this.addTie(p, p, line, k.duration, now, { self: true });
      this.events.push(['tie', p.id, p.id, line, r2(k.duration), 2]);
      return;
    }
    const id = this.nextBulletId++;
    if (this.nextBulletId > 60000) this.nextBulletId = 1;
    this.bullets.push({ id, o: p.id, osid: p.sid, w: COV_W, x: p.x, y: p.y, vx: Math.cos(p.aim) * k.speed, vy: Math.sin(p.aim) * k.speed, sp: k.speed, dmg: 0, ang: p.aim, dist: 0, max: k.range, shot: ++p.shotSeq, rw: this.rewindTicks(p) });
    p.covShot = id;
    this.events.push(['shot', p.id, COV_W, r1(p.x), r1(p.y), [id, Math.round(p.aim * 1000) / 1000], 0]);
  };
  // 線飛完了沒有結成：冷卻縮短
  P.covMiss = function (p, qid, why, now) {
    const k = p.chr.covenant;
    p.covShot = 0;
    if (k) p.ccd[k.cdUid] = Math.min(p.ccd[k.cdUid], now + k.miss);
    this.events.push(['cvx', p.id, qid, why]);
  };
  P.covHit = function (p, q, now) {
    const k = p.chr.covenant;
    p.covShot = 0;
    if (!k || !p.alive || p.cov) return 7;
    if (q.zb || q.bo || q.cov || now < q.covAt) { this.covMiss(p, q.id, 1, now); return 7; }
    this.truce(p, q, now);
    const line = takeLine(p);
    this.addTie(p, q, line, k.duration, now, { pact: true, cut: now + k.cutAfter });
    p.cov = { id: q.id, sid: q.sid, side: 0 }; q.cov = { id: p.id, sid: p.sid, side: 1 };
    this.events.push(['cvn', p.id, q.id, line, r2(k.duration)]);
    return 6;
  };
  // 結盟的那一刻：兩人之間正在進行的控制放開，對方加在自己身上的負面狀態清掉
  P.truce = function (a, b, now) {
    for (const [x, y] of [[a, b], [b, a]]) {
      if (x.fs && x.fs.target === y.id) this.endGrab(x, 2);
      if (x.pin && x.pin.o === y.id) x.pin = null;
      if (x.dst && x.dst.by === y.id) x.dst = null;
      if (x.bleeds) { x.bleeds = x.bleeds.filter(e => e.a !== y.id); if (!x.bleeds.length) x.bleeds = null; }
      for (const d of STATUS.BAD) { const v = x[d.key]; if (v && typeof v === 'object' && !Array.isArray(v) && (v.by === y.id || v.o === y.id)) this.wipeBad(x, d, now); }
    }
  };
  // 對方按 F：剪斷。回傳 true = 這一下用在這裡
  P.cutCovenant = function (q, now) {
    if (!q.cov || q.cov.side !== 1) return false;
    const t = this.ties.find(e => e.pact && e.q === q.id);
    if (!t || now < t.cut - EPS) return false;
    this.cutTie(t, 5);
    return true;
  };

  // ------------------------------------------------------------------ 傷害、金線、移動速度
  P.fateDealt = function (a, v, now) {
    let m = 1;
    if (a.zb === 2) { const o = this.byId.get(a.mo); if (o && o.sid === a.mos) a = o; }
    const d = v.dst;
    if (d && now < d.until && this.bound(d.by, d.bysid, a)) { const o = this.byId.get(d.by), k = o && CHARS.skillOfKind(o.chr, 'guide'); if (k) m *= 1 + k.bonus; }
    if (now < a.bld) m *= 1 + (a.blk ? a.blk.dealt : 0);
    return m;
  };
  // a 是那位福爾圖娜本人，或正被她連結著
  P.bound = function (oid, osid, a) { return (a.id === oid && a.sid === osid) || this.ties.some(t => t.on && t.o === oid && t.osid === osid && t.q === a.id && t.qsid === a.sid); };
  P.fateMove = function (p) { return (p.tied ? 1 + p.tied.move : 1) * (this.time < p.blm && p.blk ? 1 + p.blk.move : 1); };
  // 致命傷害：身上有金線、還沒用掉就留下 1 生命。回傳 true = 救下來了
  P.fateSave = function (v, now) {
    const t = v.tied && v.tied.save;
    if (!t || now < v.goldAt) return false;
    const o = this.byId.get(t.o), K = o && o.chr.ties;
    if (!K) return false;
    v.hp = Math.min(v.maxHp, K.saveHp);
    v.goldAt = now + K.saveLock;
    v.wuUntil = Math.max(v.wuUntil, now + K.saveInvuln);
    this.events.push(['fsv', v.id, t.o, r1(v.x), r1(v.y)]);
    return true;
  };

  // ------------------------------------------------------------------ 擊殺：助攻、命運目標的獎勵
  P.fateKill = function (a, v, now) {
    for (const t of this.ties) {
      if (!t.on || t.self || t.q !== a.id || t.qsid !== a.sid) continue;
      const o = who(this, t.o, t.osid);
      if (o && o !== a && o !== v) { o.asn++; this.rosterDirty = true; this.events.push(['ast', o.id, v.id, a.id]); }
    }
    const d = v.dst;
    if (!d || now >= d.until || !this.bound(d.by, d.bysid, a)) return;
    const o = who(this, d.by, d.bysid);
    if (!o || !o.fate) return;
    const n = o.fate.boon, got = [];
    o.fate.boon = roll(F.BOONS);
    for (const q of this.players.values()) if (q.alive && this.bound(o.id, o.sid, q)) { this.fateBoon(q, n, o.chr.foresee, now); got.push(q.id); }
    this.events.push(['fbn', o.id, v.id, n, r1(v.x), r1(v.y), got]);
  };
  P.fateBoon = function (q, n, K, now) {
    if (n === F.HEAL) this.heal(q, K.heal);
    else if (n === F.ARMOR) { if (!(q.pm && q.pm.noArmor)) q.armor = Math.max(q.armor, Math.min(this.scaleCap(q) + K.armor, q.armor + K.armor)); }      // 和聖誕魔人的毛衣一樣，可以超過平常撿護甲的上限
    else { q.blk = K; if (n === F.MOVE) q.blm = now + K.time; else q.bld = now + K.time; }
  };
  // 倒下、重生、離開：身上的線、標記、獎勵清掉（金線的 60 秒、結盟的 40 秒留著）
  P.fateClear = function (p) {
    p.dst = null; p.blm = 0; p.bld = 0; p.tied = null; p.tieH = 0; p.covShot = 0;
    for (const t of this.ties.slice()) if ((t.o === p.id && t.osid === p.sid) || (t.q === p.id && t.qsid === p.sid)) this.cutTie(t, 2);
    p.cov = null;
  };
  // 換地圖、一局結束：全部收掉
  P.fateSweep = function (fresh) {
    this.ties.length = 0;
    for (const p of this.players.values()) { p.cov = null; p.tied = null; p.dst = null; p.blm = 0; p.bld = 0; p.covShot = 0; if (fresh) { p.goldAt = 0; p.covAt = 0; p.asn = 0; p.fate = null; this.fateSetup(p); } }
  };

  // ------------------------------------------------------------------ 主動技能
  /*
   * 指引、道破的目標：離準心最近的一名敵人（pick 以內），要在 range 內、中間沒有牆。召喚物不算、重生無敵的人不算。
   * 對方偽裝中也指得到（畫面上看得到的人就指得到），事件裡的編號由 skinwalker.js 換成化名。
   */
  P.fateTarget = function (p, k, now) {
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range * 0.6, ax = p.x + Math.cos(p.aim) * ad, ay = p.y + Math.sin(p.aim) * ad;
    let best = null, bs = k.pick + PR;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || !q.alive || q.gone || q.zb === 2 || (q.air && !q.bo) || now < q.invulnUntil) continue;
      if (this.distTo(q, p.x, p.y) > k.range + PR) continue;
      { const sg = this.sightOf(p); if (sg && Math.hypot(q.x - p.x, q.y - p.y) > sg) continue; }
      const d = this.distTo(q, ax, ay);
      if (d < bs && this.losTo(p.x, p.y, q)) { bs = d; best = q; }
    }
    return best;
  };
  P.startFate = function (p, slot, k, now, ev) {
    const go = () => {
      p.ccd[cdKey(k, slot)] = now + k.cooldown;
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    };
    if (k.kind === 'amend') {
      const list = this.ties.filter(t => t.o === p.id && t.osid === p.sid).map(t => who(this, t.q, t.qsid)).filter(Boolean);
      if (!list.length) { ev(0, 0); return true; }
      go();
      for (const q of list) this.amend(q, now);
      ev(1, list.length);
      this.events.push(['amd', p.id, r1(p.x), r1(p.y)]);
      return true;
    }
    const q = this.fateTarget(p, k, now);
    if (!q) { ev(6, 0); return true; }                   // 沒指到人：不發動、不進冷卻
    go();
    ev(1, 0);
    if (k.kind === 'guide') {
      q.dst = { by: p.id, bysid: p.sid, until: now + k.duration };
      this.events.push(['fmk', p.id, q.id, r2(k.duration)]);
      return true;
    }
    const s = this.seal(q, p.fate ? p.fate.seal : 0, k.sealMax, now);
    if (p.fate) p.fate.seal = roll(3) - 1;
    this.events.push(['utr', p.id, q.id, q.bo ? 1 : 0]);
    this.events.push(['utk', p.id, q.id, s.slot, r1(s.t)], ['uts', p.id, q.id, s.slot]);
    if (q.bo) { const b = this.boss && this.boss.brain; if (b) { b.nextSkill = Math.max(b.nextSkill, now) + k.bossDelay; b.plan = null; } }
    else if (!this.steadfast(q) && !q.vow) this.applyFear(q, p, { duration: k.duration * (q.chr.resist ? q.chr.resist.stun : 1), taken: k.taken }, 1, now);
    return true;
  };
  // 修正：這個人的技能冷卻全部歸零，「修正」除外（不管是誰的）。被動的冷卻（不墜王座、金線）、投擲物、普攻不算
  P.amend = function (q, now) {
    q.chr.allSkills.forEach((k, i) => { if (!(k && k.kind === 'amend')) q.ccd[i] = Math.min(q.ccd[i] || 0, now); });
    for (const id in q.cd) q.cd[id] = Math.min(q.cd[id], now);
    q.fcd = Math.min(q.fcd, now);
  };
  // 這個人現在有哪些可以封的格子：[格子, 還要幾秒才好, 冷卻幾秒, 封住的函式]
  P.sealable = function (q, now) {
    const out = [];
    if (this.mode.skills === false) return out;
    const add = (slot, at, cd, set) => out.push({ slot, left: Math.max(0, at - now), cd, set });
    const own = (k, slot) => { if (!(k.cooldown > 0)) return; const c = cdKey(k, k.slot); add(slot, q.ccd[c] || 0, k.cooldown, t => { q.ccd[c] = Math.max(q.ccd[c] || 0, t); }); };
    if (!q.chr.pact || this.pactOpen(q)) {
      const ks = this.kOf(q), cs = this.cOf(q);
      for (let i = 0; i < 3; i++) {
        if (ks[i]) { const id = ks[i]; add(i, q.cd[id] || 0, SKILLS[id].cooldown, t => { q.cd[id] = Math.max(q.cd[id] || 0, t); }); }
        else if (cs[i] && !(cs[i].kind === 'gnaw' && q.hl < cs[i].level)) own(cs[i], i);
      }
    }
    const c = q.chr;
    if (c.ult && CHARS.ultUnlocked(c, q.bf ? q.bf.mask : 0)) own(c.ult, SEAL.ULT);
    if (c.aux) own(c.aux, SEAL.AUX);
    if (c.mount) own(c.mount, SEAL.X);
    if (c.guise && q.skin) own(c.guise, SEAL.X);
    if (c.flight) add(SEAL.FLY, q.fcd, c.flight.cooldown, t => { q.fcd = Math.max(q.fcd, t); });
    if (c.covenant) own(c.covenant, SEAL.COV);
    return out;
  };
  // 封住一格：預見的那一格準備好了就是它，不然照順序找第一個準備好的；都在冷卻就延長最快好的那一個
  P.seal = function (q, want, max, now) {
    const list = this.sealable(q, now);
    if (!list.length) return { slot: -1, t: 0 };
    const ready = list.filter(e => e.left <= EPS);
    const e = ready.find(x => x.slot === want) || ready[0] || list.reduce((a, b) => (b.left < a.left ? b : a));
    const t = Math.min(max, e.cd);
    e.set(now + t);
    if (e.slot < 3) q.rd = null;                         // 衝刺後還可以再衝的那一次也沒了
    return { slot: e.slot, t };
  };

  // ------------------------------------------------------------------ 快照、事件
  P.fateSnap = function (now) {
    const out = {};
    if (this.ties.length) out.ft = this.ties.map(t => [t.o, t.q, t.line, r1(Math.max(0, t.until - now)), t.pact ? 1 : t.self ? 2 : 0, t.pact ? r1(Math.max(0, t.cut - now)) : 0, t.on ? 1 : 0]);
    for (const p of this.players.values()) {
      if (p.gone || !p.alive) continue;
      if (p.dst) (out.fd || (out.fd = [])).push([p.id, p.dst.by, r1(Math.max(0, p.dst.until - now))]);
      const b = (now < p.blm ? 1 : 0) | (now < p.bld ? 2 : 0);
      if (b) (out.fb || (out.fb = [])).push([p.id, b]);
    }
    return out;
  };
  P.fateMe = function (p, me, now) {
    if (p.fate && this.mode.skills !== false) me.fn = [p.fate.line, p.fate.boon, p.fate.seal, p.chr.covenant ? Math.max(0, r1(p.ccd[p.chr.covenant.cdUid] - now)) : 0, this.covMode(p), p.asn];
    if (now < p.blm || now < p.bld) me.fv = [Math.max(0, r1(p.blm - now)), Math.max(0, r1(p.bld - now))];
    if (p.goldAt > now) me.fg = Math.ceil(p.goldAt - now);
  };
  // 助攻：有人有才送（跟著名單）
  P.assists = function () { const r = []; for (const p of this.players.values()) if (p.asn > 0) r.push([p.id, p.asn]); return r.length ? r : undefined; };
  // 這個事件要不要送給 p（undefined = 照原本的規則：以第 1 格的玩家為中心）
  P.fateSees = function (p, e) {
    switch (e[0]) {
      case 'cvx': case 'ast': case 'uts': return e[1] === p.id;
      case 'utk': return e[2] === p.id;
      case 'tie': case 'tix': case 'cvn': case 'cve': case 'fmk': case 'utr': {
        if (e[1] === p.id || e[2] === p.id) return true;
        const a = this.byId.get(e[1]), b = this.byId.get(e[2]), R = CFG.EVENT_RANGE;
        return !a || !b || this.near(p, a.x, a.y, R) || this.near(p, b.x, b.y, R);
      }
      case 'fbn': return e[1] === p.id || e[6].includes(p.id) || this.near(p, e[4], e[5], CFG.EVENT_RANGE);
      default: return undefined;
    }
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugFate = function (p, d) {
    const now = this.time, q = this.byId.get(d.tie || d.cov || d.dst);
    if (d.clear) { this.fateSweep(true); }
    if (p.fate) { if (d.line) p.fate.line = d.line; if (d.boon) p.fate.boon = d.boon; if (Number.isInteger(d.seal)) p.fate.seal = d.seal; }
    if (d.tie && q) { this.threadLink(p, q, now); if (d.t) this.ties[this.ties.length - 1].until = now + d.t; }
    if (d.cov && q) { p.covShot = 0; this.covHit(p, q, now); }
    if (Number.isFinite(d.left)) for (const t of this.ties) if (t.o === p.id) { t.until = now + d.left; t.cut = Math.min(t.cut || 0, now); }
    if (d.dst && q) q.dst = { by: p.id, bysid: p.sid, until: now + (d.t || 8) };
    if (d.give) this.fateBoon(p, d.give, CHARS.get('fortuna').foresee, now);
    if (d.gold) p.goldAt = 0;
    if (d.lock === 0) p.covAt = 0;
    if (d.cd) p.ccd = this.zeroCcd(p);
  };
  P.debugFateState = function (p) {
    const now = this.time;
    return {
      fate: p.fate ? { ...p.fate } : null, tied: p.tied ? { crit: p.tied.crit, heal: p.tied.heal, save: !!p.tied.save, haste: p.tied.haste, move: p.tied.move } : null,
      dst: p.dst ? { by: p.dst.by, left: p.dst.until - now } : null, cov: p.cov ? { id: p.cov.id, side: p.cov.side } : null, goldAt: Math.max(0, p.goldAt - now), covAt: Math.max(0, p.covAt - now),
      blm: Math.max(0, p.blm - now), bld: Math.max(0, p.bld - now), asn: p.asn, ties: this.ties.map(t => ({ o: t.o, q: t.q, line: t.line, left: t.until - now, pact: t.pact, self: t.self, on: t.on }))
    };
  };
}

module.exports = { install, FATE_KINDS, COV_W, SEAL };
