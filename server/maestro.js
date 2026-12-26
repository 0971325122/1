'use strict';
/*
 * PIXEL ARENA V0.47、V0.48 - 角色「樂團指揮」用到的機制（伺服器權威，連線版和單機模式都用這一份）
 *
 * 只看「角色資料的欄位」和「技能的 kind」，不看角色 id；數字全部在 shared/characters.js、shared/weapons.js。這個檔案是 server/room.js 的延伸：
 * install(Room, 工具) 把下面的函式加到 Room.prototype 上，room.js 在固定的幾個地方呼叫它們（找「V0.47」就看得到每一個接點）。
 *
 * ── 玩家身上 ─────────────────────────────────────────────────
 *   p.pod   指揮台（aux 'podium'）{ ph 0 升起中 1 升好了, t0, x, y, hp, max, k }：替他承受所有傷害；台子在的時候 steadfast()，每一刻把 shared/status.js 的 BAD 全部清掉
 *   p.play  正在演奏 { kind, k, slot, t0, until, ping 下一次報位置的時間, clean 下一次清除負面狀態的時間（返始詠嘆調）, b 幾倍（完整演完的返始詠嘆調 1.5）, id }
 *   p.opus  演奏到哪裡（V0.48；指揮台被打碎、下台、死亡都留著，換場、換角色才重來）{ nx 輪到第幾首：1 ~ 3 = Q、E、C，4 = 從頭再奏，5 = 返始詠嘆調開放中；full 完整演完的有哪幾首（位元 0 ~ 2）；c0 急板什麼時候開始的 }
 *   p.vh    返始詠嘆調開放時按著 V：從什麼時候開始按的（放開 = 演奏，按滿 aux.hold 秒 = 下台）
 *   p.quiet 什麼時候開始沒有音樂
 *   p.dc    從頭再奏，舉棒中 { t0, until, k }
 *   p.past  最近幾秒的位置和生命 [{ t, x, y, hp }]（房間裡有指揮的時候才記；重生從頭記）、p.fellAt 什麼時候倒下、p.erased 被永久刪除
 *   p.sgF / p.sgE   這一刻罩在自己身上的我方、敵方樂章 { k, play, h 我方效果打幾折 }（每一刻 songTick 重算，沒有就是 null）
 *   p.lag   被音波打到，攻擊變慢 { until, by }（任何角色）      p.wry  急板結束後變慢 { until, by }
 *   p.hes   急板的前搖：按了技能，還沒放出去 { i 0 ~ 2 = Q/E/C、3 = V、4 = R, at }
 * ── 規則 ────────────────────────────────────────────────────
 *   順序（V0.48）：Q → E → C → R → V → 回到 Q，用過就鎖住，從頭再奏之後才全部重新開放。每首至少演奏 aux.minPlay 秒才能提早換下一首；從頭再奏要等急板開始 minPlay 秒之後。
 *           開始演奏的那一刻就算用掉，所以台子碎了、倒下、被隊友的樂章取代，之後都是接著下一首。演到最後（不是換下一首、不是中斷）才算「完整演完」。
 *   一隊只有一首：同隊的另一位指揮開始演奏，原本那一首就結束。敵我各一首可以同時。自由混戰有好幾個敵方指揮的時候，只算最新開始的那一首。
 *   敵方的樂章對「不受動搖」「站在指揮台上」「不會被控制的那幾秒」（steadfast）的人沒有作用。
 *   拍子：第幾秒是重拍寫在 shared/beats.js（從錄音量出來的，間隔不固定）。命中的時間以伺服器結算為準；畫面、音樂都照快照的時間走，所以玩家看到、聽到的拍子和看到的命中是同一個時間軸。
 *   持續傷害（流血、燃燒）、爆炸不算「在拍子上命中」。同一拍冷卻只減一次。
 *   從頭再奏：位置、生命照 back 秒前的紀錄；這段時間裡重生過的人回到重生的那一刻；擊殺、比分不退。站在自己指揮台上的隊友不受影響。
 *
 * ── 事件（都只給畫面用）──────────────────────────────────────
 *   ['opd', 指揮, 階段, x, y]     1 開始升起、2 升好了、3 自己下台、4 被打碎、5 升到一半取消、6 從頭再奏之後降下
 *   ['oms', 指揮, 第幾首, 幾秒, 1 = 強化的返始詠嘆調]     開始演奏（全場）。4 = 返始詠嘆調
 *   ['ome', 指揮, 第幾個樂章, 原因]                演奏結束（全場）：0 演完、1 換下一首、2 中斷、3 被隊友的樂章取代
 *   ['opg', 指揮, [[誰, x, y, 大招好了沒], …]]      中板的情報：全部敵人現在的位置（只送給我方）
 *   ['obt', 攻擊者, 受害者, x, y]                 在拍子上命中
 *   ['ohs', 誰, 幾秒]                           急板的前搖（那個人正要放技能）
 *   ['odc', 指揮, 1 舉棒 / 2 完成 / 3 中斷, x, y, [[誰, 從 x, y, 到 x, y, 1 = 復活], …]]
 *   ['ocl', 誰, x, y]                           返始詠嘆調清掉了他身上的負面狀態
 *   ['cs', 指揮, 0, 為什麼, 格, uid]              不能演奏（只送給本人）：0 還沒登台、1 還沒輪到這一首（或已經用過）、2 上一首還沒演滿 minPlay 秒、3 急板還沒用過、4 急板開始還不到 minPlay 秒
 * 快照：
 *   msg.pd  [[指揮, x, y, 0 升起中 / 1 升好了, 生命, 上限, 升起還剩幾秒, 第幾首（0 沒有）, 還剩幾秒, 演奏了幾秒, 1 = 強化的返始詠嘆調, 舉棒還剩幾秒, 輪到第幾首, 從頭再奏還要幾秒才能放], …]（最後兩個只有自己人收得到，敵人是 0、-1）
 *           升好的全場都收得到（小地圖、音樂）；升起中的只送給自己人和附近的人
 *   msg.vi  [[誰, 生命, 上限, 1 = 敵人], …]  慢板的情報      msg.lo  [[誰, x, y, 剩幾 %], …]  急板的情報
 *   me.sog   [我方第幾首, 還剩幾秒, 幾折（%）, 演奏了幾秒, 1 = 強化]    me.se  [敵方第幾個樂章, 還剩幾秒]    me.wy  [變慢還剩幾秒, %]    me.lg  攻速變慢還剩幾秒
 *   me.mp   [台子 -1 沒有 0 升起中 1 升好了, 生命, 上限, 輪到第幾首, 完整演完的位元, 還要幾秒才能換下一首（nx 是 4 的時候 = 從頭再奏還要等幾秒，不含冷卻）, 舉棒還剩幾秒, 建議（TIP）]     只有指揮自己
 *
 * 測試指令（PA_TEST_HOOKS）：maestro { up: 1 直接升好, hp: 台子的生命, song: 1 ~ 4 馬上演奏, left: 這一首還剩幾秒, el: 這一首演奏了幾秒, nx, full, cast: 1 從頭再奏馬上完成, lag: 幾秒, clear: 1 }
 */
