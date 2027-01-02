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
 *
 * V0.7：核心系統以角色為主。角色決定專屬武器（chr.weapons）和 Q / E / C 的主動技能（chr.skills），配置只剩角色、裝備、投擲物；
 * V 鍵（IN.CSKILL）不再有作用。不能撿地上的武器、地上不出武器；武器輪替模式拿掉。V0.3 的武器技能保留，
 * 角色在 skills 裡寫它的代號（例如 'execute'）就能放在那一格。上面 V0.4 那一段講的 V 鍵、武器技能跟著武器走，是 V0.6 以前的規則。
 *
 * V0.7.2（溫迪戈更新）：被動 hunger（無止境的飢餓：同一條命用食人巫術吃掉的人數到門檻就升級，效果累加、死亡後重置；
 * devour 的「殺夠多人生命上限提高」併進它的第 1 級）、角色技能 'gnaw'（主動食人巫術：抓住近身的人啃食）和
 * 'onslaught'（超速進擊：自動舉盾、加速、攻擊鍵改成盾擊）。舉盾的角度 180° → 220° 只改武器資料。
 *
 * V0.8（巫妖）：被動 curse（古老巫術：卷軸的咒言刻下咒印，技能命中時引爆、縮短那個技能的冷卻）、shade（陰影：身後的分身延遲重複普攻和技能，
 * 可以被打散）；兩套技能組（角色資料的 sets，X 鍵換，同一格共用冷卻）；V 鍵的附屬技能（aux，空間巫術的瞬移）；
 * 六種技能 'firewave'／'whisper'／'gravearms'／'vortex'／'dread'／'tether'，以及它們留在場上的東西（this.zones、this.links）和
 * 加在別人身上的狀態（咒印 mk、變暗 dim、混亂 fear、靈線 link）。全部集中在下面「巫妖」那一段。
 *
 * V0.8.1（平衡調整）：盾牌的 guards（只擋哪幾種攻擊：戟與盾只擋子彈和近戰普攻）；吸血鬼的
 * 'diffuse'（血液擴散：血團 this.globs 飛出去炸開、留下血霧 this.mists）、被動的第四項增益「杯中滿溢」（keep：到過一次就保留到死亡）
 * 帶來的硬血甲冑（p.hb 特殊護甲條、護甲效果倍率 absorbMult）、要增益才能用的武器（角色資料的 locks：硬血長矛）和
 * R 鍵的終結技（角色資料的 ult：開幕，tryUlt）。全部集中在下面「吸血鬼（V0.8.1）」那一段。
 *
 * V0.9（喪屍模式）：合作模式（模式資料的 coop）——真人（和單機的電腦對手）同一隊、喪屍同一隊，ally() 是同一隊就不會互相傷到
 * （子彈穿過、近戰和技能不打、抓不到、爆炸不炸）。喪屍也是這裡的「玩家」（p.zb = 1，角色是 npc），由 server/zombies.js 的 Horde
 * 每個 tick 送操作、一波一波放進場；倒下後不重生、名額留著重複用。玩家死亡後 mode.respawn 秒復活，所有玩家同時倒下就結算（'wiped'）。
 *
 * V0.9.1（測試用角色「食腐者之王」）：角色的 phase（穿牆移動，shared/map.js 的 movePhase）、法術的 jump（雷球打中後跳到附近的敵人）、
 * 被動 wither（凋零：p.wt，對方造成的傷害和移速打折）與 reclaim（吸收身邊的屍體回血：this.corpses）、
 * 三種技能 'rite'（蓄力後立起祭壇，不斷召喚「食腐者」：server/brood.js，p.zb = 2 的召喚物）、'blight'（侵蝕風暴）、'doom'（即死年的倒數刻印）。
 * 召喚物和主人同一隊（ally）。全部集中在下面「食腐者之王」那一段。
 *
 * V0.9.2（狼之時刻）：被動 pierce（無視防禦：造成的傷害不被護甲吸收、盾擋不住；noStun 自己不會被暈眩）與 rally（熱身完畢：致命傷害時不會死，
 * 回一點生命並無敵，p.ry 用掉幾次、p.wuUntil 無敵到什麼時候）；近戰連段每一段的傷害倍率、距離、間隔（武器資料 chain 的 dmg / range / cd）；
 * 角色技能 'dash' 可以連衝（again：p.rd）、'intimidate'（恐嚇：p.mute，不能使用技能）、'assault'（暗黑強襲：閃到目標身後連打，
 * 重用抓取 p.fs.id = 'assault'，自己用滯空的狀態 p.air = { ghost: true } 所以不會被選中）。全部集中在下面「狼之時刻」那一段。
 * V0.9.4（測試用角色「血宴君王」）：角色的 stats.hitR（受擊半徑）、槍的 pierce（貫穿的子彈）、被動 overflow（溢血護盾 p.ov）、
 * undying（不墜王座 p.ud）、harvest（血稅：血跡 this.stains、層數 p.hv）、fury（暴君的脈搏 p.fu）、investiture（血之冊封：釘住 p.pin、
 * 眷屬 p.thrall——被處決的玩家復活後換角色、跟君王同一隊，teamOf()），飛行的落地血爆，五種技能 'feed'／'cocoon'／'torrent'／'lash'／'pikes'。
 * 邏輯在 server/monarch.js（install 到這個類別上），這個檔案裡只有接點：找「V0.9.4」。
 *
 * V0.9.5（測試用角色「品牌經理」）：被動 domain（保存的使命：p.gd 層「保存神域」，每層讓傷害、攻速、移速、生命上限、攻擊範圍照比例提高）、
 * oath（黑之誓約：p.ob 層「漆黑之神的加護」，每幾層讓每一次攻擊追加一次釘子追擊 this.nailQ）、武器的 slam（揮擊沒打中人就砸在地上，
 * 衝擊波 this.rifts 沿著揮擊方向往前延伸）、四種技能 'verdict'／'impale'／'crusade'／'sever'（施放中的狀態 p.seq、釘雨 this.hails、
 * 躍起用滯空的狀態 p.air.vault）、技能的 evolve（層數到了那一格換成強化版）、被釘住（q.nl）、金色預警（telegraph）。
 * 邏輯在 server/brandmgr.js（install 到這個類別上），這個檔案裡只有接點：找「V0.9.5」。
 * V0.10.1：品牌經理追加被動 relic（約定之錘：p.pv 層「保存」，每幾層巨錘升一階）、laststand（保存神域的宣告：致命傷害時不會死、自動展開神域）、
 * 「釘的標記」（q.nmk）、第二套技能組（revelation / vow / proclaim；this.shocks、this.fields）。一樣只有接點：找「V0.10.1」。
 *
 * V0.54（歌劇院）：地圖自己的機關——大水晶燈（this.lamp）、半邊面具（p.lar 特殊護甲、敵人看不到他的狀態）、布幕（map.veils 擋視線）。
 * 邏輯在 server/opera.js，這個檔案裡只有接點：找「V0.54」。
 *
 * V0.22（偷禮物模式）：兩隊對抗。每個人有 p.team，ally()／teamOf()／allyOwner() 照隊伍判斷；禮物、煙囪、計分、電腦補位在
 * server/heist.js（this.heist），這個檔案裡只有接點：找「V0.22」。
 */
const CFG = require('../shared/config.js');
const { WEAPONS, SKILLS, THROWABLES, ACT, FIST_SKILL_BASE, moveMods, execAt, Loadout, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const MAPS = require('../shared/maps.js');
const MODES = require('../shared/modes.js');
const { Horde } = require('./zombies.js');
const { BossFight } = require('./boss.js');         // V0.10：Boss 模式
const { Ctf } = require('./ctf.js');                // V0.69：奪旗（只有接點，找「V0.69」）
const { Clash } = require('./clash.js');            // V0.41：團隊擊倒賽（只有接點，找「V0.41」）
const { Radio } = require('./radio.js');            // V0.42：真人說話（只有接點，找「V0.42」）
const { Orders } = require('./orders.js');
const { Casino } = require('./casino.js');          // V0.56：賭場模式（只有接點，找「V0.56」）
const { Heist } = require('./heist.js');            // V0.22：偷禮物模式（只有接點，找「V0.22」）
const { Story } = require('./story.js');            // V0.13：劇本模式（只有接點，找「V0.13」）
const { Brood } = require('./brood.js');
const Monarch = require('./monarch.js');           // V0.9.4：測試用角色「血宴君王」的機制（檔案最後 install 到 Room.prototype 上）
const Hex = require('./marksman.js');              // V0.16：角色「魔彈射手」的機制（瞄準與法陣、契約、三種技能；檔案最後 install 到 Room.prototype）
const Yule = require('./yulefiend.js');          // V0.21
const Fate = require('./fortuna');         // 福爾圖娜這一類角色的機制（V0.33）
const Maestro = require('./maestro');    // 樂團指揮這一類角色的機制（V0.47）
const Phantom = require('./phantom');    // 魅影這一類角色的機制（V0.43）
const Moth = require('./banshee');       // 女妖這一類角色的機制（V0.51）
const Rose = require('./rose');          // 快樂玫瑰這一類角色的機制（V0.62）
const Wyrm = require('./lindworm');      // 林德蠕龍這一類角色的機制（V0.63）
const Hound = require('./hound');        // 獵犬這一類角色的機制（V0.64：車輛、正面裝甲、自動砲、飛彈、煙霧彈、後門與乘客）
const Blade = require('./blade');
const Lunar = require('./lunar');        // 月面騎士這一類角色的機制（V0.66：光澤、月長石盾、精神穩定場、強光、躍進連擊、長槍）        // 利刃這一類角色的機制（V0.65：國度、非線性移動、坍縮範式、趨同性消耗）
const Dc = require('./minilove');       // 傷害控制這一類角色的機制（V0.71：免疫控制、燃燒、爆炸；遠程減傷；糾正、處決、緊急醫療）
const Imp = require('./imperial');       // 禁軍這一類角色的機制（V0.67：每一下的傷害上限、盾牽引投射物、牢不可破、長驅直入、暴怒）
const Ruyi = require('./ruyi.js');
const Awe = require('./awe');            // 遇到「歌利亞勇士」的反應（V0.50）
const Trench = require('./trench.js');       // V0.73：戰壕這張地圖的規則（迫擊炮、重機槍、鐵絲網、彈坑）
const Opera = require('./opera.js');         // V0.54：歌劇院這張地圖的規則（水晶燈、半邊面具）
const Tokyo = require('./tokyo.js');         // V0.60：東京這張地圖的規則（樓層連接、東京塔掉下去、末班電車）
const Goliath = require('./goliath');    // 歌利亞這一類角色的機制（V0.45）
const Miko = require('./miko');            // 巫女這一類角色的機制（V0.27）
const Skin = require('./skinwalker.js');         // V0.17
const Serpent = require('./serpent.js');         // V0.19
const Admin = require('./admin.js');             // V0.36.2：管理員指令（神父的擁有者專屬被動）——檢查、清單、測試場、紀錄都在那裡
const Priest = require('./priest.js');           // V0.36：神父這一類角色的機制
const Lure = require('./succubus.js');             // V0.12：角色「魅魔」的機制（貪求的階段、魅惑、六種技能；檔案最後 install 到 Room.prototype）
const Rider = require('./dullahan.js');           // V0.11：角色「杜拉罕」的機制（騎乘、衝撞、連斬；檔案最後 install 到 Room.prototype）
const Brand = require('./brandmgr.js');            // V0.9.5：測試用角色「品牌經理」的機制（檔案最後 install 到 Room.prototype 上）

const IN = CFG.IN, FL = CFG.FL, DT = CFG.DT, IT = CFG.ITEMS;
const WIDX = weaponConfig.index, FISTS = weaponConfig.fists, THROW_IDS = weaponConfig.throwIds;
const D2R = Math.PI / 180;
const SKILL_IDS = weaponConfig.skillIds, CHARGE_ACT = weaponConfig.chargeAct;
const NO_SKILLS = [null, null, null];
const CHAR_WS = weaponConfig.charSkillWs; // 角色技能造成的傷害與擊殺用的武器代號：Q、E、C 各一個（27、33、34）
function charW(slot) { return CHAR_WS[slot] !== undefined ? CHAR_WS[slot] : CHAR_WS[0]; }
const FOG_W = weaponConfig.deathFogW;     // 角色死亡效果（黑霧）造成的傷害與擊殺用這個武器代號
const STARVE_W = weaponConfig.starveW;    // 角色被動的減益把自己扣到死用這個武器代號
const BLEED_W = weaponConfig.bleedW;      // 流血（V0.7.1，吸血鬼的猩紅之爪）造成的傷害與擊殺用這個武器代號
// 一個技能的編號（冷卻、事件用）：角色資料裡的 uid（固定的技能 = 格子編號 0 ~ 2，跟著武器的技能從 3 開始）
function uidOf(k, slot) { return k && k.uid !== undefined ? k.uid : slot; }
// 這個技能的冷卻記在 p.ccd 的哪一格：平常就是自己的 uid；兩套技能組共用冷卻時（V0.8），同一格的兩招記在同一格
function cdKey(k, slot) { return k && k.cdUid !== undefined ? k.cdUid : uidOf(k, slot); }
const CHAR_WS2 = weaponConfig.charSkillWs2;   // 第二套技能組的 Q、E、C 造成的傷害與擊殺用的武器代號（39、40、41）
function skillW(k, slot) { return k && k.set === 1 && CHAR_WS2[slot] !== undefined ? CHAR_WS2[slot] : charW(slot); }
const CURSE_W = weaponConfig.curseW;      // 引爆咒印（V0.8，巫妖的古老巫術）造成的傷害與擊殺用這個武器代號
const ULT_W = weaponConfig.ultW;          // R 的終結技（V0.8.1，吸血鬼的開幕）造成的傷害與擊殺用這個武器代號
const DIFFUSE_W = weaponConfig.diffuseW;  // 血液擴散（V0.8.1）的炸開與血霧造成的傷害與擊殺用這個武器代號
// 巫妖的六種技能（V0.8）：都走 startLich / lichCast；ZONE = 留在場上的東西的種類代號（快照的 zn 清單用）
const LICH_KINDS = { firewave: 1, whisper: 1, gravearms: 1, vortex: 1, dread: 1, tether: 1 };
const ZONE = { BURN: 1, VORTEX: 2, ARMS: 3, WHISPER: 4, ALTAR: 5, STORM: 6, DOOM: 7 };     // 5 ~ 7：食腐者之王（V0.9.1）的祭壇、侵蝕風暴、即死年
const CARRION_KINDS = { blight: 1, doom: 1 };                // 食腐者之王（V0.9.1）放在指定地點的兩種技能：走 startCarrion（'rite' 先蓄力，跟 'hurl' 共用 p.hw）
const CORPSE_MAX = 32, CORPSE_KEEP = 30;                     // 地上的屍體（V0.9.1 血肉回收）最多記幾具、最久留幾秒
const AIM_D_MAX = 2000;          // 輸入第 4 個數字（準心離自己多遠，像素）的上限
const INPUT_QUEUE_MAX = 8;       // 每位玩家最多暫存幾筆還沒處理的輸入
const QUEUE_TRIM = 4;            // 處理完還剩超過這麼多筆，就把多的丟掉（只留 QUEUE_KEEP 筆）
const QUEUE_KEEP = 2;
const EPS = 1e-4;                // 冷卻時間比較用的容許誤差（避免浮點誤差讓射速慢一個 tick）
const CREDIT_MAX = 4;            // 一次最多補跑幾步（吸收網路抖動，但長期速度不會超過 1 步/tick）
const SWAP_DELAY = 0.3;          // 換武器後多久才能攻擊
const FIRE_BUFFER = 0.15;        // 半自動武器的按鍵緩衝
const SLOT_BITS = [IN.SKILL, IN.SKILL2, IN.SKILL3];
const KIND = { weapon: 1, ammo: 2, med: 3, armor: 4, 'throw': 5, mask: 6 };      // mask：V0.54，半邊面具（只在歌劇院出現）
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
   *   boss        Boss 模式（V0.10）打哪一隻（shared/modes.js 的 boss.list 裡的 id）；不指定就每一場隨機
   *   legacy      測試用的 V0.1 相容房：所有武器都能切換、沒有比賽時限（只有 testHooks 開啟時才可能出現）
   *   critMode    'normal' | 'off' | 'always'（測試用）
   *   hooks       { onStats(delta), onMatchEnd(summary), onCasino(玩家編號, 會員資料)（V0.56） }  由 index.js 接到資料庫
   */
  constructor(id, opts) {
    opts = opts || {};
    this.id = id;
    this.maxPlayers = opts.maxPlayers || 16;
    this.testHooks = !!opts.testHooks;
    this.legacy = !!opts.legacy && this.testHooks;
    this.mode = MODES.get(opts.mode) || MODES.get('ffa');
    if (this.mode.maxPlayers && !this.legacy) this.maxPlayers = this.mode.maxPlayers;      // V0.22：這個模式自己的人數上限
    this.fixedMap = !!opts.map;
    this.map = MAPS.room(opts.map || MAPS.order[0]);
    if (this.mode.story && !this.legacy) { this.map = MAPS.fresh(Story.mapOf(opts.story)); this.fixedMap = true; }      // V0.13：劇本用自己的地圖，每個房間一份（門的狀態不一樣）
    if (this.mode.map && !this.legacy) { this.map = this.mode.casino ? MAPS.fresh(this.mode.map) : MAPS.get(this.mode.map); this.fixedMap = true; }      // V0.22：模式專用的地圖；V0.56：賭場的門會開關，每個房間各一份
    this.critMode = opts.critMode || 'normal';
    this.hooks = opts.hooks || {};
    this.limits = !this.legacy;        // 是否啟用時限、擊殺上限與結算
    this.resumeWindow = Number.isFinite(opts.resumeWindow) ? opts.resumeWindow : CFG.RESUME_WINDOW;
    this.pickups = this.legacy ? false : this.mode.pickups;   // 地面物品規則（V0.1 相容房沒有地面物品）
    this.timeLimit = this.mode.timeLimit;
    this.scoreLimit = this.mode.scoreLimit;
    this.intermission = this.mode.intermission;
    // V0.9 合作模式（喪屍模式）：coop 同一隊、幾秒復活、幾個人開打；horde 管一波一波的喪屍（server/zombies.js）
    this.coop = !!this.mode.coop && !this.legacy;
    this.respawnTime = this.mode.respawn || CFG.RESPAWN_TIME;
    this.minPlayers = this.mode.minPlayers || 2;
    this.radio = this.legacy || this.mode.story ? null : new Radio(this);      // V0.35：隊友之間傳話的線路（server/radio.js）；V0.42 起一開始就有，真人也會說話
    this.orders = this.radio ? new Orders(this, this.radio) : null;            // V0.42：真人的標記、輪盤、隊長（server/orders.js）
    this.picking = 0; this.draft = null; this.lates = [];      // V0.72：選角階段（server/draft.js）
    this.nb = 0; this.shut = '';       // V0.22：補位的電腦幾個（不佔真人的人數）；shut = 房間要關了（限時活動結束），給大家看的話
    this.heist = null;                 // 偷禮物模式（V0.22）才有的東西：禮物、煙囪
    this.casino = this.mode.casino && !this.legacy ? new Casino(this, this.mode.casino) : null;      // V0.56 賭場：門禁、只傳附近的人（server/casino.js）
    this.ctf = null;                   // 奪旗（V0.69）才有：旗子、旗台（server/ctf.js）；是 sides 的那一個
    this.sides = null;                 // V0.41：兩隊對抗的模式（偷禮物、團隊擊倒賽）——分隊、比分、補位的電腦（server/teams.js）
    this.nz = 0;                       // 名單裡有幾個喪屍的名額（不佔真人的人數）
    this.npcSeq = this.maxPlayers + 1; // 喪屍和召喚物（V0.9.1）的編號：從 maxPlayers + 1 起跳，一直往上加
    this.brood = null;                 // 召喚物（V0.9.1，server/brood.js）：第一次有人召喚時才建立
    this.corpses = [];                 // 有人死掉的位置（V0.9.1，血肉回收吸得到的屍體）{ id, x, y, t }
    this.stains = [];                  // 地上的血跡（V0.9.4，被動 harvest 收割用）{ id, x, y, until, o, osid }；stVer = 清單的版本（有變才重送）
    this.stVer = 1; this.nextStain = 1;
    this.anyHarvest = false;           // 房間裡出現過有被動 harvest 的角色（有才需要在每一次傷害留血跡）
    // V0.9.5（server/brandmgr.js）：hails 留在場上的釘雨、rifts 砸地的衝擊波、nailQ 還沒釘下去的釘子追擊
    this.hails = []; this.rifts = []; this.nailQ = [];
    this.shocks = []; this.fields = [];      // V0.10.1：啟示的衝擊波、留在場上的神域（保存神域的宣告）
    // V0.12（server/succubus.js）：kisses 飛行中的飛吻、pits 場上的深淵；abjRoll 測試用（'always' / 'off'：卑賤之物的機率）
    this.kisses = []; this.pits = []; this.nextKiss = 1; this.nextPit = 1; this.abjRoll = null;
    this.decoys = [];                                     // V0.17：學舌放出去的假聲音（給電腦對手聽）
    // V0.16（server/marksman.js）：bolts 飛行中的魔彈、pours 傾洩魔彈的範圍、trails 第七發魔彈留在彈道上的火
    this.stacks = []; this.boxes = []; this.nights = []; this.nextYule = 1;      // V0.21：煙囪、地上的盒子（禮物和陷阱）、聖誕驚魂夜
    this.ties = [];                            // V0.33（福爾圖娜）：連結、盟約的線（格式見 server/fortuna.js）
    this.anyRose = false;                                // V0.62（快樂玫瑰）：房間裡有沒有這一類角色
    this.pools = []; this.anyWyrm = false;               // V0.63（林德蠕龍）：地上的毒液（格式見 server/lindworm.js）；房間裡有沒有拖著身體的角色
    this.missiles = []; this.cans = []; this.anyCar = false; this.ownSmoke = false;      // V0.64（獵犬）：飛行中的飛彈、煙霧彈（格式見 server/hound.js）；房間裡有沒有車；有沒有「自己人看得穿」的煙
    this.mothPits = []; this.mothQ = []; this.anyMoth = false;      // V0.51（女妖）：正要炸開的黑蝶、正要傳出去的死蝶（格式見 server/banshee.js）；房間裡有沒有這一類角色
    this.anyMae = false; this.songOn = false;      // V0.47（樂團指揮）：房間裡有沒有人會升指揮台；現在有沒有人在演奏
    this.rings = [];                           // V0.43（魅影）：地上凝固的血（格式見 server/phantom.js）
    this.wards = []; this.flames = []; this.scars = []; this.worlds = []; this.nextMiko = 1;      // V0.27（巫女）：結界、火焰、白痕、三千大世界（格式見 server/miko.js）
    this.tails = []; this.nextTail = 1;                   // V0.19：還沒砸下來的巨尾
    this.bolts = []; this.pours = []; this.trails = []; this.nextBolt = 1; this.nextPour = 1;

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
    this.zones = [];                   // 巫妖的技能留在場上的東西（V0.8）：火浪與燃燒的地面、漩渦、安息之臂的法陣、擴散中的黑影（見 lichCast）
    this.globs = [];                   // 飛行中的血團（V0.8.1，吸血鬼的血液擴散；見 launchGlob）
    this.mists = [];                   // 血團炸開留下的血霧 { x, y, r, until, slow, dps, tick, next, acc, o, osid, k, walls }
    this.nextGlob = 1;
    this.links = [];                   // 融合之線：一組一筆 { id, o, osid, until, share, ids, acc, w }
    this.nextZone = 1;
    this.events = [];
    this.nextBulletId = 1;
    this.anyRuyi = false;                         // V0.68（如意）：有沒有人用過這一類角色（格式見 server/ruyi.js）
    this.anyImp = false;                          // V0.67（禁軍）：房間裡有沒有這一類角色（格式見 server/imperial.js）
    this.lances = []; this.anyLunar = false;      // V0.66（月面騎士）：飛行中的長槍（格式見 server/lunar.js）；房間裡有沒有這一類角色
    this.realms = []; this.voids = [];  // V0.65（利刃）：國度、坍縮之後留下的空洞（格式見 server/blade.js）
    this.nextGid = 1;
    this.rosterDirty = true;
    this.createdAt = Date.now();
    this.match = { state: STATE.WAITING, startedAt: 0, endsAt: 0, nextAt: 0, round: 1 };
    this.endReq = null;
    this.lastResult = null;
    this.fxVer = 1;                    // 煙霧清單的版本（有變才重送）
    this.itVer = 1;                    // 物品清單的版本
    this.throwIdx = 0;
    this.setupMap();
    this.story = null;
    this.horde = this.coop && this.mode.horde ? new Horde(this, this.mode.horde) : null;
    this.boss = this.coop && this.mode.boss ? new BossFight(this, this.mode.boss, opts.boss) : null;      // V0.10 Boss 模式（server/boss.js）
    if (this.mode.heist && !this.legacy) this.heist = new Heist(this, this.mode.heist, { level: opts.level, mate: opts.mate, team: opts.team, eventOpen: opts.eventOpen });      // V0.22 偷禮物
    if (this.mode.clash && !this.legacy) this.sides = new Clash(this, this.mode.clash, { level: opts.level, mate: opts.mate, team: opts.team, eventOpen: opts.eventOpen });      // V0.41 團隊擊倒賽
    else if (this.mode.ctf && !this.legacy) this.sides = this.ctf = new Ctf(this, this.mode.ctf, { level: opts.level, mate: opts.mate, team: opts.team, eventOpen: opts.eventOpen });      // V0.69 奪旗
    else this.sides = this.heist;
    if (this.mode.story && !this.legacy) { this.story = new Story(this, opts.story); this.match.state = STATE.PLAYING; }      // V0.13 劇本模式（server/story.js）：沒有等待、結算
  }

  // 人數都只算真人（和電腦對手），不算喪屍、不算偷禮物模式補位的電腦（V0.22）
  // V0.72：還在選角、等一下要進場的人（picking，server/draft.js）也佔一個位子
  get size() { return this.players.size - this.nz - this.nb + this.picking; }
  get full() { return this.size >= this.maxPlayers; }
  get liveCount() { let n = 0; for (const p of this.players.values()) if (!p.gone && !p.zb && !p.fill) n++; return n; }

  // 喪屍和召喚物（V0.9.1）的編號
  nextNpcId() { return this.npcSeq++; }

  /*
   * a、b 是同一隊的兩個不同的人 → 互相不會傷到。
   * 合作模式（V0.9）：真人和電腦對手一隊、喪屍（zb = 1）一隊；召喚物（V0.9.1，zb = 2）跟真人同一隊。
   * 其他模式全員互為敵人，只有召喚物和主人、主人的其他召喚物同一隊。
   * V0.9.4：被「血之冊封」處決過的玩家（眷屬，p.thrall）跟君王同一隊，同一個君王的眷屬彼此也是。
   */
  ally(a, b) {
    if (!a || !b || a === b) return false;
    if (this.story) return this.story.ally(a, b);      // V0.13：劇本裡打得到誰由演出決定
    if (this.coop) return (a.zb === 1) === (b.zb === 1);
    if (this.sides) return this.teamOf(a) === this.teamOf(b);      // V0.22：兩隊對抗，照隊伍
    if (this.ties.length && this.inCov(a, b)) return true;         // V0.33：盟約——只有這兩個人（和他們的召喚物）互相是隊友，跟第三個人的關係不變
    if (a.cg && b.cg) return true;                       // V0.56：賭場的警衛是同一隊
    if (a.zb !== 2 && b.zb !== 2 && !a.thrall && !b.thrall) return false;
    return this.teamOf(a) === this.teamOf(b);
  }
  // 這個人算哪一隊（非合作模式）：平常自己一隊（編號就是隊伍）；眷屬算君王那一隊；召喚物算主人那一隊
  teamOf(p) {
    if (this.sides) return p.team;                       // V0.22：召喚物在叫出來的時候就記了主人的隊伍（brood.js）
    if (p.zb === 2) { const o = this.byId.get(p.mo); return o && o.sid === p.mos ? this.teamOf(o) : p.mo; }
    return p.thrall ? p.thrall.lord : p.id;
  }
  // 留在場上的東西（寒氣、血霧、火、手榴彈、子彈…）記的是主人的編號：主人還在就照主人那一隊；主人離開了就當作玩家那一隊（喪屍不會留下這些東西）
  allyOwner(oid, osid, q) {
    const o = this.byId.get(oid), own = o && o.sid === osid ? o : null;
    if (this.story) return !own || this.story.ally(own, q);      // V0.13
    if (this.coop) return (own ? own.zb === 1 : false) === (q.zb === 1);
    if (this.sides && !own) return this.sides.teamOfSid(osid) === q.team;      // V0.22：主人離開了，還是照他原本的隊伍
    return own ? this.ally(own, q) : (q.zb === 2 && q.mo === oid && q.mos === osid);
  }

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
      if (d.kind === 'weapon') return;             // V0.7：地上不再有武器（地圖資料裡的武器刷新點保留，只是不放東西）
      if (pk === 'support' && d.kind !== 'med' && d.kind !== 'ammo') return;
      if (pk === 'melee' && (d.kind === 'ammo' || d.kind === 'throw')) return;
      if (d.kind === 'throw' && this.mode.throwables === false) return;
      const pt = { id: i + 1, x: d.x, y: d.y, kind: d.kind, sub: d.sub, respawnAt: 0 };
      this.points.push(pt);
      this.spawnPoint(pt);
    });
    this.operaSetup();                           // V0.54：水晶燈、半邊面具（別的地圖什麼都不做）
    this.tkSetup();                              // V0.60：電車、樓層連接（同上）
    this.twSetup();                              // V0.73：炮擊、機槍、彈坑（同上）
    this.itVer++;
  }

  // 在固定刷新點放一個物品
  spawnPoint(pt) {
    let sub = 0;
    const mag = 0, res = 0;
    if (pt.kind === 'throw') {
      const tid = pt.sub || THROW_IDS[this.throwIdx++ % THROW_IDS.length];
      sub = THROWABLES[tid] ? THROWABLES[tid].code : 1;
    }
    this.items.set(pt.id, { id: pt.id, x: pt.x, y: pt.y, kind: KIND[pt.kind], sub, mag, res, pt, until: 0 });
    this.itVer++;
  }

  // 在地上放一個掉落物（死亡掉落的彈藥包）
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
    o = o || {};
    if (this.full && !o.npc && !o.fill) return null;
    const team = this.sides ? (o.fill || o.npc ? o.team || 0 : this.sides.enter(o.team)) : 0;      // V0.22：先分隊（位子滿了就請一個電腦離開）
    // 喪屍（V0.9，o.npc = 角色 id）：編號由 Horde 給（maxPlayers + 1 起跳），配置直接是那個角色、沒有裝備和投擲物
    const id = o.npc ? o.zid : this.freeIds.pop();
    const free = this.legacy && !o.loadout && !o.npc;
    const p = {
      id, sid: socket.id, socket, name, pid: o.pid || null, rk: o.rk || null,
      gone: false, goneUntil: 0,
      x: 0, y: 0, aim: 0, bits: 0,
      hp: CFG.MAX_HP, alive: false, respawnAt: 0, invulnUntil: 0,
      st: CFG.STAMINA_MAX, ex: 0, moving: false, sprinting: false,
      w: 5,                                     // 自由軍火預設拿手槍（V0.1 行為）；有配置的玩家在 equip() 會換成主武器
      ammo: WEAPONS.map(w => (w.type === 'gun' && !w.noAmmo ? { mag: w.mag, res: w.reserve } : null)),   // 不耗彈藥的槍（夜宴）沒有彈藥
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
      // 角色：chr 是 shared/characters.js 的角色資料。V0.7 起 Q / E / C 放的是角色的主動技能：
      //   ks 三格裡沿用武器技能的那幾格（技能 id，冷卻記在 cd[id]）、cs 三格裡角色自己的技能（資料物件，冷卻記在 ccd[技能的 uid]）
      //   V0.7.1 起有些角色的技能跟著手上的武器變（weaponSkills）：ks / cs 換武器時重算（syncSkills），冷卻跟著技能走
      chr: CHARS.get(null), maxHp: CFG.MAX_HP, ks: NO_SKILLS, cs: NO_SKILLS, ccd: [0, 0, 0],
      buff: null,               // 角色技能的強化 { until, moveMult, taken, dealt }
      regen: null,              // 角色技能的持續回復 { left, rate, acc, until, slot }
      chold: null,              // 按住角色技能瞄準中 { t0, slot, k }（kind: 'collapse'）
      // 角色被動（V0.5）：bf 是「血之歡喜」的狀態（見 newFeast），pm 是目前生效的增益、減益加總（CHARS.passiveMods），沒有被動的角色兩個都是 null
      bf: null, pm: null,
      bn: null,                 // 永恆血夜施放中 { until, next, acc, n, slot, k }
      // V0.6（溫迪戈）：hw 角色技能蓄力中 { t0, slot, k }（kind: 'hurl'）、thrown 專屬武器擲出去了還沒回來、
      // dk 這一條命用食人巫術吃掉幾個人、eat 正在進食 { left, rate, acc, until }、chill 站在別人的寒氣裡的移動速度倍率（1 = 沒有）
      // V0.7.2（溫迪戈）：hl「無止境的飢餓」第幾級、hg 這一級累加的效果（CHARS.hungerMods）、hgT 自動恢復下一次的時間、
      // od 超速進擊中 { until, k, slot, uid }、bashAt 下一次可以盾擊的時間
      hw: null, thrown: false, dk: 0, eat: null, chill: 1,
      hl: 0, hg: CHARS.hungerMods(null, 0), hgT: 0, od: null, bashAt: 0,
      fcd: 0, fPressT: -1,      // 角色的飛行（紅翼蝠王，V0.5.4）：下次可以飛的時間、空白鍵按下的時間
      // V0.7.1（吸血鬼）：emp 強化武器中（猩紅之爪）{ until, k, slot, uid }、frz 飢餓狂暴中 { until, k, slot, uid }、
      // bleeds 自己身上的流血（每個來源一筆，見 applyBleed）
      emp: null, frz: null, bleeds: null,
      // V0.8（巫妖）：gi 現在是第幾套技能組、setAt 下次可以換的時間、xPressT / vPressT X 鍵與 V 鍵按下的時間、
      // sh 陰影（見 newShade；沒有被動 shade 的角色是 null）
      // 別人加在自己身上的：mk 咒印 { n, until }、dim 視野變暗 { until, slow, sight }、fear 混亂 { until, taken }、link 串著自己的那一組靈線
      gi: 0, setAt: 0, xPressT: -1, vPressT: -1, sh: null,
      mk: null, dim: null, fear: null, link: null,
      // V0.8.1（吸血鬼）：hb 硬血甲冑（特殊護甲條）還剩多少、hbz 補甲的零頭、rPressT R 鍵按下的時間（終結技）
      hb: 0, hbz: 0, rPressT: -1,
      lz: 0,                    // 吸血的零頭（被動的 leech + 武器的 leech）
      stunUntil: 0, flinchUntil: 0, lockUntil: 0, flashUntil: 0, kvx: 0, kvy: 0,
      fs: null,                 // 正在施放的抓取技能 { id, cfg, target, t0, n, aim }
      grabbedBy: 0,             // 被誰壓制（房內編號）
      grabImmuneUntil: 0,
      dash: null,               // 超速衝刺 { ang, left }
      free, lo: free ? null : (o.npc ? { c: o.npc, t: null, e: { h: null, b: null, x: null } } : Loadout.normalize(o.loadout, { testChars: true })), eq: Loadout.equipMods(null),
      // V0.9（喪屍模式）：zb 這是喪屍、zdm / zsp 這一波的傷害與移速倍率（Horde.scale）、zw 撐到第幾波（排行榜）、grip 被撕咬抓住 { until, slow }
      zb: o.npc ? 1 : 0, bot: !!o.npc, zdm: 1, zsp: 1, zw: 0, grip: null, zai: null,
      // V0.9.1（食腐者之王）：wt 身上的凋零 { n 幾層, until, dealt / slow 每層多少, by 誰疊的 }、rcAt 下一次可以吸收屍體的時間；
      // 召喚物（zb = 2）才有的：mo / mos 主人的房內編號與連線編號、until 最多活到什麼時候
      wt: null, rcAt: 0, mo: 0, mos: null, until: 0,
      // V0.9.2（狼之時刻）：rd 衝刺之後還可以再衝 { k, slot, uid, left 還可以再衝幾次, until 到什麼時候 }、ry 這一條命「熱身完畢」用掉幾次、
      // wuUntil 「熱身完畢」的無敵到什麼時候（出手不會提早結束）、mute 被震懾（恐嚇）{ until, by }：不能使用技能
      rd: null, ry: 0, wuUntil: 0, mute: null,
      // V0.9.4（血宴君王；邏輯在 server/monarch.js）：ov 溢血護盾、ud 不墜王座的狀態 { until, next, acc, got }、udAt 下次可以觸發的時間、
      // hv 血稅幾層、stAcc 自己受到的傷害累積到留下一灘血跡、fu 暴君的脈搏 { n, until }、ivAt 血之冊封下一次找目標的時間、
      // pn 撲向目標中 { target, until, k, slot, uid }、chan 持續施放中（噴血流、升空）{ kind, k, slot, uid, until, next, … }、
      // pin 被釘住（血之冊封的處決演出）{ until, o, osid, x, y, c }、
      // thrall 眷屬 { lord 君王的編號, sid, c 變成哪個角色 }、thrallNext 下一次重生要變成誰的眷屬
      ov: 0, ud: null, udAt: 0, hv: 0, stAcc: 0, fu: null, ivAt: 0, pn: null, chan: null, pin: null, thrall: null, thrallNext: null,
      // V0.9.5（品牌經理；邏輯在 server/brandmgr.js）：gd「保存神域」幾層、ob「漆黑之神的加護」幾層、
      // seq 技能施放中 { kind, k, slot, uid, ph, at, ang, tok, … }、nl 被釘子釘住 { until, x, y, o }
      gd: 0, ob: 0, seq: null, nl: null,
      // V0.10.1：gdb 真正有幾層保存神域、gdx 站在自己的神域裡當作幾層（gd = 兩個比較大的）、pv「保存」幾層、pvAt 下一次什麼時候給、
      // vow 誓約生效中 { until, k, uid, slot }、nmk 身上的釘的標記 { until, o, osid }、bsl / fsl 啟示、神域的減速 { until, mult }、
      // lsN 被動「保存神域的宣告」這條命用掉幾次、lsUntil 生命鎖到什麼時候
      gdb: 0, gdx: 0, pv: 0, pvAt: 0, vow: null, nmk: null, bsl: null, fsl: null, lsN: 0, lsUntil: 0,
      // V0.11（杜拉罕；邏輯在 server/dullahan.js）：ride 騎乘中 { until, k, hit }、bh 連斬中 { k, slot, uid, n, next, ang, hits }、gbUntil 被破防（不能舉盾）到什麼時候
      ride: null, bh: null, gbUntil: 0,
      // V0.10（Boss 模式；邏輯在 server/boss.js）：zas 攻擊速度倍率、bhm Boss 的生命倍率（人數）、bd 這一場打了 Boss 多少傷害、downAt 倒下的時候斷線：原本什麼時候復活
      zas: 1, bhm: 1, bd: 0, downAt: null,
      // V0.12（魅魔；邏輯在 server/succubus.js）：cvK 這一條命用主動技能擊殺幾人、cvS 被動 craving 第幾階（沒有這個被動 = 0）、
      // charm 被魅惑 { until, by, bysid, leech, … }、charmFree 到什麼時候以前不會再被魅惑、abj 卑賤之物 { until, slow, by }、abjAt 下一次可以再被施加的時間、
      // bow 俯首 { until, by, bysid, bonus }、envd 被奪取 { until, weaken, by }、envy 奪取的加成 { until, boost }、hz 香霧展開中、des 身上的慾望 { n, by, until }、pitS 站在深淵裡的減速
      cvK: 0, cvS: 0, charm: null, charmFree: 0, abj: null, abjAt: 0, bow: null, envd: null, envy: null, hz: null, des: null, pitS: null,
      // V0.16（魔彈射手；邏輯在 server/marksman.js）：mz 瞄準中、mc 凝聚技能的法陣中、md 第七發掉頭等著被射死、pt 契約（抽到誰、射了幾發）、hxf 身上燒著魔彈的火
      mz: null, mc: null, md: null, pt: null, hxf: null,
      // V0.17（皮行者；邏輯在 server/skinwalker.js）：skin 剝來的皮、don 正在穿、wr 穿著 { skin, until, alias }、topUntil 被撲倒在地上到什麼時候（任何角色）
      // sawSkin 電腦對手看穿了哪一次偽裝（化名編號）
      skin: null, don: null, wr: null, topUntil: 0, sawSkin: 0,
      // V0.19（環繞世界之蛇；邏輯在 server/serpent.js）：slam 剛被踹飛 { o, osid, w, k, until }（任何角色）、pointUntil 抬手指著地面到什麼時候、
      // hurtT 最後一次受傷的時間、hitT 最後一次打中敵人的時間（V0.44，被盾擋下也算）、scAcc 鱗片長回來的零頭
      slam: null, pointUntil: 0, hurtT: -99, hitT: -99, scAcc: 0,
      // V0.22（偷禮物；邏輯在 server/heist.js）：team 隊伍、fill 補位的電腦、bag 背著的禮物（各幾分）、bagT 下一個什麼時候送進去、
      // bagAt 上一個不在牆裡的位置、bagHint 下一次可以提示背滿的時間、ht / hn 這一局送進幾分、幾個、hgSig 上次送給他的禮物清單
      // V0.32：huh 恍神（頭上冒「？」）到什麼時候——只有最弱的那一級電腦會（server/maggot.js）
      huh: 0,
      lhit: null, tkr: null, tkh: null, tkb: 0, hopN: 0,      // V0.60（東京；邏輯在 server/tokyo.js）：最後打中我的人、坐在電車上、剛走過樓層連接、踏進車廂了、換過幾次樓層（電腦重新找路）
      mg: 0, mgF: false, twN: 0, wirT: 0,      // V0.73（戰壕；邏輯在 server/trench.js）：在第幾挺機槍上、按著開火、彈坑的清單送到第幾個、鐵絲網下一次什麼時候扎
      lar: 0,                   // V0.54（歌劇院；邏輯在 server/opera.js）：半邊面具的特殊護甲還剩多少
      team, fill: !!o.fill, bag: [], bagT: 0, bagAt: null, bagHint: 0, ht: 0, hn: 0, hgSig: null,
      slots: null, armor: 0, thr: { id: null, n: 0 },
      // 測試指令（PA_TEST_HOOKS）才會用到：testW 指定帶哪幾把武器、testK 指定 Q / E / C 放哪些武器技能（測試保留下來的武器與技能）
      testW: null, testK: null,
      combo: 0, comboAt: 0, comboShot: 0, shotSeq: 0, streak: 0,
      chainStep: -1, chainAt: 0, chainW: -1,
      bloom: 0, bloomAt: 0,
      kills: 0, deaths: 0, lastKillAt: 0,
      acc: null,                // 還沒寫進資料庫的統計增量
      rtt: null, lagOverride: null,
      hx: new Float32Array(HN), hy: new Float32Array(HN), hFrom: 0,
      queue: [], credit: 1, ack: 0, lastSeq: 0, idleTicks: 0,
      itVer: 0, fxVer: 0, stVer: 0,
      joinedAt: this.time
    };
    this.yuleInit(p);
    this.fateInit(p);                                    // V0.33
    this.phInit(p);                                      // V0.43
    this.goInit(p); p.awed = null; p.aweTo = -1;         // V0.45、V0.50
    this.maeInit(p);                                     // V0.47
    this.mothInit(p);                                    // V0.51
    this.roseInit(p);                                    // V0.62
    this.wyrmInit(p);                                    // V0.63
    this.houndInit(p);                                   // V0.64
    this.bladeInit(p);                                   // V0.65
    this.lunarInit(p);                                   // V0.66
    this.impInit(p);                                     // V0.67
    this.ruyiInit(p);                                    // V0.68
    this.dcInit(p);                                      // V0.71
    if (!o.npc && p.lo && CHARS.get(p.lo.c).needMates && !this.hasMates()) p.lo.c = CHARS.defaultId;      // V0.68：需要隊友的角色（如意）進了沒有隊友的模式，換成預設角色
    this.mikoInit(p);                                    // V0.27                                    // V0.21：pan 驚惶、gf 禮物、unw 拆禮物中、sled／empt／tangle／toy／ember 禮物的效果、fw 選好的煙囪、bellAt 下一聲鈴鐺
    this.resetAcc(p);
    this.players.set(socket.id, p);
    this.byId.set(id, p);
    if (o.fill) this.nb++;                               // V0.22
    if (o.npc) { p.socket = null; p.respawnAt = Infinity; this.nz++; this.equip(p); }      // 喪屍等 Horde 指定地點才進場
    else if (this.story) { this.story.enter(p); this.spawn(p, this.story.spawnAt()); }      // V0.13：角色和站的地方由劇本決定
    else this.spawn(p);
    this.rosterDirty = true;
    return p;
  }

  resetAcc(p) { p.acc = { kills: 0, deaths: 0, best: 0, since: this.time, wk: {}, wu: {} }; }

  // 把累積的統計交給外面（資料庫）。match: 這次是否算打完一場；win: 是否獲勝
  flushStats(p, match, win) {
    if (this.story || this.casino) { this.resetAcc(p); return null; }      // V0.13：劇本不記戰績；V0.56：賭場也不記
    if (this.testMatch) { this.resetAcc(p); if (p.gone) p.acc.since = Infinity; return null; }      // V0.36.2：測試場（用過管理員指令）——所有人不計戰績和排行榜
    const a = p.acc;
    const delta = {
      pid: p.pid, name: p.name, mode: this.mode.id,
      kills: a.kills, deaths: a.deaths, bestStreak: a.best,
      seconds: Math.max(0, Math.round(this.time - a.since)),
      weaponKills: a.wk, weaponUses: a.wu,
      match: match ? 1 : 0, win: win ? 1 : 0
    };
    if (this.coop) { delta.wave = p.zw || 0; p.zw = 0; }        // 喪屍模式（V0.9）：撐到第幾波（只算一次，交出去就歸零）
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
    if (this.sides) this.sides.left(p);                  // V0.22：禮物留下來，記得他是哪一隊
    if (p.fill) this.nb--;
    this.releaseAll(p);
    this.yuleClear(p); this.yuleSweep(p);                // V0.21
    this.phSweep(p);                                     // V0.43
    this.mothClear(p); this.mothSweep(p);                // V0.51
    this.wyrmSweep(p);                                   // V0.63：地上的毒液
    this.bladeSweep(p); this.bladeClear(p);              // V0.65：國度、空洞；身上的狀態
    this.lunarSweep(p); this.lunarClear(p);              // V0.66：飛行中的長槍；做到一半的事
    this.impClear(p);                                    // V0.67
    this.ruyiClear(p);                                   // V0.68
    this.dcClear(p);                                     // V0.71
    this.roseClear(p);                                   // V0.62
    this.wyrmClear(p);                                   // V0.63
    this.houndClear(p);                                  // V0.64：車上的人下車、自己從別人車上下來
    this.maeClear(p);                                    // V0.47
    this.mikoClear(p); this.mikoSweep(p);                // V0.27
    this.fateClear(p);                                   // V0.33
    if (p.link) this.unlink(p);
    if (!p.gone) this.flushStats(p, false, false);
    if (this.orders) this.orders.left(p);                // V0.42
    this.players.delete(sid);
    this.byId.delete(p.id);
    if (p.zb && p.id > this.maxPlayers) this.nz--; else this.freeIds.push(p.id);      // V0.56：賭場的夢魘賭客會離場；電腦控制的編號不回收
    for (const q of this.players.values()) if (q.thrall && q.thrall.lord === p.id && q.thrall.sid === p.sid) this.thrallEnd(q);      // 君王離開了（V0.9.4）：眷屬解除
    this.events.push(['left', p.id]);
    this.rosterDirty = true;
    if (this.story) this.story.leave(p);                 // V0.13
    if (this.casino) this.casino.left(p);                // V0.56：存信用、桌上的注留給還在的人
  }

  // 連線中斷：角色離場，但名額與戰績保留 RESUME_WINDOW 秒，重新連上可以接回來
  detachPlayer(sid) {
    const p = this.players.get(sid);
    if (!p || p.gone) return;
    if (this.sides) this.sides.spill(p, 2);              // V0.22
    if (this.casino) this.casino.parted(p);              // V0.56：接回來的時候站在原本的地方
    this.releaseAll(p);
    this.flushStats(p, false, false);
    p.downAt = p.alive ? null : p.respawnAt;             // V0.10：Boss 模式倒下的時候斷線，重新連上也還是倒下的
    p.gone = true; p.socket = null; p.goneUntil = this.time + this.resumeWindow;
    p.acc.since = Infinity;
    p.alive = false; p.respawnAt = Infinity; p.queue = []; p.bits = 0; p.moving = false; p.sprinting = false;
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.sk = 0; p.focus = null; p.chold = null; p.bn = null; p.hw = null; p.eat = null; p.chill = 1;
    p.emp = null; p.frz = null; p.bleeds = null;
    if (p.link) this.unlink(p);
    p.sh = null; p.mk = null; p.dim = null; p.fear = null; p.wt = null;
    this.clearMonarch(p, true);                          // V0.9.4
    this.clearSkin(p);                                   // V0.17
    this.yuleClear(p);                                   // V0.21
    this.mikoClear(p);                                   // V0.27
    this.fateClear(p);                                   // V0.33
    this.maeClear(p);                                    // V0.47
    this.mothClear(p);                                   // V0.51
    this.roseClear(p);                                   // V0.62
    this.wyrmClear(p);                                   // V0.63
    this.houndClear(p);                                  // V0.64
    this.bladeClear(p);                                  // V0.65
    this.lunarClear(p);                                  // V0.66
    this.impClear(p);                                    // V0.67
    this.ruyiClear(p);                                   // V0.68
    this.dcClear(p);                                     // V0.71
    if (this.orders) this.orders.left(p);                // V0.42：隊長斷線就空出來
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
      p.itVer = 0; p.fxVer = 0; p.stVer = 0; p.twN = 0; p.hgSig = null; p.cmSig = null; p.rtt = null; if (p.cz) { p.cz.ver = p.cz.wver = p.cz.seatVer = p.cz.raceVer = 0; }
      p.acc.since = this.time;
      p.respawnAt = this.time;
      if (this.story) this.story.back(p);                // V0.13：接回原本的地方
      else if (this.match.state !== STATE.ENDED && !(this.boss && this.boss.onResume(p, this.time))) this.spawn(p);
      this.events.push(['back', p.id]);
      this.rosterDirty = true;
      return p;
    }
    return null;
  }

  // 放開這位玩家正在進行的抓取（不論他是施放者還是被壓制的人）
  releaseAll(p) {
    if (p.mg) this.twOff(p);                             // V0.73：離開重機槍
    if (p.fs) this.endGrab(p, 2);
    if (p.grabbedBy) { const a = this.byId.get(p.grabbedBy); if (a && a.fs) this.endGrab(a, 1); p.grabbedBy = 0; }
    this.brandRelease(p);                                // V0.9.5：施放到一半的技能中斷、身上的釘子鬆開
    this.goDrop(p, this.time);                           // V0.45：揮到一半的大劍、請求、抓著的隊友、勇士歌利亞、滑行
    if (p.air && p.air.cab) this.cabLeave(p, 3);         // V0.64：坐在別人車上
    p.dash = null; p.air = null; p.bh = null; p.orb = null; p.fur = null;            // V0.11：連斬中斷；V0.43：環繞、Furioso
    if (p.kn) this.keenEnd(p, this.time, 2);             // V0.51：哭到一半
    if (p.swl) this.swellEnd(p, this.time, 1);           // V0.62：蓄力到一半
    this.hexClear(p, false);                             // V0.16：瞄準、凝聚中的技能、掉頭的第七發
  }

  // ------------------------------------------------------------------ 來自客戶端的訊息（全部先驗證；回傳 false 代表封包格式不合法）
  // V0.42：真人說話（標記、輪盤、隊長的指令…）。回傳給瀏覽器的回應 { ok, why }；格式在 server/orders.js 開頭
  onSay(p, data) { return this.orders ? this.orders.take(p, data) : { ok: 0, why: 'mode' }; }
  onInput(p, data) {
    // [序號, 按鍵, 瞄準角度] 或 [序號, 按鍵, 瞄準角度, 準心距離]（第 4 個數字 V0.3 才有，舊客戶端不送也可以）
    // 第 5 個數字（V0.27.1）只有「瞄準中而且用滾輪轉過法陣」才送：法陣現在指向哪個角度。只有 hexInput 會看，其他時候沒有作用
    if (!Array.isArray(data) || data.length < 3 || data.length > 5) return false;
    const seq = data[0], bits = data[1], aim = data[2], dist = data.length >= 4 ? data[3] : 0, way = data[4];
    if (!Number.isInteger(seq) || !Number.isInteger(bits) || typeof aim !== 'number' || !Number.isFinite(aim)) return false;
    if (!Number.isInteger(dist) || dist < 0 || dist > AIM_D_MAX) return false;
    if (data.length === 5 && (typeof way !== 'number' || !Number.isFinite(way))) return false;
    if (bits < 0 || bits > CFG.IN_MAX) return false;
    if (seq <= p.lastSeq || seq > p.lastSeq + 100000) return true;   // 序號必須遞增（重送或亂序的舊封包直接忽略）
    p.lastSeq = seq;
    p.queue.push(data.length === 5 ? [seq, bits, normAngle(aim), dist, normAngle(way)] : [seq, bits, normAngle(aim), dist]);
    if (p.queue.length > INPUT_QUEUE_MAX) this.skipInput(p, p.queue.shift());      // 塞太多就丟掉最舊的：加速外掛沒有用
    return true;
  }

  busy(p) { return p.mg !== 0 || p.sk !== 0 || !!p.med || this.time < p.zapT || !!p.jug || !!p.cst || this.impMoving(p) || !!p.lcb || !!p.lan || !!p.fs || !!p.dash || !!p.grabbedBy || !!p.air || !!p.chold || !!p.hw || !!p.pn || !!p.chan || !!p.pin || !!p.seq || !!p.bh || !!p.mz || !!p.mc || !!p.md || !!p.don || !!p.unw || !!p.dn || !!p.rt || !!p.muga || !!p.orb || !!p.fur || !!p.kn || !!p.gs || !!p.bury || !!p.lf || !!p.skid || this.time < p.landUntil; }

  /*
   * Q / E / C 三格現在的技能（V0.7 起由角色決定；V0.7.1 起有些角色的技能跟著手上的武器變。syncSkills() 算好放在 p.ks / p.cs）：
   *   kOf(p) 沿用武器技能的那幾格（SKILLS 的 id，其他格是 null）
   *   cOf(p) 角色自己的技能那幾格（shared/characters.js 的技能資料，其他格是 null）
   * 不能用技能的模式兩個都是空的。
   */
  kOf(p) { return this.mode.skills === false ? NO_SKILLS : p.ks; }
  cOf(p) { return this.mode.skills === false ? NO_SKILLS : p.cs; }

  // 這位玩家正在做的動作代號（見 shared/weapons.js 的 ACT）
  actOf(p, now) {
    if (p.air && p.air.toss) return ACT.TOSSED;                                        // V0.45：被歌利亞抓著、擲出去
    { const ga = this.goAct(p); if (ga) return ga; }                                   // V0.45：舉劍、揮劍、抓著隊友、被推著滑
    if (p.charm) return ACT.LURE;                                                      // V0.12：被魅惑（不能操作，位置由伺服器帶著走）
    if (p.air && (p.air.gulp || p.air.flue)) return p.air.gulp ? ACT.GULP : ACT.FLUE;  // V0.21：被盒子吞著、化成黑煙
    if (p.air && p.air.cab) return ACT.ABOARD;                                         // V0.64：坐在別人的車裡
    if (p.car && p.car.fix) return ACT.REPAIR;                                         // V0.64：自動維修
    if (p.air && p.air.lunar) return ACT.MLEAP;                                        // V0.66：躍向準心
    if (p.air) return p.air.ghost ? ACT.ASSAULT : (p.air.vault ? ACT.VAULT : (p.air.wrath ? ACT.WRATH : (p.air.fly ? ACT.BAT : ACT.AIR)));      // ghost：暗黑強襲（V0.9.2）、vault：高舉巨錘躍起（V0.9.5），用的都是滯空的狀態
    if (p.pod) return this.maeAct(p);                                                  // V0.47：指揮台升起中、站在台上、舉棒
    if (p.kn) return this.mothAct(p);                                                  // V0.51：吟唱輓歌、無盡悲嘆
    if (p.swl) return ACT.SWELL;                                                       // V0.62：蓄力「小腦袋瓜要爆炸嘍」
    { const da = this.dcAct(p, now); if (da) return da; }                              // V0.71：電擊、施放醫療包、處決
    if (p.jug || p.cst || p.lea || p.drg || (p.blw && p.blw.run)) return this.impAct(p);                          // V0.67：蓄力、衝鋒、衝到隊友面前
    if (p.lcb) return ACT.ESCALATE;                                                    // V0.66：落地後的連擊
    if (p.lan) return ACT.LANCE;                                                       // V0.66：舉槍瞄準
    { const pa = this.phAct(p); if (pa) return pa; }                                   // V0.43：環繞、Furioso、滑步
    if (p.seq) return this.brandAct(p);                                                // V0.9.5：伸手施放、舉錘、衝鋒連錘中
    if (p.bh) return ACT.BEHEAD;                                                       // V0.11：連斬中
    if (p.mz || p.mc || p.md) return this.hexAct(p);                                   // V0.16：瞄準、前搖、凝聚技能、第七發掉頭
    if (p.don) return ACT.DON;                                                         // V0.17：正在穿皮
    { const ma = this.mikoAct(p, now); if (ma) return ma; }                            // V0.27：神樂、詠唱、炎象、無我、三千大世界、切換中
    if (p.unw) return ACT.UNWRAP;                                                      // V0.21：正在拆禮物
    if (now < p.landUntil) return ACT.LAND;
    if (p.sk === 1) return CHARGE_ACT[p.skId] || 0;
    if (p.chold) return ACT.CHAR_HOLD;
    if (p.hw) return ACT.CHAR_WIND;
    if (p.bn) return ACT.CHAR_CAST;
    if (p.pn) return ACT.POUNCE;                                                  // V0.9.4：撲向目標
    if (p.chan) return p.chan.kind === 'torrent' ? ACT.SPRAY : ACT.ALOFT;         //         噴出血流、升空
    if (p.dash) return p.dash.id === 'dragon' ? ACT.DRAGON : ACT.RUSH;
    if (p.fs && (p.fs.id === 'feed' || p.fs.id === 'cocoon')) return p.fs.id === 'feed' ? ACT.FEED : ACT.COCOON;
    if (p.fs) return p.fs.id === 'gnaw' ? ACT.GNAW : (p.fs.id === 'opening' ? ACT.OPENING : (p.fs.id === 'barrage' ? ACT.BARRAGE : (p.fs.id === 'pound' ? ACT.POUND : ACT.FLAY)));
    if (p.focus) return ACT.FOCUS;
    if (now < p.pointUntil) return ACT.POINT;                                          // V0.19：揮動巨尾，抬手往下一指
    return ACT.NONE;
  }

  // 能不能換到這把武器：只能在自己的武器清單裡切換（V0.7 起清單就是角色的專屬武器；測試相容房的自由軍火什麼都能拿）
  canCarry(p, idx) {
    const w = WEAPONS[idx];
    if (!w || (w.type !== 'gun' && w.type !== 'melee')) return false;
    if (this.mode.guns === false && w.type === 'gun' && !w.anyMode) return false;
    if (w.charOnly && w.charOnly !== p.chr.id && w.charOnly !== p.chr.base && !p.testW) return false;       // 角色專屬武器只有那個角色能拿
    if (!this.weaponOpen(p, idx)) return false;                                // 要增益才能用的武器（V0.8.1 硬血長矛）
    return p.slots ? p.slots.indexOf(idx) >= 0 : true;
  }

  // 這把武器現在能不能用：角色資料的 locks（V0.8.1）寫了要第幾項增益，那一項沒生效就不能用
  // V0.12：被動 craving 升到某一階才能用的武器（角色資料的 stageLocks：魅魔的暴食的渴望）
  weaponOpen(p, idx) { return (!p.chr.locks || CHARS.weaponUnlocked(p.chr, WEAPONS[idx].id, p.bf ? p.bf.mask : 0)) && this.lureWeaponOpen(p, idx); }

  onSwitch(p, idx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= WEAPONS.length) return false;
    if (this.story) return true;                                // V0.13：劇本裡不換武器
    if (!this.canCarry(p, idx)) return true;                    // 不在目前配置裡的武器：忽略
    if (idx === p.w) return true;
    if (this.busy(p)) return true;                              // 技能進行中或被壓制時不能換武器
    if (p.xc && this.closedSwitch(p)) return true;              // V0.36：換武器被 Close 關掉了
    this.setWeapon(p, idx);
    return true;
  }

  setWeapon(p, idx) {
    if (p.focus) this.endFocus(p, 0);                           // 瞄準眉心跟著狙擊步槍：槍一離手就關掉
    p.w = idx;
    p.reloadEnd = 0; p.swing = null; p.blocking = false; p.firePressT = -1;
    p.chainStep = -1;
    p.swapUntil = this.time + SWAP_DELAY;
    this.syncSkills(p);                                         // 技能跟著手上武器變的角色（V0.7.1 吸血鬼）：Q / E 換成這一把的
    this.events.push(['w', p.id, idx]);
  }

  /*
   * Q / E / C 三格現在放什麼：角色固定的技能，加上手上那把武器自己的技能（角色資料的 weaponSkills）。
   * 沿用武器技能的格子放技能 id（ks），角色自己的技能放資料（cs）。測試指令的 testK 可以把武器技能塞進指定的格子。
   * equip() 和換武器時呼叫。冷卻記在 p.ccd[技能的 uid]，所以換武器不會重置、也不會互相影響。
   */
  syncSkills(p) {
    const set = CHARS.skillsFor(p.chr, WEAPONS[p.w] ? WEAPONS[p.w].id : null, p.gi);     // 有兩套技能組的角色（V0.8 巫妖）：看現在是第幾套
    const ks = [null, null, null], cs = [null, null, null];
    for (let i = 0; i < 3; i++) {
      const k = set[i];
      if (p.testK && p.testK[i]) ks[i] = p.testK[i];
      else if (k && k.kind === 'weapon') ks[i] = k.ref;
      else if (k) cs[i] = k.evolve ? CHARS.evolveOf(p.chr, k, p.gd) : k;      // V0.9.5：被動 domain 的層數到了，這一格換成強化版
    }
    p.ks = ks; p.cs = cs;
    const n = p.chr.allSkills ? p.chr.allSkills.length : 3;
    while (p.ccd.length < n) p.ccd.push(0);
  }

  // 冷卻全部歸零（新的一局、測試指令）：每個技能一格
  zeroCcd(p) { return new Array(Math.max(3, p.chr.allSkills ? p.chr.allSkills.length : 3)).fill(0); }

  onReload(p) {
    if (this.story) return;
    if (!p.alive || this.busy(p) || this.time < p.stunUntil) return;
    this.startReload(p);
  }

  onUse(p) {
    if (this.story) { this.story.use(p); return; }       // V0.13：F 鍵交給劇本
    if (this.casino && this.casino.use(p)) return;       // V0.56：通風口、跳下迴廊、包廂上鎖
    if (p.alive && p.air && p.air.cab && this.match.state !== STATE.ENDED) { this.cabUse(p); return; }      // V0.64：坐在車裡按 F——下車（門關著就先開門）
    if (p.alive && p.mg) { this.twOff(p); return; }      // V0.73：再按一次 F 就下槍
    if (p.alive && this.match.state !== STATE.ENDED && this.acceptToss(p)) return;      // V0.45：有隊友要把我擲出去——同意（排在補給箱前面；正在做別的事、被暈眩也按得到）
    if (!p.alive || this.time < p.stunUntil || this.busy(p) || this.match.state === STATE.ENDED) return;
    const map = this.map;
    if (this.tw && this.twUse(p)) return;                // V0.73：站在重機槍旁邊——上槍
    // 補給箱（V0.1）
    let best = -1, bestD = (CFG.SUPPLY_RADIUS + (p.car ? 12 : 0)) ** 2;      // V0.64：車身比較大，停在箱子旁邊就搆得到
    for (let i = 0; i < map.supplies.length; i++) {
      if (this.time < this.supplyAt[i]) continue;
      const s = map.supplies[i], dx = s.x - p.x, dy = s.y - p.y, d2 = dx * dx + dy * dy;
      if (d2 <= bestD) { bestD = d2; best = i; }
    }
    if (best < 0 && p.cov) { this.cutCovenant(p, this.time); return; }      // V0.33：F 也是剪斷盟約——站在可以用的補給箱旁邊時先用補給箱，再按一次才剪
    if (best >= 0) {
      const rich = this.tk ? this.tkRich(p, best) : this.tw ? this.twRich(p, best) : null;      // V0.60：東京塔上那個比較好的
      this.supplyAt[best] = this.time + (rich ? rich.every : CFG.SUPPLY_RESPAWN);
      this.heal(p, rich ? rich.heal : CFG.SUPPLY_HEAL);
      for (let i = 0; i < WEAPONS.length; i++) if (p.ammo[i]) p.ammo[i].res = this.resCap(p, i);
      this.events.push(['pick', p.id, best]);
    }
    // V0.7 起不能撿地上的武器（武器由角色決定），互動鍵只剩補給箱
  }

  resCap(p, i) { return Math.round(WEAPONS[i].reserve * p.eq.reserveMult); }

  // 走過去自動撿：急救包、彈藥、護甲、投擲物。回傳是否真的拿了。
  takeItem(p, it) {
    if (!this.items.has(it.id)) return false;
    if (it.kind === KIND.mask) {                        // V0.54：半邊面具（下一個什麼時候出現由 server/opera.js 排）
      if (!this.larTakeItem(p)) return false;
    } else if (it.kind === KIND.med) {
      if (!this.canHeal(p)) return false;              // V0.9.4：有溢血護盾的角色滿血也能撿（多的變成護盾）
      this.heal(p, IT.med.heal);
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
      if (p.chr.noArmor) return false;                           // V0.68：不能裝備護甲的角色（如意）
      if (p.pm && p.pm.noArmor) return false;                    // 被動的減益「移除護甲」生效中：撿不了
      const cap = Math.round(this.scaleCap(p) * (p.pm ? p.pm.armorMult : 1));      // V0.19：有鱗片的角色是 3 倍
      if (p.armor >= cap) return false;
      p.armor = Math.min(cap, p.armor + this.scaleGain(p, IT.armor.amount));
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
   * 依照玩家的配置（角色 + 裝備 + 投擲物）與目前模式的規則發裝備。伺服器是唯一的裁判：
   * 配置在加入時已經用 Loadout.normalize() 整理過，不可能超出欄位限制。
   * V0.7 起武器和 Q / E / C 技能都由角色決定（shared/characters.js 的 weapons、skills）。
   */
  equip(p) {
    const mode = this.mode;
    // 角色：有配置的人看配置的 c；自由軍火（測試相容房）是基礎體格，測試指令可以指定 freeC
    // V0.9.4：眷屬（被「血之冊封」處決過的玩家）在解除之前強制用 thrall.c 那個角色；裝備和投擲物照自己的配置
    const cid = p.thrall ? p.thrall.c : (p.free ? (p.freeC || CHARS.baseId) : p.lo.c);
    p.chr = CHARS.get(cid);
    p.eq = Loadout.equipMods(p.free ? { c: p.chr.id } : (p.thrall ? { c: p.chr.id, t: p.lo.t, e: p.lo.e } : p.lo));    // 裝備 × 角色數值（移動、體力、生命上限）
    if (this.casino) this.casino.gear(p);                // V0.56：賭場裡不耗體力，移動輔助裝備改成移速 +5%
    p.maxHp = p.eq.maxHp;
    // 「無止境的飢餓」（V0.7.2）的等級跟著這一條命吃掉的人數走（中途被測試指令換成別的角色就沒了）：生命上限加上這一級的 hpAdd
    if (!p.chr.devour) { p.dk = 0; p.eat = null; }
    p.hl = p.chr.hunger ? CHARS.hungerLevel(p.chr.hunger, p.dk) : 0;
    p.hg = CHARS.hungerMods(p.chr.hunger, p.hl);
    p.maxHp += p.hg.hpAdd;
    // V0.9.5：「保存神域」的層數讓生命上限照比例提高（層數在 spawn 的時候給，見 brandSpawn）；換成沒有這兩個被動的角色就歸零
    if (p.chr.domain) p.maxHp = Math.max(1, Math.round(p.maxHp * CHARS.domainMods(p.chr.domain, p.gd).hp)); else { p.gd = 0; p.gdb = 0; p.gdx = 0; }
    if (!p.chr.oath) p.ob = 0;
    if (!p.chr.relic) p.pv = 0;                           // V0.10.1
    if (!p.chr.laststand) p.lsUntil = 0;
    this.lureEquip(p);                                    // V0.12：被動 craving 的階段（生命上限、鎖住的技能組）
    if (!p.chr.gifts && (p.gf.length || p.unw)) { p.gf = []; p.unw = null; }           // V0.21
    if (!p.chr.mount) p.ride = null;                      // V0.11：換成不會騎乘的角色
    if (!p.chr.pact) p.pt = null;                         // V0.16：沒有契約的角色
    this.fateSetup(p);                                    // V0.33：預見（死亡之後留著同一組）
    this.phSetup(p);                                      // V0.43：變幻莫測、面具、加護
    if (p.gol && !CHARS.skillOfKind(p.chr, 'champion')) p.gol = null;      // V0.45
    this.maeSetup(p);                                     // V0.47
    this.mothSetup(p); if (p.chr.moths) this.anyMoth = true;      // V0.51
    if (p.chr.thrill) this.anyRose = true; else if (p.swl) this.swellEnd(p, this.time, 0);      // V0.62
    this.wyrmSetup(p);                                    // V0.63：身體、龍鱗
    this.houndSetup(p);                                   // V0.64
    // 武器：角色的專屬武器（近戰競技這種不能用槍的模式，槍不帶；一把都不剩就拿拳頭）。
    // 測試相容房的自由軍火（沒有配置、也沒有用測試指令指定）什麼武器都能拿，slots = null
    let list = p.testW ? p.testW.slice() : (p.free && !p.chr.weapons.length ? null : p.chr.weapons.map(id => WIDX[id]));
    if (list) {
      list = list.filter(i => mode.guns !== false || WEAPONS[i].type !== 'gun' || WEAPONS[i].anyMode);      // anyMode（V0.33）：絲線在近戰競技也能帶
      if (!list.length) list = [FISTS];
    }
    p.slots = list;
    if (list && list.indexOf(p.w) < 0) p.w = list[0];
    if (list && !this.weaponOpen(p, p.w)) p.w = list.find(i => this.weaponOpen(p, i)) ?? list[0];     // 還不能用的武器（V0.8.1）：換回第一把能用的
    if (!list && mode.guns === false && WEAPONS[p.w].type === 'gun') p.w = FISTS;
    for (let i = 0; i < WEAPONS.length; i++) {
      if (p.ammo[i]) { p.ammo[i].mag = WEAPONS[i].mag; p.ammo[i].res = this.resCap(p, i); }
      p.nextFire[i] = 0;
    }
    // V0.8：沒有兩套技能組的角色永遠是第一套；有被動「陰影」的角色身後跟著一道陰影（換成別的角色就沒了）
    if (!p.chr.sets) p.gi = 0;
    if (!p.chr.shade) p.sh = null; else if (!p.sh) p.sh = this.newShade(p);
    // Q / E / C：角色的主動技能（固定的 + 手上武器的；武器定了才知道）。測試指令的 testK 可以把武器技能塞進指定的格子（那一格原本的角色技能就讓出來）
    this.syncSkills(p);
    const cs = p.cs, own = (k) => !!k && p.chr.allSkills.indexOf(k) >= 0 && !(p.testK && p.testK[k.slot]);   // 這個角色現在還有這個技能
    if (!p.chr.allSkills.some(k => own(k) && (k.kind === 'hurl' || k.kind === 'javelin'))) p.thrown = false;
    if (p.hw && !own(p.hw.k)) p.hw = null;                       // 蓄力中的技能（毀滅之戟、V0.9.1 莊嚴儀式）不是這個角色的了
    // 不能穿牆的角色（V0.9.1：從食腐者之王換過來）人在牆裡面：推到最近站得下的地方
    if (!p.eq.phase && p.alive && this.map.circleBlocked(p.x, p.y, this.walkR(p))) { const sp = this.freeSpot(p.x, p.y, this.walkR(p)); p.x = sp.x; p.y = sp.y; p.hFrom = this.tick; }
    if (p.chold && cs[p.chold.slot] !== p.chold.k) p.chold = null;
    if (p.bn && cs[p.bn.slot] !== p.bn.k) p.bn = null;
    if (p.emp && !own(p.emp.k)) p.emp = null;
    if (p.frz && !own(p.frz.k)) p.frz = null;
    if (p.od && !own(p.od.k)) { p.od = null; p.blocking = false; }
    if (p.rd && !own(p.rd.k)) p.rd = null;                       // 還可以再衝一次的那個技能（V0.9.2）不是這個角色的了
    if (p.seq && !own(p.seq.k)) this.brandEnd(p, 3);            // 施放到一半的技能（V0.9.5）不是這個角色的了
    if (!p.chr.rally) p.ry = 0;
    if ((p.mz && !WEAPONS[p.w].circle) || (p.mc && !own(p.mc.k)) || (p.md && !p.chr.pact)) this.hexClear(p, false);      // V0.16
    if (p.fs && p.fs.ck && !own(p.fs.ck)) this.endGrab(p, 3);
    // V0.9.4：換成沒有這些被動、技能的角色就清掉
    if (p.pn && !own(p.pn.k)) p.pn = null;
    if (p.chan && !own(p.chan.k)) this.endChan(p, this.time, 3);
    if (!p.chr.overflow) p.ov = 0; else if (p.ov > p.chr.overflow.max) p.ov = p.chr.overflow.max;
    if (!p.chr.harvest) p.hv = 0; else this.anyHarvest = true;
    if (!p.chr.fury) p.fu = null;
    if (!p.chr.undying) p.ud = null;
    p.armor = this.scaleBase(p);                          // V0.19：有鱗片的角色是 3 倍，沒穿背心也有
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

  // at（V0.9）：指定地點（喪屍從哪裡冒出來）；不給 = 挑一個出生點
  spawn(p, at) {
    const s = at || (this.casino ? this.casino.spot(p) : this.sides ? this.sides.spot(p) : this.pickSpawn(p));      // V0.22：在自己的煙囪旁邊；V0.41：開場在自己那一半，之後離敵人遠、離隊友近
    p.x = s.x; p.y = s.y;
    p.alive = true; p.bornAt = this.time;
    p.invulnUntil = p.zb || this.story ? 0 : this.time + CFG.SPAWN_INVULN;      // 喪屍、劇本（V0.13）沒有重生無敵
    p.grip = null;
    p.ex = 0;
    p.kvx = 0; p.kvy = 0; p.stunUntil = 0; p.flinchUntil = 0; p.lockUntil = 0; p.flashUntil = 0;
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.firePressT = -1;
    p.sk = 0; p.fs = null; p.grabbedBy = 0; p.grabImmuneUntil = 0; p.dash = null; p.air = null; p.landUntil = 0; p.focus = null;
    p.kPressT = [-1, -1, -1]; p.thrPressT = -1; p.altPressT = -1; p.fPressT = -1; p.lz = 0;
    p.buff = null; p.regen = null; p.chold = null; p.bn = null;
    p.hw = null; p.thrown = false; p.dk = 0; p.eat = null; p.chill = 1;      // 武器回到手上；食人巫術吃掉的人數從頭算（無止境的飢餓回到第 0 級，equip 裡重算）
    p.od = null; p.bashAt = 0; p.hgT = this.time;
    p.emp = null; p.frz = null; p.bleeds = null;
    if (p.link) this.unlink(p);
    p.mk = null; p.dim = null; p.fear = null; p.sh = null; p.xPressT = -1; p.vPressT = -1; p.setAt = 0;     // 身上的咒印、變暗、混亂清掉；陰影在 equip 裡重新凝聚
    p.rPressT = -1; p.hb = 0; p.hbz = 0;                 // V0.8.1：硬血甲冑跟著「杯中滿溢」從頭來
    p.wt = null; p.rcAt = 0;                             // V0.9.1：身上的凋零清掉
    p.rd = null; p.ry = 0; p.wuUntil = 0; p.mute = null;  // V0.9.2：熱身完畢補滿，震懾清掉
    this.clearMonarch(p, true);                          // V0.9.4：溢血護盾、血稅、脈搏從頭來（不墜王座的冷卻留著）
    const chr0 = p.chr, thr = this.thrallSpawn(p);       //         被處決過的人：這一次重生變成眷屬（equip 會換成那個角色）
    this.clearRider(p);                                  // V0.11：下馬、連斬、破防清掉
    this.lureClear(p); p.charmFree = 0; p.abjAt = 0;     // V0.12：階段、魅惑、身上的狀態從頭來
    this.hexClear(p, true);                              // V0.16：契約從頭來（愛人下一個 tick 重新抽、發數歸零、技能重新鎖上），身上的火熄滅
    this.clearSkin(p);                                   // V0.17：皮沒了
    this.serpentClear(p);                                // V0.19
    this.priestClear(p);                                 // V0.36：釘、Close、揮到一半的巨錘、施放中的技能
    this.yuleClear(p);                                   // V0.21：禮物、驚惶、禮物的效果
    this.mikoClear(p);                                   // V0.27
    this.fateClear(p);                                   // V0.33
    this.phSpawn(p);                                     // V0.43：戴上面具
    this.goDrop(p, this.time); this.warClear(p);         // V0.45、V0.50
    this.maeSpawn(p);                                    // V0.47
    p.lar = 0;                                           // V0.54
    this.tkClear(p);                                     // V0.60
    p.mg = 0; p.mgF = false; p.wirT = 0;                 // V0.73
    this.mothClear(p);                                   // V0.51
    this.roseClear(p);                                   // V0.62
    this.wyrmClear(p);                                   // V0.63
    p.bag = []; p.bagT = 0;                              // V0.22
    p.seq = null; p.nl = null; p.gd = 0; p.gdb = 0; p.gdx = 0; p.ob = 0; p.pv = 0;        // V0.9.5：層數從頭來（equip 之後由 brandSpawn 給出生的那幾層）
    if (p.bf) { p.bf.n = 0; p.bf.acc = 0; p.bf.stage = 0; p.bf.force = 0; p.bf.keep = 0; p.bf.last = this.time; p.bf.dec = p.bf.rg = p.bf.dr = 0; }   // 被動的層數與飢餓計時從頭開始
    p.chainStep = -1; p.bloom = 0;
    p.hFrom = this.tick;                       // 位置紀錄從這一刻重新開始（不會被回溯到重生前的位置）
    this.equip(p);
    if (p.chr !== chr0 && (thr || !p.zb)) { p.cd = zeroCd(); p.ccd = this.zeroCcd(p); p.fcd = 0; p.gi = 0; this.syncSkills(p); this.rosterDirty = true; }      // 角色換了（變成眷屬、解除）：冷卻照新的角色從頭算
    this.brandSpawn(p);                                          // V0.9.5：出生的那幾層「保存神域」「漆黑之神的加護」（生命上限跟著提高）
    this.houndSpawn(p);                                          // V0.64：車頭朝地圖中間、煙霧彈補滿、門關著
    this.bladeSpawn(p);                                          // V0.65：非線性移動補滿、身上的狀態清掉
    this.lunarSpawn(p);                                          // V0.66：光澤補滿
    this.impSpawn(p);                                            // V0.67
    this.dcClear(p);                                             // V0.71
    this.ruyiSpawn(p);                                           // V0.68：身上的寶珠、高山流水沒了
    if (p.zb === 1 && this.boss) this.boss.onSpawn(p);           // V0.10：Boss 的生命照人數、小怪的倍率歸零
    if (p.zb === 1 && this.horde) this.horde.scale(p);           // 喪屍：這一波的生命、傷害、移速成長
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
    if (this.adm) this.adminTick(now);                     // V0.36.2：管理員指令留下來的效果（無敵、電腦停住、指令放的電腦）
    if (this.horde) this.horde.tick(now);                  // 喪屍模式（V0.9）：出喪屍、每隻喪屍送這一刻的操作（跟電腦對手一樣走 onInput）
    if (this.boss) this.boss.tick(now);                    // Boss 模式（V0.10）：流程、Boss 和小怪這一刻的操作
    if (this.sides) this.sides.tick(now);                  // 兩隊對抗（V0.22）：補位的電腦這一刻的操作
    if (this.story) this.story.tick();                     // 劇本模式（V0.13）：演出往前走、演員移動
    if (this.casino) this.casino.tick(now);                // 賭場（V0.56）：門開關、把賴在門口的人推出去
    if (this.brood) this.brood.tick(now);                  // 召喚物（V0.9.1）：主人沒了、時間到的崩散；其餘的送這一刻的操作
    if (this.corpses.length && now - this.corpses[0].t > CORPSE_KEEP) this.corpses.shift();      // 太舊的屍體（V0.9.1）

    if (!frozen) this.maeTick(now);                        // V0.47：指揮台、演奏到期，這一刻誰被哪一首樂章罩著
    this.map.loose = !frozen && this.map.hasGap;           // V0.60：從這裡到 tkTick 為止，推人、拉人、衝刺都出得了東京塔的邊緣
    if (!frozen) this.fateTick(now);                       // V0.33：線到期、斷線，這一刻誰有什麼加護（整個 tick 都用同一份關係）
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
      this.updateMissiles(now); this.updateCans(now);      // V0.64：飛彈、飛行中的煙霧彈
      this.updateGrenades(now);
      this.updateCollapses(now);
      this.updateFogs(now);
      this.updateRealms(now);                              // V0.65：國度——要排在 mikoAfter、priestAfter、wyrmAfter 前面
      this.updateLances(now);                              // V0.66：飛行中的長槍
      this.updateSpears(now);
      this.updateGlobs(now);
      this.updateMists(now);
      this.updateFrosts(now);
      this.updateZones(now);
      this.updateLinks(now);
      this.updateStains(now);                              // 血跡（V0.9.4）
      this.updateRifts(now); this.updateHails(now); this.updateNails(now);      // V0.9.5：砸地的衝擊波、釘雨、釘子追擊
      this.updateShocks(now); this.updateFields(now);      // V0.10.1：啟示的衝擊波、留在場上的神域
      this.updateKisses(now); this.updatePits(now);        // V0.12：飛行中的飛吻、場上的深淵
      this.updateBolts(now); this.updatePours(now); this.updateTrails(now);      // V0.16：飛行中的魔彈、傾洩魔彈、第七發魔彈留下的火
      this.tickDecoys(now);                                // V0.17
      this.updateTails(now);                               // V0.19：巨尾砸下
      this.updateRings(now);                               // V0.43：凝固的血
      this.updateYule(now);                                // V0.21：地上的盒子、聖誕驚魂夜
      this.mikoAfter(now);                                 // V0.27：所有位移都算完了——絲線把人拉回原地、結界擋人、神樂清掉這一刻新中的負面狀態
      this.maeAfter(now);                                  // V0.47：站在指揮台上的人不會被移走
      this.mothAfter(now);                                 // V0.51：黑蝶炸開、死蝶的連鎖、不能回復的人對帳
      this.priestAfter(now);                               // V0.36：不受動搖清掉這一刻新中的負面狀態、被固定在半空的人拉回原地、審判的釘落下
      this.dcAfter(now);                                   // V0.71：老大哥的意志清掉這一刻新中的控制
      this.ruyiAfter(now);                                 // V0.68：高山流水清掉這一刻新中的負面狀態
      this.wyrmAfter(now);                                 // V0.63：身體跟上頭、把踩進身體的敵人推出去、地上的毒液、類龍種清掉這一刻新中的負面狀態
      this.bladeAfter(now);                                // V0.65：腐敗——這一刻的回復換成傷害；空洞到期
      this.updateItems(now);
      this.operaTick(now);                                 // V0.54：水晶燈掉下來、換新的；半邊面具出現
    }
    if (!frozen) this.twTick(now);                         // V0.73：炮彈落地、機槍開火、鐵絲網
    if (!frozen) this.tkTick(now);                         // V0.60：掉下去、電車、樓層連接——所有位移都算完了才看
    if (!frozen) this.aweTick(now);                        // V0.50
    if (this.sides) this.sides.after(now);                 // V0.22：禮物出現、撿起來、送進煙囪
    if (this.adm) this.adminAfter();                       // V0.36.2
    if (this.orders) this.orders.tick(now);                // V0.42：指令到期、隊長離開、替真人數三二一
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
      frozen: !!p.fs || now < p.zapT || this.impMoving(p) || !!p.lcb || !!p.grabbedBy || !!p.dash || !!p.air || !!p.pn || !!p.pin || !!p.seq || !!p.nl || !!p.bh,      // V0.9.5：技能施放中、被釘子釘住；V0.11：連斬中
      flinch: now < p.flinchUntil ? CFG.FLINCH_MULT : 0,
      eqMove: p.eq.moveMult * (p.buff ? p.buff.moveMult : 1) * (p.pm ? p.pm.moveMult : 1) * this.slowOf(p) * (p.od ? p.hg.rushMult : p.hg.moveMult) * p.zsp * (p.gd ? this.brandMods(p).move : 1) * (p.ride ? p.ride.k.moveMult : 1) * this.lureMove(p) * (this.tk ? this.tkMove(p) : 1) * (this.story ? this.story.moveMult(p) : 1),      // V0.9.5：「保存神域」的移動速度；V0.11：騎乘中；V0.12：craving 的階段、奪取的加成
      holdMove: p.med ? p.med.k.castMoveMult : p.jug ? p.jug.k.chargeMoveMult : p.cst ? p.cst.k.chargeMoveMult : p.lan ? p.lan.k.holdMoveMult : p.chold ? p.chold.k.holdMoveMult : (p.hw ? p.hw.k.chargeMoveMult : (p.bn ? p.bn.k.moveMult : (p.chan ? p.chan.k.moveMult : (p.don ? p.don.k.donMoveMult : (p.unw ? p.unw.k.openMoveMult : (p.lf ? p.lf.k.liftMoveMult : p.kn ? this.mothHold(p) : p.swl ? p.swl.k.chargeMoveMult : 1)))))),
      rush: p.od ? p.od.k.moveMult : p.blw && !p.jug && !p.cst ? p.blw.k.moveMult : 0                 // 超速進擊（V0.7.2）：舉盾、盾擊都不減速，改成基礎速度 × 這個倍率
    });
  }

  // 記下按鍵「按下的瞬間」（就算這筆輸入被跳過也不能漏）
  noteEdges(p, prev, bits) {
    const now = this.time;
    if ((bits & IN.FIRE) && !(prev & IN.FIRE)) p.firePressT = now;
    for (let i = 0; i < 3; i++) if ((bits & SLOT_BITS[i]) && !(prev & SLOT_BITS[i])) p.kPressT[i] = now;
    if ((bits & IN.THROW) && !(prev & IN.THROW)) p.thrPressT = now;
    if ((bits & IN.FLY) && !(prev & IN.FLY)) p.fPressT = now;
    if ((bits & IN.ALT) && !(prev & IN.ALT)) p.altPressT = now;
    if ((bits & IN.CSKILL) && !(prev & IN.CSKILL)) p.vPressT = now;      // V：角色的附屬技能（V0.8）
    if ((bits & IN.SWAP) && !(prev & IN.SWAP)) p.xPressT = now;          // X：換技能組（V0.8）
    if ((bits & IN.ULT) && !(prev & IN.ULT)) p.rPressT = now;            // R：終結技（V0.8.1）
  }

  // 寒氣、被「古老的窸窣」罩住（V0.8）這一類外來的減速，合起來的移動速度倍率（1 = 沒有）
  // V0.9：被喪屍的撕咬抓住（grip）也算
  // V0.9.1：身上的凋零（枯朽法術）也算
  // V0.10：Boss 再怎麼減速也有上限
  slowOf(p) {
    const s = p.chill * (p.dim ? 1 - p.dim.slow : 1) * (p.grip && this.time < p.grip.until ? 1 - p.grip.slow : 1) *
      (p.wt && this.time < p.wt.until ? Math.max(0.1, 1 - p.wt.slow * p.wt.n) : 1);
    const s2 = p.bsl || p.fsl ? s * this.brandSlow(p, this.time) : s;      // V0.10.1：啟示的減速、站在別人的神域裡
    const s3 = p.abj || p.pitS || p.envd ? s2 * this.lureSlow(p, this.time) : s2;      // V0.12：卑賤之物、站在深淵裡、被奪取
    const s4 = p.vex ? s3 * this.vexOf(p) : s3;             // V0.43：鞭子、凝固的血
    if (this.casino) return s4 * this.casino.moveOf(p);  // V0.56：吧台的冰咖啡
    return p.bo && this.boss ? Math.max(1 - this.boss.cfg.slowMax, s4) : s4;
  }

  skipInput(p, inp) {
    const bits = this.story ? this.story.gate(p, inp[1]) : this.casino ? this.casino.gate(p, inp[1]) : this.tk ? this.tkGate(p, inp[1]) : this.tw ? this.twGate(p, inp[1]) : inp[1];      // V0.13；V0.56：賭場裡武器收著；V0.60：在電車上只能走路
    p.ack = inp[0];
    this.noteEdges(p, p.bits, bits);
    if (p.mz) this.hexInput(p, p.bits, bits, inp);        // V0.16
    p.bits = bits;
  }

  applyInput(p, inp) {
    if (p.aweTo > 0 && this.aweHeld(p)) inp = [inp[0], 0, p.aim, p.aimD];      // V0.50：看到那一位，愣住了
    const now = this.time, prev = p.bits, bits = this.story ? this.story.gate(p, inp[1]) : this.casino ? this.casino.gate(p, inp[1]) : this.tk ? this.tkGate(p, inp[1]) : this.tw ? this.twGate(p, inp[1]) : inp[1];      // V0.13：劇本決定這一刻哪些按鍵有用；V0.56：賭場裡武器收著、被抓住不能動
    p.ack = inp[0];
    p.bits = bits;
    this.noteEdges(p, prev, bits);
    if (!p.alive) return;
    if (p.mz) this.hexInput(p, prev, bits, inp);          // V0.16：瞄準中——按下左鍵是法陣的位置、拖曳是方向、放開就開始前搖、右鍵取消
    const locked = !!p.fs || now < p.zapT || !!p.grabbedBy || !!p.air || !!p.pn || !!p.pin || !!p.seq || !!p.bh || !!p.charm || !!p.mc || !!p.md || !!p.fur || !!p.skid || now < p.spent || (!!p.dash && !p.dash.slide) || (!!p.rt && p.rt.kind !== 'harae') || now < p.landUntil || (!!this.story && this.story.steered(p));      // V0.9.5：技能施放中方向也鎖住；V0.11：連斬中；V0.12：被魅惑
    if (p.chan && p.chan.kind === 'torrent') { p.chan.want = inp[2]; p.aimD = inp[3] || 0; }      // 噴出血流中（V0.9.4）：準心只是「想轉去哪」，實際的方向由伺服器慢慢轉（tickTorrent）
    else if (p.gs ? p.gs.ang === null : !locked && !p.bury) { p.aim = inp[2]; p.aimD = inp[3] || 0; }     // V0.45：舉著大劍就算被抓住也還能轉，揮出去的瞬間鎖定。抓取、衝刺、滯空與落地硬直期間鎖定方向
    if (p.mg) this.twAim(p);                             // V0.73：準心夾在機槍的射界裡
    const m = this.modsOf(p, now);
    this.map.stepPlayer(p, bits, m.mult, m.canSprint, this.stepEq(p));
  }

  updatePlayer(p, now) {
    const map = this.map;
    if (p.chr.unshaken || p.xn || p.xc || p.xh || p.hm || p.xt || p.xe) { this.tickPriest(p, now); if (!p.alive) return; }      // V0.36：不受動搖、釘與 Close 到期、巨錘打下去、受刑吧、Shift+Delete
    if (this.dcOn(p)) this.tickDc(p, now);               // V0.71：老大哥的意志清掉控制、緊急醫療的施放與持續回復（排在所有會扣血的狀態前面）
    if (this.goOn(p)) { this.tickGoliath(p, now); if (!p.alive) return; }      // V0.45：大劍、請求、抓著隊友、勇士歌利亞、落地後的移速
    if (this.mothOn(p)) { this.tickMoth(p, now); if (!p.alive) return; }      // V0.51：身上的蝴蝶到期、哀傷、吟唱和哭聲
    if (this.roseOn(p)) { this.tickRose(p, now); if (!p.alive) return; }      // V0.62：快感到期、狂喜與戒斷、定身、蓄力
    if (this.wyrmOn(p)) { this.tickWyrm(p, now); if (!p.alive) return; }      // V0.63：類龍種清掉負面狀態、中毒、龍鱗長回來
    if (this.houndOn(p)) { this.tickHound(p, now); if (!p.alive) return; }      // V0.64：全速、後門、乘客、擠開人、飛彈的鎖定與裝填、維修；標定和下車的效果到期
    if (this.bladeOn(p)) { this.tickBlade(p, now); if (!p.alive) return; }      // V0.65：國度的燃燒、破滅、緩速到期；非線性移動補次數；趨同性消耗
    if (this.lunarOn(p)) { this.tickLunar(p, now); if (!p.alive) return; }      // V0.66：光澤、精神穩定場、連擊、舉槍瞄準
    if (this.impOn(p)) { this.tickImp(p, now); if (!p.alive) return; }      // V0.67：牢不可破（衝到隊友面前）、長驅直入（蓄力、衝鋒、砸地）、暴怒到期
    if (this.ruyiOn(p)) this.tickRuyi(p, now);           // V0.68：高山流水清掉負面狀態、伯牙絕弦的回復和加速冷卻
    if (p.fan || p.vex) this.tickPhantom(p, now);        // V0.43：斬斷思維到期、神明的加護的目標、身上的緩速
    if (this.mikoOn(p)) { this.tickMiko(p, now); if (!p.alive) return; }      // V0.27：神樂、詠唱、三千大世界、絲線、荒魂的火
    // --- V0.12：身上的魅惑、卑賤之物、俯首、奪取到期；香霧；被魅惑的人由伺服器帶著走向對方 ---
    if (p.charm || p.abj || p.bow || p.envd || p.envy || p.hz || p.des || p.pitS) { this.tickLure(p, now); if (!p.alive) return; }
    if (p.don || p.wr || p.topUntil) this.tickSkin(p, now, now < p.stunUntil || !!p.charm);      // V0.17：穿皮、偽裝到期或露餡
    if (this.yuleOn(p)) { this.tickYule(p, now, now < p.stunUntil || !!p.charm); if (!p.alive) return; }      // V0.21：驚惶、禮物的效果、拆禮物、鑽煙囪
    const stunned = now < p.stunUntil || !!p.charm;      // 被魅惑（V0.12）：不能操作，下面每一段都當成被暈眩處理
    const bits = p.bits;

    // --- 連擊中斷：太久沒有新的有效命中 ---
    if (p.combo > 0 && now - p.comboAt > CFG.COMBO_WINDOW) this.breakCombo(p);

    // --- 角色技能的持續效果（強化到期、持續回復、強化武器、飢餓狂暴）：不管正在做什麼都照算 ---
    if (p.buff || p.regen || p.emp || p.frz) this.tickChar(p, now);
    if (p.eat) this.tickEat(p, now);                                  // 食人巫術：進食中，生命慢慢回上來
    if ((p.hg.regen > 0 || p.hg.calmRegen > 0) && p.chr.hunger) this.tickHunger(p, now);     // 無止境的飢餓第 3 級起：自動恢復
    if (p.od && now >= p.od.until - EPS) this.endOnslaught(p, now, 0);   // 超速進擊時間到
    // --- 角色被動（血之歡喜）與永恆血夜：一樣不管正在做什麼都照算 ---
    if (p.bf) { this.tickFeast(p, now); if (!p.alive) return; }      // 減益的持續扣血可能把自己扣到死
    if (p.bn) { this.tickBloodNight(p, now); if (!p.alive) return; }
    if (p.bleeds) { this.tickBleed(p, now); if (!p.alive) return; }  // 身上的流血（猩紅之爪）
    // --- V0.8（巫妖）：別人加在自己身上的咒印、變暗、混亂到期；自己的陰影跟著走、重複動作、重新凝聚 ---
    if (p.mk && now >= p.mk.until - EPS) p.mk = null;
    if (p.dim && now >= p.dim.until - EPS) p.dim = null;
    if (p.fear && now >= p.fear.until - EPS) p.fear = null;
    if (p.sh) { this.tickShade(p, now); if (!p.alive) return; }
    // --- V0.9.1（食腐者之王）：身上的凋零到期；被動「血肉回收」吸收身邊的屍體 ---
    if (p.wt && now >= p.wt.until - EPS) p.wt = null;
    if (p.chr.reclaim && this.corpses.length) this.tickReclaim(p, now);
    // --- V0.9.2（狼之時刻）：身上的震懾（恐嚇）到期；衝刺之後可以再衝一次的時間過了 ---
    if (p.mute && now >= p.mute.until - EPS) p.mute = null;
    if (p.rd && now >= p.rd.until - EPS) p.rd = null;
    // --- V0.9.4（血宴君王）：脈搏到期、不墜王座的抽血、收割血跡、血之冊封、持續施放中的技能（噴血流、升空）---
    if (p.fu || p.ud || p.chan || p.chr.harvest) { this.tickMonarch(p, now); if (!p.alive) return; }
    // --- V0.9.5：被釘子釘住的人位置固定（時間到就鬆開）---
    if (p.nl) this.tickNailed(p, now);
    // --- V0.10.1：身上的釘的標記、減速、誓約到期；被動「約定之錘」計時 ---
    if (p.nmk || p.bsl || p.fsl || p.vow || p.chr.relic) this.tickBrand(p, now);
    // --- V0.11（杜拉罕）：騎乘中——時間到或被控制就下馬；走動中撞到敵人 ---
    if (p.ride) { this.tickRide(p, now); if (!p.alive) return; }
    // --- V0.16（魔彈射手）：契約、瞄準與法陣、凝聚中的技能；身上燒著魔彈的火（任何角色）---
    if (p.chr.pact || p.mz || p.mc || p.md || p.hxf) { this.tickHex(p, now, stunned); if (!p.alive) return; }
    // --- V0.19（環繞世界之蛇）：鱗片長回來 ---
    if (p.chr.scales) this.tickScales(p, now);

    // --- 被壓制：位置由施放者決定，什麼都不能做 ---
    if (p.grabbedBy) {
      const a = this.byId.get(p.grabbedBy);
      if (!a || !a.alive || !a.fs || a.fs.target !== p.id) { p.grabbedBy = 0; p.grabImmuneUntil = now + CFG.GRAB_IMMUNE; }   // 保險：施放者不見了就立刻放開
      p.kvx = 0; p.kvy = 0;
      return;
    }
    // --- 被釘住（V0.9.4，血之冊封的處決演出）：位置固定、什麼都不能做，時間到就處決 ---
    if (p.pin) { this.tickPin(p, now); return; }

    // --- 全員——處刑！滯空中：位置由伺服器沿著拋物線推進，落地才結算 ---
    // 暗黑強襲（V0.9.2）用同一個狀態（p.air.ghost：不會被選中），連擊照抓取技能的那一套跑
    if (p.air && p.air.cab) { this.tickCab(p, now); return; }      // V0.64：坐在車裡——位置跟著車，什麼都不能做（按方向鍵、F 下車）
    if (p.air && (p.air.gulp || p.air.flue)) { this.tickYuleAir(p, now); return; }      // V0.21：被盒子吞著、化成黑煙
    if (p.air) { if (!p.air.ghost) this.updateAir(p, now); else if (p.fs) this.updateGrab(p, now, false); else p.air = null; return; }

    // --- V0.9.5（品牌經理）：技能施放中（伸手、舉錘、衝鋒連錘、落地後的硬直）：位置由伺服器決定，不會被擊退；被暈眩就中斷 ---
    if (p.orb || p.fur) { this.updatePhantom(p, now, now < p.stunUntil || !!p.charm); return; }      // V0.43：環繞、Furioso——位置由伺服器決定，不會被擊退
    if (p.seq) { this.updateBrand(p, now, stunned); return; }
    if (p.rt && p.rt.kind !== 'harae') return;           // V0.27：揮出烈焰、三千大世界（位置固定，由 tickMiko 推進）

    if (this.impMoving(p)) return;                       // V0.67：衝到隊友面前、衝鋒、砸地（由 tickImp 推進，不會被擊退）
    if (p.skid && this.tickSkid(p, now)) return;         // V0.45：舉著盾被大劍推著滑
    if (!p.alive) return;
    // --- 擊退位移（不靠輸入，每個 tick 都算）。牆壁擋得住，不會被打進牆裡 ---
    if (p.kvx !== 0 || p.kvy !== 0) {
      const o = p.eq.phase ? map.movePhase(p.x, p.y, p.kvx * DT, p.kvy * DT, this.walkR(p)) : map.moveCircle(p.x, p.y, p.kvx * DT, p.kvy * DT, this.walkR(p));   // 穿牆的角色（V0.9.1）擊退也穿牆
      const x0 = p.x, y0 = p.y;
      p.x = o.x; p.y = o.y;
      if (p.slam) { this.checkSlam(p, x0, y0, p.kvx, p.kvy, now); if (!p.alive) return; }      // V0.19：被踹到牆上
      const k = Math.exp(-CFG.KNOCKBACK_DECAY * DT);
      p.kvx *= k; p.kvy *= k;
      if (p.kvx * p.kvx + p.kvy * p.kvy < 16) { p.kvx = 0; p.kvy = 0; }
    }

    // --- V0.11：連斬中（方向鎖住、不能自己走；照樣會被擊退，被暈眩就中斷）---
    if (p.bh) { this.updateBehead(p, now, stunned); return; }

    // --- 抓取技能進行中 / 超速衝刺中 ---
    if (p.fs) { this.updateGrab(p, now, stunned); return; }
    if (p.dash) { if (p.dash.slide) this.updateSlide(p, now, stunned); else this.updateDash(p, now, stunned); return; }      // slide：V0.43 滑步
    if (p.pn) { this.updatePounce(p, now, stunned); return; }      // 撲向目標中（V0.9.4，御膳）

    const w = WEAPONS[p.w];

    // --- 近戰揮擊判定 ---
    if (p.swing) {
      const s = p.swing, sw = WEAPONS[s.w];
      if (stunned) p.swing = null;
      else if (s.fk) this.fickleStrike(p, s, now);       // V0.43：變幻莫測
      else {
        if (now >= s.hitFrom && (now < s.hitTo || !s.evaluated)) {
          s.evaluated = true;
          if (s.st.shide && !s.shd) { s.shd = true; this.throwShide(p, s, sw); }      // V0.27：連段第三下散出紙垂
          const ek = s.emp;                                // 出手的那一刻這把武器正在被強化（猩紅之爪）：傷害、距離、角度加上去，打中再流血、多得層數
          // 「無止境的飢餓」（V0.7.2）的攻擊範圍：近戰的距離（盾擊也是）乘上這一級的倍率
          if (sw.breath && !s.puff) { s.puff = true; this.wyrmBreath(p, s, sw, now); }      // V0.63：毒液吐息——出手的那一刻地上留下毒液
          if (s.bash) this.bashHit(p, s);
          // V0.9.2：連段的每一段可以有自己的傷害倍率（dmg）和多打多遠（range）——拳腳的第三下踢擊
          // V0.9.5：「保存神域」的攻擊範圍也乘在近戰的距離上；chase = 這一次揮擊（被動 oath 的釘子追擊每一次出手只觸發一次）
          else this.meleeArc(p, s.st.back ? p.aim + Math.PI : p.aim, (sw.range + (s.st.range || 0)) * p.hg.rangeMult * (p.gd ? this.brandMods(p).range : 1) * this.lureReach(p) + (p.pm ? p.pm.meleeRange : 0) + (ek ? ek.rangeAdd : 0), sw.arc + (s.st.arc || 0) + (ek ? ek.arcAdd : 0), s.hit, s.rw, (q, dir) => {
            const before = q.hp + q.armor, rows = p.chr.paradigm ? this.rowsOn(p, q, now) : 0;
            this.damage(q, p, sw.damage * (s.st.dmg || 1) + (ek ? ek.damageAdd : 0), {
              kind: 'melee', w: s.w, dir, kb: sw.knockback * (s.st.kb || 1), stun: sw.stun + (s.st.stun || 0),
              x: q.x, y: q.y, fin: !!s.st.fin, chase: s, forceCrit: !!s.sure,
              pierce: !!sw.sunder, stunAdd: sw.sunder && p.rag ? p.rag.k.hitStun : 0      // V0.67：鐧——無視格檔；暴怒中附加暈眩
            });
            if (sw.sunder && q.alive && q.blocking && this.lastDealt > 0) this.guardBreak(q, p, sw.sunder, now);      // V0.67：破防
            if (p.chr.paradigm && this.lastDealt > 0) this.writeRow(p, q, rows, now);      // V0.65：坍縮範式——多寫一行算式
            if (sw.luster && this.lastDealt > 0) this.lusterHit(p, sw);      // V0.66：劍砍到人回復光澤
            if (sw.wallSlam && q.alive && this.lastDealt > 0) q.slam = { o: p.id, osid: p.sid, w: s.w, k: sw.wallSlam, until: now + 0.7 };      // V0.19：踹飛的途中撞到牆再加傷害（checkSlam）
            if (sw.thrill && q.alive && this.lastDealt > 0) this.roseWhip(p, q, sw, now);      // V0.62：花尾——幾成機率附上一層快感
            if (sw.breath && q.alive && this.lastDealt > 0) this.applyVenom(q, p, sw.breath, now);      // V0.63：毒液吐息——真的打到才中毒
            if (sw.burn && q.alive && this.lastDealt > 0) this.applySear(q, p, sw.burn, now);      // V0.71：打到人就點著他的武器（消防斧）
            if (sw.bleed && q.alive && this.lastDealt > 0) this.applyBleed(q, p, sw.bleed, now);      // V0.21：打到人就流血的武器（樺樹枝）
            if (p.chr.offering) this.mikoHit(p, q, s, now);      // V0.27：供奉、地獄變相的火
            if (ek && q.hp + q.armor < before) this.empowerHit(p, q, ek, now);    // 真的打到了（沒被無敵或盾完全擋掉）
          }, sw.damage * (s.st.dmg || 1) + (ek ? ek.damageAdd : 0),
          // V0.44：長桿也打得到人（武器的 shaft = 多寬，吃攻擊範圍的加成）。half = 戟桿左右各掃過多少：刺擊不動、橫掃是整個角度
          sw.shaft ? { half: s.st.arc ? (sw.arc + s.st.arc) * D2R / 2 : 0, hw: sw.shaft / 2 * p.hg.rangeMult } : null);
        }
        // V0.9.5：武器的 slam——判定結束時這一下一個人都沒打到，錘頭砸在地上，衝擊波沿著揮擊方向往前延伸
        if (sw.slam && !s.bash && !s.slammed && s.evaluated && now >= s.hitTo - EPS) { s.slammed = true; if (!s.hit.size || (p.pv && this.relicMods(p).always)) this.groundSlam(p, s, sw, now); }      // V0.10.1：約定之錘升到最後一階，打中人也放衝擊波
        if (now >= s.end) p.swing = null;
      }
    }

    // --- 舉盾（超速進擊中自動舉著、放不下來，盾擊時也舉著；被打暈時例外）---
    p.blocking = !!w.shield && ((bits & IN.ALT) !== 0 || !!p.od || !!p.blw) && !stunned && p.sk === 0 && (!p.swing || !!p.od || !!p.blw) && (!p.jug || (!!p.blw && p.jug.ph < 2)) && (!p.cst || !!p.blw) && !p.chold && !p.hw && !p.lan && !p.lcb && now >= p.gbUntil;      // V0.11：被破防的期間舉不起來

    if (p.chr.slide && this.trySlide(p, now, stunned)) return;      // V0.43：滑步（不算技能：不能放技能的時候照樣滑得動）
    if (p.hop && this.mode.skills !== false) this.tryHop(p, now, stunned);      // V0.65：非線性移動——瞬間完成，這個 tick 照樣可以揮刀
    // --- 技能（Q / E / C 是角色的主動技能，空白鍵是角色的飛行） ---
    if (this.mode.skills !== false) {
      this.updateSkills(p, now, stunned);
      if (p.fs || p.dash || p.air || p.pn || p.orb || p.fur || p.lan || this.impMoving(p) || !p.alive) return;       // 這個 tick 剛發動
      this.updateFlight(p, now, stunned);
      if (p.air) return;                         // 這個 tick 剛起飛
    } else if (p.sk !== 0 || p.focus || p.chold || p.hw) { p.sk = 0; p.focus = null; p.chold = null; p.hw = null; }

    // --- 裝填完成 ---
    if (p.reloadEnd && now >= p.reloadEnd) {
      const a = p.ammo[p.w];
      if (a) { const n = Math.min(w.mag - a.mag, a.res); a.mag += n; a.res -= n; }
      p.reloadEnd = 0;
    }

    // --- 走過去自動撿東西 ---
    if (this.items.size && !p.zb) {                       // 喪屍不撿東西
      const pr2 = CFG.PICKUP_RADIUS * CFG.PICKUP_RADIUS;
      for (const it of this.items.values()) {
        const dx = it.x - p.x, dy = it.y - p.y;
        if (dx * dx + dy * dy <= pr2) this.takeItem(p, it);
      }
    }

    if (stunned || p.med || now < p.zapT || p.kn || p.swl || p.lan || p.lcb || p.jug || p.cst || p.sk !== 0 || p.chold || p.bn || p.hw || p.chan || p.mz || p.mc || p.md || p.don || p.unw || p.dn || p.rt || p.gs || p.bury || p.lf || now < p.lockUntil) return;      // V0.50：正在拔劍；V0.45：揮大劍、抓著隊友中；V0.16：瞄準、凝聚中也是；按住角色技能瞄準、永恆血夜施放中、毀滅之戟蓄力中、噴血流和升空中（V0.9.4）都不能攻擊、不能丟東西

    if (this.disarmed(p)) { this.boundTry(p, now); return; }      // V0.27.2：被赤紅絲線束縛，不能攻擊、不能丟東西

    // --- 投擲物 ---
    this.tryThrow(p, now);
    if (p.chr.covenant && p.altPressT >= 0) this.tryCovenant(p, now);      // V0.33：右鍵射出盟約

    if (p.ride) { p.firePressT = -1; return; }           // V0.11：騎乘中不能普攻
    if (now < p.swapUntil) return;

    // --- 攻擊 ---
    if (p.muga) this.mugaSlash(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.27：無我
    else if (p.od || p.blw) this.tryBash(p, now);            // 超速進擊中、牢不可破中（V0.67）：攻擊鍵改成盾擊
    else if (w.fickle) this.fickleAttack(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.43：變幻莫測
    else if (w.heft) this.heftSwing(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.45：大劍
    else if (w.hammer) this.hammerSwing(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.36：光之巨錘
    else if (w.tail) this.tailSwing(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.19：巨尾
    else if (w.missile) this.missileFire(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.64：飛彈（鎖定了就追）
    else if (w.spool) this.spoolFire(p, w, now, (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER));      // V0.64：自動砲（越打越快）
    else if (w.circle) this.hexEnter(p, now);           // V0.16：魔彈——左鍵是進入瞄準，在目標處畫法陣才會射出去（hexInput、tickHex）
    else if (w.type === 'gun') {
      const pressed = p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER;       // 按下的瞬間有記下來：只點一下也一定算數
      const want = w.auto ? ((bits & IN.FIRE) !== 0 || pressed) : pressed;
      if (want && now >= p.nextFire[p.w] && !p.reloadEnd) {
        const a = p.ammo[p.w];
        if (w.noAmmo || a.mag > 0) this.fire(p, w, a, now);          // 不耗彈藥的槍（夜宴）永遠打得出去
        else {
          if (now - p.lastDry > 0.3) { p.lastDry = now; this.events.push(['dry', p.id]); }
          this.startReload(p);
        }
        p.firePressT = -1;
      }
    } else {
      // 按住會連續揮；只點一下也一定算數（按下的瞬間有記下來，就算那筆輸入和下一筆擠在同一個 tick 也不會漏）
      const want = (bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER);
      if (want && w.inert) p.firePressT = -1;                       // V0.68：空手——沒有普攻（如意）
      else if (want && p.blocking && w.braceLock) p.firePressT = -1;     // V0.67：舉著盾的時候不能揮（鐧）
      else if (want && p.thrown && w.charOnly) p.firePressT = -1;        // 專屬武器擲出去了還沒飛回來：不能攻擊（盾照樣可以舉）
      else if (want && !p.swing && now >= p.nextFire[p.w]) {
        p.firePressT = -1;
        // 連段：上一下揮完後很快再接，就進到下一段（只改擊退、角度、踏步，傷害不變）
        const chain = w.chain || [{}];
        let step = 0;
        if (p.chainW === p.w && p.chainStep >= 0 && now - p.chainAt <= (w.chainKeep || CFG.CHAIN_WINDOW)) step = (p.chainStep + 1) % chain.length;
        const st = chain[step];
        const cdw = this.attackCd(p, w) * (st.cd || 1);       // V0.9.2：這一段打完到下一次出手的間隔倍率（踢完收腿比較慢）
        p.chainStep = step; p.chainW = p.w; p.chainAt = now + cdw;
        p.nextFire[p.w] = nextAttackAt(p.nextFire[p.w], now, cdw);
        p.swing = {
          w: p.w, hitFrom: now + w.windup, hitTo: now + w.windup + w.active, end: now + w.windup + w.active + 0.03,
          hit: new Set(), evaluated: false, st, rw: this.rewindTicks(p),
          emp: p.emp && p.emp.k.weapon === w.id ? p.emp.k : null,      // 這一下是強化過的（猩紅之爪）
          sure: p.sureT > 0 && this.sureStrike(p, now),                // V0.65：非線性移動之後的第一刀——必定暴擊
          hell: this.hellOn(p)                                         // V0.27：出手的那一刻是荒魂（地獄變相：打中就燃燒）
        };
        p.blocking = false;
        if (p.wr) this.exposeSkin(p, 1);                   // V0.17：一出手就露餡
        // 收尾的踏步：只有站著出手時才往前踏（邊走邊揮時移動速度完全不變，沿用 V0.1 的手感）
        if (st.lunge && !(bits & (IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT))) { p.kvx += Math.cos(p.aim) * st.lunge * CFG.KNOCKBACK_DECAY; p.kvy += Math.sin(p.aim) * st.lunge * CFG.KNOCKBACK_DECAY; }
        if (p.invulnUntil > now) p.invulnUntil = now;      // 一出手就失去重生無敵
        p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
        this.events.push(['sw', p.id, p.w, step, st.fin ? 1 : 0]);
      }
    }
  }

  /*
   * 盾擊（超速進擊中按攻擊鍵，V0.7.2；數字在角色技能 'onslaught' 的 bash*）：用盾往前撞一下，打到身前扇形內的人造成傷害並擊退。
   * 長戟擲出去了也能撞；兩下的間隔是 bashCooldown（V0.44：無止境的飢餓的攻擊速度也算，其他的不算）；盾一直舉著。不暴擊。
   * 事件 ['sw', 玩家, 武器, 0, 1, 1]（第 6 欄 1 = 盾擊）；打中的 'hit' 事件的武器是那一格角色技能的代號（C = 34）
   */
  tryBash(p, now) {
    const want = (p.bits & IN.FIRE) !== 0 || (p.firePressT >= 0 && now - p.firePressT <= FIRE_BUFFER);
    if (!want || p.swing || now < p.bashAt - EPS) return;
    const B = p.od || p.blw, k = B.k;                    // V0.67：牢不可破用同一套 bash* 的欄位
    p.firePressT = -1; p.chainStep = -1;
    p.bashAt = now + k.bashCooldown / (p.hg.attackSpeedMult * (p.rag ? p.rag.k.attackSpeed : 1));
    p.swing = {
      w: p.w, bash: k, bw: charW(B.slot), hitFrom: now + k.bashWindup, hitTo: now + k.bashWindup + k.bashActive, end: now + k.bashWindup + k.bashActive + 0.03,
      hit: new Set(), evaluated: false, st: {}, rw: this.rewindTicks(p), emp: null
    };
    if (k.bashLunge > 0) { p.kvx += Math.cos(p.aim) * k.bashLunge * CFG.KNOCKBACK_DECAY; p.kvy += Math.sin(p.aim) * k.bashLunge * CFG.KNOCKBACK_DECAY; }
    if (p.invulnUntil > now) p.invulnUntil = now;
    this.events.push(['sw', p.id, p.w, 0, 1, 1]);
  }

  bashHit(p, s) {
    const k = s.bash;
    this.meleeArc(p, p.aim, k.bashRange * p.hg.rangeMult, k.bashArc, s.hit, s.rw, (q, dir) => {
      this.damage(q, p, k.bashDamage, { kind: 'melee', w: s.bw, dir, kb: k.bashKnockback, stun: k.bashStun, x: q.x, y: q.y, nocrit: true, fin: true });
    }, k.bashDamage);
  }

  // ------------------------------------------------------------------ 技能（V0.7 起 Q / E / C 由角色決定）
  // 兩次攻擊的間隔：武器的 cooldown 除以角色被動給的攻擊速度倍率（沒有被動就是原本的值）；飢餓狂暴中的槍再除以它的射速倍率
  attackCd(p, w) {
    let s = (p.pm ? p.pm.attackSpeed : 1) * p.hg.attackSpeedMult;      // V0.44：無止境的飢餓的攻擊速度（V0.64.7 起溫迪戈沒有這一項）
    if (p.frz && w.type === 'gun') s *= p.frz.k.fireRate;
    if (p.gd) s *= this.brandMods(p).attackSpeed;       // V0.9.5：「保存神域」的攻擊速度
    if (p.zas !== 1) s *= p.zas;                         // V0.10：Boss 這個階段的攻擊速度
    if (p.cvS) s *= this.lureMods(p).attackSpeed;        // V0.12：被動 craving 的普攻速度
    if (p.fu && p.chr.fury) s *= 1 + p.chr.fury.speed * p.fu.n;      // 暴君的脈搏（V0.9.4）：每層攻擊速度再快一點
    if (p.fan) s *= this.phHaste(p);                     // V0.43：加護、傷痕、斬斷思維
    if (p.rag) s *= p.rag.k.attackSpeed;                 // V0.67：暴怒
    return s !== 1 ? w.cooldown / s : w.cooldown;
  }

  /*
   * 每個 tick 處理一次技能：
   *   1. 瞄準眉心開啟中 → 時間到、被打暈、那一格的技能不見了就關掉
   *   2. 蓄力中（武器技能的蓄力、角色技能的按住瞄準與蓄力）→ 看有沒有放開、蓄滿了沒
   *   3. 剛按下 Q / E / C → 發動那一格的技能（角色自己的技能交給 startCharSkill；沒有技能的格子按了沒反應）
   * 冷卻記在玩家身上（武器技能看 p.cd[技能 id]、角色技能看 p.ccd[技能的 uid]），換武器不會重置。
   */
  updateSkills(p, now, stunned) {
    const ks = this.kOf(p), cs = this.cOf(p);
    if (p.sgE || p.hes) this.hesitate(p, now);           // V0.47：敵方的急板——按下技能之後多一段前搖
    if (p.med || p.kn || p.swl || p.lan || p.lcb || p.jug || p.cst) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.xPressT = p.vPressT = p.rPressT = -1; return; }      // V0.51：哭的時候不能放別的技能；V0.62：蓄力的時候也是
    if (p.dn || p.rt || p.muga) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.xPressT = -1; return; }      // V0.27：神樂、詠唱、無我、三千大世界途中不能放別的技能、不能切換
    if (p.fan && this.tryUnbind(p, now)) return;         // V0.43：被恐懼、混亂、魅惑時也放得出斬斷思維
    if (p.chr.offering && this.tryKagura(p, now)) return;      // V0.27：被恐懼、混亂、震懾、釘住時也放得出神樂
    if (p.chr.warplate && this.tryBastion(p, now)) return;      // V0.67：被混亂、沉默、恐懼、釘住時也放得出牢不可破
    if ((p.fear || p.mute || p.nl || this.disarmed(p)) && !p.bo && !p.vow) { this.boundTry(p, now); this.silence(p, now); p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.vPressT = -1; p.rPressT = -1; this.trySwap(p, now, stunned); return; }   // 混亂（V0.8）、被震懾（V0.9.2 恐嚇）：不能施放技能；換技能組不算施放
    if (p.focus && (stunned || now >= p.focus.until || ks.indexOf('headshot') < 0)) this.endFocus(p, stunned ? 2 : 1);
    if (p.sk === 1) { this.updateCharge(p, now, stunned, ks); return; }
    if (p.mc || p.md || (p.mz && p.mz.ph > 1)) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; return; }      // V0.16：正在畫法陣、前搖、凝聚中不能放技能（只是瞄準的話可以）
    if (p.chold) { this.updateCharHold(p, now, stunned); return; }
    if (p.hw) { this.updateHurlWind(p, now, stunned); return; }
    if (p.unw) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.xPressT = -1; p.rPressT = -1; p.vPressT = -1; return; }      // V0.21：正在拆禮物
    if (p.don) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.xPressT = -1; return; }      // V0.17：正在穿皮，不能放技能
    if (p.chan) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; p.xPressT = -1; return; }      // 噴血流、升空中（V0.9.4）：不能放別的技能、不能換技能組
    this.trySwap(p, now, stunned);                       // X：換技能組（V0.8）
    if (this.tryAux(p, now, stunned)) return;            // V：附屬技能（V0.8）
    if (this.tryUlt(p, now, stunned)) return;            // R：終結技（V0.8.1）
    if (p.bn) return;                                    // 永恆血夜施放中不能攻擊，也不能放別的技能
    if (p.od) { p.kPressT[0] = p.kPressT[1] = p.kPressT[2] = -1; return; }   // 超速進擊中（V0.7.2）不能放別的技能
    for (let i = 0; i < 3; i++) {
      if (p.kPressT[i] < 0) continue;
      const id = ks[i], ck = cs[i];
      if ((!id && !ck) || now - p.kPressT[i] > CFG.SKILL_BUFFER) { p.kPressT[i] = -1; continue; }
      if (p.xc && this.closedKey(p, i, now)) continue;      // V0.36：這一格被 Close 關掉了
      if (stunned || p.swing || p.gs || p.bury || p.lf || (now < p.lockUntil && !(ck && p.rd && p.rd.k === ck))) continue;      // 可以再衝的那一次（V0.9.2）不用等上一次衝完的硬直
      if (ck) { if (this.startCharSkill(p, i, ck, now)) return; continue; }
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
    const map = this.map, R = this.walkR(p), ux = Math.cos(ang), uy = Math.sin(ang);
    for (let d = dist; d > 0; d -= 4) {
      const x = Math.max(R + 1, Math.min(map.PW - R - 1, p.x + ux * d)), y = Math.max(R + 1, Math.min(map.PH - R - 1, p.y + uy * d));
      if (!map.circleBlocked(x, y, R) && (!this.tk || map.floorOf(x, y) === map.floorOf(p.x, p.y))) return { x, y };
    }
    return { x: p.x, y: p.y };
  }

  // k：蓄力比例 0~1。跳多遠、圈多大、多痛、冷卻多久都照 execAt(k)（shared/weapons.js），蓄滿才是完整威力。
  startLeap(p, now, k) {
    if (this.sides) this.sides.spill(p, 1);              // V0.22：會飛起來、瞬間移動的招式，禮物留在原地（以下每一個都一樣）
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
    if (p.air.toss) { this.tickToss(p, now); return; }   // V0.45：被歌利亞抓著、擲出去
    const a = p.air, k = Math.min(1, (now - a.t0) / a.dur);
    p.kvx = 0; p.kvy = 0;
    p.x = a.x0 + (a.x1 - a.x0) * k; p.y = a.y0 + (a.y1 - a.y0) * k;
    if (k < 1) return;
    if (a.vault) { this.brandLand(p, a, now); return; }      // V0.9.5：高舉巨錘躍起的落地衝擊（server/brandmgr.js）
    if (a.wrath) { this.wrathLand(p, a, now); return; }      // V0.12：躍起俯衝的落地（server/succubus.js）
    if (a.lunar) { this.lunarLand(p, a, now); return; }      // V0.66：躍進去之後鎖定最近的人連擊（server/lunar.js）
    if (a.fly) {                                       // 角色的飛行（紅翼蝠王）：飛到了就落地，不造成傷害
      p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
      p.lockUntil = Math.max(p.lockUntil, now + (a.recover || 0));
      // V0.9.4：落地時炸開一圈的飛行（flight.burst*）：事件多兩個數字——半徑、炸到幾人
      if (a.fl && a.fl.burstRadius > 0) { const bn0 = this.flightBurst(p, a.fl, now); this.events.push(['fy', p.id, 2, Math.round(p.x), Math.round(p.y), Math.round(a.fl.burstRadius), bn0]); }
      else this.events.push(['fy', p.id, 2, Math.round(p.x), Math.round(p.y)]);
      return;
    }
    // 落地：圓圈內的人都吃傷害（越靠近中心越痛），牆與掩體擋得住
    const cfg = SKILLS.execute, map = this.map, X = a.X || execAt(1);
    p.air = null; p.x = a.x1; p.y = a.y1; p.hFrom = this.tick; p.moving = false;
    p.landUntil = now + cfg.recover; p.lockUntil = Math.max(p.lockUntil, now + cfg.recover);
    let n = 0;
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const d = this.distTo(q, p.x, p.y);
      if (d > X.radius + CFG.PLAYER_R) continue;
      if (!this.losTo(p.x, p.y, q)) continue;
      let dmg = X.damageMax;
      if (d > X.fullRadius) dmg = X.damageMax + (X.damageMin - X.damageMax) * Math.min(1, (d - X.fullRadius) / (X.radius - X.fullRadius));
      const dir = d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim;
      n++;
      this.damage(q, p, dmg, {
        kind: 'skill', w: cfg.w, dir, kb: X.knockback * (1 - 0.5 * Math.min(1, d / X.radius)), stun: X.stun,
        x: q.x, y: q.y, nocrit: true, fin: true, guardBreak: X.full        // 蓄滿才會破防
      });
    }
    this.aoeShades(p, p.x, p.y, X.radius, X.damageMax, true, true);       // 圈裡別人的陰影（V0.8）也會被砸散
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
    if (p.fPressT < 0 || p.chr.slide) return;            // V0.43：空白鍵是滑步的角色（trySlide）
    if (!f || ((p.fear || p.mute || p.nl) && !p.bo) || now - p.fPressT > CFG.SKILL_BUFFER) { p.fPressT = -1; return; }     // 混亂中（V0.8）、被震懾（V0.9.2）、被釘子釘住（V0.9.5）飛不起來
    if (this.boundMove(p, 'flight')) { p.fPressT = -1; return; }      // V0.27：被絲線束縛飛不起來
    if (stunned || p.sk !== 0 || p.chold || p.hw || p.chan || now < p.lockUntil || now < p.fcd) return;       // 冷卻由伺服器計時（V0.9.4：蓄力、噴血流、升空中不能飛）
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
    if (this.sides) this.sides.spill(p, 1);              // V0.22
    p.air = { x0: p.x, y0: p.y, x1: spot.x, y1: spot.y, t0: now, dur, fly: true, recover: f.recover, fl: f };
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
    if (q.mg) this.twOff(q);                             // V0.73：被抓住就離開重機槍
    if (q.unw) this.dropUnwrap(q);                       // V0.21
    if (q.don || q.wr) this.exposeSkin(q, 3);            // V0.17：被控制就露餡
    if (q.sk === 1) this.cancelCharge(q, now);
    q.sk = 0;
    if (q.focus) this.endFocus(q, 2);
    if (q.chold) this.cancelCharHold(q, now, false);
    if (q.hw) this.cancelHurl(q, now, false);
    if (q.pn) this.endPounce(q, now, 1);                 // V0.9.4：撲到一半、噴血流噴到一半被抓住
    if (q.chan && q.chan.kind === 'torrent') this.endChan(q, now, 2);
    if (q.seq) this.brandEnd(q, 2);                      // V0.9.5：施放到一半的技能
    if (q.bh) this.endBehead(q, now, 2);                 // V0.11：連斬到一半
    if (q.kn) this.keenEnd(q, now, 2);                   // V0.51：哭到一半被抓住
    if (q.swl) this.swellEnd(q, now, 1);                 // V0.62：蓄力到一半被抓住
    if (q.orb || q.fur) this.phBreak(q, now);            // V0.43：環繞到一半
    if (q.mz || q.mc) this.hexBreak(q, now);             // V0.16：瞄準、畫法陣、凝聚到一半
    q.dash = null;
  }

  // 找正面扇形內最近的合法目標
  findGrabTarget(p, cfg, rw) {
    const half = cfg.arc * D2R / 2, now = this.time, map = this.map;
    const through = !!cfg.force || !!(p.chr.pierce && p.chr.pierce.shield);     // 被動「狼之時刻」這一類（V0.9.2）：盾擋不住
    let best = null, bestD = 1e9, blocked = null;
    const ax = p.x + Math.cos(p.aim) * p.aimD, ay = p.y + Math.sin(p.aim) * p.aimD, pick = !!cfg.nearAim && p.aimD > 0;      // V0.61：離準心最近的優先
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      if (this.tk && this.tkSafe(q)) continue;            // V0.60：在電車上
      if (q.grabbedBy || now < q.invulnUntil || now < q.wuUntil || now < q.grabImmuneUntil) continue;   // 已經被別人抓住、無敵或剛被放開的人不能抓
      if (q.pin || this.aloft(q) || this.shellOf(q) || this.steadfast(q)) continue;                        // V0.9.4：被釘住、升空中、在血繭裡的人也抓不到
      const qp = rw ? this.posAt(q, this.tick - rw) : q;
      const qn = this.nearArc(q, p.x, p.y, p.aim, half, cfg.range + this.bodyR(q), qp), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
      if (d > cfg.range + this.bodyR(q)) continue;
      const dir = Math.atan2(dy, dx);
      if (d > CFG.PLAYER_R && Math.abs(angDiff(dir, p.aim)) > half) continue;
      if (!this.losTo(p.x, p.y, q)) continue;
      // 正面舉盾擋得住抓取
      const qw = WEAPONS[q.w];
      if (!through && qw.shield && q.blocking && (!qw.guards || qw.guards.indexOf('grab') >= 0) && Math.abs(angDiff(dir + Math.PI, q.aim)) <= qw.braceArc * D2R / 2) { blocked = q; continue; }
      const rank = pick ? Math.hypot(qn.x - ax, qn.y - ay) : d;
      if (rank < bestD) { bestD = rank; best = q; }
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
    this.seize(p, q, now);
    this.events.push(['fs', p.id, code, 1, q.id]);
  }

  // 抓住 q（p.fs 已經設好）：施放者停下來；目標打斷所有動作，壓制在地
  seize(p, q, now) {
    p.kvx = 0; p.kvy = 0; p.swing = null;
    if (q.bo) { this.placeVictim(p, q); return; }        // V0.10：Boss 抓不住——招式照打，牠照樣動，自己掛在牠身邊
    if (q.fs) this.endGrab(q, 2);                        // 他正壓著別人：那個人先被放開
    q.grabbedBy = p.id;
    q.nl = null;                                         // V0.9.5：被抓走，身上的釘子就碎了
    q.swing = null; q.blocking = false; q.reloadEnd = 0; q.firePressT = -1;
    this.interrupt(q, now);
    q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false;
    this.breakCombo(q);
    this.placeVictim(p, q);
  }

  /*
   * 角色技能「啃食」（V0.7.2，溫迪戈的主動食人巫術；數字在 shared/characters.js 的 kind 'gnaw'）：
   * 抓住身前近身的一名敵人（和拳頭的抓取技能同一套：正面舉盾擋得住、無敵或剛被放開的人抓不到），分 bites 口咬，
   * 一共造成「對方生命上限 × hpFrac ＋ damageAdd」的傷害（抓到的那一刻算好）、回復自己「生命上限 × heal」的生命。
   * 事件：['cs', 施放者, 1, 抓到誰, 格, uid]、每一口回血 ['cs', 施放者, 7, 回了多少, 格, uid]、結束見 endGrab、
   *       沒抓到 ['cs', 施放者, 6, 被誰的盾擋下（0 = 沒人）, 格, uid]、等級不夠 ['cs', 施放者, 0, 還差幾人, 格, uid]（只送給自己）
   */
  startGnaw(p, slot, k, now) {
    const u = uidOf(k, slot);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.reloadEnd = 0; p.blocking = false;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    const f = this.findGrabTarget(p, k, this.rewindTicks(p)), q = f.target;
    if (!q) {
      p.ccd[cdKey(k, slot)] = now + k.whiffCooldown;
      p.lockUntil = now + CFG.ACT_LOCK;
      this.events.push(['cs', p.id, 6, f.blocked ? f.blocked.id : 0, slot, u]);
      return;
    }
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    const n = k.bites, dmg = Math.round(q.maxHp * k.hpFrac) + k.damageAdd, heal = Math.round(p.maxHp * k.heal);
    const part = (total, i) => { const each = Math.floor(total / n); return i === n - 1 ? total - each * (n - 1) : each; };
    const cfg = { hitTimes: [], damages: [], heals: [], duration: k.duration, holdDist: k.holdDist, w: charW(slot), pure: !!k.pure, nobonus: true };
    for (let i = 0; i < n; i++) { cfg.hitTimes.push(k.duration * (i + 0.75) / n); cfg.damages.push(part(dmg, i)); cfg.heals.push(part(heal, i)); }
    p.fs = { id: 'gnaw', cfg, code: 0, ck: k, slot, uid: u, target: q.id, t0: now, n: 0, aim: p.aim, from: k.pull > 0 ? { x: q.x - p.x, y: q.y - p.y, time: k.pull } : null };      // from（V0.61）：從原本站的地方拉過來
    this.seize(p, q, now);
    this.events.push(['cs', p.id, 1, q.id, slot, u]);
  }

  // 把被壓制的人固定在施放者正前方（隔著牆就貼在牆邊，不會穿過去）
  placeVictim(p, q) {
    if (q.gs) return;                                    // V0.45：正在揮大劍——揮完才拉得動他
    const f = p.fs, d = f.cfg.holdDist;
    if (q.bo) {                                          // Boss 不會被拉過來：反過來，施放的人跟著牠
      const hd = Math.max(d, CFG.PLAYER_R + 10), b = this.map.moveCircle(p.x, p.y, q.x - Math.cos(f.aim) * hd - p.x, q.y - Math.sin(f.aim) * hd - p.y, CFG.PLAYER_R);
      p.x = b.x; p.y = b.y;
      return;
    }
    let dx = Math.cos(f.aim) * d, dy = Math.sin(f.aim) * d;
    if (f.from) { const t = Math.min(1, (this.time - f.t0) / f.from.time), s = 1 - (1 - t) * (1 - t); dx = f.from.x + (dx - f.from.x) * s; dy = f.from.y + (dy - f.from.y) * s; }
    const o = this.firm(() => this.map.moveCircle(p.x, p.y, dx, dy, CFG.PLAYER_R));      // firm（V0.60）：抓著的時候留在塔上，放開那一下的擊飛才會出去
    q.x = o.x; q.y = o.y;
  }

  updateGrab(p, now, stunned) {
    const f = p.fs, cfg = f.cfg;
    const q = this.byId.get(f.target);
    if (!q || !q.alive || (q.bo ? q.air || Math.hypot(q.x - p.x, q.y - p.y) > cfg.holdDist + 60 : q.grabbedBy !== p.id)) { this.endGrab(p, 1); return; }      // Boss（V0.10）飛走了、跑太遠：掉下來
    if (stunned) { this.endGrab(p, 2); return; }         // 施放者被第三人打暈：中斷
    p.aim = f.aim;
    this.placeVictim(p, q);
    const t = now - f.t0;
    // 每一下都由伺服器的計時器觸發，各只會發生一次（f.n 只增不減）
    while (f.n < cfg.hitTimes.length && t >= cfg.hitTimes[f.n] - EPS) {
      f.n++;
      const last = f.n === cfg.hitTimes.length;
      // 傷害：抽筋剝皮每一下是固定值；拳頭技能是 FIST_SKILL_BASE × 倍率（不跟著拳頭普通攻擊變）；啃食（V0.7.2）是抓到時照對方生命上限算好的
      const heal = cfg.heals ? cfg.heals[f.n - 1] : 0;
      let amt = cfg.damages ? cfg.damages[f.n - 1] : FIST_SKILL_BASE * cfg.damageMult;
      if (last && cfg.exec) amt += cfg.exec * Math.max(0, q.maxHp - q.hp);      // 開幕的最後一擊（V0.8.1）：加上對方已經失去的生命的一部分
      if (last && cfg.slay) this.slay(q, p, { w: cfg.w, dir: f.aim });            // 血繭處刑（V0.9.4）的最後：直接處決
      else this.damage(q, p, amt, {
        kind: 'grab', w: cfg.w, dir: f.aim, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true,
        fin: last && !!cfg.finisher, n: f.n, pure: !!cfg.pure, nobonus: !!cfg.nobonus
      });
      // 御膳（V0.9.4）：這一口造成多少傷害就回復多少（超過上限的變成溢血護盾）。事件第 7 個 = 多了多少護盾
      if (cfg.leech && !cfg.slay && p.alive && this.lastDealt > 0) {
        const g = this.heal(p, this.lastDealt * cfg.leech);
        this.events.push(['cs', p.id, 7, g.hp, f.slot, f.uid, g.ov]);
      }
      // 啃食：每咬一口回復自己一部分生命（最後一口咬死對方也照回；被反擊致死就沒了）
      if (heal > 0 && p.alive) {
        const got = Math.max(0, Math.min(p.maxHp - p.hp, heal));
        p.hp += got;
        this.events.push(['cs', p.id, 7, got, f.slot, f.uid]);
      }
      if (p.fs !== f) return;                            // 目標死了（kill() 已經收尾）或施放者被反擊致死
    }
    if (t >= cfg.duration - EPS || (cfg.endOnLast && f.n >= cfg.hitTimes.length)) this.endGrab(p, 0);     // 開幕（V0.8.1）：最後一擊打完就放開
  }

  // reason: 0 = 正常結束, 1 = 目標死亡或消失, 2 = 施放者死亡、被打斷或離線, 3 = 技能不見了（測試指令換角色）
  // 角色技能的抓取（啃食，V0.7.2）送 ['cs', 施放者, 2, 咬了幾口, 第幾格, uid, 被抓的人, reason]，其他照舊送 'fs'
  endGrab(p, reason) {
    const f = p.fs;
    if (!f) return;
    const now = this.time;
    p.fs = null;
    p.lockUntil = now + Math.max(CFG.ACT_LOCK, f.cfg.recover || 0);
    if (p.air && p.air.ghost) { p.air = null; p.hFrom = this.tick; }      // 暗黑強襲（V0.9.2）結束：重新變成打得到
    // 御膳（V0.9.4）：咬完（或咬到對方倒下）得到血稅
    if (f.cfg.gain && p.alive && f.n > 0 && (reason === 0 || reason === 1)) this.addHarvest(p, f.cfg.gain, 3, p.x, p.y);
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
    this.events.push(f.ck ? ['cs', p.id, 2, f.n, f.slot, f.uid, f.target, reason] : ['fs', p.id, f.code, 2, f.target, reason]);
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
          if (q === p || !q.alive || q.air || d.hit.has(q.id) || this.ally(p, q)) continue;
          if (this.distTo(q, p.x, p.y) > cfg.hitRadius || !this.losTo(p.x, p.y, q)) continue;
          d.hit.add(q.id); d.n++;
          if (d.chr && cfg.mounted) {                    // V0.11：騎著坐騎衝撞——強制擊飛、破防；撞上不動的目標就停在他面前
            if (this.dashRam(p, q, d, now)) { if (p.dash === d && p.alive) { this.endDash(p, 0); this.dashBlocked(p, q, d, now); } return; }
          } else this.damage(q, p, dmg, { kind: 'skill', w: d.chr ? charW(d.slot) : cfg.w, dir: d.ang, kb: cfg.knockback, stun: cfg.stun, x: q.x, y: q.y, nocrit: true, fin: true });
          if (p.dash !== d || !p.alive) return;
        }
      } else {
        // 超速：撞擊判定
        let hit = null, hd = 1e9;
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
          const dd = this.distTo(q, p.x, p.y);
          if (dd <= cfg.hitRadius && dd < hd && this.losTo(p.x, p.y, q)) { hd = dd; hit = q; }
        }
        if (hit) {
          p.dash = null;                                 // 先關掉判定：一次衝刺只會造成一次傷害
          this.damage(hit, p, d.chr ? cfg.damage : FIST_SKILL_BASE * cfg.damageMult, {
            kind: 'skill', w: d.chr ? charW(d.slot) : cfg.w, dir: d.ang, kb: cfg.knockback, stun: cfg.stun, x: hit.x, y: hit.y, nocrit: true, fin: true
          });
          if (cfg.topple && hit.alive && now < hit.stunUntil) hit.topUntil = hit.stunUntil;      // V0.17：撲倒（倒在地上，和暈眩一樣久）
          p.lockUntil = now + cfg.recover;
          if (d.chr) this.dashDone(p, d, now);
          this.events.push(d.chr ? ['cs', p.id, 2, 1, d.slot, uidOf(cfg, d.slot)] : ['fs', p.id, cfg.code, 2, hit.id, 0]);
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
    if (d.chr) this.dashDone(p, d, this.time);
    this.events.push(d.chr ? ['cs', p.id, 2, d.n || 0, d.slot, uidOf(d.cfg, d.slot)] : ['fs', p.id, d.cfg.code, 2, target || 0, 0, d.n || 0]);
  }

  /*
   * 角色技能的衝刺衝完了（V0.9.2，技能的 again）：還有次數就開一段可以再衝的時間（p.rd），這段時間再按一次那一格不用等冷卻；
   * 再衝的那一次衝完，還有次數就再開一段，沒有就結束。冷卻在每一次衝出去的那一刻重新算（startCharSkill）。
   */
  dashDone(p, d, now) {
    const k = d.cfg;
    if (!(k.again > 0) || !p.alive) return;
    if (p.rd && p.rd.k === k) { if (p.rd.left > 0) p.rd.until = now + k.againWindow; else p.rd = null; }
    else p.rd = { k, slot: d.slot, uid: uidOf(k, d.slot), left: k.again, until: now + k.againWindow };
  }

  // ------------------------------------------------------------------ 角色自己的技能（V0.4 加入；V0.7 起放在 Q / E / C；資料在 shared/characters.js）
  /*
   * 每個技能各自的冷卻（p.ccd[技能的 uid]，換武器不影響）。效果（kind）都由資料決定數字，這裡只有通用的執行方式，所以新增角色不用改這個檔案。
   * 事件：['cs', 玩家, 階段, 數字, 第幾格（0 = Q、1 = E、2 = C）, 技能的 uid（固定的技能 = 格子編號；跟著武器的技能從 3 開始，V0.7.1）]
   *   階段 1 = 發動（數字：heal 是回復量、blast 是打中幾人，其他是 0）
   *   階段 2 = 結束（dash 衝完，數字是撞到幾人；buff 時間到）
   *   階段 0 = 按了但沒發動（例如滿血按回復），不進冷卻
   *   階段 3 = 開始按住瞄準（collapse）、階段 4 = 取消瞄準（數字 1 = 自己按右鍵，0 = 被打斷）
   *   bloodnight：階段 1 的數字是持續秒數、階段 2 的數字是一共扣了幾次血、階段 0 的數字是還差幾層
   *   hurl：階段 5 = 開始蓄力（數字是蓄力秒數）、階段 1 = 擲出去、階段 4 = 蓄力取消或被打斷；武器飛行的過程另外有 'hl' 事件（見 throwSpear）
   *   empower（V0.7.1）：階段 1 的數字是持續秒數、階段 2 = 時間到
   *   transfuse（V0.7.1）：階段 1 的數字是回復量、第 7 個數字是消耗了幾層；階段 0 的數字是還差幾層
   *   frenzy（V0.7.1）：階段 1 的數字是持續秒數、階段 2 = 時間到（數字是進入第幾項減益，0 = 沒有）
   *   gnaw（V0.7.2）：階段 1 的數字是抓到誰、階段 7 = 咬一口回血（數字是回了多少）、
   *                   階段 2 = 結束（數字是咬了幾口，第 7、8 個是被抓的人、原因：見 endGrab）、
   *                   階段 6 = 沒抓到（數字是被誰的盾擋下，0 = 沒人；進短冷卻）、階段 0 的數字是還要再吃幾個人
   *   onslaught（V0.7.2）：階段 1 的數字是持續秒數、階段 2 = 結束（數字 0 = 時間到、1 = 死亡；這時才開始冷卻）
   * 「坍縮」另外有以位置為準的事件，離得遠但看得到那個位置的人也收得到：
   *   ['cx', 1 = 開始坍縮, x, y, 半徑, 幾秒後結算, 施放者]、['cx', 2 = 結算, x, y, 半徑, 打中幾人, 施放者]
   */
  /*
   * 第 slot 格剛按下：回傳 true = 這次按鍵已經處理掉了（發動了，或確定發動不了）；
   * false = 還在冷卻中，按鍵先留著（技能緩衝時間內冷卻好了就會發動）。
   */
  startCharSkill(p, slot, k, now) {
    const u = uidOf(k, slot);
    const again = !!p.rd && p.rd.k === k && now < p.rd.until;      // 衝刺之後還可以再衝一次（V0.9.2）：不用等冷卻
    if (now < p.ccd[cdKey(k, slot)] && !again) return false;       // 冷卻由伺服器計時（跟著技能走：換武器不會重置，也不會互相影響；共用冷卻的兩招看同一格）
    const ev = (ph, n) => { const e = ['cs', p.id, ph, n, slot, u]; this.events.push(e); return e; };
    p.kPressT[slot] = -1;
    if (this.casino) this.casino.skill(p, k);            // V0.56：會傷人、控制人的技能算犯規
    if (p.chr.pact && !this.pactOpen(p)) { this.events.push(['pct', p.id, 0, 0, 0]); return true; }      // V0.16：契約還沒解除，主動技能鎖著
    if (Skin.SKIN_KINDS[k.kind]) return this.startSkinSkill(p, slot, k, now, ev);      // 皮行者的學舌、撕皮（V0.17，server/skinwalker.js）
    if (this.boundMove(p, k.kind)) return true;          // V0.27：被絲線束縛，不能衝刺、瞬移（不進冷卻）
    if (p.wr) this.exposeSkin(p, 1);                     // V0.17：偽裝中放其他技能（四足奔行）就露餡
    if (Priest.PRIEST_KINDS[k.kind]) return this.startPriest(p, slot, k, now, ev);      // 神父的三種技能（V0.36，server/priest.js）
    if (Goliath.GO_KINDS[k.kind]) return this.startGoliath(p, slot, k, now, ev);      // 歌利亞的兩種技能（V0.45，server/goliath.js）
    if (Maestro.MAE_KINDS[k.kind]) return this.startMovement(p, slot, k, now, ev);      // 樂團指揮的三個樂章（V0.47，server/maestro.js）
    if (Moth.MOTH_KINDS[k.kind]) return this.startMoth(p, slot, k, now, ev);      // 女妖的三種技能（V0.51，server/banshee.js）
    if (Rose.ROSE_KINDS[k.kind]) return this.startRose(p, slot, k, now, ev);      // 快樂玫瑰的三種技能（V0.62，server/rose.js）
    if (Hound.HOUND_KINDS[k.kind]) return this.startHound(p, slot, k, now, ev);      // 獵犬的三種技能（V0.64，server/hound.js）
    if (Dc.DC_KINDS[k.kind]) return this.startDc(p, slot, k, now, ev);      // 傷害控制的兩種技能（V0.71，server/minilove.js）
    if (Ruyi.RUYI_KINDS[k.kind]) return this.startRuyi(p, slot, k, now, ev);      // 如意的兩種技能（V0.68，server/ruyi.js）
    if (Imp.IMP_KINDS[k.kind]) return this.startImp(p, slot, k, now, ev);      // 禁軍的三種技能（V0.67，server/imperial.js）
    if (Lunar.LUNAR_KINDS[k.kind]) return this.startLunar(p, slot, k, now, ev);      // 月面騎士的三種技能（V0.66，server/lunar.js）
    if (Phantom.PH_KINDS[k.kind]) return this.startPhantom(p, slot, k, now, ev);      // 魅影的三種技能（V0.43，server/phantom.js）
    if (Fate.FATE_KINDS[k.kind]) return this.startFate(p, slot, k, now, ev); // 福爾圖娜的三種技能（V0.33，server/fortuna.js）
    if (Miko.MIKO_KINDS[k.kind]) return this.startMiko(p, slot, k, now, ev); // 巫女的六種技能（V0.27，server/miko.js）
    if (Yule.YULE_KINDS[k.kind]) return this.startYule(p, slot, k, now, ev); // 聖誕魔人的三種技能（V0.21，server/yulefiend.js）
    if (Hex.HEX_KINDS[k.kind]) return this.startHex(p, slot, k, now, ev);    // 魔彈射手的三種技能（V0.16，server/marksman.js）
    if (LICH_KINDS[k.kind]) return this.startLich(p, slot, k, now, ev);      // 巫妖的六種技能（V0.8）
    if (CARRION_KINDS[k.kind]) return this.startCarrion(p, slot, k, now, ev);  // 食腐者之王的侵蝕風暴、即死年（V0.9.1）
    if (k.kind === 'rite') return this.startRite(p, slot, k, now, ev);       //              莊嚴儀式：先蓄力
    if (k.kind === 'assault') return this.startAssault(p, slot, k, now, ev); // 狼之時刻的暗黑強襲（V0.9.2）：找不到目標就不發動、不進冷卻
    if (Monarch.MONARCH_KINDS[k.kind]) return this.startMonarch(p, slot, k, now, ev);      // 血宴君王的五種技能（V0.9.4，server/monarch.js）
    if (Brand.BRAND_KINDS[k.kind]) return this.startBrand(p, slot, k, now, ev);  // 品牌經理的四種技能（V0.9.5，server/brandmgr.js）
    if (k.kind === 'heal' && p.hp >= p.maxHp) { ev(0, 0); return true; }
    if (k.kind === 'bloodnight' && (!p.bf || p.bf.n < k.cost)) { ev(0, k.cost - (p.bf ? p.bf.n : 0)); return true; }   // 層數不夠就不發動、不進冷卻
    if (k.kind === 'transfuse' && (!p.bf || p.bf.n < k.minCost)) { ev(0, k.minCost - (p.bf ? p.bf.n : 0)); return true; }
    if (k.kind === 'hurl' && p.thrown) return true;      // 武器還沒飛回來
    if (k.kind === 'gnaw') {                             // 啃食（V0.7.2）：「無止境的飢餓」等級不夠就不發動、不進冷卻（數字 = 還要再吃幾個人）
      if (p.hl < k.level) { ev(0, this.hungerNeed(p, k.level)); return true; }
      this.startGnaw(p, slot, k, now);
      return true;
    }
    if (k.kind === 'hurl') {                             // 毀滅之戟：先蓄力，時間到自動擲出去、那時候才進冷卻
      p.hw = { t0: now, slot, k }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      if (p.invulnUntil > now) p.invulnUntil = now;
      ev(5, r2(k.charge));
      return true;
    }
    if (k.hold) {                                        // 按住瞄準型：先進瞄準狀態，放開才施放、才進冷卻
      p.chold = { t0: now, slot, k }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
      ev(3, 0);
      return true;
    }
    if (p.ride && !k.mounted) this.dismount(p, now, 2);  // V0.11：騎乘中放的不是「騎著放」的技能——先下馬
    if (k.kind === 'behead') return this.startBehead(p, slot, k, now, ev);      // 連斬（V0.11，server/dullahan.js）
    if (Lure.LURE_KINDS[k.kind]) return this.startLure(p, slot, k, now, ev);    // 魅魔的六種技能（V0.12，server/succubus.js）
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;        // 一出招就失去重生無敵
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    if (k.kind === 'dash') {
      p.reloadEnd = 0; p.blocking = false; p.swing = null;
      p.dash = { id: 'char', cfg: k, ang: p.aim, left: k.distance, power: 1, hit: k.pierce ? new Set() : null, n: 0, chr: true, slot };
      p.kvx = 0; p.kvy = 0; p.moving = true; p.sprinting = false;
      if (again) { p.rd.left--; p.rd.until = Infinity; }   // 再衝的那一次（V0.9.2）：衝完才知道還能不能再衝（dashDone）
      else p.rd = null;
      ev(1, again ? 1 : 0);                              // 數字 1 = 這是再衝的那一次
    } else if (k.kind === 'heal') {
      const room = p.maxHp - p.hp, amount = Math.min(room, Math.round(k.amount));
      if (k.over > 0) p.regen = { left: Math.round(k.amount), rate: k.amount / k.over, acc: 0, until: now + k.over, slot: slot, uid: u };
      else p.hp += amount;
      ev(1, k.over > 0 ? Math.round(k.amount) : amount);
    } else if (k.kind === 'buff') {
      p.buff = { until: now + k.duration, moveMult: k.moveMult, taken: k.damageTaken, dealt: k.damageDealt, slot, uid: u };
      ev(1, 0);
    } else if (k.kind === 'empower') {                   // 猩紅之爪：一段時間內強化那一把武器（效果在近戰揮擊判定、empowerHit）
      p.emp = { until: now + k.duration, k, slot, uid: u };
      ev(1, r2(k.duration));
    } else if (k.kind === 'transfuse') {                 // 體液循環：消耗一部分層數回復生命，並重置「沒造成傷害」的計時
      const b = p.bf, cost = Math.min(b.n, Math.max(k.minCost, Math.ceil(b.n * k.costFrac - EPS)));
      b.n -= cost;
      b.last = now; b.stage = 0; b.force = 0; b.dec = 0; b.dr = 0;    // 當作剛造成過傷害：減益清除，掉階與飢餓都重新計時（層數不會因此增加）
      this.syncFeast(p);                                 // 層數少了，增益可能跟著掉（生命上限先算好，回復量照新的上限）
      const heal = Math.max(0, Math.min(p.maxHp - p.hp, Math.round(k.heal + k.healPer * cost)));
      p.hp += heal;
      ev(1, heal).push(cost);
    } else if (k.kind === 'frenzy') {                    // 飢餓狂暴：一段時間內槍的射速、獲得的層數變多，結束後進入減益（endFrenzy）
      p.frz = { until: now + k.duration, k, slot, uid: u };
      ev(1, r2(k.duration));
    } else if (k.kind === 'diffuse') {                   // 血液擴散（V0.8.1）：射出一團濃血（飛行、炸開、血霧在 updateGlobs / updateMists）
      p.reloadEnd = 0; p.blocking = false;
      if (p.focus) this.endFocus(p, 0);
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      ev(1, 0);
      this.launchGlob(p, k, now, slot);
    } else if (k.kind === 'onslaught') {                 // 超速進擊（V0.7.2）：自動舉盾、加速、攻擊鍵改成盾擊；時間到才開始冷卻（endOnslaught）
      p.ccd[cdKey(k, slot)] = now + k.duration + k.cooldown;
      p.od = { until: now + k.duration, k, slot, uid: u };
      p.reloadEnd = 0; p.swing = null; p.bashAt = now;
      if (p.focus) this.endFocus(p, 0);
      ev(1, r2(k.duration));
    } else if (k.kind === 'bloodnight') {
      p.bf.n -= k.cost; this.syncFeast(p);               // 消耗層數（門檻型的增益可能跟著消失）
      if (p.focus) this.endFocus(p, 0);
      p.swing = null;
      p.bn = { until: now + k.duration, next: now + k.tick, acc: 0, n: 0, slot, k };
      ev(1, r2(k.duration));
    } else if (k.kind === 'blast') {
      const e = ev(1, 0), map = this.map;
      p.lockUntil = Math.max(p.lockUntil, now + CFG.ACT_LOCK);
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const d = this.distTo(q, p.x, p.y);
        if (d > k.radius + CFG.PLAYER_R || !this.losTo(p.x, p.y, q)) continue;   // 牆與掩體擋得住
        e[3]++;
        this.damage(q, p, k.damage, {
          kind: 'skill', w: charW(slot), dir: d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : p.aim,
          kb: k.knockback, stun: k.stun, x: q.x, y: q.y, nocrit: true, fin: true
        });
        if (!p.alive) return true;
      }
      this.aoeShades(p, p.x, p.y, k.radius, k.damage, true);
    } else if (k.kind === 'intimidate') {                // 恐嚇（V0.9.2）：震懾周圍的敵人，一段時間內不能使用技能（不造成傷害）
      const e = ev(1, 0), map = this.map;
      p.reloadEnd = 0;
      if (p.focus) this.endFocus(p, 0);
      if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || this.ally(p, q) || now < q.invulnUntil || now < q.wuUntil) continue;      // 無敵中、滯空中的人不受影響
        const d = this.distTo(q, p.x, p.y);
        if (d > k.radius + CFG.PLAYER_R || (k.walls && !this.losTo(p.x, p.y, q))) continue;
        e[3]++;
        this.applyMute(q, p, k.duration, now);
      }
    }
    return true;
  }

  // 按住瞄準中：放開那一格的鍵（或按太久）就施放；按右鍵取消；被打暈、被抓住、技能不見了就中斷
  updateCharHold(p, now, stunned) {
    const h = p.chold, k = h.k;
    if (this.cOf(p)[h.slot] !== k || stunned) { this.cancelCharHold(p, now, false); return; }
    if (p.altPressT >= h.t0) { p.altPressT = -1; this.cancelCharHold(p, now, true); return; }
    if ((p.bits & SLOT_BITS[h.slot]) && now - h.t0 < k.maxHold) return;
    p.chold = null; p.kPressT[h.slot] = -1;
    p.ccd[cdKey(k, h.slot)] = now + k.cooldown;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.events.push(['cs', p.id, 1, 0, h.slot, uidOf(k, h.slot)]);
    if (k.kind === 'collapse') this.startCollapse(p, k, now, h.slot);
  }

  cancelCharHold(p, now, byKey) {
    const h = p.chold;
    p.chold = null;
    if (!h) return;
    const u = uidOf(h.k, h.slot), ck = cdKey(h.k, h.slot);
    p.kPressT[h.slot] = -1;
    p.ccd[ck] = Math.max(p.ccd[ck], now + (h.k.cancelCooldown || 0));
    this.events.push(['cs', p.id, 4, byKey ? 1 : 0, h.slot, u]);
  }

  // ------------------------------------------------------------------ 角色技能「投擲」（V0.6，溫迪戈的毀滅之戟；數字都在 shared/characters.js）
  // 蓄力中：方向跟著準心（不鎖定），時間到自動擲出去；按右鍵取消；被打暈、被抓住就中斷
  updateHurlWind(p, now, stunned) {
    const h = p.hw, k = h.k;
    if (this.cOf(p)[h.slot] !== k || stunned) { this.cancelHurl(p, now, false); return; }
    if (p.altPressT >= h.t0) { p.altPressT = -1; this.cancelHurl(p, now, true); return; }
    if (now - h.t0 < k.charge - EPS) return;
    p.hw = null; p.kPressT[h.slot] = -1;
    p.ccd[cdKey(k, h.slot)] = now + k.cooldown;
    p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    if (k.kind === 'rite') { this.raiseAltar(p, h, now); return; }      // 莊嚴儀式（V0.9.1）：祭壇立起來（事件在 raiseAltar 裡）
    if (Lure.LURE_KINDS[k.kind]) { this.lureRelease(p, h, now); return; }      // 粉紅慾望（V0.12）：香霧散出來
    if (CHARS.windKinds[k.kind]) { this.releaseWind(p, h, now); return; }      // 傾杯成河、苛政、環列儀仗（V0.9.4）：開始持續施放
    this.events.push(['cs', p.id, 1, 0, h.slot, uidOf(k, h.slot)]);
    this.throwSpear(p, k, now, h.slot);
  }

  cancelHurl(p, now, byKey) {
    const h = p.hw;
    p.hw = null;
    if (!h) return;
    const u = uidOf(h.k, h.slot), ck = cdKey(h.k, h.slot);
    p.kPressT[h.slot] = -1;
    p.ccd[ck] = Math.max(p.ccd[ck], now + (h.k.cancelCooldown || 0));
    this.events.push(['cs', p.id, 4, byKey ? 1 : 0, h.slot, u]);
  }

  /*
   * 擲出去：落點是準心的位置（離自己 minRange ~ range），牆與掩體會提早擋下來。落點在擲出去的當下就決定了（牆不會動），
   * 所以瀏覽器可以照事件自己把飛行畫得很順。一把飛出去的武器（this.spears 的一筆）：
   *   ph 1 飛過去（left = 還要飛多遠）→ 2 插在地上（until 到了就飛回去）→ 3 飛回主人手上（追著主人現在的位置、穿牆）
   *   hit 這一趟打過誰（去程、回程各算一次）、fz 落地留下的那片寒氣
   * 事件 ['hl', 主人, 階段, x, y, ...]：
   *   1 擲出（x, y = 起點，後面是落點 x、y、飛行秒數）   2 落地（後面是衝擊打中幾人、衝擊半徑）
   *   1、2、3、4 的最後一個（V0.61）：1 = 黑紅色的特效（飢餓第 4 級）
   *   3 開始飛回（x, y = 插著的位置）                    4 回到手上        5 主人死了或離開，武器消失
   */
  // 「無止境的飢餓」（V0.7.2）的等級可以讓最遠距離、衝擊變大：擲出去的當下決定（s.v = CHARS.hurlStats，飛回來的那一下也照它）
  throwSpear(p, k, now, slot) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const v = CHARS.hurlStats(k, p.hg), range = v.range;
    const want = p.aimD > 0 ? p.aimD : range;                       // 沒有送準心距離的客戶端（電腦對手）：飛到最遠
    let len = Math.max(k.minRange, Math.min(range, want));
    const hit = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
    if (hit) len = Math.max(0, Math.hypot(hit.x - p.x, hit.y - p.y) - 3);
    const x1 = Math.max(1, Math.min(map.PW - 1, p.x + ux * len)), y1 = Math.max(1, Math.min(map.PH - 1, p.y + uy * len));
    const id = this.nextSpear++;
    if (this.nextSpear > 60000) this.nextSpear = 1;
    p.thrown = true; p.swing = null; p.blocking = false;
    this.spears.push({ id, o: p.id, osid: p.sid, k, v, w: charW(slot), x: p.x, y: p.y, ux, uy, ang: p.aim, left: len, ph: 1, hit: new Set(), until: 0, t3: 0, fz: null });
    this.events.push(['hl', p.id, 1, r1(p.x), r1(p.y), r1(x1), r1(y1), r2(len / k.speed), v.ruin ? 1 : 0]);
  }

  // 武器掃過的這一小段有沒有打到人：每人一趟只算一次，滯空中的人打不到
  spearHits(s, own, dmg, kb, final) {
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air || s.hit.has(q.id) || this.ally(own, q)) continue;
      if (this.distTo(q, s.x, s.y) > s.k.hitRadius) continue;
      s.hit.add(q.id);
      this.damage(q, own, dmg, { kind: 'skill', w: s.w, dir: s.ang, kb, stun: 0, x: q.x, y: q.y, nocrit: true, fin: true, nobonus: !!final, proj: true });      // final（V0.61）：不再加「每次攻擊多幾點」
    }
    for (const q of this.players.values()) {              // 路上別人的陰影（V0.8）：一樣每趟一次
      const sh = q.sh;
      if (!sh || !sh.up || q === own || !q.alive || s.hit.has('s' + q.id) || this.ally(own, q)) continue;
      if (Math.hypot(sh.x - s.x, sh.y - s.y) > s.k.hitRadius) continue;
      s.hit.add('s' + q.id);
      this.hitShade(q, own, dmg);
    }
  }

  // 去程打一下多痛：百步穿楊（V0.68.1）飛得越遠越痛，其他的固定
  spearDmg(s) { const v = s.v; return v.far > 0 ? v.near + (v.far - v.near) * Math.min(1, (s.flown || 0) / v.range) : v.damage; }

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
        const mg = this.pullAt(s.o, s.osid, s.x, s.y);      // V0.67（禁軍）：轉向盾面，打在盾上就落在那裡
        if (mg) {
          if (!s.pulled) { s.pulled = true; s.hit.add(mg.q.id); this.events.push(['hl', s.o, 1, r1(s.x), r1(s.y), r1(mg.x), r1(mg.y), r2(Math.max(0.03, mg.d / k.speed)), s.v.ruin ? 1 : 0, 1]); }
          s.ux = Math.cos(mg.ang); s.uy = Math.sin(mg.ang); s.ang = mg.ang; s.left = mg.d;
          if (mg.d <= k.speed * DT) { s.x = mg.x; s.y = mg.y; this.damage(mg.q, own, this.spearDmg(s), { kind: 'skill', w: s.w, dir: s.ang, kb: k.knockback, stun: 0, x: mg.x, y: mg.y, nocrit: true, fin: true, nobonus: !!s.v.final, proj: true, drawn: true }); this.landSpear(s, own, now); ss[keep++] = s; continue; }
        }
        let move = Math.min(k.speed * DT, s.left);
        while (move > 0.001) {
          const st = Math.min(DASH_STEP, move);
          const wb = this.wards.length ? this.wardBlock(s.o, s.osid, s.x, s.y, s.x + s.ux * st, s.y + s.uy * st) : null;      // V0.27：撞在敵方的結界上就落在那裡
          if (wb) { this.hitWard(wb.w, s.v.damage, wb.x, wb.y); s.left = 0; break; }
          s.x += s.ux * st; s.y += s.uy * st; move -= st; s.left -= st; s.flown = (s.flown || 0) + st;
          this.spearHits(s, own, this.spearDmg(s), k.knockback, s.v.final);
          if (this.lamp && !s.hit.has('lamp') && this.lampPass(s.x, s.y, s.x, s.y)) { s.hit.add('lamp'); this.lampHit(s.o, s.osid, s.v.damage); }      // V0.54
        }
        if (s.left <= 0.001) this.landSpear(s, own, now);
      } else if (s.ph === 2) {
        if (now >= s.until - EPS) {
          s.ph = 3; s.t3 = now; s.hit = new Set();
          if (s.fz) { s.fz.stuck = 0; this.fxVer++; }
          this.events.push(['hl', s.o, 3, Math.round(s.x), Math.round(s.y), s.v.ruin ? 1 : 0]);
        }
      } else {
        let move = k.returnSpeed * DT, caught = now - s.t3 > 4;      // 保險：飛太久（主人一直跑）就直接回到手上
        while (move > 0.001 && !caught) {
          const dx = own.x - s.x, dy = own.y - s.y, d = Math.hypot(dx, dy);
          if (d <= 8) { caught = true; break; }
          const st = Math.min(DASH_STEP, move, d);
          s.ang = Math.atan2(dy, dx); s.x += dx / d * st; s.y += dy / d * st; move -= st;
          if (k.returnDamage > 0) this.spearHits(s, own, s.v.returnDamage, 0);
          if (this.lamp && k.returnDamage > 0 && !s.hit.has('lamp') && this.lampPass(s.x, s.y, s.x, s.y)) { s.hit.add('lamp'); this.lampHit(s.o, s.osid, s.v.returnDamage); }
        }
        if (caught) {
          own.thrown = false;
          this.events.push(['hl', s.o, 4, Math.round(own.x), Math.round(own.y), s.v.ruin ? 1 : 0]);
          continue;
        }
      }
      ss[keep++] = s;
    }
    ss.length = keep;
  }

  // 落地：爆開一圈衝擊（牆擋得住），原地留下一片寒氣，武器插在這裡 stay 秒
  landSpear(s, own, now) {
    const k = s.k, v = s.v, map = this.map;
    s.ph = 2; s.until = now + k.stay; s.left = 0;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
      const qn = this.closest(q, s.x, s.y), dx = qn.x - s.x, dy = qn.y - s.y, d = Math.hypot(dx, dy);
      if (d > v.blastRadius + CFG.PLAYER_R || !this.losTo(s.x, s.y, q)) continue;
      n++;
      this.damage(q, own, v.blastDamage, {
        kind: 'skill', w: s.w, dir: d > 0.5 ? Math.atan2(dy, dx) : s.ang, kb: k.blastKnockback, stun: k.blastStun, x: q.x, y: q.y, nocrit: true, fin: true
      });
    }
    this.aoeShades(own, s.x, s.y, v.blastRadius, v.blastDamage, true);
    if (k.frostTime > 0 && k.frostRadius > 0) {
      s.fz = { x: Math.round(s.x), y: Math.round(s.y), r: v.frostRadius, until: now + k.frostTime, slow: k.frostSlow, o: s.o, osid: s.osid, stuck: 1, ang: s.ang, ruin: v.ruin ? 1 : 0 };
      this.frosts.push(s.fz);
      this.fxVer++;
    }
    this.events.push(['hl', s.o, 2, Math.round(s.x), Math.round(s.y), n, Math.round(v.blastRadius), v.ruin ? 1 : 0]);
  }

  // 寒氣：每個 tick 看誰站在別人的寒氣裡（留下寒氣的人自己不受影響），記下移動速度倍率；下一個 tick 的移動就會變慢
  // V0.8.1：血液擴散的血霧（this.mists）也一起算，同時站在好幾片裡只算最慢的那一片
  updateFrosts(now) {
    const fs = this.frosts, ms = this.mists;
    if (!fs.length && !ms.length && !this.anyChill) return;
    for (let i = fs.length - 1; i >= 0; i--) if (now >= fs[i].until - EPS) { fs.splice(i, 1); this.fxVer++; }
    let any = false;
    for (const q of this.players.values()) {
      let m = 1;
      if (q.alive && !q.gone && !q.air) {
        for (const f of fs) {
          if ((f.o === q.id && f.osid === q.sid) || this.allyOwner(f.o, f.osid, q)) continue;
          const qn = this.closest(q, f.x, f.y), dx = qn.x - f.x, dy = qn.y - f.y;
          if (dx * dx + dy * dy <= (f.r + CFG.PLAYER_R) * (f.r + CFG.PLAYER_R)) m = Math.min(m, 1 - f.slow);
        }
        for (const f of ms) {
          if ((f.o === q.id && f.osid === q.sid) || 1 - f.slow >= m || this.allyOwner(f.o, f.osid, q)) continue;
          const qn = this.closest(q, f.x, f.y), dx = qn.x - f.x, dy = qn.y - f.y;
          if (dx * dx + dy * dy <= (f.r + CFG.PLAYER_R) * (f.r + CFG.PLAYER_R) && (!f.walls || this.losTo(f.x, f.y, q))) m = 1 - f.slow;
        }
      }
      q.chill = m;
      if (m < 1) any = true;
    }
    this.anyChill = any;
  }

  // 坍縮：圓心在瞄準方向上、離自己 min(準心距離, range) 的地方（不管中間有沒有牆）。放出去後 delay 秒才結算。
  startCollapse(p, k, now, slot) {
    const map = this.map, d = Math.max(0, Math.min(k.range, p.aimD || 0));
    const x = Math.max(0, Math.min(map.PW, p.x + Math.cos(p.aim) * d)), y = Math.max(0, Math.min(map.PH, p.y + Math.sin(p.aim) * d));
    this.collapses.push({ x, y, r: k.radius, at: now + k.delay, o: p.id, osid: p.sid, k, w: charW(slot) });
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
        if (!q.alive || q === a || q.air || this.allyOwner(c.o, c.osid, q)) continue;              // 滯空中的人打不到
        const qn = this.closest(q, c.x, c.y), dx = qn.x - c.x, dy = qn.y - c.y, d = Math.hypot(dx, dy);
        if (d > c.r + CFG.PLAYER_R) continue;
        if (k.walls && !this.losTo(c.x, c.y, q)) continue;
        n++;
        this.damage(q, a, q.maxHp * k.hpFrac, {
          kind: 'skill', w: c.w, dir: d > 0.5 ? Math.atan2(-dy, -dx) : 0, kb: k.pull * Math.min(1, d / Math.max(1, c.r)), stun: 0,
          x: q.x, y: q.y, nocrit: true, fin: true, pure: !!k.pure, pierce: true
        });
      }
      this.aoeShades(a, c.x, c.y, c.r, 9999, !!k.walls);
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
            if (!q.alive || q === a || q.air || this.allyOwner(f.o, f.osid, q)) continue;
            const qn = this.closest(q, f.x, f.y), dx = qn.x - f.x, dy = qn.y - f.y, d = Math.hypot(dx, dy);
            if (d > f.r + CFG.PLAYER_R) continue;
            this.damage(q, a, dmg, { kind: 'skill', w: FOG_W, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, pierce: true });
          }
        }
      }
      if (now >= f.until - EPS) { fs.splice(i, 1); this.fxVer++; }
    }
  }

  // 強化到期、持續回復、強化武器到期、飢餓狂暴到期：每個 tick 算一次（被壓制、滯空時也照算）
  tickChar(p, now) {
    if (p.buff && now >= p.buff.until) { this.events.push(['cs', p.id, 2, 0, p.buff.slot, p.buff.uid]); p.buff = null; }
    if (p.emp && now >= p.emp.until - EPS) { this.events.push(['cs', p.id, 2, 0, p.emp.slot, p.emp.uid]); p.emp = null; }
    if (p.frz && now >= p.frz.until - EPS) this.endFrenzy(p, now);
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

  // 飢餓狂暴結束：立刻進入被動的第 after 項減益（就算還有增益也一樣）。之後照被動的規則：再造成傷害就清除，沒造成傷害就照 starve 往下算
  endFrenzy(p, now) {
    const f = p.frz, b = p.bf, n = b && f.k.after > 0 ? f.k.after : 0;
    p.frz = null;
    if (n) { b.force = Math.max(b.force || 0, n); b.stage = this.feastStage(b, now); this.syncFeast(p); }
    this.events.push(['cs', p.id, 2, n, f.slot, f.uid]);
  }

  // ------------------------------------------------------------------ 角色技能「強化武器」的命中效果與流血（V0.7.1，吸血鬼的猩紅之爪；數字在 shared/characters.js）
  // 強化過的那一下真的打到人：多得被動的層數（飢餓狂暴中一樣加倍）、讓對方流血
  empowerHit(p, q, k, now) {
    if (k.feastBonus > 0 && p.bf && p.alive) this.feastAdd(p, k.feastBonus);
    if (q.alive && k.bleedDps > 0 && k.bleedTime > 0) this.applyBleed(q, p, k, now);
  }

  /*
   * 讓 v 流血：每個來源一筆 { a: 施放者編號, sid, until, next, dps, tick, acc }。同一個人再打中只會重新計時，不會疊加。
   * 流血是固定傷害（不受護甲、盾、模式倍率影響）、不暴擊、不造成硬直、不算連擊；施放的人死了也照樣流完（離開房間就停）。
   */
  applyBleed(v, a, k, now) {
    if (!v.bleeds) v.bleeds = [];
    const b = v.bleeds.find(x => x.a === a.id && x.sid === a.sid);
    const n = k.bleedStack > 0 ? Math.min(k.bleedStack, (b ? b.n || 1 : 0) + 1) : 1;      // V0.71：會疊層的流血（匕首）——每次命中加一層、全部重新計時
    if (b) { b.until = now + k.bleedTime; b.dps = k.bleedDps * n; b.tick = k.bleedTick; b.n = n; }
    else v.bleeds.push({ a: a.id, sid: a.sid, until: now + k.bleedTime, next: now + k.bleedTick, dps: k.bleedDps * n, tick: k.bleedTick, acc: 0, n });
  }

  tickBleed(p, now) {
    const bs = p.bleeds;
    for (let i = 0; i < bs.length; i++) {
      const b = bs[i], q = this.byId.get(b.a), a = q && q.sid === b.sid ? q : null;
      if (!a) { bs.splice(i--, 1); continue; }           // 施放的人離開房間了
      if (now >= b.next - EPS) {
        b.next += b.tick; b.acc += b.dps * b.tick;
        const dmg = Math.floor(b.acc + EPS);
        b.acc -= dmg;
        if (dmg > 0) {
          const dx = p.x - a.x, dy = p.y - a.y;
          this.damage(p, a, dmg, {
            kind: 'skill', w: BLEED_W, dir: dx * dx + dy * dy > 0.25 ? Math.atan2(dy, dx) : p.aim, kb: 0, stun: 0, x: p.x, y: p.y,
            nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true
          });
          if (!p.alive) return;
        }
      }
      if (now >= b.until - EPS) bs.splice(i--, 1);
    }
    if (!bs.length) p.bleeds = null;
  }

  // ------------------------------------------------------------------ 角色被動「食人巫術」（V0.6，溫迪戈；數字在 shared/characters.js 的 devour）
  /*
   * a 殺了 v：把對方吃掉。回復「生命上限 × heal」，花 time 秒回完（這段時間就是進食的動作；中途被打死就沒了）。
   * V0.7.2：吃掉的人數（a.dk，死亡後歸零）同時是「無止境的飢餓」的進度：到了門檻就升級，
   * 這一級的效果先套上（生命上限、恢復比例），回復量照新的上限與比例算。
   * 事件 ['eat', 擊殺者, 被吃的人, 回復量, 屍體 x, y, 這一次升到第幾級（0 = 沒升級）, 這一條命吃掉第幾個人]
   */
  devourKill(a, v, now) {
    const dv = a.chr.devour, H = a.chr.hunger;
    a.dk++;
    let up = 0;
    if (H) {
      const lv = CHARS.hungerLevel(H, a.dk);
      if (lv > a.hl) {
        const old = a.hg;
        a.hl = lv; a.hg = CHARS.hungerMods(H, lv); up = lv;
        a.maxHp = Math.max(1, a.maxHp + a.hg.hpAdd - old.hpAdd);
        if (a.hp > a.maxHp) a.hp = a.maxHp;
        if (a.hg.regen + a.hg.calmRegen > 0 && !(old.regen + old.calmRegen > 0)) a.hgT = now + H.regenTick;     // 剛拿到自動恢復：從現在開始算
      }
    }
    const amount = Math.round(a.maxHp * Math.max(dv.heal, a.hg.heal));
    if (dv.time > 0) {
      const left = amount + (a.eat ? a.eat.left : 0);      // 還沒吃完又殺一個：兩份一起吃，重新算時間
      a.eat = { left, rate: left / dv.time, acc: a.eat ? a.eat.acc : 0, until: now + dv.time };
    } else a.hp = Math.min(a.maxHp, a.hp + amount);
    this.events.push(['eat', a.id, v.id, amount, Math.round(v.x), Math.round(v.y), up, a.dk]);
  }

  // 「無止境的飢餓」還要再吃幾個人才到第 level 級（至少 1）
  hungerNeed(p, level) {
    const t = p.chr.hunger && p.chr.hunger.tiers[level - 1];
    return t ? Math.max(1, t.at - p.dk) : 1;
  }

  // 「無止境的飢餓」的自動恢復（V0.7.2）：每 regenTick 秒回 regen 點（被壓制、滯空時也照回）
  tickHunger(p, now) {
    if (now < p.hgT - EPS) return;
    p.hgT = now + p.chr.hunger.regenTick;
    const calm = now - Math.max(p.hurtT, p.hitT) >= p.chr.hunger.calm - EPS;      // V0.44：脫戰——這麼久沒有受傷、也沒有打中敵人
    if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + p.hg.regen + (calm ? p.hg.calmRegen : 0));
  }

  // 超速進擊結束（reason 0 = 時間到、1 = 死亡）：這一刻才開始冷卻
  endOnslaught(p, now, reason) {
    const o = p.od;
    if (!o) return;
    p.od = null;
    p.ccd[cdKey(o.k, o.slot)] = now + o.k.cooldown;
    if (!(p.bits & IN.ALT)) p.blocking = false;
    this.events.push(['cs', p.id, 2, reason || 0, o.slot, o.uid]);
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
  //   2 = 專屬武器擲出去了還沒回來、4 = 進食中、第 3~5 位 =「無止境的飢餓」第幾級（V0.7.2；V0.6 的 1 =「殺夠多人生命上限加成」併進這裡，1 不再用）
  //   V0.8（巫妖這一類）：第 6 位 = 現在是第二套技能組、第 7 位 = 陰影還在
  //   V0.9.4：第 19 位 = 被釘住（血之冊封的處決演出；哪一種角色都會有，包括上面那種只送增益減益的）
  //   V0.9.5：第 20 位 = 被釘子釘住（任何角色，連有「血之歡喜」的也是）、第 21~22 位 =「保存神域」幾層、第 23~26 位 = 釘子追擊幾次（CHARS.brandBits）
  //   V0.10.1：第 17 位 = 身上有釘的標記（任何角色）、第 18 位 =「誓約」生效中、第 27~28 位 =「約定之錘」第幾階（CHARS.brandBits2）
  //   V0.11：第 29 位 = 騎在馬上（騎乘中、騎著衝撞中）、第 30 位 = 被破防：暫時不能舉盾（任何角色）（CHARS.riderBits）
  charBits(p) {
    const pin = (p.pin ? CHARS.pinBit : 0) | this.brandBits(p) | this.riderBits(p);      // V0.9.4：被釘住（血之冊封的處決演出）——不分角色，第 19 位；V0.9.5：第 20 ~ 26 位；V0.11：第 29 位騎在馬上、第 30 位被破防（不分角色）
    if (p.bf) return p.bf.mask | pin;
    return pin | (p.thrown ? 2 : 0) | (p.eat ? 4 : 0) | (Math.min(p.hl, CHARS.hungerMax) << CHARS.hungerShift) |
      (p.gi ? 1 << CHARS.setShift : 0) | (p.sh && p.sh.up ? CHARS.shadeBit : 0) | this.monarchBits(p) | (p.war && p.chr.war ? CHARS.warBits(p.war.n) : 0) | (p.tr && p.chr.tears ? CHARS.tearBits(p.tr) : 0);      // V0.9.4：第 0 位溢血護盾、第 8 位不墜王座、第 9~11 位脈搏、第 12~16 位血稅
  }

  // ------------------------------------------------------------------ 角色被動「血之歡喜」與角色技能「永恆血夜」（V0.5，數字都在 shared/characters.js）
  /*
   * 被動的狀態（p.bf）：
   *   P      角色資料裡的 passive
   *   n      目前幾層            acc   還沒湊滿一層的傷害
   *   last   飢餓計時的起點：上次造成傷害的時間（重生時從重生那一刻算起；V0.5.3 起每掉一階也重新算）
   *   stage  目前有幾項減益      mask  目前生效的增益、減益（位元，CHARS.passiveMask）
   *   force  至少要有幾項減益（V0.7.1 飢餓狂暴結束後的「血渴」；有增益時也算），造成傷害或死亡時歸零
   *   keep   到過一次就保留到死亡的增益（位元，V0.8.1「杯中滿溢」；層數掉下來照樣生效，死亡時歸零）
   *   dec / rg / dr  流失層數、自動回復、持續扣血的零頭（吸血的零頭記在玩家身上：p.lz）
   * 事件：['bf', 玩家, 新的狀態, 原本的狀態]（狀態有變才送；附近的人都收得到，畫特效用）。
   *       死亡時整個清掉的那一次多第 5 個數字 1：瀏覽器只更新狀態，不播「增益消失、減益清除」的特效
   */
  newFeast(P) { return { P, n: 0, acc: 0, last: this.time, stage: 0, force: 0, mask: 0, keep: 0, dec: 0, rg: 0, dr: 0 }; }

  // 目前生效的增益裡門檻最高的那一項（沒有就是 null）。門檻是 0 的不算（它永遠在，掉不了）
  feastTop(b) {
    const bs = b.P.buffs;
    for (let i = bs.length - 1; i >= 0; i--) if (bs[i].at > 0 && b.n >= bs[i].at) return bs[i];
    return null;
  }

  // 現在該有幾項減益。有掉階規則（stepDown）的被動：還有增益的時候不會有減益，增益掉光之後才從計時起點開始算。
  // 被強制進入減益（force，飢餓狂暴結束）的期間至少有 force 項
  feastStage(b, now) {
    const P = b.P, f = b.force || 0;
    if (!(P.starve > 0) || (P.stepDown > 0 && this.feastTop(b))) return f;
    return Math.max(f, Math.min(P.debuffs.length, Math.max(0, Math.floor((now - b.last) / P.starve + EPS))));
  }

  /*
   * 照目前的層數和減益項數重新算一次狀態，有變才套用：生命上限（超過的生命直接扣掉）、護甲值倍率、移除護甲。
   * fresh = true：護甲是剛發的（equip 之後），從「沒有任何效果」套起。quiet = true：死亡時的清除（見上面的事件說明）。
   */
  syncFeast(p, fresh, quiet) {
    const b = p.bf, P = b.P, old = b.mask;
    b.keep |= CHARS.passiveKeep(P, b.n);                 // V0.8.1：到過一次就保留到死亡的增益（杯中滿溢）記起來
    const mask = CHARS.passiveMask(P, b.n, b.stage, b.keep);
    if (!fresh && mask === old && p.pm) return;
    const m0 = CHARS.passiveMods(P, fresh ? 0 : old), m1 = CHARS.passiveMods(P, mask);
    b.mask = mask; p.pm = m1;
    if (m0.armorMult !== m1.armorMult) p.armor = Math.round(p.armor / m0.armorMult * m1.armorMult);    // 護甲 +30%：手上的護甲值跟著放大，增益沒了再縮回來
    if (m1.noArmor) p.armor = 0;
    // 硬血甲冑（V0.8.1）：特殊護甲條剛拿到就填滿；上限變小（死亡）就跟著縮
    if (m1.guard > m0.guard) { p.hb = m1.guard; p.hbz = 0; }
    if (p.hb > m1.guard) p.hb = m1.guard;
    p.maxHp = CHARS.passiveMaxHp(P, mask, p.eq.maxHp);
    if (p.hp > p.maxHp) p.hp = p.maxHp;
    if (mask !== old) this.events.push(quiet ? ['bf', p.id, mask, old, 1] : ['bf', p.id, mask, old]);
    // 要增益才能用的武器（V0.8.1 硬血長矛）：那一項沒了（死亡）就換回第一把能用的
    if (p.chr.locks && p.slots && !CHARS.weaponUnlocked(p.chr, WEAPONS[p.w].id, mask)) {
      const to = p.slots.find(i => CHARS.weaponUnlocked(p.chr, WEAPONS[i].id, mask));
      if (to !== undefined && to !== p.w) this.setWeapon(p, to);
    }
  }

  // 造成了傷害：累積層數（飢餓狂暴中照它的倍率多得）、飢餓計時歸零、清除所有減益（包含飢餓狂暴結束後強制的那一項）
  feed(a, dealt) {
    const b = a.bf, P = b.P;
    b.last = this.time; b.stage = 0; b.force = 0; b.dec = 0; b.dr = 0;
    b.acc += dealt * (a.frz ? a.frz.k.feastMult : 1);
    const n = Math.floor(b.acc / P.per + EPS);
    if (n > 0) { b.acc -= n * P.per; b.n = Math.min(P.max, b.n + n); }
    // 硬血甲冑（V0.8.1）：造成的傷害補回特殊護甲（零頭留著湊下一點；滿了不累積）
    const m = a.pm;
    if (m && m.guardGain > 0 && a.hb < m.guard) {
      a.hbz += dealt * m.guardGain;
      const h = Math.floor(a.hbz + EPS);
      if (h > 0) { a.hbz -= h; a.hb = Math.min(m.guard, a.hb + h); }
    } else a.hbz = 0;
    this.syncFeast(a);
  }

  // 直接多得幾層（猩紅之爪每打中一下的額外層數；飢餓狂暴中一樣照倍率加倍）
  feastAdd(a, n) {
    const b = a.bf;
    b.n = Math.min(b.P.max, b.n + Math.round(n * (a.frz ? a.frz.k.feastMult : 1)));
    this.syncFeast(a);
  }

  // 每個 tick：算飢餓到第幾項減益、流失層數、自動回復、持續扣血
  tickFeast(p, now) {
    const b = p.bf, P = b.P;
    if ((this.limits && this.match.state !== STATE.PLAYING) || this.casino) b.last += DT;      // 還沒開打（房間裡沒有對手可以打）：飢餓不計時；V0.56：賭場裡大部分時間不打架，也不計時（不然逛 42 秒就餓死）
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
    const s = p.bn, k = s.k;
    if (now >= s.next - EPS) {
      s.next += k.tick; s.acc += k.dps * k.tick;
      const dmg = Math.floor(s.acc + EPS);
      s.acc -= dmg;
      if (dmg > 0) {
        for (const q of this.players.values()) {
          if (q === p || !q.alive || q.air || this.ally(p, q)) continue;                // 滯空中的人碰不到
          const qn = this.closest(q, p.x, p.y), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy);
          if (d > k.radius + CFG.PLAYER_R) continue;
          if (k.walls && !this.losTo(p.x, p.y, q)) continue;
          s.n++;
          this.damage(q, p, dmg, {
            kind: 'skill', w: charW(s.slot), dir: d > 0.5 ? Math.atan2(dy, dx) : p.aim, kb: 0, stun: 0, x: q.x, y: q.y,
            nocrit: true, noflinch: true, pierce: true, pure: !!k.pure, nobonus: true, nocombo: true
          });
          if (!p.alive || p.bn !== s) return;
        }
        this.aoeShades(p, p.x, p.y, k.radius, dmg, !!k.walls);
      }
    }
    if (now >= s.until - EPS) { p.bn = null; this.events.push(['cs', p.id, 2, s.n, s.slot, uidOf(k, s.slot)]); }
  }

  // ------------------------------------------------------------------ 吸血鬼（V0.8.1；數字都在 shared/characters.js 的 vampire）
  /*
   * 血液擴散（技能 kind 'diffuse'，拿夜宴時的 E）：朝準心方向射出一團濃血（this.globs 的一筆），撞到敵人、牆或飛滿 range 就炸開：
   *   範圍內（walls：牆擋得住）的敵人受到 damage、流血（和猩紅之爪同一套 applyBleed），原地留下一片血霧（this.mists 的一筆）：
   *   站在裡面的敵人每 mistTick 秒失去 mistDps × mistTick 生命、移動變慢（和寒氣同一套：p.chill，見 updateFrosts）。
   *   造成的傷害都走 damage()，所以照樣累積施放者的血宴。
   *   事件 ['gb', 主人, 1, 編號, 起點 x, y, 撞牆或飛滿時的 x, y, 速度]（射出；瀏覽器照它自己畫飛行）、
   *        ['gb', 主人, 2, 編號, x, y, 半徑, 炸到幾人]（炸開）、['gb', 主人, 3, 編號]（主人離開房間，血團消失）
   *   血霧在快照的 ms 清單（有變才送）：[x, y, 半徑, 還剩幾秒, 主人]
   * 開幕（終結技 kind 'opening'，R；tryUlt → startOpening）：自己獲得強化（p.buff），閃到準心附近的一名敵人面前，
   *   用抓取那一套（p.fs.id = 'opening'）壓制住連砍，最後一擊加上對方已經失去的生命的一部分（cfg.exec），打完立刻放開、把人打飛。
   *   事件：['cs', 施放者, 1, 目標, 4, uid, 出發 x, y, 落點 x, y]、砍完見 endGrab；
   *        ['cs', 施放者, 6, 0, 4, uid]（準心附近沒有目標：不發動、不進冷卻）、['cs', 施放者, 0, 還差幾層, 4, uid]（還沒解鎖，只送給自己）
   */
  launchGlob(p, k, now, slot) {
    const map = this.map, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    let len = k.range;
    const hit = map.raycast(p.x, p.y, p.x + ux * len, p.y + uy * len);
    if (hit) len = Math.max(0, Math.hypot(hit.x - p.x, hit.y - p.y) - 1);      // 牆不會動：撞牆的地方射出去的當下就知道了
    const id = this.nextGlob++;
    if (this.nextGlob > 60000) this.nextGlob = 1;
    this.globs.push({ id, o: p.id, osid: p.sid, k, x: p.x, y: p.y, ux, uy, ang: p.aim, left: len });
    this.events.push(['gb', p.id, 1, id, r1(p.x), r1(p.y), r1(p.x + ux * len), r1(p.y + uy * len), Math.round(k.speed)]);
  }

  // 血團碰到人了沒：敵人（滯空中的碰不到）或別人的陰影（V0.8）
  globTouch(g, own) {
    const r = g.k.hitRadius + CFG.PLAYER_R;
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
      if (this.distTo(q, g.x, g.y) <= r) return true;
      const sh = q.sh;
      if (sh && sh.up && Math.hypot(sh.x - g.x, sh.y - g.y) <= r) return true;
    }
    return false;
  }

  updateGlobs(now) {
    const gs = this.globs;
    let keep = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i], k = g.k, o = this.byId.get(g.o);
      const own = o && o.sid === g.osid && !o.gone ? o : null;        // 主人死了照樣飛、照樣炸（傷害照樣算他的）
      if (!own) { this.events.push(['gb', g.o, 3, g.id]); continue; }
      const mg = this.pullAt(g.o, g.osid, g.x, g.y);      // V0.67（禁軍）：轉向盾面，在盾上炸開
      if (mg) { g.ux = Math.cos(mg.ang); g.uy = Math.sin(mg.ang); g.ang = mg.ang; g.left = Math.max(0.01, mg.d); if (!g.pulled) { g.pulled = true; this.events.push(['gb', g.o, 1, g.id, r1(g.x), r1(g.y), r1(mg.x), r1(mg.y), Math.round(k.speed)]); } }
      let move = Math.min(k.speed * DT, g.left), touch = false;
      while (move > 0.001 && !touch) {
        const st = Math.min(DASH_STEP, move);
        const wb = this.wards.length ? this.wardBlock(g.o, g.osid, g.x, g.y, g.x + g.ux * st, g.y + g.uy * st) : null;      // V0.27：撞在敵方的結界上就在那裡炸開
        if (wb) { this.hitWard(wb.w, k.damage, wb.x, wb.y); touch = true; break; }
        g.x += g.ux * st; g.y += g.uy * st; move -= st; g.left -= st;
        touch = this.globTouch(g, own);
        if (this.lamp) this.lampFly(g, g.x, g.y, g.x, g.y, k.damage * 0.5);      // V0.54：飛過水晶燈（炸開的那一下另外算）
      }
      if (touch || g.left <= 0.001) { this.burstGlob(g, own, now); continue; }
      gs[keep++] = g;
    }
    gs.length = keep;
  }

  // 炸開：範圍內的敵人受傷、流血，原地留下一片血霧
  burstGlob(g, own, now) {
    const k = g.k, map = this.map;
    let n = 0;
    for (const q of this.players.values()) {
      if (q === own || !q.alive || q.air || this.ally(own, q)) continue;
      const qn = this.closest(q, g.x, g.y), dx = qn.x - g.x, dy = qn.y - g.y, d = Math.hypot(dx, dy);
      if (d > k.radius + CFG.PLAYER_R) continue;
      if (k.walls && !this.losTo(g.x, g.y, q)) continue;
      n++;
      const res = this.damage(q, own, k.damage, { kind: 'skill', w: DIFFUSE_W, dir: d > 0.5 ? Math.atan2(dy, dx) : g.ang, kb: k.knockback, stun: 0, x: q.x, y: q.y, nocrit: true, fin: true });
      if (res !== 3 && q.alive && k.bleedDps > 0 && k.bleedTime > 0) this.applyBleed(q, own, k, now);     // 無敵的人不流血
    }
    this.aoeShades(own, g.x, g.y, k.radius, k.damage, !!k.walls);
    if (k.mistTime > 0 && k.mistRadius > 0) {
      this.mists.push({ x: Math.round(g.x), y: Math.round(g.y), r: k.mistRadius, until: now + k.mistTime, slow: k.mistSlow, dps: k.mistDps, tick: k.mistTick, next: now + k.mistTick, acc: 0, o: g.o, osid: g.osid, walls: !!k.walls });
      this.fxVer++;
    }
    this.events.push(['gb', g.o, 2, g.id, r1(g.x), r1(g.y), Math.round(k.radius), n]);
  }

  // 血霧：每隔 tick 秒結算一次，圈內（牆擋得住）的敵人受傷。減速在 updateFrosts（和寒氣一起算）
  updateMists(now) {
    const ms = this.mists;
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i];
      if (now >= m.next - EPS) {
        m.next += m.tick; m.acc += m.dps * m.tick;
        const dmg = Math.floor(m.acc + EPS);
        m.acc -= dmg;
        if (dmg > 0) {
          const o = this.byId.get(m.o), own = o && o.sid === m.osid ? o : null;    // 主人離開了就不算任何人的
          for (const q of this.players.values()) {
            if (!q.alive || q.air || (q.id === m.o && q.sid === m.osid) || this.allyOwner(m.o, m.osid, q)) continue;
            const qn = this.closest(q, m.x, m.y), dx = qn.x - m.x, dy = qn.y - m.y, d = Math.hypot(dx, dy);
            if (d > m.r + CFG.PLAYER_R) continue;
            if (m.walls && !this.losTo(m.x, m.y, q)) continue;
            this.damage(q, own, dmg, {
              kind: 'skill', w: DIFFUSE_W, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y,
              nocrit: true, noflinch: true, pierce: true, nobonus: true, nocombo: true
            });
          }
        }
      }
      if (now >= m.until - EPS) { ms.splice(i, 1); this.fxVer++; }
    }
  }

  // R：終結技。回傳 true = 這個 tick 處理掉了（發動了，或確定發動不了）
  tryUlt(p, now, stunned) {
    if (p.rPressT < 0) return false;
    const k = p.chr.ult;
    if (!k && p.chr.gifts && this.mode.skills !== false) return this.tryPlaceGift(p, now, stunned);      // V0.21：R 是把禮物放在地上
    if (!k || this.mode.skills === false || now - p.rPressT > CFG.SKILL_BUFFER) { p.rPressT = -1; return false; }
    if (stunned || p.bn || p.od || p.swing || now < p.lockUntil || now < p.ccd[k.cdUid]) return false;      // 冷卻由伺服器計時；揮擊中先留著
    p.rPressT = -1;
    const ev = (ph, n) => { const e = ['cs', p.id, ph, n, k.slot, k.uid]; this.events.push(e); return e; };
    if (!CHARS.ultUnlocked(p.chr, p.bf ? p.bf.mask : 0)) {                 // 還沒解鎖（杯中滿溢還沒到）：數字是還差幾層
      const t = p.bf && k.tier >= 0 ? p.bf.P.buffs[k.tier] : null;
      ev(0, t ? Math.max(1, t.at - p.bf.n) : 0);
      return true;
    }
    if (this.boundMove(p, k.kind)) return true;          // V0.27
    if (k.kind === 'opening') this.startOpening(p, k, now, ev);
    else if (k.kind === 'dacapo') this.startDacapo(p, k, now, ev);      // V0.47
    else if (k.kind === 'climax') this.startClimax(p, k, now, ev);      // V0.62：引爆快感（沒有人可以引爆就不進冷卻）
    return true;
  }

  /*
   * 準心方向的目標：離自己 range 以內、中間沒有牆、離「自己到準心那一段」（最長 range）不超過 pick 的敵人裡，
   * 分數最低的那一個（分數 = 離那一段多遠 + 離準心多遠 × 0.25：準心指著誰就是誰，沒指著人就挑那條線附近的）
   */
  ultTarget(p, k, now) {
    const map = this.map, ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : k.range;
    const ux = Math.cos(p.aim), uy = Math.sin(p.aim), ax = p.x + ux * ad, ay = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || !q.alive || q.air || q.gone || q.grabbedBy || now < q.invulnUntil || now < q.wuUntil || now < q.grabImmuneUntil) continue;
      if (q.pin || this.aloft(q) || this.shellOf(q) || this.steadfast(q)) continue;                        // V0.9.4
      const qn = this.nearLine(q, p.x, p.y, ux, uy, ad), dx = qn.x - p.x, dy = qn.y - p.y;
      if (Math.hypot(dx, dy) > k.range + CFG.PLAYER_R) continue;
      const along = Math.max(0, Math.min(ad, dx * ux + dy * uy));
      const sd = Math.hypot(dx - ux * along, dy - uy * along);
      if (sd > k.pick + CFG.PLAYER_R) continue;
      const sc = sd + this.distTo(q, ax, ay) * 0.25;
      if (sc >= bestS) continue;
      if (!this.losTo(p.x, p.y, q)) continue;
      const qw = WEAPONS[q.w];                           // 正面舉著擋得住抓取的盾（戟與盾擋不住）
      if (!(p.chr.pierce && p.chr.pierce.shield) && qw.shield && q.blocking && (!qw.guards || qw.guards.indexOf('grab') >= 0) && Math.abs(angDiff(Math.atan2(dy, dx) + Math.PI, q.aim)) <= qw.braceArc * D2R / 2) continue;
      best = q; bestS = sc;
    }
    return best;
  }

  startOpening(p, k, now, ev) {
    const q = this.ultTarget(p, k, now);
    if (!q) { ev(6, 0); return; }                        // 沒有目標：不發動、不進冷卻
    p.ccd[k.cdUid] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.dash = null;
    // 強化：和角色技能的 buff 同一份（造成、受到的傷害倍率在 damage()，移動速度在 modsOf）
    p.buff = { until: now + k.buffTime, moveMult: k.moveMult, taken: k.taken, dealt: k.dealt, slot: k.slot, uid: k.uid };
    // 閃到目標面前：沿著自己到目標的方向，停在目標前面 holdDist 的地方（中間有東西就停在擋住的地方）
    const x0 = p.x, y0 = p.y, dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), ang = d > 0.5 ? Math.atan2(dy, dx) : p.aim;
    const go = Math.max(0, d - k.holdDist);
    if (this.sides) this.sides.spill(p, 1);              // V0.22
    if (go > 0) { const o = this.firm(() => this.map.moveCircle(p.x, p.y, Math.cos(ang) * go, Math.sin(ang) * go, CFG.PLAYER_R)); p.x = o.x; p.y = o.y; p.hFrom = this.tick; }
    p.aim = ang; p.kvx = 0; p.kvy = 0;
    // 壓制、連砍：和啃食同一套抓取。最後一擊再加上對方已經失去的生命的 finishMissing（cfg.exec），打完立刻放開、把人打飛
    const cfg = { hitTimes: [], damages: [], heals: null, duration: k.finishAt + 0.05, holdDist: k.holdDist, w: ULT_W, pure: false, nobonus: true,
      finisher: true, finisherKnockback: k.knockback, exec: k.finishMissing, endOnLast: true };
    for (let i = 0; i < k.slashes; i++) { cfg.hitTimes.push(k.interval * (i + 1)); cfg.damages.push(k.slashDamage); }
    cfg.hitTimes.push(k.finishAt); cfg.damages.push(k.finishDamage);
    p.fs = { id: 'opening', cfg, code: 0, ck: k, slot: k.slot, uid: k.uid, target: q.id, t0: now, n: 0, aim: ang };
    this.seize(p, q, now);
    ev(1, q.id).push(r1(x0), r1(y0), r1(p.x), r1(p.y));
  }

  // ------------------------------------------------------------------ 巫妖（V0.8；數字都在 shared/characters.js 的 lich 和 shared/weapons.js 的 scroll）
  /*
   * 事件（都只給畫面用，判定全部在這裡）：
   *   ['st', 玩家, 現在是第幾套]                                      換技能組（X）
   *   ['bk', 玩家, 出發 x, y, 落點 x, y]                              空間巫術（V）瞬移
   *   ['cs', 玩家, 1, 0, 格, uid, 指定地點 x, y]                      施放六種技能之一（火浪、黑影、恐懼的 x、y 是自己的位置）
   *   ['sc', 玩家, uid, 陰影 x, y, 指定地點 x, y, 方向]               陰影重複施放
   *   ['shot', 玩家, 武器, 陰影 x, y, [子彈…], 2]                     陰影重複普攻
   *   ['sd', 玩家, 0 被打散 / 1 重新凝聚 / 2 挨打 / 3 跟著瞬移, x, y, 0 與 2：誰打的；3：新位置 x, y]
   *   ['mk', 被刻的人, 刻的人, 現在幾層]、['mkx', 被引爆的人, 引爆的人, 幾層, 格, uid, 那個技能的冷卻縮短了幾秒]
   *   ['zh', x, y, 半徑, 幾秒後捶下來, 施放者, 是不是陰影的]          安息之臂的一隻手（小法陣亮起的那一刻送）
   *   ['dr', x, y, 半徑, 施放者, 是不是陰影的, 打中幾人]              響徹雲霄的恐懼
   *   ['lk', x, y, 半徑, 施放者, 串了幾人, 是不是陰影的]              融合之線
   *   ['dm', 玩家, 秒數, 誰放的]、['fr', 玩家, 秒數, 誰放的]          自己的視野變暗、陷入混亂（只送給本人）
   * 留在場上的東西（火浪與燃燒的地面、漩渦、安息之臂的大法陣、擴散中的黑影）在快照的 zn 清單，靈線在 lk 清單（清單有變才送）。
   */

  // ---- 兩套技能組（X）與附屬技能（V）
  trySwap(p, now, stunned) {
    if (p.xPressT < 0) return;
    const S = p.chr.sets;
    if (!S && p.chr.gifts) { this.tryUnwrap(p, now, stunned); return; }     // V0.21：X 是自己打開禮物
    if (!S && p.chr.guise) { this.trySkin(p, now, stunned); return; }       // V0.17：X 是穿上／脫下剝來的皮
    if (!S && p.chr.mount) { if (this.casino && !p.ride && this.casino.pit.cheat.knack.grounded(p)) { p.xPressT = -1; return; } this.tryMount(p, now, stunned); return; }      // V0.11：沒有兩套技能組、會騎乘的角色——X 是上馬／下馬
    if (!S || now - p.xPressT > CFG.SKILL_BUFFER) { p.xPressT = -1; return; }
    if (stunned || now < p.setAt - EPS) return;
    if (p.jug || p.cst || p.lea || p.drg) return;          // V0.68.1（禁軍）：蓄力、衝撞、龍吼中不能換——換掉等於免費取消
    p.xPressT = -1;
    if (!p.gi && !CHARS.setOpen(p.chr, p.cvS, p.tr)) { this.events.push(['stl', p.id, S.lockStage, S.lockTears ? S.lockTears - p.tr : 0]); return; }      // V0.12：第二套還鎖著（被動 craving 的階段不夠）；V0.53：還要幾層淚水
    p.gi = p.gi ? 0 : 1; p.setAt = now + S.swap;
    this.syncSkills(p);                                  // Q / E / C 換成另一套；冷卻記在技能上（共用冷卻的兩招是同一格），不會因為換了就好
    if (p.chr.offering) { p.turnUntil = now + S.swap; p.lockUntil = Math.max(p.lockUntil, p.turnUntil); p.swing = null; p.chainStep = -1; }      // V0.27：切換的這段時間不能攻擊、不能放技能
    this.events.push(['st', p.id, p.gi]);
  }

  // 回傳 true = 這個 tick 放出去了
  tryAux(p, now, stunned) {
    if (p.vPressT < 0) return false;
    const k = p.chr.aux;
    if (k && k.kind === 'flue') { p.vPressT = -1; return false; }      // V0.21：V 只是在畫面上叫出選單，選好之後另外送訊息（onPick）
    if (!k || now - p.vPressT > CFG.SKILL_BUFFER) { p.vPressT = -1; return false; }
    if (k.kind === 'medkit') return this.tryMedkit(p, k, now, stunned);      // V0.71：施放完才進冷卻
    if (k.kind === 'podium') return this.tryPodium(p, now, stunned);      // V0.47：升起、下台（冷卻從下台開始算）
    if (stunned || p.bn || p.od || now < p.lockUntil || now < p.ccd[k.cdUid]) return false;      // 冷卻由伺服器計時
    p.vPressT = -1;
    if (this.boundMove(p, k.kind)) return true;          // V0.27
    p.ccd[k.cdUid] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    if (k.kind === 'blink') {                            // 空間巫術：瞬移到準心的位置（無視牆；準心指在牆裡就退到最近站得下人的地方）
      const want = p.aimD > 0 ? p.aimD : k.range, x0 = p.x, y0 = p.y;
      const spot = this.landSpot(p, p.aim, Math.max(k.minRange, Math.min(k.range, want)));
      if (p.focus) this.endFocus(p, 0);
      if (this.sides) this.sides.spill(p, 1);            // V0.22
      p.x = spot.x; p.y = spot.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.tick;
      p.swing = null; p.blocking = false; p.reloadEnd = 0;
      p.lockUntil = Math.max(p.lockUntil, now + k.recover);
      this.events.push(['bk', p.id, r1(x0), r1(y0), r1(p.x), r1(p.y)]);
      const s = p.sh;                                    // 陰影留在原地，延遲之後才跟過來
      if (s && s.up) { s.hold = now + p.chr.shade.delay + 0.1; this.shadeQueue(p, { at: now + p.chr.shade.delay, t: 'blink' }); }
    }
    return true;
  }

  // 混亂：正在蓄力、瞄準、開著的技能全部中斷（已經放出去、正在持續的不管）
  silence(p, now) {
    if (p.sk === 1) this.cancelCharge(p, now);
    if (p.focus) this.endFocus(p, 2);
    if (p.chold) this.cancelCharHold(p, now, false);
    if (p.hw) this.cancelHurl(p, now, false);
    if (p.mc) this.hexSkillEnd(p, now);                  // V0.16：凝聚到一半的貫穿魔彈、第七發魔彈
  }

  // ---- 被動「古老巫術」：咒印
  applyMark(v, a, now) {
    const C = a.chr.curse;
    const n = Math.min(C.max, (v.mk ? v.mk.n : 0) + 1);
    v.mk = { n, until: now + C.time };                   // 再刻一層就重新計時
    this.events.push(['mk', v.id, a.id, n]);
  }

  /*
   * 技能命中帶咒印的敵人：引爆。每一層多 damage 點傷害（不受盾牌影響，護甲照樣吸收），並把那個技能的冷卻縮短 cdCut × 層數
   * （同一次施放一共最多縮短 cdCutMax，記在 ctx.cutLeft；陰影放的那一次照 power 打折）。
   */
  detonate(v, a, ctx) {
    const C = a.chr.curse, m = v.mk;
    if (!C || !m || m.n <= 0) return;
    const n = m.n, now = this.time, left = a.ccd[ctx.cu] - now;
    v.mk = null;
    let cut = Math.min(ctx.cutLeft, ctx.k.cooldown * C.cdCut * n * ctx.pw, left > 0 ? left : 0);
    if (!(cut > 0)) cut = 0;
    if (cut > 0) { a.ccd[ctx.cu] -= cut; ctx.cutLeft -= cut; }
    this.events.push(['mkx', v.id, a.id, n, ctx.slot, ctx.u, r1(cut)]);
    this.damage(v, a, Math.max(1, Math.round(C.damage * n * ctx.pw)), {
      kind: 'skill', w: CURSE_W, dir: Math.atan2(v.y - a.y, v.x - a.x) || 0, kb: 0, stun: 0, x: v.x, y: v.y,
      nocrit: true, nobonus: true, pierce: true, fin: true
    });
  }

  // ---- 被動「陰影」
  // 陰影該待的位置：本體身後 follow 像素（後面是牆就貼著牆）
  shadeSpot(p) {
    const f = p.chr.shade.follow;
    return this.map.moveCircle(p.x, p.y, -Math.cos(p.aim) * f, -Math.sin(p.aim) * f, 3);
  }
  // 陰影的狀態：x, y 位置、hp 還能挨多少、up 在不在、reformAt 什麼時候重新凝聚、q 排隊要重複的動作、hold 這個時間以前不跟著本體移動（瞬移後留在原地）
  newShade(p) {
    const t = this.shadeSpot(p);
    return { x: t.x, y: t.y, hp: p.chr.shade.hp, up: true, reformAt: 0, q: [], hold: 0 };
  }
  shadeQueue(p, a) { const q = p.sh.q; if (q.length < 24) q.push(a); }

  tickShade(p, now) {
    const s = p.sh, S = p.chr.shade;
    if (!s.up) {                                         // 被打散了：時間到在本體身後重新凝聚
      if (now < s.reformAt - EPS) return;
      const t = this.shadeSpot(p);
      s.up = true; s.hp = S.hp; s.q.length = 0; s.hold = 0; s.x = t.x; s.y = t.y;
      this.events.push(['sd', p.id, 1, r1(s.x), r1(s.y)]);
      return;
    }
    if (now >= s.hold) {                                 // 跟在本體身後（平滑地飄過去；離太遠就直接出現在身後）
      const t = this.shadeSpot(p), dx = t.x - s.x, dy = t.y - s.y;
      if (dx * dx + dy * dy > 90 * 90) { s.x = t.x; s.y = t.y; }
      else { const k = 1 - Math.exp(-9 * DT); s.x += dx * k; s.y += dy * k; }
    }
    while (s.q.length && now >= s.q[0].at - EPS) {       // 延遲時間到：重複本體的動作
      this.shadeAct(p, s, s.q.shift(), now);
      if (!p.alive || !s.up) return;
    }
  }

  shadeAct(p, s, a, now) {
    const S = p.chr.shade;
    if (a.t === 'shot') {                                // 普攻：從陰影的位置照同一個方向射一發，威力照比例
      const w = WEAPONS[a.w];
      if (!w || w.type !== 'gun') return;
      const id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({
        id, o: p.id, osid: p.sid, w: a.w, x: s.x, y: s.y, vx: Math.cos(a.ang) * w.bulletSpeed, vy: Math.sin(a.ang) * w.bulletSpeed,
        ang: a.ang, dist: 0, max: w.range, shot: ++p.shotSeq, rw: 0, crit: false, pw: S.power
      });
      this.events.push(['shot', p.id, a.w, r1(s.x), r1(s.y), [id, Math.round(a.ang * 1000) / 1000], 2]);
    } else if (a.t === 'blink') {                        // 本體瞬移了：陰影跟過去
      const t = this.shadeSpot(p);
      this.events.push(['sd', p.id, 3, r1(s.x), r1(s.y), r1(t.x), r1(t.y)]);
      s.x = t.x; s.y = t.y; s.hold = 0;
    } else if (a.t === 'skill') {                        // 技能：從陰影的位置再放一次（指定地點的技能放在同一個地點）
      this.events.push(['sc', p.id, uidOf(a.k, a.slot), r1(s.x), r1(s.y), r1(a.tx), r1(a.ty), r2(a.ang)]);
      this.lichCast(p, a.k, a.slot, now, { x: s.x, y: s.y, ang: a.ang, tx: a.tx, ty: a.ty, power: S.power, shade: true });
    }
  }

  // 打到 own 的陰影：扣陰影的血，扣完就散掉。by = 誰打的（可以是 null）
  hitShade(own, by, dmg) {
    const s = own.sh;
    if (!s || !s.up || !(dmg > 0) || this.match.state === STATE.ENDED) return false;
    s.hp -= dmg * this.propMult(by);                     // V0.27：被動 sense 對召喚物的傷害
    if (s.hp > 0) this.events.push(['sd', own.id, 2, r1(s.x), r1(s.y), by ? by.id : 0]);
    else this.breakShade(own, by ? by.id : 0);
    return true;
  }
  breakShade(own, byId) {
    const s = own.sh;
    s.up = false; s.hp = 0; s.q.length = 0; s.hold = 0;
    s.reformAt = this.time + own.chr.shade.reform;
    this.events.push(['sd', own.id, 0, r1(s.x), r1(s.y), byId || 0]);
  }
  // 範圍攻擊掃到的陰影（a 自己的不算；walls = 牆擋不擋得住）
  // V0.21：煙囪、咬著人的盒子也在這裡一起掃
  // V0.54：歌劇院的水晶燈也在這裡一起掃。body = 自己的身體或兵器砸下來的（近戰，打不到掛在上面的燈）
  aoeShades(a, x, y, r, dmg, walls, body) {
    if (this.lamp && !body) this.lampBlast(a, x, y, r, dmg, walls);
    this.aoeProps(a, x, y, r, dmg, walls);
    if (this.wards.length) this.aoeWards(a, x, y, r, dmg);      // V0.27：掃到結界的那一圈
    for (const q of this.players.values()) {
      const s = q.sh;
      if (!s || !s.up || q === a || !q.alive || this.ally(a, q)) continue;
      const dx = s.x - x, dy = s.y - y, rr = r + CFG.HIT_R;
      if (dx * dx + dy * dy > rr * rr) continue;
      if (walls && !this.map.lineOfSight(x, y, s.x, s.y)) continue;
      this.hitShade(q, a, dmg);
    }
  }

  // ---- 六種技能
  // 這一次施放的資料：之後的每一下傷害、引爆咒印、縮短冷卻都看它。pw：本體 1、陰影照 shade.power
  castCtx(p, k, slot, pw, shade) {
    const C = p.chr.curse;
    return { k, slot, u: uidOf(k, slot), cu: cdKey(k, slot), w: skillW(k, slot), o: p.id, osid: p.sid, pw, shade: !!shade, cutLeft: C ? k.cooldown * C.cdCutMax * pw : 0 };
  }
  // 這一次施放的人還在不在房間裡（走了就不算任何人的擊殺；死了照樣算他的）
  ctxOwner(ctx) { const q = this.byId.get(ctx.o); return q && q.sid === ctx.osid && !q.gone ? q : null; }

  /*
   * 技能的一下傷害。回傳有沒有真的打到（沒被重生無敵擋掉、沒被盾完全擋下）——打到了才引爆咒印，控制效果也只給打到的人。
   */
  lichHit(v, a, dmg, ctx, o) {
    const before = v.hp + v.armor;
    this.damage(v, a, dmg, Object.assign({ kind: 'skill', w: ctx.w, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true }, o));
    const hit = !v.alive || v.hp + v.armor < before;
    if (hit && a && v.alive) this.detonate(v, a, ctx);
    return hit;
  }

  startLich(p, slot, k, now, ev) {
    p.ccd[cdKey(k, slot)] = now + k.cooldown;            // 共用冷卻：同一格的另一招一起進冷卻（照這一招的秒數）
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0;
    if (p.focus) this.endFocus(p, 0);
    // 指定地點：準心的位置，最遠 range（牆不擋；法陣、漩渦、靈線都可以放在牆的另一邊）
    const map = this.map, d = Math.max(0, Math.min(k.range || 0, p.aimD || 0));
    const tx = Math.max(1, Math.min(map.PW - 1, p.x + Math.cos(p.aim) * d)), ty = Math.max(1, Math.min(map.PH - 1, p.y + Math.sin(p.aim) * d));
    ev(1, 0).push(r1(tx), r1(ty));
    if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    const s = p.sh;                                      // 陰影：延遲之後照比例再放一次（先排隊再施放，這一下把自己打死了也不會出錯）
    if (s && s.up && p.chr.shade) this.shadeQueue(p, { at: now + p.chr.shade.delay, t: 'skill', k, slot, ang: p.aim, tx, ty });
    this.lichCast(p, k, slot, now, { x: p.x, y: p.y, ang: p.aim, tx, ty, power: 1, shade: false });
    return true;
  }

  /*
   * 真正放出去（本體和陰影共用）。o: { x, y 從哪裡放, ang 方向, tx, ty 指定地點, power 威力比例, shade 是不是陰影放的 }
   * 威力比例：傷害、持續傷害、吸力、控制時間都乘上它（陰影 = 四成）。
   */
  lichCast(p, k, slot, now, o) {
    const ctx = this.castCtx(p, k, slot, o.power, o.shade), pw = o.power, PR = CFG.PLAYER_R, map = this.map;
    const zone = (z) => { z.id = this.nextZone++; if (this.nextZone > 60000) this.nextZone = 1; z.born = now; z.ctx = ctx; this.zones.push(z); this.fxVer++; return z; };
    const dmg1 = (v) => Math.max(1, Math.round(v * pw));
    if (k.kind === 'firewave') {                          // 燎原烈火：扇形的火浪往前蔓延，燒過的地面繼續燒
      zone({ kind: ZONE.BURN, x: o.x, y: o.y, r: k.range, ang: o.ang, arc: k.arc, p1: k.speed, until: now + k.range / k.speed + k.burnTime, next: now + k.burnTick, acc: 0, hit: new Set() });
    } else if (k.kind === 'whisper') {                    // 古老的窸窣：黑影從這裡往四周擴散
      zone({ kind: ZONE.WHISPER, x: o.x, y: o.y, r: k.radius, p1: k.spread, until: now + k.spread + 0.8, hit: new Set() });
    } else if (k.kind === 'gravearms') {                  // 安息之臂：指定地點的一片法陣，手一隻一隻伸出來
      zone({ kind: ZONE.ARMS, x: o.tx, y: o.ty, r: k.radius, p1: k.delay, until: now + k.delay + k.hands * k.interval + k.warn + 0.5, left: k.hands, next: now + k.delay, pend: [] });
    } else if (k.kind === 'vortex') {                     // 扭曲之火：指定地點的漩渦
      zone({ kind: ZONE.VORTEX, x: o.tx, y: o.ty, r: k.radius, p1: k.delay, from: now + k.delay, until: now + k.delay + k.duration, next: now + k.delay + k.tick, acc: 0 });
    } else if (k.kind === 'dread') {                      // 響徹雲霄的恐懼：立刻結算
      let n = 0;
      for (const q of this.players.values()) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const qn = this.closest(q, o.x, o.y), dx = qn.x - o.x, dy = qn.y - o.y, d = Math.hypot(dx, dy);
        if (d > k.radius + PR || (k.walls && !this.losTo(o.x, o.y, q))) continue;
        if (!this.lichHit(q, p, dmg1(k.damage), ctx, { dir: d > 0.5 ? Math.atan2(dy, dx) : o.ang, fin: true })) continue;
        n++;
        if (q.alive) this.applyFear(q, p, k, pw, now);
        if (!p.alive) break;
      }
      this.aoeShades(p, o.x, o.y, k.radius, dmg1(k.damage), !!k.walls);
      this.events.push(['dr', r1(o.x), r1(o.y), k.radius, p.id, o.shade ? 1 : 0, n]);
    } else if (k.kind === 'tether') this.castTether(p, k, ctx, o, now);
  }

  // 混亂：受到的傷害增加、不能施放技能（蓄力中的被打斷）。已經在混亂中：時間取長的、倍率取高的
  applyFear(v, a, k, pw, now) {
    const until = now + k.duration * pw, taken = 1 + (k.taken - 1) * (pw < 1 ? pw : 1);
    v.fear = { until: Math.max(until, v.fear ? v.fear.until : 0), taken: Math.max(taken, v.fear ? v.fear.taken : 1) };
    if (!v.bo) this.silence(v, now);                     // V0.10：Boss 只會多受傷害，照樣放得出招
    this.events.push(['fr', v.id, r2(v.fear.until - now), a.id]);
  }
  // 視野變暗 + 移動變慢。已經被罩住：時間取長的、減速取多的、看得到的範圍取小的
  applyDim(v, a, k, pw, now) {
    const until = now + k.duration * pw, old = v.dim;
    v.dim = { until: Math.max(until, old ? old.until : 0), slow: Math.max(k.slow, old ? old.slow : 0), sight: Math.min(k.sight, old ? old.sight : 1e9) };
    this.events.push(['dm', v.id, r2(v.dim.until - now), a.id]);
  }

  /*
   * 融合之線：把指定地點附近、離中心最近的 max 個敵人串成一組。一組 { id, o, osid, until, share, ids, acc, w }：
   * 其中一人受到傷害時（shareLink），另外每一個人受到那次傷害 × share 的固定傷害，不會再往下傳。一個人同時只在一組裡（新的蓋掉舊的）。
   * 陰影放的那一次：施放者還有一組在 → 傳遞比例提高 share × power，範圍內還沒串上的人補進那一組；沒有 → 自己開一組，比例照 power 打折。
   */
  castTether(p, k, ctx, o, now) {
    const PR = CFG.PLAYER_R, cand = [];
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
      const d = this.distTo(q, o.tx, o.ty);
      if (d <= k.radius + PR) cand.push({ q, d });
    }
    cand.sort((a, b) => a.d - b.d);
    let g = o.shade ? this.links.find(x => x.o === p.id && x.osid === p.sid && now < x.until) : null;
    if (g) g.share = Math.min(1, g.share + k.share * o.power);
    else g = { id: this.nextZone++, o: p.id, osid: p.sid, until: now + k.duration, share: k.share * o.power, ids: [], acc: {}, w: ctx.w, fresh: true };
    let n = 0;
    for (const c of cand) {
      if (g.ids.length >= k.max && c.q.link !== g) break;
      const q = c.q, dx = q.x - o.tx, dy = q.y - o.ty;
      if (!this.lichHit(q, p, Math.max(1, Math.round(k.damage * o.power)), ctx, { dir: c.d > 0.5 ? Math.atan2(dy, dx) : o.ang, fin: true, nolink: true })) continue;
      if (!q.alive) continue;
      n++;
      if (q.link === g) continue;
      if (q.link) this.unlink(q);
      q.link = g; g.ids.push(q.id);
      if (!p.alive) break;
    }
    if (g.fresh) { delete g.fresh; if (g.ids.length) this.links.push(g); }
    this.fxVer++;
    this.events.push(['lk', r1(o.tx), r1(o.ty), k.radius, p.id, n, o.shade ? 1 : 0]);
  }

  // v 受到了 dealt 點傷害：傳給同一組的其他人（固定傷害、不暴擊、不硬直、不算連擊、不會再往下傳；算施放靈線的人造成的）
  shareLink(g, v, dealt) {
    if (this.time >= g.until) return;
    const own = this.byId.get(g.o), a = own && own.sid === g.osid && !own.gone ? own : null, amt = dealt * g.share;
    for (const id of g.ids.slice()) {
      if (id === v.id) continue;
      const m = this.byId.get(id);
      if (!m || !m.alive || m.link !== g || m.air) continue;
      g.acc[id] = (g.acc[id] || 0) + amt;
      const d = Math.floor(g.acc[id] + EPS);
      if (d <= 0) continue;
      g.acc[id] -= d;
      this.damage(m, a, d, {
        kind: 'skill', w: g.w, dir: Math.atan2(m.y - v.y, m.x - v.x) || 0, kb: 0, stun: 0, x: m.x, y: m.y,
        nocrit: true, noflinch: true, nobonus: true, nocombo: true, pure: true, pierce: true, nolink: true
      });
    }
  }
  // 把 q 從他那一組靈線上拿下來（死亡、離開、被新的一組蓋掉）
  unlink(q) {
    const g = q.link;
    q.link = null;
    if (!g) return;
    const i = g.ids.indexOf(q.id);
    if (i >= 0) g.ids.splice(i, 1);
    this.fxVer++;
  }
  endLink(g) {
    for (const id of g.ids) { const m = this.byId.get(id); if (m && m.link === g) m.link = null; }
    g.ids.length = 0;
    const i = this.links.indexOf(g);
    if (i >= 0) this.links.splice(i, 1);
    this.fxVer++;
  }
  updateLinks(now) {
    const ls = this.links;
    for (let i = ls.length - 1; i >= 0; i--) if (now >= ls[i].until - EPS || !ls[i].ids.length) this.endLink(ls[i]);
  }

  /*
   * 留在場上的東西，每個 tick 結算一次。共通：{ id, kind, x, y, r, born, until, ctx(這一次施放), … }；施放者自己不受影響，滯空中的人碰不到。
   *   火浪 BURN     ang, arc, p1 = 蔓延速度；hit = 被火浪掃過的人（每人一次）；next / acc = 燃燒的下一跳與零頭
   *   黑影 WHISPER  p1 = 幾秒擴散到底；hit = 已經碰到的人
   *   法陣 ARMS     left = 還有幾隻手沒出來、next = 下一隻什麼時候出來、pend = 已經亮起小法陣、還沒捶下來的 [{ x, y, at }]
   *   漩渦 VORTEX   from = 什麼時候開始吸；next / acc 同上
   */
  updateZones(now) {
    const zs = this.zones;
    if (!zs.length) return;
    const PR = CFG.PLAYER_R, map = this.map;
    let keep = 0;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i], ctx = z.ctx, k = ctx.k, pw = ctx.pw, a = this.ctxOwner(ctx);
      const foe = (q) => q.alive && !q.air && !(q.id === ctx.o && q.sid === ctx.osid) && !this.allyOwner(ctx.o, ctx.osid, q);
      if (z.kind === ZONE.BURN) {
        const front = Math.min(z.r, (now - z.born) * z.p1 + 4), half = z.arc * D2R / 2;
        // 在不在已經燒到的扇形裡（pad = 那個東西自己的半徑）
        const inside = (x, y, pad) => {
          const dx = x - z.x, dy = y - z.y, d = Math.hypot(dx, dy);
          if (d > front + pad) return false;
          if (d > pad && Math.abs(angDiff(Math.atan2(dy, dx), z.ang)) > half) return false;
          return !k.walls || map.lineOfSight(z.x, z.y, x, y);
        };
        const insideQ = (q) => { const o = this.nearArc(q, z.x, z.y, z.ang, half, front + PR); return inside(o.x, o.y, PR); };
        const dirOf = (q) => Math.atan2(q.y - z.y, q.x - z.x) || z.ang;
        for (const q of this.players.values()) {           // 火浪掃過：每人一次
          if (!foe(q)) continue;
          if (!z.hit.has(q.id) && insideQ(q)) { z.hit.add(q.id); this.lichHit(q, a, Math.max(1, Math.round(k.damage * pw)), ctx, { dir: dirOf(q), fin: true }); }
          const s = q.sh;
          if (s && s.up && !z.hit.has('s' + q.id) && inside(s.x, s.y, CFG.HIT_R)) { z.hit.add('s' + q.id); this.hitShade(q, a, k.damage * pw); }
        }
        if (this.lamp && !z.hit.has('lamp') && this.lampFan(a || this.byId.get(ctx.o), z.x, z.y, z.ang, z.arc, front, k.damage * pw, !!k.walls)) z.hit.add('lamp');      // V0.54：火浪燒到水晶燈
        if (now >= z.next - EPS) {                         // 燒過的地面：每隔 burnTick 秒一跳
          z.next += k.burnTick; z.acc += k.burnDps * k.burnTick * pw;
          const dmg = Math.floor(z.acc + EPS);
          z.acc -= dmg;
          if (dmg > 0) for (const q of this.players.values()) {
            if (!foe(q)) continue;
            if (insideQ(q)) this.lichHit(q, a, dmg, ctx, { dir: dirOf(q), burn: true, noflinch: true, nocombo: true, nobonus: true });
            const s = q.sh;
            if (s && s.up && inside(s.x, s.y, CFG.HIT_R)) this.hitShade(q, a, dmg);
          }
        }
      } else if (z.kind === ZONE.WHISPER) {
        if (!z.done) {
          const front = z.r * Math.min(1, (now - z.born) / k.spread);
          for (const q of this.players.values()) {
            if (!foe(q) || z.hit.has(q.id)) continue;
            const qn = this.closest(q, z.x, z.y), dx = qn.x - z.x, dy = qn.y - z.y, d = Math.hypot(dx, dy);
            if (d > front + PR || (k.walls && !this.losTo(z.x, z.y, q))) continue;
            z.hit.add(q.id);
            if (this.lichHit(q, a, Math.max(1, Math.round(k.damage * pw)), ctx, { dir: d > 0.5 ? Math.atan2(dy, dx) : 0 }) && q.alive && a) this.applyDim(q, a, k, pw, now);
          }
          if (now - z.born >= k.spread - EPS) z.done = true;       // 擴散到底了：之後只是畫面上的殘影
        }
      } else if (z.kind === ZONE.ARMS) {
        while (z.left > 0 && now >= z.next - EPS) {        // 下一隻手：先亮起小法陣（warn 秒後才捶下來）
          z.left--; z.next += k.interval;
          const spot = this.armSpot(z, k, foe);
          z.pend.push({ x: spot.x, y: spot.y, at: now + k.warn });
          this.events.push(['zh', r1(spot.x), r1(spot.y), k.handRadius, r2(k.warn), ctx.o, ctx.shade ? 1 : 0]);
        }
        let w = 0;
        for (let j = 0; j < z.pend.length; j++) {
          const h = z.pend[j];
          if (now < h.at - EPS) { z.pend[w++] = h; continue; }
          const dmg = Math.max(1, Math.round(k.damage * pw));
          for (const q of this.players.values()) {         // 捶下來：手掌範圍裡的人
            if (!foe(q)) continue;
            const qn = this.closest(q, h.x, h.y), dx = qn.x - h.x, dy = qn.y - h.y, d = Math.hypot(dx, dy);
            if (d > k.handRadius + PR) continue;
            this.lichHit(q, a, dmg, ctx, { dir: d > 0.5 ? Math.atan2(dy, dx) : 0, stun: k.stun * pw, fin: true });
          }
          this.aoeShades(a || this.byId.get(ctx.o), h.x, h.y, k.handRadius, dmg, false);
        }
        z.pend.length = w;
      } else if (z.kind === ZONE.VORTEX) {
        if (now >= z.from - EPS) {
          let dmg = 0;
          if (now >= z.next - EPS) { z.next += k.tick; z.acc += k.dps * k.tick * pw; dmg = Math.floor(z.acc + EPS); z.acc -= dmg; }
          for (const q of this.players.values()) {
            if (!foe(q)) continue;
            const dx = q.x - z.x, dy = q.y - z.y, d = Math.hypot(dx, dy);
            if (this.distTo(q, z.x, z.y) > z.r + PR || (k.walls && !this.losTo(z.x, z.y, q))) continue;
            // 往中心吸：直接推位置（被壓制的人位置由壓制他的人決定；被動「不屈」的擊退倍率照樣打折，0 = 吸不動）
            const step = Math.min(Math.max(0, d - 2), k.pull * pw * DT * (q.chr.resist ? q.chr.resist.knockback : 1));
            if (step > 0.01 && !q.grabbedBy && !q.fs && !this.serene(q)) { if (a) this.tkMark(q, a); const m = map.moveCircle(q.x, q.y, -dx / d * step, -dy / d * step, this.walkR(q)); q.x = m.x; q.y = m.y; }
            if (dmg > 0) this.lichHit(q, a, dmg, ctx, { dir: d > 0.5 ? Math.atan2(-dy, -dx) : 0, burn: true, noflinch: true, nocombo: true, nobonus: true });
          }
          if (dmg > 0) this.aoeShades(a || this.byId.get(ctx.o), z.x, z.y, z.r, dmg, !!k.walls);
        }
      } else if (z.kind === ZONE.ALTAR || z.kind === ZONE.STORM || z.kind === ZONE.DOOM) {
        if (!this.tickCarrionZone(z, ctx, k, a, foe, now)) { this.fxVer++; continue; }      // 食腐者之王（V0.9.1）：回傳 false = 這一個收掉
      }
      if (now >= z.until - EPS) { this.fxVer++; continue; }
      zs[keep++] = z;
    }
    zs.length = keep;
  }

  // 安息之臂的下一隻手落在哪：seek 的機率對準範圍內隨機一名敵人（稍微偏一點），其餘隨機落在法陣那一片裡
  armSpot(z, k, foe) {
    if (Math.random() < k.seek) {
      const cand = [];
      for (const q of this.players.values()) if (foe(q) && this.distTo(q, z.x, z.y) <= z.r + CFG.PLAYER_R) cand.push(q);
      if (cand.length) {
        const q = cand[Math.floor(Math.random() * cand.length)];
        return { x: q.x + (Math.random() - 0.5) * 8, y: q.y + (Math.random() - 0.5) * 8 };
      }
    }
    const an = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * Math.max(0, z.r - k.handRadius * 0.5);
    return { x: z.x + Math.cos(an) * d, y: z.y + Math.sin(an) * d };
  }

  // ================================================================== 食腐者之王（V0.9.1，測試用角色）
  /*
   * 事件：
   *   ['zc', 主人, [x0, y0, x1, y1, …]]          法術的雷電跳躍（第一個點是雷球打中的位置，之後每一個是跳到的人）
   *   ['rc', 吸收的人, 屍體 x, y, 回復量, 屍體是誰]  血肉回收吸收了一具屍體
   *   ['al', 主人, 階段, x, y, 半徑]               祭壇：1 立起來、2 主人死了崩塌、3 蓄力取消（還沒立起來就消失）、4 時間到消失
   *   ['dk', 主人, 刻印編號, 打中的人, 還剩幾秒]     即死年的倒數被縮短
   *   ['dy', 主人, x, y, 半徑, [直接死亡的人…], [受到重創的人…]]   即死年結算
   *   ['sv', 召喚物, x, y, 原因]                   召喚物崩散（server/brood.js）
   * 開始蓄力莊嚴儀式的 cs 事件（階段 5）後面多兩個數字：祭壇的位置 x、y。
   */
  // 站得下一個人、離 (x, y) 最近的地方（一圈一圈往外找；人在牆裡面時用）
  freeSpot(x, y, r) { return this.firm(() => this.freeSpot0(x, y, r)); }      // V0.60：不會把人放在半空
  freeSpot0(x, y, r) {
    const map = this.map, R = r || CFG.PLAYER_R;
    if (!map.circleBlocked(x, y, R)) return { x, y };
    for (let d = 4; d <= 200; d += 4) {
      const n = Math.max(8, Math.round(d / 2));
      for (let i = 0; i < n; i++) {
        const an = i / n * Math.PI * 2, sx = x + Math.cos(an) * d, sy = y + Math.sin(an) * d;
        if (sx < R + 1 || sy < R + 1 || sx > map.PW - R - 1 || sy > map.PH - R - 1) continue;
        if (!map.circleBlocked(sx, sy, R)) return { x: sx, y: sy };
      }
    }
    const o = map.resolveCircle(x, y, R, { x: 0, y: 0 });
    return { x: o.x, y: o.y };
  }

  // 凋零（被動「枯朽法術」）：疊 n 層，最多到 a 的 max 層，每疊一次重新計時
  applyWither(v, a, n, now) {
    const W = a.chr.wither;
    if (!W || n <= 0 || !v.alive) return;
    const w = v.wt && now < v.wt.until ? v.wt : (v.wt = { n: 0, until: 0, dealt: 0, slow: 0, by: 0 });
    w.n = Math.min(W.max, w.n + n); w.until = now + W.time; w.dealt = W.dealt; w.slow = W.slow; w.by = a.id;
  }

  // 法術的雷球打中人之後跳到附近的敵人（武器的 jump）：每一跳找離上一個人最近、中間沒有牆、這一發還沒打過的敵人
  jumpBolt(a, first, b, dmg, x0, y0) {
    const J = WEAPONS[b.w].jump, hit = new Set([first.id]), pts = [Math.round(x0), Math.round(y0)];
    let fx = first.x, fy = first.y, d = dmg;
    for (let n = 0; n < J.n; n++) {
      let best = null, bd = J.range + CFG.HIT_R;
      for (const q of this.players.values()) {
        if (!q.alive || q.air || q === a || hit.has(q.id) || this.ally(a, q)) continue;
        const dd = this.distTo(q, fx, fy);
        if (dd < bd && this.losTo(fx, fy, q)) { bd = dd; best = q; }
      }
      if (!best) break;
      hit.add(best.id); d *= J.falloff;
      const dir = Math.atan2(best.y - fy, best.x - fx);
      pts.push(Math.round(best.x), Math.round(best.y));
      fx = best.x; fy = best.y;
      this.damage(best, a, d, { kind: 'bullet', w: b.w, dir, kb: 0, stun: 0, x: best.x, y: best.y, shot: b.shot, nocrit: true, noflinch: true });
      if (!a.alive) break;
    }
    if (pts.length > 2) this.events.push(['zc', a.id, pts]);
  }

  // 被動「血肉回收」：生命沒滿時，吸收身邊最近的一具屍體（穿牆），每次至少隔 interval 秒
  tickReclaim(p, now) {
    const R = p.chr.reclaim, cs = this.corpses;
    if (p.hp >= p.maxHp || now < p.rcAt) return;
    let best = -1, bd = R.radius + EPS;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (now - c.t > R.life) continue;
      const d = Math.hypot(c.x - p.x, c.y - p.y);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return;
    const c = cs[best];
    cs.splice(best, 1);
    const heal = Math.max(0, Math.min(p.maxHp - p.hp, Math.round(R.heal)));
    p.hp += heal; p.rcAt = now + R.interval;
    this.events.push(['rc', p.id, c.x, c.y, heal, c.id]);
  }

  // 準心的位置（最遠 range，夾在地圖裡；牆不擋）
  aimSpot(p, range) {
    const map = this.map, d = Math.max(0, Math.min(range || 0, p.aimD || 0));
    return { x: Math.max(1, Math.min(map.PW - 1, p.x + Math.cos(p.aim) * d)), y: Math.max(1, Math.min(map.PH - 1, p.y + Math.sin(p.aim) * d)) };
  }
  // 放一個留在場上的東西（和巫妖的共用 this.zones；ctx 照巫妖的格式，威力 1、沒有陰影）
  carrionZone(p, k, slot, now, z) {
    z.id = this.nextZone++; if (this.nextZone > 60000) this.nextZone = 1;
    z.born = now; z.ctx = this.castCtx(p, k, slot, 1, false);
    this.zones.push(z); this.fxVer++;
    return z;
  }

  // 莊嚴儀式：開始蓄力（跟毀滅之戟共用 p.hw）。祭壇的位置在按下的這一刻定下來（準心，最遠 range；指在牆裡就退到站得下人的地方），
  // 地上先浮現正在成形的法陣（zone 的 p1 = 幾秒後立起來）
  startRite(p, slot, k, now, ev) {
    const t = this.aimSpot(p, k.range), sp = this.map.circleBlocked(t.x, t.y, CFG.PLAYER_R) ? this.freeSpot(t.x, t.y) : t;
    const z = this.carrionZone(p, k, slot, now, { kind: ZONE.ALTAR, x: r1(sp.x), y: r1(sp.y), r: k.radius, until: now + k.charge + k.duration, p1: k.charge, up: false, next: 0 });
    p.hw = { t0: now, slot, k, zid: z.id }; p.altPressT = -1; p.reloadEnd = 0; p.blocking = false;
    if (p.invulnUntil > now) p.invulnUntil = now;
    ev(5, r2(k.charge)).push(z.x, z.y);
    return true;
  }
  // 蓄力完成：祭壇立起來，先召喚 first 隻，之後每 every 秒一隻
  raiseAltar(p, h, now) {
    const k = h.k, u = uidOf(k, h.slot), z = this.zones.find(q => q.id === h.zid && q.kind === ZONE.ALTAR);
    this.events.push(['cs', p.id, 1, 0, h.slot, u]);
    if (!z) return;
    z.up = true; z.until = now + k.duration; z.next = now + k.every; this.fxVer++;
    this.events.push(['al', p.id, 1, z.x, z.y, z.r]);
    this.altarSummon(p, z, k, k.first);
  }
  // 在祭壇那一片裡召喚 n 隻（同一個主人最多同時 max 隻）
  altarSummon(own, z, k, n) {
    const br = this.brood || (this.brood = new Brood(this));
    const map = this.map, R = CFG.PLAYER_R;
    for (let i = 0; i < n; i++) {
      if (br.countOf(own) >= k.max) return;
      let at = null;
      for (let tries = 0; tries < 14 && !at; tries++) {
        const an = Math.random() * Math.PI * 2, d = 10 + Math.sqrt(Math.random()) * Math.max(0, z.r * 0.7 - 10);
        const x = z.x + Math.cos(an) * d, y = z.y + Math.sin(an) * d;
        if (x < R + 1 || y < R + 1 || x > map.PW - R - 1 || y > map.PH - R - 1) continue;
        if (!map.circleBlocked(x, y, R) && map.lineOfSight(z.x, z.y, x, y)) at = { x, y };
      }
      if (!at) at = this.freeSpot(z.x, z.y);
      br.summon(own, at.x, at.y, k);
    }
  }

  // 侵蝕風暴、即死年：放在準心的位置（牆不擋）
  startCarrion(p, slot, k, now, ev) {
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0;
    const t = this.aimSpot(p, k.range), tx = r1(t.x), ty = r1(t.y);
    ev(1, 0).push(tx, ty);
    if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'blight') this.carrionZone(p, k, slot, now, { kind: ZONE.STORM, x: tx, y: ty, r: k.radius, until: now + k.duration, next: now, p1: k.tick });
    else this.carrionZone(p, k, slot, now, { kind: ZONE.DOOM, x: tx, y: ty, r: k.radius, until: now + k.delay, p1: k.delay });
    return true;
  }

  // 每個 tick（updateZones 裡）：回傳 false = 這一個收掉
  tickCarrionZone(z, ctx, k, a, foe, now) {
    const PR = CFG.PLAYER_R, map = this.map;
    if (z.kind === ZONE.ALTAR) {
      const own = a && a.alive ? a : null;
      if (!z.up) {                                        // 蓄力中：主人的蓄力還指著這一座才留著（取消、被打斷、死了就消失）
        if (!own || !own.hw || own.hw.zid !== z.id) { this.events.push(['al', ctx.o, 3, z.x, z.y, z.r]); return false; }
        return true;
      }
      if (!own) { this.events.push(['al', ctx.o, 2, z.x, z.y, z.r]); return false; }      // 主人死了、離開了：祭壇崩塌
      while (now >= z.next - EPS && now < z.until - EPS) { z.next += k.every; this.altarSummon(own, z, k, 1); }
      if (now >= z.until - EPS) { this.events.push(['al', ctx.o, 4, z.x, z.y, z.r]); return false; }
      return true;
    }
    if (z.kind === ZONE.STORM) {                          // 侵蝕風暴：每 tick 秒一跳，範圍裡的敵人受傷並疊凋零
      if (now >= z.next - EPS && now < z.until - EPS) {     // 第一跳在施放的那一刻，之後每 tick 秒一跳（5 秒 = 10 跳）
        z.next += k.tick;
        for (const q of this.players.values()) {
          if (!foe(q)) continue;
          const qn = this.closest(q, z.x, z.y), dx = qn.x - z.x, dy = qn.y - z.y, d = Math.hypot(dx, dy);
          if (d > z.r + PR || (k.walls && !this.losTo(z.x, z.y, q))) continue;
          this.damage(q, a, k.damage, { kind: 'skill', w: ctx.w, dir: d > 0.5 ? Math.atan2(dy, dx) : 0, kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, noflinch: true, nocombo: true, nobonus: true, wither: k.stacks });
        }
        this.aoeShades(a || this.byId.get(ctx.o), z.x, z.y, z.r, k.damage, !!k.walls);
      }
      return true;
    }
    // 即死年：倒數到了就結算（施放的人死了照樣結算，算他的）
    if (now < z.until - EPS) return true;
    const ex = [], hit = [];
    for (const q of this.players.values()) {
      if (!foe(q)) continue;
      const qn = this.closest(q, z.x, z.y), dx = qn.x - z.x, dy = qn.y - z.y, d = Math.hypot(dx, dy);
      if (d > z.r + PR) continue;
      const dir = d > 0.5 ? Math.atan2(dy, dx) : 0, kill = q.hp < q.maxHp * k.execute;
      const o = { kind: 'skill', w: ctx.w, dir, kb: kill ? 0 : 120, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, nodoom: true, fin: true };
      // 生命低於門檻：直接死亡（固定傷害 = 剩下的生命，不看護甲和盾）；其餘：生命上限的 damage 比例
      const res = kill ? this.damage(q, a, Math.ceil(q.hp), Object.assign(o, { pure: true, slay: true })) : this.damage(q, a, q.maxHp * k.damage, Object.assign(o, { pure: !!k.pure }));
      if (res !== 3) (kill ? ex : hit).push(q.id);
    }
    this.aoeShades(a || this.byId.get(ctx.o), z.x, z.y, z.r, 9999, false);
    this.events.push(['dy', ctx.o, z.x, z.y, z.r, ex, hit]);
    return false;
  }

  // 即死年的倒數期間，施放者自己打中區域內的敵人：倒數縮短 cut 秒（最少從施放起倒數 minDelay 秒）
  doomCut(a, v, now) {
    for (const z of this.zones) {
      if (z.kind !== ZONE.DOOM || z.ctx.o !== a.id || z.ctx.osid !== a.sid || now >= z.until - EPS) continue;
      if (this.distTo(v, z.x, z.y) > z.r + CFG.PLAYER_R) continue;
      const k = z.ctx.k, until = Math.max(z.born + k.minDelay, z.until - k.cut);
      if (until >= z.until - EPS) continue;
      z.until = until; this.fxVer++;
      this.events.push(['dk', a.id, z.id, v.id, r2(Math.max(0, z.until - now))]);
    }
  }

  // ================================================================== 狼之時刻（V0.9.2；數字都在 shared/characters.js 的 wolf 和 shared/weapons.js 的 brawl）
  /*
   * 事件：
   *   ['cs', 玩家, 1, 再衝的那一次是 1, 格, uid]                       超速：衝出去（結束照舊是階段 2）
   *   ['cs', 玩家, 1, 震懾到幾個人, 格, uid]                           恐嚇
   *   ['mu', 被震懾的人, 幾秒, 誰放的]                                 被震懾：不能使用技能（別人看旗標 FL.MUTE）
   *   ['cs', 玩家, 1, 目標, 格, uid, 出發 x, y, 落點 x, y]             暗黑強襲：閃到目標身後
   *   ['cs', 玩家, 6, 0, 格, uid]                                      暗黑強襲：準心附近沒有目標（不進冷卻；只送給自己看得到的範圍）
   *   ['cs', 玩家, 2, 打了幾下, 格, uid, 目標, 原因]                   暗黑強襲結束（見 endGrab）
   *   ['ry', 玩家, 生命回到多少, 無敵幾秒, 誰打的]                     熱身完畢發動
   * 快照給自己的：me.mu 被震懾還剩幾秒、me.dg [技能的 uid, 還剩幾秒, 還可以再衝幾次]、me.ry 熱身完畢還剩幾次、me.wu 熱身完畢的無敵還剩幾秒
   */
  // 震懾：不能使用技能（蓄力、瞄準中的被打斷）。已經被震懾：時間取長的
  applyMute(v, a, t, now) {
    if (v.bo) return;                                    // V0.10：Boss 不會被震懾
    v.mute = { until: Math.max(now + t, v.mute ? v.mute.until : 0), by: a ? a.id : 0 };
    this.silence(v, now);
    this.events.push(['mu', v.id, r2(v.mute.until - now), a ? a.id : 0]);
  }

  /*
   * 暗黑強襲的目標：離自己 range 以內（walls：中間不能隔著牆）、離準心 pick 以內的敵人裡，離準心最近的那一個。
   * 準心的位置 = 瞄準方向上準心的距離（最遠 range）；客戶端沒送準心距離（舊版）就改看瞄準的那條線：離線最近的那一個。
   * 無敵、滯空、已經被抓住、剛被放開的人不能當目標。從背後來，所以不看盾。
   */
  assaultTarget(p, k, now) {
    const map = this.map, PR = CFG.PLAYER_R, ux = Math.cos(p.aim), uy = Math.sin(p.aim);
    const ad = p.aimD > 0 ? Math.min(p.aimD, k.range) : 0, cx = p.x + ux * ad, cy = p.y + uy * ad;
    let best = null, bestS = 1e9;
    for (const q of this.players.values()) {
      if (q === p || this.ally(p, q) || !q.alive || q.air || q.gone || q.grabbedBy) continue;
      if (now < q.invulnUntil || now < q.wuUntil || now < q.grabImmuneUntil) continue;
      if (q.pin || this.aloft(q) || this.shellOf(q) || this.steadfast(q)) continue;                        // V0.9.4：被釘住、升空中、在血繭裡的人也抓不到
      const qn = ad > 0 ? this.closest(q, cx, cy) : this.nearLine(q, p.x, p.y, ux, uy, k.range), dx = qn.x - p.x, dy = qn.y - p.y;
      if (Math.hypot(dx, dy) > k.range + PR) continue;
      let sc;
      if (ad > 0) sc = Math.hypot(qn.x - cx, qn.y - cy);
      else { const along = Math.max(0, Math.min(k.range, dx * ux + dy * uy)); sc = Math.hypot(dx - ux * along, dy - uy * along); }
      if (sc > k.pick + PR || sc >= bestS) continue;
      if (k.walls && !this.losTo(p.x, p.y, q)) continue;
      best = q; bestS = sc;
    }
    return best;
  }

  /*
   * 暗黑強襲：瞬間閃到目標身後（目標面對的反方向 behind 的地方；身後是牆就貼著他站在自己來的那一側），
   * 把目標壓制住連打 hits 下，最後一下把人踢飛。連擊走抓取技能的那一套（p.fs.id = 'assault'，updateGrab / endGrab），
   * 自己從這一刻到打完都是滯空的狀態（p.air.ghost）：子彈、近戰、技能、爆炸、抓取都當他不在。
   */
  startAssault(p, slot, k, now, ev) {
    const q = this.assaultTarget(p, k, now), u = uidOf(k, slot);
    if (!q) { ev(6, 0); return true; }                   // 沒有目標：不發動、不進冷卻
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    if (p.focus) this.endFocus(p, 0);
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false; p.swing = null; p.dash = null;
    if (this.sides) this.sides.spill(p, 1);              // V0.22
    const map = this.map, R = CFG.PLAYER_R, x0 = p.x, y0 = p.y, back = q.aim + Math.PI;
    let o = this.firm(() => map.moveCircle(q.x, q.y, Math.cos(back) * k.behind, Math.sin(back) * k.behind, R)), d = Math.hypot(o.x - q.x, o.y - q.y);
    if (d < k.behind * 0.6) {                            // 身後站不下：改站在自己來的那一側
      const side = Math.atan2(y0 - q.y, x0 - q.x), o2 = this.firm(() => map.moveCircle(q.x, q.y, Math.cos(side) * k.behind, Math.sin(side) * k.behind, R)), d2 = Math.hypot(o2.x - q.x, o2.y - q.y);
      if (d2 > d) { o = o2; d = d2; }
    }
    p.x = o.x; p.y = o.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.tick; p.moving = false; p.sprinting = false;
    const ang = d > 0.5 ? Math.atan2(q.y - p.y, q.x - p.x) : q.aim;
    p.aim = ang;
    const cfg = { hitTimes: [], damages: [], heals: null, duration: k.total + 0.05, holdDist: d, w: charW(slot), pure: false, nobonus: false,
      finisher: true, finisherKnockback: k.knockback, endOnLast: true, recover: k.recover };
    for (let i = 0; i < k.hits; i++) { cfg.hitTimes.push(k.first + k.interval * i); cfg.damages.push(i === k.hits - 1 ? k.finishDamage : k.damage); }
    p.fs = { id: 'assault', cfg, code: 0, ck: k, slot, uid: u, target: q.id, t0: now, n: 0, aim: ang };
    p.air = { ghost: true };                             // 不會被選中（所有找目標的地方都跳過 q.air）
    this.seize(p, q, now);
    ev(1, q.id).push(r1(x0), r1(y0), r1(p.x), r1(p.y));
    return true;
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
    if (p.wr) this.exposeSkin(p, 1);                     // V0.17
    this.events.push(['th', p.id, T.code, id]);
  }

  updateGrenades(now) {
    const map = this.map, gs = this.grenades;
    let keep = 0;
    for (let i = 0; i < gs.length; i++) {
      const g = gs[i], T = THROWABLES[g.tid], gx0 = g.x, gy0 = g.y;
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
      if (this.lamp) this.lampNade(g, gx0, gy0);                // V0.54：飛過水晶燈
      if (this.wards.length) this.wardBounce(g, gx0, gy0);      // V0.27：撞在敵方的結界上彈回去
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
        if (!q.alive || q.air || (q !== a && this.allyOwner(g.o, g.osid, q))) continue;                         // 滯空中的人炸不到
        const d = this.distTo(q, g.x, g.y);
        if (d > T.radius) continue;
        if (!this.losTo(g.x, g.y, q)) continue;      // 牆與掩體擋得住爆炸
        let dmg = T.damageMax;
        if (d > T.fullRadius) dmg = T.damageMax + (T.damageMin - T.damageMax) * ((d - T.fullRadius) / (T.radius - T.fullRadius));
        const dir = d > 0.5 ? Math.atan2(q.y - g.y, q.x - g.x) : 0;
        this.damage(q, a, dmg, { kind: 'explosion', w: T.w, dir, kb: T.knockback * (1 - 0.6 * d / T.radius), stun: T.stun, x: q.x, y: q.y, nocrit: true });
      }
      this.aoeShades(a, g.x, g.y, T.radius, (T.damageMax + T.damageMin) / 2, true);      // 爆炸範圍裡別人的陰影（V0.8）
    } else if (T.id === 'flash') {
      for (const q of this.players.values()) {
        if (!q.alive || (q !== a && this.allyOwner(g.o, g.osid, q))) continue;
        const d = this.distTo(q, g.x, g.y);
        if (d > T.radius) continue;
        if (!this.losTo(g.x, g.y, q)) continue;
        let dur = T.blindMax + (T.blindMin - T.blindMax) * (d / T.radius);
        const toFlash = Math.atan2(g.y - q.y, g.x - q.x);
        if (d > 4 && Math.abs(angDiff(toFlash, q.aim)) > 100 * D2R) dur *= T.backFactor;   // 背對著的人影響小很多
        dur *= q.eq.flashMult;
        if (this.serene(q)) { this.sereneNote(q); continue; }      // V0.68：高山流水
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
  // shadeDmg：這一下打到別人的陰影（V0.8，巫妖）時扣陰影多少（不給 = 不打陰影）
  // shaft：{ half 左右各掃過多少（弧度，0 = 不動）, hw 半寬 }——長桿（V0.44）：從身體到 range 的一根直桿，掃過的地方碰到身體任何一部分就算打中（不給 = 只有扇形）
  meleeArc(p, aim, range, arcDeg, hitSet, rw, onHit, shadeDmg, shaft) {
    const half = arcDeg * D2R / 2, map = this.map;
    const swept = (x, y) => (shaft ? aim + Math.max(-shaft.half, Math.min(shaft.half, angDiff(Math.atan2(y - p.y, x - p.x), aim))) : aim);      // 掃過去的時候最靠近 (x, y) 的那個角度
    // (x, y) 半徑 r 的圓有沒有碰到轉到 a 角度的長桿：先換成沿著桿子、垂直桿子的距離
    const touch = (x, y, r, a) => {
      const dx = x - p.x, dy = y - p.y, c = Math.cos(a), s = Math.sin(a), u = dx * c + dy * s, v = Math.abs(dy * c - dx * s);
      return Math.hypot(u - Math.max(0, Math.min(range, u)), Math.max(0, v - shaft.hw)) <= r;
    };
    if (shadeDmg > 0) this.arcProps(p, aim, range, half, hitSet, shadeDmg);      // V0.21：煙囪、咬著人的盒子
    if (shadeDmg > 0 && this.wards.length) this.arcWards(p, aim, range, half, hitSet, shadeDmg);      // V0.27
    if (shadeDmg > 0) for (const q of this.players.values()) {
      const s = q.sh;
      if (!s || !s.up || q === p || !q.alive || hitSet.has('s' + q.id) || this.ally(p, q)) continue;
      const sx = s.x - p.x, sy = s.y - p.y, sd = Math.hypot(sx, sy);
      if (sd > range + CFG.HIT_R) continue;
      if (sd > CFG.PLAYER_R && Math.abs(angDiff(Math.atan2(sy, sx), aim)) > half && !(shaft && touch(s.x, s.y, CFG.HIT_R, swept(s.x, s.y)))) continue;
      if (!map.lineOfSight(p.x, p.y, s.x, s.y)) continue;
      hitSet.add('s' + q.id);
      this.hitShade(q, p, shadeDmg);
    }
    for (const q of this.players.values()) {
      if (q === p || !q.alive || q.air || hitSet.has(q.id) || this.ally(p, q)) continue;
      const qp = rw ? this.posAt(q, this.tick - rw) : q;
      const br = this.bodyR(q);
      let qn = this.nearArc(q, p.x, p.y, aim, half, range + br, qp), dx = qn.x - p.x, dy = qn.y - p.y, d = Math.hypot(dx, dy), dir = Math.atan2(dy, dx);
      // V0.9.4：身體大的角色（stats.hitR）比較容易被近戰打到
      if (d > range + br || (d > CFG.PLAYER_R && Math.abs(angDiff(dir, aim)) > half)) {
        if (!shaft) continue;
        const sa = swept(qn.x, qn.y);
        qn = this.nearLine(q, p.x, p.y, Math.cos(sa), Math.sin(sa), range, qp);
        if (!touch(qn.x, qn.y, br, sa)) continue;
        dx = qn.x - p.x; dy = qn.y - p.y; d = Math.hypot(dx, dy); dir = Math.atan2(dy, dx);
      }
      if (!this.losTo(p.x, p.y, q, qp)) continue;      // 隔著牆或掩體打不到
      hitSet.add(q.id);
      onHit(q, d > 0.01 ? dir : aim);
    }
  }

  // a = 這把槍的彈藥（不耗彈藥的槍是 null）
  fire(p, w, a, now) {
    if (a) a.mag--;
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
    const far = this.lureReach(p) * (w.moth ? this.mothReach(p, w) : 1), mt = w.moth && p.chr.moths ? (p.mtn = p.mtn ? 0 : 1, p.mtn ? 1 : 2) : 0, reach = w.range * far;      // V0.12：被動 craving 的攻擊範圍（槍的射程）
    for (let i = 0; i < w.pellets; i++) {
      const ang = p.aim + (Math.random() - 0.5) * spreadDeg * D2R;
      const id = this.nextBulletId++;
      if (this.nextBulletId > 60000) this.nextBulletId = 1;
      this.bullets.push({
        id, o: p.id, osid: p.sid, w: p.w, x: p.x, y: p.y,
        vx: Math.cos(ang) * w.bulletSpeed, vy: Math.sin(ang) * w.bulletSpeed,
        ang, dist: 0, max: reach, shot, rw, mt, crit: focus || !!p.chr.luck      // V0.33：被動 luck——普攻必定暴擊
      });
      angles.push(id, Math.round(ang * 1000) / 1000);
    }
    p.acc.wu[w.id] = (p.acc.wu[w.id] || 0) + 1;
    // 陰影（V0.8，巫妖）：延遲一小段時間從陰影的位置照同一個方向再射一發
    if (p.sh && p.sh.up && p.chr.shade) this.shadeQueue(p, { at: now + p.chr.shade.delay, t: 'shot', w: p.w, ang: p.aim });
    // ['shot', 射手, 武器, x, y, [子彈編號, 角度, ...], 1 = 瞄準眉心的必定暴擊彈、2 = 陰影射的（V0.8，x、y 是陰影的位置）]
    // 第 8 個（V0.12，有才送）：這一發的射程——比武器資料寫的遠的時候才送，瀏覽器照它讓子彈多飛一段
    if (far !== 1 || mt) this.events.push(['shot', p.id, p.w, r1(p.x), r1(p.y), angles, focus ? 1 : mt ? 3 + mt : 0, Math.round(reach)]);      // V0.51：4 生蝶、5 死蝶
    else if (focus) this.events.push(['shot', p.id, p.w, r1(p.x), r1(p.y), angles, 1]);
    else this.events.push(['shot', p.id, p.w, r1(p.x), r1(p.y), angles]);
  }

  updateBullets(now) {
    const bs = this.bullets, map = this.map;
    let keep = 0;
    for (let i = 0; i < bs.length; i++) {
      // V0.9.4：技能射出去的投射物（環列儀仗的長槍）把速度、傷害、擊退記在子彈上（b.sp / b.dmg / b.kb），沒有就照武器
      const b = bs[i], w = WEAPONS[b.w], sp = b.sp || w.bulletSpeed;
      let len = sp * DT, done = false, gulp = false, pull = null;
      // V0.67（禁軍）：飛進舉著的盾附近就轉彎打在盾上（server/imperial.js）
      if (b.lure && this.lureStep(b, sp, now) && !b.drawn) { bs[keep++] = b; continue; }
      if (this.anyImp && !b.drawn && this.pullable(b)) {
        pull = this.drawnBy(b.o, b.osid, b.x, b.y, b.vx / sp, b.vy / sp, len);
        if (pull && pull.t * len < 1) { this.lureBullet(b, pull.q, sp, now); bs[keep++] = b; continue; }
        if (pull) len *= pull.t;                           // 先飛到範圍的邊上，下一刻開始轉彎
      }
      if (b.dist + len >= b.max) { len = b.max - b.dist; done = true; }
      const ux = b.vx / sp, uy = b.vy / sp;
      if (this.voids.length) { const k = this.voidAt(b.x, b.y, ux, uy, len); if (k >= 0) { len = Math.max(0.01, len * k); done = gulp = true; } }      // V0.65：飛進空洞就消失
      const x1 = b.x + ux * len, y1 = b.y + uy * len;
      const wall = map.raycast(b.x, b.y, x1, y1), tWall0 = wall ? wall.t : 2;
      const wb = this.wards.length ? this.wardBlock(b.o, b.osid, b.x, b.y, x1, y1) : null;      // V0.27：敵方的結界擋子彈（裡外都擋）
      const tWall = wb ? Math.min(tWall0, wb.t) : tWall0;
      if (this.lamp && !b.lmp) { const k = Math.min(1, tWall); this.lampFly(b, b.x, b.y, b.x + ux * len * k, b.y + uy * len * k, (b.dmg !== undefined ? b.dmg : w.damage || 0) * (b.pw || 1)); }      // V0.54：飛過水晶燈，照樣往前飛
      // 線段 vs 圓：回傳打到的位置（0 ~ 1），沒打到回 -1。r = 那個人的受擊半徑（V0.9.4：角色資料的 stats.hitR）
      const segT = (cx, cy, r) => {
        const fx = b.x - cx, fy = b.y - cy, c = fx * fx + fy * fy - r * r;
        if (c <= 0) return 0;
        const bb = fx * ux + fy * uy;
        if (bb >= 0) return -1;
        const disc = bb * bb - c;
        if (disc < 0) return -1;
        const t = (-bb - Math.sqrt(disc)) / (len || 1e-6);
        return t > 1 ? -1 : t;
      };
      // 線段 vs 每位玩家的圓（延遲補償：用射手開火時畫面上看到的位置）
      const at = this.tick - b.rw;
      let ended = false;
      // 貫穿的子彈（V0.9.4，武器的 pierce）：打中的人記在 b.hit，同一個 tick 繼續找下一個，子彈不消失；其他子彈只跑一輪
      for (let pass = 0; pass < 12 && !ended; pass++) {
        let tHit = tWall, hitP = null, hitS = null;
        if (b.drawn) { tHit = 0; hitP = b.drawn; } else for (const q of this.players.values()) {      // drawn（V0.67）：已經貼在盾面上了
          if (!q.alive || q.id === b.o) continue;
          // 子彈穿過隊友（V0.9 喪屍模式）；V0.33：絲線碰得到隊友（真人和電腦隊友，不含召喚物、正在盟約裡的那一位）
          if (this.allyOwner(b.o, b.osid, q) && !(w.thread && b.w !== Fate.COV_W && !q.zb && !q.gone && !q.cov)) continue;
          if (q.sh && q.sh.up && !(b.hit && b.hit.has('s' + q.id))) {                    // 別人的陰影（V0.8，巫妖）也擋得到子彈
            const ts = segT(q.sh.x, q.sh.y, CFG.HIT_R);
            if (ts >= 0 && ts < tHit) { tHit = ts; hitP = null; hitS = q; }
          }
          if (q.air || (b.hit && b.hit.has(q.id))) continue;
          const qp = b.rw ? this.posAt(q, at) : q;
          const t = this.sweep(q, this.hitROf(q), segT, qp);
          if (t >= 0 && t < tHit) { tHit = t; hitP = q; hitS = null; }
        }
        let hitO = null, hitK = 0;                             // V0.21：煙囪、咬著人的盒子也擋得到子彈
        if (!b.drawn && (this.stacks.length || this.boxes.length)) {
          const po = this.byId.get(b.o);
          this.eachProp(po && po.sid === b.osid ? po : null, (o, R, kind) => {
            if (b.hit && b.hit.has((kind === 1 ? 'c' : 'b') + o.id)) return;
            const ts = segT(o.x, o.y, R);
            if (ts >= 0 && ts < tHit) { tHit = ts; hitP = null; hitS = null; hitO = o; hitK = kind; }
          });
        }
        if (hitO) {
          { const po = this.byId.get(b.o); this.hitProp(hitO, hitK, (b.dmg !== undefined ? b.dmg : w.damage) * (b.pw || 1) * this.propMult(po && po.sid === b.osid ? po : null)); }
          if (w.pierce) { (b.hit || (b.hit = new Set())).add((hitK === 1 ? 'c' : 'b') + hitO.id); continue; }
          this.events.push(['be', b.id, Math.round(b.x + ux * len * tHit), Math.round(b.y + uy * len * tHit), 0]);
          if (b.mt) this.mothPop(b, b.x + ux * len * tHit, b.y + uy * len * tHit, now, null, 0);      // V0.53：打在東西上也會炸
          if (w.shell) this.shellPop(b, w, b.x + ux * len * tHit, b.y + uy * len * tHit, now);        // V0.64.2：自動砲的砲彈
          ended = true;
        } else if (hitS) {                                     // 打在陰影上：扣陰影的血，子彈消失（貫穿的繼續飛）
          const sx = b.x + ux * len * tHit, sy = b.y + uy * len * tHit, so = this.byId.get(b.o);
          this.hitShade(hitS, so && so.sid === b.osid ? so : null, (b.dmg !== undefined ? b.dmg : w.damage) * (b.pw || 1));
          if (w.pierce) { (b.hit || (b.hit = new Set())).add('s' + hitS.id); continue; }
          this.events.push(['be', b.id, Math.round(sx), Math.round(sy), 4]);
          if (b.mt) this.mothPop(b, sx, sy, now, null, 0);
          if (w.shell) this.shellPop(b, w, sx, sy, now, null, true);
          ended = true;
        } else if (hitP) {
          const hx = b.x + ux * len * tHit, hy = b.y + uy * len * tHit;
          const o = this.byId.get(b.o);
          const owner = o && o.sid === b.osid ? o : null;
          if (w.thread && owner && (b.w === Fate.COV_W || this.ally(owner, hitP))) {      // V0.33：盟約的線碰到敵人、絲線碰到隊友
            const tr = b.w === Fate.COV_W ? this.covHit(owner, hitP, now) : (this.threadLink(owner, hitP, now) ? 5 : 0);
            this.events.push(['be', b.id, Math.round(hx), Math.round(hy), tr]);
            ended = true; break;
          }
          let dmg = b.dmg !== undefined ? b.dmg : w.damage;
          if (w.falloffEnd) {
            const d = b.dist + len * tHit;
            if (d > w.falloffStart) {
              const f = Math.min(1, (d - w.falloffStart) / (w.falloffEnd - w.falloffStart));
              dmg = w.damage + (w.minDamage - w.damage) * f;
            }
          }
          let res = 1;
          if (b.pw) dmg *= b.pw;                                 // 陰影射的（V0.8）：威力照陰影的比例
          if (owner) res = this.damage(hitP, owner, dmg, { kind: 'bullet', w: b.w, dir: b.ang, kb: (b.kb !== undefined ? b.kb : (w.knockback || 0)) * (b.pw || 1), stun: 0, x: hx, y: hy, sniper: !!w.sniper, shot: b.shot, forceCrit: !!b.crit, mark: !!w.rune, nocrit: !!b.nocrit, drawn: !!b.drawn, ...b.more });      // more（V0.73）：這一發另外的規則（重機槍）
          if (w.bleed && owner && hitP.alive && this.lastDealt > 0) this.applyBleed(hitP, owner, w.bleed, now);      // V0.71：匕首
          if (w.shell && owner && this.lastDealt > 0) this.applySear(hitP, owner, w.shell.burn, now);      // V0.64.2：砲彈點著他
          if (w.wave && owner && (res === 1 || res === 2)) this.waveHit(hitP, w, now);      // V0.47：音波——打中的人攻擊變慢
          if (b.mt && owner) this.mothShot(owner, hitP, b, hx, hy, now);      // V0.51：咒言——命中附上蝴蝶、緩速；V0.53：在落點炸開
          if (b.sw && owner) this.mikoHit(owner, hitP, b.sw, now);      // V0.27：紙垂命中也算普攻
          if (w.pierce && !(b.drawn && res === 2)) { (b.hit || (b.hit = new Set())).add(hitP.id); b.drawn = null; continue; }      // 貫穿：不送 be，子彈照樣往前飛（打中的那一下看 hit 事件）
          this.events.push(['be', b.id, Math.round(hx), Math.round(hy), res]);   // res: 1 命中 2 被盾擋下 3 無敵 4 打在別人的陰影上（V0.8）
          if (w.shell) this.shellPop(b, w, hx, hy, now, hitP);      // V0.64.2：炸開，波及旁邊的人
          if (owner && w.jump && res !== 3 && owner.alive) this.jumpBolt(owner, hitP, b, dmg, hx, hy);      // 法術（V0.9.1）：雷電跳到附近的敵人
          ended = true;
        } else break;
      }
      if (ended) continue;
      if (wb && wb.t <= tWall0) {
        this.events.push(['be', b.id, Math.round(wb.x), Math.round(wb.y), 0]);
        this.hitWard(wb.w, (b.dmg !== undefined ? b.dmg : w.damage) * (b.pw || 1), wb.x, wb.y);
        if (b.mt) this.mothPop(b, wb.x, wb.y, now, null, 0);
        if (w.shell) this.shellPop(b, w, wb.x, wb.y, now);
        continue;
      }
      if (wall && tWall <= 1) {
        this.events.push(['be', b.id, Math.round(wall.x), Math.round(wall.y), 0]);
        if (b.mt) this.mothPop(b, wall.x, wall.y, now, null, 0);      // V0.53：撞牆、飛到最遠都會炸
        if (w.shell) this.shellPop(b, w, wall.x, wall.y, now);
        continue;
      }
      if (gulp) { this.events.push(['Zv', 0, b.id, Math.round(x1), Math.round(y1)]); continue; }      // V0.65：什麼都不留下（會炸的也不炸）
      if (pull) done = false;
      if (done && b.mt) this.mothPop(b, x1, y1, now, null, 0);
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
   *      sniper, shot(同一次射擊的編號), nocrit, forceCrit(必定暴擊：瞄準眉心), pierce(無視盾牌), stagger(硬直幾秒：不能動、不能出手，V0.48.1), fin(終結技), guardBreak(破防),
   *      pure(固定傷害：不受模式倍率、強化、護甲影響), noflinch(不造成受擊硬直),
   *      slay(直接處決：不吃受害者被動的減傷),
   *      burn(火：免疫燃燒的人完全不受影響，V0.71),
   *      raw(真實傷害，V0.54 水晶燈：就是這個數字，所有減傷、護甲、面具、護盾、指揮台都不算), by(擊殺算誰的；給了就不看 a，null = 不算任何人的),
   *      nobonus(不吃攻擊者被動的「每次攻擊多幾點傷害」：持續傷害用), nocombo(不算進連擊數：持續傷害用) }
   * 事件：['hit', 受害者, 攻擊者, 傷害, x, y, 方向, 武器, 結果, 剩餘生命, 暴擊, 攻擊者連擊數, 護甲吸收量, 終結技(, 硬血甲冑吸收量：V0.8.1，有才送)]
   */
  damage(v, a, amount, o) {
    const now = this.time;
    this.lastDealt = 0;                                 // V0.9.4：這一次實際造成多少傷害（扣掉的生命 + 護甲和護盾吸收的），呼叫的人可以接著讀
    if (!v.alive || this.match.state === STATE.ENDED) return 3;
    if (this.story && !this.story.canHurt(v, a)) return 3;      // V0.13：劇本裡只有演出說可以的才打得到
    if (this.tk && (this.tkSafe(v) || (a && a !== v && this.tkSafe(a)))) return 3;      // V0.60：在電車上不會受傷、也打不到人
    if (this.casino && this.casino.safe(v, a)) return 3;   // V0.56：被警衛抓住、已經離場的人打不到；V0.58：拳場鐵籠裡外互相打不到
    if (v.air && v.air.cab && !o.cab) return 3;         // V0.64：坐在車裡的人不會受傷（門開著時從車尾打進來的、車毀彈出的那一下另外算：o.cab）
    if (v.air && v.air.lunar) return 3;                 // V0.66：躍進的騰空中無敵（已經在身上的流血、燃燒也不算）
    if (v.air && v.air.toss && !v.air.held) return 3;   // V0.45：被擲出去、還在飛的隊友不會受傷（流血、燃燒這種已經在身上的也是）
    if (this.ally(a, v)) return 3;                      // 合作模式（V0.9）：同一隊打不到（各種攻擊在找目標時就跳過隊友了，這裡再擋一次）
    const aid = a ? a.id : 0;
    // V0.9.4：在血繭裡（技能 'cocoon'）的兩個人只有對方打得到
    const shell = this.shellOf(v), shellOk = !shell || a === (v === shell ? this.byId.get(shell.fs.target) : shell);
    if (now < v.invulnUntil || now < v.wuUntil || !shellOk) {         // 重生無敵、「熱身完畢」的無敵（V0.9.2）
      this.events.push(['hit', v.id, aid, 0, Math.round(o.x), Math.round(o.y), r2(o.dir), o.w, 3, v.hp, 0, a ? a.combo : 0, 0, 0]);
      return 3;
    }
    if (v.chr.doctrine && this.dcProof(v, o)) return 3;        // V0.71：老大哥的意志——火、爆炸完全沒有作用
    if (v.chr.supple && this.softBody(v, a, o)) return 3;      // V0.62：柔體——遠程普攻完全無效（傷害和附加效果都沒有）
    if (v.mg && this.twShield(v, a, o)) return 2;              // V0.73：重機槍正面的防盾擋下子彈
    if (v.ebb) this.ebbNote(v);                         // V0.51：回復被壓住的人——受傷之前先對帳
    if (v.rot) this.rotNote(v);                         // V0.65：腐敗——受傷之前先對帳
    if (a && a !== v && a.pm && a.pm.damageAdd && !o.nobonus) amount += a.pm.damageAdd;      // 攻擊者的被動：每一次攻擊多幾點傷害
    if (a && a !== v && a.hg && a.hg.damageAdd && !o.nobonus) amount += a.hg.damageAdd;      // 「無止境的飢餓」（V0.7.2）：一樣是每一次攻擊多幾點
    if (a && a !== v && a.rag && !o.nobonus) amount += a.rag.k.damageAdd;      // V0.67：暴怒
    if (a && a !== v && a.nsk && !o.nobonus) amount += a.nsk.add;      // V0.68.1：逆鱗
    if (a && a !== v && a.bless > 0 && a.chr.grace && !o.nobonus) amount += a.bless * a.chr.grace.damage;      // V0.43：加護-赫爾墨斯的攻擊力
    if (a && a !== v && a.chr.sense) amount *= this.summonMult(a, v);                        // V0.27：被動 sense 對召喚物的傷害
    if (a && a !== v && a.zb) amount *= a.zdm;                                              // 喪屍（V0.9）：這一波的傷害成長
    if (a && a !== v && (a.toy || a.pan || v.pan)) amount = this.yuleAmount(v, a, amount, o, now);      // V0.21：驚惶（多受、少打幾點）、玩具劍
    let mult = o.pure ? 1 : (this.mode.damageMult || 1), kb = o.kb || 0, stun = o.stun || 0, stiff = o.stagger || 0, res = 1, crit = 0;
    if (a && a !== v && a.rag) { kb *= a.rag.k.force; stun *= a.rag.k.force; }      // V0.67：暴怒——造成的擊退和暈眩
    if (o.stunAdd) stun += o.stunAdd;
    if (v.grf && now < v.grf.until && !o.pure) mult *= 1 + v.grf.add;     // V0.51：哀傷
    if (v.hym && !o.pure) mult *= this.hymnMult(v, 'taken');              // V0.53：「你們會活著」
    if (a && a !== v && a.hym && !o.pure) mult *= this.hymnMult(a, 'dealt');
    if (v.fear && !o.pure) mult *= v.fear.taken;                          // 混亂中（V0.8，響徹雲霄的恐懼）：受到的傷害增加
    if (v.buff && !o.pure) mult *= v.buff.taken;                          // 角色技能的強化：受到的傷害倍率
    if (v.bn && !o.pure) mult *= v.bn.k.damageTaken;   // 永恆血夜施放中：受到的傷害倍率
    if (a && a !== v && a.buff && !o.pure) mult *= a.buff.dealt;          //                 造成的傷害倍率
    if (a && a !== v && a.wt && !o.pure && now < a.wt.until) mult *= Math.max(0.1, 1 - a.wt.dealt * a.wt.n);     // 攻擊者身上的凋零（V0.9.1）：造成的傷害降低
    if (a && a !== v && a.gd > 0 && !o.pure) mult *= this.brandMods(a).damage;                                    // 攻擊者的「保存神域」（V0.9.5）：造成的傷害提高
    if (a && a !== v && !o.pure && (a.cvS || a.envy || a.envd || v.bow)) mult *= this.lureDealt(a, v, now);      // V0.12：craving 的階段、奪取的加成與削弱、對方身上的「俯首」
    if (a && a !== v && !o.pure && (v.dst || a.bld || a.zb === 2)) mult *= this.fateDealt(a, v, now);              // V0.33：命運目標、擊殺獎勵的傷害
    if ((v.orb || v.fur) && !o.pure) mult *= (v.orb || v.fur).k.taken;                                            // V0.43：環繞、Furioso 期間受到的傷害
    const beat = a && a !== v && a.sgF ? this.beatAt(a, now, o) : -1;                                            // V0.47：中板——在拍子上命中（-1 = 沒有）
    if (v.vow && !o.pure) mult *= v.vow.k.taken;                                                                  // 受害者的「誓約」（V0.10.1）：受到的傷害降低
    if (a && a !== v && !o.pure && (a.chr.fury || a.hv > 0)) mult *= this.dealtMult(a);      // V0.9.4：暴君的脈搏的固定加成、血稅的層數
    const aloft = this.aloft(v);                                                              //         升空中：受到的傷害打折，不會被擊退、暈眩
    if (aloft && !o.pure) mult *= v.chan.k.taken;
    // 暴擊：伺服器擲骰。技能、抓取與爆炸不會暴擊。
    if (v.chr.headless) { /* V0.11：被動「無頭騎士」這一類——沒有頭，不會被暴擊（必定暴擊的也不算） */ }
    else if (o.forceCrit && a && a !== v) {                    // 瞄準眉心：不擲骰，一定暴擊（房間關掉暴擊也一樣，這是技能本身的效果）
      crit = 1;
      mult *= 1 + (CFG.CRIT_MULT - 1) * v.eq.critTaken;
    } else if (!o.nocrit && a && a !== v && this.critMode !== 'off') {
      const cw = WEAPONS[o.w];
      const chance = (cw && cw.crit !== undefined ? cw.crit : CFG.CRIT_CHANCE) + (a.tied ? a.tied.crit : 0) + (a.bless > 0 ? this.phCrit(a) : 0) + (beat >= 0 ? a.sgF.k.crit * a.sgF.h : 0);      // V0.33：被連結的人暴擊率提高；V0.43：加護；V0.48.2：中板的拍子
      if (this.critMode === 'always' || Math.random() < chance) {
        crit = 1;
        mult *= 1 + (CFG.CRIT_MULT - 1 + (a.bless > 0 ? Math.max(0, chance - 1) : 0)) * v.eq.critTaken;       // V0.43：加護的暴擊率超過 100% 的部分變成暴擊傷害。頭盔會減少暴擊多出來的傷害
      }
    }
    const vw = WEAPONS[v.w];
    // 攻擊者的被動「狼之時刻」這一類（V0.9.2）：無視盾牌、無視護甲
    // V0.11：o.pc = 這一下自己帶的（被動「夢魘騎士」：只有騎馬衝撞的那幾下無視防禦，不是每一下攻擊）
    const pc = o.pc || (a && a !== v && a.chr.pierce ? a.chr.pierce : null);
    // 盾只擋 guards 裡的攻擊（V0.8.1：戟與盾只擋子彈和近戰普攻；沒寫 = 全部都擋）
    if (vw.shield && now >= v.stunUntil && !o.pierce && !(pc && pc.shield) && !v.grabbedBy && (!vw.guards || vw.guards.indexOf(o.kind) >= 0 || (o.proj && vw.guards.indexOf('proj') >= 0))) {
      // 攻擊來的方向（從受害者看出去）與盾牌朝向的夾角
      const diff = Math.abs(angDiff(o.dir + Math.PI, v.aim));
      const braced = v.blocking;
      const arc = braced ? (v.blw ? v.blw.k.arc : vw.braceArc) : vw.passiveArc;        // 0 = 這個狀態下不擋（戟與盾：沒舉起來就沒有減傷）
      if (arc > 0 && (diff <= arc * D2R / 2 || o.drawn)) {      // drawn（V0.67）：被盾拉過去的投射物，從哪一邊來都擋得住
        res = 2; if (braced && v.chr.warplate) this.shieldRang(v, o);
        if (o.kind === 'bullet') mult *= braced ? (o.sniper ? vw.braceSniper : vw.braceBullet) : vw.passiveBullet;
        else if (o.kind === 'melee') mult *= braced ? vw.braceMelee : vw.passiveMelee;
        else mult *= braced ? vw.braceSkill : 0.85;
        kb *= braced ? vw.braceKnockback : 0.7;
        if (braced) stiff = 0;
        if (braced) stun = o.guardBreak ? vw.guardBreakStun : 0;   // 全員——處刑！會破防
      }
    }
    const rs = v.chr.resist;                                    // 被動「不屈」：擊退、暈眩、受擊硬直打折
    // V0.11：o.force = 強制擊飛（騎馬衝撞）——「不屈」「不會被暈眩」這一類的減免不算（不動的目標由呼叫的人先把擊退和暈眩拿掉，見 server/dullahan.js 的 ramHit）
    if (rs && !o.force) { kb *= rs.knockback; stun *= rs.stun; stiff *= rs.flinch; }
    if (rs && rs.noStun && this.stunProof(v)) { stun = 0; stiff = 0; }     // V0.50：只有拔劍的時候暈得到
    if (v.chr.pierce && v.chr.pierce.noStun && !o.force) stun = 0;         // 被動「狼之時刻」（V0.9.2）：自己不會被暈眩
    if (stiff > 0 && !(v.chr.pierce && v.chr.pierce.noStun)) stun = Math.max(stun, stiff);      // V0.48.1：大劍打中的硬直（不能動、不能出手），減免照「受擊硬直」算
    const firm = this.steadfast(v);                             // V0.27：荒魂使用技能的期間
    if (aloft || v.vow || firm) { kb = 0; stun = 0; }                  // 「誓約」生效中（V0.10.1）：不會被擊退、暈眩
    // V0.44：無止境的飢餓第 4 級——受到的所有傷害打折，固定傷害也算；直接處決（o.slay：即死年、釘刑這一類）不打折
    if (v.hg.taken > 0 && !o.slay) mult *= v.hg.takenMult;
    if (v.str) mult *= this.boonTaken(v, o);              // V0.68：伯牙絕弦的減傷
    if (v.chr.dragonkin || v.dsc > 0) mult *= this.wyrmTaken(v, o);      // V0.63：類龍種、龍鱗——受到的所有傷害打折（固定傷害也算，直接處決不算）
    if (v.chr.dragonkin) { stun = 0; stiff = 0; }                            // V0.63：類龍種不會被暈眩、沒有硬直，強制的（o.force）也一樣；擊退照舊
    if (v.chr.doctrine) { stun = 0; stiff = 0; }                             // V0.71：老大哥的意志——沒有暈眩、沒有硬直；擊退照舊
    if (v.chr.triage) mult *= this.dcTaken(v, o);                            // V0.71：傷害控制——遠程攻擊的傷害打折
    if (v.chr.plating && !o.slay && !this.magical(a, o)) mult *= 1 - v.chr.plating.taken;      // V0.47.1：重甲——不是法術的傷害打折（固定傷害也算，直接處決不算）
    if (v.car) { mult *= this.carArmor(v, a, o); kb = 0; }      // V0.64：正面裝甲；車不會被擊退
    if (this.tw && a && a !== v && o.kind === 'bullet' && !o.pure) mult *= this.twCover(v, a);      // V0.73：蹲在彈坑裡，坑外射來的子彈打折
    if (o.raw) { mult = 1; kb = 0; }
    let dmg = Math.max(0, Math.round(amount * mult));
    if (a && a !== v) { a.hitT = now; if (this.tk || this.tw) v.lhit = { o: a.id, osid: a.sid, t: now }; }      // V0.60：掉下去、被電車撞的時候算誰的（被盾、護甲全部擋下也算打中）
    if (dmg > 0) v.hurtT = now;                                // V0.19：鱗片要多久沒受傷才長回來
    if (v.chr.warplate && dmg > 0) dmg = this.plateCap(v, dmg, o, now);      // V0.67：禁軍重甲——每一下最多受多少
    if (v.bo && this.boss) dmg = this.boss.capHit(v, dmg);     // V0.10：Boss 一次最多受到多少（擋掉「生命上限的幾 %」這一類的招式）
    // V0.66：月長石盾——舉盾時正面來的法術傷害由光澤吸收（每 1 點傷害 1 點光澤）；全部吸收就當作被盾擋下
    if (v.lus && dmg > 0) { const la = this.lusterGuard(v, a, dmg, o, pc, now); if (la) { dmg -= la; if (dmg <= 0) { res = 2; kb = 0; stun = 0; } } }
    // V0.68：如意寶珠——打折（真實傷害也算）之後全額承受，排在所有護甲前面；剩下的才往下扣
    const jk = v.jd > 0 && dmg > 0 ? v.jk : null, jdAbs = jk ? this.pearlHit(v, dmg, o) : 0;
    if (jk) dmg = this.jadeRest;
    // V0.63：龍鱗最先扣（特殊護甲，全額承受）；剩下的才往下面的面具、護甲、護盾、生命扣
    const lwAbs = v.chr.dragonscale && dmg > 0 ? this.wyrmScale(v, dmg, o, now) : 0;
    if (lwAbs) dmg = this.wyrmRest;
    // 護甲：先吸收一部分傷害，吸完為止。V0.8.1：硬血甲冑（特殊護甲條 v.hb）比一般護甲先吸收；
    // 吸收的比例 × 被動的 absorbMult（杯中滿溢的「護甲的效果 +50%」，最多 90%），兩條加起來一次最多吸收這個比例
    const podAbs = v.pod && dmg > 0 && !o.raw ? this.podTake(v, dmg, now) : 0;      // V0.47：指揮台替他承受全部
    let absorbed = 0, hbAbs = 0;
    const larAbs = v.lar > 0 && dmg > 0 && !podAbs && !o.pure && !o.slay && !(pc && pc.armor) ? this.larTake(v, dmg) : 0;      // V0.54：半邊面具最先扣、全額吸收；真實傷害（固定傷害、無視護甲、直接處決）不經過它
    const msk = larAbs + (v.msk > 0 && dmg - larAbs > 0 && !podAbs && !o.raw && !(pc && pc.armor) ? this.maskTake(v, dmg - larAbs) : 0);      // V0.43：面具排在所有護甲前面，全額承受
    if ((v.armor > 0 || v.hb > 0) && dmg - msk > 0 && !podAbs && !o.pure && !(pc && pc.armor)) {      // 無視護甲的攻擊者（V0.9.2）：兩條護甲都不吸收
      let want = Math.round((dmg - msk) * Math.min(0.9, (v.eq.absorb || CFG.ARMOR_ABSORB) * (v.pm ? v.pm.absorbMult : 1)));
      if (v.hb > 0 && want > 0) { hbAbs = Math.min(v.hb, want); v.hb -= hbAbs; want -= hbAbs; }
      const ar = Math.min(v.armor, want);
      v.armor -= ar;
      absorbed = hbAbs + ar;
    }
    absorbed += msk + podAbs;
    // V0.9.4：溢血護盾（被動 overflow）排在護甲後面、生命前面，剩下的傷害先扣它（固定傷害也擋）
    let ovAbs = 0;
    if (v.ov > 0 && dmg - absorbed > 0 && !o.raw) { ovAbs = Math.min(v.ov, dmg - absorbed); v.ov -= ovAbs; }
    const xphAbs = v.xph ? this.wrathShield(v, dmg - absorbed - ovAbs, o, now) : 0;      // V0.36：神父的第二階段——特殊護盾「保存」還在的時候生命不動
    const hp0 = v.hp;
    v.hp = Math.max(0, v.hp - Math.max(0, dmg - absorbed - ovAbs - xphAbs));
    if (v.hp <= 0 && v.chr.diesirae && !v.xph) this.wrathRise(v, a, now);      // V0.36：被動「震怒之日」——第一次受到致命傷害：生命鎖在 1，進入第二階段（排在其他保命被動前面）
    if (v.ud || v.chr.undying) this.undyingGuard(v, now);      // V0.9.4：不墜王座——生命掉到門檻以下就進入「不會死」的狀態，狀態中生命最少剩 1
    if (v.hp <= 0 && v.tied && now >= v.lsUntil && !(v.sth && !v.sth.done && !o.slay)) this.fateSave(v, now);      // V0.33：金線——排在自己的保命被動前面（熱身完畢、保存神域的宣告留著）；不墜王座是掉到三成就先觸發，生命已經鎖住的時候不會用掉金線
    if (v.hp <= 0 && v.chr.seethe && !o.slay) this.seetheGuard(v, now);      // V0.68.1：熱血沸騰——致命傷害時鎖血（直接擊殺擋不住）
    if (v.hp <= 0 && (v.chr.laststand || now < v.lsUntil)) this.lastStandGuard(v, now);      // V0.10.1：被動「保存神域的宣告」——致命傷害時不會死、自動展開神域，神域結束以前生命最少剩 1
    const lost = hp0 - v.hp;
    if (jdAbs) { absorbed += jdAbs; dmg += jdAbs; }           // V0.68：寶珠擋下的也算
    if (lwAbs) { absorbed += lwAbs; dmg += lwAbs; }           // V0.63：龍鱗擋下的也算這一下造成的傷害（上面扣生命的時候已經先拿掉了）
    const took = lost + absorbed + ovAbs + (v.xph ? v.xph.took : 0);      // 這一下實際造成多少（扣掉的生命 + 護甲和護盾吸收的；V0.36：「保存」吸收的也算）
    // V0.12：被魅惑的人受到的傷害，一部分轉成魅惑他的人的生命；武器的 hitHeal（暴食的渴望）真的打到人就回復
    if (v.charm && v.charm.leech > 0 && took > 0) this.charmLeech(v, took, now);
    if (a && a !== v && a.alive && took > 0 && o.kind === 'bullet' && WEAPONS[o.w] && WEAPONS[o.w].hitHeal) this.hitHeal(a, v, WEAPONS[o.w].hitHeal);
    // 攻擊者的被動（血之歡喜）：實際造成的傷害（扣掉的生命 + 被護甲吸收的）累積成層數
    if (a && a !== v && a.bf && a.alive && took > 0) this.feed(a, took);
    // 吸血：被動的增益（優雅的晚宴）加上手上近戰武器自己的（利爪）。每造成 1 點傷害回復 leech 點生命，零頭留著湊下一點；滿血時不累積
    if (a && a !== v && a.alive && took > 0) {
      const aw = o.kind === 'melee' ? WEAPONS[o.w] : null;
      const lz = (a.pm ? a.pm.leech : 0) + (aw && aw.leech ? aw.leech : 0) + (a.sgF && a.sgF.k.leech ? a.sgF.k.leech * a.sgF.h : 0);      // V0.48.2：中板
      if (lz > 0 && this.canHeal(a)) {
        a.lz += took * lz;
        const h = Math.floor(a.lz + EPS);
        if (h > 0) { a.lz -= h; this.heal(a, h); }
      } else if (lz > 0) a.lz = 0;
    }
    if (!v.grabbedBy && !v.pin) {
      if (kb && !v.nl) { v.kvx += Math.cos(o.dir) * kb; v.kvy += Math.sin(o.dir) * kb; }      // 被釘子釘住的人（V0.9.5）不會被擊退
      if (stun > 0 && !this.holdStun(v, stun)) { v.stunUntil = Math.max(v.stunUntil, now + stun); this.breakCombo(v); }      // holdStun：V0.45，揮大劍中的暈眩等揮完才算
    }
    if (dmg > 0 && o.kind !== 'bullet' && !o.noflinch && !v.vow && !firm && !v.chr.dragonkin && !v.chr.doctrine) v.flinchUntil = now + CFG.FLINCH_TIME * (rs ? rs.flinch : 1);    // 受擊硬直：短暫減速，不鎖操作
    // 這一下實際造成的傷害（扣掉的生命 + 被護甲吸收的）：先記下來，下面「熱身完畢」把生命拉回來之後就算不出來了
    const dealt = took;                                        // （V0.9.4：溢血護盾吸收的也算，和上面的 took 是同一個數字）
    // 被動「熱身完畢」這一類（V0.9.2）：受到致命傷害時不會死——生命回到上限的一部分，並無敵一小段時間（每一條命 uses 次）
    const RL = v.chr.rally;
    let rallied = false;
    if (v.hp <= 0 && RL && v.ry < RL.uses) {
      v.ry++; rallied = true;
      v.hp = Math.max(1, Math.round(v.maxHp * RL.heal));
      v.wuUntil = now + RL.invuln;
    }
    // 喪屍的撕咬（V0.9，武器的 grip）：咬到就抓住一下、走不快（被盾擋下的不算；「不屈」照暈眩的倍率縮短）
    const gw = o.kind === 'melee' && res !== 2 && dmg > 0 ? WEAPONS[o.w] : null;
    if (gw && gw.grip && !v.vow && !firm && !v.chr.dragonkin) v.grip = { until: now + gw.grip.time * (rs ? rs.stun : 1), slow: gw.grip.slow };
    // 連擊：伺服器確認的有效命中才算；同一發霰彈的多顆彈丸只算一次
    if (a && a !== v && dmg > 0 && !o.nocombo) {
      if (!(o.shot && a.comboShot === o.shot)) { a.combo++; a.comboShot = o.shot || 0; }
      a.comboAt = now;
    }
    // 第 15 個（V0.8.1）：硬血甲冑吸收了多少；第 16 個（V0.9.4）：溢血護盾吸收了多少（有才送；有第 16 個的時候第 15 個一定會送）
    if (dealt > 0 && (v.wr || v.don)) this.exposeSkin(v, 2);      // V0.17：受傷就露餡
    const he = ['hit', v.id, aid, dmg, Math.round(o.x), Math.round(o.y), r2(o.dir), o.w, res, v.hp, crit, a ? a.combo : 0, absorbed, o.fin ? 1 : 0];
    if (hbAbs > 0 || ovAbs > 0) he.push(hbAbs);
    if (ovAbs > 0) he.push(ovAbs);
    this.events.push(he);
    if (beat >= 0 && dealt > 0) this.events.push(['obt', a.id, v.id, Math.round(v.x), Math.round(v.y)]);      // V0.47：在拍子上打中了
    if (v.sgF && v.sgF.k.refund && v.alive && v.hp > 0) this.songRefund(v, lost + podAbs);      // V0.48.2：慢板——受到的傷害一部分轉成治療
    if (dealt > 0 && a && a !== v && a.fan) this.phDealt(a, o);      // V0.43：九格記一筆
    if (rallied) this.events.push(['ry', v.id, v.hp, r2(RL.invuln), aid]);
    if (v.bo && this.boss && dealt > 0) this.boss.onDamage(v, a, dealt);      // V0.10：誰打了多少、救人的進度
    if (this.story && dealt > 0) this.story.hurt(v, a);        // V0.13
    if (this.casino && dealt > 0 && a && a !== v) this.casino.hurt(a, v);      // V0.56：打傷人算犯規
    // V0.8（巫妖）：咒言（卷軸的子彈）真的打到人就刻下一層咒印；被靈線串著的人受到的傷害照比例傳給串在一起的其他人
    const lk = !o.nolink && dealt > 0 ? v.link : null;
    if (o.mark && dealt > 0 && a && a !== v && a.chr.curse && v.hp > 0) this.applyMark(v, a, now);
    // V0.9.1（食腐者之王）：真的打到人就凋零（普攻、跳過去的雷電一層；技能照 o.wither）；即死年的倒數期間打中區域內的人，倒數縮短
    if (dealt > 0 && a && a !== v && a.chr.wither && v.hp > 0) { const wn = o.wither !== undefined ? o.wither : (o.kind === 'bullet' ? 1 : 0); if (wn > 0) this.applyWither(v, a, wn, now); }
    if (dealt > 0 && a && a !== v && !o.nodoom && this.zones.length && a.chr.allSkills.some(k => k && k.kind === 'doom')) this.doomCut(a, v, now);
    // V0.9.4（血宴君王這一類）：命中疊「暴君的脈搏」（持續傷害的每一跳不算）、身上有溢血護盾時普攻讓人流血、敵人受傷在地上留下血跡
    if (dealt > 0 && a && a !== v) {
      const F = a.chr.fury, O = a.chr.overflow;
      if (F && !o.nocombo && a.alive) a.fu = { n: Math.min(F.max, (a.fu ? a.fu.n : 0) + 1), until: now + F.time };
      if (O && a.ov > 0 && O.bleedDps > 0 && v.hp > 0 && (o.kind === 'melee' || o.kind === 'bullet') && !WEAPONS[o.w].proj) this.applyBleed(v, a, O, now);
    }
    if (dealt > 0 && a && a !== v && a.toy > 0 && !o.nocombo && !o.notoy) this.toyUsed(a);      // V0.21
    if (dealt > 0 && this.anyHarvest) this.leaveStain(v, dealt, now);
    // V0.12：攻擊者的被動 abject（自我卑賤化）——真的打到人的那一下（持續傷害的每一跳不算）有機率施加「卑賤之物」
    if (dealt > 0 && a && a !== v && a.chr.abject && v.hp > 0 && !o.nocombo) this.tryAbject(v, a, now);
    // V0.16：魔彈——普攻和技能真的打到人就點著他（火自己燒的那幾下、投擲物、近戰不算）
    if (dealt > 0 && a && a !== v && a.chr.pierce && a.chr.pierce.burnDamage > 0 && v.hp > 0 && !o.noburn && (o.kind === 'bullet' || o.kind === 'skill')) this.applyHexfire(v, a, now);
    // V0.10.1：攻擊者的被動 relic（約定之錘）升到會刻標記的那一階——巨錘（有 slam 的近戰武器和它的衝擊波、技能裡的每一錘 o.hammer）真的打到人，就刻上「釘的標記」。
    //          排在釘子追擊前面：這一下觸發的追擊就吃得到標記的加成
    if (dealt > 0 && a && a !== v && a.pv > 0 && v.hp > 0 && (o.hammer || (o.kind === 'melee' && WEAPONS[o.w] && WEAPONS[o.w].slam)) && this.relicMods(a).mark) this.nailMark(v, a, now);
    // V0.9.5：攻擊者的被動 oath——這一次攻擊（o.chase 是那一次攻擊的記號）第一次真的打到人，就追加釘子追擊
    if (dealt > 0 && o.chase && a && a !== v && a.ob > 0) this.oathChase(a, v, o.chase, now);
    this.priestDamage(v, a, dealt, o, now);                    // V0.36：命中附加釘；不受動搖擋下擊退、暈眩的提示；Shift+Delete 途中受了多少傷
    if (v.hp <= 0) this.kill(v, o.by !== undefined ? o.by : a, o);      // by：V0.54，水晶燈砸死的算最後打中它的人
    if (lk) this.shareLink(lk, v, dealt);
    if (v.ebb) v.ebb.hp = v.hp;                         // V0.51：保命被動把生命拉回來不算回復
    if (v.rot) v.rot.hp = v.hp;                         // V0.65：一樣，保命被動不算
    if (jk) this.pearlBack(v, a, jk, dealt, o);         // V0.68：寶珠的反彈
    if (v.car) this.carHurt(v, a, dealt, amount, o);    // V0.64：中彈的火花、維修中斷、門開著時從車尾打進來的打到乘客
    this.lastDealt = dealt;                             // 最後才記：上面的 kill、shareLink 裡面可能又呼叫了 damage()
    return res;
  }

  kill(v, a, o) {
    const now = this.time;
    if (this.casino && (this.casino.safe(v, a) || this.casino.knock(v))) return;      // V0.56：被警衛抓住、已經離場；V0.58：在拳場倒下只算敗場
    if (v.god && !(o && o.admin)) return;                // V0.36.2：管理員指令 god——處決、即死這些不經過 damage() 的也不會死
    if (this.tk && !(o && (o.sure || o.admin)) && this.tkSafe(v)) return;      // V0.60：在電車上
    if (v.pod && !(o && (o.admin || o.sure)) && this.podSave(v)) return;      // V0.47：處決、即死——指揮台碎掉，他沒事
    if (this.story) { v.alive = false; v.hp = 0; v.respawnAt = Infinity; v.swing = null; v.moving = false; v.kvx = 0; v.kvy = 0; this.story.killed(v, a); return; }      // V0.13：倒下之後怎麼演交給劇本（不記擊殺、不重生）
    if (v.zb === 2) { if (this.brood) this.brood.crumble(v, 1); else { v.alive = false; v.hp = 0; v.respawnAt = Infinity; } return; }    // 召喚物（V0.9.1）：崩散，不算擊殺、不留屍體
    if (a && a.zb === 2) { const ow = this.byId.get(a.mo); a = ow && ow.sid === a.mos ? ow : null; }       // 召喚物打死的：算主人的
    const skin = this.peel(a, v);                        // V0.17：被動「剝皮」——倒下那一刻的樣子（下面會把狀態清掉，所以先記）
    this.clearSkin(v);
    if (v.mg) this.twOff(v);                             // V0.73
    v.alive = false; v.hp = 0; v.deaths++; v.acc.deaths++;
    v.respawnAt = v.zb ? Infinity : (this.boss ? this.boss.onDown(v, now) : now + this.respawnTime);      // V0.10：Boss 模式用掉全隊共用的復活次數
    if (v.bo && this.boss) this.boss.onSlain(v, a, now);
    if (this.casino) this.casino.downed(v, a);           // V0.56：掉三成籌碼，等一下在外場的長椅上醒來；警衛倒下、打倒人算犯規
    if (this.sides) this.sides.spill(v, 0);              // V0.22：背著的禮物全部掉出來
    if (a && a !== v && a.fan) this.graceKill(a, v, now);      // V0.43：親手擊殺神明指定的人
    if (o.toss) this.tossAssist(a, v, o);                // V0.45：擲出去的隊友落地打死的——他算助攻
    if (a && a !== v) this.fateKill(a, v, now);          // V0.33：助攻、命運目標的獎勵（要在標記清掉之前）
    this.fateClear(v);                                   // V0.33：身上的線斷掉，標記、獎勵清掉
    this.mikoClear(v);                                   // V0.27：供奉歸零；三千大世界中止、絲線消失
    this.yuleClear(v);                                   // V0.21：驚惶、禮物、盒子裡的人；自己的驚魂夜提早結束
    // 喪屍倒下就不再起來（名額留給下一隻）；喪屍模式的玩家 15 秒復活
    v.grip = null;
    v.swing = null; v.blocking = false; v.reloadEnd = 0; v.sk = 0; v.air = null; v.landUntil = 0;
    if (v.focus) this.endFocus(v, 2);
    v.kvx = 0; v.kvy = 0; v.stunUntil = 0; v.flinchUntil = 0; v.flashUntil = 0;
    v.dash = null; v.buff = null; v.regen = null; v.chold = null; v.hw = null; v.eat = null;
    v.emp = null; v.frz = null; v.bleeds = null;
    // V0.8（巫妖）：身上的咒印、變暗、混亂清掉，從靈線上脫開；自己的陰影跟著消失（重生時重新凝聚；已經放出去的火、漩渦、法陣照樣留在場上）
    v.mk = null; v.dim = null; v.fear = null;
    if (v.link) this.unlink(v);
    if (v.sh && v.sh.up) { this.breakShade(v, 0); v.sh.reformAt = Infinity; }
    if (v.od) this.endOnslaught(v, now, 1);              // 超速進擊中死掉：結束、開始冷卻
    if (v.bn) { this.events.push(['cs', v.id, 2, v.bn.n, v.bn.slot, uidOf(v.bn.k, v.bn.slot)]); v.bn = null; }
    v.hb = 0; v.hbz = 0;                                 // 硬血甲冑（V0.8.1）沒了
    v.lar = 0;                                           // 半邊面具（V0.54）沒了
    v.wt = null;                                         // 身上的凋零（V0.9.1）
    v.rd = null; v.mute = null; v.wuUntil = 0;           // V0.9.2：可以再衝的時間、身上的震懾
    // V0.9.4：持續施放中的技能結束；溢血護盾、血稅、脈搏、不墜王座的狀態清掉；眷屬再死一次就解除（下一次重生變回原本的角色）
    if (v.chan) this.endChan(v, now, 1);
    this.clearMonarch(v, true);
    if (v.thrall) this.thrallEnd(v);
    this.lureClear(v);                                   // V0.12：階段、魅惑、身上的狀態清掉（死亡後重置）
    this.hexClear(v, true);                              // V0.16：瞄準、契約、身上的火（重生時重新抽愛人）
    if (v.ride) this.dismount(v, now, 4);                // V0.11：騎乘、連斬結束，破防清掉
    if (v.bh) this.endBehead(v, now, 1);
    v.gbUntil = 0;
    if (v.seq) this.brandEnd(v, 1);                      // V0.9.5：施放到一半的技能結束；身上的釘子、兩個被動的層數清掉（死亡後重置）
    this.brandDeath(v);                                  // V0.10.1：「保存」、誓約、身上的釘的標記與減速也清掉（原本這裡只清 nl、gd、ob）
    this.warClear(v);                                    // V0.50：越戰越勇清空
    this.goDrop(v, now);                                 // V0.45：揮到一半的劍沒了、抓著的隊友放下、勇士歌利亞結束（照樣進冷卻）
    this.maeDeath(v, o);                                 // V0.47
    this.mothDeath(v);                                   // V0.51：身上的蝴蝶散掉；自己的淚水失去一半
    this.roseDeath(v);                                   // V0.62：身上的快感散掉；蓄力到一半中斷
    this.wyrmClear(v);                                   // V0.63：身上的毒清掉
    this.houndDeath(v, a);                               // V0.64：車毀——乘客彈出來；坐在車上倒下的人從車上拿掉
    this.bladeClear(v);                                  // V0.65
    this.lunarDeath(v);                                  // V0.66：瞄準、連擊中止
    this.impClear(v);                                    // V0.67
    this.ruyiClear(v);                                   // V0.68
    this.dcClear(v);                                     // V0.71
    this.stringSnap(v, now);                             // V0.68：伯牙絕弦——隊友倒下
    this.phDeath(v);                                     // V0.43：面具、傷痕沒了，加護失去一半
    this.priestDeath(v);                                 // V0.36：身上的釘、Close、固定清掉；自己施放到一半的受刑吧、Shift+Delete 中止
    this.corpses.push({ id: v.id, x: Math.round(v.x), y: Math.round(v.y), t: now });      // 屍體（V0.9.1 血肉回收吸得到）
    if (o.erase || o.fell || o.rend) this.corpses.pop();           // V0.36：Shift+Delete 永久刪除——不留屍體（不能被食用或吸收）；fell（V0.60）：掉下塔的人，屍體落地才出現（tkLand）
    if (this.corpses.length > CORPSE_MAX) this.corpses.shift();
    if (v.bf) { v.bf.n = 0; v.bf.acc = 0; v.bf.stage = 0; v.bf.force = 0; v.bf.keep = 0; v.bf.last = now; this.syncFeast(v, false, true); }      // 死亡後層數歸零，增益、減益一起清掉（「杯中滿溢」也是）
    // 角色的死亡效果：在倒下的地方留下一片霧
    const de = v.chr.death;
    if (de && de.kind === 'fog') {
      this.fogs.push({ x: Math.round(v.x), y: Math.round(v.y), r: de.radius, until: now + de.duration, next: now + de.tick, tick: de.tick, dps: de.dps, acc: 0, o: v.id, osid: v.sid, ch: v.chr.idx });
      this.fxVer++;
    } else if (de && de.kind === 'realm') this.openRealm(v, de, now);      // V0.65：國度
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
      if (this.sides && !v.zb) this.sides.scored(a, v);         // V0.41：擊倒算分的模式
      a.streak++; streak = a.zb ? 0 : a.streak;                 // 喪屍（V0.9）不播連殺
      if (a.streak > a.acc.best) a.acc.best = a.streak;
      const wid = this.statKey(o.w);
      a.acc.wk[wid] = (a.acc.wk[wid] || 0) + 1;
      // 擊殺者的被動：擊殺回復生命（不超過當下的生命上限）。事件 ['kh', 擊殺者, 實際回復量]
      const kh = a.alive && a.bf ? Math.min(a.maxHp - a.hp, Math.round(a.bf.P.killHeal || 0)) : 0;
      if (kh > 0) { a.hp += kh; this.events.push(['kh', a.id, kh]); }
      if (a.alive && a.chr.devour) this.devourKill(a, v, now);      // 擊殺者的被動：把對方吃掉
      if (a.alive && a.chr.harvest && a.chr.harvest.kill > 0) this.addHarvest(a, a.chr.harvest.kill, 2, v.x, v.y);      // 血稅（V0.9.4）：擊殺直接多幾層
      if (a.alive && a.chr.domain && a.chr.domain.kill > 0) this.brandGain(a, a.chr.domain.kill, 2);      // 擊殺者的被動 domain（V0.9.5）：多一層「保存神域」
      if (a.chr.tears) this.tearKill(a, v);                       // V0.51：淚水
      if (a.chr.war) this.warKill(a, v, now);                     // V0.50：越戰越勇
      if (a.alive && a.chr.gifts) this.giftKill(a, v);            // V0.21：擊殺得到一個禮物
      if (skin) this.gainSkin(a, skin);                           // V0.17
      if (a.pt && a.alive) this.pactKill(a, v);                   // V0.16：親手殺死「愛人」——詛咒結束，解鎖主動技能
      if (a.chr.craving && o.act && !v.zb) this.lureKill(a);      // 擊殺者的被動 craving（V0.12）：用主動技能擊殺才算，喪屍、召喚物、小怪不算
    }
    // 掉落：一個彈藥包（V0.7 起武器跟著角色走，不會掉）
    if (IT.dropOnDeath.ammo && !v.zb && this.pickups !== false && this.pickups !== 'melee' && this.mode.guns !== false && !o.fell && !o.rend) {
      this.dropItem(v.x, v.y, KIND.ammo, 0, 0, 0);
    }
    if (!v.zb || credit) this.rosterDirty = true;          // 喪屍自己的擊殺、死亡數不上記分板
    this.events.push(['die', v.id, a ? a.id : 0, o.w, Math.round(v.x), Math.round(v.y), r2(o.dir), streak]);

    if (credit && this.scoreLimit && a.kills >= this.scoreLimit && this.canEnd()) {
      this.endReq = { winner: a, reason: 'score' };
    }
  }

  tkDrop(x, y) { if (IT.dropOnDeath.ammo && this.pickups !== false && this.pickups !== 'melee' && this.mode.guns !== false) this.dropItem(x, y, KIND.ammo, 0, 0, 0); }      // V0.60：掉下塔的人，彈藥包落在塔底
  statKey(wIdx) {
    const w = WEAPONS[wIdx];
    if (!w) return 'unknown';
    return w.skill || w.throwable || w.id;
  }

  // ------------------------------------------------------------------ 比賽流程：等待 → 進行 → 結算 → 下一場
  canEnd() { return this.limits && this.match.state === STATE.PLAYING && !this.endReq; }

  updateMatch(now) {
    const m = this.match;
    if (this.story) { this.endReq = null; return; }      // V0.13：劇本沒有勝負、沒有結算
    if (!this.limits) { this.endReq = null; return; }
    if (m.state === STATE.WAITING) {
      if (this.liveCount >= this.minPlayers) this.startMatch(now, true);
    } else if (m.state === STATE.PLAYING) {
      if (this.sides) { if (this.sides.over(now)) this.endMatch(now, null, this.sides.reason); }      // V0.22：平手就延長到下一次得分
      else if (this.endReq) this.endMatch(now, this.endReq.winner, this.endReq.reason);
      else if (this.timeLimit && now >= m.endsAt && !(this.boss && this.boss.state === 5)) this.endMatch(now, null, 'time');      // V0.10：Boss 已經倒下，時間到也算贏
      else if (this.coop) {
        // 喪屍模式（V0.9）：所有玩家同時倒下 → 結算；玩家全部斷線（沒人在場）→ 這一場作廢，回到等待
        let present = 0, up = 0;
        for (const p of this.players.values()) { if (p.zb || p.gone) continue; present++; if (p.alive) up++; }
        if (!present) { m.state = STATE.WAITING; if (this.horde) this.horde.reset(); if (this.boss) this.boss.reset(); }
        else if (!up && (!this.boss || this.boss.wiped)) this.endMatch(now, null, 'wiped');      // Boss 模式（V0.10）：還有人在等復活就不算
      }
    } else if (now >= m.nextAt) this.nextRound(now);
    this.endReq = null;
  }

  startMatch(now, resetScores) {
    const m = this.match;
    this.adminRound();                                   // V0.36.2：新的一場還算不算測試場
    m.state = STATE.PLAYING; m.startedAt = now; m.endsAt = this.timeLimit ? now + this.timeLimit : 0;
    if (resetScores) {
      for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.streak = 0; p.lastKillAt = 0; p.asn = 0; this.phRound(p); this.mothRound(p); }
      this.rosterDirty = true;
    }
    this.events.push(['start', m.round]);
    if (this.horde) this.horde.start(now);
    if (this.boss) this.boss.start(now);
    if (this.sides) this.sides.start(now);               // V0.22
    this.operaStart(now);                                // V0.54：開場幾秒後出現第一個半邊面具
    this.tkStart(now);                                   // V0.60：電車從這一刻開始算
    this.twStart(now);                                   // V0.73：第一次炮擊從這一刻開始算
  }

  // 排名：擊殺多的在前；同分比死亡少；再同分比誰先拿到最後一次擊殺
  ranking() {
    const list = Array.from(this.players.values()).filter(p => !p.zb);      // 喪屍不排名
    list.sort((x, y) => {
      if ((this.heist || this.ctf) && y.ht !== x.ht) return y.ht - x.ht;                   // 偷禮物（V0.22）：送進煙囪的分數多的在前
      if (this.boss && y.bd !== x.bd) return y.bd - x.bd;                    // Boss 模式（V0.10）：打 Boss 的傷害多的在前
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
    const hs = this.sides ? this.sides.summary() : null;      // V0.22：[獲勝的隊伍, 兩隊分數, 送最多（V0.41：擊倒最多）的人…]
    if (!winner && !this.coop && !hs) winner = rank.length && rank[0].kills > 0 ? rank[0] : null;   // 沒有人拿到任何擊殺就沒有贏家（喪屍模式沒有贏家）
    m.state = STATE.ENDED; m.nextAt = now + this.intermission;
    this.bullets.length = 0; this.grenades.length = 0;
    this.hexSweep(); this.serpentSweep(); this.yuleSweep(); this.mikoSweep(); this.fateSweep(false); this.phSweep(); this.maeSweep(); this.mothSweep(); this.wyrmSweep(); this.bladeSweep(); this.lunarSweep();      // V0.16、V0.19、V0.21、V0.65
    this.priestSweep();                                  // V0.36：還沒落下的審判
    for (const p of this.players.values()) {
      this.releaseAll(p);
      p.swing = null; p.sk = 0; p.air = null; p.focus = null; p.bn = null; p.hw = null; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
      p.pn = null; p.chan = null; p.pin = null; p.ud = null;      // V0.9.4
      this.breakCombo(p);
    }
    const bf = this.boss, won = !!bf && reason === 'slain';
    const table = rank.map(p => (this.heist || this.ctf ? [p.id, p.name, p.kills, p.deaths, p.team, p.ht, p.hn] : hs ? [p.id, p.name, p.kills, p.deaths, p.team] : bf ? [p.id, p.name, p.kills, p.deaths, Math.round(p.bd)] : [p.id, p.name, p.kills, p.deaths]));
    const hd = this.horde, bs = bf ? bf.summary() : null;
    if (hd) hd.stop(now);
    if (bf) bf.stop();
    const summary = {
      room: this.id, mode: this.mode.id, map: this.map.id, reason, round: m.round,
      duration: Math.round(now - m.startedAt),
      wave: hd ? hd.wave : 0,                  // 喪屍模式（V0.9）：撐到第幾波
      boss: bs ? bs.id : undefined, won: bf ? won : undefined,      // Boss 模式（V0.10）
      winner: winner ? { id: winner.id, pid: winner.pid, name: winner.name, kills: winner.kills, deaths: winner.deaths } : (hs && hs[0] >= 0 ? { id: 0, pid: null, name: this.mode.teams[hs[0]].name, kills: hs[1 + hs[0]], deaths: 0 } : null),
      players: rank.map(p => ({ id: p.id, pid: p.pid, name: p.name, kills: p.kills, deaths: p.deaths }))
    };
    this.lastResult = summary;
    // 第 6 個（V0.9 喪屍模式）：[撐到第幾波, 撐了幾秒]
    //         （V0.10 Boss 模式）：[角色編號, 贏了嗎, 打到第幾階段, Boss 剩幾 % 生命, 打了幾秒]
    this.events.push(bf ? ['end', 0, reason, table, this.intermission, [CHARS.get(bs.id).idx, won ? 1 : 0, bs.phase, Math.ceil(bs.left * 100), summary.duration]] :
      hs ? ['end', 0, reason, table, this.intermission, hs] : hd ? ['end', 0, reason, table, this.intermission, [hd.wave, Math.round(hd.survived)]] : ['end', winner ? winner.id : 0, reason, table, this.intermission]);
    const ast = this.assists(); if (ast) { const ee = this.events[this.events.length - 1]; while (ee.length < 6) ee.push(0); ee.push(ast); }      // V0.33：第 7 個 = 助攻 [[玩家, 幾次], …]（有人有才送）
    for (const p of rank) this.flushStats(p, !p.gone, hs ? !p.gone && p.team === hs[0] : won ? !p.gone : p === winner);
    if (this.testMatch) return;                          // V0.36.2：測試場不進比賽紀錄
    if (this.hooks.onMatchEnd) { try { this.hooks.onMatchEnd(summary); } catch (e) { /* 紀錄失敗不影響對戰 */ } }
  }

  nextRound(now) {
    const m = this.match;
    if (this.shut) return;
    if (this.sides && !this.sides.isOpen()) { this.shut = '「' + this.mode.name + '」的活動已經結束了，謝謝你來玩！'; return; }      // V0.22：這一場打完了，不再開下一場（index.js、local.js 會把大家送回大廳）
    m.round++;
    if (this.adm && this.adm.map) { this.map = MAPS.room(this.adm.map); this.adm.map = null; }      // V0.36.2：管理員指令 map 指定的地圖
    else if (this.mode.rotateMap && !this.fixedMap) {
      const i = MAPS.order.indexOf(this.map.id);
      this.map = MAPS.room(MAPS.order[(i + 1) % MAPS.order.length]);
    }
    this.missiles.length = 0; this.cans.length = 0; this.ownSmoke = false;      // V0.64
    this.bullets.length = 0; this.grenades.length = 0; this.smokes.length = 0; this.collapses.length = 0; this.fogs.length = 0; this.spears.length = 0; this.frosts.length = 0;
    this.zones.length = 0; for (const g of this.links.slice()) this.endLink(g);
    this.globs.length = 0; this.mists.length = 0;
    this.brandClear();                        // 釘雨、衝擊波、釘子追擊（V0.9.5）
    this.serpentSweep();                      // 還沒砸下來的巨尾（V0.19）
    this.priestSweep();                       // 還沒落下的審判（V0.36）
    this.yuleSweep();                         // 煙囪、盒子、驚魂夜（V0.21）
    this.mikoSweep();                         // 結界、火焰、白痕、三千大世界（V0.27）
    this.phSweep();                           // 凝固的血（V0.43）
    this.maeSweep();                          // 指揮台、演奏（V0.47）
    this.mothSweep();                         // 黑蝶、連鎖（V0.51）
    this.wyrmSweep();                         // 地上的毒液（V0.63）
    this.bladeSweep();                        // 國度、空洞（V0.65）
    this.lunarSweep();                        // 飛行中的長槍（V0.66）
    this.fateSweep(true);                     // 線、助攻、金線的冷卻（V0.33）
    this.hexSweep();                          // 魔彈、傾洩魔彈、彈道上的火（V0.16）
    if (this.horde) this.horde.reset();       // 場上的喪屍清掉（V0.9）
    if (this.boss) this.boss.reset();         // Boss 和小怪（V0.10）
    if (this.brood) this.brood.clear();       // 召喚物（V0.9.1）
    this.corpses.length = 0;
    this.stains.length = 0; this.stVer++;     // 血跡（V0.9.4）
    this.fxVer++;
    this.setupMap();
    this.events.push(['map', this.map.id]);
    if (this.sides) this.sides.newRound();    // V0.22：重新分隊、換一批電腦
    if (this.orders) this.orders.round();     // V0.42
    for (const p of this.players.values()) {
      p.kills = 0; p.deaths = 0; p.streak = 0; p.lastKillAt = 0; p.combo = 0;
      p.cd = zeroCd(); p.ccd = this.zeroCcd(p); p.fcd = 0; p.thrNext = 0;
      this.phRound(p); this.mothRound(p);                 // V0.43：加護、九格從頭來；V0.51：淚水
      p.udAt = 0; p.thrallNext = null; if (p.thrall) this.thrallEnd(p);      // V0.9.4：新的一局，眷屬全部解除
      if (!p.gone && !p.zb) { p.acc.since = now; this.spawn(p); }
    }
    this.rosterDirty = true;
    m.state = STATE.WAITING;
    if (this.liveCount >= this.minPlayers) this.startMatch(now, false);
  }

  // ------------------------------------------------------------------ 送給客戶端的資料
  flagsOf(p, now) {
    let f = 0;
    if (p.alive) f |= FL.ALIVE;
    if (now < p.invulnUntil || now < p.wuUntil) f |= FL.INVULN;      // 重生無敵、「熱身完畢」的無敵（V0.9.2）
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
    if (p.emp && WEAPONS[p.w].id === p.emp.k.weapon) f |= FL.EMPOWER;     // 手上那一把正在被強化（猩紅之爪）
    if (p.frz) f |= FL.FRENZY;
    if (p.bleeds) f |= FL.BLEED;
    if (p.od) f |= FL.ONSLAUGHT;                          // 超速進擊中（V0.7.2）：別人看得到盾在發光，移動預測也要知道
    // V0.8（巫妖）：身上的咒印（兩個位元 = 幾層）、被窸窣罩住、混亂、被靈線串著
    if (p.mk) { if (p.mk.n & 1) f |= FL.CURSE1; if (p.mk.n & 2) f |= FL.CURSE2; }
    if (p.dim) f |= FL.WHISPER;
    if (p.fear) f |= FL.FEAR;
    if (p.link) f |= FL.LINK;
    if (p.hb > 0) f |= FL.HBLOOD;                         // 硬血甲冑還有剩（V0.8.1）：別人看得到身上的血晶
    if (p.wt && now < p.wt.until) {                       // 身上的凋零（V0.9.1）：兩個位元 = 多重（1 = 一半以下、2 = 一半以上、3 = 疊滿）
      const W = this.byId.get(p.wt.by), mx = W && W.chr.wither ? W.chr.wither.max : 5, lv = p.wt.n >= mx ? 3 : (p.wt.n * 2 >= mx ? 2 : 1);
      if (lv & 1) f |= FL.WITHER1; if (lv & 2) f |= FL.WITHER2;
    }
    if (p.mute) f |= FL.MUTE;                             // 被震懾（V0.9.2 恐嚇）：不能使用技能
    return f;
  }

  // [編號, 名稱, 擊殺, 死亡, 是否斷線保留中, 武器輪替進度, 角色編號（shared/characters.js 清單裡的第幾個）]
  roster() {
    const r = [];
    // [編號, 名字, 擊殺, 死亡, 斷線保留中, 0（以前是武器輪替的進度，V0.7 拿掉了，位置留著）, 角色編號]
    // V0.9：第 8 個 = 1 是喪屍（瀏覽器不放進記分板；名字是空的，照角色顯示）
    // V0.9.1：召喚物多第 9 個 = 主人的編號
    // V0.9.4：眷屬（被「血之冊封」處決過的玩家）多第 10 個 = 君王的編號（第 8、9 個補 0）
    for (const p of this.players.values()) r.push(p.zb === 2 ? [p.id, '', 0, 0, 0, 0, p.chr.idx, 1, p.mo] : (p.zb ? [p.id, '', 0, 0, 0, 0, p.chr.idx, 1] :
      (p.thrall ? [p.id, p.name, p.kills, p.deaths, p.gone ? 1 : 0, 0, p.chr.idx, 0, 0, p.thrall.lord] : [p.id, p.name, p.kills, p.deaths, p.gone ? 1 : 0, 0, p.chr.idx])));
    // V0.22 偷禮物：第 12 個 = 隊伍、第 13 個 = 這一局送進多少分（中間沒有的補 0）
    if (this.sides) for (const x of r) { const p = this.byId.get(x[0]); while (x.length < 11) x.push(0); x.push(p.team, p.ht); }
    return r;
  }

  // 這個事件要不要送給 p：全域事件一律送；位置型事件只送給附近或有關的人（封包節流）
  // V0.16：瞄準中的人（魔彈射手）視線在準心那裡，身體附近和準心附近發生的事都收得到
  evVisible(p, e) { return this.evNear(p, e) || (!!p.mz && this.evNear(this.hexEye(p), e)); }
  evNear(p, e) {
    const R = CFG.EVENT_RANGE;
    if (this.tk && e[0][0] === 't' && e[0][1] === 'k') return this.tkSees(p, e);             // V0.60：東京
    if (e[0][0] === 't' && e[0][1] === 'w') return true;                                    // V0.73：戰壕——炮擊、機槍，全場都看得到、聽得到
    if (e[0][0] === 'l' && e[0][1] === 'm') return true;                                    // V0.54：水晶燈——全場都看得到、聽得到
    if (this.story) { const v = this.story.sees(p, e); if (v !== undefined) return v; }      // V0.13
    if (this.sides) { const v = this.sides.sees(p, e); if (v !== undefined) return v; }      // V0.22
    if (this.casino) { const v = this.casino.sees(p, e); if (v !== undefined) return v; }    // V0.56
    if (e[0][0] === 'y') { const v = this.yuleSees(p, e); if (v !== undefined) return v; }   // V0.21
    if (e[0][0] === 'm') { const v = this.mikoSees(p, e); if (v !== undefined) return v; }   // V0.27
    { const v = this.fateSees(p, e); if (v !== undefined) return v; }                        // V0.33
    if (e[0][0] === 'o') { const v = this.maeSees(p, e); if (v !== undefined) return v; }    // V0.47
    if (e[0][0] === 'q') { const v = this.phSees(p, e); if (v !== undefined) return v; }     // V0.43
    if (e[0][0] === 'v') { const v = this.mothSees(p, e); if (v !== undefined) return v; }   // V0.51
    if (e[0][0] === 'j') { const v = this.roseSees(p, e); if (v !== undefined) return v; }   // V0.62
    if (e[0][0] === 'l' && e[0][1] === 'w') { const v = this.wyrmSees(p, e); if (v !== undefined) return v; }   // V0.63
    if (e[0][0] === 'A') { const v = this.houndSees(p, e); if (v !== undefined) return v; }  // V0.64
    if (e[0][0] === 'Z') { const v = this.bladeSees(p, e); if (v !== undefined) return v; }  // V0.65
    if (e[0][0] === 'K') { const v = this.lunarSees(p, e); if (v !== undefined) return v; }  // V0.66
    if (e[0][0] === 'I') { const v = this.impSees(p, e); if (v !== undefined) return v; }  // V0.67
    switch (e[0]) {
      case 'die': {                                       // 喪屍倒下（V0.9）只送給擊殺者和附近的人；玩家倒下大家都看得到
        const dq = this.byId.get(e[1]);
        return !dq || !dq.zb || dq.bo || e[2] === p.id || this.near(p, e[4], e[5], R);
      }
      case 'adm':                                                 // V0.36.2：測試場的通知，全場都收到
      case 'left': case 'gone': case 'back': case 'end': case 'map': case 'start': case 'zw': case 'bo':
      case 'hxf': case 'hxr': case 'hxe': case 'hx7':     // V0.16：魔彈射出、掉頭、消失、第七發魔彈（全場都聽得到槍響、看得到彈道）
      case 'tl':                                          // 變成眷屬、解除（V0.9.4）：誰跟誰同一隊，大家都要知道
      case 'xp':                                          // V0.36：神父進入第二階段（全場安靜、樂曲全場同步）、「保存」護盾受擊
        return true;
      // ---- V0.16（魔彈射手）：hxa 是以玩家為中心的事件，走最下面那一條；法陣和路徑在快照的 hc，全部的人都看得到 ----
      case 'hxn': return e[1] === p.id;                   // 腳步聲：只有瞄準的本人聽得到
      case 'pct':                                         // 契約：鎖著、抽到誰、射了幾發只通知本人；解除、反噬附近的人看得到
        if (e[1] === p.id) return true;
        if (e[2] !== 2 && e[2] !== 4) return false;
        { const hq = this.byId.get(e[1]); return !hq || this.near(p, hq.x, hq.y, R); }
      // ---- V0.9.4（血宴君王）：其餘的 ov / ud / ws 是以玩家為中心的事件，走最下面那一條 ----
      case 'iv': return e[1] === p.id || e[3] === p.id || this.near(p, e[4], e[5], R + 100);      // 血之冊封：君王、被處決的人、附近的人
      case 'hv': return e[1] === p.id || this.near(p, e[3], e[4], R);                              // 血稅：收割的位置附近
      case 'wr':                                          // V0.17：不能穿、得到皮、學舌只通知本人；穿好了只通知本人和隊友；開始穿、脫下、露餡附近的人看得到
        if (e[1] === p.id) return true;
        if (e[2] === 0 || e[2] === 5 || e[2] === 7) return false;
        { const wq = this.byId.get(e[1]); if (e[2] === 2 && (!wq || !this.ally(p, wq))) return false; }
        return this.near(p, e[3], e[4], R);
      case 'wt': return e[1] === p.id || this.near(p, e[4], e[5], R + 160);      // V0.19：巨尾——以落點為準
      case 'mi': return this.near(p, e[2], e[3], R) || this.near(p, e[4], e[5], R);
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
      // ---- V0.8（巫妖）----
      case 'zh': case 'dr': case 'lk': return this.near(p, e[1], e[2], R + 100);     // 巨手、恐懼、靈線：以位置為準
      case 'bk': return e[1] === p.id || this.near(p, e[2], e[3], R) || this.near(p, e[4], e[5], R);   // 瞬移：出發點或落點附近的人都看得到
      case 'dm': case 'fr': return e[1] === p.id;         // 視野變暗、陷入混亂：只通知本人（別人看旗標）
      // ---- V0.8.1（吸血鬼）----
      case 'gb': {                                        // 血團：射出的起點或終點、炸開的地方附近的人；消失的那一個大家都送（很少見）
        if (e[1] === p.id || e[2] === 3) return true;
        return this.near(p, e[4], e[5], R + 100) || (e[2] === 1 && this.near(p, e[6], e[7], R + 100));
      }
      // ---- V0.9.1（食腐者之王）----
      case 'zc': return e[1] === p.id || this.near(p, e[2][0], e[2][1], R + 100);      // 雷電跳躍：第一個點附近
      case 'rc': case 'sv': return e[1] === p.id || this.near(p, e[2], e[3], R + 100); // 吸收屍體、召喚物崩散：以位置為準
      case 'al': case 'dy': return e[1] === p.id || this.near(p, e[3], e[4], R + 160); // 祭壇、即死年結算：以位置為準
      // ---- V0.9.5（品牌經理）：gd / ob 是以玩家為中心的事件，走最下面那一條 ----
      case 'tg': return e[1] === p.id || e[9] === p.id || this.near(p, e[3], e[4], R + 100);      // 預警：以位置為準（跟著某個人的那一種，那個人一定收得到）
      case 'sq': return e[1] === p.id || this.near(p, e[2], e[3], R + 100);                      // 砸地的衝擊波：以位置為準
      case 'nl': case 'np': {                             // 釘子追擊（主人、目標）、被釘住（被釘的人、釘他的人）：兩邊和附近的人
        if (e[1] === p.id || (e[0] === 'nl' ? e[2] : e[3]) === p.id) return true;
        const nq = this.byId.get(e[0] === 'nl' ? e[2] : e[1]);
        return !nq || this.near(p, nq.x, nq.y, R);
      }
      // ---- V0.10.1（品牌經理）：pv / vw / sl 是以玩家為中心的事件，走最下面那一條 ----
      case 'df': case 'dn': return e[1] === p.id || this.near(p, e[3], e[4], R + e[5] + 40);     // 神域、神域裡落下的金釘：以神域的位置為準
      case 'ls': {                                        // 被動「保存神域的宣告」觸發：Boss 的最後一搏全隊都要知道（離多遠都送）；玩家的照舊只送附近
        const lq = this.byId.get(e[1]);
        return e[1] === p.id || !lq || !!lq.bo || this.near(p, lq.x, lq.y, R);
      }
      case 'nm': case 'nmx': {                            // 釘的標記：被標記的人、刻的人、附近的人
        if (e[1] === p.id || (e[0] === 'nm' ? e[3] : e[2]) === p.id) return true;
        const kq = this.byId.get(e[1]);
        return !kq || this.near(p, kq.x, kq.y, R);
      }
      // ---- V0.12（魅魔）：crv / chm / chx / abj / bow / dsr / lch 是以玩家為中心的事件，走最下面那一條 ----
      case 'stl': return e[1] === p.id;                   // 第二套技能組還鎖著：只通知本人
      case 'kis': case 'pit': return e[1] === p.id || e[6] === p.id || this.near(p, e[3], e[4], R + 100);      // 飛吻、深淵：以位置為準
      case 'env': case 'dsx': {                           // 奪取（施放者、目標）、慾望滿了（目標、施放者）：兩邊和附近的人
        if (e[1] === p.id || e[2] === p.id) return true;
        const eq = this.byId.get(e[1]);
        return !eq || this.near(p, eq.x, eq.y, R);
      }
      case 'mk': case 'mkx': {                            // 刻下、引爆咒印：被刻的人、刻的人、附近的人
        if (e[1] === p.id || e[2] === p.id) return true;
        const mq = this.byId.get(e[1]);
        return !mq || this.near(p, mq.x, mq.y, R);
      }
      default: {                                          // 以某位玩家為中心的事件：sw sk rl dry w pick got fs th combo cs
        if (e[1] === p.id || (e[0] === 'fs' && e[4] === p.id)) return true;
        const q = this.byId.get(e[1]);
        return !q || this.near(p, q.x, q.y, R);
      }
    }
  }
  near(p, x, y, r) { const dx = p.x - x, dy = p.y - y; return dx * dx + dy * dy <= r * r && !(this.casino && this.casino.apart(p.x, p.y, x, y)); }      // V0.56：賭場不同樓層的事一律看不到

  // 視線是否被煙霧擋住：兩人連線穿過任何一團煙，而且距離超過 revealDist
  // V0.54：隔著固定的布幕（歌劇院）也一樣看不到。hazy = 這個房間現在有沒有需要檢查的東西
  get hazy() { return this.smokes.length > 0 || this.map.veils.length > 0; }
  // V0.64：viewer = 誰在看、q = 看的是誰（都可以不給）。自己人放的煙霧彈（獵犬）看得穿；被自己這一隊標定的人隔著什麼都看得到
  smoked(ax, ay, bx, by, viewer, q) {
    if (viewer && q && q.tgt && this.tagged(viewer, q)) return false;
    if (this.map.veils.length && this.map.veiled(ax, ay, bx, by)) return true;
    const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
    for (const s of this.smokes) {
      if (len2 <= s.reveal * s.reveal || (s.o && viewer && this.smokeOurs(viewer, s))) continue;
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
      if (p.gone || (p.zb && !p.alive)) continue;           // 倒下的喪屍不送（名額留著，下一隻出來才再送）
      // [編號, x, y, 瞄準角度, 生命, 武器, 狀態旗標] 或再多一個「正在做的動作」（0 就不送），
      // 再多一個「角色狀態」（位元，見 charBits；0 就不送，有的話前面的動作一定會送）
      const row = [p.id, r2(p.x), r2(p.y), r2(p.aim), p.hp, p.w, this.flagsOf(p, now)], act = this.actOf(p, now), pst = this.charBits(p);
      if (act || pst) row.push(act);
      if (pst) row.push(pst);
      if (p.sh && p.sh.up) row.push(r1(p.sh.x), r1(p.sh.y));      // 陰影的位置（V0.8；第 10、11 欄，陰影還在才有——這時角色狀態一定不是 0）
      ps.push(row);
      pl.push(p);
    }
    let sp = 0;
    for (let i = 0; i < this.supplyAt.length; i++) if (now >= this.supplyAt[i]) sp |= (1 << i);
    const ev = this.events;
    this.events = [];
    const ro = this.rosterDirty ? this.roster() : null, as = ro ? this.assists() : undefined;      // as：V0.33 助攻
    const fate = this.fateSnap(now);                       // V0.33：ft 線、fd 命運目標、fb 擊殺獎勵（大家都看得到）
    const xs = this.priestSnap(now);                       // V0.36：身上的釘、被 Close 的功能、被固定的人、Shift+Delete 的進度（大家都看得到）
    this.rosterDirty = false;
    const gr = this.grenades.length ? this.grenades.map(g => [g.id, g.code, r1(g.x), r1(g.y)]) : null;
    const m = this.match;
    const remain = m.state === STATE.PLAYING ? (m.endsAt ? Math.max(0, Math.ceil(m.endsAt - now)) : -1)
      : (m.state === STATE.ENDED ? Math.max(0, Math.ceil(m.nextAt - now)) : -1);
    const mm = [m.state, remain, m.round];
    // 喪屍模式（V0.9）：[第幾波, 階段（0 = 休息中、1 = 這一波進行中）, 這一波還剩幾隻（含還沒出來的）, 休息還剩幾秒, 撐了幾秒]
    const hd = this.horde, zw = hd ? [hd.wave, hd.phase, hd.phase ? hd.toSpawn + hd.aliveCount : 0,
      hd.phase || m.state !== STATE.PLAYING ? 0 : Math.max(0, Math.ceil(hd.nextAt - now)), m.state === STATE.WAITING ? 0 : Math.floor(hd.survived)] : null;
    const bo = this.boss ? this.boss.snap(now) : undefined;      // Boss 模式（V0.10）：格式寫在 server/boss.js 開頭
    const bdm = this.boss ? this.boss.board(now) : undefined;
    const hideDist = THROWABLES.flash.hideDist;
    let items = null, smokes = null, fogs = null, frosts = null, zones = null, links = null, mists = null, stains = null;
    // V0.12：sx = 每個人身上魅魔這一類的狀態位元（旗標和角色狀態那一欄都用完了，另外列；只列不是 0 的人）、ab = 場上的深淵
    let sx = null;
    for (const q of pl) { const lb = this.lureBits(q); if (lb) (sx || (sx = [])).push([q.id, lb]); }
    const ab = this.pits.length ? this.pitList(now) : null;
    const anyMask = pl.some(q => q.wr);                    // V0.17：場上有沒有人在偽裝
    const lovers = this.pactLovers(), hex = {}; this.hexLists(hex, now);      // V0.16：誰是別人的愛人（只告訴他本人）；場上的法陣、魔彈、傾洩魔彈

    for (const p of pl) {
      if (!p.socket) continue;
      // 閃光與煙霧：伺服器直接不送看不到的人，客戶端想偷看也沒有資料
      // V0.8：被「古老的窸窣」罩住的人視野變暗，只送身邊 sight 像素內的人
      let rows = ps;
      const blind = p.alive && now < p.flashUntil, dimR = p.alive ? this.sightOf(p) : 0;      // V0.21：聖誕驚魂夜也縮小視野（sightOf 取短的）
      if (p.alive && (blind || dimR || this.hazy)) {
        rows = [];
        const eye = p.mz ? this.hexEye(p) : p;            // V0.16：瞄準中從準心那裡看，煙擋住的是準心到那個人的連線
        for (let i = 0; i < pl.length; i++) {
          const q = pl[i];
          if (q !== p && q.alive) {
            if (blind && !this.near(p, q.x, q.y, hideDist)) continue;
            if (dimR && !this.near(p, q.x, q.y, dimR)) continue;
            if (this.hazy && this.smoked(eye.x, eye.y, q.x, q.y, p, q)) continue;
          }
          rows.push(ps[i]);
        }
      }
      if (this.story) rows = this.story.rows(p, rows);      // V0.13：這個人看不到的人不送
      if (this.casino) rows = this.casino.rows(p, rows);    // V0.56：只送同一層、附近的人
      const a = p.ammo[p.w], w = WEAPONS[p.w], ks = this.kOf(p), cs = this.cOf(p);
      const msg = {
        t: this.tick, p: rows, sp, m: mm, zw: zw || undefined, bo, bd: bdm,
        me: {
          a: p.ack,
          st: r2(p.st), ex: p.ex,
          m: a ? a.mag : -1, r: a ? a.res : -1,
          ks,                                              // Q / E / C 裡沿用武器技能的那幾格（技能 id；角色自己的技能那幾格是 null）
          cds: [this.cdOf(p, ks, cs, 0, now), this.cdOf(p, ks, cs, 1, now), this.cdOf(p, ks, cs, 2, now)],   // 三格各自的冷卻（-1 = 那一格沒有技能）
          ch: p.sk === 1 ? Math.min(1, (now - p.skT) / SKILLS[p.skId].chargeTime) : 0,
          sk: p.sk, ss: p.sk === 1 ? p.skSlot : -1,        // 蓄力中：是哪一個技能欄
          fo: p.focus ? Math.max(0, r2(p.focus.until - now)) : 0,   // 瞄準眉心還剩幾秒
          // 角色技能的效果還剩幾秒（V0.9.4：持續施放中的 p.chan 也算——噴血流、升空）
          // V0.27：神樂、詠唱、無我、三千大世界（p.dn / p.muga / p.rt）排在最前面
          cf: p.dn || p.muga ? Math.max(0, r2((p.dn || p.muga).until - now)) : p.rt ? Math.max(0, r2(p.rt.t0 + (p.rt.k.charge && p.rt.kind === 'harae' ? p.rt.k.charge : p.rt.k.total || p.rt.k.windup) - now)) : p.hw ? Math.max(0, r2(p.hw.t0 + p.hw.k.charge - now)) : p.chan ? Math.max(0, r2(p.chan.until - now)) : p.bn ? Math.max(0, r2(p.bn.until - now)) : (p.buff ? Math.max(0, r2(p.buff.until - now)) : (p.regen ? Math.max(0, r2(p.regen.until - now)) : 0)),
          cfs: p.dn || p.muga || p.rt ? (p.dn || p.muga || p.rt).slot : p.hw ? p.hw.slot : (p.chan ? p.chan.slot : (p.bn ? p.bn.slot : (p.buff ? p.buff.slot : (p.regen ? p.regen.slot : (p.chold ? p.chold.slot : -1))))),     // 上面那個效果是哪一格的技能（-1 = 沒有）
          cfu: p.dn || p.muga || p.rt ? (p.dn || p.muga || p.rt).uid : p.hw ? uidOf(p.hw.k, p.hw.slot) : (p.chan ? p.chan.uid : (p.bn ? uidOf(p.bn.k, p.bn.slot) : (p.buff ? p.buff.uid : (p.regen ? p.regen.uid : (p.chold ? uidOf(p.chold.k, p.chold.slot) : -1))))),   // 那個技能的 uid
          rl: p.reloadEnd ? Math.max(0, r2((p.reloadEnd - now) / w.reload)) : 0,
          ra: p.alive ? 0 : Math.max(0, r2(Math.min(99, p.respawnAt - now))),
          ar: p.armor,
          sl: p.slots,
          th: p.thr.id ? [THROWABLES[p.thr.id].code, p.thr.n] : [0, 0],
          fb: blind ? r2(p.flashUntil - now) : 0,
          cb: p.combo
        }
      };
      if (p.chr.scales) msg.me.arm = [this.scaleBase(p), this.scaleCap(p)];      // V0.19：鱗片長得回來的上限、撿護甲片最多到多少
      // 角色被動（血之歡喜）：bl 層數、bh 已經幾秒沒造成傷害、mh 現在的生命上限（增益、減益會改它）
      if (p.bf) { msg.me.bl = p.bf.n; msg.me.bh = r1(Math.max(0, now - p.bf.last)); msg.me.mh = p.maxHp; }
      // 強化武器、飢餓狂暴（V0.7.1）：em / fz 還剩幾秒、emu / fzu 是哪一個技能（uid）。換了武器那一格不在畫面上，計時照樣送
      if (p.emp) { msg.me.em = Math.max(0, r2(p.emp.until - now)); msg.me.emu = p.emp.uid; }
      if (p.frz) { msg.me.fz = Math.max(0, r2(p.frz.until - now)); msg.me.fzu = p.frz.uid; }
      // 超速進擊（V0.7.2）：od 還剩幾秒、odu 是哪一個技能（uid）。這段時間那一格顯示剩餘時間，結束後才是冷卻
      if (p.od) { msg.me.od = Math.max(0, r2(p.od.until - now)); msg.me.odu = p.od.uid; }
      // 技能跟著武器變的角色：cdu 每一個技能（照 uid）的冷卻。切武器的那一下畫面先換技能，不用等伺服器回來才知道新的那幾格冷卻多久
      if (this.mode.skills !== false && CHARS.hasWeaponSkills(p.chr)) msg.me.cdu = p.ccd.map(t => Math.max(0, r2(t - now)));
      // 食人巫術：mh 現在的生命上限（無止境的飢餓會提高）、dk 這一條命吃掉幾個人（等級在快照那一列的角色狀態裡）
      if (p.chr.devour) { msg.me.mh = p.maxHp; msg.me.dk = p.dk; }
      const slow = this.slowOf(p) * this.lureMove(p);             // V0.12：連加速（craving 的階段、奪取的加成）也算在裡面，不是 1 就送
      if (slow !== 1) msg.me.cm = Math.round(slow * 1000) / 1000;                         // 站在別人的寒氣裡、被窸窣罩住（V0.8）：移動速度倍率（移動預測要用）
      // V0.8（巫妖）：vc 附屬技能（V）的冷卻；sr 陰影還要幾秒重新凝聚（0 = 陰影在）、sh 陰影還剩多少生命；
      //               dm 自己的視野變暗 [還剩幾秒, 看得到多遠]；fe 自己混亂還剩幾秒
      if (p.chr.aux && this.mode.skills !== false) msg.me.vc = Math.max(0, r2(p.ccd[p.chr.aux.cdUid] - now));
      if (p.chr.shade) { const s = p.sh; msg.me.sr = s && !s.up && p.alive ? Math.max(0, r1(s.reformAt - now)) : 0; msg.me.sh = s && s.up ? Math.ceil(s.hp) : 0; }
      if (p.dim) msg.me.dm = [Math.max(0, r2(p.dim.until - now)), p.dim.sight];
      if (p.fear) msg.me.fe = Math.max(0, r2(p.fear.until - now));
      // V0.9.2（狼之時刻）：mu 被震懾還剩幾秒；dg 衝刺之後還可以再衝 [技能的 uid, 還剩幾秒（衝刺中是 0）, 還可以再衝幾次]；
      //                       ry「熱身完畢」這一條命還剩幾次、wu 它的無敵還剩幾秒
      if (p.mute) msg.me.mu = Math.max(0, r2(p.mute.until - now));
      if (p.rd) msg.me.dg = [p.rd.uid, p.rd.until === Infinity ? 0 : Math.max(0, r2(p.rd.until - now)), p.rd.left];
      if (p.chr.rally) { msg.me.ry = Math.max(0, p.chr.rally.uses - p.ry); if (now < p.wuUntil) msg.me.wu = r2(p.wuUntil - now); }
      // V0.9.5（品牌經理這一類）：gd「保存神域」幾層、ob「漆黑之神的加護」幾層、mh 現在的生命上限；nd 自己被釘住還剩幾秒
      if (p.chr.domain) { msg.me.gd = p.gd; msg.me.mh = p.maxHp; }
      if (p.chr.oath) msg.me.ob = p.ob;
      if (p.nl) msg.me.nd = Math.max(0, r2(p.nl.until - now));
      // V0.10.1：pv [「保存」幾層, 下一次還要幾秒]、vw 誓約還剩幾秒、ls [被動「保存神域的宣告」還剩幾次, 生命還鎖幾秒]、nk 自己身上的釘的標記還剩幾秒
      if (p.chr.relic) msg.me.pv = [p.pv, p.alive ? Math.max(0, r1(p.pvAt - now)) : 0];
      if (p.vow) msg.me.vw = Math.max(0, r2(p.vow.until - now));
      if (p.chr.laststand) msg.me.ls = [Math.max(0, p.chr.laststand.uses - p.lsN), now < p.lsUntil ? r2(p.lsUntil - now) : 0];
      if (p.nmk) msg.me.nk = Math.max(0, r2(p.nmk.until - now));
      // V0.11（杜拉罕這一類）：mt [騎乘還剩幾秒（0 = 沒騎）, 騎乘的冷卻還剩幾秒]、gk 自己被破防（不能舉盾）還剩幾秒
      if (p.chr.mount && this.mode.skills !== false) msg.me.mt = [p.ride ? Math.max(0, r2(p.ride.until - now)) : 0, p.ride ? 0 : Math.max(0, r2(p.ccd[p.chr.mount.cdUid] - now))];
      if (now < p.gbUntil) msg.me.gk = r2(p.gbUntil - now);
      if (p.wt && now < p.wt.until) msg.me.wt = [p.wt.n, Math.max(0, r2(p.wt.until - now)), Math.round(p.wt.dealt * p.wt.n * 100), Math.round(p.wt.slow * p.wt.n * 100)];   // 自己身上的凋零（V0.9.1）：[幾層, 還剩幾秒, 傷害 −%, 移速 −%]
      // V0.9.4（血宴君王這一類）：ov 溢血護盾、hv 血稅幾層、fu 暴君的脈搏 [幾層, 還剩幾秒]、ud 不墜王座 [狀態還剩幾秒（0 = 不在狀態中）, 冷卻還剩幾秒]、
      //   tl 自己是誰的眷屬（君王的編號）、pn 自己被釘住還剩幾秒
      if (p.chr.overflow) msg.me.ov = p.ov;
      if (p.chr.harvest) msg.me.hv = p.hv;
      if (p.fu) msg.me.fu = [p.fu.n, Math.max(0, r2(p.fu.until - now))];
      if (p.chr.undying) msg.me.ud = [p.ud ? Math.max(0, r2(p.ud.until - now)) : 0, Math.max(0, r1(p.udAt - now))];
      if (p.thrall) msg.me.tl = p.thrall.lord;
      if (p.pin) msg.me.pn = Math.max(0, r2(p.pin.until - now));
      // 角色的飛行：fc 冷卻還剩幾秒（沒有飛行的角色、不能用技能的模式不送）
      if (p.chr.flight && this.mode.skills !== false) msg.me.fc = Math.max(0, r2(p.fcd - now));
      // V0.8.1（吸血鬼）：uc 終結技（R）的冷卻；hb / hbm 硬血甲冑還剩多少、上限（杯中滿溢生效中才送）
      if (p.chr.ult && this.mode.skills !== false) msg.me.uc = Math.max(0, r2(p.ccd[p.chr.ult.cdUid] - now));
      if (p.pm && p.pm.guard > 0) { msg.me.hb = p.hb; msg.me.hbm = p.pm.guard; }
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
      if (ro) msg.ro = this.story ? this.story.roster(p, ro) : ro;
      if (as) msg.as = as;
      if (fate.ft) msg.ft = fate.ft;
      if (fate.fd) msg.fd = fate.fd;
      if (fate.fb) msg.fb = fate.fb;
      if (xs) msg.xs = xs;                                        // V0.36
      if (this.testMatch) msg.tm = 1;                             // V0.36.2：這一場是測試場（不計戰績）
      this.fateMe(p, msg.me, now);                                // V0.33：fn（預見，只有本人）/ fv / fg
      if (this.story) { const sy = this.story.snap(p); if (sy) msg.sy = sy; }      // V0.13：劇本（每個人各自一份，有變才送；格式寫在 server/story.js 開頭）
      if (gr) msg.g = gr;
      if (p.itVer !== this.itVer) { msg.it = items || (items = this.itemList()); p.itVer = this.itVer; }
      if (p.fxVer !== this.fxVer) {
        msg.sm = smokes || (smokes = this.smokes.map(s => [s.x, s.y, s.r, r1(s.until - now)]));
        // 死亡留下的霧：[x, y, 半徑, 還剩幾秒, 留下霧的角色編號]
        msg.fg = fogs || (fogs = this.fogs.map(f => [f.x, f.y, f.r, r1(f.until - now), f.ch]));
        // 寒氣：[x, y, 半徑, 還剩幾秒, 武器是不是還插在這裡, 武器插著的角度, 留下寒氣的人]
        msg.fz = frosts || (frosts = this.frosts.map(f => [f.x, f.y, f.r, r1(f.until - now), f.stuck ? 1 : 0, r2(f.ang || 0), f.o].concat(f.ruin ? [1] : [])));      // 最後一個（V0.61）：1 = 黑紅色的霧（有才送）
        // V0.8（巫妖）留在場上的東西：[種類（見 ZONE）, x, y, 半徑, 還剩幾秒, 已經過了幾秒, 施放者, 是不是陰影放的, 方向, 扇形角度, 附加數字, 編號]
        //   附加數字：火浪 = 蔓延速度、漩渦與安息之臂 = 施放後幾秒才開始、黑影 = 幾秒擴散到底
        msg.zn = zones || (zones = this.zones.map(z => [z.kind, r1(z.x), r1(z.y), z.r, r2(z.until - now), r2(now - z.born), z.ctx.o, z.ctx.shade ? 1 : 0, r2(z.ang || 0), z.arc || 0, z.p1 || 0, z.id]));
        // 融合之線：[還剩幾秒, 施放者, 傳遞比例 %, 串著的人…]
        msg.lk = links || (links = this.links.map(g => [r2(g.until - now), g.o, Math.round(g.share * 100)].concat(g.ids)));
        // V0.8.1 血液擴散留下的血霧：[x, y, 半徑, 還剩幾秒, 主人]
        msg.ms = mists || (mists = this.mists.map(m => [m.x, m.y, m.r, r1(m.until - now), m.o]));
        p.fxVer = this.fxVer;
      }
      // V0.9.4：地上的血跡（被動 harvest；清單有變才送，版本另外算）：[編號, x, y, 還剩幾秒, 主人]
      if (p.stVer !== this.stVer) { msg.bs = stains || (stains = this.stains.map(s => [s.id, s.x, s.y, r1(s.until - now), s.o])); p.stVer = this.stVer; }
      // V0.10.1：場上的神域（很少、很小，有就每一次都送）：[主人, x, y, 半徑, 還剩幾秒]——中途走進視野的人靠它補畫
      if (this.fields.length) msg.gf = this.fields.map(f => [f.o, r1(f.x), r1(f.y), Math.round(f.r), r2(f.until - now)]);
      this.lureMe(p, msg.me, now);                                // V0.12：cv / cz / aj / bw / ed / eb / hz / ds
      this.hexMe(p, msg.me, now, lovers);                         // V0.16：pt / hr / lf / hf
      if (hex.hc) msg.hc = hex.hc;
      if (hex.hb) msg.hb = hex.hb;
      if (hex.hp) msg.hp = hex.hp;
      if (sx) msg.sx = sx;
      if (ab) msg.ab = ab;
      if (this.stacks.length || this.boxes.length || this.nights.length || this.yuleOn(p) || p.toy) this.yuleSnap(p, msg, dimR, now);      // V0.21：yc / yb / yx / yn / me.yu / yt / yd / yl
      if (this.wards.length || this.flames.length || this.worlds.length || this.mikoOn(p)) this.mikoSnap(p, msg, rows, dimR, now);      // V0.27：kw / kf / kz / me.of / mm / sn / sg
      if (this.sides) this.sides.snap(p, msg, rows, dimR);        // V0.22：hs / hg / hk / me.hq / hd；V0.41：hs
      if (this.casino) this.casino.snap(p, msg);                  // V0.56：cz 門的狀態、自己的會員等級（有變才送）
      if (this.radio) this.radio.snap(p, msg);                    // V0.35：rd 隊友說的話（敵人的封包裡沒有這一欄）
      if (this.orders) this.orders.snap(p, msg);                  // V0.42：cm 隊長、指令和回覆（只有自己這一隊的）
      if (p.fan || p.vex || this.rings.length) this.phSnap(p, msg, now);      // V0.43：rg / me.vf / me.vx
      this.goSnap(p, msg.me, now);                                // V0.45：gq / gl / bs2
      if (this.anyMae || p.lag) this.maeSnap(p, msg, now);      // V0.47：pd / vi / lo / me.sog / se / lg / mp
      if (this.anyMoth || p.ebb || p.grf || p.hym || p.tinn) this.mothSnap(p, msg, now);      // V0.51：mo / me.bn / me.gv / me.eb / me.gr
      if (this.anyRose || p.bls || p.rapt || p.rroot) this.roseSnap(p, msg, now);      // V0.62：bl / sw / me.rz
      if (this.anyWyrm || this.pools.length || p.vnm || p.lwOver) this.wyrmSnap(p, msg, now);      // V0.63：lw / vp / me.vn
      if (this.anyCar || p.tgt || p.esc || p.sear || this.missiles.length || this.ownSmoke) this.houndSnap(p, msg, now);      // V0.64：hdc / hdm / hdt / me.car / cab / esc / lkd / tg；sm 的第 5 欄
      this.bladeSnap(p, msg, rows, now);                          // V0.65：rq / vq / eq / ec / cq / me.hop / rs
      if (this.anyLunar) this.lunarSnap(p, msg, now);             // V0.66：mst / me.lu / lnc / lcb
      this.dcSnap(p, msg, now);                                   // V0.71：aid / me.med
      if (this.anyRuyi) this.ruyiSnap(p, msg, now);               // V0.68：ryu / me.yst
      if (this.anyImp) this.impSnap(p, msg, now);                 // V0.67：ig / me.ig / lf
      this.skinMe(p, msg.me, now);                                // V0.17：wr / fl
      if (this.tk) this.tkSnap(p, msg, now);                      // V0.60：tk 電車、me.tr
      if (this.tw) this.twSnap(p, msg, now);                      // V0.73：tw 炮擊和機槍、tc 新的彈坑
      if (this.lamp) this.operaSnap(p, msg, now);                 // V0.54：lm 水晶燈
      if (anyMask) this.maskFor(p, msg);                          // V0.17：偽裝中的人換成化名——這一步和下一步一定要是送出前的最後兩步
      if (this.lamp) this.larVeil(p, msg);                        // V0.54：lar；戴著半邊面具的敵人，狀態全部拿掉
      p.socket.emit('s', msg);
    }
  }

  cdOf(p, ks, cs, slot, now) {
    const id = ks[slot];
    if (id) return Math.max(0, r2(p.cd[id] - now));
    if (cs[slot] && p.rd && p.rd.k === cs[slot] && now < p.rd.until && !p.dash) return 0;      // 還可以再衝一次（V0.9.2）：這一格現在按得下去
    return cs[slot] ? Math.max(0, r2(p.ccd[cdKey(cs[slot], slot)] - now)) : -1;
  }

  // 加入時回給客戶端的房間資訊
  info(p) {
    return {
      mode: this.mode.id, map: this.map.id, legacy: this.legacy, team: this.sides ? p.team : undefined,
      loadout: p.lo, free: p.free, skills: this.kOf(p), slots: p.slots, ch: p.chr.id,
      boss: this.boss ? this.boss.pick || 'random' : undefined,
      story: this.story ? this.story.info() : undefined,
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
      case 'yule': { const r = this.debugYule(p, d); if (r) return r; break; }      // V0.21（server/yulefiend.js）
      case 'goliath': this.debugGoliath(p, d); break;                               // V0.45（server/goliath.js）
      case 'maestro': this.debugMaestro(p, d); break;                               // V0.47（server/maestro.js）
      case 'banshee': this.debugBanshee(p, d); break;                               // V0.51（server/banshee.js）
      case 'rose': this.debugRose(p, d); break;                                     // V0.62（server/rose.js）
      case 'wyrm': this.debugWyrm(p, d); break;                                     // V0.63（server/lindworm.js）
      case 'hound': { const r = this.debugHound(p, d); if (r) return r; break; }    // V0.64（server/hound.js）
      case 'blade': { const r = this.debugBlade(p, d); if (r) return r; break; }    // V0.65（server/blade.js）
      case 'minilove': this.debugDc(p, d); break;                                   // V0.71（server/minilove.js）
      case 'ruyi': this.debugRuyi(p, d); break;                                     // V0.68（server/ruyi.js）
      case 'imperial': this.debugImp(p, d); break;                                  // V0.67（server/imperial.js）
      case 'lunar': this.debugLunar(p, d); break;                                   // V0.66（server/lunar.js）
      case 'phantom': this.debugPhantom(p, d); break;                               // V0.43（server/phantom.js）
      case 'fate': this.debugFate(p, d); break;                                     // V0.33（server/fortuna.js）
      case 'miko': { const r = this.debugMiko(p, d); if (r) return r; break; }      // V0.27
      case 'trench': this.debugTrench(p, d); break;                                 // V0.73（server/trench.js）
      case 'tokyo': this.debugTokyo(p, d); break;                                   // V0.60（server/tokyo.js）
      case 'opera': this.debugOpera(p, d); break;                                   // V0.54（server/opera.js）
      case 'ctf': return this.ctf ? this.ctf.debug(p, d) : null;      // V0.69 奪旗（server/ctf.js）
      case 'clash': return this.sides && !this.heist && !this.ctf ? this.sides.debug(p, d) : null;      // V0.41 團隊擊倒賽（server/clash.js）
      case 'heist': return this.heist ? this.heist.debug(p, d) : null;      // V0.22 偷禮物模式（server/heist.js）
      case 'boss': return this.boss ? this.boss.debug(d) : null;      // V0.10 Boss 模式（server/boss.js）
      case 'story': return this.story ? this.story.debug(p, d) : null;      // V0.13 劇本模式（server/story.js）
      // ---- V0.9 喪屍模式 ----
      // zspawn：在 (x, y) 放一隻喪屍（kind = 'zombie' | 'infected'，不給 = 普通喪屍），回傳牠的編號；不算進這一波的數量
      // zfreeze：{ on } 喪屍停住不動（還是會被打）；zclear：場上的喪屍全部收掉（不算擊殺）；
      // wave：{ n } 直接跳到第 n 波開始前（下一個 tick 開始第 n 波；場上的喪屍清掉）；zhp：{ id, hp } 設定某一隻的生命
      case 'zspawn': {
        if (!this.horde || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return null;
        const kind = d.kind === 'infected' ? 'infected' : 'zombie';
        const z = this.horde.slot(kind);
        if (!z) return null;
        z.zai.sx = d.x; z.zai.sy = d.y; z.zai.st = now;
        this.spawn(z, { x: d.x, y: d.y });
        if (Number.isFinite(d.aim)) z.aim = d.aim;
        return { id: z.id };
      }
      case 'zfreeze': if (this.horde) this.horde.frozen = !!d.on; break;
      case 'zclear': if (this.horde) this.horde.clear(); break;
      case 'wave':
        if (this.horde && Number.isInteger(d.n) && d.n >= 1) {
          const h = this.horde;
          h.clear(); h.wave = d.n - 1; h.phase = 0; h.toSpawn = 0; h.nextAt = now;
        }
        break;
      case 'zhp': { const z = this.byId.get(d.id); if (z && z.zb && Number.isFinite(d.hp)) z.hp = d.hp; break; }
      // ---- V0.9.1（食腐者之王）----
      // wither：{ n, t } 直接設定自己身上的凋零層數（0 = 清掉；by = 誰疊的，預設自己）；corpse：{ x, y, age } 在那裡放一具屍體；
      // summon：{ x, y, n } 在那裡召喚 n 隻食腐者（要是有 'rite' 的角色），回傳 { ids }；bfreeze：{ on } 召喚物停住不動；bclear：召喚物全部收掉
      case 'wither': {
        const by = this.byId.get(Number.isInteger(d.by) ? d.by : p.id), W = by && by.chr.wither ? by.chr.wither : CHARS.get('carrion').wither;
        if (Number.isInteger(d.n) && d.n > 0 && W) p.wt = { n: Math.min(W.max, d.n), until: now + (Number.isFinite(d.t) ? d.t : W.time), dealt: W.dealt, slow: W.slow, by: by ? by.id : 0 };
        else if (d.n === 0) p.wt = null;
        break;
      }
      case 'corpse':
        if (Number.isFinite(d.x) && Number.isFinite(d.y)) { this.corpses.push({ id: Number.isInteger(d.id) ? d.id : 0, x: Math.round(d.x), y: Math.round(d.y), t: now - (Number.isFinite(d.age) ? d.age : 0) }); if (this.corpses.length > CORPSE_MAX) this.corpses.shift(); }
        break;
      case 'summon': {
        const k = CHARS.skillOfKind(p.chr, 'rite');
        if (!k || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return null;
        const br = this.brood || (this.brood = new Brood(this)), ids = [];
        for (let i = 0; i < (Number.isInteger(d.n) ? d.n : 1); i++) { const z = br.summon(p, d.x, d.y, k); if (z) ids.push(z.id); }
        return { ids };
      }
      case 'bfreeze': { const br = this.brood || (this.brood = new Brood(this)); br.frozen = !!d.on; break; }
      case 'bclear': if (this.brood) this.brood.clear(); break;
      // ---- V0.9.2（狼之時刻）----
      // mute：{ t } 自己被震懾 t 秒（0 = 清掉）；rally：{ n } 直接設定「熱身完畢」這一條命用掉幾次（0 = 補滿）、{ wu } 無敵幾秒（0 = 清掉）
      case 'mute':
        if (Number.isFinite(d.t) && d.t > 0) this.applyMute(p, this.byId.get(d.by) || null, d.t, now); else p.mute = null;
        break;
      case 'rally':
        if (Number.isInteger(d.n) && d.n >= 0) p.ry = d.n;
        if (Number.isFinite(d.wu)) p.wuUntil = d.wu > 0 ? now + d.wu : 0;
        break;
      // ---- V0.9.4（血宴君王）：monarch / stain / thrall，說明在 server/monarch.js 的 debugMonarch ----
      case 'monarch': case 'stain': case 'thrall': this.debugMonarch(p, d); break;
      // ---- V0.9.5（品牌經理）：domain / oath / nail，說明在 server/brandmgr.js 的 debugBrand ----
      case 'domain': case 'oath': case 'nail': this.debugBrand(p, d); break;
      // ---- V0.10.1：relic / nmark / laststand / bslow，一樣在 debugBrand ----
      case 'relic': case 'nmark': case 'laststand': case 'bslow': this.debugBrand(p, d); break;
      // ---- V0.11（杜拉罕）：ride / gbreak，說明在 server/dullahan.js 的 debugRider ----
      case 'ride': case 'gbreak': this.debugRider(p, d); break;
      // ---- V0.12（魅魔）：lure，說明在 server/succubus.js 的 debugLure ----
      case 'lure': this.debugLure(p, d); break;
      // ---- V0.17（皮行者）：skin / flee，說明在 server/skinwalker.js 的 debugSkin ----
      case 'skin': case 'flee': this.debugSkin(p, d); break;
      // ---- V0.19（環繞世界之蛇）：tail / hurt，說明在 server/serpent.js 的 debugSerpent ----
      case 'tail': case 'hurt': this.debugSerpent(p, d); break;
      // ---- V0.36（神父）：xnail / xclose / xclear，說明在 server/priest.js 的 debugPriest ----
      case 'xnail': case 'xclose': case 'xclear': case 'xphase': this.debugPriest(p, d); break;
      // ---- V0.16（魔彈射手）：pact / hexfire / hexload，說明在 server/marksman.js 的 debugHex ----
      case 'pact': case 'hexfire': case 'hexload': this.debugHex(p, d); break;
      case 'armor': if (Number.isFinite(d.v)) p.armor = d.v; break;
      case 'noinvuln': p.invulnUntil = 0; break;
      case 'cd0': p.cd = zeroCd(); p.ccd = this.zeroCcd(p); p.fcd = 0; p.thrNext = 0; p.grabImmuneUntil = 0; p.udAt = 0; if (p.hop) p.hop = { n: p.chr.nonlinear.charges, at: 0 }; break;
      case 'supplies': this.supplyAt = this.supplyAt.map(() => 0); break;
      case 'ammo': {
        const a = p.ammo[p.w];
        if (a && Number.isInteger(d.mag) && Number.isInteger(d.res)) { a.mag = d.mag; a.res = d.res; }
        break;
      }
      case 'blood':                                       // 被動的層數（n）、已經幾秒沒造成傷害（idle）、強制減益（force，飢餓狂暴結束後的那一項）
        if (p.bf) {                                       // V0.8.1：keep = 直接設定保留到死亡的增益（0 = 清掉杯中滿溢；層數還在 90 以上會馬上再拿到）、hb = 硬血甲冑
          if (Number.isFinite(d.n)) p.bf.n = Math.max(0, Math.min(p.bf.P.max, Math.round(d.n)));
          if (Number.isInteger(d.keep)) p.bf.keep = d.keep & 15;
          if (Number.isFinite(d.idle)) p.bf.last = now - d.idle;
          if (Number.isInteger(d.force)) p.bf.force = Math.max(0, Math.min(p.bf.P.debuffs.length, d.force));
          p.bf.stage = this.feastStage(p.bf, now);
          this.syncFeast(p);
          if (Number.isFinite(d.hb)) p.hb = Math.max(0, Math.min(p.pm ? p.pm.guard : 0, Math.round(d.hb)));     // 硬血甲冑（V0.8.1）
        }
        break;
      case 'reset':
        this.releaseAll(p);
        p.bn = null;
        if (p.thrown || this.frosts.some(f => f.o === p.id)) {      // 擲出去的武器、留下的寒氣一起收掉
          this.spears = this.spears.filter(s => s.o !== p.id); this.frosts = this.frosts.filter(f => f.o !== p.id); this.fxVer++;
        }
        p.hw = null; p.thrown = false; p.dk = 0; p.eat = null; p.chill = 1;
        p.emp = null; p.frz = null; p.bleeds = null; p.od = null; p.bashAt = 0;
        // V0.8（巫妖）：自己放在場上的東西和靈線收掉，身上的咒印、變暗、混亂清掉，回到第一套，陰影重新凝聚
        if (this.zones.some(z => z.ctx.o === p.id)) { this.zones = this.zones.filter(z => z.ctx.o !== p.id); this.fxVer++; }
        for (const g of this.links.filter(x => x.o === p.id)) this.endLink(g);
        if (p.link) this.unlink(p);
        p.mk = null; p.dim = null; p.fear = null; p.xPressT = -1; p.vPressT = -1; p.setAt = 0;
        p.wt = null; p.rcAt = 0;                          // V0.9.1：凋零、血肉回收
        p.rd = null; p.ry = 0; p.wuUntil = 0; p.mute = null;   // V0.9.2：可以再衝、熱身完畢、震懾
        // V0.9.4：溢血護盾、血稅、脈搏、不墜王座、撲擊、持續施放、被釘住全部清掉；自己的血跡收掉；還沒生效的眷屬身分取消
        this.clearMonarch(p); p.thrallNext = null;
        if (this.stains.some(s => s.o === p.id)) { this.stains = this.stains.filter(s => s.o !== p.id); this.stVer++; }
        this.brandClear(p); this.brandSpawn(p);           // V0.9.5：自己放的釘雨、衝擊波、釘子收掉；兩個被動回到剛出生的層數
        this.clearRider(p);                               // V0.11：下馬、連斬、破防
        this.lureReset(p);                                // V0.12：自己的飛吻、深淵、香霧收掉；階段回到剛出生、身上的魅惑等狀態清掉
        this.hexClear(p, true); this.hexSweep(p); this.clearSkin(p); this.serpentClear(p); this.serpentSweep(p); this.yuleClear(p); this.yuleSweep(p); this.mikoClear(p); this.mikoSweep(p); this.fateClear(p);         // V0.17；V0.16：自己的魔彈、傾洩魔彈、彈道上的火收掉；契約重新抽、身上的火熄滅
        this.priestClear(p); this.priestSweep(p);         // V0.36
        this.warClear(p);                                 // V0.50
        this.debugPhantom(p, { clear: 1 });               // V0.43
        this.debugBanshee(p, { clear: 1 });               // V0.51
        this.debugRose(p, { clear: 1 });                  // V0.62
        this.debugWyrm(p, { clear: 1 });                  // V0.63
        this.debugHound(p, { clear: 1 });                 // V0.64
        this.debugBlade(p, { clear: 1 }); this.bladeSweep(p);      // V0.65
        this.debugLunar(p, { clear: 1 }); this.lunarSweep(p);      // V0.66
        this.debugImp(p, { clear: 1 });                   // V0.67
        this.debugMaestro(p, { clear: 1 });               // V0.47
        if (this.brood) for (const z of this.brood.pool) if (z.alive && z.mo === p.id) this.brood.crumble(z, 0);
        if (p.gi) { p.gi = 0; this.syncSkills(p); }
        p.sh = p.chr.shade && p.alive ? this.newShade(p) : null;
        if (p.hl) { p.maxHp = Math.max(1, p.maxHp - p.hg.hpAdd); p.hl = 0; p.hg = CHARS.hungerMods(null, 0); }   // 無止境的飢餓回到第 0 級
        // V0.8.1（吸血鬼）：飛行中的血團、留下的血霧收掉；杯中滿溢、硬血甲冑回到沒有
        if (this.globs.some(g => g.o === p.id) || this.mists.some(m => m.o === p.id)) { this.globs = this.globs.filter(g => g.o !== p.id); this.mists = this.mists.filter(m => m.o !== p.id); this.fxVer++; }
        p.rPressT = -1; p.hb = 0; p.hbz = 0;
        if (p.bf) { p.bf.n = 0; p.bf.acc = 0; p.bf.stage = 0; p.bf.force = 0; p.bf.keep = 0; p.bf.last = now; p.bf.dec = p.bf.rg = p.bf.dr = 0; this.syncFeast(p); }
        if (p.alive) p.hp = p.maxHp;
        p.stunUntil = 0; p.swing = null; p.blocking = false; p.sk = 0; p.focus = null; p.landUntil = 0; p.chold = null;
        p.cd = zeroCd(); p.ccd = this.zeroCcd(p); p.fcd = 0; p.fPressT = -1; p.lz = 0; p.buff = null; p.regen = null; p.altPressT = -1;
        p.reloadEnd = 0; p.invulnUntil = 0; p.kvx = 0; p.kvy = 0; p.st = p.eq.stMax; p.ex = 0;
        p.firePressT = -1; p.swapUntil = 0; p.lockUntil = 0; p.flinchUntil = 0; p.flashUntil = 0; p.grabImmuneUntil = 0;
        p.kPressT = [-1, -1, -1]; p.thrPressT = -1; p.thrNext = 0; p.chainStep = -1; p.bloom = 0;
        p.combo = 0; p.comboShot = 0; p.armor = this.scaleBase(p); p.hFrom = this.tick;
        for (let i = 0; i < WEAPONS.length; i++) {
          if (p.ammo[i]) { p.ammo[i].mag = WEAPONS[i].mag; p.ammo[i].res = this.resCap(p, i); }
          p.nextFire[i] = 0;
        }
        break;
      case 'crit': if (d.mode === 'off' || d.mode === 'always' || d.mode === 'normal') this.critMode = d.mode; break;
      case 'loadout':                                     // 立刻換成指定的配置（正式環境只能在大廳改）
        p.free = false; p.lo = Loadout.normalize(d.loadout, { testChars: true }); this.equip(p); p.w = p.slots[0]; this.syncSkills(p);
        p.hp = Math.min(p.hp, p.maxHp); this.rosterDirty = true;      // 配置裡的角色可能變了：名單要重送
        break;
      case 'char':                                        // 立刻換角色（正式環境只能在大廳的配置裡選；這裡連退役的基礎體格也能換）
        if (CHARS.has(d.id)) {
          p.freeC = d.id;
          if (!p.free) p.lo.c = d.id;
          const w0 = p.w; this.equip(p); if (!p.slots || p.slots.indexOf(w0) >= 0) p.w = w0;
          if (!this.canCarry(p, p.w)) p.w = p.slots ? p.slots[0] : FISTS;
          this.syncSkills(p); this.bladeSpawn(p); this.lunarSpawn(p); this.impSpawn(p); if (p.chr.serene || p.chr.strings) this.anyRuyi = true;
          p.hp = Math.min(p.hp, p.maxHp); p.ccd = this.zeroCcd(p); p.buff = null; p.regen = null; p.chold = null; p.emp = null; p.frz = null; this.rosterDirty = true;
        }
        break;
      case 'skills':                                      // 把保留下來的武器技能放進 Q / E / C（k: 三格的技能 id，null = 那一格照角色）
        if (Array.isArray(d.k)) { const k = Loadout.skillPicks(d.k); p.testK = k.some(Boolean) ? k : null; this.equip(p); }
        else if (d.k === null) { p.testK = null; this.equip(p); }
        break;
      case 'kit':                                         // 指定帶哪幾把武器（w: 武器 id 清單；null = 照角色），測試保留下來的武器用
        if (Array.isArray(d.w)) {
          const list = [];
          for (const id of d.w) if (WIDX[id] !== undefined && (WEAPONS[WIDX[id]].type === 'gun' || WEAPONS[WIDX[id]].type === 'melee') && list.indexOf(WIDX[id]) < 0) list.push(WIDX[id]);
          p.testW = list.length ? list : null;
        } else if (d.w === null) p.testW = null;
        if (Array.isArray(d.k)) { const k = Loadout.skillPicks(d.k); p.testK = k.some(Boolean) ? k : null; }
        this.equip(p); p.w = p.slots ? p.slots[0] : p.w; p.swapUntil = 0; this.syncSkills(p);
        break;
      case 'weapon':                                      // 直接把指定的武器放到手上（加進武器清單）
        if (WIDX[d.id] !== undefined && (WEAPONS[WIDX[d.id]].type === 'gun' || WEAPONS[WIDX[d.id]].type === 'melee')) {
          const idx = WIDX[d.id];
          if (p.slots && p.slots.indexOf(idx) < 0) { p.slots.push(idx); p.testW = p.slots.slice(); }
          this.setWeapon(p, idx); p.swapUntil = 0;
        }
        break;
      case 'aimd': if (Number.isFinite(d.d)) p.aimD = d.d; break;
      case 'hunger':                                      // 直接設定這一條命吃掉幾個人（n）：「無止境的飢餓」的等級與生命上限跟著重算（不送升級事件）；full = 補滿血
        if (Number.isInteger(d.n) && d.n >= 0 && p.chr.devour) {
          const old = p.hg;
          p.dk = d.n;
          p.hl = p.chr.hunger ? CHARS.hungerLevel(p.chr.hunger, p.dk) : 0;
          p.hg = CHARS.hungerMods(p.chr.hunger, p.hl);
          p.maxHp = Math.max(1, p.maxHp + p.hg.hpAdd - old.hpAdd);
          p.hp = d.full ? p.maxHp : Math.min(p.hp, p.maxHp);
        }
        break;
      // ---- V0.8（巫妖）----
      case 'mark':                                        // 直接設定身上的咒印層數（n；0 = 清掉）
        if (Number.isInteger(d.n) && d.n >= 0) p.mk = d.n > 0 ? { n: Math.min(3, d.n), until: now + (Number.isFinite(d.t) ? d.t : 8) } : null;
        break;
      case 'set':                                         // 直接換到第幾套技能組（i：0 或 1）
        if (p.chr.sets && (d.i === 0 || d.i === 1)) { p.gi = d.i; p.setAt = 0; this.syncSkills(p); }
        break;
      case 'shade':                                       // 陰影：hp = 設定還能挨多少；down = true 打散（t = 幾秒後重新凝聚）；up = true 立刻凝聚
        if (p.sh) {
          if (Number.isFinite(d.hp)) p.sh.hp = d.hp;
          if (d.down && p.sh.up) { this.breakShade(p, 0); if (Number.isFinite(d.t)) p.sh.reformAt = now + d.t; }
          if (d.up && !p.sh.up) p.sh.reformAt = now;
        }
        break;
      case 'thr':
        if (THROWABLES[d.id]) { p.freeT = d.id; p.thr = { id: d.id, n: Number.isInteger(d.n) ? d.n : THROWABLES[d.id].count }; p.thrNext = 0; }
        break;
      case 'lag': p.lagOverride = Number.isFinite(d.ms) ? d.ms : null; break;
      case 'flash': p.flashUntil = now + (Number.isFinite(d.t) ? d.t : 1); break;
      case 'kills': if (Number.isInteger(d.n)) { p.kills = d.n; this.rosterDirty = true; } break;
      case 'item':                                        // 在指定位置放一個掉落物
        if (KIND[d.kind] && d.kind !== 'weapon' && Number.isFinite(d.x) && Number.isFinite(d.y)) {
          let sub = 0;
          const mag = 0, res = 0;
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
      act: this.actOf(p, now), skId: p.sk === 1 ? p.skId : null, air: !!p.air, focus: !!p.focus, aimD: p.aimD,
      armor: p.armor, combo: p.combo, streak: p.streak, flags: this.flagsOf(p, now),
      fs: p.fs ? { id: p.fs.id, target: p.fs.target, n: p.fs.n, t: now - p.fs.t0 } : null,
      grabbedBy: p.grabbedBy, dash: !!p.dash, slots: p.slots, k: this.kOf(p), cs: this.cOf(p).map(k => (k ? k.kind : null)), thr: { id: p.thr.id, n: p.thr.n },
      flashed: Math.max(0, p.flashUntil - now), lo: p.lo, free: p.free,
      items: this.items.size, grenades: this.grenades.length, smokes: this.smokes.length,
      match: { state: this.match.state, round: this.match.round, left: this.match.endsAt ? this.match.endsAt - now : -1, map: this.map.id, mode: this.mode.id },
      crit: this.critMode, rw: this.rewindTicks(p),
      chr: p.chr.id, maxHp: p.maxHp, ccd: p.ccd.map(t => Math.max(0, t - now)), buff: p.buff ? p.buff.until - now : 0, regen: p.regen ? p.regen.left : 0,
      emp: p.emp ? p.emp.until - now : 0, frz: p.frz ? p.frz.until - now : 0, bleeds: p.bleeds ? p.bleeds.map(b => ({ a: b.a, left: b.until - now })) : null,
      csn: this.cOf(p).map(k => (k ? k.name : null)),
      fcd: Math.max(0, p.fcd - now), fly: !!(p.air && p.air.fly),
      bf: p.bf ? { n: p.bf.n, stage: p.bf.stage, mask: p.bf.mask, idle: now - p.bf.last, force: p.bf.force, keep: p.bf.keep } : null, bn: p.bn ? p.bn.until - now : 0,
      hb: p.hb, globs: this.globs.map(g => ({ o: g.o, x: g.x, y: g.y, left: g.left })), mists: this.mists.map(m => ({ x: m.x, y: m.y, r: m.r, left: m.until - now, o: m.o })),
      hw: !!p.hw, thrown: p.thrown, dk: p.dk, eat: p.eat ? p.eat.left : 0, chill: p.chill, blocking: p.blocking,
      hl: p.hl, hg: p.hg, od: p.od ? p.od.until - now : 0, bashAt: Math.max(0, p.bashAt - now),
      gi: p.gi, shade: p.sh ? { x: p.sh.x, y: p.sh.y, hp: p.sh.hp, up: p.sh.up, q: p.sh.q.length, reform: p.sh.up ? 0 : p.sh.reformAt - now } : null,
      mk: p.mk ? p.mk.n : 0, dim: p.dim ? p.dim.until - now : 0, fear: p.fear ? p.fear.until - now : 0, link: p.link ? p.link.ids.slice() : null,
      zones: this.zones.map(z => ({ kind: z.kind, x: z.x, y: z.y, r: z.r, left: z.until - now, o: z.ctx.o, shade: z.ctx.shade })),
      links: this.links.map(g => ({ o: g.o, share: g.share, ids: g.ids.slice(), left: g.until - now })),
      spears: this.spears.map(s => ({ o: s.o, ph: s.ph, x: s.x, y: s.y, left: s.left })), frosts: this.frosts.map(f => ({ x: f.x, y: f.y, r: f.r, left: f.until - now, stuck: f.stuck })),
      chold: !!p.chold, collapses: this.collapses.length, fogs: this.fogs.map(f => ({ x: f.x, y: f.y, r: f.r, left: f.until - now })),
      // V0.9.1（食腐者之王）
      wt: p.wt && now < p.wt.until ? { n: p.wt.n, left: p.wt.until - now, by: p.wt.by } : null, phase: !!p.eq.phase, zb: p.zb, mo: p.mo,
      corpses: this.corpses.map(c => ({ id: c.id, x: c.x, y: c.y, age: now - c.t })),
      brood: this.brood ? this.brood.pool.filter(z => z.alive).map(z => ({ id: z.id, mo: z.mo, x: z.x, y: z.y, hp: z.hp, left: z.until - now })) : [],
      altar: this.zones.filter(z => z.kind === ZONE.ALTAR).map(z => ({ id: z.id, o: z.ctx.o, x: z.x, y: z.y, up: !!z.up, left: z.until - now })),
      // V0.9.2（狼之時刻）
      rd: p.rd ? { left: p.rd.left, t: p.rd.until - now, uid: p.rd.uid } : null, ry: p.ry, wu: Math.max(0, p.wuUntil - now), mute: p.mute ? p.mute.until - now : 0,
      ghost: !!(p.air && p.air.ghost), lock: Math.max(0, p.lockUntil - now), chain: p.chainStep,
      // V0.9.4（血宴君王）：ov、hv、fu、ud、udcd、pn、chan、pin、thrall、thrallNext、stains
      ...this.debugMonarchState(p),
      // V0.9.5（品牌經理）：gd、ob、chase、nl、seq、vault、hails、rifts、nails
      ...this.debugBrandState(p),
      // V0.11（杜拉罕）：ride、gbreak、bh、moving
      ...this.debugRiderState(p),
      // V0.12（魅魔）：cvK、cvS、charm、abj、bow、envd、envy、hz、des、kisses、pits
      ...this.debugLureState(p),
      // V0.16（魔彈射手）：mz、mc、md、pt、hxf、reload、bolts、pours、trails
      ...this.debugHexState(p),
      // V0.17（皮行者）：skin、wr、don、top、flee、decoys
      ...this.debugSkinState(p),
      // V0.19（環繞世界之蛇）：scales、slam、point、tails
      ...this.debugSerpentState(p),
      // V0.36（神父）：xn、xc、xh、hm、hmStep、xt、xe
      ...this.debugPriestState(p),
      // V0.21（聖誕魔人）：yule
      ...this.debugYuleState(p),
      // V0.27（巫女）：miko
      ...this.debugMikoState(p),
      // V0.33（福爾圖娜）：fate、tied、dst、cov、goldAt、covAt、blm、bld、asn、ties
      ...this.debugFateState(p),
      // V0.43（魅影）：fan、msk、scar、bless、prey、unb、orb、fur、vex、rings
      ...this.debugPhantomState(p),
      // V0.51（女妖）：tears、bursts、moth、mothLock、grief、noheal、halfheal、keen
      ...this.debugBansheeState(p),
      ...this.debugRoseState(p),                         // V0.62：bliss、blissLeft、blissLock、rapt、root、glee、swell
      ...this.debugDcState(p),                           // V0.71：aid、med、bleed（每個來源疊幾層）、sear
      ...this.debugRuyiState(p),                         // V0.68：jade、jadeMax、serene、boons
      ...this.debugImpState(p),                          // V0.67：ward、wardRun、rush、rage
      ...this.debugLunarState(p),                        // V0.66：luster、murky、combo、lance、leap、lances
      ...this.debugWyrmState(p),                         // V0.63：wyrm、sc、scHurt、venom、vps、squeeze、over、pools
      ...this.debugHoundState(p),                        // V0.64：car、spool、cab、tag、esc、escLock、missiles、cans
      // V0.45（歌利亞）：go
      go: this.debugGoliathState(p),
      // V0.47（樂團指揮）：pod、play、nx、dc、sgF、sgE、lag、hes
      ...this.debugMaestroState(p),
      // V0.54（歌劇院）：lar、lamp、lars、masks
      ...this.debugOperaState(p), ...this.debugTokyoState(p), ...this.debugTrenchState(p)
    };
  }
}

// V0.9.4：把 server/monarch.js 的函式加到 Room.prototype 上（血宴君王這一類角色的被動與技能）
Monarch.install(Room, { EPS, DASH_STEP, angDiff, normAngle, r1, r2, uidOf, cdKey, skillW });
// V0.9.5：把 server/brandmgr.js 的函式加到 Room.prototype 上（品牌經理這一類角色的被動與技能）
Brand.install(Room, { EPS, DASH_STEP, angDiff, normAngle, r1, r2, uidOf, cdKey, skillW, charW });
// V0.11：把 server/dullahan.js 的函式加到 Room.prototype 上（杜拉罕這一類角色的騎乘、衝撞、連斬）
Rider.install(Room, { EPS, r1, r2, uidOf, skillW, charW });
// V0.12：把 server/succubus.js 的函式加到 Room.prototype 上（魅魔這一類角色的階段、魅惑、六種技能）
Lure.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW });
// V0.17：把 server/skinwalker.js 的函式加到 Room.prototype 上（皮行者這一類角色的剝皮、偽裝、學舌、撕皮）
Skin.install(Room, { EPS, r1, r2, uidOf, cdKey });
// V0.21：把 server/yulefiend.js 的函式加到 Room.prototype 上（聖誕魔人這一類角色的驚惶、禮物、煙囪、陷阱、驚魂夜）
Yule.install(Room, { EPS, r1, r2, uidOf, cdKey, charW, angDiff });
// V0.27：把 server/miko.js 的函式加到 Room.prototype 上（巫女這一類角色的供奉、看穿、結界、淨化、三千大世界）
// V0.33：把 server/fortuna.js 的函式加到 Room.prototype 上（福爾圖娜這一類角色的連結、盟約、預見）
Fate.install(Room, { EPS, r1, r2, uidOf, cdKey });
Miko.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW, angDiff });
// V0.19：把 server/serpent.js 的函式加到 Room.prototype 上（環繞世界之蛇這一類角色的踹到牆、巨尾、鱗片）
Serpent.install(Room, { EPS, r1, r2, nextAttackAt });
// V0.16：把 server/marksman.js 的函式加到 Room.prototype 上（魔彈射手這一類角色的瞄準、契約、三種技能）
Hex.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW, normAngle, angDiff });
require('./body').install(Room, { angDiff });      // 不是小圓的受擊形狀（環繞世界之蛇的站立圖）
Phantom.install(Room, { EPS, r1, r2, uidOf, cdKey, charW, nextAttackAt, angDiff });      // V0.43：魅影（要排在 body 後面：它包了 stepEq）
Awe.install(Room);      // V0.50
Goliath.install(Room, { EPS, r1, r2, uidOf, cdKey, charW, skillW, nextAttackAt, angDiff });      // V0.45：歌利亞（它包了 lureMove、slowOf、interrupt、applyCharm…，要排在那些檔案後面）
Maestro.install(Room, { EPS, r1, r2, uidOf, cdKey });      // V0.47：樂團指揮（要排在魅影後面：它包了 steadfast、lureMove、slowOf、attackCd、hitROf…）
Moth.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW });      // V0.51：女妖（它包了 canHeal、silence，要排在血宴君王後面、神父前面）
Rose.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW });      // V0.62：快樂玫瑰（它包了 lureMove，要排在神父前面）
Hound.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW, angDiff });      // V0.64：獵犬（它包了 stepEq、lureMove、attackCd、applyFear…，要排在 body、魅影、樂團指揮後面，神父前面）
Tokyo.install(Room, { EPS, r1, r2 });              // V0.60：東京
Trench.install(Room, { EPS, r1, r2, angDiff });    // V0.73：戰壕
Opera.install(Room, { EPS, r1, r2 });              // V0.54：歌劇院
Admin.install(Room);                               // V0.36.2：管理員指令
Priest.install(Room, { EPS, r1, r2, uidOf, cdKey, charW, nextAttackAt, angDiff });      // V0.36：要排在最後面（它包了 steadfast、sealable、covHit、sightOf、lureMove、modsOf）
Wyrm.install(Room, { EPS, r1, r2, angDiff });      // V0.63：林德蠕龍（排在最後：它包了受擊形狀那幾個、lureMove、slowOf、sightOf 和會送事件的負面狀態）
Blade.install(Room, { EPS, r1, r2, angDiff });      // V0.65：利刃（排在林德蠕龍後面：它也包了受擊形狀那幾個、slowOf、heal、meleeArc）
Lunar.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW, angDiff });      // V0.66：月面騎士（排在最後：它包了 applyFear、applyCharm、applyFlee、panic、mothDaze、silence、interrupt）
Imp.install(Room, { EPS, r1, r2, uidOf, cdKey, skillW, angDiff });      // V0.67：禁軍（排在月面騎士後面：它包了 steadfast、silence、interrupt）
Ruyi.install(Room, { EPS, r1, r2, uidOf, cdKey });      // V0.68：如意（排在最後：高山流水包了所有負面狀態的入口）
Dc.install(Room, { EPS, r1, r2, uidOf, cdKey, charW });      // V0.71：傷害控制（排在最後：它包了 slowOf、interrupt、endGrab 和會送事件的控制）

module.exports = { Room, STATE, KIND };
