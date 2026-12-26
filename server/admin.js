'use strict';
/*
 * PIXEL ARENA V0.36.2 - 管理員指令（神父的擁有者專屬被動：控制台、管理員參考書）
 *
 * 一行字進來 → 這裡檢查 → 執行。安全的規矩（使用者規格「安全，先做這個」）都在 adminRun()：
 *   1. 這條連線是不是管理員：ctx.admin 必須是 true。線上由 server/index.js 在通過 PA_ADMIN_CODE 之後才給；單機版由 server/local.js 看網址有沒有 &test。
 *      這個檔案不知道代碼是什麼，也不經手——代碼只在主機的環境變數裡（比對在 server/admin-gate.js）。
 *   2. 是不是正在使用神父：角色資料要有 admin 欄位（shared/characters.js；Boss 版、npc、衍生的角色 build() 時就拿掉了），
 *      而且這個人不是 Boss（p.bo）、不是喪屍或召喚物（p.zb）、不是電腦（p.bot）。**每一條指令都重新檢查**，不記住上一次的結果。
 *   3. 指令在不在清單上、參數的型別和範圍：shared/admin.js 的 parse()。清單以外的字一律拒絕；
 *      沒有 eval、沒有 new Function、不依名字呼叫任意函式——下面的 RUN 是寫死的一張表，一個 id 對一個函式。
 *   4. 會影響其他真人的指令：第一次送出只回「再按一次 Enter 確認」，10 秒內送出一模一樣的才執行。
 *   5. 影響對戰的指令一執行，這一場就是「測試場」：room.testMatch，所有人不計戰績和排行榜（room.js 的 flushStats、endMatch 看這個）。
 *   6. 每一次（執行、拒絕都算）都記一筆：誰、什麼時候、哪個房間、什麼指令、結果。留在 room.adm.log（最近 200 筆），並交給 hooks.onAdmin（server/index.js 寫進主機的紀錄）。
 *      認不得的字不抄進紀錄——有人把代碼誤打進控制台的話，不會因此留在紀錄裡。
 *
 * 線上不需要、也不要打開 PA_TEST_HOOKS：這裡沿用 room.debug() 現成的幾個測試指令（tp、hp、cd0、char、wave、boss），
 * 是由 viaDebug() 在伺服器自己組好參數、只在那一次呼叫之內放行，玩家送不進任何 debug 的參數。
 *
 * 安裝：server/room.js 最後面 Admin.install(Room)。room.js 裡有 V0.36.2 標記的幾行是接點：
 *   step() 開頭 adminTick()、後段 adminAfter()；startMatch() 開頭 adminRound()；nextRound() 選地圖、flushStats() / endMatch() 的測試場、broadcast() 的 tm；kill() 的無敵。
 */
const CHARS = require('../shared/characters.js');
const MAPS = require('../shared/maps.js');
const ADMIN = require('../shared/admin.js');
const { Loadout } = require('../shared/weapons.js');
const Bots = require('./bots.js');
const Levels = require('./botlevels.js');

const LOG_MAX = 200;            // 房間裡留最近幾筆
const CONFIRM_S = 10;           // 「再按一次 Enter」幾秒內有效
const BOT_ROOM_MAX = 12;        // 一個房間最多幾個用指令放的電腦
const STATE = { WAITING: 0, PLAYING: 1, ENDED: 2 };

const charName = (id) => { const c = CHARS.has(id) ? CHARS.get(id) : null; return c ? c.name : id; };
const isHuman = (q) => !!q && !q.bot && !q.zb && !q.bo && !q.fill;
const label = (q) => '#' + q.id + ' ' + q.name;

// 可以換成哪些角色（玩家選得到的，含測試用角色；npc 不行）、電腦可以用哪些角色（電腦對手原本就會用的那幾個）、有哪些地圖
function lists(room) {
  const chars = Object.create(null), bots = Object.create(null), maps = Object.create(null);
  for (const c of CHARS.list) if (!c.npc) chars[c.id] = true;
  for (const a of Bots.ARCHETYPES) if (!(room && room.mode.id === 'boss' && a.boss === false)) bots[a.c] = true;
  for (const id of MAPS.order) maps[id] = true;
  return { chars, bots, maps };
}

