'use strict';
/*
 * PIXEL ARENA - 聖誕魔人（V0.21）這一類角色的機制：驚惶、禮物、煙囪、禮物盒陷阱、聖誕驚魂夜
 *
 * install(Room, 工具) 把下面的函式加到 Room.prototype；server/room.js 只有接點（找「V0.21」）。看的都是角色資料的欄位和技能的 kind，不看角色 id。
 *
 * ── 被動 ─────────────────────────────────────────────────────
 *   terror   恐怖至極：radius 內的敵人（不看牆）q.pan = { until, by, bysid, slow, taken, dealt }，離開 linger 秒後消失；好幾個人一起嚇只算一份。
 *            傷害的加減在 yuleAmount（damage() 呼叫；持續傷害 o.nocombo 不算），減速在 yuleMove。鈴鐺聲是事件 'ybl'，只送給 hear 以內的人。
 *   gifts    禮物：p.gf = [{ bad, code }, …]（先拿到的先開）。**好壞只存在伺服器**：給自己的快照只有幾個，連本人都不知道；打開之後才送結果。
 *            X 打開（p.unw，拆的時候可以慢慢走，被控制就中斷、禮物還在）；R 放在地上（this.boxes）。擊殺在 giftKill()。
 * ── 主動技能（kind）──────────────────────────────────────────
 *   chimney    煙囪 this.stacks = { id, o, osid, x, y, hp, max, clawAt }
 *   maw        驚喜禮物：this.boxes 裡 trap: true 的盒子。和放在地上的禮物共用同一份清單、同一個事件、同樣的壽命，
 *              **哪一個是陷阱只告訴放的人和隊友**（me.yt）；放陷阱也不送 'cs' 事件（別人會知道這一個是陷阱）。
 *              吞進去的人 q.air = { gulp: 盒子編號 }（滯空的狀態：誰都選不到他），位置固定在盒子上；打盒子 hp 點就提早吐出來
 *   yulenight  聖誕驚魂夜：this.nights = { o, osid, k, until }。敵人的視野在 broadcast() 用 sightOf() 過濾：太遠的人、煙囪、盒子伺服器都不送
 *   flue（aux）鑽煙囪：瀏覽器的選單選好之後送 'k' 訊息（煙囪的編號）→ pickFlue；p.air = { flue: … }
 *
 * ── 事件 ─────────────────────────────────────────────────────
 *   ['ybl', 誰, x, y, 走動中嗎]                     鈴鐺聲（座標取到 8 px）
 *   ['ygs', 誰, 階段, 數字]                         禮物：0 拆到一半被打斷、1 開始拆（數字 = 幾秒）；只給本人的：2 得到一個（現在幾個）、3 沒有禮物、4 滿了
 *   ['ygf', 誰, 第幾種（CHARS.gifts 的索引 + 1）, x, y, 0 自己拆的 / 1 碰到地上的盒子]      打開了
 *   ['yts', 誰]                                     玩具劍用掉了
 *   ['ybx', 誰放的, x, y]                           放下一個盒子（禮物、陷阱都是這個）
 *   ['ych', 誰, 編號, x, y] / ['ycx', 編號, x, y, 0 換掉 1 拆掉 2 主人不在了]                 煙囪
 *   ['yp', 1 煙囪 2 盒子, 編號, x, y, 還剩幾成]     打在煙囪、咬著人的盒子上
 *   ['ymw', 階段, 被吞的人, x, y, 盒子編號]         1 吞進去、2 咬一下、3 吐出來、4 被救出來、5 吞不下去（Boss：咬一口就碎）、6 人不見了
 *   ['yfl', 誰, 1 化成煙 / 2 鑽出來, x, y] / ['yfr', x, y] 目的地的煙囪開始冒煙 / ['yfn', 誰, 原因] 鑽不了（只給本人：1 冷卻、2 煙囪不在了、3 現在不行）
 *   ['ynt', 1 開始 2 結束（笑聲）3 提早結束, 誰, x, y, 幾秒]   全場都收到
 *   ['ycl', x, y, [x1, y1, …]]                      長爪從煙囪伸到哪幾個位置
 * ── 快照 ─────────────────────────────────────────────────────
 *   yc 煙囪 [[編號, x, y, 主人, 剩幾成]]、yb 地上的盒子 [[編號, x, y]]、yx 咬著人的盒子 [[編號, x, y, 咬了幾秒, 剩幾成]]、yn 正在進行的驚魂夜 [[主人, 還剩幾秒]]
 *   me.yu [幾個禮物, 拆到還剩幾秒]、me.yt [自己和隊友的陷阱：[編號, 生效了沒], …]、me.yd [視野縮小還剩幾秒, 看得到多遠]、
 *   me.yl [驚惶, 新雪橇, 空盒子, 彩燈, 煤炭還剩幾秒, 玩具劍的倍率]；身上的狀態別人看 sx 的位元（CHARS.lure 的 PANIC 之後）
 * 測試指令（PA_TEST_HOOKS）：yule { gifts: ['cocoa', …], n, bad: 0|1, pan, toy, night: 幾秒, stack: { x, y }, box: { x, y, trap, code }, clear, cd: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, weaponConfig } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');

const DT = CFG.DT, PR = CFG.PLAYER_R, GIFTS = CHARS.gifts;
const YULE_KINDS = { chimney: 1, maw: 1, yulenight: 1 };
const COAL_W = weaponConfig.coalW, PRANK_W = weaponConfig.prankW;
const STACK_R = 9, BOX_R = 9;      // 煙囪、盒子被打中的半徑
const BELL_WALK = 0.52, BELL_RUN = 0.36, BELL_IDLE = 1.7;

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey, charW } = T;
  function ownerOf(room, id, sid) { const o = room.byId.get(id); return o && o.sid === sid ? o : null; }
  const nextId = (room) => { const id = room.nextYule; room.nextYule = id >= 60000 ? 1 : id + 1; return id; };

  // ------------------------------------------------------------------ 身上的狀態
  P.yuleInit = function (p) { Object.assign(p, { pan: null, gf: [], unw: null, sled: null, empt: null, tangle: 0, toy: 0, ember: null, fw: null, bellAt: 0 }); };
  P.yuleOn = function (p) { return !!(p.chr.terror || p.chr.gifts || p.pan || p.sled || p.empt || p.tangle || p.ember || p.unw || p.fw); };
  P.panic = function (q, a, now) {
    const t = a.chr.terror;
    if (!t) return;
    q.pan = { until: now + t.linger, by: a.id, bysid: a.sid, slow: t.slow, taken: t.taken, dealt: t.dealt };
  };
  // 移動速度的倍率（接在 lureMove 裡：伺服器和瀏覽器的移動預測都看 me.cm）。被彩燈纏住 = 0
  P.yuleMove = function (p) {
    const now = this.time;
    let m = 1;
    if (p.pan && now < p.pan.until) m *= 1 - p.pan.slow;
    if (p.sled && now < p.sled.until) m *= 1 + p.sled.speed;
    if (p.empt && now < p.empt.until) m *= 1 - p.empt.slow;
    if (this.nights.length) { const n = this.nightOf(p); if (n) m *= 1 + n.k.speed; }
    if (now < p.tangle) m = 0;
    return m;
  };
  // damage() 一開始：驚惶的人每次多受、少打幾點（最低 1）；攻擊者拿著玩具劍就加倍。持續傷害（o.nocombo）不算
  P.yuleAmount = function (v, a, amount, o, now) {
    if (o.nocombo || !(amount > 0)) return amount;
    if (a.toy > 0 && !o.notoy) amount *= a.toy;
    if (a.pan && now < a.pan.until) amount = Math.max(1, amount - a.pan.dealt);
    if (v.pan && now < v.pan.until) amount += v.pan.taken;
    return amount;
  };
  P.toyUsed = function (a) { a.toy = 0; this.events.push(['yts', a.id]); };
  P.yuleBits = function (p) {
    const now = this.time;
    return { panic: !!p.pan && now < p.pan.until, ember: !!p.ember || !!p.sear /* V0.64.2：獵犬的砲彈點著的火，畫面一樣 */, tangle: now < p.tangle, sled: !!p.sled, toy: p.toy > 0, empty: !!p.empt };
  };
  // 這個人現在看得到多遠（0 = 沒有限制）：古老的窸窣（V0.8）和別人的聖誕驚魂夜取短的
  P.sightOf = function (p) {
    let s = p.dim ? p.dim.sight : 0;
    if (this.nights.length) for (const n of this.nights) if (n.o !== p.id && !this.allyOwner(n.o, n.osid, p)) s = s ? Math.min(s, n.k.sight) : n.k.sight;
    return s;
  };
  P.nightOf = function (p) { for (const n of this.nights) if (n.o === p.id && n.osid === p.sid) return n; return null; };

  // 死亡、重生、離開：身上的東西清掉（煙囪和地上的盒子留著）
  P.yuleClear = function (p) {
    if (p.air && p.air.gulp) { const b = this.boxes.find(x => x.id === p.air.gulp); if (b) this.dropBox(b, 6); p.air = null; }
    else if (p.air && p.air.flue) p.air = null;
    const n = this.nightOf(p);
    if (n) this.endNight(n, 3);
    this.yuleInit(p);
  };
  // 離開房間、換成別的角色、測試的 reset：連煙囪和盒子一起收掉。沒給人 = 全部（換地圖、新的一局）
  P.yuleSweep = function (p) {
    const mine = p ? (x) => x.o === p.id : () => true;
    for (const b of this.boxes) if (mine(b) && b.victim) { const q = this.byId.get(b.victim); if (q && q.air && q.air.gulp === b.id) q.air = null; }
    if (p) for (const s of this.stacks) if (mine(s)) this.events.push(['ycx', s.id, s.x, s.y, 2]);
    this.stacks = this.stacks.filter(x => !mine(x));
    this.boxes = this.boxes.filter(x => !mine(x));
    for (const n of this.nights.slice()) if (mine(n)) this.endNight(n, 3);
  };

  // ------------------------------------------------------------------ 每個 tick
  // updatePlayer 前段：到期、燃燒、鈴鐺、嚇身邊的人、拆禮物、鑽煙囪
  P.tickYule = function (p, now, stunned) {
    if (p.pan && now >= p.pan.until - EPS) p.pan = null;
    if (p.sled && now >= p.sled.until - EPS) p.sled = null;
    if (p.empt && now >= p.empt.until - EPS) p.empt = null;
    if (p.tangle && now >= p.tangle - EPS) p.tangle = 0;
    if (p.ember) { this.tickEmber(p, now); if (!p.alive) return; }
    const t = p.chr.terror;
    if (t) {
      for (const q of this.players.values()) {
        if (q === p || !q.alive || this.ally(p, q)) continue;
        if (this.distTo(q, p.x, p.y) <= t.radius) this.panic(q, p, now);
      }
      if (p.moving && p.bellAt > now + BELL_WALK) p.bellAt = now + BELL_WALK * 0.4;      // 站著變成走動：不要等站著的那一長段
      if (now >= p.bellAt && !(p.air && p.air.flue)) {
        p.bellAt = now + (p.moving ? (p.sprinting ? BELL_RUN : BELL_WALK) : BELL_IDLE);
        this.events.push(['ybl', p.id, Math.round(p.x / 8) * 8, Math.round(p.y / 8) * 8, p.moving ? 1 : 0]);
      }
    }
    if (p.unw) {
      if (stunned || p.grabbedBy || p.air || p.pin || p.nl || p.dash) this.dropUnwrap(p);
      else if (now >= p.unw.until - EPS) { p.unw = null; const g = p.gf.shift(); if (g) this.openGift(p, g, p, 0, now); if (!p.alive) return; }
    }
    if (p.fw) { if (now - p.fw.t > CFG.SKILL_BUFFER) p.fw = null; else this.tryFlue(p, now, stunned); }
  };
  P.tickEmber = function (p, now) {
    const b = p.ember;
    if (now >= b.next - EPS) {
      b.next += b.tick; b.acc += b.dps * b.tick;
      const n = Math.floor(b.acc + EPS), a = ownerOf(this, b.a, b.sid);
      b.acc -= n;
      if (n > 0) this.damage(p, a, n, { kind: 'skill', w: COAL_W, dir: p.aim, kb: 0, stun: 0, x: p.x, y: p.y, nocrit: true, noflinch: true, pierce: true, pure: true, nobonus: true, nocombo: true, noburn: true });
    }
    if (p.ember === b && now >= b.until - EPS) p.ember = null;
  };
  // 滯空的狀態借來用的兩種（updatePlayer 的 p.air 那一段）：被盒子吞著、化成黑煙
  P.tickYuleAir = function (p, now) {
    p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
    if (p.air.gulp) {
      const b = this.boxes.find(x => x.id === p.air.gulp);
      if (!b || b.victim !== p.id) p.air = null; else { p.x = b.x; p.y = b.y; }
      return;
    }
    const f = p.air.flue;
    if (now < f.at - EPS) return;
    p.air = null;
    p.x = f.x; p.y = f.y; p.hFrom = this.tick; p.bellAt = now;
    p.lockUntil = Math.max(p.lockUntil, now + f.k.recover);
    for (const q of this.players.values()) if (q !== p && q.alive && !this.ally(p, q) && this.distTo(q, p.x, p.y) <= f.k.radius) this.panic(q, p, now);
    this.events.push(['yfl', p.id, 2, r1(p.x), r1(p.y)]);
  };
  // 場上的盒子、驚魂夜與長爪（step()）
  P.updateYule = function (now) {
    if (this.boxes.length) for (const b of this.boxes.slice()) this.tickBox(b, now);
    if (this.nights.length) for (const n of this.nights.slice()) this.tickNight(n, now);
  };

  // ------------------------------------------------------------------ 禮物
  // 擊殺（kill() 的 credit 那一段；a.kills 已經加過這一次了，所以比較的是動手之前的數字）
  P.giftKill = function (a, v) {
    const G = a.chr.gifts;
    if (a.gf.length >= G.max) { this.events.push(['ygs', a.id, 4, G.max]); return; }
    const bad = this.coop ? Math.random() < G.badChance : v.kills > a.kills - 1;
    a.gf.push({ bad, code: 0 });
    this.events.push(['ygs', a.id, 2, a.gf.length]);
  };
  // X 剛按下（room.js 的 trySwap 交過來）
  P.tryUnwrap = function (p, now, stunned) {
    if (now - p.xPressT > CFG.SKILL_BUFFER) { p.xPressT = -1; return; }
    if (p.unw) { p.xPressT = -1; return; }
    if (!p.gf.length) { p.xPressT = -1; this.events.push(['ygs', p.id, 3, 0]); return; }
    if (stunned || p.swing || now < p.lockUntil) return;
    p.xPressT = -1;
    p.unw = { until: now + p.chr.gifts.open, k: p.chr.gifts };
    p.reloadEnd = 0; p.blocking = false;
    this.events.push(['ygs', p.id, 1, r2(p.unw.k.open)]);
  };
  P.dropUnwrap = function (p) { if (!p.unw) return; p.unw = null; this.events.push(['ygs', p.id, 0, p.gf.length]); };
  // R 剛按下（room.js 的 tryUlt 交過來）：放在地上。回傳 true = 這個 tick 處理掉了
  P.tryPlaceGift = function (p, now, stunned) {
    if (now - p.rPressT > CFG.SKILL_BUFFER) { p.rPressT = -1; return false; }
    if (!p.gf.length) { p.rPressT = -1; this.events.push(['ygs', p.id, 3, 0]); return true; }
    if (stunned || p.swing || now < p.lockUntil) return false;
    p.rPressT = -1;
    const g = p.gf.shift();
    this.putBox(p, { trap: false, gift: g }, now);
    p.lockUntil = Math.max(p.lockUntil, now + 0.15);
    return true;
  };
  P.putBox = function (p, o, now) {
    const s = this.map.moveCircle(p.x, p.y, Math.cos(p.aim) * 10, Math.sin(p.aim) * 10, 5), life = p.chr.gifts ? p.chr.gifts.life : 60;
    const b = Object.assign({ id: nextId(this), o: p.id, osid: p.sid, x: r1(s.x), y: r1(s.y), until: now + life, armAt: now, left: false, victim: 0, vsid: '', hp: 0, G: p.chr.gifts }, o);
    if (this.heist) b.size = this.heist.fakeSize();      // V0.22：和要運送的禮物一樣有大有小，不代表裡面是什麼
    this.boxes.push(b);
    if (p.invulnUntil > now) p.invulnUntil = now;
    this.events.push(['ybx', p.id, b.x, b.y]);
    return b;
  };
  // q 打開了一個禮物。a = 準備禮物的人（可能就是自己、可能已經離開）；from：0 自己拆的、1 碰到地上的
  P.openGift = function (q, g, a, from, now) {
    const G = (a && a.chr.gifts) || (q.chr.gifts) || g.G, side = g.bad ? 'bad' : 'good';
    let code = g.code;
    if (!code) { const pool = GIFTS.map((x, i) => i + 1).filter(i => GIFTS[i - 1].bad === !!g.bad); code = pool[Math.floor(Math.random() * pool.length)]; }
    const id = GIFTS[code - 1].id, k = G[side][id];
    const giver = a && a !== q && !this.ally(a, q) ? a : null;                    // 自己拆到、隊友放的：不算任何人打的
    const x = q.x, y = q.y;
    this.events.push(['ygf', q.id, code, r1(x), r1(y), from]);
    const hurt = (v, by, dmg, w, o) => this.damage(v, by, dmg, Object.assign({ kind: 'skill', w, dir: 0, kb: 0, stun: 0, x: v.x, y: v.y, nocrit: true, pierce: true, nobonus: true, notoy: true, noburn: true }, o));
    if (id === 'cocoa') this.heal(q, k.heal);
    else if (id === 'sled') q.sled = { until: now + k.time, speed: k.speed };
    else if (id === 'sweater') q.armor = Math.max(q.armor, Math.min(this.scaleCap(q) + k.armor, q.armor + k.armor));      // 可以超過平常撿護甲的上限
    else if (id === 'sword') q.toy = k.mult;
    else if (id === 'coal') {
      const res = hurt(q, giver, k.damage, COAL_W, { dir: q.aim + Math.PI });
      if (q.alive && res !== 3 && k.burn > 0) { const s = giver || q; q.ember = { until: now + k.burnTime, next: now + k.burnTick, tick: k.burnTick, dps: k.burn / k.burnTime, acc: 0, a: giver ? s.id : 0, sid: giver ? s.sid : '' }; }
    } else if (id === 'lights') { if (!q.vow && !this.steadfast(q)) { q.tangle = now + k.root; q.moving = false; } }
    else if (id === 'empty') q.empt = { until: now + k.time, slow: k.slow };
    else if (id === 'prank') {
      const own = a && this.players.get(a.sid) === a ? a : null;                  // 炸到別人算準備禮物的人的；炸到他自己、隊友照規則
      if (own) this.aoeShades(own, x, y, k.radius, k.damage, true);
      for (const v of [...this.players.values()]) {
        if (!v.alive || v.air || (v !== q && own && this.ally(own, v))) continue;
        const c = this.closest(v, x, y), dx = c.x - x, dy = c.y - y, d = Math.hypot(dx, dy);
        if (v !== q && (d > k.radius + PR || !this.losTo(x, y, v))) continue;
        hurt(v, v === own || (v === q && !giver) ? null : own, k.damage, PRANK_W, { kind: 'explosion', dir: d > 0.5 ? Math.atan2(dy, dx) : q.aim + Math.PI, kb: k.knockback });
      }
    }
  };

  // ------------------------------------------------------------------ 地上的盒子
  // 這個人碰不碰得到盒子（陷阱多看 grab：抓不抓得住）
  P.boxReach = function (b, q, now, grab) {
    if (!q.alive || q.air || q.grabbedBy || q.pin || q.gone) return false;
    if (!grab) return true;
    return !(now < q.invulnUntil || now < q.wuUntil || now < q.grabImmuneUntil || this.aloft(q) || this.shellOf(q) || this.steadfast(q)) && !this.allyOwner(b.o, b.osid, q) && q.id !== b.o;
  };
  P.dropBox = function (b, why) {
    const i = this.boxes.indexOf(b);
    if (i >= 0) this.boxes.splice(i, 1);
    if (why) this.events.push(['ymw', why, b.victim, b.x, b.y, b.id]);
  };
  P.tickBox = function (b, now) {
    if (b.victim) { this.tickMaw(b, now); return; }
    if (now >= b.until - EPS) { this.dropBox(b, 0); return; }
    if (b.trap) {
      if (now < b.armAt - EPS) return;
      let best = null, bd = b.k.radius;
      for (const q of this.players.values()) {
        if (!this.boxReach(b, q, now, true)) continue;
        const d = this.distTo(q, b.x, b.y);
        if (d <= bd && this.losTo(b.x, b.y, q)) { bd = d; best = q; }
      }
      if (best) this.swallow(b, best, now);
      return;
    }
    for (const q of this.players.values()) {
      if (q.id === b.o && q.sid === b.osid && !b.left) { if (!q.alive || Math.hypot(q.x - b.x, q.y - b.y) > b.G.reach + 12) b.left = true; continue; }      // 剛放下的人要先走開一次
      if (q.bo || !this.boxReach(b, q, now, false) || this.distTo(q, b.x, b.y) > b.G.reach) continue;
      this.dropBox(b, 0);
      this.openGift(q, Object.assign({ G: b.G }, b.gift), ownerOf(this, b.o, b.osid), 1, now);
      return;
    }
  };
  P.swallow = function (b, q, now) {
    const own = ownerOf(this, b.o, b.osid);
    if (q.bo) {                                          // Boss 吞不下去：咬一大口就碎了
      this.dropBox(b, 0);
      this.events.push(['ymw', 5, q.id, b.x, b.y, b.id]);
      this.damage(q, own, b.k.damage, { kind: 'skill', w: b.w, dir: Math.atan2(q.y - b.y, q.x - b.x), kb: 0, stun: 0, x: q.x, y: q.y, nocrit: true, pierce: true, notoy: true });
      return;
    }
    if (q.fs) this.endGrab(q, 2);
    this.interrupt(q, now);
    if (q.charm) this.endCharm(q, now);
    if (q.ride) this.dismount(q, now, 3);
    this.dropUnwrap(q);
    this.breakCombo(q);
    q.nl = null; q.swing = null; q.blocking = false; q.reloadEnd = 0; q.firePressT = -1; q.slam = null;
    b.back = Math.atan2(q.y - b.y, q.x - b.x);           // 從哪個方向踩進來的：吐回那一邊
    q.air = { gulp: b.id };
    q.x = b.x; q.y = b.y; q.kvx = 0; q.kvy = 0; q.moving = false; q.sprinting = false; q.hFrom = this.tick;
    b.victim = q.id; b.vsid = q.sid; b.t0 = now; b.n = 0; b.hp = b.k.hp;
    this.events.push(['ymw', 1, q.id, b.x, b.y, b.id]);
  };
  P.tickMaw = function (b, now) {
    const q = ownerOf(this, b.victim, b.vsid), k = b.k;
    if (!q || !q.alive || !q.air || q.air.gulp !== b.id) { this.dropBox(b, 6); return; }
    const own = ownerOf(this, b.o, b.osid), step = k.duration / k.bites;
    while (b.n < k.bites && now >= b.t0 + step * (b.n + 1) - EPS) {
      b.n++;
      const dmg = Math.round(k.damage * b.n / k.bites) - Math.round(k.damage * (b.n - 1) / k.bites);
      this.events.push(['ymw', 2, q.id, b.x, b.y, b.id]);
      this.damage(q, own, dmg, { kind: 'skill', w: b.w, dir: q.aim, kb: 0, stun: 0, x: b.x, y: b.y, nocrit: true, noflinch: true, pierce: true, nobonus: true, nocombo: true });
      if (!q.alive) return;                              // kill() 裡的 yuleClear 已經把盒子收掉了
    }
    if (b.n >= k.bites) this.spitOut(b, q, now, 3);
  };
  P.spitOut = function (b, q, now, why) {
    q.air = null;
    q.grabImmuneUntil = Math.max(q.grabImmuneUntil, now + CFG.GRAB_IMMUNE);      // 剛被吐出來：一小段時間內不會再被吞、被抓
    q.aim = b.back; q.kvx = Math.cos(b.back) * b.k.spit; q.kvy = Math.sin(b.back) * b.k.spit; q.hFrom = this.tick;
    this.dropBox(b, why);
  };

  // ------------------------------------------------------------------ 打得到的東西：煙囪、咬著人的盒子
  // a 打得到哪些（a 可以是 null：打的人已經離開）；fn(物件, 半徑, 種類)
  P.eachProp = function (a, fn) {
    if (!this.stacks.length && !this.boxes.length) return;
    const foe = (o) => !a || !(a.id === o.o || this.allyOwner(o.o, o.osid, a));
    for (const s of this.stacks.slice()) if (foe(s)) fn(s, STACK_R, 1);
    for (const b of this.boxes.slice()) if (b.victim && b.victim !== (a ? a.id : 0) && foe(b)) fn(b, BOX_R, 2);
  };
  P.hitProp = function (o, kind, dmg) {
    if (!(dmg > 0) || o.hp <= 0) return;
    o.hp -= dmg;
    const mx = kind === 1 ? o.max : o.k.hp;
    this.events.push(['yp', kind, o.id, o.x, o.y, Math.max(0, r2(o.hp / mx))]);
    if (o.hp > 0) return;
    if (kind === 1) { this.stacks = this.stacks.filter(s => s !== o); this.events.push(['ycx', o.id, o.x, o.y, 1]); return; }
    const q = ownerOf(this, o.victim, o.vsid);
    if (q && q.air && q.air.gulp === o.id) this.spitOut(o, q, this.time, 4); else this.dropBox(o, 6);
  };
  // 圓形範圍掃到的（和陰影同一批地方呼叫：room.js 的 aoeShades）
  P.aoeProps = function (a, x, y, r, dmg, walls) {
    this.eachProp(a, (o, R, kind) => {
      if (Math.hypot(o.x - x, o.y - y) > r + R || (walls && !this.map.lineOfSight(x, y, o.x, o.y))) return;
      this.hitProp(o, kind, dmg * this.propMult(a));
    });
  };
  // 近戰扇形掃到的（room.js 的 meleeArc；同一次揮擊只算一次）
  P.arcProps = function (p, aim, range, half, hitSet, dmg) {
    this.eachProp(p, (o, R, kind) => {
      const key = (kind === 1 ? 'c' : 'b') + o.id, dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
      if (hitSet.has(key) || d > range + R) return;
      if (d > PR && Math.abs(T.angDiff(Math.atan2(dy, dx), aim)) > half) return;
      if (!this.map.lineOfSight(p.x, p.y, o.x, o.y)) return;
      hitSet.add(key);
      this.hitProp(o, kind, dmg * this.propMult(p));
    });
  };

  // ------------------------------------------------------------------ 主動技能
  P.startYule = function (p, slot, k, now, ev) {
    p.ccd[cdKey(k, slot)] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.reloadEnd = 0; p.blocking = false;
    if (k.recover > 0) p.lockUntil = Math.max(p.lockUntil, now + k.recover);
    if (k.kind === 'chimney') {
      const at = this.map.moveCircle(p.x, p.y, Math.cos(p.aim) * 14, Math.sin(p.aim) * 14, this.walkR(p));
      this.putStack(p, at, k, now);
      ev(1, 0);
    } else if (k.kind === 'maw') {                       // 不送 cs：別人只看得到「放下一個盒子」，和放禮物一模一樣
      const mine = this.boxes.filter(b => b.trap && !b.victim && b.o === p.id && b.osid === p.sid);
      if (mine.length >= k.max) this.dropBox(mine[0], 0);
      this.putBox(p, { trap: true, k, w: charW(slot), armAt: now + k.arm }, now);
    } else {
      this.nights = this.nights.filter(n => n.o !== p.id);
      this.nights.push({ o: p.id, osid: p.sid, k, w: charW(slot), until: now + k.duration });
      for (const s of this.stacks) if (s.o === p.id) s.clawAt = now + k.clawFirst;
      ev(1, r2(k.duration));
      this.events.push(['ynt', 1, p.id, r1(p.x), r1(p.y), r2(k.duration)]);
    }
    return true;
  };
  P.putStack = function (p, at, k, now) {
    const mine = this.stacks.filter(s => s.o === p.id && s.osid === p.sid);
    if (mine.length >= k.max) { const old = mine[0]; this.stacks = this.stacks.filter(s => s !== old); this.events.push(['ycx', old.id, old.x, old.y, 0]); }
    const n = this.nightOf(p), s = { id: nextId(this), o: p.id, osid: p.sid, x: r1(at.x), y: r1(at.y), hp: k.hp, max: k.hp, clawAt: n ? now + n.k.clawFirst : 0 };
    this.stacks.push(s);
    this.events.push(['ych', p.id, s.id, s.x, s.y]);
    return s;
  };

  // ---- 鑽煙囪：選單選好之後的訊息（index.js、local.js 的 'k'）。格式不對回傳 false
  P.onPick = function (p, id) {
    if (!Number.isInteger(id) || id < 1 || id > 60000) return false;
    const k = p.chr.aux;
    if (!k || k.kind !== 'flue' || !p.alive || this.story || this.mode.skills === false || this.match.state === 2) return true;
    p.fw = { id, t: this.time };
    return true;
  };
  P.tryFlue = function (p, now, stunned) {
    const k = p.chr.aux, no = (why) => { p.fw = null; this.events.push(['yfn', p.id, why]); };
    if (!k || k.kind !== 'flue') { p.fw = null; return; }
    const s = this.stacks.find(x => x.id === p.fw.id && x.o === p.id && x.osid === p.sid), night = !!this.nightOf(p);
    if (!s) { no(2); return; }
    if (!night && now < p.ccd[k.cdUid] - EPS) { no(1); return; }
    if ((p.fear || p.mute || p.nl) && !p.vow) { no(3); return; }
    if (stunned || (this.busy(p) && !p.unw) || now < p.lockUntil) { if (now - p.fw.t > CFG.SKILL_BUFFER - DT * 1.5) no(3); return; }      // 先留著，緩衝時間內空出手來就鑽
    p.fw = null;
    if (this.boundMove(p, 'flue')) return;               // V0.27：被絲線束縛
    this.dropUnwrap(p);
    if (!night) p.ccd[k.cdUid] = now + k.cooldown;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.swing = null; p.blocking = false; p.reloadEnd = 0; p.firePressT = -1; p.slam = null;
    const to = this.map.circleBlocked(s.x, s.y, this.walkR(p)) ? this.freeSpot(s.x, s.y, this.walkR(p)) : s;
    if (this.sides) this.sides.spill(p, 1);              // V0.22：背著的禮物鑽不進煙囪，留在原地
    p.air = { flue: { at: now + k.travel, x: to.x, y: to.y, k } };
    p.kvx = 0; p.kvy = 0;
    this.events.push(['yfl', p.id, 1, r1(p.x), r1(p.y)], ['yfr', s.x, s.y]);
  };

  // ---- 聖誕驚魂夜
  P.tickNight = function (n, now) {
    const p = ownerOf(this, n.o, n.osid);
    if (!p || !p.alive || p.gone) { this.endNight(n, 3); return; }
    if (now >= n.until - EPS) { this.endNight(n, 2); return; }
    for (const q of this.players.values()) if (q !== p && q.alive && !this.ally(p, q)) this.panic(q, p, now);
    for (const s of this.stacks) {
      if (s.o !== p.id || now < s.clawAt - EPS) continue;
      s.clawAt = now + n.k.clawEvery;
      const got = [], k = n.k;
      for (const q of [...this.players.values()]) {
        if (q === p || !q.alive || q.air || this.ally(p, q)) continue;
        const d = this.distTo(q, s.x, s.y);
        if (d > k.clawRadius || !this.losTo(s.x, s.y, q)) continue;
        const pull = this.unmovable(q) || this.serene(q) ? 0 : Math.max(0, Math.min(k.clawPull, Math.hypot(q.x - s.x, q.y - s.y) - k.clawStop));
        got.push(r1(q.x), r1(q.y));
        this.damage(q, p, k.clawDamage, { kind: 'skill', w: n.w, dir: Math.atan2(s.y - q.y, s.x - q.x), kb: pull * CFG.KNOCKBACK_DECAY, stun: 0, x: q.x, y: q.y, nocrit: true, notoy: true });
      }
      if (got.length) this.events.push(['ycl', s.x, s.y, got]);
      if (!p.alive || this.nights.indexOf(n) < 0) return;
    }
  };
  P.endNight = function (n, why) {
    this.nights = this.nights.filter(x => x !== n);
    const p = this.byId.get(n.o);
    this.events.push(['ynt', why, n.o, p ? r1(p.x) : 0, p ? r1(p.y) : 0, 0]);
  };

  // ------------------------------------------------------------------ 送給畫面的
  // sight = 這個人看得到多遠（0 = 沒有限制）：驚魂夜裡太遠的煙囪和盒子也不送
  P.yuleSnap = function (p, msg, sight, now) {
    const see = (o) => !sight || !p.alive || this.near(p, o.x, o.y, sight);
    if (this.stacks.length) { const l = this.stacks.filter(s => s.o === p.id || see(s)).map(s => [s.id, s.x, s.y, s.o, r2(s.hp / s.max)]); if (l.length) msg.yc = l; }
    if (this.boxes.length) {
      const g = [], x = [], t = [];
      for (const b of this.boxes) {
        const mine = b.o === p.id && b.osid === p.sid;
        if (!mine && !see(b)) continue;
        if (b.victim) x.push([b.id, b.x, b.y, r2(now - b.t0), r2(b.hp / b.k.hp)]); else g.push([b.id, b.x, b.y]);
        if (b.trap && !b.victim && (mine || this.allyOwner(b.o, b.osid, p))) t.push([b.id, now >= b.armAt ? 1 : 0]);
      }
      if (g.length && !this.heist) msg.yb = g;            // V0.22：偷禮物模式的盒子和要運送的禮物混在同一份清單 hg（server/heist.js）
      if (x.length) msg.yx = x;
      if (t.length) msg.me.yt = t;
    }
    if (this.nights.length) msg.yn = this.nights.map(n => [n.o, Math.max(0, r2(n.until - now))]);
    const me = msg.me, left = (t) => Math.max(0, r2(t - now));
    if (p.chr.gifts) me.yu = [p.gf.length, p.unw ? left(p.unw.until) : 0];
    if (sight && this.nights.length) {
      let t = 0; for (const n of this.nights) if (n.o !== p.id && !this.allyOwner(n.o, n.osid, p)) t = Math.max(t, n.until - now);
      if (t > 0) me.yd = [r2(t), sight];
    }
    if (p.pan || p.sled || p.empt || p.tangle || p.ember || p.toy) {
      me.yl = [p.pan ? left(p.pan.until) : 0, p.sled ? left(p.sled.until) : 0, p.empt ? left(p.empt.until) : 0, p.tangle ? left(p.tangle) : 0, p.ember ? left(p.ember.until) : 0, p.toy]; if (p.pan && p.pan.moon) me.yl.push(1);      // V0.66.3：第 7 個 1 = 這個驚惶是月面騎士的強光給的（HUD 寫「恐慌」）
    }
    if (p.chr.aux && p.chr.aux.kind === 'flue' && me.vc !== undefined && this.nightOf(p)) me.vc = 0;      // 驚魂夜期間鑽煙囪沒有冷卻
  };
  // 這個事件要不要送給 p（room.js 的 evNear）；回傳 undefined = 不是這裡的事件
  P.yuleSees = function (p, e) {
    const R = CFG.EVENT_RANGE;
    switch (e[0]) {
      case 'ybl': { const q = this.byId.get(e[1]), h = q && q.chr.terror ? q.chr.terror.hear : R; return e[1] === p.id || this.near(p, e[2], e[3], h); }
      case 'ygs': { if (e[1] === p.id) return true; if (e[2] >= 2) return false; const q = this.byId.get(e[1]); return !!q && this.near(p, q.x, q.y, R); }
      case 'yfn': return e[1] === p.id;
      case 'ynt': return true;
    }
    // 其餘都以位置為準；驚魂夜裡太遠的不送（不然看封包就知道煙囪、盒子放在哪）
    const at = { ygf: 3, ybx: 2, ych: 3, ycx: 2, yp: 3, ymw: 3, yfl: 3, yfr: 1, ycl: 1 }[e[0]];
    if (at === undefined) return undefined;
    if (e[0] === 'ymw' ? e[2] === p.id : (at > 1 && e[0] !== 'yp' && e[0] !== 'ycx' && e[1] === p.id)) return true;
    const s = p.alive && this.nights.length ? this.sightOf(p) : 0;
    return this.near(p, e[at], e[at + 1], s || R);
  };

  // ------------------------------------------------------------------ 測試指令
  P.debugYule = function (p, d) {
    const now = this.time, code = (id) => GIFTS.findIndex(g => g.id === id) + 1;
    if (d.clear) { this.yuleClear(p); this.yuleSweep(p); }
    if (Array.isArray(d.gifts)) p.gf = d.gifts.map(id => { const c = code(id); return { bad: c > 0 && GIFTS[c - 1].bad, code: c }; });
    if (Number.isFinite(d.n)) { p.gf = []; for (let i = 0; i < d.n; i++) p.gf.push({ bad: !!d.bad, code: 0 }); }
    if (Number.isFinite(d.pan)) p.pan = d.pan > 0 ? { until: now + d.pan, by: 0, bysid: '', slow: 0.1, taken: 5, dealt: 5 } : null;
    if (Number.isFinite(d.toy)) p.toy = d.toy;
    if (d.cd) p.ccd.fill(0);
    const k = CHARS.get(p.chr.id).allSkills || [], of = (kind) => k.find(x => x && x.kind === kind);
    if (d.stack && of('chimney')) { const s = this.putStack(p, d.stack, of('chimney'), now); return { id: s.id }; }
    if (d.box) {
      const m = of('maw'), b = this.putBox(p, d.box.trap ? { trap: true, k: m, w: charW(1), armAt: now + (Number.isFinite(d.box.arm) ? d.box.arm : 0) } : { trap: false, gift: { bad: code(d.box.code) > 4, code: code(d.box.code) } }, now);
      if (Number.isFinite(d.box.x)) { b.x = d.box.x; b.y = d.box.y; }
      b.left = !!d.box.left;
      return { id: b.id };
    }
    if (Number.isFinite(d.night) && of('yulenight')) { this.nights = this.nights.filter(n => n.o !== p.id); this.nights.push({ o: p.id, osid: p.sid, k: of('yulenight'), w: charW(2), until: now + d.night }); this.events.push(['ynt', 1, p.id, r1(p.x), r1(p.y), d.night]); }
    return undefined;
  };
  P.debugYuleState = function (p) {
    const now = this.time, left = (o) => (o ? Math.max(0, o.until - now) : 0);
    return {
      yule: {
        gifts: p.gf.map(g => ({ bad: g.bad, code: g.code })), unw: left(p.unw), pan: left(p.pan), sled: left(p.sled), empty: left(p.empt), tangle: Math.max(0, p.tangle - now), toy: p.toy, ember: left(p.ember),
        gulp: p.air && p.air.gulp ? p.air.gulp : 0, flue: !!(p.air && p.air.flue), night: left(this.nightOf(p)), sight: this.sightOf(p),
        stacks: this.stacks.map(s => ({ id: s.id, o: s.o, x: s.x, y: s.y, hp: s.hp })),
        boxes: this.boxes.map(b => ({ id: b.id, o: b.o, x: b.x, y: b.y, trap: b.trap, victim: b.victim, hp: b.hp }))
      }
    };
  };
}

module.exports = { install, YULE_KINDS };
