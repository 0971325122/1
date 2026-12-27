'use strict';
/*
 * PIXEL ARENA V0.33 - 電腦操作的福爾圖娜（角色資料有 ties 的角色）
 *
 * bots.js 的 Bot.tick() 看到這一類角色就交給 think()：回傳這個 tick 要按什麼、往哪裡走、瞄準誰；回傳 null = 照原本的（沒有對手、沒有隊友的時候到處走、撿補給）。
 * 和其他電腦一樣沒有特權：對手要看得到才算，出手前要轉過去，出不出技能照難度擲骰。看得到的只多一樣——她自己的預見（p.fate），真人也看得到。
 *
 *   有隊友：跟在隊友旁邊、離對手遠一點；線快斷了就補，金線留給殘血的，銀線給正在等冷卻的；大家正在打的人放指引，道破打斷他；
 *           被連結的人大招剛放完（還要等很久）就放修正。
 *   沒有隊友：隔著一段距離打；被圍攻或生命低就找最近的人結盟，結盟後跟著他、標記他正在打的人；快結束就先離開他。
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const F = require('../shared/characters.js').fate;

const IN = CFG.IN, TAU = Math.PI * 2;
const REFRESH = 2.5;             // 線剩下幾秒以內就補
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const ratio = q => q.hp / Math.max(1, q.maxHp);

// 這個人還有多少大招在冷卻（幾秒，每一招最多算 40；冷卻不到 12 秒的小招不算）
function waiting(q, now) {
  let s = 0;
  q.chr.allSkills.forEach((k, i) => { if (k && k.kind !== 'amend' && k.cooldown >= 12) s += Math.min(40, Math.max(0, (q.ccd[i] || 0) - now)); });
  return s;
}

function think(bot, tgt, now) {
  const p = bot.p, room = bot.room, map = room.map, W = WEAPONS[p.w], K = p.chr.ties, sk = p.chr.skills, cov = p.chr.covenant;
  if (!W.thread) return null;
  const mates = [];
  for (const q of room.players.values()) if (q !== p && q.alive && !q.gone && !q.zb && room.ally(p, q)) mates.push(q);
  if (!tgt && !mates.length) return null;
  const see = q => map.lineOfSight(p.x, p.y, q.x, q.y);
  const mine = room.ties.filter(t => t.o === p.id && t.osid === p.sid), tieOf = q => mine.find(t => t.q === q.id), partner = p.cov ? room.byId.get(p.cov.id) : null;
  const act = now >= p.lockUntil && now >= p.stunUntil && now >= bot.firstSeen && !p.charm, skill = act && room.mode.skills !== false && !p.fear && !p.mute && !p.nl;
  const td = tgt ? dist(p, tgt) : 1e9, shoot = now >= p.nextFire[p.w];
  let want = null;                                       // { q 對準誰, bit 按什麼 }

  // 修正：不用瞄準。被連結的人大招都在等，而且身邊有對手
  if (skill && bot.skillOk && tgt && mine.length && now >= p.ccd[sk[2].cdUid] && !(bot.prevBits & IN.SKILL3)) {
    let s = 0;
    for (const t of mine) { const q = room.byId.get(t.q); if (q && q !== p && dist(q, tgt) < 260) s += waiting(q, now); }
    if (s >= 30) { bot.skillOk = false; bot.stats.skills++; return done(IN.SKILL3); }
  }
  // 連結：線快斷的先補；手上是金線就給最殘的，殘血的人拿著銀線也換成金線
  if (act && mates.length && !p.cov) {
    let bs = 0;
    const full = mine.length >= K.max && mine.every(t => t.until - now > REFRESH);
    for (const q of mates) {
      const d = dist(p, q);
      if (d > W.range * 0.92 || d < 6 || !see(q)) continue;
      const t = tieOf(q), fresh = !!t && t.until - now > REFRESH, gold = p.fate && p.fate.line === F.GOLD;
      const urgent = gold && ratio(q) < 0.5 && now >= q.goldAt && !(t && t.line === F.GOLD);
      if ((fresh || full) && !urgent) continue;
      const s = 1 + (urgent ? 2 : 0) + (gold ? 1 - ratio(q) : waiting(q, now) / 80) + (t ? 0.3 : 0) - d / 1000;
      if (s > bs) { bs = s; want = { q, bit: IN.FIRE, ok: shoot }; }
    }
  }
  const free = !want || !shoot;                          // 這一刻不用急著連線
  if (free && skill && tgt && bot.skillOk) {
    const helped = mates.some(q => dist(q, tgt) < 220);
    if (cov && !p.cov && now >= p.ccd[cov.cdUid] && !(bot.prevBits & IN.ALT)) {
      const m = room.covMode(p);
      if (m === 2) { bot.skillOk = false; return done(IN.ALT); }
      if (m === 1) {
        // 找誰：看得到、線碰得到、現在可以結盟的人裡最近的。兩個人單挑時留到生命低了才用
        let foes = 0, best = null, bd = cov.range * 0.72;          // 太遠的線飛得久、容易落空
        for (const q of room.players.values()) if (q !== p && !q.gone && !q.zb) foes++;
        for (const q of bot.visible) { const d = dist(p, q); if (d < bd && !q.cov && now >= q.covAt && !q.zb && see(q)) { bd = d; best = q; } }
        if (best && (ratio(p) < (foes > 1 ? 0.7 : 0.5) || bot.visible.length > 1)) want = { q: best, bit: IN.ALT, ok: true };
      }
    }
    if (!want || want.bit === IN.FIRE) {
      if (now >= p.ccd[sk[1].cdUid] && td < sk[1].range - 10 && see(tgt)) want = { q: tgt, bit: IN.SKILL2, ok: true };
      else if (now >= p.ccd[sk[0].cdUid] && td < sk[0].range - 10 && see(tgt) && (helped || room.hpSeen(p, tgt) < 0.8 * tgt.maxHp || !mates.length)) want = { q: tgt, bit: IN.SKILL, ok: true };
    }
  }
  if (!want && tgt) want = { q: tgt, bit: IN.FIRE, ok: shoot && td < W.range * 0.95 && now >= tgt.invulnUntil && see(tgt) };

  return done(0);

  function done(bits) {
    let aim = bot.aim, aimD = 0;
    const q = want ? want.q : tgt;
    if (q) {
      const d = dist(p, q), thread = want && (want.bit === IN.FIRE || want.bit === IN.ALT), v = motion(q), lead = thread && q !== p ? d / W.bulletSpeed * bot.L.lead : 0;
      aim = Math.atan2(q.y + v[1] * lead - p.y, q.x + v[0] * lead - p.x) + bot.err; aimD = d;
      const tol = Math.max(0.06, Math.atan2(7, d)), err = Math.abs(angDiff(aim, bot.aim));
      if (!bits && act && want && want.ok && err <= tol && !(want.bit !== IN.FIRE && (bot.prevBits & want.bit))) {
        bits = want.bit;
        if (want.bit === IN.FIRE) bot.stats.shots++; else { bot.stats.skills++; bot.skillOk = false; }
      }
    }
    return { bits, aim, aimD, ...walk() };
  }

  // 正在對準的人往哪裡走：主要的對手照 bots.js 看到的；其他人自己記上一次看到的位置
  function motion(q) {
    if (q === tgt) return [bot.tvx, bot.tvy];
    const o = bot.fateSeen, v = [0, 0];
    if (o && o.id === q.id && now > o.t && now - o.t < 0.2) { const dt = now - o.t; v[0] = o.v[0] * 0.8 + (q.x - o.x) / dt * 0.2; v[1] = o.v[1] * 0.8 + (q.y - o.y) / dt * 0.2; }
    bot.fateSeen = { id: q.id, x: q.x, y: q.y, t: now, v };
    return v;
  }

  function walk() {
    const away = q => ({ move: { dir: bot.awayDir(Math.atan2(q.y - p.y, q.x - p.x)) }, sprint: true });
    // 盟約快結束了：先離他遠一點
    if (partner) { const t = tieOf(partner); if (t && t.until - now < 2.5 && dist(p, partner) < 200) return away(partner); }
    if (tgt && td < 95) return away(tgt);
    let a = partner;
    if (!a) for (const q of mates) if (!a || (tieOf(q) ? -300 : 0) + ratio(q) * 60 + dist(p, q) < (tieOf(a) ? -300 : 0) + ratio(a) * 60 + dist(p, a)) a = q;
    if (a) {
      const d = dist(p, a);
      if (d > 130 || !see(a)) return { move: { x: a.x, y: a.y }, sprint: d > 170 };
      if (tgt) return { move: bot.strafe(Math.atan2(tgt.y - p.y, tgt.x - p.x), now), sprint: false };
      return { move: d > 70 ? { x: a.x, y: a.y } : null, sprint: false };
    }
    if (!tgt) return { move: null, sprint: false };
    if (ratio(p) < 0.35 && bot.L.cover >= 0.5 && td < 230) return away(tgt);
    if (td > 225) return { move: { x: tgt.x, y: tgt.y }, sprint: td > 300 };
    if (td < 140) return { move: { dir: bot.awayDir(Math.atan2(tgt.y - p.y, tgt.x - p.x)) }, sprint: false };
    return { move: bot.strafe(Math.atan2(tgt.y - p.y, tgt.x - p.x), now), sprint: false };
  }
}

// 被結盟的電腦：可以剪了、身邊沒有別的對手、自己還健康，就剪斷重新開打（每秒照難度擲一次）
function mind(bot, now) {
  const p = bot.p;
  if (!p.cov || p.cov.side !== 1 || now < (bot.covAt || 0)) return;
  bot.covAt = now + 1;
  if (!bot.visible.length && ratio(p) > 0.6 && bot.rnd() < 0.5 * bot.L.skillP) bot.room.onUse(p);
}

module.exports = { think, mind, waiting };
