'use strict';
/*
 * PIXEL ARENA - 電腦對手（單機模式用）
 *
 * 電腦對手跟真人玩家走同一條路：每個 tick 送一筆 [序號, 按鍵, 瞄準角度, 準心距離] 給 room.onInput()，
 * 換武器、裝填、撿補給也是呼叫 room.onSwitch() / onReload() / onUse()，和真人的封包進到同樣的函式。
 * 冷卻、彈藥、傷害、碰撞、視線全部照伺服器原本的規則，電腦對手沒有任何特權。
 * 難度只影響：反應時間、瞄準誤差、轉身速度、視野大小、出技能和丟投擲物的頻率。
 *
 * V0.7 起電腦對手也是選一個角色：武器是角色的專屬武器，Q / E / C 放的是角色的主動技能。
 * 電腦對手看的是 room.kOf()（沿用武器技能的格子）和 room.cOf()（角色自己的技能），跟真人的技能列是同一份。
 *
 * 用法：
 *   const Bots = require('./bots.js');
 *   const bot = new Bots.Bot(room, player, 'normal');     // player = room.addPlayer(...) 回傳的玩家
 *   每個 tick 在 room.step() 之前呼叫 bot.tick()；被打到時呼叫 bot.hurt(攻擊者編號)。
 */
const CFG = require('../shared/config.js');
const W = require('../shared/weapons.js');
const HeistBot = require('./heistbot.js');
const FlagBot = require('./flagbot.js');        // V0.69：奪旗  // V0.22：偷禮物模式往哪裡走
const RuyiBot = require('./ruyibot.js');      // V0.68
const FateBot = require('./fortunabot.js');  // V0.33：福爾圖娜
const OrderBot = require('./orderbot.js');  // V0.42：照隊長的指令
const MODES = require('../shared/modes.js');
const BatonBot = require('./batonbot.js');  // V0.47：樂團指揮
const HexBot = require('./hexbot.js');      // V0.16：瞄準 → 畫法陣 → 射擊的武器（魔彈射手）

const Edge = require('./edge.js');          // V0.60：不要自己衝下東京塔
const STATUS = require('../shared/status.js');
const CHARS = require('../shared/characters.js');
const { WEAPONS, SKILLS, THROWABLES, Loadout } = W;
const FISTS = W.weaponConfig.fists;
const IN = CFG.IN, DT = CFG.DT, PR = CFG.PLAYER_R;
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const MOVE_BITS = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT;
const KIND = { weapon: 1, ammo: 2, med: 3, armor: 4, throw: 5 };     // 和 room.js 的 KIND 相同
const ENDED = 2;
const D2R = Math.PI / 180;
const TAU = Math.PI * 2;

function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }
function normAngle(a) { a %= TAU; if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU; return a; }
function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

// ------------------------------------------------------------------ 難度
const LEVELS = {
  easy: {
    id: 'easy', name: '簡單',
    react: 0.7,        // 看到人之後多久才開火（秒）
    aimErr: 10,        // 瞄準誤差（度，標準差）
    turn: 0.12,        // 每個 tick 最多轉幾弧度
    lead: 0.25,        // 預判移動的比例
    viewPad: -50,      // 視野（以畫面範圍為準，正數看得更遠）
    skillP: 0.3,       // 時機對時出技能的機率（每 0.6 秒判斷一次）
    throwP: 0.12,      // 時機對時丟投擲物的機率（每秒判斷一次）
    strafe: 0.35,      // 交戰時左右閃的機率
    dodge: 0.3,        // 看到手榴彈會躲開的機率
    burst: [0.45, 0.45], // 全自動武器：射多久、停多久（秒）
    semiGap: 0.28,     // 半自動武器兩發之間至少多等幾秒
    hunt: 0.5, spot: 0.04, lure: 0.9,         // 沒看到人時直接去找最近的人的機率（其餘時間隨便晃）；spot / lure（V0.17）：偽裝的人在附近走動（沒有腳步聲）時每秒看穿的機率、聽到假聲音會過去看的機率
    cover: 0           // 血少時會不會先退
  },
  normal: {
    id: 'normal', name: '普通',
    react: 0.38, aimErr: 5, turn: 0.22, lead: 0.7, viewPad: 0,
    skillP: 0.65, throwP: 0.3, strafe: 0.7, dodge: 0.7, burst: [0.9, 0.25], semiGap: 0.1, hunt: 0.8, spot: 0.12, lure: 0.75, cover: 0.5
  },
  hard: {
    id: 'hard', name: '困難',
    react: 0.2, aimErr: 2.2, turn: 0.4, lead: 1, viewPad: 30,
    skillP: 1, throwP: 0.5, strafe: 0.95, dodge: 1, burst: null, semiGap: 0, hunt: 1, spot: 0.25, lure: 0.5, cover: 1
  }
};
const LEVEL_IDS = ['easy', 'normal', 'hard'];

// 各種槍想保持的交戰距離（px）
const BAND = {
  secknife: [70, 200],                 // V0.71：匕首
  autocannon: [150, 330], lightmissile: [170, 400],      // 獵犬（V0.64）：射程是優勢，血很薄，離遠一點打
  shotgun: [45, 100], smg: [75, 165], pistol: [100, 210], revolver: [110, 220],
  rifle: [130, 250], lmg: [140, 270], sniper: [190, 380],
  phgun: [40, 165],               // 魅影抽到槍（V0.43）：射程 220，不用退開，下一把就是近戰了
  nightfeast: [70, 170],          // 吸血鬼的夜宴（V0.7.1）：射程短，貼近一點打
  dirge: [120, 200],              // 女妖的咒言（V0.51）：血薄，保持距離
  scroll: [110, 200],             // 巫妖的卷軸（V0.8）：血薄，保持距離
  magicbullet: [170, 320],        // 魔彈射手的魔彈（V0.16）：怎麼用在 hexbot.js，這裡只給沒辦法瞄準的時候走位用
  gluttony: [70, 160]             // 魅魔的暴食的渴望（V0.12）：射程 200，中距離邊打邊回血
};

