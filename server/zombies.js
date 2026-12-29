'use strict';
/*
 * PIXEL ARENA V0.9 - 喪屍模式：一波一波的喪屍與牠們的大腦（伺服器權威，連線版和單機模式都用這一份）
 *
 * 喪屍就是房間裡的「玩家」（room.addPlayer 加進來的，p.zb = 1），角色是 shared/characters.js 裡 npc: true 的
 * 普通喪屍（zombie）和特殊感染者（infected）。所以子彈、近戰、技能、爆炸、盾、護甲、擊殺效果（吸血鬼的血宴、
 * 溫迪戈的食人巫術…）全部照一般規則，不用另外寫一套。喪屍也跟真人、電腦對手走同一條路：每個 tick 送一筆
 * [序號, 按鍵, 瞄準角度, 準心距離] 給 room.onInput()，移動速度、冷卻、攻擊判定都是房間算的，喪屍沒有特權。
 *
 * 這個檔案管三件事：
 *   1. 波次（Horde）：開打後幾秒出第 1 波；一波的喪屍分批從地圖邊緣和各處（離玩家夠遠的地方）冒出來；
 *      全部打倒就休息幾秒、出下一波，每一波更多、更硬。沒有終點。數字全部在 shared/modes.js 的 zombie.horde。
 *   2. 尋路：每隔一小段時間從所有活著的玩家同時往外算一次「到最近的玩家要走多遠」（多起點的 Dijkstra，
 *      格子和電腦對手共用 server/bots.js 的 Nav），每隻喪屍順著距離變小的方向走，就會繞過牆和掩體、追最近的玩家。
 *   3. 每隻喪屍的操作：靠近、攻擊（普通喪屍：貼身就咬；特殊感染者：幾步遠就按 Q 直撲，貼身時抓撓）、
 *      喪屍之間互相推開一點（不然一路上會疊成一隻）、卡住時亂走一下。
 *
 * 喪屍的名額：編號從 maxPlayers + 1 起跳（不佔真人的名額），倒下後留著那一格（alive = false、不送快照），
 * 下一隻要出來時重複使用；種類不一樣就換角色。名單（roster）裡有牠們，第 8 欄 = 1（瀏覽器靠它認出喪屍、不顯示在記分板）。
 *
 * 事件：['zw', 第幾波, 階段, 數字]
 *   階段 1 = 這一波開始（數字 = 這一波一共幾隻）；階段 2 = 這一波清完（數字 = 幾秒後下一波）；階段 0 = 第 1 波之前的倒數（數字 = 幾秒）
 * 快照：msg.zw = [第幾波, 階段（0 = 休息中、1 = 這一波進行中）, 這一波還剩幾隻（含還沒出來的）, 休息還剩幾秒, 撐了幾秒]
 */
const Edge = require('./edge.js');
const CFG = require('../shared/config.js');
const CHARS = require('../shared/characters.js');
const { WEAPONS } = require('../shared/weapons.js');
const { Nav, segClear, CELL } = require('./bots.js');

const IN = CFG.IN, PR = CFG.PLAYER_R, HIT_R = CFG.HIT_R;
const TAU = Math.PI * 2;
const FIELD_EVERY = 0.25;        // 幾秒重算一次「到最近的玩家的距離」
const DIRECT = 110;              // 離目標這麼近、中間又沒有東西擋，就直接衝過去（不看距離場）
const LOOK = 6;                  // 順著距離場往前看幾格（走得到的最遠那一格當作下一步）
const SEP_R = 9;                 // 喪屍之間互相推開的距離
const EDGE = 52;                 // 離地圖邊緣多近算「邊緣」

function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }

// 八個移動方向（角度 → 按鍵），和 bots.js 一樣
const DIRS = [];
for (let k = 0; k < 8; k++) {
  const a = k * Math.PI / 4, cx = Math.round(Math.cos(a)), cy = Math.round(Math.sin(a));
  let bits = 0;
  if (cx > 0) bits |= IN.RIGHT; if (cx < 0) bits |= IN.LEFT;
  if (cy > 0) bits |= IN.DOWN; if (cy < 0) bits |= IN.UP;
  DIRS.push({ a, cx: Math.cos(a), cy: Math.sin(a), bits });
}

