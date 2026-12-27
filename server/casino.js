'use strict';
/*
 * PIXEL ARENA - 賭場模式的規則（V0.56；地圖在 shared/casino.js、數字在 shared/modes.js 的 casino）
 *
 * 分五批做。第 2 批：地面層可以走、不耗體力、門禁、只傳附近的人。第 3 批：四層樓都打開、樓梯、電梯、通風口、從迴廊跳下去、包廂上鎖、員工門偶爾沒關好。
 * 第 4 批：NPC、路人、聲音（只在瀏覽器）。第 5 批：籌碼、註冊、離場兌現、飲料機在這裡；收武器、犯規、警衛、通緝、小黑屋、換裝在 server/casinolaw.js。
 * 第 6 批：賭局（server/gamble.js、gambleplay.js、patrons.js）、信用與升降級、會員待遇、選單（server/casinoperk.js）。規則的數字在 shared/gamble.js。
 *
 * 籌碼：每次進場重新給（一般 100、樂團指揮 500、巫妖 1,000）；倒下掉三成在原地（誰都撿得到）；走回大門兌現才算離場，記錄淨賺多少。直接關掉網頁，身上的籌碼就沒了。
 * 永久保留的：會員等級、信用、欠債、最高淨賺、經理記不記恨。p.cz.base 是真正的等級、lv 是現在用的（卡片收起來 = 0、試走 = trial、粉鑽 = 11）。
 *
 * 門禁：每一道門是一塊會開關的牆（大家共用同一個狀態），不是「對你打開、對他關著」——所以等級不夠的人真的可以跟在別人後面混進去。
 *   等級夠的人靠近 → 打開；從裡面出來的人靠近 → 打開（誰都可以出來）。沒有人需要它之後 hold 秒關上，有人站在門板底下就先不關；
 *   等級不夠又賴在門口的人，shove 秒之後被推回外面。
 *   包廂的門：裡面的人按 F 上鎖，鎖著誰都開不了；再按一次、或裡面沒有人了就開鎖。
 *   員工門：會員卡開不了，但每隔一陣子有一道沒關好，那幾秒誰都溜得進去。
 *
 * 樓層之間（links）：
 *   樓梯（walk）走進去就到另一層；電梯（lift）站進去選樓層，過 wait 秒出發，那時候站在裡面的人全部一起走（所以也混得進去）；
 *   通風口（use）在屋頂按 F，滑到後巷，回不去；迴廊的欄杆旁邊按 F 跳下去，落在正下方的大廳，受一點傷（不會死）。
 *
 * 看得到誰：同一層、附近的人；另外迴廊和大廳互相看得到（挑空的範圍）；經理室是單向玻璃，外面看不到裡面的人。
 *
 * 協定（只有這個模式才有）：
 *   快照 cz = { d: [打開的門是第幾道…], k: [上鎖的門…]（有才送）, l: 自己的會員等級, t: 1（可以自己調等級試走） }：進房間、門開關、等級變了才送
 *   事件 ['cg', 玩家, 第幾道門]：等級不夠，被擋在門外（只送給本人）
 *        ['cf', 玩家, 怎麼去的（1 樓梯 2 電梯 3 通風口 4 跳下去）, 哪一座樓梯或電梯（跳下去 = -1）, x, y, 受了多少傷]：到了另一層
 *        ['cl', 哪一座電梯, 去第幾層, 幾秒後出發]：電梯要出發了（送給附近的人）
 *        ['ck', 玩家, 第幾道門, 1 上鎖／0 開鎖]
 *   第 5 批的快照（一樣放在 cz）：c 籌碼、s 自己幾顆星、h [還有幾秒要選, 罰金]（被抓到）、j [還要關幾秒, 挖了幾下]（小黑屋）、g 換裝還剩幾秒、b 自己的紀錄 [最多帶走, 一共帶走]（有才送）、
 *        w [[玩家, 幾顆星 + 8 武器收著 + 16 換了裝]…]（有才送）、n [[警衛的編號, 第幾個 NPC（-1 = 巡邏）, 0 沒事 1 追人 2 請人出去]…]、q 地上的籌碼 [[編號, x, y, 多少]…]
 *   第 5 批的事件：['cp', 玩家, x, y, 哪一種犯規, 變成幾顆星]、['cu', 玩家, 警衛, 第幾區] 警衛請你出去、['cb', 玩家, 警衛, 罰金, x, y] 被抓到、['cy', 玩家, 1 付了罰金／0 進小黑屋, 多少]、
 *        ['cd', 玩家, 挖了幾下, 要幾下, 第幾道門]、['cr', 玩家, 等級] 註冊成功、['cq', 玩家, 帶走多少, 最多, 一共] 離場、['ci', 玩家, 撿到多少]、['cx', 玩家, 代號, 數字] 只給本人的一句話（NOTE）
 *   第 5 批 瀏覽器 → 伺服器：['fine', 1 付罰金／0 進小黑屋]、['again', 1] 離場之後再進一次場
 *   cz 分兩半：自己的（l t c s h j g b…）和大家共用的（d k w n q）。有 d 才代表共用的那一半也送了；沒有 d 就是共用的沒變
 *   第 6 批的快照（也在 cz）：cr 信用、ba 真正的等級、hd 1 = 卡片收起來、nd 1 = 沒有資料庫（等級只在這次連線有效）、bx 保管箱、pf 證據、at 工作人員對你的態度、dt 欠債、ct 1 = 武器寄放著、sd 進場時的籌碼、gd 1 = 經理記恨；w 的每一列多第三個 = 別在胸前的卡是第幾級、旗標 32 = 坐著賭、64 = 騎在馬上
 *   第 6 批的其他訊息和事件（G 開頭）寫在 server/gamble.js、casinoperk.js、patrons.js 開頭
 *   V0.58：每一區的小東西、新區域在 server/nook.js（N 開頭的事件、快照 nk／nw／nd，瀏覽器送 ['n'…]）
 *   V0.59：公共電梯在 server/cab.js（快照 lc），休閒樓層在 server/lounge.js（L 開頭的事件和訊息、快照 lu／lw）
 *   瀏覽器 → 伺服器 socket 'z'：['lv', 0 ~ 11 或 99] 試走用，直接改自己的會員等級（只有能用測試用角色的人有用）；['GO', 第幾層] 電梯選樓層。F 鍵走原本的 'u'
 */
