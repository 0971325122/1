'use strict';
/*
 * PIXEL ARENA - 賭場的警衛與通緝（V0.56 第 5 批；籌碼、註冊、門禁在 server/casino.js，數字在 shared/modes.js 的 casino.law）
 *
 * 警衛是房間裡的「玩家」（room.addPlayer 加進來的 npc，角色 cz_guard，p.cg = 自己的紀錄），所以打得到、會被控制、會倒下，全部照一般規則。
 *   站崗的（C.npcs 裡的看門警衛、警衛長）守著一道門；巡邏的在自己那一區走來走去。彼此同一隊（room.ally）。附近沒有玩家的警衛不動腦。
 *
 * 收武器：在室內武器是收著的。按攻擊、舉盾、投擲會先把武器拔出來（那一下不會打出去），拔出來就算犯規；一陣子沒用會自己收起來。外場和後巷不管。
 * 犯規（crime）→ 通緝星 1～5 顆：拔武器、用會傷人或控制人的技能 1；闖進員工區被看到 1；打傷人 2；越獄 2；打倒人、打倒警衛 3；同一件事一直做，每隔一陣子多一顆。
 * 降星：calm 秒沒有任何警衛（和二十一點區的監視器）看到，就少一顆。換了裝的人警衛認不出來，除非貼到面前。
 * 追捕：看到通緝的人就追，星越多一起來的警衛越多；貼住 grab 秒 = 抓到（held）：選付罰金或進小黑屋，不選就自動決定。
 * 混進去的人（會員等級不夠）被看到：警衛走過來請他出去，不算通緝。
 * 會員等級（第 6 批）：青金、白金第一次輕微犯規只警告；琥珀、紅寶石請到旁邊談（別人看不到），紅寶石再抵銷一次；鑽石以上輕微犯規當作沒看到，有人打他就整隊過來；
 *   藍鑽以上低頭讓路；粉鑽只有警衛長敢攔，而且先問老闆。遊客一路被盯著。通緝的時候照樣動手，等級越高來的警衛越強。
 *   警衛的狀態 mood：0 沒事 1 追人 2 請人出去 3 盯著遊客 4 低頭讓路 5 跟著雇主 6 站在旁邊看著你
 * 小黑屋：關 jail 秒；牆上有一塊鬆動的磚，按 F 挖 dig 下就鑽得出去（2 顆星）。
 */
const CFG = require('../shared/config.js');
const SAY = { blind: 40, warned: 38, pardon: 39 };      // casinoperk.js 的 SAY
const C = require('../shared/casino.js');
const { RULES } = require('../shared/gamble.js');
const { watched } = require('../shared/nook.js');      // V0.58：監視器會轉、有死角
const { IN } = CFG, T = C.T, W = C.W, H = C.H;
const MOVE = IN.UP | IN.DOWN | IN.LEFT | IN.RIGHT, HANDS = IN.FIRE | IN.ALT | IN.THROW;
const POSTS = C.npcs.map((n, i) => ({ n, i })).filter((q) => q.n.name === '看門警衛' || q.n.name === '警衛長');
const BEATS = ['hall', 'north', 'coin', 'track', 'jack', 'bar', 'gallery', 'hallB', 'hallB', 'atrium', 'atrium', 'quiet'];      // 巡邏的警衛各走哪一區
const OUTSIDE = { yard: 1, alley: 1, pawn: 1, under: 1 };      // 外面、典當行、地下前廳：拔武器不算犯規
const BASE = { draw: 1, skill: 1, trespass: 1, hurt: 2, escape: 2, kill: 3, ko: 3, cheat: 3, rob: 3, tamper: 2, sham: 1, dodge: 1, scam: 3, grand: 4 }, KINDS = Object.keys(BASE);
const DIR = [[1, 0, IN.RIGHT], [1, 1, IN.RIGHT | IN.DOWN], [0, 1, IN.DOWN], [-1, 1, IN.LEFT | IN.DOWN], [-1, 0, IN.LEFT], [-1, -1, IN.LEFT | IN.UP], [0, -1, IN.UP], [1, -1, IN.RIGHT | IN.UP]];
const gap = (b, x, y) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));

// 會傷人、控制人的技能：照技能資料裡有沒有這一類的數字判斷（新角色不用另外登記）
const HARM = /damage|dps|stun|slow|mute|fear|charm|pull|knock|bleed|silence|root|bite|slay|grab|dealt|weaken/i, harmful = new Map();
const EXTRA = { rite: true, intimidate: true, cocoon: true, stillsong: true, adagio: false, champion: false };      // 光看數字會判斷錯的
function isHarmful(k) {
  if (!k || typeof k !== 'object') return !!k; if (EXTRA[k.kind] !== undefined) return EXTRA[k.kind]; if (harmful.has(k)) return harmful.get(k);
  const look = (o, d) => { for (const n in o) { const v = o[n]; if (typeof v === 'number' && v > 0 && HARM.test(n) && !/^(damageTaken|damageMult|slowMax)$/.test(n)) return true; if (v && typeof v === 'object' && d < 3 && look(v, d + 1)) return true; } return false; };
  const r = look(k, 0); harmful.set(k, r); return r;
}

