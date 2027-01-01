'use strict';
/*
 * PIXEL ARENA V0.66 - 夢魘的大腦：月面騎士（方法裝到 Mind.prototype 上，總說明在 server/mind.js；怎麼站、每個角色怎麼打在 server/playbook-lunar.js 的 BOOK.lunarknight）
 *
 * 只看角色資料的 luster、moonstone 和技能的 kind，不看角色 id。畫面上看得到的：胸口月長石的亮度和地上的月光（senses.js 放在 t.lu 光澤、t.murk 混濁到什麼時候；
 * 自己的在 me.lu、me.murk）、舉槍的姿勢（ACT.LANCE）、被強光照到的那一下（t.dzTo）。瞄準線看不到——只知道他面對哪裡；被掃到的那一聲低鳴只有自己聽得到（look.own 的 Khm）。
 *
 *   自己是月面騎士（使用者指定的四條）
 *     lunarFlash   Q 留給正在放法術的人：扇形裡有人在蓄力、吟唱、引導、持續施放才放（是法術的分數最高）。對面沒有這種角色，才拿來當 E 的起手
 *     lunarLeap    E：剛被我的強光照到的人優先（Q 命中後接 E）；落點旁邊還有別人就少跳；要退的時候往反方向跳（落點沒有人，冷卻只有一半）
 *     lunarHold    C：找排成一線、被控制住、站著不動的人（lunarLine 算每一條線串得到誰）；身邊沒有人貼得上來（離得遠、或隊友擋在中間）才舉槍。
 *                  舉槍之後一直按著，準心跟著那條線，對準了才放開；等太久、有人貼上來就按右鍵收起來（冷卻 1 秒）。連擊、騰空的時候什麼都不按
 *     lunarGuard   平常不舉盾（舉著不回光澤、走得慢）：子彈快打到、近戰已經揮出來、看到法術蓄力或持續施放而且光澤吸收得了，才舉
 *     lunarPlan    光澤低於 30（或混濁）：退開，等回到 40 再上；舉槍的時候站遠一點
 *   對手是月面騎士
 *     lunarBeams   他舉槍了：他面對的那條線當成馬上會射出來的光束（穿牆），走位自己會離開那條線；正被瞄著就不時變方向。躲到牆後沒有用，不這樣做
 *     lunarEdge    他舉著槍：會暈、會抓、會震懾的招加分（打斷他）；他舉著盾：抓取擋不住，加分
 *     lunarRate    月長石亮著：魅惑、恐懼、混亂的部分沒有用，純控制的招不丟在他身上；他舉著盾的時候法術照放（逼他耗光澤）
 *     lunarFoe     他混濁了：全力進攻；近戰的人在他盾的正面：繞到背後
 *     lunarPick    挑對手：混濁的先打
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const STATUS = require('../shared/status.js');
const { ACT } = require('../shared/weapons.js');
const Book = require('./playbook.js');
const { Mind, hyp, clamp, adiff, SLOT } = require('./mind.js');

const IN = CFG.IN, FL = CFG.FL, HR = CFG.HIT_R, D2R = Math.PI / 180, P = Mind.prototype;
const MAGIC = STATUS.MAGIC.skill, about = Book.about;
const LOW = 30, BACK = 40;                                   // 光澤低於多少就退、回到多少再上
const START = 0.45, FLASH_KEEP = 30;                          // 一條線至少值多少才舉槍（打掉一個人整條命 = 1，打得死再 +0.35）；把 Q 當起手的時候光澤至少要剩多少
const A = { x: 0, y: 0 }, B = { x: 0, y: 0 };
// 持續施放中的法術：動作 → 是哪一種技能（強光會把它中斷）
const CAST = { [ACT.CHAR_CAST]: 'bloodnight', [ACT.SPRAY]: 'torrent', [ACT.ALOFT]: 'lash', [ACT.WAIL]: 'keening', [ACT.KEEN]: 'keening', [ACT.SWELL]: 'pop', [ACT.MUGA]: 'muga', [ACT.CHAR_HOLD]: 'collapse', [ACT.HEXCAST]: 'seeker', [ACT.HEXSKILL]: 'seeker' };
// 蓄力、瞄準中（不一定是法術；被震懾一樣會中斷）
const WIND = new Set([ACT.CHARGE_EXECUTE, ACT.CHARGE_DRAGON, ACT.CHARGE_FLAY, ACT.CHAR_WIND, ACT.HARAE, ACT.LANCE, ACT.HEXAIM]);
const HELD = { bloodnight: 1, muga: 1, seeker: 1, seventh: 1, downpour: 1, collapse: 1 };      // 不是蓄力、但是要站著放一陣子的法術
// 月長石擋掉的部分（魅惑、恐懼、混亂、驚惶）在每一招裡占幾成：1 = 整招沒用（快樂玫瑰的 C 選不到他）
const MINDCC = { pop: 1, shed: 0.9, haze: 0.8, kiss: 0.6, abyss: 0.5, dread: 0.5, resound: 0.5, utter: 0.5, climax: 0.4 };
const spellers = new WeakMap();

P.lunarStart = function () { this.ln = { t0: -1e9, quit: -1e9, low: false, dz: {}, hum: -1e9, humBy: 0, shot: null, lineAt: 0, duckAt: 0, list: [] }; };
// 這個角色有沒有「看得到他在放」的法術（蓄力、吟唱、引導、持續施放）：有的話 Q 要留給他
P.lunarSpeller = function (c) {
  let v = spellers.get(c); if (v !== undefined) return v; v = false;
  for (const k of c.allSkills || []) if (k && MAGIC[k.kind] === 1 && (about(k).wind || HELD[k.kind])) v = true;
  spellers.set(c, v); return v;
};
// 他現在是不是正在放：2 = 法術、1 = 不是法術的蓄力或瞄準、0 = 沒有
P.lunarCasting = function (f) {
  const t = f.t, a = t.act; if (!a) return 0;
  if (f.wind) return MAGIC[f.wind.k.kind] === 1 ? 2 : 1;
  if (CAST[a]) return 2;
  if (!WIND.has(a)) return 0;
  if (a === ACT.CHAR_WIND || a === ACT.HARAE) { for (const k of t.c.allSkills || []) if (k && MAGIC[k.kind] === 1 && about(k).wind) return 2; }      // 沒看到他什麼時候開始的：這個角色有要蓄力的法術就當作是
  return 1;
};

// ---------------------------------------------------------------- 自己的事件、自己的狀態（mind.js 的 ownNews、self 叫）
P.lunarCs = function (k, e, now) {
  const N = this.ln;
  if (k.kind === 'decon') {
    if (e[2] !== 1) return true;                            // 光澤不夠：沒有放出來
    this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.lockTo = Math.max(this.lockTo, now + k.recover); this.stats.casts++;
    if (e[3] > 0) this.link(k, now); else this.combo = null;      // 照到人了才接下一招
    return true;
  }
  if (k.kind === 'escalate') {
    if (e[2] === 30) { this.castAt[k.uid] = now; this.tm.offerAt = 0; this.myCd[k.cdUid] = now + k.cooldown; this.link(k, now); this.lockTo = Math.max(this.lockTo, now + k.leapTime + 0.03); this.stats.casts++; }
    else if (e[2] === 1) this.lockTo = Math.max(this.lockTo, now + k.total + k.recover);
    else if (e[2] === 6) { this.myCd[k.cdUid] = now - k.leapTime + k.emptyCooldown; this.lockTo = now + k.recover; this.memo['end' + k.uid] = now; }
    else if (e[2] === 2) { this.lockTo = now + k.recover; this.memo['end' + k.uid] = now; }
    return true;
  }
  if (k.kind === 'transfix') {
    if (e[2] === 3) N.t0 = now;
    else if (e[2] === 1) { this.castAt[k.uid] = now; this.myCd[k.cdUid] = now + k.cooldown; this.lockTo = Math.max(this.lockTo, now + k.recover); this.stats.casts++; this.stats.lnThrown = (this.stats.lnThrown || 0) + 1; N.t0 = -1e9; }
    else if (e[2] === 4) { this.myCd[k.cdUid] = now + (e[3] ? k.cancelCooldown : k.breakCooldown); N.t0 = -1e9; N.quit = now; }
    return true;
  }
  return false;
};
P.lunarSelf = function () {
  const m = this.look.me, a = m.act;
  if (a === ACT.LANCE) { const k = CH.skillOfKind(m.c, 'transfix'); this.slowT = 0.8; this.slowK = k ? k.holdMoveMult : 0.4; this.canRun = false; this.busy = true; }
  else if (a === ACT.MLEAP || a === ACT.ESCALATE) { this.rooted = true; this.busy = true; }
};
// 看到有人被強光照到：是我照的就記下來（接 E）；被瞄準線掃到的那一聲
P.lunarSaw = function (e, now) { if (e[2] === this.look.me.id) { this.ln.dz[e[1]] = now; this.dazeAt = now; } };
P.lunarHum = function (e, now) { this.ln.hum = now; this.ln.humBy = e[2]; };

// ---------------------------------------------------------------- Q：有害物清除程序
// 照得到他嗎（不是 Boss、不是完全免疫的、還沒被照瞎也還沒被震懾）
P.lunarFlashable = function (g, now) {
  const t = g.t, c = t.c; return this.hittable(g) && !c.boss && !c.dragonkin && !c.unshaken && !(t.dzTo > now + 0.6) && !(t.fl & FL.MUTE);
};
// 照到他值多少：正在放法術 > 正在蓄力、瞄準 > 其他（對面有會放法術的人就留著）
P.lunarFlashWorth = function (g, k, now, keep) {
  const c = this.lunarCasting(g), m = this.look.me;
  if (c === 2) return 0.72 + Math.min(0.28, (g.wind ? g.wind.s.dmg : 50) / Math.max(40, m.hp) * 0.4);
  if (c === 1) return 0.42;
  if (keep || m.lu - k.cost < FLASH_KEEP || g.d > (this.lunarRival(g) ? 140 : 112) || g.hpe < 40 || (!this.lunarRival(g) && this.mineCd('escalate') > 0.5)) return 0;
  if (this.lunarRival(g)) return 0.6;                       // 對手也有強光：誰先照到誰贏，搆得到就照
  return 0.26;                                              // 沒有人需要留：照瞎、震懾三秒，接著跳進去打一套
};
// 對手也有強光，而且隨時放得出來
P.lunarRival = function (g) { const t = g.t, k = t.c && CH.skillOfKind(t.c, 'decon'); return !!k && t.lu >= k.cost && !(t.murk > this.look.now); };
P.lunarFlash = function (k, f, now) {
  const m = this.look.me; if (m.lu < k.cost || m.murk > now) return null;
  const half = k.arc * D2R / 2; let keep = false, best = null, bv = 0;
  for (const g of this.foes.values()) if (g.t.alive && g.t.c && this.lunarSpeller(g.t.c)) keep = true;
  for (const g of this.near) {
    if (!g.seen || !g.los || g.d > k.range - 6 || !this.lunarFlashable(g, now)) continue;
    let v = this.lunarFlashWorth(g, k, now, keep); if (!v) continue;
    for (const h of this.near) if (h !== g && h.seen && h.los && h.d < k.range - 6 && Math.abs(adiff(h.ang, g.ang)) < half - 0.12 && this.lunarFlashable(h, now)) v += Math.max(0.1, this.lunarFlashWorth(h, k, now, keep) * 0.6);
    if (v > bv) { bv = v; best = g; }
  }
  return best ? { v: bv, a: best.ang, d: best.d, tol: Math.max(0.2, half - 0.3) } : null;
};

// ---------------------------------------------------------------- E：武力升級程序
P.lunarLeap = function (k, f, s, now) {
  const m = this.look.me, pl = this.plan, N = this.ln;
  if ((pl.id === 'retreat' || N.low) && !this.ch.kill) {      // 要退：他貼在身邊就往反方向跳（落點沒有人，冷卻只有一半）
    if (!f.los || f.d > 100 || f.still > 0.3 || (this.hpf > 0.5 && !N.low)) return null;
    const a = f.ang + Math.PI, w = this.look.map.raycast(m.x, m.y, m.x + Math.cos(a) * k.range, m.y + Math.sin(a) * k.range);
    if (w && hyp(w.x - m.x, w.y - m.y) < 110) return null;
    return { v: 0.3, a, d: k.range, tol: 0.5 };
  }
  const u = this.rateShape(k, s, f, now); if (!u) return null;
  let n = 0; for (const g of this.near) if (g !== f && g.seen && g.still < 0.5 && hyp(g.x - f.x, g.y - f.y) < 90) n++;      // 連擊的 1.1 秒自己不能動：旁邊還有別人就會被打
  u.v += (f.t.dzTo > now + 0.4 ? 0.3 : 0) + (this.lunarCasting(f) ? 0.08 : 0) - n * 0.18;
  return u.v > 0 ? u : null;
};

// ---------------------------------------------------------------- C：貫穿
// 這一槍射中他的機會：動不了的幾乎一定中；站著不動、正在放招的很高；在走的照直線的算法估；牆後剛看丟的只能照最後的位置猜
P.lunarHitP = function (g, k, fly) {
  if (g.still > fly + 0.05) return 0.96;
  if (!g.seen) return (g.t.fl & (FL.STUN | FL.DOWN)) ? 0.7 : 0.3;
  const p = this.pLine(g, k.speed, k.width + HR, 0.08);
  return g.v < 6 && !g.wake ? Math.max(p, this.lunarCasting(g) ? 0.9 : 0.8) : p;
};
// 射中他值多少：真實傷害，不看護甲（打掉整條命 = 1，打得死再加）
P.lunarWorth = function (g, k) { const hp = Math.max(1, g.hp); return Math.min(1, k.damage / hp) + (k.damage >= hp ? 0.35 : 0); };
// 長槍現在往哪裡擲最划算：每個知道在哪裡的敵人輪流當主目標，沿著那條線看還串得到誰（穿牆，所以不看中間有沒有牆；分層的地圖只算同一層）
P.lunarLine = function (k, now) {
  const L = this.look, m = L.me, K = L.map.tokyo, fl = K ? K.floorAt(m.x, m.y) : 0, W = k.width + HR, list = this.ln.list; let best = null; list.length = 0;
  for (const g of this.foes.values()) {
    if (!g.on || !g.t.alive || now - g.t.t > 1.2 || g.d > k.range - 30 || g.d < 16 || !this.hittable(g) || (K && K.floorAt(g.x, g.y) !== fl)) continue;
    list.push(g);
  }
  for (const g of list) {
    const fly = g.d / k.speed + 0.08, o = this.where(g, fly, A), a = Math.atan2(o.y - m.y, o.x - m.x), d = hyp(o.x - m.x, o.y - m.y), ux = Math.cos(a), uy = Math.sin(a);
    let v = this.lunarHitP(g, k, fly) * this.lunarWorth(g, k), n = 1;
    for (const h of list) {
      if (h === g) continue; const t2 = h.d / k.speed + 0.08, q = this.where(h, t2, B), dx = q.x - m.x, dy = q.y - m.y, al = dx * ux + dy * uy, off = Math.abs(dx * uy - dy * ux);
      if (al < 0 || al > k.range || off > W + 3) continue;
      v += this.lunarHitP(h, k, t2) * this.lunarWorth(h, k) * clamp(1.3 - off / (W + 3), 0.3, 1); n++;
    }
    if (!best || v > best.v) best = { v, a, d, n, f: g, tol: Math.max(0.012, Math.atan2(W * 0.55, d)) };
  }
  return best;
};
// 這個人貼不貼得上來：有隊友擋在我和他中間就算擋住了
P.lunarScreened = function (g, now) {
  if (!this.tm.on) return false; const m = this.look.me;
  for (const o of this.knownMates(now)) if (o.seen && hyp(o.x - g.x, o.y - g.y) < g.d * 0.7 && hyp(o.x - m.x, o.y - m.y) < g.d) return true;
  return false;
};
/*
 * 每一刻最先問（mind-act.js 的 act）：回傳 true = 這一刻要按什麼已經決定了。
 *   騰空、連擊中：什麼都不按，準心看著對手
 *   舉著槍：C 一直按著（放開就擲出去），準心跟著最划算的那條線；對準了、值得就放開。等得越久越不挑；有人貼上來、沒有線可以射就按右鍵收起來
 *   還沒舉槍：C 好了、身邊沒有人貼得上來、有一條夠好的線——按住
 */
