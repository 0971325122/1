/*
 * PIXEL ARENA - 鍵盤與滑鼠
 * WASD 移動、Shift 衝刺、R 裝填、Q / E / C 角色的主動技能（V0.7 起；要蓄力的技能按住蓄力、放開發動）、
 * 空白鍵 角色的飛行（V0.5.4，吸血鬼的紅翼蝠王）、G 投擲、1~9 與滾輪換武器（角色有幾把就換幾把；魔彈射手瞄準時滾輪改成轉法陣，V0.27.1）、F 互動（補給箱）、Tab 排行榜、Esc 設定、
 * 滑鼠瞄準、左鍵攻擊/射擊、右鍵特殊操作（舉盾、狙擊穩定瞄準、輕拋投擲物、蓄力中取消）。
 * V0.4 改鍵：技能第二欄 F → E，互動 E → F。V0.7：V 鍵（V0.4 ~ V0.6 的角色專屬技能）拿掉，那個技能搬到 Q。
 * V0.8：V = 角色的附屬技能（巫妖的空間巫術）、X = 換技能組（有兩套技能的角色）；沒有的角色按了沒反應。
 * V0.42：滑鼠中鍵或 Z = 標記、輪盤，T = 回覆（三個都能在設定改；做什麼在 orders.js）。輪盤開著的時候準心停在原地、普攻停住，角色照常移動。
 * 手機觸控在 touch.js：它的位元在 sample() 併進來，瀏覽器在觸控後模擬出來的滑鼠事件在這裡忽略。
 */
