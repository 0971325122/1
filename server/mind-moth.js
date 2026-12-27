'use strict';
/*
 * PIXEL ARENA V0.51 - 夢魘的大腦：女妖（方法裝到 Mind.prototype 上，總說明在 server/mind.js；怎麼站、什麼時候放招在 server/playbook-more.js 的 BOOK.banshee）
 *
 * 只看角色資料的 moths、tears，不看角色 id。蝴蝶的層數、淚水畫面上都看得到（停在身上的蝴蝶、裙襬），小白花只有女妖自己看得到。
 *   自己是女妖   mothRead   每一次想的時候：誰身上快滿了、誰站得夠近會被傳染、下一個死的人會倒在哪裡（也寫進思維記錄）
 *                mothScorn  罵隊友：他血很少、他一個人衝進人堆、他倒下了（使用者寫的三句，沒有髒話）
 *   對手是女妖   mothWary   身上有死蝶就離隊友遠一點、叫大家離開；剛死過人的地方不站（zonesNow 問 mothGraves）；她吟唱、哭的時候打斷她
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const LINES = require('../shared/lines.js');
const { ACT } = require('../shared/weapons.js');
const { Mind, hyp } = require('./mind.js');

const P = Mind.prototype, CODE = LINES.CODE, NONE = [0, 0];
const GRAVE = 10;                       // 死過人的地方記幾秒（和她的技能一樣）
// V0.53：吟唱沉默的旋律的時候（第二組）打斷不了什麼，要跑；不算在「她在哭」裡
const KEEN = (t) => t.act === ACT.KEEN || t.act === ACT.WAIL;

// 這個人身上停了幾隻：[生蝶, 死蝶]
P.mothsOf = function (t) { return (t && t.mo) || NONE; };
// 會被他傳染的人（他的死蝶引爆的話）：看得到、在傳播的距離裡、還活著的敵人
P.mothNear = function (f, r) { let n = 0; for (const g of this.near) if (g !== f && g.seen && hyp(g.x - f.x, g.y - f.y) < r) n++; return n; };
P.mothFoe = function () { for (const f of this.foes.values()) if (f.t.c && f.t.c.moths && f.t.alive) return f; return null; };

// 剛死過人的地方（自己看到、聽到的死亡訊息）：對手有女妖的時候不要站
P.mothGraves = function (now, put) {
  const l = this.graves; if (!l || !l.length) return; while (l.length && now - l[0].t > GRAVE) l.shift(); const f = l.length && this.mothFoe(); if (!f || now - f.t.t > 9 || f.d > 420) return;
  for (const g of l) put(g.x, g.y, 58, 4, GRAVE - (now - g.t));
};
P.mothFell = function (e, now) { const l = this.graves || (this.graves = []); l.push({ x: e[4], y: e[5], t: now }); if (l.length > 12) l.shift(); };

// 每次想的時候（linkTick 之後）
P.mothTick = function (now, mates) {
  const m = this.look.me, T = this.tm, mine = this.mothsOf(this.look.me);
  if (m.c.moths) this.mothScorn(now, mates);
  if (!T.on) return;
  const foe = this.mothFoe(); if (!foe) return;
  // 身上有死蝶：離隊友遠一點，叫他們也離開
  if (mine[1] >= 1 && mates.some((o) => o.seen && hyp(o.x - m.x, o.y - m.y) < 95)) { T.apart = { until: now + 0.5, x: m.x, y: m.y }; if (mine[1] >= 2) this.callOut('swarm', m.id, { x: m.x, y: m.y, self: 1 }, now, 7, undefined, 2); }
  for (const f of this.near) if (f.t.c.moths && f.seen && KEEN(f.t) && !CH.setOfBits(f.t.c, f.t.bits) && f.d < 340) this.callOut('hush', f.id, {}, now, 8, undefined, 2);
};
// 對手是十層的女妖（V0.53）：
//   聲音突然全部消失 = 她在吟唱沉默的旋律：往外跑（看不到她也一樣：聲音是範圍裡每個人都沒了）
//   異界的迴響沒有前搖：她那一招好了的時候，隊友已經有人站在圈裡，我就不要再站進去
P.mothVerso = function (now, area) {
  const L = this.look, m = L.me, f = this.mothFoe(); if (!f || now - f.t.t > 6 || m.c.unshaken || CH.tearsOfBits(f.t.c, f.t.bits) < (f.t.c.sets ? f.t.c.sets.lockTears : 99)) return;
  if (L.ring === 2) {                                       // 來得及出去就一定要出去（三成的血）；來不及就照原本的打，近的人可以衝過去打斷
    const k = CH.skillOfKind(f.t.c, 'stillsong'), left = Math.max(0.05, L.hud.bx[4]), d = hyp(f.t.x - m.x, f.t.y - m.y), z = area(f.t.x, f.t.y, k.radius + 8); z.at = left;
    z.burst = d + this.spd * (this.canRun ? CFG.SPRINT_MULT : 1) * left > k.radius + 6 ? 400 : 40; if (z.burst > 100) this.stats.hushRun = (this.stats.hushRun || 0) + 1; return;
  }
  const q = CH.skillOfKind(f.t.c, 'resound'); if (!this.tm.on || !q || !f.seen || this.foeCd(f, q, now) > 0.6 || hyp(f.t.x - m.x, f.t.y - m.y) > q.radius + 90) return;
  let n = 0; for (const o of this.knownMates(now)) if (hyp(o.x - f.t.x, o.y - f.t.y) < q.radius) n++;
  if (n) { const z = area(f.t.x, f.t.y, q.radius + 4); z.dps = 3 + n * 2; z.to = 1; this.stats.spreadEcho = (this.stats.spreadEcho || 0) + 1; }
};
// 自己是女妖：隊友也看得到誰身上快滿了，說一聲
P.mothRipe = function (f, now) { const q = this.mothsOf(f.t); if (this.tm.on && Math.max(q[0], q[1]) >= 3 && this.near.length > 1) this.callOut('ripe', f.id, {}, now, 9, undefined, 4); };

// 罵隊友。一句話 12 秒內最多一次，同一個人 25 秒內不罵第二次
P.mothScorn = function (now, mates) {
  const T = this.tm; if (!T.on || now < (this.scornAt || 0)) return; const book = this.scorn || (this.scorn = {}); let who = 0, n = -1;
  const ok = (id) => !(now - book[id] < 25);
  for (const id in T.fell) if (now - T.fell[id] < 1.6 && now - T.fell[id] > 0.2 && ok(id)) { const r = this.look.roster[id]; if (+id !== this.look.me.id && r && !r.npc && (this.look.mode.coop || (r.team >= 0 && r.team === this.look.me.team))) { who = +id; n = 2; } }
  if (n < 0) for (const o of mates) {
    if (!o.seen || !ok(o.id)) continue; let c = 0; for (const g of this.near) if (hyp(g.x - o.x, g.y - o.y) < 90) c++;
    if (o.hpf < 0.25) { who = o.id; n = 0; break; } if (c >= 2 && !mates.some((q) => q !== o && hyp(q.x - o.x, q.y - o.y) < 120) && hyp(o.x - this.look.me.x, o.y - this.look.me.y) > 110) { who = o.id; n = 1; }
  }
  if (n < 0 || !this.say('jeer', { who, num: n, x: this.look.me.x, y: this.look.me.y }, now, 5)) return; T.queue[T.queue.length - 1].until = now + 4; book[who] = now;      // 不急：等前一句說完再罵
  this.scornAt = now + 12; this.stats.jeers = (this.stats.jeers || 0) + 1;
};

// 思維記錄的「推測」：誰快滿了、會傳給幾個人、下一個倒下的人會在哪裡
P.mothGuess = function (f, g) {
  const q = this.mothsOf(f.t), c = this.look.me.c; if (!c.moths) { const s = this.mothsOf(this.look.me); if (s[1]) g.unshift(['mdead', s[1]]); return; }
  if (q[0] >= 2 || q[1] >= 2) g.unshift(['mripe', f.id, q[0], q[1]]); const n = this.mothNear(f, c.moths.spread); if (n) g.unshift(['mnear', f.id, n]);
  let low = null; for (const o of this.near) if (o.seen && o.hpe / o.val < 1.01 && o.hp / o.t.max < 0.4 && (!low || o.hpe < low.hpe)) low = o; if (low) g.unshift(['mnext', low.id]);
};

// 對手的女妖在哭：能打斷她的招加分。她只有被暈眩、抓住（吟唱時混亂、震懾也算）才會停
P.mothBreak = function (f, s, k) { if (!KEEN(f.t)) return 0; const hush = f.t.act === ACT.KEEN && !CH.setOfBits(f.t.c, f.t.bits) && (k.kind === 'utter' || k.kind === 'intimidate' || k.kind === 'dread'); return s.cc >= 0.3 || hush ? 0.45 : 0; };

module.exports = { CODE, CH };