// ------------------------------------------------------------------ 距離場（每張地圖一份格子，資料每次重算）
class Field {
  constructor(nav) {
    this.nav = nav;
    const N = nav.cols * nav.rows;
    this.dist = new Float32Array(N).fill(Infinity);
    this.src = new Int32Array(N);            // 這一格最近的是哪一名玩家（房內編號）
    this.heap = [];
    this.at = -1;
    this.reach = null;                       // 從玩家出生點走得到的格子（出喪屍只挑這些地方）
  }

  // 多起點的 Dijkstra：所有活著的玩家同時往外擴散
  build(sources) {
    const nav = this.nav, cols = nav.cols, rows = nav.rows, walk = nav.walk, dist = this.dist, src = this.src, heap = this.heap;
    dist.fill(Infinity);
    heap.length = 0;
    const push = (k) => {
      heap.push(k);
      let i = heap.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (dist[heap[p]] <= dist[k]) break; heap[i] = heap[p]; i = p; }
      heap[i] = k;
    };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        let i = 0; const n = heap.length;
        for (;;) {
          let c = 2 * i + 1; if (c >= n) break;
          if (c + 1 < n && dist[heap[c + 1]] < dist[heap[c]]) c++;
          if (dist[heap[c]] >= dist[last]) break;
          heap[i] = heap[c]; i = c;
        }
        heap[i] = last;
      }
      return top;
    };
    for (const s of sources) {
      const k = nav.nearest(s.x, s.y);
      if (k < 0 || dist[k] === 0) continue;
      dist[k] = 0; src[k] = s.id; push(k);
    }
    const done = new Uint8Array(cols * rows);
    while (heap.length) {
      const k = pop();
      if (done[k]) continue;
      done[k] = 1;
      const ki = k % cols, kj = (k / cols) | 0, dk = dist[k];
      if (nav.back && nav.back.has(k)) for (const h of nav.back.get(k)) if (dk + h.cost < dist[h.from]) { dist[h.from] = dk + h.cost; src[h.from] = src[k]; push(h.from); }      // V0.60：樓層連接——踏板那一頭走得過來
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ki + di, nj = kj + dj;
          if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
          const nk = nj * cols + ni;
          if (!walk[nk] || done[nk]) continue;
          if (di && dj && (!walk[kj * cols + ni] || !walk[nj * cols + ki])) continue;     // 斜走不能切牆角
          const nd = dk + (di && dj ? Math.SQRT2 : 1);
          if (nd >= dist[nk]) continue;
          dist[nk] = nd; src[nk] = src[k]; push(nk);
        }
      }
    }
  }

  // 從出生點走得到的格子（一張地圖算一次）
  reachable(map) {
    if (this.reach) return this.reach;
    const nav = this.nav, N = nav.cols * nav.rows, seen = new Uint8Array(N), q = [];
    for (const s of map.spawns) { const k = nav.nearest(s.x, s.y); if (k >= 0 && !seen[k]) { seen[k] = 1; q.push(k); } }
    for (let h = 0; h < q.length; h++) {
      const k = q[h], ki = k % nav.cols, kj = (k / nav.cols) | 0;
      for (let d = 0; d < 4; d++) {
        const ni = ki + (d === 0 ? 1 : d === 1 ? -1 : 0), nj = kj + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (ni < 0 || nj < 0 || ni >= nav.cols || nj >= nav.rows) continue;
        const nk = nj * nav.cols + ni;
        if (nav.walk[nk] && !seen[nk]) { seen[nk] = 1; q.push(nk); }
      }
    }
    const edge = [], inner = [];
    for (const k of q) {
      const x = (k % nav.cols) * CELL, y = ((k / nav.cols) | 0) * CELL;
      const B = map.tokyo ? map.tokyo.floors[0] : null;      // V0.60：從街道的邊緣出來（別層的玩家，走樓梯過去找）
      if (x < EDGE || y < EDGE || x > (B ? B.w : map.PW) - EDGE || y > (B ? B.h : map.PH) - EDGE) edge.push(k); else inner.push(k);
    }
    this.reach = { edge, inner, all: q };
    return this.reach;
  }
}
const fieldCache = new Map();   // Nav -> Field
function fieldOf(map) {
  const nav = Nav.of(map);
  let f = fieldCache.get(nav);
  if (!f) { f = new Field(nav); fieldCache.set(nav, f); }
  return f;
}

