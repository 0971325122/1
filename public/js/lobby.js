/*
 * PIXEL ARENA - 大廳：模式與地圖選擇、Loadout 配置（角色＋裝備＋投擲物）、圖鑑、排行榜、玩家資料
 *
 * V0.7 起以角色為主：武器、數值、被動和主動技能（Q / E / C）都跟著角色，配置只選角色、裝備和投擲物。
 *
 * 這個檔案只負責畫面與選擇，不決定任何戰鬥結果：
 *   - 所有數值都直接讀 shared/characters.js（PA.CHARACTERS）和 shared/weapons.js（PA.WEAPONS / PA.SKILLS / PA.THROWABLES / PA.EQUIPMENT），不在這裡另外寫一份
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
  var LO = PA.LOADOUT || { presetMax: 6, presetNameMax: 12, examples: [] };
  var WC = PA.weaponConfig || {};
  var SKILL_IDS = WC.skillIds || Object.keys(SK), THROW_IDS = WC.throwIds || Object.keys(TH);
  var EQUIP_SLOTS = WC.equipSlots || { h: '頭部', b: '身體', x: '特殊' };
  var WIDX = WC.index || {};
  var LOCAL_KEY = 'pixel-arena-loadouts-v2';
  var PICK_KEY = 'pixel-arena-pick-v1';             // V0.55：上次出戰的角色，和每個角色各自的投擲物、裝備
  var CH = PA.CHARACTERS || { list: [], get: function () { return null; } };      // 角色設定檔（shared/characters.js）
  var SKILL_KEYS = CH.slotKeys || ['Q', 'E', 'C'];
  // 角色選單和圖鑑要列出哪些角色：測試用角色只有伺服器說可以時才會出現
  function charList() { return CH.visible ? CH.visible() : CH.list; }
  // 這把武器要不要列在圖鑑裡：角色專屬武器只有那個角色看得到時才列
  function listable(w) { return !w.charOnly || (!!CH.allowed && CH.allowed(w.charOnly)); }
  // 角色帶進場的武器（照順序，第一把進場時拿在手上）
  function charWeapons(c) { return c && c.weapons ? c.weapons.map(weaponById).filter(Boolean) : []; }
  // 這個角色在這個模式實際帶進場的武器：不能用槍的模式不帶槍，一把都不剩就改拿拳頭（跟伺服器同一套規則）
  function modeWeapons(c, m) {
    var ws = charWeapons(c);
    if (m && m.guns === false) { ws = ws.filter(function (w) { return w.type !== 'gun' || w.anyMode; }); if (!ws.length && weaponById('fists')) ws = [weaponById('fists')]; }
    return ws;
  }
  // 有哪些角色用這把武器、這個武器技能（圖鑑的「誰在用」）
  function weaponUsers(id) { return charList().filter(function (c) { return (c.weapons || []).indexOf(id) >= 0; }).map(function (c) { return c.name; }); }
  function skillUsers(id) { return charList().filter(function (c) { return (c.skills || []).some(function (k) { return k && k.kind === 'weapon' && k.ref === id; }); }).map(function (c) { return c.name; }); }
  var TABS = ['play', 'loadout', 'codex', 'board', 'profile'];
  var SORTS = [['kills', '擊殺'], ['kd', 'K/D'], ['streak', '最高連殺'], ['wins', '勝場'], ['xp', '等級'], ['wave', '最高波數']];   // 最高波數：喪屍模式（V0.9）
  var REASONS = { time: '時間到', score: '達到擊殺目標', sequence: '完成武器序列', wiped: '全員倒下', slain: '打倒 Boss', overtime: '延長賽' };      // sequence：V0.7 拿掉的武器輪替模式，舊的對戰紀錄還看得到

  var S = {
    tab: 'play', mode: 'ffa', map: '', boss: '',      // boss：Boss 模式打哪一隻（V0.10；'' = 隨機）
    script: PA.STORY ? PA.STORY.ORDER[0] : '',        // 劇本模式演哪一部（V0.13）；人數、暗號、從哪裡開始記在 PA.Story.setup
    presets: [], active: 0, sel: 0,
    source: 'local',          // 'server' = 配置存在伺服器；'local' = 只存在這個瀏覽器
    server: null, serverActive: 0,   // 伺服器上那一份（JSON 字串）和它的使用中編號，用來判斷有沒有還沒存的變更
    dirty: false, activeLocal: false, localTouched: false, uploadTried: false,
    saving: false, msg: '', msgBad: false, netKey: '',
    sort: 'kills', board: null, boardState: 'idle', boardSeq: 0,
    titleMsg: '', titleBad: false,
    pick: null, activeJson: ''                       // V0.55 選角：{ c: 上次的角色, g: { 角色: { t, e } } }；activeJson = 使用中那一組配置上次看到的內容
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
    if (id === 'curse') return '咒印（古老巫術）';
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

  // ------------------------------------------------------------------ 選角（V0.55）：下一場用誰、帶什麼
  /*
   * 選角畫面（pick.js）和「快速加入」用的是同一份：上次的角色＋他自己的投擲物和裝備，存在這個瀏覽器。
   * 配置頁存的那幾組照舊；把哪一組「設為使用中」、或改了使用中的那一組，選角就跟著換成它。反過來選角不會去改存好的配置。
   * 還沒選過 = 用使用中的那一組。存的是原樣：測試用角色的開關還沒開的時候先不用它，開了就回來。
   */
  function readPick() {
    try {
      var o = JSON.parse(window.localStorage.getItem(PICK_KEY) || 'null');
      if (o && typeof o.c === 'string' && o.g && typeof o.g === 'object') return { c: o.c, g: o.g };
    } catch (e) { /* 讀不到就當作沒有 */ }
    return null;
  }
  function activeData() { var p = S.presets[S.active]; return norm(p ? p.data : null); }
  // 這個角色要帶的投擲物和裝備：上次用的；沒用過 = 他的範例配置；再沒有就用預設的
  function gearOf(id) {
    var g = S.pick && Object.prototype.hasOwnProperty.call(S.pick.g, id) ? S.pick.g[id] : null, ex;
    if (!g && !S.pick && activeData().c === id) g = activeData();
    if (!g) { ex = (LO.examples || []).filter(function (q) { return q.loadout.c === id; })[0]; g = ex ? ex.loadout : norm(null); }
    return norm({ c: id, t: g.t, e: g.e });
  }
  function current() { return S.pick && CH.allowed && CH.allowed(S.pick.c) ? gearOf(S.pick.c) : activeData(); }
  function choose(d) {
    d = norm(d);
    if (!S.pick) S.pick = { c: d.c, g: {} };
    S.pick.c = d.c; S.pick.g[d.c] = { t: d.t, e: d.e };
    try { window.localStorage.setItem(PICK_KEY, JSON.stringify(S.pick)); } catch (e) { /* 存不了就只在這次有效 */ }
    return d;
  }
  function seenActive() { S.activeJson = JSON.stringify(activeData()); }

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
    clampIdx(); recompute(); seenActive();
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
    if (JSON.stringify(activeData()) !== S.activeJson) { choose(activeData()); seenActive(); }      // V0.55：改了使用中的那一組，選角跟著換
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
  function critOf(w) { return w.thread && w.type === 'gun' ? 1 : w.crit !== undefined ? w.crit : (CFG.CRIT_CHANCE || 0); }
  // 「瞄準 → 畫法陣 → 射擊」的武器（V0.16 魔彈）
  function circleStats(k) {
    var t = !!(PA.Touch && PA.Touch.active);
    return [['瞄準', (t ? '點一下攻擊鈕' : '左鍵') + '進入：本體站定不動，視角離開身體，' + (t ? '用左邊的搖桿移動' : '跟著滑鼠（或 WASD）飛') + '到地圖任何地方；' + (t ? '「離開」鈕' : '右鍵') + '離開。瞄準時有人靠近本體 ' + num(k.near) + ' px，只會聽到一聲腳步聲'],
      ['射擊', (t ? '按住攻擊鈕，在畫面中央' : '在目標處按住左鍵') + '畫出法陣，拖曳' + (t ? '' : '或滾輪') + '決定方向，放開後前搖 ' + num(k.windup) + ' 秒射出；法陣和路徑所有人都看得到。沒' + (t ? '拖曳' : '決定方向') + '就照「自己 → 法陣」的方向']]
      .concat(t ? [] : [['滾輪轉向', '瞄準時滾動滾輪，法陣就在原地轉向（往下 = 順時針；慢慢滾一格 ' + num(k.turn) + '°，連續快滾一格 ' + num(k.turnFast) + '°），視角停住不動。按下左鍵之前、按住的時候都能轉；和拖曳混用時，最後動的那個算數。滾輪轉的方向會留到下一發，離開瞄準就重來']]).concat([
      ['取消', (t ? '拖到「取消」再放開' : '畫到一半按右鍵') + '：法陣收掉、不算射出；被暈眩、抓住也會中斷']]);
  }
  // 指定落點、從地底砸下來的武器（V0.19 巨尾）
  function tailStats(w) {
    var k = w.tail, t = !!(PA.Touch && PA.Touch.active);
    return [['中心（' + num(k.radius * k.inner) + ' px 內）', num(k.damage) + ' 傷害、暈眩 ' + num(k.stun, 2) + ' 秒'], ['外圈（' + num(k.radius) + ' px 內）', num(k.outer) + ' 傷害並擊飛'],
      ['攻擊速度', num(w.cooldown, 2) + ' 秒一下'], ['落點', (t ? '按住攻擊鈕拖曳決定方向和距離，放開砸下；拖到「取消」放開就不砸' : '準心的位置') + '，離自己 ' + num(k.min) + ' ~ ' + num(k.max) + ' px；牆壁和掩體都擋不住'],
      ['時間', '先出現影子和地裂，' + num(k.delay, 2) + ' 秒後尾巴破土，按下之後一共 ' + num(k.delay + k.rise + k.fall, 2) + ' 秒砸到地上；期間可以繼續移動'],
      ['裂痕', '留在地上 ' + num(k.crack) + ' 秒，只是視覺效果'], ['彈匣容量', '不用彈藥'], ['暴擊率', pct(critOf(w))]];
  }
  // 每次攻擊隨機展開的武器（V0.43 變幻莫測）：九種各自的數字，一種一行
  function fickleStats(w) {
    var list = w.fickle.map(function (id) { return PA.WEAPONS[PA.weaponConfig.index[id]]; });
    return [['每次攻擊', '隨機展開下面 ' + list.length + ' 種裡的一種，不會連續兩次相同；攻擊時移動不減速']].concat(list.map(function (f) {
      var F = f.form || {}, more = [];
      if (f.bleed) more.push('流血 ' + num(f.bleed.time) + ' 秒共 ' + num(f.bleed.damage));
      if (F.armor) more.push('無視護甲');
      if (F.back) more.push('從背後傷害 ×' + num(F.back));
      if (f.stun > 0) more.push('暈眩 ' + num(f.stun, 2) + ' 秒');
      if (F.slow) more.push('緩速 ' + num(F.slow * 100) + '% ' + num(F.slowTime) + ' 秒');
      if (F.pull) more.push('把人往自己拉近');
      if (f.id === 'phlance') more.push('直刺貫穿');
      if (f.type === 'gun') more.push('遠程，不用彈藥');
      return [f.name, f.damage + ' 傷害、' + num(f.cooldown, 2) + ' 秒、' + f.range + ' px' + (f.arc ? '（' + f.arc + '°）' : '') + (more.length ? '；' + more.join('、') : '')];
    }), [['暴擊率', pct(critOf(w))]]);
  }
  // 舉起來要很久、中途打不斷的重武器（V0.45 大劍）
  function heftStats(w) {
    var h0 = w.heft, rest = w.cooldown - w.windup - w.active - (h0.recover || 0), B = h0.bury, out;
    out = [['傷害', w.damage + '（範圍內每個人都會被砍到）'], ['節奏', num(w.cooldown, 2) + ' 秒一下：舉劍 ' + num(w.windup, 2) + ' 秒、揮出 ' + num(w.active, 2) + ' 秒、' + (h0.recover ? '後搖 ' + num(h0.recover, 2) + ' 秒、' : '') + (B ? '拔劍 ' : '收劍 ') + num(rest, 2) + ' 秒'], ['後搖', '揮完站在原地 ' + num(h0.recover, 2) + ' 秒：不能走、不能轉、不能放技能，攻擊間隔照樣在算'], ['體力', '每一刀消耗 ' + pct(h0.stamina) + '，不夠就舉不起來；勇士歌利亞作用中不耗體力、也沒有後搖'], ['攻擊距離', w.range + ' px（' + w.arc + '°）'],
      ['舉劍', '地上顯示範圍，敵我都看得到；可以慢慢走（移動速度 ×' + num(w.swingMoveMult, 2) + '）、轉方向，揮出的瞬間鎖定方向'], ['打不斷', (B ? '舉劍到揮完，抓取、魅惑、混亂' : '舉劍到揮完，受到的暈眩等控制') + '等這一刀揮完才生效'],
      ['打中舉盾的人', '傷害照格擋規則，但強制把他推走約 ' + num(h0.shove) + ' px（無視「不屈」；Boss、神父除外）；滑到牆或掩體再受 ' + num(h0.crash) + ' 傷害，盾擋不掉'], ['無視護甲', '護甲吸收不到傷害；盾照樣擋得住'], ['硬直', '打中後 ' + num(h0.stagger, 2) + ' 秒不能動、不能出手（舉盾擋下的不算）'], ['擊退', String(w.knockback)], ['彈匣容量', '不用彈藥'], ['暴擊率', '不會暴擊']];
    if (B) out.splice(out.findIndex(function (r) { return r[0] === '打不斷'; }), 0, ['拔劍', '揮完劍砍進地裡，' + num(B.time, 2) + ' 秒內不能攻擊、不能轉方向、不能放技能、不能丟東西，移動速度 ×' + num(B.move, 2) + '；背後約 ' + num(360 - w.arc) + '° 砍不到']);      // V0.50
    return out.filter(function (r) { return (r[0] !== '無視護甲' || h0.armor) && (r[0] !== '硬直' || h0.stagger > 0) && (r[0] !== '後搖' || h0.recover > 0) && (r[0] !== '體力' || h0.stamina > 0); });
  }
  function weaponStats(w) {
    var out = [];
    if (w.fickle) return fickleStats(w);
    if (w.heft) return heftStats(w);
    if (w.type === 'gun') {
      out.push(['傷害', w.pellets > 1 ? w.damage + ' × ' + w.pellets : String(w.damage)]);
      out.push(['攻擊速度', num(1 / w.cooldown) + ' 發/秒（' + (w.auto ? '全自動' : '半自動') + '）']);
      out.push(['攻擊距離', w.circle ? '全地圖（從法陣射出去，被牆擋下）' : w.range + ' px']);
      if (w.moth) out.push(['蝴蝶', '命中輪流附上生蝶、死蝶各一層（沒造成傷害就不附）；飛行速度 ' + num(w.bulletSpeed) + ' px/秒，牆和掩體擋得住']);      // 咒言（V0.51）
      if (w.wave) out.push(['音波', '打中的人攻速 −' + num(w.wave.lag * 100) + '%，' + num(w.wave.time) + ' 秒；飛行速度 ' + num(w.bulletSpeed) + ' px/秒，被牆擋下，沒有擊退']);      // 指揮棒（V0.47）
      if (w.thread) out.push(['碰到隊友', '不會傷人，改成把他「連結」；飛行速度 ' + num(w.bulletSpeed) + ' px/秒，被牆擋下，沒有擊退']);      // 絲線（V0.33）
      if (w.circle) circleStats(w.circle).forEach(function (r) { out.push(r); });      // V0.16 魔彈：瞄準、畫法陣、射擊
      if (w.jump) out.push(['群攻', '打中之後霧再蔓延到附近的敵人身上，最多 ' + w.jump.n + ' 人：每一跳 ' + num(w.jump.range) + ' px 內最近的、中間沒有牆，傷害每跳 ×' + num(w.jump.falloff, 2)]);      // 法術（V0.9.1）
      if (w.pierce) out.push(['貫穿', '打中人不會消失，路上每個敵人各打一次；牆擋得住']);      // 凝血矛（V0.9.4）
      if (w.maw) out.push(['巨口', '射出去的是一張長滿利齒的巨口（' + num(w.bulletSpeed) + ' px/秒），咬到第一個敵人就消失；牆擋得住']);      // 暴食的渴望（V0.12）
      if (w.hitHeal > 0) out.push(['命中回復', num(w.hitHeal) + ' 生命（真的咬到人——扣到對方的生命或護甲——才算）']);
      if (w.sight > 1) out.push(['視野', '拿在手上的時候再遠 ' + pct(w.sight - 1)]);      // V0.64.2
      if (w.guide) out.push(['輔助線', '只有自己看得到：從砲口沿著砲塔的方向到射程盡頭，被牆或敵人擋住就停在那裡，並畫出爆炸範圍；指到敵人變紅色']);      // V0.64.4
      if (w.spool) {                                               // 35mm 自動砲（V0.64）
        out.push(['連射', '按著打滿 ' + num(w.spool.after, 1) + ' 秒之後升到 ' + num(1 / w.spool.cooldown) + ' 發/秒；停火 ' + num(w.spool.rest, 2) + ' 秒就從頭算']);
        if (w.shell) out.push(['爆炸', '打中人或撞到牆就炸開：半徑 ' + num(w.shell.blast) + ' px 內、圓心看得到的敵人各受 ' + num(w.damage) + ' 傷害（直接打中的人只算一次）'], ['燃燒', num(w.shell.burn.time) + ' 秒一共 ' + num(w.shell.burn.damage) + ' 傷害，不看護甲；再中一次重新計時，不疊加']);      // V0.64.2
        out.push(['彈速', num(w.bulletSpeed) + ' px/秒；從砲塔出手，砲塔跟著準心轉、和車身朝哪裡無關']);
      }
      if (w.missile) {                                             // 輕型飛彈（V0.64）
        var ms0 = w.missile;
        out.push(['鎖定', '準心指著一名敵人（離他 ' + num(ms0.pick) + ' px 以內）' + num(ms0.lock, 2) + ' 秒；準心離開 ' + num(ms0.lose, 1) + ' 秒就掉。' + num(ms0.minLock) + ' px 以內、畫面外、被煙擋住的人鎖不到；被鎖的人看得到警告']);
        out.push(['追蹤', '鎖定後發射會追著他轉彎（每秒最多 ' + num(ms0.turn) + '°，最快 ' + num(ms0.top) + ' px/秒）；沒鎖定就直直飛。目標躲進煙裡就不再追']);
        out.push(['爆炸', '碰到敵人、牆、掩體或飛滿射程就炸：半徑 ' + num(ms0.blast) + ' px 內、圓心看得到的敵人各受 ' + num(w.damage) + ' 傷害（不分直接命中和波及）']);
        out.push(['彈匣容量', String(w.mag) + ' 發，兩發最少隔 ' + num(ms0.gap, 1) + ' 秒']);
        out.push(['裝填', '打完自動裝填 ' + num(w.reload) + ' 秒，換成別的武器照樣裝填；沒有備彈的限制']);
      } else if (w.noAmmo) out.push(['彈藥', '不消耗彈藥或任何資源，不用裝填']);
      else {
        out.push(['彈匣容量', String(w.mag)]);
        out.push(['備彈', String(w.reserve)]);
        out.push(['裝填', num(w.reload) + ' 秒']);
      }
      if (w.bleed) out.push(['流血', '每把疊一層，最多 ' + num(w.bleed.stack || 1) + ' 層；每層每秒 ' + num(w.bleed.damage / w.bleed.time) + '，再打中全部重新計時 ' + num(w.bleed.time) + ' 秒']);      // 匕首（V0.71）
    } else {
      if (w.tail) return tailStats(w);                             // 巨尾（V0.19）
      if (w.inert) return [['普通攻擊', '沒有：左鍵沒有作用。投擲物照常能用']];      // 空手（V0.68）
      if (w.hammer) return hammerStats(w);                         // 光之巨錘（V0.36）
      out.push(['傷害', String(w.damage)]);
      out.push(['攻擊速度', num(1 / w.cooldown) + ' 下/秒']);
      out.push(['攻擊距離', w.range + ' px（' + w.arc + '°）']);
      if (w.shaft) out.push(['長桿', '從手到戟尖整條都打得到人，寬 ' + num(w.shaft) + ' px' + (w.chain || []).map(function (st, si) { return st && st.arc ? '；第 ' + (si + 1) + ' 下橫掃 ' + (w.arc + st.arc) + '°，戟桿掃過的地方都算' : ''; }).join('')]);      // 戟與盾（V0.44）
      if (w.wallSlam) out.push(['踹到牆上', '被踹飛的人撞上牆或掩體：再受 ' + num(w.wallSlam.damage) + ' 傷害、暈眩 ' + num(w.wallSlam.stun, 2) + ' 秒']);      // 踹（V0.19）
      if (w.slam) out.push(['砸地', '揮擊沒打中人就砸在地上：一道衝擊波沿著揮擊方向往前跑 ' + num(w.slam.range) + ' px（寬 ' + num(w.slam.width) + ' px），路徑上的敵人各受 ' + num(w.slam.damage) + ' 傷害；牆擋得住']);      // 巨錘（V0.9.5）
      if (w.burn) out.push(['燃燒', num(w.burn.time) + ' 秒，每秒 ' + num(w.burn.damage / w.burn.time) + ' 傷害（再打中只重新計時，不疊加）']);      // 消防斧（V0.71）
      if (w.bleed) out.push(['流血', num(w.bleed.time) + ' 秒共 ' + num(w.bleed.damage) + ' 傷害（再打中只重新計時，不疊加）']);      // 樺樹枝（V0.21）
      if (w.shide) out.push(['第三下', '往前散出 ' + num(w.shide.count) + ' 張紙垂（一共張開 ' + num(w.shide.spread) + '°），飛 ' + num(PA.WEAPONS[PA.weaponConfig.index.shide].range) + ' px，每張 ' + num(PA.WEAPONS[PA.weaponConfig.index.shide].damage) + ' 傷害；牆和盾擋得住']);      // 御幣（V0.27）
      if (w.thrill) out.push(['快感', '真的打到人時 ' + num(w.thrill * 100) + '% 機率附上 1 層（不回血）']);      // 花尾（V0.62）
      if (w.sunder) out.push(['無視格檔', '盾擋不住；打到正舉著盾的人讓他破防：' + num(w.sunder, 1) + ' 秒內舉不起來']);      // 重盾與鐧（V0.67）
      if (w.luster) out.push(['光澤', '劍真的砍到一個人回復 ' + num(w.luster) + '（混濁時不回復）']);      // 月長石劍盾（V0.66）
      if (w.breath) {                                              // 毒液吐息（V0.63）
        out.push(['中毒', '真的打到的人：' + num(w.breath.poisonTime) + ' 秒共 ' + num(w.breath.poison) + ' 傷害（固定傷害，每 ' + num(w.breath.tick, 1) + ' 秒一跳；再中一次重新計時）']);
        out.push(['毒液', '噴過的那一片扇形留在地上 ' + num(w.breath.pool) + ' 秒：踩在裡面的敵人移速 −' + pct(w.breath.slow) + '；牆和掩體擋得住']);
      }
      if (w.chain && w.chain.some(function (st) { return st && st.tail; })) out.push(['第 1、2 下（前爪）', w.damage + ' 傷害、' + w.range + ' px（' + w.arc + '°）、擊退 ' + w.knockback + '；右爪、左爪輪流']);      // 前爪與尾掃（V0.63）
      if (w.leech) out.push(['吸血', '造成的傷害的 ' + num(w.leech * 100) + '%']);
      out.push(['彈匣容量', '不用彈藥']);
      out.push(['擊退', String(w.knockback)]);
      if (w.stun > 0) out.push(['暈眩', num(w.stun, 2) + ' 秒']);
      if (w.chain && !w.wallSlam) out.push(['連段', w.chain.length + ' 段']);
      if (w.chain && !w.wallSlam) w.chain.forEach(function (st, si) {             // 傷害、距離不一樣的那一段（V0.9.2 拳腳的踢擊）另外寫出來
        if (!st || !(st.dmg || st.range || st.kick)) return;
        out.push(['第 ' + (si + 1) + ' 下' + (st.kick ? '（踢）' : (st.tail ? '（尾掃）' : '')), Math.round(w.damage * (st.dmg || 1)) + ' 傷害、' + (w.range + (st.range || 0)) + ' px（' + (w.arc + (st.arc || 0)) + '°）、擊退 ' + Math.round(w.knockback * (st.kb || 1)) +
          (st.cd ? '；打完到下一次出手 ' + num(w.cooldown * st.cd, 2) + ' 秒' : '') + (st.back ? '；以自己為中心掃過兩側和背後，正前方 ' + (360 - w.arc - (st.arc || 0)) + '° 掃不到' : '')]);
      });
      if (w.shield && w.charOnly && w.luster) {                   // 月長石劍盾（V0.66）：普攻完全擋下，法術由光澤吸收
        out.push(['舉盾（右鍵）', '正面 ' + w.braceArc + '° 內的投射物普攻、近戰普攻完全擋下，不消耗光澤；舉盾時不能揮劍，沒舉起來不減傷']);
        out.push(['吸收法術', '正面來的法術傷害（咒語、魔法火、血術、神力、絲線這種憑空變出來的技能傷害）完全吸收：每 1 點傷害消耗 1 點光澤，光澤不夠的部分照樣受傷；全部吸收就不擊退、不暈眩，對方「打到才算」的附加效果也附不上。混濁時吸收不了']);
        out.push(['擋不住', '背後和側面來的攻擊、抓取、不是法術的技能、爆炸，還有本來就無視盾牌的招式']);
        out.push(['舉盾時移動', '×' + num(w.braceMoveMult, 2) + '，不能衝刺；舉著的時候光澤不回復']);
      } else if (w.shield && w.sunder) {                          // 重盾與鐧（V0.67）
        out.push(['舉盾（右鍵）', '正面 ' + w.braceArc + '° 內的投射物和近戰普攻完全擋下；周圍的敵方投射物會被拉到盾上（見被動）']);
        out.push(['擋不住', '法術範圍、爆炸、抓取、其他技能，以及本來就無視盾牌的招式——一樣受「禁軍重甲」的上限']);
        out.push(['舉盾時移動', '×' + num(w.braceMoveMult, 2) + '，不能衝刺、不能揮鐧']);
      } else if (w.shield && w.charOnly) {                        // 角色專屬的盾（戟與盾）：舉起來擋多寬、擋多少
        var immune = !w.braceBullet && !w.braceSniper && !w.braceMelee && !w.braceSkill;
        var GN = { bullet: '子彈', melee: '近戰普攻', skill: '技能', explosion: '爆炸', grab: '抓取' };
        var gd = w.guards ? w.guards.map(function (g) { return GN[g] || g; }) : null;       // 盾只擋哪幾種（V0.8.1）
        var miss = w.guards ? Object.keys(GN).filter(function (g) { return w.guards.indexOf(g) < 0; }).map(function (g) { return GN[g]; }) : [];
        out.push(['舉盾（右鍵）', '正面 ' + w.braceArc + '° 內' + (immune ? '免疫' : '大幅減輕') + (gd ? gd.join('和') : '攻擊') + (immune ? '' : '的傷害') +
          (miss.length ? '；' + miss.join('、') + '擋不住' : '') + (w.passiveArc > 0 ? '' : '；沒舉起來不減傷')]);
        out.push(['舉盾時移動', '×' + num(w.braceMoveMult, 2) + '，不能衝刺']);
      }
    }
    out.push(['暴擊率', pct(critOf(w))]);
    if (w.moveMult !== 1) out.push(['移動速度', '×' + num(w.moveMult, 2)]);
    return out;
  }
  var FIST_BASE = WC.fistSkillBase || 20;
  function skillStats(k) {
    var out = [], base = FIST_BASE;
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
  // V0.12（魅魔這一類）：這幾種技能吃被動 craving 的冷卻折扣和被動 noble 的範圍倍率；共通狀態叫什麼（角色資料的 charm.name）；第 n 階叫什麼
  var LURE_KINDS = { kiss: 1, abyss: 1, haze: 1, pride: 1, wrath: 1, envy: 1 };
  function charmName(c) { return c && c.charm ? c.charm.name : '魅惑'; }
  function stageName(C, n) { var t = C && C.tiers ? C.tiers[n - 1] : null; return t && t.name ? t.name : '第 ' + n + ' 階段'; }
  // 名稱的註解（角色資料的 note，V0.12 被動 noble）：直接放在名稱正下方——字比一般說明大、加粗、加底色，永遠展開（不放進任何會收合或滑過去才出現的地方）
  function nameNote(o, extra) { return o && o.note ? h('div', 'lb-name-note' + (extra ? ' ' + extra : ''), o.note) : null; }
  /*
   * 定位（V0.49，資料在 shared/roles.js）：主標籤＋副詞條，會變型態的用箭頭接著寫。副詞條也變了的（溫迪戈）各寫一行。
   * note = 完整說明用：後面加一句站哪裡，和會改變打法的副詞條各一句。測試用角色沒有寫定位，不顯示
   */
  function roleTags(c, note) {
    var R = PA.ROLES, l = R && R.has(c) ? R.forms(c) : null; if (!l) return null;
    var box = h('div', 'lb-role' + (note ? ' full' : '')), row = null, last = '';
    l.forEach(function (f, i) {
      var tags = f.tags.join('・'), same = i > 0 && tags === last;
      if (!same) { row = h('div', 'lb-role-row'); add(box, row); }
      if (i) add(row, h('span', 'lb-role-to', '→'));
      add(row, h('b', 'lb-role-main r-' + f.main, R.nameOf(f))); if (f.flex) add(row, h('b', 'lb-role-main r-' + f.flex, '／' + R.MAIN[f.flex].name));      /* V0.63：隊伍缺哪個就當哪個的，兩個都寫 */ if (f.name) add(row, h('span', 'lb-role-form', f.name));
      if (!same) add(box, h('div', 'lb-role-tags', tags)); last = tags;
    });
    if (note) {
      var told = {}; add(box, h('div', 'lb-role-tags dim', R.nameOf(l[0]) + '：' + R.noteOf(l[0])));
      l.forEach(function (f) { for (var k in f.is) if (!told[k]) { told[k] = 1; add(box, h('div', 'lb-role-tags dim', R.TRAIT[k].name + '：' + R.TRAIT[k].note)); } });
      add(box, h('div', 'lb-role-tags dim', '你選這個角色的時候，電腦隊友會把你當成「' + R.label(l[0].main, true) + '」，再看你實際的打法補位。'));
    }
    return box;
  }
  // 角色的被動（V0.12 加的那幾個）：角色卡要列名字用
  function lurePassives(c) { return [c.craving, c.noble, c.abject].filter(Boolean); }
  function charStats(c) {
    var s = c.stats, b = CH.base || {}, out = [];
    function diff(v, base) { return base && v !== base ? '（' + (v > base ? '+' : '') + num(v - base) + '）' : ''; }
    out.push(['生命', s.hp + diff(s.hp, b.hp)]);
    out.push(['移動速度', num(s.speed) + ' px/秒' + diff(s.speed, b.speed)]);
    if (c.vehicle) out.push(['衝刺', '沒有（不看體力）；空白鍵是「' + (c.vehicle.boost ? c.vehicle.boost.name : '') + '」']);      // V0.64：車輛
    else {
      out.push(['體力', num(s.stamina) + diff(s.stamina, b.stamina)]);
      out.push(['體力回復', num(s.staminaRegen) + '/秒' + diff(s.staminaRegen, b.staminaRegen)]);
      var sd0 = s.staminaDrain * (c.triage ? 1 - c.triage.stamina : 1); out.push(['衝刺消耗', num(sd0, 1) + '/秒' + diff(sd0, b.staminaDrain)]);      /* V0.71：傷害控制少四成 */
    }
    if (c.phase) out.push(['移動', '漂浮，可以穿過牆和掩體（牆照樣擋子彈和視線）']);      // V0.9.1 食腐者之王
    if (s.body && s.body.car) out.push(['體型', '車身長 ' + num((s.body.half + s.body.r) * 2) + '、寬 ' + num(s.body.r * 2) + ' px，跟著車頭轉；撞牆的半徑 ' + num(s.body.walk) + ' px（一般 5）']);      // 獵犬（V0.64）
    else if (s.body && s.body.from === s.body.to) out.push(['體型', '受擊半徑 ' + num(s.body.r) + ' px（一般 ' + num(b.hitR) + '）：子彈、近戰、爆炸和範圍都比較容易打到；走路的半徑 ' + num(s.body.walk) + ' px（一般 5）' + (s.body.walk > 5 ? '，窄的地方比較難鑽' : '，哪裡都鑽得過')]);      // 歌利亞（V0.48.1）
    if (s.hitR && b.hitR && s.hitR !== b.hitR) out.push(['體型', '受擊半徑 ' + num(s.hitR) + ' px（一般 ' + num(b.hitR) + '）：子彈和近戰普攻比較容易打到；走路撞牆的大小不變']);      // V0.9.4 血宴君王
    var ws = charWeapons(c);
    out.push(['武器', ws.length ? ws.map(function (w) { return w.name; }).join('、') : '拳頭']);
    return out;
  }
  // 光之巨錘（V0.36）：三段各自的數字
  function hammerStats(w) {
    var H = w.hammer, out = [['連段', H.steps.length + ' 段；上一段可以再出手之後 ' + num(H.window) + ' 秒內沒接就從第一段重來']];
    H.steps.forEach(function (st, i) {
      out.push(['第 ' + (i + 1) + ' 段', st.smash
        ? '高舉砸下：前方 ' + num(st.ahead) + ' px 處、半徑 ' + num(st.radius) + ' px，' + num(st.dmg) + ' 傷害，附加 ' + num(st.nails) + ' 根釘，把 ' + num(st.push) + ' px 內的人震開；' + num(st.time) + ' 秒'
        : (st.back ? '反向橫掃' : '橫掃') + '：' + num(st.dmg) + ' 傷害、' + num(st.range) + ' px、' + num(st.arc) + '°，附加 ' + num(st.nails) + ' 根釘' + (i && st.kb > H.steps[0].kb ? '，擊退較強' : '') + '；' + num(st.time) + ' 秒']);
    });
    out.push(['預兆', '出手前光輪先亮、地上出現錘影，橫掃 ' + num(H.steps[0].windup, 2) + ' 秒、砸下 ' + num(H.steps[H.steps.length - 1].windup, 2) + ' 秒後才打下去']);
    out.push(['無視阻擋', '盾牌、掩體、牆壁、結界都擋不住；護甲照常吸收']);
    return out;
  }
  function charSkillStats(k, c) {
    var out = [['類型', k.kindName || k.kind], ['冷卻', num(k.cooldown) + ' 秒']];
    if (k.kind === 'dash') {
      out.push(['衝刺距離', num(k.distance) + ' px']); out.push(['衝刺速度', num(k.speed) + ' px/秒']);
      out.push(['傷害', k.damage ? num(k.damage) + (k.pierce ? '（貫穿）' : '') : '不造成傷害']);
      if (k.damage && k.stun && !k.topple) out.push(['暈眩', num(k.stun, 2) + ' 秒']);
      if (k.again > 0) out.push(['連續衝刺', '衝完 ' + num(k.againWindow) + ' 秒內可以再按一次，一共 ' + (k.again + 1) + ' 次（再衝的那幾次不用等冷卻）；冷卻從最後一次衝刺開始算']);      // V0.9.2
      if (k.topple) out.push(['撲倒', '撞到的第一個人倒在地上 ' + num(k.stun, 2) + ' 秒（一種暈眩：不會被暈眩的人不會倒，「不屈」時間減半）']);      // V0.17
      if (k.mounted) {                                              // 騎著坐騎衝撞（V0.11 狂野狩獵）
        out.push(['騎馬衝撞', '衝刺期間騎在馬上' + (c && c.rider ? '；無視護甲和盾牌（被動「' + c.rider.name + '」）' : '') + (c && c.mount ? '。騎乘中（' + c.mount.name + '）可以直接放，放完還在馬上' : '')]);
        if (k.force) out.push(['強制擊飛', '撞到的人往兩旁飛出去' + (k.stun ? '、暈眩 ' + num(k.stun, 2) + ' 秒' : '') + '；「不屈」「不會被暈眩」這一類的減免不算']);
        if (k.guardBreak > 0) out.push(['破防', '撞到的人 ' + num(k.guardBreak, 2) + ' 秒內不能舉盾']);
        out.push(['撞不動的目標', '第 2 級以上的溫迪戈、Boss：只受到傷害和破防，不會被擊飛或暈眩，衝撞在他們面前停下']);
      }
    } else if (k.kind === 'behead') {                             // 斬首（V0.11）
      out.push(['範圍', '準心方向的扇形：半徑 ' + num(k.range) + ' px、' + num(k.arc) + '°（牆擋得住）']);
      out.push(['連斬', num(k.total, 2) + ' 秒內砍 ' + k.hits + ' 下：前 ' + (k.hits - 1) + ' 下各 ' + num(k.damage) + '，最後一下重斬 ' + num(k.finishDamage) + '（一共 ' + num(k.damage * (k.hits - 1) + k.finishDamage) + '）並把人劈退']);
      out.push(['施放中', '按下去方向就鎖住，不能自己走（每一下往前踏 ' + num(k.step) + ' px）；每一下各自判定，走出扇形就砍不到']);
      out.push(['會被打斷', '被暈眩、被抓住就中斷（冷卻照算）。算技能傷害，不暴擊' + (c && c.mount ? '；騎在馬上時會先下馬' : '')]);
    } else if (k.kind === 'kagura') {                             // ---- V0.27（巫女）----
      out.push(['持續', num(k.duration) + ' 秒；移動速度 ×' + num(k.moveMult, 2) + '，不能攻擊']);
      out.push(['清除', '自身所有負面狀態：減速、流血、燃燒、恐懼、混亂、凋零、咒印、釘子、絲線…；期間新中的也馬上清掉']);
      out.push(['什麼時候能放', '被定身、緩速、恐懼、混亂時也可以；暈眩、被魅惑、被抓住時不行']);
      out.push(['會被打斷', '被抓住就中斷（冷卻照算）']);
      out.push(['神明回應', '期間共回復 ' + num(k.ansHeal) + ' 生命']);
    } else if (k.kind === 'kekkai') {
      out.push(['落點', '準心的位置，最遠 ' + num(k.range) + ' px（可以隔著牆）；' + k.talismans + ' 張符咒 ' + num(k.fly, 2) + ' 秒後落成']);
      out.push(['結界', '半徑 ' + num(k.radius) + ' px，封鎖 ' + num(k.duration) + ' 秒，承受 ' + num(k.hp) + ' 傷害會碎']);
      out.push(['敵人', '不能進出（走路、衝刺、飛行、瞬移、子彈、投擲物都過不去）；碰到邊界受 ' + num(k.damage) + ' 傷害並彈回，每 ' + num(k.every, 2) + ' 秒最多一次']);
      out.push(['自己和隊友', '自由進出，子彈也能穿過']);
      out.push(['擋不住的', '第 2 級以上的溫迪戈、Boss：可以硬闖，受 ' + num(k.smash) + ' 傷害並直接撞碎']);
      out.push(['神明回應', '封鎖延長到 ' + num(k.ansDuration) + ' 秒']);
    } else if (k.kind === 'harae') {
      out.push(['詠唱', num(k.charge, 2) + ' 秒（可以慢慢走，右鍵取消；取消或被打斷冷卻 ' + num(k.cancelCooldown) + ' 秒）']);
      out.push(['範圍', '自己身邊半徑 ' + num(k.radius) + ' px，不看牆']);
      out.push(['敵人', '清除暫時的增益，層數類減半；受 ' + num(k.damage) + ' 傷害，每清掉一種再 +' + num(k.per) + '，最多 ' + num(k.damageMax)]);
      out.push(['召喚物', '小型的直接消失，大型的受 ' + num(k.big) + ' 傷害']);
      out.push(['地面', '清掉火焰、毒霧、寒氣、陷阱、煙霧、祭壇等殘留效果']);
      out.push(['隊友', '清除負面狀態（自己也算）']);
      out.push(['不影響', '永久成長：溫迪戈吃人的等級、吸血鬼的「杯中滿溢」、魅魔的階段…']);
      out.push(['神明回應', '半徑增加到 ' + num(k.ansRadius) + ' px']);
    } else if (k.kind === 'homura') {
      out.push(['範圍', '準心方向的扇形：半徑 ' + num(k.range) + ' px、' + num(k.arc) + '°（牆擋得住）']);
      out.push(['斬擊', num(k.damage) + ' 傷害，' + num(k.windup, 2) + ' 秒後揮出']);
      out.push(['火焰', '留在地上 ' + num(k.burnTime) + ' 秒，每秒 ' + num(k.burnDps) + ' 傷害']);
      out.push(['神明回應', '火焰留 ' + num(k.ansBurnTime) + ' 秒']);
    } else if (k.kind === 'muga') {
      out.push(['持續', num(k.duration) + ' 秒；移動速度 +' + num((k.moveMult - 1) * 100) + '%']);
      out.push(['普攻', '按住攻擊每 ' + num(k.every, 2) + ' 秒一下，每下 ' + num(k.damage) + ' 傷害，距離 +' + num(k.rangeAdd) + ' px']);
      out.push(['白痕', '每一下留下一道，停留 ' + num(k.scarTime) + ' 秒；敵人碰到再受 ' + num(k.scarDamage) + ' 傷害，同一人每 ' + num(k.scarEvery, 2) + ' 秒最多一次']);
      out.push(['限制', '期間不能放其他技能，也不能切換']);
      out.push(['神明回應', '延長到 ' + num(k.ansDuration) + ' 秒']);
    } else if (k.kind === 'guide') {                              // ---- V0.33（福爾圖娜）----
      out.push(['目標', '準心附近、' + num(k.range) + ' px 內看得到的一名敵人；沒指到人不進冷卻']);
      out.push(['命運目標', num(k.duration) + ' 秒，頭上出現輪盤標記；自己和被連結的人對他傷害 +' + pct(k.bonus)]);
      out.push(['擊殺獎勵', '期間由自己或被連結的人擊殺他，大家都獲得預見的那一種：' + [1, 2, 3, 4].map(function (n) { return CH.fateNote(c, n); }).join('／')]);
    } else if (k.kind === 'utter') {
      out.push(['目標', '準心附近、' + num(k.range) + ' px 內看得到的一名敵人；沒指到人不進冷卻']);
      out.push(['封住技能', '一個技能立刻進入它自己的冷卻（最多 ' + num(k.sealMax) + ' 秒）：先看預見的那一格，不能用就換下一個準備好的']);
      out.push(['混亂', num(k.duration) + ' 秒不能使用技能，受到的傷害 ×' + num(k.taken, 2)]);
      out.push(['對 Boss', '不會混亂，下一招延後 ' + num(k.bossDelay) + ' 秒']);
    } else if (k.kind === 'amend') {
      out.push(['效果', '被連結（或盟約）的人所有主動技能的冷卻歸零；不包含別人的「修正」、投擲物、被動的冷卻']);
      out.push(['條件', '至少要連著一個人，不然不發動、不進冷卻']);
    } else if (k.kind === 'sortie') {                             // ---- V0.45（歌利亞）----
      out.push(['請求', num(k.range) + ' px 內的一名隊友，' + num(k.ask) + ' 秒內按 F 同意；沒同意只冷卻 ' + num(k.denyCooldown) + ' 秒']);
      out.push(['擲出', num(k.lift, 2) + ' 秒後朝準心擲出，最遠 ' + num(k.throwRange) + ' px；飛得過掩體，撞到牆就落在牆前。飛行中不會受傷，也不能行動']);
      out.push(['落地', '半徑 ' + num(k.radius) + ' px 內的敵人受 ' + num(k.damage) + ' 傷害、強制暈眩 ' + num(k.stun, 2) + ' 秒（無視減半類抗性）；Boss、神父、不動的目標只受傷害']);
      out.push(['隊友', '落地後立刻可以行動，移速 +' + pct(k.boost) + ' 持續 ' + num(k.boostTime) + ' 秒']);
      out.push(['擊殺', '算歌利亞的，隊友算助攻']);
      out.push(['條件', '沒有隊友的模式不能用']);
    } else if (k.kind === 'champion') {
      out.push(['持續', num(k.duration) + ' 秒：移速變成 ' + num(k.speed) + ' px/秒']);
      out.push(['大劍', num(k.swing, 2) + ' 秒一下（舉劍 ' + num(k.windup, 2) + ' 秒）；傷害、範圍不變']);
      out.push(['冷卻', '從結束開始算；死亡不會重置']);
    } else if (k.kind === 'unbind') {                             // ---- V0.43（魅影）----
      out.push(['持續', num(k.duration) + ' 秒：攻速 +' + pct(k.haste) + '、移速 +' + pct(k.move) + '，滑步不耗體力']);
      out.push(['踏近', '每次攻擊自動往目標踏近一步（最多 ' + num(k.step) + ' px，不會踏過頭）']);
      out.push(['控制', '立刻清除並免疫恐懼、混亂、魅惑；被它們控制的時候也按得出來']);
      out.push(['代價', '期間看不到下一把武器']);
    } else if (k.kind === 'orbit') {
      out.push(['目標', '準心附近、' + num(k.range) + ' px 內看得到的一名敵人；沒指到人不進冷卻']);
      out.push(['旋轉', num(k.duration) + ' 秒內 ' + num(k.hits) + ' 次、每次 ' + num(k.damage) + ' 傷害，並流血 ' + num(k.bleedTime) + ' 秒共 ' + num(k.bleed)]);
      out.push(['期間', '受到的傷害 ×' + num(k.taken, 2) + '；結束時從準心那一側出來']);
      out.push(['凝固的血', '留在地上 ' + num(k.ringTime) + ' 秒：敵人跨過緩速 ' + pct(k.ringSlow) + '，自己踩上去移速 +' + pct(k.ringMove)]);
    } else if (k.kind === 'furioso') {
      out.push(['條件', '九種武器都命中過一次；死亡不會清空，用了重新累積']);
      out.push(['發動', '衝向 ' + num(k.range) + ' px 內一名敵人，第一下命中才會發動；沒中只進入 ' + num(k.missCooldown) + ' 秒冷卻，九格留著']);
      out.push(['連擊', num(k.duration) + ' 秒內依序打出九種武器，每下 ' + num(k.damage) + '，最後一下大劍 ' + num(k.finish) + ' 並擊飛（Boss 和第 2 級以上的溫迪戈不會）']);
      out.push(['期間', '受到的傷害 ×' + num(k.taken, 2) + '，不會被打斷']);
    } else if (k.kind === 'podium') {                            // ---- V0.47（樂團指揮）----
      out.push(['升起', num(k.rise) + ' 秒升到最高，期間不能移動；升起中生命從 ' + num(k.baseHp) + ' 慢慢長到 ' + num(k.hp)]);
      out.push(['在台上', '不能移動，可以普攻、丟投擲物；不受任何負面狀態影響，推不動、抓不到']);
      out.push(['指揮台', num(k.hp) + ' 生命，替他承受所有傷害（處決、即死也是：台子直接碎掉）；比人大，比較好打中']);
      out.push(['順序', 'Q → E → C → R → V → 回到 Q。用過就鎖住，從頭再奏之後才全部重新開放；每首至少演奏 ' + num(k.minPlay) + ' 秒才能換下一首，沒演完的部分放棄']);
      out.push(['下台', '再按一次 V（返始詠嘆調開放時改成長按 ' + num(k.hold, 1) + ' 秒）；冷卻 ' + num(k.cooldown) + ' 秒']);
      out.push(['被打碎', '演奏中斷、暈眩 ' + num(k.stun) + ' 秒，' + num(k.broken) + ' 秒後才能再升起；正在演奏的那首算用掉，重新升台後從下一首接著演（倒下也一樣）']);
      out.push(['返始詠嘆調', '從頭再奏之後短按 V，' + num(k.aria.duration) + ' 秒，只能用一次；直接開始慢板就放棄。開始的那一刻全隊的技能冷卻歸零、生命全滿，指揮台也補滿；之後沒有別的效果，演奏 ' + num(k.minPlay) + ' 秒後可以接慢板']);
      out.push(['不會重置的', '從頭再奏自己的冷卻、福爾圖娜的「修正」；倒下的人不會復活']);
      out.push(['敵我', '兩邊各有一名指揮可以同時演奏；同隊兩名指揮，後面開始的取代前面的，效果不疊加']);
      out.push(['沒有隊友的模式', '我方效果給自己，數值 ×' + num(k.solo, 2) + '（不受緩速、狂亂照樣有）；敵方效果不變']);
    } else if (k.kind === 'smokeshot') {                          // ---- V0.64（獵犬）----
      out.push(['落點', '準心的位置，' + num(k.minRange) + ' ~ ' + num(k.range) + ' px；飛到一半撞到牆就落在牆前面。手機：拖曳決定方向和遠近']);
      out.push(['數量', '一共 ' + k.charges + ' 顆，兩顆最少隔 ' + num(k.gap, 1) + ' 秒；全部射完才開始冷卻，冷卻好一次補滿。技能格和車身兩側的發射管看得到還剩幾顆']);
      out.push(['煙幕', '半徑 ' + num(k.radius) + ' px，' + num(k.duration) + ' 秒；一顆接一顆可以連成一道煙牆']);
      out.push(['視線', '敵人看不到煙的另一邊和煙裡面（離 ' + num(k.reveal) + ' px 以內才看得到），飛彈也鎖不到；自己和隊友看得穿，畫面上是半透明的']);
      out.push(['露餡', '在煙裡開火，槍口的火光和子彈別人照樣看得到']);
    } else if (k.kind === 'ramp') {
      out.push(['後門', '開、關各 ' + num(k.openTime, 1) + ' 秒，沒有冷卻；開著的時候最高速度 ' + num(k.openSpeed) + ' px/s']);
      out.push(['上車', '門開著時，隊友從車尾往車裡走就上車，最多 ' + k.seats + ' 人。歌利亞、林德蠕龍、第 3 級以上的溫迪戈、另一輛車上不來']);
      out.push(['乘客', '門關著：不會受傷，也不能攻擊、放技能。門開著：從車尾 100° 內打進來、真的打到車的攻擊，乘客也各受一次']);
      out.push(['下車', '門開著時按方向鍵往外走；或隨時按 F（門關著會先開門，開好就下車）。車開走、開車的人離開：直接下車']);
      out.push(['下車掩護', '護甲 +' + num(k.armor) + '（' + num(k.hasteTime) + ' 秒後還沒被打掉的收回）、移速 +' + pct(k.haste) + '，' + num(k.hasteTime) + ' 秒；同一個人 ' + num(k.hasteLock) + ' 秒內只有一次']);
      out.push(['車毀', '乘客彈出來，各受 ' + num(k.eject) + ' 固定傷害，沒有下車掩護']);
      out.push(['沒有隊友的模式', '改成「自動維修」：' + num(k.repairTime) + ' 秒內車動不了（砲塔照常），慢慢回復 ' + num(k.repairHeal) + ' 生命；受到傷害就中斷（已經回的留著）。冷卻 ' + num(k.repairCooldown) + ' 秒，滿血按了不進冷卻']);
    } else if (k.kind === 'designate') {
      out.push(['目標', '準心指著的敵人：' + num(k.range) + ' px 內、看得到他（沒被煙擋住）。沒指著人放不出來，不進冷卻']);
      out.push(['效果', num(k.duration) + ' 秒內：自己和隊友隔著煙也看得到他，頭上有綠色的框；飛彈不用看得到他、他在畫面外也鎖得住（準心朝著他的方向就好），鎖定時間 ×' + num(k.lockMult, 2)]);
      out.push(['對方', '被標定的人自己看得到警告；巫女的神樂、清淨事祓清得掉']);
    } else if (k.kind === 'rectify') {                            // ---- V0.71（傷害控制）----
      out.push(['目標', '準心附近的一名敵人，離自己 ' + num(k.range) + ' px 內、中間沒有牆；沒指到人不發動，不進冷卻']);
      out.push(['效果', '瞬間移動到他身邊，暈眩 ' + num(k.stun, 1) + ' 秒；沒有傷害。不會被暈眩的人只會被貼身']);
      out.push(['算位移招式', '被赤紅絲線束縛的人用不了（她自己不受束縛）；背著的禮物、扛著的旗會掉']);
    } else if (k.kind === 'purge') {
      out.push(['抓取', num(k.range) + ' px 內離準心最近的一名敵人，不分方向；盾擋不住。沒抓到人冷卻 ' + num(k.whiffCooldown) + ' 秒']);
      out.push(['傷害', num(k.duration, 1) + ' 秒內 ' + num(k.hits) + ' 下，一共 ' + num(k.damage) + '，護甲、減傷、護盾照算；不會暴擊']);
      out.push(['這段時間', '自己無敵、不能動，打不斷；對方不能動、不能出手。他倒下就提早結束']);
      out.push(['抓不到', '免疫抓取的人（高山流水、荒魂施法中…）、剛被放開的人、無敵中的人']);
    } else if (k.kind === 'medkit') {
      out.push(['對象', '準心附近、' + num(k.range) + ' px 內的一名隊友，中間沒有牆；不能對自己用，召喚物不算。沒指到人不發動']);
      out.push(['施放', num(k.cast, 1) + ' 秒，移速 ×' + num(k.castMoveMult, 2) + '，不能攻擊；被擊退、被抓住，或他離開 ' + num(k.leash) + ' px 就中斷（冷卻 ' + num(k.breakCooldown) + ' 秒）']);
      out.push(['回復', '立刻 ' + num(k.heal) + '，接下來 ' + num(k.time) + ' 秒每秒 ' + num(k.regen) + '；再用一次只重新計時']);
    } else if (k.kind === 'pearl') {                              // ---- V0.68（如意）----
      out.push(['對象', '自己和全場所有活著的隊友，不限距離；召喚物不算']);
      out.push(['特殊護甲', num(k.armor) + '，受傷時最先扣它（排在面具、護甲、護盾前面），無視護甲的攻擊也擋得住；真實傷害不扣它，直接打在生命上（一樣打折）']);
      out.push(['減傷', '寶珠還在：受到的所有傷害 −' + pct(1 - k.taken) + '，真實傷害也算；直接擊殺不算']);
      out.push(['反彈', '每次受到攻擊有 ' + pct(k.reflect) + ' 機率把這一下的 ' + pct(k.reflectDamage) + ' 還給攻擊者（固定傷害）；流血、燃燒這類持續傷害不觸發，反彈的傷害不會再被反彈']);
      out.push(['持續', '沒有時間限制，歸零就碎、倒下就沒了；再放一次只補滿，不疊加']);
    } else if (k.kind === 'rend') {
      out.push(['條件', '生命 ' + pct(k.need) + ' 以上、至少一名隊友活著；不符合就不發動，不進冷卻']);
      out.push(['代價', '自己立刻倒下，' + num(k.respawn) + ' 秒後復活；不算任何人的擊殺，對方不得分']);
      out.push(['隊友', '活著的其他隊友得到「' + (c && c.serene ? c.serene.name : '高山流水') + '」' + num(k.duration) + ' 秒，身上的負面狀態立刻清除，正被抓住、釘住的當場脫身']);
      out.push(['計時', '冷卻從按下的那一刻開始算，倒下的時候照樣在跑']);
    } else if (k.kind === 'bastion') {                            // ---- V0.67（禁軍）----
      out.push(['清除', '自己身上所有負面狀態。混亂、沉默、恐懼、被釘住時也放得出來；暈眩、魅惑、被抓住、被絲線束縛時不行']);
      out.push(['舉盾', num(k.duration) + ' 秒內自動舉著、放不下來；正面 ' + num(k.arc) + '°，不減速；照樣牽引投射物']);
      out.push(['盾擊', '左鍵：' + num(k.bashDamage) + ' 傷害、' + num(k.bashRange) + ' px、' + num(k.bashArc) + '°，' + num(k.bashCooldown, 1) + ' 秒一下，撞退並暈眩 ' + num(k.bashStun, 1) + ' 秒']);
      out.push(['衝到隊友面前', '準心指著 ' + num(k.range) + ' px 內的隊友：' + num(k.dashTime, 2) + ' 秒衝到他朝準心方向的前面；中間有牆、沒指到隊友就原地開啟。手機：拖曳指到隊友、放開']);
    } else if (k.kind === 'onrush') {
      out.push(['蓄力', '按住 ' + num(k.charge, 1) + ' 秒，移速 ×' + num(k.chargeMoveMult, 2) + '，地上的路徑所有人都看得到；蓄滿後可以一直瞄準，放開才衝']);
      out.push(['取消', '沒蓄滿就放開、或按右鍵：冷卻 ' + num(k.cancelCooldown) + ' 秒。手機：拖到「✕ 取消」上放開']);
      out.push(['打不斷', '蓄力的 ' + num(k.charge, 1) + ' 秒和整段衝刺；蓄滿之後還按著的時間被暈眩、抓住、沉默會中斷（冷卻 ' + num(k.breakCooldown) + ' 秒）']);
      out.push(['橫掃', '往前 ' + num(k.range) + ' px，掃到的所有敵人各 ' + num(k.damage) + ' 傷害、擊飛、暈眩 ' + num(k.stun, 1) + ' 秒；無視格檔並破防']);
      out.push(['撞到牆', '被擊飛的人再受 ' + num(k.wallDamage) + ' 傷害、暈眩再加 ' + num(k.wallStun, 1) + ' 秒']);
      out.push(['砸地', '衝到底（或撞到牆）：半徑 ' + num(k.blastRadius) + ' px、' + num(k.blastDamage) + ' 傷害']);
    } else if (k.kind === 'javelin') {                            // ---- V0.68.1（禁軍的第二套）----
      out.push(['蓄力', '按住 ' + num(k.charge, 1) + ' 秒，移速 ×' + num(k.chargeMoveMult, 2) + '；蓄滿後可以一直瞄準（視野放大 ' + num(k.viewZoom, 1) + ' 倍），放開才擲到準心的位置。手機：拖曳瞄準、放開']);
      out.push(['取消', '沒蓄滿就放開、按右鍵、或被打斷：冷卻 ' + num(k.cancelCooldown) + ' 秒。手機：拖到「✕ 取消」上放開']);
      out.push(['傷害', '剛出手 ' + num(k.damage) + '，飛得越遠越痛，飛滿 ' + num(k.range) + ' px 是 ' + num(k.farDamage) + '；穿透路上所有人，牆擋得住']);
      out.push(['落地', '半徑 ' + num(k.blastRadius) + ' px、' + num(k.blastDamage) + ' 傷害、暈眩 ' + num(k.blastStun, 1) + ' 秒']);
      out.push(['飛回', num(k.stay) + ' 秒後自動飛回手上，穿牆，途中打到的人各 ' + num(k.returnDamage) + ' 傷害。回來之前不能揮鐧、不能放長驅直入；舉盾、盾擊、其他技能照用']);
    } else if (k.kind === 'lean') {
      out.push(['衝撞', '踏地 ' + num(k.windup, 2) + ' 秒後往準心撞 ' + num(k.range) + ' px，撞到人就停在他面前；前方 ' + num(k.arc) + '° 的人一起撞到']);
      out.push(['命中', num(k.damage) + ' 傷害、無視格檔並破防、強力擊退']);
      out.push(['撞到牆', '再受 ' + num(k.wallDamage) + ' 傷害、暈眩 ' + num(k.wallStun, 1) + ' 秒']);
      out.push(['盾朝前', '衝撞途中正面擋得住投射物和近戰普攻；自己被暈眩、抓住會停下來']);
    } else if (k.kind === 'dragonroar') {
      out.push(['龍吼', '站定 ' + num(k.windup, 1) + ' 秒後，前方 ' + num(k.arc) + '°、' + num(k.range) + ' px（牆擋得住）；扇形地上看得到，方向按下去就定了']);
      out.push(['掀起', num(k.lift, 1) + ' 秒不能移動、不能出手，這段時間打得到他；落地受 ' + num(k.damage) + ' 傷害']);
      out.push(['打不斷', '施放中不會被擊退、暈眩、抓住、沉默']);
      out.push(['掀不起來的', '不會被暈眩、擊退的人（勇士歌利亞、類龍種、車輛…）直接受 ' + num(k.damage) + ' 傷害']);
    } else if (k.kind === 'rage') {
      out.push(['移速', num(k.speed) + ' px/秒（一般角色的 ' + pct(k.speed / 80) + '），不看自己和裝備的移速；被緩速、舉盾、揮鐧照算']);
      out.push(['防禦', '受到的傷害 −' + pct(1 - k.taken) + '（先壓到上限再減）']);
      out.push(['攻擊', '每次攻擊 +' + num(k.damageAdd) + ' 傷害、攻速 +' + pct(k.attackSpeed - 1) + '、擊退和暈眩時間 ×' + num(k.force, 1) + '；鐧命中附加 ' + num(k.hitStun, 1) + ' 秒暈眩']);
    } else if (k.kind === 'decon') {                              // ---- V0.66（月面騎士）----
      out.push(['消耗', num(k.cost) + ' ' + (c && c.luster ? c.luster.name : '光澤') + '；不夠或混濁時放不出來，不進冷卻']);
      out.push(['範圍', '準心方向的扇形：' + num(k.range) + ' px、' + num(k.arc) + '°，牆擋得住']);
      out.push(['命中', '致盲 ' + num(k.blind) + ' 秒、沉默 ' + num(k.mute) + ' 秒（不能放技能，和震懾一樣）、恐慌 ' + num(k.panic) + ' 秒，沒有傷害']);
      if (k.panic > 0) out.push(['恐慌', '移速 −' + pct(k.panicSlow) + '、每次受到的傷害 +' + num(k.panicTaken) + '、每次造成的傷害 −' + num(k.panicDealt) + '（最低剩 1）；和聖誕魔人的「驚惶」是同一種，不會疊加，月長石、正子腦免疫，清得掉']);
      out.push(['打斷', '正在蓄力、吟唱、引導或持續施放的法術立刻中斷；已經射出去、已經放在地上的不受影響']);
      out.push(['沒有用', 'Boss、完全免疫負面狀態的角色；「誓約」和荒魂施放中只會被致盲']);
    } else if (k.kind === 'escalate') {
      out.push(['躍起', '躍向準心的位置，最遠 ' + num(k.range) + ' px（落點在牆裡就落在牆前面），騰空 ' + num(k.leapTime, 2) + ' 秒；騰空中打不到、抓不到。手機：拖曳決定落點，沒拖就跳到最近的敵人身上']);
      out.push(['鎖定', '落地後鎖定 ' + num(k.lock) + ' px 內、看得到的最近一名敵人']);
      out.push(['連擊', num(k.total, 2) + ' 秒內打 ' + k.hits.length + ' 下：兩刀、肘擊、膝撞、反手一刀、迴旋踢——前 ' + (k.hits.length - 1) + ' 下各 ' + num(k.damage) + '、最後一下 ' + num(k.lastDamage) + '（一共 ' + num(k.damage * (k.hits.length - 1) + k.lastDamage) + '）並踹飛；節奏越打越快，前 ' + (k.hits.length - 1) + ' 下各有 ' + num(k.stagger, 2) + ' 秒硬直']);
      out.push(['連擊中', '貼著對方、方向鎖在他身上，不能自己走、不能舉盾；只有騰空時無敵']);
      out.push(['中斷', '自己被暈眩、抓住；對方倒下或離開 ' + num(k.reach) + ' px']);
      out.push(['落點沒有人', '只當位移，冷卻改成 ' + num(k.emptyCooldown) + ' 秒']);
    } else if (k.kind === 'transfix') {
      out.push(['瞄準', '按住：抽出長槍展開（' + num(k.draw, 2) + ' 秒，這之前放開會等展開完才擲出）、舉槍瞄準，沒有時間限制；移速 ×' + num(k.holdMoveMult, 2) + '，不能攻擊、不能舉盾；視野放大 ×' + num(k.viewZoom, 1) + '，看得到整條路徑上的人']);
      out.push(['擲出', '放開：射程 ' + num(k.range) + ' px、寬 ' + num(k.width * 2) + ' px，穿過所有牆和掩體，貫穿路徑上所有敵人；飛行速度 ' + num(k.speed) + ' px/秒']);
      out.push(['傷害', '每人 ' + num(k.damage) + ' 真實傷害：無視護甲、盾牌、護盾和減傷；Boss 照一次的傷害上限。分層的地圖只打得到同一層']);
      out.push(['取消', '右鍵：不擲，冷卻 ' + num(k.cancelCooldown) + ' 秒。手機：把手指拖到「✕ 取消」上放開，或點「收槍」']);
      out.push(['被打斷', '暈眩、沉默（震懾）、混亂、抓住：放下長槍，冷卻 ' + num(k.breakCooldown) + ' 秒']);
      out.push(['對手', '看不到瞄準線，看得到舉槍的姿勢和槍尖的月光；被瞄準線掃到的人聽得到一聲低鳴（隔著牆也聽得到，同一個人 ' + num(k.hum, 1) + ' 秒一次）']);
    } else if (k.kind === 'thrust') {                             // ---- V0.62（快樂玫瑰）----
      out.push(['範圍', '朝準心直刺 ' + num(k.range) + ' px，只打路徑上第一個人；牆和掩體擋得住']);
      out.push(['命中', num(k.damage) + ' 傷害，定身 ' + num(k.root, 1) + ' 秒（走不動，照樣能轉身、攻擊），附上 ' + k.stacks + ' 層快感；對方身上已經有快感：改成 ' + k.stacksMore + ' 層']);
    } else if (k.kind === 'giggle') {
      out.push(['範圍', '以自己為中心、半徑 ' + num(k.radius) + ' px，穿牆']);
      out.push(['命中', num(k.damage) + ' 傷害，緩速 ' + pct(k.slow) + ' ' + num(k.slowTime) + ' 秒，附上 ' + k.stacks + ' 層快感']);
      out.push(['自己', '移速 +' + pct(k.speed) + '，' + num(k.speedTime) + ' 秒']);
    } else if (k.kind === 'pop') {
      out.push(['目標', '準心指著的敵人：' + num(k.range) + ' px 內、快感滿 ' + (c.thrill ? c.thrill.need : 3) + ' 層（不用看得到他）。沒有對象放不出來，不進冷卻']);
      out.push(['蓄力', num(k.charge, 1) + ' 秒，可以用 ' + pct(k.chargeMoveMult) + ' 的速度走，不能攻擊、不能放別的技能；他的頭越脹越大，所有人都看得到']);
      out.push(['結果', '直接擊殺；有保命被動的人照常生效（不墜王座、熱身完畢、金線、保存神域的宣告、震怒之日）。Boss 改成一次的傷害上限；站在指揮台上的人壞掉的是台子']);
      out.push(['中斷', '自己被暈眩、抓住、擊殺；他的快感被清掉或掉到滿層以下；他離開 ' + num(k.leash) + ' px。中斷後冷卻改成 ' + num(k.failCooldown) + ' 秒。混亂、震懾不會中斷']);
    } else if (k.kind === 'climax') {
      out.push(['範圍', '以自己為中心、半徑 ' + num(k.radius) + ' px，穿牆：所有快感滿 ' + (c.thrill ? c.thrill.need : 3) + ' 層的敵人']);
      out.push(['命中', num(k.damage) + ' 傷害（不看盾牌），清空他的快感，「' + (c.thrill ? c.thrill.dazeName : '') + '」；引爆不會再疊快感，也不回血']);
      out.push(['放不出來', '範圍內沒有滿層的人：不進冷卻']);
    } else if (k.kind === 'condole') {                            // ---- V0.51（女妖）----
      out.push(['落點', '準心的位置，最遠 ' + num(k.range) + ' px；' + num(k.delay, 2) + ' 秒後炸開，半徑 ' + num(k.radius) + ' px（六層淚水起 +20%），圓心看得到的人才算']);
      out.push(['命中', num(k.damage) + ' 傷害，附上 ' + k.stacks + ' 層死蝶']);
      out.push(['亡者', '範圍裡 ' + num(k.graveTime) + ' 秒內有人死過（不分敵我、不管幾個）：傷害 +' + num(k.graveDamage) + '，死蝶多 ' + k.graveStacks + ' 層。地上的小白花只有自己看得到']);
    } else if (k.kind === 'lament') {
      out.push(['範圍', '身前 ' + num(k.range) + ' px、' + num(k.arc) + '°（六層淚水起距離 +20%），牆擋得住']);
      out.push(['命中', num(k.damage) + ' 傷害，附上 ' + k.stacks + ' 層生蝶，緩速 ' + pct(k.slow) + ' ' + num(k.slowTime) + ' 秒']);
      out.push(['彌留者', '打完之後生命低於 ' + pct(k.low) + '：改成附上 ' + k.lowStacks + ' 層，' + num(k.noHeal) + ' 秒內不管什麼方法都無法回復生命']);
    } else if (k.kind === 'keening') {
      out.push(['吟唱', num(k.charge) + ' 秒，可以用一半速度走，不能攻擊；被暈眩、抓住、混亂、震懾會中斷，按右鍵取消（' + num(k.cancelCooldown) + ' 秒後才能再放）']);
      out.push(['哭聲', '半徑 ' + num(k.radius) + ' px（六層淚水起 +20%），穿牆，' + num(k.damage) + ' 傷害']);
      out.push(['引爆', '範圍內所有蝴蝶馬上引爆：每層死蝶 +' + num(k.perDeath) + ' 傷害（各算一次引爆，也會傳播），每層生蝶混亂 ' + num(k.perLife, 1) + ' 秒']);
      if (k.endless) out.push(['十層淚水：' + k.endless.name, '冷卻 ' + num(k.endless.cooldown) + ' 秒（從開始哭算）。' + num(k.endless.duration) + ' 秒內每 ' + num(k.endless.every) + ' 秒一聲，' + num(k.endless.damage) + ' 傷害、生蝶死蝶各 ' + k.endless.stacks + ' 層，最後一聲全部引爆；用一半速度走，被暈眩或抓住會中斷']);
    } else if (k.kind === 'resound') {                            // ---- V0.53（女妖的第二組）：範圍已經是十層淚水的數字 ----
      out.push(['發動', '沒有前搖，按下立刻生效；半徑 ' + num(k.radius) + ' px，穿牆']);
      out.push(['命中', '強制混亂 ' + num(k.confuse, 1) + ' 秒、暈眩 ' + num(k.stun, 1) + ' 秒，不看減半類的抗性；沒有傷害']);
      out.push(['免疫', 'Boss、神父；完全免疫控制的狀態也照舊']);
    } else if (k.kind === 'rewrite') {
      out.push([CH.truths[0], '自己隨機一個冷卻中的技能歸零，包括這一招（三分之一）']);
      out.push([CH.truths[1], num(k.absent) + ' 秒內無法被攻擊，也不受控制；照常攻擊和放技能（三分之一）']);
      out.push([CH.truths[2], '半徑 ' + num(k.radius) + ' px 內的友方（包括自己）各得到 ' + k.boonMin + ' ～ ' + k.boonMax + ' 種，' + num(k.boonTime) + ' 秒（三分之一）']);
      out.push(['正面效果', '移速 +' + pct(k.move) + '、攻速 +' + pct(k.haste) + '、傷害 +' + pct(k.dealt) + '、受到的傷害 −' + pct(k.taken) + '、每秒回復 ' + num(k.regen) + '、立刻清除負面狀態']);
    } else if (k.kind === 'stillsong') {
      out.push(['吟唱', num(k.charge, 1) + ' 秒，範圍內的人什麼都聽不到；被控制會中斷，按右鍵取消（' + num(k.cancelCooldown) + ' 秒後才能再放）']);
      out.push(['噪音', '半徑 ' + num(k.radius) + ' px，穿牆，最大生命 ' + pct(k.percent) + ' 的固定傷害；對 Boss 最多 ' + num(k.bossMax)]);
      out.push(['耳鳴', num(k.ring) + ' 秒：其他聲音變模糊，聽不清腳步聲。設定裡的「減少刺耳音效」可以把噪音換成低沉的悶響']);
    } else if (k.kind === 'adagio') {
      out.push(['演奏', num(k.duration) + ' 秒，要站在升好的指揮台上；效果覆蓋全圖']);
      out.push(['我方', '受到的傷害有 ' + pct(k.refund) + ' 轉成治療：扣掉的生命馬上還一部分（護甲擋掉的不算；打死的那一下不會還）；指揮台受的傷害一樣還給台子']);
      out.push(['敵方', '移速 −' + pct(k.slow) + (k.lag > 0 ? '、攻速 −' + pct(k.lag) : '')]);
      out.push(['情報', '我方看得到全場所有人的生命']);
    } else if (k.kind === 'moderato') {
      out.push(['演奏', num(k.duration) + ' 秒，重拍跟著錄音走，大約一秒一次、真人演奏會浮動（腳下的圈收到最小、畫面邊緣最亮的那一刻）']);
      out.push(['我方', '移速 +' + pct(k.move) + '、攻速 +' + pct(k.haste) + '、不受緩速，造成傷害的 ' + pct(k.leech) + ' 轉成自己的治療']);
      out.push(['對拍子', '攻擊在拍子前後 ' + num(k.window, 2) + ' 秒內命中：暴擊率 +' + pct(k.crit) + '；本來就不會暴擊的（技能、爆炸、流血、歌利亞的大劍）不算']);
      if (k.jam) out.push(['敵方', '小地圖失效，腳步聲的方向變得不準']);
      out.push(['情報', '每 ' + num(k.ping) + ' 秒顯示一次全部敵人的位置，並看得到誰的大招已經好了（有 R 的看 R，其他看 C 或冷卻最長的那一招）']);
    } else if (k.kind === 'presto') {
      out.push(['演奏', num(k.duration) + ' 秒']);
      out.push(['我方「狂亂」', '不會被暈眩、硬直、擊退、擊飛、抓走，緩速、恐懼、混亂、魅惑、流血、燃燒這些負面狀態也都不會中（和站在指揮台上一樣）；傷害照樣會受']);
      if (k.delay > 0 || k.drag > 0) out.push(['敵方', '放技能前多 ' + num(k.delay) + ' 秒前搖，冷卻恢復變慢 ' + pct(k.drag)]);
      out.push(['情報', '生命低於 ' + pct(k.low) + ' 的敵人，全隊都看得到']);
    } else if (k.kind === 'dacapo') {
      out.push(['條件', '急板開始 ' + num(c && c.aux ? c.aux.minPlay : 15) + ' 秒之後，要在指揮台上；舉棒 ' + num(k.cast) + ' 秒，被打碎就中斷（不進冷卻）']);
      out.push(['隊友', '回到 ' + num(k.back) + ' 秒前的位置和生命；這段時間裡重生過的人回到重生的那一刻']);
      out.push(['倒下的隊友', num(k.back) + ' 秒內倒下的復活，生命 ' + pct(k.revive) + '；被永久刪除的人救不回來']);
      out.push(['之後', '指揮台留著；Q、E、C 全部重新開放，並開放一次返始詠嘆調']);
      out.push(['沒有隊友的模式', '自己的生命和指揮台，各補回 ' + num(k.back) + ' 秒內失去的一半']);
    } else if (k.kind === 'judgment') {                           // ---- V0.36（神父）----
      out.push(['範圍', '準心指的地方（最遠 ' + num(k.range) + ' px）、半徑 ' + num(k.radius) + ' px；牆和掩體擋不住']);
      out.push(['落釘', num(k.warn) + ' 秒預兆後，' + num(k.nails) + ' 根釘每隔 ' + num(k.gap, 2) + ' 秒落下一根；範圍裡的每個人每一根都受 ' + num(k.damage) + ' 傷害、附加 ' + num(k.add) + ' 根釘']);
    } else if (k.kind === 'torment') {
      out.push(['目標', '準心附近、' + num(k.range) + ' px 內一名身上有釘（或正被 Close）的敵人；沒指到不進冷卻']);
      out.push(['敲釘', '把他固定在半空 ' + num(k.hold) + ' 秒，身上的釘子一根一根敲進去，每根 ' + num(k.damage) + ' 傷害；釘子用掉，正被 Close 的人算 ' + num(k.closedAs) + ' 根']);
      out.push(['固定不了的', 'Boss、第 2 級以上的溫迪戈：只受傷害']);
      out.push(['限制', '期間可以移動，不能攻擊、不能放其他技能']);
    } else if (k.kind === 'erase') {
      out.push(['目標', '準心附近、' + num(k.range) + ' px 內一名敵人；沒指到不進冷卻。按 C 或真的按 Shift+Delete']);
      out.push(['永久刪除', num(k.time) + ' 秒跑滿就直接死亡：不留屍體，不觸發免死、復活和保命類效果']);
      out.push(['中斷', '距離超過 ' + num(k.leash) + ' px，或這 ' + num(k.time) + ' 秒內自己受到 ' + num(k.breakDamage) + ' 傷害：刪除失敗，冷卻改成 ' + num(k.failCooldown) + ' 秒']);
      out.push(['限制', '期間可以移動，不能攻擊、不能放其他技能']);
      out.push(['對 Boss', '改成 ' + num(k.bossDamage) + ' 傷害']);
    } else if (k.kind === 'covenant') {
      out.push(['射程', num(k.range) + ' px，被牆擋下；沒連到人冷卻縮短成 ' + num(k.miss) + ' 秒']);
      out.push(['盟約', num(k.duration) + ' 秒：互相打不到，她的技能和加護都對他有效；相距太遠時加護暫停，盟約不會斷']);
      out.push(['剪斷', num(k.cutAfter) + ' 秒後對方可以按 F 剪斷；最後 ' + num(k.warn) + ' 秒線會轉紅，雙方都看得到倒數']);
      out.push(['再結盟', '同一個人 ' + num(k.lock) + ' 秒內不能再結盟']);
    } else if (k.kind === 'sanzen') {
      out.push(['範圍', '自己身邊半徑 ' + num(k.radius) + ' px，不看牆；自己不能移動' + (k.invuln ? '，從施放到最後一刀都無敵' : '')]);
      out.push(['展開', num(k.warn, 2) + ' 秒：神龕與鳥居，這時還跑得掉']);
      out.push(['絲線', '束縛範圍內所有敵人直到最後一刀：不能移動，也不能攻擊、丟東西、放技能（巫女的神樂、隊友的清淨事祓解得掉）']);
      out.push(['蓄力', num(k.charge) + ' 秒']);
      out.push(['三斬', num(k.slash1) + ' → ' + num(k.slash2) + '（跪倒 ' + num(k.kneel, 2) + ' 秒）→ ' + num(k.slash3) + '，每一斬隔 ' + num(k.pause) + ' 秒']);
      out.push(['束縛不了的', '第 2 級以上的溫迪戈、Boss：改為移速 −' + num(k.heavySlow * 100) + '%']);
      if (!k.invuln) out.push(['會中止', '自己死亡']);
      out.push(['神明回應', '最後一刀 ' + num(k.ansSlash3)]);
    } else if (k.kind === 'chimney') {                            // ---- V0.21（聖誕魔人）----
      out.push(['位置', '自己腳邊；不擋路，也不擋子彈']);
      out.push(['最多', num(k.max) + ' 座，再放就換掉最舊的那一座；自己死了也留著']);
      out.push(['可以拆', num(k.hp) + ' 生命：子彈、近戰、爆炸都打得到，敵人看得到它']);
      if (c && c.aux && c.aux.kind === 'flue') out.push(['用途', '按 V 鑽到任何一座；聖誕驚魂夜的時候會伸出長爪']);
    } else if (k.kind === 'maw') {
      out.push(['放下', '自己腳邊，' + num(k.arm, 2) + ' 秒後生效；最多 ' + num(k.max) + ' 個，再放就換掉最舊的']);
      out.push(['觸發', '敵人踏進半徑 ' + num(k.radius) + ' px（中間沒有牆）']);
      out.push(['吞下去', num(k.duration, 2) + ' 秒內咬 ' + num(k.bites) + ' 口，共 ' + num(k.damage) + ' 傷害（不受驚惶、玩具劍影響）；期間不能行動，外面的人也打不到他；最後吐出來']);
      out.push(['救人', '隊友打盒子 ' + num(k.hp) + ' 傷害就提早吐出來']);
      out.push(['Boss', '太大了吞不下去：直接受到 ' + num(k.damage) + ' 傷害']);
      out.push(['看得出來嗎', '和地上的禮物一模一樣；只有自己和隊友看得到一圈範圍']);
    } else if (k.kind === 'yulenight') {
      out.push(['持續', num(k.duration) + ' 秒；自己死亡就提早結束']);
      out.push(['敵人', '視野縮小到 ' + num(k.sight) + ' px（更遠的人看不到），不論距離全部驚惶']);
      out.push(['自己', '移速 +' + num(k.speed * 100) + '%，鑽煙囪沒有冷卻']);
      out.push(['煙囪的長爪', '每 ' + num(k.clawEvery, 2) + ' 秒抓一次半徑 ' + num(k.clawRadius) + ' px 內的敵人（牆擋得住）：' + num(k.clawDamage) + ' 傷害、拖近最多 ' + num(k.clawPull) + ' px']);
    } else if (k.kind === 'flue') {
      out.push(['怎麼選', '按 V 叫出選單，點小地圖、點按鈕或按 1、2、3；再按一次 V 或 Esc 關掉']);
      out.push(['途中', num(k.travel, 2) + ' 秒化成黑煙，打不到；要去的那一座會先冒煙']);
      out.push(['鑽出來', '半徑 ' + num(k.radius) + ' px 一圈煤灰，裡面的敵人馬上驚惶（沒有傷害）']);
    } else if (k.kind === 'mimic') {                              // ---- V0.17（皮行者）----
      out.push(['位置', '準心的位置，最遠 ' + num(k.range) + ' px（隔著牆也可以；指在牆裡就退到最近站得下人的地方）']);
      out.push(['腳步聲', '從那裡走 ' + num(k.steps, 2) + ' 秒，和真的人走路一模一樣']);
      out.push(['槍聲', '停下 ' + num(k.gap, 2) + ' 秒後開 ' + k.shots + ' 槍（射得很快的槍多幾聲）：先用身上那張皮的槍，沒有就用場上別人帶著的']);
      out.push(['電腦對手', num(k.lure) + ' px 內沒在打架的電腦會過去看']);
      out.push(['偽裝中', '可以用，不會露餡；別人看不出是誰放的']);
    } else if (k.kind === 'shed') {
      out.push(['需要', '身上有皮（穿著或收著都可以），撕掉就沒了；沒有皮不發動、不進冷卻']);
      out.push(['恐懼', '半徑 ' + num(k.radius) + ' px 內的敵人 ' + num(k.fear, 2) + ' 秒不能操作、拔腿往反方向逃（隔著牆也算）；Boss、無敵中的人不受影響，「不屈」時間減半']);
      out.push(['回復', num(k.heal) + ' 生命']);
    } else if (k.kind === 'guise') {
      out.push(['穿上', '要 ' + num(k.don, 2) + ' 秒（走得慢、不能攻擊；受傷或被控制會中斷，皮還在）']);
      out.push(['變成他', '外觀、名字、手上的武器、走路的速度、血條的長度都照皮的主人；排行榜和擊殺訊息照舊寫真的名字']);
      out.push(['最多', num(k.duration) + ' 秒。再按一次 X 自己脫下，剩下的秒數留著，' + num(k.cooldown, 2) + ' 秒後可以再穿']);
      out.push(['露餡', '攻擊、丟投擲物、四足奔行、受傷、被暈眩或抓住：馬上變回原樣，皮也沒了']);
      out.push(['破綻', '走路沒有腳步聲']);
      out.push(['騙不騙得過', '喪屍、Boss 的小怪、召喚物會被騙；電腦對手會被騙到看穿為止；Boss 本人認得出來']);
    } else if (k.kind === 'mount') {                              // 騎乘（V0.11 奔馳吧）
      out.push(['持續', '最多 ' + num(k.duration) + ' 秒；再按一次 X 提前下馬。冷卻從下馬的那一刻開始算']);
      out.push(['移動速度', '×' + num(k.moveMult, 2) + '（照樣可以衝刺）']);
      out.push(['騎乘中', '不能普攻；可以直接放騎馬衝撞的技能（放完還在馬上），放其他技能會先下馬；投擲物照丟']);
      out.push(['撞擊', '走動中碰到敵人：' + num(k.ramDamage) + ' 傷害、往旁邊推開，並破防（' + num(k.guardBreak, 2) + ' 秒內不能舉盾）' + (c && c.rider ? '；無視護甲和盾牌' : '') + '。同一個人 ' + num(k.ramEvery, 2) + ' 秒內只算一次']);
      out.push(['撞不動的目標', '第 2 級以上的溫迪戈、Boss：照樣受到傷害和破防，但推不動，自己被彈開、頓住 ' + num(k.recoil, 2) + ' 秒']);
      out.push(['摔下馬', '被暈眩、被抓住、被釘住就下馬（冷卻開始算）；被震懾、混亂時騎不上去']);
    } else if (k.kind === 'intimidate') {                         // 恐嚇（V0.9.2）
      out.push(['範圍', '自己身邊半徑 ' + num(k.radius) + ' px' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['震懾', num(k.duration) + ' 秒內不能使用技能（Q / E / C、V、R、飛行都不行；蓄力、瞄準中的技能被打斷）']);
      out.push(['不影響', '普通攻擊、投擲物；無敵中、滯空中的人不會被震懾。不造成傷害']);
    } else if (k.kind === 'assault') {                            // 暗黑強襲（V0.9.2）
      out.push(['目標', '準心附近 ' + num(k.pick) + ' px 內離準心最近的敵人；要在自己 ' + num(k.range) + ' px 內' + (k.walls ? '、中間沒有牆' : '')]);
      out.push(['連擊', '閃到目標身後，' + num(k.total, 2) + ' 秒內打 ' + k.hits + ' 下：前 ' + (k.hits - 1) + ' 下各 ' + num(k.damage) + '，最後一腳 ' + num(k.finishDamage) + '（一共 ' + num(k.damage * (k.hits - 1) + k.finishDamage) + '）並把人踢飛']);
      out.push(['不會被選中', '從閃過去到最後一腳打完，子彈、近戰、技能、爆炸、抓取都打不到自己；目標這段時間被壓制住']);
      out.push(['沒有目標', '不發動、不進冷卻；無敵、剛被放開、已經被別人抓住的人不能當目標']);
    } else if (k.kind === 'verdict') {                            // 審判！（V0.9.5）
      out.push(['落點', '準心的位置，最遠 ' + num(k.range) + ' px' + (k.walls ? '（牆擋得住）' : '（可以隔著牆）') + '；半徑 ' + num(k.radius) + ' px']);
      out.push(['預警', '地上先出現金色的圈，' + num(k.warn, 2) + ' 秒後第一波才落下']);
      out.push(['釘雨', k.nails + ' 波、每 ' + num(k.interval, 2) + ' 秒一波，每波 ' + num(k.damage) + '（一共 ' + num(k.damage * k.nails) + '）；從天上落下，盾擋不住']);
      out.push(['伸手', num(k.cast, 2) + ' 秒不能動，之後人可以走、釘雨照下']);
    } else if (k.kind === 'impale') {                             // 釘啊，伸長吧（V0.9.5）
      out.push(['目標', '準心附近 ' + num(k.pick) + ' px 內離準心最近的敵人；要在自己 ' + num(k.range) + ' px 內' + (k.walls ? '、中間沒有牆' : '')]);
      out.push(['金釘', '預警 ' + num(k.warn, 2) + ' 秒' + (k.track ? '（跟著目標走）' : '（釘在發動當下的位置）') + '後刺出：' + num(k.nailDamage) + ' 傷害，釘住 ' + num(k.pin) + ' 秒（不能移動、不能放技能，可以普攻）']);
      out.push(['砸下', '接著躍起 ' + num(k.leapTime, 2) + ' 秒（這段時間打不到），落地半徑 ' + num(k.slamRadius) + ' px：圓心 ' + num(k.slamDamage) + '、邊緣 ' + num(k.slamDamageMin) + '，擊飛並暈眩 ' + num(k.slamStun, 2) + ' 秒']);
      out.push(['沒有目標', '不發動、不進冷卻；無敵中、滯空中、已經被抓住的人不能指定']);
    } else if (k.kind === 'crusade' || k.kind === 'sever') {      // 衝鋒連錘與它的強化版（V0.9.5）
      if (k.hasPin) out.push(['金釘', '先降下一排釘子（預警 ' + num(k.pinWarn, 2) + ' 秒）：前方 ' + num(k.pinRange) + ' px、' + num(k.pinArc) + '° 扇形內的敵人各 ' + num(k.pinDamage) + ' 傷害並釘住 ' + num(k.pinTime) + ' 秒']);
      out.push(['衝鋒', '舉錘 ' + num(k.windup, 2) + ' 秒後朝準心方向衝 ' + num(k.distance) + ' px（' + num(k.speed) + ' px/秒）；撞牆就停，不會穿過敵人']);
      out.push(['連錘', '每 ' + num(k.strikeEvery, 2) + ' 秒一錘（一共 ' + k.strikes + ' 錘）：身前 ' + num(k.strikeRange) + ' px、' + num(k.strikeArc) + '° 的扇形，每錘 ' + num(k.strikeDamage) + '（最多 ' + num(k.strikeDamage * k.strikes) + '）並往前推']);
      if (k.hasLeap) out.push(['最後一擊', '躍起 ' + num(k.leapTime, 2) + ' 秒（這段時間打不到），落地半徑 ' + num(k.slamRadius) + ' px：圓心 ' + num(k.slamDamage) + '、邊緣 ' + num(k.slamDamageMin) + '，擊飛並暈眩 ' + num(k.slamStun, 2) + ' 秒']);
      if (k.oathGain > 0 && c && c.oath) out.push([c.oath.stack, '每釋放一次 +' + k.oathGain + ' 層']);
      out.push(['施放中', '不能自己移動、不會被擊退；被暈眩就中斷']);
    } else if (k.kind === 'revelation') {                         // 啟示（V0.10.1）
      out.push(['衝擊波', '舉錘 ' + num(k.cast, 2) + ' 秒（先顯示金色預警）後敲擊地面，一圈衝擊波擴散到 ' + num(k.radius) + ' px' + (k.walls ? '（牆擋得住）' : '（穿牆）') + '；' + num(k.damage) + ' 傷害']);
      out.push(['緩速', '掃到的敵人移動速度 −' + num(k.slow * 100) + '%，' + num(k.slowTime) + ' 秒']);
      if (k.mark && c && c.oath) out.push(['釘的標記', '掃到的敵人被刻上標記 ' + num(c.oath.markTime) + ' 秒：釘子追擊優先飛向他，傷害 +' + num(c.oath.markBonus * 100) + '%']);
    } else if (k.kind === 'vow') {                                // 誓約（V0.10.1）
      out.push(['消耗', (c && c.oath ? c.oath.stack + ' ' : '') + k.cost + ' 層（不夠就不能用、不進冷卻）']);
      out.push(['效果', num(k.duration) + ' 秒內受到的傷害 −' + num((1 - k.taken) * 100) + '%（固定傷害不減）；從按下去的那一刻就生效']);
      out.push(['不會被打斷', '不會被擊退、暈眩、打出硬直，金釘釘不住，混亂和震懾也照樣放得出技能；抓取類的招式照樣抓得走']);
      out.push(['回復', '釘子追擊每命中一根回復 ' + num(k.heal) + ' 生命']);
    } else if (k.kind === 'proclaim') {                           // 保存神域的宣告（V0.10.1）
      out.push(['神域', '插錘 ' + num(k.cast, 2) + ' 秒（先顯示金色預警）後展開，半徑 ' + num(k.radius) + ' px、留 ' + num(k.duration) + ' 秒；位置固定，人可以走開']);
      if (k.stacks > 0 && c && c.domain) out.push([c.domain.stack, '自己站在神域裡視為 ' + k.stacks + ' 層（走出去就變回原本的層數；生命上限跟著變，但不會因此補血）']);
      out.push(['敵人', '在裡面移動速度 −' + num(k.slow * 100) + '%']);
      out.push(['金釘', '每 ' + num(k.nailEvery, 2) + ' 秒一波：對準裡面每個敵人當下的位置（最多 ' + k.nailMax + ' 個）、另外隨機落 ' + k.nailExtra + ' 根；預警 ' + num(k.nailWarn, 2) + ' 秒，每根半徑 ' + num(k.nailRadius) + ' px、' + num(k.nailDamage) + ' 傷害，盾擋不住']);
      out.push(['引爆', (k.burstWarn > 0 ? '結束前 ' + num(k.burstWarn, 2) + ' 秒整片神域亮出金色預警；' : '') + '結束時神域裡的敵人各受 ' + num(k.burstDamage) + '；身上有釘的標記的敵人（不管在哪裡）再受 ' + num(k.markDamage) + '，標記消失']);
      out.push(['其他', '同時只有一片（再放一次，舊的先引爆）；自己死了神域就消失、不引爆']);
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
      out.push(['飛行', '最遠 ' + num(k.range) + ' px，穿透敵人（離戟尖 ' + num(k.hitRadius) + ' px 內），牆擋得住；準心推到畫面邊緣 = 最遠']); out.push(['貫穿傷害', '每人 ' + num(k.damage)]);
      out.push(['落地衝擊', '半徑 ' + num(k.blastRadius) + ' px，' + num(k.blastDamage) + ' 傷害' + (k.blastStun ? '，暈眩 ' + num(k.blastStun, 2) + ' 秒' : '')]);
      if (k.frostTime > 0) out.push(['寒氣', '半徑 ' + num(k.frostRadius) + ' px，留 ' + num(k.frostTime) + ' 秒，敵人移速 −' + num(k.frostSlow * 100) + '%']);
      var hm = c && c.hunger ? c.hunger.mods[c.hunger.mods.length - 1] : null; if (hm && hm.hurlFinal) out.push(['「' + c.hunger.name + '」第 ' + hm.level + ' 級', '直接命中 ' + num(hm.hurlFinal) + '（不再加其他等級的傷害），衝擊和寒氣的半徑 ' + num(hm.hurlRadius) + ' px，特效變成黑紅色']);      // V0.61
      out.push(['飛回', '落地 ' + num(k.stay) + ' 秒後自動飛回，途中每人 ' + num(k.returnDamage) + ' 傷害']);
      out.push(['長戟不在手上時', '不能用長戟攻擊，可以舉盾（超速進擊的盾擊照樣能用）']);
    } else if (k.kind === 'empower') {
      var ew = weaponById(k.weapon);
      out.push(['持續', num(k.duration) + ' 秒']);
      out.push(['強化', (ew ? ew.name : '武器') + '每次命中傷害 +' + num(k.damageAdd) + '，距離 +' + num(k.rangeAdd) + ' px，角度 +' + num(k.arcAdd) + '°']);
      if (k.bleedDps > 0) out.push(['流血', '每秒 ' + num(k.bleedDps) + ' 生命，' + num(k.bleedTime) + ' 秒（再打中刷新時間，不疊加；無視護甲）']);
      if (k.feastBonus > 0) out.push(['血宴', '每次命中多 ' + num(k.feastBonus) + ' 層']);
    } else if (k.kind === 'transfuse') {
      out.push(['消耗', '目前層數的 ' + num(k.costFrac * 100) + '%（至少 ' + num(k.minCost) + ' 層；不到 ' + num(k.minCost) + ' 層不能用）']);
      out.push(['回復', num(k.heal) + ' + 每層 ' + num(k.healPer, 2) + ' 生命']);
      out.push(['飢餓', '重新計時「沒造成傷害」，清除減益']);
    } else if (k.kind === 'frenzy') {
      out.push(['持續', num(k.duration) + ' 秒']);
      out.push(['射速', '×' + num(k.fireRate, 2)]);
      out.push(['血宴', '獲得的層數 ×' + num(k.feastMult, 2)]);
      var fd = c && c.passive && c.passive.debuffs ? c.passive.debuffs[(k.after || 1) - 1] : null;
      out.push(['結束後', '立刻進入' + (fd ? '「' + fd.name + '」' : '第 ' + num(k.after) + ' 項減益') + '（再造成傷害就清除）']);
    } else if (k.kind === 'diffuse') {                      // 血液擴散（V0.8.1，吸血鬼的夜宴 E）
      out.push(['血團', '朝準心方向飛，最遠 ' + num(k.range) + ' px（' + num(k.speed) + ' px/秒）；撞到敵人、牆或飛到最遠時炸開']);
      out.push(['炸開', '半徑 ' + num(k.radius) + ' px，每人 ' + num(k.damage) + ' 傷害' + (k.walls ? '（牆擋得住）' : '')]);
      if (k.bleedDps > 0) out.push(['流血', '每秒 ' + num(k.bleedDps) + ' 生命，' + num(k.bleedTime) + ' 秒（無視護甲；再中只重新計時，不疊加）']);
      out.push(['血霧', '殘留 ' + num(k.mistTime) + ' 秒、半徑 ' + num(k.mistRadius) + ' px：每秒 ' + num(k.mistDps) + ' 生命，移速 −' + num(k.mistSlow * 100) + '%']);
      out.push(['血宴', '造成的傷害照樣累積']);
    } else if (k.kind === 'opening') {                      // 開幕（V0.8.1，吸血鬼的終結技 R）
      var otr = c && c.passive && k.tier >= 0 ? c.passive.buffs[k.tier] : null, ototal = k.slashDamage * k.slashes + k.finishDamage;
      if (otr) out.push(['解鎖', '「' + otr.name + '」（' + otr.at + ' 層）之後，保留到死亡']);
      out.push(['強化', num(k.buffTime) + ' 秒：造成的傷害 ×' + num(k.dealt, 2) + '、受到的傷害 ×' + num(k.taken, 2) + '、移速 ×' + num(k.moveMult, 2)]);
      out.push(['目標', '準心方向的一名敵人：離自己 ' + num(k.range) + ' px 內、離瞄準線 ' + num(k.pick) + ' px 內，中間不能隔著牆']);
      out.push(['處決', '閃到面前壓制在地：' + k.slashes + ' 刀各 ' + num(k.slashDamage) + '，' + num(k.finishAt, 2) + ' 秒最後一擊 ' + num(k.finishDamage) + ' + 對方已失去生命的 ' + num(k.finishMissing * 100) + '%（基本共 ' + num(ototal) + '，都再吃強化的倍率）']);
      out.push(['沒有目標', '不發動、不進冷卻']);
    } else if (k.kind === 'gnaw') {                         // 主動的食人巫術（V0.7.2，溫迪戈）
      var hg = c && c.hunger, gt = hg && k.level ? hg.tiers[k.level - 1] : null;
      if (gt) out.push(['解鎖', '「' + hg.name + '」第 ' + k.level + ' 級（同一條命吃掉 ' + gt.at + ' 人）']);
      out.push(['抓取', '身前 ' + num(k.range) + ' px（' + num(k.arc) + '°）' + (k.nearAim ? '，好幾個人就抓離準心最近的' : '') + '，正面舉盾擋得住']);
      out.push(['傷害', '對方生命上限的 ' + num(k.hpFrac * 100) + '%' + (k.damageAdd ? ' ＋ ' + num(k.damageAdd) : '') + '，分 ' + k.bites + ' 口、' + num(k.duration, 2) + ' 秒咬完' + (k.pure ? '（無視護甲）' : '')]);
      out.push(['回復', '自己生命上限的 ' + num(k.heal * 100) + '%（每咬一口回一部分）']);
      out.push(['沒抓到人的冷卻', num(k.whiffCooldown) + ' 秒']);
    } else if (k.kind === 'onslaught') {                    // 超速進擊（V0.7.2，溫迪戈）
      out.push(['持續', num(k.duration) + ' 秒（結束後才開始冷卻）']);
      out.push(['盾', '自動舉起、放不下來（正面免疫普攻和子彈）']);
      out.push(['移動速度', '×' + num(k.moveMult, 2) + '（舉盾的減速不算）']);
      out.push(['盾擊', '攻擊鍵：' + num(k.bashDamage) + ' 傷害並擊退' + (k.bashStun ? '，暈眩 ' + num(k.bashStun, 2) + ' 秒' : '') + '，每 ' + num(k.bashCooldown, 2) + ' 秒一下，身前 ' + num(k.bashRange) + ' px（' + num(k.bashArc) + '°）']);
      out.push(['期間', '不能放其他技能']);
    } else if (k.kind === 'firewave') {                     // ---- V0.8（巫妖）----
      out.push(['範圍', '扇形：半徑 ' + num(k.range) + ' px、' + num(k.arc) + '°' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['火浪', num(k.damage) + ' 傷害（每人一次），' + num(k.range / k.speed, 2) + ' 秒燒到底']);
      out.push(['燃燒的地面', '再燒 ' + num(k.burnTime) + ' 秒，站在上面每秒 ' + num(k.burnDps) + ' 生命']);
    } else if (k.kind === 'whisper') {
      out.push(['範圍', '自己周圍半徑 ' + num(k.radius) + ' px，' + num(k.spread, 2) + ' 秒擴散到底' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['傷害', num(k.damage)]);
      out.push(['視野變暗', num(k.duration) + ' 秒，只看得到身邊 ' + num(k.sight) + ' px']);
      out.push(['緩速', '移速 −' + num(k.slow * 100) + '%']);
    } else if (k.kind === 'gravearms') {
      out.push(['位置', '準星的位置，最遠 ' + num(k.range) + ' px（可以放在牆的另一邊）']);
      out.push(['範圍', '法陣半徑 ' + num(k.radius) + ' px']);
      out.push(['巨手', k.hands + ' 隻，' + num(k.delay, 2) + ' 秒後開始、每 ' + num(k.interval, 2) + ' 秒一隻']);
      out.push(['每一下', num(k.damage) + ' 傷害' + (k.stun ? '、暈眩 ' + num(k.stun, 2) + ' 秒' : '') + '，半徑 ' + num(k.handRadius) + ' px']);
      out.push(['預兆', '小法陣亮起 ' + num(k.warn, 2) + ' 秒後才捶下來']);
    } else if (k.kind === 'vortex') {
      out.push(['位置', '準星的位置，最遠 ' + num(k.range) + ' px']);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['持續', num(k.duration) + ' 秒（施放後 ' + num(k.delay, 2) + ' 秒開始）']);
      out.push(['吸力', '每秒往中心吸 ' + num(k.pull) + ' px（不會被擊退的角色吸不動）']);
      out.push(['灼燒', '每秒 ' + num(k.dps) + ' 生命']);
    } else if (k.kind === 'dread') {
      out.push(['範圍', '自己周圍半徑 ' + num(k.radius) + ' px' + (k.walls ? '（牆擋得住）' : '（穿牆）')]);
      out.push(['傷害', num(k.damage)]);
      out.push(['混亂', num(k.duration) + ' 秒：受到的傷害 ×' + num(k.taken, 2) + '，無法施放技能']);
    } else if (k.kind === 'tether') {
      out.push(['位置', '準星的位置，最遠 ' + num(k.range) + ' px']);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px，最多串 ' + k.max + ' 人（離中心近的優先）']);
      out.push(['持續', num(k.duration) + ' 秒']);
      out.push(['傳遞', '其中一人受到的傷害，另外每個人受到 ' + num(k.share * 100) + '%（固定傷害，不會再往下傳）']);
      out.push(['串上的那一下', num(k.damage) + ' 傷害']);
    } else if (k.kind === 'rite') {                         // ---- V0.9.1（食腐者之王）----
      var mn = CH.has(k.minion) ? CH.get(k.minion) : null, mw = mn ? charWeapons(mn)[0] : null;
      out.push(['蓄力', num(k.charge) + ' 秒（移速 ×' + num(k.chargeMoveMult, 2) + '），蓄力中右鍵取消（冷卻 ' + num(k.cancelCooldown) + ' 秒）']);
      out.push(['祭壇', '準心的位置，最遠 ' + num(k.range) + ' px；半徑 ' + num(k.radius) + ' px，留 ' + num(k.duration) + ' 秒，不會被打壞（施放的人死了就崩塌）']);
      out.push(['召喚', '立起來先 ' + k.first + ' 隻，之後每 ' + num(k.every) + ' 秒 1 隻；同時最多 ' + k.max + ' 隻，每隻最多活 ' + num(k.life) + ' 秒']);
      if (mn) out.push([mn.name, '生命 ' + mn.stats.hp + '、移速 ' + num(mn.stats.speed) + (mw ? '、' + mw.name + ' ' + mw.damage + ' 傷害／' + num(mw.cooldown, 2) + ' 秒' : '') + '；追最近的敵人，附近沒有敵人就跟在身邊']);
    } else if (k.kind === 'blight') {
      out.push(['位置', '準心的位置，最遠 ' + num(k.range) + ' px' + (k.walls ? '' : '（穿牆）')]);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px，持續 ' + num(k.duration) + ' 秒']);
      out.push(['侵蝕', '每 ' + num(k.tick, 2) + ' 秒 ' + num(k.damage) + ' 傷害（每秒 ' + num(k.damage / k.tick) + '），每一跳疊 ' + k.stacks + ' 層凋零']);
    } else if (k.kind === 'doom') {
      out.push(['位置', '準心的位置，最遠 ' + num(k.range) + ' px；半徑 ' + num(k.radius) + ' px（穿牆）']);
      out.push(['倒數', num(k.delay) + ' 秒；倒數期間自己每打中區域內的敵人一次縮短 ' + num(k.cut, 2) + ' 秒（最少 ' + num(k.minDelay, 2) + ' 秒）']);
      out.push(['即死', '倒數結束時生命低於 ' + num(k.execute * 100) + '% 的敵人直接死亡']);
      out.push(['重創', '其餘的人受到生命上限 ' + num(k.damage * 100) + '% 的傷害' + (k.pure ? '（固定傷害，不看護甲和盾）' : '')]);
    } else if (k.kind === 'feed') {                         // ---- V0.9.4（血宴君王）----
      out.push(['目標', '身邊 ' + num(k.range) + ' px 內最近的敵人（不看準心；中間不能隔著牆）。沒有人就不發動、不進冷卻']);
      out.push(['吸血', '咬 ' + num(k.duration) + ' 秒，分 ' + k.bites + ' 口共 ' + num(k.damage) + ' 傷害；被咬的人倒在地上不能動']);
      out.push(['回復', '造成多少傷害就回復多少，超過上限的部分' + (c && c.overflow ? '變成' + c.overflow.shield : '沒有用')]);
      if (c && c.harvest) out.push(['咬完', c.harvest.stack + ' +' + k.harvest + ' 層']);
      out.push(['沒撲到', '冷卻 ' + num(k.whiffCooldown) + ' 秒']);
    } else if (k.kind === 'cocoon') {
      out.push(['目標', '準心方向 ' + num(k.range) + ' px 內、路徑上第一名敵人（牆擋得住）；被血絲拉到面前']);
      out.push(['處刑', num(k.duration) + ' 秒：自己無敵、目標不能動，兩個人都不會被別人打到；結束時目標死亡']);
      out.push(['路上沒有人', '冷卻 ' + num(k.whiffCooldown) + ' 秒']);
    } else if (k.kind === 'torrent') {
      out.push(['蓄力', num(k.charge) + ' 秒（移速 ×' + num(k.chargeMoveMult, 2) + '），地上顯示路徑；蓄力中右鍵取消（冷卻 ' + num(k.cancelCooldown) + ' 秒）']);
      out.push(['血流', '長 ' + num(k.range) + ' px、寬 ' + num(k.width) + ' px，持續 ' + num(k.duration) + ' 秒；牆會擋下來']);
      out.push(['傷害', '每秒 ' + num(k.dps) + '（每 ' + num(k.tick, 2) + ' 秒一跳），並把人每秒往外推 ' + num(k.push) + ' px']);
      out.push(['噴射時', '方向每秒最多轉 ' + num(k.turn) + '°，移速 ×' + num(k.moveMult, 2) + '，不能攻擊、不能放別的技能']);
    } else if (k.kind === 'lash') {
      out.push(['蓄力', num(k.charge) + ' 秒（移速 ×' + num(k.chargeMoveMult, 2) + '），蓄力中右鍵取消（冷卻 ' + num(k.cancelCooldown) + ' 秒）']);
      out.push(['升空', num(k.duration) + ' 秒，移速 ×' + num(k.moveMult, 2) + '；受到的傷害 ×' + num(k.taken, 2) + '，不會被擊退、暈眩、抓取']);
      out.push(['長鞭', '每 ' + num(k.interval, 2) + ' 秒 ' + k.whips + ' 條，各抽 ' + num(k.radius) + ' px 內的一名敵人（穿牆），每鞭 ' + num(k.damage)]);
    } else if (k.kind === 'pikes') {
      out.push(['蓄力', num(k.charge) + ' 秒（移速 ×' + num(k.chargeMoveMult, 2) + '），蓄力中右鍵取消（冷卻 ' + num(k.cancelCooldown) + ' 秒）']);
      out.push(['升空', num(k.duration) + ' 秒，移速 ×' + num(k.moveMult, 2) + '；受到的傷害 ×' + num(k.taken, 2) + '，不會被擊退、暈眩、抓取']);
      out.push(['長槍', '每 ' + num(k.interval, 2) + ' 秒往四周射一圈 ' + k.count + ' 支（每一輪轉 ' + num(k.spin) + '°），每支 ' + num(k.damage) + '、飛 ' + num(k.range) + ' px、貫穿敵人，牆擋得住']);
    } else if (k.kind === 'kiss') {                         // ---- V0.12（魅魔）----
      out.push(['飛吻', '朝準心方向飛，最遠 ' + num(k.range) + ' px（' + num(k.speed) + ' px/秒）' + (k.walls ? '，牆擋得住' : '，穿牆') + '；打中第一個敵人就消失']);
      out.push(['命中', num(k.damage) + ' 傷害' + (k.charm > 0 ? '，' + charmName(c) + ' ' + num(k.charm, 2) + ' 秒' : '')]);
      if (k.leech > 0) out.push(['吸取', charmName(c) + '期間他受到的傷害（誰打的都算）有 ' + num(k.leech * 100) + '% 轉成自己的生命']);
    } else if (k.kind === 'abyss') {
      out.push(['位置', '準心的位置，最遠 ' + num(k.range) + ' px（可以隔著牆）']);
      out.push(['深淵', num(k.delay, 2) + ' 秒後成形（地上先浮現一圈預警）：半徑 ' + num(k.radius) + ' px、持續 ' + num(k.duration) + ' 秒']);
      out.push(['裡面的敵人', '每秒 ' + num(k.dps) + ' 傷害（每 ' + num(k.tick, 2) + ' 秒結算一次）、移速 −' + num(k.slow * 100) + '%、每秒往中心拉 ' + num(k.pull) + ' px']);
      if (k.charm > 0) out.push([charmName(c), '在裡面累積待滿 ' + num(k.stay) + ' 秒：' + charmName(c) + ' ' + num(k.charm, 2) + ' 秒']);
    } else if (k.kind === 'haze') {
      out.push(['蓄力', num(k.charge) + ' 秒（移速 ×' + num(k.chargeMoveMult, 2) + '），蓄力中右鍵取消（冷卻 ' + num(k.cancelCooldown) + ' 秒）；冷卻從香霧散出來開始算']);
      out.push(['香霧', '半徑 ' + num(k.radius) + ' px，跟著自己移動 ' + num(k.duration) + ' 秒']);
      out.push(['慾望', '霧裡的敵人每 ' + num(k.every, 2) + ' 秒 +1 層，滿 ' + k.stacks + ' 層：' + charmName(c) + ' ' + num(k.charm, 2) + ' 秒並抽走 ' + num(k.drain) + ' 生命（固定傷害，不看護甲和盾），自己回復其中 ' + num(k.heal * 100) + '%（' + num(k.drain * k.heal) + '）']);
      out.push(['每個人', '每次施放最多觸發一次']);
    } else if (k.kind === 'pride') {
      var wrK = c ? CH.skillOfKind(c, 'wrath') : null;
      out.push(['目標', '準心附近 ' + num(k.pick) + ' px 內離準心最近的敵人；要在自己 ' + num(k.range) + ' px 內' + (k.walls ? '、中間沒有牆' : '')]);
      out.push(['俯首', num(k.damage) + ' 傷害，烙上「俯首」' + num(k.mark) + ' 秒：自己對他的傷害 +' + num(k.bonus * 100) + '%']);
      if (wrK) out.push(['搭配', '「' + wrK.name + '」會直接砸向被烙印的人']);
      out.push(['沒有目標', '不發動、不進冷卻']);
    } else if (k.kind === 'wrath') {
      out.push(['躍起', '朝準心俯衝，最遠 ' + num(k.range) + ' px；滯空 ' + num(k.leapTime, 2) + ' 秒（這段時間打不到，可以越過牆和掩體）']);
      out.push(['砸地', '落點半徑 ' + num(k.radius) + ' px：' + num(k.damage) + ' 傷害' + (k.stun > 0 ? '，擊飛 ' + num(k.stun, 2) + ' 秒' : '')]);
      if (k.lowHp > 0) out.push(['生命越低越痛', '傷害 ×（1 + ' + num(k.lowHp, 2) + ' × 已損失的生命比例），最多 +' + num(k.lowHp * 100) + '%（' + num(k.damage * (1 + k.lowHp)) + '）']);
      out.push(['有「俯首」目標', num(k.markRange) + ' px 內有自己烙印的敵人：距離延長到 ' + num(k.markRange) + ' px，直接砸在他身邊（' + num(k.landDist) + ' px）']);
    } else if (k.kind === 'envy') {
      out.push(['目標', '準心附近 ' + num(k.pick) + ' px 內離準心最近的敵人；要在自己 ' + num(k.range) + ' px 內' + (k.walls ? '、中間沒有牆' : '')]);
      out.push(['影手', num(k.damage) + ' 傷害；' + num(k.duration) + ' 秒內對方造成的傷害與移速 −' + num(k.weaken * 100) + '%，自己 +' + num(k.boost * 100) + '%']);
      if (k.mute > 0) out.push(['封鎖', '對方 ' + num(k.mute) + ' 秒內不能使用技能']);
      out.push(['搶走增益', '他身上的限時增益馬上結束；每搶到一個，自己的加成再 +' + num(k.stealBonus * 100) + '%，最多算 ' + k.stealMax + ' 個（+' + num((k.boost + k.stealBonus * k.stealMax) * 100) + '%）。角色被動累積的層數和階段不會被搶']);
      out.push(['沒有目標', '不發動、不進冷卻']);
    } else if (k.kind === 'seeker') {                       // ---- V0.16（魔彈射手）----
      out.push(['目標', '準心附近 ' + num(k.pick) + ' px 內離準心最近的敵人；不看距離和牆，瞄準飛到遠處時也能用。沒有目標就不發動、不進冷卻']);
      out.push(['凝聚', '站在原地 ' + num(k.cast, 2) + ' 秒，頭上的法陣成形（被選中的人看得到自己被鎖定）；被打斷冷卻 ' + num(k.cancelCooldown) + ' 秒']);
      out.push(['魔彈', num(k.damage) + ' 傷害；' + num(k.speed) + ' px/秒，自動追蹤最多 ' + num(k.life) + ' 秒，每秒最多轉 ' + num(k.turn) + '°；無視所有障礙物，沿路的其他敵人也會被貫穿']);
    } else if (k.kind === 'downpour') {
      out.push(['位置', '準心的位置，不看距離和牆（瞄準飛到遠處時也能用）']);
      out.push(['範圍', '半徑 ' + num(k.radius) + ' px，上空 ' + k.circles + ' 個立體法陣，地面的影子標出範圍']);
      out.push(['掃射', num(k.delay, 2) + ' 秒後開始，持續 ' + num(k.duration, 2) + ' 秒：每 ' + num(k.tick, 2) + ' 秒打一次，' + k.shares[0] + ' 傷害起、越來越痛，最後一次 ' + k.shares[k.shares.length - 1] + '；吃滿一共 ' + num(k.damage)]);
    } else if (k.kind === 'seventh') {
      out.push(['方向', '準心的方向，路徑一定穿過自己；不會傷到自己']);
      out.push(['前搖', num(k.cast, 2) + ' 秒（不能動，路徑先顯示出來）；被打斷冷卻 ' + num(k.cancelCooldown) + ' 秒']);
      out.push(['魔彈', num(k.damage) + ' 傷害；從地圖一端貫穿到另一端，無視所有障礙物，半寬 ' + num(k.hitRadius) + ' px']);
      out.push(['彈道', '留下藍黑色火焰 ' + num(k.trailTime) + ' 秒，碰到就被點著；發射時全場聽得到槍響']);
    } else if (k.kind === 'blink') {
      out.push(['距離', '最遠 ' + num(k.range) + ' px（無視牆與掩體）']);
      out.push(['落點', '準星的位置；指在牆裡就退到最近站得下人的地方']);
    }
    if (c && LURE_KINDS[k.kind]) {                          // V0.12：被動 craving 升階之後冷卻打折、被動 noble 生效之後距離與範圍變大（只有這幾種技能吃得到）
      var cvT = c.craving ? c.craving.tiers : [], cdI = -1, ci;
      for (ci = 0; ci < cvT.length; ci++) if (cvT[ci].cooldown !== 1) { cdI = ci; break; }
      if (cdI >= 0) out.push([cvT[cdI].name + '起', '冷卻 ×' + num(cvT[cdI].cooldown, 2) + '（' + num(k.cooldown * cvT[cdI].cooldown, 2) + ' 秒）']);
      if (c.noble && c.noble.skillRange !== 1) out.push(['「' + c.noble.state + '」', '生效後這一招的施放距離與範圍 ×' + num(c.noble.skillRange, 2)]);
    }
    if (c && c.sets && c.sets.shared && k.set >= 0) {       // 兩套技能組共用冷卻：寫出同一格的另一招
      var other = c.sets.list[k.set ? 0 : 1].own[k.slot];
      if (other) out.push(['共用冷卻', '和' + c.sets.list[k.set ? 0 : 1].name + '的「' + other.name + '」（放了哪一招就照那一招的秒數）']);
    }
    return out;
  }
  // 「無止境的飢餓」每一級的樣子（V0.7.2）：同一個角色畫成那一級的體型和外觀，放大 2 倍
  function hungerPreview(id, lv) {
    // 128：第 4 級的圖是 72 格，放大 2 倍，鹿角尖不會被框切掉（每一級同樣大的框，看得出變大）
    var wrap = h('div', 'lb-hunger-lv'), c = document.createElement('canvas'); c.width = c.height = 128; c.className = 'lb-char-cv';
    try { if (PA.Sprites && PA.Sprites.drawChar) PA.Sprites.drawChar(c, id, 0, 0, 2, lv, 2); } catch (e) { /* 畫不出來就留空 */ }
    return add(wrap, c, h('span', 'dim', lv ? '第 ' + lv + ' 級' : '一開始'));
  }
  // 一格主動技能的說明卡（key：按鍵字，Q / E / C）
  function charSkillCard(c, k, key) {
    var sk = h('div', 'lb-char-skill'), wk = k.kind === 'weapon';
    add(sk, add(h('div', 'lb-codex-head'), h('span', 'key', key), wk ? icon('skill', k.ref, 24) : icon('cskill', c.id + ':' + (k.uid !== undefined ? k.uid : k.slot), 24), h('b', null, k.name), k.en ? h('span', 'dim', k.en) : null));
    if (k.desc) add(sk, h('div', 'lb-desc', k.desc));
    add(sk, statLine(wk ? (SK[k.ref] ? skillStats(SK[k.ref]) : []) : charSkillStats(k, c)));
    return sk;
  }
  // 角色的外觀預覽：放大的站姿（px = canvas 邊長）
  // scale：指定放大倍率（不給就照框的大小算）
  function charPreview(id, px, pose, dir, scale) {
    var c = document.createElement('canvas'); c.width = c.height = px; c.className = 'lb-char-cv';
    var cc = PA.CHARACTERS.get(id), part = { serpent: 'SerpentStand', lindworm: 'Wyrm' }[cc.look.head]; if (part && !PA[part]) { fetchChar(cc); return c; }      // 站立圖、蠕龍的身體在他們自己那一包裡：載好了這一頁重畫
    (function draw() { try { if (PA.Sprites && PA.Sprites.drawChar && PA.Sprites.soon(PA.CHARACTERS.get(id).idx, 0, draw)) PA.Sprites.drawChar(c, id, 0, pose || 0, dir, 0, scale); } catch (e) { /* 畫不出來就留空 */ } })();      // 圖集還在背後算：好了再畫上去
    return c;
  }
  // 高清插畫（福爾圖娜，向量）：bust = 角色卡的半身像（V0.33.1）、full = 角色說明的全身像（V0.33.2）。沒有的角色回傳 null。
  // 照顯示的大小 × 螢幕的像素密度畫一次存起來，之後大廳重畫只要貼圖；w、h = 顯示幾 px（和 lobby.css 的 .lb-bust、.lb-full 一樣）
  var ART = { bust: { w: 168, h: 168, wait: [] }, full: { w: 240, h: 388, wait: [] } };
  function paintArt(A) {
    var k = Math.min(3, window.devicePixelRatio || 1), pw = Math.round(A.w * k), ph = Math.round(A.h * k);
    if (!A.cv || A.cv.width !== pw) { A.cv = document.createElement('canvas'); A.cv.width = pw; A.cv.height = ph; A.cv.getContext('2d').drawImage(A.im, 0, 0, pw, ph); }
    A.wait.splice(0).forEach(function (cv) { cv.width = pw; cv.height = ph; cv.getContext('2d').drawImage(A.cv, 0, 0); });
  }
  function artOf(c, kind) {
    if (c.look && c.look.head === 'fortuna' && !PA.FortunaBust) fetchChar(c);
    if (!c.look || c.look.head !== 'fortuna' || !PA.FortunaBust) return null;
    var A = ART[kind], cv = document.createElement('canvas'); cv.width = cv.height = 1; cv.className = 'lb-' + kind; A.wait.push(cv);
    if (!A.im) { A.im = document.createElement('img'); A.im.onload = function () { A.ok = true; paintArt(A); }; A.im.src = PA.FortunaBust.url(kind === 'full'); }
    else if (A.ok) paintArt(A);
    return cv;
  }
  // 兩個型態並排（V0.12：被動 craving 有一階寫了 form 的角色）。第二型態的圖在同一份圖集裡，姿勢編號問角色圖那邊（PA.Lilim.pick({ form: 2 })）；
  // 問不到（角色圖還沒有第二型態）就不畫這一排
  function formPose(form) {
    try {
      var L = PA.Lilim, r = L && typeof L.pick === 'function' ? L.pick({ form: form }) : null;
      if (typeof r === 'number' && isFinite(r)) return r;
      if (r && typeof r.pose === 'number' && isFinite(r.pose)) return r.pose;
    } catch (e) { /* 沒有就不畫 */ }
    return null;
  }
  // 這個角色的程式用到才載（V0.74，public/js/packs.js）：少了它有的圖畫不出來，載好了這一頁重畫一次
  function fetchChar(c) { var K = PA.Packs; if (K && !K.hasChar(c.idx)) K.ready(K.ofChar(c.idx), function (ok) { if (ok) PA.Lobby.refresh(); }); }
  function formPreviews(c) {
    var C = c.craving, fi = -1, i;
    if (!C || !(c.look && c.look.tall)) return null;
    if (!PA.Lilim) fetchChar(c);
    for (i = 0; i < C.tiers.length; i++) if (C.tiers[i].form) { fi = i; break; }
    var p1 = formPose(1), p2 = fi >= 0 ? formPose(2) : null;
    if (p2 === null || p2 === (p1 === null ? 0 : p1)) return null;
    var row = h('div', 'lb-hunger-looks lb-forms');
    [[p1 === null ? 0 : p1, '第一型態'], [p2, '第二型態（' + stageName(C, fi + 1) + '起）']].forEach(function (f) {
      add(row, add(h('div', 'lb-hunger-lv'), charPreview(c.id, 96, f[0], 2), h('span', 'dim', f[1])));
    });
    return row;
  }
  // 一個角色的完整說明：外觀（四個方向）、介紹、數值、專屬技能
  function charDetail(c) {
    var box = h('div', 'lb-char-detail'), looks = h('div', 'lb-char-looks'), info = h('div', 'lb-char-info');
    var tallC = !!(c.look && c.look.tall);              // 高個子角色（48 格的圖）：框放大一點才放得下整個人（連後面的鬃毛；96 = 放大 3 倍、56 = 2 倍）
    var big48 = !!(c.look && c.look.head === 'regal');  // 48×48 的君王（V0.9.4）：預覽的框一樣要放大才裝得下
    var knC = !!(c.look && c.look.knight);              // 半人馬重甲騎士（V0.9.5，俯視的 48 格、連巨錘一起畫）：框要放大才裝得下
    var cell64 = !!(tallC && c.look.head === 'veil');   // 食腐者之王（64 格、枯枝伸到格子邊上）：大的 2 倍、小的 1 倍，剛好整格都放得下
    var titan = !!(tallC && c.look.head === 'paragon'); // 歌利亞勇士（V0.50，96 格加上一把比人還長的巨劍）：都是 1 倍，框夠大才不會切到劍尖
    var giant = titan || !!(tallC && c.look.head === 'goliath'); // 歌利亞（V0.45，80 格加上一把大劍）：大的 2 倍、小的 1 倍
    var fullArt = artOf(c, 'full');      // 有全身像的：放在左邊那一欄的最上面，俯視的角色圖排在它下面
    if (PA.Sprites.standOn && PA.Sprites.standOn(c.look)) [2, 0, 6, 4].forEach(function (dir, i) { add(looks, charPreview(c.id, i ? 104 : 208, i ? 8 : 0, dir)); });      // 站立圖（試做）：正面 1:1，右、背面、左縮一半
    else (titan ? [2, 0] : giant ? [2, 0, 4] : [2, 0, 6, 4]).forEach(function (dir, i) { add(looks, charPreview(c.id, titan ? (i === 0 ? 208 : 176) : giant ? (i === 0 ? 192 : 96) : cell64 ? (i === 0 ? 128 : 64) : i === 0 ? (tallC || big48 || knC ? 96 : 64) : (tallC ? 56 : (big48 || knC ? 48 : 32)), i === 0 ? 0 : 2, dir, titan ? 1 : giant ? (i ? 1 : 2) : knC && i ? 1 : undefined)); });
    add(info, add(h('div', 'lb-codex-head'), h('b', null, c.name), c.title ? h('span', 'lb-title', '「' + c.title + '」') : null, c.en ? h('span', 'dim', c.en) : null, c.test ? h('span', 'lb-badge', '測試用') : null));      // 稱號（V0.9.1）
    var rt = roleTags(c, true); if (rt) add(info, rt);
    if (c.desc) add(info, h('div', 'lb-desc', c.desc));
    add(info, statLine(charStats(c)));
    charWeapons(c).forEach(function (w, wi) {                  // 武器：固定的，照順序放在 1 / 2 / 3
      var wb = h('div', 'lb-char-skill');
      add(wb, add(h('div', 'lb-codex-head'), h('span', 'key', String(wi + 1)), icon('weapon', w.id, 24), h('b', null, w.name),
        h('span', 'dim', (w.charOnly ? '專屬' : '') + (w.type === 'gun' ? '遠程武器' : '近戰武器') + (wi === 0 ? '（進場拿在手上）' : ''))));
      if (w.trait) add(wb, h('div', 'lb-desc', w.trait));
      var wlk = c.locks && c.locks.hasOwnProperty(w.id) && c.passive ? c.passive.buffs[c.locks[w.id]] : null;     // 要被動的某一項增益才能用（V0.8.1 硬血長矛）
      if (wlk) add(wb, h('div', 'lb-desc dim', '🔒「' + wlk.name + '」（' + wlk.at + ' 層）之後才能用，保留到死亡'));
      if (c.stageLocks && c.stageLocks.hasOwnProperty(w.id) && c.craving) {     // 要被動 craving 升到某一階才能用（V0.12 暴食的渴望）
        var wst = c.stageLocks[w.id], wtr = c.craving.tiers[wst - 1];
        add(wb, h('div', 'lb-desc lb-lock', '🔒 ' + stageName(c.craving, wst) + '解鎖（「' + c.craving.name + '」：這一條命用主動技能擊殺 ' + (wtr ? wtr.at : '') + ' 人；死亡後重新上鎖）'));
      }
      add(wb, statLine(weaponStats(w)));
      add(info, wb);
      var wsk = (c.weaponSkills && c.weaponSkills[w.id]) || [];  // 跟著這把武器的技能（V0.7.1）：拿著它的時候才在 Q / E / C
      wsk.forEach(function (k, si) { if (k) { var cd = charSkillCard(c, k, SKILL_KEYS[si]); cd.classList.add('lb-char-wskill'); add(info, cd); } });
    });
    var anyK = false, byW = !!c.weaponSkills;
    if (byW) anyK = Object.keys(c.weaponSkills).some(function (wid) { return (c.weaponSkills[wid] || []).some(Boolean); });
    if (byW && (c.skills || []).some(Boolean)) add(info, h('div', 'lb-desc dim', '角色技能：拿哪一把武器都能用'));
    (c.skills || []).forEach(function (k, si) {               // 主動技能：Q / E / C，數量看角色
      if (!k) return;
      anyK = true;
      add(info, charSkillCard(c, k, SKILL_KEYS[si]));
      if (k.evolve) {                                          // 強化版（V0.9.5）：被動 domain 疊到幾層就取代這一格
        add(info, h('div', 'lb-desc dim', '強化版：' + (c.domain ? '「' + c.domain.stack + '」' : '') + ' ' + k.evolveAt + ' 層時取代 ' + SKILL_KEYS[si] + '，和原本那一招共用冷卻'));
        var ecd = charSkillCard(c, k.evolve, SKILL_KEYS[si] + '+'); ecd.classList.add('lb-char-wskill'); add(info, ecd);
      }
    });
    if (c.sets) {                                              // 兩套技能組（V0.8）：一套一段，按 X 換
      anyK = true;
      add(info, h('div', 'lb-desc dim', c.sets.name + '：共 ' + c.sets.list.length + ' 套，戰鬥中按 ' + (CH.setKey || 'X') + ' 換另一套，Q／E／C 跟著換' + (c.sets.shared ? '；同一個鍵位的兩招共用冷卻' : '；兩套的冷卻分開計算')
        + (c.sets.lockStage > 0 && c.craving ? '。第二套要「' + c.craving.name + '」升到' + stageName(c.craving, c.sets.lockStage) + '才換得過去（之前按 ' + (CH.setKey || 'X') + ' 沒有作用）' : '') + (c.sets.lockTears > 0 ? '。第二套要 ' + c.sets.lockTears + ' 層淚水才換得過去，掉到以下自動換回第一套' : '')));
      c.sets.list.forEach(function (gs, gi) {
        var gh = h('div', 'lb-char-skill lb-char-set');
        add(gh, add(h('div', 'lb-codex-head'), h('span', 'key', CH.setKey || 'X'), icon('cset', PA.Sprites && PA.Sprites.hasIcon && PA.Sprites.hasIcon('cset', c.id + ':' + gi) ? c.id + ':' + gi : gi, 24), h('b', null, gs.name), gs.en ? h('span', 'dim', gs.en) : null,
          h('span', 'dim', gs.own.filter(Boolean).map(function (k) { return k.key + ' ' + k.name; }).join('、')),
          gi > 0 && c.sets.lockStage > 0 && c.craving ? h('span', 'lb-badge lb-lockbadge', '🔒 ' + stageName(c.craving, c.sets.lockStage) + '解鎖') : gi > 0 && c.sets.lockTears > 0 ? h('span', 'lb-badge lb-lockbadge', '🔒 ' + c.sets.lockTears + ' 層淚水解鎖') : null));      // V0.12：第二套要升階才換得過去
        add(info, gh);
        gs.own.forEach(function (k, si) {
          if (!k) return;
          var cd = charSkillCard(c, k, SKILL_KEYS[si]); cd.classList.add('lb-char-wskill'); add(info, cd);
          if (k.evolve) {                                      // 技能組裡的強化版（V0.10.1）
            add(info, h('div', 'lb-desc dim', '強化版：' + (c.domain ? '「' + c.domain.stack + '」' : '') + ' ' + k.evolveAt + ' 層時取代 ' + SKILL_KEYS[si] + '，和原本那一招共用冷卻'));
            var ecd2 = charSkillCard(c, k.evolve, SKILL_KEYS[si] + '+'); ecd2.classList.add('lb-char-wskill'); add(info, ecd2);
          }
        });
      });
    }
    if (c.covenant) { anyK = true; add(info, charSkillCard(c, c.covenant, '右鍵')); }      // 盟約（V0.33）
    if (c.aux) { anyK = true; add(info, charSkillCard(c, c.aux, CH.auxKey || 'V')); }      // 附屬技能（V0.8）
    if (c.ult) { anyK = true; add(info, charSkillCard(c, c.ult, CH.ultKey || 'R')); }      // 終結技（V0.8.1）
    if (c.mount) { anyK = true; add(info, charSkillCard(c, c.mount, CH.mountKey || 'X')); }      // 騎乘（V0.11）
    if (c.guise) { anyK = true; add(info, charSkillCard(c, c.guise, CH.mountKey || 'X')); }      // 穿上剝來的皮（V0.17）
    if (c.scales) {                                            // 被動「巨獸之軀」（V0.19）
      var sc = c.scales, scb = h('div', 'lb-char-skill');
      add(scb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'scales', 24), h('b', null, sc.name), sc.en ? h('span', 'dim', sc.en) : null));
      if (sc.desc) add(scb, h('div', 'lb-desc', sc.desc));
      add(scb, statLine([[sc.armorName, '取代護甲：裝備給的、撿到的都是 ' + num(sc.mult) + ' 倍，吸收比例和一般護甲一樣；沒穿背心時也有 ' + num(sc.base)], ['長回來', num(sc.delay) + ' 秒沒有受傷後，每秒 ' + num(sc.regen)]]));
      add(info, scb);
    }
    if (c.omen) {                                              // 被動「名曰耶夢加得」（V0.19）
      var omb = h('div', 'lb-char-skill');
      add(omb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'omen', 24), h('b', null, c.omen.name), c.omen.en ? h('span', 'dim', c.omen.en) : null));
      if (c.omen.desc) add(omb, h('div', 'lb-desc', c.omen.desc));
      add(info, omb);
    }
    if (c.unshaken || c.close || c.duty || c.diesirae) {      // 神父的固有能力和被動（V0.36；第二批多兩個）
      [[c.unshaken, 'unshaken', '固有能力', [['直接傷害', '照常承受'], ['被免疫時', '光輪閃一下，看得到他的人都看到「無效」']]],
        [c.close, 'close', '被動', c.close ? [['釘', '每次命中 1 根（巨錘第三段 2 根），持續 ' + num(c.close.nailTime) + ' 秒，再命中重新計時'], ['Close', '滿 ' + num(c.close.need) + ' 根：釘子用掉，隨機關閉一項功能 ' + num(c.close.time) + ' 秒——一格技能／衝刺／換武器／小地圖與隊友標示']] : []],
        [c.duty, 'duty', '被動', c.duty ? [[c.duty.buffName, '攻擊與技能範圍 ×' + num(c.duty.reach)], ['「' + c.duty.shieldName + '」', num(c.duty.shield) + ' 點特殊護盾，不會回復']] : []],
        [c.diesirae, 'diesirae', '被動', c.diesirae ? [['進入第二階段', '全場安靜 ' + num(c.diesirae.silence) + ' 秒，這段時間不會受傷、不能動'], ['處決、即死', '第一階段觸發第二階段；第二階段算 ' + num(c.diesirae.slayAs) + ' 傷害'], ['光柱', c.diesirae.pillar ? '巨錘第三段之後 ' + num(c.diesirae.pillar.delay) + ' 秒落下，' + num(c.diesirae.pillar.damage) + ' 傷害、' + num(c.diesirae.pillar.nails) + ' 根釘' : '沒有']] : []]].forEach(function (r) {
        if (!r[0]) return;
        var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', r[2]), icon('passive', r[1], 24), h('b', null, r[0].name), r[0].en ? h('span', 'dim', r[0].en) : null));
        if (r[0].desc) add(b, h('div', 'lb-desc', r[0].desc));
        add(b, statLine(r[3]));
        add(info, b);
      });
    }
    if (c.admin && PA.Net && PA.Net.admin) {                   // 神父的擁有者專屬被動（V0.36.2）：只有通過管理員驗證的人看得到這兩張
      [[c.admin.book, 'admbook', [['按鍵', c.admin.book.keyName], ['搜尋', '中文、英文、關鍵字'], ['點一下', '帶進控制台，不直接執行']]],
        [c.admin.console, 'admconsole', [['按鍵', c.admin.console.keyName + '（鍵盤左上角）'], ['打開時', '角色停住，遊戲不暫停'], ['用過指令', '那一場標記為測試場，所有人不計戰績'], ['觸控', '設定裡有按鈕']]]].forEach(function (r) {
        var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '擁有者'), icon('passive', r[1], 24), h('b', null, r[0].name), r[0].en ? h('span', 'dim', r[0].en) : null));
        if (r[0].desc) add(b, h('div', 'lb-desc', r[0].desc));
        add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.fickle) {                                            // 魅影的滑步和三個被動（V0.43）
      [['空白鍵', 'cfly', 'slide', c.slide, [['距離', num(c.slide.distance) + ' px，朝移動方向（沒按方向就朝準心）'], ['消耗', num(c.slide.cost) + ' 體力'], ['間隔', num(c.slide.gap, 2) + ' 秒'], ['取消', '打出去之後的收尾可以直接滑掉，滑完馬上能再出手']]],
        ['被動', 'passive', 'fickle', c.fickle, [['九種武器', (PA.WEAPONS[PA.weaponConfig.index.cane].fickle || []).map(function (id) { return PA.WEAPONS[PA.weaponConfig.index[id]].name; }).join('、')], ['下一把', '只顯示在自己的準心旁'], ['攻擊間隔', '再快也不會短於 ' + num(c.fickle.minGap, 2) + ' 秒']]],
        ['被動', 'passive', 'mask', c.mask, [['面具', c.mask.armor + ' 點，先於其他護甲、全額承受；無視護甲的攻擊會穿過去'], [c.mask.scarName, '移速 +' + pct(c.mask.move) + '、攻速 +' + pct(c.mask.haste) + '，保留到死亡']]],
        ['被動', 'passive', 'grace', c.grace, [['每一層' + c.grace.stackName, '暴擊率 +' + pct(c.grace.crit) + '、體力消耗 −' + pct(c.grace.stamina) + '、攻擊範圍與攻速 +' + pct(c.grace.range) + '、攻擊力 +' + num(c.grace.damage)], ['死亡', '失去一半層數（無條件捨去）'], ['喪屍、Boss 模式', '改成指定一隻比較強的小怪']]]].forEach(function (r) {
        var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', r[0]), icon(r[1], r[2], 24), h('b', null, r[3].name), r[3].en ? h('span', 'dim', r[3].en) : null));
        if (r[3].desc) add(b, h('div', 'lb-desc', r[3].desc));
        add(b, statLine(r[4])); add(info, b);
      });
    }
    if (c.ties) {                                              // 福爾圖娜的三個被動（V0.33）
      [[c.luck, 'luck', [['普攻', '必定暴擊，傷害 ×1.5'], ['例外', '頭盔會減少多出來的傷害；不會被暴擊的人（無頭騎士）照原本的傷害']]],
        [c.ties, 'ties', [['連結', '最多 ' + num(c.ties.max) + ' 名隊友，' + num(c.ties.duration) + ' 秒，超過 ' + num(c.ties.reach) + ' px 會斷；第三條線換掉最快到期的'], ['加護', '暴擊率 +' + pct(c.ties.crit) + '、每秒回復 ' + num(c.ties.heal)], ['金線', '受到致命傷時留下 ' + num(c.ties.saveHp) + ' 生命並無敵 ' + num(c.ties.saveInvuln, 2) + ' 秒，同一人 ' + num(c.ties.saveLock) + ' 秒一次'], ['銀線', '移速 +' + pct(c.ties.move) + '、技能冷卻加快 ' + pct(c.ties.haste)]]],
        [c.foresee, 'foresee', [['看得到', '下一條線、下一個擊殺獎勵、下一次道破封哪一格；只有自己看得到'], ['腳邊的微光', '白襪亮 = 下一條是銀線、黑襪亮 = 金線（也只有自己看得到）']]]].forEach(function (r) {
        var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[1], 24), h('b', null, r[0].name), r[0].en ? h('span', 'dim', r[0].en) : null));
        if (r[0].desc) add(b, h('div', 'lb-desc', r[0].desc));
        add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.offering) {                                          // 巫女的三個被動（V0.27）
      var mkRows = function (P, key, rows) {
        var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', key, 24), h('b', null, P.name), P.en ? h('span', 'dim', P.en) : null));
        if (P.desc) add(b, h('div', 'lb-desc', P.desc));
        add(b, statLine(rows)); add(info, b);
      };
      mkRows(c.offering, 'offering', [['供奉', '每次揮擊打到人得 1 層（一次揮擊最多 1 層，紙垂打中也算），最多 ' + num(c.offering.max) + ' 層'], ['神明回應', '滿層時放技能的那一刻用掉全部層數；清淨事祓在揮下御幣時才用掉']]);
      if (c.sense) mkRows(c.sense, 'sense', [['光點', '只有自己看得到，不看牆'], ['看得穿', '穿著皮的皮行者（看到本來的樣子）、別人放的禮物盒陷阱和壞孩子禮物'], ['召喚物', '食腐者、喪屍、Boss 的小怪：傷害 ×' + num(c.sense.summon, 2)]]);
      if (c.hell) mkRows(c.hell, 'hell', [['技能期間', '不會被暈眩、擊退、硬直、打斷、抓走、魅惑；照常受傷'], ['燃燒', num(c.hell.burnTime) + ' 秒共 ' + num(c.hell.burnDamage) + ' 傷害，再打中只重新計時']]);
    }
    if (c.terror) {                                            // 被動「恐怖至極」（V0.21）
      var tr = c.terror, trb = h('div', 'lb-char-skill');
      add(trb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'terror', 24), h('b', null, tr.name), tr.en ? h('span', 'dim', tr.en) : null));
      if (tr.desc) add(trb, h('div', 'lb-desc', tr.desc));
      add(trb, statLine([['驚惶', '半徑 ' + num(tr.radius) + ' px（隔著牆也算）：移速 −' + num(tr.slow * 100) + '%、每次受到的傷害 +' + num(tr.taken) + '、每次造成的傷害 −' + num(tr.dealt) + '（最低剩 1）；離開 ' + num(tr.linger, 2) + ' 秒後消失，不疊加'],
        ['對誰有用', '玩家、電腦對手、喪屍、Boss'], ['鈴鐺聲', num(tr.hear) + ' px 內聽得到，越近越響，走路比站著響得勤']]));
      add(info, trb);
    }
    if (c.gifts) {                                             // 被動「禮物」（V0.21）
      var gf = c.gifts, gfb = h('div', 'lb-char-skill'), gnote = function (bad) { return CH.gifts.filter(function (g) { return !!g.bad === bad; }).map(function (g) { return g.name + '（' + CH.giftNote(c, g) + '）'; }).join('、'); };
      add(gfb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'gifts', 24), h('b', null, gf.name), gf.en ? h('span', 'dim', gf.en) : null));
      if (gf.desc) add(gfb, h('div', 'lb-desc', gf.desc));
      add(gfb, statLine([['好孩子禮物', gnote(false)], ['壞孩子禮物', gnote(true)], ['存幾個', '最多 ' + num(gf.max) + ' 個，先拿到的先開；死亡就清空'],
        ['X', '自己打開，' + num(gf.open, 2) + ' 秒（可以慢慢走；被控制會中斷，禮物還在）'], ['R', '放在腳邊，偽裝成補給，' + num(gf.life) + ' 秒後消失；自己要先走開一次才會踩到'],
        ['算誰的', '別人打開受的傷害、擊殺都算放禮物的人'], ['沒有擊殺數可比', '喪屍、Boss 模式：壞孩子禮物的機率 ' + num(gf.badChance * 100) + '%']]));
      add(info, gfb);
    }
    if (c.flay) {                                              // 被動「剝皮」這一類（V0.17）
      var fy = c.flay, fyb = h('div', 'lb-char-skill');
      add(fyb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'flay', 24), h('b', null, fy.name), fy.en ? h('span', 'dim', fy.en) : null));
      if (fy.desc) add(fyb, h('div', 'lb-desc', fy.desc));
      add(fyb, statLine([['剝得到', '玩家、電腦對手、喪屍、Boss 的小怪'], ['剝不到', '召喚物、Boss 本人'], ['存幾張', '一張；新的蓋掉舊的。已經穿著的時候擊殺不會換'], ['留多久', '到自己死亡為止']]));
      add(info, fyb);
    }
    if (!anyK) add(info, h('div', 'lb-desc dim', c.test ? '這個角色沒有主動技能（Q／E／C 沒有作用）。' : '主動技能：無（Q、E、C、R 都沒有作用；按 1、2 換武器）'));
    // ---- V0.12（魅魔這一類）：被動 craving（階段）、noble（升到某一階獲得的狀態）、abject（命中時有機率讓對方流血、減速）、共通狀態「魅惑」
    if (c.craving) {
      var cv2 = c.craving, cvb = h('div', 'lb-char-skill lb-lure');
      add(cvb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'craving', 24), h('b', null, cv2.name), cv2.en ? h('span', 'dim', cv2.en) : null));
      add(cvb, nameNote(cv2));
      if (cv2.desc) add(cvb, h('div', 'lb-desc', cv2.desc));
      add(cvb, statLine([[cv2.stack, '出生或重生就是' + stageName(cv2, 1) + '；用主動技能擊殺每滿 ' + cv2.per + ' 人升一階，最高' + stageName(cv2, cv2.tiers.length) + '；死亡後重置']]
        .concat(cv2.tiers.map(function (t, ti) { return [t.name + (ti ? '　' + t.at + ' 人' : '　出生'), t.note]; }))
        .concat([['累加', '升階之後前面幾階的效果都留著'], ['怎麼算', '最後一下是 Q／E／C 的技能（連同它留在場上的持續傷害）才算；普攻、投擲物、流血打倒的不算']])));
      var forms = formPreviews(c);
      if (forms) add(cvb, forms);
      add(info, cvb);
    }
    if (c.noble) {                                             // 名稱正下方直接放註解（noble.note）：比說明大、粗體、有底色、不能摺疊
      var nb2 = c.noble, nbb = h('div', 'lb-char-skill lb-lure');
      add(nbb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'noble', 24), h('b', null, nb2.name), nb2.en ? h('span', 'dim', nb2.en) : null));
      add(nbb, nameNote(nb2));
      if (nb2.desc) add(nbb, h('div', 'lb-desc', nb2.desc));
      add(nbb, statLine([['獲得', (c.craving ? '「' + c.craving.stack + '」' + stageName(c.craving, nb2.at) : '第 ' + nb2.at + ' 階') + '時獲得狀態「' + nb2.state + '」，持續到死亡'],
        ['技能範圍', '×' + num(nb2.skillRange, 2) + '（+' + num((nb2.skillRange - 1) * 100) + '%）：主動技能的施放距離、圓圈的半徑都算'],
        ['對戰畫面', '只顯示「' + nb2.state + '」']]));
      add(info, nbb);
    }
    if (c.abject) {
      var aj2 = c.abject, ajb = h('div', 'lb-char-skill lb-lure'), ajf = [['觸發', '每次命中 ' + num(aj2.chance * 100) + '% 的機率（普攻和技能都算；持續傷害的每一跳不算）'],
        [aj2.state, num(aj2.time) + ' 秒：流血共 ' + num(aj2.damage) + ' 傷害（每 ' + num(aj2.tick, 2) + ' 秒一跳，固定傷害）、移速 −' + num(aj2.slow * 100) + '%'],
        ['同一個人', num(aj2.lock) + ' 秒內最多觸發一次']];
      if (c.craving) c.craving.tiers.forEach(function (t) { if (t.abject !== 1) ajf.push([t.name, '觸發機率 ×' + num(t.abject, 2) + '（' + num(Math.min(1, aj2.chance * t.abject) * 100) + '%）']); });
      add(ajb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'abject', 24), h('b', null, aj2.name), aj2.en ? h('span', 'dim', aj2.en) : null));
      add(ajb, nameNote(aj2));
      if (aj2.desc) add(ajb, h('div', 'lb-desc', aj2.desc));
      add(ajb, statLine(ajf));
      add(info, ajb);
    }
    if (c.charm) {                                             // 共通狀態「魅惑」：哪幾招會魅惑、被魅惑的人會怎樣
      var cm2 = c.charm, cmb = h('div', 'lb-char-skill lb-lure'), cmSrc = (c.allSkills || []).filter(function (k) { return k && LURE_KINDS[k.kind] && k.charm > 0; }).map(function (k) { return '「' + k.name + '」' + num(k.charm, 2) + ' 秒'; });
      add(cmb, add(h('div', 'lb-codex-head'), h('span', 'key', '狀態'), icon('passive', 'charm', 24), h('b', null, cm2.name), cm2.en ? h('span', 'dim', cm2.en) : null, h('span', 'dim', '共通狀態：任何角色都可能被' + cm2.name)));
      add(cmb, nameNote(cm2));
      if (cm2.desc) add(cmb, h('div', 'lb-desc', cm2.desc));
      add(cmb, statLine((cmSrc.length ? [['來源', cmSrc.join('、')]] : []).concat([
        ['走向對方', '用自己基礎移動速度的 ' + num(cm2.speed * 100) + '% 走過去，走到 ' + num(cm2.stop) + ' px 內停下；牆照樣擋路'],
        ['免疫', '結束後 ' + num(cm2.immune) + ' 秒內不會再次被' + cm2.name],
        ['時間減半', '「不屈」這一類的被動照暈眩的倍率縮短（溫迪戈 ×0.5）'],
        [cm2.name + '不了', 'Boss、無敵中、滯空中、被抓住、被釘住的人；' + cm2.name + '他的人死了就提早結束']])));
      add(info, cmb);
    }
    if (c.curse) {                                             // 被動「古老巫術」（V0.8）：咒印
      var cu = c.curse, cb = h('div', 'lb-char-skill');
      add(cb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'curse', 24), h('b', null, cu.name), cu.en ? h('span', 'dim', cu.en) : null));
      if (cu.desc) add(cb, h('div', 'lb-desc', cu.desc));
      add(cb, statLine([['咒印', '普攻命中 +1 層，最多 ' + cu.max + ' 層，留 ' + num(cu.time) + ' 秒'], ['引爆', '技能命中時每層 ' + num(cu.damage) + ' 傷害（' + cu.max + ' 層 ' + num(cu.damage * cu.max) + '）'],
        ['縮短冷卻', '每層那個技能冷卻的 ' + num(cu.cdCut * 100) + '%，同一次施放最多 ' + num(cu.cdCutMax * 100) + '%']]));
      add(info, cb);
    }
    if (c.shade) {                                             // 被動「陰影」（V0.8）
      var sd = c.shade, sb2 = h('div', 'lb-char-skill');
      add(sb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'shade', 24), h('b', null, sd.name), sd.en ? h('span', 'dim', sd.en) : null));
      if (sd.desc) add(sb2, h('div', 'lb-desc', sd.desc));
      add(sb2, statLine([['重複', '普攻和技能，延遲 ' + num(sd.delay, 2) + ' 秒'], ['威力', '本體的 ' + num(sd.power * 100) + '%（傷害、持續傷害、吸力、控制時間）'],
        ['可以被打散', '挨 ' + sd.hp + ' 傷害就散掉（子彈、近戰、爆炸、範圍技能都打得到）'], ['重新凝聚', num(sd.reform) + ' 秒後']]));
      add(info, sb2);
    }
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
      add(rb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', rs.anchor ? 'goliath' : 'resist', 24), h('b', null, rs.name), rs.en ? h('span', 'dim', rs.en) : null));
      if (rs.desc) add(rb, h('div', 'lb-desc', rs.desc));
      add(rb, statLine([['擊退', mult(rs.knockback)], ['暈眩時間', rs.noStun ? '完全免疫（拔劍的時候例外）' : mult(rs.stun)], ['受擊硬直', mult(rs.flinch)]].concat(rs.noSlow ? [['緩速', '完全免疫（定身、束縛照樣有效）']] : [], rs.anchor ? [['衝撞', '不動的目標：杜拉罕撞到他會停下']] : [])));
      add(info, rb);
    }
    if (c.wyrm || c.dragonkin || c.dragonscale) {              // 林德蠕龍的三個被動（V0.63）
      var wy0 = c.wyrm, dk0 = c.dragonkin, ds0 = c.dragonscale;
      [wy0 ? ['wyrm', wy0, [['身體', wy0.segs + ' 節，一共 ' + num(wy0.segs * wy0.gap) + ' px；頭的受擊半徑 ' + num(c.stats.hitR || 0) + ' px、身體每一節 ' + num(wy0.r) + ' px'], ['擋路', '敵人走不過去、子彈打在上面算打中牠；隊友和隊友的子彈直接穿過。正在位移的人（衝刺、飛行、被抓著）、穿牆的角色、Boss 不擋'], ['翻過去', '按著方向往身體上擠 ' + num(wy0.squeeze, 1) + ' 秒（中間停下來就重算）；翻過去之後 ' + num(wy0.over, 1) + ' 秒內不會再被擋'], ['瞬移、被擊退', '身體照樣跟上；落在牆的另一邊就從頭的背後重新鋪開，不會穿牆']]] : null,
        dk0 ? ['dragonkin', dk0, [['免疫', '緩速、暈眩、恐懼、混亂、魅惑、定身、流血、中毒、視野變暗、無法回復……標示為強制的也一樣'], ['照樣有效', '擊退、擊飛、拉扯、抓取（附帶的暈眩無效）'], ['層數', '蝴蝶、咒印這類層數照樣疊得上去，引爆照樣受傷；附帶的混亂、暈眩無效'], ['減傷', '受到的所有傷害 −' + pct(dk0.taken) + '（固定傷害也算；直接處決不算）']]] : null,
        ds0 ? ['dragonscale', ds0, [['特殊護甲', num(ds0.max) + ' 點，比護甲和生命都先扣'], ['還在的時候', '減傷一共 ' + pct(ds0.taken) + '；移速再慢 ' + pct(ds0.slow) + '（' + num(c.stats.speed - ds0.slow * PA.CFG.BASE_SPEED) + ' px/s）'], ['碎掉', '整片剝落、露出較淺的皮；移速恢復，減傷剩 ' + (dk0 ? pct(dk0.taken) : '0%')], ['長回來', '連續 ' + num(ds0.regen) + ' 秒沒受傷：一次全部長回來，從頭到尾一節一節立起來'], ['看得到', '頭上的血條旁邊有一片鱗片，敵我都看得到還剩多少']]] : null
      ].forEach(function (r) {
        if (!r) return; var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
        if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.vehicle) {                                           // 獵犬的駕駛、全速、被動（V0.64）
      var vh0 = c.vehicle, fa0 = c.frontArmor;
      [['vehicle', vh0, [['車身', '長 ' + num(vh0.len) + '、寬 ' + num(vh0.wid) + ' px；被打到的範圍就是車身（跟著車頭轉），撞牆照直徑 ' + num(vh0.wid) + ' px 的圓算——兩格寬的門過得去'],
        ['速度', '最高 ' + num(c.stats.speed) + ' px/s，靜止到全速 ' + num(vh0.accelTime) + ' 秒；倒車最高 ' + num(vh0.reverse * c.stats.speed) + '。沒有衝刺、不看體力'],
        ['轉向', '原地每秒 ' + num(vh0.turn) + '°，全速時 ' + num(vh0.turnFast) + '°；越快越容易側滑'],
        ['撞牆', '正面撞上牆，速度歸零；斜斜擦到牆會順著牆滑，只是變慢'],
        ['小障礙物', '踩著油門碰到箱子、桶子、柱子、門框：左右 ' + num(vh0.assist) + ' px 內有路就自己滑過去，接著開'],
        ['撞到人', '不造成傷害，只把人擠開（歌利亞這種不動的目標反過來把車擋住）。車不會被擊退，歌利亞也擲不動'],
        ['視野', '比其他角色遠 ' + pct(vh0.sight - 1)]]],
        vh0.boost ? ['boost', vh0.boost, [['效果', num(vh0.boost.time) + ' 秒內最高 ' + num(vh0.boost.speed) + ' px/s，加速 ×' + num(vh0.boost.accel, 1)], ['冷卻', num(vh0.boost.cooldown) + ' 秒'], ['限制', '後門開著的時候照門的速度；維修中不能開']], '空白鍵', 'cfly'] : null,
        fa0 ? ['frontArmor', fa0, [['正面', '攻擊飛過來的方向和車頭的夾角在 ' + num(fa0.arc / 2) + '° 以內：傷害 ×' + num(1 - fa0.taken, 2) + '。子彈、近戰、技能、爆炸都算'], ['不算', '側面、車尾；持續傷害的每一跳、固定傷害、直接處決'], ['看哪裡', '車身朝哪裡，不是砲塔']]] : null,
        c.positronic ? ['positronic', c.positronic, [['免疫', '魅惑、恐懼（逃跑、驚惶）、混亂（包括狂喜與戒斷）、流血、中毒'], ['照樣有效', '緩速、暈眩、定身、震懾、被釘住、被抓住']]] : null
      ].forEach(function (r) {
        if (!r) return; var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', r[3] || '被動'), icon(r[4] || 'passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
        if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
      });
    }
    [['doctrine', c.doctrine, [['免疫', '燃燒（身上的火、站在火上）、爆炸（手榴彈、飛彈、整人玩具…）、硬直；暈眩、定身、緩速、魅惑、恐懼、驚惶、混亂、沉默、束縛'], ['照樣有效', '擊退、拉扯、抓取、流血、中毒、致盲、視野變暗、封住技能，以及所有直接傷害'], ['看得出來', '免疫的時候頭上睜開一隻眼睛']]],      // 傷害控制的兩個被動（V0.71）
      ['triage', c.triage, c.triage ? [['遠程攻擊', '−' + pct(c.triage.ranged) + '：槍、咒言、血矛這種射出去的普攻，和技能射出去的東西；真實傷害照常'], ['體力', '衝刺消耗 −' + pct(c.triage.stamina)]] : null]].forEach(function (r) {
      if (!r[1]) return; var b = h('div', 'lb-char-skill'); add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
      if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
    });
    if (c.serene) {                                            // 高山流水、伯牙絕弦（V0.68）
      [['serene', c.serene, [['免疫', '所有負面狀態、擊退、擊飛、暈眩、抓取、拉扯、釘住、強制位移；層數（快感、蝴蝶、咒印、釘）也疊不上去'], ['照樣有效', '直接受到的傷害、直接擊殺；牆、結界和別人的身體照樣擋路'], ['看得出來', '免疫的時候身上盪開一圈水紋']]],
        c.strings ? ['strings', c.strings, [['觸發', '隊友倒下、自己還站著；召喚物不算'], ['五種隨機一種', '移速 +' + pct(c.strings.move) + '／受到的傷害 −' + pct(c.strings.guard) + '／每秒回復 ' + num(c.strings.heal) + '／寶珠冷卻速度 ×' + num(c.strings.haste) + '／下一顆寶珠 +' + num(c.strings.pearl)], ['持續', num(c.strings.time) + ' 秒；不同的並存，相同的重新計時']]] : null].filter(Boolean).forEach(function (r) {
        var qb0 = h('div', 'lb-char-skill'); add(qb0, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null)); if (r[1].desc) add(qb0, h('div', 'lb-desc', r[1].desc)); add(qb0, statLine(r[2])); add(info, qb0);
      });
      var qb1 = h('div', 'lb-char-skill'); add(qb1, add(h('div', 'lb-codex-head'), h('span', 'key', '限制'), h('b', null, '不帶武器的人'))); add(qb1, statLine([['護甲', c.noArmor ? '不能裝備防彈背心，也撿不了護甲片' : '可以'], ['模式', c.needMates ? '需要隊友：自由混戰、限時死鬥、近戰競技、高傷害模式選不了' : '都可以']])); add(info, qb1);
    }
    [['seethe', c.seethe, c.seethe ? [['鎖血', num(c.seethe.lock) + ' 秒內生命不會低於 1，每條命一次'], ['結束', '恢復 ' + num(c.seethe.heal) + ' 生命（不能回復生命的時候也有），接著 ' + num(c.seethe.rage) + ' 秒暴怒，不佔 C 的冷卻'], ['擋不住', '直接擊殺（處決、即死）、摔死、電車'], ['看得出來', '盔甲縫透出暗紅光、一聲低吼']] : null],
      ['reversal', c.reversal, c.reversal ? [['觸發', '長驅直入、百步穿楊的蓄力和瞄準、鐵山靠、牢不可破衝過去的途中被打斷；自己取消不算'], ['效果', num(c.reversal.time) + ' 秒內每次攻擊 +' + num(c.reversal.damageAdd) + ' 傷害，盾上的龍眼亮紅'], ['冷卻', num(c.reversal.cooldown) + ' 秒']] : null]].forEach(function (r) {      // 禁軍的兩個被動（V0.68.1）
      if (!r[1]) return; var b = h('div', 'lb-char-skill'); add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
      if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
    });
    if (c.warplate) {                                          // 禁軍重甲（V0.67）
      var wp0 = c.warplate, bw0 = h('div', 'lb-char-skill'); add(bw0, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'warplate', 24), h('b', null, wp0.name), wp0.en ? h('span', 'dim', wp0.en) : null));
      if (wp0.desc) add(bw0, h('div', 'lb-desc', wp0.desc));
      add(bw0, statLine([['傷害上限', '每一下最多 ' + num(wp0.cap) + '，護甲再從裡面吸收；流血、燃燒每一跳分開算'], ['不受上限', '真實傷害、直接擊殺（處決、即死）、摔死、電車'], ['牽引', '舉盾時 ' + num(wp0.pull) + ' px 內（中間沒有牆）的敵方投射物轉彎打在盾上：子彈、咒言、血矛、飛出去的長戟。血團和飛彈也拉得動，但是會在盾上炸開，爆炸擋不住'], ['拉不動', '真實傷害、本來就無視盾牌的魔彈、手榴彈'], ['看得出來', '擋下時龍紋亮一下；壓到上限時甲片彈出火花']])); add(info, bw0);
    }
    if (c.luster || c.moonstone || c.calmfield) {              // 月面騎士的資源和兩個被動（V0.66）
      var lu0 = c.luster, cf0 = c.calmfield;
      [lu0 ? ['moonstone', lu0, [['上限', lu0.max + '，進場、重生都是滿的'], ['回復', '沒舉盾時每秒 ' + num(lu0.regen) + '；劍每砍中一個人另外回復（看武器）'], ['消耗', '舉盾吸收法術（1 點傷害 1 點）、Q'], ['混濁', '歸零時 ' + num(lu0.murky) + ' 秒：不回復，盾吸收不了法術（普攻照樣擋），兩個被動失效；結束後回到 ' + lu0.back], ['看得出來', '胸口和盾面的月長石越亮光澤越多，混濁時是灰白色、不發光——對手也看得到']], '資源'] : null,
        c.moonstone ? ['moonstone', c.moonstone, [['免疫', '恐懼（逃跑）、魅惑、混亂、驚惶；不消耗光澤'], ['照樣有效', '暈眩、定身、緩速、沉默（震懾）、致盲、流血、中毒'], ['層數', '快感、蝴蝶照樣疊在身上，引爆照樣受傷；附帶的混亂和特殊效果無效（包含生蝶滿層的暈眩）'], ['不能當目標', '快樂玫瑰的「小腦袋瓜要爆炸嘍」選不到他，準心指到時顯示「' + c.moonstone.name + '」'], ['失效', '混濁的時候']]] : null,
        cf0 ? ['calmfield', cf0, [['範圍', '半徑 ' + num(cf0.radius) + ' px；地上一圈很淡的月光，所有人都看得到'], ['隊友', '範圍內的隊友（不含自己）受到的恐懼、魅惑、混亂、驚惶時間 ×' + num(cf0.cut, 2) + '；好幾名月面騎士只算一份'], ['召喚物', '範圍內敵方的小型召喚物每秒受 ' + num(cf0.summon) + ' 傷害（每 ' + num(cf0.tick, 1) + ' 秒一跳）'], ['失效', '混濁的時候，月光熄滅']]] : null
      ].forEach(function (r) {
        if (!r) return; var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', r[3] || '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
        if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.supple || c.thrill) {                                // 快樂玫瑰的兩個被動（V0.62）
      var th0 = c.thrill;
      [c.supple ? ['supple', c.supple, [['無效', '所有遠程普攻（子彈、咒言、血流這種射出去的普攻）：傷害和附加效果都沒有'], ['照常受傷', '技能（包括技能射出去的東西）、爆炸、範圍效果、近戰']]] : null,
        th0 ? ['thrill', th0, [['附上', '技能真的打到人才算（被盾完全擋下、無敵的不算）；' + num(th0.time) + ' 秒，再疊重新計時，最多 ' + th0.max + ' 層'], ['回復', '每次施放命中回復最大生命的 ' + pct(th0.heal) + '，只回一次；普攻附上的、引爆都不回'], [th0.dazeName, '混亂 ' + num(th0.confuse) + ' 秒（不能放技能、受傷 ×' + num(th0.taken, 2) + '），超過 ' + th0.need + ' 層每多一層 +' + num(th0.extra) + ' 秒；前半畫面鮮豔搖晃，後半褪色發抖'], ['之後', '被引爆的人 ' + num(th0.lock) + ' 秒內不會再累積快感'], ['清得掉', '快感、狂喜與戒斷都算負面狀態，巫女的神樂、清淨事祓清得掉'], ['Boss', '狂喜與戒斷只有 ' + pct(th0.bossMult) + ' 的時間']]] : null
      ].forEach(function (r) {
        if (!r) return; var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
        if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.moths) {                                             // 女妖的兩個被動（V0.51）
      var mt0 = c.moths, te0 = c.tears, IL = te0 && te0.ills;
      [['moths', mt0, [['持續', '生蝶、死蝶各 ' + num(mt0.time) + ' 秒，再附上重新計時'], ['生蝶滿 ' + mt0.need + ' 層', '混亂 ' + num(mt0.confuse, 1) + ' 秒（受傷 ×' + num(mt0.taken, 2) + '、不能放技能）＋暈眩 ' + num(mt0.stun, 2) + ' 秒；' + num(mt0.lock) + ' 秒內不會再累積生蝶'], ['死蝶滿 ' + mt0.need + ' 層', '引爆 ' + num(mt0.damage) + ' 傷害；' + num(mt0.spread) + ' px 內看得到的其他敵人各 ' + num(mt0.spreadDamage) + ' 傷害、沾上 ' + mt0.spreadStacks + ' 層死蝶'], ['連鎖', '一個傳一個；同一波裡每個人最多引爆一次'], ['Boss、神父', '不混亂、不暈眩，改成 ' + num(mt0.griefTime) + ' 秒內受到的傷害 +' + pct(mt0.grief)]]],
        te0 ? ['tears', te0, [['得到', '擊殺 1 人，或引爆死蝶 ' + te0.bursts + ' 次；喪屍 ' + te0.horde + ' 隻算 1 次，召喚物不算'], ['死亡', '失去一半（無條件捨去）；新的一局歸零']].concat(te0.stages.map(function (s) { return [s.at + ' 層　' + s.name, s.note]; }), [['隨機負面效果', '緩速 ' + pct(IL.slow) + '、視野剩 ' + num(IL.sight) + ' px、流血共 ' + num(IL.bleed) + '、攻速 −' + pct(IL.lag) + '、受到的治療 −' + pct(IL.heal) + '、不能舉盾（有盾的人才會抽到）；同一種不疊加']])] : null].forEach(function (r) {
        if (!r) return; var b = h('div', 'lb-char-skill');
        add(b, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', r[0], 24), h('b', null, r[1].name), r[1].en ? h('span', 'dim', r[1].en) : null));
        if (r[1].desc) add(b, h('div', 'lb-desc', r[1].desc)); add(b, statLine(r[2])); add(info, b);
      });
    }
    if (c.war) {                                               // 被動「越戰越勇」（V0.50）
      var wr = c.war, wrb = h('div', 'lb-char-skill'), ww = PA.WEAPONS[PA.weaponConfig.index[c.weapons[0]]], h0 = CH.heftOf(c, ww, 0), h5 = CH.heftOf(c, ww, wr.max);
      add(wrb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'war', 24), h('b', null, wr.name), wr.en ? h('span', 'dim', wr.en) : null));
      if (wr.desc) add(wrb, h('div', 'lb-desc', wr.desc));
      add(wrb, statLine([['上限', wr.max + ' 層'], ['持續', num(wr.time) + ' 秒，到了掉一層、再算 ' + num(wr.time) + ' 秒'], ['每層', '舉劍、拔劍 -' + num(wr.faster * 100) + '%，' + ww.name + '傷害 +' + num(wr.damage)], ['喪屍', wr.horde + ' 隻算一次'],
        ['滿層', '舉劍 ' + num(h0.up, 2) + ' → ' + num(h5.up, 2) + ' 秒、拔劍 ' + num(h0.bury, 2) + ' → ' + num(h5.bury, 2) + ' 秒、傷害 ' + num(h0.dmg) + ' → ' + num(h5.dmg)]]));
      add(info, wrb);
    }
    if (c.plating) {                                           // 被動「重甲」（V0.47.1）
      var pg = c.plating, gb = h('div', 'lb-char-skill');
      add(gb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'plating', 24), h('b', null, pg.name), pg.en ? h('span', 'dim', pg.en) : null));
      if (pg.desc) add(gb, h('div', 'lb-desc', pg.desc));
      add(gb, statLine([['非法術傷害', '-' + num(pg.taken * 100) + '%'], ['法術傷害', '不變']]));
      add(info, gb);
    }
    if (c.devour) {                                            // 被動「食人巫術」：擊殺時把對方吃掉回血
      var dv = c.devour, vb = h('div', 'lb-char-skill'), vf = [['每次擊殺', '回復生命上限的 ' + num(dv.heal * 100) + '%（' + num(c.stats.hp * dv.heal) + '）' + (dv.time > 0 ? '，' + num(dv.time, 2) + ' 秒內吃完' : '')]];
      add(vb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'devour', 24), h('b', null, dv.name), dv.en ? h('span', 'dim', dv.en) : null));
      if (dv.desc) add(vb, h('div', 'lb-desc', dv.desc));
      if (c.hunger) vf.push(['進食中', '被打死就沒了；吃掉的人數算進「' + c.hunger.name + '」']);
      add(vb, statLine(vf));
      add(info, vb);
    }
    if (c.hunger) {                                            // 被動「無止境的飢餓」（V0.7.2）：同一條命吃掉的人數逐級成長，效果累加，死亡後重置
      var HG = c.hunger, hb = h('div', 'lb-char-skill'), lvRow = h('div', 'lb-hunger-looks');
      add(hb, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'hunger', 24), h('b', null, HG.name), HG.en ? h('span', 'dim', HG.en) : null));
      if (HG.desc) add(hb, h('div', 'lb-desc', HG.desc));
      add(hb, statLine(HG.tiers.map(function (t, i) { return ['第 ' + (i + 1) + ' 級　吃掉 ' + t.at + ' 人', t.desc]; })));
      for (var li = 0; li <= HG.tiers.length; li++) add(lvRow, hungerPreview(c.id, li));
      add(hb, lvRow);
      add(info, hb);
    }
    if (c.pierce) {                                            // 被動「狼之時刻」這一類（V0.9.2）：攻擊無視防禦、自己不會被暈眩
      var pc2 = c.pierce, pb2 = h('div', 'lb-char-skill'), pl2 = [];
      add(pb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', pc2.burnDamage > 0 ? 'hexfire' : 'pierce', 24), h('b', null, pc2.name), pc2.en ? h('span', 'dim', pc2.en) : null));
      if (pc2.desc) add(pb2, h('div', 'lb-desc', pc2.desc));
      if (pc2.armor) pl2.push(['無視護甲', '造成的傷害不會被護甲吸收（一般護甲和硬血甲冑這種特殊護甲條都一樣）']);
      if (pc2.shield) pl2.push(['無視盾牌', '拿在手上的減傷、正面舉盾的減傷與免疫都不算；抓取技能也擋不住']);
      if (pc2.noStun) pl2.push(['不會被暈眩', '任何來源的暈眩都無效（擊退、受擊硬直、被抓住照舊）']);
      if (pc2.burnDamage > 0) pl2.push(['藍黑色火焰', '真的打到人就點著他：' + num(pc2.burnTime) + ' 秒共 ' + num(pc2.burnDamage) + ' 傷害，每 ' + num(pc2.burnTick, 2) + ' 秒燒一次，不看護甲和盾；重複命中只重新計時，不疊加']);      // V0.16
      add(pb2, statLine(pl2));
      add(info, pb2);
    }
    if (c.rally) {                                             // 被動「熱身完畢」這一類（V0.9.2）：致命傷害時不會死
      var ry2 = c.rally, yb2 = h('div', 'lb-char-skill');
      add(yb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'rally', 24), h('b', null, ry2.name), ry2.en ? h('span', 'dim', ry2.en) : null));
      if (ry2.desc) add(yb2, h('div', 'lb-desc', ry2.desc));
      add(yb2, statLine([['發動', '每一條命 ' + ry2.uses + ' 次（重生後補滿）；固定傷害、即死效果一樣擋得住'],
        ['效果', '生命回到上限的 ' + num(ry2.heal * 100) + '%（' + Math.max(1, Math.round(c.stats.hp * ry2.heal)) + '），無敵 ' + num(ry2.invuln) + ' 秒（自己出手也不會提早結束）']]));
      add(info, yb2);
    }
    if (c.rider) {                                             // 被動「夢魘騎士」這一類（V0.11）：騎馬衝撞無視防禦與格擋
      var rd2 = c.rider, rb2 = h('div', 'lb-char-skill'), rl2 = [];
      add(rb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'rider', 24), h('b', null, rd2.name), rd2.en ? h('span', 'dim', rd2.en) : null));
      if (rd2.desc) add(rb2, h('div', 'lb-desc', rd2.desc));
      if (rd2.armor) rl2.push(['無視護甲', '騎馬衝撞的傷害不會被護甲吸收（一般護甲和硬血甲冑這種特殊護甲條都一樣）']);
      if (rd2.shield) rl2.push(['無視盾牌', '騎馬衝撞時，對方拿在手上的減傷、正面舉盾的減傷與免疫都不算']);
      rl2.push(['只有衝撞', '普攻和其他技能照一般規則（護甲照吸收、盾照擋）']);
      add(rb2, statLine(rl2));
      add(info, rb2);
    }
    if (c.pact) {                                              // 被動「契約漏洞」這一類（V0.16）：幾發以內親手殺死抽到的人才解鎖技能
      var pk2 = c.pact, kb2 = h('div', 'lb-char-skill'), lv = pk2.lover;
      add(kb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'pact', 24), h('b', null, pk2.name), pk2.en ? h('span', 'dim', pk2.en) : null));
      if (pk2.desc) add(kb2, h('div', 'lb-desc', pk2.desc));
      add(kb2, statLine([['親手殺死', '魔彈、投擲物、魔彈的火都算自己殺的；別人補掉最後一下不算'],
        ['算一發', '魔彈真的從法陣射出去才算；畫到一半取消、前搖被打斷都不算。主動技能不算發數'],
        ['第 ' + (pk2.shots + 1) + ' 發', '從法陣射出去之後掉頭，穿過所有障礙物追到自己為止：無敵、護甲、不會死的能力都擋不住，也不算任何人的擊殺'],
        [lv + '離開遊戲、被永久淘汰', '重新抽，發數歸零'],
        ['沒有敵方玩家的模式', '喪屍、Boss 模式不觸發詛咒，技能直接解鎖']]));
      add(info, kb2);
    }
    if (c.headless) {                                          // 被動「無頭騎士」這一類（V0.11）：不會被暴擊
      var hd2 = c.headless, hb2 = h('div', 'lb-char-skill');
      add(hb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'headless', 24), h('b', null, hd2.name), hd2.en ? h('span', 'dim', hd2.en) : null));
      if (hd2.desc) add(hb2, h('div', 'lb-desc', hd2.desc));
      add(hb2, statLine([['不會被暴擊', '任何武器的暴擊、「瞄準眉心」的必定暴擊都當成一般命中'], ['頭部裝備', '照樣可以帶；「被暴擊時多受的傷害減半」對這個角色沒有用']]));
      add(info, hb2);
    }
    if (c.domain) {                                            // 被動「保存的使命」這一類（V0.9.5）：出生就有、擊殺再疊，每層幾項數值照比例提高
      var dm2 = c.domain, db2 = h('div', 'lb-char-skill'), pcn = function (v) { return '+' + num(v * 100) + '%'; };
      add(db2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'domain', 24), h('b', null, dm2.name), dm2.en ? h('span', 'dim', dm2.en) : null));
      if (dm2.desc) add(db2, h('div', 'lb-desc', dm2.desc));
      add(db2, statLine([[dm2.stack, '出生 ' + dm2.start + ' 層，每次擊殺 +' + dm2.kill + ' 層，最多 ' + dm2.max + ' 層；死亡後重置'],
        ['每一層', '傷害 ' + pcn(dm2.damage) + '、攻擊速度 ' + pcn(dm2.attackSpeed) + '、移動速度 ' + pcn(dm2.move) + '、生命上限 ' + pcn(dm2.hp) + '、攻擊範圍 ' + pcn(dm2.range)],
        ['生命上限', [1, 2, 3].filter(function (n) { return n <= dm2.max; }).map(function (n) { return n + ' 層 ' + Math.round(c.stats.hp * (1 + dm2.hp * n)); }).join('、') + '（提高的那一刻現有生命也加上同樣的量）'],
        ['攻擊範圍', '近戰揮擊的距離、砸地衝擊波的長度、衝鋒每一錘的距離（技能的圓圈和扇形不變）']]));
      add(info, db2);
    }
    if (c.oath) {                                              // 被動「黑之誓約」這一類（V0.9.5）：每幾層讓每一次攻擊追加一次釘子追擊
      var oa2 = c.oath, ob2 = h('div', 'lb-char-skill');
      add(ob2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'oath', 24), h('b', null, oa2.name), oa2.en ? h('span', 'dim', oa2.en) : null));
      if (oa2.desc) add(ob2, h('div', 'lb-desc', oa2.desc));
      add(ob2, statLine([[oa2.stack, '出生 ' + oa2.start + ' 層，最多 ' + oa2.max + ' 層；死亡後重置'],
        ['釘子追擊', '每 ' + oa2.per + ' 層一次（' + oa2.start + ' 層 ' + CH.pursuits(oa2, oa2.start) + ' 次、' + oa2.max + ' 層 ' + CH.pursuits(oa2, oa2.max) + ' 次）；每根 ' + num(oa2.damage) + ' 傷害，盾擋不住、不暴擊、不擊退'],
        ['觸發', '普通攻擊每一次出手一次（釘在那一下打到的第一個人身上，砸地的衝擊波也算）；技能每一次施放只一次'],
        ['時間', '命中後 ' + num(oa2.delay, 2) + ' 秒第一根，之後每 ' + num(oa2.interval, 2) + ' 秒一根；目標跑到 ' + num(oa2.leash) + ' px 外就落空']]
        .concat(c.relic || (c.sets && c.sets.list.some(function (gs) { return gs.own.some(function (k) { return k && k.mark; }); })) ? [['釘的標記', '留 ' + num(oa2.markTime) + ' 秒。釘子追擊優先飛向被標記的敵人（打中的人自己有標記就釘他，不然改釘 ' + num(oa2.leash) + ' px 內最近的一個），釘在他身上傷害 +' + num(oa2.markBonus * 100) + '%']] : [])));
      add(info, ob2);
    }
    if (c.relic) {                                             // 被動「約定之錘」這一類（V0.10.1）：隔一段時間多幾層，每幾層武器升一階
      var rl2 = c.relic, rb2 = h('div', 'lb-char-skill');
      add(rb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'relic', 24), h('b', null, rl2.name), rl2.en ? h('span', 'dim', rl2.en) : null));
      if (rl2.desc) add(rb2, h('div', 'lb-desc', rl2.desc));
      add(rb2, statLine([[rl2.stack, '每 ' + num(rl2.every) + ' 秒 +「' + (c.domain ? c.domain.stack : '') + '層數 × ' + rl2.per + '」層（1 層 +' + rl2.per + '、' + c.domain.max + ' 層 +' + rl2.per * c.domain.max + '），最多 ' + rl2.max + ' 層；死亡後重置']]
        .concat(rl2.tiers.map(function (rt, ri) { return ['第 ' + (ri + 1) + ' 階「' + rt.name + '」', rt.at + ' 層：' + rt.note]; }))
        .concat([['累加', '升階之後前面幾階的效果都留著']])));
      add(info, rb2);
    }
    if (c.laststand) {                                         // 被動「保存神域的宣告」這一類（V0.10.1）：致命傷害時不會死、自動施放那一招
      var ls2 = c.laststand, lb2 = h('div', 'lb-char-skill'), lsk = CH.skillByUid(c, ls2.uid);
      add(lb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'laststand', 24), h('b', null, ls2.name), ls2.en ? h('span', 'dim', ls2.en) : null));
      if (ls2.desc) add(lb2, h('div', 'lb-desc', ls2.desc));
      add(lb2, statLine([['條件', (c.domain ? '「' + c.domain.stack + '」' : '') + '真正有 ' + ls2.at + ' 層（站在自己的神域裡「視為」的不算）時受到致命傷害；處決類的招式也算'],
        ['效果', '不會死：生命剩 1，馬上展開「' + (lsk ? lsk.name : '') + '」的神域（不等插錘的動作、不看冷卻、不進冷卻）；神域結束以前（' + (lsk ? num(lsk.duration) : '') + ' 秒）生命最少剩 1'],
        ['之後', (c.domain ? c.domain.stack : '') + '降回 ' + ls2.drop + ' 層；每條命 ' + ls2.uses + ' 次']]));
      add(info, lb2);
    }
    if (c.wither) {                                            // 被動「枯朽法術」（V0.9.1）：凋零
      var wi2 = c.wither, wb2 = h('div', 'lb-char-skill');
      add(wb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'wither', 24), h('b', null, wi2.name), wi2.en ? h('span', 'dim', wi2.en) : null));
      if (wi2.desc) add(wb2, h('div', 'lb-desc', wi2.desc));
      add(wb2, statLine([['凋零', '每次命中 +1 層，最多 ' + wi2.max + ' 層，每疊一層重新計時 ' + num(wi2.time) + ' 秒'],
        ['每一層', '對方造成的傷害 −' + num(wi2.dealt * 100) + '%、移速 −' + num(wi2.slow * 100) + '%（' + wi2.max + ' 層 −' + num(wi2.dealt * wi2.max * 100) + '%／−' + num(wi2.slow * wi2.max * 100) + '%）']]));
      add(info, wb2);
    }
    if (c.reclaim) {                                           // 被動「血肉回收」（V0.9.1）：吸收屍體回血
      var rc2 = c.reclaim, rb2 = h('div', 'lb-char-skill');
      add(rb2, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', 'reclaim', 24), h('b', null, rc2.name), rc2.en ? h('span', 'dim', rc2.en) : null));
      if (rc2.desc) add(rb2, h('div', 'lb-desc', rc2.desc));
      add(rb2, statLine([['範圍', '身邊 ' + num(rc2.radius) + ' px 以內的屍體（穿牆），生命沒滿時自動吸收最近的一具'], ['回復', '每一具 ' + num(rc2.heal) + ' 生命，兩次至少隔 ' + num(rc2.interval, 2) + ' 秒'],
        ['屍體', '有人死掉的位置，留 ' + num(rc2.life) + ' 秒（被吸走就沒了；召喚物不留屍體）']]));
      add(info, rb2);
    }
    // ---- V0.9.4（血宴君王這一類）的五個被動：group = 第幾組（只是標記，兩組同時生效）
    var grpTag = function (o) { return o.group ? h('span', 'dim', '第 ' + (o.group === 1 ? '一' : '二') + ' 組') : null; };
    var pcard = function (o, ic, facts) {
      var bx = h('div', 'lb-char-skill');
      add(bx, add(h('div', 'lb-codex-head'), h('span', 'key', '被動'), icon('passive', ic, 24), h('b', null, o.name), o.en ? h('span', 'dim', o.en) : null, grpTag(o)));
      if (o.desc) add(bx, h('div', 'lb-desc', o.desc));
      add(bx, statLine(facts));
      add(info, bx);
    };
    if (c.overflow) pcard(c.overflow, 'overflow', [[c.overflow.shield, '回復超過生命上限的部分，最多 ' + c.overflow.max + '；排在護甲後面、生命前面，所有傷害都擋，不會自己消失'],
      ['有護盾時', '專屬武器的普攻命中讓對方流血：' + num(c.overflow.bleedTime) + ' 秒共 ' + num(c.overflow.bleedDps * c.overflow.bleedTime) + '（固定傷害，再打中重新計時）']]);
    if (c.undying) pcard(c.undying, 'undying', [['觸發', '生命掉到 ' + num(c.undying.at * 100) + '% 以下（本來會打死的那一下也算）'], [c.undying.state, num(c.undying.time) + ' 秒內生命最少剩 1'],
      ['抽血', '半徑 ' + num(c.undying.radius) + ' px 內每名敵人每秒 ' + num(c.undying.dps) + (c.undying.pure ? '（固定傷害）' : '') + (c.undying.walls ? '' : '，穿牆') + '；抽到多少回復多少'], ['冷卻', num(c.undying.cooldown) + ' 秒']]);
    if (c.harvest) pcard(c.harvest, 'harvest', [['血跡', '敵人每受到 ' + num(c.harvest.stainEvery) + ' 傷害留下一灘（誰打的都算），留 ' + num(c.harvest.stainLife) + ' 秒'], ['收割', '走到 ' + num(c.harvest.reach) + ' px 以內 +1 層'],
      ['每一層', '造成的傷害 +' + num(c.harvest.per * 100) + '%，最多 ' + c.harvest.max + ' 層（+' + num(c.harvest.per * c.harvest.max * 100) + '%）'], ['擊殺', '+' + c.harvest.kill + ' 層'], ['死亡', '層數歸零']]);
    if (c.flight) {                                            // 飛行（紅翼蝠王；V0.9.4 夜翼君臨多了落地血爆）
      var fl = c.flight, fb = h('div', 'lb-char-skill'), ff;
      add(fb, add(h('div', 'lb-codex-head'), h('span', 'key', '空白鍵'), icon('cfly', fl.burstRadius > 0 ? 'wing' : 'bat', 24), h('b', null, fl.name), fl.en ? h('span', 'dim', fl.en) : null, grpTag(fl)));
      if (fl.desc) add(fb, h('div', 'lb-desc', fl.desc));
      ff = [['需要', c.passive ? '至少 ' + fl.need + ' 層' + (c.passive.stack || '') + (fl.cost ? '，每次消耗 ' + fl.cost + ' 層' : '（不消耗）') : '沒有條件'], ['冷卻', num(fl.cooldown) + ' 秒'],
        ['距離', '最遠 ' + num(fl.range) + ' px'], ['飛行中', '無視牆與掩體，不會被攻擊到']];
      if (fl.burstRadius > 0) ff.push(['落地血爆', '半徑 ' + num(fl.burstRadius) + ' px，' + num(fl.burstDamage) + ' 傷害' + (fl.burstStun ? '、暈眩 ' + num(fl.burstStun, 2) + ' 秒' : '') + '、擊退；牆擋得住']);
      add(fb, statLine(ff));
      add(info, fb);
    }
    if (c.fury) pcard(c.fury, 'fury', [['所有傷害', '×' + num(c.fury.dealt, 2) + '（固定傷害不加）'], ['每次命中', '攻擊速度 +' + num(c.fury.speed * 100) + '%，最多 ' + c.fury.max + ' 層（+' + num(c.fury.speed * c.fury.max * 100) + '%）；持續傷害的每一跳不算'],
      ['消失', num(c.fury.time) + ' 秒沒有命中']]);
    if (c.investiture) {
      var ivc = CH.has(c.investiture.char) ? CH.get(c.investiture.char) : null;
      pcard(c.investiture, 'investiture', [['觸發', (c.harvest ? c.harvest.stack : '層數') + '疊滿 ' + (c.harvest ? c.harvest.max : '') + ' 層，自動消耗全部層數'], ['目標', '身邊 ' + num(c.investiture.radius) + ' px 內最近的一名敵方玩家' + (c.investiture.walls ? '' : '（穿牆）') + '；沒有人就留著層數，有人走進來才觸發'],
        ['處決', '目標被釘住 ' + num(c.investiture.time, 2) + ' 秒，演出結束時死亡（無視護盾和護甲）'], ['倒戈', '復活時強制變成' + (ivc ? ivc.name : c.investiture.char) + '、和自己同一邊（互相打不到），直到再死一次'],
        ['喪屍模式', '沒有敵方玩家：改成處決最近的一隻喪屍，不會倒戈']]);
    }
    // V0.65（利刃）：國度、非線性移動、坍縮範式、趨同性消耗
    if (c.death && c.death.kind === 'realm') pcard(c.death, 'realm', [['範圍', num(c.death.grow) + ' 秒內擴散到半徑 ' + num(c.death.radius) + ' px，漫過牆壁'], ['持續', num(c.death.duration) + ' 秒，之後從邊緣往內消退'], ['離開後', '每一種效果再持續 ' + num(c.death.linger) + ' 秒'],
      ['混亂', '受到的傷害 +' + num((c.death.taken - 1) * 100) + '%、不能放技能'], ['凋零', c.death.wither + ' 層：傷害 −' + num(c.death.wither * c.death.witherDealt * 100) + '%、移速 −' + num(c.death.wither * c.death.witherSlow * 100) + '%'], ['燃燒／流血', '每秒各 ' + num(c.death.burn) + '／' + num(c.death.bleed) + '（固定傷害）'],
      ['恐懼', '不受控制地往中心跑'], ['破滅', '護甲和護盾每秒各崩解 ' + num(c.death.ruin)], ['腐敗', '受到的治療全部變成傷害'], ['強力緩速', '移速 −' + num(c.death.slow * 100) + '%'], ['對付它', '巫女的清淨事祓清得掉範圍內的部分；免疫負面效果的角色不受影響']]);
    if (c.nonlinear) {
      var nl0 = c.nonlinear, nb = h('div', 'lb-char-skill');
      add(nb, add(h('div', 'lb-codex-head'), h('span', 'key', '空白鍵'), icon('cfly', 'hop', 24), h('b', null, nl0.name), nl0.en ? h('span', 'dim', nl0.en) : null)); add(nb, h('div', 'lb-desc', nl0.desc));
      add(nb, statLine([['距離', '最遠 ' + num(nl0.range) + ' px，無視牆壁；準心在牆裡就退到最近站得下的地方'], ['次數', '最多存 ' + nl0.charges + ' 次，每 ' + num(nl0.regen) + ' 秒回復 1 次'], ['原地的那一個', num(nl0.echo) + ' 秒後才消失：打得到人、也會受傷（同一次範圍攻擊只算一次）'], ['必定暴擊', '出現後 ' + num(nl0.sure) + ' 秒內的第一刀'], ['不能用', '混亂、震懾、暈眩、被釘住或束縛的時候']])); add(info, nb);
    }
    if (c.paradigm) pcard(c.paradigm, 'paradigm', [['寫上一行', '長刀真的打到人；' + num(c.paradigm.time) + ' 秒內沒再命中就全部消失'], ['成立', '寫滿 ' + c.paradigm.need + ' 行'], ['坍縮', '半徑 ' + num(c.paradigm.radius) + ' px：拉向中心、自己生命上限 ' + num(c.paradigm.hpFrac * 100) + '% 的固定傷害'], ['空洞', '半徑 ' + num(c.paradigm.hole) + ' px，留 ' + num(c.paradigm.holeTime) + ' 秒，飛進去的子彈消失（不分敵我）']]);
    if (c.converge) pcard(c.converge, 'converge', [['範圍', num(c.converge.radius) + ' px，不看牆'], ['流失', '生命比例比他高的敵人每秒 ' + num(c.converge.drain * 100) + '%，直到和他相同；不看護甲和護盾，不會致死'], ['回復', '流失的 ' + num(c.converge.heal * 100) + '%'], ['沒有作用', '他滿血的時候']]);
    if (c.death && c.death.kind === 'fog') {
      var db = h('div', 'lb-char-skill');
      add(db, add(h('div', 'lb-codex-head'), h('b', null, '死亡效果：黑霧')));
      add(db, h('div', 'lb-desc', '倒下的地方留下一片黑霧，進去的敵人持續受傷。'));
      add(db, statLine([['範圍', '半徑 ' + num(c.death.radius) + ' px'], ['持續', num(c.death.duration) + ' 秒'], ['傷害', num(c.death.dps) + '/秒']]));
      add(info, db);
    }
    add(box, fullArt ? add(h('div', 'lb-art-col'), fullArt, looks) : looks, info);
    return box;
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
    if (m.casino) return ['最多 ' + m.maxPlayers + ' 人，隨時進出', '沒有時間限制、沒有勝負，不記戰績', '不耗體力，倒下 ' + m.respawn + ' 秒後在外場醒來', '骰子、撲克、輪盤、賽馬、老虎機；下注累積信用，升級開放更多區域', '籌碼只能在遊戲裡用，不能用錢買，也不能換成現實的東西'];      // 賭場（V0.56）
    if (m.story) return ['一到兩個人', '有自己的地圖、角色和對白', '沒有勝負，不記戰績'];      // 劇本模式（V0.13）
    if (m.boss) {                                       // Boss 模式（V0.10）
      f.push('所有玩家同一隊，互相打不到');
      f.push('時限 ' + clock(m.timeLimit) + '，打倒 Boss 就贏');
      f.push('倒下 ' + (m.respawn || CFG.RESPAWN_TIME) + ' 秒後復活，全隊共用 ' + m.boss.revives + ' 次＋每人 ' + m.boss.revivesPer + ' 次；用完而且沒有人站著就輸');
      f.push('人越多，Boss 生命越多');
      return f;
    }
    if (m.heist) {                                      // 偷禮物模式（V0.22）：兩隊對抗
      var hz = m.heist;
      f.push('兩隊對抗，最多 ' + hz.teamMax + ' 對 ' + hz.teamMax + '，隨機分隊，隊友互相打不到');
      f.push('人不夠由電腦補到至少 ' + hz.teamMin + ' 對 ' + hz.teamMin);
      f.push('時間 ' + clock(m.timeLimit) + '，分數高的隊伍贏；平手就延長到下一次得分');
      f.push('小禮物 ' + hz.small + ' 分、大禮物 ' + hz.big + ' 分，每人最多背 ' + hz.carry + ' 個，每個讓你慢 ' + Math.round(hz.slow * 100) + '%');
      f.push('在自己的煙囪旁邊停留，每 ' + hz.deposit + ' 秒送進一個');
      f.push('倒下 ' + m.respawn + ' 秒後在自己的煙囪旁復活，背著的禮物會掉出來');
      f.push('背著禮物時飛行、瞬移、鑽煙囪，禮物會留在原地');
      return f;
    }
    if (m.ctf) {                                        // 奪旗（V0.69）
      var kf = m.ctf;
      f.push('隨機分隊，最多 ' + kf.teamMax + ' 對 ' + kf.teamMax + '；人不夠由電腦補到至少 ' + kf.teamMin + ' 對 ' + kf.teamMin);
      f.push('把對方的旗帶回自己的旗台得 1 分，先拿到 ' + kf.goal + ' 分獲勝；自己的旗不在家就不能得分');
      f.push('時間 ' + clock(m.timeLimit) + '，平手就延長到下一次得分');
      f.push('扛旗慢 ' + Math.round(kf.slow * 100) + '%，全場看得到；倒下、飛起來、瞬移、穿牆都會掉旗');
      f.push('掉在地上的旗：自己人碰到就送回去，' + kf.back + ' 秒沒人碰自己回去');
      f.push('自己的旗台周圍 ' + kf.zone + ' px 每秒回 ' + kf.regen + ' 生命，倒下 ' + m.respawn + ' 秒後在那裡復活');
      return f;
    }
    if (m.clash) {                                      // 團隊擊倒賽（V0.41）
      var kz = m.clash;
      f.push('隨機分隊，最多 ' + kz.teamMax + ' 對 ' + kz.teamMax);
      f.push('目標分數 = 每隊人數 × ' + kz.each + '（3 對 3 是 ' + 3 * kz.each + ' 分）');
      f.push('時間 ' + clock(m.timeLimit) + '，平手就延長到下一次擊倒');
      f.push('人不夠由電腦補到至少 ' + kz.teamMin + ' 對 ' + kz.teamMin + '，兩隊人數永遠一樣' + (PA.SOLO ? '（單機照你選的電腦數量，最少 ' + kz.soloMin + ' 對 ' + kz.soloMin + '）' : ''));
      f.push('倒下 ' + (m.respawn || CFG.RESPAWN_TIME) + ' 秒後在離敵人遠、離隊友近的地方復活');
      f.push('紅隊 ▲ 三角旗、腳下整圈；冰藍隊 ◆ 燕尾旗、腳下四段的圈');
      return f;
    }
    if (m.coop) {                                       // 喪屍模式（V0.9）：合作打電腦，沒有勝負
      f.push('所有玩家同一隊，互相打不到');
      f.push('喪屍一波一波出現，每波更多、更強');
      f.push('倒下 ' + (m.respawn || CFG.RESPAWN_TIME) + ' 秒後復活，全員同時倒下就結束');
      f.push('比撐到第幾波、撐了多久');
      return f;
    }
    if (m.timeLimit) f.push('時間 ' + clock(m.timeLimit));
    if (m.scoreLimit) f.push('先到 ' + m.scoreLimit + ' 次擊殺獲勝');
    else f.push('時間到時擊殺最多的人獲勝');
    if (m.damageMult !== 1) f.push('傷害 ×' + num(m.damageMult, 2));
    if (!m.guns) f.push('角色的槍不帶進場');
    if (!m.skills) f.push('不能用 Q／E／C 技能');
    if (!m.throwables) f.push('沒有投擲物');
    return f;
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
    preview();
    renderPlay();
  }
  // 限時活動的模式（V0.22）：伺服器說沒開就不列出來；開著的排在最前面
  function eventShut(id) { var m = modeOf(id), n = net(); return !!(m && m.event && !(n && n.events && n.events[id])); }
  function curMode() { var m = modeOf(S.mode); return eventShut(S.mode) || (m && m.trial && !(net() && net().testChars)) ? 'ffa' : S.mode; }      // 選過的活動模式關掉了：當作自由混戰（設定不改，活動再開就回來）
  function openModes() { var o = ((PA.MODES && PA.MODES.order) || []).filter(function (id) { return !eventShut(id); }), e = o.filter(function (id) { return modeOf(id).event; }); e = e.concat(o.filter(function (id) { return !modeOf(id).event; })); return net() && net().testChars && PA.MODES.trials ? e.concat(PA.MODES.trials) : e; }      // V0.56：還在製作的模式，只有能用測試用角色的人看得到
  // 劇本模式（V0.13）：演哪一部、幾個人（和暗號）、從哪一場開始——玩到過的才列得出來
  function isStory() { var m = modeOf(S.mode); return !!(m && m.story && PA.Story && PA.STORY); }
  function storySeats() { return PA.SOLO ? 1 : PA.Story.setup.seats; }
  function storyRow(label, id, list, cur, fn) {
    var f = h('div', 'lb-field'), row = h('div', 'lb-row'); row.id = id;
    add(f, h('div', 'lb-label', label), row);
    list.forEach(function (o) { var b = btn('lb-opt' + (o[0] === cur ? ' on' : ''), o[1], function () { fn(o[0]); PA.Story.store(); renderPlay(); }); b.setAttribute('data-v', String(o[0])); add(row, b); });
    return f;
  }
  function storyFields(root) {
    var D = PA.STORY, U = PA.Story.setup, s = D.get(S.script), g = PA.Story.progress(s.id), two = storySeats() === 2 && !s.solo, f;
    f = storyRow('劇本', 'lobby-scripts', D.ORDER.map(function (id) { return [id, D.get(id).name]; }), S.script, function (id) { S.script = id; U.at = ''; preview(); });
    add(f, add(h('div', 'lb-info'), h('div', null, s.blurb), h('div', 'lb-facts', s.note), g.whole ? h('div', 'lb-facts', '已完成') : null)); add(root, f);

    if (s.solo) { /* 只能一個人玩（V0.70）：沒有人數和暗號 */ } else if (!PA.SOLO) {
      f = storyRow('人數', 'lobby-seats', [[1, '一個人'], [2, '兩個人']], U.seats, function (n) { U.seats = n; });
      if (two) {
        var inp = h('input', 'lb-input'), row = h('div', 'lb-row'); inp.id = 'lobby-code'; inp.type = 'text'; inp.maxLength = 12; inp.placeholder = '暗號（可以不填）'; inp.value = U.code; inp.autocomplete = 'off'; inp.setAttribute('aria-label', '暗號');
        inp.addEventListener('input', function () { U.code = inp.value.trim().slice(0, 12); PA.Story.store(); });
        row.style.marginTop = '.4em'; add(f, add(row, inp));
        add(f, h('div', 'lb-info', '兩個人填一樣的暗號，就會進到同一間。不填的話，會和下一位也選兩個人的玩家一起。'));
      }
      add(root, f);
    } else if (!PA.SOLO.standalone) add(root, h('div', 'lb-note', '單機模式只能一個人玩。兩個人一起要回到線上的版本。'));

    var seen = s.scenes.filter(function (q, i) { return i > 0 && g.sc.indexOf(q.id) >= 0; }).map(function (q) { return [q.id, q.name]; });
    if (!seen.some(function (q) { return q[0] === U.at; })) U.at = '';
    if (seen.length) {
      f = storyRow('從哪裡開始', 'lobby-scenes', [['', '從頭開始']].concat(seen), U.at, function (id) { U.at = id; });
      add(f, h('div', 'lb-info', '玩到過的地方都可以接著玩，找到的文件會帶著。從頭開始的話，文件要重新找。' + (two ? '兩個人玩的時候，從先進去的那一位選的地方開始。' : ''))); add(root, f);
    }
    if (s.plain) return;      // 沒有「結尾過場」的選項（V0.70）
    var C = D.CLOSING; f = storyRow(C.name, 'lobby-closing', C.list, PA.Settings.data.ending, function (v) { PA.Settings.set('ending', v); });
    if (C.tips[PA.Settings.data.ending]) { var tip = h('span', 'lb-facts lb-tip', C.tips[PA.Settings.data.ending]); tip.id = 'lobby-closing-tip'; add(f.lastChild, tip); }      // 放在按鈕旁邊：手機上下面那行可能被固定在底部的「開始」蓋住
    add(f, h('div', 'lb-info', C.note)); add(root, f);
  }
  // Boss 模式（V0.10）打哪一隻：'' = 每一場隨機
  function setBoss(id) {
    var M = modeOf('boss');
    S.boss = M && M.boss.list.indexOf(id) >= 0 ? id : '';
    try { if (PA.Settings && PA.Settings.set) PA.Settings.set('boss', S.boss); } catch (e) { /* ignore */ }
    renderPlay();
  }
  function bossField(m) {
    var f = h('div', 'lb-field'); add(f, h('div', 'lb-label', 'Boss'));
    var row = h('div', 'lb-row'); row.id = 'lobby-bosses';
    [''].concat(m.boss.list).forEach(function (id) {
      var b = btn('lb-opt' + (id === S.boss ? ' on' : ''), id ? CH.get(id).name : '隨機', function () { setBoss(id); });
      b.setAttribute('data-boss', id); add(row, b);
    });
    add(f, row);
    var info = h('div', 'lb-info'); info.id = 'lobby-boss-info';
    if (S.boss) {
      var c = CH.get(S.boss), B = c.boss;
      add(info, h('div', null, B.epithet + '：' + B.brief));
      add(info, h('div', 'lb-facts', '生命 ' + num(c.stats.hp) + '（一個人），每多一名玩家 +' + Math.round(m.boss.perPlayer * 100) + '% · ' + B.phases.map(function (p, i) { return (i ? '剩 ' + Math.round(p.at * 100) + '% ' : '') + '「' + p.name + '」'; }).join(' → ')));
      B.tips.forEach(function (t) { add(info, h('div', 'lb-facts', '・' + t)); });
    } else add(info, h('div', null, '每一場隨機一隻，不會連續兩場都一樣。' + (PA.SOLO ? '' : '指定 Boss 的話，會加入打同一隻 Boss 的房間。')));
    add(f, info);
    return f;
  }
  function setMap(id) {
    if (id && !(PA.MAPS && PA.MAPS.byId && PA.MAPS.byId[id])) return;
    S.map = id || '';
    try { if (PA.Settings && PA.Settings.set) PA.Settings.set('map', S.map); } catch (e) { /* ignore */ }
    preview();
    renderPlay();
  }
  function preview() { var N = net(); try { if (N && N.previewMap) N.previewMap(isStory() ? PA.STORY.get(S.script).map : (modeOf(curMode()) || {}).map || S.map || 'ruins'); } catch (e) { /* ignore */ } }

  function chip(kind, id, name, key) {
    var c = h('span', 'lb-chip');
    if (key) add(c, h('span', 'key', key));
    if (id) add(c, icon(kind, id, 20));
    add(c, h('span', id ? null : 'dim', name));
    return c;
  }
  function skillChip(cc, k, i) { return k.kind === 'weapon' ? chip('skill', k.ref, k.name, SKILL_KEYS[i]) : chip('cskill', cc.id + ':' + (k.uid !== undefined ? k.uid : i), k.name, SKILL_KEYS[i]); }
  function summary(d) {
    var box = h('div', 'lb-sum'), cc = CH.get(d.c);
    if (cc) {
      add(box, chip('char', cc.id, cc.name));
      charWeapons(cc).forEach(function (w) {                  // 武器後面接著跟著它的技能（V0.7.1）
        add(box, chip('weapon', w.id, w.name));
        ((cc.weaponSkills && cc.weaponSkills[w.id]) || []).forEach(function (k, i) { if (k) add(box, skillChip(cc, k, i)); });
      });
      (cc.skills || []).forEach(function (k, i) { if (k) add(box, skillChip(cc, k, i)); });
      if (cc.sets) cc.sets.list.forEach(function (gs) { gs.own.forEach(function (k, i) { if (k) add(box, skillChip(cc, k, i)); }); });      // 兩套技能組（V0.8）
      if (cc.covenant) add(box, chip('weapon', 'covenant', cc.covenant.name, '右鍵'));      // 盟約（V0.33）
      if (cc.aux) add(box, chip('cskill', cc.id + ':' + cc.aux.uid, cc.aux.name, CH.auxKey || 'V'));
      if (cc.ult) add(box, chip('cskill', cc.id + ':' + cc.ult.uid, cc.ult.name, CH.ultKey || 'R'));
      if (cc.guise) add(box, chip('cskill', cc.id + ':' + cc.guise.uid, cc.guise.name, CH.mountKey || 'X'));      // 穿上（V0.17）
      if (cc.mount) add(box, chip('cskill', cc.id + ':' + cc.mount.uid, cc.mount.name, CH.mountKey || 'X'));      // 騎乘（V0.11）
    }
    add(box, chip('throw', d.t, d.t && TH[d.t] ? TH[d.t].name : '不帶投擲物'));
    ['h', 'b', 'x'].forEach(function (slot) { var id = d.e && d.e[slot]; if (id && EQ[id]) add(box, chip('equip', id, EQ[id].name)); });
    return box;
  }

  function renderPlay() {
    var root = el.play; if (!root) return;
    clear(root);
    var m = modeOf(curMode()), i;
    if (m && m.story && !PA.Story && PA.Packs && !PA.Packs.has(PA.Packs.ofMode(m.id))) PA.Packs.ready(PA.Packs.ofMode(m.id), function (ok) { if (ok) PA.Lobby.refresh(); });      // 劇本的程式選到這個模式才載
    if (PA.SOLO && PA.SOLO.setMode) PA.SOLO.setMode(curMode());      // V0.32：單機的「對手難度」「隊友難度」哪一個用得到

    // 模式
    var f1 = h('div', 'lb-field'); add(f1, h('div', 'lb-label', '遊戲模式'));
    var row = h('div', 'lb-row'); row.id = 'lobby-modes';
    openModes().forEach(function (id) {
      var ev = PA.MODES.get(id).event, b = btn('lb-opt' + (id === curMode() ? ' on' : '') + (ev ? ' event' : ''), ev ? null : modeName(id), function () { setMode(id); });
      if (ev) add(b, h('span', 'ev', ev.name), h('span', null, modeName(id)));      // 限時活動（V0.22）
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
    if (m && m.boss) add(root, bossField(m));

    // 劇本模式（V0.13）：地圖、角色都固定，所以地圖、配置（和單機的電腦對手）都不列
    var play = isStory(), so = $('solo-opts'); if (so) so.classList.toggle('hidden', play);
    if (PA.HUD && PA.HUD.joinLabel) PA.HUD.joinLabel(play ? '開始' : null);
    var go = $('choose'); if (go) go.classList.toggle('hidden', play);      // V0.55：劇本的角色是固定的，跳過選角
    if (play) { storyFields(root); return; }

    // 地圖
    if (m && m.map) {                                    // 模式專用的地圖（V0.22）：不能選
      var fm = h('div', 'lb-field'), md = PA.MAPS.get(m.map); add(fm, h('div', 'lb-label', '地圖'), h('div', 'lb-info', md.name + '：' + md.W + ' × ' + md.H + ' 格' + (m.casino ? '，六層樓，走到哪一層才載入哪一層。' : '，左右對稱，紅隊的煙囪在最左邊、冰藍隊的在最右邊，中央是大聖誕樹。'))); add(root, fm);
    }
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
    add(f2, mi); if (!(m && m.map)) add(root, f2);

    // 出戰的角色（V0.55：在選角畫面換；存好的配置也可以從這裡套用）
    var now = current(), saved = same(now, activeData());
    var f3 = h('div', 'lb-field'); add(f3, h('div', 'lb-label', '出戰的角色'), summary(now));
    var row3 = h('div', 'lb-row lb-from');
    var sel = h('select', 'lb-select'); sel.id = 'lobby-active'; sel.setAttribute('aria-label', '套用存好的配置');
    if (!saved) { var none = h('option', null, '套用存好的配置…'); none.value = ''; add(sel, none); }
    for (i = 0; i < S.presets.length; i++) { var o = h('option', null, (i + 1) + '. ' + S.presets[i].name); o.value = String(i); add(sel, o); }
    sel.value = saved ? String(S.active) : '';
    sel.addEventListener('change', function () { if (sel.value !== '') setActive(parseInt(sel.value, 10) || 0); });
    add(row3, sel, btn('lb-btn ghost2', '編輯配置', function () { S.sel = S.active; showTab('loadout'); }));
    add(f3, row3);
    if (S.presets[S.active]) {
      var notes = limits(CH.get(now.c), m).map(function (t) { return t + '。'; });
      if (saved && S.source === 'server' && syncedSlot() === null) notes.push('這組配置有還沒儲存的變更：這一場會照畫面上的內容出戰，但還沒存進玩家資料。');
      var sn = storageNote(); if (sn) notes.push(sn);
      if (notes.length) { var nb = h('div', 'lb-note'); nb.id = 'lobby-mode-note'; notes.forEach(function (t) { add(nb, h('div', null, t)); }); add(f3, nb); }
    }
    add(root, f3);
  }

  // 這個角色在這個模式的限制（選角畫面、大廳都用這一份）
  function limits(cc, m) {
    var out = [], alone = !!m && !m.coop && !m.teams;
    if (!cc || !m) return out;
    var all = charWeapons(cc), used = modeWeapons(cc, m);
    var gone = all.filter(function (w) { return used.indexOf(w) < 0; }).map(function (w) { return w.name; });
    if (gone.length) out.push('這個模式不能用槍：' + gone.join('、') + '不會帶進場' + (used.length && all.indexOf(used[0]) < 0 ? '，改用' + used[0].name : ''));
    if (!m.skills) out.push('這個模式不能用 Q／E／C 技能');
    if (!m.throwables) out.push('這個模式沒有投擲物');
    if (alone) (cc.allSkills || []).forEach(function (k) {
      if (k && k.kind === 'sortie') out.push('「' + k.name + '」需要隊友，這個模式用不到');
      if (k && k.kind === 'podium') out.push('這個模式沒有隊友，演奏只對自己有效、數值減半');
    });
    return out;
  }

  function setActive(i) {
    if (i < 0 || i >= S.presets.length) return;
    S.active = i; S.activeLocal = true;
    choose(activeData()); seenActive();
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

    // 角色：選一個；外觀、數值、武器、被動和主動技能都跟著角色
    var g0 = group('角色', '每個角色有固定的武器、數值、被動和主動技能（按 Q／E／C 施放，數量看角色）'), r0 = h('div', 'lb-chars');
    g0.id = 'lo-chars';
    charList().forEach(function (c) {
      var b = btn('lb-card lb-char' + (d.c === c.id ? ' on' : ''), null, function () { edit(function (x) { x.c = c.id; }); });
      b.setAttribute('data-slot', 'c'); b.setAttribute('data-id', c.id);
      var keysOf = function (list) { return (list || []).map(function (k, i) { return k ? SKILL_KEYS[i] + '：' + k.name : ''; }).filter(Boolean); };
      var ks = keysOf(c.skills), wl = [];
      if (c.weaponSkills) charWeapons(c).forEach(function (w) { var wk = keysOf(c.weaponSkills[w.id]); if (wk.length) wl.push(w.name + '　' + wk.join('　')); });   // 技能跟著武器變的角色：一把武器一行
      add(b, artOf(c, 'bust') || charPreview(c.id, c.look && c.look.tall && c.look.head === 'veil' ? 64 : 48), h('span', 'lb-card-name', c.name), c.title ? h('span', 'lb-card-sub lb-title', '「' + c.title + '」') : null, roleTags(c), h('span', 'lb-card-sub', charWeapons(c).map(function (w) { return w.name + (c.stageLocks && c.stageLocks.hasOwnProperty(w.id) && c.craving ? '（🔒' + stageName(c.craving, c.stageLocks[w.id]) + '解鎖）' : ''); }).join('、') || '拳頭'));      // V0.12：要升階才能用的武器標出來
      if (c.sets) c.sets.list.forEach(function (gs, gsi) {      // 兩套技能組（V0.8）：一套一行；V0.12：要升階才換得過去的那一套標出來
        var gk = keysOf(gs.own);
        if (gk.length) wl.push(gs.name + (gsi > 0 && c.sets.lockStage > 0 && c.craving ? '（🔒' + stageName(c.craving, c.sets.lockStage) + '解鎖）' : gsi > 0 && c.sets.lockTears > 0 ? '（🔒' + c.sets.lockTears + ' 層淚水）' : '') + '　' + gk.join('　'));
      });
      if (c.covenant) wl.push('右鍵：' + c.covenant.name);
      if (c.aux) wl.push((CH.auxKey || 'V') + '：' + c.aux.name);
      if (c.ult) wl.push((CH.ultKey || 'R') + '：' + c.ult.name);
      if (c.guise) wl.push((CH.mountKey || 'X') + '：' + c.guise.name);      // 穿上（V0.17）
      if (c.vehicle && c.vehicle.boost) wl.push('空白鍵：' + c.vehicle.boost.name);      // 全速（V0.64）
      if (c.slide) wl.push('空白鍵：' + c.slide.name);                        // 滑步（V0.43）
      if (c.mount) wl.push((CH.mountKey || 'X') + '：' + c.mount.name);      // 騎乘（V0.11）
      wl.forEach(function (line) { add(b, h('span', 'lb-card-sub', line)); });
      // V0.12：有註解的被動（角色資料的 note）自己一行，註解直接放在名稱正下方（字比較大、粗體、有底色）；其他的照舊列在同一行
      var lp = lurePassives(c), noted = lp.filter(function (x) { return !!x.note; });
      var pas = [c.passive, c.resist, c.war, c.plating, c.devour && !c.hunger ? c.devour : null, c.hunger, c.curse, c.shade, c.wither, c.reclaim, c.pierce, c.rally, c.domain, c.oath, c.relic, c.laststand, c.rider, c.headless, c.pact, c.flay, c.scales, c.omen, c.terror, c.gifts, c.offering, c.sense, c.hell, c.luck, c.ties, c.foresee, c.fickle, c.mask, c.grace, c.moths, c.tears, c.wyrm, c.dragonkin, c.dragonscale, c.frontArmor, c.positronic, c.doctrine, c.triage, c.warplate, c.seethe, c.reversal, c.serene, c.strings, c.moonstone, c.calmfield, c.death && c.death.name ? c.death : null, c.nonlinear, c.paradigm, c.converge].concat(lp.filter(function (x) { return !x.note; })).filter(Boolean).map(function (x) { return x.name; });
      add(b, h('span', 'lb-card-sub', ks.length ? ks.join('　') : (wl.length ? '' : (c.test ? '沒有主動技能' : '主動技能：無'))), c.passive ? h('span', 'lb-card-sub', '被動：' + c.passive.name) : (pas.length && (lp.length || c.curse || c.shade || c.wither || c.reclaim || c.pierce || c.rally || c.domain || c.oath || c.relic || c.laststand || c.rider || c.headless || c.pact || c.terror || c.offering || c.ties || c.moths || c.fickle || c.wyrm || c.frontArmor || c.positronic || c.doctrine || c.warplate || c.serene || c.moonstone || c.paradigm || (c.resist && c.resist.anchor)) ? h('span', 'lb-card-sub', '被動：' + pas.join('、')) : null));
      noted.forEach(function (x) { add(b, h('span', 'lb-card-sub', '被動：' + x.name), nameNote(x, 'card')); });
      add(r0, b);
    });
    add(g0, r0);
    var curC = CH.get(d.c);
    if (curC) { var cd0 = charDetail(curC); cd0.id = 'lo-char-detail'; add(g0, cd0); }
    add(main, g0);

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
      if (slot === 'b' && curC && curC.noArmor) { add(line, h('span', 'dim', '鎖住：' + curC.name + '不能裝備護甲')); add(g5, line); return; }      // V0.68
      add(cards, card('e' + slot, '', 'equip', '不裝', null, !d.e[slot], function () { edit(function (x) { x.e[slot] = null; }); }));
      Object.keys(EQ).forEach(function (id) {
        if (EQ[id].slot !== slot) return;
        add(cards, card('e' + slot, id, 'equip', EQ[id].name, null, d.e[slot] === id, function () { edit(function (x) { x.e[slot] = id; }); }));
      });
      add(line, cards); add(g5, line);
      if (d.e[slot] && EQ[d.e[slot]]) add(g5, h('div', 'lb-desc', EQ[d.e[slot]].name + '：' + EQ[d.e[slot]].desc));
    });
    add(main, g5);
    add(main, h('div', 'lb-fair', '所有角色、裝備和投擲物一開始就全部開放，每個人能選的清單完全相同，沒有任何付費或解鎖才有的戰鬥加成。'));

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

    // 武器與武器技能：武器固定跟著角色、不能自己選；沒有角色在用的先保留，之後的新角色會用到
    var melee = [], guns = [], none = '目前沒有角色使用';
    W.forEach(function (w) {
      if (!listable(w) || (w.type !== 'melee' && w.type !== 'gun')) return;
      var who = weaponUsers(w.id).join('、') || none;
      if (w.type === 'melee') melee.push([nameCell('weapon', w.id, w.name), who, w.damage, num(1 / w.cooldown) + ' 下/秒', w.range + ' px', w.arc + '°', w.knockback,
        (w.stun || (w.tail && w.tail.stun)) > 0 ? num(w.stun || w.tail.stun, 2) + ' 秒' : '無', w.chain ? w.chain.length + ' 段' : '無', pct(critOf(w)), '×' + num(w.moveMult, 2), w.trait || '']);
      else guns.push([nameCell('weapon', w.id, w.name), who, w.pellets > 1 ? w.damage + ' × ' + w.pellets : w.damage, num(1 / w.cooldown) + ' 發/秒',
        w.auto ? '全自動' : '半自動', w.range + ' px', w.mag, w.reserve, num(w.reload) + ' 秒', pct(critOf(w)), '×' + num(w.moveMult, 2), w.trait || '']);
    });
    var wt = h('div', 'lb-group-title', '武器資料'); add(wt, h('span', 'dim', '武器跟著角色走，不能自己選、地上也撿不到；沒有角色使用的先保留，之後的新角色會用到'));
    add(root, wt);
    add(root, h('div', 'lb-group-title', '近戰武器（' + melee.length + '）'));
    add(root, table(['武器', '使用的角色', '傷害', '攻擊速度', '距離', '角度', '擊退', '暈眩', '連段', '暴擊率', '移動', '特性'], melee));
    add(root, h('div', 'lb-group-title', '遠程武器（' + guns.length + '）'));
    add(root, table(['武器', '使用的角色', '傷害', '射速', '射擊方式', '射程', '彈匣', '備彈', '裝填', '暴擊率', '移動', '特性'], guns));

    var st = h('div', 'lb-group-title', '武器技能（' + SKILL_IDS.length + '）'); add(st, h('span', 'dim', '原本跟著武器的技能，資料保留；角色可以把它們放進 Q／E／C'));
    add(root, st);
    var sg = h('div', 'lb-codex-cards'); sg.id = 'codex-skills';
    SKILL_IDS.forEach(function (id) {
      var k = SK[id]; if (!k) return;
      var c = h('div', 'lb-codex-card');
      add(c, add(h('div', 'lb-codex-head'), icon('skill', id, 24), h('b', null, k.name), h('span', 'dim', k.en), h('span', 'dim', '（' + (skillUsers(id).join('、') || none) + '）')));
      add(c, h('div', 'lb-desc', k.desc)); add(c, statLine(skillStats(k)));
      add(sg, c);
    });
    add(root, sg);

    add(root, h('div', 'lb-group-title', '共通規則'));
    var rules = [];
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
    else add(body, table(['#', '玩家', '稱號', '等級', '擊殺', '死亡', 'K/D', '最高連殺', '場數', '勝場', '最高波數'], rows.map(function (r, i) {
      return { cls: i === meIdx ? 'me' : null,
        cells: [r.rank, r.name, r.title || '', r.level, r.kills, r.deaths, num(r.kd, 2), r.bestStreak, r.matches, r.wins, r.bestWave || 0] };
    })));

    add(body, h('div', 'lb-group-title', '最近的比賽'));
    var ms = Array.isArray(res.matches) ? res.matches : [];
    if (!ms.length) add(body, h('div', 'lb-empty', '還沒有打完的比賽。'));
    else add(body, table(['時間', '模式', '地圖', '結束原因', '時長', '勝者', '人數'], ms.map(function (m) {
      if (m.mode === 'boss') return [dateText(m.endedAt), modeName(m.mode), mapName(m.map), REASONS[m.reason] || '', clock(m.duration), m.reason === 'slain' ? '全隊獲勝' : '挑戰失敗', Array.isArray(m.players) ? m.players.length : ''];      // V0.10
      var coop = m.wave > 0 || m.reason === 'wiped';                     // 喪屍模式（V0.9）：勝者那一欄寫撐到第幾波
      return [dateText(m.endedAt), modeName(m.mode), mapName(m.map), REASONS[m.reason] || '', clock(m.duration), coop ? '撐到第 ' + (m.wave || 0) + ' 波' : (m.winner || '（沒有勝者）'), Array.isArray(m.players) ? m.players.length : ''];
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
      statBox('遊玩時間', playTime(p.playSeconds)), statBox('場數', p.matches), statBox('勝場', p.wins), statBox('最高波數', p.bestWave || 0));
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
      if (modeOf('boss') && modeOf('boss').boss.list.indexOf(sd.boss) >= 0) S.boss = sd.boss;
      if (typeof sd.map === 'string' && PA.MAPS && PA.MAPS.byId && PA.MAPS.byId[sd.map]) S.map = sd.map;

      var local = readLocal();
      if (local) {
        S.presets = sanitize(local.list); S.localTouched = !!local.touched;
        S.active = Number.isInteger(local.active) ? local.active : 0;
      } else S.presets = sanitize(null);
      clampIdx(); S.sel = S.active; S.pick = readPick(); seenActive();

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
        // 之前存的配置如果選了測試用角色，載入時因為開關還沒開被換成別的角色，這裡重新讀一次把它拿回來。
        N.on('caps', function () {
          var n = net(), loc = readLocal();
          if (S.source === 'server' && n && n.profile) { if (!S.dirty) adoptServer(n.profile); }
          else if (loc) { S.presets = sanitize(loc.list); clampIdx(); seenActive(); }
          refreshPanes();
        });
        N.on('admin', function () { refreshPanes(); });      // V0.36.2：管理員驗證通過（或失效）：神父的擁有者專屬被動跟著出現（或收起來）
        N.on('status', function () {
          // Net 每次量延遲都會發 'status'：只有連線狀態或資料庫狀態真的變了才重畫
          var n = net(), key = n ? n.status + '|' + n.db : '';
          if (key === S.netKey) return;
          S.netKey = key;
          if (S.tab === 'board') { if (S.boardState === 'offline' || S.boardState === 'error' || (n && n.status !== 'online')) loadBoard(); }
          else refreshPanes();
        });
      }
      // 在設定視窗改了「結尾過場」（V0.13）：劇本的選項跟著變
      if (PA.Settings && PA.Settings.on) PA.Settings.on(function (key) { if (key === 'serpentView' && inited) showTab(S.tab); });      // 側視角試做：切換後重畫預覽和頭像
      if (PA.Settings && PA.Settings.on) PA.Settings.on(function (key) { if (key === 'ending' && S.tab === 'play' && isStory()) renderPlay(); });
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
      var d = current();
      var out = { mode: curMode(), map: (modeOf(curMode()) || {}).map ? '' : S.map, boss: S.mode === 'boss' ? S.boss : '', loadout: d, slot: same(d, activeData()) ? syncedSlot() : null };
      if (isStory()) { out.map = ''; out.story = PA.Story.join(S.script, storySeats()); }      // 劇本（V0.13）
      return out;
    },

    // V0.55 給選角畫面（pick.js）用的
    current: current, gearOf: gearOf, choose: choose,
    refresh: function () { if (S.tab === 'play') renderPlay(); else if (S.tab === 'loadout') renderLoadout(); else if (S.tab === 'codex') renderCodex(); },
    chars: charList, weapons: charWeapons, limits: limits, detail: charDetail, roleTags: roleTags, mode: function () { return modeOf(curMode()); },
    where: function () { var m = modeOf(curMode()); return m ? m.name + '　' + (m.map ? mapName(m.map) : S.map ? mapName(S.map) : '不指定地圖') : ''; },

    showTab: showTab,
    get tab() { return S.tab; },
    debug: function () { return { source: S.source, dirty: S.dirty, active: S.active, sel: S.sel, presets: JSON.parse(JSON.stringify(S.presets)), boardState: S.boardState, sort: S.sort }; }
  };
})();
