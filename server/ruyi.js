'use strict';
/*
 * PIXEL ARENA V0.68 - 角色「如意」這一類角色的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.68」就看得到每一個接點）。
 * **要排在最後面**：它包了其他檔案的 steadfast、unmovable、slowOf、sightOf、sealable、covHit、lureMove 和所有會送事件的負面狀態。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.jd    如意寶珠的特殊護甲還剩多少（0 = 沒有）；p.jdm 這一顆的上限（50，吃到「下一次 +25」是 75）；p.jk 這一顆的數字（技能資料：taken、reflect、reflectDamage）
 *   p.srn   別人給的「高山流水」{ t0, until }；自己有被動 serene 的角色不用這個，永遠算
 *   p.str   「伯牙絕弦」抽到的正面狀態 { move, guard, heal, haste, pearl 各到什麼時候, acc 回復的零頭 }，都沒有 = null
 *   p.ynAt  下一次什麼時候可以再送「水紋」的事件
 *   房間：this.anyRuyi 有沒有人用過這一類角色（沒有的話快照、每個 tick 的清理都跳過）
 *
 * ── 高山流水（角色的 serene，或 p.srn）── serene(p)
 *   免疫 shared/status.js 的 BAD 全部，包含層數類（咒印、蝴蝶、快感、釘、釘的標記）：會送事件的在入口擋掉，其餘每個 tick 清兩次（輪到他之前、所有位移算完之後）。
 *   擊退、擊飛、暈眩、硬直、抓取、吞進盒子、釘住、束縛：走 steadfast()（各個招式找目標時本來就會問）。
 *   直接推位置的（扭曲之火、魅惑的深淵、傾杯成河、驚魂夜的爪子、車子擠人）在那幾個地方問 serene()；車子撞上來當作撞到不動的東西。
 *   不算的：傷害（含流血、燃燒以外的每一下直接傷害）、直接處決、牆和結界和別人的身體（擋路，不是位移）、電車和掉下塔、隊友對他做的事（上車、被歌利亞擲出去、從頭再奏）。
 *   別人給的那一刻：身上的負面狀態清掉，正被抓著、釘著、吞著的當場放開。
 *
 * ── 伯牙絕弦（角色的 strings）──
 *   隊友（不含召喚物）倒下、自己活著：五種裡隨機一種，time 秒；已經有的重新計時。自己倒下就全部沒了。
 *
 * ── 如意寶珠（技能 kind 'pearl'）── pearlHit() 在 damage() 裡
 *   施放：自己和場上每一個活著的隊友（不含召喚物）補到 armor 點；已經比較多的不動。
 *   受到的傷害 × taken（真實傷害也算；直接處決不算），再由寶珠全額承受（排在龍鱗、面具、護甲、護盾前面；固定傷害、無視護甲的也擋）；真實傷害照樣 × taken，但是不扣寶珠。
 *   歸零就碎，多出來的傷害往下扣。每一次攻擊（持續傷害的每一跳不算）有 reflect 的機率把這一下 reflectDamage 成還給攻擊者：固定傷害，不會再被反彈。
 *
 * ── 肝腸寸斷（技能 kind 'rend'）──
 *   生命不到 need、或沒有活著的隊友：不發動、不進冷卻（階段 0，數字 1 = 生命不夠、2 = 沒有隊友）。
 *   發動：冷卻從這一刻算；活著的隊友得到高山流水 duration 秒；自己直接 kill()（不經過 damage()，保命被動不會觸發），沒有擊殺者，respawn 秒後復活（Boss 模式照樣用掉一次復活次數）。不留屍體、不掉彈藥。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['Yim', 誰]                          免疫了一次（盪開水紋；同一個人 0.5 秒最多一次）
 *   ['Yst', 如意, 第幾種 0 ~ 4, 倒下的隊友]      斷弦：抽到的正面狀態（順序 = BOONS）
 *   ['Yrf', 有寶珠的人, 攻擊者, 多少, x, y]      反彈
 *   ['cs', 如意, 1, 幾個人, 格, uid, x, y]        寶珠：發動；寸斷：發動（接著就是 die）
 * 寶珠碎了沒有事件：畫面看快照的 ryu 裡那個人不見了。
 * 快照：
 *   msg.ryu  [[誰, 寶珠剩多少, 上限, 高山流水還剩幾秒（−1 = 一直都有）], …]   看得到的人、自己、所有隊友（隊友不管多遠都送，HUD 的全隊寶珠看這個），都沒有的不送
 *   me.yst  [移速, 減傷, 回復, 加速冷卻, 下一顆 +25 各還剩幾秒]                 有任何一個才送
 *
 * 測試指令（PA_TEST_HOOKS）：ruyi { jade: 寶珠設成幾點, max, serene: 幾秒, boon: 第幾種, clear: 1, luck: 反彈的骰子固定成多少（−1 = 隨機） }
 */