// ------------------------------------------------------------------ 波次
class Horde {
  /*
   * room：房間（server/room.js）；H：shared/modes.js 的 zombie.horde
   * rnd：亂數（測試可以換掉）
   */
  constructor(room, H, rnd) {
    this.room = room;
    this.H = H;
    this.rnd = rnd || Math.random;
    this.pool = [];                // 所有喪屍的名額（玩家物件；倒下的留著重複用）
    this.frozen = false;           // 測試指令：喪屍停住不動
    this.reset();
  }

  // 全部清掉（新的一場、地圖換了）
  reset() {
    for (const z of this.pool) this.hide(z);
    this.wave = 0;
    this.phase = 0;                // 0 = 休息中（或第 1 波之前）、1 = 這一波進行中
    this.toSpawn = 0;              // 這一波還有幾隻沒出來
    this.total = 0;                // 這一波一共幾隻
    this.nextAt = Infinity;        // 下一波開始的時間
    this.spawnAt = 0;              // 下一批出來的時間
    this.startedAt = 0;
    this.endedAt = 0;
    this.fieldAt = -1;
    this.field = null;
  }

  start(now) {
    this.reset();
    this.startedAt = now;
    this.nextAt = now + this.H.first;
    this.room.events.push(['zw', 0, 0, Math.round(this.H.first)]);
  }

  // 結算：時間停在這一刻（喪屍留在原地，下一場開始前才清掉）
  stop(now) { this.endedAt = now; this.phase = 0; this.nextAt = Infinity; this.toSpawn = 0; this.clear(); }   // 結算：場上的喪屍收掉

  get survived() { return Math.max(0, (this.endedAt || this.room.time) - this.startedAt); }
  get aliveCount() { let n = 0; for (const z of this.pool) if (z.alive) n++; return n; }

  // 第 n 波一共幾隻（照現在場上的玩家人數）
  countOf(n) {
    const H = this.H, players = Math.max(1, this.room.liveCount);
    return Math.max(1, Math.round((H.count + H.countAdd * (n - 1)) * (1 + H.perPlayer * (players - 1))));
  }
  // 第 n 波的特殊感染者比例
  specialOf(n) {
    const S = this.H.special;
    if (!S || n < S.from) return 0;
    return Math.min(S.shareMax, S.share + S.shareAdd * (n - S.from));
  }
  // 第 n 波的成長倍率
  growth(n) {
    const H = this.H, k = Math.max(0, n - 1);
    return { hp: 1 + H.hpGrowth * k, dmg: 1 + H.damageGrowth * k, speed: Math.min(H.speedMax, 1 + H.speedGrowth * k) };
  }

  beginWave(now) {
    this.wave++;
    this.total = this.toSpawn = this.countOf(this.wave);
    this.phase = 1;
    this.spawnAt = now;
    for (const p of this.room.players.values()) if (!p.zb && !p.gone) p.zw = Math.max(p.zw || 0, this.wave);     // 每個人撐到第幾波（排行榜）
    this.room.events.push(['zw', this.wave, 1, this.total]);
  }

