'use strict';
/*
 * PIXEL ARENA - 劇本模式測試用的假玩家（test/v13-story.js 用）
 *
 * 直接在這個行程裡開房間（server/room.js），看著伺服器送給自己的那一份 sy，照任務、箭頭、提示、對手去做，把整段劇本玩完。
 * 不看劇本的程式裡記了什麼：真的玩家看不到的東西，這裡也不用（對手和其他人的位置例外，那是畫面上看得到的）。
 *
 *   start(幾個人, 從哪一場, { story, room, ending: ['full' | 'mild', …] 每個人的結尾過場 }) → { room, v: [View, …], a: 先進來的, b: 後進來的, st: room.story }
 *   until(g, 條件, 最多幾秒, 說明, 每一格要做的事)、wait(g, 幾秒)、tick(g)；View.idle = true = 站著什麼都不做
 *   要他選一個的時候選 View.want（第幾個，預設 0；null = 不選）；還是灰的就等，hasty = true = 灰的也一直點
 */
const CFG = require('../shared/config.js');
const { Room } = require('../server/room.js');
const { Nav, segClear } = require('../server/bots.js');

const TICK = CFG.TICK_RATE, IN = CFG.IN, J = JSON.stringify;
const EMPTY = { c: 'vampire' };
const SKILL_EVERY = 97;      // 幾格按一次技能（Q、C 輪流）。不要是揮擊間隔（22.5 格）的倍數：揮擊中按了不算，成倍數的話會每次都剛好按在揮擊途中，整場放不出來
const READING = ['ledger', 'carving', 'ashes', 'desk', 'drawer', 'journal', 'roster', 'cot', 'note', 'pot', 'diary', 'scrap'];      // 想看才看的：照任務走的時候先略過（第一天深夜的任務就是看，例外）

const BED = [13 * CFG.TILE, 37.3 * CFG.TILE];

