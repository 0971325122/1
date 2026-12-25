'use strict';
/*
 * PIXEL ARENA V0.9.1 - 召喚物：測試用角色「食腐者之王」的祭壇（技能 'rite'，莊嚴儀式）召喚出來的「食腐者」（伺服器權威，連線版和單機模式都用這一份）
 *
 * 召喚物跟喪屍一樣是房間裡的「玩家」（room.addPlayer 加進來的 npc），只是 p.zb = 2（喪屍是 1），另外記著主人：
 *   mo 主人的房內編號、mos 主人的連線編號（主人離開、編號被別人拿走時認得出來）、until 最多活到什麼時候。
 * 所以近戰、受傷、盾、護甲全部照一般規則。隊伍（room.ally）：召喚物和主人、主人的其他召喚物同一隊；
 * 喪屍模式（合作）裡跟玩家同一隊。召喚物倒下、崩散都不算擊殺、不留屍體、不上記分板；召喚物打死人算主人的擊殺。
 *
 * 每一隻的操作和喪屍共用 server/zombies.js 的 pursue（順著距離場繞過牆和掩體、同一群互相推開、卡住亂走一下、看得到夠近就打）。
 * 距離場每個主人一份：起點是主人的所有敵人（每 0.3 秒重算）。路程 LEASH 以內有敵人就追最近的；沒有就跟在主人身邊（另一份從主人算起的距離場）。
 *
 * 崩散（主人死了、離開了、活滿 until）：事件 ['sv', id, x, y, 原因]（原因 0 = 時間到或主人沒了、1 = 被打倒）。
 * 名額：編號和喪屍共用 room.nextNpcId()（maxPlayers + 1 起跳），倒下的留著重複用。
 */
const { Nav, CELL } = require('./bots.js');
const { Field, pursue, sendInput } = require('./zombies.js');

const FIELD_EVERY = 0.3;         // 幾秒重算一次距離場
const LEASH = 420;               // 路程這麼遠以內有敵人才去追（px）
const FOLLOW = 30;               // 沒有敵人時，離主人這麼近就停下來（px）

class Brood {
  constructor(room, rnd) {
    this.room = room;
    this.rnd = rnd || Math.random;
    this.pool = [];                // 所有召喚物的名額（倒下的留著重複用）
    this.hosts = new Map();        // 主人的房內編號 -> 這個主人的距離場 { sid, nav, foe, home, foeAt, homeAt, field, room, pool, rnd }
    this.frozen = false;           // 測試指令：召喚物停住不動
  }

  // 這個主人現在有幾隻活著的
  countOf(owner) {
    let n = 0;
    for (const z of this.pool) if (z.alive && z.mo === owner.id && z.mos === owner.sid) n++;
    return n;
  }
  get aliveCount() { let n = 0; for (const z of this.pool) if (z.alive) n++; return n; }

  // 召喚一隻：owner 主人、(x, y) 冒出來的位置、k 'rite' 的技能資料（minion 召喚哪個角色、life 最多活幾秒）
  summon(owner, x, y, k) {
    const room = this.room, cid = k.minion;
    let z = null;
    for (const o of this.pool) if (!o.alive) { z = o; break; }
    if (z) { if (z.lo.c !== cid) z.lo.c = cid; }
    else {
      const zid = room.nextNpcId();
      z = room.addPlayer({ id: 's' + zid, emit() {} }, '', { npc: cid, zid });
      if (!z) return null;
      z.zai = { seq: 0, sx: 0, sy: 0, st: 0, unstick: 0, ud: 0, prev: 0 };
      this.pool.push(z);
    }
    z.team = owner.team;           // V0.22：兩隊對抗的模式，召喚物跟主人同一隊
    z.zb = 2; z.mo = owner.id; z.mos = owner.sid; z.until = room.time + k.life;
    const zai = z.zai;
    zai.sx = x; zai.sy = y; zai.st = room.time; zai.unstick = 0; zai.prev = 0;
    room.rosterDirty = true;       // 名單的第 9 欄是主人（瀏覽器靠它分出自己的和別人的）
    room.spawn(z, { x, y });
    return z;
  }

  // 收起來（不送快照），名額留著下次用。why：0 = 時間到或主人沒了、1 = 被打倒
  crumble(z, why) {
    const room = this.room;
    if (z.alive) {
      room.releaseAll(z);
      room.events.push(['sv', z.id, Math.round(z.x), Math.round(z.y), why ? 1 : 0]);
    }
    z.alive = false; z.hp = 0; z.respawnAt = Infinity;
    z.swing = null; z.dash = null; z.queue = []; z.bits = 0; z.moving = false;
    z.kvx = 0; z.kvy = 0; z.stunUntil = 0; z.wt = null; z.mk = null; z.dim = null; z.fear = null;
    if (z.link) room.unlink(z);
  }

  // 全部收掉（新的一場、測試指令）
  clear() { for (const z of this.pool) if (z.alive) this.crumble(z, 0); this.hosts.clear(); }

  // 每個 tick 在房間模擬之前呼叫：主人沒了、時間到的崩散；其餘的決定這一刻的操作
  tick(now) {
    const room = this.room;
    if (!this.pool.length) return;
    for (const z of this.pool) {
      if (!z.alive) continue;
      const o = room.byId.get(z.mo);
      if (!o || o.sid !== z.mos || !o.alive || o.gone || now >= z.until) this.crumble(z, 0);
    }
    if (room.match.state === 2) return;                  // 結算畫面：大家都停住
    if (this.frozen) { for (const z of this.pool) if (z.alive) sendInput(room, z, 0, z.aim); return; }
    for (const z of this.pool) if (z.alive) this.think(z, now);
  }

  // 這個主人的距離場（換地圖、主人換人就重開一份）
  hostOf(owner, now) {
    const room = this.room, nav = Nav.of(room.map);
    let h = this.hosts.get(owner.id);
    if (!h || h.sid !== owner.sid || h.nav !== nav) {
      h = { sid: owner.sid, nav, foe: new Field(nav), home: new Field(nav), foeAt: -1, homeAt: -1, field: null, room, pool: this.pool, rnd: this.rnd };
      this.hosts.set(owner.id, h);
    }
    if (h.foeAt < 0 || now - h.foeAt >= FIELD_EVERY) {
      const src = [];
      for (const q of room.players.values()) if (q.alive && !q.gone && !q.air && q !== owner && !q.wr && !room.ally(owner, q)) src.push(q);
      h.foe.build(src); h.foeAt = now;
    }
    return h;
  }

  think(z, now) {
    const room = this.room, o = room.byId.get(z.mo), h = this.hostOf(o, now);
    const node = h.nav.nearest(z.x, z.y);
    let t = null;
    if (node >= 0 && h.foe.dist[node] * CELL <= LEASH) {
      t = room.byId.get(h.foe.src[node]);
      if (t && (!t.alive || t.air || t.gone || t.wr || room.ally(z, t))) t = null;
    }
    if (t) {
      h.field = h.foe;
      const r = pursue(h, z, t, node, now, null);
      sendInput(room, z, r.bits, r.aim);
      return;
    }
    // 附近沒有敵人：跟在主人身邊（主人可以穿牆，所以也照距離場走）
    if (h.homeAt < 0 || now - h.homeAt >= FIELD_EVERY) { h.home.build([o]); h.homeAt = now; }
    h.field = h.home;
    const r = pursue(h, z, o, node, now, { stop: FOLLOW });
    sendInput(room, z, r.bits, r.aim);
  }
}

module.exports = { Brood };