  // 每個 tick 在房間模擬之前呼叫：出喪屍、看這一波打完了沒、每隻喪屍決定這一刻的操作
  tick(now) {
    const room = this.room;
    if (room.match.state !== 1) return;          // 只有比賽進行中（PLAYING）才動
    if (this.phase === 0 && now >= this.nextAt) this.beginWave(now);
    if (this.phase === 1) {
      const alive = this.aliveCount;
      if (this.toSpawn > 0 && now >= this.spawnAt && alive < this.H.maxAlive) {
        const batch = Math.min(this.toSpawn, this.H.maxAlive - alive, this.H.spawnBatch + Math.floor(Math.max(0, this.wave - 1) / this.H.batchAdd));
        for (let i = 0; i < batch; i++) if (this.spawnOne()) this.toSpawn--; else break;
        this.spawnAt = now + this.H.spawnEvery;
      }
      if (this.toSpawn === 0 && alive === 0 && this.aliveCount === 0) {
        this.phase = 0;
        this.nextAt = now + this.H.breakTime;
        room.events.push(['zw', this.wave, 2, Math.round(this.H.breakTime)]);
      }
    }
    if (this.frozen) { for (const z of this.pool) if (z.alive) this.send(z, 0, z.aim); return; }
    this.updateField(now);
    for (const z of this.pool) if (z.alive) this.think(z, now);
  }

  // ---------------------------------------------------------------- 出喪屍
  // 拿一個名額（倒下的那些優先）
  slot(charId) {
    for (const z of this.pool) {
      if (z.alive) continue;
      if (z.lo.c !== charId) { z.lo.c = charId; this.room.rosterDirty = true; }
      return z;
    }
    const zid = this.room.nextNpcId();          // 編號和召喚物（V0.9.1）共用一個計數
    const z = this.room.addPlayer({ id: 'z' + zid, emit() {} }, '', { npc: charId, zid });
    if (!z) return null;
    z.zai = { seq: 0, sx: 0, sy: 0, st: 0, unstick: 0, ud: 0, prev: 0 };
    this.pool.push(z);
    return z;
  }

  // 找一個出喪屍的地方：從玩家出生點走得到、離每一名玩家至少 minDist、不跟別的喪屍疊在一起。
  // edgeShare 的機率挑地圖邊緣，其餘挑地圖各處；找不到就把距離放寬
  spot() {
    const room = this.room, map = room.map, H = this.H, reach = fieldOf(map).reachable(map), cols = Nav.of(map).cols;
    const players = [];
    for (const p of room.players.values()) if (!p.zb && p.alive) players.push(p);
    const pickFrom = this.rnd() < H.edgeShare && reach.edge.length ? reach.edge : reach.all;
    for (let relax = 1; relax >= 0.3; relax -= 0.35) {
      const md = H.minDist * relax;
      for (let tries = 0; tries < 24; tries++) {
        const list = tries < 16 ? pickFrom : reach.all;
        if (!list.length) return null;
        const k = list[Math.floor(this.rnd() * list.length)];
        const x = (k % cols) * CELL, y = Math.floor(k / cols) * CELL;
        let ok = true;
        for (const p of players) if ((p.x - x) ** 2 + (p.y - y) ** 2 < md * md) { ok = false; break; }
        if (ok) for (const z of this.pool) if (z.alive && (z.x - x) ** 2 + (z.y - y) ** 2 < 100) { ok = false; break; }
        if (ok) return { x, y };
      }
    }
    return null;
  }

  spawnOne() {
    const H = this.H, kind = this.rnd() < this.specialOf(this.wave) ? H.kinds.special : H.kinds.walker;
    const at = this.spot();
    if (!at) return false;
    const z = this.slot(kind);
    if (!z) return false;
    const zai = z.zai;
    zai.sx = at.x; zai.sy = at.y; zai.st = this.room.time; zai.unstick = 0; zai.prev = 0;
    this.room.spawn(z, at);
    return true;
  }

  // 套上這一波的成長（room.spawn 裡、equip 之後呼叫）
  scale(z) {
    const g = this.growth(Math.max(1, this.wave));
    z.maxHp = Math.max(1, Math.round(z.maxHp * g.hp));
    z.zdm = g.dmg; z.zsp = g.speed;
  }

