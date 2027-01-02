/*
 * PIXEL ARENA - 介面：主畫面的加入表單、HUD、排行榜、擊殺訊息、連段、回合結算、設定面板
 * 玩家暱稱一律用 textContent 寫入，不會被當成 HTML。
 * 這裡顯示的每個數字都來自伺服器的快照或事件（由 game.js 傳進來），沒有任何假資料。
 */
(function () {
  'use strict';
  var PA = window.PA, CFG = PA.CFG, W = PA.WEAPONS;
  function $(id) { return document.getElementById(id); }
  var el = {}, last = {}, toastTimer = null, bannerTimer = null, toastQ = [], comboTimer = null, hurtAlpha = 0, armorHitT = 0, infoT = 0, handlers = {};
  var JOIN_TEXT = '快速加入', JOINING_TEXT = '加入中…', joinText = JOIN_TEXT, joining = false;      // joining：按了進場、還在等
  var SKILL_KEYS = ['Q', 'E', 'C'];      // 角色的主動技能（V0.7 起；數量看角色）
  var REASON = { time: '時間到', score: '達到目標分數', sequence: '完成全部武器輪替', wiped: '全員倒下', slain: '打倒 Boss', overtime: '延長賽', admin: '管理員結束了這一局' };

  function set(id, v) { if (last[id] !== v) { last[id] = v; el[id].textContent = v; } }
  function width(id, frac) { var v = Math.round(Math.max(0, Math.min(1, frac)) * 1000) / 10; if (last[id + 'w'] !== v) { last[id + 'w'] = v; el[id].style.width = v + '%'; } }
  function cls(node, name, on) { if (node && node.classList.contains(name) !== on) node.classList.toggle(name, on); }
  function weaponName(w) { return W[w] ? W[w].name : '?'; }
  function skillDef(id) { return (id && PA.SKILLS && PA.SKILLS[id]) || null; }
  function throwDef(code) {
    var T = PA.THROWABLES || {}, k;
    for (k in T) if (T[k].code === code) return T[k];
    return null;
  }
  function clock(sec) { var s = Math.max(0, Math.ceil(sec)), m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; }

  // 圖示：優先用 Sprites.drawIcon（武器、技能、投擲物都有專屬圖），沒有的話退回把武器圖直接畫上去
  function drawIcon(canvas, kind, id) {
    var S = PA.Sprites;
    if (S.drawIcon) { try { S.drawIcon(canvas, kind, id); return; } catch (e) { /* 退回下面的畫法 */ } }
    var g = canvas.getContext('2d'), idx = -1;
    g.imageSmoothingEnabled = false; g.clearRect(0, 0, canvas.width, canvas.height);
    if (kind === 'weapon') idx = typeof id === 'number' ? id : -1;
    else if (kind === 'skill' && skillDef(id)) idx = skillDef(id).w;
    else if (kind === 'cskill') return;
    else if (kind === 'throw' && PA.THROWABLES && PA.THROWABLES[id]) idx = PA.THROWABLES[id].w;
    var s = S.weapons && S.weapons[idx], img = s && s.img;
    if (!img) return;
    if (img.width > canvas.width - 2) {            // 太長的武器斜著放
      g.save(); g.translate(canvas.width / 2, canvas.height / 2); g.rotate(-Math.PI / 4);
      g.drawImage(img, -Math.round(img.width / 2), -Math.round(img.height / 2)); g.restore();
    } else g.drawImage(img, Math.round((canvas.width - img.width) / 2), Math.round((canvas.height - img.height) / 2));
  }

  function td(tr, text, c) { var d = document.createElement('td'); d.textContent = text; if (c) d.className = c; tr.appendChild(d); return d; }

  // 武器欄：只在清單變了的時候重建
  function buildSlots(list) {
    var box = el['hud-slots']; box.textContent = '';
    cls(box, 'many', list.length > 9);
    for (var i = 0; i < list.length; i++) {
      var w = list[i], d = document.createElement('div'); d.className = 'slot'; d.title = weaponName(w);
      var c = document.createElement('canvas'); c.width = 20; c.height = 20; drawIcon(c, 'weapon', w);
      var n = document.createElement('span'); n.textContent = i < 9 ? String(i + 1) : '';
      d.appendChild(c); d.appendChild(n); box.appendChild(d);
    }
  }

  // 角色被動（血宴）的面板：換角色時重建一次。層數條上的刻度 = 各項增益的門檻（金色那一條 = 角色技能要幾層）；
  // 下面一排是每一項增益（沒到門檻是暗的）和目前有的減益。
  var BUFF_COL = ['#e5484d', '#ff6b7a', '#f2c037', '#c8102e'], DEBUFF_COL = ['#6a7186', '#74389f', '#b0162a', '#b0162a'];
  var bloodChips = [];
  function buildBlood(P, skill) {
    var ticks = el['hud-blood-ticks'], box = el['hud-blood-states'], i, t, s;
    ticks.textContent = ''; box.textContent = ''; bloodChips = [];
    el['hud-blood-name'].textContent = P.stack || P.name;
    el['hud-blood-max'].textContent = '/' + P.max;
    el['hud-blood'].title = P.name + (P.desc ? '：' + P.desc : '');
    drawIcon(el['hud-blood-icon'], 'passive', P.kind);
    for (i = 0; i < P.buffs.length; i++) { t = document.createElement('i'); t.style.left = (P.buffs[i].at / P.max * 100) + '%'; ticks.appendChild(t); }
    if (skill && skill.cost) { t = document.createElement('i'); t.className = 'cost'; t.style.left = (skill.cost / P.max * 100) + '%'; ticks.appendChild(t); }
    for (i = 0; i < P.buffs.length; i++) {
      s = document.createElement('span'); s.className = 'buff' + (P.buffs[i].keep ? ' keep' : ''); s.textContent = P.buffs[i].at + ' ' + P.buffs[i].name; s.title = (P.buffs[i].desc || '') + (P.buffs[i].keep ? '（到過一次就保留到死亡）' : '');
      box.appendChild(s); bloodChips.push({ node: s, bit: 1 << i, col: BUFF_COL[i] });
    }
    for (i = 0; i < P.debuffs.length; i++) {
      s = document.createElement('span'); s.className = 'debuff'; s.textContent = P.debuffs[i].name; s.title = P.debuffs[i].desc || '';
      box.appendChild(s); bloodChips.push({ node: s, bit: 1 << (4 + i), col: DEBUFF_COL[i] });
    }
  }

  /*
   * V0.12（魅魔這一類）。這裡只看角色資料的欄位（craving / noble / abject / charm、技能的 kind），不看角色 id。
   * 快照給自己的欄位（格式見 server/succubus.js 開頭）：cv [第幾階, 用主動技能擊殺幾人, 離下一階還差幾人]、cz [被魅惑還剩幾秒, 誰]、aj、bw、ed、eb [還剩幾秒, 加成 %]、hz、ds。
   * game.js 有放進 s 就用 s 的，沒有就直接讀 Net.me（兩邊是同一份伺服器資料）。
   * 對戰畫面只顯示被動 noble 的「狀態名」（noble.state），不顯示它的名稱（noble.name）——使用者指定的。
   */
  var LURE_ROWS = ['dc', 'cz', 'pn', 'tg', 'cl', 'eb', 'sd', 'ty', 'fl', 'ds', 'aj', 'bw', 'ed', 'hx', 'bd', 'hf', 'fc', 'fo', 'ft', 'fs', 'fp', 'vx', 'bq', 'br', 'bz', 'bp', 'vn', 'vs', 'dr', 'ra', 'rb', 'rc', 'rd', 're', 'rf', 'km', 'kd', 'kf', 'kc', 'ke', 'kl', 'kt', 'mo', 'nh', 'hh', 'gr', 'hy', 'nt', 'rg', 'sg', 'se', 'lg', 'yj', 'ys', 'yb'], STAGE_NUM = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ', 'Ⅶ'], stageUpTimer = null, lureSrcN = -1, lureSrcC = null;
  function lureF(s, key) { if (s && s[key] !== undefined && s[key] !== null) return s[key]; var mm = PA.Net && PA.Net.me; return mm && mm[key] !== undefined ? mm[key] : null; }
  // 全隊的寶珠（V0.68）：隊裡有人有寶珠、或自己是如意的時候才出現；一個人一格：名字、剩多少、高山流水的秒數
  function jadeHud(s) {
    var box = el['hud-jade'], list = el['hud-jade-list'], t = s.qin && s.qin.team, sig = t ? JSON.stringify(t) : ''; if (!box || !list || last.jade === sig) return; last.jade = sig;
    cls(box, 'hidden', !t); if (!t) return; list.textContent = '';
    t.forEach(function (r) {
      var c = document.createElement('span'), n = document.createElement('i'), b = document.createElement('b'), bar = document.createElement('u'), f = document.createElement('s');
      c.className = 'jd' + (r[4] ? ' me' : '') + (r[1] > 0 ? '' : ' none'); n.textContent = r[0]; b.textContent = (r[1] > 0 ? r[1] : '—') + (r[3] > 0 ? '　免控' + Math.ceil(r[3]) : ''); f.style.width = (r[2] > 0 ? Math.round(r[1] / r[2] * 100) : 0) + '%'; c.title = r[0] + '：寶珠 ' + r[1] + (r[3] > 0 ? '，高山流水還剩 ' + Math.ceil(r[3]) + ' 秒' : '');
      bar.appendChild(f); c.appendChild(n); c.appendChild(b); c.appendChild(bar); list.appendChild(c);
    });
  }
  function secs(v) { return (Math.round(Math.max(0, v) * 10) / 10).toFixed(1) + ' 秒'; }
  function pctOf(v) { return Math.round(v * 100) + '%'; }
  // 第 n 階叫什麼（角色資料有寫就用它的，例如「第二階段」）
  function stageName(C, n) { var t = C && C.tiers ? C.tiers[n - 1] : null; return t && t.name ? t.name : '第 ' + n + ' 階段'; }
  // 被動 craving 現在第幾階（沒有這個被動 = 0）
  function stageOf(s) { var cv = s && s.char && s.char.craving ? lureF(s, 'cv') : null; return cv ? (cv[0] | 0) : 0; }
  // 這把武器是不是還被階段鎖著（V0.12：角色資料的 stageLocks）
  function stageLocked(ch, wid, stage) { return !!ch && !!ch.stageLocks && !!PA.CHARACTERS.stageWeaponOpen && !PA.CHARACTERS.stageWeaponOpen(ch, wid, stage); }
  // 第二套技能組是不是還鎖著（有 Net.setOpen 就問它，沒有就照階段自己算）
  function setLocked(ch, stage) {
    if (!ch || !ch.sets || !(ch.sets.lockStage > 0 || ch.sets.lockTears > 0)) return false;
    var N = PA.Net;
    try { if (N && typeof N.setOpen === 'function') return !N.setOpen(); } catch (e) { /* 照階段自己算 */ }
    return PA.CHARACTERS.setOpen ? !PA.CHARACTERS.setOpen(ch, stage) : false;
  }
  // 狀態那幾行的名字和數字從哪個角色的資料讀：有指定是誰（魅惑我的人）就看他的角色，不然找清單裡第一個有那些欄位的角色；都沒有就用預設的字
  function lureSrc(byId) {
    var C = PA.CHARACTERS, N = PA.Net, r = byId && N && N.roster ? N.roster[byId] : null, c = r && C.at ? C.at(r.ch || 0) : null;
    if (c && c.charm) return c;
    if (lureSrcN !== C.list.length) {
      lureSrcN = C.list.length; lureSrcC = null;
      for (var i = 0; i < C.list.length; i++) if (C.list[i].charm || C.list[i].abject) { lureSrcC = C.list[i]; break; }
    }
    return lureSrcC;
  }
  var NO_YL = [0, 0, 0, 0, 0, 0];
  function lureRow(key, on, name, more, time, title) {
    var row = el['hud-lure-' + key]; if (!row) return;
    var sig = on ? name + '|' + more + '|' + time : '';
    if (last['lr' + key] === sig) return;
    last['lr' + key] = sig;
    cls(row, 'hidden', !on);
    if (on) { el['hud-lure-' + key + '-n'].textContent = name; el['hud-lure-' + key + '-m'].textContent = more; el['hud-lure-' + key + '-t'].textContent = time; row.title = title || name; }
  }

  // ---- V0.16（魔彈射手這一類）：像素圖在 hexart.js。鎖鏈蓋在技能圖示上（第一次要用才加一層 canvas）；f 見 PA.HexArt.chains
  function putPix(cv, list) {                             // list = [[圖, x], …]
    var g = cv.getContext('2d'), i, im;
    g.clearRect(0, 0, cv.width, cv.height);
    for (i = 0; i < list.length; i++) { im = g.createImageData(list[i][0].w, list[i][0].h); im.data.set(list[i][0].d); g.putImageData(im, list[i][1], 0); }
  }
  function chainOn(i, f) {
    var box = el['hud-skill-icon-' + i].parentNode, cv = el['chain' + i];
    if (f === null) { if (cv) cls(cv, 'hidden', true); return; }
    if (!cv) { cv = el['chain' + i] = document.createElement('canvas'); cv.width = cv.height = 28; cv.className = 'chain'; box.appendChild(cv); }
    cls(cv, 'hidden', false); putPix(cv, [[PA.HexArt.chains(f), 0]]);
  }
  // ---- V0.17（皮行者這一類）：剝來的皮。s.wr = [狀態（0 沒有、1 收著、2 穿著、3 正在穿）, 還剩幾秒, 角色編號, 名字, 冷卻]
  function skinHud(s, width) {
    if (!el['hud-skin']) return;
    var K = (s.char && s.char.guise && s.wr) ? s.char.guise : null, w = s.wr, key = K ? s.char.id : '', sig, st, c;
    if (last.skC !== key) { last.skC = key; last.skS = ''; cls(el['hud-skin'], 'hidden', !K); if (K) el['hud-skin'].title = s.char.flay.name + '：' + s.char.flay.desc; }
    if (!K) return;
    st = s.alive ? w[0] : 0; sig = st + '|' + w[2] + '|' + w[3] + '|' + (st === 2 ? w[1].toFixed(1) : (st === 1 ? Math.round(w[1]) : ''));
    if (last.skS !== sig) {
      last.skS = sig; c = st ? PA.CHARACTERS.at(w[2]) : null;
      if (last.skI !== (c ? c.id : '-')) { last.skI = c ? c.id : '-'; if (c) drawIcon(el['hud-skin-icon'], 'char', c.id); else drawIcon(el['hud-skin-icon'], 'passive', 'flay'); }
      el['hud-skin-name'].textContent = c ? (w[3] || c.name) : '沒有皮';
      el['hud-skin-note'].textContent = st === 2 ? w[1].toFixed(1) + ' 秒' : (st === 3 ? '穿上中…' : (st === 1 ? '收著・' + Math.round(w[1]) + ' 秒' : (s.alive ? '擊殺就能剝下' : '')));
      cls(el['hud-skin'], 'on', st === 2); cls(el['hud-skin'], 'low', st === 2 && w[1] <= 5); cls(el['hud-skin'], 'none', !st);
    }
    width('hud-skin-bar', st ? Math.min(1, (st === 3 ? K.duration : w[1]) / K.duration) : 0);
  }
  // ---- V0.21（聖誕魔人這一類）：存了幾個禮物。s.yu = [幾個, 拆到還剩幾秒]。好壞連伺服器都沒有送過來，畫出來每一個都一樣
  function giftHud(s, width) {
    var box = el['hud-gifts'], G = s.char && s.char.gifts && s.yu ? s.char.gifts : null, key = G ? s.char.id : '', n, i, l, tc, sig;
    if (!box) return;
    if (last.gfC !== key) { last.gfC = key; last.gfS = ''; cls(box, 'hidden', !G); if (G) { box.title = G.name + '：' + G.desc; el['hud-gifts-name'].textContent = G.name; } }
    if (!G) return;
    n = s.alive ? s.yu[0] : 0; tc = !!(PA.Touch && PA.Touch.active); sig = n + '|' + tc + '|' + (s.yu[1] > 0 ? 1 : 0) + '|' + s.alive;
    if (last.gfS !== sig) {
      last.gfS = sig;
      if (PA.YuleArt) {
        for (l = [], i = 0; i < G.max; i++) { var P = PA.YuleArt.box(0), k; if (i >= n) for (k = 0; k < P.d.length; k += 4) if (P.d[k + 3]) { P.d[k] = P.d[k + 1] = 46; P.d[k + 2] = 58; } l.push([P, i * 17]); }
        el['hud-gifts-pips'].width = G.max * 17 - 2; putPix(el['hud-gifts-pips'], l);
      }
      el['hud-gifts-note'].textContent = s.yu[1] > 0 ? '正在拆…' : (n ? 'X 打開　R 放在地上' : (s.alive ? '擊殺就能得到一個' : '')); cls(box, 'has', n > 0);
    }
    width('hud-gifts-bar', s.yu[1] > 0 ? 1 - s.yu[1] / G.open : 0);
  }
  // ---- V0.27（巫女這一類）：供奉幾層、現在是哪一組、下一招有沒有神明回應。s.of = 幾層、s.mm 見 game.js
  function offerHud(s, width) {
    var box = el['hud-offer'], K = s.char && s.char.offering ? s.char.offering : null, key = K ? s.char.id : '', n, set2, sig, i, l, full;
    if (!box) return;
    if (last.ofC !== key) { last.ofC = key; last.ofS = ''; last.ofF = false; cls(box, 'hidden', !K); if (K) { box.title = K.name + '：' + K.desc; el['hud-offer-name'].textContent = '供奉'; drawIcon(el['hud-offer-icon'], 'passive', 'offering'); } }
    if (!K) return;
    n = s.alive ? s.of || 0 : 0; set2 = s.gi === 1 || s.gi === true; full = n >= K.max; sig = n + '|' + set2;
    if (last.ofS !== sig) {
      last.ofS = sig;
      if (PA.MikoArt) { for (l = [], i = 0; i < K.max; i++) l.push([PA.MikoArt.pip(i < n ? (full ? 2 : 1) : 0, set2), i * 8]); el['hud-offer-pips'].width = K.max * 8 - 1; putPix(el['hud-offer-pips'], l); }
      el['hud-offer-set'].textContent = s.char.sets ? s.char.sets.list[set2 ? 1 : 0].name : ''; cls(box, 'ara', set2); cls(box, 'full', full);
      el['hud-offer-note'].textContent = full ? '神明回應：下一個技能' : n + '／' + K.max;
      if (full && !last.ofF && PA.Audio) PA.Audio.play('answer', undefined, undefined, undefined, 0.35);
      last.ofF = full;
    }
  }
  // ---- V0.33（福爾圖娜這一類）：只有自己看得到的小輪盤——下一條線、下一個擊殺獎勵、下一次道破封哪一格；下面一排是現在連著誰。s.fate 見 destiny.js 的 hudOf
  function fateHud(s, width) {
    var box = el['hud-fate'], D = PA.Destiny, K = s.char && s.char.foresee && s.fate && s.fate.fn ? s.char : null, key = K ? K.id : '', f, sig, i, l, C = PA.CHARACTERS, n, t;
    if (!box || !D) return;
    if (last.ftC !== key) { last.ftC = key; last.ftS = last.ftL = ''; last.ftT = 0; cls(box, 'hidden', !K); if (K) box.title = K.foresee.name + '：' + K.foresee.desc; }
    if (!K) return;
    f = s.fate.fn; sig = f[0] + ',' + f[1] + ',' + f[2];
    if (last.ftS !== sig) {
      if (last.ftS) last.ftT = 0.6;                          // 換了一個結果：輪盤轉一下
      last.ftS = sig;
      el['hud-fate-line'].textContent = D.lineName(f[0]); cls(box, 'silver', f[0] === C.fate.SILVER);
      el['hud-fate-boon'].textContent = C.fateNames[f[1]]; el['hud-fate-boon'].title = C.fateNote(K, f[1]); D.boonTo(el['hud-fate-bicon'], f[1]);
      el['hud-fate-seal'].textContent = D.slotName(f[2]);
      last.ftD = -1;
    }
    if (last.ftT > 0) last.ftT = Math.max(0, last.ftT - (s.dt || 0));
    n = Math.round((last.ftT / 0.6) * (last.ftT / 0.6) * 20);
    if (last.ftD !== n) { last.ftD = n; D.dialTo(el['hud-fate-dial'], 24 - n, f[0]); }
    for (l = [], i = 0; i < s.fate.ties.length; i++) { t = s.fate.ties[i]; l.push(D.lineName(t[1]) + '　' + (t[0] === PA.Net.myId ? '自己' : nameOf(t[0])) + '　' + Math.ceil(t[2]) + ' 秒'); }
    sig = l.join('\n') || (s.alive ? (f[4] === 1 ? (s.fate.cov ? '' : '右鍵射出盟約，和一名敵人結盟') : (f[4] === 2 ? '右鍵把線繞在自己身上' : '射中隊友就能連結')) : '');
    if (last.ftL !== sig) { last.ftL = sig; el['hud-fate-ties'].textContent = sig; cls(el['hud-fate-ties'], 'on', l.length > 0); }
  }
  // ---- V0.43（魅影這一類）：下一把武器、九種武器命中過哪幾種、面具還剩多少、幾層加護、神明指定了誰。s.masq 見 masque.js 的 hudOf
  function nineLeft(got) { var n = 9, i; for (i = 0; i < 9; i++) if (got & (1 << i)) n--; return n; }
  function slideCost(s) { return (PA.Net && PA.Net.eq ? PA.Net.eq.drainMult : 1) * Math.pow(1 - s.char.grace.stamina, s.masq ? s.masq.bless : 0); }
  function masqHud(s, width) {
    var box = el['hud-masq'], Q = PA.Masque, m = s.masq, K = s.char && s.char.fickle && m && m.on ? s.char : null, key = K ? K.id : '', i, sig, g, n;
    if (!box || !Q) return;
    if (last.mqC !== key) { last.mqC = key; last.mqG = last.mqN = last.mqP = last.mqS = undefined; cls(box, 'hidden', !K); if (K) box.title = K.fickle.name + '：' + K.fickle.desc; }
    if (!K) return;
    if (last.mqN !== m.next) { last.mqN = m.next; Q.iconTo(el['hud-masq-next'], m.next); el['hud-masq-name'].textContent = m.next < 0 ? '看不到' : Q.formAt(m.next).name; cls(box, 'blind', m.next < 0); }
    if (last.mqG !== m.got) {
      n = 0; for (i = 0; i < 9; i++) if (m.got & (1 << i)) n++;
      if (last.mqG === undefined) for (i = 0; i < 9; i++) Q.iconTo(box.querySelectorAll('#hud-masq-nine canvas')[i], i);
      g = box.querySelectorAll('#hud-masq-nine canvas'); for (i = 0; i < 9; i++) cls(g[i], 'on', !!(m.got & (1 << i))); cls(box, 'full', n === 9); if (n === 9 && last.mqG !== undefined && PA.Audio) PA.Audio.play('phready', undefined, undefined, undefined, 0.6);
      last.mqG = m.got; el['hud-masq-count'].textContent = n === 9 ? 'Furioso 可以用了' : n + '／9';
    }
    sig = m.prey + '|' + m.bless; if (m.prey === -1 && last.mqP) sig = last.mqP.split('|')[0] + '|' + m.bless;
    if (last.mqP !== sig) {
      var old = last.mqP ? +last.mqP.split('|')[0] : 0, now0 = +sig.split('|')[0]; last.mqP = sig;
      el['hud-masq-prey'].textContent = now0 > 0 ? (nameOf(now0) || (PA.Net.roster[now0] ? PA.CHARACTERS.at(PA.Net.roster[now0].ch).name : '')) : '—'; el['hud-masq-bless'].textContent = '×' + m.bless; cls(el['hud-masq-bless'], 'on', m.bless > 0);
      if (now0 > 0 && now0 !== old && s.alive) PA.HUD.toast('神明指定了：' + el['hud-masq-prey'].textContent, '#f0c24a');
    }
    sig = m.scar ? 'x' : String(m.mask); if (last.mqS !== sig) { last.mqS = sig; cls(box, 'scar', m.scar); el['hud-masq-mask'].textContent = m.scar ? K.mask.scarName : '面具 ' + m.mask; width('hud-masq-bar', m.scar ? 0 : m.mask / Math.max(1, K.mask.armor)); }
  }
  // ---- V0.51（女妖這一類）：輓歌手稿。每得到一層淚水多寫一行，換階段時整頁翻過去。s.elegy 見 elegy.js 的 hudOf
  var ELEGY = ['今夜有人沒有回家', '燈還亮著，門沒有關', '我數過所有的名字', '數到一半，雨停了', '白的蝶停在他手上', '黑的蝶停在他心口', '花留給還醒著的人', '土留給我', '我哭的時候，誰都別應', '因為下一個名字是你'];
  // 背面（第二組技能，V0.53）：字是倒過來寫的
  var VERSO = ['這首歌從未唱過', '我不在此處', '你們會活著', '安靜，聽'];
  function elegyHud(s) {
    var box = el['hud-elegy'], m = s.elegy, T = s.char && s.char.tears, on = !!(box && T && m && m.on), i, d, st, from, sig, back = !!s.gi; if (!box) return;
    if (last.elOn !== on) { last.elOn = on; cls(box, 'hidden', !on); last.elN = last.elS = last.elF = undefined; if (on) box.title = T.name + '：' + T.desc; } if (!on) return;
    st = T.stages[m.stage]; from = st.at;
    if (last.elN !== m.tears || last.elB !== back) {
      var flip = (last.elS !== undefined && last.elS !== m.stage) || (last.elB !== undefined && last.elB !== back), more = !back && last.elB === back && last.elN !== undefined && m.tears > last.elN; last.elN = m.tears; last.elS = m.stage; last.elB = back; cls(box, 'back', back);
      el['hud-elegy-name'].textContent = back ? s.char.sets.list[1].name : st.name; el['hud-elegy-n'].textContent = m.tears + '／' + T.max; d = el['hud-elegy-lines']; while (d.firstChild) d.removeChild(d.firstChild);
      if (back) VERSO.forEach(function (v) { var p1 = document.createElement('p'); p1.textContent = v; d.appendChild(p1); });
      else for (i = Math.max(1, from); i <= m.tears; i++) { var p = document.createElement('p'); p.textContent = ELEGY[i - 1] || ''; if (i === m.tears && more) p.className = 'new'; d.appendChild(p); }      // 這一頁：從這個階段的第一行開始
      if (!m.tears) { p = document.createElement('p'); p.className = 'blank'; p.textContent = '（還沒有人寫下第一行）'; d.appendChild(p); }
      cls(box, 'full', m.tears >= T.max); if (flip) { var pg = el['hud-elegy-page']; pg.classList.remove('flip'); void pg.offsetWidth; pg.classList.add('flip'); }      // 整頁翻過去
    }
    sig = (m.tears >= T.max ? 'x' : '') + (m.next ? 'd' : 'l') + m.bursts + '|' + m.horde; if (last.elF !== sig) { last.elF = sig; el['hud-elegy-next'].textContent = '下一發：' + (m.next ? '死蝶' : '生蝶'); cls(el['hud-elegy-next'], 'dead', !!m.next); el['hud-elegy-burst'].textContent = m.tears >= T.max ? 'X 翻面' : '引爆 ' + m.bursts + '／' + T.bursts + (m.horde ? '　喪屍 ' + m.horde + '／' + T.horde : ''); }
  }
  // ---- V0.47（樂團指揮）：指揮台還剩多少、正在演奏哪一首、一排樂譜（V0.48）、建議；慢板的時候另外一塊「全場的生命」。s.mae 見 ensemble.js 的 hudOf
  function maeHud(s, width) {
    var box = el['hud-mae'], Q = PA.Ensemble, m = s.mae, on = !!(box && Q && m && m.on && s.alive), sig, i, p, k;
    if (!box || !Q) return;
    if (last.maeOn !== on) { last.maeOn = on; cls(box, 'hidden', !on); if (on) box.title = s.char.aux ? s.char.aux.name + '：' + s.char.aux.desc : ''; }
    if (on) {
      k = m.play ? Q.songOf(m.play) : null;
      sig = m.cast > 0 ? '從頭再奏' : k ? '♪ ' + k.en : m.ph === 1 ? '指揮台　可以演奏' : m.ph === 0 ? '指揮台升起中' : '不在指揮台上'; if (last.maeN !== sig) { last.maeN = sig; el['hud-mae-name'].textContent = sig; }
      sig = m.cast > 0 ? secs(m.cast) : k ? secs(m.playLeft) : m.ph === 0 ? secs(m.left) : ''; if (last.maeT !== sig) { last.maeT = sig; el['hud-mae-time'].textContent = sig; }
      width('hud-mae-bar', m.ph >= 0 ? m.hp / Math.max(1, m.max) : 0); cls(box, 'weak', m.ph === 1 && m.hp < m.max * 0.3); cls(box, 'off', m.ph < 0);
      // 一排樂譜：用過的劃掉、正在演奏的亮著寫剩幾秒、下一首有框、還鎖著的是暗的
      sig = m.nx + '|' + (m.play || 0) + '|' + Math.ceil(m.playLeft || 0) + '|' + (m.cast > 0 ? 1 : 0); if (last.maeS !== sig) {
        last.maeS = sig; p = el['hud-mae-score'].children;
        for (i = 0; i < 5; i++) {
          var n5 = i + 1, now5 = i < 3 ? m.play === n5 : i === 3 ? m.cast > 0 : m.play === 4, used = !now5 && (m.nx === 5 ? false : m.play === 4 || i === 4 ? false : i < 3 ? n5 < m.nx : false), next = !now5 && (m.nx === 5 ? i === 4 || i === 0 : i < 4 && n5 === m.nx);
          p[i].className = (now5 ? 'now' : used ? 'used' : next ? 'next' : 'lock');
          p[i].textContent = 'QECRV'.charAt(i) + (now5 && i !== 3 ? ' ' + Math.ceil(m.playLeft) : '');
        }
      }
      sig = m.ph !== 1 || m.cast > 0 ? '' : m.nx === 5 ? '短按 V 返始詠嘆調　長按 V 下台' : m.wait > 0.05 ? (m.nx === 4 ? 'R 還要 ' : 'QEC'.charAt(m.nx - 1) + ' 還要 ') + secs(m.wait) : m.nx === 4 ? ((s.uc || 0) > 0.05 ? 'R 冷卻中 ' + secs(s.uc) : '可以從頭再奏') : m.play ? '可以換下一首' : ''; if (last.maeW !== sig) { last.maeW = sig; el['hud-mae-wait'].textContent = sig; }
      sig = Q.tipText(m.tip, m.nx); if (last.maeP !== sig) { last.maeP = sig; el['hud-mae-tip'].textContent = sig; cls(el['hud-mae-tip'], 'on', !!sig); }
    }
    vitals(s, m && s.alive ? m.vi : null);
  }
  // 慢板的情報：全場每個人的生命，我方在上面。一人一格，格子重複用
  function vitals(s, l) {
    var box = el['hud-vitals'], i, r, c, k, sig, me = PA.Net.myId; if (!box) return; cls(box, 'hidden', !l); if (!l) return;
    if (last.viT > s.now - 0.12 && last.viT <= s.now && last.viN === l.length) return; last.viT = s.now; last.viN = l.length;
    l = l.slice().sort(function (a, b) { return a[3] - b[3] || (a[0] === me ? -1 : b[0] === me ? 1 : a[0] - b[0]); });
    for (i = 0; i < Math.max(l.length, box.children.length); i++) {
      c = box.children[i]; if (!c) { c = document.createElement('div'); c.appendChild(document.createElement('i')); c.appendChild(document.createElement('span')); c.appendChild(document.createElement('b')); box.appendChild(c); }
      r = l[i]; cls(c, 'hidden', !r); if (!r) continue; k = Math.max(0, Math.min(1, r[1] / Math.max(1, r[2]))); sig = r[0] + '|' + r[1] + '|' + r[2] + '|' + r[3]; if (c.sig === sig) continue; c.sig = sig;
      c.className = (r[3] ? 'foe' : 'own') + (r[0] === me ? ' me' : '') + (k < 0.3 ? ' low' : ''); c.children[0].style.width = Math.round(k * 100) + '%'; c.children[1].textContent = nameOf(r[0]).replace(/^電腦·/, ''); c.children[2].textContent = r[1];
    }
  }
  function nameOf(id) { var r = PA.Net && PA.Net.roster ? PA.Net.roster[id] : null; return r ? r.name : '玩家' + id; }
  // 右鍵的那一格（盟約／繞在自己身上）
  function covSlot(s) {
    var K = s.char && s.char.covenant && s.fate && s.fate.fn && s.fate.fn[4] > 0 ? s.char.covenant : null, id = K ? s.char.id : '', cd, h, on;
    if (!el['hud-cov']) return;
    if (last.cov !== id) { last.cov = id; cls(el['hud-cov'], 'hidden', !K); el['hud-cov-name'].textContent = K ? K.name : ''; el['hud-cov'].title = K ? K.name + '（右鍵）：' + K.desc : ''; if (K) drawIcon(el['hud-cov-icon'], 'weapon', 'covenant'); }
    if (!K) return;
    cd = Math.max(0, s.fate.fn[3]); h = Math.round(Math.min(1, cd / K.cooldown) * 100); on = !!(s.fate.cov && s.fate.cov[4]);
    if (last.covH !== h) { last.covH = h; el['hud-cov-cd'].style.height = h + '%'; }
    set('hud-cov-num', cd > 0.05 ? (cd >= 1 ? String(Math.ceil(cd)) : cd.toFixed(1)) : ''); cls(el['hud-cov'], 'held', on); cls(el['hud-cov'], 'ready', cd <= 0.05 && s.alive && !on && s.sk === 0 && !(s.fe > 0));
  }
  // 契約的面板、鎖鏈、瞄準的提示。快照的 me.pt = [狀態 0 還沒有對象 1 詛咒中 2 解除 3 這個模式不觸發, 射了幾發, 愛人]
  function pactHud(s) {
    if (!el['hud-pact']) return;
    var K = (s.char && s.char.pact) || null, pt = K ? s.pt || [0, 0, 0] : null, key = K ? s.char.id : '', i, left, sig, note, locked, w, hint = '';
    if (last.pactC !== key) {
      last.pactC = key; last.pactS = ''; last.chF = undefined; last.pactSt = undefined;
      cls(el['hud-pact'], 'hidden', !K);
      if (K) { el['hud-pact-name'].textContent = K.name; el['hud-pact'].title = K.name + '：' + K.desc; drawIcon(el['hud-pact-icon'], 'passive', 'pact'); }
    }
    if (K) {
      left = Math.max(0, K.shots - pt[1]); sig = s.alive ? pt.join(',') + s.ptName : 'x';
      if (last.pactS !== sig) {
        last.pactS = sig;
        note = !s.alive ? '重生時重新抽' + K.lover : (pt[0] === 1 ? K.lover + '：' + (s.ptName || '—') : (pt[0] === 2 ? '詛咒結束，技能解鎖到倒下為止' : (pt[0] === 3 ? '沒有敵方玩家：技能直接解鎖' : '等待敵人出現')));
        el['hud-pact-left'].textContent = pt[0] !== 1 || !s.alive ? '' : (left > 1 ? '剩 ' + left + ' 發' : (left === 1 ? '最後一發' : '再開槍會射死自己'));
        el['hud-pact-note'].textContent = note;
        cls(el['hud-pact'], 'low', s.alive && pt[0] === 1 && left === 1); cls(el['hud-pact'], 'dead', s.alive && pt[0] === 1 && left === 0); cls(el['hud-pact'], 'free', s.alive && pt[0] === 2);
        cls(el['hud-pact-ammo'], 'hidden', pt[0] > 1);
        var L = []; for (i = 0; i < K.shots; i++) L.push([PA.HexArt.bullet(s.alive && pt[0] === 1 && i < pt[1] ? 0 : (i === K.shots - 1 ? 2 : 1)), i * 9]);
        el['hud-pact-ammo'].width = K.shots * 9 - 1; putPix(el['hud-pact-ammo'], L);
      }
    }
    // 技能圖示上的鎖鏈：鎖著 = 纏住；剛解鎖 = 碎開的五格（每格 0.07 秒）
    locked = !!K && (!s.alive || pt[0] < 2);
    if (last.pactSt !== undefined && last.pactSt && !locked) last.chT = 0.0001;
    if (locked) last.chT = 0;
    last.pactSt = locked;
    if (last.chT > 0) { last.chT += s.dt || 0; if (last.chT > 0.35) last.chT = 0; }
    var f = locked ? 0 : (last.chT > 0 ? 1 + Math.min(4, Math.floor(last.chT / 0.07)) : null);
    HUD.chainF = f;
    if (last.chF !== f) { last.chF = f; for (i = 0; i < 3; i++) { chainOn(i, f); cls(el['hud-skill-' + i], 'chained', locked); } }
    // 武器欄下面一行：現在滑鼠按下去會怎樣（觸控的說明在按鈕上）
    w = W[s.w];
    if (w && w.circle && s.alive && !(PA.Touch && PA.Touch.active)) hint = !s.hxAim ? '左鍵：進入瞄準' : (s.hxDraw ? '拖曳或滾輪轉向，放開射出' : (s.hr > 0 ? '下一發生成中，滾輪可先轉向' : '左鍵畫法陣，滾輪轉向，右鍵離開'));
    if (last.hxHint !== hint) { last.hxHint = hint; el['hud-aim'].textContent = hint; cls(el['hud-aim'], 'hidden', !hint); }
  }

  var HUD = PA.HUD = {
    on: function (name, f) { handlers[name] = f; },

    init: function () {
      ['hud', 'menu', 'settings', 'hud-info', 'hud-kills', 'hud-deaths', 'hud-board-list', 'hud-count', 'hud-feed', 'hud-toast',
        'hud-mode', 'hud-timer', 'hud-goal', 'hud-combo', 'hud-net', 'hud-hp', 'hud-hp-num', 'hud-hp-bar', 'hud-ar-num', 'hud-ar-bar', 'hud-st-bar', 'hud-st-need',
        'hud-skill-bar', 'hud-throw', 'hud-throw-icon', 'hud-throw-num', 'hud-throw-name',
        'hud-weapon-name', 'hud-mag', 'hud-res', 'hud-reload-bar', 'hud-slots', 'hud-death', 'hud-death-by', 'hud-death-count',
        'hud-big-board', 'hud-big-list', 'hud-big-teams', 'hud-end-teams', 'hud-end', 'hud-end-title', 'hud-end-sub', 'hud-end-top', 'hud-end-list', 'hud-end-next',
        'name', 'join', 'choose', 'menu-ver', 'join-form', 'conn', 'conn-text', 'menu-msg', 'open-settings', 'close-settings',
        'leave', 'hurt', 'flash', 'stain-val', 'gfx-now', 'hud-ammo',
        'hud-fly', 'hud-fly-icon', 'hud-fly-cd', 'hud-fly-num', 'hud-fly-name',
        'hud-blood', 'hud-blood-icon', 'hud-blood-name', 'hud-blood-num', 'hud-blood-max', 'hud-blood-hunger', 'hud-blood-bar', 'hud-blood-ticks', 'hud-blood-starve', 'hud-blood-states',
        'hud-war', 'hud-war-icon', 'hud-war-name', 'hud-war-pips', 'hud-war-note', 'hud-war-bar',
        'hud-devour', 'hud-devour-icon', 'hud-devour-name', 'hud-devour-pips', 'hud-devour-note', 'hud-devour-bar',
        'hud-lich', 'hud-lich-icon', 'hud-lich-name', 'hud-lich-note', 'hud-lich-bar', 'hud-skills',
        'hud-wither', 'hud-wither-icon', 'hud-wither-n', 'hud-wither-note', 'hud-wither-bar',
        'hud-seethe', 'hud-seethe-icon', 'hud-seethe-name', 'hud-seethe-note', 'hud-seethe-bar', 'hud-scale', 'hud-scale-icon', 'hud-scale-name', 'hud-scale-note', 'hud-scale-bar',
        'hud-rally', 'hud-rally-icon', 'hud-rally-name', 'hud-rally-note', 'hud-rally-bar',
        'hud-luster', 'hud-luster-icon', 'hud-luster-name', 'hud-luster-num', 'hud-luster-max', 'hud-luster-note', 'hud-luster-bar', 'hud-luster-cost',      // V0.66
        'hud-sov', 'hud-sov-icon', 'hud-sov-name', 'hud-sov-num', 'hud-sov-max', 'hud-sov-note', 'hud-sov-bar', 'hud-sov-fury', 'hud-sov-ud', 'hud-thrall', 'hud-ov-name', 'hud-ov-num', 'hud-ov-bar',
        'hud-brand', 'hud-brand-icon', 'hud-brand-name', 'hud-brand-pips', 'hud-brand-note', 'hud-oath-icon', 'hud-oath-name', 'hud-oath-num', 'hud-oath-note', 'hud-oath-bar',
        'hud-relic', 'hud-relic-icon', 'hud-relic-name', 'hud-relic-num', 'hud-relic-note', 'hud-relic-wrap', 'hud-relic-bar', 'hud-brand-st',      // V0.10.1
        'hud-boss', 'hud-boss-epi', 'hud-boss-name', 'hud-boss-phase', 'hud-boss-bar', 'hud-boss-lag', 'hud-boss-ticks', 'hud-boss-num',
        'hud-banner', 'hud-banner-who', 'hud-banner-name', 'hud-banner-en',
        'hud-aux', 'hud-aux-icon', 'hud-aux-cd', 'hud-aux-num', 'hud-aux-name', 'hud-set', 'hud-set-icon', 'hud-set-num', 'hud-set-name',
        'hud-ult', 'hud-ult-icon', 'hud-ult-cd', 'hud-ult-num', 'hud-ult-name', 'hud-hb-num', 'hud-hb-bar', 'hud-dsc-num', 'hud-dsc-bar', 'hud-skill-none',
        'hud-mount', 'hud-mount-icon', 'hud-mount-cd', 'hud-mount-num', 'hud-mount-name',
        // V0.12（魅魔這一類）：階段面板、升階的大提示、鎖著的武器的說明、任何角色都可能有的狀態那幾行
        'hud-crave', 'hud-crave-icon', 'hud-crave-name', 'hud-crave-stage', 'hud-crave-pips', 'hud-crave-next', 'hud-crave-bar', 'hud-crave-note', 'hud-crave-chips', 'hud-crave-noble', 'hud-crave-envy',
        'hud-stageup', 'hud-stageup-title', 'hud-stageup-note', 'hud-stageup-got', 'hud-slot-lock', 'hud-lure', 'hud-jade', 'hud-jade-list', 'closing-tip',
        'hud-scales', 'hud-ar-name',                         // V0.19：巨獸鱗片
        'hud-pact', 'hud-pact-icon', 'hud-pact-name', 'hud-pact-left', 'hud-pact-ammo', 'hud-pact-note', 'hud-aim',
        'hud-offer', 'hud-offer-name', 'hud-offer-icon', 'hud-offer-set', 'hud-offer-pips', 'hud-offer-note', 'hud-gifts', 'hud-gifts-name', 'hud-gifts-pips', 'hud-gifts-note', 'hud-gifts-bar',
        'hud-fate', 'hud-fate-dial', 'hud-fate-line', 'hud-fate-bicon', 'hud-fate-boon', 'hud-fate-seal', 'hud-fate-ties', 'hud-cov', 'hud-cov-icon', 'hud-cov-cd', 'hud-cov-num', 'hud-cov-name',      // V0.33
        'hud-mae', 'hud-mae-name', 'hud-mae-time', 'hud-mae-bar', 'hud-mae-score', 'hud-mae-wait', 'hud-mae-tip', 'hud-vitals',      // V0.47
        'hud-elegy', 'hud-elegy-page', 'hud-elegy-name', 'hud-elegy-n', 'hud-elegy-lines', 'hud-elegy-next', 'hud-elegy-burst',      // V0.51
        'hud-masq', 'hud-masq-next', 'hud-masq-name', 'hud-masq-nine', 'hud-masq-count', 'hud-masq-prey', 'hud-masq-bless', 'hud-masq-mask', 'hud-masq-bar',      // V0.43
        'hud-skin', 'hud-skin-icon', 'hud-skin-name', 'hud-skin-note', 'hud-skin-bar'].forEach(function (id) { el[id] = $(id); });
      LURE_ROWS.forEach(function (k) { ['', '-n', '-m', '-t'].forEach(function (p) { el['hud-lure-' + k + p] = $('hud-lure-' + k + p); }); });
      for (var i = 0; i < 3; i++) ['hud-skill-', 'hud-skill-icon-', 'hud-skill-cd-', 'hud-skill-num-', 'hud-skill-name-'].forEach(function (p) { el[p + i] = $(p + i); });

      // 主畫面：加入
      el.name.value = PA.Settings.data.name || '';
      joining = false; el.join.textContent = joinText;
      if (el['menu-ver']) el['menu-ver'].textContent = PA.CFG.VERSION;      // 單機模式整行換掉了（solo.js），沒有這一格
      el['join-form'].addEventListener('submit', function (e) { e.preventDefault(); HUD.join(); });
      el.choose.addEventListener('click', function () { PA.Audio.init(); if (el.choose.disabled || !PA.Pick) return; PA.Audio.play('ui'); PA.Settings.set('name', el.name.value.trim()); HUD.message(''); PA.Pick.open(); if (handlers.pick) handlers.pick(el.name.value.trim()); });      // V0.55；V0.72：按「開始」就先進選角階段
      el['open-settings'].addEventListener('click', function () { HUD.toggleSettings(true); });
      el['close-settings'].addEventListener('click', function () { HUD.toggleSettings(false); });
      el.leave.addEventListener('click', function () { HUD.leave(); });

      // 設定面板（血液開關、粒子數量、血跡時間、品質、震動、傷害數字、慢動作…）
      var inputs = el.settings.querySelectorAll('[data-key]');
      Array.prototype.forEach.call(inputs, function (inp) {
        var key = inp.getAttribute('data-key'), v = PA.Settings.data[key];
        if (inp.type === 'checkbox') inp.checked = !!v; else inp.value = String(v);
        inp.addEventListener(inp.type === 'range' ? 'input' : 'change', function () {
          var nv = inp.type === 'checkbox' ? inp.checked : (inp.getAttribute('data-type') === 'number' ? parseFloat(inp.value) : inp.value);
          PA.Settings.set(key, nv);
          if (key === 'stainTime') el['stain-val'].textContent = nv + ' 秒';
          if (key === 'volume') { PA.Audio.init(); PA.Audio.play('ui'); }
        });
      });
      // 別的地方也改得到的（V0.13：大廳的「結尾過場」）：這裡跟著變
      PA.Settings.on(function (key, v) { Array.prototype.forEach.call(inputs, function (inp) { if (inp.tagName === 'SELECT' && inp.getAttribute('data-key') === key) inp.value = String(v); }); });
      // 「結尾過場」選了某一個才多一句（字在 shared/story.js 的 CLOSING.tips）：一開始就看一次，改了馬上跟著變（手機上可能在底部按鈕的後面，捲到看得見）
      var closingTip = function (show) { var n = el['closing-tip'], t = PA.STORY.CLOSING.tips[PA.Settings.data.ending] || ''; n.textContent = t; cls(n, 'hidden', !t); if (t && show && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' }); };
      PA.Settings.on(function (key) { if (key === 'ending') closingTip(true); }); closingTip();
      el['stain-val'].textContent = PA.Settings.data.stainTime + ' 秒';
      PA.Settings.on(function (key) { if (key === 'gfx') HUD.gfxNow(); }); HUD.gfxNow();
      // 站立角色圖試做的切換：看得到測試用角色的人才看得到這一項
      var trial = function () { cls(document.getElementById('set-serpent'), 'hidden', !PA.Net.testChars); }; PA.Net.on('caps', trial); trial();
    },

    // ---------------------------------------------------------------- 主畫面
    showMenu: function (msg) {
      cls(el.menu, 'hidden', false); cls(el.hud, 'hidden', true); cls(el['hud-death'], 'hidden', true); cls(el.leave, 'hidden', true);
      cls(el['hud-end'], 'hidden', true); cls(el['hud-net'], 'hidden', true); cls(el['hud-big-board'], 'hidden', true);
      joining = false; el.join.textContent = joinText;
      el.flash.style.opacity = '0'; el.hurt.style.opacity = '0'; hurtAlpha = 0; last.fb = 0;
      HUD.combo(0); toastQ.length = 0;               // 回大廳：排隊中的提示不要帶到下一場
      if (el['hud-stageup']) el['hud-stageup'].className = '';
      HUD.message(msg || '');
      HUD.connection();
      // 手機上不自動把游標放進暱稱欄（不然一回到大廳就跳出鍵盤蓋住畫面）
      if (!(PA.Touch && PA.Touch.active)) setTimeout(function () { try { el.name.focus(); } catch (e) { /* ignore */ } }, 0);
    },
    showGame: function () {
      cls(el.menu, 'hidden', true); cls(el.hud, 'hidden', false); cls(el.leave, 'hidden', false); if (PA.Pick) PA.Pick.entered();
      cls(el['hud-end'], 'hidden', true); cls(el['hud-net'], 'hidden', true);
      el['hud-feed'].textContent = ''; last = {};
      joining = false; el.join.textContent = joinText;
      try { el.name.blur(); } catch (e) { /* ignore */ }
    },
    message: function (msg) { el['menu-msg'].textContent = msg; },
    // 進場：大廳的「快速加入」和選角畫面的「出戰」都走這裡。回傳 false = 現在不能加入（還沒連上、正在加入）
    join: function () {
      PA.Audio.init();
      if (el.join.disabled) return false;
      var name = el.name.value.trim();
      PA.Settings.set('name', name);
      HUD.message('');
      el.join.disabled = el.choose.disabled = true; joining = true; el.join.textContent = JOINING_TEXT;
      if (handlers.join) handlers.join(name);
      return true;
    },
    preparing: function (msg) { if (joining) el.join.textContent = msg; if (PA.Pick && PA.Pick.note) PA.Pick.note(msg); },      // V0.74：進場前在準備什麼
    joinFailed: function (msg) { joining = false; el.join.textContent = joinText; HUD.message(msg); HUD.connection(); if (PA.Pick) PA.Pick.failed(msg); },
    // 加入鈕上面的字（V0.13：大廳選了劇本時不叫「快速加入」）；不給 = 平常的
    joinLabel: function (t) { joinText = t || JOIN_TEXT; if (el.join && !joining) el.join.textContent = joinText; },
    leave: function () { HUD.toggleSettings(false); if (handlers.leave) handlers.leave(); },
    connection: function () {
      var N = PA.Net, txt = N.statusText;
      if (N.status === 'online' && N.ping >= 0) txt += ' · 延遲 ' + N.ping + ' ms';
      el.conn.className = N.status;
      el['conn-text'].textContent = txt;
      if (!N.joined && !joining) el.join.disabled = el.choose.disabled = N.status !== 'online';
      if (PA.Pick) PA.Pick.status();
    },
    get settingsOpen() { return !el.settings.classList.contains('hidden'); },
    get menuOpen() { return !el.menu.classList.contains('hidden'); },
    get endOpen() { return !el['hud-end'].classList.contains('hidden'); },
    // 「自動」畫質降下來的時候，設定頁寫現在是哪一級
    gfxNow: function () { var S = PA.Settings.data; if (el['gfx-now']) el['gfx-now'].textContent = S.gfx === 'auto' && S.quality < 2 ? '現在：' + ['低', '中'][S.quality] : ''; },
    toggleSettings: function (on) {
      if (on === undefined) on = el.settings.classList.contains('hidden');
      cls(el.settings, 'hidden', !on);
      if (handlers.settings) handlers.settings(on);
    },

    /*
     * 每幀更新的數值。s 的欄位：
     *   hp, maxHp(生命上限，看角色), alive, st(體力), stMax(體力上限), ex(力竭), ar(護甲), w(目前武器編號), mag, res, rl(裝填還剩的比例),
     *   char(自己的角色資料), cf(角色技能效果還剩幾秒), cfs(那個效果是第幾格的技能，-1 = 沒有), cfu(那個技能的 uid),
     *   em / emu(強化武器還剩幾秒、是哪個技能的 uid)、fz / fzu(飢餓狂暴還剩幾秒、uid)（V0.7.1）、od / odu(超速進擊還剩幾秒、uid)（V0.7.2）,
     *   dk(溫迪戈：這一條命吃掉幾人，「無止境的飢餓」的進度),
     *   vc(附屬技能 V 的冷卻，-1 = 沒有)、gi(現在是第幾套技能組)、sr(陰影幾秒後重新凝聚，0 = 在)、shp(陰影還剩多少生命)、fe(自己混亂還剩幾秒)（V0.8 巫妖）,
     *   bl(角色被動的層數), bh(已經幾秒沒造成傷害), ps(目前的增益與減益，位元),
     *   skills[3](Q / E / C 三格，PA.slotSkills 的格式), cds[3](各欄冷卻秒數，-1 = 空欄), ch(武器技能的蓄力 0~1), sk(1 = 武器技能蓄力中),
     *   ss(正在蓄力的是第幾欄，-1 = 沒有), fo(瞄準眉心還剩幾秒),
     *   th([投擲物代碼, 數量] 或 null), fb(閃光致盲剩餘秒數), cb(目前連段數),
     *   slots(武器欄的武器編號陣列), mode(PA.MODES 的模式物件), mapName, mstate(0 等待 / 1 進行 / 2 結算), left(剩餘秒數，-1 = 沒有), round,
     *   kills, deaths, room, ping, fps, players, max, dt
     */
    update: function (s) {
      var i, id, def, cd;
      // ---- 生命、護甲、體力
      var maxHp = s.maxHp || CFG.MAX_HP, hpPct = s.hp / maxHp * 100;      // 顏色與低血量警告看比例（角色的生命上限不一定是 100）
      set('hud-hp-num', String(s.hp));
      width('hud-hp-bar', s.hp / maxHp);
      var hc = hpPct > 60 ? '#4cc76a' : (hpPct > 30 ? '#f2c037' : '#e5484d');
      if (last.hc !== hc) { last.hc = hc; el['hud-hp-bar'].style.background = hc; el['hud-hp-num'].style.color = hpPct > 30 ? '' : '#e5484d'; }
      var ar = s.ar || 0, amax = (CFG.ITEMS && CFG.ITEMS.armor && CFG.ITEMS.armor.max) || 60;
      set('hud-ar-num', String(Math.ceil(ar)));
      width('hud-ar-bar', ar / amax);
      cls(el['hud-hp'], 'no-armor', ar <= 0);
      // V0.19（環繞世界之蛇）：護甲條換成一片一片的鱗片，被打中剝落、長回來補上（畫法在 leviathan.js）；沒有主動技能的角色不顯示 Q／E／C 那三格
      var SCL = s.char && s.char.scales && s.arm ? s.char.scales : null, sid = SCL ? s.char.id : '';
      if (last.scl !== sid) {
        last.scl = sid; cls(el['hud-hp'], 'scaled', !!SCL); cls(el['hud-scales'], 'hidden', !SCL);
        if (el['hud-ar-name']) { el['hud-ar-name'].textContent = SCL ? SCL.armorName : '護甲'; el['hud-ar-name'].title = SCL ? SCL.name + '：' + SCL.desc : ''; }
      }
      if (SCL && PA.Leviathan) PA.Leviathan.bar(el['hud-scales'], s.alive ? ar : 0, s.arm[0], s.dt, s.alive);
      // V0.63：正式角色沒有主動技能（林德蠕龍）——三格換成一格「無」，不留空白的格子
      var noSk = !!(s.char && s.char.allSkills && !s.char.allSkills.some(Boolean)), noneS = noSk && !s.char.test && !s.char.aux && !s.char.ult && !s.char.mount && !s.char.guise, bareS = noSk && (!!s.char.test || noneS);
      if (last.bareS !== bareS) { last.bareS = bareS; cls(el['hud-skills'], 'no-skills', bareS); }
      if (last.noneS !== noneS) { last.noneS = noneS; cls(el['hud-skill-none'], 'hidden', !noneS); }
      // 硬血甲冑（V0.8.1，吸血鬼的杯中滿溢）：特殊護甲條，有的時候才顯示
      var hbm = s.hbm || 0, hb = s.hb || 0;
      cls(el['hud-hp'], 'has-hb', hbm > 0);
      if (hbm > 0) { set('hud-hb-num', String(Math.ceil(hb))); width('hud-hb-bar', hb / hbm); }
      // 龍鱗（V0.63，林德蠕龍）：比護甲先扣的特殊護甲，血條旁邊多一個數字和一條
      var wyh = s.wyrm && s.wyrm.on ? s.wyrm : null, wys = wyh && s.alive ? wyh.sc : 0;
      if (last.dscOn !== !!wyh) { last.dscOn = !!wyh; cls(el['hud-hp'], 'has-dsc', !!wyh); }
      if (wyh) { set('hud-dsc-num', String(Math.ceil(wys))); width('hud-dsc-bar', wys / wyh.max); if (last.dscGone !== !(wys > 0)) { last.dscGone = !(wys > 0); cls(el['hud-hp'], 'dsc-gone', last.dscGone); } }
      if (armorHitT > 0) { armorHitT -= s.dt; if (armorHitT <= 0) cls(el['hud-hp'], 'armor-hit', false); }
      // ---- V0.9.4（血宴君王這一類）：溢血護盾（有被動 overflow 的角色才顯示）；血稅的層數、暴君的脈搏、不墜王座；自己是不是誰的眷屬
      var OVF = (s.char && s.char.overflow && s.ov >= 0) ? s.char.overflow : null, ovid = OVF ? s.char.id : '';
      if (last.ovid !== ovid) {
        last.ovid = ovid;
        cls(el['hud-hp'], 'has-ov', !!OVF);
        if (OVF && el['hud-ov-name']) { el['hud-ov-name'].textContent = '護盾'; /* 面板上寫短的（手機的面板很窄），完整的名字在提示裡 */ el['hud-ov-name'].title = OVF.name + (OVF.desc ? '：' + OVF.desc : ''); }
      }
      if (OVF && el['hud-ov-num']) { var ovn = s.alive ? Math.max(0, s.ov || 0) : 0; set('hud-ov-num', String(Math.ceil(ovn))); width('hud-ov-bar', ovn / OVF.max); cls(el['hud-hp'], 'ov-empty', ovn <= 0); }
      var HVS = (s.char && s.char.harvest && s.hv >= 0) ? s.char.harvest : null, hvid = HVS ? s.char.id : '';
      if (last.sov !== hvid) {
        last.sov = hvid; last.sovN = -1; last.sovF = ''; last.sovU = '';
        if (el['hud-sov']) {
          cls(el['hud-sov'], 'hidden', !HVS);
          if (HVS) {
            el['hud-sov-name'].textContent = HVS.stack || HVS.name; el['hud-sov-max'].textContent = '/ ' + HVS.max;
            el['hud-sov'].title = HVS.name + (HVS.desc ? '：' + HVS.desc : '');
            drawIcon(el['hud-sov-icon'], 'passive', 'harvest');
          }
        }
      }
      if (HVS && el['hud-sov']) {
        var hvn = s.alive ? (s.hv || 0) : 0, IVS = s.char.investiture, FUR = s.char.fury, UDY = s.char.undying;
        if (last.sovN !== hvn) {
          last.sovN = hvn;
          set('hud-sov-num', String(hvn)); width('hud-sov-bar', hvn / HVS.max);
          cls(el['hud-sov'], 'full', hvn >= HVS.max);
          el['hud-sov-note'].textContent = hvn >= HVS.max ? (IVS ? IVS.name + '：等敵人走進 ' + IVS.radius + ' px' : '疊滿了') : '傷害 +' + Math.round(HVS.per * hvn * 100) + '%';
        }
        if (FUR && el['hud-sov-fury']) {
          var fn = s.alive && s.fu ? s.fu[0] : 0, ftx = FUR.name + '　' + (fn ? '攻速 +' + Math.round(FUR.speed * fn * 100) + '%（' + fn + '／' + FUR.max + '）' : '傷害 +' + Math.round((FUR.dealt - 1) * 100) + '%');
          if (last.sovF !== ftx) { last.sovF = ftx; el['hud-sov-fury'].textContent = ftx; el['hud-sov-fury'].title = FUR.name + '：' + FUR.desc; cls(el['hud-sov-fury'], 'on', fn > 0 && fn < FUR.max); cls(el['hud-sov-fury'], 'gold', fn >= FUR.max); }
        }
        if (UDY && el['hud-sov-ud']) {
          var ust = s.alive && s.ud ? s.ud[0] : 0, ucd0 = s.ud ? s.ud[1] : 0, utx = UDY.name + '　' + (ust > 0 ? UDY.state + ' ' + ust.toFixed(1) + ' 秒' : (ucd0 > 0 ? '冷卻 ' + Math.ceil(ucd0) + ' 秒' : '準備好了'));
          if (last.sovU !== utx) { last.sovU = utx; el['hud-sov-ud'].textContent = utx; el['hud-sov-ud'].title = UDY.name + '：' + UDY.desc; cls(el['hud-sov-ud'], 'gold', ust > 0); cls(el['hud-sov-ud'], 'ready', !(ust > 0) && !(ucd0 > 0)); }
        }
      }
      if (el['hud-thrall']) {
        var ttx = s.tl ? '眷屬：和 ' + (s.tlName || '君王') + ' 同一邊（再死一次解除）' : '';
        if (last.thrall !== ttx) { last.thrall = ttx; el['hud-thrall'].textContent = ttx; cls(el['hud-thrall'], 'hidden', !ttx); }
      }
      // ---- 角色被動（血宴）：層數、增益與減益、飢餓倒數。沒有被動的角色整塊不顯示
      var P = (s.char && s.char.passive) || null, bpid = P ? s.char.id : '';
      if (last.blood !== bpid) { last.blood = bpid; last.bps = -1; cls(el['hud-blood'], 'hidden', !P); if (P) buildBlood(P, PA.CHARACTERS.skillOfKind(s.char, 'bloodnight')); }
      if (P) {
        var bl = s.bl || 0, ps = s.ps || 0, bh = s.bh || 0, stage = 0, bi;
        for (bi = 0; bi < P.debuffs.length; bi++) if (ps & (1 << (4 + bi))) stage = bi + 1;
        set('hud-blood-num', String(bl)); width('hud-blood-bar', bl / P.max);
        cls(el['hud-blood'], 'full', bl >= P.max);
        if (last.bps !== ps) {
          last.bps = ps;
          for (bi = 0; bi < bloodChips.length; bi++) { var bc = bloodChips[bi], bon = !!(ps & bc.bit); cls(bc.node, 'on', bon); bc.node.style.background = bon ? bc.col : ''; }
        }
        // 倒數：層數到了某一項增益的門檻而且這個被動會掉階 → 幾秒後掉回上一階段；沒有 → 幾秒後多一項減益
        // （V0.8.1：保留到死亡的增益「杯中滿溢」不看層數，所以照層數判斷，不看 ps）
        var topOn = false;
        for (bi = 0; bi < P.buffs.length; bi++) if (P.buffs[bi].at > 0 && bl >= P.buffs[bi].at) topOn = true;
        var falling = P.stepDown > 0 && topOn, span = falling ? P.stepDown : P.starve;
        var more = falling || stage < P.debuffs.length, nextIn = !more ? 0 : Math.max(0, (falling ? P.stepDown : P.starve * (stage + 1)) - bh), htxt = '';
        if (!s.alive) htxt = '';
        else if (!more) htxt = '飢餓到極限';
        else if (falling) htxt = Math.ceil(nextIn) + ' 秒後掉階';
        else if (stage > 0) htxt = '再 ' + Math.ceil(nextIn) + ' 秒更餓';
        else htxt = Math.ceil(nextIn) + ' 秒後飢餓';
        set('hud-blood-hunger', htxt);
        width('hud-blood-starve', !s.alive ? 0 : (more ? 1 - nextIn / span : 1));
        cls(el['hud-blood'], 'starving', stage > 0 && s.alive);
        cls(el['hud-blood'], 'warn', stage === 0 && s.alive && nextIn <= span * 0.4);
      }
      // ---- 越戰越勇（歌利亞勇士，V0.50）：一格一層，右邊寫巨劍多痛、還剩幾秒掉一層；喪屍模式寫打死了幾隻
      var WR = (s.char && s.char.war) || null, wrid = WR ? s.char.id : '';
      if (last.war !== wrid) {
        last.war = wrid; last.warN = null;
        if (el['hud-war']) {
          cls(el['hud-war'], 'hidden', !WR);
          if (WR) { el['hud-war-name'].textContent = WR.name; el['hud-war'].title = WR.name + (WR.desc ? '：' + WR.desc : ''); drawIcon(el['hud-war-icon'], 'passive', 'war'); el['hud-war-pips'].textContent = ''; for (i = 0; i < WR.max; i++) el['hud-war-pips'].appendChild(document.createElement('i')); }
        }
      }
      if (WR && el['hud-war']) {
        var wv = s.alive && s.go && s.go.war ? s.go.war : [0, 0, 0], wtx = (wv[0] ? '傷害 +' + WR.damage * wv[0] + '　' + Math.ceil(wv[1]) + ' 秒' : '殺人就會變強') + (s.mode && s.mode.horde ? '　喪屍 ' + wv[2] + '/' + WR.horde : '');
        if (last.warN !== wtx) { last.warN = wtx; el['hud-war-note'].textContent = wtx; for (i = 0; i < WR.max; i++) cls(el['hud-war-pips'].children[i], 'on', i < wv[0]); cls(el['hud-war'], 'full', wv[0] >= WR.max); }
        width('hud-war-bar', wv[0] ? wv[1] / WR.time : 0);
      }
      // ---- 無止境的飢餓（溫迪戈，V0.7.2）：一格一級，右邊寫這一條命吃了幾人、下一級的門檻；下面細的那條是往下一級的進度
      var HG = (s.char && s.char.hunger) || null, hgid = HG ? s.char.id : '';
      if (last.devour !== hgid) {
        last.devour = hgid; last.dvk = -1;
        if (el['hud-devour']) {
          cls(el['hud-devour'], 'hidden', !HG);
          if (HG) {
            el['hud-devour-name'].textContent = HG.name;
            el['hud-devour'].title = HG.name + (HG.desc ? '：' + HG.desc : '');
            drawIcon(el['hud-devour-icon'], 'passive', 'hunger');
            el['hud-devour-pips'].textContent = '';
            for (i = 0; i < HG.tiers.length; i++) { var pip = document.createElement('i'); pip.title = '第 ' + (i + 1) + ' 級（吃掉 ' + HG.tiers[i].at + ' 人）：' + HG.tiers[i].desc; el['hud-devour-pips'].appendChild(pip); }
          }
        }
      }
      if (HG && el['hud-devour']) {
        var dk = s.alive ? (s.dk || 0) : 0;
        if (last.dvk !== dk) {
          last.dvk = dk;
          var CH = PA.CHARACTERS, lv = CH.hungerLevel(HG, dk), next = CH.hungerNext(HG, dk), from = lv ? HG.tiers[lv - 1].at : 0, pips = el['hud-devour-pips'].children;
          for (i = 0; i < pips.length; i++) cls(pips[i], 'on', i < lv);
          cls(el['hud-devour'], 'gorged', lv >= HG.tiers.length);
          el['hud-devour-note'].textContent = '吃了 ' + dk + ' 人　' + (next ? '下一級 ' + next : '已滿級');
          width('hud-devour-bar', next ? (dk - from) / Math.max(1, next - from) : 1);
        }
      }
      // ---- 陰影（巫妖，V0.8）：在的時候寫還能挨多少，被打散了寫幾秒後重新凝聚
      var SD = (s.char && s.char.shade) || null, sdid = SD ? s.char.id : '';
      if (last.lich !== sdid) {
        last.lich = sdid; last.lichN = null;
        if (el['hud-lich']) {
          cls(el['hud-lich'], 'hidden', !SD);
          if (SD) { el['hud-lich-name'].textContent = SD.name; el['hud-lich'].title = SD.name + (SD.desc ? '：' + SD.desc : ''); drawIcon(el['hud-lich-icon'], 'passive', 'shade'); }
        }
      }
      if (SD && el['hud-lich']) {
        var sr = s.alive ? (s.sr || 0) : 0, shp = s.alive ? (s.shp || 0) : 0, gone = sr > 0 || !shp;
        var ln = !s.alive ? '' : (sr > 0 ? Math.ceil(sr) + ' 秒後重新凝聚' : (shp ? '跟在身後　' + shp + '/' + SD.hp : ''));
        if (last.lichN !== ln) { last.lichN = ln; el['hud-lich-note'].textContent = ln; }
        cls(el['hud-lich'], 'gone', gone);
        width('hud-lich-bar', !s.alive ? 0 : (sr > 0 ? 1 - sr / SD.reform : shp / SD.hp));
      }
      // ---- 凋零（V0.9.1，食腐者之王的枯朽法術）：身上有的時候寫幾層、傷害和移速降了多少、還剩幾秒
      if (el['hud-wither']) {
        var wt = s.alive && s.wt ? s.wt : null, wkey = wt ? wt[0] + ':' + wt[2] + ':' + wt[3] : '';
        if (last.wtk !== wkey) {
          last.wtk = wkey;
          cls(el['hud-wither'], 'hidden', !wt);
          if (wt) {
            if (!last.wtIcon) { last.wtIcon = true; drawIcon(el['hud-wither-icon'], 'passive', 'wither'); }
            el['hud-wither-n'].textContent = '×' + wt[0];
            el['hud-wither-note'].textContent = '傷害 −' + wt[2] + '%　移速 −' + wt[3] + '%';
            var wsrc = PA.CHARACTERS.has && PA.CHARACTERS.has('carrion') ? PA.CHARACTERS.get('carrion').wither : null;
            cls(el['hud-wither'], 'full', !!wsrc && wt[0] >= wsrc.max);
            el['hud-wither'].title = (wsrc ? wsrc.name + '：' + wsrc.desc : '凋零');
          }
        }
        if (wt) { var wsrc2 = PA.CHARACTERS.has && PA.CHARACTERS.has('carrion') ? PA.CHARACTERS.get('carrion').wither : null; width('hud-wither-bar', wt[1] / ((wsrc2 && wsrc2.time) || 4)); }
      }
      // ---- 被動「熱身完畢」這一類（V0.9.2，角色資料的 rally）：這一條命還剩幾次；發動後的無敵倒數
      if (el['hud-rally']) {
        var RY = s.char && s.char.rally && s.ry !== undefined && s.ry >= 0 ? s.char.rally : null, rkey = RY ? s.char.id : '';
        if (last.ryc !== rkey) {
          last.ryc = rkey; last.ryk = '';
          cls(el['hud-rally'], 'hidden', !RY);
          if (RY) { el['hud-rally-name'].textContent = RY.name; el['hud-rally'].title = RY.name + (RY.desc ? '：' + RY.desc : ''); drawIcon(el['hud-rally-icon'], 'passive', 'rally'); }
        }
        if (RY) {
          var wu = s.alive ? (s.wu || 0) : 0, rleft = s.alive ? s.ry : 0, rk2 = (wu > 0 ? 'on' : (rleft > 0 ? 'ok' : 'used')) + ':' + rleft + ':' + (wu > 0 ? wu.toFixed(1) : '');
          if (last.ryk !== rk2) {
            last.ryk = rk2;
            el['hud-rally-note'].textContent = wu > 0 ? '無敵 ' + wu.toFixed(1) + ' 秒' : (rleft > 0 ? (RY.uses > 1 ? '還剩 ' + rleft + ' 次' : '待命中') : (s.alive ? '這條命用掉了' : ''));
            cls(el['hud-rally'], 'on', wu > 0); cls(el['hud-rally'], 'used', wu <= 0 && rleft <= 0);
          }
          width('hud-rally-bar', wu > 0 ? wu / (RY.invuln || 1) : (rleft > 0 ? rleft / RY.uses : 0));
        }
      }
      // ---- V0.68.1（禁軍，角色資料的 seethe、reversal）：熱血沸騰（待命／鎖血還剩幾秒／用掉了）、逆鱗（待命／還剩幾秒／冷卻）
      if (el['hud-seethe']) {
        var IG = s.imp && s.imp.on ? s.imp : null, SE = IG && s.char ? s.char.seethe : null, RV = IG && s.char ? s.char.reversal : null, vkey = SE ? s.char.id : '';
        if (last.vwc !== vkey) {
          last.vwc = vkey; last.vwk = last.vsk = ''; cls(el['hud-seethe'], 'hidden', !SE); cls(el['hud-scale'], 'hidden', !RV);
          if (SE) { el['hud-seethe-name'].textContent = SE.name; el['hud-seethe'].title = SE.name + '：' + SE.desc; drawIcon(el['hud-seethe-icon'], 'passive', 'seethe'); }
          if (RV) { el['hud-scale-name'].textContent = RV.name; el['hud-scale'].title = RV.name + '：' + RV.desc; drawIcon(el['hud-scale-icon'], 'passive', 'reversal'); }
        }
        if (SE) {
          var sl = s.alive ? IG.life : 0, st0 = !s.alive ? '' : sl > 0 ? '鎖血 ' + sl.toFixed(1) + ' 秒' : sl < 0 ? '這條命用掉了' : '待命中';
          if (last.vwk !== st0) { last.vwk = st0; el['hud-seethe-note'].textContent = st0; cls(el['hud-seethe'], 'on', sl > 0); cls(el['hud-seethe'], 'used', sl < 0); }
          width('hud-seethe-bar', sl > 0 ? sl / SE.lock : sl < 0 ? 0 : 1);
        }
        if (RV) {
          var rvl = s.alive ? IG.scale : 0, rvc = s.alive ? IG.scaleCd : 0, st1 = !s.alive ? '' : rvl > 0 ? '+' + RV.damageAdd + '　' + rvl.toFixed(1) + ' 秒' : rvc > 0 ? '冷卻 ' + Math.ceil(rvc) + ' 秒' : '待命中';
          if (last.vsk !== st1) { last.vsk = st1; el['hud-scale-note'].textContent = st1; cls(el['hud-scale'], 'on', rvl > 0); cls(el['hud-scale'], 'used', rvl <= 0 && rvc > 0); }
          width('hud-scale-bar', rvl > 0 ? rvl / RV.time : rvc > 0 ? 1 - rvc / RV.cooldown : 1);
        }
      }
      // ---- V0.66（月面騎士這一類，角色資料的 luster）：光澤條。數字／上限；沒舉盾寫每秒回多少，舉盾中寫不回復，混濁時整條變灰、寫還剩幾秒
      if (el['hud-luster']) {
        var LU = s.char && s.char.luster && s.lunar && s.lunar.on ? s.char.luster : null, lukey = LU ? s.char.id : '';
        if (last.luc !== lukey) {
          last.luc = lukey; last.luk = '';
          cls(el['hud-luster'], 'hidden', !LU);
          if (LU) {
            el['hud-luster-name'].textContent = LU.name; el['hud-luster'].title = LU.name + (LU.desc ? '：' + LU.desc : ''); drawIcon(el['hud-luster-icon'], 'passive', 'moonstone');
            var luQ = PA.CHARACTERS.skillOfKind(s.char, 'decon'); last.luCost = luQ ? luQ.cost : 0;
            el['hud-luster-cost'].style.left = (luQ ? Math.min(100, luQ.cost / LU.max * 100) : 0) + '%'; cls(el['hud-luster-cost'], 'hidden', !luQ);
          }
        }
        if (LU) {
          var lun = s.alive ? s.lunar.n : 0, lum = s.alive ? s.lunar.murk : 0, luMax = s.lunar.max || LU.max, luSt = lum > 0 ? 'm' + lum.toFixed(1) : (!s.alive ? 'd' : (s.lunar.block ? 'b' : (lun >= luMax ? 'f' : 'r'))), luk2 = lun + ':' + luSt;
          if (last.luk !== luk2) {
            last.luk = luk2;
            set('hud-luster-num', String(lun)); set('hud-luster-max', '／' + luMax);
            el['hud-luster-note'].textContent = lum > 0 ? '混濁 ' + lum.toFixed(1) + ' 秒' : (!s.alive ? '' : (s.lunar.block ? '舉盾中：不回復' : (lun >= luMax ? '滿' : '+' + (Math.round(LU.regen * 10) / 10) + '／秒')));
            cls(el['hud-luster'], 'murky', lum > 0); cls(el['hud-luster'], 'hold', !(lum > 0) && !!s.lunar.block); cls(el['hud-luster'], 'low', !(lum > 0) && last.luCost > 0 && lun < last.luCost);
          }
          width('hud-luster-bar', lum > 0 ? lum / (s.lunar.murkAll || LU.murky || 1) : lun / luMax);
        }
      }
      // ---- V0.9.5（品牌經理這一類）：被動 domain（幾層，一層一顆菱形；到了門檻提示哪一格換成強化版）、被動 oath（幾層、現在追擊幾次）
      if (el['hud-brand']) {
        var DMN = s.char && s.char.domain && s.gd !== undefined && s.gd >= 0 ? s.char.domain : null, OTH = s.char && s.char.oath && s.ob !== undefined && s.ob >= 0 ? s.char.oath : null, bkey = DMN || OTH ? s.char.id : '';
        if (last.bmc !== bkey) {
          last.bmc = bkey; last.bmk = ''; last.bmo = '';
          cls(el['hud-brand'], 'hidden', !bkey);
          if (bkey) {
            el['hud-brand-name'].textContent = DMN ? DMN.stack : ''; el['hud-oath-name'].textContent = OTH ? OTH.stack : '';
            el['hud-brand'].title = (DMN ? DMN.name + '：' + DMN.desc : '') + (OTH ? '\n' + OTH.name + '：' + OTH.desc : '');
            drawIcon(el['hud-brand-icon'], 'passive', 'domain'); drawIcon(el['hud-oath-icon'], 'passive', 'oath');
            var pp0 = el['hud-brand-pips']; pp0.textContent = '';                  // 一層一格（不用 innerHTML：前端煙霧測試的假 DOM 不支援）
            for (var bi = 0; bi < (DMN ? DMN.max : 0); bi++) pp0.appendChild(document.createElement('i'));
          }
        }
        if (DMN) {
          var gdn = s.alive ? s.gd : 0, bk1 = String(gdn);
          if (last.bmk !== bk1) {
            var grew = last.bmk !== '' && gdn > +last.bmk;
            last.bmk = bk1;
            var pp = el['hud-brand-pips'].children; for (var bj = 0; bj < pp.length; bj++) cls(pp[bj], 'on', bj < gdn);
            var evk = PA.CHARACTERS.evolving(s.char)[0] || null;      // V0.10.1：強化版也可能在技能組裡
            el['hud-brand-note'].textContent = evk && gdn >= evk.evolveAt ? evk.key + ' 已強化' : (gdn > 0 ? '各 +' + Math.round(DMN.damage * gdn * 100) + '%' : '');
            cls(el['hud-brand'], 'full', gdn >= DMN.max);
            if (grew) { el['hud-brand'].classList.remove('up'); void el['hud-brand'].offsetWidth; el['hud-brand'].classList.add('up'); }
          }
        }
        if (OTH) {
          var obn = s.alive ? s.ob : 0, bk2 = String(obn);
          if (last.bmo !== bk2) {
            last.bmo = bk2;
            el['hud-oath-num'].textContent = obn;
            var chn = PA.CHARACTERS.pursuits(OTH, obn);
            el['hud-oath-note'].textContent = chn > 0 ? '追擊 ×' + chn : '';
          }
          width('hud-oath-bar', obn / (OTH.max || 100));
        }
        // V0.10.1：被動 relic（「保存」幾層、第幾階、下一次還要幾秒）；誓約、被動 laststand 的狀態寫在最後一行
        if (el['hud-relic']) {
          var RLC = bkey && s.char.relic && s.pv ? s.char.relic : null, rk0 = RLC ? '1' : '';
          if (last.rlc !== rk0) {
            last.rlc = rk0; last.rlk = ''; last.rlt = -1;
            cls(el['hud-relic'], 'hidden', !RLC); cls(el['hud-relic-wrap'], 'hidden', !RLC);
            if (RLC) { el['hud-relic-name'].textContent = RLC.stack; el['hud-relic'].title = RLC.name + '：' + RLC.desc; drawIcon(el['hud-relic-icon'], 'passive', 'relic'); }
          }
          if (RLC) {
            var pvn = s.alive ? s.pv[0] : 0, rtier = PA.CHARACTERS.relicTier(RLC, pvn), rnext = Math.ceil(s.pv[1] || 0), rgd = DMN && s.alive ? s.gd : 0, rk1 = pvn + '|' + rnext + '|' + rgd;
            if (last.rlk !== rk1) {
              last.rlk = rk1;
              el['hud-relic-num'].textContent = pvn;
              el['hud-relic-note'].textContent = (rtier > 0 ? '「' + RLC.tiers[rtier - 1].name + '」' : '') + (pvn >= RLC.max ? ' 已滿' : (rgd > 0 && s.alive ? ' ' + rnext + ' 秒後 +' + Math.min(RLC.max - pvn, rgd * RLC.per) : ''));
              width('hud-relic-bar', pvn / (RLC.max || 1));
              cls(el['hud-relic'], 't3', rtier >= RLC.tiers.length);
              if (last.rlt >= 0 && rtier > last.rlt) { el['hud-relic'].classList.remove('up'); void el['hud-relic'].offsetWidth; el['hud-relic'].classList.add('up'); }
              last.rlt = rtier;
            }
          }
          var LSD = bkey && s.char.laststand && s.ls ? s.char.laststand : null, stx = '', lock = false;
          if (bkey && s.alive) {
            if (s.vw > 0) stx = '誓約 ' + s.vw.toFixed(1) + ' 秒';
            if (LSD) {
              if (s.ls[1] > 0) { stx += (stx ? '　' : '') + '生命鎖住 ' + s.ls[1].toFixed(1) + ' 秒'; lock = true; }
              else stx += (stx ? '　' : '') + '宣告：' + (s.ls[0] <= 0 ? '已用' : (DMN && s.gd >= LSD.at ? '待命' : '需 ' + LSD.at + ' 層'));
            }
          }
          if (last.bst !== stx) { last.bst = stx; el['hud-brand-st'].textContent = stx; cls(el['hud-brand-st'], 'hidden', !stx); cls(el['hud-brand-st'], 'lock', lock); if (LSD) el['hud-brand-st'].title = LSD.name + '：' + LSD.desc; }
        }
      }
      // ---- V0.12（魅魔這一類）：被動 craving 的階段面板——層名、第幾階段（羅馬數字＋一階一顆菱形）、離下一階還差幾人、這一階的效果；
      //      下面一排：被動 noble 生效之後的狀態（只寫狀態名）、奪取的加成還剩幾秒
      if (el['hud-crave']) {
        var CRV = (s.char && s.char.craving) || null, cvv = CRV ? lureF(s, 'cv') : null, crid = CRV && cvv ? s.char.id : '';
        if (last.crv !== crid) {
          last.crv = crid; last.crvK = ''; last.crvS = -1; last.crvE = '';
          cls(el['hud-crave'], 'hidden', !crid);
          if (crid) {
            el['hud-crave-name'].textContent = CRV.stack || CRV.name;
            el['hud-crave'].title = CRV.name + (CRV.desc ? '：' + CRV.desc : '');
            drawIcon(el['hud-crave-icon'], 'passive', 'craving');
            var cpp = el['hud-crave-pips']; cpp.textContent = '';
            for (i = 0; i < CRV.tiers.length; i++) { var cpi = document.createElement('i'); cpi.title = CRV.tiers[i].name + '：' + CRV.tiers[i].note; cpp.appendChild(cpi); }
          }
        }
        if (crid) {
          var cst = Math.max(1, Math.min(CRV.tiers.length, cvv[0] | 0)), cleft = Math.max(0, cvv[2] | 0), ck1 = cst + '|' + (cvv[1] | 0) + '|' + cleft;
          if (last.crvK !== ck1 && (s.alive || last.crvK === '')) {      // 倒下的那幾秒不更新（伺服器已經把擊殺數歸零、階段要等重生才重算），重生後就是第一階段
            last.crvK = ck1;
            var cps = el['hud-crave-pips'].children; for (i = 0; i < cps.length; i++) cls(cps[i], 'on', i < cst);
            el['hud-crave-stage'].textContent = STAGE_NUM[cst] || String(cst);
            el['hud-crave-next'].textContent = cleft > 0 ? '再 ' + cleft + ' 人升階' : '已是最高階段';
            el['hud-crave-note'].textContent = CRV.tiers[cst - 1].note || '';
            width('hud-crave-bar', cleft > 0 ? (CRV.per - cleft) / Math.max(1, CRV.per) : 1);
            cls(el['hud-crave'], 'top', cleft <= 0);
            cls(el['hud-crave'], 's2', cst === 2); cls(el['hud-crave'], 's3', cst >= 3);
            if (last.crvS >= 0 && cst > last.crvS) { el['hud-crave'].classList.remove('up'); void el['hud-crave'].offsetWidth; el['hud-crave'].classList.add('up'); }
            last.crvS = cst;
          }
          var NBL = s.char.noble && PA.CHARACTERS.nobleOn(s.char, cst) ? s.char.noble : null, ebv = s.alive ? lureF(s, 'eb') : null, envK = PA.CHARACTERS.skillOfKind(s.char, 'envy');
          var ntx = NBL ? NBL.state : '', etx = ebv && ebv[0] > 0 ? '奪取 +' + (ebv[1] | 0) + '%　' + secs(ebv[0]) : '';
          if (last.crvE !== ntx + '|' + etx) {
            last.crvE = ntx + '|' + etx;
            el['hud-crave-noble'].textContent = ntx; cls(el['hud-crave-noble'], 'on', !!ntx);
            if (NBL) el['hud-crave-noble'].title = NBL.state + '：技能範圍 +' + pctOf(NBL.skillRange - 1) + '，持續到死亡';
            el['hud-crave-envy'].textContent = etx; cls(el['hud-crave-envy'], 'on', !!etx);
            if (envK) el['hud-crave-envy'].title = envK.name + '：造成的傷害與移動速度提高';
          }
        }
      }
      // ---- V0.12：任何角色都可能有的狀態（給自己看的）——被魅惑、慾望幾層、卑賤之物、俯首、被奪取。名字和數字盡量讀施加的那個角色的資料
      var czv = s.alive ? lureF(s, 'cz') : null, charmed = !!(czv && czv[0] > 0);
      if (el['hud-lure']) {
        var ajv = s.alive ? (lureF(s, 'aj') || 0) : 0, bwv = s.alive ? (lureF(s, 'bw') || 0) : 0, edv = s.alive ? (lureF(s, 'ed') || 0) : 0, dsv = s.alive ? (lureF(s, 'ds') || 0) : 0;
        var hxv = s.alive ? s.hf || 0 : 0, flv = s.alive ? s.fl || 0 : 0, anyL = (s.alive && !!s.qin && (s.qin.jade > 0 || s.qin.serene > 0 || !!s.qin.boons)) || charmed || flv > 0 || ajv > 0 || bwv > 0 || edv > 0 || dsv > 0 || hxv > 0 || !!(s.alive && s.yl) || !!(s.alive && s.mm && (s.mm[2] > 0 || s.mm[3] > 0)) || !!(s.alive && s.masq && s.masq.vx) || !!(s.alive && s.kennel) || !!(s.alive && s.realm && (s.realm.rs || s.realm.rows || (s.realm.hop && s.realm.hop[3] > 0))) || !!(s.alive && s.bloom && (s.bloom.on || s.bloom.n || s.bloom.rapt > 0 || s.bloom.root > 0)) || !!(s.alive && s.elegy && (s.elegy.verso || s.elegy.life || s.elegy.death || s.elegy.no > 0 || s.elegy.half > 0 || s.elegy.grief > 0)) || !!(s.alive && s.mae && ((s.mae.song && !(s.mae.on && s.mae.play)) || s.mae.foe || s.mae.lag > 0)), fat = s.alive && s.fate ? s.fate : null, fatOn = !!fat && !!(fat.cov || fat.tied || fat.mark || fat.fv); anyL = anyL || fatOn;
        var wyv = s.alive ? s.wyrm : null, wyL = !!wyv && (wyv.venom > 0 || wyv.slow > 0 || (wyv.on && wyv.sc < wyv.max)); anyL = anyL || wyL;      // V0.63
        if (last.lureOn !== anyL) { last.lureOn = anyL; cls(el['hud-lure'], 'hidden', !anyL); }
        if (anyL || last.lureWas) {
          last.lureWas = anyL;
          var LS = lureSrc(charmed ? czv[1] : 0), CHS = PA.CHARACTERS;
          var lcm = LS && LS.charm, lab = LS && LS.abject, lhz = LS ? CHS.skillOfKind(LS, 'haze') : null, lpr = LS ? CHS.skillOfKind(LS, 'pride') : null, len = LS ? CHS.skillOfKind(LS, 'envy') : null;
          lureRow('cz', charmed, '被' + (lcm ? lcm.name : '魅惑'), '不能操作', charmed ? secs(czv[0]) : '', lcm ? lcm.name + '：' + lcm.desc : '被魅惑：不能操作，不由自主走向對方');
          // V0.21：驚惶、禮物的五種效果。s.yl = [驚惶, 新雪橇, 空盒子, 彩燈, 煤炭 還剩幾秒, 玩具劍的倍率]
          var yl = (s.alive && s.yl) || NO_YL, YC = CHS.get('yulefiend'), YT = YC.terror, YG = YC.gifts;
          lureRow('pn', yl[0] > 0, yl[6] ? '恐慌' : '驚惶', '受傷 +' + YT.taken + '・傷害 −' + YT.dealt, yl[0] > 0 ? secs(yl[0]) : '', YT.name + '：' + YT.desc);
          lureRow('tg', yl[3] > 0, '被彩燈纏住', '走不動', yl[3] > 0 ? secs(yl[3]) : '');
          lureRow('cl', yl[4] > 0, '煤炭', '燃燒中', yl[4] > 0 ? secs(yl[4]) : '');
          lureRow('eb', yl[2] > 0, '空盒子', '移速 −' + pctOf(YG.bad.empty.slow), yl[2] > 0 ? secs(yl[2]) : '');
          lureRow('sd', yl[1] > 0, '新雪橇', '移速 +' + pctOf(YG.good.sled.speed), yl[1] > 0 ? secs(yl[1]) : '');
          lureRow('ty', yl[5] > 0, '玩具劍', '下一擊傷害 ×' + yl[5], '');
          var kmv = (s.alive && s.mm) || NO_YL, KMC = CHS.get('miko');      // V0.27（巫女）：被絲線束縛、荒魂的火
          var kmvSlow = !!s.bdSlow;
          lureRow('bd', kmv[2] > 0, '赤紅絲線', kmvSlow ? '移速減半' : '不能移動、攻擊、放技能', kmv[2] > 0 ? secs(kmv[2]) : '', kmvSlow ? '赤紅絲線：綁不住你，只是走得慢' : '赤紅絲線：走不動，也不能攻擊、丟東西、放技能；巫女的神樂、隊友的清淨事祓解得掉');
          lureRow('hf', kmv[3] > 0, '荒魂之火', '持續燒傷', kmv[3] > 0 ? secs(kmv[3]) : '', KMC.hell.name + '：' + KMC.hell.desc);
          // V0.33（福爾圖娜）：盟約、命運目標、連在自己身上的線、兩種獎勵
          var fcv = fat && fat.cov, fto = fat && fat.tied, ffv = (fat && fat.fv) || NO_YL, FTC = CHS.get('fortuna');
          lureRow('fc', !!fcv, '盟約', fcv ? nameOf(fcv[0]) + (fcv[4] ? '' : (fcv[2] > 0 ? '・' + Math.ceil(fcv[2]) + ' 秒後能剪' : (PA.Touch && PA.Touch.active ? '・可以剪斷' : '・F 剪斷'))) : '', fcv ? secs(fcv[1]) : '', '盟約：兩人互相打不到，時間到就變回敵人');
          if (el['hud-lure-fc']) cls(el['hud-lure-fc'], 'low', !!fcv && fcv[1] <= 3);
          lureRow('fo', !!fat && fat.mark > 0, '命運目標', '受到的傷害 +20%', fat && fat.mark > 0 ? secs(fat.mark) : '');
          lureRow('ft', !!fto && !fcv, fto && fto[1] === 2 ? '銀線' : '金線', !fto ? '' : (!fto[3] ? '太遠了，暫時沒有作用' : (fto[1] === 2 ? '移速 +10%・冷卻加快' : (fat.fg > 0 ? '護命 ' + fat.fg + ' 秒後才能再發動' : '擋下一次致命傷'))), fto ? secs(fto[2]) : '', FTC.ties.name + '：' + FTC.ties.desc);
          lureRow('fs', ffv[0] > 0, '命運：移速', '+' + pctOf(FTC.foresee.move), ffv[0] > 0 ? secs(ffv[0]) : '');
          lureRow('fp', ffv[1] > 0, '命運：傷害', '+' + pctOf(FTC.foresee.dealt), ffv[1] > 0 ? secs(ffv[1]) : '');
          var vxv = s.alive && s.masq ? s.masq.vx : null;
          lureRow('vx', !!vxv, '緩速', vxv ? '移速 −' + vxv[1] + '%' : '', vxv ? secs(vxv[0]) : '', '被鞭子抽中，或跨過地上凝固的血');      // V0.43
          var WYC = CHS.get('lindworm'), WYB = WYC ? PA.WEAPONS[PA.weaponConfig.index.venombreath] : null;      // V0.63（林德蠕龍）
          lureRow('vn', !!wyv && wyv.venom > 0, '中毒', '持續扣血（不看護甲）', wyv && wyv.venom > 0 ? secs(wyv.venom) : '', WYB ? WYB.name + '：' + WYB.breath.poisonTime + ' 秒共 ' + WYB.breath.poison + ' 傷害，再中一次重新計時' : '');
          lureRow('vs', !!wyv && wyv.slow > 0, '毒液', wyv && wyv.slow > 0 ? '移速 −' + wyv.slow + '%' : '', '', '踩在地上的毒液裡：走出去就恢復');
          lureRow('dr', !!wyv && wyv.on && wyv.sc < wyv.max, WYC ? WYC.dragonscale.name : '龍鱗', wyv && wyv.on ? (wyv.sc > 0 ? Math.ceil(wyv.sc) + '／' + wyv.max : '剝落了：減傷剩 ' + Math.round(WYC.dragonkin.taken * 100) + '%') : '', wyv && wyv.on && wyv.regen > 0 ? secs(wyv.regen) + '後長回' : '', WYC ? WYC.dragonscale.name + '：' + WYC.dragonscale.desc : '');
          // V0.65（利刃）：國度的燃燒、破滅、腐敗、強力緩速（混亂、凋零、恐懼用原本的顯示），寫在身上的算式；自己是利刃：下一刀必定暴擊
          var rmv = s.alive ? s.realm : null, rs0 = (rmv && rmv.rs) || NO_YL, RMC = CHS.get('blade'), RMD = RMC.death;
          lureRow('ra', rs0[0] > 0, '國度：燃燒', '每秒 −' + RMD.burn + '，流血每秒 −' + RMD.bleed, rs0[0] > 0 ? secs(rs0[0]) : '', RMD.name + '：' + RMD.desc);
          lureRow('rb', rs0[1] > 0, '破滅', '護甲、護盾每秒 −' + RMD.ruin, rs0[1] > 0 ? secs(rs0[1]) : '');
          lureRow('rc', rs0[2] > 0, '腐敗', '治療變成傷害', rs0[2] > 0 ? secs(rs0[2]) : '');
          lureRow('rd', rs0[3] > 0, '強力緩速', '移速 −' + pctOf(RMD.slow), rs0[3] > 0 ? secs(rs0[3]) : '');
          lureRow('re', !!rmv && rmv.rows > 0, '坍縮範式', rmv && rmv.rows ? rmv.rows + '／' + RMC.paradigm.need + ' 行' : '', rmv && rmv.rows ? secs(rmv.rowsLeft) : '', RMC.paradigm.name + '：' + RMC.paradigm.desc);
          lureRow('rf', !!rmv && !!rmv.hop && rmv.hop[3] > 0, '必定暴擊', '下一刀', rmv && rmv.hop && rmv.hop[3] > 0 ? secs(rmv.hop[3]) : '');
          // V0.64（獵犬）：飛彈、後門與乘客、維修；任何角色：坐在車上、下車的掩護、被鎖定、被標定
          var kn = s.alive ? s.kennel : null, KNC = CHS.get('hound'), KNR = KNC.skills[1], knW = W[PA.weaponConfig.missileW], knRid = kn && kn.riders ? kn.riders.length : 0;
          lureRow('km', !!kn && kn.on && (kn.lock > 0 || kn.reload > 0), kn && kn.lock ? (kn.lockP >= 1 ? '飛彈已鎖定' : '飛彈鎖定中') : '飛彈裝填中', kn && kn.lock ? (kn.lockP >= 1 ? '現在發射會追著他' : Math.round(kn.lockP * 100) + '%') : '換成自動砲照樣裝填', kn && kn.reload > 0 ? secs(kn.reload) : '');
          lureRow('kd', !!kn && kn.on && !kn.solo && (kn.door > 0 || knRid > 0), '後門', kn && kn.on ? (['關著', '正在開', '開著：最高速度 ' + KNR.openSpeed, '正在關'][kn.door] || '') + '　乘客 ' + knRid + '／' + KNR.seats : '', '', KNR.desc);
          lureRow('kf', !!kn && kn.on && kn.fix > 0, '自動維修', '車動不了；受到傷害就中斷', kn && kn.fix > 0 ? secs(kn.fix) : '');
          lureRow('kc', !!kn && kn.cab > 0, '在車上', kn && kn.cab ? (kn.cabDoor === 2 ? '門開著：按方向鍵或 F 下車' : '門關著：不會受傷，按 F 開門下車') : '', '');
          lureRow('ke', !!kn && kn.esc > 0, '下車掩護', '護甲 +' + KNR.armor + '、移速 +' + pctOf(KNR.haste), kn && kn.esc > 0 ? secs(kn.esc) : '');
          lureRow('kl', !!kn && (kn.lkd > 0 || kn.inc > 0), kn && kn.inc > 0 ? '飛彈來襲' : (kn && kn.lkd === 2 ? '被飛彈鎖定' : '有人在鎖定你'), kn && kn.inc > 0 ? '×' + kn.inc + '　躲到牆後面' : '躲進煙裡、牆後面，或貼到 ' + knW.missile.minLock + ' px 以內', '');
          lureRow('kb', !!kn && kn.brn > 0, '砲彈的火', '燃燒中', kn && kn.brn > 0 ? secs(kn.brn) : '');      // V0.64.2
          lureRow('kt', !!kn && kn.tg > 0, '被標定', '躲進煙裡也看得到你', kn && kn.tg > 0 ? secs(kn.tg) : '');
          var blm = s.alive ? s.bloom : null, BLC = CHS.get('happyrose').thrill, blh = !!blm && blm.rapt > 0 && blm.rapt > blm.raptAll / 2;      // V0.62（快樂玫瑰）
          lureRow('bq', !!blm && blm.n > 0, '身上的' + BLC.stackName, blm && blm.n ? blm.n + '／' + BLC.max + (blm.n >= BLC.need ? '　滿了：小心被引爆' : '') : '', blm && blm.n ? secs(blm.left) : '', BLC.name + '：' + BLC.desc);
          lureRow('br', !!blm && blm.rapt > 0, blh ? '狂喜' : '戒斷', '混亂：不能放技能，受到的傷害 +' + Math.round((BLC.taken - 1) * 100) + '%', blm && blm.rapt > 0 ? secs(blm.rapt) : '', BLC.dazeName);
          lureRow('bz', !!blm && blm.root > 0, '定身', '走不動', blm && blm.root > 0 ? secs(blm.root) : '');
          lureRow('bp', !!blm && blm.on, blm && blm.swell > 0 ? '蓄力中' : BLC.stackName + '滿 ' + BLC.need + ' 層', blm && blm.on ? (blm.swell > 0 ? '被暈眩、抓住，或對方跑遠就中斷' : blm.ready ? blm.ready + ' 人' : '最多 ' + blm.most + ' 層') : '', blm && blm.swell > 0 ? secs(blm.swell) : '', BLC.name + '：' + BLC.desc);
          var ely = s.alive ? s.elegy : null, elw = !!ely && (ely.life > 0 || ely.death > 0), ELC = CHS.get('banshee');      // V0.51（女妖）
          lureRow('mo', elw, '身上的蝴蝶', elw ? (ely.life ? '生 ' + ely.life + '／' + ELC.moths.need : '') + (ely.life && ely.death ? '　' : '') + (ely.death ? '死 ' + ely.death + '／' + ELC.moths.need : '') : '', elw ? secs(Math.max(ely.lifeT, ely.deathT)) : '', ELC.moths.name + '：' + ELC.moths.desc);
          lureRow('nh', !!ely && ely.no > 0, '無法回復', '回復生命沒有作用', ely && ely.no > 0 ? secs(ely.no) : '');
          lureRow('hh', !!ely && ely.half > 0 && !(ely.no > 0), '治療減半', '受到的治療 −50%', ely && ely.half > 0 ? secs(ely.half) : '');
          lureRow('gr', !!ely && ely.grief > 0, '哀傷', '受到的傷害 +10%', ely && ely.grief > 0 ? secs(ely.grief) : '');
          var vso = ely && ely.verso, VR = CHS.skillOfKind(ELC, 'rewrite');      // V0.53（女妖的第二組）
          lureRow('hy', !!vso && vso.boonT > 0, CHS.truths[2], vso && vso.boonT > 0 ? PA.Verso.boonText(vso.boon) : '', vso ? secs(vso.boonT) : '', VR.name + '：' + VR.desc);
          lureRow('nt', !!vso && vso.absent > 0, CHS.truths[1], '無敵、不受控制', vso ? secs(vso.absent) : '');
          if (vso && vso.hush > 0 && s.act === PA.ACT.KEEN) vso.hush = 0;      // 自己在唱
          lureRow('rg', !!vso && (vso.ring > 0 || vso.hush > 0), vso && vso.hush > 0 ? '聲音不見了' : '耳鳴', vso && vso.hush > 0 ? '快離開她身邊' : '聽不清腳步聲', vso ? secs(vso.hush > 0 ? vso.hush : vso.ring) : '');
          var mae = s.alive ? s.mae : null, msg = mae && mae.song, mfo = mae && mae.foe, EQ = PA.Ensemble;      // V0.47（樂團指揮）
          lureRow('sg', !!msg && !(mae.on && mae.play), msg ? '♪ ' + EQ.songOf(msg[0]).en : '', msg ? EQ.say[msg[0]][0] + (msg[2] < 100 ? '（減半）' : '') + (mae.mate && mae.mate[1] >= 0 && mae.mate[1] <= 15 ? '　快從頭再奏了' : '') : '', msg ? secs(msg[1]) : '', msg ? EQ.songOf(msg[0]).desc : '');
          lureRow('se', !!mfo, mfo ? '敵方　' + EQ.songOf(mfo[0]).en : '', mfo ? EQ.say[mfo[0]][1] : '', mfo ? secs(mfo[1]) : '', mfo ? EQ.songOf(mfo[0]).desc : '');
          lureRow('lg', !!(mae && mae.lag > 0), '音波', '攻速 −10%', mae && mae.lag > 0 ? secs(mae.lag) : '', '被指揮棒的音波打中');
          var flIn = !!(s.realm && s.realm.rs);      // V0.65：國度的恐懼是往中心跑
          lureRow('fl', flv > 0, '恐懼', flIn ? '不能操作，往中心跑' : '不能操作，往反方向逃', flv > 0 ? secs(flv) : '', flIn ? '恐懼：不能操作，不由自主往國度的中心跑' : '恐懼：不能操作，不由自主往反方向逃');      // V0.17
          lureRow('ds', dsv > 0, '慾望', '滿了會被' + (lcm ? lcm.name : '魅惑'), dsv + '／' + (lhz ? lhz.stacks : 3), lhz ? lhz.name + '：' + lhz.desc : '慾望');
          lureRow('aj', ajv > 0, lab ? lab.state : '卑賤之物', '流血・移速 −' + pctOf(lab ? lab.slow : 0.25), ajv > 0 ? secs(ajv) : '', lab ? lab.state + '：' + lab.desc : '卑賤之物：流血、移動速度降低');
          lureRow('bw', bwv > 0, '俯首', '對方對你的傷害 +' + pctOf(lpr ? lpr.bonus : 0.2), bwv > 0 ? secs(bwv) : '', lpr ? lpr.name + '：' + lpr.desc : '俯首');
          lureRow('hx', hxv > 0, '魔彈之火', '持續燒傷', hxv > 0 ? secs(hxv) : '', '魔彈之火：藍黑色的火持續燒傷，再被打中只會重新計時');      // V0.16
          lureRow('dc', s.alive && !!s.dc && s.dc.aid > 0, '緊急醫療', '每秒 +3 生命', s.dc && s.dc.aid > 0 ? secs(s.dc.aid) : '', '緊急醫療：傷害控制的醫療包，10 秒內每秒回復 3 生命');      // V0.71
          // V0.68（如意）：自己的寶珠、別人給的高山流水、伯牙絕弦抽到的正面狀態
          var qn = s.alive ? s.qin : null, qb = qn && qn.boons, qbs = qb ? ['移速', '減傷', '回復', '冷卻', '寶珠+25'].map(function (nm, qi) { return qb[qi] > 0 ? nm + ' ' + Math.ceil(qb[qi]) : ''; }).filter(Boolean) : [];
          lureRow('yj', !!qn && qn.jade > 0, '如意寶珠', qn && qn.jade > 0 ? qn.jade + '／' + qn.max : '', '傷害 −15%', '如意寶珠：受傷先扣它；還在的時候受到的傷害 −15%，兩成機率把一半還給攻擊者');
          lureRow('ys', !!qn && qn.serene > 0, '高山流水', '不受任何控制', qn && qn.serene > 0 ? secs(qn.serene) : '', '高山流水：免疫所有負面效果、擊退、抓取和強制位移');
          lureRow('yb', qbs.length > 0, '斷弦', qbs.join('・'), '', '伯牙絕弦：隊友倒下時得到的正面狀態，各還剩幾秒');
          lureRow('ed', edv > 0, '被奪取', '傷害與移速 −' + pctOf(len ? len.weaken : 0.2), edv > 0 ? secs(edv) : '', len ? len.name + '：' + len.desc : '被奪取');
        }
      }
      jadeHud(s);                                           // V0.68（如意）：全隊的寶珠
      pactHud(s);                                           // V0.16（魔彈射手）
      fateHud(s, width); covSlot(s);                        // V0.33（福爾圖娜）
      elegyHud(s);                                          // V0.51（女妖）
      maeHud(s, width);                                     // V0.47（樂團指揮）
      masqHud(s, width);                                    // V0.43（魅影）
      offerHud(s, width);                                   // V0.27（巫女）
      giftHud(s, width);                                    // V0.21（聖誕魔人）
      skinHud(s, width);                                    // V0.17（皮行者）
      width('hud-st-bar', s.st / (s.stMax || CFG.STAMINA_MAX));
      // 大劍（V0.49.1）：體力條上標出一刀要多少，不夠就變成暗紅
      var hw = W[s.w], hc = hw && hw.heft && !(PA.Net.eq && PA.Net.eq.free) && !(s.go && s.go.champ > 0) ? hw.heft.stamina || 0 : 0, sc = s.ex || (hc && s.st < hc * (s.stMax || CFG.STAMINA_MAX) - 0.05) ? (hc ? '#a8483c' : '#7a5d6a') : '#3e9be6';
      if (last.hc !== hc) { last.hc = hc; el['hud-st-need'].style.left = hc * 100 + '%'; cls(el['hud-st-need'], 'hidden', !hc); }
      if (last.sc !== sc) { last.sc = sc; el['hud-st-bar'].style.background = sc; }

      // ---- 武器
      var slots = s.slots || [], sig = slots.join(','), Wp = W[s.w], pos = slots.indexOf(s.w);
      if (last.slotSig !== sig) { last.slotSig = sig; last.slot = -2; buildSlots(slots); }
      set('hud-weapon-name', (pos >= 0 && pos < 9 ? (pos + 1) + ' · ' : '') + weaponName(s.w));
      if (Wp && Wp.type === 'gun' && Wp.noAmmo) {          // 不耗彈藥的槍（夜宴）：彈匣顯示 ∞，沒有備彈
        set('hud-mag', '∞'); set('hud-res', '');
        if (Wp.circle) set('hud-mag', s.hr > 0.02 ? s.hr.toFixed(1) : '∞');      // V0.16 魔彈：下一發還要幾秒
        cls(el['hud-mag'], 'low', !!Wp.circle && s.hr > 0.02); cls(el['hud-ammo'], 'inf', true);      // 不顯示「/」
        if (last.ammoHidden !== false) { last.ammoHidden = false; el['hud-ammo'].style.visibility = 'visible'; }
      } else if (Wp && Wp.missile) {                       // V0.64 飛彈：沒有備彈，打完自己裝填（顯示還要幾秒）
        var mrl = s.kennel && s.kennel.reload > 0 ? s.kennel.reload : 0;
        set('hud-mag', mrl > 0 ? mrl.toFixed(1) : String(s.mag)); set('hud-res', ''); cls(el['hud-mag'], 'low', mrl > 0 || s.mag <= 1); cls(el['hud-ammo'], 'inf', true);
        if (last.ammoHidden !== false) { last.ammoHidden = false; el['hud-ammo'].style.visibility = 'visible'; }
      } else if (Wp && Wp.type === 'gun') {
        set('hud-mag', String(s.mag)); set('hud-res', String(s.res));
        cls(el['hud-mag'], 'low', s.mag <= Math.ceil(Wp.mag * 0.25)); cls(el['hud-ammo'], 'inf', false);
        if (last.ammoHidden !== false) { last.ammoHidden = false; el['hud-ammo'].style.visibility = 'visible'; }
      } else if (last.ammoHidden !== true) { last.ammoHidden = true; el['hud-ammo'].style.visibility = 'hidden'; }
      width('hud-reload-bar', Wp && Wp.circle ? (s.hr > 0.02 ? 1 - s.hr / Wp.cooldown : 1) : Wp && Wp.missile && s.kennel && s.kennel.reload > 0 ? 1 - s.kennel.reload / Wp.reload : (s.rl > 0 ? 1 - s.rl : 0));      // V0.64：飛彈是裝填
      if (last.slot !== pos) {
        var kids = el['hud-slots'].children;
        for (i = 0; i < kids.length; i++) cls(kids[i], 'on', i === pos);
        last.slot = pos;
      }
      // 還沒解鎖的武器（V0.8.1 硬血長矛要「杯中滿溢」）：那一格變暗、打上鎖
      // V0.12：要被動 craving 升到某一階才能用的武器（角色資料的 stageLocks）也一樣上鎖，武器欄下面多一行寫第幾階段解鎖
      var lockSig = '', stgNow = stageOf(s), stLocks = s.char && s.char.stageLocks ? s.char.stageLocks : null;
      if (s.char && (s.char.locks || stLocks)) for (i = 0; i < slots.length; i++) {
        var lwid = W[slots[i]] ? W[slots[i]].id : '';
        lockSig += (s.char.locks && !PA.CHARACTERS.weaponUnlocked(s.char, lwid, s.ps || 0)) ? '0' : (stageLocked(s.char, lwid, stgNow) ? 's' : '1');
      }
      if (last.lockSig !== lockSig + '|' + sig) {
        last.lockSig = lockSig + '|' + sig;
        var sk2 = el['hud-slots'].children, lockTxt = [];
        for (i = 0; i < sk2.length; i++) {
          var lch = lockSig.charAt(i), lw = W[slots[i]];
          cls(sk2[i], 'locked', lch === '0' || lch === 's');
          if (lch === 's' && lw) {
            var lnm = stageName(s.char.craving, stLocks[lw.id]) + '解鎖';
            sk2[i].title = lw.name + '（' + lnm + '）'; lockTxt.push('🔒 ' + (i + 1) + '：' + lnm);
          } else if (lw) sk2[i].title = lw.name;
        }
        if (el['hud-slot-lock']) { el['hud-slot-lock'].textContent = lockTxt.join('　'); cls(el['hud-slot-lock'], 'hidden', !lockTxt.length); }
      }

      // ---- Q / E / C 三個技能欄（角色的主動技能）：冷卻遮罩由下往上退；蓄力時下面的條由左往右；瞄準眉心開著時條由右往左退
      var skills = s.skills || [], cds = s.cds || [], charging = s.sk === 1, ss = s.ss === undefined ? -1 : s.ss, fo = s.fo || 0, foDur = 0, held, bar = -1;
      var cid = s.char ? s.char.id : '', cfs = s.cfs === undefined ? -1 : s.cfs, cfu = s.cfu === undefined ? -1 : s.cfu, cfOn = (s.cf || 0) > 0;
      var hzv = s.alive ? (lureF(s, 'hz') || 0) : 0, ebs = s.alive ? lureF(s, 'eb') : null;      // V0.12：香霧還剩幾秒、奪取的加成 [還剩幾秒, 加成 %]
      for (i = 0; i < 3; i++) {
        def = skills[i] || null; cd = def ? Math.max(0, cds[i] || 0) : 0;
        var wail = def && def.k && def.k.endless && s.elegy && s.elegy.endless ? def.k.endless : null;      // V0.51：十層淚水，C 換成無盡悲嘆
        id = def ? def.sig + (wail ? '!' : '') : '';
        if (last['skid' + i] !== id) {
          last['skid' + i] = id;
          el['hud-skill-name-' + i].textContent = def ? (wail || def).name : '—'; if (i === 0) { last.soN = undefined; cls(el['hud-skill-0'], 'note', false); }
          el['hud-skill-' + i].title = def ? ((wail || def).name + '（' + SKILL_KEYS[i] + '）' + (def.desc ? '：' + (wail || def).desc : '')) : '這個角色這一格沒有技能';
          var cv = el['hud-skill-icon-' + i];
          if (wail) drawIcon(cv, 'cendless', cid); else if (def) drawIcon(cv, def.id ? 'skill' : 'cskill', def.id || (cid + ':' + (def.k && def.k.uid !== undefined ? def.k.uid : i))); else cv.getContext('2d').clearRect(0, 0, cv.width, cv.height);
          cls(el['hud-skill-' + i], 'empty', !def);
        }
        var kk = def ? def.k : null;
        var hazeOn = !!kk && kk.kind === 'haze' && hzv > 0;                                        // V0.12：香霧展開中——冷卻的遮罩先不蓋（那一格亮著、寫還剩幾秒），散掉之後才看得到冷卻
        var hazeWind = !!kk && kk.kind === 'haze' && cfOn && (cfu >= 0 ? kk.uid === cfu : cfs === i);   //        香霧蓄力中：寫還要蓄幾秒
        var h = def && def.cooldown && !hazeOn ? Math.round(Math.min(1, cd / (wail ? wail.cooldown : def.cooldown)) * 100) : 0;
        if (last['cdh' + i] !== h) { last['cdh' + i] = h; el['hud-skill-cd-' + i].style.height = h + '%'; }
        var need = !kk ? 0 : (kk.kind === 'transfuse' ? kk.minCost : (kk.cost || 0));
        var lack = need ? Math.max(0, need - (kk.kind === 'vow' ? Math.max(0, s.ob || 0) : (s.bl || 0))) : 0;      // V0.10.1：誓約消耗的是被動 oath 的層數
                                        // 要消耗層數的技能（永恆血夜、體液循環）：層數不夠就不亮，圖示上寫還差幾層
        if (kk && kk.piece && s.mae && s.mae.on && (s.mae.ph !== 1 || !(s.mae.nx === kk.piece || (kk.piece === 1 && s.mae.nx === 5)))) lack = 0.1;      // V0.47：還沒登台、V0.48：還沒輪到這一首（只變灰，不寫數字）
        if (kk && kk.piece && s.mae && s.mae.on && s.mae.ph === 1 && s.mae.nx === kk.piece && s.mae.wait > 0.05) { cd = s.mae.wait; h = Math.round(Math.min(1, cd / s.char.aux.minPlay) * 100); if (last['cdh' + i] !== h) { last['cdh' + i] = h; el['hud-skill-cd-' + i].style.height = h + '%'; } }      // 上一首還沒演滿 15 秒
        if (kk && kk.kind === 'pop' && s.bloom && s.bloom.on && !s.bloom.ready && !(s.bloom.swell > 0)) lack = 0.1;      // V0.62：還沒有人快感滿層（只變灰，不寫數字）
        if (kk && kk.kind === 'decon') lack = s.lunar && s.lunar.on && (s.lunar.murk > 0 || s.lunar.n < kk.cost) ? 0.1 : 0;      // V0.66：消耗的是光澤（不是血宴）——不夠或混濁時變灰，不寫數字
        if (kk && kk.kind === 'furioso' && s.masq && s.masq.on) lack = nineLeft(s.masq.got);      // V0.43：還有幾種武器沒命中過
        if (kk && kk.kind === 'gnaw' && kk.level > 0 && s.char && s.char.hunger) {             // 主動的食人巫術（V0.7.2）：飢餓的等級不夠就不亮，圖示上寫還要再吃幾人
          var gtier = s.char.hunger.tiers[kk.level - 1];
          lack = gtier ? Math.max(0, gtier.at - (s.dk || 0)) : 0;
        }
        var timed = !kk ? 0 : (kk.uid === s.emu && s.em > 0 ? s.em : (kk.uid === s.fzu && s.fz > 0 ? s.fz : (kk.uid === s.odu && s.od > 0 ? s.od : 0)));   // 強化武器、飢餓狂暴、超速進擊：這個技能的效果還剩幾秒
        if (hazeOn) timed = hzv;                                                                  // V0.12：香霧展開中、奪取的加成生效中，那一格也亮著
        else if (kk && s.mm && (kk.kind === 'kagura' || kk.kind === 'muga')) timed = s.mm[kk.kind === 'kagura' ? 0 : 1];      // V0.27：神樂、無我還剩幾秒
        else if (kk && kk.kind === 'champion' && s.go && s.go.on) timed = s.go.champ;      // V0.45：勇士歌利亞還剩幾秒（冷卻等結束才開始算）
        else if (kk && kk.piece && s.mae && s.mae.on && s.mae.play === kk.piece) timed = s.mae.playLeft;      // V0.47：這一首還剩幾秒
        else if (kk && kk.kind === 'keening' && s.elegy && s.elegy.left > 0) timed = s.elegy.left;      // V0.51：還要哭幾秒
        else if (kk && kk.kind === 'pop' && s.bloom && s.bloom.swell > 0) timed = s.bloom.swell;      // V0.62：還要蓄力幾秒
        else if (kk && kk.kind === 'bastion' && s.imp && s.imp.on && s.alive) timed = s.imp.ward;      // V0.67：牢不可破、暴怒還剩幾秒
        else if (kk && kk.kind === 'rage' && s.imp && s.imp.on && s.alive) timed = s.imp.rage;
        else if (kk && kk.kind === 'unbind' && s.masq && s.masq.on) timed = s.masq.unb;      // V0.43：斬斷思維還剩幾秒
        else if (kk && kk.kind === 'envy' && ebs && ebs[0] > 0 && !timed) timed = ebs[0];
        var mine = !!kk && ((cfOn && (cfu >= 0 ? kk.uid === cfu : cfs === i)) || timed > 0);    // 這一格的角色技能正在作用（蓄力、施放、強化）
        if (kk && kk.kind === 'javelin' && s.imp && s.imp.cane >= 0) mine = true;      // V0.68.1：舉著鐧瞄準
        if (kk && (kk.kind === 'javelin' || kk.kind === 'onrush') && s.imp && s.imp.bare) bare = true;      // 鐧還沒飛回來：放不出來
        if (kk && kk.kind === 'onrush' && s.imp && s.imp.wind >= 0) mine = true;      // V0.67：蓄力中那一格亮著
        if (kk && s.lunar && s.alive && ((kk.kind === 'transfix' && s.lunar.aim >= 0) || (kk.kind === 'escalate' && (s.lunar.combo || s.act === PA.ACT.MLEAP)))) mine = true;      // V0.66：舉槍瞄準中、躍起和連擊中，那一格亮著
        // 超速進擊的冷卻要等結束才開始算（伺服器先記「持續 + 冷卻」），作用中顯示的是還剩幾秒，不然會看到 20
        // V0.12：香霧蓄力中寫還要蓄幾秒、展開中寫還剩幾秒（冷卻從散出來開始算，散掉之後才顯示）
        var cn = kk && (kk.kind === 'onslaught' || kk.kind === 'champion' || kk.kind === 'keening' || kk.kind === 'pop') && timed > 0 ? timed : (hazeWind ? (s.cf || 0) : (hazeOn ? hzv : cd));
        // 衝刺之後還可以再衝（V0.9.2，狼之時刻的超速）：這一格現在按得下去，圖示上寫還能衝幾次，下面的條是剩下的時間
        var again = kk && s.dg && s.dg[0] === kk.uid && s.dg[1] > 0 && s.dg[2] > 0 && s.alive ? s.dg : null;
        if (again && bar < 0) bar = Math.min(1, again[1] / (kk.againWindow || 1));
        cls(el['hud-skill-' + i], 'again', !!again);
        set('hud-skill-num-' + i, again ? '×' + again[2] : (cn > 0.05 ? (cn >= 1 ? String(Math.ceil(cn)) : cn.toFixed(1)) : (lack >= 1 && !mine ? '-' + lack : '')));
        var bare = !!kk && kk.kind === 'shed' && !!s.wr && s.wr[0] === 0;                        // V0.17：撕皮要身上有皮
        if (kk && kk.kind === 'smokeshot' && s.kennel && s.kennel.on && s.kennel.smk > 0 && s.alive) set('hud-skill-num-' + i, '×' + s.kennel.smk);      // V0.64：煙霧彈還剩幾顆
        if (kk && kk.kind === 'ramp' && s.kennel && s.kennel.on) {                              // V0.64：後門開著的時候那一格亮著；沒有隊友的模式是自動維修
          var rpN = s.kennel.solo ? '自動維修' : (s.kennel.door === 2 || s.kennel.door === 1 ? '關上後門' : def.name);
          if (last.rpN !== rpN) { last.rpN = rpN; el['hud-skill-name-' + i].textContent = rpN; }
          if (s.kennel.fix > 0) { timed = s.kennel.fix; mine = true; set('hud-skill-num-' + i, String(Math.ceil(timed))); } else if (s.kennel.door && !s.kennel.solo) mine = true;
        }
        if (kk && kk.kind === 'sortie') {                                                       // V0.45：沒有隊友的模式變灰並註明；等同意的時候寫還剩幾秒
          var soSt = s.go && s.go.on && !s.go.mates ? 1 : (s.go && s.go.ask ? 2 : 0), soN = ['', '需要隊友', '等他同意'][soSt] || def.name; bare = soSt === 1;
          if (last.soN !== soN) { last.soN = soN; el['hud-skill-name-' + i].textContent = soN; cls(el['hud-skill-' + i], 'note', soSt === 1); }
          if (soSt === 2) { timed = s.go.left; mine = true; set('hud-skill-num-' + i, String(Math.ceil(timed))); }
        }
        cls(el['hud-skill-' + i], 'lack', (lack > 0 || bare) && !mine);
        cls(el['hud-skill-' + i], 'ready', !!def && cd <= 0.05 && s.sk === 0 && s.alive && lack <= 0 && !bare && !mine && !last.pactSt);      // V0.16：被鎖鏈纏住的不亮
        if (def && def.k) {
          held = mine;
          var windK = PA.CHARACTERS.windKinds && PA.CHARACTERS.windKinds[def.k.kind];      // V0.9.4：先蓄力、再持續施放的技能——蓄力時條往右長，施放時顯示還剩多久
          if (hazeWind) bar = 1 - Math.min(1, s.cf / (def.k.charge || 1));                               // V0.12：香霧的蓄力
          else if (hazeOn) { if (bar < 0) bar = Math.min(1, hzv / (def.k.duration || 1)); }
          else if (mine && windK && s.act !== (PA.ACT ? PA.ACT.CHAR_WIND : 15)) bar = Math.min(1, s.cf / (def.k.duration || 1));
          else if (mine && (def.k.kind === 'hurl' || def.k.kind === 'rite' || windK) && def.k.charge > 0) bar = 1 - Math.min(1, s.cf / def.k.charge);    // 毀滅之戟的蓄力
          else if (timed > 0 && bar < 0) bar = Math.min(1, timed / (def.k.duration || 1));                       // 猩紅之爪、飢餓狂暴：剩下的時間
          else if (mine && def.k.kind === 'onrush' && s.imp && s.imp.wind >= 0 && bar < 0) { bar = Math.min(1, s.imp.wind / (def.k.charge || 1.5)); }      // V0.67：蓄了多少（滿了 = 放開就衝）
          else if (mine && def.k.kind === 'javelin' && s.imp && s.imp.cane >= 0 && bar < 0) bar = Math.min(1, s.imp.cane / (def.k.charge || 1));
          else if (mine && def.k.kind === 'transfix' && s.lunar && s.lunar.aim >= 0 && bar < 0) bar = Math.min(1, s.lunar.aim / (def.k.draw || 0.4));      // V0.66：長槍展開到哪了（滿了 = 放開就擲出）
          cls(el['hud-skill-' + i], 'charged', false);
        } else {
          held = !!def && ((!!def.hold && charging && (ss < 0 || ss === i)) || (!!def.toggle && fo > 0));
          if (def && def.toggle && fo > 0) foDur = def.def.duration || 1;
          cls(el['hud-skill-' + i], 'charged', !!def && !!def.hold && charging && (ss < 0 || ss === i) && s.ch >= 1);
        }
        cls(el['hud-skill-' + i], 'held', held);
        cls(el['hud-skill-' + i], 'free', !!kk && kk.kind === 'kagura');      // V0.27：神樂在混亂、恐懼的時候也放得出來
      }
      width('hud-skill-bar', charging ? s.ch : (bar >= 0 ? bar : (foDur ? fo / foDur : 0)));
      cls(el['hud-skills'], 'mute', (s.fe || 0) > 0 && s.alive);      // 混亂中（V0.8）：技能全部不能放
      cls(el['hud-skills'], 'charm', charmed);                       // 被魅惑（V0.12）：什麼都不能按，連投擲物那一格也變灰

      // ---- 終結技（R，V0.8.1）：有的角色才顯示。要被動的某一項增益才能用：還沒解鎖就不亮，圖示上寫還差幾層
      var udef = (s.char && s.char.ult && s.uc >= 0) ? s.char.ult : null, uidk = udef ? s.char.id : '';
      if (last.ult !== uidk) {
        last.ult = uidk;
        cls(el['hud-ult'], 'hidden', !udef);
        el['hud-ult-name'].textContent = udef ? udef.name : '';
        el['hud-ult'].title = udef ? (udef.name + '（R）' + (udef.desc ? '：' + udef.desc : '')) : '';
        if (udef) drawIcon(el['hud-ult-icon'], 'cskill', s.char.id + ':' + udef.uid);
      }
      if (udef) {
        var ucd = Math.max(0, s.uc || 0), uch = udef.cooldown > 0 ? Math.round(Math.min(1, ucd / udef.cooldown) * 100) : 0;
        var uOpen = PA.CHARACTERS.ultUnlocked(s.char, s.ps || 0), uTier = udef.tier >= 0 && s.char.passive ? s.char.passive.buffs[udef.tier] : null;
        var uLack = uOpen || !uTier ? 0 : Math.max(1, uTier.at - (s.bl || 0)), uOn = (s.cfu === udef.uid && (s.cf || 0) > 0);
        if (udef.kind === 'climax' && s.bloom && !s.bloom.ready) uLack = 0.1;      // V0.62：附近沒有快感滿層的人，放不出來
        if (udef.kind === 'dacapo' && s.mae) { uOn = s.mae.cast > 0; if (s.mae.ph !== 1 || s.mae.nx !== 4 || s.mae.wait > 0.05) uLack = 0.1; }      // V0.47：要在指揮台上；V0.48：急板開始 15 秒之後
        if (last.ucdh !== uch) { last.ucdh = uch; el['hud-ult-cd'].style.height = uch + '%'; }
        set('hud-ult-num', ucd > 0.05 ? (ucd >= 1 ? String(Math.ceil(ucd)) : ucd.toFixed(1)) : (uLack >= 1 ? '-' + uLack : ''));
        cls(el['hud-ult'], 'lack', uLack > 0);
        cls(el['hud-ult'], 'held', uOn);
        cls(el['hud-ult'], 'ready', ucd <= 0.05 && uLack <= 0 && s.sk === 0 && s.alive && !(s.fe > 0) && !uOn);
      }

      // ---- 附屬技能（V，V0.8）：有的角色才顯示
      var adef = (s.char && s.char.aux && s.vc >= 0) ? s.char.aux : null, aid = adef ? s.char.id : '';
      if (last.aux !== aid) {
        last.aux = aid;
        cls(el['hud-aux'], 'hidden', !adef);
        el['hud-aux-name'].textContent = adef ? adef.name : '';
        el['hud-aux'].title = adef ? (adef.name + '（V）' + (adef.desc ? '：' + adef.desc : '')) : '';
        if (adef) drawIcon(el['hud-aux-icon'], 'cskill', s.char.id + ':' + adef.uid);
      }
      if (adef) {
        var acd = Math.max(0, s.vc || 0), ach = adef.cooldown > 0 ? Math.round(Math.min(1, acd / adef.cooldown) * 100) : 0;
        if (last.acdh !== ach) { last.acdh = ach; el['hud-aux-cd'].style.height = ach + '%'; }
        cls(el['hud-aux'], 'held', (adef.kind === 'medkit' && !!s.dc && s.dc.cast >= 0) || adef.kind === 'podium' && s.act >= PA.ACT.RISE && s.act <= PA.ACT.DACAPO);      // V0.47：在指揮台上，那一格亮著（再按一次下台）
        set('hud-aux-num', acd > 0.05 ? (acd >= 1 ? String(Math.ceil(acd)) : acd.toFixed(1)) : '');
        cls(el['hud-aux'], 'lack', adef.kind === 'flue' && !s.stk);      // V0.21：還沒有煙囪可以鑽
        cls(el['hud-aux'], 'ready', !(adef.kind === 'flue' && !s.stk) && acd <= 0.05 && s.sk === 0 && s.alive && !(s.fe > 0));
      }
      // ---- 騎乘（X，V0.11）：會騎乘的角色才顯示。騎著的時候那一格寫還剩幾秒（再按一次下馬），下馬之後才是冷卻
      // V0.17（皮行者）：X 是穿上／脫下剝來的皮，用同一格——穿著的時候寫還剩幾秒，沒有皮就不亮
      var gsk = !!(s.char && s.char.guise && s.wr), mtv = gsk ? [s.wr[0] === 2 ? s.wr[1] : 0, s.wr[4] || 0] : s.mt;
      var mdef = gsk ? s.char.guise : ((s.char && s.char.mount && s.mt) ? s.char.mount : null), mid = mdef ? s.char.id : '';
      if (last.mnt !== mid && el['hud-mount']) {
        last.mnt = mid;
        cls(el['hud-mount'], 'hidden', !mdef);
        el['hud-mount-name'].textContent = mdef ? mdef.name : '';
        el['hud-mount'].title = mdef ? (mdef.name + '（X）' + (mdef.desc ? '：' + mdef.desc : '')) : '';
        if (mdef) drawIcon(el['hud-mount-icon'], 'cskill', s.char.id + ':' + mdef.uid);
      }
      if (mdef && el['hud-mount']) {
        var mOn = mtv[0] > 0, mcd = Math.max(0, mtv[1] || 0), mNo = gsk && s.wr[0] === 0;
        var mh = mOn ? Math.round(Math.min(1, mtv[0] / mdef.duration) * 100) : (mdef.cooldown > 0 ? Math.round(Math.min(1, mcd / mdef.cooldown) * 100) : 0);
        if (last.mcdh !== mh) { last.mcdh = mh; el['hud-mount-cd'].style.height = mh + '%'; }
        set('hud-mount-num', mOn ? mtv[0].toFixed(1) : (mcd > 0.05 ? (mcd >= 1 ? String(Math.ceil(mcd)) : mcd.toFixed(1)) : ''));
        cls(el['hud-mount'], 'held', mOn);
        cls(el['hud-mount'], 'lack', mNo); cls(el['hud-mount'], 'skin', gsk);
        cls(el['hud-mount'], 'ready', !mOn && !mNo && mcd <= 0.05 && s.sk === 0 && s.alive && !(s.fe > 0));
      }
      // ---- 技能組（X，V0.8）：有兩套技能的角色才顯示；寫現在是哪一套
      // V0.12：第二套要被動 craving 升到某一階才換得過去（sets.lockStage）——還鎖著的時候那一格畫第二套的圖示、打上鎖，下面寫第幾階段解鎖
      var sets = (s.char && s.char.sets) || null, gi = sets ? (s.gi ? 1 : 0) : 0, gLock = !!sets && gi === 0 && setLocked(s.char, stgNow), gsig = sets ? s.char.id + ':' + gi + (gLock ? ':L' + (sets.lockTears && s.elegy ? s.elegy.need : '') : '') : '';
      if (last.set !== gsig) {
        var gOpened = !!sets && !gLock && String(last.set).indexOf(s.char.id + ':0:L') === 0;      // 剛解鎖：閃一下
        last.set = gsig;
        cls(el['hud-set'], 'hidden', !sets);
        if (sets) {
          var gset = sets.list[gi], gshow = gLock ? 1 : gi, gown = function (g) { return g.own.filter(Boolean).map(function (k) { return k.key + ' ' + k.name; }).join('、'); };
          var glk = !gLock ? '' : sets.lockTears ? '還要 ' + (s.elegy ? s.elegy.need : sets.lockTears) + ' 層淚水' : stageName(s.char.craving, sets.lockStage) + '解鎖';
          el['hud-set-name'].textContent = gLock ? glk : gset.name;
          el['hud-set-num'].textContent = gLock ? '🔒' : String(gi + 1);
          el['hud-set'].title = sets.name + '（X 換另一套）：' + gset.name + '　' + gown(gset) + (gLock ? '\n🔒 ' + sets.list[1].name + '（' + glk + '）：' + gown(sets.list[1]) : '');
          drawIcon(el['hud-set-icon'], 'cset', PA.Sprites.hasIcon && PA.Sprites.hasIcon('cset', s.char.id + ':' + gshow) ? s.char.id + ':' + gshow : gshow);      // 角色有自己的技能組圖示就用它（V0.9.4）
          cls(el['hud-set'], 'one', gi === 0 && !gLock); cls(el['hud-set'], 'two', gi === 1); cls(el['hud-set'], 'locked', gLock);
          if (gOpened) { el['hud-set'].classList.remove('up'); void el['hud-set'].offsetWidth; el['hud-set'].classList.add('up'); }
        }
      }

      // ---- 角色的飛行（空白鍵）：有飛行的角色才顯示；沒有血宴時不亮
      var fdef = (s.char && (s.char.flight || s.char.slide || (s.char.vehicle && s.char.vehicle.boost)) && s.fc >= 0) ? s.char.flight || s.char.slide || s.char.vehicle.boost : s.char && s.char.nonlinear && s.fc >= 0 ? s.char.nonlinear : null, fid = fdef ? s.char.id : '';      // V0.64：車輛的「全速」也放在空白鍵這一格
      if (last.fly !== fid) {
        last.fly = fid;
        cls(el['hud-fly'], 'hidden', !fdef);
        el['hud-fly-name'].textContent = fdef ? fdef.name : '';
        el['hud-fly'].title = fdef ? (fdef.name + '（空白鍵）' + (fdef.desc ? '：' + fdef.desc : '')) : '';
        if (fdef) drawIcon(el['hud-fly-icon'], 'cfly', s.char.nonlinear ? 'hop' : s.char.vehicle ? 'boost' : s.char.slide ? 'slide' : (fdef.burstRadius > 0 ? 'wing' : 'bat'));      // 落地會炸開的飛行（V0.9.4 夜翼君臨）用另一個圖示
      }
      if (fdef) {
        var fcd = Math.max(0, s.fc || 0), fcool = fdef.cooldown || fdef.gap, fch = fcool > 0 ? Math.round(Math.min(1, fcd / fcool) * 100) : 0;
        var flack = s.char.passive ? Math.max(0, Math.max(fdef.need, fdef.cost) - (s.bl || 0)) : 0, hpN = fdef === s.char.nonlinear && s.realm && s.realm.hop;
        if (hpN) fch = hpN[0] < hpN[1] ? Math.round(Math.min(1, hpN[2] / fdef.regen) * 100) : 0;      // V0.65：還有次數也看得到下一次補到哪裡
        if (last.fcdh !== fch) { last.fcdh = fch; el['hud-fly-cd'].style.height = fch + '%'; }
        if (s.char.slide) { flack = (s.ex || s.st < fdef.cost * slideCost(s)) && !(s.masq && s.masq.unb > 0) ? 0.1 : 0; }      // V0.43：體力不夠滑不出去（不寫數字，只變灰）
        set('hud-fly-num', hpN && hpN[0] > 0 ? '×' + hpN[0] : s.char.slide ? '' : fcd > 0.05 ? (fcd >= 1 ? String(Math.ceil(fcd)) : fcd.toFixed(1)) : (flack > 0 ? '-' + flack : ''));
        cls(el['hud-fly'], 'lack', flack > 0);
        cls(el['hud-fly'], 'ready', fcd <= 0.05 && s.sk === 0 && s.alive && flack <= 0);
      }

      // ---- 投擲物
      var code = s.th ? s.th[0] : 0, cnt = s.th ? s.th[1] : 0, tdef = code ? throwDef(code) : null;
      if (last.thCode !== code) {
        last.thCode = code;
        el['hud-throw-name'].textContent = tdef ? tdef.name : '—';
        var tc = el['hud-throw-icon'];
        if (tdef) drawIcon(tc, 'throw', tdef.id); else tc.getContext('2d').clearRect(0, 0, tc.width, tc.height);
      }
      set('hud-throw-num', tdef ? '×' + cnt : '');
      cls(el['hud-throw'], 'empty', !tdef || cnt <= 0);

      // ---- 對戰資訊：模式、地圖、時間、目標
      var mode = s.mode || null;
      set('hud-mode', (mode ? mode.name : '') + (s.mapName ? ' · ' + s.mapName : ''));
      var ttxt, lowT = false, zw = s.mstate === 1 && mode && mode.coop ? s.zw : null;   // 喪屍模式（V0.9）：[第幾波, 階段(0 休息 1 進行中), 剩幾隻, 休息剩幾秒, 撐了幾秒]
      var bo = mode && mode.boss ? s.bo : null;           // Boss 模式（V0.10）：格式見 server/boss.js 開頭
      cls(el.hud, 'bossmode', !!(mode && mode.boss));
      HUD.boss(bo);
      if (s.mstate === 0) ttxt = '等待玩家';
      else if (zw) ttxt = zw[0] > 0 ? '第 ' + zw[0] + ' 波' : '準備';
      else if (s.mstate === 2) ttxt = '結算';
      else if (s.left >= 0) { ttxt = clock(s.left); lowT = s.left <= 30; }
      else ttxt = '';
      set('hud-timer', ttxt);
      cls(el['hud-timer'], 'low', lowT);
      var goal = '';
      if (zw) goal = (zw[1] === 1 ? '剩 ' + zw[2] + ' 隻' : (zw[0] > 0 ? '下一波 ' : '第一波 ') + Math.ceil(zw[3]) + ' 秒') + ' · 撐了 ' + clock(zw[4]);
      else if (bo && s.mstate === 1) goal = (bo[0] === 1 ? Math.ceil(bo[1]) + ' 秒後降臨 · ' : '') + '全隊還能復活 ' + bo[7] + ' 次';
      else if (mode && mode.boss) goal = '合力打倒 Boss';
      else if (mode && mode.coop) goal = '撐得越久越好';
      else if (mode && mode.scoreLimit) goal = '目標 ' + mode.scoreLimit + ' 擊殺';
      else if (mode && mode.timeLimit) goal = '時間到結算';
      if (mode && mode.damageMult && mode.damageMult !== 1) goal += ' · 傷害 ×' + mode.damageMult;
      set('hud-goal', goal);
      if (s.mstate === 2 && s.left >= 0) set('hud-end-next', '下一回合 ' + Math.ceil(s.left) + ' 秒後開始');

      // ---- 連段：伺服器說目前幾連就顯示幾連
      if ((s.cb || 0) !== last.cb) { last.cb = s.cb || 0; if (last.cb >= 2) HUD.combo(last.cb); else if (!comboTimer) HUD.combo(0); }

      set('hud-kills', String(s.kills)); set('hud-deaths', String(s.deaths));
      infoT -= s.dt;
      if (infoT <= 0) {
        infoT = 0.5;
        set('hud-info', PA.SOLO ? PA.SOLO.hudText(s) : '房間 ' + s.room + ' · ' + s.players + '/' + s.max + ' 人 · ' + (s.ping >= 0 ? s.ping + ' ms' : '-- ms') + ' · ' + s.fps + ' FPS');
      }

      // ---- 受傷紅邊、低血量
      if (hurtAlpha > 0) { hurtAlpha = Math.max(0, hurtAlpha - s.dt * 1.8); el.hurt.style.opacity = hurtAlpha.toFixed(2); }
      else if (hpPct <= 30 && s.alive) { el.hurt.style.opacity = (0.18 + 0.1 * Math.sin(performance.now() / 180)).toFixed(2); last.lowHp = true; }
      else if (last.lowHp) { last.lowHp = false; el.hurt.style.opacity = '0'; }

      // ---- 閃光彈：整個畫面變白再慢慢恢復。這一層不接收滑鼠事件，不會擋住操作。
      var fb = s.fb > 0 ? Math.round(Math.min(1, s.fb / 0.9) * 96) : 0;
      if (last.fb !== fb) { last.fb = fb; el.flash.style.opacity = (fb / 100).toFixed(2); }
    },
    hurt: function (amount) { hurtAlpha = Math.min(1, Math.max(hurtAlpha, 0.25 + amount / 90)); el.hurt.style.opacity = hurtAlpha.toFixed(2); },
    // 護甲吸收了傷害：護甲列閃一下
    // 技能橫幅（V0.9.5，角色資料的 announce）：畫面上方打出剛施放的那一招的名字。big = 最大的那一招（留久一點、字大一點）；mine = 自己放的（別人放的字偏橘）
    banner: function (name, en, ch, big, mine) {
      var b = el['hud-banner']; if (!b) return;
      el['hud-banner-who'].textContent = ch ? (ch.title ? ch.title + '　' : '') + ch.name : '';
      el['hud-banner-name'].textContent = '「' + name + '」'; el['hud-banner-en'].textContent = en || '';
      b.className = ''; void b.offsetWidth;
      b.className = 'show' + (big ? ' big' : '') + (mine ? '' : ' foe');
      if (bannerTimer) clearTimeout(bannerTimer);
      bannerTimer = setTimeout(function () { bannerTimer = null; b.classList.remove('show'); }, big ? 2600 : 1500);
    },
    // Boss 的血條（V0.10）：b = 快照的 bo；沒有 Boss 在場上就收起來。最上面的白色那一條慢半拍跟上，看得出剛剛打掉多少
    boss: function (b) {
      var n = el['hud-boss'], on = !!b && b[2] > 0 && b[0] >= 2;
      cls(n, 'hidden', !on);
      if (!on) return;
      var c = PA.CHARACTERS.at(b[3]), B = c.boss, i, t;
      if (!B) return;
      if (last.bossCh !== b[3]) {
        last.bossCh = b[3];
        n.style.setProperty('--bc', B.color); n.style.setProperty('--bd', B.dark);
        el['hud-boss-ticks'].textContent = '';
        for (i = 1; i < B.phases.length; i++) { t = document.createElement('b'); t.style.left = (B.phases[i].at * 100) + '%'; el['hud-boss-ticks'].appendChild(t); }
        set('hud-boss-epi', B.epithet); set('hud-boss-name', c.name);
      }
      var P = B.phases[b[6]] || B.phases[0];
      set('hud-boss-phase', '第 ' + (b[6] + 1) + '／' + B.phases.length + ' 階段　' + P.name);
      width('hud-boss-bar', b[5] > 0 ? b[4] / b[5] : 0); width('hud-boss-lag', b[5] > 0 ? b[4] / b[5] : 0);
      set('hud-boss-num', b[4] + ' / ' + b[5]);
      cls(n, 'guard', b[0] === 2 || b[0] === 4);
    },
    armorHit: function () { armorHitT = 0.25; cls(el['hud-hp'], 'armor-hit', true); },
    // 「無止境的飢餓」升級（V0.7.2）：飢餓那一塊閃幾下
    hungerUp: function () {
      var n = el['hud-devour']; if (!n) return;
      n.classList.remove('up'); void n.offsetWidth; n.classList.add('up');      // 重新觸發動畫
      setTimeout(function () { n.classList.remove('up'); }, 1300);
    },

    /*
     * 被動 craving 升階（V0.12；game.js 收到 'crv' 事件時呼叫）：畫面中上方打出一個大的提示——
     *   第一行「層名・第幾階段」、第二行這一階的效果、升到被動 noble 生效的那一階時再多一行「獲得「狀態名」」。階段面板也閃幾下。
     *   stage 升到第幾階；ch 角色資料（不給就用自己的角色）；got：這一次有沒有獲得 noble 的狀態（不給就照 noble.at 判斷）
     * 對戰畫面只寫狀態名（noble.state），不寫被動的名稱。
     */
    stageUp: function (stage, ch, got) {
      var b = el['hud-stageup']; ch = ch || (PA.Net && PA.Net.char) || null;
      var C = ch && ch.craving; if (!b || !C) return;
      stage = Math.max(1, Math.min(C.tiers.length, stage | 0));
      var t = C.tiers[stage - 1], N = ch.noble || null, gotN = !!N && (got === undefined || got === null ? stage === N.at : !!got);
      el['hud-stageup-title'].textContent = (C.stack || C.name) + '・' + stageName(C, stage);
      el['hud-stageup-note'].textContent = t.note || '';
      el['hud-stageup-got'].textContent = gotN ? '獲得「' + N.state + '」' : '';
      b.style.setProperty('--sc', C.color || '#ff6fb5');
      b.className = ''; void b.offsetWidth;
      b.className = 'show' + (gotN ? ' noble' : '') + (stage >= C.tiers.length ? ' top' : '');
      if (stageUpTimer) clearTimeout(stageUpTimer);
      stageUpTimer = setTimeout(function () { stageUpTimer = null; b.classList.remove('show'); }, gotN ? 4200 : 3400);
      var n = el['hud-crave'];
      if (n) { n.classList.remove('up'); void n.offsetWidth; n.classList.add('up'); }
    },

    // ---------------------------------------------------------------- 連段「N HIT」
    // n >= 2 顯示；n = 0 收起來；ended = true 表示這串連段結束了（顯示最後的數字一下再收）
    combo: function (n, ended) {
      var c = el['hud-combo'];
      if (comboTimer) { clearTimeout(comboTimer); comboTimer = null; }
      if (!n || n < 2) { c.className = ''; return; }
      c.textContent = n + ' HIT';
      c.className = 'show ' + (n >= 10 ? 't4' : (n >= 5 ? 't3' : (n >= 3 ? 't2' : 't1'))) + (ended ? ' end' : '');
      if (!ended) { void c.offsetWidth; c.classList.add('pop'); }
      else comboTimer = setTimeout(function () { comboTimer = null; c.className = ''; }, 1100);
    },

    // ---------------------------------------------------------------- 排行榜
    // dmg：Boss 模式（V0.10）每個人打了 Boss 多少傷害 { 編號: 傷害 }；有給就照傷害排、右邊寫傷害
    board: function (roster, myId, dmg) {
      function dm(p) { return dmg ? dmg[p.id] || 0 : 0; }
      var arr = Object.keys(roster || {}).map(function (k) { return roster[k]; }).filter(function (p) { return !p.npc && !p.alias; });   // 喪屍（V0.9）不上排行榜
      var cz = PA.Clash && PA.Clash.on ? PA.Clash : null, gz = PA.Heist && PA.Heist.on, hz = gz ? PA.Heist : cz;      // 兩隊對抗（V0.22 偷禮物、V0.41 團隊擊倒賽）：色塊和記號是隊伍的；偷禮物（gz）照送進的分數排
      arr.sort(function (a, b) { return (gz ? b.ht - a.ht : 0) || dm(b) - dm(a) || b.kills - a.kills || a.deaths - b.deaths || a.id - b.id; });
      var list = el['hud-board-list']; list.textContent = '';
      var shown = arr.slice(0, 8), myRank = -1, i, online = 0;
      for (i = 0; i < arr.length; i++) { if (arr[i].id === myId) myRank = i; if (!arr[i].gone) online++; }
      if (myRank >= 8) shown[7] = arr[myRank];
      shown.forEach(function (p) {
        var li = document.createElement('li'); li.className = (p.id === myId ? 'me' : '') + (p.gone ? ' gone' : '');
        var rk = document.createElement('span'); rk.className = 'rk'; rk.textContent = String(arr.indexOf(p) + 1);
        var sw = document.createElement('span'); sw.className = 'sw'; sw.style.background = hz ? hz.color(p.team ? 1 : 0) : PA.PLAYER_COLORS[(p.id - 1) % 16][0];
        var nm = document.createElement('span'); nm.className = 'nm'; nm.textContent = (hz ? hz.sign(p.team ? 1 : 0) + ' ' : '') + p.name + (p.gone ? '（斷線）' : '');
        var kd = document.createElement('span'); kd.className = 'kd'; kd.textContent = String(gz ? p.ht : dmg ? dm(p) : p.kills);
        li.appendChild(rk); li.appendChild(sw); li.appendChild(nm); li.appendChild(kd); list.appendChild(li);
      });
      el['hud-count'].textContent = online + ' 人';
      var asn = (PA.Net && PA.Net.as) || {}, anyA = Object.keys(asn).length > 0 || arr.some(function (p) { return !!PA.CHARACTERS.at(p.ch || 0).ties; }); cls(el.hud, 'assist', anyA);      // 助攻（V0.33）：場上有福爾圖娜才多這一欄
      var tb = el['hud-big-list']; tb.textContent = '';
      arr.forEach(function (p, idx) {
        var tr = document.createElement('tr'); tr.className = (p.id === myId ? 'me' : '') + (p.gone ? ' gone' : '');
        td(tr, String(idx + 1)); td(tr, (hz ? hz.sign(p.team ? 1 : 0) + ' ' : '') + p.name + (p.gone ? '（斷線）' : '')); td(tr, String(p.kills)); td(tr, String(p.deaths)); td(tr, String(asn[p.id] || 0), 'ast'); td(tr, String(dm(p)), 'dmg'); if (gz) td(tr, String(p.ht || 0), 'gift'); if (hz) tr.children[1].style.color = hz.color(p.team ? 1 : 0);
        tb.appendChild(tr);
      });
      cls(el['hud-big-board'], 'split', !!cz); if (cz) cz.board(el['hud-big-teams'], arr, myId, asn, anyA);      // V0.41：分成兩隊兩欄
    },
    bigBoard: function (on) { cls(el['hud-big-board'], 'hidden', !on); },

    // ---------------------------------------------------------------- 回合結算
    // d: {winner(id，0 = 沒有), reason, table[[id, name, kills, deaths]], myId, sec, mode}
    end: function (on, d) {
      cls(el['hud-end'], 'hidden', !on);
      if (!on || !d) return;
      var table = d.table || [], wname = '', i, mode = d.mode || null;
      for (i = 0; i < table.length; i++) if (table[i][0] === d.winner) wname = String(table[i][1]);
      var coop = !!(mode && mode.coop), zw = d.zw || null;
      if (coop) el['hud-end-title'].textContent = zw ? '撐到第 ' + zw[0] + ' 波' : '全員倒下';    // 喪屍模式（V0.9）：沒有贏家，比撐到第幾波、撐了多久
      else el['hud-end-title'].textContent = d.winner ? (d.winner === d.myId ? '你贏了這一回合' : (wname || '玩家' + d.winner) + ' 獲勝') : '回合結束，沒有贏家';
      var bo = d.bo || null, bc = bo ? PA.CHARACTERS.at(bo[0]) : null;      // Boss 模式（V0.10）：[角色, 贏了嗎, 第幾階段, 剩幾 %, 打了幾秒]
      if (bo) el['hud-end-title'].textContent = bo[1] ? '打倒了' + bc.name + '！' : '挑戰失敗';
      cls(el['hud-end-title'], 'win', bo ? !!bo[1] : (!coop && !!d.winner && d.winner === d.myId));
      el['hud-end-sub'].textContent = (mode ? mode.name + ' · ' : '') + (REASON[d.reason] || '回合結束') + (coop && zw ? ' · 存活 ' + clock(zw[1]) : '')
        + (bo ? ' · 打了 ' + clock(bo[4]) + (bo[1] ? '' : ' · ' + bc.name + '第 ' + bo[2] + ' 階段，剩 ' + bo[3] + '%') : '');
      var cz = d.hs && mode && (mode.clash || mode.ctf) ? PA.Clash : null, hz = d.hs && !cz && PA.Heist ? PA.Heist : null, hr = null;               // 偷禮物模式（V0.22）：兩隊的分數、送最多的人
      if (hz) { var hn = {}; for (i = 0; i < table.length; i++) hn[table[i][0]] = String(table[i][1]); hr = hz.result(d.hs, hn); el['hud-end-title'].textContent = hr.title; cls(el['hud-end-title'], 'win', hr.win); el['hud-end-sub'].textContent = hr.score + ' · ' + (REASON[d.reason] || ''); el['hud-end-top'].textContent = hr.top ? '送最多：' + hr.top.name + '　' + hr.top.pts + ' 分（' + hr.top.n + ' 個）' : '這一局沒有人送進禮物'; }
      cls(el['hud-end-top'], 'hidden', !hz && !cz); cls(el['hud-end'], 'split', !!cz);
      var ast = {}; (d.as || []).forEach(function (x) { ast[x[0]] = x[1]; }); if (d.as) cls(el.hud, 'assist', true);      // 助攻（V0.33）
      var tb = el['hud-end-list']; tb.textContent = '';
      for (i = 0; i < table.length; i++) {
        var r = table[i], tr = document.createElement('tr');
        tr.className = (r[0] === d.myId ? 'me' : '') + (r[0] === d.winner || (hz && r[4] === d.hs[0]) ? ' winner' : '');
        td(tr, String(i + 1)); td(tr, (hz ? hz.sign(r[4]) + ' ' : '') + String(r[1]) + (bo && i === 0 && r[4] > 0 && table.length > 1 ? '　★ 傷害最高' : '')); td(tr, String(r[2])); td(tr, String(r[3])); td(tr, String(ast[r[0]] || 0), 'ast'); td(tr, String(r[4] || 0), 'dmg'); if (hz) td(tr, String(r[5] || 0), 'gift'); if (hz) tr.children[1].style.color = hz.color(r[4]);
        tb.appendChild(tr);
      }
      if (cz) {                                                          // 團隊擊倒賽（V0.41）：兩隊兩欄、擊倒最多的人
        var cn = {}; for (i = 0; i < table.length; i++) cn[table[i][0]] = String(table[i][1]);
        hr = cz.result(d.hs, cn, el['hud-end-teams'], table, d.myId, ast, !!d.as);
        el['hud-end-title'].textContent = hr.title; cls(el['hud-end-title'], 'win', hr.win); el['hud-end-sub'].textContent = hr.score + ' · ' + (REASON[d.reason] || ''); el['hud-end-top'].textContent = hr.note;
      }
      last['hud-end-next'] = null;
      set('hud-end-next', d.sec > 0 ? '下一回合 ' + Math.ceil(d.sec) + ' 秒後開始' : '');
    },

    // 斷線重連中的提示
    net: function (on) { cls(el['hud-net'], 'hidden', !on); },

    // ---------------------------------------------------------------- 訊息
    feed: function (parts, kind, cols) {     // parts: 字串陣列，奇數位置（1, 3…）以淡色顯示
      var d = document.createElement('div'); d.className = 'item' + (kind ? ' ' + kind : '');
      parts.forEach(function (t, i) { var n = document.createElement(i % 2 ? 'em' : 'span'); n.textContent = t; if (cols && cols[i]) n.style.color = cols[i]; d.appendChild(n); });      // cols（V0.41）：第幾段用什麼顏色
      var f = el['hud-feed']; f.appendChild(d);
      while (f.children.length > 6) f.removeChild(f.firstChild);
      setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 6000);
    },
    // killer 是空字串表示沒有擊殺者（例如被沒有主人的爆炸波及）
    // label：要顯示的招式名稱（角色技能用它顯示真正的技能名；不給就用武器名稱）
    // cols：[擊倒的人, 倒下的人] 的名字用什麼顏色（V0.41，兩隊對抗的隊色）
    killFeed: function (killer, weapon, victim, kind, label, cols) {
      var wn = label || weaponName(weapon);
      if (killer) HUD.feed([killer, wn, victim], kind, cols && [cols[0], '', cols[1]]); else HUD.feed([victim, '倒下了（' + wn + '）'], kind, cols && [cols[1]]);
    },
    // kind: 'kill'（擊倒提示，字比較大）或省略
    toast: function (text, color, kind) {
      var t = el['hud-toast']; t.textContent = text; t.style.color = color || '';
      t.className = 'show' + (kind ? ' ' + kind : '');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function () {
        toastTimer = null; t.classList.remove('show');
        var n = toastQ.shift();                          // 排隊的那一則（toastNext）：等這一則收起來再出來
        if (n) setTimeout(function () { if (toastTimer) toastQ.unshift(n); else HUD.toast(n[0], n[1], n[2]); }, 150);   // 這 0.15 秒裡又來了一則：排回最前面，等它播完
      }, kind === 'tier' ? 3000 : kind === 'kill' ? 2000 : 1600);
    },
    // 排在目前這一則後面（V0.7.2：無止境的飢餓升級。同一個瞬間的擊殺訊息會蓋掉直接顯示的提示，所以等它播完再出來）
    toastNext: function (text, color, kind) {
      if (!toastTimer) { HUD.toast(text, color, kind); return; }
      toastQ.push([text, color, kind]); if (toastQ.length > 2) toastQ.shift();
    },
    death: function (on, killer, weapon, label) {
      cls(el['hud-death'], 'hidden', !on);
      var wn = label || weaponName(weapon);
      if (on) el['hud-death-by'].textContent = killer ? ('被 ' + killer + ' 用' + wn + '擊倒') : ('被' + wn + '擊倒');
    },
    // out：Boss 模式（V0.10）全隊的復活次數用完了，等隊友打完
    deathCount: function (sec, out) { set('hud-death-count', out ? '復活次數用完了，看隊友打完這一場' : sec > 0 ? (sec.toFixed(1) + ' 秒後重生') : '重生中…'); },
    weaponName: weaponName,
    drawIcon: drawIcon,                    // 觸控按鈕用同一套圖示
    chainF: null, putChain: function (cv, f) { putPix(cv, [[PA.HexArt.chains(f), 0]]); }      // V0.16：纏住技能的鎖鏈現在是第幾格（觸控按鈕用同一套）
  };
})();
