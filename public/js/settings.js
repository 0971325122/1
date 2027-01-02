/*
 * PIXEL ARENA - 玩家設定（存在瀏覽器 localStorage）
 * 血液與特效的可調項目都在這裡：血液開關、粒子數量、血跡持續時間、特效品質、畫面震動、傷害數字。
 * 儲存鍵沿用 V0.1 的 pixel-arena-settings-v1，V0.1 玩家的暱稱與設定照樣讀得到；
 * V0.2 新增的項目（傷害數字、上次選的模式與地圖）讀不到就用預設值；V0.2.1 新增手機操作的四個項目，同樣讀不到就用預設值。
 */
(function () {
  'use strict';
  var PA = window.PA = window.PA || {};
  var KEY = 'pixel-arena-settings-v1';
  var DEFAULTS = {
    name: '',
    blood: true,          // 血液效果開關
    bloodAmount: 1,       // 血液粒子數量倍率：0.5 少 / 1 普通 / 1.8 多
    stainTime: 8,         // 地面血跡持續秒數
    quality: 2,           // 現在用的特效品質：0 低 / 1 中 / 2 高（各個特效檔看這個）；玩家選的是下面的 gfx
    gfx: 'auto',          // 畫質（V0.75）：auto 自動（撐不住才降、順了再升回來）/ 2 高 / 1 中 / 0 低
    fpsCap: 0,            // FPS 上限（V0.75）：0 不限（跟著螢幕）/ 60 / 30
    shake: true,          // 畫面震動
    slowmo: true,         // 命中停頓，和重擊、大招命中時的短暫慢動作
    pickAnim: 'full',     // 選角動畫（V0.55）：full 播放 / still 只留靜止圖
    residue: 'std',       // 特效殘留多久：short 短 / std 標準 / long 長（V0.30）；特效品質「低」一律用短的
    dmgNumbers: true,     // 傷害數字（V0.2）
    volume: 0.6,          // 音量 0~1
    nightOut: true,       // 賭場的「美妙夜晚」（V0.57）：關掉之後邀請、畫面、文字都改成「在酒吧長談」
    softNoise: false,     // 減少刺耳音效（V0.53）：蜂鳴、耳鳴改成低沉的悶響
    music: 0.7,           // 樂章的音量 0~1（樂團指揮，V0.47）：接在總音量後面
    pixelPerfect: false,  // 只用整數倍放大
    showNames: true,
    mode: 'ffa',          // 大廳上次選的遊戲模式（V0.2）
    boss: '',             // Boss 模式上次選的 Boss；'' = 隨機（V0.10）
    ending: 'full',       // 劇本的「結尾過場」：full 完整 / mild 溫和（V0.13；選項在 shared/story.js 的 CLOSING）
    serpentView: 'side',  // 環繞世界之蛇的角色圖：side 站立：正面、背面、側面（試做）/ top 俯視
    map: '',              // 大廳上次選的地圖；'' = 不指定（V0.2）
    controls: 'auto',     // 操作方式：auto 自動判斷 / touch 觸控 / mouse 鍵盤滑鼠（V0.2.1）
    touchSize: 1,         // 觸控按鈕大小倍率：0.85 小 / 1 普通 / 1.2 大（V0.2.1）
    autoAim: true,        // 觸控：攻擊鈕沒有拖曳時自動瞄準最近看得到的敵人（V0.2.1）
    fullscreen: true,     // 觸控：加入戰場時切換全螢幕並鎖定橫向（V0.2.1）
    comms: 'lite',        // 隊友交流：lite 精簡（只顯示和自己有關的）/ full 完整 / off 關閉（V0.42）
    markKey: 'Mouse1', markKey2: 'KeyZ', replyKey: 'KeyT'      // 標記／輪盤（兩個鍵都可以）、回覆（V0.42）：'Mouse1' = 滑鼠中鍵，其他是鍵盤的 code
  };
  var data = {}, k, listeners = [], saved = null;
  for (k in DEFAULTS) data[k] = DEFAULTS[k];
  try {
    saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    for (k in DEFAULTS) if (typeof saved[k] === typeof DEFAULTS[k]) data[k] = saved[k];
    if (saved.residue === undefined && saved.stainTime === 12) data.stainTime = DEFAULTS.stainTime;      // V0.30：血跡的預設從 12 秒改成 8 秒；沒動過這一項的跟著改
  } catch (e) { /* 無痕模式之類讀不到就用預設 */ }
  if (['auto', 'touch', 'mouse'].indexOf(data.controls) < 0) data.controls = DEFAULTS.controls;
  if (saved && saved.gfx === undefined && (saved.quality === 0 || saved.quality === 1)) data.gfx = String(saved.quality);      // V0.75 以前自己選過低或中的照舊；高是預設值，改成自動（平常一樣是高）
  if (['auto', '0', '1', '2'].indexOf(data.gfx) < 0) data.gfx = DEFAULTS.gfx; data.quality = data.gfx === 'auto' ? 2 : +data.gfx;
  if ([0, 30, 60].indexOf(data.fpsCap) < 0) data.fpsCap = DEFAULTS.fpsCap;
  if (['full', 'mild'].indexOf(data.ending) < 0) data.ending = DEFAULTS.ending;
  if (['full', 'still'].indexOf(data.pickAnim) < 0) data.pickAnim = DEFAULTS.pickAnim;
  if (['short', 'std', 'long'].indexOf(data.residue) < 0) data.residue = DEFAULTS.residue;
  if (['side', 'top'].indexOf(data.serpentView) < 0) data.serpentView = DEFAULTS.serpentView;
  if (['lite', 'full', 'off'].indexOf(data.comms) < 0) data.comms = DEFAULTS.comms;
  ['markKey', 'markKey2', 'replyKey'].forEach(function (q) { if (!/^[A-Za-z0-9]{2,20}$/.test(data[q])) data[q] = DEFAULTS[q]; });
  if (!(data.touchSize >= 0.7 && data.touchSize <= 1.5)) data.touchSize = DEFAULTS.touchSize;
  PA.Settings = {
    data: data, defaults: DEFAULTS,
    set: function (key, v) {
      if (!(key in DEFAULTS)) return;
      data[key] = v; if (key === 'gfx') data.quality = v === 'auto' ? 2 : +v;
      try { window.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
      listeners.forEach(function (f) { f(key, v); });
    },
    on: function (f) { listeners.push(f); }
  };
})();