P.lunarHold = function (now, f) {
  const L = this.look, m = L.me, h = L.hud, N = this.ln, a = m.act;
  if (a === ACT.MLEAP || a === ACT.ESCALATE) { this.intent = null; if (f && f.on) this.look2(f.ang, f.d, 2); return true; }
  const k = CH.skillOfKind(m.c, 'transfix'); if (!k) return false; const bit = SLOT[k.slot];
  if (h.lnc) {
    this.intent = null; const t = h.lnc[0], shot = N.shot = this.lunarLine(k, now); let near = null;
    for (const g of this.near) if (g.seen && g.los && g.still < 0.2 && g.d < (g.arm.gun ? 50 : g.arm.R + 40) && (!near || g.d < near.d)) near = g;
    if (shot) this.look2(shot.a, Math.min(420, shot.d), 9);
    if (h.lnc[2]) return true;                              // 已經放開了：等槍展開完自己會擲出去
    const need = near ? 0.25 : t < 1.6 ? 0.62 : t < 3.2 ? 0.45 : 0.3;
    if (shot && t >= k.draw - 0.04 && shot.v >= need) {
      const next = this.aim + clamp(adiff(shot.a + this.err * (h.fb > 0 ? 4 : 1), this.aim), -0.45, 0.45);      // 這一刻轉完之後準心會在哪裡（turnTo）
      if (Math.abs(adiff(shot.a, next)) <= shot.tol) { this.stats.lnLoose = (this.stats.lnLoose || 0) + 1; return true; }      // 放開 = 擲出
    }
    if ((!shot && t > 1.2) || t > 5 || (near && near.d < 46 && (!shot || shot.f !== near))) { this.bits |= bit; if (this.press(IN.ALT)) this.stats.lnQuit = (this.stats.lnQuit || 0) + 1; return true; }
    this.bits |= bit; return true;
  }
  if (this.busy || this.muted || this.ready.indexOf(k) < 0 || now < N.quit + 2 || now < (this.castNext || 0) || (m.fl & FL.SWING) || (this.prev & bit) || (this.intent && this.intent.sent)) return false;
  for (const g of this.near) {                              // 從遠處、或隊友後面：身邊沒有人貼得上來
    if (!g.seen && now - g.t.t > 1) continue;
    if (g.still < 0.6 && g.d < (g.arm.gun ? 70 : g.arm.R + 90 + (g.chase ? 40 : 0)) && !this.lunarScreened(g, now)) return false;
  }
  if (now < N.lineAt) return false; N.lineAt = now + 0.2;
  const shot = this.lunarLine(k, now); if (!shot || shot.v < START || shot.d < 90) return false;
  this.intent = null; this.bits |= bit; N.t0 = now; N.shot = shot; this.look2(shot.a, Math.min(420, shot.d), 9); this.stats.lnAim = (this.stats.lnAim || 0) + 1;
  return true;
};