const CFG = require('../shared/config.js');
const C = require('../shared/casino.js');
const { Law } = require('./casinolaw.js');
const { Pit } = require('./gamble.js');
const Perk = require('./casinoperk.js');
const { Nook } = require('./nook.js');
const { Cab } = require('./cab.js');          // V0.59 公共電梯
const { Lounge } = require('./lounge.js');    // V0.59 休閒樓層
const { RULES, tierOf } = require('../shared/gamble.js');

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const gap = (b, x, y) => Math.hypot(x - clamp(x, b.x, b.x + b.w), y - clamp(y, b.y, b.y + b.h));      // 離一個矩形多遠
const HOW = { walk: 1, lift: 2, vent: 3, jump: 4, jail: 5, free: 6, usher: 7, cab: 8 };
const NOTE = { poor: 1, member: 2, watched: 3, dressed: 4, wanted: 5, sure: 6, drink: 10, extra: 11, eaten: 12, full: 13, dress: 14 };
const HIDE = require('../shared/nook.js').RULES.hide.near;
const HARD = { boards: 1, grate: 1, cage: 1, lift: 1 };      // V0.58：釘著木板的、鐵柵、擂台的門：從哪一邊走近都不會自己打開
const STAFF = C.doors.filter((d) => d.shut && d.kind === 'staff' && C.byId[d.a] && C.byId[d.a].gate < C.NO);      // 從會員區通往員工區的門：偶爾會沒關好

class Casino {
  constructor(room, cfg) {
    this.room = room; this.cfg = cfg; this.ver = 1;
    this.hold = C.doors.map(() => -1);                                      // 每一道門開到什麼時候（-1 = 關著）
    this.locked = new Set();                                                // 上鎖的門（包廂）
    this.perFloor = C.floors.map((F, i) => C.doors.filter((d) => d.shut && d.f === i));
    this.rides = new Map();                                                 // 要出發的電梯：哪一座 → { to, at }
    this.law = new Law(this, cfg.law); this.piles = []; this.pileId = 1;      // 警衛與通緝；掉在地上的籌碼
    this.ajar = null; this.nextAjar = this.pickAjar(0); this.nextDoor = this.pickDoor();      // 沒關好的員工門 { i, until }；下一扇是哪一扇（情報販子知道）
    this.pit = new Pit(this); this.nook = new Nook(this); this.cab = new Cab(this); this.lounge = new Lounge(this); this.reviews = [];                            // 賭局；等著調紀錄的指控
  }

  // ------------------------------------------------------------------ 玩家
  // 進房間（還沒進場）：o.test = 可以自己調等級試走
  enter(p, o) {
    p.cz = p.cz || { lv: 0, base: 0, test: false, area: null, keep: null, woke: false, tellAt: 0, tellDoor: -1, ver: 0, chips: this.seedOf(p), seed: this.seedOf(p), best: 0, total: 0, sureAt: 0, busyAt: 0, out: false,
      trial: null, hid: false, pink: false, credit: 0, debt: 0, grudge: 0, box: 0, coat: false, mood: 0, log: [], seat: null, mach: null, slots: new Map(), warned: false, pardon: false,
      in: false, armed: true, raw: 0, drawAt: 0, hot: 0, stars: 0, seenAt: 0, bump: 0, dg: 0, held: null, jail: null, grab: 0, grabT: 0, grace: 0, odd: 0, field: null, fieldAt: 0 }; if (o && o.test !== undefined) p.cz.test = !!o.test; if (o && o.nodb !== undefined) p.cz.nodb = !!o.nodb; return p.cz;
  }
  seedOf(p) { return RULES.start[p.lo && p.lo.c] || RULES.start.other; }
  stateOf(p) { return p.cz || this.enter(p); }

