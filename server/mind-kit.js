'use strict';
/*
 * PIXEL ARENA V0.32 - 夢魘的大腦：不是拿來打人的招（方法裝到 Mind.prototype 上，總說明在 server/mind.js）
 *
 * 佈置（煙囪、陷阱）、拆禮物、穿皮、鑽煙囪這一類，看的都是技能的 kind 和角色資料的欄位，不看角色 id：
 *   idle    旁邊沒有人的時候做的事
 *   flue    有煙囪可以鑽：被逼到了就鑽到離對手最遠的那一座；flueTo 反過來，鑽到他身邊的那一座去打他
 *   packed  自己手上的禮物猜得出好壞：擊殺的時候，記分板上他的擊殺數比我多就是壞的（打開之前誰都不知道裡面是哪一種）
 */
const CFG = require('../shared/config.js');
const CH = require('../shared/characters.js');
const { Mind, hyp, clamp, SLOT } = require('./mind.js');

const IN = CFG.IN, FL = CFG.FL, P = Mind.prototype;

// 看一下自己手上的禮物：拿到、拆開、放下（只有拿得到禮物的角色會叫）
P.packed = function () {
  const L = this.look, h = L.hud, m = L.me, g = this.pack;
  for (const e of L.events) if (e[0] === 'die' && e[2] === m.id && e[1] !== m.id) { const v = L.roster[e[1]], me = L.roster[m.id]; if (v && !v.npc) this.lastKill = v.kills > (me ? me.kills - 1 : 0) ? 1 : 0; else if (v) this.lastKill = 0.5; }
  while (g.length > h.yu[0]) g.shift();
  while (g.length < h.yu[0]) g.push(this.lastKill === undefined ? 0.5 : this.lastKill);
};

// 旁邊沒有人：回傳 true = 這一刻按了什麼
P.idle = function (now) {
  const L = this.look, m = L.me, h = L.hud, c = m.c; if (this.busy || this.mounted || (m.fl & FL.SWING) || now < (this.idleAt || 0)) return false;
  let near = 1e9, foe = null; for (const f of this.foes.values()) if (f.on && now - f.t.t < 1.5 && f.d < near) { near = f.d; foe = f; }
  const did = (b) => { if (!this.press(b)) return false; this.idleAt = now + 0.5; return true; };
  // 有皮就先穿上，再去找人：不要在盯著我的人面前換
  if (c.guise && h.wr && h.wr[0] === 1 && !(h.wr[4] > 0) && !this.muted && this.unwatched(now) && did(IN.SWAP)) return true;
  if (near < 185) return false;
  if (h.yu && h.yu[0] > 0 && !(h.yu[1] > 0) && now > (this.giftAt || 0)) {
    // 好的自己拆；壞的留在會有人走過去的地方（盒子看起來都一樣）
    const bad = this.pack[0] === undefined ? 0.5 : this.pack[0];
    if (bad <= 0.5 ? this.hpf > (bad ? 0.55 : 0) && (bad || this.hpf < 0.75 || (foe && near < 330) || h.yu[0] > 2) : L.supply.some((s) => hyp(s.x - m.x, s.y - m.y) < 60) || h.yu[0] > 2) { if (did(bad <= 0.5 ? IN.SWAP : IN.ULT)) { this.giftAt = now + 1.2; return true; } }
  }
  if (this.muted) return false;
  for (const k of this.ready) {
    if (k.kind === 'chimney' && L.flues.length < (k.max || 3) && !L.flues.some((s) => hyp(s.x - m.x, s.y - m.y) < 230) && did(SLOT[k.slot])) return true;
    // 陷阱：放在別人會經過的地方（補給箱、急救包旁邊）、或自己的煙囪旁邊。舊的離得太遠就不管它了，放新的
    if (k.kind === 'maw') {
      const at = (r) => L.myTraps.filter((s) => hyp(s.x - m.x, s.y - m.y) < r).length;
      if (!at(48) && at(260) < (k.max || 2) && (L.flues.some((s) => hyp(s.x - m.x, s.y - m.y) < 110) || L.points.concat(L.supply).some((q) => q.up && hyp(q.x - m.x, q.y - m.y) < 34)) && did(SLOT[k.slot])) return true;
    }
    // 假的腳步聲、槍聲：放在他的另外一邊，讓他轉過去
    if (k.kind === 'mimic' && foe && near < 330) { this.look2(foe.ang, Math.min(k.range || 200, near + 90), 7); if (this.off < 0.3 && did(SLOT[k.slot])) return true; }
  }
  return false;
};

