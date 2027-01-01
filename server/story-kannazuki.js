'use strict';
/*
 * PIXEL ARENA V0.70 - 劇本《神無月》的演出（引擎在 server/story.js，地圖在 shared/shrine.js，字在 server/story-kannazuki-text.js）
 *
 * 一個人玩。一天一個 generator（server/story-kannazuki-days.js），另外幾段在 server/story-kannazuki-night.js；這個檔案是每天都用得到的規則：
 *   疑心    add(s, 多少, 為什麼)：0 ~ 100。caught(s, 為什麼) → 從當天開頭重來（main）
 *   感應    sense(s)：她停下來、閉上眼，過兩秒看本殿裡有沒有人。平常每一秒擲一次，離開越久越容易遇到（rollSense）；儀式的時候一定會有（come）
 *   看穿    scan(s)：一道光繞一圈，柱子擋得住
 *   顯靈    Q 風（wind）、E 燈（lamp）、C 收（gather）、左鍵黑泥（spit）；籤和供品是按 F 的地方
 *   對話    talk(s, [一段…])：選項有姿態，讀過的文件會多一個選項
 *   作息    routine(s, [[去哪裡, 姿勢, 幾秒, 自言自語, 面向, 多快], …])
 * 座標一律是「格」，方向是度數（0 = 右、90 = 下、180 = 左、-90 = 上）；m.xxx 裡存的位置是像素。
 *
 * 快照 sy.kz（只送有變的；這一份整個一起換）：
 *   d 第幾天（0 起）, s 疑心, w [0 沒事 / 1 她閉上眼了 / 2 在 / 3 不在, 第幾次], a 離開本殿幾秒, h 1 = 在本殿裡, k 1 = 四個鍵現在能用
 *   mu 地上的黑泥 [[x, y, 大小], …], ob 東西 [[代號, 種類, x, y, 壞了嗎], …], of 供品 [[種類, x, y], …], ln 光 [[種類（1 鏡子 2 看穿）, x, y, 角度, 多長, 半個張角, 1 = 還在聚], …]
 *   bl 掛著的鈴 [[x, y], …], be 要搖鈴的那一下 [第幾下, 幾秒後], kg 舞的中央 [x, y, 半徑], mo 1 = 有月光, st 上方第二條（0 ~ 100）, hp [生命, 上限], fo 對手 [[編號, 剩幾成], …], film [過場, 參數, 第幾次], rg 1 = 現在該搖鈴
 * 事件 ['sy', 0, 'kz', 種類, …]：'sus' 變多少, 為什麼（字）, 現在多少 ／ 'wind' x, y, 角度 ／ 'lamp' 第幾盞, 亮不亮 ／ 'shot' 編號, x, y, 角度, 多遠 ／ 'splat' 編號, x, y, 1 = 打中了 ／ 'gather' x, y, [[x, y], …] ／ 'ring' x, y, 第幾個 ／
 *   'eat' 種類, x, y ／ 'beat' 第幾下, 0 好 1 差一點 2 沒中 ／ 'hurt' x, y ／ 'boom' x, y ／ 'pop' x, y, 種類（對手散掉） ／ 'break' x, y, 種類 ／ 'flash' ／ 'seen' x, y
 */
const CFG = require('../shared/config.js');
const MAP = require('../shared/shrine.js');
const { POSE: P, FILM, REEL, SKIP, get: scriptOf } = require('../shared/story.js');
const TX = require('./story-kannazuki-text.js');

const T = CFG.TILE, DT = CFG.DT, IN = CFG.IN, SPOT = MAP.SPOT, LAMPS = MAP.LAMPS;
const ALLOW = IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.FIRE, WALK = 50;
const scenes = scriptOf('kannazuki').scenes.map(s => s.id);
const DAY_OF = scenes.map(id => +id[2] - 1), PART_OF = scenes.map(id => (id[3] === 'b' ? 1 : 0));

// ------------------------------------------------------------------ 數字（要調難度改這裡）
const RULE = {
  low: 15, own: -5, miss: 10, sway: 5, skipDay: -10,       // 對話的姿態；跳過的日子
  away: 10, quiet: 10, roll: 0.005, rise: 0.0007, rollMax: 0.055, back: 15, tell: 2.2,      // 感應：沒在 +10（連續就加倍）；離開幾秒內不會、每秒的機會、每多一秒多多少、最高、兩次至少隔幾秒、閉眼多久
  near: 42, outside: 150,                                  // 在境內離她多近會被感覺到；在外面離她多近會被看到（像素）
  hot: 40, guard: 70, full: 100, redo: 60,                 // 第一階、第二階、滿、重來的時候最多從多少開始
  mirror: 12, mirrorGap: 2.5, meat: 20, left: 5, ring: 5, center: 5, beat: 5, beatMax: 5, moon: 5, mud: 25, stain: 8, seen: 15, stolen: 10, deer: 30,
  mudNear: 200, moonFar: 210, helpNeed: 2, calm: 50        // 最後用的兩個門檻
};
const WIND = { gap: 0.55, reach: 112, half: 0.72 }, SPIT = { gap: 0.36, speed: 250, reach: 150, dmg: 13, burst: 15, max: 46 }, GATHER = { gap: 0.5, reach: 50 };

