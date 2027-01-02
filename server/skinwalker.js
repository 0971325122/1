'use strict';
/*
 * PIXEL ARENA V0.17 - 角色「皮行者」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.17」就看得到每一個接點）。
 *
 * ── 剝皮（被動 flay）──────────────────────────────────────────
 *   p.skin = { id, name, ch, w, bits, lx, maxHp, hitR, mult, foe, left }   收著（或穿著）的那一張皮
 *     ch 角色編號、w 武器、bits 看得出來的長期狀態（CHARS.skinBits）、lx 魅魔的階段、maxHp 他死前的生命上限（血條照它畫）、
 *     hitR 受擊半徑、mult 走路的速度是自己的幾倍、foe 喪屍或 Boss 的小怪的皮、left 還能穿幾秒
 *   擊殺就得到（room.js 的 kill() → peel），新的蓋掉舊的；自己死亡就沒了。召喚物、Boss 不給皮；已經穿著的時候擊殺（先丟出去的手榴彈）不換
 * ── 穿上（角色資料的 guise，按 X）───────────────────────────────
 *   p.don = { until, k }            正在穿（動作代號 ACT.DON；走得慢、不能攻擊；受傷或被控制就中斷，皮還在）
 *   p.wr  = { skin, until, alias, t0, sx, sy }   穿著。alias = 敵人看到的「化名編號」
 *   trySkin()   X 剛按下：收著就開始穿、穿著就脫下（留著剩下的秒數）。room.js 的 trySwap() 交過來
 *   skinOff()   脫下或露餡。攻擊、丟投擲物、放學舌以外的技能、受傷、被控制都會露餡，皮也沒了
 * ── 偽裝怎麼藏 ─────────────────────────────────────────────
 *   broadcast() 替每一位觀看者組好封包之後，送出前的最後一步是 maskFor(觀看者, 封包)：偽裝中的人換成化名——
 *     位置那一列整列照皮重寫、名單多一列化名（名字、角色是皮的主人的）、事件和其他清單裡的編號換掉。
 *   所以「不能洩漏的東西」只有這一個地方要管。之後加新的事件、新的清單，只要裡面有玩家編號，就要看一下 EV / maskFor（test/v17-skinwalker.js 有一項會抓漏）。
 *   化名 = 皮的主人的編號 + 65536 × 第幾次（每次穿上都換新的；對 16 取餘數和主人一樣，所以照編號決定的顏色也一樣）。
 *   穿的人自己和他的隊友看到的是真的編號，另外多一份 msg.wr 告訴畫面要畫成誰。
 *   刻意留的破綻只有一個：化名那一列不會有腳步聲（腳步聲是瀏覽器照移動畫出來的，見 public/js/game.js 的 steps）
 * ── 主動技能 ───────────────────────────────────────────────
 *   mimic  學舌：假的腳步聲和槍聲（事件 'mi'，不帶是誰放的）；this.decoys 給電腦對手聽
 *   dash（quad、topple）四足奔行：沿用 room.js 的衝刺；撞到的人倒在地上（q.topUntil）
 *   shed   撕皮：周圍的敵人恐懼——沿用「魅惑」那一套（p.charm，server/succubus.js），多 flee: true，方向相反、不吸血
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['wr', 玩家, 階段, x, y, …]
 *     0 現在不能穿（只送給自己；第 6 個：1 沒有皮、2 被震懾或混亂）      1 開始穿（第 6 個：幾秒；附近的人都看得到）
 *     2 穿好了（只送給自己和隊友——敵人只看到他變了樣子，不會收到「這個化名是假的」）
 *     3 自己脫下、4 露餡（第 6 個：化名編號、第 7 個：原因 0 時間到、1 攻擊、2 受傷、3 被控制、4 死亡、5 撕皮、6 角色換了）
 *     5 得到一張皮（只送給自己；第 6 個：角色編號、第 7 個：名字）      6 穿到一半被打斷（第 6 個：1 = 皮還在）
 *     7 學舌放出去了（只送給自己）
 *   ['mi', 0, 起點 x, y, 終點 x, y, 走幾秒, 槍的武器代號, 幾槍, 每槍間隔, 停下之後隔幾秒開槍]     假的聲音（附近的人都收得到，和放的人一樣）
 *   ['cs', 施放者, 1, 嚇到幾人, 格, uid, x, y, 半徑, 是不是穿著]     撕皮；階段 0 = 沒有皮
 *   ['fle', 被嚇到的人, 幾秒, 誰]     恐懼開始（結束是 'chx'，和魅惑一樣）
 * 快照：
 *   sx 的位元 LURE.TOPPLE 被撲倒、LURE.FLEE 恐懼中（任何角色）
 *   msg.wr  [[玩家, 角色編號, 武器, 狀態位元, 名字, 生命上限, sx 位元, 顏色照哪個編號], …]     只有自己和隊友收得到
 *   me.wr   [狀態（0 沒有皮、1 收著、2 穿著、3 正在穿）, 還剩幾秒, 角色編號, 名字, 冷卻還剩幾秒]
 *   me.fl   自己的恐懼還剩幾秒
 *   名單的化名列  [化名, 名字, 0, 0, 0, 0, 角色編號, 0, 0, 0, 1]     第 11 個 = 1：不放進記分板、不算加入
 *
 * 測試指令（PA_TEST_HOOKS）：skin { of: 玩家編號 | c: 角色 id, name, wear: 1 直接穿上（0 = 脫下）, left: 幾秒, clear: 1 }、flee { t: 幾秒, by }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const PR = CFG.PLAYER_R, FL = CFG.FL;
const SKIN_KINDS = { mimic: 1, shed: 1 };
const ALIAS_STEP = 65536;
const DECOY_LIFE = 6;            // 假的聲音，電腦對手記得幾秒
const WHY = { TIME: 0, ATTACK: 1, HURT: 2, HELD: 3, DEAD: 4, SHED: 5, CHAR: 6 };
// 事件裡玩家編號放在第幾格；沒列的 = [1]。null = 這個事件不改寫（倒下、離開這一類一定是真的編號，或裡面沒有玩家）
const EV = {
  fs: [1, 4], nl: [1, 2], np: [1, 3], nm: [1, 3], nmx: [1, 2], tg: [1, 9], mk: [1, 2], mkx: [1, 2], iv: [1, 3], env: [1, 2], dsr: [1, 3], dsx: [1, 2],
  bow: [1, 3], abj: [1, 3], lch: [1, 3], chm: [1, 3], fle: [1, 3], gk: [1, 3], mu: [1, 3], fr: [1, 3], dm: [1, 3], dk: [1, 3], tl: [1, 3], la: [1, 4], sl: [1, 4], ry: [1, 4],
  wt: [1], wk: [1, 5], eat: [1, 2], kis: [1, 6], sd: [1, 5], zh: [5], dr: [4], lk: [4], cx: [6],
  // V0.21（聖誕魔人）：沒寫的都是第 1 格
  // V0.22（偷禮物）：hsp / hsl / hsd / hsf 都是第 1 格
  // V0.27（巫女）：mcl / mhr / mhm / mms / msz / mth 都是第 1 格
  mwd: null,
  hso: null,
  // V0.69（奪旗）：扛旗的人一定不在偽裝；cfp / cfd / cfr / cfc / cfn 都是第 1 格
  cfo: null,
  // V0.33（福爾圖娜）：fbn 的名單在 maskEvent 另外換
  tie: [1, 2], tix: [1, 2], cvn: [1, 2], cve: [1, 2], cvx: [1, 2], fmk: [1, 2], utr: [1, 2], utk: [1, 2], uts: [1, 2], fbn: [1, 2], fsv: [1, 2], ast: null,
  ymw: [2], ynt: [2], ycx: null, yp: null, yfr: null, ycl: null,
  // V0.36（神父）：xw / xh / xi / xb / xj / xp / xr 都是第 1 格
  xn: [1, 4], xc: [1, 4], xt: [1, 3], xd: [1, 3],
  // V0.43（魅影）：qsl / qmb / qbl 都是第 1 格
  qfs: [1, 2],
  // V0.45（歌利亞）：gsw / gsl 都是第 1 格
  awe: [1, 2],                                          // V0.50
  gsh: [1, 2], gwl: [1, 2], gtx: [1, 2], gld: [1, 2],
  // V0.47（樂團指揮）：opd / oms / ome / ohs 都是第 1 格；opg 送出的時候就已經是化名
  obt: [1, 2], opg: null,
  // V0.51（女妖）：vtr / vcd / vkw / vsp 都是第 1 格
  vma: [1, 2], vml: [1, 2], vmd: [1, 2], vmi: [1, 2],
  // V0.64（獵犬）：Abo / Adr / Aar / Abp / Awk / Asy / Asm / Asb / Amx 都是第 1 格
  Zq: [1, 2], Zv: null,                                  // V0.65（利刃）：Zr / Zf / Zc / Zh / Zp 都是第 1 格
  Alk: [1, 2], Atg: [1, 2], Ain: [1, 2], Aot: [1, 2], Aml: [1, 6],
  // V0.62（快樂玫瑰）：jbh / jrf 都是第 1 格；cs 的目標在 maskEvent 另外換
  jba: [1, 2], jbx: [1, 2], jpp: [1, 2],
  // V0.66（月面騎士）：Kab / Kmk / Kim 都是第 1 格；cs 的目標在 maskEvent 另外換
  Mhl: [1, 2],                                           // V0.71（傷害控制）：隊友、施放的人；Mim 是第 1 格
  Yrf: [1, 2],                                           // V0.68（如意）：有寶珠的人、攻擊者
  Ilf: [1, 2],                                           // V0.68.1：Ihb / Ins / Idp 是第 1 格
  Ibd: [2],                                              // V0.67（禁軍）：第 1 格是子彈；Ibk / Icp 是第 1 格
  Kdz: [1, 2], Khm: [1, 2], Klt: [2], Klh: [2, 3],
  // V0.63（林德蠕龍）：lws / lwb / lwg / lwi / lwp / lwk 都是第 1 格
  lwv: [1, 3], lwo: [1, 2], lwx: [1, 2],
  // V0.57（賭場）：GT 是 [收的人, 誰]；GC 送出的時候就已經是化名；GH 每一種不一樣，在 maskEvent 另外換；GX GN GQ GR GJ GK GB 只給本人或裡面沒有玩家
  GT: [2], GC: null, GH: null, GI: [2], GA: [2], GX: null, GN: null, GQ: null, GR: null, GJ: null, GK: null, GB: null, cu: null, cx: null, cd: null, cl: null,
  die: null, left: null, gone: null, back: null, start: null, map: null, end: null, bo: null, zw: null, be: null, ex: null, hxe: null, mi: null
};
const DEF = [1];
const GHWHO = { 1: [5], 2: [4, 5], 4: [4, 5], 5: [4], 6: [4], 20: [4, 5], 21: [4], 22: [4], 23: [4], 24: [4], 25: [4], 26: [4, 5], 27: [4], 30: [4], 32: [4, 5], 33: [4] };      // server/knack.js 開頭寫的那些事件，第幾格是玩家編號
// 'cs' 的第 4 格是目標編號的那幾種技能（其他時候那一格是秒數、回復量…）
const CS_TARGET = { gnaw: 1, opening: 1, assault: 1, feed: 1, cocoon: 1, impale: 1, pride: 1, envy: 1, wrath: 1, orbit: 1, furioso: 1, sortie: 1, thrust: 1, pop: 1, escalate: 1, designate: 1, rectify: 1, purge: 1 };
const CS_PHASE = { 1: 1, 6: 1, 8: 1, 10: 1, 21: 1, 30: 1 };

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey } = T;

  // ------------------------------------------------------------------ 剝皮
  // v 倒下的那一刻的樣子（kill() 清狀態之前呼叫）；不給皮的人回 null
  P.peel = function (a, v) {
    if (!a || a === v || !a.chr.flay || v.bo || v.zb === 2 || this.story) return null;
    if (v.chr.wyrm) { this.events.push(['lwk', a.id, Math.round(v.x), Math.round(v.y), 1]); return null; }      // V0.63：林德蠕龍的皮太長，穿不起來
    const c = v.chr;
    return {
      id: v.id, name: v.zb ? '' : v.name, ch: c.idx, w: v.w, bits: CHARS.skinBits(c, this.charBits(v)), lx: CHARS.skinLure(this.lureBits(v)),
      maxHp: v.maxHp, hitR: this.hitROf(v), body: this.bodyOf(v) || null, mult: c.stats.speed / a.chr.stats.speed, foe: v.zb ? 1 : 0, left: a.chr.guise ? a.chr.guise.duration : 0
    };
  };
  P.gainSkin = function (p, skin) {
    if (!skin || !p.alive || p.wr) return;
    p.skin = skin;
    this.events.push(['wr', p.id, 5, r1(p.x), r1(p.y), skin.ch, skin.name]);
  };
  // 死亡、重生、離開：皮沒了
  P.clearSkin = function (p, why) {
    if (p.wr) this.skinOff(p, why === undefined ? WHY.DEAD : why);
    p.don = null; p.skin = null; p.topUntil = 0;
  };

  // ------------------------------------------------------------------ 穿上、脫下
  P.trySkin = function (p, now, stunned) {
    const k = p.chr.guise;
    if (now - p.xPressT > CFG.SKILL_BUFFER) { p.xPressT = -1; return; }
    if (p.wr) { p.xPressT = -1; this.skinOff(p, -1); return; }
    if (p.don) { p.xPressT = -1; return; }
    if (this.ctf && this.ctf.laden(p)) { p.xPressT = -1; this.events.push(['wr', p.id, 0, r1(p.x), r1(p.y), 3]); return; }      // V0.69：扛著旗裝不了別人
    if (!p.skin) { p.xPressT = -1; this.events.push(['wr', p.id, 0, r1(p.x), r1(p.y), 1]); return; }
    if ((p.fear || p.mute || p.nl) && !p.vow) { p.xPressT = -1; this.events.push(['wr', p.id, 0, r1(p.x), r1(p.y), 2]); return; }
    if (stunned || p.swing || now < p.lockUntil || now < p.ccd[k.cdUid]) return;
    p.xPressT = -1;
    p.don = { until: now + k.don, k };
    p.reloadEnd = 0; p.blocking = false;
    this.events.push(['wr', p.id, 1, r1(p.x), r1(p.y), r2(k.don)]);
  };
  P.dropDon = function (p) {
    if (!p.don) return;
    p.don = null;
    this.events.push(['wr', p.id, 6, r1(p.x), r1(p.y), p.skin ? 1 : 0]);
  };
  P.wearSkin = function (p, now) {
    const s = p.skin;
    p.don = null;
    if (!s) return;
    this.aliasN = ((this.aliasN || 0) + 1) % 30000;
    p.wr = { skin: s, until: now + s.left, alias: s.id + ALIAS_STEP * (this.aliasN + 1), sx: p.x, sy: p.y };
    if (this.map.circleBlocked(p.x, p.y, this.walkR(p))) { const sp = this.freeSpot(p.x, p.y, this.walkR(p)); p.x = sp.x; p.y = sp.y; p.hFrom = this.tick; }      // 皮的主人比較寬（環繞世界之蛇）：貼著牆就推出來一點
    if (p.invulnUntil > now) p.invulnUntil = now;        // 閃爍的重生無敵會一起露出來：穿上就沒了
    this.breakCombo(p);
    this.rosterDirty = true; this.fxVer++; this.stVer++;      // 名單多一列化名；場上那些記著主人編號的東西重送一次（換成化名）
    this.events.push(['wr', p.id, 2, r1(p.x), r1(p.y), s.ch]);
  };
  // why：-1 自己脫下（皮和剩下的秒數留著），其他見 WHY（皮沒了）
  P.skinOff = function (p, why) {
    const w = p.wr, now = this.time;
    if (!w) return;
    p.wr = null;
    if (why === -1 && w.until - now > 0.05) w.skin.left = w.until - now; else p.skin = null;
    if (p.chr.guise && p.ccd) p.ccd[p.chr.guise.cdUid] = now + p.chr.guise.cooldown;
    this.rosterDirty = true; this.fxVer++; this.stVer++;
    this.events.push(['wr', p.id, why === -1 ? 3 : 4, r1(p.x), r1(p.y), w.alias, Math.max(0, why)]);
  };
  // 做了會露餡的事（room.js：揮擊、丟投擲物、放技能；damage()：受傷）
  P.exposeSkin = function (p, why) { if (p.wr) this.skinOff(p, why); else if (p.don) this.dropDon(p); };
  // 每個 tick（updatePlayer 前段）
  P.tickSkin = function (p, now, stunned) {
    if (p.topUntil && now >= p.topUntil - EPS) p.topUntil = 0;
    const held = stunned || !!p.grabbedBy || !!p.pin || !!p.nl;
    if (p.don) {
      if (held || p.dash || p.air) this.dropDon(p);
      else if (now >= p.don.until - EPS) this.wearSkin(p, now);
    }
    if (!p.wr) return;
    if (!p.chr.guise) { this.skinOff(p, WHY.CHAR); return; }
    if (held) { this.skinOff(p, WHY.HELD); return; }
    if (now >= p.wr.until - EPS) { this.skinOff(p, WHY.TIME); return; }
    // 皮的主人是有陰影的角色（巫妖）：假的陰影跟在身後
    const w = p.wr, sd = CHARS.at(w.skin.ch).shade;
    if (sd) {
      const dx = p.x - w.sx, dy = p.y - w.sy, d = Math.hypot(dx, dy);
      if (d > sd.follow) { const m = Math.min(d - sd.follow, 4); w.sx += dx / d * m; w.sy += dy / d * m; }
    }
  };
  // 穿著的時候走多快（接在 lureMove：伺服器和瀏覽器的移動預測都看 me.cm）
  P.skinMove = function (p) { return p.wr ? p.wr.skin.mult : 1; };

  // ------------------------------------------------------------------ 送出前的遮罩
  // 偽裝中、而且這位觀看者應該被騙的人（沒有就是 null）。V0.27：被動 sense（巫女的「森羅」）範圍內的看得穿，只有她收得到真的
  P.masked = function (viewer) {
    let out = null;
    for (const q of this.players.values()) if (q.wr && q !== viewer && !this.ally(viewer, q) && !(viewer.chr.sense && this.sensed(viewer, q))) (out || (out = new Map())).set(q.id, q);
    return out;
  };
  // 化名的位置那一列：編號、生命、武器、狀態照皮的樣子；別人加在他身上的狀態（被破防、被標記…）留著
  const OTHERS = CHARS.pinBit | CHARS.nailBit | CHARS.brandBits2(true, false, 0) | CHARS.riderBits(false, true);
  P.skinRow = function (q, row) {
    const w = q.wr, s = w.skin, c = CHARS.at(s.ch);
    const hp = q.hp > 0 ? Math.max(1, Math.round(q.hp / q.maxHp * s.maxHp)) : 0;
    let bits = s.bits | ((row[8] || 0) & OTHERS), act = row[7] || 0;
    if (c.shade) bits |= CHARS.shadeBit;
    const out = [w.alias, row[1], row[2], row[3], hp, s.w, row[6] & ~FL.INVULN];
    if (act || bits) out.push(act);
    if (bits) out.push(bits);
    if (c.shade) out.push(r1(w.sx), r1(w.sy));
    return out;
  };
  P.maskEvent = function (e, m) {
    const at = EV[e[0]];
    if (at === null) return e;
    let out = e;
    const swap = i => { const q = m.get(e[i]); if (q && q.wr) { if (out === e) out = e.slice(); out[i] = q.wr.alias; } };
    if (e[0] === 'sd' && e[2] !== 0 && e[2] !== 2) swap(1);
    else for (const i of at || DEF) swap(i);
    if (e[0] === 'GH') for (const i of GHWHO[e[3]] || []) swap(i);      // V0.57
    if (e[0] === 'odc' && Array.isArray(e[5]) && e[5].some(r => m.has(r[0]))) { if (out === e) out = e.slice(); out[5] = e[5].map(r => { const q = m.get(r[0]); return q && q.wr ? [q.wr.alias].concat(r.slice(1)) : r; }); }      // V0.47
    if (e[0] === 'fbn' && Array.isArray(e[6]) && e[6].some(i => m.has(i))) { if (out === e) out = e.slice(); out[6] = e[6].map(i => { const q = m.get(i); return q && q.wr ? q.wr.alias : i; }); }
    if (e[0] === 'cs') {
      const a = this.byId.get(e[1]), k = a && a.chr.allSkills[e[5]], kind = k ? k.kind : '';
      if ((CS_TARGET[kind] && CS_PHASE[e[2]]) || e[2] === 21) swap(3);
      if ((kind === 'seeker' && (e[2] === 1 || e[2] === 5)) || (e[2] === 2 && CS_TARGET[kind])) swap(6);
      if (kind === 'sortie' && (e[2] === 3 || e[2] === 4)) swap(3);      // V0.45：請求的對象
      if (kind === 'pop' && (e[2] === 4 || e[2] === 5)) swap(6);         // V0.62：蓄力、中斷的目標
      if (kind === 'medkit' && (e[2] === 1 || e[2] === 3)) swap(3);      // V0.71：治療的對象
      if (kind === 'bastion' && e[2] === 1) swap(6);                     // V0.67：衝到哪個隊友面前
      if (kind === 'escalate' && e[2] === 7) swap(6);                    // V0.66：連擊每一下的目標
      if (e[2] === 13 && Array.isArray(e[9]) && e[9].some(i => m.has(i))) { if (out === e) out = e.slice(); out[9] = e[9].map(i => { const q = m.get(i); return q && q.wr ? q.wr.alias : i; }); }
    }
    return out;
  };
  // 名單的化名列
  // V0.22 兩隊對抗：化名那一列多第 12 個 = 他真正的隊伍（頭飾、名字的記號不騙人，不然隊友會被自己人的標示害到）
  P.skinRoster = function (q) { const s = q.wr.skin, r = [q.wr.alias, s.name, 0, 0, 0, 0, s.ch, s.foe, 0, 0, 1]; if (this.sides) r.push(q.team, 0); return r; };
  // 組好的封包送給 p 之前（broadcast 的最後一步）。清單都是大家共用的陣列，所以一律換成新的，不能直接改
  P.maskFor = function (p, msg) {
    const m = this.masked(p);
    let mine = null;                                     // 自己、隊友：真的編號，另外告訴畫面要畫成誰
    for (const q of this.players.values()) {
      if (!q.wr || (p.chr.sense && q !== p && !this.ally(p, q)) || (m && m.has(q.id)) || !msg.p.some(r => r[0] === q.id)) continue;
      const s = q.wr.skin, row = this.skinRow(q, msg.p.find(r => r[0] === q.id));
      (mine || (mine = [])).push([q.id, s.ch, s.w, row[8] || 0, s.name, s.maxHp, s.lx, s.id, row[4]]);
    }
    if (mine) msg.wr = mine;
    if (!m) return;
    const id = i => { const q = m.get(i); return q ? q.wr.alias : i; };
    const cols = (list, at) => list.map(r => { let o = r; for (const i of at) if (m.has(r[i])) { if (o === r) o = r.slice(); o[i] = id(r[i]); } return o; });
    msg.p = msg.p.map(r => { const q = m.get(r[0]); return q ? this.skinRow(q, r) : r; });
    if (msg.e) msg.e = msg.e.map(e => this.maskEvent(e, m));
    if (msg.ro) msg.ro = msg.ro.concat(Array.from(m.values(), q => this.skinRoster(q)));
    if (msg.sx || Array.from(m.values()).some(q => q.wr.skin.lx)) {
      msg.sx = (msg.sx || []).map(r => { const q = m.get(r[0]); return q ? [q.wr.alias, r[1] | q.wr.skin.lx] : r; });
      for (const q of m.values()) if (q.wr.skin.lx && !msg.sx.some(r => r[0] === q.wr.alias)) msg.sx.push([q.wr.alias, q.wr.skin.lx]);
    }
    if (msg.hc) msg.hc = cols(msg.hc, [0, 6]);
    if (msg.hb) msg.hb = cols(msg.hb, [5, 6]);
    if (msg.hp) msg.hp = cols(msg.hp, [7]);
    if (msg.zn) msg.zn = cols(msg.zn, [6]);
    if (msg.lk) msg.lk = msg.lk.map(r => r.map((v, i) => (i === 1 || i > 2 ? id(v) : v)));
    if (msg.ms) msg.ms = cols(msg.ms, [4]);
    if (msg.bs) msg.bs = cols(msg.bs, [4]);
    if (msg.fz) msg.fz = cols(msg.fz, [6]);
    if (msg.gf) msg.gf = cols(msg.gf, [0]);
    if (msg.ab) msg.ab = cols(msg.ab, [1]);
    if (msg.mo) msg.mo = cols(msg.mo, [0]);               // V0.51：停在身上的蝴蝶
    if (msg.hdc) msg.hdc = cols(msg.hdc, [0]);            // V0.64：車、飛彈的目標和主人、被標定的人和標定他的人；自己鎖定的是誰
    if (msg.hdm) msg.hdm = cols(msg.hdm, [4, 5]);
    if (msg.hdt) msg.hdt = cols(msg.hdt, [0, 2]);
    if (msg.me && msg.me.car && m.has(msg.me.car[10])) { msg.me.car = msg.me.car.slice(); msg.me.car[10] = id(msg.me.car[10]); }
    if (msg.bl) msg.bl = cols(msg.bl, [0]);               // V0.62：快感、正在脹大的頭
    if (msg.sw) msg.sw = cols(msg.sw, [0, 1]);
    if (msg.wm) msg.wm = cols(msg.wm, [0]);               // V0.63：龍鱗、身體
    if (msg.mst) msg.mst = cols(msg.mst, [0]);            // V0.66：月面騎士的光澤
    if (msg.aid) msg.aid = cols(msg.aid, [0]);               // V0.71：緊急醫療的持續回復
    if (msg.ryu) msg.ryu = cols(msg.ryu, [0]);               // V0.68：寶珠、高山流水
    if (msg.lf) msg.lf = cols(msg.lf, [0]);               // V0.68.1：被龍吼掀起來的人
    if (msg.ig) msg.ig = cols(msg.ig, [0]);               // V0.67：禁軍的牢不可破、暴怒、蓄力
    if (msg.me && msg.me.lcb && m.has(msg.me.lcb[0])) { msg.me.lcb = msg.me.lcb.slice(); msg.me.lcb[0] = id(msg.me.lcb[0]); }
    if (msg.me && msg.me.rz && m.has(msg.me.rz[5])) { msg.me.rz = msg.me.rz.slice(); msg.me.rz[5] = id(msg.me.rz[5]); }
    if (msg.rq) msg.rq = cols(msg.rq, [8]);               // V0.65：國度、算式、原地的那一個、趨同性消耗
    if (msg.eq) msg.eq = cols(msg.eq, [0]);
    if (msg.ec) msg.ec = cols(msg.ec, [0]);
    if (msg.cq) msg.cq = msg.cq.map(r => r.map(id));
    if (msg.yc) msg.yc = cols(msg.yc, [3]);
    if (msg.yn) msg.yn = cols(msg.yn, [0]);
    if (msg.hk) msg.hk = cols(msg.hk, [0]);
    if (msg.ft) msg.ft = cols(msg.ft, [0, 1]);            // V0.33：線、命運目標、獎勵
    if (msg.fd) msg.fd = cols(msg.fd, [0, 1]);
    if (msg.fb) msg.fb = cols(msg.fb, [0]);
    if (msg.xs) { const x = msg.xs, o = msg.xs = {}; if (x.n) o.n = cols(x.n, [0]); if (x.c) o.c = cols(x.c, [0]); if (x.h) o.h = cols(x.h, [0]); if (x.e) o.e = cols(x.e, [0, 1]); if (x.p) o.p = cols(x.p, [0]); }      // V0.36：釘、Close、固定、刪除的進度、第二階段
    if (this.casino) this.casino.pit.cheat.knack.mask(p, msg, m);      // V0.57：賭場的會員卡、座位
  };
  // 給自己的欄位
  P.skinMe = function (p, me, now) {
    if (p.chr.guise && this.mode.skills !== false) {
      const s = p.skin, cd = Math.max(0, r2(p.ccd[p.chr.guise.cdUid] - now));
      me.wr = s ? [p.wr ? 2 : (p.don ? 3 : 1), p.wr ? Math.max(0, r2(p.wr.until - now)) : (p.don ? Math.max(0, r2(p.don.until - now)) : r1(s.left)), s.ch, s.name, cd] : [0, 0, -1, '', cd];
    }
    if (p.charm && p.charm.flee) me.fl = Math.max(0, r2(p.charm.until - now));
  };

  // ------------------------------------------------------------------ 主動技能
  P.startSkinSkill = function (p, slot, k, now, ev) {
    return k.kind === 'mimic' ? this.startMimic(p, slot, k, now) : this.startShed(p, slot, k, now, ev);
  };
  // 假槍聲用哪一把：自己穿著的皮 > 場上別人帶著的槍（隨機一把）> 夜宴。瞄準地圖用的魔彈不算（它的槍聲全場都聽得到、只有法陣才射得出去）
  P.mimicGun = function (p) {
    const ok = i => { const w = WEAPONS[i]; return !!w && w.type === 'gun' && !w.circle; };
    if (p.skin && ok(p.skin.w)) return p.skin.w;
    const pool = [];
    for (const q of this.players.values()) {
      if (q === p || q.zb || q.gone) continue;
      for (const i of q.slots || [q.w]) if (ok(i) && pool.indexOf(i) < 0) pool.push(i);
    }
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : weaponConfig.index.nightfeast;
  };
  P.startMimic = function (p, slot, k, now) {
    const map = this.map, at = this.aimSpot(p, k.range);
    const s = map.circleBlocked(at.x, at.y, PR) ? this.freeSpot(at.x, at.y) : at;
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    // 假的人往哪裡走：先試背對自己的方向（帶一點隨機），被牆擋住再往兩邊試，最後才是朝自己走；都走不完就挑走得最遠的那一條（停在牆邊）
    let best = { x: s.x, y: s.y, d: 0 };
    const a0 = Math.atan2(s.y - p.y, s.x - p.x) + (Math.random() - 0.5) * 1.2, flip = Math.random() < 0.5 ? 1 : -1, len = k.steps * k.stepSpeed;
    for (let i = 0; i < 8; i++) {
      const an = a0 + ((i + 1) >> 1) * (i & 1 ? flip : -flip) * Math.PI / 4;
      let x = s.x, y = s.y, d = 0;
      while (d < len) {
        const o = map.moveCircle(x, y, Math.cos(an) * 4, Math.sin(an) * 4, PR);
        if ((o.x - x) * Math.cos(an) + (o.y - y) * Math.sin(an) < 3) break;
        x = o.x; y = o.y; d += 4;
      }
      if (d > best.d) best = { x, y, d };
      if (d >= len) break;
    }
    const gun = this.mimicGun(p), every = Math.max(0.12, WEAPONS[gun].cooldown), shots = k.shots > 0 ? (every < 0.2 ? k.shots + 3 : k.shots) : 0;
    this.events.push(['mi', 0, r1(s.x), r1(s.y), r1(best.x), r1(best.y), r2(best.d / k.stepSpeed), gun, shots, r2(every), r2(k.gap)]);
    this.events.push(['wr', p.id, 7, r1(s.x), r1(s.y)]);
    this.decoys.push({ id: this.decoyN = (this.decoyN || 0) + 1, x: best.x, y: best.y, r: k.lure, until: now + DECOY_LIFE, o: p.id });
    if (this.decoys.length > 24) this.decoys.shift();
    return true;
  };
  P.startShed = function (p, slot, k, now, ev) {
    if (!p.skin) { ev(0, 1); return true; }              // 沒有皮：不發動、不進冷卻
    const wore = p.wr ? 1 : 0;
    this.exposeSkin(p, WHY.SHED); p.skin = null;
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    p.reloadEnd = 0;
    const e = ev(1, 0);
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || this.distTo(q, p.x, p.y) > k.radius + this.bodyR(q)) continue;
      if (this.applyFlee(q, p, k.fear, k.fleeSpeed, now)) n++;
    }
    e[3] = n;
    e.push(r1(p.x), r1(p.y), Math.round(k.radius), wore);
    if (k.heal > 0 && this.canHeal(p)) this.heal(p, k.heal);
    return true;
  };
  // 恐懼：不能操作、往反方向逃。條件、「不屈」的減半和魅惑一樣；結束後沒有免疫時間（撕皮的冷卻比恐懼長得多）
  P.applyFlee = function (v, a, t, speed, now) {
    if (a === v || !this.charmable(v, now)) return false;
    const rs = v.chr.resist;
    t *= rs ? rs.stun : 1;
    if (!(t > 0)) return false;
    v.charm = { until: now + t, by: a.id, bysid: a.sid, leech: 0, acc: 0, speed, stop: 0, immune: 0, flee: true, fx: a.x, fy: a.y };
    this.interrupt(v, now);
    if (v.ride) this.dismount(v, now, 3);
    v.swing = null; v.blocking = false; v.kPressT[0] = v.kPressT[1] = v.kPressT[2] = -1; v.firePressT = -1;
    this.events.push(['fle', v.id, r2(t), a.id]);
    return true;
  };

  // 電腦對手的記性（bots.js 的 suspect）；喪屍、Boss 的小怪、召喚物看到 q.wr 就跳過，不會來追（Boss 本人不吃這一套）
  P.tickDecoys = function (now) { if (this.decoys.length) this.decoys = this.decoys.filter(d => now < d.until); };

  // ------------------------------------------------------------------ 測試指令
  P.debugSkin = function (p, d) {
    const now = this.time;
    if (d.cmd === 'flee') {
      const a = this.byId.get(d.by) || { id: 0, sid: '', x: p.x - 10, y: p.y };
      if (d.t > 0) this.applyFlee(p, a, d.t, Number.isFinite(d.speed) ? d.speed : 0.9, now); else if (p.charm) this.endCharm(p, now);
      return;
    }
    if (d.clear) { if (p.wr) this.skinOff(p, WHY.TIME); p.don = null; p.skin = null; }
    const v = this.byId.get(d.of), c = CHARS.has(d.c) ? CHARS.get(d.c) : null;
    if (v || c) {
      if (p.wr) this.skinOff(p, WHY.TIME);
      const W0 = c && c.weapon ? weaponConfig.index[c.weapon] : 0;
      p.skin = v ? this.peel(p, v) : { id: 1, name: String(d.name || c.name), ch: c.idx, w: W0, bits: 0, lx: 0, maxHp: c.stats.hp, hitR: c.stats.hitR, mult: c.stats.speed / p.chr.stats.speed, foe: c.npc ? 1 : 0, left: p.chr.guise ? p.chr.guise.duration : 20 };
      if (p.skin && d.id) p.skin.id = d.id;
    }
    if (Number.isFinite(d.left)) { if (p.wr) p.wr.until = now + d.left; else if (p.skin) p.skin.left = d.left; }
    if (d.wear === 1 && p.skin && !p.wr) this.wearSkin(p, now);
    if (d.wear === 0 && p.wr) this.skinOff(p, -1);
  };
  P.debugSkinState = function (p) {
    const now = this.time;
    return {
      skin: p.skin ? { id: p.skin.id, name: p.skin.name, ch: p.skin.ch, w: p.skin.w, bits: p.skin.bits, lx: p.skin.lx, maxHp: p.skin.maxHp, left: p.skin.left } : null,
      wr: p.wr ? { alias: p.wr.alias, left: p.wr.until - now } : null, don: p.don ? p.don.until - now : 0, top: Math.max(0, p.topUntil - now), flee: !!(p.charm && p.charm.flee), decoys: this.decoys.length
    };
  };
}

module.exports = { install, SKIN_KINDS, WHY, EV };