(function () {
  'use strict';
  var PA = window.PA, IN = PA.CFG.IN;
  var keys = {}, mouse = { x: 0, y: 0, left: false, right: false, inside: false }, raw = { x: 0, y: 0 };      // raw：滑鼠真正在哪裡（V0.42：輪盤開著的時候 mouse 停住）
  // 按一下就放開也至少送出一步（不然 30Hz 取樣可能漏掉很短的按鍵）
  var latch = { fire: false, k1: false, k2: false, k3: false, k4: false, k5: false, kx: false, kr: false, thr: false, alt: false };
  var handlers = {};
  var enabled = false;

  function emit(name, a) { return handlers[name] ? handlers[name](a) : undefined; }
  // 這個滑鼠事件其實是手指（瀏覽器模擬的），或是點在觸控按鈕上：交給 touch.js，不當成滑鼠操作
  function fromTouch(e) {
    var T = PA.Touch;
    if (e && e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return true;
    return !!T && (T.recentTouch() || T.owns(e && e.target));
  }
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }

  var GAME_KEYS = {
    KeyW: 1, ArrowUp: 1, KeyS: 1, ArrowDown: 1, KeyA: 1, ArrowLeft: 1, KeyD: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1,
    KeyQ: 1, KeyF: 1, KeyC: 1, KeyG: 1, KeyE: 1, KeyR: 1, Tab: 1, Space: 1, KeyV: 1, KeyX: 1, Enter: 1, NumpadEnter: 1
  };

  // V0.36：自己的角色有 kind 'erase' 的技能（神父的 Shift+Delete）才有用：照它在第幾格，當成按了 Q / E / C
  function eraseKey() {
    var c = PA.Net && PA.Net.char, s = c && c.skills, i;
    for (i = 0; s && i < 3; i++) if (s[i] && s[i].kind === 'erase') { if (i === 0) latch.k1 = true; else if (i === 1) latch.k2 = true; else latch.k3 = true; return true; }
    return false;
  }
  function onKeyDown(e) {
    if (PA.Console && PA.Console.key(e, typing(e), enabled)) return;      // V0.36.2：神父的控制台（～）和管理員參考書（P）；輸入文字時不觸發
    if (PA.Orders && !typing(e) && !e.repeat && PA.Orders.key(e.code, true, enabled)) { e.preventDefault(); return; }      // V0.42：標記、輪盤、回覆（設定裡改按鍵的時候也在這裡）
    if (PA.Pick && PA.Pick.key(e, typing(e))) { e.preventDefault(); return; }      // V0.55：選角畫面的方向鍵、Enter、Esc
    if (e.code === 'Escape') { emit('menu'); return; }
    if (typing(e) || !enabled) return;
    if (GAME_KEYS[e.code] || /^Digit[1-9]$/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    keys[e.code] = true;
    if (e.code === 'KeyQ') latch.k1 = true;
    else if (e.code === 'KeyE') latch.k2 = true;
    else if (e.code === 'KeyC') latch.k3 = true;
    else if (e.code === 'Delete' && e.shiftKey && eraseKey()) e.preventDefault();      // V0.36：真的按 Shift+Delete = 放出那一格技能（神父的 Shift+Delete）
    else if (e.code === 'Space') { latch.k5 = true; emit('next'); }
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') emit('next');      // 劇本：空白鍵、Enter = 台詞往下、翻頁
    else if (e.code === 'KeyV') { latch.k4 = true; emit('aux'); }      // V0.21：會叫出選單的附屬技能（鑽煙囪）看這個事件
    else if (e.code === 'KeyX') latch.kx = true;
    else if (e.code === 'KeyG') latch.thr = true;
    else if (e.code === 'KeyR') { latch.kr = true; emit('reload'); }    // R：裝填，也是終結技（V0.8.1；兩個都送，伺服器看角色有沒有）
    else if (e.code === 'KeyF') emit('use');
    else if (e.code === 'KeyH') emit('tinker');     // V0.58：賭場，同一個地方的第二件事
    else if (e.code === 'KeyN') emit('member');     // V0.56：賭場的會員卡
    else if (e.code === 'KeyM') emit('map');        // V0.56：賭場的大地圖
    else if (e.code === 'Tab') emit('board', true);
    else if (/^Digit[1-9]$/.test(e.code)) emit('weapon', +e.code.charAt(5) - 1);
    else if (/^Numpad[1-9]$/.test(e.code)) emit('weapon', +e.code.charAt(6) - 1);
  }
  function onKeyUp(e) {
    keys[e.code] = false; if (PA.Orders && PA.Orders.key(e.code, false, enabled)) return;
    if (e.code === 'Tab') emit('board', false);
  }
  // 這一下滾了幾格（往下 = 正）。wheelDelta 每一格固定 120，不受系統「一次捲幾行」影響；觸控板會是小數。沒有的瀏覽器照 deltaY 換算
  function notches(e) {
    var d = e.deltaY || e.deltaX || 0, w = Math.abs(e.deltaY ? e.wheelDeltaY || 0 : e.wheelDeltaX || 0), n = w ? w / 120 : Math.abs(d) / (e.deltaMode === 1 ? 3 : (e.deltaMode === 2 ? 1 : 100));
    return (d < 0 ? -1 : 1) * Math.min(6, n);
  }
  function clear() {
    keys = {}; mouse.left = mouse.right = false;
    latch.fire = latch.k1 = latch.k2 = latch.k3 = latch.k4 = latch.k5 = latch.kx = latch.kr = latch.thr = latch.alt = false;
    emit('board', false);
  }

  PA.Input = {
    mouse: mouse, raw: raw,
    on: function (name, f) { handlers[name] = f; },
    emit: emit,                                  // 觸控按鈕（換武器、裝填、互動、設定…）走同一套處理
    setEnabled: function (v) { enabled = !!v; if (!v) clear(); if (PA.Touch) PA.Touch.enable(enabled); },
    // 右鍵（舉盾／狙擊穩定瞄準）或觸控的同一個切換鈕
    alt: function () { return mouse.right || (!!PA.Touch && PA.Touch.alt); },
    get enabled() { return enabled; },
    // 現在按著哪幾個方向鍵（V0.16：瞄準中用來推視角；身體能不能走是伺服器決定的）
    dirs: function () { return !enabled ? 0 : (keys.KeyW || keys.ArrowUp ? IN.UP : 0) | (keys.KeyS || keys.ArrowDown ? IN.DOWN : 0) | (keys.KeyA || keys.ArrowLeft ? IN.LEFT : 0) | (keys.KeyD || keys.ArrowRight ? IN.RIGHT : 0); },

    attach: function (el) {
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      window.addEventListener('blur', clear);
      document.addEventListener('visibilitychange', function () { if (document.hidden) clear(); });
      window.addEventListener('mousemove', function (e) { if (fromTouch(e)) return; raw.x = e.clientX; raw.y = e.clientY; if (PA.Orders) PA.Orders.move(raw.x, raw.y); if (PA.Orders && PA.Orders.frozen) return; mouse.x = e.clientX; mouse.y = e.clientY; mouse.inside = true; });
      // V0.42：中鍵、側鍵 = 標記和輪盤。按下去就擋掉瀏覽器自己的捲動（中鍵）、上一頁（側鍵）
      window.addEventListener('mousedown', function (e) {
        if (e.button === 0 || e.button === 2 || fromTouch(e)) return; if (enabled || (PA.Net && PA.Net.joined)) e.preventDefault();
        if (PA.Orders && PA.Orders.key('Mouse' + e.button, true, enabled)) e.preventDefault();
      });
      window.addEventListener('auxclick', function (e) { if (e.button !== 2 && PA.Net && PA.Net.joined) e.preventDefault(); });
      el.addEventListener('mousedown', function (e) {
        if (!enabled || fromTouch(e) || e.button === 1 || e.button > 2) return;
        e.preventDefault();
        if (PA.Audio) PA.Audio.init();
        if (e.button === 0) { mouse.left = true; latch.fire = true; emit('click'); }
        else if (e.button === 2) { mouse.right = true; latch.alt = true; }
      });
      window.addEventListener('mouseup', function (e) {
        if (e.button === 0) mouse.left = false;
        else if (e.button === 2) mouse.right = false;
        else if (PA.Orders) { PA.Orders.key('Mouse' + e.button, false, enabled); if (PA.Net && PA.Net.joined) e.preventDefault(); }
      });
      el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      el.addEventListener('wheel', function (e) { if (!enabled) return; e.preventDefault(); if (PA.Orders && PA.Orders.scroll(e.deltaY || e.deltaX)) return; if (emit('wheel', notches(e)) !== true) emit('cycle', e.deltaY > 0 ? 1 : -1); }, { passive: false });
    },

    // 每個模擬步呼叫一次，回傳這一步的輸入位元
    sample: function () {
      if (!enabled) return 0;
      if (PA.Console && PA.Console.busy) { keys = {}; mouse.left = mouse.right = false; latch.fire = latch.k1 = latch.k2 = latch.k3 = latch.k4 = latch.k5 = latch.kx = latch.kr = latch.thr = latch.alt = false; return 0; }      // V0.36.2：控制台或參考書開著，角色停住（遊戲不暫停）
      var b = 0;
      if (keys.KeyW || keys.ArrowUp) b |= IN.UP;
      if (keys.KeyS || keys.ArrowDown) b |= IN.DOWN;
      if (keys.KeyA || keys.ArrowLeft) b |= IN.LEFT;
      if (keys.KeyD || keys.ArrowRight) b |= IN.RIGHT;
      if (keys.ShiftLeft || keys.ShiftRight) b |= IN.SPRINT;
      if (mouse.left || latch.fire) b |= IN.FIRE;
      if (mouse.right || latch.alt) b |= IN.ALT;      // 右鍵點一下就放開也至少送出一步（蓄力中取消靠它）
      if (keys.KeyQ || latch.k1) b |= IN.SKILL;       // 技能欄 1（Q）
      if (keys.KeyE || latch.k2) b |= IN.SKILL2;      // 技能欄 2（E）
      if (keys.KeyC || latch.k3) b |= IN.SKILL3;      // 技能欄 3（C）
      if (keys.Space || latch.k5) b |= IN.FLY;        // 角色的飛行（空白鍵）
      if (keys.KeyV || latch.k4) b |= IN.CSKILL;      // 角色的附屬技能（V；V0.8）
      if (keys.KeyX || latch.kx) b |= IN.SWAP;        // 換技能組（X；V0.8）
      if (keys.KeyR || latch.kr) b |= IN.ULT;         // 終結技（R；V0.8.1）
      if (keys.KeyG || latch.thr) b |= IN.THROW;      // 投擲物（同時按住右鍵 = 輕拋）
      latch.fire = latch.k1 = latch.k2 = latch.k3 = latch.k4 = latch.k5 = latch.kx = latch.kr = latch.thr = latch.alt = false;
      if (PA.Touch) b = PA.Touch.bits(b);         // 觸控操作的位元（沒有在用觸控時原樣回傳）
      if (PA.Casino && PA.Casino.mapOpen) b &= ~(IN.FIRE | IN.ALT);      // V0.56：大地圖開著，點地圖不算攻擊
      if (PA.Orders && PA.Orders.open && !(PA.DevilShot && PA.DevilShot.drawing)) b &= ~IN.FIRE;      // V0.42：輪盤開著，普攻停住（魔彈的法陣畫到一半不算放開）
      return b;
    }
  };
})();