const cast = {
  self: { name: '你', char: 'st_kaze' }, miko: { name: '巫女', char: 'st_miko' },
  saeki: { name: '佐伯爺爺', char: 'st_saeki' }, natsu: { name: '小夏', char: 'st_natsu' }, haruka: { name: '遙', char: 'st_haruka' }, mori: { name: '郵差', char: 'st_mori' }, gonzo: { name: '權藏', char: 'st_gonzo' }, deer: { name: '神使', char: 'st_deer' }
};
['saeki', 'natsu', 'haruka', 'mori', 'haruka', 'mori', 'gonzo', 'natsu'].forEach((k, i) => { cast['c' + i] = { name: '鎮民', char: cast[k].char }; });
for (let i = 0; i < 12; i++) cast['imp' + i] = { name: '小詭異', char: 'st_imp' };
for (let i = 0; i < 5; i++) cast['andon' + i] = { name: '提燈', char: 'st_andon' };
for (let i = 0; i < 2; i++) cast['brute' + i] = { name: '大詭異', char: 'st_brute' };
const FOLK = ['saeki', 'natsu', 'haruka', 'mori', 'gonzo', 'c0', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'];
const roles = { lead: 'self', mate: 'self' }, roleOf = { self: 'lead' };

// ------------------------------------------------------------------ 小工具
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const me = s => s.person('lead');
const px = q => [q[0] * T, q[1] * T];
const any = l => l[Math.floor(Math.random() * l.length)];
const bend = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; };
const inHall = p => !!p && MAP.inside(MAP.HALL, p.x / T, p.y / T);
const inGrounds = p => !!p && MAP.inside(MAP.GROUNDS, p.x / T, p.y / T);
const onStage = p => !!p && MAP.inside(MAP.STAGE, p.x / T, p.y / T);
const far = (p, x, y) => Math.hypot(p.x - x, p.y - y);
const up = (s, key) => { const a = s.actors.get(key); return !!a && a.p.alive; };
const kz = (s, ...a) => s.emit(null, 'kz', ...a);
const note = (s, t) => s.set(null, { note: t || '' });
const know = (s, key) => { const p = me(s); return !!p && p.sy.docs.some(d => (TX.KNOW[d[0]] || []).indexOf(key) >= 0 || (d[0].indexOf('diary:') === 0 && diaryKnows(d[0], key))); };
function diaryKnows(id, key) { const n = Math.min(4, parseInt(id.slice(6), 10) || 0); for (let i = 1; i <= n; i++) if (TX.KNOW['diary:' + i].indexOf(key) >= 0) return true; return false; }
function clear(s, x0, y0, x1, y1) { return s.map.lineOfSight(x0, y0, x1, y1); }
// 她（或別人）看不看得到這個位置
function sees(s, key, x, y, r) { const p = up(s, key) ? s.body(key) : null; return !!p && far(p, x, y) < r && clear(s, p.x, p.y, x, y); }

// ------------------------------------------------------------------ 疑心
function add(s, n, why) {
  const m = s.mem; if (!n || m.caught || m.calm) return;
  const was = m.sus; m.sus = clamp(Math.round(m.sus + n), 0, RULE.full);
  if (m.sus !== was || n > 0) kz(s, 'sus', n, TX.WHY[why] || '', m.sus);
  if (m.sus >= RULE.full) caught(s, 'full');
}
function caught(s, why) { const m = s.mem; if (!m.caught) { m.caught = why; s.cos.forEach(h => { if (h !== s.main) s.stop(h); }); } }

// ------------------------------------------------------------------ 感應、看穿
function* sense(s, o) {
  const m = s.mem, a = s.actors.get('miko'); o = o || {}; if (!a || !a.p.alive || m.sensing) return here(s);
  const t = o.t || RULE.tell, back = a.pose; m.sensing = true;
  a.hold = s.clock + t + 0.4; a.pose = P.SENSE; m.w = [1, ++m.wn]; s.sfx(null, 'kz:sense');
  yield t;
  const ok = o.at ? o.at() : here(s); m.lastSense = s.clock;
  if (ok) { m.streak = 0; m.w = [2, m.wn]; } else { m.streak++; m.w = [3, m.wn]; add(s, RULE.away * Math.pow(2, m.streak - 1), 'away'); s.bubble('miko', TX.MUTTER.sense[Math.min(2, m.streak - 1)], 2.4); }
  yield 0.5; if (up(s, 'miko')) a.pose = back; m.sensing = false;
  s.run((function* () { const n = m.wn; yield 1; if (m.wn === n) m.w = [0, n]; })());
  return ok;
}
const here = s => inHall(me(s));
function startSense(s) { if (!s.mem.sensing) s.run(sense(s)); }
// 平常的那一種：每一秒擲一次
function rollSense(s) {
  const m = s.mem, p = me(s), a = s.actors.get('miko'); if (!m.senseOn || m.busy || m.sensing || !p || !up(s, 'miko')) return;
  if (here(s)) { m.away = 0; if (m.streak > 0 && s.clock - m.lastSense > RULE.back && Math.random() < 0.05) startSense(s); return; }
  m.away++;
  if (s.clock - m.lastSense < RULE.back) return;
  if (inGrounds(p) && far(p, a.p.x, a.p.y) < RULE.near) { s.bubble('miko', any(TX.MUTTER.near), 1.6); startSense(s); return; }
  if (m.away > RULE.quiet && Math.random() < Math.min(RULE.rollMax, RULE.roll + (m.away - RULE.quiet) * RULE.rise) * (m.sus >= RULE.hot ? 1.3 : 1)) startSense(s);
}
/*
 * 她的視線繞一圈：先往一個方向聚起來（看得到往哪邊），再轉。o: { from 從哪裡開始（度）, span 轉多少度, sec 幾秒, len 多長 }。柱子、牆擋得住
 */
function* scan(s, o) {
  const m = s.mem, a = s.actors.get('miko'); o = Object.assign({ from: -90, span: 360, sec: 5.4, len: 168, half: 0.2 }, o); if (!a || !a.p.alive) return;
  const dir = o.dir || (Math.random() < 0.5 ? 1 : -1), a0 = o.from * Math.PI / 180, total = o.span * Math.PI / 180 * dir, back = a.pose;
  a.pose = P.SCAN; a.hold = s.clock + o.sec + 2; s.sfx(null, 'kz:charge');
  m.beam = { x: a.p.x, y: a.p.y, a: a0, len: o.len, half: o.half, wait: 1 }; a.want = a0;
  yield 1.3; m.beam.wait = 0; s.sfx(null, 'kz:beam');
  for (const t0 = s.clock; ;) {
    const k = Math.min(1, (s.clock - t0) / o.sec); m.beam.a = a0 + total * k; a.want = m.beam.a;
    if (k >= 1) break; yield DT;
  }
  m.beam = null; if (up(s, 'miko')) a.pose = back; a.hold = s.clock + 0.3;
}
// 儀式之後多待一下：疑心高才會
function* linger(s) { const m = s.mem; if (m.sus < RULE.hot) return; s.pose('miko', 0); s.bubble('miko', '……', 1.6); yield 1.2; yield* sense(s); yield 0.6; yield* scan(s, { from: any([-90, 0, 180]) }); yield 0.5; }

