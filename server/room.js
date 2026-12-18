'use strict';
/*
 * PIXEL ARENA - 房間與戰鬥模擬（伺服器權威）
 *
 * 客戶端只送「我按了哪些鍵、瞄準哪個角度」。位置、生命、護甲、彈藥、冷卻、
 * 射擊與近戰命中、技能判定、控制時間、暴擊、連擊、傷害、死亡、重生、
 * 投擲物、物品拾取、比賽結算全部在這裡算。
 *
 * V0.2 在 V0.1 的基礎上加了：拳頭與三個拳頭技能、暴擊／連擊／連段／受擊硬直、
 * Loadout 與裝備、投擲物、地面物品、五種模式與比賽流程、多地圖、
 * 延遲補償、斷線保留戰績、事件距離節流。V0.1 的規則全部保留。
 *
 * V0.4：角色系統（shared/characters.js）。角色決定生命上限、移動速度、體力，以及一個按 V 施放的專屬技能；
 * 角色技能和武器技能（Q / E / C）分開計算冷卻、互相疊加。全員——處刑！可以提早放開、蓄力可以按右鍵取消。
 *
 * V0.5：角色被動（shared/characters.js 的 passive）。目前一種：'bloodfeast'（吸血鬼的「血之歡喜」）——
 * 造成傷害累積層數、層數到門檻有增益、太久沒造成傷害有減益；以及消耗層數的角色技能 'bloodnight'（永恆血夜）。
 *
 * V0.6：角色「溫迪戈」用到的三樣通用機制——resist（不屈：擊退、暈眩、硬直打折）、devour（食人巫術：擊殺回血、殺夠多人生命上限提高）、
 * 角色技能 'hurl'（毀滅之戟：蓄力後擲出專屬武器，穿透、落地衝擊、留下寒氣、自己飛回來）。舉盾可以設成完全免疫（武器資料的 brace* = 0）。
 */
