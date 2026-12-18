/*
 * PIXEL ARENA - 大廳：模式與地圖選擇、Loadout 配置、武器圖鑑、排行榜、玩家資料
 *
 * 這個檔案只負責畫面與選擇，不決定任何戰鬥結果：
 *   - 所有數值都直接讀 shared/weapons.js（PA.WEAPONS / PA.SKILLS / PA.THROWABLES / PA.EQUIPMENT），不在這裡另外寫一份
 *   - 配置用 PA.Loadout.normalize 預先整理，但伺服器才是裁判：存檔與加入時伺服器會再整理一次，以它回的為準
 *   - 排行榜與玩家資料只顯示伺服器回來的東西；沒有資料就寫「還沒有資料」，不補假資料
 *   - 玩家可以輸入的文字（暱稱、配置名稱、稱號）一律用 textContent 寫入
 *
 * 配置存在哪裡：
 *   伺服器有開資料庫、而且已經有玩家資料 → 存在伺服器（Net.saveLoadouts）
 *   其他情況 → 存在這個瀏覽器的 localStorage（pixel-arena-loadouts-v2），畫面上會明說
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var CFG = PA.CFG || {}, W = PA.WEAPONS || [], SK = PA.SKILLS || {}, TH = PA.THROWABLES || {}, EQ = PA.EQUIPMENT || {};
  var LO = PA.LOADOUT || { skillSlots: 3, presetMax: 6, presetNameMax: 12, examples: [] };
  var WC = PA.weaponConfig || {};
  var SKILL_IDS = WC.skillIds || Object.keys(SK), THROW_IDS = WC.throwIds || Object.keys(TH);
  var EQUIP_SLOTS = WC.equipSlots || { h: '頭部', b: '身體', x: '特殊' };
  var WIDX = WC.index || {};
  var LOCAL_KEY = 'pixel-arena-loadouts-v2';
  var SKILL_KEYS = ['Q', 'E', 'C'];
  var CH = PA.CHARACTERS || { list: [], get: function () { return null; } };      // 角色設定檔（shared/characters.js）
  // 角色選單和圖鑑要列出哪些角色：測試用角色只有伺服器說可以時才會出現
  function charList() { return CH.visible ? CH.visible() : CH.list; }
  // 這把武器要不要列出來：角色專屬武器不能自己選，只有那個角色看得到時才列在圖鑑裡
  function listable(w, codex) { return !w.charOnly || (!!codex && !!CH.allowed && CH.allowed(w.charOnly)); }
  function ownWeapon(c) { return c && c.weapon ? weaponById(c.weapon) : null; }
  function extraWeapon(c) { return c && c.extraWeapon ? weaponById(c.extraWeapon) : null; }      // 多帶的專屬武器（吸血鬼的利爪）
  var TABS = ['play', 'loadout', 'codex', 'board', 'profile'];
  var SORTS = [['kills', '擊殺'], ['kd', 'K/D'], ['streak', '最高連殺'], ['wins', '勝場'], ['xp', '等級']];
  var REASONS = { time: '時間到', score: '達到擊殺目標', sequence: '完成武器序列' };

  var S = {
    tab: 'play', mode: 'ffa', map: '',
    presets: [], active: 0, sel: 0,
    source: 'local',          // 'server' = 配置存在伺服器；'local' = 只存在這個瀏覽器
    server: null, serverActive: 0,   // 伺服器上那一份（JSON 字串）和它的使用中編號，用來判斷有沒有還沒存的變更
    dirty: false, activeLocal: false, localTouched: false, uploadTried: false,
    saving: false, msg: '', msgBad: false, netKey: '',
    sort: 'kills', board: null, boardState: 'idle', boardSeq: 0,
    titleMsg: '', titleBad: false
  };
  var el = {}, inited = false, saveTimer = null;

  // ------------------------------------------------------------------ 小工具
  function $(id) { return document.getElementById(id); }
  function h(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function clear(n) { while (n && n.firstChild) n.removeChild(n.firstChild); }
  function net() { return PA.Net || null; }
  function click() {
    try { if (PA.Audio) { if (PA.Audio.init) PA.Audio.init(); if (PA.Audio.play) PA.Audio.play('ui'); } } catch (e) { /* 沒有聲音不影響操作 */ }
  }
  function btn(cls, text, fn) {
    var b = h('button', cls, text); b.type = 'button';
    if (fn) b.addEventListener('click', function (e) { if (b.disabled) return; click(); fn(e, b); });
    return b;
  }
  function icon(kind, id, px) {
    var c = document.createElement('canvas'); c.width = c.height = px || 24; c.className = 'lb-ic';
    try { if (PA.Sprites && PA.Sprites.drawIcon) PA.Sprites.drawIcon(c, kind, id); } catch (e) { /* 圖示畫不出來就留空 */ }
    return c;
  }
  function num(v, d) { var k = Math.pow(10, d === undefined ? 1 : d); return String(Math.round(v * k) / k); }
  function pct(v) { return num(v * 100, 1) + '%'; }
  function clock(sec) { sec = Math.max(0, Math.round(sec || 0)); var m = Math.floor(sec / 60), s = sec % 60; return m + ':' + (s < 10 ? '0' : '') + s; }
  function playTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60);
    if (hh) return hh + ' 小時 ' + mm + ' 分';
    if (mm) return mm + ' 分 ' + (sec % 60) + ' 秒';
    return sec + ' 秒';
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function dateText(sec) {
    if (!sec) return '';
    var d = new Date(sec * 1000);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + p2(d.getMonth() + 1) + '-' + p2(d.getDate()) + ' ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
  }
  function weaponById(id) { return WIDX.hasOwnProperty(id) ? W[WIDX[id]] : null; }
  // 統計資料裡的代號可能是武器、技能或投擲物
  function statName(id) {
    if (id === 'charskill') return '角色技能';
    if (SK.hasOwnProperty(id)) return SK[id].name;
    if (TH.hasOwnProperty(id)) return TH[id].name;
    var w = weaponById(id); return w ? w.name : String(id);
  }
  function statIcon(id) {
    if (SK.hasOwnProperty(id)) return icon('skill', id, 20);
    if (TH.hasOwnProperty(id)) return icon('throw', id, 20);
    return weaponById(id) ? icon('weapon', id, 20) : null;
  }
  function modeOf(id) { return PA.MODES && PA.MODES.get ? PA.MODES.get(id) : null; }
  function modeName(id) { var m = modeOf(id); return m ? m.name : String(id || ''); }
  function mapName(id) { var m = PA.MAPS && PA.MAPS.byId ? PA.MAPS.byId[id] : null; return m ? m.name : String(id || ''); }
  function norm(d) { return PA.Loadout && PA.Loadout.normalize ? PA.Loadout.normalize(d) : d; }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

  // 跟伺服器同一套規則整理配置名稱（伺服器會再整理一次）
  function cleanName(raw, i) {
    var s = typeof raw === 'string' ? raw : '';
    s = s.replace(/[\u0000-\u001f\u007f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim();
    s = Array.from(s).slice(0, LO.presetNameMax).join('');
    return s || ('配置 ' + (i + 1));
  }
  function sanitize(list) {
    var out = [];
    (Array.isArray(list) ? list : []).slice(0, LO.presetMax).forEach(function (p, i) {
      out.push({ name: cleanName(p && p.name, i), data: norm(p && p.data) });
    });
    if (!out.length) out.push({ name: '預設配置', data: norm(null) });
    return out;
  }

  // ------------------------------------------------------------------ 這個瀏覽器裡的那一份
  function readLocal() {
    try {
      var o = JSON.parse(window.localStorage.getItem(LOCAL_KEY) || 'null');
      if (o && Array.isArray(o.list) && o.list.length) return o;
    } catch (e) { /* 讀不到就當作沒有 */ }
    return null;
  }
  function writeLocal() {
    try { window.localStorage.setItem(LOCAL_KEY, JSON.stringify({ list: S.presets, active: S.active, touched: true })); return true; }
    catch (e) { return false; }
  }
  function dropLocal() { try { window.localStorage.removeItem(LOCAL_KEY); } catch (e) { /* ignore */ } }

  // ------------------------------------------------------------------ 配置的狀態
  function recompute() { S.dirty = S.source === 'server' && (JSON.stringify(S.presets) !== S.server || S.active !== S.serverActive); }
  function serverList(profile) { return sanitize(profile.loadouts.map(function (l) { return { name: l.name, data: l.data }; })); }
  function serverActive(profile, n) { return Number.isInteger(profile.active) && profile.active >= 0 && profile.active < n ? profile.active : 0; }
  // 使用中的那組配置是不是已經原樣存在伺服器：是的話回傳它的編號，不是就回傳 null
  function syncedSlot() {
    if (S.source !== 'server' || !S.server) return null;
    var sv = null; try { sv = JSON.parse(S.server)[S.active]; } catch (e) { sv = null; }
    var p = S.presets[S.active];
    return sv && p && same(sv.data, norm(p.data)) ? S.active : null;
  }
  function clampIdx() {
    if (S.active < 0 || S.active >= S.presets.length) S.active = 0;
    if (S.sel < 0 || S.sel >= S.presets.length) S.sel = S.active;
  }
  function adoptServer(profile) {
    var list = serverList(profile);
    S.server = JSON.stringify(list);
    S.presets = JSON.parse(S.server);
    S.source = 'server';
    S.serverActive = serverActive(profile, list.length);
    if (!S.activeLocal || S.active >= list.length) { S.active = S.serverActive; S.activeLocal = false; }
    clampIdx(); recompute();
  }
  // 新玩家第一次拿到玩家資料時，伺服器上只有一組沒用過的預設配置
  function pristine(profile) {
    var l = profile.loadouts;
    return l.length === 1 && !l[0].uses && l[0].name === '預設配置' && same(norm(l[0].data), norm(null));
  }
  function onProfile(profile) {
    var N = net();
    if (profile && Array.isArray(profile.loadouts) && profile.loadouts.length && !(N && N.db === false)) {
      if (S.source === 'local') {
        if (S.localTouched && !S.uploadTried && pristine(profile) && N && N.saveLoadouts) {
          // 建立玩家資料之前在這個瀏覽器編好的配置：帶進玩家資料
          S.uploadTried = true;
          S.server = JSON.stringify(serverList(profile)); S.serverActive = serverActive(profile, profile.loadouts.length);
          S.source = 'server'; recompute();
          if (S.dirty) doSave(true); else { dropLocal(); S.localTouched = false; }
        } else {
          var had = S.localTouched;
          adoptServer(profile);
          if (had) { S.msg = '已載入你存在伺服器的配置'; S.msgBad = false; }
        }
      } else if (!S.dirty) adoptServer(profile);
      else {
        S.server = JSON.stringify(serverList(profile)); S.serverActive = serverActive(profile, profile.loadouts.length);
        recompute();
      }
    }
    if (N && N.db === false && S.source === 'server') {
      // 伺服器現在說它沒有資料庫：手上的配置改存在這個瀏覽器
      S.source = 'local'; S.server = null; S.dirty = false; S.localTouched = true; writeLocal();
    }
    refreshPanes();
  }
  // 玩家資料或連線狀態變了：只重畫正在看的那一頁（正在打配置名稱時不打斷輸入）
  function refreshPanes() {
    if (S.tab === 'play') renderPlay();
    else if (S.tab === 'loadout') {
      var a = document.activeElement;
      if (a && a.id === 'lo-name') renderFooter(); else renderLoadout();
    } else if (S.tab === 'profile') renderProfile();
  }
  function changed() {
    if (S.source === 'local') { S.localTouched = true; writeLocal(); }
    else recompute();
    S.msg = '';
  }
  function storageNote() {
    var N = net();
    if (S.source === 'server') return '';
    if (PA.SOLO) return '單機模式：配置存在這個瀏覽器。';
    if (N && N.db === false) return '這台伺服器沒有開資料庫，配置只存在這個瀏覽器。';
    return '還沒建立玩家資料（加入一場對戰後就會建立），配置只存在這個瀏覽器。';
  }

  function doSave(auto) {
    var N = net();
    S.presets = sanitize(S.presets); clampIdx();
    if (S.source !== 'server' || !N || !N.saveLoadouts) {
      var ok = writeLocal(); S.localTouched = true;
      S.msg = ok ? '已存在這個瀏覽器' : '這個瀏覽器不允許儲存（可能是無痕模式）'; S.msgBad = !ok;
      renderPlay(); renderLoadout();
      return;
    }
    if (S.saving) return;
    S.saving = true; S.msg = auto ? '正在把這個瀏覽器裡的配置存進玩家資料…' : '儲存中…'; S.msgBad = false;
    renderLoadout();
    var done = false;
    function finish(res) {
      if (done) return; done = true;
      if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
      S.saving = false;
      if (res && res.ok && res.profile && Array.isArray(res.profile.loadouts) && res.profile.loadouts.length) {
        S.activeLocal = false;
        adoptServer(res.profile);
        dropLocal(); S.localTouched = false;
        S.msg = '已儲存'; S.msgBad = false;
      } else if (res && res.db === false) {
        // 伺服器說它沒有資料庫：改存在這個瀏覽器，並照實說
        S.source = 'local'; S.server = null; S.dirty = false;
        var ok2 = writeLocal(); S.localTouched = true;
        S.msg = (res.error || '這台伺服器沒有開啟資料儲存') + (ok2 ? '，已改存在這個瀏覽器' : ''); S.msgBad = true;
      } else {
        S.msg = (res && res.error) || '儲存失敗'; S.msgBad = true;
        recompute();
      }
      renderPlay(); renderLoadout();
    }
    saveTimer = setTimeout(function () { finish({ ok: false, error: '伺服器沒有回應，配置還沒存進去' }); }, 8000);
    try { N.saveLoadouts(S.presets.map(function (p) { return { name: p.name, data: p.data }; }), S.active, finish); }
    catch (e) { finish({ ok: false, error: '儲存失敗' }); }
  }

  // ------------------------------------------------------------------ 數值說明（全部從設定檔讀）
  function critOf(w) { return w.crit !== undefined ? w.crit : (CFG.CRIT_CHANCE || 0); }
  function weaponStats(w) {
    var out = [];
    if (w.type === 'gun') {
      out.push(['傷害', w.pellets > 1 ? w.damage + ' × ' + w.pellets : String(w.damage)]);
      out.push(['攻擊速度', num(1 / w.cooldown) + ' 發/秒（' + (w.auto ? '全自動' : '半自動') + '）']);
      out.push(['攻擊距離', w.range + ' px']);
      out.push(['彈匣容量', String(w.mag)]);
      out.push(['備彈', String(w.reserve)]);
      out.push(['裝填', num(w.reload) + ' 秒']);
    } else {
      out.push(['傷害', String(w.damage)]);
      out.push(['攻擊速度', num(1 / w.cooldown) + ' 下/秒']);
      out.push(['攻擊距離', w.range + ' px（' + w.arc + '°）']);
      if (w.leech) out.push(['吸血', '造成的傷害的 ' + num(w.leech * 100) + '%']);
      out.push(['彈匣容量', '不用彈藥']);
      out.push(['擊退', String(w.knockback)]);
      if (w.stun > 0) out.push(['暈眩', num(w.stun, 2) + ' 秒']);
      if (w.chain) out.push(['連段', w.chain.length + ' 段']);
      if (w.shield && w.charOnly) {                               // 角色專屬的盾（戟與盾）：舉起來擋多寬、擋多少
        var immune = !w.braceBullet && !w.braceSniper && !w.braceMelee && !w.braceSkill;
        out.push(['舉盾（右鍵）', '正面 ' + w.braceArc + '° 內' + (immune ? '免疫攻擊' : '大幅減傷') + (w.passiveArc > 0 ? '' : '；沒舉起來不減傷')]);
        out.push(['舉盾時移動', '×' + num(w.braceMoveMult, 2) + '，不能衝刺']);
      }
    }
    out.push(['暴擊率', pct(critOf(w))]);
    if (w.moveMult !== 1) out.push(['移動速度', '×' + num(w.moveMult, 2)]);
    return out;
  }
  var FIST_POOL = WC.fistPool || [], FIST_BASE = WC.fistSkillBase || 20;
  function skillStats(k) {
    var out = [], owner = weaponById(k.weapon), base = FIST_BASE;
    if (owner) out.push(['武器', owner.name]);
    if (k.id !== 'execute') out.push(['冷卻', num(k.cooldown) + ' 秒' + (k.toggle ? '（結束後開始算）' : '')]);
    if (k.id === 'execute') {
      // V0.4：不用蓄滿就能放開，數字照蓄力比例（PA.execAt）。這裡列「剛蓄夠 → 蓄滿」的範圍。
      var x0 = PA.execAt ? PA.execAt(k.minCharge / k.chargeTime) : null, x1 = PA.execAt ? PA.execAt(1) : null;
      out.push(['蓄力', num(k.minCharge) + '～' + num(k.chargeTime) + ' 秒（不用蓄滿，蓄越久越強）']);
      if (x0 && x1) {
        out.push(['圓心傷害', Math.round(x0.damageMax) + '～' + Math.round(x1.damageMax)]); out.push(['邊緣傷害', Math.round(x0.damageMin) + '～' + Math.round(x1.damageMin)]);
        out.push(['最遠落點', Math.round(x0.range) + '～' + Math.round(x1.range) + ' px']); out.push(['傷害範圍', '半徑 ' + Math.round(x0.radius) + '～' + Math.round(x1.radius) + ' px']);
        out.push(['暈眩', num(x0.stun, 2) + '～' + num(x1.stun, 2) + ' 秒']); out.push(['冷卻', num(x0.cooldown) + '～' + num(x1.cooldown) + ' 秒']);
      }
      out.push(['取消', '蓄力中按右鍵，冷卻 ' + num(k.cancelCooldown) + ' 秒']);
    } else if (k.id === 'dragon') {
      out.push(['蓄力', num(k.minCharge, 2) + '～' + num(k.chargeTime, 2) + ' 秒']); out.push(['傷害', k.damageMin + '～' + k.damageMax + '（貫穿）']);
      out.push(['衝刺距離', k.distanceMin + '～' + k.distanceMax + ' px']); out.push(['沒蓄夠就放開的冷卻', num(k.cancelCooldown) + ' 秒']);
    } else if (k.id === 'headshot') {
      out.push(['持續', num(k.duration) + ' 秒']); out.push(['效果', '射中必定暴擊']); out.push(['移動速度', '×' + num(k.moveMult, 2)]);
    } else if (k.hitTimes) {
      var total = 0, each = [];
      k.hitTimes.forEach(function (t, i) { var dmg = k.damages ? k.damages[i] : base * k.damageMult; total += dmg; each.push(dmg); });
      out.push(['傷害', (k.damages ? each.join(' + ') : each[0] + ' × ' + each.length) + '（共 ' + total + '）']);
      if (k.chargeTime) out.push(['蓄力', num(k.chargeTime) + ' 秒（要蓄滿）']);
      out.push(['控制時間', num(k.duration) + ' 秒']); out.push(['抓取距離', k.range + ' px（' + k.arc + '°）']);
      if (k.whiffCooldown) out.push(['沒抓到人的冷卻', num(k.whiffCooldown) + ' 秒']);
    } else if (k.distance) {
      out.push(['傷害', String(base * k.damageMult)]);
      out.push(['衝刺距離', k.distance + ' px']); out.push(['衝刺速度', k.speed + ' px/秒']);
    }
    return out;
  }
  // ---- 角色（V0.4）：數值和技能說明全部讀 shared/characters.js
  function charStats(c) {
    var s = c.stats, b = CH.base || {}, out = [];
    function diff(v, base) { return base && v !== base ? '（' + (v > base ? '+' : '') + num(v - base) + '）' : ''; }
    out.push(['生命', s.hp + diff(s.hp, b.hp)]);
    out.push(['移動速度', num(s.speed) + ' px/秒' + diff(s.speed, b.speed)]);
    out.push(['體力', num(s.stamina) + diff(s.stamina, b.stamina)]);
    out.push(['體力回復', num(s.staminaRegen) + '/秒' + diff(s.staminaRegen, b.staminaRegen)]);
    out.push(['衝刺消耗', num(s.staminaDrain) + '/秒' + diff(s.staminaDrain, b.staminaDrain)]);
    var ow = ownWeapon(c);
    if (ow) out.push(['武器', '只能用「' + ow.name + '」']);
    var xw = extraWeapon(c);
    if (xw) out.push(['專屬武器', '多帶一把「' + xw.name + '」']);
    return out;
  }
  function charSkillStats(k) {
    var out = [['類型', k.kindName || k.kind], ['冷卻', num(k.cooldown) + ' 秒']];
    if (k.kind === 'dash') {
      out.push(['衝刺距離', num(k.distance) + ' px']); out.push(['衝刺速度', num(k.speed) + ' px/秒']);
      out.push(['傷害', k.damage ? num(k.damage) + (k.pierce ? '（貫穿）' : '') : '不造成傷害']);
      if (k.damage && k.stun) out.push(['暈眩', num(k.stun, 2) + ' 秒']);
    } else if (k.kind === 'heal') {
      out.push(['回復', num(k.amount) + ' 生命' + (k.over > 0 ? '（' + num(k.over) + ' 秒內）' : '（立刻）')]);
    } else if (k.kind === 'buff') {
      out.push(['持續', num(k.duration) + ' 秒']);
      if (k.moveMult !== 1) out.push(['移動速度', '×' + num(k.moveMult, 2)]);
      if (k.damageTaken !== 1) out.push(['受到的傷害', '×' + num(k.damageTaken, 2)]);
      if (k.damageDealt !== 1) out.push(['造成的傷害', '×' + num(k.damageDealt, 2)]);
    } else if (k.kind === 'blast') {
      out.push(['傷害', num(k.damage)]); out.push(['範圍', '半徑 ' + num(k.radius) + ' px']);
      if (k.stun) out.push(['暈眩', num(k.stun, 2) + ' 秒']);
    } else if (k.kind === 'collapse') {
      out.push(['操作', '按住瞄準，放開施放']); out.push(['傷害', '對方生命上限的 ' + num(k.hpFrac * 100) + '%' + (k.pure ? '（無視護甲與盾牌）' : '')]);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px' + (k.walls ? '' : '（穿牆）')]); out.push(['最遠', num(k.range) + ' px']);
      out.push(['結算', '放開後 ' + num(k.delay, 2) + ' 秒']); out.push(['取消', '右鍵，冷卻 ' + num(k.cancelCooldown) + ' 秒']);
    } else if (k.kind === 'bloodnight') {
      out.push(['需要', num(k.cost) + ' 層（施放時消耗）']); out.push(['持續', num(k.duration) + ' 秒']);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['傷害', '每秒 ' + num(k.dps) + ' 生命' + (k.pure ? '（無視護甲與盾牌）' : '')]);
      out.push(['施放期間', '可以移動，不能攻擊']);
      if (k.damageTaken !== 1) out.push(['施放期間受到的傷害', '×' + num(k.damageTaken, 2) + (k.damageTaken < 1 ? '（減傷 ' + num((1 - k.damageTaken) * 100) + '%）' : '')]);
    } else if (k.kind === 'hurl') {
      out.push(['操作', '按一下開始蓄力，' + num(k.charge) + ' 秒後自動擲向準星']); out.push(['取消', '蓄力中按右鍵，冷卻 ' + num(k.cancelCooldown) + ' 秒']);
      out.push(['飛行', '最遠 ' + num(k.range) + ' px，穿透敵人，牆擋得住']); out.push(['貫穿傷害', '每人 ' + num(k.damage)]);
      out.push(['落地衝擊', '半徑 ' + num(k.blastRadius) + ' px，' + num(k.blastDamage) + ' 傷害' + (k.blastStun ? '，暈眩 ' + num(k.blastStun, 2) + ' 秒' : '')]);
      if (k.frostTime > 0) out.push(['寒氣', '半徑 ' + num(k.frostRadius) + ' px，留 ' + num(k.frostTime) + ' 秒，敵人移速 −' + num(k.frostSlow * 100) + '%']);
      out.push(['飛回', '落地 ' + num(k.stay) + ' 秒後自動飛回，途中每人 ' + num(k.returnDamage) + ' 傷害']);
      out.push(['長戟不在手上時', '不能攻擊，可以舉盾']);
    }
    return out;
  }
  // 角色的外觀預覽：放大的站姿（px = canvas 邊長）
  function charPreview(id, px, pose, dir) {
    var c = document.createElement('canvas'); c.width = c.height = px; c.className = 'lb-char-cv';
    try { if (PA.Sprites && PA.Sprites.drawChar) PA.Sprites.drawChar(c, id, 0, pose || 0, dir); } catch (e) { /* 畫不出來就留空 */ }
    return c;
  }
  // 一個角色的完整說明：外觀（四個方向）、介紹、數值、專屬技能
  function charDetail(c) {
    var box = h('div', 'lb-char-detail'), looks = h('div', 'lb-char-looks'), info = h('div', 'lb-char-info');
    [2, 0, 6, 4].forEach(function (dir, i) { add(looks, charPreview(c.id, i === 0 ? 64 : 32, i === 0 ? 0 : 2, dir)); });
    add(info, add(h('div', 'lb-codex-head'), h('b', null, c.name), c.en ? h('span', 'dim', c.en) : null, c.test ? h('span', 'lb-badge', '測試用') : null));
    if (c.desc) add(info, h('div', 'lb-desc', c.desc));
    add(info, statLine(charStats(c)));
    if (c.skill) {
      var k = c.skill, sk = h('div', 'lb-char-skill');
      add(sk, add(h('div', 'lb-codex-head'), h('span', 'key', 'V'), icon('cskill', c.id, 24), h('b', null, k.name), k.en ? h('span', 'dim', k.en) : null));
      if (k.desc) add(sk, h('div', 'lb-desc', k.desc));
      add(sk, statLine(charSkillStats(k)));
      add(info, sk);
    } else add(info, h('div', 'lb-desc dim', '這個角色沒有專屬技能（V 鍵沒有作用）。'));
    if (c.passive) {                                           // 被動：說明、基本數字、每一項增益與減益
      var P = c.passive, pb = h('div', 'lb-char-skill');
      add(pb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', P.kind, 24), h('b', null, P.name), P.en ? h('span', 'dim', P.en) : null));
      if (P.desc) add(pb, h('div', 'lb-desc', P.desc));
      var pfacts = [['每 1 層', '造成 ' + num(P.per) + ' 點傷害'], ['上限', P.max + ' 層']];
      if (P.stepDown) pfacts.push(['掉階', '有增益時每 ' + num(P.stepDown) + ' 秒沒造成傷害掉回上一階段']);
      pfacts.push(['飢餓', (P.stepDown ? '增益掉光後，' : '') + '每 ' + num(P.starve) + ' 秒沒造成傷害多一項減益'], ['流失', '有減益時每秒 ' + num(P.decay) + ' 層']);
      if (P.killHeal) pfacts.push(['擊殺', '回復 ' + num(P.killHeal) + ' 生命']);
      add(pb, statLine(pfacts));
      if (P.buffs.length) { add(pb, h('div', 'lb-desc dim', '增益（層數到了就生效，可以同時有好幾項）')); add(pb, statLine(P.buffs.map(function (b) { return [b.at + ' 層　' + b.name, b.desc]; }))); }
      if (P.debuffs.length) { add(pb, h('div', 'lb-desc dim', P.stepDown ? '減益（增益掉光之後還是沒造成傷害，一項一項加上去；再造成傷害就全部清除）。秒數從最後一項增益消失算起' : '減益（太久沒造成傷害，一項一項加上去；再造成傷害就全部清除）')); add(pb, statLine(P.debuffs.map(function (b, i) { return [num(P.starve * (i + 1)) + ' 秒　' + b.name, b.desc]; }))); }
      add(info, pb);
    }
    if (c.resist) {                                            // 被動「不屈」：擊退、暈眩、硬直打折
      var rs = c.resist, rb = h('div', 'lb-char-skill'), mult = function (v) { return v <= 0 ? '完全免疫' : (v === 1 ? '不變' : '×' + num(v, 2)); };
      add(rb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'resist', 24), h('b', null, rs.name), rs.en ? h('span', 'dim', rs.en) : null));
      if (rs.desc) add(rb, h('div', 'lb-desc', rs.desc));
      add(rb, statLine([['擊退', mult(rs.knockback)], ['暈眩時間', mult(rs.stun)], ['受擊硬直', mult(rs.flinch)]]));
      add(info, rb);
    }
    if (c.devour) {                                            // 被動「食人巫術」：擊殺回血、殺夠多人生命上限提高
      var dv = c.devour, vb = h('div', 'lb-char-skill'), vf = [['每次擊殺', '回復生命上限的 ' + num(dv.heal * 100) + '%（' + num(c.stats.hp * dv.heal) + '）' + (dv.time > 0 ? '，' + num(dv.time, 2) + ' 秒內吃完' : '')]];
      add(vb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'devour', 24), h('b', null, dv.name), dv.en ? h('span', 'dim', dv.en) : null));
      if (dv.desc) add(vb, h('div', 'lb-desc', dv.desc));
      if (dv.hpBonus) vf.push(['同一條命第 ' + (dv.after + 1) + ' 個擊殺起', '生命上限 +' + dv.hpBonus + '（' + c.stats.hp + ' → ' + (c.stats.hp + dv.hpBonus) + '），死亡後歸零']);
      add(vb, statLine(vf));
      add(info, vb);
    }
    if (c.flight) {                                            // 飛行（紅翼蝠王）
      var fl = c.flight, fb = h('div', 'lb-char-skill');
      add(fb, add(h('div', 'lb-codex-head'), h('span', 'key', '空白鍵'), icon('cfly', 'bat', 24), h('b', null, fl.name), fl.en ? h('span', 'dim', fl.en) : null));
      if (fl.desc) add(fb, h('div', 'lb-desc', fl.desc));
      add(fb, statLine([['需要', c.passive ? '至少 ' + fl.need + ' 層' + (c.passive.stack || '') + (fl.cost ? '，每次消耗 ' + fl.cost + ' 層' : '（不消耗）') : '沒有條件'], ['冷卻', num(fl.cooldown) + ' 秒'],
        ['距離', '最遠 ' + num(fl.range) + ' px'], ['飛行中', '無視牆與掩體，不會被攻擊到']]));
      add(info, fb);
    }
    var xw = extraWeapon(c);
    if (xw) {
      var xb = h('div', 'lb-char-skill');
      add(xb, add(h('div', 'lb-codex-head'), icon('weapon', xw.id, 24), h('b', null, xw.name), h('span', 'dim', '專屬武器（多帶一把）')));
      add(xb, h('div', 'lb-desc', '配置裡的主武器、副武器照帶，這一把是另外多出來的（按 3 或滾輪切換）。撿武器不會把它換掉；武器輪替模式不帶。'));
      add(xb, statLine(weaponStats(xw)));
      add(info, xb);
    }
    var ow = ownWeapon(c);
    if (ow) {
      var wb = h('div', 'lb-char-skill');
      add(wb, add(h('div', 'lb-codex-head'), icon('weapon', ow.id, 24), h('b', null, ow.name), h('span', 'dim', '專屬武器')));
      add(wb, h('div', 'lb-desc', '只能用這一把：配置裡的主武器、副武器不會帶進場，也不能撿地上的武器。'));
      add(wb, statLine(weaponStats(ow)));
      add(info, wb);
    }
    if (c.death && c.death.kind === 'fog') {
      var db = h('div', 'lb-char-skill');
      add(db, add(h('div', 'lb-codex-head'), h('b', null, '死亡效果：黑霧')));
      add(db, h('div', 'lb-desc', '倒下的地方留下一片黑霧，進去的敵人持續受傷。'));
      add(db, statLine([['範圍', '半徑 ' + num(c.death.radius) + ' px'], ['持續', num(c.death.duration) + ' 秒'], ['傷害', num(c.death.dps) + '/秒']]));
      add(info, db);
    }
    add(box, looks, info);
    return box;
  }

  // 這組配置帶進場的武器各有哪些技能：[{ w: 武器, ids: [Q, E, C] }]
  function loadoutSkills(d) {
    var out = [];
    if (d && ownWeapon(CH.get(d.c))) return out;            // 只能用專屬武器的角色：配置裡的武器不會帶進場
    [d && d.p, d && d.s].forEach(function (id) {
      var w = weaponById(id); if (!w) return;
      var ids = PA.skillsFor ? PA.skillsFor(WIDX[id], d.k) : [];
      if (ids.some(function (x) { return !!x; })) out.push({ w: w, ids: ids });
    });
    return out;
  }
  function throwStats(t, bonus) {
    var out = [['攜帶數量', t.count + (bonus ? ' + ' + bonus : '') + ' 顆'], ['投擲冷卻', num(t.cooldown) + ' 秒'], ['引信', num(t.fuse) + ' 秒'], ['範圍', '半徑 ' + t.radius + ' px']];
    if (t.damageMax) out.push(['傷害', t.damageMin + '～' + t.damageMax + '（越近越痛）']);
    if (t.blindMax) out.push(['致盲', num(t.blindMin) + '～' + num(t.blindMax) + ' 秒']);
    if (t.duration) out.push(['持續', num(t.duration) + ' 秒']);
    return out;
  }
  function statLine(pairs) {
    var d = h('div', 'lb-stats');
    pairs.forEach(function (p) { add(d, add(h('span', 'lb-stat'), h('em', null, p[0]), h('b', null, p[1]))); });
    return d;
  }
  function modeFacts(m) {
    var f = [];
    if (m.timeLimit) f.push('時間 ' + clock(m.timeLimit));
    if (m.scoreLimit) f.push('先到 ' + m.scoreLimit + ' 次擊殺獲勝');
    else if (m.sequence) f.push('完成 ' + m.sequence.length + ' 把武器的序列獲勝');
    else f.push('時間到時擊殺最多的人獲勝');
    if (m.damageMult !== 1) f.push('傷害 ×' + num(m.damageMult, 2));
    if (!m.guns) f.push('不能用槍');
    if (!m.skills) f.push('不能用技能');
    if (!m.throwables) f.push('沒有投擲物');
    return f;
  }
  function fistWarning(d) {
    if (!d || d.s === 'fists' || ownWeapon(CH.get(d.c))) return '';
    return '這組配置的副武器不是拳頭：下面為拳頭選的技能要手上拿著拳頭才用得到（近戰模式、或把副武器換成拳頭）。';
  }

  // ------------------------------------------------------------------ 分頁
  function showTab(tab) {
    if (TABS.indexOf(tab) < 0) return;
    S.tab = tab;
    var tabs = el.tabs ? el.tabs.querySelectorAll('[data-tab]') : [];
    Array.prototype.forEach.call(tabs, function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
    TABS.forEach(function (t) { var p = $('pane-' + t); if (p) p.classList.toggle('hidden', t !== tab); });
    if (tab === 'loadout') renderLoadout();
    else if (tab === 'codex') renderCodex();
    else if (tab === 'board') { renderBoard(); loadBoard(); }
    else if (tab === 'profile') { renderProfile(); refreshProfile(); }
    else renderPlay();
  }

  // ------------------------------------------------------------------ 對戰頁
  function setMode(id) {
    if (!modeOf(id)) return;
    S.mode = id;
    try { if (PA.Settings && PA.Settings.set) PA.Settings.set('mode', id); } catch (e) { /* ignore */ }
    renderPlay();
  }
  function setMap(id) {
    if (id && !(PA.MAPS && PA.MAPS.byId && PA.MAPS.byId[id])) return;
    S.map = id || '';
    try { if (PA.Settings && PA.Settings.set) PA.Settings.set('map', S.map); } catch (e) { /* ignore */ }
    preview();
    renderPlay();
  }
  function preview() { var N = net(); try { if (N && N.previewMap) N.previewMap(S.map || 'ruins'); } catch (e) { /* ignore */ } }

  function chip(kind, id, name, key) {
    var c = h('span', 'lb-chip');
    if (key) add(c, h('span', 'key', key));
    if (id) add(c, icon(kind, id, 20));
    add(c, h('span', id ? null : 'dim', name));
    return c;
  }
  function summary(d) {
    var box = h('div', 'lb-sum'), w, cc = CH.get(d.c);
    if (cc) add(box, chip('char', cc.id, cc.name));
    if (cc && cc.skill) add(box, chip('cskill', cc.id, cc.skill.name, 'V'));
    w = ownWeapon(cc);
    if (w) add(box, chip('weapon', w.id, w.name));          // 只能用專屬武器的角色
    else {
      w = weaponById(d.p); add(box, chip('weapon', d.p, w ? w.name : '（空）'));
      w = weaponById(d.s); add(box, chip('weapon', d.s, w ? w.name : '（空）'));
      w = extraWeapon(cc); if (w) add(box, chip('weapon', w.id, w.name));          // 角色多帶的專屬武器
    }
    loadoutSkills(d).forEach(function (g) {
      g.ids.forEach(function (id, i) { if (id && SK[id]) add(box, chip('skill', id, SK[id].name, SKILL_KEYS[i])); });
    });
    add(box, chip('throw', d.t, d.t && TH[d.t] ? TH[d.t].name : '不帶投擲物'));
    ['h', 'b', 'x'].forEach(function (slot) { var id = d.e && d.e[slot]; if (id && EQ[id]) add(box, chip('equip', id, EQ[id].name)); });
    return box;
  }

  function renderPlay() {
    var root = el.play; if (!root) return;
    clear(root);
    var m = modeOf(S.mode), i;

    // 模式
    var f1 = h('div', 'lb-field'); add(f1, h('div', 'lb-label', '遊戲模式'));
    var row = h('div', 'lb-row'); row.id = 'lobby-modes';
    ((PA.MODES && PA.MODES.order) || []).forEach(function (id) {
      var b = btn('lb-opt' + (id === S.mode ? ' on' : ''), modeName(id), function () { setMode(id); });
      b.setAttribute('data-mode', id); add(row, b);
    });
    add(f1, row);
    if (m) {
      var info = h('div', 'lb-info'); info.id = 'lobby-mode-info';
      add(info, h('div', null, m.desc));
      add(info, h('div', 'lb-facts', modeFacts(m).join(' · ')));
      add(f1, info);
    }
    add(root, f1);

    // 地圖
    var f2 = h('div', 'lb-field'); add(f2, h('div', 'lb-label', '地圖'));
    var row2 = h('div', 'lb-row'); row2.id = 'lobby-maps';
    var any = btn('lb-opt' + (S.map === '' ? ' on' : ''), '不指定', function () { setMap(''); });
    any.setAttribute('data-map', ''); add(row2, any);
    ((PA.MAPS && PA.MAPS.order) || []).forEach(function (id) {
      var b = btn('lb-opt' + (id === S.map ? ' on' : ''), mapName(id), function () { setMap(id); });
      b.setAttribute('data-map', id); add(row2, b);
    });
    add(f2, row2);
    var mi = h('div', 'lb-info'); mi.id = 'lobby-map-info';
    var mp = S.map && PA.MAPS && PA.MAPS.byId ? PA.MAPS.byId[S.map] : null;
    if (mp) mi.textContent = mp.name + '：' + mp.W + ' × ' + mp.H + ' 格，' + mp.spawns.length + ' 個重生點、' + mp.supplies.length + ' 個補給箱、' + mp.items.length + ' 個物品點。'
      + (m && m.rotateMap ? '每場結束後會換下一張地圖。' : '');
    else mi.textContent = (PA.SOLO ? '隨機挑一張地圖。' : '加入這個模式裡還有空位的房間，地圖由房間決定。') + (m && m.rotateMap ? '每場結束後會換下一張地圖。' : '');
    add(f2, mi); add(root, f2);

    // 出戰配置
    var f3 = h('div', 'lb-field'); add(f3, h('div', 'lb-label', '出戰配置'));
    var row3 = h('div', 'lb-row');
    var sel = h('select', 'lb-select'); sel.id = 'lobby-active';
    for (i = 0; i < S.presets.length; i++) { var o = h('option', null, (i + 1) + '. ' + S.presets[i].name); o.value = String(i); add(sel, o); }
    sel.value = String(S.active);
    sel.addEventListener('change', function () { setActive(parseInt(sel.value, 10) || 0); });
    add(row3, sel, btn('lb-btn ghost2', '編輯配置', function () { S.sel = S.active; showTab('loadout'); }));
    add(f3, row3);
    var cur = S.presets[S.active];
    if (cur) {
      add(f3, summary(cur.data));
      var notes = [];
      var lockW = ownWeapon(CH.get(cur.data.c));
      if (lockW) notes.push('這個角色只能用專屬武器「' + lockW.name + '」，配置裡的主武器、副武器不會帶進場。');
      if (m && m.sequence && !lockW) notes.push('這個模式的武器照序列輪替，不使用配置裡的武器。');
      if (m && !m.guns && !lockW) notes.push('這個模式不能用槍，主武器不會帶進場。');
      if (m && !m.skills) notes.push('這個模式不能用技能。');
      if (m && !m.throwables) notes.push('這個模式沒有投擲物。');
      if (m && m.skills && !m.sequence && !lockW && !loadoutSkills(cur.data).length) notes.push('這組配置的兩把武器都沒有技能：目前只有拳頭、匕首、狙擊步槍有技能。');
      if (S.source === 'server' && syncedSlot() === null) notes.push('這組配置有還沒儲存的變更：這一場會照畫面上的內容出戰，但還沒存進玩家資料。');
      var sn = storageNote(); if (sn) notes.push(sn);
      if (notes.length) { var nb = h('div', 'lb-note'); nb.id = 'lobby-mode-note'; notes.forEach(function (t) { add(nb, h('div', null, t)); }); add(f3, nb); }
    }
    add(root, f3);
  }

  function setActive(i) {
    if (i < 0 || i >= S.presets.length) return;
    S.active = i; S.activeLocal = true;
    if (S.source === 'local') { S.localTouched = true; writeLocal(); } else recompute();
    renderPlay(); renderLoadout();
  }

  // ------------------------------------------------------------------ 配置頁
  function card(slot, id, kind, name, sub, on, fn) {
    var b = btn('lb-card' + (on ? ' on' : ''), null, fn);
    b.setAttribute('data-slot', slot); b.setAttribute('data-id', id || '');
    if (id) add(b, icon(kind, id, 24)); else add(b, h('span', 'lb-none', '—'));
    add(b, h('span', 'lb-card-name', name));
    if (sub) add(b, h('span', 'lb-card-sub', sub));
    return b;
  }
  function group(title, hint) {
    var g = h('div', 'lb-group'), t = h('div', 'lb-group-title', title);
    if (hint) add(t, h('span', 'dim', hint));
    add(g, t);
    return g;
  }
  function edit(fn) {
    var p = S.presets[S.sel]; if (!p) return;
    var d = JSON.parse(JSON.stringify(p.data));
    fn(d);
    p.data = norm(d);                         // 欄位規則一律交給共用的 normalize
    changed();
    renderLoadout(); renderPlay();
  }
  function setSkill(d, slot, id) {
    if (!id) return;                          // 拳頭技能一定剛好三個，沒有空欄
    for (var j = 0; j < d.k.length; j++) if (j !== slot && d.k[j] === id) d.k[j] = d.k[slot];   // 已經在別欄：兩欄對調
    d.k[slot] = id;
  }

  function renderLoadout() {
    var root = el.loadout; if (!root) return;
    clampIdx();
    clear(root);
    var p = S.presets[S.sel], d = p.data, i;
    var wrap = h('div', 'lb-lo');

    // ---- 左：配置清單
    var side = h('div', 'lb-side');
    var list = h('div', 'lb-presets'); list.id = 'lo-presets';
    S.presets.forEach(function (q, idx) {
      var b = btn('lb-preset' + (idx === S.sel ? ' on' : ''), null, function () { S.sel = idx; S.msg = ''; renderLoadout(); });
      b.setAttribute('data-preset', String(idx));
      add(b, h('span', 'lb-preset-name', (idx + 1) + '. ' + q.name));
      if (idx === S.active) add(b, h('span', 'lb-badge', '使用中'));
      add(list, b);
    });
    add(side, list);
    var addB = btn('lb-btn ghost2', '＋ 新增配置（' + S.presets.length + '/' + LO.presetMax + '）', function () {
      if (S.presets.length >= LO.presetMax) return;
      S.presets.push({ name: cleanName('', S.presets.length), data: norm(null) });
      S.sel = S.presets.length - 1; changed(); renderLoadout(); renderPlay();
    });
    addB.id = 'lo-add'; addB.disabled = S.presets.length >= LO.presetMax;
    add(side, addB);
    add(side, h('div', 'lb-label', '套用範例到這一組'));
    (LO.examples || []).forEach(function (ex, idx) {
      var b = btn('lb-btn ghost2', ex.name, function () {
        var q = S.presets[S.sel]; q.data = norm(ex.loadout);
        if (/^(配置 \d+|預設配置)$/.test(q.name)) q.name = cleanName(ex.name, S.sel);
        changed(); renderLoadout(); renderPlay();
      });
      b.setAttribute('data-example', String(idx));
      add(side, b);
    });
    add(wrap, side);

    // ---- 右：編輯
    var main = h('div', 'lb-main');
    var head = h('div', 'lb-row');
    var nameIn = h('input', 'lb-input'); nameIn.type = 'text'; nameIn.id = 'lo-name'; nameIn.maxLength = LO.presetNameMax; nameIn.value = p.name;
    nameIn.setAttribute('spellcheck', 'false'); nameIn.setAttribute('aria-label', '配置名稱');
    nameIn.addEventListener('input', function () {
      p.name = Array.from(nameIn.value).slice(0, LO.presetNameMax).join('');
      changed(); renderFooter();
      var lab = list.querySelector('[data-preset="' + S.sel + '"] .lb-preset-name'); if (lab) lab.textContent = (S.sel + 1) + '. ' + p.name;
    });
    nameIn.addEventListener('blur', function () {
      var c = cleanName(p.name, S.sel);
      if (c !== p.name) { p.name = c; nameIn.value = c; changed(); }
      renderPlay(); renderFooter();
      var lab = list.querySelector('[data-preset="' + S.sel + '"] .lb-preset-name'); if (lab) lab.textContent = (S.sel + 1) + '. ' + p.name;
    });
    var useB = btn('lb-btn', S.sel === S.active ? '使用中' : '設為使用中', function () { setActive(S.sel); });
    useB.id = 'lo-use'; useB.disabled = S.sel === S.active;
    var delB = btn('lb-btn danger', '刪除', function () {
      if (S.presets.length <= 1) return;
      S.presets.splice(S.sel, 1);
      if (S.active === S.sel) { S.active = 0; S.activeLocal = true; } else if (S.active > S.sel) { S.active--; S.activeLocal = true; }
      S.sel = Math.min(S.sel, S.presets.length - 1);
      changed(); renderLoadout(); renderPlay();
    });
    delB.id = 'lo-del'; delB.disabled = S.presets.length <= 1;
    add(head, h('span', 'lb-label inline', '名稱'), nameIn, useB, delB);
    add(main, head);

    var warn = fistWarning(d);
    if (warn) { var wb = h('div', 'lb-warn', warn); wb.id = 'lo-warn'; add(main, wb); }

    // 角色（V0.4）：選一個；外觀、數值、專屬技能都跟著角色
    var g0 = group('角色', '每個角色有自己的外觀、數值和一個專屬技能（按 V 施放，和武器技能分開）'), r0 = h('div', 'lb-chars');
    g0.id = 'lo-chars';
    charList().forEach(function (c) {
      var b = btn('lb-card lb-char' + (d.c === c.id ? ' on' : ''), null, function () { edit(function (x) { x.c = c.id; }); });
      b.setAttribute('data-slot', 'c'); b.setAttribute('data-id', c.id);
      add(b, charPreview(c.id, 48), h('span', 'lb-card-name', c.name), h('span', 'lb-card-sub', c.skill ? 'V：' + c.skill.name : '沒有專屬技能'), c.passive ? h('span', 'lb-card-sub', '被動：' + c.passive.name) : null);
      add(r0, b);
    });
    add(g0, r0);
    var curC = CH.get(d.c);
    if (curC) { var cd0 = charDetail(curC); cd0.id = 'lo-char-detail'; add(g0, cd0); }
    add(main, g0);

    // 只能用專屬武器的角色：武器不用選（下面三組照樣存在配置裡，換回別的角色時還在）
    var lockW = ownWeapon(curC);
    if (lockW) { var lk = h('div', 'lb-warn', '「' + curC.name + '」只能用專屬武器「' + lockW.name + '」：下面的主武器、副武器、拳頭技能不會帶進場，也不能撿地上的武器。投擲物和裝備照常。'); lk.id = 'lo-lock'; add(main, lk); }

    // 主武器（遠程）
    var g1 = group('主武器', '遠程武器一把'), r1 = h('div', 'lb-cards');
    W.forEach(function (w) {
      if (w.type !== 'gun') return;
      add(r1, card('p', w.id, 'weapon', w.name, w.trait, d.p === w.id, function () { edit(function (x) { x.p = w.id; }); }));
    });
    add(g1, r1); if (weaponById(d.p)) add(g1, statLine(weaponStats(weaponById(d.p)))); add(main, g1);

    // 副武器（近戰）
    var g2 = group('副武器', '近戰武器一把'), r2 = h('div', 'lb-cards');
    W.forEach(function (w) {
      if (w.type !== 'melee' || !listable(w)) return;
      add(r2, card('s', w.id, 'weapon', w.name, w.trait, d.s === w.id, function () { edit(function (x) { x.s = w.id; }); }));
    });
    add(g2, r2); if (weaponById(d.s)) add(g2, statLine(weaponStats(weaponById(d.s)))); add(main, g2);

    // 為拳頭選技能：五個裡選三個，放到 Q / E / C
    var g3 = group('為拳頭選技能', FIST_POOL.length + ' 個裡選 ' + LO.skillSlots + ' 個放到 Q / E / C；選已經在別欄的技能會兩欄對調');
    g3.id = 'lo-fist-skills';
    for (i = 0; i < LO.skillSlots; i++) (function (slot) {
      var line = h('div', 'lb-skill-line'), cards = h('div', 'lb-cards');
      add(line, h('span', 'key', SKILL_KEYS[slot] || String(slot + 1)));
      FIST_POOL.forEach(function (id) {
        var k = SK[id]; if (!k) return;
        add(cards, card('k' + slot, id, 'skill', k.name, '冷卻 ' + num(k.cooldown) + ' 秒', d.k[slot] === id, function () { edit(function (x) { setSkill(x, slot, id); }); }));
      });
      add(line, cards); add(g3, line);
      var cur = d.k[slot] && SK[d.k[slot]];
      if (cur) { add(g3, h('div', 'lb-desc', cur.name + '（' + cur.en + '）：' + cur.desc)); add(g3, statLine(skillStats(cur))); }
    })(i);
    add(main, g3);

    // 武器自帶的技能：不用選，拿著那把武器就能用（撿來的也一樣）
    var g3b = group('武器自帶的技能', '不用選，手上拿著那把武器就能按 Q 施放，撿來的也一樣');
    g3b.id = 'lo-weapon-skills';
    W.forEach(function (w) {
      if (!w.skills || !w.skills.length) return;
      var has = d.p === w.id || d.s === w.id;
      w.skills.forEach(function (id, n) {
        var k = SK[id]; if (!k) return;
        var c = h('div', 'lb-codex-card' + (has ? ' on' : ''));
        var hd = add(h('div', 'lb-codex-head'), h('span', 'key', SKILL_KEYS[n] || ''), icon('skill', id, 24), h('b', null, k.name), h('span', 'dim', w.name + (has ? '（這組配置有帶）' : '（這組配置沒帶）')));
        add(c, hd); add(c, h('div', 'lb-desc', k.desc)); add(c, statLine(skillStats(k)));
        add(g3b, c);
      });
    });
    add(g3b, h('div', 'lb-desc dim', '其他武器這一版還沒有技能。技能的冷卻跟著你走，換武器不會重置。'));
    add(main, g3b);

    // 投擲物
    var mods = PA.Loadout && PA.Loadout.equipMods ? PA.Loadout.equipMods(d) : { throwBonus: 0, reserveMult: 1 };
    var g4 = group('投擲物', '一種'), r4 = h('div', 'lb-cards');
    add(r4, card('t', '', 'throw', '不帶', null, !d.t, function () { edit(function (x) { x.t = null; }); }));
    THROW_IDS.forEach(function (id) {
      var t = TH[id]; if (!t) return;
      add(r4, card('t', id, 'throw', t.name, t.count + ' 顆', d.t === id, function () { edit(function (x) { x.t = id; }); }));
    });
    add(g4, r4);
    if (d.t && TH[d.t]) { add(g4, h('div', 'lb-desc', TH[d.t].desc)); add(g4, statLine(throwStats(TH[d.t], mods.throwBonus))); }
    add(main, g4);

    // 裝備
    var g5 = group('裝備', '頭部、身體、特殊各一件');
    ['h', 'b', 'x'].forEach(function (slot) {
      var line = h('div', 'lb-skill-line'), cards = h('div', 'lb-cards');
      add(line, h('span', 'lb-slot-name', EQUIP_SLOTS[slot]));
      add(cards, card('e' + slot, '', 'equip', '不裝', null, !d.e[slot], function () { edit(function (x) { x.e[slot] = null; }); }));
      Object.keys(EQ).forEach(function (id) {
        if (EQ[id].slot !== slot) return;
        add(cards, card('e' + slot, id, 'equip', EQ[id].name, null, d.e[slot] === id, function () { edit(function (x) { x.e[slot] = id; }); }));
      });
      add(line, cards); add(g5, line);
      if (d.e[slot] && EQ[d.e[slot]]) add(g5, h('div', 'lb-desc', EQ[d.e[slot]].name + '：' + EQ[d.e[slot]].desc));
    });
    add(main, g5);
    add(main, h('div', 'lb-fair', '所有武器、技能和裝備一開始就全部開放，每個人能選的清單完全相同，沒有任何付費或解鎖才有的戰鬥加成。'));

    var foot = h('div', 'lb-foot'); foot.id = 'lo-foot'; add(main, foot);
    add(wrap, main); add(root, wrap);
    el.loFoot = foot;
    renderFooter();
  }

  function renderFooter() {
    var foot = el.loFoot; if (!foot || !foot.parentNode) return;
    clear(foot);
    var note = storageNote();
    if (note) { var nn = h('div', 'lb-note', note); nn.id = 'lo-note'; add(foot, nn); }
    var row = h('div', 'lb-row');
    var label = S.saving ? '儲存中…' : (S.source === 'server' ? (S.dirty ? '儲存配置' : '已儲存') : '存在這個瀏覽器');
    var sb = btn('lb-btn primary', label, function () { doSave(false); });
    sb.id = 'lo-save'; sb.disabled = S.saving || (S.source === 'server' && !S.dirty);
    add(row, sb);
    var state = h('span', 'lb-state' + (S.msgBad ? ' bad' : ''), S.msg || (S.dirty ? '有還沒儲存的變更' : ''));
    state.id = 'lo-msg';
    add(row, state);
    add(foot, row);
  }

  // ------------------------------------------------------------------ 圖鑑頁
  function table(heads, rows) {
    var t = h('table', 'lb-table'), th = h('thead'), tr = h('tr'), tb = h('tbody');
    heads.forEach(function (x) { add(tr, h('th', null, x)); });
    add(th, tr); add(t, th);
    rows.forEach(function (r) {
      var row = h('tr', r.cls || null);
      (r.cells || r).forEach(function (c) {
        var td = h('td');
        if (c && c.nodeType) add(td, c); else td.textContent = c === null || c === undefined ? '' : String(c);
        add(row, td);
      });
      add(tb, row);
    });
    add(t, tb);
    var box = h('div', 'lb-scroll'); add(box, t);
    return box;
  }
  function nameCell(kind, id, name) { var s = h('span', 'lb-namecell'); add(s, icon(kind, id, 20), h('span', null, name)); return s; }

  function renderCodex() {
    var root = el.codex; if (!root) return;
    clear(root);
    var melee = [], guns = [];
    W.forEach(function (w) {
      if (!listable(w, true)) return;
      if (w.type === 'melee') melee.push([nameCell('weapon', w.id, w.name), w.damage, num(1 / w.cooldown) + ' 下/秒', w.range + ' px', w.arc + '°', w.knockback,
        w.stun > 0 ? num(w.stun, 2) + ' 秒' : '無', w.chain ? w.chain.length + ' 段' : '無', pct(critOf(w)), '×' + num(w.moveMult, 2), w.trait || '']);
      else if (w.type === 'gun') guns.push([nameCell('weapon', w.id, w.name), w.pellets > 1 ? w.damage + ' × ' + w.pellets : w.damage, num(1 / w.cooldown) + ' 發/秒',
        w.auto ? '全自動' : '半自動', w.range + ' px', w.mag, w.reserve, num(w.reload) + ' 秒', pct(critOf(w)), '×' + num(w.moveMult, 2), w.trait || '']);
    });
    add(root, h('div', 'lb-group-title', '近戰武器（' + melee.length + '）'));
    add(root, table(['武器', '傷害', '攻擊速度', '距離', '角度', '擊退', '暈眩', '連段', '暴擊率', '移動', '特性'], melee));
    add(root, h('div', 'lb-group-title', '遠程武器（' + guns.length + '）'));
    add(root, table(['武器', '傷害', '射速', '射擊方式', '射程', '彈匣', '備彈', '裝填', '暴擊率', '移動', '特性'], guns));

    add(root, h('div', 'lb-group-title', '技能（' + SKILL_IDS.length + '）'));
    var sg = h('div', 'lb-codex-cards');
    SKILL_IDS.forEach(function (id) {
      var k = SK[id]; if (!k) return;
      var c = h('div', 'lb-codex-card');
      add(c, add(h('div', 'lb-codex-head'), icon('skill', id, 24), h('b', null, k.name), h('span', 'dim', k.en)));
      add(c, h('div', 'lb-desc', k.desc)); add(c, statLine(skillStats(k)));
      add(sg, c);
    });
    add(root, sg);

    add(root, h('div', 'lb-group-title', '角色（' + charList().length + '）'));
    var cg = h('div', 'lb-codex-cards'); cg.id = 'codex-chars';
    charList().forEach(function (c) { var cc = h('div', 'lb-codex-card'); add(cc, charDetail(c)); add(cg, cc); });
    add(root, cg);

    add(root, h('div', 'lb-group-title', '投擲物（' + THROW_IDS.length + '）'));
    var tg = h('div', 'lb-codex-cards');
    THROW_IDS.forEach(function (id) {
      var t = TH[id]; if (!t) return;
      var c = h('div', 'lb-codex-card');
      add(c, add(h('div', 'lb-codex-head'), icon('throw', id, 24), h('b', null, t.name)));
      add(c, h('div', 'lb-desc', t.desc)); add(c, statLine(throwStats(t, 0)));
      add(tg, c);
    });
    add(root, tg);

    var eqIds = Object.keys(EQ);
    add(root, h('div', 'lb-group-title', '裝備（' + eqIds.length + '）'));
    add(root, table(['裝備', '欄位', '效果'], eqIds.map(function (id) { return [nameCell('equip', id, EQ[id].name), EQUIP_SLOTS[EQ[id].slot] || EQ[id].slot, EQ[id].desc]; })));

    add(root, h('div', 'lb-group-title', '共通規則'));
    var rules = [];
    if (CFG.MAX_HP) rules.push(['生命值', String(CFG.MAX_HP) + '（預設角色；其他角色看上面）']);
    if (CFG.CRIT_CHANCE !== undefined) rules.push(['基礎暴擊率', pct(CFG.CRIT_CHANCE)]);
    if (CFG.CRIT_MULT) rules.push(['暴擊傷害', '×' + num(CFG.CRIT_MULT, 2)]);
    if (CFG.COMBO_WINDOW) rules.push(['連擊中斷', num(CFG.COMBO_WINDOW) + ' 秒沒命中']);
    if (CFG.RESPAWN_TIME) rules.push(['重生', num(CFG.RESPAWN_TIME) + ' 秒後']);
    if (CFG.SPAWN_INVULN) rules.push(['重生保護', num(CFG.SPAWN_INVULN) + ' 秒']);
    add(root, statLine(rules));
    add(root, h('div', 'lb-fair', '傷害、暴擊、冷卻、命中全部由伺服器計算；這裡顯示的數值和伺服器用的是同一份設定。'));
  }

  // ------------------------------------------------------------------ 排行榜頁
  function loadBoard() {
    var N = net();
    if (!N || !N.board || N.status !== 'online') { S.boardState = 'offline'; renderBoard(); return; }
    var seq = ++S.boardSeq, sort = S.sort;
    S.boardState = 'loading'; renderBoard();
    try {
      N.board(sort, function (res) {
        if (seq !== S.boardSeq) return;
        if (res && res.ok) { S.board = res; S.boardState = 'ready'; }
        else { S.board = null; S.boardState = 'error'; S.boardError = (res && res.error) || '讀不到排行榜'; }
        if (S.tab === 'board') renderBoard();
      });
    } catch (e) { S.boardState = 'error'; S.boardError = '讀不到排行榜'; renderBoard(); }
  }

  function renderBoard() {
    var root = el.board; if (!root) return;
    clear(root);
    var top = h('div', 'lb-row'); top.id = 'board-sorts';
    add(top, h('span', 'lb-label inline', '排序'));
    SORTS.forEach(function (s) {
      var b = btn('lb-opt' + (s[0] === S.sort ? ' on' : ''), s[1], function () { S.sort = s[0]; loadBoard(); });
      b.setAttribute('data-sort', s[0]); add(top, b);
    });
    var rf = btn('lb-btn ghost2', '重新整理', function () { loadBoard(); }); rf.id = 'board-refresh';
    add(top, rf); add(root, top);

    var body = h('div'); body.id = 'board-body'; add(root, body);
    if (S.boardState === 'offline') { add(body, h('div', 'lb-empty', '尚未連上伺服器，讀不到排行榜。')); return; }
    if (S.boardState === 'loading' && !S.board) { add(body, h('div', 'lb-empty', '讀取中…')); return; }
    if (S.boardState === 'error') { add(body, h('div', 'lb-empty bad', S.boardError || '讀不到排行榜')); return; }
    var res = S.board;
    if (!res) { add(body, h('div', 'lb-empty', '還沒有資料。')); return; }
    if (res.db === false) { add(body, h('div', 'lb-empty', '這台伺服器沒有開資料庫，所以沒有排行榜和比賽紀錄。')); return; }

    var rows = Array.isArray(res.rows) ? res.rows : [];
    // 排行榜的列沒有玩家 ID：只有「剛好一列」的名字和全部數字都跟自己的資料一樣時才標示成自己
    var me = net() && net().profile, mine = [];
    if (me) rows.forEach(function (r, i) {
      if (r.name === me.name && r.kills === me.kills && r.deaths === me.deaths && r.bestStreak === me.bestStreak && r.matches === me.matches && r.wins === me.wins && r.level === me.level) mine.push(i);
    });
    var meIdx = mine.length === 1 ? mine[0] : -1;
    if (!rows.length) add(body, h('div', 'lb-empty', '還沒有任何對戰紀錄。打完第一場，排行榜才會有人。'));
    else add(body, table(['#', '玩家', '稱號', '等級', '擊殺', '死亡', 'K/D', '最高連殺', '場數', '勝場'], rows.map(function (r, i) {
      return { cls: i === meIdx ? 'me' : null,
        cells: [r.rank, r.name, r.title || '', r.level, r.kills, r.deaths, num(r.kd, 2), r.bestStreak, r.matches, r.wins] };
    })));

    add(body, h('div', 'lb-group-title', '最近的比賽'));
    var ms = Array.isArray(res.matches) ? res.matches : [];
    if (!ms.length) add(body, h('div', 'lb-empty', '還沒有打完的比賽。'));
    else add(body, table(['時間', '模式', '地圖', '結束原因', '時長', '勝者', '人數'], ms.map(function (m) {
      return [dateText(m.endedAt), modeName(m.mode), mapName(m.map), REASONS[m.reason] || '', clock(m.duration), m.winner || '（沒有勝者）', Array.isArray(m.players) ? m.players.length : ''];
    })));
  }

  // ------------------------------------------------------------------ 玩家資料頁
  function refreshProfile() {
    var N = net();
    if (!N || !N.fetchProfile || N.status !== 'online' || N.db === false || !(N.profile || N.hasIdentity)) return;
    try { N.fetchProfile(function () { /* Net 會發 'profile' 事件，畫面在 onProfile 更新 */ }); } catch (e) { /* ignore */ }
  }
  function statBox(label, value) { return add(h('div', 'lb-statbox'), h('b', null, value), h('span', null, label)); }

  function renderProfile() {
    var root = el.profile; if (!root) return;
    clear(root);
    var N = net(), p = N ? N.profile : null, body = h('div'); body.id = 'profile-body'; add(root, body);
    if (N && N.db === false) { add(body, h('div', 'lb-empty', '這台伺服器沒有開資料庫，不會保存玩家資料、統計和稱號。')); return; }
    if (!p) {
      add(body, h('div', 'lb-empty', N && N.status !== 'online' ? '尚未連上伺服器，讀不到玩家資料。' : '還沒有玩家資料。加入一場對戰後就會建立，之後用同一個瀏覽器回來都找得到。'));
      return;
    }
    var head = h('div', 'lb-prof-head');
    add(head, h('div', 'lb-prof-name', p.name));
    add(head, h('div', 'lb-prof-title', p.title ? '稱號：' + p.title : '沒有選用稱號'));
    add(head, h('div', 'dim', '玩家 ID ' + p.pid + (p.createdAt ? ' · 建立於 ' + dateText(p.createdAt) : '')));
    add(body, head);

    var span = Math.max(1, p.xpNext - p.xpLevel), got = Math.max(0, Math.min(span, p.xp - p.xpLevel));
    var lv = h('div', 'lb-level');
    add(lv, h('div', 'lb-row', null));
    add(lv.firstChild, h('b', 'lb-lv', '等級 ' + p.level), h('span', 'dim', '經驗值 ' + p.xp + '（下一級 ' + p.xpNext + '）'));
    var bar = h('div', 'bar'), fill = h('i'); fill.style.width = Math.round(got / span * 1000) / 10 + '%'; fill.id = 'profile-xp-bar'; add(bar, fill); add(lv, bar);
    if (PA.PROGRESS && PA.PROGRESS.XP) add(lv, h('div', 'dim small', '每次擊殺 +' + PA.PROGRESS.XP.kill + '、打完一場 +' + PA.PROGRESS.XP.match + '、贏一場 +' + PA.PROGRESS.XP.win + '。等級只解鎖稱號，不影響戰鬥數值。'));
    add(body, lv);

    var grid = h('div', 'lb-statgrid');
    add(grid, statBox('總擊殺', p.kills), statBox('總死亡', p.deaths), statBox('K/D', num(p.kd, 2)), statBox('最高連殺', p.bestStreak),
      statBox('遊玩時間', playTime(p.playSeconds)), statBox('場數', p.matches), statBox('勝場', p.wins));
    add(body, grid);

    add(body, h('div', 'lb-group-title', '最常使用的 Loadout'));
    add(body, h('div', p.favLoadout ? null : 'lb-empty', p.favLoadout ? (p.favLoadout.slot + 1) + '. ' + p.favLoadout.name + '（出戰 ' + p.favLoadout.uses + ' 次）' : '還沒有資料：用任何一組配置打過一場之後才會有。'));

    add(body, h('div', 'lb-group-title', '武器統計'));
    var ws = Array.isArray(p.weapons) ? p.weapons : [];
    if (!ws.length) add(body, h('div', 'lb-empty', '還沒有資料。'));
    else add(body, table(['武器／技能', '擊殺', '使用次數'], ws.map(function (w) {
      var c = h('span', 'lb-namecell'); add(c, statIcon(w.id), h('span', null, statName(w.id))); return [c, w.kills, w.uses];
    })));

    add(body, h('div', 'lb-group-title', '各遊戲模式成績'));
    var md = Array.isArray(p.modes) ? p.modes : [];
    if (!md.length) add(body, h('div', 'lb-empty', '還沒有資料。'));
    else add(body, table(['模式', '擊殺', '死亡', '場數', '勝場'], md.map(function (m) { return [modeName(m.mode), m.kills, m.deaths, m.matches, m.wins]; })));

    add(body, h('div', 'lb-group-title', '稱號'));
    var un = Array.isArray(p.unlocks) ? p.unlocks : [], all = (PA.PROGRESS && PA.PROGRESS.UNLOCKS) || [];
    var tl = h('div', 'lb-titles'); tl.id = 'profile-titles';
    var none = btn('lb-title' + (!p.title ? ' on' : ''), null, function () { pickTitle(''); });
    none.setAttribute('data-title', ''); add(none, h('b', null, '不使用稱號')); add(tl, none);
    all.forEach(function (u) {
      var have = un.indexOf(u.id) >= 0;
      var b = btn('lb-title' + (have ? '' : ' locked') + (have && p.title === u.name ? ' on' : ''), null, function () { pickTitle(u.id); });
      b.setAttribute('data-title', u.id); b.disabled = !have;
      add(b, h('b', null, u.name), h('span', null, u.desc + (have ? '' : '（未解鎖）')));
      add(tl, b);
    });
    add(body, tl);
    var tm = h('div', 'lb-state' + (S.titleBad ? ' bad' : ''), S.titleMsg); tm.id = 'profile-title-msg'; add(body, tm);
  }
  function pickTitle(id) {
    var N = net();
    if (!N || !N.setTitle) return;
    S.titleMsg = ''; S.titleBad = false;
    try {
      N.setTitle(id, function (res) {
        if (res && res.ok) { S.titleMsg = id ? '已換上稱號' : '已取下稱號'; S.titleBad = false; }
        else { S.titleMsg = (res && res.error) || '換稱號失敗'; S.titleBad = true; }
        if (S.tab === 'profile') renderProfile();
      });
    } catch (e) { S.titleMsg = '換稱號失敗'; S.titleBad = true; renderProfile(); }
  }

  // ------------------------------------------------------------------ 對外
  var Lobby = PA.Lobby = {
    init: function () {
      if (inited) return; inited = true;
      el.tabs = $('lobby-tabs'); el.play = $('lobby-play'); el.loadout = $('pane-loadout'); el.codex = $('pane-codex'); el.board = $('pane-board'); el.profile = $('pane-profile');

      var sd = (PA.Settings && PA.Settings.data) || {};
      if (modeOf(sd.mode)) S.mode = sd.mode;
      if (typeof sd.map === 'string' && PA.MAPS && PA.MAPS.byId && PA.MAPS.byId[sd.map]) S.map = sd.map;

      var local = readLocal();
      if (local) {
        S.presets = sanitize(local.list); S.localTouched = !!local.touched;
        S.active = Number.isInteger(local.active) ? local.active : 0;
      } else S.presets = sanitize(null);
      clampIdx(); S.sel = S.active;

      if (el.tabs) el.tabs.addEventListener('click', function (e) {
        var t = e.target;
        while (t && t !== el.tabs && !(t.getAttribute && t.getAttribute('data-tab'))) t = t.parentNode;
        if (!t || t === el.tabs) return;
        click(); showTab(t.getAttribute('data-tab'));
      });

      var N = net();
      if (N && N.on) {
        N.on('profile', function (p) { onProfile(p || (net() && net().profile) || null); });
        // 伺服器說這條連線可以（或不可以）用測試用角色：角色選單跟著變。
        // 之前存的配置如果選了測試用角色，載入時因為開關還沒開被換成預設角色，這裡重新讀一次把它拿回來。
        N.on('caps', function () {
          var n = net(), loc = readLocal();
          if (S.source === 'server' && n && n.profile) { if (!S.dirty) adoptServer(n.profile); }
          else if (loc) { S.presets = sanitize(loc.list); clampIdx(); }
          refreshPanes();
        });
        N.on('status', function () {
          // Net 每次量延遲都會發 'status'：只有連線狀態或資料庫狀態真的變了才重畫
          var n = net(), key = n ? n.status + '|' + n.db : '';
          if (key === S.netKey) return;
          S.netKey = key;
          if (S.tab === 'board') { if (S.boardState === 'offline' || S.boardState === 'error' || (n && n.status !== 'online')) loadBoard(); }
          else refreshPanes();
        });
      }
      S.netKey = N ? N.status + '|' + N.db : '';
      if (N && N.profile) onProfile(N.profile);
      showTab('play');
      preview();
    },

    // 回到主畫面時呼叫：重新整理玩家資料與排行榜
    show: function () {
      if (!inited) return;
      S.msg = '';
      refreshProfile();
      if (S.tab === 'board') loadBoard();
      else if (S.tab === 'profile') renderProfile();
      else if (S.tab === 'loadout') renderLoadout();
      else if (S.tab === 'codex') renderCodex();
      else renderPlay();
      if (!(net() && net().joined)) preview();
    },

    /*
     * 加入對戰要帶的選擇。
     * slot 只有在「這組配置已經原樣存在伺服器」時才是編號；還沒存、或只存在這個瀏覽器時是 null，
     * 這樣伺服器會用 loadout 的內容（它一樣會重新整理成合法配置），不會拿舊的存檔蓋掉畫面上的選擇。
     */
    selection: function () {
      clampIdx();
      var p = S.presets[S.active];
      return { mode: S.mode, map: S.map, loadout: norm(p ? p.data : null), slot: syncedSlot() };
    },

    showTab: showTab,
    get tab() { return S.tab; },
    debug: function () { return { source: S.source, dirty: S.dirty, active: S.active, sel: S.sel, presets: JSON.parse(JSON.stringify(S.presets)), boardState: S.boardState, sort: S.sort }; }
  };
})();