// 走得到的格子（16 px 一格）。會開關的門當作走得過去（走近就會開），沒有門板的門口也算；鬆動的磚和金庫的圓門不算。
// 家具圍出來、跟外面不相通的死角（不到 40 格）去掉，才不會有人被放在裡面或想走過去。整個行程只算一次
let NAV = null, SHUT = null;
function navOf(map) {
  if (NAV) return NAV; const walk = new Uint8Array(W * H), way = C.doors.filter((d) => d.kind !== 'brick' && d.kind !== 'vault'), shut = way.filter((d) => d.shut), was = shut.map((d) => map.door(d.id).open);
  shut.forEach((d) => map.setDoor(d.id, true));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (C.areaAt((x + 0.5) * T, (y + 0.5) * T) || way.some((d) => gap(d.leafBox, (x + 0.5) * T, (y + 0.5) * T) < 40)) walk[y * W + x] = map.circleBlocked((x + 0.5) * T, (y + 0.5) * T, CFG.PLAYER_R + 0.6) ? 0 : 1;
  shut.forEach((d) => map.setDoor(d.id, false)); SHUT = walk.slice(); for (let i = 0; i < walk.length; i++) if (walk[i]) { const x = (i % W + 0.5) * T, y = (Math.floor(i / W) + 0.5) * T; if (shut.some((d) => gap(d.leafBox, x, y) < 24) && map.circleBlocked(x, y, CFG.PLAYER_R + 0.6)) SHUT[i] = 0; }
  shut.forEach((d, i) => map.setDoor(d.id, was[i])); const seen = new Uint8Array(W * H);
  for (let i = 0; i < walk.length; i++) { if (!walk[i] || seen[i]) continue; const l = [i]; seen[i] = 1; for (let h = 0; h < l.length; h++) for (const m of [l[h] - 1, l[h] + 1, l[h] - W, l[h] + W]) if (walk[m] && !seen[m]) { seen[m] = 1; l.push(m); } if (l.length < 40 && (C.floorAt((i % W + 0.5) * T, (Math.floor(i / W) + 0.5) * T) || {}).i !== C.CAB) for (const m of l) walk[m] = 0; }      // 電梯裡本來就只有 18 格
  return (NAV = walk);
}
// 一區裡可以走動、可以站的格子：門都關著也連在一起的最大那一塊（大樓梯的絨繩後面、門後的小角落不算，不然會有人被關在裡面）
function cellsOf(map, A) {
  const walk = navOf(map), F = C.floors[A.f], seen = new Set(), own = (m) => walk[m] && SHUT[m] && (C.roomAt(m % W, Math.floor(m / W)) === A || C.areaAt((m % W + 0.5) * T, (Math.floor(m / W) + 0.5) * T) === A); let best = [];
  for (let y = F.at[1] + F.y0; y < F.at[1] + F.h; y++) for (let x = F.at[0]; x < F.at[0] + F.w; x++) { const i = y * W + x; if (seen.has(i) || !own(i)) continue; const l = [i]; seen.add(i); for (let h = 0; h < l.length; h++) for (const m of [l[h] - 1, l[h] + 1, l[h] - W, l[h] + W]) if (!seen.has(m) && own(m)) { seen.add(m); l.push(m); } if (l.length > best.length) best = l; }
  return best.map((m) => [(m % W + 0.5) * T, (Math.floor(m / W) + 0.5) * T]);
}
// 從 (x, y) 往外 far 步以內，每一格離多遠（0 = 走不到，1 = 就是這一格）
function spread(walk, x, y, far, out) {
  const d = out || new Uint16Array(W * H), q = []; d.fill(0); let s = tileAt(walk, x, y), h = 0; if (s < 0) return d; d[s] = 1; q.push(s);
  while (h < q.length) { const k = q[h++], n = d[k]; if (n > far) break; const x0 = k % W, y0 = (k - x0) / W; for (let i = 0; i < 8; i++) { const a = x0 + DIR[i][0], b = y0 + DIR[i][1]; if (a < 0 || b < 0 || a >= W || b >= H) continue; const m = b * W + a; if (d[m] || !walk[m] || (i & 1 && (!walk[y0 * W + a] || !walk[b * W + x0]))) continue; d[m] = n + 1; q.push(m); } }
  return d;
}
function tileAt(walk, x, y) { const cx = Math.floor(x / T), cy = Math.floor(y / T); if (cx >= 0 && cy >= 0 && cx < W && cy < H && walk[cy * W + cx]) return cy * W + cx; let b = -1, bd = 1e9; for (let j = cy - 2; j <= cy + 2; j++) for (let i = cx - 2; i <= cx + 2; i++) { if (i < 0 || j < 0 || i >= W || j >= H || !walk[j * W + i]) continue; const q = Math.hypot((i + 0.5) * T - x, (j + 0.5) * T - y); if (q < bd) { bd = q; b = j * W + i; } } return b; }

class Law {
  constructor(casino, cfg) { this.c = casino; this.room = casino.room; this.cfg = cfg; this.guards = []; this.ready = false; this.forced = new Map(); this.bricks = new Map(); this.frozen = false; }

