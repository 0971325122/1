'use strict';
/*
 * PIXEL ARENA - 四樓・安靜層（V0.59）：旅館、浴場、圖書室、小露台。裝到 Lounge.prototype（server/lounge.js 開頭有說明）；數字在 shared/lounge.js 的 RULES。
 *
 * 旅館：訂一間（60 籌碼、20 分鐘）。那段時間別人開不了那間的門，睡一覺回滿生命，倒下之後在自己的床上醒來。沒有 404 號房。
 * 浴場：拿浴巾（10 籌碼）之後泡在水裡每秒回 4；洗掉下水道的臭味；蒸氣裡警衛看得比較近。泡著、端著盤子都不能動手。
 * 圖書室：抽一本書要站著看 7 秒。衝刺、放技能會被噓，三次就請出去 90 秒。
 */
const C = require('../shared/casino.js');
const L = require('../shared/lounge.js');
const N = require('../shared/nook.js');
const CFG = require('../shared/config.js');
const { RULES: R } = L, T = C.T, { IN } = CFG, NOISY = IN.SKILL | IN.SKILL2 | IN.SKILL3 | IN.FIRE;
const SUITES = [1, 2, 3, 4, 5].map((i) => ({ id: 'suite' + i, door: C.doors.find((d) => d.id === 'suite' + i + 'd') })), WATER = { U: 1, '&': 2 };
const tileAt = (x, y) => { const F = C.floorAt(x, y); return F ? (F.g[Math.floor(y / T) - F.at[1]] || [])[Math.floor(x / T) - F.at[0]] : ''; };

