'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的眼睛和耳朵
 *
 * 「夢魘沒有任何特權」靠這個檔案的形狀保證，不靠大腦自己守規矩：
 *   - 資料只有一個來源：feed(封包)。那是 room.broadcast() 送給「這位玩家」的那一份，和真人的瀏覽器收到的走同一條路，
 *     所以煙霧、閃光、視野變暗、偽裝（化名）、分不出來的禮物盒、只有本人看得到的標記，伺服器已經先照規則藏好了。
 *   - 封包裡瀏覽器收得到、但真人在畫面上看不到的，這裡再拿掉（下面「拿掉的東西」）。
 *   - 大腦（server/nightmare.js 的 Mind）只拿得到 look 這個物件，沒有 room、沒有任何玩家物件。原始的封包和還沒「看到」的畫面關在
 *     open() 的閉包裡，從大腦摸不到。test/v32-bots.js 會把大腦摸得到的東西整個走一遍。
 *
 * 拿掉的東西：
 *   - 鏡頭（480×270，會往準心的方向偏一點，和 public/js/game.js 的 updateCamera 一樣）以外的人、物品、場上的東西。封包裡其實有整張地圖的人
 *   - 別人的精確生命：只留頭上血條的 12 格（render.js 的 drawBars）。hit 事件附帶的「剩餘生命」也拿掉
 *   - 名單上「這個名字是化名」的記號（瀏覽器只拿它來決定不要播腳步聲）。這裡也只拿它做同一件事：偽裝的人走路沒有腳步聲
 *   - 被閃光彈閃到（整個畫面是白的）、視野被弄暗（只看得到身邊一圈）的時候，圈外的東西一樣看不到：人伺服器已經不送了，地上的東西、飛彈由這裡拿掉
 *   - 鏡頭外發生的事只剩下「聽到」：大概在左邊還是右邊、多遠、是什麼聲音（真人的喇叭只有左右聲道，分不出上下）
 * 反應時間：別人的動作晚 LAG 個 tick 才看得到（look.tracks、look.events、look.haz…），聲音也一樣；自己的狀態（畫面下方的 HUD）是即時的。
 * 省時間：大腦兩個 tick 想一次（BEAT；每個夢魘排在單數或雙數，o.beat），所以別人在哪裡、場上有什麼，也只在輪到自己的那一刻整理（look.due）。
 * 事件每一刻都收，不會漏掉。
 *
 * look 的內容（大腦只能讀）：
 *   id 我的編號、tick / now 現在、map 地圖、me 自己、hud 封包裡只給自己的那一格（冷卻、體力、層數…）
 *   tracks  Map 編號 → Track：看過的人（最後看到的位置、速度、血條、武器、狀態、看過他出過的招）
 *   events  這一次新看到的事件（格式和封包一樣），times 是每一個發生的時間；own 自己的事件（即時）
 *   due     這一刻輪到我想了（odd = 每兩次裡的第二次，裝置跟不上時跳過的就是它；每個夢魘錯開）；stir = 上次想過之後，有誰走進了畫面、有新的事件或聲音
 *   heard   最近聽到的聲音 [{ t, x, y, kind, near }]：左右和遠近大概準，上下是猜的
 *   haz     場上看得到、會影響走位的東西（火、霧、寒氣、結界、預警…）
 *   items、supply、boxes、gifts…  看過的物品與補給；roster 名單（記分板上看得到的）
 *   lover   魔彈射手瞄準時，畫面邊緣指著「愛人」的箭頭 { a 角度 }（沒有箭頭 = null）
 *   guide   偷禮物模式還背得動的時候，身邊指著最近禮物的箭頭 { a 角度 }
 *   night   別人的聖誕驚魂夜 { o 誰, left 還剩幾秒 }
 *   pact、ties、lines  盟約、我連出去的線、看得到的別人的線（V0.33，格式見 server/mind-fate.js）
 *   lamp   歌劇院的大水晶燈 { ph 0 掛著 1 正在掉 2 沒有 3 正在降下來, hp 耐久, at 這個階段什麼時候結束, wreck 殘骸留到什麼時候 }（耐久條大家都看得到；沒有燈的地圖是 null）
 *   戴著半邊面具的敵人（V0.54）：伺服器沒有送他的生命和狀態。t.lar > 0，t.hp 從最後一次知道的數字開始，只照看到的傷害往下扣
 *   flues、myTraps  自己的煙囪（鑽煙囪的選單上看得到）、自己和隊友放的陷阱
 *   林德蠕龍（V0.63）：血條旁邊的龍鱗和拖在後面的身體大家都看得到——t.sc 龍鱗還剩幾點（-1 = 這個角色沒有龍鱗）、t.scMax 上限、t.body [x1, y1, …] 每一節的位置（沒有身體 = null）、t.scT 最後一次看到他受傷；
 *     自己的在 me.sc、me.scMax、me.body。地上的毒液在 haz（k: 'venom'，x、y 是噴出來的位置，r 多遠、ang 方向、arc 幾度）
 *   月面騎士（V0.66）：胸口月長石的亮度、地上的月光大家都看得到（封包的 mst）——t.lu 光澤（-1 = 這個角色沒有）、t.murk 混濁到什麼時候（0 = 沒有）；自己的在 me.lu、me.murk（秒數在 hud.lu）。
 *     舉槍的姿勢（ACT.LANCE）看得到，瞄準線看不到：t.act0[ACT.LANCE] = 什麼時候舉起來的。被瞄準線掃到的那一聲低鳴（Khm）只有自己聽得到，放在 look.own。
 */
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const MAPS = require('../shared/maps.js');
const { WEAPONS, THROWABLES, ACT } = require('../shared/weapons.js');

