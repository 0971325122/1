'use strict';
/*
 * PIXEL ARENA V0.47、V0.48 - 電腦操作的樂團指揮（角色資料的 aux 是指揮台的角色）
 *
 * bots.js 的 Bot.tick() 看到這一類角色就交給 think()（和 server/fortunabot.js 一樣）：回傳這個 tick 要按什麼、往哪裡走、瞄準誰；回傳 null = 照原本的（沒有對手、沒有隊友的時候到處走、撿補給）。
 *   沒登台  跟在隊友後面，挑一個敵人看不到、離敵人夠遠的地方升起指揮台；有人逼過來就先走開
 *   在台上  照順序演奏，什麼時候換下一首、什麼時候從頭再奏看 server/mind-songs.js 的 decide；打得到的人就打；台子快碎了先下台
 * 選曲、從頭再奏看的是全場的情況（畫面上的記分板、樂章的情報真人也看得到），出不出手照難度擲骰。
 */
const CFG = require('../shared/config.js');
const { WEAPONS } = require('../shared/weapons.js');
const Songs = require('./mind-songs.js');

const IN = CFG.IN, TAU = Math.PI * 2, BIT = { adagio: IN.SKILL, moderato: IN.SKILL2, presto: IN.SKILL3, aria: IN.CSKILL, dacapo: IN.ULT };
const SAFE = 210;                // 敵人離這麼遠、或看不到我，才敢升
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 在哪裡升台：自己和隊友附近，敵人看不到、離得夠遠的地方；沒有這種地方就回傳 null
function stage(room, p, mates, foes) {
  const map = room.map, R = CFG.PLAYER_R + 1; let best = null, bs = 0.1;
  const c = mates.length ? { x: mates.reduce((s, q) => s + q.x, p.x) / (mates.length + 1), y: mates.reduce((s, q) => s + q.y, p.y) / (mates.length + 1) } : p;
  for (const d of [0, 50, 100, 160]) for (let i = 0; i < (d ? 8 : 1); i++) {
    const a = i / 8 * TAU, x = p.x + Math.cos(a) * d, y = p.y + Math.sin(a) * d;
    if (x < 24 || y < 24 || x > map.PW - 24 || y > map.PH - 24 || map.circleBlocked(x, y, R)) continue;
    let s = 1 - d / 400 - Math.max(0, Math.hypot(x - c.x, y - c.y) - 90) / 260;
    for (const q of foes) { const e = Math.hypot(x - q.x, y - q.y), see = map.lineOfSight(x, y, q.x, q.y); s += see ? (e < SAFE ? -1.2 : -0.35) : (e < 110 ? -0.8 : 0.1); }
    if (s > bs) { bs = s; best = { x, y }; }
  }
  return best;
}

