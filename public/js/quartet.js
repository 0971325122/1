/*
 * PIXEL ARENA - 最早的四個角色在遊戲裡的樣子（V0.37，PA.Quartet）：吸血鬼、溫迪戈、巫妖、利刃；V0.45 起歌利亞也用這一套（圖集在背景算、長兵器另外一層、逐格倒下），他自己的姿勢和特效在 colossus.js
 *
 * 角色圖在 vampire.js、wendigo.js、lich.js、blademan.js（共用的畫法在 figure.js），由 sprites.js 做成圖集；這裡決定現在是哪一個姿勢，並畫圖集以外的東西：
 *   長兵器（硬血長矛、長戟、長刀）比格子還長，另外一層：握在那一格的手上，角度跟著準心（每 7.5 度一張，第一次用到才算）；
 *   手上會動的光（血夜的血團、戟尖的冰光、卷軸亮起來的符文、坍縮的黑核）、舉盾擋得住的那道弧；逐格倒下、最後各自散掉的屍體。
 * 只管畫面，規則和數值都沒有動。大家看得到的動作和以前一樣（舉盾的弧、蓄力、瞄準的提示都在），所以預警沒有變少。
 *
 * 其他檔案在固定的幾個地方呼叫：
 *   render.js   tallPose() → pose()；liftOf() → lift()；drawWeapon() → owns()（畫在這裡的武器就不再畫小圖）；drawPlayer() 畫人之前 → under()、之後 → over()；
 *               drawHalberd() → pole()（飛行中、插在地上的長戟）；drawShades() → shadePose()；屍體 → corpse()；draw() → tick()
 *   game.js     cs 事件（發動技能的那一下）→ onCast()；die 事件 → fell()
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, FL = CFG.FL, ACT = PA.ACT, W = PA.WEAPONS, C = PA.CHARACTERS, SPOSE = PA.STORY.POSE, TAU = Math.PI * 2, g = null;
  var V0 = PA.Vampire, WD = PA.Wendigo, LI = PA.Lich, BL = PA.Blademan, GO = PA.Goliath, PG = PA.Paragon, IX = PA.weaponConfig.index;
  var HOLD = {}; HOLD[IX.claws] = 'claws'; HOLD[IX.nightfeast] = 'cup'; HOLD[IX.lance] = 'spear';
  var OWN = { slick: [IX.claws, IX.nightfeast, IX.lance], antler: [IX.halberd], crown: [IX.scroll], mask: [IX.blade], goliath: [IX.colossusblade], paragon: [IX.titansword] };
  var STEPS = 48, SPEND = 3, KEEP = 360, store = {}, lru = [], spent = 0, errSeen = {}, last = {};
  function FX() { return PA.FX; }
  function ms() { return window.performance && performance.now ? performance.now() : Date.now(); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function kindOf(c) { return c && c.look && c.look.tall && OWN[c.look.head] ? c.look.head : null; }
  function levelOf(c, e) { return c.hunger ? C.hungerOfBits(c, e.ps || 0) : 0; }
  // 手上這把武器是畫在角色圖裡（或這裡）的
  function owns(c, w) { var k = kindOf(c); return !!k && (OWN[k].indexOf(w) >= 0 || (k === 'crown' && !!W[w] && !!W[w].fists)); }
  function lift(c, e) { return c.look.head === 'antler' ? WD.LIFTS[levelOf(c, e)] : (c.look.head === 'crown' ? LI.LIFT + 3 : (c.look.head === 'goliath' ? GO.LIFT : (c.look.head === 'paragon' ? PG.LIFT : 8))); }

  // ---------------------------------------------------------------- 長兵器的圖：第一次用到才算；這一幀算太久就先用上一張
  function canvasOf(s) { var c = document.createElement('canvas'), q, im; c.width = s.w; c.height = s.h; q = c.getContext('2d'); im = q.createImageData(s.w, s.h); im.data.set(s.d); q.putImageData(im, 0, 0); c.px = s.x; c.py = s.y; return c; }
  function poleImg(kind, look, ang, p, lv, cut) {
    var ST = kind === 'paragon' ? 72 : STEPS, q = ((Math.round(ang / TAU * ST) % ST) + ST) % ST, pp = Math.round(p * 10) / 10, key = kind + lv + ',' + q + ',' + pp + ',' + (cut || 0), c = store[key], t0, a, s;
    if (c) return c;
    if (spent > SPEND && last[kind + lv]) return last[kind + lv];
    t0 = ms(); a = q / ST * TAU; s = kind === 'slick' ? V0.spear(look, a, pp) : (kind === 'antler' ? WD.halberd(look, a, pp, lv, cut) : (kind === 'goliath' ? GO.blade(look, a, pp) : kind === 'paragon' ? PG.blade(look, a, pp, lv, cut) : BL.katana(look, a, pp)));
    c = store[key] = canvasOf(s); lru.push(key); if (lru.length > KEEP) delete store[lru.shift()]; spent += ms() - t0; return (last[kind + lv] = c);
  }
  // 每一幀叫一次：這一幀可以花的時間重新算起
  function tick() { spent = 0; }
  // 飛行中、插在地上的長戟：(x, y) 是戟尖（mid = 長桿的中間）；cut = 前端幾個像素插在地裡
  function pole(gg, c, lv, x, y, ang, cut, mid) {
    if (!kindOf(c) || c.look.head !== 'antler') return false;
    var k = WD.SCALE[lv || 0], im = poleImg('antler', c.look, ang, 0, lv || 0, cut), f = (mid ? (WD.LEN - WD.BUTT) / 2 : WD.LEN - (cut || 0)) * k, q = Math.round(ang / TAU * STEPS) / STEPS * TAU;
    gg.drawImage(im, Math.round(x - Math.cos(q) * f) - im.px, Math.round(y - Math.sin(q) * f) - im.py); return true;
  }

  // ---------------------------------------------------------------- 姿勢
  var PSW = { step: 0, k: 0 }, PSO = { k: 'hold' }, PSG = { bite: -1 };
  function moving(v, now) { if (v.moving) v.qMv = now; return v.qMv !== undefined && now - v.qMv >= 0 && now - v.qMv < 0.09; }
  function swing(v, now, ids, tail) {
    var sw = W[v.swingW], st = now - v.swingT, tot; if (!sw || v.swingBash || ids.indexOf(v.swingW) < 0 || st < 0) return null;
    tot = sw.windup + sw.active + tail; if (st >= tot) return null; PSW.step = v.swingStep || 0; PSW.k = st / tot; return PSW;
  }
  // 劇本裡沒拿武器的時候（和 render.js 的 bare 同一個條件）
  function story(e) {
    var ST = PA.Story && PA.Story.on ? PA.Story : null; if (!ST) return null;
    var p = ST.posed(e.id), low = p && (p === SPOSE.SIT || p === SPOSE.EAT || p === SPOSE.DRINK || p === SPOSE.GROUND || p === SPOSE.GULP); return { bare: !(ST.sy && ST.sy.ar) || !!low || p === SPOSE.KNEEL, kneel: p === SPOSE.KNEEL, low: !!low };
  }
  function pose(e, v, now, fl, c) {
    var k = kindOf(c), s = { t: now + (v.idle || 0) * 3, moving: moving(v, now), phase: v.walk || 0 }, act = e.act, K, pt = now - v.punchT, ct = v.qAt === undefined ? -1 : now - v.qAt, cast = ct >= 0 ? v.qKind : null, sh = now - v.shotT, t, ST = story(e), lv;
    if (k === 'slick') {
      s.hold = HOLD[e.w] || 'claws'; s.red = !!(fl & FL.EMPOWER) && s.hold === 'claws';
      if (act === ACT.OPENING) { K = c.ult; t = now - (v.grabT || now); PSO.k = pt >= 0 && pt < 0.2 ? (v.punchFin ? 'fin' : (v.punchSide > 0 ? 'right' : 'left')) : (K && t > K.finishAt - 0.32 && t < K.finishAt + 0.1 ? 'wind' : 'hold'); s.open = PSO; }
      s.night = act === ACT.CHAR_CAST; s.swing = swing(v, now, OWN.slick, s.hold === 'spear' ? 0.1 : 0.1);
      if (sh >= 0) s.pour = sh;
      if (cast === 'diffuse') s.glob = ct; else if (cast === 'transfuse') s.drink = ct; else if (cast === 'empower' || cast === 'frenzy') s.cast = ct;
      return V0.pick(s);
    }
    if (k === 'antler') {
      var bits = e.ps || 0, bk; lv = levelOf(c, e);
      if (ST && ST.bare) { s.bare = true; s.kneel = ST.kneel; if (ST.low || ST.kneel) s.moving = false; return WD.pick(s); }
      if (v.qLv !== undefined && lv > v.qLv) v.qGrew = 1; v.qLv = lv;                       // 又升了一級：吃完之後仰頭吼一聲
      if (act === ACT.GNAW) { PSG.bite = pt; s.gnaw = PSG; return WD.pick(s); }
      if (bits & 4) { s.eat = true; return WD.pick(s); }
      if (v.qGrew) { v.qGrew = 0; v.qRoar = now; }
      if (act === ACT.CHAR_WIND) { K = C.windSkill(c); s.wind = clamp01((now - v.chargeT) / ((K && K.charge) || 1)); return WD.pick(s); }
      s.block = !!(fl & FL.BLOCK); s.swing = swing(v, now, OWN.antler, 0.1);
      if (cast === 'hurl') s.thrown = ct;
      if (v.swingBash && (fl & FL.ONSLAUGHT)) { bk = C.skillOfKind(c, 'onslaught'); t = now - v.swingT; K = bk ? bk.bashWindup + bk.bashActive + 0.14 : 0.28; if (t >= 0 && t < K) s.bash = t / K; }
      if (cast === 'onslaught' && ct < 0.5) s.roar = ct; else if (v.qRoar !== undefined && now - v.qRoar >= 0) s.roar = now - v.qRoar;
      return WD.pick(s);
    }
    if (k === 'crown') {
      s.empty = e.w !== IX.scroll; if (sh >= 0) s.word = sh; t = now - (v.castT === undefined ? -9 : v.castT); if (t >= 0) s.cast = t;
      if (s.empty && W[e.w] && W[e.w].fists) s.swing = swing(v, now, [e.w], 0.12);
      return LI.pick(s);
    }
    if (k === 'goliath' || k === 'paragon') return PA.Colossus ? PA.Colossus.pose(e, v, now, s) : (k === 'paragon' ? PG : GO).pick(s);      // V0.45、V0.50
    if (k === 'mask') { s.aim = act === ACT.CHAR_HOLD; if (cast === 'collapse') s.crush = ct; s.swing = swing(v, now, OWN.mask, 0.16); return BL.pick(s); }
    return -1;
  }
  // 巫妖的陰影分身：跟在後面的剪影，動作和本體同一套（出手慢半秒，和伺服器重複施放的時間一樣）
  function shadePose(v, now, moves) {
    var s = { t: now + 0.7, moving: moves, empty: false }, d = 0.5, a = v ? now - v.shotT - d : -1, b = v && v.castT !== undefined ? now - v.castT - d : -1;
    if (a >= 0) s.word = a; if (b >= 0) s.cast = b; return LI.pick(s);
  }

  // ---------------------------------------------------------------- 人的上面：長兵器、手上的光、舉盾的弧
  function spot(ch, dir, p, key, i, x, y) { var I = ch.info[dir][p], q = I && I[key]; if (q && i !== undefined) q = q[i]; return q ? [x - ch.ax + q[0], y - ch.ay + q[1]] : null; }
  function fist(x, y, a, b) { g.fillStyle = a; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3); g.fillStyle = b; g.fillRect(Math.round(x) - 1, Math.round(y) - 1, 2, 1); }
  var FIST = { slick: ['#c9c2d2', '#ffffff'], antler: ['#5d6272', '#a9b5d0'], mask: ['#26242e', '#5c5a6c'], goliath: ['#2b2d36', '#6d7280'], paragon: ['#2b2d36', '#6d7280'] };
  function weapon(e, ch, c, p, dir, x, y, k, lv) {
    var q = ch.wp[p], h, a, im, r, H = FIST[k]; if (!q) return null;
    h = spot(ch, dir, p, 'grip', undefined, x, y) || spot(ch, dir, p, 'hands', 1, x, y); if (!h) return null;
    a = e.aim + q.a; im = poleImg(k, c.look, a, q.p, lv, q.cut); g.drawImage(im, Math.round(h[0]) - im.px, Math.round(h[1]) - im.py);
    if (!ch.info[dir][p].grip || k !== 'antler') fist(h[0], h[1], H[0], H[1]);
    if (q.g2) { r = q.g2 / Math.sqrt(1 + q.p * q.p); fist(h[0] + Math.cos(a) * r, h[1] + Math.sin(a) * r, H[0], H[1]); }
    return { x: h[0], y: h[1], a: a, c: 1 / Math.sqrt(1 + q.p * q.p) };
  }
  function guardArc(e, c, now, x, y, lv) {                   // 盾擋得住的範圍；超速進擊時盾面發光、氣流往兩側吹
    var F = FX(), k = WD.SCALE[lv], a = e.aim, Wp = W[IX.halberd], ba = (Wp.braceArc || 180) * Math.PI / 360, br = Math.round(20 * k), blink = Math.floor(now * 8) & 1, rush = !!(e.fl & FL.ONSLAUGHT), t, i, j, pl;
    if (rush) {
      pl = Math.floor(now * 14) & 1; g.globalAlpha = 0.24 + 0.12 * pl; g.fillStyle = '#9fd8ff'; F.pdisc(g, x + Math.cos(a) * 15 * k, y + Math.sin(a) * 15 * k, Math.round(7 * k)); g.globalAlpha = 0.95; g.fillStyle = pl ? '#ffffff' : '#dff4ff';
      for (t = -0.8; t <= 0.801; t += 0.07) g.fillRect(Math.round(x + Math.cos(a + t) * 17.5 * k), Math.round(y + Math.sin(a + t) * 17.5 * k), 1, 1);
      for (i = 0; i < 8; i++) { var ph = (now * 2.6 + i / 8) % 1, sd = i & 1 ? 1 : -1, ra = 21 * k - 2 * ph; g.globalAlpha = 0.85 * (1 - ph); g.fillStyle = i % 3 ? '#dff4ff' : '#ffffff'; for (j = 0; j < 4; j++) { var aa = a + sd * (0.35 + 1.9 * ph - 0.09 * j); g.fillRect(Math.round(x + Math.cos(aa) * ra), Math.round(y + Math.sin(aa) * ra), 1, 1); } }
    }
    g.globalAlpha = 0.9; g.fillStyle = blink ? '#ffffff' : (rush ? '#dff4ff' : '#9fd8ff'); for (t = -ba; t <= ba + 0.001; t += 0.07) g.fillRect(Math.round(x + Math.cos(a + t) * br), Math.round(y + Math.sin(a + t) * br), 1, 1);
    g.globalAlpha = 0.45; g.fillStyle = '#5fb0e8'; for (t = -ba; t <= ba + 0.001; t += 0.14) g.fillRect(Math.round(x + Math.cos(a + t) * (br + 2)), Math.round(y + Math.sin(a + t) * (br + 2)), 1, 1); g.globalAlpha = 1;
  }
  // 人的底下：進食、啃食時背在背上的長戟（盾蓋在它上面，只露出兩頭）
  function under(gg, e, x, y, ch, p, dir, c) { g = gg; if (ch.quartet === 'goliath') { if (e.w === IX.colossusblade && ch.wp[p] && ch.wp[p].back) weapon(e, ch, c, p, dir, x, y, 'goliath', 0); return; }      /* V0.45：拖在身後的大劍 */ if (ch.quartet === 'antler' && e.w === IX.halberd && !((e.ps || 0) & 2) && ch.wp[p] && ch.wp[p].back) weapon(e, ch, c, p, dir, x, y, 'antler', ch.lv); }
  function over(gg, e, v, now, x, y, ch, p, dir, c, bare) {
    g = gg; var F = FX(), k = ch.quartet, lv = ch.lv, w, q, i, h, f = Math.floor(now * 12) & 1, act = e.act, kk;
    if (k === 'antler') {
      if (bare) return;
      if (!((e.ps || 0) & 2) && e.w === IX.halberd && !(ch.wp[p] && ch.wp[p].back)) w = weapon(e, ch, c, p, dir, x, y, k, lv);
      if (act === ACT.CHAR_WIND && w) { q = C.windSkill(c); kk = clamp01((now - v.chargeT) / ((q && q.charge) || 1)); h = WD.LEN * WD.SCALE[lv] * w.c; i = [w.x + Math.cos(w.a) * h, w.y + Math.sin(w.a) * h]; if (PA.Ruin && PA.Ruin.of(c, lv)) { PA.Ruin.wind(g, e, w, i, x, y, kk, now); } else { g.fillStyle = Math.floor(now * 16) & 1 ? '#ffffff' : '#9fd8ff'; F.pdisc(g, i[0], i[1], 1 + 2 * kk); g.fillStyle = '#dff4ff'; F.pring(g, i[0], i[1], 3 + Math.round(4 * kk)); } }
      if (act === ACT.GNAW) { kk = now - v.punchT; h = spot(ch, dir, p, 'mouth', undefined, x, y); if (h && kk >= 0 && kk < 0.14) { g.fillStyle = Math.floor(now * 30) & 1 ? '#ffd0d6' : '#e5484d'; F.pdisc(g, h[0], h[1], 3 - Math.floor(kk / 0.07)); } }
      if ((e.fl & FL.BLOCK) && e.w === IX.halberd) guardArc(e, c, now, x, y, lv);
      return;
    }
    if (k === 'paragon') { if (PA.Colossus) PA.Colossus.over(gg, e, v, now, x, y, ch, p, dir); if (e.w === IX.titansword && !bare) weapon(e, ch, c, p, dir, x, y, k, PA.Titan ? PA.Titan.hot(e, now) : 0); return; }      // V0.50：甲縫的光在劍的底下
    if (k === 'goliath') { if (e.w === IX.colossusblade && !bare && !(ch.wp[p] && ch.wp[p].back)) weapon(e, ch, c, p, dir, x, y, k, 0); if (PA.Colossus) PA.Colossus.over(gg, e, v, now, x, y, ch, p, dir); return; }      // V0.45
    if (k === 'slick') {
      if (act === ACT.CHAR_CAST) for (i = 0; i < 2; i++) { h = spot(ch, dir, p, 'hands', i, x, y); if (!h) continue; kk = Math.round(Math.sin(now * 9 + i * 3)); g.fillStyle = f ? '#ff6b7a' : '#c8102e'; F.pdisc(g, h[0] + Math.cos(e.aim) * 3, h[1] + Math.sin(e.aim) * 3 + kk, 2); g.fillStyle = '#ffd0d6'; g.fillRect(Math.round(h[0] + Math.cos(e.aim) * 3), Math.round(h[1] + Math.sin(e.aim) * 3 + kk) - 1, 1, 1); }
      else if (e.w === IX.lance && act !== ACT.OPENING) weapon(e, ch, c, p, dir, x, y, k, 0);
      return;
    }
    if (k === 'mask') {
      if (e.w === IX.blade) weapon(e, ch, c, p, dir, x, y, k, 0);
      if (act === ACT.CHAR_HOLD) { h = spot(ch, dir, p, 'core', undefined, x, y); if (h) { g.fillStyle = '#e5484d'; F.pring(g, h[0], h[1], 4 + f); g.fillStyle = '#07060b'; F.pdisc(g, h[0], h[1], 1 + f); } }
      return;
    }
    // 巫妖：眼窩裡的火往上竄、卷軸上的符文跟著現在這一套技能的顏色一個一個亮；唸咒言時整卷一圈光，施法時兩手中間一團靈火
    var P = C.setOfBits(c, e.ps || 0) ? F.ARCANE : F.SOUL, sc = spot(ch, dir, p, 'scroll', undefined, x, y), rec = now - v.shotT, ct = now - (v.castT === undefined ? -9 : v.castT);
    for (i = 0; i < 2; i++) { h = spot(ch, dir, p, 'eyes', i, x, y); if (h) { kk = (Math.floor(now * 11) + i) % 3; g.fillStyle = kk ? F.SOUL[1] : F.SOUL[2]; g.fillRect(h[0], h[1] - 1 - kk, 1, 1 + (kk > 1 ? 1 : 0)); } }
    if (sc && e.w === IX.scroll) {
      kk = Math.floor(now * 5) % 6; g.fillStyle = f ? P[0] : P[1]; g.fillRect(sc[0] - 3 + (kk % 3) * 2, sc[1] - 2 + (kk > 2 ? 3 : 0), 2, 1);
      if (rec >= 0 && rec < 0.2) { kk = 1 - rec / 0.2; g.globalAlpha = kk; g.fillStyle = P[0]; F.pring(g, sc[0], sc[1], 8 + Math.round(4 * (1 - kk))); g.fillStyle = P[1]; F.glyph(g, sc[0] + Math.cos(e.aim) * 10 * (1 - kk), sc[1] + Math.sin(e.aim) * 10 * (1 - kk), Math.floor(now * 20)); g.globalAlpha = 1; }
    }
    if (ct >= 0 && ct < 0.55) { var A = spot(ch, dir, p, 'hands', 0, x, y), B = spot(ch, dir, p, 'hands', 1, x, y); if (A && B) { kk = 1 - ct / 0.55; P = v.castDark ? F.ARCANE : P; h = [(A[0] + B[0]) / 2 + Math.cos(e.aim) * 3, (A[1] + B[1]) / 2 + Math.sin(e.aim) * 3]; g.fillStyle = Math.floor(now * 22) & 1 ? '#ffffff' : P[1]; F.pdisc(g, h[0], h[1], 1 + Math.round(2 * kk)); g.fillStyle = P[2]; F.pring(g, h[0], h[1], 4 + Math.round(3 * kk)); } }
  }

  // ---------------------------------------------------------------- 事件
  function onCast(v, kind, t) { v.qKind = kind; v.qAt = t; }
  // 倒下：記住面向哪裡、第幾級、手上有沒有長兵器
  function fell(corpse, c, e) {
    if (!kindOf(c) || !e) return; corpse.face = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8; corpse.qLv = levelOf(c, e); corpse.qPole = (c.look.head === 'antler' && e.w === IX.halberd && !((e.ps || 0) & 2)) || (c.look.head === 'mask' && e.w === IX.blade) || c.look.head === 'goliath' || c.look.head === 'paragon';
  }
  // 屍體：五格逐格倒下；最後各自散掉——吸血鬼化成灰、溫迪戈結霜碎開、巫妖被靈火燒完、利刃化成黑煙
  var GONE = { slick: ['#ff6b7a', '#8c1220', '#3a3440'], antler: ['#ffffff', '#9fd8ff', '#5d7fa0'], crown: ['#d8fff0', '#5dffc4', '#1f8f6c'], mask: ['#8a2636', '#2c2836', '#121018'], goliath: ['#8d93a4', '#3b3d47', '#17181d'], paragon: ['#d23a22', '#3b3d47', '#17181d'] }, MOD = { slick: V0, antler: WD, crown: LI, mask: BL, goliath: GO, paragon: PG };      // 歌利亞（V0.45）：化成鐵屑
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function goneImg(ch, k, dir, p, f) {
    var key = 'g' + k + ch.lv + dir + ',' + p + ',' + f, c = store[key], n = ch.cell, src, q, im, d, x, y, i, r, th = (f + 1) / 10, P = GONE[k]; if (c) return c;
    c = store[key] = document.createElement('canvas'); c.width = c.height = n; q = c.getContext('2d'); im = q.createImageData(n, n); d = im.data; src = PA.Sprites.cellPixels(ch.sheet, p * n, dir * n, n); lru.push(key); if (lru.length > KEEP) delete store[lru.shift()];
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) {
      i = (y * n + x) * 4; if (!src[i + 3]) continue; r = hash(x >> 1, (y >> 1) + 40) * 0.65 + hash(x, y) * 0.35; if (r < th) continue; d[i + 3] = 255;
      if (r < th + 0.13) { var col = P[r < th + 0.045 ? 0 : (r < th + 0.09 ? 1 : 2)]; d[i] = parseInt(col.substr(1, 2), 16); d[i + 1] = parseInt(col.substr(3, 2), 16); d[i + 2] = parseInt(col.substr(5, 2), 16); } else { d[i] = src[i]; d[i + 1] = src[i + 1]; d[i + 2] = src[i + 2]; }
    }
    q.putImageData(im, 0, 0); return c;
  }
  function corpse(gg, o, now, ch) {
    if (!ch || !ch.quartet || o.ash) return false;                                          // 被即死年化成灰的照原本的畫
    g = gg; g.globalAlpha = 1;
    var k = ch.quartet, age = now - o.t, dir = o.face === undefined ? ((Math.round((o.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : o.face, n = ch.cell, p = MOD[k].pick({ fall: age }), q = Math.min(1, age / 0.25), sl = Math.min(6, o.push || 7) * q * (2 - q), x = Math.round(o.x + Math.cos(o.ang) * sl), y = Math.round(o.y + Math.sin(o.ang) * sl), f, i, r, a;
    if (age < 6.2) { g.drawImage(ch.sheet, p * n, dir * n, n, n, x - ch.ax, y - ch.ay, n, n); if (o.qPole) weapon({ aim: dir * Math.PI / 4 }, ch, PA.CHARACTERS.at(o.ch), p, dir, x, y, k, ch.lv); return true; }
    f = Math.floor((age - 6.2) / 0.15); if (f > 9) return true;
    g.drawImage(goneImg(ch, k, dir, p, f), x - ch.ax, y - ch.ay);
    for (i = 0; i < 10; i++) { if (f < (i >> 1) || f > (i >> 1) + 4) continue; a = hash(i, dir) * TAU; r = hash(i, 7) * 12; q = f - (i >> 1); g.fillStyle = GONE[k][(i + q) % 3]; g.fillRect(Math.round(x + Math.cos(a) * r + (k === 'antler' ? Math.cos(a) * q * 1.6 : Math.sin(q + i) * 2)), Math.round(y + Math.sin(a) * r - (k === 'antler' ? -q * 0.6 : q * 2.6)), i % 3 ? 1 : 2, i % 3 ? 1 : 2); }      // 往上飄的灰、火、黑煙；溫迪戈是往外彈開的碎冰
    return true;
  }

  function guard(name, fn, draws, fallback) {
    return function (gg) {
      if (draws && gg && gg.save) gg.save();
      try { return fn.apply(null, arguments); }
      catch (err) { if (!errSeen[name]) { errSeen[name] = 1; if (window.console && console.error) console.error('[Quartet.' + name + ']', err); } return fallback; }
      finally { if (draws && gg && gg.restore) gg.restore(); }
    };
  }
  PA.Quartet = { kindOf: kindOf, levelOf: levelOf, owns: owns, lift: lift, tick: tick, pose: guard('pose', pose, false, 0), shadePose: guard('shadePose', shadePose, false, 0), under: guard('under', under, true), over: guard('over', over, true), pole: guard('pole', pole, true, false), corpse: guard('corpse', corpse, true, false), onCast: onCast, fell: fell, debug: { errs: errSeen, store: store } };
})();
