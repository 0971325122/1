/*
 * PIXEL ARENA - 角色「歌利亞勇士」的畫面（V0.50）：巨劍的範圍、重斬、裂開的地面、拔劍、震動的腳步、越戰越勇的紅光與餘燼、別人遇到他說的話
 *
 * 和歌利亞共用 public/js/colossus.js（姿勢、事件、出擊、撞牆、碎石都在那裡），那個檔案遇到「武器有 heft.bury」或「look.head = 'paragon'」就交給這裡：
 *   level()  甲縫多亮    hot()  劍刃燒紅到第幾階    pose()  挑姿勢    ground() / top()  畫範圍、裂痕、拔劍的提示    swing()  揮出去的那一刻    onHit()  打中    step()  踏一步    ambient()  每一幀
 * 伺服器的事件、快照格式寫在 server/goliath.js、server/awe.js 開頭。角色圖 public/js/paragon.js，其他影格 public/js/titanart.js。
 */
(function () {
  'use strict';
  var PA = window.PA, WP = PA.WEAPONS, C = PA.CHARACTERS, ACT = PA.ACT, A = PA.GoliathArt, T = PA.TitanArt, PG = PA.Paragon, WC = PA.weaponConfig, TS = WC.index.titansword, W = WP[TS];
  var TAU = Math.PI * 2, HALF = W.arc * Math.PI / 360, R = W.range, NEAR = 190, LAST = 7.5, D = A.D, E = A.E, S = A.S;
  var decals = [], K = null, seq = 0, lastHit = -9;
  function kit() { return K || (K = PA.Colossus.kit); }
  // 大張的影格（300 px 見方，全部約 20 MB）自己存、不和小影格一起被擠掉
  var bigs = {};
  function big(key, make) { var c = bigs[key], P, g, im; if (c) return c; P = make(); c = document.createElement('canvas'); c.width = P.w; c.height = P.h; g = c.getContext('2d'); im = g.createImageData(P.w, P.h); im.data.set(P.d); g.putImageData(im, 0, 0); return (bigs[key] = c); }
  function FX() { return PA.FX; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function is(c) { return !!c && !!c.look && c.look.head === 'paragon'; }
  function charOf(e) { return C.at(e.ch || 0); }
  function stacks(e) { return C.warOfBits(charOf(e), e.ps || 0); }

  // 甲縫的光：永遠亮著，層數越多越亮（回傳 E 的第幾階）
  function level(e, now) { var n = stacks(e), p = Math.floor(now * (n >= 5 ? 8 : 4) + e.id) & 3; return n >= 5 ? [3, 3, 4, 3][p] : (n >= 3 ? [2, 3, 3, 2][p] : (n >= 1 ? [2, 2, 3, 2][p] : [1, 2, 2, 1][p])); }
  // 滿層：劍刃燒紅，一明一暗
  function hot(e, now) { var c = charOf(e); return c.war && stacks(e) >= c.war.max ? (Math.floor(now * 5) & 1 ? 2 : 1) : 0; }

  // ---------------------------------------------------------------- 姿勢（colossus.js 的 pose 叫它；s 已經放好 t、moving、phase）
  function pose(e, v, now, s) {
    var r = v.goRaise, on = r && r.on || W.active, b;
    if (e.act === ACT.HEFT) { s.raise = r ? clamp01((now - r.t) / r.up) : 1; return PG.pick(s); }
    if (e.act === ACT.CLEAVE || (v.goCut !== undefined && now - v.goCut >= 0 && now - v.goCut < on)) { s.cleave = clamp01((now - (v.goCut === undefined ? now : v.goCut)) / on); return PG.pick(s); }
    if (e.act === ACT.BURY) { b = dig(v, now); s.bury = b; return PG.pick(s); }
    if (e.act === ACT.HOIST) { s.hoist = v.goLift === undefined ? 1 : now - v.goLift; return PG.pick(s); }
    if (v.goToss !== undefined && now - v.goToss >= 0) s.toss = now - v.goToss;
    return PG.pick(s);
  }
  // 拔劍拔到幾成（0 ~ 1）。走進畫面的時候已經在拔了：不知道開始多久，先當作剛開始
  function dig(v, now) { var b = v.tiDig; if (!b || now > b.t1 + 0.5) b = v.tiDig = { t0: now, t1: now + W.heft.bury.time }; return clamp01((now - b.t0) / Math.max(0.1, b.t1 - b.t0)); }

  // ---------------------------------------------------------------- 地上的
  function turned(g, I, x, y, a) { g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(a); g.imageSmoothingEnabled = false; g.drawImage(I, -(I.width >> 1), -(I.height >> 1)); g.restore(); }
  function warn(g, x, y, a, k, foe) {
    var q = kit(), RR = R + 4, I = big('tw' + k + foe, function () { return T.disc(k, RR, foe); }), i, full = k >= T.STEP;
    g.save(); g.beginPath(); g.moveTo(x, y); g.arc(x, y, RR + 2, a - HALF, a + HALF); g.closePath(); g.clip(); q.mid(g, I, x, y); g.restore();
    I = sideImg(full, foe); for (i = -1; i <= 1; i += 2) { g.save(); g.translate(Math.round(x), Math.round(y)); g.rotate(a + i * HALF); g.imageSmoothingEnabled = false; g.drawImage(I, 20, full ? -1 : 0); g.restore(); }      // 兩邊的直線（一張一像素高的長條，一次貼完）
  }
  function sideImg(full, foe) { return big('ts' + (full ? 1 : 0) + foe, function () { var n = R + 4 - 20, h = full ? 2 : 1, d = new Uint8ClampedArray(n * h * 4), c = parseInt((foe ? A.FOE : A.OWN)[full ? 3 : 2].substr(1), 16), i; for (i = 0; i < n * h; i++) { d[i * 4] = c >> 16; d[i * 4 + 1] = (c >> 8) & 255; d[i * 4 + 2] = c & 255; d[i * 4 + 3] = 255; } return { w: n, h: h, d: d }; }); }
  function ground(g, now, ents, vis) {
    var q = kit(), i, o, k, e, v, r, b, foe, n;
    for (i = 0; i < decals.length; i++) {                  // 裂開的地面：先完整留著，最後一塊一塊補起來；滿層的那一刀裂縫裡燒著光
      o = decals[i]; if (!q.seen(o.x, o.y, R)) continue; k = o.t < LAST * 0.45 ? 0 : Math.min(T.OLD - 1, 1 + Math.floor((o.t / LAST - 0.45) / 0.55 * (T.OLD - 1)));
      turned(g, crackImg(o.v, k), o.x, o.y, o.a);
      if (o.hot && o.t < 3.2) turned(g, emberImg(o.v, Math.min(T.EMBER - 1, Math.floor(o.t / 0.8))), o.x, o.y, o.a);
    }
    if (ents) for (i = 0; i < ents.length; i++) {
      e = ents[i]; if (!e.alive || e.w !== TS || (e.act !== ACT.HEFT && e.act !== ACT.CLEAVE && e.act !== ACT.BURY) || !q.seen(e.x, e.y, R)) continue; v = vis[e.id]; r = v && v.goRaise; foe = q.foeOf(e.id);
      if (e.act !== ACT.BURY) { k = e.act === ACT.CLEAVE ? T.STEP : (r ? Math.min(T.STEP, Math.floor(clamp01((now - r.t) / Math.max(0.05, r.up - 0.08)) * T.STEP)) : 4); warn(g, e.x, e.y, e.act === ACT.CLEAVE && v && v.goAng !== undefined ? v.goAng : e.aim, k, foe); continue; }
      // 拔劍：腳下一圈剩下的時間（敵人的是金色——現在上去打他），劍尖那邊翻起來的土
      if (!v) continue; b = dig(v, now); n = 72; for (k = 0; k < n; k++) { var an = -Math.PI / 2 + k / n * TAU, on = k / n < 1 - b; g.fillStyle = on ? (foe ? '#ffd24a' : '#8b9ab4') : '#2a2830'; g.fillRect(Math.round(e.x + Math.cos(an) * 38), Math.round(e.y + 3 + Math.sin(an) * 38), on ? 2 : 1, on ? 2 : 1); }
      if (v.tiTip && b < 0.85) q.mid(g, moundImg(Math.min(3, Math.floor(b * 4.4))), v.tiTip[0], v.tiTip[1]);
    }
  }
  function crackImg(v, k) { return big('tc' + v + k, function () { return T.crack(v, k, R, HALF); }); }
  function emberImg(v, f) { return big('te' + v + f, function () { return T.ember(v, f, R, HALF); }); }
  function moundImg(f) { return kit().img('tm' + f, function () { return T.mound(f); }); }
  function cutImg(f, red) { return big('tk' + f + red, function () { return A.cleave(0, f, R + 6, HALF, red); }); }
  // 重斬（人的上面）
  function cut(g, o) { turned(g, cutImg(Math.min(A.CLEAVE - 1, Math.floor(o.t / o.dur * A.CLEAVE)), o.red ? 1 : 0), o.x, o.y, o.a); }
  // 頭上的記號：劍拔不出來
  function mark(g, e, now, x, y) { if (e.act !== ACT.BURY || !e.alive) return; var f = Math.floor(now * 5) & 1, foe = kit().foeOf(e.id); kit().mid(g, kit().img('ts' + f + foe, function () { return T.stuck(f, foe); }), x, y - 8); }

  // ---------------------------------------------------------------- 揮出去的那一刻：地面裂開一大片
  function swing(a, x, y, me, p, t, v) {
    var X = FX(), q = kit(), S0 = PA.Audio, h = p && hot(p, t) ? 1 : 0, i, b, r;
    q.shot('cut', x, y, 0.42, { a: a, red: h, big: 1 });
    if (decals.length >= 5) decals.shift(); decals.push({ x: x, y: y, a: a, v: seq++ & 1, t: 0, hot: h });
    for (i = 0; i < 16; i++) { b = a + rnd(-HALF, HALF); r = rnd(50, R - 6); if (i % 2) q.rubble(x + Math.cos(b) * r, y + Math.sin(b) * r, 1, 60, b, 0.6, 130); else q.spray(x + Math.cos(b) * r, y + Math.sin(b) * r, 4, 70, [D[4], D[3], D[2]], b, 1, 0.8); }
    for (i = -2; i <= 2; i++) X.dust(x + Math.cos(a + i * 0.7) * 90, y + Math.sin(a + i * 0.7) * 90, 6, 70);
    if (h) for (i = 0; i < 40; i++) { b = a + rnd(-HALF, HALF); r = rnd(30, R); ash(x + Math.cos(b) * r, y + Math.sin(b) * r); }
    if (S0) S0.play('ticleave', x, y, undefined, me ? 1 : 0.95);
    if (me) X.shake(9, 0.45); else if (q.seen(x, y, 60)) X.shake(5.5, 0.4);
  }
  function ash(x, y) { kit().bit(x, y, rnd(-7, 7), rnd(-34, -12), rnd(0.8, 2.2), { c: E[1 + ((Math.random() * 4) | 0)], s: Math.random() < 0.3 ? 2 : 1, drag: 0.3 }); }
  // 打中：比歌利亞的大劍更重——整個畫面停住
  function onHit(x, y, dir, mine, onMe) {
    var X = FX(), q = kit(), S0 = PA.Audio, more = X.time - lastHit < 0.12; lastHit = X.time;      // more：同一刀砍到的第二個人起，火花少一點（一刀砍到好幾個人才不會掉幀）
    X.blood(x, y, dir, more ? 2 : 3.6, true); X.impact(x, y, dir, 3.2); q.spray(x, y, more ? 9 : 26, 300, [S[4], S[3], E[3]], dir, 0.8, 0.5); q.spray(x, y, more ? 4 : 16, 150, [D[4], D[3], D[2]], undefined, 0, 0.8); q.rubble(x, y + 4, more ? 2 : 8, 170, dir, 0.9, 130);
    if (!more) { X.ring(x, y, 6, 46, 0.3, '#ffffff'); X.ring(x, y, 4, 30, 0.24, S[4]); } X.strike(4, x, y, dir, mine, { onMe: onMe, col: '#ffffff', mute: 1 });
    if (S0 && !more) S0.play('tihit', x, y, undefined, mine ? 1 : 0.8);
    if (mine) { X.hitstop(X.STOP.titan); X.shake(onMe ? 18 : 15, 0.65); } else if (q.seen(x, y, 0)) { X.hitstop(X.STOP.big); X.shake(8, 0.45); }
    PA.Residue.mark('gash', { x: x - Math.cos(dir) * 18, y: y + 5 - Math.sin(dir) * 18, r: 56, a: dir, th: 6, m: 'iron', t: 6 });
  }

  // ---------------------------------------------------------------- 每一幀
  function ambient(e, v, t) {
    var q = kit(), r = v.goRaise, n = stacks(e), b, i, a, x, y, X = FX(), S0 = PA.Audio, me = e.me ? 1 : 0.75;
    if (e.act === ACT.BURY) {
      if (!v.tiIn) {                                       // 劍砍進地裡的那一下
        v.tiIn = 1; b = r && r.bury ? r.bury : W.heft.bury.time; v.tiDig = { t0: t, t1: t + b }; v.tiBeat = 0;
        a = e.aim - 1.1; x = e.x + Math.cos(e.aim) * 12.4 * PG.SCALE + Math.sin(e.aim) * 6.4 * PG.SCALE; y = e.y + Math.sin(e.aim) * 12.4 * PG.SCALE - Math.cos(e.aim) * 6.4 * PG.SCALE; i = (PG.LEN - 25) * PG.SCALE * 0.92; v.tiTip = [Math.round(x + Math.cos(a) * i), Math.round(y + Math.sin(a) * i)];
        q.rubble(v.tiTip[0], v.tiTip[1], 7, 90, undefined, 0, 130); q.spray(v.tiTip[0], v.tiTip[1], 14, 110, [D[4], D[3], D[2]], undefined, 0, 0.7); if (S0) S0.play('tibury', e.x, e.y, undefined, me);
        if (q.seen(e.x, e.y)) X.shake(e.me ? 4 : 2.6, 0.25);
      }
      b = dig(v, t); i = b < 0.29 ? 0 : (b < 0.47 ? 1 : (b < 0.66 ? 2 : (b < 0.85 ? 3 : 4)));      // 每一次往後仰：土噴出來、鐵磨石頭的聲音
      if (i > v.tiBeat) { v.tiBeat = i; if (v.tiTip) { q.spray(v.tiTip[0], v.tiTip[1], i === 4 ? 22 : 9, i === 4 ? 150 : 80, [D[4], D[3], D[2]], undefined, 0, 0.7); q.rubble(v.tiTip[0], v.tiTip[1], i === 4 ? 7 : 3, 90, undefined, 0, 110); } if (S0) S0.play(i === 4 ? 'tifree' : 'tipull', e.x, e.y, undefined, me * 0.9); }
    } else if (v.tiIn) { v.tiIn = 0; v.tiDig = null; v.tiTip = null; }
    if (t - (v.tiE || 0) > [0.3, 0.2, 0.15, 0.11, 0.09, 0.05][n]) { v.tiE = t; q.bit(e.x + rnd(-20, 20), e.y + rnd(-15, 12), rnd(-6, 6), -28, rnd(0.4, 0.8 + n * 0.08), { c: E[Math.min(4, 1 + ((Math.random() * (2 + n * 0.5)) | 0))], s: Math.random() < 0.25 + n * 0.06 ? 2 : 1, drag: 0.4 }); }
  }
  // 踏一步：附近的灰塵一起跳起來，近處的人畫面微微震
  function step(e, d) {
    var q = kit(), i, a, r; if (d < NEAR) FX().shake(0.9 + 2 * (1 - d / NEAR), 0.14); if (!q.seen(e.x, e.y)) return;
    q.spray(e.x, e.y + 11, 6, 44, [D[3], D[4]], undefined, 0, 0.4);
    for (i = 0; i < 12; i++) { a = i / 12 * TAU + rnd(-0.2, 0.2); r = rnd(20, 58); q.bit(e.x + Math.cos(a) * r, e.y + 6 + Math.sin(a) * r * 0.8, 0, 0, rnd(0.3, 0.45), { k: -2, c: D[2 + (i % 3)], z: 0.1, vz: rnd(34, 62), s: i % 3 ? 1 : 2, drag: 1 }); }
    if (PA.Audio) PA.Audio.play('tistep', e.x, e.y, undefined, e.me ? 0.55 : 0.9);
  }
  // 越戰越勇：多一層、掉一層
  function onWar(e, t, ctx) {
    var p = ctx.entOf(e[1]), me = e[1] === ctx.me, X = FX(), c = p ? charOf(p) : null, W1 = c && c.war; if (!W1) return;
    if (me && e[3] === 1) ctx.HUD.toast(W1.name + ' ' + e[2] + ' 層' + (e[2] >= W1.max ? '：劍刃燒紅了' : ''), W1.color); else if (me && e[3] === 0 && e[2] === 0) ctx.HUD.toast(W1.name + ' 結束', '#aab4c4');
    if (ctx.quiet || !kit().seen(p.x, p.y) || e[3] === 0) return;
    X.ring(p.x, p.y, 8, 30 + e[2] * 6, 0.4, E[3]); kit().spray(p.x, p.y, 10 + e[2] * 5, 120, [E[2], E[3], E[4]], undefined, 0, 0.7); if (PA.Audio) PA.Audio.play('tiwar', p.x, p.y, e[2], me ? 1 : 0.6); if (e[2] >= W1.max && e[3] === 1) { X.ring(p.x, p.y, 10, 70, 0.6, E[4]); X.shake(me ? 5 : 2, 0.4); }
  }
  // 別人遇到他說的話：和隊友的短句同一種泡泡（['awe', 說話的人, 他, 隊友嗎, 說話的人的角色, 他的角色]）
  function onAwe(e, t, ctx) { var c = C.at(e[5]), s = C.at(e[4]), line = c && c.awe && c.awe[e[3] ? 'ally' : 'foe'][s.id]; if (line && !ctx.quiet && PA.Comms && PA.Comms.speak) PA.Comms.speak(e[1], line, t); }
  // me.wa → HUD
  function hudOf(mm) { return mm.wa || null; }
  function update(dt) { for (var i = decals.length - 1; i >= 0; i--) { decals[i].t += dt; if (decals[i].t >= LAST) decals.splice(i, 1); } if (dt > 0) warm(); }
  function reset() { decals.length = 0; lastHit = -9; }
  // 場上有他的時候就先把大張的影格算好（一張要 2 ~ 12 毫秒，手機更久），第一刀才不會卡一下：交給背景執行緒；沒有的話每隔幾幀自己算一張
  var jobs = null, beat = 0;
  function warm() {
    var N = PA.Net, r = N && N.roster, id, i, w, j, f; if (jobs && !jobs.length) return;
    if (!jobs) {
      f = false; for (id in r) if (is(C.at(r[id].ch))) f = true; if (!f) return; jobs = [];
      for (i = 0; i <= T.STEP; i++) for (w = 0; w < 2; w++) jobs.push(['tw' + i + w, 'TitanArt', 'disc', [i, R + 4, w]]);
      for (w = 0; w < 2; w++) for (i = 0; i < A.CLEAVE; i++) jobs.push(['tk' + i + w, 'GoliathArt', 'cleave', [0, i, R + 6, HALF, w]]);
      for (i = 0; i < T.OLD; i++) for (w = 0; w < 2; w++) jobs.push(['tc' + w + i, 'TitanArt', 'crack', [w, i, R, HALF]]);
      for (i = 0; i < T.EMBER; i++) for (w = 0; w < 2; w++) jobs.push(['te' + w + i, 'TitanArt', 'ember', [w, i, R, HALF]]);
    }
    j = jobs[0]; if (PA.Sprites.artJob && PA.Sprites.artJob(j[1], j[2], j[3], function (k) { return function (o) { big(k, function () { return o; }); }; }(j[0]))) { jobs.shift(); return; }
    if (++beat % 6 === 0) { jobs.shift(); big(j[0], function () { return PA[j[1]][j[2]].apply(null, j[3]); }); }
  }
  PA.Titan = { is: is, W: TS, level: level, hot: hot, pose: pose, ground: ground, cut: cut, mark: mark, swing: swing, onHit: onHit, ambient: ambient, step: step, onWar: onWar, onAwe: onAwe, hudOf: hudOf, update: update, reset: reset, stacks: stacks, debug: { decals: decals, get jobs() { return jobs; } } };
})();