function think(bot, tgt, now) {
  const p = bot.p, room = bot.room, map = room.map, W = WEAPONS[p.w], K = p.chr.aux;
  if (!K || K.kind !== 'podium' || !W.wave) return null;
  if (room.mode.heist && !p.pod) return null;                 // 偷禮物：少一個人搬就輸了，照一般電腦的走法去搬，不登台（V0.48）
  const mates = [], foes = [];
  for (const q of room.players.values()) if (q !== p && q.alive && !q.gone) { if (room.ally(p, q)) { if (!q.zb) mates.push(q); } else if (dist(p, q) < 620) foes.push(q); }
  if (!tgt && !mates.length && !p.pod) return null;
  const see = q => map.lineOfSight(p.x, p.y, q.x, q.y), td = tgt ? dist(p, tgt) : 1e9;
  let near = 1e9; for (const q of foes) near = Math.min(near, dist(p, q) * (see(q) ? 1 : 1.6));
  const act = now >= p.lockUntil && now >= p.stunUntil && !p.charm && room.mode.skills !== false, press = b => (act && !(bot.prevBits & b) ? b : 0);
  let bits = 0, move = null, sprint = false;

  if (p.pod) {
    const d = p.pod, v = (bot.bandAt || 0) <= now ? (bot.bandAt = now + 0.3, bot.bandV = room.bandView(p, now)) : bot.bandV;
    const lost = bot.podHp === undefined ? 0 : bot.podHp - d.hp; bot.podLoss = Math.max(0, (bot.podLoss || 0) * 0.96 + Math.max(0, lost)); bot.podHp = d.hp;      // 最近大約一秒掉了多少
    const soon = bot.podLoss > 8 && d.hp / bot.podLoss < 1.3;                                                   // 照這樣打下去一秒多就碎了
    v.ttb = bot.podLoss > 8 ? d.hp / bot.podLoss : 99;
    if (!p.dc) {
      if (bot.vHold && now < bot.vHold) return { bits: IN.CSKILL, aim: bot.aim, aimD: 100, move: null, sprint: false };      // 返始詠嘆調開放的時候，要按住 V 才是下台
      if ((soon && d.hp < d.max * 0.5) || (!d.ph && near < 90 && d.hp < 160)) { bits = press(IN.CSKILL); if (bits && d.ph && v.nx === 5) bot.vHold = now + K.hold + 0.1; }
      else if (d.ph && bot.skillOk) { const c = Songs.decide(v); if (c && c !== 'hold' && !(c === 'dacapo' && soon)) bits = press(BIT[c]); }
    }
    if (bits) { bot.stats.skills++; bot.skillOk = false; }
  } else {
    bot.podHp = undefined; bot.podLoss = 0;
    if (tgt && td < 105 && !tgt.zb) { move = { dir: bot.awayDir(Math.atan2(tgt.y - p.y, tgt.x - p.x)) }; sprint = true; }
    else if (now >= p.ccd[K.cdUid] && act && !Songs.idle(p.opus ? p.opus.nx : 1, p.chr.ult ? p.ccd[p.chr.ult.cdUid] - now : 0) && (mates.length || !room.hasTeams()) && !(p.bag && p.bag.length)) {
      if (!bot.stageAt || now > bot.stageAt) { bot.stageAt = now + 0.8; bot.stageSpot = stage(room, p, mates, foes); }
      const s = bot.stageSpot;
      if (s) { if (Math.hypot(s.x - p.x, s.y - p.y) < 10 && near > 120) { bits = press(IN.CSKILL); if (bits) bot.stats.skills++; } else { move = { x: s.x, y: s.y }; sprint = near < 260; } }
    }
    if (!bits && !move) {
      let a = null; for (const q of mates) if (!a || dist(p, q) < dist(p, a)) a = q;
      if (a) { const d = dist(p, a); if (d > 110) { move = { x: a.x, y: a.y }; sprint = d > 200; } else if (tgt && td < 190) move = { dir: bot.awayDir(Math.atan2(tgt.y - p.y, tgt.x - p.x)) }; }
      else if (tgt) move = td > 160 ? { x: tgt.x, y: tgt.y } : bot.strafe(Math.atan2(tgt.y - p.y, tgt.x - p.x), now);
    }
  }
  // 普攻：打得到就打
  let aim = bot.aim, aimD = 100;
  if (tgt) {
    const lead = td / W.bulletSpeed * bot.L.lead; aim = Math.atan2(tgt.y + bot.tvy * lead - p.y, tgt.x + bot.tvx * lead - p.x) + bot.err; aimD = td;
    if (!bits && !p.dc && act && now >= bot.firstSeen && now >= p.nextFire[p.w] && td < W.range * 0.95 && now >= tgt.invulnUntil && see(tgt) && Math.abs(angDiff(aim, bot.aim)) < Math.max(0.07, Math.atan2(8, td))) { bits |= IN.FIRE; bot.stats.shots++; }
  }
  return { bits, aim, aimD, move, sprint };
}

module.exports = { think, stage };
