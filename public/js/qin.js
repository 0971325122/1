/*
 * PIXEL ARENA - 角色「如意」的畫面（V0.68）：姿勢、倒下、如意寶珠（任何人身上）、高山流水的水紋（任何人身上）、伯牙絕弦的斷弦、肝腸寸斷的演出、HUD 的全隊寶珠
 * 角色圖是 public/js/ruyi.js（PA.Ruyi；沒有那個檔也不會出錯，只是沒有專屬姿勢）。伺服器的事件、快照格式寫在 server/ruyi.js 開頭；這裡只管畫面和聲音。
 *
 * 其他檔案在固定的幾個地方呼叫 PA.Qin（找「V0.68」）：
 *   render.js   tallPose → pose()；liftOf → lift()；drawPlayer → under() / over()；畫屍體 → corpse()；render() → drawTop()
 *   game.js     cs 事件 → onSkill()；Y 開頭的事件 → onEvent()；frameBody() → update()；HUD → hudOf()；resetWorld → reset()
 * 會動的東西逐格重畫（每一格重新算哪些像素亮），不平移、縮放、淡掉同一張圖。每個進入點都包了 guard()。
 */
(function () {
  'use strict';
  var PA = window.PA, MD = PA.Ruyi, C = PA.CHARACTERS, FL = PA.CFG.FL, errSeen = {}, NONE = [], TAU = Math.PI * 2;
  var KINDS = { pearl: 1, rend: 1 }, NAMES = ['移速 +20%', '受到的傷害 −20%', '每秒回復 4', '寶珠冷卻加倍', '下一顆寶珠 +25'];
  var L = ['#ffffff', '#dcebff', '#9cc4f4', '#5f86bc', '#3a547e'];      // 白 → 藍
  var bits = [], shots = [], tails = [], rends = [], had = {}, MAX = 220;
  function FX() { return PA.FX; }
  function Net() { return PA.Net; }
  function play(n, x, y, a, vol) { if (PA.Audio) PA.Audio.play(n, x, y, a, vol); }
  function hash(a, b) { var h = (a * 374761393 + b * 668265263) >>> 0; h = ((h ^ (h >>> 13)) * 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function seen(x, y, m) { var f = FX(); return f && f.seen ? f.seen(x, y, m) : true; }
  function low() { return PA.Settings && PA.Settings.data.quality === 0; }
  function px(g, x, y, s) { g.fillRect(Math.round(x), Math.round(y), s || 1, s || 1); }
  function isMine(ck) { return !!ck && !!KINDS[ck.kind]; }
  function isRuyi(c) { return !!c && !!c.look && c.look.head === 'ruyi'; }

  // 快照的 ryu：[誰, 寶珠剩多少, 上限, 高山流水還剩幾秒（−1 = 一直都有）]
  function rowOf(id) { var l = Net().ryu || NONE, i; for (i = 0; i < l.length; i++) if (l[i][0] === id) return l[i]; return null; }

  // ---------------------------------------------------------------- 姿勢
  function pose(e, v, now) {
    if (!MD) return -1; var P = MD.POSE, t = now + (v.idle || 0), mv, a;
    if (v.ryPearl !== undefined && (a = now - v.ryPearl) >= 0 && a < 0.5) return P.PEARL + Math.min(3, Math.floor(a / 0.125));
    if (v.ryThrow !== undefined && (a = now - v.ryThrow) >= 0 && a < 0.3) return P.THROW + Math.min(2, Math.floor(a / 0.1));
    if (v.rySnap !== undefined && (a = now - v.rySnap) >= 0 && a < 0.42) return P.SNAP + (a < 0.16 ? 0 : 1);
    if (v.ryWave !== undefined && (a = now - v.ryWave) >= 0 && a < 0.26) return P.EASE + (a < 0.1 ? 0 : 1);
    if (v.moving) v.ryMv = now; mv = v.ryMv !== undefined && now - v.ryMv >= 0 && now - v.ryMv < 0.12;
    if (mv) return P.MOVE + Math.floor(t * 9) % 8;
    return P.IDLE + Math.floor(t * 2.4) % 4;
  }
  // 殘留（residue.js）
  function left(shape, x, y, r, at, t, o) { if (!PA.Residue || !seen(x, y, r + 20)) return; var q = { x: x, y: y, r: r, m: 'chord', at: at, t: t }, i; for (i in o) q[i] = o[i]; PA.Residue.add(shape, q); }
  function lift() { return MD ? MD.LIFT : 13; }

  // ---------------------------------------------------------------- 每個人身上
  function marked(e, ch) { return !!(ch && ch.ruyi) || !!rowOf(e.id); }
  // 一圈水紋：斷成一段一段的橢圓，f 越大越外面、越稀
  function ripple(g, x, y, r, f, seed) { var n = Math.max(10, Math.round(r * 3)), i, a; g.fillStyle = L[Math.min(3, f)]; for (i = 0; i < n; i++) { if (f && (i + seed) % (f + 2) > 1) continue; a = i / n * TAU; px(g, x + Math.cos(a) * r, y + Math.sin(a) * r * 0.72); } }
  /*
   * 寶珠（7×7）：k = 剩幾成。裂痕一道一道多出來——每一道是固定的幾個像素，剩得越少畫得越多
   */
  var BALL = ['..ooo..', '.owwwo.', 'owwwwwo', 'owwwwwo', 'owwwwwo', '.owwwo.', '..ooo..'], CRACKS = [[[3, 1], [3, 2], [4, 3]], [[1, 3], [2, 3], [2, 4]], [[5, 4], [4, 4], [4, 5]], [[2, 1], [2, 2], [5, 2], [3, 5]]];
  function ball(g, x, y, k, now) {
    var i, j, r, n = k >= 0.999 ? 0 : k > 0.75 ? 1 : k > 0.5 ? 2 : k > 0.25 ? 3 : 4, X = Math.round(x) - 3, Y = Math.round(y) - 3, tw = Math.floor(now * 5) % 6;
    g.fillStyle = 'rgba(156,196,244,0.28)'; g.fillRect(X + 1, Y - 1, 5, 9); g.fillRect(X - 1, Y + 1, 9, 5);
    for (j = 0; j < 7; j++) for (i = 0; i < 7; i++) { r = BALL[j][i]; if (r === '.') continue; g.fillStyle = r === 'o' ? L[2] : L[0]; g.fillRect(X + i, Y + j, 1, 1); }
    g.fillStyle = L[4]; for (i = 0; i < n; i++) for (j = 0; j < CRACKS[i].length; j++) g.fillRect(X + CRACKS[i][j][0], Y + CRACKS[i][j][1], 1, 1);
    if (tw === 0 && n < 3) { g.fillStyle = L[1]; g.fillRect(X + 3, Y - 2, 1, 1); g.fillRect(X + 3, Y + 8, 1, 1); g.fillRect(X - 2, Y + 3, 1, 1); g.fillRect(X + 8, Y + 3, 1, 1); }
  }
  function orbit(e, ch, now) { var a = now * 1.9 + e.id * 1.3, r = ch && ch.tall ? 20 : 14; return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.6, front: Math.sin(a) >= 0 }; }
  function under(g, e, v, now, x, y, ch) {
    var q = rowOf(e.id), o, s, k;
    if (ch && ch.ruyi) { k = (now * 0.8 + e.id * 0.37) % 1; if (v.moving || k < 0.75) ripple(g, x, y + 5, 7 + k * (v.moving ? 15 : 9), 1 + Math.floor(k * 3), e.id); }      // 飄著走：腳下一圈很淡的水紋
    if (q && q[3] > 0) {                                   // 別人給的高山流水：腳下兩圈淡淡的水紋，快結束時斷斷續續
      if (q[3] > 3 || Math.floor(now * 4) & 1) { k = (now * 0.55) % 1; ripple(g, x, y + 4, 8 + k * 15, 1 + Math.floor(k * 3), e.id); k = (k + 0.5) % 1; ripple(g, x, y + 4, 8 + k * 15, 1 + Math.floor(k * 3), e.id + 3); }
    }
    if (q && q[1] > 0) { o = orbit(e, ch, now); if (!o.front) ball(g, x + o.x, y + o.y - 3, q[1] / Math.max(1, q[2]), now); }
    s = e.me && Net().me ? Net().me.yst : null; v.ryStr = s ? s.filter(function (t) { return t > 0; }).length : v.ryStrT > now ? 1 : 0;
  }
  function over(g, e, v, now, x, y, ch, pose, dir) {
    var q = rowOf(e.id), o, i, j, a, w, n = ch && ch.ruyi ? v.ryStr || 0 : 0;
    // 斷掉的琴弦：一頭連在背後，另一頭捲起來、跟著飄（有幾個正面狀態就有幾條；別人看到的是一條）
    for (i = 0; i < n; i++) {
      a = dir * Math.PI / 4 + Math.PI + (i - (n - 1) / 2) * 0.5;
      for (j = 0; j < 20; j++) { w = Math.sin(now * 3.4 + i * 1.7 - j * 0.42) * (j * 0.17); g.fillStyle = j > 15 ? L[2] : j % 7 === 6 ? L[1] : L[0]; px(g, x + Math.cos(a) * (5 + j) - Math.sin(a) * w, y + Math.sin(a) * (5 + j) + Math.cos(a) * w); }
    }
    // 高山流水：幾滴水光繞著身體往上升
    if (q && q[3] > 0) for (i = 0; i < 5; i++) { a = (now * 0.7 + i * 0.2) % 1; w = i * 2.4 + now * 1.3; g.fillStyle = L[Math.min(3, Math.floor(a * 4))]; px(g, x + Math.cos(w) * 11, y + 8 - a * 26, a < 0.4 ? 2 : 1); }
    a = now - (v.ryWave === undefined ? -9 : v.ryWave); if (a >= 0 && a < 0.5) { ripple(g, x, y + 2, 9 + a * 44, Math.floor(a / 0.125), e.id); if (a > 0.1) ripple(g, x, y + 2, 5 + a * 36, 1 + Math.floor(a / 0.2), e.id + 1); }
    if (q && q[1] > 0) { o = orbit(e, ch, now); if (o.front) ball(g, x + o.x, y + o.y - 3, q[1] / Math.max(1, q[2]), now); }
  }

  // ---------------------------------------------------------------- 一次性的東西
  function bit(x, y, vx, vy, dur, o) { if (bits.length >= (low() ? MAX / 2 : MAX) || !seen(x, y, 40)) return; var b = { x: x, y: y, vx: vx, vy: vy, t: 0, dur: dur, s: 1, g: 0, drag: 2.4 }, i; for (i in o) b[i] = o[i]; if (b.wait) b.t = -b.wait; bits.push(b); }
  function burst(x, y, n, sp, dur, o) { if (low()) n = Math.ceil(n / 2); for (var i = 0; i < n; i++) { var a = rnd(0, TAU), s = sp * rnd(0.3, 1); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, dur * rnd(0.6, 1), o); } }
  function shot(k, x, y, dur, o) { if (shots.length > 40) shots.shift(); var s = { k: k, x: x, y: y, t: 0, dur: dur, seed: Math.random() * 999 | 0 }, i; for (i in o) s[i] = o[i]; shots.push(s); return s; }
  // 一道流光：從 (x, y) 弧線飛到某個人身上（他在走就跟著他）；to 沒有 = 往上散掉
  function tail(x, y, id, wait, dur, bend, end, own) { if (tails.length < 60) tails.push({ x: x, y: y, id: id, own: own, t: -wait, dur: dur, bend: bend, end: end, tx: x, ty: y - 60, pts: [] }); }
  var DRAW = {
    // 寶珠發動：一圈光從掌心往外盪，中間七道短弦
    call: function (g, s, f) { var i, a; ripple(g, s.x, s.y, 10 + f * 11, f, s.seed); ripple(g, s.x, s.y, 5 + f * 8, f, s.seed + 2); g.fillStyle = L[Math.min(3, f)]; for (i = 0; i < 7; i++) { a = i / 7 * TAU + 0.3; for (var d = 8 + f * 7; d < 13 + f * 9; d += f > 1 ? 2 : 1) px(g, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.8); } },
    // 得到寶珠：光從四周往身上收，收成一顆
    gather: function (g, s, f) { var i, a, d = 22 - f * 6; for (i = 0; i < 9; i++) { a = i / 9 * TAU + s.seed + f * 0.4; g.fillStyle = L[Math.max(0, 2 - f)]; px(g, s.x + Math.cos(a) * d, s.y + Math.sin(a) * d * 0.8, f < 2 ? 1 : 2); px(g, s.x + Math.cos(a) * (d + 3), s.y + Math.sin(a) * (d + 3) * 0.8); } if (f === 3) { g.fillStyle = L[0]; g.fillRect(s.x - 6, s.y, 13, 1); g.fillRect(s.x, s.y - 6, 1, 13); } },
    // 高山流水落下來：三圈水紋往外，中間一道直直的光
    bless: function (g, s, f) { var i, h = 40 - f * 9; ripple(g, s.x, s.y + 4, 8 + f * 12, f, s.seed); ripple(g, s.x, s.y + 4, 4 + f * 9, f, s.seed + 2); if (f < 3) { g.fillStyle = L[f]; for (i = 0; i < h; i++) if (f < 1 || (i + f) % (f + 1) === 0) px(g, s.x - (i % 9 === 4 ? 1 : 0), s.y + 4 - i, f === 0 ? 2 : 1); } },
    // 肝腸寸斷的最後：一大片靜水往外盪開（八格，越外越稀）
    sea: function (g, s, f0, k) { var f = Math.floor(k * 8), i; for (i = 0; i < 4; i++) { var r = 14 + f * 12 - i * 15; if (r > 4) ripple(g, s.x, s.y, r, Math.min(3, (f >> 1) + (i >> 1)), s.seed + i * 3); } },
    // 寶珠碎掉：六片往外飛的碎片（每一格重新擺）
    shatter: function (g, s, f) { for (var i = 0; i < 6; i++) { var a = i / 6 * TAU + s.seed, d = 3 + f * 5, x = Math.round(s.x + Math.cos(a) * d), y = Math.round(s.y + Math.sin(a) * d); g.fillStyle = L[Math.min(3, f)]; g.fillRect(x, y, f < 2 ? 2 : 1, i & 1 && f < 2 ? 1 : 2); } if (f === 0) { g.fillStyle = L[0]; g.fillRect(s.x - 5, s.y, 11, 1); g.fillRect(s.x, s.y - 5, 1, 11); } },
    // 反彈：一道繃直的弦彈回去打在攻擊者身上
    back: function (g, s, f) { var n = Math.round(Math.hypot(s.x1 - s.x, s.y1 - s.y)), i, k, w; for (i = 0; i <= n; i++) { k = i / n; if (f > 1 && (i + s.seed) % f) continue; w = Math.sin(k * Math.PI * 3) * (f === 0 ? 0 : 4 - f); g.fillStyle = L[Math.min(3, f)]; px(g, s.x + (s.x1 - s.x) * k - (s.y1 - s.y) / n * w, s.y + (s.y1 - s.y) * k + (s.x1 - s.x) / n * w); } if (f < 2) { g.fillStyle = L[0]; g.fillRect(s.x1 - 3 + f, s.y1, 7 - f * 2, 1); g.fillRect(s.x1, s.y1 - 3 + f, 1, 7 - f * 2); } },
    // 斷弦：一條橫過身體的弦，從中間斷開、兩頭往回捲
    snap: function (g, s, f) { var i, k; for (i = -26; i <= 26; i++) { k = Math.abs(i); if (k < f * 6) continue; g.fillStyle = k < f * 6 + 4 ? L[0] : L[1 + (f > 2 ? 1 : 0)]; px(g, s.x + i * 0.9, s.y - i * 0.35 - (k < f * 6 + 9 && f ? (f * 6 + 9 - k) * 0.6 : 0)); } }
  };
  function drawTop(g, cam, now, ents) {
    var i, j, s, m, k, q, a, d, f; g.globalAlpha = 1;
    for (i = 0; i < rends.length; i++) drawRend(g, rends[i]);
    for (i = 0; i < shots.length; i++) { s = shots[i]; if (s.t < 0 || !DRAW[s.k] || !seen(s.x, s.y, 80)) continue; DRAW[s.k](g, s, Math.min(3, Math.floor(s.t / s.dur * 4)), Math.min(0.999, s.t / s.dur)); }
    for (i = 0; i < tails.length; i++) {
      s = tails[i]; if (s.t < 0) continue; for (j = 0; ents && j < ents.length; j++) if (ents[j].id === s.id) { s.tx = ents[j].x; s.ty = ents[j].y; }
      for (j = 0; j < 14; j++) { k = Math.min(1, s.t / s.dur) - j * 0.022; if (k < 0) break; k = k * k * (3 - 2 * k); a = Math.sin(k * Math.PI) * s.bend; d = Math.hypot(s.tx - s.x, s.ty - s.y) || 1; g.fillStyle = L[Math.min(3, j >> 2)]; px(g, s.x + (s.tx - s.x) * k - (s.ty - s.y) / d * a, s.y + (s.ty - s.y) * k + (s.tx - s.x) / d * a, j < 4 ? 2 : 1); }
    }
    for (i = 0; i < bits.length; i++) { m = bits[i]; if (m.t < 0) continue; f = m.t / m.dur; g.fillStyle = L[Math.min(3, Math.floor(f * 4))]; px(g, m.x, m.y, f < 0.5 ? m.s : 1); }
  }
  /*
   * 肝腸寸斷：身體從胸口裂開（角色圖的 SEVER 六格），七根橫過身體的白弦一根接一根崩斷，每斷一根就化成一道流光飛向一個隊友。
   * r = { x, y, dir, ch, t, cut 斷了幾根, to 隊友的編號 }
   */
  var R_LEN = 1.05, R_AT = [0.16, 0.3, 0.42, 0.52, 0.61, 0.69, 0.76];
  function stringY(i) { return (i - 3) * 5; }
  function drawRend(g, r) {
    var n, i, j, f, y, k, sag; if (r.t > R_LEN || !seen(r.x, r.y, 60)) return;
    if (r.ch && MD && r.t < 0.96) { n = r.ch.cell; f = r.t < 0.16 ? 0 : r.t < 0.34 ? 1 : r.t < 0.52 ? 2 : r.t < 0.7 ? 3 : r.t < 0.84 ? 4 : 5; g.drawImage(r.ch.sheet, (MD.POSE.SEVER + f) * n, r.dir * n, n, n, r.x - r.ch.ax, r.y - r.ch.ay, n, n); }
    for (i = 0; i < 7; i++) {
      y = r.y + stringY(i); k = r.t - R_AT[i];
      if (k < 0) { sag = Math.sin(r.t * 90 + i) * Math.min(1.6, r.t * 3); for (j = -27; j <= 27; j++) { g.fillStyle = Math.abs(j) > 22 ? L[2] : L[0]; px(g, r.x + j, y + Math.sin((j + 27) / 54 * Math.PI) * sag); } }
      else if (k < 0.22) { f = Math.floor(k / 0.055); for (j = 6 + f * 5; j <= 27; j++) { g.fillStyle = L[1 + (f >> 1)]; sag = Math.max(0, 14 + f * 5 - j) * 0.5; px(g, r.x + j, y - sag); px(g, r.x - j, y - sag); } }
    }
  }
  function update(dt, now, ents) {
    var i, j, m, r, e, q, seenIds, id, h; if (!(dt > 0)) return;
    for (i = bits.length - 1; i >= 0; i--) { m = bits[i]; m.t += dt; if (m.t >= m.dur) { bits.splice(i, 1); continue; } if (m.t < 0) continue; m.x += m.vx * dt; m.y += m.vy * dt; m.vx *= Math.exp(-m.drag * dt); m.vy = m.vy * Math.exp(-m.drag * dt) + m.g * dt; }
    for (i = shots.length - 1; i >= 0; i--) { shots[i].t += dt; if (shots[i].t >= shots[i].dur) shots.splice(i, 1); }
    for (i = tails.length - 1; i >= 0; i--) { m = tails[i]; m.t += dt; if (m.t >= m.dur + 0.1) { tails.splice(i, 1); if (m.end) { burst(m.tx, m.ty, 8, 50, 0.5, {}); shot('bless', Math.round(m.tx), Math.round(m.ty), 0.5); if (!m.own || now - m.own.b > 0.1) { if (m.own) m.own.b = now; play('rybless', m.tx, m.ty, undefined, 0.7); } } } }
    for (i = rends.length - 1; i >= 0; i--) {
      r = rends[i]; r.t += dt;
      while (r.cut < 7 && r.t >= R_AT[r.cut]) { var y = r.y + stringY(r.cut), to = r.to.length ? r.to[r.cut % r.to.length] : 0; burst(r.x, y, 4, 70, 0.4, {}); play('rystring', r.x, r.y, r.cut, r.me ? 1 : 0.85); tail(r.x, y, to, 0.02, 0.55 + r.cut * 0.03, (r.cut % 2 ? 1 : -1) * (14 + r.cut * 4), !!to, r); left('strands', r.x, y, 20, 0.12, 0.9, { n: 4 }); if (r.me && FX().shake) FX().shake(1.2 + r.cut * 0.25, 0.12); r.cut++; }
      if (!r.gone && r.t >= 0.86) { r.gone = true; burst(r.x, r.y, 34, 90, 1.1, { g: -26 }); shot('sea', r.x, r.y, 0.9); left('strands', r.x, r.y, 34, 0.3, 2.2, { n: 22 }); left('burst', r.x, r.y, 26, 0.25, 1.6); if (FX().shake) FX().shake(r.me ? 5 : 3, 0.3); }
      if (r.t > R_LEN + 0.4) rends.splice(i, 1);
    }
    // 寶珠碎了：上一刻還有、這一刻沒有了，而且人還站著（倒下、走出視野的不算）
    for (i = 0; ents && i < ents.length; i++) {
      e = ents[i]; q = rowOf(e.id); h = had[e.id];
      if (h && !(q && q[1] > 0) && e.alive && now - h.t < 0.25) { shot('shatter', Math.round(e.x + h.ox), Math.round(e.y + h.oy), 0.28); burst(e.x + h.ox, e.y + h.oy, 10, 90, 0.5, { g: 90 }); left('burst', e.x + h.ox, e.y + h.oy, 10, 0.2, 0.9); play('rybreak', e.x, e.y, undefined, e.me ? 1 : 0.7); if (e.me && PA.HUD) PA.HUD.toast('如意寶珠碎了', L[2]); }
      if (q && q[1] > 0 && e.alive && (!h || q[1] > h.n + 5)) shot('gather', Math.round(e.x), Math.round(e.y), 0.36);      // 剛拿到，或補滿
      if (q && q[1] > 0 && e.alive) { var o = orbit(e, PA.Sprites.char(0, e.ch), now); had[e.id] = { t: now, ox: o.x, oy: o.y - 3, n: q[1] }; } else delete had[e.id];
    }
  }

  // ---------------------------------------------------------------- 倒下：往後一仰，輪廓一塊一塊散成光點往上飄，最後什麼都不剩（沒有屍體，也不留血）
  function corpse(g, c, now, ch) {
    if (!MD || !ch || !ch.ruyi) return false;
    var a = now - c.t, dir = c.face === undefined ? ((Math.round((c.ang + Math.PI) / (Math.PI / 4)) % 8) + 8) % 8 : c.face, n = ch.cell, x = Math.round(c.x), y = Math.round(c.y), f, i;
    if (c.ryRend === undefined) c.ryRend = rends.some(function (r) { return Math.abs(r.x - c.x) < 4 && Math.abs(r.y - c.y) < 4 && r.t < 0.4; }); if (c.ryRend) return true;      // 肝腸寸斷：演出自己畫
    if (a < 0.75) { f = a < 0.12 ? 0 : a < 0.26 ? 1 : a < 0.42 ? 2 : a < 0.58 ? 3 : 4; g.drawImage(ch.sheet, (MD.POSE.FALL + f) * n, dir * n, n, n, x - ch.ax, y - ch.ay, n, n); }
    for (i = 0; i < 34; i++) {                             // 光點：各自的時間、各自往上飄，越遠越藍，一顆一顆滅掉
      var s = 0.18 + hash(i, 3) * 0.5, life = 0.7 + hash(i, 5) * 1.1, k = (a - s) / life; if (k < 0 || k >= 1) continue;
      var r = 3 + hash(i, 7) * 12, an = hash(i, 9) * 6.2832; g.fillStyle = L[Math.min(3, Math.floor(k * 4))];
      px(g, x + Math.round(Math.cos(an) * r + Math.sin(a * 3 + i) * 2), y + Math.round(Math.sin(an) * r * 0.8 - k * (14 + hash(i, 11) * 20)), k < 0.35 && i % 3 === 0 ? 2 : 1);
    }
    return true;
  }

  // ---------------------------------------------------------------- 事件。ctx = { me, quiet, V, entOf, nameOf, HUD }
  function onSkill(e, ph, ck, t, ctx) {
    var id = e[1], me = id === ctx.me, v = ctx.V(id), p = ctx.entOf(id), H = ctx.HUD, q = ctx.quiet, x, y;
    if (ph === 0) { if (me) H.toast(ck.name + (e[3] === 2 ? '：沒有活著的隊友' : '：生命要在 ' + Math.round(ck.need * 100) + '% 以上'), '#c9c6d2'); return true; }
    if (ph !== 1) return true; x = e[6]; y = e[7];
    if (ck.kind === 'pearl') {
      v.ryPearl = t; if (me) H.toast(ck.name + '：' + e[3] + ' 個人得到了寶珠', L[1]); if (q) return true;
      shot('call', x, y, 0.5); left('strands', x, y, 24, 0.4, 1, { n: 7 }); play('rypearl', x, y, undefined, me ? 1 : 0.8);
      var l = Net().roster || {}, i, m = p ? teamOf(id) : -1; for (i in l) { i = +i; if (i !== id && teamOf(i) === m && m >= 0) tail(x, y, i, 0.12, 0.5, rnd(-24, 24), false); }
      return true;
    }
    if (q) return true;
    var ids = []; (Net().ryu || NONE).forEach(function (r) { if (r[3] > 0) ids.push(r[0]); });
    if (!ids.length) { var ro = Net().roster || {}, k, tm = teamOf(id); for (k in ro) if (+k !== id && tm >= 0 && teamOf(+k) === tm) ids.push(+k); }
    rends.push({ x: x, y: y, dir: p ? ((Math.round(p.aim / (Math.PI / 4)) % 8) + 8) % 8 : 2, ch: PA.Sprites.char(0, C.get('ruyi').idx), t: 0, cut: 0, b: -9, to: ids, me: me }); play('ryrend', x, y, undefined, 1);
    if (!me) { var s = H && e[3] && teamOf(id) >= 0 && teamOf(id) === teamOf(ctx.me); if (s) H.toast(ctx.nameOf(id) + ' 把高山流水留給了你們：20 秒內不受任何控制', L[1], 'kill'); }
    return true;
  }
  function teamOf(id) { var N = Net(), r = N.roster ? N.roster[id] : null; return !r || r.npc ? -1 : N.mode && N.mode.coop ? 0 : N.mode && N.mode.teams && r.team !== undefined ? r.team : -1; }
  function onEvent(e, t, ctx) {
    var v = ctx.V(e[1]), p = ctx.entOf(e[1]), me = e[1] === ctx.me, a;
    if (e[0] === 'Yim') { v.ryWave = t; if (!ctx.quiet && p) play('rywave', p.x, p.y, undefined, me ? 0.8 : 0.5); return; }
    if (e[0] === 'Yst') {
      v.rySnap = t; v.ryStrT = t + 12; if (me) ctx.HUD.toastNext ? ctx.HUD.toastNext('斷弦：' + NAMES[e[2]] + '（12 秒）', L[2]) : ctx.HUD.toast('斷弦：' + NAMES[e[2]] + '（12 秒）', L[2]);
      if (!ctx.quiet && p) { shot('snap', Math.round(p.x), Math.round(p.y), 0.34); left('strands', p.x, p.y, 22, 0.28, 1, { n: 6 }); burst(p.x, p.y, 8, 70, 0.5, {}); play('rysnap', p.x, p.y, undefined, me ? 1 : 0.7); } return;
    }
    if (e[0] === 'Yrf' && !ctx.quiet) { a = ctx.entOf(e[2]); if (a) { shot('back', e[4], e[5], 0.24, { x1: Math.round(a.x), y1: Math.round(a.y) }); burst(a.x, a.y, 5, 70, 0.3, {}); } play('ryback', e[4], e[5], undefined, me || e[2] === ctx.me ? 0.9 : 0.5); }
  }
  function onThrow(v, t) { v.ryThrow = t; }
  // 挨打：飛出來的是白色的光屑，不是血
  function onHurt(x, y, dir, dmg) { var n = Math.min(16, 3 + Math.round(dmg / 5)), i, a, s; if (low()) n = Math.ceil(n / 2); for (i = 0; i < n; i++) { a = dir + rnd(-0.8, 0.8); s = rnd(30, 130); bit(x, y, Math.cos(a) * s, Math.sin(a) * s, rnd(0.25, 0.55), { s: i % 3 ? 1 : 2 }); } }

  // ---------------------------------------------------------------- HUD：{ jade, max, serene 還剩幾秒, boons [還剩幾秒 × 5], team [[名字, 寶珠, 上限, 高山流水, 是不是自己] …] 或 null }
  function hudOf(mm) {
    var N = Net(), l = N.ryu || NONE, mine = rowOf(N.myId), c = N.char, my = teamOf(N.myId), team = [], any = isRuyi(c), i, r, id;
    if (my >= 0) { for (id in N.roster) { id = +id; if (teamOf(id) !== my || N.roster[id].summon || (C.at(N.roster[id].ch || 0) || {}).summon) continue; r = rowOf(id); if (r && (r[1] > 0 || r[3] > 0)) any = true; team.push([id === N.myId ? '你' : N.roster[id].name, r ? r[1] : 0, r ? r[2] : 0, r ? r[3] : 0, id === N.myId]); } }
    return { jade: mine ? mine[1] : 0, max: mine ? mine[2] : 0, serene: mine && mine[3] > 0 ? mine[3] : 0, boons: mm && mm.yst ? mm.yst : null, team: any && team.length ? team.sort(function (a, b) { return b[4] - a[4]; }) : null };
  }
  function reset() { bits.length = 0; shots.length = 0; tails.length = 0; rends.length = 0; had = {}; }

  function guard(name, fn, dflt, draws) { return function (g) { if (draws && g && g.save) g.save(); try { return fn.apply(null, arguments); } catch (err) { if (!errSeen[name]) { errSeen[name] = String(err && err.stack || err); if (window.console) console.error('[如意] ' + name + '：', err); } return dflt; } finally { if (draws && g && g.restore) g.restore(); } }; }
  PA.Qin = {
    NAMES: NAMES, isMine: isMine, isRuyi: isRuyi, lift: lift, rowOf: rowOf, reset: reset, errors: errSeen, counts: function () { return { bits: bits.length, shots: shots.length, tails: tails.length, rends: rends.length }; },
    pose: guard('pose', pose, -1), marked: guard('marked', marked, false), under: guard('under', under, undefined, true), over: guard('over', over, undefined, true), drawTop: guard('drawTop', drawTop, undefined, true), update: guard('update', update),
    corpse: guard('corpse', corpse, false, true), onSkill: guard('onSkill', onSkill, true), onEvent: guard('onEvent', onEvent), onThrow: guard('onThrow', onThrow), onHurt: guard('onHurt', onHurt), hudOf: guard('hudOf', hudOf, null)
  };
})();