  // 第一位玩家進來才把警衛叫出來
  open() {
    this.ready = true; const R = this.room; navOf(R.map);
    const add = (o) => { const zid = R.nextNpcId(), z = R.addPlayer({ id: 'cz' + zid, emit() {} }, '', { npc: 'cz_guard', zid }); if (!z) return; const g = Object.assign({ z, seq: 0, mode: 'calm', tgt: 0, since: 0, last: null, wait: 0, field: null, look: 0, down: 0, mood: 0, stuck: 0, px: 0, py: 0, off: Math.floor(Math.random() * 6) }, o); z.cg = g; z.zb = 1; this.guards.push(g); this.rise(g); };
    for (const q of POSTS) { let door = null, bd = 100; for (const d of C.doors) { if (!d.shut || d.f !== q.n.f || d.kind === 'vault' || d.kind === 'staff' || d.kind === 'brick') continue; const k = gap(d.leafBox, q.n.x, q.n.y); if (k < bd) { bd = k; door = d; } } add({ post: q.i, f: q.n.f, area: C.areaAt(q.n.x, q.n.y).id, home: { x: q.n.x, y: q.n.y, dir: q.n.dir === undefined ? (q.n.name === '警衛長' ? 6 : 2) : q.n.dir }, door: q.n.name === '警衛長' ? null : door }); }
    for (const id of BEATS) { const A = C.byId[id], l = cellsOf(R.map, A), s = l[Math.floor(Math.random() * l.length)]; add({ post: -1, f: A.f, area: id, beat: l, home: { x: s[0], y: s[1], dir: 2 }, door: null }); }
    this.c.ver++;
  }
  rise(g) { const z = g.z; this.room.spawn(z, { x: g.home.x, y: g.home.y }); z.invulnUntil = 0; z.aim = g.home.dir * Math.PI / 4; g.mode = 'calm'; g.tgt = 0; g.field = null; g.down = 0; g.px = z.x; g.py = z.y; if (g.door) this.forced.delete(g.door.i); }

  st(p) { return this.c.stateOf(p); }
  real(p) { return p.alive && !p.gone && !p.zb; }
  inside(p) { const A = C.areaAt(p.x, p.y); return A ? !OUTSIDE[A.id] : this.st(p).in; }
  safe(p) { const s = p.cz; return !!s && (!!s.held || !!s.out || !!s.ride); }                 // 被抓住、已經離場：打不到

  // ------------------------------------------------------------------ 按鍵：收著武器的時候先拔出來；被抓住不能動；小黑屋裡只能走路
  gate(p, bits) {
    const s = p.cz; if (!s) return bits; const prev = s.raw || 0; s.raw = bits; if (s.held || s.out || s.seat || s.mach || s.ride) return 0; if (s.jail) return bits & (MOVE | IN.SPRINT); if (s.coat && s.in) return bits & ~HANDS; if (!s.in || s.armed) { if (bits & HANDS) s.hot = this.room.time; return bits; }
    if (bits & HANDS & ~prev && !s.drawAt && p.alive && this.room.time >= p.stunUntil) { s.drawAt = this.room.time + this.cfg.draw; this.crime(p, 'draw'); }
    return bits & ~HANDS;
  }
  skill(p, k) { const s = p.cz; if (s && s.in && !p.zb && isHarmful(k)) this.crime(p, 'skill'); }
  hurt(a, v) { if (!a) return; if (a.zb === 2) a = this.room.byId.get(a.mo); if (!a || a === v || !a.cz || a.cg) return; if (!v.cg && (v.zb || !v.cz)) return; a.cz.hot = this.room.time; if (a.gst) return; this.crime(a, 'hurt', v); if (v.cg) this.alert(v.cg, a); else { this.c.pit.up(v); this.c.lounge.up(v); this.guardsFor(v, a); } }
  fell(v, a) {
    if (a && a.zb === 2) a = this.room.byId.get(a.mo); const s = v.cz, now = this.room.time;
    if (v.cg) { const g = v.cg; g.down = now + this.cfg.back; g.mode = 'down'; g.tgt = 0; g.mood = 0; if (g.door) this.forced.set(g.door.i, g.down); this.c.ver++; if (a && a.cz && !a.cg && !a.gst) this.crime(a, 'ko'); return; }
    if (s) { this.clear(v); s.jail = null; s.held = null; s.dg = 0; s.armed = false; s.drawAt = 0; s.ver = 0; } if (a && a !== v && a.cz && !a.cg && !a.gst && (!v.zb || v.gst)) { this.crime(a, 'kill', v); this.c.mood(a, -2); }
  }

  // ------------------------------------------------------------------ 通緝星
  // hard = 證據掉在桌上（V0.57）：會員等級的待遇不算數
  crime(p, kind, on, hard) {
    const s = this.st(p), now = this.room.time; if (s.held || s.jail || s.out || !p.alive || this.c.nook.ring.fighter(p)) return; const base = BASE[kind], old = s.stars, lv = s.lv + this.c.pit.cheat.knack.airs(p); s.log.push({ t: now, k: kind, v: on ? on.id : 0 }); if (s.log.length > 12) s.log.shift();
    if (base === 1 && !old && !hard) {                               // 輕微犯規：看會員等級
      if (lv >= 7) { if (kind === 'draw') this.c.sayTo(p, SAY.blind); return; } if (lv >= 3 && !s.warned) { s.warned = true; s.grace = Math.max(s.grace, now + 2); this.c.sayTo(p, SAY.warned); return; } if (lv >= RULES.pardon.lv && !s.pardon) { s.pardon = true; s.grace = Math.max(s.grace, now + 2); this.c.sayTo(p, SAY.pardon); return; }
    } if (s.dg && !(s.fake && base === 1)) { s.dg = 0; s.fake = false; this.c.ver++; } if (kind !== 'trespass' && s.nk && s.nk.uni) { s.nk.uni = 0; s.nk.ver = 0; this.c.nook.ver++; } this.c.nook.log(p, 'crime', KINDS.indexOf(kind));      // V0.58：假身分的衣服撐得住一次輕微犯規；穿著制服犯規就穿幫
    if (s.stars < base) s.stars = base; else if ((kind === 'hurt' || kind === 'kill' || kind === 'ko') && now >= s.bump) s.stars = Math.min(5, s.stars + 1); else { s.seenAt = now; return; }
    s.bump = now + this.cfg.again; s.seenAt = now; this.room.events.push(['cp', p.id, Math.round(p.x), Math.round(p.y), KINDS.indexOf(kind), s.stars]); if (s.stars !== old) { s.ver = 0; this.c.ver++; }
  }
  clear(p) { const s = this.st(p); if (!s.stars) return; s.stars = 0; s.ver = 0; this.c.ver++; }
  sheath(p) { const s = this.st(p); if (!s.armed) return; s.armed = false; s.drawAt = 0; s.ver = 0; this.c.ver++; }

