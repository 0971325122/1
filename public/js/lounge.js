/*
 * PIXEL ARENA - 休閒樓層的介面（V0.59，PA.Lounge）：快照、事件、提示、選單、右上角的效果和盤子、電梯的按鈕和音樂
 *
 * 規則和協定在 server/lounge.js、cab.js 開頭；文字 loungelines.js、紙 loungepaper.js、場景 loungescene.js、小遊戲 loungeplay.js、牌桌 nuo.js。
 *   net.js     快照的 lu／lw／lc／ln → net()；坐著打牌、玩小遊戲的時候不能動 → frozen()
 *   casino.js  每一幀 → update()；電梯的面板 → panel()、cab()；L 開頭的事件 → event()
 *   nook.js    腳邊按得到的東西：can() 過濾、label() 換字；H 沒有別的用途的時候 → share()
 *   pit.js     選單面板 → menu()
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, L = PA.LOUNGE, R = L.RULES, LN = PA.LoungeLines, SC = PA.LoungeScene, PL = PA.LoungePlay, NT = PA.NuoTable, el = null, api, S = fresh(), beat = -1;
  function fresh() { return { k: {}, kAt: 0, w: { d: null }, wAt: 0, lc: null, lcAt: 0, busy: null }; }
  function now() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function cue(n, x, y, v, a) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, x, y, v || 0.3, a); }
  function send() { PA.Net.casino(Array.prototype.slice.call(arguments)); }
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function text(n, s) { if (n && n.textContent !== s) n.textContent = s; }
  function ent(id) { return PA.Nook.ent(id); }
  function myChar() { var r = PA.Net.roster[PA.Net.myId]; return r ? PA.CHARACTERS.at(r.ch).id : ''; }
  function toast(q) { if (q && PA.HUD) PA.HUD.toast(q.s, q.c); }
  function secs(v) { v = Math.max(0, Math.ceil(v)); return v >= 60 ? Math.floor(v / 60) + ':' + ('0' + v % 60).slice(-2) : v + ' 秒'; }

  // ================================================================== 快照
  function net(s) { var t = now(); if (s.lu) { S.k = s.lu; S.kAt = t; } if (s.lw) { S.w = s.lw; S.wAt = t; } if (s.lc !== undefined) { S.lc = s.lc || null; S.lcAt = t; } if (s.ln !== undefined) NT.net(s.ln); }
  function left(v) { return Math.max(0, (v || 0) - (now() - S.kAt)); }
  var CABO = {};
  function cab() { var q = S.lc; if (!q) return null; CABO.mode = q[0]; CABO.at = q[1]; CABO.to = q[2]; CABO.left = Math.max(0, q[3] - (now() - S.lcAt)); CABO.span = q[4]; CABO.calls = q[5]; CABO.trip = q[6]; CABO.up = q[2] === 5 || (q[2] === 4 && q[1] === 0); return CABO; }
  function frozen() { return NT.open() || (PL.active() && !(PL.game() && PL.game().free)); }

  // ================================================================== 腳邊的提示
  function can(q) { if (q.id === 'sweep') return myChar() === 'wendigo' && left(S.k.m) > 0; if (q.id === 'dish' || q.id === 'eat') return true; if (q.id === 'dance') return PA.Casino.state.lv >= 0; return true; }
  function label(q) {
    var k = S.k; if (q.id === 'till') return left(k.m) > 0 ? '吃到飽，還有 ' + secs(left(k.m)) : '付 ' + R.buffet.cost + ' 籌碼吃到飽'; if (q.id === 'dish') return '夾一份' + L.DISHES[q.arg].name; if (q.id === 'sweep') return '把' + L.DISHES[q.arg].name + '整盤吃光'; if (q.id === 'eat') return k.e ? '不吃了' : k.p && k.p.length ? '坐下吃' : '坐下吃（先去夾菜）';
    if (q.id === 'cue') return '打撞球（' + R.cue.cost + ' 籌碼）'; if (/^(mole|claw|punch|arcab)$/.test(q.id)) return q.act + '（' + R.arcade.cost + ' 籌碼）'; if (q.id === 'towel') return '拿一條浴巾（' + R.bath.cost + ' 籌碼）'; if (q.id === 'fish') return '釣魚（餌 ' + R.fish.cost + ' 籌碼）'; if (q.id === 'corn') return '爆米花（' + R.film.corn + ' 籌碼）'; if (q.id === 'poolbar') return '點一杯（20 籌碼）';
    if (/^(seat8|lounger|steam)$/.test(q.id)) return k.a ? '起來' : q.act; if (q.id === 'bed4') return k.a ? '起來' : q.act; if (q.id === 'bait') return '賣魚'; return null;
  }
  function useText(u, key) { if (!u || u.kind !== 'call') return null; var q = cab(), f = u.door.f; return q && q.at === f && q.mode !== 3 ? key + (q.mode === 1 ? '讓門開著' : '開電梯門') : q && (q.calls & (1 << f) || q.to === f) ? '電梯正在過來……' : key + '按電梯'; }

  // ================================================================== 選單（畫在 pit.js 的面板上）
  function menu(M, K) {
    var d = M.data, chips = PA.CasinoLaw.state.chips, ki = L.MENUS.indexOf(M.kind), opt = K.opt, p = K.p, title = K.title; function go(i, a) { return function () { if (a === undefined) send('Lm', ki, i); else send('Lm', ki, i, a); K.hide(); }; }
    if (M.kind === 'sweets') { title('甜點店', '身上 ' + PA.Pit.num(chips)); R.sweets.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 籌碼）', '生命 +' + q.heal + (q.fast ? '，走得快一點' : ''), go(i), chips < q.cost); }); R.sweets.forEach(function (q, i) { if (q.gift && i < 3) opt('包一盒' + q.name + '帶走（' + q.cost + ' 籌碼）', '放進口袋，可以送人', go(10 + i), chips < q.cost); }); }
    else if (M.kind === 'prize') { title('兌獎櫃檯', '彩票 ' + d + ' 張'); R.prizes.forEach(function (q, i) { opt(q.name + '（' + q.cost + ' 張）', q.item ? '放進口袋，可以送人' : q.wear ? '戴 10 分鐘' : '生命 +' + q.heal, go(i), d < q.cost); }); }
    else if (M.kind === 'hotel') { title('旅館', '身上 ' + PA.Pit.num(chips)); if (d[0] >= 0) { p('你的房間是 40' + (d[0] < 3 ? d[0] + 1 : d[0] + 2) + '，還有 ' + secs(d[1]) + '。'); opt('退房', '', go(1)); } else { p('「一間 ' + R.hotel.cost + ' 籌碼，' + R.hotel.last / 60 + ' 分鐘。」睡一覺回滿生命；倒下的話，會在自己的床上醒來。'); opt('訂一間（' + R.hotel.cost + ' 籌碼）', '還有 ' + d[1] + ' 間', go(0), chips < R.hotel.cost || !d[1]); } }
    else if (M.kind === 'service') { title('客房服務', '身上 ' + PA.Pit.num(chips)); opt('三明治和牛奶（18 籌碼）', '生命 +35', go(0), chips < 18); opt('整套晚餐（30 籌碼）', '生命 +70', go(1), chips < 30); }
    else if (M.kind === 'cue') { title('撞球', '身上 ' + PA.Pit.num(chips)); opt('跟夢魘打（' + R.cue.cost + ' 籌碼）', '贏了拿回 ' + R.cue.prize, go(0, d), chips < R.cue.cost); opt('等人來打（' + R.cue.cost + ' 籌碼）', '贏的人全拿', go(1, d), chips < R.cue.cost); p('先打進四顆的贏。白球進袋、沒碰到球算犯規，換對方打。'); }
    else if (M.kind === 'share') { title('分給誰？'); (S.k.p || []).forEach(function (q, i) { d.forEach(function (id) { opt('把' + L.DISHES[q].name + '分給' + PA.Pit.who(id), '', function () { send('Ls', id, i); K.hide(); }); }); }); }
    else return false; return true;
  }
  function near(r) { var me = PA.Casino.state.me, l = PA.Game.state.ents, o = [], i, e; for (i = 0; me && i < l.length; i++) { e = l[i]; if (!e.me && e.alive && e.id !== PA.Net.myId && !PA.CasinoLaw.state.guards[e.id] && Math.hypot(e.x - me.x, e.y - me.y) < r) o.push(e.id); } return o.slice(0, 3); }
  // H：沒有別的事可以做、手上端著盤子、旁邊有人 → 分給他
  function share() { var l; if (!S.k.p || !S.k.p.length || frozen()) return false; l = near(58); if (!l.length) return false; PA.Pit.state.menu = { lounge: 1, kind: 'share', data: l }; PA.Pit.show('menu'); return true; }

  // ================================================================== 事件
  var SND = { 1: ['fork', 0.35], 2: ['clunk', 0.35], 3: ['fork', 0.25], 4: ['drip', 0.4], 5: ['glass', 0.3], 6: ['munch', 0.5], 8: ['plink', 0.4], 9: ['glass', 0.3], 10: ['card', 0.2], 11: ['splash', 0.35], 12: ['steam', 0.4], 13: ['card', 0.5], 14: ['claps', 0.4], 15: ['clunk', 0.7], 16: ['clunk', 0.3], 17: ['tick', 0.6], 18: ['glass', 0.4], 19: ['hushed', 0.4], 21: ['splash', 0.2], 22: ['splash', 0.5], 24: ['knock', 0.5], 26: ['clunk', 0.6], 27: ['card', 0.3], 28: ['splash', 0.5], 29: ['pop', 0.6] };
  function event(e, t) {
    var k = e[0], me = e[1] === PA.Net.myId, q; if (k === 'Lw') { SC.add(e, t); q = SND[e[1]]; if (q) cue(q[0], e[2], e[3], q[1]); return true; } if (k === 'Lq') { SC.speak(e, t); return true; }
    if (k === 'Ln') return NT.event(e); if (k === 'Lh') { cue('boo', undefined, undefined, 0.16); if (!me && PA.HUD) PA.HUD.toast(PA.Pit.who(e[1]) + '打 nuo 輸了，戴上小丑帽', '#ff9ac8'); return true; }
    if (k === 'Lr') { cue('beep', e[2], e[3], 0.4, 0.2); return true; } if (k === 'Lg') { cue('glass', e[1], e[2], 0.5, 0.1); cue('glass', e[1], e[2], 0.3, 0.02); return true; } if (k === 'Lb') { if (me) S.busy = e[2] ? { from: now(), until: now() + e[2] } : null; return true; } if (!me) return true;
    if (k === 'Lt') { q = LN.say(e[2], e[3], e[4]); toast(q); if (/^(spilled|shown|hat|banned|shush)$/.test(e[2])) cue('deny', undefined, undefined, 0.3); else if (/^(tickets|clawwin|record|cuewin|soldfish|fount|bigfish)$/.test(e[2])) cue('cash', undefined, undefined, 0.3); else if (e[2] === 'fond') cue('key', undefined, undefined, 0.35, [79, 0, 0.6, 0.6]); return true; }
    if (k === 'Lm') { PA.Pit.state.menu = { lounge: 1, kind: L.MENUS[e[2]], data: e[3] }; PA.Pit.show('menu'); return true; } if (k === 'Lk') { PA.Nook.open(e[2], e[3]); return true; } if (k === 'Lp') { PL.start(e[2], e[3]); return true; } return true;
  }

  // ================================================================== 電梯：按鈕面板、舊舊的音樂
  function panel(e, l, t) {
    var q = cab(), sg; e.lift.classList.remove('hidden'); e.lift.classList.add('pub'); sg = [l.f, PA.Casino.state.lv, q ? [q.mode, q.at, q.to, q.calls, Math.ceil(q.left)].join() : '', PA.Casino.state.dest ? PA.Casino.state.dest.f : -1].join('|'); if (sg === e.liftSig) return; e.liftSig = sg;
    text(e.liftT, !q ? '公共電梯' : q.mode === 3 ? (q.up ? '往上' : '往下') + '……' + C.floors[q.to].name + '，' + Math.ceil(q.left) + ' 秒' : q.mode === 2 ? '門要關了……' : '公共電梯　' + C.floors[q.at].name);
    e.liftB.forEach(function (b) { var f = b.fi, s = C.links.filter(function (x) { return x.pub && x.f === f; })[0], here = q && q.at === f && q.mode !== 3, no = s && PA.Casino.state.lv < s.need, lit = q && (q.to === f || q.calls & (1 << f)); b.classList.toggle('hidden', !s || f === C.CAB); if (!s) return; text(b.key, String(f === 5 ? 4 : f === 4 ? 3 : 1)); b.disabled = !!no; b.classList.toggle('here', !!here); b.classList.toggle('lit', !!lit); b.classList.toggle('go', false); b.classList.toggle('want', !!PA.Casino.state.dest && PA.Casino.state.dest.f === f && !here); text(b.need, here ? '到了' : lit ? '會停' : no ? '要' + C.RANKS[s.need] : ''); if (b.cv !== s.need) { b.cv = s.need; var g = b.card.getContext('2d'); g.clearRect(0, 0, 13, 9); if (s.need > 0) g.drawImage(PA.Casino.cardImg(s.need), 0, 0); } }); void t;
  }
  // 一首走音的老曲子：每一拍照共用的時間彈，同一間電梯裡的人聽到同一拍
  var TUNE = [64, 0, 67, 69, 71, 0, 69, 67, 64, 0, 62, 64, 60, 0, 0, 0, 65, 0, 69, 72, 71, 0, 69, 65, 67, 0, 64, 62, 60, 0, 0, 0], BASS = [48, 55, 52, 55, 53, 57, 55, 50];
  function music(ct) { var b = Math.floor(ct / 0.31), n = ((b % 32) + 32) % 32, warp = -0.35 + Math.sin(b * 0.11) * 0.22; if (b === beat) return; beat = b; if (TUNE[n]) cue('key', undefined, undefined, 0.17, [TUNE[n] + warp, 0, 0.7, 0.5]); if (n % 4 === 0) cue('key', undefined, undefined, 0.15, [BASS[n >> 2] + warp, 0, 0.6, 0.7]); if (n % 8 === 6) cue('tick', undefined, undefined, 0.05); }

  // ================================================================== 右上角：盤子、效果
  function build() { if (el) return el; var hud = document.getElementById('hud'); if (!hud) return null; el = {}; el.box = mk('div', 'panel small hidden', hud); el.box.id = 'lounge-hud'; el.plate = mk('div', 'lh-plate', el.box); el.fx = mk('div', 'lh-fx', el.box); el.busy = mk('div', 'hidden', hud); el.busy.id = 'lounge-busy'; el.busyB = mk('i', '', el.busy); ['mousedown', 'touchstart'].forEach(function (n) { el.plate.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'touchstart') e.preventDefault(); share(); }); }); return el; }
  var FXN = { hp: '生命上限 +10', regen: '每秒回復', nerve: '手很穩', calm: '不起眼', garlic: '蒜味', feet: '腳步輕快', chef: '？？？' };
  function update(dt, t, me, ct) {
    if (!build()) return; PL.update(); NT.update(); var k = S.k, i, s, f, sg; if (me && PA.Casino.state.floor === C.CAB) music(ct); else beat = -1;
    sg = JSON.stringify([k.p, k.e, (k.f || []).map(function (q) { return [q[0], Math.ceil(left(q[1]) / 5)]; })]); if (sg !== el.sig) { el.sig = sg; el.plate.textContent = ''; el.fx.textContent = ''; (k.p || []).forEach(function (q) { mk('span', '', el.plate, L.DISHES[q].name); }); if (k.p && k.p.length) mk('em', '', el.plate, k.e ? '正在吃' : touchy() ? '點這裡分給旁邊的人' : 'H 分給旁邊的人'); (k.f || []).forEach(function (q) { f = L.FXS[q[0]]; mk('span', 'fx-' + f, el.fx, FXN[f] + '　' + secs(left(q[1]))); }); }
    el.box.classList.toggle('hidden', !(k.p && k.p.length) && !(k.f && k.f.length) || !!(PA.Pit && PA.Pit.open) || NT.open() || PL.active()); s = S.busy; if (s && now() > s.until) s = S.busy = null; el.busy.classList.toggle('hidden', !s); if (s) el.busyB.style.width = Math.min(100, (now() - s.from) / (s.until - s.from) * 100) + '%'; void dt; void t; void i;
  }
  function info(s) { var k = S.k; if (left(k.h) > 0) s.push('小丑帽：' + secs(left(k.h))); if (left(k.m) > 0 && PA.Casino.state.area && PA.Casino.state.area.id === 'buffet') s.push('吃到飽：' + secs(left(k.m))); if (k.t && PA.Casino.state.area && PA.Casino.state.area.id === 'arcade') s.push('彩票 ' + k.t); if (k.r && left(k.r[1]) > 0 && PA.Casino.state.floor === 5) s.push('房間 40' + (k.r[0] < 3 ? k.r[0] + 1 : k.r[0] + 2)); }
  // 會員卡裡：誰跟你比較好
  function card(parent, K) { var d = (S.k.d || []).filter(function (q) { return q[1] > 0; }), box; if (!d.length) return; box = K.mk('div', 'nk-bag', parent); K.mk('b', '', box, '一起吃過飯的'); d.sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8).forEach(function (q) { var r = K.mk('span', '', box); K.mk('em', '', r, LN.chr(q[0]) + ' ' + '♥'.repeat(q[1])); }); }
  function reset() { S = api.state = fresh(); NT.reset(); PL.reset(); SC.reset(); if (el) { el.box.classList.add('hidden'); el.busy.classList.add('hidden'); } }
  api = PA.Lounge = { state: S, net: net, event: event, cab: cab, panel: panel, frozen: frozen, can: can, label: label, useText: useText, menu: menu, share: share, update: update, info: info, card: card, reset: reset, ent: ent, get open() { return frozen(); } };
})();