const CFG = require('../shared/config.js');
const { WEAPONS, SKILLS, THROWABLES, ACT, FIST_SKILL_BASE, moveMods, skillsFor, execAt, Loadout, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const MAPS = require('../shared/maps.js');
const MODES = require('../shared/modes.js');

const IN = CFG.IN, FL = CFG.FL, DT = CFG.DT, IT = CFG.ITEMS;
const WIDX = weaponConfig.index, FISTS = weaponConfig.fists, THROW_IDS = weaponConfig.throwIds;
const D2R = Math.PI / 180;
const SKILL_IDS = weaponConfig.skillIds, CHARGE_ACT = weaponConfig.chargeAct, FIST_DEFAULT = weaponConfig.fistDefault;
const NO_SKILLS = [null, null, null];
const CHAR_W = weaponConfig.charSkillW;   // 角色專屬技能造成的傷害與擊殺用這個武器代號
const FOG_W = weaponConfig.deathFogW;     // 角色死亡效果（黑霧）造成的傷害與擊殺用這個武器代號
const STARVE_W = weaponConfig.starveW;    // 角色被動的減益把自己扣到死用這個武器代號
const AIM_D_MAX = 2000;          // 輸入第 4 個數字（準心離自己多遠，像素）的上限
const INPUT_QUEUE_MAX = 8;       // 每位玩家最多暫存幾筆還沒處理的輸入
const QUEUE_TRIM = 4;            // 處理完還剩超過這麼多筆，就把多的丟掉（只留 QUEUE_KEEP 筆）
const QUEUE_KEEP = 2;
const EPS = 1e-4;                // 冷卻時間比較用的容許誤差（避免浮點誤差讓射速慢一個 tick）
const CREDIT_MAX = 4;            // 一次最多補跑幾步（吸收網路抖動，但長期速度不會超過 1 步/tick）
const SWAP_DELAY = 0.3;          // 換武器後多久才能攻擊
const FIRE_BUFFER = 0.15;        // 半自動武器的按鍵緩衝
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const KIND = { weapon: 1, ammo: 2, med: 3, armor: 4, 'throw': 5 };
// 下一次可以出手的時間。伺服器每 1/30 秒才看一次，冷卻如果不是 tick 的整數倍（例如衝鋒槍 0.07 秒），
// 直接用「現在 + 冷卻」會每次都被進位到下一個 tick，實際射速就比設定值慢。
// 所以連續出手時從「上一次本來可以出手的時間」往後排，長期平均射速就等於設定值；中間停過手則從現在算起。
function nextAttackAt(prev, now, cooldown) {
  return ((now - prev < DT) ? prev : now - EPS) + cooldown;
}
const HN = 16;                   // 每位玩家保留幾個 tick 的位置紀錄（延遲補償用）
const DASH_STEP = 4;             // 超速衝刺的碰撞檢查間距（像素）
const STATE = { WAITING: 0, PLAYING: 1, ENDED: 2 };

function normAngle(a) {
  a = a % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2; else if (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function angDiff(a, b) { return normAngle(a - b); }
function r1(v) { return Math.round(v * 10) / 10; }
function r2(v) { return Math.round(v * 100) / 100; }
function zeroCd() { const o = {}; for (const id of SKILL_IDS) o[id] = 0; return o; }   // 各技能下次可用的時間

class Room {
  /*
   * opts:
   *   maxPlayers  每房人數上限
   *   testHooks   是否開放測試指令（只有 PA_TEST_HOOKS=1 才會是 true）
   *   mode        模式 id（shared/modes.js）
   *   map         指定地圖 id；不指定就從第一張開始、每場結束換下一張
   *   legacy      測試用的 V0.1 相容房：所有武器都能切換、沒有比賽時限（只有 testHooks 開啟時才可能出現）
   *   critMode    'normal' | 'off' | 'always'（測試用）
   *   hooks       { onStats(delta), onMatchEnd(summary) }  由 index.js 接到資料庫
   */
  constructor(id, opts) {
    opts = opts || {};
    this.id = id;
    this.maxPlayers = opts.maxPlayers || 16;
    this.testHooks = !!opts.testHooks;
    this.legacy = !!opts.legacy && this.testHooks;
    this.mode = MODES.get(opts.mode) || MODES.get('ffa');
    this.fixedMap = !!opts.map;
    this.map = MAPS.get(opts.map || MAPS.order[0]);
    this.critMode = opts.critMode || 'normal';
    this.hooks = opts.hooks || {};
    this.limits = !this.legacy;        // 是否啟用時限、擊殺上限與結算
    this.resumeWindow = Number.isFinite(opts.resumeWindow) ? opts.resumeWindow : CFG.RESUME_WINDOW;
    this.pickups = this.legacy ? false : this.mode.pickups;   // 地面物品規則（V0.1 相容房沒有地面物品）
    this.timeLimit = this.mode.timeLimit;
    this.scoreLimit = this.mode.scoreLimit;
    this.intermission = this.mode.intermission;

    this.players = new Map();          // socket.id -> player（斷線保留中的玩家仍用舊的 socket.id）
    this.byId = new Map();             // 房內編號 -> player
    this.freeIds = [];
    for (let i = this.maxPlayers; i >= 1; i--) this.freeIds.push(i);
    this.tick = 0;
    this.time = 0;
    this.bullets = [];
    this.grenades = [];
    this.smokes = [];
    this.collapses = [];               // 角色技能「坍縮」：已經放出去、還沒結算的 { x, y, r, at, o, osid, k }
    this.fogs = [];                    // 角色死亡留下的霧 { x, y, r, until, next, tick, dps, acc, o, osid, ch }
    this.spears = [];                  // 角色技能「投擲」：飛行中、插在地上、飛回來的武器（見 throwSpear）
    this.frosts = [];                  // 落地留下的寒氣 { x, y, r, until, slow, o, osid, stuck(武器還插在這裡) }
    this.nextSpear = 1; this.anyChill = false;
    this.events = [];
    this.nextBulletId = 1;
    this.nextGid = 1;
    this.rosterDirty = true;
    this.createdAt = Date.now();
    this.match = { state: STATE.WAITING, startedAt: 0, endsAt: 0, nextAt: 0, round: 1 };
    this.endReq = null;
    this.lastResult = null;
    this.fxVer = 1;                    // 煙霧清單的版本（有變才重送）
    this.itVer = 1;                    // 物品清單的版本
    this.poolIdx = 0; this.throwIdx = 0;
    this.setupMap();
  }

  get size() { return this.players.size; }
  get full() { return this.players.size >= this.maxPlayers; }
  get liveCount() { let n = 0; for (const p of this.players.values()) if (!p.gone) n++; return n; }

  // ------------------------------------------------------------------ 地圖與物品
  setupMap() {
    const map = this.map;
    this.supplyAt = map.supplies.map(() => 0);   // 補給箱下次可用的時間（0 = 現在可用）
    this.items = new Map();                      // id -> 物品
    this.points = [];                            // 固定刷新點
    this.nextItemId = 100;                       // 掉落物的編號從 100 起跳，固定點用 1..N
    const pk = this.pickups;
    map.items.forEach((d, i) => {
      if (pk === false) return;
      if (pk === 'support' && d.kind !== 'med' && d.kind !== 'ammo') return;
      if (pk === 'melee' && (d.kind === 'ammo' || d.kind === 'throw')) return;
      if (d.kind === 'throw' && this.mode.throwables === false) return;
      const pt = { id: i + 1, x: d.x, y: d.y, kind: d.kind, sub: d.sub, respawnAt: 0 };
      this.points.push(pt);
      this.spawnPoint(pt);
    });
    this.itVer++;
  }

  // 在固定刷新點放一個物品
  spawnPoint(pt) {
    let sub = 0, mag = 0, res = 0;
    if (pt.kind === 'weapon') {
      let id = pt.sub;
      for (let n = 0; n < IT.weaponPool.length && !id; n++) {
        const c = IT.weaponPool[this.poolIdx++ % IT.weaponPool.length];
        if (this.mode.guns === false && WEAPONS[WIDX[c]].type === 'gun') continue;
        if (this.pickups === 'melee' && WEAPONS[WIDX[c]].type !== 'melee') continue;
        id = c;
      }
      if (!id || WIDX[id] === undefined) return;
      sub = WIDX[id];
      const w = WEAPONS[sub];
      if (w.type === 'gun') { mag = w.mag; res = w.reserve; }
    } else if (pt.kind === 'throw') {
      const tid = pt.sub || THROW_IDS[this.throwIdx++ % THROW_IDS.length];
      sub = THROWABLES[tid] ? THROWABLES[tid].code : 1;
    }
    this.items.set(pt.id, { id: pt.id, x: pt.x, y: pt.y, kind: KIND[pt.kind], sub, mag, res, pt, until: 0 });
    this.itVer++;
  }

  // 在地上放一個掉落物（死亡掉落、換下來的武器）
  dropItem(x, y, kind, sub, mag, res) {
    let drops = 0, oldest = null;
    for (const it of this.items.values()) if (!it.pt) { drops++; if (!oldest || it.until < oldest.until) oldest = it; }
    if (drops >= IT.dropMax && oldest) this.items.delete(oldest.id);
    const ang = Math.random() * Math.PI * 2;
    const o = this.map.moveCircle(x, y, Math.cos(ang) * 7, Math.sin(ang) * 7, 3);
    const id = this.nextItemId++;
    if (this.nextItemId > 60000) this.nextItemId = 100;
    this.items.set(id, { id, x: r1(o.x), y: r1(o.y), kind, sub, mag: mag || 0, res: res || 0, pt: null, until: this.time + CFG.DROP_LIFETIME });
    this.itVer++;
    return id;
  }

  removeItem(it) {
    this.items.delete(it.id);
    if (it.pt) it.pt.respawnAt = this.time + IT[it.pt.kind].respawn;
    this.itVer++;
  }

  updateItems(now) {
    for (const pt of this.points) {
      if (pt.respawnAt && now >= pt.respawnAt && !this.items.has(pt.id)) { pt.respawnAt = 0; this.spawnPoint(pt); }
    }
    for (const it of this.items.values()) {
      if (!it.pt && now >= it.until) { this.items.delete(it.id); this.itVer++; }
    }
  }

  itemList() {
    const out = [];
    for (const it of this.items.values()) out.push([it.id, it.x, it.y, it.kind, it.sub]);
    return out;
  }

  // ------------------------------------------------------------------ 玩家進出
  /*
   * o: { loadout: 已經整理過的配置（null = 測試相容房的自由軍火；測試用角色能不能帶進場由呼叫的人先把關，這裡不再擋）, pid: 資料庫的玩家編號或 null, rk: 斷線重連用的金鑰 }
   */
  addPlayer(socket, name, o) {
    if (this.full) return null;
    o = o || {};
    const id = this.freeIds.pop();
    const free = this.legacy && !o.loadout;
    const p = {
      id, sid: socket.id, socket, name, pid: o.pid || null, rk: o.rk || null,
      gone: false, goneUntil: 0,
      x: 0, y: 0, aim: 0, bits: 0,
      hp: CFG.MAX_HP, alive: false, respawnAt: 0, invulnUntil: 0,
      st: CFG.STAMINA_MAX, ex: 0, moving: false, sprinting: false,
      w: 5,                                     // 自由軍火預設拿手槍（V0.1 行為）；有配置的玩家在 equip() 會換成主武器
      ammo: WEAPONS.map(w => (w.type === 'gun' ? { mag: w.mag, res: w.reserve } : null)),
      nextFire: WEAPONS.map(() => 0), swapUntil: 0, reloadEnd: 0,
      firePressT: -1, lastDry: 0,
      swing: null, blocking: false,
      aimD: 0,                  // 準心離自己多遠（像素；全員——處刑！的落點用）
      sk: 0, skId: null, skSlot: -1, skT: 0,    // sk: 0 = 沒事, 1 = 按住蓄力中（skId 是哪一招、skSlot 是哪個鍵）
      cd: zeroCd(),             // 各技能下次可用的時間（伺服器計時）。記在玩家身上，換武器不會重置。
      air: null,                // 全員——處刑！滯空中 { x0, y0, x1, y1, t0, dur }
      landUntil: 0,             // 落地硬直到什麼時候
      focus: null,              // 瞄準眉心開啟中 { until }
      kPressT: [-1, -1, -1], thrPressT: -1, thrNext: 0,
      altPressT: -1,            // 右鍵按下的時間（蓄力中按右鍵 = 取消）
      // 角色（V0.4）：chr 是 shared/characters.js 的角色資料；ccd 是角色技能下次可用的時間（跟武器技能的冷卻分開）
      chr: CHARS.get(null), maxHp: CFG.MAX_HP, ccd: 0, cPressT: -1,
      buff: null,               // 角色技能的強化 { until, moveMult, taken, dealt }
      regen: null,              // 角色技能的持續回復 { left, rate, acc, until }
      chold: null,              // 按住角色技能瞄準中 { t0 }（kind: 'collapse'）
      // 角色被動（V0.5）：bf 是「血之歡喜」的狀態（見 newFeast），pm 是目前生效的增益、減益加總（CHARS.passiveMods），沒有被動的角色兩個都是 null
      bf: null, pm: null,
      bn: null,                 // 永恆血夜施放中 { until, next, acc, n }
      // V0.6（溫迪戈）：hw 角色技能蓄力中 { t0 }（kind: 'hurl'）、thrown 專屬武器擲出去了還沒回來、
      // dk 這一條命殺了幾個人、gorged 已經拿到「殺夠多人」的生命上限加成、eat 正在進食 { left, rate, acc, until }、chill 站在別人的寒氣裡的移動速度倍率（1 = 沒有）
      hw: null, thrown: false, dk: 0, gorged: false, eat: null, chill: 1,
      fcd: 0, fPressT: -1,      // 角色的飛行（紅翼蝠王，V0.5.4）：下次可以飛的時間、空白鍵按下的時間
      lz: 0,                    // 吸血的零頭（被動的 leech + 武器的 leech）
      stunUntil: 0, flinchUntil: 0, lockUntil: 0, flashUntil: 0, kvx: 0, kvy: 0,
      fs: null,                 // 正在施放的抓取技能 { id, cfg, target, t0, n, aim }
      grabbedBy: 0,             // 被誰壓制（房內編號）
      grabImmuneUntil: 0,
      dash: null,               // 超速衝刺 { ang, left }
      free, lo: free ? null : Loadout.normalize(o.loadout, { testChars: true }), eq: Loadout.equipMods(null),
      fk: FIST_DEFAULT.slice(), slots: null, picked: {}, armor: 0, thr: { id: null, n: 0 },   // fk: 為拳頭選的三個技能
      combo: 0, comboAt: 0, comboShot: 0, shotSeq: 0, streak: 0,
      chainStep: -1, chainAt: 0, chainW: -1,
      bloom: 0, bloomAt: 0,
      gg: 0,                    // 武器輪替模式：目前在序列的第幾把
      kills: 0, deaths: 0, lastKillAt: 0,
      acc: null,                // 還沒寫進資料庫的統計增量
      rtt: null, lagOverride: null,
      hx: new Float32Array(HN), hy: new Float32Array(HN), hFrom: 0,
      queue: [], credit: 1, ack: 0, lastSeq: 0, idleTicks: 0,
      itVer: 0, fxVer: 0,
      joinedAt: this.time
    };
    this.resetAcc(p);
    this.players.set(socket.id, p);
    this.byId.set(id, p);
    this.spawn(p);
    this.rosterDirty = true;
    return p;
  }

  resetAcc(p) { p.acc = { kills: 0, deaths: 0, best: 0, since: this.time, wk: {}, wu: {} }; }

  // 把累積的統計交給外面（資料庫）。match: 這次是否算打完一場；win: 是否獲勝
  flushStats(p, match, win) {
    const a = p.acc;
    const delta = {
      pid: p.pid, name: p.name, mode: this.mode.id,
      kills: a.kills, deaths: a.deaths, bestStreak: a.best,
      seconds: Math.max(0, Math.round(this.time - a.since)),
      weaponKills: a.wk, weaponUses: a.wu,
      match: match ? 1 : 0, win: win ? 1 : 0
    };
    this.resetAcc(p);
    if (p.gone) p.acc.since = Infinity;        // 斷線期間不算遊玩時間
    if (p.pid && this.hooks.onStats) {
      try { this.hooks.onStats(delta); } catch (e) { /* 統計寫入失敗不能影響對戰 */ }
    }
    return delta;
  }

  // 玩家主動離開或保留時間到：完全移除
  removePlayer(sid) {
    const p = this.players.get(sid);
    if (!p) return;
    this.releaseAll(p);
    if (!p.gone) this.flushStats(p, false, false);
    this.players.delete(sid);
    this.byId.delete(p.id);
    this.freeIds.push(p.id);
    this.events.push(['left', p.id]);
    this.rosterDirty = true;
  }

  // 連線中斷：角色離場，但名額與戰績保留 RESUME_WINDOW 秒，重新連上可以接回來
  detachPlayer(sid) {
    const p = this.players.get(sid);
    if (!p || p.gone) return;
    this.releaseAll(p);
    this.flushStats(p, false, false);
    p.gone = true; p.socket = null; p.goneUntil = this.time + this.resumeWindow;
    p.acc.since = Infinity;
    p.alive = false; p.respawnAt = Infinity; p.queue = []; p.bits = 0; p.moving = false; p.sprinting = false;
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.sk = 0; p.focus = null; p.chold = null; p.bn = null; p.hw = null; p.eat = null; p.chill = 1;
    this.events.push(['gone', p.id]);
    this.rosterDirty = true;
  }

  resumePlayer(rk, socket) {
    if (typeof rk !== 'string' || !rk) return null;
    for (const p of this.players.values()) {
      if (!p.gone || p.rk !== rk) continue;
      this.players.delete(p.sid);
      p.sid = socket.id; p.socket = socket; p.gone = false; p.goneUntil = 0;
      this.players.set(socket.id, p);
      p.queue = []; p.lastSeq = 0; p.ack = 0; p.credit = 1; p.idleTicks = 0; p.bits = 0;
      p.itVer = 0; p.fxVer = 0; p.rtt = null;
      p.acc.since = this.time;
      p.respawnAt = this.time;
      if (this.match.state !== STATE.ENDED) this.spawn(p);
      this.events.push(['back', p.id]);
      this.rosterDirty = true;
      return p;
    }
    return null;
  }

  // 放開這位玩家正在進行的抓取（不論他是施放者還是被壓制的人）
  releaseAll(p) {
    if (p.fs) this.endGrab(p, 2);
    if (p.grabbedBy) { const a = this.byId.get(p.grabbedBy); if (a && a.fs) this.endGrab(a, 1); p.grabbedBy = 0; }
    p.dash = null; p.air = null;
  }

  // ------------------------------------------------------------------ 來自客戶端的訊息（全部先驗證；回傳 false 代表封包格式不合法）
  onInput(p, data) {
    // [序號, 按鍵, 瞄準角度] 或 [序號, 按鍵, 瞄準角度, 準心距離]（第 4 個數字 V0.3 才有，舊客戶端不送也可以）
    if (!Array.isArray(data) || (data.length !== 3 && data.length !== 4)) return false;
    const seq = data[0], bits = data[1], aim = data[2], dist = data.length === 4 ? data[3] : 0;
    if (!Number.isInteger(seq) || !Number.isInteger(bits) || typeof aim !== 'number' || !Number.isFinite(aim)) return false;
    if (!Number.isInteger(dist) || dist < 0 || dist > AIM_D_MAX) return false;
    if (bits < 0 || bits > CFG.IN_MAX) return false;
    if (seq <= p.lastSeq || seq > p.lastSeq + 100000) return true;   // 序號必須遞增（重送或亂序的舊封包直接忽略）
    p.lastSeq = seq;
    p.queue.push([seq, bits, normAngle(aim), dist]);
    if (p.queue.length > INPUT_QUEUE_MAX) this.skipInput(p, p.queue.shift());      // 塞太多就丟掉最舊的：加速外掛沒有用
    return true;
  }

  busy(p) { return p.sk !== 0 || !!p.fs || !!p.dash || !!p.grabbedBy || !!p.air || !!p.chold || !!p.hw || this.time < p.landUntil; }

  // 手上這把武器現在的技能列 [Q, E, C]：技能跟著武器走，撿來的武器也帶著自己的技能
  kOf(p) { return this.mode.skills === false ? NO_SKILLS : skillsFor(p.w, p.fk); }

  // 這位玩家正在做的動作代號（見 shared/weapons.js 的 ACT）
  actOf(p, now) {
    if (p.air) return p.air.fly ? ACT.BAT : ACT.AIR;
    if (now < p.landUntil) return ACT.LAND;
    if (p.sk === 1) return CHARGE_ACT[p.skId] || 0;
    if (p.chold) return ACT.CHAR_HOLD;
    if (p.hw) return ACT.CHAR_WIND;
    if (p.bn) return ACT.CHAR_CAST;
    if (p.dash) return p.dash.id === 'dragon' ? ACT.DRAGON : ACT.RUSH;
    if (p.fs) return p.fs.id === 'barrage' ? ACT.BARRAGE : (p.fs.id === 'pound' ? ACT.POUND : ACT.FLAY);
    if (p.focus) return ACT.FOCUS;
    return ACT.NONE;
  }

  canCarry(p, idx) {
    const w = WEAPONS[idx];
    if (!w || (w.type !== 'gun' && w.type !== 'melee')) return false;
    if (this.mode.guns === false && w.type === 'gun') return false;
    // 角色專屬武器只有那個角色能拿；有專屬武器的角色也只能拿那一把
    const own = p.chr.weapon || null;
    if (w.charOnly ? (w.id !== own && w.id !== p.chr.extraWeapon) : !!own) return false;      // extraWeapon：多帶的那一把也只有這個角色能拿
    return p.slots ? p.slots.indexOf(idx) >= 0 : true;
  }

  onSwitch(p, idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= WEAPONS.length) return false;
    if (!this.canCarry(p, idx)) return true;                    // 不在目前配置裡的武器：忽略
    if (idx === p.w) return true;
    if (this.busy(p)) return true;                              // 技能進行中或被壓制時不能換武器
    this.setWeapon(p, idx);
    return true;
  }

  setWeapon(p, idx) {
    if (p.focus) this.endFocus(p, 0);                           // 瞄準眉心跟著狙擊步槍：槍一離手就關掉
    p.w = idx;
    p.reloadEnd = 0; p.swing = null; p.blocking = false; p.firePressT = -1;
    p.chainStep = -1;
    p.swapUntil = this.time + SWAP_DELAY;
    this.events.push(['w', p.id, idx]);
  }

  onReload(p) {
    if (!p.alive || this.busy(p) || this.time < p.stunUntil) return;
    this.startReload(p);
  }

  onUse(p) {
    if (!p.alive || this.time < p.stunUntil || this.busy(p) || this.match.state === STATE.ENDED) return;
    const map = this.map;
    // 1) 補給箱（V0.1）優先
    let best = -1, bestD = CFG.SUPPLY_RADIUS * CFG.SUPPLY_RADIUS;
    for (let i = 0; i < map.supplies.length; i++) {
      if (this.time < this.supplyAt[i]) continue;
      const s = map.supplies[i], dx = s.x - p.x, dy = s.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 <= bestD) { bestD = d2; best = i; }
    }
    if (best >= 0) {
      this.supplyAt[best] = this.time + CFG.SUPPLY_RESPAWN;
      p.hp = Math.min(p.maxHp, p.hp + CFG.SUPPLY_HEAL);
      for (let i = 0; i < WEAPONS.length; i++) if (p.ammo[i]) p.ammo[i].res = this.resCap(p, i);
      this.events.push(['pick', p.id, best]);
      return;
    }
    // 2) 地面武器
    let item = null; bestD = CFG.WEAPON_PICK_RADIUS * CFG.WEAPON_PICK_RADIUS;
    for (const it of this.items.values()) {
      if (it.kind !== KIND.weapon) continue;
      const dx = it.x - p.x, dy = it.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 <= bestD) { bestD = d2; item = it; }
    }
    if (item) this.pickWeapon(p, item);
  }

  resCap(p, i) { return Math.round(WEAPONS[i].reserve * p.eq.reserveMult); }

  /*
   * 撿地面武器：換掉同類型（槍換槍、近戰換近戰）的那一格，舊的丟在地上。
   * 同一個物品只會被一個人拿到：這裡是單執行緒依序處理，拿走就從清單刪掉。
   */
  pickWeapon(p, it) {
    const idx = it.sub, w = WEAPONS[idx];
    if (!this.items.has(it.id) || !w) return false;
    if (this.mode.sequence) return false;                       // 武器輪替：武器由模式決定
    if (p.chr.weapon || w.charOnly) return false;               // 只能用專屬武器的角色不能撿；專屬武器也不會被別人撿走
    if (this.mode.guns === false && w.type === 'gun') return false;
    if (!p.slots) {                                             // 測試相容房：直接拿在手上
      if (p.ammo[idx]) { p.ammo[idx].mag = it.mag; p.ammo[idx].res = Math.min(this.resCap(p, idx), it.res); }
      if (p.w !== idx) this.setWeapon(p, idx);
    } else {
      let si = p.slots.indexOf(idx);
      if (si >= 0) {                                            // 已經有同一把：只拿彈藥
        const a = p.ammo[idx];
        if (!a) return false;
        const cap = this.resCap(p, idx);
        if (a.res >= cap) return false;
        a.res = Math.min(cap, a.res + it.mag + it.res);
      } else {
        // 角色專屬的那一格（例如吸血鬼的利爪）不會被撿來的武器換掉
        si = WEAPONS[p.w].type === w.type && !WEAPONS[p.w].charOnly ? p.slots.indexOf(p.w) : p.slots.findIndex(i => WEAPONS[i].type === w.type && !WEAPONS[i].charOnly);
        if (si < 0) return false;
        const old = p.slots[si];
        if (old !== FISTS) {
          const oa = p.ammo[old];
          this.dropItem(p.x, p.y, KIND.weapon, old, oa ? oa.mag : 0, oa ? oa.res : 0);
        }
        delete p.picked[old];
        p.slots[si] = idx; p.picked[idx] = true;
        if (p.ammo[idx]) { p.ammo[idx].mag = it.mag; p.ammo[idx].res = Math.min(this.resCap(p, idx), it.res); }
        p.nextFire[idx] = 0;
        if (p.w === old) this.setWeapon(p, idx);
      }
    }
    this.removeItem(it);
    this.events.push(['got', p.id, KIND.weapon, idx, it.id]);
    return true;
  }

  // 走過去自動撿：急救包、彈藥、護甲、投擲物。回傳是否真的拿了。
  takeItem(p, it) {
    if (!this.items.has(it.id)) return false;
    if (it.kind === KIND.med) {
      if (p.hp >= p.maxHp) return false;
      p.hp = Math.min(p.maxHp, p.hp + IT.med.heal);
    } else if (it.kind === KIND.ammo) {
      let any = false;
      const guns = p.slots ? p.slots : [p.w];
      for (const i of guns) {
        const a = p.ammo[i]; if (!a) continue;
        const cap = this.resCap(p, i);
        if (a.res < cap) { a.res = Math.min(cap, a.res + Math.ceil(WEAPONS[i].reserve * IT.ammo.frac)); any = true; }
      }
      if (!any) return false;
    } else if (it.kind === KIND.armor) {
      if (p.pm && p.pm.noArmor) return false;                    // 被動的減益「移除護甲」生效中：撿不了
      const cap = Math.round(Math.max(p.eq.armor, IT.armor.max) * (p.pm ? p.pm.armorMult : 1));
      if (p.armor >= cap) return false;
      p.armor = Math.min(cap, p.armor + IT.armor.amount);
    } else if (it.kind === KIND['throw']) {
      if (this.mode.throwables === false) return false;
      const tid = THROW_IDS[it.sub - 1], T = THROWABLES[tid];
      if (!T) return false;
      const max = T.count + p.eq.throwBonus;
      if (p.thr.id === tid) { if (p.thr.n >= max) return false; p.thr.n++; }
      else if (p.thr.n === 0) p.thr = { id: tid, n: 1 };
      else return false;
    } else return false;
    this.removeItem(it);
    this.events.push(['got', p.id, it.kind, it.sub, it.id]);
    return true;
  }

  // ------------------------------------------------------------------ 重生與配置
  pickSpawn(p) {
    const map = this.map;
    let best = map.spawns[0], bestScore = -Infinity;
    for (const s of map.spawns) {
      let minD = 1e9, seen = false;
      for (const q of this.players.values()) {
        if (q === p || !q.alive) continue;
        const d = Math.hypot(q.x - s.x, q.y - s.y);
        if (d < minD) minD = d;
        if (d < 420 && map.lineOfSight(s.x, s.y, q.x, q.y)) seen = true;   // 會直接暴露在別人視線內
      }
      let score = Math.min(minD, 520) + Math.random() * 60;
      if (seen) score -= 420;
      if (minD < 40) score -= 2000;
      if (score > bestScore) { bestScore = score; best = s; }
    }
    return best;
  }

  /*
   * 依照玩家的 Loadout 與目前模式的規則發裝備。伺服器是唯一的裁判：
   * 配置在加入時已經用 Loadout.normalize() 整理過，不可能超出欄位限制。
   */
  equip(p) {
    const mode = this.mode;
    // 角色：有配置的人看配置的 c；自由軍火（測試相容房）預設角色，測試指令可以指定 freeC
    const cid = p.free ? (p.freeC || CHARS.defaultId) : p.lo.c;
    p.chr = CHARS.get(cid);
    p.eq = Loadout.equipMods(p.free ? { c: cid } : p.lo);      // 裝備 × 角色數值（移動、體力、生命上限）
    p.maxHp = p.eq.maxHp;
    // 食人巫術的生命上限加成跟著這一條命走（中途被測試指令換成別的角色就沒了）
    if (p.gorged && p.chr.devour) p.maxHp += p.chr.devour.hpBonus; else p.gorged = false;
    if (!p.chr.devour) { p.dk = 0; p.eat = null; }
    if (!p.chr.skill || p.chr.skill.kind !== 'hurl') { p.hw = null; p.thrown = false; }
    let slots = null;
    const own = p.chr.weapon ? WIDX[p.chr.weapon] : undefined;
    if (own !== undefined) slots = [own];                       // 只能用專屬武器的角色：不管配置和模式，手上永遠只有這一把
    else if (mode.sequence) slots = [WIDX[mode.sequence[Math.min(p.gg, mode.sequence.length - 1)]]];
    else if (!p.free) {
      slots = [];
      if (mode.guns !== false) slots.push(WIDX[p.lo.p]);
      slots.push(WIDX[p.lo.s]);
      if (mode.guns === false && p.lo.s !== 'fists') slots.push(FISTS);     // 近戰競技：副手之外再給一雙拳頭
    }
    // 角色多帶的專屬武器（吸血鬼的利爪）：配置的武器照帶，這一把另外多一格。武器輪替由模式決定武器，不帶。
    const extra = p.chr.extraWeapon ? WIDX[p.chr.extraWeapon] : undefined;
    if (extra !== undefined && slots && own === undefined && !mode.sequence && slots.indexOf(extra) < 0) slots.push(extra);
    p.slots = slots;
    if (slots && slots.indexOf(p.w) < 0) p.w = slots[0];
    if (!slots && mode.guns === false && WEAPONS[p.w].type === 'gun') p.w = FISTS;
    p.picked = {};
    for (let i = 0; i < WEAPONS.length; i++) {
      if (p.ammo[i]) { p.ammo[i].mag = WEAPONS[i].mag; p.ammo[i].res = this.resCap(p, i); }
      p.nextFire[i] = 0;
    }
    p.fk = p.free ? (p.freeK || FIST_DEFAULT).slice() : p.lo.k.slice();     // 為拳頭選的三個技能（其他武器的技能是固定的）
    p.armor = p.eq.armor;
    const tid = p.free ? (p.freeT || 'frag') : p.lo.t;
    p.thr = (mode.throwables !== false && tid && THROWABLES[tid]) ? { id: tid, n: THROWABLES[tid].count + p.eq.throwBonus } : { id: null, n: 0 };
    // 角色被動：換成有被動的角色就開一份新的狀態；層數留著的情況（測試指令中途換配置）照目前的層數重新套一次效果
    const P = p.chr.passive;
    if (P && P.kind === 'bloodfeast') {
      if (!p.bf || p.bf.P !== P) { const old = p.bf ? p.bf.mask : 0; p.bf = this.newFeast(P); p.bf.mask = old; }
      this.syncFeast(p, true);
    } else {
      if (p.bf && p.bf.mask) this.events.push(['bf', p.id, 0, p.bf.mask]);
      p.bf = null; p.pm = null; p.bn = null;
    }
  }

  spawn(p) {
    const s = this.pickSpawn(p);
    p.x = s.x; p.y = s.y;
    p.alive = true;
    p.invulnUntil = this.time + CFG.SPAWN_INVULN;
    p.ex = 0;
    p.kvx = 0; p.kvy = 0; p.stunUntil = 0; p.flinchUntil = 0; p.lockUntil = 0; p.flashUntil = 0;
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.firePressT = -1;
    p.sk = 0; p.fs = null; p.grabbedBy = 0; p.grabImmuneUntil = 0; p.dash = null; p.air = null; p.landUntil = 0; p.focus = null;
    p.kPressT = [-1, -1, -1]; p.thrPressT = -1; p.cPressT = -1; p.altPressT = -1; p.fPressT = -1; p.lz = 0;
    p.buff = null; p.regen = null; p.chold = null; p.bn = null;
    p.hw = null; p.thrown = false; p.dk = 0; p.gorged = false; p.eat = null; p.chill = 1;      // 武器回到手上；食人巫術的擊殺數與加成從頭算
    if (p.bf) { p.bf.n = 0; p.bf.acc = 0; p.bf.stage = 0; p.bf.last = this.time; p.bf.dec = p.bf.rg = p.bf.dr = 0; }   // 被動的層數與飢餓計時從頭開始
    p.chainStep = -1; p.bloom = 0;
    p.hFrom = this.tick;                       // 位置紀錄從這一刻重新開始（不會被回溯到重生前的位置）
    this.equip(p);
    p.hp = p.maxHp; p.st = p.eq.stMax;         // 生命與體力上限看角色（equip 之後才知道）
    this.events.push(['spawn', p.id, Math.round(p.x), Math.round(p.y)]);
  }

  // ------------------------------------------------------------------ 延遲補償
  // 這位玩家開火或揮擊時，要把別人回溯幾個 tick（= 他畫面上看到的別人落後伺服器多久）
  rewindTicks(p) {
    const rtt = p.lagOverride !== null ? p.lagOverride : p.rtt;
    if (rtt === null) return 0;                // 沒有量到延遲（例如不回應 ping 的客戶端）就不回溯
    const s = Math.min(CFG.LAG_COMP_MAX, rtt / 1000 + CFG.INTERP_TICKS * DT);
    return Math.max(0, Math.round(s / DT));
  }

  // q 在某個 tick 的位置；超出紀錄範圍或紀錄被重置（重生、傳送）就用最接近的有效位置
  posAt(q, tick) {
    const t = Math.max(tick, this.tick - HN + 1, q.hFrom);
    if (t >= this.tick) return q;
    const i = t % HN;
    return { x: q.hx[i], y: q.hy[i] };
  }

  // ------------------------------------------------------------------ 每個 tick
  step() {
    this.tick++;
    this.time = this.tick * DT;
    const now = this.time;
    const frozen = this.match.state === STATE.ENDED;       // 結算畫面：所有人停止行動
    let expired = null;

    for (const p of this.players.values()) {
      if (p.gone) { if (now >= p.goneUntil) (expired || (expired = [])).push(p.sid); continue; }
      // 1) 消化輸入：每個 tick 得到 1 點額度，每筆輸入花 1 點並移動固定一步
      p.credit = Math.min(p.credit + 1, CREDIT_MAX);
      let n = 0;
      while (p.queue.length && p.credit >= 1 && n < 3) {
        if (frozen) this.skipInput(p, p.queue.shift()); else this.applyInput(p, p.queue.shift());
        p.credit -= 1; n++;
      }
      if (n === 0) {
        if (++p.idleTicks > 10) { p.bits = 0; p.moving = false; p.sprinting = false; }   // 斷線或卡住：放開所有按鍵
      } else p.idleTicks = 0;
      // 佇列積太多（客戶端時鐘偏快、網路一次送來一大包）：多的只承認、不移動。
      // 這樣操作延遲不會越積越長，也不可能靠多送輸入走得比較快；客戶端收到 ack 後會自己對回伺服器的位置。
      if (p.queue.length > QUEUE_TRIM) {
        while (p.queue.length > QUEUE_KEEP) this.skipInput(p, p.queue.shift());
      }
      if (frozen) continue;

      if (!p.alive) {
        if (now >= p.respawnAt) this.spawn(p);
        continue;
      }
      this.updatePlayer(p, now);
    }
    if (expired) for (const sid of expired) this.removePlayer(sid);

    if (!frozen) {
      this.updateBullets(now);
      this.updateGrenades(now);
      this.updateCollapses(now);
      this.updateFogs(now);
      this.updateSpears(now);
      this.updateFrosts(now);
      this.updateItems(now);
    }
    this.updateMatch(now);

    // 記下這個 tick 結束時每個人的位置（延遲補償用）
    const hi = this.tick % HN;
    for (const p of this.players.values()) { p.hx[hi] = p.x; p.hy[hi] = p.y; }
  }

  modsOf(p, now) {
    return moveMods(p.w, {
      blocking: p.blocking,
      steady: (p.bits & IN.ALT) !== 0,
      swinging: !!p.swing,
      act: this.actOf(p, now),
      stunned: now < p.stunUntil,
      frozen: !!p.fs || !!p.grabbedBy || !!p.dash || !!p.air,
      flinch: now < p.flinchUntil ? CFG.FLINCH_MULT : 0,
      eqMove: p.eq.moveMult * (p.buff ? p.buff.moveMult : 1) * (p.pm ? p.pm.moveMult : 1) * p.chill,
      holdMove: p.chr.skill ? (p.chold ? p.chr.skill.holdMoveMult : (p.hw ? p.chr.skill.chargeMoveMult : (p.bn ? p.chr.skill.moveMult : 1))) : 1
    });
  }

  // 記下按鍵「按下的瞬間」（就算這筆輸入被跳過也不能漏）
  noteEdges(p, prev, bits) {
    const now = this.time;
    if ((bits & IN.FIRE) && !(prev & IN.FIRE)) p.firePressT = now;
    for (let i = 0; i < 3; i++) if ((bits & SLOT_BITS[i]) && !(prev & SLOT_BITS[i])) p.kPressT[i] = now;
    if ((bits & IN.THROW) && !(prev & IN.THROW)) p.thrPressT = now;
    if ((bits & IN.CSKILL) && !(prev & IN.CSKILL)) p.cPressT = now;
    if ((bits & IN.FLY) && !(prev & IN.FLY)) p.fPressT = now;
    if ((bits & IN.ALT) && !(prev & IN.ALT)) p.altPressT = now;
  }

  skipInput(p, inp) {
    const bits = inp[1];
    p.ack = inp[0];
    this.noteEdges(p, p.bits, bits);
    p.bits = bits;
  }

  applyInput(p, inp) {
    const now = this.time, prev = p.bits, bits = inp[1];
    p.ack = inp[0];
    p.bits = bits;
    this.noteEdges(p, prev, bits);
    if (!p.alive) return;
    const locked = !!p.fs || !!p.grabbedBy || !!p.dash || !!p.air || now < p.landUntil;
    if (!locked) { p.aim = inp[2]; p.aimD = inp[3] || 0; }     // 抓取、衝刺、滯空與落地硬直期間鎖定方向
    const m = this.modsOf(p, now);
    this.map.stepPlayer(p, bits, m.mult, m.canSprint, p.eq);
  }

  updatePlayer(p, now) {
    const map = this.map;
    const stunned = now < p.stunUntil;
    const bits = p.bits;

    // --- 連擊中斷：太久沒有新的有效命中 ---
    if (p.combo > 0 && now - p.comboAt > CFG.COMBO_WINDOW) this.breakCombo(p);

    // --- 角色技能的持續效果（強化到期、持續回復）：不管正在做什麼都照算 ---
    if (p.buff || p.regen) this.tickChar(p, now);
    if (p.eat) this.tickEat(p, now);                                  // 食人巫術：進食中，生命慢慢回上來
    // --- 角色被動（血之歡喜）與永恆血夜：一樣不管正在做什麼都照算 ---
    if (p.bf) { this.tickFeast(p, now); if (!p.alive) return; }      // 減益的持續扣血可能把自己扣到死
    if (p.bn) { this.tickBloodNight(p, now); if (!p.alive) return; }

    // --- 被壓制：位置由施放者決定，什麼都不能做 ---
    if (p.grabbedBy) {
      const a = this.byId.get(p.grabbedBy);
      if (!a || !a.alive || !a.fs || a.fs.target !== p.id) { p.grabbedBy = 0; p.grabImmuneUntil = now + CFG.GRAB_IMMUNE; }   // 保險：施放者不見了就立刻放開
      p.kvx = 0; p.kvy = 0;
      return;
    }

    // --- 全員——處刑！滯空中：位置由伺服器沿著拋物線推進，落地才結算 ---
    if (p.air) { this.updateAir(p, now); return; }

    // --- 擊退位移（不靠輸入，每個 tick 都算）。牆壁擋得住，不會被打進牆裡 ---
    if (p.kvx !== 0 || p.kvy !== 0) {
      const o = map.moveCircle(p.x, p.y, p.kvx * DT, p.kvy * DT, CFG.PLAYER_R);
      p.x = o.x; p.y = o.y;
      const k = Math.exp(-CFG.KNOCKBACK_DECAY * DT);
      p.kvx *= k; p.kvy *= k;
      if (p.kvx * p.kvx + p.kvy * p.kvy < 16) { p.kvx = 0; p.kvy = 0; }
    }

    // --- 抓取技能進行中 / 超速衝刺中 ---
    if (p.fs) { this.updateGrab(p, now, stunned); return; }
    if (p.dash) { this.updateDash(p, now, stunned); return; }

    const w = WEAPONS[p.w];

    // --- 近戰揮擊判定 ---
    if (p.swing) {
      const s = p.swing, sw = WEAPONS[s.w];
      if (stunned) p.swing = null;
      else {
        if (now >= s.hitFrom && (now < s.hitTo || !s.evaluated)) {
          s.evaluated = true;
          this.meleeArc(p, p.aim, sw.range + (p.pm ? p.pm.meleeRange : 0), sw.arc + (s.st.arc || 0), s.hit, s.rw, (q, dir) => {
            this.damage(q, p, sw.damage, {
              kind: 'melee', w: s.w, dir, kb: sw.knockback * (s.st.kb || 1), stun: sw.stun + (s.st.stun || 0),
              x: q.x, y: q.y, fin: !!s.st.fin
            });
          });
        }
        if (now >= s.end) p.swing = null;
      }
    }

    // --- 舉盾 ---
    p.blocking = !!w.shield && (bits & IN.ALT) !== 0 && !stunned && p.sk === 0 && !p.swing && !p.chold && !p.hw;

    // --- 技能 ---
    if (this.mode.skills !== false) {
      this.updateSkills(p, now, stunned);
      if (p.fs || p.dash || p.air) return;       // 這個 tick 剛發動
      this.updateCharSkill(p, now, stunned);     // 角色專屬技能（V）：和武器技能分開、另外疊加
      if (p.dash || !p.alive) return;
      this.updateFlight(p, now, stunned);        // 角色的飛行（空白鍵）
      if (p.air) return;                         // 這個 tick 剛起飛
    } else if (p.sk !== 0 || p.focus || p.chold || p.hw) { p.sk = 0; p.focus = null; p.chold = null; p.hw = null; }

    // --- 裝填完成 ---
    if (p.reloadEnd && now >= p.reloadEnd) {
      const a = p.ammo[p.w];
      if (a) { const n = Math.min(w.mag - a.mag, a.res); a.mag += n; a.res -= n; }
      p.reloadEnd = 0;
    }

    // --- 走過去自動撿東西 ---
    if (this.items.size) {
      const pr2 = CFG.PICKUP_RADIUS * CFG.PICKUP_RADIUS;
      for (const it of this.items.values()) {
        if (it.kind === KIND.weapon) continue;
        const dx = it.x - p.x, dy = it.y - p.y;
        if (dx * dx + dy * dy <= pr2) this.takeItem(p, it);
      }
    }

    if (stunned || p.sk !== 0 || p.chold || p.bn || p.hw || now < p.lockUntil) return;      // 按住角色技能瞄準、永恆血夜施放中、毀滅之戟蓄力中都不能攻擊、不能丟東西

    // --- 投擲物 ---
    this.tryThrow(p, now);

    if (now < p.swapUntil) return;

    // --- 攻擊 ---
    if (w.type === 'gun') {
      const pressed = p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER;       // 按下的瞬間有記下來：只點一下也一定算數
      const want = w.auto ? ((bits & IN.FIRE) !== 0 || pressed) : pressed;
      if (want && now >= p.nextFire[p.w] && !p.reloadEnd) {
        const a = p.ammo[p.w];
        if (a.mag > 0) this.fire(p, w, a, now);
        else {
          if (now - p.lastDry > 0.3) { p.lastDry = now; this.events.push(['dry', p.id]); }
          this.startReload(p);
        }
        p.firePressT = -1;
      }
    } else {
      // 按住會連續揮；只點一下也一定算數（按下的瞬間有記下來，就算那筆輸入和下一筆擠在同一個 tick 也不會漏）
      const want = (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER);
      if (want && p.thrown && w.charOnly) p.firePressT = -1;        // 專屬武器擲出去了還沒飛回來：不能攻擊（盾照樣可以舉）
      else if (want && !p.swing && now >= p.nextFire[p.w]) {
        p.firePressT = -1;
        // 連段：上一下揮完後很快再接，就進到下一段（只改擊退、角度、踏步，傷害不變）
        const chain = w.chain || [{}];
        let step = 0;
        if (p.chainW === p.w && p.chainStep >= 0 && now - p.chainAt <= CFG.CHAIN_WINDOW) step = (p.chainStep + 1) % chain.length;
        const st = chain[step];
        const cdw = this.attackCd(p, w);
        p.chainStep = step; p.chainW = p.w; p.chainAt = now + cdw;
        p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, cdw);
        p.swing = {
          w: p.w, hitFrom: now + w.windup, hitTo: now + w.windup + w.active, end: now + w.windup + w.active + 0.03,
          hit: new Set(), evaluated: false, st, rw: this.rewindTicks(p)
        };
        p.blocking = false;
        // 收尾的踏步：只有站著出手時才往前踏（邊走邊揮時移動速度完全不變，沿用 V0.1 的手感）
        if (st.lunge && !(bits & (IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT))) { p.kvx += Math.cos(p.aim) * st.lunge * CFG.KNOCKBACK_DECAY; p.kvy += Math.sin(p.aim) * st.lunge * CFG.KNOCKBACK_DECAY; }
        if (p.invulnUntil > now) p.invulnUntil = now;      // 一出手就失去重生無敵
        p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
        this.events.push(['sw', p.id, p.w, step, st.fin ? 1 : 0]);
      }
    }
  }

  // ------------------------------------------------------------------ 技能（V0.3：跟著手上的武器走）
  hasFists(p) { return p.slots ? p.slots.indexOf(FISTS) >= 0 : true; }
  // 兩次攻擊的間隔：武器的 cooldown 除以角色被動給的攻擊速度倍率（沒有被動就是原本的值）
  attackCd(p, w) { return p.pm && p.pm.attackSpeed !== 1 ? w.cooldown / p.pm.attackSpeed : w.cooldown; }

  /*
   * 每個 tick 處理一次技能：
   *   1. 瞄準眉心開啟中 → 時間到、被打暈、狙擊步槍不在手上就關掉
   *   2. 蓄力中 → 看有沒有放開、蓄滿了沒
   *   3. 剛按下 Q / E / C → 發動手上這把武器對應位置的技能（沒有技能的位置按了沒反應）
   * 冷卻一律看 p.cd（記在玩家身上），所以換武器再換回來冷卻還在。
   */
  updateSkills(p, now, stunned) {
    const ks = this.kOf(p);
    if (p.focus && (stunned || now >= p.focus.until || ks.indexOf('headshot') < 0)) this.endFocus(p, stunned ? 2 : 1);
    if (p.sk === 1) { this.updateCharge(p, now, stunned, ks); return; }
    if (p.chold || p.bn || p.hw) return;                 // 按住角色技能瞄準、永恆血夜施放中、毀滅之戟蓄力中都不能再放武器技能
    for (let i = 0; i < 3; i++) {
      if (p.kPressT[i] < 0) continue;
      const id = ks[i];
      if (!id || now - p.kPressT[i] > CFG.SKILL_BUFFER) { p.kPressT[i] = -1; continue; }
      if (stunned || p.swing || now < p.lockUntil) continue;
      const cfg = SKILLS[id];
      if (cfg.toggle) {                                  // 瞄準眉心：按一下開，再按一下關
        if (p.focus) { p.kPressT[i] = -1; this.endFocus(p, 0); return; }
        if (now < p.cd[id]) continue;
        p.kPressT[i] = -1;
        this.startFocus(p, now);
        return;
      }
      if (now < p.cd[id]) continue;                      // 冷卻中：伺服器計時，客戶端送什麼都沒用
      p.kPressT[i] = -1;
      p.reloadEnd = 0; p.blocking = false;
      if (cfg.charge) {                                  // 蓄力型：先進蓄力狀態，放開才出招
        p.sk = 1; p.skId = id; p.skSlot = i; p.skT = now; p.altPressT = -1;
        this.events.push(['sk', p.id, 1, cfg.code]);
        return;
      }
      if (p.invulnUntil > now) p.invulnUntil = now;
      p.acc.wu[id] = (p.acc.wu[id] || 0) + 1;
      if (cfg.dash) this.startDash(p, id, now, 1);
      else this.startGrab(p, id, now, null);
      return;
    }
  }

  // 取消蓄力（按右鍵取消、沒蓄夠就放開、被打暈、武器被換掉）：進短冷卻。byKey = 玩家自己按右鍵取消的
  cancelCharge(p, now, byKey) {
    const cfg = SKILLS[p.skId];
    p.sk = 0;
    if (cfg) { p.cd[cfg.id] = Math.max(p.cd[cfg.id], now + cfg.cancelCooldown); this.events.push(['sk', p.id, 0, cfg.code, byKey ? 1 : 0]); }
  }

  updateCharge(p, now, stunned, ks) {
    const id = p.skId, cfg = SKILLS[id];
    if (!cfg || stunned || ks[p.skSlot] !== id) { this.cancelCharge(p, now); return; }
    if (p.altPressT >= p.skT) { p.altPressT = -1; this.cancelCharge(p, now, true); return; }   // 蓄力中按右鍵：取消（V0.4）
    const t = now - p.skT;
    const held = (p.bits & SLOT_BITS[p.skSlot]) !== 0;
    const over = t >= cfg.chargeTime + cfg.maxHold;
    if (id === 'flay') {
      // 抽筋剝皮：蓄滿的瞬間（或蓄滿後還按著的期間）只要正面貼身有人就抓
      if (t >= cfg.chargeTime - EPS) {
        const f = this.findGrabTarget(p, cfg, this.rewindTicks(p));
        if (f.target || !held || over) {
          p.sk = 0;
          if (p.invulnUntil > now) p.invulnUntil = now;
          p.acc.wu[id] = (p.acc.wu[id] || 0) + 1;
          this.events.push(['sk', p.id, 2, cfg.code]);
          this.startGrab(p, id, now, f);
        }
      } else if (!held) this.cancelCharge(p, now);
      return;
    }
    if (held && !over) return;
    if (t < cfg.minCharge - EPS) { this.cancelCharge(p, now); return; }
    p.sk = 0;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu[id] = (p.acc.wu[id] || 0) + 1;
    this.events.push(['sk', p.id, 2, cfg.code]);
    if (id === 'execute') this.startLeap(p, now, Math.min(1, t / cfg.chargeTime));       // V0.4：不用蓄滿，威力照蓄力比例
    else this.startDash(p, id, now, Math.min(1, t / cfg.chargeTime));
  }

  // ------------------------------------------------------------------ 全員——處刑！：超級跳躍到準心的圓圈，落地大範圍傷害
  // 落點：沿著瞄準方向找離準心最近、站得下一個人的位置（準心指在牆裡就往回退）
  landSpot(p, ang, dist) {
    const map = this.map, R = CFG.PLAYER_R, ux = Math.cos(ang), uy = Math.sin(ang);
    for (let d = dist; d > 0; d -= 4) {
      const x = Math.max(R + 1, Math.min(map.PW - R - 1, p.x + ux * d)), y = Math.max(R + 1, Math.min(map.PH - R - 1, p.y + uy * d));
      if (!map.circleBlocked(x, y, R)) return { x, y };
    }
    return { x: p.x, y: p.y };
  }

  // k：蓄力比例 0~1。跳多遠、圈多大、多痛、冷卻多久都照 execAt(k)（shared/weapons.js），蓄滿才是完整威力。
  startLeap(p, now, k) {
    const cfg = SKILLS.execute, X = execAt(k === undefined ? 1 : k);
    p.cd.execute = now + X.cooldown;
    const want = p.aimD > 0 ? p.aimD : X.range * 0.6;
    const spot = this.landSpot(p, p.aim, Math.max(Math.min(cfg.rangeMin, X.range), Math.min(X.range, want)));
    const dist = Math.hypot(spot.x - p.x, spot.y - p.y);
    const dur = cfg.airMin + (cfg.airMax - cfg.airMin) * Math.min(1, dist / cfg.rangeMax);
    p.air = { x0: p.x, y0: p.y, x1: spot.x, y1: spot.y, t0: now, dur, X };
    p.kvx = 0; p.kvy = 0; p.swing = null; p.blocking = false; p.moving = true; p.sprinting = false;
    // ['xl', 玩家, 1 = 起跳, 落點 x, 落點 y, 滯空秒數, 起跳 x, 起跳 y, 蓄力 %, 傷害半徑]
    this.events.push(['xl', p.id, 1, Math.round(spot.x), Math.round(spot.y), r2(dur), Math.round(p.x), Math.round(p.y), Math.round(X.k * 100), Math.round(X.radius)]);
  }

  updateAir(p, now) {
    const a = p.air, k = Math.min(1, (now - a.t0) / a.dur);
    p.kvx = 0; p.kvy = 0;
    p.x = a.x0 + (a.x1 - a.x0) * k; p.y = a.y0 + (a.y1 - a.y0) * k;
    if (k < 1) return;
    if (a.fly) {                                       // 角色的飛行（紅翼蝠王）：飛到了就落地，不造成傷害
      p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
      p.lockUntil = Math.max(p.lockUntil, now + (a.recover || 0));
      this.events.push(['fy', p.id, 2, Math.round(p.x), Math.round(p.y)]);
      return;
    }
    // 落地：圓圈內的人都吃傷害（越靠近中心越痛），牆與掩體擋得住
    const cfg = SKILLS.execute, map = this.map, X = a.X || execAt(1);
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    p.landUntil = now + cfg.recover; p.lockUntil = Math.max(p.lockUntil, now + cfg.recover);
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air) continue;
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d > X.radius + CFG.PLAYER_R) continue;
      if (!map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
      let dmg = X.damageMax;
      if (d > X.fullRadius) dmg = X.damageMax + (X.damageMin - X.damageMax) * Math.min(1, (d - X.fullRadius) / (X.radius - X.fullRadius));
      const dir = d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim;
      n++;
      this.damage(q, p, dmg, {
        kind: 'skill', w: cfg.w, dir, kb: X.knockback * (1 - 0.5 * Math.min(1, d / X.radius)), stun: X.stun,
        x: q.x, y: q.y, nocrit: true, fin: true, guardBreak: X.full        // 蓄滿才會破防
      });
    }
    // ['xl', 玩家, 2 = 落地, x, y, 打中幾個人, 傷害半徑, 蓄力 %]
    this.events.push(['xl', p.id, 2, Math.round(p.x), Math.round(p.y), n, Math.round(X.radius), Math.round(X.k * 100)]);
  }

  /*
   * 角色的飛行（V0.5.4，吸血鬼的「紅翼蝠王」；資料在角色的 flight）：按空白鍵朝準心飛一小段。
   * 用的是和全員——處刑！滯空同一個狀態（p.air），所以飛行途中子彈、近戰、技能、爆炸、抓取全部打不到，位置由伺服器沿直線推進、
   * 不看牆（落點是準心方向上離目標最近、站得下人的位置）。差別只有落地不造成傷害，動作代號是 ACT.BAT。
   * 事件：['fy', 玩家, 1 = 起飛, 落點 x, y, 飛行秒數, 起飛 x, y]、['fy', 玩家, 2 = 落地, x, y]、
   *       ['fy', 玩家, 0 = 層數不夠飛不起來, 還差幾層]（只通知本人）
   */
  updateFlight(p, now, stunned) {
    const f = p.chr.flight;
    if (p.fPressT < 0) return;
    if (!f || now - p.fPressT > CFG.SKILL_BUFFER) { p.fPressT = -1; return; }
    if (stunned || p.sk !== 0 || p.chold || now < p.lockUntil || now < p.fcd) return;       // 冷卻由伺服器計時
    if (p.chr.passive) {                                 // 「擁有血宴時」才能飛
      const have = p.bf ? p.bf.n : 0, need = Math.max(f.need, f.cost);
      if (have < need) { p.fPressT = -1; this.events.push(['fy', p.id, 0, need - have]); return; }
      if (f.cost > 0) { p.bf.n -= f.cost; this.syncFeast(p); }
    }
    p.fPressT = -1;
    p.fcd = now + f.cooldown;
    const want = p.aimD > 0 ? p.aimD : f.range;
    const spot = this.landSpot(p, p.aim, Math.max(Math.min(f.minRange, f.range), Math.min(f.range, want)));
    const dur = Math.max(0.1, Math.hypot(spot.x - p.x, spot.y - p.y) / f.speed);
    if (p.focus) this.endFocus(p, 0);
    p.air = { x0: p.x, y0: p.y, x1: spot.x, y1: spot.y, t0: now, dur, fly: true, recover: f.recover };
    p.kvx = 0; p.kvy = 0; p.swing = null; p.blocking = false; p.moving = true; p.sprinting = false;
    p.acc.wu.flight = (p.acc.wu.flight || 0) + 1;
    this.events.push(['fy', p.id, 1, Math.round(spot.x), Math.round(spot.y), r2(dur), Math.round(p.x), Math.round(p.y)]);
  }

  // ------------------------------------------------------------------ 瞄準眉心（狙擊步槍）
  startFocus(p, now) {
    const cfg = SKILLS.headshot;
    p.focus = { until: now + cfg.duration };
    p.acc.wu.headshot = (p.acc.wu.headshot || 0) + 1;
    this.events.push(['sk', p.id, 3, cfg.code]);
  }

  // reason: 0 = 自己關掉或換武器, 1 = 時間到, 2 = 被打斷（暈眩、被抓、死亡）。冷卻從結束這一刻開始算。
  endFocus(p, reason) {
    if (!p.focus) return;
    const cfg = SKILLS.headshot;
    p.focus = null;
    p.cd.headshot = this.time + cfg.cooldown;
    this.events.push(['sk', p.id, 4, cfg.code, reason || 0]);
  }

  // 打斷別人正在做的事（被抓住時用）
  interrupt(q, now) {
    if (q.sk === 1) this.cancelCharge(q, now);
    q.sk = 0;
    if (q.focus) this.endFocus(q, 2);
    if (q.chold) this.cancelCharHold(q, now, false);
    if (q.hw) this.cancelHurl(q, now, false);
    q.dash = null;
  }

  // 找正面扇形內最近的合法目標
  findGrabTarget(p, cfg, rw) {
    const half = cfg.arc * D2R / 2, now = this.time, map = this.map;
    let best = null, bestD = 1e9, blocked = null;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air) continue;
      if (q.grabbedBy || now < q.invulnUntil || now < q.grabImmuneUntil) continue;   // 已經被別人抓住、無敵或剛被放開的人不能抓
      const qp = rw ? this.posAt(q, this.tick - rw) : q;
      const dx = qp.x - p.x, dy = qp.y - p.y, d = Math.hypot(dx, dy);
      if (d > cfg.range + CFG.PLAYER_R) continue;
      const dir = Math.atan2(dy, dx);
      if (d > CFG.PLAYER_R && Math.abs(angDiff(dir, p.aim)) > half) continue;
      if (!map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
      // 正面舉盾擋得住抓取
      const qw = WEAPONS[q.w];
      if (qw.shield && q.blocking && Math.abs(angDiff(dir + Math.PI, q.aim)) <= qw.braceArc * D2R / 2) { blocked = q; continue; }
      if (d < bestD) { bestD = d; best = q; }
    }
    return { target: best, blocked };
  }

  // found：已經找好的目標（抽筋剝皮蓄滿時會先找），沒有就現在找
  startGrab(p, id, now, found) {
    const cfg = SKILLS[id], code = cfg.code;
    const f = found || this.findGrabTarget(p, cfg, this.rewindTicks(p));
    const q = f.target;
    if (!q) {
      // 沒有合法目標：揮空，進短冷卻
      p.cd[id] = now + cfg.whiffCooldown;
      p.lockUntil = now + CFG.ACT_LOCK;
      this.events.push(['fs', p.id, code, 0, f.blocked ? f.blocked.id : 0]);
      return;
    }
    p.cd[id] = now + cfg.cooldown;                       // 抓到就進完整冷卻
    p.fs = { id, cfg, code, target: q.id, t0: now, n: 0, aim: p.aim };
    p.kvx = 0; p.kvy = 0; p.swing = null;
    // 目標：打斷所有動作，壓制在地
    if (q.fs) this.endGrab(q, 2);                        // 他正壓著別人：那個人先被放開
    q.grabbedBy = p.id;
    q.swing = null; q.blocking = false; q.reloadEnd = 0; q.firePressT = -1;
    this.interrupt(q, now);
    q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    this.breakCombo(q);
    this.placeVictim(p, q);
    this.events.push(['fs', p.id, code, 1, q.id]);
  }

  // 把被壓制的人固定在施放者正前方（隔著牆就貼在牆邊，不會穿過去）
  placeVictim(p, q) {
    const f = p.fs, d = f.cfg.holdDist;
    const o = this.map.moveCircle(p.x, p.y, Math.cos(f.aim) * d, Math.sin(f.aim) * d, CFG.PLAYER_R);
    q.x = o.x; q.y = o.y;
  }

  updateGrab(p, now, stunned) {
    const f = p.fs, cfg = f.cfg;
    const q = this.byId.get(f.target);
    if (!q || !q.alive || q.grabbedBy !== p.id) { this.endGrab(p, 1); return; }
    if (stunned) { this.endGrab(p, 2); return; }         // 施放者被第三人打暈：中斷
    p.aim = f.aim;
    this.placeVictim(p, q);
    const t = now - f.t0;
    // 每一下都由伺服器的計時器觸發，各只會發生一次（f.n 只增不減）
    while (f.n < cfg.hitTimes.length && t >= cfg.hitTimes[f.n] - EPS) {
      f.n++;
      const last = f.n === cfg.hitTimes.length;
      // 傷害：抽筋剝皮每一下是固定值；拳頭技能是 FIST_SKILL_BASE × 倍率（不跟著拳頭普通攻擊變）
      this.damage(q, p, cfg.damages ? cfg.damages[f.n - 1] : FIST_SKILL_BASE * cfg.damageMult, {
        kind: 'grab', w: cfg.w, dir: f.aim, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true,
        fin: last && !!cfg.finisher, n: f.n
      });
      if (p.fs !== f) return;                            // 目標死了（kill() 已經收尾）或施放者被反擊致死
    }
    if (t >= cfg.duration - EPS) this.endGrab(p, 0);
  }

  // reason: 0 = 正常結束, 1 = 目標死亡或消失, 2 = 施放者死亡、被打斷或離線
  endGrab(p, reason) {
    const f = p.fs;
    if (!f) return;
    const now = this.time;
    p.fs = null;
    p.lockUntil = now + CFG.ACT_LOCK;
    const q = this.byId.get(f.target);
    if (q && q.grabbedBy === p.id) {
      q.grabbedBy = 0;
      q.grabImmuneUntil = now + CFG.GRAB_IMMUNE;
      q.lockUntil = now + CFG.ACT_LOCK;
      q.hFrom = this.tick;
      if (reason === 0 && q.alive && f.cfg.finisherKnockback) {
        const fk = f.cfg.finisherKnockback * (q.chr.resist ? q.chr.resist.knockback : 1);      // 被動「不屈」：收尾的擊飛也打折
        q.kvx = Math.cos(f.aim) * fk; q.kvy = Math.sin(f.aim) * fk;
      }
    }
    this.events.push(['fs', p.id, f.code, 2, f.target, reason]);
  }

  // power：蓄力比例 0~1（超速沒有蓄力，固定是 1）
  startDash(p, id, now, power) {
    const cfg = SKILLS[id];
    p.cd[id] = now + cfg.cooldown;                       // 命中與否都進冷卻
    const dist = cfg.distanceMax ? cfg.distanceMin + (cfg.distanceMax - cfg.distanceMin) * power : cfg.distance;
    p.dash = { id, cfg, ang: p.aim, left: dist, power, hit: cfg.pierce ? new Set() : null, n: 0 };
    p.kvx = 0; p.kvy = 0; p.swing = null; p.moving = true; p.sprinting = false;
    this.events.push(['fs', p.id, cfg.code, 1, 0, Math.round(power * 100)]);
  }

  /*
   * 超速、炎龍貫拳：伺服器沿著發動當下的瞄準方向一小段一小段推進，客戶端沒有任何辦法指定結果。
   *   超速：撞牆就停、撞到第一個敵人就結算一次傷害並結束。
   *   炎龍貫拳：貫穿，路上每個敵人各吃一次傷害，衝完整段才停（撞牆一樣會停）。
   */
  updateDash(p, now, stunned) {
    const d = p.dash, cfg = d.cfg, map = this.map;
    if (stunned) { this.endDash(p, 0); return; }
    let move = Math.min(cfg.speed * DT, d.left);
    const ux = Math.cos(d.ang), uy = Math.sin(d.ang);
    while (move > 0.001) {
      const s = Math.min(DASH_STEP, move);
      const o = map.moveCircle(p.x, p.y, ux * s, uy * s, CFG.PLAYER_R);
      const adv = (o.x - p.x) * ux + (o.y - p.y) * uy;
      p.x = o.x; p.y = o.y;
      move -= s; d.left -= s;
      if (d.chr && !cfg.damage) {
        // 角色技能的純位移衝刺：不撞人
      } else if (d.hit) {
        // 炎龍貫拳（與會貫穿的角色衝刺）：碰到的人都打，每人一次
        const dmg = d.chr ? cfg.damage : cfg.damageMin + (cfg.damageMax - cfg.damageMin) * d.power;
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air || d.hit.has(q.id)) continue;
          if (Math.hypot(q.x - p.x, q.y - p.y) > cfg.hitRadius || !map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
          d.hit.add(q.id); d.n++;
          this.damage(q, p, dmg, { kind: 'skill', w: d.chr ? CHAR_W : cfg.w, dir: d.ang, kb: cfg.knockback, stun: cfg.stun, x: q.x, y: q.y, nocrit: true, fin: true });
          if (p.dash !== d || !p.alive) return;
        }
      } else {
        // 超速：撞擊判定
        let hit = null, hd = 1e9;
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air) continue;
          const dd = Math.hypot(q.x - p.x, q.y - p.y);
          if (dd <= cfg.hitRadius && dd < hd && map.lineOfSight(p.x, p.y, q.x, q.y)) { hd = dd; hit = q; }
        }
        if (hit) {
          p.dash = null;                                 // 先關掉判定：一次衝刺只會造成一次傷害
          this.damage(hit, p, d.chr ? cfg.damage : FIST_SKILL_BASE * cfg.damageMult, {
            kind: 'skill', w: d.chr ? CHAR_W : cfg.w, dir: d.ang, kb: cfg.knockback, stun: cfg.stun, x: hit.x, y: hit.y, nocrit: true, fin: true
          });
          p.lockUntil = now + cfg.recover;
          this.events.push(d.chr ? ['cs', p.id, 2, 1] : ['fs', p.id, cfg.code, 2, hit.id, 0]);
          return;
        }
      }
      if (adv < s * 0.5) { this.endDash(p, 0); return; } // 被牆擋住
    }
    if (d.left <= 0.001) this.endDash(p, 0);
  }

  // ['fs', 玩家, 技能代號, 2 = 結束, 撞到誰（超速）, 0, 打中幾個人（炎龍貫拳）]
  endDash(p, target) {
    const d = p.dash;
    if (!d) return;
    p.dash = null;
    p.lockUntil = this.time + d.cfg.recover;
    this.events.push(d.chr ? ['cs', p.id, 2, d.n || 0] : ['fs', p.id, d.cfg.code, 2, target || 0, 0, d.n || 0]);
  }

  // ------------------------------------------------------------------ 角色專屬技能（V0.4，按 V；資料在 shared/characters.js）
  /*
   * 角色技能和武器技能分開：自己的按鍵（IN.CSKILL）、自己的冷卻（p.ccd，換武器、換技能都不影響），可以和武器技能疊著用。
   * 四種效果（kind）都由資料決定數字，這裡只有通用的執行方式，所以新增角色不用改這個檔案。
   * 事件：['cs', 玩家, 階段, 數字]
   *   階段 1 = 發動（數字：heal 是回復量、blast 是打中幾人，其他是 0）
   *   階段 2 = 結束（dash 衝完，數字是撞到幾人；buff 時間到）
   *   階段 0 = 按了但沒發動（例如滿血按回復），不進冷卻
   *   階段 3 = 開始按住瞄準（collapse）、階段 4 = 取消瞄準（數字 1 = 自己按右鍵，0 = 被打斷）
   *   bloodnight：階段 1 的數字是持續秒數、階段 2 的數字是一共扣了幾次血、階段 0 的數字是還差幾層
   *   hurl：階段 5 = 開始蓄力（數字是蓄力秒數）、階段 1 = 擲出去、階段 4 = 蓄力取消或被打斷；武器飛行的過程另外有 'hl' 事件（見 throwSpear）
   * 「坍縮」另外有以位置為準的事件，離得遠但看得到那個位置的人也收得到：
   *   ['cx', 1 = 開始坍縮, x, y, 半徑, 幾秒後結算, 施放者]、['cx', 2 = 結算, x, y, 半徑, 打中幾人, 施放者]
   */
  updateCharSkill(p, now, stunned) {
    const k = p.chr.skill;
    if (p.chold) { this.updateCharHold(p, now, stunned, k); return; }
    if (p.hw) { this.updateHurlWind(p, now, stunned, k); return; }
    if (p.cPressT < 0) return;
    if (!k || now - p.cPressT > CFG.SKILL_BUFFER) { p.cPressT = -1; return; }
    if (stunned || p.sk !== 0 || p.swing || now < p.lockUntil || now < p.ccd) return;   // 冷卻由伺服器計時
    if (k.kind === 'heal' && p.hp >= p.maxHp) { p.cPressT = -1; this.events.push(['cs', p.id, 0, 0]); return; }
    if (k.kind === 'bloodnight') {                       // 永恆血夜：層數不夠就不發動、不進冷卻
      if (p.bn) { p.cPressT = -1; return; }
      if (!p.bf || p.bf.n < k.cost) { p.cPressT = -1; this.events.push(['cs', p.id, 0, k.cost - (p.bf ? p.bf.n : 0)]); return; }
    }
    if (k.kind === 'hurl' && p.thrown) { p.cPressT = -1; return; }      // 武器還沒飛回來
    p.cPressT = -1;
    if (k.kind === 'hurl') {                             // 毀滅之戟：先蓄力，時間到自動擲出去、那時候才進冷卻
      p.hw = { t0: now }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      if (p.invulnUntil > now) p.invulnUntil = now;
      this.events.push(['cs', p.id, 5, r2(k.charge)]);
      return;
    }
    if (k.hold) {                                        // 按住瞄準型：先進瞄準狀態，放開才施放、才進冷卻
      p.chold = { t0: now }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      this.events.push(['cs', p.id, 3, 0]);
      return;
    }
    p.ccd = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;        // 一出招就失去重生無敵
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    if (k.kind === 'dash') {
      p.reloadEnd = 0; p.blocking = false; p.swing = null;
      p.dash = { id: 'char', cfg: k, ang: p.aim, left: k.distance, power: 1, hit: k.pierce ? new Set() : null, n: 0, chr: true };
      p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false;
      this.events.push(['cs', p.id, 1, 0]);
    } else if (k.kind === 'heal') {
      const room = p.maxHp - p.hp, amount = Math.min(room, Math.round(k.amount));
      if (k.over > 0) p.regen = { left: Math.round(k.amount), rate: k.amount / k.over, acc: 0, until: now + k.over };
      else p.hp += amount;
      this.events.push(['cs', p.id, 1, k.over > 0 ? Math.round(k.amount) : amount]);
    } else if (k.kind === 'buff') {
      p.buff = { until: now + k.duration, moveMult: k.moveMult, taken: k.damageTaken, dealt: k.damageDealt };
      this.events.push(['cs', p.id, 1, 0]);
    } else if (k.kind === 'bloodnight') {
      p.bf.n -= k.cost; this.syncFeast(p);               // 消耗層數（門檻型的增益可能跟著消失）
      if (p.focus) this.endFocus(p, 0);
      p.swing = null;
      p.bn = { until: now + k.duration, next: now + k.tick, acc: 0, n: 0 };
      this.events.push(['cs', p.id, 1, r2(k.duration)]);
    } else if (k.kind === 'blast') {
      const ev = ['cs', p.id, 1, 0], map = this.map;
      this.events.push(ev);
      p.lockUntil = Math.max(p.lockUntil, now + CFG.ACT_LOCK);
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air) continue;
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d > k.radius + CFG.PLAYER_R || !map.lineOfSight(p.x, p.y, q.x, q.y)) continue;   // 牆與掩體擋得住
        ev[3]++;
        this.damage(q, p, k.damage, {
          kind: 'skill', w: CHAR_W, dir: d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim,
          kb: k.knockback, stun: k.stun, x: q.x, y: q.y, nocrit: true, fin: true
        });
        if (!p.alive) return;
      }
    }
  }

  // 按住瞄準中：放開（或按太久）就施放；按右鍵取消；被打暈、被抓住就中斷
  updateCharHold(p, now, stunned, k) {
    const h = p.chold;
    if (!k || !k.hold || stunned) { this.cancelCharHold(p, now, false); return; }
    if (p.altPressT >= h.t0) { p.altPressT = -1; this.cancelCharHold(p, now, true); return; }
    if ((p.bits & IN.CSKILL) && now - h.t0 < k.maxHold) return;
    p.chold = null; p.cPressT = -1;
    p.ccd = now + k.cooldown;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.events.push(['cs', p.id, 1, 0]);
    if (k.kind === 'collapse') this.startCollapse(p, k, now);
  }

  cancelCharHold(p, now, byKey) {
    const k = p.chr.skill;
    p.chold = null; p.cPressT = -1;
    if (k) p.ccd = Math.max(p.ccd, now + (k.cancelCooldown || 0));
    this.events.push(['cs', p.id, 4, byKey ? 1 : 0]);
  }

  // ------------------------------------------------------------------ 角色技能「投擲」（V0.6，溫迪戈的毀滅之戟；數字都在 shared/characters.js）
  // 蓄力中：方向跟著準心（不鎖定），時間到自動擲出去；按右鍵取消；被打暈、被抓住就中斷
  updateHurlWind(p, now, stunned, k) {
    const h = p.hw;
    if (!k || k.kind !== 'hurl' || stunned) { this.cancelHurl(p, now, false); return; }
    if (p.altPressT >= h.t0) { p.altPressT = -1; this.cancelHurl(p, now, true); return; }
    if (now - h.t0 < k.charge - EPS) return;
    p.hw = null; p.cPressT = -1;
    p.ccd = now + k.cooldown;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.events.push(['cs', p.id, 1, 0]);
    this.throwSpear(p, k, now);
  }

  cancelHurl(p, now, byKey) {
    const k = p.chr.skill;
    p.hw = null; p.cPressT = -1;
    if (k) p.ccd = Math.max(p.ccd, now + (k.cancelCooldown || 0));
    this.events.push(['cs', p.id, 4, byKey ? 1 : 0]);
  }

  /*
   * 擲出去：落點是準心的位置（離自己 minRange ~ range），牆與掩體會提早擋下來。落點在擲出去的當下就決定了（牆不會動），
   * 所以瀏覽器可以照事件自己把飛行畫得很順。一把飛出去的武器（this.spears 的一筆）：
   *   ph 1 飛過去（left = 還要飛多遠）→ 2 插在地上（until 到了就飛回去）→ 3 飛回主人手上（追著主人現在的位置、穿牆）
   *   hit 這一趟打過誰（去程、回程各算一次）、fz 落地留下的那片寒氣
   * 事件 ['hl', 主人, 階段, x, y, ...]：
   *   1 擲出（x, y = 起點，後面是落點 x、y、飛行秒數）   2 落地（後面是衝擊打中幾人、衝擊半徑）
   *   3 開始飛回（x, y = 插著的位置）                    4 回到手上        5 主人死了或離開，武器消失
   */
  throwSpear(p, k, now) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const want = p.aimD > 0 ? p.aimD : k.range;                     // 沒有送準心距離的客戶端（電腦對手）：飛到最遠
    let len = Math.max(k.minRange, Math.min(k.range, want));
    const hit = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
    if (hit) len = Math.max(0, Math.hypot(hit.x - p.x, hit.y - p.y) - 3);
    const x1 = Math.max(1, Math.min(map.PW - 1, p.x + ux * len)), y1 = Math.max(1, Math.min(map.PH - 1, p.y + uy * len));
    const id = this.nextSpear++;
    if (this.nextSpear > 60000) this.nextSpear = 1;
    p.thrown = true; p.swing = null; p.blocking = false;
    this.spears.push({ id, o: p.id, osid: p.sid, k, x: p.x, y: p.y, ux, uy, ang: p.aim, left: len, ph: 1, hit: new Set(), until: 0, t3: 0, fz: null });
    this.events.push(['hl', p.id, 1, r1(p.x), r1(p.y), r1(x1), r1(y1), r2(len / k.speed)]);
  }

  // 武器掃過的這一小段有沒有打到人：每人一趟只算一次，滯空中的人打不到
  spearHits(s, own, dmg, kb) {
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air || s.hit.has(q.id)) continue;
      if (Math.hypot(q.x - s.x, q.y - s.y) > s.k.hitRadius) continue;
      s.hit.add(q.id);
      this.damage(q, own, dmg, { kind: 'skill', w: CHAR_W, dir: s.ang, kb, stun: 0, x: q.x, y: q.y, nocrit: true, fin: true });
    }
  }

  updateSpears(now) {
    const ss = this.spears;
    let keep = 0;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i], k = s.k, o = this.byId.get(s.o);
      const own = o && o.sid === s.osid && !o.gone && o.alive && o.thrown ? o : null;
      if (!own) {                                          // 主人死了、離開了或重生了：武器消失（寒氣留到時間到）
        if (s.fz && s.fz.stuck) { s.fz.stuck = 0; this.fxVer++; }
        this.events.push(['hl', s.o, 5, Math.round(s.x), Math.round(s.y)]);
        continue;
      }
      if (s.ph === 1) {
        let move = Math.min(k.speed * DT, s.left);
        while (move > 0.001) {
          const st = Math.min(DASH_STEP, move);
          s.x += s.ux * st; s.y += s.uy * st; move -= st; s.left -= st;
          this.spearHits(s, own, k.damage, k.knockback);
        }
        if (s.left <= 0.001) this.landSpear(s, own, now);
      } else if (s.ph === 2) {
        if (now >= s.until - EPS) {
          s.ph = 3; s.t3 = now; s.hit = new Set();
          if (s.fz) { s.fz.stuck = 0; this.fxVer++; }
          this.events.push(['hl', s.o, 3, Math.round(s.x), Math.round(s.y)]);
        }
      } else {
        let move = k.returnSpeed * DT, caught = now - s.t3 > 4;      // 保險：飛太久（主人一直跑）就直接回到手上
        while (move > 0.001 && !caught) {
          const dx = own.x - s.x, dy = own.y - s.y, d = Math.hypot(dx, dy);
          if (d <= 8) { caught = true; break; }
          const st = Math.min(DASH_STEP, move, d);
          s.ang = Math.atan2(dy, dx); s.x += dx / d * st; s.y += dy / d * st; move -= st;
          if (k.returnDamage > 0) this.spearHits(s, own, k.returnDamage, 0);
        }
        if (caught) {
          own.thrown = false;
          this.events.push(['hl', s.o, 4, Math.round(own.x), Math.round(own.y)]);
          continue;
        }
      }
      ss[keep++] = s;
    }
    ss.length = keep;
  }

  // 落地：爆開一圈衝擊（牆擋得住），原地留下一片寒氣，武器插在這裡 stay 秒
  landSpear(s, own, now) {
    const k = s.k, map = this.map;
    s.ph = 2; s.until = now + k.stay; s.left = 0;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air) continue;
      const dx = q.x - s.x, dy = q.y - s.y, d = Math.hypot(dx, dy);
      if (d > k.blastRadius + CFG.PLAYER_R || !map.lineOfSight(s.x, s.y, q.x, q.y)) continue;
      n++;
      this.damage(q, own, k.blastDamage, {
        kind: 'skill', w: CHAR_W, dir: d > 0.5 ? Math.atan2(dy, dx) : s.ang, kb: k.blastKnockback, stun: k.blastStun, x: q.x, y: q.y, nocrit: true, fin: true
      });
    }
    if (k.frostTime > 0 && k.frostRadius > 0) {
      s.fz = { x: Math.round(s.x), y: Math.round(s.y), r: k.frostRadius, until: now + k.frostTime, slow: k.frostSlow, o: s.o, osid: s.osid, stuck: 1, ang: s.ang };
      this.frosts.push(s.fz);
      this.fxVer++;
    }
    this.events.push(['hl', s.o, 2, Math.round(s.x), Math.round(s.y), n, Math.round(k.blastRadius)]);
  }

  // 寒氣：每個 tick 看誰站在別人的寒氣裡（留下寒氣的人自己不受影響），記下移動速度倍率；下一個 tick 的移動就會變慢
  updateFrosts(now) {
    const fs = this.frosts;
    if (!fs.length && !this.anyChill) return;
    for (let i = fs.length - 1; i >= 0; i--) if (now >= fs[i].until - EPS) { fs.splice(i, 1); this.fxVer++; }
    let any = false;
    for (const q of this.players.values()) {
      let m = 1;
      if (q.alive && !q.gone && !q.air) {
        for (const f of fs) {
          if (f.o === q.id && f.osid === q.sid) continue;
          const dx = q.x - f.x, dy = q.y - f.y;
          if (dx * dx + dy * dy <= (f.r + CFG.PLAYER_R) * (f.r + CFG.PLAYER_R)) m = Math.min(m, 1 - f.slow);
        }
      }
      q.chill = m;
      if (m < 1) any = true;
    }
    this.anyChill = any;
  }

  // 坍縮：圓心在瞄準方向上、離自己 min(準心距離, range) 的地方（不管中間有沒有牆）。放出去後 delay 秒才結算。
  startCollapse(p, k, now) {
    const map = this.map, d = Math.max(0, Math.min(k.range, p.aimD || 0));
    const x = Math.max(0, Math.min(map.PW, p.x + Math.cos(p.aim) * d)), y = Math.max(0, Math.min(map.PH, p.y + Math.sin(p.aim) * d));
    this.collapses.push({ x, y, r: k.radius, at: now + k.delay, o: p.id, osid: p.sid, k });
    this.events.push(['cx', 1, Math.round(x), Math.round(y), Math.round(k.radius), r2(k.delay), p.id]);
  }

  // 坍縮結算：圈內的敵人（不含施放者自己）受到「自己的生命上限 × hpFrac」的傷害，並被往圓心拉
  updateCollapses(now) {
    const cs = this.collapses;
    let keep = 0;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (now < c.at - EPS) { cs[keep++] = c; continue; }
      const k = c.k, own = this.byId.get(c.o), a = own && own.sid === c.osid ? own : null;   // 施放者已經離開就不算任何人的擊殺
      let n = 0;
      for (const q of this.players.values()) {
        if (!q.alive || q === a || q.air) continue;              // 滯空中的人打不到
        const dx = q.x - c.x, dy = q.y - c.y, d = Math.hypot(dx, dy);
        if (d > c.r + CFG.PLAYER_R) continue;
        if (k.walls && !this.map.lineOfSight(c.x, c.y, q.x, q.y)) continue;
        n++;
        this.damage(q, a, q.maxHp * k.hpFrac, {
          kind: 'skill', w: CHAR_W, dir: d > 0.5 ? Math.atan2(-dy, -dx) : 0, kb: k.pull * Math.min(1, d / Math.max(1, c.r)), stun: 0,
          x: q.x, y: q.y, nocrit: true, fin: true, pure: !!k.pure, pierce: true
        });
      }
      this.events.push(['cx', 2, Math.round(c.x), Math.round(c.y), Math.round(c.r), n, c.o]);
    }
    cs.length = keep;
  }

  // 死亡留下的霧：每隔 tick 秒結算一次，圈內的敵人受傷（留下霧的人自己重生後走進去不會受傷）
  updateFogs(now) {
    const fs = this.fogs;
    for (let i = fs.length - 1; i >= 0; i--) {
      const f = fs[i];
      if (now >= f.next - EPS) {
        f.next += f.tick;
        f.acc += f.dps * f.tick;
        const dmg = Math.floor(f.acc + EPS);
        f.acc -= dmg;
        if (dmg > 0) {
          const own = this.byId.get(f.o), a = own && own.sid === f.osid ? own : null;
          for (const q of this.players.values()) {
            if (!q.alive || q === a || q.air) continue;
            const dx = q.x - f.x, dy = q.y - f.y, d = Math.hypot(dx, dy);
            if (d > f.r + CFG.PLAYER_R) continue;
            this.damage(q, a, dmg, { kind: 'skill', w: FOG_W, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, pierce: true });
          }
        }
      }
      if (now >= f.until - EPS) { fs.splice(i, 1); this.fxVer++; }
    }
  }

  // 強化到期、持續回復：每個 tick 算一次（被壓制、滯空時也照算）
  tickChar(p, now) {
    if (p.buff && now >= p.buff.until) { p.buff = null; this.events.push(['cs', p.id, 2, 0]); }
    const r = p.regen;
    if (r) {
      r.acc += r.rate * DT;
      let n = Math.floor(r.acc + EPS);
      if (now >= r.until - EPS) n = r.left;            // 最後一個 tick 把零頭補齊
      n = Math.min(n, r.left);
      if (n > 0) { r.acc -= n; r.left -= n; p.hp = Math.min(p.maxHp, p.hp + n); }
      if (r.left <= 0) p.regen = null;
    }
  }

  // ------------------------------------------------------------------ 角色被動「食人巫術」（V0.6，溫迪戈；數字在 shared/characters.js 的 devour）
  /*
   * a 殺了 v：把對方吃掉。回復「生命上限 × heal」，花 time 秒回完（這段時間就是進食的動作；中途被打死就沒了）。
   * 同一條命的擊殺數超過 after 之後，生命上限加 hpBonus（一條命只加一次，死亡後歸零）；加成先算，回復量照新的上限。
   * 事件 ['eat', 擊殺者, 被吃的人, 回復量, 屍體 x, y, 這一次有沒有拿到加成, 這一條命第幾個擊殺]
   */
  devourKill(a, v, now) {
    const dv = a.chr.devour;
    a.dk++;
    let bonus = 0;
    if (!a.gorged && dv.hpBonus > 0 && a.dk > dv.after) { a.gorged = true; a.maxHp += dv.hpBonus; bonus = 1; }
    const amount = Math.round(a.maxHp * dv.heal);
    if (dv.time > 0) {
      const left = amount + (a.eat ? a.eat.left : 0);      // 還沒吃完又殺一個：兩份一起吃，重新算時間
      a.eat = { left, rate: left / dv.time, acc: a.eat ? a.eat.acc : 0, until: now + dv.time };
    } else a.hp = Math.min(a.maxHp, a.hp + amount);
    this.events.push(['eat', a.id, v.id, amount, Math.round(v.x), Math.round(v.y), bonus, a.dk]);
  }

  tickEat(p, now) {
    const r = p.eat;
    r.acc += r.rate * DT;
    let n = Math.floor(r.acc + EPS);
    if (now >= r.until - EPS) n = r.left;                // 最後一個 tick 把零頭補齊
    n = Math.min(n, r.left);
    if (n > 0) { r.acc -= n; r.left -= n; p.hp = Math.min(p.maxHp, p.hp + n); }
    if (r.left <= 0) p.eat = null;
  }

  // 角色狀態（快照每位玩家那一列的第 9 欄）：有「血之歡喜」的角色是增益、減益的位元；其他角色是下面這幾個位元
  //   1 = 食人巫術的生命上限加成生效中、2 = 專屬武器擲出去了還沒回來、4 = 進食中
  charBits(p) {
    if (p.bf) return p.bf.mask;
    return (p.gorged ? 1 : 0) | (p.thrown ? 2 : 0) | (p.eat ? 4 : 0);
  }

  // ------------------------------------------------------------------ 角色被動「血之歡喜」與角色技能「永恆血夜」（V0.5，數字都在 shared/characters.js）
  /*
   * 被動的狀態（p.bf）：
   *   P      角色資料裡的 passive
   *   n      目前幾層            acc   還沒湊滿一層的傷害
   *   last   飢餓計時的起點：上次造成傷害的時間（重生時從重生那一刻算起；V0.5.3 起每掉一階也重新算）
   *   stage  目前有幾項減益      mask  目前生效的增益、減益（位元，CHARS.passiveMask）
   *   dec / rg / dr  流失層數、自動回復、持續扣血的零頭（吸血的零頭記在玩家身上：p.lz）
   * 事件：['bf', 玩家, 新的狀態, 原本的狀態]（狀態有變才送；附近的人都收得到，畫特效用）。
   *       死亡時整個清掉的那一次多第 5 個數字 1：瀏覽器只更新狀態，不播「增益消失、減益清除」的特效
   */
  newFeast(P) { return { P, n: 0, acc: 0, last: this.time, stage: 0, mask: 0, dec: 0, rg: 0, dr: 0 }; }

  // 目前生效的增益裡門檻最高的那一項（沒有就是 null）。門檻是 0 的不算（它永遠在，掉不了）
  feastTop(b) {
    const bs = b.P.buffs;
    for (let i = bs.length - 1; i >= 0; i--) if (bs[i].at > 0 && b.n >= bs[i].at) return bs[i];
    return null;
  }

  // 現在該有幾項減益。有掉階規則（stepDown）的被動：還有增益的時候不會有減益，增益掉光之後才從計時起點開始算
  feastStage(b, now) {
    const P = b.P;
    if (!(P.starve > 0) || (P.stepDown > 0 && this.feastTop(b))) return 0;
    return Math.min(P.debuffs.length, Math.max(0, Math.floor((now - b.last) / P.starve + EPS)));
  }

  /*
   * 照目前的層數和減益項數重新算一次狀態，有變才套用：生命上限（超過的生命直接扣掉）、護甲值倍率、移除護甲。
   * fresh = true：護甲是剛發的（equip 之後），從「沒有任何效果」套起。quiet = true：死亡時的清除（見上面的事件說明）。
   */
  syncFeast(p, fresh, quiet) {
    const b = p.bf, P = b.P, old = b.mask, mask = CHARS.passiveMask(P, b.n, b.stage);
    if (!fresh && mask === old && p.pm) return;
    const m0 = CHARS.passiveMods(P, fresh ? 0 : old), m1 = CHARS.passiveMods(P, mask);
    b.mask = mask; p.pm = m1;
    if (m0.armorMult !== m1.armorMult) p.armor = Math.round(p.armor / m0.armorMult * m1.armorMult);    // 護甲 +30%：手上的護甲值跟著放大，增益沒了再縮回來
    if (m1.noArmor) p.armor = 0;
    p.maxHp = CHARS.passiveMaxHp(P, mask, p.eq.maxHp);
    if (p.hp > p.maxHp) p.hp = p.maxHp;
    if (mask !== old) this.events.push(quiet ? ['bf', p.id, mask, old, 1] : ['bf', p.id, mask, old]);
  }

  // 造成了傷害：累積層數、飢餓計時歸零、清除所有減益
  feed(a, dealt) {
    const b = a.bf, P = b.P;
    b.last = this.time; b.stage = 0; b.dec = 0; b.dr = 0;
    b.acc += dealt;
    const n = Math.floor(b.acc / P.per + EPS);
    if (n > 0) { b.acc -= n * P.per; b.n = Math.min(P.max, b.n + n); }
    this.syncFeast(a);
  }

  // 每個 tick：算飢餓到第幾項減益、流失層數、自動回復、持續扣血
  tickFeast(p, now) {
    const b = p.bf, P = b.P;
    if (this.limits && this.match.state !== STATE.PLAYING) b.last += DT;      // 還沒開打（房間裡沒有對手可以打）：飢餓不計時
    let dirty = false;
    // V0.5.3：有增益時，每 stepDown 秒沒造成傷害掉回上一階段——層數降到最高那一項增益的門檻以下，計時重新開始
    if (P.stepDown > 0 && now - b.last >= P.stepDown - EPS) {
      const top = this.feastTop(b);
      if (top) { b.n = top.at - 1; b.last = now; dirty = true; }
    }
    const stage = this.feastStage(b, now);
    if (stage !== b.stage) dirty = true;
    b.stage = stage;
    if (stage > 0 && b.n > 0) {
      b.dec += P.decay * DT;
      const n = Math.floor(b.dec + EPS);
      if (n > 0) { b.dec -= n; b.n = Math.max(0, b.n - n); dirty = true; }
    } else b.dec = 0;
    if (dirty || !p.pm) this.syncFeast(p);
    const m = p.pm;
    if (m.regen > 0 && p.hp < p.maxHp) {
      b.rg += m.regen * DT;
      const n = Math.floor(b.rg + EPS);
      if (n > 0) { b.rg -= n; p.hp = Math.min(p.maxHp, p.hp + n); }
    } else b.rg = 0;
    if (m.drain > 0) {
      b.dr += m.drain * DT;
      const n = Math.floor(b.dr + EPS);
      if (n > 0) {
        b.dr -= n;
        if (p.hp - n > 0) p.hp -= n;
        else if (P.lethal) { p.hp = 0; this.kill(p, null, { w: STARVE_W, dir: p.aim }); }      // 餓死：不算任何人的擊殺
        else p.hp = 1;
      }
    } else b.dr = 0;
  }

  /*
   * 永恆血夜施放中：每隔 tick 秒結算一次，半徑內（以自己現在的位置為中心）、沒被牆擋住的敵人各失去 dps × tick 的生命。
   * 傷害一樣走 damage()，所以失去的生命會照被動的規則轉換成層數。被打暈、被抓住也不會中斷；自己死了才停。
   */
  tickBloodNight(p, now) {
    const s = p.bn, k = p.chr.skill;
    if (!k || k.kind !== 'bloodnight') { p.bn = null; return; }
    if (now >= s.next - EPS) {
      s.next += k.tick; s.acc += k.dps * k.tick;
      const dmg = Math.floor(s.acc + EPS);
      s.acc -= dmg;
      if (dmg > 0) {
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air) continue;                // 滯空中的人碰不到
          const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy);
          if (d > k.radius + CFG.PLAYER_R) continue;
          if (k.walls && !this.map.lineOfSight(p.x, p.y, q.x, q.y)) continue;
          s.n++;
          this.damage(q, p, dmg, {
            kind: 'skill', w: CHAR_W, dir: d > 0.5 ? Math.atan2(dy, dx) : p.aim, kb: 0, stun: 0, x: q.x, y: q.y,
            nocrit: true, noflinch: true, pierce: true, pure: !!k.pure, nobonus: true, nocombo: true
          });
          if (!p.alive || p.bn !== s) return;
        }
      }
    }
    if (now >= s.until - EPS) { p.bn = null; this.events.push(['cs', p.id, 2, s.n]); }
  }

  // ------------------------------------------------------------------ 投擲物
  tryThrow(p, now) {
    if (p.thrPressT < 0) return;
    if (now - p.thrPressT > CFG.SKILL_BUFFER) { p.thrPressT = -1; return; }
    if (this.mode.throwables === false || !p.thr.id || p.thr.n <= 0 || now < p.thrNext) return;   // 數量與冷卻由伺服器管
    const T = THROWABLES[p.thr.id];
    p.thrPressT = -1;
    p.thr.n--; p.thrNext = now + T.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    const pow = (p.bits & IN.ALT) ? 0.55 : 1;            // 按住右鍵：輕拋
    const ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const o = this.map.moveCircle(p.x, p.y, ux * 8, uy * 8, 2);
    const id = this.nextGid++;
    if (this.nextGid > 60000) this.nextGid = 1;
    this.grenades.push({ id, tid: T.id, code: T.code, o: p.id, osid: p.sid, x: o.x, y: o.y, vx: ux * T.speed * pow, vy: uy * T.speed * pow, at: now + T.fuse });
    p.acc.wu[T.id] = (p.acc.wu[T.id] || 0) + 1;
    this.events.push(['th', p.id, T.code, id]);
  }

  updateGrenades(now) {
    const map = this.map, gs = this.grenades;
    let keep = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i], T = THROWABLES[g.tid];
      const k = Math.exp(-T.drag * DT);
      g.vx *= k; g.vy *= k;
      let dx = g.vx * DT, dy = g.vy * DT;
      for (let n = 0; n < 3 && (dx * dx + dy * dy) > 1e-6; n++) {
        const hit = map.raycast(g.x, g.y, g.x + dx, g.y + dy);
        if (!hit) { g.x += dx; g.y += dy; break; }
        if (!hit.nx && !hit.ny) { g.vx = 0; g.vy = 0; break; }
        // 撞到牆或掩體：反彈
        g.x = hit.x + hit.nx * 0.6; g.y = hit.y + hit.ny * 0.6;
        const dot = g.vx * hit.nx + g.vy * hit.ny;
        g.vx = (g.vx - 2 * dot * hit.nx) * CFG.GRENADE_BOUNCE; g.vy = (g.vy - 2 * dot * hit.ny) * CFG.GRENADE_BOUNCE;
        const rem = 1 - hit.t;
        dx = g.vx * DT * rem; dy = g.vy * DT * rem;
      }
      if (now >= g.at - EPS) { this.explode(g, T, now); continue; }
      gs[keep++] = g;
    }
    gs.length = keep;
    // 煙霧到時間就散掉
    const sm = this.smokes;
    for (let i = sm.length - 1; i >= 0; i--) if (now >= sm[i].until) { sm.splice(i, 1); this.fxVer++; }
  }

  explode(g, T, now) {
    const map = this.map;
    this.events.push(['ex', T.code, Math.round(g.x), Math.round(g.y), g.id]);
    const owner = this.byId.get(g.o);
    const a = owner && owner.sid === g.osid ? owner : null;     // 丟的人已經離開就不算任何人的擊殺
    if (T.id === 'frag') {
      for (const q of this.players.values()) {
        if (!q.alive || q.air) continue;                         // 滯空中的人炸不到
        const d = Math.hypot(q.x - g.x, q.y - g.y);
        if (d > T.radius) continue;
        if (!map.lineOfSight(g.x, g.y, q.x, q.y)) continue;      // 牆與掩體擋得住爆炸
        let dmg = T.damageMax;
        if (d > T.fullRadius) dmg = T.damageMax + (T.damageMin - T.damageMax) * ((d - T.fullRadius) / (T.radius - T.fullRadius));
        const dir = d > 0.5 ? Math.atan2(q.y - g.y, q.x - g.x) : 0;
        this.damage(q, a, dmg, { kind: 'explosion', w: T.w, dir, kb: T.knockback * (1 - 0.6 * d / T.radius), stun: T.stun, x: q.x, y: q.y, nocrit: true });
      }
    } else if (T.id === 'flash') {
      for (const q of this.players.values()) {
        if (!q.alive) continue;
        const d = Math.hypot(q.x - g.x, q.y - g.y);
        if (d > T.radius) continue;
        if (!map.lineOfSight(g.x, g.y, q.x, q.y)) continue;
        let dur = T.blindMax + (T.blindMin - T.blindMax) * (d / T.radius);
        const toFlash = Math.atan2(g.y - q.y, g.x - q.x);
        if (d > 4 && Math.abs(angDiff(toFlash, q.aim)) > 100 * D2R) dur *= T.backFactor;   // 背對著的人影響小很多
        dur *= q.eq.flashMult;
        q.flashUntil = Math.max(q.flashUntil, now + dur);        // 致盲時間由伺服器計時；只影響看得到什麼，不鎖操作
        this.events.push(['fl', q.id, r2(dur)]);
      }
    } else if (T.id === 'smoke') {
      this.smokes.push({ x: Math.round(g.x), y: Math.round(g.y), r: T.radius, until: now + T.duration, reveal: T.revealDist });
      this.fxVer++;
    }
  }

  // ------------------------------------------------------------------ 射擊與近戰判定
  startReload(p) {
    const w = WEAPONS[p.w], a = p.ammo[p.w];
    if (!a || p.reloadEnd || a.mag >= w.mag || a.res <= 0) return;
    p.reloadEnd = this.time + w.reload;
    this.events.push(['rl', p.id, p.w]);
  }

  // 扇形近戰判定：同一次揮擊對同一個目標只會命中一次（hitSet）。rw = 延遲補償回溯的 tick 數
  meleeArc(p, aim, range, arcDeg, hitSet, rw, onHit) {
    const half = arcDeg * D2R / 2, map = this.map;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || hitSet.has(q.id)) continue;
      const qp = rw ? this.posAt(q, this.tick - rw) : q;
      const dx = qp.x - p.x, dy = qp.y - p.y, d = Math.hypot(dx, dy);
      if (d > range + CFG.PLAYER_R) continue;
      const dir = Math.atan2(dy, dx);
      if (d > CFG.PLAYER_R && Math.abs(angDiff(dir, aim)) > half) continue;
      if (!map.lineOfSight(p.x, p.y, qp.x, qp.y)) continue;      // 隔著牆或掩體打不到
      hitSet.add(q.id);
      onHit(q, d > 0.01 ? dir : aim);
    }
  }

  fire(p, w, a, now) {
    a.mag--;
    p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, this.attackCd(p, w));
    if (p.invulnUntil > now) p.invulnUntil = now;
    const focus = !!p.focus && !!w.sniper;                      // 瞄準眉心開啟中：這一發命中必定暴擊，而且不受移動散布影響
    const steady = (w.sniper && (p.bits & IN.ALT) !== 0) || focus;
    // 連射散布：每發增加一點，停火後慢慢回復
    p.bloom = Math.max(0, p.bloom - (now - p.bloomAt) * CFG.BLOOM_DECAY);
    const spreadDeg = w.spread + p.bloom + ((p.moving && !steady) ? w.moveSpread * (p.sprinting ? 2 : 1) : 0);
    p.bloom = Math.min(w.bloomMax || 0, p.bloom + (w.bloom || 0)); p.bloomAt = now;
    const shot = ++p.shotSeq;
    const rw = this.rewindTicks(p);
    const angles = [];
    for (let i = 0; i < w.pellets; i++) {
      const ang = p.aim + (Math.random() - 0.5) * spreadDeg * D2R;
      const id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({
        id, o: p.id, osid: p.sid, w: p.w, x: p.x, y: p.y,
        vx: Math.cos(ang) * w.bulletSpeed, vy: Math.sin(ang) * w.bulletSpeed,
        ang, dist: 0, max: w.range, shot, rw, crit: focus
      });
      angles.push(id, Math.round(ang * 1000) / 1000);
    }
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    // ['shot', 射手, 武器, x, y, [子彈編號, 角度, ...], 是否為瞄準眉心的必定暴擊彈]
    if (focus) this.events.push(['shot', p.id, p.w, r1(p.x), r1(p.y), angles, 1]);
    else this.events.push(['shot', p.id, p.w, r1(p.x), r1(p.y), angles]);
  }

  updateBullets(now) {
    const bs = this.bullets, map = this.map;
    let keep = 0;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], w = WEAPONS[b.w];
      let len = w.bulletSpeed * DT, done = false;
      if (b.dist + len >= b.max) { len = b.max - b.dist; done = true; }
      const ux = b.vx / w.bulletSpeed, uy = b.vy / w.bulletSpeed;
      const x1 = b.x + ux * len, y1 = b.y + uy * len;
      let tHit = 2, hitP = null;
      const wall = map.raycast(b.x, b.y, x1, y1);
      if (wall) tHit = wall.t;
      // 線段 vs 每位玩家的圓（延遲補償：用射手開火時畫面上看到的位置）
      const at = this.tick - b.rw;
      for (const q of this.players.values()) {
        if (!q.alive || q.id === b.o || q.air) continue;
        const qp = b.rw ? this.posAt(q, at) : q;
        const fx = b.x - qp.x, fy = b.y - qp.y, r = CFG.HIT_R;
        const c = fx * fx + fy * fy - r * r;
        let t;
        if (c <= 0) t = 0;
        else {
          const bb = fx * ux + fy * uy;
          if (bb >= 0) continue;
          const disc = bb * bb - c;
          if (disc < 0) continue;
          t = (-bb - Math.sqrt(disc)) / (len || 1e-6);
          if (t > 1) continue;
        }
        if (t < tHit) { tHit = t; hitP = q; }
      }
      if (hitP) {
        const hx = b.x + ux * len * tHit, hy = b.y + uy * len * tHit;
        const o = this.byId.get(b.o);
        const owner = o && o.sid === b.osid ? o : null;
        let dmg = w.damage;
        if (w.falloffEnd) {
          const d = b.dist + len * tHit;
          if (d > w.falloffStart) {
            const f = Math.min(1, (d - w.falloffStart) / (w.falloffEnd - w.falloffStart));
            dmg = w.damage + (w.minDamage - w.damage) * f;
          }
        }
        let res = 1;
        if (owner) res = this.damage(hitP, owner, dmg, { kind: 'bullet', w: b.w, dir: b.ang, kb: w.knockback || 0, stun: 0, x: hx, y: hy, sniper: !!w.sniper, shot: b.shot, forceCrit: !!b.crit });
        this.events.push(['be', b.id, Math.round(hx), Math.round(hy), res]);   // res: 1 命中 2 被盾擋下 3 無敵
        continue;
      }
      if (wall && tHit <= 1) {
        this.events.push(['be', b.id, Math.round(wall.x), Math.round(wall.y), 0]);
        continue;
      }
      if (done) continue;                        // 飛到最大射程，客戶端自己會讓它消失
      b.x = x1; b.y = y1; b.dist += len;
      bs[keep++] = b;
    }
    bs.length = keep;
  }

  breakCombo(p) {
    if (p.combo >= 2) this.events.push(['combo', p.id, p.combo]);   // 連擊結束：客戶端播收尾動畫
    p.combo = 0; p.comboShot = 0;
  }

  /*
   * 唯一會扣血的地方。回傳 1 = 命中、2 = 被盾牌削弱、3 = 無敵沒扣血。
   * a 可以是 null（丟手榴彈的人已經離開）。
   * o: { kind: 'bullet'|'melee'|'skill'|'grab'|'explosion', w, dir(攻擊行進方向), kb, stun, x, y,
   *      sniper, shot(同一次射擊的編號), nocrit, forceCrit(必定暴擊：瞄準眉心), pierce(無視盾牌), fin(終結技), guardBreak(破防),
   *      pure(固定傷害：不受模式倍率、強化、護甲影響), noflinch(不造成受擊硬直),
   *      nobonus(不吃攻擊者被動的「每次攻擊多幾點傷害」：持續傷害用), nocombo(不算進連擊數：持續傷害用) }
   * 事件：['hit', 受害者, 攻擊者, 傷害, x, y, 方向, 武器, 結果, 剩餘生命, 暴擊, 攻擊者連擊數, 護甲吸收量, 終結技]
   */
  damage(v, a, amount, o) {
    const now = this.time;
    if (!v.alive || this.match.state === STATE.ENDED) return 3;
    const aid = a ? a.id : 0;
    if (now < v.invulnUntil) {
      this.events.push(['hit', v.id, aid, 0, Math.round(o.x), Math.round(o.y), r2(o.dir), o.w, 3, v.hp, 0, a ? a.combo : 0, 0, 0]);
      return 3;
    }
    if (a && a !== v && a.pm && a.pm.damageAdd && !o.nobonus) amount += a.pm.damageAdd;      // 攻擊者的被動：每一次攻擊多幾點傷害
    let mult = o.pure ? 1 : (this.mode.damageMult || 1), kb = o.kb || 0, stun = o.stun || 0, res = 1, crit = 0;
    if (v.buff && !o.pure) mult *= v.buff.taken;                          // 角色技能的強化：受到的傷害倍率
    if (v.bn && !o.pure && v.chr.skill && v.chr.skill.kind === 'bloodnight') mult *= v.chr.skill.damageTaken;   // 永恆血夜施放中：受到的傷害倍率
    if (a && a !== v && a.buff && !o.pure) mult *= a.buff.dealt;          //                 造成的傷害倍率
    // 暴擊：伺服器擲骰。技能、抓取與爆炸不會暴擊。
    if (o.forceCrit && a && a !== v) {                         // 瞄準眉心：不擲骰，一定暴擊（房間關掉暴擊也一樣，這是技能本身的效果）
      crit = 1;
      mult *= 1 + (CFG.CRIT_MULT - 1) * v.eq.critTaken;
    } else if (!o.nocrit && a && a !== v && this.critMode !== 'off') {
      const cw = WEAPONS[o.w];
      const chance = cw && cw.crit !== undefined ? cw.crit : CFG.CRIT_CHANCE;
      if (this.critMode === 'always' || Math.random() < chance) {
        crit = 1;
        mult *= 1 + (CFG.CRIT_MULT - 1) * v.eq.critTaken;       // 頭盔會減少暴擊多出來的傷害
      }
    }
    const vw = WEAPONS[v.w];
    if (vw.shield && now >= v.stunUntil && !o.pierce && !v.grabbedBy) {
      // 攻擊來的方向（從受害者看出去）與盾牌朝向的夾角
      const diff = Math.abs(angDiff(o.dir + Math.PI, v.aim));
      const braced = v.blocking;
      const arc = braced ? vw.braceArc : vw.passiveArc;        // 0 = 這個狀態下不擋（戟與盾：沒舉起來就沒有減傷）
      if (arc > 0 && diff <= arc * D2R / 2) {
        res = 2;
        if (o.kind === 'bullet') mult *= braced ? (o.sniper ? vw.braceSniper : vw.braceBullet) : vw.passiveBullet;
        else if (o.kind === 'melee') mult *= braced ? vw.braceMelee : vw.passiveMelee;
        else mult *= braced ? vw.braceSkill : 0.85;
        kb *= braced ? vw.braceKnockback : 0.7;
        if (braced) stun = o.guardBreak ? vw.guardBreakStun : 0;   // 全員——處刑！會破防
      }
    }
    const rs = v.chr.resist;                                    // 被動「不屈」：擊退、暈眩、受擊硬直打折
    if (rs) { kb *= rs.knockback; stun *= rs.stun; }
    const dmg = Math.max(0, Math.round(amount * mult));
    // 護甲：先吸收一部分傷害，吸完為止
    let absorbed = 0;
    if (v.armor > 0 && dmg > 0 && !o.pure) {
      absorbed = Math.min(v.armor, Math.round(dmg * (v.eq.absorb || CFG.ARMOR_ABSORB)));
      v.armor -= absorbed;
    }
    const hp0 = v.hp;
    v.hp = Math.max(0, v.hp - (dmg - absorbed));
    // 攻擊者的被動（血之歡喜）：實際造成的傷害（扣掉的生命 + 被護甲吸收的）累積成層數
    if (a && a !== v && a.bf && a.alive && hp0 - v.hp + absorbed > 0) this.feed(a, hp0 - v.hp + absorbed);
    // 吸血：被動的增益（優雅的晚宴）加上手上近戰武器自己的（利爪）。每造成 1 點傷害回復 leech 點生命，零頭留著湊下一點；滿血時不累積
    if (a && a !== v && a.alive && hp0 - v.hp + absorbed > 0) {
      const aw = o.kind === 'melee' ? WEAPONS[o.w] : null;
      const lz = (a.pm ? a.pm.leech : 0) + (aw && aw.leech ? aw.leech : 0);
      if (lz > 0 && a.hp < a.maxHp) {
        a.lz += (hp0 - v.hp + absorbed) * lz;
        const h = Math.floor(a.lz + EPS);
        if (h > 0) { a.lz -= h; a.hp = Math.min(a.maxHp, a.hp + h); }
      } else if (lz > 0) a.lz = 0;
    }
    if (!v.grabbedBy) {
      if (kb) { v.kvx += Math.cos(o.dir) * kb; v.kvy += Math.sin(o.dir) * kb; }
      if (stun > 0) { v.stunUntil = Math.max(v.stunUntil, now + stun); this.breakCombo(v); }
    }
    if (dmg > 0 && o.kind !== 'bullet' && !o.noflinch) v.flinchUntil = now + CFG.FLINCH_TIME * (rs ? rs.flinch : 1);    // 受擊硬直：短暫減速，不鎖操作
    // 連擊：伺服器確認的有效命中才算；同一發霰彈的多顆彈丸只算一次
    if (a && a !== v && dmg > 0 && !o.nocombo) {
      if (!(o.shot && a.comboShot === o.shot)) { a.combo++; a.comboShot = o.shot || 0; }
      a.comboAt = now;
    }
    this.events.push(['hit', v.id, aid, dmg, Math.round(o.x), Math.round(o.y), r2(o.dir), o.w, res, v.hp, crit, a ? a.combo : 0, absorbed, o.fin ? 1 : 0]);
    if (v.hp <= 0) this.kill(v, a, o);
    return res;
  }

  kill(v, a, o) {
    const now = this.time;
    v.alive = false; v.hp = 0; v.deaths++; v.acc.deaths++;
    v.respawnAt = now + CFG.RESPAWN_TIME;
    v.swing = null; v.blocking = false; v.reloadEnd = 0; v.sk = 0; v.air = null; v.landUntil = 0;
    if (v.focus) this.endFocus(v, 2);
    v.kvx = 0; v.kvy = 0; v.stunUntil = 0; v.flinchUntil = 0; v.flashUntil = 0;
    v.dash = null; v.buff = null; v.regen = null; v.chold = null; v.hw = null; v.eat = null;
    if (v.bn) { this.events.push(['cs', v.id, 2, v.bn.n]); v.bn = null; }
    if (v.bf) { v.bf.n = 0; v.bf.acc = 0; v.bf.stage = 0; v.bf.last = now; this.syncFeast(v, false, true); }      // 死亡後層數歸零，增益、減益一起清掉
    // 角色的死亡效果：在倒下的地方留下一片霧
    const de = v.chr.death;
    if (de && de.kind === 'fog') {
      this.fogs.push({ x: Math.round(v.x), y: Math.round(v.y), r: de.radius, until: now + de.duration, next: now + de.tick, tick: de.tick, dps: de.dps, acc: 0, o: v.id, osid: v.sid, ch: v.chr.idx });
      this.fxVer++;
    }
    // 抓取技能：任何一方死亡就立刻結束，之後不會再有傷害
    if (v.fs) this.endGrab(v, 2);
    if (v.grabbedBy) {
      const g = this.byId.get(v.grabbedBy);
      v.grabbedBy = 0;
      if (g && g.fs && g.fs.target === v.id) this.endGrab(g, 1);
    }
    this.breakCombo(v);
    v.streak = 0;
    let streak = 0;
    const credit = a && a !== v;
    if (credit) {
      a.kills++; a.acc.kills++; a.lastKillAt = now;
      a.streak++; streak = a.streak;
      if (a.streak > a.acc.best) a.acc.best = a.streak;
      const wid = this.statKey(o.w);
      a.acc.wk[wid] = (a.acc.wk[wid] || 0) + 1;
      // 擊殺者的被動：擊殺回復生命（不超過當下的生命上限）。事件 ['kh', 擊殺者, 實際回復量]
      const kh = a.alive && a.bf ? Math.min(a.maxHp - a.hp, Math.round(a.bf.P.killHeal || 0)) : 0;
      if (kh > 0) { a.hp += kh; this.events.push(['kh', a.id, kh]); }
      if (a.alive && a.chr.devour) this.devourKill(a, v, now);      // 擊殺者的被動：把對方吃掉
    }
    // 掉落：撿來的武器（連同剩餘彈藥）與一個彈藥包
    if (IT.dropOnDeath.weapon && this.pickups !== false && !this.mode.sequence) {
      for (const k of Object.keys(v.picked)) {
        const idx = +k, am = v.ammo[idx];
        this.dropItem(v.x, v.y, KIND.weapon, idx, am ? am.mag : 0, am ? am.res : 0);
      }
    }
    if (IT.dropOnDeath.ammo && this.pickups !== false && this.pickups !== 'melee' && this.mode.guns !== false) {
      this.dropItem(v.x, v.y, KIND.ammo, 0, 0, 0);
    }
    v.picked = {};
    this.rosterDirty = true;
    this.events.push(['die', v.id, a ? a.id : 0, o.w, Math.round(v.x), Math.round(v.y), r2(o.dir), streak]);

    if (credit) {
      const mode = this.mode;
      if (mode.sequence) {
        // 武器輪替：每次有效擊殺換下一把，打完整個序列的人獲勝
        a.gg++;
        this.events.push(['gg', a.id, a.gg]);
        if (a.gg >= mode.sequence.length) { if (this.canEnd()) this.endReq = { winner: a, reason: 'sequence' }; }
        else if (a.alive && !a.chr.weapon) {               // 只能用專屬武器的角色：進度照算，但手上的武器不換
          const idx = WIDX[mode.sequence[a.gg]];
          a.slots = [idx];
          if (a.ammo[idx]) { a.ammo[idx].mag = WEAPONS[idx].mag; a.ammo[idx].res = this.resCap(a, idx); }
          a.nextFire[idx] = 0;
          if (!this.busy(a)) this.setWeapon(a, idx); else a.w = idx;
        }
      } else if (this.scoreLimit && a.kills >= this.scoreLimit && this.canEnd()) {
        this.endReq = { winner: a, reason: 'score' };
      }
    }
  }

  statKey(wIdx) {
    const w = WEAPONS[wIdx];
    if (!w) return 'unknown';
    return w.skill || w.throwable || w.id;
  }

  // ------------------------------------------------------------------ 比賽流程：等待 → 進行 → 結算 → 下一場
  canEnd() { return this.limits && this.match.state === STATE.PLAYING && !this.endReq; }

  updateMatch(now) {
    const m = this.match;
    if (!this.limits) { this.endReq = null; return; }
    if (m.state === STATE.WAITING) {
      if (this.liveCount >= 2) this.startMatch(now, true);
    } else if (m.state === STATE.PLAYING) {
      if (this.endReq) this.endMatch(now, this.endReq.winner, this.endReq.reason);
      else if (this.timeLimit && now >= m.endsAt) this.endMatch(now, null, 'time');
    } else if (now >= m.nextAt) this.nextRound(now);
    this.endReq = null;
  }

  startMatch(now, resetScores) {
    const m = this.match;
    m.state = STATE.PLAYING; m.startedAt = now; m.endsAt = this.timeLimit ? now + this.timeLimit : 0;
    if (resetScores) {
      for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.streak = 0; p.lastKillAt = 0; p.gg = 0; }
      this.rosterDirty = true;
    }
    this.events.push(['start', m.round]);
  }

  // 排名：擊殺多的在前；同分比死亡少；再同分比誰先拿到最後一次擊殺。武器輪替先比序列進度。
  ranking() {
    const list = Array.from(this.players.values());
    const seq = !!this.mode.sequence;
    list.sort((x, y) => {
      if (seq && y.gg !== x.gg) return y.gg - x.gg;
      if (y.kills !== x.kills) return y.kills - x.kills;
      if (x.deaths !== y.deaths) return x.deaths - y.deaths;
      if (x.lastKillAt !== y.lastKillAt) return x.lastKillAt - y.lastKillAt;
      return x.id - y.id;
    });
    return list;
  }

  endMatch(now, winner, reason) {
    const m = this.match;
    const rank = this.ranking();
    if (!winner) winner = rank.length && (rank[0].kills > 0 || rank[0].gg > 0) ? rank[0] : null;   // 沒有人拿到任何擊殺就沒有贏家
    m.state = STATE.ENDED; m.nextAt = now + this.intermission;
    this.bullets.length = 0; this.grenades.length = 0;
    for (const p of this.players.values()) {
      this.releaseAll(p);
      p.swing = null; p.sk = 0; p.air = null; p.focus = null; p.bn = null; p.hw = null; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
      this.breakCombo(p);
    }
    const table = rank.map(p => [p.id, p.name, p.kills, p.deaths, p.gg]);
    const summary = {
      room: this.id, mode: this.mode.id, map: this.map.id, reason, round: m.round,
      duration: Math.round(now - m.startedAt),
      winner: winner ? { id: winner.id, pid: winner.pid, name: winner.name, kills: winner.kills, deaths: winner.deaths } : null,
      players: rank.map(p => ({ id: p.id, pid: p.pid, name: p.name, kills: p.kills, deaths: p.deaths }))
    };
    this.lastResult = summary;
    this.events.push(['end', winner ? winner.id : 0, reason, table, this.intermission]);
    for (const p of rank) this.flushStats(p, !p.gone, p === winner);
    if (this.hooks.onMatchEnd) { try { this.hooks.onMatchEnd(summary); } catch (e) { /* 紀錄失敗不影響對戰 */ } }
  }

  nextRound(now) {
    const m = this.match;
    m.round++;
    if (this.mode.rotateMap && !this.fixedMap) {
      const i = MAPS.order.indexOf(this.map.id);
      this.map = MAPS.get(MAPS.order[(i + 1) % MAPS.order.length]);
    }
    this.bullets.length = 0; this.grenades.length = 0; this.smokes.length = 0; this.collapses.length = 0; this.fogs.length = 0; this.spears.length = 0; this.frosts.length = 0; this.fxVer++;
    this.setupMap();
    this.events.push(['map', this.map.id]);
    for (const p of this.players.values()) {
      p.kills = 0; p.deaths = 0; p.streak = 0; p.lastKillAt = 0; p.gg = 0; p.combo = 0;
      p.cd = zeroCd(); p.ccd = 0; p.fcd = 0; p.thrNext = 0;
      if (!p.gone) { p.acc.since = now; this.spawn(p); }
    }
    this.rosterDirty = true;
    m.state = STATE.WAITING;
    if (this.liveCount >= 2) this.startMatch(now, false);
  }

  // ------------------------------------------------------------------ 送給客戶端的資料
  flagsOf(p, now) {
    let f = 0;
    if (p.alive) f |= FL.ALIVE;
    if (now < p.invulnUntil) f |= FL.INVULN;
    if (p.blocking) f |= FL.BLOCK;
    if (p.reloadEnd) f |= FL.RELOAD;
    if (p.sk === 1) { f |= FL.CHARGE; if (now - p.skT >= SKILLS[p.skId].chargeTime) f |= FL.CHARGED; }
    if (p.moving) f |= FL.MOVING;
    if (p.sprinting) f |= FL.SPRINT;
    if (now < p.stunUntil) f |= FL.STUN;
    if (p.swing) f |= FL.SWING;
    if (p.fs) f |= FL.GRAB;
    if (p.grabbedBy) f |= FL.DOWN;
    if (p.dash) f |= FL.DASH;
    if (now < p.flinchUntil) f |= FL.FLINCH;
    if (p.buff) f |= FL.BUFF;
    if (p.chill < 1) f |= FL.CHILL;
    return f;
  }

  // [編號, 名稱, 擊殺, 死亡, 是否斷線保留中, 武器輪替進度, 角色編號（shared/characters.js 清單裡的第幾個）]
  roster() {
    const r = [];
    for (const p of this.players.values()) r.push([p.id, p.name, p.kills, p.deaths, p.gone ? 1 : 0, p.gg, p.chr.idx]);
    return r;
  }

  // 這個事件要不要送給 p：全域事件一律送；位置型事件只送給附近或有關的人（封包節流）
  evVisible(p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'die': case 'left': case 'gone': case 'back': case 'end': case 'map': case 'start': case 'gg':
        return true;
      case 'fl': return e[1] === p.id;                    // 閃光只通知本人
      case 'fy': {                                        // 角色的飛行：飛不起來（階段 0）只通知本人，起飛和落地附近的人都看得到
        if (e[1] === p.id) return true;
        if (e[2] === 0) return false;
        const fq = this.byId.get(e[1]);
        return !fq || this.near(p, fq.x, fq.y, R);
      }
      case 'hl': {                                        // 擲出去的武器：主人附近、或武器所在位置附近的人都看得到
        if (e[1] === p.id || this.near(p, e[3], e[4], R + 100)) return true;
        const hq = this.byId.get(e[1]);
        return !!hq && this.near(p, hq.x, hq.y, R);
      }
      case 'cs': {                                        // 角色技能：沒發動（階段 0）只通知本人，其他階段附近的人都看得到
        if (e[1] === p.id) return true;
        if (e[2] === 0) return false;
        const c = this.byId.get(e[1]);
        return !c || this.near(p, c.x, c.y, R);
      }
      case 'shot':
        return e[1] === p.id || this.near(p, e[3], e[4], WEAPONS[e[2]].range + 300);
      case 'be': return this.near(p, e[2], e[3], 900);
      case 'hit':
        return e[1] === p.id || e[2] === p.id || this.near(p, e[4], e[5], R);
      case 'spawn': return e[1] === p.id || this.near(p, e[2], e[3], R);
      case 'ex': case 'cx': return this.near(p, e[2], e[3], R + 100);
      default: {                                          // 以某位玩家為中心的事件：sw sk rl dry w pick got fs th combo cs
        if (e[1] === p.id || (e[0] === 'fs' && e[4] === p.id)) return true;
        const q = this.byId.get(e[1]);
        return !q || this.near(p, q.x, q.y, R);
      }
    }
  }
  near(p, x, y, r) { const dx = p.x - x, dy = p.y - y; return dx * dx + dy * dy <= r * r; }

  // 視線是否被煙霧擋住：兩人連線穿過任何一團煙，而且距離超過 revealDist
  smoked(ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (const s of this.smokes) {
      if (len2 <= s.reveal * s.reveal) continue;
      let t = len2 > 0 ? ((s.x - ax) * dx + (s.y - ay) * dy) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const cx = ax + dx * t - s.x, cy = ay + dy * t - s.y;
      if (cx * cx + cy * cy <= s.r * s.r) return true;
    }
    return false;
  }

  broadcast() {
    const now = this.time;
    const ps = [], pl = [];
    for (const p of this.players.values()) {
      if (p.gone) continue;
      // [編號, x, y, 瞄準角度, 生命, 武器, 狀態旗標] 或再多一個「正在做的動作」（0 就不送），
      // 再多一個「角色狀態」（位元，見 charBits；0 就不送，有的話前面的動作一定會送）
      const row = [p.id, r2(p.x), r2(p.y), r2(p.aim), p.hp, p.w, this.flagsOf(p, now)], act = this.actOf(p, now), pst = this.charBits(p);
      if (act || pst) row.push(act);
      if (pst) row.push(pst);
      ps.push(row);
      pl.push(p);
    }
    let sp = 0;
    for (let i = 0; i < this.supplyAt.length; i++) if (now >= this.supplyAt[i]) sp |= (1 << i);
    const ev = this.events;
    this.events = [];
    const ro = this.rosterDirty ? this.roster() : null;
    this.rosterDirty = false;
    const gr = this.grenades.length ? this.grenades.map(g => [g.id, g.code, r1(g.x), r1(g.y)]) : null;
    const m = this.match;
    const remain = m.state === STATE.PLAYING ? (m.endsAt ? Math.max(0, Math.ceil(m.endsAt - now)) : -1)
      : (m.state === STATE.ENDED ? Math.max(0, Math.ceil(m.nextAt - now)) : -1);
    const mm = [m.state, remain, m.round];
    const hideDist = THROWABLES.flash.hideDist;
    let items = null, smokes = null, fogs = null, frosts = null;

    for (const p of pl) {
      if (!p.socket) continue;
      // 閃光與煙霧：伺服器直接不送看不到的人，客戶端想偷看也沒有資料
      let rows = ps;
      const blind = p.alive && now < p.flashUntil;
      if (p.alive && (blind || this.smokes.length)) {
        rows = [];
        for (let i = 0; i < pl.length; i++) {
          const q = pl[i];
          if (q !== p && q.alive) {
            if (blind && !this.near(p, q.x, q.y, hideDist)) continue;
            if (this.smokes.length && this.smoked(p.x, p.y, q.x, q.y)) continue;
          }
          rows.push(ps[i]);
        }
      }
      const a = p.ammo[p.w], w = WEAPONS[p.w], ks = this.kOf(p);
      const msg = {
        t: this.tick, p: rows, sp, m: mm,
        me: {
          a: p.ack,
          st: r2(p.st), ex: p.ex,
          m: a ? a.mag : -1, r: a ? a.res : -1,
          ks,                                              // 手上這把武器的技能列 [Q, E, C]
          cds: [this.cdOf(p, ks, 0, now), this.cdOf(p, ks, 1, now), this.cdOf(p, ks, 2, now)],
          ch: p.sk === 1 ? Math.min(1, (now - p.skT) / SKILLS[p.skId].chargeTime) : 0,
          sk: p.sk, ss: p.sk === 1 ? p.skSlot : -1,        // 蓄力中：是哪一個技能欄
          fo: p.focus ? Math.max(0, r2(p.focus.until - now)) : 0,   // 瞄準眉心還剩幾秒
          cc: p.chr.skill && this.mode.skills !== false ? Math.max(0, r2(p.ccd - now)) : -1,   // 角色技能的冷卻（-1 = 沒有技能）
          cf: p.hw ? Math.max(0, r2(p.hw.t0 + p.chr.skill.charge - now)) : p.bn ? Math.max(0, r2(p.bn.until - now)) : (p.buff ? Math.max(0, r2(p.buff.until - now)) : (p.regen ? Math.max(0, r2(p.regen.until - now)) : 0)),   // 角色技能的效果還剩幾秒
          rl: p.reloadEnd ? Math.max(0, r2((p.reloadEnd - now) / w.reload)) : 0,
          ra: p.alive ? 0 : Math.max(0, r2(Math.min(99, p.respawnAt - now))),
          ar: p.armor,
          sl: p.slots,
          th: p.thr.id ? [THROWABLES[p.thr.id].code, p.thr.n] : [0, 0],
          fb: blind ? r2(p.flashUntil - now) : 0,
          cb: p.combo,
          gg: p.gg
        }
      };
      // 角色被動（血之歡喜）：bl 層數、bh 已經幾秒沒造成傷害、mh 現在的生命上限（增益、減益會改它）
      if (p.bf) { msg.me.bl = p.bf.n; msg.me.bh = r1(Math.max(0, now - p.bf.last)); msg.me.mh = p.maxHp; }
      // 食人巫術：mh 現在的生命上限（殺夠多人會提高）、dk 這一條命殺了幾個人
      if (p.chr.devour) { msg.me.mh = p.maxHp; msg.me.dk = p.dk; }
      if (p.chill < 1) msg.me.cm = r2(p.chill);                   // 站在別人的寒氣裡：移動速度倍率（移動預測要用）
      // 角色的飛行：fc 冷卻還剩幾秒（沒有飛行的角色、不能用技能的模式不送）
      if (p.chr.flight && this.mode.skills !== false) msg.me.fc = Math.max(0, r2(p.fcd - now));
      // 事件：只送跟這位玩家有關或在附近的
      if (ev.length) {
        let out = null;
        for (let i = 0; i < ev.length; i++) {
          if (this.evVisible(p, ev[i])) { if (out) out.push(ev[i]); }
          else if (!out) out = ev.slice(0, i);
        }
        const list = out || ev;
        if (list.length) msg.e = list;
      }
      if (ro) msg.ro = ro;
      if (gr) msg.g = gr;
      if (p.itVer !== this.itVer) { msg.it = items || (items = this.itemList()); p.itVer = this.itVer; }
      if (p.fxVer !== this.fxVer) {
        msg.sm = smokes || (smokes = this.smokes.map(s => [s.x, s.y, s.r, r1(s.until - now)]));
        // 死亡留下的霧：[x, y, 半徑, 還剩幾秒, 留下霧的角色編號]
        msg.fg = fogs || (fogs = this.fogs.map(f => [f.x, f.y, f.r, r1(f.until - now), f.ch]));
        // 寒氣：[x, y, 半徑, 還剩幾秒, 武器是不是還插在這裡, 武器插著的角度, 留下寒氣的人]
        msg.fz = frosts || (frosts = this.frosts.map(f => [f.x, f.y, f.r, r1(f.until - now), f.stuck ? 1 : 0, r2(f.ang || 0), f.o]));
        p.fxVer = this.fxVer;
      }
      p.socket.emit('s', msg);
    }
  }

  cdOf(p, ks, slot, now) {
    const id = ks[slot];
    return id ? Math.max(0, r2(p.cd[id] - now)) : -1;
  }

  // 加入時回給客戶端的房間資訊
  info(p) {
    return {
      mode: this.mode.id, map: this.map.id, legacy: this.legacy,
      loadout: p.lo, free: p.free, skills: this.kOf(p), fk: p.fk, slots: p.slots, ch: p.chr.id,
      match: [this.match.state, 0, this.match.round]
    };
  }

  // ------------------------------------------------------------------ 只在 PA_TEST_HOOKS=1 時可用（自動化測試用）
  debug(p, d) {
    if (!this.testHooks || !d || typeof d !== 'object') return null;
    const now = this.time;
    switch (d.cmd) {
      case 'tp':
        if (Number.isFinite(d.x) && Number.isFinite(d.y)) { p.x = d.x; p.y = d.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.tick; }
        if (Number.isFinite(d.aim)) p.aim = d.aim;
        break;
      case 'hp': if (Number.isFinite(d.hp)) p.hp = d.hp; break;
      case 'armor': if (Number.isFinite(d.v)) p.armor = d.v; break;
      case 'noinvuln': p.invulnUntil = 0; break;
      case 'cd0': p.cd = zeroCd(); p.ccd = 0; p.fcd = 0; p.thrNext = 0; p.grabImmuneUntil = 0; break;
      case 'supplies': this.supplyAt = this.supplyAt.map(() => 0); break;
      case 'ammo': {
        const a = p.ammo[p.w];
        if (a && Number.isInteger(d.mag) && Number.isInteger(d.res)) { a.mag = d.mag; a.res = d.res; }
        break;
      }
      case 'blood':                                       // 被動的層數（n）、已經幾秒沒造成傷害（idle）
        if (p.bf) {
          if (Number.isFinite(d.n)) p.bf.n = Math.max(0, Math.min(p.bf.P.max, Math.round(d.n)));
          if (Number.isFinite(d.idle)) p.bf.last = now - d.idle;
          p.bf.stage = this.feastStage(p.bf, now);
          this.syncFeast(p);
        }
        break;
      case 'reset':
        this.releaseAll(p);
        p.bn = null;
        if (p.thrown || this.frosts.some(f => f.o === p.id)) {      // 擲出去的武器、留下的寒氣一起收掉
          this.spears = this.spears.filter(s => s.o !== p.id); this.frosts = this.frosts.filter(f => f.o !== p.id); this.fxVer++;
        }
        p.hw = null; p.thrown = false; p.dk = 0; p.eat = null; p.chill = 1;
        if (p.gorged) { p.gorged = false; if (p.chr.devour) p.maxHp -= p.chr.devour.hpBonus; }
        if (p.bf) { p.bf.n = 0; p.bf.acc = 0; p.bf.stage = 0; p.bf.last = now; p.bf.dec = p.bf.rg = p.bf.dr = 0; this.syncFeast(p); }
        if (p.alive) p.hp = p.maxHp;
        p.stunUntil = 0; p.swing = null; p.blocking = false; p.sk = 0; p.focus = null; p.landUntil = 0; p.chold = null;
        p.cd = zeroCd(); p.ccd = 0; p.fcd = 0; p.fPressT = -1; p.lz = 0; p.buff = null; p.regen = null; p.cPressT = -1; p.altPressT = -1;
        p.reloadEnd = 0; p.invulnUntil = 0; p.kvx = 0; p.kvy = 0; p.st = p.eq.stMax; p.ex = 0;
        p.firePressT = -1; p.swapUntil = 0; p.lockUntil = 0; p.flinchUntil = 0; p.flashUntil = 0; p.grabImmuneUntil = 0;
        p.kPressT = [-1, -1, -1]; p.thrPressT = -1; p.thrNext = 0; p.chainStep = -1; p.bloom = 0;
        p.combo = 0; p.comboShot = 0; p.armor = p.eq.armor; p.hFrom = this.tick;
        for (let i = 0; i < WEAPONS.length; i++) {
          if (p.ammo[i]) { p.ammo[i].mag = WEAPONS[i].mag; p.ammo[i].res = this.resCap(p, i); }
          p.nextFire[i] = 0;
        }
        break;
      case 'crit': if (d.mode === 'off' || d.mode === 'always' || d.mode === 'normal') this.critMode = d.mode; break;
      case 'loadout':                                     // 立刻換成指定的配置（正式環境只能在大廳改）
        p.free = false; p.lo = Loadout.normalize(d.loadout, { testChars: true }); this.equip(p); p.w = p.slots[0];
        p.hp = Math.min(p.hp, p.maxHp); this.rosterDirty = true;      // 配置裡的角色可能變了：名單要重送
        break;
      case 'char':                                        // 自由軍火玩家指定角色（正式環境只能在大廳的配置裡選）
        if (CHARS.has(d.id)) {
          p.freeC = d.id;
          if (!p.free) p.lo.c = d.id;
          const w0 = p.w; this.equip(p); if (!p.slots || p.slots.indexOf(w0) >= 0) p.w = w0;
          if (!this.canCarry(p, p.w)) p.w = p.slots ? p.slots[0] : FISTS;       // 換成（或換掉）只能用專屬武器的角色
          p.hp = Math.min(p.hp, p.maxHp); p.ccd = 0; p.buff = null; p.regen = null; p.chold = null; this.rosterDirty = true;
        }
        break;
      case 'skills':                                      // 自由軍火玩家指定拳頭的三個技能
        if (Array.isArray(d.k)) { p.freeK = Loadout.fistPicks(d.k); if (p.free) p.fk = p.freeK.slice(); }
        break;
      case 'weapon':                                      // 直接把指定的武器放到手上（測試撿來的武器帶不帶技能用）
        if (WIDX[d.id] !== undefined && (WEAPONS[WIDX[d.id]].type === 'gun' || WEAPONS[WIDX[d.id]].type === 'melee')) {
          const idx = WIDX[d.id];
          if (p.slots && p.slots.indexOf(idx) < 0) p.slots.push(idx);
          this.setWeapon(p, idx); p.swapUntil = 0;
        }
        break;
      case 'aimd': if (Number.isFinite(d.d)) p.aimD = d.d; break;
      case 'thr':
        if (THROWABLES[d.id]) { p.freeT = d.id; p.thr = { id: d.id, n: Number.isInteger(d.n) ? d.n : THROWABLES[d.id].count }; p.thrNext = 0; }
        break;
      case 'lag': p.lagOverride = Number.isFinite(d.ms) ? d.ms : null; break;
      case 'flash': p.flashUntil = now + (Number.isFinite(d.t) ? d.t : 1); break;
      case 'gg': if (Number.isInteger(d.n)) { p.gg = d.n; this.equip(p); p.w = p.slots[0]; } break;
      case 'kills': if (Number.isInteger(d.n)) { p.kills = d.n; this.rosterDirty = true; } break;
      case 'item':                                        // 在指定位置放一個掉落物
        if (KIND[d.kind] && Number.isFinite(d.x) && Number.isFinite(d.y)) {
          let sub = 0, mag = 0, res = 0;
          if (d.kind === 'weapon' && WIDX[d.sub] !== undefined) { sub = WIDX[d.sub]; const w = WEAPONS[sub]; if (w.type === 'gun') { mag = w.mag; res = w.reserve; } }
          if (d.kind === 'throw' && THROWABLES[d.sub]) sub = THROWABLES[d.sub].code;
          const id = this.nextItemId++;
          this.items.set(id, { id, x: d.x, y: d.y, kind: KIND[d.kind], sub, mag, res, pt: null, until: now + (Number.isFinite(d.life) ? d.life : CFG.DROP_LIFETIME) });
          this.itVer++;
        }
        break;
      case 'items':                                       // 所有固定刷新點立刻補貨
        for (const pt of this.points) if (!this.items.has(pt.id)) { pt.respawnAt = 0; this.spawnPoint(pt); }
        break;
      case 'match':                                       // 調整比賽：time = 剩餘秒數, score = 擊殺上限, inter = 結算秒數, start = 一個人也開始
        if (d.limits !== undefined) this.limits = !!d.limits;
        if (Number.isFinite(d.score)) this.scoreLimit = d.score;
        if (Number.isFinite(d.inter)) { this.intermission = d.inter; if (this.match.state === STATE.ENDED) this.match.nextAt = now + d.inter; }
        if (d.start && this.match.state === STATE.WAITING) this.startMatch(now, true);
        if (Number.isFinite(d.time)) { this.timeLimit = d.time; if (this.match.state === STATE.PLAYING) this.match.endsAt = now + d.time; }
        break;
    }
    return {
      id: p.id, x: p.x, y: p.y, aim: p.aim, hp: p.hp, alive: p.alive, w: p.w,
      ammo: p.ammo[p.w], st: p.st, sk: p.sk, kills: p.kills, deaths: p.deaths,
      invuln: now < p.invulnUntil, stunned: now < p.stunUntil, time: now, tick: this.tick,
      bullets: this.bullets.length,
      cds: SKILL_IDS.reduce((o, id) => { o[id] = Math.max(0, p.cd[id] - now); return o; }, {}),
      act: this.actOf(p, now), skId: p.sk === 1 ? p.skId : null, air: !!p.air, focus: !!p.focus, fk: p.fk, aimD: p.aimD,
      armor: p.armor, combo: p.combo, streak: p.streak, flags: this.flagsOf(p, now),
      fs: p.fs ? { id: p.fs.id, target: p.fs.target, n: p.fs.n, t: now - p.fs.t0 } : null,
      grabbedBy: p.grabbedBy, dash: !!p.dash, slots: p.slots, k: this.kOf(p), thr: { id: p.thr.id, n: p.thr.n },
      flashed: Math.max(0, p.flashUntil - now), gg: p.gg, lo: p.lo, free: p.free,
      items: this.items.size, grenades: this.grenades.length, smokes: this.smokes.length,
      match: { state: this.match.state, round: this.match.round, left: this.match.endsAt ? this.match.endsAt - now : -1, map: this.map.id, mode: this.mode.id },
      crit: this.critMode, rw: this.rewindTicks(p),
      chr: p.chr.id, maxHp: p.maxHp, ccd: Math.max(0, p.ccd - now), buff: p.buff ? p.buff.until - now : 0, regen: p.regen ? p.regen.left : 0,
      fcd: Math.max(0, p.fcd - now), fly: !!(p.air && p.air.fly),
      bf: p.bf ? { n: p.bf.n, stage: p.bf.stage, mask: p.bf.mask, idle: now - p.bf.last } : null, bn: p.bn ? p.bn.until - now : 0,
      hw: !!p.hw, thrown: p.thrown, dk: p.dk, gorged: p.gorged, eat: p.eat ? p.eat.left : 0, chill: p.chill, blocking: p.blocking,
      spears: this.spears.map(s => ({ o: s.o, ph: s.ph, x: s.x, y: s.y, left: s.left })), frosts: this.frosts.map(f => ({ x: f.x, y: f.y, r: f.r, left: f.until - now, stuck: f.stuck })),
      chold: !!p.chold, collapses: this.collapses.length, fogs: this.fogs.map(f => ({ x: f.x, y: f.y, r: f.r, left: f.until - now }))
    };
  }
}

module.exports = { Room, STATE, KIND };