  // ------------------------------------------------------------------ 每個 tick（賭場的 tick 叫的）
  tick(now) {
    if (!this.ready) { for (const p of this.room.players.values()) if (this.real(p)) { this.open(); break; } if (!this.ready) return; }
    const L = [], slow = this.room.tick % 6 === 0;
    for (const p of this.room.players.values()) { if (p.gone || p.zb || !p.cz) continue; if (p.alive) { this.person(p, p.cz, now); L.push(p); } }
    for (const g of this.guards) {
      const z = g.z; if (!z.alive) { if (g.down && now >= g.down && !L.some((p) => Math.hypot(p.x - g.home.x, p.y - g.home.y) < 90)) { this.rise(g); this.c.ver++; } continue; }
      if (g.mode === 'calm' && !g.boss && !L.some((p) => C.floorAt(p.x, p.y) === C.floors[g.f] && Math.hypot(p.x - z.x, p.y - z.y) < 620)) continue;      // 附近沒有人：不動腦
      if (slow && !this.frozen) this.watch(g, L, now); this.think(g, now);
    }
    for (const [i, u] of this.forced) if (now >= u) this.forced.delete(i);
  }

  person(p, s, now) {
    if (s.askBoss && now >= s.askBoss) { s.askBoss = 0; if (s.stars && s.lv === 11) this.sendWarden(p); }
    const A = C.areaAt(p.x, p.y), inn = A ? !OUTSIDE[A.id] : s.in;
    if (inn !== s.in) { s.in = inn; s.drawAt = 0; s.armed = !inn; s.ver = 0; this.c.ver++; }                                 // 進門：自動收起來；走出去：不管
    if (s.drawAt && now >= s.drawAt) { s.drawAt = 0; s.armed = true; s.hot = now; s.ver = 0; this.c.ver++; }
    if (s.in && s.armed && now - s.hot > this.cfg.sheath && !p.swing) this.sheath(p);
    if (s.dg && now >= s.dg) { s.dg = 0; s.fake = false; s.ver = 0; this.c.ver++; }
    if (s.held && now >= s.held.until) this.settle(p, s.chips >= s.held.fine);
    else if (s.jail) { if (A && A.id !== s.jail.cell) { s.jail = null; s.ver = 0; this.crime(p, 'escape'); } else if (now >= s.jail.until) this.release(p); }
    if (s.stars && !s.held) { if (!s.dg && watched(p.x, p.y, now)) s.seenAt = now; if (now - s.seenAt >= this.cfg.calm) { s.stars--; s.seenAt = now; s.ver = 0; this.c.ver++; } }
    if (s.grab > 0 && now > s.grabT + 0.25) s.grab = 0;
  }