// ------------------------------------------------------------------ 作息
function halt(s) { const m = s.mem; if (m.rt) { s.stop(m.rt); m.rt = null; } const a = s.actors.get('miko'); if (a) { a.path = null; if (!m.sensing) a.pose = 0; a.item = 0; } }
function routine(s, steps, loop) {
  const m = s.mem; halt(s);
  m.rt = s.run((function* () {
    do for (const q of steps) {
      const to = typeof q[0] === 'string' ? SPOT[q[0]] : q[0]; if (!up(s, 'miko')) return;
      if (m.sensing) yield () => !m.sensing;
      yield* s.walk('miko', to[0], to[1], q[5] || WALK);
      if (q[4] !== undefined) s.look('miko', q[4]);
      if (m.sensing) yield () => !m.sensing;
      s.pose('miko', q[1] || 0);
      if (q[3] && Math.random() < 0.75) s.bubble('miko', any(TX.MUTTER[q[3]] || [q[3]]), 2.6);
      if (q[6]) q[6]();
      yield q[2] || 0.1;
      if (!m.sensing && !q[6]) s.pose('miko', 0);
    } while (loop);
  })());
}
// 每天早上都差不多的那幾件事
const CHORES = {
  morning: [[[20.2, 39], 0, 1], [[32, 50], P.SWEEP, 9, 'sweep', 60], [[34, 56], P.SWEEP, 9, 'sweep', 110], [[21.5, 55.2], P.WIPE, 7, 'water', -90], [[15.6, 47.6], P.HANG, 9, 'hang', -90], [[19.6, 47.4], P.WIPE, 4], ['office', 0, 1], [[16.6, 37], P.SEIZA, 9, 'office', 180]],
  noon: [[[33, 66], P.SWEEP, 8, 'sweep', 90], [[33, 58.6], P.SWEEP, 8, 'sweep', 90], [[46.6, 40.4], P.ROPE, 9, 'rope', -50], [[41.2, 51], P.WIPE, 6, null, -90], [[44.2, 47.9], 0, 4, null, -90], ['office', 0, 1], [[16.6, 37], P.SEIZA, 8, 'office', 180]],
  evening: [[[30, 50], 0, 2, null, 180], [[30, 54.4], 0, 2, null, 180], [[36, 58.4], 0, 2, null, 0], [[36, 54.4], 0, 2, null, 0], [[36, 50], 0, 2, null, 0], ['office', 0, 1], [[18.6, 36], P.WIPE, 9, null, -90]]
};

// ------------------------------------------------------------------ 四種顯靈
function wind(s, p) {
  const m = s.mem; if (s.clock < m.qT || !m.free) return; m.qT = s.clock + WIND.gap;
  const c = Math.cos(p.aim), n = Math.sin(p.aim), hit = (x, y, r, close) => { const dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy); return d < (close || 20) || (d < r && Math.abs(bend(p.aim, Math.atan2(dy, dx))) < WIND.half); };
  kz(s, 'wind', Math.round(p.x), Math.round(p.y), Math.round(p.aim * 100) / 100); s.sfx(null, 'kz:wind', p.x / T, p.y / T);
  for (const b of bellsOf(s)) if (hit(b.x, b.y, b.id === 'suzu' ? 150 : WIND.reach, 30)) ring(s, b);
  for (const o of m.push) if (hit(o.x, o.y, WIND.reach)) { const d = Math.max(20, far(p, o.x, o.y)), f = 150 * (1 - d / 190); o.vx += c * f; o.vy += n * f; if (o.on) o.on(); }
  for (const a of s.actors.values()) if (a.foe2 && a.p.alive && hit(a.p.x, a.p.y, WIND.reach)) { a.kx = c * 120 / a.foe2.w; a.ky = n * 120 / a.foe2.w; a.stun = s.clock + 0.35; }
  MAP_LAMPS(s).forEach((l, i) => { if (!l.out && far(p, l.x, l.y) < 40 && hit(l.x, l.y, 40, 14)) douse(s, i, true); });
  if (m.onWind) m.onWind(p);
  const b = s.reach(p, 8); if (b && b.page) b.use(p);      // 翻開書頁
}
function MAP_LAMPS(s) { return s.map.lamps.map((l, i) => ({ x: l.x, y: l.y, kind: l.kind, out: s.world.out.indexOf(i) >= 0 })); }
function douse(s, i, off) { const l = s.map.lamps[i], was = s.world.out.indexOf(i) >= 0; if (!l || was === off) return; s.world.out = off ? s.world.out.concat([i]) : s.world.out.filter(k => k !== i); kz(s, 'lamp', i, off ? 0 : 1); s.sfx(null, off ? 'blow' : 'kz:lit', l.x / T, l.y / T); if (s.mem.onLamp) s.mem.onLamp(i, !off); }
function lamp(s, p) {
  const m = s.mem; if (s.clock < m.eT || !m.free) return; m.eT = s.clock + 0.35; let best = -1, bd = 92;
  if (m.seals && m.unseal) { const b = m.seals.find(q => q.on && far(p, q.x, q.y) < 62); if (b) { m.unseal(b); return; } }      // 場上另外放的火先
  MAP_LAMPS(s).forEach((l, i) => { if (l.kind === 'street' || l.kind === 'vend' || l.kind === 'hearth') return; const d = far(p, l.x, l.y), a = Math.abs(bend(p.aim, Math.atan2(l.y - p.y, l.x - p.x))); const q = d + (d > 26 ? a * 26 : 0); if (d < 92 && q < bd) { bd = q; best = i; } });
  if (best >= 0) douse(s, best, s.world.out.indexOf(best) < 0);
}
// 黑泥：往準心甩出去，落地留一灘
function spit(s, p) {
  const m = s.mem; if (s.clock < m.fT || !m.free) return; m.fT = s.clock + SPIT.gap; const id = ++m.shotN;
  m.shots.push({ id, x: p.x + Math.cos(p.aim) * 8, y: p.y + Math.sin(p.aim) * 8, c: Math.cos(p.aim), n: Math.sin(p.aim), left: SPIT.reach });
  kz(s, 'shot', id, Math.round(p.x), Math.round(p.y), Math.round(p.aim * 100) / 100, SPIT.reach); s.sfx(null, 'kz:spit', p.x / T, p.y / T); smell(s, p.x, p.y);
}
// 用了黑泥：她在附近、或有人看到
function smell(s, x, y) {
  const m = s.mem; if (m.alone) return;
  if (up(s, 'miko') && s.clock > m.smellT && (sees(s, 'miko', x, y, RULE.mudNear) || far(s.body('miko'), x, y) < 84)) { m.smellT = s.clock + 2; add(s, RULE.mud, 'mud'); s.bubble('miko', '……這個味道。', 2.2); return; }
  for (const k of FOLK) if (s.clock > m.seenT && sees(s, k, x, y, 170)) { m.seenT = s.clock + 4; startled(s, k); return; }
}
function startled(s, k) { const q = s.body(k); add(s, RULE.seen, 'seen'); kz(s, 'seen', Math.round(q.x), Math.round(q.y)); s.pose(k, P.STARTLE); s.bubble(k, '那、那是什麼……！', 2.4); s.run((function* () { yield 2.6; if (up(s, k)) s.pose(k, 0); })()); if (s.mem.onSeen) s.mem.onSeen(k); }
function splat(s, x, y, r) { const m = s.mem; for (const q of m.mud) if (Math.hypot(q.x - x, q.y - y) < 9) { q.r = Math.min(9, q.r + 1); return; } m.mud.push({ x: Math.round(x), y: Math.round(y), r: r || 5 }); if (m.mud.length > SPIT.max) m.mud.shift(); }
function gather(s, p) {
  const m = s.mem; if (s.clock < m.cT || !m.free) return; m.cT = s.clock + GATHER.gap;
  const near = m.mud.filter(q => far(p, q.x, q.y) < GATHER.reach); if (!near.length) { kz(s, 'gather', Math.round(p.x), Math.round(p.y), []); return; }
  m.mud = m.mud.filter(q => near.indexOf(q) < 0); kz(s, 'gather', Math.round(p.x), Math.round(p.y), near.map(q => [q.x, q.y])); s.sfx(null, 'kz:gather', p.x / T, p.y / T);
  if (m.fight) p.hp = Math.min(p.maxHp, p.hp + near.length * 2); else smell(s, p.x, p.y);
}