// 電腦對手的配置（都會經過 Loadout.normalize，和真人一樣）：角色 + 投擲物 + 裝備。只用正式角色，輪流出。
const ARCHETYPES = [
  { c: 'vampire', t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
  { c: 'wendigo', t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'ammo_rig' } },
  { c: 'vampire', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } },
  { c: 'wendigo', t: 'smoke', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' } },
  { c: 'vampire', t: 'smoke', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' } },
  { c: 'wendigo', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'ammo_rig' } },
  // V0.8：巫妖
  { c: 'lich', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' } },
  { c: 'lich', t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
  // V0.11：杜拉罕
  { c: 'dullahan', t: 'flash', e: { h: null, b: 'light_vest', x: 'mobility' } },
  { c: 'dullahan', t: 'frag', e: { h: null, b: 'heavy_vest', x: 'mobility' } },
  // V0.12：魅魔
  { c: 'succubus', t: 'flash', e: { h: null, b: 'light_vest', x: 'mobility' } },
  { c: 'succubus', t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' } },
  // V0.18：魔彈射手、皮行者（交錯排）。boss: false = Boss 模式的電腦隊友不用（見 pickLoadout）
  { c: 'marksman', t: 'frag', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'skinwalker', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'marksman', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'skinwalker', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.21：聖誕魔人
  { c: 'yulefiend', t: 'flash', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  { c: 'yulefiend', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.27：巫女
  { c: 'miko', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'miko', t: 'frag', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.33：福爾圖娜
  { c: 'fortuna', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'fortuna', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.43：魅影
  { c: 'phantom', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'phantom', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.45：歌利亞
  { c: 'goliath', t: 'flash', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  { c: 'goliath', t: 'smoke', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  // V0.47：樂團指揮。team: true = 只有有隊友的模式才會選（自由混戰、限時死鬥…不選）
  { c: 'conductor', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false, team: true },
  { c: 'conductor', t: 'flash', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' }, boss: false, team: true },
  // V0.51：女妖
  { c: 'banshee', t: 'smoke', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'banshee', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.62：快樂玫瑰
  { c: 'happyrose', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'happyrose', t: 'smoke', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.63：林德蠕龍
  { c: 'lindworm', t: 'smoke', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  { c: 'lindworm', t: 'frag', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  // V0.64：獵犬
  { c: 'hound', t: 'frag', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  { c: 'hound', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  // V0.66：月面騎士（Boss 模式的電腦隊友不用：強光對 Boss 沒有用，難度也是照原本那幾個角色量的）
  { c: 'lunarknight', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'lunarknight', t: 'frag', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  // V0.71：傷害控制（Boss 模式的電腦隊友不用：電擊對 Boss 沒有用，難度也是照原本那幾個角色量的）
  { c: 'damagecontrol', t: 'flash', e: { h: 'helmet', b: 'light_vest', x: 'mobility' }, boss: false },
  { c: 'damagecontrol', t: 'frag', e: { h: 'tac_helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  // V0.68：如意——只有一筆，同一隊最多一個電腦選他；team: true = 沒有隊友的模式不選
  { c: 'ruyi', t: 'smoke', e: { h: 'helmet', b: null, x: 'mobility' }, boss: false, team: true },
  // V0.67：禁軍（Boss 模式的電腦隊友不用：難度是照原本那幾個角色量的）
  { c: 'imperial', t: 'frag', e: { h: 'helmet', b: 'heavy_vest', x: 'mobility' }, boss: false },
  { c: 'imperial', t: 'flash', e: { h: 'tac_helmet', b: 'light_vest', x: 'mobility' }, boss: false }
];
const NAMES = ['鐵鴉', '灰狼', '赤狐', '黑熊', '夜梟', '石蜥', '鋼蠍', '野豬', '雪豹', '毒蛇', '獵鷹', '狂牛', '銀蛛', '鐵鯊', '刺蝟'];
const NAME_PREFIX = '電腦·';

// ------------------------------------------------------------------ 尋路（每張地圖算一次）
const CELL = 8;                 // 尋路格子大小（px）：節點在 (i*8, j*8)，一格寬的走道中間一定有節點
const NAV_R0 = PR + 0.6;        // 節點周圍要留多少空間才算走得過去
const ROOMY = 190;              // V0.64：一塊路線至少要這麼多個節點才算「出得去」（Nav.roomy）
const wideCache = new Map();    // V0.64：給車輛用的（要留的空間比較大）：半徑 -> (地圖物件 -> Nav)
const navCache = new Map();     // 地圖物件 -> Nav（V0.60 的東京每個房間各有一份地圖，但是路都一樣：用 map.tokyo 當鑰匙，大家共用一份）

class Nav {
  // r（V0.64）：這份路線是給多大的身體走的（不給 = 一般人）。車輛（半徑 13）走不過一格寬的縫，要另外一份
  constructor(map, r) {
    this.map = map; const NAV_R = r ? r + 0.6 : NAV_R0;
    const K = this.tokyo = map.tokyo || null;          // V0.60：軌道不當成路（真的站在軌道上的人，最近的節點就是月台邊）
    const cols = this.cols = Math.floor(map.PW / CELL) + 1;
    const rows = this.rows = Math.floor(map.PH / CELL) + 1;
    const N = cols * rows;
    const walk = this.walk = new Uint8Array(N);
    let open = 0;
    const off = map.doors.filter(d => d.type === 'wreck' && d.open);      // V0.54：水晶燈的殘骸平常不在，路線一律當作它在（從旁邊繞過去）
    for (const d of off) map.setDoor(d.id, false);
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const x = i * CELL, y = j * CELL;
        if (x < NAV_R || y < NAV_R || x > map.PW - NAV_R || y > map.PH - NAV_R) continue;
        if (!map.circleBlocked(x, y, NAV_R) && !(K && K.onTrack(x, y))) { walk[j * cols + i] = 1; open++; }
      }
    }
    for (const d of off) map.setDoor(d.id, true);
    this.open = open;
    // V0.73：走得過去但是不划算的格子（戰壕的鐵絲網）：這一格算幾格路。沒有的地圖是 null，和以前一樣
    this.tax = null; if (map.war) { this.tax = new Uint8Array(N).fill(1); for (let k = 0; k < N; k++) if (map.war.wired((k % cols) * CELL, ((k / cols) | 0) * CELL)) this.tax[k] = 5; }
    // 樓層連接（V0.60）：hops[踏板的節點] = 走進去會到哪個節點；back = 反過來。cost 換算成幾格路
    this.hops = null;
    if (K) {
      this.hops = new Map(); this.back = new Map();
      for (const l of K.links) { const a = this.nearest(l.cx, l.cy), o = K.links[l.to].land, b = this.nearest(o.x, o.y), c = 3 + l.wait * 10; this.hops.set(a, { l, to: b, cost: c }); if (!this.back.has(b)) this.back.set(b, []); this.back.get(b).push({ from: a, cost: c }); }
    }
    this.g = new Float32Array(N);
    this.f = new Float32Array(N);
    this.from = new Int32Array(N);
    this.stamp = new Uint32Array(N);
    this.done = new Uint32Array(N);
    this.gen = 0;
    this.heap = [];
  }

  static of(map, r) {
    const key = map.tokyo || map.trench || map, cache = r > PR ? (wideCache.get(r) || (wideCache.set(r, new Map()), wideCache.get(r))) : navCache; let n = cache.get(key);
    if (!n) { n = new Nav(map, r > PR ? r : 0); cache.set(key, n); }
    return n;
  }

  /*
   * V0.64：節點連成幾塊、每一塊多大（第一次問才算）。車走的那一份路線會被窄的地方切成好幾塊——出生點、要去的地方落在一小塊裡面的話，車就出不來。
   *   roomy(k)      這個節點所在的那一塊夠不夠大（至少 ROOMY 個節點，約 110 × 110 px）
   *   spotFor(x, y) (x, y) 附近、在夠大的那一塊裡的位置；本來就是就回傳原地（找不到也回傳原地）
   */
  blocks() {
    if (this.lab) return this.lab;
    const N = this.cols * this.rows, cols = this.cols, rows = this.rows, walk = this.walk, lab = this.lab = new Int32Array(N).fill(-1), size = this.blockSize = [];
    for (let s = 0; s < N; s++) {
      if (!walk[s] || lab[s] >= 0) continue;
      const c = size.length, st = [s]; let n = 0; lab[s] = c;
      while (st.length) {
        const k = st.pop(), i = k % cols, j = (k / cols) | 0; n++;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
          const nk = nj * cols + ni; if (!walk[nk] || lab[nk] >= 0 || (di && dj && (!walk[j * cols + ni] || !walk[nj * cols + i]))) continue;
          lab[nk] = c; st.push(nk);
        }
      }
      size.push(n);
    }
    return lab;
  }
  roomy(k) { const lab = this.blocks(); return k >= 0 && lab[k] >= 0 && this.blockSize[lab[k]] >= ROOMY; }
  spotFor(x, y) {
    const k = this.nearest(x, y), cols = this.cols;
    if (k >= 0 && this.roomy(k) && Math.hypot((k % cols) * CELL - x, ((k / cols) | 0) * CELL - y) <= CELL * 1.5) return { x, y };
    const ci = Math.round(x / CELL), cj = Math.round(y / CELL); let best = -1, bd = Infinity;
    for (let r = 1; r <= 40 && best < 0; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= cols || j >= this.rows) continue;
      const q = j * cols + i; if (!this.walk[q] || !this.roomy(q)) continue;
      const d = (i * CELL - x) ** 2 + (j * CELL - y) ** 2; if (d < bd) { bd = d; best = q; }
    }
    return best < 0 ? { x, y } : { x: (best % cols) * CELL, y: ((best / cols) | 0) * CELL };
  }

  // 離 (x, y) 最近、走得到的節點（找不到回傳 -1）
  nearest(x, y) {
    const ci = Math.round(x / CELL), cj = Math.round(y / CELL);
    let best = -1, bestD = Infinity;
    for (let r = 0; r <= 6 && best < 0; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r) continue;
          if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) continue;
          const k = j * this.cols + i;
          if (!this.walk[k]) continue;
          const d = (i * CELL - x) ** 2 + (j * CELL - y) ** 2;
          if (d < bestD) { bestD = d; best = k; }
        }
      }
    }
    return best;
  }

  /*
   * A*（八方向；斜走時兩邊都要空，避免切牆角）。回傳路徑點 [x0, y0, x1, y1, ...]（不含起點）。
   * 到不了就回傳離終點最近的那一段；完全沒辦法就回傳 null。
   */
  // V0.60：從 (x, y) 到另一層的 (gx, gy) 先走哪一個連接。回傳 { l, d }（d = 大概多遠）
  route(x, y, gx, gy, deep) {
    const K = this.tokyo, a = K.floorAt(x, y), b = K.floorAt(gx, gy); if (a < 0 || b < 0 || a === 3 || b === 3) return null;
    let best = null;
    for (const l of K.links) {
      if (l.f !== a) continue; const o = K.links[l.to], here = Math.hypot(l.cx - x, l.cy - y) + 20 + l.wait * 80; let rest;
      if (o.f === b) rest = Math.hypot(o.land.x - gx, o.land.y - gy); else if (deep) continue; else { const r = this.route(o.land.x, o.land.y, gx, gy, true); if (!r) continue; rest = r.d; }
      if (!best || here + rest < best.d) best = { l, d: here + rest };
    }
    return best;
  }
  find(x0, y0, x1, y1, maxExpand) {
    if (this.tokyo && this.tokyo.floorAt(x0, y0) !== this.tokyo.floorAt(x1, y1)) {      // 在別層：先走到踏板上
      const r = this.route(x0, y0, x1, y1); if (!r) return null; x1 = r.l.cx; y1 = r.l.cy;
    }
    const s = this.nearest(x0, y0), t = this.nearest(x1, y1);
    if (s < 0 || t < 0) return null;
    if (s === t) { const one = [x1, y1]; one.found = true; return one; }
    const cols = this.cols, rows = this.rows, walk = this.walk, g = this.g, f = this.f, from = this.from, stamp = this.stamp, done = this.done;
    const gen = ++this.gen;
    if (gen > 4e9) { this.gen = 1; stamp.fill(0); done.fill(0); }
    const ti = t % cols, tj = (t / cols) | 0;
    const h = (k) => { const dx = Math.abs(k % cols - ti), dy = Math.abs(((k / cols) | 0) - tj); return (dx + dy) + (Math.SQRT2 - 2) * Math.min(dx, dy); };
    const heap = this.heap; heap.length = 0;
    const push = (k) => {
      heap.push(k);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (f[heap[p]] <= f[k]) break; heap[i] = heap[p]; i = p; }
      heap[i] = k;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0; const n = heap.length;
        for (;;) {
          let c = 2 * i + 1; if (c >= n) break;
          if (c + 1 < n && f[heap[c + 1]] < f[heap[c]]) c++;
          if (f[heap[c]] >= f[last]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    g[s] = 0; f[s] = h(s); from[s] = -1; stamp[s] = gen; push(s);
    let best = s, bestH = f[s], n = 0, found = false;
    const lim = maxExpand || 7000;
    while (heap.length) {
      const k = pop();
      if (done[k] === gen) continue;
      done[k] = gen;
      if (k === t) { found = true; break; }
      const hk = f[k] - g[k];
      if (hk < bestH) { bestH = hk; best = k; }
      if (++n > lim) break;
      const ki = k % cols, kj = (k / cols) | 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ki + di, nj = kj + dj;
          if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
          const nk = nj * cols + ni;
          if (!walk[nk] || done[nk] === gen) continue;
          if (di && dj && (!walk[kj * cols + ni] || !walk[nj * cols + ki])) continue;
          const ng = g[k] + (di && dj ? Math.SQRT2 : 1) * (this.tax ? this.tax[nk] : 1);
          if (stamp[nk] === gen && ng >= g[nk]) continue;
          stamp[nk] = gen; g[nk] = ng; f[nk] = ng + h(nk); from[nk] = k;
          push(nk);
        }
      }
    }
    let k = found ? t : best;
    if (k === s) return null;
    const pts = [];
    while (k >= 0 && k !== s) { pts.push(k); k = from[k]; }
    pts.reverse();
    const out = [];
    for (const q of pts) out.push((q % cols) * CELL, ((q / cols) | 0) * CELL);
    if (found) { out.push(x1, y1); }
    out.found = found;                 // false = 找不到完整的路，回傳的是離目標最近的那一段
    return out;
  }
}

// 從 (x0,y0) 直線走到 (x1,y1)，一路上半徑 r 的圓都不會卡到東西嗎
function segClear(map, x0, y0, x1, y1, r) {
  const dx = x1 - x0, dy = y1 - y0, d = Math.hypot(dx, dy);
  const n = Math.max(1, Math.ceil(d / 3));
  for (let k = 1; k <= n; k++) if (map.circleBlocked(x0 + dx * k / n, y0 + dy * k / n, r)) return false;
  if (map.war && d > 20 && !map.war.wired(x0, y0)) for (let k = 1; k <= n; k++) if (map.war.wired(x0 + dx * k / n, y0 + dy * k / n)) return false;      // V0.73：不為了抄近路穿過鐵絲網
  return true;
}

// 八個移動方向（角度 → 按鍵）
const DIRS = [];
for (let k = 0; k < 8; k++) {
  const a = k * Math.PI / 4, cx = Math.round(Math.cos(a)), cy = Math.round(Math.sin(a));
  let bits = 0;
  if (cx > 0) bits |= IN.RIGHT; if (cx < 0) bits |= IN.LEFT;
  if (cy > 0) bits |= IN.DOWN; if (cy < 0) bits |= IN.UP;
  DIRS.push({ a, cx: Math.cos(a), cy: Math.sin(a), bits });
}

// ------------------------------------------------------------------ 電腦對手
class Bot {
  constructor(room, p, level, rnd) {
    this.room = room; this.p = p;
    this.L = LEVELS[level] || LEVELS.normal;
    this.rnd = rnd || Math.random;
    this.seq = 0; this.aim = p.aim || 0;
    this.prevBits = 0;
    this.reset();
    this.phase = Math.floor(this.rnd() * 3);          // 錯開每個電腦對手做大判斷的 tick
    this.stats = { shots: 0, skills: 0, throws: 0, uses: 0, switches: 0, reloads: 0, stuck: 0, paths: 0 };
  }

  reset() {
    this.path = null; this.pathI = 0; this.pathTo = null; this.repathAt = 0;
    this.target = null; this.firstSeen = 0; this.lastSeenAt = -1e9; this.lastX = 0; this.lastY = 0;
    this.tvx = 0; this.tvy = 0; this.tpx = null; this.tpy = null;
    this.alertX = 0; this.alertY = 0; this.alertUntil = -1e9; this.alertId = 0;
    this.roam = null; this.roamUntil = 0;
    this.p.sawSkin = 0; this.spotAt = 0;                   // V0.17：看穿了哪一次偽裝（化名編號）、下一次什麼時候再看一次
    this.heard = this.room.decoyN || 0;               //        聽過的最後一個假聲音
    this.err = 0; this.errGoal = 0; this.errAt = 0;
    this.stuckX = this.p.x; this.stuckY = this.p.y; this.stuckAt = 0; this.unstickUntil = 0; this.unstickDir = 0;
    this.strafeDir = this.rnd() < 0.5 ? 1 : -1; this.strafeUntil = 0; this.standUntil = 0;
    this.nextSwitch = 0; this.preferMelee = false;
    this.skillRoll = 0; this.skillOk = false; this.throwRoll = 0; this.throwOk = false;
    this.burstAt = 0; this.burstOn = true; this.semiAt = 0;
    this.aimD = 0;
    this.lookAwayUntil = -1e9; this.lookAwayAng = 0;
    this.flee = null; this.fleeUntil = 0; this.dodged = new Set();
    this.useAt = 0; this.retreatUntil = 0; this.askSeen = 0;
    this.hx = null; this.hxKey = ''; this.hxOk = false; // V0.16：魔彈射手的瞄準（hexbot.js）；別人的法陣要不要躲
    this.order = null; this.odSpot = null;              // V0.42：隊長的指令（server/orderbot.js）
    this.swapAt = 0;                                    // 下一次換技能組的時間（V0.8，有兩套技能的角色）
    this.giftAt = 0; this.flueAt = 0; this.boxOk = new Map();      // V0.21（聖誕魔人）：下一次處理禮物、鑽煙囪；每個盒子上不上當
    this.wyGo = null; this.wySq = null; this.wyTried = null;      // V0.63：繞過／擠過敵方林德蠕龍的身體
    this.wasAlive = false;
    this.visible = [];
  }

  get level() { return this.L.id; }

  // 被打到：轉向攻擊者（只知道「從哪裡打來」，不會一直知道對方在哪）
  hurt(aid) {
    const q = aid ? this.room.byId.get(aid) : null;
    if (!q || q === this.p || !q.alive) return;
    const now = this.room.time;
    this.alertId = aid; this.alertUntil = now + 2.2;
    this.alertX = q.x + (this.rnd() - 0.5) * 30; this.alertY = q.y + (this.rnd() - 0.5) * 30;
  }

  // 衝刺要留多少體力：一般 20；拿大劍的要留下一刀的（V0.49.1），不然會一直停在 20、永遠舉不起來
  spare() { const w = WEAPONS[this.p.w]; return w.heft ? 20 + this.room.heftCost(this.p, w) : 20; }
  send(bits, aim) {
    this.aim = normAngle(aim);
    if (this.p.car) bits = this.carBits(bits);            // V0.64：開車——要去的方向換成油門和轉向
    if (this.room.tk) bits = Edge.wary(this.room, this.p, bits, this.aim, this.aimD);      // V0.60
    this.room.onInput(this.p, [++this.seq, bits & CFG.IN_MAX, Math.round(this.aim * 1000) / 1000, clamp(Math.round(this.aimD || 0), 0, 2000)]);
    this.prevBits = bits;
  }

  /*
   * V0.64：開車。電腦想的還是「往哪個方向走」（八個方向的按鍵，或 follow() 記下來的確切方向 carAng），這裡換成 W／S／A／D。
   * 沒有要走的時候把車頭轉向目標：這樣要退開、要往前都不用再轉。要退開的時候 carSteer 會直接倒車，車頭照樣對著敵人。
   */
  carBits(bits) {
    const p = this.p, q = this.target && this.target.alive ? this.target : null;
    return this.room.carDrive(p, bits, typeof this.carAng === 'number' ? this.carAng : undefined, q ? Math.atan2(q.y - p.y, q.x - p.x) : undefined);
  }
  // V0.64：坐在別人的車上——先坐著；門開著、坐夠久了或血回來了就下車；門一直關著就按 F
  rideTick(now) {
    const p = this.p, room = this.room, car = room.byId.get(p.air.cab), sat = now - p.air.t0;
    if (!car || !car.car) { this.send(0, this.aim); return; }
    const open = car.car.door === 2, slow = Math.hypot(car.cvx, car.cvy) < 25;
    if (open && sat > 1.2 && slow && !(this.prevBits & MOVE_BITS)) { this.send(IN.LEFT, this.aim); return; }
    if (!open && sat > 9 && now >= (this.useAt || 0)) { this.useAt = now + 2; room.onUse(p); }
    this.send(0, this.aim);
  }

  // ---------------------------------------------------------------- 感知
  canSee(q, now) {
    const p = this.p, room = this.room;
    if (!q.alive || q === p || q.gone || room.ally(p, q) || (q.wr && p.sawSkin !== q.wr.alias)) return false;      // V0.17：偽裝中的人，看穿以前不當成對手；隊友（V0.9 喪屍模式：真人和電腦對手同一隊）不是目標
    const dx = q.x - p.x, dy = q.y - p.y;
    if (p.flashUntil > now) {                                         // 被閃到：只看得到很近的人
      const hd = THROWABLES.flash.hideDist;
      if (dx * dx + dy * dy > hd * hd) return false;
    } else if (room.sightOf(p) && dx * dx + dy * dy > room.sightOf(p) ** 2) {      // 被「古老的窸窣」罩住（V0.8）、別人的聖誕驚魂夜（V0.21）：只看得到身邊
      return false;
    } else {
      const sniper = !!WEAPONS[p.w].sniper;
      // 視野擴大的技能（全員——處刑！蓄力、瞄準眉心）對電腦對手一樣有效
      const z = p.sk === 1 && p.skId === 'execute' ? SKILLS.execute.viewZoom : (p.focus ? SKILLS.headshot.viewZoom : (p.cst ? p.cst.k.viewZoom : p.hw && p.hw.k.kind === 'hurl' && p.hg.hurlZoom || 1));
      const hw = CFG.VIEW_W / 2 * z + this.L.viewPad + (sniper ? 60 : 0), hh = CFG.VIEW_H / 2 * z + 30 + this.L.viewPad + (sniper ? 60 : 0);
      if (Math.abs(dx) > hw || Math.abs(dy) > hh) return false;
    }
    if (!(q.lw ? room.losTo(p.x, p.y, q) : room.map.lineOfSight(p.x, p.y, q.x, q.y))) return false;      // V0.63：拖著長身體的，看得到任何一節就算看得到
    if (room.hazy && room.smoked(p.x, p.y, q.x, q.y, p, q)) return false;
    return true;
  }

  /*
   * V0.17（皮行者）：電腦對手會被騙，也看得出破綻。偽裝的人在 140 px 內、看得到、而且正在走動（沒有腳步聲）的時候，每秒照難度的 spot 擲一次；
   * 聽到假的腳步聲和槍聲：手上沒有目標的話，照難度的 lure 決定要不要過去看
   */
  suspect(now) {
    const p = this.p, room = this.room;
    if (now >= this.spotAt) {
      this.spotAt = now + 1;
      for (const q of room.players.values()) {
        if (!q.wr || q === p || !q.moving || p.sawSkin === q.wr.alias || room.ally(p, q)) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) < 140 && room.map.lineOfSight(p.x, p.y, q.x, q.y) && this.rnd() < this.L.spot) { p.sawSkin = q.wr.alias; break; }
      }
    }
    for (const d of room.decoys) {
      if (d.id <= this.heard) continue;
      this.heard = d.id;
      if (d.o === p.id || this.target || Math.hypot(d.x - p.x, d.y - p.y) > d.r || this.rnd() >= this.L.lure) continue;
      this.alertX = d.x; this.alertY = d.y; this.alertUntil = now + 4; this.alertId = 0;
    }
  }

  perceive(now) {
    this.suspect(now);
    if (this.room.hasMates()) this.tossAsk(now);
    const p = this.p;
    const vis = [];
    for (const q of this.room.players.values()) if (this.canSee(q, now)) vis.push(q);      // canSee 不算隊友（V0.9 喪屍模式）
    this.visible = vis;
    // 目標：還看得到的話繼續打同一個人；否則挑最近的（血少的人稍微優先）
    let best = null, bestS = Infinity;
    for (const q of vis) {
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      let s = d + this.room.hpSeen(p, q) * 0.6;
      if (q === this.target) s -= 90;
      if (q.id === this.alertId && now < this.alertUntil) s -= 60;
      if (now < q.invulnUntil || (q.rt && now < q.wuUntil)) s += 160;      // 剛重生還有無敵的人、三千大世界施放中的巫女（V0.28.1）先不理
      if (q.grabbedBy) s += 120;
      if (this.room.ctf) s -= FlagBot.boost(this, q);      // V0.69：扛著我們的旗的人
      if (this.room.heist) s -= HeistBot.boost(this, q);      // V0.22：背著禮物的人優先
      if (this.order) s -= OrderBot.boost(this, this.order, q);      // V0.42
      if (p.prey && p.prey.id === q.id && p.prey.sid === q.sid && !q.wr) s -= 80;      // V0.43：神明指定的人優先（披著別人的皮就認不出來）
      if (s < bestS) { bestS = s; best = q; }
    }
    if (best && best !== this.target) {
      const fresh = !this.target || now - this.lastSeenAt > 1.2;
      this.target = best;
      if (fresh) this.firstSeen = now + this.L.react * (0.8 + this.rnd() * 0.5);
      this.tpx = null;
    }
    if (best) { this.lastSeenAt = now; this.lastX = best.x; this.lastY = best.y; }
  }

  // ---------------------------------------------------------------- 每個 tick
  tick() {
    const room = this.room, p = this.p, now = room.time;
    if (!p.alive || room.match.state === ENDED) {
      if (this.wasAlive) { this.reset(); }
      this.send(0, this.aim);
      return;
    }
    if (!this.wasAlive) { this.reset(); this.wasAlive = true; this.aim = p.aim; this.stuckX = p.x; this.stuckY = p.y; this.stuckAt = now; }
    this.carAng = null;
    if (p.air && p.air.cab) { this.rideTick(now); return; }      // V0.64：坐在車上

    this.order = OrderBot.of(this);                       // V0.42：隊長的指令（沒有就是 null，下面全部照舊）
    // 感知：每 3 個 tick 全面掃一次，其他 tick 只追蹤目前的目標
    if ((room.tick + this.phase) % 3 === 0) this.perceive(now);
    else if (this.target) {
      if (this.canSee(this.target, now)) { this.lastSeenAt = now; this.lastX = this.target.x; this.lastY = this.target.y; }
      else this.target = null;
    }
    const tgt = this.target && this.target.alive && now - this.lastSeenAt < 0.05 ? this.target : null;
    if (this.target && !this.target.alive) this.target = null;

    // 目標速度（預判用）
    if (tgt) {
      if (this.tpx !== null) { this.tvx = this.tvx * 0.6 + (tgt.x - this.tpx) / DT * 0.4; this.tvy = this.tvy * 0.6 + (tgt.y - this.tpy) / DT * 0.4; }
      else { this.tvx = 0; this.tvy = 0; }
      this.tpx = tgt.x; this.tpy = tgt.y;
    }

    // 瞄準誤差：慢慢飄動的隨機值
    if (now >= this.errAt) {
      const blind = p.flashUntil > now ? 3 : 1;
      this.errGoal = gauss(this.rnd) * this.L.aimErr * D2R * blind;
      this.errAt = now + 0.25 + this.rnd() * 0.3;
    }
    this.err += (this.errGoal - this.err) * 0.25;

    let bits = 0, aimGoal = this.aim;
    const w = this.held();

    // 會用到的判斷每隔一段時間擲一次骰
    if (now >= this.skillRoll) { this.skillRoll = now + 0.6; this.skillOk = this.rnd() < this.L.skillP; }
    if (now >= this.throwRoll) { this.throwRoll = now + 1; this.throwOk = this.rnd() < this.L.throwP; }

    // 1) 躲手榴彈（優先）
    // V0.10：Boss 亮出來的預警也躲（照難度的 dodge 決定這一次躲不躲）
    const flee = this.grenadeThreat(now) || (room.boss && !p.zb ? this.dodgeWarn(now) : null) || this.dodgeHex(now) || this.dodgeMiko(now);

    // 2) 武器選擇
    this.chooseWeapon(tgt, now);
    const CB = room.ctf ? FlagBot : HeistBot;            // V0.69：奪旗和偷禮物同一種接法

    if (p.cov) FateBot.mind(this, now);                   // V0.33：被福爾圖娜結盟——要不要剪斷
    if (p.chr.ties || p.chr.strings || (p.chr.aux && p.chr.aux.kind === 'podium')) {      // V0.33：福爾圖娜（連結隊友、結盟、三個技能全部在 fortunabot.js）；V0.47：樂團指揮（batonbot.js）
      const o = p.chr.strings ? RuyiBot.think(this, tgt, now) : p.chr.ties ? FateBot.think(this, tgt, now) : BatonBot.think(this, tgt, now);
      if (o) {
        const hz = this.order ? OrderBot.move(this, this.order, tgt) : room.heist || room.ctf ? (tgt ? CB.adjust(this, tgt, Math.hypot(tgt.x - p.x, tgt.y - p.y), now) : CB.goal(this, now)) : null;
        let go = hz ? (hz.stay ? null : hz) : o.move, run = hz ? !hz.slow : o.sprint, mb = 0;
        if (flee) { go = { dir: flee }; run = true; }
        if (now < this.unstickUntil) mb = this.steerDir(this.unstickDir);
        else if (go) mb = go.dir !== undefined ? this.steerDir(go.dir) : this.follow(go.x, go.y, now);
        if (mb && room.wards.length && this.wardAhead(mb)) mb = 0;
        this.checkStuck(mb, now);
        this.aimD = o.aimD;
        const mx = this.L.turn * (p.flashUntil > now ? 0.5 : 1);
        this.send(o.bits | mb | (mb && run && !p.ex && p.st > this.spare() ? IN.SPRINT : 0), this.aim + clamp(angDiff(o.aim, this.aim), -mx, mx));
        return;
      }
    }
    if (p.chr.aux && p.chr.aux.kind === 'medkit' && !flee && this.medic(p.chr.aux, now)) return;      // V0.71：隊友殘血就拿醫療包
    let move = null;          // { x, y }：要走到哪；或 { dir }：往哪個方向走
    let sprint = false;

    // V0.22：偷禮物模式——該回家、該去撿的時候，魔彈射手也先走路（不停下來瞄準）
    const od = this.order && !flee ? OrderBot.move(this, this.order, tgt) : null;      // V0.42：排在偷禮物的前面
    const hzMove = this.order ? (p.mz ? null : od) : (room.heist || room.ctf) && !p.mz && !flee ? (tgt ? CB.adjust(this, tgt, Math.hypot(tgt.x - p.x, tgt.y - p.y), now) : CB.goal(this, now)) : null;
    if (hzMove && w.circle && (od || p.bag.length || (room.ctf && room.ctf.laden(p)) || !tgt || this.phase !== 2)) {
      let mb = now < this.unstickUntil ? this.steerDir(this.unstickDir) : (hzMove.stay ? 0 : this.follow(hzMove.x, hzMove.y, now));
      this.checkStuck(mb, now);
      if (mb && !hzMove.slow && !p.ex && p.st > this.spare()) mb |= IN.SPRINT;
      const ma = Math.atan2(hzMove.y - p.y, hzMove.x - p.x);
      this.send(mb, hzMove.stay ? this.aim : this.aim + clamp(angDiff(ma, this.aim), -this.L.turn, this.L.turn));
      return;
    }
    if (w.circle && p.w >= 0 && (room.mode.guns !== false || w.type !== 'gun')) {      // V0.16：魔彈——站定、視線飛出去、畫法陣（全部在 hexbot.js）
      const o = HexBot.think(this, now);
      let go = o.move, run = o.sprint;
      if (flee && !p.mz) { go = { dir: flee }; run = true; }
      let mb = 0;
      if (!p.mz) {
        if (now < this.unstickUntil) mb = this.steerDir(this.unstickDir);
        else if (go) mb = go.dir !== undefined ? this.steerDir(go.dir) : this.follow(go.x, go.y, now);
        this.checkStuck(mb, now);
      }
      this.aimD = o.aimD;
      const mx = this.L.turn * (p.flashUntil > now ? 0.5 : 1);
      this.send(o.bits | mb | (mb && run && !p.ex && p.st > this.spare() ? IN.SPRINT : 0), o.turn ? this.aim + clamp(angDiff(o.aim, this.aim), -mx, mx) : o.aim);
      return;
    }

    if (tgt) {
      const tq = tgt.lw && tgt.chr.wyrm && !tgt.wr ? this.wyrmPart(tgt) : tgt;      // V0.63：林德蠕龍——打離我最近、看得到的那一節（每一節都算打中他）
      const dx = tq.x - p.x, dy = tq.y - p.y, dist = Math.hypot(dx, dy);
      // 預判位置
      let ax = tq.x, ay = tq.y;
      if (w.type === 'gun') {
        const tt = dist / (w.bulletSpeed || 500) * this.L.lead;
        ax += this.tvx * tt; ay += this.tvy * tt;
      }
      aimGoal = Math.atan2(ay - p.y, ax - p.x) + this.err;
      this.aimD = dist;                                   // 準心放在目標身上（全員——處刑！的落點）
      const r = this.fight(tq, dist, aimGoal, now);
      bits |= r.bits; move = r.move; sprint = r.sprint;
      if (r.aim !== undefined) aimGoal = r.aim;           // V0.63：尾掃要把頭轉開
      if (hzMove && !p.hw && !p.chan && !p.chold) { move = hzMove.stay ? null : hzMove; sprint = true; }      // V0.22
    } else {
      const need = hzMove && !p.bag.length && !room.ctf && p.hp < p.maxHp * 0.45 ? this.findSupply(now, true, false, false) : null;      // V0.22：手上空著又快死了，先去補血
      const goal = need || hzMove || this.pickGoal(now);
      bits |= this.yuleIdle(now);                          // V0.21：趁沒人的時候放煙囪、處理禮物
      if (this.wantSkin(null, 0)) bits |= IN.SWAP;         // V0.17：沒人看到的時候把皮穿上
      move = goal && goal.stay ? null : goal;
      sprint = !!goal && !goal.slow;
      // 沒有目標時：面向移動方向；剛被打就看向攻擊方向
      if (now < this.alertUntil) aimGoal = Math.atan2(this.alertY - p.y, this.alertX - p.x);
      else if (now - this.lastSeenAt < 2) aimGoal = Math.atan2(this.lastY - p.y, this.lastX - p.x);
      if (p.lwPeek && now < p.lwPeek.until) aimGoal = Math.atan2(p.lwPeek.y - p.y, p.lwPeek.x - p.x);      // V0.63：皮行者多看一眼掉在地上的龍鱗（穿不起來）
      // 有空就裝填
      const a = p.ammo[p.w];
      if (w.type === 'gun' && a && a.mag < w.mag * 0.5 && a.res > 0 && !p.reloadEnd && now - this.lastSeenAt > 0.8) { this.room.onReload(p); this.stats.reloads++; }
      if (!goal || goal.use) this.tryUse(now);
      if (p.lan) { const r = this.lanceBlind(now); bits |= r.bits; aimGoal = r.aim; move = null; sprint = false; }      // V0.66：舉著槍的時候目標不見了
    }

    if (flee) { move = { dir: flee }; sprint = true; }

    // 丟完閃光彈要轉頭
    if (now < this.lookAwayUntil) aimGoal = this.lookAwayAng;

    // 移動
    let mb = 0;
    if (now < this.unstickUntil) mb = this.steerDir(this.unstickDir);
    else if (move) mb = move.dir !== undefined ? this.steerDir(move.dir) : this.follow(move.x, move.y, now);
    if (mb && room.wards.length && this.wardAhead(mb)) mb = 0;      // V0.27：前面是敵方的結界，停在邊界前面，不去撞
    if (mb && room.anyWyrm) mb = this.wyrmWay(mb, now, tgt);      // V0.63：被敵方林德蠕龍的身體擋住——繞過尾巴，繞不過去就一直擠到翻過去
    bits |= mb;
    if (mb && sprint && !p.ex && p.st > this.spare()) bits |= IN.SPRINT;
    this.checkStuck(mb, now);

    // 轉身（有最大速度）
    const turn = this.L.turn * (p.flashUntil > now ? 0.5 : 1);
    const d = angDiff(aimGoal, this.aim);
    const aim = this.aim + clamp(d, -turn, turn);

    this.send(bits, aim);
  }

  // V0.17：現在該不該按 X 穿上剝來的皮（沒有對手，或對手還在 130 px 外）
  wantSkin(q, dist) {
    const p = this.p, k = p.chr.guise, now = this.room.time;
    return !!k && this.room.mode.skills !== false && !!p.skin && !p.wr && !p.don && !(this.prevBits & IN.SWAP) && !p.swing && !p.fear && !p.mute && !p.nl &&
      now >= p.lockUntil && now >= p.stunUntil && now >= p.ccd[k.cdUid] && (!q || dist > 130);
  }

  // ---------------------------------------------------------------- 交戰
  // 照哪一把武器打：每次攻擊隨機抽的（V0.43 魅影）看下一把；斬斷思維期間自己也看不到，照短杖的平均打
  held() { const p = this.p; return p.fan && !p.unb ? WEAPONS[p.fan.next] : WEAPONS[p.w]; }
  // V0.43：滑步——追得上來的距離就滑過去；剛打完慢的武器就滑掉收尾、馬上再出手。大約每 1 ~ 2 秒想一次
  wantSlide(dist, reach, now) {
    const p = this.p, S = p.chr.slide;
    if (!S || now < (this.slideAt || 0) || now < p.fan.at || p.ex || p.st < S.cost + 25 || p.fear || (this.prevBits & IN.FLY)) return false;
    const after = p.swing ? now >= p.swing.hitTo - 0.05 : p.nextFire[p.w] - now > 0.3;
    if (!(dist > reach + 12 && dist < reach + 110) && !after) return false;
    this.slideAt = now + 0.9 + this.rnd() * 1.1;
    return this.rnd() < this.L.skillP;
  }

  // V0.71（傷害控制）：附近有隊友殘血——準心轉過去、按 V；施放中站著不動。回傳 true = 這一刻的操作已經送出去了
  medic(k, now) {
    const p = this.p, room = this.room; if (p.med) { this.send(0, this.aim); return true; }
    if (!room.hasMates() || room.mode.skills === false || now < p.ccd[k.cdUid] || now < p.lockUntil || p.fs || p.swing || this.prevBits & IN.CSKILL) return false;
    let b = null, v = 0.55; for (const q of room.players.values()) { const h = q.hp / q.maxHp; if (q !== p && h < v && room.medkitOk(p, q) && !q.aid && Math.hypot(q.x - p.x, q.y - p.y) < k.range - 4 && room.losTo(p.x, p.y, q)) { v = h; b = q; } }
    if (!b) return false; const a = Math.atan2(b.y - p.y, b.x - p.x), d = angDiff(a, this.aim), mx = this.L.turn; this.aimD = Math.hypot(b.x - p.x, b.y - p.y);
    this.send(Math.abs(d) < 0.3 ? IN.CSKILL : 0, this.aim + clamp(d, -mx, mx)); if (Math.abs(d) < 0.3) this.stats.skills++; return true;
  }

  fight(q, dist, aimGoal, now) {
    const p = this.p, room = this.room, L = this.L, w = this.held();
    let bits = 0, move = null, sprint = false;
    const aimErr = Math.abs(angDiff(aimGoal, this.aim));
    const ready = now >= this.firstSeen;
    const invuln = now < q.invulnUntil || (q.rt && now < q.wuUntil);
    const toQ = Math.atan2(q.y - p.y, q.x - p.x);
    const skills = room.mode.skills !== false;

    // --- 蓄力中（全員——處刑！、炎龍貫拳、抽筋剝皮）：決定要繼續按住還是放開 ---
    if (p.sk === 1 && p.skSlot >= 0 && SKILLS[p.skId]) {
      const cfg = SKILLS[p.skId], t = now - p.skT, bit = SLOT_BITS[p.skSlot];
      const late = t > cfg.chargeTime + cfg.maxHold - 0.3;
      if (p.skId === 'execute') {
        // 蓄滿之後，目標在跳得到的範圍內就放開；蓄力期間慢慢靠近
        const ok = t >= cfg.chargeTime && dist <= cfg.rangeMax + cfg.radius * 0.4;   // 電腦對手一律蓄滿才跳（V0.4 起真人可以提早放開）
        if (!ok && !late) bits |= bit;
        move = dist > cfg.rangeMax * 0.8 ? { x: q.x, y: q.y } : this.strafe(toQ, now);
      } else if (p.skId === 'dragon') {
        const reach = cfg.distanceMin + (cfg.distanceMax - cfg.distanceMin) * Math.min(1, t / cfg.chargeTime);
        const ok = t >= cfg.minCharge && aimErr < 0.14 && ((t >= cfg.chargeTime && dist <= reach + 6) || (dist <= reach - 10 && dist < 55));
        if (!ok && !late) bits |= bit;
        move = dist > 70 ? { x: q.x, y: q.y } : null;
      } else {
        // 抽筋剝皮：按住貼上去，蓄滿而且貼身伺服器就會抓
        if (!late || dist <= cfg.range + PR) bits |= bit;
        move = dist > cfg.range * 0.6 ? { x: q.x, y: q.y } : null;
      }
      return { bits, move, sprint: false };
    }
    if (p.sk !== 0 || p.fs || p.dash || p.air || p.lcb || p.bh || (p.kn && !p.kn.ph) || p.orb || p.fur || p.lf || p.skid) return { bits, move: null, sprint: false };   // 出招中：交給伺服器（V0.11：連斬中也是）
    // --- 角色技能進行中 ---
    if (p.chold) {                                        // 按住瞄準（坍縮）：準心已經跟著目標，按一下子就放開
      const k = p.chold.k;
      if (now - p.chold.t0 < 0.3 || (aimErr > 0.2 && now - p.chold.t0 < k.maxHold - 0.3)) bits |= SLOT_BITS[p.chold.slot];
      return { bits, move: null, sprint: false };
    }
    if (p.jug) {                                          // V0.67（禁軍）：蓄力中——按住，蓄滿、對準、搆得到才放開；瞄太久就收起來
      const k = p.jug.k, t = now - p.jug.t0, bit = SLOT_BITS[p.jug.slot]; if (p.jug.ph >= 2) return { bits, move: null, sprint: false };
      if (p.jug.ph === 1 && ((aimErr < 0.16 && dist < k.range - 10) || dist < 30)) return { bits, move: null, sprint: false };
      bits |= bit; if (t > k.charge + 2.5 && !(this.prevBits & IN.ALT)) bits |= IN.ALT; return { bits, move: dist > k.range * 0.6 ? { x: q.x, y: q.y } : null, sprint: false };
    }
    if (p.lea || p.drg) return { bits, move: null, sprint: false };      // V0.68.1（禁軍的第二套）
    if (p.cst) {                                          // 百步穿楊：蓄滿、對準、中間沒有牆才放開；瞄太久就收起來
      const k = p.cst.k, t = now - p.cst.t0; if (p.cst.full && aimErr < 0.07 + this.rnd() * 0.05 && dist < k.range - 10 && room.map.lineOfSight(p.x, p.y, q.x, q.y)) return { bits, move: null, sprint: false };
      bits |= SLOT_BITS[p.cst.slot]; if (t > k.charge + 3 && !(this.prevBits & IN.ALT)) bits |= IN.ALT; return { bits, move: null, sprint: false };
    }
    if (p.lan) return this.lanceHold(q, dist, now);      // V0.66（月面騎士）：舉槍瞄準中——按住，對準了才放開
    if (p.hw) {                                           // 蓄力中（毀滅之戟；V0.9.4 傾杯成河、苛政、環列儀仗）：準心對著目標，時間到伺服器自己放出去；太遠就邊蓄邊靠近
      const hk = p.hw.k, hr = hk.kind === 'hurl' ? CHARS.hurlStats(hk, p.hg).range : (hk.radius || hk.range || 120) * 0.6;
      return { bits, move: dist > hr ? { x: q.x, y: q.y } : null, sprint: false };
    }
    // V0.27（巫女）：三千大世界、揮出烈焰時站著；神樂、詠唱時離對手遠一點（詠唱要罩得到他）
    if (p.rt) return { bits, move: p.rt.kind === 'harae' && dist > p.rt.k.radius * 0.7 ? { x: q.x, y: q.y } : null, sprint: false };
    if (p.dn) return { bits, move: { dir: this.awayDir(toQ) }, sprint: false };
    if (p.chr.offering && skills && ready) {
      const act = this.mikoTurn(q, dist, now);
      if (act) return { bits: bits | act, move: { dir: this.awayDir(toQ) }, sprint: false };
    }
    if (p.bn) return { bits, move: { x: q.x, y: q.y }, sprint: dist > 40 };                           // 永恆血夜施放中：不能攻擊，貼著目標走
    // V0.9.4（血宴君王）：撲擊中交給伺服器；噴血流時站著、準心跟著目標（伺服器慢慢轉）；升空時飄到目標附近
    if (p.pn) return { bits, move: null, sprint: false };
    if (p.chan) return { bits, move: p.chan.kind !== 'torrent' && dist > (p.chan.k.radius || 80) * 0.5 ? { x: q.x, y: q.y } : null, sprint: false };
    // 落地會炸開的飛行（flight.burst*，血宴君王的夜翼君臨）：目標在飛得到的地方、冷卻好了就飛到他身上（吸血鬼原本的飛行電腦不用，照舊）
    const fly = skills ? p.chr.flight : null;
    const laden = !!room.sides && room.sides.laden(p);       // V0.22：背著禮物，不用會讓禮物掉出來的招式
    if (fly && !laden && fly.burstRadius > 0 && !p.fear && now >= p.fcd && now >= p.lockUntil && now >= p.stunUntil && this.skillOk && !(this.prevBits & IN.FLY) &&
        dist >= 50 && dist <= fly.range + fly.burstRadius * 0.5 && aimErr < 0.3) {
      this.aimD = dist; this.skillOk = false; this.stats.skills++;
      return { bits: bits | IN.FLY, move: null, sprint: false };
    }

    // --- V0.8：附屬技能（巫妖的空間巫術）——血少而且被貼身的時候，朝對手的方向瞬移到最遠（從他身邊穿過去，拉開距離）；
    //           有兩套技能組的角色每隔幾秒換一套（兩套共用冷卻，換了不會比較快，只是讓兩套都會用到）---
    const aux = skills && !laden ? p.chr.aux : null;
    if (aux && aux.kind === 'flue') this.yuleFlue(q, dist, now);      // V0.21：鑽煙囪（送訊息，不是按鍵）
    else if (aux && aux.kind !== 'podium' && aux.kind !== 'medkit' && !p.fear && now >= p.ccd[aux.cdUid] && now >= p.lockUntil && now >= p.stunUntil && p.hp < p.maxHp * 0.5 && dist < 70 && this.skillOk && !(this.prevBits & IN.CSKILL)) {
      this.aimD = aux.range; this.skillOk = false; this.stats.skills++;
      return { bits: bits | IN.CSKILL, move: { dir: this.awayDir(toQ) }, sprint: true };
    }
    // --- V0.8.1：終結技（吸血鬼的開幕，R）——解鎖了、冷卻好了、目標在搆得到的地方而且準心對著他、中間沒牆、他沒被別人壓制也不是無敵 ---
    const ult = skills && !laden ? p.chr.ult : null;
    // V0.62（快樂玫瑰）：R 引爆——範圍裡有兩個人滿層了就按；只有一個人滿了，C 還在冷卻才按
    if (ult && ult.kind === 'climax') {
      if (!p.fear && !p.swl && now >= p.ccd[ult.cdUid] && now >= p.lockUntil && now >= p.stunUntil && this.skillOk && !(this.prevBits & IN.ULT)) {
        let n = 0, moon = 0; for (const o of room.players.values()) if (o !== p && o.alive && !o.air && o.bls && o.bls.n >= p.chr.thrill.need && !room.ally(p, o) && Math.hypot(o.x - p.x, o.y - p.y) < ult.radius - 8) { n++; if (room.moonProof(o)) moon++; }      // moon（V0.66）：有月長石的人 C 選不到，不用替他留 C
        const pk = W.CHARACTERS.skillOfKind(p.chr, 'pop');
        if (n >= 2 || (n === 1 && (!pk || moon === 1 || now < p.ccd[pk.cdUid] - 1))) { this.skillOk = false; this.stats.skills++; return { bits: bits | IN.ULT, move: null, sprint: false }; }
      }
    } else
    if (ult && !p.fear && !p.bn && !p.od && now >= p.ccd[ult.cdUid] && now >= p.lockUntil && now >= p.stunUntil && this.skillOk && !(this.prevBits & IN.ULT) &&
        W.CHARACTERS.ultUnlocked(p.chr, p.bf ? p.bf.mask : 0) && dist <= ult.range - 6 && aimErr < 0.2 && !q.grabbedBy && !q.air &&
        now >= q.grabImmuneUntil && now >= q.invulnUntil && room.map.lineOfSight(p.x, p.y, q.x, q.y)) {
      this.aimD = dist; this.skillOk = false; this.stats.skills++;
      return { bits: bits | IN.ULT, move: null, sprint: false };
    }
    // --- V0.11：騎乘（杜拉罕的「奔馳吧」，X）——目標還遠、冷卻好了就騎上去追（騎乘中怎麼走、什麼時候下馬在下面「一般攻擊」那一段）---
    const mt = skills ? p.chr.mount : null;
    if (mt && !p.ride && ready && this.skillOk && !(this.prevBits & IN.SWAP) && !p.swing && !p.fear && !p.mute && !p.nl && !p.bh &&
        now >= p.lockUntil && now >= p.stunUntil && now >= p.ccd[mt.cdUid] && dist > 110 && dist < 460) {
      this.skillOk = false; this.stats.skills++;
      return { bits: bits | IN.SWAP, move: { x: q.x, y: q.y }, sprint: false };
    }
    // V0.21：血少又被貼身的時候把禮物丟在腳邊（對手追上來就會踩到）
    if (skills && p.chr.gifts && p.gf.length && dist < 70 && p.hp < p.maxHp * 0.45 && now >= this.giftAt && now >= p.lockUntil && !p.swing && !(this.prevBits & IN.ULT)) {
      this.giftAt = now + 2;
      return { bits: bits | IN.ULT, move: { dir: this.awayDir(toQ) }, sprint: true };
    }
    // V0.17：剝來的皮——對手還遠就穿上，走到爪子打得到再出手
    if (skills && this.wantSkin(q, dist)) return { bits: bits | IN.SWAP, move: null, sprint: false };
    // V0.12：第二套要被動 craving 升到解鎖的那一階才換得過去（魅魔的第二階段）；還鎖著就不按
    if (skills && p.chr.sets && !p.chr.offering && now >= this.swapAt && (p.gi || W.CHARACTERS.setOpen(p.chr, p.cvS, p.tr))) {
      const first = this.swapAt === 0;
      this.swapAt = now + 4 + this.rnd() * 5;
      if (!first && !(this.prevBits & IN.SWAP)) bits |= IN.SWAP;
    }

    // --- 投擲物 ---
    if (ready && this.throwOk && room.mode.throwables !== false && p.thr.id && p.thr.n > 0 && now >= p.thrNext && !invuln && aimErr < 0.25) {
      const tid = p.thr.id;
      let go = false, lob = false;
      if (tid === 'frag' && dist >= 80 && dist <= 140) go = true;
      else if (tid === 'flash' && dist >= 85 && dist <= 150) go = true;
      else if (tid === 'smoke' && p.hp < 45 && dist >= 70) go = true;
      if (go) {
        bits |= IN.THROW; if (lob) bits |= IN.ALT;
        this.throwOk = false; this.stats.throws++;
        if (tid === 'flash') { this.lookAwayUntil = now + 1.5; this.lookAwayAng = normAngle(toQ + Math.PI); }
        if (tid === 'smoke') { this.retreatUntil = now + 2.5; }
        return { bits, move: { dir: normAngle(toQ + Math.PI) }, sprint: true };
      }
    }

    // --- 技能：Q / E / C 三格（角色自己的技能、沿用的武器技能） ---
    // 揮擊中：角色技能照樣可以先按（伺服器會留著，這一下揮完就發動，跟真人一樣；V0.7.1 起利爪連續揮擊時才放得出技能），武器技能等揮完
    if (skills && ready && !invuln && this.skillOk && !p.reloadEnd && !p.mute && !p.nl && !p.seq && (now >= p.lockUntil || p.rd) && now >= p.stunUntil && now >= p.swapUntil) {      // 被震懾（V0.9.2）時不按技能
      const k = room.kOf(p), cs = room.cOf(p);
      const clear = () => segClear(room.map, p.x, p.y, q.x, q.y, PR - 1);
      const gunFoe = WEAPONS[q.w] && WEAPONS[q.w].type === 'gun';
      for (let i = 0; i < 3; i++) {
        if (this.prevBits & SLOT_BITS[i]) continue;
        const ck = cs[i];
        if (ck) {
          if (laden && room.sides.spills(ck)) continue;    // V0.22
          const again = !!p.rd && p.rd.k === ck && now < p.rd.until;      // 衝刺之後還可以再衝一次（V0.9.2）：不用等冷卻
          if (now < p.ccd[ck.cdUid !== undefined ? ck.cdUid : (ck.uid !== undefined ? ck.uid : i)] && !again) continue;      // 冷卻跟著技能走（跟著武器的技能 uid 從 3 開始；兩套技能組共用冷卻的看同一格）
          const mv = this.charSkillMove(ck, q, dist, aimErr, clear, now);
          if (mv) { bits |= SLOT_BITS[i]; this.skillOk = false; this.stats.skills++; return { bits, move: mv.move || null, sprint: false }; }
          continue;
        }
        if (p.swing) continue;
        const id = k[i];
        if (!id || !SKILLS[id] || now < p.cd[id]) continue;
        const cfg = SKILLS[id];
        let go = false, mv = null;
        if (id === 'barrage' || id === 'pound') {
          go = dist <= cfg.range + PR - 2 && aimErr < 0.5 && !q.grabbedBy && !q.air && now >= q.grabImmuneUntil;
        } else if (id === 'rush') {
          go = dist >= 40 && dist <= cfg.distance - 8 && aimErr < 0.12 && clear();
        } else if (id === 'dragon') {
          go = dist >= 28 && dist <= cfg.distanceMax - 10 && aimErr < 0.5 && clear();
          mv = { x: q.x, y: q.y };
        } else if (id === 'execute') {
          // 蓄力要 5 秒：離得夠遠、血還夠、對方不是正拿槍貼著打的時候才用
          go = dist >= 90 && dist <= cfg.rangeMax + 70 && p.hp >= 50 && !(gunFoe && dist < 130);
          mv = { dir: this.awayDir(toQ) };
        } else if (id === 'flay') {
          go = dist <= 70 && !q.grabbedBy && !q.air && now >= q.grabImmuneUntil && clear();
          mv = { x: q.x, y: q.y };
        } else if (id === 'headshot') {
          go = !p.focus && dist >= 110 && dist <= w.range * 0.9 && p.ammo[p.w] && p.ammo[p.w].mag > 0;
        }
        if (go) { bits |= SLOT_BITS[i]; this.skillOk = false; this.stats.skills++; return { bits, move: mv, sprint: false }; }
      }
    }

    // --- 一般攻擊 ---
    const a = p.ammo[p.w];
    const busySwap = now < p.swapUntil;
    if (w.type === 'gun') {
      const band = BAND[w.id] || [110, 220];
      const lowHp = (p.car ? p.hp < p.maxHp * 0.4 : p.hp < 35) && L.cover >= 0.5;
      // 位置
      if (now < this.retreatUntil || (lowHp && dist < band[1])) {
        move = { dir: this.awayDir(toQ) }; sprint = true;
      } else if (dist > band[1] || dist > w.range * 0.9) {
        move = { x: q.x, y: q.y }; sprint = dist > band[1] + 80;
      } else if (dist < band[0]) {
        move = { dir: this.awayDir(toQ) };
      } else if (w.sniper) {
        move = null;
        bits |= IN.ALT;                         // 狙擊槍：站穩瞄準
      } else {
        move = p.car ? null : this.strafe(toQ, now);      // V0.64：車不橫著走——停下來把車頭對著他（send 的 carBits）
      }
      if (p.car && now < this.retreatUntil && now >= p.car.boostAt && !(this.prevBits & IN.FLY)) bits |= IN.FLY;      // 要撤了就開全速
      // 開火
      const canShoot = ready && !invuln && !busySwap && dist <= w.range * 0.95 && (a || w.noAmmo);     // 不耗彈藥的槍（夜宴）沒有彈藥資料
      const tol = Math.max(3 * D2R, Math.atan2(7, dist)) + (w.pellets > 1 ? 4 * D2R : 0);
      if (canShoot && aimErr <= tol) {
        if (a && a.mag <= 0) {
          if (a.res > 0 && !p.reloadEnd) { room.onReload(p); this.stats.reloads++; }
        } else if (w.auto) {
          let on = true;
          if (L.burst) {
            if (now >= this.burstAt) { this.burstOn = !this.burstOn; this.burstAt = now + L.burst[this.burstOn ? 0 : 1] * (0.7 + this.rnd() * 0.6); }
            on = this.burstOn;
          }
          if (on) { bits |= IN.FIRE; if (!(this.prevBits & IN.FIRE)) this.stats.shots++; }
        } else if (!(this.prevBits & IN.FIRE) && now >= p.nextFire[p.w] && now >= this.semiAt && (!w.missile || (p.car && p.car.lock && p.car.lock.got))) {      // V0.64：飛彈等鎖定了才射
          bits |= IN.FIRE; this.stats.shots++;
          this.semiAt = now + L.semiGap * (0.6 + this.rnd() * 0.8);
        }
      }
    } else if (p.ride) {
      // 騎乘中（V0.11，杜拉罕）：不能普攻——直直衝過去撞人（破防）；撞到了、或已經貼身，就再按一次 X 下馬開打（E 冷卻好了的話上面那一段會直接放，它自己會下馬）
      move = { x: q.x, y: q.y };
      if (!(this.prevBits & IN.SWAP) && now >= this.firstSeen && (p.ride.hit.has(q.id) || dist <= w.range * 0.6) && dist <= w.range + PR + 4) bits |= IN.SWAP;
    } else if (p.od || p.blw) {
      // 超速進擊中（V0.7.2，溫迪戈）、牢不可破中（V0.67，禁軍）：盾自動舉著，衝上去盾擊（距離比長戟短）
      const k = (p.od || p.blw).k, reach = k.bashRange * p.hg.rangeMult + PR;
      move = dist > reach * 0.6 ? { x: q.x, y: q.y } : this.strafe(toQ, now, 0.3);
      if (ready && !invuln && !busySwap && dist <= reach + 1 && aimErr < k.bashArc * D2R * 0.4) {
        bits |= IN.FIRE; if (!(this.prevBits & IN.FIRE)) this.stats.shots++;
      }
    } else if (w.breath || (w.chain && w.chain.some((st) => st.back))) {
      // V0.63（林德蠕龍）：前爪、尾掃、毒液吐息
      const o = this.wyrmFight(q, dist, toQ, aimErr, ready && !invuln && !busySwap, now);
      return { bits: bits | o.bits, move: o.move, sprint: o.sprint, aim: o.aim };
    } else {
      // 近戰：衝上去打（「無止境的飢餓」會讓攻擊距離變長，V0.7.2）
      const reach = w.range * p.hg.rangeMult + PR + (p.muga ? p.muga.k.rangeAdd : 0);
      const gunFoe = WEAPONS[q.w] && WEAPONS[q.w].type === 'gun';
      if (dist > reach * 0.75) { move = { x: q.x, y: q.y }; sprint = dist > 50 && !w.shield; }
      else move = this.strafe(toQ, now, 0.5);
      if (this.wantSlide(dist, reach, now)) { bits |= IN.FLY; if (!move) move = { x: q.x, y: q.y }; }
      if (w.shield && gunFoe && dist > reach + 6) bits |= IN.ALT;     // 盾牌：走近的路上舉盾擋子彈
      const mg = w.shield && !!p.lus && this.moonGuard(q, dist, now);      // V0.66（月面騎士）：他的近戰正揮過來、法術正在蓄力——自己這一下還沒好的空檔舉盾，好了就放下來揮
      if (mg) bits |= IN.ALT;
      if (ready && !invuln && !busySwap && !mg && dist <= reach + 1 && aimErr < (w.arc || 90) * D2R * 0.4) {
        bits &= ~IN.ALT;
        bits |= IN.FIRE; if (!(this.prevBits & IN.FIRE)) this.stats.shots++;
      }
    }
    return { bits, move, sprint };
  }

  /*
   * 角色自己的技能什麼時候放：回傳 null = 現在不放；{ move } = 放（move 是放的同時要怎麼走）。
   * 每一種 kind 一條簡單的規則，新角色用現有的 kind 就不用改這裡。
   */
  charSkillMove(k, q, dist, aimErr, clear, now) {
    const p = this.p, room = this.room;
    switch (k.kind) {
      // V0.71（傷害控制）：糾正——搆得到、中間沒有牆，處決也好了（或他正貼著打我）；處決——抓得到就放
      case 'rectify': return dist > 24 && dist < k.range - 6 && aimErr < 0.35 && !q.air && !q.grabbedBy && !q.car && now >= q.invulnUntil && clear() && (now >= p.ccd[room.cOf(p).findIndex((c) => c && c.kind === 'purge')] || p.hp > p.maxHp * 0.5) ? { move: { x: q.x, y: q.y } } : null;
      case 'purge': return dist < k.range + PR - 3 && !q.air && !q.grabbedBy && now >= q.invulnUntil && now >= q.grabImmuneUntil ? { move: { x: q.x, y: q.y } } : null;
      // V0.64（獵犬）：煙霧彈——挨打了、血不多：往自己和他中間打一顆（一次一顆，連著打就是一道牆）；
      //   標定——看得到、在射程裡就標；後門——沒有隊友的模式是自動維修：血少、他離得遠才修。有隊友的模式一般電腦不開門（夢魘才會載人）
      case 'smokeshot': { if (!p.car || p.car.smk <= 0 || now < p.car.smkAt || p.hp > p.maxHp * 0.7 || now - (p.hurtT || -9) > 1.5 || dist < 70) return null; this.aimD = Math.max(k.minRange, Math.min(k.range, dist * 0.45)); return { move: { dir: this.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) } }; }
      case 'designate': return dist <= k.range - 20 && dist > 90 && aimErr < 0.2 && !q.tgt ? { move: null } : null;
      case 'ramp': return !room.hasMates() && p.car && !p.car.fix && p.hp <= p.maxHp - 15 && dist > 260 && now - (p.hurtT || -9) > 2 ? { move: null } : null;
      case 'bloodnight':                                  // 層數夠、目標在血河的範圍內
        return p.bf && p.bf.n >= k.cost && dist <= k.radius * 0.75 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: { x: q.x, y: q.y } } : null;
      case 'hurl':                                        // 武器在手上、目標在擲得到的距離（飢餓的等級會讓它變遠）、中間沒有牆
        return !p.thrown && dist >= k.minRange && dist <= CHARS.hurlStats(k, p.hg).range - 10 && aimErr < 0.12 && clear() ? { move: null } : null;
      case 'collapse':                                    // 按住瞄準：目標在圓圈搆得到的地方
        return dist <= k.range + k.radius * 0.5 ? { move: null } : null;
      case 'dash':                                        // 有傷害的衝刺：對準了、路上沒牆；純位移的衝刺不用
        return k.damage > 0 && dist >= 30 && dist <= k.distance - 8 && aimErr < 0.12 && clear() ? { move: null } : null;
      // V0.17（皮行者）：學舌——對手還遠的時候把聲音放在他背後那一邊；撕皮——貼身、受傷了，而且手上有皮
      case 'mimic': return dist > 90 && dist < k.range - 20 && aimErr < 0.4 ? { move: { x: q.x, y: q.y } } : null;
      case 'shed': return p.skin && !p.wr && dist < k.radius * 0.8 && p.hp <= p.maxHp - k.heal ? { move: null } : null;
      // V0.21（聖誕魔人）：煙囪——附近沒有自己的就放一座；驚喜禮物——對手往這裡走的時候放在兩人中間；驚魂夜——附近有煙囪或打得到人
      case 'chimney': return dist < 170 && !room.stacks.some((s) => s.o === p.id && Math.hypot(s.x - p.x, s.y - p.y) < 90) ? { move: null } : null;
      case 'maw': return dist < 130 && aimErr < 0.5 && clear() ? { move: null } : null;
      case 'yulenight': return dist < 200 ? { move: { x: q.x, y: q.y } } : null;
      case 'heal': return p.hp < p.maxHp * 0.5 ? { move: null } : null;
      case 'buff': return dist < 160 ? { move: { x: q.x, y: q.y } } : null;
      case 'blast': return dist <= k.radius * 0.8 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      // V0.7.1（吸血鬼）：強化武器——快貼上去的時候開；換血——血少或餓了；狂暴——目標在射程內、中間沒牆
      case 'empower': return dist < 70 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: { x: q.x, y: q.y } } : null;
      case 'transfuse': return p.bf && p.bf.n >= k.minCost && (p.hp < p.maxHp * 0.55 || p.bf.stage > 0) ? { move: null } : null;
      case 'frenzy': return WEAPONS[p.w].type === 'gun' && dist <= WEAPONS[p.w].range * 0.85 && clear() ? { move: null } : null;
      // V0.8.1（吸血鬼）：血液擴散——血團飛得到、對準了、中間沒牆（直接砸在人身上炸開）
      case 'diffuse': return dist >= 24 && dist <= k.range * 0.9 && aimErr < 0.15 && clear() ? { move: null } : null;
      // V0.7.2（溫迪戈）：啃食——等級夠了、目標貼身、抓得到（沒被抓、沒剛被放開、不是無敵）；
      // 超速進擊——目標在附近、中間沒牆就開（遠一點是衝過去，貼身是直接盾擊；長戟擲出去的時候也只剩盾擊能打）
      case 'gnaw':
        return p.hl >= k.level && dist <= k.range + PR - 2 && aimErr < 0.5 && !q.grabbedBy && !q.air && now >= q.grabImmuneUntil && now >= q.invulnUntil ? { move: null } : null;
      case 'onslaught': return dist < 140 && clear() ? { move: { x: q.x, y: q.y } } : null;
      // V0.8（巫妖）：準心已經對著目標（落點 = 目標的位置），目標在技能搆得到的地方就放；一邊放一邊照原本的距離走位
      case 'firewave': return dist <= k.range * 0.92 && aimErr < 0.3 && (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      case 'whisper': return dist <= k.radius * 0.9 ? { move: { dir: this.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) } } : null;
      case 'gravearms': return dist <= k.range + k.radius * 0.5 && aimErr < 0.4 ? { move: null } : null;
      case 'vortex': return dist <= k.range + k.radius * 0.4 && aimErr < 0.4 ? { move: null } : null;
      case 'dread': return dist <= k.radius * 0.85 ? { move: { dir: this.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) } } : null;
      // V0.9.2（狼之時刻）：恐嚇——目標在範圍裡、而且還沒被震懾；暗黑強襲——準心對著目標（落點 = 目標的位置）、搆得到、中間沒牆、抓得到
      case 'intimidate': return dist <= k.radius * 0.8 && !q.mute && (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: { x: q.x, y: q.y } } : null;
      case 'assault':
        return dist <= k.range - 10 && aimErr < 0.4 && !q.grabbedBy && !q.air && now >= q.grabImmuneUntil && now >= q.invulnUntil && now >= (q.wuUntil || 0) &&
          (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      // V0.9.5（品牌經理）：審判！——準心對著目標（落點 = 目標的位置）、搆得到就放；釘啊，伸長吧——搆得到、中間沒牆、釘得到；
      // 衝鋒連錘（和它的強化版）——對準了、路上沒牆、目標在衝得到的距離（強化版先看那一排釘子釘不釘得到）
      case 'verdict': return dist <= k.range * 0.95 && aimErr < 0.4 && (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      case 'impale':
        return dist <= k.range - 10 && aimErr < 0.4 && !q.grabbedBy && !q.air && now >= q.invulnUntil && now >= (q.wuUntil || 0) &&
          (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      case 'crusade': case 'sever':
        return dist <= (k.hasPin ? k.pinRange * 0.85 : k.distance * 0.7) && aimErr < 0.2 && clear() ? { move: null } : null;
      // V0.10.1（品牌經理的第二套）：啟示——目標在衝擊波掃得到的地方、看得到；誓約——層數夠、目標在附近（要挨打了）而且還沒開；
      // 保存神域的宣告——目標在神域的範圍裡（自己站在正中間）
      // V0.11（杜拉罕）：斬首——目標在扇形裡、對準了、看得到（站著砍，所以要夠近：留一點餘裕讓 5 下都砍得到）
      case 'behead': return dist <= k.range * 0.75 + PR && aimErr < k.arc * D2R * 0.3 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      case 'revelation': return dist <= k.radius * 0.8 && (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      case 'vow': return !p.vow && p.ob >= k.cost + (p.chr.oath ? p.chr.oath.per : 0) && dist <= 120 ? { move: null } : null;
      case 'proclaim': return dist <= k.radius * 0.6 ? { move: null } : null;
      case 'tether': {                                    // 要串得到兩個人以上才放
        let n = 0;
        for (const o of room.players.values()) if (o !== p && o.alive && !o.air && !room.ally(p, o) && Math.hypot(o.x - q.x, o.y - q.y) <= k.radius) n++;
        return n >= 2 && dist <= k.range + k.radius * 0.4 ? { move: null } : null;
      }
      // V0.9.4（血宴君王）：御膳——範圍內看得到、抓得到的人；繭中謁見——準心對準、路上沒牆；
      // 傾杯成河——目標在血流搆得到的地方；苛政／暴政、環列儀仗——目標在附近就開始蓄力（蓄力的時候會自己靠過去）
      case 'feed':
        return dist <= k.range * 0.85 && room.map.lineOfSight(p.x, p.y, q.x, q.y) && !q.grabbedBy && !q.pin && !q.air && now >= q.grabImmuneUntil && now >= q.invulnUntil ? { move: null } : null;
      case 'cocoon':
        return dist <= k.range - 14 && aimErr < 0.08 && clear() && !q.grabbedBy && !q.pin && !q.air && now >= q.grabImmuneUntil && now >= q.invulnUntil ? { move: null } : null;
      case 'torrent': return dist <= k.range * 0.6 && clear() ? { move: null } : null;
      case 'lash': return dist <= k.radius ? { move: { x: q.x, y: q.y } } : null;
      case 'pikes': return dist <= k.range * 0.6 ? { move: null } : null;
      // V0.12（魅魔）。rm = 技能範圍的倍率（被動 noble 生效之後）
      // 誘惑——飛吻飛得到、對準了、中間沒牆，而且對方現在魅惑得到；魅惑的深淵——準心對著目標（落點 = 他的位置）、搆得到；
      // 粉紅慾望——目標在香霧罩得到的地方就開始蓄力（蓄力時會自己靠過去）；傲慢的指引、嫉妒的奪取——搆得到、看得到；
      // 暴怒的粉碎——有自己烙的「俯首」目標在遠的那個距離內，或目標在跳得到的地方
      case 'kiss': {
        const rm = room.lureRange(p);
        return dist >= 24 && dist <= k.range * rm * 0.9 && aimErr < 0.12 && !q.charm && now >= (q.charmFree || 0) && now >= q.invulnUntil && (!k.walls || clear()) ? { move: null } : null;
      }
      case 'abyss': return dist <= k.range * room.lureRange(p) + k.radius * 0.4 && aimErr < 0.4 ? { move: null } : null;
      case 'haze': return !p.hz && dist <= k.radius * room.lureRange(p) * 0.9 ? { move: { x: q.x, y: q.y } } : null;
      case 'pride': case 'envy':
        return dist <= k.range * room.lureRange(p) - 8 && aimErr < 0.4 && !q.air && now >= q.invulnUntil && now >= (q.wuUntil || 0) &&
          (k.kind !== 'pride' || !q.bow) && (!k.walls || room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: null } : null;
      // V0.16（魔彈射手；瞄準中的在 hexbot.js）：契約解除之後才放得出來。貫穿魔彈——準心對著目標就放；傾洩魔彈——他沒在跑（或貼得很近，逼他走開）；第七發魔彈——對準了
      case 'seeker': return room.pactOpen(p) && aimErr < 0.5 && !q.air ? { move: null } : null;
      case 'downpour': return room.pactOpen(p) && aimErr < 0.5 && (dist < 90 || Math.hypot(this.tvx, this.tvy) < 45) ? { move: { dir: this.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) } } : null;
      case 'seventh': return room.pactOpen(p) && aimErr < 0.05 ? { move: null } : null;
      // V0.27（巫女）：什麼時候換組在 mikoTurn。神樂——供奉滿了而且受了傷（身上有負面狀態的在 mikoTurn）；尊神之名——罩在對手身上；
      // 清淨事祓——對手身上有增益、附近有召喚物、或他快死了；森羅炎象——扇形裡看得到；無我——貼身；三千大世界——罩得到兩個人，或一個貼得夠近的
      case 'kagura': return p.ofr >= p.chr.offering.max && p.hp < p.maxHp * 0.6 ? { move: { dir: this.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) } } : null;
      case 'kekkai': return dist <= k.range * 0.95 && aimErr < 0.4 && !q.air && !room.unmovable(q) ? { move: null } : null;
      case 'harae': return dist <= k.radius * 0.75 && (this.mikoWorth(q, k.radius) >= 1 || room.hpSeen(p, q) <= k.damage) ? { move: null } : null;
      case 'homura': return dist <= k.range * 0.85 && aimErr < 0.5 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      case 'muga': return dist <= 70 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: { x: q.x, y: q.y } } : null;
      case 'sanzen': return this.mikoCrowd(k.radius * 0.75) >= (dist < k.radius * 0.5 ? 1 : 2) ? { move: null } : null;
      // V0.43（魅影）：斬斷思維——貼上去的時候開，心神被控制時馬上開；環繞——準心對著他、看得到；Furioso——九格集齊了、對準了、路上沒牆（衝過去躲得掉，所以近一點才放）
      case 'unbind': return p.fear || p.charm || (dist < 85 && room.map.lineOfSight(p.x, p.y, q.x, q.y)) ? { move: { x: q.x, y: q.y } } : null;
      case 'orbit': return dist <= k.range - 10 && aimErr < 0.4 && !q.air && !q.pin && now >= q.invulnUntil && now >= (q.wuUntil || 0) && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      case 'furioso': return !!p.fan && p.fan.got === room.gotAll(p) && dist <= k.range * 0.65 && aimErr < 0.2 && !q.air && !q.pin && now >= q.invulnUntil && now >= (q.wuUntil || 0) && clear() ? { move: null } : null;
      // V0.45（歌利亞）：出擊——身邊有丟得動的隊友、對手在擲得到的地方；勇士歌利亞——快貼上去的時候開
      case 'sortie': return !p.ask && dist > 70 && dist <= k.throwRange && aimErr < 0.5 && room.hasMates() && [...room.players.values()].some((o) => o.hp > o.maxHp * 0.4 && room.tossable(p, o, k.range + PR)) ? { move: null } : null;
      // V0.62（快樂玫瑰）：Q——對準了、搆得到、中間沒牆；E——圈裡有人；C——準心指著的人滿層了（蓄力的時候沒有人貼在身邊）
      case 'thrust': return dist <= k.range - 10 && aimErr < 0.12 && !q.air && clear() ? { move: null } : null;
      case 'giggle': return dist <= k.radius - 14 && !q.air ? { move: null } : null;
      case 'pop': return !!q.bls && !room.moonProof(q) && q.bls.n >= p.chr.thrill.need && dist <= k.range - 14 && dist > 40 && aimErr < 0.2 && !q.air && now >= q.invulnUntil && now >= (q.wuUntil || 0) ? { move: null } : null;
      // V0.66（月面騎士）：強光——光澤夠、他在扇形裡、看得到，而且還沒被照瞎、震懾（正在蓄力、施放的人不用等他靠近）；
      //   武力升級——準心在他身上（落點 = 他的位置）、跳得到、看得到；貫穿——他還遠、身邊沒有人貼著就舉槍（接下來在 lanceHold 按住，對準了才放開）
      case 'decon': {
        const s = p.lus; if (!s || s.murk || s.n < k.cost || q.air || q.bo || q.mute || q.flashUntil > now || now < q.invulnUntil) return null;
        const casting = q.sk === 1 || q.chold || q.hw || q.bn || q.chan || q.kn || q.swl || q.mc || q.lan || (q.mz && q.mz.ph > 1);
        return dist <= k.range - (casting ? 8 : 45) && aimErr < k.arc * D2R * 0.35 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      }
      // V0.67（禁軍）：牢不可破——被貼身、血掉了一些；長驅直入——他在衝得到的距離、中間沒牆（接下來按住，蓄滿對準才放開）；熱血沸騰——快貼上去了
      case 'bastion': return dist < 60 && p.hp < p.maxHp * 0.75 ? { move: { x: q.x, y: q.y } } : null;
      // V0.68.1：百步穿楊——他還遠、看得到就舉起來（接下來按住）；鐵山靠——快貼上了、對準了；神龍抬首——扇形裡有兩個人，或自己血少、他貼著
      case 'javelin': return !p.thrown && !p.blw && dist > 120 && dist < k.range - 30 && aimErr < 0.3 && !q.air && clear() ? { move: null } : null;
      case 'lean': return dist < k.range + 8 && aimErr < 0.25 && !q.air && now >= q.invulnUntil && clear() ? { move: null } : null;
      case 'dragonroar': { let n = 0; for (const o of this.visible) if (!o.air && Math.hypot(o.x - p.x, o.y - p.y) < k.range - 15 && Math.abs(angDiff(Math.atan2(o.y - p.y, o.x - p.x), p.aim)) < k.arc * D2R * 0.45) n++; return n >= 2 || (n && dist < 110 && p.hp < p.maxHp * 0.6) ? { move: null } : null; }
      case 'onrush': return !p.thrown && !p.blw && dist > 40 && dist < k.range * 0.8 && aimErr < 0.3 && !q.air && now >= q.invulnUntil && clear() ? { move: null } : null;
      case 'rage': return dist < 120 && p.hp > p.maxHp * 0.3 ? { move: { x: q.x, y: q.y } } : null;
      case 'escalate': return dist >= 26 && dist <= k.range + k.lock * 0.4 && aimErr < 0.35 && !q.air && now >= q.invulnUntil && now >= (q.wuUntil || 0) && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      case 'transfix': { if (p.swing || dist < 130 || dist > k.range * 0.8) return null; for (const o of this.visible) if (Math.hypot(o.x - p.x, o.y - p.y) < 110) return null; return { move: null }; }
      // V0.51（女妖）：Q——打得到就放；E——在扇形裡；C——圈裡有兩個人身上停著蝴蝶、或打得死他、或十層淚水而且有人在圈裡
      case 'condole': return dist <= k.range + 20 && aimErr < 0.35 && !q.air ? { move: null } : null;
      case 'lament': return dist <= k.range * 0.85 && aimErr < 0.5 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: null } : null;
      case 'keening': {
        const t = room.tearsOf(p), r = k.radius * (1 + t.wide) - 24; if (dist > r) return null; let n = 0; for (const o of room.players.values()) if (o !== p && o.alive && !o.air && o.mth && !room.ally(p, o) && Math.hypot(o.x - p.x, o.y - p.y) < r) n++;
        const d = q.mth ? q.mth.d.n * k.perDeath : 0; return n >= 2 || room.hpSeen(p, q) + q.armor * 0.5 <= k.damage + d || (t.endless && dist < r * 0.7) ? { move: null } : null;
      }
      // V0.53（女妖的第二組）：圈裡有人就放；曲調在打架的時候放
      case 'resound': return dist <= k.radius - 10 && !q.air && now >= q.invulnUntil && now >= (q.wuUntil || 0) ? { move: null } : null;
      case 'rewrite': return dist <= 220 ? { move: null } : null;
      case 'stillsong': return dist <= k.radius - 40 && !q.air && now >= (q.wuUntil || 0) ? { move: null } : null;
      case 'champion': return dist < 95 && room.map.lineOfSight(p.x, p.y, q.x, q.y) ? { move: { x: q.x, y: q.y } } : null;
      case 'wrath': {
        const rm = room.lureRange(p), mine = !!q.bow && q.bow.by === p.id && q.bow.bysid === p.sid;
        return dist >= 20 && dist <= (mine ? k.markRange : k.range) * rm + k.radius * rm * 0.5 && aimErr < 0.5 && !q.air ? { move: null } : null;
      }
    }
    return null;
  }

  /*
   * V0.66（月面騎士）
   * lanceHold  「貫穿」舉槍瞄準中（p.lan）：C 要一直按著，放開就擲出去。準心跟著目標（槍飛得很快，只往他走的方向帶一點點），槍展開了、對準了就放開；
   *            他貼到身邊也直接放開。瞄準的時候站著不走（移速只剩四成）；瞄了 4 秒還對不準就按右鍵收起來（冷卻 1 秒）
   * lanceBlind 舉著槍的時候目標不見了：剛剛才看丟（1.5 秒內）——長槍穿牆，朝最後看到的位置擲；更久就收起來
   * moonGuard  該不該舉盾（只在自己這一下還沒好的空檔）：他的近戰正揮過來；他的法術正在蓄力或持續施放，而且光澤還吸收得了（混濁、快用完就不舉）
   */
  lanceHold(q, dist, now) {
    const p = this.p, s = p.lan, k = s.k, bit = SLOT_BITS[s.slot], t = now - s.t0, fly = (dist / k.speed + 0.05) * this.L.lead;
    const aim = Math.atan2(q.y + this.tvy * fly - p.y, q.x + this.tvx * fly - p.x) + this.err, off = Math.abs(angDiff(aim, this.aim));
    const ok = t >= k.draw && ((dist <= k.range - 20 && off <= Math.max(0.02, Math.atan2(k.width + 4, dist))) || dist < 60);
    if (ok) { if (this.prevBits & bit) this.stats.shots++; return { bits: 0, move: null, sprint: false, aim }; }      // 放開 = 擲出
    if (t > 4 && !(this.prevBits & IN.ALT)) return { bits: bit | IN.ALT, move: null, sprint: false, aim };
    return { bits: bit, move: null, sprint: false, aim };
  }
  lanceBlind(now) {
    const p = this.p, s = p.lan, k = s.k, bit = SLOT_BITS[s.slot];
    if (now - this.lastSeenAt < 1.5) {
      const aim = Math.atan2(this.lastY - p.y, this.lastX - p.x);
      if (now - s.t0 >= k.draw && Math.hypot(this.lastX - p.x, this.lastY - p.y) <= k.range && Math.abs(angDiff(aim, this.aim)) < 0.03) { if (this.prevBits & bit) this.stats.shots++; return { bits: 0, aim }; }
      return { bits: bit, aim };
    }
    return { bits: this.prevBits & IN.ALT ? bit : bit | IN.ALT, aim: this.aim };
  }
  moonGuard(q, dist, now) {
    const p = this.p, qw = WEAPONS[q.w], s = p.lus;
    if (p.swing || now >= p.nextFire[p.w] - 0.08) return false;      // 自己這一下好了：放下來揮
    if (q.swing && qw && qw.type === 'melee' && dist <= qw.range + PR + 14) return true;
    if (!s || s.murk || s.n < 8) return false;
    const k = q.hw ? q.hw.k : q.chold ? q.chold.k : q.chan ? q.chan.k : q.bn ? q.bn.k : q.kn ? q.kn.k : null;
    return !!k && STATUS.MAGIC.skill[k.kind] === 1 && dist <= (k.range || k.radius || 160) + 30;
  }

  /*
   * V0.63（林德蠕龍）
   * wyrmPart   對手拖著長身體：離我最近、看得到的那一節（頭也算）。回傳一個「位置換成那一節」的替身，其他欄位照舊讀到本人
   * wyrmWeapon 自己是林德蠕龍：貼身用前爪，搆不到、看得到就換毒液吐息（冷卻快好了才換）
   * wyrmFight  前爪對準了就揮；輪到第三下（尾掃，朝背後 270°）：120 px 內有人就出手，出手之後把頭轉開讓他落在掃得到的那一邊；吐息對準了就噴
   * wyrmWay    走路被敵方的身體擋住：尾巴那一頭繞得過去就繞，繞不過去就朝身體一直走（擠滿 squeeze 秒會翻過去），不亂跳
   */
  wyrmPart(q) {
    const p = this.p, map = this.room.map, s = q.lw.seg; let bx = q.x, by = q.y, bd = Math.hypot(q.x - p.x, q.y - p.y), hit = false;
    if (!map.lineOfSight(p.x, p.y, q.x, q.y)) bd = 1e9;
    for (let i = 0; i < s.length; i += 2) { const d = Math.hypot(s[i] - p.x, s[i + 1] - p.y); if (d < bd - 3 && map.lineOfSight(p.x, p.y, s[i], s[i + 1])) { bd = d; bx = s[i]; by = s[i + 1]; hit = true; } }
    return hit ? Object.create(q, { x: { value: bx }, y: { value: by } }) : q;
  }
  wyrmWeapon(q, now) {
    const p = this.p, room = this.room; let claw = -1, puff = -1;
    for (const i of p.slots) { const w = WEAPONS[i]; if (!room.canCarry(p, i)) continue; if (w.breath) puff = i; else if (w.type === 'melee') claw = i; }
    if (claw < 0 || puff < 0) return false;
    let want = claw;
    if (q) {
      const t = q.lw && q.chr.wyrm && !q.wr ? this.wyrmPart(q) : q, d = Math.hypot(t.x - p.x, t.y - p.y), C = WEAPONS[claw], B = WEAPONS[puff], near = (C.range + (this.wyrmTail(C) ? 40 : 0)) * p.hg.rangeMult + PR;
      if (d > near + (p.w === puff ? 0 : 10) && d < B.range * p.hg.rangeMult + 90 && now >= p.nextFire[puff] - 0.5) want = puff;
    }
    if (want !== p.w) { room.onSwitch(p, want); this.nextSwitch = now + 0.8 + this.rnd() * 0.3; this.stats.switches++; }
    return true;
  }
  // 下一下前爪是不是輪到尾掃
  wyrmTail(w) { const p = this.p, c = w.chain; return !!c && p.chainW === w.idx && p.chainStep >= 0 && this.room.time - p.chainAt <= (w.chainKeep || CFG.CHAIN_WINDOW) && !!c[(p.chainStep + 1) % c.length].back; }
  wyrmFight(q, dist, toQ, aimErr, ok, now) {
    const p = this.p, room = this.room, w = WEAPONS[p.w], los = room.map.lineOfSight(p.x, p.y, q.x, q.y), sw = p.swing && p.swing.w === p.w ? p.swing : null;
    let bits = 0, move = null, sprint = false, aim;
    const fire = () => { bits |= IN.FIRE; if (!(this.prevBits & IN.FIRE)) this.stats.shots++; };
    if (w.breath) {
      const reach = w.range * p.hg.rangeMult + PR;
      if (dist > reach * 0.8 || !los) { move = { x: q.x, y: q.y }; sprint = dist > reach; } else move = this.strafe(toQ, now, 0.5);
      if (ok && los && dist <= reach - 6 && aimErr < w.arc * D2R * 0.35) fire();
      return { bits, move, sprint, aim };
    }
    const claw = w.range * p.hg.rangeMult + PR, tail = sw ? !!sw.st.back : this.wyrmTail(w);
    if (dist > claw * 0.75 || !los) { move = { x: q.x, y: q.y }; sprint = dist > claw + 40; } else move = this.strafe(toQ, now, 0.5);
    if (tail) {
      const st = w.chain.find((c) => c.back), reach = (w.range + (st.range || 0)) * p.hg.rangeMult + PR;
      if (sw) aim = normAngle(toQ + Math.PI);             // 揮出去了：頭轉開，正前方 90° 掃不到
      else if (ok && los && dist <= reach - 4) { fire(); aim = normAngle(toQ + Math.PI); }
    } else if (ok && los && dist <= claw + 1 && aimErr < (w.arc || 90) * D2R * 0.4) fire();
    return { bits, move, sprint, aim };
  }
  wyrmWay(mb, now, tgt) {
    const p = this.p, room = this.room, map = room.map;
    if (this.wyGo) {                                        // 正在繞過尾巴
      const g = this.wyGo; if (now >= g.until || Math.hypot(g.x - p.x, g.y - p.y) < 6) this.wyGo = null; else { this.stuckAt = now; return this.steerDir(Math.atan2(g.y - p.y, g.x - p.x)); }
    }
    const ux = ((mb & IN.RIGHT) ? 1 : 0) - ((mb & IN.LEFT) ? 1 : 0), uy = ((mb & IN.DOWN) ? 1 : 0) - ((mb & IN.UP) ? 1 : 0);
    for (const w of room.players.values()) {
      if (!w.lw || !w.chr.wyrm || w === p || w === tgt || !w.alive || w.gone || w.wr || w.air || room.ally(p, w) || room.wyrmOver(p, w)) continue;
      const W = w.chr.wyrm, s = w.lw.seg, R = W.r + room.walkR(p) + 1.5; let hit = -1, bd = R;
      for (let i = 0; i < s.length; i += 2) { const ex = s[i] - p.x, ey = s[i + 1] - p.y, d = Math.hypot(ex, ey); if (d < bd && ex * ux + ey * uy > 0) { bd = d; hit = i; } }
      if (hit < 0) continue;
      const sq = this.wySq && this.wySq.id === w.id && now < this.wySq.until ? this.wySq : null;
      if (!sq) {
        // 剛碰到：尾巴那一頭繞得過去就繞（同一隻三秒內繞過一次還是被擋，就用擠的）
        const n = s.length, tx = s[n - 2], ty = s[n - 1]; let ex = tx - (n >= 4 ? s[n - 4] : w.x), ey = ty - (n >= 4 ? s[n - 3] : w.y), el = Math.hypot(ex, ey);
        if (el < 0.5) { ex = tx - w.x; ey = ty - w.y; el = Math.hypot(ex, ey); }
        const gx = el > 0.5 ? tx + ex / el * (R + 5) : tx, gy = el > 0.5 ? ty + ey / el * (R + 5) : ty, tried = this.wyTried && this.wyTried.id === w.id && now - this.wyTried.t < 3;
        if (!tried && el > 0.5 && Math.hypot(gx - p.x, gy - p.y) < 64 && Math.hypot(tx - w.x, ty - w.y) > 30 && !map.circleBlocked(gx, gy, PR) && segClear(map, p.x, p.y, gx, gy, PR)) {
          this.wyGo = { x: gx, y: gy, until: now + 1.2 }; this.wyTried = { id: w.id, t: now }; this.stuckAt = now;
          return this.steerDir(Math.atan2(gy - p.y, gx - p.x));
        }
        this.wySq = { id: w.id, until: now + W.squeeze + 0.8 };
      }
      this.stuckAt = now; this.unstickUntil = 0;           // 擠的時候不算卡住：朝那一節一直走
      return this.steerDir(Math.atan2(s[hit + 1] - p.y, s[hit] - p.x));
    }
    return mb;
  }

  awayDir(toQ) {
    // 往後退；後面是牆就往側邊
    const p = this.p, map = this.room.map;
    const back = normAngle(toQ + Math.PI);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.6, -1.6]) {
      const a = back + off;
      if (!map.circleBlocked(p.x + Math.cos(a) * 8, p.y + Math.sin(a) * 8, PR)) return a;
    }
    return back;
  }

  strafe(toQ, now, scale) {
    const p = this.p, map = this.room.map, L = this.L;
    if (now >= this.strafeUntil) {
      if (this.rnd() < L.strafe) { this.strafeDir = this.rnd() < 0.5 ? 1 : -1; this.standUntil = 0; }
      else { this.standUntil = now + 0.5 + this.rnd() * 0.6; }
      this.strafeUntil = now + 0.5 + this.rnd() * 1.1;
    }
    if (now < this.standUntil) return null;
    let a = toQ + this.strafeDir * Math.PI / 2 * (scale ? 1 : 1);
    if (map.circleBlocked(p.x + Math.cos(a) * 7, p.y + Math.sin(a) * 7, PR)) {
      this.strafeDir = -this.strafeDir;
      a = toQ + this.strafeDir * Math.PI / 2;
    }
    return { dir: a };
  }

  // ---------------------------------------------------------------- 換武器
  chooseWeapon(q, now) {
    const p = this.p, room = this.room;
    if (!p.slots || now < this.nextSwitch || room.busy(p) || p.swing) return;
    if (p.chr.wyrm && this.wyrmWeapon(q, now)) return;      // V0.63：兩把都是近戰那一類，照距離換
    let gun = -1, melee = -1;
    for (const i of p.slots) {
      const w = WEAPONS[i];
      if (!room.canCarry(p, i)) continue;
      if (w.type === 'gun') { const a = p.ammo[i]; if (w.noAmmo || (a && a.mag + a.res > 0)) gun = i; }
      else if (w.type === 'melee' && (melee < 0 || w.range > WEAPONS[melee].range)) melee = i;
    }
    let want = p.w;
    if (q && p.car && gun >= 0) {                         // V0.64：遠的用飛彈（還有彈、鎖得到），近了、打完了換回自動砲
      const dist = Math.hypot(q.x - p.x, q.y - p.y), mi = p.slots.find((i) => WEAPONS[i].missile), ci = p.slots.find((i) => WEAPONS[i].spool), ma = mi >= 0 ? p.ammo[mi] : null;
      if (mi >= 0 && ci >= 0) want = ma && ma.mag > 0 && dist > WEAPONS[mi].missile.minLock + (p.w === mi ? 15 : 50) && dist < WEAPONS[mi].range - 30 ? mi : ci;
    } else if (q) {
      const dist = Math.hypot(q.x - p.x, q.y - p.y);
      const cur = WEAPONS[p.w];
      if (gun >= 0 && melee >= 0) {
        const closeGun = WEAPONS[gun].id === 'shotgun';
        if (!closeGun && dist < Math.max(42, WEAPONS[melee].range + 14)) this.preferMelee = true;      // V0.9.4：近戰武器比較長的（君主之刃 34 px）早一點換過去
        else if (dist > 80) this.preferMelee = false;
        const a = p.ammo[gun];
        if (a && a.mag === 0 && p.reloadEnd && dist < 60) this.preferMelee = true;
        if (WEAPONS[gun].hitHeal && p.hp < p.maxHp * 0.6) this.preferMelee = false;      // V0.12：打中會回血的槍（魅魔的暴食的渴望）——血少了就換它，拉開距離邊打邊回
        want = this.preferMelee ? melee : gun;
      } else want = gun >= 0 ? gun : (melee >= 0 ? melee : p.w);
      if (cur.type === 'melee' && want === p.w) return;
    } else {
      want = gun >= 0 ? gun : (melee >= 0 ? melee : p.w);
      this.preferMelee = false;
    }
    if (want !== p.w && want >= 0) {
      room.onSwitch(p, want);
      this.nextSwitch = now + 1.0 + this.rnd() * 0.4;
      this.stats.switches++;
    }
  }

  // ---------------------------------------------------------------- 沒有目標時去哪裡
  pickGoal(now) {
    const p = this.p, room = this.room;
    // 需要補給：血少、沒子彈
    const gunIdx = p.slots ? p.slots.find((i) => WEAPONS[i].type === 'gun') : -1;
    const ga = gunIdx >= 0 && gunIdx !== undefined ? p.ammo[gunIdx] : null;
    const noAmmo = ga ? ga.mag + ga.res === 0 : false;
    const lowAmmo = ga ? ga.res < WEAPONS[gunIdx].mag : false;
    const hurt = p.car ? p.hp < p.maxHp * 0.6 : p.hp < 55;      // V0.64：車的生命上限只有 50，照比例算（不然它永遠覺得自己該去補血，停在補給箱旁邊不走）
    if (hurt || noAmmo || lowAmmo || (p.armor === 0 && !p.car)) {
      const g = this.findSupply(now, hurt, noAmmo || lowAmmo, p.armor === 0);
      if (g) return g;
    }
    // 剛被打：往攻擊方向找
    if (now < this.alertUntil) return { x: this.alertX, y: this.alertY };
    // 剛剛看到的人：去最後看到的位置
    if (now - this.lastSeenAt < 3) return { x: this.lastX, y: this.lastY };
    // 找人：往最近的對手的大概位置走（大家知道哪裡在打）；簡單難度一半時間到處晃
    if (now >= this.roamUntil || !this.roam) {
      let best = null, bestD = Infinity;
      if (this.rnd() < this.L.hunt && !(p.flashUntil > now)) {      // V0.66：被閃到、被強光照瞎的時候不知道別人在哪裡——只能去最後看到人的地方（上面那一條），不然就隨便走
        for (const q of room.players.values()) {
          if (q === p || !q.alive || q.gone || room.ally(p, q) || (q.wr && p.sawSkin !== q.wr.alias)) continue;
          const d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d < bestD) { bestD = d; best = q; }
        }
      }
      if (best) this.roam = { x: best.x + (this.rnd() - 0.5) * 120, y: best.y + (this.rnd() - 0.5) * 120 };
      else {
        const s = room.map.spawns[Math.floor(this.rnd() * room.map.spawns.length)];
        this.roam = { x: s.x, y: s.y };
      }
      this.roamUntil = now + 2.5 + this.rnd() * 2.5;
    }
    if (Math.hypot(this.roam.x - p.x, this.roam.y - p.y) < 16) { this.roamUntil = 0; return null; }
    return this.roam;
  }

  /*
   * V0.21（聖誕魔人）
   * yuleIdle：沒有對手的時候——附近沒有自己的煙囪就放一座；有禮物就隨機自己打開或留在路上（電腦也不知道好壞）
   * yuleFlue：血少又被貼身，鑽到離對手最遠的那一座；驚魂夜裡沒有冷卻，鑽到對手旁邊的那一座
   */
  yuleIdle(now) {
    const p = this.p, room = this.room;
    if (!p.chr.gifts || room.mode.skills === false || now < this.giftAt || now < p.lockUntil || now < p.stunUntil || p.swing || p.unw || p.fear || p.mute || p.nl) return 0;
    this.giftAt = now + 1.5 + this.rnd() * 2;
    if (p.gf.length) return this.rnd() < 0.5 ? IN.SWAP : IN.ULT;
    if (room.heist) {                                    // V0.22：偷禮物模式——在聖誕樹旁邊、散落禮物的地方埋陷阱
      const m = room.cOf(p).findIndex((k) => k && k.kind === 'maw'), H = room.heist.map;
      if (m >= 0 && now >= p.ccd[room.cOf(p)[m].uid] && this.rnd() < 0.6 && (Math.hypot(H.tree.x - p.x, H.tree.y - p.y) < 90 || H.scatter.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 40))) return SLOT_BITS[m];
    }
    const i = room.cOf(p).findIndex((k) => k && k.kind === 'chimney'), mine = room.stacks.filter((s) => s.o === p.id);
    if (i >= 0 && now >= p.ccd[room.cOf(p)[i].uid] && mine.length < 3 && !mine.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 220)) return SLOT_BITS[i];
    return 0;
  }
  yuleFlue(q, dist, now) {
    const p = this.p, room = this.room, k = p.chr.aux, night = !!room.nightOf(p);
    if (now < this.flueAt || p.fw || p.air || (!night && now < p.ccd[k.cdUid]) || now < p.lockUntil) return;
    const away = p.hp < p.maxHp * 0.35 && dist < 80, chase = night && dist > 110;
    if (!away && !chase) return;
    let best = null, bs = away ? 170 : 70;
    for (const s of room.stacks) {
      if (s.o !== p.id) continue;
      const d = Math.hypot(s.x - q.x, s.y - q.y);
      if (away ? d > bs : d < bs) { bs = d; best = s; }
    }
    this.flueAt = now + 0.5;
    if (best) { room.onPick(p, best.id); this.stats.skills++; }
  }

  findSupply(now, needHp, needAmmo, needArmor) {
    const p = this.p, room = this.room, map = room.map;
    let best = null, bestD = 520;
    const consider = (x, y, use, extra) => {
      const d = Math.hypot(x - p.x, y - p.y) + (extra || 0);
      if (d < bestD) { bestD = d; best = { x, y, use, slow: false }; }
    };
    if (needHp || needAmmo) {
      for (let i = 0; i < map.supplies.length; i++) {
        if (now < room.supplyAt[i]) continue;
        const s = map.supplies[i];
        consider(s.x, s.y, true, needHp ? 0 : 60);
      }
    }
    // V0.21：地上的禮物盒看起來像補給——照難度的 lure 決定上不上當（每一個盒子只想一次；電腦也看不出哪一個是陷阱）
    if (room.boxes.length) {
      const sight = room.sightOf(p);
      for (const b of room.boxes) {
        if (b.o === p.id || b.victim || (sight && Math.hypot(b.x - p.x, b.y - p.y) > sight)) continue;
        if (!this.boxOk.has(b.id)) this.boxOk.set(b.id, this.rnd() < this.L.lure * 0.6);
        if (this.boxOk.get(b.id)) consider(b.x, b.y, false, 40);
      }
    }
    if (this.boxOk.size > 40) this.boxOk.clear();
    if (room.items.size) {
      for (const it of room.items.values()) {
        if (it.kind === KIND.med && needHp) consider(it.x, it.y, false, 0);
        else if (it.kind === KIND.ammo && needAmmo) consider(it.x, it.y, false, 20);
        else if (it.kind === KIND.armor && needArmor) consider(it.x, it.y, false, 140);
      }
    }
    return best;
  }

  // V0.45：有隊友要把我擲出去。隔一下（反應時間）再看：殘血、背著禮物就不要，其他都答應
  tossAsk(now) {
    const p = this.p, by = this.room.askOf(p);
    if (!by) { this.askSeen = 0; return; }
    if (!this.askSeen) this.askSeen = now + this.L.react;
    if (now >= this.askSeen && p.hp > p.maxHp * 0.4 && !(p.bag && p.bag.length) && !(this.room.ctf && this.room.ctf.laden(p))) this.room.acceptToss(p);
  }
  tryUse(now) {
    if (now < this.useAt) return;
    const p = this.p, room = this.room, map = room.map;
    let near = false;
    for (let i = 0; i < map.supplies.length; i++) {
      if (now < room.supplyAt[i]) continue;
      const s = map.supplies[i];
      if (Math.hypot(s.x - p.x, s.y - p.y) <= CFG.SUPPLY_RADIUS - 1) { near = true; break; }
    }
    if (near) { room.onUse(p); this.useAt = now + 0.5; this.stats.uses++; }
  }

  // ---------------------------------------------------------------- 躲手榴彈
  grenadeThreat(now) {
    const p = this.p, room = this.room;
    if (!room.grenades.length) return null;
    let worst = null, wd = Infinity;
    for (const g of room.grenades) {
      if (g.tid !== 'frag') continue;
      if (!this.dodged.has(g.id)) { this.dodged.add(g.id); if (this.rnd() >= this.L.dodge) this.dodged.add(-g.id); }
      if (this.dodged.has(-g.id)) continue;
      const T = THROWABLES.frag;
      const left = Math.max(0, g.at - now);
      const k = (1 - Math.exp(-T.drag * left)) / T.drag;      // 剩下會滑多遠（不算反彈）
      const gx = g.x + g.vx * k, gy = g.y + g.vy * k;
      const d = Math.hypot(gx - p.x, gy - p.y);
      if (d < T.radius + 14 && d < wd) { wd = d; worst = { x: gx, y: gy }; }
    }
    if (this.dodged.size > 64) this.dodged.clear();
    if (!worst) return null;
    return this.awayDir(Math.atan2(worst.y - p.y, worst.x - p.x));
  }

  // Boss 模式（V0.10）：站在 Boss 的預警裡，就往最近的邊走出去。每 0.6 秒擲一次骰子決定這一段時間會不會躲；走不過去（牆）就換旁邊的方向
  dodgeWarn(now) {
    const a = this.room.boss.danger(this.p);
    if (a === null) return null;
    if (now >= (this.warnRoll || 0)) { this.warnRoll = now + 0.6; this.warnOk = this.rnd() < this.L.dodge; }
    if (!this.warnOk) return null;
    const p = this.p, map = this.room.map;
    for (const off of [0, 0.7, -0.7, 1.4, -1.4]) if (!map.circleBlocked(p.x + Math.cos(a + off) * 9, p.y + Math.sin(a + off) * 9, PR)) return a + off || 1e-6;
    return a || 1e-6;
  }

  // V0.16：站在別人的魔彈法陣的路徑上、或傾洩魔彈的範圍裡，就往旁邊走出去。同一個法陣只擲一次骰子決定躲不躲（照難度的 dodge）
  dodgeHex(now) {
    const o = this.room.hexDanger ? this.room.hexDanger(this.p, now) : null;
    if (!o) return null;
    if (o.key !== this.hxKey) { this.hxKey = o.key; this.hxOk = this.rnd() < this.L.dodge; }
    if (!this.hxOk) return null;
    const p = this.p, map = this.room.map;
    for (const off of [0, 0.5, -0.5, Math.PI, 1.1, -1.1]) if (!map.circleBlocked(p.x + Math.cos(o.ang + off) * 9, p.y + Math.sin(o.ang + off) * 9, PR)) return normAngle(o.ang + off) || 1e-6;
    return o.ang || 1e-6;
  }

  // ---------------------------------------------------------------- V0.27（巫女）
  // 清淨事祓划不划算：對手身上有幾種暫時的增益、會減半的層數，加上附近有幾個召喚物
  mikoWorth(q, r) {
    const p = this.p, room = this.room, now = room.time;
    let n = 0;
    for (const d of STATUS.BUFF) { const v = q[d.key]; if (v && !(typeof v === 'object' && Number.isFinite(v.until) && v.until <= now)) n++; }
    for (const d of STATUS.STACK) { const v = q[d.key], c = v && typeof v === 'object' ? v.n : v; if (c >= 6 || (d.key === 'gdb' && c >= 2)) n++; }
    for (const o of room.players.values()) if (o !== q && o.alive && STATUS.summonOf(o.chr) && !room.ally(p, o) && Math.hypot(o.x - p.x, o.y - p.y) <= r) n++;
    if (q.sh && q.sh.up) n++;
    return n;
  }
  mikoCrowd(r) {
    const p = this.p, room = this.room;
    let n = 0;
    for (const o of room.players.values()) if (o !== p && o.alive && !o.air && !room.ally(p, o) && Math.hypot(o.x - p.x, o.y - p.y) <= r) n++;
    return n;
  }
  // 該不該跳神樂、該不該換組；回傳要按的鍵（0 = 不用）
  mikoTurn(q, dist, now) {
    const p = this.p, room = this.room;
    if (p.muga || p.swing || now < p.lockUntil || now < p.stunUntil) return 0;
    const list = p.chr.sets.list, kag = list[0].skills.find((k) => k && k.kind === 'kagura');
    const bad = (p.charm && p.charm.flee) || p.fear || p.mute || p.nl || (p.bind && !(p.bind.slow > 0)) || p.bleeds || (p.wt && p.wt.n >= 2) || p.bsl || p.tangle > now || p.pan || (p.dim && p.dim.slow > 0.2) || p.hxf;
    if (kag && bad && now >= p.ccd[kag.cdUid] && this.skillOk) {
      if (p.gi === 0) { if (!(this.prevBits & SLOT_BITS[0])) { this.skillOk = false; this.stats.skills++; return SLOT_BITS[0]; } return 0; }
      if (!(this.prevBits & IN.SWAP) && now >= p.setAt) { this.swapAt = now + 3; return IN.SWAP; }
      return 0;
    }
    if (now < this.swapAt || now < p.setAt || (this.prevBits & IN.SWAP)) return 0;
    const first = this.swapAt === 0;
    this.swapAt = now + 1.2 + this.rnd() * 1.2;
    if (first) return 0;
    const worth = this.mikoWorth(q, 130), har = list[0].skills[2];
    // 增益多、召喚物多（而且清淨事祓放得出來）→ 和魂；貼身或人多 → 荒魂；都不是就看哪一邊離得近
    const want = worth >= 2 && now >= p.ccd[har.cdUid] ? 0 : (dist < 95 || this.mikoCrowd(130) >= 2 ? 1 : (dist > 150 ? 0 : p.gi));
    return want !== p.gi ? IN.SWAP : 0;
  }
  // 站在還沒收網的三千大世界裡、或別人的火焰裡：照難度的 dodge 決定躲不躲
  dodgeMiko(now) {
    const o = this.room.worlds.length || this.room.flames.length ? this.room.mikoDanger(this.p, now) : null;
    if (!o || (this.p.bind && !(this.p.bind.slow > 0))) return null;
    if (now >= (this.mkRoll || 0)) { this.mkRoll = now + 0.9; this.mkOk = this.rnd() < this.L.dodge; }
    if (!this.mkOk) return null;
    const p = this.p, map = this.room.map;
    for (const off of [0, 0.5, -0.5, 1.1, -1.1]) if (!map.circleBlocked(p.x + Math.cos(o.ang + off) * 9, p.y + Math.sin(o.ang + off) * 9, PR)) return normAngle(o.ang + off) || 1e-6;
    return o.ang || 1e-6;
  }
  // 照這個方向再走幾步會不會撞上敵方的結界（撞得碎的不用管）
  wardAhead(mb) {
    const p = this.p, room = this.room;
    if (room.unmovable(p)) return false;
    const dx = ((mb & IN.RIGHT) ? 1 : 0) - ((mb & IN.LEFT) ? 1 : 0), dy = ((mb & IN.DOWN) ? 1 : 0) - ((mb & IN.UP) ? 1 : 0), L = Math.hypot(dx, dy);
    return L > 0 && !!room.wardBlock(p.id, p.sid, p.x, p.y, p.x + dx / L * 9, p.y + dy / L * 9);
  }

  // ---------------------------------------------------------------- 移動
  steerDir(ang) {
    const p = this.p, map = this.room.map, R = PR, look = 3.5;
    if (p.car) { this.carAng = ang; return DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8].bits; }      // V0.64：車照確切的方向開（carBits），不用挑八個方向裡哪一個沒被擋住——擋住了 stepCar 自己會順著滑
    let best = 0, bestS = -Infinity;
    for (const d of DIRS) {
      let s = Math.cos(angDiff(d.a, ang));
      if (s < -0.1) continue;
      if (map.circleBlocked(p.x + d.cx * look, p.y + d.cy * look, R)) s -= 1.6;
      if (s > bestS) { bestS = s; best = d.bits; }
    }
    return bestS > -0.5 ? best : 0;
  }

  follow(x, y, now) {
    const p = this.p, map = this.room.map;
    if (p.hopN !== this.hopN) { this.hopN = p.hopN; this.path = null; this.repathAt = 0; }      // V0.60：到了另一層，路重新找
    if (this.room.tk) { const q = this.room.tk; if (this.room.tkSafe(p)) return 0; if (q.K.onTrack(p.x, p.y)) return this.steerDir(p.y < (q.K.train.y0 + 2) * 16 ? -Math.PI / 2 : Math.PI / 2); }      // 坐車的時候不動；掉在軌道上先爬上來
    const dGoal = Math.hypot(x - p.x, y - p.y), R = p.car ? this.room.walkR(p) : PR, nav = Nav.of(map, R);      // V0.64：車走另一份路線（一格寬的縫過不去）
    if (dGoal < (p.car ? 10 : 4)) return 0;
    // 直接走得到就不用尋路
    if (dGoal < 140 && segClear(map, p.x, p.y, x, y, R)) {
      this.path = null;
      return this.steerDir(Math.atan2(y - p.y, x - p.x));
    }
    const moved = !this.pathTo || Math.hypot(this.pathTo.x - x, this.pathTo.y - y) > 28;
    if (!this.path || now >= this.repathAt || moved || this.pathI >= this.path.length) {
      this.path = nav.find(p.x, p.y, x, y);
      this.pathI = 0; this.pathTo = { x, y };
      this.repathAt = now + 0.6 + this.rnd() * 0.5;
      this.stats.paths++;
      if (!this.path) return this.steerDir(Math.atan2(y - p.y, x - p.x));
    }
    const path = this.path;
    // 走到的路徑點就跳過
    while (this.pathI < path.length - 2 && Math.hypot(path[this.pathI] - p.x, path[this.pathI + 1] - p.y) < (p.car ? 9 : 5)) this.pathI += 2;
    // 往前看：直線走得到的最遠路徑點
    let ti = this.pathI;
    for (let j = this.pathI + 2; j < Math.min(path.length, this.pathI + 14); j += 2) {
      if (segClear(map, p.x, p.y, path[j], path[j + 1], R)) ti = j; else break;
    }
    const tx = path[ti], ty = path[ti + 1];
    if (ti === path.length - 2 && Math.hypot(tx - p.x, ty - p.y) < 4) return 0;
    return this.steerDir(Math.atan2(ty - p.y, tx - p.x));
  }

  checkStuck(mb, now) {
    const p = this.p;
    if (now - this.stuckAt < 0.5) return;
    const moved = Math.hypot(p.x - this.stuckX, p.y - this.stuckY);
    const tried = (mb & MOVE_BITS) !== 0 && !p.fs && !p.dash && p.sk === 0 && now >= p.stunUntil;
    if (tried && moved < 2.5 && now >= this.unstickUntil) {
      this.unstickUntil = now + 0.3 + this.rnd() * 0.35;
      this.unstickDir = this.rnd() * TAU;
      this.repathAt = 0;
      this.stats.stuck++;
    }
    this.stuckX = p.x; this.stuckY = p.y; this.stuckAt = now;
  }
}

function gauss(rnd) { let u = 0, v = 0; while (u === 0) u = rnd(); while (v === 0) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }

// 隨機一組電腦對手的配置（經過 normalize，保證合法）。mode：模式的 id——Boss 模式的難度是照原本那幾個角色當隊友量的，所以跳過 boss: false 的（V0.18）
function pickLoadout(rnd, i, mode) {
  const M = MODES.get(mode), list = mode === 'boss' ? ARCHETYPES.filter((x) => x.boss !== false) : M && (M.coop || M.teams) ? ARCHETYPES : ARCHETYPES.filter((x) => !x.team);      // V0.47：沒有隊友的模式不選樂團指揮
  const a = list[(i === undefined ? Math.floor((rnd || Math.random)() * list.length) : i) % list.length];
  return Loadout.normalize({ c: a.c, t: a.t, e: Object.assign({}, a.e) });
}
// ARCHETYPES 的第 i 組（V0.49，server/lineup.js 挑的）
function loadoutOf(i) { const a = ARCHETYPES[i]; return Loadout.normalize({ c: a.c, t: a.t, e: Object.assign({}, a.e) }); }

module.exports = { Bot, Nav, CELL, LEVELS, LEVEL_IDS, ARCHETYPES, NAMES, NAME_PREFIX, BAND, pickLoadout, loadoutOf, segClear };