  // ------------------------------------------------------------------ 警衛看到了誰
  sees(g, p, now) {
    const z = g.z, d = Math.hypot(p.x - z.x, p.y - z.y); if (d > this.cfg.sight * this.c.nook.sightOf(p) || this.c.nook.unseen(p, d) || this.c.nook.holy(p) || C.floorAt(p.x, p.y) !== C.floorAt(z.x, z.y)) return false;
    if (d > 60 && g.mode === 'calm') { const a = Math.atan2(p.y - z.y, p.x - z.x) - z.aim; if (Math.cos(a) < 0.2) return false; } void now; return this.room.map.lineOfSight(z.x, z.y, p.x, p.y);
  }
  watch(g, L, now) {
    if (now < g.z.stunUntil) return;
    let eye = null, bow = false; for (const p of L) {
      const s = p.cz; if (s.held || s.jail || s.out || s.ride || now < s.grace || p.air || this.c.nook.ring.fighter(p) || !this.sees(g, p, now)) continue; if (s.lv >= 10 && !s.stars && Math.hypot(p.x - g.z.x, p.y - g.z.y) < 54) bow = true; else if (s.lv === 0 && s.in && !s.stars && !eye) eye = p; if (s.lv === 11 && s.stars) { if (!s.askBoss) s.askBoss = now + 6; continue; } const A = C.areaAt(p.x, p.y), d = Math.hypot(p.x - g.z.x, p.y - g.z.y), known = !s.dg || this.c.lounge.hatted(p) || d < (s.fake ? 13 : 34);      // V0.59：戴著小丑帽，換了裝也認得出來
     
      if (A && A.gate === C.NO && s.lv < C.NO && known && !s.stars) this.crime(p, 'trespass');
      if (s.stars && known) { s.seenAt = now; if (g.mode !== 'chase' || g.tgt !== p.id) this.alert(g, p); g.last = { x: p.x, y: p.y, t: now }; }
      else if (!s.stars && A && A.gate !== C.NO && A.gate > s.lv && g.mode === 'calm') { s.odd = (s.odd || 0) + 1; if (s.odd >= 4) { s.odd = 0; g.mode = 'usher'; g.tgt = p.id; g.since = now; this.mood(g, 2); this.room.events.push(['cu', p.id, g.z.id, A.i]); } }
    }
    if (g.mode === 'calm') { g.bow = bow; g.eye = eye ? eye.id : 0; }
  }
  // 這道門現在有警衛守著
  keeps(d) { if (this.frozen) return false; for (const g of this.guards) if (g.door === d && g.z.alive && g.mode === 'calm' && Math.hypot(g.z.x - g.home.x, g.z.y - g.home.y) < 14) return true; return false; }
  // 最近的警衛過來追（被指控、有人打鑽石以上的會員）
  alertAll(p) { const s = this.st(p); if (!s.stars || s.lv === 11) return; let b = null, bd = 1e9; for (const g of this.guards) { if (!g.z.alive || g.mode === 'chase' || C.floorAt(g.z.x, g.z.y) !== C.floorAt(p.x, p.y)) continue; const d = Math.hypot(g.z.x - p.x, g.z.y - p.y); if (d < bd) { bd = d; b = g; } } if (b && bd < 620) this.alert(b, p); }
  // 有人打傷客人：鑽石以上，附近的警衛馬上過來；雇了警衛的，自己的警衛先動手
  guardsFor(v, a) { for (const g of this.guards) if (g.boss === v.id && g.z.alive) this.alert(g, a); if (v.cz && v.cz.lv >= 7 && !v.cz.stars) this.alertAll(a); }
  recruit(p) { let b = null, bd = 1e9; for (const g of this.guards) { if (!g.z.alive || g.mode !== 'calm' || g.boss || (g.post >= 0 && C.npcs[g.post].name === '警衛長') || C.floorAt(g.z.x, g.z.y) !== C.floorAt(p.x, p.y)) continue; const d = Math.hypot(g.z.x - p.x, g.z.y - p.y) + (g.post >= 0 ? 300 : 0); if (d < bd) { bd = d; b = g; } } if (!b || this.guards.some((g) => g.boss === p.id)) return null; b.boss = p.id; b.bossT = this.room.time + RULES.hire.last; return b; }
  dismiss(g) { g.boss = 0; g.field = null; g.goal = null; if (g.post < 0 && C.floorAt(g.z.x, g.z.y) !== C.floors[g.f]) { g.z.x = g.home.x; g.z.y = g.home.y; g.z.hFrom = this.room.tick; } }
  expel(q, g) { if (!g) return; g.mode = 'usher'; g.force = true; g.tgt = q.id; g.since = this.room.time; this.mood(g, 2); this.room.events.push(['cu', q.id, g.z.id, -1]); }
  // 做局的跡象之一：有警衛站得比平常近
  loom(p) { let b = null, bd = 420; for (const g of this.guards) { if (!g.z.alive || g.mode !== 'calm' || g.boss || g.post >= 0 || C.floorAt(g.z.x, g.z.y) !== C.floorAt(p.x, p.y)) continue; const d = Math.hypot(g.z.x - p.x, g.z.y - p.y); if (d < bd) { bd = d; b = g; } } if (b) b.loom = { id: p.id, until: this.room.time + 40 }; }
  // 動手拆機器：被看到就算犯規
  noise(p) { for (const g of this.guards) if (g.z.alive && this.sees(g, p, this.room.time)) { this.crime(p, 'tamper'); return; } }
  left(p) { for (const g of this.guards) { if (g.boss === p.id) this.dismiss(g); if (g.loom && g.loom.id === p.id) g.loom = null; } }
  mood(g, m) { if (g.mood !== m) { g.mood = m; this.c.ver++; } }
  // 發現通緝的人：自己追，再叫附近的一起來（星越多越多人）
  alert(g, p) {
    const s = this.st(p), now = this.room.time, n = this.cfg.squad[Math.max(0, Math.min(4, s.stars - 1))] + (s.lv >= 5 ? 1 : 0) + (s.lv >= 8 ? 1 : 0), go = (q) => { q.mode = 'chase'; q.tgt = p.id; q.since = now; q.last = { x: p.x, y: p.y, t: now }; this.mood(q, 1); this.tough(q, s.lv); }; if (s.held || s.jail) return; if (s.lv === 11 && !(g.post >= 0 && C.npcs[g.post].name === '警衛長')) return; if (g.z.alive && g.mode !== 'down') go(g);
    let have = this.guards.filter((q) => q.mode === 'chase' && q.tgt === p.id).length; if (have >= n) return;
    const l = this.guards.filter((q) => q.z.alive && q.mode === 'calm' && q.f === C.floorAt(p.x, p.y).i).map((q) => [Math.hypot(q.z.x - p.x, q.z.y - p.y), q]).filter((q) => q[0] < this.cfg.call).sort((a, b) => a[0] - b[0]); for (const q of l) { if (have++ >= n) break; go(q[1]); }
  }