// ---------------------------------------------------------------- 舉盾、退開
// 他的法術是不是馬上會打到我（看得到的蓄力、持續施放）
P.lunarSpellAt = function (f, now) {
  const t = f.t, w = f.wind, me = f.ang + Math.PI;
  if (w && MAGIC[w.k.kind] === 1) {
    const s = w.s, left = w.at - now; if (left > 0.7 || left < -0.3) return false;
    return s.shape === 'self' ? f.d < s.r + 14 : f.d < (s.max || 200) + 20 && (s.shape === 'spot' || Math.abs(adiff(t.aim, me)) < 0.6);
  }
  const kind = CAST[t.act], k = kind ? CH.skillOfKind(t.c, kind) || (kind === 'lash' ? CH.skillOfKind(t.c, 'pikes') : null) : null; if (!k) return false;
  if (kind === 'torrent') return f.d < k.range + 10 && Math.abs(adiff(t.aim, me)) < 0.5;
  if (kind === 'bloodnight' || kind === 'lash' || kind === 'keening') return f.d < (k.radius || k.range || 0) + 10;
  return false;
};
// 平常不舉：子彈快打到了、近戰已經揮出來了、法術看得到而且光澤吸收得了，才舉（mind-act.js 的 guard 交給這裡）
P.lunarGuard = function (now) {
  const a = this.arm, L = this.look, m = L.me; if (!a.shield || this.busy || L.hud.gk > 0 || (this.bits & IN.FIRE)) return;
  for (const f of this.near) if (this.mauls(f) && f.d < f.arm.R + 30 && this.maulUp(f, now)) return;      // 巨劍不要擋（和一般的盾一樣）
  let need = 0, ang = 0;
  for (const b of this.bullets.values()) {
    const dx = m.x - (b.x + b.ux * b.v * (now - b.t0)), dy = m.y - (b.y + b.uy * b.v * (now - b.t0)), al = dx * b.ux + dy * b.uy, off = Math.abs(dx * b.uy - dy * b.ux);
    if (al > 0 && al < b.v * 0.22 && off < 11) { need = 1; ang = Math.atan2(-b.uy, -b.ux); break; }
  }
  if (!need) for (const f of this.near) for (const n of f.near) if (n.guard && !n.bury && !(n.firm && this.wallBehind(f)) && f.los && f.d < n.R + 10 && now > f.t.swT && now < f.t.swT + n.wu + 0.12) { need = 1; ang = f.ang; }
  if (!need && m.lu >= 6 && !(m.murk > now)) for (const f of this.near) if (f.seen && this.lunarSpellAt(f, now)) { need = 2; ang = f.ang; break; }
  if (!need) return;
  if (Math.abs(adiff(ang, this.aim)) > 1.2) this.look2(ang, 60, 4);
  this.bits |= IN.ALT; if (need === 2) this.stats.lnAbsorb = (this.stats.lnAbsorb || 0) + 1; else this.stats.lnBlock = (this.stats.lnBlock || 0) + 1;
};
// 每次想計畫（BOOK 的 plan）
P.lunarPlan = function (f, pl, now) {
  const m = this.look.me, N = this.ln; if (pl.id === 'last') return;
  if (this.look.hud.lnc) {                                  // 舉著槍：站遠一點，慢慢走
    const R = f.arm.gun ? 150 : f.arm.R + 110; pl.id = 'kite'; pl.band = [R, R + 240]; pl.wB = 0.3; pl.wG = 0.1; pl.sprint = 0; pl.cover = 0; return;
  }
  const low = m.murk > now || m.lu < (N.low ? BACK : LOW);
  if (!low) { N.low = false; return; }
  if (this.ch.kill || f.still > 0.4 || pl.id === 'retreat') return;      // 打得死他、他動不了：照打
  N.low = true; const R = f.arm.gun ? 110 : f.arm.R;
  pl.id = 'kite'; pl.band = [R + 60, R + 200]; pl.wB = 0.45; pl.wG = 0.35; pl.wR = 1.25; pl.sprint = 1; if (f.arm.gun || this.lunarSpeller(f.t.c)) pl.cover = 0.5;
  if (f.los && f.d < R + 44) this.flee(f, now, 0.4);
  this.stats.lnBack = (this.stats.lnBack || 0) + 1;
};

