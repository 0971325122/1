/*
 * PIXEL ARENA - 畫面繪製
 * 世界畫在 480x270 的低解析度畫布上再放大（像素風），文字畫在另一層高解析度畫布上。
 *
 * draw(state) 的 state：
 *   ents     目前要畫的玩家 [{id, x, y, aim, hp, w, fl, alive, me}]
 *   vis      每位玩家的動畫狀態（由 game.js 維護）
 *   corpses  [{x, y, ang, t, color}]，count 是有效筆數（corpseN）
 *   cam      {x, y} 鏡頭左上角（世界座標，整數）
 *   now      秒
 *   supplies 補給箱可用狀態（位元遮罩）
 *   me       只有自己看得到的資料（裝填進度、護甲等），可為 null
 *   items    地面物品 [{id, x, y, kind, sub}]，nearItem 是腳邊可以互動的那一個的 id（0 = 沒有）
 *   grenades 飛行中的投擲物 [{id, code, x, y}]
 *   smokes   煙霧區 [{x, y, r, until}]，smokeNow 是與 until 同基準的現在秒數
 *   peek     自己的位置 {x, y}（站在煙裡時身邊留一圈看得到），沒有就是 null
 *   fogs     角色死亡留下的霧 [{x, y, r, until, ch}]，fogNow 是與 until 同基準的現在秒數
 *   frosts   寒氣 [{x, y, r, until, born, stuck, ang, o}]（時間基準和 fogs 一樣）；spears 是飛行中的長戟 [{x, y, ang, ph}]
 *   zones    巫妖留在場上的法術（V0.8，Net.zones 的格式），zoneNow 是與 until 同基準的現在秒數；links 是融合之線（Net.links 的格式）
 *   dim      自己被「古老的窸窣」罩住時 {x, y, sight, k}（k = 0 ~ 1 的濃度），沒有就是 null
 *   stains   地上的血跡（V0.9.4，被動 harvest；Net.stains 的格式 [{id, x, y, until, born, o}]），stainNow 是與 until 同基準的現在秒數
 *
 * 地圖一律在呼叫當下讀 PA.MAP（換地圖後自動畫新的那張）。武器動作看武器資料的屬性決定，不寫死編號。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, W = PA.WEAPONS, FX = PA.FX;
  var SK = PA.SKILLS || {}, SKC = PA.SKILL_BY_CODE || {}, ACT = PA.ACT || {}, View = PA.View, SPOSE = PA.STORY.POSE;
  var g = null, S = null;
  var SKIN = '#e9b98c', handCol = SKIN;                  // handCol：正在畫的這個人握武器的手是什麼顏色（角色有指定膚色就用它，例如戴手套）
  var list = [];                                         // 每幀重複使用的排序清單
  var downWhite = {};                                    // 倒地圖的全白版本（受擊閃白用）
  var FISTS = -1, DAGGER = -1, GUARDW = -1;              // GUARDW：戟與盾（擲出去的長戟、插在地上的長戟都畫它的圖）
  var HEAVY_WINDUP = 0.21;                               // 前搖這麼長的近戰武器用「高舉過頭往下劈」的動作
  var CLAWW = -1;                                         // 利爪（V0.8.1 開幕的處決：兩手都是猩紅的爪）
  (function () { for (var i = 0; i < W.length; i++) { if (W[i].fists && FISTS < 0) FISTS = i; if (W[i].id === 'dagger') DAGGER = i; if (W[i].shield && W[i].thrust && GUARDW < 0) GUARDW = i; if (W[i].id === 'claws') CLAWW = i; } })();

  function hpColor(hp) { return hp > 60 ? '#4cc76a' : (hp > 30 ? '#f2c037' : '#e5484d'); }
  function byY(a, b) { return a.y - b.y; }
  function skillOf(code) { return SKC[code] || null; }
  function charOf(e) { return PA.CHARACTERS.at(e.ch || 0); }
  // 喪屍模式（V0.9）：這一波喪屍的生命上限（跟伺服器 server/zombies.js 的 growth() 同一條公式）
  function zombieMaxHp(base) {
    var N = PA.Net, H = N && N.mode && N.mode.horde, wave = N && N.zw ? N.zw[0] : 1;
    return H ? Math.round(base * (1 + H.hpGrowth * Math.max(0, wave - 1))) : base;
  }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  // 「無止境的飢餓」（V0.7.2，溫迪戈）第幾級：在快照的角色狀態裡（沒有這個被動的角色是 0）
  function hungerLv(e) { return PA.CHARACTERS.hungerOfBits(charOf(e), e.ps || 0); }
  // 畫出來的體型倍率：角色的 size × 飢餓那一級的體型倍率
  function sizeOf(e) {
    var c = charOf(e), lv = hungerLv(e);
    return (c.look.size > 1 ? c.look.size : 1) * (lv ? PA.CHARACTERS.hungerMods(c.hunger, lv).sizeMult : 1);
  }
  // 體型大的角色（溫迪戈）：血條、名字、暈眩的星星要往上抬幾個像素（圖是 24×24 抬 4、32×32 抬 8）
  // 離地漂浮的角色（V0.8 巫妖）再往上抬 3 個像素
  // 高個子角色（V0.9.2 加入；V0.9.3 改成俯視，48×48 的圖、玩家的位置在身體正中間）：鬃毛最遠伸到位置外面 16 個像素左右，抬 PA.Tall.LIFT（8）
  // 食腐者之王（64×64、漂浮）：抬 PA.Carrion.LIFT
  // 君王（V0.9.4，head 'regal'）的圖也是 48×48：抬 14
  // 半人馬重甲騎士（V0.9.5，俯視的 48×48）：身體和巨錘往四周伸出去 20 個像素左右，抬 12
  function liftOf(e) { var c = charOf(e), sz = sizeOf(e); if (PA.Quartet && PA.Quartet.kindOf(c)) return PA.Quartet.lift(c, e);      /* 吸血鬼、溫迪戈、巫妖、利刃（V0.37） */ if (c.look.knight) return 12; if (c.look.head === 'marksman' && PA.DevilShot) return PA.DevilShot.lift(); if (c.look.head === 'serpent' && PA.Leviathan) return PA.Leviathan.lift(e);      /* 環繞世界之蛇（V0.19） */
    if (c.look.head === 'fortuna' && PA.Destiny) return PA.Destiny.lift();      /* 福爾圖娜（V0.33） */
    if (c.look.head === 'phantom' && PA.Masque) return PA.Masque.lift();      /* 魅影（V0.43） */
    if (c.look.head === 'lindworm' && PA.WyrmFX) return PA.WyrmFX.lift();      /* 林德蠕龍（V0.63） */
    if (c.look.head === 'rose' && PA.Bloom) return PA.Bloom.lift();      /* 快樂玫瑰（V0.62） */
    if (c.look.head === 'coif' && PA.Minilove) return PA.Minilove.lift();      /* 傷害控制（V0.71） */
    if (c.look.head === 'ruyi' && PA.Qin) return PA.Qin.lift();      /* 如意（V0.68） */
    if (c.look.head === 'imperial' && PA.Bulwark) return PA.Bulwark.lift();      /* 禁軍（V0.67） */
    if (c.look.head === 'lunar' && PA.Moonlit) return PA.Moonlit.lift();      /* 月面騎士（V0.66） */
    if (c.look.head === 'hound' && PA.Kennel) return PA.Kennel.lift();      /* 獵犬（V0.64） */
    if (c.look.head === 'banshee' && PA.Elegy) return PA.Elegy.lift();      /* 女妖（V0.51） */
    if (c.look.head === 'maestro' && PA.Ensemble) return PA.Ensemble.lift();      /* 樂團指揮（V0.47） */
    if (c.look.head === 'priest' && PA.Liturgy) return PA.Liturgy.lift();      /* 神父（V0.36） */
    if (c.look.head === 'miko' && PA.Kagura) return PA.Kagura.lift();      /* 巫女（V0.27） */
    if (c.look.head === 'yulefiend' && PA.Yule) return PA.Yule.lift();      /* 聖誕魔人（V0.21） */
    if (c.look.head === 'skinwalker' && PA.Guise) return PA.Guise.lift();      /* 皮行者（V0.17） */      /* 魔彈射手（V0.16） */ if (c.look.head === 'succubus' && c.look.tall && PA.Allure) return PA.Allure.lift(e);      /* 魅魔（V0.12）：第二型態離地漂浮，血條再抬高一點 */ if (c.look.tall) return c.look.head === 'veil' && PA.Carrion ? PA.Carrion.LIFT : (c.look.head === 'headless' && PA.Rider ? (PA.CHARACTERS.mountedOfBits(e.ps || 0) ? PA.Rider.LIFT_RIDE : PA.Rider.LIFT) : (PA.Tall ? PA.Tall.LIFT : 8));      /* 無頭騎士（V0.11）：騎在馬上時再抬高一點 */ if (c.look.head === 'regal') return 14; return (sz <= 1 ? 0 : (sz < 1.45 ? 4 : 8)) + (c.look.float ? 3 : 0); }
  /*
   * 高個子角色（V0.9.2）現在是哪一個姿勢（public/js/tall.js 的 POSE）：出拳、踢腿、衝刺、吼這些動作直接畫在角色圖裡。
   *   暗黑強襲：每打一下換一個出拳的姿勢，最後一下是踢；衝刺：整個人往前撲；剛放恐嚇：仰頭吼；
   *   揮擊中：照連段是第幾下（武器資料 chain 的 kick = 踢）；剛出過手或剛挨打：架式；其餘：雙手插口袋站著、走路。
   */
  function tallPose(e, v, now, fl) {
    if (PA.Quartet && PA.Quartet.kindOf(charOf(e))) return PA.Quartet.pose(e, v, now, fl, charOf(e));      // 吸血鬼、溫迪戈、巫妖、利刃（V0.37）：姿勢在 public/js/quartet.js
    if (charOf(e).look.knight && PA.Gilded) return PA.Gilded.pose(e, v, now, fl);      // 重甲騎士（V0.9.5）：姿勢表在 public/js/gilded.js
    if (charOf(e).look.head === 'headless' && PA.WildHunt) return PA.WildHunt.pose(e, v, now, fl);      // 無頭騎士（V0.11）：走路和騎馬兩組姿勢，在 public/js/wildhunt.js
    if (charOf(e).look.head === 'veil' && PA.Carrion) return kingPose(e, v, now);
    if (charOf(e).look.head === 'succubus' && PA.Allure) { var lp0 = PA.Allure.pose(e, v, now, fl, charOf(e)); if (lp0 >= 0) return lp0; }      // 魅魔（V0.12）：姿勢表在 public/js/lilim.js（還沒有那個檔就照下面一般高個子的）
    if (charOf(e).look.head === 'marksman' && PA.DevilShot) { var mp0 = PA.DevilShot.pose(e, v, now, fl, charOf(e), S.char(((e.cid || e.id) - 1) % 16, e.ch)); if (mp0 >= 0) return mp0; }      // 魔彈射手（V0.16）：姿勢表在 public/js/marksman.js
    if (charOf(e).look.head === 'skinwalker' && PA.Guise) { var gq = PA.Story && PA.Story.crouched(e.id); if (gq) return PA.Skinwalker.POSE[gq[0]] + gq[1]; var gp0 = PA.Guise.pose(e, v, now, fl, charOf(e)); if (gp0 >= 0) return gp0; }      // 皮行者（V0.17）：姿勢表在 public/js/skinwalker.js
    if (charOf(e).look.head === 'phantom' && PA.Masque) { var hp1 = PA.Masque.pose(e, v, now, fl, charOf(e)); if (hp1 >= 0) return hp1; }      // 魅影（V0.43）：姿勢表在 public/js/phantom.js
    if (charOf(e).look.head === 'lindworm' && PA.WyrmFX) { var wy1 = PA.WyrmFX.pose(e, v, now, fl, charOf(e)); if (wy1 >= 0) return wy1; }      // 林德蠕龍（V0.63）：姿勢表在 public/js/wyrm.js（後一半是龍鱗掉光的樣子）
    if (charOf(e).look.head === 'rose' && PA.Bloom) { var ro1 = PA.Bloom.pose(e, v, now, fl, charOf(e)); if (ro1 >= 0) return ro1; }      // 快樂玫瑰（V0.62）：姿勢表在 public/js/rose.js
    if (charOf(e).look.head === 'coif' && PA.Minilove) { var dc1 = PA.Minilove.pose(e, v, now); if (dc1 >= 0) return dc1; }      // 傷害控制（V0.71）：姿勢表在 public/js/coif.js
    if (charOf(e).look.head === 'ruyi' && PA.Qin) { var ry1 = PA.Qin.pose(e, v, now, fl); if (ry1 >= 0) return ry1; }      // 如意（V0.68）：姿勢表在 public/js/ruyi.js
    if (charOf(e).look.head === 'imperial' && PA.Bulwark) { var ig1 = PA.Bulwark.pose(e, v, now, fl); if (ig1 >= 0) return ig1; }      // 禁軍（V0.67）：姿勢表在 public/js/imperial.js
    if (charOf(e).look.head === 'lunar' && PA.Moonlit) { var lk1 = PA.Moonlit.pose(e, v, now, fl, charOf(e)); if (lk1 >= 0) return lk1; }      // 月面騎士（V0.66）：姿勢表在 public/js/lunar.js
    if (charOf(e).look.head === 'banshee' && PA.Elegy) { var by1 = PA.Elegy.pose(e, v, now, fl, charOf(e)); if (by1 >= 0) return by1; }      // 女妖（V0.51）：姿勢表在 public/js/banshee.js
    if (charOf(e).look.head === 'maestro' && PA.Ensemble) { var ep1 = PA.Ensemble.pose(e, v, now, fl, charOf(e)); if (ep1 >= 0) return ep1; }      // 樂團指揮（V0.47）：姿勢表在 public/js/maestro.js
    if (charOf(e).look.head === 'priest' && PA.Liturgy) { var lp1 = PA.Liturgy.pose(e, v, now, fl, charOf(e)); if (lp1 >= 0) return lp1; }      // 神父（V0.36）：姿勢表在 public/js/priest.js
    if (charOf(e).look.head === 'fortuna' && PA.Destiny) { var fp1 = PA.Destiny.pose(e, v, now, fl, charOf(e)); if (fp1 >= 0) return fp1; }      // 福爾圖娜（V0.33）：姿勢表在 public/js/fortuna.js
    if (charOf(e).look.head === 'miko' && PA.Kagura) { var mp1 = PA.Kagura.pose(e, v, now, fl, charOf(e)); if (mp1 >= 0) return mp1; }      // 巫女（V0.27）：姿勢表在 public/js/miko.js
    if (charOf(e).look.head === 'yulefiend' && PA.Yule) { var yp1 = PA.Yule.pose(e, v, now, fl, charOf(e)); if (yp1 >= 0) return yp1; }      // 聖誕魔人（V0.21）：姿勢表在 public/js/yulefiend.js
    if (charOf(e).look.head === 'serpent' && PA.Leviathan) { var vp1 = PA.Leviathan.pose(e, v, now); if (vp1 >= 0) return vp1; }      // 環繞世界之蛇（V0.19）：姿勢表在 public/js/serpent.js
    var TP = PA.Tall.POSE, sw = W[v.swingW], st = now - v.swingT, step, pt;
    if (e.act === ACT.ASSAULT) {
      pt = now - v.punchT;
      if (pt >= 0 && pt < 0.15) return v.punchFin ? TP.KICK : (v.punchSide > 0 ? TP.PUNCH_R : TP.PUNCH_L);
      return TP.GUARD;
    }
    if (fl & FL.DASH) return TP.DASH;
    if (v.castKind === 'intimidate' && now - v.castT >= 0 && now - v.castT < 0.55) return TP.ROAR;
    if (sw && sw.type === 'melee' && st >= 0) {
      step = sw.chain && sw.chain[v.swingStep];
      if (st < sw.windup + sw.active + (step && step.kick ? 0.2 : 0.09)) {
        if (st < sw.windup * 0.5) return TP.GUARD;
        return step && step.kick ? TP.KICK : ((v.swingStep & 1) ? TP.PUNCH_R : TP.PUNCH_L);
      }
    }
    var combat = (st >= 0 && st < 1.5) || (now - v.hurtT >= 0 && now - v.hurtT < 1) || (fl & FL.GRAB);
    if (v.moving) return (combat ? TP.GUARD_WALK : TP.WALK) + (Math.floor(v.walk * 0.8) & 3);
    return combat ? TP.GUARD : (((now * 1.1 + v.idle) % 2) < 1 ? TP.IDLE : TP.IDLE2);
  }
  /*
   * 食腐者之王（public/js/carrion.js 的 ACTS）：出手、施法的動作從收到事件那一刻開始播，比較晚的那一個優先；播完接回站著或移動。
   * 蓄力 = 先舉起來（RISE）再一直舉著（WIND）；開始走、停下來各有一小段過渡。
   */
  var KING_CAST = { rite: 'RITE', blight: 'BLIGHT', doom: 'DOOM' };
  function kingPose(e, v, now) {
    var C = PA.Carrion, A = C.ACTS, m, sh = now - v.shotT, cs = v.castT === undefined ? 99 : now - v.castT, p = -1, t;
    // 自己的位置每 1/30 秒才前進一次，畫面更新得比較快時 v.moving 會一幀有、一幀沒有：連續 0.12 秒沒動才算停下來
    if (v.moving) v.kOn = now;
    m = !!v.moving || (!!v.kMv && now - v.kOn >= 0 && now - v.kOn < 0.12);
    if (v.kMv !== m) { v.kMvT = v.kMv === undefined ? -9 : now; v.kMv = m; }
    if (e.act === ACT.CHAR_WIND) { t = Math.max(0, now - v.chargeT); p = C.poseAt('RISE', t); return p >= 0 ? p : C.poseAt('WIND', Math.max(0, t - A.RISE.dur)); }
    if (KING_CAST[v.castKind] && cs >= 0 && !(sh >= 0 && sh < cs)) p = C.poseAt(KING_CAST[v.castKind], cs);
    if (p < 0 && sh >= 0) p = C.poseAt(m ? 'BOLT_MOVE' : 'BOLT', sh);
    if (p < 0) p = C.poseAt(m ? 'START' : 'STOP', now - v.kMvT);
    if (p < 0) p = m ? C.poseAt('MOVE', Math.max(0, now - v.kMvT - A.START.dur)) : C.poseAt('IDLE', Math.max(0, now + v.idle * 3));
    return p;
  }
  // 被震懾（V0.9.2 恐嚇）的人頭上的標記：一個紫圈裡打叉，一跳一跳
  function drawMute(x, y, now, lift) {
    var yy = y - 19 - lift - (Math.floor(now * 5) & 1), b = Math.floor(now * 9) & 1;
    g.fillStyle = '#14121c'; FX.pdisc(g, x, yy, 4);
    g.fillStyle = b ? '#c9a8ff' : '#8a5cc8'; FX.pring(g, x, yy, 4);
    g.fillStyle = '#ffffff'; FX.pline(g, x - 2, yy - 2, x + 2, yy + 2); FX.pline(g, x + 2, yy - 2, x - 2, yy + 2);
  }
  // ---- V0.9.4（血宴君王這一類）----
  var ents = [];                                         // 這一幀要畫的所有人（drawPlayer 裡要找「壓著我的那個人」）
  function entById(id) { for (var i = 0; i < ents.length; i++) if (ents[i].id === id) return ents[i]; return null; }
  // 正在蓄力的是哪一個技能：一個角色可以有好幾個蓄力型的技能，照 cs 事件記下的 uid 找（game.js 的 v.windUid），沒有才用第一個
  function windOf(e, v) {
    var C = PA.CHARACTERS, c = charOf(e), k = v && v.windUid >= 0 ? C.skillByUid(c, v.windUid) : null;
    return k && C.isWind && C.isWind(k) ? k : C.windSkill(c);
  }
  // 正在持續施放的是哪一個（噴血流、升空）：照 cs 事件記下的 uid（v.chanUid），沒有就照動作猜
  function chanOf(e, v) {
    var C = PA.CHARACTERS, c = charOf(e), k = v && v.chanUid >= 0 ? C.skillByUid(c, v.chanUid) : null;
    return k || C.skillOfKind(c, e.act === ACT.SPRAY ? 'torrent' : 'lash');
  }
  // 升空（苛政、環列儀仗、暴政）離地多高：剛升空的 0.3 秒慢慢浮上去，之後上下晃
  function aloftH(e, v, now) {
    if (e.act !== ACT.ALOFT) return 0;
    var t = now - (v && v.chanT > 0 ? v.chanT : now - 1);
    return Math.round(16 * Math.min(1, Math.max(0, t) / 0.3) + Math.sin(now * 3) * 1.5);
  }
  // 血條、名字要多抬多高：處刑的滯空、升空
  function riseOf(e, v, now) { var lf = PA.Bulwark && PA.Bulwark.liftH ? PA.Bulwark.liftH(e, v, now) : 0; if (lf) return lf;      /* V0.68.1：被龍吼掀到半空 */ if (e.act === ACT.TOSSED && PA.Colossus) return PA.Colossus.rise(e, v, now);      /* V0.45：被歌利亞抓著、擲出去 */ return e.act === ACT.AIR || e.act === ACT.VAULT || e.act === ACT.WRATH ? Math.round((v && v.airH) || 0) : aloftH(e, v, now); }      // VAULT（V0.9.5）：高舉巨錘躍起；WRATH（V0.12）：躍起俯衝
  // 被壓在地上的這個人，是不是被包在血繭裡（壓著他的人正在放繭中謁見）
  function inCocoon(v) { var gb = v && v.downBy ? entById(v.downBy) : null; return !!gb && gb.act === ACT.COCOON; }
  // 漂浮的高度（上下慢慢晃）：倒地、被抓住時落回地上
  // V0.12：魅魔的第二型態也離地漂浮（高度在 public/js/allure.js）
  function floatOf(e, v, now) { return (charOf(e).look.float && !(e.fl & FL.DOWN) ? 3 + Math.round(Math.sin(now * 2.3 + (v ? v.idle : 0) * 3) * 1.2) : 0) + (e.lx && PA.Allure ? PA.Allure.floatH(e, v, now, charOf(e)) : 0); }
  // 有兩套技能組的角色現在是第幾套（在快照的角色狀態裡）；那一套用哪一組顏色
  function setOf(e) { return PA.CHARACTERS.setOfBits(charOf(e), e.ps || 0); }
  function setPal(e) { return setOf(e) ? FX.ARCANE : FX.SOUL; }
  // 溫迪戈這一類角色的狀態位元（第 9 欄）：2 = 武器擲出去了、4 = 進食中、第 3~5 位 = 飢餓的等級。有「血之歡喜」的角色那一欄是別的意思，回傳 0
  function charBits(e) { var c = charOf(e); return c.passive ? 0 : (e.ps || 0); }
  // 角色身上某一種角色技能（V0.7 起技能放在 Q / E / C，一個角色可以有好幾個）：照正在做的動作找那一種
  function charSkillOf(e, kind) { return PA.CHARACTERS.skillOfKind(charOf(e), kind); }
  function charSkillByAct(e) {
    return e.act === ACT.CHAR_CAST ? charSkillOf(e, 'bloodnight') : (e.act === ACT.CHAR_WIND ? PA.CHARACTERS.windSkill(charOf(e)) : (e.act === ACT.CHAR_HOLD ? PA.CHARACTERS.holdSkill(charOf(e)) : null));
  }
  // 這個人正在放哪個技能（名牌上顯示用）。沒有就回傳 null。
  function actSkill(e, v) {
    switch (e.act) {
      case ACT.CHARGE_EXECUTE: case ACT.AIR: case ACT.LAND: return SK.execute;
      case ACT.CHARGE_DRAGON: case ACT.DRAGON: return SK.dragon;
      case ACT.CHARGE_FLAY: return SK.flay;
      case ACT.RUSH: return SK.rush;
      case ACT.FOCUS: return SK.headshot;
      case ACT.CHAR_WIND: return windOf(e, v);              // 蓄力中（V0.9.4 起一個角色可以有好幾個）
      case ACT.CHAR_HOLD: case ACT.CHAR_CAST: return charSkillByAct(e);
      case ACT.POUNCE: case ACT.FEED: return charSkillOf(e, 'feed');      // V0.9.4（血宴君王）
      case ACT.COCOON: return charSkillOf(e, 'cocoon');
      case ACT.SPRAY: case ACT.ALOFT: return chanOf(e, v);
      case ACT.BAT: return charOf(e).flight;
      case ACT.GNAW: return charSkillOf(e, 'gnaw');        // 主動的食人巫術（V0.7.2）
      case ACT.OPENING: return charOf(e).ult;              // 終結技「開幕」（V0.8.1）
      case ACT.DON: return charOf(e).guise;                // 正在穿皮（V0.17）
      case ACT.ASSAULT: return charSkillOf(e, 'assault');  // 暗黑強襲（V0.9.2）
    }
    if (e.fl & FL.ONSLAUGHT) return charSkillOf(e, 'onslaught');      // 超速進擊中（V0.7.2）
    if ((e.fl & FL.GRAB) && v) return skillOf(v.grabCode);
    if (e.fl & FL.DASH) return (v && skillOf(v.dashCode)) || charSkillOf(e, 'dash') || SK.rush;      // 角色自己的衝刺（V0.9.2 狼之時刻的超速）顯示它的名字
    return null;
  }
  function chargeK(sk, v, now, fl) { return (fl & FL.CHARGED) ? 1 : Math.max(0, Math.min(1, (now - v.chargeT) / ((sk && sk.chargeTime) || 1))); }
  // 虛線圓（地面提示用）：每隔 gap 個點畫一個，phase 讓它慢慢轉
  function dring(x, y, r, gap, phase) {
    var n = Math.max(8, Math.round(r * 6.283 / 1.3)), i, a;
    for (i = 0; i < n; i++) {
      if (((i + (phase | 0)) % (gap * 2)) >= gap) continue;
      a = i * 6.283 / n;
      g.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), 1, 1);
    }
  }

  // 近戰武器的動作類型
  function styleOf(Wp) {
    if (Wp.shield && Wp.thrust) return 'guard';           // 戟與盾：一手長戟、一手大盾
    if (Wp.shield) return 'shield';
    if (Wp.fists) return 'fists';
    if (Wp.thrust) return 'thrust';
    if (Wp.range <= 16) return 'stab';
    if (Wp.windup >= HEAVY_WINDUP) return 'heavy';
    return 'sweep';
  }

  function drawSprite(spr, x, y, rot, hold, flip) {
    g.save(); g.translate(x, y); g.rotate(rot); if (flip) g.scale(1, -1);
    g.drawImage(spr.img, Math.round(hold) - spr.px, -spr.py);
    g.restore();
    g.fillStyle = handCol;                                // 握著武器的手
    g.fillRect(Math.round(x + Math.cos(rot) * hold - 0.5), Math.round(y + Math.sin(rot) * hold - 0.5), 1, 1);
  }

  // 一隻拳頭：ext 往瞄準方向伸出多少，off 往側邊偏多少（正 = 右手）
  function drawFist(x, y, a, ext, off, big) {
    var fx = x + Math.cos(a) * ext - Math.sin(a) * off, fy = y + Math.sin(a) * ext + Math.cos(a) * off;
    var spr = FISTS >= 0 ? S.weapons[FISTS] : null;
    if (spr && spr.img) {
      g.save(); g.translate(Math.round(fx), Math.round(fy)); g.rotate(a);
      g.drawImage(spr.img, -spr.px, -spr.py);
      g.restore();
    } else { g.fillStyle = SKIN; g.fillRect(Math.round(fx) - 1, Math.round(fy) - 1, 2, 2); }
    if (big) { g.fillStyle = '#ffffff'; g.fillRect(Math.round(fx + Math.cos(a) * 2), Math.round(fy + Math.sin(a) * 2), 1, 1); }
  }

  // 一拳的伸出量：收拳 → 打出去 → 收回。t 是從出拳開始的秒數。
  function punchExt(t, windup, active, reach) {
    if (t < 0) return 0;
    if (t < windup) return -2 * (t / windup);
    if (t < windup + active) return -2 + (reach + 2) * ((t - windup) / active);
    var back = (t - windup - active) / 0.09;
    return back < 1 ? reach * (1 - back) : 0;
  }

  // 攻擊範圍提示（地面扇形）
  function drawSector(x, y, aim, r, arcDeg, col, dotted, alpha) {
    var half = arcDeg * Math.PI / 360, step = 1.1 / r, i = 0, a;
    g.globalAlpha = alpha; g.fillStyle = col;
    for (a = -half; a <= half; a += step, i++) {
      if (dotted && (i & 1)) continue;
      g.fillRect(Math.round(x + Math.cos(aim + a) * r), Math.round(y + Math.sin(aim + a) * r), 1, 1);
    }
    for (var d = r * 0.35; d < r; d += dotted ? 2 : 1) {
      g.fillRect(Math.round(x + Math.cos(aim - half) * d), Math.round(y + Math.sin(aim - half) * d), 1, 1);
      g.fillRect(Math.round(x + Math.cos(aim + half) * d), Math.round(y + Math.sin(aim + half) * d), 1, 1);
    }
    g.globalAlpha = 1;
  }

  // 抓取技能中的攻擊者：兩手輪流揍，快到判定時間時把拳頭舉高，判定那一下重重打下去
  // 抽筋剝皮的處刑：一手揪住對方，另一手拿匕首。前兩刀左右劃開，最後一刀先高舉再整把捅進去往下拉。
  function drawFlay(e, v, now, x, y) {
    var a = e.aim, sk = SK.flay, t = now - v.grabT, pt = now - v.punchT, times = (sk && sk.hitTimes) || [], i, next = -1;
    var spr = DAGGER >= 0 ? S.weapons[DAGGER] : null, flip = Math.cos(a) < 0, side = flip ? -1 : 1, rot, hold = spr ? spr.hold : 5;
    for (i = 0; i < times.length; i++) if (times[i] > t) { next = times[i] - t; break; }
    var last = next >= 0 && i === times.length - 1;
    drawFist(x, y, a, 7 + Math.sin(t * 22) * 0.6, -3 * side, false);            // 揪著對方的那隻手
    if (pt >= 0 && pt < 0.2) {                                                  // 剛劃下去
      var k = pt / 0.2, sw = (v.punchSide > 0 ? 1 : -1);
      if (v.punchFin) { rot = a + side * (0.2 + 1.3 * k); hold += 5 - 3 * k; }
      else { rot = a + sw * (1.1 - 2.2 * k); hold += 3; }
    } else if (last && next < 0.5) {                                            // 最後一刀：舉高、發抖
      var r = 1 - next / 0.5;
      rot = a - side * (1.2 + 1.2 * r) + (Math.random() - 0.5) * 0.25 * r; hold -= 1;
    } else if (next >= 0 && next < 0.2) { rot = a + (v.punchSide > 0 ? -1 : 1) * 1.1 * (1 - next / 0.2); hold += 1; }
    else { rot = a + Math.sin(t * 14) * 0.25; hold += 2; }
    if (spr) drawSprite(spr, x, y, rot, hold, flip); else drawFist(x, y, a, 8, 3 * side, true);
  }

  // 開幕的處決（V0.8.1）：v.punchT / punchSide / punchFin 由 hit 事件設定（每砍一刀換一隻手），v.grabT 是開始的時間
  function drawOpening(e, v, now, x, y) {
    var spr = (S.weaponsAlt && S.weaponsAlt[CLAWW]) || S.weapons[CLAWW]; if (!spr) return;
    var a = e.aim, K = charOf(e).ult, t = now - (v.grabT || now), pt = now - v.punchT, k = pt >= 0 && pt < 0.18 ? 1 - pt / 0.18 : 0;
    var side = v.punchSide || 1, fin = !!v.punchFin && k > 0, wind = K ? t - (K.finishAt - 0.32) : -1, rl, rr, hl = spr.hold, hr = spr.hold;
    if (fin) { rl = a - 1.3 + 2.1 * (1 - k); rr = a + 1.3 - 2.1 * (1 - k); hl = hr = spr.hold + 4 * k; }          // 最後一擊：兩手交叉斬下
    else if (wind >= 0 && wind < 0.32) { var wk = wind / 0.32; rl = a - 0.6 - 1.0 * wk; rr = a + 0.6 + 1.0 * wk; hl = hr = spr.hold - 2 * wk; }   // 兩手往後拉滿
    else {
      rl = a - 0.55; rr = a + 0.55;
      if (k > 0) { if (side > 0) { rr = a + 1.2 - 2.0 * (1 - k); hr += 3 * k; } else { rl = a - 1.2 + 2.0 * (1 - k); hl += 3 * k; } }   // 剛砍下去的那一隻從外往內掃過去
    }
    drawSprite(spr, x, y, rl, hl, true);
    drawSprite(spr, x, y, rr, hr, false);
    if (k > 0) {                                           // 刀光
      g.globalAlpha = 0.8 * k; g.fillStyle = fin ? '#ffffff' : '#ff2a3c';
      var ra = fin ? a : (side > 0 ? rr : rl), cx = x + Math.cos(ra) * 12, cy = y + Math.sin(ra) * 12;
      FX.pline(g, cx - Math.cos(ra + 1.2) * 6, cy - Math.sin(ra + 1.2) * 6, cx + Math.cos(ra + 1.2) * 6, cy + Math.sin(ra + 1.2) * 6);
      g.globalAlpha = 1;
    }
  }

  function drawGrabFists(e, v, now, x, y) {
    if (v.grabCode === 6) { drawFlay(e, v, now, x, y); return; }
    var a = e.aim, sk = skillOf(v.grabCode) || SK.barrage, t = now - v.grabT, pt = now - v.punchT;
    var times = (sk && sk.hitTimes) || [], next = -1, i, extL = 2, extR = 2, bigL = false, bigR = false;
    for (i = 0; i < times.length; i++) if (times[i] > t) { next = times[i] - t; break; }
    var side = v.punchSide || 1, lastOne = next >= 0 && i === times.length - 1;
    if (pt >= 0 && pt < 0.16) {                                   // 剛打中：這隻手伸到底
      var k = 1 - pt / 0.16, reach = v.punchFin ? 10 : 8;
      if (side > 0) { extR = 2 + reach * k; bigR = true; } else { extL = 2 + reach * k; bigL = true; }
      if (v.punchFin) { extL = extR = 2 + reach * k; bigL = bigR = true; }
    } else if (next >= 0 && next < (lastOne ? 0.45 : 0.22)) {     // 判定前：把下一拳往後、往上舉
      var raise = 1 - next / (lastOne ? 0.45 : 0.22);
      if (lastOne) { extL = extR = 1 - 4 * raise; }
      else if (side > 0) extL = 1 - 3 * raise; else extR = 1 - 3 * raise;
    } else if (v.grabCode === 1) {                                // 拳環暴揍：判定之間是連續快拳
      var ph = t * 12, c = Math.floor(ph), f = ph - c, jab = f < 0.5 ? f * 2 : 2 - f * 2;
      if (c & 1) extR = 2 + 5 * jab; else extL = 2 + 5 * jab;
    } else {                                                      // 痛扁在地：壓著對方，手微微晃動
      extL = 3 + Math.sin(t * 9) * 0.8; extR = 3 - Math.sin(t * 9) * 0.8;
    }
    drawFist(x, y, a, extL + 4, -3, bigL);
    drawFist(x, y, a, extR + 4, 3, bigR);
  }

