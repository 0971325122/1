/*
 * PIXEL ARENA - 桌遊室的紙牌遊戲「nuo」（V0.59；純規則，伺服器與瀏覽器共用，不碰畫面和網路）
 *
 * 牌面是一個數字：
 *   0 ～ 51  = 顏色 × 13 + 內容（0～9 數字、10 跳過、11 反轉、12 加二）；顏色 0 血紅 1 靈綠 2 月藍 3 燭金
 *   52 換色   53 換色加四   角色牌（加規則）：54 歌劇熄燈 55 借來的身分 56 成讖之言 57 放手打，我拉你們
 *   -1 = 看不到牌面（熄燈的時候連自己的牌都是 -1）
 * 一副 108 張：每種顏色 0 一張、1～9 各兩張、跳過／反轉／加二各兩張，換色、換色加四各四張；角色牌每種一張。
 *
 * new Game([玩家…], 加規則, 亂數)：
 *   加規則 { stack 疊加, jump 搶出, seven 換手, chars 角色牌, last 打到只剩一個輸家 }
 *   play(i, 第幾張, 顏色, 對誰) 出牌（輪到的人；搶出 = 沒輪到的人出一模一樣的牌）   draw(i) 抽牌   pass(i) 抽到能出的牌但不出   uno(i) 喊   grab(i, 對誰) 抓忘了喊的人
 *   每一個都回傳 null（不行）或做了什麼的清單 [[事件, …]…]，給伺服器廣播、瀏覽器演出：
 *     ['play', 誰, 牌, 顏色, 搶出來的] ['draw', 誰, 幾張, 為什麼 0 自己抽 1 加二 2 加四 3 忘了喊 4 成讖 5 熄燈出錯] ['skip', 誰] ['rev', 方向] ['swap', 誰, 誰] ['turn7'] 全部往下傳 ['dark', 幾手] ['name', 誰, 對誰] ['back', 誰, 誰]
 *     ['wrong', 誰, 牌] 熄燈的時候出錯 ['uno', 誰] ['grab', 誰, 抓誰] ['out', 誰, 第幾名] ['shuffle', 幾張] 棄牌洗回去 ['end', 輸家]
 *   view(i) = 第 i 個人看得到的東西（別人只有張數；電腦也只拿得到這個）
 * 保證打得完：總張數不變、抽牌堆沒了就把棄牌洗回去；全部的牌都在手上又沒人出得了、或打超過 LIMIT 手，就照手上的點數定輸贏。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.PA = root.PA || {}; root.PA.NUO = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const COLORS = [{ name: '血紅', shape: 'drop', c: '#d8323f' }, { name: '靈綠', shape: 'flame', c: '#2fae72' }, { name: '月藍', shape: 'moon', c: '#3f78e0' }, { name: '燭金', shape: 'candle', c: '#e8b03a' }];
const SKIP = 10, REV = 11, TWO = 12, WILD = 52, FOUR = 53, DARK = 54, SWAP = 55, NAME = 56, BACK = 57, HAND = 7, LIMIT = 600;
const OPTS = ['stack', 'jump', 'seven', 'chars', 'last'];
const NAMES = { [WILD]: '換色', [FOUR]: '換色加四', [DARK]: '歌劇熄燈', [SWAP]: '借來的身分', [NAME]: '成讖之言', [BACK]: '放手打，我拉你們' };
const colorOf = (f) => (f >= 0 && f < 52 ? Math.floor(f / 13) : -1), valueOf = (f) => (f < 52 ? f % 13 : f);
const nameOf = (f) => (f < 0 ? '？' : f >= 52 ? NAMES[f] : COLORS[colorOf(f)].name + ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '跳過', '反轉', '加二'][valueOf(f)]);
// 要指定顏色的牌、要指定一個人的牌
const asksColor = (f) => f === WILD || f === FOUR, asksWho = (f, o) => f === SWAP || f === NAME || f === BACK || (!!o.seven && f >= 0 && f < 52 && valueOf(f) === 7);
const points = (f) => (f >= 52 ? 50 : valueOf(f) > 9 ? 20 : valueOf(f));
function fullDeck(o) { const d = []; for (let c = 0; c < 4; c++) for (let v = 0; v < 13; v++) for (let k = 0; k < (v ? 2 : 1); k++) d.push(c * 13 + v); for (let k = 0; k < 4; k++) d.push(WILD, FOUR); if (o.chars) d.push(DARK, SWAP, NAME, BACK); return d; }
function shuffle(l, rnd) { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)), q = l[i]; l[i] = l[j]; l[j] = q; } return l; }

// 這張牌現在能不能出：s = { top, color, debt 疊著幾張, face 疊著的是哪一種 }
function fits(f, s, o) {
  if (f < 0) return true; if (s.debt) return !!o.stack && ((valueOf(f) === TWO && f < 52 && s.face === TWO) || f === FOUR);
  if (f >= 52) return true; return colorOf(f) === s.color || (s.top < 52 && valueOf(f) === valueOf(s.top));
}
// 搶出：和最上面那張一模一樣（有顏色的牌才算）
const twin = (f, s, o) => !!o.jump && f >= 0 && f < 52 && f === s.top && (!s.debt || (!!o.stack && valueOf(f) === TWO));

class Game {
  constructor(who, opts, rnd) {
    this.o = Object.assign({}, opts); this.rnd = rnd || Math.random; this.deck = shuffle(fullDeck(this.o), this.rnd); this.total = this.deck.length; this.pile = []; this.dir = 1; this.debt = 0; this.face = 0; this.drawn = -1; this.dark = 0; this.turns = 0; this.idle = 0; this.over = false; this.loser = -1; this.ranks = 0; this.shuffles = 0;
    this.p = who.map((id) => ({ id, hand: [], out: 0, said: false, open: false, owe: false, mark: null, prev: null })); for (let k = 0; k < HAND; k++) for (const q of this.p) q.hand.push(this.deck.pop()); for (const q of this.p) q.hand.sort((a, b) => a - b);
    let i = this.deck.length - 1; while (i >= 0 && !(this.deck[i] < 52 && valueOf(this.deck[i]) < 10)) i--; this.pile.push(this.deck.splice(i, 1)[0]); this.color = colorOf(this.pile[0]); this.turn = Math.floor(this.rnd() * this.p.length); this.begin();
  }
  get top() { return this.pile[this.pile.length - 1]; }
  state() { return { top: this.top, color: this.color, debt: this.debt, face: this.face }; }
  alive() { return this.p.filter((q) => !q.out); }
  after(i, n) { const L = this.p.length; let k = i; for (let s = 0; s < (n || 1); s++) do k = ((k + this.dir) % L + L) % L; while (this.p[k].out); return k; }
  // 一個人的回合開始：記下手牌（「放手打」要回到上一輪的樣子）
  begin() { const q = this.p[this.turn]; q.prev = q.mark || q.hand.slice(); q.mark = q.hand.slice(); q.open = false; this.drawn = -1; }
  next(ev, n) { if (this.over) return; this.turns++; if (this.dark > 0) this.dark--; this.turn = this.after(this.turn, n); this.begin(); if (this.turns >= LIMIT || this.idle > this.alive().length * 2 + 2) this.finish(ev, this.worst()); }

  // 抽 n 張。抽牌堆沒了就把棄牌（最上面那張留著）洗回去；真的一張都沒有就抽多少算多少
  take(i, n, ev) {
    const q = this.p[i]; let k = 0; for (; k < n; k++) { if (!this.deck.length) { if (this.pile.length < 2) break; const t = this.pile.pop(); this.deck = shuffle(this.pile, this.rnd); this.pile = [t]; this.shuffles++; ev.push(['shuffle', this.deck.length]); } q.hand.push(this.deck.pop()); } if (k) { q.said = false; q.open = false; this.idle = 0; } return k;
  }
  // 手牌只剩一張：喊過就沒事，沒喊就等著被抓
  check(i, ev) { const q = this.p[i]; if (q.hand.length === 1) q.open = !q.said; else if (q.hand.length > 2) q.said = false; if (!q.hand.length && !q.out) { q.out = ++this.ranks; q.open = false; ev.push(['out', i, q.out]); const l = this.alive(); if (l.length === 1) this.finish(ev, this.p.indexOf(l[0])); else if (!this.o.last) this.finish(ev, this.worst()); } }
  worst() { let b = -1, bv = -1; this.p.forEach((q, i) => { if (q.out) return; const v = q.hand.reduce((a, f) => a + points(f), 0) * 100 + q.hand.length; if (v > bv) { bv = v; b = i; } }); return b; }
  finish(ev, loser) { if (this.over) return; this.over = true; this.loser = loser; ev.push(['end', loser]); }

  play(i, k, color, who) {
    const q = this.p[i], o = this.o, S = this.state(); if (this.over || !q || q.out || !Number.isInteger(k) || k < 0 || k >= q.hand.length) return null; const f = q.hand[k], mine = i === this.turn, ev = []; if (mine && this.drawn >= 0 && k !== this.drawn) return null;
    if (mine && q.owe) return null; if (!mine && (this.dark || !twin(f, S, o))) return null;
    if (mine && !fits(f, S, o)) { if (!this.dark) return null; ev.push(['wrong', i, f]); const n = this.debt || 1; this.debt = 0; ev.push(['draw', i, this.take(i, n, ev), 5]); this.next(ev); return ev; }      // 熄燈的時候憑記憶出錯：亮給大家看、罰抽、換下一個
    const rest = q.hand.length - 1, aim = asksWho(f, o) && rest > 0; if (asksColor(f) && !(Number.isInteger(color) && color >= 0 && color < 4)) color = this.best(q.hand, k); if (aim && !(Number.isInteger(who) && who !== i && this.p[who] && !this.p[who].out)) who = this.after(i);
    q.hand.splice(k, 1); this.pile.push(f); this.idle = 0; if (!mine) { this.turn = i; q.prev = q.mark || q.hand.slice(); } this.drawn = -1; if (f < 52) this.color = colorOf(f); else if (asksColor(f)) this.color = color; ev.push(['play', i, f, this.color, mine ? 0 : 1]);
    const v = f < 52 ? valueOf(f) : f; let step = 1;
    if (v === REV) { this.dir = -this.dir; ev.push(['rev', this.dir]); if (this.alive().length - (rest ? 0 : 1) === 2 && rest) step = 2; } else if (v === SKIP) { step = 2; }
    else if (v === TWO || v === FOUR) { this.debt += v === TWO ? 2 : 4; this.face = v; }
    else if (rest && v === DARK) { this.dark = this.alive().length + 1; ev.push(['dark', this.alive().length]); }      // next() 會先扣一手：接下來每個人剛好一手
    else if (rest && v === NAME) { this.p[who].owe = true; ev.push(['name', i, who]); }
    else if (rest && (v === SWAP || (v === 7 && o.seven))) { const w = this.p[who], h = q.hand; q.hand = w.hand; w.hand = h; q.said = w.said = false; ev.push(['swap', i, who]); this.check(who, ev); }
    else if (rest && v === 0 && o.seven) { const l = []; let a = i; do { l.push(a); a = this.after(a); } while (a !== i); const h = l.map((x) => this.p[x].hand); l.forEach((x, j) => { this.p[l[(j + 1) % l.length]].hand = h[j]; }); for (const x of l) this.p[x].said = false; ev.push(['turn7']); for (const x of l) if (x !== i) this.check(x, ev); }
    else if (rest && v === BACK) { this.rewind(i, q.prev, ev); this.rewind(who, this.p[who].mark, ev); ev.push(['back', i, who]); this.check(who, ev); }
    this.check(i, ev); if (this.over) return ev;
    if (step === 2) ev.push(['skip', this.after(i)]);
    // 加二、加四：沒有疊加的話下一個人馬上抽、停一次
    if ((v === TWO || v === FOUR) && !o.stack) { const t = this.after(i); ev.push(['draw', t, this.take(t, this.debt, ev), v === TWO ? 1 : 2]); this.debt = 0; ev.push(['skip', t]); this.p[t].owe = false; step = 2; }
    this.next(ev, step); return ev;
  }
  // 回到某個時候的手牌：後來抽的放回抽牌堆，後來出掉的從棄牌（最上面那張不動）或抽牌堆找回來；被別人拿走的就換一張
  rewind(i, was, ev) {
    const q = this.p[i], now = q.hand.slice(), keep = [], want = (was || now).slice(); for (const f of want.slice()) { const k = now.indexOf(f); if (k >= 0) { keep.push(f); now.splice(k, 1); want.splice(want.indexOf(f), 1); } }
    for (const f of now) this.deck.splice(Math.floor(this.rnd() * (this.deck.length + 1)), 0, f); q.hand = keep; for (const f of want) { let k = this.pile.lastIndexOf(f, this.pile.length - 2); if (this.pile.length > 1 && k >= 0) { q.hand.push(this.pile.splice(k, 1)[0]); continue; } k = this.deck.indexOf(f); if (k >= 0) q.hand.push(this.deck.splice(k, 1)[0]); else this.take(i, 1, ev); } if (!q.hand.length) this.take(i, 1, ev); q.hand.sort((a, b) => a - b); q.said = false;
  }
  draw(i) {
    const q = this.p[i], ev = []; if (this.over || i !== this.turn || this.drawn >= 0) return null;
    if (this.debt) { const why = this.face === TWO ? 1 : 2, n = this.debt; this.debt = 0; q.owe = false; ev.push(['draw', i, this.take(i, n, ev), why]); this.next(ev); return ev; }
    const n = this.take(i, 1, ev), owe = q.owe; q.owe = false; ev.push(['draw', i, n, owe ? 4 : 0]); if (!n) this.idle++; const f = q.hand[q.hand.length - 1];
    if (n && !owe && !this.dark && fits(f, this.state(), this.o)) { this.drawn = q.hand.length - 1; return ev; } this.next(ev); return ev;      // 抽到能出的：可以馬上出，或 pass()
  }
  pass(i) { if (this.over || i !== this.turn || this.drawn < 0) return null; const ev = []; this.next(ev); return ev; }
  // 喊：剩兩張、正要出的時候先喊，或剩一張還沒被抓的時候補喊
  uno(i) { const q = this.p[i]; if (this.over || !q || q.out || q.said || q.hand.length > 2 || (q.hand.length === 2 && i !== this.turn)) return null; q.said = true; q.open = false; return [['uno', i]]; }
  grab(i, who) { const w = this.p[who], q = this.p[i]; if (this.over || !w || !q || i === who || !w.open || w.out) return null; const ev = [['grab', i, who]]; ev.push(['draw', who, this.take(who, 2, ev), 3]); w.open = false; return ev; }
  // 沒有指定顏色：手上最多的那一種
  best(hand, skip) { const n = [0, 0, 0, 0]; hand.forEach((f, k) => { if (k !== skip && f >= 0 && f < 52) n[colorOf(f)]++; }); return n.indexOf(Math.max(...n)); }

  view(i) {
    const q = this.p[i], S = this.state(); return { me: i, hand: q ? (this.dark && !this.over ? q.hand.map(() => -1) : q.hand.slice()) : [], top: S.top, color: S.color, debt: S.debt, face: S.face, dir: this.dir, turn: this.over ? -1 : this.turn, drawn: i === this.turn ? this.drawn : -1, dark: this.dark, deck: this.deck.length,
      p: this.p.map((r) => ({ id: r.id, n: r.hand.length, out: r.out, open: r.open, said: r.said && r.hand.length === 1, owe: r.owe })), over: this.over, loser: this.loser };
  }
  count() { return this.deck.length + this.pile.length + this.p.reduce((a, q) => a + q.hand.length, 0); }
}
// 我現在能出哪幾張（瀏覽器標亮、電腦挑牌）
function choices(v, o) { const S = { top: v.top, color: v.color, debt: v.debt, face: v.face }, l = [], me = v.p[v.me]; if (v.over || !me || me.out) return l; v.hand.forEach((f, k) => { if (v.turn === v.me ? !me.owe && (v.drawn < 0 || k === v.drawn) && fits(f, S, o) : !v.dark && twin(f, S, o)) l.push(k); }); return l; }

return { COLORS, SKIP, REV, TWO, WILD, FOUR, DARK, SWAP, NAME, BACK, HAND, LIMIT, OPTS, NAMES, colorOf, valueOf, nameOf, asksColor, asksWho, points, fullDeck, fits, twin, choices, Game };
});
