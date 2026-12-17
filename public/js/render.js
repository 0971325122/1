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
 *
 * 地圖一律在呼叫當下讀 PA.MAP（換地圖後自動畫新的那張）。武器動作看武器資料的屬性決定，不寫死編號。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, W = PA.WEAPONS, FX = PA.FX;
  var SK = PA.SKILLS || {}, SKULL = SK.skull || PA.SKILL;
  var g = null, S = null;
  var SKIN = '#e9b98c';
  var list = [];                                         // 每幀重複使用的排序清單
  var downWhite = {};                                    // 倒地圖的全白版本（受擊閃白用）
  var FISTS = -1, SKULL_W = SKULL ? (SKULL.w === undefined ? 9 : SKULL.w) : 9;
  var HEAVY_WINDUP = 0.21;                               // 前搖這麼長的近戰武器用「高舉過頭往下劈」的動作
  (function () { for (var i = 0; i < W.length; i++) if (W[i].fists) { FISTS = i; break; } })();

  function hpColor(hp) { return hp > 60 ? '#4cc76a' : (hp > 30 ? '#f2c037' : '#e5484d'); }
  function byY(a, b) { return a.y - b.y; }
  function skillOf(code) { return code === 1 ? SK.barrage : (code === 2 ? SK.pound : (code === 3 ? SK.rush : null)); }

  // 近戰武器的動作類型
  function styleOf(Wp) {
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
    g.fillStyle = SKIN;                                   // 握著武器的手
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
  function drawGrabFists(e, v, now, x, y) {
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

  function drawWeapon(e, v, now, x, y) {
    var fl = e.fl, a = e.aim, flip = Math.cos(a) < 0, side = flip ? -1 : 1, spr, hold, rot = a, st, k;
    // ---- 碎顱猛擊：拿出大鎚 ----
    if (fl & (FL.CHARGE | FL.SKILL_WINDUP | FL.SKILL_STRIKE)) {
      spr = S.weapons[SKULL_W]; hold = spr.hold;
      if (fl & FL.CHARGE) {
        var ch = Math.min(1, (now - v.chargeT) / SKULL.chargeTime);
        rot = a - side * (1.5 + 0.6 * ch) + (Math.random() - 0.5) * 0.12 * ch;      // 越蓄越往後舉，還會抖
      } else if (fl & FL.SKILL_WINDUP) rot = a - side * 2.5;
      else { var t = Math.min(1, (now - v.skT) / SKULL.active); rot = a - side * (2.5 - 2.75 * t * (2 - t)); }
      drawSprite(spr, x, y, rot, hold, flip);
      return;
    }
    // ---- 拳環暴揍、痛扁在地：空手揍 ----
    if (fl & FL.GRAB) { drawGrabFists(e, v, now, x, y); return; }
    // ---- 超速：雙拳在前往前衝 ----
    if (fl & FL.DASH) { drawFist(x, y, a, 9, -2, true); drawFist(x, y, a, 7, 3, false); return; }

    var wi = e.w, Wp = W[wi];
    if (!Wp) return;
    spr = S.weapons[wi]; if (!spr) return;
    hold = spr.hold;
    if (Wp.type === 'melee') {
      var sw = W[v.swingW] || Wp, total = sw.windup + sw.active + 0.07, style = styleOf(Wp);
      st = now - v.swingT;
      var swinging = st >= 0 && st < total && v.swingW === wi;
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

  // 被抓住壓在地上的人：畫倒地的圖，挨揍時彈一下、閃白
  function drawDowned(e, v, now) {
    var x = Math.round(e.x), y = Math.round(e.y), color = (e.id - 1) % 16, ht = now - v.hurtT;
    var img = S.downed ? S.downed(color) : S.corpse(color), jx = 0, jy = 0;
    if (ht >= 0 && ht < 0.16) {
      var k = (1 - ht / 0.16) * (1.5 + (v.hurtPow || 1));
      jx = Math.round(Math.cos(v.hurtDir) * k); jy = Math.round(Math.sin(v.hurtDir) * k);
    } else if (Math.floor(now * 7 + e.id) % 5 === 0) jx = 1;                       // 掙扎
    g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 8, y + 4, 17, 3);
    if (ht >= 0 && ht < 0.07) {
      var wkey = img.width + ':' + color, wh = downWhite[wkey];
      if (!wh) {
        wh = downWhite[wkey] = document.createElement('canvas'); wh.width = img.width; wh.height = img.height;
        var wg = wh.getContext('2d'); wg.drawImage(img, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#ffffff'; wg.fillRect(0, 0, wh.width, wh.height);
      }
      img = wh;
    }
    g.save(); g.translate(x + jx, y + jy); g.rotate(v.downAng || 0);
    g.drawImage(img, -10, -7); g.restore();
    // 頭上轉星星：動彈不得
    g.fillStyle = '#f2c037';
    for (var i = 0; i < 3; i++) { var an = now * 9 + i * 2.094; g.fillRect(Math.round(x + Math.cos(an) * 5), Math.round(y - 9 + Math.sin(an) * 2), 1, 1); }
  }

  function drawPlayer(e, v, now) {
    var x = Math.round(e.x), y = Math.round(e.y), fl = e.fl;
    if (fl & FL.DOWN) { drawDowned(e, v, now); return; }
    var ch = S.char((e.id - 1) % 16);
    var dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8;
    var pose = v.moving ? 2 + (Math.floor(v.walk) & 3) : (((now * 1.6 + v.idle) % 2) < 1 ? 0 : 1);
    var ht = now - v.hurtT, ox = 0, oy = 0, k;
    // 受擊：往被打的方向頓一下，傷害越高頓得越遠；硬直期間身體一直往後仰
    if (ht >= 0 && ht < 0.14) { k = (1 - ht / 0.14) * (1.6 + (v.hurtPow || 1) * 0.9); ox = Math.round(Math.cos(v.hurtDir) * k); oy = Math.round(Math.sin(v.hurtDir) * k); }
    else if (fl & FL.FLINCH) { ox = Math.round(Math.cos(v.hurtDir)); oy = Math.round(Math.sin(v.hurtDir)); }
    if (fl & FL.GRAB) { ox += Math.round(Math.cos(e.aim) * 2); oy += Math.round(Math.sin(e.aim) * 2) + 1; pose = 0; }     // 壓制姿勢：整個人往前壓低
    if (fl & FL.DASH) {
      pose = 2 + (Math.floor(now * 30) & 3);
      if (now - v.ghostT > 0.03) { v.ghostT = now; FX.ghost(ch.white, pose * 16, dir * 16, x, y); }               // 殘影
    }

    // 地面提示：技能範圍
    if (fl & FL.CHARGE) {
      var c = Math.min(1, (now - v.chargeT) / SKULL.chargeTime), full = !!(fl & FL.CHARGED);
      drawSector(x, y, e.aim, SKULL.range + CFG.PLAYER_R, SKULL.arc, full ? ((Math.floor(now * 12) & 1) ? '#ffffff' : '#e5484d') : '#f08a3c', !full, 0.35 + 0.55 * c);
      g.globalAlpha = 0.5 + 0.4 * c; g.fillStyle = full ? '#ffe9a0' : '#f08a3c';
      FX.pring(g, x, y, full ? 9 + (Math.floor(now * 10) & 1) : Math.round(15 - 7 * c));
      g.globalAlpha = 1;
    } else if (fl & FL.SKILL_WINDUP) drawSector(x, y, e.aim, SKULL.range + CFG.PLAYER_R, SKULL.arc, '#e5484d', false, 0.95);

    if ((fl & FL.INVULN) && (Math.floor(now * 12) & 1)) g.globalAlpha = 0.45;      // 重生無敵：閃爍
    // 影子
    g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 4, y + 4, 9, 3); g.fillRect(x - 3, y + 7, 7, 1);

    var behind = Math.sin(e.aim) < -0.35;
    if (behind) drawWeapon(e, v, now, x + ox, y + oy);
    var white = (ht >= 0 && ht < 0.08) || (now - v.spawnT < 0.18) || ((fl & FL.CHARGED) && (Math.floor(now * 14) & 1));
    g.drawImage(white ? ch.white : ch.sheet, pose * 16, dir * 16, 16, 16, x - 8 + ox, y - 8 + oy, 16, 16);
    if (!behind) drawWeapon(e, v, now, x + ox, y + oy);
    g.globalAlpha = 1;

    if (fl & FL.INVULN) { g.globalAlpha = 0.55; g.fillStyle = '#9fe8ff'; FX.pring(g, x, y, 9); g.globalAlpha = 1; }
    if (fl & FL.STUN) {                                   // 暈眩：頭上轉星星
      g.fillStyle = '#f2c037';
      for (var i = 0; i < 3; i++) { var an = now * 9 + i * 2.094; g.fillRect(Math.round(x + Math.cos(an) * 5), Math.round(y - 10 + Math.sin(an) * 2), 1, 1); }
    }
  }

  function drawBars(e, v, now, me) {
    var x = Math.round(e.x), y = Math.round(e.y);
    // 生命條（低血量時閃爍）
    g.fillStyle = '#14121c'; g.fillRect(x - 7, y - 14, 14, 4);
    g.fillStyle = '#3a2630'; g.fillRect(x - 6, y - 13, 12, 2);
    var wpx = Math.min(12, Math.max(e.hp > 0 ? 1 : 0, Math.round(12 * e.hp / CFG.MAX_HP)));
    if (!(e.hp <= 30 && (Math.floor(now * 6) & 1))) { g.fillStyle = hpColor(e.hp); g.fillRect(x - 6, y - 13, wpx, 2); }
    var ht = now - v.hurtT;
    if (ht >= 0 && ht < 0.25) { g.fillStyle = '#ffffff'; g.fillRect(x - 6 + wpx, y - 13, Math.min(12 - wpx, 3), 2); }
    if (e.me && me) {
      // 自己的護甲（別人的護甲值伺服器不會送，所以只畫自己的）
      if (me.ar > 0) {
        var amax = (CFG.ITEMS && CFG.ITEMS.armor && CFG.ITEMS.armor.max) || 60;
        g.fillStyle = '#14121c'; g.fillRect(x - 7, y - 16, 14, 2);
        g.fillStyle = '#7fc8ff'; g.fillRect(x - 6, y - 16, Math.max(1, Math.min(12, Math.round(12 * me.ar / amax))), 1);
      }
      // 自己的裝填進度
      if (me.rl > 0) {
        g.fillStyle = '#14121c'; g.fillRect(x - 7, y + 9, 14, 3);
        g.fillStyle = '#f2c037'; g.fillRect(x - 6, y + 10, Math.round(12 * (1 - me.rl)), 1);
      }
    }
  }

  // 地面物品：小圖示上下浮動，腳邊可以互動的那一個多一圈亮框
  function drawItems(st) {
    var items = st.items, cam = st.cam, now = st.now, i, it, img;
    if (!items) return;
    for (i = 0; i < items.length; i++) {
      it = items[i];
      if (it.x < cam.x - 12 || it.y < cam.y - 12 || it.x > cam.x + CFG.VIEW_W + 12 || it.y > cam.y + CFG.VIEW_H + 12) continue;
      var bob = Math.round(Math.sin(now * 3 + it.id) * 1.2), x = Math.round(it.x), y = Math.round(it.y);
      g.fillStyle = 'rgba(10,8,16,0.38)'; g.fillRect(x - 4, y + 5, 9, 2);
      img = S.itemIcon ? S.itemIcon(it.kind, it.sub) : null;
      if (img) g.drawImage(img, x - (img.width >> 1), y - (img.height >> 1) + bob);
      else { g.fillStyle = it.kind === 3 ? '#4cc76a' : (it.kind === 4 ? '#7fc8ff' : '#f2c037'); g.fillRect(x - 3, y - 3 + bob, 6, 6); }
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
      if (gr.x < cam.x - 8 || gr.y < cam.y - 8 || gr.x > cam.x + CFG.VIEW_W + 8 || gr.y > cam.y + CFG.VIEW_H + 8) continue;
      var x = Math.round(gr.x), y = Math.round(gr.y);
      g.fillStyle = 'rgba(10,8,16,0.45)'; g.fillRect(x - 2, y + 2, 4, 2);
      img = S.grenade ? S.grenade[gr.code] : null;
      if (img) g.drawImage(img, x - (img.width >> 1), y - (img.height >> 1) - 2);
      else { g.fillStyle = gr.code === 1 ? '#4b6b3a' : (gr.code === 2 ? '#cfe9ff' : '#8a8d98'); g.fillRect(x - 2, y - 4, 4, 4); }
      if (Math.floor(now * 10 + gr.id) & 1) { g.fillStyle = gr.code === 1 ? '#ff5a5f' : '#ffffff'; g.fillRect(x, y - 5, 1, 1); }
    }
  }

  var Render = PA.Render = {
    styleOf: styleOf,

    init: function (canvas) {
      S = PA.Sprites;
      g = canvas.getContext('2d');
      g.imageSmoothingEnabled = false;
    },

    draw: function (st) {
      var cam = st.cam, now = st.now, i, e, v, MAP = PA.MAP, n = 0;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.imageSmoothingEnabled = false;
      g.globalAlpha = 1;
      g.fillStyle = '#14121c'; g.fillRect(0, 0, CFG.VIEW_W, CFG.VIEW_H);
      g.translate(-cam.x, -cam.y);
      // 地圖（只畫鏡頭範圍）
      var layer = S.mapLayer ? S.mapLayer(MAP) : S.map;
      var sx = Math.max(0, cam.x), sy = Math.max(0, cam.y), sw = Math.min(MAP.PW - sx, CFG.VIEW_W + cam.x - sx), sh = Math.min(MAP.PH - sy, CFG.VIEW_H + cam.y - sy);
      if (layer && sw > 0 && sh > 0) g.drawImage(layer, sx, sy, sw, sh, sx, sy, sw, sh);

      FX.drawGround(g, cam);

      // 補給箱
      var sups = MAP.supplies || [];
      for (i = 0; i < sups.length; i++) {
        var sp = sups[i], on = !!(st.supplies & (1 << i));
        if (sp.x < cam.x - 12 || sp.y < cam.y - 12 || sp.x > cam.x + CFG.VIEW_W + 12 || sp.y > cam.y + CFG.VIEW_H + 12) continue;
        g.drawImage(on ? S.supply.on : S.supply.off, Math.round(sp.x) - 6, Math.round(sp.y) - 6);
        if (on) { g.globalAlpha = 0.35 + 0.3 * Math.sin(now * 4 + i); g.fillStyle = '#8fffb0'; FX.pring(g, sp.x, sp.y, 9 + (Math.floor(now * 3 + i) & 1)); g.globalAlpha = 1; }
      }

      drawItems(st);

      // 屍體（被打飛一小段後停下，幾秒後淡出）
      var cn = st.corpseN === undefined ? st.corpses.length : st.corpseN;
      for (i = 0; i < cn; i++) {
        var c = st.corpses[i], age = now - c.t, k = Math.min(1, age / 0.25), slide = (c.push || 7) * k * (2 - k);
        if (c.x < cam.x - 30 || c.y < cam.y - 30 || c.x > cam.x + CFG.VIEW_W + 30 || c.y > cam.y + CFG.VIEW_H + 30) continue;
        g.globalAlpha = age > 6 ? Math.max(0, 1 - (age - 6) / 2) : 1;
        g.save(); g.translate(Math.round(c.x + Math.cos(c.ang) * slide), Math.round(c.y + Math.sin(c.ang) * slide)); g.rotate(c.ang);
        g.drawImage(S.corpse(c.color), -10, -7); g.restore();
      }
      g.globalAlpha = 1;

      // 玩家（依 y 排序，下面的蓋住上面的）。鏡頭外的人不畫。
      for (i = 0; i < st.ents.length; i++) {
        e = st.ents[i];
        if (!e.alive) continue;
        if (e.x < cam.x - 24 || e.y < cam.y - 24 || e.x > cam.x + CFG.VIEW_W + 24 || e.y > cam.y + CFG.VIEW_H + 24) continue;
        list[n++] = e;
      }
      list.length = n;
      if (n > 1) list.sort(byY);
      for (i = 0; i < n; i++) { e = list[i]; v = st.vis[e.id]; if (v) drawPlayer(e, v, now); }

      drawGrenades(st);
      FX.drawTop(g);

      for (i = 0; i < n; i++) { e = list[i]; v = st.vis[e.id]; if (v && !(e.fl & FL.DOWN)) drawBars(e, v, now, st.me); }

      // 煙霧蓋在最上面，裡面的東西看不到
      if (st.smokes && st.smokes.length) FX.drawSmoke(g, cam, st.smokes, st.smokeNow, st.peek);
      g.setTransform(1, 0, 0, 1, 0, 0);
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

      if (o.showNames) {
        var px = Math.max(10, Math.round(k * 3.5));
        og.font = '700 ' + px + 'px "Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';
        for (i = 0; i < st.ents.length; i++) {
          var e = st.ents[i]; if (!e.alive) continue;
          var v = st.vis[e.id], sxp = (e.x - cam.x) * k, syp = (e.y - 16 - cam.y) * k;
          if (sxp < -80 || syp < -20 || sxp > o.w + 80 || syp > o.h + 40) continue;
          var name = o.names[e.id] || '', doing;
          if (e.fl & (FL.CHARGE | FL.SKILL_WINDUP | FL.SKILL_STRIKE)) doing = SKULL.name;
          else if ((e.fl & FL.GRAB) && v && skillOf(v.grabCode)) doing = skillOf(v.grabCode).name;
          else if ((e.fl & FL.DASH) && SK.rush) doing = SK.rush.name;
          else if (e.fl & FL.DOWN) doing = '被壓制';
          else doing = W[e.w] ? W[e.w].name : '';
          var wn = ' · ' + doing;
          var w1 = og.measureText(name).width, w2 = og.measureText(wn).width, x0 = sxp - (w1 + w2) / 2;
          var hurt = v && now - v.hurtT >= 0 && now - v.hurtT < 0.35;
          og.textAlign = 'left';
          og.lineWidth = Math.max(2, px / 4); og.strokeStyle = 'rgba(20,18,28,0.9)';
          og.strokeText(name, x0, syp); og.strokeText(wn, x0 + w1, syp);
          og.fillStyle = hurt ? '#ff6b70' : (e.me ? '#f2c037' : '#f4f4ec'); og.fillText(name, x0, syp);
          og.fillStyle = hurt ? '#ff9a9e' : '#aab4c4'; og.fillText(wn, x0 + w1, syp);
          og.textAlign = 'center';
        }
      }

      FX.drawOverlay(og, toScreen, k);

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