/*
   * 戟與盾（溫迪戈）：右手長戟、左手大盾。
   *   平常      盾掛在左前方，長戟斜斜指著前面
   *   攻擊      刺：先往後收再整支刺出去；第三下橫掃。出手時盾往旁邊讓開
   *   舉盾      盾擺到正前方，前面亮起一道 180° 的弧（擋得住的範圍）；長戟收到身側
   *   蓄力      盾放低，長戟舉過肩、往後拉到底、微微發抖，戟尖一團冰光越來越亮
   *   擲出去了  手上只剩盾；右手空著
   *   進食      盾和長戟都垂下來，雙手把東西往嘴裡塞
   */
  function drawGuard(e, v, now, x, y, Wp, spr, swinging, sw, st, total) {
    var fl = e.fl, a = e.aim, flip = Math.cos(a) < 0, shd = spr.shield, bits = charBits(e), k = 0, t;
    var thrown = !!(bits & 2), eating = !!(bits & 4), block = !!(fl & FL.BLOCK), wind = e.act === ACT.CHAR_WIND;
    var rush = !!(fl & FL.ONSLAUGHT), gnaw = e.act === ACT.GNAW;
    // 無止境的飢餓（V0.7.2）：體型越大，盾和長戟拿得越外面（以溫迪戈原本的 1.25 倍為準）
    var ext = charOf(e).look.cast ? -3 : Math.max(0, Math.round((sizeOf(e) - 1.25) * 8));      // 劇本的角色（V0.13）身形比較小，武器拿近一點
    var sRot = a - 0.95, sHold = 9 + ext, hRot = a + 0.3, hHold = spr.hold + 3 + ext, lift = 0;
    if (wind) {
      var ck = charSkillOf(e, 'hurl');
      k = clamp01((now - v.chargeT) / ((ck && ck.charge) || 1));
      sRot = a - 1.5; sHold = 8 + ext;
      hRot = a + 0.08 + (Math.random() - 0.5) * 0.12 * k; hHold = spr.hold + 3 + ext - 11 * k * (2 - k); lift = Math.round(3 * k);
    } else if (block) {
      sRot = a; sHold = 11 + ext; hRot = a + 1.05; hHold = spr.hold + 1 + ext;
      // 盾擊（超速進擊中按攻擊鍵）：盾先往回收一點，再整面往前頂出去
      var bk = rush && v.swingBash ? charSkillOf(e, 'onslaught') : null, bt = now - v.swingT;
      if (bk && bt >= 0 && bt < bk.bashWindup + bk.bashActive + 0.14) {
        if (bt < bk.bashWindup) sHold -= 2 * (bt / bk.bashWindup);
        else if (bt < bk.bashWindup + bk.bashActive) sHold += -2 + 9 * ((bt - bk.bashWindup) / bk.bashActive);
        else sHold += 7 * (1 - (bt - bk.bashWindup - bk.bashActive) / 0.14);
      }
    }
    else if (eating || gnaw) { sRot = a - 1.8; sHold = 8 + ext; hRot = a + 1.5; hHold = spr.hold + ext; }
    else if (swinging) {
      var step = sw.chain && sw.chain[v.swingStep], wide = !!(step && step.arc);
      if (!wide) hHold += st < sw.windup ? -(st / sw.windup) * 5 : 13 * (1 - (st - sw.windup) / (total - sw.windup));
      else {
        var half = (sw.arc + step.arc) * Math.PI / 360, s = st < sw.windup ? -1 - 0.35 * (st / sw.windup) : -1.35 + 2.35 * Math.min(1, (st - sw.windup) / sw.active);
        hRot = a + v.swingSide * half * s; hHold += 2;
      }
      sRot = a - 1.3;
    }
    function shield() {
      if (!shd) return;
      g.save(); g.translate(x, y); g.rotate(sRot); g.drawImage(shd.img, Math.round(sHold) - shd.px, -shd.py); g.restore();
    }
    if (!block) shield();
    if (!thrown) drawSprite(spr, x, y - lift, hRot, hHold, flip);
    else { g.fillStyle = handCol; g.fillRect(Math.round(x + Math.cos(a + 0.9) * 8), Math.round(y + Math.sin(a + 0.9) * 8), 2, 2); }
    if (wind && !thrown) {                                 // 戟尖的冰光
      var tx = x + Math.cos(hRot) * (hHold + spr.len), ty = y - lift + Math.sin(hRot) * (hHold + spr.len);
      g.fillStyle = (Math.floor(now * 16) & 1) ? '#ffffff' : '#9fd8ff'; FX.pdisc(g, tx, ty, 1 + 2 * k);
      g.fillStyle = '#dff4ff'; FX.pring(g, tx, ty, 2 + Math.round(3 * k));
    }
    if (eating) {                                          // 雙手輪流往嘴裡塞，手上都是血
      var up = Math.floor(now * 9) & 1, mx = x + Math.cos(a) * 5, my = y + Math.sin(a) * 5 - 2;
      g.fillStyle = handCol; g.fillRect(Math.round(mx - Math.sin(a) * 3), Math.round(my + Math.cos(a) * 3) - up, 2, 2); g.fillRect(Math.round(mx + Math.sin(a) * 3), Math.round(my - Math.cos(a) * 3) - (1 - up), 2, 2);
      g.fillStyle = '#c8102e'; g.fillRect(Math.round(mx), Math.round(my) - up, 2, 2); g.fillStyle = '#ffd0d6'; g.fillRect(Math.round(mx) + up, Math.round(my), 1, 1);
    }
    if (gnaw) {                                            // 主動的食人巫術（V0.7.2）：兩手按住撲倒的人，咬下去的那一下嘴邊噴血
      var gd = 8 + ext, gx = x + Math.cos(a) * gd, gy = y + Math.sin(a) * gd, bite = now - v.punchT, bj = Math.round(Math.sin(now * 20) * 0.6);
      g.fillStyle = handCol;
      g.fillRect(Math.round(gx - Math.sin(a) * 4) - 1, Math.round(gy + Math.cos(a) * 4) - 1 + bj, 2, 2); g.fillRect(Math.round(gx + Math.sin(a) * 4) - 1, Math.round(gy - Math.cos(a) * 4) - 1 - bj, 2, 2);
      g.fillStyle = '#c8102e'; g.fillRect(Math.round(gx - Math.sin(a) * 4), Math.round(gy + Math.cos(a) * 4) + bj, 1, 1); g.fillRect(Math.round(gx + Math.sin(a) * 4), Math.round(gy - Math.cos(a) * 4) - bj, 1, 1);
      if (bite >= 0 && bite < 0.14) {
        var bx = x + Math.cos(a) * (gd - 2), by = y + Math.sin(a) * (gd - 2) - 2;
        g.fillStyle = (Math.floor(now * 30) & 1) ? '#ffd0d6' : '#e5484d'; FX.pdisc(g, bx, by, 2 - Math.floor(bite / 0.07));
      }
    }
    if (block) {
      shield();
      var blink = Math.floor(now * 8) & 1, ba = ((Wp.braceArc || 180) * Math.PI / 360), br = 16 + ext;
      if (rush) {                                          // 超速進擊（V0.7.2）：盾面整片發光，盾前的氣流往兩側、往後吹（對手看得出他在衝）
        var sx = x + Math.cos(a) * (sHold + 2), sy = y + Math.sin(a) * (sHold + 2), pl = Math.floor(now * 14) & 1, i2, j2;
        g.globalAlpha = 0.28 + 0.14 * pl; g.fillStyle = '#9fd8ff'; FX.pdisc(g, sx, sy, 5 + (ext >> 1));
        g.globalAlpha = 0.95; g.fillStyle = pl ? '#ffffff' : '#dff4ff';
        for (t = -0.95; t <= 0.95 + 0.001; t += 0.12) g.fillRect(Math.round(x + Math.cos(a + t) * (sHold + 4)), Math.round(y + Math.sin(a + t) * (sHold + 4)), 1, 1);
        for (i2 = 0; i2 < 6; i2++) {                       // 氣流：從盾的正前方沿著兩側往後流，越往後越淡
          var ph = (now * 2.6 + i2 / 6) % 1, sd = (i2 & 1) ? 1 : -1, ra = sHold + 6 - 2 * ph;
          g.globalAlpha = 0.85 * (1 - ph); g.fillStyle = (i2 % 3) ? '#dff4ff' : '#ffffff';
          for (j2 = 0; j2 < 3; j2++) { var aa = a + sd * (0.35 + 1.9 * ph - 0.13 * j2); g.fillRect(Math.round(x + Math.cos(aa) * ra), Math.round(y + Math.sin(aa) * ra), 1, 1); }
        }
        g.globalAlpha = 1;
      }
      g.globalAlpha = 0.9; g.fillStyle = blink ? '#ffffff' : (rush ? '#dff4ff' : '#9fd8ff');
      for (t = -ba; t <= ba + 0.001; t += 0.09) g.fillRect(Math.round(x + Math.cos(a + t) * br), Math.round(y + Math.sin(a + t) * br), 1, 1);
      g.globalAlpha = 0.45; g.fillStyle = '#5fb0e8';
      for (t = -ba; t <= ba + 0.001; t += 0.18) g.fillRect(Math.round(x + Math.cos(a + t) * (br + 2)), Math.round(y + Math.sin(a + t) * (br + 2)), 1, 1);
      g.globalAlpha = 1;
    }
  }

  function drawWeapon(e, v, now, x, y) {
    var fl = e.fl, a = e.aim, flip = Math.cos(a) < 0, side = flip ? -1 : 1, spr, hold, rot = a, st, k;
    var act = e.act, ck;
    if (PA.Trench && PA.Trench.mans(e.id)) return;                  // V0.73：兩隻手都在重機槍上
    if (PA.Quartet && PA.Quartet.owns(charOf(e), e.w)) return;      // V0.37：武器畫在角色圖裡，長兵器和手上的光在 quartet.js 的 over()
    if (W[e.w] && (W[e.w].body || W[e.w].staff || W[e.w].maw) && (charOf(e).look.tall || charOf(e).look.knight)) return;      // V0.12：暴食的渴望（maw）的巨口是射出去的，手上不畫東西      // 拳腳（V0.9.2）、食腐者之王的黑杖、巨錘（V0.9.5）：動作和武器直接畫在 48×48 的角色圖裡
    handCol = charOf(e).look.skin || SKIN;
    // ---- 按住角色技能瞄準（坍縮）：刀垂在身側，空著的手伸向前方，掌心一顆黑核 ----
    if (act === ACT.CHAR_HOLD) {
      spr = S.weapons[e.w];
      if (spr) drawSprite(spr, x, y, a + side * 2.0, spr.hold - 1, flip);
      var ox2 = x + Math.cos(a) * 8, oy2 = y + Math.sin(a) * 8 - 1, pulse = Math.floor(now * 10) & 1;
      g.fillStyle = handCol; g.fillRect(Math.round(x + Math.cos(a) * 5), Math.round(y + Math.sin(a) * 5), 1, 1);
      g.fillStyle = '#e5484d'; FX.pring(g, ox2, oy2, 3 + pulse);
      g.fillStyle = '#07060b'; FX.pdisc(g, ox2, oy2, 2 + pulse);
      return;
    }
    // ---- 永恆血夜施放中：武器垂在身側，雙手往兩邊張開，掌心各一團血光 ----
    if (act === ACT.CHAR_CAST) {
      spr = S.weapons[e.w];
      if (spr && W[e.w] && !W[e.w].fists) drawSprite(spr, x, y, a + side * 2.2, spr.hold - 2, flip);
      var cb = Math.round(Math.sin(now * 9) * 1), cp = Math.floor(now * 12) & 1;
      g.fillStyle = handCol; g.fillRect(x - 7, y - 4 + cb, 1, 1); g.fillRect(x + 7, y - 4 - cb, 1, 1);
      g.fillStyle = cp ? '#ff6b7a' : '#c8102e'; FX.pdisc(g, x - 8, y - 6 + cb, 1); FX.pdisc(g, x + 8, y - 6 - cb, 1);
      g.fillStyle = '#ffd0d6'; g.fillRect(x - 8, y - 6 + cb, 1, 1); g.fillRect(x + 8, y - 6 - cb, 1, 1);
      return;
    }
    // ---- 全員——處刑！：蓄力時雙拳高舉發抖，空中舉拳，落地一拳插在地上 ----
    if (act === ACT.CHARGE_EXECUTE) {
      ck = chargeK(SK.execute, v, now, fl);
      var jx = (Math.random() - 0.5) * 1.6 * ck;
      drawFist(x + jx, y - 3 - 3 * ck, a, -1, -4, ck >= 1); drawFist(x - jx, y - 3 - 3 * ck, a, -1, 4, ck >= 1);
      return;
    }
    if (act === ACT.AIR) {
      if ((v.airK || 0) < 0.55) { drawFist(x, y - 6, a, 0, -4, true); drawFist(x, y - 6, a, 0, 4, true); }
      else { drawFist(x, y + 5, a, 5, -1, true); drawFist(x, y + 2, a, 2, 3, false); }      // 往下砸的那一拳
      return;
    }
    if (act === ACT.LAND) { drawFist(x, y + 4, a, 6, 0, true); drawFist(x, y + 1, a, 1, 4 * side, false); return; }
    // ---- 炎龍貫拳：蓄力時右拳往後拉、拳頭上有火；出招時整隻手臂打到底 ----
    if (act === ACT.CHARGE_DRAGON) {
      ck = chargeK(SK.dragon, v, now, fl);
      var bx = -2 - 4 * ck + (Math.random() - 0.5) * ck;
      drawFist(x, y, a, 5, -3 * side, false);
      drawFist(x, y, a, bx, 3 * side, true);
      var hx = x + Math.cos(a) * bx - Math.sin(a) * 3 * side, hy = y + Math.sin(a) * bx + Math.cos(a) * 3 * side;
      g.fillStyle = (Math.floor(now * 18) & 1) ? '#ffe9a0' : '#ff9a2e'; FX.pdisc(g, hx, hy, ck >= 1 ? 3 : 1 + ck * 1.5);
      g.fillStyle = '#ffffff'; g.fillRect(Math.round(hx), Math.round(hy), 1, 1);
      return;
    }
    if (act === ACT.DRAGON) {
      drawFist(x, y, a, -3, -3 * side, false);
      drawFist(x, y, a, 12, 2 * side, true);
      var dx0 = x + Math.cos(a) * 14, dy0 = y + Math.sin(a) * 14;
      g.fillStyle = '#ff9a2e'; FX.pdisc(g, dx0, dy0, 4);
      g.fillStyle = (Math.floor(now * 24) & 1) ? '#ffffff' : '#ffe9a0'; FX.pdisc(g, dx0 + Math.cos(a) * 1.5, dy0 + Math.sin(a) * 1.5, 2);
      return;
    }
    // ---- 抽筋剝皮：蓄力時反握匕首舉在肩上，越蓄舉越高 ----
    if (act === ACT.CHARGE_FLAY && W[e.w]) {
      spr = S.weapons[e.w]; if (!spr) return;
      ck = chargeK(SK.flay, v, now, fl);
      rot = a - side * (0.9 + 0.9 * ck) + (Math.random() - 0.5) * 0.2 * ck;
      drawSprite(spr, x, y, rot, spr.hold - 1, flip);
      drawFist(x, y, a, 5 + ck, -3 * side, false);
      return;
    }
    // ---- 開幕（V0.8.1）的處決：兩手都是猩紅的爪，左右交錯砍下去，最後一擊前兩手往後拉滿、交叉斬下 ----
    if (act === ACT.OPENING) { drawOpening(e, v, now, x, y); return; }
    // ---- V0.9.4（血宴君王）：撲擊、咬住、噴血流、升空、蓄力的時候手上不拿武器 ----
    if (act === ACT.POUNCE || act === ACT.FEED) {            // 兩隻手往前伸，指尖是紅的
      var fb = act === ACT.FEED ? Math.sin(now * 20) * 0.8 : 0;
      g.fillStyle = handCol; FX.pdisc(g, x + Math.cos(a) * (10 + fb) - Math.sin(a) * 5, y + Math.sin(a) * (10 + fb) + Math.cos(a) * 5, 1); FX.pdisc(g, x + Math.cos(a) * (10 - fb) + Math.sin(a) * 5, y + Math.sin(a) * (10 - fb) - Math.cos(a) * 5, 1);
      g.fillStyle = '#ff2a3c'; g.fillRect(Math.round(x + Math.cos(a) * 12 - Math.sin(a) * 5), Math.round(y + Math.sin(a) * 12 + Math.cos(a) * 5), 1, 1); g.fillRect(Math.round(x + Math.cos(a) * 12 + Math.sin(a) * 5), Math.round(y + Math.sin(a) * 12 - Math.cos(a) * 5), 1, 1);
      return;
    }
    if (act === ACT.SPRAY) {                                 // 兩手往前一推，掌心對著血流的源頭
      g.fillStyle = handCol; FX.pdisc(g, x + Math.cos(a) * 8 - Math.sin(a) * 4, y + Math.sin(a) * 8 + Math.cos(a) * 4, 1); FX.pdisc(g, x + Math.cos(a) * 8 + Math.sin(a) * 4, y + Math.sin(a) * 8 - Math.cos(a) * 4, 1);
      return;
    }
    if (act === ACT.ALOFT) {                                 // 兩手往兩邊張開
      g.fillStyle = handCol; FX.pdisc(g, x - 12, y - 3 + Math.round(Math.sin(now * 5)), 1); FX.pdisc(g, x + 12, y - 3 - Math.round(Math.sin(now * 5)), 1);
      return;
    }
    if (act === ACT.CHAR_WIND && PA.CHARACTERS.windKinds) {
      var rwk = windOf(e, v);
      if (rwk && PA.CHARACTERS.windKinds[rwk.kind]) {        // 蓄力：武器收起來，雙手捧著一顆越來越大的血珠（噴血流的在身前，升空的舉過頭）
        var rk2 = clamp01((now - v.chargeT) / (rwk.charge || 1)), up2 = rwk.kind !== 'torrent';
        var ox3 = up2 ? x : x + Math.cos(a) * 11, oy3 = up2 ? y - 16 - Math.round(4 * rk2) : y + Math.sin(a) * 11 - 2, rr2 = 2 + Math.round(5 * rk2), gr = !!rwk.grand;
        g.fillStyle = handCol; FX.pdisc(g, ox3 - (up2 ? 5 : -Math.sin(a) * 4), oy3 + (up2 ? 5 : Math.cos(a) * 4), 1); FX.pdisc(g, ox3 + (up2 ? 5 : -Math.sin(a) * 4), oy3 + (up2 ? 5 : -Math.cos(a) * 4), 1);
        g.globalAlpha = 0.3 + 0.2 * rk2; g.fillStyle = gr ? FX.GOLD[2] : '#ff2a3c'; FX.pdisc(g, ox3, oy3, rr2 + 3);
        g.globalAlpha = 1; g.fillStyle = FX.CRIMSON[4]; FX.pdisc(g, ox3, oy3, rr2 + 1);
        g.fillStyle = '#c8102e'; FX.pdisc(g, ox3, oy3, rr2);
        g.fillStyle = (Math.floor(now * 16) & 1) ? '#ffd0d6' : '#ff6b7a'; FX.pdisc(g, ox3 - 1, oy3 - 1, Math.max(1, rr2 - 3));
        g.fillStyle = gr ? FX.GOLD[1] : '#ffffff'; g.fillRect(Math.round(ox3) - 1, Math.round(oy3) - 2, 1, 1);
        return;
      }
    }
    // ---- 拳環暴揍、痛扁在地：空手揍（主動的食人巫術是戟與盾垂下來、兩手按住對方，畫在 drawGuard） ----
    if ((fl & FL.GRAB) && !(act === ACT.GNAW && W[e.w] && styleOf(W[e.w]) === 'guard')) { drawGrabFists(e, v, now, x, y); return; }
    // ---- 超速：雙拳在前往前衝 ----
    if (fl & FL.DASH) { drawFist(x, y, a, 9, -2, true); drawFist(x, y, a, 7, 3, false); return; }

    var wi = e.w, Wp = W[wi];
    if (!Wp) return;
    spr = (fl & FL.EMPOWER) && S.weaponsAlt && S.weaponsAlt[wi] ? S.weaponsAlt[wi] : S.weapons[wi]; if (!spr) return;   // 被角色技能強化中（猩紅之爪）：換成強化的樣子
    hold = spr.hold;
    // ---- 漂浮的武器（V0.8，巫妖的卷軸）：不握在手上，攤開著浮在身邊上下晃；唸咒言時往前一頓、整卷發亮；施法時兩隻骨手舉起來，中間一團靈火 ----
    if (Wp.float) {
      var FP = setPal(e), sb = Math.round(Math.sin(now * 3.1 + v.idle * 5) * 1.4), rec0 = now - v.shotT, kk = rec0 >= 0 && rec0 < 0.2 ? 1 - rec0 / 0.2 : 0;
      var fx = Math.round(x + Math.cos(a) * (5 + 3 * kk) - Math.sin(a) * 8 * side), fy = Math.round(y + Math.sin(a) * (5 + 3 * kk) + Math.cos(a) * 8 * side - 2 + sb);
      g.globalAlpha = 0.22 + 0.1 * Math.sin(now * 4); g.fillStyle = FP[3]; FX.pdisc(g, fx, fy, 7);      // 卷軸周圍一圈淡淡的光
      g.globalAlpha = 1;
      g.drawImage(spr.img, fx - spr.px, fy - spr.py);
      g.fillStyle = (Math.floor(now * 7) & 1) ? FP[0] : FP[1];                                            // 紙上的符文一個一個亮起來
      var gi2 = Math.floor(now * 5) % 6; g.fillRect(fx - 4 + (gi2 % 3) * 3, fy - 2 + (gi2 > 2 ? 2 : 0) * 2, 2, 1);
      if (kk > 0) { g.globalAlpha = kk; g.fillStyle = FP[0]; FX.pring(g, fx, fy, 7 + Math.round(3 * (1 - kk))); g.fillStyle = FP[1]; FX.glyph(g, fx + Math.cos(a) * 9 * (1 - kk), fy + Math.sin(a) * 9 * (1 - kk), Math.floor(now * 20)); g.globalAlpha = 1; }
      var ct0 = now - (v.castT === undefined ? -9 : v.castT);
      if (ct0 >= 0 && ct0 < 0.45) {
        var ck2 = 1 - ct0 / 0.45, hx2 = x + Math.cos(a) * 7, hy2 = y + Math.sin(a) * 7 - 3 - Math.round(2 * ck2), CP = v.castDark ? FX.ARCANE : FX.SOUL;
        g.fillStyle = handCol; g.fillRect(Math.round(hx2 - Math.sin(a) * 4), Math.round(hy2 + Math.cos(a) * 4), 2, 2); g.fillRect(Math.round(hx2 + Math.sin(a) * 4), Math.round(hy2 - Math.cos(a) * 4), 2, 2);
        g.fillStyle = (Math.floor(now * 22) & 1) ? '#ffffff' : CP[1]; FX.pdisc(g, hx2, hy2, 1 + Math.round(2 * ck2));
        g.fillStyle = CP[2]; FX.pring(g, hx2, hy2, 3 + Math.round(3 * ck2));
      }
      return;
    }
    if (Wp.type === 'melee') {
      var sw = W[v.swingW] || Wp, total = sw.windup + sw.active + 0.07, style = styleOf(Wp);
      st = now - v.swingT;
      var swinging = st >= 0 && st < total && v.swingW === wi;
      if (style === 'guard') { drawGuard(e, v, now, x, y, Wp, spr, swinging, sw, st, total); return; }
      if (style === 'shield') {
        hold = (fl & FL.BLOCK) ? 7 : 6;
        if (swinging) hold += st < sw.windup ? -(st / sw.windup) * 2 : 7 * (1 - (st - sw.windup) / (total - sw.windup));   // 盾擊：往前頂
        drawSprite(spr, x, y, a, hold, false);
        if (fl & FL.BLOCK) {                              // 舉盾時盾面亮起
          var px = Math.cos(a) * (hold + 3), py = Math.sin(a) * (hold + 3), nx = -Math.sin(a) * 5, ny = Math.cos(a) * 5;
          g.fillStyle = (Math.floor(now * 8) & 1) ? '#cfe9ff' : '#9fd0e8';
          FX.pline(g, x + px - nx, y + py - ny, x + px + nx, y + py + ny);
        }
        return;
      }
      if (style === 'fists') {                            // 拳頭：左右手輪流出拳，收尾那一下兩手伸更遠
        var ps = v.swingSide || 1, reach = v.swingFin ? 9 : 6, ext = swinging ? punchExt(st, sw.windup, sw.active, reach) : 0;
        var eL = 4 + (ps < 0 ? ext : (swinging ? -1 : 0)), eR = 4 + (ps > 0 ? ext : (swinging ? -1 : 0));
        if (!swinging) { eL += Math.sin(now * 5 + v.idle) * 0.5; eR -= Math.sin(now * 5 + v.idle) * 0.5; }   // 平常：擺著架式輕輕晃
        drawFist(x, y, a, eL, -3, swinging && ps < 0 && ext > 3 && v.swingFin);
        drawFist(x, y, a, eR, 3, swinging && ps > 0 && ext > 3 && v.swingFin);
        return;
      }
      if (swinging) {
        var step = sw.chain && sw.chain[v.swingStep], wide = !!(step && step.arc);
        if (style === 'stab' || (style === 'thrust' && !wide)) {
          // 匕首：快速突刺；長柄：先往後收再整支刺出去
          var back = style === 'thrust' ? 4 : 1.5, out = style === 'thrust' ? 11 : 6;
          hold += st < sw.windup ? -(st / sw.windup) * back : out * (1 - (st - sw.windup) / (total - sw.windup));
        } else if (style === 'heavy') {
          // 消防斧、鐵鎚：高舉過頭（前搖）→ 用力往下劈（判定）→ 砸到底停一下
          if (st < sw.windup) { k = st / sw.windup; rot = a - side * (0.6 + 1.9 * k * (2 - k)); hold -= 1; }
          else { k = Math.min(1, (st - sw.windup) / sw.active); rot = a - side * (2.5 - 3.1 * k * k); hold += 2 * k; }
        } else {
          // 球棍、武士刀、砍刀、長柄的橫掃：左右橫掃
          var arc = sw.arc + (wide ? step.arc : 0), half = arc * Math.PI / 360, s;
          if (st < sw.windup) s = -1 - 0.35 * (st / sw.windup);
          else s = -1.35 + 2.35 * Math.min(1, (st - sw.windup) / sw.active);
          rot = a + v.swingSide * half * s;
          hold += 1;
        }
      } else if (style === 'heavy') rot = a - side * 0.9;  // 重武器平常扛在肩上
      else if (style === 'sweep') rot = a + side * 0.5;    // 平常斜拿在身側
      drawSprite(spr, x, y, rot, hold, flip);
      return;
    }
    if (Wp.type !== 'gun') { drawSprite(spr, x, y, rot, hold, flip); return; }
    if (Wp.spear) { drawSpearHand(e, v, now, x, y, Wp, spr, flip, side); return; }        // 凝血矛（V0.9.4）：舉在肩上的矛，擲出去之後新的一支慢慢凝出來
    // ---- 槍：後座力大小看武器的 kick，連發武器後座短、單發重武器槍口會上揚 ----
    var rec = now - v.shotT, kick = Wp.kick || 2, dur = Wp.auto ? 0.06 : 0.09 + kick * 0.01;
    if (rec >= 0 && rec < dur) {
      k = 1 - rec / dur;
      hold -= k * Math.max(1.5, kick);
      if (!Wp.auto) rot -= side * k * kick * 0.04;
      else if (kick >= 2.5) rot += (Math.random() - 0.5) * 0.08;                                     // 輕機槍：槍身抖動
    }
    if (fl & FL.RELOAD) { rot = a + side * 0.75; hold += Math.sin(now * 16) * 0.8 - 1; }             // 裝填：槍口朝下、手在動
    drawSprite(spr, x, y, rot, hold, flip);
  }

  /*
   * 凝血矛（V0.9.4）：平常舉在肩上、矛尖朝著準心，微微上下晃；擲出去的那一下手往前一甩（手上是空的），
   * 接著新的一支從握著的地方往矛尖一截一截凝出來（凝好就是下一次可以擲的時候）。
   */
  function drawSpearHand(e, v, now, x, y, Wp, spr, flip, side) {
    var a = e.aim, rec = now - v.shotT, cd = Wp.cooldown || 0.6, hold = spr.hold, frac = 1, k = 0;
    if (rec >= 0 && rec < cd) { k = rec < 0.12 ? 1 - rec / 0.12 : 0; frac = rec < 0.14 ? 0 : Math.min(1, (rec - 0.14) / Math.max(0.1, cd - 0.2)); }
    var bob = Math.round(Math.sin(now * 3 + v.idle * 4) * 0.8), hx = x - Math.sin(a) * 6 * side, hy = y + Math.cos(a) * 6 * side - 5 + bob, w = Math.max(0, Math.round(spr.img.width * frac));
    if (w > 0) {
      g.save(); g.translate(Math.round(hx), Math.round(hy)); g.rotate(a);
      g.drawImage(spr.img, 0, 0, w, spr.img.height, Math.round(hold - 6) - spr.px, -spr.py, w, spr.img.height);
      if (frac < 1) { g.fillStyle = (Math.floor(now * 20) & 1) ? '#ffffff' : '#ff6b7a'; g.fillRect(Math.round(hold - 6) - spr.px + w - 1, -2, 2, 4); }      // 正在凝出來的那一截發亮
      g.restore();
    }
    g.fillStyle = handCol;
    g.fillRect(Math.round(hx + Math.cos(a) * (hold - 6 + 6 * k)), Math.round(hy + Math.sin(a) * (hold - 6 + 6 * k)), 2, 2);
  }

  /*
   * 血宴君王（V0.9.4）腳下的東西（畫在人的下面）。狀態都在快照的角色狀態裡（大家都看得到）：
   *   一個慢慢轉的血紋章；暴君的脈搏——一圈跟著心跳脹縮的虛線，層數越多跳得越快，疊滿變金色；
   *   血稅——幾層就有幾顆血滴繞著腳邊轉，疊滿整圈變成金色、轉得很快（快要冊封了）；
   *   不墜王座——腳下一片金光，外面一圈是抽血的範圍
   */
  function drawRegalGround(e, x, y, now) {
    var C = PA.CHARACTERS, c = charOf(e), bits = e.ps || 0, hv = C.harvestOfBits(c, bits), fu = C.furyOfBits(c, bits), ud = C.undyingOfBits(c, bits), H = c.harvest, i, a;
    g.globalAlpha = 0.42 + 0.12 * Math.sin(now * 2.2); FX.sigil(g, x, y + 6, 15, now * 0.7, FX.CRIMSON[3], FX.CRIMSON[4], 7, true);      // 腳下的血紋章（金色半透明疊在地上會變成土黃，所以只用紅的）
    if (fu) {
      var bt = (now * (1 + 0.35 * fu)) % 1, bk = bt < 0.15 ? bt / 0.15 : Math.max(0, 1 - (bt - 0.15) / 0.5);
      g.globalAlpha = 0.25 + 0.5 * bk; g.fillStyle = c.fury && fu >= c.fury.max ? FX.GOLD[2] : '#ff2a3c'; dring(x, y + 6, 18 + Math.round(3 * bk), 2, now * 10);
    }
    if (hv && H) {
      var full = hv >= H.max;
      for (i = 0; i < hv; i++) {
        a = now * (full ? 2.6 : 0.9) + i * 6.2832 / H.max;
        var hx = Math.round(x + Math.cos(a) * 22), hy = Math.round(y + 6 + Math.sin(a) * 11);
        g.globalAlpha = 0.95; g.fillStyle = full ? (((i + Math.floor(now * 10)) & 1) ? FX.GOLD[1] : FX.GOLD[2]) : '#c8102e'; g.fillRect(hx, hy, 2, 2);
        g.fillStyle = full ? '#ffffff' : '#ff6b7a'; g.fillRect(hx, hy, 1, 1);
      }
    }
    if (ud && c.undying) {
      g.globalAlpha = 0.2 + 0.1 * Math.sin(now * 12); g.fillStyle = FX.GOLD[2]; FX.pdisc(g, x, y + 6, 17);
      g.globalAlpha = 0.85; g.fillStyle = (Math.floor(now * 12) & 1) ? FX.GOLD[1] : '#ff2a3c'; dring(x, y, c.undying.radius, 3, now * 16);
      g.globalAlpha = 0.4; g.fillStyle = FX.CRIMSON[4]; dring(x, y, c.undying.radius - 3, 3, -now * 12);
    }
    g.globalAlpha = 1;
  }
  /*
   * 血宴君王身上的東西（畫在人的上面）：王冠外面一圈金紅交錯的血光環；溢血護盾——身邊一層血膜和繞著的血珠；
   * 不墜王座——頭上一頂發光的王冠、一道金光；升空時（苛政／暴政）身上垂下來扭動的長鞭、（環列儀仗）周身一圈長槍，射出去之後重新凝出來
   */
  function drawRegalTop(e, v, x, y, now) {
    var C = PA.CHARACTERS, c = charOf(e), bits = e.ps || 0, ov = C.overflowOfBits(c, bits), ud = C.undyingOfBits(c, bits), i, a;
    if (ov) {
      g.globalAlpha = 0.07; g.fillStyle = '#ff2a3c'; FX.pdisc(g, x, y - 2, 17);
      g.globalAlpha = 0.55 + 0.2 * Math.sin(now * 5); g.fillStyle = '#ff6b7a'; FX.pring(g, x, y - 2, 18);
      g.globalAlpha = 0.3; g.fillStyle = '#c8102e'; FX.pring(g, x, y - 2, 19);
      g.globalAlpha = 0.95;
      for (i = 0; i < 5; i++) { a = -now * 2.4 + i * 1.2566; g.fillStyle = i & 1 ? '#ffd0d6' : '#ff2a3c'; g.fillRect(Math.round(x + Math.cos(a) * 18), Math.round(y - 2 + Math.sin(a) * 18), 2, 1); }
    }
    if (ud) {
      var cy = y - 31 + Math.round(Math.sin(now * 6) * 1.2);
      g.globalAlpha = 0.14 + 0.08 * Math.sin(now * 14); g.fillStyle = FX.GOLD[1];
      for (i = 0; i < 26; i++) g.fillRect(x - 3 - (i >> 3), cy + i, 7 + (i >> 2), 1);
      g.globalAlpha = 1; g.fillStyle = '#14121c'; g.fillRect(x - 6, cy - 4, 13, 8);
      g.fillStyle = FX.GOLD[3]; g.fillRect(x - 5, cy, 11, 3);
      g.fillStyle = FX.GOLD[2]; g.fillRect(x - 5, cy, 11, 1); g.fillRect(x - 5, cy - 3, 2, 3); g.fillRect(x - 1, cy - 3, 3, 3); g.fillRect(x + 4, cy - 3, 2, 3);
      g.fillStyle = (Math.floor(now * 10) & 1) ? '#ffffff' : '#ff2a3c'; g.fillRect(x - 3, cy + 1, 1, 1); g.fillRect(x, cy + 1, 1, 1); g.fillRect(x + 3, cy + 1, 1, 1);
    }
    if (e.act === ACT.ALOFT) {
      var k = chanOf(e, v);
      if (k && k.kind === 'pikes') {                       // 周身一圈長槍：射出去的那一下不見，接著重新凝出來
        var since = now - (v.volT > 0 ? v.volT : -9), grow = Math.min(1, since / Math.max(0.15, (k.interval || 0.5) * 0.8)), base = v.volA || 0;
        for (i = 0; i < k.count; i++) {
          a = base + i * 6.2832 / k.count;
          var r0 = 11, r1 = 11 + 9 * grow;
          g.globalAlpha = 1; g.fillStyle = FX.CRIMSON[4]; FX.pline(g, x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * r1, y + Math.sin(a) * r1);
          g.fillStyle = grow >= 1 ? '#ffd0d6' : '#ff2a3c'; g.fillRect(Math.round(x + Math.cos(a) * r1), Math.round(y + Math.sin(a) * r1), 1, 1);
        }
        g.globalAlpha = 0.6; g.fillStyle = FX.GOLD[2]; dring(x, y, 10, 2, -now * 14);
      } else if (k) {                                      // 垂下來扭動的長鞭（真的抽出去的那幾條另外畫，在 FX.lash）
        var n = k.grand ? 9 : 5;
        for (i = 0; i < n; i++) {
          a = i * 6.2832 / n + Math.sin(now * 1.7 + i) * 0.5;
          var len = 13 + 5 * Math.sin(now * 4 + i * 2.2), mx = x + Math.cos(a) * len * 0.5 + Math.sin(now * 6 + i) * 3, my = y + 6 + Math.abs(Math.sin(a)) * 3;
          g.globalAlpha = 0.9; g.fillStyle = FX.CRIMSON[4]; FX.pline(g, x + Math.cos(a) * 5, y + 2, mx, my);
          g.fillStyle = k.grand && (i & 1) ? FX.GOLD[2] : '#ff2a3c'; FX.pline(g, mx, my, x + Math.cos(a) * len, y + 12 + Math.sin(a) * len * 0.4);
        }
        if (k.grand) { g.globalAlpha = 0.5 + 0.2 * Math.sin(now * 9); g.fillStyle = FX.GOLD[2]; FX.pring(g, x, y - 2, 20 + (Math.floor(now * 10) & 1)); }
      }
      g.globalAlpha = 1;
    }
    g.globalAlpha = 1;
  }
  // 夜翼君臨飛行中（V0.9.4）：人不見了，換成一片拍著的大紅翼，後面跟著幾隻小蝙蝠；地上一個大影子
  function drawWings(e, now) {
    var x = Math.round(e.x), y = Math.round(e.y), fr = S.wingsBig ? S.wingsBig() : (S.wings ? S.wings() : null), f = Math.floor(now * 14) & 1, j, ux = Math.cos(e.aim), uy = Math.sin(e.aim);
    g.fillStyle = 'rgba(10,8,16,0.4)'; g.fillRect(x - 16, y + 5, 33, 4); g.fillRect(x - 11, y + 9, 23, 2);
    for (j = 4; j >= 1; j--) {
      var bx = Math.round(x - ux * 8 * j + Math.sin(now * 21 + j * 2.1) * 4), by = Math.round(y - 14 - uy * 8 * j + Math.cos(now * 17 + j * 1.3) * 3), up = (Math.floor(now * 18 + j) & 1) ? -1 : 0;
      g.globalAlpha = 0.9 - j * 0.14;
      g.fillStyle = '#8c1220'; g.fillRect(bx - 3, by + up, 3, 1); g.fillRect(bx + 1, by + up, 3, 1);
      g.fillStyle = '#1c1a24'; g.fillRect(bx, by, 1, 2);
    }
    g.globalAlpha = 1;
    if (fr) g.drawImage(fr[f], x - (fr[f].width >> 1), y - 16 - (fr[f].height >> 1));
    else { g.fillStyle = '#c8102e'; g.fillRect(x - 14, y - 16, 29, 3); g.fillStyle = '#0c0a16'; g.fillRect(x - 2, y - 18, 5, 7); }
    g.globalAlpha = 0.5; g.fillStyle = '#ff2a3c'; FX.pring(g, x, y - 16, (fr ? (fr[f].width >> 1) + 2 : 17) + f);
    g.globalAlpha = 0.35; g.fillStyle = FX.GOLD[2]; dring(x, y - 16, (fr ? (fr[f].width >> 1) + 5 : 20), 3, now * 20);
    g.globalAlpha = 1;
  }
  /*
   * 血宴君王這一類角色放在地上的東西（畫在人的下面，Render.draw 在畫人之前呼叫一次）：
   *   地上的血跡（被動 harvest）；蓄力中的預警（傾杯成河的路徑、升空的技能會打到的範圍）；
   *   噴出來的血流；升空時腳下的範圍；血繭底下的法陣
   */
  function drawMonarchGround(st) {
    var now = st.now, cam = st.cam, MAP = PA.MAP, i, e, v, k, myId = PA.Net ? PA.Net.myId : 0;
    var ss = st.stains;
    if (ss && ss.length) for (i = 0; i < ss.length; i++) {
      var s0 = ss[i], left = s0.until - st.stainNow, age = st.stainNow - s0.born;
      if (left <= 0 || s0.x < cam.x - 10 || s0.y < cam.y - 10 || s0.x > cam.x + View.w + 10 || s0.y > cam.y + View.h + 10) continue;
      if (left < 2 && (Math.floor(now * 8) & 1)) continue;                                 // 快消失了：一閃一閃
      var mine = s0.o === myId, grow = Math.min(1, 0.4 + age / 0.25), sx = Math.round(s0.x), sy = Math.round(s0.y), pu = Math.floor(now * 4 + s0.id) & 1;
      g.globalAlpha = 0.9; g.fillStyle = '#5a0c18'; FX.pdisc(g, sx, sy, Math.round(4 * grow));
      g.fillStyle = '#8c1220'; FX.pdisc(g, sx, sy, Math.round(3 * grow));
      g.fillStyle = mine ? '#ff2a3c' : '#c8102e'; FX.pdisc(g, sx - 1, sy - 1, 1);
      g.fillStyle = mine ? (pu ? '#ffffff' : FX.GOLD[1]) : '#ff6b7a'; g.fillRect(sx - 1, sy - 2 + (pu ? 0 : -1), 1, 1);
      if (mine) { g.globalAlpha = 0.45 + 0.3 * Math.sin(now * 6 + s0.id); g.fillStyle = FX.GOLD[2]; dring(sx, sy, 6, 1, now * 8); }      // 自己收得到的：外面一圈金色的虛線
    }
    g.globalAlpha = 1;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive) continue; v = st.vis[e.id]; if (!v) continue;
      if (e.act === ACT.CHAR_WIND) {
        k = windOf(e, v);
        if (!k || !PA.CHARACTERS.windKinds || !PA.CHARACTERS.windKinds[k.kind]) continue;
        var ck = clamp01((now - v.chargeT) / (k.charge || 1));
        if (k.kind === 'torrent') {
          var len0 = k.range, hit0 = MAP && MAP.raycast ? MAP.raycast(e.x, e.y, e.x + Math.cos(e.aim) * len0, e.y + Math.sin(e.aim) * len0) : null;
          if (hit0) len0 = Math.max(0, Math.hypot(hit0.x - e.x, hit0.y - e.y));
          FX.drawTorrentAim(g, e.x, e.y, e.aim, len0, k.width, ck, now);
        } else {
          var rr = k.kind === 'lash' ? k.radius : k.range, gold = !!k.grand;
          g.globalAlpha = 0.05 + 0.12 * ck; g.fillStyle = FX.CRIMSON[4]; FX.pdisc(g, e.x, e.y, rr);
          g.globalAlpha = 0.4 + 0.5 * ck; g.fillStyle = ck > 0.8 && (Math.floor(now * 14) & 1) ? '#ffffff' : (gold ? FX.GOLD[2] : '#ff2a3c'); dring(e.x, e.y, rr, 3, now * 14);
          g.globalAlpha = 0.5 * ck; FX.pring(g, e.x, e.y, rr * (1 - ((now * 0.8) % 1)));
          g.globalAlpha = 0.3 + 0.5 * ck; FX.sigil(g, e.x, e.y + 4, 12 + 12 * ck, now * (1 + 3 * ck), gold ? FX.GOLD[2] : FX.CRIMSON[2], FX.CRIMSON[4], 3, false);
        }
        g.globalAlpha = 1;
      } else if (e.act === ACT.SPRAY) {
        k = chanOf(e, v); if (!k || k.kind !== 'torrent') continue;
        var len1 = k.range, hit1 = MAP && MAP.raycast ? MAP.raycast(e.x, e.y, e.x + Math.cos(e.aim) * len1, e.y + Math.sin(e.aim) * len1) : null;
        if (hit1) len1 = Math.max(0, Math.hypot(hit1.x - e.x, hit1.y - e.y));
        v.sprayLen = len1;
        FX.drawTorrent(g, e.x, e.y, e.aim, len1, k.width, now, now - (v.chanT > 0 ? v.chanT : now - 1));
      } else if (e.act === ACT.ALOFT) {
        k = chanOf(e, v); if (!k) continue;
        var ar = k.kind === 'lash' ? k.radius : 30, gd = !!k.grand;
        g.globalAlpha = 0.16 + 0.05 * Math.sin(now * 6); g.fillStyle = '#07060b'; FX.pdisc(g, e.x, e.y + 3, ar);
        g.globalAlpha = 0.1; g.fillStyle = FX.CRIMSON[3]; FX.pdisc(g, e.x, e.y + 3, ar * 0.6);
        g.globalAlpha = 0.85; g.fillStyle = (Math.floor(now * 10) & 1) ? (gd ? FX.GOLD[1] : '#ff6b7a') : (gd ? FX.GOLD[2] : '#c8102e'); dring(e.x, e.y + 3, ar, 3, now * 12);
        g.globalAlpha = 0.6; FX.sigil(g, e.x, e.y + 3, Math.min(ar - 4, gd ? 40 : 28), -now * 1.4, gd ? FX.GOLD[2] : FX.CRIMSON[2], FX.CRIMSON[4], 9, false);
        g.globalAlpha = 1;
      } else if (e.act === ACT.COCOON) {
        k = charSkillOf(e, 'cocoon');
        FX.drawCocoon(g, e.x + Math.cos(e.aim) * 6, e.y + Math.sin(e.aim) * 6, now - (v.grabT > 0 ? v.grabT : now), (k && k.duration) || 4, now, false);
      }
    }
  }

  // 被抓住壓在地上的人：畫倒地的圖，挨揍時彈一下、閃白
  function drawDowned(e, v, now) {
    var x = Math.round(e.x), y = Math.round(e.y), color = ((e.cid || e.id) - 1) % 16, ht = now - v.hurtT;
    if (PA.Leviathan && PA.Leviathan.downed(g, e, v, now, x, y, S.char(color, e.ch))) return;      // 站立圖（試做）：躺在地上的那一格，不旋轉
    var img = S.downed ? S.downed(color, e.ch) : S.corpse(color, e.ch), jx = 0, jy = 0;
    if (ht >= 0 && ht < 0.16) {
      var k = (1 - ht / 0.16) * (1.5 + (v.hurtPow || 1));
      jx = Math.round(Math.cos(v.hurtDir) * k); jy = Math.round(Math.sin(v.hurtDir) * k);
    } else if (Math.floor(now * 7 + e.id) % 5 === 0) jx = 1;                       // 掙扎
    g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 8, y + 4, 17, 3);
    if (ht >= 0 && ht < 0.07) {
      var wkey = img.width + ':' + color + ':' + (e.ch || 0), wh = downWhite[wkey];
      if (!wh) {
        wh = downWhite[wkey] = document.createElement('canvas'); wh.width = img.width; wh.height = img.height;
        var wg = wh.getContext('2d'); wg.drawImage(img, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#ffffff'; wg.fillRect(0, 0, wh.width, wh.height);
      }
      img = wh;
    }
    g.save(); g.translate(x + jx, y + jy); g.rotate(v.downAng || 0);
    g.drawImage(img, -(img.width >> 1), -(img.height >> 1)); g.restore();
    // 頭上轉星星：動彈不得
    g.fillStyle = '#f2c037';
    for (var i = 0; i < 3; i++) { var an = now * 9 + i * 2.094; g.fillRect(Math.round(x + Math.cos(an) * 5), Math.round(y - 9 + Math.sin(an) * 2), 1, 1); }
  }

  // 紅翼蝠王飛行中：人不見了，換成一隻拍著紅色翅膀的蝙蝠，後面跟著幾隻小的；地上只剩一個小影子
  function drawBat(e, now) {
    var x = Math.round(e.x), y = Math.round(e.y), fr = S.bats ? S.bats() : null, f = Math.floor(now * 18) & 1, j;
    var ux = Math.cos(e.aim), uy = Math.sin(e.aim);
    g.fillStyle = 'rgba(10,8,16,0.4)'; g.fillRect(x - 3, y + 5, 7, 2);
    for (j = 3; j >= 1; j--) {
      var bx = Math.round(x - ux * 6 * j + Math.sin(now * 21 + j * 2.1) * 2), by = Math.round(y - 9 - uy * 6 * j + Math.cos(now * 17 + j * 1.3) * 2);
      var up = (Math.floor(now * 18 + j) & 1) ? -1 : 0;
      g.globalAlpha = 0.9 - j * 0.15;
      g.fillStyle = '#8c1220'; g.fillRect(bx - 2, by + up, 2, 1); g.fillRect(bx + 1, by + up, 2, 1);
      g.fillStyle = '#1c1a24'; g.fillRect(bx, by, 1, 1);
    }
    g.globalAlpha = 1;
    if (fr) g.drawImage(fr[f], x - 6, y - 13);
    else { g.fillStyle = '#e5484d'; g.fillRect(x - 5, y - 10, 11, 2); g.fillStyle = '#1c1a24'; g.fillRect(x - 1, y - 11, 3, 4); }
  }

  function drawPlayer(e, v, now) {
    var x = Math.round(e.x), y = Math.round(e.y), fl = e.fl;
    var ST = PA.Story && PA.Story.on ? PA.Story : null, stp = ST ? ST.posed(e.id) : 0, low = !!stp && (stp === SPOSE.SIT || stp === SPOSE.EAT || stp === SPOSE.DRINK || stp === SPOSE.GROUND || stp === SPOSE.GULP), bare = !!ST && (!(ST.sy && ST.sy.ar) || low || stp === SPOSE.KNEEL);      // 劇本（V0.13）：沒有要打、或蹲著坐著的時候，武器不拿在手上
    if (ST && charOf(e).look.cast) { ST.actor(g, e, v, now, function (wx, wy) { drawWeapon(e, v, now, wx, wy); }); return; }      // 劇本裡的人：姿勢很多，自己一套圖
    if (PA.MAP.casino && PA.CasinoLaw) { if (PA.CasinoLaw.actor(g, e, v, now)) return; bare = bare || PA.CasinoLaw.sheathed(e.id); }      // V0.56：警衛、換了裝的人；武器收著不畫
    if (e.act === ACT.BAT) { if (charOf(e).flight && charOf(e).flight.burstRadius > 0) drawWings(e, now); else drawBat(e, now); return; }      // V0.9.4：落地會炸開的飛行（夜翼君臨）是一片大紅翼
    if (PA.Yule && PA.Yule.hidden(e)) return;              // 被禮物盒吞進去了（V0.21，任何角色）：只看得到盒子
    if (PA.Masque && PA.Masque.hidden(e)) return;          // 環繞中（V0.43）：只看得到殘影
    if (PA.Kennel && PA.Kennel.hidden(e)) return;          // 坐在車裡（V0.64，任何角色）：只看得到車
    var bossCk = null;
    if (e.act === ACT.COCOON && charOf(e).boss) { bossCk = charSkillOf(e, 'cocoon'); }      // Boss（V0.10）：牠站在繭的旁邊（打得到），只有被抓的人包在裡面
    else if (e.act === ACT.COCOON) {                       // 血繭（V0.9.4）：兩個人都包在裡面，只畫繭
      var ck0 = charSkillOf(e, 'cocoon');
      FX.drawCocoon(g, e.x + Math.cos(e.aim) * 6, e.y + Math.sin(e.aim) * 6, now - (v.grabT > 0 ? v.grabT : now), (ck0 && ck0.duration) || 4, now, true);
      return;
    }
    var carBody = !!charOf(e).vehicle && !!PA.Kennel;      // V0.64：車沒有倒在地上的樣子，被壓制、被撲倒照樣畫車
    if ((fl & FL.DOWN) && !carBody) { if (inCocoon(v)) return; drawDowned(e, v, now); return; }
    if (PA.Guise && PA.Guise.toppled(e) && !carBody) { drawDowned(e, v, now); return; }      // 被四足奔行撲倒（V0.17，任何角色）：倒在地上
    var hlv = hungerLv(e), ch = S.char(((e.cid || e.id) - 1) % 16, e.ch, hlv);      // 外套顏色看玩家編號，造型看角色；溫迪戈再看飢餓的等級（V0.7.2：越高越大、越猙獰）
    var cell = ch.cell || 16, half = cell >> 1, tall = !!ch.tall, big = cell > 16 && !tall, huge = cell > 24 && !tall, wide = ch.quartet ? 9 : (big ? 3 : 0), cdef = charOf(e), cbits = charBits(e), lift = liftOf(e);      // 體型大的角色（溫迪戈）：圖是 24×24，飢餓第 2 級起 32×32
    var up = tall ? (ch.up || 0) : 0;                      // 高個子角色的圖如果不是俯視（位置在腳底）：身上的東西（流血、寒氣、血晶）要往上移到胸口。V0.9.3 起是俯視，0      // 俯視的半人馬（V0.9.5）也是 0
    var dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8;
    if (ch.stand) dir = PA.Leviathan.row(e, v);            // 站立圖（試做）：正面、背面、側面
    var pose = v.moving ? 2 + (Math.floor(v.walk) & 3) : (((now * 1.6 + v.idle) % 2) < 1 ? 0 : 1);
    if (ST && (!tall || ch.quartet) && ST.shed(g, e, x, y, now, ch, dir, pose)) return;      // 劇本（V0.15）：外層剝落的那幾秒
    var ht = now - v.hurtT, ox = 0, oy = 0, k;
    // 受擊：往被打的方向頓一下，傷害越高頓得越遠；硬直期間身體一直往後仰
    if (ht >= 0 && ht < 0.2) { k = Math.pow(1 - ht / 0.2, 1.6) * (2 + (v.hurtPow || 1) * 1.1); ox = Math.round(Math.cos(v.hurtDir) * k); oy = Math.round(Math.sin(v.hurtDir) * k); }
    else if (fl & FL.FLINCH) { ox = Math.round(Math.cos(v.hurtDir)); oy = Math.round(Math.sin(v.hurtDir)); }
    if ((fl & FL.GRAB) && !tall) { ox += Math.round(Math.cos(e.aim) * 2); oy += Math.round(Math.sin(e.aim) * 2) + 1; pose = 0; }     // 壓制姿勢：整個人往前壓低
    var act = e.act, airH = act === ACT.AIR || act === ACT.VAULT || act === ACT.WRATH ? Math.round(v.airH || 0) : (act === ACT.TOSSED || (PA.Net && PA.Net.lf && PA.Net.lf.length && PA.Bulwark && PA.Bulwark.liftH(e, v, now) > 0) ? riseOf(e, v, now) : 0);      // WRATH（V0.12）：躍起俯衝，一樣是一道拋物線      // VAULT（V0.9.5）：高舉巨錘躍起，姿勢由 tallPose 挑
    if (act === ACT.AIR) { dir = (v.airK || 0) < 0.6 ? (Math.floor(now * 16) & 7) : dir; pose = 2 + (Math.floor(now * 20) & 3); oy -= airH; }   // 空中翻滾，下墜時面向落點
    else if (airH > 0) oy -= airH;
    else if (act === ACT.LAND) { oy += 2; pose = 0; }
    else if (act === ACT.CHARGE_EXECUTE) { oy += 1; pose = 0; ox += Math.round((Math.random() - 0.5) * 1.4 * chargeK(SK.execute, v, now, fl)); }
    else if (act === ACT.DRAGON) { ox += Math.round(Math.cos(e.aim) * 2); oy += Math.round(Math.sin(e.aim) * 2); }
    else if (act === ACT.CHAR_WIND) {                      // 毀滅之戟蓄力：站穩、身體往後仰，越蓄抖得越厲害
      var hk = windOf(e, v), wk = hk ? clamp01((now - v.chargeT) / (hk.charge || 1)) : 0;
      if (hk && PA.CHARACTERS.windKinds && PA.CHARACTERS.windKinds[hk.kind]) { pose = 0; ox += Math.round((Math.random() - 0.5) * 1.6 * wk); if (hk.kind !== 'torrent') oy -= Math.round(4 * wk); }      // V0.9.4：站定發抖；要升空的越蓄越離地
      else if (hk && hk.kind === 'rite') { pose = 0; oy -= Math.round(2 * wk); ox += Math.round((Math.random() - 0.5) * 1.2 * wk); }      // 莊嚴儀式（V0.9.1）：整個人越浮越高，微微發抖
      else { pose = 0; ox += Math.round(-Math.cos(e.aim) * 2 * wk + (Math.random() - 0.5) * 1.4 * wk); oy += Math.round(-Math.sin(e.aim) * 2 * wk); }
    }
    var flo = floatOf(e, v, now);                          // 離地漂浮（V0.8 巫妖）：整個人浮起來，影子留在地上
    oy -= flo;
    var WH = PA.WildHunt, lnH = WH ? WH.launchH(v, now) : 0;      // 被騎馬衝撞撞飛（V0.11，任何角色）：整個人彈起來一下，影子留在地上
    oy -= lnH;
    // V0.9.4（血宴君王）：升空、噴血流（身體往後頂著）、撲出去、咬住、被釘住（整個人被吊起來發抖）
    var alH = aloftH(e, v, now), regal = cdef.look.head === 'regal';
    if (alH) { oy -= alH; pose = 0; }
    if (act === ACT.SPRAY) { pose = 0; ox -= Math.round(Math.cos(e.aim) * 1.5 + (Math.random() - 0.5)); oy -= Math.round(Math.sin(e.aim) * 1.5); }
    else if (act === ACT.POUNCE) { pose = 2 + (Math.floor(now * 30) & 3); ox += Math.round(Math.cos(e.aim) * 3); oy += Math.round(Math.sin(e.aim) * 3) - 2; }
    else if (act === ACT.FEED) { var fbt = now - v.punchT, fbk = fbt >= 0 && fbt < 0.16 ? 1 - fbt / 0.16 : 0; pose = 0; ox += Math.round(Math.cos(e.aim) * (2 + 2 * fbk)); oy += Math.round(Math.sin(e.aim) * (2 + 2 * fbk)) + 1; }
    if (PA.CHARACTERS.pinOfBits(e.ps)) { pose = 0; oy -= 3; ox += (Math.floor(now * 22) & 1) ? 1 : -1; }
    if ((fl & FL.FEAR) && (Math.floor(now * 16) % 3 === 0)) ox += (Math.floor(now * 8) & 1) ? 1 : -1;      // 混亂：整個人不時抖一下
    if (cbits & 4) { pose = 0; ox += Math.round(Math.cos(e.aim) * 1.5); oy += Math.round(Math.sin(e.aim) * 1.5) + (Math.floor(now * 9) & 1); }      // 進食：整個人往前趴下去，一口一口咬
    if (ST && (stp === SPOSE.KNEEL || stp === SPOSE.EAT || stp === SPOSE.DRINK)) { pose = 0; ox += Math.round(Math.cos(e.aim) * 1.5); oy += Math.round(Math.sin(e.aim) * 1.5) + (stp === SPOSE.KNEEL || (now % 1.3) < 0.7 ? Math.floor(now * 9) & 1 : 0); }      // 劇本（V0.13）：蹲在那裡、坐著吃東西，身體微微地動
    if (low) pose = 0;
    if (ST && stp === SPOSE.GULP) { ox -= Math.round(Math.cos(e.aim) * 1.5); oy -= Math.round(Math.sin(e.aim) * 1.5); }      // 仰頭喝：身體往後靠
    if (ST) { k = ST.nudge(e.id, now); ox += Math.round(Math.cos(e.aim) * k); oy += Math.round(Math.sin(e.aim) * k); }      // 敲門、撞門：整個人往前一頓
    if (act === ACT.OPENING) {                             // 開幕（V0.8.1）：整個人壓在對方身上，每砍一刀往前一頓
      var ot = now - v.punchT, ok2 = ot >= 0 && ot < 0.16 ? 1 - ot / 0.16 : 0;
      pose = 0; ox += Math.round(Math.cos(e.aim) * (1 + 2 * ok2)); oy += Math.round(Math.sin(e.aim) * (1 + 2 * ok2));
    }
    if (act === ACT.GNAW) {                                // 主動的食人巫術（V0.7.2）：撲在對方身上，每咬一口頭往前一頓
      var bt = now - v.punchT, bk2 = bt >= 0 && bt < 0.16 ? 1 - bt / 0.16 : 0;
      pose = 0; ox += Math.round(Math.cos(e.aim) * (2 + 2 * bk2)); oy += Math.round(Math.sin(e.aim) * (2 + 2 * bk2)) + 1;
    }
    if (fl & FL.DASH) {
      pose = 2 + (Math.floor(now * 30) & 3);
      if (now - v.ghostT > (ch.rider || ch.skinwalker || ch.serpent ? 0.07 : 0.03)) {                                                          // 殘影（騎馬衝撞的圖很大，殘影少留幾張、才不會把路上的人蓋住）
        v.ghostT = now;
        if (ch.stand) { /* 站立圖不留殘影 */ } else if (ch.lazy) FX.ghost(ch.frame(dir, PA.Carrion.POSE.MOVE).img, 0, 0, x, y, cell, ch.ax, ch.ay, 0.3);
        else if (tall) FX.ghost(ch.dark || ch.white, (ch.rider ? PA.Rider.POSE.CHARGE : (ch.skinwalker ? PA.Skinwalker.POSE.RUN : (ch.serpent ? PA.Serpent.POSE.WALK + 2 : (ch.quartet ? ch.dash : PA.Tall.POSE.DASH)))) * cell, dir * cell, x, y, cell, ch.ax, ch.ay, ch.rider ? 0.18 : 0.3); else FX.ghost(ch.white, pose * 16, dir * 16, x, y);      // 無頭騎士（V0.11）：殘影是騎馬衝撞的那一格
      }
    }

    // 地面提示：蓄力中的技能會打到哪裡（對手也看得到，才有機會躲）
    if (fl & FL.CHARGE) {
      var full = !!(fl & FL.CHARGED), c, blink = (Math.floor(now * 12) & 1);
      if (act === ACT.CHARGE_FLAY && SK.flay) {
        c = chargeK(SK.flay, v, now, fl);
        drawSector(x, y, e.aim, SK.flay.range + CFG.PLAYER_R, SK.flay.arc, full ? (blink ? '#ffffff' : '#e5484d') : '#e5484d', !full, 0.35 + 0.55 * c);
      } else if (act === ACT.CHARGE_DRAGON && SK.dragon) {
        c = chargeK(SK.dragon, v, now, fl);
        var len = SK.dragon.distanceMin + (SK.dragon.distanceMax - SK.dragon.distanceMin) * c, dd;
        g.globalAlpha = 0.4 + 0.5 * c; g.fillStyle = full ? (blink ? '#ffffff' : '#ff9a2e') : '#ff9a2e';
        for (dd = 12; dd < len; dd += full ? 2 : 4) g.fillRect(Math.round(x + Math.cos(e.aim) * dd), Math.round(y + Math.sin(e.aim) * dd), 1, 1);
        FX.pring(g, x + Math.cos(e.aim) * len, y + Math.sin(e.aim) * len, 3);
      } else if (act === ACT.CHARGE_EXECUTE && SK.execute) {
        c = chargeK(SK.execute, v, now, fl);
        g.globalAlpha = 0.45 + 0.45 * c; g.fillStyle = full ? (blink ? '#ffffff' : '#ff5a5f') : '#ff5a5f';
        FX.pring(g, x, y + 3, full ? 11 + blink : Math.round(20 - 9 * c));
        dring(x, y + 3, 14 + 4 * c, 2, now * 14);
      }
      g.globalAlpha = 1;
    }

    // 按住角色技能瞄準中：腳下一圈暗紅的虛線（對手看得到他在瞄準，但看不到瞄哪裡）
    if (act === ACT.CHAR_HOLD) {
      g.globalAlpha = 0.7; g.fillStyle = '#8c1220'; dring(x, y + 3, ch.quartet ? 17 : 11, 2, now * 16);
      g.fillStyle = '#14121c'; dring(x, y + 3, ch.quartet ? 14 : 8, 2, -now * 16);
      g.globalAlpha = 1;
    }
    // 角色技能的強化作用中：腳下一圈轉動的光（顏色是角色技能的顏色）
    if (fl & FL.BUFF) {
      var bk = charSkillOf(e, 'buff') || charOf(e).ult;      // V0.8.1：開幕的強化也是這個旗標（猩紅色的光）
      g.globalAlpha = 0.55 + 0.25 * Math.sin(now * 10); g.fillStyle = (bk && bk.color) || '#f2c037';
      dring(x, y + 3, ch.quartet ? 16 : 9, 2, now * 18); FX.pring(g, x, y + 3, (ch.quartet ? 13 : 6) + (Math.floor(now * 8) & 1));
      g.globalAlpha = 1;
    }
    // 吸血鬼 V0.7.1：飢餓狂暴中腳下一圈暗紅的火、跟著射速一閃一閃；猩紅之爪中腳下一圈細細的猩紅
    if (fl & FL.FRENZY) {
      var fzp = Math.floor(now * 16) & 1;
      g.globalAlpha = 0.7; g.fillStyle = fzp ? '#ff1f3d' : '#c8102e'; dring(x, y + 3, 17 + fzp, 2, now * 24);
      g.globalAlpha = 0.5; g.fillStyle = '#14121c'; dring(x, y + 3, 14, 2, -now * 20);
      g.globalAlpha = 0.16 + 0.08 * fzp; g.fillStyle = '#ff1f3d'; FX.pdisc(g, x, y + 3, 16);
      g.globalAlpha = 1;
    }
    if (fl & FL.EMPOWER) { g.globalAlpha = 0.55 + 0.2 * Math.sin(now * 12); g.fillStyle = '#ff2a3c'; dring(x, y + 3, 16, 2, now * 14); g.globalAlpha = 1; }
    // 角色被動的增益、減益（吸血鬼的血宴）：每一種都有自己的樣子。這一段畫腳下的，頭上的在 drawStatusTop
    if (e.ps && cdef.passive) { drawStatusGround(e, x, y, now); if (e.ps & 64) ox += (Math.floor(now * 22) & 1) ? 1 : -1; }      // 劇烈的渴望：整個人在發抖
    // 無止境的飢餓（V0.7.2）：腳下一圈暗紅的符文跟著心跳一脹一縮，等級越高圈越大、心跳越快；第 3 級起多一圈往反方向轉，第 4 級整片血光
    if (hlv) {
      var gt = (now * (0.9 + 0.25 * hlv)) % 1, gk = gt < 0.15 ? gt / 0.15 : Math.max(0, 1 - (gt - 0.15) / 0.5), gr = 15 + 3 * hlv, fy2 = y + 3;
      g.globalAlpha = 0.35 + 0.12 * hlv + 0.25 * gk; ringStamp(x, fy2, gr + Math.round(2 * gk), 2, now * 6, '#c8102e');
      if (hlv >= 3) { g.globalAlpha = 0.4; ringStamp(x, fy2, gr + 3, 1, -1, '#14121c'); }
      g.globalAlpha = 0.3; ringStamp(x, fy2, gr - 3, 1, -1, '#8c1220');
      g.globalAlpha = (hlv >= 4 ? 0.2 : 0.08) + 0.1 * gk; discStamp(x, fy2, gr - 4, '#e5484d');
      g.globalAlpha = 1;
    }
    // 超速進擊（V0.7.2）：腳下一圈冰藍的虛線往前轉
    if (fl & FL.ONSLAUGHT) {
      g.globalAlpha = 0.6; g.fillStyle = (Math.floor(now * 12) & 1) ? '#dff4ff' : '#9fd8ff'; dring(x, y + 3, 16 + 2 * hlv, 2, now * 30);
      g.globalAlpha = 1;
    }
    // 站在別人的寒氣裡：腳邊一圈結霜
    if (fl & FL.CHILL) {
      g.globalAlpha = 0.8; g.fillStyle = '#dff4ff'; dring(x, y + 4, 7 + wide, 1, now * 4);
      g.globalAlpha = 0.25; g.fillStyle = '#9fd8ff'; FX.pdisc(g, x, y + 4, 6 + wide);
      g.globalAlpha = 1;
    }
    // V0.8（巫妖）：腳下一個一直慢慢轉的小法陣（顏色看現在是哪一套技能）；被靈線串著、身上有咒印的人腳邊多一圈
    if (cdef.sets && !cdef.craving) {                      // （魅魔也有兩套技能組，但腳下的東西在 allure.js：V0.12）
      var LP = setPal(e);
      g.globalAlpha = 0.42 + 0.12 * Math.sin(now * 3); if (ch.quartet) sigilStamp(x, y + 4, 17, now * 1.1, LP[3], LP[5]); else FX.sigil(g, x, y + 4, 10, now * 1.1, LP[3], LP[5], 0, true);
      g.globalAlpha = 1;
    }
    if (fl & (FL.CURSE1 | FL.CURSE2)) { g.globalAlpha = 0.55; g.fillStyle = FX.SOUL[3]; dring(x, y + 4, 8 + wide, 1, -now * 10); g.globalAlpha = 1; }
    // 食腐者之王：凋零的人腳下一圈枯掉的痕跡；召喚物（食腐者）腳下一圈細線，自己的是灰綠、別人的是骨白
    var wlv = witherLv(fl), RQ = PA.Requiem, souls = RQ && cdef.look.souls, windK = 0;
    if (wlv && RQ) RQ.witherFoot(g, x, y + 5, 7 + wlv + wide + (tall ? (ch.lazy ? 9 : 4) : 0), wlv, now);
    if (cdef.summon) { var rk0 = PA.Net && PA.Net.roster && PA.Net.roster[e.id]; g.globalAlpha = 0.9; g.fillStyle = rk0 && rk0.mo === (PA.Net && PA.Net.myId) ? '#aebfae' : '#f1eddf'; dring(x, y + 4, 7, 2, now * 8); g.globalAlpha = 1; }
    if (souls) {                                           // 食腐者之王：蓄力莊嚴儀式時腳下的大法陣、繞著他盤旋上升的亡魂（繞到後面的先畫）
      if (act === ACT.CHAR_WIND) { var rsk = PA.CHARACTERS.windSkill(cdef); windK = rsk ? Math.max(0.05, clamp01((now - v.chargeT) / (rsk.charge || 1))) : 0; }
      RQ.under(g, x, y, now, windK);
    }
    // 高個子角色（V0.9.2）：姿勢照正在做的事挑；暗黑強襲連擊中整個人是一道黑影，不時留下殘影、位置抖一下
    var shadowForm = false;
    if (tall) {
      pose = tallPose(e, v, now, fl);
      var dsk = (fl & FL.DASH) ? charSkillOf(e, 'dash') : null;
      shadowForm = act === ACT.ASSAULT || !!(dsk && dsk.shadow);
      if (act === ACT.ASSAULT) {
        var apt = now - v.punchT, apk = apt >= 0 && apt < 0.12 ? 1 - apt / 0.12 : 0;
        ox += Math.round(Math.cos(e.aim) * 3 * apk + (Math.random() - 0.5) * 1.6); oy += Math.round(Math.sin(e.aim) * 3 * apk);
        if (now - v.ghostT > 0.05) { v.ghostT = now; FX.ghost(ch.dark, pose * cell, dir * cell, x + ox + Math.round((Math.random() - 0.5) * 8), y + oy + Math.round((Math.random() - 0.5) * 5), cell, ch.ax, ch.ay, 0.2); }
      }
    }
    if (regal) drawRegalGround(e, x, y, now);              // 血宴君王（V0.9.4）：腳下的血紋章、脈搏、血稅、不墜王座
    var lordId = PA.Net && PA.Net.roster && PA.Net.roster[e.id] ? PA.Net.roster[e.id].lord : 0;      // 眷屬（V0.9.4）：腳下一圈金紅的鎖鏈
    if (lordId) { g.globalAlpha = 0.8; g.fillStyle = '#c8102e'; dring(x, y + 4, 8 + wide, 2, now * 9); g.fillStyle = FX.GOLD[2]; dring(x, y + 4, 8 + wide, 2, now * 9 + 2); g.globalAlpha = 1; }
    var inWall = cdef.phase && PA.MAP && PA.MAP.circleBlocked && PA.MAP.circleBlocked(e.x, e.y, CFG.PLAYER_R);      // 穿牆（V0.9.1）：人在牆裡面時半透明
    var sure = !!(PA.Kagura && PA.Kagura.sure(e));          // 三千大世界的無敵（V0.28.1）：六秒都在閃太刺眼，改成穩定的金圈
    if ((fl & FL.INVULN) && !sure && e.act !== PA.ACT.PURGE && (Math.floor(now * 12) & 1)) g.globalAlpha = 0.45;      // 重生無敵：閃爍
    else if (inWall) g.globalAlpha = 0.55;
    // Boss（V0.10）畫大一號：從影子到身上的特效整個放大（腳下標示範圍的圈在前面畫完了，不跟著放大）
    var bz = cdef.boss ? cdef.boss.size : 1;
    if (bz !== 1) { g.save(); g.translate(x, y); g.scale(bz, bz); g.translate(-x, -y); }
    // 影子
    if (airH > 0) {                                       // 在空中：影子留在地上，飛得越高越小
      var shw = Math.max(2, Math.round(5 - airH / 22));
      g.fillStyle = 'rgba(10,8,16,0.45)'; g.fillRect(x - shw, y + 5, shw * 2 + 1, 2);
    } else if (alH > 0) { g.fillStyle = 'rgba(10,8,16,0.4)'; g.fillRect(x - 7, y + 7, 15, 3); g.fillRect(x - 5, y + 10, 11, 1); }      // 升空（V0.9.4）：影子留在地上、小一點
    else if (ch.rider && PA.CHARACTERS.mountedOfBits(e.ps || 0)) { g.fillStyle = 'rgba(10,8,16,0.4)'; FX.pdisc(g, x + Math.round(Math.cos(e.aim) * 7) + 1, y + Math.round(Math.sin(e.aim) * 7) + 3, 8); FX.pdisc(g, x - Math.round(Math.cos(e.aim) * 8) + 1, y - Math.round(Math.sin(e.aim) * 8) + 3, 9); }      // 騎在馬上（V0.11）：影子在整匹馬底下
    else if (ch.wyrm) { g.fillStyle = 'rgba(10,8,16,0.36)'; FX.pdisc(g, x + 1, y + 3, 9); }      // 林德蠕龍（V0.63）：頭和前爪底下一圈；身體在地面那一層另外畫（wyrmfx.js）
    else if (ch.ruyi) { g.fillStyle = 'rgba(190,216,250,0.07)'; FX.pdisc(g, x, y + 3, 17); FX.pdisc(g, x, y + 3, 12); }      // 如意（V0.68）：沒有影子，腳下是一圈很淡的光
    else if (ch.hound) { /* 獵犬（V0.64）：影子跟著車身轉，和車身一起畫（kennel.js 的 body） */ }
    else if (ch.serpent) { /* 環繞世界之蛇（V0.19）：影子是一條盤起來的巨蛇，在地面層就畫好了（leviathan.js） */ }
    else if (ch.knight) { g.fillStyle = 'rgba(10,8,16,0.4)'; FX.pdisc(g, x - Math.round(Math.cos(e.aim) * 6) + 1, y - Math.round(Math.sin(e.aim) * 6) + 2, 10); }      // 俯視的半人馬（V0.9.5）：影子在整個身體底下
    else if (ch.lazy) { g.fillStyle = 'rgba(10,8,16,0.2)'; g.fillRect(x - 13, y + 8, 27, 11); g.fillRect(x - 16, y + 10, 33, 7); g.fillRect(x - 9, y + 19, 19, 2); }      // 食腐者之王（64×64、漂浮）：影子大而淡
    else if (ch.quartet === 'paragon') discStamp(x + 1, y + 6, 25, 'rgba(8,7,12,0.5)');      // 歌利亞勇士（V0.50）
    else if (ch.quartet === 'goliath') discStamp(x + 1, y + 5, 20, 'rgba(8,7,12,0.46)');      // 歌利亞（V0.45）：全角色最大的影子
    else if (ch.quartet === 'antler') discStamp(x + 1, y + 4, 11 + hlv * 2, 'rgba(10,8,16,0.42)');      // 溫迪戈：影子跟著體型變大
    else if (tall && flo > 0) { g.fillStyle = 'rgba(10,8,16,0.2)'; g.fillRect(x - 9, y + 7, 19, 7); g.fillRect(x - 11, y + 8, 23, 5); g.fillRect(x - 6, y + 14, 13, 1); }      // 高個子又漂浮：影子離身體遠一點、淡一點
    else if (tall) { g.fillStyle = 'rgba(10,8,16,0.42)'; g.fillRect(x - 7, y + 7, 15, 4); g.fillRect(x - 6, y + 11, 13, 1); }      // 高個子（48×48）：和體型大的角色一樣壓在身體下緣，寬一點
    else if (cell >= 48) { g.fillStyle = 'rgba(10,8,16,0.45)'; g.fillRect(x - 11, y + 8, 23, 6); g.fillRect(x - 9, y + 14, 19, 1); }      // 48×48 的君王（V0.9.4）：大一號的影子
    else if (flo > 0) { g.fillStyle = 'rgba(10,8,16,0.3)'; g.fillRect(x - 3, y + 5, 7, 2); g.fillRect(x - 2, y + 7, 5, 1); }      // 漂浮：影子小一點、淡一點
    else if (huge) { g.fillStyle = 'rgba(10,8,16,0.45)'; g.fillRect(x - 8, y + 6, 17, 5); g.fillRect(x - 7, y + 11, 15, 1); }
    else if (big) { g.fillStyle = 'rgba(10,8,16,0.42)'; g.fillRect(x - 6, y + 5, 13, 4); g.fillRect(x - 5, y + 9, 11, 1); }
    else { g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 4, y + 4, 9, 3); g.fillRect(x - 3, y + 7, 7, 1); }

    var behind = Math.sin(e.aim) < -0.35;
    if (low) ST.legs(g, e, x + ox, y + oy, (ch.quartet ? 13 : half) + 4);      // 劇本（V0.13）：坐在地上，兩條腿伸在前面
    if (ch.knight && PA.Gilded) PA.Gilded.under(g, e, v, now, x + ox, y + oy, ch, pose, dir, x, y);      // 重甲騎士（V0.9.5）：腳下的神域光圈、輪廓的金光、背後的釘子
    if (ch.rider && WH) WH.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // 無頭騎士（V0.11）：騎馬時腳下的幽藍光暈
    if (PA.WyrmFX && PA.WyrmFX.marked(e, ch)) PA.WyrmFX.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.63：踩在毒液上（只有自己看得到）
    if (PA.Bloom && PA.Bloom.marked(e, ch)) PA.Bloom.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.62：定身的藤、蓄力的圈
    if (PA.Minilove && ch.coif) PA.Minilove.under(g, e);      // V0.71：處決的殘影
    if (PA.Qin && PA.Qin.marked(e, ch)) PA.Qin.under(g, e, v, now, x + ox, y + oy, ch);      // V0.68：寶珠繞到身後的那一半、高山流水的水紋（任何角色）
    if (PA.Bulwark && PA.Bulwark.marked(e, ch)) PA.Bulwark.under(g, e, v, now, x, y);      // V0.67：衝鋒的路徑、牽引的範圍、暴怒的熱氣
    if (PA.Moonlit && PA.Moonlit.marked(e, ch)) PA.Moonlit.under(g, e, v, now, x, y, ch, pose, dir);      // V0.66：精神穩定場——腳下一圈很淡的月光（不跟著受擊的頓挫晃）
    if (PA.Elegy && PA.Elegy.marked(e, ch)) PA.Elegy.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.51：吟唱收進來的字、淚水的漣漪
    if (PA.Ensemble && PA.Ensemble.marked(e, ch)) PA.Ensemble.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.47：自己腳下的拍子
    if (PA.Masque && PA.Masque.marked(e, ch)) PA.Masque.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.43：加護目標腳下的圈、斬斷思維的紅線、被緩速（任何角色）
    if (PA.Liturgy && PA.Liturgy.marked(e, ch)) PA.Liturgy.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.36：被固定在半空的人腳下的方框（任何角色）
    if (PA.Destiny && PA.Destiny.marked(e, ch)) PA.Destiny.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.33：身後的命運之輪、命運目標的圈、腳邊的微光（只有自己的畫面）
    if (PA.Kagura && PA.Kagura.marked(e, ch)) PA.Kagura.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.27：滿層時身後的鳥居、神樂的一圈、詠唱的字
    var AL = PA.Allure, lured = !!AL && (!!e.lx || !!cdef.craving);      // V0.12：魅魔，或身上有魅惑、卑賤之物、俯首、慾望、被奪取的人（任何角色）
    if (lured) AL.under(g, e, v, now, x + ox, y + oy, ch, pose, dir, x, y, cdef);      // 腳下：第二型態的光、奪取的墨綠、被奪取的鎖鏈
    var DS = PA.DevilShot, hexed = !!DS && (!!ch.marksman || DS.burning(e));      // V0.16：魔彈射手，或身上燒著藍黑色火焰的人（任何角色）
    if (hexed) DS.under(g, e, v, now, x + ox, y + oy, ch, pose, dir, x, y, cdef);
    var HZ = PA.Heist && PA.Heist.on ? PA.Heist : PA.Clash && PA.Clash.on ? PA.Clash : null;      // V0.22（偷禮物）：聖誕帽／鹿角、背上的袋子；V0.41（團隊擊倒賽）：背上的隊旗
    if (HZ) HZ.under(g, e, v, now, x + ox, y + oy, ch, pose, dir);
    if (ch.quartet && !bare) PA.Quartet.under(g, e, x + ox, y + oy, ch, pose, dir, cdef);      // V0.37：背在背上的長戟壓在人的底下
    if (behind && !bare) drawWeapon(e, v, now, x + ox, y + oy - up);
    // 受擊影格（V0.30）：先整身閃白一下，再換成受擊的姿勢。正在出招、揮擊、蓄力、衝刺、被抓住的人不換——那是別人要看的預警，不能被蓋掉；連續挨打時閃白最快 0.2 秒一次
    var hurtF = null, wsw = W[v.swingW], hitB = 0;
    if (ht >= 0 && ht < 0.2 && !act && !(fl & (FL.CHARGE | FL.DASH | FL.GRAB | FL.CHARGED)) && !(wsw && wsw.type === 'melee' && now - v.swingT < wsw.windup + wsw.active) && !(cbits & 4) && !shadowForm && !bare) {
      var hrel = Math.cos(v.hurtDir - e.aim) > 0;          // 往前面推 = 從背後被打
      if (ch.hurt) pose = ch.hurt[hrel ? 1 : 0];
      else if (ch.rider) pose = PA.CHARACTERS.mountedOfBits(e.ps || 0) ? PA.Rider.POSE.HURT_RIDE : (hrel ? PA.Rider.POSE.HURT_FWD : PA.Rider.POSE.HURT);
      else hitB = 1 + (((Math.round(v.hurtDir / (Math.PI / 4)) % 8) + 8) % 8);
    }
    var white = (now - v.flashT >= 0 && now - v.flashT < 0.05) || (now - v.spawnT < 0.18 && !cdef.summon) || ((fl & FL.CHARGED) && (Math.floor(now * 14) & 1)) || (act === ACT.AIR && (Math.floor(now * 20) & 1)) || (now - v.landT >= 0 && now - v.landT < 0.1);
    if (RQ && !cdef.summon) RQ.warmChar(ch);
    var kf = null;                                         // 食腐者之王：用到哪一格才算哪一格（sprites.js 的 lazySheet）
    if (ch.lazy) { kf = ch.frame(dir, pose); ch.ahead(dir, pose); }
    if (ch.hound) hitB = 0;                                // V0.64：車沒有受擊的姿勢（火花和閃白就夠了）
    if (hitB && !white && !ch.stand && !(wlv && RQ)) hurtF = kf ? S.hurtOf(ch, kf.img, 0, 0, dir + ':' + pose, hitB - 1, ht < 0.12 ? 0 : 1, kf.data) : S.hurtOf(ch, ch.sheet, pose * cell, dir * cell, dir + ':' + pose, hitB - 1, ht < 0.12 ? 0 : 1);
    var sheet = kf ? (white ? ch.white(kf) : (wlv && RQ ? RQ.witheredFrame(kf, cell, wlv) : kf.img)) : white ? ch.white : (shadowForm && ch.dark ? ch.dark : (wlv && RQ ? RQ.withered(ch, wlv) : ch.sheet));      // 凋零的人：褪成灰色、爬滿枯萎的紋路
    var rise = cdef.summon && RQ ? RQ.riseK(now - v.spawnT) : 1;
    if (ch.hound && PA.Kennel) PA.Kennel.body(g, e, v, now, x + ox, y + oy, ch, white);      // 獵犬（V0.64）：車身照車頭方向、砲塔照準心，分開畫、分開轉
    else     if (hurtF) g.drawImage(hurtF, x - (ch.ax === undefined ? cell / 2 : ch.ax) + ox, y - (ch.ay === undefined ? cell / 2 : ch.ay) + oy);
    else if (kf && ch.stand) ch.blit(g, kf, x + ox, y + oy, sheet);
    else if (kf) g.drawImage(sheet, x - ch.ax + ox, y - ch.ay + oy);
    else if (tall) g.drawImage(sheet, pose * cell, dir * cell, cell, cell, x - ch.ax + ox, y - ch.ay + oy, cell, cell);      // 玩家的位置在格子裡的 (ax, ay)：俯視 = 正中間
    else if (rise < 1) {                                   // 食腐者剛從地裡爬出來：只露出地面上的那一截，旁邊一雙撐著地的骨手
      var rh = Math.max(1, Math.round(cell * rise)); RQ.riseHands(g, x, y, rise);
      g.drawImage(sheet, pose * cell, dir * cell, cell, rh, x - half + ox, y + half - rh, cell, rh);
    }
    else g.drawImage(sheet, pose * cell, dir * cell, cell, cell, x - half + ox, y - half + oy, cell, cell);
    if (!behind && rise >= 1 && !bare) drawWeapon(e, v, now, x + ox, y + oy - up);
    if (ST) ST.shoving(g, e, x + ox, y + oy, now);
    if (ST && stp === SPOSE.GULP) ST.hands(g, e, x + ox, y + oy, ch.quartet ? 14 : half);      // 劇本：兩隻手捧著的碗
    g.globalAlpha = 1;
    if (ch.quartet) PA.Quartet.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, cdef, bare);      // V0.37：長兵器、手上的光、舉盾的弧
    if (ch.knight && PA.Gilded) PA.Gilded.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);
    if (ch.rider && WH) WH.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // 無頭騎士（V0.11）：頸部斷口、鬃毛、尾巴會動的藍火
    if (WH && PA.CHARACTERS.brokenOfBits(e.ps || 0) && W[e.w] && W[e.w].shield) WH.drawBroken(g, e, x + ox, y + oy, now, lift);      // 被破防（V0.11，任何拿盾的角色）：頭上一面裂開的盾
    if (lured) AL.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift, cdef, ents);      // V0.12：心形的眼睛、頭上的愛心與慾望層數、俯首的王冠、卑賤之物的荊棘、唇印
    var GZ = PA.Guise;
    if (GZ && GZ.marked(e, ch)) GZ.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.17：皮行者眼洞的光、恐懼中的人頭上扭曲的臉（任何角色）
    if (PA.OperaHouse && PA.MAP.opera) PA.OperaHouse.face(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.54：臉上的半邊面具（任何角色）
    if (HZ) HZ.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);
    if (PA.Yule && PA.Yule.marked(e, ch)) PA.Yule.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.21：角上的燈泡；驚惶、彩燈、煤炭的火、玩具劍（任何角色）
    if (PA.Titan && e.act === ACT.BURY) PA.Titan.mark(g, e, now, x + ox, y + oy - 27 - lift);      // V0.50：劍拔不出來
    if (PA.Colossus && PA.Colossus.marked(e)) PA.Colossus.drawMark(g, e, now, x + ox, y + oy - 16 - lift);      // V0.45：頭上的請求（任何角色）
    if (PA.WyrmFX && PA.WyrmFX.marked(e, ch)) PA.WyrmFX.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.63：中毒的泡泡、往身體上擠的進度、皮行者多看的那一眼（任何角色）
    if (PA.Bloom && PA.Bloom.marked(e, ch)) PA.Bloom.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.62：頭上的小花瓣（任何角色）、狂喜與戒斷、越脹越大的頭
    if (PA.Minilove && PA.Minilove.marked(e, ch)) PA.Minilove.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.71：電擊器的火花；緊急醫療的小十字（任何角色）
    if (PA.Qin && PA.Qin.marked(e, ch)) PA.Qin.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.68：寶珠、斷弦、免疫時盪開的水紋
    if (PA.Bulwark && PA.Bulwark.marked(e, ch)) PA.Bulwark.over(g, e, v, now, x + ox, y + oy, ch, pose, dir);      // V0.67：龍紋、甲縫的紅光、舉盾的弧
    if (PA.Moonlit && PA.Moonlit.marked(e, ch)) PA.Moonlit.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.66：月長石的亮度、舉盾的弧、槍尖的月光
    if (PA.Kennel && PA.Kennel.marked(e, ch)) PA.Kennel.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.64：被標定的框、下車的掩護（任何角色）
    if (PA.Elegy && PA.Elegy.marked(e, ch)) PA.Elegy.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.51：停在身上的蝴蝶（任何角色）、圍著她飛的蝴蝶
    if (PA.Ensemble && PA.Ensemble.marked(e, ch)) PA.Ensemble.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.47：急板的前搖（節拍器，任何角色）
    if (PA.Masque && PA.Masque.marked(e, ch)) PA.Masque.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.43：展開的武器、神明指定的人頭上的標記（只有自己看得到）
    if (PA.Liturgy && PA.Liturgy.marked(e, ch)) PA.Liturgy.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.36：神父的巨錘；身上的釘、Close、刪除的進度條（任何角色）
    if (PA.Destiny && PA.Destiny.marked(e, ch)) PA.Destiny.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.33：頭上的輪盤標記、獎勵（任何角色）
    if (PA.Kagura && PA.Kagura.marked(e, ch)) PA.Kagura.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift);      // V0.27：纏住的絲線、跪倒、荒魂的火（任何角色）
    if (hexed) DS.over(g, e, v, now, x + ox, y + oy, ch, pose, dir, lift, cdef);      // V0.16：獵槍上的火、槍口的光、身上的火
    if (PA.Gilded && PA.CHARACTERS.nailedOfBits(e.ps || 0)) PA.Gilded.drawNailed(g, e, x + ox, y + oy, now, e.me && PA.Net && PA.Net.me ? PA.Net.me.nd : undefined);      // 被金釘釘住（V0.9.5，任何角色）
    if (PA.Gilded && (PA.CHARACTERS.markOfBits(e.ps || 0) || PA.Gilded.slowed(v, now))) PA.Gilded.drawMarked(g, e, v, x + ox, y + oy, now);      // 釘的標記、啟示的緩速（V0.10.1，任何角色）
    if (regal && bz !== 1) drawRegalTop(e, v, x + ox, y + oy, now);
    if (bz !== 1) g.restore();
    if (bossCk) FX.drawCocoon(g, e.x + Math.cos(e.aim) * 22, e.y + Math.sin(e.aim) * 22, now - (v.grabT > 0 ? v.grabT : now), bossCk.duration || 4, now, true);
    if (regal && bz === 1) drawRegalTop(e, v, x + ox, y + oy, now);     // 血宴君王（V0.9.4）：血光環、溢血護盾、不墜王座的王冠、升空時的長鞭和長槍
    if (lordId) {                                          // 眷屬（V0.9.4）：頭上一頂小小的血冠
      var tcy = y + oy - 8 - lift;                         // 再高就被血條蓋住了
      g.fillStyle = '#14121c'; g.fillRect(x + ox - 3, tcy - 2, 7, 4);
      g.fillStyle = '#c8102e'; g.fillRect(x + ox - 2, tcy, 5, 1); g.fillRect(x + ox - 2, tcy - 1, 1, 1); g.fillRect(x + ox, tcy - 1, 1, 1); g.fillRect(x + ox + 2, tcy - 1, 1, 1);
      g.fillStyle = (Math.floor(now * 6) & 1) ? FX.GOLD[1] : FX.GOLD[2]; g.fillRect(x + ox, tcy, 1, 1);
    }
    if (souls && kf) {                                     // 杖頂的魂火（火裡浮現人臉）、髮絲間的目光：位置跟著現在這一格圖
      var kx = x - ch.ax + ox, ky = y - ch.ay + oy, cst = Math.max(clamp01(1 - (now - v.shotT) / 0.22) * (now >= v.shotT ? 0.6 : 0), v.castT !== undefined && now >= v.castT ? clamp01(1 - (now - v.castT) / 0.9) : 0);
      RQ.over(g, x, y, kx, ky, kf, now, cst, windK, e.id);
    }
    if (e.ps && cdef.passive) drawStatusTop(e, x + ox, y + oy, now, lift);
    if (fl & FL.HBLOOD) {                                  // 硬血甲冑（V0.8.1）：三片猩紅的血晶繞著肩膀轉
      for (var hbi = 0; hbi < 3; hbi++) {
        var hba = now * 2.2 + hbi * 2.094, hbx = Math.round(x + ox + Math.cos(hba) * (ch.quartet ? 14 : 9)), hby = Math.round(y + oy - up - (ch.quartet ? 0 : 2) + Math.sin(hba) * (ch.quartet ? 12 : 4));
        g.fillStyle = Math.sin(hba) > 0 ? '#c8102e' : '#8c1220'; g.fillRect(hbx - 1, hby, 3, 1); g.fillRect(hbx, hby - 1, 1, 3);
        g.fillStyle = '#ffd0d6'; g.fillRect(hbx, hby - 1, 1, 1);
      }
    }
    if (fl & FL.BLEED) {                                   // 流血（猩紅之爪）：身上幾道血痕，一閃一閃往下流
      var bp = Math.floor(now * 6 + e.id) % 3;
      g.fillStyle = '#c8102e'; g.fillRect(x + ox - 2, y + oy - up - 1 + bp, 1, 2); g.fillRect(x + ox + 2, y + oy - up + (bp + 1) % 3, 1, 2);
      g.fillStyle = '#8c1220'; g.fillRect(x + ox, y + oy - up + 2 + (bp & 1), 1, 1);
    }
    if (fl & FL.CHILL) {                                   // 寒氣：身上蓋一層淡淡的冰藍，肩上兩點白霜
      g.fillStyle = '#dff4ff'; g.fillRect(x + ox - 3, y + oy - up - 2 - (big ? 2 : 0), 1, 1); g.fillRect(x + ox + 3, y + oy - up - 3 - (big ? 2 : 0), 1, 1);
      g.fillStyle = '#9fd8ff'; g.fillRect(x + ox + 1, y + oy - up + 2, 1, 1);
    }

    if (fl & (FL.CURSE1 | FL.CURSE2 | FL.WHISPER | FL.FEAR)) drawLichStatus(e, x + ox, y + oy, now, lift - (flo ? 3 : 0));      // 巫妖加在別人身上的咒印、黑影、混亂
    if (wlv) drawWither(e, x + ox, y + oy, now, lift - (flo ? 3 : 0), wlv);              // 凋零（V0.9.1）
    if (fl & FL.MUTE) drawMute(x + ox, y + oy, now, lift - (flo ? 3 : 0));                  // 被震懾（V0.9.2 恐嚇）：不能使用技能
    if ((fl & FL.INVULN) && e.act !== PA.ACT.PURGE) { g.globalAlpha = sure ? 0.9 : 0.55; g.fillStyle = sure ? '#ffd97a' : '#9fe8ff'; FX.pring(g, x, y - up, ch.knight ? 22 : (tall ? (ch.ring || 15) : (big ? 12 : 9))); g.globalAlpha = 1; }
    if (fl & FL.STUN) {                                   // 暈眩：頭上轉星星
      g.fillStyle = '#f2c037';
      for (var i = 0; i < 3; i++) { var an = now * 9 + i * 2.094; g.fillRect(Math.round(x + Math.cos(an) * 5), Math.round(y - 10 - lift + Math.sin(an) * 2), 1, 1); }
    }
  }

  // 凋零（V0.9.1，枯朽法術）多重：0 沒有、1 一半以下、2 一半以上、3 疊滿
  function witherLv(fl) { return ((fl & FL.WITHER1) ? 1 : 0) + ((fl & FL.WITHER2) ? 2 : 0); }
  // 凋零的人頭頂：幾片枯葉一樣的灰屑繞著轉、一片一片往下掉（越重越多）。身上的褪色和紋路在 PA.Requiem.withered
  function drawWither(e, x, y, now, lift, lv) {
    var i, a, gx, gy, n = lv + 1;
    for (i = 0; i < n; i++) {
      a = -now * (1.2 + lv * 0.4) + i * 6.2832 / n; gx = Math.round(x + Math.cos(a) * 7); gy = Math.round(y - 9 - lift + Math.sin(a) * 3 + ((now * 2 + i) % 1) * 3);
      g.fillStyle = '#141c1a'; g.fillRect(gx, gy + 1, 2, 1);
      g.fillStyle = i & 1 ? '#aebfae' : (lv >= 3 ? '#eef0e4' : '#869e8b'); g.fillRect(gx, gy, 2, 1); g.fillRect(gx + 1, gy - 1, 1, 1);
    }
  }
  /*
   * 巫妖（V0.8）加在別人身上的狀態（看快照的旗標）：
   *   咒印    幾層就有幾個發亮的符文繞著頭轉（三層時轉得更快、更亮）
   *   窸窣    幾團黑影貼著頭轉，裡面一雙眼睛
   *   混亂    頭上一圈紫色的螺旋一直轉，中間一個問號似的勾
   */
  function drawLichStatus(e, x, y, now, lift) {
    var fl = e.fl, n = ((fl & FL.CURSE1) ? 1 : 0) + ((fl & FL.CURSE2) ? 2 : 0), i, a, gx, gy;
    if (n) {
      for (i = 0; i < n; i++) {
        a = now * (n >= 3 ? 4.2 : 2.8) + i * 6.2832 / n; gx = x + Math.cos(a) * 9; gy = y - 4 - lift + Math.sin(a) * 4;
        g.fillStyle = FX.SOUL[4]; FX.glyph(g, gx + 1, gy + 1, i * 3 + 1);
        g.fillStyle = n >= 3 && (Math.floor(now * 12) & 1) ? '#ffffff' : (n >= 2 ? FX.SOUL[1] : FX.SOUL[2]); FX.glyph(g, gx, gy, i * 3 + 1);
      }
    }
    if (fl & FL.WHISPER) {
      for (i = 0; i < 3; i++) {
        a = -now * 3.1 + i * 2.094; gx = x + Math.cos(a) * 6; gy = y - 7 - lift + Math.sin(a) * 3;
        g.globalAlpha = 0.85; g.fillStyle = '#0c0816'; FX.pdisc(g, gx, gy, 2);
        if (i === 0) { g.globalAlpha = 1; g.fillStyle = FX.ARCANE[1]; g.fillRect(Math.round(gx) - 1, Math.round(gy), 1, 1); g.fillRect(Math.round(gx) + 1, Math.round(gy), 1, 1); }
      }
      g.globalAlpha = 0.35; g.fillStyle = '#07050d'; FX.pdisc(g, x, y - 5 - lift, 5);
      g.globalAlpha = 1;
    }
    if (fl & FL.FEAR) {
      for (i = 0; i < 5; i++) {
        a = now * 7 + i * 0.75; var rr = 1 + i * 0.9;
        g.fillStyle = i > 2 ? FX.ARCANE[1] : FX.ARCANE[2]; g.fillRect(Math.round(x + Math.cos(a) * rr), Math.round(y - 13 - lift + Math.sin(a) * rr * 0.6), 1, 1);
      }
      g.fillStyle = (Math.floor(now * 6) & 1) ? '#ffffff' : FX.ARCANE[0]; g.fillRect(x + 5, y - 15 - lift, 2, 1); g.fillRect(x + 6, y - 14 - lift, 1, 2); g.fillRect(x + 6, y - 11 - lift, 1, 1);
    }
  }
  /*
   * 巫妖的陰影分身（V0.8）：跟在本體身後的一道暗紫色剪影，一樣浮在半空中，頭上兩點靈火的眼睛，腳下一圈細細的紫線。
   * 位置是伺服器送的（game.js 幫它補間，放在 vis 的 shx / shy）；挨打的那一下閃一下、抖一下。畫在所有人的腳下那一層之上、本體之前。
   */
  function drawShades(st) {
    var now = st.now, cam = st.cam, i, e, v;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive || e.sx === null || e.sx === undefined || !charOf(e).shade) continue;      // V0.40：剛換掉巫妖的那幾格，補間裡還留著陰影的位置
      v = st.vis[e.id];
      var sx = Math.round(v && v.shOk ? v.shx : e.sx), sy = Math.round(v && v.shOk ? v.shy : e.sy);
      if (sx < cam.x - 20 || sy < cam.y - 20 || sx > cam.x + View.w + 20 || sy > cam.y + View.h + 20) continue;
      var ch = S.char(((e.cid || e.id) - 1) % 16, e.ch, 0), cell = ch.cell || 16, half = cell >> 1, sheet = S.shadeSheet ? S.shadeSheet(((e.cid || e.id) - 1) % 16, e.ch) : ch.white;
      var dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, pose = v && v.moving ? 2 + (Math.floor(v.walk) & 3) : (((now * 1.6 + 0.7) % 2) < 1 ? 0 : 1);
      var bob = 3 + Math.round(Math.sin(now * 2.3 + 1.9 + (v ? v.idle : 0) * 3) * 1.2), ht = v ? now - (v.shHurtT === undefined ? -9 : v.shHurtT) : 9, hurt = ht >= 0 && ht < 0.18;
      var jx = hurt ? ((Math.floor(now * 40) & 1) ? 1 : -1) : 0;
      if (ch.quartet) pose = PA.Quartet.shadePose(v, now, !!(v && v.moving));
      g.fillStyle = 'rgba(10,8,16,0.22)'; g.fillRect(sx - 7, sy + 7, 15, 4);
      g.globalAlpha = 0.5; ringStamp(sx, sy + 4, 11, 1, now * 9, FX.ARCANE[3]);
      g.globalAlpha = hurt ? 0.95 : 0.6 + 0.1 * Math.sin(now * 5 + e.id);
      g.drawImage(hurt && (Math.floor(now * 30) & 1) ? ch.white : sheet, pose * cell, dir * cell, cell, cell, sx - half + jx, sy - half - bob, cell, cell);
      g.globalAlpha = 0.95; g.fillStyle = (Math.floor(now * 9 + e.id) & 1) ? FX.SOUL[1] : FX.SOUL[2];      // 眼睛
      var hx = sx + Math.cos(e.aim) * 1.8, hy = sy - bob + Math.sin(e.aim) * 1.8, ey = ch.quartet ? ch.info[dir][pose].eyes : null;
      if (ey) { for (var ei = 0; ei < 2; ei++) g.fillRect(sx - half + jx + ey[ei][0], sy - half - bob + ey[ei][1], 2, 1); g.globalAlpha = 1; continue; }      // V0.37：照那一格的眼窩
      g.fillRect(Math.round(hx - Math.sin(e.aim) * 1.1), Math.round(hy + Math.cos(e.aim) * 1.1), 1, 1); g.fillRect(Math.round(hx + Math.sin(e.aim) * 1.1), Math.round(hy - Math.cos(e.aim) * 1.1), 1, 1);
      g.globalAlpha = 1;
    }
  }
  /*
   * 角色被動的狀態特效（e.ps 的位元：1 2 4 = 第 1~3 項增益，16 32 64 = 第 1~3 項減益；吸血鬼的血宴）
   *   硬血術      腳下一圈慢慢轉的暗紅六角形（凝固的血做成的甲）
   *   飽腹感      腳下跟著心跳一脹一縮的紅圈
   *   優雅的晚宴  頭上一頂小小的金冠，兩片花瓣繞著身體轉
   *   血渴        腳下一圈灰藍的虛線慢慢轉
   *   迫切的飢餓  紫色的圈一次次往身上收緊
   *   劇烈的渴望  身邊一圈黑紅的尖刺不停抖動（整個人也在發抖）
   */
  /*
   * 腳下的圈畫一次存起來，之後只貼圖（V0.37）：圈變大之後逐點畫的量也變大，八個人同框時慢的手機一幀會多好幾毫秒。
   * key 決定長相（顏色、半徑、轉到第幾格），R 是最大半徑；draw 照平常的畫法畫在 (0, 0)。透明度貼的時候才算。
   */
  var stamps = {};
  function stamp(key, R, x, y, draw) {
    var c = stamps[key], was;
    if (!c) { c = stamps[key] = document.createElement('canvas'); c.width = c.height = R * 2 + 3; was = g; g = c.getContext('2d'); g.translate(R + 1, R + 1); try { draw(); } finally { g = was; } }
    g.drawImage(c, Math.round(x) - R - 1, Math.round(y) - R - 1);
  }
  // 一圈虛線：phase 是正的才會轉（和 dring 一樣，負的是實線）
  function ringStamp(x, y, r, gap, phase, col) { var p = phase < 0 ? -1 : (phase | 0) % (gap * 2); stamp('d' + col + r + ',' + gap + ',' + p, r, x, y, function () { g.fillStyle = col; dring(0, 0, r, gap, p < 0 ? -1e6 : p); }); }
  function lineStamp(x, y, r, col) { r = Math.round(r); stamp('r' + col + r, r, x, y, function () { g.fillStyle = col; FX.pring(g, 0, 0, r); }); }
  function discStamp(x, y, r, col) { r = Math.round(r); stamp('o' + col + r, r, x, y, function () { g.fillStyle = col; FX.pdisc(g, 0, 0, r); }); }
  function sigilStamp(x, y, r, rot, a, b) { var q = Math.floor(rot * 0.6 / 6.2832 * 64) & 63; stamp('s' + a + b + r + ',' + q, r, x, y, function () { FX.sigil(g, 0, 0, r, q / 64 * 6.2832 / 0.6, a, b, 0, true); }); }
  function drawStatusGround(e, x, y, now) {
    var ps = e.ps, i, a, a2, k, t, fy = y + 3;
    if (ps & 1) {
      g.globalAlpha = 0.85; t = Math.floor(now * 0.9 / 1.0472 * 16) & 15;      // 六角形：轉 60 度就和原來一樣
      stamp('x' + t, 19, x, fy, function () {
        for (i = 0; i < 6; i++) { a = (t / 16 + i) * 1.0472; a2 = a + 1.0472; g.fillStyle = '#c8102e'; FX.pline(g, Math.cos(a) * 19, Math.sin(a) * 15, Math.cos(a2) * 19, Math.sin(a2) * 15); }
        g.fillStyle = '#ffd0d6'; for (i = 0; i < 6; i++) { a = (t / 16 + i) * 1.0472; g.fillRect(Math.round(Math.cos(a) * 19), Math.round(Math.sin(a) * 15), 1, 1); }
      });
    }
    if (ps & 2) {
      t = (now * 1.2) % 1;
      k = t < 0.12 ? t / 0.12 : (t < 0.24 ? 1 - (t - 0.12) / 0.12 * 0.7 : (t < 0.36 ? 0.3 + 0.7 * (t - 0.24) / 0.12 : Math.max(0, 1 - (t - 0.36) / 0.4)));
      g.globalAlpha = 0.1 + 0.16 * k; discStamp(x, fy, 13 + 3 * k, '#e5484d');
      g.globalAlpha = 0.4 + 0.5 * k; lineStamp(x, fy, 14 + 4 * k, '#ff6b7a');
    }
    if (ps & 8) {                                          // 杯中滿溢（V0.8.1）：腳下一圈金色的杯緣慢慢轉，血從杯緣一滴一滴往外滿出來
      g.globalAlpha = 0.85; ringStamp(x, fy, 21, 3, now * 4, '#f2c037');
      g.globalAlpha = 0.6; lineStamp(x, fy, 19, '#c8102e');
      for (i = 0; i < 6; i++) {
        a = i * 1.0472 + now * 0.4; k = (now * 0.9 + i * 0.37) % 1;
        g.globalAlpha = 0.9 * (1 - k); g.fillStyle = i & 1 ? '#ff2a3c' : '#c8102e';
        g.fillRect(Math.round(x + Math.cos(a) * (19 + 6 * k)), Math.round(fy + Math.sin(a) * (17 + 5 * k)), 1, 1 + (k < 0.3 ? 1 : 0));
      }
    }
    if (ps & 16) { g.globalAlpha = 0.6; ringStamp(x, fy, 15, 2, now * 5, '#7d8496'); }
    if (ps & 32) {
      k = (now * 1.6) % 1;
      g.globalAlpha = 0.25 + 0.6 * k; lineStamp(x, fy, 22 - 9 * k, '#b668e8');
      g.globalAlpha = 0.5; ringStamp(x, fy, 13, 1, -1, '#74389f');
    }
    if (ps & 64) {
      for (i = 0; i < 9; i++) {
        a = i * 0.698 + Math.sin(now * 3 + i) * 0.2; k = 3 + ((Math.floor(now * 16 + i * 5) % 4));
        g.globalAlpha = 0.9; g.fillStyle = i & 1 ? '#c8102e' : '#14121c';
        FX.pline(g, x + Math.cos(a) * 15, fy - 2 + Math.sin(a) * 14, x + Math.cos(a) * (15 + k), fy - 2 + Math.sin(a) * (14 + k));
      }
    }
    g.globalAlpha = 1;
  }
  function drawStatusTop(e, x, y, now, lift) {              // lift = 血條抬多高：金冠、驚嘆號浮在頭的上緣，不蓋住臉
    var ps = e.ps, i, a, up = lift ? lift - 1 : 0, R = lift ? 15 : 9;
    if (ps & 4) {
      var by = y - 11 - up + Math.round(Math.sin(now * 3) * 0.6);
      g.fillStyle = '#f2c037'; g.fillRect(x - 2, by, 5, 1); g.fillRect(x - 2, by - 1, 1, 1); g.fillRect(x, by - 2, 1, 2); g.fillRect(x + 2, by - 1, 1, 1);
      g.fillStyle = '#e5484d'; g.fillRect(x, by, 1, 1);
      for (i = 0; i < 2; i++) {
        a = now * 2.4 + i * 3.1416;
        g.fillStyle = i ? '#ff6b7a' : '#ffd0d6'; g.fillRect(Math.round(x + Math.cos(a) * R), Math.round(y - 1 + Math.sin(a) * R * 0.6), 1, 1);
        g.fillStyle = '#c8102e'; g.fillRect(Math.round(x + Math.cos(a - 0.2) * R), Math.round(y - 1 + Math.sin(a - 0.2) * R * 0.6), 1, 1);
      }
    }
    if (ps & 32) { if (Math.floor(now * 4) & 1) { g.fillStyle = '#b668e8'; g.fillRect(x + 8, y - 11 - up, 1, 3); g.fillRect(x + 8, y - 7 - up, 1, 1); } }      // 頭上一個閃爍的驚嘆號
  }
  /*
   * 永恆血夜：以施放者為中心的血河。地上一片暗紅、一圈圈往外擴的血浪、十四條彎彎曲曲往外流的河道（亮帶往外跑，看得出流向），
   * 邊界是閃爍的虛線。河道碰到牆就停（牆擋得住），所以看得出哪裡打得到。畫在人的腳下。
   */
  function drawBloodNight(st) {
    var now = st.now, MAP = PA.MAP, i, j, d, e, k;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive || e.act !== ACT.CHAR_CAST) continue;
      k = charSkillOf(e, 'bloodnight'); if (!k) continue;
      var r = k.radius, x = e.x, y = e.y, arms = 14;
      g.globalAlpha = 0.2 + 0.05 * Math.sin(now * 6); g.fillStyle = '#5a0c18'; FX.pdisc(g, x, y, r);
      g.globalAlpha = 0.16; g.fillStyle = '#c8102e'; FX.pdisc(g, x, y, r * 0.5);
      for (j = 0; j < 3; j++) {
        var ph = (now * 0.9 + j / 3) % 1;
        g.globalAlpha = 0.55 * (1 - ph); g.fillStyle = j & 1 ? '#e5484d' : '#8c1220'; FX.pring(g, x, y, 6 + (r - 6) * ph);
      }
      for (j = 0; j < arms; j++) {
        var a = j * 6.2832 / arms + Math.sin(now * 0.7 + j * 1.3) * 0.1 + now * 0.12, ux = Math.cos(a), uy = Math.sin(a), end = r;
        var hit = MAP && MAP.raycast ? MAP.raycast(x, y, x + ux * r, y + uy * r) : null;
        if (hit) end = Math.max(0, Math.hypot(hit.x - x, hit.y - y) - 1);
        for (d = 7; d < end; d++) {
          var wob = Math.sin(d * 0.16 - now * 7 + j * 2.1) * (1.2 + d * 0.022);
          var band = (((d - now * 70 + j * 9) % 22) + 22) % 22, wd = d < r * 0.45 ? 2 : 1;
          g.globalAlpha = 0.95 - 0.45 * d / r;
          g.fillStyle = band < 5 ? '#ff6b7a' : (band < 12 ? '#e5484d' : '#8c1220');
          g.fillRect(Math.round(x + ux * d - uy * wob), Math.round(y + uy * d + ux * wob), wd, wd);
        }
        g.globalAlpha = 0.8; g.fillStyle = hit ? '#ffd0d6' : '#c8102e';
        FX.pdisc(g, x + ux * end, y + uy * end, hit ? 1 : 1 + (Math.floor(now * 6 + j) & 1));       // 河口；撞到牆的地方濺起來
      }
      if (k.damageTaken < 1) {                               // 施放期間減傷：身邊一圈貼身的血幕
        g.globalAlpha = 0.85; g.fillStyle = (Math.floor(now * 14) & 1) ? '#ffd0d6' : '#ff6b7a'; FX.pring(g, x, y, 18);
        g.globalAlpha = 0.6; g.fillStyle = '#c8102e'; dring(x, y, 20, 2, -now * 20);
      }
      g.globalAlpha = 0.9; g.fillStyle = (Math.floor(now * 10) & 1) ? '#ff6b7a' : '#c8102e'; dring(x, y, r, 3, now * 12);
      g.globalAlpha = 0.5; g.fillStyle = '#5a0c18'; dring(x, y, r + 2, 3, now * 12 + 3);
      g.globalAlpha = 1;
    }
  }

  function drawBars(e, v, now, me) {
    if (PA.Kennel && PA.Kennel.hidden(e)) return;         // 坐在車裡（V0.64）：血條和名字都不畫
    if (charOf(e).boss) return;                           // Boss（V0.10）的血條在畫面上方（hud.js）
    if (PA.Story && PA.Story.on && (!PA.Story.armed() || !charOf(e).look.foe || PA.Story.covered(e.x, e.y))) return;      // 劇本（V0.13）：拿著武器的時候才畫，只畫對面那一邊的；蓋在屋頂底下的不畫
    var lift = liftOf(e), x = Math.round(e.x), y = Math.round(e.y) - riseOf(e, v, now) - lift;      // 處刑的滯空、升空（V0.9.4）：血條跟著往上
    if (PA.OperaHouse && PA.MAP.opera && PA.OperaHouse.bars(g, e, x, y)) return;      // V0.54：戴著半邊面具的敵人看不到生命，只畫一個面具記號
    // 生命條（低血量時閃爍）
    g.fillStyle = '#14121c'; g.fillRect(x - 7, y - 14, 14, 4);
    g.fillStyle = '#3a2630'; g.fillRect(x - 6, y - 13, 12, 2);
    var cdef = charOf(e), maxHp = cdef.stats.hp || CFG.MAX_HP;                       // 生命上限看角色
    if (e.me && me && me.mh) maxHp = me.mh;                                         // 自己：伺服器直接給（被動的增益、減益會改它）
    else if (cdef.passive && e.ps) maxHp = PA.CHARACTERS.passiveMaxHp(cdef.passive, e.ps, maxHp);
    else if (cdef.hunger) maxHp += PA.CHARACTERS.hungerMods(cdef.hunger, hungerLv(e)).hpAdd;   // 無止境的飢餓：生命上限提高
    else if (cdef.domain) maxHp = Math.round(maxHp * PA.CHARACTERS.domainMods(cdef.domain, PA.CHARACTERS.domainOfBits(cdef, e.ps || 0)).hp);   // 保存神域（V0.9.5）：生命上限照層數提高
    else if (cdef.npc && !cdef.summon) maxHp = Math.max(e.hp, zombieMaxHp(maxHp));  // 喪屍（V0.9）：生命上限跟著波數成長（召喚物不會）
    var hpPct = e.hp / maxHp * 100;
    var wpx = Math.min(12, Math.max(e.hp > 0 ? 1 : 0, Math.round(12 * e.hp / maxHp)));
    if (!(hpPct <= 30 && (Math.floor(now * 6) & 1))) { g.fillStyle = hpColor(hpPct); g.fillRect(x - 6, y - 13, wpx, 2); }
    var ht = now - v.hurtT;
    if (ht >= 0 && ht < 0.25) { g.fillStyle = '#ffffff'; g.fillRect(x - 6 + wpx, y - 13, Math.min(12 - wpx, 3), 2); }
    if (PA.WyrmFX && (cdef.dragonscale || (PA.Net.lw && PA.Net.lw.length))) PA.WyrmFX.bars(g, e, x, y, now);      // 龍鱗（V0.63）：血條旁邊一片鱗片，裡面是還剩多少；敵我都看得到
    // 溢血護盾（V0.9.4）：血條上面多一條血紅的。自己的照實際的量畫；別人的只知道有沒有，畫一條虛線
    if (cdef.overflow && PA.CHARACTERS.overflowOfBits(cdef, e.ps || 0)) {
      g.fillStyle = '#14121c'; g.fillRect(x - 7, y - 17, 14, 3);
      if (e.me && me && me.ov > 0) { g.fillStyle = '#ff6b7a'; g.fillRect(x - 6, y - 16, Math.max(1, Math.min(12, Math.round(12 * me.ov / cdef.overflow.max))), 1); }
      else { g.fillStyle = '#ff6b7a'; for (var oi = 0; oi < 12; oi += 2) g.fillRect(x - 6 + ((oi + Math.floor(now * 6)) % 12), y - 16, 1, 1); }
    }
    if (e.me && me) {
      // 自己的護甲（別人的護甲值伺服器不會送，所以只畫自己的）
      if (me.ar > 0) {
        var amax = (CFG.ITEMS && CFG.ITEMS.armor && CFG.ITEMS.armor.max) || 60;
        g.fillStyle = '#14121c'; g.fillRect(x - 7, y - 16, 14, 2);
        g.fillStyle = '#7fc8ff'; g.fillRect(x - 6, y - 16, Math.max(1, Math.min(12, Math.round(12 * me.ar / amax))), 1);
      }
      // 自己的裝填進度
      if (me.rl > 0) {
        g.fillStyle = '#14121c'; g.fillRect(x - 7, y + 9 + lift * 2, 14, 3);
        g.fillStyle = '#f2c037'; g.fillRect(x - 6, y + 10 + lift * 2, Math.round(12 * (1 - me.rl)), 1);
      }
    }
  }

  // 地面物品：小圖示上下浮動，腳邊可以互動的那一個多一圈亮框
  function drawItems(st) {
    var items = st.items, cam = st.cam, now = st.now, i, it, img;
    if (!items) return;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.x < cam.x - 12 || it.y < cam.y - 12 || it.x > cam.x + View.w + 12 || it.y > cam.y + View.h + 12) continue;
      var bob = Math.round(Math.sin(now * 3 + it.id) * 1.2), x = Math.round(it.x), y = Math.round(it.y);
      g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 4, y + 5, 9, 2);
      img = S.itemIcon ? S.itemIcon(it.kind, it.sub) : null;
      if (img) g.drawImage(img, x - (img.width >> 1), y - (img.height >> 1) + bob);
      else { g.fillStyle = it.kind === 3 ? '#4cc76a' : (it.kind === 4 ? '#7fc8ff' : '#f2c037'); g.fillRect(x - 3, y - 3 + bob, 6, 6); }
      if (it.kind === 6) { g.globalAlpha = 0.28 + 0.2 * Math.sin(now * 3 + it.id); g.fillStyle = '#fff6dc'; FX.pring(g, x, y, 9 + (Math.floor(now * 2 + it.id) & 1)); g.globalAlpha *= 0.5; FX.pring(g, x, y, 12); g.globalAlpha = 1; }      // V0.54：半邊面具微微發光
      if (it.id === st.nearItem) { g.globalAlpha = 0.6 + 0.3 * Math.sin(now * 8); g.fillStyle = '#ffffff'; FX.pring(g, x, y, 9); g.globalAlpha = 1; }
      else if (it.kind === 1) { g.globalAlpha = 0.25 + 0.15 * Math.sin(now * 4 + it.id); g.fillStyle = '#f2c037'; FX.pring(g, x, y, 8); g.globalAlpha = 1; }
    }
  }

  // 飛行中的投擲物：影子在地上，本體稍微浮起來並閃爍
  function drawGrenades(st) {
    var gs = st.grenades, cam = st.cam, now = st.now, i, gr, img;
    if (!gs) return;
    for (i = 0; i < gs.length; i++) {
      gr = gs[i];
      if (gr.x < cam.x - 8 || gr.y < cam.y - 8 || gr.x > cam.x + View.w + 8 || gr.y > cam.y + View.h + 8) continue;
      var x = Math.round(gr.x), y = Math.round(gr.y);
      g.fillStyle = 'rgba(10,8,16,0.45)'; g.fillRect(x - 2, y + 2, 4, 2);
      img = S.grenade ? S.grenade[gr.code] : null;
      if (img) g.drawImage(img, x - (img.width >> 1), y - (img.height >> 1) - 2);
      else { g.fillStyle = gr.code === 1 ? '#4b6b3a' : (gr.code === 2 ? '#cfe9ff' : '#8a8d98'); g.fillRect(x - 2, y - 4, 4, 4); }
      if (Math.floor(now * 10 + gr.id) & 1) { g.fillStyle = gr.code === 1 ? '#ff5a5f' : '#ffffff'; g.fillRect(x, y - 5, 1, 1); }
    }
  }

  // 全員——處刑！的落點（跟伺服器同一套算法）：沿瞄準方向離準心最近、站得下一個人的位置
  function landSpot(px, py, ang, dist) {
    var MAP = PA.MAP, R = CFG.PLAYER_R, ux = Math.cos(ang), uy = Math.sin(ang), d, x, y;
    for (d = dist; d > 0; d -= 4) {
      x = Math.max(R + 1, Math.min(MAP.PW - R - 1, px + ux * d)); y = Math.max(R + 1, Math.min(MAP.PH - R - 1, py + uy * d));
      if (MAP.gapAt && MAP.gapAt(x, y)) return { x: x, y: y };      // V0.60：落點在半空——伺服器也是這樣算，會掉下去
      if (!MAP.circleBlocked || !MAP.circleBlocked(x, y, R)) return { x: x, y: y };
    }
    return { x: px, y: py };
  }
  // 落點圓圈：外圈是傷害範圍、內圈是全額傷害。hot = 快砸下來了（紅白閃爍）。
  // rad / fullRad：這一跳實際的範圍（V0.4 起沒蓄滿也能跳，圈會比較小）
  function drawLandCircle(x, y, now, k, hot, rad, fullRad) {
    var ex = SK.execute; if (!ex) return;
    rad = Math.round(rad || ex.radius); fullRad = Math.round(fullRad || ex.fullRadius);
    var blink = Math.floor(now * 12) & 1, col = hot ? (blink ? '#ffffff' : '#ff3b40') : '#ff9a2e';
    g.globalAlpha = hot ? 0.16 + 0.1 * blink : 0.06 + 0.08 * k; g.fillStyle = hot ? '#ff3b40' : '#ff9a2e'; FX.pdisc(g, x, y, rad);
    g.globalAlpha = 0.55 + 0.4 * k; g.fillStyle = col;
    if (hot) FX.pring(g, x, y, rad); else dring(x, y, rad, 3, now * 20);
    FX.pring(g, x, y, fullRad);
    g.fillRect(Math.round(x) - 3, Math.round(y), 7, 1); g.fillRect(Math.round(x), Math.round(y) - 3, 1, 7);
    g.globalAlpha = 1;
  }
  // 地面上的技能提示：自己蓄力時準心上的落點圓圈、可以跳多遠；有人起跳後大家都看得到他會砸在哪
  function drawSkillGround(st) {
    var now = st.now, i, e, v, ex = SK.execute;
    if (!ex) return;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive) continue; v = st.vis[e.id]; if (!v) continue;
      if (e.act === ACT.AIR && v.leap) {
        var lk = v.airK || 0, lr = v.leap.rad || ex.radius;
        drawLandCircle(v.leap.x1, v.leap.y1, now, 1, true, lr, ex.fullRadius * lr / ex.radius);
        g.globalAlpha = 0.9; g.fillStyle = '#ffffff'; FX.pring(g, v.leap.x1, v.leap.y1, Math.round(lr * (1 - lk)) + 2);   // 往內收的圈：收到底就是落地
        g.globalAlpha = 1;
      } else if (e.me && e.act === ACT.CHARGE_EXECUTE && st.aimPt) {
        var dx = st.aimPt.x - e.x, dy = st.aimPt.y - e.y, d = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx);
        // 現在放開會跳多遠、圈多大：跟伺服器用同一個 execAt(蓄力比例)。蓄越久，能跳的範圍和落點圓圈都越大。
        var ck = chargeK(ex, v, now, e.fl), full = !!(e.fl & FL.CHARGED), X = PA.execAt(st.me && st.me.sk === 1 ? st.me.ch : ck);
        var spot = landSpot(e.x, e.y, ang, Math.max(Math.min(ex.rangeMin, X.range), Math.min(X.range, d)));
        g.globalAlpha = 0.14; g.fillStyle = '#f4f4ec'; dring(e.x, e.y, ex.rangeMax, 2, now * 6);       // 蓄滿最遠能跳到這一圈
        g.globalAlpha = 0.4; g.fillStyle = full ? '#ffffff' : '#ff9a2e'; dring(e.x, e.y, Math.round(X.range), 2, -now * 10);   // 現在放開最遠跳到這一圈
        g.globalAlpha = 1;
        drawLandCircle(spot.x, spot.y, now, ck, full, X.radius, X.fullRadius);
        g.globalAlpha = 0.5; g.fillStyle = full ? '#ffffff' : '#ff9a2e';
        for (var q = 14; q < Math.hypot(spot.x - e.x, spot.y - e.y) - X.fullRadius; q += 5) g.fillRect(Math.round(e.x + Math.cos(ang) * q), Math.round(e.y + Math.sin(ang) * q), 1, 1);
        g.globalAlpha = 1;
      }
    }
  }
  // 自己按住角色技能瞄準（坍縮）：準心上的圓圈就是會塌陷的範圍，外面一圈淡淡的虛線是圓心最遠能放到哪
  function drawCharAim(st) {
    var now = st.now, i, e, k;
    if (!st.aimPt) return;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.me || !e.alive || e.act !== ACT.CHAR_HOLD) continue;
      k = PA.CHARACTERS.holdSkill(charOf(e)); if (!k) continue;
      var dx = st.aimPt.x - e.x, dy = st.aimPt.y - e.y, d = Math.sqrt(dx * dx + dy * dy), ang = Math.atan2(dy, dx), dd = Math.min(k.range, d);
      var cx = Math.max(0, Math.min(PA.MAP.PW, e.x + Math.cos(ang) * dd)), cy = Math.max(0, Math.min(PA.MAP.PH, e.y + Math.sin(ang) * dd));
      var blink = Math.floor(now * 10) & 1, r = k.radius, j, q;
      g.globalAlpha = 0.16; g.fillStyle = '#f4f4ec'; dring(e.x, e.y, k.range, 2, now * 6);
      g.globalAlpha = 0.3; g.fillStyle = '#07060b'; FX.pdisc(g, cx, cy, r);
      g.globalAlpha = 0.95; g.fillStyle = blink ? '#ffffff' : '#e5484d'; FX.pring(g, cx, cy, r);
      g.globalAlpha = 0.6; g.fillStyle = '#e5484d'; dring(cx, cy, r - 3, 2, -now * 22);
      for (j = 0; j < 3; j++) {                              // 往內收的圈：預告它會向內塌
        var ph = (now * 0.9 + j / 3) % 1;
        g.globalAlpha = 0.15 + 0.45 * ph; g.fillStyle = j & 1 ? '#8c1220' : '#14121c'; FX.pring(g, cx, cy, r * (1 - ph));
      }
      g.globalAlpha = 1; g.fillStyle = '#07060b'; FX.pdisc(g, cx, cy, 2);
      g.fillStyle = '#e5484d'; g.fillRect(Math.round(cx) - 4, Math.round(cy), 3, 1); g.fillRect(Math.round(cx) + 2, Math.round(cy), 3, 1); g.fillRect(Math.round(cx), Math.round(cy) - 4, 1, 3); g.fillRect(Math.round(cx), Math.round(cy) + 2, 1, 3);
      g.globalAlpha = 0.45; g.fillStyle = '#e5484d';
      for (q = 14; q < dd - 6; q += 5) g.fillRect(Math.round(e.x + Math.cos(ang) * q), Math.round(e.y + Math.sin(ang) * q), 1, 1);
      g.globalAlpha = 1;
    }
  }