// ------------------------------------------------------------------ 鈴
function bellsOf(s) { const b = SPOT.suzu, l = [{ id: 'suzu', x: b[0] * T, y: b[1] * T }]; if (s.mem.stageBell) l.push({ id: 'stage', x: SPOT.stage[0] * T, y: 48.6 * T }); return l.concat(s.mem.bells); }
function ring(s, b) {
  const m = s.mem; kz(s, 'ring', Math.round(b.x), Math.round(b.y), b.id === 'suzu' ? 0 : 1); s.sfx(null, b.id === 'suzu' ? 'kz:suzu' : 'kz:bell', b.x / T, b.y / T);
  m.rings.push([s.clock, b.id]); if (m.onRing) m.onRing(b); else if (b.id !== 'suzu' && b.id !== 'stage' && up(s, 'miko') && !m.busy) startSense(s);
}
// 疑心高的時候，本殿四周多掛幾個鈴：用跑的經過就會響
const HANG = [[32, 46.4], [34, 46.4], [24.4, 37.9], [24.4, 39.6], [42.6, 37.9], [42.6, 39.6]];
function hangBells(s, list) { s.mem.bells = (list || HANG).map((q, i) => ({ id: 'b' + i, x: q[0] * T, y: q[1] * T, t: 0 })); }

// ------------------------------------------------------------------ 儀式
function* come(s, o) {
  const m = s.mem; o = o || {}; halt(s); m.busy = true; if (m.sensing) yield () => !m.sensing;
  const a = s.actor('miko'); if (!a.p.alive) s.actor('miko', 20.4, 38.9, 0);
  a.pose = o.tray ? P.TRAY : 0; note(s, '巫女往本殿走過來了'); s.sfx(null, 'kz:geta', a.p.x / T, a.p.y / T);
  yield* s.walk('miko', 33, 48.8, 56); yield 0.3; s.pose('miko', P.BOW); yield 0.8; s.pose('miko', o.tray ? P.TRAY : 0);
  yield* s.walk('miko', SPOT.seat[0], SPOT.seat[1] + 2, 48); yield* s.walk('miko', SPOT.seat[0], SPOT.seat[1], 40); s.look('miko', -90); s.pose('miko', P.SEIZA); note(s);
  for (let n = 0; ; n++) {
    if (yield* sense(s, { t: 1.8 })) break;
    yield 0.8; s.bubble('miko', n ? '……。' : '又跑出去吹風。', 2.2);
    yield s.until(() => here(s), 13); if (here(s)) { yield 0.6; break; }
  }
  s.pose('miko', P.SEIZA); checkLeft(s);
}
function checkLeft(s) { const m = s.mem; if (m.offer.some(q => q.good && !q.soft)) { add(s, RULE.left, 'left'); s.bubble('miko', '怎麼沒動？', 2); } m.offer = []; }
function* go(s, to) { const m = s.mem; s.pose('miko', 0); m.busy = false; const q = to || [33, 49]; yield* s.walk('miko', q[0], q[1], 54); }
// 祝詞：念完拍兩下手，等鈴
function* norito(s, kind, o) {
  const m = s.mem; o = o || {}; let L = TX.NORITO[kind]; if (o.short) L = [L[0], L[L.length - 1]];
  m.rings = []; let early = false; s.pose('miko', P.BOW); s.sfx(null, 'kz:norito'); m.onRing = () => { if (!early) { early = true; add(s, RULE.ring, 'early'); s.bubble('miko', TX.RING.early[0], 1.8); } };
  for (const t of L) yield* s.say({ who: 'miko', text: t }, { time: 2.9, gap: 0.3 });
  s.pose('miko', P.CLAP); for (let i = 0; i < 2; i++) { s.sfx(null, 'kz:clap', SPOT.seat[0], SPOT.seat[1]); yield 0.55; }
  s.pose('miko', P.SEIZA); m.rings = []; m.onRing = () => {}; m.ringT = s.clock + 7; if (o.first) note(s, '（她抬起頭，看著鈴。）');
  const n = () => m.rings.filter(q => q[1] === 'suzu').length, last = () => (m.rings.length ? m.rings[m.rings.length - 1][0] : 0);
  yield () => s.clock >= m.ringT || n() > 2 || (n() > 0 && s.clock - last() > 1.5);
  const k = n(); m.ringT = 0; m.onRing = null; note(s);
  if (!k) { add(s, RULE.ring, 'none'); yield* line(s, TX.RING.none); } else if (k === 1) yield* line(s, TX.RING.one); else if (k > 2) yield* line(s, TX.RING.many); else { if (m.heard++ < 1) yield* line(s, [TX.RING.two]); else yield 0.5; }
  return k;
}
// 放上供品：[種類, 第幾個位置, 多的設定]
function serve(s, kinds, soft) {
  const m = s.mem; kinds.forEach((k, i) => { const x = (31.9 + i * 1.1) * T, y = 35.05 * T; m.offer.push({ id: 'o' + (++m.offN), kind: k, x, y, good: k !== 'meat', soft: !!soft || k === 'rice' }); });
}
const FOOD = { sake: '酒', kaki: '柿子', rice: '飯', mochi: '餅', half: '半顆柿子', meat: '肉' };
function offerProps(s) {
  for (let i = 0; i < 4; i++) {
    const at = () => s.mem.offer[i]; s.prop('eat' + i, {
      pos: () => (at() ? [at().x / T, at().y / T + 0.6] : null), r: 20, pri: 2, text: () => (at() ? (at().kind === 'meat' ? '吃掉' : '受供　' + FOOD[at().kind]) : ''), show: () => !!at() && s.mem.free && !s.mem.busy, use: p => eat(s, p, at())
    });
  }
}
function eat(s, p, q) {
  const m = s.mem; if (!q) return;
  s.work(p, q.kind === 'meat' ? 1.8 : 0.9, 0, () => {
    m.offer = m.offer.filter(x => x !== q); kz(s, 'eat', q.kind, Math.round(q.x), Math.round(q.y)); s.sfx(null, q.kind === 'meat' ? 'kz:devour' : 'kz:sip', q.x / T, q.y / T); m.ate.push(q.kind);
    if (q.kind === 'meat') { m.meat = true; add(s, RULE.meat, 'meat'); } if (m.onEat) m.onEat(q);
  });
}

