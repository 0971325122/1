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
  var SK = PA.SKILLS || {}, SKULL = SK.skull || PA.SKILL, TH = PA.THROWABLES || {};
  var FX = PA.FX, Net = PA.Net, HUD = PA.HUD, Input = PA.Input, Audio = PA.Audio, Render = PA.Render, Settings = PA.Settings;
  var Touch = PA.Touch;                                // 手機觸控（touch.js）：只負責把手指變成輸入位元與瞄準角度

  var canvas, overlay, og, vignette, hurtEl, flashEl;
  var scale = 3, rect = { x: 0, y: 0, w: 480, h: 270 }, dpr = 1;
  var cam = { x: 0, y: 0 }, camF = { x: PA.MAP.PW / 2, y: PA.MAP.PH / 2 }, camSnap = true;
  var vis = {}, corpses = [], lastNum = {};
  var CORPSE_MAX = 24, EMPTY = [];
  var aim = 0, acc = 0, lastT = 0, frames = 0, fpsT = 0, fps = 0;
  var hitMark = 0, killMark = false, critMark = false;
  var state = {
    ents: [], vis: vis, corpses: corpses, corpseN: 0, cam: cam, now: 0, supplies: 0, me: null,
    items: EMPTY, nearItem: 0, grenades: EMPTY, smokes: EMPTY, smokeNow: 0, peek: null
  };
  var myLast = { x: PA.MAP.PW / 2, y: PA.MAP.PH / 2 };  // 自己最後的位置（死亡時鏡頭留在這裡）
  // 每幀重複使用的物件，避免一直配置新的
  var names = {}, prompt = { x: 0, y: 0, text: '', color: '' }, peek = { x: 0, y: 0, r: 30 }, mouseO = { x: 0, y: 0 }, mv = { x: 0, y: 0 };
  var ovl = { og: null, w: 0, h: 0, k: 1, names: names, showNames: true, mouse: null, spread: 0, hitMark: 0, killMark: false, critMark: false, prompt: null };
  var hudS = { skills: null, cds: null, th: null, slots: null, mode: null };
  var slotCache = { key: '', list: [] };
  var lastMatchState = -1, inputWanted = false;

  function nowS() { return performance.now() / 1000; }
  function V(id) {
    return vis[id] || (vis[id] = {
      x: 0, y: 0, has: false, walk: 0, moving: false, idle: Math.random() * 2,
      hurtT: -9, hurtDir: 0, hurtPow: 1, swingT: -9, swingW: 0, swingSide: 1, swingStep: 0, swingFin: false, arcDone: true,
      shotT: -9, skT: -9, chargeT: -9, chargedCue: false, spawnT: -9, dripT: 0, stepT: 0,
      grabT: -9, grabCode: 0, grabTarget: 0, punchT: -9, punchSide: 1, punchFin: false, downBy: 0, downAng: 0, ghostT: -9, dashT: -9
    });
  }
  var nameCache = {};                                  // 玩家離開後名單就沒有他了，訊息列還是要叫得出名字
  function nameOf(id) { var r = Net.roster[id]; if (r) nameCache[id] = r.name; return nameCache[id] || ('玩家' + id); }
  function entOf(id) { for (var i = 0; i < state.ents.length; i++) if (state.ents[i].id === id) return state.ents[i]; return null; }
  function posOf(id) { var e = entOf(id); return e ? e : null; }                        // 回傳的物件有 x, y（就是那位玩家本身）
  function nearCam(x, y, r) { var dx = x - (cam.x + CFG.VIEW_W / 2), dy = y - (cam.y + CFG.VIEW_H / 2); return dx * dx + dy * dy < r * r; }
  function weaponById(id) { for (var i = 0; i < W.length; i++) if (W[i].id === id) return W[i]; return null; }
  function throwByCode(code) { for (var k in TH) if (TH[k].code === code) return TH[k]; return null; }
  function skillByCode(code) { return code === 1 ? SK.barrage : (code === 2 ? SK.pound : (code === 3 ? SK.rush : null)); }
  function blunt(Wp) { return !!Wp && Wp.type === 'melee' && Wp.knockback >= 200; }     // 鈍器：打中時多一圈白色衝擊
  var playerCount = 0;                                 // 目前在線的人數（不算斷線保留中的）
  function rebuildNames() {
    var k; playerCount = 0;
    for (k in names) delete names[k];
    for (k in Net.roster) { names[k] = Net.roster[k].name; nameCache[k] = Net.roster[k].name; if (!Net.roster[k].gone) playerCount++; }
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
        if (mode && mode.guns === false && t === 'gun') continue;
        if (mode && mode.melee === false && t === 'melee' && !W[i].fists) continue;
        slotCache.list.push(i);
      }
    }
    return slotCache.list;
  }

  // 什麼時候接受操作：在房間裡、設定沒開、不是回合結算、不是重新連線中
  function syncInput() {
    var want = Net.joined && !HUD.settingsOpen && Net.match.state !== 2 && !Net.reconnecting;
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
  function mouseView() { mv.x = (Input.mouse.x - rect.x) / scale; mv.y = (Input.mouse.y - rect.y) / scale; return mv; }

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

  function addCorpse(x, y, ang, t, color, push) {
    var c;
    if (state.corpseN < CORPSE_MAX) { c = corpses[state.corpseN] || (corpses[state.corpseN] = {}); state.corpseN++; }
    else { c = corpses[0]; for (var i = 1; i < CORPSE_MAX; i++) corpses[i - 1] = corpses[i]; corpses[CORPSE_MAX - 1] = c; }   // 滿了：最舊的那具換成新的
    c.x = x; c.y = y; c.ang = ang; c.t = t; c.color = color; c.push = push;
  }

  function streakText(n) { return n >= 5 ? n + ' 連殺！' : (n === 4 ? '四連殺！' : (n === 3 ? '三連殺！' : (n === 2 ? '雙殺！' : ''))); }

  // ------------------------------------------------------------------ 伺服器事件 → 畫面與聲音
  function onHit(e, t, quiet) {
    var id = e[1], att = e[2], dmg = e[3], hx = e[4], hy = e[5], dir = e[6], hw = e[7], res = e[8];
    var crit = !!e[10], combo = e[11] || 0, absorbed = e[12] || 0, fin = !!e[13], me = Net.myId;
    var v = V(id), Wd = W[hw] || null, type = Wd ? Wd.type : '', skill = type === 'skill' ? Wd.skill : '';
    var mine = id === me || att === me, seen = FX.seen(hx, hy), av = att ? V(att) : null;

    if (res === 3) {                                    // 重生無敵：只冒藍色火花
      if (!quiet) { FX.sparks(hx, hy, dir + Math.PI, 4, '#9fe8ff'); Audio.play('shield', hx, hy, undefined, 0.35); }
      return;
    }
    if (dmg > 0) { v.hurtT = t; v.hurtDir = dir; v.hurtPow = Math.min(2.5, 0.5 + dmg / 30) * (fin ? 1.4 : 1); }
    if (skill === 'barrage' || skill === 'pound') {     // 抓取技能的每一拳：攻擊者做出拳動作
      if (av) { av.punchT = t; av.punchSide = -av.punchSide || 1; av.punchFin = fin; }
    }
    if (quiet) return;
    if (res === 2) { FX.sparks(hx, hy, dir + Math.PI, 8, '#cfe9ff'); Audio.play('shield', hx, hy); }
    if (absorbed > 0) {                                 // 護甲吸收了一部分
      FX.armor(hx, hy, dir); Audio.play('armor', hx, hy, undefined, id === me ? 1 : 0.6);
      if (id === me) HUD.armorHit();
      if (mine && seen) FX.dmg(hx + 6, hy + 5, '甲 ' + absorbed, '#7fc8ff', 0.8);
    }
    if (dmg <= 0) { if (res === 2 && seen) FX.number(hx, hy, '擋下', '#9fd0e8', 0.9); return; }

    var pow = dmg / 25;
    if (skill === 'skull') {                            // 碎顱猛擊
      FX.blood(hx, hy, dir, 3, true); FX.blood(hx, hy, dir + 0.5, 1.6, true); FX.blood(hx, hy, dir - 0.5, 1.6, true);
      FX.ring(hx, hy, 4, 34, 0.3, '#ffffff'); FX.ring(hx, hy, 2, 22, 0.22, '#e5484d');
      FX.sparks(hx, hy, dir, 14, '#fff1c0'); FX.dust(hx, hy, 10, 70);
      Audio.play('skull', hx, hy);
      if (mine) { FX.shake(9, 0.42); FX.hitstop(0.08); FX.slowmo(0.2); }
      else if (nearCam(hx, hy, 240)) FX.shake(5, 0.3);
    } else if (skill === 'barrage' || skill === 'pound') {
      // 壓在地上打：血往四周濺。最後一拳（fin）是重擊：衝擊環、揚塵、震動、停頓
      FX.blood(hx, hy, Math.random() * 6.28, pow * (fin ? 2 : 1), true);
      if (fin) {
        FX.blood(hx, hy, dir, 2.2, true);
        FX.ring(hx, hy, 3, 30, 0.3, '#ffffff'); FX.ring(hx, hy, 2, 18, 0.22, '#f08a3c');
        FX.impact(hx, hy, dir, 2); FX.crack(hx, hy);
        Audio.play('slam', hx, hy); Audio.play('punch', hx, hy, 2);
        if (mine) { FX.shake(7, 0.36); FX.hitstop(0.09); } else if (nearCam(hx, hy, 220)) FX.shake(3.5, 0.25);
      } else {
        FX.impact(hx, hy, dir, 0.6);
        Audio.play('punch', hx, hy, av && av.punchSide > 0 ? 1 : 0);
        if (mine) { FX.shake(3, 0.14); FX.hitstop(0.045); }
      }
    } else if (skill === 'rush') {                      // 超速撞擊
      FX.blood(hx, hy, dir, pow * 1.3, true);
      FX.ring(hx, hy, 3, 32, 0.28, '#9fe8ff'); FX.ring(hx, hy, 2, 20, 0.2, '#ffffff');
      FX.impact(hx, hy, dir, 1.8);
      Audio.play('dashhit', hx, hy);
      if (mine) { FX.shake(7, 0.32); FX.hitstop(0.08); } else if (nearCam(hx, hy, 220)) FX.shake(3, 0.22);
    } else if (type === 'throw') {                      // 破片：爆炸本身的特效在 ex 事件，這裡只有被炸到的人噴血
      FX.blood(hx, hy, dir, Math.min(3, pow * 1.2), true);
      if (dmg >= 40) FX.blood(hx, hy, dir + 0.6, 1.2, true);
    } else if (type === 'melee') {
      var finisher = !!(av && av.swingFin && t - av.swingT < 0.6 && av.swingW === hw);
      FX.blood(hx, hy, dir, pow * (finisher ? 1.4 : 1), true);
      if (blunt(Wd)) FX.ring(hx, hy, 2, 10, 0.14, '#ffffff');
      if (dmg >= 40 || finisher) FX.impact(hx, hy, dir, Math.min(2, dmg / 40));          // 重擊
      if (Wd.fists) Audio.play('punch', hx, hy, finisher ? 2 : (av && av.swingSide > 0 ? 1 : 0)); else Audio.play('melee', hx, hy, hw);
      if (att === me) FX.shake(1.5 + dmg / 18 + (finisher ? 1.5 : 0), finisher ? 0.18 : 0.12);
      if (finisher && mine) FX.hitstop(0.05);
    } else {                                            // 槍
      FX.blood(hx, hy, dir, dmg / 30, false);
      if (dmg >= 40) FX.impact(hx, hy, dir, Math.min(1.6, dmg / 50));
      Audio.play('hit', hx, hy, dmg);
    }
    if (crit) { FX.crit(hx, hy); Audio.play('crit', hx, hy, undefined, mine ? 1 : 0.5); if (mine) FX.hitstop(0.04); }

    if (seen) {
      var col = id === me ? '#ff5a5f' : (att === me ? '#f2c037' : '#f4f4ec');
      if (skill === 'skull') FX.dmg(hx, hy - 4, dmg + '!', crit ? CRIT_COL : '#ff8a3c', 2.3);
      else if (fin && skill) FX.dmg(hx, hy - 4, dmg + '!', crit ? CRIT_COL : '#ff8a3c', 1.9);
      else dmgNumber(id, att, dmg, hx, hy, col, 1 + dmg / 60, crit);
    }
    if (id === me) { FX.shake(2 + dmg / 10, 0.18); HUD.hurt(dmg); Audio.play('hurt'); }
    if (att === me && id !== me) {
      hitMark = 0.22; killMark = false; critMark = crit;
      if (combo === 3 || combo === 5 || combo === 10 || (combo > 10 && combo % 5 === 0)) Audio.play('combo', undefined, undefined, combo);
    }
  }

  function onEvent(e) {
    var t = nowS(), type = e[0], id = e[1], v, p, me = Net.myId, quiet = document.hidden, ent, tv, tp, sk, Wp;
    switch (type) {
      case 'shot': {
        var wi = e[2], x = e[3], y = e[4], list = e[5], spr = PA.Sprites.weapons[wi];
        Wp = W[wi]; v = V(id); v.shotT = t;
        if (quiet || !Wp || !list) break;
        var a0 = list[1], kick = Wp.kick || 2, big = Wp.sniper ? 4 : (Wp.pellets > 1 ? 3 : (kick >= 3 ? 2 : 1));
        for (var i = 0; i < list.length; i += 2) FX.addBullet(list[i], id, wi, x, y, list[i + 1]);
        var ml = spr ? spr.hold + spr.len : 10;
        FX.flash(x + Math.cos(a0) * ml, y + Math.sin(a0) * ml, a0, big);
        FX.casing(x + Math.cos(a0) * 4, y + Math.sin(a0) * 4, a0);
        Audio.play('shot', x, y, wi);
        if (id === me) FX.shake(Wp.sniper ? 3.5 : (Wp.pellets > 1 ? 3 : (Wp.auto ? 0.4 + kick * 0.2 : 0.4 + kick * 0.4)), Wp.sniper ? 0.16 : 0.08);   // 後座力越大震得越多
        break;
      }
      case 'be': {
        FX.endBullet(e[1], e[2], e[3], e[4]);
        if (quiet) break;
        if (e[4] === 0) { FX.sparks(e[2], e[3], Math.random() * 6.28, 4); FX.dust(e[2], e[3], 2, 22); Audio.play('wall', e[2], e[3], undefined, 0.6); }
        break;
      }
      case 'hit': onHit(e, t, quiet); break;
      case 'sw': {                                        // ['sw', id, 武器, 連段第幾下, 是不是收尾]
        v = V(id); v.swingT = t; v.swingW = e[2]; v.swingStep = e[3] || 0; v.swingFin = !!e[4]; v.arcDone = false;
        v.swingSide = (v.swingStep & 1) ? -1 : 1;         // 左右交替（拳頭：左、右、左、右）
        if (W[e[2]] && W[e[2]].fists) v.swingSide = -v.swingSide;
        p = posOf(id);
        if (p && !quiet) Audio.play('swing', p.x, p.y, e[2], v.swingFin ? 1 : 0.8);
        break;
      }
      case 'sk': {                                        // 碎顱猛擊的階段
        var ph = e[2]; v = V(id); p = posOf(id); ent = entOf(id);
        if (ph === 1) { v.chargeT = t; v.chargedCue = false; if (p && !quiet) Audio.play('charge', p.x, p.y); }
        else if (ph === 2) { v.skT = t; if (p && !quiet) { Audio.play('release', p.x, p.y); FX.dust(p.x, p.y + 4, 5, 40); } }
        else if (ph === 3) {
          v.skT = t;
          if (p && ent && !quiet) {
            var sa = ent.aim, sd = Math.cos(sa) < 0 ? -1 : 1;
            (function (pid) { FX.arc(function () { return posOf(pid); }, sa - sd * 1.4, sa + sd * 0.5, 22, 0.16, '#ffb347', 3); })(id);
            Audio.play('swing', p.x, p.y, SKULL.w === undefined ? 9 : SKULL.w);
          }
        } else if (ph === 5 && p && ent && !quiet) {       // 揮空：砸在地上
          var gx = p.x + Math.cos(ent.aim) * 20, gy = p.y + Math.sin(ent.aim) * 20;
          FX.crack(gx, gy); FX.dust(gx, gy, 12, 60); FX.ring(gx, gy, 3, 18, 0.25, '#8a8d98'); FX.sparks(gx, gy, ent.aim, 6);
          Audio.play('whiff', gx, gy);
          if (id === me) FX.shake(4, 0.25); else if (nearCam(gx, gy, 160)) FX.shake(2, 0.18);
        }
        break;
      }
      case 'fs': {                                        // 拳頭技能：['fs', id, 代碼(1 暴揍 2 痛扁 3 超速), 階段(0 落空 1 開始 2 結束), 對象, 原因]
        var code = e[2], phase = e[3], other = e[4] || 0;
        v = V(id); p = posOf(id); ent = entOf(id); sk = skillByCode(code);
        if (code === 3) {
          if (phase === 1) {
            v.dashT = t;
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
          if (!quiet && (tp || p)) { var gp = tp || p; Audio.play('grab', gp.x, gp.y); FX.dust(gp.x, gp.y + 3, 8, 45); FX.ring(gp.x, gp.y, 2, 12, 0.16, '#ffffff'); }
          if (other === me) { HUD.toast('被 ' + nameOf(id) + ' 壓制了', '#ff6b70'); FX.shake(3, 0.2); }
          else if (id === me && sk) HUD.toast(sk.name, '#f2c037');
        } else if (phase === 2) {                          // 結束：原因 0 打完、1 對象倒下或離開、2 攻擊者被打斷
          tv = vis[other]; if (tv && tv.downBy === id) tv.downBy = 0;
          v.grabTarget = 0;
          if (e[5] === 2 && id === me) HUD.toast('被打斷了', '#aab4c4');
        }
        break;
      }
      case 'th': {                                        // 丟出投擲物
        p = posOf(id);
        if (p && !quiet) Audio.play('throw', p.x, p.y, e[2], id === me ? 1 : 0.7);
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
          if (kind === 1) txt = '撿到 ' + (W[sub] ? W[sub].name : '武器');
          else if (kind === 2) txt = '彈藥補充';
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
        var killer = e[2], dw = e[3], dx = e[4], dy = e[5], ddir = e[6], streak = e[7] || 0, dW = W[dw];
        var heavy = !!dW && (dW.type === 'skill' || dW.type === 'throw' || dW.damage >= 45);
        addCorpse(dx, dy, ddir, t, (id - 1) % 16, heavy ? 14 : 7);
        v = vis[id]; if (v) { v.downBy = 0; v.grabTarget = 0; }
        if (!quiet) {
          FX.bloodPool(dx, dy, heavy);
          if (heavy) { FX.ring(dx, dy, 3, 20, 0.25, '#e5484d'); FX.dust(dx, dy, 6, 50); }
          Audio.play('death', dx, dy);
        }
        var selfKill = killer === id;
        HUD.killFeed(killer && !selfKill ? nameOf(killer) : '', dw, nameOf(id), killer === me && !selfKill ? 'mine' : (id === me ? 'dead' : ''));
        if (id === me) { HUD.death(true, killer && !selfKill ? nameOf(killer) : '', dw); HUD.combo(0); FX.shake(6, 0.35); }
        if (killer === me && id !== me) {                 // 擊殺提示與連殺
          var stx = streakText(streak);
          HUD.toast('擊倒 ' + nameOf(id) + (stx ? '　' + stx : ''), streak >= 3 ? '#ff8a3c' : '#f2c037', 'kill');
          Audio.play('kill'); hitMark = 0.4; killMark = true;
          if (!quiet) FX.hitstop(0.05);
        } else if (killer && !selfKill && streak >= 3) HUD.feed([nameOf(killer), streak + ' 連殺'], '');
        break;
      }
      case 'spawn': {
        v = V(id); v.spawnT = t; v.has = false; v.hurtT = -9; v.swingT = -9; v.downBy = 0; v.grabTarget = 0; v.punchT = -9;
        if (!quiet) { FX.beam(e[2], e[3]); FX.ring(e[2], e[3], 2, 16, 0.35, '#9fe8ff'); Audio.play('spawn', e[2], e[3], undefined, id === me ? 1 : 0.5); }
        if (id === me) { HUD.death(false); camSnap = true; }
        break;
      }
      case 'rl': p = posOf(id); if (p && !quiet) Audio.play('reload', p.x, p.y, e[2], id === me ? 1 : 0.6); break;
      case 'dry': p = posOf(id); if (p && !quiet) Audio.play('dry', p.x, p.y); break;
      case 'w': p = posOf(id); if (p && !quiet && id !== me) Audio.play('swap', p.x, p.y, undefined, 0.5); break;
      case 'pick': {
        var sups = PA.MAP.supplies || [], sp = sups[e[2]];
        if (sp && !quiet) { FX.sparkle(sp.x, sp.y); Audio.play('pickup', sp.x, sp.y); }
        if (id === me) HUD.toast('補給：生命 +' + CFG.SUPPLY_HEAL + '，備彈補滿', '#8fffb0');
        break;
      }
      case 'gg': {                                        // 武器輪替：進到第 n 把
        if (id === me) {
          var seq = Net.mode && Net.mode.sequence, nw = seq ? weaponById(seq[e[2]]) : null;
          HUD.toast(seq ? ('武器 ' + Math.min(seq.length, e[2] + 1) + '/' + seq.length + (nw ? '：' + nw.name : '')) : '武器升級', '#9fe8ff');
          Audio.play('gg');
        }
        break;
      }
      case 'start': {                                     // 新回合開始
        HUD.end(false); HUD.death(false);
        state.corpseN = 0; FX.reset(); lastNum = {};
        HUD.toast('第 ' + e[1] + ' 回合開始' + (Net.mode ? '　' + Net.mode.name : ''), '#f4f4ec', 'kill');
        Audio.play('start');
        syncInput();
        break;
      }
      case 'end': {                                       // ['end', 贏家(0 = 沒有), 原因, 名次表, 幾秒後下一回合]
        HUD.bigBoard(false); HUD.death(false); HUD.combo(0);
        HUD.end(true, { winner: e[1], reason: e[2], table: e[3] || [], sec: e[4] || 0, myId: me, mode: Net.mode });
        Audio.play('end', undefined, undefined, e[1] === me ? 1 : 0);
        syncInput();                                      // 結算期間凍結操作（Net.match.state 這時已經是 2）
        break;
      }
      case 'map': HUD.toast('地圖：' + PA.MAP.name, '#9fe8ff'); break;      // 換圖本身由 Net 的 map 通知處理
      case 'left': HUD.feed([nameOf(id), '離開了戰場']); delete vis[id]; break;
      case 'gone': HUD.feed([nameOf(id), '斷線了']); break;
      case 'back': HUD.feed([nameOf(id), '重新連線了']); break;
    }
  }

  // ------------------------------------------------------------------ 每幀：更新動畫狀態
  function swingFx(e, v) {                                // 揮擊弧光在判定開始的那一刻出現，樣子看武器的動作類型
    var sw = W[v.swingW]; if (!sw || sw.type !== 'melee') return;
    var style = Render.styleOf(sw), step = sw.chain && sw.chain[v.swingStep], extra = step && step.arc ? step.arc : 0;
    var half = (sw.arc + extra) * Math.PI / 360, a = e.aim, r = sw.range, pid = e.id, face = Math.cos(a) < 0 ? -1 : 1;
    var follow = function () { return posOf(pid); };
    var tx = e.x + Math.cos(a) * (r - 2), ty = e.y + Math.sin(a) * (r - 2);
    if (style === 'sweep' || (style === 'thrust' && extra)) {
      FX.arc(follow, a - v.swingSide * half, a + v.swingSide * half, r + 2, sw.active + 0.07, blunt(sw) ? '#dcae6e' : '#eef2f8', sw.damage >= 45 || v.swingFin ? 3 : 2);
    } else if (style === 'heavy') {                       // 重武器：由上往下的大弧，砸到地面揚塵
      FX.arc(follow, a - face * 2.3, a + face * 0.5, r + 2, sw.active + 0.1, '#ffd9a0', 3);
      FX.dust(tx, ty, v.swingFin ? 6 : 3, 36);
    } else if (style === 'thrust') {                      // 長柄：刺出去的那一線
      FX.sparks(tx, ty, a, 4, '#eef2f8'); FX.sparks(e.x + Math.cos(a) * r * 0.6, e.y + Math.sin(a) * r * 0.6, a, 2, '#cfd6e4');
    } else if (style === 'fists') {
      FX.sparks(tx, ty, a, v.swingFin ? 4 : 1, '#f4f4ec');
      if (v.swingFin) FX.ring(tx, ty, 1, 7, 0.12, '#ffffff');
    } else FX.sparks(tx, ty, a, 2, '#eef2f8');            // 匕首、盾擊
  }

  function updateVis(dt, t) {
    var hidden = document.hidden;
    for (var i = 0; i < state.ents.length; i++) {
      var e = state.ents[i], v = V(e.id);
      if (!e.alive) { v.has = false; continue; }
      var dx = e.x - v.x, dy = e.y - v.y, d = Math.sqrt(dx * dx + dy * dy);
      var moving = v.has && d < 30 && (d / Math.max(dt, 0.001) > 14 || (!e.me && (e.fl & FL.MOVING)));
      if (moving) v.walk += Math.max(d, 0.3) / 4.2;
      v.moving = !!moving; v.x = e.x; v.y = e.y; v.has = true;
      if (hidden) continue;
      if (!v.arcDone && W[v.swingW] && t >= v.swingT + W[v.swingW].windup) { v.arcDone = true; if (FX.seen(e.x, e.y)) swingFx(e, v); }
      if (!FX.seen(e.x, e.y)) continue;                   // 鏡頭外的人：不產生腳步、滴血、蓄力這些小特效
      if ((e.fl & FL.DOWN) && v.downBy) {                 // 倒地的方向跟著壓制者
        var at = entOf(v.downBy); if (at) v.downAng = Math.atan2(e.y - at.y, e.x - at.x);
      }
      if ((e.fl & FL.DASH) && t - v.stepT > 0.02) { v.stepT = t; FX.dashTrail(e.x, e.y, e.aim); }
      else if ((e.fl & FL.SPRINT) && moving && t - v.stepT > 0.16) { v.stepT = t; FX.dust(e.x, e.y + 5, 1, 10); }
      if (e.hp <= 35 && t - v.dripT > 0.45) { v.dripT = t; FX.drip(e.x, e.y + 3); }          // 低血量：邊走邊滴血
      if (e.fl & FL.CHARGE) {
        if (Math.random() < 0.5) FX.gather(e.x, e.y);
        if ((e.fl & FL.CHARGED) && !v.chargedCue) { v.chargedCue = true; Audio.play('charged', e.x, e.y); FX.ring(e.x, e.y, 14, 6, 0.18, '#ffffff'); }
      }
    }
  }

  function updateCamera(dt, me) {
    var tx, ty, MAP = PA.MAP;
    if (!Net.joined) {                                    // 主畫面：鏡頭在地圖上慢慢巡航
      var tt = nowS() * 0.07;
      tx = MAP.PW / 2 + Math.cos(tt) * Math.max(0, MAP.PW / 2 - 300); ty = MAP.PH / 2 + Math.sin(tt * 1.7) * Math.max(0, MAP.PH / 2 - 180);
    } else {
      if (me && me.alive) { myLast.x = me.x; myLast.y = me.y; }
      var m = mouseView(), look = 0.28;
      if (me && me.alive && W[me.w] && W[me.w].sniper && Input.alt()) look = 0.8;            // 狙擊穩定瞄準：看得更遠
      var lx = Math.max(-240, Math.min(240, m.x - CFG.VIEW_W / 2)), ly = Math.max(-135, Math.min(135, m.y - CFG.VIEW_H / 2));
      if (!Input.enabled || !me || !me.alive) { lx = 0; ly = 0; }
      tx = myLast.x + lx * look; ty = myLast.y + ly * look;
    }
    if (camSnap) { camF.x = tx; camF.y = ty; camSnap = false; }
    else { var k = 1 - Math.exp(-(Net.joined ? 12 : 2) * dt); camF.x += (tx - camF.x) * k; camF.y += (ty - camF.y) * k; }
    cam.x = Math.round(Math.max(0, Math.min(Math.max(0, MAP.PW - CFG.VIEW_W), camF.x - CFG.VIEW_W / 2))) + FX.shakeX;
    cam.y = Math.round(Math.max(0, Math.min(Math.max(0, MAP.PH - CFG.VIEW_H), camF.y - CFG.VIEW_H / 2))) + FX.shakeY;
  }

  // 腳邊可以互動的東西：補給箱，或是要按 E 才會換的地面武器（其他物品走過去就會撿）
  // 用觸控時畫面上有「補給／撿起」按鈕，提示就不寫「按 E」
  function findPrompt(me) {
    var best = 1e9, found = false, i, d2, MAP = PA.MAP, sups = MAP.supplies || [], items = state.items, key = Touch && Touch.active ? '' : '按 E ';
    state.nearItem = 0;
    for (i = 0; i < sups.length; i++) {
      var sp = sups[i], ddx = sp.x - me.x, ddy = sp.y - me.y; d2 = ddx * ddx + ddy * ddy;
      if ((Net.supplies & (1 << i)) && d2 <= CFG.SUPPLY_RADIUS * CFG.SUPPLY_RADIUS && d2 < best) {
        best = d2; found = true; prompt.x = sp.x; prompt.y = sp.y; prompt.text = key + '補給'; prompt.color = '#8fffb0';
      }
    }
    var wr = CFG.WEAPON_PICK_RADIUS || 18;
    for (i = 0; i < items.length; i++) {
      var it = items[i]; if (it.kind !== 1) continue;
      var ix = it.x - me.x, iy = it.y - me.y; d2 = ix * ix + iy * iy;
      if (d2 <= wr * wr && d2 < best) {
        best = d2; found = true; state.nearItem = it.id;
        prompt.x = it.x; prompt.y = it.y; prompt.text = key + '撿起 ' + (W[it.sub] ? W[it.sub].name : '武器'); prompt.color = '#f2c037';
      }
    }
    return found ? prompt : null;
  }

  // ------------------------------------------------------------------ 主迴圈
  function frame(ms) {
    var dt = Math.min(0.1, Math.max(0, (ms - lastT) / 1000)); lastT = ms;
    var t = nowS(), me = null;
    frames++; if (ms - fpsT >= 500) { fps = Math.round(frames * 1000 / (ms - fpsT)); frames = 0; fpsT = ms; }

    if (Net.joined) {
      if (Net.match.state !== lastMatchState) {           // 回合狀態變了：結算時凍結操作，新回合開始時收起結算表
        if (lastMatchState === 2 && Net.match.state !== 2) HUD.end(false);
        lastMatchState = Net.match.state; syncInput();
      }
      var mp = Net.myPos();
      if (Touch && Touch.active) Touch.aim(mp, cam, rect, scale, state.ents, Net.weapon);   // 觸控：把瞄準方向寫進 Input.mouse，下面照舊計算
      var m = mouseView();
      aim = Math.atan2(m.y + cam.y - mp.y, m.x + cam.x - mp.x);
      acc += dt;
      var n = 0;
      while (acc >= CFG.DT && n < 4) { Net.step(Input.sample(), aim); acc -= CFG.DT; n++; }
      if (acc > CFG.DT * 4) acc = 0;                      // 分頁被切到背景再回來：不補跑
      Net.decayError(dt);
      if (!FX.stopped || !state.ents.length) state.ents = Net.entities(aim);        // 命中停頓：畫面上的人物定格一瞬間（操作照常送出）
      me = entOf(Net.myId);
    } else { state.ents = EMPTY; lastMatchState = -1; }

    updateVis(dt, t);
    FX.update(dt, state.ents);
    if (hitMark > 0) hitMark -= dt;
    for (var i = state.corpseN - 1; i >= 0; i--) if (t - corpses[i].t > 8) {      // 過期的屍體：跟最後一具交換後縮短
      var c = corpses[i]; state.corpseN--; corpses[i] = corpses[state.corpseN]; corpses[state.corpseN] = c;
    }
    updateCamera(dt, me);
    FX.view(cam);
    if (me) Audio.setEar(me.x, me.y); else Audio.setEar(cam.x + CFG.VIEW_W / 2, cam.y + CFG.VIEW_H / 2);

    state.now = t; state.supplies = Net.joined ? Net.supplies : 0x7fffffff; state.me = Net.joined ? Net.me : null;
    state.items = Net.joined ? (Net.items || EMPTY) : EMPTY;
    state.smokes = Net.joined ? (Net.smokes || EMPTY) : EMPTY; state.smokeNow = t;
    state.grenades = (Net.joined && Net.grenades && Net.grenades.length) ? Net.grenadeList() : EMPTY;
    if (me && me.alive) { peek.x = me.x; peek.y = me.y; state.peek = peek; } else state.peek = null;
    Render.draw(state);
    var z = FX.zoom;
    canvas.style.transform = z !== 1 ? 'scale(' + z.toFixed(3) + ')' : '';

    // 覆蓋層
    var spread = 0, showCross = Net.joined && Input.enabled && me && me.alive, pr = null;
    state.nearItem = 0;
    if (me && me.alive) {
      pr = (me.fl & (FL.DOWN | FL.GRAB | FL.DASH)) ? null : findPrompt(me);
      var wp = W[me.w];
      if (wp && wp.type === 'gun') {
        var steady = wp.sniper && Input.alt(), vme = vis[me.id];
        spread = wp.spread + ((vme && vme.moving && !steady) ? wp.moveSpread * ((me.fl & FL.SPRINT) ? 2 : 1) : 0);
      }
    }
    if (showCross) { mouseO.x = (Input.mouse.x - rect.x) * dpr; mouseO.y = (Input.mouse.y - rect.y) * dpr; }
    ovl.og = og; ovl.w = overlay.width; ovl.h = overlay.height; ovl.k = scale * dpr; ovl.showNames = Settings.data.showNames;
    ovl.mouse = showCross ? mouseO : null; ovl.spread = spread; ovl.hitMark = hitMark; ovl.killMark = killMark; ovl.critMark = critMark; ovl.prompt = pr;
    Render.drawOverlay(state, ovl);
    if (Touch && Touch.active && Net.joined && me && me.alive) Touch.drawOverlay(og, scale * dpr, cam, Net.myPos());   // 投擲落點

    // HUD
    if (Net.joined && Net.mine && Net.me) {
      var r = Net.roster[Net.myId], mm = Net.me, alive = !!(Net.mine[6] & FL.ALIVE), h = hudS;
      h.hp = Net.mine[4]; h.alive = alive; h.st = Net.myStamina(); h.ex = Net.myExhausted(); h.ar = mm.ar || 0;
      h.w = Net.weapon; h.mag = mm.m; h.res = mm.r; h.rl = mm.rl;
      h.skills = Net.skills; h.cds = mm.cds; h.ch = mm.ch; h.sk = mm.sk; h.th = mm.th || null; h.fb = mm.fb || 0; h.cb = mm.cb || 0; h.gg = mm.gg || 0;
      h.slots = slotList(); h.mode = Net.mode; h.mapName = PA.MAP.name; h.mstate = Net.match.state; h.left = Net.match.left; h.round = Net.match.round;
      h.kills = r ? r.kills : 0; h.deaths = r ? r.deaths : 0; h.room = Net.room; h.ping = Net.ping; h.fps = fps;
      h.players = playerCount; h.max = Net.maxPlayers; h.dt = dt;
      HUD.update(h);
      if (Touch && Touch.active) Touch.hud(h, pr);
      if (!alive && Net.match.state !== 2) HUD.deathCount(mm.ra);
    }
    window.requestAnimationFrame(frame);
  }

  // full = true：連玩家的動畫狀態與名字快取都清掉（進出房間時）
  function resetWorld(full) {
    var k;
    if (full) { for (k in vis) delete vis[k]; nameCache = {}; }
    else for (k in vis) { vis[k].has = false; vis[k].downBy = 0; vis[k].grabTarget = 0; }
    state.corpseN = 0; lastNum = {}; FX.reset(); camSnap = true; acc = 0; hitMark = 0;
    state.ents = EMPTY;
  }

  function goMenu(msg) {
    Input.setEnabled(false); inputWanted = false; lastMatchState = -1;
    if (Touch) Touch.leaveGame();
    resetWorld(true);
    HUD.net(false); HUD.end(false);
    HUD.showMenu(msg || '');
    if (PA.Lobby && PA.Lobby.show) PA.Lobby.show();
  }

  // ------------------------------------------------------------------ 啟動
  function boot() {
    canvas = document.getElementById('game'); overlay = document.getElementById('overlay');
    vignette = document.getElementById('vignette'); hurtEl = document.getElementById('hurt'); flashEl = document.getElementById('flash');
    og = overlay.getContext('2d');
    PA.Sprites.init();
    Render.init(canvas);
    HUD.init();
    if (Touch) Touch.init();
    if (PA.Lobby && PA.Lobby.init) PA.Lobby.init();
    Input.attach(document.getElementById('stage'));
    resize();
    window.addEventListener('resize', resize);
    Settings.on(function (key) { if (key === 'pixelPerfect') resize(); if (key === 'blood' && !Settings.data.blood) FX.reset(); });

    // 數字鍵 = 武器欄的第幾格；滾輪 = 在武器欄裡往前往後換
    Input.on('weapon', function (i) { var l = slotList(); if (i < l.length && Net.switchWeapon(l[i])) Audio.play('swap'); });
    Input.on('cycle', function (d) {
      var l = slotList(), pos = l.indexOf(Net.weapon);
      if (!l.length) return;
      if (Net.switchWeapon(l[((pos < 0 ? 0 : pos + d) % l.length + l.length) % l.length])) Audio.play('swap');
    });
    Input.on('reload', function () { Net.reload(); });
    Input.on('use', function () { Net.use(); });
    Input.on('board', function (on) { HUD.bigBoard(on && Net.joined && Net.match.state !== 2); });
    Input.on('menu', function () { HUD.toggleSettings(); });

    HUD.on('settings', function (on) { syncInput(); if (Touch) Touch.settings(on); });
    HUD.on('join', function (name) {
      if (Touch) Touch.enterGame();                   // 手機：全螢幕＋鎖橫向（要在按下按鈕的當下呼叫）
      // 先登入（帶著這個瀏覽器的身分；第一次會建立玩家資料），再帶著大廳選的模式、地圖、配置加入
      Net.hello(name, function (hres) {
        if (!hres || !hres.ok) { HUD.joinFailed((hres && hres.error) || '登入失敗'); return; }
        var sel = (PA.Lobby && PA.Lobby.selection) ? PA.Lobby.selection() : {};
        Net.join({ name: name, mode: sel.mode, map: sel.map, loadout: sel.loadout, slot: sel.slot }, function (res) {
          if (!res.ok) { HUD.joinFailed(res.error || '加入失敗'); return; }
          resetWorld(true); rebuildNames();
          HUD.showGame();
          if (Touch) Touch.setInGame(true);
          HUD.board(Net.roster, Net.myId);
          lastMatchState = -1; syncInput();
          HUD.toast('歡迎，' + (res.name || Net.myName || name), '#f4f4ec');
        });
      });
    });
    HUD.on('leave', function () { Net.leave(); goMenu(''); });

    Net.on('status', function () { HUD.connection(); });
    Net.on('leave', function (msg) { var m = Net.kickMsg || msg; Net.kickMsg = ''; goMenu(m); });
    Net.on('kick', function (msg) { HUD.message(msg); });
    Net.on('roster', function (joined) {
      rebuildNames();
      HUD.board(Net.roster, Net.myId);
      (joined || []).forEach(function (id) { if (id !== Net.myId) HUD.feed([nameOf(id), '加入了戰場']); });
    });
    Net.on('event', onEvent);
    // 換地圖：特效、屍體、鏡頭全部重來。新地圖的圖層由 Render 在畫的時候向 Sprites.mapLayer(PA.MAP) 拿。
    Net.on('map', function () { resetWorld(false); myLast.x = PA.MAP.PW / 2; myLast.y = PA.MAP.PH / 2; });
    Net.on('reconnecting', function () { HUD.net(true); syncInput(); });
    Net.on('resume', function (same) {
      HUD.net(false);
      if (Net.joined) {
        resetWorld(false); rebuildNames(); HUD.board(Net.roster, Net.myId);
        HUD.toast(same ? '已重新連線' : '已重新加入戰場', '#8fffb0');
      }
      lastMatchState = -1; syncInput();
    });
    Net.on('unlock', function (ids) {
      var U = (PA.PROGRESS && PA.PROGRESS.UNLOCKS) || [], out = [];
      (ids || []).forEach(function (uid) { for (var i = 0; i < U.length; i++) if (U[i].id === uid) out.push(U[i].name); });
      if (out.length) { if (Net.joined) HUD.toast('解鎖稱號：' + out.join('、'), '#f2c037', 'kill'); Audio.play('unlock'); }
    });

    HUD.showMenu('');
    Net.connect();
    lastT = performance.now(); fpsT = lastT;
    window.requestAnimationFrame(frame);
  }

  PA.Game = {
    boot: boot, state: state,
    debug: function () {
      return { fps: fps, cam: { x: cam.x, y: cam.y }, scale: scale, ents: state.ents.length, corpses: state.corpseN, fx: FX.counts(),
        input: Input.enabled, slots: slotList().slice(), net: Net.debugState ? Net.debugState() : null, touch: Touch ? Touch.debug() : null };
    },
    // 給測試用：直接餵事件、跑一幀
    test: { event: onEvent, frame: frame, slotList: slotList }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
