/*
 * PIXEL ARENA - 主程式：遊戲迴圈、鏡頭、把伺服器事件變成畫面與聲音
 *
 * 這裡不做任何判定。命中、傷害、暴擊、連段、技能、投擲物、撿拾、回合結果全部由伺服器決定，
 * 客戶端只把快照與事件變成動畫、特效、聲音和 HUD。
 * 地圖一律在用到的時候讀 PA.MAP（換地圖後就是新的那張）；武器的表現看 PA.WEAPONS 的屬性，不寫死編號。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, W = PA.WEAPONS;
  var SK = PA.SKILLS || {}, SKC = PA.SKILL_BY_CODE || {}, ACT = PA.ACT || {}, TH = PA.THROWABLES || {};
  var FX = PA.FX, View = PA.View, Net = PA.Net, HUD = PA.HUD, Input = PA.Input, Audio = PA.Audio, Render = PA.Render, Settings = PA.Settings;
  var Touch = PA.Touch;                                // 手機觸控（touch.js）：只負責把手指變成輸入位元與瞄準角度

  var canvas, overlay, og, vignette, hurtEl, flashEl;
  var scale = 3, rect = { x: 0, y: 0, w: 480, h: 270 }, dpr = 1;
  var cam = { x: 0, y: 0 }, camF = { x: PA.MAP.PW / 2, y: PA.MAP.PH / 2 }, camSnap = true;
  var vis = {}, corpses = [], lastNum = {};
  var CORPSE_MAX = 24, EMPTY = [];
  var viewZ = 1, zoomHold = 0;                         // 視野倍率（全員——處刑！、瞄準眉心會放大）
  var aimPt = { x: 0, y: 0 }, aimDist = 0;             // 準心指的世界座標、離自己多遠
  var aim = 0, acc = 0, lastT = 0, frames = 0, fpsT = 0, fps = 0;
  var hitMark = 0, killMark = false, critMark = false;
  var state = {
    ents: [], vis: vis, corpses: corpses, corpseN: 0, cam: cam, now: 0, supplies: 0, me: null,
    items: EMPTY, nearItem: 0, grenades: EMPTY, smokes: EMPTY, smokeNow: 0, fogs: EMPTY, fogNow: 0, peek: null, aimPt: null,
    frosts: EMPTY, frostNow: 0, spears: [],              // 寒氣、飛行中的長戟（溫迪戈的毀滅之戟）
    zones: EMPTY, zoneNow: 0, links: EMPTY, dim: null,   // 巫妖留在場上的法術、融合之線、自己的視野變暗（V0.8）
    mists: EMPTY, mistNow: 0,                            // 血液擴散留下的血霧（V0.8.1）
    stains: EMPTY, stainNow: 0                           // 地上的血跡（V0.9.4，被動 harvest）
  };
  var dimK = 0, dimSight = 80, dimO = { x: 0, y: 0, sight: 80, k: 0 };      // 視野變暗的濃度（淡入淡出）
  var LICH = { firewave: 1, whisper: 1, gravearms: 1, vortex: 1, dread: 1, tether: 1 };   // 巫妖的六種技能（V0.8）
  var WITHER_FL = FL.WITHER1 | FL.WITHER2;                // 凋零（V0.9.1，食腐者之王的枯朽法術）
  var MONARCH = { feed: 1, cocoon: 1, torrent: 1, lash: 1, pikes: 1 };      // 血宴君王的五種技能（V0.9.4）
  var spearOf = {};                                    // 主人編號 → 他擲出去、還在飛的那一把（state.spears 裡的同一個物件）
  var myLast = { x: PA.MAP.PW / 2, y: PA.MAP.PH / 2 };  // 自己最後的位置（死亡時鏡頭留在這裡）
  // 每幀重複使用的物件，避免一直配置新的
  var names = {}, prompt = { x: 0, y: 0, text: '', color: '' }, peek = { x: 0, y: 0, r: 30 }, mouseO = { x: 0, y: 0 }, mv = { x: 0, y: 0 };
  var ovl = { og: null, w: 0, h: 0, k: 1, names: names, showNames: true, mouse: null, spread: 0, hitMark: 0, killMark: false, critMark: false, prompt: null };
  var hudS = { skills: null, cds: null, th: null, slots: null, mode: null, ss: -1, fo: 0, maxHp: 100, stMax: 100, char: null, cc: -1, cf: 0, bl: 0, bh: 0, ps: 0, dk: 0, vc: -1, gi: 0, sr: 0, shp: 0, fe: 0, wt: null, dg: null, ry: -1, wu: 0, ov: -1, hv: -1, fu: null, ud: null, tl: 0, pn: 0 };
  // 吸血鬼的增益、減益各用什麼顏色（特效、飄字、HUD 都用這一組）：硬血術、飽腹感、優雅的晚宴；血渴、迫切的飢餓、劇烈的渴望
  var BUFF_COL = ['#c8102e', '#ff6b7a', '#f2c037', '#ff2a3c'], DEBUFF_COL = ['#9aa3b8', '#b668e8', '#ff3b40', '#ff3b40'];
  var slotCache = { key: '', list: [] };
  var lastMatchState = -1, inputWanted = false;

  function nowS() { return performance.now() / 1000; }
  function V(id) {
    return vis[id] || (vis[id] = {
      x: 0, y: 0, has: false, walk: 0, moving: false, idle: Math.random() * 2,
      hurtT: -9, hurtDir: 0, hurtPow: 1, swingT: -9, swingW: 0, swingSide: 1, swingStep: 0, swingFin: false, arcDone: true,
      shotT: -9, skT: -9, chargeT: -9, chargedCue: false, spawnT: -9, dripT: 0, stepT: 0,
      grabT: -9, grabCode: 0, grabTarget: 0, punchT: -9, punchSide: 1, punchFin: false, downBy: 0, downAng: 0, ghostT: -9, dashT: -9,
      dashCode: 0, dashPow: 1, chargeCode: 0, leap: null, airH: 0, airK: 0, landT: -9, focusT: -9, fxT: 0, rumbleT: 0,
      moteT: 0, moteN: 0, chewT: 0,
      castT: -9, castDark: false, shx: 0, shy: 0, shOk: false, shHurtT: -9, lichT: 0, pfl: 0,     // V0.8（巫妖）：施法的動作、陰影的位置（補間）、陰影挨打、上一幀的旗標
      // V0.9.4（血宴君王）：windUid 正在蓄力的技能、chanUid / chanT 正在持續施放的技能和開始的時間、volT / volA 上一輪長槍射出去的時間和角度、
      // sprayLen 血流現在多長、pps 上一幀的角色狀態、regT 身上冒小東西的計時
      windUid: -1, chanUid: -1, chanT: -9, volT: -9, volA: 0, sprayLen: 0, pps: 0, regT: 0
    });
  }
  var nameCache = {};                                  // 玩家離開後名單就沒有他了，訊息列還是要叫得出名字
  function nameOf(id) { var r = Net.roster[id]; if (r) nameCache[id] = r.npc ? PA.CHARACTERS.at(r.ch).name : r.name; return nameCache[id] || ('玩家' + id); }   // 喪屍（V0.9）叫牠的角色名
  var npcWas = {};      // V0.59：名單比「離開」早到，先記得哪些是電腦控制的人
  function isNpc(id) { var r = Net.roster[id]; return r ? !!r.npc : !!npcWas[id]; }
  function entOf(id) { for (var i = 0; i < state.ents.length; i++) if (state.ents[i].id === id) return state.ents[i]; return null; }
  function posOf(id) { var e = entOf(id); return e ? e : null; }                        // 回傳的物件有 x, y（就是那位玩家本身）
  function nearCam(x, y, r) { var dx = x - (cam.x + View.w / 2), dy = y - (cam.y + View.h / 2); return dx * dx + dy * dy < r * r; }
  function weaponById(id) { for (var i = 0; i < W.length; i++) if (W[i].id === id) return W[i]; return null; }
  function throwByCode(code) { for (var k in TH) if (TH[k].code === code) return TH[k]; return null; }
  function skillByCode(code) { return SKC[code] || null; }
  function charOfId(id) { var r = Net.roster[id]; return PA.CHARACTERS.at(r ? r.ch : 0); }      // 這位玩家用的角色
  // 這位玩家的角色第 slot 格（0 = Q、1 = E、2 = C）的角色技能；沒給格子（舊事件）就找第一個角色技能。沿用武器技能的格子回 null
  // uid：事件第 6 欄的技能編號（V0.7.1；技能跟著武器變的角色要靠它分辨是哪一把武器的技能）
  // set：有兩套技能組的角色（V0.8），第幾套（傷害事件的武器代號帶著；不給 = 第一套）
  // of：技能的種類（V0.8.1：武器代號的 ofKind，例如開幕、血液擴散；有給就直接找那一種）
  function cskillOf(id, slot, uid, set, of) {
    var c = charOfId(id), k = typeof uid === 'number' ? PA.CHARACTERS.skillByUid(c, uid) : null;
    if (!k && of) k = PA.CHARACTERS.skillOfKind(c, of);
    if (!k && typeof slot === 'number') k = PA.CHARACTERS.skillAt(c, slot, null, set || 0);
    if (!k) { var all = PA.CHARACTERS.activeSkills(c); for (var i = 0; i < all.length && !k; i++) if (all[i].kind !== 'weapon') k = all[i]; }
    return k && k.kind !== 'weapon' ? k : null;
  }
  // 正在做某個動作的那一格角色技能：照動作找那一種（按住瞄準、蓄力擲出、持續施放）
  function cskillByAct(id, act) {
    var C = PA.CHARACTERS, c = charOfId(id);
    if (act === ACT.CHAR_WIND) {                           // V0.9.4：一個角色可以有好幾個蓄力型的技能，照 cs 事件記下的 uid 找
      var wv = vis[id], wk0 = wv && wv.windUid >= 0 ? C.skillByUid(c, wv.windUid) : null;
      return wk0 && C.isWind && C.isWind(wk0) ? wk0 : C.windSkill(c);
    }
    return act === ACT.CHAR_CAST ? C.skillOfKind(c, 'bloodnight') : (act === ACT.CHAR_HOLD ? C.holdSkill(c) : null);
  }
  // 正在持續施放的那個技能（V0.9.4：噴血流、升空）
  function chanSkill(id, act) {
    var C = PA.CHARACTERS, c = charOfId(id), v = vis[id], k = v && v.chanUid >= 0 ? C.skillByUid(c, v.chanUid) : null;
    return k || C.skillOfKind(c, act === ACT.SPRAY ? 'torrent' : 'lash');
  }
  function blunt(Wp) { return !!Wp && Wp.type === 'melee' && Wp.knockback >= 200; }     // 鈍器：打中時多一圈白色衝擊
  // 高個子角色（48×48 的圖）：打在身上的特效要往上移幾個像素。V0.9.2 的圖是斜上方看的（位置在腳底，15）；V0.9.3 起是俯視（位置在身體正中間，PA.Tall.UP = 0）
  function chestUp(id) { return LV && LV.standOf(id && charOfId(id)) ? PA.SerpentStand.UP : charOfId(id).look.tall && PA.Tall ? PA.Tall.UP : 0; }
  var GD = PA.Gilded, GK = GD ? GD.kinds : {}, GCTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  // V0.11（杜拉罕）：畫面在 public/js/wildhunt.js
  var WH = PA.WildHunt, WCTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, near: nearCam, me: 0, quiet: false };
  function wctx(quiet) { WCTX.me = Net.myId; WCTX.quiet = !!quiet; return WCTX; }
  // V0.12（魅魔）：畫面在 public/js/allure.js；事件格式在 server/succubus.js 開頭
  var AL = PA.Allure, ACTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, near: nearCam, me: 0, quiet: false };
  function actx(quiet) { ACTX.me = Net.myId; ACTX.quiet = !!quiet; return ACTX; }
  // V0.16（魔彈射手）：瞄準的鏡頭、法陣、魔彈都在 public/js/devilshot.js；事件格式在 server/marksman.js 開頭
  var DS = PA.DevilShot, DCTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, near: nearCam, me: 0, quiet: false };
  function dctx(quiet) { DCTX.me = Net.myId; DCTX.quiet = !!quiet; return DCTX; }
  // V0.17（皮行者）：骨爪、穿上與露餡、撕皮、恐懼都在 public/js/guise.js；事件格式在 server/skinwalker.js 開頭
  var GS = PA.Guise, SCTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function sctx(quiet) { SCTX.me = Net.myId; SCTX.quiet = !!quiet; return SCTX; }
  // V0.19（環繞世界之蛇）：踹、巨尾、盤蛇影子、鱗片都在 public/js/leviathan.js；事件格式在 server/serpent.js 開頭
  var LV = PA.Leviathan, LCTX = { V: V, entOf: entOf, HUD: HUD, me: 0, quiet: false };
  function lctx(quiet) { LCTX.me = Net.myId; LCTX.quiet = !!quiet; return LCTX; }
  // V0.21（聖誕魔人）：鈴鐺、驚惶、禮物、煙囪與選單、禮物盒陷阱、聖誕驚魂夜都在 public/js/yulenight.js；事件格式在 server/yulefiend.js 開頭
  var YU = PA.Yule, YCTX = { V: V, entOf: entOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function yctx(quiet) { YCTX.me = Net.myId; YCTX.quiet = !!quiet; return YCTX; }
  // V0.27（巫女）：姿勢、結界、淨化、火焰、三千大世界都在 public/js/kagura.js；事件格式在 server/miko.js 開頭
  var KG = PA.Kagura, KCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function kctx(quiet) { KCTX.me = Net.myId; KCTX.quiet = !!quiet; return KCTX; }
  // V0.33（福爾圖娜）：絲線、盟約、命運之輪、獎勵都在 public/js/destiny.js；事件格式在 server/fortuna.js 開頭
  var FN = PA.Destiny, FCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function fctx(quiet) { FCTX.me = Net.myId; FCTX.quiet = !!quiet; return FCTX; }
  // V0.43（魅影）：展開的武器、刀光、面具、加護、環繞、Furioso 都在 public/js/masque.js；事件格式在 server/phantom.js 開頭
  var MQ = PA.Masque, PCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function pctx(quiet) { PCTX.me = Net.myId; PCTX.quiet = !!quiet; return PCTX; }
  // V0.45（歌利亞）：舉劍的範圍、重斬、推走、撞牆、出擊、勇士歌利亞都在 public/js/colossus.js；事件格式在 server/goliath.js 開頭
  var CO = PA.Colossus, OCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function octx(quiet) { OCTX.me = Net.myId; OCTX.quiet = !!quiet; return OCTX; }
  // V0.47（樂團指揮）：指揮台、樂團、音波、邊緣的五線譜、情報、樂曲的同步都在 public/js/ensemble.js；事件格式在 server/maestro.js 開頭
  var EN = PA.Ensemble, ECTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function ectx(quiet) { ECTX.me = Net.myId; ECTX.quiet = !!quiet; return ECTX; }
  // V0.51（女妖）：蝴蝶、咒言、引爆、哭聲、小白花都在 public/js/elegy.js；事件格式在 server/banshee.js 開頭
  var EL = PA.Elegy, BCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function bctx(quiet) { BCTX.me = Net.myId; BCTX.quiet = !!quiet; return BCTX; }
  // V0.62（快樂玫瑰）：快感、技能、越脹越大的頭都在 public/js/bloom.js；事件格式在 server/rose.js 開頭。用同一個 ctx
  var BL = PA.Bloom;
  // V0.63（林德蠕龍）：身體、龍鱗、毒液都在 public/js/wyrmfx.js；事件格式在 server/lindworm.js 開頭。用同一個 ctx
  var WY = PA.WyrmFX;
  // V0.64（獵犬）：車身與砲塔、飛彈、煙霧彈、鎖定的框都在 public/js/kennel.js；事件格式在 server/hound.js 開頭。用同一個 ctx
  var KN = PA.Kennel;
  // V0.65（利刃）：國度、非線性移動、坍縮範式、趨同性消耗都在 public/js/realm.js；事件格式在 server/blade.js 開頭。用同一個 ctx
  var RM = PA.Realm;
  // V0.66（月面騎士）：月長石的光、精神穩定場、強光、躍進連擊、長槍都在 public/js/moonlit.js；事件格式在 server/lunar.js 開頭。用同一個 ctx
  var ML = PA.Moonlit;
  // V0.67（禁軍）：龍紋、甲片的火花、牢不可破、長驅直入、暴怒都在 public/js/bulwark.js；事件格式在 server/imperial.js 開頭。用同一個 ctx
  var BW = PA.Bulwark;
  // V0.68（如意）：寶珠、水紋、斷弦、肝腸寸斷都在 public/js/qin.js；事件格式在 server/ruyi.js 開頭。用同一個 ctx
  var QN = PA.Qin;
  // V0.71（傷害控制）：電弧、處決的殘影、緊急醫療都在 public/js/minilove.js；事件格式在 server/minilove.js 開頭。用同一個 ctx
  var DC = PA.Minilove;
  // V0.36（神父）：巨錘、釘與 Close、審判、受刑吧、Shift+Delete、系統視窗都在 public/js/liturgy.js；事件格式在 server/priest.js 開頭
  var LT = PA.Liturgy, TCTX = { V: V, entOf: entOf, posOf: posOf, charOfId: charOfId, nameOf: nameOf, HUD: HUD, me: 0, quiet: false };
  function tctx(quiet) { TCTX.me = Net.myId; TCTX.quiet = !!quiet; return TCTX; }
  // V0.22（偷禮物）：頭飾、袋子、禮物、比分都在 public/js/heist.js；事件格式在 server/heist.js 開頭
  var CM = PA.Comms, TH = PA.Thoughts, OR = PA.Orders;      // V0.35：隊友的話、思維顯示；V0.42：自己說話
  // V0.74：上面這些有的是用到才載（tools/packs.js），載好了重新拿一次
  if (PA.Packs) PA.Packs.on(function () {
    GD = PA.Gilded; WH = PA.WildHunt; AL = PA.Allure; DS = PA.DevilShot; GS = PA.Guise; LV = PA.Leviathan; YU = PA.Yule; KG = PA.Kagura; FN = PA.Destiny; MQ = PA.Masque; CO = PA.Colossus; EN = PA.Ensemble; EL = PA.Elegy; BL = PA.Bloom; WY = PA.WyrmFX; KN = PA.Kennel; RM = PA.Realm; ML = PA.Moonlit; BW = PA.Bulwark; QN = PA.Qin; DC = PA.Minilove; LT = PA.Liturgy; HZ = PA.Heist; ST = PA.Story;
    GK = GD ? GD.kinds : {};
  });
  function sides() { return HZ && HZ.on ? HZ : PA.Clash && PA.Clash.on ? PA.Clash : null; }      // V0.41：兩隊對抗的模式（偷禮物、團隊擊倒賽）是哪一個在畫
  function feedCols(a, b) { var s = sides(); return s ? [a ? s.color(s.teamOf(a)) : '', s.color(s.teamOf(b))] : null; }      // 擊倒訊息裡兩個人的名字用隊伍的顏色
  var HZ = PA.Heist, HCTX = { HUD: HUD, quiet: false };
  function gctx(quiet) { GCTX.me = Net.myId; GCTX.quiet = !!quiet; return GCTX; }
  // 「無止境的飢餓」（V0.7.2，溫迪戈）：這個人目前第幾級（在快照的角色狀態裡；沒有這個被動的角色是 0）
  var RS = PA.Residue;                                   // 停留與殘留（V0.30）
  function shownAs(e) { return PA.CHARACTERS.at(e.ch || 0); }      // 這個人「看起來」是哪個角色（V0.17：穿著皮的自己、隊友和真的角色不一樣）——畫面上的小特效看這個
  function hungerLvOf(e) { return PA.CHARACTERS.hungerOfBits(shownAs(e), e.ps || 0); }
  // 這位玩家的「超速進擊」設定（盾擊的時間、距離）；角色沒有就用預設值
  var BASH_DEF = { bashWindup: 0.06, bashActive: 0.08, bashRange: 22, bashArc: 110 };
  function bashOf(id) { return PA.CHARACTERS.skillOfKind(charOfId(id), 'onslaught') || PA.CHARACTERS.skillOfKind(charOfId(id), 'bastion') || BASH_DEF; }
  // V0.13（劇本）：畫面在 public/js/story.js。沒在演的時候 drama() = null
  var ST = PA.Story;
  function drama() { return ST && ST.on ? ST : null; }
  var playerCount = 0;                                 // 目前在線的人數（不算斷線保留中的）
  var bossPrep = -1;                                      // Boss 模式（V0.10）：這一隻的角色圖已經畫好了
  function drawBoard() { HUD.board(Net.roster, Net.myId, Net.mode && Net.mode.boss ? Net.bd || {} : null); }
  // Boss 模式（V0.10）：自己倒下了、全隊的復活次數也用完了（伺服器把很久以後的時間寫成 99）
  function isOut() { return !!(Net.mode && Net.mode.boss && Net.me && Net.me.ra >= 90 && Net.match.state === 1); }
  function rebuildNames() {
    var k; playerCount = 0;
    for (k in names) delete names[k];
    for (k in Net.roster) {
      var rk = Net.roster[k];
      if (rk.npc) { nameCache[k] = PA.CHARACTERS.at(rk.ch).name; continue; }      // 喪屍（V0.9）：頭上不寫名字、不算人數
      names[k] = rk.name; nameCache[k] = rk.name; if (!rk.gone && !rk.alias) playerCount++;      // 化名（V0.17）：頭上要有名字，不算人數
    }
  }

  // 目前可以切換的武器清單：有配置就照配置（伺服器給的武器欄），自由模式則是這個模式允許的全部武器
  function slotList() {
    if (Net.slots && Net.slots.length) return Net.slots;
    var mode = Net.mode, key = (mode ? mode.id : '') + ':' + (Net.free ? 1 : 0);
    if (slotCache.key !== key) {
      slotCache.key = key; slotCache.list = [];
      for (var i = 0; i < W.length; i++) {
        var t = W[i].type;
        if (t !== 'gun' && t !== 'melee') continue;
        if (W[i].charOnly) continue;                     // 角色專屬武器不在自由切換的清單裡
        if (mode && mode.guns === false && t === 'gun' && !W[i].anyMode) continue;
        if (mode && mode.melee === false && t === 'melee' && !W[i].fists) continue;
        slotCache.list.push(i);
      }
    }
    return slotCache.list;
  }

  // 什麼時候接受操作：在房間裡、設定沒開、不是回合結算、不是重新連線中、不是思維顯示的「暫停」（V0.35）
  function holding() { return !!(PA.SOLO && PA.SOLO.hold); }
  function syncInput() {
    var want = Net.joined && !HUD.settingsOpen && Net.match.state !== 2 && !Net.reconnecting && !holding();
    if (want !== inputWanted || Input.enabled !== want) { inputWanted = want; Input.setEnabled(want); }
  }

  // ------------------------------------------------------------------ 版面
  function resize() {
    var ww = window.innerWidth, wh = window.innerHeight;
    var s = Math.min(ww / CFG.VIEW_W, wh / CFG.VIEW_H);
    if (Settings.data.pixelPerfect && s >= 1) s = Math.floor(s);
    scale = s;
    var w = Math.round(CFG.VIEW_W * s), h = Math.round(CFG.VIEW_H * s);
    rect = { x: Math.floor((ww - w) / 2), y: Math.floor((wh - h) / 2), w: w, h: h };
    [canvas, overlay, vignette, hurtEl, flashEl].forEach(function (el) {
      if (!el) return;
      el.style.left = rect.x + 'px'; el.style.top = rect.y + 'px'; el.style.width = w + 'px'; el.style.height = h + 'px';
    });
    dpr = Math.min(2, window.devicePixelRatio || 1);
    overlay.width = Math.max(1, Math.round(w * dpr)); overlay.height = Math.max(1, Math.round(h * dpr));
  }
  // 視野放大時，一個世界像素在螢幕上變小：滑鼠、覆蓋層、觸控都用這個倍率（平常就等於 scale）
  function vscale() { return rect.w / View.w; }
  function mouseView() { var k = vscale(); mv.x = (Input.mouse.x - rect.x) / k; mv.y = (Input.mouse.y - rect.y) / k; return mv; }
  // 視野倍率：看自己正在做什麼。放大就是把畫布的內部解析度調大，螢幕上的大小不變。
  var hiHold = -1;
  // 毀滅之戟蓄力中（自己）：無止境的飢餓現在的效果、視野要不要放大、準心是不是推到畫面邊緣（= 直接擲到最遠；觸控的落點是算好的，不看邊緣）
  var EDGE = 8;
  function hurlMods() { return PA.CHARACTERS.hungerMods(charOfId(Net.myId).hunger, hungerLvOf(entOf(Net.myId) || {})); }
  function hurling(act) { if (act === ACT.CAIM) return true;      /* V0.68.1：百步穿楊——一樣推到畫面邊緣 = 最遠 */ var k = act === ACT.CHAR_WIND ? cskillByAct(Net.myId, act) : null; return !!k && k.kind === 'hurl'; }
  function hurlZoomed(act) { return act === ACT.CAIM || (hurling(act) && hurlMods().hurlZoom > 1); }
  function atEdge(m) { return !(Touch && Touch.active) && (m.x <= EDGE || m.y <= EDGE || m.x >= View.w - EDGE || m.y >= View.h - EDGE); }
  function updateZoom(dt, t) {
    var act = Net.joined ? Net.myAct() : 0, want = 1;
    if (KN && Net.joined && Net.char && Net.char.vehicle && (entOf(Net.myId) || {}).alive) want = KN.zoom(Net.char, W[Net.weapon]);      // V0.64：車輛的視野比較遠（伺服器的 server/sight.js 用同一個倍率）；下面的 else if 都輪不到車
    if (act === ACT.CHARGE_EXECUTE || act === ACT.AIR || act === ACT.LAND) { want = (SK.execute && SK.execute.viewZoom) || 1.5; zoomHold = t + 0.35; }
    else if (Net.joined && W[Net.weapon] && W[Net.weapon].tail && (entOf(Net.myId) || {}).alive) want = W[Net.weapon].tail.viewZoom || 1;      // 拿著巨尾（V0.19）：落點最遠 320 px，視野要夠大才指得到、也看得到尾巴揚起來
    else if (act === ACT.FOCUS) want = (SK.headshot && SK.headshot.viewZoom) || 1.35;
    else if (act === ACT.CHAR_HOLD) { var hk0 = Net.char ? PA.CHARACTERS.holdSkill(Net.char) : null; want = (hk0 && hk0.viewZoom) || 1.5; zoomHold = t + 0.5; }   // 按住角色技能瞄準：視野擴大，放開後等坍縮結算再拉回來
    else if (act === ACT.LANCE) { var lk0 = Net.char ? PA.CHARACTERS.skillOfKind(Net.char, 'transfix') : null; want = (lk0 && lk0.viewZoom) || 2; zoomHold = t + 0.7; }      // V0.66：舉槍瞄準——射程 900 px，視野放大；擲出去之後等槍飛完再慢慢拉回來
    else if (hurlZoomed(act)) { var jz = act === ACT.CAIM && Net.char ? PA.CHARACTERS.skillOfKind(Net.char, 'javelin') : null; want = jz ? jz.viewZoom : hurlMods().hurlZoom; zoomHold = t + 0.5; }      // V0.44：毀滅之戟蓄力（飢餓第 3 級起射程超出平常的畫面）
    else if (t < zoomHold && want === 1) want = viewZ;   // 落地後停一下再拉回來
    viewZ += (want - viewZ) * (1 - Math.exp(-(want > viewZ ? 5 : 7) * dt));
    if (Math.abs(want - viewZ) < 0.004) viewZ = want;
    var w = Math.round(CFG.VIEW_W * viewZ / 2) * 2, h = Math.round(w * CFG.VIEW_H / CFG.VIEW_W);
    View.z = viewZ;
    // 場上有站立圖的角色（環繞世界之蛇）：畫布的解析度照螢幕提高到 2 ~ 4 倍，256×256 的細節才看得到；其他東西照樣一格一格放大，樣子不變
    var res = 1; if (LV && LV.wantHi(state.ents, state.corpses, state.corpseN)) hiHold = t + 6;
    if (t < hiHold) res = Math.max(2, Math.min(4, Math.ceil(rect.w * dpr / w - 0.05)));
    if (w !== View.w || h !== View.h || res !== View.res || canvas.width !== w * res || canvas.height !== h * res) { View.w = w; View.h = h; View.res = res; canvas.width = w * res; canvas.height = h * res; canvas.classList.toggle('hires', res > 1 && w * res > rect.w * dpr * 1.01); }
  }

  // ------------------------------------------------------------------ 傷害數字（霰彈同時多發命中時合併成一個數字）
  // 暴擊用不同的顏色、更大的字，後面加驚嘆號
  var CRIT_COL = '#ff5fd2';
  function dmgNumber(victim, attacker, dmg, x, y, col, size, crit) {
    var key = victim + ':' + attacker, L = lastNum[key], t = nowS();
    if (L && L.n && t - L.t < 0.2 && L.n.age < L.n.dur) {
      L.sum += dmg; L.t = t; L.crit = L.crit || crit;
      L.n.text = L.sum + (L.crit ? '!' : ''); L.n.age = 0; L.n.s = Math.min(2.6, Math.max(L.n.s, (1 + L.sum / 60) * (L.crit ? 1.5 : 1)));
      if (L.crit) L.n.c = CRIT_COL;
    } else {
      var n = FX.dmg(x, y, dmg + (crit ? '!' : ''), crit ? CRIT_COL : col, crit ? size * 1.5 : size);
      if (!L) L = lastNum[key] = { n: null, sum: 0, t: 0, crit: false };
      L.n = n; L.sum = dmg; L.t = t; L.crit = !!crit;
    }
  }