  // 從哪裡進場：第一次在紅毯前面；倒下的人在外場的長椅上醒來；斷線接回來的人站在原本的地方
  spot(p) {
    const s = this.stateOf(p), k = s.keep; s.keep = null; if (k) return (C.floorAt(k.x, k.y) || {}).i === C.CAB ? this.cab.landing(0) : k; const bed = s.woke && this.lounge.bed(p); if (bed) { s.woke = false; return bed; }
    const l = s.woke ? C.wakes : C.front, busy = (q) => { let n = 0; for (const o of this.room.players.values()) if (o !== p && o.alive && Math.hypot(o.x - q.x, o.y - q.y) < 14) n++; return n; }; s.woke = false;
    let best = l[0], bn = 1e9; for (const q of l) { const n = busy(q) + Math.random() * 0.5; if (n < bn) { bn = n; best = q; } } return best;
  }
  downed(p, by) {
    if (!p.cg) { this.pit.up(p); const s = this.stateOf(p), n = Math.floor(s.chips * this.cfg.money.drop); s.woke = true; if (n > 0) { s.chips -= n; s.ver = 0; this.piles.push({ id: this.pileId++, x: Math.round(p.x), y: Math.round(p.y), n, until: this.room.time + this.cfg.money.pile, by: by && by !== p && by.cz && !by.cg ? by.id : 0, sid: by ? by.sid : null }); this.ver++; } }
    this.lounge.downed(p); this.nook.heard(p.cg ? 'ko' : 'kill', by && by !== p ? by : null, p.id); if (!p.cg) this.nook.heard('down', p); this.law.fell(p, by);
  }
  // 把人打倒、撿走他掉的籌碼 = 搶劫：扣信用、算犯規
  pickPiles(now) {
    for (let i = this.piles.length - 1; i >= 0; i--) { const q = this.piles[i]; let who = null; for (const p of this.room.players.values()) if (p.alive && !p.gone && !p.zb && !this.safe(p) && !(q.coin && p.cz && (p.cz.seat || p.cz.mach)) && Math.hypot(p.x - q.x, p.y - q.y) < 13) { who = p; break; } if (!who && now < q.until) continue; this.piles.splice(i, 1); this.ver++; if (who) { const s = this.stateOf(who); s.chips += q.n; s.ver = 0; this.room.events.push(['ci', who.id, q.n]); if (q.by === who.id && q.sid === who.sid) { const d = this.debit(who, 'rob'); this.law.crime(who, 'rob'); this.mood(who, -2); if (d) this.sayTo(who, Perk.SAY.robbed, d); } } }
  }
  parted(p) { this.pit.up(p, true); this.lounge.parted(p); this.stateOf(p).keep = p.alive ? { x: p.x, y: p.y } : null; }      // 斷線：記住站在哪裡
  gear(p) { p.eq = C.gear(p.eq, p.lo); }                                      // 不耗體力、移動輔助裝備 +5%

  // 會員資料：伺服器從資料庫讀到的 { level, credit, debt, best, total, grudge }
  member(p, d) { const s = this.stateOf(p); if (!d) return; s.base = Math.max(s.base, d.level | 0); s.credit += Math.max(0, Math.floor(+d.credit || 0)); if (s.base) s.base = Math.max(s.base, tierOf(s.credit)); s.debt = Math.max(s.debt, Math.floor(+d.debt || 0)); s.best = Math.max(s.best, Math.floor(+d.best || 0)); s.total += Math.floor(+d.total || 0); s.grudge = s.grudge || (d.grudge ? 1 : 0); this.pit.cheat.learn(p, d.knack); this.nook.load(p, d.nook); this.rerank(p); }
  // 試走的時候拿過免費籌碼（s.play）就不記錄
  save(p) { const s = this.stateOf(p), f = this.room.hooks.onCasino; s.dirty = false; if (f && !s.play && !p.gst) try { f(p.pid, { level: s.base, credit: s.credit, debt: s.debt, best: s.best, total: s.total, grudge: s.grudge, knack: s.knack ? JSON.stringify(s.knack) : '', nook: this.nook.dump(p) }); } catch (e) { /* 存不進去不影響遊戲 */ } }
  left(p) { const s = p.cz; if (!s || p.zb) return; if (s.dirty) this.save(p); this.nook.left(p); this.lounge.left(p); this.pit.drop(p); this.law.left(p); }      // 離開房間
  note(p, code, n) { this.room.events.push(['cx', p.id, code, n || 0]); return true; }
  // V0.58：在拳場的鐵籠裡打的人照自己的操作、不算犯規；鐵籠裡外互相打不到；倒下只算敗場（knock）
  gate(p, bits) { const R = this.nook.ring; if (R.fighter(p)) { if (p.cz) p.cz.raw = bits; return R.gate(p, bits); } return this.law.gate(p, this.lounge.gate(p, this.nook.gate(p, bits))); }
  safe(p, a) { return this.law.safe(p) || this.nook.ring.shield(p, a); }
  knock(p) { return this.nook.ring.knock(p); }
  skill(p, k) { if (!this.nook.ring.fighter(p)) this.law.skill(p, k); }
  hurt(a, v) { if (!this.nook.ring.fighter(v)) this.law.hurt(a, v); }

