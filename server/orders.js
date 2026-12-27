'use strict';
/*
 * PIXEL ARENA V0.42 - 真人說的話：標記、情報輪盤、隊長、指令、接受建議（伺服器權威，連線版和單機模式都用這一份）
 *
 * 這個檔案管「能不能說」和「說了之後誰回了什麼」。怎麼送、誰聽得到在 server/radio.js；有哪幾種話在 shared/lines.js（KINDS 的 man／cmd／pub、WHEEL）；
 * 夢魘聽到之後怎麼做在 server/mind-order.js（同隊）、server/mind-pub.js（混戰），簡單到困難在 server/orderbot.js。
 *
 * ── 瀏覽器送來的訊息 'c'（只有整數，不收文字；格式不對的整筆丟掉）─────────────
 *   [1, 哪一種話, 指著誰, x, y]      標記、輪盤、隊長的指令、混戰的短句。x、y 只有「說的是那個地方」的幾種有用（KINDS 的 at）
 *   [2, 1 我當隊長／0 不當了／2 交給別人, 交給誰, 0, 0]
 *   [3, 0, 0, 0, 0]                 按 T：有建議就接受，沒有就對最新的指令回「收到」
 *   [4, 哪一套戰術, 打誰, 0, 0]      隊長喊戰術
 *   回應 { ok: 1 } 或 { ok: 0, why: 原因 }（shared/lines.js 的 DENY）；被停住的時候多 left = 還要幾秒
 *
 * ── 檢查 ──────────────────────────────────────────────────
 *   說話的人站著、比賽正在打；指著的敵人／隊友他現在真的看得到（server/sight.js；穿著皮的人只認得他偽裝的編號，送出去的也是那一個）；
 *   座標在地圖裡；指令和戰術只有隊長能下。自己的位置、生命、大招還要幾秒、身邊幾個敵人都由伺服器填，瀏覽器送來的不算數。
 *   說多快：兩次之間至少 GAP 秒；SPAN 秒裡第 MOST + 1 次就停 HUSH 秒。
 *
 * ── 隊長 ──────────────────────────────────────────────────
 *   每一隊最多一名真人。自己選、可以交給同隊的真人；離開、斷線、換隊就空出來。Boss、喪屍這種合作模式全部算第 0 隊。
 *   指令只對一個人：先標記一名隊友（照顧他），SEL 秒內下的下一道指令就只對他。
 *   新的指令蓋掉舊的：對全隊的蓋掉全部，只對一個人的只蓋掉他身上的那一道。指令 LIFE 秒後過期（夢魘之後照原本的方向自己判斷）。
 *   「集火他」的目標倒下就自動取消；「跟我」的隊長倒下也取消。死掉再重生的隊友，還沒過期的照樣算數。
 *
 * ── 戰術 ──────────────────────────────────────────────────
 *   夢魘隨時報上「現在哪幾套做得出來」（offer），隊長的輪盤顯示最好的兩套。真人喊的時候 v = 99（一定聽他的），分工照夢魘算好的那一份；
 *   大家回了「可以」之後，伺服器替他數三二一（run）——真人只管喊。
 *
 * ── 快照的 cm（有隊友的模式才有；有變才送）────────────────────────
 *   [隊長的編號（0 = 沒有）, [[戰術, 打誰], …]（只給隊長）, 建議 [戰術, 打誰, 我的位置（1 ~ 3 = a ~ c，0 = 沒有）] 或 0,
 *    自己下的指令 [[第幾道, 哪一種話, 說的是誰, 只對誰, 戰術, [[隊友, 狀態, 數字], …]], …], 對我還有效的指令 [第幾道, 哪一種話, 說的是誰, x, y, 是不是只對我, 戰術, 回過了沒有] 或 0
 *    （, 指揮的編號）]      最後一欄：沒有真人隊長、而且隊上有指揮型角色的夢魘在下指令的時候才有
 *   狀態：0 還沒回、1 ✓、2 還要幾秒（數字）、3 ✕（數字 = 原因，shared/lines.js 的 WHY）、4 倒下了
 */
const LINES = require('../shared/lines.js');
const Sight = require('./sight.js');
const CHARS = require('../shared/characters.js');