// ---------------------------------------------------------------- 對手是月面騎士
// 他舉槍了（mind-move.js 的 zonesNow 叫）：面對的那條線當成馬上會射出來的光束。槍展開要 draw 秒，之後隨時會擲
P.lunarBeams = function (now, bm) {
  const m = this.look.me, N = this.ln;
  for (const f of this.foes.values()) {
    const t = f.t; if (t.lu < 0 || !f.on || t.act !== ACT.LANCE || now - t.t > 0.6) continue;
    const k = CH.skillOfKind(t.c, 'transfix'); if (!k || hyp(t.x - m.x, t.y - m.y) > k.range + 40) continue;
    const off = Math.abs(adiff(t.aim, Math.atan2(m.y - t.y, m.x - t.x))), hum = N.humBy === t.id && now - N.hum < 0.8;
    if (off > 0.9 && !hum) continue;                        // 他瞄的是別的方向
    const left = Math.max(0, (t.act0[ACT.LANCE] || now) + k.draw - now);
    bm.push({ x: t.x, y: t.y, ux: Math.cos(t.aim), uy: Math.sin(t.aim), both: false, r: k.width + HR + 4, v: k.speed, len: k.range, at: now + Math.max(0.1, left), dmg: k.damage });
    if (off < 0.35 || hum) {                                // 瞄的就是我：不時變方向，不待在他猜得到的地方
      this.aimed[t.id] = now; this.stats.lnDodge = (this.stats.lnDodge || 0) + 1;
      if (now >= N.duckAt && left < 0.2) { this.duck = now + 0.25; N.duckAt = now + 0.5 + this.rnd() * 0.4; }
    }
  }
};
// 這一招對他多值多少（mind-act.js 的 rateShape 叫）
P.lunarEdge = function (f, s, k) {
  const t = f.t; if (t.lu < 0) return 0; let v = 0;
  if (t.act === ACT.LANCE && (s.cc >= 0.3 || k.kind === 'intimidate' || k.kind === 'decon' || (s.shape === 'lock' && s.lock > 0.3))) v += 0.5;      // 舉著槍：暈眩、震懾、抓住都會讓他放下來
  if (s.shape === 'lock' && s.cc > 0 && this.walled(f, this.look.now)) v += 0.15;                                                                 // 舉著盾：抓取擋不住
  return v;
};
// 月長石亮著的時候，魅惑、恐懼、混亂的部分沒有用（mind-act.js 的 rate 叫；r = 照一般算出來的）
P.lunarRate = function (k, s, f, r) {
  const t = f.t, now = this.look.now; if (t.murk > now) return r;      // 混濁：照一般的算
  let soft = MINDCC[k.kind] || 0;
  if (soft > 0 && soft < 1 && (s.shape === 'self' || s.shape === 'spot') && this.crowd(f, Math.max(40, s.r || 0)) > 1) soft *= 0.4;      // 罩得到別人就照放
  if (soft >= 0.95) { this.stats.lnNoCc = (this.stats.lnNoCc || 0) + 1; return null; }
  if (soft > 0) { r.v *= 1 - soft; if (r.v < 0.02) return null; }
  if (MAGIC[k.kind] === 1 && s.dmg > 0 && t.lu > 0 && this.walled(f, now)) r.v += t.lu <= s.dmg ? 0.1 : 0.04;      // 他舉著盾：法術照放，逼他耗光澤（這一下就見底的話更值得）
  return r;
};
// 每次想計畫（mind-act.js 的 makePlan 叫；f 是月面騎士）
P.lunarFoe = function (f, pl, now) {
  const t = f.t; if (pl.id === 'last' || pl.id === 'wait') return;
  if (t.murk > now && f.seen) {                             // 混濁：盾吸收不了法術、月長石也沒作用——全力進攻
    pl.wG *= 1.5; pl.wR *= 0.6; pl.sprint = 1;
    if (pl.id === 'poke' || pl.id === 'kite' || pl.id === 'bait' || pl.id === 'farm') { pl.id = 'press'; if (!this.arm.gun) { pl.band = [this.arm.R * 0.35, this.arm.R - 5]; pl.wB = 0.4; } }
    this.stats.lnRush = (this.stats.lnRush || 0) + 1; return;
  }
  if (t.act === ACT.LANCE) { pl.sprint = 1; return; }      // 舉槍了：跑起來（往哪裡走由 lunarBeams 的那條線決定）
  // 他舉著盾對著我：近戰繞到背後
  if (!this.arm.gun && !this.arm.circle && !pl.free && pl.id !== 'retreat' && pl.id !== 'kite' && f.los && f.d > 18 && f.d < 120 && this.walled(f, now)) {
    pl.free = 0.4; pl.sprint = 1; this.goTo(t.x - Math.cos(t.aim) * 22, t.y - Math.sin(t.aim) * 22, now); this.stats.lnFlank = (this.stats.lnFlank || 0) + 1;
  }
};
P.lunarPick = function (f, now) { return f.t.murk > now && f.seen ? 0.3 : 0; };

module.exports = { LOW, BACK, START };
