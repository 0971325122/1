'use strict';
/*
 * PIXEL ARENA V0.63 - 角色「林德蠕龍」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料、武器資料的欄位」，不看角色 id；數字全部在 shared/characters.js（wyrm、dragonkin、dragonscale）和 shared/weapons.js（breath、連段的 back）。
 * 這個檔案是 server/room.js 的延伸：install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.63」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.lw     長長的身體（角色的 wyrm 才有）{ pts 頭走過的路（[0] 永遠是頭現在的位置，往後是越早的）, seg [x1, y1, x2, y2, …] 每一節的位置（第 1 節最靠近頭）, hx, hy 上一刻頭的位置 }
 *   p.dsc    龍鱗還剩幾點（角色的 dragonscale 才有；沒有的人是 0）；p.dscHurt 上一次受傷的時間
 *   p.lwNote 上一次顯示「免疫」的時間
 *   別人身上的：
 *   p.vnm    中毒 { a, sid 誰的毒, until, next, dps, tick, acc }：同一時間只有一筆，再中一次重新計時
 *   p.vps    這一刻踩在敵人的毒液上、緩速幾成（每個 tick 重算）
 *   p.lwSq   正在往誰的身體上擠 { id, t 擠了幾秒, last }；p.lwOver 翻過誰的身體 { id, until }：這段時間那一隻擋不住他
 *   房間：this.pools 地上的毒液 [{ id, o, osid, ox, oy 噴的人當時的位置, x, y 扇形的中間, dir, range, half, until, slow }]
 *
 * ── 身體 ────────────────────────────────────────────────────
 *   身體照著頭走過的路跟上來：每個 tick 所有位移都算完之後（wyrmAfter），把頭的新位置接到路的最前面，每一節放在沿著路往回 gap × 第幾節的地方。
 *   頭只走得到沒有牆的地方，所以身體不會穿牆；被擊退、被拉走也是一樣的路。一個 tick 移動超過 JUMP、或中間隔著牆（瞬移、換樓層、被抓著越過牆、重生）：
 *   身體在新的位置重新鋪開——從頭的背後開始沿著走得通的地方往後排，碰到牆就轉彎，四面都走不通就疊在原地。
 *   受擊：頭是 stats.hitR 的圓，每一節是 wyrm.r 的圓；判定的函式（closest、nearArc、nearLine、sweep、losTo，server/body.js）對有身體的人會把每一節都算進去，
 *   所以每一節都打得到、同一次攻擊只算一次（一次攻擊對一個人只結算一次）、子彈打在身體上就是打中他。隊友的攻擊本來就不會找上他，直接穿過。
 *   擋路：每個 tick 的最後把踩進身體的敵人推出去（推完再讓牆把他推回來，不會被擠進牆裡）。正在位移的人（衝刺、飛行、滯空、被抓著、撲擊、施放中的位移招式）、
 *   穿牆的角色、Boss 不擋。敵人按著方向鍵往身體裡擠，累計 squeeze 秒（中間停 0.4 秒就重算）就翻過去：over 秒內這一隻的身體擋不住他，還壓在身體上的時候會一直延長。
 *   分樓層的地圖（東京）：頭或任何一節進了電車的軌道就算被撞；離塔邊 edge px 以內就會滑下去（別人要到邊緣外面才掉）。
 *
 * ── 類龍種（角色的 dragonkin）────────────────────────────────
 *   免疫負面狀態：shared/status.js 的 BAD 每個 tick 清兩次（輪到他之前、所有位移算完之後），所以沒有一刻會生效；層數類的（KEEP：蝴蝶、咒印、快感、釘的標記、釘）照樣留在身上。
 *   會送事件的那幾種（混亂、變暗、凋零、震懾、流血、魅惑、逃跑、緩速、點燃）在入口就擋掉，不會閃一下特效。傷害帶的暈眩、硬直直接拿掉；擊退、拉扯、抓取照舊。
 *   受到的所有傷害 × (1 − taken)；龍鱗還在時改成 × (1 − 龍鱗的 taken)。固定傷害也算；直接處決（o.slay）、真實傷害（o.raw：水晶燈）不算。
 * ── 龍鱗（角色的 dragonscale）───────────────────────────────
 *   特殊護甲 max 點：打折之後的傷害先扣它（比面具、護甲、護盾都早；固定傷害、無視護甲的也擋），扣完那一下多出來的部分改照沒有龍鱗的折扣重算。
 *   還在的時候移速再慢「基礎移速 × slow」。連續 regen 秒沒受傷（有扣到龍鱗、護甲或生命才算）就全部長回來。
 *
 * ── 毒液吐息（武器的 breath）─────────────────────────────────
 *   判定就是近戰的扇形（牆擋得住）。真的打到的人中毒：poisonTime 秒一共 poison 點固定傷害（不看護甲和盾、不暴擊、不算連擊），再中一次重新計時；噴的人離開房間就停。
 *   出手的那一刻在地上留下同一個扇形的毒液 pool 秒：站在裡面、而且和噴出來的位置之間沒有牆的敵人緩速 slow。完全免疫控制的人（誓約、荒魂放招、不受動搖、類龍種）不會中毒也不會被緩速。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['lws', 林德蠕龍, 龍鱗擋下多少, 龍鱗還剩多少, x, y]          打在龍鱗上
 *   ['lwb', 林德蠕龍, x, y]                                       龍鱗碎了、整片剝落
 *   ['lwg', 林德蠕龍]                                             龍鱗長回來
 *   ['lwi', 林德蠕龍]                                             有東西被免疫掉了（最快 1.5 秒一次）
 *   ['lwp', 林德蠕龍, x, y, 方向, 多遠, 幾度, 毒液留幾秒]        噴出毒液吐息
 *   ['lwv', 中毒的人, 幾秒, 誰的毒]
 *   ['lwo', 翻過去的人, 林德蠕龍]
 *   ['lwk', 皮行者, x, y, 1 = 殺了牠想剝皮（穿不起來；server/skinwalker.js 送的）／沒有 = 多看了地上的龍鱗一眼]
 *   ['lwx', 歌利亞, 林德蠕龍]                                     想擲出去——太長了
 * 快照：
 *   msg.wm  [[誰, 龍鱗還剩幾點, 龍鱗上限, x1, y1, …, x7, y7], …]    看得到的林德蠕龍和自己（沒有身體的只有前三個）
 *   msg.vp  [[編號, 噴的位置 x, y, 方向, 多遠, 半角（度）, 還剩幾秒, 一共幾秒, 1 = 自己這邊的], …]    看得到的毒液
 *   me.dr   龍鱗還要幾秒才長回來（自己有龍鱗、而且不是滿的才送）
 *   me.vn   [中毒還剩幾秒, 踩在毒液上的緩速（百分比）, 往身體上擠了幾秒, 要擠幾秒, 翻過去還剩幾秒]      有任何一項才送
 *
 * 測試指令（PA_TEST_HOOKS）：wyrm { sc: 龍鱗設成幾點, hurt: 幾秒前受的傷, lay: 1 重新鋪身體, venom: 幾秒, by: 誰的毒, pool: { x, y, dir, t }, over: 幾秒, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const STATUS = require('../shared/status.js');

const PR = CFG.PLAYER_R, DT = CFG.DT, IN = CFG.IN, VENOM_W = weaponConfig.venomW, D2R = Math.PI / 180;
const KEEP = { mth: 1, mk: 1, bls: 1, nmk: 1, xn: 1 };      // 層數類：照樣疊得上去（引爆的傷害照算，附帶的混亂、暈眩、關閉功能在別的地方擋）
const JUMP = 40;                // 一個 tick 移動超過這麼遠 = 瞬移，身體重新鋪開
const STEP = 3;                 // 鋪身體的時候一步多遠
const TURN = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.2, -2.2];      // 鋪身體碰到牆的時候依序試這幾個轉向
const NOTE_GAP = 1.5;           // 「免疫」最快幾秒顯示一次
const LAPSE = 0.4;              // 往身體上擠：中間停這麼久就重算

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, angDiff } = T;
  const who = (room, id, sid) => { const q = room.byId.get(id); return q && q.sid === sid && !q.gone ? q : null; };

  // ------------------------------------------------------------------ 身上的狀態
  P.wyrmInit = function (p) { Object.assign(p, { lw: null, dsc: 0, dscHurt: -1e9, lwNote: -1e9, vnm: null, vps: 0, lwSq: null, lwOver: null }); };
  // 別人加在身上的清掉（重生、離開、新的一局）
  P.wyrmClear = function (p) { p.vnm = null; p.vps = 0; p.lwSq = null; p.lwOver = null; };
  // 換了角色（equip）或重生（spawn）之後：身體重新鋪、龍鱗長滿
  P.wyrmSetup = function (p) {
    const W = p.chr.wyrm, S = p.chr.dragonscale;
    if (W && Number.isFinite(p.x) && Number.isFinite(p.y)) { this.anyWyrm = true; if (!p.lw || p.lw.seg.length !== W.segs * 2) p.lw = { pts: [], seg: new Array(W.segs * 2).fill(0), hx: p.x, hy: p.y }; lay(this, p); } else p.lw = null;
    p.dsc = S ? S.max : 0; p.dscHurt = -1e9;
  };
  // 離開房間、換地圖、新的一局（不給人）：地上的毒液收掉
  P.wyrmSweep = function (p) { this.pools = p ? this.pools.filter(z => z.o !== p.id) : []; };

  // ------------------------------------------------------------------ 身體：鋪開、跟上
  // 沿著路把每一節放好；路比身體長的部分丟掉
  function place(p) {
    const W = p.chr.wyrm, L = p.lw, pts = L.pts, seg = L.seg;
    let n = 0, acc = 0, px = pts[0].x, py = pts[0].y, k = 1;
    for (; k < pts.length && n < W.segs; k++) {
      let dx = pts[k].x - px, dy = pts[k].y - py, d = Math.hypot(dx, dy);
      while (n < W.segs && d > 0 && acc + d >= W.gap) {
        const t = (W.gap - acc) / d;
        px += dx * t; py += dy * t; seg[n * 2] = px; seg[n * 2 + 1] = py; n++;
        dx = pts[k].x - px; dy = pts[k].y - py; d = Math.hypot(dx, dy); acc = 0;
      }
      acc += d; px = pts[k].x; py = pts[k].y;
    }
    if (n >= W.segs) pts.length = Math.min(pts.length, k + 1);      // 尾巴後面的路不用了
    for (; n < W.segs; n++) { seg[n * 2] = px; seg[n * 2 + 1] = py; }      // 路還不夠長：剩下的疊在最後一點
  }
  // 從頭的背後開始，沿著走得通的地方往後排
  function lay(room, p) {
    const W = p.chr.wyrm, L = p.lw, map = room.map, pts = [{ x: p.x, y: p.y }], was = map.loose;
    let a = (p.aim || 0) + Math.PI, x = p.x, y = p.y, left = W.len + STEP;
    map.loose = false;                                   // 半空當成牆：身體不會鋪到塔外面
    while (left > 0) {
      let ok = false;
      for (const t of TURN) {
        const b = a + t, nx = x + Math.cos(b) * STEP, ny = y + Math.sin(b) * STEP;
        if (map.circleBlocked(nx, ny, PR - 1)) continue;
        a = b; x = nx; y = ny; ok = true; break;
      }
      if (!ok) break;
      pts.push({ x, y }); left -= STEP;
    }
    map.loose = was;
    L.pts = pts; L.hx = p.x; L.hy = p.y;
    place(p);
  }
  function track(room, p) {
    const L = p.lw, dx = p.x - L.hx, dy = p.y - L.hy, d2 = dx * dx + dy * dy;
    if (d2 < 0.01) return;
    if (d2 > JUMP * JUMP || blockedLine(room, L.hx, L.hy, p.x, p.y, d2)) { lay(room, p); return; }
    if (d2 >= 1) L.pts.unshift({ x: p.x, y: p.y }); else { L.pts[0].x = p.x; L.pts[0].y = p.y; }
    L.hx = p.x; L.hy = p.y;
    place(p);
  }
  // 頭這一步是不是跨過了牆（被抓著越過掩體、落在牆的另一邊）
  function blockedLine(room, x0, y0, x1, y1, d2) {
    if (d2 <= 100) return false;
    const map = room.map, was = map.loose; map.loose = true;      // 半空不算牆：被打出塔外的那一步身體照樣跟著
    const hit = map.circleBlocked((x0 + x1) / 2, (y0 + y1) / 2, 1);
    map.loose = was;
    return hit;
  }
  P.wyrmLay = function (p) { if (p.lw && p.chr.wyrm) lay(this, p); };

  // ------------------------------------------------------------------ 受擊形狀：把每一節算進去（包住 server/body.js 的那幾個）
  const closest = P.closest, nearArc = P.nearArc, nearLine = P.nearLine, sweep = P.sweep, losTo = P.losTo, hitROf = P.hitROf;
  const has = (q) => !!q.lw && !!q.chr.wyrm, bodyOn = (q) => has(q) && q.alive && !q.wr;      // 身體的紀錄和角色資料都要在（角色被換掉的那一刻紀錄可能還沒清）
  // 往 (x, y) 靠近「半徑 − PLAYER_R」：呼叫的地方會再加 PLAYER_R，剛好就是那一節的表面
  function lean(px, py, x, y, r) { const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), k = r - PR; return d <= k ? { x, y } : { x: px + dx / d * k, y: py + dy / d * k }; }
  P.closest = function (q, x, y, at) {
    const h = closest.call(this, q, x, y, at);
    if (!bodyOn(q)) return h;
    const s = q.lw.seg, R = q.chr.wyrm.r; let best = h, bd = Math.hypot(h.x - x, h.y - y);
    for (let i = 0; i < s.length; i += 2) { const o = lean(s[i], s[i + 1], x, y, R), d = Math.hypot(o.x - x, o.y - y); if (d < bd) { bd = d; best = o; } }
    return best;
  };
  P.nearArc = function (q, x, y, ang, half, reach, at) {
    const h = nearArc.call(this, q, x, y, ang, half, reach, at);
    if (!bodyOn(q)) return h;
    const s = q.lw.seg, R = q.chr.wyrm.r, hd = Math.hypot(h.x - x, h.y - y);
    if (hd <= PR) return h;
    let best = null, ba = 1e9, near = h, nd = hd;
    if (hd <= reach) { best = h; ba = Math.abs(angDiff(Math.atan2(h.y - y, h.x - x), ang)); }
    for (let i = 0; i < s.length; i += 2) {
      const o = lean(s[i], s[i + 1], x, y, R), d = Math.hypot(o.x - x, o.y - y);
      if (d <= PR) return o;                               // 貼在身上：不用看方向
      if (d < nd) { nd = d; near = o; }
      if (d > reach) continue;
      const a = Math.abs(angDiff(Math.atan2(o.y - y, o.x - x), ang));
      if (a < ba) { ba = a; best = o; }
    }
    return best || near;
  };
  P.nearLine = function (q, x, y, ux, uy, len, at) {
    const h = nearLine.call(this, q, x, y, ux, uy, len, at);
    if (!bodyOn(q)) return h;
    const s = q.lw.seg, R = q.chr.wyrm.r, off = (o) => { const a = Math.max(0, Math.min(len, (o.x - x) * ux + (o.y - y) * uy)); return Math.hypot(o.x - x - ux * a, o.y - y - uy * a); };
    let best = h, bd = off(h);
    for (let i = 0; i < s.length; i += 2) {
      const a = Math.max(0, Math.min(len, (s[i] - x) * ux + (s[i + 1] - y) * uy)), o = lean(s[i], s[i + 1], x + ux * a, y + uy * a, R), d = off(o);
      if (d < bd - 0.01) { bd = d; best = o; }
    }
    return best;
  };
  P.sweep = function (q, r, segT, at) {
    let t = sweep.call(this, q, r, segT, at);
    if (!bodyOn(q)) return t;
    const s = q.lw.seg, R = Math.max(1, r - hitROf.call(this, q) + q.chr.wyrm.r);
    for (let i = 0; i < s.length; i += 2) { const k = segT(s[i], s[i + 1], R); if (k >= 0 && (t < 0 || k < t)) t = k; }
    return t;
  };
  P.losTo = function (x, y, q, at) {
    if (losTo.call(this, x, y, q, at)) return true;
    if (!bodyOn(q)) return false;
    const s = q.lw.seg, map = this.map;
    for (let i = 0; i < s.length; i += 2) if (map.lineOfSight(x, y, s[i], s[i + 1])) return true;
    return false;
  };
  // 離 (x, y) 最近的那一節的中心（頭也算）：給特效、擊退方向用
  P.wyrmNear = function (q, x, y) {
    let bx = q.x, by = q.y, bd = Math.hypot(q.x - x, q.y - y);
    if (bodyOn(q)) { const s = q.lw.seg; for (let i = 0; i < s.length; i += 2) { const d = Math.hypot(s[i] - x, s[i + 1] - y); if (d < bd) { bd = d; bx = s[i]; by = s[i + 1]; } } }
    return { x: bx, y: by, d: bd };
  };

  // ------------------------------------------------------------------ 擋路
  const MOVE = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT;
  function carried(room, q) { return !!q.air || !!q.grabbedBy || !!q.pin || !!q.dash || !!q.fs || !!q.pn || !!q.seq || !!q.orb || !!q.fur || !!q.bh || !!q.tkr || !!q.xh || (q.eq && q.eq.phase) || room.aloft(q); }
  function block(room, w, now) {
    const W = w.chr.wyrm, s = w.lw.seg, map = room.map, far = W.len + W.r + 24;
    for (const q of room.players.values()) {
      if (q === w || !q.alive || q.gone || q.bo || room.ally(w, q)) continue;
      const hx = q.x - w.x, hy = q.y - w.y;
      if (hx * hx + hy * hy > far * far) continue;
      if (carried(room, q)) continue;
      const R = W.r + room.walkR(q), ov = q.lwOver && q.lwOver.id === w.id ? q.lwOver : null;
      let touched = false, nx = 0, ny = 0;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < s.length; i += 2) {
          const dx = q.x - s[i], dy = q.y - s[i + 1], d2 = dx * dx + dy * dy;
          if (d2 >= R * R) continue;
          touched = true;
          if (ov) continue;
          const d = Math.sqrt(d2), ux = d > 0.01 ? dx / d : Math.cos(q.id), uy = d > 0.01 ? dy / d : Math.sin(q.id);
          q.x += ux * (R - d); q.y += uy * (R - d); nx += ux; ny += uy;
        }
        if (ov || !touched) break;
      }
      if (ov) { if (touched) ov.until = Math.max(ov.until, now + 0.25); else if (now >= ov.until - EPS) q.lwOver = null; continue; }
      if (!touched) continue;
      const o = map.resolveCircle(q.x, q.y, room.walkR(q), { x: 0, y: 0 });      // 推完再讓牆把他推回來（夾在牆和身體中間就留在原地）
      q.x = o.x; q.y = o.y;
      if (room.tk) room.tkMark(q, w);                      // 被身體擠下去的算他的
      // 按著方向鍵往身體裡走才算「擠」
      const b = q.bits, mx = ((b & IN.RIGHT) ? 1 : 0) - ((b & IN.LEFT) ? 1 : 0), my = ((b & IN.DOWN) ? 1 : 0) - ((b & IN.UP) ? 1 : 0);
      if ((b & MOVE) && mx * nx + my * ny < -0.05 && now >= q.stunUntil) {
        const sq = q.lwSq && q.lwSq.id === w.id && now - q.lwSq.last <= LAPSE ? q.lwSq : (q.lwSq = { id: w.id, t: 0, last: now });
        sq.t += DT; sq.last = now;
        if (sq.t >= W.squeeze - EPS) { q.lwSq = null; q.lwOver = { id: w.id, until: now + W.over }; room.events.push(['lwo', q.id, w.id]); }
      }
    }
  }
  P.wyrmOver = function (q, w) { return !!q.lwOver && q.lwOver.id === w.id; };

  // ------------------------------------------------------------------ 類龍種：免疫負面狀態
  P.wyrmNote = function (p, now) { if (now < p.lwNote + NOTE_GAP - EPS) return; p.lwNote = now; this.events.push(['lwi', p.id]); };
  P.wyrmCalm = function (p, now) {
    let fresh = false;
    for (const d of STATUS.BAD) { if (KEEP[d.key]) continue; if (this.wipeBad(p, d, now)) fresh = true; }
    if (p.sgE) p.sgE = null;                               // 敵方的樂章（不是 BAD 裡的欄位，每個 tick 重算）
    if (p.hes) p.hes = null;
    p.vps = 0;
    if (fresh) this.wyrmNote(p, now);
  };
  // 傷害的倍率（damage() 裡，其他減傷都乘完之後）
  P.wyrmTaken = function (v, o) {
    const K = v.chr.dragonkin, S = v.chr.dragonscale;
    if (o.slay) return 1;
    return S && v.dsc > 0 ? 1 - S.taken : K ? 1 - K.taken : 1;
  };
  // 龍鱗先扣：回傳擋下多少；剩下要繼續往護甲和生命扣的在 this.wyrmRest
  P.wyrmScale = function (v, dmg, o, now) {
    const S = v.chr.dragonscale, K = v.chr.dragonkin;
    v.dscHurt = now; this.wyrmRest = dmg;
    if (!S || !(v.dsc > 0) || o.slay || o.raw) return 0;
    const abs = Math.min(v.dsc, dmg);
    v.dsc -= abs; this.wyrmRest = dmg - abs;
    const at = this.wyrmNear(v, o.x, o.y);
    this.events.push(['lws', v.id, abs, v.dsc, Math.round(at.x), Math.round(at.y)]);
    if (v.dsc <= 0) {
      v.dsc = 0;
      if (this.wyrmRest > 0) this.wyrmRest = Math.max(0, Math.round(this.wyrmRest * (1 - (K ? K.taken : 0)) / (1 - S.taken)));      // 多出來的部分照沒有龍鱗的折扣重算
      this.events.push(['lwb', v.id, Math.round(v.x), Math.round(v.y)]);
      this.wyrmShed(v, now);
    }
    return abs;
  };
  // 龍鱗掉在地上：附近看得到的皮行者多看一眼（穿不起來）
  P.wyrmShed = function (v, now) {
    for (const q of this.players.values()) {
      if (q === v || !q.alive || q.gone || !q.chr.flay || Math.hypot(q.x - v.x, q.y - v.y) > 150 || !this.losTo(q.x, q.y, v)) continue;
      q.lwPeek = { x: v.x, y: v.y, until: now + 0.9 };
      this.events.push(['lwk', q.id, Math.round(v.x), Math.round(v.y)]);
    }
  };

  // ------------------------------------------------------------------ 毒液吐息
  // 揮擊判定開始的那一刻（room.js 的近戰揮擊）：地上留下毒液
  P.wyrmBreath = function (p, s, sw, now) {
    const B = sw.breath, range = sw.range * p.hg.rangeMult, half = sw.arc / 2;
    this.events.push(['lwp', p.id, Math.round(p.x), Math.round(p.y), r2(p.aim), Math.round(range), sw.arc, B.pool]);
    if (!(B.pool > 0)) return;
    this.pools.push({ id: this.nextPool = (this.nextPool || 0) % 60000 + 1, o: p.id, osid: p.sid, ox: p.x, oy: p.y, x: p.x + Math.cos(p.aim) * range * 0.55, y: p.y + Math.sin(p.aim) * range * 0.55, dir: p.aim, range, half: half * D2R, t0: now, until: now + B.pool, slow: B.slow });
  };
  P.venomProof = function (v) { return !v.alive || !!v.vow || !!v.chr.dragonkin || this.steadfast(v) || !!v.absn; };
  P.applyVenom = function (v, a, B, now) {
    if (this.venomProof(v)) { if (v.chr.dragonkin) this.wyrmNote(v, now); return false; }
    const dps = B.poison / B.poisonTime;
    if (v.vnm) Object.assign(v.vnm, { a: a.id, sid: a.sid, until: now + B.poisonTime, dps, tick: B.tick });
    else v.vnm = { a: a.id, sid: a.sid, until: now + B.poisonTime, next: now + B.tick, dps, tick: B.tick, acc: 0 };
    this.events.push(['lwv', v.id, r1(B.poisonTime), a.id]);
    return true;
  };
  P.tickVenom = function (p, now) {
    const b = p.vnm, a = who(this, b.a, b.sid);
    if (!a) { p.vnm = null; return; }                      // 噴的人離開房間了
    if (now >= b.next - EPS) {
      b.next += b.tick; b.acc += b.dps * b.tick;
      const dmg = Math.floor(b.acc + EPS);
      b.acc -= dmg;
      if (dmg > 0) {
        const dx = p.x - a.x, dy = p.y - a.y;
        this.damage(p, a, dmg, { kind: 'skill', w: VENOM_W, dir: dx * dx + dy * dy > 0.25 ? Math.atan2(dy, dx) : p.aim, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true });
        if (!p.alive) return;
      }
    }
    if (p.vnm && now >= b.until - EPS) p.vnm = null;
  };
  function inPool(room, z, q) {
    const dx = q.x - z.ox, dy = q.y - z.oy, d = Math.hypot(dx, dy);
    if (d > z.range + PR) return false;
    if (d > PR && Math.abs(angDiff(Math.atan2(dy, dx), z.dir)) > z.half) return false;
    return room.map.lineOfSight(z.ox, z.oy, q.x, q.y);
  }
  P.wyrmInPool = function (q) { for (const z of this.pools) if (q.id !== z.o && !this.allyOwner(z.o, z.osid, q) && inPool(this, z, q)) return z; return null; };

  // ------------------------------------------------------------------ 每個 tick
  // 輪到這個人之前（room.js 的 updatePlayer）
  P.wyrmOn = function (p) { return !!p.chr.dragonkin || !!p.vnm || !!p.chr.dragonscale; };
  P.tickWyrm = function (p, now) {
    if (p.chr.dragonkin) this.wyrmCalm(p, now);
    if (p.vnm) { this.tickVenom(p, now); if (!p.alive) return; }
    const S = p.chr.dragonscale;
    if (S && p.dsc < S.max && now - p.dscHurt >= S.regen - EPS) { p.dsc = S.max; this.events.push(['lwg', p.id]); }
  };
  // step() 裡所有位移都算完之後：身體跟上、擋路、地上的毒液、這一刻新中的負面狀態清掉
  P.wyrmAfter = function (now) {
    if (this.pools.length) this.pools = this.pools.filter(z => now < z.until - EPS);
    if (!this.anyWyrm && !this.pools.length) return;
    let any = false;
    for (const p of this.players.values()) {
      if (p.vps) p.vps = 0;
      if (p.gone) continue;
      if (has(p)) { any = true; if (p.alive) track(this, p); }
      if (p.alive && p.chr.dragonkin) this.wyrmCalm(p, now);
      if (p.lwSq && now - p.lwSq.last > LAPSE) p.lwSq = null;
    }
    this.anyWyrm = any;
    if (any) for (const w of this.players.values()) if (has(w) && w.alive && !w.gone && !w.air) block(this, w, now);
    if (this.pools.length) for (const q of this.players.values()) {
      if (!q.alive || q.gone || q.air || this.venomProof(q)) continue;
      const z = this.wyrmInPool(q); if (z) q.vps = z.slow;
    }
  };

  // ------------------------------------------------------------------ 分樓層的地圖（東京）
  // 有沒有哪一節在電車的軌道上
  P.wyrmOnTrack = function (p, K) { if (!bodyOn(p)) return false; const s = p.lw.seg; for (let i = 0; i < s.length; i += 2) if (K.onTrack(s[i], s[i + 1])) return true; return false; };
  // 塔邊：別人要到邊緣外面 lip 才掉，他離邊緣 edge 以內就滑下去
  P.wyrmLip = function (p, lip) { const W = p.chr.wyrm; return W && p.lw ? lip - W.edge : lip; };

  // ------------------------------------------------------------------ 快照
  P.wyrmSnap = function (p, msg, now) {
    let l = null; const seen = new Set();
    for (const r of msg.p) {
      const q = this.byId.get(r[0]); if (!q) continue; seen.add(q.id);
      const S = q.chr.dragonscale; if (!has(q) && !S) continue;
      const row = [q.id, q.dsc, S ? S.max : 0];
      if (has(q) && !q.wr) for (const v of q.lw.seg) row.push(r1(v));
      (l || (l = [])).push(row);
    }
    if (l) msg.wm = l;
    if (this.pools.length) {
      let z = null;
      for (const o of this.pools) if (this.near(p, o.x, o.y, CFG.EVENT_RANGE + o.range)) (z || (z = [])).push([o.id, Math.round(o.ox), Math.round(o.oy), r2(o.dir), Math.round(o.range), Math.round(o.half / D2R), r1(o.until - now), r1(o.until - o.t0), o.o === p.id || this.allyOwner(o.o, o.osid, p) ? 1 : 0]);
      if (z) msg.vp = z;
    }
    { const S = p.chr.dragonscale; if (S && p.alive && p.dsc < S.max) msg.me.dr = r1(Math.max(0, S.regen - (now - p.dscHurt))); }
    const sq = p.lwSq, ov = p.lwOver;
    if (p.vnm || p.vps || sq || ov) {
      const w = sq ? this.byId.get(sq.id) : null;
      msg.me.vn = [p.vnm ? r1(Math.max(0, p.vnm.until - now)) : 0, Math.round((p.vps || 0) * 100), sq ? r2(sq.t) : 0, sq && w && w.chr.wyrm ? w.chr.wyrm.squeeze : 0, ov ? r2(Math.max(0, ov.until - now)) : 0];
    }
  };
  P.wyrmSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'lws': return e[1] === p.id || this.near(p, e[4], e[5], R);
      case 'lwb': case 'lwk': return e[1] === p.id || this.near(p, e[2], e[3], R);
      case 'lwp': return e[1] === p.id || this.near(p, e[2], e[3], R + e[5]);
      case 'lwx': return e[1] === p.id || e[2] === p.id;
      default: return undefined;                          // lwg、lwi、lwv、lwo：以那個人為中心
    }
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugWyrm = function (p, d) {
    const now = this.time, S = p.chr.dragonscale;
    if (d.clear) { this.wyrmClear(p); if (S) { p.dsc = S.max; p.dscHurt = -1e9; } }
    if (d.sc !== undefined && S) p.dsc = Math.max(0, Math.min(S.max, d.sc));
    if (d.hurt !== undefined) p.dscHurt = now - d.hurt;
    if (d.lay && has(p)) lay(this, p);
    if (d.venom !== undefined) { const a = d.by ? this.byId.get(d.by) : null; p.vnm = d.venom > 0 && a ? { a: a.id, sid: a.sid, until: now + d.venom, next: now + 0.5, dps: 5, tick: 0.5, acc: 0 } : null; }
    if (d.pool) { const a = d.by ? this.byId.get(d.by) : p; this.pools.push({ id: this.nextPool = (this.nextPool || 0) % 60000 + 1, o: a.id, osid: a.sid, ox: d.pool.x, oy: d.pool.y, x: d.pool.x + Math.cos(d.pool.dir || 0) * 88, y: d.pool.y + Math.sin(d.pool.dir || 0) * 88, dir: d.pool.dir || 0, range: 160, half: 22.5 * D2R, t0: now, until: now + (d.pool.t || 3), slow: 0.2 }); }
    if (d.over !== undefined) { const w = d.by ? this.byId.get(d.by) : null; p.lwOver = d.over > 0 && w ? { id: w.id, until: now + d.over } : null; }
  };
  P.debugWyrmState = function (p) {
    const now = this.time;
    return {
      wyrm: p.lw ? { seg: p.lw.seg.map(r1), pts: p.lw.pts.length } : null, sc: p.dsc, scHurt: r2(now - p.dscHurt),
      venom: p.vnm ? r2(p.vnm.until - now) : 0, vps: p.vps || 0, squeeze: p.lwSq ? r2(p.lwSq.t) : 0, over: p.lwOver ? r2(p.lwOver.until - now) : 0, pools: this.pools.length
    };
  };

  // ------------------------------------------------------------------ 包住原本的函式
  const lureMove = P.lureMove, slowOf = P.slowOf, sightOf = P.sightOf, sealable = P.sealable;
  P.sealable = function (q, now) { if (q.chr.dragonkin) { this.wyrmNote(q, now); return []; } return sealable.call(this, q, now); };      // 福爾圖娜的道破：封不到
  P.lureMove = function (p) {
    const m = lureMove.call(this, p), S = p.chr.dragonscale;
    return S && p.dsc > 0 ? m * (1 - S.slow * CFG.BASE_SPEED / p.chr.stats.speed) : m;
  };
  P.slowOf = function (p) {
    if (p.chr.dragonkin) return this.casino ? this.casino.moveOf(p) : 1;
    const s = slowOf.call(this, p);
    return p.vps ? s * (1 - p.vps) : s;
  };
  P.sightOf = function (p) { return p.chr.dragonkin ? 0 : sightOf.call(this, p); };
  // 會送事件的負面狀態：在入口擋掉（第一個參數都是受害者）
  for (const [name, ret] of [['applyFear'], ['applyDim'], ['applyWither'], ['applyMute'], ['applyBleed'], ['applyCharm', false], ['applyFlee', false], ['applyVex'], ['applyHexfire'], ['applyScorch'], ['applyAbject', false]]) {
    const f = P[name]; if (typeof f !== 'function') continue;
    P[name] = function (v) { if (v && v.chr && v.chr.dragonkin) { this.wyrmNote(v, this.time); return ret; } return f.apply(this, arguments); };
  }
}

module.exports = { install };
