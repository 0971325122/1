'use strict';
/*
 * 不是小圓的受擊形狀（站立圖試做，2026-12）：角色資料的 stats.body = { r, from, to, half, flatR, walk }。
 *   站著：一根直立的膠囊——中線從玩家位置往上 from ~ to，半徑 r（人物畫成站著的樣子，頭和身體都打得到）。
 *   躺著（被壓制、被撲倒）：一根橫的膠囊——中線左右各 half，半徑 flatR。
 *   walk：走路撞牆的半徑（其他人是 PLAYER_R）；放在 eq.r，伺服器和瀏覽器的移動預測都照它。
 * from = to = 0、half = 0 就是一個大圓（V0.48.1 歌利亞）：爆炸、範圍、直線也都照這個圓算，不像 stats.hitR 只管子彈和近戰。
 * 沒有 body 的角色：這裡的函式直接回傳他本來的位置，判定和以前完全一樣。
 *
 * 用法：判定「打不打得到 q」時，先用 closest 這一類拿到要拿來算距離的點，後面照舊加 PLAYER_R（或 hitROf）。
 *   closest(q, x, y, at)                  離 (x, y) 最近的地方（圓形範圍）；at = 延遲補償回溯的位置
 *   distTo(q, x, y)                       (x, y) 到那個點多遠
 *   nearArc(q, x, y, 方向, 半角, 多遠, at)  扇形：碰得到的地方裡，最接近正前方的那一點
 *   nearLine(q, x, y, ux, uy, 長度, at)    直線：離那一段最近的地方
 *   sweep(q, 半徑, segT, at)               子彈這一類：segT(圓心 x, 圓心 y, 半徑) 沿著中線逐點問，回傳最早打到的位置（-1 = 沒打到）
 *   losTo(x, y, q, at)                    中間有沒有被牆擋住：看得到腳、腰、頭其中一處就算看得到
 * 皮行者穿著有 body 的人的皮：形狀和走路的半徑都照那張皮。
 * car: true（V0.64，車輛）：中線改成沿著「車頭方向」（玩家的 ch）前後各 half，半徑 r——一個長條，車身轉了形狀跟著轉。
 */
const CFG = require('../shared/config');
const PR = CFG.PLAYER_R, STEPS = 10;

function install(Room, T) {
  const P = Room.prototype, { angDiff } = T;

  P.bodyOf = function (q) { return q.wr ? q.wr.skin.body : q.chr.stats.body; };
  P.walkR = function (p) { return p.wr ? (p.wr.skin.body ? p.wr.skin.body.walk : PR) : p.eq.r || PR; };
  // 移動用的 eq：平常就是 p.eq；穿著皮的時候半徑照皮
  P.stepEq = function (p) { const r = this.walkR(p); return r === (p.eq.r || PR) ? p.eq : Object.assign({}, p.eq, { r }); };

  // 中線的兩端和半徑
  function spine(room, q, b, at) {
    const o = at || q;
    if (b.car) { const h = q.wr ? 0 : q.ch || 0, c = Math.cos(h) * b.half, s = Math.sin(h) * b.half; return { x0: o.x - c, y0: o.y - s, x1: o.x + c, y1: o.y + s, r: b.r }; }      // V0.64：車輛——沿著車頭方向的長條
    if (q.grabbedBy || room.time < q.topUntil) return { x0: o.x - b.half, y0: o.y - 2, x1: o.x + b.half, y1: o.y - 2, r: b.flatR };
    return { x0: o.x, y0: o.y - b.from, x1: o.x, y1: o.y - b.to, r: b.r };
  }
  // 往 (x, y) 靠近「半徑 - PLAYER_R」：呼叫的地方會再加 PLAYER_R，剛好就是膠囊的表面
  function lean(px, py, x, y, r) {
    const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), k = r - PR;
    return d <= k ? { x, y } : { x: px + dx / d * k, y: py + dy / d * k };
  }
  P.closest = function (q, x, y, at) {
    const b = this.bodyOf(q); if (!b) return at || q;
    const s = spine(this, q, b, at), dx = s.x1 - s.x0, dy = s.y1 - s.y0, t = Math.max(0, Math.min(1, ((x - s.x0) * dx + (y - s.y0) * dy) / (dx * dx + dy * dy || 1)));
    return lean(s.x0 + dx * t, s.y0 + dy * t, x, y, s.r);
  };
  P.distTo = function (q, x, y) { const o = this.closest(q, x, y); return Math.hypot(o.x - x, o.y - y); };
  P.nearArc = function (q, x, y, ang, half, reach, at) {
    const b = this.bodyOf(q); if (!b) return at || q;
    const s = spine(this, q, b, at);
    let best = this.closest(q, x, y, at), ba = 1e9;
    if (Math.hypot(best.x - x, best.y - y) <= PR) return best;                          // 貼在身上：不用看方向
    for (let i = 0; i <= STEPS; i++) {
      const o = lean(s.x0 + (s.x1 - s.x0) * i / STEPS, s.y0 + (s.y1 - s.y0) * i / STEPS, x, y, s.r);
      if (Math.hypot(o.x - x, o.y - y) > reach) continue;
      const a = Math.abs(angDiff(Math.atan2(o.y - y, o.x - x), ang));
      if (a < ba) { ba = a; best = o; }
    }
    return best;
  };
  P.nearLine = function (q, x, y, ux, uy, len, at) {
    const b = this.bodyOf(q); if (!b) return at || q;
    const s = spine(this, q, b, at);
    let best = null, bd = 1e9;
    for (let i = 0; i <= STEPS; i++) {
      const px = s.x0 + (s.x1 - s.x0) * i / STEPS, py = s.y0 + (s.y1 - s.y0) * i / STEPS, a = Math.max(0, Math.min(len, (px - x) * ux + (py - y) * uy));
      const o = lean(px, py, x + ux * a, y + uy * a, s.r), d = Math.hypot(o.x - x - ux * a, o.y - y - uy * a);
      if (d < bd - 0.01) { bd = d; best = o; }
    }
    return best;
  };
  P.sweep = function (q, r, segT, at) {
    const o = at || q, b = this.bodyOf(q); if (!b) return segT(o.x, o.y, r);
    const s = spine(this, q, b, at), R = s.r + r - CFG.HIT_R;
    let t = -1;
    for (let i = 0; i <= STEPS; i++) {
      const k = segT(s.x0 + (s.x1 - s.x0) * i / STEPS, s.y0 + (s.y1 - s.y0) * i / STEPS, R);
      if (k >= 0 && (t < 0 || k < t)) t = k;
    }
    return t;
  };
  P.losTo = function (x, y, q, at) {
    const o = at || q, map = this.map;
    if (map.lineOfSight(x, y, o.x, o.y)) return true;
    const b = this.bodyOf(q); if (!b) return false;
    const s = spine(this, q, b, at);
    return map.lineOfSight(x, y, s.x1, s.y1) || map.lineOfSight(x, y, (s.x0 + s.x1) / 2, (s.y0 + s.y1) / 2);
  };
}

module.exports = { install };