  setLevel(p, n) { const s = this.stateOf(p); s.trial = n; this.rerank(p); }      // 試走用

  onMessage(p, d) {
    if (!Array.isArray(d) || typeof d[0] !== 'string' || d.length > 5) return false; const s0 = this.stateOf(p); if (d[0] === 'n' || d[0] === 'nm' || d[0] === 'nq' || d[0] === 'ni') return this.nook.message(p, d);      // V0.58：小東西（格式在 server/nook.js 開頭）
    if (d[0].charCodeAt(0) === 76) return this.lounge.message(p, d);      // V0.59：L 開頭 = 休閒樓層（格式在 server/lounge.js 開頭）
    if (d[0] === 'g') { if (d.length < 2 || typeof d[1] !== 'string') return false; for (let i = 2; i < d.length; i++) if (!Number.isInteger(d[i]) && !(Array.isArray(d[i]) && d[i].length <= 13 && d[i].every(Number.isInteger))) return false; this.pit.act(p, d); return true; }      // 賭桌
    if (d[0] === 'h') return d.length >= 2 ? (this.pit.cheat.act(p, d), true) : false;      // 出千、抓千（V0.57；格式在 server/cheat.js 開頭）
    if (d[0] === 'm') { if (d.length < 3 || !d.slice(1).every(Number.isInteger)) return false; if (d[1] === 90) { if (s0.asked && this.room.time < s0.asked) { s0.asked = 1; if (d[2] === 1 && s0.base >= 10 && ![...this.room.players.values()].some((q) => q.cz && q.cz.pink)) { s0.pink = true; this.rerank(p); this.room.events.push(['GU', p.id, 11, 1]); } } return true; } if (d[1] === 91) { if (d[2] === 0) this.expose(p); else if (d[2] === 1) this.pry(p); return true; } this.choose(p, d[1], d[2], d[3]); return true; }      // 選單；90 = 老闆的邀請；91 = 公開證據、拆機器
    if (!Array.isArray(d) || d.length !== 2 || !Number.isInteger(d[1])) return false;
    if (d[0] === 'lv' && (d[1] === C.NO || (d[1] >= 0 && d[1] < C.RANKS.length))) { if (this.stateOf(p).test) this.setLevel(p, d[1]); return true; }
    if (d[0] === 'card' && (d[1] === 0 || d[1] === 1)) { this.card(p, d[1] === 1); return true; }
    if (d[0] === 'cash' && d[1] > 0 && d[1] <= 1e7) { if (s0.test) { s0.chips += d[1]; s0.seed += d[1]; s0.play = true; s0.ver = 0; } return true; }      // 試走用：拿免費籌碼（之後這一趟不記錄）
    if (d[0] === 'fine' && (d[1] === 0 || d[1] === 1)) { if (!this.law.settle(p, d[1] === 1) && this.stateOf(p).held) this.note(p, NOTE.poor); return true; }
    if (d[0] === 'again' && d[1] === 1) { const s = this.stateOf(p); if (s.out) { s.out = false; s.chips = s.seed = this.seedOf(p); s.box = 0; s.play = false; s.pink = false; s.asked = 0; s.coat = false; s.warned = s.pardon = false; s.slots.clear(); s.allRig = 0; s.away3 = 0; s.proof = null; s.hush = false; s.mood = 0; this.pit.cheat.renew(p); this.nook.renew(p); this.lounge.renew(p); this.rerank(p); s.woke = false; s.keep = null; s.ver = 0; this.room.spawn(p); } return true; }
    if (d[0] === 'go' && d[1] >= 0 && d[1] < C.floors.length) { this.ride(p, d[1]); return true; }
    return false;
  }

  // ------------------------------------------------------------------ 樓層之間
  free(p) { const s = p.cz; return p.alive && !p.gone && !(s && (s.held || s.out || s.ride)) && !this.room.busy(p) && this.room.time >= p.stunUntil; }