const hyp = (x, y) => Math.sqrt(x * x + y * y);
const DT = CFG.DT, FL = CFG.FL, HW = CFG.VIEW_W / 2, HH = CFG.VIEW_H / 2;
const BEAT = 2;                  // 大腦幾個 tick 想一次
const LAG = 4;                   // 別人的動作晚幾個 tick 才看得到。輪到自己的時候一次看完「4 個 tick 前」和「3 個 tick 前」的事，加上按鍵要到下一個 tick 才生效：別人出招、開槍、聲音平均 0.15 秒，走位改變平均 0.18 秒
const KINDS = { ammo: 2, med: 3, armor: 4, throw: 5 }, MASK = 6;      // MASK：V0.54 半邊面具，出現的位置不固定
const LAR = 30;                  // 面具一開始有多少（shared/opera.js 的 armor；遊戲說明寫的）
//      // 地上的東西在封包裡的代號（和 server/room.js 的 KIND 一樣）
const EDGE = 6;                  // 人的中心在畫面外幾 px 以內，身體還露在畫面裡
const BARS = 12;                 // 頭上的血條有幾格
// 腳步聲：和 public/js/game.js 的 footsteps() 同一套數字
const STRIDE = 25, STRIDE_RUN = 32, STEP_HEAR = 230;
const MUTE = new Set([ACT.AIR, ACT.LAND, ACT.BAT, ACT.POUNCE, ACT.ALOFT, ACT.VAULT, ACT.WRATH, ACT.ASSAULT, ACT.COCOON, ACT.CRUSADE, ACT.GULP, ACT.FLUE, ACT.ORBIT, ACT.FURIOSO, ACT.SLIDE, ACT.TOSSED, ACT.SKID, ACT.RISE, ACT.PODIUM, ACT.DACAPO]);
// 鏡頭外聽得到的聲音：事件 → [最遠幾 px, 哪一種]
const SOUND = { twx: [620, 'boom'], shot: [430, 'shot'], hxf: [430, 'shot'], sw: [240, 'swing'], cs: [380, 'skill'], sk: [380, 'skill'], fs: [300, 'skill'], hl: [430, 'skill'], fy: [300, 'skill'], ex: [480, 'boom'], cx: [400, 'boom'], hit: [280, 'fight'], gb: [320, 'skill'], tg: [320, 'skill'], bk: [320, 'skill'], qmb: [320, 'skill'], vkw: [480, 'skill'], vst: [480, 'boom'], vmd: [300, 'boom'], qfs: [300, 'fight'], gsw: [260, 'swing'], gsl: [320, 'swing'], gwl: [380, 'boom'], gtx: [320, 'skill'], gld: [420, 'boom'], Klt: [480, 'skill'], Klh: [380, 'fight'] };      // Klt、Klh：V0.66，長槍擲出、貫穿
// 事件的位置寫在第幾欄；沒列出來的，位置就是 e[1] 那個人站的地方
const AT = { tww: 1, twx: 1, lws: 4, lwb: 2, lwp: 2, lwk: 2, shot: 3, be: 2, hit: 4, spawn: 2, ex: 2, cx: 2, hl: 3, die: 4, tg: 3, sq: 2, zh: 1, dr: 1, lk: 1, bk: 2, kis: 3, pit: 3, df: 3, dn: 3, al: 3, dy: 3, sv: 2, rc: 2, wt: 4, xj: 4, xr: 3, xh: 3, hxf: 2, hxr: 2, hxe: 2, ych: 3, ycx: 2, yp: 3, ymw: 3, yfl: 3, yfr: 1, ybl: 2, ygf: 3, mwd: 2, mhr: 2, mhm: 2, msz: 3, hsp: 2, hsl: 4, fbn: 4, amd: 2, fsv: 3, qsl: 3, qmb: 2, vkw: 2, vst: 2, vcd: 2, vsp: 2, vmd: 3, vml: 3, qfs: 5, gsl: 4, gsh: 4, gwl: 3, gtx: 6, gld: 3, obt: 3, Klt: 3, Klh: 4, Kab: 3, Kim: 2 };
// 這些事件的 e[1] 不是玩家的編號（是東西的編號、代碼、座標…）：剛好和我的編號一樣也不是我的事
const THING = new Set(['tww', 'twx', 'twh', 'twb', 'be', 'ex', 'cx', 'zh', 'dr', 'lk', 'mwd', 'hxe', 'ycx', 'yfr', 'sv', 'ymw', 'yp', 'ycl', 'Klt', 'Klh', 'Ibd']);      // Klt、Klh（V0.66）：第二欄是長槍的編號
// 每個人都會知道的事（擊殺訊息、比賽流程、全場都聽得到的槍響）
const PUBLIC = new Set(['twb', 'twh', 'left', 'gone', 'back', 'end', 'map', 'start', 'zw', 'bo', 'tl', 'hx7', 'hsd', 'hso', 'hsf', 'ynt', 'opd', 'oms', 'ome', 'opg', 'odc']);

// 寫在我的 HUD 上的事：第幾欄是我（V0.33：道破封住了我哪一格）
const TOLD = { utk: 2 };

const SEAL_MAX = 20;             // 道破最多封幾秒（寫在說明裡）

const NONE = Object.freeze([]);

class Track {
  constructor(id) {
    this.id = id; this.c = null; this.team = -1; this.npc = false; this.lord = 0;
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.t = -1e9;       // 那一刻站在哪裡（t = 那一刻的時間）
    this.aim = 0; this.w = 0; this.fl = 0; this.act = 0; this.bits = 0; this.lx = 0;
    this.max = 100; this.seg = BARS; this.hp = 100;                       // 血條幾格、估計的生命
    this.alive = false; this.seen = false; this.since = -1e9; this.at = -1e9;      // 現在看得到嗎、這一次從什麼時候開始看到、最後一次看到
    this.casts = {}; this.act0 = {};                                      // 看過他放技能：uid → 什麼時候（冷卻從那一刻算起）；act0 = 每一種動作最近一次開始的時間
    this.swT = -1e9; this.shotT = -1e9;      // 最近一次揮擊、開槍
    this.stunTo = -1e9; this.brokenTo = -1e9; this.armless = false;       // 被打暈到什麼時候、被破防到什麼時候、武器擲出去了
    this.arm = 0;                                                         // 估計還有多少護甲（打他的時候跳出來的「甲 N」；沒打過 = 不知道）
    this.walked = 0; this.steps = 0;                                      // 在身邊走了多遠、聽到幾步（偽裝的人沒有腳步聲）
    this.sx = null; this.sy = null;                                       // 陰影
    this.rush = null;                                                     // 正在衝刺：哪一招、什麼時候、從哪裡開始
    this.wind = null;                                                     // 正在蓄力：哪一招、什麼時候開始
    this.skin = false;                                                    // 殺過人（皮行者：手上有剝來的皮）
    this.stunAt = -1e9; this.got = 0;
    this.lar = 0;                                                         // V0.54：臉上戴著半邊面具（看不到他的狀態），估計還擋得掉多少（0 = 沒戴）
    this.sc = -1; this.scMax = 0; this.body = null; this.scT = -1e9; this.chain = -1; this.chainW = -1;      // V0.63：龍鱗、身體、最後一次看到他受傷、上一下揮的是連段的第幾段（哪一把）
    this.lureTo = -1e9; this.lureFree = -1e9;                             // 被魅惑、嚇跑到什麼時候（頭上看得到）；什麼時候才會再被魅惑（結束後幾秒，遊戲說明寫的）
    this.jd = 0; this.srnTo = 0;                                         // V0.68（如意）：身邊的寶珠還剩多少、身上的水紋（高山流水）到什麼時候（現在有就是現在 + 0.4 秒；他自己的被動看角色資料）
    this.wardTo = 0; this.rageTo = 0;                                    // V0.67（禁軍）：牢不可破、暴怒到什麼時候（腳下的圈、甲縫的紅光大家都看得到）
    this.lu = -1; this.murk = 0; this.dzTo = -1e9;                        // V0.66：月長石的光澤（-1 = 沒有月長石）、混濁到什麼時候；被強光照到、瞎到什麼時候（看得到他被照到的那一下）
  }
}

// 別人頭上的血條畫多長：和 render.js 的 drawBars 用同一套算法（只看得到角色和狀態算得出來的上限）
// V0.64：這個人是不是一輛車——[車頭方向, 前進的速度, 後門開幾成, 煙霧彈幾顆, 狀態位元, 乘客幾人]（畫面上都看得到；格式在 server/hound.js 的 hdc）
function carOf(msg, id) { const l = msg.hdc; if (!l) return null; for (const q of l) if (q[0] === id) return q.slice(1); return null; }
// V0.62：這個人頭上有幾片花瓣（快感幾層）
// V0.63：這個人的龍鱗和身體（msg.wm 的那一列：[誰, 龍鱗, 上限, x1, y1, …]）
function wyrmOf(msg, id) { const l = msg.wm; if (!l) return null; for (const q of l) if (q[0] === id) return q; return null; }
function blissOf(msg, id) { const l = msg.bl; if (!l) return 0; for (const q of l) if (q[0] === id) return q[1]; return 0; }
// V0.66：這個人胸口的月長石——[誰, 光澤, 混濁還剩幾秒]（msg.mst 的那一列；沒有 = 不是月面騎士這一類）
// V0.67：這個人身上的牢不可破、暴怒——[誰, 還剩幾秒, 還剩幾秒, 蓄力了多久]（msg.ig 的那一列；沒有 = 都沒在作用）。還剩幾秒畫面上看不到，只記「現在有沒有」
function yuOf(msg, id) { const l = msg.ryu; if (!l) return null; for (const q of l) if (q[0] === id) return q; return null; }      // V0.68：[誰, 寶珠, 上限, 高山流水還剩幾秒]；敵人的秒數畫面上看不到，只記「現在有沒有」
function igOf(msg, id) { const l = msg.ig; if (!l) return null; for (const q of l) if (q[0] === id) return q; return null; }
function moonOf(msg, id) { const l = msg.mst; if (!l) return null; for (const q of l) if (q[0] === id) return q; return null; }
function barMax(c, bits) {
  let m = c.stats.hp || CFG.MAX_HP;
  if (c.passive && bits) m = CHARS.passiveMaxHp(c.passive, bits, m);
  else if (c.hunger) m += CHARS.hungerMods(c.hunger, CHARS.hungerOfBits(c, bits)).hpAdd;
  else if (c.domain) m = Math.round(m * CHARS.domainMods(c.domain, CHARS.domainOfBits(c, bits)).hp);
  return m;
}