  // 倒下的喪屍：收起來（不送快照），名額留著下次用
  hide(z) {
    if (z.alive) { this.room.releaseAll(z); }
    z.alive = false; z.hp = 0; z.respawnAt = Infinity;
    z.swing = null; z.dash = null; z.queue = []; z.bits = 0; z.moving = false;
  }

  // 測試指令：把場上的喪屍全部清掉（不算擊殺）
  clear() { for (const z of this.pool) if (z.alive) this.hide(z); this.room.rosterDirty = true; }

  // ---------------------------------------------------------------- 尋路
  updateField(now) {
    if (this.field && now - this.fieldAt < FIELD_EVERY) return;
    const map = this.room.map, f = fieldOf(map), src = [];
    for (const p of this.room.players.values()) if (!p.zb && p.alive && !p.gone && !p.wr) src.push(p);      // V0.17：披著皮的人不在喪屍眼裡
    f.build(src);
    this.field = f; this.fieldAt = now;
  }

  // 這一隻要追誰：距離場上最近的那一名玩家；場上找不到（被牆整個隔開、飛在空中）就挑直線最近的
  targetOf(z, node) {
    const room = this.room, f = this.field;
    if (node >= 0 && f && f.dist[node] < Infinity) {
      const q = room.byId.get(f.src[node]);
      if (q && q.alive && !q.zb && !q.wr) return q;
    }
    let best = null, bd = Infinity;
    for (const q of room.players.values()) {
      if (q.zb || !q.alive || q.gone || q.wr) continue;
      const d = (q.x - z.x) ** 2 + (q.y - z.y) ** 2;
      if (d < bd) { bd = d; best = q; }
    }
    return best;
  }

  send(z, bits, aim) { sendInput(this.room, z, bits, aim); }

  think(z, now) {
    const node = this.field.nav.nearest(z.x, z.y);
    const t = this.targetOf(z, node);
    if (!t) { this.send(z, 0, z.aim); return; }
    const r = pursue(this, z, t, node, now, null);
    this.send(z, r.bits, r.aim);
  }
}

// ------------------------------------------------------------------ 每一隻的操作（喪屍和 V0.9.1 的召喚物「食腐者」共用；召喚物在 server/brood.js）
// 送一筆操作給房間（跟真人一樣走 onInput）
function sendInput(room, z, bits, aim) {
  if (room.tk) bits = Edge.wary(room, z, bits, aim, 0);      // V0.60：不會撲到東京塔外面
  const zai = z.zai;
  room.onInput(z, [++zai.seq, bits & CFG.IN_MAX, Math.round(aim * 1000) / 1000, 0]);
  zai.prev = bits;
}

// 想往 ang 的方向走：八個方向裡挑最接近、前面沒有牆的那一個
function steer(map, z, ang) {
  let best = 0, bestS = -Infinity;
  for (const d of DIRS) {
    let s = Math.cos(angDiff(d.a, ang));
    if (s < -0.1) continue;
    if (map.circleBlocked(z.x + d.cx * 3.5, z.y + d.cy * 3.5, PR)) s -= 1.6;
    if (s > bestS) { bestS = s; best = d.bits; }
  }
  return bestS > -0.5 ? best : 0;
}

/*
 * 追著 t 走、夠近就打。host = { room, field（距離場，起點是要追的那些人）, pool（同一群的，互相推開）, rnd }，node = z 所在的格子。
 * follow（V0.9.1 召喚物沒有敵人時跟著主人）：{ stop: 離 t 多近就停下來 }，這時不攻擊。回傳 { bits, aim }
 */