  // 把人放到另一層的 (x, y)：位置紀錄重新開始（延遲補償不會回溯到原本那一層）
  move(p, x, y, how, link, hurt) {
    this.lounge.up(p); const o = { x: 0, y: 0 }; this.room.map.resolveCircle(x, y, (p.eq && p.eq.r) || CFG.PLAYER_R, o);
    p.x = o.x; p.y = o.y; p.kvx = 0; p.kvy = 0; p.hFrom = this.room.tick; this.stateOf(p).tellDoor = -1;
    this.room.events.push(['cf', p.id, how, link ? link.i : -1, Math.round(p.x), Math.round(p.y), hurt || 0]);
  }
  landOf(l) { const F = C.floors[l.f]; return { x: (F.at[0] + l.land[0]) * C.T, y: (F.at[1] + l.land[1]) * C.T }; }

  // 走進樓梯：到另一層，左右的位置大致保留
  walk(p, l) {
    const t = C.links.find((q) => q.id === l.id && q !== l && q.walk && C.isOpen(q.f)); if (!t) return;
    const side = clamp((p.x - l.box.x - l.box.w / 2) / (l.box.w / 2), -1, 1), at = this.landOf(t); this.move(p, at.x + side * (t.wide || 0) * C.T, at.y, HOW.walk, t);
  }

  // 電梯選樓層：等級要夠（回地面層誰都可以）。同一座已經要出發了就不用再按
  ride(p, fi) {
    if (this.cab.inside(p)) return this.cab.press(p, fi); const l = C.linkAt(p.x, p.y), t = l && l.lift && l.f !== fi ? C.partner(l, fi) : null; if (!t || !this.free(p) || !C.isOpen(fi) || this.rides.has(l.i) || this.stateOf(p).lv < t.need) return false;
    const w = this.cfg.lift.wait; this.rides.set(l.i, { to: t, at: this.room.time + w }); this.room.events.push(['cl', l.i, fi, w]); return true;
  }
  depart(now) {
    for (const [i, r] of this.rides) {
      if (now < r.at) continue; this.rides.delete(i); const l = C.links[i], b = l.box, t = r.to.box;
      for (const p of this.room.players.values()) if (p.alive && !p.gone && !p.zb && C.linkAt(p.x, p.y) === l) this.move(p, t.x + clamp((p.x - b.x) / b.w, 0.2, 0.8) * t.w, t.y + clamp((p.y - b.y) / b.h, 0.25, 0.75) * t.h, HOW.lift, r.to);
    }
  }

  // F 鍵：通風口、跳下迴廊、包廂上鎖。回傳 true = 用掉了這一下
  use(p) {
    const s = this.stateOf(p), now = this.room.time; if (this.lounge.busy(p)) { this.lounge.leaveTable(p); return true; } if (s.ride) return this.pit.race.spur(p); if (s.seat || s.mach) return this.pit.up(p); if (!this.free(p)) return false;
    const u = C.useAt(p.x, p.y); if (u && u.kind === 'desk' && this.nook.cash(p)) return true;      // V0.58：兌現撿到的賭票
    if (!u || (u.kind === 'desk' && s.lv > 0)) { if (s.in && !s.jail && this.guardNear(p)) { if (now < s.busyAt) return true; s.busyAt = now + 0.4; return this.openMenu(p, { kind: 'guard' }); } if (!u) return this.nook.use(p); }
    if (u.kind === 'call') return this.cab.call(p, u.door.f);
    if (u.kind === 'vent') { const from = u.link, t = C.links.find((l) => l !== from && l.id === (from.pair || from.id)); if (!t) return false; if (!this.nook.passage(p, from, now)) return true; const at = this.landOf(t); this.move(p, at.x, at.y, HOW.vent, t); p.flinchUntil = Math.max(p.flinchUntil, now + this.cfg.fall.slow); return true; }
    if (u.kind === 'jump') { const h = Math.max(0, Math.min(this.cfg.fall.hurt, p.hp - 1)); p.hp -= h; this.move(p, u.x, u.y, HOW.jump, null, h); p.flinchUntil = Math.max(p.flinchUntil, now + this.cfg.fall.slow); return true; }
    if (u.kind === 'grate') { this.nook.hold('grate', 4); this.nook.world('grate', p.x, p.y, p, 0); return true; }
    if (u.kind !== 'lock') return this.serve(p, u, now);
    const i = u.door.i, on = !this.locked.has(i); if (on) { this.locked.add(i); this.hold[i] = Math.min(this.hold[i], now); } else this.locked.delete(i); this.ver++; this.room.events.push(['ck', p.id, i, on ? 1 : 0]); return true;
  }