/*
 * o = { map 地圖 id, mode 模式資料, rnd 亂數, team }。回傳 { look, feed }：
 *   feed(封包) 由外殼接在 socket.emit 上；look 交給大腦
 */
function open(id, o) {
  const rnd = o.rnd || Math.random;
  const look = {
    id, tick: 0, now: 0, map: o.mapOf ? o.mapOf() : MAPS.get(o.map), lamp: null, train: null, war: null, seat: -1, heat: 0, mode: o.mode, lag: LAG,
    me: { id, c: null, x: 0, y: 0, aim: 0, hp: 0, max: 100, w: 0, fl: 0, act: 0, bits: 0, lx: 0, alive: false, team: -1 },
    hud: null, tracks: new Map(), roster: {}, hexed: {}, events: [], own: [], mail: [], heard: [], haz: [], nades: [], dots: null, flues: [], myTraps: [],
    items: new Map(), supply: [], points: [], boxes: new Map(), gifts: new Map(), traps: null, bags: new Map(),
    match: [0, -1, 1], wave: null, boss: null, score: null, pods: NONE, vitals: null, lows: NONE, deaf: false, lover: null, guide: null, flags: null, night: null, pact: null, ties: [], lines: [], aim: 0, aimD: 0, cx: 0, cy: 0, round: 0, seenAt: 0,
    times: [], due: false, odd: false, stir: false, beat: BEAT
  };
  const queue = [], post = [], alias = {}, who = {}, met = {}, pace = new Map(), fakes = [], ours = new Set(), ears = [], beat0 = (o.beat || 0) % BEAT, half = Math.floor((o.beat || 0) / BEAT) % 2; let round = 0;
  const raw = { it: [], sm: [], fg: [], fz: [], zn: [], ms: [], bs: [], hg: [] };      // 有變才送的清單：最近一次的樣子（鏡頭移過去才看得到）
  resetMap();

  function resetMap() {
    look.supply = look.map.supplies.map((s) => ({ x: s.x, y: s.y, up: true, at: -1e9 }));
    // 固定刷新點（急救包、護甲片、投擲物…）：地圖上哪裡會有是玩過就知道的事；現在還在不在，要看到才知道（沒看過當作在，看到被撿走的照重生時間算）
    const pk = look.mode.pickups, guns = look.mode.guns !== false;
    look.points = pk === false || !pk ? [] : look.map.items.filter((d) => KINDS[d.kind] && (pk !== 'support' || d.kind === 'med' || d.kind === 'ammo') && (pk !== 'melee' || (d.kind !== 'ammo' && d.kind !== 'throw')) && (d.kind !== 'throw' || look.mode.throwables !== false) && (d.kind !== 'ammo' || guns))
      .map((d) => ({ x: d.x, y: d.y, kind: KINDS[d.kind], up: true, at: -1e9, wait: CFG.ITEMS[d.kind].respawn + 1 }));
    ours.clear(); look.items.clear(); look.boxes.clear(); look.gifts.clear(); look.heard.length = 0; ears.length = 0; look.haz = []; look.nades = NONE;
  }
  const friend = (q) => { if (look.pact && look.pact.id === q) return true; const r = look.roster[q], m = look.roster[id]; return !!r && !!m && (r.owner === id || (r.team >= 0 && r.team === m.team)); };      // 隊伍寫在記分板上
  let clear = 0;                                         // 現在看得到多遠（0 = 整個畫面）：被閃到、視野變暗
  const inView = (x, y, pad) => Math.abs(x - look.cx) <= HW + pad && Math.abs(y - look.cy) <= HH + pad && (!clear || hyp(x - look.me.x, y - look.me.y) <= clear + Math.max(0, pad));

  // 從 (x, y) 朝 a 的一條長線有沒有橫過畫面（both = 往兩邊）
  function crosses(x, y, a, both) {
    const ux = Math.cos(a), uy = Math.sin(a); let lo = both ? -2200 : 0, hi = 2200;
    for (const [p, u, c, h] of [[x, ux, look.cx, HW], [y, uy, look.cy, HH]]) {
      if (Math.abs(u) < 1e-6) { if (Math.abs(p - c) > h) return false; continue; }
      const t0 = (c - h - p) / u, t1 = (c + h - p) / u; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1));
    }
    return lo < hi;
  }

  // 鏡頭看哪裡：自己 + 準心偏移的 28%，夾在地圖裡。魔彈射手瞄準的時候視線離開身體，看的是準心那裡
  function camera() {
    const m = look.me, map = look.map;
    let x = m.x, y = m.y;
    if (m.alive) {
      const ax = Math.cos(look.aim) * look.aimD, ay = Math.sin(look.aim) * look.aimD;
      if (m.act === ACT.HEXAIM || m.act === ACT.HEXCAST) { x += ax; y += ay; }
      else { x += Math.max(-HW, Math.min(HW, ax)) * 0.28; y += Math.max(-HH, Math.min(HH, ay)) * 0.28; }
    }
    const C = map.clampView(x, y, HW, HH); look.cx = C.x; look.cy = C.y;
  }

  // 聽到一個聲音：左右聲道分得出左右、大小聲分得出遠近（都有誤差），**分不出在上面還是下面**——和真人一樣先猜一邊，
  // 往那邊走過去聲音反而變小，就改猜另一邊
  let ear = { t: -1e9, up: 1, d: 0, y: 0 };
  function hear(x, y, kind, range, now) {
    const m = look.me, dx = x - m.x, d = hyp(dx, y - m.y);
    if (d > range || !m.alive || (look.ring && (kind === 'step' || look.ring > 1))) return;      // V0.53：耳鳴的時候聽不清腳步聲；站在沉默裡什麼都聽不到
    if (now - ear.t > 2) ear = { t: now, up: rnd() < 0.5 ? -1 : 1, d, y: m.y };
    else { if ((m.y - ear.y) * ear.up > 14) { if (d > ear.d + 8) ear.up = -ear.up; ear.d = d; ear.y = m.y; } ear.t = now; }
    const r = d * (0.78 + rnd() * 0.5), sx = Math.max(-r, Math.min(r, look.deaf && kind === 'step' ? (rnd() * 2 - 1) * d : dx * (0.85 + rnd() * 0.3)));
    ears.push({ t: now, x: m.x + sx, y: m.y + Math.sqrt(Math.max(0, r * r - sx * sx)) * ear.up, kind, near: d < 150 });      // 過了反應時間才「聽到」（see 之前搬進 look.heard）
  }

  const lureBits = (sx, who) => { if (sx) for (const q of sx) if (q[0] === who) return q[1] || 0; return 0; };

  // ------------------------------------------------------------------ 收到一個封包：自己的部分馬上更新，別人的部分照鏡頭裁好、晚一點才看到
  // mail：這一刻聽到隊友說的話（server/radio.js 送來的，已經過了傳送的延遲）
  function feed(msg, mail) {
    const now = msg.t * DT, m = look.me, due = look.due = (msg.t + beat0) % BEAT === 0;
    look.odd = due && ((msg.t + beat0) / BEAT + half) % 2 === 1;
    look.tick = msg.t; look.now = now; look.hud = msg.me; look.match = msg.m; if (look.own.length) look.own = []; if (mail) for (const e of mail) post.push(e);
    if (msg.zw) look.wave = msg.zw;
    if (msg.bo) look.boss = msg.bo;
    if (msg.hs) look.score = msg.hs;
    if (msg.flg) look.flags = msg.flg;                      // 奪旗（V0.69）：兩面旗在哪裡，寫在畫面上方和小地圖上，大家都看得到
    look.pods = msg.pd || NONE; look.vitals = msg.vi || null; look.lows = msg.lo || NONE; look.deaf = !!(msg.me.se && msg.me.se[0] === 2 && CHARS.skillOfKind(CHARS.get('conductor'), 'moderato').jam);      // V0.47（樂團指揮）：指揮台、慢板和急板的情報；敵方的中板 jam = 腳步聲的方向不準
    { const b = msg.me.bx; look.ring = b ? (b[4] > 0 ? 2 : b[3] > 0 ? 1 : 0) : 0; }      // V0.53（女妖）
    if (msg.ro) setRoster(msg.ro);
    if (msg.e) for (const e of msg.e) if (e[0] === 'map') { look.map = o.mapOf ? o.mapOf() : MAPS.get(e[1]); look.round++; queue.length = 0; raw.it = []; for (const k in raw) raw[k] = []; for (const t of look.tracks.values()) { t.casts = {}; t.seen = false; t.at = -1e9; } resetMap(); }
    for (const r of msg.p) if (r[0] === id) {
      m.x = r[1]; m.y = r[2]; m.aim = r[3]; m.hp = r[4]; m.w = r[5]; m.fl = r[6]; m.act = r[7] || 0; m.bits = r[8] || 0; m.lx = lureBits(msg.sx, id);
      m.alive = (r[6] & FL.ALIVE) !== 0;
      { const q = msg.lar && msg.lar.find((o) => o[0] === id); m.lar = q ? q[2] : 0; }      // V0.54：自己的半邊面具還剩多少
      { const q = msg.mo && msg.mo.find((o) => o[0] === id); m.mo = q ? [q[1], q[2]] : null; }
      { const q = wyrmOf(msg, id); m.sc = q ? q[1] : -1; m.scMax = q ? q[2] : 0; m.body = q && q.length > 3 ? q.slice(3) : null; }      // V0.63：自己的龍鱗和身體
      look.cab = msg.me.cab || null; look.tags = msg.hdt || NONE;      // V0.64：自己坐在誰的車上、誰被標定了（自己這一隊看得到的）
{ const q = yuOf(msg, id); m.jd = q ? q[1] : 0; m.srnTo = q && q[3] > 0 ? now + q[3] : 0; look.aid = msg.aid || null; look.jades = null; if (msg.ryu) for (const r of msg.ryu) if (r[1] > 0) (look.jades || (look.jades = {}))[r[0]] = r[1]; }      // V0.68：自己的；HUD 的「全隊寶珠」
{ const q = msg.me.ig; m.wardTo = q && q[0] > 0 ? now + q[0] : 0; m.rageTo = q && q[2] > 0 ? now + q[2] : 0; m.vow = q ? q[6] : -1; m.scaleCd = q ? q[8] : 0; }      // V0.67
{ const q = msg.me.lu; m.lu = q ? q[0] : -1; m.murk = q && q[2] > 0 ? now + q[2] : 0; }      // V0.66：自己的光澤、混濁到什麼時候
      m.bl = blissOf(msg, id); look.sw = msg.sw || NONE;      // V0.62：自己身上的快感、誰的頭正在脹（頭上的花瓣和脹大的頭大家都看得到）      // V0.51：停在自己身上的蝴蝶
      m.max = msg.me.mh || (m.c ? barMax(m.c, m.bits) : 100);
      break;
    }
    look.seat = -1; look.heat = 0; if (msg.tw) for (let i = 1; i < msg.tw.length; i++) if (msg.tw[i][0] === id) { look.seat = i - 1; look.heat = msg.tw[i][1] / 100; }      // V0.73：自己在機槍上（馬上知道，熱度寫在自己的畫面上）
    camera();
    fates(msg);
    { const h = msg.me, a = h.fb > 0.25 ? THROWABLES.flash.hideDist : 0, b = h.dm ? h.dm[1] : 0, c = h.yd ? h.yd[1] : 0; clear = Math.min(a || 1e9, b || 1e9, c || 1e9); if (clear > 1e8 || !m.alive) clear = 0; }
    // --- 有變才送的清單 ---
    if (msg.it) raw.it = msg.it;
    if (msg.sm) raw.sm = msg.sm.map((s) => ({ k: 'smoke', x: s[0], y: s[1], r: s[2], until: now + s[3], o: 0 }));
    if (msg.fg) raw.fg = msg.fg.map((s) => ({ k: 'fog', x: s[0], y: s[1], r: s[2], until: now + s[3], o: 0, ch: s[4] }));
    raw.rq = msg.rq ? msg.rq.map((s) => ({ k: 'fog', x: s[1], y: s[2], r: s[3], until: now + s[6] + s[7] - s[4], o: s[8] })) : NONE;      // V0.65：國度——看得到就避開（每一次都送）
    if (msg.fz) raw.fz = msg.fz.map((s) => ({ k: 'frost', x: s[0], y: s[1], r: s[2], until: now + s[3], o: s[6], stuck: s[4] === 1 }));
    if (msg.zn) raw.zn = msg.zn.map((s) => ({ k: 'zone', kind: s[0], x: s[1], y: s[2], r: s[3], until: now + s[4], born: now - s[5], o: s[6], ang: s[8], arc: s[9], p1: s[10], id: s[11] }));
    if (msg.ms) raw.ms = msg.ms.map((s) => ({ k: 'mist', x: s[0], y: s[1], r: s[2], until: now + s[3], o: s[4] }));
    if (msg.bs) raw.bs = msg.bs.map((s) => ({ k: 'stain', x: s[1], y: s[2], r: 30, until: now + s[3], o: s[4] }));      // 地上的血跡：o = 誰收割得到
    if (msg.hg) raw.hg = msg.hg;
    // 自己和隊友放的盒子：放下去的那一刻（ybx 只送給看得到的人）記住是哪一個；裡面有陷阱的那幾個，自己人看得到標記（me.yt）
    const box = msg.yb || raw.hg;
    if (msg.e) for (const e of msg.e) if (e[0] === 'ybx' && (e[1] === id || friend(e[1]))) for (const b of box) if (Math.abs(b[1] - e[2]) < 2 && Math.abs(b[2] - e[3]) < 2) ours.add(b[0]);
    // --- 事件：自己的馬上知道；別人的看得到才留，看不到的變成聲音 ---
    let evs = null;
    if (msg.e) for (const e0 of msg.e) {
      const e = clean(e0), mine = e[1] === id && !THING.has(e[0]);
      if (TOLD[e[0]] && e[TOLD[e[0]]] === id) look.own.push(e);
      if (mine && e[0] !== 'hit' && e[0] !== 'die') look.own.push(e);
      if (e[0] === 'mi') { fakes.push({ e: e, t: now, d: STRIDE * 0.55, at: 0, shot: 0 }); continue; }
      let keep = e, sound = null, x = 0, y = 0;
      if (e[0] === 'die') { if (!mine && !inView(e[4], e[5], EDGE)) keep = ['die', e[1], e[2], e[3], NaN, NaN, 0, e[7]]; }      // 看不到的：只有左上角的擊殺訊息
      else if (!PUBLIC.has(e[0]) && !mine) {
        const i = AT[e[0]];
        if (i) { x = e[i]; y = e[i + 1]; } else { let r = null; for (const q of msg.p) if (q[0] === e[1]) { r = q; break; } if (!r) continue; x = r[1]; y = r[2]; }
        if (typeof x !== 'number' || typeof y !== 'number') continue;
        if (!inView(x, y, EDGE)) { keep = null; sound = SOUND[e[0]]; }
      }
      if (keep) (evs || (evs = [])).push(keep); else if (sound) hear(x, y, sound[1], sound[0], now);
    }
    if (fakes.length) playFakes(now);
    if (!due) { if (evs) queue.push({ t: msg.t, now, rows: null, evs }); return; }

    // ================================================================ 輪到自己的那一刻：整理別人在哪裡、場上有什麼
    look.dots = msg.me.sn || null; look.traps = msg.me.sg || null;
    look.flues = msg.yc ? msg.yc.filter((s) => s[3] === id).map((s) => ({ id: s[0], x: s[1], y: s[2] })) : NONE;      // 自己的煙囪（鑽煙囪的選單上看得到每一座在哪裡）
    look.night = null; if (msg.yn) for (const n of msg.yn) if (n[0] !== id && !friend(n[0])) look.night = { o: n[0], left: n[1] };      // 別人的聖誕驚魂夜：全場都看得到天黑了
    // --- 別人：只留鏡頭裡的；鏡頭外的只剩腳步聲 ---
    const rows = [];
    for (const r of msg.p) {
      if (r[0] === id) continue;
      const vis = inView(r[1], r[2], EDGE), step = (r[6] & FL.ALIVE) !== 0 && footstep(r, vis, now);
      if (!vis || r[7] === ACT.ABOARD) continue;      // V0.64：坐在車裡的人畫面上看不到
      const mq = msg.mo ? msg.mo.find((q) => q[0] === r[0]) : null, c = who[r[0]] || CHARS.at(0), mx = barMax(c, r[8] || 0), seg = Math.min(BARS, Math.max(r[4] > 0 ? 1 : 0, Math.round(BARS * r[4] / mx)));
      rows.push([r[0], r[1], r[2], r[3], seg, r[5], r[6], r[7] || 0, r[8] || 0, r[9], r[10], lureBits(msg.sx, r[0]), mx, step ? 1 : 0, mq ? [mq[1], mq[2]] : null, msg.lar && msg.lar.some((q) => q[0] === r[0] && q[1] === 1) ? 1 : 0, blissOf(msg, r[0]), wyrmOf(msg, r[0]), carOf(msg, r[0]), moonOf(msg, r[0]), igOf(msg, r[0]), yuOf(msg, r[0])]);      // 第 19 欄（V0.66）：月長石      // 最後一個：停在他身上的蝴蝶（V0.51）
    }
    look.myTraps = NONE; if (msg.me.yt && msg.me.yt.length) { look.myTraps = []; for (const t of msg.me.yt) { const b = box.find((q) => q[0] === t[0]); if (b) { ours.add(b[0]); look.myTraps.push({ id: t[0], x: b[1], y: b[2], on: t[1] === 1 }); } } }
    // --- 場上看得到的東西 ---
    const haz = [], put = (h) => { if (h.until > now && inView(h.x, h.y, h.r || 0)) haz.push(h); };
    for (const h of raw.sm) put(h); for (const h of raw.fg) put(h); for (const h of raw.rq || NONE) put(h); for (const h of raw.fz) put(h); for (const h of raw.zn) put(h); for (const h of raw.ms) put(h); for (const h of raw.bs) put(h);
    if (msg.gf) for (const s of msg.gf) put({ k: 'field', o: s[0], x: s[1], y: s[2], r: s[3], until: now + s[4] });
    if (msg.ab) for (const s of msg.ab) put({ k: 'pit', o: s[1], x: s[2], y: s[3], r: s[4], until: now + s[5], from: now + s[6] });
    if (msg.hp) for (const s of msg.hp) put({ k: 'pour', o: s[7], x: s[1], y: s[2], r: s[3], from: now - s[4] + s[5], until: now - s[4] + s[5] + s[6] });
    if (msg.hc) for (const s of msg.hc) { const h = { k: 'hex', o: s[0], ph: s[1], x: s[2], y: s[3], ang: s[4], at: now + s[5], until: now + 9, r: 0, to: s[6] || 0 }; if (inView(h.x, h.y, 0) || (h.ph < 5 && crosses(h.x, h.y, h.ang, h.ph === 4))) haz.push(h); }      // 法陣的路徑畫過整張地圖：線橫過畫面就看得到
    // 魔彈射手瞄準的時候，畫面邊緣有一個箭頭指著「愛人」（devilshot.js 的 pointer，一圈分 24 格）；其他時候沒有
    look.lover = null;
    if (msg.me.pt && msg.me.pt[0] === 1 && (m.act === ACT.HEXAIM || m.act === ACT.HEXCAST)) for (const r of msg.p) if (r[0] === msg.me.pt[2] && (r[6] & FL.ALIVE) && !inView(r[1], r[2], -8)) look.lover = { a: Math.round(Math.atan2(r[2] - look.cy, r[1] - look.cx) / (Math.PI / 12)) * Math.PI / 12 };
    // 偷禮物：還背得動的時候，身邊有一個箭頭指著最近的禮物（heist.js 的指路箭頭，禮物在畫面裡就不畫）；只有方向。最近的剛好是自己放的盒子就等於沒有線索
    look.guide = null;
    if (raw.hg.length && m.alive && look.mode.heist) {
      const n = msg.me.hq ? msg.me.hq.length : 0, most = look.mode.heist.carry; let b = null, bd = 1e9;
      if (n < most && !(n && n >= most - 1)) for (const g of raw.hg) { const d = hyp(g[1] - m.x, g[2] - m.y); if (d < bd) { bd = d; b = g; } }
      if (b && bd > 60 && !ours.has(b[0]) && !inView(b[1], b[2], 0)) look.guide = { a: Math.round(Math.atan2(b[2] - m.y, b[1] - m.x) / (Math.PI / 12)) * Math.PI / 12 };
    }
    if (msg.hb) for (const s of msg.hb) put({ k: 'bolt', id: s[0], x: s[2], y: s[3], ang: s[4], o: s[5], to: s[6], r: 8, until: now + 1 });
    if (msg.kw) for (const s of msg.kw) put({ k: 'ward', id: s[0], x: s[1], y: s[2], r: s[3], up: s[4] === 1, until: now + s[5] + (s[4] ? 0 : 4), hp: s[6], mine: s[7] === 1 });
    if (msg.kf) for (const s of msg.kf) put({ k: 'flame', id: s[0], x: s[1], y: s[2], ang: s[3], r: s[4], arc: s[5], until: now + s[6], mine: s[7] === 1 });
    if (msg.kz) for (const s of msg.kz) put({ k: 'world', id: s[0], x: s[1], y: s[2], r: s[3], born: now - s[4], until: now + 9, mine: s[6] === 1 });
    if (msg.rg) for (const s of msg.rg) put({ k: 'clot', id: s[0], x: s[1], y: s[2], r: s[3], until: now + s[4], mine: s[5] === 1 });      // V0.43：凝固的血（一圈線，跨過去會變慢）
    if (msg.vp) for (const s of msg.vp) put({ k: 'venom', id: s[0], x: s[1], y: s[2], ang: s[3], r: s[4], arc: s[5] * 2, until: now + s[6], mine: s[8] === 1 });      // V0.63：地上的毒液（扇形，踩到變慢）
    if (msg.yc) for (const s of msg.yc) put({ k: 'stack', id: s[0], x: s[1], y: s[2], o: s[3], hp: s[4], r: 8, until: now + 9 });
    if (msg.yx) for (const s of msg.yx) put({ k: 'maw', id: s[0], x: s[1], y: s[2], hp: s[4], r: 8, until: now + 9 });
    const nades = msg.g && msg.g.length ? msg.g.filter((g) => inView(g[2], g[3], 4)) : NONE;
    queue.push({ t: msg.t, now, rows, evs, haz, nades, lm: msg.lm || null, tk: msg.tk || null, tw: msg.tw ? [msg.tw[0]].concat(look.map.trench.guns.map((g, i) => (inView(g.x, g.y, 6) ? [msg.tw[i + 1][0], msg.tw[i + 1][2], msg.tw[i + 1][3]] : null))) : null, boxes: msg.yb || null, bags: msg.hk || null, cx: look.cx, cy: look.cy, mx: m.x, my: m.y, cl: clear, sp: msg.sp, ft: msg.ft ? msg.ft.filter((t) => rows.some((r) => r[0] === t[0] || r[0] === t[1])).map((t) => ({ o: t[0], q: t[1], line: t[2], left: t[3], pact: t[4] === 1 })) : NONE });      // 線：有一頭在畫面裡就看得到
    if (look.events.length) { look.events = []; look.times = []; }
    look.stir = false; if (look.mail.length) look.mail = [];
    while (post.length) { look.mail.push(post.shift()); look.stir = true; }
    while (ears.length && ears[0].t <= now - LAG * DT + 0.001) { look.heard.push(ears.shift()); look.stir = true; if (look.heard.length > 24) look.heard.shift(); }
    while (queue.length && queue[0].t <= msg.t - LAG + BEAT - 1) see(queue.shift());      // 4 個 tick 前的畫面，和那之後一刻的事件
  }

  // 我的線和盟約：寫在自己的 HUD 上（和誰、還剩幾秒、還要幾秒才能剪），所以是即時的
  function fates(msg) {
    look.pact = null; look.ties = NONE; if (!msg.ft) return;
    for (const t of msg.ft) {
      if (t[4] === 1 && (t[0] === id || t[1] === id)) look.pact = { id: t[0] === id ? t[1] : t[0], mine: t[0] === id, line: t[2], left: t[3], cut: t[5], on: t[6] === 1 };
      if (t[0] === id && t[4] !== 2) { if (look.ties === NONE) look.ties = []; look.ties.push({ id: t[1], line: t[2], left: t[3], on: t[6] === 1 }); }
    }
  }

  // hit 事件：「剩餘生命」拿掉（自己的除外）；護甲擋了多少只有打的人看得到
  function clean(e) {
    if (e[0] !== 'hit' || e[1] === id) return e;
    const c = e.slice(0, 14); c[9] = -1; if (e[2] !== id) c[12] = 0;
    return c;
  }

  // 腳步聲：規則照 public/js/game.js 的 footsteps()。偽裝的人（化名）沒有腳步聲——這就是看得出來的破綻
  function footstep(r, vis, now) {
    let s = pace.get(r[0]); if (!s) { s = { x: r[1], y: r[2], d: 0 }; pace.set(r[0], s); }
    const d = hyp(r[1] - s.x, r[2] - s.y); s.x = r[1]; s.y = r[2];
    const ro = look.roster[r[0]];
    if (!(d > 0.2) || d > 30) { s.d = Math.max(s.d, STRIDE * 0.55); return false; }
    if (alias[r[0]] || (ro && ro.npc) || (ro && ro.c && ro.c.silent) || (r[6] & (FL.DOWN | FL.DASH | FL.GRAB)) || MUTE.has(r[7] || 0) || CHARS.mountedOfBits(r[8] || 0)) return false;
    const len = (r[6] & FL.SPRINT) ? STRIDE_RUN : STRIDE;
    s.d += d; if (s.d < len) return false;
    s.d = Math.min(len, s.d - len);
    if (!vis) hear(r[1], r[2], 'step', STEP_HEAR, now);
    return true;
  }
  // 皮行者的學舌：假的腳步聲和槍聲，聽起來和真的一樣
  function playFakes(now) {
    for (let i = fakes.length - 1; i >= 0; i--) {
      const f = fakes[i], e = f.e, a = now - f.t, k = e[6] > 0 ? Math.min(1, a / e[6]) : 1, len = hyp(e[4] - e[2], e[5] - e[3]);
      f.d += len * k - f.at; f.at = len * k;
      if (f.d >= STRIDE) { f.d -= STRIDE; hear(e[2] + (e[4] - e[2]) * k, e[3] + (e[5] - e[3]) * k, 'step', STEP_HEAR, now); }
      while (f.shot < (e[8] || 0) && a >= e[6] + (e[10] || 0) + f.shot * (e[9] || 0.2)) { f.shot++; hear(e[4], e[5], 'shot', SOUND.shot[0], now); }
      if (f.shot >= (e[8] || 0) && a > e[6]) fakes.splice(i, 1);
    }
  }

  // 名單（按 Tab 看得到的記分板）：名字、擊殺、死亡、隊伍。記分板上沒有寫角色（那一份放在 who，不給大腦）：roster 的 c 是「認出來的樣子」，親眼看到人才有（meet），在那之前是 null
  function setRoster(ro) {
    const keep = {};
    for (const r of ro) {
      if (r[10] === 1) alias[r[0]] = true;                 // 只給 footstep() 用，不放進 look
      const c = CHARS.at(r[6]);
      who[r[0]] = c;
      keep[r[0]] = look.roster[r[0]] = { id: r[0], name: r[1], kills: r[2], deaths: r[3], c: met[r[0]] || null, npc: r[7] === 1, owner: r[8] || 0, lord: r[9] || 0, team: r.length > 11 ? r[11] : -1 };
      if (r[0] === id) { meet(id); look.me.c = c; look.me.team = r.length > 11 ? r[11] : -1; }
      const t = look.tracks.get(r[0]); if (t) side(t);
    }
    for (const k in look.roster) if (!keep[k]) { delete look.roster[k]; delete who[k]; delete met[k]; look.tracks.delete(+k); delete alias[k]; pace.delete(+k); }
  }
  function side(t) { const r = look.roster[t.id]; if (r) { t.team = r.team; t.npc = r.npc; t.lord = r.lord || r.owner; } }
  function meet(k) { const c = who[k], r = look.roster[k]; if (c) { met[k] = c; if (r) r.c = c; } }      // 知道這個人是哪個角色了
  function dress(t) { const c = who[t.id]; if (c) { if (t.c !== c) { t.c = c; t.casts = {}; } meet(t.id); side(t); } else if (!t.c) t.c = CHARS.at(0); }      // 人在畫面上：看得出來是哪個角色

  // ------------------------------------------------------------------ 過了反應時間，這一格畫面才「看到」
  function see(f) {
    if (f.evs) { for (const e of f.evs) { note(e, f.now); look.events.push(e); look.times.push(f.now); } look.stir = true; }
    if (!f.rows) return;
    look.seenAt = f.now; const tr = look.tracks, n = ++round;
    for (const r of f.rows) {
      let t = tr.get(r[0]); if (!t) { t = new Track(r[0]); tr.set(r[0], t); } dress(t);
      const gap = f.now - t.t, alive = (r[6] & FL.ALIVE) !== 0, dx = r[1] - t.x, dy = r[2] - t.y, d = hyp(dx, dy);
      t.got = n;
      if (gap < 0.2 && d < 40 && t.alive) { t.vx = dx / gap; t.vy = dy / gap; }
      else { t.vx = 0; t.vy = 0; }
      if (!t.seen || !t.alive) { t.since = f.now; look.stir = true; }
      if (d < 60 && gap < 0.5 && hyp(r[1] - look.me.x, r[2] - look.me.y) < 170 && d > 0.2 && !(r[6] & (FL.DOWN | FL.DASH | FL.GRAB)) && !MUTE.has(r[7]) && !CHARS.mountedOfBits(r[8]) && !t.npc) t.walked += d;
      if (r[13]) t.steps++;
      if (r[7] !== t.act && r[7]) t.act0[r[7]] = f.now;
      if (r[7] === ACT.HEFT && t.act !== ACT.HEFT && f.now - t.swT > 1) t.swT = f.now;      // V0.45：走進畫面的時候大劍已經舉著：不知道舉多久了，先當作剛舉
      if (r[7] === ACT.BURY && t.act !== ACT.BURY && f.now - t.swT > 4) t.swT = f.now - 1;      // V0.50：走進畫面的時候已經在拔劍：先當作剛揮完
      t.x = r[1]; t.y = r[2]; t.t = f.now; t.aim = r[3]; t.w = r[5]; t.fl = r[6]; t.act = r[7]; t.bits = r[8]; t.sx = r[9] === undefined ? null : r[9]; t.sy = r[10] === undefined ? null : r[10]; t.lx = r[11]; t.mo = r[14]; t.bl = r[16] || 0; t.car = r[18] || null; { const q = r[21]; t.jd = q ? q[1] : 0; t.srnTo = q && q[3] > 0 ? f.now + 0.4 : 0; } { const q = r[20]; t.wardTo = q && q[1] > 0 ? f.now + 0.4 : 0; t.rageTo = q && q[2] > 0 ? f.now + 0.4 : 0; } { const q = r[19]; t.lu = q ? q[1] : -1; t.murk = q && q[2] > 0 ? f.now + q[2] : 0; }
      { const q = r[17]; if (q) { if (t.sc >= 0 && q[1] < t.sc) t.scT = f.now; t.sc = q[1]; t.scMax = q[2]; t.body = q.length > 3 ? q.slice(3) : null; } else { t.sc = -1; t.body = null; } }      // V0.63
      // 戴著半邊面具（V0.54）：沒有血條可以看，留著自己估的（沒看過這個人 = 當作滿的）
      if (r[15]) { if (!t.lar) { t.lar = LAR; if (t.t0 === undefined || t.hp <= 0) t.hp = t.max = r[12]; } t.hp = Math.max(1, Math.min(t.hp, t.max || r[12])); t.seg = Math.max(1, Math.round(BARS * t.hp / (t.max || r[12]))); t.t0 = f.now; t.alive = alive; t.seen = true; t.at = f.now; continue; }
      t.lar = 0; t.t0 = f.now;
      const lo = (r[4] - 0.5) / BARS * r[12], hi = Math.min(r[12], (r[4] + 0.5) / BARS * r[12]);
      if (!t.seen && f.now - t.at > 1.5 || t.max !== r[12]) t.hp = r[4] / BARS * r[12];
      t.max = r[12]; t.seg = r[4]; t.hp = r[4] ? Math.max(Math.max(1, lo), Math.min(hi, t.hp)) : 0;
      t.alive = alive; t.seen = true; t.at = f.now;
      if (!(r[6] & FL.STUN) && t.stunTo > f.now + 0.2 && f.now - t.stunAt > 0.1) t.stunTo = f.now;      // 醒得比預計早（「不屈」…）
    }
    for (const t of tr.values()) if (t.got !== n) t.seen = false;
    look.lamp = f.lm ? { ph: f.lm[0], hp: f.lm[1], at: f.now + f.lm[2], wreck: f.lm[3] ? f.now + f.lm[3] : 0 } : null;
    look.train = f.tk ? { ph: f.tk[0], at: f.now + f.tk[1], arrive: f.now + f.tk[2] } : null;      // V0.60：末班電車（站裡的告示牌和 HUD 都看得到）
    if (f.tw) {                                            // V0.73：炮擊的倒數（畫面上方大家都看得到）；機槍要在鏡頭裡才看得到誰在用、槍管紅不紅
      const W = look.war || (look.war = { next: -1, guns: [0, 1].map(() => ({ by: 0, hot: 0, aim: 0, t: -1e9 })) }); W.next = f.tw[0];
      for (let i = 0; i < 2; i++) { const g = f.tw[i + 1]; if (g) { const q = W.guns[i]; q.by = g[0]; q.hot = g[1] > 0 ? f.now + g[1] : 0; q.aim = g[2]; q.t = f.now; } }
    } else look.war = null;
    look.haz = f.haz; look.nades = f.nades; look.lines = f.ft;
    if (look.bags.size) look.bags.clear(); if (f.bags) for (const b of f.bags) { const t = tr.get(b[0]); if (t && t.got === n) look.bags.set(b[0], { n: b[1], big: b[2] }); }
    if (n % 3 === 1) ground(f);
  }
  // 地上的東西、補給箱：鏡頭裡的才知道現在還在不在（每 0.2 秒看一次就夠）
  function ground(f) {
    const vis = (x, y) => Math.abs(x - f.cx) <= HW && Math.abs(y - f.cy) <= HH && (!f.cl || hyp(x - f.mx, y - f.my) <= f.cl);
    for (const it of look.items.values()) if (vis(it.x, it.y)) look.items.delete(it.id);
    for (const it of raw.it) if (vis(it[1], it[2])) look.items.set(it[0], { id: it[0], x: it[1], y: it[2], kind: it[3], sub: it[4], at: f.now });
    look.supply.forEach((s, i) => { if (vis(s.x, s.y)) { const up = (f.sp & (1 << i)) !== 0; if (!up && s.up) s.at = f.now; s.up = up; } else if (!s.up && f.now - s.at > CFG.SUPPLY_RESPAWN + 1) s.up = true; });
    for (const q of look.points) if (vis(q.x, q.y)) { let up = false; for (const it of look.items.values()) if (it.kind === q.kind && Math.abs(it.x - q.x) < 2 && Math.abs(it.y - q.y) < 2) { up = true; break; } if (!up && q.up) q.at = f.now; q.up = up; } else if (!q.up && f.now - q.at > q.wait) q.up = true;
    for (const b of look.boxes.values()) if (vis(b.x, b.y)) look.boxes.delete(b.id);
    if (f.boxes) for (const b of f.boxes) if (vis(b[1], b[2])) look.boxes.set(b[0], { id: b[0], x: b[1], y: b[2], own: ours.has(b[0]) });
    for (const g of look.gifts.values()) if (vis(g.x, g.y)) look.gifts.delete(g.id);
    for (const g of raw.hg) if (vis(g[1], g[2])) look.gifts.set(g[0], { id: g[0], x: g[1], y: g[2], big: g[3] === 1, own: ours.has(g[0]) });
  }

  // 看到別人出招就記下來：之後靠它推算冷卻
  function note(e, now) {
    const t = look.tracks.get(e[1]);
    switch (e[0]) {
      case 'cs':
        if (!t || !t.c) return;
        t.act0['u' + e[5]] = now;
        { const k = CHARS.skillByUid(t.c, e[5]); if (!k) return;
          // V0.66（月面騎士）：武力升級——躍起的那一刻（30）進冷卻，落點沒有人（6）冷卻比較短；貫穿——擲出去（1）才進冷卻，收起來（4：數字 1 = 自己收、0 = 被打斷）冷卻很短
          if (k.kind === 'escalate') { if (e[2] === 30) t.casts[k.cdUid] = now; else if (e[2] === 6) t.casts[k.cdUid] = now - k.leapTime - k.cooldown + k.emptyCooldown; return; }
          if (k.kind === 'onrush' && e[2] === 4) { t.casts[k.cdUid] = now - k.cooldown + (e[3] ? k.cancelCooldown : k.breakCooldown); return; }      // V0.67
          if (k.kind === 'javelin' && e[2] === 4) { t.casts[k.cdUid] = now - k.cooldown + k.cancelCooldown; return; }      // V0.68.1
          if (k.kind === 'rage' && e[2] === 1 && e[3] === 1) return;                 // 「熱血沸騰」給的暴怒：不佔 C 的冷卻
          if (k.kind === 'transfix' && e[2] === 4) { t.casts[k.cdUid] = now - k.cooldown + (e[3] ? k.cancelCooldown : k.breakCooldown); return; }
          if (e[2] === 5) { t.wind = { k, t: now }; return; }                    // 開始蓄力：什麼時候會放出來算得出來
          if (t.wind && t.wind.k === k) t.wind = null;
          if (k.kind === 'mount') { if (e[2] === 2) t.casts[k.cdUid] = now; else if (e[2] === 1) t.casts[k.cdUid] = now + k.duration; }
          else if (k.kind === 'onslaught' || k.kind === 'champion') { if (e[2] === 1) t.casts[k.cdUid] = now + k.duration; else if (e[2] === 2) t.casts[k.cdUid] = now; }
          else if (e[2] === 1) t.casts[k.cdUid] = now;
          else if (k.missCooldown && e[2] === 5) t.casts[k.cdUid] = now - k.cooldown + k.missCooldown;      // V0.43：衝過去沒打中，冷卻比較短
          if (k.kind === 'shed' && e[2] === 1) t.skin = false;
          if (e[2] === 1 && k.distance && k.speed) { t.rush = { k, t: now, x: t.x, y: t.y }; } }
        return;
      case 'sw': case 'gsw': if (t) { t.swT = now; if (e[0] === 'sw') { t.chain = e[3]; t.chainW = e[2]; } } return;                     // gsw：V0.45，大劍開始舉
      case 'shot': if (t) t.shotT = now; return;
      case 'qsl': if (t && t.c && t.c.slide) { if (e[5]) { t.swT = -1e9; t.shotT = -1e9; } t.rush = { k: t.c.slide, t: now, x: e[3], y: e[4] }; } return;      // V0.43：滑步把收尾取消掉，馬上又能出手；滑多遠是固定的
      case 'hxf': look.hexed[e[1]] = now; if (t) t.shotT = now; return;      // 魔彈從法陣射出來：還沒看過本人也知道是誰射的
      case 'fy': if (t && e[2] === 1) t.casts.fly = now; return;
      case 'uts': seal(look.tracks.get(e[2]), e[3], now); return;            // 只送給用道破的人：封住了哪一格
      case 'amd':                                                          // 修正：他連著的人，冷卻全部歸零（線大家都看得到）
        for (const l of look.lines) if (l.o === e[1]) { const q = look.tracks.get(l.q); if (q) forget(q); }
        if (e[1] === id) for (const l of look.ties) { const q = look.tracks.get(l.id); if (q) forget(q); }
        return;
      case 'hl': if (t) { if (e[2] === 1) t.armless = true; else if (e[2] >= 4) t.armless = false; } return;
      case 'gld': { const o = look.tracks.get(e[2]), s = CHARS.skillOfKind(o && o.c ? o.c : e[2] === id ? look.me.c : null, 'sortie'); if (s) for (const q of look.tracks.values()) if (q.alive && q !== t && q !== o && now - q.t < 0.3 && (look.roster[q.id] || 0).team !== (look.roster[e[2]] || 0).team && !(q.c && q.c.resist && q.c.resist.anchor) && hyp(q.x - e[3], q.y - e[4]) < s.radius) { q.stunTo = Math.max(q.stunTo, now + s.stun); q.stunAt = now; } return; }      // V0.45：隊友落地，旁邊的人被震暈
      case 'gk': if (t) t.brokenTo = now + e[2]; return;
      case 'chm': if (t) { t.lureTo = now + e[2]; t.lureFree = t.lureTo + 3; } return;
      case 'chx': if (t) { t.lureTo = now; t.lureFree = now + 3; } return;
      case 'la': if (t) { t.stunTo = Math.max(t.stunTo, now + e[2]); t.stunAt = now; } return;
      case 'Kdz': { const o = e[2] === id ? look.me.c : (look.tracks.get(e[2]) || 0).c, k = o ? CHARS.skillOfKind(o, 'decon') : null; if (t && k) t.dzTo = now + k.blind; return; }      // V0.66：被強光照到（畫面上看得到他被照到）——接下來幾秒他看不到、也放不出技能
      case 'hit':
        if (t && t.lar) { const n = Math.min(t.lar - 1, e[3]); t.lar -= n; t.hp = Math.max(1, t.hp - Math.max(0, e[3] - n)); return; }      // V0.54：先扣他的面具（還戴著就至少剩 1）
        if (t && e[3] > 0) t.scT = now;
        if (t) { t.hp -= e[3]; if (e[2] === id && e[3] > 0) t.arm = e[12] > 0 ? Math.max(0, (t.arm || 30) - e[12]) : (e[8] === 2 ? t.arm : 0); }
        return;
      case 'die':
        if (t) { t.alive = false; t.hp = 0; t.armless = false; t.stunTo = -1e9; t.skin = false; }
        { const q = look.tracks.get(e[2]); if (q && q !== t) q.skin = true; }            // 殺了人的皮行者手上會有一張皮（擊殺訊息大家都看得到）
        return;
      case 'spawn': if (t) { t.alive = true; t.hp = t.max; t.arm = 0; t.lar = 0; } return;
      case 'lws': if (t) { t.scT = now; if (t.sc >= 0) t.sc = Math.min(t.sc, e[3]); } return;      // V0.63：打在龍鱗上、碎了、長回來
      case 'lwb': if (t) { t.scT = now; if (t.sc >= 0) t.sc = 0; } return;
      case 'lwg': if (t && t.sc >= 0) t.sc = t.scMax; return;
      case 'hfg': if (t && t.lar) t.lar = LAR; return;                         // V0.54：又撿了一個，補滿
      case 'left': look.tracks.delete(e[1]); return;
    }
  }

  function forget(t) { for (const k of t.c ? t.c.allSkills || [] : []) if (k && k.kind !== 'amend') delete t.casts[k.cdUid]; delete t.casts.fly; }
  // 道破：這一格從現在起最多還要 20 秒。只知道是哪一格，秒數照他看起來的那個角色的冷卻算
  function seal(t, slot, now) {
    if (!t || !t.c || slot < 0) return; const c = t.c, w = WEAPONS[t.w];
    if (slot === 7) { if (c.flight) t.casts.fly = now; return; }
    const k = slot < 3 ? CHARS.skillsFor(c, w && w.id, CHARS.setOfBits(c, t.bits))[slot] : slot === 4 ? c.ult : slot === 3 ? c.aux : slot === 5 ? c.mount || c.guise : c.covenant;
    if (k) t.casts[k.cdUid] = now - k.cooldown + Math.min(SEAL_MAX, k.cooldown);
  }

  return { look, feed };
}

module.exports = { open, Track, barMax, LAG, BEAT, BARS, AT };