// 把長戟的圖畫在 (x, y)：rot 是戟尖指的方向。cut > 0 = 戟頭那一段不畫（插在地裡）；mid = true 以長桿中間為軸（飛行、旋轉用）
  function drawHalberd(x, y, rot, cut, mid, owner) {
    var oe = owner ? entById(owner) : null, oc = oe ? charOf(oe) : PA.CHARACTERS.at(owner && PA.Net && PA.Net.roster && PA.Net.roster[owner] ? PA.Net.roster[owner].ch : 0);
    if (PA.Quartet && PA.Quartet.pole(g, oc, oe && oc.hunger ? hungerLv(oe) : 0, x, y, rot, cut, mid)) return;      // V0.37：溫迪戈擲出去的和拿在手上的同一支；劇本裡的盾衛照舊
    var spr = GUARDW >= 0 ? S.weapons[GUARDW] : null; if (!spr) return;
    var w = spr.img.width - (cut || 0), h = spr.img.height;
    g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(rot); if (Math.cos(rot) < 0) g.scale(1, -1);
    g.drawImage(spr.img, 0, 0, w, h, mid ? -(spr.img.width >> 1) : -w, -spr.py, w, h);
    g.restore();
  }
  // 寒氣（畫在地上）和還插在寒氣中間的長戟
  function drawFrosts(st) {
    var fs = st.frosts, now = st.frostNow, i, f;
    if (!fs || !fs.length) return;
    FX.drawFrost(g, st.cam, fs.filter(function (q) { return !q.ruin; }), now); if (PA.Ruin) PA.Ruin.fog(g, st.cam, fs, now);      // V0.61：第 4 級是黑紅色的霧
    for (i = 0; i < fs.length; i++) {
      f = fs[i]; if (!f.stuck || f.until - now <= 0) continue;
      var age = now - (f.born || now), wob = age < 0.4 ? Math.sin(age * 55) * 0.16 * (1 - age / 0.4) : 0;
      g.fillStyle = 'rgba(10,8,16,0.4)'; g.fillRect(Math.round(f.x - Math.cos(f.ang) * 12) - 6, Math.round(f.y - Math.sin(f.ang) * 12) + 3, 12, 2);
      drawHalberd(f.x, f.y - 2, f.ang + wob, 8, false, f.o);
      if (f.ruin) { if (PA.Ruin) PA.Ruin.planted(g, f, now); continue; }
      g.fillStyle = '#dff4ff'; FX.pdisc(g, f.x, f.y, 2);      // 插進去的地方一小堆碎冰
      g.fillStyle = (Math.floor(now * 6) & 1) ? '#ffffff' : '#9fd8ff'; g.fillRect(Math.round(f.x) - 3, Math.round(f.y) + 1, 1, 1); g.fillRect(Math.round(f.x) + 2, Math.round(f.y) - 2, 1, 1); g.fillRect(Math.round(f.x) + 1, Math.round(f.y) + 2, 1, 1);
    }
  }
  /*
   * 毀滅之戟蓄力中的方向提示（每個人都看得到，才有機會躲）：一條從他身上沿著瞄準方向伸出去的通道——兩邊是長戟打得到的寬度，
   * 中間的亮點往前流動，盡頭一個箭頭；越接近擲出去越亮，最後四分之一秒紅白閃爍。牆擋得住的地方通道就停。
   * 自己蓄力時通道停在準心的位置（落點；準心推到畫面邊緣 = 最遠，st.hurlFar），多畫落地衝擊與寒氣的範圍；別人只知道方向，所以通道畫到最遠。
   */
  function drawHurlAim(st) {
    var now = st.now, MAP = PA.MAP, i, e, v, K, d;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive || e.act !== ACT.CHAR_WIND) continue;
      K = charSkillOf(e, 'hurl'); if (!K) continue;
      v = st.vis[e.id];
      // 最遠距離：無止境的飢餓第 3 級起變遠（V0.7.2）
      var HV = PA.CHARACTERS.hurlStats(K, PA.CHARACTERS.hungerMods(charOf(e).hunger, hungerLv(e))), range = HV.range;
      var c = v ? clamp01((now - v.chargeT) / (K.charge || 1)) : 0.5, a = e.aim, ux = Math.cos(a), uy = Math.sin(a), len = range, mine = !!(e.me && st.aimPt);
      if (mine && !st.hurlFar) len = Math.max(K.minRange, Math.min(range, Math.hypot(st.aimPt.x - e.x, st.aimPt.y - e.y)));
      var hit = MAP && MAP.raycast ? MAP.raycast(e.x, e.y, e.x + ux * len, e.y + uy * len) : null;
      if (hit) len = Math.max(0, Math.hypot(hit.x - e.x, hit.y - e.y) - 3);
      var hot = c > 0.75, blink = Math.floor(now * 14) & 1, col = hot ? (blink ? '#ffffff' : '#ff5a5f') : '#9fd8ff', hr = K.hitRadius, ex = e.x + ux * len, ey = e.y + uy * len, cA = HV.ruin ? '#c8102e' : '#9fd8ff', cB = HV.ruin ? '#6e0f1c' : '#5fb0e8'; if (HV.ruin && !hot) col = '#e5283c';      // V0.61
      g.globalAlpha = 0.07 + 0.1 * c; g.fillStyle = cA;
      for (d = 12; d < len; d += 2) FX.pline(g, e.x + ux * d - uy * (hr - 1), e.y + uy * d + ux * (hr - 1), e.x + ux * d + uy * (hr - 1), e.y + uy * d - ux * (hr - 1));
      g.globalAlpha = 0.35 + 0.55 * c; g.fillStyle = hot ? col : cB;
      for (d = 12; d < len; d += hot ? 2 : 3) { g.fillRect(Math.round(e.x + ux * d - uy * hr), Math.round(e.y + uy * d + ux * hr), 1, 1); g.fillRect(Math.round(e.x + ux * d + uy * hr), Math.round(e.y + uy * d - ux * hr), 1, 1); }
      g.globalAlpha = 0.5 + 0.5 * c; g.fillStyle = col;
      for (d = 12; d < len; d++) if (((((d - now * 110) % 12) + 12) % 12) < 5) g.fillRect(Math.round(e.x + ux * d), Math.round(e.y + uy * d), 1, 1);
      FX.pline(g, ex, ey, ex - ux * 7 - uy * 6, ey - uy * 7 + ux * 6); FX.pline(g, ex, ey, ex - ux * 7 + uy * 6, ey - uy * 7 - ux * 6);
      if (mine) {
        g.globalAlpha = 0.08 + 0.1 * c; g.fillStyle = cA; FX.pdisc(g, ex, ey, HV.blastRadius);
        g.globalAlpha = 0.55 + 0.4 * c; g.fillStyle = col; dring(ex, ey, HV.blastRadius, 3, now * 18); FX.pring(g, ex, ey, 3);
        g.globalAlpha = 0.14; g.fillStyle = '#f4f4ec'; dring(e.x, e.y, range, 2, now * 6);
      }
      g.globalAlpha = 0.5 + 0.45 * c; g.fillStyle = col; FX.pring(g, e.x, e.y + 4, Math.round(20 - 9 * c)); dring(e.x, e.y + 4, 14, 2, -now * 16);
      g.globalAlpha = 1;
    }
  }
  // 飛行中的長戟：去程戟尖朝前直直飛，回程一邊轉一邊飛回主人手上；影子留在地上
  function drawSpears(st) {
    var sp = st.spears, cam = st.cam, i, s;
    if (!sp || !sp.length) return;
    for (i = 0; i < sp.length; i++) {
      s = sp[i];
      if (s.hide || s.x < cam.x - 30 || s.y < cam.y - 30 || s.x > cam.x + View.w + 30 || s.y > cam.y + View.h + 30) continue;
      g.fillStyle = 'rgba(10,8,16,0.4)'; g.fillRect(Math.round(s.x) - 7, Math.round(s.y) + 4, 14, 2);
      if (s.ruin && PA.Ruin) { var sa = s.ang + (s.ph === 3 ? Math.PI : 0) + PA.Ruin.sway(st.now, s.o); PA.Ruin.coil(g, s.x, s.y - 7, sa, st.now, 0); drawHalberd(s.x, s.y - 7, sa, 0, true, s.o); PA.Ruin.coil(g, s.x, s.y - 7, sa, st.now, 1); continue; }      // V0.61：能量纏著它扭動；飛回來是被拖著走，不打轉
      drawHalberd(s.x, s.y - 7, s.ph === 3 ? s.spin : s.ang, 0, true, s.o);
      g.fillStyle = (Math.floor(st.now * 20) & 1) ? '#ffffff' : '#9fd8ff';
      if (s.ph !== 3) FX.pdisc(g, s.x + Math.cos(s.ang) * 16, s.y - 7 + Math.sin(s.ang) * 16, 1);
    }
  }
  // 瞄準眉心的雷射：從槍口沿瞄準方向打到牆或第一個人為止。每個人都看得到（伺服器把開著技能的狀態送給所有人）。
  function drawLasers(st) {
    var now = st.now, MAP = PA.MAP, i, j, e, o;
    for (i = 0; i < st.ents.length; i++) {
      e = st.ents[i]; if (!e.alive || e.act !== ACT.FOCUS) continue;
      var Wp = W[e.w], range = (Wp && Wp.range) || 600, ux = Math.cos(e.aim), uy = Math.sin(e.aim);
      var x0 = e.x + ux * 12, y0 = e.y + uy * 12, x1 = e.x + ux * range, y1 = e.y + uy * range, end = range;
      var hit = MAP && MAP.raycast ? MAP.raycast(e.x, e.y, x1, y1) : null;
      if (hit) end = Math.hypot(hit.x - e.x, hit.y - e.y);
      var onMan = false;
      for (j = 0; j < st.ents.length; j++) {                 // 照到人就停在他身上
        o = st.ents[j]; if (o === e || !o.alive || o.act === ACT.AIR) continue;
        var rx = o.x - e.x, ry = o.y - e.y, along = rx * ux + ry * uy, perp = Math.abs(rx * uy - ry * ux);
        if (along > 12 && along < end && perp <= CFG.PLAYER_R + 1) { end = along; onMan = true; }
        var bd = charOf(o).stats.body;                       // 站著的大圖（環繞世界之蛇）：照她的受擊形狀，照到頭也停
        if (bd) for (var bk = 0; bk <= 10; bk++) { var by = ry - bd.from - (bd.to - bd.from) * bk / 10; along = rx * ux + by * uy; if (along > 12 && along < end && Math.abs(rx * uy - by * ux) <= bd.r) { end = along; onMan = true; } }
      }
      if (end <= 12) continue;
      x1 = e.x + ux * end; y1 = e.y + uy * end;
      var fl = Math.floor(now * 30) & 1;
      g.globalAlpha = 0.28; g.fillStyle = '#ff3b40'; FX.pline(g, x0 + uy, y0 - ux, x1 + uy, y1 - ux); FX.pline(g, x0 - uy, y0 + ux, x1 - uy, y1 + ux);
      g.globalAlpha = fl ? 0.95 : 0.75; g.fillStyle = '#ff3b40'; FX.pline(g, x0, y0, x1, y1);
      g.globalAlpha = 1; g.fillStyle = '#ff3b40'; FX.pdisc(g, x1, y1, onMan ? 2 : 1);
      g.fillStyle = '#ffffff'; g.fillRect(Math.round(x1), Math.round(y1), 1, 1);
      if (onMan && fl) { g.fillStyle = '#ff3b40'; FX.pring(g, x1, y1, 4); }
    }
    g.globalAlpha = 1;
  }

  var Render = PA.Render = {
    styleOf: styleOf,

    init: function (canvas) {
      S = PA.Sprites;
      g = PA.Sprites.smart(canvas.getContext('2d'));
      g.imageSmoothingEnabled = false;
    },

    draw: function (st) {
      var cam = st.cam, now = st.now, i, e, v, MAP = PA.MAP, n = 0;
      var RES = View.res || 1; g.setTransform(RES, 0, 0, RES, 0, 0);
      g.imageSmoothingEnabled = false;
      g.globalAlpha = 1;
      g.fillStyle = '#14121c'; g.fillRect(0, 0, View.w, View.h);
      g.translate(-cam.x, -cam.y); g.world = true;
      // 地圖（只畫鏡頭範圍）
      var layer = MAP.tokyo && PA.Tokyo ? null : MAP.casino && PA.Casino ? null : S.mapLayer ? S.mapLayer(MAP) : S.map;      // V0.56：賭場太大，分塊畫（casino.js）
      if (MAP.casino && PA.Casino) PA.Casino.base(g, cam, View.w, View.h);
      if (MAP.tokyo && PA.Tokyo) PA.Tokyo.base(g, cam, View.w, View.h, now);      // V0.60：東京一層一層分開算
      var sx = Math.max(0, cam.x), sy = Math.max(0, cam.y), sw = Math.min(MAP.PW - sx, View.w + cam.x - sx), sh = Math.min(MAP.PH - sy, View.h + cam.y - sy);
      if (layer && sw > 0 && sh > 0) g.drawImage(layer, sx, sy, sw, sh, sx, sy, sw, sh);

      FX.drawGround(g, cam);
      if (PA.Story && PA.Story.themed(MAP)) PA.Story.ground(g, cam, View.w, View.h, now);      // 關隘（V0.13）：腳印、門、火焰、地上的人
      if (MAP.theme === 'yule' && PA.Yuletown) PA.Yuletown.ground(g, cam, View.w, View.h, now);      // 聖誕街區（V0.22）：彩燈、樹頂的星星、煙囪的火
      if (MAP.casino && PA.Casino) PA.Casino.ground(g, cam, View.w, View.h, now, st.ents, function (q) { var vq = st.vis[q.id]; if (vq) drawPlayer(q, vq, now); });      // 賭場（V0.56）：會動的擺設、門、帶路的箭頭
      if (MAP.tokyo && PA.Tokyo) PA.Tokyo.ground(g, cam, View.w, View.h, now);      // 東京（V0.60）：螢幕看板、倒影、行人、電車、墜落的影子
      if (MAP.trench && PA.Trench) PA.Trench.ground(g, cam, View.w, View.h, now);      // 戰壕（V0.73）：新的彈坑、落點的紅圈、槍架
      if (MAP.opera && PA.OperaHouse) PA.OperaHouse.ground(g, cam, View.w, View.h, now);      // 歌劇院（V0.54）：燭火、水晶燈掉下來之後變暗、影子、殘骸
      if (PA.Gilded) PA.Gilded.drawGround(g, cam, now, st.ents);       // 金色預警、地裂（V0.9.5）
      if (PA.WildHunt) PA.WildHunt.drawGround(g, cam, now);            // 馬蹄印、荊棘形的斬痕（V0.11）
      if (PA.DevilShot) PA.DevilShot.drawGround(g, cam, now, st.ents);      // 射擊法陣和路徑、傾洩魔彈的影子、燒焦的彈道（V0.16）
      if (PA.Guise) PA.Guise.drawGround(g, cam, now);                  // 四足奔行的抓痕、丟在地上的皮、學舌的腳印（V0.17）
      if (PA.Kennel) PA.Kennel.drawGround(g, cam, now, st.ents);      // 煙霧彈的影子、開著的後門前面的箭頭（V0.64）
      if (PA.Leviathan) PA.Leviathan.drawGround(g, cam, now, st.ents, st.vis);      // 盤蛇影子、巨尾的影子和地裂（V0.19）
      if (PA.WyrmFX) PA.WyrmFX.drawGround(g, cam, now);                // 地上的毒液、掉在地上的龍鱗（V0.63）
      if (PA.Destiny) PA.Destiny.drawLines(g, cam, now, st.ents);      // 連結、盟約的線（V0.33）
      if (PA.Colossus) PA.Colossus.drawGround(g, cam, now, st.ents, st.vis);      // 大劍的刮痕、舉劍的範圍、落地的衝擊（V0.45）
      if (PA.Ruin) PA.Ruin.ground(g, cam, now, st.ents);               // 第 4 級的毀滅之戟：地面的裂縫、蓄力時吸過去的光（V0.61）
      if (PA.Elegy) PA.Elegy.drawGround(g, cam, now);                  // 黑蝶的預告（V0.51）
      if (PA.Ensemble) PA.Ensemble.drawGround(g, cam, now);            // 指揮台、沒有臉的樂手（V0.47）
      if (PA.Masque) PA.Masque.drawGround(g, cam, now, st.ents);       // 凝固的血、聚光燈（V0.43）
      if (PA.Liturgy) PA.Liturgy.drawGround(g, cam, now, st.ents, st.vis);      // 錘影、審判的範圍（V0.36）
      if (PA.Kagura) PA.Kagura.drawGround(g, cam, now);                // 三千大世界的神龕、森羅炎象的火、塌陷（V0.27）
      if (PA.Allure) PA.Allure.drawGround(g, cam, now, st.ents);       // 深淵、香霧、地面的龜裂、落點的預警（V0.12）
      if (PA.Realm) PA.Realm.ground(g, cam, now);                      // 國度、豎著的長刀、空洞（V0.65）：蓋過牆，在物品和人的下面

      // 補給箱
      var sups = MAP.supplies || [];
      for (i = 0; i < sups.length; i++) {
        var sp = sups[i], on = !!(st.supplies & (1 << i));
        if (sp.x < cam.x - 12 || sp.y < cam.y - 12 || sp.x > cam.x + View.w + 12 || sp.y > cam.y + View.h + 12) continue;
        g.drawImage(on ? S.supply.on : S.supply.off, Math.round(sp.x) - 6, Math.round(sp.y) - 6);
        if (on) { g.globalAlpha = 0.35 + 0.3 * Math.sin(now * 4 + i); g.fillStyle = '#8fffb0'; FX.pring(g, sp.x, sp.y, 9 + (Math.floor(now * 3 + i) & 1)); g.globalAlpha = 1; }
      }

      if (PA.Quartet) PA.Quartet.tick();
      if (S.tick) S.tick();                                // 用到才算的角色圖（食腐者之王的 64×64）：這一幀可以花的時間重新算起
      // 食腐者之王（V0.9.1）：天色變暗、祭壇、死亡風暴、鐘盤都先畫——在所有人留在地上的法術、預警、物品和人的下面
      if (PA.Requiem) PA.Requiem.sky(g, cam, View.w, View.h);
      if (st.zones && st.zones.length) FX.drawZones(g, cam, st.zones, st.zoneNow, false, true);
      drawFrosts(st);
      if (st.mists && st.mists.length) FX.drawMists(g, cam, st.mists, st.mistNow, false);       // 血液擴散的血霧（V0.8.1）：地上那一層
      if (st.zones && st.zones.length) FX.drawZones(g, cam, st.zones, st.zoneNow, false);      // 巫妖留在場上的法術（V0.8）：地上那一層
      if (st.links && st.links.length) FX.drawLinks(g, st.links, function (id) { for (var q = 0; q < st.ents.length; q++) if (st.ents[q].id === id) return st.ents[q].alive ? st.ents[q] : null; return null; }, st.zoneNow);
      drawItems(st);
      if (PA.Heist) { PA.Heist.drawGround(g, cam, now, st.ents); PA.Heist.drawItems(g, cam, now); }      // 偷禮物（V0.22）：腳下的隊伍圈、地上的禮物
      if (PA.Ctf) PA.Ctf.drawGround(g, cam, now);                      // 奪旗（V0.69）：旗台、自家區、地上的旗
      if (PA.Clash) PA.Clash.drawGround(g, cam, now, st.ents);         // 團隊擊倒賽（V0.41）：腳下的隊伍圈
      if (PA.Yule) PA.Yule.drawItems(g, cam, now);         // 煙囪、地上的禮物盒、咬著人的盒子（V0.21）
      drawSkillGround(st);
      drawBloodNight(st);
      ents = st.ents;
      if (PA.BossView) PA.BossView.ground(g, now);         // Boss 模式（V0.10）：降臨、換階段、倒下的演出
      drawMonarchGround(st);                               // 血宴君王這一類（V0.9.4）：血跡、蓄力的預警、噴出來的血流、升空的範圍、血繭底下的法陣
      drawCharAim(st);
      drawHurlAim(st);
      if (PA.Leviathan && st.tailAim) PA.Leviathan.drawAim(g, st.tailAim, st.aimPt, now);      // 巨尾的範圍圈（V0.19，只有自己看得到）

      // 屍體（被打飛一小段後停下，幾秒後淡出）
      var cn = st.corpseN === undefined ? st.corpses.length : st.corpseN;
      for (i = 0; i < cn; i++) {
        var c = st.corpses[i], age = now - c.t, k = Math.min(1, age / 0.25), slide = (c.push || 7) * k * (2 - k);
        if (c.x < cam.x - 66 || c.y < cam.y - 30 || c.x > cam.x + View.w + 66 || c.y > cam.y + View.h + 66) continue;
        if (c.split && age > 0.26) continue;                // V0.65（利刃）：裂開之後化進國度裡
        g.globalAlpha = age > 6 ? Math.max(0, 1 - (age - 6) / 2) : 1;
        var cimg = S.corpse(c.color, c.ch);
        if (PA.Quartet && PA.Quartet.kindOf(PA.CHARACTERS.at(c.ch || 0)) && PA.Quartet.corpse(g, c, now, S.char(c.color, c.ch, c.qLv || 0))) continue;      // 吸血鬼、溫迪戈、巫妖、利刃（V0.37）：逐格倒下
        if (PA.WyrmFX && PA.CHARACTERS.at(c.ch || 0).look.head === 'lindworm' && PA.WyrmFX.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 林德蠕龍（V0.63）：身體從尾巴開始一節一節癱下來，頭最後才落地
        if (PA.Bloom && PA.CHARACTERS.at(c.ch || 0).look.head === 'rose' && PA.Bloom.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 快樂玫瑰（V0.62）：逐格倒下
        if (PA.Minilove && PA.CHARACTERS.at(c.ch || 0).look.head === 'coif' && PA.Minilove.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 傷害控制（V0.71）：逐格倒下
        if (PA.Qin && PA.CHARACTERS.at(c.ch || 0).look.head === 'ruyi' && PA.Qin.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 如意（V0.68）：散成光
        if (PA.Bulwark && PA.CHARACTERS.at(c.ch || 0).look.head === 'imperial' && PA.Bulwark.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 禁軍（V0.67）：逐格倒下
        if (PA.Moonlit && PA.CHARACTERS.at(c.ch || 0).look.head === 'lunar' && PA.Moonlit.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 月面騎士（V0.66）：逐格倒下
        if (PA.Kennel && PA.CHARACTERS.at(c.ch || 0).look.head === 'hound' && PA.Kennel.corpse(g, c, now)) continue;      // 獵犬（V0.64）：殘骸，綠燈一盞一盞滅掉
        if (PA.Elegy && PA.CHARACTERS.at(c.ch || 0).look.head === 'banshee' && PA.Elegy.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 女妖（V0.51）：逐格倒下，最後散成蝴蝶
        if (PA.Ensemble && PA.CHARACTERS.at(c.ch || 0).look.head === 'maestro' && PA.Ensemble.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 樂團指揮（V0.47）：逐格倒下，最後散成音符
        if (PA.Masque && PA.CHARACTERS.at(c.ch || 0).look.head === 'phantom' && PA.Masque.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 魅影（V0.43）：逐格倒下，最後散成碎布
        if (PA.Destiny && PA.CHARACTERS.at(c.ch || 0).look.head === 'fortuna' && PA.Destiny.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 福爾圖娜（V0.33）：逐格倒下，最後散成金絲
        if (PA.Kagura && PA.CHARACTERS.at(c.ch || 0).look.head === 'miko' && PA.Kagura.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 巫女（V0.27）：逐格倒下，最後化成符紙
        if (PA.Yule && PA.CHARACTERS.at(c.ch || 0).look.head === 'yulefiend' && PA.Yule.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 聖誕魔人（V0.21）：逐格倒下
        if (PA.Guise && PA.CHARACTERS.at(c.ch || 0).look.head === 'skinwalker' && PA.Guise.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 皮行者（V0.17）：逐格倒下
        if (PA.Leviathan && PA.CHARACTERS.at(c.ch || 0).look.head === 'serpent' && PA.Leviathan.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 環繞世界之蛇（V0.19）：逐格倒下
        if (PA.DevilShot && PA.CHARACTERS.at(c.ch || 0).look.head === 'marksman' && PA.DevilShot.corpse(g, c, now, S.char(c.color, c.ch))) continue;      // 魔彈射手（V0.16）：逐格倒下
        if (PA.Requiem && PA.Requiem.corpse(g, c, now, PA.CHARACTERS.at(c.ch || 0).look.souls ? S.char(c.color, c.ch) : null, cimg)) continue;      // 食腐者之王塌落的長袍、被即死年化成灰的人
        g.save(); g.translate(Math.round(c.x + Math.cos(c.ang) * slide), Math.round(c.y + Math.sin(c.ang) * slide)); g.rotate(c.ang);
        g.drawImage(cimg, -(cimg.width >> 1), -(cimg.height >> 1)); g.restore();
      }
      g.globalAlpha = 1;
      if (PA.Elegy) PA.Elegy.drawBloom(g, cam, now);       // 小白花（V0.51，只有女妖自己看得到）

      // 玩家（依 y 排序，下面的蓋住上面的）。鏡頭外的人不畫。
      for (i = 0; i < st.ents.length; i++) {
        e = st.ents[i];
        if (!e.alive) continue;
        if (e.x < cam.x - 64 || e.y < cam.y - 36 || e.x > cam.x + View.w + 64 || e.y > cam.y + View.h + 96) continue;      // 四周多留一點：48×48 的角色（狼之時刻、血宴君王、品牌經理）露出半個身體也要畫；下緣再多一點：品牌經理躍起時（V0.9.5）人畫在位置上面好幾十個像素
        list[n++] = e;
      }
      list.length = n;
      if (n > 1) list.sort(byY);
      if (PA.WyrmFX) PA.WyrmFX.drawBodies(g, cam, now, st.ents, st.vis);      // 林德蠕龍一節一節的身體（V0.63）：在所有人的下面、屍體和地上的東西的上面
      drawShades(st);                                      // 巫妖的陰影分身（V0.8）
      if (PA.Realm) PA.Realm.echoes(g, now, st.ents, function (q) { var vq = st.vis[q.id]; if (vq) drawPlayer(q, vq, now); });      // 非線性移動（V0.65）：還留在原地的那一個
      for (i = 0; i < n; i++) { e = list[i]; v = st.vis[e.id]; if (v) drawPlayer(e, v, now); }

      if (st.zones && st.zones.length) FX.drawZones(g, cam, st.zones, st.zoneNow, true);       // 法術蓋在人身上的那一層（黑影、漩渦的核心、火浪的前緣）
      if (st.mists && st.mists.length) FX.drawMists(g, cam, st.mists, st.mistNow, true);        // 血霧飄在人身上的血氣（V0.8.1）
      drawGrenades(st);
      drawSpears(st);
      drawLasers(st);
      FX.drawTop(g);
      if (PA.Gilded) PA.Gilded.drawTop(g, cam, now, st.ents);          // 金釘、釘子追擊、黑金的粒子（V0.9.5）
      if (PA.WildHunt) PA.WildHunt.drawTop(g, cam, now);               // 刀光、速度線、幽藍的火星（V0.11）
      if (PA.DevilShot) PA.DevilShot.drawTop(g, cam, now, st.ents);    // 魔彈、光束、空中的立體法陣（V0.16）
      if (PA.Guise) PA.Guise.drawTop(g, cam, now, st.ents);            // 爪痕、飛散和收攏的皮、撕皮的一圈（V0.17）
      if (PA.Leviathan) PA.Leviathan.drawTop(g, cam, now);             // 巨尾、水花、鱗片碎片（V0.19）
      if (PA.Yule) PA.Yule.drawTop(g, cam, now, st.ents);              // 樺樹枝、長爪、煤灰、整人玩具、打開的禮物（V0.21）
      if (PA.Destiny) PA.Destiny.drawTop(g, cam, now, st.ents);        // 金幣、獎勵、道破的鎖、金線救命、斷掉的線（V0.33）
      if (PA.Colossus) PA.Colossus.drawTop(g, cam, now);               // 重斬、牆上的裂痕、碎石（V0.45）
      if (PA.Ruin) PA.Ruin.top(g, cam, now);                           // 尾跡、衝擊波、爪痕（V0.61）
      if (PA.WyrmFX) PA.WyrmFX.drawTop(g, cam, now, st.ents);          // 毒霧、飛散的鱗片、塵土（V0.63）
      if (PA.Bloom) PA.Bloom.drawTop(g, cam, now, st.ents);            // 飄的花瓣、刺出去的藤尾、笑聲（V0.62）
      if (PA.Minilove) PA.Minilove.drawTop(g, cam, now, st.ents);      // 電弧、處決的殘影與刀光、免疫的眼睛、醫療的十字（V0.71）
      if (PA.Qin) PA.Qin.drawTop(g, cam, now, st.ents);                // 肝腸寸斷、流光、反彈、寶珠的碎片（V0.68）
      if (PA.Bulwark) PA.Bulwark.drawTop(g, cam, now, st.ents);        // 橫掃的弧、砸地、火花、碎石、白氣（V0.67）
      if (PA.Moonlit) PA.Moonlit.drawTop(g, cam, now, st.ents);        // 強光、連擊的刀光、飛行中的長槍和光痕、自己的瞄準線（V0.66）
      if (PA.Kennel) PA.Kennel.drawTop(g, cam, now, st.ents);          // 飛彈、煙霧彈、砲口火光、爆炸、鎖定的框（V0.64）
      if (PA.Realm) PA.Realm.top(g, cam, now, st.ents);                // 身上的算式、趨同性消耗的雜訊、坍縮、裂開的身體（V0.65）
      if (PA.Elegy) PA.Elegy.drawTop(g, cam, now, st.ents);            // 飛著的蝴蝶、哭聲、灰燼（V0.51）
      if (PA.Ensemble) PA.Ensemble.drawTop(g, cam, now, st.ents);      // 台子的生命、音符、從頭再奏、情報的標記（V0.47）
      if (PA.Masque) PA.Masque.drawTop(g, cam, now, st.ents, st.aimPt, st.selfEnt);      // 刀光、鞭子、面具碎片、碎布、環繞的殘影、準心旁的下一把（V0.43）
      if (PA.Liturgy) PA.Liturgy.drawTop(g, cam, now, st.ents);        // 落下的釘、敲釘的巨錘、永久刪除、方塊和光粒（V0.36）
      if (PA.Kagura) PA.Kagura.drawTop(g, cam, now, st.ents);          // 結界、鳥居、絲線、斬擊、白痕、森羅的光點（V0.27）
      if (PA.Ctf) PA.Ctf.drawTop(g, cam, now, st.ents, liftOf);        // 扛在頭上的旗（V0.69）
      if (PA.Heist) PA.Heist.drawTop(g, cam, now);                     // 禮物掉進煙囪、金色的光點（V0.22）
      if (MAP.theme === 'yule' && PA.Yuletown) PA.Yuletown.over(g, cam, View.w, View.h, now);      // 飄雪（V0.22）
      if (MAP.casino && PA.Casino) PA.Casino.over(g, cam, View.w, View.h, now, st.selfEnt, st.ents, function (q) { var vq = st.vis[q.id]; if (vq) drawPlayer(q, vq, now); });      // 賭場（V0.56）：大吊燈、霓虹字
      if (MAP.tokyo && PA.Tokyo) PA.Tokyo.over(g, cam, View.w, View.h, now);      // 東京（V0.60）：雨、紅光、掉下去的人
      if (MAP.trench && PA.Trench) PA.Trench.over(g, cam, View.w, View.h, now);      // 戰壕（V0.73）：重機槍、炮彈、爆炸、陰天和照明彈
      if (MAP.opera && PA.OperaHouse) PA.OperaHouse.over(g, cam, View.w, View.h, now, st.selfEnt);      // 歌劇院（V0.54）：布幕、水晶燈、碎玻璃、耐久條
      if (PA.Allure) PA.Allure.drawTop(g, cam, now, st.ents);          // 飛吻、鞭痕、愛心與黑羽、影手、光束（V0.12）
      if (PA.Story && PA.Story.themed(MAP)) PA.Story.over(g, cam, View.w, View.h, now);        // 關隘（V0.13）：屋頂、煙、霧、光、飄雪
      if (st.fogs && st.fogs.length) FX.drawFog(g, cam, st.fogs, st.fogNow);       // 死亡黑霧：蓋在人身上（半透明），血條和名字還看得到

      if (PA.Realm) PA.Realm.doubles().forEach(function (q) { var vq = st.vis[q.id]; if (vq) drawBars(q, vq, now, st.me); });      // V0.65：還留在原地的那一個也有血條
      for (i = 0; i < n; i++) { e = list[i]; v = st.vis[e.id]; if (v && !(e.fl & FL.DOWN) && e.act !== ACT.BAT && e.act !== ACT.ORBIT) drawBars(e, v, now, st.me); if (v && PA.DevilShot) PA.DevilShot.mark(g, e, Math.round(e.x), Math.round(e.y) - riseOf(e, v, now), liftOf(e), now); if (v && PA.Huh) PA.Huh.draw(g, e, e.x, e.y - riseOf(e, v, now) - liftOf(e) - 23, now); }      // 契約的愛人標記（V0.16，只有射手自己看得到）；飛行中（打不到）不畫血條

      // 煙霧蓋在最上面，裡面的東西看不到
      if (st.smokes && st.smokes.length) FX.drawSmoke(g, cam, st.smokes, st.smokeNow, st.peek);
      if (st.dim) FX.drawDim(g, cam, st.dim.x, st.dim.y, st.dim.sight, st.dim.k, now);         // 自己被「古老的窸窣」罩住（V0.8）：身邊以外全部暗下來
      if (PA.Yule) PA.Yule.drawNight(g, cam, now, st.selfEnt);      // 聖誕驚魂夜（V0.21）：燈滅了、黑雪；敵人只看得到身邊
      g.setTransform(RES, 0, 0, RES, 0, 0);
      if (PA.Realm) PA.Realm.screen(g, cam, View.w, View.h, now);      // 非線性移動：出現的瞬間周圍的畫面錯開一格（V0.65）
      if (PA.DevilShot) PA.DevilShot.drawScreen(g, cam, View.w, View.h, now, st.ents);      // 愛人的畫面邊緣、瞄準時的方向提示（V0.16）
      if (PA.Bloom) PA.Bloom.drawScreen(g, cam, View.w, View.h, now, st.ents);      // 狂喜與戒斷：前半鮮豔搖晃、後半褪色發抖（V0.62）
      if (PA.Moonlit) PA.Moonlit.drawScreen(g, cam, View.w, View.h, now, st.ents);      // 被瞄準線掃到：畫面四邊很淡的一閃（V0.66）
      if (PA.Elegy) PA.Elegy.drawScreen(g, cam, View.w, View.h, now, st.ents);      // 無盡悲嘆：天色變暗、畫面被蝴蝶淹沒（V0.51）
      if (PA.Ensemble) PA.Ensemble.drawScreen(g, cam, View.w, View.h, now);      // 畫面邊緣的淡光和五線譜（V0.47）
      if (PA.Masque) PA.Masque.drawScreen(g, cam, View.w, View.h, now);      // Furioso 的聚光燈外面暗下來（V0.43，只有當事人）
      if (PA.Kagura) PA.Kagura.drawScreen(g, cam, View.w, View.h, now);      // 畫面慢慢染紅、拔刀的白線、空間錯開（V0.27）
    },

    /*
     * 高解析度覆蓋層：暱稱、武器、傷害數字、準星、互動提示
     *   o: {og, w, h, k(世界像素→覆蓋層像素的倍率), names(id→暱稱), mouse{x,y}(覆蓋層像素) 或 null,
     *       spread, hitMark(0~1), killMark, prompt{x,y,text,color} 或 null, showNames}
     */
    drawOverlay: function (st, o) {
      var og = o.og, cam = st.cam, k = o.k, now = st.now, i;
      og.setTransform(1, 0, 0, 1, 0, 0);
      og.clearRect(0, 0, o.w, o.h);
      function toScreen(wx, wy) { return { x: (wx - cam.x) * k, y: (wy - cam.y) * k }; }
      og.textAlign = 'center'; og.textBaseline = 'alphabetic'; og.lineJoin = 'round';
      var CM = PA.Comms && PA.Comms.on ? PA.Comms : null;

      if (o.showNames) {
        var px = Math.max(10, Math.round(k * 3.5));
        og.font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
        for (i = 0; i < st.ents.length; i++) {
          var e = st.ents[i]; if (!e.alive || (charOf(e).npc && !e.skin)) continue;          // 喪屍（V0.9）不標名字
          if (e.act === ACT.ORBIT) continue;                                // V0.43：環繞中和目標疊在一起，名字不畫
          if (!e.me && PA.Liturgy && PA.Liturgy.mapClosed()) continue;      // V0.36：「小地圖與隊友標示」被 Close 關掉了——別人頭上的名字不顯示
          var v = st.vis[e.id], sxp = (e.x - cam.x) * k, syp = (e.y - 16 - liftOf(e) - (v ? riseOf(e, v, now) : 0) - (charOf(e).overflow && PA.CHARACTERS.overflowOfBits(charOf(e), e.ps || 0) ? 3 : 0) - cam.y) * k;
          if (sxp < -80 || syp < -20 || sxp > o.w + 80 || syp > o.h + 40) continue;
          var name = o.names[e.id] || '', doing;
          if (e.skin) name = e.me ? '偽裝：' + e.skin : name + '（偽裝成 ' + e.skin + '）';      // V0.17（皮行者）：只有自己和隊友的這一欄有東西；敵人收到的本來就是另一個名字
          var tl = PA.Heist ? PA.Heist.label(e, name) : null; if (!tl && PA.Clash) tl = PA.Clash.label(e, name); if (tl) name = tl.name;      // V0.22：隊伍的記號和顏色
          var ask = actSkill(e, v);
          if (ask) doing = ask.name;
          else if (PA.CHARACTERS.pinOfBits(e.ps)) doing = '被釘住';          // V0.9.4：血之冊封的處決演出
          else if (e.fl & FL.DOWN) doing = '被壓制';
          else if (PA.Trench && PA.Trench.mans(e.id)) doing = '重機槍';      // V0.73
          else doing = W[e.w] ? W[e.w].name : '';
          var wn = PA.OperaHouse && PA.MAP.opera && PA.OperaHouse.hides(e) || PA.MAP.casino && PA.CasinoLaw && PA.CasinoLaw.sheathed(e.id) ? '' : ' · ' + doing;      // V0.54：戴著半邊面具的敵人只看得到名字
          var w1 = og.measureText(name).width, w2 = og.measureText(wn).width, x0 = sxp - (w1 + w2) / 2;
          var hurt = v && now - v.hurtT >= 0 && now - v.hurtT < 0.35;
          if (CM) CM.box(e.id, x0, syp - px, w1 + w2, px * 1.25);          // V0.35：隊友的短句要讓開名字
          og.textAlign = 'left';
          og.lineWidth = Math.max(2, px / 4); og.strokeStyle = 'rgba(20,18,28,0.9)';
          og.strokeText(name, x0, syp); og.strokeText(wn, x0 + w1, syp);
          og.fillStyle = tl ? tl.color : hurt ? '#ff6b70' : (e.me ? '#f2c037' : '#f4f4ec'); og.fillText(name, x0, syp);
          og.fillStyle = hurt ? '#ff9a9e' : '#aab4c4'; og.fillText(wn, x0 + w1, syp);
          og.textAlign = 'center';
        }
      }

      FX.drawOverlay(og, toScreen, k);
      if (PA.MAP.tokyo && PA.Tokyo) PA.Tokyo.hud(og, k, o.w, o.h, cam, now);      // V0.60：出入口通往哪裡、電車還有幾秒
      if (PA.MAP.trench && PA.Trench) PA.Trench.hud(og, k, o.w, o.h, cam, now);      // V0.73：炮擊還有幾秒、槍的熱度
      if (PA.MAP.opera && PA.OperaHouse) PA.OperaHouse.hudBar(og, k, o.w, now);      // V0.54：畫面上方的水晶燈耐久
      if (PA.BossView && st.bo) PA.BossView.overlay(og, k, cam, st.ents, st.bo, now, PA.Net ? PA.Net.myId : 0);
      if (PA.Ctf) PA.Ctf.overlay(og, k, cam, o.w, o.h, st.selfEnt);      // V0.69：指向旗子、旗台的箭頭，旗自己回去的倒數
      if (PA.Heist) PA.Heist.overlay(og, k, cam, o.w, o.h, st.selfEnt);      // V0.22：指向煙囪、禮物的箭頭
      if (PA.Elegy) PA.Elegy.overlay(og, k, cam, now);      // 女妖的三行歌詞（V0.53）
      if (PA.MAP.casino && PA.Casino) PA.Casino.overlay(og, k, cam, o.w, o.h);      // V0.56：賭場的人說的話
      if (CM) CM.overlay(og, k, cam, o.w, o.h, st, function (e) { var v = st.vis[e.id]; return e.y - 16 - liftOf(e) - (v ? riseOf(e, v, now) : 0) - (charOf(e).overflow && PA.CHARACTERS.overflowOfBits(charOf(e), e.ps || 0) ? 3 : 0); });      // V0.35：隊友頭上的短句、集火的準星
      if (PA.Story && PA.Story.on) PA.Story.overlay(og, k, cam, o.w, o.h);      // 劇本（V0.13）：頭上的話、指路的箭頭、按 F 做什麼

      if (o.prompt) {
        var pp = toScreen(o.prompt.x, o.prompt.y - 12), fs = Math.max(11, Math.round(k * 4));
        og.font = '700 ' + fs + 'px "Noto Sans TC", "Microsoft JhengHei", sans-serif';
        og.textAlign = 'center';
        og.lineWidth = Math.max(2, fs / 4); og.strokeStyle = '#14121c'; og.strokeText(o.prompt.text, pp.x, pp.y);
        og.fillStyle = o.prompt.color || '#8fffb0'; og.fillText(o.prompt.text, pp.x, pp.y);
      }

      // 準星：間距跟著目前的散布變大；命中時出現 X
      if (o.mouse) {
        var mx = Math.round(o.mouse.x), my = Math.round(o.mouse.y), u = Math.max(2, Math.round(k * 0.75));
        var gap = Math.round(u * (2 + o.spread * 0.5)), len = u * 3, hot = o.hitMark > 0;
        var tick = function (x, y, w, h) { og.fillStyle = '#14121c'; og.fillRect(x - 1, y - 1, w + 2, h + 2); og.fillStyle = hot ? '#ff5a5f' : '#f4f4ec'; og.fillRect(x, y, w, h); };
        tick(mx - gap - len, my - u / 2 | 0, len, u); tick(mx + gap, my - u / 2 | 0, len, u);
        tick(mx - u / 2 | 0, my - gap - len, u, len); tick(mx - u / 2 | 0, my + gap, u, len);
        og.fillStyle = '#14121c'; og.fillRect(mx - (u / 2 | 0) - 1, my - (u / 2 | 0) - 1, u + 2, u + 2);
        og.fillStyle = '#f2c037'; og.fillRect(mx - (u / 2 | 0), my - (u / 2 | 0), u, u);
        if (hot) {
          var hl = u * (o.killMark ? 7 : 5), hg = u * 2, d;
          og.globalAlpha = Math.min(1, o.hitMark * 2); og.strokeStyle = o.killMark ? '#ff3b40' : (o.critMark ? '#fff27a' : '#ffffff'); og.lineWidth = u * (o.killMark ? 1.4 : 1); og.lineCap = 'butt';
          og.beginPath();
          for (d = 0; d < 4; d++) { var dx = d & 1 ? 1 : -1, dy = d & 2 ? 1 : -1; og.moveTo(mx + dx * hg, my + dy * hg); og.lineTo(mx + dx * hl, my + dy * hl); }
          og.stroke(); og.globalAlpha = 1;
        }
      }
    }
  };
})();