function pursue(host, z, t, node, now, follow) {
  const room = host.room, map = room.map, f = host.field, nav = f.nav, zai = z.zai, rnd = host.rnd;
  const dx = t.x - z.x, dy = t.y - z.y, d = Math.hypot(dx, dy);
  const toT = Math.atan2(dy, dx);
  const w = WEAPONS[z.w], reach = (w.range || 12) + HIT_R;
  const clear = d < DIRECT && segClear(map, z.x, z.y, t.x, t.y, PR);

  // 往哪裡走：看得到又夠近就直接過去；不然順著距離場往下走（往前看幾格，直線走得到的最遠那一格）
  let gx = t.x, gy = t.y;
  if (!clear && node >= 0 && f.dist[node] < Infinity) {
    const cols = nav.cols, rows = nav.rows;
    let k = node, first = -1, far = -1;
    for (let s = 0; s < LOOK; s++) {
      const ki = k % cols, kj = (k / cols) | 0;
      let nb = -1, nd = f.dist[k];
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const ni = ki + di, nj = kj + dj;
        if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
        const nk = nj * cols + ni;
        if (!nav.walk[nk] || f.dist[nk] >= nd) continue;
        if (di && dj && (!nav.walk[kj * cols + ni] || !nav.walk[nj * cols + ki])) continue;
        nd = f.dist[nk]; nb = nk;
      }
      if (nb < 0) break;
      k = nb;
      if (first < 0) first = k;
      if (segClear(map, z.x, z.y, (k % cols) * CELL, ((k / cols) | 0) * CELL, PR)) far = k; else break;
    }
    const pick = far >= 0 ? far : first;
    if (pick < 0 && nav.hops && nav.hops.has(node)) { const l = nav.hops.get(node).l; gx = l.cx; gy = l.cy; }      // V0.60：站在踏板旁邊，下一步就是走進去
    if (pick >= 0) { gx = (pick % cols) * CELL; gy = ((pick / cols) | 0) * CELL; }
  }
  let ang = Math.atan2(gy - z.y, gx - z.x);

  // 同一群的互相推開一點
  let sx = 0, sy = 0;
  for (const o of host.pool) {
    if (o === z || !o.alive) continue;
    const ox = z.x - o.x, oy = z.y - o.y, od2 = ox * ox + oy * oy;
    if (od2 > SEP_R * SEP_R || od2 < 1e-4) continue;
    const od = Math.sqrt(od2), push = (SEP_R - od) / SEP_R;
    sx += ox / od * push; sy += oy / od * push;
  }
  if (sx || sy) ang = Math.atan2(Math.sin(ang) + sy * 0.9, Math.cos(ang) + sx * 0.9);

  // 卡住：0.6 秒內幾乎沒動，就往隨便一個方向走一下
  let bits = 0;
  const stop = follow ? follow.stop : reach * 0.6;
  if (now < zai.unstick) bits = steer(map, z, zai.ud);
  else if (d > stop) bits = steer(map, z, ang);
  if (now - zai.st >= 0.6) {
    const moved = Math.hypot(z.x - zai.sx, z.y - zai.sy);
    if (moved < 2 && (zai.prev & (IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT)) && !z.swing && !z.dash && now >= z.stunUntil && now >= zai.unstick) {
      zai.unstick = now + 0.35 + rnd() * 0.3; zai.ud = rnd() * TAU;
    }
    zai.sx = z.x; zai.sy = z.y; zai.st = now;
  }
  if (follow) return { bits, aim: ang };

  // 攻擊：看得到才打
  let aim = d < DIRECT * 1.5 ? toT : ang;
  const see = d < DIRECT && map.lineOfSight(z.x, z.y, t.x, t.y);
  const k = room.cOf(z)[0];
  if (k && k.kind === 'dash' && see && clear && d > 22 && d < k.distance + 4 && now >= z.ccd[k.uid !== undefined ? k.uid : 0] && !z.swing && !(zai.prev & IN.SKILL)) {
    // 特殊感染者：直撲（瞄準對方再往前一點，跑動中的人比較撲得到）
    aim = Math.atan2(t.y + (t.moving ? Math.sin(t.aim) * 6 : 0) - z.y, t.x + (t.moving ? Math.cos(t.aim) * 6 : 0) - z.x);
    bits |= IN.SKILL;
  } else if (see && d <= reach + 3) bits |= IN.FIRE;
  return { bits, aim };
}

module.exports = { Horde, Field, fieldOf, pursue, sendInput };