exports.install = function (Lounge) {
  const P = Lounge.prototype;
  // ================================================================== 旅館
  P.owner = function (i) { for (const p of this.room.players.values()) { const k = p.cz && p.cz.lu; if (k && k.room === i && this.now < k.roomT) return p; } return null; };
  // 別人訂的房間：門不開
  P.denied = function (p, d) { const i = SUITES.findIndex((q) => q.door === d); if (i < 0) return false; const o = this.owner(i); if (!o || o === p) return false; const k = this.st(p); if (this.cooled(k, 'taken', 3)) this.tell(p, 'taken'); return true; };
  P.on_desk = function (p, q, k) { if (k.room >= 0 && this.now < k.roomT) return this.menu(p, 'hotel', [k.room, Math.round(k.roomT - this.now)]); return this.menu(p, 'hotel', [-1, SUITES.filter((_, i) => !this.owner(i)).length]); };
  P.pick_hotel = function (p, i, a, k) {
    if (i === 1) { k.room = -1; k.roomT = 0; this.touch(p); this.tell(p, 'checkout'); return; } const free = SUITES.map((_, j) => j).filter((j) => !this.owner(j)); if (i !== 0 || (k.room >= 0 && this.now < k.roomT)) return; if (!free.length) return void this.tell(p, 'fullhouse'); if (!this.pay(p, R.hotel.cost)) return;
    k.room = free[Math.floor(this.rnd() * free.length)]; k.roomT = this.now + R.hotel.last; this.touch(p); this.staff('旅館櫃檯', 'key', k.room); this.tell(p, 'checkin', k.room, R.hotel.last / 60);
  };
  P.suiteOf = function (p) { const A = C.areaAt(p.x, p.y); return A ? SUITES.findIndex((q) => q.id === A.id) : -1; };
  P.on_bed4 = function (p, q, k) { const i = this.suiteOf(p); if (k.lie) { k.lie = null; this.touch(p); this.ver++; return true; } if (i !== k.room || this.now >= k.roomT) return this.tell(p, 'notmybed'); k.lie = { kind: 1, x: p.x, y: p.y, at: this.now + 1, heal: 6, sleep: this.now + R.hotel.sleep }; this.ver++; this.touch(p); return this.tell(p, 'liedown'); };
  // 睡著了：回滿、記住這張床；偶爾作夢
  P.slept = function (p, k) { p.hp = p.maxHp; k.lie = null; this.touch(p); this.ver++; this.world('snore', p.x, p.y, p, 0); k.dreams = (k.dreams || 0) + 1; this.paper(p, 'dream', [k.dreams, k.room, Math.floor(this.rnd() * 6)]); };
  // 倒下之後：訂了房間的人在自己的床邊醒來（server/casino.js 的 spot）
  P.bed = function (p) { const k = p.cz.lu; if (!k || k.room < 0 || this.now >= k.roomT) return null; const F = C.floors[5], r = C.byId[SUITES[k.room].id].rects[0]; this.tell(p, 'wokebed'); return { x: (F.at[0] + r[0] + 4.6) * T, y: (F.at[1] + 6) * T }; };
  P.on_service = function (p, q, k) { const i = this.suiteOf(p); if (i !== k.room || this.now >= k.roomT) return this.tell(p, 'noservice'); if (k.tray) return this.tell(p, 'coming'); return this.menu(p, 'service'); };
  P.pick_service = function (p, i, a, k) { const c = [18, 30][i]; if (!c || k.tray || !this.pay(p, c)) return; k.tray = { at: this.now + 5, heal: [35, 70][i] }; this.tell(p, 'ordered'); };
  P.on_window4 = function (p, q) { const i = this.suiteOf(p); return this.paper(p, 'window4', [i, Math.floor(this.now / 90) % 4]); };
  P.on_clock = function (p) { return this.tell(p, 'clock404'); };

  // ================================================================== 浴場
  P.on_towel = function (p, q, k) { if (this.now < (k.towel || 0)) return this.tell(p, 'hastowel'); if (!this.pay(p, R.bath.cost)) return true; k.towel = this.now + 900; this.touch(p); return this.tell(p, 'towel'); };
  P.on_soak = function (p, q, k) { return this.tell(p, k.soak ? (this.now < (k.towel || 0) ? 'soaking' : 'needtowel') : 'stepin'); };
  P.on_steam = function (p, q, k) { if (k.lie) { k.lie = null; this.touch(p); this.ver++; return true; } k.lie = { kind: 4, x: p.x, y: p.y, at: this.now + 1, heal: this.now < (k.towel || 0) ? 3 : 1 }; this.touch(p); this.ver++; return this.tell(p, 'steam'); };
  P.on_stone = function (p, q) { if (this.now < this.stone) return this.tell(p, 'stonehot'); this.stone = this.now + 14; this.ver++; this.world('steam', q.x, q.y, p, 1); return this.tell(p, 'stone'); };
  P.steamy = function (p) { const A = C.roomAt(Math.floor(p.x / T), Math.floor(p.y / T)); return !!A && (A.id === 'sauna' ? this.now < this.stone : A.id === 'bath'); };

  // ================================================================== 圖書室
  P.on_book = function (p, q, k) { return this.start(p, 'read', R.library.read, { q: q.i }); };
  P.done_read = function (p, k, w) { const n = Math.floor(L.hash(w.q, Math.floor(this.now / 300)) * 12); this.world('page', p.x, p.y, p, 0); this.c.nook.log(p, 'read'); k.read = (k.read || 0) + 1; this.paper(p, 'book', [n, k.read]); };
  // 桌上攤開的那一本：寫著你剛剛做過的事
  P.on_read = function (p) { return this.paper(p, 'diary', this.c.nook.st(p).diary.slice(-5)); };
  P.on_globe = function (p) { this.world('page', p.x, p.y, p, 1); return this.tell(p, 'globe', Math.floor(this.rnd() * 5)); };
  P.hushed = function (p, k, now) {
    if (now < k.noise + 1.4) return; k.noise = now; k.hush = now - (k.hushAt || -99) < 60 ? (k.hush || 0) + 1 : 1; k.hushAt = now; this.staff('圖書管理員', 'shush', k.hush); this.world('shush', p.x, p.y, p, k.hush); if (k.hush < R.library.warn) return void this.tell(p, 'shush', R.library.warn - k.hush);
    k.hush = 0; k.shut = now + R.library.out; this.tell(p, 'hushout', R.library.out); const d = C.doors.find((x) => x.id === 'libraryS').box; this.c.move(p, d.x + d.w / 2, d.y + d.h + 24, 7, null, 0);
  };

  // ================================================================== 小露台
  P.on_sign4 = function (p) { return this.paper(p, 'sign4', Math.floor(this.now / 20) % 3); };
  P.on_chime = function (p, q) { this.world('chime', q.x, q.y, p, Math.floor(this.rnd() * 5)); return true; };

  // ================================================================== 每個 tick（四樓以外的水、躺椅也在這裡）
  P.enteredMore = function (p, k, id, was) { if (id === 'library' && this.now < (k.shut || 0) && !p.gst) { this.tell(p, 'stillout', Math.ceil(k.shut - this.now)); const d = C.doors.find((x) => x.id === 'libraryS').box; this.c.move(p, d.x + d.w / 2, d.y + d.h + 24, 7, null, 0); } void was; this.enteredFar(p, k, id, was); };
  P.calmTick = function (p, k, id, now) {
    const w = WATER[tileAt(p.x, p.y)] || 0; if (!!w !== k.soak) { k.soak = !!w; this.touch(p); this.ver++; this.world('splash', p.x, p.y, p, w ? 1 : 0); if (w && k.plate.length) { k.plate = []; this.tell(p, 'soggy'); } if (w === 1 && now >= (k.towel || 0) && this.cooled(k, 'nt', 20)) this.tell(p, 'needtowel'); }
    if (w && now >= (k.soakAt || 0)) { k.soakAt = now + 1; const h = w === 2 ? R.pool.heal : now < (k.towel || 0) ? R.bath.heal : 0; if (h && p.hp < p.maxHp) this.room.heal(p, h); const nk = p.cz.nk; if (nk && nk.smell && w === 1) { nk.smell = 0; this.c.nook.touch(p); this.c.nook.ver++; this.tell(p, 'washed'); } }
    if (k.lie) {
      const S = k.lie; if (Math.hypot(p.x - S.x, p.y - S.y) > 6) { k.lie = null; this.touch(p); this.ver++; } else { if (now >= S.at) { S.at = now + 1; if (S.heal && p.hp < p.maxHp) this.room.heal(p, S.heal); } if (S.sleep && now >= S.sleep) this.slept(p, k); else if (S.kind === 2) this.watchFilm(p, k); }
    }
    if (k.tray && now >= k.tray.at) { const t = k.tray; k.tray = null; if (this.suiteOf(p) === k.room) { this.room.heal(p, t.heal); this.world('door', p.x, p.y, p, 1); this.tell(p, 'served', t.heal); } else this.tell(p, 'left'); }
    if (k.room >= 0 && now >= k.roomT) { k.room = -1; this.touch(p); this.tell(p, 'expired'); } if (id === 'library' && !p.gst && ((p.bits & IN.SPRINT && p.bits & 15) || p.bits & NOISY)) this.hushed(p, k, now);
    this.farTick(p, k, id, now);
  };
  void N;
};
exports.SUITES = SUITES;