class View {
  constructor(room, name, o) {
    this.room = room; this.name = name; this.sy = null; this.seq = 0;
    this.lines = []; this.panels = []; this.tasks = []; this.scenes = []; this.ev = []; this.other = []; this.fulls = this.packs = 0; this.ro = null; this.docs = [];
    this.blacks = []; this.used = {}; this.path = null; this.pi = 0; this.tx = 0; this.ty = 0; this.at = 0; this.idle = false; this.skip = true; this.skills = false; this.rows = [];
    this.want = 0; this.name1 = 1; this.hasty = false; this.offers = []; this.picks = []; this.kills = []; this.shows = []; this.notes = [];
    const me = this;
    this.sock = { id: 'sock-' + name + (o && o.tag || ''), emit(k, m) { if (k === 's') me.got(m); } };
    this.p = room.addPlayer(this.sock, name, Object.assign({ rk: 'rk-' + name, loadout: EMPTY }, o || {}));
  }
  got(m) {
    if (m.ro) this.ro = m.ro;
    if (m.p) this.rows = m.p;
    if (m.sy) {                                       // 只送有變的：接在原本那一份上（和 public/js/net.js 一樣）
      const o = this.sy || {}, s = this.sy = Object.assign({}, m.sy.f ? null : this.sy, m.sy); this.packs++; if (m.sy.f) this.fulls++;
      for (const k of m.sy.x || []) delete s[k]; delete s.x; delete s.f;
      if (s.sc !== o.sc) this.scenes.push(s.sc);
      if (s.ln && (!o.ln || o.ln[0] !== s.ln[0])) this.lines.push(s.ln);
      if (s.pn && J(s.pn) !== J(o.pn)) this.panels.push({ pn: s.pn, sy: s, t: this.room.story.clock });
      if (s.tk && J(s.tk) !== J(o.tk)) this.tasks.push(s.tk);
      if (s.dc && J(s.dc) !== J(o.dc)) this.docs.push(s.dc);
      if (s.bg && J(s.bg) !== J(o.bg)) this.blacks.push({ bg: s.bg, t: this.room.story.clock });
      if (s.op && J(s.op) !== J(o.op)) this.offers.push({ op: s.op, t: this.room.story.clock });
      if (s.kl && J(s.kl) !== J(o.kl)) this.kills.push({ kl: s.kl, t: this.room.story.clock });
      if (s.vs !== o.vs) this.shows.push({ vs: s.vs || 0, t: this.room.story.clock });
      if (s.nt && s.nt !== o.nt) this.notes.push(s.nt);
    }
    if (m.e) for (const e of m.e) (e[0] === 'sy' ? this.ev : this.other).push(e[0] === 'sy' ? Object.assign(e.slice(), { t: this.room.story.clock, hu: this.sy && this.sy.hu }) : e);
  }
  input(bits, aim) { this.room.onInput(this.p, [++this.seq, bits, aim === undefined ? this.p.aim : aim, 60]); }
  dirBits(a) { let b = 0; if (Math.cos(a) > 0.38) b |= IN.RIGHT; if (Math.cos(a) < -0.38) b |= IN.LEFT; if (Math.sin(a) > 0.38) b |= IN.DOWN; if (Math.sin(a) < -0.38) b |= IN.UP; return b; }
  go(x, y, extra) {
    const p = this.p, tick = this.room.tick;
    if (!this.path || Math.hypot(this.tx - x, this.ty - y) > 14 || this.pi >= this.path.length || tick - this.at > 60) { this.path = new Nav(this.room.map).find(p.x, p.y, x, y, 12000) || [x, y]; this.pi = 0; this.tx = x; this.ty = y; this.at = tick; }
    while (this.pi < this.path.length - 2 && Math.hypot(this.path[this.pi] - p.x, this.path[this.pi + 1] - p.y) < 6) this.pi += 2;
    const a = Math.atan2(this.path[this.pi + 1] - p.y, this.path[this.pi] - p.x);
    this.input(this.dirBits(a) | IN.SPRINT | (extra || 0), a);
  }
  // 可以按 F 的地方：[代號, x, y, 半徑, 文字]（跟著人走的換成那個人現在的位置；純聊天、想看才看的不算）
  spots() {
    const s = this.sy, tick = this.room.tick;
    return (s.pr || []).filter(q => !/^talk:/.test(q[0]) && (s.sc === 'night' || READING.indexOf(q[0]) < 0) && !(tick - this.used[q[0]] < 45)).map(q => { if (q[2] !== null) return q; const e = this.room.byId.get(q[1]); return [q[0], e.x, e.y, q[3], q[4]]; });
  }
  // 看得到、打得到的對手裡最近的一個
  foe() {
    const st = this.room.story, p = this.p; let best = null, bd = Infinity;
    for (const q of this.room.players.values()) { const a = q.sa || q.sy; if (q === p || !a || !a.foe || !q.alive || !st.visible(p, q)) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  // 這一刻要做什麼
  act() {
    const s = this.sy, room = this.room, tick = room.tick, p = this.p, press = () => { if (tick % 20 === 0) { if (s.dc) room.story.onMessage(p, ['close']); else if (s.as && !s.ln) room.onUse(p); else if (s.ln) room.story.onMessage(p, ['next', s.ln[0]]); } this.input(0); };
    if (!s || this.idle) { this.input(0); return; }
    if (s.op && s.op[3] === 'list' && this.name1 !== null) { if (tick % 15 === 0) room.story.onMessage(p, ['pick', s.op[0], this.name1]); this.input(0); return; }      // 一張名單：選第 name1 個（null = 不選）
    const pick = s.op && s.op[3] !== 'list' && this.want !== null ? s.op[2][this.want] : null;
    if (pick && tick % 15 === 0 && (!pick[1] || this.hasty)) { this.picks.push({ q: s.op[1], text: pick[0], grey: pick[1], t: room.story.clock }); room.story.onMessage(p, ['pick', s.op[0], this.want]); this.input(0); return; }
    if ((this.skip && s.ln && s.lk) || s.dc || s.as) { press(); return; }
    if (s.lk || s.wk) { this.input(0); return; }
    const pr = this.spots(), hit = pr.find(q => Math.hypot(q[1] - p.x, q[2] - p.y) <= q[3] - 2);
    if (s.al) {
      const q = this.foe();
      if (q) {
        const a = Math.atan2(q.y - p.y, q.x - p.x), d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d > 46 && !segClear(room.map, p.x, p.y, q.x, q.y, CFG.PLAYER_R)) { this.go(q.x, q.y); return; }      // 中間隔著牆、桌子：繞過去
        let b = (s.al & IN.FIRE ? IN.FIRE : IN.ALT) | (d > 30 ? this.dirBits(a) : 0);
        if (this.skills && tick % SKILL_EVERY < 3) b |= s.al & (tick % (2 * SKILL_EVERY) < SKILL_EVERY ? IN.SKILL : IN.SKILL3);
        this.input(b, a); return;
      }
    }
    if (hit) { if (tick % 10 === 0) { room.onUse(p); this.used[hit[0]] = tick; } this.input(0); return; }
    let to = null, bd = Infinity;
    for (const q of pr) { const d = Math.hypot(q[1] - p.x, q[2] - p.y); if (d < bd) { bd = d; to = [q[1], q[2]]; } }
    if (!to && s.go && s.go.length) { const q = s.go[0], e = q.length === 1 ? room.byId.get(q[0]) : null; to = e ? [e.x, e.y] : q; if (Math.hypot(to[0] - p.x, to[1] - p.y) < 26) to = null; }
    if (!to && (s.sc === 'pot' || s.sc === 'late' || s.sc === 'listen') && s.ro === 'lead' && !s.al) to = BED;      // 深夜沒有紙條也沒有箭頭：自己走回房間
    if (to) this.go(to[0], to[1]); else this.input(0);
  }
}

function mk(seats, at, o) { return new Room('t', Object.assign({ mode: 'story', story: Object.assign({ script: 'winter', seats, at }, (o && o.story) || {}), maxPlayers: seats, testHooks: true, hooks: {} }, (o && o.room) || {})); }
function start(seats, at, o) {
  const room = mk(seats, at, o), v = [new View(room, '甲')];
  if (seats > 1) v.push(new View(room, '乙'));
  v.forEach((q, i) => { if (o && o.ending && o.ending[i]) room.story.onMessage(q.p, ['ending', o.ending[i]]); });
  room.step(); room.broadcast();
  return { room, v, a: v[0], b: v[1], st: room.story };
}
function tick(g, each) {
  for (const v of g.v) if (!v.p.gone && g.room.players.get(v.sock.id) === v.p) v.act();
  if (each) each();
  g.room.step(); g.room.broadcast();
  const bad = g.st.cos.find(h => h.failed); if (bad) throw bad.failed;
}
// 一直玩到條件成立；回傳花了幾秒（遊戲時間），超過就算失敗
function until(g, f, sec, what, each) {
  for (let i = 0; i < sec * TICK; i++) { if (f()) return i / TICK; tick(g, each); }
  throw new Error('等不到：' + what + '（' + sec + ' 秒；現在 ' + g.a.sy.sc + ' ' + J(g.a.sy.tk || null) + (g.b && g.b.sy ? ' ／ ' + J(g.b.sy.tk || null) : '') + '）');
}
const wait = (g, sec, each) => { for (let i = 0; i < sec * TICK; i++) tick(g, each); };

module.exports = { View, mk, start, tick, until, wait };