// ------------------------------------------------------------------ 對話
function* line(s, list, who) { for (const t of [].concat(list)) yield* (t[0] === '（' ? s.say({ text: t }) : s.say({ who: who || 'miko', text: t })); }
const fill = (t, v) => t.replace(/\{(\w+)\}/g, (q, k) => (v && v[k] !== undefined ? v[k] : ''));
function shuffle(l) { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
// 一段對話。o: { vars 換字, flags 這一段要不要演（when）, who 誰在說, judge(選了哪一種, 那一列) 不照疑心算的時候用 }
function* talk(s, nodes, o) {
  const m = s.mem; o = o || {}; s.hold(); m.free = false;
  for (const q of nodes) {
    if (q.when) { const no = q.when[0] === '!', k = no ? q.when.slice(1) : q.when; if (!!(o.flags && o.flags[k]) === no) continue; }
    const said = q.say.map(t => fill(t, o.vars)).filter(Boolean); let c = null; for (const t of said.slice(0, -1)) yield* line(s, t, o.who);
    const tail = said[said.length - 1]; s.run(s.say(tail[0] === '（' ? { text: tail } : { who: o.who || 'miko', text: tail }, { time: 9999, stay: () => c !== null })); yield Math.min(1.6, 0.5 + tail.length * 0.045);      // 最後一句留著，選項出現在上面
    const a = shuffle(q.a.filter(r => r[0] !== 'own' || know(s, r[3]))), L = a.map(r => [(r[0] === 'own' ? '〔' + r[4] + '〕' : '') + r[1], 0]);
    m.offerNow = a; s.offer(me(s), '', L, i => { c = i; }, 'talk'); yield () => c !== null; s.offer(me(s)); m.offerNow = null;
    const r = a[c], k = r[0]; m.said.push(k); s.sfx(null, 'kz:voice');
    if (o.judge) o.judge(k, r);
    else if (k === 'high') { yield 0.35; caught(s, 'high'); yield 99; } else if (RULE[k]) add(s, RULE[k], k);
    yield 0.25; if (r[2]) yield* line(s, r[2], o.who);
  }
  s.free(null, ALLOW); m.free = true;
}

// ------------------------------------------------------------------ 自由的時間
/*
 * o: { steps, loop 她在做什麼；least 至少幾秒才能坐著等；skip: false = 不能坐著等；until() 提早結束 }
 * 坐在神座上按 F = 等到下一件事（畫面暗一下）。回傳 true = 用等的
 */
function* free(s, sec, o) {
  const m = s.mem, t0 = s.clock; o = o || {}; s.free(null, ALLOW); m.free = true; m.busy = false; m.wait = 0; m.canWait = o.skip === false ? 0 : t0 + (o.least === undefined ? 6 : o.least); m.senseOn = o.sense !== false; m.away = 0;
  if (o.steps) routine(s, o.steps, o.loop !== false);
  yield () => !!m.wait || s.clock - t0 >= sec || (!!o.until && o.until());
  const w = !!m.wait; m.wait = 0; m.canWait = 0; if (o.keep) return w; m.senseOn = false; if (m.sensing) yield () => !m.sensing; halt(s);
  if (w) { s.hold(); s.black(null, 1, 0.5); yield 0.7; if (up(s, 'miko') && !o.stay) s.put('miko', SPOT.office[0], SPOT.office[1], 0); if (o.then) o.then(); s.black(null, 0, 0.6); yield 0.3; s.free(null, ALLOW); }
  return w;
}

// ------------------------------------------------------------------ 每天都有的地方
const DIARY_OF = [1, 2, 2, 3, 4, 5, 5];
function diaryId(s) { const n = DIARY_OF[s.mem.day]; return n < 5 ? 'diary:' + n : 'diary:5' + (s.mem.sus < 30 ? 'a' : (s.mem.sus < 60 ? 'b' : 'c')); }
function collect(s, p, id) {
  const d = doc(id), base = id.split(':')[0]; if (!d) return; const key = base === 'trace' ? id : base, had = p.sy.docs.find(x => (base === 'trace' ? x[0] : x[0].split(':')[0]) === key);
  if (!had) s.emit(p, 'got', d[0], d[1]); p.sy.docs = had ? p.sy.docs.map(x => (x === had ? d : x)) : p.sy.docs.concat([d]);
}
function common(s) {
  const m = s.mem, open = p => m.free && !m.busy && !p.sy.line;
  s.prop('throne', { x: SPOT.throne[0], y: SPOT.throne[1] + 1, r: 36, pri: 0, text: '坐著等', show: p => open(p) && m.canWait > 0 && s.clock >= m.canWait, use: () => { m.wait = 1; } });
  s.prop('book', { x: SPOT.scroll[0], y: SPOT.scroll[1], r: 22, page: 1, text: '翻開緣起書', show: open, use: p => { collect(s, p, 'engi'); s.peek(p, 'engi'); } });
  const near = () => { const a = s.actors.get('miko'); return a && a.p.alive && MAP.inside([11, 33, 21.6, 43.6], a.p.x / T, a.p.y / T); };
  s.prop('diary', { x: SPOT.desk[0], y: SPOT.desk[1], r: 22, page: 1, text: () => (near() ? '（她在屋裡）' : '翻開她的日記'), show: open, use: p => { if (near()) return; const id = diaryId(s); collect(s, p, id); s.peek(p, 'new:' + id); } });
  s.prop('ema', { x: SPOT.ema[0], y: SPOT.ema[1] + 0.3, r: 26, text: '看繪馬', show: open, use: p => s.peek(p, 'ema:' + (m.day < 2 ? 1 : (m.day < 4 ? 2 : 3)) + ':' + m.help) });
  for (const k in TX.TRACE) s.prop('t:' + k, { x: SPOT[k][0], y: SPOT[k][1], r: 30, text: '看一看', show: open, use: p => { collect(s, p, 'trace:' + k); s.peek(p, 'trace:' + k); } });
  offerProps(s);
}
// 鎮邊的兩個人聊天：走近了才聽得到
function gossip(s, di) {
  const L = TX.RUMOR[di], m = s.mem; if (!L) return; s.actor('haruka', 31.4, 84.6, 20); s.actor('mori', 33.2, 85.1, 190);
  m.talk2 = s.run((function* () { for (;;) { yield () => up(s, 'haruka') && !!me(s) && far(me(s), 32.3 * T, 84.8 * T) < 130; for (const q of L) { if (!up(s, 'haruka')) return; s.bubble(q[0], q[1], 2.9); yield 3.1; } yield 14; } })());
}

// ------------------------------------------------------------------ 每一格
function tick(s) {
  const m = s.mem, p = me(s); if (!p || !m.live || m.caught) return;
  const C = s.clock; p.hpShow = 0;
  for (const q of m.shots) {                                 // 甩出去的黑泥
    q.left -= SPIT.speed * DT; const x = q.x + q.c * SPIT.speed * DT, y = q.y + q.n * SPIT.speed * DT; let hit = !clear(s, q.x, q.y, x, y) || q.left <= 0, foe = null;
    for (const a of s.actors.values()) if (a.foe2 && a.p.alive && Math.hypot(a.p.x - x, a.p.y - y) < 7 + a.foe2.r) { foe = a; hit = true; break; }
    if (!hit) for (const o of m.junk) if (!o.broke && Math.hypot(o.x - x, o.y - y) < 9) { hit = true; if (m.smash) m.smash(o); break; }
    if (hit) { q.done = 1; kz(s, 'splat', q.id, Math.round(q.x), Math.round(q.y), foe ? 1 : 0); if (foe) { for (const a of Array.from(s.actors.values())) if (a !== foe && a.foe2 && a.p.alive && Math.hypot(a.p.x - q.x, a.p.y - q.y) < SPIT.burst + a.foe2.r) m.strike(a, SPIT.dmg * 0.6, q.c, q.n); m.strike(foe, SPIT.dmg, q.c, q.n); if (Math.random() < 0.3) splat(s, foe.p.x, foe.p.y + 3, 4); } else splat(s, q.x, q.y, 5); } else { q.x = x; q.y = y; }
  }
  if (m.shots.length) m.shots = m.shots.filter(q => !q.done);
  for (const o of m.push) if (o.vx || o.vy) {                // 被風推著走的東西
    const r = s.map.moveCircle(o.x, o.y, o.vx * DT, o.vy * DT, 3); if (Math.abs(r.x - o.x - o.vx * DT) > 0.05) o.vx *= -0.3; if (Math.abs(r.y - o.y - o.vy * DT) > 0.05) o.vy *= -0.3;
    o.x = r.x; o.y = r.y; const k = Math.pow(0.16, DT); o.vx *= k; o.vy *= k; if (Math.hypot(o.vx, o.vy) < 3) o.vx = o.vy = 0;
  }
  const a = s.actors.get('miko'), her = a && a.p.alive ? a.p : null, run = p.sprinting;
  if (m.beam && !m.beam.wait && !m.calm) { const b = m.beam, d = far(p, b.x, b.y); if (d < b.len && Math.abs(bend(b.a, Math.atan2(p.y - b.y, p.x - b.x))) < b.half + 4 / Math.max(8, d) && clear(s, b.x, b.y, p.x, p.y)) { kz(s, 'seen', Math.round(p.x), Math.round(p.y)); caught(s, 'scan'); return; } }
  for (const b of m.bells) if (run && p.moving && C > b.t && far(p, b.x, b.y) < 17) { b.t = C + 2.5; ring(s, b); }
  if (m.mirror) {
    const q = m.mirror; if (q.held && her) { q.x = her.x + Math.cos(her.aim) * 9; q.y = her.y + Math.sin(her.aim) * 9; q.a = her.aim; }
    const d = far(p, q.x, q.y); if (C > q.t && d < q.len && Math.abs(bend(q.a, Math.atan2(p.y - q.y, p.x - q.x))) < q.half && clear(s, q.x + Math.cos(q.a) * 4, q.y + Math.sin(q.a) * 4, p.x, p.y)) { q.t = C + RULE.mirrorGap; add(s, RULE.mirror, 'mirror'); kz(s, 'flash'); s.sfx(null, 'kz:glint'); smell(s, -999, -999); for (const k of FOLK) if (sees(s, k, p.x, p.y, 90)) { startled(s, k); break; } }
  }
  if (m.dance) { const q = m.dance; q.in = far(p, q.x, q.y) < q.r; if (q.in) { q.t += DT; if (q.t >= 0.7) { q.t = 0; add(s, RULE.center, 'center'); kz(s, 'hurt', Math.round(p.x), Math.round(p.y)); s.sfx(null, 'kz:purge'); } } else q.t = Math.max(0, q.t - DT); }
  if (m.onTick) m.onTick(p);
  if (C < m.slowT) return; const el = C - m.slowT + 0.25; m.slowT = C + 0.25; void el;      // 以下每 0.25 秒一次
  if (her && !m.calm) {
    if (!inGrounds(p) && !inGrounds(her) && !m.busy && far(p, her.x, her.y) < RULE.outside && clear(s, p.x, p.y, her.x, her.y)) { kz(s, 'seen', Math.round(p.x), Math.round(p.y)); caught(s, 'away'); return; }
    if (m.moon && !m.alone && !MAP.shaded(s.map, p.x, p.y) && sees(s, 'miko', p.x, p.y, RULE.moonFar)) { m.expo += 0.25; if (m.expo >= 1) { m.expo = 0; add(s, RULE.moon, 'moon'); } } else m.expo = Math.max(0, m.expo - 0.1);
    if (C > m.stainT) for (const q of m.mud) if (Math.hypot(q.x - her.x, q.y - her.y) < 96 && clear(s, q.x, q.y, her.x, her.y)) { m.stainT = C + 3; m.mud = m.mud.filter(x => Math.hypot(x.x - q.x, x.y - q.y) > 20); add(s, RULE.stain, 'stain'); s.bubble('miko', TX.MUTTER.mud[Math.min(2, m.stained++)], 2.2); break; }
  }
  if (C >= m.secT) { m.secT = C + 1; rollSense(s); }
}

// ------------------------------------------------------------------ 送給瀏覽器的那一份
function hud(s, p) {
  const m = s.mem; if (!m.live && !m.film) return null;
  const o = { d: m.day, s: m.sus, w: m.w, h: inHall(p) ? 1 : 0 }, q = m.beam, r2 = v => Math.round(v * 100) / 100;
  if (m.free && !p.sy.lock) o.k = 1; if (m.away > 3 && m.senseOn) o.a = Math.floor(m.away / 2) * 2;
  if (m.mud.length) o.mu = m.mud.map(z => [z.x, z.y, z.r]);
  const ob = m.push.map(z => [z.id, z.kind, Math.round(z.x), Math.round(z.y), 0]).concat(m.junk.map(z => [z.id, z.kind, z.x, z.y, z.broke ? 1 : 0]), m.things.map(z => [z.id, z.kind, z.x, z.y, 0]), (m.seals || []).map(z => [z.id, 'seal', z.x, z.y, z.on ? 0 : 1])); if (ob.length) o.ob = ob;
  if (m.offer.length) o.of = m.offer.map(z => [z.kind, Math.round(z.x), Math.round(z.y)]);
  const ln = []; if (m.mirror) { const z = m.mirror; ln.push([1, Math.round(z.x), Math.round(z.y), r2(z.a), z.len, z.half, 0]); } if (q) ln.push([2, Math.round(q.x), Math.round(q.y), r2(q.a), q.len, q.half, q.wait]); if (ln.length) o.ln = ln;
  if (m.bells.length) o.bl = m.bells.map(z => [Math.round(z.x), Math.round(z.y)]);
  if (m.beat) o.be = m.beat; if (m.dance) o.kg = [Math.round(m.dance.x), Math.round(m.dance.y), m.dance.r]; if (m.moon) o.mo = 1; if (m.ringT) o.rg = 1;
  if (m.fight) { o.hp = [Math.ceil(p.hp), p.maxHp]; o.st = Math.round(m.seat * 100); const f = []; for (const a of s.actors.values()) if (a.foe2 && a.p.alive) f.push([a.p.id, Math.ceil(a.hp / a.foe2.hp * 10)]); if (f.length) o.fo = f; }
  if (m.film) o.film = m.film;
  return o;
}

// ------------------------------------------------------------------ 過場、字卡
function* film(s, kind, args) {
  const m = s.mem, p = me(s), t0 = s.clock; s.hold(); s.black(null, 1, 0); m.film = [kind, args || {}, ++m.filmN]; p.sy.skip = -1;
  yield s.until(() => { const q = me(s); return !!SKIP[kind] && !!q && q.sy.skip > t0 + 0.2; }, REEL[kind]); m.film = null; yield 0.15;
}
// 一段的開頭：字卡、場景、光線，站好
function* open(s, id, light, o) {
  const m = s.mem; o = o || {}; s.hold(); s.black(null, 1, 0); m.live = true; m.busy = false; m.sensing = false; m.beam = null; m.w = [0, m.wn]; m.part = PART_OF[scenes.indexOf(id)];
  s.scene(id, 1, light); m.moon = !!o.moon; lampsFor(s, light); s.put('self', (o.at || SPOT.throne)[0], (o.at || [0, SPOT.throne[1] + 1])[1], 90); common(s); if (o.set) o.set();
  if (o.title !== false) { yield 0.3; s.black(null, 1, 0, TX.DATES[m.day], o.sub || ''); s.sfx(null, 'kz:wood'); yield 2.6; }
  s.black(null, 0, 1.2); yield 0.9; s.free(null, ALLOW); m.free = true;
}
function lampsFor(s, light) {
  const day = light === 'day' || light === 'morning' || light === 'dawn', all = s.map.lamps.map((l, i) => i); s.outs(day ? all.filter(i => i !== 11) : LAMPS.road.slice());
}
// 這一天的主線以外，其他還在演的都收掉
function quiet(s) { const m = s.mem; for (const h of s.cos.slice()) if (h !== s.main && h !== m.h) s.stop(h); m.sensing = false; m.rt = null; }
function* shut(s, sec) { s.hold(); s.mem.free = false; s.black(null, 1, sec || 1); yield (sec || 1) + 0.2; }

// ------------------------------------------------------------------ 記到哪裡：和紙日曆那一份文件（每一天早上的疑心、和幾個記號）
const calId = save => 'cal:' + save.map(q => q.s + '.' + q.h + '.' + (q.m ? 1 : 0)).join('-');
function calOf(id) { const r = /^cal:((?:\d{1,3}\.\d{1,2}\.[01])(?:-\d{1,3}\.\d{1,2}\.[01]){0,6})$/.exec(id); return r ? r[1].split('-').map(t => { const q = t.split('.').map(Number); return { s: clamp(q[0], 0, 99), h: q[1] & 15, m: !!q[2] }; }) : null; }
const HELPED = ['老人家抽到了末吉。', '護身符自己飛回去了。', '山路上的燈，一盞一盞亮了起來。', '有人抽到一支空白的籤。'], HELP_DAY = [0, 1, 2, 3];
function calPages(save) { const L = []; for (let i = 0; i + 1 < save.length; i++) { const got = HELPED.filter((t, k) => HELP_DAY[k] === i && save[i + 1].h & (1 << k)); L.push(TX.DATES[i] + '　' + (got.length ? got.join('') : '無事。')); } L.push(TX.DATES[save.length - 1]); return [['cal', L.join('\n')]]; }
function saveDoc(s) { const p = me(s), d = doc(calId(s.mem.save)); p.sy.docs = p.sy.docs.filter(x => x[0].indexOf('cal:') !== 0).concat([d]); }

function doc(id) {
  if (TX.DOCS[id]) return TX.DOCS[id];
  const c = calOf(id); if (c) return [id, '和紙日曆', 'cal', calPages(c)];
  let r = /^new:diary:([1-4])$/.exec(id); if (r) return [id, '巫女的日記', 'diary', TX.DIARY[r[1]].map(t => ['diary', t])];
  r = /^new:diary:5([abc])$/.exec(id); if (r) return [id, '巫女的日記', 'diary', [['diary', TX.DIARY[5]['abc'.indexOf(r[1])]]]];
  r = /^ema:([123]):(\d{1,2})$/.exec(id); if (r) { const h = +r[2], L = TX.EMA[r[1]].slice(); if (r[1] !== '1') L.unshift(h & 2 ? '護身符自己飛回來了！！\n風繞了我三圈，還有鈴的聲音。\n謝謝山神大人。　小夏' : '護身符還是沒有找到。　小夏'); if (r[1] === '3') L.push(h & 1 ? '阿守出院了。\n末吉就是「會好」的意思吧。　佐伯' : '阿守的手術延期了。　佐伯'); if (r[1] === '3' && h & 8) L.push('店不收了。明天烤柿子麵包。　遙'); return [id, '繪馬', 'ema', L.map(t => ['ema', t])]; }
  return null;
}

// ------------------------------------------------------------------ 從頭到尾
const kit = {
  s: null, T, DT, IN, P, SPOT, LAMPS, MAP, TX, RULE, ALLOW, WALK, FILM, CHORES, FOLK, HANG, cast, clamp, me, px, any, bend, inHall, inGrounds, onStage, far, up, kz, note, know, clear, sees, add, caught, sense, scan, linger, here, startSense, halt, routine, ring, hangBells, come, go, norito, serve,
  line, talk, free, common, gossip, film, open, shut, quiet, splat, douse, collect, smell, startled, lampsFor, shuffle, eat
};
const DAYS = require('./story-kannazuki-days.js')(kit);

// 一天的開頭：上一天留下的東西都收掉，照早上記的
function reset(s, day) {
  const o = s.mem, sv = o.save[day]; s.clearProps(); for (const k of s.actors.keys()) s.hide(k); s.fresh(); s.outs([]); s.room.rosterDirty = true;
  s.mem = {
    save: o.save, tries: o.tries, day, part: 0, sus: sv.s, help: sv.h, meat: sv.m, live: false, caught: null, calm: false, alone: false, w: [0, o.wn || 0], wn: o.wn || 0, streak: 0, away: 0, lastSense: -99, sensing: false, senseOn: false, busy: false, free: false, wait: 0, canWait: 0,
    qT: 0, eT: 0, fT: 0, cT: 0, smellT: 0, seenT: 0, stainT: 0, slowT: 0, secT: 0, stained: 0, expo: 0, shotN: o.shotN || 0, shots: [], mud: [], push: [], junk: [], things: [], seals: null, offer: [], offN: o.offN || 0, ate: [], bells: [], rings: [], ringT: 0, heard: 0, said: [],
    mirror: null, beam: null, dance: null, beat: null, moon: false, fight: false, seat: 0, film: null, filmN: o.filmN || 0, flags: {}, rt: null, talk2: null
  };
  const p = me(s); s.set(null, { panel: null, tasks: null, end: null, goal: null, note: '', keys: { [IN.SKILL]: q => wind(s, q), [IN.SKILL2]: q => lamp(s, q), [IN.SKILL3]: q => gather(s, q) }, onFire: q => spit(s, q), held: 0 });
  p.hp = p.maxHp; p.alive = true; p.respawnAt = 0; p.sy.down = false;
}
function* main(s) {
  const i0 = Math.max(0, scenes.indexOf(s.at)); let day = DAY_OF[i0], part = PART_OF[i0];
  for (; day < 7; day++, part = 0) {
    for (;;) {
      reset(s, day); saveDoc(s); const m = s.mem, h = s.run(DAYS[day](s, part)); m.h = h; yield () => h.done || !!m.caught;
      if (h.failed) throw h.failed; if (!m.caught) break;
      yield* burn(s, m); part = m.caught === 'seat' || m.caught === 'hp' ? 1 : 0;
    }
    if (day === 6) return;
    const m = s.mem; if (m.sensing) m.sensing = false; yield* shut(s, 0.8); s.settle(); m.live = false;
    m.save = m.save.slice(0, day + 1).concat([{ s: clamp(m.sus + RULE.skipDay, 0, 99), h: m.help, m: m.meat }]); const G = TX.GAPS[day]; yield* film(s, FILM.PAGES, { days: G[0], scenes: G[2], cap: [[(G[0].length * 4 + 8) / 10 + 0.3, REEL[FILM.PAGES] - 0.3, G[1]]] });
  }
}
// 重來之前的那一小段
function* burn(s, m) {
  s.settle(); s.hush(me(s)); s.offer(me(s)); s.set(null, { doc: null, docThen: null, work: null, tasks: null, note: '', timer: null }); m.free = false; m.beam = null; m.sensing = false; m.senseOn = false; s.hold();
  const seat = m.caught === 'seat' || m.caught === 'hp'; if (!seat) yield* film(s, FILM.BURN); m.live = false;
  s.black(null, 1, seat ? 0.6 : 0, TX.FOUND[seat ? 'seat' : m.caught] || TX.FOUND.full, '', 2); yield 3.6; s.black(null, 1, 0); yield 0.4;
  m.tries++; const sv = m.save[m.day]; sv.s = Math.min(sv.s, RULE.redo);
}

module.exports = {
  id: 'kannazuki', solo: true, scenes, cast, roles, roleOf, main, RULE, KNOW: TX.KNOW, DAY_OF,
  fixed: [], docIds: Object.keys(TX.DOCS), docOk: id => !!calOf(id), doc,
  waitAt: [33, 32.6],
  setup(s) {
    const p = me(s), day = DAY_OF[Math.max(0, scenes.indexOf(s.at))]; s.world.scene = 'wait'; let save = null; s.door('sealS', true); s.door('sealN', true);
    if (p) for (const d of p.sy.docs) save = save || calOf(d[0]);
    save = (save || []).slice(0, day + 1); if (!save.length) save = [{ s: 0, h: 0, m: false }]; while (save.length <= day) save.push({ s: 15, h: save[save.length - 1].h, m: save[save.length - 1].m });      // 沒有記錄的那幾天：當作疑心 15
    if (p && day === 0) { save = [{ s: 0, h: 0, m: false }]; p.sy.docs = []; }
    s.mem = { save, tries: 0 }; s.clearProps();
    for (const q of s.people()) { if (q.chr.id !== cast.self.char) s.turn('self', cast.self.char); q.hp = q.maxHp; if (!q.alive) { q.alive = true; q.respawnAt = 0; } }
  },
  tick, hud,
  takeOver() { /* 只有一個人 */ },
  nameFor() { return null; },
  message(s, p, d) { const m = s.mem; if (d[0] === 'beat' && m.beat && m.onBeat && d[1] === m.beat[0] && typeof d[2] === 'number') { m.onBeat(d[1], clamp(d[2], -2, 2)); return true; } return d[0] === 'beat'; },
  // 測試指令：{ sus, add, know: 文件, near, free… }
  debug(s, p, d) { const m = s.mem; if (d.sus !== undefined) m.sus = d.sus; if (d.add) add(s, d.add, 'away'); if (d.doc) [].concat(d.doc).forEach(id => collect(s, p, id)); if (d.help !== undefined) m.help = d.help; if (d.meat !== undefined) m.meat = !!d.meat; if (d.calm !== undefined) m.calm = !!d.calm; if (d.caught) caught(s, d.caught); if (d.wait) m.wait = 1; if (d.mud) splat(s, d.mud[0] * T, d.mud[1] * T, 6); if (d.scan) s.run(scan(s, {})); if (d.sense) s.run(sense(s)); if (d.beat !== undefined) m.autoBeat = d.beat; }
};