// ------------------------------------------------------------------ 飛行中的長戟（毀滅之戟）
  // 伺服器在擲出去的當下就決定了落點，所以去程照事件給的起點、落點、秒數自己推；回程追著主人現在的位置飛，回到手上的事件到了就拿掉
  function dropSpear(owner) {
    var s = spearOf[owner]; if (!s) return;
    delete spearOf[owner];
    var i = state.spears.indexOf(s); if (i >= 0) state.spears.splice(i, 1);
  }
  function addSpear(owner, ph, x, y) {
    dropSpear(owner);
    var s = { o: owner, ph: ph, x: x, y: y, x0: x, y0: y, x1: x, y1: y, t0: nowS(), dur: 0.1, ang: 0, spin: 0, hide: false, speed: 520 };
    spearOf[owner] = s; state.spears.push(s);
    return s;
  }
  function ruinOf(id) { var e = entOf(id); return !!(PA.Ruin && e && PA.Ruin.of(charOfId(id), hungerLvOf(e))); }      // V0.61：飢餓第 4 級的溫迪戈，毀滅之戟是黑紅色的
  function updateSpears(dt, t) {
    for (var i = state.spears.length - 1; i >= 0; i--) {
      var s = state.spears[i];
      if (s.ph === 1) {
        var k = Math.min(1, (t - s.t0) / s.dur);
        s.x = s.x0 + (s.x1 - s.x0) * k; s.y = s.y0 + (s.y1 - s.y0) * k;
        if (k < 1 && !document.hidden) (s.ruin && PA.Ruin ? PA.Ruin.trail : FX.spearTrail)(s.x, s.y - 7, s.ang, s, s.hw);
        if (t - s.t0 > s.dur + 0.5) dropSpear(s.o);          // 落地的事件沒收到（離太遠）：不要一直掛在那裡
      } else {
        var own = entOf(s.o);
        s.spin += dt * 26;
        if (own && own.alive) {
          var dx = own.x - s.x, dy = own.y - s.y, d = Math.sqrt(dx * dx + dy * dy), st = s.speed * dt;
          if (d <= Math.max(8, st)) s.hide = true;           // 到手邊了：等「回到手上」的事件
          else { s.x += dx / d * st; s.y += dy / d * st; s.ang = Math.atan2(dy, dx); if (!document.hidden) (s.ruin && PA.Ruin ? PA.Ruin.trail : FX.spearTrail)(s.x, s.y - 7, s.ang, s, s.hw); }
        }
        if (t - s.t0 > 5) dropSpear(s.o);
      }
    }
  }

  function addCorpse(x, y, ang, t, color, push, ch, who) {
    var c;
    if (state.corpseN < CORPSE_MAX) { c = corpses[state.corpseN] || (corpses[state.corpseN] = {}); state.corpseN++; }
    else { c = corpses[0]; for (var i = 1; i < CORPSE_MAX; i++) corpses[i - 1] = corpses[i]; corpses[CORPSE_MAX - 1] = c; }   // 滿了：最舊的那具換成新的
    c.qLv = 0; c.qPole = false;                           // V0.37：溫迪戈倒下時第幾級、手上有沒有長兵器（PA.Quartet.fell）
    c.face = undefined;                                   // 倒下時面向哪裡（V0.16；知道的才有）
    c.x = x; c.y = y; c.ang = ang; c.t = t; c.color = color; c.push = push; c.ch = ch || 0; c.who = who || 0; c.ash = 0; c.split = false;
  }
  // 血肉回收（V0.9.1）把那一具屍體吸走了：拿掉 (x, y) 附近、是那個人的那一具（找不到就拿最近的一具）
  function takeCorpse(x, y, who) {
    var best = -1, bd = 40 * 40, i, c, d;
    for (i = 0; i < state.corpseN; i++) {
      c = corpses[i]; d = (c.x - x) * (c.x - x) + (c.y - y) * (c.y - y) - (who && c.who === who ? 1e6 : 0);
      if (d < bd) { bd = d; best = i; }
    }
    if (best < 0) return null;
    c = corpses[best]; state.corpseN--; corpses[best] = corpses[state.corpseN]; corpses[state.corpseN] = c;
    var cc = PA.CHARACTERS.at(c.ch || 0), sp = c.ash ? 0 : (c.push || 7) * (function (k) { return k * (2 - k); })(Math.min(1, (nowS() - c.t) / 0.25));      // 屍體被打飛了多遠（和 render.js 畫的位置一樣）
    if (c.ash) return null;                               // 已經化成灰的（即死年）：只剩魂絲
    if (cc.look.souls) {                                  // 食腐者之王自己的屍體：照地上那一攤的方向（和 requiem.js 的 corpse 一樣）複製一張
      var kh = PA.Sprites.char(c.color, c.ch), ki = PA.Sprites.mk(kh.cell, kh.cell);
      PA.Sprites.ctxOf(ki).drawImage(kh.frame(((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8, PA.Carrion.POSE.HEAP, true).img, 0, 0);
      return { img: ki, x: c.x, y: c.y, ang: 0 };
    }
    return { img: PA.Sprites.corpse(c.color, c.ch), x: c.x + Math.cos(c.ang) * sp, y: c.y + Math.sin(c.ang) * sp, ang: c.ang };
  }
  // 被即死年直接處死的人：把那個人最新的一具屍體標成「化成灰」，停在原地（不再往外滑）。回傳屍體（找不到 = null）
  function ashCorpse(who, t) {
    var best = null, i;
    for (i = 0; i < state.corpseN; i++) if (corpses[i].who === who && t - corpses[i].t < 0.6 && (!best || corpses[i].t > best.t)) best = corpses[i];
    if (best) best.ash = t;
    return best;
  }

  function streakText(n) { return n >= 5 ? n + ' 連殺！' : (n === 4 ? '四連殺！' : (n === 3 ? '三連殺！' : (n === 2 ? '雙殺！' : ''))); }

  // ------------------------------------------------------------------ 伺服器事件 → 畫面與聲音
  /*
   * V0.30 打擊感：這一下有多重（0 輕、1 重、2 連段收尾、3 大招、4 終結技）決定停頓多久、亮光多大、低頻的尾音多長。
   * 停頓只有「我打中人」和「我被打中」才有（被打的短一點）；every = 這把武器幾秒打一下，很快的照比例縮短。
   */
  var STOP_LV = [FX.STOP.light, FX.STOP.heavy, FX.STOP.finish, FX.STOP.big, FX.STOP.ult];
  function strike(lv, x, y, dir, mine, o) {
    if (!FX.seen(x, y)) return;
    o = o || {}; if (o.tick && o.tick < 14) { lv = 0; o.every = 0.1; o.soft = o.mute = 1; }      // 持續傷害的一跳（火焰、風暴）：幾乎不停，不然站在裡面會一直卡
    if (mine) FX.hitstop(STOP_LV[lv] * (o.onMe ? 0.75 : 1), o.every);
    if (!o.soft) FX.contact(x, y, dir, Math.min(3, lv), o.col);
    if (!o.mute) Audio.play('hitsnap', x, y, lv ? 1 : 0, mine ? 1 : 0.4);
    if (lv > 0) Audio.play('hittail', x, y, Math.min(3, lv), mine ? 1 : 0.45);
  }
  FX.strike = strike;                                    // 各角色自己的檔案（allure.js、kagura.js…）處理命中時也用這一個（V0.31）
  // 打中的人身後噴出去的一把殘留（照攻擊者的材質）
  function spray(x, y, dir, dmg, t, half) { RS.add('cone', { x: x, y: y, r: Math.min(38, 14 + dmg * 0.4), a: dir, half: half || 0.6, at: 0.04, t: t || 0.4 }); }
  // 現在這一下是誰打的：殘留用那個角色的材質（穿著皮的皮行者照他看起來的樣子，不會露餡）
  function matOf(id) { var a = entOf(id); var c = a ? shownAs(a) : charOfId(id); return RS.of(c, a && c && c.sets ? PA.CHARACTERS.setOfBits(c, a.ps || 0) : 0); }
  function onHit(e, t, quiet) {
    RS.cur = e[2] ? matOf(e[2]) : null; FX.dry = !!(KN && KN.isHound(charOfId(e[1]))) || !!(QN && QN.isRuyi(charOfId(e[1])));      // V0.64：被打的是車——不噴血（火花由 Aar 事件另外放）；V0.68：如意身上飛出來的是光
    if (QN && !quiet && e[3] > 0 && QN.isRuyi(charOfId(e[1]))) QN.onHurt(e[4], e[5], e[6], e[3]);
    try { hitBody(e, t, quiet); } finally { RS.cur = null; FX.dry = false; }
  }
  function hitBody(e, t, quiet) {
    var id = e[1], att = e[2], dmg = e[3], hx = e[4], hy = e[5], dir = e[6], hw = e[7], res = e[8];
    var crit = !!e[10], combo = e[11] || 0, absorbed = e[12] || 0, fin = !!e[13], me = Net.myId;
    var v = V(id), Wd = W[hw] || null, type = Wd ? Wd.type : '', skill = type === 'skill' ? Wd.skill : '';
    var vp0 = posOf(id);
    if (vp0 && Math.abs(hy - vp0.y) < 6 && Math.abs(hx - vp0.x) < 6) hy -= chestUp(id);      // 高個子角色的圖不是俯視的話：特效畫在胸口，不是腳底（俯視 = 0）
    var mine = id === me || att === me, seen = FX.seen(hx, hy), av = att ? V(att) : null;

    if (res === 3) {                                    // 重生無敵：只冒藍色火花
      if (!quiet) { FX.sparks(hx, hy, dir + Math.PI, 4, '#9fe8ff'); Audio.play('shield', hx, hy, undefined, 0.35); }
      return;
    }
    if (dmg > 0 && skill !== 'bleed' && skill !== 'axefire' && !(DC && Wd && Wd.skill === 'charskill' && t - v.hurtT < 0.34 && (entOf(att) || {}).act === PA.ACT.PURGE) && skill !== 'undying' && skill !== 'realm' && skill !== 'converge' && !(Wd && Wd.ofKind === 'diffuse' && !fin)) { v.hurtT = t; v.hurtDir = dir; v.hurtPow = Math.min(2.5, 0.5 + dmg / 30) * (fin ? 1.4 : 1); if (t - (v.flashT === undefined ? -9 : v.flashT) > 0.2) v.flashT = t; }   // 流血、血霧的每一跳不做受擊動作
    if (skill === 'barrage' || skill === 'pound' || skill === 'flay') {   // 抓取技能的每一下：攻擊者做出拳（出刀）動作
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; av.punchFin = fin; }
    }
    if (quiet) return;
    if (PA.Trench && PA.Trench.onHit(e, t, skill, mine && seen, id === me)) { if (att === me && id !== me && dmg > 0) { hitMark = 0.12; killMark = false; critMark = false; } return; }      // V0.73：重機槍、炮彈、鐵絲網
    if (EN && dmg > 2 && absorbed >= dmg && EN.isLead(charOfId(id))) { EN.podHit(hx, hy, dir, dmg, mine && seen, id === me, att === me); return; }      // 打在指揮台上（V0.47）：沒有人流血
    if (res === 2) { FX.sparks(hx, hy, dir + Math.PI, 8, '#cfe9ff'); Audio.play('shield', hx, hy); var rmat = matOf(id); if (FX.seen(hx, hy)) RS.add('cone', { x: hx, y: hy, r: 18, a: dir + Math.PI, half: 0.9, m: rmat ? rmat.main : 'dust', at: 0.06, t: 0.4 }); if (mine) FX.hitstop(FX.STOP.light); }      // 擋下：火花從盾面彈回去
    if (res === 2 && ML && ML.isKnight(charOfId(id))) ML.onBlock(hx, hy, dir, mine);      // V0.66：月長石盾擋下普攻——鋼的火花和悶的金屬聲
    var hbAbs = e[14] || 0;                             // 硬血甲冑（V0.8.1）吸收的那一份
    if (hbAbs > 0) {
      var hbe = entOf(id);
      FX.hardblood(hx, hy, dir, !!hbe && !(hbe.fl & FL.HBLOOD)); Audio.play('armor', hx, hy, undefined, id === me ? 0.8 : 0.4);
      if (mine && seen) FX.dmg(hx - 6, hy + 5, '血甲 ' + hbAbs, '#ff6b7a', 0.8);
    }
    var ovAbs = e[15] || 0;                             // 溢血護盾（V0.9.4）吸收的那一份
    if (ovAbs > 0) {
      var ove = entOf(id);
      FX.shieldHit(hx, hy, dir, !!ove && !PA.CHARACTERS.overflowOfBits(charOfId(id), ove.ps || 0)); Audio.play('armor', hx, hy, undefined, id === me ? 0.8 : 0.4);
      if (mine && seen) FX.dmg(hx - 6, hy + 5, '盾 ' + ovAbs, '#ff6b7a', 0.8);
    }
    if (absorbed > hbAbs) {                             // 護甲吸收了一部分
      FX.armor(hx, hy, dir); Audio.play('armor', hx, hy, undefined, id === me ? 1 : 0.6);
      if (id === me) HUD.armorHit();
      if (LV && vp0 && PA.CHARACTERS.at((entOf(id) || {}).ch || 0).scales) LV.scales(hx, hy, dir, absorbed - hbAbs);      // 巨獸鱗片（V0.19）：從身上剝落
      if (mine && seen) FX.dmg(hx + 6, hy + 5, '甲 ' + (absorbed - hbAbs), '#7fc8ff', 0.8);
    }
    if (WY && (dmg > 0 || absorbed > 0) && WY.isWyrm(charOfId(id))) WY.onHurt(id, hx, hy, dir, dmg, t, bctx(quiet));      // V0.63：挨打的是林德蠕龍——沒打在龍鱗上的是打在肉上的聲音
    if (dmg <= 0) { if (res === 2 && seen) FX.number(hx, hy, '擋下', '#9fd0e8', 0.9); return; }
    if (Wd && Wd.leech && att && id !== att) {          // 會吸血的武器（利爪）：血被抽向攻擊者
      var lp = posOf(att); if (lp) FX.bloodDrain(hx, hy, lp.x, lp.y - 2);
    }
    if (Wd && Wd.grip) {                                // 普通喪屍咬住（V0.9）：被咬的人短暫減速
      FX.zombieBite(hx, hy, dir);
      if (id === me && seen) FX.number(hx, hy - 8, '被咬住', '#9cc26a', 0.8);
    }
    var vent = entOf(id);                               // 永恆血夜施放中挨打：血幕擋掉大半，冒一圈紅色火花
    if (vent && vent.act === ACT.CHAR_CAST) { FX.ring(vent.x, vent.y, 10, 14, 0.16, '#ffd0d6'); FX.sparks(hx, hy, dir + Math.PI, 6, '#e5484d'); }

    var ck0 = skill === 'charskill' && att ? cskillOf(att, Wd.slot, undefined, Wd.set, Wd.ofKind) : null, ckind = ck0 ? ck0.kind : '';     // 角色技能打中的：是哪一格（哪一套）的哪一種技能
    var mistTick = ckind === 'diffuse' && !fin;        // 血液擴散的血霧（V0.8.1）：一跳一跳的，不震動
    var pow = dmg / 25, river = ckind === 'bloodnight';
    var lich = !!LICH[ckind] || skill === 'curse', lichDot = lich && !fin && skill !== 'curse';      // 巫妖的技能（V0.8）；lichDot = 燃燒、灼燒、黑影這種一跳一跳的
    if (skill === 'execute') {                          // 全員——處刑！落地砸中（落地本身的大特效在 xl 事件）
      FX.blood(hx, hy, dir, 3, true); FX.blood(hx, hy, dir + 0.6, 1.8, true); FX.blood(hx, hy, dir - 0.6, 1.8, true);
      FX.ring(hx, hy, 4, 30, 0.3, '#ffffff'); FX.impact(hx, hy, dir, 2);
      strike(4, hx, hy, dir, mine, { onMe: id === me }); if (mine) FX.slowmo(0.25);
    } else if (skill === 'dragon') {                    // 炎龍貫拳：整個人被火吞掉
      FX.fireBurst(hx, hy, dir, Math.min(1.4, dmg / 60));
      FX.blood(hx, hy, dir, pow * 1.2, true);
      FX.impact(hx, hy, dir, 1.8);
      Audio.play('dragonhit', hx, hy);
      strike(3, hx, hy, dir, mine, { onMe: id === me, col: '#ff9a2e' });
      if (mine) { FX.shake(8, 0.36); if (dmg >= 70) FX.slowmo(0.14); } else if (nearCam(hx, hy, 240)) FX.shake(3.5, 0.24);
    } else if (skill === 'flay') {                      // 抽筋剝皮：前兩刀快、最後一刀開膛
      FX.slash(hx, hy, dir + (fin ? 1.2 : (av && av.punchSide > 0 ? 0.9 : -0.9)), fin);
      FX.blood(hx, hy, dir + (fin ? 0 : (av && av.punchSide > 0 ? 0.7 : -0.7)), pow * (fin ? 2.2 : 1.3), true);
      if (fin) {
        FX.blood(hx, hy, dir + 2.1, 1.8, true); FX.blood(hx, hy, dir - 2.1, 1.8, true); FX.blood(hx, hy, Math.random() * 6.28, 1.4, true);
        FX.impact(hx, hy, dir, 1.6);
        Audio.play('flayfin', hx, hy);
        strike(3, hx, hy, dir, mine, { onMe: id === me });
        if (mine) { FX.shake(8, 0.4); FX.slowmo(0.2); } else if (nearCam(hx, hy, 220)) FX.shake(3.5, 0.25);
      } else {
        Audio.play('flaycut', hx, hy, av && av.punchSide > 0 ? 1 : 0);
        strike(1, hx, hy, dir, mine, { onMe: id === me }); spray(hx, hy, dir, dmg); if (mine) FX.shake(3.5, 0.15);
      }
    } else if (skill === 'barrage' || skill === 'pound') {
      // 壓在地上打：血往四周濺。最後一拳（fin）是重擊：衝擊環、揚塵、震動、停頓
      FX.blood(hx, hy, Math.random() * 6.28, pow * (fin ? 2 : 1), true);
      if (fin) {
        FX.blood(hx, hy, dir, 2.2, true);
        FX.ring(hx, hy, 3, 30, 0.3, '#ffffff'); FX.ring(hx, hy, 2, 18, 0.22, '#f08a3c');
        FX.impact(hx, hy, dir, 2); FX.crack(hx, hy);
        Audio.play('slam', hx, hy); Audio.play('punch', hx, hy, 2);
        strike(2, hx, hy, dir, mine, { onMe: id === me });
        if (mine) { FX.shake(7, 0.36); } else if (nearCam(hx, hy, 220)) FX.shake(3.5, 0.25);
      } else {
        FX.impact(hx, hy, dir, 0.6);
        Audio.play('punch', hx, hy, av && av.punchSide > 0 ? 1 : 0);
        strike(0, hx, hy, dir, mine, { onMe: id === me, every: 0.2 }); if (mine) FX.shake(3, 0.14);
      }
    } else if (skill === 'bleed') {                     // 流血（猩紅之爪）：每一跳滴幾滴血，不震動
      FX.blood(hx, hy, Math.random() * 6.28, 0.35, true);
      if (id === me) Audio.play('hit', hx, hy, dmg, 0.4);
    } else if (RM && (skill === 'realm' || skill === 'converge' || skill === 'paradigm')) {      // 利刃（V0.65）：國度的每一跳、趨同性消耗、坍縮範式——不噴血，只掉幾顆黑點
      RM.onHit(skill, hx, hy, nowS());
      if (skill === 'paradigm') { strike(1, hx, hy, dir, mine, { onMe: id === me }); } else if (id === me && skill === 'realm') Audio.play('hit', hx, hy, dmg, 0.4);
    } else if (skill === 'deathfog') {                  // 死亡黑霧：每一跳只冒一點黑煙，不噴血、不震動
      FX.fogHurt(hx, hy);
      if (id === me) Audio.play('hit', hx, hy, dmg, 0.5);
    } else if (river) {                                 // 永恆血夜：血被抽出來飛向吸血鬼，不震動、不停頓（每秒好幾跳）
      var rp = posOf(att);
      FX.bloodDrain(hx, hy, rp ? rp.x : hx, rp ? rp.y - 2 : hy - 12);
      if (Math.random() < 0.5) FX.blood(hx, hy, dir + Math.PI, 0.5, true);
      if (id === me) Audio.play('hit', hx, hy, dmg, 0.6);
    } else if (ckind === 'collapse') {                 // 坍縮：整個人被扯向圓心
      FX.voidHit(hx, hy, dir); FX.blood(hx, hy, dir, 2.4, true); FX.blood(hx, hy, dir + 0.5, 1.4, true); FX.blood(hx, hy, dir - 0.5, 1.4, true);
      FX.impact(hx, hy, dir, 2);
      strike(3, hx, hy, dir, mine, { onMe: id === me, col: '#e5484d' }); if (mine) FX.slowmo(0.22);
    } else if (ckind === 'hurl') {                     // 毀滅之戟：被長戟貫穿、或被落地的衝擊震到
      var ruin = ruinOf(att); if (ruin) PA.Ruin.pierce(hx, hy, dir, dmg >= 150, mine || id === me); else FX.spearHit(hx, hy, dir);
      FX.blood(hx, hy, dir, Math.min(3, pow * 1.2), true);
      if (dmg >= 100) { FX.blood(hx, hy, dir + 0.5, 1.6, true); FX.blood(hx, hy, dir - 0.5, 1.6, true); }
      FX.impact(hx, hy, dir, Math.min(2, 0.8 + dmg / 60));
      Audio.play('dashhit', hx, hy);
      strike(dmg >= 100 ? 3 : 1, hx, hy, dir, mine, { onMe: id === me, col: ruin ? '#e5283c' : '#9fd8ff' }); spray(hx, hy, dir, dmg, 1); if (ruin && dmg >= 150) Audio.play('ruinhit', hx, hy);
      if (mine) { FX.shake(4 + Math.min(150, dmg) / 14, 0.3); if (dmg >= 100 && att === me) FX.slowmo(0.12); } else if (nearCam(hx, hy, 220)) FX.shake(2.5, 0.2);
    } else if (ckind === 'opening') {                  // 開幕（V0.8.1）：每一刀一道猩紅的斬痕，最後一擊交叉斬下、血往四面炸開
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; av.punchFin = fin; }
      FX.openingSlash(hx, hy, dir, av ? av.punchSide : 1, fin);
      FX.blood(hx, hy, dir + (fin ? 0 : (av && av.punchSide > 0 ? 0.7 : -0.7)), pow * (fin ? 2.4 : 1.3), true);
      if (fin) {
        FX.blood(hx, hy, dir + 2.1, 1.8, true); FX.blood(hx, hy, dir - 2.1, 1.8, true); FX.impact(hx, hy, dir, 2);
        Audio.play('flayfin', hx, hy); Audio.play('slambig', hx, hy, undefined, 0.6);
        strike(4, hx, hy, dir, mine, { onMe: id === me, col: '#ff2a3c' });
        if (mine) { FX.shake(9, 0.42); FX.slowmo(0.3); } else if (nearCam(hx, hy, 240)) FX.shake(4, 0.28);
      } else {
        Audio.play('flaycut', hx, hy, av && av.punchSide > 0 ? 1 : 0);
        strike(1, hx, hy, dir, mine, { onMe: id === me, col: '#ff2a3c' }); if (mine) FX.shake(3.5, 0.15);
      }
    } else if (ckind === 'diffuse') {                  // 血液擴散（V0.8.1）：炸開的那一下噴血（大特效在 gb 事件）；血霧的每一跳只冒一點血氣
      if (mistTick) { FX.mistHit(hx, hy); if (id === me) Audio.play('hit', hx, hy, dmg, 0.45); }
      else {
        FX.blood(hx, hy, dir, Math.min(2.4, pow * 1.4), true); FX.scarletHit(hx, hy, dir);
        Audio.play('dashhit', hx, hy, undefined, mine ? 0.8 : 0.45);
        strike(1, hx, hy, dir, mine, { onMe: id === me, col: '#ff2a3c' }); spray(hx, hy, dir, dmg, 0.9);
        if (mine) { FX.shake(3, 0.18); } else if (nearCam(hx, hy, 200)) FX.shake(1.5, 0.15);
      }
    } else if (ckind === 'gnaw') {                     // 主動的食人巫術（V0.7.2）：咬一口，血噴出來、碎肉飛進溫迪戈嘴裡
      var gpp = posOf(att);
      FX.gnawBite(hx, hy, gpp ? gpp.x : hx, gpp ? gpp.y : hy, dir);
      FX.blood(hx, hy, Math.random() * 6.28, Math.min(2.4, pow * 1.2), true);
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; }
      Audio.play('flayfin', hx, hy, undefined, mine ? 0.9 : 0.5);
      strike(1, hx, hy, dir, mine, { onMe: id === me, col: '#e5484d' });
      if (mine) { FX.shake(4, 0.2); } else if (nearCam(hx, hy, 200)) FX.shake(2, 0.15);
    } else if (ckind === 'assault') {                  // 暗黑強襲（V0.9.2）：每一下一道黑紫的衝擊，左右輪流；最後一腳把人踢飛
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; av.punchFin = fin; }
      FX.assaultHit(hx, hy, dir, av ? av.punchSide : 1, fin);
      FX.blood(hx, hy, dir + (fin ? 0 : (av && av.punchSide > 0 ? 0.8 : -0.8)), pow * (fin ? 2 : 1.1), true);
      FX.impact(hx, hy, dir, fin ? 2 : 0.9);
      if (fin) {
        FX.blood(hx, hy, dir + 0.5, 1.6, true); FX.blood(hx, hy, dir - 0.5, 1.6, true);
        Audio.play('slam', hx, hy); Audio.play('punch', hx, hy, 2); Audio.play('dashhit', hx, hy, undefined, 0.7);
        strike(4, hx, hy, dir, mine, { onMe: id === me, col: '#c9a8ff' });
        if (mine) { FX.shake(9, 0.4); FX.slowmo(0.22); } else if (nearCam(hx, hy, 240)) FX.shake(4, 0.26);
      } else {
        Audio.play('punch', hx, hy, av && av.punchSide > 0 ? 1 : 0);
        strike(1, hx, hy, dir, mine, { onMe: id === me, every: 0.2, col: '#c9a8ff' }); if (mine) FX.shake(3.5, 0.14);
      }
    } else if (ckind === 'onslaught') {                // 盾擊（V0.7.2，超速進擊中）：冰藍的衝擊往前炸開，對方被撞飛
      FX.bash(hx, hy, dir, true); FX.blood(hx, hy, dir, pow, true);
      FX.impact(hx, hy, dir, 1.2);
      Audio.play('shield', hx, hy, undefined, 0.6); Audio.play('dashhit', hx, hy);
      strike(1, hx, hy, dir, mine, { onMe: id === me, col: '#dff4ff' });
      if (mine) { FX.shake(4.5, 0.22); } else if (nearCam(hx, hy, 200)) FX.shake(2, 0.15);
    } else if (skill === 'undying') {                   // ---- V0.9.4（血宴君王）---- 不墜王座抽血：血沿著弧線流向君王，不震動
      var udp = posOf(att);
      FX.undyingDrain(hx, hy, udp ? udp.x : hx, udp ? udp.y - 4 : hy - 12);
      if (id === me) Audio.play('hit', hx, hy, dmg, 0.5);
    } else if (skill === 'flightburst') {               // 夜翼君臨的落地血爆（大特效在 fy 事件）
      FX.blood(hx, hy, dir, Math.min(2.4, pow * 1.3), true); FX.impact(hx, hy, dir, 1.6);
      Audio.play('dashhit', hx, hy);
      strike(3, hx, hy, dir, mine, { onMe: id === me, col: '#ff2a3c' }); spray(hx, hy, dir, dmg, 1);
      if (mine) FX.shake(5, 0.26); else if (nearCam(hx, hy, 200)) FX.shake(2.5, 0.2);
    } else if (ckind === 'feed') {                      // 御膳：咬一口，血被吸進君王嘴裡
      var fdp = posOf(att);
      FX.feedBite(fdp ? fdp.x : hx, fdp ? fdp.y : hy, hx, hy, dir);
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; }
      Audio.play('flaycut', hx, hy, 1, mine ? 0.9 : 0.5);
      strike(1, hx, hy, dir, mine, { onMe: id === me, every: 0.24, col: '#ff2a3c' }); if (mine) FX.shake(3.5, 0.18);
    } else if (ckind === 'torrent') {                   // 傾杯成河：一跳一跳的，不震動
      FX.blood(hx, hy, dir, 0.6, false); if (Math.random() < 0.5) FX.mistHit(hx, hy);
      if (id === me) Audio.play('hit', hx, hy, dmg, 0.5);
    } else if (ckind === 'lash') {                      // 苛政／暴政：一鞭一道血痕
      FX.blood(hx, hy, Math.random() * 6.28, Math.min(2, pow * 1.3), true); FX.kingSlash(hx, hy, dir, !!ck0.grand);
      Audio.play('flaycut', hx, hy, 0, mine ? 0.8 : 0.4);
      strike(1, hx, hy, dir, mine, { onMe: id === me, every: 0.15, col: '#ff2a3c' }); if (mine) FX.shake(ck0.grand ? 3.5 : 2.5, 0.14);
    } else if (ckind === 'pikes') {                     // 環列儀仗：被長槍貫穿
      FX.spearPierce(hx, hy, dir, true); FX.blood(hx, hy, dir, Math.min(2, pow), false);
      Audio.play('hit', hx, hy, dmg, mine ? 1 : 0.6);
      strike(1, hx, hy, dir, mine, { onMe: id === me, every: 0.2, col: '#ff2a3c' }); if (mine) FX.shake(3, 0.16);
    } else if (lich) {                                  // 巫妖的技能、引爆咒印（V0.8）：靈火從傷口噴出來；一跳一跳的持續傷害不震動
      FX.soulHit(hx, hy, dir, Math.min(2.2, 0.5 + dmg / 16), false);
      if (lichDot) { if (id === me) Audio.play('hit', hx, hy, dmg, 0.5); }
      else {
        FX.blood(hx, hy, dir, pow, true);
        if (ckind === 'gravearms') FX.impact(hx, hy, dir, 1.3);
        Audio.play(skill === 'curse' ? 'crit' : 'dashhit', hx, hy, undefined, mine ? 0.8 : 0.45);
        strike(ckind === 'gravearms' || dmg >= 30 ? 1 : 0, hx, hy, dir, mine, { onMe: id === me, col: '#5dffc4' }); spray(hx, hy, dir, dmg, 0.9);
        if (mine) { FX.shake(2 + dmg / 12, 0.2); } else if (nearCam(hx, hy, 200)) FX.shake(1.5, 0.15);
      }
    } else if (skill === 'nailpursuit') {               // 釘子追擊（V0.9.5）：一根金釘釘下來，一小撮金色的火星，不噴血、不震動
      if (GD) GD.onHit('nail', hx, hy, dir, dmg, fin);
    } else if (GK[ckind]) {                             // 品牌經理的四種技能（V0.9.5）：金色的火星和電弧；砸地、落地的大特效在 cs 事件
      if (GD) GD.onHit('skill', hx, hy, dir, dmg, fin);
      FX.blood(hx, hy, dir, Math.min(2.6, pow), true);
      if (fin || dmg >= 40) FX.impact(hx, hy, dir, Math.min(2, 0.8 + dmg / 60));
      Audio.play(fin ? 'dashhit' : 'hit', hx, hy, dmg, mine ? 0.9 : 0.5);
      strike(fin ? (ckind === 'sever' || ckind === 'proclaim' ? 4 : 3) : (dmg >= 28 ? 1 : 0), hx, hy, dir, mine, { onMe: id === me, col: '#ffd84a', every: fin ? 0 : 0.2 }); spray(hx, hy, dir, dmg, fin ? 1.2 : 0.8);
      if (mine) { FX.shake(fin ? 7 : 1.5 + dmg / 16, fin ? 0.34 : 0.16); } else if (fin && nearCam(hx, hy, 240)) FX.shake(3, 0.24);
    } else if (DS && (skill === 'hexfire' || skill === 'recoilbullet' || (Wd && Wd.circle) || (ck0 && DS.isMine(ck0)))) {      // 魔彈射手（V0.16）：魔彈、三種技能、身上的火、第七發射死自己——爆開的火、頓幀、聲音都在 devilshot.js
      var hxk = skill === 'hexfire' ? 'burn' : (skill === 'recoilbullet' ? 'recoil' : (ck0 ? ckind : 'bullet'));
      if (hxk !== 'burn' && hxk !== 'downpour') { FX.blood(hx, hy, dir, Math.min(2.4, pow * 1.1), true); if (dmg >= 40) FX.impact(hx, hy, dir, Math.min(2, 0.8 + dmg / 90)); }
      DS.onHit(hxk, hx, hy, dir, dmg, mine, t, id === me);
    } else if (CO && Wd && (Wd.heft || hw === PA.weaponConfig.crashW)) {      // 歌利亞（V0.45）：大劍、被推去撞牆
      CO.onHit(hw, hx, hy, dir, dmg, res, mine, id === me);
    } else if (WY && Wd && (Wd.id === 'wyrmclaw' || Wd.breath || Wd.id === 'venom')) {      // 林德蠕龍（V0.63）：前爪、尾掃、毒液吐息、中毒的一跳
      WY.onHit(Wd.id === 'venom' ? 'venom' : (Wd.breath ? 'breath' : (av && av.swingW === hw && W[hw].chain[av.swingStep] && W[hw].chain[av.swingStep].tail ? 'tail' : 'claw')), hx, hy, dir, dmg, fin, mine, id === me);
    } else if (DC && (DC.mineW(Wd) || (ck0 && DC.isMine(ck0)))) {      // 傷害控制（V0.71）：消防斧、斧頭的火、匕首、處決的每一下
      DC.onHit(ck0 && DC.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me);
    } else if (BW && ((Wd && Wd.sunder) || (ck0 && BW.isMine(ck0)))) {      // 禁軍（V0.67）：鐧、盾擊、橫掃與砸地
      BW.onHit(ck0 && BW.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me, att);
    } else if (ML && ((Wd && Wd.luster) || hw === PA.weaponConfig.moonfieldW || (ck0 && ML.isMine(ck0)))) {      // 月面騎士（V0.66）：劍、精神穩定場燒召喚物、連擊的每一下、長槍
      ML.onHit(ck0 && ML.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me, att, t, bctx(quiet));
    } else if (BL && ((Wd && Wd.thrill) || hw === PA.weaponConfig.blissW || (ck0 && BL.isMine(ck0)))) {      // 快樂玫瑰（V0.62）：花尾、快感引爆、三種技能
      BL.onHit(ck0 && BL.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me);
    } else if (EL && ((Wd && Wd.moth) || hw === PA.weaponConfig.mothW || (ck0 && EL.isMine(ck0)))) {      // 女妖（V0.51）：咒言、死蝶引爆、三種技能
      EL.onHit(ck0 && EL.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me);
    } else if (EN && Wd && Wd.wave) {                   // 音波（V0.47）
      FX.blood(hx, hy, dir, 0.3, false); EN.onHit(hx, hy, dir, dmg, mine, id === me);
    } else if (MQ && ((Wd && Wd.form) || (ck0 && MQ.isMine(ck0)))) {      // 魅影（V0.43）：九種武器各自的命中、環繞、Furioso
      MQ.onHit(ck0 && MQ.isMine(ck0) ? ckind : '', hw, hx, hy, dir, dmg, fin, mine, id === me, av);
    } else if (KG && ((Wd && (Wd.id === 'shide' || Wd.id === 'hellfire')) || (ck0 && KG.isMine(ck0)))) {      // 巫女（V0.27）：紙垂、荒魂的火、六招
      var kgk = ck0 ? ckind : (Wd.id === 'hellfire' ? 'fire' : 'shide');
      if (kgk !== 'fire' && kgk !== 'harae' && !(kgk === 'homura' && dmg < 10)) FX.blood(hx, hy, dir, Math.min(2.2, pow * (kgk === 'sanzen' ? 1.3 : 0.9)), true);
      KG.onHit(kgk, hx, hy, dir, dmg, fin, mine, id === me);
    } else if (YU && ((Wd && (Wd.id === 'gift_coal' || Wd.id === 'gift_prank' || Wd.id === 'shellfire' /* V0.64.2：砲彈的火 */)) || (ck0 && YU.isMine(ck0)))) {      // 聖誕魔人（V0.21）：煤炭、整人玩具、盒子咬人、長爪
      var yk = ck0 ? (ckind === 'maw' ? 'bite' : 'claw') : (Wd.id === 'gift_prank' ? 'prank' : 'coal');
      if (yk !== 'coal' || dmg > 10) FX.blood(hx, hy, dir, Math.min(2, pow * (yk === 'bite' ? 1.4 : 1)), true);
      if (yk === 'claw' || yk === 'prank') FX.impact(hx, hy, dir, 1.1);
      YU.onHit(yk, hx, hy, dir, dmg, fin, mine, id === me);
    } else if (GS && ck0 && GS.isMine(ck0)) {           // 皮行者的四足奔行（V0.17）：撲倒
      FX.blood(hx, hy, dir, pow * 1.1, true); FX.impact(hx, hy, dir, 1.2); V(id).downAng = dir;
      GS.onHit('pounce', hx, hy, dir, dmg, fin, mine, id === me);
    } else if (WH && ck0 && WH.isMine(ck0)) {           // 杜拉罕（V0.11）：連斬的每一刀、騎馬衝撞、騎乘中的撞擊——刀光、火花、頓幀都在 wildhunt.js
      FX.blood(hx, hy, dir, Math.min(2.6, pow * (fin ? 1.8 : 1.1)), true);
      if (fin) { FX.blood(hx, hy, dir + 0.5, 1.2, true); FX.blood(hx, hy, dir - 0.5, 1.2, true); FX.impact(hx, hy, dir, ckind === 'behead' ? 1.8 : 1.5); }
      if (ckind === 'behead' && av) { av.punchT = t; }
      WH.onHit(ckind === 'behead' ? 'behead' : (ckind === 'mount' ? 'ram' : 'trample'), hx, hy, dir, dmg, fin, mine, nearCam(hx, hy, 240));
    } else if (AL && ck0 && AL.isMine(ck0)) {           // 魅魔的六種技能（V0.12）：愛心、暗金、猩紅、墨綠的火花都在 allure.js；深淵一跳一跳的、慾望的抽取不噴血
      if (ckind !== 'abyss' && ckind !== 'haze') FX.blood(hx, hy, dir, Math.min(2.4, pow * (ckind === 'wrath' ? 1.5 : 0.8)), true);
      if (ckind === 'wrath') FX.impact(hx, hy, dir, Math.min(2, 1 + dmg / 60));
      AL.onHit(ckind, hx, hy, dir, dmg, fin, mine, nearCam(hx, hy, 240), id === me);
    } else if (ckind === 'blight' || ckind === 'doom') {      // 食腐者之王的死亡風暴、即死年：傷口流出來的是灰，不是血。風暴一跳一跳的，不震動
      PA.Requiem.drain(hx, hy, dir, ckind === 'doom' ? Math.max(0.9, pow) : pow * 0.6);
      if (ckind === 'blight') { if (id === me) Audio.play('hit', hx, hy, dmg, 0.5); }
      else {
        FX.impact(hx, hy, dir, Math.min(1.6, 0.6 + dmg / 60)); Audio.play('dashhit', hx, hy, undefined, mine ? 0.9 : 0.5);
        strike(ckind === 'doom' ? 3 : 1, hx, hy, dir, mine, { onMe: id === me, col: '#dfe9d8', tick: dmg }); if (mine) FX.shake(3 + dmg / 14, 0.26);
      }
    } else if (skill === 'charskill') {                 // 角色技能（衝刺撞擊、範圍衝擊）：顏色看那個技能
      var ccol = (ck0 && ck0.color) || '#f2c037';
      FX.blood(hx, hy, dir, pow * 1.2, true);
      FX.ring(hx, hy, 3, 26, 0.26, ccol); FX.ring(hx, hy, 2, 16, 0.18, '#ffffff');
      FX.impact(hx, hy, dir, Math.min(2, 0.8 + dmg / 40));
      Audio.play('dashhit', hx, hy);
      strike(1, hx, hy, dir, mine, { onMe: id === me, col: ccol, tick: dmg });
      if (mine) { FX.shake(3 + dmg / 12, 0.26); } else if (nearCam(hx, hy, 220)) FX.shake(2.5, 0.2);
    } else if (skill === 'rush') {                      // 超速撞擊
      FX.blood(hx, hy, dir, pow * 1.3, true);
      FX.ring(hx, hy, 3, 32, 0.28, '#9fe8ff'); FX.ring(hx, hy, 2, 20, 0.2, '#ffffff');
      FX.impact(hx, hy, dir, 1.8);
      Audio.play('dashhit', hx, hy);
      strike(2, hx, hy, dir, mine, { onMe: id === me, col: '#9fe8ff' });
      if (mine) { FX.shake(7, 0.32); } else if (nearCam(hx, hy, 220)) FX.shake(3, 0.22);
    } else if (Wd && Wd.tail) {                         // 巨尾（V0.19）：砸下的震動、水花在 wt 事件，這裡只有被打到的人
      FX.blood(hx, hy, dir, Math.min(2.6, pow), true); FX.impact(hx, hy, dir, fin ? 2 : 1.4); if (LV) LV.onHit('tail', hx, hy, dir, dmg, fin, mine, id === me);
      Audio.play('dashhit', hx, hy, undefined, mine ? 0.9 : 0.5);
    } else if (Wd && Wd.wallSlam && fin) {              // 被踹到牆上（V0.19）：牆上的裂痕在 wk 事件
      FX.blood(hx, hy, dir + Math.PI, 1, false); if (LV) LV.onHit('wall', hx, hy, dir, dmg, fin, mine, id === me);
    } else if (type === 'throw') {                      // 破片：爆炸本身的特效在 ex 事件，這裡只有被炸到的人噴血
      FX.blood(hx, hy, dir, Math.min(3, pow * 1.2), true);
      if (dmg >= 40) FX.blood(hx, hy, dir + 0.6, 1.2, true);
      strike(dmg >= 60 ? 3 : (dmg >= 30 ? 1 : 0), hx, hy, dir, mine, { onMe: id === me, soft: 1, tick: dmg }); if (dmg >= 14) RS.add('cone', { x: hx, y: hy, r: Math.min(36, 12 + dmg * 0.4), a: dir, half: 0.6, m: 'dust', at: 0.06, t: 0.5 });      // V0.31
    } else if (type === 'melee') {
      var finisher = !!(av && av.swingFin && t - av.swingT < 0.6 && av.swingW === hw), aen = att ? entOf(att) : null;
      FX.blood(hx, hy, dir, pow * (finisher ? 1.4 : 1), true);
      if (aen && (aen.fl & FL.EMPOWER)) FX.scarletHit(hx, hy, dir);                     // 猩紅之爪打中：多一道猩紅的爪痕
      if (Wd.arcColor2 && Wd.id !== 'gohei') FX.kingSlash(hx, hy, dir, finisher);                            // 君主之刃（V0.9.4）：多一道猩紅的斬痕和金屑
      if (blunt(Wd)) FX.ring(hx, hy, 2, 10, 0.14, '#ffffff');
      if (dmg >= 40 || finisher) FX.impact(hx, hy, dir, Math.min(2, dmg / 40));          // 重擊
      if (YU && Wd.id === 'birch') YU.onHit('birch', hx, hy, dir, dmg, finisher, mine, id === me);      // 樺樹枝（V0.21）：斷掉的細枝和血
      else if (KG && Wd.id === 'gohei') KG.onHit('gohei', hx, hy, dir, dmg, finisher, mine, id === me);      // 御幣（V0.27）：紙屑和鈴聲
      else if (Wd.id === 'boneclaw') { /* 聲音在 guise.js */ } else if (LV && Wd.wallSlam) LV.onHit('stomp', hx, hy, dir, dmg, finisher, mine, id === me);      // 踹（V0.19）
      else if (Wd.fists || Wd.body) Audio.play('punch', hx, hy, finisher ? 2 : (av && av.swingSide > 0 ? 1 : 0)); else Audio.play('melee', hx, hy, hw);      // 空手（拳頭、V0.9.2 拳腳）
      if (Wd.body && finisher) { FX.ring(hx, hy, 2, 16, 0.2, Wd.arcColor || '#ffffff'); Audio.play('dashhit', hx, hy, undefined, mine ? 0.6 : 0.35); }      // 踢擊：多一圈衝擊
      if (att === me) FX.shake(1.5 + dmg / 18 + (finisher ? 1.5 : 0), finisher ? 0.18 : 0.12);
      // 每一下普攻打中都有停頓：輕、重（28 以上）、連段最後一下；噴出去的殘留跟著攻擊方向
      strike(finisher ? 2 : (dmg >= 28 ? 1 : 0), hx, hy, dir, mine, { onMe: id === me, every: Wd.cooldown, col: Wd.arcColor }); spray(hx, hy, dir, dmg * (finisher ? 1.4 : 1), finisher ? 0.5 : 0.4);
      if (Wd.slam && GD) { GD.onHit('maul', hx, hy, dir, dmg, fin); if (mine) FX.shake(3 + dmg / 16, 0.2); }      // 巨錘（V0.9.5）：金色的火星和電弧
      if (WH && Wd.id === 'thornblade') WH.onHit('blade', hx, hy, dir, dmg, finisher, mine, false);                // 荊棘大劍（V0.11）：幽藍的火花
      if (GS && Wd.id === 'boneclaw') GS.onHit('claw', hx, hy, dir, dmg, finisher, mine);                          // 骨爪（V0.17）：撕開的肉和骨屑
      if (AL && Wd.id === 'tailwhip') AL.onHit('whip', hx, hy, dir, dmg, finisher, mine, false, id === me);        // 惡魔尾鞭（V0.12）：粉紅的火花和小愛心
    } else if (FN && Wd && Wd.thread) {                 // 絲線（V0.33）：一枚金幣、金色的火星
      FX.blood(hx, hy, dir, dmg / 34, false); FN.onHit(hx, hy, dir, dmg, crit, mine, id === me);
    } else {                                            // 槍
      if (Wd && Wd.bolt) PA.Requiem.drain(hx, hy, dir, dmg / 40); else FX.blood(hx, hy, dir, dmg / 30, false);      // 食腐者之王的法術：散出來的是灰
      if (Wd && Wd.spear) FX.spearPierce(hx, hy, dir, false);                           // 凝血矛（V0.9.4）：貫穿過去
      if (dmg >= 40) FX.impact(hx, hy, dir, Math.min(1.6, dmg / 50));
      if (AL && Wd && Wd.maw) AL.onHit('maw', hx, hy, dir, dmg, false, mine, false, id === me);                    // 暴食的渴望（V0.12）：咬合
      Audio.play('hit', hx, hy, dmg);
      // 子彈：停頓照射速縮短（夜宴 0.12 秒一發只停一格），不畫亮光；重的（狙擊）才有尾音
      strike(dmg >= 40 ? 1 : 0, hx, hy, dir, mine, { onMe: id === me, every: Wd ? Wd.cooldown : 0.3, soft: dmg < 20, mute: dmg < 20 }); spray(hx, hy, dir, dmg, Wd && Wd.stream ? 0.35 : 0.4, 0.5);
    }
    if (crit && !(FN && Wd && Wd.thread)) { FX.crit(hx, hy); Audio.play('crit', hx, hy, undefined, mine ? 1 : 0.5); if (mine) FX.hitstop(FX.STOP.heavy, Wd && Wd.cooldown); }

    if (seen) {
      var col = id === me ? '#ff5a5f' : (att === me ? '#f2c037' : '#f4f4ec');
      if (skill === 'execute') FX.dmg(hx, hy - 4, dmg + '!', crit ? CRIT_COL : '#ff5a5f', dmg >= 75 ? 2.5 : 2.1);
      else if (skill === 'dragon') FX.dmg(hx, hy - 4, dmg + '!', crit ? CRIT_COL : '#ff8a3c', 1.7 + dmg / 160);
      else if (skill === 'deathfog') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#b668e8', 1, false);
      else if (skill === 'venom') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#7fd04a', 0.85, false);      // 中毒（V0.63）
      else if (skill === 'realm' || skill === 'converge') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#a8364a', 0.8, false);      // V0.65
      else if (skill === 'bleed') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#c8102e', 0.85, false);
      else if (river) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff6b7a', 1, false);
      else if (ckind === 'gnaw') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff6b7a', 1.3, false);
      else if (ckind === 'diffuse') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff6b7a', mistTick ? 0.9 : 1.3, false);
      else if (ckind === 'opening' && !fin) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff2a3c', 1.3, false);
      else if (ckind === 'assault' && !fin) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#c9a8ff', 1.3, false);
      else if (lich) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : (skill === 'curse' ? '#f2fff9' : '#5dffc4'), lichDot ? 1 : 1.3, false);
      else if (skill === 'nailpursuit') dmgNumber(id, att, dmg, hx + (Math.random() - 0.5) * 10, hy, id === me ? '#ff5a5f' : '#ffd84a', 0.85, false);      // 釘子追擊（V0.9.5）：一小個金色的數字
      else if (GK[ckind] && !fin) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ffe680', 1.2, false);
      else if (skill === 'hexfire') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#94b8ff', 0.85, false);      // 魔彈射手（V0.16）
      else if (skill === 'recoilbullet') FX.dmg(hx, hy - 4, dmg + '!', '#ff5a5f', 2.4);
      else if (DS && ck0 && DS.isMine(ck0)) { if (ckind === 'seventh') FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : '#cfdcff', 2.5); else dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : DS.colorOf(ckind), ckind === 'downpour' ? 1 : 1.5, false); }
      else if (Wd && Wd.tail) FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : (fin ? '#d8fff0' : '#62dcbf'), fin ? 2.6 : 1.8);      // 巨尾（V0.19）
      else if (Wd && Wd.wallSlam && fin) dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#62dcbf', 1.5, false);
      else if (skill === 'axefire') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff8a3c', 0.85, false);      // 消防斧的火（V0.71）
      else if (ckind === 'purge') dmgNumber(id, att, dmg, hx + (Math.random() - 0.5) * 14, hy, id === me ? '#ff5a5f' : '#ff8a80', 1.1, false);
      else if (skill === 'shellfire') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff8a3c', 0.85, false);      // 砲彈的火（V0.64.2）
      else if (skill === 'hellfire') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff8a3c', 0.85, false);      // 巫女（V0.27）
      else if (KG && ck0 && KG.isMine(ck0)) { if (ckind === 'sanzen') FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : (dmg >= 50 ? '#ffffff' : '#ff6a4a'), dmg >= 50 ? 2.7 : 2); else dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : (ckind === 'homura' ? '#ff8a3c' : (ckind === 'muga' ? '#ffffff' : '#ffe9b0')), ckind === 'homura' && dmg < 10 || ckind === 'muga' ? 0.95 : 1.4, false); }
      else if (Wd && Wd.circle) FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : '#a9c4ff', 1.9);
      else if (AL && ck0 && AL.isMine(ck0)) { if (ckind === 'wrath') FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : '#ff8a8f', 2.2); else dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : AL.colorOf(ckind), ckind === 'abyss' ? 0.95 : 1.25, false); }      // 魅魔（V0.12）：每一招自己的顏色
      else if (WH && ck0 && WH.isMine(ck0)) { if (fin) FX.dmg(hx, hy - 4, dmg + '!', id === me ? '#ff5a5f' : '#bfe6ff', ckind === 'behead' ? 2.4 : 2.1); else dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#9fd8ff', 1.2, false); }      // 杜拉罕（V0.11）
      else if (skill === 'undying') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#f2c037', 0.9, false);      // V0.9.4（血宴君王）：一跳一跳的合併成一個數字
      else if (ckind === 'torrent') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff6b7a', 0.95, false);
      else if (ckind === 'feed' || ckind === 'lash' || ckind === 'pikes') dmgNumber(id, att, dmg, hx, hy, id === me ? '#ff5a5f' : '#ff2a3c', 1.2, false);
      else if (fin && skill) FX.dmg(hx, hy - 4, dmg + '!', crit ? CRIT_COL : (skill === 'charskill' ? (ckind === 'hurl' ? (ruinOf(att) ? '#ff5a6a' : '#9fd8ff') : (GK[ckind] ? '#ffd84a' : (ckind === 'doom' ? '#dfe9d8' : '#e5484d'))) : '#ff8a3c'), skill === 'charskill' ? (ckind === 'sever' ? 2.8 : 2.3) : 1.9);
      else dmgNumber(id, att, dmg, hx, hy, col, 1 + dmg / 60, crit);
    }
    if (id === me) { if (skill !== 'deathfog' && skill !== 'realm' && skill !== 'converge' && skill !== 'bleed' && skill !== 'venom' && skill !== 'hexfire' && skill !== 'hellfire' && skill !== 'shellfire' && skill !== 'axefire' && !(ckind === 'homura' && dmg < 10) && skill !== 'nailpursuit' && !river && !lichDot && !mistTick && skill !== 'undying' && ckind !== 'torrent' && ckind !== 'abyss') { FX.shake(Math.min(14, 2 + dmg / 10), 0.18); Audio.play('hurt'); } HUD.hurt(dmg); }
    if (att === me && id !== me) {
      hitMark = 0.22; killMark = false; critMark = crit;
      if (combo === 3 || combo === 5 || combo === 10 || (combo > 10 && combo % 5 === 0)) Audio.play('combo', undefined, undefined, combo);
    }
  }

  /*
   * 主動的食人巫術（V0.7.2，溫迪戈的「啃食」）。處理了就回傳 true
   *   ['cs', id, 1, 抓到誰, 格, uid]                       撲倒對方（對方進入倒地的樣子，跟拳頭的抓取技能一樣）
   *   ['cs', id, 7, 回了多少, 格, uid]                     咬一口回的血（咬下去的血和碎肉在 hit 事件）
   *   ['cs', id, 2, 咬了幾口, 格, uid, 對象, 原因]          放開（原因 0 咬完、1 對象倒下或離開、2 被打斷、3 技能不見了）
   *   ['cs', id, 6, 擋下的人（0 = 沒人）, 格, uid]         撲空
   */
  function onGnaw(e, cph, ck, t, quiet) {
    var id = e[1], me = Net.myId, v = V(id), p = posOf(id), ent = entOf(id), other, tv, tp;
    if (cph === 6) {
      other = e[3] || 0;
      if (p && ent && !quiet) { if (PA.Ruin) { PA.Ruin.claw(p.x, p.y, ent.aim, ck.range, ck.arc); Audio.play('ruingrip', p.x, p.y, undefined, 0.8); } FX.dust(p.x + Math.cos(ent.aim) * 10, p.y + Math.sin(ent.aim) * 10, 5, 34); Audio.play('whiff', p.x, p.y, undefined, 0.6); }
      if (other) { tp = posOf(other); if (tp && !quiet) { FX.sparks(tp.x, tp.y, Math.random() * 6.28, 8, '#cfe9ff'); Audio.play('shield', tp.x, tp.y); } }
      if (id === me) HUD.toast(ck.name + (other ? '：被盾擋下了' : '：沒抓到人'), '#aab4c4');
      return true;
    }
    if (cph === 1) {
      other = e[3] || 0;
      v.grabT = t; v.grabCode = 0; v.grabTarget = other; v.punchT = -9; v.punchFin = false; v.punchSide = 1;
      tv = V(other); tv.downBy = id; tp = posOf(other);
      tv.downAng = (p && tp) ? Math.atan2(tp.y - p.y, tp.x - p.x) : (ent ? ent.aim : 0);
      if (!quiet && (tp || p)) {
        var gp = tp || p;
        if (PA.Ruin && ent && p) { PA.Ruin.claw(p.x, p.y, ent.aim, ck.range, ck.arc); Audio.play('ruingrip', p.x, p.y); }      // V0.61：爪痕和判定一樣大
        FX.gnawGrab(p ? p.x : gp.x, p ? p.y : gp.y, gp.x, gp.y, ent ? ent.aim : 0);
        Audio.play('grab', gp.x, gp.y); Audio.play('flaycut', gp.x, gp.y, 1, 0.6);
      }
      if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 抓住啃食！', '#ff6b70'); FX.shake(4, 0.25); }
      else if (id === me) { HUD.toast(ck.name, ck.color || '#c8102e'); FX.shake(3, 0.2); }
      return true;
    }
    if (cph === 7) {
      if (p && !quiet && e[3] > 0 && FX.seen(p.x, p.y)) FX.number(p.x, p.y - 16, '+' + e[3], '#ff6b7a', 1.1);
      return true;
    }
    if (cph === 2) {
      other = e[6] || v.grabTarget;
      tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
      v.grabTarget = 0;
      if (e[7] === 2 && id === me) HUD.toast('被打斷了', '#aab4c4');
      return true;
    }
    return false;
  }

  /*
   * 終結技「開幕」（V0.8.1，吸血鬼的 R）。處理了就回傳 true
   *   ['cs', id, 0, 還差幾層, 4, uid]                         還沒解鎖（只送給自己）
   *   ['cs', id, 6, 0, 4, uid]                                準心方向沒有目標：不發動、不進冷卻
   *   ['cs', id, 1, 目標, 4, uid, 出發 x, y, 落點 x, y]       閃到目標面前、把他壓制在地（布幕拉開；每一刀在 hit 事件）
   *   ['cs', id, 2, 砍了幾刀, 4, uid, 目標, 原因]             放開（原因 0 砍完、1 目標倒下或離開、2 被打斷）
   *   ['cs', id, 2, 0, 4, uid]                                強化時間到
   */
  function onOpening(e, cph, ck, t, quiet) {
    var id = e[1], me = Net.myId, v = V(id), p = posOf(id), ent = entOf(id), other, tv, tp;
    if (cph === 0) {
      if (id === me) {
        var oc = charOfId(id), otier = oc.passive && ck.tier >= 0 ? oc.passive.buffs[ck.tier] : null;
        HUD.toast(ck.name + '：' + (otier ? '「' + otier.name + '」之後才能用（還差 ' + (e[3] || 0) + ' 層）' : '現在不能用'), '#aab4c4'); Audio.play('dry');
      }
      return true;
    }
    if (cph === 6) { if (id === me) { HUD.toast(ck.name + '：準心方向沒有目標', '#aab4c4'); Audio.play('dry'); } return true; }
    if (cph === 1) {
      other = e[3] || 0;
      v.grabT = t; v.grabCode = 0; v.grabTarget = other; v.punchT = -9; v.punchFin = false; v.punchSide = 1;
      tv = V(other); tv.downBy = id; tp = posOf(other);
      var x0 = e[6] === undefined ? (p ? p.x : 0) : e[6], y0 = e[7] === undefined ? (p ? p.y : 0) : e[7], x1 = e[8] === undefined ? x0 : e[8], y1 = e[9] === undefined ? y0 : e[9];
      tv.downAng = Math.atan2((tp ? tp.y : y1) - y1, (tp ? tp.x : x1) - x1);
      if (!quiet) {
        FX.openingStart(x0, y0, x1, y1, tp ? tp.x : x1, tp ? tp.y : y1, ck.finishAt);
        Audio.play('dash', x1, y1, undefined, id === me ? 1 : 0.6); Audio.play('grab', x1, y1); Audio.play('chargebig', x1, y1, undefined, id === me ? 0.8 : 0.5);
        if (id !== me && other !== me && nearCam(x1, y1, 260)) Audio.play('warn');
      }
      if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 的' + ck.name + '壓制！', '#ff6b70'); FX.shake(5, 0.3); }
      else if (id === me) { HUD.toast(ck.name, ck.color || '#ff2a3c'); FX.shake(4, 0.25); FX.hitstop(FX.STOP.heavy); }
      return true;
    }
    if (cph === 2) {
      if (e.length <= 6) { if (id === me && Net.mine && (Net.mine[6] & FL.ALIVE)) HUD.toast(ck.name + '的強化結束', '#aab4c4'); return true; }    // 強化時間到
      other = e[6] || v.grabTarget;
      tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
      v.grabTarget = 0;
      if (e[7] === 2 && id === me) HUD.toast('被打斷了', '#aab4c4');
      return true;
    }
    return false;
  }

  /*
   * 暗黑強襲（V0.9.2，狼之時刻的 C）。處理了就回傳 true
   *   ['cs', id, 6, 0, 格, uid]                                準心附近沒有目標：不發動、不進冷卻
   *   ['cs', id, 1, 目標, 格, uid, 出發 x, y, 落點 x, y]       化成黑影閃到目標身後、把他壓制住（每一下在 hit 事件）
   *   ['cs', id, 2, 打了幾下, 格, uid, 目標, 原因]             結束（原因 0 打完、1 目標倒下或離開、2 被打斷）
   */
  function onAssault(e, cph, ck, t, quiet) {
    var id = e[1], me = Net.myId, v = V(id), p = posOf(id), other, tv, tp;
    if (cph === 6) { if (id === me) { HUD.toast(ck.name + '：準心附近沒有目標', '#aab4c4'); Audio.play('dry'); } return true; }
    if (cph === 1) {
      other = e[3] || 0;
      v.grabT = t; v.grabCode = 0; v.grabTarget = other; v.punchT = -9; v.punchFin = false; v.punchSide = 1; v.ghostT = t;
      tv = V(other); tv.downBy = id; tp = posOf(other);
      var x0 = e[6] === undefined ? (p ? p.x : 0) : e[6], y0 = e[7] === undefined ? (p ? p.y : 0) : e[7], x1 = e[8] === undefined ? x0 : e[8], y1 = e[9] === undefined ? y0 : e[9];
      tv.downAng = Math.atan2((tp ? tp.y : y1) - y1, (tp ? tp.x : x1) - x1);
      if (!quiet) {
        FX.shadowDash(x0, y0, x1, y1);
        Audio.play('dash', x1, y1, undefined, id === me ? 1 : 0.6); Audio.play('grab', x1, y1); Audio.play('focus', x1, y1, undefined, id === me ? 0.8 : 0.5);
        if (id !== me && other !== me && nearCam(x1, y1, 260)) Audio.play('warn');
      }
      if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 的' + ck.name + '纏上了！', '#ff6b70'); FX.shake(5, 0.3); }
      else if (id === me) { HUD.toast(ck.name, ck.color || '#8a5cc8'); FX.shake(4, 0.22); FX.hitstop(0.04); }
      return true;
    }
    if (cph === 2) {
      other = e[6] || v.grabTarget;
      tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
      v.grabTarget = 0;
      if (p && !quiet) FX.ring(p.x, p.y, 3, 14, 0.2, ck.color || '#8a5cc8');
      return true;
    }
    return false;
  }

  /*
   * 血宴君王的五種技能（V0.9.4）。處理了就回傳 true。事件的格式在 server/monarch.js 開頭
   */
  function onMonarch(e, cph, ck, t, quiet) {
    var id = e[1], me = Net.myId, v = V(id), p = posOf(id), ent = entOf(id), other, tv, tp, ccl = ck.color || '#ff2a3c';
    if (ck.kind === 'feed') {
      if (cph === 6) {                                    // 0 = 範圍內沒有人（沒有發動）、1 = 沒撲到、2 = 被擋下
        if (id === me) { HUD.toast(ck.name + (e[3] === 0 ? '：附近沒有可以撲的人' : (e[3] === 2 ? '：被擋下了' : '：沒撲到')), '#aab4c4'); if (e[3] === 0) Audio.play('dry'); }
        if (p && !quiet && e[3]) { FX.dust(p.x, p.y + 4, 6, 40); Audio.play('whiff', p.x, p.y, undefined, 0.6); }
        return true;
      }
      if (cph === 1) {                                    // 撲出去
        other = e[3] || 0; tp = posOf(other); v.dashT = t;
        var px0 = e[6] === undefined ? (p ? p.x : 0) : e[6], py0 = e[7] === undefined ? (p ? p.y : 0) : e[7];
        if (!quiet) { FX.pounce(px0, py0, tp ? tp.x : px0, tp ? tp.y : py0); Audio.play('dash', px0, py0, undefined, id === me ? 1 : 0.6); Audio.play('leap', px0, py0, undefined, id === me ? 0.7 : 0.4); }
        if (other === me) Audio.play('warn');
        if (id === me) { HUD.toast(ck.name, ccl); FX.shake(2.5, 0.15); }
        return true;
      }
      if (cph === 8) {                                    // 咬住了：對方倒在地上
        other = e[3] || 0;
        v.grabT = t; v.grabCode = 0; v.grabTarget = other; v.punchT = -9; v.punchFin = false; v.punchSide = 1;
        tv = V(other); tv.downBy = id; tp = posOf(other);
        tv.downAng = (p && tp) ? Math.atan2(tp.y - p.y, tp.x - p.x) : (ent ? ent.aim : 0);
        if (!quiet && (tp || p)) { var lp0 = tp || p; FX.feedLatch(p ? p.x : lp0.x, p ? p.y : lp0.y, lp0.x, lp0.y); Audio.play('grab', lp0.x, lp0.y); Audio.play('flayfin', lp0.x, lp0.y, undefined, 0.7); }
        if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 咬住吸血！', '#ff6b70'); FX.shake(5, 0.3); } else if (id === me) FX.shake(3, 0.2);
        return true;
      }
      if (cph === 7) { if (p && !quiet && e[3] > 0 && FX.seen(p.x, p.y)) FX.number(p.x, p.y - 24, '+' + e[3], '#ff6b7a', 1.1); return true; }      // 這一口回的血（變成護盾的那一份在 ov 事件）
      if (cph === 2) {
        other = e[6] || v.grabTarget;
        tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
        v.grabTarget = 0;
        if (e[7] === 2 && id === me) HUD.toast('被打斷了', '#aab4c4');
        return true;
      }
      return false;
    }
    if (ck.kind === 'cocoon') {
      if (cph === 6) {                                    // 路上沒有人（或被盾擋下）：血絲甩了個空
        if (p && !quiet) { FX.cocoonLash(p.x, p.y, e[6] === undefined ? p.x : e[6], e[7] === undefined ? p.y : e[7], false); Audio.play('whiff', p.x, p.y, undefined, 0.7); }
        if (e[3]) { tp = posOf(e[3]); if (tp && !quiet) { FX.sparks(tp.x, tp.y, Math.random() * 6.28, 8, '#cfe9ff'); Audio.play('shield', tp.x, tp.y); } }
        if (id === me) HUD.toast(ck.name + (e[3] ? '：被盾擋下了' : '：路上沒有人'), '#aab4c4');
        return true;
      }
      if (cph === 1) {                                    // 纏住了：兩個人一起包進血繭（繭本身在 render.js 照動作畫）
        other = e[3] || 0;
        v.grabT = t; v.grabCode = 0; v.grabTarget = other; v.punchT = -9;
        tv = V(other); tv.downBy = id;
        if (!quiet && p) {
          FX.cocoonLash(p.x, p.y, e[6] === undefined ? p.x : e[6], e[7] === undefined ? p.y : e[7], true);
          Audio.play('grab', p.x, p.y); Audio.play('chargebig', p.x, p.y, undefined, id === me ? 0.9 : 0.6); Audio.play('splat', p.x, p.y);
          if (id !== me && other !== me && nearCam(p.x, p.y, 260)) Audio.play('warn');
        }
        if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 的' + ck.name + '纏住了！' + ck.duration + ' 秒後處刑', '#ff6b70', 'kill'); FX.shake(6, 0.35); Audio.play('warn'); }
        else if (id === me) { HUD.toast(ck.name + '　' + ck.duration + ' 秒（期間無敵）', ccl); FX.shake(4, 0.25); FX.hitstop(0.05); }
        return true;
      }
      if (cph === 2) {                                    // 結束：原因 1 = 目標死了（處刑完成）、0 = 演完了但目標沒死、2 = 被打斷
        other = e[6] || v.grabTarget;
        tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
        v.grabTarget = 0;
        if (p && !quiet) {
          var ca = ent ? ent.aim : 0, bx0 = p.x + Math.cos(ca) * 6, by0 = p.y + Math.sin(ca) * 6;
          FX.cocoonBurst(bx0, by0, e[7] === 1);
          Audio.play('slambig', bx0, by0); Audio.play('explode', bx0, by0, undefined, 0.6); Audio.play('flayfin', bx0, by0);
          if (id === me || other === me) { FX.shake(10, 0.5); FX.hitstop(0.1); FX.slowmo(0.3); } else if (nearCam(bx0, by0, 240)) FX.shake(5, 0.35);
        }
        return true;
      }
      return false;
    }
    // ---- 傾杯成河、苛政／暴政、環列儀仗：蓄力（階段 5、4）走共通的那一段，這裡是放出去和結束
    if (cph === 1) {
      v.chanT = t; v.chanUid = e[5]; v.windUid = -1; v.volT = -9;
      if (p && !quiet) {
        if (ck.kind === 'torrent') { FX.torrentStart(p.x, p.y, ent ? ent.aim : 0); Audio.play('dragon', p.x, p.y, 1); Audio.play('splat', p.x, p.y); Audio.play('slambig', p.x, p.y, undefined, 0.6); }
        else { FX.ascend(p.x, p.y, !!ck.grand); Audio.play('leap', p.x, p.y, undefined, id === me ? 1 : 0.7); Audio.play('slambig', p.x, p.y, undefined, ck.grand ? 0.9 : 0.6); Audio.play('charged', p.x, p.y, undefined, 0.6); }
        if (id !== me && nearCam(p.x, p.y, 300)) Audio.play('warn');
      }
      if (id === me) { HUD.toast(ck.name + '　' + (e[3] || ck.duration) + ' 秒', ccl); FX.shake(ck.grand ? 7 : 4.5, 0.35); FX.hitstop(0.05); }
      else if (p && nearCam(p.x, p.y, 260)) FX.shake(ck.grand ? 4 : 2.5, 0.3);
      return true;
    }
    if (cph === 2) {
      v.chanUid = -1;
      if (p && !quiet) { if (ck.kind === 'torrent') { FX.ring(p.x, p.y, 16, 4, 0.3, '#8c1220'); if (ent && v.sprayLen > 12) { RS.add('thrust', { x: p.x, y: p.y, r: v.sprayLen, a: ent.aim, th: (ck.width || 40) * 0.8, m: 'blood', dim: 2.2, al: 0.7, t: 2.4 }); RS.add('pool', { x: p.x + Math.cos(ent.aim) * v.sprayLen, y: p.y + Math.sin(ent.aim) * v.sprayLen, r: 22, m: 'mist', dim: 1.2, t: 2.6 }); } } else FX.descend(p.x, p.y); }
      if (id === me && e[6] !== 1) HUD.toast(ck.name + '結束', '#aab4c4');
      return true;
    }
    return false;
  }

  /*
   * Boss 模式（V0.10）的事件：['bo', 階段, …]，格式寫在 server/boss.js 開頭
   */
  function onBoss(e, t, quiet) {
    var me = Net.myId, ph = e[1], BV = PA.BossView, c = ph <= 4 ? PA.CHARACTERS.at(e[2]) : null, B = c && c.boss, x, y;
    if (ph <= 4 && !B) return;
    if (ph === 1) { HUD.toastNext(B.epithet + '・' + c.name + '\n' + e[3] + ' 秒後降臨，先找好位置', B.color, 'tier'); return; }
    if (ph === 2) {
      x = e[3]; y = e[4];
      HUD.banner(c.name, c.en.replace(/ \(Boss\)$/, ''), { name: 'BOSS 降臨', title: B.epithet }, true, true);
      if (quiet) return;
      if (BV) BV.arrive(x, y, t, e[5], B);
      Audio.play('warn'); Audio.play('slambig', x, y, undefined, 0.9); Audio.play('chargebig', x, y);
      FX.shake(nearCam(x, y, 260) ? 7 : 4, 0.6);
      return;
    }
    if (ph === 3) {
      var P = B.phases[e[3]] || B.phases[0]; x = e[4]; y = e[5];
      HUD.banner(P.name, 'Phase ' + (e[3] + 1), { name: '第 ' + (e[3] + 1) + ' 階段', title: c.name }, true, true);
      if (P.line) HUD.toast('「' + P.line + '」', B.color);
      if (quiet) return;
      if (BV) BV.shift(x, y, t, e[6], e[7], B);
      Audio.play('explode', x, y, undefined, 0.8); Audio.play('unlock'); FX.shake(8, 0.5); FX.dust(x, y + 6, 14, 90);
      return;
    }
    if (ph === 4) {
      x = e[3]; y = e[4];
      HUD.banner('打倒了' + c.name, 'Victory', { name: B.epithet, title: '' }, true, true);
      if (quiet) return;
      if (BV) BV.slain(x, y, t, B);
      Audio.play('slambig', x, y); Audio.play('explode', x, y); Audio.play('unlock'); FX.shake(11, 0.8); FX.hitstop(0.12); FX.slowmo(0.5);
      return;
    }
    if (ph === 5) {
      if (e[2] === me) HUD.toast('被抓住了！\n' + e[3] + ' 秒內隊友打夠 Boss 就能救你', '#ff6b70', 'tier');
      else { HUD.toast('快救 ' + nameOf(e[2]) + '！\n' + e[3] + ' 秒內集火 Boss（' + e[4] + ' 傷害）', '#8fffb0', 'tier'); Audio.play('warn'); }
      return;
    }
    if (ph === 6) {
      HUD.toast(e[2] === me ? '被救下來了！' : '救下了 ' + nameOf(e[2]) + '！', '#8fffb0', 'kill');
      if (!quiet) { FX.ring(e[3], e[4], 3, 24, 0.35, '#8fffb0'); FX.sparkle(e[3], e[4]); Audio.play('unlock', e[3], e[4]); }
      return;
    }
    if (ph === 7) {
      HUD.feed([nameOf(e[2]), e[4] ? '倒下了，全隊還能復活 ' + e[3] + ' 次' : '倒下了，復活次數用完了'], e[2] === me ? 'dead' : '');
      if (e[4] && e[3] === 0) HUD.toastNext('最後一次復活用掉了', '#ff8a3c', 'kill');
    }
  }

  // 角色技能的特效照施放的人的材質留殘留（V0.31）；其他事件的第二欄不一定是施放的人，各自指定
  function onEvent(e) {
    if (preparing) return;                                // V0.74：還沒露出戰場，進場時反正會整個重來
    if (e[0] !== 'cs') { eventBody(e); FX.dry = false; return; }
    RS.cur = matOf(e[1]); try { eventBody(e); } finally { RS.cur = null; }
  }
  function eventBody(e) {
    FX.dry = false;
    var t = nowS(), type = e[0], id = e[1], v, p, me = Net.myId, quiet = document.hidden, ent, tv, tp, sk, Wp;
    switch (type) {
      case 'sy': if (ST) ST.event(e); break;               // 劇本（V0.13）
      case 'shot': {
        var Wp0 = W[e[2]], wi = e[2], x = e[3], y = e[4], list = e[5], spr = PA.Sprites.weapons[wi];
        var byShade = e[6] === 2;                          // 陰影射的（V0.8）：x、y 是陰影的位置，本體不做開火的動作
        var pap = Wp0 && Wp0.id === 'shide';                 // 紙垂（V0.27）：也是技能的投射物，但照武器資料的速度和射程飛
        var skp = e[6] === 3 && !pap ? PA.CHARACTERS.skillByUid(charOfId(id), e[7]) : null;      // 技能射出去的投射物（V0.9.4 環列儀仗）：速度和射程在技能資料裡
        Wp = W[wi]; v = V(id); if (!byShade && e[6] !== 3) v.shotT = t;
        if (e[6] === 3 && !pap && list) { v.volT = t; v.volA = list[1] || 0; }
        if (quiet || !Wp || !list) break;
        var a0 = list[1], kick = Wp.kick || 2, big = Wp.sniper ? 4 : (Wp.pellets > 1 ? 3 : (kick >= 3 ? 2 : 1));
        for (var i = 0; i < list.length; i += 2) { var vb = FX.addBullet(list[i], id, wi, x, y - (skp ? 14 : 0), list[i + 1], byShade); if (vb && skp) { vb.sp = skp.speed; vb.max = skp.range; }
          if (vb && e[6] !== 3 && e[7] > 0) vb.max = e[7];      // V0.12：這一發的射程比武器資料寫的遠（被動 craving 的攻擊範圍）——照伺服器說的飛
          if (vb && Wp.moth) vb.mt = e[6] === 5 ? 2 : 1;      // V0.51：這一發附的是生蝶還是死蝶
          if (vb && Wp.turret && KN) KN.muzzle(vb, id, x, y, list[i + 1]);      // V0.64：架在砲塔上的武器，看起來從砲口出去
          else if (vb) { vb.hx = vb.hy = undefined; if (Wp.bolt && PA.Requiem) { var bh = PA.Requiem.spot(x, y, a0, v.kMv ? 'BOLT_MOVE' : 'BOLT', 0, 'tip'); vb.hx = bh.x - vb.x; vb.hy = bh.y - vb.y; } }      // 食腐者之王的法術：看起來從杖頂飛出來（requiem.js 的 bolt）
        }
        if (Wp.mount && PA.Trench) { PA.Trench.onShot(id, x, y, a0, t); break; }      // V0.73：架著的重機槍
        if (Wp.turret && KN && e[6] !== 3) { KN.onShot(id, wi, x, y, a0, t, bctx(quiet)); break; }      // V0.64：自動砲——砲口火光、拋殼、後座
        if (pap) {                                         // 御幣第三下散出去的五張（V0.27）
          var pev = (ent = entOf(id)) && PA.CHARACTERS.setOfBits(charOfId(id), ent.ps || 0) === 1;
          for (i = 0; i < list.length; i += 2) FX.markBullet(list[i], pev);
          if (KG) KG.fan(id, x, y, list[Math.floor(list.length / 4) * 2 + 1], kctx(quiet));
          break;
        }
        if (e[6] === 3) {                                  // 環列儀仗的一輪：身邊一圈血光
          FX.pikeVolley(x, y, list);
          Audio.play('shot', x, y, wi, id === me ? 0.9 : 0.6); Audio.play('swing', x, y, 50, 0.5);
          if (id === me) FX.shake(2.2, 0.12);
          break;
        }
        if (Wp.spear) {                                    // 凝血矛（V0.9.4）：手一甩擲出去，沒有火光和彈殼
          FX.spearCast(x + Math.cos(a0) * 10, y + Math.sin(a0) * 10 - 4, a0);
          Audio.play('shot', x, y, wi, id === me ? 1 : 0.7);
          if (id === me) FX.shake(1.6, 0.1);
          break;
        }
        var ml = spr ? spr.hold + spr.len : 10;
        if (Wp.knife && DC) { DC.onShot(id, x, y, a0, bctx(quiet)); break; }      // 匕首（V0.71）：手一甩，沒有火光和彈殼
        if (Wp.moth && EL) { EL.onShot(id, wi, x, y, a0, t, bctx(quiet)); break; }      // 咒言（V0.51）
        if (Wp.wave && EN) { EN.onShot(id, wi, x, y, a0, t, ectx(quiet)); break; }      // 指揮棒揮出音波（V0.47）
        if (Wp.form && MQ) { MQ.onShot(id, wi, x, y, a0, t, pctx(quiet)); break; }      // 變幻莫測抽到槍（V0.43）
        if ((Wp.thread || Wp.id === 'covenant') && FN) { FN.onShot(id, wi, x, y, a0, t, fctx(quiet)); break; }      // 絲線、盟約（V0.33）：從指尖射出去，沒有火光和彈殼
        if (Wp.maw && AL) {                                // 暴食的渴望（V0.12）：手一揮放出一張巨口，沒有火光和彈殼
          v.alShotT = t; AL.muzzle(x, y, a0, id === me);
          if (id === me) FX.shake(1.2, 0.1);
          break;
        }
        if (Wp.rune) {                                     // 卷軸：咒言從卷軸（或陰影）身上飛出去，沒有火光和彈殼
          FX.runeMuzzle(x + Math.cos(a0) * 8, y + Math.sin(a0) * 8 - 3, a0, byShade);
          Audio.play('shot', x, y, wi, byShade ? 0.45 : (id === me ? 1 : 0.8));
          break;
        }
        if (Wp.bolt) {                                     // 食腐者之王的法術：杖頂竄出魂火，沒有火光和彈殼
          if (PA.Requiem) { var mz = PA.Requiem.spot(x, y, a0, v.kMv ? 'BOLT_MOVE' : 'BOLT', 0, 'tip'); PA.Requiem.muzzle(mz.x, mz.y, a0); }
          Audio.play('shot', x, y, wi, id === me ? 0.8 : 0.6);
          if (id === me) FX.shake(0.6, 0.06);
          break;
        }
        if (Wp.stream) FX.streamMuzzle(x + Math.cos(a0) * ml, y + Math.sin(a0) * ml, a0);      // 夜宴：杯口噴出血，沒有火光和彈殼
        else {
          FX.flash(x + Math.cos(a0) * ml, y + Math.sin(a0) * ml, a0, big);
          FX.casing(x + Math.cos(a0) * 4, y + Math.sin(a0) * 4, a0);
        }
        Audio.play('shot', x, y, wi);
        if (e[6] === 1) {                                 // 瞄準眉心開著打出去的子彈：槍口多一圈紅光
          FX.ring(x + Math.cos(a0) * ml, y + Math.sin(a0) * ml, 2, 14, 0.18, '#ff3b40');
          FX.sparks(x + Math.cos(a0) * ml, y + Math.sin(a0) * ml, a0, 8, '#ff5a5f');
          Audio.play('headshot', x, y, undefined, id === me ? 1 : 0.7);
        }
        if (id === me) FX.shake(Wp.sniper ? 3.5 : (Wp.pellets > 1 ? 3 : (Wp.auto ? 0.4 + kick * 0.2 : 0.4 + kick * 0.4)), Wp.sniper ? 0.16 : 0.08);   // 後座力越大震得越多
        break;
      }
      case 'be': {
        var bw = FX.endBullet(e[1], e[2], e[3], e[4]);
        if (quiet) break;
        if (FN && W[bw] && (W[bw].thread || W[bw].id === 'covenant')) FN.onEnd(e[2], e[3], e[4], t, fctx(quiet));      // 絲線、盟約到盡頭（V0.33）
        else if (W[bw] && W[bw].rune) { FX.runeHit(e[2], e[3], false); if (e[4] === 0) Audio.play('wall', e[2], e[3], undefined, 0.3); }      // 咒言打到東西：符文碎掉
        else if (W[bw] && W[bw].bolt) { if (PA.Requiem) PA.Requiem.boltHit(e[2], e[3]); if (e[4] === 0) Audio.play('wall', e[2], e[3], undefined, 0.3); }      // 食腐者之王的法術打到東西：炸開一張骷髏形的霧
        else if (W[bw] && W[bw].maw && AL) { if (e[4] === 0) AL.mawEnd(e[2], e[3], 0); }      // 巨口（V0.12）撞到牆：咬一口（咬到人的那一口在命中事件；畫面上先撞到牆的在 effects.js）
        else if (W[bw] && W[bw].spear) { FX.spearShatter(e[2], e[3], Math.random() * 6.28, !!W[bw].proj); if (e[4] === 0) Audio.play('wall', e[2], e[3], undefined, 0.4); }      // 血矛撞到牆（V0.9.4）：碎成血晶
        else if (W[bw] && W[bw].shell) { /* 自動砲的砲彈（V0.64.2）：炸開的畫面在 Asb 事件 */ }
        else if (e[4] === 0) {
          if (W[bw] && W[bw].stream) { FX.splat(e[2], e[3], Math.random() * 6.28); Audio.play('splat', e[2], e[3], undefined, 0.5); }   // 血流打到牆：留一攤血
          else { FX.sparks(e[2], e[3], Math.random() * 6.28, 4); FX.dust(e[2], e[3], 2, 22); Audio.play('wall', e[2], e[3], undefined, 0.6); }
        }
        break;
      }
      case 'hit': onHit(e, t, quiet); break;
      case 'sw': {                                        // ['sw', id, 武器, 連段第幾下, 是不是收尾, 盾擊（V0.7.2：超速進擊中）]
        v = V(id); v.swingT = t; v.swingW = e[2]; v.swingStep = e[3] || 0; v.swingFin = !!e[4]; v.arcDone = false; v.swingBash = !!e[5];
        if (MQ && W[e[2]] && W[e[2]].form) { MQ.onSwing(id, e[2], t, pctx(quiet)); break; }      // 變幻莫測（V0.43）
        if (WY && W[e[2]] && (W[e[2]].id === 'wyrmclaw' || W[e[2]].breath)) { WY.onSwing(id, entOf(id), W[e[2]], v.swingStep, t, bctx(quiet)); break; }      // 前爪、尾掃、毒液吐息（V0.63）：自己的聲音
        if (BL && W[e[2]] && W[e[2]].thrill) BL.onSwing(id, entOf(id), W[e[2]], t, bctx(quiet));      // 花尾（V0.62）：抽出去的那一段藤
        v.swingSide = (v.swingStep & 1) ? -1 : 1;         // 左右交替（拳頭：左、右、左、右）
        if (W[e[2]] && W[e[2]].fists) v.swingSide = -v.swingSide;
        p = posOf(id);
        if (p && !quiet) { if (v.swingBash) Audio.play('dash', p.x, p.y, undefined, id === me ? 0.7 : 0.45); else Audio.play('swing', p.x, p.y, e[2], v.swingFin ? 1 : 0.8); }
        break;
      }
      case 'sk': {                                        // ['sk', id, 階段(0 取消 1 開始蓄力 2 放出去 3 瞄準眉心開 4 關), 技能代號, 原因]
        var ph = e[2]; sk = skillByCode(e[3]); v = V(id); p = posOf(id); ent = entOf(id);
        if (ph === 1) {
          v.chargeT = t; v.chargeCode = e[3]; v.chargedCue = false;
          if (p && !quiet) Audio.play(e[3] === 4 ? 'chargebig' : 'charge', p.x, p.y, undefined, id === me ? 1 : 0.7);
          if (id === me && sk) HUD.toast(sk.name + '　蓄力中' + (sk.id === 'execute' ? '（放開就跳，' + (Touch && Touch.active ? '拖到「取消」放開' : '右鍵') + '取消）' : ''), '#f2c037');
        } else if (ph === 0) {
          v.chargeCode = 0;
          if (id === me && sk) HUD.toast(e[4] === 1 ? sk.name + '　已取消' : (sk.minCharge >= sk.chargeTime ? '還沒蓄滿，取消了' : '蓄力取消'), '#aab4c4');
        } else if (ph === 2) {
          v.skT = t; v.chargeCode = 0;
          if (p && !quiet) { Audio.play('release', p.x, p.y); FX.dust(p.x, p.y + 4, 5, 40); }
        } else if (ph === 3) {
          v.focusT = t;
          if (p && ent && !quiet) { FX.focus(p.x + Math.cos(ent.aim) * 12, p.y + Math.sin(ent.aim) * 12); Audio.play('focus', p.x, p.y, undefined, id === me ? 1 : 0.8); }
          if (id === me && sk) HUD.toast(sk.name + '：這段時間射中必定暴擊', '#ff5a5f');
        } else if (ph === 4) {
          if (p && !quiet) Audio.play('focusoff', p.x, p.y, undefined, id === me ? 0.8 : 0.4);
          if (id === me && sk && e[4]) HUD.toast(e[4] === 2 ? sk.name + '被打斷了' : sk.name + '結束', '#aab4c4');
        }
        break;
      }
      case 'xl': {                                        // 全員——處刑！：['xl', id, 1 起跳, 落點 x, y, 滯空秒數, 起跳 x, y, 蓄力 %, 傷害半徑]、['xl', id, 2 落地, x, y, 打中幾人, 傷害半徑, 蓄力 %]
        v = V(id);
        if (e[2] === 1) {
          v.leap = { x0: e[6], y0: e[7], x1: e[3], y1: e[4], t0: t, dur: e[5] || 0.6, rad: e[9] || 0, pow: (e[8] === undefined ? 100 : e[8]) / 100 };
          if (!quiet) { FX.launch(e[6], e[7]); Audio.play('leap', e[6], e[7], undefined, id === me ? 1 : 0.8); }
          if (id === me) FX.shake(4, 0.2); else if (nearCam(e[6], e[7], 200)) FX.shake(2, 0.15);
          if (id !== me && !quiet && nearCam(e[3], e[4], 140)) Audio.play('warn');
        } else {
          // 沒蓄滿就跳（V0.4）：圈比較小，震動和特效也跟著打折（lp = 0.3 ~ 1）
          var lx = e[3], ly = e[4], rad = e[6] || (SK.execute && SK.execute.radius) || 64, lp = 0.3 + 0.7 * ((e[7] === undefined ? 100 : e[7]) / 100);
          v.leap = null; v.landT = t; v.airH = 0;
          if (quiet) break;
          FX.slam(lx, ly, rad);
          Audio.play('slambig', lx, ly, undefined, 0.5 + 0.5 * lp);
          if (id === me) { FX.shake(16 * lp, 0.3 + 0.4 * lp); FX.hitstop(0.1 * lp); zoomHold = t + 0.5; }
          else if (nearCam(lx, ly, 130)) FX.shake(13 * lp, 0.6);
          else if (nearCam(lx, ly, 300)) FX.shake(7 * lp, 0.45);
          else if (nearCam(lx, ly, 520)) FX.shake(3 * lp, 0.3);
          if (id === me && !e[5]) HUD.toast('沒砸到人', '#aab4c4');
        }
        break;
      }
      case 'fs': {                                        // 抓取與衝刺技能：['fs', id, 技能代號, 階段(0 落空 1 開始 2 結束), 對象, 原因或力道%, 打中幾人]
        var code = e[2], phase = e[3], other = e[4] || 0;
        v = V(id); p = posOf(id); ent = entOf(id); sk = skillByCode(code);
        if (sk && sk.id === 'dragon') {                    // 炎龍貫拳：蓄好的直拳帶著火衝出去
          if (phase === 1) {
            v.dashT = t; v.dashCode = code; v.dashPow = (e[5] || 100) / 100;
            if (p && ent && !quiet) {
              Audio.play('dragon', p.x, p.y, v.dashPow);
              FX.fireBurst(p.x - Math.cos(ent.aim) * 4, p.y - Math.sin(ent.aim) * 4, ent.aim + Math.PI, 0.4 + 0.5 * v.dashPow);
              FX.ring(p.x, p.y, 3, 22, 0.22, '#ffe9a0');
            }
            if (id === me) { FX.shake(3 + 3 * v.dashPow, 0.18); HUD.toast(sk.name + (v.dashPow >= 1 ? '　全力！' : ''), '#ff8a3c'); }
          } else if (phase === 2 && p && ent && !quiet) {    // 衝到底：拳頭前面再噴一口火
            FX.flame(p.x + Math.cos(ent.aim) * 8, p.y + Math.sin(ent.aim) * 8, ent.aim, 14 + 14 * v.dashPow, 0.5, 190, true);
            FX.dust(p.x, p.y + 4, 6, 40);
            if (id === me && !e[6]) HUD.toast('沒打到人', '#aab4c4');
          }
        } else if (sk && sk.dash) {                        // 超速
          if (phase === 1) {
            v.dashT = t; v.dashCode = code; v.dashPow = 1;
            if (p && !quiet) { Audio.play('dash', p.x, p.y); FX.ring(p.x, p.y, 3, 16, 0.2, '#9fe8ff'); FX.dust(p.x, p.y + 4, 8, 50); }
            if (id === me) FX.shake(2, 0.12);
          } else if (phase === 2 && !other && p && !quiet) FX.dust(p.x, p.y + 4, 6, 40);          // 沒撞到人：煞車揚塵
        } else if (phase === 0) {                          // 抓空了（或被盾擋下）
          if (p && ent && !quiet) {
            FX.dust(p.x + Math.cos(ent.aim) * 10, p.y + Math.sin(ent.aim) * 10, 4, 30);
            Audio.play('whiff', p.x, p.y, undefined, 0.6);
          }
          if (other) { tp = posOf(other); if (tp && !quiet) { FX.sparks(tp.x, tp.y, Math.random() * 6.28, 8, '#cfe9ff'); Audio.play('shield', tp.x, tp.y); } }
          if (id === me) HUD.toast(other ? '被盾擋下了' : '沒抓到人', '#aab4c4');
        } else if (phase === 1) {                          // 抓到了：攻擊者進入壓制姿勢，對象倒地
          v.grabT = t; v.grabCode = code; v.grabTarget = other; v.punchT = -9; v.punchFin = false; v.punchSide = 1;
          tv = V(other); tv.downBy = id; tp = posOf(other);
          tv.downAng = (p && tp) ? Math.atan2(tp.y - p.y, tp.x - p.x) : (ent ? ent.aim : 0);
          if (!quiet && (tp || p)) { var gp = tp || p; Audio.play('grab', gp.x, gp.y); FX.dust(gp.x, gp.y + 3, 8, 45); FX.ring(gp.x, gp.y, 2, 12, 0.16, code === 6 ? '#ff5a5f' : '#ffffff'); }
          if (other === me) { HUD.toast('被 ' + nameOf(id) + (code === 6 ? ' 抓住了' : ' 壓制了'), '#ff6b70'); FX.shake(3, 0.2); }
          else if (id === me && sk) HUD.toast(sk.name, '#f2c037');
        } else if (phase === 2) {                          // 結束：原因 0 打完、1 對象倒下或離開、2 攻擊者被打斷
          tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
          v.grabTarget = 0;
          if (e[5] === 2 && id === me) HUD.toast('被打斷了', '#aab4c4');
        }
        break;
      }
      case 'cs': {                                        // 角色技能：['cs', id, 階段(0 沒發動 1 發動 2 結束 3 開始瞄準 4 取消 5 開始蓄力), 數字, 第幾格, 技能的 uid]
        var cph = e[2], ck = cskillOf(id, e[4], e[5]), ccl = (ck && ck.color) || '#f2c037';
        v = V(id); p = posOf(id); ent = entOf(id);
        if (!ck) break;
        // V0.10：Boss「血宴君王」出招也打出招式的名字（品牌經理在 gilded.js）。蓄力型的在開始蓄力時，撲和纏的在發動時
        if (MONARCH[ck.kind] && charOfId(id).announce && !quiet && (cph === 5 || (cph === 1 && (ck.kind === 'feed' || ck.kind === 'cocoon'))) && (id === me || (p && nearCam(p.x, p.y, 320)))) HUD.banner(ck.name, ck.en, charOfId(id), !!ck.grand, id === me);
        if (GD && GK[ck.kind]) { GD.onSkill(e, cph, ck, t, gctx(quiet)); break; }      // 品牌經理的四種技能（V0.9.5）：演出都在 gilded.js
        if (WH && WH.isMine(ck) && WH.onSkill(e, cph, ck, t, wctx(quiet))) break;       // 杜拉罕的騎乘、騎著衝撞、連斬（V0.11）：演出都在 wildhunt.js
        if (AL && AL.isMine(ck) && AL.onSkill(e, cph, ck, t, actx(quiet))) break;       // 魅魔的六種技能（V0.12）：演出都在 allure.js
        if (YU && YU.isMine(ck) && YU.onSkill(e, cph, ck, t, yctx(quiet))) break;       // 聖誕魔人的煙囪、聖誕驚魂夜（V0.21）
        if (FN && FN.isMine(ck) && FN.onSkill(e, cph, ck, t, fctx(quiet))) break;       // 福爾圖娜的三種技能（V0.33）
        if (EL && EL.isMine(ck) && EL.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 女妖的三種技能（V0.51）
        if (BL && BL.isMine(ck) && BL.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 快樂玫瑰的三種技能和 R（V0.62）
        if (DC && DC.isMine(ck) && DC.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 傷害控制的糾正、處決、緊急醫療（V0.71）
        if (QN && QN.isMine(ck) && QN.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 如意的兩種技能（V0.68）
        if (BW && BW.isMine(ck) && BW.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 禁軍的三種技能（V0.67）
        if (ML && ML.isMine(ck) && ML.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 月面騎士的三種技能（V0.66）
        if (KN && KN.isMine(ck) && KN.onSkill(e, cph, ck, t, bctx(quiet))) break;       // 獵犬的三種技能（V0.64）
        if (EN && EN.isMine(ck) && EN.onSkill(e, cph, ck, t, ectx(quiet))) break;       // 樂團指揮：還沒登台（V0.47）
        if (MQ && MQ.isMine(ck) && MQ.onSkill(e, cph, ck, t, pctx(quiet))) break;       // 魅影的三種技能（V0.43）
        if (CO && CO.isMine(ck) && CO.onSkill(e, cph, ck, t, octx(quiet))) break;       // 歌利亞的兩種技能（V0.45）
        if (LT && LT.isMine(ck) && LT.onSkill(e, cph, ck, t, tctx(quiet))) break;       // 神父的三種技能（V0.36）
        if (KG && KG.isMine(ck) && KG.onSkill(e, cph, ck, t, kctx(quiet))) break;       // 巫女的六招（V0.27）
        if (GS && GS.isMine(ck) && GS.onSkill(e, cph, ck, t, sctx(quiet))) break;       // 皮行者的三種技能（V0.17）：演出都在 guise.js
        if (DS && DS.isMine(ck) && DS.onSkill(e, cph, ck, t, dctx(quiet))) break;       // 魔彈射手的三種技能（V0.16）：演出都在 devilshot.js
        if (cph === 1 && PA.Quartet) PA.Quartet.onCast(v, ck.kind, t);      // V0.37：發動技能的那一下換姿勢
        if (cph === 3) {                                  // 開始按住瞄準
          v.chargeT = t;
          if (p && !quiet) Audio.play('chargebig', p.x, p.y, undefined, id === me ? 0.8 : 0.5);
          if (id === me) HUD.toast(ck.name + '　瞄準中（放開就施放' + (Touch && Touch.active ? '' : '，右鍵取消') + '）', '#e5484d');
          break;
        }
        if (cph === 5) {                                  // 開始蓄力、時間到自動放出去（毀滅之戟；V0.9.1 莊嚴儀式，後面多祭壇的位置）
          v.chargeT = t; v.windUid = e[5] === undefined ? -1 : e[5];      // V0.9.4：記下蓄的是哪一個（一個角色可以有好幾個蓄力型的技能）
          if (ck.kind === 'rite' && !quiet && e[6] !== undefined) PA.Requiem.riteCall(e[6], e[7], ck.radius);
          if (p && !quiet) { Audio.play('chargebig', p.x, p.y, undefined, id === me ? 0.9 : 0.6); FX.ring(p.x, p.y + 3, 22, 6, 0.3, ccl); }
          if (id !== me && p && !quiet && nearCam(p.x, p.y, 260)) Audio.play('warn');
          if (id === me) HUD.toast(ck.name + '　蓄力中（' + (Touch && Touch.active ? (W[Net.weapon] && W[Net.weapon].shield ? '按舉盾' : '按「取消」') : '右鍵') + '取消）', ccl);      // V0.9.4：沒有盾的角色，觸控多一顆「取消」
          break;
        }
        if (cph === 4) { v.windUid = -1; if (id === me) HUD.toast(e[3] === 1 ? ck.name + '　已取消' : ck.name + '被打斷了', '#aab4c4'); break; }
        if (ck.kind === 'opening' && onOpening(e, cph, ck, t, quiet)) break;      // 終結技「開幕」（V0.8.1）
        if (ck.kind === 'assault' && onAssault(e, cph, ck, t, quiet)) break;      // 暗黑強襲（V0.9.2）
        if (cph === 0) {
          if (id === me) {
            var cpv = charOfId(id).passive, chg = charOfId(id).hunger;
            if (ck.kind === 'bloodnight' || ck.kind === 'transfuse') { HUD.toast((cpv ? cpv.stack : '層數') + '不足：' + ck.name + '還差 ' + (e[3] || 0) + ' 層', '#aab4c4'); Audio.play('dry'); }
            else if (ck.kind === 'gnaw') { HUD.toast(ck.name + '：還要再吃 ' + (e[3] || 0) + ' 人' + (chg ? '（' + chg.name + '第 ' + ck.level + ' 級解鎖）' : ''), '#aab4c4'); Audio.play('dry'); }
            else HUD.toast(ck.kind === 'heal' ? '生命已滿，' + ck.name + '沒有發動' : ck.name + '現在不能用', '#aab4c4');
          }
          break;
        }
        if (ck.kind === 'gnaw' && onGnaw(e, cph, ck, t, quiet)) break;      // 主動的食人巫術（V0.7.2）：抓人、咬、放開
        if (MONARCH[ck.kind] && onMonarch(e, cph, ck, t, quiet)) break;     // 血宴君王的五種技能（V0.9.4）
        if (cph === 1) {
          if (id === me) HUD.toast(ck.kind === 'transfuse' ? ck.name + '　生命 +' + (e[3] || 0) + '　' + ((charOfId(id).passive || {}).stack || '層數') + ' −' + (e[6] || 0)
            : (ck.kind === 'dash' && ck.again > 0 ? ck.name + (e[3] ? '　再衝！' : '　（' + ck.againWindow + ' 秒內可以再衝一次）')
              : (ck.kind === 'intimidate' ? ck.name + (e[3] ? '：震懾 ' + e[3] + ' 人，' + ck.duration + ' 秒內不能使用技能' : '：沒有震懾到人') : ck.name)), ccl);
          if (!p || quiet) break;
          if (ck.kind === 'dash') {
            v.dashT = t; v.dashCode = 0; v.dashPow = 1;
            Audio.play('dash', p.x, p.y); FX.ring(p.x, p.y, 3, 16, 0.2, ccl); FX.dust(p.x, p.y + 4, 8, 50);
            if (ck.shadow) FX.shadowBurst(p.x, p.y, ent ? ent.aim : 0);      // 化成黑影衝出去（V0.9.2 狼之時刻的超速）
            if (id === me) FX.shake(e[3] ? 3 : 2, 0.12);
          } else if (ck.kind === 'intimidate') {             // 恐嚇（V0.9.2）：仰頭一吼，一圈一圈的聲波往外推；被震懾的人在 mu 事件
            v.castT = t; v.castKind = 'intimidate';
            FX.roar(p.x, p.y - chestUp(id), ck.radius);
            Audio.play('slambig', p.x, p.y, undefined, id === me ? 0.7 : 0.45); Audio.play('focus', p.x, p.y, undefined, id === me ? 0.9 : 0.6);
            if (id !== me && nearCam(p.x, p.y, ck.radius + 40)) Audio.play('warn');
            if (id === me) FX.shake(5, 0.3); else if (nearCam(p.x, p.y, ck.radius + 60)) FX.shake(3, 0.25);
          } else if (ck.kind === 'heal') {
            FX.sparkle(p.x, p.y, ccl); FX.ring(p.x, p.y, 2, 14, 0.3, ccl);
            Audio.play('item', p.x, p.y, 3, id === me ? 1 : 0.6);
            if (e[3] && FX.seen(p.x, p.y)) FX.number(p.x, p.y - 10, '+' + e[3], ccl, 1);
          } else if (ck.kind === 'buff') {
            FX.ring(p.x, p.y, 16, 5, 0.22, '#ffffff'); FX.ring(p.x, p.y, 4, 20, 0.3, ccl); FX.sparkle(p.x, p.y, ccl);
            Audio.play('charged', p.x, p.y, undefined, id === me ? 1 : 0.7);
          } else if (ck.kind === 'collapse') {               // 特效在 cx 事件（以坍縮的位置為準）
            Audio.play('release', p.x, p.y); FX.ring(p.x, p.y, 14, 3, 0.2, '#e5484d');
          } else if (ck.kind === 'hurl') {                   // 毀滅之戟：擲出去的那一下；飛行、落地、飛回來在 hl 事件
            if (ent && ruinOf(id)) { PA.Ruin.launch(p.x + Math.cos(ent.aim) * 8, p.y + Math.sin(ent.aim) * 8 - 3, ent.aim); Audio.play('ruinthrow', p.x, p.y); }
            else if (ent) FX.spearThrow(p.x + Math.cos(ent.aim) * 8, p.y + Math.sin(ent.aim) * 8 - 3, ent.aim);
            Audio.play('release', p.x, p.y); Audio.play('swing', p.x, p.y, Net.weapon, 1);
            if (id === me) FX.shake(4, 0.2);
          } else if (ck.kind === 'bloodnight') {             // 永恆血夜：發動的那一下；之後每一幀的血河在 updateVis 和 render.js
            FX.bloodNight(p.x, p.y, ck.radius);
            Audio.play('slambig', p.x, p.y, undefined, 0.8); Audio.play('hittail', p.x, p.y, 3, id === me ? 0.9 : 0.5); Audio.play('chargebig', p.x, p.y, undefined, id === me ? 0.9 : 0.6);
            if (id !== me && nearCam(p.x, p.y, ck.radius + 60)) Audio.play('warn');
            if (id === me) { FX.shake(7, 0.4); FX.hitstop(FX.STOP.finish); } else if (nearCam(p.x, p.y, 160)) FX.shake(5, 0.35); else if (nearCam(p.x, p.y, 320)) FX.shake(2, 0.25);
          } else if (ck.kind === 'blast') {
            FX.ring(p.x, p.y, 4, ck.radius, 0.28, ccl); FX.ring(p.x, p.y, 3, ck.radius * 0.6, 0.2, '#ffffff'); FX.dust(p.x, p.y + 4, 10, 70);
            Audio.play('slam', p.x, p.y);
            if (id === me) { FX.shake(5, 0.25); if (!e[3]) HUD.toast('沒打到人', '#aab4c4'); } else if (nearCam(p.x, p.y, 200)) FX.shake(2.5, 0.2);
          } else if (ck.kind === 'empower') {                // 猩紅之爪：爪子染成猩紅（之後的樣子看旗標，在 render.js）
            FX.scarlet(p.x, p.y, ent ? ent.aim : 0);
            Audio.play('charged', p.x, p.y, undefined, id === me ? 1 : 0.7); Audio.play('flaycut', p.x, p.y, 1, id === me ? 0.8 : 0.4);
            if (id === me) FX.shake(2.5, 0.15);
          } else if (ck.kind === 'transfuse') {              // 體液循環：血往身上收回去
            FX.transfuse(p.x, p.y);
            Audio.play('item', p.x, p.y, 3, id === me ? 1 : 0.6);
            if (e[3] && FX.seen(p.x, p.y)) FX.number(p.x, p.y - 10, '+' + e[3], '#ff6b7a', 1.1);
          } else if (ck.kind === 'diffuse') {                // 血液擴散（V0.8.1）：杯口噴出一大口濃血；飛行、炸開在 gb 事件
            if (ent) FX.globLaunch(p.x + Math.cos(ent.aim) * 9, p.y + Math.sin(ent.aim) * 9 - 2, ent.aim);
            Audio.play('splat', p.x, p.y, undefined, id === me ? 1 : 0.6); Audio.play('release', p.x, p.y, undefined, id === me ? 0.7 : 0.4);
            if (id === me) FX.shake(2, 0.12);
          } else if (ck.kind === 'frenzy') {                 // 飢餓狂暴：一圈暗紅的衝擊（之後的氣場看旗標）
            FX.frenzy(p.x, p.y);
            Audio.play('chargebig', p.x, p.y, undefined, id === me ? 0.9 : 0.5); Audio.play('charged', p.x, p.y, undefined, id === me ? 0.8 : 0.4);
            if (id === me) { FX.shake(4, 0.25); FX.hitstop(FX.STOP.heavy); } else if (nearCam(p.x, p.y, 200)) FX.shake(2, 0.2);
          } else if (LICH[ck.kind]) {                        // 巫妖的六種技能（V0.8）：身上的施法動作和法陣；留在場上的東西照伺服器的清單畫（FX.drawZones）
            var ltx = e[6] === undefined ? p.x : e[6], lty = e[7] === undefined ? p.y : e[7], lang = ent ? ent.aim : 0;
            v.castT = t; v.castDark = false;
            FX.lichCast(p.x, p.y, false);
            if (ck.kind === 'firewave') { FX.fireWave(p.x, p.y, lang, ck.arc, ck.range, false); Audio.play('dragon', p.x, p.y, 0.8); }
            else if (ck.kind === 'whisper') { FX.whisperBurst(p.x, p.y, ck.radius, false); Audio.play('smoke', p.x, p.y); Audio.play('focus', p.x, p.y, undefined, 0.7); }
            else if (ck.kind === 'gravearms') { FX.armsCall(ltx, lty, ck.radius, false); Audio.play('chargebig', ltx, lty, undefined, 0.9); if (id !== me && nearCam(ltx, lty, ck.radius + 60)) Audio.play('warn'); }
            else if (ck.kind === 'vortex') { FX.vortexCall(ltx, lty, ck.radius, false); Audio.play('focus', ltx, lty); Audio.play('chargebig', ltx, lty, undefined, 0.6); if (id !== me && nearCam(ltx, lty, ck.radius + 60)) Audio.play('warn'); }
            else Audio.play('charged', p.x, p.y, undefined, id === me ? 0.9 : 0.6);                 // 恐懼、靈線的大特效在 dr / lk 事件（以位置為準）
            if (id === me) FX.shake(ck.kind === 'firewave' ? 4 : 2.5, 0.2);
          } else if (ck.kind === 'rite') {                   // 莊嚴儀式（V0.9.1）：蓄力完成，杖往下一頓（祭壇立起來的大特效在 al 事件，以祭壇的位置為準）
            v.castT = t; v.castKind = 'rite'; FX.ring(p.x, p.y, 4, 34, 0.35, PA.Requiem.G[1]); FX.ring(p.x, p.y, 38, 8, 0.4, PA.Requiem.G[3]);
            if (id === me) FX.shake(3, 0.2);
          } else if (ck.kind === 'blight' || ck.kind === 'doom') {      // 侵蝕風暴、即死年（V0.9.1）：杖往前一刺，落點的特效；之後照伺服器的清單畫（FX.drawZones）
            var ctx2 = e[6] === undefined ? p.x : e[6], cty2 = e[7] === undefined ? p.y : e[7];
            v.castT = t; v.castKind = ck.kind;
            var hnd = PA.Requiem.spot(p.x, p.y, ent ? ent.aim : 0, ck.kind === 'blight' ? 'BLIGHT' : 'DOOM', 0.12, 'lh');      // 從施法的那隻手
            if (ck.kind === 'blight') { PA.Requiem.stormCall(hnd.x, hnd.y + 4, ctx2, cty2, ck.radius); Audio.play('smoke', ctx2, cty2); Audio.play('charged', p.x, p.y, undefined, id === me ? 0.7 : 0.4); }
            else { PA.Requiem.doomCall(hnd.x, hnd.y, ctx2, cty2, ck.radius); Audio.play('chargebig', ctx2, cty2, undefined, 0.9); Audio.play('focus', ctx2, cty2, undefined, 0.6); if (id !== me && nearCam(ctx2, cty2, ck.radius + 80)) Audio.play('warn'); }
            if (id === me) FX.shake(ck.kind === 'doom' ? 4 : 2.5, 0.2);
          } else if (ck.kind === 'onslaught') {              // 超速進擊（V0.7.2）：盾前炸開一圈冰藍；之後盾面的光和氣流看旗標（render.js、updateVis）
            FX.onslaught(p.x, p.y, ent ? ent.aim : 0);
            Audio.play('dash', p.x, p.y, undefined, id === me ? 1 : 0.6); Audio.play('charged', p.x, p.y, undefined, id === me ? 0.8 : 0.4);
            if (id === me) { FX.shake(3, 0.2); HUD.toast(ck.name + '　' + (e[3] || ck.duration) + ' 秒（盾放不下來，攻擊鍵改成盾擊）', ccl); }
            else if (nearCam(p.x, p.y, 200)) FX.shake(1.5, 0.15);
          }
        } else if (cph === 2) {
          if (ck.kind === 'dash') { if (p && !quiet && !e[3]) FX.dust(p.x, p.y + 4, 6, 40); }
          else if (ck.kind === 'onslaught') {                // 超速進擊結束（原因 0 時間到、1 死亡）
            if (p && !quiet && !e[3]) { FX.ring(p.x, p.y, 16, 4, 0.25, '#9fd8ff'); FX.dust(p.x, p.y + 4, 5, 30); RS.add('pool', { x: p.x, y: p.y + 3, r: 18, m: 'chill', at: 0.2, t: 1 }); }
            if (id === me && !e[3]) HUD.toast(ck.name + '結束', '#aab4c4');
          }
          else if ((ck.kind === 'buff' || ck.kind === 'empower') && id === me) HUD.toast(ck.name + '結束', '#aab4c4');
          else if (ck.kind === 'frenzy') {                   // 飢餓狂暴結束：立刻進入減益（減益本身的提示在 bf 事件）
            if (p && !quiet) { FX.statusBurst(p.x, p.y, '#9aa3b8', false); FX.ring(p.x, p.y, 20, 4, 0.35, '#5a0c18'); }
            if (id === me) HUD.toast(ck.name + '結束' + (e[3] ? '　開始飢渴' : ''), '#aab4c4');
          }
          else if (ck.kind === 'bloodnight') {
            if (p && !quiet) { FX.bloodNightEnd(p.x, p.y, ck.radius); FX.ring(p.x, p.y, ck.radius, 6, 0.35, '#8c1220'); FX.ring(p.x, p.y, ck.radius * 0.6, 3, 0.28, '#e5484d'); }
            if (id === me && Net.mine && (Net.mine[6] & FL.ALIVE)) HUD.toast(ck.name + '結束' + (e[3] ? '' : '　沒有碰到任何人'), '#aab4c4');
          }
        }
        break;
      }
      // ---------------------------------------------------------------- 品牌經理（V0.9.5；事件格式在 server/brandmgr.js，畫面在 public/js/gilded.js）
      case 'tg': if (GD && !quiet) GD.onTelegraph(e, t); break;                              // 金色預警
      case 'sq': if (GD && !quiet) GD.onRift(e, t); break;                                   // 巨錘砸地的衝擊波
      case 'nl': if (GD && !quiet) GD.onChase(e, t, gctx(quiet)); break;                     // 釘子追擊
      case 'np': if (GD) GD.onNailed(e, t, gctx(quiet)); break;                              // 被釘住
      case 'gd': if (GD) GD.onDomain(e, t, gctx(quiet)); break;                              // 保存神域的層數變了
      case 'ob': if (GD) GD.onOath(e, t, gctx(quiet)); break;                                // 漆黑之神的加護的層數變了
      // ---- V0.10.1：約定之錘、釘的標記、啟示的緩速、誓約、被動「保存神域的宣告」、神域和裡面落下的金釘 ----
      case 'pv': if (GD) GD.onRelic(e, t, gctx(quiet)); break;
      case 'nm': if (GD) GD.onMark(e, t, gctx(quiet)); break;
      case 'nmx': if (GD) GD.onMarkBurst(e, t, gctx(quiet)); break;
      case 'sl': if (GD) GD.onSlow(e, t, gctx(quiet)); break;
      case 'vw': if (GD) GD.onVow(e, t, gctx(quiet)); break;
      case 'ls': if (GD) GD.onLastStand(e, t, gctx(quiet)); break;
      case 'df': if (GD) GD.onField(e, t, gctx(quiet)); break;
      case 'dn': if (GD && !quiet) GD.onFieldNails(e, t, gctx(quiet)); break;
      // ---------------------------------------------------------------- 魅魔（V0.12；事件格式在 server/succubus.js，畫面在 public/js/allure.js）
      // 升階、第二套還鎖著、魅惑與結束、回復生命、卑賤之物、俯首、奪取、慾望層數與抽取、飛吻結束、深淵消失
      case 'crv': case 'stl': case 'chm': case 'chx': case 'lch': case 'abj': case 'bow': case 'env': case 'dsr': case 'dsx': case 'kis': case 'pit':
        if (AL) AL.onEvent(e, t, actx(quiet));
        break;
      // ---------------------------------------------------------------- 魔彈射手（V0.16；事件格式在 server/marksman.js，畫面在 public/js/devilshot.js）
      // 瞄準與法陣、腳步聲、魔彈射出、第七發掉頭、魔彈消失、第七發魔彈（C）貫穿、契約
      // ---------------------------------------------------------------- 皮行者（V0.17；事件格式在 server/skinwalker.js，畫面在 public/js/guise.js）
      case 'wr': case 'fle': if (GS) GS.onEvent(e, t, sctx(quiet)); break;                 // 剝皮、穿上、露餡、恐懼
      // ---------------------------------------------------------------- 聖誕魔人（V0.21；事件格式在 server/yulefiend.js，畫面在 public/js/yulenight.js）
      // 鈴鐺、禮物（拆／打開／玩具劍用掉）、放下盒子、煙囪出現與消失、打在煙囪和盒子上、盒子吞人、鑽煙囪、目的地冒煙、鑽不了、驚魂夜、長爪
      case 'ybl': case 'ygs': case 'ygf': case 'yts': case 'ybx': case 'ych': case 'ycx': case 'yp': case 'ymw': case 'yfl': case 'yfr': case 'yfn': case 'ynt': case 'ycl':
        if (YU) YU.onEvent(e, t, yctx(quiet));
        break;
      // 巫女（V0.27；事件格式在 server/miko.js）：清掉負面狀態、結界、淨化、炎象、無我的一刀、三千大世界、被絲線束縛
      case 'adm': if (PA.Console) PA.Console.onEvent(e, quiet); break;      // V0.36.2：這一場標記為測試場／恢復正常計分
      // 神父（V0.36；事件格式在 server/priest.js）
      case 'xw': case 'xh': case 'xi': case 'xn': case 'xc': case 'xb': case 'xj': case 'xt': case 'xd': case 'xp': case 'xr':
        if (LT) LT.onEvent(e, t, tctx(quiet));
        break;
      // 歌利亞（V0.45；事件格式在 server/goliath.js）
      case 'gwr': case 'awe':                              // V0.50：越戰越勇、別人遇到他說的話
      case 'gsw': case 'gsl': case 'gsh': case 'gwl': case 'gtx': case 'gld':
        if (CO) CO.onEvent(e, t, octx(quiet));
        break;
      // 樂團指揮（V0.47；事件格式在 server/maestro.js）
      case 'opd': case 'oms': case 'ome': case 'opg': case 'obt': case 'ohs': case 'odc':
        if (e[0] === 'odc' && e[2] === 2) e[5].forEach(function (r) { if (r[5]) for (var ci = state.corpseN - 1; ci >= 0; ci--) if (corpses[ci].who === r[0] && t - corpses[ci].t < 10) takeCorpse(corpses[ci].x, corpses[ci].y, r[0]); });      // 復活的人：地上的屍體不見了
        if (EN) EN.onEvent(e, t, ectx(quiet));
        break;
      // 東京（V0.60；事件格式在 server/tokyo.js）：掉下塔、落地、拉回邊緣、換樓層
      case 'tkd': case 'tkl': case 'tkb': case 'tkh':
        if (PA.Tokyo) PA.Tokyo.onEvent(e, t, bctx(quiet)); if (e[0] === 'tkh' && e[1] === me) camSnap = true;
        if (e[0] === 'tkl' && !isNpc(e[1])) addCorpse(e[2], e[3], 0, t, (e[1] - 1) % 16, 0, Net.roster[e[1]] ? Net.roster[e[1]].ch : 0, e[1]);
        break;
      // 戰壕（V0.73；事件格式在 server/trench.js）：炮擊、重機槍
      case 'twb': case 'tww': case 'twx': case 'twg': case 'twh':
        if (PA.Trench) PA.Trench.onEvent(e, t, bctx(quiet));
        break;
      // 歌劇院（V0.54；事件格式在 server/opera.js）：水晶燈、半邊面具
      case 'lmh': case 'lmf': case 'lmc': case 'lmw': case 'lmn': case 'hfg': case 'hfh': case 'hfb':
        if (PA.OperaHouse) PA.OperaHouse.onEvent(e, t, bctx(quiet));
        break;
      case 'GA': case 'GB': case 'GE': case 'GF': case 'GI': case 'GJ': case 'GK': case 'GN': case 'GP': case 'GQ': case 'GR': case 'GS': case 'GU': case 'GW': case 'GX': case 'GZ': case 'GT': case 'GC': case 'GH':      // 第 6 批：賭局（格式在 server/gamble.js、casinoperk.js、patrons.js）
      case 'cp': case 'cu': case 'cb': case 'cy': case 'cd': case 'cr': case 'cq': case 'ci': case 'cx':      // 第 5 批：犯規、警衛、罰金、小黑屋、註冊、離場、撿籌碼、一句話
      case 'Lt': case 'Lm': case 'Lb': case 'Lw': case 'Lq': case 'Lp': case 'Lk': case 'Lh': case 'Lr': case 'Lg': case 'Ln':      // V0.59：休閒樓層（格式在 server/lounge.js）
      case 'Nt': case 'Np': case 'Nm': case 'Nb': case 'Ns': case 'Nq': case 'Nl': case 'Nw':      // V0.58：賭場的小東西（格式在 server/nook.js）
      case 'cg': case 'cf': case 'cl': case 'ck': if (PA.Casino) PA.Casino.onEvent(e, t); break;      // 賭場（V0.56；事件格式在 server/casino.js）：被擋在門外、到了另一層、電梯出發、上鎖
      // 林德蠕龍（V0.63；事件格式在 server/lindworm.js）
      case 'lws': case 'lwb': case 'lwg': case 'lwi': case 'lwp': case 'lwv': case 'lwo': case 'lwk': case 'lwx':
        if (WY) WY.onEvent(e, t, bctx(quiet));
        break;
      // 獵犬（V0.64；事件格式在 server/hound.js）
      case 'Abo': case 'Adr': case 'Ain': case 'Aot': case 'Alk': case 'Aml': case 'Amx': case 'Asm': case 'Asb': case 'Atg': case 'Aar': case 'Abp': case 'Awk': case 'Asy':
        if (KN) KN.onEvent(e, t, bctx(quiet));
        break;
      // 利刃（V0.65；事件格式在 server/blade.js）
      case 'Zh': if (id === me) { camSnap = true; Net.settle(); } V(id).has = false;      // 直接出現：鏡頭、校正誤差、腳步都不要慢慢補
      // falls through
      case 'Zr': case 'Zf': case 'Zc': case 'Zq': case 'Zp': case 'Zv':
        if (RM) RM.onEvent(e, t, bctx(quiet));
        break;
      // 月面騎士（V0.66；事件格式在 server/lunar.js）
      case 'Mim': case 'Mhl':                              // 傷害控制（V0.71；事件格式在 server/minilove.js）
        if (DC) DC.onEvent(e, t, bctx(quiet));
        break;
      case 'Yim': case 'Yst': case 'Yrf':                  // 如意（V0.68；事件格式在 server/ruyi.js）
        if (QN) QN.onEvent(e, t, bctx(quiet));
        break;
      case 'Ibd': case 'Ibk': case 'Icp':                  // 禁軍（V0.67；事件格式在 server/imperial.js）
        if (BW) BW.onEvent(e, t, bctx(quiet));
        break;
      case 'Kab': case 'Kmk': case 'Kim': case 'Kdz': case 'Khm': case 'Klt': case 'Klh':
        if (ML) ML.onEvent(e, t, bctx(quiet));
        break;
      // 快樂玫瑰（V0.62；事件格式在 server/rose.js）
      case 'jba': case 'jbh': case 'jbx': case 'jrf': case 'jpp':
        if (BL) BL.onEvent(e, t, bctx(quiet));
        break;
      // 女妖（V0.51；事件格式在 server/banshee.js）
      case 'vma': case 'vml': case 'vmd': case 'vmi': case 'vcd': case 'vsp': case 'vkw': case 'vtr': case 'vst': case 'vhy':
        if (EL) EL.onEvent(e, t, bctx(quiet));
        break;
      // 魅影（V0.43；事件格式在 server/phantom.js）
      case 'qsl': case 'qmb': case 'qbl': case 'qfs':
        if (MQ) MQ.onEvent(e, t, pctx(quiet));
        break;
      // 福爾圖娜（V0.33；事件格式在 server/fortuna.js）
      case 'tie': case 'tix': case 'cvn': case 'cve': case 'cvx': case 'fmk': case 'fbn': case 'utr': case 'utk': case 'uts': case 'amd': case 'fsv': case 'ast':
        if (FN) FN.onEvent(e, t, fctx(quiet));
        break;
      case 'mcl': case 'mwd': case 'mhr': case 'mhm': case 'mms': case 'msz': case 'mth':
        if (KG) KG.onEvent(e, t, kctx(quiet));
        break;
      case 'cfp': case 'cfd': case 'cfr': case 'cfc': case 'cfo': case 'cfn': if (PA.Ctf) { HCTX.quiet = quiet; PA.Ctf.onEvent(e, t, HCTX); } break;      // 奪旗（V0.69）
      case 'hsp': case 'hsl': case 'hsd': case 'hsf': case 'hso': if (HZ) { HCTX.quiet = quiet; HZ.onEvent(e, t, HCTX); } break;      // 偷禮物（V0.22）：撿到、掉出來、送進煙囪、背滿了、延長
      case 'wt': case 'wk': if (LV) LV.onEvent(e, t, lctx(quiet)); break;                    // 巨尾、踹到牆上（V0.19）
      case 'mi': if (GS) GS.onEvent(e, t, sctx(quiet)); if (!quiet) addFake(e, t); break;    // 學舌：假的腳步聲和槍聲
      case 'hxa': case 'hxn': case 'hxf': case 'hxr': case 'hxe': case 'hx7': case 'pct':
        if (DS) DS.onEvent(e, t, dctx(quiet));
        break;
      // ---------------------------------------------------------------- 狼之時刻（V0.9.2）
      // ---------------------------------------------------------------- 杜拉罕（V0.11；事件格式在 server/dullahan.js）
      case 'la': if (WH) WH.onLaunch(e, t, wctx(quiet)); break;                             // 被騎馬衝撞撞飛
      case 'gk': if (WH) WH.onGuardBreak(e, t, wctx(quiet)); break;                         // 被破防：暫時不能舉盾
      case 'mu': {                                        // 被震懾（恐嚇）：['mu', 被震懾的人, 幾秒, 誰放的]
        p = posOf(id);
        if (p && !quiet) FX.muteHit(p.x, p.y - chestUp(id));
        if (id === me) { HUD.toast('被' + (e[3] ? ' ' + nameOf(e[3]) + ' ' : '') + '震懾：' + (Math.round(e[2] * 10) / 10) + ' 秒內不能使用技能', '#b48cff'); if (!quiet) { Audio.play('warn'); FX.shake(3, 0.2); } }
        break;
      }
      case 'ry': {                                        // 熱身完畢發動：['ry', 玩家, 生命回到多少, 無敵幾秒, 誰打的]
        p = posOf(id); v = V(id); v.rallyT = t; v.rallyDur = e[3] || 1;
        if (p && !quiet) {
          FX.rally(p.x, p.y);
          if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 22, (charOfId(id).rally || {}).name || '不倒', '#ffe08a', 1.2);
          Audio.play('charged', p.x, p.y, undefined, id === me ? 1 : 0.7); Audio.play('slam', p.x, p.y, undefined, id === me ? 0.7 : 0.4);
        }
        if (id === me) { HUD.toast(((charOfId(id).rally || {}).name || '不倒') + '！生命回到 ' + e[2] + '，無敵 ' + e[3] + ' 秒', '#ffe08a'); FX.shake(6, 0.3); FX.hitstop(0.08); FX.slowmo(0.2); }
        else if (e[4] === me) HUD.toast(nameOf(id) + ' 的' + ((charOfId(id).rally || {}).name || '不倒') + '發動了：沒死，無敵 ' + e[3] + ' 秒', '#ffe08a');
        break;
      }
      // ---------------------------------------------------------------- 吸血鬼（V0.8.1）
      case 'gb': {                                        // 血團：['gb', 主人, 1 射出, 編號, 起點 x, y, 終點 x, y, 速度]、['gb', 主人, 2 炸開, 編號, x, y, 半徑, 炸到幾人]、['gb', 主人, 3 消失, 編號]
        if (e[2] === 1) { FX.endGlob(e[3]); if (!quiet) FX.addGlob(e[3], id, e[4], e[5], e[6], e[7], e[8]); }
        else if (e[2] === 2) {
          FX.endGlob(e[3]);
          if (quiet) break;
          FX.globBurst(e[4], e[5], e[6] || 44);
          Audio.play('splat', e[4], e[5]); Audio.play('slam', e[4], e[5], undefined, 0.5);
          if (id === me) { FX.shake(e[7] ? 3 : 1.5, 0.18); if (!e[7]) HUD.toast('血液擴散沒有炸到人', '#aab4c4'); }
          else if (nearCam(e[4], e[5], 160)) FX.shake(2, 0.15);
        } else FX.endGlob(e[3]);
        break;
      }
      // ---------------------------------------------------------------- 巫妖（V0.8）
      case 'st': {                                        // 換技能組：['st', id, 現在是第幾套]
        var stc = charOfId(id), stg = stc.sets ? stc.sets.list[e[2] ? 1 : 0] : null;
        p = posOf(id);
        if (p && !quiet) {
          if (stc.look.head === 'regal') { FX.ring(p.x, p.y, 20, 5, 0.25, e[2] ? FX.GOLD[2] : '#ff2a3c'); FX.ring(p.x, p.y, 3, 16, 0.22, '#ffffff'); FX.royalSpray(p.x, p.y - 6, 10, 90, e[2] ? 0.7 : 0.1); }      // 血宴君王（V0.9.4）：饗宴是血紅、統治是金色
          else if (stc.craving && AL) AL.onSwap(id, p, !!e[2], t, actx(quiet));      // 魅魔（V0.12）：愛心碎裂成黑羽／黑羽聚成愛心
          else if (stc.offering && KG) { KG.onSwap(id, p, !!e[2], t, kctx(quiet)); if (id === me && stg) HUD.toast(stg.name + '：' + stg.own.filter(Boolean).map(function (k) { return k.key + ' ' + k.name; }).join('　'), stg.color); break; }      // 巫女（V0.27）：鈴聲變調
          else if (stc.warplate && BW) BW.onSwap(id, p, !!e[2]);      // 禁軍（V0.68.1）：鐧在盾上敲一下
          else if (stc.tears && EL) EL.onSwap(id, p, !!e[2], t, bctx(quiet));      // 女妖（V0.53）：把手稿翻面
          else FX.setSwap(p.x, p.y - 2, !!e[2]);
          Audio.play('swap', p.x, p.y, undefined, id === me ? 1 : 0.5);
        }
        if (id === me && stg) HUD.toast(stg.name + '：' + stg.own.filter(Boolean).map(function (k) { return k.key + ' ' + k.name; }).join('　'), stg.color);
        break;
      }
      case 'bk': {                                        // 空間巫術：['bk', id, 出發 x, y, 落點 x, y]
        v = V(id); v.castT = t; v.castDark = false; v.has = false;
        if (!quiet) {
          FX.blink(e[2], e[3], e[4], e[5]);
          Audio.play('dash', e[2], e[3], undefined, id === me ? 0.9 : 0.6); Audio.play('focus', e[4], e[5], undefined, id === me ? 0.9 : 0.7);
        }
        if (id === me) { var bkk = charOfId(id).aux; HUD.toast(bkk ? bkk.name : '瞬移', '#b48cff'); FX.shake(2.5, 0.18); }
        break;
      }
      case 'sc': {                                        // 陰影重複施放：['sc', id, 技能 uid, 陰影 x, y, 指定地點 x, y, 方向]
        var sck = PA.CHARACTERS.skillByUid(charOfId(id), e[2]), scx = e[3], scy = e[4];
        if (!sck || quiet) break;
        FX.lichCast(scx, scy, true);
        if (sck.kind === 'firewave') { FX.fireWave(scx, scy, e[7] || 0, sck.arc, sck.range, true); Audio.play('dragon', scx, scy, 0.4, 0.5); }
        else if (sck.kind === 'whisper') { FX.whisperBurst(scx, scy, sck.radius, true); Audio.play('smoke', scx, scy, undefined, 0.5); }
        else if (sck.kind === 'gravearms') FX.armsCall(e[5], e[6], sck.radius, true);
        else if (sck.kind === 'vortex') FX.vortexCall(e[5], e[6], sck.radius, true);
        break;
      }
      case 'sd': {                                        // 陰影：['sd', id, 0 被打散 / 1 重新凝聚 / 2 挨打 / 3 跟著瞬移, x, y, …]
        var sdp = e[2], sdc = charOfId(id).shade;
        v = V(id);
        if (sdp === 2) { v.shHurtT = t; if (!quiet) { FX.shadePuff(e[3], e[4], 2); Audio.play('hit', e[3], e[4], 10, 0.4); } break; }
        if (sdp === 3) { v.shOk = false; if (!quiet) { FX.shadePuff(e[3], e[4], 0); FX.shadePuff(e[5], e[6], 3); } break; }
        v.shOk = false;
        if (!quiet) { FX.shadePuff(e[3], e[4], sdp); Audio.play(sdp ? 'charged' : 'smoke', e[3], e[4], undefined, id === me ? 0.8 : 0.4); }
        if (id === me && sdc && (Net.mine && (Net.mine[6] & FL.ALIVE))) HUD.toast(sdp ? sdc.name + '重新凝聚' : sdc.name + '被打散了　' + sdc.reform + ' 秒後重新凝聚', sdp ? '#b48cff' : '#aab4c4');
        else if (e[5] === me && !sdp && id !== me) HUD.toast('打散了 ' + nameOf(id) + ' 的' + (sdc ? sdc.name : '陰影'), '#b48cff');
        break;
      }
      case 'mk': {                                        // 刻下咒印：['mk', 被刻的人, 刻的人, 現在幾層]
        p = posOf(id);
        if (p && !quiet) FX.markOn(p.x, p.y, e[3] || 1);
        if (id === me && e[3] === 1) HUD.toast('身上被刻了咒印：被巫妖的技能打中會引爆', '#5dffc4');
        break;
      }
      case 'mkx': {                                       // 引爆咒印：['mkx', 被引爆的人, 引爆的人, 幾層, 格, uid, 冷卻縮短幾秒]
        var mxn = e[3] || 1, mxk = PA.CHARACTERS.skillByUid(charOfId(e[2]), e[5]), mxc = charOfId(e[2]).curse;
        p = posOf(id);
        if (p && !quiet) {
          FX.markBoom(p.x, p.y, mxn);
          Audio.play('crit', p.x, p.y, undefined, e[2] === me || id === me ? 1 : 0.5);
          if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 20, (mxc ? mxc.name : '咒印') + ' ×' + mxn, '#b8ffe6', 0.95 + 0.1 * mxn);
        }
        if (e[2] === me) HUD.toast('引爆咒印 ×' + mxn + (e[6] > 0 && mxk ? '　' + mxk.name + ' 冷卻 −' + e[6] + ' 秒' : ''), '#5dffc4');
        break;
      }
      case 'zh': {                                        // 安息之臂的一隻手：['zh', x, y, 半徑, 幾秒後捶下來, 施放者, 是不是陰影的]
        if (quiet) break;
        FX.hand(e[1], e[2], e[3] || 20, e[4] || 0.4, !!e[6]);
        Audio.play('charge', e[1], e[2], undefined, e[6] ? 0.25 : 0.45);
        break;
      }
      case 'dr': {                                        // 響徹雲霄的恐懼：['dr', x, y, 半徑, 施放者, 是不是陰影的, 打中幾人]
        var drx = e[1], dry = e[2], drr = e[3] || 150;
        if (!quiet) {
          FX.dread(drx, dry, drr, !!e[5]);
          Audio.play('slambig', drx, dry, undefined, e[5] ? 0.4 : 0.9); Audio.play('focusoff', drx, dry, undefined, e[5] ? 0.4 : 1);
          if (!e[5]) { if (nearCam(drx, dry, drr)) FX.shake(8, 0.45); else if (nearCam(drx, dry, drr + 200)) FX.shake(3, 0.3); }
          if (e[4] !== me && !e[5] && nearCam(drx, dry, drr + 40)) Audio.play('warn');
        }
        if (e[4] === me && !e[5] && !e[6]) HUD.toast('範圍內沒有人', '#aab4c4');
        break;
      }
      case 'lk': {                                        // 融合之線：['lk', x, y, 半徑, 施放者, 串了幾人, 是不是陰影的]
        if (!quiet) { FX.tether(e[1], e[2], e[3] || 90, !!e[6]); Audio.play('focus', e[1], e[2], undefined, e[6] ? 0.4 : 0.9); Audio.play('charged', e[1], e[2], undefined, e[6] ? 0.3 : 0.7); }
        if (e[4] === me && !e[6]) HUD.toast(e[5] ? '靈線串住了 ' + e[5] + ' 人' + (e[5] < 2 ? '（要兩個人以上才會互相傳傷害）' : '') : '沒有串到人', e[5] ? '#b8ffe6' : '#aab4c4');
        break;
      }
      case 'dm': {                                        // 自己的視野變暗：['dm', id, 秒數, 誰放的]
        if (id === me) { HUD.toast('被黑影罩住了：視野變暗、移動變慢（' + (e[2] || 0) + ' 秒）', '#b48cff'); Audio.play('warn'); }
        break;
      }
      case 'fr': {                                        // 自己陷入混亂：['fr', id, 秒數, 誰放的]
        if (id === me) { HUD.toast('陷入混亂：受到的傷害增加，無法施放技能（' + (e[2] || 0) + ' 秒）', '#b48cff'); Audio.play('warn'); FX.shake(4, 0.3); }
        break;
      }
      case 'fy': {                                        // 角色的飛行（紅翼蝠王）：['fy', id, 1 起飛, 落點 x, y, 秒數, 起飛 x, y]、[.., 2 落地, x, y]、[.., 0 飛不起來, 還差幾層]
        var fph = e[2], fdef = charOfId(id).flight;
        if (fph === 0) { if (id === me) { HUD.toast((fdef ? fdef.name : '飛行') + '：沒有血宴，飛不起來', '#aab4c4'); Audio.play('dry'); } break; }
        if (quiet) break;
        if (fph === 1) {
          if (fdef && fdef.burstRadius > 0) { FX.wingLaunch(e[6], e[7]); Audio.play('leap', e[6], e[7], undefined, id === me ? 0.8 : 0.5); }      // 夜翼君臨（V0.9.4）
          else FX.batBurst(e[6], e[7], false);
          Audio.play('dash', e[6], e[7], undefined, id === me ? 1 : 0.6);
        } else if (e[5]) {                                 // 落地血爆（V0.9.4）：第 6、7 個是半徑、炸到幾人
          FX.wingLand(e[3], e[4], e[5]);
          Audio.play('slambig', e[3], e[4], undefined, 0.8); Audio.play('splat', e[3], e[4]);
          if (id === me) { FX.shake(6, 0.3); if (e[6]) FX.hitstop(0.05); camSnap = false; } else if (nearCam(e[3], e[4], 160)) FX.shake(4, 0.28); else if (nearCam(e[3], e[4], 320)) FX.shake(1.8, 0.2);
        } else { FX.batBurst(e[3], e[4], true); FX.dust(e[3], e[4] + 4, 4, 30); if (id === me) camSnap = false; }
        break;
      }
      case 'hl': {                                        // 擲出去的長戟（階段 1 又來一次 = V0.67 飛到一半被禁軍的盾拉過去，從那裡重新飛一段）：['hl', 主人, 階段(1 擲出 2 落地 3 開始飛回 4 回到手上 5 消失), x, y, ...]
        if (BW && charOfId(id).warplate) { BW.onCane(e, t, bctx(quiet)); break; }      // 禁軍的鐧（V0.68.1）
        var hph = e[2], hx2 = e[3], hy2 = e[4], hk = PA.CHARACTERS.skillOfKind(charOfId(id), 'hurl'), hs;
        if (hph === 1) {
          hs = addSpear(id, 1, hx2, hy2); hs.x1 = e[5]; hs.y1 = e[6]; hs.dur = Math.max(0.03, e[7] || 0.1); hs.t0 = t;
          hs.ang = Math.atan2(e[6] - hy2, e[5] - hx2); hs.speed = (hk && hk.returnSpeed) || 520; hs.hw = hk && hk.hitRadius; hs.ruin = !!e[8];
        } else if (hph === 2) {
          dropSpear(id);                                    // 插在地上的那一把跟著寒氣的清單畫
          if (quiet) break;
          if (e[7] && PA.Ruin) { PA.Ruin.land(hx2, hy2, e[6]); Audio.play('ruinland', hx2, hy2, undefined, 1.1, 900); } else
          FX.spearLand(hx2, hy2, e[6] || (hk && hk.blastRadius) || 46);
          Audio.play('slambig', hx2, hy2, undefined, 0.75); Audio.play('hittail', hx2, hy2, 3, 0.8);
          if (nearCam(hx2, hy2, 110)) FX.shake(9, 0.4); else if (nearCam(hx2, hy2, 260)) FX.shake(4.5, 0.3); else if (nearCam(hx2, hy2, 460)) FX.shake(2, 0.22);
          if (id === me && !e[5]) HUD.toast('落地的衝擊沒有震到人', '#aab4c4');
        } else if (hph === 3) {
          hs = addSpear(id, 3, hx2, hy2); hs.t0 = t; hs.hw = hk && hk.hitRadius; hs.speed = (hk && hk.returnSpeed) || 520;
          p = posOf(id); if (p) hs.ang = Math.atan2(p.y - hy2, p.x - hx2);
          hs.ruin = !!e[5]; if (hs.ruin && !quiet && PA.Ruin) { PA.Ruin.pull(hx2, hy2, hs.ang); Audio.play('ruinback', hx2, hy2); }
          else if (!quiet) { FX.spearCatch(hx2, hy2); FX.dust(hx2, hy2 + 2, 5, 30); Audio.play('dash', hx2, hy2, undefined, 0.6); }
        } else if (hph === 4) {
          dropSpear(id);
          if (!quiet && e[5] && PA.Ruin) { PA.Ruin.caught(hx2, hy2 - 3); Audio.play('swap', hx2, hy2, undefined, id === me ? 1 : 0.6); }
          else if (!quiet) { FX.spearCatch(hx2, hy2 - 3); Audio.play('swap', hx2, hy2, undefined, id === me ? 1 : 0.6); }
          if (id === me) HUD.toast('長戟回到手上', e[5] ? '#ff5a6a' : '#9fd8ff');
        } else { dropSpear(id); if (!quiet) FX.dust(hx2, hy2, 4, 24); }
        break;
      }
      case 'eat': {                                       // 食人巫術：['eat', 擊殺者, 被吃的人, 回復量, 屍體 x, y, 這一次升到「無止境的飢餓」第幾級（0 = 沒升級）, 這一條命吃掉第幾個人]
        var hgd = charOfId(id).hunger, up = e[6] || 0, tier = hgd && up ? hgd.tiers[up - 1] : null; p = posOf(id);
        v = V(id); v.chewT = 0;
        if (p && !quiet) {
          FX.devour(e[4], e[5], p.x, p.y);
          Audio.play('flayfin', p.x, p.y, undefined, id === me ? 0.9 : 0.5); Audio.play('item', p.x, p.y, 3, id === me ? 1 : 0.5);
          if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 14, '+' + (e[3] || 0), '#ff6b7a', 1.3);
          if (up) {                                         // 升級：血紅的光柱、一圈一圈往外擴、地面裂開；體型和外觀在快照的等級裡（render.js 換圖）
            FX.hungerUp(p.x, p.y, up);
            Audio.play('slambig', p.x, p.y, undefined, 0.45 + 0.12 * up); Audio.play('charged', p.x, p.y, undefined, id === me ? 1 : 0.6);
            if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 28, (hgd ? hgd.name : '飢餓') + '　第 ' + up + ' 級', '#ffd0d6', 1.2);
            if (id === me) { FX.shake(4 + up * 1.5, 0.45); FX.hitstop(FX.STOP.finish); } else if (nearCam(p.x, p.y, 240)) FX.shake(2 + up * 0.5, 0.3);
          }
        }
        if (id === me) {
          HUD.toast('食用 ' + nameOf(e[2]) + '　生命 +' + (e[3] || 0), '#ff6b7a');
          // 升級的提示排在擊殺訊息後面（伺服器先送 eat 再送 die，直接顯示會馬上被「擊倒 …」蓋掉）
          if (up && hgd) { HUD.toastNext(hgd.name + '　第 ' + up + ' 級' + (tier && tier.desc ? '\n' + tier.desc : ''), '#ffd0d6', 'tier'); HUD.hungerUp(up); }
          FX.shake(3, 0.25);
        }
        break;
      }
      case 'kh': {                                        // 角色被動的擊殺回血：['kh', id, 回復量]
        p = posOf(id);
        if (p && !quiet) {
          FX.sparkle(p.x, p.y, '#ff6b7a'); FX.ring(p.x, p.y, 12, 3, 0.3, '#e5484d');
          if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 10, '+' + (e[2] || 0), '#ff6b7a', 1.1);
          Audio.play('item', p.x, p.y, 3, id === me ? 1 : 0.5);
        }
        break;
      }
      case 'bf': {                                        // 角色被動的狀態變了：['bf', id, 新的狀態, 原本的狀態]（位元：低 4 位增益、高 4 位減益）
        var bP = charOfId(id).passive, bNew = e[2] || 0, bOld = e[3] || 0, bi, bt, bcol;
        p = posOf(id);
        if (!bP || e[4]) break;                             // 第 5 個數字 1 = 死亡時整個清掉：不播特效
        var bAlive = id === me ? !!(Net.mine && (Net.mine[6] & FL.ALIVE)) : !!(entOf(id) && entOf(id).alive), bSeen = !!p && !quiet && bAlive;
        for (bi = 0; bi < 8; bi++) {
          var bit = 1 << bi, isBuff = bi < 4;
          bt = isBuff ? bP.buffs[bi] : bP.debuffs[bi - 4]; if (!bt) continue;
          bcol = isBuff ? BUFF_COL[bi] : DEBUFF_COL[bi - 4];
          if ((bNew & bit) && !(bOld & bit)) {              // 新出現的
            if (bSeen && isBuff && bt.keep) { FX.overflow(p.x, p.y); Audio.play('unlock', p.x, p.y, undefined, id === me ? 1 : 0.6); if (id === me) { FX.shake(4, 0.3); FX.hitstop(0.06); } }   // 杯中滿溢（V0.8.1）：保留到死亡的那一項，特效大一點
            if (bSeen) {
              FX.statusBurst(p.x, p.y, bcol, isBuff);
              if (FX.seen(p.x, p.y)) FX.number(p.x, p.y - 12 - (bi & 3) * 5, bt.name, bcol, 1);
              if (!isBuff && bt.noArmor) FX.shards(p.x, p.y, '#7fc8ff');
              Audio.play(isBuff ? 'charged' : 'warn', p.x, p.y, undefined, id === me ? 1 : 0.5);
            }
            if (id === me && bAlive && isBuff && bt.keep) HUD.toastNext(bt.name + '\n' + (bt.desc || ''), bcol, 'tier');     // 兩行的大提示，不會被同時到的擊殺訊息蓋掉
            else if (id === me && bAlive) HUD.toast(bt.name + (bt.desc ? '　' + bt.desc : ''), bcol);
          } else if (!(bNew & bit) && (bOld & bit) && isBuff && bAlive) {       // 增益消失
            if (bSeen && bi === 0) FX.shards(p.x, p.y, '#8c1220');
            if (id === me) HUD.toast(bt.name + '消失了', '#aab4c4');
          }
        }
        if ((bOld & 0xf0) && !(bNew & 0xf0) && bAlive) {    // 見血了：所有減益一起清掉
          if (bSeen) { FX.statusBurst(p.x, p.y, '#ffd0d6', true); FX.sparkle(p.x, p.y, '#ff6b7a'); Audio.play('item', p.x, p.y, 3, id === me ? 1 : 0.5); }
          if (id === me) HUD.toast('見血了　減益全部清除', '#ff6b7a');
        }
        break;
      }
      case 'cx': {                                        // 坍縮：['cx', 1 開始, x, y, 半徑, 幾秒後結算, 施放者]、['cx', 2 結算, x, y, 半徑, 打中幾人, 施放者]
        var qx = e[2], qy = e[3], qr = e[4] || 56, qo = e[6] || 0;
        if (e[1] === 1) {
          if (quiet) break;
          FX.collapse(qx, qy, qr, e[5] || 0.45);
          Audio.play('focus', qx, qy, undefined, 1);
          if (qo !== me && nearCam(qx, qy, qr + 60)) Audio.play('warn');
          if (nearCam(qx, qy, 200)) FX.shake(2.5, e[5] || 0.45);
        } else {
          if (!quiet) {
            FX.collapseEnd(qx, qy, qr);
            Audio.play('slambig', qx, qy, undefined, 0.9);
            if (nearCam(qx, qy, 130)) FX.shake(13, 0.5); else if (nearCam(qx, qy, 300)) FX.shake(6, 0.4); else if (nearCam(qx, qy, 520)) FX.shake(2.5, 0.3);
          }
          if (qo === me) { zoomHold = t + 0.45; if (!e[5]) HUD.toast('圈裡沒有人', '#aab4c4'); }
        }
        break;
      }
      case 'th': {                                        // 丟出投擲物
        p = posOf(id);
        if (p && !quiet) Audio.play('throw', p.x, p.y, e[2], id === me ? 1 : 0.7);
        if (QN && QN.isRuyi(charOfId(id))) QN.onThrow(V(id), t);      // V0.68：丟東西的姿勢
        break;
      }
      case 'ex': {                                        // ['ex', 代碼, x, y, 編號]：投擲物引爆
        var ec = e[1], ex = e[2], ey = e[3], td = throwByCode(ec);
        if (quiet) break;
        if (ec === 1) {
          FX.explosion(ex, ey, td ? td.radius : 60); Audio.play('explode', ex, ey);
          if (nearCam(ex, ey, 110)) FX.shake(8, 0.42); else if (nearCam(ex, ey, 260)) FX.shake(4, 0.3); else if (nearCam(ex, ey, 420)) FX.shake(1.5, 0.2);
        } else if (ec === 2) { FX.flashbang(ex, ey, td ? td.radius : 120); Audio.play('flashbang', ex, ey); }
        else if (ec === 3) { FX.smokePop(ex, ey); Audio.play('smoke', ex, ey); }
        break;
      }
      case 'fl': break;                                   // 自己被閃到：白畫面由快照的 me.fb 控制（HUD.update）
      case 'got': {                                       // ['got', id, 種類, 細項, 物品編號]
        var kind = e[2], sub = e[3];
        p = posOf(id);
        if (p && !quiet) { FX.sparkle(p.x, p.y, kind === 3 ? '#8fffb0' : (kind === 4 ? '#7fc8ff' : '#f2c037')); Audio.play('item', p.x, p.y, kind, id === me ? 1 : 0.6); }
        if (id === me) {
          var IT = CFG.ITEMS || {}, txt = '';
          if (kind === 2) txt = '彈藥補充';
          else if (kind === 3) txt = '急救包：生命 +' + (IT.med ? IT.med.heal : '');
          else if (kind === 4) txt = '護甲 +' + (IT.armor ? IT.armor.amount : '');
          else if (kind === 5) { var gt = throwByCode(sub); txt = (gt ? gt.name : '投擲物') + ' +1'; }
          if (txt) HUD.toast(txt, kind === 3 ? '#8fffb0' : (kind === 4 ? '#7fc8ff' : '#f2c037'));
        }
        break;
      }
      case 'combo': {                                     // 連段結束（n >= 2）
        if (id === me) HUD.combo(e[2], true);
        else { p = posOf(id); if (p && !quiet && FX.seen(p.x, p.y)) FX.dmg(p.x, p.y - 12, e[2] + ' HIT', '#f2c037', 0.9); }
        break;
      }
      case 'die': {                                       // ['die', 倒下的人, 擊殺者(0 = 沒有), 武器, x, y, 方向, 擊殺者的連殺數]
        FX.dry = !!(KN && KN.isHound(charOfId(id))) || !!(QN && QN.isRuyi(charOfId(id)));      // V0.64：倒下的是車，沒有血；V0.68：如意散成光，也沒有
        var killer = e[2], dw = e[3], dx = e[4], dy = e[5], ddir = e[6], streak = e[7] || 0, dW = W[dw];
        var heavy = !!dW && (dW.type === 'skill' || dW.type === 'throw' || dW.damage >= 45);
        var plunge = !!PA.Tokyo && PA.Tokyo.fell(dw);      // V0.60：掉下東京塔——半空不留屍體、不噴血，落地才有（tkl）
        addCorpse(dx, dy, ddir, t, (id - 1) % 16, heavy ? 14 : 7, Net.roster[id] ? Net.roster[id].ch : 0, id);
        if (((DS && DS.isShooter(charOfId(id))) || (GS && GS.isWalker(charOfId(id))) || (LV && LV.isSerpent(charOfId(id))) || (YU && YU.isFiend(charOfId(id))) || (KG && KG.isMiko(charOfId(id))) || (FN && FN.isFate(charOfId(id))) || (MQ && MQ.isPhantom(charOfId(id))) || (EN && EN.isLead(charOfId(id))) || (EL && EL.isBanshee(charOfId(id))) || (BL && BL.isRose(charOfId(id))) || (ML && ML.isKnight(charOfId(id))) || (BW && BW.isGuard(charOfId(id))) || (QN && QN.isRuyi(charOfId(id))) || (DC && DC.isAgent(charOfId(id)))) && (ent = entOf(id))) corpses[state.corpseN - 1].face = LV && LV.standOf(charOfId(id)) ? LV.row(ent, V(id)) : ((Math.round(ent.aim / (Math.PI / 4)) % 8) + 8) % 8;      // 魔彈射手（V0.16）：照倒下時的方向播倒下的動畫
        if (WY && WY.isWyrm(charOfId(id))) { ent = entOf(id); if (ent) corpses[state.corpseN - 1].face = ((Math.round(ent.aim / (Math.PI / 4)) % 8) + 8) % 8; WY.onDeath(corpses[state.corpseN - 1], id, ent, t); }      // V0.63：倒下那一刻每一節身體在哪裡
        if (KG && KG.isMiko(charOfId(id)) && (ent = entOf(id))) corpses[state.corpseN - 1].set = PA.CHARACTERS.setOfBits(charOfId(id), ent.ps || 0) === 1 ? 1 : 0;      // V0.27：和魂、荒魂倒下的樣子不一樣
        if (EL && EL.isBanshee(charOfId(id)) && (ent = entOf(id))) corpses[state.corpseN - 1].tear = EL.tierOf(PA.CHARACTERS.tearsOfBits(charOfId(id), ent.ps || 0));      // V0.51：倒下時裙襬有多長
        if (MQ && MQ.isPhantom(charOfId(id)) && (ent = entOf(id))) corpses[state.corpseN - 1].scar = PA.CHARACTERS.lureOf(ent.lx || 0).scar;      // V0.43：面具碎了的倒下的樣子不一樣
        if (PA.Quartet && PA.Quartet.kindOf(charOfId(id))) PA.Quartet.fell(corpses[state.corpseN - 1], charOfId(id), entOf(id));      // V0.37
        if (LT && LT.erased(id, t)) state.corpseN = Math.max(0, state.corpseN - 1);      // V0.36：被 Shift+Delete 永久刪除的人不留屍體（消失的樣子畫在 liturgy.js）
        if (plunge) state.corpseN = Math.max(0, state.corpseN - 1);
        v = vis[id]; if (v) { v.downBy = 0; v.grabTarget = 0; v.leap = null; v.airH = 0; v.chargeCode = 0; }
        dropSpear(id); if (AL) AL.onDeath(id, v);
        if (!quiet) {
          var king = !!charOfId(id).look.souls, doomed = !!killer && !!dW && dW.skill === 'charskill' && (cskillOf(killer, dW.slot, undefined, dW.set, dW.ofKind) || {}).kind === 'doom';
          if (LT && LT.erased(id, t) || plunge) doomed = true;      // V0.36：永久刪除也不流血
          if (king) PA.Requiem.kingFall(dx, dy);          // 食腐者之王：長袍塌落，體內的亡魂一次全部衝上天空，不流血
          else if (!doomed) FX.bloodPool(dx, dy, heavy);  // 被即死年帶走的人會化成灰，也不流血
          if (heavy && !king && !doomed) { FX.ring(dx, dy, 3, 20, 0.25, '#e5484d'); FX.dust(dx, dy, 6, 50); }
          Audio.play('death', dx, dy);
        }
        var selfKill = killer === id;
        if (isNpc(id)) {                                  // 喪屍倒下（V0.9）：不上擊殺訊息；自己打倒的有命中標記和一個小小的 +1
          if (killer === me) { hitMark = 0.3; killMark = true; Audio.play('kill', dx, dy, undefined, 0.5); if (!quiet && !charOfId(id).boss) FX.dmg(dx, dy - 14, '+1', '#9cc26a', 0.8); }
          break;
        }
        // 角色技能的擊殺：訊息顯示那個角色技能真正的名字（例如「坍縮恐懼」）
        var dck = dW && dW.skill === 'charskill' && killer ? cskillOf(killer, dW.slot, undefined, dW.set, dW.ofKind) : null, dlab = dck ? dck.name : '';
        if (dW && dW.skill === 'curse') { var dcu = killer ? charOfId(killer).curse : null; dlab = dW.name + (dcu ? '（' + dcu.name + '）' : ''); }
        if (dW && dW.skill === 'nailpursuit') { var doa = killer ? charOfId(killer).oath : null; dlab = dW.name + (doa ? '（' + doa.name + '）' : ''); }      // 釘子追擊（V0.9.5）
        if (dW && dW.skill === 'bleed') {                   // 流血：會讓人流血的技能只有一個就寫出來（V0.8.1 起吸血鬼有猩紅之爪和血液擴散兩個）
          var bks = killer ? ['empower', 'diffuse'].map(function (kd) { return PA.CHARACTERS.skillOfKind(charOfId(killer), kd); }).filter(Boolean) : [];
          dlab = dW.name + (bks.length === 1 ? '（' + bks[0].name + '）' : '');
        }
        // V0.9.4（血宴君王）：被動造成的擊殺顯示那個被動在角色資料裡的名字
        var dkc = killer ? charOfId(killer) : null;
        if (dW && dkc && dW.skill === 'undying' && dkc.undying) dlab = dkc.undying.name;
        else if (dW && dkc && dW.skill === 'flightburst' && dkc.flight) dlab = dkc.flight.name;
        else if (dW && dkc && dW.skill === 'investiture' && dkc.investiture) dlab = dkc.investiture.name;
        else if (dW && dkc && dW.skill === 'bleed' && dkc.overflow) dlab = dW.name + '（' + dkc.overflow.name + '）';
        else if (dW && dkc && dW.skill === 'hexfire' && dkc.pierce) dlab = dkc.pierce.name;      // V0.16：魔彈的火
        else if (dW && dkc && dW.skill === 'recoilbullet' && dkc.pact) dlab = dkc.pact.name;      // V0.16：第七發射死自己
        else if (dW && dkc && dW.skill === 'hellfire' && dkc.hell) dlab = dkc.hell.name;      // V0.27：荒魂的火
        else if (dW && dkc && dW.skill === 'bleed' && dkc.abject) dlab = dkc.abject.state;      // V0.12：被動 abject 的流血——顯示狀態的名字「卑賤之物」
        // 倒下的人的角色有死亡效果（黑霧）：冒出來的那一下。之後的霧照伺服器送來的資料畫。
        var dfx = charOfId(id).death;
        if (dfx && dfx.kind === 'realm' && state.corpseN) corpses[state.corpseN - 1].split = true;      // V0.65：身體裂開、化進國度裡，不留屍體（中心剩下那把刀）
        if (dfx && dfx.kind === 'fog' && !quiet) { FX.fogBurst(dx, dy, dfx.radius); Audio.play('smoke', dx, dy); }
        if (dW && dW.skill === 'recoilbullet') dlab = (charOfId(id).pact || {}).name || dW.name;
        HUD.killFeed(killer && !selfKill ? nameOf(killer) : '', dw, nameOf(id), killer === me && !selfKill ? 'mine' : (id === me ? 'dead' : ''), dlab, feedCols(killer && !selfKill ? killer : 0, id));
        if (id === me) { HUD.death(true, killer && !selfKill ? nameOf(killer) : '', dw, dlab); HUD.combo(0); FX.shake(6, 0.35); }
        if (killer === me && id !== me) {                 // 擊殺提示與連殺
          var stx = streakText(streak);
          HUD.toast('擊倒 ' + nameOf(id) + (stx ? '　' + stx : ''), streak >= 3 ? '#ff8a3c' : '#f2c037', 'kill');
          Audio.play('kill'); hitMark = 0.4; killMark = true;
          if (!quiet) FX.hitstop(0.05);
        } else if (killer && !selfKill && streak >= 3) HUD.feed([nameOf(killer), streak + ' 連殺'], '');
        break;
      }
      case 'spawn': {
        v = V(id); v.spawnT = t; v.has = false; v.hurtT = -9; v.swingT = -9; v.downBy = 0; v.grabTarget = 0; v.punchT = -9; v.leap = null; v.airH = 0; v.chargeCode = 0;
        if (charOfId(id).boss) break;                     // Boss（V0.10）的降臨在 'bo' 事件
        if (PA.MAP.casino && isNpc(id)) break;            // 賭場的警衛（V0.56）：來接班，沒有特效
        if (isNpc(id)) {                                  // 喪屍（V0.9）：從地底爬出來，沒有重生的光柱；食腐者（V0.9.1）從祭壇四周的地裡爬出來
          if (!quiet) { if (charOfId(id).summon) { PA.Requiem.broodRise(e[2], e[3]); if (nearCam(e[2], e[3], 220)) Audio.play('spawn', e[2], e[3], undefined, 0.25); } else FX.zombieRise(e[2], e[3], charOfId(id).look.accent); }
          break;
        }
        if (!quiet) { FX.beam(e[2], e[3]); FX.ring(e[2], e[3], 2, 16, 0.35, '#9fe8ff'); Audio.play('spawn', e[2], e[3], undefined, id === me ? 1 : 0.5); }
        if (id === me) { HUD.death(false); camSnap = true; }
        break;
      }
      case 'rl': p = posOf(id); if (p && !quiet) Audio.play('reload', p.x, p.y, e[2], id === me ? 1 : 0.6); break;
      case 'dry': p = posOf(id); if (p && !quiet) Audio.play('dry', p.x, p.y); if (id === me && CO && !quiet) CO.tired(entOf(id), HUD); break;
      case 'w': p = posOf(id); if (p && !quiet && id !== me) Audio.play('swap', p.x, p.y, undefined, 0.5); break;
      case 'pick': {
        var sups = PA.MAP.supplies || [], sp = sups[e[2]];
        if (sp && !quiet) { FX.sparkle(sp.x, sp.y); Audio.play('pickup', sp.x, sp.y); }
        if (id === me) HUD.toast('補給：生命 +' + CFG.SUPPLY_HEAL + '，備彈補滿', '#8fffb0');
        break;
      }
      case 'start': {                                     // 新回合開始
        HUD.end(false); HUD.death(false);
        state.corpseN = 0; FX.reset(); lastNum = {};
        if (PA.BossView) PA.BossView.reset();
        HUD.toast(Net.mode && Net.mode.boss ? Net.mode.name + '：合力打倒 Boss' : Net.mode && Net.mode.coop ? Net.mode.name + '開始，撐得越久越好' : '第 ' + e[1] + ' 回合開始' + (Net.mode ? '　' + Net.mode.name : '') + (sides() ? '　你是' + Net.mode.teams[sides().teamOf(me)].name : ''), sides() ? sides().color(sides().teamOf(me)) : '#f4f4ec', 'kill');
        Audio.play('start');
        syncInput();
        break;
      }
      case 'end': {                                       // ['end', 贏家(0 = 沒有), 原因, 名次表, 幾秒後下一回合]
        HUD.bigBoard(false); HUD.death(false); HUD.combo(0);
        HUD.end(true, { winner: e[1], reason: e[2], table: e[3] || [], sec: e[4] || 0, myId: me, mode: Net.mode, hs: Net.mode && Net.mode.teams ? e[5] || null : null, zw: Net.mode && (Net.mode.boss || Net.mode.teams) ? null : e[5] || null, bo: Net.mode && Net.mode.boss ? e[5] || null : null, as: e[6] || null });   // zw：喪屍模式（V0.9）[撐到第幾波, 撐了幾秒]
        Audio.play('end', undefined, undefined, e[1] === me || e[2] === 'slain' || (sides() && e[5] && e[5][0] === sides().teamOf(me)) ? 1 : 0);
        syncInput();                                      // 結算期間凍結操作（Net.match.state 這時已經是 2）
        break;
      }
      case 'map': HUD.toast('地圖：' + PA.MAP.name, '#9fe8ff'); break;      // 換圖本身由 Net 的 map 通知處理
      // ---- V0.9.1（食腐者之王）：格式寫在 server/room.js 的「食腐者之王」那一段開頭 ----
      case 'zc': {                                        // 法術的霧蔓延到旁邊的敵人：['zc', 主人, [x0, y0, x1, y1, …]]
        if (quiet) break;
        PA.Requiem.creep(e[2]);
        Audio.play('shot', e[2][2], e[2][3], 47, 0.4); Audio.play('smoke', e[2][2], e[2][3], undefined, 0.25);
        break;
      }
      case 'rc': {                                        // 血肉回收：['rc', 吸收的人, 屍體 x, y, 回復量, 屍體是誰]
        var body = takeCorpse(e[2], e[3], e[5]);              // 屍體崩解成灰（那一具的圖交給特效）
        p = posOf(id); if (!p || quiet) break;
        PA.Requiem.reclaim(e[2], e[3], p.x, p.y, body, id);
        Audio.play('splat', e[2], e[3], undefined, 0.5); Audio.play('item', p.x, p.y, 3, id === me ? 0.7 : 0.35);
        if (e[4] > 0 && FX.seen(p.x, p.y)) FX.number(p.x, p.y - 12, '+' + e[4], '#d4dccb', id === me ? 1.1 : 0.8);
        break;
      }
      case 'al': {                                        // 祭壇：['al', 主人, 階段（1 立起來、2 崩塌、3 取消、4 時間到）, x, y, 半徑]
        if (quiet) break;
        if (e[2] === 1) {
          PA.Requiem.altarRise(e[3], e[4], e[5]);
          Audio.play('slambig', e[3], e[4], undefined, 0.8); Audio.play('chargebig', e[3], e[4], undefined, 0.7);
          if (id === me) { FX.shake(6, 0.35); FX.hitstop(0.05); HUD.toast('祭壇立起來了：不斷召喚食腐者', '#d4dccb'); } else if (nearCam(e[3], e[4], 220)) FX.shake(3.5, 0.3);
          if (id !== me && nearCam(e[3], e[4], e[5] + 120)) Audio.play('warn');
        } else { PA.Requiem.altarFall(e[3], e[4], e[5], e[2]); if (e[2] === 2) Audio.play('slam', e[3], e[4], undefined, 0.6); }
        break;
      }
      case 'dk': {                                        // 即死年的倒數被縮短：['dk', 主人, 刻印編號, 打中的人, 還剩幾秒]
        if (quiet) break;
        var dz = null, dzs = Net.zones || [];
        for (var dzi = 0; dzi < dzs.length; dzi++) if (dzs[dzi].id === e[2] && dzs[dzi].kind === 7) dz = dzs[dzi];
        tp = posOf(e[3]);
        if (dz && tp) PA.Requiem.doomCut(tp.x, tp.y, dz.x, dz.y, dz.id);
        if (dz && (id === me || e[3] === me)) Audio.play('crit', dz.x, dz.y, undefined, 0.4);
        break;
      }
      case 'dy': {                                        // 即死年結算：['dy', 主人, x, y, 半徑, [直接死亡的人…], [受到重創的人…]]
        if (quiet) break;
        PA.Requiem.doomFall(e[2], e[3], e[4]);
        (e[5] || []).forEach(function (vid) { var vp = ashCorpse(vid, t) || posOf(vid); if (vp) PA.Requiem.ashen(vp.x, vp.y); });      // 被直接處死的人：屍體瞬間化成灰
        Audio.play('toll', e[2], e[3]); Audio.play('slambig', e[2], e[3], undefined, 0.8);      // 喪鐘
        if (id === me) { FX.shake(8, 0.45); FX.hitstop(0.08); if ((e[5] || []).length) HUD.toast('即死年：帶走 ' + e[5].length + ' 人', '#f1eddf'); }
        else if (nearCam(e[2], e[3], e[4] + 120)) { FX.shake(6, 0.4); if ((e[5] || []).indexOf(me) >= 0) FX.hitstop(0.08); }
        break;
      }
      case 'sv': { if (!quiet) { PA.Requiem.broodCrumble(e[2], e[3]); if (nearCam(e[2], e[3], 200)) Audio.play('wall', e[2], e[3], undefined, 0.25); } break; }   // 召喚物崩散：['sv', 召喚物, x, y, 原因]
      // ---- V0.9.4（血宴君王）：格式寫在 server/monarch.js 開頭 ----
      case 'ov': {                                        // 回復溢出來變成溢血護盾：['ov', 玩家, 這一次多了多少, 現在的護盾]
        p = posOf(id); if (!p || quiet) break;
        FX.shieldGain(p.x, p.y, e[2] || 0);
        if (FX.seen(p.x, p.y)) FX.number(p.x + 8, p.y - 16, '盾 +' + (e[2] || 0), '#ff6b7a', id === me ? 1 : 0.8);
        break;
      }
      case 'ud': {                                        // 不墜王座：['ud', 玩家, 1 進入 / 2 結束, 秒數或回復量, 半徑]
        var udc = charOfId(id).undying; p = posOf(id);
        if (e[2] === 1) {
          if (p && !quiet) {
            FX.undyingStart(p.x, p.y, e[4] || 130);
            Audio.play('slambig', p.x, p.y); Audio.play('unlock', p.x, p.y, undefined, id === me ? 1 : 0.6); Audio.play('chargebig', p.x, p.y, undefined, 0.8);
            if (FX.seen(p.x, p.y) && udc) FX.number(p.x, p.y - 34, udc.state, '#ffe9a0', 1.4);
            if (id !== me && nearCam(p.x, p.y, (e[4] || 130) + 60)) Audio.play('warn');
          }
          if (id === me) { FX.shake(8, 0.5); FX.hitstop(0.1); FX.slowmo(0.25); HUD.toastNext((udc ? udc.name + '　' + udc.state : '不死') + '\n' + (e[3] || 3) + ' 秒內不會死，並抽取身邊所有敵人的血', '#ffe9a0', 'tier'); }
          else if (p && nearCam(p.x, p.y, 260)) FX.shake(4, 0.35);
        } else {
          if (p && !quiet) { FX.undyingEnd(p.x, p.y); Audio.play('focusoff', p.x, p.y, undefined, id === me ? 0.8 : 0.4); }
          if (id === me && Net.mine && (Net.mine[6] & FL.ALIVE)) HUD.toast((udc ? udc.state : '') + '結束　一共回復 ' + (e[3] || 0), '#aab4c4');
        }
        break;
      }
      case 'hv': {                                        // 血稅：['hv', 玩家, 1 收割 / 2 擊殺 / 3 技能, x, y, 現在幾層, 這一次幾層]
        var hvc = charOfId(id).harvest, hfull = !!hvc && e[5] >= hvc.max; p = posOf(id);
        if (p && !quiet) {
          if (e[2] === 1) { FX.harvestTake(e[3], e[4], p.x, p.y); Audio.play('item', p.x, p.y, 3, id === me ? 0.5 : 0.25); }
          if (e[6] > 0) FX.harvestUp(p.x, p.y, e[5], hfull);
          if (e[6] > 0 && e[2] !== 1 && FX.seen(p.x, p.y)) FX.number(p.x - 8, p.y - 18, (hvc ? hvc.stack : '') + ' +' + e[6], '#ff2a3c', 1);
          if (hfull && e[6] > 0) Audio.play('unlock', p.x, p.y, undefined, id === me ? 1 : 0.6);
        }
        if (id === me && hfull && e[6] > 0) { var ivc = charOfId(id).investiture; HUD.toast((hvc ? hvc.stack : '層數') + '疊滿了' + (ivc ? '：' + ivc.name + '即將處決最近的敵人' : ''), '#f2c037', 'kill'); }
        break;
      }
      case 'iv': {                                        // 血之冊封：['iv', 君王, 1 釘住 / 2 處決 / 3 沒死成, 目標, x, y, 演出秒數或會不會倒戈]
        var ivk = charOfId(id).investiture, ivn = ivk ? ivk.name : '處決', lordP = posOf(id), vic = e[3];
        if (e[2] === 1) {
          if (!quiet) {
            FX.investStart(e[4], e[5], e[6] || 1.6, lordP ? lordP.x : e[4], lordP ? lordP.y : e[5]);
            Audio.play('chargebig', e[4], e[5]); Audio.play('unlock', e[4], e[5], undefined, 0.8); Audio.play('grab', e[4], e[5]);
            if (nearCam(e[4], e[5], 300)) Audio.play('warn');
          }
          if (vic === me) { HUD.toastNext('被 ' + nameOf(id) + ' 的' + ivn + '釘住了！\n' + (e[6] || 1.6) + ' 秒後處決', '#ff6b70', 'tier'); FX.shake(7, 0.4); }
          else if (id === me) { HUD.toast(ivn + '：處決 ' + nameOf(vic), '#f2c037', 'kill'); FX.shake(4, 0.3); FX.hitstop(0.06); }
        } else if (e[2] === 2) {
          if (!quiet) {
            FX.investEnd(e[4], e[5], true, !!e[6]);
            Audio.play('slambig', e[4], e[5]); Audio.play('explode', e[4], e[5], undefined, 0.7); Audio.play('flayfin', e[4], e[5]);
            if (id === me || vic === me) { FX.shake(11, 0.55); FX.hitstop(0.12); FX.slowmo(0.35); } else if (nearCam(e[4], e[5], 260)) FX.shake(6, 0.4);
          }
        } else { if (!quiet) FX.investEnd(e[4], e[5], false, false); if (id === me) HUD.toast(ivn + '：' + nameOf(vic) + ' 沒死成', '#aab4c4'); }
        break;
      }
      case 'tl': {                                        // 眷屬：['tl', 玩家, 1 變成眷屬 / 0 解除, 君王]
        var lord = e[3]; p = posOf(id);
        if (e[2] === 1) {
          if (p && !quiet) { FX.thrallRise(p.x, p.y); Audio.play('unlock', p.x, p.y, undefined, id === me ? 1 : 0.5); }
          if (id === me) HUD.toastNext('你成了 ' + nameOf(lord) + ' 的眷屬\n變成吸血鬼、和君王同一邊，再死一次才解除', '#f2c037', 'tier');
          else if (lord === me) HUD.toast(nameOf(id) + ' 成了你的眷屬', '#f2c037', 'kill');
          else HUD.feed([nameOf(id), '成了', nameOf(lord), '的眷屬']);
        } else if (id === me) HUD.toast('眷屬的身分解除了：下一次重生變回原本的角色', '#aab4c4');
        else if (lord === me) HUD.toast(nameOf(id) + ' 不再是你的眷屬', '#aab4c4');
        break;
      }
      case 'ws': {                                        // 長鞭的一輪：['ws', 施放者, 技能 uid, [x, y, 有沒有打到人, …]]
        if (quiet) break;
        var wsk = PA.CHARACTERS.skillByUid(charOfId(id), e[2]), wl = e[3] || [], wid = id, wfollow = function () { var q = entOf(wid); return q && q.alive ? q : null; };
        for (var wi2 = 0; wi2 + 2 < wl.length; wi2 += 3) FX.lash(wfollow, wl[wi2], wl[wi2 + 1], !!wl[wi2 + 2], !!(wsk && wsk.grand));
        p = posOf(id); if (p) Audio.play('swing', p.x, p.y, 50, id === me ? 0.7 : 0.4);
        break;
      }
      case 'bo': onBoss(e, t, quiet); break;              // Boss 模式（V0.10）
      case 'zw': {                                        // 喪屍模式的波次（V0.9）：['zw', 第幾波, 階段, 數字]（見 server/zombies.js）
        if (e[2] === 0) HUD.toast('喪屍來襲！' + e[3] + ' 秒後出現第一波', '#9cc26a', 'kill');
        else if (e[2] === 1) { HUD.toast('第 ' + e[1] + ' 波　' + e[3] + ' 隻喪屍', e[1] % 5 === 0 ? '#ff8a3c' : '#c8e08a', 'kill'); if (!quiet) { Audio.play('start'); FX.shake(3, 0.3); } }
        else if (e[2] === 2) HUD.toast('第 ' + e[1] + ' 波清除！' + e[3] + ' 秒後下一波', '#8fffb0', 'kill');
        break;
      }
      case 'left': if (Net.mode && Net.mode.casino) { if (!isNpc(id)) HUD.feed([nameOf(id), '離開了賭場']); } else if (!(sides() && /^電腦·/.test(nameOf(id)))) HUD.feed([nameOf(id), '離開了戰場']);      // V0.22：補位的電腦來來去去，不用說
        delete vis[id]; dropSpear(id); break;
      case 'gone': HUD.feed([nameOf(id), '斷線了']); break;
      case 'back': HUD.feed([nameOf(id), '重新連線了']); break;
    }
  }

  // ------------------------------------------------------------------ 每幀：更新動畫狀態
  function swingFx(e, v) { RS.cur = matOf(e.id); try { swingBody(e, v); } finally { RS.cur = null; } }      // 刀光的殘留用這個角色的材質（V0.30）
  function swingBody(e, v) {                                // 揮擊弧光在判定開始的那一刻出現，樣子看武器的動作類型
    var sw = W[v.swingW]; if (!sw || sw.type !== 'melee') return;
    var hm = PA.CHARACTERS.hungerMods(charOfId(e.id).hunger, hungerLvOf(e));     // 無止境的飢餓：攻擊範圍變大（V0.7.2）
    if (sw.slam && GD) {                                   // 巨錘（V0.9.5）：金色的拖尾；攻擊範圍吃「保存神域」的層數
      var gch = charOfId(e.id);
      GD.swing(e, v, sw.range * hm.rangeMult * PA.CHARACTERS.domainMods(gch.domain, PA.CHARACTERS.domainOfBits(gch, e.ps || 0)).range);
      return;
    }
    if (v.swingBash && BW && sw.sunder) { BW.swing(e, v, sw.range, null); return; }      // 牢不可破的盾擊（V0.67）
    if (v.swingBash) {                                     // 盾擊（超速進擊中）：盾前一圈冰藍的衝擊
      var bk = bashOf(e.id), br = bk.bashRange * hm.rangeMult * 0.6;
      FX.bash(e.x + Math.cos(e.aim) * br, e.y + Math.sin(e.aim) * br, e.aim, false);
      FX.arc(function () { return posOf(e.id); }, e.aim - bk.bashArc * Math.PI / 360, e.aim + bk.bashArc * Math.PI / 360, br + 8, 0.16, '#dff4ff', 3, { th: 6, t: 0.5 });      // V0.30：盾面推出去的一道冰弧
      return;
    }
    var style = Render.styleOf(sw), step = sw.chain && sw.chain[v.swingStep], extra = step && step.arc ? step.arc : 0;
    var half = (sw.arc + extra) * Math.PI / 360, a = e.aim, r = sw.range * hm.rangeMult, pid = e.id, face = Math.cos(a) < 0 ? -1 : 1;
    var follow = function () { return posOf(pid); };
    if (WH && sw.id === 'thornblade') { WH.swing(e, v, r); return; }      // 荊棘大劍（V0.11）：幽藍的刀光，第三下是由上往下的重劈
    if (AL && sw.id === 'tailwhip') { AL.swing(e, v, r * PA.CHARACTERS.cravingMods(charOfId(pid).craving, PA.CHARACTERS.lureOf(e.lx).stage).range); return; }      // 惡魔尾鞭（V0.12）：粉紅的鞭痕，第三下橫掃；攻擊範圍吃貪求的階段
    if (LV && sw.wallSlam) { LV.swing(e, v, r); return; }                 // 踹（V0.19）：一道往前推出去的青綠弧
    if (YU && sw.id === 'birch') { YU.swing(e, v, r); return; }           // 樺樹枝（V0.21）：五、六根細枝各拖一道弧
    if (KG && sw.id === 'gohei') { KG.swing(e, v, r, charOfId(pid)); return; }      // 御幣（V0.27）：甩開的紙垂；荒魂時是燒著的
    if (GS && sw.id === 'boneclaw') { GS.swing(e, v, r); return; }        // 骨爪（V0.17）：三道平行的爪痕，第三下往前撕開
    if (WY && (sw.id === 'wyrmclaw' || sw.breath)) { WY.swing(e, v, r, sw, step); return; }      // 林德蠕龍（V0.63）：三道爪痕、尾掃的一圈塵土
    if (DC && sw.id === 'redaxe') { DC.swing(e, v, r, follow); return; }      // 消防斧（V0.71）：鋼的弧、沿路的火星
    if (BW && sw.sunder) { BW.swing(e, v, r, follow); return; }      // 鐧（V0.67）：一道又寬又重的鋼弧
    if (ML && sw.luster) { ML.swing(e, v, r, follow); return; }      // 月長石劍盾（V0.66）：一道月白的弧
    if (sw.body) {                                         // 拳腳（V0.9.2）：拳是一道短短的紫光，踢是一大片掃過去的弧、腳尖揚塵
      var kr = r + (step && step.range ? step.range : 0);
      if (step && step.kick) {
        FX.arc(follow, a - half, a + half, kr + 2, sw.active + 0.14, sw.arcColor || '#8a5cc8', 3);
        FX.arc(follow, a - half * 0.8, a + half * 0.8, kr - 2, sw.active + 0.1, '#ffffff', 1);
        FX.kickSweep(e.x + Math.cos(a) * kr, e.y + Math.sin(a) * kr, a);
      } else {
        FX.arc(follow, a - v.swingSide * 0.5, a + v.swingSide * 0.15, r + 1, sw.active + 0.07, '#c9a8ff', 2);
        FX.sparks(e.x + Math.cos(a) * (r - 1), e.y + Math.sin(a) * (r - 1), a, 2, '#f4f4ec');
      }
      return;
    }
    if (sw.id === 'claws') {                               // 利爪（V0.30）：三道平行的爪痕一起掃過去，地上留下三道血痕；第四下撲擊更大、血霧往前噴。猩紅之爪：更長、更粗、更亮
      var emp = !!(e.fl & FL.EMPOWER), ek = emp ? PA.CHARACTERS.skillOfKind(charOfId(pid), 'empower') : null, eh = half + (ek ? ek.arcAdd * Math.PI / 360 : 0), er = r + (ek ? ek.rangeAdd : 0) + (v.swingFin ? 4 : 2), gap = emp ? 5 : 4, ci;
      for (ci = 0; ci < 3; ci++) FX.arc(follow, a - v.swingSide * (eh + (ci - 1) * 0.1), a + v.swingSide * (eh - (ci - 1) * 0.1), er + 2 - ci * gap, sw.active + (emp ? 0.12 : 0.09), ci === 0 ? (emp ? '#ff5a6a' : '#ff8a94') : (emp ? '#ff2a3c' : sw.arcColor), emp && ci < 2 ? 3 : 2,
        ci === 0 ? { s: 'claw', th: emp ? 3.5 : 2.5, gap: gap, t: emp || v.swingFin ? 0.5 : 0.35 } : null);
      if (v.swingFin || emp) RS.add('cone', { x: e.x + Math.cos(a) * er * 0.7, y: e.y + Math.sin(a) * er * 0.7, r: emp ? 26 : 20, a: a, half: 0.7, m: 'mist', at: 0.1, t: 0.5 });
      return;
    }
    var tx = e.x + Math.cos(a) * (r - 2), ty = e.y + Math.sin(a) * (r - 2);
    if (style === 'guard') style = 'thrust';               // 戟與盾的長戟：刺擊和橫掃跟長柄武器一樣
    if (sw.shaft) {                                        // V0.44：整條長桿都打得到——亮光和地上的霜照伺服器判定的長度、寬度、角度畫
      var hwid = sw.shaft / 2 * hm.rangeMult, sSide = PA.Quartet && PA.Quartet.kindOf(shownAs(e)) ? -1 : v.swingSide;      // 角色圖的橫掃固定從右手邊掃到左手邊
      FX.shaft(follow, a, extra ? half : 0, sSide, r, hwid, sw.active + (extra ? 0.1 : 0.06), sw.arcColor || '#9fd8ff');
      if (extra) FX.arc(follow, a - sSide * half, a + sSide * half, r, sw.active + 0.07, '#ffffff', 2, null);
      FX.sparks(tx, ty, a, extra ? 6 : 4, '#eef2f8'); FX.sparks(e.x + Math.cos(a) * r * 0.6, e.y + Math.sin(a) * r * 0.6, a, 2, '#cfd6e4');
      return;
    }
    if (style === 'sweep' || (style === 'thrust' && extra)) {
      FX.arc(follow, a - v.swingSide * half, a + v.swingSide * half, r + 2, sw.active + 0.07, sw.arcColor || (blunt(sw) ? '#dcae6e' : '#eef2f8'), sw.damage >= 45 || v.swingFin ? 3 : 2, sw.id === 'lance' ? { th: 6, t: 0.5 } : undefined);
      if (sw.id === 'lance') { FX.arc(follow, a - v.swingSide * half, a + v.swingSide * half, r - 3, sw.active + 0.05, '#ffffff', 1, null); RS.add('cone', { x: e.x + Math.cos(a) * r * 0.5, y: e.y + Math.sin(a) * r * 0.5, r: 30, a: a, half: half, soft: 1, at: 0.12, t: 0.5 }); }      // V0.30：橫掃帶出一片血霧
      if (sw.arcColor2) {                                  // 君主之刃（V0.9.4）：外面再一道金邊、裡面一道暗紅，劍尖甩出一串血珠
        FX.arc(follow, a - v.swingSide * half, a + v.swingSide * half, r + 5, sw.active + 0.12, sw.arcColor2, 1);
        FX.arc(follow, a - v.swingSide * half, a + v.swingSide * half, r - 3, sw.active + 0.1, '#8c1220', 2);
        FX.royalSpray(tx, ty - 2, v.swingFin ? 10 : 5, 110, 0.15);
      }
    } else if (style === 'heavy') {                       // 重武器：由上往下的大弧，砸到地面揚塵
      FX.arc(follow, a - face * 2.3, a + face * 0.5, r + 2, sw.active + 0.1, '#ffd9a0', 3);
      FX.dust(tx, ty, v.swingFin ? 6 : 3, 36);
    } else if (style === 'thrust') {                      // 長柄：刺出去的那一線
      FX.stab(follow, a, 9, r + 3, sw.active + 0.03, sw.arcColor || '#cfd6e4', 3, { th: 6, t: 0.45 });      // V0.30：一道往前衝的光，地上留一條刺痕
      FX.sparks(tx, ty, a, 4, '#eef2f8'); FX.sparks(e.x + Math.cos(a) * r * 0.6, e.y + Math.sin(a) * r * 0.6, a, 2, '#cfd6e4');
    } else if (style === 'fists') {
      FX.sparks(tx, ty, a, v.swingFin ? 4 : 1, '#f4f4ec');
      if (v.swingFin) FX.ring(tx, ty, 1, 7, 0.12, '#ffffff');
    } else FX.sparks(tx, ty, a, 2, '#eef2f8');            // 匕首、盾擊
  }

  /*
   * 腳步聲（V0.17）：所有人走路都有，照移動的距離算，每走 STRIDE 像素一聲；衝刺步子大一點、大聲一點。聽得到 HEAR 像素以內的，自己的比較小聲。
   * 刻意沒有聲音的：皮行者穿著別人的皮的時候——敵人那邊是名單上標了 alias 的那一位（這是偽裝唯一的破綻），自己那邊是 e.skin。
   * 另外不出聲的：被抱著走、在空中、衝刺技能、騎在馬上（有馬蹄聲）、喪屍和 Boss 這些 npc、劇本模式（有自己的腳步聲）。
   * 學舌（事件 'mi'）的假腳步用同一個 foot()、同一套步距和音量，所以聽起來和真的一樣。
   */
  var STRIDE = 25, STRIDE_RUN = 32, HEAR = 300, NEAR = 170, STEP_MAX = 14, stepPool = STEP_MAX, fakes = [];
  var MUTE_ACT = {}; [ACT.AIR, ACT.LAND, ACT.BAT, ACT.POUNCE, ACT.ALOFT, ACT.VAULT, ACT.WRATH, ACT.ASSAULT, ACT.COCOON, ACT.CRUSADE, ACT.GULP, ACT.FLUE, ACT.SLIDE, ACT.ORBIT, ACT.FURIOSO, ACT.TOSSED, ACT.SKID, ACT.RISE, ACT.PODIUM, ACT.DACAPO].forEach(function (a) { MUTE_ACT[a] = 1; });
  function foot(x, y, run, kind, vol) {                   // kind：0 一般、1 沉重（體型大的）、2 離地漂浮（衣襬拖過去的聲音）
    // V0.17.1：聽不到的不算；上限只管遠處的（NEAR 以外）——身邊的每一步都要響，不然真人會被誤認成偽裝的皮行者
    if (EN && vol !== 0.35 && EN.mapOff()) { var ast = EN.astray(x, y); if (ast) { x = ast.x; y = ast.y; } }      // V0.47：敵方的中板——別人的腳步聲方向不準（0.35 = 自己的）
    var far = Audio.earDist(x, y);
    if (far >= HEAR || (far > NEAR && stepPool < 1)) return;
    stepPool = Math.max(0, stepPool - 1);
    Audio.play('foot', x, y, kind || 0, (run ? 1.0 : 0.8) * (vol === undefined ? 1 : vol), HEAR);
  }
  function footsteps(e, v, d) {
    if (!d) { v.stepD = Math.max(v.stepD || 0, STRIDE * 0.55); return; }      // 停下來再走：第一步很快就踩下去
    var r = Net.roster[e.id], c;
    if (drama() || e.skin || (r && (r.alias || r.npc)) || (e.fl & (FL.DOWN | FL.DASH | FL.GRAB)) || MUTE_ACT[e.act] || PA.CHARACTERS.mountedOfBits(e.ps || 0)) return;
    if (charOfId(e.id).silent) return;                     // V0.36：移動沒有腳步聲的角色（神父）
    if (PA.CasinoArt && PA.MAP && PA.MAP.casino && PA.CasinoArt.grass(e.x, e.y + 8)) return;      // V0.56：溫室的草地，踩上去沒有聲音
    v.stepD = (v.stepD || 0) + d;
    var run = !!(e.fl & FL.SPRINT), len = run ? STRIDE_RUN : STRIDE;
    if (v.stepD < len) return;
    v.stepD = Math.min(len, v.stepD - len); c = charOfId(e.id);
    foot(e.x, e.y, run, c.look.float || c.phase || (c.craving && AL && PA.Sprites.char(0, e.ch).float && PA.CHARACTERS.cravingMods(c.craving, PA.CHARACTERS.lureOf(e.lx).stage).form) ? 2 : (c.look.size > 1 || c.look.knight || (c.resist && c.resist.anchor) ? 1 : 0), e.me ? 0.35 : 1);
    if (CO && CO.isGoliath(c)) CO.step(e, Audio.earDist(e.x, e.y));      // V0.45：腳步沉重，近處的人畫面微微震動
  }
  // 學舌：['mi', 0, 起點 x, y, 終點 x, y, 走幾秒, 槍的武器代號, 幾槍, 每槍間隔, 停下之後隔幾秒開槍]
  function addFake(e, t) {
    if (fakes.length > 8) fakes.shift();
    fakes.push({ x0: e[2], y0: e[3], x1: e[4], y1: e[5], dur: e[6], gun: e[7], n: e[8] || 0, every: e[9] || 0.2, gap: e[10] || 0, t: t, d: STRIDE * 0.55, at: 0, shot: 0 });
  }
  function updateFakes(t) {
    for (var i = fakes.length - 1; i >= 0; i--) {
      var o = fakes[i], a = t - o.t, k = o.dur > 0 ? Math.min(1, a / o.dur) : 1, len = Math.hypot(o.x1 - o.x0, o.y1 - o.y0), x = o.x0 + (o.x1 - o.x0) * k, y = o.y0 + (o.y1 - o.y0) * k;
      o.d += len * k - o.at; o.at = len * k;
      if (o.d >= STRIDE) { o.d -= STRIDE; foot(x, y, false, 0); }
      while (o.shot < o.n && a >= o.dur + o.gap + o.shot * o.every) { o.shot++; Audio.play('shot', o.x1, o.y1, o.gun); }
      if (o.shot >= o.n && a > o.dur) fakes.splice(i, 1);
    }
  }

  /*
   * 命中停頓的定格（V0.30）。伺服器給的位置照常往前走，這裡只決定「畫在哪裡」：
   *   停頓中：畫在停下來的位置，但離真正的位置最多 HOLD_ME（自己）／HOLD_ALL（別人）像素——自己差太多會覺得操作延遲；
   *   停頓後：差的那一點在 0.1 秒左右慢慢補回來，不會一下子跳過去。傳送、重生這種大距離的移動不補，直接到位。
   * 揮到一半的動作、受擊的影格也跟著停住（把開始的時間往後推），停完接著演。還沒揮出來的（前搖）不停：那是要給人躲的預警。
   */
  var HOLD_ME = 4, HOLD_ALL = 12;
  function holdEnts(dt, t) {
    var stop = FX.stopped, i, e, v, d, m, k = Math.exp(-22 * dt);
    for (i = 0; i < state.ents.length; i++) {
      e = state.ents[i]; v = V(e.id);
      if (!e.alive || !v.has || v.holdX === undefined) { v.holdX = e.x; v.holdY = e.y; v.offX = v.offY = 0; continue; }
      if (stop) {
        v.offX = v.holdX - e.x; v.offY = v.holdY - e.y; d = Math.sqrt(v.offX * v.offX + v.offY * v.offY); m = e.me ? HOLD_ME : HOLD_ALL;
        if (d > 40) v.offX = v.offY = 0; else if (d > m) { v.offX *= m / d; v.offY *= m / d; }
        if (v.arcDone && t - v.swingT < 1) v.swingT += dt;
        if (t - v.punchT < 0.5) v.punchT += dt;
        if (t - v.hurtT > 0.06 && t - v.hurtT < 0.3) v.hurtT += dt;
      } else { v.offX *= k; v.offY *= k; if (Math.abs(v.offX) + Math.abs(v.offY) < 0.4) v.offX = v.offY = 0; }
      e.x += v.offX; e.y += v.offY; v.holdX = e.x; v.holdY = e.y;
    }
  }

  function updateVis(dt, t) {
    var hidden = document.hidden;
    stepPool = Math.min(STEP_MAX, stepPool + STEP_MAX * dt); updateFakes(t);
    for (var i = 0; i < state.ents.length; i++) {
      var e = state.ents[i], v = V(e.id);
      if (!e.alive) { v.has = false; continue; }
      var dx = e.x - v.x, dy = e.y - v.y, d = Math.sqrt(dx * dx + dy * dy);
      var moving = v.has && d < 30 && (d / Math.max(dt, 0.001) > 14 || (!e.me && (e.fl & FL.MOVING)));
      if (FX.stopped && v.has) moving = v.moving; else if (moving) v.walk += Math.max(d, 0.3) / 4.2;      // 停頓中：走路的那一格停住，不會變成站著
      v.moving = !!moving; v.x = e.x; v.y = e.y; v.has = true;
      if (!hidden && !FX.stopped) footsteps(e, v, moving ? d : 0);
      // 超級跳躍：離地多高（畫面用）。起跳事件沒收到（剛進房間）就給一個固定高度。
      if (e.act === ACT.AIR || e.act === ACT.VAULT || e.act === ACT.WRATH) {      // VAULT（V0.9.5）：高舉巨錘躍起，一樣是一道拋物線；lp.top = 指定跳多高；WRATH（V0.12）：躍起俯衝
        var lp = v.leap, ak = lp ? Math.max(0, Math.min(1, (t - lp.t0) / lp.dur)) : 0.5;
        var top = lp && lp.top ? lp.top : (lp ? 40 + Math.min(40, Math.hypot(lp.x1 - lp.x0, lp.y1 - lp.y0) * 0.22) : 40);
        v.airK = ak; v.airH = Math.sin(Math.PI * Math.min(1, ak * 1.04)) * top + (ak > 0.8 ? 0 : 4);
      } else { v.airH = 0; if (v.leap && t - v.leap.t0 > v.leap.dur + 0.5) v.leap = null; }
      // 巫妖的陰影（V0.8）：伺服器每秒送 30 次位置，這裡補間；離太遠（跟著瞬移、重新凝聚）就直接跳過去
      if (e.sx !== null && e.sx !== undefined) {
        var sdx = e.sx - v.shx, sdy = e.sy - v.shy;
        if (!v.shOk || sdx * sdx + sdy * sdy > 3600) { v.shx = e.sx; v.shy = e.sy; v.shOk = true; }
        else { var sk0 = 1 - Math.exp(-22 * dt); v.shx += sdx * sk0; v.shy += sdy * sk0; }
      } else v.shOk = false;
      if (hidden) { v.pfl = e.fl; continue; }
      if (!v.arcDone && W[v.swingW] && t >= v.swingT + (v.swingBash ? bashOf(e.id).bashWindup : W[v.swingW].windup)) { v.arcDone = true; if (FX.seen(e.x, e.y)) swingFx(e, v); }
      if (!FX.seen(e.x, e.y)) continue;                   // 鏡頭外的人：不產生腳步、滴血、蓄力這些小特效
      if ((e.fl & FL.DOWN) && v.downBy) {                 // 倒地的方向跟著壓制者
        var at = entOf(v.downBy); if (at) v.downAng = Math.atan2(e.y - at.y, e.x - at.x);
      }
      if (e.act === ACT.DRAGON) {                         // 炎龍貫拳：每一幀都往後噴火
        FX.fireTrail(e.x, e.y, e.aim, v.dashPow);
        if (t - v.stepT > 0.05) { v.stepT = t; FX.dashTrail(e.x, e.y, e.aim); }
      } else if ((e.fl & FL.DASH) && t - v.stepT > 0.02) {
        v.stepT = t;
        var dk0 = PA.CHARACTERS.skillOfKind(shownAs(e), 'dash');
        if (dk0 && dk0.shadow) { FX.shadowTrail(e.x, e.y, e.aim); FX.shadowTrail(e.x, e.y, e.aim); } else if (!(dk0 && (dk0.mounted || dk0.quad))) FX.dashTrail(e.x, e.y, e.aim);      // 化成黑影衝刺（V0.9.2）；騎馬衝撞（V0.11）的速度線在 wildhunt.js
      }
      else if ((e.fl & FL.SPRINT) && moving && t - v.stepT > 0.16 && !shownAs(e).look.float) { v.stepT = t; FX.dust(e.x, e.y + 5, 1, 10); }      // 漂浮的角色（巫妖）不揚塵
      if (e.hp <= 35 && t - v.dripT > 0.45) { v.dripT = t; FX.drip(e.x, e.y + 3); }          // 低血量：邊走邊滴血
      if (e.fl & FL.CHARGE) {                             // 蓄力中：每個技能有自己的氣場
        var csk = e.act === ACT.CHARGE_EXECUTE ? SK.execute : (e.act === ACT.CHARGE_DRAGON ? SK.dragon : (e.act === ACT.CHARGE_FLAY ? SK.flay : null));
        var ck = csk ? Math.min(1, (t - v.chargeT) / csk.chargeTime) : 0, full = !!(e.fl & FL.CHARGED);
        if (full) ck = 1;
        if (e.act === ACT.CHARGE_EXECUTE) {
          FX.aura(e.x, e.y, 0, ck); if (ck > 0.5) FX.aura(e.x, e.y, 0, ck);
          if (t - v.fxT > (full ? 0.28 : 0.8 - 0.45 * ck)) { v.fxT = t; FX.ring(e.x, e.y + 4, 3, 12 + 12 * ck, 0.3, full ? '#ffffff' : '#ff5a5f'); }
          if (full && e.me && t - v.rumbleT > 0.12) { v.rumbleT = t; FX.shake(1.2, 0.12); }
        } else if (e.act === ACT.CHARGE_DRAGON) {
          FX.aura(e.x, e.y, 1, ck, e.aim); if (ck > 0.4) FX.aura(e.x, e.y, 1, ck, e.aim);
        } else if (e.act === ACT.CHARGE_FLAY) { if (Math.random() < 0.35 + 0.4 * ck) FX.aura(e.x, e.y, 2, ck, e.aim); }
        else if (Math.random() < 0.5) FX.gather(e.x, e.y);
        if (full && !v.chargedCue) {
          v.chargedCue = true; Audio.play('charged', e.x, e.y, undefined, e.me ? 1 : 0.7);
          FX.ring(e.x, e.y, 18, 6, 0.2, '#ffffff'); FX.ring(e.x, e.y, 4, 22, 0.25, e.act === ACT.CHARGE_DRAGON ? '#ff9a2e' : '#ff5a5f');
          if (e.me && csk) HUD.toast(csk.id === 'flay' ? '蓄好了，貼上去就抓' : '蓄滿了，放開就出招', '#ffe9a0');
        }
      }
      if (e.act === ACT.AIR && v.airH > 6 && Math.random() < 0.7) FX.aura(e.x, e.y - v.airH, 0, 1);   // 空中拖著氣流
      if (e.act === ACT.CHAR_HOLD) { FX.darkAura(e.x, e.y); if (Math.random() < 0.5) FX.darkAura(e.x, e.y); }   // 按住角色技能瞄準：黑紅碎屑往身上聚
      if (e.act === ACT.BAT) { FX.mote(e.x, e.y - 8, 'ember', Math.random() < 0.5 ? '#c8102e' : '#14121c'); if (Math.random() < 0.5) FX.mote(e.x, e.y - 6, 'wisp', '#8c1220'); }   // 飛行中：拖著黑紅的殘影
      if (e.act === ACT.CHAR_CAST) {                      // 永恆血夜施放中：血沿著河道往外流；自己的畫面持續微微震動
        var bk = cskillByAct(e.id, ACT.CHAR_CAST);
        if (bk) {
          FX.bloodRiver(e.x, e.y, bk.radius);
          if (e.me && t - v.rumbleT > 0.2) { v.rumbleT = t; FX.shake(1.1, 0.2); }
        }
      }
      if (e.act === ACT.CHAR_WIND) {                      // 毀滅之戟蓄力中：冰屑往舉起來的戟尖聚；自己的畫面越來越抖
        var wkk = cskillByAct(e.id, ACT.CHAR_WIND), wk = wkk ? Math.min(1, (t - v.chargeT) / (wkk.charge || 1)) : 0, wl = PA.Quartet && PA.Quartet.kindOf(shownAs(e)) ? 28 : 24 - 10 * wk;
        if (wkk && MONARCH[wkk.kind]) {                   // 血宴君王的蓄力（V0.9.4）：血珠從四周往掌心（或頭頂）聚，越蓄越多
          var gx0 = wkk.kind === 'torrent' ? e.x + Math.cos(e.aim) * 11 : e.x, gy0 = wkk.kind === 'torrent' ? e.y + Math.sin(e.aim) * 11 - 2 : e.y - 18;
          FX.royalGather(gx0, gy0, wk, !!wkk.grand); if (wk > 0.4) FX.royalGather(gx0, gy0, wk, !!wkk.grand); if (wk > 0.75) FX.royalGather(gx0, gy0, wk, !!wkk.grand);
          if (e.me && wk > 0.5 && t - v.rumbleT > 0.1) { v.rumbleT = t; FX.shake(0.6 + wk, 0.1); }
        } else if (wkk && AL && AL.isMine(wkk)) {                // 粉紅慾望（V0.12）：往身上聚的粉紅光點在 allure.js 的 ambient
        } else if (wkk && wkk.kind === 'rite') {                 // 莊嚴儀式：法陣和盤旋的亡魂在 render.js，這裡只有自己畫面的震動
          if (e.me && wk > 0.6 && t - v.rumbleT > 0.12) { v.rumbleT = t; FX.shake(0.7, 0.1); }
        } else if (ruinOf(e.id)) {                              // V0.61：第 4 級——畫面在 ruin.js，這裡只有聲音和自己畫面的震動
          if (t - (v.ruinS || 0) > 1.4) { v.ruinS = t; Audio.play('ruincharge', e.x, e.y, undefined, e.me ? 1 : 0.8, 700); }
          if (e.me && wk > 0.4 && t - v.rumbleT > 0.1) { v.rumbleT = t; FX.shake(1 + wk, 0.1); }
        } else {
          FX.frostGather(e.x + Math.cos(e.aim) * wl, e.y + Math.sin(e.aim) * wl - 3 * wk, wk); if (wk > 0.5) FX.frostGather(e.x + Math.cos(e.aim) * wl, e.y + Math.sin(e.aim) * wl - 3 * wk, wk);
          if (e.me && wk > 0.6 && t - v.rumbleT > 0.1) { v.rumbleT = t; FX.shake(0.9, 0.1); }
        }
      }
      if (GD && shownAs(e).look.knight) GD.ambient(e, v, t);                     // 重甲騎士（V0.9.5）：身邊竄出的電弧、往上飄的光點、衝鋒的殘影
      if (WH && shownAs(e).look.head === 'headless') WH.ambient(e, v, t, PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch));      // 無頭騎士（V0.11）：往上飄的藍火、馬蹄印和馬蹄聲、衝撞的速度線
      if (DS && (e.lx || DS.isShooter(shownAs(e)))) DS.ambient(e, v, t, shownAs(e));      // V0.16：魔彈射手身邊的藍火星、身上燒著藍黑色火焰的人
      if (YU && (e.lx || YU.isFiend(shownAs(e)))) YU.ambient(e, v, t, shownAs(e));      // V0.21：麻袋漏的煤渣、化煙、拆禮物的紙屑；煤炭的火星、雪橇的雪、彩燈的火花（任何角色）
      if (CO) CO.ambient(e, v, t, shownAs(e));            // V0.45：拖地的大劍、被推著滑的火花、落地後的氣流
      if (WY) WY.ambient(e, v, t, shownAs(e));            // V0.63：爬行時前爪扒起來的塵土
      if (BL) BL.ambient(e, v, t, shownAs(e));            // V0.62：偶爾掉一片花瓣、被盯上的人頭上冒的點
      if (DC) DC.ambient(e, v, t, shownAs(e));            // V0.71：處決每一下的殘影和刀光
      if (BW) BW.ambient(e, v, t, shownAs(e));            // V0.67：蓄力拖出的火花、衝鋒的土石、暴怒的白氣和碎石
      if (ML) ML.ambient(e, v, t, shownAs(e));            // V0.66：月長石偶爾閃一下、混濁時掉的碎光、躍起的殘影線
      if (KN) KN.ambient(e, v, t, shownAs(e));            // V0.64：排氣、履帶揚起的土、生命低時冒的黑煙
      if (EL) EL.ambient(e, v, t, shownAs(e));            // V0.51：飄過的地方落下的碎光、哭的時候湧出來的蝴蝶
      if (EN) EN.ambient(e, v, t, shownAs(e));            // V0.47：演奏中，樂團身邊冒出來的音符
      if (MQ) MQ.ambient(e, v, t, shownAs(e));            // V0.43：滑步的殘影、破披風掉的碎布、加護標記的金粉
      if (FN) FN.ambient(e, v, t, shownAs(e));            // V0.33：命運目標、獎勵的光點、輪盤的火星
      if (KG && (e.lx || KG.isMiko(shownAs(e)))) KG.ambient(e, v, t, shownAs(e));      // V0.27：神樂的紙花和鈴聲、荒魂的火星（任何角色身上的火）
      if (GS && (e.lx || GS.isWalker(shownAs(e)))) GS.ambient(e, v, t, shownAs(e));      // V0.17：皮行者沿路的抓痕、恐懼中的人冒冷汗
      if (AL && (e.lx || shownAs(e).craving)) AL.ambient(e, v, t, shownAs(e));      // V0.12：魅魔身邊的愛心與光點、香霧裡飄落的光點；被魅惑的人頭上冒愛心、卑賤之物的滴落
      if ((e.fl & FL.CHILL) && Math.random() < 0.35) (PA.Ruin && PA.Ruin.fogAt(e.x, e.y) ? PA.Ruin.mote : FX.frostMote)(e.x, e.y);          // 站在寒氣裡：身上飄冰晶
      // V0.9.4（血宴君王）：噴血流時沿路濺血、升空時往下滴血、撲出去拖著血影；身上不時落下血珠和金屑；脈搏每多一層心跳一下；被釘住的人一直滴血
      if (e.act === ACT.SPRAY) {
        var sk1 = chanSkill(e.id, ACT.SPRAY);
        if (sk1) { FX.torrentSpray(e.x, e.y, e.aim, v.sprayLen || sk1.range, sk1.width); if (e.me && t - v.rumbleT > 0.15) { v.rumbleT = t; FX.shake(1.4, 0.15); } }
      } else if (e.act === ACT.ALOFT) {
        var sk2 = chanSkill(e.id, ACT.ALOFT);
        if (t - v.regT > 0.06) { v.regT = t; FX.aloftDrip(e.x, e.y, 16, !!(sk2 && sk2.grand)); }
        if (e.me && t - v.rumbleT > 0.25) { v.rumbleT = t; FX.shake(sk2 && sk2.grand ? 1.3 : 0.8, 0.2); }
      } else if (e.act === ACT.POUNCE) { FX.mote(e.x, e.y - 6, 'ember', Math.random() < 0.6 ? '#c8102e' : '#14121c'); FX.mote(e.x, e.y - 2, 'wisp', '#8c1220'); }
      var rcd = shownAs(e);
      if (rcd.look.head === 'regal') {
        if (e.act !== ACT.ALOFT && t - v.regT > 0.16) {
          v.regT = t;
          if (Math.random() < 0.5) FX.mote(e.x - Math.cos(e.aim) * 10, e.y - Math.sin(e.aim) * 10, 'drip', Math.random() < 0.7 ? '#c8102e' : '#f2c037');
          if (PA.CHARACTERS.undyingOfBits(rcd, e.ps || 0)) { FX.mote(e.x, e.y, 'ember', Math.random() < 0.5 ? '#f2c037' : '#ffd0d6'); FX.mote(e.x, e.y - 8, 'ember', '#ff2a3c'); }
        }
        var fuN = PA.CHARACTERS.furyOfBits(rcd, e.ps || 0), fuP = PA.CHARACTERS.furyOfBits(rcd, v.pps || 0);
        if (fuN > fuP) FX.furyPulse(e.x, e.y + 4, fuN, rcd.fury ? rcd.fury.max : 5);
      }
      v.pps = e.ps || 0;
      if (PA.CHARACTERS.pinOfBits(e.ps) && Math.random() < 0.5) FX.mote(e.x, e.y - 4, 'drip', Math.random() < 0.7 ? '#c8102e' : '#f2c037');
      // V0.8（巫妖）：眼窩和卷軸一直冒靈火、陰影拖著黑煙；被窸窣罩住的人頭上纏著黑影、混亂的人冒紫火；剛陷入混亂、剛被靈線串上的那一下
      var lcd = shownAs(e);
      if (lcd.curse && t - v.lichT > 0.09) {
        v.lichT = t;
        FX.lichMote(e.x + Math.cos(e.aim) * 2, e.y - 5, 0);
        if (v.shOk && Math.random() < 0.6) FX.lichMote(v.shx, v.shy - 3, 1);
      }
      if ((e.fl & FL.WHISPER) && Math.random() < 0.35) FX.lichMote(e.x, e.y, 2);
      if ((e.fl & FL.FEAR) && Math.random() < 0.3) FX.lichMote(e.x, e.y, 3);
      if ((e.fl & FL.FEAR) && !(v.pfl & FL.FEAR)) FX.dreadHit(e.x, e.y);
      if ((e.fl & FL.LINK) && !(v.pfl & FL.LINK)) FX.tetherHit(e.x, e.y);
      // 食腐者之王：身邊的亡魂浮現又消散、走過的地面枯萎；凋零的人不斷掉灰屑，剛被凋零（或又重了一級）的那一下一圈灰
      if (lcd.look.souls && PA.Requiem) PA.Requiem.ambient(e, v, t);
      if (e.fl & WITHER_FL) { var wl9 = ((e.fl & FL.WITHER1) ? 1 : 0) + ((e.fl & FL.WITHER2) ? 2 : 0); if (Math.random() < 0.12 + 0.1 * wl9) PA.Requiem.witherMote(e.x, e.y, wl9); }
      if ((e.fl & WITHER_FL) > (v.pfl & WITHER_FL)) PA.Requiem.witherHit(e.x, e.y);
      // V0.9.2（狼之時刻）：站著不動時菸頭偶爾冒出一縷煙；暗黑強襲連擊中身邊竄著紫色的電光；被震懾的人冒紫煙；熱身完畢的無敵期間全身金色的火星
      if (lcd.look.cig && lcd.look.tall) {
        if (!v.moving && !(e.fl & (FL.DOWN | FL.DASH | FL.GRAB | FL.STUN)) && e.act !== ACT.ASSAULT && t - v.swingT > 1.5 && t - v.hurtT > 1) {
          if (!v.smokeAt) v.smokeAt = t + 0.8 + Math.random() * 1.8;
          if (t >= v.smokeAt) {
            if (t - v.smokeAt > 0.6) v.smokeAt = t + 2.2 + Math.random() * 2.6;              // 一縷煙冒完了：等下一縷
            else if (t - (v.smokeT || 0) > 0.07) {
              v.smokeT = t;
              var sch = PA.Sprites.char(((e.cid || e.id) - 1) % 16, e.ch), sdir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, scp = sch.cig && sch.cig[sdir] ? sch.cig[sdir][0] : null;
              if (scp) FX.smokeWisp(Math.round(e.x) - sch.ax + scp[0] + 0.5, Math.round(e.y) - sch.ay + scp[1]);
            }
          }
        } else v.smokeAt = 0;
      }
      if (e.act === ACT.ASSAULT && Math.random() < 0.6) FX.shadowTrail(e.x + (Math.random() - 0.5) * 10, e.y, e.aim + Math.PI * Math.random() * 2);
      if ((e.fl & FL.MUTE) && Math.random() < 0.22) FX.mote(e.x, e.y - chestUp(e.id), 'wisp', Math.random() < 0.5 ? '#8a5cc8' : '#c9a8ff');
      if (v.rallyT && t - v.rallyT < (v.rallyDur || 1) && (e.fl & FL.INVULN)) { FX.rallyMote(e.x, e.y); if (Math.random() < 0.5) FX.rallyMote(e.x, e.y); }
      v.pfl = e.fl;
      // V0.7.1（吸血鬼）：猩紅之爪的爪子冒猩紅的血氣、飢餓狂暴全身冒黑紅的火、流血的人一直滴血
      if ((e.fl & FL.EMPOWER) && Math.random() < 0.4) FX.mote(e.x + Math.cos(e.aim) * 7, e.y + Math.sin(e.aim) * 7 - 2, 'ember', Math.random() < 0.7 ? '#ff2a3c' : '#ffd0d6');
      if ((e.fl & FL.FRENZY) && Math.random() < 0.55) FX.mote(e.x, e.y, 'ember', Math.random() < 0.5 ? '#ff1f3d' : '#14121c');
      if ((e.fl & FL.BLEED) && Math.random() < 0.3) FX.mote(e.x, e.y, 'drip', Math.random() < 0.5 ? '#c8102e' : '#8c1220');
      var cdv = shownAs(e).devour, hlv = hungerLvOf(e);
      if (cdv && (e.ps & 4) && t - v.chewT > 0.11) { v.chewT = t; FX.chew(e.x, e.y, e.aim); }          // 進食中：嘴邊的血和碎肉
      // 無止境的飢餓（V0.7.2）：第 1 級起身上偶爾冒黑紅的火星，等級越高冒得越多（第 4 級多一縷血霧）
      if (hlv && Math.random() < 0.05 + 0.07 * hlv) FX.hungerMote(e.x, e.y - 6 - (hlv >= 2 ? 3 : 0), hlv, 5 + hlv);
      if ((e.fl & FL.ONSLAUGHT) && t - v.stepT > (v.moving ? 0.03 : 0.07)) { v.stepT = t; FX.rushWind(e.x, e.y, e.aim, v.moving); if (v.moving) FX.rushWind(e.x, e.y, e.aim, true); }   // 超速進擊：盾前的氣流往後吹
      if (e.ps && !cdv && shownAs(e).passive && t - v.moteT > 0.07) {                   // 角色被動的增益、減益：身上持續冒的小粒子（腳下、頭上的圖案在 render.js）
        v.moteT = t; v.moteN++;
        if ((e.ps & 1) && v.moteN % 9 === 0) FX.mote(e.x, e.y + 3, 'ember', '#8c1220');       // 硬血術：暗紅的碎屑
        if ((e.ps & 2) && v.moteN % 7 === 0) FX.mote(e.x, e.y, 'wisp', '#ff6b7a');            // 飽腹感：紅色的熱氣
        if ((e.ps & 4) && v.moteN % 3 === 0) FX.mote(e.x, e.y, 'petal', v.moteN % 2 ? '#ff6b7a' : '#ffd0d6');   // 優雅的晚宴：花瓣
        if ((e.ps & 16) && v.moteN % 4 === 0) FX.mote(e.x, e.y, 'wisp', '#9aa3b8');           // 血渴：灰藍的虛汗
        if ((e.ps & 32) && v.moteN % 3 === 0) FX.mote(e.x, e.y, 'drip', '#b668e8');           // 迫切的飢餓：紫色的液體往下滴
        if (e.ps & 64) FX.mote(e.x, e.y, 'ember', v.moteN % 2 ? '#c8102e' : '#14121c');       // 劇烈的渴望：黑紅的火星不停往上竄
      }
    }
  }

  function updateCamera(dt, me) {
    var tx, ty, MAP = PA.MAP;
    if (!Net.joined) {                                    // 主畫面：鏡頭在地圖上慢慢巡航
      var tt = nowS() * 0.07;
      tx = MAP.PW / 2 + Math.cos(tt) * Math.max(0, MAP.PW / 2 - 300); ty = MAP.PH / 2 + Math.sin(tt * 1.7) * Math.max(0, MAP.PH / 2 - 180);
      if (MAP.tokyo) { var tb = MAP.tokyo.floors[0]; tx = tb.w / 2 + Math.cos(tt) * (tb.w / 2 - 300); ty = tb.h / 2 + Math.sin(tt * 1.7) * (tb.h / 2 - 180); }      // V0.60
      if (MAP.casino) { var cb = MAP.casino.floors[0].box; tx = cb.x + cb.w / 2 + Math.cos(tt) * (cb.w / 2 - 300); ty = cb.y + cb.h / 2 + Math.sin(tt * 1.7) * (cb.h / 2 - 180); }      // V0.56：樓層之間是空的，只在地面層巡航
    } else {
      if (isOut()) {                                       // Boss 模式（V0.10）復活次數用完：鏡頭跟著還站著的隊友
        for (var wi = 0; wi < state.ents.length; wi++) if (state.ents[wi].alive && !state.ents[wi].me && !isNpc(state.ents[wi].id)) { myLast.x = state.ents[wi].x; myLast.y = state.ents[wi].y; break; }
      }
      if (me && me.alive) { myLast.x = me.x; myLast.y = me.y; }
      var m = mouseView(), look = 0.28;
      if (me && me.alive && W[Net.weapon] && W[Net.weapon].sniper && Input.alt()) look = 0.8;            // 狙擊穩定瞄準：看得更遠
      if (me && me.alive && W[Net.weapon] && W[Net.weapon].tail) look = W[Net.weapon].tail.look || look;      // 巨尾（V0.19）：鏡頭多往落點靠
      if (me && me.alive && me.act === ACT.FOCUS) look = Math.max(look, 0.55);              // 瞄準眉心：鏡頭多往準心靠
      if (me && me.alive && (me.act === ACT.CHARGE_EXECUTE || me.act === ACT.AIR || me.act === ACT.LAND || me.act === ACT.CHAR_HOLD || hurlZoomed(me.act))) look = 0.18;   // 處刑：視野已經放大，鏡頭穩一點
      var hw = View.w / 2, hh = View.h / 2;
      var lx = Math.max(-hw, Math.min(hw, m.x - hw)), ly = Math.max(-hh, Math.min(hh, m.y - hh));
      if (!Input.enabled || !me || !me.alive) { lx = 0; ly = 0; }
      var dm = drama(), dc = dm ? dm.camera(me) : null;    // 劇本（V0.13）：鏡頭可以指定看哪裡；滑鼠帶動的視野小一點
      if (dm) look = dm.look();
      tx = myLast.x + lx * look; ty = myLast.y + ly * look;
      var he = DS && me ? DS.camera(dt, nowS(), lx, ly, hw, hh, camF.x, camF.y, Input.dirs ? Input.dirs() : 0) : null;      // V0.16：瞄準中視角離開身體，跟著滑鼠飛
      if (he) { tx = he.x; ty = he.y; }
      var lkc = ML && me && me.alive && me.act === ACT.LANCE && Input.enabled ? ML.camera(me, me.aim, hw, hh) : null;      // V0.66：舉槍瞄準——鏡頭往瞄準的方向偏，路徑才看得遠
      if (lkc) { tx = myLast.x + lkc.x; ty = myLast.y + lkc.y; }
      if (dc) { if (!dc.mine) { tx = dc.x; ty = dc.y; } if (dc.snap) camSnap = true; }
    }
    if (MAP.tokyo && MAP.floorOf(camF.x, camF.y) !== MAP.floorOf(tx, ty) && MAP.floorOf(tx, ty) >= 0) camSnap = true;
    if (camSnap) { camF.x = tx; camF.y = ty; camSnap = false; }
    else { var k = 1 - Math.exp(-(dc ? dc.k : (Net.joined ? 12 : 2)) * dt); camF.x += (tx - camF.x) * k; camF.y += (ty - camF.y) * k; }
    if (MAP.tokyo) { var tc = MAP.clampView(camF.x, camF.y, View.w / 2, View.h / 2); cam.x = Math.round(tc.x - View.w / 2) + FX.shakeX; cam.y = Math.round(tc.y - View.h / 2) + FX.shakeY; return; }      // V0.60：夾在自己這一層
    cam.x = Math.round(Math.max(0, Math.min(Math.max(0, MAP.PW - View.w), camF.x - View.w / 2))) + FX.shakeX;
    cam.y = Math.round(Math.max(0, Math.min(Math.max(0, MAP.PH - View.h), camF.y - View.h / 2))) + FX.shakeY;
  }

  // 腳邊可以互動的東西：補給箱（其他物品走過去就會撿；V0.7 起沒有地面武器）
  // 用觸控時畫面上有「補給」按鈕，提示就不寫「按 F」
  function findPrompt(me) {
    var best = 1e9, found = false, i, d2, MAP = PA.MAP, sups = MAP.supplies || [], key = Touch && Touch.active ? '' : '按 F ';
    state.nearItem = 0;
    if (PA.Casino && PA.Casino.on()) { var czp = PA.Casino.prompt(me, key); if (czp) return czp; }      // V0.56：通風口、跳下迴廊、包廂上鎖
    if (Net.me && Net.me.gq) { prompt.x = me.x; prompt.y = me.y + 34; prompt.text = key + '同意，讓 ' + nameOf(Net.me.gq[0]) + ' 把你擲出去（' + Math.ceil(Net.me.gq[1]) + '）'; prompt.color = '#f2c25a'; return prompt; }      // V0.45：伺服器也是先看這個
    if (PA.Trench && PA.Trench.on) { var twp = PA.Trench.prompt(me, key); if (twp) return twp; }      // V0.73：重機槍（伺服器也是先看這個）
    for (i = 0; i < sups.length; i++) {
      var sp = sups[i], ddx = sp.x - me.x, ddy = sp.y - me.y; d2 = ddx * ddx + ddy * ddy;
      if ((Net.supplies & (1 << i)) && d2 <= CFG.SUPPLY_RADIUS * CFG.SUPPLY_RADIUS && d2 < best) {
        best = d2; found = true; prompt.x = sp.x; prompt.y = sp.y; prompt.text = key + '補給'; prompt.color = '#8fffb0';
        if (MAP.trench && MAP.trench.rich.i === i) { prompt.text = key + '前線補給（生命 +' + MAP.trench.rich.heal + '、護甲 +' + MAP.trench.rich.armor + '）'; prompt.color = '#ffd65a'; }      // V0.73
      }
    }
    var cvp = !found && FN ? FN.covenant() : null;          // V0.33：被結盟的人可以剪斷盟約（旁邊有能用的補給箱時先用補給箱）
    if (cvp && cvp[1] === Net.myId && !(cvp[5] > 0)) { found = true; prompt.x = me.x; prompt.y = me.y + 30; prompt.text = key + '剪斷盟約'; prompt.color = '#f0cf72'; }
    return found ? prompt : null;
  }

  // ------------------------------------------------------------------ 主迴圈
  // 畫面迴圈。下一幀一定會排到（V0.9.6）：原本排在最後一行，這一幀中間只要丟出一次例外，迴圈就永遠停了、畫面整個卡死；
  // 現在出錯只壞掉這一幀（錯誤照樣丟出去，主控台看得到）
  function frame(ms) {
    var cap = Settings.data.fpsCap;
    try { if (PA.Pace.due(ms, cap)) { var a = performance.now(), gap = ms - lastT; frameBody(ms); pace(gap, performance.now() - a, cap); } } finally { window.requestAnimationFrame(frame); }
  }
  // 畫質選「自動」的時候（V0.75）：對戰中一直不順就降一級，順了再升回來。只改特效的量，規則和操作都不變
  var autoGfx = PA.Pace.Auto(!!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)), paced = false;
  function pace(gap, js, cap) {
    if (Settings.data.gfx !== 'auto' || !Net.joined || preparing || document.hidden) { if (paced) { paced = false; autoGfx.reset(); if (Settings.data.gfx === 'auto') Settings.data.quality = 2; HUD.gfxNow(); } return; }
    if (!paced) { paced = true; return; } var q = autoGfx.note(gap, js, cap); if (q !== Settings.data.quality) { Settings.data.quality = q; HUD.gfxNow(); }
  }
  function frameBody(ms) {
    var dt = Math.min(0.1, Math.max(0, (ms - lastT) / 1000)); lastT = ms;
    var t = nowS(), me = null;
    frames++; if (ms - fpsT >= 500) { fps = Math.round(frames * 1000 / (ms - fpsT)); frames = 0; fpsT = ms; }
    if (preparing) return;                                // V0.74：單機還在準備角色圖，對戰停著
    if (PA.Pick && PA.Pick.covers && !Net.joined) return;      // V0.55：選角畫面整個蓋住了，後面的地圖不用畫

    updateZoom(dt, t);
    if (Net.joined) {
      if (Net.match.state !== lastMatchState) {           // 回合狀態變了：結算時凍結操作，新回合開始時收起結算表
        if (lastMatchState === 2 && Net.match.state !== 2) HUD.end(false);
        lastMatchState = Net.match.state; syncInput();
      }
      if (inputWanted === holding()) syncInput();         // 按了「暫停」或「繼續」
      var mp = Net.myPos();
      if (Touch && Touch.active) Touch.aim(mp, cam, rect, vscale(), state.ents, Net.weapon);   // 觸控：把瞄準方向寫進 Input.mouse，下面照舊計算
      var m = mouseView();
      aimPt.x = m.x + cam.x; aimPt.y = m.y + cam.y;
      aim = Math.atan2(aimPt.y - mp.y, aimPt.x - mp.x);
      if (PA.Trench) { var twa = PA.Trench.aim(aim); PA.Trench.myAim = aim = twa; }      // V0.73：在重機槍上——準心夾在射界裡
      aimDist = Math.max(0, Math.min(2000, Math.round(Math.hypot(aimPt.x - mp.x, aimPt.y - mp.y))));   // 準心離自己多遠：全員——處刑！的落點用
      state.hurlFar = hurling(Net.myAct()) && atEdge(m); if (state.hurlFar) aimDist = 2000;      // V0.44：推到畫面邊緣 = 最遠距離（伺服器會夾回射程）
      if (DS) DS.aim(t, entOf(Net.myId), aimPt, (Input.mouse.left || !!(Touch && Touch.active && Touch.firing)) && !(OR && OR.open && !DS.drawing), Input.alt() || Input.mouse.right || !!(Touch && Touch.canceling), Input.enabled);      // V0.16：瞄準中準心在哪裡、法陣畫到哪了
      acc += dt;
      var n = 0;
      while (acc >= CFG.DT && n < 4) { Net.step(Input.sample(), aim, aimDist, DS ? DS.way : undefined); acc -= CFG.DT; n++; }
      if (acc > CFG.DT * 4) acc = 0;                      // 分頁被切到背景再回來：不補跑
      Net.decayError(dt);
      state.ents = seen(Net.entities(aim)); if (ML) ML.place(state.ents, t, V); if (BW) BW.place(state.ents, t, V); holdEnts(dt, t);    // 命中停頓：畫面上的人物定格一瞬間（輸入、預測、快照照常）
      me = entOf(Net.myId);
    } else { state.ents = EMPTY; lastMatchState = -1; }

    updateVis(dt, t);
    if (state.spears.length) updateSpears(dt, t);
    FX.update(dt, state.ents);
    if (GD) GD.update(dt, t, state.ents);                 // 黑金的特效（V0.9.5）
    if (LV) LV.update(FX.stopped ? 0 : dt, t);            // 巨尾、踹（V0.19）
    if (PA.Ctf) PA.Ctf.update(dt);                         // 奪旗（V0.69）：兩面旗的狀態
    if (PA.Clash) PA.Clash.update(dt);                     // 團隊擊倒賽（V0.41）：比分
    if (HZ) HZ.update(dt, t);                             // 偷禮物（V0.22）：光點、比分、背袋
    if (CM) CM.update(dt, t, me && me.alive ? me : null, cam, state.ents);      // 隊友的話、小地圖（V0.35）
    if (OR) OR.update(dt, t);                             // 標記、輪盤、隊長（V0.42）
    if (TH) TH.update(t);                                 // 思維顯示（V0.35，單機加 &test）
    if (YU) YU.update(dt, t, me);                         // 聖誕魔人的特效、驚魂夜、煙囪選單（V0.21）
    if (FN) FN.update(dt, t);                             // 福爾圖娜的特效（V0.33）
    if (CO) CO.update(FX.stopped ? 0 : dt, t);            // 歌利亞的特效（V0.45）
    if (PA.Ruin) PA.Ruin.update(FX.stopped ? 0 : dt, t);  // 第 4 級的毀滅之戟（V0.61）
    if (PA.Trench) PA.Trench.update(FX.stopped ? 0 : dt, t);      // 戰壕（V0.73）
    if (PA.Tokyo) PA.Tokyo.update(FX.stopped ? 0 : dt, t, me, state.ents);      // 東京（V0.60）
    if (PA.OperaHouse) PA.OperaHouse.update(FX.stopped ? 0 : dt, t);      // 歌劇院的水晶燈（V0.54）
    if (PA.Casino) PA.Casino.update(dt, t, me);           // 賭場的門、小地圖、大地圖（V0.56）
    if (WY) WY.update(FX.stopped ? 0 : dt, t, state.ents);            // 林德蠕龍的特效（V0.63）
    if (BL) BL.update(FX.stopped ? 0 : dt, t, state.ents);            // 快樂玫瑰的特效（V0.62）
    if (DC) DC.update(FX.stopped ? 0 : dt, t, state.ents);            // 傷害控制的特效（V0.71）
    if (QN) QN.update(FX.stopped ? 0 : dt, t, state.ents);            // 如意的特效（V0.68）
    if (BW) BW.update(FX.stopped ? 0 : dt, t, state.ents);            // 禁軍的特效（V0.67）
    if (ML) ML.update(FX.stopped ? 0 : dt, t, state.ents);            // 月面騎士的特效、飛行中的長槍（V0.66）
    if (KN) KN.update(FX.stopped ? 0 : dt, t, state.ents);            // 獵犬的特效、飛彈、鎖定的聲音（V0.64）
    if (EL) EL.update(FX.stopped ? 0 : dt, t, state.ents);            // 女妖的特效（V0.51）
    if (EN) EN.update(dt, t);                             // 樂團指揮的特效、樂曲（V0.47）
    if (MQ) MQ.update(FX.stopped ? 0 : dt, t);            // 魅影的特效（V0.43）
    if (LT) LT.update(dt, t);                             // 神父的特效、系統視窗（V0.36）
    if (KG) KG.update(dt, t, me);                         // 巫女的特效、畫面染紅、聲音變小（V0.27）
    if (GS) GS.update(dt);                                // 皮行者的特效（V0.17）
    if (WH) WH.update(dt);                                // 幽藍的特效（V0.11）
    if (AL) AL.update(dt, t, state.ents);                 // 粉紅、暗金、猩紅、墨綠的特效（V0.12）
    if (DS) DS.update(dt, t, state.ents);                 // 法陣、魔彈、藍黑色的火（V0.16）
    if (ST) ST.update(dt, t, me, state.ents, cam);        // 劇本（V0.13）：面板、台詞、雪和燈火；大廳選了劇本時的背景也在這裡
    if (hitMark > 0) hitMark -= dt;
    for (var i = state.corpseN - 1; i >= 0; i--) if (t - corpses[i].t > 8) {      // 過期的屍體：跟最後一具交換後縮短
      var c = corpses[i]; state.corpseN--; corpses[i] = corpses[state.corpseN]; corpses[state.corpseN] = c;
    }
    if (PA.Casino && PA.Casino.state.snap) { PA.Casino.state.snap = false; camSnap = true; }      // V0.56：到了另一層樓，鏡頭直接跳過去
    updateCamera(dt, me);
    FX.view(cam);
    var ear = drama() ? ST.ear() : me;
    if (DS && DS.aiming) ear = null;                      // V0.16：瞄準中耳朵跟著視角
    if (ear) Audio.setEar(ear.x, ear.y); else Audio.setEar(cam.x + View.w / 2, cam.y + View.h / 2);

    state.now = t; state.supplies = Net.joined ? Net.supplies : 0x7fffffff; state.me = Net.joined ? Net.me : null;
    state.items = Net.joined ? (Net.items || EMPTY) : EMPTY;
    state.smokes = Net.joined ? (Net.smokes || EMPTY) : EMPTY; state.smokeNow = t;
    state.fogs = Net.joined ? (Net.fogs || EMPTY) : EMPTY; state.fogNow = t;
    state.frosts = Net.joined ? (Net.frosts || EMPTY) : EMPTY; state.frostNow = t;
    state.mists = Net.joined ? (Net.mists || EMPTY) : EMPTY; state.mistNow = t;
    state.stains = Net.joined ? (Net.stains || EMPTY) : EMPTY; state.stainNow = t;          // 地上的血跡（V0.9.4）
    // V0.8（巫妖）：留在場上的法術、靈線；每一幀讓它們冒粒子。自己被「古老的窸窣」罩住時畫面暗下來（淡入淡出）
    state.zones = Net.joined ? (Net.zones || EMPTY) : EMPTY; state.zoneNow = t; state.links = Net.joined ? (Net.links || EMPTY) : EMPTY;
    if (state.zones.length && !document.hidden) for (var zi = 0; zi < state.zones.length; zi++) FX.zoneFx(state.zones[zi], t);
    var dmm = Net.joined && Net.me && me && me.alive ? Net.me.dm : null;
    if (dmm && dmm[0] > 0) { dimSight = dmm[1] || 80; dimK = Math.min(1, dimK + dt * 5, dmm[0] / 0.5); } else dimK = Math.max(0, dimK - dt * 3);
    if (dimK > 0.01 && me) { dimO.x = me.x; dimO.y = me.y; dimO.sight = dimSight; dimO.k = dimK; state.dim = dimO; } else state.dim = null;
    state.grenades = (Net.joined && Net.grenades && Net.grenades.length) ? Net.grenadeList() : EMPTY;
    if (me && me.alive) { peek.x = me.x; peek.y = me.y; state.peek = peek; } else state.peek = null;
    state.selfEnt = me && me.alive ? me : null;           // V0.21：聖誕驚魂夜的視野以自己為中心
    state.aimPt = (me && me.alive && Input.enabled) ? aimPt : null;
    state.tailAim = LV && state.aimPt && LV.holds(Net.weapon) && !drama() && !(me.fl & (FL.DOWN | FL.GRAB)) && (!(Touch && Touch.active) || Touch.tailing) ? me : null;      // V0.19：拿著巨尾時畫範圍圈（觸控是按住攻擊鈕的時候）
    Render.draw(state);
    var z = FX.zoom;
    canvas.style.transform = z !== 1 ? 'scale(' + z.toFixed(3) + ')' : '';

    // 覆蓋層
    var spread = 0, showCross = Net.joined && Input.enabled && me && me.alive, pr = null, pr0 = null;
    state.nearItem = 0;
    if (me && me.alive) {
      pr = drama() ? ST.prompt() : ((me.fl & (FL.DOWN | FL.GRAB | FL.DASH)) || me.act === ACT.AIR || me.act === ACT.BAT || me.act === ACT.TOSSED) ? null : findPrompt(me);
      var wp = W[Net.weapon];
      if (wp && wp.type === 'gun') {
        var steady = (wp.sniper && Input.alt()) || me.act === ACT.FOCUS, vme = vis[me.id];
        spread = wp.spread + ((vme && vme.moving && !steady) ? wp.moveSpread * ((me.fl & FL.SPRINT) ? 2 : 1) : 0);
      }
    }
    if (showCross) { mouseO.x = (Input.mouse.x - rect.x) * dpr; mouseO.y = (Input.mouse.y - rect.y) * dpr; }
    state.bo = Net.joined ? Net.bo : null;
    if (state.bo && state.bo[0] === 1 && bossPrep !== state.bo[3] && PA.Sprites.prep(state.bo[3])) bossPrep = state.bo[3];      // Boss 倒數中：先把牠的角色圖分格畫好（V0.10）
    ovl.og = og; ovl.w = overlay.width; ovl.h = overlay.height; ovl.k = vscale() * dpr; ovl.showNames = Settings.data.showNames;
    if (drama()) { pr0 = pr; pr = null; ovl.showNames = false; if (!ST.armed()) showCross = false; }      // 劇本：提示、名牌、準心自己畫（拿著武器才有平常的準心）
    ovl.mouse = showCross ? mouseO : null; ovl.spread = spread; ovl.hitMark = hitMark; ovl.killMark = killMark; ovl.critMark = critMark; ovl.prompt = pr;
    Render.drawOverlay(state, ovl);
    if (Touch && Touch.active && Net.joined && me && me.alive) Touch.drawOverlay(og, vscale() * dpr, cam, Net.myPos());   // 投擲落點

    // HUD
    if (Net.joined && Net.mine && Net.me) {
      var r = Net.roster[Net.myId], mm = Net.me, alive = !!(Net.mine[6] & FL.ALIVE), h = hudS;
      h.hp = Net.mine[4]; h.alive = alive; h.st = Net.myStamina(); h.ex = Net.myExhausted(); h.ar = mm.ar || 0;
      h.w = Net.weapon; h.mag = mm.m; h.res = mm.r; h.rl = mm.rl;
      h.act = Net.myAct();                                                                  // 正在做的動作（V0.9.4：技能格要分辨蓄力中還是施放中）
      h.maxHp = mm.mh || Net.eq.maxHp || CFG.MAX_HP; h.stMax = Net.eq.stMax || CFG.STAMINA_MAX;      // 生命與體力上限看角色（有被動的角色：伺服器直接給現在的上限）
      h.fc = mm.fc !== undefined ? mm.fc : (mm.vf ? mm.vf[5] : (mm.car ? mm.car[6] : (mm.hop ? (mm.hop[0] > 0 ? 0 : mm.hop[2]) : -1)));                                              // 角色的飛行：冷卻秒數（-1 = 沒有）
      h.bl = mm.bl || 0; h.bh = mm.bh || 0; h.ps = Net.mine[8] || 0;                        // 角色被動：層數、幾秒沒造成傷害、目前的增益與減益
      h.dk = mm.dk || 0;                                                                    // 食人巫術：這一條命殺了幾個人
      h.char = Net.char; h.cf = mm.cf || (Net.myAct() === ACT.CHAR_HOLD ? 1 : 0); h.cfs = mm.cfs === undefined ? -1 : mm.cfs;   // 角色技能：效果剩餘秒數、是哪一格
      h.cfu = mm.cfu === undefined ? -1 : mm.cfu;                                           //           那個技能的 uid
      h.em = mm.em || 0; h.emu = mm.emu === undefined ? -1 : mm.emu; h.fz = mm.fz || 0; h.fzu = mm.fzu === undefined ? -1 : mm.fzu;   // 強化武器、飢餓狂暴還剩幾秒（V0.7.1）
      h.od = mm.od || 0; h.odu = mm.odu === undefined ? -1 : mm.odu;                       // 超速進擊還剩幾秒（V0.7.2）
      // V0.8（巫妖）：vc 附屬技能（V）的冷卻（-1 = 沒有）、gi 現在是第幾套技能組、sr 陰影幾秒後重新凝聚（0 = 在）、shp 陰影還剩多少生命、fe 自己混亂還剩幾秒
      h.vc = mm.vc === undefined ? -1 : mm.vc; h.gi = Net.setNow(); h.sr = mm.sr || 0; h.shp = mm.sh || 0; h.fe = mm.fe || 0;
      h.wt = mm.wt || null;                               // 身上的凋零（V0.9.1）：[層數, 剩幾秒, 傷害降幾 %, 移速降幾 %]
      // V0.9.2（狼之時刻）：被震懾（恐嚇）跟混亂一樣讓技能格變灰；dg 還可以再衝一次 [技能的 uid, 還剩幾秒, 還能衝幾次]；ry 熱身完畢還剩幾次（-1 = 沒有）、wu 它的無敵還剩幾秒
      h.fe = Math.max(h.fe, mm.mu || 0); h.dg = mm.dg || null; h.ry = mm.ry === undefined ? -1 : mm.ry; h.wu = mm.wu || 0;
      // V0.9.4（血宴君王這一類）：ov 溢血護盾（-1 = 沒有這個被動）、hv 血稅幾層（-1 = 沒有）、fu 暴君的脈搏 [幾層, 還剩幾秒]、
      //   ud 不墜王座 [狀態還剩幾秒, 冷卻還剩幾秒]、tl 自己是誰的眷屬、pn 被釘住還剩幾秒
      h.ov = mm.ov === undefined ? -1 : mm.ov; h.hv = mm.hv === undefined ? -1 : mm.hv; h.fu = mm.fu || null; h.ud = mm.ud || null;
      h.tl = mm.tl || 0; h.tlName = mm.tl ? nameOf(mm.tl) : ''; h.pn = mm.pn || 0;
      // V0.9.5（品牌經理）：gd 保存神域幾層（-1 = 沒有這個被動）、ob 漆黑之神的加護幾層（-1 = 沒有）、nd 自己被釘住還剩幾秒（技能格跟混亂一樣變灰）
      h.gd = mm.gd === undefined ? -1 : mm.gd; h.ob = mm.ob === undefined ? -1 : mm.ob; h.nd = mm.nd || 0; h.fe = Math.max(h.fe, h.nd);
      // V0.10.1：pv [「保存」幾層, 下一次還要幾秒]（null = 沒有這個被動）、vw 誓約還剩幾秒（生效中混亂、震懾都不會讓技能格變灰）、
      //          ls [被動「保存神域的宣告」還剩幾次, 生命還鎖幾秒]、nk 自己身上的釘的標記還剩幾秒
      h.pv = mm.pv || null; h.vw = mm.vw || 0; h.ls = mm.ls || null; h.nk = mm.nk || 0; if (h.vw > 0) h.fe = 0;
      // V0.8.1（吸血鬼）：uc 終結技（R）的冷卻（-1 = 沒有）、hb / hbm 硬血甲冑還剩多少、上限（0 = 沒有）
      h.uc = mm.uc === undefined ? -1 : mm.uc; h.hb = mm.hb || 0; h.hbm = mm.hbm || 0;
      h.mt = mm.mt || null; h.gk = mm.gk || 0;                                             // V0.11（杜拉罕）：騎乘 [還剩幾秒, 冷卻]、自己被破防還剩幾秒
      // V0.12（魅魔這一類）：cv [第幾階, 用主動技能擊殺幾人, 離下一階還差幾人]（null = 沒有這個被動）、cz [被魅惑還剩幾秒, 誰]、aj 卑賤之物還剩幾秒、bw 俯首還剩幾秒、
      //   ed 被奪取還剩幾秒、eb [奪取的加成還剩幾秒, 加成 %]、hz 香霧還剩幾秒、ds 自己身上的慾望幾層、lx 自己的狀態位元。被魅惑的期間技能格跟混亂一樣變灰
      h.cv = mm.cv || null; h.cz = mm.cz || null; h.aj = mm.aj || 0; h.bw = mm.bw || 0; h.ed = mm.ed || 0; h.eb = mm.eb || null; h.hz = mm.hz || 0; h.ds = mm.ds || 0; h.lx = Net.sx[Net.myId] || 0;
      if (h.cz && h.cz[0] > 0) h.fe = Math.max(h.fe, h.cz[0]);
      // V0.16（魔彈射手）：pt 契約 [狀態, 射了幾發, 愛人的編號]（null = 沒有）、hr 下一發魔彈還要幾秒、lf 自己是別人的愛人 [他射了幾發, 一共幾發]、hf 自己身上的火還剩幾秒
      h.pt = mm.pt || null; h.ptName = mm.pt && mm.pt[2] ? nameOf(mm.pt[2]) : ''; h.hr = mm.hr || 0; h.lf = mm.lf || null; h.hf = mm.hf || 0;
      // V0.17（皮行者）：wr 皮 [狀態（0 沒有、1 收著、2 穿著、3 正在穿）, 還剩幾秒, 角色編號, 名字, 冷卻]（null = 沒有這個被動）、fl 自己的恐懼還剩幾秒
      h.wr = mm.wr || null; h.fl = mm.fl || 0; h.fe = Math.max(h.fe, h.fl);
      h.arm = mm.arm || null;                             // V0.19：巨獸鱗片 [自己長得回來的上限, 最多能到多少]（null = 沒有這個被動）
      // V0.21（聖誕魔人）：yu 禮物 [幾個, 拆到還剩幾秒]（null = 沒有這個被動）、yl 自己身上的 [驚惶, 新雪橇, 空盒子, 彩燈, 煤炭 還剩幾秒, 玩具劍的倍率]、stk 自己有幾座煙囪
      h.yu = mm.yu || null; h.yl = mm.yl || null; h.stk = YU ? YU.myStacks().length : 0;
      // V0.27（巫女）：of 供奉幾層（undefined = 沒有這個被動）、mm [神樂, 無我, 被絲線束縛, 荒魂的火, 切換中 還剩幾秒]
      h.go = CO ? CO.hudOf(mm) : null;                    // V0.45（歌利亞）：請求、勇士歌利亞還剩幾秒、有沒有隊友（格式在 colossus.js 的 hudOf）
      h.wyrm = WY ? WY.hudOf(mm, t) : null;               // V0.63（林德蠕龍）：龍鱗、中毒、踩在毒液上（格式在 wyrmfx.js 的 hudOf）
      h.realm = RM ? RM.hudOf(mm) : null;                 // V0.65（利刃）：非線性移動剩幾次；身上的國度效果、幾行算式（格式在 realm.js 的 hudOf）
      h.kennel = KN ? KN.hudOf(mm) : null;                // V0.64（獵犬）：全速、煙霧彈、鎖定、飛彈裝填、後門、乘客；坐在車上、被鎖定、被標定（格式在 kennel.js 的 hudOf）
      h.dc = DC ? DC.hudOf(mm) : null;                    // V0.71（傷害控制）：施放醫療包的進度、身上的持續回復（格式在 minilove.js 的 hudOf）
      h.qin = QN ? QN.hudOf(mm) : null;                   // V0.68（如意）：寶珠、高山流水、正面狀態、全隊的寶珠（格式在 qin.js 的 hudOf）
      h.imp = BW ? BW.hudOf(mm) : null;                   // V0.67（禁軍）：牢不可破、暴怒還剩幾秒、蓄力了多久（格式在 bulwark.js 的 hudOf）
      h.lunar = ML ? ML.hudOf(mm) : null;                 // V0.66（月面騎士）：光澤、混濁、舉盾中、瞄準了多久、連擊中（格式在 moonlit.js 的 hudOf）
      h.bloom = BL ? BL.hudOf(mm) : null;                 // V0.62（快樂玫瑰）：身上的快感、狂喜與戒斷、定身；自己是快樂玫瑰：幾個人滿層了（格式在 bloom.js 的 hudOf）
      h.elegy = EL ? EL.hudOf(mm) : null;                 // V0.51（女妖）：淚水、下一發、身上的蝴蝶、不能回復（格式在 elegy.js 的 hudOf）
      h.mae = EN ? EN.hudOf(mm) : null;                   // V0.47（樂團指揮）：指揮台、完整演出、建議；我方敵方的樂章（格式在 ensemble.js 的 hudOf）
      h.masq = MQ ? MQ.hudOf(mm) : null;                  // V0.43（魅影）：下一把、九格、面具、加護（格式在 masque.js 的 hudOf）
      h.fate = FN ? FN.hudOf(mm) : null;                  // V0.33（福爾圖娜）：輪盤、盟約、連結、獎勵（格式在 destiny.js 的 hudOf）
      h.of = mm.of; h.mm = mm.mm || null; h.bdSlow = !!(h.mm && h.mm[2] > 0 && mm.cm > 0); if (h.mm && h.mm[2] > 0 && !h.bdSlow) h.fe = Math.max(h.fe, h.mm[2]);      // 被絲線束縛：技能格變灰
      h.hxAim = !!DS && DS.aiming; h.hxDraw = !!DS && DS.drawing;
      h.skills = Net.skillsNow(); h.cds = Net.cdsNow(); h.ch = mm.ch; h.sk = mm.sk; h.ss = mm.ss === undefined ? -1 : mm.ss; h.fo = mm.fo || 0; h.th = mm.th || null; h.fb = mm.fb || 0; h.cb = mm.cb || 0;
      h.slots = slotList(); h.mode = Net.mode; h.mapName = PA.MAP.name; h.mstate = Net.match.state; h.left = Net.match.left; h.round = Net.match.round;
      h.bo = Net.bo;                                                                        // Boss 模式（V0.10）
      h.zw = Net.zw;                                                                        // 喪屍模式（V0.9）的波次
      h.kills = r ? r.kills : 0; h.deaths = r ? r.deaths : 0; h.room = Net.room; h.ping = Net.ping; h.fps = fps;
      h.players = playerCount; h.max = Net.maxPlayers; h.dt = dt;
      HUD.update(h);
      if (Touch && Touch.active) Touch.hud(h, pr || pr0);
      if (!alive && Net.match.state !== 2) HUD.deathCount(mm.ra, isOut());
    }
  }

  // full = true：連玩家的動畫狀態與名字快取都清掉（進出房間時）
  function resetWorld(full) {
    var k;
    if (full) { for (k in vis) delete vis[k]; nameCache = {}; }
    else for (k in vis) { vis[k].has = false; vis[k].downBy = 0; vis[k].grabTarget = 0; }
    state.corpseN = 0; lastNum = {}; FX.reset(); if (PA.Ctf) PA.Ctf.reset(); if (GD) GD.reset(); if (WH) WH.reset(); if (AL) AL.reset(); if (DS) DS.reset(); if (GS) GS.reset(); if (LV) LV.reset(); if (YU) YU.reset(); if (KG) KG.reset(); if (FN) FN.reset(); if (HZ) HZ.reset(); if (PA.Clash) PA.Clash.reset(); if (CM) CM.reset(); if (OR) OR.reset(); fakes.length = 0; if (PA.BossView) PA.BossView.reset(); if (PA.Huh) PA.Huh.reset(); camSnap = true; acc = 0; hitMark = 0; zoomHold = 0;
    if (PA.Ruin) PA.Ruin.reset();
    if (PA.Tokyo) PA.Tokyo.reset();                      // V0.60
    if (PA.Trench) PA.Trench.reset();                    // V0.73
    if (PA.OperaHouse) PA.OperaHouse.reset();            // V0.54
    if (PA.Casino && full) PA.Casino.reset();            // V0.56
    if (WY) WY.reset();                                  // V0.63
    if (BL) BL.reset();                                  // V0.62
    if (DC) DC.reset();                                  // V0.71
    if (QN) QN.reset();                                  // V0.68
    if (BW) BW.reset();                                  // V0.67
    if (ML) ML.reset();                                  // V0.66
    if (KN) KN.reset();                                  // V0.64
    if (RM) RM.reset();                                  // V0.65
    if (EL) EL.reset();                                  // V0.51
    if (EN) EN.reset();                                  // V0.47
    if (MQ) MQ.reset();                                  // V0.43
    if (CO) CO.reset();                                  // V0.45
    if (LT) LT.reset();                                   // V0.36
    state.ents = EMPTY; state.spears.length = 0; spearOf = {};
    dimK = 0; state.dim = null;
  }

  // 在大廳先算好的角色圖：算一個，沒有了回傳 false
  /*
   * 進場前把會出現的角色圖準備好（V0.74）：自己的、那間房裡每個人的。都在背景執行緒算（sprites.js 的 ready），等的時候畫面不會停，按鈕上寫現在第幾張。
   * 單機的電腦對手是進場那一刻才抽的：先進場、把對戰停住，準備好了才開始。preparing = 還在準備，戰場先不畫
   */
  var preparing = false;
  // 這一場要用的程式（用到才載，public/js/packs.js）：模式的、角色的
  function packsFor(mode, chars) { var K = PA.Packs, o = K ? K.ofMode(mode) : []; if (K) chars.forEach(function (i) { o = o.concat(K.ofChar(i)); }); return o; }
  function withPacks(mode, chars, next) { if (!PA.Packs) { next(true); return; } PA.Packs.ready(packsFor(mode, chars), next, function (n, all) { HUD.preparing('下載中 ' + (n + 1 > all ? all : n + 1) + '／' + all); }); }
  // 對戰中才出現的角色：程式還沒載好就先不畫這個人（人剛進場、還在無敵，通常不到半秒）
  function seen(ents) {
    var K = PA.Packs, i, out = null; if (!K || !K.split) return ents;
    for (i = 0; i < ents.length; i++) if (!K.hasChar(ents[i].ch || 0)) { K.ready(K.ofChar(ents[i].ch), function () {}); if (!out) out = ents.slice(0, i); } else if (out) out.push(ents[i]);
    return out || ents;
  }
  function officials() { return PA.CHARACTERS.visible(false).map(function (c) { return c.idx; }); }
  function prepNote(n, all) { HUD.preparing('準備角色圖 ' + (n + 1 > all ? all : n + 1) + '／' + all); }
  // 回傳 next(false) = 有東西一直載不下來
  function prepare(sel, next) {
    var own = PA.CHARACTERS.get((sel.loadout && sel.loadout.c) || PA.CHARACTERS.defaultId).idx, S = PA.Sprites;
    function go(list) { S.want(own, 0, true); withPacks(sel.mode, list, function (ok) { if (!ok) { next(false); return; } S.ready(list, function () { next(true); }, prepNote); }); }
    if (!PA.Atlas || S.warm() !== true) { go([own].concat(officials())); return; }      // 沒有背景執行緒：對戰中不能再慢慢算，先全部算好
    if (PA.SOLO || (PA.MODES.get(sel.mode) || {}).story) { go([own]); return; }
    Net.cast(sel, function (r) { go([own].concat(r && r.ok && !r.all ? r.cast : officials())); });
  }
  function goMenu(msg) {
    Input.setEnabled(false); inputWanted = false; lastMatchState = -1;
    if (Touch) Touch.leaveGame();
    resetWorld(true);
    HUD.net(false); HUD.end(false);
    if (ST) ST.leave();
    if (PA.Pick) PA.Pick.close();
    HUD.showMenu(msg || '');
    if (PA.Lobby && PA.Lobby.show) PA.Lobby.show();
  }

  // ------------------------------------------------------------------ 設定裡的「擁有者模式」：輸入擁有者代碼，伺服器說對了就開放測試用角色
  function ownerUi() {
    var inp = document.getElementById('owner-code'), ok = document.getElementById('owner-apply'), clr = document.getElementById('owner-clear'), msg = document.getElementById('owner-msg');
    if (!inp || !ok || !clr || !msg) return;
    function say(text, cls) { msg.textContent = text; msg.className = 'owner-msg' + (cls ? ' ' + cls : ''); }
    function show(tried) {
      var c = Net.caps, has = !!Net.ownerCode;
      if (Net.testChars) say(c && c.all ? '這台伺服器對所有人開放測試用角色。' : '擁有者模式已開啟：到「配置」分頁可以選測試用角色。' + (Net.joined ? '（下一次加入戰場才會生效）' : ''), 'on');
      else if (!c) say(has ? '已記住代碼，連上伺服器後會自動檢查。' : '', '');
      else if (c.locked) say('猜錯太多次，請 10 分鐘後再試。', 'bad');
      else if (!c.codeSet) say(has || tried ? '這台伺服器沒有設定擁有者代碼（主機的環境變數 PA_OWNER_CODE）。' : '', has || tried ? 'bad' : '');
      else if (has) say('代碼不正確。', 'bad');
      else say('', '');
    }
    function apply() {
      var v = inp.value.trim();
      if (!v) { say('請先輸入代碼。', 'bad'); return; }
      say('檢查中…', '');
      Net.setOwnerCode(v, function (res) { inp.value = ''; if (!res || !res.ok) say((res && res.error) || '伺服器沒有回應', 'bad'); else show(true); });
    }
    ok.addEventListener('click', apply);
    inp.addEventListener('keydown', function (e) { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); apply(); } });
    inp.addEventListener('keyup', function (e) { e.stopPropagation(); });
    clr.addEventListener('click', function () { inp.value = ''; Net.setOwnerCode('', function () { say('已清除這個瀏覽器記住的代碼。', ''); }); });
    Net.on('owner', function () { show(false); });
  }

  // ------------------------------------------------------------------ 啟動
  function boot() {
    if (PA.Requiem) PA.Requiem.posOf = posOf;             // 魂絲追著食腐者之王飛（他邊走邊吸也追得到）
    canvas = document.getElementById('game'); overlay = document.getElementById('overlay');
    vignette = document.getElementById('vignette'); hurtEl = document.getElementById('hurt'); flashEl = document.getElementById('flash');
    og = overlay.getContext('2d');
    PA.Sprites.init();
    Render.init(canvas);
    HUD.init();
    if (Touch) Touch.init();
    if (PA.Lobby && PA.Lobby.init) PA.Lobby.init();
    if (PA.Pick) PA.Pick.init();
    PA.Residue.warm();
    // 正式角色（電腦對手也會選）的圖集一開始就交給背景執行緒算（V0.74 起全部都是；以前 48×48 的那些是在大廳裡一張一張算，按了進場還要停下來把剩下的算完）。自己選的排第一個。
    // 沒有背景執行緒就趁在大廳閒著的時候一點一點算；選角畫面正在換角色的時候先讓開
    setTimeout(function warm(first) {
      var list = null; if (first === 1) { var mine = PA.Lobby && PA.Lobby.current ? PA.Lobby.current().c : ''; list = PA.CHARACTERS.visible(false); list = list.filter(function (c) { return c.id === mine; }).concat(list.filter(function (c) { return c.id !== mine; })); }
      if (first !== 1 && PA.Pick && PA.Pick.busy) { setTimeout(warm, 300); return; }
      try { if (!PA.Sprites.warm(list)) setTimeout(warm, 30); } catch (e) { /* 等要用的時候再算 */ }
    }, 60, 1);
    Input.attach(document.getElementById('stage'));
    resize();
    window.addEventListener('resize', resize);
    Settings.on(function (key) { if (key === 'pixelPerfect') resize(); if (key === 'blood' && !Settings.data.blood) FX.reset(); });

    // 數字鍵 = 武器欄的第幾格；滾輪 = 在武器欄裡往前往後換
    // 還沒解鎖的武器（V0.8.1 硬血長矛）：數字鍵按下去提示要哪一項增益，滾輪和觸控的換武器鈕直接跳過
    function lockedTip(wi) {
      var ch = Net.char, t = ch && ch.locks && ch.passive && W[wi] ? ch.passive.buffs[ch.locks[W[wi].id]] : null;
      HUD.toast(W[wi].name + '：' + (t ? '「' + t.name + '」（' + t.at + ' 層）之後才能用' : '還不能用'), '#aab4c4');
      Audio.play('dry');
    }
    Input.on('weapon', function (i) {
      if (PA.Casino && PA.Casino.liftKey(i)) return;    // V0.56：站在電梯裡的時候，數字鍵是選樓層
      if (YU && YU.menuKey(i)) return;                  // V0.21：煙囪選單開著的時候，1、2、3 是選煙囪
      if (drama()) { ST.number(i); return; }            // 劇本（V0.13）：數字鍵 = 選一個
      var l = slotList();
      if (i >= l.length) return;
      if (!Net.weaponOpen(l[i])) { if (l[i] !== Net.weapon) lockedTip(l[i]); return; }
      if (Net.switchWeapon(l[i])) Audio.play('swap');
    });
    Input.on('wheel', function (n) { return !!DS && !drama() && Net.joined && DS.turn(n, nowS()); });      // V0.27.1：魔彈射手瞄準中，滾輪是轉法陣，不換武器
    Input.on('cycle', function (d) {
      var l = slotList().filter(function (wi) { return Net.weaponOpen(wi); }), pos = l.indexOf(Net.weapon);
      if (!l.length) return;
      if (Net.switchWeapon(l[((pos < 0 ? 0 : pos + d) % l.length + l.length) % l.length])) Audio.play('swap');
    });
    Input.on('reload', function () { Net.reload(); });
    Input.on('use', function () { if (drama()) ST.use(); else Net.use(); });
    Input.on('next', function () { if (drama()) ST.next(); });              // 劇本（V0.14）：空白鍵、Enter、點畫面 = 往下
    Input.on('click', function () { if (drama()) ST.click(); });
    Input.on('board', function (on) { if (drama()) ST.board(on); else HUD.bigBoard(on && Net.joined && Net.match.state !== 2); });
    Input.on('aux', function () { if (YU && !drama() && Net.joined && Net.char && Net.char.aux && Net.char.aux.kind === 'flue') YU.openMenu(entOf(Net.myId), HUD); });      // V0.21：V 叫出煙囪選單
    Input.on('member', function () { if (PA.Pit && PA.Casino && PA.Casino.playing()) PA.Pit.card(); });      // V0.56：N 鍵，賭場的會員卡
    Input.on('tinker', function () { if (PA.Nook && PA.Casino && PA.Casino.playing()) PA.Nook.tinker(); });      // V0.58：H 鍵
    Input.on('map', function () { if (PA.Casino && PA.Casino.playing()) PA.Casino.toggle(); });      // V0.56：M 鍵，賭場的大地圖
    Input.on('menu', function () { if (PA.Casino && PA.Casino.close()) return; if (YU && YU.menu) { YU.closeMenu(); return; } if (drama()) ST.back(); else HUD.toggleSettings(); });

    HUD.on('settings', function (on) { syncInput(); if (Touch) Touch.settings(on); if (OR) OR.settings(on); });
    HUD.on('join', function (name) {
      if (Touch) Touch.enterGame();                   // 手機：全螢幕＋鎖橫向（要在按下按鈕的當下呼叫）
      // 先登入（帶著這個瀏覽器的身分；第一次會建立玩家資料），再帶著大廳選的模式、地圖、配置加入
      var sel = (PA.Lobby && PA.Lobby.selection) ? PA.Lobby.selection() : {};
      setTimeout(function () { prepare(sel, function (ok) { if (!ok) { HUD.joinFailed('有檔案下載不下來，請再按一次'); return; } Net.hello(name, function (hres) {
        if (!hres || !hres.ok) { HUD.joinFailed((hres && hres.error) || '登入失敗'); return; }
        sel = (PA.Lobby && PA.Lobby.selection) ? PA.Lobby.selection() : {};
        Net.join({ name: name, mode: sel.mode, map: sel.map, boss: sel.boss, loadout: sel.loadout, slot: sel.slot, story: sel.story }, function (res) {
          if (!res.ok) { HUD.joinFailed(res.error || '加入失敗'); return; }
          if (PA.SOLO) arrive(res, name); else entered(res, name);
        });
      }); }); }, 30);      // 先讓「加入中…」畫出來
    });
    // 伺服器說進場了，但這間房裡有的角色可能還沒準備好（V0.74）：準備好才露出戰場。單機把對戰停住；連線的畫面先黑著，通常早就好了、不用等
    function arrive(res, name) {
      if (Net.story) { entered(res, name); return; }
      function go(list) {
        preparing = true; if (PA.SOLO) PA.SOLO.hold = true;
        withPacks(Net.mode ? Net.mode.id : '', list, function (ok) {
          PA.Sprites.ready(list, function () {
            preparing = false; if (PA.SOLO) PA.SOLO.hold = false; if (!Net.joined) return;
            if (!ok) { Net.leave(); goMenu('有檔案下載不下來，請再試一次'); return; }
            entered(res, name);
          }, prepNote);
        });
      }
      var all = officials(); if (all.every(function (i) { return PA.Sprites.has(i); }) && (!PA.Packs || PA.Packs.has(packsFor(Net.mode ? Net.mode.id : '', all)))) { entered(res, name); return; }
      if (PA.SOLO) { var list = [], room = PA.SOLO.server && PA.SOLO.server.room; if (room) room.players.forEach(function (p) { list.push(p.chr.idx); }); go(list); return; }
      preparing = true; Net.cast({ mode: Net.mode ? Net.mode.id : '' }, function (r) { go(r && r.ok && !r.all ? r.cast : all); });
    }
    // 進場成功（快速加入、選角都走這裡）
    function entered(res, name) {
      resetWorld(true); rebuildNames();
      if (Net.story && ST) ST.enter();
      HUD.showGame();
      if (PA.Packs && !Net.story) setTimeout(function () { if (Net.joined) PA.Packs.fetch(packsFor('', officials())); }, 3000);      // 隨時可能有人用別的角色進來：先把檔案抓回來放著
      if (Touch) Touch.setInGame(true);
      HUD.board(Net.roster, Net.myId);
      lastMatchState = -1; syncInput();
      if (!Net.story) HUD.toast('歡迎，' + (res.name || Net.myName || name), '#f4f4ec');
    }
    // V0.72：大廳按「開始」→ 選角 → 伺服器說進場
    HUD.on('pick', function (name) { var sel = PA.Lobby.selection(); Net.pick({ name: name, mode: sel.mode, map: sel.map, boss: sel.boss, loadout: sel.loadout }); });
    Net.on('pickgo', function (res) { arrive(res, res.name); });
    Net.on('pickfail', function (msg) { Net.kickMsg = ''; if (PA.Pick) PA.Pick.close(); HUD.message(msg); });
    HUD.on('leave', function () { Net.leave(); goMenu(''); });

    Net.on('status', function () { HUD.connection(); });
    Net.on('leave', function (msg) { var m = Net.kickMsg || msg; Net.kickMsg = ''; goMenu(m); });
    Net.on('kick', function (msg) { HUD.message(msg); });
    Net.on('roster', function (joined) {
      for (var rk in Net.roster) { if (PA.Packs) PA.Packs.ready(PA.Packs.ofChar(Net.roster[rk].ch), function () {}); PA.Sprites.want(Net.roster[rk].ch, 0, true); }      // V0.74：名單上的人先排（通常早就好了）
      rebuildNames();
      drawBoard();
      for (var nk in Net.roster) npcWas[nk] = Net.roster[nk].npc; if (!Net.story) (joined || []).forEach(function (id) { if (id !== Net.myId && !isNpc(id)) HUD.feed([nameOf(id), Net.mode && Net.mode.casino ? '走進了賭場' : '加入了戰場']); });
    });
    Net.on('damage', drawBoard);                          // Boss 模式（V0.10）：一秒一次的傷害統計
    Net.on('event', onEvent);
    if (CM) Net.on('say', function (rows) { if (OR) rows.forEach(OR.said); CM.onSay(rows, nowS()); });      // V0.35：隊友說的話
    if (OR) OR.init();                                    // V0.42
    // 換地圖：特效、屍體、鏡頭全部重來。新地圖的圖層由 Render 在畫的時候向 Sprites.mapLayer(PA.MAP) 拿。
    Net.on('map', function () { resetWorld(false); myLast.x = PA.MAP.PW / 2; myLast.y = PA.MAP.PH / 2; });
    Net.on('reconnecting', function () { HUD.net(true); syncInput(); });
    Net.on('resume', function (same) {
      HUD.net(false);
      if (Net.joined) {
        resetWorld(false); rebuildNames(); HUD.board(Net.roster, Net.myId);
        if (Net.story && ST && !same) ST.enter();          // 原本的位子過期了：從選的那一場重新進去
        HUD.toast(same ? '已重新連線' : '已重新加入戰場', '#8fffb0');
      }
      lastMatchState = -1; syncInput();
    });
    Net.on('unlock', function (ids) {
      var U = (PA.PROGRESS && PA.PROGRESS.UNLOCKS) || [], out = [];
      (ids || []).forEach(function (uid) { for (var i = 0; i < U.length; i++) if (U[i].id === uid) out.push(U[i].name); });
      if (out.length) { if (Net.joined) HUD.toast('解鎖稱號：' + out.join('、'), '#f2c037', 'kill'); Audio.play('unlock'); }
    });

    ownerUi();
    HUD.showMenu('');
    Net.connect();
    lastT = performance.now(); fpsT = lastT;
    window.requestAnimationFrame(frame);
  }

  PA.Game = {
    boot: boot, state: state,
    // 選角畫面用（V0.74）：這幾個角色（代號）的程式和圖準備好了叫 next
    prepare: function (ids, next) { var l = ids.map(function (q) { return PA.CHARACTERS.get(q).idx; }), m = PA.Lobby.mode ? PA.Lobby.mode() : null; withPacks(m ? m.id : '', l, function () { PA.Sprites.ready(l, next, prepNote); }); },
    vis: function (id) { return V(id); },                 // V0.64：某個人的畫面狀態（kennel.js 要車頭方向）
    debug: function () {
      return { fps: fps, cam: { x: cam.x, y: cam.y }, scale: scale, view: { w: View.w, h: View.h, z: viewZ }, ents: state.ents.length, corpses: state.corpseN, fx: FX.counts(),
        input: Input.enabled, slots: slotList().slice(), net: Net.debugState ? Net.debugState() : null, touch: Touch ? Touch.debug() : null };
    },
    // V0.42：螢幕上的一點（clientX、clientY）是世界的哪裡；遊戲畫面在螢幕的哪一塊
    toWorld: function (x, y) { var k = vscale(); return { x: (x - rect.x) / k + cam.x, y: (y - rect.y) / k + cam.y }; }, rect: function () { return rect; },
    aimPoint: function () { return aimPt; },              // 準心在世界的哪裡（V0.16，觸控畫目標的圈用）
    // 自己（或死掉時的鏡頭）在哪裡：巨尾的震動照離這裡多遠決定強弱（V0.19）
    earAt: function () { var me = Net.joined ? entOf(Net.myId) : null; return me && me.alive ? me : { x: cam.x + View.w / 2, y: cam.y + View.h / 2 }; },
    // 滑鼠在覆蓋層上的位置（劇本自己畫準心用）
    mouse: function () { mouseO.x = (Input.mouse.x - rect.x) * dpr; mouseO.y = (Input.mouse.y - rect.y) * dpr; return mouseO; },
    // 給測試用：直接餵事件、跑一幀
    test: { event: onEvent, frame: frame, slotList: slotList }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