  // 註冊櫃檯、衣帽間、飲料機、鬆動的磚、離場
  serve(p, u, now) {
    const s = this.stateOf(p), M = this.cfg.money; if (u.kind === 'brick') return this.law.dig(p, u.door); if (s.jail || now < s.busyAt) return true; s.busyAt = now + 0.4;
    if (u.kind === 'desk') { if (s.lv > 0) return this.note(p, NOTE.member, s.lv); if (s.chips < M.register) return this.note(p, NOTE.poor, M.register); s.chips -= M.register; s.base = 1; s.lv = 1; s.ver = 0; this.save(p); this.room.events.push(['cr', p.id, 1]); return true; }
    if (u.kind === 'table') return this.pit.sit(p, u.table) || true;
    if (u.kind === 'slot') return this.pit.machine(p, u.machine) || true;
    if (u.kind === 'race') { if (s.lv < u.table.lv) return this.sayTo(p, Perk.SAY.rank, u.table.lv); this.room.events.push(['GQ', p.id, 80, 0]); return true; }      // 80 = 打開賽馬的投注單
    if (u.kind === 'rest') return this.rest(p);
    if (u.kind === 'watch') return this.search(p);
    if (u.kind === 'loan') return this.nook.pawnShop(p); if (u.kind === 'tailor') return this.nook.tailorShop(p); if (u.kind === 'doctor') return this.nook.clinic(p); if (u.kind === 'ring') return this.nook.ring.menu(p); if (u.kind === 'oldbar') return this.nook.oldCounter(p);      // V0.58
    if (Perk.MENU.indexOf(u.kind) >= 0) return this.openMenu(p, u);
    if (u.kind === 'vend') {
      if (p.hp >= p.maxHp) return this.note(p, NOTE.full); if (s.chips < M.drink) return this.note(p, NOTE.poor, M.drink); s.chips -= M.drink; s.ver = 0; s.busyAt = now + 0.9; const r = u.bad ? Math.random() : 1, eat = r < M.eat, two = !eat && r < M.eat + M.extra;
      if (!eat) this.room.heal(p, M.heal * (two ? 2 : 1)); return this.note(p, eat ? NOTE.eaten : two ? NOTE.extra : NOTE.drink, M.heal * (two ? 2 : 1));
    }
    if (u.kind === 'exit') {                                // 離場：按兩次才算
      if (s.stars) return this.note(p, NOTE.wanted); if (now > s.sureAt) { s.sureAt = now + 4; s.busyAt = now + 0.1; return this.note(p, NOTE.sure, s.chips + s.box); }      // 連按兩下也算
      const n = s.chips + s.box, net = this.net(s); s.sureAt = 0; s.chips = 0; s.box = 0; s.out = true; if (!s.play) { s.total += net; s.best = Math.max(s.best, net); } s.pink = false; this.rerank(p); this.ver++; this.save(p); this.pit.up(p); this.room.releaseAll(p); this.room.events.push(['cq', p.id, n, net, s.best, s.total]);
    }
    return true;
  }

  pickDoor() { return STAFF[Math.floor(Math.random() * STAFF.length)].i; }
  pickAjar(now) { const A = this.cfg.ajar; return now + A.every[0] + Math.random() * (A.every[1] - A.every[0]); }

  // ------------------------------------------------------------------ 每個 tick
  tick(now) {
    if (this.rides.size) this.depart(now);
    this.law.tick(now); if (this.piles.length) this.pickPiles(now); this.pit.tick(now); this.nook.tick(now); this.cab.tick(now); this.lounge.tick(now); if (this.room.tick % 3 === 0) this.lifeTick(now);
    if (this.room.tick % this.cfg.every) return;
    const D = this.cfg.door, map = this.room.map, near = new Set(), under = new Map(), full = new Set(); let changed = false;
    if (this.ajar && now >= this.ajar.until) this.ajar = null; else if (!this.ajar && now >= this.nextAjar) { this.ajar = { i: this.nextDoor, until: now + this.cfg.ajar.last }; this.nextDoor = this.pickDoor(); this.nextAjar = this.pickAjar(this.ajar.until); }
    if (this.ajar) near.add(this.ajar.i); this.law.doorsFor(near, D); this.pit.patrons.doorsFor(near, D); this.nook.doorsFor(near); this.cab.doorsFor(near);
    for (const p of this.room.players.values()) {
      if (!p.alive || p.gone || p.zb) continue;
      const l = C.linkAt(p.x, p.y); if (l && l.walk && this.free(p)) this.walk(p, l);
      const s = this.stateOf(p), F = C.floorAt(p.x, p.y), A = C.areaAt(p.x, p.y); if (A) { s.area = A.id; full.add(A.id); } if (!F) continue;
      let blocked = null;
      for (const d of this.perFloor[F.i]) {
        const g = gap(d.leafBox, p.x, p.y); if (g > D.near) continue;
        const inside = (d.axis === 'y' ? p.y - (d.leafBox.y + d.leafBox.h / 2) : p.x - (d.leafBox.x + d.leafBox.w / 2)) * d.side > 0, ok = !this.locked.has(d.i) && !(d.lock && !inside && g < 24 && this.lounge.denied(p, d)) && d.kind !== 'brick' && (!HARD[d.kind] || (s.lv >= C.NO && d.kind !== 'lift') || (d.kind === 'boards' && inside)) && !s.jail && (s.lv >= d.gate || inside || (s.pass && now < s.pass.until && s.pass.lv >= d.gate));
        if (g < CFG.PLAYER_R + 1.5) under.set(d.i, (under.get(d.i) || []).concat([p]));      // 站在門板底下（門關著的話就是貼著門）
        if (ok) near.add(d.i); else if (g < D.touch && !inside && d.kind !== 'brick' && d.kind !== 'mirror' && !HARD[d.kind]) blocked = d;
      }
      if (blocked && s.lv === 0 && this.hold[blocked.i] >= 0 && this.law.keeps(blocked)) { this.shove(p, blocked); s.tellAt = 0; }      // 遊客：有警衛守著的門，跟在別人後面也不行
      if (blocked && (this.hold[blocked.i] < 0 || s.lv === 0 && this.law.keeps(blocked))) {          // 被擋住：說明要哪一級（同一道門隔一陣子才再說一次）
        if (s.tellDoor !== blocked.i || now >= s.tellAt) { s.tellDoor = blocked.i; s.tellAt = now + D.tell; this.room.events.push(['cg', p.id, blocked.i]); }
      }
    }
    for (const i of this.locked) if (!full.has(C.doors[i].b)) { this.locked.delete(i); changed = true; }      // 包廂裡沒有人了：自動開鎖
    for (const d of C.doors) {
      if (!d.shut) continue; const i = d.i, was = this.hold[i];
      if (near.has(i)) this.hold[i] = now + D.hold;
      else if (was >= 0 && now >= was) {
        const l = (under.get(i) || []).filter((p) => gap(d.leafBox, p.x, p.y) < CFG.PLAYER_R + 1);
        if (!l.length) this.hold[i] = -1;
        else if (now >= was + D.shove) l.forEach((p) => this.shove(p, d));                    // 沒有會員卡還賴在門口：推回外面
      }
      if (was < 0 !== this.hold[i] < 0) { map.setDoor(d.id, this.hold[i] >= 0); changed = true; }
    }
    if (changed) this.ver++;
  }