  // 高階會員被通緝：來的警衛更耐打、跑得更快
  tough(g, lv) { const z = g.z, k = 1 + Math.max(0, Math.min(11, lv) - 3) * 0.12, hp = Math.round(160 * k); z.zsp = 1 + Math.max(0, Math.min(11, lv) - 3) * 0.012; if (hp > z.maxHp) { z.hp += hp - z.maxHp; z.maxHp = hp; } }
  // ------------------------------------------------------------------ 一個警衛這一刻要做什麼
  input(g, bits, aim) { this.room.onInput(g.z, [++g.seq, bits, Math.round(aim * 1000) / 1000, 0]); }
  think(g, now) {
    const z = g.z, R = this.room; if (this.frozen) { this.input(g, 0, z.aim); return; } const p = g.tgt ? R.byId.get(g.tgt) : null, s = p && p.cz;
    if (g.mode === 'chase') {
      if (!s || !this.real(p) || s.held || s.jail || !s.stars || C.floorAt(p.x, p.y) !== C.floorAt(z.x, z.y)) { this.stand(g, s && s.held ? 1.6 : 0.6); return; }
      const W0 = this.c.nook.asylum(p); if (W0) {            // V0.58：躲進小教堂——不進去，在門口等
        g.last = { x: W0.x, y: W0.y, t: now }; const k = (g.off - 2.5) * 13; if (Math.hypot(W0.x + k - z.x, W0.y - z.y) < 12) this.input(g, 0, -Math.PI / 2); else { if (!g.field || g.fieldAt !== -7) { g.field = spread(NAV, W0.x + k, W0.y, 260, g.field); g.fieldAt = -7; } this.toward(g, g.field, { x: W0.x + k, y: W0.y }, IN.SPRINT, 99); } return;
      }
      const d = Math.hypot(p.x - z.x, p.y - z.y), see = g.last && now - g.last.t < 0.5; if (!see && now - g.last.t > this.cfg.search) { this.stand(g, 0.8); return; }
      if (d < this.cfg.reach && now >= z.stunUntil && !p.air && now >= s.grace) { if (now > s.grabT) s.grab += 1 / CFG.TICK_RATE; s.grabT = now; p.grip = { until: now + 0.25, slow: this.cfg.hold }; if (s.grab >= this.cfg.grab) { this.arrest(p, g); return; } }
      if (see || !g.last) { this.toward(g, this.fieldOf(p, now), p, IN.SPRINT, d); return; }
      if (Math.hypot(g.last.x - z.x, g.last.y - z.y) < 20) { this.input(g, 0, z.aim + 0.09); return; }      // 到了最後看到的地方：左右看看
      if (!g.field || g.fieldAt !== g.last.t) { g.field = spread(NAV, g.last.x, g.last.y, 90, g.field); g.fieldAt = g.last.t; } this.toward(g, g.field, g.last, IN.SPRINT, 99); return;
    }
    if (g.mode === 'search') {                              // V0.57：過來搜身（碰到人之後的事在 server/cheat.js 的 escort）
      if (!s || !this.real(p) && !p.gst || s.held || s.jail || !(s.ch && s.ch.search) || C.floorAt(p.x, p.y) !== C.floorAt(z.x, z.y)) { this.stand(g, 0.6); return; } const d = Math.hypot(p.x - z.x, p.y - z.y); this.toward(g, this.fieldOf(p, now), p, 0, d); return;
    }
    if (g.mode === 'usher') {                               // 請等級不夠的人出去
      const A = s && C.areaAt(p.x, p.y); if (!s || !this.real(p) && !p.gst || s.held || !A || (A.gate <= s.lv && !g.force) || (g.force && OUTSIDE[A.id]) || C.floorAt(p.x, p.y) !== C.floorAt(z.x, z.y) || now - g.since > 14) { g.force = false; this.stand(g, 0.6); return; } if (s.stars) { this.alert(g, p); return; }
      const d = Math.hypot(p.x - z.x, p.y - z.y); if (d < this.cfg.reach + 4 && now - g.since > 1.2) { if (g.force) { g.force = false; this.c.pit.up(p); this.room.releaseAll(p); const f = C.front[g.off]; this.c.move(p, f.x, f.y, 7, null, 0); } else this.usher(p, A); this.stand(g, 1); return; } this.toward(g, this.fieldOf(p, now), p, 0, d); return;
    }
    if (g.boss) {                                           // 被雇用：跟著雇主
      const b = R.byId.get(g.boss); if (!b || !this.real(b) || now >= g.bossT) { this.dismiss(g); return; } this.mood(g, 5); if (C.floorAt(b.x, b.y) !== C.floorAt(z.x, z.y)) { if (!b.air) { z.x = b.x; z.y = b.y; z.hFrom = R.tick; } this.input(g, 0, z.aim); return; } const d = Math.hypot(b.x - z.x, b.y - z.y); if (d < 34) { this.input(g, 0, b.aim); return; } this.toward(g, this.fieldOf(b, now), b, d > 120 ? IN.SPRINT : 0, d); return;
    }
    if (g.bow) { this.mood(g, 4); this.input(g, 0, z.aim); return; }
    if (g.loom) { const b = R.byId.get(g.loom.id); if (!b || !b.alive || now >= g.loom.until || C.floorAt(b.x, b.y) !== C.floorAt(z.x, z.y) || !(b.cz.mach || b.cz.seat)) { g.loom = null; g.field = null; g.goal = null; } else { const d = Math.hypot(b.x - z.x, b.y - z.y); this.mood(g, 6); if (d < 46) this.input(g, 0, Math.atan2(b.y - z.y, b.x - z.x)); else this.toward(g, this.fieldOf(b, now), b, 0, d); return; } }
    if (g.eye && g.mood !== 3) this.mood(g, 3); else if (!g.eye && (g.mood === 3 || g.mood === 4)) this.mood(g, 0);
    if (now < g.wait) { this.input(g, 0, g.post >= 0 ? z.aim : z.aim); return; }
    if (g.post >= 0) {                                      // 站崗：回到自己的位置、面向原本的方向
      if (Math.hypot(z.x - g.home.x, z.y - g.home.y) < 7) { g.field = null; const q = g.eye ? R.byId.get(g.eye) : null; if (!q) this.mood(g, 0); this.input(g, 0, q ? Math.atan2(q.y - z.y, q.x - z.x) : g.home.dir * Math.PI / 4 + Math.sin(now * 0.5 + g.off) * 0.5); return; }
      if (!g.field || g.fieldAt !== -1) { g.field = spread(NAV, g.home.x, g.home.y, 260, g.field); g.fieldAt = -1; } this.toward(g, g.field, g.home, 0, 99); return;
    }
    if (!g.goal || Math.hypot(z.x - g.goal[0], z.y - g.goal[1]) < 14 || !g.field || g.fieldAt !== -2) { if (g.goal && g.fieldAt === -2 && g.field) { g.wait = now + 1 + Math.random() * 3.5; g.goal = null; g.field = null; this.input(g, 0, z.aim); return; } g.goal = g.beat[Math.floor(Math.random() * g.beat.length)]; g.field = spread(NAV, g.goal[0], g.goal[1], 160, g.field); g.fieldAt = -2; }
    if (!g.eye) this.mood(g, 0); this.toward(g, g.field, { x: g.goal[0], y: g.goal[1] }, 0, 99);
  }
  stand(g, sec) { g.z.zsp = 1; g.mode = 'calm'; g.tgt = 0; g.last = null; g.wait = this.room.time + sec; g.field = null; g.goal = null; this.mood(g, 0); this.input(g, 0, g.z.aim); }
  fieldOf(p, now) { const s = p.cz; if (!s.field || now - s.fieldAt > 0.3) { s.field = spread(NAV, p.x, p.y, 110, s.field); s.fieldAt = now; } return s.field; }
  // 沿著距離場往近的格子走；看得到又很近就直接過去
  toward(g, F, to, run, d) {
    const z = g.z, map = this.room.map; let x = to.x, y = to.y; if (d < 11) { this.input(g, 0, Math.atan2(to.y - z.y, to.x - z.x)); return; }
    if (!(d < 70 && map.lineOfSight(z.x, z.y, to.x, to.y) && this.fits(z.x, z.y, to.x, to.y, 12))) { let k = tileAt(NAV, z.x, z.y), n = k >= 0 ? F[k] : 0; if (!n) { if (g.post >= 0 && g.mode === 'calm') { z.x = g.home.x; z.y = g.home.y; z.hFrom = this.room.tick; } this.input(g, 0, z.aim); return; } for (let i = 0; i < 3 && n > 1; i++) { const cx = k % W, cy = (k - cx) / W; let b = -1, bv = n; for (let j = 0; j < 8; j++) { const a = cx + DIR[j][0], c = cy + DIR[j][1], m = c * W + a; if (a < 0 || c < 0 || a >= W || c >= H || !F[m] || F[m] >= bv || (j & 1 && (!NAV[cy * W + a] || !NAV[c * W + cx]))) continue; b = m; bv = F[m]; } if (b < 0) break; const nx = (b % W + 0.5) * T, ny = (Math.floor(b / W) + 0.5) * T; if (i && !this.fits(z.x, z.y, nx, ny, 0)) break; k = b; n = bv; x = nx; y = ny; } }
    const now = this.room.time; if (Math.hypot(z.x - g.px, z.y - g.py) > 4) { g.px = z.x; g.py = z.y; g.stuck = now; } const a = Math.atan2(y - z.y, x - z.x) + (now - g.stuck > 1.2 && now >= z.stunUntil ? (Math.floor(now * 2) & 1 ? 1 : -1) * 0.9 : 0); if (now - g.stuck > 2.4) g.stuck = now;
    let b = 0, bs = -9; for (const q of DIR) { let v = (q[0] * Math.cos(a) + q[1] * Math.sin(a)) / Math.hypot(q[0], q[1]); if (v < 0) continue; if (map.circleBlocked(z.x + q[0] * 3, z.y + q[1] * 3, CFG.PLAYER_R)) v -= 1.2; if (v > bs) { bs = v; b = q[2]; } } this.input(g, b | run, Math.atan2(to.y - z.y, to.x - z.x));
  }
  // 身體直直走過去會不會撞到東西（矮家具不擋視線，但是會擋人）；near = 離終點多近就不用再看（目標坐在位子上）
  fits(x0, y0, x1, y1, near) { const m = this.room.map, d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 5); for (let i = 1; i <= n; i++) { const k = i / n; if (d * (1 - k) < near) break; if (m.circleBlocked(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k, CFG.PLAYER_R + 0.3)) return false; } return true; }

  // 粉鑽被通緝：警衛長問過老闆才親自過來，從最近的樓梯或電梯走出來
  sendWarden(p) { const g = this.guards.find((q) => q.post >= 0 && C.npcs[q.post].name === '警衛長'); if (!g || !g.z.alive || g.mode === 'chase') return; const F = C.floorAt(p.x, p.y); if (!F) return; if (C.floorAt(g.z.x, g.z.y) !== F) { let b = null, bd = 1e9; for (const l of C.links) { if (l.f !== F.i || !(l.lift || l.walk)) continue; const x = l.land ? (F.at[0] + l.land[0]) * T : l.box.x + l.box.w / 2, y = l.land ? (F.at[1] + l.land[1]) * T : l.box.y + l.box.h / 2, d = Math.hypot(x - p.x, y - p.y); if (d < bd) { bd = d; b = { x, y }; } } if (!b) return; g.z.x = b.x; g.z.y = b.y; g.z.hFrom = this.room.tick; } this.alert(g, p); }
  // 開門：追人、請人、回崗位的警衛走近就開（小黑屋、金庫、上鎖的包廂不開）
  doorsFor(near, D) { for (const g of this.guards) { const z = g.z; if (!z.alive || g.mode === 'usher' || (g.mode === 'calm' && !g.boss && (g.post < 0 || Math.hypot(z.x - g.home.x, z.y - g.home.y) < 7))) continue; for (const d of this.c.perFloor[g.f]) if (!/^cell/.test(d.b) && d.kind !== 'vault' && d.kind !== 'brick' && !this.c.locked.has(d.i) && gap(d.leafBox, z.x, z.y) < D.near * 0.7) near.add(d.i); } for (const i of this.forced.keys()) near.add(i); for (const [i, u] of this.bricks) { if (this.room.time < u) near.add(i); else this.bricks.delete(i); } }

  // ------------------------------------------------------------------ 抓到了：罰金或小黑屋
  arrest(p, g) {
    this.c.pit.up(p); this.c.lounge.up(p); const s = this.st(p), now = this.room.time, fine = Math.round(this.cfg.fine * s.stars * (s.lv >= RULES.fine.lv ? RULES.fine.mult : 1)), aside = s.lv === 5 || s.lv === 6 ? 1 : 0; s.rest = null; s.work = null; s.held = { until: now + this.cfg.choose, fine, by: g.z.id }; s.grab = 0; s.dg = 0; this.sheath(p); s.armed = false; this.room.releaseAll(p); p.swing = null; p.kvx = p.kvy = 0; p.chold = null; p.hw = null; p.grip = null; s.ver = 0; this.c.ver++;
    this.c.nook.heard('arrest', p); this.room.events.push(['cb', p.id, g.z.id, fine, Math.round(p.x), Math.round(p.y), aside]);
  }
  settle(p, pay) { const s = this.st(p); if (!s.held) return false; if (pay && s.chips < s.held.fine) return false; const fine = s.held.fine; s.held = null; s.stars = 0; s.grace = this.room.time + this.cfg.grace; s.ver = 0; this.c.ver++; if (pay) { s.chips -= fine; s.paidFor = fine; this.room.events.push(['cy', p.id, 1, fine]); } else { this.room.events.push(['cy', p.id, 0, this.cfg.jail]); this.lock(p); } return true; }
  lock(p) { const s = this.st(p), n = (id) => { let k = 0; for (const q of this.room.players.values()) if (q.cz && q.cz.jail && q.cz.jail.cell === id) k++; return k; }, cell = n('cell1') <= n('cell2') ? 'cell1' : 'cell2', r = C.byId[cell].rects[0], F = C.floors[C.byId[cell].f]; this.c.move(p, (F.at[0] + (r[0] + r[2] + 1) / 2) * T, (F.at[1] + r[1] + 1.6) * T, 5, null, 0); s.jail = { until: this.room.time + this.cfg.jail, cell, dig: 0, at: 0 }; s.in = true; s.armed = false; }
  release(p) { const s = this.st(p); s.jail = null; s.stars = 0; s.grace = this.room.time + this.cfg.grace; s.ver = 0; this.c.ver++; const F = C.floors[0]; this.c.move(p, (F.at[0] + 75) * T, (F.at[1] + 86.4) * T, 6, null, 0); }
  // 挖鬆動的磚。V0.58：磚後面是上一個人挖到一半的洞，再挖一陣子才通；沒挖完的進度留給下一個人
  need(j) { return this.cfg.dig + this.c.nook.holeOf(j.cell); }
  dig(p, d) { const s = this.st(p), now = this.room.time; if (!s.jail || now < s.jail.at) return true; const J = s.jail, need = this.need(J); J.at = now + this.cfg.digEvery; J.dig++; s.ver = 0; if (J.dig > this.cfg.dig) this.c.nook.scoop(J.cell); if (J.dig === this.cfg.dig) this.c.nook.tell(p, 'hole'); const n = J.dig > this.cfg.dig ? this.need(J) - this.cfg.dig + J.dig : need; this.room.events.push(['cd', p.id, J.dig, n, d.i]); if (J.dig >= this.cfg.dig && this.c.nook.holeOf(J.cell) <= 0) { this.bricks.set(d.i, now + 9); J.dig = 0; this.c.nook.tunnel[J.cell] = 0; } return true; }
  // 請出去：送到那一區門外、他進得去的那一邊
  usher(p, A) { const s = this.st(p); let to = null, bd = 1e9; for (const d of C.doors) { if (!d.shut || d.b !== A.id || !C.byId[d.a] || C.byId[d.a].gate > s.lv) continue; const b = d.leafBox, x = b.x + b.w / 2 - (d.axis === 'x' ? d.side * 30 : 0), y = b.y + b.h / 2 - (d.axis === 'y' ? d.side * 30 : 0), k = Math.hypot(x - p.x, y - p.y); if (k < bd) { bd = k; to = { x, y }; } } if (!to) { const F = C.floors[0]; to = { x: (F.at[0] + 75) * T, y: (F.at[1] + 86.4) * T }; } this.room.releaseAll(p); s.grace = this.room.time + this.cfg.grace; this.c.move(p, to.x, to.y, 7, null, 0); }

  // 換裝：要付錢、沒有警衛正在看著
  dress(p) { const s = this.st(p), now = this.room.time; if (s.dg) return 4; if (s.stars && now - s.seenAt < 1.2) return 3; if (s.chips < this.cfg.dress) return 1; s.chips -= this.cfg.dress; s.dg = now + this.cfg.dressed; this.sheath(p); s.ver = 0; this.c.ver++; return 0; }
}
module.exports = { Law, isHarmful, navOf, cellsOf, spread, POSTS, BEATS, KINDS };
