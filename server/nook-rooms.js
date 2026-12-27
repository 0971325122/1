'use strict';
/*
 * PIXEL ARENA - 賭場原有區域的細節（V0.58）：外場、大廳、硬幣廳、酒吧、二十一點區、賽馬場、餐廳、紅廳、包廂、溫室、迴廊、經理室、頂樓、金庫、監控室、警衛室、小黑屋
 *
 * 裝到 Nook.prototype（server/nook.js 開頭有說明）。數字在 shared/nook.js 的 RULES。
 * 聽來的事（overhear）：代號 0 閒話 1 哪扇員工門會沒關好 2 哪一台機器在做局 3 哪匹馬 4 經理什麼時候走開 5 幾秒後換班 6 誰贏最多 7 哪支監視器壞了 8 警衛的屋子；真假照夜有多深（只有酒吧會假）。
 */
const C = require('../shared/casino.js');
const N = require('../shared/nook.js');
const G = require('../shared/gamble.js');
const { spread, navOf } = require('./casinolaw.js');
const { RULES: R, ITEMS, itemAt } = N;

exports.install = function (Nook) {
  const P = Nook.prototype, on = (id, f) => { P['on_' + id] = f; }, done = (id, f) => { P['done_' + id] = f; }, pick = (id, f) => { P['pick_' + id] = f; };
  const D = {}; C.doors.forEach((d) => { D[d.id] = d.i; }); P.D = D;
  P.setup = function () { this.townSetup(); this.ringSetup(); this.depotSetup(); };

  // ================================================================== 外場、後巷
  on('kick', function (p, q) {
    if (!this.cooled('kick' + q.i, R.kick.cool)) return this.tell(p, 'kicked'); this.world('kick', q.x, q.y, p, q.arg); this.log(p, 'kick'); const r = this.rnd();
    if (q.arg && r < R.kick.back) { const n = this.c.cfg.money.drink; this.give(p, n); return this.tell(p, 'spat', n); }
    if (!q.arg && r < R.kick.drop) { this.room.heal(p, this.c.cfg.money.heal); return this.tell(p, 'fellout', this.c.cfg.money.heal); } if (p.hp > 10) p.hp -= R.kick.hurt; return this.tell(p, 'toe', R.kick.hurt);
  });
  on('iou', function (p) { this.clue(p, 'iou'); return this.paper(p, 'iou'); });
  on('sit', function (p, q, k) { if (!k.sit) this.log(p, 'sat', (C.areaAt(p.x, p.y) || { i: 0 }).i); return this.sitDown(p, q); });
  on('bin', function (p, q, k) { if (this.now < (k.cool['b' + q.i] || 0)) return this.tell(p, 'empty'); return this.start(p, q, R.bin.sec); });
  done('bin', function (p, q, k) { k.cool['b' + q.i] = this.now + R.bin.cool; this.log(p, 'bin'); this.rummage(p, R.bin); });
  P.rummage = function (p, S) { const r = this.rnd(); if (r < S.ticket) { const n = R.bin.worth[0] + G.pick(this.rnd, R.bin.worth[1] - R.bin.worth[0] + 1); if (this.add(p, 'ticket', n)) this.tell(p, 'ticket', n); return; } if (S.coin && r < S.ticket + S.coin) { this.st(p).oc++; this.dirty(p); this.tell(p, 'oldcoin', 1); return; } this.tell(p, 'junk', G.pick(this.rnd, 8)); };
  // 註冊櫃檯兌現撿到的賭票
  P.cash = function (p) { let n = 0, q; while ((q = this.take(p, 'ticket'))) n += q[1]; if (!n) return false; this.give(p, n); p.cz.seed += n; return this.tell(p, 'cashed', n); };
  on('horse', function (p, q, k) { if (this.now < (k.cool.horse || 0)) return this.tell(p, 'horsefull'); const s = this.take(p, 'sugar'); if (!s && !this.pay(p, R.feed.cost)) return true; k.cool.horse = this.now + 6; k.fed = (k.fed || 0) + 1; this.world('feed', q.x, q.y, p, s ? 2 : 1); this.log(p, 'fed'); return this.tell(p, s ? 'sugared' : 'fed', k.fed); });

  // ================================================================== 大廳
  on('wish', function (p, q, k) { if (this.now < (k.cool.wish || 0)) return true; if (!this.pay(p, R.wish.cost)) return true; k.cool.wish = this.now + 1.5; const lucky = this.rnd() < R.wish.back; this.world('wish', q.x, q.y, p, lucky ? 1 : 0); this.log(p, 'wish'); if (lucky) { this.give(p, R.wish.gives); return this.tell(p, 'wink', R.wish.gives); } return this.tell(p, 'wished', G.pick(this.rnd, 5)); });
  on('names', function (p) { return this.paper(p, 'names', this.board); });
  on('hatch', function (p, q) { if (this.now >= this.hatchUntil) { if (p.cz.lv !== 11) return false; this.hatchUntil = this.now + R.hatch; this.ver++; this.world('door', q.x, q.y + 44, p, 2); } this.clue(p, 'hatch'); return this.paper(p, 'hatch', p.id); });

  // ================================================================== 硬幣廳
  on('shake', function (p, q, k) {
    let m = null, bd = 40; for (const x of Object.values(C.machines)) { const d = Math.hypot(x.x - p.x, x.y - p.y); if (d < bd) { bd = d; m = x; } } if (!m || this.now < (k.cool.shake || 0)) return true; k.cool.shake = this.now + R.shake.cool; const who = this.c.pit.ring.get(m.id), mine = who === p; if (mine) return true; this.world('shake', m.x, m.y, p, m.id); this.log(p, 'shake');
    k.shakes = k.shakes.filter((t) => this.now - t < R.shake.window); k.shakes.push(this.now); if (who) { this.tell(who, 'shaken', 0, p.id); if (who.gst) this.c.pit.patrons.say(who.gst, 'accuse'); }
    if (k.shakes.length >= R.shake.angry) { k.shakes = []; this.c.law.crime(p, 'tamper'); return true; } if (this.rnd() < R.shake.coin) { const n = 1 + G.pick(this.rnd, 5); this.give(p, n); return this.tell(p, 'shookout', n); } return who ? this.tell(p, 'scolded', 0, who.id) : true;
  });
  on('snack', function (p) { return this.menu(p, 'snack'); });
  pick('snack', function (p, i) { const d = R.snacks[i]; if (!d) return; if (d.item) { if (this.st(p).bag.length >= R.bag) return void this.tell(p, 'bagfull'); if (this.pay(p, d.cost)) { this.add(p, d.item); this.tell(p, 'bought', itemAt[d.item]); } return; } if (p.hp >= p.maxHp) return void this.c.note(p, 13); if (this.pay(p, d.cost)) { this.room.heal(p, d.heal); this.tell(p, 'ate', d.heal); } });
  on('oldslot', function (p, q, k) { this.world('light', q.x, q.y, p, 0); this.log(p, 'oldslot'); if (k.cool.oldslot) return this.tell(p, 'dates'); k.cool.oldslot = 1; k.oc++; this.dirty(p); return this.tell(p, 'olddrop', 1); });

  // ================================================================== 酒吧
  on('song', function (p) { return this.menu(p, 'song', [this.now < this.song.until ? this.song.i : 0]); });
  pick('song', function (p, i, a, k) {
    if (i < 4) { if (!this.pay(p, R.song.cost)) return; this.song = { i: i + 1, until: this.now + R.song.last }; this.ver++; this.c.mood(p, 1); this.tell(p, 'song', i); this.log(p, 'song', i); return; }
    if (this.now < (k.cool.play || 0) || [...this.room.players.values()].some((o) => o !== p && o.cz && o.cz.nk && o.cz.nk.play)) return void this.tell(p, 'nopiano'); const S = R.play; k.play = { at: this.now, seed: Math.floor(this.rnd() * 1e6), n: S.notes }; k.cool.play = this.now + S.cool; this.world('song', p.x, p.y, p, k.play.seed); this.room.events.push(['Nq', p.id, k.play.seed, S.notes, S.beat]); this.log(p, 'piano');
  });
  // 彈完：瀏覽器回報彈對幾個音。時間對不上、離開了鋼琴就不算；小費有上限
  P.played = function (p, n) {
    const k = this.st(p), q = k.play, S = R.play; if (!q) return; k.play = null; if (n < 0 || n > q.n || this.now - q.at < S.beat * (q.n - 2) || this.now - q.at > S.beat * q.n + 12 || !this.at(p, 'song')) return; const g = n / q.n;
    if (g < S.boo) { this.world('crowd', p.x, p.y, p, 0); this.tell(p, 'booed'); return; } const tip = g < 0.5 ? 0 : Math.round(S.tip * Math.pow(g, 1.6)); this.world('crowd', p.x, p.y, p, 1 + Math.round(g * 2)); if (tip) this.give(p, tip); if (g > 0.85) this.c.mood(p, 1); this.tell(p, tip ? 'tipped' : 'quiet', tip);
  };
  on('carve', function (p) { this.log(p, 'carve'); return this.paper(p, 'carve', [p.cz.debt > 0 || this.st(p).pw.length ? p.id : 0]); });
  // 請某個人喝一杯（吧台的選單）
  P.treat = function (p, id) { const o = this.room.byId.get(id), T = R.treat; if (!o || o === p || !o.alive || !o.cz || Math.hypot(o.x - p.x, o.y - p.y) > 150) return this.tell(p, 'far'); if (!this.pay(p, T.cost)) return true; this.room.heal(o, T.heal); this.c.mood(p, 1); this.world('tray', o.x, o.y, o, 1); this.tell(o, 'treated', T.heal, p.id); this.log(p, 'treat', o.id); return this.tell(p, 'treat', 0, o.id); };
  // 旁邊的人在說什麼
  P.truth = function (kind) {
    const c = this.c, T = c.pit.race; if (kind === 1) return c.ajar ? c.ajar.i : c.nextDoor; if (kind === 2) { for (const q of this.room.players.values()) if (q.cz && !q.cg) for (const [id, m] of q.cz.slots) if (m.rig) return id; return -1; }
    if (kind === 3) { if (T.phase !== 'open') return -1; let b = 0; T.hs.forEach((h, i) => { if (G.power(h, T.form[i]) > G.power(T.hs[b], T.form[b])) b = i; }); return b; } if (kind === 4) return Math.round(N.until('away', this.now)); if (kind === 5) return Math.round(N.until('shift', this.now)); if (kind === 6) { const l = this.people().sort((a, b) => c.net(b.cz) - c.net(a.cz)); return l.length ? l[0].id : -1; } if (kind === 7) return N.deadCam(this.now); return -1;
  };
  P.falsehood = function (kind, was) { const r = (n) => G.pick(this.rnd, n), other = (n) => { const k = r(n - 1); return k >= was ? k + 1 : k; }; if (kind === 1) { const l = C.doors.filter((d) => d.kind === 'staff' && d.i !== was); return l[r(l.length)].i; } if (kind === 2) { const l = Object.keys(C.machines); return +l[r(l.length)]; } if (kind === 3) return other(6); if (kind === 4 || kind === 5) return 15 + r(200); if (kind === 6) { const l = this.people((q) => q.id !== was); return l.length ? l[r(l.length)].id : was; } if (kind === 7) return other(4); return was; };
  P.overhear = function (p, S) {
    if (S.a === 'chapel') { if (S.heard && this.now - S.heard < 20) return; S.heard = this.now; return void this.tell(p, 'pew', G.pick(this.rnd, 4)); } if (S.a === 'yard' || S.a === 'alley') return void this.tell(p, 'passer', G.pick(this.rnd, 12)); if (S.a === 'deep') return void this.tell(p, 'tide', G.pick(this.rnd, 5)); if (S.a === 'infirm') return; if (S.pool) return this.pool(p, S);
    const bar = S.a === 'bar', dine = S.a === 'dining', real = this.rnd() < (bar ? 0.55 : dine ? 0.4 : 0.28); if (!real) return void this.tell(p, dine ? 'deal' : 'chatter', G.pick(this.rnd, dine ? 8 : 16));
    const kind = 1 + G.pick(this.rnd, 7), was = this.truth(kind); if (was === -1 || (kind === 2 && was < 0)) return void this.tell(p, 'chatter', G.pick(this.rnd, 16)); const lie = bar && this.rnd() < R.lie * N.late(this.now); this.tell(p, 'rumor', kind, lie ? this.falsehood(kind, was) : was);
  };

  // ================================================================== 二十一點區
  on('felt', function (p) { this.log(p, 'felt'); return this.paper(p, 'felt'); });
  on('dealer', function (p, q, k) {
    if (this.now < (k.cool.dealer || 0)) return true; k.cool.dealer = this.now + 1.5; const t = this.c.pit.tables[q.arg], l = []; this.world('word', t.d.x, t.d.y - t.d.h / 2 - 9, p, G.pick(this.rnd, 7));
    for (const s of t.sitting()) { if (s.p === p) continue; let n = 0, at = -1; if (t.bets && t.bets.get(s.p)) { const b = t.bets.get(s.p); n = b.total; let top = 0; if (b.m) for (const [i, v] of b.m) if (v > top) { top = v; at = i; } } else if (s.bet) n = s.bet; l.push([s.p.id, n, at]); if (l.length > 3) break; } if (l.length) this.tell(p, 'watching', q.arg, l); return true;
  });

  // ================================================================== 賽馬場
  on('stall0', function (p) { this.log(p, 'stall'); return this.paper(p, 'stall'); });
  on('stroke', function (p, q, k) { if (this.now < (k.cool.stroke || 0)) return true; k.cool.stroke = this.now + 2; const s = this.take(p, 'sugar'); this.world('feed', p.x - 14, p.y - 6, p, s ? 2 : 0); return this.tell(p, s ? 'sugared' : 'stroke', s ? 3 : (q.arg * 3 + G.pick(this.rnd, 2)) % 6); });
  on('stand', function (p, q, k) { if (this.now < (k.cool['s' + q.i] || 0)) return this.tell(p, 'swept'); return this.start(p, q, R.stand.sec); });
  done('stand', function (p, q, k) { k.cool['s' + q.i] = this.now + R.stand.cool; this.rummage(p, R.stand); });
  on('scope', function (p) { const T = this.c.pit.race, l = []; for (const [o, b] of T.bets) { if (o === p || this.c.pit.gone(o)) continue; let top = 0, at = -1; for (const [i, n] of b.m) if (n > top) { top = n; at = i; } if (at >= 0) l.push([o.id, at, top]); } l.sort((a, b) => b[2] - a[2]); this.log(p, 'scope'); return this.paper(p, 'scope', [l.slice(0, 5), T.hs.map((h) => h[0])]); });
  // 沙地越跑越亂，跑幾場整一次
  P.raced = function () { this.runs = (this.runs || 0) + 1; if (this.runs >= R.sand.clean) { this.runs = 0; this.sand = 0; } else this.sand = Math.min(1, this.sand + R.sand.step); this.ver++; };

  // ================================================================== 餐廳、休息室
  on('meal', function (p) { return this.menu(p, 'meal'); });
  pick('meal', function (p, i) { const d = R.meals[i]; if (!d) return; if (p.hp >= p.maxHp && !d.speed) return void this.c.note(p, 13); if (!this.pay(p, d.cost)) return; this.meals.push({ p, d, at: this.now + 2.5 }); this.tell(p, 'ordered', i); });
  on('nap', function (p, q) { this.log(p, 'nap'); this.sitDown(p, q, { nap: true, heal: R.nap.heal, until: this.now + R.nap.wake, quiet: true }); if (this.st(p).sit) this.tell(p, 'dream', G.pick(this.rnd, 6)); return true; });
  on('faces', function (p) { this.clue(p, 'faces'); return this.paper(p, 'faces'); });
  // 鋼琴停下來：有不該出現的人走進餐廳（等級不夠、被通緝、換過裝）
  P.uneasy = function (now) { let who = null; for (const p of this.people()) { const A = C.roomAt(Math.floor(p.x / 16), Math.floor(p.y / 16)), s = p.cz; if (A && (A.id === 'dining' || A.id === 'lounge') && (s.base < 4 && s.lv < 4 || s.stars || s.dg)) who = p; } if (who && this.stranger !== who.id) { this.stranger = who.id; this.hushUntil = now + R.hush; this.ver++; } else if (!who) this.stranger = 0; };

  // ================================================================== 紅廳
  // 第一次坐下之前要簽名（casinoperk／gamble 的 sit 先問這裡）
  P.maySit = function (p, d) { if (p.gst || d.f !== 1) return true; const A = C.areaAt(d.x, d.y); if (!A || A.id !== 'red' || this.st(p).signed) return true; this.menu(p, 'sign', d.i); return false; };
  pick('sign', function (p, i, a, k) { if (i !== 0) return; k.signed = true; this.log(p, 'signed'); this.tell(p, 'signed'); const t = C.tables[a]; if (t && t.f === 1 && Math.hypot(t.x - p.x, t.y - p.y) < 110) this.c.pit.sit(p, t); });
  on('nails', function (p) { this.log(p, 'nails'); return this.paper(p, 'nails', this.lost); });

  // ================================================================== 包廂
  on('bell', function (p, q) { return this.menu(p, 'bell', q.arg); });
  P.roomOf = function (p) { const A = C.areaAt(p.x, p.y); return A && /^box/.test(A.id) ? A.id : null; };
  pick('bell', function (p, i) {
    const id = this.roomOf(p); if (!id) return; if (i === 0) { if (!this.pay(p, R.room.cost)) return; this.meals.push({ p, d: R.room, at: this.now + R.room.wait, room: id }); this.tell(p, 'roomsoon', R.room.wait); return; }
    if (i === 1) { const t = this.c.pit.tables.find((q) => (C.areaAt(q.d.x, q.d.y) || {}).id === id); if (!t || !this.cooled('deal' + id, 20)) return void this.tell(p, 'notnow'); let n = 0; for (let j = 0; j < 2; j++) if (this.c.pit.patrons.summon(t)) n++; this.tell(p, n ? 'dealercome' : 'notnow'); }
  });
  on('wall', function (p) {
    this.log(p, 'wall'); const l = this.people((q) => (C.areaAt(q.x, q.y) || {}).id === 'box1'), t = this.c.pit.tables.find((q) => (C.areaAt(q.d.x, q.d.y) || {}).id === 'box1'); return this.tell(p, 'wall', l.length, [l.slice(0, 3).map((q) => q.id), t && t.people ? (t.pot === undefined ? t.min : Math.round(t.pot)) : 0]);
  });
  // 鎖太久沒動靜：服務生來敲門，沒有回應就把門打開看看
  P.boxes = function (now) {
    for (const i of this.c.locked) {
      const id = C.doors[i].b, l = this.people((q) => (C.areaAt(q.x, q.y) || {}).id === id), S = this.was['bx' + i] || (this.was['bx' + i] = { sig: '', at: now, knock: 0 }), sig = l.map((q) => q.id + '.' + Math.round(q.x / 6) + '.' + Math.round(q.y / 6) + '.' + Math.round(q.aim * 2) + (q.cz.seat ? q.cz.seat.t.ver : '')).join(); if (sig !== S.sig) { S.sig = sig; S.at = now; S.knock = 0; continue; }
      const b = C.doors[i].leafBox; if (!S.knock && now - S.at > R.knock.quiet) { S.knock = now; this.world('knock', b.x, b.y + b.h / 2, null, 1); for (const q of l) this.tell(q, 'service'); } else if (S.knock && now - S.knock > R.knock.answer) { this.c.locked.delete(i); this.c.ver++; this.open.set(i, now + 3); for (const q of l) this.tell(q, 'checked'); delete this.was['bx' + i]; }
    } for (const k in this.was) if (k.slice(0, 2) === 'bx' && !this.c.locked.has(+k.slice(2))) delete this.was[k];
  };

  // ================================================================== 溫室
  on('flower', function (p, q, k) { if (this.has(p, 'flower')) return this.tell(p, 'oneflower'); if (this.now < (k.cool['f' + q.i] || 0)) return this.tell(p, 'nobloom'); k.cool['f' + q.i] = this.now + 45; if (this.add(p, 'flower', q.i % 3)) { this.world('flower', p.x, p.y, p, 0); this.tell(p, 'picked'); this.log(p, 'flower'); } return true; });
  on('hide', function (p, q, k) { if (k.hide) k.hide = null; else { if (p.cz.stars && this.c.law.guards.some((g) => g.z.alive && g.mode === 'chase' && g.tgt === p.id && Math.hypot(g.z.x - p.x, g.z.y - p.y) < 90)) return this.tell(p, 'seen'); k.hide = { x: p.x, y: p.y }; this.tell(p, 'hid'); this.log(p, 'hid'); } this.touch(p); this.c.ver++; return true; });
  on('pool', function (p, q) { this.sitDown(p, q, { pool: 1, heal: 1 }); if (this.st(p).sit) { this.log(p, 'waited'); this.tell(p, 'wait'); } return true; });
  P.pool = function (p, S) { const l = this.people((o) => o !== p && (C.areaAt(o.x, o.y) || {}).id === 'green' && Math.hypot(o.x - p.x, o.y - p.y) < 110); if (l.length && S.met !== l[0].id) { S.met = l[0].id; this.tell(p, 'came', 0, l[0].id); } else this.tell(p, 'ripple', G.pick(this.rnd, 4)); };
  on('creeper', function (p, q) { this.world('curl', q.x, q.y, p, 0); return this.tell(p, 'curl'); });
  P.grow = function (now, dt) {
    const q = C.props.find((o) => o.t === 'creeper'); let b = null, bd = 420; for (const p of this.people()) { if ((C.areaAt(p.x, p.y) || {}).id !== 'green') continue; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; b = p; } } const V = this.creep;
    if (!b) { if (V.l > 26) { V.l = Math.max(26, V.l - 0.12 * dt); } return; } let a = Math.atan2(b.y - q.y, b.x - q.x) - V.a; a = Math.atan2(Math.sin(a), Math.cos(a)); V.a += Math.max(-0.05, Math.min(0.05, a)) * dt; V.l = Math.min(R.creep.reach, bd - 6, V.l + R.creep.speed * dt); if (Math.abs(V.l - (V.sl || 0)) > 3 || Math.abs(V.a - (V.sa || 0)) > 0.06) { V.sl = V.l; V.sa = V.a; this.ver++; }
  };

  // ================================================================== 迴廊、經理室
  on('rail', function (p) { return this.menu(p, 'rail'); });
  pick('rail', function (p, i, a) {
    if (i === 0) { const l = []; for (const q of this.room.players.values()) { if (!q.alive || q.gone || q === p) continue; const A = C.areaAt(q.x, q.y); if (A && A.id === 'hall') l.push([Math.round(q.x), Math.round(q.y), q.cg ? 1 : 0]); } this.log(p, 'lookout'); this.room.events.push(['Nl', p.id, R.lookout, l.slice(0, 24)]); return; }
    if (i > 6) return; const m = C.mirror(p.x, p.y); if (!m || !this.cooled('note' + p.id, 4)) return; void a; const F = C.floors[0], cx = (F.at[0] + 75) * 16, cy = (F.at[1] + 72) * 16, k = Math.min(1, 60 / (Math.hypot(cx - m.x, cy - m.y) || 1)), o = { x: 0, y: 0 }; this.room.map.resolveCircle(m.x + (cx - m.x) * k, m.y + (cy - m.y) * k, 6, o); this.notes.push({ id: this.noteId++, x: o.x, y: o.y, k: i - 1, by: p.id, until: this.now + R.note.last }); if (this.notes.length > R.note.most) this.notes.shift(); this.ver++; this.world('note', o.x, o.y, p, i); this.log(p, 'note', i);
  });
  on('file', function (p) {
    const s = p.cz; if (!N.away(this.now) && s.lv < C.NO) { this.tell(p, 'lookup'); const b = s.stars; this.c.law.crime(p, 'trespass'); if (s.stars > b) this.c.law.alertAll(p); return true; }
    const l = this.people((q) => !q.gst).map((q) => q.id); l.sort((a, b) => (b === p.id) - (a === p.id)); return this.menu(p, 'file', l.slice(0, 7));
  });
  pick('file', function (p, i, id) { if (!N.away(this.now) && p.cz.lv < C.NO) return void this.tell(p, 'lookup'); const q = this.room.byId.get(id); if (!q || !q.cz || q.gst) return; this.log(p, 'file', id); this.paper(p, 'file', [id, q.cz.base, q.cz.debt, this.st(q).pw.length, this.st(q).diary.slice().reverse().map((e) => [e[0], e[1], Math.max(0, Math.round(this.now - e[2]))])]); });

  // ================================================================== 頂樓
  on('city', function (p) { return this.paper(p, 'city'); });
  on('window', function (p) { this.log(p, 'window'); return this.paper(p, 'window', p.chr ? p.ch || 0 : 0); });
  on('signback', function (p) { this.clue(p, 'sign'); return this.paper(p, 'sign'); });
  on('wind', function (p, q) { return this.sitDown(p, q, { heal: 2, quiet: true }); });

  // ================================================================== 金庫、監控室、警衛室、小黑屋
  on('oldbox', function (p) { const k = this.st(p); if (!(k.cl & 1)) return this.tell(p, 'stuck'); this.clue(p, 'box'); if (!this.has(p, 'key') && !k.box.some((q) => q[0] === itemAt.key)) this.add(p, 'key'); return this.paper(p, 'box'); });
  on('keep', function (p) { if (p.cz.lv < G.RULES.box.lv) return this.c.sayTo(p, 7, G.RULES.box.lv); return this.menu(p, 'keep'); });
  pick('keep', function (p, i, a, k) { if (p.cz.lv < G.RULES.box.lv) return; const from = i === 0 ? k.bag : k.box, to = i === 0 ? k.box : k.bag, q = from[a]; if (!q) return; if (i === 0 && !ITEMS[q[0]].keep) return void this.tell(p, 'nokeep'); if (to.length >= (i === 0 ? 12 : R.bag)) return void this.tell(p, 'bagfull'); from.splice(a, 1); to.push(q); this.dirty(p); this.tell(p, i === 0 ? 'kept' : 'took', q[0]); });
  on('find', function (p) { return this.menu(p, 'find', this.people((q) => q !== p).slice(0, 8).map((q) => q.id)); });
  pick('find', function (p, i, id) { const q = this.room.byId.get(id); if (!q || !q.alive || q.cg) return void this.tell(p, 'nosignal'); const A = C.areaAt(q.x, q.y); if (!A) return void this.tell(p, 'nosignal'); this.log(p, 'watch', id); this.tell(p, 'found', A.i, id); this.room.events.push(['Nl', p.id, R.find, [[Math.round(q.x), Math.round(q.y), 2]]]); });
  on('locker', function (p, q) { if (this.uniform(p)) return this.tell(p, 'worn'); return this.start(p, q, 2); });
  done('locker', function (p, q, k) { k.uni = this.now + R.uniform.last; this.touch(p); this.ver++; this.c.law.sheath(p); this.log(p, 'uniform'); this.tell(p, 'uniform', R.uniform.last); });
  on('roster', function (p) { const L = this.c.law, on2 = L.guards.map((g) => [g.f, (C.byId[g.area] || { i: 0 }).i, g.z.alive ? 1 : 0]); return this.paper(p, 'roster', [Math.round(N.until('shift', this.now)), Math.round(N.until('away', this.now)), on2.slice(0, 16)]); });
  on('knock', function (p) { return this.menu(p, 'knock'); });
  pick('knock', function (p, i) { const A = C.areaAt(p.x, p.y); if (!A || !/^cell/.test(A.id) || i < 0 || i > 5) return; this.world('knock', p.x, p.y, p, 2 + i); const o = A.id === 'cell1' ? 'cell2' : 'cell1', l = this.people((q) => (C.areaAt(q.x, q.y) || {}).id === o); for (const q of l) this.tell(q, 'knocked', i); this.tell(p, l.length ? 'knock' : i === 5 ? 'knockback' : 'noanswer', i); });
  // 警衛室有人值班：換班的時候才空著。被看到就算闖進來
  P.duty = function (now) { if (N.gap(now) || this.c.law.frozen) return; for (const p of this.people()) { const s = p.cz; if ((C.areaAt(p.x, p.y) || {}).id !== 'guard' || s.lv >= C.NO || s.stars || s.held || s.jail || now < s.grace || this.uniform(p)) continue; const k = this.st(p); if (!k.dutyAt) { k.dutyAt = now + 1.2; this.tell(p, 'duty'); } else if (now >= k.dutyAt) { k.dutyAt = 0; this.c.law.crime(p, 'trespass'); this.c.law.alertAll(p); } } };

  // 磚後面的洞：還要挖幾下；挖一下，進度留著
  P.holeOf = function (cell) { return Math.max(0, R.dig.more / 2 - (this.tunnel[cell] || 0)); }; P.scoop = function (cell) { this.tunnel[cell] = (this.tunnel[cell] || 0) + 1; };
  // 通風口、地窖、送餐梯、下水道：要不要鑰匙、裡面有沒有人、會不會沾到味道
  P.passage = function (p, l, now) {
    if (l.key && !this.has(p, 'key')) { this.world('knock', p.x, p.y, p, 0); this.tell(p, 'lockedgate'); return false; } if (l.solo) { if (now < (this.shaft || 0)) { this.tell(p, 'shaft'); return false; } this.shaft = now + 5; this.world('grate', p.x, p.y, p, 1); } if (l.id === 'sewer') { this.st(p).smell = now + R.smell; this.touch(p); this.ver++; this.world('splash', p.x, p.y, p, 0); this.tell(p, 'stink'); } this.log(p, 'passage', l.i); return true;
  };

  // ================================================================== 每幾格跑一次的
  P.rooms = function (now) {
    const dt = 0.1; if (now >= this.nextCoin) { const F = R.floor; this.nextCoin = now + F.every[0] + this.rnd() * (F.every[1] - F.every[0]); const n = this.c.piles.filter((q) => q.coin).length; if (n < F.most && this.people((p) => !p.gst && (C.areaAt(p.x, p.y) || {}).id === 'coin').length) { const q = this.cell('coin'); this.c.piles.push({ id: this.c.pileId++, x: Math.round(q[0]), y: Math.round(q[1]), n: F.worth[0] + G.pick(this.rnd, F.worth[1]), until: now + F.last, by: 0, sid: null, coin: 1 }); this.c.ver++; } }
    for (let i = this.meals.length - 1; i >= 0; i--) { const m = this.meals[i]; if (now < m.at) continue; this.meals.splice(i, 1); const p = m.p; if (this.c.pit.gone(p) || !p.alive || (m.room && this.roomOf(p) !== m.room)) continue; this.world('tray', p.x, p.y, p, m.room ? 2 : 3); if (m.d.heal) this.room.heal(p, m.d.heal); if (m.d.speed) p.cz.fast = { until: now + m.d.last, mult: 1 + m.d.speed }; this.tell(p, 'served', m.d.heal || 0); }
    for (let i = this.notes.length - 1; i >= 0; i--) if (now >= this.notes[i].until) { this.notes.splice(i, 1); this.ver++; } this.grow(now, dt * 1); if (this.room.tick % 15 === 0) { this.uneasy(now); this.boxes(now); this.duty(now); this.jarTick(now); }
  };
  void spread; void navOf;
};