// 沒有人正看著我：看得到我的人都離得夠遠，或背對著我
P.unwatched = function (now) { for (const f of this.foes.values()) if (f.on && now - f.t.t < 1.2 && f.los && (f.d < 60 || (f.d < 150 && !f.blind))) return false; return now - this.hurtAt > 0.6; };

// 可以鑽的煙囪裡離所有對手最遠的那一座（鑽之前要冒 0.4 秒的煙，那段時間打不到）
P.flue = function (now) {
  const c = this.look.me.c, k = c.aux; if (!k || k.kind !== 'flue' || this.look.hud.vc !== 0 || !this.look.flues.length || now < (this.flueAt || 0)) return false;
  { const p = this.tm.play; if (p && p.D.toss && p.role === 'b' && !(p.D.id === 'courier' ? p.pop : p.land) && this.hpf > 0.4) return false; }      // V0.49：講好要被丟過去了，不要自己先鑽走；快遞要留著等一下從那座煙囪出來
  let b = null, bd = 130; for (const s of this.look.flues) { let d = 1e9; for (const f of this.foes.values()) if (f.on) d = Math.min(d, hyp(f.x - s.x, f.y - s.y)); if (d > bd) { bd = d; b = s; } }
  if (!b) return false; this.hand.pick(b.id); this.flueAt = now + 1; this.stats.slips = (this.stats.slips || 0) + 1; return true;
};

// 身上有幾種麻煩（神樂這一類「清掉負面狀態」的招用）：愈多、愈嚴重數字愈大
P.ailing = function () {
  const m = this.look.me, h = this.look.hud, x = CH.lureOf(m.lx); let v = 0;
  if (h.cm && h.cm < 0.8) v += (0.8 - h.cm) * 1.2;
  if (m.fl & FL.BLEED) v += 0.12; if (m.fl & (FL.CURSE1 | FL.CURSE2)) v += 0.08; if (m.fl & (FL.MUTE | FL.FEAR)) v += 0.3; if (m.fl & FL.WHISPER) v += 0.2; if (h.fb > 0.5) v += 0.25;
  if (x.hexfire || x.ember || x.scorch) v += 0.15; if (x.tangle || x.bound) v += 0.5; if (x.flee || x.charm) v += 0.4; if (x.bow || x.abject || x.panic) v += 0.08;
  if (CH.nailedOfBits(m.bits)) v += 0.5;
  return v;
};

// 鑽到 (x, y) 旁邊的煙囪：從那裡冒出來，身邊的人馬上驚惶
P.flueTo = function (x, y, r, now) {
  const c = this.look.me.c, k = c.aux; if (!k || k.kind !== 'flue' || this.look.hud.vc !== 0 || this.busy || this.muted || now < (this.flueAt || 0) || this.load().n) return false;
  let b = null, bd = r; for (const s of this.look.flues) { const d = hyp(s.x - x, s.y - y); if (d < bd) { bd = d; b = s; } }
  if (!b) return false; this.hand.pick(b.id); this.flueAt = now + 1; this.stats.pops = (this.stats.pops || 0) + 1; return true;
};

// 剛放好的陷阱：站到它的另一邊，讓他追過來的時候踩上去。等太久他都不過來，就不等了
P.lure = function (f, pl, now) {
  const L = this.look, m = L.me; if (!L.myTraps.length || f.arm.gun || f.d < 26 || this.itch > 0.5) return false;
  for (const t of L.myTraps) {
    const d = hyp(t.x - m.x, t.y - m.y), e = hyp(t.x - f.x, t.y - f.y); if (d > 110 || e > 170 || e < 20) continue;
    const ux = (t.x - f.x) / e, uy = (t.y - f.y) / e; pl.id = 'lure'; pl.band = [70, 150]; pl.wB = 0.15; pl.wG = 0.4; pl.free = 0.8; pl.sprint = 1; this.goTo(clamp(t.x + ux * 52, 10, L.map.PW - 10), clamp(t.y + uy * 52, 10, L.map.PH - 10), now); return true;
  }
  return false;
};
