'use strict';
/*
 * PIXEL ARENA V0.42 - 這個人現在看不看得到那個人（真人說話、標記的檢查用；server/orders.js、server/radio.js）
 *
 * 兩層都要過才算看得到：
 *   rowSeen   伺服器有沒有把那個人送給他：和 room.broadcast() 過濾每一列的規則一樣（被閃到、視野變暗、煙霧擋住的連線）。
 *             test/v42-orders.js 有一項拿真的封包逐一核對，broadcast() 的規則改了這裡沒跟著改就會不過
 *   onScreen  那個位置在不在他的畫面裡：鏡頭 = 自己 + 往準心偏一點（和 public/js/game.js 的 updateCamera 一樣的倍率），再放寬 PAD 抵掉網路延遲和鏡頭的緩動
 *
 * 編號：穿著皮的皮行者在敵人眼裡是另一個編號（化名）。idFor(room, 誰在看, 那個人) = 他眼裡的編號；find 反過來，照他眼裡的編號找到是誰——
 * 真的編號找不到穿著皮的人，所以送真的編號來標記等於「看不到」。
 */
const CFG = require('../shared/config.js');
const { WEAPONS, THROWABLES, SKILLS, ACT } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const HW = CFG.VIEW_W / 2, HH = CFG.VIEW_H / 2, PAD = 26;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function rowSeen(room, p, q) {
  if (q === p || !q.alive || !p.alive) return true;
  const now = room.time, dx = q.x - p.x, dy = q.y - p.y, d2 = dx * dx + dy * dy;
  if (now < p.flashUntil && d2 > THROWABLES.flash.hideDist ** 2) return false;
  const dim = room.sightOf(p); if (dim && d2 > dim * dim) return false;
  if (room.hazy) { const eye = p.mz ? room.hexEye(p) : p; if (room.smoked(eye.x, eye.y, q.x, q.y, p, q)) return false; }      // V0.64：自己人的煙看得穿、被標定的人看得到
  return true;
}

// 他的畫面現在照著哪裡：中心和半寬、半高
function screenOf(room, p) {
  const w = WEAPONS[p.w] || {}, act = room.actOf(p, room.time), hold = act === ACT.CHAR_HOLD ? CHARS.holdSkill(p.chr) : null; let z = 1, look = 0.28;
  if (act === ACT.CHARGE_EXECUTE || act === ACT.AIR || act === ACT.LAND) { z = SKILLS.execute.viewZoom || 1.5; look = 0.18; }
  else if (hold) { z = hold.viewZoom || 1.5; look = 0.18; }
  else if (p.hw && p.hw.k.kind === 'hurl' && p.hg.hurlZoom > 1) { z = p.hg.hurlZoom; look = 0.18; }      // V0.44：毀滅之戟蓄力
  else if (p.cst) { z = p.cst.k.viewZoom; look = 0.18; }      // V0.68.1：百步穿楊瞄準
  else if (w.tail) { z = w.tail.viewZoom || 1; look = w.tail.look || look; }
  else if (act === ACT.FOCUS) { z = SKILLS.headshot.viewZoom || 1.35; look = 0.55; }
  else if (w.sniper && (p.bits & CFG.IN.ALT)) look = 0.8;
  if (p.chr.vehicle && p.alive) z *= p.chr.vehicle.sight * (w.sight || 1);      // V0.64：車輛的視野比較遠；V0.64.2：拿著它的砲、飛彈再遠一點
  const lan = p.lan ? p.lan.k : null; if (lan) z = lan.viewZoom;      // V0.66.4：月面騎士舉槍瞄準——視野放大，鏡頭往瞄準的方向偏（和 public/js/moonlit.js 的 camera 一樣）
  const hw = HW * z, hh = HH * z, map = room.map; let x = p.x, y = p.y;
  if (p.mz) { const e = room.hexEye(p); x = e.x; y = e.y; }
  else if (lan) { const ux = Math.cos(p.aim), uy = Math.sin(p.aim), d = Math.max(0, Math.min(lan.range / 2, Math.abs(ux) > 0.01 ? (hw - 56) / Math.abs(ux) : 1e9, Math.abs(uy) > 0.01 ? (hh - 56) / Math.abs(uy) : 1e9)); x += ux * d; y += uy * d; }
  else { x += clamp(Math.cos(p.aim) * p.aimD, -hw, hw) * look; y += clamp(Math.sin(p.aim) * p.aimD, -hh, hh) * look; }
  const c = map.clampView(x, y, hw, hh); return { x: c.x, y: c.y, hw, hh };
}
function onScreen(room, p, x, y, pad) { const s = screenOf(room, p), e = pad === undefined ? PAD : pad; return Math.abs(x - s.x) <= s.hw + e && Math.abs(y - s.y) <= s.hh + e; }

// 看得到這個人：伺服器有送、在畫面裡、而且人在場上（鑽進煙囪裡的那一小段看不到）
function seen(room, p, q, pad) { return q.alive && !q.gone && !(q.air && q.air.flue) && rowSeen(room, p, q) && onScreen(room, p, q.x, q.y, pad); }

const masked = (room, viewer, q) => !!q.wr && q !== viewer && !room.ally(viewer, q) && !(viewer.chr.sense && room.sensed(viewer, q));
function idFor(room, viewer, q) { return masked(room, viewer, q) ? q.wr.alias : q.id; }
function find(room, viewer, id) { for (const q of room.players.values()) if (!q.gone && idFor(room, viewer, q) === id) return q; return null; }
// 某一句話裡的編號（說話的人眼裡的）換成另一個人眼裡的。那層皮已經脫掉了：編號照舊（誰也對不上他現在的樣子，標記就停在原地）
function relay(room, viewer, id) {
  if (!id) return 0; for (const q of room.players.values()) if (q.wr && q.wr.alias === id) return idFor(room, viewer, q); return id;
}

module.exports = { rowSeen, screenOf, onScreen, seen, idFor, find, relay, PAD };