  // 推回門外：沿著門的方向退到剛好不擋門的地方，沿途照樣不會穿牆
  shove(p, d) {
    const b = d.leafBox, r = (p.eq && p.eq.r) || CFG.PLAYER_R, o = { x: 0, y: 0 }, c = d.axis === 'y' ? b.y + b.h / 2 : b.x + b.w / 2, to = c - d.side * (((d.axis === 'y' ? b.h : b.w) / 2) + r + 3);
    this.room.map.moveCircle(p.x, p.y, d.axis === 'x' ? to - p.x : 0, d.axis === 'y' ? to - p.y : 0, r, o); p.x = o.x; p.y = o.y;
  }

  isOpen(i) { return !C.doors[i].shut || this.hold[i] >= 0; }

  // ------------------------------------------------------------------ 送給玩家的東西
  // 兩個位置是不是在不同樓層：不同層的事一律看不到、聽不到
  apart(x0, y0, x1, y1) { const a = C.floorAt(x0, y0), b = C.floorAt(x1, y1); return a !== b; }

  // 只送附近的人：同一層樓、而且離視線的中心不超過 view（畫面加一圈，視野放大時也夠）；迴廊和大廳互相看得到；經理室外面看不到裡面
  rows(p, rows) {
    const V = this.cfg.view, eye = p.mz ? this.room.hexEye(p) : p, F = C.floorAt(eye.x, eye.y), mine = C.areaAt(p.x, p.y), over = F && (F.id === 'G' || F.id === '2'), out = [];
    for (const r of rows) {
      if (r[0] === p.id) { out.push(r); continue; } let x = r[1], y = r[2]; const Q = C.floorAt(x, y);
      if (Q !== F) { const m = over && Q && (Q.id === 'G' || Q.id === '2') ? C.mirror(x, y) : null; if (!m || C.floorAt(m.x, m.y) !== F) continue; x = m.x; y = m.y; }
      if (Math.abs(x - eye.x) > V.x || Math.abs(y - eye.y) > V.y) continue;
      const A = C.areaAt(r[1], r[2]); if (A && A.hide && A !== mine) continue; const q = this.room.byId.get(r[0]), k = q && q.cz && q.cz.nk; if (k && k.hide && Math.hypot(q.x - p.x, q.y - p.y) > HIDE) continue; out.push(r);      // V0.58：躲在植物後面，走到旁邊才看得到
    }
    return out;
  }

