'use strict';
/*
 * PIXEL ARENA - 三樓的玩樂（V0.59）：撞球室、遊藝場、舞廳、放映室。裝到 Lounge.prototype（server/lounge.js 開頭有說明）；數字在 shared/lounge.js 的 RULES。
 *
 * 撞球：四張桌子，一個人跟夢魘打，或等另一位玩家。先打進四顆的贏。物理在 shared/cue.js，結果由伺服器算。
 *   協定 ['Lg', 5（MENUS 的 cue 位置，見 GAME.cue）, 1 出桿, 角度 × 1000, 力道 0～100] / [5, 0] 離開；事件 ['Lp', 玩家, 'cue', 桌子的樣子]（變了就送）
 * 遊藝場的小遊戲：伺服器給種子和開始的時間，瀏覽器送回「第幾毫秒按的」或分數；時間對不上、分數超過上限就不算。拿到的是彩票，在櫃檯換獎品。
 * 舞廳：跟著拍子踩；放映室：四部片輪流放，坐著從頭看到尾會看出一點東西。
 */
const C = require('../shared/casino.js');
const L = require('../shared/lounge.js');
const Q = require('../shared/cue.js');
const N = require('../shared/nook.js');
const { RULES: R } = L, TAU = Math.PI * 2, GAME = { mole: 1, claw: 2, punch: 3, simon: 4, cue: 5, dance: 6, fish: 7 };
exports.GAME = GAME;
exports.install = function (Lounge) {
  const P = Lounge.prototype;
  P.setupPlay = function () { this.cues = C.props.filter((o) => o.t === 'billiard').map((o, i) => ({ i, o, a: null, b: null, who: '', bot: false, balls: Q.rack(), score: [0, 0], turn: 0, phase: 'idle', until: 0, shot: null, foul: 0 })); this.best = [0, 0, 0]; this.fever = 0; this.stone = 0; };
  P.leftPlay = function (p) { for (const t of this.cues) if (t.a === p || t.b === p) this.cueQuit(t, p); };
  // 開始一個小遊戲：hold = 期間站著不動
  P.begin = function (p, id, data, extra) { const k = this.st(p); k.game = Object.assign({ id, kind: GAME[id], at: this.now, hold: true }, extra); this.play(p, id, data); this.ver++; return true; };
  P.endGame = function (p) { const k = this.st(p); k.game = null; this.ver++; };

  // ================================================================== 遊藝場
  P.coinUp = function (p) { return this.pay(p, R.arcade.cost); };
  P.tickets = function (p, n, id) { if (n > 0) { const k = this.st(p); k.tix = Math.min(999, k.tix + n); this.touch(p); } return this.tell(p, n > 0 ? 'tickets' : 'notickets', n, id); };
  // 打地鼠：20 秒，種子決定哪一個洞什麼時候冒出來
  P.on_mole = function (p) { if (!this.coinUp(p)) return true; const seed = Math.floor(this.rnd() * 1e6); return this.begin(p, 'mole', [seed, R.mole.sec], { seed }); };
  P.msg_mole = function (p, k, G, d) { const n = d[0], sec = this.now - G.at, most = Math.floor(sec / 0.42) + 2; this.endGame(p); if (n < 0 || n > most || sec < R.mole.sec - 2.5) return this.tickets(p, 0); if (n >= 24) this.world('cheer', p.x, p.y, p, 1); return this.tickets(p, Math.floor(n / 3), n); };
  // 夾娃娃：爪子來回走，按下去的時間決定夾在哪；越靠近越有機會
  const clawAt = (seed, ms) => { const u = ((ms / 1000 * 0.62 + (seed % 97) / 97) % 2 + 2) % 2; return u < 1 ? u : 2 - u; };
  P.on_claw = function (p, q) { if (!this.coinUp(p)) return true; const seed = Math.floor(this.rnd() * 1e6), l = [0, 1, 2].map((i) => Math.round((0.18 + i * 0.3 + L.hash(seed, i) * 0.12) * 1000)); return this.begin(p, 'claw', [seed].concat(l), { seed, l, m: q.arg }); };
  P.msg_claw = function (p, k, G, d) {
    const ms = d[0], real = (this.now - G.at) * 1000; this.endGame(p); if (ms < 0 || Math.abs(ms - real) > 900) return this.tickets(p, 0); const x = clawAt(G.seed, ms) * 1000; let bd = 1e9; G.l.forEach((v) => { bd = Math.min(bd, Math.abs(v - x)); }); const win = bd < 1000 * R.claw.win && this.rnd() < 0.72; this.world('claw', p.x, p.y, p, win ? 1 : 0); this.play(p, 'clawend', [Math.round(x), win ? 1 : 0]);
    if (!win) return bd < 90 ? this.tell(p, 'clawslip') : this.tell(p, 'clawmiss'); if (this.c.nook.st(p).bag.length < N.RULES.bag) { this.c.nook.add(p, 'bear'); return this.tell(p, 'clawwin'); } return this.tickets(p, 12);
  };
  // 拳擊機：力量條來回跑
  const barAt = (seed, ms) => { const u = ((ms / 1000 * 1.9 + (seed % 89) / 89) % 2 + 2) % 2; return u < 1 ? u : 2 - u; };
  P.on_punch = function (p, q) { if (!this.coinUp(p)) return true; const seed = Math.floor(this.rnd() * 1e6); return this.begin(p, 'punch', [seed, this.best[q.arg] || 0], { seed, m: q.arg }); };
  P.msg_punch = function (p, k, G, d) {
    const ms = d[0], real = (this.now - G.at) * 1000; this.endGame(p); if (ms < 0 || Math.abs(ms - real) > 900) return this.tickets(p, 0); const v = barAt(G.seed, ms), big = { goliath: 1.35, wendigo: 1.2, dullahan: 1.1 }[this.whoOf(p)] || 1, n = Math.round(Math.min(999, (180 + 760 * v * v) * big)); this.world('punch', p.x, p.y, p, n); if (n >= 999) this.speak(null, 'smoke', 0, p.x, p.y - 20);
    const rec = n > (this.best[G.m] || 0); if (rec) this.best[G.m] = n; this.tell(p, rec ? 'record' : 'punched', n); return this.tickets(p, Math.floor(n / 180) + (rec ? 2 : 0));
  };
  // 夢魘快打：記住亮的順序，一輪比一輪長
  P.on_arcab = function (p) { if (!this.coinUp(p)) return true; const seed = Math.floor(this.rnd() * 1e6); return this.begin(p, 'simon', [seed], { seed }); };
  P.msg_simon = function (p, k, G, d) { const n = d[0], sec = this.now - G.at; this.endGame(p); let need = 0; for (let i = 1; i <= n; i++) need += (i + 2) * 0.42; if (n < 0 || n > 30 || sec < need * 0.8) return this.tickets(p, 0); return this.tickets(p, n, n); };
  P.on_prize = function (p, q, k) { return this.menu(p, 'prize', k.tix); };
  P.pick_prize = function (p, i, a, k) {
    const D = R.prizes[i]; if (!D) return; if (k.tix < D.cost) return void this.tell(p, 'fewtix', D.cost); if (D.item && this.c.nook.st(p).bag.length >= N.RULES.bag) return void this.tell(p, 'bagfull'); k.tix -= D.cost; this.touch(p);
    if (D.item) this.c.nook.add(p, D.item); if (D.heal) this.room.heal(p, D.heal); if (D.wear) { k.crown = this.now + 600; this.ver++; } this.tell(p, 'prized', i);
  };

  // ================================================================== 舞廳：八拍一組，32 步
  P.on_dance = function (p, q, k) { if (k.plate.length) return this.tell(p, 'handsfull'); const s = L.song(this.now), seed = s.k * 131 + 7; k.lie = { kind: 3, x: p.x, y: p.y, at: this.now + 1, heal: 0 }; return this.begin(p, 'dance', [seed, s.n, R.dance.bar], { seed, dance: 1 }); };
  P.msg_dance = function (p, k, G, d) {
    const n = d[0], sec = this.now - G.at; this.endGame(p); k.lie = null; this.touch(p); if (n < 0 || n > R.dance.bar || sec < n * 0.4) return; const g = n / R.dance.bar, mates = this.near(p, 170, (o) => { const e = o.cz.lu; return !!(e && ((e.game && e.game.dance) || (o.gst && (C.areaAt(o.x, o.y) || {}).id === 'dance'))); });
    if (g > 0.55) { this.world('cheer', p.x, p.y, p, Math.round(g * 3)); this.fever = Math.min(6, this.fever + 1); for (const o of mates) if (o.gst) this.like(p, o.gst.who, 1); if (g > 0.85) this.c.mood(p, 1); } this.room.heal(p, Math.round(g * 25)); this.tell(p, g > 0.85 ? 'danced3' : g > 0.55 ? 'danced2' : 'danced1', n, mates.length);
  };
  P.on_dj = function (p) { return this.tell(p, 'dj', L.song(this.now).n); };

  // ================================================================== 放映室
  P.on_seat8 = function (p, q, k) { if (k.lie) { k.lie = null; this.touch(p); this.ver++; return true; } const f = L.film(this.now); k.lie = { kind: 2, x: p.x, y: p.y, at: this.now + 1, heal: 1, film: f.k, from: f.u }; this.touch(p); this.ver++; return this.tell(p, 'film', f.n); };
  // 一部片從頭坐到尾：看出一點東西
  P.watchFilm = function (p, k) { const f = L.film(this.now), S = k.lie; if (S.film === f.k) return; const n = (f.n + L.FILMS.length - 1) % L.FILMS.length, whole = S.from < 8; S.film = f.k; S.from = 0; if (whole) { if (!k.met['f' + n]) { k.met['f' + n] = 1; this.paper(p, 'film', n); } else this.tell(p, 'seenfilm', n); } this.tell(p, 'film', f.n); };
  P.on_corn = function (p) { if (!this.pay(p, R.film.corn)) return true; this.room.heal(p, R.film.heal); this.world('corn', p.x, p.y, p, 0); return this.tell(p, 'corn', R.film.heal); };
  P.on_reel = function (p) { return this.paper(p, 'reel', L.film(this.now).n); };

  // ================================================================== 撞球室
  P.on_cues = function (p, q, k) { k.cue = ((k.cue || 0) + 1) % 4; return this.tell(p, 'cuepick', k.cue); };
  P.on_cue = function (p, q) { const t = this.cues[q.arg]; if (t.a === p || t.b === p) return true; if (t.phase === 'wait' && t.a && t.a !== p) { if (!this.pay(p, R.cue.cost)) return true; t.b = p; this.cueHold(p, t); this.cueStart(t); return true; } if (t.phase !== 'idle') return this.tell(p, 'cuebusy'); return this.menu(p, 'cue', q.arg); };
  P.pick_cue = function (p, i, a) { const t = this.cues[a]; if (!t || t.phase !== 'idle' || i > 1 || i < 0) return; if (!this.pay(p, R.cue.cost)) return; t.a = p; this.cueHold(p, t); if (i === 0) { t.bot = true; const l = this.cast; t.who = l[Math.floor(this.rnd() * l.length)]; this.cueStart(t); } else { t.phase = 'wait'; t.until = this.now + 90; this.cueSend(t); this.tell(p, 'cuewait'); } };
  P.cueHold = function (p, t) { const k = this.st(p); k.game = { id: 'cue', kind: GAME.cue, at: this.now, hold: true, t }; this.ver++; };
  P.cueStart = function (t) { t.balls = Q.rack(); t.score = [0, 0]; t.turn = this.rnd() < 0.5 ? 0 : 1; t.phase = 'aim'; t.until = this.now + R.cue.think; t.think = this.now + 2.2; t.shot = null; t.foul = 0; this.world('ball', t.o.x, t.o.y, t.a, 0); this.cueSend(t); };
  P.cueView = function (t, me) { return [t.i, { idle: 0, wait: 1, aim: 2, roll: 3, over: 4 }[t.phase], me, t.turn, t.score[0], t.score[1], Math.max(0, Math.round(t.until - this.now)), t.a ? t.a.id : 0, t.b ? t.b.id : 0, t.bot ? t.who : '', t.balls.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100, q[2]]), t.shot, t.foul, t.win === undefined ? -1 : t.win]; };
  P.cueSend = function (t) { [t.a, t.b].forEach((p, i) => { if (p) this.play(p, 'cue', this.cueView(t, i)); }); };
  P.cueShoot = function (t, a, power) {
    const v = Q.shot(a, power), from = t.balls.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100, q[2]]); t.balls = from.map((q) => [q[0], q[1], q[2], 0, 0]); t.balls[0][3] = v[0]; t.balls[0][4] = v[1]; t.shot = [from, v[0], v[1]]; const o = Q.run(t.balls); t.res = o; t.phase = 'roll'; t.until = this.now + o.t + 0.5; this.world('ball', t.o.x, t.o.y, t.turn ? t.b : t.a, Math.round(power)); this.cueSend(t); t.shot = null;
  };
  // 一桿打完：白球進袋或沒碰到任何球 = 犯規，換人、白球放回開球點；有進球就接著打
  P.cueEnd = function (t) {
    const o = t.res, foul = !t.balls[0][2] || o.first < 0, n = o.pots.filter((i) => i > 0).length; t.foul = foul ? 1 : 0; if (!foul) t.score[t.turn] += n; else for (const i of o.pots) if (i > 0) { t.balls[i] = [138 + this.rnd() * 20, 40 + this.rnd() * 20, 1, 0, 0]; } if (!t.balls[0][2]) t.balls[0] = [Q.HEAD[0], Q.HEAD[1], 1, 0, 0];
    if (t.score[t.turn] >= 4) { t.phase = 'over'; t.win = t.turn; t.until = this.now + 5; const w = t.turn ? t.b : t.a, l = t.turn ? t.a : t.b; if (w) { const prize = t.bot ? R.cue.prize : R.cue.cost * 2; this.give(w, prize); this.tell(w, 'cuewin', prize); this.world('cheer', w.x, w.y, w, 1); if (t.bot) this.like(w, t.who, 1); } if (l) this.tell(l, 'cuelose'); this.cueSend(t); return; }
    if (foul || !n) t.turn = 1 - t.turn; t.phase = 'aim'; t.until = this.now + R.cue.think; t.think = this.now + 1.6 + this.rnd() * 1.6; this.cueSend(t);
  };
  P.cueQuit = function (t, p) { const o = t.a === p ? t.b : t.a, live = t.phase === 'aim' || t.phase === 'roll'; const k = p.cz && p.cz.lu; if (k && k.game && k.game.id === 'cue') k.game = null; this.play(p, 'cue', 0); if (o && live) { this.give(o, R.cue.cost * 2); this.tell(o, 'cuewin', R.cue.cost * 2); } if (o) { const q = o.cz.lu; if (q.game && q.game.id === 'cue') q.game = null; this.play(o, 'cue', 0); } t.a = t.b = null; t.bot = false; t.phase = 'idle'; t.win = undefined; this.ver++; };
  P.msg_cue = function (p, k, G, d) { const t = G.t; if (d[0] === 0) { this.cueQuit(t, p); return; } const me = t.a === p ? 0 : 1; if (d[0] !== 1 || t.phase !== 'aim' || t.turn !== me || !(d[2] >= 0 && d[2] <= 100) || Math.abs(d[1]) > 7000) return; this.cueShoot(t, d[1] / 1000, d[2]); };

  P.playTick = function (now) {
    if (this.fever && this.room.tick % 90 === 0) this.fever--; for (const t of this.cues) {
      if (t.phase === 'idle') continue; for (const p of [t.a, t.b]) if (p && (!p.alive || p.gone || this.room.byId.get(p.id) !== p || p.cz.held || !p.cz.lu.game || p.cz.lu.game.t !== t)) { this.cueQuit(t, p); break; } if (t.phase === 'idle') continue;
      if (t.phase === 'wait') { if (now >= t.until) { const p = t.a; this.give(p, R.cue.cost); this.cueQuit(t, p); this.tell(p, 'cuenobody'); } } else if (t.phase === 'roll') { if (now >= t.until) this.cueEnd(t); } else if (t.phase === 'over') { if (now >= t.until) this.cueQuit(t, t.a || t.b); }
      else if (t.bot && t.turn === 1) { if (now >= t.think) { const [a, w] = Q.aim(t.balls, this.rnd, 0.05); this.cueShoot(t, a, w); } } else if (now >= t.until) { t.turn = 1 - t.turn; t.until = now + R.cue.think; t.think = now + 1.5; this.cueSend(t); }
    }
    // 小遊戲放著不管太久就收掉
    if (this.room.tick % 30 === 0) for (const p of this.room.players.values()) { const k = p.cz && p.cz.lu, G = k && k.game; if (G && G.id !== 'cue' && (now - G.at > 75 || !p.alive || p.cz.held)) { k.game = null; k.lie = null; this.touch(p); this.ver++; } }
  };
  void TAU;
};
