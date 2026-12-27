/*
 * PIXEL ARENA - 賭場的籌碼、註冊、警衛與通緝的畫面（V0.56 第 5 批，PA.CasinoLaw）
 *
 * 規則和協定在 server/casino.js、server/casinolaw.js 開頭。casino.js 在各個時機叫這裡：
 *   sync(cz) 快照      event(e, t) 事件（處理了回傳 true）      prompt(u, key) 腳邊按 F 能做什麼      update(t) 右上角、面板
 *   actor(g, e, v, now) 警衛和換了裝的人用客人那一套圖來畫（回傳 true = 畫好了）      sheathed(id) 武器收著，不畫
 *   ground() 地上的籌碼、鬆動的磚      over() 頭上的星星和驚嘆號      overlay() 警衛喊的話
 *   frozen() 被抓住、已經離場：移動預測要停住      key(第幾個) 數字鍵選罰金或小黑屋      guard(第幾個 NPC) 站崗的警衛現在在哪裡      patrol(x, y, 多遠) 最近的巡邏警衛
 */
(function () {
  'use strict';
  var PA = window.PA, C = PA.CASINO, INK = '#0e0b12', K = PA.CasinoFolk, el = null, shout = {}, art = {};
  var S = { chips: 0, stars: 0, held: null, jail: null, dress: 0, best: null, flags: {}, guards: {}, posts: {}, piles: [], out: null, at: 0, on: false, sure: 0 };
  function N() { return PA.Net; }
  function rule() { var m = N() && N().mode; return m && m.casino ? m.casino : null; }
  function clock() { return performance.now() / 1000; }
  function touchy() { return !!(document.body && document.body.classList && document.body.classList.contains('touch')); }
  function toast(s, c) { if (PA.HUD) PA.HUD.toast(s, c || '#ffe9b0'); }
  function cue(n, x, y, v) { if (PA.CasinoSound && PA.CasinoSound.cue) PA.CasinoSound.cue(n, x, y, v); }

  // 像素小圖：一個字元一個像素
  var STAR = ['...#...', '...#...', '#######', '.#####.', '.#####.', '##...##'], CHIP = ['..####..', '.#wrrw#.', '#wrrrrw#', '#rrwwrr#', '#rrwwrr#', '#wrrrrw#', '.#wrrw#.', '..####..'];
  function pic(k, rows, cols) { if (art[k]) return art[k]; var c = document.createElement('canvas'), g, x, y; c.width = rows[0].length; c.height = rows.length; g = c.getContext('2d'); for (y = 0; y < rows.length; y++) for (x = 0; x < rows[y].length; x++) if (cols[rows[y][x]]) { g.fillStyle = cols[rows[y][x]]; g.fillRect(x, y, 1, 1); } return (art[k] = c); }
  function star(on) { return pic('star' + (on ? 1 : 0), STAR, { '#': on ? '#ffd34d' : '#4a4358' }); }
  function chip() { return pic('chip', CHIP, { '#': INK, r: '#d8323e', w: '#fff3e0' }); }

  // ================================================================== 快照、事件
  function sync(q) {
    var i, o; S.on = true; S.at = clock(); S.chips = q.c === undefined ? S.chips : q.c; S.stars = q.s || 0; S.held = q.h ? { until: S.at + q.h[0], fine: q.h[1] } : null; S.jail = q.j ? { until: S.at + q.j[0], dig: q.j[1], need: q.j[2] } : null; S.dress = q.g ? S.at + q.g : 0; S.best = q.b || S.best; if (!q.o) S.out = null;
    if (!q.d) return; S.flags = {}; for (i = 0; q.w && i < q.w.length; i++) S.flags[q.w[i][0]] = q.w[i][1]; o = S.guards; S.guards = {}; S.posts = {};
    for (i = 0; q.n && i < q.n.length; i++) { var g = q.n[i], was = o[g[0]]; S.guards[g[0]] = { post: g[1], mood: g[2], t: was && was.mood === g[2] ? was.t : S.at }; if (g[1] >= 0) S.posts[g[1]] = g[0]; if (g[2] === 1 && was && was.mood !== 1) shout[g[0]] = { s: ['站住！', '別跑！', '抓住他！', '把武器放下！'][g[0] % 4], until: S.at + 1.6 }; } S.piles = q.q || [];
  }
  var CRIME = ['在賭場裡拔武器', '用技能攻擊', '闖進員工區', '打傷人', '越獄', '打倒人', '打倒警衛', '出千', '搶劫', '拆機器'];
  var NOTE = { 1: function (n) { return '籌碼不夠，要 ' + n; }, 2: function () { return '你已經是會員了'; }, 3: function () { return '有警衛正在看著，先甩開他'; }, 4: function () { return '已經換過裝了'; }, 5: function () { return '被通緝的時候不能兌現離場'; }, 6: function (n) { S.sure = clock() + 4; return '再按一次就兌現離場，帶走 ' + n + ' 籌碼'; }, 10: function (n) { return '喝了一瓶飲料，生命 +' + n; }, 11: function (n) { return '多掉了一罐！生命 +' + n; }, 12: function () { return '飲料機把錢吞了，什麼都沒掉下來'; }, 13: function () { return '生命是滿的，不用喝'; }, 14: function (n) { return '換好裝了，' + n + ' 秒內警衛認不出你'; } };
  function posOf(id) { var l = PA.Game && PA.Game.state && PA.Game.state.ents, i; for (i = 0; l && i < l.length; i++) if (l[i].id === id) return l[i]; return null; }
  function event(e) {
    var me = e[1] === N().myId, p = PA.CasinoCrowd;
    if (e[0] === 'cp') { if (p && p.panic) p.panic(e[2], e[3]); cue('gasp', e[2], e[3]); if (me) { toast('犯規：' + CRIME[e[4]] + '　' + '★★★★★'.slice(0, e[5]), '#ff9a9e'); cue('whistle', e[2], e[3]); } return true; }
    if (e[0] === 'cu') { var A = C.areas[e[3]]; shout[e[2]] = { s: !A ? '有人請您離開，跟我來。' : '這裡要' + (A && C.RANKS[A.gate] ? C.RANKS[A.gate] + '會員' : '會員卡') + '，請跟我出來。', until: clock() + 4 }; return true; }
    if (e[0] === 'cb') { cue('cuff', e[4], e[5]); if (PA.FX) PA.FX.dust(e[4], e[5], 8, 40); if (me && PA.Casino.mapOpen) PA.Casino.close(); return true; }
    if (e[0] === 'cy') { toast(e[2] ? '付了 ' + e[3] + ' 籌碼罰金，下次小心' : '關進小黑屋 ' + e[3] + ' 秒', e[2] ? '#ffe9b0' : '#ff9a9e'); cue(e[2] ? 'cash' : 'cell'); return true; }
    if (e[0] === 'cd') { if (S.jail) { S.jail.dig = e[2]; S.jail.need = e[3]; } var b = C.doors[e[4]].leafBox; if (PA.FX) PA.FX.dust(b.x + b.w / 2, b.y - 2, 5, 26); cue('brick', b.x, b.y); if (e[2] >= e[3]) toast('磚塊挖開了，快鑽出去！', '#8fffb0'); return true; }
    if (e[0] === 'cr') { card(e[2], '走近同樣顏色的門就會打開。每局最多可以下注 50。按 N 看下一級要多少信用。' + (PA.Pit && PA.Pit.state.z.nd ? '（這台伺服器沒有資料庫，等級只在這次連線有效）' : '')); cue('stamp'); return true; }
    if (e[0] === 'cq') { S.out = { n: e[2], net: e[3], best: e[4], total: e[5] }; cue('cash'); if (PA.Pit) PA.Pit.leave(); return true; }
    if (e[0] === 'ci') { toast('撿到 ' + e[2] + ' 籌碼', '#ffd34d'); cue('cash'); return true; }
    if (e[0] === 'cx') { if (NOTE[e[2]]) toast(NOTE[e[2]](e[3]), e[2] === 1 || e[2] === 3 || e[2] === 5 || e[2] === 12 ? '#ff9a9e' : '#ffe9b0'); if (e[2] >= 10 && e[2] <= 12) cue(e[2] === 12 ? 'clunk' : 'drink'); else if (e[2] === 14) cue('cloth'); else if (e[2] < 10) cue('deny'); return true; }
    return false;
  }
  function prompt(u, key) {
    var M = rule(); if (!M || S.held || S.out) return null; var L = M.law, lv = PA.Casino.state.lv; M = M.money;
    if (u.kind === 'table' || PA.Pit && PA.Pit.prompt(u, key) !== null) return PA.Pit ? PA.Pit.prompt(u, key) : null; if (u.kind === 'desk') return lv > 0 ? null : key + '註冊會員（' + M.register + ' 籌碼）'; if (u.kind === 'coat') return key + '衣帽間（換裝、寄放武器）';
    if (u.kind === 'vend') return key + '買一瓶飲料（' + M.drink + ' 籌碼，生命 +' + M.heal + '）'; if (u.kind === 'brick') return S.jail ? key + '挖鬆動的磚（' + S.jail.dig + '／' + (S.jail.need || L.dig) + '）' : null;
    if (u.kind !== 'exit') return null; return S.stars ? '被通緝，不能兌現離場' : clock() < S.sure ? key + '再按一次，兌現離場' : key + '兌現離場（帶走 ' + S.chips + ' 籌碼）';
  }
  function frozen() { return S.on && !!(S.held || S.out || PA.Pit && PA.Pit.frozen()); }
  function sheathed(id) { return S.on && !!(S.flags[id] & 8); }
  // 警衛的狀態：1 追人、2 請人出去的時候不聊天（他們會自己喊話）；盯著看（3）、低頭（4）、站得比較近（6）照樣說話；被雇用（5）的跟著人走，算在 patrol 那邊
  function guard(post) { if (!Object.keys(S.guards).length) return undefined; var id = S.posts[post], g = id && S.guards[id], e = g && g.mood !== 1 && g.mood !== 2 && g.mood !== 5 && !shout[id] ? posOf(id) : null; return e && e.alive ? e : null; }
  // 按 F 說話的對象：最近的警衛，不管站崗還是巡邏（正在追人的除外）→ { id, post, mood }
  function closest(x, y, r) { var id, g, e, d, b = null; for (id in S.guards) { g = S.guards[id]; if (g.mood === 1) continue; e = posOf(+id); if (!e || !e.alive) continue; d = Math.hypot(e.x - x, e.y - y); if (d < r) { r = d; b = { id: +id, post: g.post, mood: g.mood }; } } return b; }
  function shouting(id) { return !!shout[id]; }
  // 巡邏的警衛（沒有固定崗位）裡離 (x, y) 最近、可以說話的那一位 → { id, mood, x, y }
  function patrol(x, y, r) { var id, g, e, d, b = null; for (id in S.guards) { g = S.guards[id]; if (g.post >= 0 && g.mood !== 5 || g.mood === 1 || g.mood === 2 || shout[id]) continue; e = posOf(+id); if (!e || !e.alive) continue; d = Math.hypot(e.x - x, e.y - y); if (d < r) { r = d; b = { id: +id, mood: g.mood, x: e.x, y: e.y }; } } return b; }

  // ================================================================== 警衛、換了裝的人
  var GUEST = ['tux', 'navy', 'tweed', 'green', 'smoke', 'red', 'violet', 'teal', 'goldie', 'mustard'], who = {};
  function actor(g, e, v, now) {
    if (!S.on || !PA.CasinoCrowd || !e.alive) return false; var G = S.guards[e.id], dg = S.flags[e.id] & 16, wear = PA.NookScene && !G ? PA.NookScene.look(e.id) : null; if (!G && !dg && !wear) return false;      // wear：V0.58 穿制服、換了衣服 if (PA.CHARACTERS.at(e.ch).id !== 'cz_guard' && G) return false;
    var look = G ? (G.post >= 0 && C.npcs[G.post].name === '警衛長' ? 'warden' : 'guard') : dg ? GUEST[e.id % GUEST.length] : wear, down = (e.fl & PA.CFG.FL.DOWN) || (e.fl & PA.CFG.FL.STUN), act = down ? 'panic' : v.moving ? (G && G.mood === 1 ? 'run' : 'walk') : G && G.mood === 1 ? 'seize' : G && G.mood === 2 ? 'point' : G && G.mood === 4 ? 'bow' : 'stand', A = K.ANIM[act], fr = K.at(act, v.moving && !down ? Math.floor((v.walk || 0) * 0.7) : Math.floor(now / A.sec + e.id)), dir = ((Math.round(e.aim / (Math.PI / 4)) % 8) + 8) % 8, area = (C.areaAt(e.x, e.y) || { id: 'hall' }).id, w = who[e.id] || (who[e.id] = {}), hit = now - v.hurtT;
    PA.CasinoCrowd.man(g, w, look, fr, dir, area, e.x, e.y); if (hit >= 0 && hit < 0.1) { g.globalAlpha = 0.6; g.fillStyle = '#ffffff'; PA.FX.pdisc(g, Math.round(e.x), Math.round(e.y), 9); g.globalAlpha = 1; } return true;
  }
  function vis(x, y, cam, vw, vh, m) { return x > cam.x - m && y > cam.y - m && x < cam.x + vw + m && y < cam.y + vh + m; }
  function ground(g, cam, vw, vh, t) {
    var i, j, q, n, x, y; if (!S.on) return;
    for (i = 0; i < S.piles.length; i++) { q = S.piles[i]; if (!vis(q[1], q[2], cam, vw, vh, 16)) continue; n = Math.min(7, 2 + Math.floor(q[3] / 12)); g.fillStyle = 'rgba(8,6,12,0.4)'; g.fillRect(q[1] - 7, q[2] + 3, 16, 5); for (j = 0; j < n; j++) g.drawImage(chip(), Math.round(q[1] - 8 + (j % 3) * 5), Math.round(q[2] - 4 + Math.floor(j / 3) * 3 - (j % 2))); if (Math.floor(t * 4 + i) % 5 === 0) { x = q[1] + 3; y = q[2] - 5; g.fillStyle = '#ffffff'; g.fillRect(x - 2, y, 5, 1); g.fillRect(x, y - 2, 1, 5); } }
    // 小黑屋牆上鬆動的磚：越挖裂得越開，挖開是一個黑洞
    for (i = 0; i < C.doors.length; i++) { q = C.doors[i]; if (q.kind !== 'brick') continue; var b = q.leafBox, d = PA.MAP.door(q.id); if (!vis(b.x, b.y, cam, vw, vh, 40)) continue; n = S.jail ? S.jail.dig : 0; y = b.y - 6; if (d && d.open) { g.fillStyle = INK; g.fillRect(b.x + 2, y, b.w - 4, b.h + 14); g.fillStyle = '#2a2622'; for (j = 0; j < 5; j++) g.fillRect(b.x + 3 + j * 6, y + (j & 1) * 2, 4, 3); continue; } g.fillStyle = '#6a625a'; g.fillRect(b.x + 5, y + 2, 10, 6); g.fillRect(b.x + 17, y + 2, 10, 6); g.fillStyle = '#8b8278'; g.fillRect(b.x + 5, y + 2, 10, 1); g.fillRect(b.x + 17, y + 2, 10, 1); g.fillStyle = INK; g.fillRect(b.x + 15, y + 1, 2, 8); for (j = 0; j < Math.min(8, Math.ceil(n / 2)); j++) { x = b.x + 5 + ((j * 7) % 20); g.fillRect(x, y + 1 + (j * 3) % 6, 3, 1); g.fillRect(x + 2, y + 2 + (j * 3) % 6, 1, 2); } }
  }
  function over(g, cam, vw, vh, t, ents) {
    var i, j, e, G, n, x, y; if (!S.on) return;
    for (i = 0; ents && i < ents.length; i++) {
      e = ents[i]; if (!e.alive || !vis(e.x, e.y, cam, vw, vh, 20)) continue; G = S.guards[e.id]; x = Math.round(e.x); y = Math.round(e.y) - 27;
      if (G) { if (G.mood === 1 && Math.floor(t * 6) & 1) { g.fillStyle = INK; g.fillRect(x - 2, y - 1, 5, 10); g.fillStyle = '#ff3b46'; g.fillRect(x - 1, y, 3, 5); g.fillRect(x - 1, y + 6, 3, 2); } continue; }
      n = S.flags[e.id] & 7; if (!n) continue; for (j = 0; j < n; j++) { g.fillStyle = INK; g.fillRect(x - n * 4 + j * 8, y - 1, 9, 8); } for (j = 0; j < n; j++) g.drawImage(star(!(S.chased && e.me && Math.floor(t * 5) & 1)), x - n * 4 + j * 8 + 1, y);
    }
  }
  function overlay(og, k, cam, w) { var id, e, q, t = clock(), px = Math.max(11, Math.round(k * 3.9)); for (id in shout) { q = shout[id]; if (t > q.until) { delete shout[id]; continue; } e = posOf(+id); if (e && e.alive && PA.CasinoCrowd) PA.CasinoCrowd.bubble(og, (e.x - cam.x) * k, (e.y - 24 - cam.y) * k, px, '', q.s, 0, w, false); } }

  // ================================================================== 右上角、面板
  function mk(tag, cls, parent, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; if (parent) parent.appendChild(n); return n; }
  function num(n) { return PA.Pit ? PA.Pit.num(n) : String(n); }
  function text(n, s) { if (n.textContent !== s) n.textContent = s; }
  function button(parent, label, f) { var b = mk('button', '', parent, label); b.type = 'button'; ['mousedown', 'touchstart'].forEach(function (n) { b.addEventListener(n, function (e) { e.stopPropagation(); if (n === 'touchstart') { e.preventDefault(); f(); } }); }); b.addEventListener('click', function (e) { e.stopPropagation(); f(); }); return b; }
  function build(box) {
    var hud = document.getElementById('hud'), stage = document.getElementById('stage'), r; if (el || !box || !hud || !stage) return el; el = {}; r = mk('div', 'cz-cash', null); box.insertBefore(r, box.children[1] || null); el.chip = mk('canvas', '', r); el.chip.width = el.chip.height = 8; el.chip.getContext('2d').drawImage(chip(), 0, 0); el.n = mk('b', '', r, '0'); el.stars = mk('canvas', 'cz-stars', r); el.stars.width = 44; el.stars.height = 7;
    el.info = mk('div', 'panel hidden', hud); el.info.id = 'casino-info'; el.held = mk('div', 'panel hidden', stage); el.held.id = 'casino-held'; el.heldB = mk('b', '', el.held, '被警衛抓住了'); el.heldT = mk('p', '', el.held, ''); r = mk('div', 'cz-pick', el.held); el.pay = button(r, '', function () { pick(1); }); el.cell = button(r, '', function () { pick(0); });
    el.card = mk('div', 'panel hidden', stage); el.card.id = 'casino-card'; el.cardC = mk('canvas', '', el.card); el.cardC.width = 13; el.cardC.height = 9; el.cardT = mk('b', '', el.card, ''); el.cardP = mk('p', '', el.card, ''); el.card.addEventListener('mousedown', function (e) { e.stopPropagation(); el.card.classList.add('hidden'); });
    el.out = mk('div', 'panel hidden', stage); el.out.id = 'casino-out'; el.outT = mk('b', '', el.out, ''); el.outP = mk('p', '', el.out, ''); r = mk('div', 'cz-pick', el.out); el.again = button(r, '再玩一次', function () { S.out = null; N().casino(['again', 1]); }); button(r, '回大廳', function () { S.out = null; hide(); if (PA.HUD) PA.HUD.leave(); }); return el;
  }
  function pick(n) { if (S.held && (!n || S.chips >= S.held.fine)) N().casino(['fine', n]); }
  function key(i) { if (!S.on || !S.held || i > 1) return false; pick(i ? 0 : 1); return true; }
  function card(lv, note) { if (!el) return; text(el.cardP, note || ''); var g = el.cardC.getContext('2d'); g.clearRect(0, 0, 13, 9); g.drawImage(PA.Casino.cardImg(lv), 0, 0); text(el.cardT, '你現在是' + C.RANKS[lv] + '會員'); el.card.classList.remove('hidden'); el.cardAt = clock() + 5 + lv * 0.4; el.card.className = 'panel lv' + lv; }
  function update(t, box) {
    if (!S.on || !build(box)) return; var now = clock(), i, g, sig, s = [], M = rule(), id; if (!M) return; S.chased = false; for (id in S.guards) if (S.guards[id].mood === 1) S.chased = true;
    text(el.n, num(S.chips)); sig = S.stars + (S.stars && S.chased && Math.floor(t * 4) & 1 ? 'b' : ''); if (sig !== el.sig) { el.sig = sig; g = el.stars.getContext('2d'); g.clearRect(0, 0, 44, 7); for (i = 0; i < 5; i++) g.drawImage(star(i < S.stars && sig.length === 1), i * 9, 0); }
    if (S.jail) s.push('小黑屋：還要 ' + Math.max(0, Math.ceil(S.jail.until - now)) + ' 秒'); if (S.dress > now) s.push('換裝中：' + Math.ceil(S.dress - now) + ' 秒'); if (S.stars && !S.jail && !S.held) s.push(S.chased ? '警衛在追你' : '躲開警衛的視線，每 ' + M.law.calm + ' 秒少一顆星'); if (PA.Nook) PA.Nook.info(s); if (PA.Lounge) PA.Lounge.info(s); el.info.classList.toggle('hidden', !s.length); text(el.info, s.join('　'));
    el.held.classList.toggle('hidden', !S.held); if (S.held) { id = PA.Casino.state.lv; text(el.heldB, id === 5 || id === 6 ? '警衛請你到旁邊談談' : id === 11 ? '警衛長：「老闆問，您今晚還好嗎？」' : id >= 7 ? '「抱歉，這一次得請您配合。」' : '被警衛抓住了'); text(el.heldT, '通緝 ' + S.stars + ' 顆星，罰金 ' + S.held.fine + ' 籌碼。' + Math.max(0, Math.ceil(S.held.until - now)) + ' 秒後自動決定。'); text(el.pay, (touchy() ? '' : '1　') + '付 ' + S.held.fine + ' 籌碼' + (S.chips < S.held.fine ? '（不夠）' : '')); el.pay.disabled = S.chips < S.held.fine; text(el.cell, (touchy() ? '' : '2　') + '進小黑屋 ' + M.law.jail + ' 秒'); }
    if (el.cardAt && now > el.cardAt) { el.cardAt = 0; el.card.classList.add('hidden'); } el.out.classList.toggle('hidden', !S.out); if (S.out) { text(el.outT, S.out.net >= 0 ? '這一趟淨賺 ' + num(S.out.net) + ' 籌碼' : '這一趟淨賠 ' + num(-S.out.net) + ' 籌碼'); text(el.outP, '兌現了 ' + num(S.out.n) + '。最高一趟淨賺 ' + num(S.out.best) + '，一共' + (S.out.total >= 0 ? '淨賺 ' : '淨賠 ') + num(Math.abs(S.out.total)) + '。'); id = PA.Net.loadout && PA.Net.loadout.c; text(el.again, '再玩一次（' + num(PA.GAMBLE.RULES.start[id] || PA.GAMBLE.RULES.start.other) + ' 籌碼）'); }
  }
  function hide() { if (el) ['info', 'held', 'card', 'out'].forEach(function (k) { el[k].classList.add('hidden'); }); }
  function reset() { S.on = false; S.chips = 0; S.stars = 0; S.held = S.jail = S.out = null; S.dress = 0; S.best = null; S.flags = {}; S.guards = {}; S.posts = {}; S.piles = []; S.sure = 0; shout = {}; hide(); }
  PA.CasinoLaw = { sync: sync, event: event, prompt: prompt, update: update, actor: actor, sheathed: sheathed, ground: ground, over: over, overlay: overlay, frozen: frozen, key: key, guard: guard, patrol: patrol, closest: closest, shouting: shouting, hide: hide, reset: reset, card: card, state: S };
})();