  // 事件：回傳 true / false = 送不送；undefined = 照原本的規則（位置型的事件都會經過 room.near，那裡已經擋掉別的樓層）
  sees(p, e) {
    if (e[0].charCodeAt(0) === 78 && e[0].length === 2) return this.nook.sees(p, e);      // V0.58：N 開頭
    if (e[0].charCodeAt(0) === 76 && e[0].length === 2) return this.lounge.sees(p, e);      // V0.59：L 開頭
    if (e[0].charCodeAt(0) === 71) { const g = this.gsees(p, e); if (g !== undefined) return g; }
    if (e[0] === 'cg' || e[0] === 'ck' || e[0] === 'cu' || e[0] === 'cy' || e[0] === 'cr' || e[0] === 'cq' || e[0] === 'ci' || e[0] === 'cx' || e[0] === 'cd') return e[1] === p.id;
    if (e[0] === 'cp') return e[1] === p.id || this.room.near(p, e[2], e[3], this.cfg.view.x); if (e[0] === 'cb') return e[1] === p.id || (!e[6] && this.room.near(p, e[4], e[5], this.cfg.view.x));      // 琥珀、紅寶石：請到旁邊談，別人看不到
    if (e[0] === 'cf') return e[1] === p.id || this.room.near(p, e[4], e[5], CFG.EVENT_RANGE);
    if (e[0] === 'cl') { const b = C.links[e[1]].box; return this.room.near(p, b.x + b.w / 2, b.y + b.h / 2, this.cfg.view.x); }
    if (e[0] === 'die') return e[1] === p.id || e[2] === p.id || this.room.near(p, e[4], e[5], CFG.EVENT_RANGE);      // 幾十個人的地方，遠處有人倒下不用通知全場
    return undefined;
  }

  // 第 6 批的事件給誰看
  gsees(p, e) {
    const k = e[0], me = e[1] === p.id, near = (x, y, r) => this.room.near(p, x, y, r || 330); if (k === 'GX' || k === 'GN' || k === 'GQ' || k === 'GK' || k === 'GI') return me; if (k === 'GU' || k === 'GP' || k === 'GB') return true; if (k === 'GW') return me || (e[5] > 0 && near(e[2], e[3])); if (k === 'GE') return near(e[2], e[3], 1100); if (k === 'GF' || k === 'GS') return me || near(e[2], e[3]);
    if (k === 'GR') { const t = C.tables[e[1]]; return near(t.x, t.y, t.game === 'race' ? 900 : 330); } if (k === 'GJ') return me; if (k === 'GZ') { const m = C.machines[e[2]]; return me || near(m.x, m.y); } if (k === 'GA') return me || e[2] === p.id; if (k === 'GT' || k === 'GC') return me; if (k === 'GH') return near(e[1], e[2], this.pit.cheat.reach(e)); return undefined;
  }

  snap(p, msg) {
    this.pit.snap(p, msg); this.nook.snap(p, msg); this.cab.snap(p, msg); this.lounge.snap(p, msg); const s = this.stateOf(p), all = s.wver !== this.ver; if (s.ver && !all) return; s.ver = 1; s.wver = this.ver;
    msg.cz = { d: all ? C.doors.filter((d) => d.shut && this.hold[d.i] >= 0).map((d) => d.i) : undefined, k: all && this.locked.size ? [...this.locked] : undefined, l: s.lv, t: s.test ? 1 : undefined, c: s.chips };
    const z = msg.cz, now = this.room.time, w = []; if (s.stars) z.s = s.stars; if (s.held) z.h = [Math.max(0, Math.round((s.held.until - now) * 10) / 10), s.held.fine]; if (s.jail) z.j = [Math.max(0, Math.round((s.jail.until - now) * 10) / 10), s.jail.dig, this.law.need(s.jail)]; if (s.dg) z.g = Math.round(s.dg - now); if (s.total || s.best) z.b = [s.best, s.total]; if (s.out) z.o = 1;
    z.cr = s.credit; z.ba = s.base; z.sd = s.seed; if (s.hid) z.hd = 1; if (s.nodb) z.nd = 1; if (s.box) z.bx = s.box; if (s.proof) z.pf = s.proof; if (s.mood) z.at = s.mood; if (s.debt) z.dt = s.debt; if (s.coat) z.ct = 1; if (s.grudge) z.gd = 1; if (this.pit.level > 1) z.hl = this.pit.level;
    if (!all) return;                                       // 只有自己的事變了：大家共用的（門、別人的星星、警衛、地上的籌碼）不重送
    for (const q of this.room.players.values()) if ((!q.zb || q.gst) && q.cz && !(q.zb && !q.alive)) { const c = q.cz, v = c.stars + (c.in && !c.armed ? 8 : 0) + (c.dg ? 16 : 0) + (c.seat || c.mach ? 32 : 0) + (c.ride ? 64 : 0); if (v || c.lv) w.push(c.lv ? [q.id, v, Math.min(11, c.lv)] : [q.id, v]); } if (w.length) z.w = w;
    if (this.law.guards.length) z.n = this.law.guards.map((g) => [g.z.id, g.post, g.mood]); if (this.piles.length) z.q = this.piles.map((q) => [q.id, q.x, q.y, q.n]);
  }
}

Perk.install(Casino);
module.exports = { Casino };