const CFG = require('../shared/config.js');
const { WEAPONS, ACT } = require('../shared/weapons.js');
const CHARS = require('../shared/characters.js');
const STATUS = require('../shared/status.js');
const BEATS = require('../shared/beats.js');
const { PIECES, decide, worthIt } = require('./mind-songs.js');

const DT = CFG.DT;
const MAE_KINDS = { adagio: 1, moderato: 1, presto: 1 };
const PAST_EVERY = 6;                                    // 每幾個 tick 記一次位置和生命（0.2 秒）
const TIP = { NONE: 0, UP: 1, ADAGIO: 2, MODERATO: 3, PRESTO: 4, DACAPO: 5, DOWN: 6, ARIA: 7, HOLD: 8 };
const LOW_MAX = 12;                                      // 殘血的敵人最多報幾個（喪屍多的時候）

function install(Room, T) {
  const P = Room.prototype;
  const { EPS, r1, r2, uidOf, cdKey } = T;
  const isLead = (p) => !!p.chr.aux && p.chr.aux.kind === 'podium';
  const free = (p) => !!p.chr.resist && !!p.chr.resist.noSlow;      // 不會被緩速的人（歌利亞）：慢板、急板之後的變慢都沒有作用；攻速照樣變慢
  // 有隊友的模式（喪屍、Boss、兩隊對抗）；其他模式我方效果只給自己、數值打折
  P.hasTeams = function () { return !!this.coop || !!this.sides; };

  // ------------------------------------------------------------------ 身上的狀態
  P.maeInit = function (p) { Object.assign(p, { pod: null, play: null, opus: null, vh: null, quiet: -99, dc: null, past: null, fellAt: -99, erased: false, sgF: null, sgE: null, sgH: 0, lag: null, wry: null, hes: null, hesT: -1, btN: '', tip: 0, tipAt: 0 }); };
  P.maeSetup = function (p) { if (isLead(p)) this.anyMae = true; else { if (p.pod) this.endPod(p, this.time, 0); p.opus = null; } };
  const opusOf = (p) => p.opus || (p.opus = { nx: 1, full: 0, c0: -99 });
  P.maeClear = function (p) { if (p.pod) this.endPod(p, this.time, 0); p.play = null; p.vh = null; p.dc = null; p.lag = null; p.wry = null; p.hes = null; p.sgF = null; p.sgE = null; p.sgH = 0; };
  P.maeSpawn = function (p) { this.maeClear(p); p.past = null; p.erased = false; };
  P.maeDeath = function (v, o) { this.maeClear(v); v.fellAt = this.time; v.erased = !!(o && o.erase); };
  P.maeSweep = function () { for (const p of this.players.values()) { p.pod = null; p.play = null; p.opus = null; p.vh = null; p.quiet = -99; p.dc = null; p.hes = null; p.sgF = null; p.sgE = null; p.past = null; p.lag = null; p.wry = null; } this.songOn = false; };

  // ------------------------------------------------------------------ 指揮台
  // V：升起／下台（room.js 的 tryAux）。返始詠嘆調開放時：短按演奏、按住下台（tickHold）。回傳 true = 這一下處理掉了
  P.tryPodium = function (p, now, stunned) {
    const k = p.chr.aux;
    if (p.pod) {
      p.vPressT = -1;
      if (p.dc) return true;                             // 舉棒中不能下台
      if (p.play && p.play.kind === 'aria' && now - p.play.t0 < 1) return true;      // 剛開始返始詠嘆調：手快多按的那一下不算
      if (p.pod.ph && opusOf(p).nx === 5 && this.mode.skills !== false) p.vh = now; else this.endPod(p, now, p.pod.ph ? 3 : 5);
      return true;
    }
    if (stunned || now < p.ccd[k.cdUid] || now < p.lockUntil || p.swing || this.busy(p) || p.grabbedBy || p.bn || p.od) return false;
    p.vPressT = -1;
    if (p.invulnUntil > now) p.invulnUntil = now;
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    p.pod = { ph: 0, t0: now, x: p.x, y: p.y, hp: k.baseHp, max: k.hp, k };
    p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false; p.blocking = false;
    this.events.push(['opd', p.id, 1, r1(p.x), r1(p.y)]);
    return true;
  };
  // 按著 V：放開 = 演奏返始詠嘆調；按滿 = 下台
  P.tickHold = function (p, now) {
    if (!p.pod || p.dc || opusOf(p).nx !== 5) { p.vh = null; return; }
    if (now - p.vh >= p.pod.k.hold - EPS) { p.vh = null; this.endPod(p, now, 3); return; }
    if (p.bits & CFG.IN.CSKILL) return;
    p.vh = null; this.beginPlay(p, p.chr.aux.aria, -1, now);
  };
  // why：0 不出聲（倒下、換角色）、3 自己下台、4 被打碎、5 升到一半取消
  P.endPod = function (p, now, why) {
    const d = p.pod, k = d && d.k;
    if (!d) return;
    if (p.dc) { p.dc = null; this.events.push(['odc', p.id, 3, r1(d.x), r1(d.y), []]); }
    if (p.play) this.endPlay(p, now, 2);
    p.vh = null; p.pod = null;
    const u = p.chr.aux && p.chr.aux.kind === 'podium' ? p.chr.aux.cdUid : k.cdUid;
    p.ccd[u] = Math.max(p.ccd[u] || 0, now + (why === 4 ? k.broken : k.cooldown));
    if (why === 4) p.stunUntil = Math.max(p.stunUntil, now + k.stun);
    if (why) this.events.push(['opd', p.id, why, r1(d.x), r1(d.y)]);
  };
  // damage()：台子替他承受。回傳承受了多少（= 全部；打穿的那一下多出來的也不會傷到他）
  P.podTake = function (v, dmg, now) {
    const d = v.pod; d.hp -= dmg;
    if (d.hp <= 0) this.endPod(v, now, 4);
    return dmg;
  };
  // kill()：處決、永久刪除這些不經過 damage() 的，也由台子擋下（台子直接碎掉）。回傳 true = 他沒事
  P.podSave = function (v) { if (!v.pod) return false; v.hp = Math.max(1, v.hp); this.endPod(v, this.time, 4); return true; };

  // ------------------------------------------------------------------ 演奏
  P.startMovement = function (p, slot, k, now, ev) {
    if (!p.pod || !p.pod.ph || p.dc) { ev(0, 0); return true; }      // 還沒升到最高：不發動
    const o = opusOf(p); if (o.nx !== k.piece && !(k.piece === 1 && o.nx === 5)) { ev(0, 1); return true; }      // 還沒輪到、或已經用過了。返始詠嘆調開放時直接演慢板 = 放棄它
    if (p.play && now - p.play.t0 < p.pod.k.minPlay - EPS) { ev(0, 2); return true; }
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.beginPlay(p, k, slot, now);
    return true;
  };
  P.beginPlay = function (p, k, slot, now) {
    const n = k.piece, o = opusOf(p);
    for (const q of this.players.values()) if (q.play) { if (q === p) this.endPlay(q, now, 1); else if (this.ally(p, q)) { this.endPlay(q, now, 3); } }
    if (n === 1) o.full = 0;                             // 新的一輪
    const b = n === 4 && o.full === 7 ? k.boost : 1;     // 前三首都完整演完：返始詠嘆調強一半
    o.nx = n === 4 ? 1 : n + 1; if (n === 3) o.c0 = now;
    this.playN = (this.playN || 0) % 60000 + 1;
    p.play = { id: this.playN, kind: k.kind, k, slot, t0: now, until: now + k.duration, b, ping: now, clean: now };
    this.songOn = true;
    this.events.push(['oms', p.id, n, r2(k.duration), b > 1 ? 1 : 0]);
  };
  // why：0 演完、1 換下一首、2 中斷、3 被隊友的樂章取代
  P.endPlay = function (p, now, why) {
    const s = p.play; if (!s) return;
    p.play = null; p.quiet = now;
    if (why === 0 && s.k.piece < 4) opusOf(p).full |= 1 << (s.k.piece - 1);
    if (s.kind === 'presto' && s.k.weary > 0) {
      const h = this.hasTeams() ? 1 : p.chr.aux ? p.chr.aux.solo : 1;
      for (const q of this.players.values()) if (q.alive && !q.gone && !free(q) && (q === p || this.ally(p, q))) q.wry = { until: now + s.k.wearyTime, by: s.k.weary * h };
    }
    this.events.push(['ome', p.id, s.k.piece, why]);
  };
  // 大招好了沒：有終結技的看終結技，其他的看 C 那一格；兩個都沒有的，看冷卻 40 秒以上的那一招（歌利亞的勇士）
  P.bigReady = function (q, now) {
    if (this.mode.skills === false) return false;
    const c = q.chr;
    if (c.ult) return CHARS.ultUnlocked(c, q.bf ? q.bf.mask : 0) && now >= q.ccd[c.ult.cdUid];
    const cs = this.cOf(q), id = this.kOf(q)[2], n = cs[2] || id ? 2 : cs.findIndex(s => s && s.cooldown >= 40), k = cs[n];
    return id ? now >= q.cd[id] : !!k && now >= q.ccd[cdKey(k, n)] && !(c.pact && !this.pactOpen(q)) && !(k.kind === 'gnaw' && q.hl < k.level);
  };
  const shown = (room, p, q) => (q.wr && !room.ally(p, q) ? q.wr.alias : q.id);      // 偽裝中的敵人：送化名（server/skinwalker.js 的規矩）

  // ------------------------------------------------------------------ 每個 tick 最前面（room.js 的 step，排在福爾圖娜的線後面）
  P.maeTick = function (now) {
    if (!this.anyMae && !this.songOn) return;
    const plays = [];
    for (const p of this.players.values()) {
      if (p.lag && now >= p.lag.until - EPS) p.lag = null;
      if (p.wry && now >= p.wry.until - EPS) p.wry = null;
      if (p.pod) this.tickPod(p, now);
      if (p.vh !== null) this.tickHold(p, now);
      if (p.play) { if (now >= p.play.until - EPS) this.endPlay(p, now, 0); else plays.push(p); }
      if (this.tick % PAST_EVERY === 0 && p.alive && !p.gone && !p.zb) this.notePast(p, now);
      if (p.sgF || p.sgE) { p.sgF = null; p.sgE = null; }
    }
    if (!plays.length) { this.songOn = false; return; }
    this.songOn = true;
    const teams = this.hasTeams();
    for (const q of this.players.values()) {
      if (!q.alive || q.gone) continue;
      let f = null, e = null;
      for (const c of plays) {
        if (q === c || this.ally(q, c)) { if (!f || c.play.t0 > f.play.t0) f = c; } else if (!e || c.play.t0 > e.play.t0) e = c;
      }
      if (f) q.sgF = { k: f.play.k, play: f.play, h: (teams ? 1 : f.chr.aux.solo) * f.play.b };
      if (e && !this.steadfast(q)) q.sgE = { k: e.play.k, play: e.play, h: 1 };
      if (q.sgF && q.sgF.k.heal > 0) {
        q.sgH += q.sgF.k.heal * q.sgF.h * DT;
        if (q.sgH >= 1 - EPS) { q.sgH -= 1; if (this.canHeal(q)) this.heal(q, 1); }
      }
      if (q.sgE && q.sgE.k.kind === 'presto') this.hurry(q, -q.sgE.k.drag * DT, now);      // 冷卻恢復變慢
    }
    for (const c of plays) if (c.play.kind === 'aria' && now >= c.play.clean - EPS) {      // 返始詠嘆調：清除全隊的負面狀態
      c.play.clean += c.play.k.every;
      for (const q of this.players.values()) if (q.alive && !q.gone && (q === c || this.ally(c, q)) && this.cleanse(q, now) > 0) this.events.push(['ocl', q.id, Math.round(q.x), Math.round(q.y)]);
    }
    for (const c of plays) if (c.play.kind === 'moderato' && now >= c.play.ping - EPS) { c.play.ping += c.play.k.ping; this.report(c, now); }
  };
  P.report = function (c, now) {
    const l = [];
    for (const q of this.players.values()) if (q !== c && q.alive && !q.gone && q.zb !== 2 && !this.ally(c, q)) l.push([shown(this, c, q), Math.round(q.x), Math.round(q.y), !q.wr && (!q.zb || q.bo) && this.bigReady(q, now) ? 1 : 0]);
    this.events.push(['opg', c.id, l]);
  };
  P.tickPod = function (p, now) {
    const d = p.pod, k = d.k;
    for (const s of STATUS.BAD) this.wipeBad(p, s, now);
    if (!d.ph) {
      d.hp = Math.min(d.max, d.hp + (k.hp - k.baseHp) / k.rise * DT);
      if (now >= d.t0 + k.rise - EPS) { d.ph = 1; p.quiet = now; this.events.push(['opd', p.id, 2, r1(d.x), r1(d.y)]); }
    }
    if (p.dc && now >= p.dc.until - EPS) this.finishDacapo(p, now);
  };
  // 所有位移都算完之後：站在台上的人不會被移走，這一刻新中的負面狀態清掉
  P.maeAfter = function (now) {
    if (!this.anyMae) return;
    for (const p of this.players.values()) if (p.pod && p.alive) {
      p.x = p.pod.x; p.y = p.pod.y; p.kvx = 0; p.kvy = 0; p.moving = false; p.sprinting = false;
      for (const s of STATUS.BAD) this.wipeBad(p, s, now);
    }
  };

  // ------------------------------------------------------------------ 樂章的效果
  P.songHaste = function (p) {
    let m = 1; const f = p.sgF, e = p.sgE;
    if (f && f.k.haste) m *= 1 + f.k.haste * f.h;
    if (e && e.k.kind === 'adagio') m *= 1 - e.k.lag;
    if (p.lag && this.time < p.lag.until) m *= 1 - p.lag.by;
    return m;
  };
  P.songMove = function (p) { const f = p.sgF; return (f && f.k.move ? 1 + f.k.move * f.h : 1) * (p.wry && this.time < p.wry.until ? 1 - p.wry.by : 1); };
  P.songSlow = function (p) { const e = p.sgE; return e && e.k.kind === 'adagio' && !free(p) ? 1 - e.k.slow : 1; };
  P.songTaken = function (v) { const f = v.sgF; return f && f.k.taken ? 1 - f.k.taken * f.h : 1; };
  P.songDealt = function (a) { const f = a.sgF; return f && f.k.dealt ? 1 + f.k.dealt * f.h : 1; };
  // 這一刻離拍子近不近：回傳第幾拍，-1 = 不在拍子上
  P.beatAt = function (a, now, o) {
    const f = a.sgF; if (!f || f.k.kind !== 'moderato' || (o && (o.nocombo || o.pure || o.kind === 'explosion'))) return -1;
    const t = now - f.play.t0; return Math.abs(BEATS.off(t)) <= f.k.window + EPS ? BEATS.nearest(t) : -1;
  };
  P.beatHit = function (a, v, n, now) {                  // 真的打到了：這一拍的冷卻縮短（一拍一次）
    const f = a.sgF, key = f.play.id + ':' + n; this.events.push(['obt', a.id, v.id, Math.round(v.x), Math.round(v.y)]);
    if (a.btN === key) return; a.btN = key; this.hurry(a, f.k.cut * f.h, now);
  };
  // 音波打到人（room.js 的 updateBullets → damage 之後）
  P.waveHit = function (v, w, now) { if (!v.alive || v.vow || this.steadfast(v)) return; v.lag = { until: now + w.wave.time, by: w.wave.lag }; };

  /*
   * 敵方的急板：按下 Q / E / C / V / R 之後，過 delay 秒才真的按下去（updateSkills 的最前面叫它）。只管「剛按下、而且現在放得出來」的那一下。
   */
  P.hesitate = function (p, now) {
    const h = p.hes;
    if (h && now >= h.at - EPS) {
      p.hes = null; p.hesT = now;
      if (h.i < 3) p.kPressT[h.i] = now; else if (h.i === 3) p.vPressT = now; else p.rPressT = now;
    }
    const e = p.sgE; if (!e || e.k.kind !== 'presto' || !(e.k.delay > 0)) return;
    const fresh = (t) => t >= 0 && t !== p.hesT, cs = this.cOf(p), ks = this.kOf(p), put = (i) => { if (!p.hes) { p.hes = { i, at: now + e.k.delay }; this.events.push(['ohs', p.id, r2(e.k.delay)]); } };
    for (let i = 0; i < 3; i++) if (fresh(p.kPressT[i])) {
      const ok = ks[i] ? now >= p.cd[ks[i]] : !!cs[i] && now >= p.ccd[cdKey(cs[i], i)]; if (!ok) continue;
      p.kPressT[i] = -1; put(i);
    }
    const a = p.chr.aux, u = p.chr.ult;
    if (fresh(p.vPressT) && a && a.kind !== 'flue' && !p.pod && now >= p.ccd[a.cdUid]) { p.vPressT = -1; put(3); }
    if (fresh(p.rPressT) && u && now >= p.ccd[u.cdUid]) { p.rPressT = -1; put(4); }
  };

  // ------------------------------------------------------------------ 從頭再奏（R）
  P.notePast = function (p, now) {
    const l = p.past || (p.past = []); l.push({ t: now, x: p.x, y: p.y, hp: p.hp, d: p.pod && p.pod.ph ? p.pod.hp : 0 });
    while (l.length > 2 && l[1].t < now - 21) l.shift();
  };
  // back 秒前的紀錄；那時候還沒重生（還沒進場）就用最早的一筆
  P.pastOf = function (q, back, now) {
    const l = q.past; if (!l || !l.length) return null; let b = l[0]; for (const e of l) { if (e.t > now - back + EPS) break; b = e; } return b;
  };
  // 倒下的隊友救不救得回來
  P.savable = function (q, back, now) { return !q.alive && !q.gone && !q.zb && !q.erased && now - q.fellAt <= back + EPS && !!q.past && q.past.length > 0; };
  P.startDacapo = function (p, k, now, ev) {
    if (!p.pod || !p.pod.ph || p.dc) { ev(0, 0); return; }
    const o = opusOf(p); if (o.nx !== 4) { ev(0, 3); return; } if (now - o.c0 < p.pod.k.minPlay - EPS) { ev(0, 4); return; }
    p.dc = { t0: now, until: now + k.cast, k }; p.lockUntil = Math.max(p.lockUntil, now + k.cast);      // 舉棒的時候不能普攻
    p.acc.wu.charskill = (p.acc.wu.charskill || 0) + 1;
    this.events.push(['odc', p.id, 1, r1(p.x), r1(p.y), []]);
  };
  P.finishDacapo = function (p, now) {
    const k = p.dc.k, x0 = p.x, y0 = p.y, list = []; p.dc = null;
    p.ccd[k.cdUid] = now + k.cooldown;
    if (p.play) this.endPlay(p, now, 1);                   // 急板還沒演完：沒演完的部分放棄
    if (this.hasTeams()) { for (const q of [...this.players.values()]) if (q !== p && !q.zb && !q.gone && this.ally(p, q)) this.rewind(q, k, now, list); }
    else {                                                 // 沒有隊友的模式：自己的生命、指揮台各補回 back 秒內失去的一半
      const e = this.pastOf(p, k.back, now), h = p.chr.aux.solo, d = p.pod;
      if (e) { p.hp = Math.round(p.hp + Math.max(0, Math.min(p.maxHp, e.hp) - p.hp) * h); d.hp = Math.min(d.max, d.hp + Math.max(0, e.d - d.hp) * h); }
      list.push([p.id, Math.round(x0), Math.round(y0), Math.round(x0), Math.round(y0), 0]);
    }
    opusOf(p).nx = 5;                                      // 指揮台留著；三首全部重新開放，返始詠嘆調可以用一次
    this.events.push(['odc', p.id, 2, r1(x0), r1(y0), list]);
  };
  // 一個人回到 back 秒前
  P.rewind = function (q, k, now, list) {
    const e = this.pastOf(q, k.back, now), R = this.walkR(q); if (!e || q.pod) return;
    const at = !q.eq.phase && this.map.circleBlocked(e.x, e.y, R) ? this.freeSpot(e.x, e.y, R) : { x: e.x, y: e.y }, x0 = q.x, y0 = q.y;
    if (!q.alive) {
      if (!this.savable(q, k.back, now)) return;
      if (this.boss && Number.isFinite(q.respawnAt)) this.boss.revives++;      // 倒下的時候用掉的那一次復活還回來
      this.corpses = this.corpses.filter(c => c.id !== q.id || c.t < q.fellAt - 0.1);      // 屍體跟著回來了
      this.spawn(q, at); q.hp = Math.max(1, Math.round(q.maxHp * k.revive));
      list.push([q.id, Math.round(x0), Math.round(y0), Math.round(q.x), Math.round(q.y), 1]);
      return;
    }
    const g = q.gol; q.gol = null; this.releaseAll(q); q.gol = g; q.swing = null;      // 勇士歌利亞留著（releaseAll 會讓它提早結束、進冷卻）
    q.kvx = 0; q.kvy = 0;
    if (this.heist) this.heist.spill(q, 1);                // 瞬間移動：禮物留在原地
    q.x = at.x; q.y = at.y; q.hFrom = this.tick;
    q.hp = Math.max(1, Math.min(q.maxHp, e.hp));
    q.past = null; this.notePast(q, now);
    list.push([q.id, Math.round(x0), Math.round(y0), Math.round(q.x), Math.round(q.y), 0]);
  };

  // ------------------------------------------------------------------ 給真人的建議
  // 場上的情況：我方佔多少、放得出哪幾首、從頭再奏救得到幾個人（電腦的指揮也用，server/batonbot.js）
  P.bandView = function (p, now) {
    let us = 0, them = 0, mates = 0, dead = 0, regain = 0, soon = false, lose = 0, hurt = 0, window = 9, foe = 1e9, calm = true, up = 0;
    const k = p.chr.ult, back = k ? k.back : 8;
    for (const q of this.players.values()) {
      if (q.gone || q.zb === 2) continue;
      const mine = q === p || this.ally(p, q), w = q.bo ? 1.5 : q.zb ? 0.25 : 1;
      if (mine) {
        if (q !== p && !q.zb) {
          mates++; if (q.alive) up++;
          if (this.savable(q, back, now)) { dead++; regain += k ? k.revive : 0; window = Math.min(window, back - (now - q.fellAt)); }
          else if (q.alive) { const e = this.pastOf(q, back, now); if (e) { regain += Math.max(0, e.hp - q.hp) / q.maxHp; lose += Math.max(0, q.hp - e.hp) / q.maxHp; } hurt += 1 - q.hp / q.maxHp; if (q.hp < q.maxHp * 0.25 && now - q.hurtT < 1.5) soon = true; }
        }
        if (q.alive && q !== p) { us += 0.35 + 0.65 * q.hp / q.maxHp; if (now - q.hurtT < 2 || now - q.hitT < 2) calm = false; }
      } else if (q.alive) { them += w * (0.35 + 0.65 * q.hp / q.maxHp); foe = Math.min(foe, Math.hypot(q.x - p.x, q.y - p.y)); }
    }
    if (!this.hasTeams()) us = 0.35 + 0.65 * p.hp / p.maxHp;
    const s = p.play, o = opusOf(p), min = p.chr.aux.minPlay;
    return { adv: us + them > 0 ? us / (us + them) : 0.5, nx: o.nx, cur: s ? s.k.piece : 0, sw: !!s && now - s.t0 >= min, rIn: k ? Math.max(0, p.ccd[k.cdUid] - now, o.nx === 4 ? o.c0 + min - now : o.nx < 4 ? 99 : 0) : 99, idle: s ? 0 : now - p.quiet,
      calm: calm && foe > 260, mates, up, dead, regain, lose, hurt: up ? hurt / up : 0, soon, window: window - (k ? k.cast : 0), foe, turn: false,
      podium: now >= p.ccd[p.chr.aux.cdUid] };
  };
  P.tipOf = function (p, now) {
    if (this.mode.skills === false || !p.alive || p.dc) return TIP.NONE;
    const v = this.bandView(p, now), d = p.pod;
    if (!d) return v.podium && v.foe > 200 ? TIP.UP : TIP.NONE;
    if (d.hp < d.max * 0.18 && v.foe < 220) return TIP.DOWN;
    if (!d.ph) return TIP.NONE;
    const c = decide(v); return c ? TIP[c.toUpperCase()] : TIP.NONE;
  };

  // ------------------------------------------------------------------ 快照、事件過濾、測試指令
  P.maeAct = function (p) { return !p.pod ? 0 : p.dc ? ACT.DACAPO : (p.pod.ph ? ACT.PODIUM : ACT.RISE); };
  P.maeSnap = function (p, msg, now) {
    const me = msg.me; let l = null;
    if (this.anyMae) for (const c of this.players.values()) {
      const d = c.pod; if (!d || c.gone || !c.alive) continue;
      if (!d.ph && c !== p && !this.ally(c, p) && !this.near(p, d.x, d.y, CFG.EVENT_RANGE)) continue;
      const s = c.play; (l || (l = [])).push([c.id, r1(d.x), r1(d.y), d.ph, Math.max(1, Math.round(d.hp)), d.max, d.ph ? 0 : r2(Math.max(0, d.t0 + d.k.rise - now)), s ? s.k.piece : 0, s ? r2(Math.max(0, s.until - now)) : 0, s ? r2(now - s.t0) : 0, s && s.b > 1 ? 1 : 0, c.dc ? r2(Math.max(0, c.dc.until - now)) : 0].concat(c === p || this.ally(c, p) ? [opusOf(c).nx, r2(this.capoIn(c, now))] : [0, -1]));
    }
    if (l) msg.pd = l;
    const f = p.sgF, e = p.sgE;
    if (f && now < f.play.until) {
      me.sog = [f.k.piece, r2(f.play.until - now), Math.round(f.h / f.play.b * 100), r2(now - f.play.t0), f.play.b > 1 ? 1 : 0];
      if (f.k.kind === 'adagio') { msg.vi = []; for (const q of this.players.values()) if (q.alive && !q.gone && (!q.zb || q.bo)) { const foe = q !== p && !this.ally(p, q); if (q.wr && foe) { const r = this.skinRow(q, [q.id, 0, 0, 0, q.hp, 0, 0]); msg.vi.push([r[0], r[4], q.wr.skin.maxHp, 1]); } else msg.vi.push([q.id, q.hp, q.maxHp, foe ? 1 : 0]); } }
      if (f.k.kind === 'presto') { const low = []; for (const q of this.players.values()) if (q !== p && q.alive && !q.gone && q.zb !== 2 && q.hp < q.maxHp * f.k.low && !this.ally(p, q)) low.push([shown(this, p, q), Math.round(q.x), Math.round(q.y), Math.max(1, Math.round(q.hp / q.maxHp * 100)), Math.hypot(q.x - p.x, q.y - p.y)]); if (low.length) { if (low.length > LOW_MAX) low.sort((a, b) => a[4] - b[4]); msg.lo = low.slice(0, LOW_MAX).map(r => r.slice(0, 4)); } }
    }
    if (e && now < e.play.until) me.se = [e.k.piece, r2(e.play.until - now)];
    if (p.wry && now < p.wry.until) me.wy = [r2(p.wry.until - now), Math.round(p.wry.by * 100)];
    if (p.lag && now < p.lag.until) me.lg = r2(p.lag.until - now);
    if (isLead(p) && this.mode.skills !== false) {
      if (!p.bot && now >= p.tipAt) { p.tipAt = now + 0.4; p.tip = this.tipOf(p, now); }
      const d = p.pod, o = opusOf(p), m = p.chr.aux.minPlay; me.mp = [d ? d.ph : -1, d ? Math.max(1, Math.round(d.hp)) : 0, p.chr.aux.hp, o.nx, o.full, r2(Math.max(0, p.play && o.nx < 4 ? p.play.t0 + m - now : o.nx === 4 ? o.c0 + m - now : 0)), p.dc ? r2(Math.max(0, p.dc.until - now)) : 0, p.tip];
    }
  };
  // 從頭再奏還要幾秒才能放（冷卻、還沒輪到都算進去；照每首都演完估）
  P.capoIn = function (p, now) {
    const o = opusOf(p), k = p.chr.ult, cs = p.chr.skills; if (!k) return 999; let t = 0;
    if (o.nx === 4) t = o.c0 + p.chr.aux.minPlay - now; else { if (p.play) t = p.play.until - now; for (let i = o.nx === 5 ? 1 : o.nx; i < 3; i++) t += cs[i - 1].duration; t += p.chr.aux.minPlay; }
    return Math.max(0, t, p.ccd[k.cdUid] - now);
  };
  P.maeSees = function (p, e) {
    switch (e[0]) {
      case 'oms': case 'ome': case 'odc': return true;
      case 'opg': { const c = this.byId.get(e[1]); return !!c && (c === p || this.ally(p, c)); }
      case 'opd': { const c = this.byId.get(e[1]); return e[1] === p.id || !c || this.ally(p, c) || (e[2] !== 1 && e[2] !== 5) || this.near(p, e[3], e[4], CFG.EVENT_RANGE); }      // 升起中的位置只有附近的敵人看得到
      default: return undefined;
    }
  };
  P.debugMaestro = function (p, d) {
    const now = this.time;
    if (d.clear) { this.maeClear(p); p.opus = null; p.ccd = this.zeroCcd(p); p.stunUntil = 0; }
    if (d.up && isLead(p)) { if (!p.pod) p.pod = { ph: 1, t0: now, x: p.x, y: p.y, hp: p.chr.aux.hp, max: p.chr.aux.hp, k: p.chr.aux }; p.pod.ph = 1; p.pod.hp = p.pod.max; this.anyMae = true; }
    if (Number.isFinite(d.hp) && p.pod) p.pod.hp = d.hp;
    if (d.song && p.pod) { const k = d.song === 4 ? p.chr.aux.aria : p.chr.skills[d.song - 1]; this.beginPlay(p, k, d.song === 4 ? -1 : d.song - 1, now); }
    if (Number.isFinite(d.el) && p.play) { p.play.until += now - d.el - p.play.t0; if (p.opus.nx === 4) p.opus.c0 = now - d.el; p.play.t0 = now - d.el; }
    if (Number.isFinite(d.left) && p.play) p.play.until = now + d.left;
    if (Number.isFinite(d.nx)) opusOf(p).nx = d.nx;
    if (Number.isFinite(d.full)) opusOf(p).full = d.full;
    if (d.cast && p.pod) { p.dc = { t0: now, until: now, k: p.chr.ult }; }
    if (Number.isFinite(d.lag)) p.lag = d.lag > 0 ? { until: now + d.lag, by: 0.1 } : null;
  };
  P.debugMaestroState = function (p) {
    const now = this.time, s = (o) => (o ? { piece: o.k.piece, h: o.h } : null);
    return {
      pod: p.pod ? { ph: p.pod.ph, hp: p.pod.hp, max: p.pod.max, x: p.pod.x, y: p.pod.y } : null, play: p.play ? { piece: p.play.k.piece, left: p.play.until - now, t: now - p.play.t0, b: p.play.b } : null,
      nx: p.opus ? p.opus.nx : 0, full: p.opus ? p.opus.full : 0, dc: p.dc ? p.dc.until - now : 0, sgF: s(p.sgF), sgE: s(p.sgE), lag: p.lag ? p.lag.until - now : 0, wry: p.wry ? { left: p.wry.until - now, by: p.wry.by } : null, hes: p.hes ? p.hes.at - now : 0
    };
  };

  // ------------------------------------------------------------------ 包在別人的函式外面
  const steadfast = P.steadfast, lureMove = P.lureMove, slowOf = P.slowOf, attackCd = P.attackCd, hitROf = P.hitROf, sightOf = P.sightOf, sealable = P.sealable;
  P.steadfast = function (p) { return !!p.pod || steadfast.call(this, p); };
  P.lureMove = function (p) { return lureMove.call(this, p) * (p.pod ? 0 : p.sgF || p.wry ? this.songMove(p) : 1); };
  P.slowOf = function (p) { const s = slowOf.call(this, p) * (p.sgE ? this.songSlow(p) : 1); return p.bo && this.boss ? Math.max(1 - this.boss.cfg.slowMax, s) : s; };
  P.attackCd = function (p, w) { const cd = attackCd.call(this, p, w); return p.sgF || p.sgE || p.lag ? cd / this.songHaste(p) : cd; };
  P.hitROf = function (q) { return q.pod ? Math.max(q.pod.k.hitR, hitROf.call(this, q)) : hitROf.call(this, q); };
  P.sightOf = function (p) { return p.pod ? 0 : sightOf.call(this, p); };
  P.sealable = function (q, now) { return q.pod ? [] : sealable.call(this, q, now); };
}

module.exports = { install, MAE_KINDS, PIECES, TIP, decide, worthIt };