const CFG = require('../shared/config.js');
const { weaponConfig } = require('../shared/weapons.js');

const DT = CFG.DT;
const RUYI_KINDS = { pearl: 1, rend: 1 };
const BOONS = ['move', 'guard', 'heal', 'haste', 'pearl'];
const NOTE_GAP = 0.5;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey } = T;
  const real = (q) => q.alive && !q.gone && q.zb !== 2 && q.zb !== 1;      // 召喚物、喪屍不算隊友

  // ------------------------------------------------------------------ 身上的狀態
  P.ruyiInit = function (p) { Object.assign(p, { jd: 0, jdm: 0, jk: null, srn: null, str: null, ynAt: 0, yrl: -1 }); };
  P.ruyiClear = function (p) { p.jd = 0; p.jdm = 0; p.jk = null; p.srn = null; p.str = null; };
  P.ruyiSpawn = function (p) { this.ruyiClear(p); if (p.chr.serene || p.chr.strings) this.anyRuyi = true; };
  P.ruyiOn = function (p) { return !!(p.srn || p.str || p.chr.serene); };
  P.serene = function (p) { return !!p && !!p.chr && (!!p.chr.serene || (!!p.srn && this.time < p.srn.until - EPS)); };
  P.sereneNote = function (p) { const now = this.time; if (now < p.ynAt) return; p.ynAt = now + NOTE_GAP; this.events.push(['Yim', p.id]); };
  // 還活著的隊友（不含自己、召喚物）
  P.ruyiMates = function (p) { const out = []; if (this.hasMates()) for (const q of this.players.values()) if (q !== p && real(q) && this.ally(p, q)) out.push(q); return out; };

  // ------------------------------------------------------------------ 高山流水：給隊友
  P.giveSerene = function (q, secs, now) {
    q.srn = { t0: now, until: Math.max(now + secs, q.srn ? q.srn.until : 0) };
    // 正被抓著、釘著、吞著、固定著的當場放開
    if (q.grabbedBy) { const g = this.byId.get(q.grabbedBy); if (g && g.fs && g.fs.target === q.id) this.endGrab(g, 3); q.grabbedBy = 0; }
    if (q.pin) { const o = q.pin.o; q.pin = null; this.events.push(['iv', o, 3, q.id, Math.round(q.x), Math.round(q.y)]); }
    if (q.air && q.air.gulp) { const b = this.boxes.find((x) => x.id === q.air.gulp); if (b) this.spitOut(b, q, now, 4); else q.air = null; }
    q.slam = null; q.kvx = 0; q.kvy = 0;
    return this.cleanse(q, now);
  };
  P.sereneSweep = function (p, now) { if (this.cleanse(p, now) > 0) this.sereneNote(p); };

  // ------------------------------------------------------------------ 每個 tick
  P.tickRuyi = function (p, now) {
    if (p.chr.noArmor && p.armor > 0) p.armor = 0;         // 不能裝備護甲：別人送的、機器給的也留不住
    if (p.srn && now >= p.srn.until - EPS) p.srn = null;
    if (this.serene(p)) this.sereneSweep(p, now);
    const s = p.str; if (!s) return;
    const S = p.chr.strings; if (!S) { p.str = null; return; }
    if (now < s.heal) { s.acc += S.heal * DT; const n = Math.floor(s.acc + EPS); if (n > 0) { s.acc -= n; if (this.canHeal(p)) this.heal(p, n); } }
    if (now < s.haste) for (let i = 0; i < 3; i++) { const k = this.cOf(p)[i]; if (k && k.kind === 'pearl') { const c = cdKey(k, i); if (p.ccd[c] > now) p.ccd[c] = Math.max(now, p.ccd[c] - DT * (S.haste - 1)); } }
    if (!BOONS.some((b) => now < s[b])) p.str = null;
  };
  // step() 裡所有位移都算完之後：這一刻新中的負面狀態清掉，所以沒有一刻會生效
  P.ruyiAfter = function (now) { if (this.anyRuyi) for (const p of this.players.values()) if (p.alive && !p.gone && this.serene(p)) this.sereneSweep(p, now); };

  // ------------------------------------------------------------------ 伯牙絕弦（kill() 裡：v 倒下了）
  P.stringSnap = function (v, now) {
    if (!this.anyRuyi || v.zb || !this.hasMates()) return;
    for (const p of this.players.values()) if (p !== v && p.alive && !p.gone && p.chr.strings && this.ally(p, v)) this.giveBoon(p, Math.floor(Math.random() * BOONS.length), now, v.id);
  };
  P.giveBoon = function (p, i, now, by) {
    const s = p.str || (p.str = { move: 0, guard: 0, heal: 0, haste: 0, pearl: 0, acc: 0 });
    s[BOONS[i]] = now + p.chr.strings.time; this.events.push(['Yst', p.id, i, by || 0]);
  };
  P.boonOn = function (p, b) { return !!p.str && this.time < p.str[b] - EPS; };

  // ------------------------------------------------------------------ 寶珠：damage() 裡
  // 「受到的傷害 −20%」：固定傷害也算，真實傷害、直接處決不算
  P.boonTaken = function (v, o) { return !o.raw && !o.slay && this.boonOn(v, 'guard') ? 1 - v.chr.strings.guard : 1; };
  // 寶珠擋下多少；剩下要繼續往下扣的在 this.jadeRest。真實傷害只打折、不扣寶珠
  P.pearlHit = function (v, dmg, o) {
    const k = v.jk; this.jadeRest = dmg; if (!k || o.slay || o.exact) return 0;      // exact：V0.71，傷害控制的處決——固定就是這個數字
    const n = Math.max(1, Math.round(dmg * k.taken)); this.jadeRest = n; if (o.raw) return 0;
    const abs = Math.min(v.jd, n); v.jd -= abs; this.jadeRest = n - abs;
    if (v.jd <= 0) { v.jd = 0; v.jdm = 0; v.jk = null; }
    return abs;
  };
  // 反彈：這一下打完之後。k = 挨打那一刻的寶珠（這一下打碎了也算）
  P.pearlBack = function (v, a, k, dealt, o) {
    if (!a || a === v || !a.alive || a.gone || o.back || o.nocombo || !(dealt > 0)) return;
    if ((v.yrl >= 0 ? v.yrl : Math.random()) >= k.reflect) return;
    const n = Math.max(1, Math.round(dealt * k.reflectDamage)), dir = Math.atan2(a.y - v.y, a.x - v.x) || 0;
    this.events.push(['Yrf', v.id, a.id, n, Math.round(v.x), Math.round(v.y)]);
    this.damage(a, v, n, { kind: 'skill', w: weaponConfig.jadeW, dir, kb: 0, stun: 0, x: a.x, y: a.y, nocrit: true, pierce: true, pure: true, nobonus: true, nocombo: true, noflinch: true, nolink: true, back: true });
  };
  P.givePearl = function (q, n, k) { if (q.jd >= n) return false; q.jd = n; q.jdm = n; q.jk = k; return true; };

  // ------------------------------------------------------------------ Q / E
  P.startRuyi = function (p, slot, k, now, ev) {
    const key = cdKey(k, slot), mates = this.ruyiMates(p);
    if (k.kind === 'rend') {
      if (!mates.length) { ev(0, 2); return true; }
      if (p.hp < p.maxHp * k.need - EPS) { ev(0, 1); return true; }
    }
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.swing = null; p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.ccd[key] = now + k.cooldown; p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'pearl') {
      const more = this.boonOn(p, 'pearl'), n = k.armor + (more ? p.chr.strings.pearl : 0); let got = 0;
      if (more) p.str.pearl = 0;                           // 「下一次」用掉了
      for (const q of [p, ...mates]) if (this.givePearl(q, n, k)) got++;
      ev(1, got).push(Math.round(p.x), Math.round(p.y)); return true;
    }
    for (const q of mates) this.giveSerene(q, k.duration, now);
    ev(1, mates.length).push(Math.round(p.x), Math.round(p.y));
    this.kill(p, null, { w: uidOf(k, slot) >= 0 ? weaponConfig.rendW : 0, dir: p.aim, sure: true, rend: true });
    if (!p.alive && Number.isFinite(p.respawnAt)) p.respawnAt = now + k.respawn;
    return true;
  };

  // ------------------------------------------------------------------ 快照、測試指令
  P.ruyiSnap = function (p, msg, now) {
    let l = null; const seen = new Set();
    const add = (q) => {
      if (!q || seen.has(q.id)) return; seen.add(q.id); if (!q.alive || q.gone) return;
      const s = q.chr.serene ? -1 : q.srn && now < q.srn.until ? r1(Math.max(0.1, q.srn.until - now)) : 0;
      if (q.jd > 0 || s) (l || (l = [])).push([q.id, Math.ceil(q.jd), q.jdm, s]);
    };
    add(p); for (const r of msg.p) add(this.byId.get(r[0]));
    if (this.hasMates()) for (const q of this.players.values()) if (q !== p && real(q) && this.ally(p, q)) add(q);
    if (l) msg.ryu = l;
    if (p.str) msg.me.yst = BOONS.map((b) => r1(Math.max(0, p.str[b] - now)));
  };
  P.debugRuyi = function (p, d) {
    const now = this.time; this.anyRuyi = true;
    if (d.clear) this.ruyiClear(p);
    if (Number.isFinite(d.jade)) { const k = require('../shared/characters.js').skillOfKind(require('../shared/characters.js').get('ruyi'), 'pearl'); p.jd = Math.max(0, d.jade); p.jdm = p.jd > 0 ? Math.max(p.jd, d.max || k.armor) : 0; p.jk = p.jd > 0 ? k : null; }
    if (Number.isFinite(d.serene)) { if (d.serene > 0) this.giveSerene(p, d.serene, now); else p.srn = null; }
    if (Number.isInteger(d.boon) && p.chr.strings && BOONS[d.boon]) this.giveBoon(p, d.boon, now, 0);
    if (Number.isFinite(d.luck)) p.yrl = d.luck;
  };
  P.debugRuyiState = function (p) { const now = this.time; return { jade: p.jd, jadeMax: p.jdm, serene: this.serene(p) ? (p.srn ? r2(p.srn.until - now) : -1) : 0, boons: p.str ? BOONS.filter((b) => now < p.str[b]) : [] }; };

  // ------------------------------------------------------------------ 包在別人的函式外面（第一個參數都是受害者）
  const steadfast = P.steadfast, slowOf = P.slowOf, sightOf = P.sightOf, sealable = P.sealable, covHit = P.covHit, lureMove = P.lureMove;
  P.steadfast = function (p) { return this.serene(p) || steadfast.call(this, p); };
  P.slowOf = function (p) { return this.serene(p) ? (this.casino ? this.casino.moveOf(p) : 1) : slowOf.call(this, p); };
  P.sightOf = function (p) { return this.serene(p) ? 0 : sightOf.call(this, p); };
  P.sealable = function (q, now) { if (this.serene(q)) { this.sereneNote(q); return []; } return sealable.call(this, q, now); };      // 福爾圖娜的道破：封不到
  P.covHit = function (p, q, now) { if (this.serene(q)) { this.sereneNote(q); this.covMiss(p, q.id, 1, now); return 7; } return covHit.call(this, p, q, now); };      // 盟約：連不上敵人
  P.lureMove = function (p) { const m = lureMove.call(this, p); return this.boonOn(p, 'move') ? m * (1 + p.chr.strings.move) : m; };
  for (const [name, ret] of [['applyFear'], ['applyDim'], ['applyWither'], ['applyMute'], ['applyBleed'], ['applyCharm', false], ['applyFlee', false], ['applyVex'], ['applyHexfire'], ['applyScorch'], ['tryAbject', false], ['applySear'], ['applyVenom', false],
    ['applyMark'], ['addMoth'], ['mothDaze'], ['mothIll'], ['addBliss', false], ['rapture', 0], ['nailMark', false], ['addNails'], ['closeOne', -1], ['panic'], ['guardBreak'], ['waveHit'], ['nailDown', false]]) {
    const f = P[name]; if (typeof f !== 'function') throw new Error('server/ruyi.js：找不到 ' + name);
    P[name] = function (v) { if (this.serene(v)) { this.sereneNote(v); return ret; } return f.apply(this, arguments); };
  }
}

module.exports = { install, RUYI_KINDS, BOONS };