function install(Room) {
  const P = Room.prototype;

  P.adminState = function () {
    if (!this.adm) this.adm = { frozen: false, brains: [], seq: 0, keep: false, gods: 0, log: [] };
    return this.adm;
  };

  // ------------------------------------------------------------------ 檢查
  // 這個人現在能不能下指令。回傳 '' = 可以，否則是拒絕的原因（給他看的話）
  P.adminDenied = function (p, ctx) {
    if (!p || this.players.get(p.sid) !== p) return '不在房間裡';
    if (!ctx || ctx.admin !== true) return '這條連線不是管理員';
    const c = p.chr;
    if (!c || !c.admin || c.npc || c.base || p.bo || p.zb || p.bot) return '要正在使用神父才能下指令（Boss 版不行）';
    return '';
  };

  P.adminLog = function (p, ctx, cmd, ok, note) {
    const A = this.adminState();
    const e = {
      at: new Date().toISOString(), room: this.id, mode: this.mode.id,
      id: p ? p.id : 0, name: p ? p.name : '', pid: p && p.pid ? p.pid : null, ip: ctx && typeof ctx.ip === 'string' ? ctx.ip : '',
      cmd, ok: !!ok, note: note || ''
    };
    A.log.push(e);
    if (A.log.length > LOG_MAX) A.log.shift();
    if (this.hooks && this.hooks.onAdmin) { try { this.hooks.onAdmin(e); } catch (err) { /* 紀錄寫不進去不能影響對戰 */ } }
    return e;
  };

  // 這一場標記為測試場（已經是就不重複通知）
  P.adminMark = function (p, cmd) {
    if (this.testMatch) return;
    this.testMatch = { by: p ? p.id : 0, cmd, at: this.time };
    this.events.push(['adm', 1, p ? p.id : 0]);
  };

  // 下一場還算不算測試場：指令留下來的效果還在（無敵、電腦停住、指令放的電腦、被指令換過角色的人），或者這一場是 map 指令開的
  P.adminSticky = function () {
    const A = this.adm;
    if (!A) return false;
    if (A.keep || A.frozen || A.brains.length) return true;
    for (const q of this.players.values()) if (q.god || q.admChar) return true;
    return false;
  };
  // startMatch() 開頭：新的一場
  P.adminRound = function () {
    if (!this.adm && !this.testMatch) return;
    const was = !!this.testMatch, on = this.adminSticky();
    if (this.adm) this.adm.keep = false;
    this.testMatch = on ? { by: 0, cmd: 'carry', at: this.time } : null;
    if (on || was) this.events.push(['adm', on ? 1 : 0, 0]);
  };

  // ------------------------------------------------------------------ 每個 tick
  // 讓一個電腦這一刻什麼都不按（不動它自己的序號：解除之後它送的操作照樣收得到）
  P.adminHold = function (q) {
    const s = q.lastSeq;
    q.queue.length = 0;
    this.onInput(q, [s + 1, 0, Math.round(q.aim * 1000) / 1000, 0]);
    q.lastSeq = s;
  };
  P.adminFreeze = function (on) {
    const A = this.adminState();
    A.frozen = !!on;
    if (this.horde) this.horde.frozen = A.frozen;
    if (this.brood) this.brood.frozen = A.frozen;
    if (this.boss) this.boss.frozen = A.frozen;
    if (this.sides) this.sides.frozen = A.frozen;
  };
  // step() 開頭：無敵續上、電腦停住、指令放的電腦決定這一刻的操作
  P.adminTick = function (now) {
    const A = this.adm;
    if (!A) return;
    if (A.gods > 0) {
      let n = 0;
      for (const q of this.players.values()) {
        if (!q.god) continue;
        n++;
        q.wuUntil = Math.max(q.wuUntil, now + 0.5);
        if (q.alive && q.hp < 1) q.hp = 1;
      }
      A.gods = n;
    }
    if (A.brains.length) A.brains = A.brains.filter((b) => this.players.get(b.p.sid) === b.p);
    if (A.frozen) {
      if (this.horde) this.horde.frozen = true;
      if (this.brood) this.brood.frozen = true;
      if (this.boss) this.boss.frozen = true;
      if (this.sides) this.sides.frozen = true;
      for (const q of this.players.values()) if (q.bot && !q.zb && !q.bo && q.alive) this.adminHold(q);
    } else if (this.match.state !== STATE.ENDED) {
      for (const b of A.brains) { try { b.tick(); } catch (e) { /* 一個電腦出錯不能拖垮房間 */ } }
    }
  };
  // step() 後段：指令放的電腦被打到，記下是誰打的（跟 server/local.js、server/heist.js 對自己的電腦做的一樣）
  P.adminAfter = function () {
    const A = this.adm;
    if (!A || !A.brains.length) return;
    for (const e of this.events) {
      if (e[0] !== 'hit' || !e[2]) continue;
      const b = A.brains.find((x) => x.p.id === e[1]);
      if (b && b.hurt) b.hurt(e[2]);
    }
  };

  // 沿用 room.debug() 的測試指令：參數由這裡組好，只在這一次呼叫裡放行（線上的 PA_TEST_HOOKS 不用開）
  P.viaDebug = function (p, d) {
    const t = this.testHooks;
    this.testHooks = true;
    try { return this.debug(p, d); } finally { this.testHooks = t; }
  };

  // ------------------------------------------------------------------ 指令
  const yes = (msg, extra) => Object.assign({ ok: true, msg }, extra || {});
  const no = (msg) => ({ ok: false, msg });
  const others = (room, p) => { const out = []; for (const q of room.players.values()) if (q !== p && isHuman(q)) out.push(q); return out; };
  // 目標（玩家編號）→ 玩家；找不到回 null
  const who = (room, id) => { const q = room.byId.get(id); return q && room.players.get(q.sid) === q ? q : null; };

  // 一個 id 對一個函式（寫死的表）。回傳 { ok, msg, lines? }。a = 檢查過的參數（照 shared/admin.js 的名字）
  const RUN = {
    help(room, p, a) {
      if (a['指令']) {
        const c = ADMIN.byId[a['指令']];
        return yes(c.id + '（' + c.zh + '）', { lines: [c.desc, '用法：' + ADMIN.usage(c), '範例：' + c.ex.join('　')] });
      }
      return yes('可以用的指令（按 P 打開管理員參考書看完整的說明）', { lines: ADMIN.COMMANDS.map((c) => ADMIN.usage(c) + '　' + c.zh) });
    },
    god(room, p, a) {
      const on = a['開關'] ? a['開關'] === 'on' : !p.god;
      p.god = on;
      const A = room.adminState();
      if (on) { A.gods = Math.max(1, A.gods + 1); p.wuUntil = Math.max(p.wuUntil, room.time + 0.5); }
      else p.wuUntil = 0;
      return yes(on ? '無敵：開' : '無敵：關');
    },
    hp(room, p, a) {
      const v = a['目標'] === null ? p : who(room, a['目標']);
      if (!v) return no('找不到 #' + a['目標']);
      if (!v.alive) return no(label(v) + ' 已經倒下了');
      const hp = Math.max(1, Math.min(v.maxHp, a['數值']));
      room.viaDebug(v, { cmd: 'hp', hp });
      return yes(label(v) + ' 的生命 → ' + v.hp + (v.xph ? '（第二階段的生命鎖在 1）' : ''));
    },
    cd(room, p) { room.viaDebug(p, { cmd: 'cd0' }); return yes('冷卻歸零'); },
    tp(room, p, a) {
      if (!p.alive) return no('倒下的時候不能傳送');
      const m = room.map, R = 16;
      const x = Math.max(R, Math.min(m.PW - R, a.x)), y = Math.max(R, Math.min(m.PH - R, a.y));
      const s = room.freeSpot(x, y);
      room.viaDebug(p, { cmd: 'tp', x: s.x, y: s.y });
      return yes('傳送到 ' + Math.round(s.x) + ', ' + Math.round(s.y) + (s.x !== a.x || s.y !== a.y ? '（原本的位置站不下，移到最近的空位）' : ''));
    },
    char(room, p, a) {
      const v = a['目標'] === null ? p : who(room, a['目標']);
      if (!v) return no('找不到 #' + a['目標']);
      if (v.zb || v.bo) return no('喪屍、召喚物和 Boss 不能換角色');
      const id = a['角色'];
      if (!CHARS.has(id) || CHARS.get(id).npc) return no('沒有「' + id + '」這個角色');
      room.viaDebug(v, { cmd: 'char', id });
      v.admChar = true;
      const lost = v === p && !v.chr.admin;
      return yes(label(v) + ' → ' + charName(id) + (lost ? '。你已經不是神父了：之後的指令會被拒絕，要回大廳選回神父' : ''));
    },
    bot(room, p, a) {
      if (room.sides) return no(room.mode.name + '的電腦由模式自己補位，不能用指令加');      // V0.41：兩隊對抗的模式都一樣，不然人數會不平
      const A = room.adminState(), L = lists(room);
      const c = a['角色'];
      if (c !== 'random' && !L.bots[c]) return no('電腦不會用「' + charName(c) + '」。可以用的：random、' + Object.keys(L.bots).join('、'));
      if (!Levels.has(a['難度'])) return no('沒有這個難度');
      let made = 0;
      for (let i = 0; i < a['數量']; i++) {
        if (A.brains.length >= BOT_ROOM_MAX || !room.freeIds.length) break;
        const pool = Bots.ARCHETYPES.filter((x) => (c === 'random' ? L.bots[x.c] : x.c === c));
        const pick = pool[Math.floor(Math.random() * pool.length)];
        const used = new Set(); for (const q of room.players.values()) used.add(q.name);
        const free = Bots.NAMES.filter((n) => !used.has(Bots.NAME_PREFIX + n));
        const name = Bots.NAME_PREFIX + (free.length ? free[Math.floor(Math.random() * free.length)] : '電腦' + (A.seq + 1));
        const q = room.addPlayer({ id: 'adm-bot-' + (++A.seq), emit() {} }, name, { loadout: Loadout.normalize({ c: pick.c, t: pick.t, e: Object.assign({}, pick.e) }), pid: null, rk: null, fill: true });
        if (!q) break;
        q.admBot = true;
        A.brains.push(Levels.make(room, q, a['難度'], Math.random));
        made++;
      }
      if (!made) return no('放不下了：房間的位子滿了，或指令放的電腦已經有 ' + BOT_ROOM_MAX + ' 個');
      return yes('放了 ' + made + ' 個電腦（' + (c === 'random' ? '隨機角色' : charName(c)) + '、' + ADMIN.LEVEL_NAMES[a['難度']] + '）' + (made < a['數量'] ? '；其餘放不下' : ''));
    },
    freeze(room, p, a) {
      const on = a['開關'] ? a['開關'] === 'on' : !room.adminState().frozen;
      room.adminFreeze(on);
      return yes(on ? '電腦停住：開' : '電腦停住：關');
    },
    kill(room, p, a) {
      const t = a['目標'], list = [];
      if (t === 'all' || t === 'bots') {
        for (const q of room.players.values()) {
          if (q === p || !q.alive || q.bo || q.gone) continue;
          if (t === 'bots' && isHuman(q)) continue;
          list.push(q);
        }
      } else {
        const v = who(room, t);
        if (!v) return no('找不到 #' + t);
        if (v.bo) return no('Boss 請用 boss hp');
        if (!v.alive) return no(label(v) + ' 已經倒下了');
        list.push(v);
      }
      for (const v of list) { v.god = false; v.wuUntil = 0; room.kill(v, v === p ? null : p, { admin: true }); }
      return yes(list.length ? '擊殺了 ' + list.length + ' 個' + (list.length === 1 ? '：' + label(list[0]) : '') : '沒有可以擊殺的對象');
    },
    clear(room, p) {
      const A = room.adminState();
      let n = 0;
      if (room.horde) { n += room.horde.aliveCount || 0; room.horde.clear(); }
      if (room.boss && room.boss.clearMinions) { n += room.boss.minionCount || 0; room.boss.clearMinions(); }
      if (room.brood) room.brood.clear();
      const gone = [];
      for (const q of room.players.values()) if (q.bot && !q.zb && !q.bo && !(room.sides && !q.admBot)) gone.push(q);
      for (const q of gone) room.removePlayer(q.sid);
      n += gone.length;
      A.brains = [];
      A.dropped = true;                // server/local.js：單機版自己那幾個電腦的腦也跟著收掉
      return yes('清場：收掉 ' + n + ' 個' + (room.sides ? '（' + room.mode.name + '補位的電腦由模式自己管，沒有動）' : ''));
    },
    wave(room, p, a) {
      if (!room.horde) return no('只有喪屍模式可以跳波次');
      if (room.match.state !== STATE.PLAYING) return no('對戰還沒開始');
      room.viaDebug(p, { cmd: 'wave', n: a['第幾波'] });
      return yes('跳到第 ' + a['第幾波'] + ' 波');
    },
    boss(room, p, a) {
      const b = room.boss;
      if (!b) return no('只有 Boss 模式可以用');
      if (!b.p || !b.p.alive) return no('Boss 還沒出現');
      const n = a['數值'];
      if (a['項目'] === 'phase') {
        const max = b.chr.boss.phases.length;
        if (n > max) return no('這個 Boss 只有 ' + max + ' 個階段');
        room.viaDebug(p, { cmd: 'boss', phase: n - 1 });
        return yes('Boss 進入第 ' + n + ' 階段');
      }
      room.viaDebug(p, { cmd: 'boss', frac: n / 100 });
      return yes('Boss 的生命 → ' + n + '%');
    },
    map(room, p, a) {
      if (modeMap(room)) return no('這個模式的地圖是固定的');
      const id = a['地圖'];
      if (MAPS.order.indexOf(id) < 0) return no('沒有「' + id + '」這張地圖。可以用的：' + MAPS.order.join('、'));
      const A = room.adminState();
      A.map = id; A.keep = true;
      room.nextRound(room.time);
      room.adminMark(p, 'map');
      return yes('換到地圖 ' + id + '，重新開始');
    },
    end(room, p) {
      if (room.match.state !== STATE.PLAYING) return no('現在沒有進行中的對戰');
      room.adminMark(p, 'end');
      room.endMatch(room.time, null, 'admin');
      return yes('這一局結束了');
    },
    phase2(room, p) {
      if (!p.chr.diesirae) return no('這個角色沒有第二階段');
      if (!p.alive) return no('倒下的時候不能進入第二階段');
      if (p.xph) return no('已經在第二階段了');
      room.wrathRise(p, null, room.time);
      return yes('進入第二階段');
    },
    close(room, p, a) {
      const v = who(room, a['目標']);
      if (!v) return no('找不到 #' + a['目標']);
      if (!v.alive) return no(label(v) + ' 已經倒下了');
      const K = p.chr.close || CHARS.get('priest').close;
      const name = a['功能'], f = ADMIN.CLOSE_FN.indexOf(name);
      let got;
      if (name === 'random' || name === null) got = room.closeOne(v, p, K, room.time);
      else {
        if (room.closable(v).indexOf(f) < 0) return no(label(v) + ' 沒有「' + name + '」這項功能可以關');
        got = room.closeOne(v, p, K, room.time, f);
      }
      return yes(label(v) + ' 的 ' + ADMIN.CLOSE_FN[got] + ' 被關閉 ' + K.time + ' 秒');
    }
  };

  // 地圖是模式自己的（劇本、偷禮物）：不能換。開房的時候選了地圖的普通房間可以換（換了之後就留在新的那一張）
  function modeMap(room) { return !!(room.story || room.heist || (room.mode.map && !room.legacy)); }
  // 這個模式、這個時候用不了的指令（回傳原因；'' = 可以）
  function unavailable(room, r) {
    switch (r.id) {
      case 'wave': return !room.horde ? '只有喪屍模式可以跳波次' : room.match.state !== STATE.PLAYING ? '對戰還沒開始' : '';
      case 'boss': return !room.boss ? '只有 Boss 模式可以用' : (!room.boss.p || !room.boss.p.alive) ? 'Boss 還沒出現' : '';
      case 'map': return modeMap(room) ? '這個模式的地圖是固定的' : '';
      case 'bot': return room.sides ? room.mode.name + '的電腦由模式自己補位，不能用指令加' : '';
      case 'end': return room.match.state !== STATE.PLAYING ? '現在沒有進行中的對戰' : '';
    }
    return '';
  }
  // 這一條會影響到哪些其他真人（要不要再按一次 Enter）
  function touches(room, p, r) {
    const c = r.cmd, all = others(room, p);
    if (c.others === 'no' || !all.length) return [];
    if (c.others === 'room') return all;
    const t = r.args['目標'];
    if (t === null || t === undefined || t === 'bots') return [];
    if (t === 'all') return all;
    const v = who(room, t);
    return v && v !== p && isHuman(v) ? [v] : [];
  }

  /*
   * 執行一行指令。ctx = { admin: 這條連線通過了管理員驗證（伺服器自己設的，不是玩家送的）, ip }
   * 回傳 { ok, msg, lines?, confirm?: true = 還沒執行，等再按一次, tm?: true = 這一場現在是測試場 }
   */
  P.adminRun = function (p, line, ctx) {
    const denied = this.adminDenied(p, ctx);
    if (denied) {
      // 被拒絕的也記下他想用哪一條（只記清單上認得的寫法；認不得的字不抄）
      const r0 = typeof line === 'string' && line.length <= ADMIN.MAX_LINE ? ADMIN.parse(line, lists(this)) : null;      // 名單也要給：不然把別的字打在「角色」那一格會被抄進紀錄
      this.adminLog(p, ctx, r0 && r0.ok ? r0.key : '(無法辨識)', false, '拒絕：' + denied);
      return { ok: false, msg: denied, denied: true };
    }
    if (typeof line !== 'string' || line.length > ADMIN.MAX_LINE) { this.adminLog(p, ctx, '(無法辨識)', false, '格式不正確'); return no('指令太長或格式不正確'); }
    const L = lists(this);
    const r = ADMIN.parse(line, { chars: L.chars, maps: L.maps });
    if (!r.ok) { this.adminLog(p, ctx, '(無法辨識)', false, ''); p.admPend = null; return no(r.error); }
    if (this.story && r.id !== 'help') { this.adminLog(p, ctx, r.key, false, '劇本模式'); return no('劇本模式不能用管理員指令'); }
    const na = unavailable(this, r);      // 這個模式、這個時候用不了的：先說，不要叫人按兩次 Enter 才告訴他
    if (na) { this.adminLog(p, ctx, r.key, false, na); p.admPend = null; return no(na); }
    const now = this.time, hit = touches(this, p, r);
    if (hit.length) {
      const pend = p.admPend;
      if (!pend || pend.key !== r.key || now > pend.until) {
        p.admPend = { key: r.key, until: now + CONFIRM_S };
        this.adminLog(p, ctx, r.key, false, '等待確認');
        return { ok: true, confirm: true, msg: '這個指令會影響其他真人（' + hit.slice(0, 4).map(label).join('、') + (hit.length > 4 ? '…等 ' + hit.length + ' 人' : '') + '）。' + CONFIRM_S + ' 秒內再按一次 Enter 確認' };
      }
    }
    p.admPend = null;
    let out;
    try { out = RUN[r.id](this, p, r.args); }
    catch (e) { this.adminLog(p, ctx, r.key, false, '執行出錯'); return no('執行的時候出錯了，這一條沒有生效'); }
    if (out.ok && r.cmd.affects) this.adminMark(p, r.id);
    this.adminLog(p, ctx, r.key, out.ok, out.ok ? '' : out.msg);
    out.tm = !!this.testMatch;
    return out;
  };

  // 測試用：看得到什麼
  P.adminInfo = function () {
    const A = this.adm;
    return { test: !!this.testMatch, frozen: !!(A && A.frozen), bots: A ? A.brains.length : 0, log: A ? A.log.slice() : [] };
  };
}

module.exports = { install, lists, LOG_MAX, CONFIRM_S, BOT_ROOM_MAX };