const { KINDS, CODE, WHY_CODE, PLAYS } = LINES;
const GAP = 0.5, SPAN = 5, MOST = 5, HUSH = 3;     // 兩次之間、幾秒內最多幾次、超過停幾秒
const LIFE = 8;                                    // 一道指令多久過期
const SEL = LINES.STAY;                            // 標記隊友之後，幾秒內的下一道指令只對他
const NEAR = 260;                                  // 「身邊」的敵人
const FRESH = 0.9;                                 // 夢魘報的戰術幾秒內還算數
const SUG = { show: 4, gap: 10, v: 0.5 };          // 建議：顯示幾秒、隔幾秒才再出現、估的好處至少多少
const COUNT = 0.75, WAIT = 1.6;                    // 倒數、最多等大家回答幾秒
const BASIC = { follow: 1, hold: 1, strike: 1, fall: 1 };      // 簡單到困難聽得懂的
const LAG = { easy: 0.7, normal: 0.38, hard: 0.2, maggot: 1.2 };      // 照反應時間直接回答的難度（和 bots.js 的 react 一樣）；不在這裡的自己決定怎麼回（mind-order.js）
const SHORT = { spread: 3, free: 2 };              // 這幾種做完就沒事了，不用等到過期

const no = (why, left) => (left ? { ok: 0, why, left } : { ok: 0, why }), YES = { ok: 1 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

class Orders {
  constructor(room, radio) {
    this.room = room; this.radio = radio; this.seq = 1; this.men = new Map();
    this.side = [this.fresh(), this.fresh()]; this.any = false; this.at = 0;
    radio.tap = (p, K, o) => this.heard(p, K, o);
  }
  // cap 隊長（玩家物件）、list 還有效的指令、offers 夢魘報的戰術、sug 現在的建議、sugAt／told 上次建議的時間、run 正在喊的戰術
  // lead：指揮型角色的夢魘（server/mind-lead.js）。沒有真人隊長的時候由他下指令；真人一當隊長他就不算數（改當參謀，只給建議），真人不當了再輪到他
  // 權責：staff 報到過的指揮（照先後；第一個就是 lead，其他的負責情報）、vice 指揮倒下的時候暫代的一般夢魘。現在說了算的是 chair()
  fresh() { return { cap: null, list: [], offers: new Map(), sug: null, sugAt: -99, told: {}, run: null, lead: null, leadAt: -99, staff: [], vice: null }; }
  // 現在替隊伍下指令的夢魘：主導的指揮站著就是他；他倒下了 → 下一位站著的指揮 → 暫代的夢魘；都沒有就還是他（等他回來）。有真人隊長 = 沒有
  chair(S) { const l = S.lead; if (S.cap || !l) return null; if (l.alive) return l; for (const q of S.staff) if (q !== l && q.alive && !q.gone) return q; const v = S.vice; return v && v.alive && !v.gone ? v : l; }
  ix(p) { return this.room.mode.teams ? (p.team ? 1 : 0) : 0; }
  of(p) { return this.side[this.ix(p)]; }
  man(p) { let s = this.men.get(p); if (!s) this.men.set(p, (s = { last: -99, times: [], hush: 0, sel: null, spoke: null })); return s; }
  human(p) { return !!p && !p.gone && !p.zb && !p.bot && !p.fill; }
  mates(p) { const out = []; for (const q of this.room.players.values()) if (!q.gone && this.radio.mates(q, p)) out.push(q); return out; }
  // 夢魘看得到的：隊上哪幾個是真人（名單上本來就看得出來誰是電腦）、隊長是誰（大家的畫面上都有）
  // sug：現在有一條建議在等真人按 T，裡面有我的位置——要用到的招先留一下
  crewOf(p) { if (!this.radio.on) return { men: [], cap: 0, sug: 0, lead: 0 }; const S = this.of(p), c = S.cap, g = S.sug, o = g && this.room.time - S.sugAt < 2 ? g.o : null; return { sug: o && (o.a === p.id || o.b === p.id || o.c === p.id) ? { play: o.play, slot: o.a === p.id ? 'a' : o.b === p.id ? 'b' : 'c' } : 0, men: this.mates(p).filter((q) => this.human(q)).map((q) => q.id), cap: c ? c.id : 0, lead: (this.chair(S) || 0).id || 0, chief: S.lead && !S.lead.gone ? S.lead.id : 0 }; }      // lead 現在下指令的（暫代的也算）、chief 主導的那一位指揮（有真人隊長的時候 lead = 0、chief 還在：他當參謀）

  // ------------------------------------------------------------------ 收訊息。回傳 false = 格式不對，不然是給瀏覽器的回應
  take(p, d) {
    if (!Array.isArray(d) || d.length !== 5 || !d.every((v) => Number.isInteger(v))) return false;
    const [op, a, b, x, y] = d; if (op < 1 || op > 4 || a < 0 || a > 999 || b < 0 || b > 1e9 || Math.abs(x) > 1e5 || Math.abs(y) > 1e5) return false;
    if (!this.human(p)) return no('mode'); const now = this.room.time, s = this.man(p);
    if (op === 2) { if (a > 2) return false; if (now - s.last < GAP) return no('fast'); const r = this.captain(p, a, b); if (r.ok) s.last = now; return r; }
    const K = op === 1 ? KINDS[a] : null; if (op === 1 && !(K && (K.man || K.cmd || K.pub))) return false; if (op === 4 && !PLAYS[a]) return false;
    if (!p.alive) return no('dead'); if (this.room.match.state !== 1) return no('wait');
    if (now < s.hush) return no('quiet', Math.ceil((s.hush - now) * 10) / 10);
    if (now - s.last < GAP) return no('fast');
    while (s.times.length && now - s.times[0] > SPAN) s.times.shift();
    const r = op === 1 ? this.say(p, K, b, x, y, s, now, true) : op === 3 ? this.reply(p, now, true) : this.call(p, a, b, now, true);
    if (!r.ok) return r;                                 // 沒有說出去的不算次數
    if (s.times.length >= MOST) { s.hush = now + HUSH; s.times.length = 0; return no('quiet', HUSH); }
    s.last = now; s.times.push(now); return op === 1 ? this.say(p, K, b, x, y, s, now) : op === 3 ? this.reply(p, now) : this.call(p, a, b, now);
  }

  // ------------------------------------------------------------------ 說話的人自己的情況：全部由伺服器查
  about(p, now) {
    const o = { man: 1, sure: 1, mx: p.x, my: p.y, hp: Math.round(100 * p.hp / p.maxHp), n: 0 };
    for (const q of this.room.players.values()) if (this.foe(p, q) && dist(p, q) < NEAR && Sight.seen(this.room, p, q)) o.n++; return o;
  }
  foe(p, q) { return q !== p && q.alive && !q.gone && !this.room.ally(p, q); }
  // 他正對著誰：準心方向上最近的、看得到的敵人
  facing(p) {
    let b = null, bs = 1e9; for (const q of this.room.players.values()) {
      if (!this.foe(p, q) || !Sight.seen(this.room, p, q)) continue; const d = dist(p, q); let a = Math.abs(Math.atan2(q.y - p.y, q.x - p.x) - p.aim) % (2 * Math.PI); if (a > Math.PI) a = 2 * Math.PI - a; const s = d * (1 + a * 1.4); if (s < bs) { bs = s; b = q; }
    }
    return b;
  }
  // 我的大招還要幾秒：有終結技看終結技，不然看冷卻最久的那一招
  ultIn(p, now) {
    const c = p.chr; let k = c.ult && CHARS.ultUnlocked(c, p.bf ? p.bf.mask : 0) ? c.ult : null; if (!k) for (const q of c.allSkills || []) if (q && !q.evolved && !q.ult && (!k || q.cooldown > k.cooldown)) k = q;
    return k ? { uid: k.uid, cd: Math.round(Math.max(0, (p.ccd[k.cdUid] || 0) - now) * 10) / 10 } : { cd: 0 };
  }

  // dry = 只檢查、不說出去
  say(p, K, who, x, y, s, now, dry) {
    const room = this.room, team = this.radio.on, map = room.map; if (team ? K.pub : !K.pub) return no('mode');
    if (team && !this.mates(p).length) return no('alone');
    if (K.cmd && this.of(p).cap !== p) return no('nocap');
    if (K.id === 'boom' && !room.mode.boss || K.id === 'here' && room.mode.boss) return no('mode');
    if (K.at && (x < 0 || y < 0 || x > map.PW || y > map.PH)) return no('out');
    let q = null; if (K.aim) {
      if (!who) return no('target'); q = Sight.find(room, p, who); if (!q || q === p) return no('unseen');
      if (K.aim === 'foe') { if (room.ally(p, q)) return no('foe'); if (!Sight.seen(room, p, q)) return no('unseen'); } else if (!this.radio.mates(p, q)) return no('mate'); else if (!q.alive) return no('unseen');
    }
    if (dry) return YES;
    if (K.id === 'look' && room.coop && q.zb && !q.bo) K = KINDS[CODE.sweep];                       // Boss 的召喚物、喪屍：先清掉這個
    const m = this.about(p, now); m.k = K.code; m.x = K.at ? x : p.x; m.y = K.at ? y : p.y;
    if (q) { m.who = Sight.idFor(room, p, q); m.x = q.x; m.y = q.y; }
    else if (K.id === 'boom') { const b = this.boss(p); if (b) { m.who = b.id; m.x = b.x; m.y = b.y; } }
    else if (K.id === 'aidme' || K.id === 'charge' || K.id === 'leaving' || K.id === 'myult' || K.pub) { const f = K.pub ? this.partner(p, s, K, now) : this.facing(p); if (f) m.who = Sight.idFor(room, p, f); }
    if (K.id === 'myult') Object.assign(m, this.ultIn(p, now));
    if (K.id === 'care') { s.sel = { p: q, until: now + SEL }; }
    if (K.cmd) return this.issue(p, K, q, m, s, now);
    if (K.pub) for (const t of room.players.values()) if (this.human(t) && t !== p && this.radio.hears(t, p)) this.man(t).spoke = { p, t: now };
    this.radio.post(p, m); return YES;
  }
  boss(p) { for (const q of this.room.players.values()) if (q.bo && q.alive && Sight.seen(this.room, p, q)) return q; return null; }
  // 混戰的短句對著誰說：回答（好、不要、謝了）是剛剛跟我說話的那個人，其他的是準心對著的人
  partner(p, s, K, now) { const l = s.spoke; if ((K.id === 'yes' || K.id === 'nope' || K.id === 'thanks') && l && now - l.t < 5 && l.p.alive && !l.p.gone && Sight.seen(this.room, p, l.p)) return l.p; return this.facing(p); }
  // ------------------------------------------------------------------ 隊長
  captain(p, a, b) {
    if (!this.radio.on) return no('mode'); const S = this.of(p);
    if (a === 1) { if (S.cap === p) return YES; if (S.cap) return no('taken'); this.crown(S, p); return YES; }
    if (S.cap !== p) return no('nocap'); if (a === 0) { this.crown(S, null); return YES; }
    const q = this.room.byId.get(b); if (!q || !this.radio.mates(p, q)) return no('mate'); if (!this.human(q)) return no('human'); this.crown(S, q); return YES;
  }
  crown(S, p) { S.cap = p; this.drop(S); }
  // ------------------------------------------------------------------ 指揮型角色的夢魘
  // 報到：先到的主導，後到的排在後面（負責情報；主導的倒下時照順序接手）。真人、不是自己這一隊的不能報
  // vice = 一般的夢魘說「我暫代」：只有主導的指揮倒下、沒有別的指揮站著、也還沒有人暫代的時候才算數（先說的那一個；指揮一回來就交還，見 tick）
  claim(p, on, vice) {
    if (!this.radio.on || this.human(p) || p.zb) return; const S = this.of(p);
    if (vice) { if (!on) { if (S.vice === p) S.vice = null; return; } const b = this.chair(S); if (S.lead && !S.cap && p.alive && b === S.lead && !b.alive && S.staff.indexOf(p) < 0) { S.vice = p; this.mark(); } return; }
    const i = S.staff.indexOf(p);
    if (!on) { if (i >= 0) S.staff.splice(i, 1); if (S.lead === p) { S.lead = S.staff[0] || null; S.vice = null; if (!S.cap) this.drop(S); } return; }
    if (i < 0) S.staff.push(p); if (!S.lead || S.lead.gone || this.of(S.lead) !== S) S.lead = S.staff[0];
  }
  /*
   * 指揮下的一道指令。m 由他自己填（他看到的、聽來的；自己的位置和血量），這裡只管「能不能說」、記進還有效的清單、加上第幾道。
   * 規則和真人隊長一樣：站著、比賽正在打、兩道之間至少 GAP 秒、只對一個人的要是自己的隊友；有真人隊長的時候一律不算數。
   * 「集火他」說的可以是隊友回報、他自己現在看不到的人（真人隊長要自己看得到才能標）。「照顧他」是情報不是指令，只帶著對象送出去；指揮才能說的那幾句（shared/lines.js 帶 lead 的：誰能斷後、拖幾秒、檢討）也是。回傳第幾道（0 = 沒有說出去）
   */
  bid(p, m) {
    const S = this.of(p), K = m && KINDS[m.k], now = this.room.time; if (!this.radio.on || this.chair(S) !== p || S.cap || !K || !(K.cmd || K.id === 'care' || K.lead) || !p.alive || this.room.match.state !== 1 || now - S.leadAt < GAP - 0.01) return 0;
    const one = m.to ? this.room.byId.get(m.to) : null; if (m.to && !(one && one.alive && !one.gone && this.radio.mates(p, one))) return 0;
    const q = K.aim && m.who ? Sight.find(this.room, p, m.who) : null; if (K.aim && !(q && q.alive && (K.aim === 'foe' ? !this.room.ally(p, q) : this.radio.mates(p, q)))) return 0;
    S.leadAt = now; const c = Object.assign({}, m); delete c.man; delete c.oid; if (one) c.to = one.id; else delete c.to;
    if (!K.cmd) return this.radio.post(p, c) ? -1 : 0;
    if (S.run) this.halt(S, !one);
    const o = this.put(S, p, one, { k: K, code: K.code, q: K.aim === 'foe' ? q : null, sid: q && K.aim === 'foe' ? q.sid : '', who: m.who || 0, x: m.x, y: m.y, until: now + (SHORT[K.id] || LIFE) }, now);
    c.oid = o.id; return this.radio.post(p, c) ? o.id : 0;
  }
  drop(S) { if (S.run) this.halt(S, true); S.list = []; S.run = null; S.sug = null; this.mark(); }
  mark() { this.any = this.side.some((S) => S.list.length > 0); }

  // ------------------------------------------------------------------ 指令
  issue(p, K, q, m, s, now) {
    const S = this.of(p), sel = s.sel, one = sel && now < sel.until && sel.p.alive && !sel.p.gone && this.radio.mates(p, sel.p) ? sel.p : null; s.sel = null;
    if (S.run) this.halt(S, !one);                       // 對全隊的新指令：聽到的人自己會放下手上那一套；只對一個人的，要告訴其他人停
    const o = this.put(S, p, one, { k: K, code: K.code, q, sid: q ? q.sid : '', who: m.who || 0, x: m.x, y: m.y, until: now + (SHORT[K.id] || LIFE) }, now);
    m.oid = o.id; if (one) m.to = one.id; this.radio.post(p, m); return YES;
  }
  // 放進還有效的清單：蓋掉舊的
  put(S, p, one, o, now) {
    Object.assign(o, { id: this.seq++, by: p, to: one, skip: new Set(), ans: new Map(), t: now });
    if (one) { S.list = S.list.filter((l) => l.to !== one); for (const l of S.list) if (!l.to) l.skip.add(one); S.list = S.list.filter((l) => l.to || this.crew(l).length); } else S.list = [];
    S.list.push(o); this.mark(); return o;
  }
  // 這道指令是對誰下的
  crew(o) { return o.to ? (o.to.gone ? [] : [o.to]) : this.mates(o.by).filter((q) => !o.skip.has(q)); }
  // 對這個人還有效的最新一道
  forWho(p) { const L = this.of(p).list; for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; if (o.by !== p && (o.to ? o.to === p : !o.skip.has(p))) return o; } return null; }
  // 簡單到困難：現在該照哪一道做（還沒反應過來、聽不懂的不算）
  forBot(p) { if (!this.any) return null; const o = this.forWho(p); return o && !o.play && BASIC[o.k.id] && this.room.time >= Math.max(o.t, p.bornAt || 0) + (LAG[p.lvl] || 0.4) ? o : null; }

  // 每一句說出口的話都會經過這裡：記下誰回了哪一道指令
  heard(p, K, o) {
    if (this.radio.open) { if (!this.human(p) && K.pub) for (const t of this.room.players.values()) if (this.human(t) && o.who && Sight.find(this.room, p, o.who) === t) this.man(t).spoke = { p, t: this.room.time }; return; }
    const S = this.of(p), R = S.run;
    if (R && p !== R.by && (K.id === 'can' || K.id === 'no') && o.who === R.by.id && R.o) {
      const sl = R.need.has(p); if (K.id === 'can') { R.yes.set(p, o.eta || 0); R.o.ans.set(p, o.num > 0 ? [2, o.num, this.room.time + o.num] : [1, 0, 0]); }
      else if (o.re === CODE.play) { R.o.ans.set(p, [3, o.why || 0, 0]); if (sl && R.st === 'ask') R.no = true; }
    }
    if (R && K.id === 'halt' && o.play === R.play && p !== R.by) this.finish(S);                    // 出第一招的人說沒中
    if (K.re && o.oid) for (const l of S.list) if (l.id === o.oid) l.ans.set(p, K.id === 'late' ? [2, o.num || 1, this.room.time + (o.num || 1)] : K.id === 'cant' ? [3, o.why || 0, 0] : [1, 0, 0]);
  }

  // 按 T。先看建議，再看最新的指令
  reply(p, now, dry) {
    if (!this.radio.on) return no('mode'); const S = this.of(p), g = S.sug;
    if (g && g.to === p && now < g.until) { if (dry) return YES; S.sug = null; this.launch(p, g.o, now); return YES; }
    const o = this.forWho(p); if (!o || o.ans.has(p)) return no('none'); if (dry) return YES;
    const m = this.about(p, now); m.k = CODE.aye; m.who = o.by.id; m.re = o.code; m.oid = o.id; this.radio.post(p, m); return YES;
  }

  // ------------------------------------------------------------------ 戰術
  // 夢魘報上現在做得出來的：[{ play, v, who, a, b, c, x, y, tx, man（要真人幫忙）, held（隊長的指令還在，自己不能喊） }]
  offer(p, list) { if (this.radio.on) this.of(p).offers.set(p, { t: this.room.time, list }); }
  best(S, now, ok) {
    const by = new Map(); for (const [p, q] of S.offers) { if (now - q.t > FRESH || !p.alive || p.gone) { if (now - q.t > 5) S.offers.delete(p); continue; } for (const o of q.list) if ((!ok || ok(o, p)) && (!by.has(o.play) || by.get(o.play).v < o.v)) by.set(o.play, Object.assign({ from: p }, o)); }
    return [...by.values()].sort((a, b) => b.v - a.v);
  }
  call(p, play, who, now, dry) {
    if (!this.radio.on) return no('mode'); const S = this.of(p); if (S.cap !== p) return no('nocap'); const o = this.best(S, now, (q) => q.play === play)[0]; if (!o) return no('gone'); if (dry) return YES;
    this.launch(p, o, now); return YES;
  }
  launch(p, o, now) {
    const S = this.of(p), D = PLAYS[o.play]; if (S.run) this.halt(S, true); const m = this.about(p, now);
    Object.assign(m, { k: CODE.play, play: o.play, num: o.play, v: 99, who: Sight.relay(this.room, p, o.who), a: o.a || 0, b: o.b || 0, c: o.c || 0, x: o.x, y: o.y, tx: o.tx || 0 });
    const q = Sight.find(this.room, o.from, o.who), need = new Set([m.a, m.b, m.c].filter(Boolean).map((id) => this.room.byId.get(id)).filter((t) => t && t !== p && !this.human(t)));
    const L = this.put(S, p, null, { k: KINDS[CODE.play], code: CODE.play, play: o.play, q, sid: q ? q.sid : '', who: m.who, x: o.x, y: o.y, until: now + 14 }, now); m.oid = L.id;
    S.run = { by: p, play: o.play, who: m.who, q, need, yes: new Map(), no: false, st: 'ask', t: now, at: 0, end: 0, quick: !!o.quick, span: o.span || 4, o: L, D }; S.sugAt = now; this.radio.post(p, m);
  }
  halt(S, quiet) { const R = S.run; if (!R) return; if (!quiet) this.radio.post(R.by, Object.assign(this.about(R.by, this.room.time), { k: CODE.halt, play: R.play, who: R.who })); this.finish(S); }
  finish(S) { const R = S.run; S.run = null; if (R) { R.o.until = Math.min(R.o.until, this.room.time + (R.no ? 2.5 : 0.8)); } }      // 有人做不到：原因多留一下讓隊長看得到
  tickRun(S, now) {
    const R = S.run; if (!R) return; const lost = R.q && (!R.q.alive || R.q.gone) || !R.by.alive || R.by.gone;
    if (R.st === 'ask') {
      if (lost || R.no) { this.halt(S); return; } for (const t of R.need) if (!t.alive || t.gone) { this.halt(S); return; }
      if ([...R.need].every((t) => R.yes.has(t))) { let w = 0; for (const v of R.yes.values()) w = Math.max(w, v); R.st = 'set'; R.at = now + w; } else if (now - R.t > WAIT) { this.halt(S); return; }
    }
    if (R.st === 'set' && now >= R.at) {
      const eta = R.quick ? 0.2 : COUNT; this.radio.post(R.by, Object.assign(this.about(R.by, now), { k: CODE.count, play: R.play, who: R.who, eta, num: R.quick ? 0 : 3 })); R.st = 'go'; R.end = now + eta + R.span; R.o.until = R.end;
    }
    if (R.st === 'go' && (lost || now > R.end)) this.finish(S);
  }

  // ------------------------------------------------------------------ 每個 tick（房間結算完之後）
  tick(now) {
    if (!this.radio.on) return;
    for (const S of this.side) {
      if (S.cap && (S.cap.gone || !this.human(S.cap) || this.of(S.cap) !== S)) this.crown(S, null);
      if (S.staff.length) { const ok = (q) => !(q.gone || this.human(q) || this.of(q) !== S || this.room.byId.get(q.id) !== q); if (!S.staff.every(ok)) S.staff = S.staff.filter(ok); }
      if (S.lead && S.staff[0] !== S.lead) { S.lead = S.staff[0] || null; S.vice = null; if (!S.cap) this.drop(S); this.mark(); }
      if (S.vice && (!S.lead || S.lead.alive || S.cap || S.vice.gone || this.of(S.vice) !== S || this.room.byId.get(S.vice.id) !== S.vice)) { S.vice = null; this.mark(); }      // 指揮回來了：交還
      if (S.list.length) { const n = S.list.length; S.list = S.list.filter((o) => now < o.until && !o.by.gone && !(o.q && (!o.q.alive || o.q.gone || o.q.sid !== o.sid)) && !(o.k.id === 'follow' && !o.by.alive) && (!o.to || !o.to.gone)); if (S.list.length !== n) this.mark(); }
      this.tickRun(S, now);
    }
    if (this.room.match.state !== 1) { if (this.any) for (const S of this.side) this.drop(S); return; }
    for (const S of this.side) for (const o of S.list) if (!o.play) for (const q of this.crew(o)) if (LAG[q.lvl] && q.alive && !o.ans.has(q) && now >= Math.max(o.t, q.bornAt || 0) + LAG[q.lvl]) this.answer(q, o, now);
    if (now >= this.at) { this.at = now + 0.2; for (const S of this.side) this.suggest(S, now); }
  }
  // 簡單到困難、蛆蛆的回覆：聽得懂的說「收到」，聽不懂的說聽不懂；蛆蛆什麼都說「好」。自由行動不用回
  answer(q, o, now) {
    if (o.k.id === 'free') { o.ans.set(q, [1, 0, 0]); return; }
    const m = { sure: 1, mx: q.x, my: q.y, hp: Math.round(100 * q.hp / q.maxHp), who: o.by.id, re: o.code, oid: o.id }; if (q.lvl === 'maggot') m.k = CODE.okay; else if (BASIC[o.k.id]) m.k = CODE.aye; else { m.k = CODE.cant; m.why = WHY_CODE.huh; }
    this.radio.post(q, m); if (!o.ans.has(q)) o.ans.set(q, [0, 0, 0]);
  }
  // 建議：要真人幫忙才做得出來的戰術、或隊長的指令還在所以夢魘自己不能喊的。給隊長；沒有隊長就給最近的真人
  suggest(S, now) {
    const g = S.sug; if (g && (now >= g.until || !g.to.alive || g.to.gone || !this.best(S, now, (q) => q.play === g.o.play).length)) S.sug = null;      // 過期、或已經做不出來了
    if (S.sug || S.run || now - S.sugAt < SUG.gap) return;
    const o = this.best(S, now, (q) => (q.man || q.held) && q.v >= SUG.v && now - (S.told[q.play] || -99) > SUG.gap)[0]; if (!o) return;
    let to = S.cap && S.cap.alive ? S.cap : null; if (!to) { let bd = 330; for (const q of this.mates(o.from)) if (this.human(q) && q.alive && dist(q, o.from) < bd) { bd = dist(q, o.from); to = q; } }
    if (!to || (o.man && [o.a, o.b, o.c].indexOf(to.id) < 0)) return; S.sug = { to, o, until: now + SUG.show }; S.sugAt = now; S.told[o.play] = now;
  }

  // ------------------------------------------------------------------ 給瀏覽器的那一份（有變才送）
  snap(p, msg) {
    if (!this.radio.on || !this.human(p)) return; const S = this.of(p), now = this.room.time, R = this.room, id = (w) => (w ? Sight.relay(R, p, w) : 0);
    const cap = S.cap === p, tact = cap ? this.best(S, now).slice(0, LINES.TACTS).map((o) => [o.play, id(o.who)]).sort((a, b) => a[0] - b[0]) : 0, g = S.sug && S.sug.to === p ? S.sug.o : null;
    const own = S.list.filter((o) => o.by === p).map((o) => [o.id, o.code, id(o.who), o.to ? o.to.id : 0, o.play || 0, this.crew(o).map((q) => { const a = o.ans.get(q); return !q.alive && !(a && a[0] === 1) ? [q.id, 4, 0] : !a ? [q.id, 0, 0] : a[0] === 2 && now >= a[2] ? [q.id, 1, 0] : [q.id, a[0], a[0] === 2 ? Math.max(1, Math.ceil(a[2] - now)) : a[1]]; })]);
    const f = this.forWho(p), mine = f ? [f.id, f.code, id(f.who), Math.round(f.x), Math.round(f.y), f.to === p ? 1 : 0, f.play || 0, f.ans.has(p) ? 1 : 0] : 0;
    const cm = [S.cap ? S.cap.id : 0, tact, g ? [g.play, id(g.who), g.a === p.id ? 1 : g.b === p.id ? 2 : g.c === p.id ? 3 : 0] : 0, own, mine]; { const b = this.chair(S); if (b) cm.push(b.id, b === S.lead ? 0 : 1); else if (S.cap && S.lead) cm.push(S.lead.id, 2); }      // 第 6、7 欄（有才有）：現在替隊伍下指令的指揮（夢魘），0 = 就是他、1 = 暫代；有真人隊長的時候是參謀（2）
    const sig = JSON.stringify(cm); if (p.cmSig === sig) return; p.cmSig = sig; msg.cm = cm;
  }

  // ------------------------------------------------------------------ 進出、換場
  left(p) { this.men.delete(p); for (const S of this.side) { const i = S.staff.indexOf(p); if (i >= 0) S.staff.splice(i, 1); if (S.vice === p) S.vice = null; if (S.lead === p) { S.lead = S.staff[0] || null; S.vice = null; if (!S.cap) this.drop(S); } if (S.cap === p) this.crown(S, null); S.offers.delete(p); for (const o of S.list) { o.ans.delete(p); o.skip.delete(p); } if (S.sug && S.sug.to === p) S.sug = null; } }
  back(p) { p.cmSig = null; }
  // 新的一回合：指令全部取消。兩隊的模式重新分過隊，隊長也重選；合作的模式隊長留著
  round() { for (const S of this.side) { const c = S.cap; this.drop(S); S.offers.clear(); S.told = {}; S.sugAt = -99; S.cap = this.room.mode.teams ? null : c; if (this.room.mode.teams) { S.lead = null; S.staff = []; S.vice = null; } } for (const s of this.men.values()) { s.sel = null; s.spoke = null; } }
}

module.exports = { Orders, GAP, SPAN, MOST, HUSH, LIFE, BASIC, SUG };
